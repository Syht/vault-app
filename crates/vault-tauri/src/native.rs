mod storage;

use std::io::Write;

use tauri::{Manager, WebviewWindowBuilder};

use crate::contracts::{AppVersion, IpcError};
use storage::{StartupStorage, StorageError};

#[tauri::command]
fn get_app_version(app: tauri::AppHandle) -> Result<AppVersion, IpcError> {
    if app.try_state::<StartupStorage>().is_none() {
        return Err(IpcError::Internal);
    }
    Ok(AppVersion {
        version: vault_core::app_version().to_owned(),
    })
}

fn initialize(app: &mut tauri::App) -> Result<(), StartupError> {
    let path = app
        .path()
        .app_local_data_dir()
        .map_err(|_| StorageError::Unavailable)?;
    let storage = tauri::async_runtime::block_on(tauri::async_runtime::spawn_blocking(move || {
        StartupStorage::prepare(&path)
    }))
    .map_err(|_| StartupError::Runtime)??;
    app.manage(storage);

    let main = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .ok_or(StartupError::Runtime)?;
    WebviewWindowBuilder::from_config(app, main)
        .and_then(WebviewWindowBuilder::build)
        .map_err(|_| StartupError::Runtime)?;
    Ok(())
}

enum StartupError {
    Storage(StorageError),
    Runtime,
}

#[cfg(desktop)]
struct StartupExitCode(i32);

impl From<StorageError> for StartupError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl StartupError {
    fn details(self) -> (&'static str, &'static str, i32) {
        match self {
            #[cfg(desktop)]
            Self::Storage(StorageError::AlreadyRunning) => (
                "Vault is already running for this data directory.",
                "already-running",
                2,
            ),
            Self::Storage(StorageError::Unavailable) => (
                "Vault could not open its local data directory.",
                "storage-unavailable",
                1,
            ),
            Self::Runtime => (
                "Vault could not start its native runtime.",
                "runtime-error",
                1,
            ),
        }
    }
}

fn report_startup_error(app: &tauri::AppHandle, error: StartupError) {
    let (message, page, code) = error.details();
    let _ = writeln!(std::io::stderr(), "{message}");

    #[cfg(desktop)]
    {
        app.manage(StartupExitCode(code));
        if show_startup_error_window(app, message, page).is_ok() {
            return;
        }
    }

    #[cfg(not(desktop))]
    let _ = page;
    app.exit(code);
}

#[cfg(desktop)]
fn show_startup_error_window(
    app: &tauri::AppHandle,
    message: &str,
    page: &str,
) -> tauri::Result<()> {
    // WebView2 opens its profile before applying private mode.
    let profile = app
        .path()
        .cache_dir()?
        .join(format!("{}.startup-error", app.config().identifier));
    let url = tauri::WebviewUrl::App(format!("startup-error.html#{page}").into());
    WebviewWindowBuilder::new(app, "startup-error", url)
        .title(message)
        .inner_size(460.0, 170.0)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .data_directory(profile)
        .incognito(true)
        .center()
        .build()?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_app_version])
        .setup(|app| {
            if let Err(error) = initialize(app) {
                report_startup_error(app.handle(), error);
            }
            Ok(())
        })
        .build(tauri::generate_context!());

    let Ok(app) = result else {
        let (message, _, code) = StartupError::Runtime.details();
        let _ = writeln!(std::io::stderr(), "{message}");
        std::process::exit(code);
    };

    #[cfg(desktop)]
    {
        let handle = app.handle().clone();
        let runtime_code = app.run_return(|_, _| {});
        let exit_code = handle
            .try_state::<StartupExitCode>()
            .map_or(runtime_code, |status| status.0);
        std::process::exit(exit_code);
    }

    #[cfg(not(desktop))]
    app.run(|_, _| {});
}
