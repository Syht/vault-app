use super::{TestDatabase, cover_tests::cover, work};
use crate::catalog::{
    CatalogError, LibraryAddOutcome, Media, MediaDetails, PartialDate,
    identity::{IdentityAction, IdentityDecision},
};
use crate::covers::{CoverChange, CoverScope};
use crate::discovery::{
    Discovery, ExternalAttribution, ExternalConfirmation, ExternalConfirmationResult,
    ExternalDestination, ExternalError, ExternalFieldCode, ExternalNamespace,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalPreview, ExternalProvider,
    ExternalReconfirmationReason, ExternalReference, ExternalSource, VerifiedPreview, test_preview,
    test_series_preview,
};
use crate::profiles::{ProfileContext, ProfileError, Profiles};

const TITLE: &str = "An external work";
const WORK_ID: &str = "OL23W";
const EDITION_ID: &str = "OL55M";

#[tokio::test]
async fn enrichment_identity_review_keeps_the_original_work_distinct() {
    use crate::discovery::{
        EnrichmentResult,
        enrichment::{EnrichmentMode, EnrichmentSelection},
    };

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let existing = profiles
        .create_media(work("Original film", "FILM"))
        .await
        .unwrap();
    let similar = profiles.create_media(work("Oldboy", "FILM")).await.unwrap();
    let destination = ExternalDestination::Enrichment(existing.id.clone());
    let preview = discovery
        .prepare_preview(&profiles, wikidata_film(120), destination.clone())
        .await
        .unwrap();
    let mut request = enrichment_request(
        &preview,
        destination,
        vec![EnrichmentSelection {
            field: ExternalFieldCode::Title,
            mode: EnrichmentMode::Replace,
        }],
    );
    let EnrichmentResult::ReviewIdentity { review } = discovery
        .confirm_enrichment(
            &profiles,
            enrichment_request(
                &preview,
                request.binding.destination.clone(),
                request.selections.clone(),
            ),
            None,
        )
        .await
        .unwrap()
    else {
        panic!("Expected an explicit identity review");
    };
    assert_eq!(review.candidates[0].id, similar.id);
    assert_eq!(
        profiles
            .get_media(existing.id.clone())
            .await
            .unwrap()
            .input
            .title,
        "Original film"
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );

    request.identity_review = Some(review.token);
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, request, None)
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    let updated = profiles.get_media(existing.id).await.unwrap();
    assert_eq!(updated.input.title, "Oldboy");
    assert_ne!(updated.id, similar.id);
    assert_eq!(
        profiles.get_media(similar.id.clone()).await.unwrap(),
        similar
    );
    assert_eq!(count(&database, "SELECT count(*) FROM media"), 2);
}

#[tokio::test]
async fn enrichment_rolls_back_metadata_saga_and_reference_on_late_failure() {
    use crate::discovery::{
        EnrichmentResult, EnrichmentSaga,
        enrichment::{EnrichmentMode, EnrichmentSelection},
    };

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let existing = profiles
        .save_media_with_cover(
            None,
            work("Oldboy", "FILM"),
            CoverChange::Replace(cover([4, 27, 38])),
            None,
        )
        .await
        .unwrap();
    let destination = ExternalDestination::Enrichment(existing.id.clone());
    let mut verified = wikidata_film(120);
    if let ExternalOfferedDetails::Film { suggested_saga, .. } = &mut verified.offered.details {
        *suggested_saga = Some("North".into());
    }
    let preview = discovery
        .prepare_preview(&profiles, verified, destination.clone())
        .await
        .unwrap();
    let confirm = || {
        let mut request = enrichment_request(
            &preview,
            destination.clone(),
            vec![EnrichmentSelection {
                field: ExternalFieldCode::Duration,
                mode: EnrichmentMode::Replace,
            }],
        );
        request.saga = Some(EnrichmentSaga::Create);
        request
    };
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, confirm(), Some(cover([3, 5, 7])))
            .await
            .unwrap_err(),
        ExternalError::RightsUnavailable,
    );
    database
        .inspect()
        .execute_batch(
            "CREATE TRIGGER reject_duration_attribution BEFORE INSERT ON field_attribution
         WHEN NEW.field_code = 'duration' BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;",
        )
        .unwrap();
    assert!(
        discovery
            .confirm_enrichment(&profiles, confirm(), None)
            .await
            .is_err()
    );
    assert_eq!(
        profiles.get_media(existing.id.clone()).await.unwrap(),
        existing
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    assert_eq!(count(&database, "SELECT count(*) FROM saga"), 0);
    database
        .inspect()
        .execute_batch("DROP TRIGGER reject_duration_attribution")
        .unwrap();
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, confirm(), None)
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    let saved = profiles.get_media(existing.id).await.unwrap();
    assert_eq!(saved.shared_cover, existing.shared_cover);
    assert!(matches!(
        saved.input.details,
        MediaDetails::Film {
            duration: Some(120),
            ..
        }
    ));
    assert_eq!(count(&database, "SELECT count(*) FROM saga_member"), 1);
}

