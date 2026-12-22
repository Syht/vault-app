use std::io::{Read, Write};
use std::{
    fs::{self, File},
    io,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, UNIX_EPOCH},
};

use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FilePath;
use uuid::Uuid;
use vault_core::{
    csv_transfer::{self, CsvDecision, CsvPlan},
    portability::{
        ArchiveError, BackupDirectory, BackupKind, ConfirmationLevel, DatabaseSelection,
        DatasetError, PreparedArchive,
    },
    profiles::{Profiles, RestorePreview},
};

use crate::contracts::{
    DailyBackupPreferences, IpcError, LocalBackup, LocalBackupKind, PortableConfirmation,
    PortablePreview,
};

mod daily;

// Dropping an IPC receiver must not unlock an already admitted worker job.
// The runtime task owns both the operation and its entire continuation.
async fn admitted<T: Send + 'static>(
    operation: Operation,
    task: impl Future<Output = Result<T, IpcError>> + Send + 'static,
) -> Result<T, IpcError> {
    tauri::async_runtime::spawn(async move {
        let _operation = operation;
        task.await
    })
    .await
    .map_err(|_| IpcError::Internal)?
}

const PREVIEW_AGE: Duration = Duration::from_secs(30 * 60);
const STRONG_CONFIRMATION: &str = "VAULT";

pub(super) struct PortabilityState {
    installation: PathBuf,
    pending: Mutex<Option<PendingImport>>,
    pending_csv: Mutex<Option<PendingCsv>>,
    busy: Arc<AtomicBool>,
    daily: daily::Runtime,
}

struct PendingCsv {
    token: Uuid,
    created: Instant,
    plan: Arc<CsvPlan>,
}

struct PendingImport {
    token: Uuid,
    created: Instant,
    archive: Arc<PreparedArchive>,
    preview: Option<RestorePreview>,
}

impl PortabilityState {
    pub(super) fn new(installation: PathBuf) -> Self {
        let first_install = fs::read_dir(&installation).is_ok_and(|mut entries| {
            entries.all(|item| item.is_ok_and(|entry| entry.file_name() == ".vault-instance.lock"))
        });
        let state = Self {
            installation,
            pending: Mutex::new(None),
            pending_csv: Mutex::new(None),
            busy: Arc::new(AtomicBool::new(false)),
            daily: daily::Runtime::default(),
        };
        if first_install {
            state.persist(daily::DEFAULT, true);
        }
        if state
            .backups()
            .and_then(|backups| {
                backups
                    .clean_interrupted_work()
                    .map_err(|_| IpcError::Unavailable)
            })
            .is_err()
        {
            eprintln!("Vault could not clean interrupted backup work.");
        }
        state
    }

    fn backups(&self) -> Result<BackupDirectory, IpcError> {
        BackupDirectory::open(self.installation.join("backups")).map_err(|_| IpcError::Unavailable)
    }

    fn begin(&self) -> Result<Operation, IpcError> {
        self.busy
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .map_err(|_| IpcError::Busy)?;
        Ok(Operation(self.busy.clone()))
    }

    fn claim_csv(&self, token: Uuid) -> Result<(Operation, Arc<CsvPlan>), IpcError> {
        // Serialize the validity check, non-blocking admission and consumption. A competing
        // confirmation must never see a reusable preview once another caller has claimed it.
        let mut pending = self.pending_csv.lock().map_err(|_| IpcError::Internal)?;
        if pending
            .as_ref()
            .is_none_or(|value| value.token != token || value.created.elapsed() >= PREVIEW_AGE)
        {
            return Err(IpcError::ReviewExpired);
        }
        let operation = self.begin().map_err(|error| match error {
            IpcError::Busy => IpcError::CsvPreviewBusy,
            other => other,
        })?;
        let plan = pending.take().ok_or(IpcError::ReviewExpired)?.plan;
        Ok((operation, plan))
    }
}

struct Operation(Arc<AtomicBool>);

