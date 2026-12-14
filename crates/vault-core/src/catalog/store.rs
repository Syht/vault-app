use std::collections::HashMap;

pub(crate) mod external;

use rusqlite::{
    Connection, OptionalExtension, Row, Transaction, TransactionBehavior, named_params,
    params_from_iter,
};
use uuid::Uuid;

use crate::{
    covers::{CoverChange, CoverRef, CoverScope, PreparedCover},
    profiles::ProfileError,
};

use super::{
    AdaptedFrom, CatalogError, CatalogPage, CatalogQuery, ConsumptionStatus,
    DashboardMediaTypeCount, DashboardStatusCount, DashboardSummary, Demographic, EpisodeFormat,
    GENRES, LibraryAddOutcome, LibraryAddResult, LibraryQuery, Media, MediaDetails, MediaInput,
    MediaType, ReleaseState, Tracking, TrackingChange, TrackingProgress,
    titles::normalize_title,
    tracking::{average_rating_hundredths, validate_rating},
    validation::{
        entity_id, format_cents, is_genre, media_id, nonnegative_cents, nonnegative_integer,
        title_key,
    },
};

const MEDIA_SOURCE: &str = "FROM media m
    LEFT JOIN library_entry mine ON mine.media_id = m.id
        AND mine.profile_id = (SELECT profile_id FROM active_profile)";

const COVER_JOINS: &str = "LEFT JOIN media_cover shared ON shared.media_id = m.id
    LEFT JOIN personal_cover personal ON personal.entry_id = mine.id";

const FILTER: &str = "WHERE (:title IS NULL OR instr(m.normalized_title, :title) > 0)
      AND (:media_type IS NULL OR m.media_type = :media_type)
      AND (:release_state IS NULL OR m.release_state = :release_state)
      AND (:genre IS NULL OR EXISTS (SELECT 1 FROM media_genre g WHERE g.media_id = m.id AND g.genre_code = :genre))
      AND (:library_profile IS NULL OR mine.profile_id = :library_profile)
      AND (:status IS NULL OR mine.status = :status)";

const MEDIA_FIELDS: &str = "m.*,
    mine.id AS entry_id, mine.status, mine.rating_half_points,
    mine.page, mine.volume, mine.chapter, mine.season, mine.episode,
    shared.revision AS shared_revision, shared.width AS shared_width, shared.height AS shared_height,
    personal.revision AS personal_revision, personal.width AS personal_width, personal.height AS personal_height";

pub(crate) fn list(
    connection: &mut Connection,
    query: CatalogQuery,
) -> Result<CatalogPage, CatalogError> {
    let transaction = connection.transaction()?;
    let result = list_filtered(&transaction, query, None, None, None)?;
    transaction.commit()?;
    Ok(result)
}

pub(crate) fn list_library(
    connection: &Transaction<'_>,
    query: LibraryQuery,
    profile: Uuid,
) -> Result<CatalogPage, CatalogError> {
    let status = query.status;
    list_filtered(connection, query.into(), Some(profile), status, None)
}

pub(crate) fn dashboard(
    transaction: &Transaction<'_>,
    profile: Uuid,
    limit: u32,
) -> Result<DashboardSummary, CatalogError> {
    if !super::DASHBOARD_LIMIT.contains(&limit) {
        return Err(CatalogError::InvalidField("limit"));
    }
    let mut by_status = [
        ConsumptionStatus::ToConsume,
        ConsumptionStatus::InProgress,
        ConsumptionStatus::Finished,
        ConsumptionStatus::Dropped,
    ]
    .map(|status| DashboardStatusCount { status, count: 0 });
    let mut by_media_type = [
        MediaType::Book,
        MediaType::Film,
        MediaType::Series,
        MediaType::Anime,
        MediaType::Manga,
        MediaType::Comics,
    ]
    .map(|media_type| DashboardMediaTypeCount {
        media_type,
        count: 0,
    });
    let mut total = 0;
    let mut statement = transaction.prepare(
        "SELECT entry.status, m.media_type, count(*)
         FROM library_entry entry JOIN media m ON m.id = entry.media_id
         WHERE entry.profile_id = ?1 GROUP BY entry.status, m.media_type",
    )?;
    let mut rows = statement.query([profile.as_bytes().as_slice()])?;
    while let Some(row) = rows.next()? {
        let status: String = row.get(0)?;
        let media_type: String = row.get(1)?;
        let count = u64::try_from(row.get::<_, i64>(2)?).map_err(|_| ProfileError::Internal)?;
        by_status
            .iter_mut()
            .find(|item| item.status.code() == status)
            .ok_or(ProfileError::Internal)?
            .count += count;
        by_media_type
            .iter_mut()
            .find(|item| item.media_type.code() == media_type)
            .ok_or(ProfileError::Internal)?
            .count += count;
        total += count;
    }
    let in_progress_count = by_status
        .iter()
        .find(|item| item.status == ConsumptionStatus::InProgress)
        .map_or(0, |item| item.count);
    let in_progress = list_filtered(
        transaction,
        CatalogQuery {
            title: None,
            media_type: None,
            release_state: None,
            genre: None,
            page: 0,
            size: limit,
        },
        Some(profile),
        Some(ConsumptionStatus::InProgress),
        Some(in_progress_count),
    )?
    .items;
    Ok(DashboardSummary {
        total,
        by_status: by_status.into(),
        by_media_type: by_media_type.into(),
        in_progress,
    })
}