#[tokio::test]
async fn enrichment_binds_a_cover_to_a_new_reference_and_preserves_it_in_portable_v2() {
    use std::{io::Cursor, sync::Arc};

    use crate::covers::CoverProvenance;
    use crate::discovery::{
        EnrichmentResult,
        enrichment::{EnrichmentMode, EnrichmentSelection},
    };
    use crate::portability::{ConfirmationLevel, PreparedArchive};

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let expected = create_profile(&profiles, "Alpha", None).await;
    let movie = profiles.create_media(work("Oldboy", "FILM")).await.unwrap();
    let other = profiles
        .create_media(work("Other film", "FILM"))
        .await
        .unwrap();
    let tracked = profiles
        .add_to_library(movie.id.clone(), expected)
        .await
        .unwrap()
        .media
        .my_tracking;
    let verified = wikidata_film(120);
    let destination = ExternalDestination::Enrichment(movie.id.clone());
    let preview = discovery
        .prepare_preview(&profiles, verified.clone(), destination.clone())
        .await
        .unwrap();
    let source = &preview.sources[0];
    let provenance = CoverProvenance {
        reference: source.reference.clone(),
        source_url: "https://example.invalid/licensed-cover".into(),
        credit: "Fixture creator".into(),
        rights_policy: "CC0-1.0".into(),
        verified_at: source.verified_at.clone().unwrap(),
    };
    let proposed = |color| cover(color).from_provider(provenance.clone());
    let confirm = || {
        enrichment_request(
            &preview,
            destination.clone(),
            vec![EnrichmentSelection {
                field: ExternalFieldCode::Duration,
                mode: EnrichmentMode::Replace,
            }],
        )
    };

    database
        .inspect()
        .execute_batch(
            "CREATE TRIGGER reject_new_cover BEFORE INSERT ON media_cover
         WHEN EXISTS(SELECT 1 FROM external_reference WHERE media_id = NEW.media_id)
         BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;",
        )
        .unwrap();
    let failure = discovery
        .confirm_enrichment(&profiles, confirm(), Some(proposed([1, 2, 3])))
        .await;
    assert!(matches!(
        failure,
        Err(ExternalError::Catalog(CatalogError::Storage(_)))
    ));
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    let unchanged = profiles.get_media(movie.id.clone()).await.unwrap();
    assert_eq!(unchanged.input, movie.input);
    assert!(unchanged.shared_cover.is_none());
    assert_eq!(unchanged.my_tracking, tracked);
    database
        .inspect()
        .execute_batch("DROP TRIGGER reject_new_cover")
        .unwrap();

    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, confirm(), Some(proposed([1, 2, 3])))
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        1
    );
    let enriched = profiles.get_media(movie.id.clone()).await.unwrap();
    assert_eq!(enriched.my_tracking, tracked);
    assert_eq!(
        enriched.shared_cover.as_ref().unwrap().provenance.as_ref(),
        Some(&provenance)
    );
    assert_eq!(
        discovery
            .prepare_preview(
                &profiles,
                verified.clone(),
                ExternalDestination::Enrichment(other.id)
            )
            .await
            .unwrap_err(),
        ExternalError::ReferenceConflict,
    );

    let linked = discovery
        .prepare_preview(&profiles, verified.clone(), destination.clone())
        .await
        .unwrap();
    assert!(linked.resolution.new_references.is_empty());
    let mut request = enrichment_request(&linked, destination.clone(), vec![]);
    request.add_references = false;
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, request, Some(proposed([4, 5, 6])))
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    let replaced = profiles
        .get_media(movie.id.clone())
        .await
        .unwrap()
        .shared_cover
        .unwrap();
    assert_ne!(Some(&replaced), enriched.shared_cover.as_ref());

    let mut verified = verified;
    if let ExternalOfferedDetails::Film { duration, .. } = &mut verified.offered.details {
        *duration = Some(121);
    }
    let metadata = discovery
        .prepare_preview(&profiles, verified, destination.clone())
        .await
        .unwrap();
    let mut request = enrichment_request(
        &metadata,
        destination,
        vec![EnrichmentSelection {
            field: ExternalFieldCode::Duration,
            mode: EnrichmentMode::Replace,
        }],
    );
    request.add_references = false;
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, request, None)
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    assert_eq!(
        profiles
            .get_media(movie.id.clone())
            .await
            .unwrap()
            .shared_cover,
        Some(replaced.clone())
    );

    let date = "2026-12-20T12:00:00Z".to_owned();
    let snapshot = profiles
        .capture_portable(database.directory.clone(), date.clone())
        .await
        .unwrap();
    let mut bytes = Vec::new();
    snapshot.write(&mut bytes).unwrap();
    assert_eq!(&bytes[8..12], &2_u32.to_be_bytes());
    let restored = TestDatabase::new();
    let restored_profiles = restored.start().unwrap();
    let archive =
        Arc::new(PreparedArchive::prepare(Cursor::new(bytes), &restored.directory).unwrap());
    let review = restored_profiles
        .preview_restore(archive.clone())
        .await
        .unwrap();
    restored_profiles
        .restore_portable(
            archive,
            review,
            ConfirmationLevel::EmptyInstallation,
            restored.directory.clone(),
            date,
        )
        .await
        .unwrap();
    let restored_cover = restored_profiles
        .get_media(movie.id)
        .await
        .unwrap()
        .shared_cover
        .unwrap();
    assert_eq!(restored_cover.provenance, Some(provenance));
}

fn enrichment_snapshot(provider: ExternalProvider, genres: &[&str]) -> VerifiedPreview {
    let mut snapshot = wikidata_film(120);
    if provider == ExternalProvider::Tmdb {
        snapshot.reference = ExternalReference {
            provider,
            namespace: ExternalNamespace::TmdbMovie,
            external_id: "10".into(),
        };
        let url = snapshot.reference.public_url().unwrap();
        let source = &mut snapshot.sources[0];
        source.reference = snapshot.reference.clone();
        source.canonical_url = url.clone();
        for field in &mut source.attributions {
            field.source_url = url.clone();
            field.credit = "TMDB".into();
            field.rights_policy = "LicenseRef-TMDB-API-Terms".into();
        }
    }
    let source = &mut snapshot.sources[0];
    let mut genre_credit = source.attributions[0].clone();
    genre_credit.field = ExternalFieldCode::Genres;
    source.attributions.push(genre_credit);
    snapshot.offered.genres = genres.iter().map(|name| (*name).to_owned()).collect();
    snapshot
}

fn enrichment_request(
    preview: &ExternalPreview,
    destination: ExternalDestination,
    selections: Vec<crate::discovery::enrichment::EnrichmentSelection>,
) -> crate::discovery::EnrichmentConfirmation {
    crate::discovery::EnrichmentConfirmation {
        binding: crate::discovery::ExternalPreviewBinding {
            media_type: crate::catalog::MediaType::Film,
            reference: preview.reference.clone(),
            edition_id: preview.edition_id.clone(),
            revision: preview.revision.clone(),
            preview_token: preview.preview_token.clone(),
            destination,
        },
        selections,
        add_references: true,
        saga: None,
        saga_id: None,
        identity_review: None,
    }
}

