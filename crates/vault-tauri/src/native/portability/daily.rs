use super::*;
use crate::contracts::{
    DailyCleanup as Cleanup, DailyCoverage as Coverage, DailyPublication as Publication,
    DailyReport, DailySetting as Setting,
};
use std::sync::atomic::AtomicU32;
use vault_core::portability::{
    BackupFile, Confirmation, DailySearch, DailyStamp, DailyValidation, DailyValidity, Retention,
    ValidationSource, bytes_digest, replace_synced, sync_published, valid_daily_time,
};

const SETTINGS: &str = "daily-backup-v1.json";
const CONFIRMATION: &str = ".daily-limit-v1";
pub(super) const DEFAULT: DailyBackupPreferences = DailyBackupPreferences {
    enabled: true,
    retention: 3,
};

#[derive(Default)]
pub(super) struct Runtime {
    revision: AtomicU32,
    coverage: Mutex<CoverageState>,
    retry: Mutex<Option<Retry>>,
}

#[derive(Default)]
struct CoverageState {
    cache: DailyValidation,
    last: Coverage,
    inventory: Option<String>,
    checked: bool,
    uncertain: bool,
    retry: Option<CoverageRetry>,
}

enum Decision {
    Publish,
    Replace,
    Covered,
    Defer,
}

struct CoverageRetry {
    key: String,
    after: Instant,
    failures: u32,
}

impl Runtime {
    pub(super) fn invalidate(&self) {
        *self.coverage.lock().unwrap_or_else(|e| e.into_inner()) = CoverageState::default();
        self.retry.lock().unwrap_or_else(|e| e.into_inner()).take();
    }
}

impl CoverageState {
    fn finish(
        &mut self,
        dir: &BackupDirectory,
        files: &[BackupFile],
        day: &str,
        snapshot: vault_core::portability::PortableSnapshot,
        replace_today: bool,
    ) -> Result<(Publication, Option<PathBuf>), IpcError> {
        let fingerprint = snapshot.content_fingerprint()?;
        let decision = if replace_today {
            Decision::Replace
        } else {
            self.inspect(dir, files, day, Some(&fingerprint))
        };
        if !snapshot.has_data() && !files.iter().any(|f| f.daily.is_some()) {
            self.last = Coverage::Empty;
            self.retry = None;
            return Ok((Publication::NotNeeded, None));
        }
        let replacement = match decision {
            Decision::Defer => return Ok((Publication::Deferred, None)),
            Decision::Covered => return Ok((Publication::NotNeeded, None)),
            Decision::Publish => false,
            Decision::Replace => true,
        };
        if replacement
            && files.iter().filter(|f| f.kind == BackupKind::Daily).count()
                >= vault_core::portability::MAX_DAILY_MEMBERS
        {
            self.last = Coverage::Uncertain;
            return Ok((Publication::Deferred, None));
        }
        let stamp =
            DailyStamp::new(day, fingerprint.clone()).map_err(|_| IpcError::InvalidRequest)?;
        let Ok(mut result) = snapshot.publish_daily(dir.path(), &stamp) else {
            let key = Self::retry_key(
                dir,
                files,
                day,
                (!replace_today).then_some(fingerprint.as_str()),
            );
            self.defer(key, Coverage::Unavailable);
            return Ok((Publication::Deferred, None));
        };
        self.retry = None;
        self.uncertain = !result.confirmed;
        if !result.synced {
            self.last = Coverage::Uncertain;
            return Ok((Publication::Unknown, None));
        }
        self.cache.remember_publication(dir, &mut result, day);
        self.last = Coverage::Covered;
        if replacement {
            return Ok((Publication::Replaced, None));
        }
        Ok((
            Publication::Published,
            result.confirmed.then_some(result.path),
        ))
    }

    fn retry_key(
        dir: &BackupDirectory,
        files: &[BackupFile],
        day: &str,
        content: Option<&str>,
    ) -> String {
        format!(
            "{}-{day}-{}",
            dir.retention_key(files, 0),
            content.unwrap_or_default()
        )
    }

    fn defer(&mut self, key: String, status: Coverage) {
        let failures = self
            .retry
            .as_ref()
            .filter(|r| r.key == key)
            .map_or(0, |r| r.failures);
        self.retry = Some(CoverageRetry {
            key,
            after: Instant::now() + Duration::from_secs((5u64 << failures.min(8)).min(900)),
            failures: failures.saturating_add(1),
        });
        self.last = status;
    }

