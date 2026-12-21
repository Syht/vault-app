use std::{io::Cursor, path::Path};

use super::*;
use crate::portability::{
    ArchiveError, ConfirmationLevel, PortableDataset, PortableSnapshot, PreparedArchive,
};

use crate::profiles::foundation::{
    PersonalChange, SagaChange, SortCriterion, SortDirection, SortKey, SortScope, apply_personal,
    apply_saga,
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
        serde_json::json!({"media_type":"COMICS", "format":"STANDALONE_ALBUM"}),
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
    transaction
        .execute(
            "INSERT INTO library_entry (id, profile_id, media_id, status, rating_half_points)
         VALUES (?1, ?2, ?3, 'FINISHED', 15)",
            [
                entry.as_bytes().as_slice(),
                beta.as_bytes().as_slice(),
                film.as_bytes().as_slice(),
            ],
        )
        .unwrap();
    // A standalone album may retain volume progress from its previous series format.
    transaction
        .execute(
            "INSERT INTO library_entry (id, profile_id, media_id, volume) VALUES (?1, ?2, ?3, 3)",
            [
                Uuid::new_v4().as_bytes().as_slice(),
                beta.as_bytes().as_slice(),
                ids[5].as_bytes().as_slice(),
            ],
        )
        .unwrap();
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
    let saga = Uuid::new_v4();
    for id in [saga, Uuid::new_v4()] {
        apply_saga(
            &transaction,
            SagaChange::Create {
                id,
                name: "Homonym".into(),
            },
        )
        .unwrap();
    }
    apply_saga(
        &transaction,
        SagaChange::ReplaceMembers {
            saga,
            works: vec![ids[5], ids[0], film],
        },
    )
    .unwrap();
    let collection = Uuid::new_v4();
    for (profile, change) in [
        (
            beta,
            PersonalChange::SetComment {
                entry,
                comment: Some("First line\nSecond line".into()),
            },
        ),
        (
            beta,
            PersonalChange::CreateCollection {
                id: collection,
                name: "À revoir".into(),
            },
        ),
        (
            beta,
            PersonalChange::SetMembership {
                collection,
                entry,
                included: true,
            },
        ),
        (
            alpha,
            PersonalChange::CreateCollection {
                id: Uuid::new_v4(),
                name: "À revoir".into(),
            },
        ),
        (
            beta,
            PersonalChange::ReplaceSort {
                scope: SortScope::Library,
                keys: vec![
                    SortKey {
                        criterion: SortCriterion::PersonalRating,
                        direction: SortDirection::Descending,
                    },
                    SortKey {
                        criterion: SortCriterion::FilmDirector,
                        direction: SortDirection::Ascending,
                    },
                ],
            },
        ),
        (
            beta,
            PersonalChange::ReplaceSort {
                scope: SortScope::Catalog,
                keys: vec![SortKey {
                    criterion: SortCriterion::Title,
                    direction: SortDirection::Descending,
                }],
            },
        ),
    ] {
        apply_personal(&transaction, profile, change).unwrap();
    }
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
    assert_eq!(&bytes[8..12], &2_u32.to_be_bytes());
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
    let beta = state
        .profiles
        .iter()
        .find(|profile| profile.name == "Beta")
        .unwrap();
    let active = store
        .mutate(None, Mutation::Select(beta.id.clone()))
        .unwrap()
        .active
        .unwrap();
    let catalog = catalog::list(&mut store.connection, library_query().into()).unwrap();
    assert!(
        catalog
            .items
            .windows(2)
            .all(|pair| pair[0].input.title > pair[1].input.title)
    );
    let library = store
        .with_library_context(
            &active,
            TransactionBehavior::Deferred,
            |transaction, profile| catalog::list_library(transaction, library_query(), profile),
        )
        .unwrap();
    assert_eq!(library.items.len(), 2);
    assert_eq!(
        library.items[0]
            .my_tracking
            .as_ref()
            .unwrap()
            .personal_comment
            .as_deref(),
        Some("First line\nSecond line")
    );
    assert_eq!(
        library.items[1]
            .my_tracking
            .as_ref()
            .unwrap()
            .personal_comment,
        None
    );
    assert_eq!(
        library.items[0]
            .my_tracking
            .as_ref()
            .unwrap()
            .rating_half_points,
        Some(15)
    );
    assert_eq!(
        library.items[1]
            .my_tracking
            .as_ref()
            .unwrap()
            .rating_half_points,
        None
    );
    let restored_sagas =
        crate::profiles::foundation::list_sagas(&store.connection, None, None).unwrap();
    let populated = restored_sagas
        .iter()
        .find(|saga| saga.work_count == 3)
        .unwrap();
    let saga = crate::profiles::foundation::read_saga(
        &store.connection,
        Uuid::parse_str(&populated.id).unwrap(),
    )
    .unwrap();
    assert_eq!(
        saga.works
            .iter()
            .map(|work| work.input.details.media_type())
            .collect::<Vec<_>>(),
        [MediaType::Comics, MediaType::Book, MediaType::Film],
    );
    let filtered = LibraryQuery {
        saga_id: Some(populated.id.clone()),
        ..library_query()
    };
    let catalog_page = catalog::list(&mut store.connection, filtered.clone().into()).unwrap();
    assert_eq!(catalog_page.total, 3);
    let filtered_library = store
        .with_library_context(
            &active,
            TransactionBehavior::Deferred,
            |transaction, profile| catalog::list_library(transaction, filtered, profile),
        )
        .unwrap();
    assert_eq!(filtered_library.total, 2);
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
            "CREATE TEMP TRIGGER fail_restore BEFORE INSERT ON main.collection_member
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

#[test]
fn capture_rebinds_work_and_source_reads_and_propagates_decode_errors() {
    let db = TestDatabase::new();
    fixture(&db);
    let mut connection = schema::open_existing(&db.path).unwrap();
    let transaction = connection.transaction().unwrap();
    transaction.execute_batch(
        "INSERT INTO external_reference
         (media_id, provider, namespace, external_id, granularity, canonical_url)
         SELECT media_id, provider, namespace, '100', granularity, 'https://www.themoviedb.org/movie/100'
         FROM external_reference WHERE id = 42;
         INSERT INTO field_attribution SELECT reference_id, 'director', source_url, rights_policy,
             credit, 0 FROM field_attribution WHERE reference_id = 42;",
    ).unwrap();
    // UUID ordering can put the only work with sources last in a full capture.
    {
        let work_id = |kind: &str| {
            transaction
                .query_row(
                    "SELECT id FROM media WHERE media_type = ?1",
                    [kind],
                    |row| Ok(Uuid::from_bytes(row.get(0)?)),
                )
                .unwrap()
        };
        let film = work_id("FILM");
        let book = work_id("BOOK");
        let mut read_media = catalog::prepare_media_reader(&transaction).unwrap();
        let mut read_sources = catalog::external::prepare_source_reader(&transaction).unwrap();
        let first = read_media(film).unwrap();
        let sources = read_sources(film).unwrap();
        assert_eq!(first.id, film.to_string());
        assert_eq!(sources.len(), 2);
        assert_eq!(sources[1].attributions.len(), 2);
        assert_eq!(read_media(book).unwrap().id, book.to_string());
        assert!(read_sources(book).unwrap().is_empty());
        assert_eq!(read_media(film).unwrap(), first);
        assert_eq!(read_sources(film).unwrap(), sources);
    }
    let capture = || PortableDataset::capture(&transaction, DATE.into());
    let original = capture().unwrap();
    let data = serde_json::to_value(&original).unwrap();
    let works = data["works"].as_array().unwrap();
    assert_eq!(works.len(), 6);
    for pair in works.windows(2) {
        assert!(pair[0]["id"].as_str().unwrap() < pair[1]["id"].as_str().unwrap());
    }
    for work in works {
        let sources = work["sources"].as_array().unwrap();
        if work["metadata"]["details"]["media_type"] == "FILM" {
            assert_eq!(sources.len(), 2);
            assert_eq!(sources[0]["reference"]["external_id"], "100");
            assert_eq!(sources[0]["attributions"], serde_json::json!([]));
            assert_eq!(sources[1]["reference"]["external_id"], "123");
            let fields = &sources[1]["attributions"];
            assert_eq!(fields[0]["field"], "director");
            assert_eq!(fields[1]["field"], "title");
        } else {
            assert!(sources.is_empty());
        }
    }
    transaction
        .execute(
            "UPDATE external_reference SET provider = 'unknown' WHERE id = 42",
            [],
        )
        .unwrap();
    assert!(matches!(
        capture(),
        Err(crate::portability::DatasetError::Catalog(_))
    ));
    transaction
        .execute(
            "UPDATE external_reference SET provider = 'tmdb' WHERE id = 42",
            [],
        )
        .unwrap();
    assert_eq!(capture().unwrap(), original);
}

#[test]
fn daily_publication_uses_captured_bytes_and_rejects_invalid_replacement() {
    use crate::portability::{BackupDirectory, DailyStamp};

    let db = TestDatabase::new();
    let (original, captured_bytes, _) = fixture(&db);
    let backups = BackupDirectory::open(db.directory.join("backups")).unwrap();
    let mut connection = schema::open_existing(&db.path).unwrap();
    let capture = |connection: &mut Connection| {
        PortableSnapshot::capture(connection, backups.path(), DATE.into()).unwrap()
    };
    let first = capture(&mut connection);
    let identity = first.content_fingerprint().unwrap();
    let stamp = DailyStamp::new("2026-12-18", identity.clone()).unwrap();

    // A write can commit after the worker returns but before publication.
    for table in ["personal_cover", "media_cover"] {
        connection
            .execute(&format!("UPDATE {table} SET revision = randomblob(16)"), [])
            .unwrap();
    }
    assert_eq!(
        capture(&mut connection).content_fingerprint().unwrap(),
        identity
    );
    connection
        .execute("UPDATE personal_cover SET jpeg = x'00'", [])
        .unwrap();
    let path = first.publish_daily(backups.path(), &stamp).unwrap();
    let bytes = fs::read(&path).unwrap();
    assert_eq!(bytes, captured_bytes);
    assert_eq!(prepare(&bytes, &db.directory).dataset(), &original);
    drop(first);

    let invalid = capture(&mut connection);
    let changed = invalid.content_fingerprint().unwrap();
    assert_ne!(identity, changed);
    let next = DailyStamp::new("2026-12-19", changed).unwrap();
    assert!(matches!(
        invalid.publish_daily(backups.path(), &next),
        Err(ArchiveError::Dataset(_))
    ));
    drop(invalid);
    assert_eq!(backups.list().unwrap().len(), 1);
    assert_eq!(fs::read(path).unwrap(), bytes);
}

#[test]
fn daily_retention_orders_stamped_and_legacy_archives_by_mtime_then_id() {
    use crate::portability::BackupDirectory;
    use std::time::{Duration, UNIX_EPOCH};

    let db = TestDatabase::new();
    let (original, bytes, _) = fixture(&db);
    let backups = BackupDirectory::open(db.directory.join("backups")).unwrap();
    let fingerprint = "a".repeat(64);
    let mut paths = Vec::new();
    // The highest ID has an older mtime. The two stamped peers share a date.
    for (number, day, seconds) in [
        (4, Some("2026-12-19"), 0),
        (1, Some("2026-12-18"), 10),
        (3, Some("2026-12-18"), 10),
        (2, None, 10),
    ] {
        let id = Uuid::from_u128(0x00000000_0000_4000_8000_000000000000 + number);
        let name = match day {
            Some(day) => format!("daily-{day}-{fingerprint}-{id}.vault"),
            None => format!("daily-{id}.vault"),
        };
        let path = backups.path().join(name);
        fs::write(&path, &bytes).unwrap();
        fs::File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(1_800_000_000 + seconds))
            .unwrap();
        paths.push(path);
    }
    backups.prune_daily(2).unwrap();
    assert!(!paths[0].exists());
    assert!(!paths[1].exists());
    for path in &paths[2..] {
        let kept = fs::read(path).unwrap();
        assert_eq!(kept, bytes);
        assert_eq!(prepare(&kept, &db.directory).dataset(), &original);
    }
    backups.prune_daily(1).unwrap();
    assert!(paths[2].exists());
    assert!(!paths[3].exists());
}

