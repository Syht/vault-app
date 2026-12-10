#![forbid(unsafe_code)]

mod contracts;
#[cfg(feature = "native")]
mod native;

pub use contracts::{
    AppVersion, CreateProfileRequest, DeleteProfileRequest, IpcError, Profile, ProfileContext,
    ProfileState, SelectProfileRequest, typescript_contract,
};
#[cfg(feature = "native")]
pub use native::run;