#[tokio::test]
async fn enrichment_preserves_mixed_list_credits_in_portable_v2_then_replaces_them() {
    use std::{io::Cursor, sync::Arc};

    use crate::catalog::TrackingChange;
    use crate::discovery::{
        EnrichmentResult,
        enrichment::{EnrichmentDifference, EnrichmentMode, EnrichmentSelection},
    };
    use crate::portability::{ConfirmationLevel, PreparedArchive};

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let mut initial = enrichment_snapshot(ExternalProvider::Tmdb, &["ADVENTURE"]);
    initial.offered.release_date = PartialDate::from_iso("2003");
    let preview = discovery
        .prepare_preview(&profiles, initial, ExternalDestination::Catalog)
        .await
        .unwrap();
    let mut import = request(&preview, ExternalDestination::Catalog);
    import.input.genres = vec!["ADVENTURE".into()];
    let media = saved(
        discovery.confirm(&profiles, import, None).await.unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let added = profiles
        .add_to_library(media.id.clone(), alpha.clone())
        .await
        .unwrap();
    let entry = added.media.my_tracking.unwrap().entry_id;
    profiles
        .update_library_tracking(
            entry,
            alpha.clone(),
            TrackingChange::Comment {
                personal_comment: Some("Kept after enrichment".into()),
            },
        )
        .await
        .unwrap();
    let beta = create_profile(&profiles, "Beta", Some(alpha)).await;
    profiles
        .add_to_library(media.id.clone(), beta)
        .await
        .unwrap();

    let destination = ExternalDestination::Enrichment(media.id.clone());
    let mut verified = enrichment_snapshot(ExternalProvider::Wikidata, &["ADVENTURE", "MYSTERY"]);
    if let ExternalOfferedDetails::Film { suggested_saga, .. } = &mut verified.offered.details {
        *suggested_saga = Some("North".into());
    }
    let preview = discovery
        .prepare_preview(&profiles, verified.clone(), destination.clone())
        .await
        .unwrap();
    let view = preview.enrichment.as_ref().unwrap();
    assert!(
        view.fields
            .iter()
            .any(|field| field.field == ExternalFieldCode::ReleaseDate
                && field.difference == EnrichmentDifference::MorePrecise)
    );
    let genres = view
        .fields
        .iter()
        .find(|field| field.field == ExternalFieldCode::Genres)
        .unwrap();
    assert_eq!(genres.difference, EnrichmentDifference::Complementary);
    assert_eq!(
        genres.complement.as_deref(),
        Some(["ADVENTURE".into(), "MYSTERY".into()].as_slice())
    );
    let mut confirmation = enrichment_request(
        &preview,
        destination.clone(),
        vec![
            EnrichmentSelection {
                field: ExternalFieldCode::Genres,
                mode: EnrichmentMode::Complement,
            },
            EnrichmentSelection {
                field: ExternalFieldCode::Title,
                mode: EnrichmentMode::Replace,
            },
        ],
    );
    confirmation.saga = Some(crate::discovery::EnrichmentSaga::Create);
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, confirmation, None)
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    assert_eq!(count(&database, "SELECT count(*) FROM library_entry"), 2);
    assert_eq!(
        count(
            &database,
            "SELECT count(*) FROM library_entry WHERE personal_comment = 'Kept after enrichment'"
        ),
        1
    );
    assert_eq!(count(&database, "SELECT count(*) FROM saga_member"), 1);
    let sources = profiles
        .list_external_sources(media.id.clone())
        .await
        .unwrap();
    for source in &sources {
        let genre = source
            .attributions
            .iter()
            .find(|field| field.field == ExternalFieldCode::Genres)
            .unwrap();
        assert!(genre.modified);
    }
    assert!(
        !sources
            .iter()
            .find(|source| source.reference.provider == ExternalProvider::Wikidata)
            .unwrap()
            .attributions
            .iter()
            .any(|item| item.field == ExternalFieldCode::Title)
    );

    let date = "2026-12-20T12:00:00Z".to_owned();
    let snapshot = profiles
        .capture_portable(database.directory.clone(), date.clone())
        .await
        .unwrap();
    let mut bytes = Vec::new();
    snapshot.write(&mut bytes).unwrap();
    assert_eq!(&bytes[8..12], &2_u32.to_be_bytes());
    let restored = TestDatabase::new();
    let restored_profiles = restored.start().unwrap();
    let archive =
        Arc::new(PreparedArchive::prepare(Cursor::new(bytes), &restored.directory).unwrap());
    let review = restored_profiles
        .preview_restore(archive.clone())
        .await
        .unwrap();
    restored_profiles
        .restore_portable(
            archive,
            review,
            ConfirmationLevel::EmptyInstallation,
            restored.directory.clone(),
            date,
        )
        .await
        .unwrap();
    assert_eq!(
        restored_profiles
            .list_external_sources(media.id.clone())
            .await
            .unwrap(),
        sources
    );

    verified.offered.genres = vec!["THRILLER".into()];
    let preview = discovery
        .prepare_preview(&profiles, verified, destination.clone())
        .await
        .unwrap();
    let selections = vec![EnrichmentSelection {
        field: ExternalFieldCode::Genres,
        mode: EnrichmentMode::Replace,
    }];
    assert_eq!(
        discovery
            .confirm_enrichment(
                &profiles,
                enrichment_request(&preview, destination.clone(), selections.clone()),
                None
            )
            .await
            .unwrap(),
        EnrichmentResult::Saved
    );
    let current = profiles.get_media(media.id.clone()).await.unwrap();
    assert_eq!(current.input.genres, ["THRILLER"]);
    assert_eq!(current.input.release_date, PartialDate::from_iso("2003"));
    let sources = profiles.list_external_sources(media.id).await.unwrap();
    let genres: Vec<_> = sources
        .iter()
        .flat_map(|source| {
            source
                .attributions
                .iter()
                .filter(|field| field.field == ExternalFieldCode::Genres)
                .map(|field| (source.reference.provider, field.modified))
        })
        .collect();
    assert_eq!(genres, [(ExternalProvider::Wikidata, false)]);
    assert_eq!(
        discovery
            .confirm_enrichment(
                &profiles,
                enrichment_request(&preview, destination, selections),
                None
            )
            .await
            .unwrap_err(),
        ExternalError::PreviewUnavailable
    );
}

#[tokio::test]
async fn enrichment_refuses_rebound_stale_and_conflicting_references_without_writes() {
    use crate::discovery::enrichment::{EnrichmentMode, EnrichmentSelection};
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let other = profiles
        .create_media(work("Other film", "FILM"))
        .await
        .unwrap();
    let work = profiles.create_media(work("Oldboy", "FILM")).await.unwrap();
    let destination = ExternalDestination::Enrichment(work.id.clone());
    let snapshot = wikidata_film(120);
    let preview = discovery
        .prepare_preview(&profiles, snapshot.clone(), destination.clone())
        .await
        .unwrap();
    let selections = vec![EnrichmentSelection {
        field: ExternalFieldCode::Duration,
        mode: EnrichmentMode::Replace,
    }];
    let rebound = enrichment_request(
        &preview,
        ExternalDestination::Enrichment(other.id),
        selections.clone(),
    );
    assert_eq!(
        discovery
            .confirm_enrichment(&profiles, rebound, None)
            .await
            .unwrap_err(),
        ExternalError::PreviewUnavailable
    );
    let mut edited = work.input;
    edited.description = Some("Intervening manual edit".into());
    profiles
        .update_media(work.id.clone(), edited.clone())
        .await
        .unwrap();
    assert_eq!(
        discovery
            .confirm_enrichment(
                &profiles,
                enrichment_request(&preview, destination.clone(), selections),
                None
            )
            .await
            .unwrap_err(),
        ExternalError::PreviewUnavailable
    );
    assert_eq!(profiles.get_media(work.id).await.unwrap().input, edited);
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );

    let catalog = discovery
        .prepare_preview(&profiles, snapshot.clone(), ExternalDestination::Catalog)
        .await
        .unwrap();
    let mut confirmation = request(&catalog, ExternalDestination::Catalog);
    confirmation.input.title = "An unrelated local title".into();
    let renewed_preview = renewed(
        discovery
            .confirm(&profiles, confirmation.clone(), None)
            .await
            .unwrap(),
        ExternalReconfirmationReason::LocalResolutionChanged,
    );
    confirmation.revision = renewed_preview.revision;
    confirmation.decision = Some(IdentityDecision::SaveDistinct);
    saved(
        discovery
            .confirm(&profiles, confirmation, None)
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    assert_eq!(
        discovery
            .prepare_preview(&profiles, snapshot, destination)
            .await
            .unwrap_err(),
        ExternalError::ReferenceConflict
    );
}