fn list_filtered(
    connection: &Connection,
    query: CatalogQuery,
    library_profile: Option<Uuid>,
    status: Option<ConsumptionStatus>,
    known_total: Option<u64>,
) -> Result<CatalogPage, CatalogError> {
    let offset = u64::from(query.page) * u64::from(query.size);
    if !(1..=100).contains(&query.size) || offset > i32::MAX as u64 {
        return Err(CatalogError::InvalidField("pagination"));
    }
    if query.genre.as_deref().is_some_and(|genre| !is_genre(genre)) {
        return Err(CatalogError::InvalidField("genre"));
    }
    let offset = i64::try_from(offset).map_err(|_| CatalogError::InvalidField("pagination"))?;
    let title = query
        .title
        .as_deref()
        .map(normalize_title)
        .filter(|title| !title.is_empty());
    let media_type = query.media_type.map(MediaType::code);
    let release_state = query.release_state.map(ReleaseState::code);
    let library_profile = library_profile.as_ref().map(|id| id.as_bytes().as_slice());
    let status = status.map(ConsumptionStatus::code);
    let total = match known_total {
        Some(total) => total,
        None => u64::try_from(connection.query_row(
            &format!("SELECT count(*) {MEDIA_SOURCE} {FILTER}"),
            named_params! {":title": title, ":media_type": media_type, ":release_state": release_state, ":genre": query.genre, ":library_profile": library_profile, ":status": status},
            |row| row.get::<_, i64>(0),
        )?).map_err(|_| ProfileError::Internal)?,
    };
    let mut items = {
        let mut statement = connection.prepare(&format!(
            "SELECT {MEDIA_FIELDS} {MEDIA_SOURCE} {COVER_JOINS} {FILTER} ORDER BY m.normalized_title COLLATE BINARY, m.id LIMIT :size OFFSET :offset"
        ))?;
        let rows = statement.query_map(
            named_params! {":title": title, ":media_type": media_type, ":release_state": release_state, ":genre": query.genre, ":library_profile": library_profile, ":status": status, ":size": query.size, ":offset": offset},
            read_row,
        )?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    read_related_media(connection, &mut items)?;
    Ok(CatalogPage {
        items: items.into_iter().map(|(_, item)| item).collect(),
        total,
    })
}

pub(crate) fn get(connection: &mut Connection, id: &str) -> Result<Media, CatalogError> {
    let id = media_id(id)?;
    let transaction = connection.transaction()?;
    let media = read_media(&transaction, id)?;
    transaction.commit()?;
    Ok(media)
}

#[cfg(test)]
pub(crate) fn save(
    connection: &mut Connection,
    id: Option<&str>,
    input: MediaInput,
) -> Result<Media, CatalogError> {
    save_with_cover(connection, id, input, CoverChange::Keep, |_| Ok(()))
}

pub(crate) fn save_with_cover(
    connection: &mut Connection,
    id: Option<&str>,
    input: MediaInput,
    cover: CoverChange,
    validate_context: impl FnOnce(&Transaction<'_>) -> Result<(), ProfileError>,
) -> Result<Media, CatalogError> {
    let normalized_title = title_key(&input)?;
    let details = Columns::from_details(&input.details)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    validate_context(&transaction)?;
    let updating = id.is_some();
    let id = if let Some(id) = id {
        let id = media_id(id)?;
        let old_type = transaction
            .query_row(
                "SELECT media_type FROM media WHERE id = ?1",
                [id.as_bytes().as_slice()],
                |row| read_code(row, "media_type", MediaType::from_code),
            )
            .optional()?
            .ok_or(CatalogError::MissingMedia)?;
        if old_type != input.details.media_type() {
            return Err(CatalogError::ImmutableType);
        }
        id
    } else {
        Uuid::new_v4()
    };
    save_work(
        &transaction,
        id,
        &input,
        &normalized_title,
        &details,
        updating,
    )?;
    change_cover(&transaction, CoverScope::Shared, id, cover)?;
    let media = read_media(&transaction, id)?;
    transaction.commit()?;
    Ok(media)
}

fn save_work(
    connection: &Connection,
    id: Uuid,
    input: &MediaInput,
    normalized_title: &str,
    details: &Columns<'_>,
    updating: bool,
) -> Result<(), CatalogError> {
    if updating {
        external::mark_modified(connection, id, input, details)?;
    }
    write_media(connection, id, input, normalized_title, details, updating)?;
    connection.execute(
        "DELETE FROM media_genre WHERE media_id = ?1",
        [id.as_bytes().as_slice()],
    )?;
    for code in &input.genres {
        connection.execute(
            "INSERT INTO media_genre (media_id, genre_code) VALUES (?1, ?2) ON CONFLICT(media_id, genre_code) DO NOTHING",
            (id.as_bytes().as_slice(), code),
        )?;
    }
    Ok(())
}

pub(crate) fn delete(connection: &mut Connection, id: &str) -> Result<(), CatalogError> {
    let id = media_id(id)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let referenced = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM library_entry WHERE media_id = ?1)",
        [id.as_bytes().as_slice()],
        |row| row.get::<_, bool>(0),
    )?;
    if referenced {
        return Err(CatalogError::MediaReferenced);
    }
    if transaction.execute(
        "DELETE FROM media WHERE id = ?1",
        [id.as_bytes().as_slice()],
    )? == 0
    {
        return Err(CatalogError::MissingMedia);
    }
    transaction.commit()?;
    Ok(())
}

