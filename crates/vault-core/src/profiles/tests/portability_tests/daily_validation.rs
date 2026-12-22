use super::*;
use crate::portability::{BackupDirectory, BackupKind, DailyStamp, DailyTrigger, Retention};

fn snapshot(db: &TestDatabase) -> PortableSnapshot {
    PortableSnapshot::capture(
        &mut schema::open_existing(&db.path).unwrap(),
        &db.directory,
        DATE.into(),
    )
    .unwrap()
}

fn publish(db: &TestDatabase, b: &BackupDirectory, day: &str) -> PathBuf {
    let source = snapshot(db);
    let stamp = DailyStamp::new(day, source.content_fingerprint().unwrap()).unwrap();
    let result = source.publish_daily(b.path(), &stamp).unwrap();
    assert!(result.confirmed);
    result.path
}

fn cut_after_lost_intent(wrong_name: bool) {
    let db = TestDatabase::new();
    let (_, mut bytes, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let id = Uuid::new_v4();
    let mut fp = snapshot(&db).content_fingerprint().unwrap();
    if wrong_name {
        fp = "0".repeat(64);
    } else {
        *bytes.last_mut().unwrap() ^= 1;
    }
    let old = b.path().join(format!("daily-2026-12-10-{fp}-{id}.vault"));
    fs::write(&old, &bytes).unwrap();
    // An unavailable journal prevents even the initial intent. No finding survives.
    let journal = b.path().join(".daily-inspections-v1.json");
    fs::create_dir(&journal).unwrap();
    assert!(b.prepare_local(BackupKind::Daily, id).is_err());
    fs::remove_dir(&journal).unwrap();
    fs::File::options()
        .write(true)
        .open(&old)
        .unwrap()
        .set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(1700000000))
        .unwrap();
    let latest = publish(&db, &b, "2026-12-18");
    let reopened = BackupDirectory::open(b.path().into()).unwrap();
    let files = reopened.list().unwrap();
    assert_eq!(files[1].id, id);
    assert_eq!(reopened.inspection_hold(&files), None);
    let status = reopened
        .recover_daily(
            1,
            Some("2026-12-19"),
            DailyTrigger::Reconcile,
            &files,
            || true,
        )
        .unwrap();
    assert!(latest.exists());
    assert!(
        old.exists(),
        "unqualified stamped file removed after lost intent: {status:?}"
    );
    assert_eq!(fs::read(old).unwrap(), bytes);
    assert_ne!(status, Retention::Satisfied);
}

#[test]
fn lost_intent_then_restart_preserves_bad_trailer() {
    cut_after_lost_intent(false);
}

#[test]
fn lost_intent_then_restart_preserves_valid_bytes_under_wrong_stamp() {
    cut_after_lost_intent(true);
}

use crate::portability::{DailySearch, DailyValidation, DailyValidity::*, ValidationSource::*};
use std::time::{Duration, UNIX_EPOCH};

const DAY: &str = "2026-12-18";

fn add(b: &BackupDirectory, fp: &str, bytes: &[u8], time: u64) -> (Uuid, PathBuf) {
    let id = Uuid::new_v4();
    let path = b.path().join(format!("daily-{DAY}-{fp}-{id}.vault"));
    fs::write(&path, bytes).unwrap();
    fs::File::options()
        .write(true)
        .open(&path)
        .unwrap()
        .set_modified(UNIX_EPOCH + Duration::from_secs(time))
        .unwrap();
    (id, path)
}