#[tokio::test]
async fn prepared_import_confirms_all_providers_from_verified_snapshots() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let destination = ExternalDestination::Catalog;
    for snapshot in [
        test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
        test_series_preview(serde_json::json!({
            "id": 169, "name": "A series", "status": "Ended", "premiered": "2008-01-20",
            "network": {"name": "AMC"}
        })),
        wikidata_film(120),
    ] {
        let preview = discovery
            .prepare_preview(&profiles, snapshot, destination.clone())
            .await
            .unwrap();
        let confirmation = request(&preview, destination.clone());
        assert_eq!(
            Discovery::default().check_preview(&confirmation),
            Err(ExternalError::PreviewUnavailable)
        );
        let mut tampered = confirmation.clone();
        tampered.edition_id = Some("different-edition".into());
        assert_eq!(
            discovery.check_preview(&tampered),
            Err(ExternalError::PreviewUnavailable)
        );
        let media = saved(
            discovery
                .confirm(&profiles, confirmation.clone(), None)
                .await
                .unwrap(),
            LibraryAddOutcome::Created,
            false,
        );
        assert!(
            profiles
                .list_external_sources(media.id)
                .await
                .unwrap()
                .iter()
                .any(|source| source.reference == preview.reference
                    && source.verified_at.is_some()
                    && source.verified_at
                        == preview
                            .sources
                            .iter()
                            .find(|candidate| candidate.reference == source.reference)
                            .and_then(|candidate| candidate.verified_at.clone())
                    && !source.attributions.is_empty())
        );
        assert_eq!(
            discovery.confirm(&profiles, confirmation, None).await,
            Err(ExternalError::PreviewUnavailable)
        );
    }
}

#[tokio::test]
async fn imported_cover_provenance_matches_snapshot_and_is_cleared_on_replacement() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let destination = ExternalDestination::Catalog;
    let preview = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            destination.clone(),
        )
        .await
        .unwrap();
    let source = &preview.sources[0];
    let provenance = crate::covers::CoverProvenance {
        reference: source.reference.clone(),
        source_url: "https://example.invalid/licensed-cover".into(),
        credit: "Fixture creator".into(),
        rights_policy: "CC0-1.0".into(),
        verified_at: source.verified_at.clone().unwrap(),
    };
    let mut wrong = provenance.clone();
    wrong.reference.external_id = "OL999W".into();
    let confirm = request(&preview, destination);
    assert_eq!(
        discovery
            .confirm(
                &profiles,
                confirm.clone(),
                Some((CoverScope::Shared, cover([128, 0, 0]).from_provider(wrong)))
            )
            .await,
        Err(ExternalError::RightsUnavailable)
    );
    let media = saved(
        discovery
            .confirm(
                &profiles,
                confirm,
                Some((
                    CoverScope::Shared,
                    cover([128, 0, 0]).from_provider(provenance.clone()),
                )),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        true,
    );
    assert_eq!(
        media.shared_cover.as_ref().unwrap().provenance.as_ref(),
        Some(&provenance)
    );
    let replaced = profiles
        .save_media_with_cover(
            Some(media.id),
            media.input,
            CoverChange::Replace(cover([0, 64, 128])),
            None,
        )
        .await
        .unwrap();
    assert!(replaced.shared_cover.unwrap().provenance.is_none());
}

#[tokio::test]
async fn preview_rebinds_offline_without_allowing_a_stale_profile_to_confirm() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let original_destination = ExternalDestination::Library(alpha.clone());
    let preview = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            original_destination.clone(),
        )
        .await
        .unwrap();
    saved(
        discovery
            .confirm(
                &profiles,
                request(&preview, original_destination.clone()),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    let preview = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            original_destination.clone(),
        )
        .await
        .unwrap();
    assert!(preview.resolution.target.as_ref().unwrap().in_my_library);
    let rebind =
        |preview: &ExternalPreview, destination| crate::discovery::ExternalPreviewBinding {
            media_type: crate::catalog::MediaType::Book,
            reference: preview.reference.clone(),
            edition_id: preview.edition_id.clone(),
            revision: preview.revision.clone(),
            preview_token: preview.preview_token.clone(),
            destination,
        };
    let catalog = discovery
        .rebind_preview(&profiles, rebind(&preview, ExternalDestination::Catalog))
        .await
        .unwrap();
    assert!(!catalog.resolution.target.as_ref().unwrap().in_my_library);
    assert_eq!(catalog.offered, preview.offered);
    assert_eq!(catalog.sources, preview.sources);
    assert_eq!(catalog.preview_token, preview.preview_token);
    assert_eq!(
        discovery.check_preview(&request(&preview, original_destination)),
        Err(ExternalError::PreviewUnavailable)
    );

    let beta = create_profile(&profiles, "Beta", Some(alpha.clone())).await;
    assert_eq!(
        discovery
            .rebind_preview(
                &profiles,
                rebind(&catalog, ExternalDestination::Library(beta))
            )
            .await,
        Err(ProfileError::StaleContext.into())
    );
    assert_eq!(
        discovery
            .confirm(
                &profiles,
                request(&catalog, ExternalDestination::Catalog),
                None
            )
            .await,
        Err(ProfileError::StaleContext.into())
    );
}

#[tokio::test]
async fn prepared_import_keeps_snapshot_and_cover_after_reconfirmation_and_rollback() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let destination = ExternalDestination::Library(alpha.clone());
    let preview = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            destination.clone(),
        )
        .await
        .unwrap();
    let mut confirmation = request(&preview, destination.clone());
    confirmation.cover_context = Some(alpha);
    let local = profiles
        .create_media(confirmation.input.clone())
        .await
        .unwrap();
    let personal_cover = || Some((CoverScope::Personal, cover([23, 24, 25])));
    let renewed_preview = renewed(
        discovery
            .confirm(&profiles, confirmation.clone(), personal_cover())
            .await
            .unwrap(),
        ExternalReconfirmationReason::LocalResolutionChanged,
    );
    assert_eq!(renewed_preview.preview_token, preview.preview_token);
    assert_eq!(renewed_preview.resolution.candidates[0].id, local.id);
    confirmation.revision = renewed_preview.revision;
    confirmation.decision = Some(IdentityDecision::Reuse { id: local.id });
    database
        .inspect()
        .execute_batch(
            "CREATE TRIGGER reject_test_cover BEFORE INSERT ON personal_cover
         BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END;",
        )
        .unwrap();
    assert!(
        discovery
            .confirm(&profiles, confirmation.clone(), personal_cover())
            .await
            .is_err()
    );
    assert_eq!(count(&database, "SELECT count(*) FROM library_entry"), 0);
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    database
        .inspect()
        .execute_batch("DROP TRIGGER reject_test_cover")
        .unwrap();
    saved(
        discovery
            .confirm(&profiles, confirmation.clone(), personal_cover())
            .await
            .unwrap(),
        LibraryAddOutcome::Reused,
        true,
    );
    assert_eq!(
        discovery.check_preview(&confirmation),
        Err(ExternalError::PreviewUnavailable)
    );
}

