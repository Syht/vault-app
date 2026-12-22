use std::collections::HashMap;

pub(crate) mod csv_import;
pub(crate) mod external;
mod ordering;
pub(crate) use super::validation::media_id;

use rusqlite::{
    Connection, OptionalExtension, Row, ToSql, Transaction, TransactionBehavior, named_params,
    params_from_iter,
};
use uuid::Uuid;

use crate::{
    covers::{CoverChange, CoverRef, CoverScope, PreparedCover},
    profiles::{
        ProfileError,
        foundation::{
            FoundationError, PersonalChange, SortKey, SortScope, apply_personal, read_sort,
        },
    },
};

use super::{
    CatalogError, CatalogPage, CatalogQuery, ComicsFormat, ConsumptionStatus,
    DashboardMediaTypeCount, DashboardStatusCount, DashboardSummary, Demographic, EpisodeDuration,
    GENRES, LibraryAddOutcome, LibraryAddResult, LibraryQuery, MangaFormat, Media, MediaDetails,
    MediaInput, MediaType, PartialDate, ReleaseState, SourceMaterial, Tracking, TrackingChange,
    TrackingProgress,
    titles::normalize_title,
    tracking::{average_rating_hundredths, validate_rating},
    validation::{entity_id, is_genre, normalize_input},
};

const MEDIA_SOURCE: &str = "FROM media m
    LEFT JOIN library_entry mine ON mine.media_id = m.id
        AND mine.profile_id = (SELECT profile_id FROM active_profile)";

const COVER_JOINS: &str = "LEFT JOIN media_cover shared ON shared.media_id = m.id
    LEFT JOIN personal_cover personal ON personal.entry_id = mine.id";

const FILTER: &str = "WHERE (:title IS NULL OR instr(m.normalized_title, :title) > 0
      OR instr(m.normalized_original_title, :title) > 0)
      AND (:media_type IS NULL OR m.media_type = :media_type)
      AND (:release_state IS NULL OR m.release_state = :release_state)
      AND (NOT :missing_release_state OR m.release_state IS NULL)
      AND (:genre IS NULL OR EXISTS (SELECT 1 FROM media_genre g WHERE g.media_id = m.id AND g.genre_code = :genre))
      AND (:saga_id IS NULL OR EXISTS (SELECT 1 FROM saga_member sm WHERE sm.media_id = m.id AND sm.saga_id = :saga_id))
      AND (:exclude_saga_id IS NULL OR NOT EXISTS (SELECT 1 FROM saga_member sm WHERE sm.media_id = m.id AND sm.saga_id = :exclude_saga_id))
      AND (:library_profile IS NULL OR mine.profile_id = :library_profile)
      AND (:status IS NULL OR mine.status = :status)
      AND (:collection_id IS NULL OR EXISTS (SELECT 1 FROM collection_member cm
          WHERE cm.profile_id = mine.profile_id AND cm.entry_id = mine.id AND cm.collection_id = :collection_id))
      AND (:exclude_collection_id IS NULL OR NOT EXISTS (SELECT 1 FROM collection_member cm
          WHERE cm.profile_id = mine.profile_id AND cm.entry_id = mine.id AND cm.collection_id = :exclude_collection_id))";

const MEDIA_FIELDS: &str = "m.*,
    mine.id AS entry_id, mine.status, mine.rating_half_points, mine.personal_comment,
    mine.volume, mine.chapter, mine.season, mine.episode,
    shared.revision AS shared_revision, shared.width AS shared_width, shared.height AS shared_height,
    shared.provenance AS shared_provenance,
    personal.revision AS personal_revision, personal.width AS personal_width, personal.height AS personal_height";

pub(crate) fn list(
    connection: &mut Connection,
    query: CatalogQuery,
) -> Result<CatalogPage, CatalogError> {
    let transaction = connection.transaction()?;
    let keys = catalog_sort(&transaction)?;
    let result = list_filtered(&transaction, query, LibraryFilter::default(), None, &keys)?;
    transaction.commit()?;
    Ok(result)
}

fn catalog_sort(connection: &Connection) -> Result<Vec<SortKey>, CatalogError> {
    let profile = connection
        .query_row("SELECT profile_id FROM active_profile", [], |row| {
            row.get(0)
        })
        .optional()?
        .map(Uuid::from_bytes);
    Ok(profile
        .map(|profile| read_sort(connection, profile, SortScope::Catalog))
        .transpose()?
        .unwrap_or_default())
}

