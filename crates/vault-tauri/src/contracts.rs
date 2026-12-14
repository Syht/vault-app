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
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EpisodeFormat {
    VariableLength,
    FiveMin,
    TenMin,
    TwentyMin,
    ThirtyMin,
    FortyMin,
    FiftyMin,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AdaptedFrom {
    Manga,
    LightNovel,
    VisualNovel,
    VideoGame,
    Webtoon,
    AnimeOriginal,
    Drama,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Demographic {
    Shonen,
    Seinen,
    Shojo,
    Josei,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(
    tag = "media_type",
    rename_all = "SCREAMING_SNAKE_CASE",
    deny_unknown_fields
)]
pub enum MediaDetails {
    Book {
        author: Option<String>,
        edition: Option<String>,
        page_count: Option<i32>,
    },
    Film {
        director: Option<String>,
        duration: Option<i32>,
        box_office: Option<String>,
        budget: Option<String>,
        saga: Option<String>,
    },
    Series {
        seasons_count: Option<i32>,
        episodes_count: Option<i32>,
        showrunner: Option<String>,
        network: Option<String>,
        episode_format: Option<EpisodeFormat>,
    },
    Anime {
        studio: Option<String>,
        episodes_count: Option<i32>,
        adapted_from: Option<AdaptedFrom>,
    },
    Manga {
        mangaka: Option<String>,
        illustrator: Option<String>,
        chapters_count: Option<i32>,
        volume_count: Option<i32>,
        demographic: Option<Demographic>,
    },
    Comics {
        scenarist: Option<String>,
        volume_count: Option<i32>,
        illustrator: Option<String>,
        colorist: Option<String>,
        publisher: Option<String>,
    },
}
#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct MediaInput {
    pub title: String,
    pub description: Option<String>,
    pub release_date: Option<String>,
    pub end_date: Option<String>,
    pub release_state: ReleaseState,
    pub genres: Vec<String>,
    pub details: MediaDetails,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct CatalogQuery {
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub release_state: Option<ReleaseState>,
    pub genre: Option<String>,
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
    Page { page: i32 },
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
}
#[derive(Serialize, Deserialize, TS)]
pub struct CoverRef {
    pub revision: String,
    pub width: u32,
    pub height: u32,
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
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ListCatalogRequest {
    pub query: CatalogQuery,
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
    pub cover: Option<CoverReplacement>,
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct UpdateMediaRequest {
    pub id: String,
    pub input: MediaInput,
    #[ts(optional)]
    pub cover: Option<CoverEdit>,
}
#[derive(Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct LibraryQuery {
    pub title: Option<String>,
    pub media_type: Option<MediaType>,
    pub status: Option<ConsumptionStatus>,
    pub page: u32,
    pub size: u32,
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
}
#[derive(Deserialize, TS)]
#[serde(deny_unknown_fields)]
pub struct UpdateLibraryTrackingRequest {
    pub entry_id: String,
    pub expected: ProfileContext,
    pub change: TrackingChange,
}
#[derive(Serialize, TS)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum IpcError {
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
    DuplicateMedia,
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

pub fn typescript_contract() -> String {
    let c = Config::default();
    let mut declarations = vec![
        AppVersion::decl(&c),
        ProfileContext::decl(&c),
        Profile::decl(&c),
        ProfileState::decl(&c),
        CreateProfileRequest::decl(&c),
        SelectProfileRequest::decl(&c),
        DeleteProfileRequest::decl(&c),
        IpcError::decl(&c),
        MediaType::decl(&c),
        ReleaseState::decl(&c),
        EpisodeFormat::decl(&c),
        AdaptedFrom::decl(&c),
        Demographic::decl(&c),
        MediaDetails::decl(&c),
        MediaInput::decl(&c),
        CatalogQuery::decl(&c),
        ConsumptionStatus::decl(&c),
        TrackingProgress::decl(&c),
        Tracking::decl(&c),
        CoverRef::decl(&c),
        CoverScope::decl(&c),
        CoverTarget::decl(&c),
        PrepareCoverRequest::decl(&c),
        PreparedCover::decl(&c),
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
        MediaIdRequest::decl(&c),
        CreateMediaRequest::decl(&c),
        UpdateMediaRequest::decl(&c),
        LibraryQuery::decl(&c),
        ListLibraryRequest::decl(&c),
        LibraryMediaRequest::decl(&c),
        CreateLibraryMediaRequest::decl(&c),
        LibraryAddOutcome::decl(&c),
        LibraryAddResult::decl(&c),
        TrackingChange::decl(&c),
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