impl Drop for Operation {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

impl From<LocalBackupKind> for BackupKind {
    fn from(value: LocalBackupKind) -> Self {
        match value {
            LocalBackupKind::Manual => Self::Manual,
            LocalBackupKind::Daily => Self::Daily,
            LocalBackupKind::Safety => Self::Safety,
        }
    }
}

impl From<BackupKind> for LocalBackupKind {
    fn from(value: BackupKind) -> Self {
        match value {
            BackupKind::Manual => Self::Manual,
            BackupKind::Daily => Self::Daily,
            BackupKind::Safety => Self::Safety,
        }
    }
}

impl From<ArchiveError> for IpcError {
    fn from(error: ArchiveError) -> Self {
        use vault_core::portability::FormatError;
        match error {
            ArchiveError::Format(FormatError::UnsupportedVersion(_)) => Self::Incompatible,
            ArchiveError::Format(FormatError::Io(_)) | ArchiveError::Io(_) => Self::Unavailable,
            ArchiveError::Dataset(e) if e.invalid_input() => Self::Corrupt,
            ArchiveError::Dataset(DatasetError::Sqlite(e)) => {
                vault_core::profiles::ProfileError::from(e).into()
            }
            ArchiveError::Dataset(_) => Self::Unavailable,
            ArchiveError::Database(error) => error.into(),
            ArchiveError::DestinationChanged => Self::StaleContext,
            ArchiveError::ConfirmationRequired => Self::ConfirmationRequired,
            ArchiveError::Metadata(_) | ArchiveError::Format(_) => Self::Corrupt,
        }
    }
}

impl From<ConfirmationLevel> for PortableConfirmation {
    fn from(value: ConfirmationLevel) -> Self {
        match value {
            ConfirmationLevel::EmptyInstallation => Self::EmptyInstallation,
            ConfirmationLevel::MatchingProfiles => Self::MatchingProfiles,
            ConfirmationLevel::OverlappingProfiles => Self::OverlappingProfiles,
            ConfirmationLevel::DisjointProfiles => Self::DisjointProfiles,
        }
    }
}

async fn select_archive(window: &WebviewWindow, save: bool) -> Result<Option<FilePath>, IpcError> {
    select_document(
        window,
        save.then_some("backup.vault"),
        "Vault files",
        "vault",
    )
    .await
}

async fn select_document(
    window: &WebviewWindow,
    save_name: Option<&str>,
    filter: &str,
    extension: &str,
) -> Result<Option<FilePath>, IpcError> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let picker = window
        .app_handle()
        .dialog()
        .file()
        .set_title("Vault")
        .add_filter(filter, &[extension]);
    #[cfg(desktop)]
    let picker = picker.set_parent(window);
    let response = move |selection| {
        let _ = sender.try_send(selection);
    };
    if let Some(name) = save_name {
        picker.set_file_name(name).save_file(response);
    } else {
        picker.pick_file(response);
    }
    receiver.recv().await.ok_or(IpcError::Unavailable)
}

#[tauri::command]
pub(super) async fn export_catalog_csv(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: Option<serde_json::Value>,
) -> Result<crate::contracts::CsvExportResult, IpcError> {
    let request: crate::contracts::ListCatalogRequest =
        super::parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let operation = state.begin()?;
    let state = state.inner().clone();
    let profiles = profiles.inner().clone();
    admitted(operation, async move {
        let snapshot = profiles
            .capture_csv_catalog(super::convert(request.query)?)
            .await
            .map_err(super::map_catalog_error)?;
        let count = u32::try_from(snapshot.works.len()).map_err(|_| IpcError::Internal)?;
        let saga_name_collision = snapshot.saga_name_collision;
        let export = tauri::async_runtime::spawn_blocking(move || {
            vault_core::csv_transfer::encode(&snapshot.works)
        })
        .await
        .map_err(|_| IpcError::Internal)?
        .map_err(|error| match error {
            vault_core::csv_transfer::CsvError::Limit => IpcError::InvalidField {
                field: "csv_limit".into(),
            },
            _ => IpcError::Internal,
        })?;
        let spreadsheet_warning = export.spreadsheet_warning;
        if !save_csv(&window, &state, "catalog.csv", export.bytes).await? {
            return Ok(crate::contracts::CsvExportResult {
                saved: false,
                count: 0,
                spreadsheet_warning: false,
                saga_name_collision: false,
            });
        }
        Ok(crate::contracts::CsvExportResult {
            saved: true,
            count,
            spreadsheet_warning,
            saga_name_collision,
        })
    })
    .await
}