pub(crate) fn capture_csv_catalog(
    connection: &mut Connection,
    mut query: CatalogQuery,
) -> Result<crate::csv_transfer::CsvSnapshot, CatalogError> {
    let transaction = connection.transaction()?;
    let keys = catalog_sort(&transaction)?;
    let total = with_filters(&query, LibraryFilter::default(), |params| {
        count_filtered(&transaction, params)
    })?;
    if total > crate::csv_transfer::MAX_WORKS as u64 {
        return Err(CatalogError::InvalidField("csv_limit"));
    }
    query.page = 0;
    query.size = 100;
    let mut works = Vec::new();
    let mut saga_names = HashMap::new();
    let mut saga_name_collision = false;
    let mut read_sources = external::prepare_source_reader(&transaction)?;
    while (works.len() as u64) < total {
        let page = list_filtered(
            &transaction,
            query.clone(),
            LibraryFilter::default(),
            Some(total),
            &keys,
        )?;
        if page.items.is_empty() {
            return Err(ProfileError::Internal.into());
        }
        let page = page
            .items
            .into_iter()
            .map(|item| Ok((media_id(&item.id)?, item.input)))
            .collect::<Result<Vec<_>, CatalogError>>()?;
        let mut page_sagas = read_csv_sagas(&transaction, &page)?;
        for (id, input) in page {
            let sagas = page_sagas.remove(&id).unwrap_or_default();
            let sagas = sagas
                .into_iter()
                .map(|(normalized, name, saga_id)| {
                    let first = saga_names.entry(normalized).or_insert(saga_id);
                    saga_name_collision |= *first != saga_id;
                    name
                })
                .collect();
            works.push(crate::csv_transfer::CsvWork {
                input,
                sagas,
                sources: read_sources(id)?,
            });
        }
        query.page += 1;
    }
    drop(read_sources);
    transaction.commit()?;
    Ok(crate::csv_transfer::CsvSnapshot {
        works,
        saga_name_collision,
    })
}

type CsvSaga = (String, String, Uuid);

fn read_csv_sagas(
    connection: &Connection,
    page: &[(Uuid, MediaInput)],
) -> Result<HashMap<Uuid, Vec<CsvSaga>>, CatalogError> {
    let ids = page.iter().map(|(id, _)| id.as_bytes().as_slice());
    let mut statement = connection.prepare_cached(&format!(
        "SELECT m.media_id, s.id, s.name
         FROM saga_member m JOIN saga s ON s.id = m.saga_id
         WHERE m.media_id IN ({})",
        std::iter::repeat_n("?", page.len())
            .collect::<Vec<_>>()
            .join(", ")
    ))?;
    let rows = statement.query_map(params_from_iter(ids), |row| {
        let media = Uuid::from_bytes(row.get(0)?);
        let id = Uuid::from_bytes(row.get(1)?);
        let name: String = row.get(2)?;
        Ok((
            media,
            (
                crate::profiles::foundation::normalized_name(&name),
                name,
                id,
            ),
        ))
    })?;
    let mut sagas = HashMap::<_, Vec<_>>::new();
    for row in rows {
        let (media, saga) = row?;
        sagas.entry(media).or_default().push(saga);
    }
    for entries in sagas.values_mut() {
        // Match the catalogue's normalized name, name and UUID order.
        entries.sort_unstable();
    }
    Ok(sagas)
}

pub(crate) fn list_library(
    connection: &Transaction<'_>,
    query: LibraryQuery,
    profile: Uuid,
) -> Result<CatalogPage, CatalogError> {
    let filters = LibraryFilter::new(&query, profile)?;
    let keys = read_sort(connection, profile, SortScope::Library)?;
    list_filtered(connection, query.into(), filters, None, &keys)
}

pub(crate) fn pick_catalog(
    connection: &mut Connection,
    query: CatalogQuery,
) -> Result<Option<String>, CatalogError> {
    let transaction = connection.transaction()?;
    pick_filtered(
        &transaction,
        &query,
        LibraryFilter::default(),
        uniform_offset,
    )
}

pub(crate) fn pick_library(
    transaction: &Transaction<'_>,
    query: LibraryQuery,
    profile: Uuid,
) -> Result<Option<String>, CatalogError> {
    let filters = LibraryFilter::new(&query, profile)?;
    pick_filtered(transaction, &query.into(), filters, uniform_offset)
}

