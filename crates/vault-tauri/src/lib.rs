#![forbid(unsafe_code)]

mod contracts;
#[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
mod native;
#[cfg(feature = "connectivity-probe")]
mod probe;

pub use contracts::{
    AdaptedFrom, AppVersion, CatalogPage, CatalogQuery, ConfirmExternalRequest,
    ConnectivityOutcome, ConnectivityPhase, ConnectivityReport, ConsumptionStatus, CoverEdit,
    CoverRef, CoverReplacement, CoverScope, CoverTarget, CreateLibraryMediaRequest,
    CreateMediaRequest, CreateProfileRequest, DashboardMediaTypeCount, DashboardStatusCount,
    DashboardSummary, DeleteProfileRequest, Demographic, EpisodeFormat, ExternalAttribution,
    ExternalConfirmationResult, ExternalDestination, ExternalEditionHint, ExternalFieldCode,
    ExternalLinkKind, ExternalLocalTarget, ExternalNamespace, ExternalNetworkCategory,
    ExternalOfferedDetails, ExternalOfferedFields, ExternalPreview, ExternalProvider,
    ExternalReconfirmationReason, ExternalReference, ExternalResolution, ExternalSearchCandidate,
    ExternalSearchResult, ExternalSource, GetDashboardRequest, IpcError, LibraryAddOutcome,
    LibraryAddResult, LibraryCreationCover, LibraryMediaRequest, LibraryQuery, ListCatalogRequest,
    ListLibraryRequest, Media, MediaDetails, MediaIdRequest, MediaInput, MediaType,
    OpenExternalLinkRequest, PrepareCoverRequest, PreparedCover, PreparedCoverRequest,
    PreviewExternalRequest, Profile, ProfileContext, ProfileState, ReadCoverRequest, ReleaseState,
    SearchExternalRequest, SelectProfileRequest, Tracking, TrackingChange, TrackingProgress,
    UpdateLibraryTrackingRequest, UpdateMediaRequest, UpdatePersonalCoverRequest,
    typescript_contract,
};
#[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
pub use native::run;
#[cfg(feature = "connectivity-probe")]
pub use probe::run;
