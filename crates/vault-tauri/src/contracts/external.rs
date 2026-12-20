use serde::{Deserialize, Serialize};
use ts_rs::{Config, TS};

use super::{
    ComicsFormat, CoverRef, Demographic, IdentityCandidate, IdentityDecision, IdentityReview,
    LibraryAddOutcome, LibraryCreationCover, MangaFormat, Media, MediaDetails, MediaInput,
    MediaType, PartialDate, ProfileContext, ReleaseState, SourceMaterial,
};

#[derive(Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalProvider {
    OpenLibrary,
    Tvmaze,
    Wikidata,
    Bnf,
    MangaUpdates,
    Metron,
    MyAnimeList,
    Tmdb,
}

#[derive(Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum CredentialProvider {
    Tmdb,
    MyAnimeList,
    Metron,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ProviderCredentialRequest {
    pub provider: CredentialProvider,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct SaveProviderCredentialRequest {
    pub provider: CredentialProvider,
    pub secret: String,
}

#[derive(Serialize, TS)]
pub struct ProviderCapabilities {
    pub media_type: MediaType,
    pub default_provider: ExternalProvider,
    pub available_providers: Vec<ExternalProvider>,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ProviderPreference {
    pub media_type: MediaType,
    pub provider: ExternalProvider,
    pub enabled: bool,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DiscoveryLanguage {
    Interface,
    En,
    Fr,
}

#[derive(Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum MetadataLanguage {
    En,
    Fr,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct DiscoveryPreferences {
    pub version: u8,
    pub providers: Vec<ProviderPreference>,
    pub language: DiscoveryLanguage,
    pub cover_suggestions: bool,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct SaveDiscoveryPreferencesRequest {
    pub preferences: DiscoveryPreferences,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalNamespace {
    Work,
    Edition,
    Show,
    Item,
    BnfRecord,
    MetronSeries,
    MalAnime,
    MalManga,
    TmdbMovie,
    TmdbTv,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ExternalReference {
    pub provider: ExternalProvider,
    pub namespace: ExternalNamespace,
    pub external_id: String,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalEditionHint {
    pub external_id: String,
    pub title: String,
    pub language: Option<String>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalSearchCandidate {
    pub reference: ExternalReference,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub title_language_fallback: Option<bool>,
    pub authors: Vec<String>,
    pub first_publish_year: Option<u16>,
    pub suggested_edition: Option<ExternalEditionHint>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalSearchResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub next_page: Option<u16>,
    pub candidates: Vec<ExternalSearchCandidate>,
    pub partial: bool,
}

#[derive(Clone, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ExternalDestination {
    Catalog,
    Library { expected: ProfileContext },
    Enrichment { media_id: String },
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalOfferedFields {
    pub title: String,
    pub original_title: Option<String>,
    pub release_date: Option<PartialDate>,
    pub end_date: Option<PartialDate>,
    pub release_state: Option<ReleaseState>,
    pub genres: Vec<String>,
    pub details: ExternalOfferedDetails,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "media_type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ExternalOfferedDetails {
    Book {
        authors: Vec<String>,
        edition: Option<String>,
        page_count: Option<i32>,
    },
    Series {
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
    },
    Film {
        directors: Vec<String>,
        duration: Option<i32>,
        suggested_saga: Option<String>,
    },
    Anime {
        studios: Vec<String>,
        episodes_count: Option<i32>,
        source_material: Option<SourceMaterial>,
    },
    Manga {
        format: Option<MangaFormat>,
        authors: Vec<String>,
        illustrators: Vec<String>,
        chapters_count: Option<i32>,
        volume_count: Option<i32>,
        demographic: Option<Demographic>,
    },
    Comics {
        format: Option<ComicsFormat>,
        writers: Vec<String>,
        volume_count: Option<i32>,
        illustrators: Vec<String>,
        colorists: Vec<String>,
        publisher: Option<String>,
    },
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalFieldCode {
    Title,
    Author,
    Edition,
    PageCount,
    ReleaseDate,
    EndDate,
    ReleaseState,
    Genres,
    OriginalTitle,
    Format,
    SeasonsCount,
    EpisodesCount,
    Director,
    Duration,
    Studio,
    SourceMaterial,
    Mangaka,
    Illustrator,
    ChaptersCount,
    VolumeCount,
    Demographic,
    Scenarist,
    Colorist,
    Publisher,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalAttribution {
    pub field: ExternalFieldCode,
    pub source_url: String,
    pub rights_policy: String,
    pub credit: String,
    pub modified: bool,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalSource {
    pub reference: ExternalReference,
    pub canonical_url: String,
    pub verified_at: Option<String>,
    pub attributions: Vec<ExternalAttribution>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalLocalTarget {
    pub id: String,
    pub title: String,
    pub in_my_library: bool,
    pub release_date: Option<PartialDate>,
    pub details: MediaDetails,
    pub shared_cover: Option<CoverRef>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalResolution {
    pub target: Option<ExternalLocalTarget>,
    pub candidates: Vec<IdentityCandidate>,
    pub new_references: Vec<ExternalReference>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalPreview {
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub preview_token: String,
    pub offered: ExternalOfferedFields,
    pub first_publish_year: Option<u16>,
    pub sources: Vec<ExternalSource>,
    pub resolution: ExternalResolution,
    #[ts(optional)]
    pub enrichment: Option<EnrichmentPreview>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct EnrichmentPreview {
    pub fields: Vec<EnrichmentField>,
    pub shared_cover: Option<CoverRef>,
    pub saga_candidates: Vec<super::SagaSummary>,
    pub saga_already_associated: bool,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentDifference {
    Unavailable,
    Identical,
    Missing,
    MorePrecise,
    Complementary,
    Conflicting,
}

#[derive(Serialize, Deserialize, TS)]
pub struct EnrichmentField {
    pub field: ExternalFieldCode,
    #[ts(type = "string | number | string[] | PartialDate | null")]
    pub current: serde_json::Value,
    #[ts(type = "string | number | string[] | PartialDate | null")]
    pub proposed: serde_json::Value,
    pub complement: Option<Vec<String>>,
    pub difference: EnrichmentDifference,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentMode {
    Replace,
    Complement,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct EnrichmentSelection {
    pub field: ExternalFieldCode,
    pub mode: EnrichmentMode,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentSaga {
    Create,
    Associate,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ConfirmEnrichmentRequest {
    pub binding: RebindExternalPreviewRequest,
    pub selections: Vec<EnrichmentSelection>,
    pub add_references: bool,
    pub saga: Option<EnrichmentSaga>,
    pub saga_id: Option<String>,
    pub identity_review: Option<String>,
    pub cover_token: Option<String>,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum EnrichmentResult {
    Saved,
    ReviewIdentity { review: IdentityReview },
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct SearchExternalRequest {
    #[serde(default)]
    #[ts(optional)]
    pub page: Option<u16>,
    #[serde(default)]
    #[ts(optional)]
    pub interface_language: Option<MetadataLanguage>,
    #[serde(default)]
    #[ts(optional)]
    pub provider: Option<ExternalProvider>,
    pub media_type: MediaType,
    pub query: String,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PreviewExternalRequest {
    #[serde(default)]
    #[ts(optional)]
    pub interface_language: Option<MetadataLanguage>,
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub destination: ExternalDestination,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct RebindExternalPreviewRequest {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub preview_token: String,
    pub destination: ExternalDestination,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ConfirmExternalRequest {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub destination: ExternalDestination,
    pub input: MediaInput,
    pub revision: String,
    pub preview_token: String,
    #[serde(deserialize_with = "Deserialize::deserialize")]
    pub expected_media_id: Option<String>,
    #[ts(optional)]
    pub decision: Option<IdentityDecision>,
    #[ts(optional)]
    pub saga_id: Option<String>,
    #[ts(optional)]
    pub sagas: Option<super::WorkSagaChanges>,
    #[ts(optional)]
    pub cover: Option<LibraryCreationCover>,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalReconfirmationReason {
    ProviderChanged,
    LocalResolutionChanged,
}

#[derive(Serialize, Deserialize, TS)]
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
    ChooseSaga {
        candidates: Vec<super::SagaSummary>,
    },
}

#[derive(Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalNetworkCategory {
    Busy,
    ConnectionFailed,
    TimedOut,
    RateLimited,
    Unavailable,
    InvalidResponse,
}

#[derive(Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalLinkKind {
    Source,
    License,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct OpenExternalLinkRequest {
    pub reference: ExternalReference,
    pub kind: ExternalLinkKind,
}

#[derive(Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ProjectLink {
    Repository,
    Issues,
}

pub(super) fn declarations(config: &Config) -> Vec<String> {
    vec![
        ProviderPreference::decl(config),
        DiscoveryLanguage::decl(config),
        MetadataLanguage::decl(config),
        DiscoveryPreferences::decl(config),
        SaveDiscoveryPreferencesRequest::decl(config),
        ExternalProvider::decl(config),
        CredentialProvider::decl(config),
        ProviderCredentialRequest::decl(config),
        SaveProviderCredentialRequest::decl(config),
        ProviderCapabilities::decl(config),
        ExternalNamespace::decl(config),
        ExternalReference::decl(config),
        ExternalEditionHint::decl(config),
        ExternalSearchCandidate::decl(config),
        ExternalSearchResult::decl(config),
        ExternalDestination::decl(config),
        ExternalOfferedFields::decl(config),
        ExternalOfferedDetails::decl(config),
        ExternalFieldCode::decl(config),
        ExternalAttribution::decl(config),
        ExternalSource::decl(config),
        ExternalLocalTarget::decl(config),
        ExternalResolution::decl(config),
        ExternalPreview::decl(config),
        EnrichmentPreview::decl(config),
        EnrichmentDifference::decl(config),
        EnrichmentField::decl(config),
        EnrichmentMode::decl(config),
        EnrichmentSelection::decl(config),
        EnrichmentSaga::decl(config),
        ConfirmEnrichmentRequest::decl(config),
        EnrichmentResult::decl(config),
        SearchExternalRequest::decl(config),
        PreviewExternalRequest::decl(config),
        RebindExternalPreviewRequest::decl(config),
        ConfirmExternalRequest::decl(config),
        ExternalReconfirmationReason::decl(config),
        ExternalConfirmationResult::decl(config),
        ExternalNetworkCategory::decl(config),
        ProjectLink::decl(config),
        ExternalLinkKind::decl(config),
        OpenExternalLinkRequest::decl(config),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn enrichment_wire_accepts_only_bound_selections_and_review_choices() {
        let mut wire = json!({
            "binding": {
                "media_type": "FILM",
                "reference": {"provider": "tmdb", "namespace": "tmdb_movie", "external_id": "10"},
                "edition_id": null,
                "revision": "revision",
                "preview_token": "token",
                "destination": {"kind": "enrichment", "media_id": "00000000-0000-4000-8000-000000000101"}
            },
            "selections": [{"field": "genres", "mode": "complement"}],
            "add_references": true,
            "saga": null,
            "saga_id": null,
            "identity_review": null,
            "cover_token": null
        });
        assert!(serde_json::from_value::<ConfirmEnrichmentRequest>(wire.clone()).is_ok());
        wire["selections"][0]["proposed"] = json!(["ADVENTURE"]);
        assert!(serde_json::from_value::<ConfirmEnrichmentRequest>(wire).is_err());
    }

    #[test]
    fn confirmation_requires_the_reviewed_local_target_and_rejects_client_provenance() {
        let mut wire = json!({
            "media_type": "BOOK",
            "reference": {"provider": "open_library", "namespace": "work", "external_id": "OL27482W"},
            "destination": {"kind": "catalog"},
            "input": {
                "title": "The Hobbit",
                "release_state": "COMPLETE",
                "genres": [],
                "details": {"media_type": "BOOK", "authors": ["J. R. R. Tolkien"]}
            },
            "revision": "verified",
            "preview_token": "prepared",
            "expected_media_id": null
        });
        assert!(serde_json::from_value::<ConfirmExternalRequest>(wire.clone()).is_ok());
        let mut missing_token = wire.clone();
        missing_token
            .as_object_mut()
            .unwrap()
            .remove("preview_token");
        assert!(serde_json::from_value::<ConfirmExternalRequest>(missing_token).is_err());
        wire["sources"] = json!([]);
        assert!(serde_json::from_value::<ConfirmExternalRequest>(wire.clone()).is_err());
        wire.as_object_mut().unwrap().remove("sources");
        wire.as_object_mut().unwrap().remove("expected_media_id");
        assert!(serde_json::from_value::<ConfirmExternalRequest>(wire).is_err());
    }
}
