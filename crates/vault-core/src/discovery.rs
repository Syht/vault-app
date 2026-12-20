//! User-initiated external discovery and confirmation.

mod bnf;
pub(crate) mod enrichment;
mod manga_updates;
mod metron;
mod my_anime_list;
mod open_library;
mod provider_covers;
pub use provider_covers::ExternalThumbnail;
mod search_cache;
mod snapshots;
mod tmdb;
mod tvmaze;
mod wikidata;
#[cfg(test)]
pub(crate) use open_library::test_preview;
#[cfg(test)]
pub(crate) use tvmaze::test_series_preview;

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::time::Instant;

use crate::catalog::identity::{IdentityCandidate, IdentityDecision};
use crate::catalog::{
    CatalogError, ComicsFormat, Demographic, LibraryAddOutcome, MangaFormat, Media, MediaDetails,
    MediaInput, MediaType, PartialDate, ReleaseState, SourceMaterial,
};
use crate::covers::{CoverRef, CoverScope, PreparedCover};
use crate::network::transport::{Transport, TransportFailure, TransportResponse};
use crate::network::{NetworkProbeOutcome, NetworkProbePhase, as_u64};
use crate::profiles::{ProfileContext, ProfileError, Profiles};

use open_library::OpenLibrary;
pub(crate) use snapshots::Lease as PreviewLease;
use snapshots::Snapshots;
use tvmaze::Tvmaze;
use wikidata::Wikidata;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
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

impl ExternalProvider {
    pub fn for_media_type(media_type: MediaType) -> Self {
        Self::available_for(media_type)[0]
    }

