mod covers;
#[cfg(desktop)]
mod desktop;
mod discovery_preferences;
mod external;
mod external_links;
mod portability;
mod provider_credentials;
mod storage;

use std::{io::Write, sync::Arc};

use tauri::{Manager, WebviewWindowBuilder};

use crate::contracts::{
    AppVersion, CreateProfileRequest, DeleteProfileRequest, IpcError, Profile, ProfileContext,
    ProfileState, SelectProfileRequest,
};
use covers::{CoverState, active_context, consume, resolve_edit};
use vault_core::profiles::{ProfileError, Profiles};

fn parse_request<T: serde::de::DeserializeOwned>(value: serde_json::Value) -> Result<T, IpcError> {
    serde_json::from_value(value).map_err(|_| IpcError::InvalidRequest)
}

fn parse_dashboard_request(
    value: serde_json::Value,
) -> Result<crate::contracts::GetDashboardRequest, IpcError> {
    let request: crate::contracts::GetDashboardRequest = parse_request(value)?;
    if !vault_core::catalog::DASHBOARD_LIMIT.contains(&request.limit) {
        return Err(IpcError::InvalidRequest);
    }
    Ok(request)
}

#[cfg(test)]
mod ipc_tests {
    use super::*;

    #[test]
    fn dashboard_request_requires_a_profile_context_and_bounded_limit() {
        let expected = serde_json::json!({"profile_id": "profile", "generation": "1"});
        let valid =
            parse_dashboard_request(serde_json::json!({"expected": expected.clone(), "limit": 12}))
                .unwrap_or_else(|_| panic!("valid dashboard context"));
        assert_eq!(valid.expected.profile_id, "profile");
        assert_eq!(valid.limit, 12);
        for invalid in [
            serde_json::json!({}),
            serde_json::json!({"expected": expected}),
            serde_json::json!({"expected": null, "limit": 3}),
            serde_json::json!({"expected": expected, "limit": 3, "profile_id": "other"}),
            serde_json::json!({"expected": expected, "limit": 0}),
            serde_json::json!({"expected": expected, "limit": 13}),
            serde_json::json!({"expected": expected, "limit": -1}),
            serde_json::json!({"expected": expected, "limit": 2.5}),
        ] {
            assert!(matches!(
                parse_dashboard_request(invalid),
                Err(IpcError::InvalidRequest)
            ));
        }
    }

    #[test]
    fn library_add_outcomes_and_catalog_reference_flags_match_wire_contract() {
        use vault_core::catalog::{LibraryAddOutcome, LibraryAddResult, Media as CoreMedia};

        let media: CoreMedia = serde_json::from_value(serde_json::json!({
            "id": "work",
            "created_at": "2026-01-01T00:00:00.000Z",
            "input": {
                "title": "Dune",
                "description": null,
                "release_date": null,
                "end_date": null,
                "release_state": "COMPLETE",
                "genres": [],
                "details": { "media_type": "MANGA", "format": "SERIES" }
            },
            "in_my_library": true,
            "referenced_by_library": true,
            "average_rating_hundredths": 875,
            "my_tracking": {
                "entry_id": "entry",
                "status": "IN_PROGRESS",
                "progress": {"kind":"chapter","chapter":245},
                "rating_half_points": 17,
                "personal_comment": "A line\nAnother 🍿"
            }
        }))
        .unwrap();
        for (outcome, code) in [
            (LibraryAddOutcome::Created, "created"),
            (LibraryAddOutcome::Reused, "reused"),
            (LibraryAddOutcome::AlreadyPresent, "already_present"),
        ] {
            let result: crate::contracts::LibraryAddResult = convert(LibraryAddResult {
                media: media.clone(),
                outcome,
                cover_applied: false,
            })
            .unwrap_or_else(|_| panic!("compatible library result"));
            let json = serde_json::to_value(result).unwrap();
            assert_eq!(json["outcome"], code);
            assert_eq!(json["media"]["in_my_library"], true);
            assert_eq!(json["media"]["referenced_by_library"], true);
            assert_eq!(json["media"]["average_rating_hundredths"], 875);
            assert_eq!(
                json["media"]["my_tracking"],
                serde_json::json!({
                    "entry_id": "entry",
                    "status": "IN_PROGRESS",
                    "progress": {"kind":"chapter","chapter":245},
                    "rating_half_points": 17,
                "personal_comment": "A line\nAnother 🍿"
                })
            );
        }
        let error = map_catalog_error(CatalogError::MediaReferenced);
        assert_eq!(
            serde_json::to_value(error).unwrap(),
            serde_json::json!({"code": "media_referenced"})
        );
    }

