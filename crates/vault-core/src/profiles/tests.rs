use std::{fs, path::PathBuf, thread};

use rusqlite::Connection;
use uuid::Uuid;

use super::*;
use crate::catalog::{LibraryAddOutcome, MediaDetails, MediaType, ReleaseState, store as catalog};

struct TestDatabase {
    directory: PathBuf,
    path: PathBuf,
}

impl TestDatabase {
    fn new() -> Self {
        let directory = std::env::temp_dir().join(format!("vault-core-{}", Uuid::new_v4()));
        fs::create_dir(&directory).unwrap();
        let path = directory.join("vault.sqlite3");
        Self { directory, path }
    }

    fn start(&self) -> Result<Profiles, ProfileError> {
        Profiles::start(self.path.clone())
    }

    fn inspect(&self) -> Connection {
        Connection::open(&self.path).unwrap()
    }
}

impl Drop for TestDatabase {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.directory).unwrap();
    }
}

fn request(profiles: &Profiles, request: Request) -> Reply {
    profiles.submit(request)?.blocking_recv().unwrap()
}

fn create(profiles: &Profiles, name: &str, expected: Option<ProfileContext>) -> Reply {
    request(
        profiles,
        Request::Mutate {
            expected,
            mutation: Mutation::Create(name.into()),
        },
    )
}

fn select(
    profiles: &Profiles,
    profile: &ProfileContext,
    expected: Option<ProfileContext>,
) -> Reply {
    request(
        profiles,
        Request::Mutate {
            expected,
            mutation: Mutation::Select(profile.profile_id.clone()),
        },
    )
}

fn delete(
    profiles: &Profiles,
    profile: &ProfileContext,
    expected: Option<ProfileContext>,
    confirmed: bool,
) -> Reply {
    request(
        profiles,
        Request::Mutate {
            expected,
            mutation: Mutation::Delete {
                profile_id: profile.profile_id.clone(),
                confirmed,
            },
        },
    )
}

fn catalog_job<T>(
    profiles: &Profiles,
    job: impl FnOnce(CatalogReply<T>) -> Job,
) -> Result<T, CatalogError> {
    let (reply, result) = oneshot::channel();
    profiles.admit(job(reply))?;
    result.blocking_recv().unwrap()
}

fn work(title: &str, media_type: &str) -> MediaInput {
    MediaInput {
        title: title.into(),
        description: Some("Original".into()),
        release_date: None,
        end_date: None,
        release_state: ReleaseState::Complete,
        genres: vec!["SCI-FI".into()],
        details: match media_type {
            "BOOK" => MediaDetails::Book {
                author: None,
                edition: None,
                page_count: None,
            },
            "FILM" => MediaDetails::Film {
                director: None,
                duration: None,
                box_office: None,
                budget: None,
                saga: None,
            },
            "SERIES" => MediaDetails::Series {
                seasons_count: None,
                episodes_count: None,
                showrunner: None,
                network: None,
                episode_format: None,
            },
            "ANIME" => MediaDetails::Anime {
                studio: None,
                episodes_count: None,
                adapted_from: None,
            },
            "MANGA" => MediaDetails::Manga {
                mangaka: None,
                illustrator: None,
                chapters_count: None,
                volume_count: None,
                demographic: None,
            },
            "COMICS" => MediaDetails::Comics {
                scenarist: None,
                volume_count: None,
                illustrator: None,
                colorist: None,
                publisher: None,
            },
            _ => panic!("unexpected fixture type"),
        },
    }
}

fn library_query() -> LibraryQuery {
    LibraryQuery {
        title: None,
        media_type: None,
        page: 0,
        size: 10,
    }
}

