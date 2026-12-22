use super::*;
use crate::portability::PreparedArchive;
use DailyValidity::*;
use ValidationSource::*;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const DAY: &str = "2026-12-18";
const SAMPLE: &[u8] = include_bytes!("../../profiles/tests/fixtures/vault-0.1.0.vault");

struct Installation(BackupDirectory, String);

impl Installation {
    fn new() -> Self {
        let dir =
            BackupDirectory::open(std::env::temp_dir().join(format!("daily-{}", Uuid::new_v4())))
                .unwrap();
        let fp = PreparedArchive::prepare(SAMPLE, dir.path())
            .unwrap()
            .content_fingerprint()
            .unwrap();
        Self(dir, fp)
    }
    fn stage(&self, day: &str) -> (PathBuf, PathBuf, Receipt) {
        let root = self.0.path();
        let name = format!("daily-{day}-{}-{}.vault", self.1, Uuid::new_v4());
        let tmp = root.join("backup.partial");
        fs::write(&tmp, SAMPLE).unwrap();
        let receipt =
            Receipt::stage(root, &name, &tmp, Sha256::new().chain_update(SAMPLE)).unwrap();
        (tmp, root.join(name), receipt)
    }
    fn publish(&self, day: &str) -> PathBuf {
        let (tmp, path, receipt) = self.stage(day);
        fs::rename(tmp, &path).unwrap();
        receipt.confirm(&path).unwrap();
        path
    }
}
impl Drop for Installation {
    fn drop(&mut self) {
        fs::remove_dir_all(self.0.path()).unwrap();
    }
}

fn hidden_change(path: &Path, offset: usize) {
    let m = regular(path).unwrap();
    let mut bytes = fs::read(path).unwrap();
    bytes[offset] ^= 1;
    fs::write(path, bytes).unwrap();
    File::options()
        .write(true)
        .open(path)
        .unwrap()
        .set_modified(m.modified().unwrap())
        .unwrap();
    assert_eq!(
        token(path, &regular(path).unwrap()).unwrap(),
        token(path, &m).unwrap()
    );
}

#[test]
fn absolute_expiry_or_cold_start_finds_invisible_middle_damage() {
    for cold in [false, true] {
        let install = Installation::new();
        let b = &install.0;
        let path = install.publish(DAY);
        let files = b.list().unwrap();
        let f = &files[0];
        let start = Instant::now();
        let mut cache = DailyValidation::default();
        assert_eq!(cache.check(b, f, DAY, start), Valid(Publication));
        let elapsed = |secs| start + Duration::from_secs(secs);
        assert_eq!(cache.check(b, f, DAY, elapsed(60)), Valid(Reused));
        hidden_change(&path, 40);
        fs::write(b.path().join("unrelated-preference"), b"1").unwrap();
        assert_eq!(cache.check(b, f, DAY, elapsed(86399)), Valid(Reused));
        if cold {
            cache = DailyValidation::default();
        }
        assert_eq!(
            cache.check(b, f, DAY, elapsed(if cold { 86399 } else { 86400 })),
            Damaged
        );
    }
}

#[test]
fn cache_bound_day_restore_authorities_and_probe_edges() {
    let install = Installation::new();
    let b = &install.0;
    for day in ["2026-12-16", "2026-12-17", DAY] {
        install.publish(day);
    }
    let mut files = b.list().unwrap();
    files.sort_by_key(|f| f.daily.as_ref().unwrap().day().to_owned());
    let mut cache = DailyValidation::default();
    let mut now = Instant::now();
    for f in &files {
        assert!(matches!(cache.check(b, f, DAY, now), Valid(_)));
    }
    assert_eq!(cache.positives.len(), 2);
    let current = &files[2];
    let check = |c: &mut DailyValidation| c.check(b, current, DAY, now);
    assert_eq!(check(&mut cache), Valid(Reused));
    cache.invalidate();
    assert_eq!(check(&mut cache), Valid(Publication));
    cache.positives[0].validator = 0;
    assert_eq!(check(&mut cache), Valid(Publication));
    b.prepare_local(BackupKind::Daily, current.id).unwrap();
    assert_eq!(check(&mut cache), Valid(Publication));
    let mut evidence = Receipt::read(b.path()).unwrap();
    evidence.confirmed.as_mut().unwrap().validator = 0;
    evidence.save(b.path()).unwrap();
    assert_eq!(check(&mut cache), Valid(Prepared));
    now += Duration::from_secs(1);
    assert_eq!(cache.check(b, current, "2026-12-19", now), Valid(Prepared));
    hidden_change(&current.path, SAMPLE.len() - 1);
    assert_eq!(cache.check(b, current, "2026-12-19", now), Damaged);
    let mut cache = DailyValidation::default();
    assert_eq!(cache.check(b, &files[1], DAY, now), Valid(Publication));
    hidden_change(&files[1].path, 0);
    assert_eq!(cache.check(b, &files[1], DAY, now), Damaged);
}

