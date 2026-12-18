use std::{fs, path::PathBuf, sync::Mutex};

use tauri::State;

use crate::contracts::{
    DiscoveryLanguage, DiscoveryPreferences, IpcError, ProviderPreference,
    SaveDiscoveryPreferencesRequest,
};

use super::{convert, parse_request};

pub(super) struct PreferenceStore {
    path: PathBuf,
    lock: Mutex<()>,
}

impl PreferenceStore {
    pub(super) fn new(path: PathBuf) -> Self {
        Self {
            path,
            lock: Mutex::new(()),
        }
    }

    pub(super) fn is_enabled(
        &self,
        media_type: &crate::contracts::MediaType,
        provider: crate::contracts::ExternalProvider,
    ) -> Result<bool, IpcError> {
        let _guard = self.lock.lock().map_err(|_| IpcError::Internal)?;
        let media = serde_json::to_value(media_type).map_err(|_| IpcError::Internal)?;
        let selected = serde_json::to_value(provider).map_err(|_| IpcError::Internal)?;
        Ok(self.read()?.providers.iter().any(|entry| {
            serde_json::to_value(&entry.media_type).ok().as_ref() == Some(&media)
                && serde_json::to_value(entry.provider).ok().as_ref() == Some(&selected)
                && entry.enabled
        }))
    }

    pub(super) fn language(&self) -> Result<DiscoveryLanguage, IpcError> {
        let _guard = self.lock.lock().map_err(|_| IpcError::Internal)?;
        Ok(self.read()?.language)
    }

    pub(super) fn suggests_covers(&self) -> Result<bool, IpcError> {
        let _guard = self.lock.lock().map_err(|_| IpcError::Internal)?;
        Ok(self.read()?.cover_suggestions)
    }

    pub(super) fn selected_provider(
        &self,
        media_type: &crate::contracts::MediaType,
    ) -> Result<crate::contracts::ExternalProvider, IpcError> {
        let _guard = self.lock.lock().map_err(|_| IpcError::Internal)?;
        let media = serde_json::to_value(media_type).map_err(|_| IpcError::Internal)?;
        self.read()?
            .providers
            .into_iter()
            .find(|entry| serde_json::to_value(&entry.media_type).ok().as_ref() == Some(&media))
            .map(|entry| entry.provider)
            .ok_or(IpcError::InvalidRequest)
    }

    fn defaults() -> Result<DiscoveryPreferences, IpcError> {
        use vault_core::{catalog::MediaType as CoreMedia, discovery::ExternalProvider};

        let mut providers = Vec::new();
        for media_type in [
            CoreMedia::Book,
            CoreMedia::Film,
            CoreMedia::Series,
            CoreMedia::Anime,
            CoreMedia::Manga,
            CoreMedia::Comics,
        ] {
            let preferred = ExternalProvider::for_media_type(media_type);
            let available = ExternalProvider::available_for(media_type);
            let available = available.iter().copied();
            let ordered = available
                .clone()
                .filter(|provider| *provider == preferred)
                .chain(available.filter(|provider| *provider != preferred));
            for provider in ordered {
                providers.push(ProviderPreference {
                    media_type: convert(media_type)?,
                    provider: convert(provider)?,
                    enabled: true,
                });
            }
        }
        Ok(DiscoveryPreferences {
            version: 1,
            providers,
            language: DiscoveryLanguage::Interface,
            cover_suggestions: true,
        })
    }

    fn validate(preferences: &DiscoveryPreferences) -> Result<(), IpcError> {
        fn key(entry: &ProviderPreference) -> Result<(String, String), IpcError> {
            fn code(value: impl serde::Serialize) -> Result<String, IpcError> {
                serde_json::to_value(value)
                    .map_err(|_| IpcError::Internal)?
                    .as_str()
                    .map(str::to_owned)
                    .ok_or(IpcError::InvalidRequest)
            }
            Ok((code(&entry.media_type)?, code(entry.provider)?))
        }

        let defaults = Self::defaults()?;
        if preferences.version != defaults.version
            || preferences.providers.len() != defaults.providers.len()
        {
            return Err(IpcError::InvalidRequest);
        }
        let expected = defaults
            .providers
            .iter()
            .map(key)
            .collect::<Result<std::collections::BTreeSet<_>, _>>()?;
        let actual = preferences
            .providers
            .iter()
            .map(key)
            .collect::<Result<std::collections::BTreeSet<_>, _>>()?;
        if actual != expected {
            return Err(IpcError::InvalidRequest);
        }
        Ok(())
    }