pub(crate) fn add_to_library(
    connection: &Transaction<'_>,
    profile: Uuid,
    id: &str,
) -> Result<LibraryAddResult, CatalogError> {
    let id = media_id(id)?;
    ensure_media(connection, id)?;
    attach_work(connection, profile, id, LibraryAddOutcome::Reused, None)
}

fn ensure_media(connection: &Connection, id: Uuid) -> Result<(), CatalogError> {
    let exists = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM media WHERE id = ?1)",
        [id.as_bytes().as_slice()],
        |row| row.get::<_, bool>(0),
    )?;
    if !exists {
        return Err(CatalogError::MissingMedia);
    }
    Ok(())
}

pub(crate) fn create_and_add_to_library(
    connection: &Transaction<'_>,
    profile: Uuid,
    input: MediaInput,
    cover: Option<(CoverScope, PreparedCover)>,
) -> Result<LibraryAddResult, CatalogError> {
    let normalized_title = title_key(&input)?;
    let details = Columns::from_details(&input.details)?;
    let existing = exact_identity(
        connection,
        input.details.media_type(),
        &normalized_title,
        input.release_date.as_deref(),
    )?;
    if let Some(id) = existing {
        return attach_work(connection, profile, id, LibraryAddOutcome::Reused, cover);
    }
    let id = Uuid::new_v4();
    save_work(connection, id, &input, &normalized_title, &details, false)?;
    attach_work(connection, profile, id, LibraryAddOutcome::Created, cover)
}

fn exact_identity(
    connection: &Connection,
    media_type: MediaType,
    normalized_title: &str,
    release_date: Option<&str>,
) -> Result<Option<Uuid>, CatalogError> {
    Ok(connection.query_row(
        "SELECT id FROM media WHERE media_type = ?1 AND normalized_title = ?2 AND release_date IS ?3",
        (media_type.code(), normalized_title, release_date),
        |row| row.get(0).map(Uuid::from_bytes),
    ).optional()?)
}