#[derive(Default)]
struct LibraryFilter {
    profile: Option<Uuid>,
    status: Option<ConsumptionStatus>,
    collection: Option<Uuid>,
    exclude_collection: Option<Uuid>,
}

impl LibraryFilter {
    fn new(query: &LibraryQuery, profile: Uuid) -> Result<Self, CatalogError> {
        Ok(Self {
            profile: Some(profile),
            status: query.status,
            collection: query
                .collection_id
                .as_deref()
                .map(|id| entity_id(id, "collection_id"))
                .transpose()?,
            exclude_collection: query
                .exclude_collection_id
                .as_deref()
                .map(|id| entity_id(id, "exclude_collection_id"))
                .transpose()?,
        })
    }
}

fn pick_filtered(
    transaction: &Transaction<'_>,
    query: &CatalogQuery,
    library: LibraryFilter,
    choose_offset: impl FnOnce(u64) -> u64,
) -> Result<Option<String>, CatalogError> {
    with_filters(query, library, |params| {
        let count = count_filtered(transaction, params)?;
        if count == 0 {
            return Ok(None);
        }
        let offset = i64::try_from(choose_offset(count)).map_err(|_| ProfileError::Internal)?;
        let mut pick_params = params.to_vec();
        pick_params.push((":offset", &offset));
        let id = transaction.query_row(
            &format!("SELECT m.id {MEDIA_SOURCE} {FILTER} LIMIT 1 OFFSET :offset"),
            &pick_params[..],
            |row| row.get(0),
        )?;
        Ok(Some(Uuid::from_bytes(id).to_string()))
    })
}

