use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufReader, BufWriter, Read, Write},
    path::{Path, PathBuf},
};

use rusqlite::Connection;
use uuid::Uuid;

use crate::profiles::{ProfileError, schema};

use super::retention::{DigestReader, Receipt};
use super::{
    BackupKind, DailyStamp, DatasetError, FormatError, PortableDataset, VERSION, read_archive,
    write_archive,
};
use sha2::{Digest, Sha256};

#[derive(Debug)]
pub enum ArchiveError {
    Io(io::Error),
    Format(FormatError),
    Dataset(DatasetError),
    Database(ProfileError),
    Metadata(serde_json::Error),
    DestinationChanged,
    ConfirmationRequired,
}

impl From<ProfileError> for ArchiveError {
    fn from(error: ProfileError) -> Self {
        Self::Database(error)
    }
}

impl From<io::Error> for ArchiveError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<rusqlite::Error> for ArchiveError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Database(error.into())
    }
}

impl From<FormatError> for ArchiveError {
    fn from(error: FormatError) -> Self {
        Self::Format(error)
    }
}

impl From<DatasetError> for ArchiveError {
    fn from(error: DatasetError) -> Self {
        Self::Dataset(error)
    }
}

struct Workspace(PathBuf);

impl Workspace {
    fn create(root: &Path) -> Result<Self, io::Error> {
        let path = root.join(format!("prepare-{}", Uuid::new_v4()));
        fs::create_dir(&path)?;
        Ok(Self(path))
    }

    fn covers(&self) -> PathBuf {
        self.0.join("covers")
    }

    fn database(&self) -> PathBuf {
        self.0.join("restore.sqlite3")
    }
}

impl Drop for Workspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A checked, installation-private SQLite staging database.
pub struct PreparedArchive {
    dataset: PortableDataset,
    workspace: Workspace,
}

impl PreparedArchive {
    pub fn prepare(input: impl Read, private_root: &Path) -> Result<Self, ArchiveError> {
        let workspace = Workspace::create(private_root)?;
        let mut lengths = Vec::new();
        let mut spool = BufWriter::new(File::create(workspace.covers())?);
        let (version, metadata) = read_archive(BufReader::new(input), |_, bytes| {
            spool.write_all(bytes)?;
            lengths.push(bytes.len());
            Ok(())
        })?;
        spool.flush()?;
        drop(spool);

        let dataset: PortableDataset =
            PortableDataset::decode(version, &metadata).map_err(ArchiveError::Metadata)?;
        if dataset.cover_count() != lengths.len() {
            return Err(FormatError::Invalid.into());
        }
        let mut connection = schema::open(&workspace.database()).map_err(ArchiveError::Database)?;
        let mut spool = BufReader::new(File::open(workspace.covers())?);
        let transaction = connection.transaction()?;
        dataset.populate_staging(&transaction, |index| {
            let mut bytes = vec![0; lengths[index]];
            spool.read_exact(&mut bytes).map_err(DatasetError::Spool)?;
            Ok(bytes)
        })?;
        transaction.commit()?;
        connection.close().map_err(|(_, error)| error)?;
        drop(spool);
        fs::remove_file(workspace.covers())?;
        schema::open_existing(&workspace.database()).map_err(ArchiveError::Database)?;
        Ok(Self { dataset, workspace })
    }

    pub fn dataset(&self) -> &PortableDataset {
        &self.dataset
    }

    /// Re-export a verified backup in the current format without altering the source.
    pub fn write_current(
        &self,
        output: impl Write,
        private_root: &Path,
    ) -> Result<(), ArchiveError> {
        let mut connection =
            schema::open_existing(&self.database_path()).map_err(ArchiveError::Database)?;
        PortableSnapshot::capture(
            &mut connection,
            private_root,
            self.dataset.exported_at().to_owned(),
        )?
        .write(output)
    }

    /// Normalize from the private staging database, never from the live installation.
    pub fn content_fingerprint(&self) -> Result<String, ArchiveError> {
        let mut connection = schema::open_existing(&self.database_path())?;
        PortableSnapshot::capture(
            &mut connection,
            &self.workspace.0,
            self.dataset.exported_at().to_owned(),
        )?
        .content_fingerprint()
    }

    pub fn database_path(&self) -> PathBuf {
        self.workspace.database()
    }
}

#[derive(Debug)]
pub struct DailyPublication {
    pub path: PathBuf,
    pub synced: bool,
    pub confirmed: bool,
    pub(super) verified: Option<(String, std::time::Instant)>,
}

/// Snapshot outlives the read transaction; only one cover is held in memory.
pub struct PortableSnapshot {
    dataset: PortableDataset,
    workspace: Workspace,
    cover_lengths: Vec<usize>,
    fingerprint: std::sync::OnceLock<String>,
}

impl PortableSnapshot {
    pub fn has_data(&self) -> bool {
        self.dataset.has_catalog()
            || self.dataset.has_sagas()
            || self.dataset.profile_names().next().is_some()
    }