#[test]
fn interrupted_backup_cleanup_and_retention_preserve_completed_files() {
    use crate::portability::{BackupDirectory, BackupKind};

    let db = TestDatabase::new();
    let backups = BackupDirectory::open(db.directory.join("backups")).unwrap();
    let interrupted = backups.path().join(format!("prepare-{}", Uuid::new_v4()));
    fs::create_dir(&interrupted).unwrap();
    fs::write(interrupted.join("backup.partial"), b"unfinished").unwrap();
    for _ in 0..8 {
        fs::write(
            backups
                .path()
                .join(format!("daily-{}.vault", Uuid::new_v4())),
            [],
        )
        .unwrap();
    }
    backups.clean_interrupted_work().unwrap();
    assert!(!interrupted.exists());
    assert!(backups.prune_daily(4).is_err());
    assert_eq!(backups.list().unwrap().len(), 8);
    for keep in [7, 5, 3, 2, 1] {
        backups.prune_daily(keep).unwrap();
        let files = backups.list().unwrap();
        assert_eq!(files.len(), keep);
        assert!(files.iter().all(|file| file.kind == BackupKind::Daily));
    }
}

#[test]
fn daily_content_identity_changes_for_each_l81_aggregate() {
    let source = TestDatabase::new();
    fixture(&source);
    let mut connection = schema::open_existing(&source.path).unwrap();
    let fingerprint = |connection: &mut rusqlite::Connection, date: &str| {
        PortableSnapshot::capture(connection, &source.directory, date.into())
            .unwrap()
            .content_fingerprint()
            .unwrap()
    };
    let mut previous = fingerprint(&mut connection, DATE);
    assert_eq!(
        previous,
        fingerprint(&mut connection, "2026-12-19T12:00:00Z")
    );
    for sql in [
        "UPDATE saga SET name = 'Changed'",
        "DELETE FROM saga_member",
        "UPDATE library_entry SET personal_comment = 'Changed'",
        "DELETE FROM collection_member",
        "DELETE FROM personal_collection",
        "DELETE FROM profile_sort_criterion",
        "UPDATE field_attribution SET modified = 0",
        "DELETE FROM external_reference",
        "DELETE FROM personal_cover",
        "DELETE FROM media_cover",
        "UPDATE library_entry SET rating_half_points = 8",
        "UPDATE profile SET name = name || ' updated'",
    ] {
        connection.execute(sql, []).unwrap();
        let current = fingerprint(&mut connection, DATE);
        assert_ne!(previous, current, "{sql}");
        previous = current;
    }
}