fn request(preview: &ExternalPreview, destination: ExternalDestination) -> ExternalConfirmation {
    let mut input = work(&preview.offered.title, "BOOK");
    input.release_date.clone_from(&preview.offered.release_date);
    input.end_date.clone_from(&preview.offered.end_date);
    if matches!(
        preview.offered.details,
        ExternalOfferedDetails::Series { .. }
    ) {
        input.genres.clone_from(&preview.offered.genres);
    }
    input
        .original_title
        .clone_from(&preview.offered.original_title);
    input.release_state = preview.offered.release_state;
    input.details = match &preview.offered.details {
        ExternalOfferedDetails::Book {
            authors,
            edition,
            page_count,
        } => MediaDetails::Book {
            authors: authors.clone(),
            edition: edition.clone(),
            page_count: *page_count,
        },
        ExternalOfferedDetails::Series {
            seasons_count,
            episodes_count,
        } => MediaDetails::Series {
            seasons_count: *seasons_count,
            episodes_count: *episodes_count,
            creators: Vec::new(),
            episode_duration: None,
        },
        ExternalOfferedDetails::Film {
            directors,
            duration,
            ..
        } => MediaDetails::Film {
            directors: directors.clone(),
            duration: *duration,
        },
        _ => panic!("Unexpected media type in transaction fixture"),
    };
    ExternalConfirmation {
        media_type: input.details.media_type(),
        reference: preview.reference.clone(),
        edition_id: preview.edition_id.clone(),
        revision: preview.revision.clone(),
        preview_token: preview.preview_token.clone(),
        input,
        destination,
        expected_media_id: preview
            .resolution
            .target
            .as_ref()
            .map(|target| target.id.clone()),
        decision: None,
        saga_id: None,
        sagas: Default::default(),
        cover_context: None,
    }
}

fn wikidata_film(duration: i32) -> VerifiedPreview {
    let reference = ExternalReference {
        provider: ExternalProvider::Wikidata,
        namespace: ExternalNamespace::Item,
        external_id: "Q475693".into(),
    };
    let url = reference.public_url().unwrap();
    let offered = ExternalOfferedFields {
        title: "Oldboy".into(),
        original_title: None,
        release_date: PartialDate::from_iso("2003-11-21"),
        end_date: None,
        release_state: None,
        genres: vec![],
        details: ExternalOfferedDetails::Film {
            directors: vec!["Park Chan-wook".into()],
            duration: Some(duration),
            suggested_saga: None,
        },
    };
    let attributions = offered
        .values()
        .map(|(field, _)| ExternalAttribution {
            field,
            source_url: url.clone(),
            rights_policy: "CC0-1.0".into(),
            credit: "Wikidata".into(),
            modified: false,
        })
        .collect();
    VerifiedPreview {
        media_type: crate::catalog::MediaType::Film,
        reference: reference.clone(),
        edition_id: None,
        offered,
        first_publish_year: Some(2003),
        sources: vec![ExternalSource {
            reference,
            canonical_url: url,
            verified_at: None,
            attributions,
        }],
    }
}

