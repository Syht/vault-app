use super::*;
use crate::{
    portability::{DailyStamp, PortableSnapshot},
    profiles::schema,
};
use std::time::Instant;

thread_local! {
    static TRACE: std::cell::Cell<bool> = const {std::cell::Cell::new(false)};
    pub(super) static STAGED: std::cell::Cell<usize> = const {std::cell::Cell::new(0)};
}

pub(super) fn event(kind: &str, file: &BackupFile, start: Instant) {
    if kind == "prepare" {
        STAGED.set(STAGED.get() + 1);
    }
    if TRACE.get() {
        println!(
            "READ {kind} {} {} {}",
            file.id,
            file.bytes,
            start.elapsed().as_micros()
        );
    }
}

#[test]
#[ignore = "requires isolated copies of C2 inputs in VAULT_COST_DIR"]
fn rotation_cost_on_c2_copies() {
    let source = std::path::PathBuf::from(std::env::var_os("VAULT_COST_DIR").unwrap());
    TRACE.set(true);
    for size in [1000, 5000] {
        let root = std::env::temp_dir().join(format!("cost-{}", Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        let db = root.join("db");
        fs::copy(source.join(format!("{size}-base.db")), &db).unwrap();
        let mut connection = schema::open_existing(&db).unwrap();
        let b = BackupDirectory::open(root.join("daily")).unwrap();
        let mut publish = |i| {
            // Change portable data only on the fresh, private test database.
            connection
                .execute("UPDATE profile SET name=?1", [format!("Rotation {i}")])
                .unwrap();
            let start = Instant::now();
            let snapshot =
                PortableSnapshot::capture(&mut connection, &root, "2026-12-01T10:00:00Z".into())
                    .unwrap();
            let fingerprint = snapshot.content_fingerprint().unwrap();
            println!(
                "CAPTURE {size} {} {fingerprint}",
                start.elapsed().as_micros()
            );
            let day = format!("2026-12-{i:02}");
            let stamp = DailyStamp::new(&day, fingerprint).unwrap();
            let start = Instant::now();
            let result = snapshot.publish_daily(b.path(), &stamp).unwrap();
            let elapsed = start.elapsed().as_micros();
            assert!(result.confirmed);
            let files = b.list().unwrap();
            let f = files.iter().find(|f| f.path == result.path).unwrap();
            println!("PUBLISH {size} {day} {} {} {elapsed}", f.id, f.bytes);
            result.path
        };
        let pass = |k, expected, path: Option<&Path>| {
            let before = b.list().unwrap().len();
            STAGED.set(0);
            let start = Instant::now();
            let result = b
                .recover_daily(
                    k,
                    Some("2026-12-12"),
                    path.map_or(DailyTrigger::Reconcile, DailyTrigger::Ordinary),
                    &b.list().unwrap(),
                    || true,
                )
                .unwrap();
            let elapsed = start.elapsed().as_micros();
            let after = b.list().unwrap().len();
            println!(
                "PASS {size} {k} {before} {after} {result:?} {} {elapsed}",
                STAGED.get()
            );
            assert_eq!(STAGED.get(), expected);
            assert!(after < before && before - after <= 8);
        };
        publish(1);
        let fresh = publish(2);
        pass(1, 0, Some(&fresh));
        let id = b.list().unwrap()[0].id;
        let mut cache = DailyValidation::default();
        for phase in ["cold", "warm", "warm"] {
            let start = Instant::now();
            let result = cache.validate(&b, id, "2026-12-02");
            println!(
                "CACHE {size} {phase} {result:?} {}",
                start.elapsed().as_micros()
            );
            assert!(matches!(result, DailyValidity::Valid(_)));
        }
        publish(3);
        publish(4);
        let fresh = publish(5);
        pass(3, 1, Some(&fresh));
        if size == 1000 {
            publish(6);
            publish(7);
            publish(8);
            for _ in 0..3 {
                pass(3, 1, None);
            }
        }
        assert_eq!(b.list().unwrap().len(), 3);
        drop(connection);
        fs::remove_dir_all(root).unwrap();
    }
}
