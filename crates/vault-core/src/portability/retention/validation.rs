//! Validation primitives. The caller retains installation admission for the
//! entire operation. These results never grant removal authority.
use super::*;
use std::io::{Seek, SeekFrom};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ValidationSource {
    Publication,
    Prepared,
    Reused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DailyValidity {
    Valid(ValidationSource),
    Damaged,
    Unsupported,
    Conflict,
    Unavailable,
    Indeterminate,
    Ambiguous,
}

#[derive(Debug, PartialEq, Eq)]
pub enum DailySearch {
    Witness(Uuid, ValidationSource),
    Exhausted,
    Incomplete,
    Uncertain(DailyValidity),
}

#[derive(Debug, PartialEq, Eq)]
pub enum Confirmation {
    NoTarget,
    Unconfirmed,
    Confirmed(Uuid),
}

#[cfg(test)]
#[path = "validation_tests.rs"]
mod tests;

struct Positive {
    id: Uuid,
    token: String,
    authorities: String,
    probe: [u8; 52],
    since: Instant,
    day: String,
    validator: u8,
}

#[derive(Default)]
pub struct DailyValidation {
    positives: Vec<Positive>,
    cursors: [Option<Progress>; 2],
}

struct Progress {
    key: String,
    authorities: Option<String>,
    next: usize,
    uncertainty: Option<DailyValidity>,
}

fn probe(f: &BackupFile) -> io::Result<[u8; 52]> {
    let mut input = File::open(&f.path)?;
    if !unchanged(f)? || token(&f.path, &input.metadata()?)? != f.token {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = [0; 52];
    input.read_exact(&mut bytes[..20])?;
    input.seek(SeekFrom::End(-32))?;
    input.read_exact(&mut bytes[20..])?;
    if !unchanged(f)? {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(bytes)
}

fn authority_key(dir: &BackupDirectory) -> io::Result<String> {
    let mut digest = Sha256::new();
    for name in [RECORD, CHECKS] {
        let path = dir.path().join(name);
        let m = regular(&path)?;
        if m.len() > MAX_RECORD {
            return Err(io::ErrorKind::InvalidData.into());
        }
        digest.update(token(&path, &m)?);
        let mut reader = DigestReader(File::open(path)?.take(MAX_RECORD + 1), digest);
        io::copy(&mut reader, &mut io::sink())?;
        digest = reader.1;
    }
    Ok(hex(digest))
}

impl Receipt {
    pub(super) fn binding(&self, file: &BackupFile) -> Option<&Verified> {
        // G2 and the current publisher derive the stamped name from this
        // snapshot. Membership alone and a pending transition do not suffice.
        self.confirmed.iter().chain(&self.previous).find(|proof| {
            proof.validator == VALIDATOR
                && proof.identity == file.token
                && self.members.contains(&file.token)
                && file.daily.is_some()
        })
    }
}

impl DailyValidation {
    /// Discard all progress and positives on installation change or restore.
    pub fn invalidate(&mut self) {
        *self = Self::default();
    }

    /// Consume the one-shot verification of a just-published snapshot while
    /// the original admission is held. Never extend it at a later lookup.
    pub fn remember_publication(
        &mut self,
        dir: &BackupDirectory,
        publication: &mut crate::portability::DailyPublication,
        day: &str,
    ) {
        let Some((token, since)) = publication.verified.take() else {
            return;
        };
        if !publication.synced {
            return;
        }
        let (Ok(files), Ok(authorities), Ok(checks)) =
            (dir.list(), authority_key(dir), Checks::read(dir.path()))
        else {
            return;
        };
        let Some(f) = daily(&files)
            .find(|f| f.token == token && f.daily.as_ref().is_some_and(|s| s.day() == day))
        else {
            return;
        };
        if daily(&files).filter(|item| item.id == f.id).count() != 1 || checks.known(f).is_some() {
            return;
        }
        let Ok(probe) = probe(f) else { return };
        self.remember(Positive {
            id: f.id,
            token,
            authorities,
            probe,
            since,
            day: day.into(),
            validator: VALIDATOR,
        });
    }

    fn remember(&mut self, positive: Positive) {
        self.positives.retain(|p| p.id != positive.id);
        if self.positives.len() == 2 {
            self.positives.remove(0);
        }
        self.positives.push(positive);
    }

    /// One budget per admitted check, shared by primary and fallback probes.
    pub fn begin<'a>(&'a mut self, dir: &'a BackupDirectory, day: &'a str) -> DailyCheck<'a> {
        self.positives.retain(|p| p.day == day);
        DailyCheck {
            validation: self,
            dir,
            day,
            remaining: 2,
        }
    }

    #[cfg(test)]
    pub(crate) fn validate(&mut self, dir: &BackupDirectory, id: Uuid, day: &str) -> DailyValidity {
        self.begin(dir, day).validate(id)
    }

    #[cfg(test)]
    pub(crate) fn search(
        &mut self,
        dir: &BackupDirectory,
        day: &str,
        content: Option<&str>,
    ) -> DailySearch {
        self.begin(dir, day).search(content)
    }

    pub(super) fn check(
        &mut self,
        dir: &BackupDirectory,
        f: &BackupFile,
        day: &str,
        now: Instant,
    ) -> DailyValidity {
        use DailyValidity::*;
        if f.daily.is_none() || !crate::portability::valid_daily_day(day) {
            return Indeterminate;
        }
        let authorities = authority_key(dir).ok();
        self.positives.retain(|p| {
            (p.id != f.id || p.token == f.token)
                && p.day == day
                && p.validator == VALIDATOR
                && now
                    .checked_duration_since(p.since)
                    .is_some_and(|age| age < Duration::from_secs(86400))
                && Some(&p.authorities) == authorities.as_ref()
        });
        let prior = self
            .positives
            .iter()
            .position(|p| p.token == f.token)
            .map(|i| self.positives.remove(i));
        if let Ok(checks) = Checks::read(dir.path())
            && let Some(reason) = checks.known(f)
            && reason != Indeterminate
        {
            return reason;
        }
        let sample = if f.bytes >= 52 {
            match probe(f) {
                Ok(bytes) => Some(bytes),
                Err(_) => return Unavailable,
            }
        } else {
            None
        };
        if let Some(hit) = prior
            && Some(hit.probe) == sample
        {
            self.positives.push(hit);
            return Valid(ValidationSource::Reused);
        }
        let proof = Receipt::read(dir.path()).ok();
        let valid = proof
            .as_ref()
            .and_then(|r| r.binding(f))
            .is_some_and(|p| verified(f, p).unwrap_or(false));
        let status = if valid && Checks::read(dir.path()).is_ok() {
            Valid(ValidationSource::Publication)
        } else {
            Checks::qualify(dir.path(), f, false).unwrap_or(Unavailable)
        };
        if matches!(status, Valid(_)) {
            let Ok(key) = authority_key(dir) else {
                return Indeterminate;
            };
            let Ok(bytes) = probe(f) else {
                return Unavailable;
            };
            if Some(bytes) != sample {
                return Indeterminate;
            }
            self.remember(Positive {
                id: f.id,
                token: f.token.clone(),
                authorities: key,
                probe: bytes,
                since: now,
                day: day.into(),
                validator: VALIDATOR,
            });
        }
        status
    }
}

pub struct DailyCheck<'a> {
    validation: &'a mut DailyValidation,
    dir: &'a BackupDirectory,
    day: &'a str,
    remaining: usize,
}

