fn main() {
    #[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
    let manifest = tauri_build::AppManifest::new().commands(&[
        "get_app_version",
        "get_profile_state",
        "create_profile",
        "select_profile",
        "delete_profile",
        "list_catalog",
        "get_media",
        "create_media",
        "update_media",
        "review_identity",
        "confirm_identity",
        "validate_catalog_draft",
        "delete_media",
        "list_genres",
        "list_library",
        "get_dashboard",
        "search_external",
        "preview_external",
        "confirm_external",
        "list_external_sources",
        "open_external_link",
        "add_to_library",
        "create_and_add_to_library",
        "remove_from_library",
        "update_library_tracking",
        "prepare_cover",
        "read_prepared_cover",
        "discard_prepared_cover",
        "read_cover",
        "update_personal_cover",
    ]);

    #[cfg(feature = "connectivity-probe")]
    let manifest = {
        println!("cargo:rerun-if-changed=connectivity-probe/permissions");
        tauri_build::AppManifest::new()
            .permissions_path_pattern("./connectivity-probe/permissions/*.toml")
    };

    #[cfg(feature = "native")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Tauri build configuration must be valid");
}
