#![forbid(unsafe_code)]

mod contracts;
#[cfg(feature = "native")]
mod native;

pub use contracts::{
    AdaptedFrom, AppVersion, CatalogPage, CatalogQuery, ConsumptionStatus, CoverEdit, CoverRef,
    CoverReplacement, CoverScope, CoverTarget, CreateLibraryMediaRequest, CreateMediaRequest,
    CreateProfileRequest, DeleteProfileRequest, Demographic, EpisodeFormat, IpcError,
    LibraryAddOutcome, LibraryAddResult, LibraryCreationCover, LibraryMediaRequest, LibraryQuery,
    ListCatalogRequest, ListLibraryRequest, Media, MediaDetails, MediaIdRequest, MediaInput,
    MediaType, PrepareCoverRequest, PreparedCover, PreparedCoverRequest, Profile, ProfileContext,
    ProfileState, ReadCoverRequest, ReleaseState, SelectProfileRequest, Tracking, TrackingChange,
    TrackingProgress, UpdateLibraryTrackingRequest, UpdateMediaRequest, UpdatePersonalCoverRequest,
    typescript_contract,
};
#[cfg(feature = "native")]
pub use native::run;
