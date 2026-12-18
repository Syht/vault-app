use tauri::AppHandle;

use crate::contracts::IpcError;
use crate::contracts::{
    CredentialProvider, ProviderCredentialRequest, SaveProviderCredentialRequest,
};

use super::parse_request;

impl CredentialProvider {
    fn storage_key(self) -> &'static str {
        match self {
            Self::Tmdb => "tmdb",
            Self::MyAnimeList => "my_anime_list",
            Self::Metron => "metron",
        }
    }
}

enum Operation {
    Read,
    Save(String),
    Remove,
}

#[cfg(any(target_os = "windows", target_os = "linux"))]
fn access(
    app: &AppHandle,
    provider: CredentialProvider,
    operation: Operation,
) -> Result<Option<String>, IpcError> {
    use tauri::Manager;
    let path = app
        .path()
        .app_local_data_dir()
        .map_err(|_| IpcError::Unavailable)?;
    let target = format!("{}:{}", app.config().identifier, path.display());
    keyring_access(&target, provider, operation)
}

#[cfg(any(target_os = "windows", target_os = "linux"))]
fn keyring_access(
    target: &str,
    provider: CredentialProvider,
    operation: Operation,
) -> Result<Option<String>, IpcError> {
    let entry =
        keyring::Entry::new(target, provider.storage_key()).map_err(|_| IpcError::Unavailable)?;
    let result = match operation {
        Operation::Read => entry.get_password().map(Some),
        Operation::Save(secret) => entry.set_password(&secret).map(|()| None),
        Operation::Remove => entry.delete_credential().map(|()| None),
    };
    match result {
        Ok(value) => Ok(value),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err(IpcError::Unavailable),
    }
}

#[cfg(all(test, any(target_os = "windows", target_os = "linux")))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires a native credential store and writes a disposable test entry"]
    fn native_store_round_trip() {
        let target = format!("com.syht.vault.credential-test:{}", uuid::Uuid::new_v4());
        let provider = CredentialProvider::MyAnimeList;
        let read = || keyring_access(&target, provider, Operation::Read);
        assert!(matches!(read(), Ok(None)), "read before save");
        let sentinel = "vault-disposable-test-value";
        assert!(
            keyring_access(&target, provider, Operation::Save(sentinel.into())).is_ok(),
            "write disposable entry"
        );
        let contents = read();
        assert!(
            keyring_access(&target, provider, Operation::Remove).is_ok(),
            "remove disposable entry"
        );
        assert!(matches!(contents, Ok(Some(value)) if value == sentinel));
        assert!(matches!(read(), Ok(None)), "read after removal");
    }
}

#[cfg(target_os = "android")]
struct AndroidCredentials(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
pub(super) fn android_provider_credentials() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;

    tauri::plugin::Builder::new("provider-credentials")
        .setup(|app, api| {
            let handle =
                api.register_android_plugin("com.syht.vault", "ProviderCredentialsPlugin")?;
            app.manage(AndroidCredentials(handle));
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
fn access(
    app: &AppHandle,
    provider: CredentialProvider,
    operation: Operation,
) -> Result<Option<String>, IpcError> {
    use tauri::Manager;

    let (command, secret) = match operation {
        Operation::Read => ("readCredential", None),
        Operation::Save(secret) => ("saveCredential", Some(secret)),
        Operation::Remove => ("removeCredential", None),
    };
    #[derive(serde::Deserialize)]
    struct Response {
        secret: Option<String>,
    }
    app.state::<AndroidCredentials>()
        .0
        .run_mobile_plugin::<Response>(
            command,
            serde_json::json!({
                "provider": provider.storage_key(), "secret": secret,
            }),
        )
        .map(|response| response.secret)
        .map_err(|_| IpcError::Unavailable)
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "android")))]
fn access(_: &AppHandle, _: CredentialProvider, _: Operation) -> Result<Option<String>, IpcError> {
    Err(IpcError::Unavailable)
}

async fn access_async(
    app: AppHandle,
    provider: CredentialProvider,
    operation: Operation,
) -> Result<Option<String>, IpcError> {
    tauri::async_runtime::spawn_blocking(move || access(&app, provider, operation))
        .await
        .map_err(|_| IpcError::Unavailable)?
}

pub(super) async fn credential_for_provider(
    app: AppHandle,
    provider: crate::contracts::ExternalProvider,
) -> Result<Option<String>, IpcError> {
    let provider = match serde_json::to_value(provider)
        .map_err(|_| IpcError::Internal)?
        .as_str()
    {
        Some("tmdb") => CredentialProvider::Tmdb,
        Some("my_anime_list") => CredentialProvider::MyAnimeList,
        Some("metron") => CredentialProvider::Metron,
        _ => return Ok(None),
    };
    access_async(app, provider, Operation::Read).await
}

#[tauri::command]
pub(super) async fn provider_credential_configured(
    app: AppHandle,
    request: Option<serde_json::Value>,
) -> Result<bool, IpcError> {
    let request: ProviderCredentialRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    Ok(access_async(app, request.provider, Operation::Read)
        .await?
        .is_some())
}

#[tauri::command]
pub(super) async fn save_provider_credential(
    app: AppHandle,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let request: SaveProviderCredentialRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    if request.secret.is_empty()
        || request.secret.len() > 1024
        || !request.secret.bytes().all(|byte| byte.is_ascii_graphic())
    {
        return Err(IpcError::InvalidRequest);
    }
    access_async(app, request.provider, Operation::Save(request.secret)).await?;
    Ok(())
}

#[tauri::command]
pub(super) async fn remove_provider_credential(
    app: AppHandle,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let request: ProviderCredentialRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    access_async(app, request.provider, Operation::Remove).await?;
    Ok(())
}

#[tauri::command]
pub(super) async fn test_provider_credential(
    app: AppHandle,
    discovery: tauri::State<'_, vault_core::discovery::Discovery>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    use vault_core::discovery::CredentialCheck;

    let request: ProviderCredentialRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let secret = access_async(app, request.provider, Operation::Read)
        .await?
        .ok_or(IpcError::ExternalUnconfigured)?;
    let check = match request.provider {
        CredentialProvider::Tmdb => CredentialCheck::Tmdb,
        CredentialProvider::MyAnimeList => CredentialCheck::MyAnimeList,
        CredentialProvider::Metron => CredentialCheck::Metron,
    };
    check
        .test(&discovery, &secret)
        .await
        .map_err(|_| IpcError::Unavailable)
}
