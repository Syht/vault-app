use super::{TestDatabase, work};
use crate::catalog::{
    CatalogError, PartialDate,
    identity::{IdentityAction, IdentityDecision},
};
use crate::{
    covers::{CoverChange, CoverScope},
    profiles::IdentityCover,
};

#[tokio::test]
async fn reviewed_library_creation_rolls_back_with_its_cover_and_can_retry() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let context = profiles
        .create("Reader".into(), None)
        .await
        .unwrap()
        .active
        .unwrap();
    let draft = work("Same title", "BOOK");
    let existing = profiles.create_media(draft.clone()).await.unwrap();
    let action = IdentityAction::CreateLibrary;
    let review = profiles
        .review_identity(action.clone(), draft.clone(), Some(context.clone()))
        .await
        .unwrap();
    let image = super::cover_tests::cover([20, 40, 60]);
    let confirm = |decision| {
        profiles.confirm_identity(
            action.clone(),
            draft.clone(),
            Some(context.clone()),
            review.token.clone(),
            decision,
            Some(IdentityCover::Library(CoverScope::Personal, image.clone())),
        )
    };
    assert_eq!(
        confirm(IdentityDecision::Reuse { id: existing.id }).await,
        Err(CatalogError::InvalidField("cover")),
    );
    let connection = database.inspect();
    connection
        .execute_batch(
            "CREATE TRIGGER reject_review_cover BEFORE INSERT ON personal_cover
         BEGIN SELECT RAISE(ABORT, 'cover fixture'); END;",
        )
        .unwrap();
    assert!(confirm(IdentityDecision::SaveDistinct).await.is_err());
    let counts = connection
        .query_row(
            "SELECT (SELECT count(*) FROM media), (SELECT count(*) FROM library_entry),
                (SELECT count(*) FROM personal_cover)",
            [],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, i64>(2)?,
                ))
            },
        )
        .unwrap();
    assert_eq!(counts, (1, 0, 0));
    connection
        .execute_batch("DROP TRIGGER reject_review_cover")
        .unwrap();
    let saved = confirm(IdentityDecision::SaveDistinct).await.unwrap();
    assert!(saved.my_tracking.is_some());
    assert!(saved.personal_cover.is_some());
    assert!(saved.shared_cover.is_none());
}

#[tokio::test]
async fn reviewed_catalog_creation_and_edit_apply_shared_cover_changes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let draft = work("Same title", "BOOK");
    profiles.create_media(draft.clone()).await.unwrap();
    let action = IdentityAction::CreateCatalog;
    let review = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    let saved = profiles
        .confirm_identity(
            action,
            draft,
            None,
            review.token,
            IdentityDecision::SaveDistinct,
            Some(IdentityCover::Catalog(CoverChange::Replace(
                super::cover_tests::cover([20, 40, 60]),
            ))),
        )
        .await
        .unwrap();
    assert!(saved.shared_cover.is_some());
    let action = IdentityAction::Edit {
        id: saved.id.clone(),
    };
    let mut draft = saved.input;
    draft.release_date = PartialDate::from_iso("2026");
    let review = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    assert_eq!(review.candidates.len(), 1);
    let updated = profiles
        .confirm_identity(
            action,
            draft.clone(),
            None,
            review.token,
            IdentityDecision::SaveDistinct,
            Some(IdentityCover::Catalog(CoverChange::Remove)),
        )
        .await
        .unwrap();
    assert_eq!(updated.input, draft);
    assert!(updated.shared_cover.is_none());
}

#[tokio::test]
async fn stale_review_does_not_create_a_work_and_confirmation_is_one_use() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let mut existing = work("L'Œuvre", "BOOK");
    existing.original_title = Some("The work".into());
    existing.release_date = PartialDate::from_iso("1998");
    let existing = profiles.create_media(existing).await.unwrap();

    let mut draft = work("  THE work ", "BOOK");
    draft.release_date = PartialDate::from_iso("1998-06");
    let action = IdentityAction::CreateCatalog;
    assert_eq!(
        profiles.create_media(draft.clone()).await,
        Err(CatalogError::ReviewRequired)
    );
    let first = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    let second = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    assert_eq!(first.candidates[0].id, existing.id);
    let distinct = profiles
        .confirm_identity(
            action.clone(),
            draft.clone(),
            None,
            second.token,
            IdentityDecision::SaveDistinct,
            None,
        )
        .await
        .unwrap();
    assert_ne!(existing.id, distinct.id);
    assert_eq!(
        profiles
            .confirm_identity(
                action.clone(),
                draft.clone(),
                None,
                first.token,
                IdentityDecision::SaveDistinct,
                None,
            )
            .await,
        Err(CatalogError::ReviewExpired),
    );

    let refreshed = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    assert_eq!(refreshed.candidates.len(), 2);
    assert_eq!(refreshed.candidates[0].id, distinct.id);
    let decision = IdentityDecision::Reuse {
        id: existing.id.clone(),
    };
    let reused = profiles
        .confirm_identity(
            action.clone(),
            draft.clone(),
            None,
            refreshed.token.clone(),
            decision.clone(),
            None,
        )
        .await
        .unwrap();
    assert_eq!(reused.input, existing.input);
    assert_eq!(
        profiles
            .confirm_identity(action, draft, None, refreshed.token, decision, None)
            .await,
        Err(CatalogError::ReviewExpired),
    );
}