    pub fn content_fingerprint(&self) -> Result<String, ArchiveError> {
        if let Some(value) = self.fingerprint.get() {
            return Ok(value.clone());
        }
        let mut metadata =
            serde_json::to_value(self.dataset.wire()).map_err(ArchiveError::Metadata)?;
        metadata["data"]["exported_at"] = serde_json::Value::Null;
        let metadata = serde_json::to_vec(&metadata).map_err(ArchiveError::Metadata)?;
        let mut hash = Sha256::new();
        hash.update((metadata.len() as u64).to_be_bytes());
        hash.update(metadata);
        let mut spool = BufReader::new(File::open(self.workspace.covers())?);
        for &length in &self.cover_lengths {
            let mut bytes = vec![0; length];
            spool.read_exact(&mut bytes)?;
            hash.update((length as u64).to_be_bytes());
            hash.update(bytes);
        }
        Ok(self
            .fingerprint
            .get_or_init(|| {
                hash.finalize()
                    .iter()
                    .map(|byte| format!("{byte:02x}"))
                    .collect()
            })
            .clone())
    }

    pub fn capture(
        connection: &mut Connection,
        private_root: &Path,
        exported_at: String,
    ) -> Result<Self, ArchiveError> {
        let workspace = Workspace::create(private_root)?;
        let mut spool = BufWriter::new(
            OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(workspace.covers())?,
        );
        let transaction = connection.transaction()?;
        let dataset = PortableDataset::capture(&transaction, exported_at)?;
        let mut cover_lengths = Vec::new();
        let mut cover_bytes = 0u64;
        if dataset.cover_count() > super::MAX_COVERS as usize {
            return Err(FormatError::LimitExceeded.into());
        }
        for index in 0..dataset.cover_count() {
            let bytes = dataset.read_cover(&transaction, index)?;
            cover_bytes += bytes.len() as u64;
            if cover_bytes > super::MAX_COVER_BYTES {
                return Err(FormatError::LimitExceeded.into());
            }
            spool.write_all(&bytes)?;
            cover_lengths.push(bytes.len());
        }
        transaction.commit()?;
        spool.flush()?;
        Ok(Self {
            dataset,
            workspace,
            cover_lengths,
            fingerprint: Default::default(),
        })
    }

    pub fn write(&self, output: impl Write) -> Result<(), ArchiveError> {
        let metadata = serde_json::to_vec(&self.dataset.wire()).map_err(ArchiveError::Metadata)?;
        self.write_framed(output, &metadata)
    }

    fn write_framed(&self, output: impl Write, metadata: &[u8]) -> Result<(), ArchiveError> {
        let mut spool = BufReader::new(File::open(self.workspace.covers())?);
        let covers = self.cover_lengths.iter().map(|&length| {
            let mut bytes = vec![0; length];
            spool.read_exact(&mut bytes)?;
            Ok(bytes)
        });
        write_archive(BufWriter::new(output), VERSION, metadata, covers)?;
        Ok(())
    }

    /// Publish under a fresh filename only after reading and validating the backup.
    pub fn publish_verified(
        &self,
        directory: &Path,
        kind: BackupKind,
    ) -> Result<PathBuf, ArchiveError> {
        let filename = format!("{}-{}.vault", kind.prefix(), Uuid::new_v4());
        self.publish(directory, &filename, false).map(|p| p.path)
    }

    pub fn publish_daily(
        &self,
        directory: &Path,
        stamp: &DailyStamp,
    ) -> Result<DailyPublication, ArchiveError> {
        if stamp.fingerprint() != self.content_fingerprint()? {
            return Err(ArchiveError::DestinationChanged);
        }
        self.publish(directory, &stamp.filename(), true)
    }

    fn publish(
        &self,
        directory: &Path,
        filename: &str,
        daily: bool,
    ) -> Result<DailyPublication, ArchiveError> {
        let publication = Workspace::create(directory)?;
        let temporary = publication.0.join("backup.partial");
        let mut file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temporary)?;
        self.write(&mut file)?;
        file.sync_all()?;
        drop(file);
        let mut verified = None;
        let receipt = if daily {
            let since = std::time::Instant::now();
            let identity = super::retention::identity(filename, &fs::metadata(&temporary)?);
            let mut reader = DigestReader(File::open(&temporary)?, Sha256::new());
            PreparedArchive::prepare(&mut reader, &self.workspace.0)?;
            drop(reader.0);
            verified = identity.ok().map(|token| (token, since));
            Receipt::stage(directory, filename, &temporary, reader.1).ok()
        } else {
            PreparedArchive::prepare(File::open(&temporary)?, &self.workspace.0)?;
            None
        };
        let published = directory.join(filename);
        fs::rename(&temporary, &published)?;
        if daily {
            let synced = super::retention::sync_published(&published).is_ok();
            let confirmed = synced && receipt.is_some_and(|r| r.confirm(&published).is_ok());
            return Ok(DailyPublication {
                path: published,
                synced,
                confirmed,
                verified,
            });
        }
        #[cfg(unix)]
        File::open(directory)?.sync_all()?;
        Ok(DailyPublication {
            path: published,
            synced: true,
            confirmed: false,
            verified: None,
        })
    }
}