fn attach_work(
    connection: &Transaction<'_>,
    profile: Uuid,
    id: Uuid,
    outcome: LibraryAddOutcome,
    cover: Option<(CoverScope, PreparedCover)>,
) -> Result<LibraryAddResult, CatalogError> {
    let entry_id = Uuid::new_v4();
    let changed = connection.execute(
        "INSERT INTO library_entry (id, profile_id, media_id) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile_id, media_id) DO NOTHING",
        (
            entry_id.as_bytes().as_slice(),
            profile.as_bytes().as_slice(),
            id.as_bytes().as_slice(),
        ),
    )?;
    let cover_owner = cover.and_then(|(scope, cover)| {
        match scope {
            CoverScope::Shared if outcome == LibraryAddOutcome::Created => Some(id),
            CoverScope::Personal if changed != 0 => Some(entry_id),
            _ => None,
        }
        .map(|owner| (owner, scope, cover))
    });
    let cover_applied = cover_owner.is_some();
    if let Some((owner, scope, cover)) = cover_owner {
        change_cover(connection, scope, owner, CoverChange::Replace(cover))?;
    }
    Ok(LibraryAddResult {
        media: read_media(connection, id)?,
        outcome: if changed == 0 {
            LibraryAddOutcome::AlreadyPresent
        } else {
            outcome
        },
        cover_applied,
    })
}

pub(crate) fn set_personal_cover(
    connection: &Transaction<'_>,
    profile: Uuid,
    entry_id: &str,
    cover: CoverChange,
) -> Result<Media, CatalogError> {
    let entry_id = entity_id(entry_id, "entry_id")?;
    let media_id = connection
        .query_row(
            "SELECT media_id FROM library_entry WHERE id = ?1 AND profile_id = ?2",
            (
                entry_id.as_bytes().as_slice(),
                profile.as_bytes().as_slice(),
            ),
            |row| row.get(0).map(Uuid::from_bytes),
        )
        .optional()?
        .ok_or(CatalogError::MissingLibraryEntry)?;
    change_cover(connection, CoverScope::Personal, entry_id, cover)?;
    read_media(connection, media_id)
}

fn change_cover(
    connection: &Transaction<'_>,
    scope: CoverScope,
    owner: Uuid,
    change: CoverChange,
) -> Result<(), CatalogError> {
    let (table, owner_column) = match scope {
        CoverScope::Shared => ("media_cover", "media_id"),
        CoverScope::Personal => ("personal_cover", "entry_id"),
    };
    match change {
        CoverChange::Keep => (),
        CoverChange::Remove => {
            connection.execute(
                &format!("DELETE FROM {table} WHERE {owner_column} = ?1"),
                [owner.as_bytes().as_slice()],
            )?;
        }
        CoverChange::Replace(cover) => {
            let revision = Uuid::new_v4();
            connection.execute(
                &format!(
                    "INSERT INTO {table} ({owner_column}, revision, width, height, jpeg)
                     VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT ({owner_column}) DO UPDATE SET revision = excluded.revision,
                         width = excluded.width, height = excluded.height, jpeg = excluded.jpeg"
                ),
                (
                    owner.as_bytes().as_slice(),
                    revision.as_bytes().as_slice(),
                    cover.width(),
                    cover.height(),
                    cover.bytes(),
                ),
            )?;
        }
    };
    Ok(())
}

pub(crate) fn read_cover(
    connection: &Connection,
    media: &str,
    revision: &str,
    profile: Option<Uuid>,
) -> Result<Vec<u8>, CatalogError> {
    let media = media_id(media)?;
    let revision = entity_id(revision, "revision")?;
    let media = media.as_bytes().as_slice();
    let revision = revision.as_bytes().as_slice();
    let jpeg = match profile.as_ref() {
        Some(profile) => connection
            .query_row(
                "SELECT c.jpeg FROM personal_cover c JOIN library_entry l ON l.id = c.entry_id
                 WHERE l.media_id = ?1 AND c.revision = ?2 AND l.profile_id = ?3",
                (media, revision, profile.as_bytes().as_slice()),
                |row| row.get(0),
            )
            .optional()?,
        None => connection
            .query_row(
                "SELECT jpeg FROM media_cover WHERE media_id = ?1 AND revision = ?2",
                (media, revision),
                |row| row.get(0),
            )
            .optional()?,
    };
    jpeg.ok_or(CatalogError::CoverChanged)
}

