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
            "list_library",
            "get_dashboard",
            "add_to_library",
            "create_and_add_to_library",
            "remove_from_library",
            "update_library_tracking",
            "prepare_cover",
            "read_prepared_cover",
            "discard_prepared_cover",
            "read_cover",
            "update_personal_cover",
        ]),
    ))
    .expect("Tauri build configuration must be valid");
}