#[tokio::test]
async fn review_lists_each_same_type_candidate_by_date_compatibility() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let action = IdentityAction::CreateCatalog;
    let mut ids = Vec::new();
    for (title, original, date) in [
        ("Same", Some("Alias"), "2001-02"),
        ("Alias", None, "2001"),
        ("Another title", Some("Same"), ""),
        ("Same", None, "1999"),
    ] {
        let mut input = work(title, "BOOK");
        input.original_title = original.map(str::to_owned);
        input.release_date = PartialDate::from_iso(date);
        let review = profiles
            .review_identity(action.clone(), input.clone(), None)
            .await
            .unwrap();
        let saved = profiles
            .confirm_identity(
                action.clone(),
                input,
                None,
                review.token,
                IdentityDecision::SaveDistinct,
                None,
            )
            .await
            .unwrap();
        ids.push(saved.id);
    }
    profiles.create_media(work("Same", "FILM")).await.unwrap();
    let mut input = work("Same", "BOOK");
    input.original_title = Some("Alias".into());
    input.release_date = PartialDate::from_iso("2001-02");
    let review = profiles.review_identity(action, input, None).await.unwrap();
    assert_eq!(
        review
            .candidates
            .into_iter()
            .map(|candidate| candidate.id)
            .collect::<Vec<_>>(),
        ids
    );
}

#[tokio::test]
async fn unrelated_edit_does_not_prompt_while_identity_change_does() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let first = profiles.create_media(work("One", "BOOK")).await.unwrap();
    let other = profiles.create_media(work("Two", "BOOK")).await.unwrap();
    let mut draft = first.input;
    draft.description = Some("A local description".into());
    profiles
        .update_media(first.id.clone(), draft.clone())
        .await
        .unwrap();
    draft.original_title = Some("Two".into());
    assert_eq!(
        profiles.update_media(first.id.clone(), draft.clone()).await,
        Err(CatalogError::ReviewRequired),
    );
    let action = IdentityAction::Edit { id: first.id };
    let review = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    assert_eq!(review.candidates[0].id, other.id);
    assert_eq!(
        profiles
            .confirm_identity(
                action.clone(),
                draft.clone(),
                None,
                review.token.clone(),
                IdentityDecision::Reuse { id: other.id },
                None,
            )
            .await,
        Err(CatalogError::InvalidField("decision")),
    );
    profiles
        .confirm_identity(
            action,
            draft,
            None,
            review.token,
            IdentityDecision::SaveDistinct,
            None,
        )
        .await
        .unwrap();
}

#[tokio::test]
async fn standalone_comics_persist_their_cycle_and_confirm_its_removal() {
    use crate::catalog::{ComicsFormat, MediaDetails};

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let mut draft = work("Album", "COMICS");
    let MediaDetails::Comics { cycle, .. } = &mut draft.details else {
        unreachable!();
    };
    *cycle = Some("A comics cycle".into());
    assert_eq!(
        profiles.create_media(draft.clone()).await,
        Err(CatalogError::InvalidField("cycle"))
    );
    let MediaDetails::Comics { format, .. } = &mut draft.details else {
        unreachable!();
    };
    *format = ComicsFormat::StandaloneAlbum;
    let album = profiles.create_media(draft).await.unwrap();
    profiles.shutdown().unwrap();

    let profiles = database.start().unwrap();
    assert_eq!(profiles.get_media(album.id.clone()).await.unwrap(), album);
    let mut draft = album.input;
    let MediaDetails::Comics { format, cycle, .. } = &mut draft.details else {
        unreachable!();
    };
    *format = ComicsFormat::Series;
    *cycle = None;
    assert_eq!(
        profiles.update_media(album.id.clone(), draft.clone()).await,
        Err(CatalogError::ReviewRequired)
    );
    let action = IdentityAction::Edit { id: album.id };
    let review = profiles
        .review_identity(action.clone(), draft.clone(), None)
        .await
        .unwrap();
    assert_eq!(review.removed_fields, ["cycle"]);
    let updated = profiles
        .confirm_identity(
            action,
            draft.clone(),
            None,
            review.token,
            IdentityDecision::SaveDistinct,
            None,
        )
        .await
        .unwrap();
    assert_eq!(updated.input, draft);
    assert!(
        database
            .inspect()
            .execute("UPDATE media SET series = 'A comics cycle'", [])
            .is_err()
    );
}

