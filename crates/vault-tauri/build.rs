fn main() {
    #[cfg(feature = "native")]
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["get_app_version"])),
    )
    .expect("Tauri build configuration must be valid");
}