async fn save_csv(
    window: &WebviewWindow,
    state: &PortabilityState,
    name: &str,
    bytes: Vec<u8>,
) -> Result<bool, IpcError> {
    let Some(selection) = select_document(window, Some(name), "CSV", "csv").await? else {
        return Ok(false);
    };
    let output = ExportFile(
        state
            .backups()?
            .path()
            .join(format!(".csv-{}.tmp", Uuid::new_v4())),
    );
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut file = File::create_new(&output.0).map_err(|_| IpcError::Unavailable)?;
        file.write_all(&bytes).map_err(|_| IpcError::Unavailable)?;
        drop(file);
        publish_export(&app, &output.0, selection)
    })
    .await
    .map_err(|_| IpcError::Internal)??;
    Ok(true)
}

#[tauri::command]
pub(super) async fn save_csv_template(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    template: String,
) -> Result<bool, IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    admitted(operation, async move {
        let (name, bytes): (&str, &[u8]) = match template.as_str() {
            "book" => (
                "book.csv",
                include_bytes!("../../../../frontend/public/csv-templates/book.csv"),
            ),
            "film" => (
                "film.csv",
                include_bytes!("../../../../frontend/public/csv-templates/film.csv"),
            ),
            "series" => (
                "series.csv",
                include_bytes!("../../../../frontend/public/csv-templates/series.csv"),
            ),
            "anime" => (
                "anime.csv",
                include_bytes!("../../../../frontend/public/csv-templates/anime.csv"),
            ),
            "manga" => (
                "manga.csv",
                include_bytes!("../../../../frontend/public/csv-templates/manga.csv"),
            ),
            "comics" => (
                "comics.csv",
                include_bytes!("../../../../frontend/public/csv-templates/comics.csv"),
            ),
            "mixed" => (
                "mixed.csv",
                include_bytes!("../../../../frontend/public/csv-templates/mixed.csv"),
            ),
            _ => return Err(IpcError::InvalidRequest),
        };
        save_csv(&window, &state, name, bytes.to_vec()).await
    })
    .await
}

fn read_csv_path(path: &Path) -> Result<Vec<csv_transfer::ParsedRow>, IpcError> {
    let file = File::open(path).map_err(|_| IpcError::Unavailable)?;
    let mut bytes = Vec::new();
    file.take(csv_transfer::MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| IpcError::Unavailable)?;
    parse_csv(&bytes)
}

fn parse_csv(bytes: &[u8]) -> Result<Vec<csv_transfer::ParsedRow>, IpcError> {
    csv_transfer::parse(bytes, None).map_err(|error| IpcError::InvalidField {
        field: match error {
            csv_transfer::CsvError::Limit => "csv_limit",
            csv_transfer::CsvError::Encoding => "csv_encoding",
            csv_transfer::CsvError::Separator | csv_transfer::CsvError::Header(_) => "csv_header",
            csv_transfer::CsvError::Record(_) => "csv_record",
        }
        .into(),
    })
}

#[cfg(not(target_os = "android"))]
fn read_csv_document(
    _app: &tauri::AppHandle,
    selection: FilePath,
) -> Result<(Vec<csv_transfer::ParsedRow>, Option<String>), IpcError> {
    let path = selection
        .into_path()
        .map_err(|_| IpcError::InvalidRequest)?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned());
    Ok((read_csv_path(&path)?, name))
}

#[cfg(target_os = "android")]
fn read_csv_document(
    app: &tauri::AppHandle,
    selection: FilePath,
) -> Result<(Vec<csv_transfer::ParsedRow>, Option<String>), IpcError> {
    let (path, name) =
        super::covers::stage_vault_document(app, selection, csv_transfer::MAX_BYTES as u64 + 1)?;
    let path = ExportFile(path);
    Ok((read_csv_path(&path.0)?, name))
}

#[tauri::command]
pub(super) async fn prepare_catalog_csv(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
) -> Result<Option<crate::contracts::CsvImportPreview>, IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    let profiles = profiles.inner().clone();
    admitted(operation, async move {
        let Some(selection) = select_document(&window, None, "CSV", "csv").await? else {
            return Ok(None);
        };
        let app = window.app_handle().clone();
        let (rows, source_name) =
            tauri::async_runtime::spawn_blocking(move || read_csv_document(&app, selection))
                .await
                .map_err(|_| IpcError::Internal)??;
        store_csv_preview(&state, &profiles, rows, source_name)
            .await
            .map(Some)
    })
    .await
}