#[test]
fn create_and_add_resolves_all_types_without_touching_shared_data() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let add = |input: MediaInput, context: &ProfileContext| {
        catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(Box::new(input), context.clone(), reply)
        })
        .unwrap()
    };
    let originals: Vec<_> = ["BOOK", "FILM", "SERIES", "ANIME", "MANGA", "COMICS"]
        .into_iter()
        .map(|kind| {
            let input = work(" Dune %_ ", kind);
            let result = add(input.clone(), &a);
            assert_eq!(result.outcome, LibraryAddOutcome::Created);
            assert!(result.media.in_my_library && result.media.referenced_by_library);
            assert_eq!(result.media.input, input);
            assert_eq!(
                add(input.clone(), &a).outcome,
                LibraryAddOutcome::AlreadyPresent
            );
            result.media
        })
        .collect();
    let b = create(&profiles, "B", Some(a)).unwrap().active.unwrap();
    let initial_page = catalog_job(&profiles, |reply| {
        Job::ListLibrary(library_query(), b.clone(), reply)
    })
    .unwrap();
    assert_eq!(initial_page.total, 0);
    for original in &originals {
        let mut changed = original.input.clone();
        changed.title = "dune %_".into();
        changed.description = None;
        changed.genres.clear();
        let result = add(changed, &b);
        assert_eq!(result.outcome, LibraryAddOutcome::Reused);
        assert_eq!(&result.media, original);
    }
    let dated = add(
        MediaInput {
            release_date: Some("1984-12-14".into()),
            ..work("Dune %_", "FILM")
        },
        &b,
    );
    assert_eq!(dated.outcome, LibraryAddOutcome::Created);
    assert_ne!(dated.media.id, originals[1].id);
    add(work("Dune extra", "FILM"), &b);
    let mut ids = Vec::new();
    for page in [0, 1, 2] {
        let query = LibraryQuery {
            title: Some("%_".into()),
            media_type: Some(MediaType::Film),
            page,
            size: 1,
        };
        let result =
            catalog_job(&profiles, |reply| Job::ListLibrary(query, b.clone(), reply)).unwrap();
        assert_eq!(result.total, 2);
        ids.extend(result.items.into_iter().map(|media| media.id));
    }
    let mut expected = vec![originals[1].id.clone(), dated.media.id];
    expected.sort();
    assert_eq!(ids, expected);
    profiles.shutdown().unwrap();
    let profiles = database.start().unwrap();
    let active = request(&profiles, Request::Get).unwrap().active.unwrap();
    assert_eq!(active.profile_id, b.profile_id);
    assert_eq!(
        catalog_job(&profiles, |reply| Job::ListLibrary(
            library_query(),
            active,
            reply
        ))
        .unwrap()
        .total,
        8,
    );
    profiles.shutdown().unwrap();
}

#[test]
fn library_context_and_catalog_protection_follow_profile_changes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let created = catalog_job(&profiles, |reply| {
        Job::SaveMedia(None, Box::new(work("Dune", "BOOK")), reply)
    })
    .unwrap();
    let add = |context: &ProfileContext| {
        catalog_job(&profiles, |reply| {
            Job::AddToLibrary(created.id.clone(), context.clone(), reply)
        })
    };
    let remove = |context: &ProfileContext| {
        catalog_job(&profiles, |reply| {
            Job::RemoveFromLibrary(created.id.clone(), context.clone(), reply)
        })
    };
    let get = || catalog_job(&profiles, |reply| Job::GetMedia(created.id.clone(), reply)).unwrap();
    let delete_media = || {
        catalog_job(&profiles, |reply| {
            Job::DeleteMedia(created.id.clone(), reply)
        })
    };
    assert_eq!(add(&a).unwrap().outcome, LibraryAddOutcome::Reused);
    assert_eq!(add(&a).unwrap().outcome, LibraryAddOutcome::AlreadyPresent);
    let a_only = catalog_job(&profiles, |reply| {
        Job::CreateAndAddToLibrary(Box::new(work("Kindred", "BOOK")), a.clone(), reply)
    })
    .unwrap()
    .media;
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(!get().in_my_library);
    assert!(get().referenced_by_library);
    assert_eq!(delete_media(), Err(CatalogError::MediaReferenced));
    assert_eq!(add(&a), Err(ProfileError::StaleContext.into()));
    assert_eq!(add(&b).unwrap().outcome, LibraryAddOutcome::Reused);
    let back_to_a = select(&profiles, &a, Some(b.clone()))
        .unwrap()
        .active
        .unwrap();
    assert_eq!(remove(&a), Err(ProfileError::StaleContext.into()));
    assert_eq!(
        catalog_job(&profiles, |reply| Job::ListLibrary(
            library_query(),
            a.clone(),
            reply
        )),
        Err(ProfileError::StaleContext.into()),
    );
    assert_eq!(
        catalog_job(&profiles, |reply| Job::CreateAndAddToLibrary(
            Box::new(work("Should not be created", "BOOK")),
            a.clone(),
            reply
        )),
        Err(ProfileError::StaleContext.into()),
    );
    remove(&back_to_a).unwrap();
    assert!(!get().in_my_library);
    assert!(get().referenced_by_library);
    assert_eq!(delete_media(), Err(CatalogError::MediaReferenced));
    let b_active = select(&profiles, &b, Some(back_to_a))
        .unwrap()
        .active
        .unwrap();
    assert!(get().in_my_library);
    let state = delete(&profiles, &b, Some(b_active), true).unwrap();
    let surviving_context = state.active.unwrap();
    assert_eq!(surviving_context.profile_id, a.profile_id);
    assert_eq!(
        catalog_job(&profiles, |reply| Job::ListLibrary(
            library_query(),
            surviving_context,
            reply
        ))
        .unwrap()
        .items,
        vec![a_only],
    );
    assert_eq!(get(), created);
    delete_media().unwrap();
    profiles.shutdown().unwrap();
}