impl DailyCheck<'_> {
    pub fn validate(&mut self, id: Uuid) -> DailyValidity {
        let Ok(files) = self.dir.list() else {
            self.validation.invalidate();
            return DailyValidity::Unavailable;
        };
        let mut matches = daily(&files).filter(|f| f.id == id);
        let Some(f) = matches.next() else {
            self.validation.positives.retain(|p| p.id != id);
            return DailyValidity::Unavailable;
        };
        if matches.next().is_some() {
            self.validation.positives.retain(|p| p.id != id);
            return DailyValidity::Ambiguous;
        }
        if self.remaining == 0 {
            return DailyValidity::Indeterminate;
        }
        self.remaining -= 1;
        self.validation.check(self.dir, f, self.day, Instant::now())
    }

    /// None means ordinary changed data. Only a disputed comparison can
    /// override the historical first stamp with a different logical value.
    pub fn compare(&mut self, files: &[BackupFile], content: &str) -> Option<DailySearch> {
        let (first, stamp) = daily(files).find_map(|f| f.daily.as_ref().map(|s| (f, s)))?;
        let disputed = Checks::read(self.dir.path())
            .ok()
            .and_then(|c| c.known(first))
            .is_some()
            || daily(files).filter(|f| f.id == first.id).count() != 1;
        if stamp.fingerprint() != content
            && !disputed
            && !self.dir.displaced_reference(files, Some(content))
        {
            return None;
        }
        // Keep the historical primary inside the finite pass, even when
        // a competing confirmation would otherwise sort ahead of it.
        Some(self.scan(Some(content), Some(&first.token)))
    }

    /// The cursor carries no equality or deletion proof.
    pub fn search(&mut self, content: Option<&str>) -> DailySearch {
        self.scan(content, None)
    }

    fn scan(&mut self, content: Option<&str>, primary: Option<&str>) -> DailySearch {
        let dir = self.dir;
        let day = self.day;
        use DailyValidity::*;
        let Ok(files) = dir.list() else {
            self.validation.invalidate();
            return DailySearch::Uncertain(Unavailable);
        };
        self.validation
            .positives
            .retain(|p| p.day == day && daily(&files).any(|f| f.token == p.token));
        let mut ids = BTreeSet::new();
        let mut ambiguous = BTreeSet::new();
        if !crate::portability::valid_daily_day(day) {
            return DailySearch::Uncertain(Indeterminate);
        }
        let mut key = Sha256::new();
        key.update(day);
        key.update(content.unwrap_or_default());
        key.update(primary.unwrap_or_default());
        for f in daily(&files) {
            if !ids.insert(f.id) {
                ambiguous.insert(f.id);
            }
            key.update(f.token.as_bytes());
        }
        self.validation
            .positives
            .retain(|p| !ambiguous.contains(&p.id));
        let receipt = Receipt::read(dir.path()).ok();
        let mut candidates: Vec<_> = daily(&files)
            .filter(|f| {
                Some(f.token.as_str()) == primary
                    || f.daily.as_ref().is_some_and(|s| {
                        content.map_or_else(|| s.day() == day, |fp| fp == s.fingerprint())
                    })
            })
            .collect();
        let scope = usize::from(content.is_some());
        candidates.sort_by_key(|f| {
            let priority = receipt.as_ref().and_then(|r| r.binding(f));
            if Some(f.token.as_str()) == primary {
                return 0;
            }
            1 + match priority {
                Some(p) if receipt.as_ref().and_then(|r| r.confirmed.as_ref()) == Some(p) => 0,
                Some(_) => 1,
                None if self.validation.positives.iter().any(|p| p.token == f.token) => 2,
                None => 3,
            }
        });
        for f in &candidates {
            key.update(f.token.as_bytes());
        }
        let key = hex(key);
        // Finish a finite pass even if a persistent inspection hold masks
        // a conclusive rejection. Carry uncertainty, never a positive answer.
        let progress = self.validation.cursors[scope]
            .take()
            .filter(|p| p.key == key && p.authorities == authority_key(dir).ok());
        let start = progress.as_ref().map_or(0, |p| p.next);
        let mut issue = progress.and_then(|p| p.uncertainty);
        let checks = Checks::read(dir.path()).ok();
        for (i, f) in candidates.iter().enumerate().skip(start) {
            if ambiguous.contains(&f.id) {
                issue = Some(Ambiguous);
                continue;
            }
            if matches!(
                checks.as_ref().and_then(|c| c.known(f)),
                Some(Damaged | Unsupported | Conflict)
            ) {
                continue;
            }
            if self.remaining == 0 {
                let authorities = authority_key(dir).ok();
                self.validation.cursors[scope] = Some(Progress {
                    key,
                    next: i,
                    uncertainty: issue.or_else(|| authorities.is_none().then_some(Indeterminate)),
                    authorities,
                });
                return DailySearch::Incomplete;
            }
            self.remaining -= 1;
            match self.validation.check(dir, f, day, Instant::now()) {
                Valid(_)
                    if content.is_some_and(|fp| {
                        f.daily.as_ref().is_some_and(|s| s.fingerprint() != fp)
                    }) =>
                {
                    // A valid but differently stamped primary cannot prove
                    // equality. Check the displaced copy, including a possible
                    // unconfirmed rename, under the same budget.
                    if !dir.displaced_reference(&files, content) {
                        return DailySearch::Exhausted;
                    }
                }
                Valid(source) => return DailySearch::Witness(f.id, source),
                Damaged | Unsupported | Conflict => (),
                other => issue = Some(other),
            }
        }
        issue.map_or(DailySearch::Exhausted, DailySearch::Uncertain)
    }
}