#[test]
fn mismatch_of_proof_alone_is_not_corruption_and_ambiguous_names_never_win() {
    let install = Installation::new();
    let b = &install.0;
    install.publish(DAY);
    let mut receipt = Receipt::read(b.path()).unwrap();
    receipt.confirmed.as_mut().unwrap().digest = "0".repeat(64);
    receipt.save(b.path()).unwrap();
    let id = b.list().unwrap()[0].id;
    let mut cache = DailyValidation::default();
    assert_eq!(cache.validate(b, id, DAY), Valid(Prepared));
    fs::write(b.path().join(format!("daily-{id}.vault")), SAMPLE).unwrap();
    assert_eq!(cache.validate(b, id, DAY), Ambiguous);
    assert_eq!(
        cache.search(b, DAY, None),
        DailySearch::Uncertain(Ambiguous)
    );
    assert_eq!(
        b.retry_publication_sync().unwrap(),
        Confirmation::Unconfirmed
    );
}

#[test]
fn interrupted_binding_and_failed_verdict_cannot_be_cleared_by_preview() {
    for stop in [true, false] {
        let install = Installation::new();
        let b = &install.0;
        install.publish(DAY);
        let id = b.list().unwrap()[0].id;
        inspections::INTERRUPT.set(stop);
        inspections::FAIL_VERDICT.set(!stop);
        let result = b.recheck_daily_binding(id);
        inspections::INTERRUPT.set(false);
        inspections::FAIL_VERDICT.set(false);
        assert!(matches!(result, Indeterminate | Unavailable));
        let reopened = BackupDirectory::open(b.path().into()).unwrap();
        reopened.prepare_local(BackupKind::Daily, id).unwrap();
        assert_eq!(
            reopened.inspection_hold(&reopened.list().unwrap()),
            Some(Retention::Inspection)
        );
        assert_eq!(reopened.recheck_daily_binding(id), Valid(Prepared));
        assert_eq!(reopened.inspection_hold(&reopened.list().unwrap()), None);
    }
}

#[test]
fn visible_confirmation_retries_without_cleanup_and_preserves_previous() {
    let install = Installation::new();
    let b = &install.0;
    let prior = install.publish("2026-12-17");
    let previous = Receipt::read(b.path()).unwrap().confirmed;
    let (tmp, path, _) = install.stage(DAY);
    assert_eq!(
        b.reconcile_publication().unwrap(),
        Confirmation::Unconfirmed
    );
    fs::rename(tmp, &path).unwrap();
    let target = b
        .list()
        .unwrap()
        .into_iter()
        .find(|f| f.path == path)
        .unwrap();
    for failed in [path.clone(), b.path().to_owned()] {
        FAIL_SYNC.set(Some(failed));
        assert!(b.reconcile_publication().is_err());
        FAIL_SYNC.set(None);
        assert_eq!(Receipt::read(b.path()).unwrap().confirmed, previous);
    }
    NO_SPACE.set(true);
    assert!(b.reconcile_publication().is_err());
    NO_SPACE.set(false);
    assert_eq!(Receipt::read(b.path()).unwrap().confirmed, previous);
    FAIL_SYNC.set(Some(b.path().join(RECORD)));
    assert!(b.reconcile_publication().is_err());
    FAIL_SYNC.set(None);
    assert_eq!(Receipt::read(b.path()).unwrap().previous, previous);
    let reopened = BackupDirectory::open(b.path().into()).unwrap();
    fs::remove_file(b.path().join(CHECKS)).unwrap();
    assert_eq!(
        reopened.inspection_hold(&b.list().unwrap()),
        Some(Retention::Review)
    );
    assert_eq!(
        reopened.retry_publication_sync().unwrap(),
        Confirmation::Confirmed(target.id)
    );
    assert!(prior.exists() && path.exists());
    fs::remove_file(b.path().join(RECORD)).unwrap();
    assert_eq!(
        reopened.reconcile_publication().unwrap(),
        Confirmation::NoTarget
    );
    assert_eq!(b.list().unwrap().len(), 2);
}

