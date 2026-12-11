fn main() {
    #[cfg(feature = "native")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "get_app_version",
            "get_profile_state",
            "create_profile",
            "select_profile",
            "delete_profile",
            "list_catalog",
            "get_media",
            "create_media",
            "update_media",
            "delete_media",
            "list_genres",
        ]),
    ))
    .expect("Tauri build configuration must be valid");
}