fn uniform_offset(count: u64) -> u64 {
    // Drop the short initial interval to give every remainder the same number of draws.
    let threshold = count.wrapping_neg() % count;
    loop {
        // These halves exclude the version and variant bits of a v4 UUID.
        let (high, low) = Uuid::new_v4().as_u64_pair();
        let draw = (high & 0xffff_ffff_0000_0000) | (low & 0xffff_ffff);
        if draw >= threshold {
            return draw % count;
        }
    }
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
            missing_release_state: false,
            genre: None,
            saga_id: None,
            exclude_saga_id: None,
            page: 0,
            size: limit,
        },
        LibraryFilter {
            profile: Some(profile),
            status: Some(ConsumptionStatus::InProgress),
            ..LibraryFilter::default()
        },
        Some(in_progress_count),
        &[],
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
    library: LibraryFilter,
    known_total: Option<u64>,
    keys: &[SortKey],
) -> Result<CatalogPage, CatalogError> {
    let offset = u64::from(query.page) * u64::from(query.size);
    if !(1..=100).contains(&query.size) || offset > i32::MAX as u64 {
        return Err(CatalogError::InvalidField("pagination"));
    }
    let offset = i64::try_from(offset).map_err(|_| CatalogError::InvalidField("pagination"))?;
    with_filters(&query, library, |params| {
        let total = match known_total {
            Some(total) => total,
            None => count_filtered(connection, params)?,
        };
        let order = ordering::order_by(keys, query.media_type);
        let mut page_params = params.to_vec();
        page_params.extend([(":size", &query.size as &dyn ToSql), (":offset", &offset)]);
        let mut items = {
            let mut statement = connection.prepare(&format!(
            "SELECT {MEDIA_FIELDS} {MEDIA_SOURCE} {COVER_JOINS} {FILTER} ORDER BY {order} LIMIT :size OFFSET :offset"
        ))?;
            let rows = statement.query_map(&page_params[..], read_row)?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        read_related_media(connection, &mut items)?;
        Ok(CatalogPage {
            items: items.into_iter().map(|(_, item)| item).collect(),
            total,
        })
    })
}

fn count_filtered(
    connection: &Connection,
    params: &[(&str, &dyn ToSql)],
) -> Result<u64, CatalogError> {
    let count = connection.query_row(
        &format!("SELECT count(*) {MEDIA_SOURCE} {FILTER}"),
        params,
        |row| row.get::<_, i64>(0),
    )?;
    u64::try_from(count).map_err(|_| ProfileError::Internal.into())
}

fn with_filters<T>(
    query: &CatalogQuery,
    library: LibraryFilter,
    run: impl FnOnce(&[(&str, &dyn ToSql)]) -> Result<T, CatalogError>,
) -> Result<T, CatalogError> {
    if query.genre.as_deref().is_some_and(|genre| !is_genre(genre)) {
        return Err(CatalogError::InvalidField("genre"));
    }
    if query.missing_release_state && query.release_state.is_some() {
        return Err(CatalogError::InvalidField("release_state"));
    }
    let title = query
        .title
        .as_deref()
        .map(normalize_title)
        .filter(|title| !title.is_empty());
    let saga = query
        .saga_id
        .as_deref()
        .map(|id| entity_id(id, "saga_id"))
        .transpose()?;
    let saga_id = saga.as_ref().map(|id| id.as_bytes().as_slice());
    let excluded_saga = query
        .exclude_saga_id
        .as_deref()
        .map(|id| entity_id(id, "exclude_saga_id"))
        .transpose()?;
    let exclude_saga_id = excluded_saga.as_ref().map(|id| id.as_bytes().as_slice());
    let media_type = query.media_type.map(MediaType::code);
    let release_state = query.release_state.map(ReleaseState::code);
    let library_profile = library.profile.as_ref().map(|id| id.as_bytes().as_slice());
    let status = library.status.map(ConsumptionStatus::code);
    let collection = library
        .collection
        .as_ref()
        .map(|id| id.as_bytes().as_slice());
    let exclude_collection = library
        .exclude_collection
        .as_ref()
        .map(|id| id.as_bytes().as_slice());
    run(&[
        (":title", &title),
        (":media_type", &media_type),
        (":release_state", &release_state),
        (":missing_release_state", &query.missing_release_state),
        (":genre", &query.genre),
        (":saga_id", &saga_id),
        (":exclude_saga_id", &exclude_saga_id),
        (":library_profile", &library_profile),
        (":status", &status),
        (":collection_id", &collection),
        (":exclude_collection_id", &exclude_collection),
    ])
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
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let media = save_catalog_in_transaction(&transaction, id, input, CoverChange::Keep)?;
    transaction.commit()?;
    Ok(media)
}

pub(crate) fn save_catalog_in_transaction(
    transaction: &Transaction<'_>,
    id: Option<&str>,
    input: MediaInput,
    cover: CoverChange,
) -> Result<Media, CatalogError> {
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
    save_work(transaction, id, input, updating)?;
    change_cover(transaction, CoverScope::Shared, id, cover)?;
    read_media(transaction, id)
}

pub(crate) fn save_work(
    connection: &Connection,
    id: Uuid,
    mut input: MediaInput,
    updating: bool,
) -> Result<(), CatalogError> {
    let (title, original_title) = normalize_input(&mut input)?;
    if updating {
        external::mark_modified(connection, id, &input)?;
    }
    write_media(
        connection,
        id,
        &input,
        &title,
        original_title.as_deref(),
        updating,
    )?;
    connection.execute(
        "DELETE FROM media_genre WHERE media_id = ?1",
        [id.as_bytes().as_slice()],
    )?;
    for code in input.genres {
        connection.execute(
            "INSERT INTO media_genre (media_id, genre_code) VALUES (?1, ?2)",
            (id.as_bytes().as_slice(), code),
        )?;
    }
    connection.execute(
        "DELETE FROM media_contributor WHERE media_id = ?1",
        [id.as_bytes().as_slice()],
    )?;
    let media_type = input.details.media_type().code();
    let mut statement = connection.prepare_cached(
        "INSERT INTO media_contributor (media_id, media_type, role, position, name, normalized_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?;
    for (role, contributors) in input.details.contributor_lists() {
        for (position, name) in contributors.iter().enumerate() {
            statement.execute((
                id.as_bytes().as_slice(),
                media_type,
                role,
                u32::try_from(position).map_err(|_| CatalogError::InvalidField(role))?,
                name,
                normalize_title(name),
            ))?;
        }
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
    let id = Uuid::new_v4();
    save_work(connection, id, input, false)?;
    attach_work(connection, profile, id, LibraryAddOutcome::Created, cover)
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
            if let Some(origin) = cover.provenance() {
                let bound = scope == CoverScope::Shared
                    && connection.query_row(
                        "SELECT EXISTS(SELECT 1 FROM external_reference
                         WHERE media_id = ?1 AND provider = ?2 AND namespace = ?3 AND external_id = ?4)",
                        rusqlite::params![owner.as_bytes().as_slice(), origin.reference.provider.code(),
                            origin.reference.namespace.code(), origin.reference.external_id],
                        |row| row.get::<_, bool>(0),
                    )?;
                if !bound {
                    return Err(CatalogError::InvalidField("cover_provenance"));
                }
            }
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
            if scope == CoverScope::Shared {
                let provenance = cover
                    .provenance()
                    .map(serde_json::to_string)
                    .transpose()
                    .map_err(|_| ProfileError::Internal)?;
                connection.execute(
                    "UPDATE media_cover SET provenance = ?2 WHERE media_id = ?1",
                    (owner.as_bytes().as_slice(), provenance),
                )?;
            }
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
    let entry = entity_id(entry_id, "entry_id")?;
    let id = entry.as_bytes().as_slice();
    let owner = profile.as_bytes().as_slice();
    let (media_id, details) = connection
        .query_row(
            "SELECT m.* FROM library_entry l JOIN media m ON m.id = l.media_id
             WHERE l.id = ?1 AND l.profile_id = ?2",
            (id, owner),
            |row| Ok((Uuid::from_bytes(row.get("id")?), read_details(row)?)),
        )
        .optional()?
        .ok_or(CatalogError::MissingLibraryEntry)?;

    match change {
        TrackingChange::Comment { personal_comment } => {
            apply_personal(
                connection,
                profile,
                PersonalChange::SetComment {
                    entry,
                    comment: personal_comment,
                },
            )
            .map_err(|error| match error {
                FoundationError::Invalid => CatalogError::InvalidField("personal_comment"),
                FoundationError::Missing => CatalogError::MissingLibraryEntry,
                FoundationError::Profile(error) => error.into(),
                FoundationError::Sqlite(error) => error.into(),
            })?;
        }
        TrackingChange::Status { status } => {
            connection.execute(
                "UPDATE library_entry SET status = ?3 WHERE id = ?1 AND profile_id = ?2",
                (id, owner, status.code()),
            )?;
        }
        TrackingChange::Rating { rating_half_points } => {
            validate_rating(rating_half_points)?;
            connection.execute(
                "UPDATE library_entry SET rating_half_points = ?3 WHERE id = ?1 AND profile_id = ?2",
                (id, owner, rating_half_points),
            )?;
        }
        TrackingChange::Progress { progress } => {
            if !details.is_serialized() {
                return Err(CatalogError::InvalidField("progress"));
            }
            let mut fields = ProgressColumns::default();
            if let Some(position) = progress {
                position.validate(details.media_type())?;
                match position {
                    TrackingProgress::Volume { volume } => fields.volume = Some(volume),
                    TrackingProgress::Chapter { chapter } => fields.chapter = Some(chapter),
                    TrackingProgress::Episode { season, episode } => {
                        fields.season = Some(season);
                        fields.episode = Some(episode);
                    }
                }
            }
            connection.execute(
                "UPDATE library_entry SET volume = ?3, chapter = ?4, season = ?5,
                 episode = ?6 WHERE id = ?1 AND profile_id = ?2",
                (
                    id,
                    owner,
                    fields.volume,
                    fields.chapter,
                    fields.season,
                    fields.episode,
                ),
            )?;
        }
    };
    read_media(connection, media_id)
}

pub(crate) fn read_media(connection: &Connection, id: Uuid) -> Result<Media, CatalogError> {
    prepare_media_reader(connection)?(id)
}

pub(crate) fn prepare_media_reader(
    connection: &Connection,
) -> Result<impl FnMut(Uuid) -> Result<Media, CatalogError> + '_, CatalogError> {
    let mut statement = connection.prepare(&format!(
        "SELECT {MEDIA_FIELDS} {MEDIA_SOURCE} {COVER_JOINS} WHERE m.id = ?1"
    ))?;
    Ok(move |id: Uuid| {
        let mut item = statement
            .query_row([id.as_bytes().as_slice()], read_row)
            .optional()?
            .ok_or(CatalogError::MissingMedia)?;
        read_related_media(connection, std::slice::from_mut(&mut item))?;
        Ok(item.1)
    })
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

    let mut contributors = connection.prepare_cached(&format!(
        "SELECT media_id, role, name FROM media_contributor
         WHERE media_id IN ({placeholders}) ORDER BY media_id, role, position"
    ))?;
    let mut rows = contributors.query(params_from_iter(
        by_id.keys().map(|id| id.as_bytes().as_slice()),
    ))?;
    let mut by_role = HashMap::<_, HashMap<String, Vec<String>>>::new();
    while let Some(row) = rows.next()? {
        let id = Uuid::from_bytes(row.get(0)?);
        by_role
            .entry(id)
            .or_default()
            .entry(row.get(1)?)
            .or_default()
            .push(row.get(2)?);
    }
    for (id, mut roles) in by_role {
        let media = by_id.get_mut(&id).ok_or(ProfileError::Internal)?;
        for (role, names) in media.input.details.contributor_lists() {
            if let Some(contributors) = roles.remove(role) {
                *names = contributors;
            }
        }
        if !roles.is_empty() {
            return Err(ProfileError::Corrupt.into());
        }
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
    let details = read_details(row)?;
    let my_tracking = read_tracking(row, &details)?;
    Ok((
        id,
        Media {
            id: id.to_string(),
            created_at: row.get("created_at")?,
            in_my_library: my_tracking.is_some(),
            referenced_by_library: false,
            average_rating_hundredths: None,
            my_tracking,
            shared_cover: read_cover_ref(
                row,
                "shared_revision",
                "shared_width",
                "shared_height",
                Some("shared_provenance"),
            )?,
            personal_cover: read_cover_ref(
                row,
                "personal_revision",
                "personal_width",
                "personal_height",
                None,
            )?,
            input: MediaInput {
                title: row.get("title")?,
                original_title: row.get("original_title")?,
                description: row.get("description")?,
                release_date: read_optional_code(row, "release_date", PartialDate::from_iso)?,
                end_date: read_optional_code(row, "end_date", PartialDate::from_iso)?,
                release_state: read_optional_code(row, "release_state", ReleaseState::from_code)?,
                genres: Vec::new(),
                details,
            },
        },
    ))
}

fn read_details(row: &Row<'_>) -> rusqlite::Result<MediaDetails> {
    let media_type = read_code(row, "media_type", MediaType::from_code)?;
    let episode_duration = || {
        let minutes = row.get("episode_duration_minutes")?;
        let variable = row.get("episode_duration_variable")?;
        match (minutes, variable) {
            (None, false) => Ok(None),
            (None, true) => Ok(Some(EpisodeDuration::Variable)),
            (Some(minutes), false) => Ok(Some(EpisodeDuration::Minutes { minutes })),
            (Some(_), true) => Err(rusqlite::Error::InvalidQuery),
        }
    };
    Ok(match media_type {
        MediaType::Book => MediaDetails::Book {
            authors: Vec::new(),
            edition: row.get("edition")?,
            page_count: row.get("page_count")?,
        },
        MediaType::Film => MediaDetails::Film {
            directors: Vec::new(),
            duration: row.get("duration")?,
        },
        MediaType::Series => MediaDetails::Series {
            seasons_count: row.get("seasons_count")?,
            episodes_count: row.get("episodes_count")?,
            creators: Vec::new(),
            episode_duration: episode_duration()?,
        },
        MediaType::Anime => MediaDetails::Anime {
            studios: Vec::new(),
            seasons_count: row.get("seasons_count")?,
            episodes_count: row.get("episodes_count")?,
            episode_duration: episode_duration()?,
            source_material: read_optional_code(row, "source_material", SourceMaterial::from_code)?,
        },
        MediaType::Manga => MediaDetails::Manga {
            format: read_code(row, "publication_format", MangaFormat::from_code)?,
            authors: Vec::new(),
            illustrators: Vec::new(),
            chapters_count: row.get("chapters_count")?,
            volume_count: row.get("volume_count")?,
            demographic: read_optional_code(row, "demographic", Demographic::from_code)?,
        },
        MediaType::Comics => MediaDetails::Comics {
            format: read_code(row, "publication_format", ComicsFormat::from_code)?,
            writers: Vec::new(),
            volume_count: row.get("volume_count")?,
            illustrators: Vec::new(),
            colorists: Vec::new(),
            publisher: row.get("publisher")?,
        },
    })
}

fn read_cover_ref(
    row: &Row<'_>,
    revision: &str,
    width: &str,
    height: &str,
    provenance: Option<&str>,
) -> rusqlite::Result<Option<CoverRef>> {
    row.get::<_, Option<[u8; 16]>>(revision)?
        .map(|revision| {
            Ok(CoverRef {
                revision: Uuid::from_bytes(revision).to_string(),
                width: row.get(width)?,
                height: row.get(height)?,
                provenance: match provenance {
                    Some(column) => row
                        .get::<_, Option<String>>(column)?
                        .map(|value| {
                            serde_json::from_str(&value).map_err(|_| rusqlite::Error::InvalidQuery)
                        })
                        .transpose()?,
                    None => None,
                },
            })
        })
        .transpose()
}

#[derive(Default)]
struct ProgressColumns {
    volume: Option<i32>,
    chapter: Option<i32>,
    season: Option<i32>,
    episode: Option<i32>,
}

fn read_tracking(row: &Row<'_>, details: &MediaDetails) -> rusqlite::Result<Option<Tracking>> {
    let Some(entry_id) = row.get::<_, Option<[u8; 16]>>("entry_id")? else {
        return Ok(None);
    };
    let progress = TrackingProgress::from_columns(
        details.media_type(),
        row.get("volume")?,
        row.get("chapter")?,
        row.get("season")?,
        row.get("episode")?,
    )
    .map_err(|_| rusqlite::Error::InvalidQuery)?;
    Ok(Some(Tracking {
        entry_id: Uuid::from_bytes(entry_id).to_string(),
        status: read_code(row, "status", ConsumptionStatus::from_code)?,
        progress: progress.filter(|_| details.is_serialized()),
        rating_half_points: row.get("rating_half_points")?,
        personal_comment: row.get("personal_comment")?,
    }))
}

#[derive(Default)]
struct Columns<'a> {
    publication_format: Option<&'static str>,
    edition: Option<&'a str>,
    page_count: Option<i32>,
    duration: Option<i32>,
    seasons_count: Option<i32>,
    episodes_count: Option<i32>,
    episode_duration: Option<EpisodeDuration>,
    source_material: Option<&'static str>,
    chapters_count: Option<i32>,
    volume_count: Option<i32>,
    demographic: Option<&'static str>,
    publisher: Option<&'a str>,
}

impl<'a> Columns<'a> {
    fn from_details(details: &'a MediaDetails) -> Self {
        match details {
            MediaDetails::Book {
                edition,
                page_count,
                ..
            } => Self {
                edition: edition.as_deref(),
                page_count: *page_count,
                ..Self::default()
            },
            MediaDetails::Film { duration, .. } => Self {
                duration: *duration,
                ..Self::default()
            },
            MediaDetails::Series {
                seasons_count,
                episodes_count,
                episode_duration,
                ..
            } => Self {
                seasons_count: *seasons_count,
                episodes_count: *episodes_count,
                episode_duration: *episode_duration,
                ..Self::default()
            },
            MediaDetails::Anime {
                seasons_count,
                episodes_count,
                episode_duration,
                source_material,
                ..
            } => Self {
                seasons_count: *seasons_count,
                episodes_count: *episodes_count,
                episode_duration: *episode_duration,
                source_material: source_material.map(SourceMaterial::code),
                ..Self::default()
            },
            MediaDetails::Manga {
                format,
                chapters_count,
                volume_count,
                demographic,
                ..
            } => Self {
                publication_format: Some(format.code()),
                chapters_count: *chapters_count,
                volume_count: *volume_count,
                demographic: demographic.map(Demographic::code),
                ..Self::default()
            },
            MediaDetails::Comics {
                format,
                volume_count,
                publisher,
                ..
            } => Self {
                publication_format: Some(format.code()),
                volume_count: *volume_count,
                publisher: publisher.as_deref(),
                ..Self::default()
            },
        }
    }
}

fn write_media(
    connection: &Connection,
    id: Uuid,
    input: &MediaInput,
    normalized_title: &str,
    normalized_original_title: Option<&str>,
    updating: bool,
) -> Result<(), CatalogError> {
    let details = Columns::from_details(&input.details);
    let minutes = match details.episode_duration {
        Some(EpisodeDuration::Minutes { minutes }) => Some(minutes),
        _ => None,
    };
    let changed = connection.prepare_cached(
        "INSERT INTO media (id, media_type, title, normalized_title, original_title, normalized_original_title,
         description, release_date, end_date, release_state, publication_format, edition, page_count,
         duration, seasons_count, episodes_count, episode_duration_minutes,
         episode_duration_variable, source_material, chapters_count, volume_count, demographic, publisher)
         VALUES (:id, :media_type, :title, :normalized_title, :original_title, :normalized_original_title,
         :description, :release_date, :end_date, :release_state, :publication_format, :edition, :page_count,
         :duration, :seasons_count, :episodes_count, :episode_duration_minutes,
         :episode_duration_variable, :source_material, :chapters_count, :volume_count, :demographic, :publisher)
         ON CONFLICT(id) DO UPDATE SET
         title = excluded.title, normalized_title = excluded.normalized_title,
         original_title = excluded.original_title, normalized_original_title = excluded.normalized_original_title,
         description = excluded.description, release_date = excluded.release_date,
         end_date = excluded.end_date, release_state = excluded.release_state,
         publication_format = excluded.publication_format, edition = excluded.edition,
         page_count = excluded.page_count, duration = excluded.duration,
         seasons_count = excluded.seasons_count, episodes_count = excluded.episodes_count,
         episode_duration_minutes = excluded.episode_duration_minutes,
         episode_duration_variable = excluded.episode_duration_variable, source_material = excluded.source_material,
         chapters_count = excluded.chapters_count, volume_count = excluded.volume_count,
         demographic = excluded.demographic, publisher = excluded.publisher
         WHERE :updating",
    )?.execute(
        named_params! {
            ":id": id.as_bytes().as_slice(),
            ":media_type": input.details.media_type().code(),
            ":updating": updating,
            ":title": input.title,
            ":normalized_title": normalized_title,
            ":original_title": input.original_title,
            ":normalized_original_title": normalized_original_title,
            ":description": input.description,
            ":release_date": input.release_date.map(PartialDate::to_iso),
            ":end_date": input.end_date.map(PartialDate::to_iso),
            ":release_state": input.release_state.map(ReleaseState::code),
            ":publication_format": details.publication_format,
            ":edition": details.edition,
            ":page_count": details.page_count,
            ":duration": details.duration,
            ":seasons_count": details.seasons_count,
            ":episodes_count": details.episodes_count,
            ":episode_duration_minutes": minutes,
            ":episode_duration_variable": details.episode_duration == Some(EpisodeDuration::Variable),
            ":source_material": details.source_material,
            ":chapters_count": details.chapters_count,
            ":volume_count": details.volume_count,
            ":demographic": details.demographic,
            ":publisher": details.publisher,
        },
    )?;
    if changed != 1 {
        return Err(ProfileError::Internal.into());
    }
    Ok(())
}