#[test]
fn prepared_target_requires_exact_bytes_even_with_zero_excess() {
    for change in [0, 1, 2] {
        let install = Installation::new();
        let b = &install.0;
        let (tmp, path, _) = install.stage(DAY);
        fs::rename(tmp, &path).unwrap();
        if change == 1 {
            hidden_change(&path, 40);
        }
        if change == 2 {
            fs::write(&path, b"truncated").unwrap();
        }
        let id = b.list().unwrap()[0].id;
        let result = b.reconcile_publication().unwrap();
        assert_eq!(
            result,
            if change == 0 {
                Confirmation::Confirmed(id)
            } else {
                Confirmation::Unconfirmed
            }
        );
        assert!(path.exists());
    }
}

#[test]
fn replacement_pass_is_inert_and_only_exact_predecessor_avoids_preparation() {
    let install = Installation::new();
    let b = &install.0;
    let old = install.publish("2026-12-17");
    install.publish(DAY);
    let files = b.list().unwrap();
    feasibility::STAGED.set(0);
    assert_eq!(
        b.recover_daily(1, Some(DAY), DailyTrigger::Replacement, &files, || true)
            .unwrap(),
        Retention::Pending
    );
    assert!(old.exists());
    assert_eq!(
        b.recover_daily(1, Some(DAY), DailyTrigger::Reconcile, &files, || true)
            .unwrap(),
        Retention::Satisfied
    );
    assert!(!old.exists());
    assert_eq!(feasibility::STAGED.get(), 0);
}

#[test]
fn deletion_never_uses_warm_cache_for_hidden_damage() {
    let install = Installation::new();
    let b = &install.0;
    let path = install.publish("2026-12-17");
    install.publish(DAY);
    let victim = b
        .list()
        .unwrap()
        .into_iter()
        .find(|f| f.path == path)
        .unwrap();
    let mut cache = DailyValidation::default();
    assert_eq!(cache.validate(b, victim.id, DAY), Valid(Publication));
    hidden_change(&path, 40);
    assert_eq!(cache.validate(b, victim.id, DAY), Valid(Reused));
    assert_eq!(b.prune_daily(1).unwrap(), Retention::Damaged);
    assert!(path.exists());
}

#[test]
fn legacy_journal_and_saturated_journal_distinguish_proven_and_unproven_cuts() {
    for proven in [true, false] {
        let install = Installation::new();
        let b = &install.0;
        let old = install.publish("2026-12-15");
        if !proven {
            install.publish("2026-12-16");
        }
        install.publish(DAY);
        let mut entries = serde_json::Map::new();
        for _ in 0..MAX_MEMBERS {
            entries.insert(
                Uuid::new_v4().to_string(),
                serde_json::json!({"token":"f".repeat(64),"finding":"Checking"}),
            );
        }
        let journal = b.path().join(CHECKS);
        write_record(
            &journal,
            &serde_json::json!({"version":1,"entries":entries}),
        )
        .unwrap();
        let previous = fs::read(&journal).unwrap();
        let status = b.prune_daily(if proven { 1 } else { 2 });
        if proven {
            assert_eq!(status.unwrap(), Retention::Satisfied);
            assert!(!old.exists());
        } else {
            assert!(status.is_err());
            assert!(old.exists());
        }
        assert_eq!(fs::read(&journal).unwrap(), previous);
    }
}

