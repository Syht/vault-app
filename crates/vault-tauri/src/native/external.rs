use std::{io::Write, sync::Arc};

use tauri::State;
use vault_core::{
    discovery::{
        self, Discovery, ExternalConfirmation, ExternalError, ExternalNetworkCategory as Network,
    },
    profiles::Profiles,
};

use crate::contracts::{
    ConfirmEnrichmentRequest, ConfirmExternalRequest, CoverScope, CoverTarget, EnrichmentResult,
    ExternalConfirmationResult, ExternalDestination, ExternalNetworkCategory, ExternalPreview,
    ExternalProvider, ExternalSearchResult, ExternalSource, IpcError, MediaIdRequest,
    PreviewExternalRequest, ProviderCapabilities, RebindExternalPreviewRequest,
    SearchExternalRequest,
};

use super::{
    convert,
    covers::{CoverState, active_context, consume},
    map_catalog_error, parse_request,
};

impl From<ExternalDestination> for discovery::ExternalDestination {
    fn from(destination: ExternalDestination) -> Self {
        match destination {
            ExternalDestination::Catalog => Self::Catalog,
            ExternalDestination::Library { expected } => Self::Library(expected.into()),
            ExternalDestination::Enrichment { media_id } => Self::Enrichment(media_id),
        }
    }
}

fn map_error(
    provider: ExternalProvider,
    operation: &'static str,
    error: ExternalError,
) -> IpcError {
    match error {
        ExternalError::Catalog(error) => map_catalog_error(error),
        ExternalError::InvalidInput(field) => IpcError::InvalidField {
            field: field.to_owned(),
        },
        ExternalError::UnsupportedType => IpcError::ExternalUnsupportedType,
        ExternalError::ProviderUnconfigured => IpcError::ExternalUnconfigured,
        ExternalError::NotFound => IpcError::ExternalNotFound,
        ExternalError::InvalidEdition => IpcError::ExternalInvalidEdition,
        ExternalError::RightsUnavailable => IpcError::ExternalRightsUnavailable,
        ExternalError::ReferenceConflict => IpcError::ExternalReferenceConflict,
        ExternalError::PreviewUnavailable => IpcError::ExternalPreviewUnavailable,
        ExternalError::PreviewInUse => IpcError::ExternalPreviewInUse,
        ExternalError::Network(error) => {
            let provider = convert::<discovery::ExternalProvider>(provider)
                .map(discovery::ExternalProvider::code)
                .unwrap_or("unknown");
            let _ = writeln!(
                std::io::stderr(),
                "provider={provider} operation={operation} phase={:?} category={:?} http_status={:?} elapsed_ms={}",
                error.phase,
                error.category,
                error.http_status,
                error.elapsed_ms,
            );
            let category = match error.category {
                Network::Busy => ExternalNetworkCategory::Busy,
                Network::ConnectionFailed => ExternalNetworkCategory::ConnectionFailed,
                Network::TimedOut => ExternalNetworkCategory::TimedOut,
                Network::RateLimited => ExternalNetworkCategory::RateLimited,
                Network::Unavailable => ExternalNetworkCategory::Unavailable,
                Network::InvalidResponse => ExternalNetworkCategory::InvalidResponse,
            };
            const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;
            IpcError::ExternalNetwork {
                category,
                http_status: error.http_status,
                retry_after_ms: error
                    .retry_after_ms
                    .map(|delay| delay.min(MAX_SAFE_INTEGER)),
            }
        }
    }
}

#[tauri::command]
pub(super) fn list_provider_capabilities(
    store: State<'_, super::discovery_preferences::PreferenceStore>,
) -> Result<Vec<ProviderCapabilities>, IpcError> {
    use vault_core::catalog::MediaType;
    [
        MediaType::Book,
        MediaType::Film,
        MediaType::Series,
        MediaType::Anime,
        MediaType::Manga,
        MediaType::Comics,
    ]
    .into_iter()
    .map(|media_type| {
        Ok(ProviderCapabilities {
            media_type: convert(media_type)?,
            default_provider: store.selected_provider(&convert(media_type)?)?,
            available_providers: discovery::ExternalProvider::available_for(media_type)
                .iter()
                .copied()
                .map(|provider| {
                    let contract_provider = convert(provider)?;
                    let contract_media = convert(media_type)?;
                    Ok(store
                        .is_enabled(&contract_media, contract_provider)?
                        .then_some(contract_provider))
                })
                .collect::<Result<Vec<_>, IpcError>>()?
                .into_iter()
                .flatten()
                .collect(),
        })
    })
    .collect()
}

