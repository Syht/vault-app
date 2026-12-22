//! Byte framing for Vault's versioned offline exchange files.

mod dataset;
mod inventory;
mod recovery;
mod retention;
mod staging;
pub use retention::{
    Confirmation, DailyCheck, DailySearch, DailyTrigger, DailyValidation, DailyValidity,
    MAX_MEMBERS as MAX_DAILY_MEMBERS, Retention, ValidationSource, bytes_digest, replace_synced,
    sync_published,
};
pub use staging::DailyPublication;
pub fn valid_daily_time(day: &str, exported: &str) -> bool {
    valid_daily_day(day) && dataset::validate_timestamp(exported).is_ok()
}

pub fn valid_daily_day(day: &str) -> bool {
    day.len() == 10 && crate::catalog::is_date(day)
}
pub use dataset::{DatasetError, PortableDataset};
pub use inventory::{BackupDirectory, BackupFile, BackupKind, DailyStamp};
pub use recovery::DatabaseSelection;
pub use staging::{ArchiveError, PortableSnapshot, PreparedArchive};

use std::{
    collections::BTreeSet,
    io::{self, Read, Write},
};

use sha2::{Digest, Sha256};
use uuid::Uuid;

const MAGIC: &[u8; 8] = b"VAULT\r\n\x1a";
const LEGACY_VERSION: u32 = 1;
const VERSION: u32 = 2;
const MAX_METADATA: u32 = 32 * 1024 * 1024;
const MAX_COVER: u32 = 500 * 1024;
const MAX_COVERS: u32 = 100_000;
const MAX_COVER_BYTES: u64 = 4 * 1024 * 1024 * 1024;
pub const MAX_ARCHIVE_BYTES: u64 =
    20 + MAX_METADATA as u64 + 4 * MAX_COVERS as u64 + MAX_COVER_BYTES + 32;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConfirmationLevel {
    EmptyInstallation,
    MatchingProfiles,
    OverlappingProfiles,
    DisjointProfiles,
}

/// Evaluate against all destination profiles and the shared catalog.
/// Other functional rows require a catalog item or a profile via foreign keys.
pub fn confirmation_level(
    destination_profiles: &BTreeSet<Uuid>,
    destination_has_catalog: bool,
    incoming_profiles: &BTreeSet<Uuid>,
) -> ConfirmationLevel {
    if destination_profiles.is_empty() && !destination_has_catalog {
        ConfirmationLevel::EmptyInstallation
    } else if destination_profiles.is_empty() || destination_profiles.is_disjoint(incoming_profiles)
    {
        ConfirmationLevel::DisjointProfiles
    } else if destination_profiles == incoming_profiles {
        ConfirmationLevel::MatchingProfiles
    } else {
        ConfirmationLevel::OverlappingProfiles
    }
}

#[derive(Debug)]
pub enum FormatError {
    Io(io::Error),
    Invalid,
    UnsupportedVersion(u32),
    LimitExceeded,
    Integrity,
}

impl From<io::Error> for FormatError {
    fn from(error: io::Error) -> Self {
        if error.kind() == io::ErrorKind::UnexpectedEof {
            Self::Invalid
        } else {
            Self::Io(error)
        }
    }
}

fn checked_length(length: usize, maximum: u32) -> Result<u32, FormatError> {
    let length = u32::try_from(length).map_err(|_| FormatError::LimitExceeded)?;
    if length == 0 {
        return Err(FormatError::Invalid);
    }
    if length > maximum {
        return Err(FormatError::LimitExceeded);
    }
    Ok(length)
}

fn write_hashed(
    output: &mut impl Write,
    hash: &mut Sha256,
    bytes: &[u8],
) -> Result<(), FormatError> {
    output.write_all(bytes)?;
    hash.update(bytes);
    Ok(())
}

fn read_hashed(
    input: &mut impl Read,
    hash: &mut Sha256,
    bytes: &mut [u8],
) -> Result<(), FormatError> {
    input.read_exact(bytes)?;
    hash.update(&*bytes);
    Ok(())
}

fn read_u32(input: &mut impl Read, hash: &mut Sha256) -> Result<u32, FormatError> {
    let mut bytes = [0; 4];
    read_hashed(input, hash, &mut bytes)?;
    Ok(u32::from_be_bytes(bytes))
}

fn check_cover_budget(total: &mut u64, length: u32) -> Result<(), FormatError> {
    *total += u64::from(length);
    if *total > MAX_COVER_BYTES {
        return Err(FormatError::LimitExceeded);
    }
    Ok(())
}

