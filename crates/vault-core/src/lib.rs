#![forbid(unsafe_code)]

/// Returns the version of the Vault application.
pub fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}
