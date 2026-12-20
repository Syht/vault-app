use std::{
    io::Read,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};

use tauri::ipc::Response;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FilePath;
#[cfg(not(target_os = "android"))]
use tauri_plugin_fs::{FsExt, OpenOptions};
use uuid::Uuid;
use vault_core::{
    covers::{self, CoverChange, CoverError, PreparedCover as CoreCover},
    profiles::Profiles,
};

use crate::contracts::{
    CoverEdit, CoverScope, CoverTarget, IpcError, Media, PrepareCoverRequest, PreparedCover,
    PreparedCoverRequest, ProfileContext, ReadCoverRequest, UpdatePersonalCoverRequest,
};

use super::{convert, map_catalog_error, parse_request};

const MAX_PREPARED_COVERS: usize = 8;
const PREPARATION_LIFETIME: Duration = Duration::from_secs(30 * 60);
const MAX_COVER_READS: usize = 4;

struct CachedCover {
    token: Uuid,
    target: CoverTarget,
    context: Option<ProfileContext>,
    prepared_at: Instant,
    external_preview: Option<String>,
    image: CoreCover,
    leased: bool,
}

#[derive(Default)]
pub(super) struct CoverState {
    cache: Mutex<CoverCache>,
    selecting: AtomicBool,
    preparing_external: AtomicBool,
    reading: AtomicUsize,
}

#[derive(Default)]
struct CoverCache {
    generation: u64,
    entries: Vec<CachedCover>,
}

impl CoverCache {
    fn retain_context(&mut self, context: &Option<ProfileContext>) -> bool {
        let generation = context
            .as_ref()
            .and_then(|context| context.generation.parse().ok())
            .unwrap_or(0);
        if generation < self.generation {
            return false;
        }
        self.generation = generation;
        self.entries.retain(|entry| {
            &entry.context == context && entry.prepared_at.elapsed() < PREPARATION_LIFETIME
        });
        true
    }
}

struct Selection<'a>(&'a AtomicBool);

impl<'a> Selection<'a> {
    fn start(flag: &'a AtomicBool) -> Result<Self, IpcError> {
        flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Relaxed)
            .map(|_| Self(flag))
            .map_err(|_| IpcError::Busy)
    }
}

impl Drop for Selection<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

struct CoverRead<'a>(&'a AtomicUsize);

impl Drop for CoverRead<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Release);
    }
}

pub(super) struct CoverLease<'a> {
    state: &'a CoverState,
    token: Uuid,
    pub(super) image: CoreCover,
}

impl CoverLease<'_> {
    pub(super) fn consume(&self) {
        self.state
            .cache()
            .entries
            .retain(|entry| entry.token != self.token);
    }
}

impl Drop for CoverLease<'_> {
    fn drop(&mut self) {
        if let Some(entry) = self
            .state
            .cache()
            .entries
            .iter_mut()
            .find(|entry| entry.token == self.token)
        {
            entry.leased = false;
        }
    }
}