#[test]
fn rejected_association_rolls_back_new_catalog_metadata() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let active = create(&profiles, "A", None).unwrap().active.unwrap();
    let connection = database.inspect();
    connection
        .execute_batch(
            "CREATE TRIGGER reject_association BEFORE INSERT ON library_entry
         BEGIN SELECT RAISE(ABORT, 'fixture association failure'); END;",
        )
        .unwrap();
    assert_eq!(
        catalog_job(&profiles, |reply| Job::CreateAndAddToLibrary(
            Box::new(work("Dune", "BOOK")),
            active,
            reply
        )),
        Err(ProfileError::Internal.into()),
    );
    for table in ["media", "media_genre", "library_entry"] {
        assert_eq!(
            connection
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| row
                    .get::<_, i64>(0))
                .unwrap(),
            0,
        );
    }
    profiles.shutdown().unwrap();
}

#[test]
fn concurrent_add_and_catalog_delete_have_consistent_outcomes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    create(&profiles, "A", None).unwrap();
    let mut writer = Store::open(&database.path).unwrap();
    let active = writer.get().unwrap().active.unwrap();
    let mut deleter = schema::open(&database.path).unwrap();
    for suffix in 0..8 {
        let media =
            catalog::save(&mut deleter, None, work(&format!("Dune {suffix}"), "BOOK")).unwrap();
        let barrier = std::sync::Barrier::new(2);
        let (add, delete) = thread::scope(|scope| {
            let add = scope.spawn(|| {
                barrier.wait();
                writer.with_library_context(
                    &active,
                    TransactionBehavior::Immediate,
                    |transaction, profile| catalog::add_to_library(transaction, profile, &media.id),
                )
            });
            barrier.wait();
            let delete = catalog::delete(&mut deleter, &media.id);
            (add.join().unwrap(), delete)
        });
        match (add, delete) {
            (Ok(added), Err(CatalogError::MediaReferenced)) => {
                assert!(added.media.in_my_library && added.media.referenced_by_library);
                assert_eq!(catalog::get(&mut deleter, &media.id), Ok(added.media));
            }
            (Err(CatalogError::MissingMedia), Ok(())) => {
                assert_eq!(
                    catalog::get(&mut deleter, &media.id),
                    Err(CatalogError::MissingMedia)
                );
            }
            outcome => panic!("unexpected race result: {outcome:?}"),
        }
    }
    profiles.shutdown().unwrap();
}

#[test]
fn persists_profiles_and_last_selection_in_a_real_file() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    assert_eq!(
        request(&profiles, Request::Get).unwrap(),
        ProfileState {
            profiles: vec![],
            active: None
        }
    );
    for invalid in ["", " \t \u{2003}", "name\0"] {
        assert_eq!(
            create(&profiles, invalid, None),
            Err(ProfileError::InvalidName)
        );
    }
    let first = create(&profiles, "Shared name", None)
        .unwrap()
        .active
        .unwrap();
    let both = create(&profiles, "Shared name", Some(first.clone())).unwrap();
    assert_ne!(both.active.as_ref().unwrap().profile_id, first.profile_id);
    assert_eq!(both.profiles.len(), 2);
    assert!(
        both.profiles
            .iter()
            .all(|profile| profile.name == "Shared name"
                && profile.created_at.ends_with('Z')
                && Uuid::parse_str(&profile.id).unwrap().get_version_num() == 4)
    );
    let selected = select(&profiles, &first, both.active).unwrap();
    profiles.shutdown().unwrap();

    let reopened = database.start().unwrap();
    let state = request(&reopened, Request::Get).unwrap();
    assert_eq!(state.profiles, selected.profiles);
    assert_eq!(state.active.unwrap().profile_id, first.profile_id);
    reopened.shutdown().unwrap();
}

