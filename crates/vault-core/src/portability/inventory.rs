use std::{
    fs::{self, File},
    io,
    path::{Path, PathBuf},
    time::SystemTime,
};

use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BackupKind {
    Manual,
    Daily,
    Safety,
}

impl BackupKind {
    pub(super) fn prefix(self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::Daily => "daily",
            Self::Safety => "safety",
        }
    }

    fn parse(prefix: &str) -> Option<Self> {
        [Self::Manual, Self::Daily, Self::Safety]
            .into_iter()
            .find(|kind| kind.prefix() == prefix)
    }
}

#[derive(Debug)]
pub struct BackupFile {
    pub kind: BackupKind,
    pub id: Uuid,
    pub bytes: u64,
    pub modified: SystemTime,
    pub daily: Option<DailyStamp>,
    pub(super) path: PathBuf,
    pub(super) token: String,
}

#[derive(Debug, Clone)]
pub struct DailyStamp {
    day: String,
    fingerprint: String,
}

impl DailyStamp {
    pub fn new(day: &str, fingerprint: String) -> io::Result<Self> {
        if day.len() != 10
            || !crate::catalog::is_date(day)
            || fingerprint.len() != 64
            || !fingerprint.bytes().all(|byte| byte.is_ascii_hexdigit())
        {
            return Err(io::Error::from(io::ErrorKind::InvalidInput));
        }
        Ok(Self {
            day: day.into(),
            fingerprint,
        })
    }

    pub fn day(&self) -> &str {
        &self.day
    }

    pub fn fingerprint(&self) -> &str {
        &self.fingerprint
    }

    pub(super) fn filename(&self) -> String {
        format!(
            "daily-{}-{}-{}.vault",
            self.day,
            self.fingerprint,
            Uuid::new_v4()
        )
    }
}

/// Inventory access only requires the installation's private backup directory.
pub struct BackupDirectory(PathBuf);

impl BackupDirectory {
    pub fn open(path: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&path)?;
        if !fs::symlink_metadata(&path)?.is_dir() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        Ok(Self(path))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    /// Run once after acquiring the installation lock and before opening SQLite.
    pub fn clean_interrupted_work(&self) -> io::Result<()> {
        for item in fs::read_dir(&self.0)? {
            let item = item?;
            let name = item.file_name();
            let Some(name) = name.to_str() else { continue };
            if item.file_type()?.is_dir() && name.strip_prefix("prepare-").is_some_and(is_uuid) {
                fs::remove_dir_all(item.path())?;
            } else if item.file_type()?.is_file()
                && name
                    .strip_prefix(".export-")
                    .and_then(|value| value.strip_suffix(".tmp"))
                    .is_some_and(is_uuid)
            {
                fs::remove_file(item.path())?;
            }
        }
        Ok(())
    }

    pub fn list(&self) -> io::Result<Vec<BackupFile>> {
        if !fs::symlink_metadata(&self.0)?.is_dir() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut files = Vec::new();
        for item in fs::read_dir(&self.0)? {
            let item = item?;
            if !item.file_type()?.is_file() {
                continue;
            }
            let name = item.file_name();
            let Some((kind, id, daily)) = name.to_str().and_then(parse_file_name) else {
                continue;
            };
            let metadata = item.metadata()?;
            files.push(BackupFile {
                kind,
                id,
                bytes: metadata.len(),
                modified: metadata.modified()?,
                daily,
                token: super::retention::token(&item.path(), &metadata)?,
                path: item.path(),
            });
        }
        files.sort_unstable_by_key(|file| std::cmp::Reverse((file.modified, file.id)));
        Ok(files)
    }

    pub fn read(&self, kind: BackupKind, id: Uuid) -> io::Result<File> {
        let path = self.checked_path(kind, id)?;
        File::open(path)
    }

    pub fn delete(&self, kind: BackupKind, id: Uuid) -> io::Result<()> {
        fs::remove_file(self.checked_path(kind, id)?)
    }

    pub(crate) fn prune_safety_except(&self, verified: &Path) -> io::Result<()> {
        for file in self.list()? {
            if file.kind == BackupKind::Safety && file.path != verified {
                fs::remove_file(file.path)?;
            }
        }
        Ok(())
    }

    pub(super) fn checked_path(&self, kind: BackupKind, id: Uuid) -> io::Result<PathBuf> {
        if kind == BackupKind::Daily {
            let mut matching = self
                .list()?
                .into_iter()
                .filter(|file| file.kind == kind && file.id == id);
            let path = matching.next().ok_or(io::ErrorKind::NotFound)?.path;
            if matching.next().is_some() {
                return Err(io::ErrorKind::InvalidData.into());
            }
            return Ok(path);
        }
        let path = self.0.join(format!("{}-{id}.vault", kind.prefix()));
        if !fs::symlink_metadata(&path)?.file_type().is_file() {
            return Err(io::Error::from(io::ErrorKind::InvalidInput));
        }
        Ok(path)
    }
}

fn parse_file_name(name: &str) -> Option<(BackupKind, Uuid, Option<DailyStamp>)> {
    let (prefix, payload) = name.strip_suffix(".vault")?.split_once('-')?;
    let kind = BackupKind::parse(prefix)?;
    let (id, daily) = if kind == BackupKind::Daily && payload.len() > 36 {
        let day = payload.get(..10)?;
        let rest = payload.get(10..)?.strip_prefix('-')?;
        let (fingerprint, id) = rest.split_once('-')?;
        (id, Some(DailyStamp::new(day, fingerprint.into()).ok()?))
    } else {
        (payload, None)
    };
    let parsed = Uuid::parse_str(id).ok()?;
    (parsed.to_string() == id).then_some((kind, parsed, daily))
}

fn is_uuid(value: &str) -> bool {
    Uuid::parse_str(value).is_ok_and(|id| id.to_string() == value && id.get_version_num() == 4)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs::FileTimes,
        time::{Duration, UNIX_EPOCH},
    };

    #[test]
    fn lists_all_backup_types_in_reverse_modification_order() {
        let directory = BackupDirectory::open(
            std::env::temp_dir().join(format!("vault-order-{}", Uuid::new_v4())),
        )
        .unwrap();
        let expected = [BackupKind::Safety, BackupKind::Daily, BackupKind::Manual];
        for (index, kind) in expected.iter().enumerate().rev() {
            let file = File::create(directory.path().join(format!(
                "{}-{}.vault",
                kind.prefix(),
                Uuid::new_v4()
            )))
            .unwrap();
            file.set_times(
                FileTimes::new().set_modified(
                    UNIX_EPOCH + Duration::from_secs(1_800_000_000 - index as u64 * 60),
                ),
            )
            .unwrap();
        }
        let actual: Vec<_> = directory
            .list()
            .unwrap()
            .into_iter()
            .map(|file| file.kind)
            .collect();
        for file in directory.list().unwrap() {
            directory.delete(file.kind, file.id).unwrap();
        }
        fs::remove_dir(directory.path()).unwrap();
        assert_eq!(actual, expected);
    }
}
