fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "list_profiles",
            "create_profile",
            "list_library",
            "create_manga",
            "update_progress",
            "read_cover",
            "discover_manga",
            "export_library",
            "import_library",
        ]),
    ))
    .expect("Tauri build configuration must be valid");
}