    pub fn available_for(media_type: MediaType) -> &'static [Self] {
        match media_type {
            MediaType::Book => &[Self::OpenLibrary, Self::Bnf],
            MediaType::Series => &[Self::Tvmaze, Self::Tmdb],
            MediaType::Film => &[Self::Tmdb, Self::Wikidata],
            MediaType::Anime => &[Self::MyAnimeList, Self::Wikidata],
            MediaType::Manga => &[Self::MyAnimeList, Self::MangaUpdates, Self::Wikidata],
            MediaType::Comics => &[Self::Bnf, Self::Metron, Self::OpenLibrary, Self::Wikidata],
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Self::OpenLibrary => "open_library",
            Self::Tvmaze => "tvmaze",
            Self::Wikidata => "wikidata",
            Self::Tmdb => "tmdb",
            Self::MyAnimeList => "my_anime_list",
            Self::Metron => "metron",
            Self::MangaUpdates => "manga_updates",
            Self::Bnf => "bnf",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        match value {
            "open_library" => Some(Self::OpenLibrary),
            "tvmaze" => Some(Self::Tvmaze),
            "wikidata" => Some(Self::Wikidata),
            "tmdb" => Some(Self::Tmdb),
            "my_anime_list" => Some(Self::MyAnimeList),
            "metron" => Some(Self::Metron),
            "manga_updates" => Some(Self::MangaUpdates),
            "bnf" => Some(Self::Bnf),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalNamespace {
    Work,
    Edition,
    Show,
    BnfRecord,
    MetronSeries,
    MalAnime,
    MalManga,
    TmdbMovie,
    TmdbTv,
    Item,
}

impl ExternalNamespace {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Work => "work",
            Self::Edition => "edition",
            Self::Show => "show",
            Self::Item => "item",
            Self::TmdbTv => "tmdb_tv",
            Self::TmdbMovie => "tmdb_movie",
            Self::MalManga => "mal_manga",
            Self::MalAnime => "mal_anime",
            Self::MetronSeries => "metron_series",
            Self::BnfRecord => "bnf_record",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        match value {
            "work" => Some(Self::Work),
            "edition" => Some(Self::Edition),
            "show" => Some(Self::Show),
            "item" => Some(Self::Item),
            "tmdb_tv" => Some(Self::TmdbTv),
            "tmdb_movie" => Some(Self::TmdbMovie),
            "mal_manga" => Some(Self::MalManga),
            "mal_anime" => Some(Self::MalAnime),
            "metron_series" => Some(Self::MetronSeries),
            "bnf_record" => Some(Self::BnfRecord),
            _ => None,
        }
    }

    pub(crate) fn granularity(self) -> ExternalGranularity {
        match self {
            Self::Edition | Self::BnfRecord => ExternalGranularity::Edition,
            _ => ExternalGranularity::Work,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum ExternalGranularity {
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
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExternalReference {
    pub provider: ExternalProvider,
    pub namespace: ExternalNamespace,
    pub external_id: String,
}

impl ExternalReference {
    pub fn public_url(&self) -> Option<String> {
        match self.provider {
            ExternalProvider::OpenLibrary => open_library::public_url(self),
            ExternalProvider::Tvmaze => tvmaze::public_url(self),
            ExternalProvider::Wikidata => wikidata::public_url(self),
            ExternalProvider::Tmdb => tmdb::public_url(self),
            ExternalProvider::MyAnimeList => my_anime_list::public_url(self),
            ExternalProvider::Metron => metron::public_url(self),
            ExternalProvider::MangaUpdates => manga_updates::public_url(self),
            ExternalProvider::Bnf => bnf::public_url(self),
        }
    }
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title_language_fallback: Option<bool>,
    pub authors: Vec<String>,
    pub first_publish_year: Option<u16>,
    pub suggested_edition: Option<ExternalEditionHint>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalSearchResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_page: Option<u16>,
    pub candidates: Vec<ExternalSearchCandidate>,
    pub partial: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExternalDestination {
    Catalog,
    Library(ProfileContext),
    Enrichment(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalOfferedFields {
    pub title: String,
    pub original_title: Option<String>,
    pub release_date: Option<PartialDate>,
    pub end_date: Option<PartialDate>,
    pub release_state: Option<ReleaseState>,
    pub genres: Vec<String>,
    pub details: ExternalOfferedDetails,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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

impl ExternalOfferedFields {
    pub(crate) fn from_input(input: &MediaInput) -> Self {
        let details = match &input.details {
            MediaDetails::Book {
                authors,
                edition,
                page_count,
                ..
            } => ExternalOfferedDetails::Book {
                authors: authors.clone(),
                edition: edition.clone(),
                page_count: *page_count,
            },
            MediaDetails::Series {
                seasons_count,
                episodes_count,
                ..
            } => ExternalOfferedDetails::Series {
                seasons_count: *seasons_count,
                episodes_count: *episodes_count,
            },
            MediaDetails::Film {
                directors,
                duration,
                ..
            } => ExternalOfferedDetails::Film {
                directors: directors.clone(),
                duration: *duration,
                suggested_saga: None,
            },
            MediaDetails::Anime {
                studios,
                episodes_count,
                source_material,
                ..
            } => ExternalOfferedDetails::Anime {
                studios: studios.clone(),
                episodes_count: *episodes_count,
                source_material: *source_material,
            },
            MediaDetails::Manga {
                format,
                authors,
                illustrators,
                chapters_count,
                volume_count,
                demographic,
            } => ExternalOfferedDetails::Manga {
                format: Some(*format),
                authors: authors.clone(),
                illustrators: illustrators.clone(),
                chapters_count: *chapters_count,
                volume_count: *volume_count,
                demographic: *demographic,
            },
            MediaDetails::Comics {
                format,
                writers,
                volume_count,
                illustrators,
                colorists,
                publisher,
                ..
            } => ExternalOfferedDetails::Comics {
                format: Some(*format),
                writers: writers.clone(),
                volume_count: *volume_count,
                illustrators: illustrators.clone(),
                colorists: colorists.clone(),
                publisher: publisher.clone(),
            },
        };
        Self {
            title: input.title.clone(),
            original_title: input.original_title.clone(),
            release_date: input.release_date,
            end_date: input.end_date,
            release_state: input.release_state,
            genres: input.genres.clone(),
            details,
        }
    }

    pub(crate) fn value<'a>(&'a self, field: ExternalFieldCode) -> Option<ExternalFieldValue<'a>> {
        self.offered_slot(field).flatten()
    }

    pub(crate) fn supports_field(&self, field: ExternalFieldCode) -> bool {
        self.offered_slot(field).is_some()
    }

    fn offered_slot<'a>(
        &'a self,
        field: ExternalFieldCode,
    ) -> Option<Option<ExternalFieldValue<'a>>> {
        use ExternalFieldCode as Field;
        use ExternalFieldValue as Value;
        use ExternalOfferedDetails as Details;

        let names = |names: &'a [String]| (!names.is_empty()).then_some(Value::Names(names));
        Some(match (field, &self.details) {
            (Field::Title, _) => Some(Value::Text(&self.title)),
            (Field::OriginalTitle, _) => self.original_title.as_deref().map(Value::Text),
            (Field::ReleaseDate, _) => self.release_date.map(Value::Date),
            (Field::EndDate, _) => self.end_date.map(Value::Date),
            (Field::ReleaseState, _) => self.release_state.map(Value::State),
            (Field::Genres, _) => (!self.genres.is_empty())
                .then(|| Value::Genres(self.genres.iter().map(String::as_str).collect())),
            (Field::Author, Details::Book { authors, .. }) => names(authors),
            (Field::Edition, Details::Book { edition, .. }) => edition.as_deref().map(Value::Text),
            (Field::PageCount, Details::Book { page_count, .. }) => page_count.map(Value::Count),
            (Field::SeasonsCount, Details::Series { seasons_count, .. }) => {
                seasons_count.map(Value::Count)
            }
            (Field::Director, Details::Film { directors, .. }) => names(directors),
            (Field::Duration, Details::Film { duration, .. }) => duration.map(Value::Count),
            (Field::Studio, Details::Anime { studios, .. }) => names(studios),
            (
                Field::EpisodesCount,
                Details::Series { episodes_count, .. } | Details::Anime { episodes_count, .. },
            ) => episodes_count.map(Value::Count),
            (
                Field::SourceMaterial,
                Details::Anime {
                    source_material, ..
                },
            ) => source_material.map(Value::SourceMaterial),
            (Field::Mangaka, Details::Manga { authors, .. }) => names(authors),
            (
                Field::Illustrator,
                Details::Manga { illustrators, .. } | Details::Comics { illustrators, .. },
            ) => names(illustrators),
            (Field::ChaptersCount, Details::Manga { chapters_count, .. }) => {
                chapters_count.map(Value::Count)
            }
            (
                Field::VolumeCount,
                Details::Manga { volume_count, .. } | Details::Comics { volume_count, .. },
            ) => volume_count.map(Value::Count),
            (Field::Demographic, Details::Manga { demographic, .. }) => {
                demographic.map(Value::Demographic)
            }
            (Field::Scenarist, Details::Comics { writers, .. }) => names(writers),
            (Field::Colorist, Details::Comics { colorists, .. }) => names(colorists),
            (Field::Publisher, Details::Comics { publisher, .. }) => {
                publisher.as_deref().map(Value::Text)
            }
            (Field::Format, Details::Manga { format, .. }) => format.map(Value::MangaFormat),
            (Field::Format, Details::Comics { format, .. }) => format.map(Value::ComicsFormat),
            _ => return None,
        })
    }

    pub(crate) fn values(
        &self,
    ) -> impl Iterator<Item = (ExternalFieldCode, ExternalFieldValue<'_>)> {
        ExternalFieldCode::ALL
            .into_iter()
            .filter_map(|field| self.value(field).map(|value| (field, value)))
    }
}

#[derive(PartialEq, Eq, Serialize)]
pub(crate) enum ExternalFieldValue<'a> {
    Text(&'a str),
    Names(&'a [String]),
    Date(PartialDate),
    MangaFormat(MangaFormat),
    ComicsFormat(ComicsFormat),
    Count(i32),
    State(ReleaseState),
    SourceMaterial(SourceMaterial),
    Demographic(Demographic),
    Genres(BTreeSet<&'a str>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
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

impl ExternalFieldCode {
    pub(crate) const ALL: [Self; 24] = [
        Self::Title,
        Self::Author,
        Self::Edition,
        Self::PageCount,
        Self::ReleaseDate,
        Self::EndDate,
        Self::ReleaseState,
        Self::Genres,
        Self::OriginalTitle,
        Self::Format,
        Self::SeasonsCount,
        Self::EpisodesCount,
        Self::Director,
        Self::Duration,
        Self::Studio,
        Self::SourceMaterial,
        Self::Mangaka,
        Self::Illustrator,
        Self::ChaptersCount,
        Self::VolumeCount,
        Self::Demographic,
        Self::Scenarist,
        Self::Colorist,
        Self::Publisher,
    ];

    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Title => "title",
            Self::Author => "author",
            Self::Edition => "edition",
            Self::PageCount => "page_count",
            Self::ReleaseDate => "release_date",
            Self::EndDate => "end_date",
            Self::ReleaseState => "release_state",
            Self::Genres => "genres",
            Self::OriginalTitle => "original_title",
            Self::Format => "format",
            Self::SeasonsCount => "seasons_count",
            Self::EpisodesCount => "episodes_count",
            Self::Director => "director",
            Self::Duration => "duration",
            Self::Studio => "studio",
            Self::SourceMaterial => "source_material",
            Self::Mangaka => "mangaka",
            Self::Illustrator => "illustrator",
            Self::ChaptersCount => "chapters_count",
            Self::VolumeCount => "volume_count",
            Self::Demographic => "demographic",
            Self::Scenarist => "scenarist",
            Self::Colorist => "colorist",
            Self::Publisher => "publisher",
        }
    }

    pub(crate) fn from_code(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|field| field.code() == value)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExternalAttribution {
    pub field: ExternalFieldCode,
    pub source_url: String,
    pub rights_policy: String,
    pub credit: String,
    pub modified: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExternalSource {
    pub reference: ExternalReference,
    pub canonical_url: String,
    pub verified_at: Option<String>,
    pub attributions: Vec<ExternalAttribution>,
}

impl ExternalSource {
    pub fn public_url(&self) -> Option<&str> {
        let fixed_url = self.reference.public_url()?;
        (self.canonical_url == fixed_url
            || self.reference.provider == ExternalProvider::Tvmaze
                && tvmaze::valid_slug_url(&self.canonical_url, &fixed_url))
        .then_some(self.canonical_url.as_str())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalResolution {
    pub target: Option<ExternalLocalTarget>,
    pub candidates: Vec<IdentityCandidate>,
    pub new_references: Vec<ExternalReference>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalLocalTarget {
    pub id: String,
    pub title: String,
    pub in_my_library: bool,
    pub release_date: Option<PartialDate>,
    pub details: MediaDetails,
    pub shared_cover: Option<CoverRef>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExternalPreview {
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub preview_token: String,
    pub offered: ExternalOfferedFields,
    pub first_publish_year: Option<u16>,
    pub sources: Vec<ExternalSource>,
    pub resolution: ExternalResolution,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enrichment: Option<EnrichmentPreview>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct EnrichmentPreview {
    pub fields: Vec<enrichment::EnrichmentField>,
    pub shared_cover: Option<CoverRef>,
    pub saga_candidates: Vec<crate::profiles::foundation::SagaSummary>,
    pub saga_already_associated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnrichmentSaga {
    Create,
    Associate,
}

pub struct EnrichmentConfirmation {
    pub binding: ExternalPreviewBinding,
    pub selections: Vec<enrichment::EnrichmentSelection>,
    pub add_references: bool,
    pub saga: Option<EnrichmentSaga>,
    pub saga_id: Option<String>,
    pub identity_review: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum EnrichmentResult {
    Saved,
    ReviewIdentity {
        review: crate::catalog::identity::IdentityReview,
    },
}

pub struct ExternalPreviewBinding {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub preview_token: String,
    pub destination: ExternalDestination,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExternalConfirmation {
    pub media_type: MediaType,
    pub reference: ExternalReference,
    pub edition_id: Option<String>,
    pub revision: String,
    pub preview_token: String,
    pub input: MediaInput,
    pub destination: ExternalDestination,
    pub expected_media_id: Option<String>,
    pub decision: Option<IdentityDecision>,
    pub saga_id: Option<String>,
    pub sagas: crate::profiles::foundation::WorkSagaChanges,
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
    ChooseSaga {
        candidates: Vec<crate::profiles::foundation::SagaSummary>,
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
    PreviewUnavailable,
    PreviewInUse,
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

/// A fixed credential check for the supported authenticated providers.
#[derive(Clone, Copy)]
pub enum CredentialCheck {
    Tmdb,
    MyAnimeList,
    Metron,
}

impl CredentialCheck {
    pub async fn test(self, discovery: &Discovery, secret: &str) -> Result<(), ExternalError> {
        match self {
            Self::Tmdb => discovery.tmdb.check_credential(secret).await,
            Self::MyAnimeList => discovery.my_anime_list.check_credential(secret).await,
            Self::Metron => discovery
                .metron
                .search("Watchmen", 1, secret)
                .await
                .map(|_| ()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MetadataLanguage {
    En,
    #[default]
    Fr,
}

impl MetadataLanguage {
    fn code(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Fr => "fr",
        }
    }

    fn fallback(self) -> Self {
        match self {
            Self::En => Self::Fr,
            Self::Fr => Self::En,
        }
    }
}

#[derive(Default)]
pub struct ExternalAccess<'a> {
    pub page: Option<u16>,
    pub credential: Option<&'a str>,
    pub language: MetadataLanguage,
}

#[derive(Default)]
pub struct Discovery {
    provider_covers: provider_covers::ProviderCovers,
    open_library: OpenLibrary,
    tvmaze: Tvmaze,
    tmdb: tmdb::Tmdb,
    wikidata: Wikidata,
    my_anime_list: my_anime_list::MyAnimeList,
    metron: metron::Metron,
    manga_updates: manga_updates::MangaUpdates,
    bnf: bnf::Bnf,
    snapshots: Snapshots,
}

impl Discovery {
    pub async fn search(
        &self,
        media_type: MediaType,
        query: &str,
    ) -> Result<ExternalSearchResult, ExternalError> {
        self.search_with_provider(
            media_type,
            ExternalProvider::for_media_type(media_type),
            query,
        )
        .await
    }

    pub async fn search_with_provider(
        &self,
        media_type: MediaType,
        provider: ExternalProvider,
        query: &str,
    ) -> Result<ExternalSearchResult, ExternalError> {
        self.search_authenticated(media_type, provider, query, ExternalAccess::default())
            .await
    }

    pub async fn search_authenticated(
        &self,
        media_type: MediaType,
        provider: ExternalProvider,
        query: &str,
        access: ExternalAccess<'_>,
    ) -> Result<ExternalSearchResult, ExternalError> {
        if !ExternalProvider::available_for(media_type).contains(&provider) {
            return Err(ExternalError::UnsupportedType);
        }
        const MAX_PAGE: u16 = 100;
        let page = access.page.unwrap_or(1);
        let pageable = matches!(
            provider,
            ExternalProvider::OpenLibrary
                | ExternalProvider::Bnf
                | ExternalProvider::Metron
                | ExternalProvider::MangaUpdates
                | ExternalProvider::MyAnimeList
                | ExternalProvider::Tmdb
        );
        if !(1..=MAX_PAGE).contains(&page) || (!pageable && page != 1) {
            return Err(ExternalError::InvalidInput("page"));
        }
        let (candidates, more) = match provider {
            ExternalProvider::OpenLibrary => {
                self.open_library
                    .search(media_type, query, page, access.language)
                    .await?
            }
            ExternalProvider::Tvmaze => (self.tvmaze.search(query).await?, false),
            ExternalProvider::Wikidata => {
                self.wikidata
                    .search(media_type, query, access.language)
                    .await?
            }
            ExternalProvider::MangaUpdates => self.manga_updates.search(query, page).await?,
            ExternalProvider::Metron => {
                self.metron
                    .search(query, page, required(access.credential)?)
                    .await?
            }
            ExternalProvider::Bnf => self.bnf.search(media_type, query, page).await?,
            ExternalProvider::MyAnimeList => {
                self.my_anime_list
                    .search(
                        media_type,
                        query,
                        page,
                        required(access.credential)?,
                        access.language,
                    )
                    .await?
            }
            ExternalProvider::Tmdb => {
                self.tmdb
                    .search(
                        media_type,
                        query,
                        page,
                        required(access.credential)?,
                        access.language,
                    )
                    .await?
            }
        };
        let next_page = (pageable && more && page < MAX_PAGE).then_some(page + 1);
        Ok(ExternalSearchResult {
            candidates,
            partial: more && next_page.is_none(),
            next_page,
        })
    }

    pub async fn preview(
        &self,
        profiles: &Profiles,
        media_type: MediaType,
        reference: ExternalReference,
        edition_id: Option<String>,
        destination: ExternalDestination,
    ) -> Result<ExternalPreview, ExternalError> {
        self.preview_authenticated(
            profiles,
            media_type,
            reference,
            edition_id,
            destination,
            ExternalAccess::default(),
        )
        .await
    }

    pub async fn preview_authenticated(
        &self,
        profiles: &Profiles,
        media_type: MediaType,
        reference: ExternalReference,
        edition_id: Option<String>,
        destination: ExternalDestination,
        access: ExternalAccess<'_>,
    ) -> Result<ExternalPreview, ExternalError> {
        let epoch = profiles.data_epoch();
        let context = profiles.get().await?.active;
        let verified = self
            .verify(media_type, &reference, edition_id.as_deref(), access)
            .await?;
        self.prepare_preview_for_context(profiles, verified, destination, context, epoch)
            .await
    }

    #[cfg(test)]
    pub(crate) async fn prepare_preview(
        &self,
        profiles: &Profiles,
        verified: VerifiedPreview,
        destination: ExternalDestination,
    ) -> Result<ExternalPreview, ExternalError> {
        let epoch = profiles.data_epoch();
        let context = profiles.get().await?.active;
        self.prepare_preview_for_context(profiles, verified, destination, context, epoch)
            .await
    }

    async fn prepare_preview_for_context(
        &self,
        profiles: &Profiles,
        verified: VerifiedPreview,
        destination: ExternalDestination,
        context: Option<ProfileContext>,
        epoch: u64,
    ) -> Result<ExternalPreview, ExternalError> {
        let verified_at = Instant::now();
        let utc = time::OffsetDateTime::now_utc();
        let timestamp = format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
            utc.year(),
            u8::from(utc.month()),
            utc.day(),
            utc.hour(),
            utc.minute(),
            utc.second(),
            utc.millisecond()
        );
        let mut verified = verified;
        for source in &mut verified.sources {
            source.verified_at = Some(timestamp.clone());
        }
        let mut preview = profiles
            .resolve_external_for_context(
                verified.clone(),
                destination.clone(),
                context.clone(),
                None,
            )
            .await?;
        if profiles.data_epoch() != epoch {
            return Err(ProfileError::StaleContext.into());
        }
        preview.preview_token = self.snapshots.insert(
            verified,
            destination,
            context,
            preview.revision.clone(),
            verified_at,
            epoch,
        )?;
        Ok(preview)
    }

    pub async fn rebind_preview(
        &self,
        profiles: &Profiles,
        request: ExternalPreviewBinding,
    ) -> Result<ExternalPreview, ExternalError> {
        let (lease, verified) = self.snapshots.lease_for_rebind(&request)?;
        let context = lease.context().cloned();
        let mut preview = profiles
            .resolve_external_for_context(verified, request.destination, context, Some(lease))
            .await?;
        preview.preview_token = request.preview_token;
        Ok(preview)
    }

    pub fn check_preview(&self, request: &ExternalConfirmation) -> Result<(), ExternalError> {
        crate::catalog::identity::check_input_size(&request.input)?;
        self.snapshots.check(request)
    }

    pub async fn confirm(
        &self,
        profiles: &Profiles,
        request: ExternalConfirmation,
        cover: Option<(CoverScope, PreparedCover)>,
    ) -> Result<ExternalConfirmationResult, ExternalError> {
        if matches!(request.destination, ExternalDestination::Enrichment(_)) {
            return Err(ExternalError::InvalidInput("destination"));
        }
        crate::catalog::identity::check_input_size(&request.input)?;
        if request.media_type != request.input.details.media_type() {
            return Err(ExternalError::InvalidInput("media_type"));
        }
        if matches!(request.destination, ExternalDestination::Catalog)
            && matches!(cover, Some((CoverScope::Personal, _)))
        {
            return Err(ExternalError::InvalidInput("cover_scope"));
        }
        let (lease, verified) = self.snapshots.lease(&request)?;
        profiles
            .confirm_prepared_external(request, verified, cover, Some(lease))
            .await
    }

    pub async fn confirm_enrichment(
        &self,
        profiles: &Profiles,
        request: EnrichmentConfirmation,
        cover: Option<PreparedCover>,
    ) -> Result<EnrichmentResult, ExternalError> {
        if !matches!(
            request.binding.destination,
            ExternalDestination::Enrichment(_)
        ) {
            return Err(ExternalError::InvalidInput("destination"));
        }
        let (lease, verified) = self.snapshots.lease_for_rebind(&request.binding)?;
        profiles
            .confirm_enrichment(request, verified, cover, lease)
            .await
    }

    async fn verify(
        &self,
        media_type: MediaType,
        reference: &ExternalReference,
        edition_id: Option<&str>,
        access: ExternalAccess<'_>,
    ) -> Result<VerifiedPreview, ExternalError> {
        if !ExternalProvider::available_for(media_type).contains(&reference.provider) {
            return Err(ExternalError::UnsupportedType);
        }
        match reference.provider {
            ExternalProvider::OpenLibrary => {
                self.open_library
                    .preview(media_type, reference, edition_id)
                    .await
            }
            ExternalProvider::Tvmaze => self.tvmaze.preview(reference, edition_id).await,
            ExternalProvider::MangaUpdates => {
                self.manga_updates.preview(reference, edition_id).await
            }
            ExternalProvider::Metron => {
                self.metron
                    .preview(reference, edition_id, required(access.credential)?)
                    .await
            }
            ExternalProvider::Bnf => self.bnf.preview(media_type, reference, edition_id).await,
            ExternalProvider::MyAnimeList => {
                self.my_anime_list
                    .preview(
                        media_type,
                        reference,
                        edition_id,
                        required(access.credential)?,
                        access.language,
                    )
                    .await
            }
            ExternalProvider::Tmdb => {
                self.tmdb
                    .preview(
                        media_type,
                        reference,
                        edition_id,
                        required(access.credential)?,
                        access.language,
                    )
                    .await
            }
            ExternalProvider::Wikidata => {
                self.wikidata
                    .preview(media_type, reference, edition_id, access.language)
                    .await
            }
        }
    }
}

#[derive(Clone, Serialize)]
pub(crate) struct VerifiedPreview {
    pub(crate) media_type: MediaType,
    pub(crate) reference: ExternalReference,
    pub(crate) edition_id: Option<String>,
    pub(crate) offered: ExternalOfferedFields,
    pub(crate) first_publish_year: Option<u16>,
    pub(crate) sources: Vec<ExternalSource>,
}

impl VerifiedPreview {
    fn single_source(
        media_type: MediaType,
        reference: &ExternalReference,
        offered: ExternalOfferedFields,
        first_publish_year: Option<u16>,
        policy: &str,
        credit: &str,
    ) -> Option<Self> {
        let canonical_url = reference.public_url()?;
        let attributions = offered
            .values()
            .map(|(field, _)| ExternalAttribution {
                field,
                source_url: canonical_url.clone(),
                rights_policy: policy.to_owned(),
                credit: credit.to_owned(),
                modified: false,
            })
            .collect();
        Some(Self {
            media_type,
            reference: reference.clone(),
            edition_id: None,
            offered,
            first_publish_year,
            sources: vec![ExternalSource {
                reference: reference.clone(),
                canonical_url,
                verified_at: None,
                attributions,
            }],
        })
    }

    pub(crate) fn validate_rights(&self) -> Result<(), ExternalError> {
        let allowed = !self.sources.is_empty() && self.sources.iter().all(source_rights_allowed);
        if !allowed {
            return Err(ExternalError::RightsUnavailable);
        }
        Ok(())
    }

    pub(crate) fn resolve(
        self,
        resolution: ExternalResolution,
    ) -> Result<ExternalPreview, ExternalError> {
        let bytes = serde_json::to_vec(&(
            self.media_type,
            &self.reference,
            &self.edition_id,
            self.offered.values().collect::<Vec<_>>(),
            self.first_publish_year,
            self.sources
                .iter()
                .map(|source| {
                    (
                        &source.reference,
                        &source.canonical_url,
                        &source.attributions,
                    )
                })
                .collect::<Vec<_>>(),
        ))
        .map_err(|_| ProfileError::Internal)?;
        Ok(ExternalPreview {
            preview_token: String::new(),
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
            enrichment: None,
        })
    }
}

pub(crate) fn source_rights_allowed(source: &ExternalSource) -> bool {
    match source.reference.provider {
        ExternalProvider::OpenLibrary => open_library::rights_allowed(source),
        ExternalProvider::Tvmaze => tvmaze::rights_allowed(source),
        ExternalProvider::Wikidata => wikidata::rights_allowed(source),
        ExternalProvider::Tmdb => tmdb::rights_allowed(source),
        ExternalProvider::MyAnimeList => my_anime_list::rights_allowed(source),
        ExternalProvider::Metron => metron::rights_allowed(source),
        ExternalProvider::MangaUpdates => manga_updates::rights_allowed(source),
        ExternalProvider::Bnf => bnf::rights_allowed(source),
    }
}

struct ProviderResponse {
    data: serde_json::Value,
    status: u16,
    started: Instant,
}

impl ProviderResponse {
    fn decode(response: TransportResponse, started: Instant) -> Result<Self, ExternalError> {
        let status = response.status.as_u16();
        let data = serde_json::from_slice(&response.body)
            .map_err(|_| invalid_response(status, started))?;
        Ok(Self {
            data,
            status,
            started,
        })
    }

    fn invalid(&self) -> ExternalError {
        invalid_response(self.status, self.started)
    }
}

fn network_failure(failure: TransportFailure, started: Instant, lookup: bool) -> ExternalError {
    let status = failure.status.map(|status| status.as_u16());
    if lookup && status == Some(404) {
        return ExternalError::NotFound;
    }
    let category = match failure.outcome {
        NetworkProbeOutcome::Busy => ExternalNetworkCategory::Busy,
        NetworkProbeOutcome::ConnectionFailed => ExternalNetworkCategory::ConnectionFailed,
        NetworkProbeOutcome::TimedOut => ExternalNetworkCategory::TimedOut,
        NetworkProbeOutcome::RateLimited => ExternalNetworkCategory::RateLimited,
        NetworkProbeOutcome::BodyReadFailed
        | NetworkProbeOutcome::ResponseTooLarge
        | NetworkProbeOutcome::InvalidResponse => ExternalNetworkCategory::InvalidResponse,
        _ => ExternalNetworkCategory::Unavailable,
    };
    ExternalError::Network(ExternalNetworkError {
        category,
        phase: failure.phase,
        http_status: status,
        retry_after_ms: failure
            .retry_after
            .map(|duration| as_u64(duration.as_nanos().div_ceil(1_000_000))),
        elapsed_ms: as_u64(started.elapsed().as_millis()),
    })
}

fn invalid_response(status: u16, started: Instant) -> ExternalError {
    ExternalError::Network(ExternalNetworkError {
        category: ExternalNetworkCategory::InvalidResponse,
        phase: NetworkProbePhase::Decode,
        http_status: Some(status),
        retry_after_ms: None,
        elapsed_ms: as_u64(started.elapsed().as_millis()),
    })
}

fn busy(started: Instant) -> ExternalError {
    ExternalError::Network(ExternalNetworkError {
        category: ExternalNetworkCategory::Busy,
        phase: NetworkProbePhase::RequestBudget,
        http_status: None,
        retry_after_ms: None,
        elapsed_ms: as_u64(started.elapsed().as_millis()),
    })
}

fn constrained_text(value: &str, limit: usize) -> Option<&str> {
    let trimmed = value.trim();
    (!trimmed.is_empty() && !trimmed.contains('\0') && trimmed.chars().count() <= limit)
        .then_some(trimmed)
}

fn text(value: &serde_json::Value, limit: usize) -> Option<&str> {
    constrained_text(value.as_str()?, limit)
}

fn required(credential: Option<&str>) -> Result<&str, ExternalError> {
    credential.ok_or(ExternalError::ProviderUnconfigured)
}

#[cfg(test)]
mod provider_dispatch_tests {
    use super::*;

    #[tokio::test]
    async fn rejects_invalid_pages_before_contacting_the_provider() {
        let discovery = Discovery::default();
        for (provider, media_type, page) in [
            (ExternalProvider::Bnf, MediaType::Book, 0),
            (ExternalProvider::MangaUpdates, MediaType::Manga, 101),
            (ExternalProvider::Tvmaze, MediaType::Series, 2),
        ] {
            let result = discovery
                .search_authenticated(
                    media_type,
                    provider,
                    "Title",
                    ExternalAccess {
                        page: Some(page),
                        ..ExternalAccess::default()
                    },
                )
                .await;
            assert_eq!(result, Err(ExternalError::InvalidInput("page")));
        }
    }
}
