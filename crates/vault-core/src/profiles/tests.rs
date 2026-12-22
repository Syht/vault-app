use std::{fs, path::PathBuf, thread};

use rusqlite::Connection;
use uuid::Uuid;

use super::*;
use crate::catalog::{
    ComicsFormat, ConsumptionStatus, LibraryAddOutcome, MangaFormat, MediaDetails, MediaType,
    PartialDate, ReleaseState, TrackingProgress, store as catalog,
};

mod cover_tests;
mod csv_import_tests;
mod external_tests;
mod foundation_tests;
mod identity_tests;
mod portability_tests;

struct TestDatabase {
    directory: PathBuf,
    path: PathBuf,
}

struct TestProfiles(Profiles);

impl std::ops::Deref for TestProfiles {
    type Target = Profiles;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl Drop for TestProfiles {
    fn drop(&mut self) {
        if let Err(error) = self.0.shutdown() {
            assert!(
                thread::panicking(),
                "SQLite test shutdown failed: {error:?}"
            );
        }
    }
}

impl TestDatabase {
    fn new() -> Self {
        let directory = std::env::temp_dir().join(format!("vault-core-{}", Uuid::new_v4()));
        fs::create_dir(&directory).unwrap();
        let path = directory.join("vault.sqlite3");
        Self { directory, path }
    }