impl CoverState {
    fn cache(&self) -> MutexGuard<'_, CoverCache> {
        self.cache
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn start_selection(&self) -> Result<Selection<'_>, IpcError> {
        Selection::start(&self.selecting)
    }

    fn start_read(&self) -> Result<CoverRead<'_>, IpcError> {
        self.reading
            .try_update(Ordering::AcqRel, Ordering::Relaxed, |count| {
                (count < MAX_COVER_READS).then_some(count + 1)
            })
            .map(|_| CoverRead(&self.reading))
            .map_err(|_| IpcError::Busy)
    }

    pub(super) fn retain_context(&self, context: &Option<ProfileContext>) {
        self.cache().retain_context(context);
    }

    pub(super) fn reset_after_restore(&self, context: &Option<ProfileContext>) {
        let mut cache = self.cache();
        *cache = CoverCache::default();
        cache.retain_context(context);
    }

    fn insert(
        &self,
        target: CoverTarget,
        context: Option<ProfileContext>,
        image: CoreCover,
    ) -> Result<PreparedCover, IpcError> {
        self.insert_prepared(target, context, image, None)
    }

    fn insert_prepared(
        &self,
        target: CoverTarget,
        context: Option<ProfileContext>,
        image: CoreCover,
        external_preview: Option<String>,
    ) -> Result<PreparedCover, IpcError> {
        let mut cache = self.cache();
        if !cache.retain_context(&context) {
            return Err(IpcError::StaleContext);
        }
        let entries = &mut cache.entries;
        if entries.len() == MAX_PREPARED_COVERS {
            let oldest = entries
                .iter()
                .position(|entry| !entry.leased)
                .ok_or(IpcError::Busy)?;
            entries.remove(oldest);
        }
        let token = Uuid::new_v4();
        let result = PreparedCover {
            token: token.to_string(),
            width: image.width(),
            height: image.height(),
            provenance: image.provenance().map(super::convert).transpose()?,
        };
        entries.push(CachedCover {
            token,
            target,
            context,
            prepared_at: Instant::now(),
            external_preview,
            image,
            leased: false,
        });
        Ok(result)
    }

    fn preview(
        &self,
        token: &str,
        context: &Option<ProfileContext>,
    ) -> Result<CoreCover, IpcError> {
        let token = parse_token(token)?;
        self.cache()
            .entries
            .iter()
            .find(|entry| {
                entry.token == token
                    && &entry.context == context
                    && entry.prepared_at.elapsed() < PREPARATION_LIFETIME
            })
            .map(|entry| entry.image.clone())
            .ok_or(IpcError::CoverTokenUnavailable)
    }

    pub(super) fn lease(
        &self,
        token: &str,
        target: &CoverTarget,
        context: &Option<ProfileContext>,
    ) -> Result<CoverLease<'_>, IpcError> {
        self.lease_bound(token, target, context, None)
    }

    pub(super) fn lease_external(
        &self,
        token: &str,
        target: &CoverTarget,
        context: &Option<ProfileContext>,
        preview_token: &str,
    ) -> Result<CoverLease<'_>, IpcError> {
        self.lease_bound(token, target, context, Some(preview_token))
    }

    fn lease_bound(
        &self,
        token: &str,
        target: &CoverTarget,
        context: &Option<ProfileContext>,
        preview_token: Option<&str>,
    ) -> Result<CoverLease<'_>, IpcError> {
        let token = parse_token(token)?;
        let mut cache = self.cache();
        let entry = cache
            .entries
            .iter_mut()
            .find(|entry| {
                entry.token == token
                    && &entry.target == target
                    && entry
                        .external_preview
                        .as_deref()
                        .is_none_or(|bound| Some(bound) == preview_token)
                    && &entry.context == context
                    && entry.prepared_at.elapsed() < PREPARATION_LIFETIME
                    && !entry.leased
            })
            .ok_or(IpcError::CoverTokenUnavailable)?;
        entry.leased = true;
        Ok(CoverLease {
            state: self,
            token,
            image: entry.image.clone(),
        })
    }
}

fn parse_token(token: &str) -> Result<Uuid, IpcError> {
    Uuid::parse_str(token).map_err(|_| IpcError::CoverTokenUnavailable)
}

pub(super) async fn active_context(
    profiles: &Profiles,
) -> Result<Option<ProfileContext>, IpcError> {
    Ok(profiles.get().await?.active.map(|context| ProfileContext {
        profile_id: context.profile_id,
        generation: context.generation,
    }))
}

fn map_cover_error(error: CoverError) -> IpcError {
    match error {
        CoverError::InputTooLarge => IpcError::CoverInputTooLarge,
        CoverError::UnsupportedFormat => IpcError::CoverUnsupportedFormat,
        CoverError::InvalidImage => IpcError::CoverInvalidImage,
        CoverError::InvalidDimensions => IpcError::CoverInvalidDimensions,
        CoverError::OutputTooLarge => IpcError::CoverOutputTooLarge,
    }
}

fn read_bounded(reader: impl Read, maximum: usize) -> Result<Vec<u8>, IpcError> {
    let mut bytes = Vec::new();
    reader
        .take(maximum as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| IpcError::CoverReadFailed)?;
    if bytes.len() > maximum {
        return Err(IpcError::CoverInputTooLarge);
    }
    Ok(bytes)
}

