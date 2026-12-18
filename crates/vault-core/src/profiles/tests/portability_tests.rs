use std::{io::Cursor, path::Path};

use super::*;
use crate::portability::{
    ArchiveError, ConfirmationLevel, PortableDataset, PortableSnapshot, PreparedArchive,
};

const DATE: &str = "2026-12-18T12:00:00Z";

fn fixture(db: &TestDatabase) -> (PortableDataset, Vec<u8>, Vec<u8>) {
    let mut connection = schema::open(&db.path).unwrap();
    let transaction = connection.transaction().unwrap();
    let alpha = Uuid::new_v4();
    let beta = Uuid::new_v4();
    for (profile, name) in [(alpha, "Alpha"), (beta, "Beta")] {
        transaction
            .execute(
                "INSERT INTO profile (id, name) VALUES (?1, ?2)",
                (profile.as_bytes().as_slice(), name),
            )
            .unwrap();
    }
    let mut ids = Vec::new();
    for details in [
        serde_json::json!({"media_type":"BOOK", "authors":["B", "A"]}),
        serde_json::json!({"media_type":"FILM", "directors":["D"]}),
        serde_json::json!({"media_type":"SERIES", "episodes_count":0}),
        serde_json::json!({"media_type":"ANIME", "seasons_count":0}),
        serde_json::json!({"media_type":"MANGA", "format":"ONE_SHOT"}),
        serde_json::json!({"media_type":"COMICS", "format":"STANDALONE_ALBUM", "cycle":"Cycle"}),
    ] {
        let id = Uuid::new_v4();
        let input: MediaInput = serde_json::from_value(serde_json::json!({
            "title": format!("Work {id}"), "release_date": {"precision":"year", "year":2024}, "details":details
        })).unwrap();
        catalog::save_work(&transaction, id, input, false).unwrap();
        ids.push(id);
    }
    let film = ids[1];
    let entry = Uuid::new_v4();
    transaction.execute(
        "INSERT INTO library_entry (id, profile_id, media_id, status, rating_half_points, volume)
         VALUES (?1, ?2, ?3, 'FINISHED', 15, 3)",
        [entry.as_bytes().as_slice(), beta.as_bytes().as_slice(), film.as_bytes().as_slice()],
    ).unwrap();
    let jpeg = {
        let mut bytes = Vec::new();
        image::codecs::jpeg::JpegEncoder::new(&mut bytes)
            .encode(&[10, 20, 30], 1, 1, image::ExtendedColorType::Rgb8)
            .unwrap();
        bytes
    };
    transaction
        .execute(
            "INSERT INTO media_cover (media_id, revision, width, height, jpeg, provenance)
         VALUES (?1, ?2, 1, 1, ?3, ?4)",
            (
                film.as_bytes().as_slice(),
                Uuid::new_v4().as_bytes().as_slice(),
                &jpeg,
                serde_json::json!({
                    "reference":{"provider":"tmdb","namespace":"tmdb_movie","external_id":"123"},
                    "source_url":"https://example.com/image.jpg", "credit":"Example",
                    "rights_policy":"test", "verified_at":DATE
                })
                .to_string(),
            ),
        )
        .unwrap();
    transaction
        .execute(
            "INSERT INTO personal_cover (entry_id, revision, width, height, jpeg)
         VALUES (?1, ?2, 1, 1, ?3)",
            (
                entry.as_bytes().as_slice(),
                Uuid::new_v4().as_bytes().as_slice(),
                &jpeg,
            ),
        )
        .unwrap();
    transaction.execute(
        "INSERT INTO external_reference
         (id, media_id, provider, namespace, external_id, granularity, canonical_url, verified_at)
         VALUES (42, ?1, 'tmdb', 'tmdb_movie', '123', 'work', 'https://www.themoviedb.org/movie/123', ?2)",
        (film.as_bytes().as_slice(), DATE),
    ).unwrap();
    transaction.execute(
        "INSERT INTO field_attribution (reference_id, field_code, source_url, rights_policy, credit, modified)
         VALUES (42, 'title', 'https://www.themoviedb.org/movie/123', 'test', 'Example', 1)",
        [],
    ).unwrap();
    let original = PortableDataset::capture(&transaction, DATE.into()).unwrap();
    transaction.commit().unwrap();
    let mut archive = Vec::new();
    PortableSnapshot::capture(&mut connection, &db.directory, DATE.into())
        .unwrap()
        .write(&mut archive)
        .unwrap();
    (original, archive, jpeg)
}

fn prepare(bytes: &[u8], dir: &Path) -> Arc<PreparedArchive> {
    Arc::new(PreparedArchive::prepare(Cursor::new(bytes), dir).unwrap())
}

#[test]
fn restored_dataset_keeps_all_types_dormant_tracking_covers_and_attributions() {
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let (original, bytes, jpeg) = fixture(&source);
    let prepared = prepare(&bytes, &destination.directory);
    let mut store = Store::open(&destination.path).unwrap();
    let preview = preview_restore(&mut store, &prepared).unwrap();
    assert_eq!(preview.confirmation, ConfirmationLevel::EmptyInstallation);
    let request = RestoreRequest {
        archive: prepared,
        preview,
        confirmed: preview.confirmation,
        backup_directory: destination.directory.clone(),
        exported_at: DATE.into(),
    };
    let state = restore(&mut store, request).unwrap();
    assert_eq!(state.profiles.len(), 2);
    assert!(state.active.is_none());
    let transaction = store.connection.transaction().unwrap();
    let actual = PortableDataset::capture(&transaction, DATE.into()).unwrap();
    assert_eq!(actual, original);
    for index in 0..actual.cover_count() {
        assert_eq!(actual.read_cover(&transaction, index).unwrap(), jpeg);
    }
    drop(transaction);
    let safety = fs::read_dir(&destination.directory)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .find(|path| path.extension().is_some_and(|ext| ext == "vault"))
        .unwrap();
    let safety = prepare(&fs::read(safety).unwrap(), &destination.directory);
    assert!(!safety.dataset().has_catalog());
    assert!(safety.dataset().profile_ids().unwrap().is_empty());
}