fn metadata_language(
    store: &super::discovery_preferences::PreferenceStore,
    interface: Option<crate::contracts::MetadataLanguage>,
) -> Result<discovery::MetadataLanguage, IpcError> {
    use crate::contracts::{DiscoveryLanguage, MetadataLanguage};
    Ok(match store.language()? {
        DiscoveryLanguage::En => discovery::MetadataLanguage::En,
        DiscoveryLanguage::Fr => discovery::MetadataLanguage::Fr,
        DiscoveryLanguage::Interface => match interface {
            Some(MetadataLanguage::En) => discovery::MetadataLanguage::En,
            Some(MetadataLanguage::Fr) | None => discovery::MetadataLanguage::Fr,
        },
    })
}

#[tauri::command]
pub(super) async fn search_external(
    app: tauri::AppHandle,
    discovery: State<'_, Discovery>,
    store: State<'_, super::discovery_preferences::PreferenceStore>,
    request: Option<serde_json::Value>,
) -> Result<ExternalSearchResult, IpcError> {
    let request: SearchExternalRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let media_type = convert(request.media_type)?;
    let contract_media = convert(media_type)?;
    let provider = match request.provider {
        Some(provider) => provider,
        None => store.selected_provider(&contract_media)?,
    };
    if !store.is_enabled(&contract_media, provider)? {
        return Err(IpcError::ExternalUnconfigured);
    }
    let language = metadata_language(&store, request.interface_language)?;
    let credential = super::provider_credentials::credential_for_provider(app, provider).await?;
    let access = discovery::ExternalAccess {
        credential: credential.as_deref(),
        language,
        page: request.page,
    };
    convert(
        discovery
            .search_authenticated(media_type, convert(provider)?, &request.query, access)
            .await
            .map_err(|error| map_error(provider, "search", error))?,
    )
}

#[tauri::command]
pub(super) async fn preview_external(
    app: tauri::AppHandle,
    discovery: State<'_, Discovery>,
    profiles: State<'_, Arc<Profiles>>,
    store: State<'_, super::discovery_preferences::PreferenceStore>,
    request: Option<serde_json::Value>,
) -> Result<ExternalPreview, IpcError> {
    let request: PreviewExternalRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let provider = request.reference.provider;
    if !store.is_enabled(&request.media_type, provider)? {
        return Err(IpcError::ExternalUnconfigured);
    }
    let language = metadata_language(&store, request.interface_language)?;
    let credential = super::provider_credentials::credential_for_provider(app, provider).await?;
    let access = discovery::ExternalAccess {
        credential: credential.as_deref(),
        language,
        page: None,
    };
    convert(
        discovery
            .preview_authenticated(
                &profiles,
                convert(request.media_type)?,
                convert(request.reference)?,
                request.edition_id,
                request.destination.into(),
                access,
            )
            .await
            .map_err(|error| map_error(provider, "preview", error))?,
    )
}