#[test]
fn empty_saga_is_backed_up_and_requires_restore_confirmation() {
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    let mut store = Store::open(&destination.path).unwrap();
    let transaction = store.connection.transaction().unwrap();
    apply_saga(
        &transaction,
        SagaChange::Create {
            id: Uuid::new_v4(),
            name: "Empty".into(),
        },
    )
    .unwrap();
    transaction.commit().unwrap();
    let snapshot =
        PortableSnapshot::capture(&mut store.connection, &destination.directory, DATE.into())
            .unwrap();
    assert!(snapshot.has_data());
    let mut empty = schema::open(&source.path).unwrap();
    let mut bytes = Vec::new();
    PortableSnapshot::capture(&mut empty, &source.directory, DATE.into())
        .unwrap()
        .write(&mut bytes)
        .unwrap();
    let archive = prepare(&bytes, &destination.directory);
    assert_ne!(
        preview_restore(&mut store, &archive).unwrap().confirmation,
        ConfirmationLevel::EmptyInstallation
    );
}

#[test]
fn restores_genuine_v010_archive_into_schema_11_without_legacy_grouping() {
    let source = include_bytes!("fixtures/vault-0.1.0.vault");
    assert_eq!(&source[8..12], &1_u32.to_be_bytes());
    let destination = TestDatabase::new();
    let archive = prepare(source, &destination.directory);
    let mut reexported = Vec::new();
    archive
        .write_current(&mut reexported, &destination.directory)
        .unwrap();
    assert_eq!(&reexported[8..12], &2_u32.to_be_bytes());
    assert_eq!(
        prepare(&reexported, &destination.directory).dataset(),
        archive.dataset()
    );
    let mut store = Store::open(&destination.path).unwrap();
    let preview = preview_restore(&mut store, &archive).unwrap();
    restore(
        &mut store,
        RestoreRequest {
            archive,
            preview,
            confirmed: preview.confirmation,
            backup_directory: destination.directory.clone(),
            exported_at: DATE.into(),
        },
    )
    .unwrap();
    let beta = store
        .get()
        .unwrap()
        .profiles
        .into_iter()
        .find(|profile| profile.name == "Beta")
        .unwrap();
    let active = store
        .mutate(None, Mutation::Select(beta.id))
        .unwrap()
        .active
        .unwrap();
    let page = catalog::list(&mut store.connection, library_query().into()).unwrap();
    assert_eq!(page.items.len(), 6);
    let library = store
        .with_library_context(
            &active,
            TransactionBehavior::Deferred,
            |transaction, profile| catalog::list_library(transaction, library_query(), profile),
        )
        .unwrap();
    assert_eq!(library.items.len(), 1);
    let tracking = library.items[0].my_tracking.as_ref().unwrap();
    assert_eq!(tracking.status, ConsumptionStatus::Finished);
    assert_eq!(tracking.rating_half_points, Some(15));
    assert_eq!(tracking.progress, None);
    let connection = &store.connection;
    for (sql, expected) in [
        ("PRAGMA user_version", 11),
        ("SELECT count(*) FROM profile", 2),
        ("SELECT count(*) FROM media", 6),
        ("SELECT count(*) FROM library_entry", 2),
        (
            "SELECT count(*) FROM library_entry WHERE volume IS NOT NULL",
            0,
        ),
        (
            "SELECT count(*) FROM library_entry WHERE personal_comment IS NOT NULL",
            0,
        ),
        (
            "SELECT count(*) FROM pragma_table_info('media') WHERE name IN ('series', 'saga')",
            0,
        ),
        ("SELECT count(*) FROM media_cover", 1),
        ("SELECT count(*) FROM personal_cover", 1),
        (
            "SELECT count(*) FROM field_attribution WHERE modified = 1",
            1,
        ),
        ("SELECT count(*) FROM saga", 0),
        ("SELECT count(*) FROM personal_collection", 0),
        ("SELECT count(*) FROM profile_sort_criterion", 0),
    ] {
        assert_eq!(
            connection
                .query_row(sql, [], |row| row.get::<_, i64>(0))
                .unwrap(),
            expected,
            "{sql}"
        );
    }
}