#[test]
fn two_attempts_then_reach_a_healthy_alternative_without_stale_equality() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let fp = snapshot(&db).content_fingerprint().unwrap();
    let (a, _) = add(&b, &fp, &bytes[..16], 2100000000);
    let mut unsupported = bytes.clone();
    unsupported[11] = 99;
    let (bad, _) = add(&b, &fp, &unsupported, 1900000000);
    let (c, path) = add(&b, &fp, &bytes, 1700000000);
    let mut cache = DailyValidation::default();
    assert_eq!(cache.search(&b, DAY, Some(&fp)), DailySearch::Incomplete);
    assert_eq!(cache.validate(&b, a, DAY), Damaged);
    assert_eq!(cache.validate(&b, bad, DAY), Unsupported);
    assert_eq!(
        cache.search(&b, DAY, Some(&fp)),
        DailySearch::Witness(c, Prepared)
    );
    assert_eq!(cache.search(&b, DAY, None), DailySearch::Witness(c, Reused));
    let b = BackupDirectory::open(b.path().into()).unwrap();
    let mut cache = DailyValidation::default();
    assert_eq!(
        cache.search(&b, DAY, Some(&fp)),
        DailySearch::Witness(c, Prepared)
    );
    let conn = schema::open_existing(&db.path).unwrap();
    conn.execute("UPDATE profile SET name=name||' changed'", [])
        .unwrap();
    let changed = snapshot(&db).content_fingerprint().unwrap();
    assert_ne!(changed, fp);
    assert_eq!(
        cache.search(&b, DAY, Some(&changed)),
        DailySearch::Exhausted
    );
    assert_eq!(cache.search(&b, DAY, None), DailySearch::Witness(c, Reused));
    let next = "2026-12-19";
    assert_eq!(cache.search(&b, next, None), DailySearch::Exhausted);
    assert_eq!(
        cache.search(&b, next, Some(&fp)),
        DailySearch::Witness(c, Prepared)
    );
    fs::remove_file(path).unwrap();
    assert_eq!(cache.search(&b, next, Some(&fp)), DailySearch::Exhausted);
    let (new, _) = add(&b, &fp, &bytes, 1700000001);
    assert_eq!(
        cache.search(&b, next, Some(&fp)),
        DailySearch::Witness(new, Prepared)
    );
}

#[test]
fn binding_survives_preview_export_restart_and_old_bytes_returning() {
    let db = TestDatabase::new();
    let (_, x, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let conn = schema::open_existing(&db.path).unwrap();
    conn.execute("UPDATE profile SET name=name||' changed'", [])
        .unwrap();
    let y = snapshot(&db);
    let fp = y.content_fingerprint().unwrap();
    let mut bytes = Vec::new();
    y.write(&mut bytes).unwrap();
    let (id, path) = add(&b, &fp, &x, 1700000000);
    assert_eq!(DailyValidation::default().validate(&b, id, DAY), Conflict);
    let mut export = Vec::new();
    b.prepare_local(BackupKind::Daily, id)
        .unwrap()
        .write_current(&mut export, &db.directory)
        .unwrap();
    assert_eq!(export, x);
    let b = BackupDirectory::open(b.path().into()).unwrap();
    assert_eq!(
        b.inspection_hold(&b.list().unwrap()),
        Some(Retention::Inspection)
    );
    assert_eq!(b.recheck_daily_binding(id), Conflict);
    fs::write(&path, bytes).unwrap();
    b.prepare_selected(&path).unwrap();
    // Previewing repaired bytes must not attribute the previous conflict
    // to the replacement or release its deletion hold.
    assert_eq!(
        DailyValidation::default().validate(&b, id, DAY),
        Valid(Prepared)
    );
    assert_eq!(
        b.inspection_hold(&b.list().unwrap()),
        Some(Retention::Inspection)
    );
    assert_eq!(b.recheck_daily_binding(id), Valid(Prepared));
    assert_eq!(b.inspection_hold(&b.list().unwrap()), None);
    fs::write(&path, x).unwrap();
    assert_eq!(
        b.inspection_hold(&b.list().unwrap()),
        Some(Retention::Inspection)
    );
    assert_eq!(b.recheck_daily_binding(id), Conflict);
}

#[test]
fn normalized_staging_matches_rich_capture_and_genuine_legacy_reexport() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let fp = snapshot(&db).content_fingerprint().unwrap();
    assert_eq!(
        prepare(&bytes, &db.directory)
            .content_fingerprint()
            .unwrap(),
        fp
    );
    let legacy = prepare(
        include_bytes!("../fixtures/vault-0.1.0.vault"),
        &db.directory,
    );
    let mut out = Vec::new();
    legacy.write_current(&mut out, &db.directory).unwrap();
    assert_eq!(
        legacy.content_fingerprint().unwrap(),
        prepare(&out, &db.directory).content_fingerprint().unwrap()
    );
    let wrong = DailyStamp::new(DAY, "f".repeat(64)).unwrap();
    assert!(snapshot(&db).publish_daily(&db.directory, &wrong).is_err());
}