#[tauri::command]
pub(super) async fn rebind_external_preview(
    discovery: State<'_, Discovery>,
    profiles: State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<ExternalPreview, IpcError> {
    let request: RebindExternalPreviewRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let provider = request.reference.provider;
    convert(
        discovery
            .rebind_preview(
                &profiles,
                discovery::ExternalPreviewBinding {
                    media_type: convert(request.media_type)?,
                    reference: convert(request.reference)?,
                    edition_id: request.edition_id,
                    revision: request.revision,
                    preview_token: request.preview_token,
                    destination: request.destination.into(),
                },
            )
            .await
            .map_err(|error| map_error(provider, "rebind", error))?,
    )
}

#[tauri::command]
pub(super) async fn confirm_external(
    discovery: State<'_, Discovery>,
    profiles: State<'_, Arc<Profiles>>,
    covers: State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<ExternalConfirmationResult, IpcError> {
    let request: ConfirmExternalRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let provider = request.reference.provider;
    let mut confirmation = ExternalConfirmation {
        media_type: convert(request.media_type)?,
        reference: convert(request.reference)?,
        edition_id: request.edition_id,
        revision: request.revision,
        preview_token: request.preview_token,
        input: convert(request.input)?,
        destination: request.destination.clone().into(),
        expected_media_id: request.expected_media_id,
        decision: convert(request.decision)?,
        saga_id: request.saga_id,
        sagas: super::parse_work_sagas(request.sagas)?,
        cover_context: None,
    };
    let (cover, lease, cover_context) = if let Some(cover) = request.cover {
        let (target, context) = match &request.destination {
            ExternalDestination::Catalog if matches!(cover.scope, CoverScope::Shared) => {
                (CoverTarget::CreateCatalog, active_context(&profiles).await?)
            }
            ExternalDestination::Catalog | ExternalDestination::Enrichment { .. } => {
                return Err(IpcError::InvalidRequest);
            }
            ExternalDestination::Library { expected } => {
                (CoverTarget::CreateLibrary, Some(expected.clone()))
            }
        };
        let prepared = covers
            .lease_external(&cover.token, &target, &context, &confirmation.preview_token)
            .or_else(|error| {
                if !matches!(cover.scope, CoverScope::Shared) {
                    return Err(error);
                }
                let alternate = match target {
                    CoverTarget::CreateCatalog => CoverTarget::CreateLibrary,
                    CoverTarget::CreateLibrary => CoverTarget::CreateCatalog,
                    _ => return Err(error),
                };
                covers.lease_external(
                    &cover.token,
                    &alternate,
                    &context,
                    &confirmation.preview_token,
                )
            });
        let lease = match prepared {
            Ok(lease) => lease,
            Err(error) => {
                discovery
                    .check_preview(&confirmation)
                    .map_err(|error| map_error(provider, "confirm", error))?;
                return Err(error);
            }
        };
        let cover_context = if matches!(target, CoverTarget::CreateCatalog) {
            context.map(Into::into)
        } else {
            None
        };
        (
            Some((cover.scope.into(), lease.image.clone())),
            Some(lease),
            cover_context,
        )
    } else {
        (None, None, None)
    };
    confirmation.cover_context = cover_context;
    let result = discovery
        .confirm(&profiles, confirmation, cover)
        .await
        .map_err(|error| map_error(provider, "confirm", error))?;
    if matches!(&result, discovery::ExternalConfirmationResult::Saved { .. }) {
        consume(&lease);
    }
    convert(result)
}

#[tauri::command]
pub(super) async fn confirm_enrichment(
    discovery: State<'_, Discovery>,
    profiles: State<'_, Arc<Profiles>>,
    covers: State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<EnrichmentResult, IpcError> {
    let request: ConfirmEnrichmentRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let binding = request.binding;
    let ExternalDestination::Enrichment { media_id } = &binding.destination else {
        return Err(IpcError::InvalidRequest);
    };
    let provider = binding.reference.provider;
    let lease = if let Some(token) = request.cover_token {
        Some(covers.lease_external(
            &token,
            &CoverTarget::EditCatalog {
                media_id: media_id.clone(),
            },
            &active_context(&profiles).await?,
            &binding.preview_token,
        )?)
    } else {
        None
    };
    let result = discovery
        .confirm_enrichment(
            &profiles,
            discovery::EnrichmentConfirmation {
                binding: discovery::ExternalPreviewBinding {
                    media_type: convert(binding.media_type)?,
                    reference: convert(binding.reference)?,
                    edition_id: binding.edition_id,
                    revision: binding.revision,
                    preview_token: binding.preview_token,
                    destination: binding.destination.into(),
                },
                selections: convert(request.selections)?,
                add_references: request.add_references,
                saga: convert(request.saga)?,
                saga_id: request.saga_id,
                identity_review: request.identity_review,
            },
            lease.as_ref().map(|lease| lease.image.clone()),
        )
        .await
        .map_err(|error| map_error(provider, "enrich", error))?;
    if matches!(result, discovery::EnrichmentResult::Saved) {
        consume(&lease);
    }
    convert(result)
}

#[tauri::command]
pub(super) async fn list_external_sources(
    profiles: State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<Vec<ExternalSource>, IpcError> {
    let request: MediaIdRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    convert(
        profiles
            .list_external_sources(request.id)
            .await
            .map_err(map_catalog_error)?,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn external_preview_accepts_only_the_typed_destination_and_reference() {
        let mut wire = json!({
            "media_type": "BOOK",
            "reference": {"provider": "open_library", "namespace": "work", "external_id": "OL27482W"},
            "edition_id": null,
            "destination": {"kind": "library", "expected": {"profile_id": "a", "generation": "2"}}
        });
        assert!(parse_request::<PreviewExternalRequest>(wire.clone()).is_ok());
        wire["reference"]["url"] = json!("https://example.invalid/");
        assert!(parse_request::<PreviewExternalRequest>(wire.clone()).is_err());
        wire["reference"].as_object_mut().unwrap().remove("url");
        wire["destination"] = json!({"kind": "library", "profile_id": "a"});
        assert!(parse_request::<PreviewExternalRequest>(wire).is_err());
    }

    #[test]
    fn network_error_preserves_retry_information_without_response_details() {
        let error = map_error(
            ExternalProvider::Tvmaze,
            "search",
            ExternalError::Network(discovery::ExternalNetworkError {
                category: Network::RateLimited,
                phase: vault_core::network::NetworkProbePhase::HttpStatus,
                http_status: Some(429),
                retry_after_ms: Some(5_000),
                elapsed_ms: 20,
            }),
        );
        assert_eq!(
            serde_json::to_value(error).unwrap(),
            json!({"code": "external_network", "category": "rate_limited", "http_status": 429, "retry_after_ms": 5000})
        );
    }
}