    fn start(&self) -> Result<TestProfiles, ProfileError> {
        Profiles::start(self.path.clone()).map(TestProfiles)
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

#[tokio::test]
async fn csv_catalog_capture_uses_filters_without_ui_pagination() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    profiles
        .create_media(work("CSV first", "FILM"))
        .await
        .unwrap();
    profiles
        .create_media(work("CSV second", "FILM"))
        .await
        .unwrap();
    profiles
        .create_media(work("Unrelated book", "BOOK"))
        .await
        .unwrap();
    let query = serde_json::from_value(serde_json::json!({
        "title": "CSV",
        "media_type": "FILM",
        "page": 99,
        "size": 1,
    }))
    .unwrap();
    let works = profiles.capture_csv_catalog(query).await.unwrap().works;
    assert_eq!(works.len(), 2);
    let exported = crate::csv_transfer::encode(&works).unwrap();
    let parsed = crate::csv_transfer::parse(&exported.bytes, None).unwrap();
    assert_eq!(
        parsed
            .into_iter()
            .map(|row| row.work.unwrap())
            .collect::<Vec<_>>(),
        works
    );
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
        original_title: None,
        description: Some("Original".into()),
        release_date: None,
        end_date: None,
        release_state: Some(ReleaseState::Complete),
        genres: vec!["SCI-FI".into()],
        details: match media_type {
            "BOOK" => MediaDetails::Book {
                authors: Vec::new(),
                edition: None,
                page_count: None,
            },
            "FILM" => MediaDetails::Film {
                directors: Vec::new(),
                duration: None,
            },
            "SERIES" => MediaDetails::Series {
                seasons_count: None,
                episodes_count: None,
                creators: Vec::new(),

                episode_duration: None,
            },
            "ANIME" => MediaDetails::Anime {
                studios: Vec::new(),
                seasons_count: None,
                episode_duration: None,
                episodes_count: None,
                source_material: None,
            },
            "MANGA" => MediaDetails::Manga {
                format: MangaFormat::Series,
                authors: Vec::new(),
                illustrators: Vec::new(),
                chapters_count: None,
                volume_count: None,
                demographic: None,
            },
            "COMICS" => MediaDetails::Comics {
                format: ComicsFormat::Series,
                writers: Vec::new(),
                volume_count: None,
                illustrators: Vec::new(),
                colorists: Vec::new(),
                publisher: None,
            },
            _ => panic!("unexpected fixture type"),
        },
    }
}

fn library_query() -> LibraryQuery {
    LibraryQuery {
        collection_id: None,
        exclude_collection_id: None,
        genre: None,
        saga_id: None,
        title: None,
        media_type: None,
        status: None,
        page: 0,
        size: 10,
    }
}

fn create_entry(profiles: &Profiles, context: &ProfileContext, input: MediaInput) -> Media {
    catalog_job(profiles, |reply| {
        Job::CreateAndAddToLibrary(
            Box::new(input),
            context.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap()
    .media
}

fn track(
    profiles: &Profiles,
    context: &ProfileContext,
    entry: &Media,
    change: TrackingChange,
) -> Result<Media, CatalogError> {
    catalog_job(profiles, |reply| {
        Job::UpdateLibraryTracking(
            entry.my_tracking.as_ref().unwrap().entry_id.clone(),
            context.clone(),
            change,
            reply,
        )
    })
}

#[test]
fn tracking_uses_type_specific_positions_and_keeps_fields_independent() {
    use ConsumptionStatus::{Dropped, Finished, InProgress, ToConsume};
    use TrackingProgress::{Chapter, Episode, Volume};

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let context = create(&profiles, "Owner", None).unwrap().active.unwrap();
    for (kind, position, invalid) in [
        ("BOOK", None, Chapter { chapter: 1 }),
        ("COMICS", Some(Volume { volume: 2 }), Volume { volume: 0 }),
        (
            "MANGA",
            Some(Chapter { chapter: 10 }),
            Chapter { chapter: -1 },
        ),
        (
            "ANIME",
            Some(Episode {
                season: 2,
                episode: 17,
            }),
            Episode {
                season: 0,
                episode: 17,
            },
        ),
        (
            "SERIES",
            Some(Episode {
                season: 1,
                episode: 3,
            }),
            Episode {
                season: 1,
                episode: 0,
            },
        ),
        ("FILM", None, Volume { volume: 1 }),
    ] {
        let mut input = work(kind, kind);
        if let MediaDetails::Book { page_count, .. } = &mut input.details {
            *page_count = Some(3);
        }
        let entry = create_entry(&profiles, &context, input);
        let initial = entry.my_tracking.as_ref().unwrap();
        assert_eq!(initial.status, ToConsume);
        assert!(initial.progress.is_none() && initial.rating_half_points.is_none());
        assert_eq!(entry.average_rating_hundredths, None);

        assert_eq!(
            track(
                &profiles,
                &context,
                &entry,
                TrackingChange::Rating {
                    rating_half_points: Some(21)
                }
            ),
            Err(CatalogError::InvalidField("rating_half_points"))
        );
        let rated = track(
            &profiles,
            &context,
            &entry,
            TrackingChange::Rating {
                rating_half_points: Some(17),
            },
        )
        .unwrap();
        assert_eq!(rated.average_rating_hundredths, Some(850));
        let actual = track(
            &profiles,
            &context,
            &entry,
            TrackingChange::Progress { progress: position },
        );
        let positioned = if position.is_some() {
            actual.unwrap()
        } else {
            assert_eq!(actual, Err(CatalogError::InvalidField("progress")));
            rated
        };
        let personal = positioned.my_tracking.unwrap();
        assert_eq!(personal.progress, position);
        assert_eq!(personal.rating_half_points, Some(17));
        assert_eq!(
            track(
                &profiles,
                &context,
                &entry,
                TrackingChange::Progress {
                    progress: Some(invalid)
                }
            ),
            Err(CatalogError::InvalidField("progress"))
        );
        for status in [Finished, Dropped, InProgress, ToConsume, Finished] {
            let updated = track(
                &profiles,
                &context,
                &entry,
                TrackingChange::Status { status },
            )
            .unwrap();
            let personal = updated.my_tracking.unwrap();
            assert_eq!(personal.status, status);
            assert_eq!(personal.progress, position);
            assert_eq!(personal.rating_half_points, Some(17));
        }
        let repeated = catalog_job(&profiles, |reply| {
            Job::AddToLibrary(entry.id.clone(), context.clone(), reply)
        })
        .unwrap();
        assert_eq!(repeated.outcome, LibraryAddOutcome::AlreadyPresent);
        assert_eq!(
            repeated.media.my_tracking.as_ref().unwrap().entry_id,
            initial.entry_id
        );
        assert_eq!(
            repeated.media.my_tracking.as_ref().unwrap().progress,
            position
        );

        let cleared = track(
            &profiles,
            &context,
            &entry,
            TrackingChange::Progress { progress: None },
        );
        let personal = if position.is_some() {
            cleared.unwrap().my_tracking.unwrap()
        } else {
            assert_eq!(cleared, Err(CatalogError::InvalidField("progress")));
            repeated.media.my_tracking.unwrap()
        };
        assert_eq!(personal.progress, None);
        assert_eq!(personal.status, Finished);
        assert_eq!(personal.rating_half_points, Some(17));
    }
    profiles.shutdown().unwrap();
}

#[test]
fn aggregate_is_shared_but_tracking_is_bound_to_profile_and_entry_lifetime() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let entry = create_entry(&profiles, &a, work("Dune", "BOOK"));
    let get = || catalog_job(&profiles, |reply| Job::GetMedia(entry.id.clone(), reply)).unwrap();
    let add = |context: &ProfileContext| {
        catalog_job(&profiles, |reply| {
            Job::AddToLibrary(entry.id.clone(), context.clone(), reply)
        })
        .unwrap()
        .media
    };
    let rate = |context: &ProfileContext, media: &Media, rating_half_points| {
        track(
            &profiles,
            context,
            media,
            TrackingChange::Rating { rating_half_points },
        )
    };

    rate(&a, &entry, Some(10)).unwrap();
    let mut previous = a.clone();
    for (name, rating) in [("B", 10), ("C", 10), ("D", 11)] {
        let context = create(&profiles, name, Some(previous))
            .unwrap()
            .active
            .unwrap();
        let own = add(&context);
        assert_eq!(own.my_tracking.as_ref().unwrap().rating_half_points, None);
        rate(&context, &own, Some(rating)).unwrap();
        previous = context;
    }
    let d = previous;
    assert_eq!(get().average_rating_hundredths, Some(513));
    let e = create(&profiles, "E", Some(d.clone()))
        .unwrap()
        .active
        .unwrap();
    let own = add(&e);
    assert_eq!(own.average_rating_hundredths, Some(513));
    assert_eq!(
        rate(&e, &entry, Some(20)),
        Err(CatalogError::MissingLibraryEntry)
    );
    let a_again = select(&profiles, &a, Some(e.clone()))
        .unwrap()
        .active
        .unwrap();
    assert_eq!(
        rate(&a, &entry, Some(20)),
        Err(CatalogError::Storage(ProfileError::StaleContext))
    );
    assert_eq!(get().my_tracking.unwrap().rating_half_points, Some(10));

    assert_eq!(
        rate(&a_again, &entry, None)
            .unwrap()
            .average_rating_hundredths,
        Some(517)
    );
    rate(&a_again, &entry, Some(10)).unwrap();
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(entry.id.clone(), a_again.clone(), reply)
    })
    .unwrap();
    assert_eq!(get().average_rating_hundredths, Some(517));
    let fresh = add(&a_again);
    assert_ne!(fresh.my_tracking, entry.my_tracking);
    assert_eq!(fresh.my_tracking.unwrap().rating_half_points, None);
    assert_eq!(
        rate(&a_again, &entry, Some(20)),
        Err(CatalogError::MissingLibraryEntry)
    );
    delete(&profiles, &d, Some(a_again), true).unwrap();
    assert_eq!(get().average_rating_hundredths, Some(500));

    profiles.shutdown().unwrap();
    let reopened = database.start().unwrap();
    let current = catalog_job(&reopened, |reply| Job::GetMedia(entry.id, reply)).unwrap();
    assert_eq!(current.average_rating_hundredths, Some(500));
    assert_eq!(current.my_tracking.unwrap().rating_half_points, None);
    reopened.shutdown().unwrap();
}

#[test]
fn queued_updates_keep_distinct_fields_and_status_filtered_pages_project_related_data() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let context = create(&profiles, "A", None).unwrap().active.unwrap();
    let entry = create_entry(&profiles, &context, work("Beta %_ title", "MANGA"));
    let second = create_entry(
        &profiles,
        &context,
        MediaInput {
            genres: vec!["SCI-FI".into(), "ACTION".into()],
            ..work("Alpha %_ title", "MANGA")
        },
    );
    create_entry(&profiles, &context, work("Gamma %_ title", "MANGA"));
    let status_change = TrackingChange::Status {
        status: ConsumptionStatus::InProgress,
    };
    track(&profiles, &context, &second, status_change.clone()).unwrap();

