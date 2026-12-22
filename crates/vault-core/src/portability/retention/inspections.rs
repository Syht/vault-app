//! Write-ahead holds for explicit inspections of private daily archives.
//! A successful preview of a replacement releases only those exact bytes' identity.
//! Disappearance alone cannot clear an earlier observation.
use super::{
    MAX_MEMBERS, Receipt, Retention, read_record, regular, sync_published, token, write_record,
};
use crate::portability::{
    ArchiveError, BackupDirectory, BackupFile, BackupKind, DatasetError, FormatError,
    PreparedArchive,
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs::File, io, path::Path};
use uuid::Uuid;

pub(super) const CHECKS: &str = ".daily-inspections-v1.json";

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
enum Finding {
    Checking,
    Damaged,
    Unsupported,
    Replaced,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Observation {
    token: String,
    finding: Finding,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Checks {
    version: u8,
    entries: BTreeMap<String, Observation>,
}

impl Checks {
    pub(super) fn read(root: &Path) -> io::Result<Self> {
        let checks: Self = read_record(&root.join(CHECKS))?;
        if checks.version != 1
            || checks.entries.len() > MAX_MEMBERS
            || checks.entries.iter().any(|(id, v)| {
                Uuid::parse_str(id).is_err()
                    || v.token.len() != 64
                    || !v.token.bytes().all(|c| c.is_ascii_hexdigit())
            })
        {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(checks)
    }

    pub(super) fn enroll(root: &Path) -> io::Result<Self> {
        match Self::read(root) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                match Receipt::read(root) {
                    Ok(r) if r.version == 1 => (),
                    Err(e) if e.kind() == io::ErrorKind::NotFound => (),
                    _ => return Err(io::ErrorKind::InvalidData.into()),
                }
                let checks = Self {
                    version: 1,
                    entries: BTreeMap::new(),
                };
                checks.save(root)?;
                Ok(checks)
            }
            result => result,
        }
    }

    fn save(&self, root: &Path) -> io::Result<()> {
        if self.entries.len() > MAX_MEMBERS {
            return Err(io::ErrorKind::InvalidData.into());
        }
        write_record(&root.join(CHECKS), self)
    }

    pub(super) fn hold(&self, files: &[BackupFile]) -> Option<Retention> {
        super::daily(files).find_map(|file| {
            let observed = self.entries.get(&file.id.to_string())?;
            if observed.token != file.token {
                return Some(Retention::Inspection);
            }
            match observed.finding {
                Finding::Checking => Some(Retention::Inspection),
                Finding::Unsupported => Some(Retention::Unsupported),
                Finding::Damaged => Some(Retention::Damaged),
                Finding::Replaced => None,
            }
        })
    }

    fn inspect(
        &mut self,
        root: &Path,
        path: &Path,
        id: Uuid,
        input: File,
    ) -> Result<PreparedArchive, ArchiveError> {
        let key = id.to_string();
        let identity = token(path, &regular(path)?)?;
        if token(path, &input.metadata()?)? != identity {
            return Err(ArchiveError::Io(io::ErrorKind::InvalidData.into()));
        }
        // Even before the first publication, leave an independent enrollment
        // witness. Losing the inspection file alone must never reset its history.
        match Receipt::read(root) {
            Ok(mut r) if r.version == 1 => {
                r.version = 2;
                r.save(root)?;
            }
            Ok(_) => sync_published(&root.join(super::RECORD))?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => Receipt {
                version: 2,
                previous: None,
                confirmed: None,
                prepared: None,
                members: [identity.clone()].into_iter().collect(),
            }
            .save(root)?,
            Err(e) => return Err(e.into()),
        }
        let previous = self.entries.get(&key).cloned();
        // Keep an existing hold in force through the read, even on a transient error.
        if previous
            .as_ref()
            .is_none_or(|v| v.finding == Finding::Replaced)
        {
            self.entries.insert(
                key.clone(),
                Observation {
                    token: identity.clone(),
                    finding: Finding::Checking,
                },
            );
            self.save(root)?;
        } else {
            sync_published(&root.join(CHECKS))?;
        }
        let result = PreparedArchive::prepare(input, root);
        if token(path, &regular(path)?)? != identity {
            return Err(ArchiveError::Io(io::ErrorKind::InvalidData.into()));
        }
        let observation = |finding| {
            Some(Observation {
                token: identity.clone(),
                finding,
            })
        };
        let next = match &result {
            Ok(_)
                if previous
                    .as_ref()
                    .is_some_and(|v| v.token != identity || v.finding == Finding::Replaced) =>
            {
                observation(Finding::Replaced)
            }
            Ok(_) => None,
            Err(ArchiveError::Format(FormatError::UnsupportedVersion(_))) => {
                observation(Finding::Unsupported)
            }
            Err(
                ArchiveError::Format(
                    FormatError::Invalid | FormatError::Integrity | FormatError::LimitExceeded,
                )
                | ArchiveError::Metadata(_),
            ) => observation(Finding::Damaged),
            Err(ArchiveError::Dataset(error)) if error.invalid_input() => {
                observation(Finding::Damaged)
            }
            // A wrapped storage failure may have lost the cause of a logical
            // constraint violation. Require another inspection without diagnosing damage.
            Err(ArchiveError::Dataset(
                DatasetError::Catalog(crate::catalog::CatalogError::Storage(
                    crate::profiles::ProfileError::Internal,
                ))
                | DatasetError::Foundation(crate::profiles::foundation::FoundationError::Profile(
                    crate::profiles::ProfileError::Internal,
                )),
            )) => previous
                .filter(|v| v.finding != Finding::Replaced)
                .or_else(|| observation(Finding::Checking)),
            // I/O, staging, SQLite and environmental failures do not diagnose source corruption.
            Err(_) => previous,
        };
        if let Some(v) = next {
            self.entries.insert(key, v);
        } else {
            self.entries.remove(&key);
        }
        // Failure to resolve leaves the durable hold. The preview result remains independent.
        let _ = self.save(root);
        result
    }
}

impl BackupDirectory {
    pub fn prepare_local(
        &self,
        kind: BackupKind,
        id: Uuid,
    ) -> Result<PreparedArchive, ArchiveError> {
        let path = self.checked_path(kind, id)?;
        let input = File::open(&path)?;
        if kind != BackupKind::Daily {
            return PreparedArchive::prepare(input, self.path());
        }
        Checks::enroll(self.path())?.inspect(self.path(), &path, id, input)
    }