#[test]
fn enforces_context_even_after_switching_away_and_back() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    assert_eq!(
        select(&profiles, &a, Some(a.clone())).unwrap().active,
        Some(a.clone())
    );
    assert_eq!(
        create(&profiles, "Unexpected", None),
        Err(ProfileError::StaleContext)
    );
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    let current = select(&profiles, &a, Some(b.clone())).unwrap();
    assert_eq!(current.active.as_ref().unwrap().profile_id, a.profile_id);
    assert_ne!(current.active.as_ref().unwrap().generation, a.generation);
    assert_eq!(
        delete(&profiles, &b, Some(a.clone()), true),
        Err(ProfileError::StaleContext)
    );
    assert_eq!(
        create(&profiles, "Unexpected", Some(a)),
        Err(ProfileError::StaleContext)
    );
    assert_eq!(request(&profiles, Request::Get), Ok(current));
    profiles.shutdown().unwrap();
}

#[test]
fn starts_with_choice_or_recovers_the_only_profile_without_a_selection() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    profiles.shutdown().unwrap();
    let connection = database.inspect();
    connection
        .execute("DELETE FROM active_profile", [])
        .unwrap();
    let profiles = database.start().unwrap();
    assert_eq!(request(&profiles, Request::Get).unwrap().active, None);
    assert_eq!(
        select(&profiles, &a, None)
            .unwrap()
            .active
            .unwrap()
            .profile_id,
        a.profile_id
    );
    profiles.shutdown().unwrap();
    connection
        .execute("DELETE FROM active_profile", [])
        .unwrap();
    connection
        .execute("DELETE FROM profile WHERE name = 'B'", [])
        .unwrap();
    drop(connection);
    let profiles = database.start().unwrap();
    let state = request(&profiles, Request::Get).unwrap();
    assert_eq!(state.active.unwrap().profile_id, a.profile_id);
    assert!(
        state
            .profiles
            .iter()
            .all(|profile| profile.id != b.profile_id)
    );
    profiles.shutdown().unwrap();
}

#[test]
fn deletion_requires_confirmation_preserves_inactive_context_and_selects_oldest() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    let c = create(&profiles, "C", Some(b.clone()))
        .unwrap()
        .active
        .unwrap();
    let d = create(&profiles, "D", Some(c.clone()))
        .unwrap()
        .active
        .unwrap();
    // Equal timestamps for A and B make the UUID tie-break observable.
    database
        .inspect()
        .execute(
            "UPDATE profile SET created_at = CASE WHEN name IN ('A', 'B')
             THEN '2026-01-01T00:00:00.000Z' ELSE '2026-01-02T00:00:00.000Z' END",
            [],
        )
        .unwrap();
    assert_eq!(
        delete(&profiles, &d, Some(d.clone()), false),
        Err(ProfileError::ConfirmationRequired)
    );
    assert_eq!(
        delete(&profiles, &c, Some(d.clone()), true).unwrap().active,
        Some(d.clone())
    );
    let surviving = delete(&profiles, &d, Some(d.clone()), true).unwrap();
    let active = surviving.active.unwrap();
    assert_eq!(
        active.profile_id,
        a.profile_id.clone().min(b.profile_id.clone())
    );
    let inactive = if active.profile_id == a.profile_id {
        b
    } else {
        a
    };
    assert_eq!(
        delete(&profiles, &inactive, Some(active.clone()), true)
            .unwrap()
            .active,
        Some(active.clone())
    );
    assert_eq!(
        delete(&profiles, &active, Some(active.clone()), true),
        Err(ProfileError::LastProfile)
    );
    assert_eq!(
        request(&profiles, Request::Get).unwrap().active,
        Some(active)
    );
    profiles.shutdown().unwrap();
}