#[tokio::test]
async fn standalone_formats_keep_each_profiles_progress_dormant_until_series_returns() {
    use crate::catalog::{
        ComicsFormat, ConsumptionStatus, MangaFormat, MediaDetails, TrackingChange,
        TrackingProgress,
    };

    for (kind, first, second) in [
        (
            "MANGA",
            TrackingProgress::Chapter { chapter: 8 },
            TrackingProgress::Chapter { chapter: 12 },
        ),
        (
            "COMICS",
            TrackingProgress::Volume { volume: 2 },
            TrackingProgress::Volume { volume: 7 },
        ),
    ] {
        let database = TestDatabase::new();
        let profiles = database.start().unwrap();
        let a = profiles
            .create("A".into(), None)
            .await
            .unwrap()
            .active
            .unwrap();
        let created = profiles
            .create_and_add_to_library(work(kind, kind), a.clone())
            .await
            .unwrap()
            .media;
        let shared = created.input.clone();
        let first_entry = created.my_tracking.unwrap().entry_id;
        profiles
            .update_library_tracking(
                first_entry.clone(),
                a.clone(),
                TrackingChange::Progress {
                    progress: Some(first),
                },
            )
            .await
            .unwrap();
        let b = profiles
            .create("B".into(), Some(a.clone()))
            .await
            .unwrap()
            .active
            .unwrap();
        let second_entry = profiles
            .add_to_library(created.id.clone(), b.clone())
            .await
            .unwrap()
            .media
            .my_tracking
            .unwrap()
            .entry_id;
        profiles
            .update_library_tracking(
                second_entry.clone(),
                b.clone(),
                TrackingChange::Progress {
                    progress: Some(second),
                },
            )
            .await
            .unwrap();

        let mut standalone = shared.clone();
        match &mut standalone.details {
            MediaDetails::Manga { format, .. } => *format = MangaFormat::OneShot,
            MediaDetails::Comics { format, .. } => *format = ComicsFormat::StandaloneAlbum,
            _ => unreachable!(),
        }
        let action = IdentityAction::Edit {
            id: created.id.clone(),
        };
        let review = profiles
            .review_identity(action.clone(), standalone.clone(), Some(b.clone()))
            .await
            .unwrap();
        assert!(
            review
                .removed_fields
                .contains(&"progress_dormant".to_owned())
        );
        profiles
            .confirm_identity(
                action,
                standalone,
                Some(b.clone()),
                review.token,
                IdentityDecision::SaveDistinct,
                None,
            )
            .await
            .unwrap();
        assert_eq!(
            profiles
                .update_library_tracking(
                    second_entry.clone(),
                    b.clone(),
                    TrackingChange::Progress { progress: None }
                )
                .await,
            Err(CatalogError::InvalidField("progress"))
        );
        let rated = profiles
            .update_library_tracking(
                second_entry.clone(),
                b.clone(),
                TrackingChange::Rating {
                    rating_half_points: Some(19),
                },
            )
            .await
            .unwrap();
        assert_eq!(rated.my_tracking.unwrap().progress, None);
        let fresh_a = profiles
            .select(a.profile_id.clone(), Some(b.clone()))
            .await
            .unwrap()
            .active
            .unwrap();
        let changed = profiles
            .update_library_tracking(
                first_entry,
                fresh_a.clone(),
                TrackingChange::Status {
                    status: ConsumptionStatus::InProgress,
                },
            )
            .await
            .unwrap();
        assert_eq!(changed.my_tracking.unwrap().progress, None);
        assert!(
            profiles
                .dashboard(fresh_a.clone(), 3)
                .await
                .unwrap()
                .in_progress[0]
                .my_tracking
                .as_ref()
                .unwrap()
                .progress
                .is_none()
        );
        let restored = profiles
            .update_media(created.id.clone(), shared)
            .await
            .unwrap();
        let tracking = restored.my_tracking.unwrap();
        assert_eq!(tracking.status, ConsumptionStatus::InProgress);
        assert_eq!(tracking.progress, Some(first));
        let fresh_b = profiles
            .select(b.profile_id, Some(fresh_a))
            .await
            .unwrap()
            .active
            .unwrap();
        let tracking = profiles
            .list_library(super::library_query(), fresh_b)
            .await
            .unwrap()
            .items[0]
            .my_tracking
            .clone()
            .unwrap();
        assert_eq!(tracking.progress, Some(second));
        assert_eq!(tracking.rating_half_points, Some(19));
    }
}
