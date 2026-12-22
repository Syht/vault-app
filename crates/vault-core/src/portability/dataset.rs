use std::collections::{BTreeMap, BTreeSet};

mod foundation;
mod legacy_grouping;
use foundation::PortableFoundation;

use rusqlite::{Connection, Transaction};
use serde::{Deserialize, Serialize};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::{Uuid, Variant};

use crate::{
    catalog::{
        CatalogError, ConsumptionStatus, MediaInput, TrackingProgress, store,
        validation::normalize_input,
    },
    covers::{CoverProvenance, validate_stored_jpeg},
    discovery::ExternalSource,
};

#[derive(Debug)]
pub enum DatasetError {
    Invalid,
    Spool(std::io::Error),
    Sqlite(rusqlite::Error),
    Foundation(crate::profiles::foundation::FoundationError),
    Catalog(CatalogError),
}

impl DatasetError {
    /// Only deterministic violations while populating a fresh staging store
    /// establish invalid input. A failure to access that store proves nothing.
    pub fn invalid_input(&self) -> bool {
        use crate::profiles::foundation::FoundationError;
        match self {
            Self::Invalid
            | Self::Foundation(FoundationError::Invalid | FoundationError::Missing) => true,
            Self::Sqlite(e) | Self::Foundation(FoundationError::Sqlite(e)) => {
                e.sqlite_error_code() == Some(rusqlite::ErrorCode::ConstraintViolation)
            }
            Self::Catalog(CatalogError::Storage(_))
            | Self::Spool(_)
            | Self::Foundation(FoundationError::Profile(_)) => false,
            Self::Catalog(_) => true,
        }
    }
}

impl From<rusqlite::Error> for DatasetError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Sqlite(error)
    }
}

impl From<CatalogError> for DatasetError {
    fn from(error: CatalogError) -> Self {
        Self::Catalog(error)
    }
}

/// Logical v1 data. JPEG blocks are stored separately, in descriptor order.
#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PortableDataset {
    exported_at: String,
    profiles: Vec<PortableProfile>,
    works: Vec<PortableWork>,
    library: Vec<PortableEntry>,
    covers: Vec<PortableCover>,
    #[serde(skip)]
    foundation: PortableFoundation,
}