#[cfg(not(target_os = "android"))]
fn read_selection(app: &tauri::AppHandle, selection: FilePath) -> Result<CoreCover, IpcError> {
    let mut options = OpenOptions::new();
    options.read(true);
    let file = app
        .fs()
        .open(selection, options)
        .map_err(|_| IpcError::CoverReadFailed)?;
    let bytes = read_bounded(file, covers::MAX_INPUT_BYTES)?;
    covers::prepare_cover(&bytes).map_err(map_cover_error)
}

#[cfg(target_os = "android")]
struct AndroidCoverReader(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
pub(super) fn stage_vault_document(
    app: &tauri::AppHandle,
    selection: FilePath,
) -> Result<(std::path::PathBuf, Option<String>), IpcError> {
    use tauri::Manager;

    #[derive(serde::Deserialize)]
    struct StagedDocument {
        path: std::path::PathBuf,
        name: Option<String>,
    }

    let FilePath::Url(uri) = selection else {
        return Err(IpcError::InvalidRequest);
    };
    if uri.scheme() != "content" {
        return Err(IpcError::InvalidRequest);
    }
    let staged: StagedDocument = app
        .state::<AndroidCoverReader>()
        .0
        .run_mobile_plugin(
            "stageVault",
            serde_json::json!({
                "uri": uri.as_str(),
                "maximumBytes": vault_core::portability::MAX_ARCHIVE_BYTES
            }),
        )
        .map_err(|_| IpcError::Unavailable)?;
    Ok((staged.path, staged.name))
}

#[cfg(target_os = "android")]
pub(super) fn write_vault_document(
    app: &tauri::AppHandle,
    selection: FilePath,
    file: &std::path::Path,
) -> Result<(), IpcError> {
    use tauri::Manager;

    let FilePath::Url(uri) = selection else {
        return Err(IpcError::InvalidRequest);
    };
    if uri.scheme() != "content" {
        return Err(IpcError::InvalidRequest);
    }
    let _: serde_json::Value = app
        .state::<AndroidCoverReader>()
        .0
        .run_mobile_plugin(
            "writeVault",
            serde_json::json!({
                "uri": uri.as_str(),
                "path": file
            }),
        )
        .map_err(|_| IpcError::Unavailable)?;
    Ok(())
}

#[cfg(target_os = "android")]
pub(super) fn android_content_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;

    tauri::plugin::Builder::new("cover-content")
        .setup(|app, api| {
            let handle = api.register_android_plugin("com.syht.vault", "CoverContentPlugin")?;
            app.manage(AndroidCoverReader(handle));
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
fn read_selection(app: &tauri::AppHandle, selection: FilePath) -> Result<CoreCover, IpcError> {
    use tauri::Manager;

    #[derive(serde::Deserialize)]
    struct StagedCover {
        path: Option<std::path::PathBuf>,
    }

    let FilePath::Url(uri) = selection else {
        return Err(IpcError::CoverReadFailed);
    };
    if uri.scheme() != "content" {
        return Err(IpcError::CoverReadFailed);
    }
    let staged: StagedCover = app
        .state::<AndroidCoverReader>()
        .0
        .run_mobile_plugin(
            "stageCover",
            serde_json::json!({"uri": uri.as_str(), "maximumBytes": covers::MAX_INPUT_BYTES}),
        )
        .map_err(|_| IpcError::CoverReadFailed)?;
    let path = staged.path.ok_or(IpcError::CoverInputTooLarge)?;
    let bytes = std::fs::File::open(&path)
        .map_err(|_| IpcError::CoverReadFailed)
        .and_then(|file| read_bounded(file, covers::MAX_INPUT_BYTES));
    let _ = std::fs::remove_file(path);
    covers::prepare_cover(&bytes?).map_err(map_cover_error)
}

pub(super) fn resolve_edit<'a>(
    state: &'a CoverState,
    target: CoverTarget,
    context: &Option<ProfileContext>,
    cover: CoverEdit,
) -> Result<(CoverChange, Option<CoverLease<'a>>), IpcError> {
    match cover {
        CoverEdit::Remove => Ok((CoverChange::Remove, None)),
        CoverEdit::Replace { token } => {
            let lease = state.lease(&token, &target, context)?;
            Ok((CoverChange::Replace(lease.image.clone()), Some(lease)))
        }
    }
}

pub(super) fn consume(lease: &Option<CoverLease<'_>>) {
    if let Some(lease) = lease {
        lease.consume();
    }
}

#[tauri::command]
pub(super) fn cancel_external_thumbnails(
    generation: u64,
    discovery: tauri::State<'_, vault_core::discovery::Discovery>,
) {
    discovery.cancel_external_thumbnails(generation);
}

#[tauri::command]
pub(super) async fn read_external_thumbnail(
    app: tauri::AppHandle,
    discovery: tauri::State<'_, vault_core::discovery::Discovery>,
    preferences: tauri::State<'_, super::discovery_preferences::PreferenceStore>,
    request: Option<serde_json::Value>,
    generation: Option<u64>,
) -> Result<Option<crate::contracts::ExternalThumbnail>, IpcError> {
    let request: crate::contracts::ExternalThumbnailRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    if !preferences.suggests_covers()?
        || !preferences.is_enabled(&request.media_type, request.reference.provider)?
    {
        return Ok(None);
    }
    let credential = if matches!(
        request.reference.provider,
        crate::contracts::ExternalProvider::Tmdb | crate::contracts::ExternalProvider::MyAnimeList
    ) {
        super::provider_credentials::credential_for_provider(app, request.reference.provider)
            .await?
    } else {
        None
    };
    let image = discovery
        .external_thumbnail(
            super::convert(request.media_type)?,
            &super::convert(request.reference)?,
            credential.as_deref(),
            generation.unwrap_or_default(),
        )
        .await
        .map_err(|_| IpcError::CoverReadFailed)?;
    super::convert(image)
}

#[tauri::command]
pub(super) async fn prepare_external_cover(
    app: tauri::AppHandle,
    discovery: tauri::State<'_, vault_core::discovery::Discovery>,
    profiles: tauri::State<'_, Arc<Profiles>>,
    state: tauri::State<'_, CoverState>,
    preferences: tauri::State<'_, super::discovery_preferences::PreferenceStore>,
    request: Option<serde_json::Value>,
) -> Result<Option<PreparedCover>, IpcError> {
    use crate::contracts::RebindExternalPreviewRequest;
    use vault_core::discovery::{ExternalError, ExternalPreviewBinding};
    use vault_core::profiles::ProfileError;

    let epoch = profiles.data_epoch();
    let request: RebindExternalPreviewRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    if !preferences.suggests_covers()?
        || !preferences.is_enabled(&request.media_type, request.reference.provider)?
    {
        return Ok(None);
    }
    let credential = if matches!(
        request.reference.provider,
        crate::contracts::ExternalProvider::Tmdb | crate::contracts::ExternalProvider::MyAnimeList
    ) {
        super::provider_credentials::credential_for_provider(app, request.reference.provider)
            .await?
    } else {
        None
    };
    let binding = ExternalPreviewBinding {
        media_type: super::convert(request.media_type)?,
        reference: super::convert(request.reference)?,
        edition_id: request.edition_id,
        revision: request.revision,
        preview_token: request.preview_token,
        destination: request.destination.into(),
    };
    let _selection = Selection::start(&state.preparing_external)?;
    let result = discovery
        .prepare_external_cover(&profiles, &binding, credential.as_deref())
        .await;
    let (image, context) = match result {
        Ok(Some(result)) => result,
        Ok(None) | Err(ExternalError::NotFound | ExternalError::RightsUnavailable) => {
            return Ok(None);
        }
        Err(ExternalError::Catalog(vault_core::catalog::CatalogError::Storage(
            ProfileError::StaleContext,
        ))) => return Err(IpcError::StaleContext),
        Err(_) => return Err(IpcError::CoverReadFailed),
    };
    let target = match binding.destination {
        vault_core::discovery::ExternalDestination::Catalog => CoverTarget::CreateCatalog,
        vault_core::discovery::ExternalDestination::Library(_) => CoverTarget::CreateLibrary,
        vault_core::discovery::ExternalDestination::Enrichment(media_id) => {
            CoverTarget::EditCatalog { media_id }
        }
    };
    let context = context.map(|context| ProfileContext {
        profile_id: context.profile_id,
        generation: context.generation,
    });
    if active_context(&profiles).await? != context || profiles.data_epoch() != epoch {
        return Err(IpcError::StaleContext);
    }
    state
        .insert_prepared(target, context, image, Some(binding.preview_token))
        .map(Some)
}

#[tauri::command]
pub(super) async fn prepare_cover(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    profiles: tauri::State<'_, Arc<Profiles>>,
    state: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Option<PreparedCover>, IpcError> {
    let epoch = profiles.data_epoch();
    let request: PrepareCoverRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let target_id = match &request.target {
        CoverTarget::CreateCatalog | CoverTarget::CreateLibrary => None,
        CoverTarget::EditCatalog { media_id } => Some(media_id),
        CoverTarget::EditPersonal { entry_id } => Some(entry_id),
    };
    if target_id.is_some_and(|id| Uuid::parse_str(id).is_err()) {
        return Err(IpcError::InvalidRequest);
    }
    let context = active_context(&profiles).await?;
    if context != request.expected
        || (context.is_none()
            && matches!(
                request.target,
                CoverTarget::CreateLibrary | CoverTarget::EditPersonal { .. }
            ))
    {
        return Err(IpcError::StaleContext);
    }
    let _selection = state.start_selection()?;
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let picker = app
        .dialog()
        .file()
        .set_title("Choose a cover image")
        .add_filter("Images", &["jpg", "jpeg", "png", "webp"]);
    #[cfg(desktop)]
    let picker = picker.set_parent(&window);
    #[cfg(not(desktop))]
    let _ = window;
    picker.pick_file(move |selection| {
        let _ = sender.try_send(selection);
    });
    let Some(selection) = receiver.recv().await.ok_or(IpcError::CoverReadFailed)? else {
        return Ok(None);
    };
    let image = tauri::async_runtime::spawn_blocking(move || read_selection(&app, selection))
        .await
        .map_err(|_| IpcError::Internal)??;
    if active_context(&profiles).await? != context || profiles.data_epoch() != epoch {
        return Err(IpcError::StaleContext);
    }
    state.insert(request.target, context, image).map(Some)
}

#[tauri::command]
pub(super) async fn read_prepared_cover(
    profiles: tauri::State<'_, Arc<Profiles>>,
    state: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Response, IpcError> {
    let request: PreparedCoverRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let _read = state.start_read()?;
    let context = active_context(&profiles).await?;
    state
        .preview(&request.token, &context)
        .map(|image| Response::new(image.bytes().to_vec()))
}

#[tauri::command]
pub(super) async fn discard_prepared_cover(
    state: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<(), IpcError> {
    let request: PreparedCoverRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let token = parse_token(&request.token)?;
    state.cache().entries.retain(|entry| entry.token != token);
    Ok(())
}

impl From<CoverScope> for covers::CoverScope {
    fn from(scope: CoverScope) -> Self {
        match scope {
            CoverScope::Shared => Self::Shared,
            CoverScope::Personal => Self::Personal,
        }
    }
}

#[tauri::command]
pub(super) async fn read_cover(
    profiles: tauri::State<'_, Arc<Profiles>>,
    state: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Response, IpcError> {
    let request: ReadCoverRequest = parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let _read = state.start_read()?;
    let bytes = profiles
        .read_cover(
            request.media_id,
            request.scope.into(),
            request.revision,
            request.expected.map(Into::into),
        )
        .await
        .map_err(map_catalog_error)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub(super) async fn update_personal_cover(
    profiles: tauri::State<'_, Arc<Profiles>>,
    state: tauri::State<'_, CoverState>,
    request: Option<serde_json::Value>,
) -> Result<Media, IpcError> {
    let request: UpdatePersonalCoverRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let target = CoverTarget::EditPersonal {
        entry_id: request.entry_id.clone(),
    };
    let (change, lease) = resolve_edit(
        &state,
        target,
        &Some(request.expected.clone()),
        request.cover,
    )?;
    let media = profiles
        .set_personal_cover(request.entry_id, request.expected.into(), change)
        .await
        .map_err(map_catalog_error)?;
    consume(&lease);
    convert(media)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image() -> CoreCover {
        covers::prepare_cover(&[
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x04, 0x00, 0x00,
            0x00, 0xb5, 0x1c, 0x0c, 0x02, 0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41, 0x54, 0x78,
            0xda, 0x63, 0xfc, 0xff, 0x1f, 0x00, 0x03, 0x03, 0x02, 0x00, 0xef, 0xa2, 0xa7, 0x5b,
            0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
        ])
        .expect("valid PNG fixture")
    }

    fn context(generation: u64) -> Option<ProfileContext> {
        Some(ProfileContext {
            profile_id: "active-profile".into(),
            generation: generation.to_string(),
        })
    }

    #[test]
    fn reader_stops_at_one_byte_over_the_limit() {
        let valid = read_bounded(&b"abc"[..], 3).ok();
        assert_eq!(valid.as_deref(), Some(&b"abc"[..]));
        let mut input = &b"abcde"[..];
        assert!(matches!(
            read_bounded(&mut input, 3),
            Err(IpcError::CoverInputTooLarge)
        ));
        assert_eq!(input, b"e");
    }

    #[test]
    fn prepared_cover_is_bound_to_context_target_and_single_successful_use() {
        let state = CoverState::default();
        let target = || CoverTarget::EditCatalog {
            media_id: "original".into(),
        };
        let token = state
            .insert(target(), context(1), image())
            .ok()
            .unwrap()
            .token;
        assert!(state.preview(&token, &context(2)).is_err());
        assert!(
            state
                .lease(
                    &token,
                    &CoverTarget::EditCatalog {
                        media_id: "other".into(),
                    },
                    &context(1)
                )
                .is_err()
        );
        {
            let _lease = state.lease(&token, &target(), &context(1)).ok().unwrap();
            assert!(state.lease(&token, &target(), &context(1)).is_err());
        }
        let retry = state.lease(&token, &target(), &context(1)).ok().unwrap();
        retry.consume();
        assert!(state.preview(&token, &context(1)).is_err());
    }

    #[test]
    fn cache_bounds_expiry_and_context_follow_selection_order() {
        let state = CoverState::default();
        let cover = image();
        let mut tokens = Vec::new();
        for _ in 0..=MAX_PREPARED_COVERS {
            tokens.push(
                state
                    .insert(CoverTarget::CreateCatalog, context(3), cover.clone())
                    .ok()
                    .unwrap()
                    .token,
            );
        }
        assert_eq!(state.cache().entries.len(), MAX_PREPARED_COVERS);
        assert!(state.preview(&tokens[0], &context(3)).is_err());
        state.retain_context(&context(2));
        assert!(state.preview(&tokens[1], &context(3)).is_ok());
        state.cache().entries[0].prepared_at -= PREPARATION_LIFETIME;
        assert!(state.preview(&tokens[1], &context(3)).is_err());
        state.retain_context(&context(4));
        assert!(state.cache().entries.is_empty());
        assert!(matches!(
            state.insert(CoverTarget::CreateCatalog, context(3), cover),
            Err(IpcError::StaleContext)
        ));
    }

    #[test]
    fn native_image_work_is_bounded() {
        let state = CoverState::default();
        let selection = state.start_selection().ok().unwrap();
        let external = Selection::start(&state.preparing_external).ok().unwrap();
        assert!(matches!(
            Selection::start(&state.preparing_external),
            Err(IpcError::Busy)
        ));
        assert!(matches!(state.start_selection(), Err(IpcError::Busy)));
        drop(selection);
        assert!(state.start_selection().is_ok());
        drop(external);
        let mut reads: Vec<_> = (0..MAX_COVER_READS)
            .map(|_| state.start_read().ok().unwrap())
            .collect();
        assert!(matches!(state.start_read(), Err(IpcError::Busy)));
        reads.pop();
        assert!(state.start_read().is_ok());
    }
}
