use std::collections::BTreeSet;

use rusqlite::{Connection, Transaction};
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
    Create { id: Uuid, name: String },
    ReplaceMembers { saga: Uuid, works: Vec<Uuid> },
    Delete { saga: Uuid },
}

pub enum PersonalChange {
    SetComment {
        entry: Uuid,
        comment: Option<String>,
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

fn collection_name(name: &str) -> Result<(&str, String), FoundationError> {
    let name = valid_name(name)?;
    let normalized = name
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
        .nfc()
        .collect();
    Ok((name, normalized))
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
        SagaChange::ReplaceMembers { saga, works } => {
            let exists: bool = transaction.query_row(
                "SELECT EXISTS(SELECT 1 FROM saga WHERE id = ?1)",
                [id_bytes(&saga)],
                |row| row.get(0),
            )?;
            if !exists {
                return Err(FoundationError::Missing);
            }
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
    }
    Ok(())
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
                     WHERE c.profile_id = ?1 AND c.id = ?2 AND e.id = ?3",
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
