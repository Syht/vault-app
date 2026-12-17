use serde::{Deserialize, Serialize};
use ts_rs::{Config, TS};

use super::{
    ComicsFormat, CoverRef, Demographic, IdentityCandidate, IdentityDecision, LibraryAddOutcome,
    LibraryCreationCover, MangaFormat, Media, MediaDetails, MediaInput, MediaType, PartialDate,
    ProfileContext, ReleaseState, SourceMaterial,
};

#[derive(Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalProvider {
    OpenLibrary,
    Tvmaze,
    Wikidata,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ExternalNamespace {
    Work,
    Edition,
    Show,
    Item,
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
    pub authors: Vec<String>,
    pub first_publish_year: Option<u16>,
    pub suggested_edition: Option<ExternalEditionHint>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct ExternalSearchResult {
    pub candidates: Vec<ExternalSearchCandidate>,
    pub partial: bool,
}

#[derive(Clone, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ExternalDestination {
    Catalog,
    Library { expected: ProfileContext },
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
        saga: Option<String>,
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
    Saga,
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
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct SearchExternalRequest {
    pub media_type: MediaType,
    pub query: String,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PreviewExternalRequest {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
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

pub(super) fn declarations(config: &Config) -> [String; 23] {
    [
        ExternalProvider::decl(config),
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
        SearchExternalRequest::decl(config),
        PreviewExternalRequest::decl(config),
        ConfirmExternalRequest::decl(config),
        ExternalReconfirmationReason::decl(config),
        ExternalConfirmationResult::decl(config),
        ExternalNetworkCategory::decl(config),
        ExternalLinkKind::decl(config),
        OpenExternalLinkRequest::decl(config),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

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
