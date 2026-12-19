use image::{ExtendedColorType, codecs::jpeg::JpegEncoder};

use super::*;
use crate::covers::prepare_cover;

pub(super) fn cover(color: [u8; 3]) -> PreparedCover {
    let mut bytes = Vec::new();
    JpegEncoder::new(&mut bytes)
        .encode(&color, 1, 1, ExtendedColorType::Rgb8)
        .unwrap();
    prepare_cover(&bytes).unwrap()
}

fn get(profiles: &Profiles, media: &Media) -> Media {
    catalog_job(profiles, |reply| Job::GetMedia(media.id.clone(), reply)).unwrap()
}

fn create_and_add(
    profiles: &Profiles,
    input: MediaInput,
    expected: &ProfileContext,
    scope: CoverScope,
    cover: PreparedCover,
) -> Result<LibraryAddResult, CatalogError> {
    catalog_job(profiles, |reply| {
        Job::CreateAndAddToLibrary(
            Box::new(input),
            expected.clone(),
            Some((scope, cover)),
            WorkSagaChanges::default(),
            reply,
        )
    })
}

fn set_personal(
    profiles: &Profiles,
    media: &Media,
    context: &ProfileContext,
    change: CoverChange,
) -> Result<Media, CatalogError> {
    catalog_job(profiles, |reply| {
        Job::SetPersonalCover(
            media.my_tracking.as_ref().unwrap().entry_id.clone(),
            context.clone(),
            change,
            reply,
        )
    })
}

fn read(
    profiles: &Profiles,
    media: &Media,
    scope: CoverScope,
    reference: &crate::covers::CoverRef,
    context: Option<ProfileContext>,
) -> Result<Vec<u8>, CatalogError> {
    catalog_job(profiles, |reply| {
        Job::ReadCover(
            media.id.clone(),
            scope,
            reference.revision.clone(),
            context,
            reply,
        )
    })
}