#[tauri::command]
pub(super) async fn prepare_dropped_catalog_csv(
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    request: tauri::ipc::Request<'_>,
) -> Result<crate::contracts::CsvImportPreview, IpcError> {
    if !cfg!(target_os = "windows") {
        return Err(IpcError::InvalidRequest);
    }
    let operation = state.begin()?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(IpcError::InvalidRequest);
    };
    if bytes.len() > csv_transfer::MAX_BYTES {
        return Err(IpcError::InvalidField {
            field: "csv_limit".into(),
        });
    }
    let name = request
        .headers()
        .get("x-vault-csv-name")
        .and_then(|value| serde_json::from_slice::<String>(value.as_bytes()).ok())
        .filter(|value| value.len() <= 1024 && !value.contains(['/', '\\', '\0']))
        .filter(|value| value.to_ascii_lowercase().ends_with(".csv"))
        .ok_or(IpcError::InvalidRequest)?;
    let bytes = bytes.clone();
    let state = state.inner().clone();
    let profiles = profiles.inner().clone();
    admitted(operation, async move {
        let rows = tauri::async_runtime::spawn_blocking(move || parse_csv(&bytes))
            .await
            .map_err(|_| IpcError::Internal)??;
        store_csv_preview(&state, &profiles, rows, Some(name)).await
    })
    .await
}

async fn store_csv_preview(
    state: &PortabilityState,
    profiles: &Profiles,
    rows: Vec<csv_transfer::ParsedRow>,
    source_name: Option<String>,
) -> Result<crate::contracts::CsvImportPreview, IpcError> {
    let (plan, rows) = profiles
        .review_csv(rows)
        .await
        .map_err(super::map_catalog_error)?;
    let token = Uuid::new_v4();
    let response = crate::contracts::CsvImportPreview {
        token: token.to_string(),
        source_name,
        rows: super::convert(rows)?,
    };
    *state.pending_csv.lock().map_err(|_| IpcError::Internal)? = Some(PendingCsv {
        token,
        created: Instant::now(),
        plan: Arc::new(plan),
    });
    Ok(response)
}

#[tauri::command]
pub(super) async fn apply_catalog_csv(
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    token: Uuid,
    decisions: Vec<crate::contracts::CsvDecision>,
) -> Result<u32, IpcError> {
    if decisions.is_empty() || decisions.len() > csv_transfer::MAX_WORKS {
        return Err(IpcError::InvalidRequest);
    }
    let decisions: Vec<CsvDecision> = super::convert(decisions)?;
    let (operation, plan) = state.claim_csv(token)?;
    let profiles = profiles.inner().clone();
    admitted(operation, async move {
        profiles
            .confirm_csv(plan, decisions)
            .await
            .map_err(super::map_catalog_error)
    })
    .await
}

#[cfg(not(target_os = "android"))]
fn read_archive(
    _app: &tauri::AppHandle,
    selection: FilePath,
    backups: &BackupDirectory,
) -> Result<(PreparedArchive, Option<String>), IpcError> {
    let path = selection
        .into_path()
        .map_err(|_| IpcError::InvalidRequest)?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned());
    Ok((backups.prepare_selected(&path)?, name))
}

#[cfg(target_os = "android")]
fn read_archive(
    app: &tauri::AppHandle,
    selection: FilePath,
    backups: &BackupDirectory,
) -> Result<(PreparedArchive, Option<String>), IpcError> {
    let (path, name) = super::covers::stage_vault_document(
        app,
        selection,
        vault_core::portability::MAX_ARCHIVE_BYTES,
    )?;
    let result = File::open(&path)
        .map_err(|_| IpcError::Unavailable)
        .and_then(|file| PreparedArchive::prepare(file, backups.path()).map_err(Into::into));
    let _ = std::fs::remove_file(path);
    result.map(|archive| (archive, name))
}

#[tauri::command]
pub(super) async fn prepare_portable_import(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
) -> Result<Option<PortablePreview>, IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    admitted(operation, async move {
        let Some(selection) = select_archive(&window, false).await? else {
            return Ok(None);
        };
        let backups = state.backups()?;
        let app = window.app_handle().clone();
        let (archive, source_name) =
            tauri::async_runtime::spawn_blocking(move || read_archive(&app, selection, &backups))
                .await
                .map_err(|_| IpcError::Internal)??;
        Ok(Some(
            remember_preview(&window, &state, Arc::new(archive), source_name).await?,
        ))
    })
    .await
}