#[test]
fn cold_preparation_survives_without_receipt_but_never_confirms_it() {
    let install = Installation::new();
    let b = &install.0;
    let path = install.publish(DAY);
    let id = b.list().unwrap()[0].id;
    fs::remove_file(b.path().join(RECORD)).unwrap();
    let mut cache = DailyValidation::default();
    assert_eq!(cache.validate(b, id, DAY), Valid(Prepared));
    assert_eq!(b.reconcile_publication().unwrap(), Confirmation::NoTarget);
    assert_eq!(cache.validate(b, id, DAY), Valid(Reused));
    fs::remove_file(b.path().join(CHECKS)).unwrap();
    assert_eq!(cache.validate(b, id, DAY), Unavailable);
    assert!(path.exists());
}

#[test]
fn interrupted_journal_sync_allows_current_coverage_without_clearing_hold() {
    let install = Installation::new();
    let b = &install.0;
    install.publish(DAY);
    let id = b.list().unwrap()[0].id;
    FAIL_SYNC.set(Some(b.path().join(CHECKS)));
    assert_eq!(b.recheck_daily_binding(id), Unavailable);
    FAIL_SYNC.set(None);
    let b = BackupDirectory::open(b.path().into()).unwrap();
    assert_eq!(
        DailyValidation::default().validate(&b, id, DAY),
        Valid(Publication)
    );
    assert_eq!(
        b.inspection_hold(&b.list().unwrap()),
        Some(Retention::Inspection)
    );
}

#[test]
fn historical_split_and_fresh_cut_cannot_keep_only_a_damaged_day_peer() {
    let install = Installation::new();
    let b = &install.0;
    let a = install.publish("2026-12-15");
    let peer = b.path().join(format!(
        "daily-2026-12-15-{}-{}.vault",
        install.1,
        Uuid::new_v4()
    ));
    fs::write(&peer, SAMPLE).unwrap();
    hidden_change(&peer, SAMPLE.len() - 1);
    for (f, n) in [(&a, 100), (&peer, 200)] {
        File::options()
            .write(true)
            .open(f)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(n))
            .unwrap();
    }
    let fresh = install.publish(DAY);
    for keep in [2, 1, 1] {
        for trigger in [DailyTrigger::Reconcile, DailyTrigger::Ordinary(&fresh)] {
            let reopened = BackupDirectory::open(b.path().into()).unwrap();
            assert_eq!(
                reopened
                    .recover_daily(
                        keep,
                        Some("2026-12-19"),
                        trigger,
                        &b.list().unwrap(),
                        || true
                    )
                    .unwrap(),
                Retention::Reference
            );
            assert!(a.exists() && peer.exists() && fresh.exists());
        }
    }
}

#[test]
fn new_day_on_ambiguous_lookup_invalidates_before_rollback() {
    let install = Installation::new();
    let b = &install.0;
    let path = install.publish(DAY);
    let id = b.list().unwrap()[0].id;
    let mut cache = DailyValidation::default();
    assert_eq!(cache.validate(b, id, DAY), Valid(Publication));
    let other = b.path().join(format!("daily-{id}.vault"));
    fs::write(&other, SAMPLE).unwrap();
    assert_eq!(cache.validate(b, id, "2026-12-19"), Ambiguous);
    fs::remove_file(other).unwrap();
    hidden_change(&path, 40);
    assert_eq!(cache.validate(b, id, DAY), Damaged);
}

#[test]
fn recovered_membership_must_be_stable_and_settled_receipt_skips_resync() {
    let install = Installation::new();
    let b = &install.0;
    let prior = install.publish("2026-12-17");
    FAIL_SYNC.set(Some(prior.clone()));
    assert_eq!(b.reconcile_publication().unwrap(), Confirmation::NoTarget);
    FAIL_SYNC.set(None);
    let (tmp, path, _) = install.stage(DAY);
    fs::rename(tmp, &path).unwrap();
    CHANGE_MEMBER.set(Some(prior));
    assert_eq!(
        b.reconcile_publication().unwrap(),
        Confirmation::Unconfirmed
    );
    assert!(Receipt::read(b.path()).unwrap().prepared.is_some());
}

