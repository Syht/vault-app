//! User-initiated external discovery and confirmation.

mod open_library;
#[cfg(test)]
pub(crate) use open_library::test_preview;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::catalog::{CatalogError, LibraryAddOutcome, Media, MediaInput, MediaType};
use crate::covers::{CoverScope, PreparedCover};
use crate::network::NetworkProbePhase;
use crate::profiles::{ProfileContext, ProfileError, Profiles};

use open_library::OpenLibrary;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalProvider {
    OpenLibrary,
}

impl ExternalProvider {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::OpenLibrary => "open_library",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        match value {
            "open_library" => Some(Self::OpenLibrary),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalGranularity {
    Work,
    Edition,
}

impl ExternalGranularity {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Work => "work",
            Self::Edition => "edition",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        match value {
            "work" => Some(Self::Work),
            "edition" => Some(Self::Edition),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExternalReference {
    pub provider: ExternalProvider,
    pub namespace: ExternalGranularity,
    pub external_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalEditionHint {
    pub external_id: String,
    pub title: String,
    pub language: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalSearchCandidate {
    pub reference: ExternalReference,
    pub title: String,
    pub authors: Vec<String>,
    pub first_publish_year: Option<u16>,
    pub suggested_edition: Option<ExternalEditionHint>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExternalDestination {
    Catalog,
    Library(ProfileContext),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalOfferedFields {
    pub title: String,
    pub author: Option<String>,
    pub edition: Option<String>,
    pub page_count: Option<i32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalFieldCode {
    Title,
    Author,
    Edition,
    PageCount,
}

impl ExternalFieldCode {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Title => "title",
            Self::Author => "author",
            Self::Edition => "edition",
            Self::PageCount => "page_count",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        match value {
            "title" => Some(Self::Title),
            "author" => Some(Self::Author),
            "edition" => Some(Self::Edition),
            "page_count" => Some(Self::PageCount),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalAttribution {
    pub field: ExternalFieldCode,
    pub source_url: String,
    pub rights_policy: String,
    pub credit: String,
    pub modified: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalSource {
    pub reference: ExternalReference,
    pub canonical_url: String,
    pub verified_at: Option<String>,
    pub attributions: Vec<ExternalAttribution>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalResolution {
    pub target: Option<ExternalLocalTarget>,
    pub new_references: Vec<ExternalReference>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalLocalTarget {
    pub id: String,
    pub title: String,
    pub in_my_library: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalPreview {
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub offered: ExternalOfferedFields,
    pub first_publish_year: Option<u16>,
    pub sources: Vec<ExternalSource>,
    pub resolution: ExternalResolution,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExternalConfirmation {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub input: MediaInput,
    pub destination: ExternalDestination,
    pub expected_media_id: Option<String>,
    pub cover_context: Option<ProfileContext>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ExternalConfirmationResult {
    Saved {
        media: Box<Media>,
        outcome: LibraryAddOutcome,
        cover_applied: bool,
    },
    Reconfirm {
        preview: Box<ExternalPreview>,
        reason: ExternalReconfirmationReason,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalReconfirmationReason {
    ProviderChanged,
    LocalResolutionChanged,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExternalError {
    Catalog(CatalogError),
    InvalidInput(&'static str),
    UnsupportedType,
    ProviderUnconfigured,
    Network(ExternalNetworkError),
    NotFound,
    InvalidEdition,
    RightsUnavailable,
    ReferenceConflict,
}

impl From<ProfileError> for ExternalError {
    fn from(error: ProfileError) -> Self {
        Self::Catalog(error.into())
    }
}

impl From<CatalogError> for ExternalError {
    fn from(error: CatalogError) -> Self {
        Self::Catalog(error)
    }
}

impl From<rusqlite::Error> for ExternalError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Catalog(error.into())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExternalNetworkCategory {
    Busy,
    ConnectionFailed,
    TimedOut,
    RateLimited,
    Unavailable,
    InvalidResponse,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExternalNetworkError {
    pub category: ExternalNetworkCategory,
    pub phase: NetworkProbePhase,
    pub http_status: Option<u16>,
    pub retry_after_ms: Option<u64>,
    pub elapsed_ms: u64,
}

#[derive(Default)]
pub struct Discovery {
    open_library: OpenLibrary,
}

impl Discovery {
    pub async fn search(
        &self,
        media_type: MediaType,
        query: &str,
    ) -> Result<Vec<ExternalSearchCandidate>, ExternalError> {
        match media_type {
            MediaType::Book => self.open_library.search(query).await,
            _ => Err(ExternalError::UnsupportedType),
        }
    }

    pub async fn preview(
        &self,
        profiles: &Profiles,
        media_type: MediaType,
        reference: ExternalReference,
        edition_id: Option<String>,
        destination: ExternalDestination,
    ) -> Result<ExternalPreview, ExternalError> {
        let verified = self
            .verify(media_type, &reference, edition_id.as_deref())
            .await?;
        profiles.resolve_external(verified, destination).await
    }

    pub async fn confirm(
        &self,
        profiles: &Profiles,
        request: ExternalConfirmation,
        cover: Option<(CoverScope, PreparedCover)>,
    ) -> Result<ExternalConfirmationResult, ExternalError> {
        if request.media_type != request.input.details.media_type() {
            return Err(ExternalError::InvalidInput("media_type"));
        }
        if matches!(request.destination, ExternalDestination::Catalog)
            && matches!(cover, Some((CoverScope::Personal, _)))
        {
            return Err(ExternalError::InvalidInput("cover_scope"));
        }
        let verified = self
            .verify(
                request.media_type,
                &request.reference,
                request.edition_id.as_deref(),
            )
            .await?;
        profiles.confirm_external(request, verified, cover).await
    }

    async fn verify(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition_id: Option<&str>,
    ) -> Result<VerifiedPreview, ExternalError> {
        match (media_type, reference.provider) {
            (MediaType::Book, ExternalProvider::OpenLibrary) => {
                self.open_library.preview(reference, edition_id).await
            }
            _ => Err(ExternalError::UnsupportedType),
        }
    }
}

#[derive(Serialize)]
pub(crate) struct VerifiedPreview {
    pub(crate) media_type: MediaType,
    pub(crate) reference: ExternalReference,
    pub(crate) edition_id: Option<String>,
    pub(crate) offered: ExternalOfferedFields,
    pub(crate) first_publish_year: Option<u16>,
    pub(crate) sources: Vec<ExternalSource>,
}

impl VerifiedPreview {
    pub(crate) fn validate_rights(&self) -> Result<(), ExternalError> {
        let allowed = !self.sources.is_empty()
            && self
                .sources
                .iter()
                .all(|source| match source.reference.provider {
                    ExternalProvider::OpenLibrary => open_library::rights_allowed(source),
                });
        if !allowed {
            return Err(ExternalError::RightsUnavailable);
        }
        Ok(())
    }

    pub(crate) fn resolve(
        self,
        resolution: ExternalResolution,
    ) -> Result<ExternalPreview, ExternalError> {
        let bytes = serde_json::to_vec(&self).map_err(|_| ProfileError::Internal)?;
        Ok(ExternalPreview {
            revision: Sha256::digest(bytes)
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect(),
            reference: self.reference,
            edition_id: self.edition_id,
            offered: self.offered,
            first_publish_year: self.first_publish_year,
            sources: self.sources,
            resolution,
        })
    }
}