pub(crate) fn remove_from_library(
    connection: &Transaction<'_>,
    profile: Uuid,
    id: &str,
) -> Result<(), CatalogError> {
    let id = media_id(id)?;
    connection.execute(
        "DELETE FROM library_entry WHERE profile_id = ?1 AND media_id = ?2",
        (profile.as_bytes().as_slice(), id.as_bytes().as_slice()),
    )?;
    Ok(())
}

pub(crate) fn update_library_tracking(
    connection: &Transaction<'_>,
    profile: Uuid,
    entry_id: &str,
    change: TrackingChange,
) -> Result<Media, CatalogError> {
    let id = entity_id(entry_id, "entry_id")?;
    let id = id.as_bytes().as_slice();
    let profile = profile.as_bytes().as_slice();
    let (media_id, media_type) = connection
        .query_row(
            "SELECT m.id, m.media_type FROM library_entry l JOIN media m ON m.id = l.media_id
             WHERE l.id = ?1 AND l.profile_id = ?2",
            (id, profile),
            |row| {
                Ok((
                    Uuid::from_bytes(row.get(0)?),
                    read_code(row, "media_type", MediaType::from_code)?,
                ))
            },
        )
        .optional()?
        .ok_or(CatalogError::MissingLibraryEntry)?;

    match change {
        TrackingChange::Status { status } => connection.execute(
            "UPDATE library_entry SET status = ?3 WHERE id = ?1 AND profile_id = ?2",
            (id, profile, status.code()),
        )?,
        TrackingChange::Rating { rating_half_points } => {
            validate_rating(rating_half_points)?;
            connection.execute(
                "UPDATE library_entry SET rating_half_points = ?3 WHERE id = ?1 AND profile_id = ?2",
                (id, profile, rating_half_points),
            )?
        }
        TrackingChange::Progress { progress } => {
            let mut fields = ProgressColumns::default();
            if let Some(position) = progress {
                position.validate(media_type)?;
                match position {
                    TrackingProgress::Page { page } => fields.page = Some(page),
                    TrackingProgress::Volume { volume } => fields.volume = Some(volume),
                    TrackingProgress::Chapter { chapter } => fields.chapter = Some(chapter),
                    TrackingProgress::Episode { season, episode } => {
                        fields.season = Some(season);
                        fields.episode = Some(episode);
                    }
                }
            }
            connection.execute(
                "UPDATE library_entry SET page = ?3, volume = ?4, chapter = ?5, season = ?6,
                 episode = ?7 WHERE id = ?1 AND profile_id = ?2",
                (
                    id,
                    profile,
                    fields.page,
                    fields.volume,
                    fields.chapter,
                    fields.season,
                    fields.episode,
                ),
            )?
        }
    };
    read_media(connection, media_id)
}

fn read_media(connection: &Connection, id: Uuid) -> Result<Media, CatalogError> {
    let mut item = connection
        .query_row(
            &format!("SELECT {MEDIA_FIELDS} {MEDIA_SOURCE} {COVER_JOINS} WHERE m.id = ?1"),
            [id.as_bytes().as_slice()],
            read_row,
        )
        .optional()?
        .ok_or(CatalogError::MissingMedia)?;
    read_related_media(connection, std::slice::from_mut(&mut item))?;
    Ok(item.1)
}

fn read_related_media(
    connection: &Connection,
    items: &mut [(Uuid, Media)],
) -> Result<(), CatalogError> {
    if items.is_empty() {
        return Ok(());
    }
    let placeholders = std::iter::repeat_n("?", items.len())
        .collect::<Vec<_>>()
        .join(", ");
    let mut by_id: HashMap<_, _> = items.iter_mut().map(|(id, media)| (*id, media)).collect();
    let mut genres = connection.prepare_cached(&format!(
        "SELECT media_id, genre_code FROM media_genre
         WHERE media_id IN ({placeholders}) ORDER BY media_id, genre_code"
    ))?;
    let mut rows = genres.query(params_from_iter(
        by_id.keys().map(|id| id.as_bytes().as_slice()),
    ))?;
    while let Some(row) = rows.next()? {
        let id = Uuid::from_bytes(row.get(0)?);
        let media = by_id.get_mut(&id).ok_or(ProfileError::Internal)?;
        media.input.genres.push(row.get(1)?);
    }

    let mut averages = connection.prepare_cached(&format!(
        "SELECT media_id, COALESCE(SUM(rating_half_points), 0), COUNT(rating_half_points)
         FROM library_entry WHERE media_id IN ({placeholders}) GROUP BY media_id"
    ))?;
    let mut rows = averages.query(params_from_iter(
        by_id.keys().map(|id| id.as_bytes().as_slice()),
    ))?;
    while let Some(row) = rows.next()? {
        let id = Uuid::from_bytes(row.get(0)?);
        let media = by_id.get_mut(&id).ok_or(ProfileError::Internal)?;
        media.referenced_by_library = true;
        media.average_rating_hundredths = average_rating_hundredths(row.get(1)?, row.get(2)?);
    }
    Ok(())
}