    let (entered, entered_rx) = mpsc::channel();
    let (resume, resume_rx) = mpsc::channel();
    let paused = profiles
        .submit(Request::Pause {
            entered,
            resume: resume_rx,
        })
        .unwrap();
    entered_rx.recv().unwrap();
    let mut pending = Vec::new();
    for change in [
        status_change,
        TrackingChange::Progress {
            progress: Some(TrackingProgress::Chapter { chapter: 245 }),
        },
        TrackingChange::Rating {
            rating_half_points: Some(19),
        },
    ] {
        let (reply, result) = oneshot::channel();
        profiles
            .admit(Job::UpdateLibraryTracking(
                entry.my_tracking.as_ref().unwrap().entry_id.clone(),
                context.clone(),
                change,
                reply,
            ))
            .unwrap();
        pending.push(result);
    }
    resume.send(()).unwrap();
    paused.blocking_recv().unwrap().unwrap();
    for result in pending {
        result.blocking_recv().unwrap().unwrap();
    }
    let page = |page, size| {
        catalog_job(&profiles, |reply| {
            Job::ListLibrary(
                LibraryQuery {
                    collection_id: None,
                    exclude_collection_id: None,
                    genre: None,
                    saga_id: None,
                    title: Some("%_".into()),
                    media_type: Some(MediaType::Manga),
                    status: Some(ConsumptionStatus::InProgress),
                    page,
                    size,
                },
                context.clone(),
                reply,
            )
        })
        .unwrap()
    };
    let library = page(0, 10);
    assert_eq!(library.total, 2);
    assert_eq!(library.items[0].id, second.id);
    assert_eq!(library.items[0].input.genres, ["ACTION", "SCI-FI"]);
    assert_eq!(library.items[0].average_rating_hundredths, None);
    assert_eq!(library.items[1].id, entry.id);
    assert_eq!(library.items[1].input.genres, ["SCI-FI"]);
    assert_eq!(library.items[1].average_rating_hundredths, Some(950));
    let tracking = library.items[1].my_tracking.as_ref().unwrap();
    assert_eq!(tracking.status, ConsumptionStatus::InProgress);
    assert_eq!(
        tracking.progress,
        Some(TrackingProgress::Chapter { chapter: 245 })
    );
    assert_eq!(tracking.rating_half_points, Some(19));
    assert_eq!(page(1, 1).items, library.items[1..]);
    assert!(page(2, 1).items.is_empty());
    let filtered = catalog_job(&profiles, |reply| {
        Job::ListLibrary(
            LibraryQuery {
                genre: Some("ACTION".into()),
                saga_id: None,
                size: 1,
                ..library_query()
            },
            context.clone(),
            reply,
        )
    })
    .unwrap();
    assert_eq!(filtered.total, 1);
    assert_eq!(filtered.items[0].id, second.id);
    profiles.shutdown().unwrap();
}