#[test]
fn primary_and_search_share_budget_and_retry_interrupted_unproven_copy() {
    let install = Installation::new();
    let b = &install.0;
    let mut ids = Vec::new();
    for i in 0..3 {
        let id = Uuid::new_v4();
        let path = b
            .path()
            .join(format!("daily-{DAY}-{}-{id}.vault", install.1));
        fs::write(&path, if i == 2 { SAMPLE } else { b"broken" }).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(300 - i))
            .unwrap();
        ids.push(id);
    }
    let mut cache = DailyValidation::default();
    let mut attempt = cache.begin(b, DAY);
    assert_eq!(attempt.validate(ids[0]), Damaged);
    assert_eq!(attempt.search(None), DailySearch::Incomplete);
    assert_eq!(attempt.remaining, 0);
    inspections::INTERRUPT.set(true);
    assert_eq!(b.recheck_daily_binding(ids[2]), Indeterminate);
    inspections::INTERRUPT.set(false);
    let mut cold = DailyValidation::default();
    assert_eq!(
        cold.search(b, DAY, None),
        DailySearch::Witness(ids[2], Prepared)
    );
    assert_eq!(
        cold.search(b, DAY, None),
        DailySearch::Witness(ids[2], Reused)
    );
    assert!(b.inspection_hold(&b.list().unwrap()).is_some());
}

#[cfg(windows)]
#[test]
fn empty_today_search_does_not_consume_progress_past_two_locked_candidates() {
    use std::os::windows::fs::OpenOptionsExt;
    let install = Installation::new();
    let b = &install.0;
    let mut locks = Vec::new();
    let healthy = Uuid::new_v4();
    for i in 0..3 {
        let id = if i == 2 { healthy } else { Uuid::new_v4() };
        let path = b
            .path()
            .join(format!("daily-{DAY}-{}-{id}.vault", install.1));
        fs::write(&path, SAMPLE).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(300 - i))
            .unwrap();
        if i < 2 {
            locks.push(File::options().read(true).share_mode(0).open(path).unwrap());
        }
    }
    // Interrupt progress before C. Each changed request or inventory must
    // restart at the two locks, without claiming a stale match for C.
    let mut cache = DailyValidation::default();
    let fp = Some(install.1.as_str());
    assert_eq!(cache.search(b, DAY, fp), DailySearch::Incomplete);
    assert_eq!(
        cache.search(b, DAY, Some(&"0".repeat(64))),
        DailySearch::Exhausted
    );
    assert_eq!(cache.search(b, DAY, fp), DailySearch::Incomplete);
    let next = "2026-12-19";
    assert_eq!(cache.search(b, next, fp), DailySearch::Incomplete);
    let extra = b.path().join(format!("daily-{}.vault", Uuid::new_v4()));
    fs::write(extra, SAMPLE).unwrap();
    assert_eq!(cache.search(b, next, fp), DailySearch::Incomplete);

    let mut cache = DailyValidation::default();
    for expected in [
        DailySearch::Incomplete,
        DailySearch::Witness(healthy, Prepared),
        DailySearch::Witness(healthy, Reused),
    ] {
        let mut check = cache.begin(b, "2026-12-19");
        assert_eq!(check.search(None), DailySearch::Exhausted);
        assert_eq!(check.search(Some(&install.1)), expected);
    }
}

fn interrupted_three(healthy_last: bool) -> Installation {
    let install = Installation::new();
    let b = &install.0;
    for i in 1..=3 {
        let id = Uuid::from_u128(i);
        let path = b
            .path()
            .join(format!("daily-{DAY}-{}-{id}.vault", install.1));
        let mut bytes = SAMPLE.to_vec();
        if i != 3 || !healthy_last {
            *bytes.last_mut().unwrap() ^= 1;
        }
        fs::write(&path, bytes).unwrap();
        File::options()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(300 - i as u64))
            .unwrap();
        inspections::INTERRUPT.set(true);
        assert_eq!(b.recheck_daily_binding(id), Indeterminate);
        inspections::INTERRUPT.set(false);
    }
    assert!(Receipt::read(b.path()).unwrap().confirmed.is_none());
    install
}

