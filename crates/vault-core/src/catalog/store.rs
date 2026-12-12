use rusqlite::{
    Connection, OptionalExtension, Row, Transaction, TransactionBehavior, named_params,
};
use uuid::Uuid;

use crate::profiles::ProfileError;

use super::{
    AdaptedFrom, CatalogError, CatalogPage, CatalogQuery, Demographic, EpisodeFormat, GENRES,
    LibraryAddOutcome, LibraryAddResult, Media, MediaDetails, MediaInput, MediaType, ReleaseState,
    titles::normalize_title,
    validation::{cents, format_cents, is_genre, media_id, title_key},
};

const FILTER: &str = "FROM media m
    WHERE (:title IS NULL OR instr(m.normalized_title, :title) > 0)
      AND (:media_type IS NULL OR m.media_type = :media_type)
      AND (:release_state IS NULL OR m.release_state = :release_state)
      AND (:genre IS NULL OR EXISTS (SELECT 1 FROM media_genre g WHERE g.media_id = m.id AND g.genre_code = :genre))
      AND (:library_profile IS NULL OR EXISTS (
          SELECT 1 FROM library_entry l WHERE l.profile_id = :library_profile AND l.media_id = m.id
      ))";

const MEDIA_FIELDS: &str = "m.*,
    EXISTS (SELECT 1 FROM library_entry l WHERE l.media_id = m.id
            AND l.profile_id = (SELECT profile_id FROM active_profile)) AS in_my_library,
    EXISTS (SELECT 1 FROM library_entry l WHERE l.media_id = m.id) AS referenced_by_library";

pub(crate) fn list(
    connection: &mut Connection,
    query: CatalogQuery,
) -> Result<CatalogPage, CatalogError> {
    let transaction = connection.transaction()?;
    let result = list_filtered(&transaction, query, None)?;
    transaction.commit()?;
    Ok(result)
}

pub(crate) fn list_filtered(
    connection: &Connection,
    query: CatalogQuery,
    library_profile: Option<Uuid>,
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
    let total = connection.query_row(
        &format!("SELECT count(*) {FILTER}"),
        named_params! {":title": title, ":media_type": media_type, ":release_state": release_state, ":genre": query.genre, ":library_profile": library_profile},
        |row| row.get::<_, i64>(0),
    )?;
    let total = u64::try_from(total).map_err(|_| ProfileError::Internal)?;
    let mut items = {
        let mut statement = connection.prepare(&format!(
            "SELECT {MEDIA_FIELDS} {FILTER} ORDER BY m.normalized_title COLLATE BINARY, m.id LIMIT :size OFFSET :offset"
        ))?;
        let rows = statement.query_map(
            named_params! {":title": title, ":media_type": media_type, ":release_state": release_state, ":genre": query.genre, ":library_profile": library_profile, ":size": query.size, ":offset": offset},
            read_row,
        )?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    for (id, media) in &mut items {
        media.input.genres = read_genres(connection, *id)?;
    }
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

pub(crate) fn save(
    connection: &mut Connection,
    id: Option<&str>,
    input: MediaInput,
) -> Result<Media, CatalogError> {
    let normalized_title = title_key(&input)?;
    let details = Columns::from_details(&input.details)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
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
    let exists = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM media WHERE id = ?1)",
        [id.as_bytes().as_slice()],
        |row| row.get::<_, bool>(0),
    )?;
    if !exists {
        return Err(CatalogError::MissingMedia);
    }
    attach_work(connection, profile, id, LibraryAddOutcome::Reused)
}

pub(crate) fn create_and_add_to_library(
    connection: &Transaction<'_>,
    profile: Uuid,
    input: MediaInput,
) -> Result<LibraryAddResult, CatalogError> {
    let normalized_title = title_key(&input)?;
    let details = Columns::from_details(&input.details)?;
    let existing = connection.query_row(
        "SELECT id FROM media WHERE media_type = ?1 AND normalized_title = ?2 AND release_date IS ?3",
        (input.details.media_type().code(), normalized_title.as_str(), input.release_date.as_deref()),
        |row| row.get(0).map(Uuid::from_bytes),
    ).optional()?;
    if let Some(id) = existing {
        return attach_work(connection, profile, id, LibraryAddOutcome::Reused);
    }
    let id = Uuid::new_v4();
    save_work(connection, id, &input, &normalized_title, &details, false)?;
    attach_work(connection, profile, id, LibraryAddOutcome::Created)
}

fn attach_work(
    connection: &Transaction<'_>,
    profile: Uuid,
    id: Uuid,
    outcome: LibraryAddOutcome,
) -> Result<LibraryAddResult, CatalogError> {
    let changed = connection.execute(
        "INSERT INTO library_entry (id, profile_id, media_id) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile_id, media_id) DO NOTHING",
        (
            Uuid::new_v4().as_bytes().as_slice(),
            profile.as_bytes().as_slice(),
            id.as_bytes().as_slice(),
        ),
    )?;
    Ok(LibraryAddResult {
        media: read_media(connection, id)?,
        outcome: if changed == 0 {
            LibraryAddOutcome::AlreadyPresent
        } else {
            outcome
        },
    })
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

fn read_media(connection: &Connection, id: Uuid) -> Result<Media, CatalogError> {
    let (_, mut media) = connection
        .query_row(
            &format!("SELECT {MEDIA_FIELDS} FROM media m WHERE m.id = ?1"),
            [id.as_bytes().as_slice()],
            read_row,
        )
        .optional()?
        .ok_or(CatalogError::MissingMedia)?;
    media.input.genres = read_genres(connection, id)?;
    Ok(media)
}

fn read_genres(connection: &Connection, id: Uuid) -> Result<Vec<String>, CatalogError> {
    let mut statement = connection.prepare_cached(
        "SELECT genre_code FROM media_genre WHERE media_id = ?1 ORDER BY genre_code",
    )?;
    let rows = statement.query_map([id.as_bytes().as_slice()], |row| row.get(0))?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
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
    let details = match read_code(row, "media_type", MediaType::from_code)? {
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
    Ok((
        id,
        Media {
            id: id.to_string(),
            created_at: row.get("created_at")?,
            in_my_library: row.get("in_my_library")?,
            referenced_by_library: row.get("referenced_by_library")?,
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
                .map(|value| cents(value).ok_or(CatalogError::InvalidField(field)))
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
                page_count: *page_count,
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
                duration: *duration,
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
                seasons_count: *seasons_count,
                episodes_count: *episodes_count,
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
                episodes_count: *episodes_count,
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
                chapters_count: *chapters_count,
                volume_count: *volume_count,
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
                volume_count: *volume_count,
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