async fn remember_preview(
    window: &WebviewWindow,
    state: &PortabilityState,
    archive: Arc<PreparedArchive>,
    source_name: Option<String>,
) -> Result<PortablePreview, IpcError> {
    let preview = if let Some(profiles) = window.try_state::<Arc<Profiles>>() {
        Some(profiles.preview_restore(Arc::clone(&archive)).await?)
    } else if window.label() == "startup-error" {
        None
    } else {
        return Err(IpcError::Unavailable);
    };
    let token = Uuid::new_v4();
    let dataset = archive.dataset();
    let response = PortablePreview {
        token: token.to_string(),
        source_name,
        exported_at: dataset.exported_at().into(),
        profiles: dataset.profile_names().map(str::to_owned).collect(),
        works: dataset
            .work_count()
            .try_into()
            .map_err(|_| IpcError::Corrupt)?,
        library_entries: dataset
            .library_count()
            .try_into()
            .map_err(|_| IpcError::Corrupt)?,
        covers: dataset
            .cover_count()
            .try_into()
            .map_err(|_| IpcError::Corrupt)?,
        confirmation: preview
            .map(|value| value.confirmation.into())
            .unwrap_or(PortableConfirmation::Recovery),
    };
    *state.pending.lock().map_err(|_| IpcError::Internal)? = Some(PendingImport {
        token,
        created: Instant::now(),
        archive,
        preview,
    });
    Ok(response)
}

#[tauri::command]
pub(super) async fn apply_portable_import(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    token: String,
    confirmation: String,
    exported_at: String,
) -> Result<(), IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    admitted(operation, async move {
        let token = Uuid::parse_str(&token).map_err(|_| IpcError::InvalidRequest)?;
        let pending = {
            let mut pending = state.pending.lock().map_err(|_| IpcError::Internal)?;
            let import = pending
                .as_ref()
                .filter(|item| item.token == token && item.created.elapsed() < PREVIEW_AGE)
                .ok_or(IpcError::StaleContext)?;
            let strong = import.preview.is_none_or(|preview| {
                matches!(
                    preview.confirmation,
                    ConfirmationLevel::OverlappingProfiles | ConfirmationLevel::DisjointProfiles
                )
            });
            if (strong && confirmation != STRONG_CONFIRMATION)
                || (!strong && confirmation != "confirm")
            {
                return Err(IpcError::ConfirmationRequired);
            }
            pending.take().ok_or(IpcError::StaleContext)?
        };
        if let Some(preview) = pending.preview {
            let profiles = window
                .try_state::<Arc<Profiles>>()
                .ok_or(IpcError::Unavailable)?;
            let result = profiles
                .restore_portable(
                    pending.archive,
                    preview,
                    preview.confirmation,
                    state.backups()?.path().into(),
                    exported_at,
                )
                .await?;
            if let Some(covers) = window.try_state::<super::CoverState>() {
                let result: crate::contracts::ProfileState = result.into();
                covers.reset_after_restore(&result.active);
            }
        } else if window.label() == "startup-error" && window.try_state::<Arc<Profiles>>().is_none()
        {
            let destination = DatabaseSelection::new(state.installation.clone());
            tauri::async_runtime::spawn_blocking(move || destination.recover(&pending.archive))
                .await
                .map_err(|_| IpcError::Internal)??;
        } else {
            return Err(IpcError::Unavailable);
        }
        state.daily.invalidate();
        Ok(())
    })
    .await
}

#[tauri::command]
pub(super) fn list_local_backups(
    state: tauri::State<'_, Arc<PortabilityState>>,
) -> Result<Vec<LocalBackup>, IpcError> {
    state
        .backups()?
        .list()
        .map_err(|_| IpcError::Unavailable)
        .map(local_files)
}

fn local_files(files: Vec<vault_core::portability::BackupFile>) -> Vec<LocalBackup> {
    files
        .into_iter()
        .map(|file| LocalBackup {
            id: file.id.to_string(),
            kind: file.kind.into(),
            bytes: file.bytes,
            modified_ms: file
                .modified
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
                .try_into()
                .unwrap_or(u64::MAX),
        })
        .collect()
}

#[tauri::command]
pub(super) async fn prepare_local_restore(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    kind: LocalBackupKind,
    id: String,
) -> Result<PortablePreview, IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    admitted(operation, async move {
        let id = Uuid::parse_str(&id).map_err(|_| IpcError::InvalidRequest)?;
        let backups = state.backups()?;
        let archive = tauri::async_runtime::spawn_blocking(move || {
            backups
                .prepare_local(kind.into(), id)
                .map_err(IpcError::from)
        })
        .await
        .map_err(|_| IpcError::Internal)??;
        remember_preview(&window, &state, Arc::new(archive), None).await
    })
    .await
}