pub(crate) fn genres() -> Vec<String> {
    GENRES.iter().map(|&code| code.to_owned()).collect()
}

fn read_code<T>(
    row: &Row<'_>,
    column: &str,
    parse: impl FnOnce(&str) -> Option<T>,
) -> rusqlite::Result<T> {
    let code: String = row.get(column)?;
    parse(&code).ok_or(rusqlite::Error::InvalidQuery)
}

fn read_optional_code<T>(
    row: &Row<'_>,
    column: &str,
    parse: impl FnOnce(&str) -> Option<T>,
) -> rusqlite::Result<Option<T>> {
    let code: Option<String> = row.get(column)?;
    code.map(|code| parse(&code).ok_or(rusqlite::Error::InvalidQuery))
        .transpose()
}

fn read_row(row: &Row<'_>) -> rusqlite::Result<(Uuid, Media)> {
    let id = Uuid::from_bytes(row.get("id")?);
    let media_type = read_code(row, "media_type", MediaType::from_code)?;
    let details = match media_type {
        MediaType::Book => MediaDetails::Book {
            author: row.get("author")?,
            edition: row.get("edition")?,
            page_count: row.get("page_count")?,
        },
        MediaType::Film => MediaDetails::Film {
            director: row.get("director")?,
            duration: row.get("duration")?,
            box_office: row.get::<_, Option<i64>>("box_office")?.map(format_cents),
            budget: row.get::<_, Option<i64>>("budget")?.map(format_cents),
            saga: row.get("saga")?,
        },
        MediaType::Series => MediaDetails::Series {
            seasons_count: row.get("seasons_count")?,
            episodes_count: row.get("episodes_count")?,
            showrunner: row.get("showrunner")?,
            network: row.get("network")?,
            episode_format: read_optional_code(row, "episode_format", EpisodeFormat::from_code)?,
        },
        MediaType::Anime => MediaDetails::Anime {
            studio: row.get("studio")?,
            episodes_count: row.get("episodes_count")?,
            adapted_from: read_optional_code(row, "adapted_from", AdaptedFrom::from_code)?,
        },
        MediaType::Manga => MediaDetails::Manga {
            mangaka: row.get("mangaka")?,
            illustrator: row.get("illustrator")?,
            chapters_count: row.get("chapters_count")?,
            volume_count: row.get("volume_count")?,
            demographic: read_optional_code(row, "demographic", Demographic::from_code)?,
        },
        MediaType::Comics => MediaDetails::Comics {
            scenarist: row.get("scenarist")?,
            volume_count: row.get("volume_count")?,
            illustrator: row.get("illustrator")?,
            colorist: row.get("colorist")?,
            publisher: row.get("publisher")?,
        },
    };
    let my_tracking = read_tracking(row, media_type)?;
    Ok((
        id,
        Media {
            id: id.to_string(),
            created_at: row.get("created_at")?,
            in_my_library: my_tracking.is_some(),
            referenced_by_library: false,
            average_rating_hundredths: None,
            my_tracking,
            shared_cover: read_cover_ref(row, "shared_revision", "shared_width", "shared_height")?,
            personal_cover: read_cover_ref(
                row,
                "personal_revision",
                "personal_width",
                "personal_height",
            )?,
            input: MediaInput {
                title: row.get("title")?,
                description: row.get("description")?,
                release_date: row.get("release_date")?,
                end_date: row.get("end_date")?,
                release_state: read_code(row, "release_state", ReleaseState::from_code)?,
                genres: Vec::new(),
                details,
            },
        },
    ))
}

fn read_cover_ref(
    row: &Row<'_>,
    revision: &str,
    width: &str,
    height: &str,
) -> rusqlite::Result<Option<CoverRef>> {
    row.get::<_, Option<[u8; 16]>>(revision)?
        .map(|revision| {
            Ok(CoverRef {
                revision: Uuid::from_bytes(revision).to_string(),
                width: row.get(width)?,
                height: row.get(height)?,
            })
        })
        .transpose()
}