#[test]
fn rejects_film_with_volume_progress_before_restore() {
    let source = include_bytes!("fixtures/invalid-film-progress-v1.vault");
    let destination = TestDatabase::new();
    let archive = PreparedArchive::prepare(source.as_slice(), &destination.directory);
    assert!(matches!(
        archive,
        Err(ArchiveError::Dataset(
            crate::portability::DatasetError::Catalog(CatalogError::InvalidField("progress"))
        ))
    ));
}

#[test]
#[ignore = "requires VAULT_REGRESSION_DIR with the verified v0.5.0 fixtures"]
fn replay_frozen_database_and_portable_backup() {
    let dir = PathBuf::from(std::env::var_os("VAULT_REGRESSION_DIR").unwrap());
    let source = TestDatabase::new();
    let destination = TestDatabase::new();
    // Never open the reference itself, even for an integrity check.
    fs::write(&source.path, fs::read(dir.join("vault.sqlite3")).unwrap()).unwrap();
    let bytes = fs::read(dir.join("portable.vault")).unwrap();
    assert_eq!(&bytes[8..12], &2_u32.to_be_bytes());
    let archive = prepare(&bytes, &destination.directory);
    let covers = |connection: &Connection| {
        [
            "SELECT jpeg FROM media_cover",
            "SELECT jpeg FROM personal_cover",
        ]
        .map(|sql| {
            connection
                .query_row(sql, [], |row| row.get::<_, Vec<u8>>(0))
                .unwrap()
        })
    };
    let version = |conn: &Connection| {
        conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
            .unwrap()
    };
    let input = Connection::open(&source.path).unwrap();
    assert_eq!(version(&input), 11);
    let original = covers(&input);
    drop(input);
    assert_ne!(original[0], original[1]);
    let mut store = Store::open(&destination.path).unwrap();
    let current_version = version(&store.connection);
    let preview = preview_restore(&mut store, &archive).unwrap();
    assert_eq!(preview.confirmation, ConfirmationLevel::EmptyInstallation);
    restore(
        &mut store,
        RestoreRequest {
            archive: archive.clone(),
            preview,
            confirmed: preview.confirmation,
            backup_directory: destination.directory.clone(),
            exported_at: DATE.into(),
        },
    )
    .unwrap();
    drop(store);
    for (db, selected) in [(&source, Some("Beta")), (&destination, None)] {
        for _ in 0..2 {
            let mut store = Store::open(&db.path).unwrap();
            let state = store.get().unwrap();
            assert_eq!(state.profiles.len(), 2);
            assert_eq!(
                state.active.map(|active| state
                    .profiles
                    .iter()
                    .find(|p| p.id == active.profile_id)
                    .unwrap()
                    .name
                    .as_str()),
                selected
            );
            let conn = &mut store.connection;
            assert_eq!(version(conn), current_version);
            assert_eq!(
                conn.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
                    .unwrap(),
                "ok"
            );
            assert!(
                !conn
                    .prepare("PRAGMA foreign_key_check")
                    .unwrap()
                    .exists([])
                    .unwrap()
            );
            assert_eq!(covers(conn), original);
            let tx = conn.transaction().unwrap();
            assert_eq!(
                &PortableDataset::capture(&tx, DATE.into()).unwrap(),
                archive.dataset()
            );
            drop(tx);
            let mut round_trip = Vec::new();
            PortableSnapshot::capture(conn, &db.directory, DATE.into())
                .unwrap()
                .write(&mut round_trip)
                .unwrap();
            assert_eq!(
                prepare(&round_trip, &db.directory).dataset(),
                archive.dataset()
            );
        }
    }
}
