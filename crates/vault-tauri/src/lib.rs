#![forbid(unsafe_code)]

mod contracts;
#[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
mod native;
#[cfg(feature = "connectivity-probe")]
mod probe;

pub use contracts::{
    AppVersion, CatalogPage, CatalogQuery, ComicsFormat, ConfirmExternalRequest,
    ConfirmIdentityRequest, ConnectivityOutcome, ConnectivityPhase, ConnectivityReport,
    ConsumptionStatus, CoverEdit, CoverProvenance, CoverRef, CoverReplacement, CoverScope,
    CoverTarget, CreateLibraryMediaRequest, CreateMediaRequest, CreateProfileRequest,
    DashboardMediaTypeCount, DashboardStatusCount, DashboardSummary, DeleteProfileRequest,
    Demographic, EpisodeDuration, ExternalAttribution, ExternalConfirmationResult,
    ExternalDestination, ExternalEditionHint, ExternalFieldCode, ExternalLinkKind,
    ExternalLocalTarget, ExternalNamespace, ExternalNetworkCategory, ExternalOfferedDetails,
    ExternalOfferedFields, ExternalPreview, ExternalProvider, ExternalReconfirmationReason,
    ExternalReference, ExternalResolution, ExternalSearchCandidate, ExternalSearchResult,
    ExternalSource, FieldWarning, GetDashboardRequest, IdentityAction, IdentityCandidate,
    IdentityDecision, IdentityReview, IpcError, LibraryAddOutcome, LibraryAddResult,
    LibraryCreationCover, LibraryMediaRequest, LibraryQuery, ListCatalogRequest,
    ListLibraryRequest, MangaFormat, Media, MediaDetails, MediaIdRequest, MediaInput, MediaType,
    OpenExternalLinkRequest, PartialDate, PrepareCoverRequest, PreparedCover, PreparedCoverRequest,
    PreviewExternalRequest, Profile, ProfileContext, ProfileState, ReadCoverRequest,
    RebindExternalPreviewRequest, ReleaseState, ReviewIdentityRequest, SearchExternalRequest,
    SelectProfileRequest, SourceMaterial, Tracking, TrackingChange, TrackingProgress,
    UpdateLibraryTrackingRequest, UpdateMediaRequest, UpdatePersonalCoverRequest,
    ValidateCatalogDraftRequest, WarningCode, typescript_contract,
};
#[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
pub use native::run;
#[cfg(feature = "connectivity-probe")]
pub use probe::run;