#[derive(Default)]
struct ProgressColumns {
    page: Option<i32>,
    volume: Option<i32>,
    chapter: Option<i32>,
    season: Option<i32>,
    episode: Option<i32>,
}

fn read_tracking(row: &Row<'_>, media_type: MediaType) -> rusqlite::Result<Option<Tracking>> {
    let Some(entry_id) = row.get::<_, Option<[u8; 16]>>("entry_id")? else {
        return Ok(None);
    };
    let progress = match (
        row.get("page")?,
        row.get("volume")?,
        row.get("chapter")?,
        row.get("season")?,
        row.get("episode")?,
    ) {
        (None, None, None, None, None) => None,
        (Some(page), None, None, None, None) => Some(TrackingProgress::Page { page }),
        (None, Some(volume), None, None, None) => Some(TrackingProgress::Volume { volume }),
        (None, None, Some(chapter), None, None) => Some(TrackingProgress::Chapter { chapter }),
        (None, None, None, Some(season), Some(episode)) => {
            Some(TrackingProgress::Episode { season, episode })
        }
        _ => return Err(rusqlite::Error::InvalidQuery),
    };
    if let Some(position) = progress {
        position
            .validate(media_type)
            .map_err(|_| rusqlite::Error::InvalidQuery)?;
    }
    Ok(Some(Tracking {
        entry_id: Uuid::from_bytes(entry_id).to_string(),
        status: read_code(row, "status", ConsumptionStatus::from_code)?,
        progress,
        rating_half_points: row.get("rating_half_points")?,
    }))
}

#[derive(Default)]
struct Columns<'a> {
    author: Option<&'a str>,
    edition: Option<&'a str>,
    page_count: Option<i32>,
    director: Option<&'a str>,
    duration: Option<i32>,
    box_office: Option<i64>,
    budget: Option<i64>,
    saga: Option<&'a str>,
    seasons_count: Option<i32>,
    episodes_count: Option<i32>,
    showrunner: Option<&'a str>,
    network: Option<&'a str>,
    episode_format: Option<&'static str>,
    studio: Option<&'a str>,
    adapted_from: Option<&'static str>,
    mangaka: Option<&'a str>,
    illustrator: Option<&'a str>,
    chapters_count: Option<i32>,
    volume_count: Option<i32>,
    demographic: Option<&'static str>,
    scenarist: Option<&'a str>,
    colorist: Option<&'a str>,
    publisher: Option<&'a str>,
}

impl<'a> Columns<'a> {
    fn from_details(details: &'a MediaDetails) -> Result<Self, CatalogError> {
        let amount = |value: &Option<String>, field| {
            value
                .as_deref()
                .map(|value| nonnegative_cents(value).ok_or(CatalogError::InvalidField(field)))
                .transpose()
        };
        Ok(match details {
            MediaDetails::Book {
                author,
                edition,
                page_count,
            } => Self {
                author: author.as_deref(),
                edition: edition.as_deref(),
                page_count: nonnegative_integer(*page_count, "page_count")?,
                ..Self::default()
            },
            MediaDetails::Film {
                director,
                duration,
                box_office,
                budget,
                saga,
            } => Self {
                director: director.as_deref(),
                duration: nonnegative_integer(*duration, "duration")?,
                box_office: amount(box_office, "box_office")?,
                budget: amount(budget, "budget")?,
                saga: saga.as_deref(),
                ..Self::default()
            },
            MediaDetails::Series {
                seasons_count,
                episodes_count,
                showrunner,
                network,
                episode_format,
            } => Self {
                seasons_count: nonnegative_integer(*seasons_count, "seasons_count")?,
                episodes_count: nonnegative_integer(*episodes_count, "episodes_count")?,
                showrunner: showrunner.as_deref(),
                network: network.as_deref(),
                episode_format: episode_format.map(EpisodeFormat::code),
                ..Self::default()
            },
            MediaDetails::Anime {
                studio,
                episodes_count,
                adapted_from,
            } => Self {
                studio: studio.as_deref(),
                episodes_count: nonnegative_integer(*episodes_count, "episodes_count")?,
                adapted_from: adapted_from.map(AdaptedFrom::code),
                ..Self::default()
            },
            MediaDetails::Manga {
                mangaka,
                illustrator,
                chapters_count,
                volume_count,
                demographic,
            } => Self {
                mangaka: mangaka.as_deref(),
                illustrator: illustrator.as_deref(),
                chapters_count: nonnegative_integer(*chapters_count, "chapters_count")?,
                volume_count: nonnegative_integer(*volume_count, "volume_count")?,
                demographic: demographic.map(Demographic::code),
                ..Self::default()
            },
            MediaDetails::Comics {
                scenarist,
                volume_count,
                illustrator,
                colorist,
                publisher,
            } => Self {
                scenarist: scenarist.as_deref(),
                volume_count: nonnegative_integer(*volume_count, "volume_count")?,
                illustrator: illustrator.as_deref(),
                colorist: colorist.as_deref(),
                publisher: publisher.as_deref(),
                ..Self::default()
            },
        })
    }
}