#[test]
fn a_failed_delete_rolls_back_selection_and_generation() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let b = create(&profiles, "B", Some(a)).unwrap().active.unwrap();
    let media = catalog_job(&profiles, |reply| {
        Job::CreateAndAddToLibrary(Box::new(work("Dune", "BOOK")), b.clone(), reply)
    })
    .unwrap()
    .media;
    let before = request(&profiles, Request::Get).unwrap();
    // Inject an error after the transaction has already changed the active selection.
    let connection = database.inspect();
    connection
        .execute_batch(
            "CREATE TRIGGER reject_delete AFTER DELETE ON profile
         BEGIN SELECT RAISE(ABORT, 'fixture'); END;",
        )
        .unwrap();
    assert_eq!(
        delete(&profiles, &b, Some(b.clone()), true),
        Err(ProfileError::Internal)
    );
    assert_eq!(request(&profiles, Request::Get), Ok(before));
    assert_eq!(
        catalog_job(&profiles, |reply| Job::GetMedia(media.id.clone(), reply)),
        Ok(media),
    );
    connection
        .execute_batch("DROP TRIGGER reject_delete")
        .unwrap();
    assert!(delete(&profiles, &b, Some(b.clone()), true).is_ok());
    profiles.shutdown().unwrap();
}

#[test]
fn enforces_strict_types_uuid_shape_and_singleton_foreign_key() {
    let database = TestDatabase::new();
    database.start().unwrap().shutdown().unwrap();
    let connection = database.inspect();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    for invalid in [
        "INSERT INTO profile (id, name) VALUES ('not a blob', 'A')",
        "INSERT INTO profile (id, name) VALUES (x'00', 'A')",
        "INSERT INTO profile (id, name) VALUES (zeroblob(16), 'A')",
        "INSERT INTO profile (id, name) VALUES (x'00000000000040008000000000000000', ' ')",
        "INSERT INTO active_profile VALUES (1, x'00000000000040008000000000000000')",
    ] {
        assert!(connection.execute_batch(invalid).is_err());
    }
    connection
        .execute_batch(
            "INSERT INTO profile (id, name) VALUES (x'00000000000040008000000000000000', 'A');
         INSERT INTO active_profile VALUES (1, x'00000000000040008000000000000000');",
        )
        .unwrap();
    for invalid in [
        "INSERT INTO active_profile VALUES (2, x'00000000000040008000000000000000')",
        "INSERT INTO active_profile VALUES (1, x'00000000000040008000000000000000')",
        "DELETE FROM profile",
    ] {
        assert!(connection.execute_batch(invalid).is_err());
    }
}

#[test]
fn refuses_version_schema_and_empty_file_mismatches_without_reset() {
    let database = TestDatabase::new();
    fs::write(&database.path, []).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::metadata(&database.path).unwrap().len(), 0);

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    create(&profiles, "Preserved", None).unwrap();
    profiles.shutdown().unwrap();
    let connection = database.inspect();
    connection
        .execute_batch("DROP TABLE library_entry; PRAGMA user_version = 2;")
        .unwrap();
    let v2_before = fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::read(&database.path).unwrap(), v2_before);
    connection.pragma_update(None, "user_version", 3).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(
        connection
            .query_row("SELECT name FROM profile", [], |row| row
                .get::<_, String>(0))
            .unwrap(),
        "Preserved"
    );
}

#[test]
fn refuses_corrupt_files_and_foreign_key_violations_without_reset() {
    let database = TestDatabase::new();
    let broken = b"a corrupt external file with unrelated contents";
    fs::write(&database.path, broken).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Corrupt)));
    assert_eq!(fs::read(&database.path).unwrap(), broken);

    let database = TestDatabase::new();
    database.start().unwrap().shutdown().unwrap();
    let connection = database.inspect();
    connection
        .pragma_update(None, "foreign_keys", false)
        .unwrap();
    connection
        .execute_batch(
            "INSERT INTO active_profile VALUES (1, x'00000000000040008000000000000000');",
        )
        .unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Corrupt)));
    let count: i64 = connection
        .query_row("SELECT count(*) FROM active_profile", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 1);
}

#[test]
fn refuses_integrity_check_failures_in_a_compatible_schema() {
    let database = TestDatabase::new();
    database.start().unwrap().shutdown().unwrap();
    let connection = database.inspect();
    connection
        .execute_batch(
            "PRAGMA ignore_check_constraints = ON;
             INSERT INTO profile (id, name) VALUES (zeroblob(16), 'Invalid');",
        )
        .unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Corrupt)));
    let count: i64 = connection
        .query_row("SELECT count(*) FROM profile", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 1);
}

