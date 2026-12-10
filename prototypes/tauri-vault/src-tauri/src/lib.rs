mod contract;
mod discovery;
mod library;

use contract::{CommandError, DiscoveryHit, Entry, Profile};
use discovery::Discovery;
use library::{Library, EXCHANGE_LIMIT};
use std::{
    io::{Read, Write},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::{FsExt, OpenOptions};

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, CommandError> + Send + 'static,
) -> Result<T, CommandError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| CommandError::new("worker", "The local operation could not finish."))?
}

fn with_library<T>(
    app: &AppHandle,
    operation: impl FnOnce(&mut Library) -> Result<T, CommandError>,
) -> Result<T, CommandError> {
    let state = app.state::<Mutex<Library>>();
    let mut library = state
        .lock()
        .map_err(|_| CommandError::new("storage", "Local storage is unavailable."))?;
    operation(&mut library)
}

#[tauri::command]
async fn list_profiles(app: AppHandle) -> Result<Vec<Profile>, CommandError> {
    blocking(move || with_library(&app, |library| library.profiles())).await
}

#[tauri::command]
async fn create_profile(app: AppHandle, name: String) -> Result<Profile, CommandError> {
    blocking(move || with_library(&app, |library| library.create_profile(name))).await
}

#[tauri::command]
async fn list_library(app: AppHandle, profile_id: String) -> Result<Vec<Entry>, CommandError> {
    blocking(move || with_library(&app, |library| library.entries(profile_id))).await
}

#[tauri::command]
async fn create_manga(
    app: AppHandle,
    profile_id: String,
    title: String,
    cover: Option<Vec<u8>>,
    fail_late: bool,
) -> Result<Entry, CommandError> {
    blocking(move || {
        with_library(&app, |library| {
            library.create_manga(profile_id, title, cover, fail_late)
        })
    })
    .await
}

#[tauri::command]
async fn update_progress(
    app: AppHandle,
    entry_id: String,
    progress: u32,
) -> Result<Entry, CommandError> {
    blocking(move || with_library(&app, |library| library.update_progress(entry_id, progress)))
        .await
}

#[tauri::command]
async fn read_cover(app: AppHandle, entry_id: String) -> Result<Option<Vec<u8>>, CommandError> {
    blocking(move || with_library(&app, |library| library.cover(entry_id))).await
}

#[tauri::command]
async fn discover_manga(
    discovery: State<'_, Discovery>,
    query: String,
) -> Result<Vec<DiscoveryHit>, CommandError> {
    discovery.search(query).await
}

#[tauri::command]
async fn export_library(app: AppHandle, profile_id: String) -> Result<bool, CommandError> {
    blocking(move || {
        let bytes = with_library(&app, |library| library.export(profile_id))?;
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name("vault-prototype.json")
            .add_filter("Vault prototype exchange", &["json"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let mut options = OpenOptions::new();
        options.write(true).truncate(true).create(true);
        let mut handle = app.fs().open(file, options).map_err(|_| file_error())?;
        handle
            .write_all(&bytes)
            .and_then(|_| handle.flush())
            .map_err(|_| file_error())?;
        Ok(true)
    })
    .await
}

#[tauri::command]
async fn import_library(app: AppHandle) -> Result<Option<Profile>, CommandError> {
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Vault prototype exchange", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let mut options = OpenOptions::new();
        options.read(true);
        let handle = app.fs().open(file, options).map_err(|_| file_error())?;
        let mut bytes = Vec::new();
        handle
            .take((EXCHANGE_LIMIT + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(|_| file_error())?;
        with_library(&app, |library| library.import(bytes)).map(Some)
    })
    .await
}

fn file_error() -> CommandError {
    CommandError::new(
        "fileOperation",
        "The selected file could not be read or written.",
    )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = app.path().app_data_dir()?;
            std::fs::create_dir_all(&path)?;
            let library = Library::open(&path.join("vault-prototype.sqlite")).map_err(|_| {
                std::io::Error::other("Could not initialize the prototype database.")
            })?;
            app.manage(Mutex::new(library));
            app.manage(Discovery::new()?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_profiles,
            create_profile,
            list_library,
            create_manga,
            update_progress,
            read_cover,
            discover_manga,
            export_library,
            import_library
        ])
        .run(tauri::generate_context!())
        .expect("Could not run the Vault prototype");
}