#[tauri::command]
pub(super) async fn create_local_backup(
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    exported_at: String,
) -> Result<(), IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    let profiles = profiles.inner().clone();
    admitted(operation, async move {
        let backups = state.backups()?;
        let snapshot = profiles
            .capture_portable(backups.path().into(), exported_at)
            .await?;
        tauri::async_runtime::spawn_blocking(move || {
            snapshot.publish_verified(backups.path(), BackupKind::Manual)
        })
        .await
        .map_err(|_| IpcError::Internal)??;
        Ok(())
    })
    .await
}

#[tauri::command]
pub(super) fn delete_local_backup(
    state: tauri::State<'_, Arc<PortabilityState>>,
    kind: LocalBackupKind,
    id: String,
    confirmed: bool,
) -> Result<(), IpcError> {
    let _operation = state.begin()?;
    if !confirmed {
        return Err(IpcError::ConfirmationRequired);
    }
    let id = Uuid::parse_str(&id).map_err(|_| IpcError::InvalidRequest)?;
    state
        .backups()?
        .delete(kind.into(), id)
        .map_err(|_| IpcError::Unavailable)
}

#[tauri::command]
pub(super) fn get_daily_backup_preferences(
    state: tauri::State<'_, Arc<PortabilityState>>,
) -> Result<DailyBackupPreferences, IpcError> {
    state.daily_preferences()
}

#[tauri::command]
pub(super) async fn daily_backup_status(
    state: tauri::State<'_, Arc<PortabilityState>>,
) -> Result<crate::contracts::DailyReport, IpcError> {
    state
        .inner()
        .clone()
        .daily_action(daily::Action::Read)
        .await
}

#[tauri::command]
pub(super) async fn save_daily_backup_preferences(
    state: tauri::State<'_, Arc<PortabilityState>>,
    preferences: DailyBackupPreferences,
    confirm_limit: Option<bool>,
    local_day: Option<String>,
) -> Result<crate::contracts::DailyReport, IpcError> {
    state
        .inner()
        .clone()
        .daily_action(daily::Action::Save(
            preferences,
            confirm_limit.unwrap_or(false),
            local_day,
        ))
        .await
}

#[tauri::command]
pub(super) async fn check_daily_backup(
    state: tauri::State<'_, Arc<PortabilityState>>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    local_day: String,
    exported_at: String,
) -> Result<crate::contracts::DailyReport, IpcError> {
    state
        .inner()
        .clone()
        .daily_action(daily::Action::Check {
            profiles: profiles.inner().clone(),
            local_day,
            exported_at,
        })
        .await
}

#[tauri::command]
pub(super) async fn export_portable(
    window: WebviewWindow,
    state: tauri::State<'_, Arc<PortabilityState>>,
    source: Option<ExportBackup>,
    exported_at: String,
) -> Result<bool, IpcError> {
    let operation = state.begin()?;
    let state = state.inner().clone();
    admitted(operation, async move {
        let backups = state.backups()?;
        let temporary = backups
            .path()
            .join(format!(".export-{}.tmp", Uuid::new_v4()));
        let output = ExportFile(temporary);
        let path = output.0.clone();
        if let Some(source) = source {
            let id = Uuid::parse_str(&source.id).map_err(|_| IpcError::InvalidRequest)?;
            tauri::async_runtime::spawn_blocking(move || -> Result<(), IpcError> {
                let archive = backups.prepare_local(source.kind.into(), id)?;
                let mut file = File::create_new(&path).map_err(|_| IpcError::Unavailable)?;
                archive.write_current(&mut file, backups.path())?;
                file.sync_all().map_err(|_| IpcError::Unavailable)?;
                drop(file);
                PreparedArchive::prepare(
                    File::open(&path).map_err(|_| IpcError::Unavailable)?,
                    backups.path(),
                )?;
                Ok(())
            })
            .await
            .map_err(|_| IpcError::Internal)??;
        } else {
            let profiles = window
                .try_state::<Arc<Profiles>>()
                .ok_or(IpcError::Unavailable)?;
            let snapshot = profiles
                .capture_portable(backups.path().into(), exported_at)
                .await?;
            tauri::async_runtime::spawn_blocking(move || -> Result<(), IpcError> {
                let mut file = File::create_new(&path).map_err(|_| IpcError::Unavailable)?;
                snapshot.write(&mut file)?;
                file.sync_all().map_err(|_| IpcError::Unavailable)?;
                drop(file);
                PreparedArchive::prepare(
                    File::open(&path).map_err(|_| IpcError::Unavailable)?,
                    backups.path(),
                )?;
                Ok(())
            })
            .await
            .map_err(|_| IpcError::Internal)??;
        }
        let Some(selection) = select_archive(&window, true).await? else {
            return Ok(false);
        };
        let app = window.app_handle().clone();
        tauri::async_runtime::spawn_blocking(move || publish_export(&app, &output.0, selection))
            .await
            .map_err(|_| IpcError::Internal)??;
        Ok(true)
    })
    .await
}

