#![forbid(unsafe_code)]

pub mod catalog;
pub mod covers;
pub mod csv_transfer;
pub mod discovery;
pub mod network;
pub mod portability;
pub mod profiles;

/// Returns the version of the Vault application.
pub fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}
