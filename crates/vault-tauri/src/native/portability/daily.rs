use super::*;
use crate::contracts::{
    DailyCleanup as Cleanup, DailyPublication as Publication, DailyReport, DailySetting as Setting,
};
use std::sync::atomic::AtomicU32;
use vault_core::portability::{
    BackupFile, DailyStamp, Retention, bytes_digest, replace_synced, sync_published,
    valid_daily_time,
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
    retry: Mutex<Option<Retry>>,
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
            let mut previous = None;
            let mut day = None;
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
                    let backups = backups.as_ref().ok_or(IpcError::Unavailable)?;
                    let mut stamped = files
                        .as_ref()
                        .ok_or(IpcError::Unavailable)?
                        .iter()
                        .filter_map(|f| f.daily.as_ref());
                    publication = Publication::NotNeeded;
                    if !stamped.clone().any(|d| d.day() == local_day) {
                        previous = stamped.next().cloned();
                        snapshot = Some(
                            profiles
                                .capture_portable(backups.path().into(), exported_at)
                                .await?,
                        );
                        day = Some(local_day);
                    }
                }
            }
            blocking(move || {
                let mut uncertain = false;
                let mut published = None;
                if let (Some(snapshot), Some(day), Some(backups)) =
                    (snapshot, day, backups.as_ref())
                    && (snapshot.has_data() || previous.is_some())
                {
                    let fingerprint = snapshot.content_fingerprint()?;
                    if !previous.is_some_and(|s| s.fingerprint() == fingerprint) {
                        let stamp = DailyStamp::new(&day, fingerprint)
                            .map_err(|_| IpcError::InvalidRequest)?;
                        let result = snapshot.publish_daily(backups.path(), &stamp)?;
                        publication = if result.synced {
                            Publication::Published
                        } else {
                            Publication::Unknown
                        };
                        uncertain = !result.confirmed;
                        if result.confirmed && result.synced {
                            published = Some(result.path);
                        }
                    }
                }
                let revision = self.daily.revision.fetch_add(1, Ordering::Relaxed);
                let mut report = DailyReport {
                    revision,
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
                let changed = matches!(publication, Publication::Published | Publication::Unknown);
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
                let mut modified = changed;
                let eligible =
                    matches!(publication, Publication::Published | Publication::NotNeeded)
                        || (setting == Setting::Saved
                            && local_day
                                .as_deref()
                                .is_some_and(vault_core::portability::valid_daily_day));
                let status = if p.enabled
                    && extra + p.retention as usize > vault_core::portability::MAX_DAILY_MEMBERS
                {
                    Cleanup::Capacity
                } else if uncertain || setting == Setting::Unknown {
                    Cleanup::Unknown
                } else if extra == 0 {
                    Cleanup::Satisfied
                } else if !p.enabled {
                    Cleanup::Paused
                } else if !confirmed {
                    Cleanup::Review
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
            match dir.recover_daily(p.retention.into(), day, published, files, || {
                self.preference().is_ok_and(|v| v == (p, true))
            }) {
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