#[cfg(test)]
mod random_tests {
    use super::*;
    use crate::catalog::tests::{Database, book, input, query};

    #[test]
    fn random_offsets_cover_every_matching_work_despite_pagination() {
        let database = Database::new();
        let mut connection = database.open();
        let mut expected = Vec::new();
        for title in ["Tide Alpha", "Tide Beta", "Tide Gamma", "Harbor"] {
            let item = save(&mut connection, None, input(title, book())).unwrap();
            if title.starts_with("Tide") {
                expected.push(item.id);
            }
        }
        let query = CatalogQuery {
            title: Some("tide".into()),
            media_type: Some(MediaType::Book),
            release_state: Some(ReleaseState::Complete),
            genre: Some("SCI-FI".into()),
            page: 1,
            size: 1,
            ..query()
        };
        let page = list(&mut connection, query.clone()).unwrap();
        assert_eq!(page.total, 3);
        assert_eq!(page.items.len(), 1);
        let changes = connection.total_changes();
        let transaction = connection.transaction().unwrap();
        let mut selected = (0..3)
            .map(|offset| {
                pick_filtered(&transaction, &query, LibraryFilter::default(), |count| {
                    assert_eq!(count, 3);
                    offset
                })
                .unwrap()
                .unwrap()
            })
            .collect::<Vec<_>>();
        let empty = CatalogQuery {
            title: Some("Missing".into()),
            ..query
        };
        assert_eq!(
            pick_filtered(
                &transaction,
                &empty,
                LibraryFilter::default(),
                |_| unreachable!()
            )
            .unwrap(),
            None
        );
        transaction.commit().unwrap();
        selected.sort();
        expected.sort();
        assert_eq!(selected, expected);
        assert_eq!(connection.total_changes(), changes);
    }
}