fn write_media(
    connection: &Connection,
    id: Uuid,
    input: &MediaInput,
    normalized_title: &str,
    details: &Columns<'_>,
    updating: bool,
) -> Result<(), CatalogError> {
    let changed = connection.execute(
        "INSERT INTO media (id, media_type, title, normalized_title, description,
         release_date, end_date, release_state, author, edition,
         page_count, director, duration, box_office, budget,
         saga, seasons_count, episodes_count, showrunner, network,
         episode_format, studio, adapted_from, mangaka, illustrator,
         chapters_count, volume_count, demographic, scenarist, colorist,
         publisher)
         VALUES (:id, :media_type, :title, :normalized_title, :description,
         :release_date, :end_date, :release_state, :author, :edition,
         :page_count, :director, :duration, :box_office, :budget,
         :saga, :seasons_count, :episodes_count, :showrunner, :network,
         :episode_format, :studio, :adapted_from, :mangaka, :illustrator,
         :chapters_count, :volume_count, :demographic, :scenarist, :colorist,
         :publisher)
         ON CONFLICT(id) DO UPDATE SET
         title = excluded.title, normalized_title = excluded.normalized_title,
         description = excluded.description, release_date = excluded.release_date,
         end_date = excluded.end_date, release_state = excluded.release_state,
         author = excluded.author, edition = excluded.edition,
         page_count = excluded.page_count, director = excluded.director,
         duration = excluded.duration, box_office = excluded.box_office,
         budget = excluded.budget, saga = excluded.saga,
         seasons_count = excluded.seasons_count, episodes_count = excluded.episodes_count,
         showrunner = excluded.showrunner, network = excluded.network,
         episode_format = excluded.episode_format, studio = excluded.studio,
         adapted_from = excluded.adapted_from, mangaka = excluded.mangaka,
         illustrator = excluded.illustrator, chapters_count = excluded.chapters_count,
         volume_count = excluded.volume_count, demographic = excluded.demographic,
         scenarist = excluded.scenarist, colorist = excluded.colorist,
         publisher = excluded.publisher
         WHERE :updating",
        named_params! {
            ":id": id.as_bytes().as_slice(), ":media_type": input.details.media_type().code(), ":updating": updating,
            ":title": input.title, ":normalized_title": normalized_title, ":description": input.description,
            ":release_date": input.release_date, ":end_date": input.end_date, ":release_state": input.release_state.code(),
            ":author": details.author,
            ":edition": details.edition,
            ":page_count": details.page_count,
            ":director": details.director,
            ":duration": details.duration,
            ":box_office": details.box_office,
            ":budget": details.budget,
            ":saga": details.saga,
            ":seasons_count": details.seasons_count,
            ":episodes_count": details.episodes_count,
            ":showrunner": details.showrunner,
            ":network": details.network,
            ":episode_format": details.episode_format,
            ":studio": details.studio,
            ":adapted_from": details.adapted_from,
            ":mangaka": details.mangaka,
            ":illustrator": details.illustrator,
            ":chapters_count": details.chapters_count,
            ":volume_count": details.volume_count,
            ":demographic": details.demographic,
            ":scenarist": details.scenarist,
            ":colorist": details.colorist,
            ":publisher": details.publisher,
        },
    ).map_err(|error| match &error {
        rusqlite::Error::SqliteFailure(code, _) if code.extended_code == rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE => CatalogError::DuplicateMedia,
        _ => ProfileError::from(error).into(),
    })?;
    if changed != 1 {
        return Err(ProfileError::Internal.into());
    }
    Ok(())
}