#[derive(serde::Deserialize)]
pub(super) struct ExportBackup {
    id: String,
    kind: LocalBackupKind,
}

struct ExportFile(PathBuf);

impl Drop for ExportFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[cfg(not(target_os = "android"))]
fn publish_export(
    _app: &tauri::AppHandle,
    file: &Path,
    selection: FilePath,
) -> Result<(), IpcError> {
    let path = selection
        .into_path()
        .map_err(|_| IpcError::InvalidRequest)?;
    let temporary =
        ExportFile(path.with_file_name(format!(".vault-export-{}.tmp", Uuid::new_v4())));
    let mut output = File::create_new(&temporary.0).map_err(|_| IpcError::Unavailable)?;
    io::copy(
        &mut File::open(file).map_err(|_| IpcError::Unavailable)?,
        &mut output,
    )
    .map_err(|_| IpcError::Unavailable)?;
    output
        .flush()
        .and_then(|_| output.sync_all())
        .map_err(|_| IpcError::Unavailable)?;
    drop(output);
    fs::rename(&temporary.0, path).map_err(|_| IpcError::Unavailable)
}

#[cfg(target_os = "android")]
fn publish_export(
    app: &tauri::AppHandle,
    file: &Path,
    selection: FilePath,
) -> Result<(), IpcError> {
    super::covers::write_vault_document(app, selection, file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_refusal_requires_a_live_unclaimed_preview() {
        let directory = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir(&directory).unwrap();
        let state = PortabilityState::new(directory.clone());
        let profiles = Profiles::start(directory.join("vault.sqlite3")).unwrap();
        let prepare = || {
            let rows = csv_transfer::parse(b"media_type;title\r\nFILM;Test\r\n", None).unwrap();
            let preview =
                tauri::async_runtime::block_on(store_csv_preview(&state, &profiles, rows, None))
                    .unwrap_or_else(|_| panic!("CSV preview failed"));
            Uuid::parse_str(&preview.token).unwrap()
        };
        let replaced = prepare();
        let token = prepare();
        let backup = state
            .begin()
            .unwrap_or_else(|_| panic!("Expected admission"));
        assert!(matches!(
            state.claim_csv(replaced),
            Err(IpcError::ReviewExpired)
        ));
        for _ in 0..2 {
            assert!(matches!(
                state.claim_csv(token),
                Err(IpcError::CsvPreviewBusy)
            ));
        }
        drop(backup);
        let (operation, _) = state
            .claim_csv(token)
            .unwrap_or_else(|_| panic!("Expected retry"));
        // Simulate another confirmation arriving while the admitted write is still in flight.
        assert!(matches!(
            state.claim_csv(token),
            Err(IpcError::ReviewExpired)
        ));
        drop(operation);
        assert!(matches!(
            state.claim_csv(token),
            Err(IpcError::ReviewExpired)
        ));

        let expiring = prepare();
        let backup = state
            .begin()
            .unwrap_or_else(|_| panic!("Expected admission"));
        assert!(matches!(
            state.claim_csv(expiring),
            Err(IpcError::CsvPreviewBusy)
        ));
        state.pending_csv.lock().unwrap().as_mut().unwrap().created -= PREVIEW_AGE;
        assert!(matches!(
            state.claim_csv(expiring),
            Err(IpcError::ReviewExpired)
        ));
        drop(backup);
        assert!(matches!(
            state.claim_csv(expiring),
            Err(IpcError::ReviewExpired)
        ));
        profiles.shutdown().unwrap();
        fs::remove_dir_all(directory).unwrap();
    }
}