#[test]
fn ordinary_rotation_replans_and_makes_progress_under_each_limit() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let fp = snapshot(&db).content_fingerprint().unwrap();
    for k in [1, 2, 3, 5, 7] {
        let b = BackupDirectory::open(db.directory.join(k.to_string())).unwrap();
        for n in 0..k + 2 {
            add(&b, &fp, &bytes, 1700000000 + n as u64);
        }
        let latest = publish(&db, &b, DAY);
        for count in (k..k + 3).rev() {
            let reopened = BackupDirectory::open(b.path().into()).unwrap();
            let status = reopened.prune_daily(k).unwrap();
            assert_eq!(
                status,
                if count == k {
                    Retention::Satisfied
                } else {
                    Retention::Pending
                }
            );
            assert_eq!(b.list().unwrap().len(), count);
            assert!(latest.exists());
        }
    }
}

#[test]
fn damaged_or_inaccessible_day_peer_cannot_justify_a_cut() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let fp = snapshot(&db).content_fingerprint().unwrap();
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let (_, only) = add(&b, &fp, &bytes, 1700000000);
    let mut damaged = bytes.clone();
    *damaged.last_mut().unwrap() ^= 1;
    add(&b, &fp, &damaged, 1700000001);
    publish(&db, &b, "2026-12-19");
    assert_eq!(
        b.recover_daily(
            2,
            Some(DAY),
            DailyTrigger::Reconcile,
            &b.list().unwrap(),
            || true
        )
        .unwrap(),
        Retention::Reference
    );
    assert_eq!(fs::read(only).unwrap(), bytes);
}

#[cfg(windows)]
#[test]
fn exclusive_open_does_not_diagnose_damage_or_reuse_access() {
    use std::os::windows::fs::OpenOptionsExt;
    let db = TestDatabase::new();
    fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let path = publish(&db, &b, DAY);
    let id = b.list().unwrap()[0].id;
    let mut cache = DailyValidation::default();
    assert_eq!(cache.validate(&b, id, DAY), Valid(Publication));
    let lock = fs::File::options()
        .read(true)
        .share_mode(0)
        .open(path)
        .unwrap();
    assert_eq!(cache.validate(&b, id, DAY), Unavailable);
    assert_eq!(
        cache.search(&b, DAY, None),
        DailySearch::Uncertain(Unavailable)
    );
    drop(lock);
    assert_eq!(cache.validate(&b, id, DAY), Valid(Publication));
    assert_eq!(b.inspection_hold(&b.list().unwrap()), None);
}

#[test]
fn displaced_comparison_cannot_lose_a_lower_witness_on_a_later_save() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let fp = snapshot(&db).content_fingerprint().unwrap();
    let (id, witness) = add(&b, &fp, &bytes, 1700000000);
    let conn = schema::open_existing(&db.path).unwrap();
    conn.execute("UPDATE profile SET name=name||' changed'", [])
        .unwrap();
    let other = snapshot(&db);
    let mut y = Vec::new();
    other.write(&mut y).unwrap();
    let different = other.content_fingerprint().unwrap();
    let (_, first) = add(&b, &different, &y, 2100000000);
    let confirmed = publish(&db, &b, "2026-12-19");
    let mut cache = DailyValidation::default();
    let next = "2026-12-20";
    let files = b.list().unwrap();
    // A genuine change must still publish despite the older equal copy.
    assert_eq!(cache.begin(&b, next).compare(&files, &fp), None);
    assert!(matches!(
        cache.begin(&b, next).compare(&files, &different),
        Some(DailySearch::Witness(primary, Prepared)) if primary == files[0].id
    ));
    let mut bad = y.clone();
    *bad.last_mut().unwrap() ^= 1;
    fs::write(&first, bad).unwrap();
    fs::File::options()
        .write(true)
        .open(&first)
        .unwrap()
        .set_modified(UNIX_EPOCH + Duration::from_secs(2100000000))
        .unwrap();
    assert_eq!(cache.validate(&b, files[0].id, next), Damaged);
    assert_eq!(
        cache.begin(&b, next).compare(&b.list().unwrap(), &fp),
        Some(DailySearch::Witness(id, Prepared))
    );
    for k in [2, 1] {
        let reopened = BackupDirectory::open(b.path().into()).unwrap();
        assert_ne!(reopened.prune_daily(k).unwrap(), Retention::Satisfied);
        assert!(witness.exists() && first.exists() && confirmed.exists());
    }
}