#[tokio::test]
async fn wikidata_import_reconfirms_changes_and_tracks_retained_film_fields() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let preview = profiles
        .resolve_external(wikidata_film(120), ExternalDestination::Catalog)
        .await
        .unwrap();
    let updated = renewed(
        profiles
            .confirm_external(
                request(&preview, ExternalDestination::Catalog),
                wikidata_film(119),
                None,
            )
            .await
            .unwrap(),
        ExternalReconfirmationReason::ProviderChanged,
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    let media = saved(
        profiles
            .confirm_external(
                request(&updated, ExternalDestination::Catalog),
                wikidata_film(119),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    let mut edit = media.input;
    let MediaDetails::Film {
        ref mut duration, ..
    } = edit.details
    else {
        unreachable!()
    };
    *duration = Some(120);
    profiles.update_media(media.id.clone(), edit).await.unwrap();
    let sources = profiles.list_external_sources(media.id).await.unwrap();
    assert_eq!(sources[0].reference, updated.reference);
    assert!(fields(&sources).contains(&(ExternalFieldCode::Director, false)));
    assert!(fields(&sources).contains(&(ExternalFieldCode::Duration, true)));
}

#[tokio::test]
async fn provider_saga_matching_creates_reuses_and_rechecks_ambiguity_without_writes() {
    use crate::profiles::foundation::SagaChange;
    use uuid::Uuid;

    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let mut verified = wikidata_film(120);
    let ExternalOfferedDetails::Film { suggested_saga, .. } = &mut verified.offered.details else {
        unreachable!();
    };
    *suggested_saga = Some("  Les Marées ".into());
    let destination = ExternalDestination::Catalog;
    let preview = profiles
        .resolve_external(verified.clone(), destination.clone())
        .await
        .unwrap();
    assert!(profiles.list_sagas(None, None).await.unwrap().is_empty());
    let mut initial = request(&preview, destination.clone());
    initial.sagas.create = Some("Les Marées".into());
    let work = saved(
        profiles
            .confirm_external(initial, verified.clone(), None)
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    let work_id = Uuid::parse_str(&work.id).unwrap();
    let first = &profiles.list_sagas(Some(work_id), None).await.unwrap()[0];
    assert_eq!(first.name, "Les Marées");
    assert_eq!(count(&database, "SELECT count(*) FROM saga"), 1);
    let preview = profiles
        .resolve_external(verified.clone(), destination.clone())
        .await
        .unwrap();
    let _ = profiles
        .confirm_external(
            request(&preview, destination.clone()),
            verified.clone(),
            None,
        )
        .await
        .unwrap();
    assert_eq!(count(&database, "SELECT count(*) FROM saga_member"), 1);

    let homonym = Uuid::new_v4();
    profiles
        .change_saga(SagaChange::Create {
            id: homonym,
            name: "LES  MARE\u{301}ES".into(),
        })
        .await
        .unwrap();
    let preview = profiles
        .resolve_external(verified.clone(), destination.clone())
        .await
        .unwrap();
    let mut confirmation = request(&preview, destination);
    let result = profiles
        .confirm_external(confirmation.clone(), verified.clone(), None)
        .await
        .unwrap();
    let ExternalConfirmationResult::ChooseSaga { candidates } = result else {
        panic!("Expected two normalized matches");
    };
    assert_eq!(candidates.len(), 2);
    assert_eq!(count(&database, "SELECT count(*) FROM saga_member"), 1);
    confirmation.saga_id = Some(homonym.to_string());
    let _ = profiles
        .confirm_external(confirmation.clone(), verified.clone(), None)
        .await
        .unwrap();
    assert_eq!(
        profiles
            .list_sagas(Some(work_id), None)
            .await
            .unwrap()
            .len(),
        2
    );
    profiles
        .change_saga(SagaChange::Rename {
            saga: homonym,
            name: "Renamed".into(),
        })
        .await
        .unwrap();
    let refreshed = profiles
        .confirm_external(confirmation, verified, None)
        .await
        .unwrap();
    let ExternalConfirmationResult::ChooseSaga { candidates } = refreshed else {
        panic!("A stale explicit choice must not attach a different saga");
    };
    assert_eq!(candidates.len(), 1);
    assert_eq!(candidates[0].id, first.id);
}

#[tokio::test]
async fn series_preview_resolves_the_dated_work_and_keeps_reuse_unattributed() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let fixture = || {
        test_series_preview(serde_json::json!({
            "id": 169, "name": "A series", "status": "Ended", "premiered": "2008-01-20",
            "network": {"name": "AMC"}
        }))
    };
    let mut existing = work("A series", "SERIES");
    existing.release_date = PartialDate::from_iso("2008-01-20");
    let media = profiles.create_media(existing.clone()).await.unwrap();
    let preview = profiles
        .resolve_external(fixture(), ExternalDestination::Catalog)
        .await
        .unwrap();
    assert_eq!(preview.resolution.candidates[0].id, media.id);
    let request = choose_reuse(
        &profiles,
        &preview,
        ExternalDestination::Catalog,
        fixture(),
        &media.id,
    )
    .await;
    saved(
        profiles
            .confirm_external(request, fixture(), None)
            .await
            .unwrap(),
        LibraryAddOutcome::Reused,
        false,
    );
    let sources = profiles
        .list_external_sources(media.id.clone())
        .await
        .unwrap();
    assert_eq!(sources.len(), 1);
    assert!(sources[0].attributions.is_empty());
    assert_eq!(profiles.get_media(media.id).await.unwrap().input, existing);
}

async fn choose_reuse(
    profiles: &Profiles,
    preview: &ExternalPreview,
    destination: ExternalDestination,
    verified: VerifiedPreview,
    id: &str,
) -> ExternalConfirmation {
    let mut confirmation = request(preview, destination);
    let next = renewed(
        profiles
            .confirm_external(confirmation.clone(), verified, None)
            .await
            .unwrap(),
        ExternalReconfirmationReason::LocalResolutionChanged,
    );
    confirmation.revision = next.revision;
    confirmation.decision = Some(IdentityDecision::Reuse { id: id.into() });
    confirmation
}

fn saved(result: ExternalConfirmationResult, expected: LibraryAddOutcome, applied: bool) -> Media {
    match result {
        ExternalConfirmationResult::Saved {
            media,
            outcome,
            cover_applied,
        } => {
            assert_eq!(outcome, expected);
            assert_eq!(cover_applied, applied);
            *media
        }
        other => panic!("Expected a saved work, got {other:?}"),
    }
}

fn renewed(
    result: ExternalConfirmationResult,
    expected: ExternalReconfirmationReason,
) -> ExternalPreview {
    match result {
        ExternalConfirmationResult::Reconfirm { preview, reason } => {
            assert_eq!(reason, expected);
            *preview
        }
        other => panic!("Expected renewed confirmation, got {other:?}"),
    }
}

fn fields(sources: &[ExternalSource]) -> Vec<(ExternalFieldCode, bool)> {
    sources
        .iter()
        .flat_map(|source| {
            source
                .attributions
                .iter()
                .map(|attribution| (attribution.field, attribution.modified))
        })
        .collect()
}

fn count(database: &TestDatabase, query: &str) -> i64 {
    database
        .inspect()
        .query_row(query, [], |row| row.get(0))
        .unwrap()
}

async fn catalog_preview(
    profiles: &Profiles,
    id: &str,
    title: &str,
    edition: Option<&str>,
) -> ExternalPreview {
    profiles
        .resolve_external(
            test_preview(id, title, edition),
            ExternalDestination::Catalog,
        )
        .await
        .unwrap()
}

async fn create_profile(
    profiles: &Profiles,
    name: &str,
    expected: Option<ProfileContext>,
) -> ProfileContext {
    profiles
        .create(name.into(), expected)
        .await
        .unwrap()
        .active
        .unwrap()
}

#[tokio::test]
async fn catalog_import_persists_retained_facts_and_latches_edits_offline() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let preview = catalog_preview(&profiles, WORK_ID, TITLE, Some(EDITION_ID)).await;
    assert!(preview.resolution.target.is_none());
    assert_eq!(preview.resolution.new_references.len(), 2);
    assert_eq!(preview.first_publish_year, Some(1980));
    assert_eq!(count(&database, "SELECT count(*) FROM media"), 0);
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );

    let mut confirmation = request(&preview, ExternalDestination::Catalog);
    let MediaDetails::Book { authors, .. } = &mut confirmation.input.details else {
        unreachable!()
    };
    *authors = vec!["A locally edited author".into()];
    let media = saved(
        profiles
            .confirm_external(
                confirmation,
                test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
                Some((CoverScope::Shared, cover([120, 45, 98]))),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        true,
    );
    assert!(media.shared_cover.is_some());
    assert!(!media.referenced_by_library);
    assert_eq!(media.input.release_date, PartialDate::from_iso("1980"));
    assert_eq!(media.input.description.as_deref(), Some("Original"));
    assert_eq!(media.input.genres, ["SCI-FI"]);
    profiles.shutdown().unwrap();

    let profiles = database.start().unwrap();
    let sources = profiles
        .list_external_sources(media.id.clone())
        .await
        .unwrap();
    assert_eq!(sources.len(), 2);
    assert_eq!(
        sources[0].canonical_url,
        "https://openlibrary.org/works/OL23W"
    );
    assert_eq!(
        sources[1].canonical_url,
        "https://openlibrary.org/books/OL55M"
    );
    assert!(sources.iter().all(|source| {
        source
            .verified_at
            .as_ref()
            .is_some_and(|date| date.ends_with('Z'))
    }));
    assert!(
        sources.iter().all(
            |source| source
                .attributions
                .iter()
                .all(|attribute| attribute.source_url == source.canonical_url
                    && attribute.credit == "Open Library"
                    && attribute.rights_policy == "LicenseRef-OpenLibrary-Factual-Metadata")
        )
    );
    assert_eq!(
        fields(&sources),
        [
            (ExternalFieldCode::ReleaseDate, false),
            (ExternalFieldCode::Title, false),
            (ExternalFieldCode::Edition, false),
            (ExternalFieldCode::PageCount, false)
        ]
    );
    let mut edited = media.input.clone();
    edited.title = "An edited local title".into();
    let MediaDetails::Book { page_count, .. } = &mut edited.details else {
        unreachable!()
    };
    *page_count = None;
    profiles
        .update_media(media.id.clone(), edited)
        .await
        .unwrap();
    profiles
        .update_media(media.id.clone(), media.input)
        .await
        .unwrap();
    let after = profiles.list_external_sources(media.id).await.unwrap();
    assert_eq!(
        fields(&after),
        [
            (ExternalFieldCode::ReleaseDate, false),
            (ExternalFieldCode::Title, true),
            (ExternalFieldCode::Edition, false),
            (ExternalFieldCode::PageCount, true)
        ]
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn library_reuse_preserves_shared_metadata_and_only_covers_new_personal_entries() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let mut provider_title = work(TITLE, "BOOK");
    provider_title.title = TITLE.to_uppercase();
    let local = profiles
        .save_media_with_cover(
            None,
            provider_title,
            CoverChange::Replace(cover([120, 45, 98])),
            Some(alpha.clone()),
        )
        .await
        .unwrap();
    let destination = ExternalDestination::Library(alpha.clone());
    let preview = profiles
        .resolve_external(test_preview(WORK_ID, TITLE, None), destination.clone())
        .await
        .unwrap();
    let target = &preview.resolution.candidates[0];
    assert_eq!(target.id, local.id);
    assert!(!target.in_my_library);
    let confirmation = choose_reuse(
        &profiles,
        &preview,
        destination.clone(),
        test_preview(WORK_ID, TITLE, None),
        &local.id,
    )
    .await;
    let media = saved(
        profiles
            .confirm_external(
                confirmation.clone(),
                test_preview(WORK_ID, TITLE, None),
                Some((CoverScope::Personal, cover([31, 123, 86]))),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Reused,
        true,
    );
    assert_eq!(media.input, local.input);
    assert_eq!(media.shared_cover, local.shared_cover);
    assert!(media.personal_cover.is_some());
    let linked = profiles
        .resolve_external(test_preview(WORK_ID, TITLE, None), destination.clone())
        .await
        .unwrap();
    let repeated = saved(
        profiles
            .confirm_external(
                request(&linked, destination),
                test_preview(WORK_ID, TITLE, None),
                Some((CoverScope::Personal, cover([80, 53, 73]))),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::AlreadyPresent,
        false,
    );
    assert_eq!(repeated, media);

    let beta = create_profile(&profiles, "Beta", Some(alpha.clone())).await;
    let beta_destination = ExternalDestination::Library(beta);
    let beta_preview = profiles
        .resolve_external(
            test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
            beta_destination.clone(),
        )
        .await
        .unwrap();
    assert_eq!(beta_preview.resolution.new_references.len(), 1);
    assert!(
        !beta_preview
            .resolution
            .target
            .as_ref()
            .unwrap()
            .in_my_library
    );
    let second = saved(
        profiles
            .confirm_external(
                request(&beta_preview, beta_destination),
                test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
                Some((CoverScope::Shared, cover([23, 24, 25]))),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Reused,
        false,
    );
    assert_eq!(second.id, local.id);
    assert_eq!(second.input, local.input);
    assert_eq!(second.shared_cover, local.shared_cover);
    assert!(second.in_my_library);
    assert!(second.personal_cover.is_none());
    let sources = profiles.list_external_sources(local.id).await.unwrap();
    assert_eq!(sources.len(), 2);
    assert!(fields(&sources).is_empty());
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn provider_changes_and_ineligible_rights_leave_the_database_untouched() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let preview = catalog_preview(&profiles, WORK_ID, TITLE, Some(EDITION_ID)).await;
    let duplicate = catalog_preview(&profiles, WORK_ID, TITLE, Some(EDITION_ID)).await;
    assert_eq!(preview.revision, duplicate.revision);
    let (provider_revision, local_revision) = preview.revision.split_once('.').unwrap();
    for digest in [provider_revision, local_revision] {
        assert_eq!(digest.len(), 64);
        assert!(digest.bytes().all(|byte| byte.is_ascii_hexdigit()));
    }
    let mut confirmation = request(&preview, ExternalDestination::Catalog);
    confirmation.input.title = "User-edited draft".into();
    let changed = renewed(
        profiles
            .confirm_external(
                confirmation.clone(),
                test_preview(WORK_ID, "Changed upstream", Some(EDITION_ID)),
                None,
            )
            .await
            .unwrap(),
        ExternalReconfirmationReason::ProviderChanged,
    );
    assert_ne!(changed.revision, preview.revision);
    assert_eq!(changed.offered.title, "Changed upstream");
    assert_eq!(confirmation.input.title, "User-edited draft");
    assert_eq!(count(&database, "SELECT count(*) FROM media"), 0);
    let mut forbidden = test_preview(WORK_ID, TITLE, Some(EDITION_ID));
    forbidden.sources[1].attributions[0].rights_policy = "Prohibited".into();
    assert_eq!(
        profiles
            .confirm_external(confirmation, forbidden, None)
            .await,
        Err(ExternalError::RightsUnavailable)
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn concurrent_creation_requires_review_when_the_target_changes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let destination = ExternalDestination::Library(alpha);
    let preview = profiles
        .resolve_external(test_preview(WORK_ID, TITLE, None), destination.clone())
        .await
        .unwrap();
    let confirmation = request(&preview, destination.clone());
    let (a, b) = tokio::join!(
        profiles.confirm_external(
            confirmation.clone(),
            test_preview(WORK_ID, TITLE, None),
            None
        ),
        profiles.confirm_external(
            confirmation.clone(),
            test_preview(WORK_ID, TITLE, None),
            None
        ),
    );
    let (first, second) = (a.unwrap(), b.unwrap());
    let (first, second) = if matches!(first, ExternalConfirmationResult::Saved { .. }) {
        (first, second)
    } else {
        (second, first)
    };
    let created = saved(first, LibraryAddOutcome::Created, false);
    let changed = renewed(second, ExternalReconfirmationReason::LocalResolutionChanged);
    assert_eq!(changed.resolution.target.as_ref().unwrap().id, created.id);
    assert_ne!(changed.revision, preview.revision);
    assert!(changed.resolution.new_references.is_empty());
    assert_eq!(count(&database, "SELECT count(*) FROM library_entry"), 1);
    let repeated = saved(
        profiles
            .confirm_external(
                request(&changed, destination),
                test_preview(WORK_ID, TITLE, None),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::AlreadyPresent,
        false,
    );
    assert_eq!(created, repeated);
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn verified_owners_take_precedence_over_homonyms_and_conflicting_references_fail() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let preview = catalog_preview(&profiles, WORK_ID, TITLE, Some(EDITION_ID)).await;
    let first = saved(
        profiles
            .confirm_external(
                request(&preview, ExternalDestination::Catalog),
                test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    let mut other = work(TITLE, "BOOK");
    other.release_date = PartialDate::from_iso("2000-01-02");
    let action = IdentityAction::CreateCatalog;
    assert_eq!(
        profiles.create_media(other.clone()).await,
        Err(CatalogError::ReviewRequired)
    );
    let review = profiles
        .review_identity(action.clone(), other.clone(), None)
        .await
        .unwrap();
    let second = profiles
        .confirm_identity(
            action,
            other.clone(),
            None,
            review.token,
            IdentityDecision::SaveDistinct,
            None,
        )
        .await
        .unwrap();
    assert_ne!(first.id, second.id);

    let linked = catalog_preview(&profiles, WORK_ID, TITLE, Some(EDITION_ID)).await;
    let mut confirmation = request(&linked, ExternalDestination::Catalog);
    confirmation.input = other;
    let reused = saved(
        profiles
            .confirm_external(
                confirmation,
                test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Reused,
        false,
    );
    assert_eq!(reused.id, first.id);
    assert_eq!(reused.input, first.input);

    let alternate = catalog_preview(&profiles, "OL24W", TITLE, None).await;
    let alternate_verified = test_preview("OL24W", TITLE, None);
    let confirmation = choose_reuse(
        &profiles,
        &alternate,
        ExternalDestination::Catalog,
        alternate_verified.clone(),
        &second.id,
    )
    .await;
    assert_eq!(
        saved(
            profiles
                .confirm_external(confirmation, alternate_verified, None)
                .await
                .unwrap(),
            LibraryAddOutcome::Reused,
            false,
        )
        .id,
        second.id
    );
    let conflict = profiles
        .resolve_external(
            test_preview("OL24W", TITLE, Some(EDITION_ID)),
            ExternalDestination::Catalog,
        )
        .await;
    assert_eq!(conflict, Err(ExternalError::ReferenceConflict));
    assert_eq!(
        profiles
            .list_external_sources(first.id)
            .await
            .unwrap()
            .len(),
        2
    );
    assert_eq!(
        profiles
            .list_external_sources(second.id)
            .await
            .unwrap()
            .len(),
        1
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn library_and_catalog_cover_confirmations_reject_a_b_a_context_changes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let discovery = Discovery::default();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let destination = ExternalDestination::Library(alpha.clone());
    let library = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            destination.clone(),
        )
        .await
        .unwrap();
    let catalog = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            ExternalDestination::Catalog,
        )
        .await
        .unwrap();
    let beta = create_profile(&profiles, "Beta", Some(alpha.clone())).await;
    let again = profiles
        .select(alpha.profile_id.clone(), Some(beta))
        .await
        .unwrap()
        .active
        .unwrap();
    assert_eq!(alpha.profile_id, again.profile_id);
    assert_ne!(alpha.generation, again.generation);
    let stale = Err(ExternalError::Catalog(CatalogError::Storage(
        ProfileError::StaleContext,
    )));
    assert_eq!(
        discovery
            .confirm(&profiles, request(&library, destination), None)
            .await,
        stale
    );
    let mut catalog_request = request(&catalog, ExternalDestination::Catalog);
    catalog_request.cover_context = Some(alpha);
    assert_eq!(
        discovery
            .confirm(
                &profiles,
                catalog_request.clone(),
                Some((CoverScope::Shared, cover([23, 24, 25])))
            )
            .await,
        stale
    );
    assert_eq!(count(&database, "SELECT count(*) FROM media"), 0);
    assert_eq!(
        discovery.confirm(&profiles, catalog_request, None).await,
        stale
    );
    let refreshed = discovery
        .prepare_preview(
            &profiles,
            test_preview(WORK_ID, TITLE, None),
            ExternalDestination::Catalog,
        )
        .await
        .unwrap();
    saved(
        discovery
            .confirm(
                &profiles,
                request(&refreshed, ExternalDestination::Catalog),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn late_transaction_failure_rolls_back_the_work_sources_cover_and_entry() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    database
        .inspect()
        .execute_batch(
            "CREATE TRIGGER reject_test_cover BEFORE INSERT ON personal_cover
         BEGIN SELECT RAISE(ABORT, 'Test cover failure'); END;",
        )
        .unwrap();
    let destination = ExternalDestination::Library(alpha);
    let preview = profiles
        .resolve_external(
            test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
            destination.clone(),
        )
        .await
        .unwrap();
    let mut confirmation = request(&preview, destination);
    confirmation.sagas.create = Some("A saga created within the transaction".into());
    let failed = profiles
        .confirm_external(
            confirmation.clone(),
            test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
            Some((CoverScope::Personal, cover([40, 50, 60]))),
        )
        .await;
    assert_eq!(
        failed,
        Err(ExternalError::Catalog(CatalogError::Storage(
            ProfileError::Internal
        )))
    );
    for query in [
        "SELECT count(*) FROM media",
        "SELECT count(*) FROM media_genre",
        "SELECT count(*) FROM external_reference",
        "SELECT count(*) FROM field_attribution",
        "SELECT count(*) FROM library_entry",
        "SELECT count(*) FROM personal_cover",
        "SELECT count(*) FROM saga",
        "SELECT count(*) FROM saga_member",
    ] {
        assert_eq!(count(&database, query), 0, "{query}");
    }
    database
        .inspect()
        .execute_batch("DROP TRIGGER reject_test_cover;")
        .unwrap();
    saved(
        profiles
            .confirm_external(
                confirmation,
                test_preview(WORK_ID, TITLE, Some(EDITION_ID)),
                Some((CoverScope::Personal, cover([40, 50, 60]))),
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        true,
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn library_and_profile_removals_preserve_shared_sources_and_work_deletion_cascades() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    let alpha = create_profile(&profiles, "Alpha", None).await;
    let destination = ExternalDestination::Library(alpha.clone());
    let preview = profiles
        .resolve_external(test_preview(WORK_ID, TITLE, None), destination.clone())
        .await
        .unwrap();
    let imported = saved(
        profiles
            .confirm_external(
                request(&preview, destination),
                test_preview(WORK_ID, TITLE, None),
                None,
            )
            .await
            .unwrap(),
        LibraryAddOutcome::Created,
        false,
    );
    assert_eq!(
        profiles.delete_media(imported.id.clone()).await,
        Err(CatalogError::MediaReferenced)
    );
    let id = imported.id;
    let entry = imported.my_tracking.unwrap().entry_id;
    profiles
        .remove_from_library(entry, alpha.clone())
        .await
        .unwrap();
    assert_eq!(
        profiles
            .list_external_sources(id.clone())
            .await
            .unwrap()
            .len(),
        1
    );
    profiles
        .add_to_library(id.clone(), alpha.clone())
        .await
        .unwrap();
    let beta = create_profile(&profiles, "Beta", Some(alpha.clone())).await;
    profiles
        .delete(alpha.profile_id, Some(beta), true)
        .await
        .unwrap();
    assert_eq!(
        profiles
            .list_external_sources(id.clone())
            .await
            .unwrap()
            .len(),
        1
    );
    profiles.delete_media(id.clone()).await.unwrap();
    assert_eq!(
        profiles.list_external_sources(id).await,
        Err(CatalogError::MissingMedia)
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_reference"),
        0
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM field_attribution"),
        0
    );
    profiles.shutdown().unwrap();
}

#[tokio::test]
async fn v6_database_is_rejected_without_writing_any_bytes() {
    let database = TestDatabase::new();
    let profiles = database.start().unwrap();
    create_profile(&profiles, "Preserved", None).await;
    profiles
        .create_media(work("Preserved local history", "BOOK"))
        .await
        .unwrap();
    profiles.shutdown().unwrap();
    database
        .inspect()
        .execute_batch(
            "DROP TABLE field_attribution; DROP TABLE external_reference; PRAGMA user_version = 6;",
        )
        .unwrap();
    let before = std::fs::read(&database.path).unwrap();
    assert!(matches!(database.start(), Err(ProfileError::Incompatible)));
    assert_eq!(std::fs::read(&database.path).unwrap(), before);
    assert_eq!(
        count(
            &database,
            "SELECT count(*) FROM media WHERE title = 'Preserved local history'"
        ),
        1
    );
}