/// Writes metadata and JPEG blocks in the order referenced by the metadata.
/// The caller publishes the output only after successful writing and verification.
fn write_archive<B: AsRef<[u8]>>(
    mut output: impl Write,
    version: u32,
    metadata: &[u8],
    covers: impl ExactSizeIterator<Item = Result<B, FormatError>>,
) -> Result<(), FormatError> {
    let metadata_length = checked_length(metadata.len(), MAX_METADATA)?;
    let cover_count = u32::try_from(covers.len()).map_err(|_| FormatError::LimitExceeded)?;
    if cover_count > MAX_COVERS {
        return Err(FormatError::LimitExceeded);
    }
    let mut hash = Sha256::new();
    write_hashed(&mut output, &mut hash, MAGIC)?;
    write_hashed(&mut output, &mut hash, &version.to_be_bytes())?;
    write_hashed(&mut output, &mut hash, &metadata_length.to_be_bytes())?;
    write_hashed(&mut output, &mut hash, &cover_count.to_be_bytes())?;
    write_hashed(&mut output, &mut hash, metadata)?;
    let mut total = 0;
    for cover in covers {
        let cover = cover?;
        let bytes = cover.as_ref();
        let length = checked_length(bytes.len(), MAX_COVER)?;
        check_cover_budget(&mut total, length)?;
        write_hashed(&mut output, &mut hash, &length.to_be_bytes())?;
        write_hashed(&mut output, &mut hash, bytes)?;
    }
    output.write_all(&hash.finalize())?;
    output.flush()?;
    Ok(())
}