#[test]
fn intervening_destination_mutations_invalidate_preview_before_safety_backup() {
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let (_, bytes, _) = fixture(&source);
    let archive = prepare(&bytes, &destination.directory);
    let mut store = Store::open(&destination.path).unwrap();
    let preview = preview_restore(&mut store, &archive).unwrap();
    store
        .mutate(None, Mutation::Create("Intervening profile".into()))
        .unwrap();
    assert!(matches!(
        restore(
            &mut store,
            RestoreRequest {
                archive,
                preview,
                confirmed: preview.confirmation,
                backup_directory: destination.directory.clone(),
                exported_at: DATE.into(),
            }
        ),
        Err(ArchiveError::DestinationChanged)
    ));
    assert_eq!(store.get().unwrap().profiles[0].name, "Intervening profile");
    assert!(!fs::read_dir(&destination.directory).unwrap().any(|entry| {
        entry
            .unwrap()
            .path()
            .extension()
            .is_some_and(|ext| ext == "vault")
    }));
}

#[test]
fn failed_safety_publication_preserves_destination_and_active_context() {
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let (_, bytes, _) = fixture(&source);
    let archive = prepare(&bytes, &destination.directory);
    let mut store = Store::open(&destination.path).unwrap();
    let original = store
        .mutate(None, Mutation::Create("Destination".into()))
        .unwrap();
    let preview = preview_restore(&mut store, &archive).unwrap();
    assert!(matches!(
        restore(
            &mut store,
            RestoreRequest {
                archive,
                preview,
                confirmed: preview.confirmation,
                backup_directory: destination.directory.join("missing"),
                exported_at: DATE.into(),
            }
        ),
        Err(ArchiveError::Io(_))
    ));
    assert_eq!(store.get().unwrap(), original);
}

#[test]
fn daily_pruning_preserves_manual_and_safety_backups() {
    use crate::portability::{BackupDirectory, BackupKind};

    let directory = TestDatabase::new();
    let backups = BackupDirectory::open(directory.directory.clone()).unwrap();
    for kind in ["daily", "daily", "daily", "manual", "safety"] {
        fs::write(
            directory
                .directory
                .join(format!("{kind}-{}.vault", Uuid::new_v4())),
            b"file",
        )
        .unwrap();
    }
    let ignored = directory.directory.join("daily-partial.vault");
    fs::write(&ignored, []).unwrap();
    backups.prune_daily(1).unwrap();
    let files = backups.list().unwrap();
    assert_eq!(files.len(), 3);
    for kind in [BackupKind::Daily, BackupKind::Manual, BackupKind::Safety] {
        assert_eq!(files.iter().filter(|file| file.kind == kind).count(), 1);
    }
    assert!(ignored.exists());
}

#[test]
fn recovery_selects_new_database_and_keeps_damaged_database_and_sidecars() {
    use crate::portability::DatabaseSelection;

    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let (original, bytes, _) = fixture(&source);
    let archive = prepare(&bytes, &destination.directory);
    let selection = DatabaseSelection::new(destination.directory.clone());
    let sidecar = destination.directory.join("vault.sqlite3-wal");
    fs::write(&destination.path, b"damaged database").unwrap();
    fs::write(&sidecar, b"original journal").unwrap();

    assert_eq!(selection.resolve().unwrap(), destination.path);
    let recovered = selection.recover(&archive).unwrap();
    assert_eq!(selection.resolve().unwrap(), recovered);
    assert_eq!(fs::read(&destination.path).unwrap(), b"damaged database");
    assert_eq!(fs::read(sidecar).unwrap(), b"original journal");
    let mut connection = schema::open_existing(&recovered).unwrap();
    let transaction = connection.transaction().unwrap();
    assert_eq!(
        PortableDataset::capture(&transaction, DATE.into()).unwrap(),
        original
    );
    drop(transaction);
    drop(connection);
    fs::remove_file(recovered).unwrap();
    assert!(selection.resolve().is_err());
}

#[test]
fn sqlite_failure_mid_replacement_rolls_back_after_safety_publication() {
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let (_, bytes, _) = fixture(&source);
    let archive = prepare(&bytes, &destination.directory);
    let mut store = Store::open(&destination.path).unwrap();
    let original = store
        .mutate(None, Mutation::Create("Preserve me".into()))
        .unwrap();
    store
        .connection
        .execute_batch(
            "CREATE TEMP TRIGGER fail_restore BEFORE INSERT ON main.media
             BEGIN SELECT RAISE(ABORT, 'Qualification failure'); END;",
        )
        .unwrap();
    let preview = preview_restore(&mut store, &archive).unwrap();
    assert!(
        restore(
            &mut store,
            RestoreRequest {
                archive,
                preview,
                confirmed: preview.confirmation,
                backup_directory: destination.directory.clone(),
                exported_at: DATE.into(),
            }
        )
        .is_err()
    );
    assert_eq!(store.get().unwrap(), original);
    let backups = crate::portability::BackupDirectory::open(destination.directory.clone()).unwrap();
    let files = backups.list().unwrap();
    assert_eq!(files.len(), 1);
    let safety = PreparedArchive::prepare(
        backups.read(files[0].kind, files[0].id).unwrap(),
        backups.path(),
    )
    .unwrap();
    assert_eq!(
        safety.dataset().profile_names().collect::<Vec<_>>(),
        ["Preserve me"]
    );
}
