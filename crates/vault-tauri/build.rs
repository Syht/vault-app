fn main() {
    #[cfg(all(feature = "native", not(feature = "connectivity-probe")))]
    let manifest = tauri_build::AppManifest::new().commands(&[
        "get_app_version",
        "get_profile_state",
        "prepare_portable_import",
        "apply_portable_import",
        "list_local_backups",
        "prepare_local_restore",
        "create_local_backup",
        "delete_local_backup",
        "export_portable",
        "get_daily_backup_preferences",
        "save_daily_backup_preferences",
        "check_daily_backup",
        "create_profile",
        "select_profile",
        "delete_profile",
        "list_catalog",
        "export_catalog_csv",
        "save_csv_template",
        "prepare_catalog_csv",
        "prepare_dropped_catalog_csv",
        "apply_catalog_csv",
        "pick_catalog",
        "list_sagas",
        "read_saga",
        "change_saga",
        "read_sort",
        "replace_sort",
        "get_media",
        "create_media",
        "update_media",
        "review_identity",
        "confirm_identity",
        "validate_catalog_draft",
        "delete_media",
        "list_genres",
        "list_library",
        "list_collections",
        "change_collection",
        "pick_library",
        "get_dashboard",
        "provider_credential_configured",
        "save_provider_credential",
        "remove_provider_credential",
        "test_provider_credential",
        "get_discovery_preferences",
        "save_discovery_preferences",
        "reset_discovery_preferences",
        "list_provider_capabilities",
        "search_external",
        "preview_external",
        "rebind_external_preview",
        "confirm_external",
        "confirm_enrichment",
        "list_external_sources",
        "open_external_link",
        "open_project_link",
        "add_to_library",
        "create_and_add_to_library",
        "remove_from_library",
        "update_library_tracking",
        "prepare_cover",
        "prepare_external_cover",
        "read_external_thumbnail",
        "cancel_external_thumbnails",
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
