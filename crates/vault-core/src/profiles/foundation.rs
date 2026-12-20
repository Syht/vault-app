use std::collections::BTreeSet;

use rusqlite::{Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SortScope {
    Catalog,
    Library,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SortDirection {
    Ascending,
    Descending,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SortCriterion {
    Title,
    ReleaseDate,
    SharedMeanRating,
    PersonalRating,
    MediaType,
    ReleaseState,
    ConsumptionStatus,
    BookPageCount,
    BookAuthor,
    FilmDuration,
    FilmDirector,
    SeriesSeasonsCount,
    SeriesEpisodesCount,
    SeriesEpisodeDuration,
    AnimeSeasonsCount,
    AnimeEpisodesCount,
    AnimeEpisodeDuration,
    MangaChaptersCount,
    MangaVolumeCount,
    MangaAuthor,
    ComicsVolumeCount,
    ComicsAuthor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SortKey {
    pub criterion: SortCriterion,
    pub direction: SortDirection,
}

macro_rules! storage_codes {
    ($kind:ty, $($variant:ident => $code:literal),+ $(,)?) => {
        impl $kind {
            pub(crate) fn code(self) -> &'static str {
                match self { $(Self::$variant => $code),+ }
            }

            pub(crate) fn from_code(code: &str) -> rusqlite::Result<Self> {
                match code {
                    $($code => Ok(Self::$variant),)+
                    _ => Err(rusqlite::Error::InvalidQuery),
                }
            }
        }
    };
}

storage_codes!(SortScope, Catalog => "catalog", Library => "library");
storage_codes!(SortDirection, Ascending => "ascending", Descending => "descending");
storage_codes!(
    SortCriterion,
    Title => "title",
    ReleaseDate => "release_date",
    SharedMeanRating => "shared_mean_rating",
    PersonalRating => "personal_rating",
    MediaType => "media_type",
    ReleaseState => "release_state",
    ConsumptionStatus => "consumption_status",
    BookPageCount => "book_page_count",
    BookAuthor => "book_author",
    FilmDuration => "film_duration",
    FilmDirector => "film_director",
    SeriesSeasonsCount => "series_seasons_count",
    SeriesEpisodesCount => "series_episodes_count",
    SeriesEpisodeDuration => "series_episode_duration",
    AnimeSeasonsCount => "anime_seasons_count",
    AnimeEpisodesCount => "anime_episodes_count",
    AnimeEpisodeDuration => "anime_episode_duration",
    MangaChaptersCount => "manga_chapters_count",
    MangaVolumeCount => "manga_volume_count",
    MangaAuthor => "manga_author",
    ComicsVolumeCount => "comics_volume_count",
    ComicsAuthor => "comics_author",
);

#[derive(Debug)]
pub enum FoundationError {
    Invalid,
    Missing,
    Profile(super::ProfileError),
    Sqlite(rusqlite::Error),
}

impl From<rusqlite::Error> for FoundationError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Sqlite(error)
    }
}

impl From<super::ProfileError> for FoundationError {
    fn from(error: super::ProfileError) -> Self {
        Self::Profile(error)
    }
}

pub enum SagaChange {
    Create {
        id: Uuid,
        name: String,
    },
    Rename {
        saga: Uuid,
        name: String,
    },
    AppendMembers {
        saga: Uuid,
        works: Vec<Uuid>,
    },
    RemoveMember {
        saga: Uuid,
        work: Uuid,
    },
    ReplaceMembers {
        saga: Uuid,
        works: Vec<Uuid>,
    },
    Save {
        saga: Uuid,
        name: String,
        works: Vec<Uuid>,
        create: bool,
    },
    Delete {
        saga: Uuid,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SagaSummary {
    pub id: String,
    pub name: String,
    pub work_count: u32,
}

#[derive(Debug, Serialize)]
pub struct SagaDetail {
    pub saga: SagaSummary,
    pub works: Vec<crate::catalog::Media>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WorkSagaChanges {
    pub add: Vec<Uuid>,
    pub remove: Vec<Uuid>,
    pub create: Option<String>,
}

pub(crate) fn apply_work_sagas(
    transaction: &Transaction<'_>,
    work_id: &str,
    changes: WorkSagaChanges,
) -> Result<(), crate::catalog::CatalogError> {
    use crate::catalog::{CatalogError, store::media_id};
    let work = media_id(work_id)?;
    let WorkSagaChanges {
        mut add,
        remove,
        create,
    } = changes;
    let map_error = |error| match error {
        FoundationError::Invalid | FoundationError::Missing => {
            CatalogError::InvalidField("saga_id")
        }
        FoundationError::Profile(error) => error.into(),
        FoundationError::Sqlite(error) => error.into(),
    };
    if let Some(name) = create {
        let id = Uuid::new_v4();
        apply_saga(transaction, SagaChange::Create { id, name }).map_err(map_error)?;
        add.push(id);
    }
    for saga in remove {
        apply_saga(transaction, SagaChange::RemoveMember { saga, work }).map_err(map_error)?;
    }
    for saga in add {
        apply_saga(
            transaction,
            SagaChange::AppendMembers {
                saga,
                works: vec![work],
            },
        )
        .map_err(map_error)?;
    }
    Ok(())
}

pub(crate) fn list_sagas(
    connection: &Connection,
    work: Option<Uuid>,
    search: Option<&str>,
) -> Result<Vec<SagaSummary>, FoundationError> {
    let mut statement = connection.prepare(
        "SELECT s.id, s.name, count(m.media_id)
         FROM saga s LEFT JOIN saga_member m ON m.saga_id = s.id
         WHERE (?1 IS NULL OR EXISTS (
             SELECT 1 FROM saga_member link WHERE link.saga_id = s.id AND link.media_id = ?1
         ))
         GROUP BY s.id",
    )?;
    let search = search.map(normalized_name);
    let mut entries = Vec::new();
    for row in statement.query_map([work.as_ref().map(id_bytes)], |row| {
        Ok(SagaSummary {
            id: Uuid::from_bytes(row.get(0)?).to_string(),
            name: row.get(1)?,
            work_count: row.get(2)?,
        })
    })? {
        let summary = row?;
        let name = normalized_name(&summary.name);
        if search.as_ref().is_none_or(|search| name.contains(search)) {
            entries.push((name, summary));
        }
    }
    entries.sort_unstable_by(|(left_name, left), (right_name, right)| {
        (left_name, &left.name, &left.id).cmp(&(right_name, &right.name, &right.id))
    });
    Ok(entries.into_iter().map(|(_, summary)| summary).collect())
}

pub(crate) fn read_saga(
    connection: &Connection,
    saga: Uuid,
) -> Result<SagaDetail, crate::catalog::CatalogError> {
    let name = connection
        .query_row(
            "SELECT name FROM saga WHERE id = ?1",
            [id_bytes(&saga)],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(crate::catalog::CatalogError::MissingMedia)?;
    let mut statement = connection
        .prepare("SELECT media_id FROM saga_member WHERE saga_id = ?1 ORDER BY position")?;
    let mut works = Vec::new();
    for row in statement.query_map([id_bytes(&saga)], |row| Ok(Uuid::from_bytes(row.get(0)?)))? {
        works.push(crate::catalog::store::read_media(connection, row?)?);
    }
    let work_count = u32::try_from(works.len()).map_err(|_| super::ProfileError::Internal)?;
    Ok(SagaDetail {
        saga: SagaSummary {
            id: saga.to_string(),
            name,
            work_count,
        },
        works,
    })
}

#[derive(serde::Serialize)]
pub struct CollectionSummary {
    pub id: String,
    pub name: String,
    pub work_count: u32,
    pub contains_entry: bool,
}

pub(crate) fn list_collections(
    connection: &Connection,
    profile: Uuid,
    entry: Option<Uuid>,
) -> Result<Vec<CollectionSummary>, FoundationError> {
    let mut statement = connection.prepare(
        "SELECT c.id, c.name, count(m.entry_id), coalesce(max(m.entry_id = ?2), 0)
         FROM personal_collection c LEFT JOIN collection_member m
           ON m.profile_id = c.profile_id AND m.collection_id = c.id
         WHERE c.profile_id = ?1 GROUP BY c.id ORDER BY c.normalized_name, c.id",
    )?;
    let rows = statement.query_map((id_bytes(&profile), entry.as_ref().map(id_bytes)), |row| {
        Ok(CollectionSummary {
            id: Uuid::from_bytes(row.get(0)?).to_string(),
            name: row.get(1)?,
            work_count: row.get(2)?,
            contains_entry: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub enum PersonalChange {
    SetComment {
        entry: Uuid,
        comment: Option<String>,
    },
    CreateCollectionWithEntry {
        id: Uuid,
        name: String,
        entry: Uuid,
    },
    AddCollectionMembers {
        collection: Uuid,
        entries: Vec<Uuid>,
    },
    CreateCollection {
        id: Uuid,
        name: String,
    },
    RenameCollection {
        collection: Uuid,
        name: String,
    },
    DeleteCollection {
        collection: Uuid,
    },
    SetMembership {
        collection: Uuid,
        entry: Uuid,
        included: bool,
    },
    ReplaceSort {
        scope: SortScope,
        keys: Vec<SortKey>,
    },
}

fn id_bytes(id: &Uuid) -> &[u8] {
    id.as_bytes()
}

fn valid_name(name: &str) -> Result<&str, FoundationError> {
    let name = name.trim();
    if name.is_empty() || name.contains('\0') || name.chars().count() > 255 {
        return Err(FoundationError::Invalid);
    }
    Ok(name)
}

pub(crate) fn normalized_name(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
        .nfc()
        .collect()
}

pub(crate) fn matching_sagas(
    connection: &Connection,
    name: &str,
) -> Result<Vec<SagaSummary>, FoundationError> {
    let normalized = normalized_name(valid_name(name)?);
    let mut candidates = list_sagas(connection, None, Some(&normalized))?;
    candidates.retain(|candidate| normalized_name(&candidate.name) == normalized);
    Ok(candidates)
}

fn collection_name(name: &str) -> Result<(&str, String), FoundationError> {
    let name = valid_name(name)?;
    Ok((name, normalized_name(name)))
}

fn changed(count: usize) -> Result<(), FoundationError> {
    if count == 0 {
        return Err(FoundationError::Missing);
    }
    Ok(())
}

pub(crate) fn apply_saga(
    transaction: &Transaction<'_>,
    change: SagaChange,
) -> Result<(), FoundationError> {
    match change {
        SagaChange::Create { id, name } => {
            transaction.execute(
                "INSERT INTO saga (id, name) VALUES (?1, ?2)",
                (id_bytes(&id), valid_name(&name)?),
            )?;
        }
        SagaChange::Rename { saga, name } => {
            changed(transaction.execute(
                "UPDATE saga SET name = ?2 WHERE id = ?1",
                (id_bytes(&saga), valid_name(&name)?),
            )?)?;
        }
        SagaChange::AppendMembers { saga, works } => {
            require_saga(transaction, saga)?;
            let mut append = transaction.prepare_cached(
                "INSERT INTO saga_member (saga_id, media_id, position)
                 SELECT ?1, ?2, COALESCE(MAX(position), 0) + 1
                 FROM saga_member WHERE saga_id = ?1
                 ON CONFLICT(saga_id, media_id) DO NOTHING",
            )?;
            for work in &works {
                append.execute((id_bytes(&saga), id_bytes(work)))?;
            }
        }
        SagaChange::RemoveMember { saga, work } => {
            require_saga(transaction, saga)?;
            transaction.execute(
                "DELETE FROM saga_member WHERE saga_id = ?1 AND media_id = ?2",
                (id_bytes(&saga), id_bytes(&work)),
            )?;
        }
        SagaChange::ReplaceMembers { saga, works } => {
            require_saga(transaction, saga)?;
            transaction.execute(
                "DELETE FROM saga_member WHERE saga_id = ?1",
                [id_bytes(&saga)],
            )?;
            for (index, work) in works.iter().enumerate() {
                transaction.execute(
                    "INSERT INTO saga_member (saga_id, media_id, position) VALUES (?1, ?2, ?3)",
                    (
                        id_bytes(&saga),
                        id_bytes(work),
                        i64::try_from(index + 1).map_err(|_| FoundationError::Invalid)?,
                    ),
                )?;
            }
        }
        SagaChange::Delete { saga } => {
            changed(transaction.execute("DELETE FROM saga WHERE id = ?1", [id_bytes(&saga)])?)?
        }
        SagaChange::Save {
            saga,
            name,
            works,
            create,
        } => {
            let name_change = if create {
                SagaChange::Create { id: saga, name }
            } else {
                SagaChange::Rename { saga, name }
            };
            apply_saga(transaction, name_change)?;
            apply_saga(transaction, SagaChange::ReplaceMembers { saga, works })?;
        }
    }
    Ok(())
}

fn require_saga(connection: &Connection, saga: Uuid) -> Result<(), FoundationError> {
    let exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM saga WHERE id = ?1)",
        [id_bytes(&saga)],
        |row| row.get(0),
    )?;
    if exists {
        Ok(())
    } else {
        Err(FoundationError::Missing)
    }
}

pub(crate) fn apply_personal(
    transaction: &Transaction<'_>,
    profile: Uuid,
    change: PersonalChange,
) -> Result<(), FoundationError> {
    let owner = id_bytes(&profile);
    match change {
        PersonalChange::SetComment { entry, comment } => {
            let comment = comment.as_deref();
            if comment.is_some_and(|text| text.contains('\0') || text.chars().count() > 4000) {
                return Err(FoundationError::Invalid);
            }
            let comment = comment.filter(|text| !text.trim().is_empty());
            changed(transaction.execute(
                "UPDATE library_entry SET personal_comment = ?3 WHERE profile_id = ?1 AND id = ?2",
                (owner, id_bytes(&entry), comment),
            )?)?;
        }
        PersonalChange::CreateCollectionWithEntry { id, name, entry } => {
            apply_personal(
                transaction,
                profile,
                PersonalChange::CreateCollection { id, name },
            )?;
            apply_personal(
                transaction,
                profile,
                PersonalChange::SetMembership {
                    collection: id,
                    entry,
                    included: true,
                },
            )?;
        }
        PersonalChange::AddCollectionMembers {
            collection,
            entries,
        } => {
            for entry in entries.into_iter().collect::<BTreeSet<_>>() {
                apply_personal(
                    transaction,
                    profile,
                    PersonalChange::SetMembership {
                        collection,
                        entry,
                        included: true,
                    },
                )?;
            }
        }
        PersonalChange::CreateCollection { id, name } => {
            let (name, normalized) = collection_name(&name)?;
            transaction.execute(
                "INSERT INTO personal_collection (id, profile_id, name, normalized_name)
                 VALUES (?1, ?2, ?3, ?4)",
                (id_bytes(&id), owner, name, normalized),
            )?;
        }
        PersonalChange::RenameCollection { collection, name } => {
            let (name, normalized) = collection_name(&name)?;
            changed(transaction.execute(
                "UPDATE personal_collection SET name = ?3, normalized_name = ?4
                 WHERE profile_id = ?1 AND id = ?2",
                (owner, id_bytes(&collection), name, normalized),
            )?)?;
        }
        PersonalChange::DeleteCollection { collection } => {
            changed(transaction.execute(
                "DELETE FROM personal_collection WHERE profile_id = ?1 AND id = ?2",
                (owner, id_bytes(&collection)),
            )?)?;
        }
        PersonalChange::SetMembership {
            collection,
            entry,
            included,
        } => {
            let parameters = (owner, id_bytes(&collection), id_bytes(&entry));
            if included {
                changed(transaction.execute(
                    "INSERT INTO collection_member (profile_id, collection_id, entry_id)
                     SELECT c.profile_id, c.id, e.id FROM personal_collection c
                     JOIN library_entry e ON e.profile_id = c.profile_id
                     WHERE c.profile_id = ?1 AND c.id = ?2 AND e.id = ?3
                     ON CONFLICT(collection_id, entry_id) DO UPDATE SET entry_id = excluded.entry_id",
                    parameters,
                )?)?;
            } else {
                changed(transaction.execute(
                    "DELETE FROM collection_member WHERE profile_id = ?1
                     AND collection_id = ?2 AND entry_id = ?3",
                    parameters,
                )?)?;
            }
        }
        PersonalChange::ReplaceSort { scope, keys } => {
            validate_sort(scope, &keys)?;
            transaction.execute(
                "DELETE FROM profile_sort_criterion WHERE profile_id = ?1 AND scope = ?2",
                (owner, scope.code()),
            )?;
            for (index, key) in keys.iter().enumerate() {
                transaction.execute(
                    "INSERT INTO profile_sort_criterion (profile_id, scope, position, criterion, direction)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    (owner, scope.code(), i64::try_from(index + 1).map_err(|_| FoundationError::Invalid)?, key.criterion.code(), key.direction.code()),
                )?;
            }
        }
    }
    Ok(())
}

fn validate_sort(scope: SortScope, keys: &[SortKey]) -> Result<(), FoundationError> {
    let mut seen = BTreeSet::new();
    for key in keys {
        if !seen.insert(key.criterion)
            || (scope == SortScope::Catalog
                && matches!(
                    key.criterion,
                    SortCriterion::PersonalRating | SortCriterion::ConsumptionStatus
                ))
        {
            return Err(FoundationError::Invalid);
        }
    }
    Ok(())
}

pub(crate) fn read_sort(
    connection: &Connection,
    profile: Uuid,
    scope: SortScope,
) -> rusqlite::Result<Vec<SortKey>> {
    connection
        .prepare(
            "SELECT criterion, direction FROM profile_sort_criterion
             WHERE profile_id = ?1 AND scope = ?2 ORDER BY position",
        )?
        .query_map((id_bytes(&profile), scope.code()), |row| {
            Ok(SortKey {
                criterion: SortCriterion::from_code(row.get_ref(0)?.as_str()?)?,
                direction: SortDirection::from_code(row.get_ref(1)?.as_str()?)?,
            })
        })?
        .collect()
}
