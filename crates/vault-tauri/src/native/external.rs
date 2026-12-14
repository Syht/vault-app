use std::{io::Write, sync::Arc};

use tauri::State;
use vault_core::{
    discovery::{
        self, Discovery, ExternalConfirmation, ExternalError, ExternalNetworkCategory as Network,
    },
    profiles::Profiles,
};

use crate::contracts::{
    ConfirmExternalRequest, CoverScope, CoverTarget, ExternalConfirmationResult,
    ExternalDestination, ExternalNetworkCategory, ExternalPreview, ExternalProvider,
    ExternalSearchCandidate, ExternalSource, IpcError, MediaIdRequest, MediaType,
    PreviewExternalRequest, SearchExternalRequest,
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
        ExternalError::Network(error) => {
            let provider = match provider {
                ExternalProvider::OpenLibrary => "open_library",
                ExternalProvider::Tvmaze => "tvmaze",
            };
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
pub(super) async fn search_external(
    discovery: State<'_, Discovery>,
    request: Option<serde_json::Value>,
) -> Result<Vec<ExternalSearchCandidate>, IpcError> {
    let request: SearchExternalRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let provider = match request.media_type {
        MediaType::Book => ExternalProvider::OpenLibrary,
        MediaType::Series => ExternalProvider::Tvmaze,
        _ => return Err(IpcError::ExternalUnsupportedType),
    };
    convert(
        discovery
            .search(convert(request.media_type)?, &request.query)
            .await
            .map_err(|error| map_error(provider, "search", error))?,
    )
}

#[tauri::command]
pub(super) async fn preview_external(
    discovery: State<'_, Discovery>,
    profiles: State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<ExternalPreview, IpcError> {
    let request: PreviewExternalRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let provider = request.reference.provider;
    convert(
        discovery
            .preview(
                &profiles,
                convert(request.media_type)?,
                convert(request.reference)?,
                request.edition_id,
                request.destination.into(),
            )
            .await
            .map_err(|error| map_error(provider, "preview", error))?,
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
    let (cover, lease, cover_context) = if let Some(cover) = request.cover {
        let (target, context) = match &request.destination {
            ExternalDestination::Catalog if matches!(cover.scope, CoverScope::Shared) => {
                (CoverTarget::CreateCatalog, active_context(&profiles).await?)
            }
            ExternalDestination::Catalog => return Err(IpcError::InvalidRequest),
            ExternalDestination::Library { expected } => {
                (CoverTarget::CreateLibrary, Some(expected.clone()))
            }
        };
        let lease = covers.lease(&cover.token, &target, &context)?;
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
    let result = discovery
        .confirm(
            &profiles,
            ExternalConfirmation {
                media_type: convert(request.media_type)?,
                reference: convert(request.reference)?,
                edition_id: request.edition_id,
                revision: request.revision,
                input: convert(request.input)?,
                destination: request.destination.into(),
                expected_media_id: request.expected_media_id,
                cover_context,
            },
            cover,
        )
        .await
        .map_err(|error| map_error(provider, "confirm", error))?;
    if matches!(&result, discovery::ExternalConfirmationResult::Saved { .. }) {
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