#[test]
fn three_interrupted_damaged_candidates_finish_within_two_checks() {
    let install = interrupted_three(false);
    let b = &install.0;
    let mut cache = DailyValidation::default();
    let mut results = Vec::new();
    for step in 1..=6 {
        let mut check = cache.begin(b, DAY);
        let result = check.search(None);
        let files = b.list().unwrap();
        let checks = Checks::read(b.path()).unwrap();
        let known: Vec<_> = daily(&files).map(|f| checks.known(f)).collect();
        let hold = b.inspection_hold(&files);
        println!(
            "Step {step} {result:?} remaining {} known {known:?} hold {hold:?}",
            check.remaining
        );
        assert!(hold.is_some());
        assert_eq!(files.len(), 3);
        results.push(result);
    }
    assert_eq!(results[0], DailySearch::Incomplete);
    assert_eq!(results[1], DailySearch::Exhausted);
}

#[test]
fn interrupted_pass_resets_on_changed_evidence_and_restart() {
    let install = interrupted_three(true);
    let b = &install.0;
    let mut cache = DailyValidation::default();
    assert_eq!(cache.search(b, DAY, None), DailySearch::Incomplete);
    let mut receipt = Receipt::read(b.path()).unwrap();
    receipt.members.insert("a".repeat(64));
    receipt.save(b.path()).unwrap();
    assert_eq!(cache.search(b, DAY, None), DailySearch::Incomplete);
    let mut cold = DailyValidation::default();
    assert_eq!(cold.search(b, DAY, None), DailySearch::Incomplete);
    assert_eq!(
        cold.search(b, DAY, None),
        DailySearch::Witness(Uuid::from_u128(3), Prepared)
    );
    assert!(b.inspection_hold(&b.list().unwrap()).is_some());
}

#[cfg(windows)]
#[test]
fn interrupted_pass_remembers_uncertainty_until_unlock() {
    use std::os::windows::fs::OpenOptionsExt;
    let install = interrupted_three(true);
    let b = &install.0;
    let mut cache = DailyValidation::default();
    let mut locks: Vec<_> = b
        .list()
        .unwrap()
        .iter()
        .map(|f| {
            let start = Instant::now();
            loop {
                match File::options().read(true).share_mode(0).open(&f.path) {
                    Ok(lock) => break lock,
                    Err(e)
                        if e.raw_os_error() == Some(32)
                            && start.elapsed() < Duration::from_secs(2) =>
                    {
                        std::thread::sleep(Duration::from_millis(10))
                    }
                    Err(e) => panic!("Could not establish exclusive fixture lock: {e}"),
                }
            }
        })
        .collect();
    for _ in 0..2 {
        assert_eq!(cache.search(b, DAY, None), DailySearch::Incomplete);
        assert_eq!(
            cache.search(b, DAY, None),
            DailySearch::Uncertain(Unavailable)
        );
        locks.drain(..2.min(locks.len()));
    }
    assert_eq!(cache.search(b, DAY, None), DailySearch::Incomplete);
    assert_eq!(
        cache.search(b, DAY, None),
        DailySearch::Witness(Uuid::from_u128(3), Prepared)
    );
}

#[test]
fn held_primary_does_not_restart_the_equality_scan_or_hide_missing_authorities() {
    let install = interrupted_three(false);
    let b = &install.0;
    let files = b.list().unwrap();
    let mut cache = DailyValidation::default();
    let next = "2026-12-19";
    assert_eq!(
        cache.begin(b, next).compare(&files, &install.1),
        Some(DailySearch::Incomplete)
    );
    assert_eq!(
        cache.begin(b, next).compare(&files, &install.1),
        Some(DailySearch::Exhausted)
    );
    fs::remove_file(b.path().join(CHECKS)).unwrap();
    assert_eq!(
        cache.begin(b, next).compare(&files, &install.1),
        Some(DailySearch::Incomplete)
    );
    assert!(matches!(
        cache.begin(b, next).compare(&files, &install.1),
        Some(DailySearch::Uncertain(_))
    ));
    assert!(b.inspection_hold(&files).is_some());
}