    // A day search and a historical
    // comparison are mutually exclusive. Exhausting today's set forces repair.
    fn inspect(
        &mut self,
        dir: &BackupDirectory,
        files: &[BackupFile],
        day: &str,
        content: Option<&str>,
    ) -> Decision {
        let key = || Self::retry_key(dir, files, day, content);
        if self
            .retry
            .as_ref()
            .is_some_and(|r| r.key == key() && Instant::now() < r.after)
        {
            return Decision::Defer;
        }
        let confirmation = if !self.checked || self.uncertain {
            dir.retry_publication_sync()
        } else {
            dir.reconcile_publication()
        };
        self.checked = true;
        self.uncertain = match confirmation {
            Ok(Confirmation::Confirmed(_)) => false,
            Ok(Confirmation::NoTarget) => self.uncertain && files.iter().any(|f| f.daily.is_some()),
            _ => true,
        };
        let mut check = self.cache.begin(dir, day);
        let result = match content {
            None => check.search(None),
            Some(fp) => match check.compare(files, fp) {
                Some(result) => result,
                None => return Decision::Publish,
            },
        };
        match result {
            DailySearch::Witness(id, source) => {
                if (source == ValidationSource::Prepared || self.uncertain)
                    && dir.sync_witness(id).is_err()
                {
                    self.cache.invalidate();
                    self.defer(key(), Coverage::Uncertain);
                    return Decision::Defer;
                }
                self.last = Coverage::Covered;
                self.retry = None;
                Decision::Covered
            }
            DailySearch::Exhausted => Decision::Replace,
            DailySearch::Incomplete => {
                self.last = Coverage::Incomplete;
                self.retry = None;
                Decision::Defer
            }
            DailySearch::Uncertain(reason) => {
                self.defer(
                    key(),
                    if reason == DailyValidity::Unavailable {
                        Coverage::Unavailable
                    } else {
                        Coverage::Uncertain
                    },
                );
                Decision::Defer
            }
        }
    }
}

struct Retry {
    key: String,
    after: Instant,
    failures: u32,
    status: Cleanup,
}

pub(super) enum Action {
    Read,
    Save(DailyBackupPreferences, bool, Option<String>),
    Check {
        profiles: Arc<Profiles>,
        local_day: String,
        exported_at: String,
    },
}