/// Streams JPEG blocks into private staging. Discard staged data on any error.
/// On success the returned metadata and staged blocks have passed byte integrity checks.
/// Domain validation is required separately before any data is applied.
fn read_archive(
    mut input: impl Read,
    mut stage_cover: impl FnMut(u32, &[u8]) -> Result<(), FormatError>,
) -> Result<(u32, Vec<u8>), FormatError> {
    let mut hash = Sha256::new();
    let mut magic = [0; MAGIC.len()];
    read_hashed(&mut input, &mut hash, &mut magic)?;
    if &magic != MAGIC {
        return Err(FormatError::Invalid);
    }
    let version = read_u32(&mut input, &mut hash)?;
    if !matches!(version, LEGACY_VERSION | VERSION) {
        return Err(FormatError::UnsupportedVersion(version));
    }
    let metadata_length = read_u32(&mut input, &mut hash)?;
    checked_length(metadata_length as usize, MAX_METADATA)?;
    let cover_count = read_u32(&mut input, &mut hash)?;
    if cover_count > MAX_COVERS {
        return Err(FormatError::LimitExceeded);
    }
    let mut metadata = vec![0; metadata_length as usize];
    read_hashed(&mut input, &mut hash, &mut metadata)?;

    let mut cover = Vec::new();
    let mut total = 0;
    for index in 0..cover_count {
        let length = read_u32(&mut input, &mut hash)?;
        checked_length(length as usize, MAX_COVER)?;
        check_cover_budget(&mut total, length)?;
        cover.resize(length as usize, 0);
        read_hashed(&mut input, &mut hash, &mut cover)?;
        stage_cover(index, &cover)?;
    }

    let mut expected = [0; 32];
    input.read_exact(&mut expected)?;
    if expected != <[u8; 32]>::from(hash.finalize()) {
        return Err(FormatError::Integrity);
    }
    match input.read_exact(&mut [0]) {
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => Ok((version, metadata)),
        Err(error) => Err(error.into()),
        Ok(()) => Err(FormatError::Invalid),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Vec<u8> {
        let mut bytes = Vec::new();
        write_archive(
            &mut bytes,
            LEGACY_VERSION,
            b"{}",
            [Ok(b"cover")].into_iter(),
        )
        .unwrap();
        bytes
    }

    #[test]
    fn empty_installation_requires_no_profiles_and_no_catalog() {
        use ConfirmationLevel::*;

        let empty = BTreeSet::new();
        let a = Uuid::from_u128(1);
        let b = Uuid::from_u128(2);
        let profile_a = BTreeSet::from([a]);
        let profile_b = BTreeSet::from([b]);
        let both = BTreeSet::from([a, b]);
        assert_eq!(confirmation_level(&empty, false, &both), EmptyInstallation);
        assert_eq!(confirmation_level(&empty, true, &empty), DisjointProfiles);
        assert_eq!(
            confirmation_level(&profile_a, false, &empty),
            DisjointProfiles
        );
        assert_eq!(
            confirmation_level(&profile_a, false, &profile_a),
            MatchingProfiles
        );
        assert_eq!(
            confirmation_level(&profile_a, true, &both),
            OverlappingProfiles
        );
        assert_eq!(
            confirmation_level(&profile_a, true, &profile_b),
            DisjointProfiles
        );
    }

    #[test]
    fn round_trips_metadata_and_blocks() {
        let mut staged = Vec::new();
        let metadata = read_archive(sample().as_slice(), |index, bytes| {
            staged.push((index, bytes.to_vec()));
            Ok(())
        })
        .unwrap();
        assert_eq!(metadata, (LEGACY_VERSION, b"{}".to_vec()));
        assert_eq!(staged, [(0, b"cover".to_vec())]);
    }

    #[test]
    fn rejects_every_truncation_and_trailing_content() {
        let mut bytes = sample();
        for end in 0..bytes.len() {
            assert!(matches!(
                read_archive(&bytes[..end], |_, _| Ok(())),
                Err(FormatError::Invalid)
            ));
        }
        bytes.push(0);
        assert!(matches!(
            read_archive(bytes.as_slice(), |_, _| Ok(())),
            Err(FormatError::Invalid)
        ));
    }

    #[test]
    fn distinguishes_corruption_version_and_untrusted_lengths() {
        let mut bytes = sample();
        bytes[20] ^= 1;
        assert!(matches!(
            read_archive(bytes.as_slice(), |_, _| Ok(())),
            Err(FormatError::Integrity)
        ));
        bytes[12..16].copy_from_slice(&u32::MAX.to_be_bytes());
        assert!(matches!(
            read_archive(bytes.as_slice(), |_, _| Ok(())),
            Err(FormatError::LimitExceeded)
        ));
        bytes[8..12].copy_from_slice(&3_u32.to_be_bytes());
        assert!(matches!(
            read_archive(bytes.as_slice(), |_, _| Ok(())),
            Err(FormatError::UnsupportedVersion(3))
        ));
    }

    #[test]
    fn versioned_metadata_rejects_unknown_fields_and_invalid_foundation_relations() {
        let v1 = include_bytes!("profiles/tests/fixtures/vault-0.1.0.vault");
        let mut blocks = Vec::new();
        let (_, payload) = read_archive(v1.as_slice(), |_, block| {
            blocks.push(block.to_vec());
            Ok(())
        })
        .unwrap();
        let mut data: serde_json::Value = serde_json::from_slice(&payload).unwrap();
        let root = std::env::temp_dir().join(format!("vault-wire-{}", Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let prepare = |version, data: &serde_json::Value| {
            let mut bytes = Vec::new();
            write_archive(
                &mut bytes,
                version,
                &serde_json::to_vec(data).unwrap(),
                blocks.iter().map(Ok),
            )
            .unwrap();
            PreparedArchive::prepare(bytes.as_slice(), &root)
        };
        data["unexpected"] = serde_json::Value::Null;
        assert!(matches!(
            prepare(LEGACY_VERSION, &data),
            Err(ArchiveError::Metadata(_))
        ));
        data.as_object_mut().unwrap().remove("unexpected");

        let collection = "00000000-0000-4000-8000-000000000001";
        let owner = data["library"][0]["profile"].clone();
        let entry = data["library"][1]["id"].clone();
        assert_ne!(owner, data["library"][1]["profile"]);
        let empty = serde_json::json!({
            "sagas": [],
            "comments": [],
            "collections": [],
            "collection_members": [],
            "sorts": []
        });
        let mut v2 = serde_json::json!({ "data": data, "foundation": empty });
        assert!(prepare(VERSION, &v2).is_ok());
        let film_entry = v2["data"]["library"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .find(|row| row["status"] == "FINISHED")
            .unwrap();
        film_entry["volume"] = serde_json::json!(3);
        assert!(matches!(
            prepare(VERSION, &v2),
            Err(ArchiveError::Dataset(DatasetError::Catalog(
                crate::catalog::CatalogError::InvalidField("progress")
            )))
        ));
        let film_entry = v2["data"]["library"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .find(|row| row["status"] == "FINISHED")
            .unwrap();
        film_entry["volume"] = serde_json::Value::Null;

        v2["foundation"]["collections"] =
            serde_json::json!([{ "id": collection, "profile": owner, "name": "Mine" }]);
        v2["foundation"]["collection_members"] =
            serde_json::json!([{ "collection": collection, "entry": entry }]);
        assert!(matches!(
            prepare(VERSION, &v2),
            Err(ArchiveError::Dataset(_))
        ));

        v2["foundation"]["collection_members"] = serde_json::json!([]);
        v2["foundation"]["comments"] =
            serde_json::json!([{ "entry": entry, "profile": owner, "text": "Other owner" }]);
        assert!(matches!(
            prepare(VERSION, &v2),
            Err(ArchiveError::Dataset(_))
        ));

        v2["foundation"]["comments"] = serde_json::json!([]);
        v2["foundation"]["sorts"] = serde_json::json!([{
            "profile": owner,
            "scope": "catalog",
            "keys": [{ "criterion": "personal_rating", "direction": "ascending" }]
        }]);
        assert!(matches!(
            prepare(VERSION, &v2),
            Err(ArchiveError::Dataset(_))
        ));
        v2["foundation"]["sorts"][0]["keys"][0]["criterion"] = serde_json::json!("unknown");
        assert!(matches!(
            prepare(VERSION, &v2),
            Err(ArchiveError::Metadata(_))
        ));
        std::fs::remove_dir(&root).unwrap();
    }
}
