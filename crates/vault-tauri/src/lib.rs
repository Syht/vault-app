#![forbid(unsafe_code)]

mod contracts;
#[cfg(feature = "native")]
mod native;

pub use contracts::{
    AdaptedFrom, AppVersion, CatalogPage, CatalogQuery, ConsumptionStatus,
    CreateLibraryMediaRequest, CreateMediaRequest, CreateProfileRequest, DeleteProfileRequest,
    Demographic, EpisodeFormat, IpcError, LibraryAddOutcome, LibraryAddResult, LibraryMediaRequest,
    LibraryQuery, ListCatalogRequest, ListLibraryRequest, Media, MediaDetails, MediaIdRequest,
    MediaInput, MediaType, Profile, ProfileContext, ProfileState, ReleaseState,
    SelectProfileRequest, Tracking, TrackingChange, TrackingProgress, UpdateLibraryTrackingRequest,
    UpdateMediaRequest, typescript_contract,
};
#[cfg(feature = "native")]
pub use native::run;