#[test]
fn disputed_clock_prefers_confirmed_equality_without_repeating_publication() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let fp = snapshot(&db).content_fingerprint().unwrap();
    add(&b, &fp, &bytes, 2100000000);
    schema::open_existing(&db.path)
        .unwrap()
        .execute("UPDATE profile SET name=name||' changed'", [])
        .unwrap();
    let different = snapshot(&db).content_fingerprint().unwrap();
    let protected = publish(&db, &b, "2026-12-19");
    for day in ["2026-12-20", "2026-12-21"] {
        let mut cache = DailyValidation::default();
        assert!(matches!(
            cache.begin(&b, day).compare(&b.list().unwrap(), &different),
            Some(DailySearch::Witness(_, Publication))
        ));
        assert_eq!(b.prune_daily(1).unwrap(), Retention::Reference);
        assert!(protected.exists());
    }
}

#[test]
fn fresh_proof_seeds_once_and_two_invalid_leaders_cannot_mask_a_third_witness() {
    let db = TestDatabase::new();
    let (_, bytes, _) = fixture(&db);
    let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
    let source = snapshot(&db);
    let fp = source.content_fingerprint().unwrap();
    let (lower, _) = add(&b, &fp, &bytes, 1600000000);
    let mut bad = bytes.clone();
    *bad.last_mut().unwrap() ^= 1;
    let (first, _) = add(&b, &"f".repeat(64), &bad, 2100000000);
    let mut publication = source
        .publish_daily(
            b.path(),
            &DailyStamp::new("2026-12-19", fp.clone()).unwrap(),
        )
        .unwrap();
    let mut cache = DailyValidation::default();
    cache.remember_publication(&b, &mut publication, "2026-12-19");
    assert!(matches!(
        cache.search(&b, "2026-12-19", None),
        DailySearch::Witness(_, Reused)
    ));
    cache.invalidate();
    cache.remember_publication(&b, &mut publication, "2026-12-19");
    let time = fs::metadata(&publication.path).unwrap().modified().unwrap();
    fs::write(&publication.path, &bad).unwrap();
    fs::File::options()
        .write(true)
        .open(&publication.path)
        .unwrap()
        .set_modified(time)
        .unwrap();
    let files = b.list().unwrap();
    let day = "2026-12-20";
    assert_eq!(files[0].id, first);
    assert_eq!(
        cache.begin(&b, day).compare(&files, &fp),
        Some(DailySearch::Incomplete)
    );
    assert_eq!(
        cache.begin(&b, day).compare(&files, &fp),
        Some(DailySearch::Witness(lower, Prepared))
    );
    assert_eq!(b.prune_daily(1).unwrap(), Retention::Damaged);
    assert_eq!(b.list().unwrap().len(), 3);
}

#[test]
fn missing_or_unreadable_confirmation_behind_future_primary_never_means_publish_again() {
    for unreadable in [false, true] {
        let db = TestDatabase::new();
        let (_, bytes, _) = fixture(&db);
        let b = BackupDirectory::open(db.directory.join("daily")).unwrap();
        let fp = snapshot(&db).content_fingerprint().unwrap();
        add(&b, &fp, &bytes, 2100000000);
        schema::open_existing(&db.path)
            .unwrap()
            .execute("UPDATE profile SET name=name||' changed'", [])
            .unwrap();
        let different = snapshot(&db).content_fingerprint().unwrap();
        let visible = publish(&db, &b, "2026-12-19");
        let p = b.path().join(".daily-protection-v1.json");
        if unreadable {
            fs::write(&p, b"bad").unwrap()
        } else {
            fs::remove_file(p).unwrap()
        }
        let mut cache = DailyValidation::default();
        for day in ["2026-12-20", "2026-12-20", "2026-12-21"] {
            if day == "2026-12-21" {
                cache = DailyValidation::default();
            }
            let files = b.list().unwrap();
            let result = cache.begin(&b, day).compare(&files, &different);
            if unreadable {
                assert!(matches!(result, Some(DailySearch::Uncertain(_))))
            } else {
                assert!(matches!(result, Some(DailySearch::Witness(_, _))))
            }
            assert_eq!(cache.begin(&b, day).compare(&files, &"1".repeat(64)), None);
            assert!(visible.exists());
        }
    }
}