#[test]
fn shared_cover_follows_work_and_replacement_invalidates_previous_revision() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let input = work("Work", "BOOK");
    let original = cover([12, 114, 55]);
    let replacement = cover([189, 30, 11]);
    let media = catalog_job(&profiles, |reply| {
        Job::SaveMedia(
            None,
            Box::new(input.clone()),
            CoverChange::Replace(original.clone()),
            Some(None),
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    let reference = media.shared_cover.as_ref().unwrap();
    assert_eq!(
        read(&profiles, &media, CoverScope::Shared, reference, None).unwrap(),
        original.bytes()
    );
    let catalog = catalog_job(&profiles, |reply| {
        Job::ListCatalog(
            CatalogQuery {
                title: None,
                media_type: None,
                release_state: None,
                missing_release_state: false,
                genre: None,
                saga_id: None,
                exclude_saga_id: None,
                page: 0,
                size: 10,
            },
            reply,
        )
    })
    .unwrap();
    assert_eq!(catalog.items[0].shared_cover.as_ref(), Some(reference));
    let edited = catalog_job(&profiles, |reply| {
        Job::SaveMedia(
            Some(media.id.clone()),
            Box::new(input.clone()),
            CoverChange::Keep,
            None,
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    assert_eq!(edited.shared_cover.as_ref(), Some(reference));
    let edited = catalog_job(&profiles, |reply| {
        Job::SaveMedia(
            Some(media.id.clone()),
            Box::new(input.clone()),
            CoverChange::Replace(replacement.clone()),
            Some(None),
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    let new_reference = edited.shared_cover.as_ref().unwrap();
    assert_ne!(reference, new_reference);
    assert_eq!(
        read(&profiles, &media, CoverScope::Shared, reference, None),
        Err(CatalogError::CoverChanged)
    );
    assert_eq!(
        read(&profiles, &media, CoverScope::Shared, new_reference, None).unwrap(),
        replacement.bytes()
    );
    let edited = catalog_job(&profiles, |reply| {
        Job::SaveMedia(
            Some(media.id.clone()),
            Box::new(input),
            CoverChange::Remove,
            Some(None),
            WorkSagaChanges::default(),
            reply,
        )
    })
    .unwrap();
    assert!(edited.shared_cover.is_none());
    assert_eq!(
        read(&profiles, &media, CoverScope::Shared, new_reference, None),
        Err(CatalogError::CoverChanged)
    );
    catalog_job(&profiles, |reply| Job::DeleteMedia(media.id.clone(), reply)).unwrap();
    assert_eq!(count_covers(&database), (0, 0));
}

#[test]
fn explicit_reuse_keeps_shared_and_personal_cover_isolation() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let shared = cover([12, 114, 55]);
    let personal = cover([28, 57, 178]);
    let b_cover = cover([191, 8, 177]);
    let input = work("Work", "BOOK");
    let created = create_and_add(
        &profiles,
        input.clone(),
        &a,
        CoverScope::Shared,
        shared.clone(),
    )
    .unwrap();
    assert_eq!(created.outcome, LibraryAddOutcome::Created);
    assert!(created.cover_applied);
    assert!(created.media.personal_cover.is_none());
    let shared_ref = created.media.shared_cover.clone().unwrap();
    let a_media = set_personal(
        &profiles,
        &created.media,
        &a,
        CoverChange::Replace(personal.clone()),
    )
    .unwrap();
    let a_ref = a_media.personal_cover.as_ref().unwrap();
    let mut proposal = input.clone();
    proposal.description = Some("Do not write".to_owned());
    assert_eq!(
        create_and_add(
            &profiles,
            proposal.clone(),
            &a,
            CoverScope::Personal,
            b_cover.clone()
        ),
        Err(CatalogError::ReviewRequired),
    );
    let present = catalog_job(&profiles, |reply| {
        Job::AddToLibrary(a_media.id.clone(), a.clone(), reply)
    })
    .unwrap();
    assert_eq!(present.outcome, LibraryAddOutcome::AlreadyPresent);
    assert!(!present.cover_applied);
    assert_eq!(present.media.personal_cover.as_ref(), Some(a_ref));

    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    assert!(get(&profiles, &a_media).personal_cover.is_none());
    assert_eq!(
        read(
            &profiles,
            &a_media,
            CoverScope::Personal,
            a_ref,
            Some(a.clone())
        ),
        Err(ProfileError::StaleContext.into()),
    );
    assert_eq!(
        read(
            &profiles,
            &a_media,
            CoverScope::Personal,
            a_ref,
            Some(b.clone())
        ),
        Err(CatalogError::CoverChanged),
    );
    assert_eq!(
        set_personal(&profiles, &a_media, &b, CoverChange::Remove),
        Err(CatalogError::MissingLibraryEntry),
    );
    assert_eq!(
        create_and_add(&profiles, proposal, &b, CoverScope::Shared, b_cover.clone()),
        Err(CatalogError::ReviewRequired),
    );
    let associated = catalog_job(&profiles, |reply| {
        Job::AddToLibrary(a_media.id.clone(), b.clone(), reply)
    })
    .unwrap();
    assert_eq!(associated.outcome, LibraryAddOutcome::Reused);
    assert!(!associated.cover_applied);
    assert_eq!(associated.media.input, input);
    assert_eq!(associated.media.shared_cover.as_ref(), Some(&shared_ref));
    let reused = set_personal(
        &profiles,
        &associated.media,
        &b,
        CoverChange::Replace(b_cover.clone()),
    )
    .unwrap();
    assert_eq!(reused.shared_cover.as_ref(), Some(&shared_ref));
    let b_ref = reused.personal_cover.as_ref().unwrap();
    assert_ne!(b_ref, a_ref);
    assert_eq!(
        read(
            &profiles,
            &reused,
            CoverScope::Personal,
            b_ref,
            Some(b.clone())
        )
        .unwrap(),
        b_cover.bytes(),
    );
    let listed = catalog_job(&profiles, |reply| {
        Job::ListLibrary(library_query(), b.clone(), reply)
    })
    .unwrap();
    assert_eq!(listed.items[0].personal_cover.as_ref(), Some(b_ref));
    assert!(
        set_personal(&profiles, &reused, &b, CoverChange::Remove)
            .unwrap()
            .personal_cover
            .is_none()
    );
    assert_eq!(
        get(&profiles, &reused).shared_cover.as_ref(),
        Some(&shared_ref)
    );
    set_personal(&profiles, &reused, &b, CoverChange::Replace(b_cover)).unwrap();
    assert_eq!(count_covers(&database), (1, 2));
    delete(&profiles, &b, Some(b.clone()), true).unwrap();
    assert_eq!(count_covers(&database), (1, 1));

    let a_again = request(&profiles, Request::Get).unwrap().active.unwrap();
    assert_ne!(a_again, a);
    assert_eq!(
        read(
            &profiles,
            &a_media,
            CoverScope::Personal,
            a_ref,
            Some(a.clone())
        ),
        Err(ProfileError::StaleContext.into()),
    );
    assert_eq!(
        read(
            &profiles,
            &a_media,
            CoverScope::Personal,
            a_ref,
            Some(a_again.clone())
        )
        .unwrap(),
        personal.bytes(),
    );
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(a_media.id.clone(), a_again.clone(), reply)
    })
    .unwrap();
    assert_eq!(count_covers(&database), (1, 0));
    catalog_job(&profiles, |reply| {
        Job::AddToLibrary(a_media.id.clone(), a_again.clone(), reply)
    })
    .unwrap();
    assert_eq!(
        set_personal(&profiles, &a_media, &a_again, CoverChange::Remove),
        Err(CatalogError::MissingLibraryEntry)
    );
    catalog_job(&profiles, |reply| {
        Job::RemoveFromLibrary(a_media.id.clone(), a_again, reply)
    })
    .unwrap();
    catalog_job(&profiles, |reply| {
        Job::DeleteMedia(a_media.id.clone(), reply)
    })
    .unwrap();
    assert_eq!(count_covers(&database), (0, 0));
}

#[test]
fn newly_created_personal_cover_and_delayed_shared_save_use_the_expected_context() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let input = work("Work", "BOOK");
    let personal = cover([12, 114, 55]);
    let created =
        create_and_add(&profiles, input.clone(), &a, CoverScope::Personal, personal).unwrap();
    assert_eq!(created.outcome, LibraryAddOutcome::Created);
    assert!(created.cover_applied);
    assert!(created.media.shared_cover.is_none());
    assert!(created.media.personal_cover.is_some());
    let b = create(&profiles, "B", Some(a.clone()))
        .unwrap()
        .active
        .unwrap();
    let a_again = select(&profiles, &a, Some(b)).unwrap().active.unwrap();
    let shared = cover([187, 30, 11]);
    let edit = |expected| {
        catalog_job(&profiles, |reply| {
            Job::SaveMedia(
                Some(created.media.id.clone()),
                Box::new(input.clone()),
                CoverChange::Replace(shared.clone()),
                Some(Some(expected)),
                WorkSagaChanges::default(),
                reply,
            )
        })
    };
    assert_eq!(edit(a), Err(ProfileError::StaleContext.into()));
    assert_eq!(get(&profiles, &created.media), created.media);
    assert!(edit(a_again).unwrap().shared_cover.is_some());
}

#[test]
fn cover_write_errors_roll_back_catalog_and_library_mutations() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let a = create(&profiles, "A", None).unwrap().active.unwrap();
    let input = work("Work", "BOOK");
    let original = cover([12, 114, 55]);
    let replacement = cover([28, 57, 178]);
    let created = create_and_add(
        &profiles,
        input.clone(),
        &a,
        CoverScope::Shared,
        original.clone(),
    )
    .unwrap()
    .media;
    let connection = database.inspect();
    connection
        .execute_batch(
            "CREATE TRIGGER reject_shared_cover_update BEFORE UPDATE ON media_cover
             BEGIN SELECT RAISE(ABORT, 'cover update fixture'); END;
             CREATE TRIGGER reject_personal_cover_insert BEFORE INSERT ON personal_cover
             BEGIN SELECT RAISE(ABORT, 'cover insert fixture'); END;",
        )
        .unwrap();
    let mut edited = input.clone();
    edited.description = Some("Failed edit".to_owned());
    assert!(
        catalog_job(&profiles, |reply| Job::SaveMedia(
            Some(created.id.clone()),
            Box::new(edited),
            CoverChange::Replace(replacement.clone()),
            Some(Some(a.clone())),
            WorkSagaChanges::default(),
            reply,
        ))
        .is_err()
    );
    assert_eq!(get(&profiles, &created), created);
    assert!(
        create_and_add(
            &profiles,
            work("Uncommitted", "BOOK"),
            &a,
            CoverScope::Personal,
            replacement
        )
        .is_err()
    );
    let (media, entries): (i64, i64) = connection
        .query_row(
            "SELECT (SELECT count(*) FROM media), (SELECT count(*) FROM library_entry)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!((media, entries), (1, 1));
    assert_eq!(count_covers(&database), (1, 0));
}

fn count_covers(database: &TestDatabase) -> (i64, i64) {
    database
        .inspect()
        .query_row(
            "SELECT (SELECT count(*) FROM media_cover), (SELECT count(*) FROM personal_cover)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap()
}

#[test]
fn v5_data_is_rejected_without_writing_to_the_database() {
    let database = TestDatabase::new();
    let connection = database.inspect();
    let (v5_schema, _) = include_str!("../schema.sql")
        .split_once("\nCREATE TABLE media_cover")
        .unwrap();
    connection.execute_batch(v5_schema).unwrap();
    connection.execute_batch(
        "ALTER TABLE library_entry ADD COLUMN page INTEGER;
         PRAGMA foreign_keys = ON;
         PRAGMA user_version = 5;
         INSERT INTO profile (id, name)
             VALUES (x'00000000000040008000000000000001', 'Preserved profile');
         INSERT INTO media (id, title, normalized_title, media_type, release_state)
             VALUES (x'00000000000040008000000000000002', 'Preserved work', 'preserved work', 'BOOK', 'COMPLETE');
         INSERT INTO library_entry (id, profile_id, media_id, status, rating_half_points, page)
             VALUES (x'00000000000040008000000000000003', x'00000000000040008000000000000001',
                     x'00000000000040008000000000000002', 'FINISHED', 15, 123);",
    ).unwrap();
    drop(connection);
    let before = fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(fs::read(&database.path).unwrap(), before);
}

#[test]
fn dashboard_reads_the_current_personal_and_shared_cover_references() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let active = create(&profiles, "Dashboard", None)
        .unwrap()
        .active
        .unwrap();
    let media = create_and_add(
        &profiles,
        work("Illustrated", "BOOK"),
        &active,
        CoverScope::Shared,
        cover([12, 114, 55]),
    )
    .unwrap()
    .media;
    catalog_job(&profiles, |reply| {
        Job::UpdateLibraryTracking(
            media.my_tracking.as_ref().unwrap().entry_id.clone(),
            active.clone(),
            TrackingChange::Status {
                status: ConsumptionStatus::InProgress,
            },
            reply,
        )
    })
    .unwrap();
    let dashboard_cover = || {
        catalog_job(&profiles, |reply| Job::Dashboard(active.clone(), 3, reply))
            .unwrap()
            .in_progress
            .into_iter()
            .next()
            .unwrap()
    };
    let initial = dashboard_cover();
    assert!(initial.shared_cover.is_some());
    assert!(initial.personal_cover.is_none());
    let updated = set_personal(
        &profiles,
        &media,
        &active,
        CoverChange::Replace(cover([28, 57, 178])),
    )
    .unwrap();
    let personal = dashboard_cover();
    assert!(personal.personal_cover.is_some());
    assert_eq!(personal.personal_cover, updated.personal_cover);
    assert_eq!(personal.shared_cover, initial.shared_cover);
    set_personal(&profiles, &media, &active, CoverChange::Remove).unwrap();
    assert_eq!(dashboard_cover(), initial);
    profiles.shutdown().unwrap();
}