    /// The desktop picker can point back into private storage.
    pub fn prepare_selected(&self, path: &Path) -> Result<PreparedArchive, ArchiveError> {
        let selected = path.canonicalize()?;
        if selected.parent() == Some(self.path().canonicalize()?.as_path()) {
            regular(path)?;
            for f in super::daily(&self.list()?) {
                if f.path.canonicalize()? == selected {
                    return self.prepare_local(f.kind, f.id);
                }
            }
        }
        PreparedArchive::prepare(File::open(path)?, self.path())
    }
}

#[cfg(test)]
mod tests {
    use super::super::{FAIL_SYNC, MAX_RECORD, NO_SPACE};
    use super::*;
    use std::fs;
    #[test]
    fn interruption_and_failed_evidence_writes_hold_without_diagnosing_corruption() {
        let root = std::env::temp_dir().join(format!("daily-checks-{}", Uuid::new_v4()));
        let b = BackupDirectory::open(root.clone()).unwrap();
        let id = Uuid::new_v4();
        let path = root.join(format!("daily-{id}.vault"));
        fs::write(
            &path,
            include_bytes!("../../profiles/tests/fixtures/vault-0.1.0.vault"),
        )
        .unwrap();
        let mut checks = Checks::enroll(&root).unwrap();
        NO_SPACE.set(true);
        assert!(b.prepare_local(BackupKind::Daily, id).is_err());
        NO_SPACE.set(false);
        let files = b.list().unwrap();
        assert_eq!(b.inspection_hold(&files), None);
        FAIL_SYNC.set(Some(root.join(CHECKS)));
        assert!(b.prepare_local(BackupKind::Daily, id).is_err());
        FAIL_SYNC.set(None);
        assert_eq!(
            BackupDirectory::open(root.clone())
                .unwrap()
                .inspection_hold(&files),
            Some(Retention::Inspection)
        );
        b.prepare_local(BackupKind::Daily, id).unwrap();
        assert_eq!(b.inspection_hold(&files), None);
        for _ in 0..MAX_MEMBERS {
            checks.entries.insert(
                Uuid::new_v4().to_string(),
                Observation {
                    token: "f".repeat(64),
                    finding: Finding::Unsupported,
                },
            );
        }
        checks.save(&root).unwrap();
        assert!(fs::metadata(root.join(CHECKS)).unwrap().len() < MAX_RECORD);
        assert!(b.prepare_local(BackupKind::Daily, id).is_err());
        assert_eq!(Checks::read(&root).unwrap().entries.len(), MAX_MEMBERS);
        fs::write(root.join(CHECKS), "{").unwrap();
        assert_eq!(b.inspection_hold(&files), Some(Retention::Review));
        fs::remove_dir_all(&root).unwrap();
    }
}