#[derive(Serialize)]
pub(super) struct WireV2<'a> {
    data: &'a PortableDataset,
    foundation: &'a PortableFoundation,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadV2 {
    data: PortableDataset,
    foundation: PortableFoundation,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableProfile {
    id: String,
    name: String,
    created_at: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableWork {
    id: String,
    created_at: String,
    #[serde(deserialize_with = "legacy_grouping::metadata")]
    metadata: MediaInput,
    #[serde(deserialize_with = "legacy_grouping::sources")]
    sources: Vec<ExternalSource>,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableEntry {
    id: String,
    profile: String,
    work: String,
    status: ConsumptionStatus,
    rating_half_points: Option<u8>,
    volume: Option<i32>,
    chapter: Option<i32>,
    season: Option<i32>,
    episode: Option<i32>,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableCover {
    owner: CoverOwner,
    width: u32,
    height: u32,
    provenance: Option<CoverProvenance>,
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(
    tag = "scope",
    content = "id",
    rename_all = "snake_case",
    deny_unknown_fields
)]
enum CoverOwner {
    Shared(String),
    Personal(String),
}

fn row_uuid(row: &rusqlite::Row<'_>, column: usize) -> rusqlite::Result<String> {
    Ok(Uuid::from_bytes(row.get(column)?).to_string())
}

fn parse_uuid(value: &str) -> Result<Uuid, DatasetError> {
    let id = Uuid::parse_str(value).map_err(|_| DatasetError::Invalid)?;
    if id.get_version_num() != 4 || id.get_variant() != Variant::RFC4122 || id.to_string() != value
    {
        return Err(DatasetError::Invalid);
    }
    Ok(id)
}

pub(super) fn validate_timestamp(value: &str) -> Result<(), DatasetError> {
    OffsetDateTime::parse(value, &Rfc3339)
        .map(|_| ())
        .map_err(|_| DatasetError::Invalid)
}

fn validate_text(value: &str) -> Result<(), DatasetError> {
    if value.trim().is_empty() || value.contains('\0') {
        return Err(DatasetError::Invalid);
    }
    Ok(())
}

impl PortableDataset {
    pub(super) fn wire(&self) -> WireV2<'_> {
        WireV2 {
            data: self,
            foundation: &self.foundation,
        }
    }

    pub(super) fn decode(version: u32, json: &[u8]) -> serde_json::Result<Self> {
        if version == super::LEGACY_VERSION {
            return serde_json::from_slice(json);
        }
        let ReadV2 {
            mut data,
            foundation,
        } = serde_json::from_slice(json)?;
        data.foundation = foundation;
        Ok(data)
    }

    pub(super) fn has_sagas(&self) -> bool {
        !self.foundation.sagas.is_empty()
    }

    /// Capture metadata within the caller's SQLite snapshot.
    pub fn capture(
        connection: &Transaction<'_>,
        exported_at: String,
    ) -> Result<Self, DatasetError> {
        validate_timestamp(&exported_at)?;
        let profiles = connection
            .prepare("SELECT id, name, created_at FROM profile ORDER BY id")?
            .query_map([], |row| {
                Ok(PortableProfile {
                    id: row_uuid(row, 0)?,
                    name: row.get(1)?,
                    created_at: row.get(2)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut works = Vec::new();
        let mut read_media = store::prepare_media_reader(connection)?;
        let mut read_sources = store::external::prepare_source_reader(connection)?;
        let mut statement = connection.prepare("SELECT id FROM media ORDER BY id")?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let id = Uuid::from_bytes(row.get(0)?);
            let work = read_media(id)?;
            works.push(PortableWork {
                id: work.id,
                created_at: work.created_at,
                metadata: work.input,
                sources: read_sources(id)?,
            });
        }
        let library = connection
            .prepare(
                "SELECT id, profile_id, media_id, status, rating_half_points,
                        volume, chapter, season, episode
                 FROM library_entry ORDER BY id",
            )?
            .query_map([], |row| {
                let code: String = row.get(3)?;
                let status =
                    ConsumptionStatus::from_code(&code).ok_or(rusqlite::Error::InvalidQuery)?;
                Ok(PortableEntry {
                    id: row_uuid(row, 0)?,
                    profile: row_uuid(row, 1)?,
                    work: row_uuid(row, 2)?,
                    status,
                    rating_half_points: row.get(4)?,
                    volume: row.get(5)?,
                    chapter: row.get(6)?,
                    season: row.get(7)?,
                    episode: row.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut covers = Vec::new();
        let mut statement = connection.prepare(
            "SELECT 0 AS personal, media_id AS owner, width, height, provenance FROM media_cover
             UNION ALL
             SELECT 1, entry_id, width, height, NULL FROM personal_cover
             ORDER BY personal, owner",
        )?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let id = row_uuid(row, 1)?;
            let owner = if row.get::<_, bool>(0)? {
                CoverOwner::Personal(id)
            } else {
                CoverOwner::Shared(id)
            };
            let provenance = row
                .get::<_, Option<String>>(4)?
                .map(|value| serde_json::from_str(&value).map_err(|_| DatasetError::Invalid))
                .transpose()?;
            covers.push(PortableCover {
                owner,
                width: row.get(2)?,
                height: row.get(3)?,
                provenance,
            });
        }
        Ok(Self {
            exported_at,
            profiles,
            works,
            library,
            covers,
            foundation: PortableFoundation::capture(connection)?,
        })
    }

    pub fn profile_ids(&self) -> Result<BTreeSet<Uuid>, DatasetError> {
        self.profiles
            .iter()
            .map(|profile| parse_uuid(&profile.id))
            .collect()
    }

    pub fn has_catalog(&self) -> bool {
        !self.works.is_empty()
    }

    pub fn exported_at(&self) -> &str {
        &self.exported_at
    }

    pub fn profile_names(&self) -> impl Iterator<Item = &str> {
        self.profiles.iter().map(|profile| profile.name.as_str())
    }

    pub fn work_count(&self) -> usize {
        self.works.len()
    }

    pub fn library_count(&self) -> usize {
        self.library.len()
    }

    pub fn cover_count(&self) -> usize {
        self.covers.len()
    }

    /// Read a JPEG from the same snapshot used to capture its descriptor.
    pub fn read_cover(
        &self,
        connection: &Transaction<'_>,
        index: usize,
    ) -> Result<Vec<u8>, DatasetError> {
        let cover = self.covers.get(index).ok_or(DatasetError::Invalid)?;
        let (sql, owner) = match &cover.owner {
            CoverOwner::Shared(id) => ("SELECT jpeg FROM media_cover WHERE media_id = ?1", id),
            CoverOwner::Personal(id) => ("SELECT jpeg FROM personal_cover WHERE entry_id = ?1", id),
        };
        Ok(
            connection.query_row(sql, [parse_uuid(owner)?.as_bytes().as_slice()], |row| {
                row.get(0)
            })?,
        )
    }

    /// Populate a fresh staging transaction with foreign keys enabled.
    pub fn populate_staging(
        &self,
        transaction: &Transaction<'_>,
        mut jpeg: impl FnMut(usize) -> Result<Vec<u8>, DatasetError>,
    ) -> Result<(), DatasetError> {
        validate_timestamp(&self.exported_at)?;
        for profile in &self.profiles {
            let id = parse_uuid(&profile.id)?;
            validate_text(&profile.name)?;
            validate_timestamp(&profile.created_at)?;
            transaction.execute(
                "INSERT INTO profile (id, name, created_at) VALUES (?1, ?2, ?3)",
                (id.as_bytes().as_slice(), &profile.name, &profile.created_at),
            )?;
        }
        let mut media_types = BTreeMap::new();
        for work in &self.works {
            let id = parse_uuid(&work.id)?;
            validate_timestamp(&work.created_at)?;
            let mut normalized = work.metadata.clone();
            normalize_input(&mut normalized)?;
            if normalized != work.metadata {
                return Err(DatasetError::Invalid);
            }
            media_types.insert(id, normalized.details.media_type());
            store::save_work(transaction, id, normalized, false)?;
            transaction.execute(
                "UPDATE media SET created_at = ?2 WHERE id = ?1",
                (id.as_bytes().as_slice(), &work.created_at),
            )?;
            for source in &work.sources {
                write_source(transaction, id, source)?;
            }
        }
        for entry in &self.library {
            let id = parse_uuid(&entry.id)?;
            let profile = parse_uuid(&entry.profile)?;
            let work = parse_uuid(&entry.work)?;
            let media_type = *media_types.get(&work).ok_or(DatasetError::Invalid)?;
            TrackingProgress::from_columns(
                media_type,
                entry.volume,
                entry.chapter,
                entry.season,
                entry.episode,
            )?;
            transaction.execute(
                "INSERT INTO library_entry (id, profile_id, media_id, status, rating_half_points,
                                            volume, chapter, season, episode)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                (
                    id.as_bytes().as_slice(),
                    profile.as_bytes().as_slice(),
                    work.as_bytes().as_slice(),
                    entry.status.code(),
                    entry.rating_half_points,
                    entry.volume,
                    entry.chapter,
                    entry.season,
                    entry.episode,
                ),
            )?;
        }
        self.foundation.populate(transaction)?;
        for (index, cover) in self.covers.iter().enumerate() {
            cover.insert(transaction, jpeg(index)?)?;
        }
        Ok(())
    }
}

fn write_source(
    connection: &Connection,
    work: Uuid,
    source: &ExternalSource,
) -> Result<(), DatasetError> {
    let verified = source.verified_at.as_deref().ok_or(DatasetError::Invalid)?;
    validate_timestamp(verified)?;
    validate_text(&source.reference.external_id)?;
    validate_text(&source.canonical_url)?;
    let reference = &source.reference;
    let row_id: i64 = connection.query_row(
        "INSERT INTO external_reference
         (media_id, provider, namespace, external_id, granularity, canonical_url, verified_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id",
        (
            work.as_bytes().as_slice(),
            reference.provider.code(),
            reference.namespace.code(),
            &reference.external_id,
            reference.namespace.granularity().code(),
            &source.canonical_url,
            verified,
        ),
        |row| row.get(0),
    )?;
    for attribution in &source.attributions {
        validate_text(&attribution.source_url)?;
        validate_text(&attribution.rights_policy)?;
        validate_text(&attribution.credit)?;
        connection.execute(
            "INSERT INTO field_attribution
             (reference_id, field_code, source_url, rights_policy, credit, modified)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            (
                row_id,
                attribution.field.code(),
                &attribution.source_url,
                &attribution.rights_policy,
                &attribution.credit,
                attribution.modified,
            ),
        )?;
    }
    Ok(())
}

impl PortableCover {
    fn insert(&self, connection: &Connection, bytes: Vec<u8>) -> Result<(), DatasetError> {
        validate_stored_jpeg(&bytes, self.width, self.height).map_err(|_| DatasetError::Invalid)?;
        let revision = Uuid::new_v4();
        match &self.owner {
            CoverOwner::Shared(owner) => {
                let provenance = self
                    .provenance
                    .as_ref()
                    .map(serde_json::to_string)
                    .transpose()
                    .map_err(|_| DatasetError::Invalid)?;
                connection.execute(
                    "INSERT INTO media_cover (media_id, revision, width, height, jpeg, provenance)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    (
                        parse_uuid(owner)?.as_bytes().as_slice(),
                        revision.as_bytes().as_slice(),
                        self.width,
                        self.height,
                        bytes,
                        provenance,
                    ),
                )?;
            }
            CoverOwner::Personal(owner) => {
                if self.provenance.is_some() {
                    return Err(DatasetError::Invalid);
                }
                connection.execute(
                    "INSERT INTO personal_cover (entry_id, revision, width, height, jpeg)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    (
                        parse_uuid(owner)?.as_bytes().as_slice(),
                        revision.as_bytes().as_slice(),
                        self.width,
                        self.height,
                        bytes,
                    ),
                )?;
            }
        }
        Ok(())
    }
}