#[test]
fn create_and_add_resolves_all_types_without_touching_shared_data() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let add = |input: MediaInput, context: &ProfileContext| {
        catalog_job(&profiles, |reply| {
            Job::CreateAndAddToLibrary(
                Box::new(input),
                context.clone(),
                None,
                WorkSagaChanges::default(),
                reply,
            )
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
                catalog_job(&profiles, |reply| Job::AddToLibrary(
                    result.media.id.clone(),
                    a.clone(),
                    reply
                ))
                .unwrap()
                .outcome,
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
        let result = catalog_job(&profiles, |reply| {
            Job::AddToLibrary(original.id.clone(), b.clone(), reply)
        })
        .unwrap();
        assert_eq!(result.outcome, LibraryAddOutcome::Reused);
        assert_ne!(result.media.my_tracking, original.my_tracking);
        assert_eq!(
            result.media,
            Media {
                my_tracking: result.media.my_tracking.clone(),
                ..original.clone()
            }
        );
    }
    let input = MediaInput {
        release_date: PartialDate::from_iso("1984-12-14"),
        ..work("Dune %_", "FILM")
    };
    let review = catalog_job(&profiles, |reply| {
        Job::ReviewIdentity(
            IdentityAction::CreateLibrary,
            Box::new(input.clone()),
            Some(b.clone()),
            reply,
        )
    })
    .unwrap();
    let dated = catalog_job(&profiles, |reply| {
        Job::ConfirmIdentity(
            IdentityAction::CreateLibrary,
            Box::new(input),
            Some(b.clone()),
            review.token,
            IdentityDecision::SaveDistinct,
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    assert_ne!(dated.id, originals[1].id);
    add(work("Dune extra", "FILM"), &b);
    let mut ids = Vec::new();
    for page in [0, 1, 2] {
        let query = LibraryQuery {
            collection_id: None,
            exclude_collection_id: None,
            genre: None,
            saga_id: None,
            title: Some("%_".into()),
            media_type: Some(MediaType::Film),
            status: None,
            page,
            size: 1,
        };
        let result =
            catalog_job(&profiles, |reply| Job::ListLibrary(query, b.clone(), reply)).unwrap();
        assert_eq!(result.total, 2);
        ids.extend(result.items.into_iter().map(|media| media.id));
    }
    let mut expected = vec![originals[1].id.clone(), dated.id];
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
        Job::SaveMedia(
            None,
            Box::new(work("Dune", "BOOK")),
            CoverChange::Keep,
            None,
            WorkSagaChanges::default(),
            reply,
        )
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
        Job::CreateAndAddToLibrary(
            Box::new(work("Kindred", "BOOK")),
            a.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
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
            None,
            WorkSagaChanges::default(),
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
            None,
            WorkSagaChanges::default(),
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
        Job::CreateAndAddToLibrary(
            Box::new(work("Dune", "BOOK")),
            b.clone(),
            None,
            WorkSagaChanges::default(),
            reply,
        )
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
    connection.pragma_update(None, "user_version", 10).unwrap();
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
fn v3_library_entries_are_refused_without_modifying_the_file() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let context = create(&profiles, "Preserved", None)
        .unwrap()
        .active
        .unwrap();
    create_entry(&profiles, &context, work("Preserved work", "BOOK"));
    profiles.shutdown().unwrap();
    let connection = database.inspect();
    connection
        .execute_batch(
            "ALTER TABLE library_entry RENAME TO v4_entry;
             CREATE TABLE library_entry (
                 id BLOB NOT NULL PRIMARY KEY CHECK (
                     length(id) = 16
                     AND substr(hex(id), 13, 1) = '4'
                     AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
                 ),
                 profile_id BLOB NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
                 media_id BLOB NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
                 UNIQUE (profile_id, media_id)
             ) STRICT;
             INSERT INTO library_entry (id, profile_id, media_id)
                 SELECT id, profile_id, media_id FROM v4_entry;
             DROP TABLE v4_entry;
             CREATE INDEX library_entry_by_media ON library_entry (media_id);
             PRAGMA user_version=3;",
        )
        .unwrap();
    drop(connection);
    let before = fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::read(&database.path).unwrap(), before);
}

#[test]
fn v4_library_and_catalog_are_preserved_byte_for_byte() {
    let database = TestDatabase::new();
    let connection = database.inspect();
    let v4_schema = include_str!("schema.sql")
        .split_once("\nCREATE TABLE media_cover")
        .unwrap()
        .0
        .replace(
            "duration INTEGER CHECK (duration BETWEEN 1 AND 2147483647)",
            "duration INTEGER CHECK (duration BETWEEN -2147483648 AND 2147483647)",
        );
    connection.execute_batch(&v4_schema).unwrap();
    connection
        .execute_batch(
            "ALTER TABLE media ADD COLUMN budget INTEGER;
             PRAGMA foreign_keys = ON;
             PRAGMA user_version = 4;
             INSERT INTO profile (id, name)
                 VALUES (x'00000000000040008000000000000001', 'Preserved profile');
             INSERT INTO media (id, title, normalized_title, media_type, release_state, duration, budget)
                 VALUES (x'00000000000040008000000000000002', 'Preserved work', 'preserved work', 'FILM', 'COMPLETE', -10, -100);
             INSERT INTO library_entry (id, profile_id, media_id, status, rating_half_points)
                 VALUES (x'00000000000040008000000000000003', x'00000000000040008000000000000001',
                         x'00000000000040008000000000000002', 'FINISHED', 15);",
        )
        .unwrap();
    drop(connection);
    let before = fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::read(&database.path).unwrap(), before);
}

#[test]
fn sqlite_enforces_tracking_status_rating_and_position_constraints() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let context = create(&profiles, "Owner", None).unwrap().active.unwrap();
    create_entry(&profiles, &context, work("Work", "BOOK"));
    profiles.shutdown().unwrap();
    let connection = database.inspect();
    for sql in [
        "UPDATE library_entry SET status = 'UNKNOWN'",
        "UPDATE library_entry SET rating_half_points = 1",
        "UPDATE library_entry SET rating_half_points = 21",
        "UPDATE library_entry SET rating_half_points = 5.5",
        "UPDATE library_entry SET page = 0",
        "UPDATE library_entry SET page = 2147483648",
        "UPDATE library_entry SET season = 1",
        "UPDATE library_entry SET episode = 1",
        "UPDATE library_entry SET volume = 1, page = 1",
    ] {
        assert!(connection.execute_batch(sql).is_err(), "{sql}");
    }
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
        original_title: None,
        description: None,
        release_date: None,
        end_date: None,
        release_state: Some(ReleaseState::Complete),
        genres: vec![],
        details: MediaDetails::Book {
            authors: Vec::new(),
            edition: None,
            page_count: None,
        },
    };
    let submit_catalog = |title| {
        let (reply, result) = oneshot::channel();
        profiles
            .admit(Job::SaveMedia(
                None,
                Box::new(input(title)),
                CoverChange::Keep,
                None,
                WorkSagaChanges::default(),
                reply,
            ))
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
        Err(CatalogError::ReviewRequired)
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

#[test]
fn dashboard_summarizes_only_the_active_profile_and_reuses_library_order() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "Dashboard A", None)
        .unwrap()
        .active
        .unwrap();
    let dashboard = |context: &ProfileContext| {
        catalog_job(&profiles, |reply| Job::Dashboard(context.clone(), 3, reply))
    };
    let empty = dashboard(&a).unwrap();
    assert_eq!(empty.total, 0);
    assert_eq!(empty.by_status.len(), 4);
    assert_eq!(empty.by_media_type.len(), 6);
    assert!(empty.by_status.iter().all(|count| count.count == 0));
    assert!(empty.by_media_type.iter().all(|count| count.count == 0));
    assert!(empty.in_progress.is_empty());

    for title in ["Zulu", "Beta", "alpha", "Gamma"] {
        let media = create_entry(&profiles, &a, work(title, "MANGA"));
        catalog_job(&profiles, |reply| {
            Job::UpdateLibraryTracking(
                media.my_tracking.unwrap().entry_id,
                a.clone(),
                TrackingChange::Status {
                    status: ConsumptionStatus::InProgress,
                },
                reply,
            )
        })
        .unwrap();
    }
    let finished_later = create_entry(&profiles, &a, work("Actually a film", "FILM"));
    let with_limit =
        |limit| catalog_job(&profiles, |reply| Job::Dashboard(a.clone(), limit, reply));
    for limit in [0, 13, u32::MAX] {
        assert_eq!(with_limit(limit), Err(CatalogError::InvalidField("limit")));
    }
    assert_eq!(with_limit(1).unwrap().in_progress.len(), 1);
    let all = with_limit(12).unwrap();
    assert_eq!(all.in_progress.len(), 4);
    assert_eq!(all.in_progress[3].input.title, "Zulu");
    assert_eq!(all.total, 5);
    let ahead = dashboard(&a).unwrap();
    assert_eq!(ahead.total, 5);
    assert_eq!(
        ahead
            .by_status
            .iter()
            .map(|count| count.count)
            .collect::<Vec<_>>(),
        [1, 4, 0, 0]
    );
    assert_eq!(
        ahead
            .by_media_type
            .iter()
            .map(|count| count.count)
            .collect::<Vec<_>>(),
        [0, 1, 0, 0, 4, 0]
    );
    assert_eq!(
        ahead
            .in_progress
            .iter()
            .map(|media| media.input.title.as_str())
            .collect::<Vec<_>>(),
        ["alpha", "Beta", "Gamma"]
    );

    catalog_job(&profiles, |reply| {
        Job::UpdateLibraryTracking(
            finished_later.my_tracking.unwrap().entry_id,
            a.clone(),
            TrackingChange::Status {
                status: ConsumptionStatus::Finished,
            },
            reply,
        )
    })
    .unwrap();
    assert_eq!(dashboard(&a).unwrap().by_status[2].count, 1);

    let b = create(&profiles, "Dashboard B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(matches!(
        dashboard(&a),
        Err(CatalogError::Storage(ProfileError::StaleContext))
    ));
    assert_eq!(dashboard(&b).unwrap(), empty);
    let restored = select(&profiles, &a, Some(b)).unwrap().active.unwrap();
    assert_eq!(dashboard(&a), Err(ProfileError::StaleContext.into()));
    let first = &ahead.in_progress[0];
    catalog_job(&profiles, |reply| {
        Job::UpdateLibraryTracking(
            first.my_tracking.as_ref().unwrap().entry_id.clone(),
            restored.clone(),
            TrackingChange::Progress {
                progress: Some(TrackingProgress::Chapter { chapter: 42 }),
            },
            reply,
        )
    })
    .unwrap();
    let changed = dashboard(&restored).unwrap();
    assert_eq!(changed.in_progress[0].id, first.id);
    assert_eq!(
        changed.in_progress[0]
            .my_tracking
            .as_ref()
            .unwrap()
            .progress,
        Some(TrackingProgress::Chapter { chapter: 42 })
    );
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(first.id.clone(), restored.clone(), reply)
    })
    .unwrap();
    let removed = dashboard(&restored).unwrap();
    assert_eq!(removed.total, 4);
    assert_eq!(removed.in_progress[2].input.title, "Zulu");
    for index in 0..10 {
        let media = create_entry(
            &profiles,
            &restored,
            work(&format!("Row {index:02}"), "BOOK"),
        );
        catalog_job(&profiles, |reply| {
            Job::UpdateLibraryTracking(
                media.my_tracking.unwrap().entry_id,
                restored.clone(),
                TrackingChange::Status {
                    status: ConsumptionStatus::InProgress,
                },
                reply,
            )
        })
        .unwrap();
    }
    let capped = catalog_job(&profiles, |reply| {
        Job::Dashboard(restored.clone(), 12, reply)
    })
    .unwrap();
    assert_eq!(capped.by_status[1].count, 13);
    assert_eq!(capped.in_progress.len(), 12);
    assert_eq!(capped.in_progress[0].input.title, "Beta");
    assert_eq!(capped.in_progress[11].input.title, "Row 09");
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn csv_catalog_export_preserves_relationships_and_bytes_across_pages() {
    use crate::{csv_transfer, profiles::foundation};
    use rusqlite::params;

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    profiles.create("CSV audit".into(), None).await.unwrap();
    let query = serde_json::from_value(serde_json::json!({"page": 8, "size": 20})).unwrap();
    let empty = profiles.capture_csv_catalog(query).await.unwrap();
    assert!(empty.works.is_empty());
    assert!(!empty.saga_name_collision);

    let mut connection = database.inspect();
    connection
        .execute_batch("PRAGMA foreign_keys = ON")
        .unwrap();
    let tx = connection.transaction().unwrap();
    let mut ids = Vec::new();
    for index in 0..203 {
        let kind = ["BOOK", "FILM", "SERIES", "ANIME", "MANGA", "COMICS"][index % 6];
        let mut input = work(&format!("CSV {index:03}"), kind);
        input.description = Some("Quotes \" and ;\nÉtoile".into());
        let id = Uuid::new_v4();
        catalog::save_work(&tx, id, input, false).unwrap();
        ids.push(id);
    }

    for name in ["Côte; lune", "CÔTE; LUNE", "Second saga"] {
        let saga = Uuid::new_v4();
        tx.execute(
            "INSERT INTO saga VALUES (?1, ?2)",
            params![saga.as_bytes(), name],
        )
        .unwrap();
        for (position, index) in (1_i64..).zip([2, 98, 100, 104, 200]) {
            let id = ids[index];
            tx.execute(
                "INSERT INTO saga_member VALUES (?1, ?2, ?3)",
                params![saga.as_bytes(), id.as_bytes(), position],
            )
            .unwrap();
        }
    }
    for (index, external) in [(2, "101"), (104, "2"), (104, "30"), (200, "4")] {
        let id = ids[index];
        let url = format!("https://www.tvmaze.com/shows/{external}/example");
        tx.execute(
            "INSERT INTO external_reference
             (media_id, provider, namespace, external_id, granularity, canonical_url, verified_at)
             VALUES (?1, 'tvmaze', 'show', ?2, 'work', ?3, '2026-12-20T12:00:00Z')",
            params![id.as_bytes(), external, url],
        )
        .unwrap();
        tx.execute(
            "INSERT INTO field_attribution VALUES (?1, 'title', ?2, 'CC-BY-SA-4.0', 'TVmaze', 1)",
            params![tx.last_insert_rowid(), url],
        )
        .unwrap();
    }
    tx.execute(
        "INSERT INTO library_entry (id, profile_id, media_id, status, personal_comment)
         SELECT ?1, profile_id, ?2, 'FINISHED', 'PRIVATE_SENTINEL' FROM active_profile",
        params![Uuid::new_v4().as_bytes(), ids[0].as_bytes()],
    )
    .unwrap();
    tx.execute(
        "INSERT INTO profile_sort_criterion
         SELECT profile_id, 'catalog', 1, 'title', 'descending' FROM active_profile",
        [],
    )
    .unwrap();
    tx.commit().unwrap();

    for fields in [
        serde_json::json!({"page": 7, "size": 15}),
        serde_json::json!({"page": 0, "size": 100, "media_type": "SERIES"}),
    ] {
        let query = serde_json::from_value(fields.clone()).unwrap();
        let actual = profiles.capture_csv_catalog(query).await.unwrap();
        let mut expected = Vec::new();
        let mut page = 0;
        loop {
            let mut fields = fields.clone();
            fields["page"] = serde_json::json!(page);
            fields["size"] = serde_json::json!(100);
            let records = profiles
                .list_catalog(serde_json::from_value(fields).unwrap())
                .await
                .unwrap();
            for item in records.items {
                let id = Uuid::parse_str(&item.id).unwrap();
                let sagas = foundation::list_sagas(&connection, Some(id), None)
                    .unwrap()
                    .into_iter()
                    .map(|saga| saga.name)
                    .collect();
                expected.push(csv_transfer::CsvWork {
                    input: item.input,
                    sagas,
                    sources: catalog::external::read_sources(&connection, id).unwrap(),
                });
            }
            if expected.len() as u64 == records.total {
                break;
            }
            page += 1;
        }
        assert!(actual.saga_name_collision);
        assert!(actual.works.iter().any(|work| work.sources.len() == 2));
        assert!(actual.works.iter().any(|work| work.sagas.is_empty()));
        assert_eq!(actual.works, expected);
        let before = csv_transfer::encode(&expected).unwrap();
        let after = csv_transfer::encode(&actual.works).unwrap();
        assert_eq!(before.bytes, after.bytes);
        assert!(!String::from_utf8_lossy(&after.bytes).contains("PRIVATE_SENTINEL"));
        let round_trip = csv_transfer::parse(&after.bytes, None).unwrap();
        assert_eq!(
            round_trip
                .into_iter()
                .map(|row| row.work.unwrap())
                .collect::<Vec<_>>(),
            expected
        );
    }
}