#[test]
fn maps_external_write_lock_to_busy_and_recovers() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let connection = database.inspect();
    connection.execute_batch("BEGIN IMMEDIATE").unwrap();
    let started = std::time::Instant::now();
    assert_eq!(create(&profiles, "Blocked", None), Err(ProfileError::Busy));
    assert!(started.elapsed() >= std::time::Duration::from_secs(4));
    connection.execute_batch("ROLLBACK").unwrap();
    let state = create(&profiles, "Accepted", None).unwrap();
    assert_eq!(state.profiles[0].name, "Accepted");
    profiles.shutdown().unwrap();
}

#[test]
fn rejects_saturation_and_drains_accepted_mutations_on_shutdown() {
    let database = TestDatabase::new();
    let profiles = Profiles::start(database.path.clone()).unwrap();
    let (entered, paused) = mpsc::channel();
    let (resume, waiter) = mpsc::channel();
    let pause = profiles
        .submit(Request::Pause {
            entered,
            resume: waiter,
        })
        .unwrap();
    paused
        .recv_timeout(std::time::Duration::from_secs(2))
        .unwrap();
    let creation = profiles
        .submit(Request::Mutate {
            expected: None,
            mutation: Mutation::Create("Accepted".into()),
        })
        .unwrap();
    let queued: Vec<_> = (1..QUEUE_CAPACITY)
        .map(|_| profiles.submit(Request::Get).unwrap())
        .collect();
    thread::scope(|scope| {
        assert!(matches!(
            scope
                .spawn(|| profiles.submit(Request::Get))
                .join()
                .unwrap(),
            Err(ProfileError::Busy)
        ));
        let shutdown = scope.spawn(|| profiles.shutdown());
        // Once admission is closed, no new requests can slip in as queued work drains.
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        let closed = loop {
            if matches!(
                profiles.submit(Request::Get),
                Err(ProfileError::Unavailable)
            ) {
                break true;
            }
            if std::time::Instant::now() >= deadline {
                break false;
            }
            thread::yield_now();
        };
        resume.send(()).unwrap();
        shutdown.join().unwrap().unwrap();
        assert!(closed);
    });
    pause.blocking_recv().unwrap().unwrap();
    let created = creation.blocking_recv().unwrap().unwrap();
    for reply in queued {
        assert_eq!(reply.blocking_recv().unwrap(), Ok(created.clone()));
    }
    assert!(matches!(
        profiles.submit(Request::Get),
        Err(ProfileError::Unavailable)
    ));
    let reopened = database.start().unwrap();
    assert_eq!(
        request(&reopened, Request::Get).unwrap().profiles,
        created.profiles
    );
    reopened.shutdown().unwrap();
}

#[test]
fn resolves_competing_catalog_creates_on_the_profile_connection() {
    use crate::catalog::{MediaDetails, ReleaseState};

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let input = |title: &str| MediaInput {
        title: title.into(),
        description: None,
        release_date: None,
        end_date: None,
        release_state: ReleaseState::Complete,
        genres: vec![],
        details: MediaDetails::Book {
            author: None,
            edition: None,
            page_count: None,
        },
    };
    let submit_catalog = |title| {
        let (reply, result) = oneshot::channel();
        profiles
            .admit(Job::SaveMedia(None, Box::new(input(title)), reply))
            .unwrap();
        result
    };
    let first = submit_catalog("  The Book ");
    let profile = profiles
        .submit(Request::Mutate {
            expected: None,
            mutation: Mutation::Create("Owner".into()),
        })
        .unwrap();
    let second = submit_catalog("the book");
    assert!(first.blocking_recv().unwrap().is_ok());
    assert_eq!(
        profile.blocking_recv().unwrap().unwrap().profiles[0].name,
        "Owner"
    );
    assert_eq!(
        second.blocking_recv().unwrap(),
        Err(CatalogError::DuplicateMedia)
    );
    profiles.shutdown().unwrap();
}

#[test]
fn version_one_database_is_preserved_byte_for_byte() {
    let database = TestDatabase::new();
    let connection = database.inspect();
    connection
        .execute_batch(
            "PRAGMA user_version=1; CREATE TABLE profile (id BLOB PRIMARY KEY, name TEXT);
        INSERT INTO profile VALUES (zeroblob(16), 'Existing profile');",
        )
        .unwrap();
    drop(connection);
    let before = fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::read(&database.path).unwrap(), before);
}
