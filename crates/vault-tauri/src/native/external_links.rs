use crate::contracts::{ExternalLinkKind, IpcError, OpenExternalLinkRequest, ProjectLink};
use vault_core::discovery::{ExternalProvider, ExternalReference};

use super::{convert, parse_request};

fn destination(request: OpenExternalLinkRequest) -> Result<String, IpcError> {
    let reference: ExternalReference = convert(request.reference)?;
    let source = reference.public_url().ok_or(IpcError::InvalidRequest)?;
    match (request.kind, reference.provider) {
        (ExternalLinkKind::Source, _) => Ok(source),
        (ExternalLinkKind::License, ExternalProvider::Tvmaze | ExternalProvider::Metron) => {
            Ok("https://creativecommons.org/licenses/by-sa/4.0/".to_owned())
        }
        (ExternalLinkKind::License, ExternalProvider::Wikidata) => {
            Ok("https://creativecommons.org/publicdomain/zero/1.0/".into())
        }
        (ExternalLinkKind::License, ExternalProvider::OpenLibrary) => {
            Ok("https://openlibrary.org/developers/licensing".to_owned())
        }
        (ExternalLinkKind::License, ExternalProvider::Bnf) => {
            Ok("https://www.etalab.gouv.fr/licence-ouverte-open-licence/".to_owned())
        }
        (ExternalLinkKind::License, ExternalProvider::MangaUpdates) => {
            Ok("https://mangaupdates.apidocumentation.com/".to_owned())
        }
        (ExternalLinkKind::License, ExternalProvider::MyAnimeList) => {
            Ok("https://myanimelist.net/static/apiagreement.html".to_owned())
        }
        (ExternalLinkKind::License, ExternalProvider::Tmdb) => {
            Ok("https://www.themoviedb.org/api-terms-of-use".to_owned())
        }
    }
}

#[tauri::command]
pub(super) async fn open_external_link(
    app: tauri::AppHandle,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let url = destination(parse_request(request.ok_or(IpcError::InvalidRequest)?)?)?;
    open_destination(app, url).await
}

#[tauri::command]
pub(super) async fn open_project_link(
    app: tauri::AppHandle,
    link: ProjectLink,
) -> Result<(), IpcError> {
    let url = match link {
        ProjectLink::Repository => "https://github.com/Syht/vault-app",
        ProjectLink::Issues => "https://github.com/Syht/vault-app/issues/new/choose",
    };
    open_destination(app, url.into()).await
}

async fn open_destination(app: tauri::AppHandle, url: String) -> Result<(), IpcError> {
    tauri::async_runtime::spawn_blocking(move || open(&app, &url))
        .await
        .map_err(|_| IpcError::ExternalLinkUnavailable)?
}

#[cfg(target_os = "windows")]
fn open(_: &tauri::AppHandle, url: &str) -> Result<(), IpcError> {
    use std::{os::windows::process::CommandExt, process::Command};

    // Keep the command fixed and supply only the validated destination as data.
    let system = std::env::var_os("SystemRoot").ok_or(IpcError::ExternalLinkUnavailable)?;
    let powershell =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let status = Command::new(powershell)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Start-Process -FilePath $env:VAULT_PUBLIC_SOURCE_URL -ErrorAction Stop",
        ])
        .env("VAULT_PUBLIC_SOURCE_URL", url)
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|_| IpcError::ExternalLinkUnavailable)?;
    status
        .success()
        .then_some(())
        .ok_or(IpcError::ExternalLinkUnavailable)
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn open(_: &tauri::AppHandle, url: &str) -> Result<(), IpcError> {
    let program = if cfg!(target_os = "macos") {
        "/usr/bin/open"
    } else {
        "xdg-open"
    };
    let mut child = std::process::Command::new(program)
        .arg(url)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| IpcError::ExternalLinkUnavailable)?;
    // Some desktop handlers keep xdg-open alive until the browser exits.
    for _ in 0..5 {
        if let Some(status) = child
            .try_wait()
            .map_err(|_| IpcError::ExternalLinkUnavailable)?
        {
            return status
                .success()
                .then_some(())
                .ok_or(IpcError::ExternalLinkUnavailable);
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(target_os = "android")]
struct AndroidExternalLinks(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
pub(super) fn android_external_links() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;

    tauri::plugin::Builder::new("external-links")
        .setup(|app, api| {
            let handle = api.register_android_plugin("com.syht.vault", "ExternalLinksPlugin")?;
            app.manage(AndroidExternalLinks(handle));
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
fn open(app: &tauri::AppHandle, url: &str) -> Result<(), IpcError> {
    use tauri::Manager;

    app.state::<AndroidExternalLinks>()
        .0
        .run_mobile_plugin("openLink", serde_json::json!({ "url": url }))
        .map_err(|_| IpcError::ExternalLinkUnavailable)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn link_command_builds_only_provider_sources_and_licenses() {
        let link = |provider, namespace, external_id, kind| {
            destination(parse_request(json!({
                "reference": { "provider": provider, "namespace": namespace, "external_id": external_id },
                "kind": kind
            }))?)
        };
        assert_eq!(
            link("tvmaze", "show", "169", "license").unwrap_or_default(),
            "https://creativecommons.org/licenses/by-sa/4.0/"
        );
        assert_eq!(
            link("open_library", "edition", "OL31900393M", "source").unwrap_or_default(),
            "https://openlibrary.org/books/OL31900393M"
        );
        assert!(link("tvmaze", "work", "169", "source").is_err());
        assert!(link("tvmaze", "show", "169/../../", "source").is_err());
        assert!(link("open_library", "work", "https://example.org/", "license").is_err());
        assert_eq!(
            link("wikidata", "item", "Q475693", "source").unwrap_or_default(),
            "https://www.wikidata.org/wiki/Q475693"
        );
        assert_eq!(
            link("wikidata", "item", "Q475693", "license").unwrap_or_default(),
            "https://creativecommons.org/publicdomain/zero/1.0/"
        );
        assert!(link("wikidata", "item", "Q475693/../Q1", "license").is_err());
    }
}
