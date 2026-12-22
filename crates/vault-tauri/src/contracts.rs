use serde::{Deserialize, Serialize};
use ts_rs::{Config, TS};

#[derive(Serialize, TS)]
pub struct AppVersion {
    pub version: String,
}
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct ProfileContext {
    pub profile_id: String,
    pub generation: String,
}
#[derive(Serialize, TS)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub created_at: String,
}
#[derive(Serialize, TS)]
pub struct ProfileState {
    pub profiles: Vec<Profile>,
    pub active: Option<ProfileContext>,
}
#[derive(Deserialize, TS)]
pub struct CreateProfileRequest {
    pub name: String,
    pub expected: Option<ProfileContext>,
}
#[derive(Deserialize, TS)]
pub struct SelectProfileRequest {
    pub profile_id: String,
    pub expected: Option<ProfileContext>,
}
#[derive(Deserialize, TS)]
pub struct DeleteProfileRequest {
    pub profile_id: String,
    pub expected: Option<ProfileContext>,
    pub confirmed: bool,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MediaType {
    Book,
    Film,
    Series,
    Anime,
    Manga,
    Comics,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReleaseState {
    Upcoming,
    Ongoing,
    Hiatus,
    Complete,
    Canceled,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "precision", rename_all = "snake_case", deny_unknown_fields)]
pub enum PartialDate {
    Year { year: u16 },
    Month { year: u16, month: u8 },
    Day { year: u16, month: u8, day: u8 },
}

#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MangaFormat {
    OneShot,
    Series,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ComicsFormat {
    StandaloneAlbum,
    Series,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SourceMaterial {
    Original,
    Manga,
    LightNovel,
    NovelOrShortStory,
    VisualNovel,
    VideoGame,
    Webtoon,
    Comics,
    Film,
    TvSeries,
    OtherSource,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Demographic {
    Shonen,
    Seinen,
    Shojo,
    Josei,
    Kodomo,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum EpisodeDuration {
    Minutes { minutes: i32 },
    Variable,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(
    tag = "media_type",
    rename_all = "SCREAMING_SNAKE_CASE",
    deny_unknown_fields
)]
pub enum MediaDetails {
    Book {
        authors: Vec<String>,
        edition: Option<String>,
        page_count: Option<i32>,
    },
    Film {
        directors: Vec<String>,
        duration: Option<i32>,
    },
    Series {
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        creators: Vec<String>,
        episode_duration: Option<EpisodeDuration>,
    },
    Anime {
        studios: Vec<String>,
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        episode_duration: Option<EpisodeDuration>,
        source_material: Option<SourceMaterial>,
    },
    Manga {
        format: MangaFormat,
        authors: Vec<String>,
        illustrators: Vec<String>,
        chapters_count: Option<i32>,
        volume_count: Option<i32>,
        demographic: Option<Demographic>,
    },
    Comics {
        format: ComicsFormat,
        writers: Vec<String>,
        volume_count: Option<i32>,
        illustrators: Vec<String>,
        colorists: Vec<String>,
        publisher: Option<String>,
    },
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct MediaInput {
    pub title: String,
    pub original_title: Option<String>,
    pub description: Option<String>,
    pub release_date: Option<PartialDate>,
    pub end_date: Option<PartialDate>,
    pub release_state: Option<ReleaseState>,
    pub genres: Vec<String>,
    pub details: MediaDetails,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CatalogQuery {
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub release_state: Option<ReleaseState>,
    #[serde(default)]
    pub missing_release_state: bool,
    pub genre: Option<String>,
    #[ts(optional)]
    pub saga_id: Option<String>,
    #[ts(optional)]
    pub exclude_saga_id: Option<String>,
    pub page: u32,
    pub size: u32,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConsumptionStatus {
    ToConsume,
    InProgress,
    Finished,
    Dropped,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TrackingProgress {
    Volume { volume: i32 },
    Chapter { chapter: i32 },
    Episode { season: i32, episode: i32 },
}
#[derive(Serialize, Deserialize, TS)]
pub struct Tracking {
    pub entry_id: String,
    pub status: ConsumptionStatus,
    pub progress: Option<TrackingProgress>,
    pub rating_half_points: Option<u8>,
    pub personal_comment: Option<String>,
}
#[derive(Serialize, Deserialize, TS)]
pub struct CoverProvenance {
    pub reference: ExternalReference,
    pub source_url: String,
    pub credit: String,
    pub rights_policy: String,
    pub verified_at: String,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CoverRef {
    pub revision: String,
    pub width: u32,
    pub height: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub provenance: Option<CoverProvenance>,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum CoverScope {
    Shared,
    Personal,
}
#[derive(Deserialize, PartialEq, Eq, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CoverTarget {
    CreateCatalog,
    CreateLibrary,
    EditCatalog { media_id: String },
    EditPersonal { entry_id: String },
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PrepareCoverRequest {
    pub target: CoverTarget,
    pub expected: Option<ProfileContext>,
}
#[derive(Serialize, TS)]
pub struct PreparedCover {
    pub token: String,
    pub width: u32,
    pub height: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub provenance: Option<CoverProvenance>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ExternalThumbnailRequest {
    pub media_type: MediaType,
    pub reference: ExternalReference,
}
#[derive(Serialize, Deserialize, TS)]
pub struct ExternalThumbnail {
    pub jpeg: Vec<u8>,
    pub source_url: String,
    pub credit: String,
    pub rights_policy: String,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PreparedCoverRequest {
    pub token: String,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ReadCoverRequest {
    pub media_id: String,
    pub scope: CoverScope,
    pub revision: String,
    pub expected: Option<ProfileContext>,
}
#[derive(Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CoverReplacement {
    Replace { token: String },
}
#[derive(Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CoverEdit {
    Replace { token: String },
    Remove,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct LibraryCreationCover {
    pub token: String,
    pub scope: CoverScope,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct UpdatePersonalCoverRequest {
    pub entry_id: String,
    pub expected: ProfileContext,
    pub cover: CoverEdit,
}
#[derive(Serialize, Deserialize, TS)]
pub struct Media {
    pub id: String,
    pub created_at: String,
    pub input: MediaInput,
    pub in_my_library: bool,
    pub referenced_by_library: bool,
    pub average_rating_hundredths: Option<u16>,
    pub my_tracking: Option<Tracking>,
    pub shared_cover: Option<CoverRef>,
    pub personal_cover: Option<CoverRef>,
}
#[derive(Serialize, Deserialize, TS)]
pub struct CatalogPage {
    pub items: Vec<Media>,
    #[ts(type = "number")]
    pub total: u64,
}
#[derive(Serialize, Deserialize, TS)]
pub struct DashboardStatusCount {
    pub status: ConsumptionStatus,
    #[ts(type = "number")]
    pub count: u64,
}
#[derive(Serialize, Deserialize, TS)]
pub struct DashboardMediaTypeCount {
    pub media_type: MediaType,
    #[ts(type = "number")]
    pub count: u64,
}
#[derive(Serialize, Deserialize, TS)]
pub struct DashboardSummary {
    #[ts(type = "number")]
    pub total: u64,
    pub by_status: Vec<DashboardStatusCount>,
    pub by_media_type: Vec<DashboardMediaTypeCount>,
    pub in_progress: Vec<Media>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct GetDashboardRequest {
    pub expected: ProfileContext,
    pub limit: u32,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum SortScope {
    Catalog,
    Library,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum SortDirection {
    Ascending,
    Descending,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum SortCriterion {
    Title,
    ReleaseDate,
    SharedMeanRating,
    PersonalRating,
    MediaType,
    ReleaseState,
    ConsumptionStatus,
    BookPageCount,
    BookAuthor,
    FilmDuration,
    FilmDirector,
    SeriesSeasonsCount,
    SeriesEpisodesCount,
    SeriesEpisodeDuration,
    AnimeSeasonsCount,
    AnimeEpisodesCount,
    AnimeEpisodeDuration,
    MangaChaptersCount,
    MangaVolumeCount,
    MangaAuthor,
    ComicsVolumeCount,
    ComicsAuthor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct SortKey {
    pub criterion: SortCriterion,
    pub direction: SortDirection,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ReadSortRequest {
    pub expected: ProfileContext,
    pub scope: SortScope,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ReplaceSortRequest {
    pub expected: ProfileContext,
    pub scope: SortScope,
    pub keys: Vec<SortKey>,
}

#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ListCatalogRequest {
    pub query: CatalogQuery,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvExportResult {
    pub saved: bool,
    pub count: u32,
    pub spreadsheet_warning: bool,
    pub saga_name_collision: bool,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvCandidate {
    pub id: String,
    pub title: String,
    pub release_date: Option<PartialDate>,
    pub fields: Vec<CsvField>,
    pub identity_matches: Vec<CsvIdentityMatch>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvIdentityMatch {
    pub id: String,
    pub title: String,
    pub release_date: Option<PartialDate>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvField {
    pub field: String,
    #[ts(type = "string | number | string[] | PartialDate | EpisodeDuration | null")]
    pub current: serde_json::Value,
    #[ts(type = "string | number | string[] | PartialDate | EpisodeDuration | null")]
    pub proposed: serde_json::Value,
    pub complement: Option<Vec<String>>,
    pub difference: external::EnrichmentDifference,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CsvSelection {
    pub field: String,
    pub mode: external::EnrichmentMode,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvSaga {
    pub name: String,
    pub candidates: Vec<SagaSummary>,
}

#[derive(Serialize, Deserialize, TS)]
pub struct CsvReviewRow {
    pub line: u32,
    pub error: Option<String>,
    pub input: Option<MediaInput>,
    pub candidates: Vec<CsvCandidate>,
    pub reference_owner: Option<String>,
    pub source_issue: Option<String>,
    pub sources: Vec<external::ExternalSource>,
    pub sagas: Vec<CsvSaga>,
    pub batch_title_keys: Vec<String>,
}

#[derive(Serialize, TS)]
pub struct CsvImportPreview {
    pub token: String,
    pub source_name: Option<String>,
    pub rows: Vec<CsvReviewRow>,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CsvAction {
    Create,
    Enrich {
        target: String,
        fields: Vec<CsvSelection>,
    },
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CsvSagaDecision {
    pub index: u32,
    pub target: Option<String>,
}

#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CsvDecision {
    pub line: u32,
    pub action: CsvAction,
    pub keep_sources: bool,
    pub confirm_identity: bool,
    pub sagas: Vec<CsvSagaDecision>,
    pub omitted_sagas: Vec<u32>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct MediaIdRequest {
    pub id: String,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CreateMediaRequest {
    pub input: MediaInput,
    #[ts(optional)]
    pub sagas: Option<WorkSagaChanges>,
    #[ts(optional)]
    pub cover: Option<CoverReplacement>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct UpdateMediaRequest {
    pub id: String,
    pub input: MediaInput,
    #[ts(optional)]
    pub sagas: Option<WorkSagaChanges>,
    #[ts(optional)]
    pub cover: Option<CoverEdit>,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct LibraryQuery {
    #[ts(optional = nullable)]
    pub collection_id: Option<String>,
    #[ts(optional = nullable)]
    pub exclude_collection_id: Option<String>,
    pub genre: Option<String>,
    #[ts(optional)]
    pub saga_id: Option<String>,
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub status: Option<ConsumptionStatus>,
    pub page: u32,
    pub size: u32,
}
#[derive(Serialize, Deserialize, TS)]
pub struct SagaSummary {
    pub id: String,
    pub name: String,
    pub work_count: u32,
}
#[derive(Serialize, Deserialize, TS)]
pub struct SagaDetail {
    pub saga: SagaSummary,
    pub works: Vec<Media>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ListSagasRequest {
    pub work_id: Option<String>,
    pub search: Option<String>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ReadSagaRequest {
    pub saga_id: String,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct WorkSagaChanges {
    pub add: Vec<String>,
    pub remove: Vec<String>,
    pub create: Option<String>,
}
#[derive(Deserialize, TS)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum ChangeSagaRequest {
    Create {
        name: String,
        work_ids: Vec<String>,
    },
    Edit {
        saga_id: String,
        name: String,
        work_ids: Vec<String>,
    },
    Append {
        saga_id: String,
        work_ids: Vec<String>,
    },
    Remove {
        saga_id: String,
        work_id: String,
    },
    Delete {
        saga_id: String,
    },
}
#[derive(Serialize, Deserialize, TS)]
pub struct CollectionSummary {
    pub id: String,
    pub name: String,
    pub work_count: u32,
    pub contains_entry: bool,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ListCollectionsRequest {
    pub expected: ProfileContext,
    pub entry_id: Option<String>,
}
#[derive(Deserialize, TS)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum CollectionChange {
    Create {
        name: String,
        entry_id: Option<String>,
    },
    Rename {
        collection_id: String,
        name: String,
    },
    Delete {
        collection_id: String,
    },
    Add {
        collection_id: String,
        entry_ids: Vec<String>,
    },
    Remove {
        collection_id: String,
        entry_id: String,
    },
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ChangeCollectionRequest {
    pub expected: ProfileContext,
    pub change: CollectionChange,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ListLibraryRequest {
    pub query: LibraryQuery,
    pub expected: ProfileContext,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct LibraryMediaRequest {
    pub id: String,
    pub expected: ProfileContext,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CreateLibraryMediaRequest {
    pub input: MediaInput,
    #[ts(optional)]
    pub sagas: Option<WorkSagaChanges>,
    pub expected: ProfileContext,
    #[ts(optional)]
    pub cover: Option<LibraryCreationCover>,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum LibraryAddOutcome {
    Created,
    Reused,
    AlreadyPresent,
}
#[derive(Serialize, Deserialize, TS)]
pub struct LibraryAddResult {
    pub media: Media,
    pub outcome: LibraryAddOutcome,
    pub cover_applied: bool,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TrackingChange {
    Status {
        status: ConsumptionStatus,
    },
    Progress {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        progress: Option<TrackingProgress>,
    },
    Rating {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        rating_half_points: Option<u8>,
    },
    Comment {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        personal_comment: Option<String>,
    },
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct UpdateLibraryTrackingRequest {
    pub entry_id: String,
    pub expected: ProfileContext,
    pub change: TrackingChange,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum IdentityAction {
    CreateCatalog,
    Edit { id: String },
    CreateLibrary,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum IdentityDecision {
    SaveDistinct,
    Reuse { id: String },
}
#[derive(Serialize, Deserialize, TS)]
pub struct IdentityCandidate {
    pub id: String,
    pub title: String,
    pub original_title: Option<String>,
    pub release_date: Option<PartialDate>,
    pub details: MediaDetails,
    pub shared_cover: Option<CoverRef>,
    pub in_my_library: bool,
}
#[derive(Serialize, Deserialize, TS)]
pub struct IdentityReview {
    pub token: String,
    pub candidates: Vec<IdentityCandidate>,
    pub removed_fields: Vec<String>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ReviewIdentityRequest {
    pub action: IdentityAction,
    pub input: MediaInput,
    pub expected: Option<ProfileContext>,
}
#[derive(Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ConfirmIdentityCover {
    Catalog { cover: CoverEdit },
    Library { cover: LibraryCreationCover },
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ConfirmIdentityRequest {
    pub action: IdentityAction,
    pub input: MediaInput,
    #[ts(optional)]
    pub sagas: Option<WorkSagaChanges>,
    pub expected: Option<ProfileContext>,
    pub token: String,
    pub decision: IdentityDecision,
    #[ts(optional)]
    pub cover: Option<ConfirmIdentityCover>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ValidateCatalogDraftRequest {
    pub input: MediaInput,
    pub local_date: PartialDate,
    pub progress: Option<TrackingProgress>,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum WarningCode {
    UpcomingStartPast,
    ActiveStartFuture,
    CompletedEndFuture,
    UpcomingPublishedUnits,
    CompletedZeroUnits,
    ProgressAbovePublished,
}
#[derive(Serialize, Deserialize, TS)]
pub struct FieldWarning {
    pub code: WarningCode,
    pub field: String,
}
#[derive(Serialize, TS)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum IpcError {
    CsvPreviewBusy,
    Internal,
    InvalidRequest,
    Busy,
    Unavailable,
    Incompatible,
    Corrupt,
    InvalidName,
    InvalidProfileId,
    MissingProfile,
    LastProfile,
    ConfirmationRequired,
    StaleContext,
    InvalidField {
        field: String,
    },
    MissingMedia,
    MissingLibraryEntry,
    ReviewRequired,
    ReviewExpired,
    ImmutableType,
    MediaReferenced,
    CoverChanged,
    CoverTokenUnavailable,
    CoverReadFailed,
    CoverInputTooLarge,
    CoverUnsupportedFormat,
    CoverInvalidImage,
    CoverInvalidDimensions,
    CoverOutputTooLarge,
    ExternalNetwork {
        category: ExternalNetworkCategory,
        http_status: Option<u16>,
        #[ts(type = "number | null")]
        retry_after_ms: Option<u64>,
    },
    ExternalUnconfigured,
    ExternalNotFound,
    ExternalInvalidEdition,
    ExternalRightsUnavailable,
    ExternalReferenceConflict,
    ExternalPreviewUnavailable,
    ExternalPreviewInUse,
    ExternalUnsupportedType,
    ExternalLinkUnavailable,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ConnectivityPhase {
    ClientInitialization,
    RequestBudget,
    Connection,
    HttpStatus,
    Body,
    Decode,
    Complete,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ConnectivityOutcome {
    Success,
    NoResults,
    ClientUnavailable,
    Busy,
    RateLimited,
    ConnectionFailed,
    TimedOut,
    HttpRejected,
    ServiceUnavailable,
    BodyReadFailed,
    ResponseTooLarge,
    InvalidResponse,
}

#[derive(Serialize, TS)]
pub struct ConnectivityReport {
    pub phase: ConnectivityPhase,
    pub outcome: ConnectivityOutcome,
    pub http_status: Option<u16>,
    #[ts(type = "number | null")]
    pub retry_after_ms: Option<u64>,
    #[ts(type = "number")]
    pub elapsed_ms: u64,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum PortableConfirmation {
    EmptyInstallation,
    MatchingProfiles,
    OverlappingProfiles,
    DisjointProfiles,
    Recovery,
}

#[derive(Serialize, TS)]
pub struct PortablePreview {
    pub token: String,
    pub source_name: Option<String>,
    pub exported_at: String,
    pub profiles: Vec<String>,
    pub works: u32,
    pub library_entries: u32,
    pub covers: u32,
    pub confirmation: PortableConfirmation,
}

#[derive(Clone, Copy, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum LocalBackupKind {
    Manual,
    Daily,
    Safety,
}

#[derive(Serialize, TS)]
pub struct LocalBackup {
    pub id: String,
    pub kind: LocalBackupKind,
    #[ts(type = "number")]
    pub bytes: u64,
    #[ts(type = "number")]
    pub modified_ms: u64,
}

#[derive(Debug, PartialEq, Eq, Clone, Copy, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct DailyBackupPreferences {
    pub enabled: bool,
    pub retention: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DailyPublication {
    Idle,
    Disabled,
    NotNeeded,
    Published,
    Replaced,
    Deferred,
    Unknown,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DailyCoverage {
    #[default]
    Unchecked,
    Empty,
    Covered,
    Incomplete,
    Unavailable,
    Uncertain,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DailySetting {
    Unchanged,
    Saved,
    Rejected,
    Unknown,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DailyCleanup {
    Conflict,
    Capacity,
    Reference,
    Damaged,
    Unsupported,
    Inspection,
    Satisfied,
    Pending,
    Paused,
    Review,
    Unknown,
}

#[derive(Serialize, TS)]
pub struct DailyReport {
    pub revision: u32,
    pub coverage: DailyCoverage,
    pub protection_uncertain: bool,
    pub publication: DailyPublication,
    pub setting: DailySetting,
    pub preferences: Option<DailyBackupPreferences>,
    pub confirmation_required: bool,
    pub cleanup: DailyCleanup,
    pub excess: Option<u32>,
    pub files_changed: Option<bool>,
    pub backups: Option<Vec<LocalBackup>>,
}

pub fn typescript_contract() -> String {
    let c = Config::default();
    let mut declarations = vec![
        AppVersion::decl(&c),
        ProfileContext::decl(&c),
        Profile::decl(&c),
        ProfileState::decl(&c),
        PortableConfirmation::decl(&c),
        PortablePreview::decl(&c),
        LocalBackupKind::decl(&c),
        LocalBackup::decl(&c),
        DailyBackupPreferences::decl(&c),
        DailyCoverage::decl(&c),
        DailyPublication::decl(&c),
        DailySetting::decl(&c),
        DailyCleanup::decl(&c),
        DailyReport::decl(&c),
        CreateProfileRequest::decl(&c),
        SelectProfileRequest::decl(&c),
        DeleteProfileRequest::decl(&c),
        IpcError::decl(&c),
        MediaType::decl(&c),
        ReleaseState::decl(&c),
        PartialDate::decl(&c),
        MangaFormat::decl(&c),
        ComicsFormat::decl(&c),
        EpisodeDuration::decl(&c),
        SourceMaterial::decl(&c),
        Demographic::decl(&c),
        MediaDetails::decl(&c),
        MediaInput::decl(&c),
        CatalogQuery::decl(&c),
        SortScope::decl(&c),
        SortDirection::decl(&c),
        SortCriterion::decl(&c),
        SortKey::decl(&c),
        ReadSortRequest::decl(&c),
        ReplaceSortRequest::decl(&c),
        ConsumptionStatus::decl(&c),
        TrackingProgress::decl(&c),
        Tracking::decl(&c),
        CoverProvenance::decl(&c),
        CoverRef::decl(&c),
        CoverScope::decl(&c),
        CoverTarget::decl(&c),
        PrepareCoverRequest::decl(&c),
        PreparedCover::decl(&c),
        ExternalThumbnailRequest::decl(&c),
        ExternalThumbnail::decl(&c),
        PreparedCoverRequest::decl(&c),
        ReadCoverRequest::decl(&c),
        CoverReplacement::decl(&c),
        CoverEdit::decl(&c),
        LibraryCreationCover::decl(&c),
        UpdatePersonalCoverRequest::decl(&c),
        Media::decl(&c),
        CatalogPage::decl(&c),
        DashboardStatusCount::decl(&c),
        DashboardMediaTypeCount::decl(&c),
        DashboardSummary::decl(&c),
        GetDashboardRequest::decl(&c),
        ListCatalogRequest::decl(&c),
        CsvExportResult::decl(&c),
        CsvCandidate::decl(&c),
        CsvIdentityMatch::decl(&c),
        CsvField::decl(&c),
        CsvSelection::decl(&c),
        CsvSaga::decl(&c),
        CsvReviewRow::decl(&c),
        CsvImportPreview::decl(&c),
        CsvAction::decl(&c),
        CsvSagaDecision::decl(&c),
        CsvDecision::decl(&c),
        MediaIdRequest::decl(&c),
        CreateMediaRequest::decl(&c),
        UpdateMediaRequest::decl(&c),
        LibraryQuery::decl(&c),
        SagaSummary::decl(&c),
        SagaDetail::decl(&c),
        ListSagasRequest::decl(&c),
        ReadSagaRequest::decl(&c),
        ChangeSagaRequest::decl(&c),
        WorkSagaChanges::decl(&c),
        ListLibraryRequest::decl(&c),
        CollectionSummary::decl(&c),
        ListCollectionsRequest::decl(&c),
        CollectionChange::decl(&c),
        ChangeCollectionRequest::decl(&c),
        LibraryMediaRequest::decl(&c),
        CreateLibraryMediaRequest::decl(&c),
        LibraryAddOutcome::decl(&c),
        LibraryAddResult::decl(&c),
        TrackingChange::decl(&c),
        IdentityAction::decl(&c),
        IdentityDecision::decl(&c),
        IdentityCandidate::decl(&c),
        IdentityReview::decl(&c),
        ReviewIdentityRequest::decl(&c),
        ConfirmIdentityCover::decl(&c),
        ConfirmIdentityRequest::decl(&c),
        ValidateCatalogDraftRequest::decl(&c),
        WarningCode::decl(&c),
        FieldWarning::decl(&c),
        UpdateLibraryTrackingRequest::decl(&c),
        ConnectivityPhase::decl(&c),
        ConnectivityOutcome::decl(&c),
        ConnectivityReport::decl(&c),
    ];
    declarations.extend(external::declarations(&c));
    format!(
        "// Generated by ts-rs. Do not edit.\n\nexport {}\n",
        declarations.join("\n\nexport ")
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, to_value};
    #[test]
    fn error_contains_only_its_code() {
        assert_eq!(
            to_value(IpcError::Internal).unwrap(),
            json!({"code":"internal"})
        );
    }
    #[test]
    fn profile_state_serializes_wire_contract() {
        let state = ProfileState {
            profiles: vec![],
            active: Some(ProfileContext {
                profile_id: "id".into(),
                generation: "3".into(),
            }),
        };
        assert_eq!(
            to_value(state).unwrap(),
            json!({"profiles":[],"active":{"profile_id":"id","generation":"3"}})
        );
    }
}
mod external;
pub use external::*;
