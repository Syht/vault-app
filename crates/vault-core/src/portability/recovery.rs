use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::PathBuf,
};

use uuid::Uuid;

use crate::profiles::schema;

use super::{ArchiveError, FormatError, PreparedArchive};

const SELECTION: &str = "active-database";

/// Resolves the installation database without moving data or SQLite sidecars.
pub struct DatabaseSelection(PathBuf);

impl DatabaseSelection {
    pub fn new(installation: PathBuf) -> Self {
        Self(installation)
    }

    pub fn resolve(&self) -> Result<PathBuf, ArchiveError> {
        let selection = match fs::symlink_metadata(self.0.join(SELECTION)) {
            Ok(metadata) if metadata.is_file() => File::open(self.0.join(SELECTION))?,
            Ok(_) => return Err(FormatError::Invalid.into()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Ok(self.0.join("vault.sqlite3"));
            }
            Err(error) => return Err(error.into()),
        };
        let mut value = String::new();
        selection.take(37).read_to_string(&mut value)?;
        let id = Uuid::parse_str(&value).map_err(|_| FormatError::Invalid)?;
        if id.to_string() != value {
            return Err(FormatError::Invalid.into());
        }
        let path = self.recovered_path(id);
        if !fs::symlink_metadata(&path)?.is_file() {
            return Err(FormatError::Invalid.into());
        }
        Ok(path)
    }

    /// Activate a verified staged archive. Call while holding the installation lock
    /// and with no active SQLite worker. Every previous database remains in place.
    pub fn recover(&self, archive: &PreparedArchive) -> Result<PathBuf, ArchiveError> {
        let id = Uuid::new_v4();
        let target = self.recovered_path(id);
        let temporary_selection = self.0.join(format!(".active-database-{id}.partial"));
        let mut output = File::create_new(&target)?;
        let prepared = (|| {
            io::copy(&mut File::open(archive.database_path())?, &mut output)?;
            output.sync_all()?;
            drop(output);
            schema::open_existing(&target)?;
            let mut manifest = File::create_new(&temporary_selection)?;
            manifest.write_all(id.to_string().as_bytes())?;
            manifest.sync_all()?;
            drop(manifest);
            #[cfg(unix)]
            File::open(&self.0)?.sync_all()?;
            fs::rename(&temporary_selection, self.0.join(SELECTION))?;
            Ok::<_, ArchiveError>(())
        })();
        if let Err(error) = prepared {
            let _ = fs::remove_file(temporary_selection);
            let _ = fs::remove_file(target);
            return Err(error);
        }
        #[cfg(unix)]
        File::open(&self.0)?.sync_all()?;
        Ok(target)
    }

    fn recovered_path(&self, id: Uuid) -> PathBuf {
        self.0.join(format!("vault-recovered-{id}.sqlite3"))
    }
}
