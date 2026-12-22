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

#[cfg(test)]
thread_local! {
    pub(super) static INTERRUPT: std::cell::Cell<bool> = const {std::cell::Cell::new(false)};
    pub(super) static FAIL_VERDICT: std::cell::Cell<bool> = const {std::cell::Cell::new(false)};
}

pub(super) const CHECKS: &str = ".daily-inspections-v1.json";

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
enum Finding {
    Checking,
    Damaged,
    Unsupported,
    Replaced,
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
enum Binding {
    Checking,
    // Keep this identity independent of the last ordinary preview.
    Conflict(String),
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Observation {
    token: String,
    finding: Finding,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    binding: Option<Binding>,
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
        if !matches!(checks.version, 1 | 2)
            || checks.entries.len() > MAX_MEMBERS
            || checks.entries.iter().any(|(id, v)| {
                !Uuid::parse_str(id).is_ok_and(|value| value.to_string() == *id)
                    || (checks.version == 1 && v.binding.is_some())
                    || matches!(&v.binding, Some(Binding::Conflict(t)) if t.len()!=64 || !t.bytes().all(|b|b.is_ascii_hexdigit()))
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

    pub(super) fn has_conflict(&self, files: &[BackupFile]) -> bool {
        super::daily(files).any(|f| {
            self.entries
                .get(&f.id.to_string())
                .is_some_and(|item| matches!(item.binding, Some(Binding::Conflict(_))))
        })
    }

    pub(super) fn hold(&self, files: &[BackupFile]) -> Option<Retention> {
        super::daily(files).find_map(|file| {
            let observed = self.entries.get(&file.id.to_string())?;
            if observed.token != file.token {
                return Some(Retention::Inspection);
            }
            if observed.binding.is_some() {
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

    fn verdict(
        result: &Result<PreparedArchive, ArchiveError>,
        previous: Option<Observation>,
        identity: &str,
    ) -> Option<Observation> {
        let observation = |finding| {
            Some(Observation {
                token: identity.to_owned(),
                finding,
                binding: None,
            })
        };
        match result {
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
        }
    }

    fn witness(root: &Path, identity: &str) -> Result<(), ArchiveError> {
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
                members: [identity.to_owned()].into_iter().collect(),
            }
            .save(root)?,
            Err(e) => return Err(e.into()),
        }
        Ok(())
    }

    pub(super) fn known(&self, file: &BackupFile) -> Option<super::DailyValidity> {
        use super::DailyValidity::*;
        let item = self.entries.get(&file.id.to_string())?;
        if item.token != file.token {
            return Some(Indeterminate);
        }
        match (&item.binding, item.finding) {
            (Some(Binding::Conflict(t)), _) if t == &file.token => Some(Conflict),
            (Some(Binding::Conflict(_)), _) => Some(Indeterminate),
            (Some(Binding::Checking), _) | (_, Finding::Checking) => Some(Indeterminate),
            (_, Finding::Damaged) => Some(Damaged),
            (_, Finding::Unsupported) => Some(Unsupported),
            (_, Finding::Replaced) => None,
        }
    }

    /// The binding intent survives ordinary previews, including the interval
    /// between successful preparation and persisting the logical verdict.
    pub(super) fn qualify(
        root: &Path,
        file: &BackupFile,
        resolve: bool,
    ) -> io::Result<super::DailyValidity> {
        use super::DailyValidity::*;
        let Some(stamp) = &file.daily else {
            return Ok(Indeterminate);
        };
        let input = File::open(&file.path)?;
        if !super::unchanged(file)? || token(&file.path, &input.metadata()?)? != file.token {
            return Ok(Indeterminate);
        }
        let mut checks = Self::enroll(root)?;
        Self::witness(root, &file.token).map_err(|_| io::ErrorKind::InvalidData)?;
        let key = file.id.to_string();
        let previous = checks.entries.get(&key).cloned();
        let mut intent = previous.clone().unwrap_or_else(|| Observation {
            token: file.token.clone(),
            finding: Finding::Replaced,
            binding: None,
        });
        intent.binding.get_or_insert(Binding::Checking);
        checks.version = 2;
        checks.entries.insert(key.clone(), intent);
        checks.save(root)?;
        #[cfg(test)]
        if INTERRUPT.get() {
            return Ok(Indeterminate);
        }
        #[cfg(test)]
        let start = std::time::Instant::now();
        let prepared = PreparedArchive::prepare(&input, root);
        // Classify only this attempt. Earlier findings are preserved separately,
        // never recycled as the diagnosis of a transient read failure.
        let mut next = Self::verdict(&prepared, None, &file.token);
        if prepared.is_ok()
            && previous
                .as_ref()
                .is_some_and(|v| v.token != file.token || v.finding == Finding::Replaced)
        {
            next = Some(Observation {
                token: file.token.clone(),
                finding: Finding::Replaced,
                binding: None,
            });
        }
        let status = match &prepared {
            Ok(archive) => match archive.content_fingerprint() {
                Ok(fp) if fp == stamp.fingerprint() => Valid(super::ValidationSource::Prepared),
                Ok(_) => Conflict,
                Err(_) => Indeterminate,
            },
            Err(_) => match next.as_ref().map(|v| v.finding) {
                Some(Finding::Damaged) => Damaged,
                Some(Finding::Unsupported) => Unsupported,
                Some(Finding::Checking) => Indeterminate,
                _ => Unavailable,
            },
        };
        if !super::unchanged(file)? || token(&file.path, &input.metadata()?)? != file.token {
            return Ok(Indeterminate);
        }
        #[cfg(test)]
        super::feasibility::event("prepare", file, start);
        if matches!(status, Indeterminate) {
            return Ok(status);
        }
        // Automatic checks cannot release a prior hold. Only an explicit,
        // successful recheck of the binding can resolve it.
        if !(resolve && matches!(status, Valid(_))) {
            if let Some(old) = previous {
                if status == Unavailable || old.finding != Finding::Replaced {
                    next = Some(old);
                } else if let Some(item) = &mut next {
                    item.binding = old.binding;
                }
            }
            if status == Conflict {
                next.get_or_insert(Observation {
                    token: file.token.clone(),
                    finding: Finding::Replaced,
                    binding: None,
                })
                .binding = Some(Binding::Conflict(file.token.clone()));
            }
        }
        if let Some(item) = next {
            checks.entries.insert(key, item);
        } else {
            checks.entries.remove(&key);
        }
        #[cfg(test)]
        if FAIL_VERDICT.get() {
            return Err(io::ErrorKind::StorageFull.into());
        }
        checks.save(root)?;
        Ok(status)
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
        Self::witness(root, &identity)?;
        let previous = self.entries.get(&key).cloned();
        let binding = previous.as_ref().and_then(|v| v.binding.clone());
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
                    binding: binding.clone(),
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
        let mut next = Self::verdict(&result, previous, &identity);
        if let Some(binding) = binding {
            let item = next.get_or_insert(Observation {
                token: identity,
                finding: Finding::Replaced,
                binding: None,
            });
            item.binding = Some(binding);
        }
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
    fn v1_upgrade_preserves_observations_and_all_slots_fit_with_both_holds() {
        let root = std::env::temp_dir().join(format!("daily-{}", Uuid::new_v4()));
        let b = BackupDirectory::open(root.clone()).unwrap();
        let mut checks = Checks::enroll(&root).unwrap();
        let mut prior = Vec::new();
        for finding in [
            Finding::Damaged,
            Finding::Checking,
            Finding::Unsupported,
            Finding::Replaced,
        ] {
            let id = Uuid::new_v4().to_string();
            prior.push((id.clone(), finding));
            checks.entries.insert(
                id,
                Observation {
                    token: "f".repeat(64),
                    finding,
                    binding: None,
                },
            );
        }
        checks.save(&root).unwrap();
        assert_eq!(Checks::read(&root).unwrap().version, 1);
        let id = Uuid::new_v4();
        let path = root.join(format!("daily-2026-12-01-{}-{id}.vault", "a".repeat(64)));
        fs::write(
            &path,
            include_bytes!("../../profiles/tests/fixtures/vault-0.1.0.vault"),
        )
        .unwrap();
        assert_eq!(
            b.recheck_daily_binding(id),
            super::super::DailyValidity::Conflict
        );
        let mut checks = Checks::read(&root).unwrap();
        assert_eq!(checks.version, 2);
        for (key, finding) in prior {
            assert!(checks.entries[&key].finding == finding);
            assert!(checks.entries[&key].binding.is_none());
        }
        while checks.entries.len() < MAX_MEMBERS {
            checks.entries.insert(
                Uuid::new_v4().to_string(),
                Observation {
                    token: "a".repeat(64),
                    finding: Finding::Unsupported,
                    binding: Some(Binding::Conflict("a".repeat(64))),
                },
            );
        }
        for item in checks.entries.values_mut() {
            item.finding = Finding::Unsupported;
            item.binding = Some(Binding::Conflict("a".repeat(64)));
        }
        checks.save(&root).unwrap();
        let len = fs::metadata(root.join(CHECKS)).unwrap().len();
        println!("Maximum dual finding record: {len} bytes");
        assert!(len <= MAX_RECORD);
        let unknown = Uuid::new_v4();
        let p = root.join(format!(
            "daily-2026-12-01-{}-{unknown}.vault",
            "a".repeat(64)
        ));
        fs::copy(&path, p).unwrap();
        assert_eq!(
            b.recheck_daily_binding(unknown),
            super::super::DailyValidity::Unavailable
        );
        assert_eq!(Checks::read(&root).unwrap().entries.len(), MAX_MEMBERS);
        for version in [1, 3] {
            checks.version = version;
            checks.save(&root).unwrap();
            assert!(Checks::read(&root).is_err());
            assert_eq!(
                b.inspection_hold(&b.list().unwrap()),
                Some(Retention::Review)
            );
        }
        fs::remove_dir_all(root).unwrap();
    }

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
                    binding: None,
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
