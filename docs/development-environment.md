# Development environment

## Toolchain

Use the repository manifests, lockfiles and Rust toolchain file. Current versions are Node.js 26.15.0, npm 12.2.3, Rust 1.100.1 with rustfmt and Clippy, Angular 22.3.3, Angular CLI/build 22.3.1, TypeScript 6.0.3 and Tauri CLI/API 2.13.0. Install the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/). Windows uses MSVC and WebView2. Linux uses WebKitGTK development packages. Android needs its SDK, NDK, JDK and Rust target. On Windows check that the intended Node binary precedes IDE-bundled runtimes on PATH.

From the repository root:

```text
npm --prefix frontend ci
npm --prefix frontend run tauri:dev
npm --prefix frontend run tauri -- build --no-bundle -- --locked
```

The development identifier `com.syht.vault.dev` has separate data from the ordinary identifier `com.syht.vault`. Use a separate data directory or app identifier for acceptance builds. Keep disposable copies of incompatible preproduction databases for rejection checks.

Generate Android scaffolding with `npm --prefix frontend run tauri -- android init` when needed. After configuring the SDK, NDK and JDK, use `npm --prefix frontend run tauri -- android dev` or `npm --prefix frontend run tauri -- android build --debug --apk --target aarch64`. Keep the maintained Android source inputs and permissions when regenerating scaffolding. Verify the APK independently on physical hardware.

On Windows, confirm Node and npm versions from the build shell and use PowerShell 7.4 or newer for the native WebView2 validation harness. In WSL2, keep the Linux checkout, dependency installation and Cargo target on the Linux filesystem. Access Windows artifacts via the mounted drive when needed. Run the Linux binary under WSLg and record the WebKitGTK environment.

On Android, set JAVA_HOME, ANDROID_HOME and NDK_HOME for the build shell. Use a dedicated application ID for acceptance and check the APK signature and ARM64 ABI before installing with adb. A physical-device pass covers touch, system picker content URIs, Back and activity resume.

## Checks

Build the frontend before native-feature Cargo commands so Tauri can embed the assets. The Windows and Ubuntu CI matrix runs the checks below and native desktop builds.

```text
npm --prefix frontend run build
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
cargo run --locked -p vault-tauri --no-default-features --bin export-contracts -- --check
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run test -- --watch=false
```

Regenerate IPC contracts using the export command without `-- --check`. When changing a command, verify the handler, app manifest, capability and runtime JSON in a packaged WebView. See the [validation guide](validation.md).