fn bounded(path: &Path) -> io::Result<Vec<u8>> {
    let meta = fs::symlink_metadata(path)?;
    if !meta.is_file() || meta.len() > 4096 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = Vec::new();
    File::open(path)?.take(4097).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn valid(p: DailyBackupPreferences) -> bool {
    matches!(p.retention, 1 | 2 | 3 | 5 | 7)
}

impl PortabilityState {
    fn preference(&self) -> Result<(DailyBackupPreferences, bool), IpcError> {
        let bytes = match bounded(&self.installation.join(SETTINGS)) {
            Ok(data) => data,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok((DEFAULT, false)),
            Err(_) => return Err(IpcError::Unavailable),
        };
        let pref: DailyBackupPreferences =
            serde_json::from_slice(&bytes).map_err(|_| IpcError::Corrupt)?;
        if !valid(pref) {
            return Err(IpcError::Corrupt);
        }
        // A missing file is never evidence that a previous explicit seven was a three.
        let confirmed = bounded(&self.installation.join(CONFIRMATION))
            .is_ok_and(|s| s == bytes_digest(&bytes).as_bytes());
        Ok((pref, confirmed))
    }

    pub(super) fn daily_preferences(&self) -> Result<DailyBackupPreferences, IpcError> {
        self.preference().map(|(p, _)| p)
    }

    pub(super) fn persist(&self, p: DailyBackupPreferences, confirm_limit: bool) -> Setting {
        self.persist_with(p, confirm_limit, replace_synced)
    }
    fn persist_with(
        &self,
        p: DailyBackupPreferences,
        confirm_limit: bool,
        replace: impl Fn(&Path, &[u8]) -> io::Result<()>,
    ) -> Setting {
        // Toggling enabled must never confirm a missing or stale limit.
        let seal_limit = confirm_limit
            || self
                .preference()
                .is_ok_and(|(old, sealed)| sealed && p.retention == old.retention);
        let path = self.installation.join(SETTINGS);
        let seal = self.installation.join(CONFIRMATION);
        let Ok(bytes) = serde_json::to_vec(&p) else {
            return Setting::Rejected;
        };
        // Invalidate prior consent before changing the effective setting. A crash
        // between replacements can only leave an unconfirmed preference.
        if replace(&seal, b"pending").is_err() {
            return Setting::Rejected;
        }
        if replace(&path, &bytes).is_err() {
            return match bounded(&path) {
                Ok(current) if current != bytes => Setting::Rejected,
                Err(e) if e.kind() == io::ErrorKind::NotFound => Setting::Rejected,
                _ => Setting::Unknown,
            };
        }
        if seal_limit && replace(&seal, bytes_digest(&bytes).as_bytes()).is_err() {
            return Setting::Unknown;
        }
        if self.preference().is_ok_and(|v| v == (p, seal_limit)) {
            Setting::Saved
        } else {
            Setting::Unknown
        }
    }

    pub(super) async fn daily_action(
        self: Arc<Self>,
        action: Action,
    ) -> Result<DailyReport, IpcError> {
        let operation = self.begin()?;
        admitted(operation, async move {
            let state = self.clone();
            let requested = match &action {
                Action::Save(p, confirm, _) => Some((*p, *confirm)),
                _ => None,
            };
            let (setting, pref, backups, files) = blocking(move || {
                let setting = if let Some((p, confirm)) = requested {
                    if !valid(p) {
                        return Err(IpcError::InvalidRequest);
                    }
                    state.persist(p, confirm)
                } else {
                    Setting::Unchanged
                };
                let pref = state.preference().ok();
                let backups = state.backups().ok();
                let files = backups.as_ref().and_then(|b| b.list().ok());
                Ok((setting, pref, backups, files))
            })
            .await?;
            let local_day = match &action {
                Action::Check { local_day, .. } => Some(local_day.clone()),
                Action::Save(_, _, day) => day.clone(),
                Action::Read => None,
            };
            let mut publication = Publication::Idle;
            let mut snapshot = None;
            let mut replace_today = false;
            if let Action::Check {
                profiles,
                local_day,
                exported_at,
            } = action
            {
                if !valid_daily_time(&local_day, &exported_at) {
                    return Err(IpcError::InvalidRequest);
                }
                let (p, _) = pref.ok_or(IpcError::Corrupt)?;
                if !p.enabled {
                    publication = Publication::Disabled
                } else {
                    let dir = backups.as_ref().ok_or(IpcError::Unavailable)?;
                    let inventory = files.as_ref().ok_or(IpcError::Unavailable)?;
                    let today = inventory
                        .iter()
                        .any(|f| f.daily.as_ref().is_some_and(|s| s.day() == local_day));
                    if today {
                        let state = self.clone();
                        let day = local_day.clone();
                        let key = dir.retention_key(inventory, 0);
                        let decision = blocking(move || {
                            let b = state.backups()?;
                            let current = b.list().map_err(|_| IpcError::Unavailable)?;
                            if b.retention_key(&current, 0) != key {
                                return Err(IpcError::Busy);
                            }
                            let mut coverage = state
                                .daily
                                .coverage
                                .lock()
                                .map_err(|_| IpcError::Internal)?;
                            Ok(coverage.inspect(&b, &current, &day, None))
                        })
                        .await?;
                        match decision {
                            Decision::Covered => publication = Publication::NotNeeded,
                            Decision::Defer => publication = Publication::Deferred,
                            Decision::Replace => replace_today = true,
                            Decision::Publish => return Err(IpcError::Internal),
                        }
                    }
                    if !today || replace_today {
                        let key = dir.retention_key(inventory, 0);
                        let capture = profiles
                            .capture_portable(dir.path().into(), exported_at)
                            .await?;
                        snapshot = Some((capture, local_day, key));
                    }
                }
            }
            blocking(move || {
                let mut coverage = self.daily.coverage.lock().map_err(|_| IpcError::Internal)?;
                let mut published = None;
                if let (Some((snapshot, day, key)), Some(dir), Some(before)) =
                    (snapshot, backups.as_ref(), files.as_ref())
                {
                    let current = dir.list().map_err(|_| IpcError::Unavailable)?;
                    if dir.retention_key(&current, 0) != key {
                        return Err(IpcError::Busy);
                    }
                    (publication, published) =
                        coverage.finish(dir, before, &day, snapshot, replace_today)?;
                }
                if pref.is_some_and(|(p, _)| !p.enabled) {
                    coverage.last = Coverage::Unchecked;
                    coverage.retry = None;
                }
                let uncertain = coverage.uncertain;
                let revision = self.daily.revision.fetch_add(1, Ordering::Relaxed);
                let mut report = DailyReport {
                    revision,
                    coverage: coverage.last,
                    protection_uncertain: uncertain,
                    publication,
                    setting,
                    preferences: pref.map(|v| v.0),
                    confirmation_required: pref.is_none_or(|(_, confirmed)| !confirmed),
                    cleanup: Cleanup::Unknown,
                    excess: None,
                    files_changed: None,
                    backups: None,
                };
                let (Some(dir), Some(before)) = (backups, files) else {
                    return Ok(report);
                };
                let changed = matches!(
                    publication,
                    Publication::Published | Publication::Replaced | Publication::Unknown
                );
                let mut files = if changed {
                    let Ok(list) = dir.list() else {
                        return Ok(report);
                    };
                    list
                } else {
                    before
                };
                let Some((p, confirmed)) = pref else {
                    report.backups = Some(local_files(files));
                    return Ok(report);
                };
                let excess = |f: &[BackupFile]| {
                    f.iter()
                        .filter(|v| v.kind == BackupKind::Daily)
                        .count()
                        .saturating_sub(p.retention as usize)
                };
                let extra = excess(&files);
                let stamped = files.iter().any(|f| f.daily.is_some());
                let hold = dir.inspection_hold(&files);
                report.protection_uncertain |=
                    stamped && (!dir.confirmed_daily(&files) || hold == Some(Retention::Review));
                if publication == Publication::Idle
                    && report.coverage == Coverage::Covered
                    && coverage.inventory.as_ref() != Some(&dir.retention_key(&files, 0))
                {
                    coverage.last = Coverage::Unchecked;
                    report.coverage = Coverage::Unchecked;
                }
                let mut modified = changed;
                let eligible =
                    matches!(publication, Publication::Published | Publication::NotNeeded)
                        || (setting == Setting::Saved
                            && local_day
                                .as_deref()
                                .is_some_and(vault_core::portability::valid_daily_day));
                let count = files.iter().filter(|f| f.kind == BackupKind::Daily).count();
                let capacity = vault_core::portability::MAX_DAILY_MEMBERS;
                let status = if p.enabled
                    && (count > capacity
                        || (count == capacity && publication == Publication::Deferred))
                {
                    Cleanup::Capacity
                } else if dir.binding_conflict(&files) {
                    Cleanup::Conflict
                } else if let Some(
                    reason @ (Retention::Damaged | Retention::Inspection | Retention::Unsupported),
                ) = hold
                {
                    outcome(reason)
                } else if uncertain || setting == Setting::Unknown {
                    Cleanup::Unknown
                } else if extra == 0 && dir.displaced_reference(&files, None) {
                    Cleanup::Reference
                } else if extra == 0 {
                    Cleanup::Satisfied
                } else if !p.enabled {
                    Cleanup::Paused
                } else if !confirmed {
                    Cleanup::Review
                } else if matches!(publication, Publication::Deferred | Publication::Replaced) {
                    Cleanup::Pending
                } else {
                    let status = self.cleanup(
                        &dir,
                        p,
                        &files,
                        eligible,
                        local_day.as_deref(),
                        published.as_deref(),
                    );
                    if eligible {
                        let Ok(after) = dir.list() else {
                            return Ok(report);
                        };
                        modified |= after.len() != files.len();
                        files = after;
                        self.remember(&dir, &files, p, status);
                    }
                    status
                };
                if extra == 0 || !p.enabled {
                    self.daily
                        .retry
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .take();
                }
                let actual = excess(&files);
                report.cleanup = if actual > 0 && status == Cleanup::Satisfied {
                    Cleanup::Review
                } else {
                    status
                };
                report.excess = actual.try_into().ok();
                if report.coverage == Coverage::Covered {
                    coverage.inventory = Some(dir.retention_key(&files, 0));
                }
                report.files_changed = Some(modified);
                report.backups = Some(local_files(files));
                Ok(report)
            })
            .await
        })
        .await
    }

    fn cleanup(
        &self,
        dir: &BackupDirectory,
        p: DailyBackupPreferences,
        files: &[BackupFile],
        eligible: bool,
        day: Option<&str>,
        published: Option<&Path>,
    ) -> Cleanup {
        if let Some(reason) = dir.inspection_hold(files) {
            return outcome(reason);
        }
        let key = dir.retention_key(files, p.retention);
        let mut retry = self.daily.retry.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(last) = retry.as_ref()
            && last.key == key
            && (!eligible || Instant::now() < last.after)
        {
            return last.status;
        }
        if !eligible {
            return Cleanup::Pending;
        }
        let failures = retry
            .as_ref()
            .filter(|r| r.key == key)
            .map_or(0, |r| r.failures);
        let status = if sync_published(&self.installation.join(SETTINGS)).is_err()
            || sync_published(&self.installation.join(CONFIRMATION)).is_err()
        {
            Cleanup::Pending
        } else {
            match dir.recover_daily(
                p.retention.into(),
                day,
                published.map_or(
                    vault_core::portability::DailyTrigger::Reconcile,
                    vault_core::portability::DailyTrigger::Ordinary,
                ),
                files,
                || self.preference().is_ok_and(|v| v == (p, true)),
            ) {
                Ok(result) => outcome(result),
                _ => Cleanup::Pending,
            }
        };
        *retry = if status == Cleanup::Satisfied {
            None
        } else {
            Some(Retry {
                key,
                after: Instant::now() + Duration::from_secs((5u64 << failures.min(8)).min(900)),
                failures: failures.saturating_add(1),
                status,
            })
        };
        status
    }
    fn remember(
        &self,
        dir: &BackupDirectory,
        files: &[BackupFile],
        p: DailyBackupPreferences,
        status: Cleanup,
    ) {
        if let Some(r) = self
            .daily
            .retry
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_mut()
            && r.status == status
        {
            r.key = dir.retention_key(files, p.retention);
        }
    }
}

fn outcome(status: Retention) -> Cleanup {
    match status {
        Retention::Pending => Cleanup::Pending,
        Retention::Satisfied => Cleanup::Satisfied,
        Retention::Review => Cleanup::Review,
        Retention::Reference => Cleanup::Reference,
        Retention::Inspection => Cleanup::Inspection,
        Retention::Unsupported => Cleanup::Unsupported,
        Retention::Damaged => Cleanup::Damaged,
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, IpcError> + Send + 'static,
) -> Result<T, IpcError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| IpcError::Internal)?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> Arc<PortabilityState> {
        let dir = std::env::temp_dir().join(format!("vault-retention-{}", Uuid::new_v4()));
        fs::create_dir(&dir).unwrap();
        Arc::new(PortabilityState::new(dir))
    }
    fn settings(state: &Arc<PortabilityState>, p: DailyBackupPreferences) -> DailyReport {
        tauri::async_runtime::block_on(state.clone().daily_action(Action::Save(
            p,
            true,
            Some("2026-12-19".into()),
        )))
        .ok()
        .unwrap()
    }
    #[test]
    fn missing_or_broken_preferences_never_authorize_three() {
        let s = setup();
        assert_eq!(s.preference().ok(), Some((DEFAULT, true)));
        let p = DailyBackupPreferences {
            enabled: true,
            retention: 7,
        };
        assert_eq!(settings(&s, p).setting, Setting::Saved);
        fs::remove_file(s.installation.join(SETTINGS)).unwrap();
        let state = Arc::new(PortabilityState::new(s.installation.clone()));
        assert_eq!(state.preference().ok(), Some((DEFAULT, false)));
        fs::write(s.installation.join(SETTINGS), "{").unwrap();
        assert!(matches!(state.preference(), Err(IpcError::Corrupt)));
        assert_eq!(settings(&state, p).preferences, Some(p));
        fs::write(s.installation.join(CONFIRMATION), "broken").unwrap();
        assert_eq!(state.preference().ok(), Some((p, false)));
        fs::remove_dir_all(&s.installation).unwrap();
    }
    #[test]
    fn abandoned_wait_keeps_admission_through_effects() {
        use std::sync::mpsc::channel;
        let s = setup();
        let op = s.begin().ok().unwrap();
        let (started, waiting) = channel();
        let (release, gate) = channel();
        let (finished, done) = channel();
        let profiles = Arc::new(Profiles::start(s.installation.join("db")).unwrap());
        let worker = profiles.clone();
        let receiver = tauri::async_runtime::spawn(admitted(op, async move {
            // Poll once to submit an actual SQLite job. Hold the continuation
            // independently of whether the worker has already produced its reply.
            let mut job = Box::pin(worker.create("Pending".into(), None));
            let ready =
                std::future::poll_fn(|cx| std::task::Poll::Ready(job.as_mut().poll(cx))).await;
            blocking(move || {
                started.send(()).unwrap();
                gate.recv_timeout(Duration::from_secs(10)).unwrap();
                Ok(())
            })
            .await?;
            match ready {
                std::task::Poll::Pending => job.await,
                std::task::Poll::Ready(v) => v,
            }
            .unwrap();
            finished.send(()).unwrap();
            Ok(())
        }));
        waiting.recv_timeout(Duration::from_secs(10)).unwrap();
        receiver.abort();
        assert!(matches!(s.begin(), Err(IpcError::Busy)));
        release.send(()).unwrap();
        done.recv_timeout(Duration::from_secs(10)).unwrap();
        for _ in 0..200 {
            if !s.busy.load(Ordering::Acquire) {
                break;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(s.begin().is_ok());
        assert_eq!(
            tauri::async_runtime::block_on(profiles.get())
                .unwrap()
                .profiles
                .len(),
            1
        );
        profiles.shutdown().unwrap();
        fs::remove_dir_all(&s.installation).unwrap();
    }

    #[test]
    fn preference_persists_but_disabled_and_unprotected_inventory_never_prune() {
        let s = setup();
        let b = s.backups().ok().unwrap();
        for _ in 0..4 {
            fs::write(
                b.path().join(format!("daily-{}.vault", Uuid::new_v4())),
                include_bytes!(
                    "../../../../vault-core/src/profiles/tests/fixtures/vault-0.1.0.vault"
                ),
            )
            .unwrap();
        }
        let p = DailyBackupPreferences {
            enabled: false,
            retention: 1,
        };
        let report = settings(&s, p);
        assert_eq!(report.cleanup, Cleanup::Paused);
        assert_eq!(report.excess, Some(3));
        assert_eq!(s.daily_preferences().ok(), Some(p));
        let report = settings(
            &s,
            DailyBackupPreferences {
                enabled: true,
                retention: 1,
            },
        );
        assert_eq!(report.setting, Setting::Saved);
        assert_eq!(report.cleanup, Cleanup::Review);
        assert_eq!(b.list().unwrap().len(), 4);
        let report = settings(
            &s,
            DailyBackupPreferences {
                enabled: true,
                retention: 5,
            },
        );
        assert_eq!(report.cleanup, Cleanup::Satisfied);
        assert_eq!(report.excess, Some(0));
        fs::remove_dir_all(&s.installation).unwrap();
    }

    #[test]
    fn changing_enabled_is_not_consent_to_a_lost_limit() {
        let s = setup();
        let seven = DailyBackupPreferences {
            enabled: true,
            retention: 7,
        };
        assert_eq!(settings(&s, seven).setting, Setting::Saved);
        fs::remove_file(s.installation.join(SETTINGS)).unwrap();
        for enabled in [false, true] {
            let p = DailyBackupPreferences { enabled, ..DEFAULT };
            assert_eq!(s.persist(p, false), Setting::Saved);
            assert_eq!(s.preference().ok(), Some((p, false)));
        }
        assert!(!settings(&s, DEFAULT).confirmation_required);
        fs::remove_dir_all(&s.installation).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn visible_replacement_requires_a_new_sync_before_deletion() {
        use std::os::windows::fs::OpenOptionsExt;
        for target in [SETTINGS, CONFIRMATION] {
            let state = setup();
            let seven = DailyBackupPreferences {
                retention: 7,
                ..DEFAULT
            };
            let one = DailyBackupPreferences {
                retention: 1,
                ..DEFAULT
            };
            settings(&state, seven);
            let dir = state.backups().ok().unwrap();
            let old = dir.path().join(format!("daily-{}.vault", Uuid::new_v4()));
            fs::write(
                &old,
                include_bytes!(
                    "../../../../vault-core/src/profiles/tests/fixtures/vault-0.1.0.vault"
                ),
            )
            .unwrap();
            let profiles = Arc::new(Profiles::start(state.installation.join("db")).unwrap());
            tauri::async_runtime::block_on(profiles.create("Test".into(), None)).unwrap();
            let check = Action::Check {
                profiles: profiles.clone(),
                local_day: "2026-12-19".into(),
                exported_at: "2026-12-19T13:00:00Z".into(),
            };
            let r = tauri::async_runtime::block_on(state.clone().daily_action(check))
                .ok()
                .unwrap();
            assert_eq!(r.publication, Publication::Published);
            profiles.shutdown().unwrap();
            let status = state.persist_with(one, true, |path, data| {
                replace_synced(path, data)?;
                if data != b"pending" && path.ends_with(target) {
                    return Err(io::Error::other("post rename failure"));
                }
                Ok(())
            });
            assert_eq!(status, Setting::Unknown);
            let reopened = Arc::new(PortabilityState::new(state.installation.clone()));
            if target == SETTINGS {
                assert_eq!(reopened.preference().ok(), Some((one, false)));
            } else {
                let lock = File::options()
                    .read(true)
                    .share_mode(1)
                    .open(state.installation.join(target))
                    .unwrap();
                let observed = dir.list().unwrap();
                assert_eq!(
                    reopened.cleanup(&dir, one, &observed, true, None, None),
                    Cleanup::Pending
                );
                drop(lock);
            }
            assert!(old.exists());
            let next = Arc::new(PortabilityState::new(state.installation.clone()));
            assert_eq!(settings(&next, one).cleanup, Cleanup::Satisfied);
            assert!(!old.exists());
            assert_eq!(dir.list().unwrap().len(), 1);
            fs::remove_dir_all(&state.installation).unwrap();
        }
    }

    #[test]
    fn disabled_first_empty_transition_and_preference_cut_after_restart() {
        let state = setup();
        let profiles = Arc::new(Profiles::start(state.installation.join("db")).unwrap());
        let check = |profiles: &Arc<Profiles>, day: &str| {
            tauri::async_runtime::block_on(state.clone().daily_action(Action::Check {
                profiles: profiles.clone(),
                local_day: day.into(),
                exported_at: "2026-12-19T13:00:00Z".into(),
            }))
            .ok()
            .unwrap()
        };
        let day = "2026-12-17";
        assert_eq!(check(&profiles, day).publication, Publication::NotNeeded);
        tauri::async_runtime::block_on(profiles.create("Test".into(), None)).unwrap();
        settings(
            &state,
            DailyBackupPreferences {
                enabled: false,
                ..DEFAULT
            },
        );
        assert_eq!(check(&profiles, day).publication, Publication::Disabled);
        settings(&state, DEFAULT);
        assert_eq!(check(&profiles, day).publication, Publication::Published);
        let dir = state.backups().ok().unwrap();
        let first = dir.list().unwrap().remove(0);
        let path = fs::read_dir(dir.path())
            .unwrap()
            .map(|e| e.unwrap().path())
            .find(|p| p.extension().is_some_and(|s| s == "vault"))
            .unwrap();
        let mut bytes = fs::read(&path).unwrap();
        // A last profile cannot be deleted. Simulate the worker after a
        // restore of an empty installation, retaining the daily inventory.
        profiles.shutdown().unwrap();
        let empty = Arc::new(Profiles::start(state.installation.join("empty")).unwrap());
        assert_eq!(check(&empty, day).publication, Publication::NotNeeded);
        // Keep the frame length and the historical identity fields.
        *bytes.last_mut().unwrap() ^= 1;
        fs::write(&path, &bytes).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(first.modified)
            .unwrap();
        assert_eq!(
            check(&empty, "2026-12-18").publication,
            Publication::Published
        );
        let reopened = Arc::new(PortabilityState::new(state.installation.clone()));
        let report = settings(
            &reopened,
            DailyBackupPreferences {
                retention: 1,
                ..DEFAULT
            },
        );
        assert_eq!(report.setting, Setting::Saved);
        assert_eq!(report.cleanup, Cleanup::Damaged);
        assert_eq!(report.excess, Some(1));
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(dir.list().unwrap().len(), 2);
        empty.shutdown().unwrap();
        fs::remove_dir_all(&state.installation).unwrap();
    }

    #[test]
    fn unusable_today_or_equal_next_day_replaces_once_and_keeps_the_hold_below_limit() {
        for next in ["2026-12-17", "2026-12-18"] {
            let state = setup();
            let profiles = Arc::new(Profiles::start(state.installation.join("db")).unwrap());
            tauri::async_runtime::block_on(profiles.create("Test".into(), None)).unwrap();
            let check = |s: &Arc<PortabilityState>, day: &str| {
                tauri::async_runtime::block_on(s.clone().daily_action(Action::Check {
                    profiles: profiles.clone(),
                    local_day: day.into(),
                    exported_at: "2026-12-17T12:00:00Z".into(),
                }))
                .ok()
                .unwrap()
            };
            assert_eq!(
                check(&state, "2026-12-17").publication,
                Publication::Published
            );
            let dir = state.backups().ok().unwrap();
            let path = fs::read_dir(dir.path())
                .unwrap()
                .map(|e| e.unwrap().path())
                .find(|p| p.extension().is_some_and(|s| s == "vault"))
                .unwrap();
            fs::write(&path, b"broken").unwrap();
            let replaced = check(&state, next);
            assert_eq!(replaced.publication, Publication::Replaced);
            assert_eq!(replaced.coverage, Coverage::Covered);
            assert_eq!(replaced.cleanup, Cleanup::Damaged);
            assert_eq!(replaced.excess, Some(0));
            let read = tauri::async_runtime::block_on(state.clone().daily_action(Action::Read))
                .ok()
                .unwrap();
            assert_eq!(read.cleanup, Cleanup::Damaged);
            assert_eq!(read.publication, Publication::Idle);
            let cold = Arc::new(PortabilityState::new(state.installation.clone()));
            assert_eq!(check(&cold, next).publication, Publication::NotNeeded);
            assert_eq!(
                check(&cold, "2026-12-19").publication,
                Publication::NotNeeded
            );
            assert_eq!(
                settings(
                    &cold,
                    DailyBackupPreferences {
                        retention: 1,
                        ..DEFAULT
                    }
                )
                .cleanup,
                Cleanup::Damaged
            );
            assert_eq!(dir.list().unwrap().len(), 2);
            assert_eq!(fs::read(path).unwrap(), b"broken");
            profiles.shutdown().unwrap();
            fs::remove_dir_all(&state.installation).unwrap();
        }
    }

    #[test]
    fn retries_are_bounded_and_do_not_mask_independent_changes() {
        let s = setup();
        let dir = s.backups().ok().unwrap();
        let mut state = s.daily.coverage.lock().unwrap();
        let key = CoverageState::retry_key(&dir, &[], "2026-12-01", Some("x"));
        for i in 0..15 {
            let start = Instant::now();
            state.defer(key.clone(), Coverage::Unavailable);
            let after = state.retry.as_ref().unwrap().after;
            assert_eq!(after.duration_since(start).as_secs(), (5u64 << i).min(900));
            assert!(matches!(
                state.inspect(&dir, &[], "2026-12-01", Some("x")),
                Decision::Defer
            ));
        }
        assert!(matches!(
            state.inspect(&dir, &[], "2026-12-01", Some("y")),
            Decision::Publish
        ));
        drop(state);
        s.daily.invalidate();
        assert!(s.daily.coverage.lock().unwrap().retry.is_none());
        fs::remove_dir_all(&s.installation).unwrap();
    }

    #[test]
    fn unchanged_check_recovers_after_restart_but_read_is_observational() {
        let s = setup();
        let dir = s.backups().ok().unwrap();
        let old = dir.path().join(format!("daily-{}.vault", Uuid::new_v4()));
        fs::write(
            &old,
            include_bytes!("../../../../vault-core/src/profiles/tests/fixtures/vault-0.1.0.vault"),
        )
        .unwrap();
        let profiles = Arc::new(Profiles::start(s.installation.join("db")).unwrap());
        tauri::async_runtime::block_on(profiles.create("Test".into(), None)).unwrap();
        let check = |state: Arc<PortabilityState>, day: &str| {
            tauri::async_runtime::block_on(state.daily_action(Action::Check {
                profiles: profiles.clone(),
                local_day: day.into(),
                exported_at: "2026-12-19T13:00:00Z".into(),
            }))
            .ok()
            .unwrap()
        };
        assert_eq!(
            check(s.clone(), "2026-12-19").publication,
            Publication::Published
        );
        let one = DailyBackupPreferences {
            retention: 1,
            ..DEFAULT
        };
        // Exit after saving, before cleanup.
        assert_eq!(s.persist(one, true), Setting::Saved);
        let next = Arc::new(PortabilityState::new(s.installation.clone()));
        let read = tauri::async_runtime::block_on(next.clone().daily_action(Action::Read))
            .ok()
            .unwrap();
        assert_eq!(read.excess, Some(1));
        assert!(old.exists());
        for day in [None, Some("2026-02-31".into())] {
            let outcome = tauri::async_runtime::block_on(
                next.clone().daily_action(Action::Save(one, false, day)),
            )
            .ok()
            .unwrap();
            assert_eq!(outcome.setting, Setting::Saved);
            assert!(!outcome.confirmation_required);
            assert_eq!(outcome.cleanup, Cleanup::Pending);
            assert!(old.exists());
        }
        let r = check(next, "2026-12-20");
        assert_eq!(r.publication, Publication::NotNeeded);
        assert_eq!(r.cleanup, Cleanup::Satisfied);
        assert_eq!(r.files_changed, Some(true));
        assert!(!old.exists());
        assert_eq!(check(s.clone(), "2026-12-19").files_changed, Some(false));
        profiles.shutdown().unwrap();
        fs::remove_dir_all(&s.installation).unwrap();
    }
}