impl BackupDirectory {
    /// A future timestamp or clock rollback can rank an older publication
    /// above the latest confirmation. A distinct older value is not a match.
    pub fn displaced_reference(&self, files: &[BackupFile], content: Option<&str>) -> bool {
        let Some((first, stamp)) = daily(files).find_map(|f| f.daily.as_ref().map(|s| (f, s)))
        else {
            return false;
        };
        let record = Receipt::read(self.path()).ok();
        daily(files).any(|f| {
            let Some(other) = f.daily.as_ref() else {
                return false;
            };
            if other.fingerprint() == stamp.fingerprint()
                || content.is_some_and(|fp| fp != other.fingerprint())
                || (first.modified <= SystemTime::now()
                    && first.modified != f.modified
                    && other.day() <= stamp.day())
            {
                return false;
            }
            // Missing or stale membership can follow a successful rename.
            // Never infer that this visible candidate was superseded.
            record.as_ref().is_none_or(|r| {
                r.confirmed.as_ref().is_none_or(|p| p.identity == f.token)
                    || r.prepared.as_ref().is_some_and(|p| p.identity == f.token)
                    || !r.members.contains(&f.token)
            })
        })
    }

    /// An inspection or receipt failure must stay visible even below the limit.
    pub fn binding_conflict(&self, files: &[BackupFile]) -> bool {
        Checks::read(self.path()).is_ok_and(|c| c.has_conflict(files))
    }