    #[test]
    fn library_requests_require_an_active_context_and_exclude_a_target_profile() {
        let valid = serde_json::json!({
            "id": "work",
            "expected": { "profile_id": "profile", "generation": "42" }
        });
        let request: LibraryMediaRequest =
            parse_request(valid.clone()).unwrap_or_else(|_| panic!("valid context"));
        assert_eq!(request.expected.generation, "42");
        assert!(parse_request::<LibraryMediaRequest>(serde_json::json!({"id": "work"})).is_err());
        let mut extra = valid;
        extra["profile_id"] = serde_json::json!("another-profile");
        assert!(parse_request::<LibraryMediaRequest>(extra).is_err());
    }

    #[test]
    fn tracking_mutation_wire_contract_requires_explicit_changes() {
        use serde_json::json;
        use vault_core::catalog::{TrackingChange as CoreChange, TrackingProgress};

        let parse = |change| {
            parse_request::<UpdateLibraryTrackingRequest>(json!({
                "entry_id": "entry",
                "expected": { "profile_id": "profile", "generation": "42" },
                "change": change
            }))
        };
        let valid = parse(json!({
            "kind": "progress",
            "progress": { "kind": "episode", "season": 2, "episode": 5 }
        }))
        .unwrap_or_else(|_| panic!("valid episode progression"));
        let change: CoreChange = convert(valid.change).unwrap_or_else(|_| panic!("valid core DTO"));
        assert_eq!(
            change,
            CoreChange::Progress {
                progress: Some(TrackingProgress::Episode {
                    season: 2,
                    episode: 5
                })
            }
        );
        assert!(parse(json!({ "kind": "rating", "rating_half_points": null })).is_ok());
        assert!(parse(json!({ "kind": "progress", "progress": null })).is_ok());
        let comment = "A line\nAnother 🍿";
        let valid = parse(json!({ "kind": "comment", "personal_comment": comment }))
            .unwrap_or_else(|_| panic!("valid multiline comment"));
        let change: CoreChange =
            convert(valid.change).unwrap_or_else(|_| panic!("valid core comment"));
        assert_eq!(
            change,
            CoreChange::Comment {
                personal_comment: Some(comment.into())
            }
        );
        assert!(parse(json!({ "kind": "comment", "personal_comment": null })).is_ok());
        assert!(parse(json!({ "kind": "comment" })).is_err());
        for invalid in [
            json!({ "kind": "rating" }),
            json!({ "kind": "progress" }),
            json!({ "kind": "rating", "rating_half_points": 2.5 }),
            json!({ "kind": "status", "status": "FINISHED", "rating_half_points": null }),
            json!({ "kind": "progress", "progress": { "kind": "episode", "season": 2 } }),
            json!({ "kind": "progress", "progress": { "kind": "page", "page": 2147483648i64 } }),
        ] {
            assert!(parse(invalid.clone()).is_err(), "{invalid}");
        }
    }

    #[test]
    fn catalog_wire_contract_round_trips_and_rejects_bad_values_safely() {
        let mut input = serde_json::json!({"input":{
            "title": "A", "original_title": "A original", "description": null,
            "release_date": {"precision": "month", "year": 2026, "month": 12},
            "end_date": null, "release_state": null, "genres": [],
            "details": {"media_type": "FILM", "directors": ["First", "Second"], "duration": 90}
        }});
        let parsed: CreateMediaRequest =
            parse_request(input.clone()).unwrap_or_else(|_| panic!("valid request"));
        let core: vault_core::catalog::MediaInput =
            convert(parsed.input).unwrap_or_else(|_| panic!("compatible DTO"));
        assert_eq!(serde_json::to_value(core).unwrap(), input["input"]);
        input["input"]["details"]["network"] = serde_json::json!("Rejected old field");
        assert!(parse_request::<CreateMediaRequest>(input).is_err());
        let invalid = serde_json::json!({"id":"PRIVATE_SENTINEL", "extra":"PRIVATE_SENTINEL"});
        let err = match parse_request::<MediaIdRequest>(invalid) {
            Ok(_) => panic!("unexpected request"),
            Err(e) => e,
        };
        assert_eq!(
            serde_json::to_string(&err).unwrap(),
            r#"{"code":"invalid_request"}"#
        );
    }
    #[test]
    fn cover_requests_accept_replacement_without_sharing_confirmation() {
        use crate::contracts::{CoverEdit, LibraryCreationCover};
        use serde_json::json;

        assert!(
            parse_request::<CoverReplacement>(json!({
                "kind": "replace", "token": "prepared"
            }))
            .is_ok()
        );
        assert!(
            parse_request::<CoverEdit>(json!({
                "kind": "replace", "token": "prepared"
            }))
            .is_ok()
        );
        assert!(
            parse_request::<LibraryCreationCover>(json!({
                "scope": "shared", "token": "prepared"
            }))
            .is_ok()
        );
        assert!(
            parse_request::<CoverEdit>(json!({
                "kind": "replace", "token": "prepared", "profile_id": "other"
            }))
            .is_err()
        );
    }