    fn read(&self) -> Result<DiscoveryPreferences, IpcError> {
        match fs::read(&self.path) {
            Ok(bytes) => {
                let mut preferences: DiscoveryPreferences =
                    serde_json::from_slice(&bytes).map_err(|_| IpcError::Corrupt)?;
                if !preferences
                    .providers
                    .iter()
                    .any(|entry| matches!(entry.provider, crate::contracts::ExternalProvider::Tmdb))
                {
                    // The initial L7.6 builds exposed TMDB credentials before search was enabled.
                    preferences
                        .providers
                        .extend(Self::defaults()?.providers.into_iter().filter(|entry| {
                            matches!(entry.provider, crate::contracts::ExternalProvider::Tmdb)
                        }));
                }
                Self::validate(&preferences).map_err(|_| IpcError::Incompatible)?;
                Ok(preferences)
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Self::defaults(),
            Err(_) => Err(IpcError::Unavailable),
        }
    }

    fn write(&self, preferences: &DiscoveryPreferences) -> Result<(), IpcError> {
        Self::validate(preferences)?;
        let bytes = serde_json::to_vec(preferences).map_err(|_| IpcError::Internal)?;
        let temporary = self.path.with_extension("json.tmp");
        fs::write(&temporary, bytes).map_err(|_| IpcError::Unavailable)?;
        fs::rename(&temporary, &self.path).map_err(|_| IpcError::Unavailable)
    }
}

#[tauri::command]
pub(super) fn get_discovery_preferences(
    store: State<'_, PreferenceStore>,
) -> Result<DiscoveryPreferences, IpcError> {
    let _guard = store.lock.lock().map_err(|_| IpcError::Internal)?;
    store.read()
}

#[tauri::command]
pub(super) fn save_discovery_preferences(
    store: State<'_, PreferenceStore>,
    request: Option<serde_json::Value>,
) -> Result<DiscoveryPreferences, IpcError> {
    let request: SaveDiscoveryPreferencesRequest =
        parse_request(request.ok_or(IpcError::InvalidRequest)?)?;
    let _guard = store.lock.lock().map_err(|_| IpcError::Internal)?;
    store.write(&request.preferences)?;
    Ok(request.preferences)
}

#[tauri::command]
pub(super) fn reset_discovery_preferences(
    store: State<'_, PreferenceStore>,
) -> Result<DiscoveryPreferences, IpcError> {
    let _guard = store.lock.lock().map_err(|_| IpcError::Internal)?;
    let preferences = PreferenceStore::defaults()?;
    store.write(&preferences)?;
    Ok(preferences)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn existing_preferences_gain_tmdb_without_changing_provider_preferences() {
        use crate::contracts::{ExternalProvider, MediaType};

        let path = std::env::temp_dir().join(format!(
            "vault-discovery-preferences-{}.json",
            uuid::Uuid::new_v4()
        ));
        let store = PreferenceStore::new(path.clone());
        assert!(matches!(
            store.selected_provider(&MediaType::Film),
            Ok(ExternalProvider::Tmdb)
        ));
        let mut previous = PreferenceStore::defaults().ok().unwrap();
        previous
            .providers
            .retain(|entry| !matches!(entry.provider, ExternalProvider::Tmdb));
        previous.language = DiscoveryLanguage::En;
        previous.cover_suggestions = false;
        std::fs::write(&path, serde_json::to_vec(&previous).unwrap()).unwrap();

        let upgraded = store.read().ok().unwrap();
        assert!(matches!(upgraded.language, DiscoveryLanguage::En));
        assert!(!upgraded.cover_suggestions);
        assert!(matches!(
            store.selected_provider(&MediaType::Film),
            Ok(ExternalProvider::Wikidata)
        ));
        assert!(matches!(
            store.is_enabled(&MediaType::Series, ExternalProvider::Tmdb),
            Ok(true)
        ));
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn preferences_persist_reset_and_reject_invalid_updates() {
        let path = std::env::temp_dir().join(format!(
            "vault-discovery-preferences-{}.json",
            uuid::Uuid::new_v4()
        ));
        let store = PreferenceStore::new(path.clone());
        let mut preferences = store.read().ok().expect("preference operation succeeds");
        assert!(preferences.providers.len() >= 6);
        preferences.providers[0].enabled = false;
        preferences.language = DiscoveryLanguage::Fr;
        store
            .write(&preferences)
            .ok()
            .expect("preference operation succeeds");
        let reloaded = store.read().ok().expect("preference operation succeeds");
        assert!(!reloaded.providers[0].enabled);
        assert!(matches!(reloaded.language, DiscoveryLanguage::Fr));
        preferences.version = 2;
        assert!(store.write(&preferences).is_err());
        assert!(
            !store
                .read()
                .ok()
                .expect("preference operation succeeds")
                .providers[0]
                .enabled
        );
        store
            .write(
                &PreferenceStore::defaults()
                    .ok()
                    .expect("preference operation succeeds"),
            )
            .ok()
            .expect("preference operation succeeds");
        assert!(
            store
                .read()
                .ok()
                .expect("preference operation succeeds")
                .providers[0]
                .enabled
        );
        std::fs::remove_file(path).expect("preference operation succeeds");
    }
}