    pub fn confirmed_daily(&self, files: &[BackupFile]) -> bool {
        Receipt::read(self.path()).is_ok_and(|r| {
            r.prepared.is_none()
                && r.confirmed.as_ref().is_some_and(|p| {
                    daily(files).any(|f| f.token == p.identity && r.binding(f) == Some(p))
                })
        })
    }

    pub fn sync_witness(&self, id: Uuid) -> io::Result<()> {
        sync_published(&self.checked_path(BackupKind::Daily, id)?)
    }

    /// Explicit reinspection is the only way to clear a disputed binding.
    pub fn recheck_daily_binding(&self, id: Uuid) -> DailyValidity {
        let Ok(files) = self.list() else {
            return DailyValidity::Unavailable;
        };
        let mut matches = daily(&files).filter(|f| f.id == id);
        let Some(f) = matches.next() else {
            return DailyValidity::Unavailable;
        };
        if matches.next().is_some() {
            return DailyValidity::Ambiguous;
        }
        Checks::qualify(self.path(), f, true).unwrap_or(DailyValidity::Unavailable)
    }

    /// On a warm check only an unresolved prepared transition needs recovery.
    pub fn reconcile_publication(&self) -> io::Result<Confirmation> {
        self.reconcile_target(false)
    }

    /// Use after a visible but uncertain confirmation or cold restart, never
    /// on the settled warm path. This does not grant fresh cleanup privileges.
    pub fn retry_publication_sync(&self) -> io::Result<Confirmation> {
        self.reconcile_target(true)
    }

    fn reconcile_target(&self, retry_visible: bool) -> io::Result<Confirmation> {
        let root = self.path();
        let record = match Receipt::read(root) {
            Ok(r) => r,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Confirmation::NoTarget),
            Err(_) => return Ok(Confirmation::Unconfirmed),
        };
        if !retry_visible && record.prepared.is_none() {
            return Ok(Confirmation::NoTarget);
        }
        let Some(p) = record
            .prepared
            .as_ref()
            .or(record.confirmed.as_ref())
            .cloned()
        else {
            return Ok(Confirmation::NoTarget);
        };
        let files = self.list()?;
        let Some(selection) = plan(&files, &record, &p, 1, SystemTime::now()) else {
            return Ok(Confirmation::Unconfirmed);
        };
        let target = selection.protected;
        if target.daily.is_none() || !verified(target, &p)? {
            return Ok(Confirmation::Unconfirmed);
        }
        Ok(
            if self
                .finish_confirmation(record, &files, target, &p)?
                .is_some()
            {
                Confirmation::Confirmed(target.id)
            } else {
                Confirmation::Unconfirmed
            },
        )
    }

    /// The caller has just verified the complete protected stream.
    pub(super) fn finish_confirmation(
        &self,
        record: Receipt,
        files: &[BackupFile],
        target: &BackupFile,
        p: &Verified,
    ) -> io::Result<Option<Receipt>> {
        sync_published(&target.path)?;
        #[cfg(test)]
        if let Some(path) = CHANGE_MEMBER.take() {
            fs::remove_file(path)?;
        }
        let stable = || -> io::Result<bool> {
            Ok(daily(&self.list()?)
                .map(|f| &f.token)
                .eq(daily(files).map(|f| &f.token)))
        };
        let receipt = self.path().join(RECORD);
        if !stable()? || !unchanged(target)? || Receipt::read(self.path())? != record {
            return Ok(None);
        }
        if record.prepared.is_some() {
            record.confirm(&target.path)?;
        }
        sync_published(&receipt)?;
        let latest = Receipt::read(self.path())?;
        if latest.prepared.is_some()
            || latest.confirmed.as_ref() != Some(p)
            || !unchanged(target)?
            || !stable()?
            || plan(files, &latest, p, 1, SystemTime::now()).is_none()
        {
            return Ok(None);
        }
        Ok(Some(latest))
    }
}

#[cfg(test)]
thread_local! {
    static CHANGE_MEMBER: std::cell::RefCell<Option<std::path::PathBuf>>=const{std::cell::RefCell::new(None)};
}