    #[test]
    fn identity_cover_wire_rejects_unknown_fields() {
        use crate::contracts::ConfirmIdentityCover;
        use serde_json::json;
        assert!(
            parse_request::<ConfirmIdentityCover>(
                json!({"kind":"catalog", "cover":{"kind":"remove"}})
            )
            .is_ok()
        );
        assert!(
            parse_request::<ConfirmIdentityCover>(
                json!({"kind":"library", "cover":{"token":"prepared", "scope":"personal"}})
            )
            .is_ok()
        );
        assert!(
            parse_request::<ConfirmIdentityCover>(
                json!({"kind":"catalog", "cover":{"kind":"remove"}, "extra":true})
            )
            .is_err()
        );
    }

    #[test]
    fn invalid_arguments_do_not_expose_values() {
        let input =
            serde_json::json!({"profile_id":"id", "expected":null, "confirmed":"PRIVATE_SENTINEL"});
        let error = match parse_request::<DeleteProfileRequest>(input) {
            Ok(_) => panic!("expected invalid request"),
            Err(error) => error,
        };
        let serialized = serde_json::to_string(&error).unwrap();
        assert_eq!(serialized, r#"{"code":"invalid_request"}"#);
    }
}

impl From<ProfileError> for IpcError {
    fn from(error: ProfileError) -> Self {
        match error {
            ProfileError::Busy => Self::Busy,
            ProfileError::Unavailable => Self::Unavailable,
            ProfileError::Incompatible => Self::Incompatible,
            ProfileError::Corrupt => Self::Corrupt,
            ProfileError::InvalidName => Self::InvalidName,
            ProfileError::InvalidProfileId => Self::InvalidProfileId,
            ProfileError::MissingProfile => Self::MissingProfile,
            ProfileError::LastProfile => Self::LastProfile,
            ProfileError::ConfirmationRequired => Self::ConfirmationRequired,
            ProfileError::StaleContext => Self::StaleContext,
            ProfileError::Internal => Self::Internal,
        }
    }
}
impl From<ProfileContext> for vault_core::profiles::ProfileContext {
    fn from(c: ProfileContext) -> Self {
        Self {
            profile_id: c.profile_id,
            generation: c.generation,
        }
    }
}
impl From<vault_core::profiles::ProfileState> for ProfileState {
    fn from(s: vault_core::profiles::ProfileState) -> Self {
        Self {
            profiles: s
                .profiles
                .into_iter()
                .map(|p| Profile {
                    id: p.id,
                    name: p.name,
                    created_at: p.created_at,
                })
                .collect(),
            active: s.active.map(|c| ProfileContext {
                profile_id: c.profile_id,
                generation: c.generation,
            }),
        }
    }
}
#[tauri::command]
async fn get_profile_state(
    profiles: tauri::State<'_, Arc<Profiles>>,
) -> Result<ProfileState, IpcError> {
    Ok(profiles.get().await?.into())
}
#[tauri::command]
async fn create_profile(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<ProfileState, IpcError> {
    let request: CreateProfileRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let profile: ProfileState = profiles
        .create(request.name, request.expected.map(Into::into))
        .await?
        .into();
    covers.retain_context(&profile.active);
    Ok(profile)
}
#[tauri::command]
async fn select_profile(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<ProfileState, IpcError> {
    let request: SelectProfileRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let profile: ProfileState = profiles
        .select(request.profile_id, request.expected.map(Into::into))
        .await?
        .into();
    covers.retain_context(&profile.active);
    Ok(profile)
}
#[tauri::command]
async fn delete_profile(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<ProfileState, IpcError> {
    let request: DeleteProfileRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let profile: ProfileState = profiles
        .delete(
            request.profile_id,
            request.expected.map(Into::into),
            request.confirmed,
        )
        .await?
        .into();
    covers.retain_context(&profile.active);
    Ok(profile)
}

use crate::contracts::{
    CatalogPage, ConfirmIdentityCover, ConfirmIdentityRequest, CoverReplacement, CoverTarget,
    CreateLibraryMediaRequest, CreateMediaRequest, FieldWarning, IdentityAction, IdentityReview,
    LibraryAddResult, LibraryMediaRequest, ListCatalogRequest, ListLibraryRequest, Media,
    MediaIdRequest, ReviewIdentityRequest, UpdateLibraryTrackingRequest, UpdateMediaRequest,
    ValidateCatalogDraftRequest,
};
use vault_core::catalog::CatalogError;
use vault_core::covers::CoverChange;

fn map_catalog_error(error: CatalogError) -> IpcError {
    match error {
        CatalogError::Storage(error) => error.into(),
        CatalogError::InvalidField(field) => IpcError::InvalidField {
            field: field.to_owned(),
        },
        CatalogError::MissingMedia => IpcError::MissingMedia,
        CatalogError::MissingLibraryEntry => IpcError::MissingLibraryEntry,
        CatalogError::ReviewRequired => IpcError::ReviewRequired,
        CatalogError::ReviewExpired => IpcError::ReviewExpired,
        CatalogError::ImmutableType => IpcError::ImmutableType,
        CatalogError::MediaReferenced => IpcError::MediaReferenced,
        CatalogError::CoverChanged => IpcError::CoverChanged,
    }
}
fn convert<T: serde::de::DeserializeOwned>(value: impl serde::Serialize) -> Result<T, IpcError> {
    serde_json::to_value(value)
        .and_then(serde_json::from_value)
        .map_err(|_| IpcError::Internal)
}
fn map_sort_error(error: vault_core::profiles::foundation::FoundationError) -> IpcError {
    use vault_core::profiles::foundation::FoundationError;
    match error {
        FoundationError::Invalid => IpcError::InvalidRequest,
        FoundationError::Profile(error) => error.into(),
        FoundationError::Sqlite(error) => vault_core::profiles::ProfileError::from(error).into(),
        FoundationError::Missing => IpcError::Internal,
    }
}

#[tauri::command]
async fn list_sagas(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Vec<crate::contracts::SagaSummary>, IpcError> {
    let request: crate::contracts::ListSagasRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let work = request
        .work_id
        .as_deref()
        .map(parse_saga_entity_id)
        .transpose()?;
    convert(
        profiles
            .list_sagas(work, request.search)
            .await
            .map_err(map_sort_error)?,
    )
}

fn parse_saga_entity_id(id: &str) -> Result<uuid::Uuid, IpcError> {
    uuid::Uuid::parse_str(id)
        .ok()
        .filter(|value| {
            value.get_version_num() == 4
                && value.get_variant() == uuid::Variant::RFC4122
                && value.to_string() == id
        })
        .ok_or(IpcError::InvalidRequest)
}

fn parse_work_sagas(
    changes: Option<crate::contracts::WorkSagaChanges>,
) -> Result<vault_core::profiles::foundation::WorkSagaChanges, IpcError> {
    use vault_core::profiles::foundation::WorkSagaChanges;
    let Some(changes) = changes else {
        return Ok(WorkSagaChanges::default());
    };
    let parse = |ids: Vec<String>| {
        ids.iter()
            .map(|id| parse_saga_entity_id(id))
            .collect::<Result<Vec<_>, _>>()
    };
    Ok(WorkSagaChanges {
        add: parse(changes.add)?,
        remove: parse(changes.remove)?,
        create: changes.create,
    })
}

#[tauri::command]
async fn read_saga(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<crate::contracts::SagaDetail, IpcError> {
    let request: crate::contracts::ReadSagaRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .read_saga(parse_saga_entity_id(&request.saga_id)?)
            .await
            .map_err(map_catalog_error)?,
    )
}

#[tauri::command]
async fn change_saga(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<String, IpcError> {
    use crate::contracts::ChangeSagaRequest;
    use vault_core::profiles::foundation::SagaChange;
    let request: ChangeSagaRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let parse_works = |ids: Vec<String>| {
        ids.iter()
            .map(|id| parse_saga_entity_id(id))
            .collect::<Result<Vec<_>, _>>()
    };
    let (id, change) = match request {
        ChangeSagaRequest::Create { name, work_ids } => {
            let id = uuid::Uuid::new_v4();
            (
                id,
                SagaChange::Save {
                    saga: id,
                    name,
                    works: parse_works(work_ids)?,
                    create: true,
                },
            )
        }
        ChangeSagaRequest::Edit {
            saga_id,
            name,
            work_ids,
        } => {
            let id = parse_saga_entity_id(&saga_id)?;
            (
                id,
                SagaChange::Save {
                    saga: id,
                    name,
                    works: parse_works(work_ids)?,
                    create: false,
                },
            )
        }
        ChangeSagaRequest::Append { saga_id, work_ids } => {
            let id = parse_saga_entity_id(&saga_id)?;
            (
                id,
                SagaChange::AppendMembers {
                    saga: id,
                    works: parse_works(work_ids)?,
                },
            )
        }
        ChangeSagaRequest::Delete { saga_id } => {
            let id = parse_saga_entity_id(&saga_id)?;
            (id, SagaChange::Delete { saga: id })
        }
        ChangeSagaRequest::Remove { saga_id, work_id } => {
            let id = parse_saga_entity_id(&saga_id)?;
            (
                id,
                SagaChange::RemoveMember {
                    saga: id,
                    work: parse_saga_entity_id(&work_id)?,
                },
            )
        }
    };
    profiles.change_saga(change).await.map_err(map_sort_error)?;
    Ok(id.to_string())
}

#[tauri::command]
async fn read_sort(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Vec<crate::contracts::SortKey>, IpcError> {
    let request: crate::contracts::ReadSortRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .read_sort(request.expected.into(), convert(request.scope)?)
            .await
            .map_err(map_sort_error)?,
    )
}

#[tauri::command]
async fn replace_sort(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    use vault_core::profiles::foundation::PersonalChange;
    let request: crate::contracts::ReplaceSortRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    profiles
        .change_personal(
            request.expected.into(),
            PersonalChange::ReplaceSort {
                scope: convert(request.scope)?,
                keys: convert(request.keys)?,
            },
        )
        .await
        .map_err(map_sort_error)
}

#[tauri::command]
async fn list_catalog(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<CatalogPage, IpcError> {
    let request: ListCatalogRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .list_catalog(convert(request.query)?)
            .await
            .map_err(map_catalog_error)?,
    )
}

#[tauri::command]
async fn pick_catalog(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Option<String>, IpcError> {
    let request: ListCatalogRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    profiles
        .pick_catalog(convert(request.query)?)
        .await
        .map_err(map_catalog_error)
}
#[tauri::command]
async fn get_media(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: MediaIdRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .get_media(request.id)
            .await
            .map_err(map_catalog_error)?,
    )
}
#[tauri::command]
async fn create_media(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: CreateMediaRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let input = convert(request.input)?;
    let sagas = parse_work_sagas(request.sagas)?;
    let media = match request.cover {
        Some(CoverReplacement::Replace { token }) => {
            let context = active_context(&profiles).await?;
            let lease = covers.lease(&token, &CoverTarget::CreateCatalog, &context)?;
            let media = profiles
                .save_media_with_sagas(
                    None,
                    input,
                    CoverChange::Replace(lease.image.clone()),
                    Some(context.map(Into::into)),
                    sagas,
                )
                .await
                .map_err(map_catalog_error)?;
            lease.consume();
            media
        }
        None => profiles
            .save_media_with_sagas(None, input, CoverChange::Keep, None, sagas)
            .await
            .map_err(map_catalog_error)?,
    };
    convert(media)
}
#[tauri::command]
async fn update_media(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: UpdateMediaRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let input = convert(request.input)?;
    let sagas = parse_work_sagas(request.sagas)?;
    let Some(cover) = request.cover else {
        return convert(
            profiles
                .save_media_with_sagas(Some(request.id), input, CoverChange::Keep, None, sagas)
                .await
                .map_err(map_catalog_error)?,
        );
    };
    let target = CoverTarget::EditCatalog {
        media_id: request.id.clone(),
    };
    let context = active_context(&profiles).await?;
    let (change, lease) = resolve_edit(&covers, target, &context, cover)?;
    let media = profiles
        .save_media_with_sagas(
            Some(request.id),
            input,
            change,
            Some(context.map(Into::into)),
            sagas,
        )
        .await
        .map_err(map_catalog_error)?;
    consume(&lease);
    convert(media)
}
#[tauri::command]
async fn review_identity(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<IdentityReview, IpcError> {
    let request: ReviewIdentityRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .review_identity(
                convert(request.action)?,
                convert(request.input)?,
                request.expected.map(Into::into),
            )
            .await
            .map_err(map_catalog_error)?,
    )
}
#[tauri::command]
async fn confirm_identity(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: ConfirmIdentityRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let (cover, lease) = match request.cover {
        Some(ConfirmIdentityCover::Catalog { cover }) => {
            let target = match &request.action {
                IdentityAction::CreateCatalog => CoverTarget::CreateCatalog,
                IdentityAction::Edit { id } => CoverTarget::EditCatalog {
                    media_id: id.clone(),
                },
                IdentityAction::CreateLibrary => return Err(IpcError::InvalidRequest),
            };
            let (change, lease) = resolve_edit(&covers, target, &request.expected, cover)?;
            (
                Some(vault_core::profiles::IdentityCover::Catalog(change)),
                lease,
            )
        }
        Some(ConfirmIdentityCover::Library { cover }) => {
            if !matches!(&request.action, IdentityAction::CreateLibrary) {
                return Err(IpcError::InvalidRequest);
            }
            let lease =
                covers.lease(&cover.token, &CoverTarget::CreateLibrary, &request.expected)?;
            (
                Some(vault_core::profiles::IdentityCover::Library(
                    cover.scope.into(),
                    lease.image.clone(),
                )),
                Some(lease),
            )
        }
        None => (None, None),
    };
    let result = profiles
        .confirm_identity_with_sagas(
            convert(request.action)?,
            convert(request.input)?,
            request.expected.map(Into::into),
            request.token,
            convert(request.decision)?,
            (cover, parse_work_sagas(request.sagas)?),
        )
        .await
        .map_err(map_catalog_error)?;
    consume(&lease);
    convert(result)
}
#[tauri::command]
fn validate_catalog_draft(
    request: Option<serde_json::Value>,
) -> Result<Vec<FieldWarning>, IpcError> {
    let request: ValidateCatalogDraftRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        vault_core::catalog::warnings::validate_draft(
            &convert(request.input)?,
            convert(request.local_date)?,
            convert(request.progress)?,
        )
        .map_err(map_catalog_error)?,
    )
}
#[tauri::command]
async fn delete_media(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let request: MediaIdRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    profiles
        .delete_media(request.id)
        .await
        .map_err(map_catalog_error)
}
#[tauri::command]
async fn list_genres(profiles: tauri::State<'_, Arc<Profiles>>) -> Result<Vec<String>, IpcError> {
    profiles.list_genres().await.map_err(map_catalog_error)
}

#[tauri::command]
async fn get_dashboard(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<crate::contracts::DashboardSummary, IpcError> {
    let request = parse_dashboard_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .dashboard(request.expected.into(), request.limit)
            .await
            .map_err(map_catalog_error)?,
    )
}

#[tauri::command]
async fn list_collections(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Vec<crate::contracts::CollectionSummary>, IpcError> {
    let request: crate::contracts::ListCollectionsRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let entry = request
        .entry_id
        .as_deref()
        .map(parse_saga_entity_id)
        .transpose()?;
    convert(
        profiles
            .list_collections(request.expected.into(), entry)
            .await
            .map_err(map_collection_error)?,
    )
}

fn map_collection_error(error: vault_core::profiles::foundation::FoundationError) -> IpcError {
    use vault_core::profiles::foundation::FoundationError;
    match error {
        FoundationError::Missing => IpcError::MissingLibraryEntry,
        error => map_sort_error(error),
    }
}

#[tauri::command]
async fn change_collection(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    use crate::contracts::CollectionChange as Change;
    use vault_core::profiles::foundation::PersonalChange;
    let request: crate::contracts::ChangeCollectionRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let parse = |id: String| parse_saga_entity_id(&id);
    let change = match request.change {
        Change::Create { name, entry_id } => {
            let id = uuid::Uuid::new_v4();
            match entry_id {
                Some(entry) => PersonalChange::CreateCollectionWithEntry {
                    id,
                    name,
                    entry: parse(entry)?,
                },
                None => PersonalChange::CreateCollection { id, name },
            }
        }
        Change::Rename {
            collection_id,
            name,
        } => PersonalChange::RenameCollection {
            collection: parse(collection_id)?,
            name,
        },
        Change::Delete { collection_id } => PersonalChange::DeleteCollection {
            collection: parse(collection_id)?,
        },
        Change::Add {
            collection_id,
            entry_ids,
        } => PersonalChange::AddCollectionMembers {
            collection: parse(collection_id)?,
            entries: entry_ids.into_iter().map(parse).collect::<Result<_, _>>()?,
        },
        Change::Remove {
            collection_id,
            entry_id,
        } => PersonalChange::SetMembership {
            collection: parse(collection_id)?,
            entry: parse(entry_id)?,
            included: false,
        },
    };
    profiles
        .change_personal(request.expected.into(), change)
        .await
        .map_err(map_collection_error)
}

#[tauri::command]
async fn list_library(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<CatalogPage, IpcError> {
    let request: ListLibraryRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .list_library(convert(request.query)?, request.expected.into())
            .await
            .map_err(map_catalog_error)?,
    )
}

#[tauri::command]
async fn pick_library(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Option<String>, IpcError> {
    let request: ListLibraryRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    profiles
        .pick_library(convert(request.query)?, request.expected.into())
        .await
        .map_err(map_catalog_error)
}

#[tauri::command]
async fn add_to_library(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<LibraryAddResult, IpcError> {
    let request: LibraryMediaRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .add_to_library(request.id, request.expected.into())
            .await
            .map_err(map_catalog_error)?,
    )
}

#[tauri::command]
async fn create_and_add_to_library(
    profiles: tauri::State<'_, Arc<Profiles>>,
    covers: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<LibraryAddResult, IpcError> {
    let request: CreateLibraryMediaRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let (cover, lease) = match request.cover {
        Some(cover) => {
            let lease = covers.lease(
                &cover.token,
                &CoverTarget::CreateLibrary,
                &Some(request.expected.clone()),
            )?;
            (Some((cover.scope.into(), lease.image.clone())), Some(lease))
        }
        None => (None, None),
    };
    let result = profiles
        .create_and_add_with_sagas(
            convert(request.input)?,
            request.expected.into(),
            cover,
            parse_work_sagas(request.sagas)?,
        )
        .await
        .map_err(map_catalog_error)?;
    consume(&lease);
    convert(result)
}

#[tauri::command]
async fn remove_from_library(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let request: LibraryMediaRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    profiles
        .remove_from_library(request.id, request.expected.into())
        .await
        .map_err(map_catalog_error)
}

#[tauri::command]
async fn update_library_tracking(
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: UpdateLibraryTrackingRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .update_library_tracking(
                request.entry_id,
                request.expected.into(),
                convert(request.change)?,
            )
            .await
            .map_err(map_catalog_error)?,
    )
}

use storage::{StartupStorage, StorageError};

#[tauri::command]
fn get_app_version(app: tauri::AppHandle) -> Result<AppVersion, IpcError> {
    if app.try_state::<StartupStorage>().is_none() {
        return Err(IpcError::Internal);
    }
    Ok(AppVersion {
        version: vault_core::app_version().to_owned(),
    })
}

fn initialize(app: &mut tauri::App) -> Result<(), StartupError> {
    let path = app
        .path()
        .app_local_data_dir()
        .map_err(|_| StorageError::Unavailable)?;
    let storage_path = path.clone();
    let storage = tauri::async_runtime::block_on(tauri::async_runtime::spawn_blocking(move || {
        StartupStorage::prepare(&storage_path)
    }))
    .map_err(|_| StartupError::Runtime)??;
    app.manage(storage);
    app.manage(Arc::new(portability::PortabilityState::new(path.clone())));
    app.manage(discovery_preferences::PreferenceStore::new(
        path.join("discovery-preferences.json"),
    ));
    let db_path = vault_core::portability::DatabaseSelection::new(path.clone())
        .resolve()
        .map_err(|_| StartupError::Profiles(ProfileError::Corrupt))?;
    let profiles =
        tauri::async_runtime::block_on(tauri::async_runtime::spawn_blocking(move || {
            Profiles::start(db_path)
        }))
        .map_err(|_| StartupError::Runtime)?
        .map_err(StartupError::Profiles)?;
    app.manage(Arc::new(profiles));
    app.manage(CoverState::default());
    app.manage(vault_core::discovery::Discovery::default());

    let main = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .ok_or(StartupError::Runtime)?;
    let builder =
        WebviewWindowBuilder::from_config(app, main).map_err(|_| StartupError::Runtime)?;
    #[cfg(desktop)]
    let builder = builder.visible(false);
    let window = builder.build().map_err(|_| StartupError::Runtime)?;
    #[cfg(desktop)]
    desktop::configure_main(&window, path);
    #[cfg(not(desktop))]
    let _ = window;
    Ok(())
}

enum StartupError {
    Storage(StorageError),
    Runtime,
    Profiles(ProfileError),
}

#[cfg(desktop)]
struct StartupExitCode(i32);

impl From<StorageError> for StartupError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl StartupError {
    fn details(self) -> (&'static str, &'static str, i32) {
        match self {
            #[cfg(desktop)]
            Self::Storage(StorageError::AlreadyRunning) => (
                "Vault is already running for this data directory.",
                "already-running",
                2,
            ),
            Self::Storage(StorageError::Unavailable) => (
                "Vault could not open its local data directory.",
                "storage-unavailable",
                1,
            ),
            Self::Profiles(ProfileError::Incompatible) => (
                "Vault cannot open an incompatible database.",
                "database-incompatible",
                1,
            ),
            Self::Profiles(ProfileError::Corrupt) => (
                "Vault cannot open a damaged database.",
                "database-corrupt",
                1,
            ),
            Self::Profiles(_) => (
                "Vault could not open its local database.",
                "storage-unavailable",
                1,
            ),
            Self::Runtime => (
                "Vault could not start its native runtime.",
                "runtime-error",
                1,
            ),
        }
    }
}

fn report_startup_error(app: &tauri::AppHandle, error: StartupError) {
    let recoverable = matches!(error, StartupError::Profiles(_));
    let (message, page, code) = error.details();
    let _ = writeln!(std::io::stderr(), "{message}");

    #[cfg(desktop)]
    {
        app.manage(StartupExitCode(code));
        if show_startup_error_window(app, page, recoverable).is_ok() {
            return;
        }
    }

    #[cfg(not(desktop))]
    if WebviewWindowBuilder::new(app, "startup-error", startup_error_url(page, recoverable))
        .title("Vault")
        .build()
        .is_ok()
    {
        return;
    }
    app.exit(code);
}

fn startup_error_url(page: &str, recoverable: bool) -> tauri::WebviewUrl {
    let path = if recoverable {
        format!("index.html?recovery={page}")
    } else {
        format!("startup-error.html#{page}")
    };
    tauri::WebviewUrl::App(path.into())
}

#[cfg(desktop)]
fn show_startup_error_window(
    app: &tauri::AppHandle,
    page: &str,
    recoverable: bool,
) -> tauri::Result<()> {
    // WebView2 opens its profile before applying private mode.
    let profile = app
        .path()
        .cache_dir()?
        .join(format!("{}.startup-error", app.config().identifier));
    let (width, height) = if recoverable {
        (620.0, 620.0)
    } else {
        (460.0, 170.0)
    };
    let builder =
        WebviewWindowBuilder::new(app, "startup-error", startup_error_url(page, recoverable))
            .title("Vault")
            .inner_size(width, height)
            .resizable(recoverable)
            .minimizable(false)
            .maximizable(false)
            .center();
    let builder = if recoverable {
        builder
    } else {
        builder.data_directory(profile).incognito(true)
    };
    let window = builder.build()?;
    desktop::Activation::window_ready(&window);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder =
        builder
            .manage(desktop::Activation::default())
            .plugin(tauri_plugin_single_instance::init(|app, _, _| {
                desktop::Activation::request(app)
            }));
    #[cfg(not(target_os = "android"))]
    let builder = builder.plugin(tauri_plugin_fs::init());
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(covers::android_content_plugin())
        .plugin(external_links::android_external_links())
        .plugin(provider_credentials::android_provider_credentials());
    let result = builder
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            get_profile_state,
            portability::prepare_portable_import,
            portability::apply_portable_import,
            portability::list_local_backups,
            portability::prepare_local_restore,
            portability::create_local_backup,
            portability::delete_local_backup,
            portability::export_portable,
            portability::get_daily_backup_preferences,
            portability::daily_backup_status,
            portability::save_daily_backup_preferences,
            portability::check_daily_backup,
            create_profile,
            select_profile,
            delete_profile,
            list_catalog,
            portability::export_catalog_csv,
            portability::save_csv_template,
            portability::prepare_catalog_csv,
            portability::prepare_dropped_catalog_csv,
            portability::apply_catalog_csv,
            pick_catalog,
            list_sagas,
            read_saga,
            change_saga,
            read_sort,
            replace_sort,
            get_media,
            create_media,
            update_media,
            review_identity,
            confirm_identity,
            validate_catalog_draft,
            delete_media,
            list_genres,
            list_library,
            list_collections,
            change_collection,
            pick_library,
            get_dashboard,
            provider_credentials::provider_credential_configured,
            provider_credentials::save_provider_credential,
            provider_credentials::remove_provider_credential,
            provider_credentials::test_provider_credential,
            discovery_preferences::get_discovery_preferences,
            discovery_preferences::save_discovery_preferences,
            discovery_preferences::reset_discovery_preferences,
            external::list_provider_capabilities,
            external::search_external,
            external::preview_external,
            external::rebind_external_preview,
            external::confirm_external,
            external::confirm_enrichment,
            external::list_external_sources,
            external_links::open_external_link,
            external_links::open_project_link,
            add_to_library,
            create_and_add_to_library,
            remove_from_library,
            update_library_tracking,
            covers::prepare_cover,
            covers::prepare_external_cover,
            covers::read_external_thumbnail,
            covers::cancel_external_thumbnails,
            covers::read_prepared_cover,
            covers::discard_prepared_cover,
            covers::read_cover,
            covers::update_personal_cover
        ])
        .setup(|app| {
            if let Err(error) = initialize(app) {
                report_startup_error(app.handle(), error);
            }
            Ok(())
        })
        .build(tauri::generate_context!());

    let Ok(app) = result else {
        let (message, _, code) = StartupError::Runtime.details();
        let _ = writeln!(std::io::stderr(), "{message}");
        std::process::exit(code);
    };

    #[cfg(desktop)]
    {
        let handle = app.handle().clone();
        let runtime_code = app.run_return(|_, _| {});
        if let Some(profiles) = handle.try_state::<Arc<Profiles>>() {
            let profiles = Arc::clone(profiles.inner());
            let _ = std::thread::spawn(move || profiles.shutdown()).join();
        }
        let exit_code = handle
            .try_state::<StartupExitCode>()
            .map_or(runtime_code, |status| status.0);
        std::process::exit(exit_code);
    }

    #[cfg(target_os = "android")]
    {
        let handle = app.handle().clone();
        app.run_return(|_, _| {});
        if let Some(profiles) = handle.try_state::<Arc<Profiles>>() {
            let profiles = Arc::clone(profiles.inner());
            let _ = std::thread::spawn(move || profiles.shutdown()).join();
        }
    }
    #[cfg(all(not(desktop), not(target_os = "android")))]
    app.run(|_, _| {});
}
