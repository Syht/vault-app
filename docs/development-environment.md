# Development environment

## Toolchain

Use the repository manifests, lockfiles and Rust toolchain file. Current versions are Node.js 26.15.0, npm 12.2.3, Rust 1.100.1 with rustfmt and Clippy, Angular 22.3.3, Angular CLI/build 22.3.1, TypeScript 6.0.3 and Tauri CLI/API 2.13.0. Install the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/). Windows uses MSVC and WebView2. Linux uses WebKitGTK development packages. Android needs its SDK, NDK, JDK and Rust target. On Windows check that the intended Node binary precedes IDE-bundled runtimes on PATH.

From the repository root check `node --version`, `npm --version`, `rustc -V` and `rustup show active-toolchain`. On Windows use the MSVC Rust host with the Visual Studio C++ build tools and Windows SDK. Check [Node](../frontend/.node-version), [npm and frontend dependencies](../frontend/package.json) and [Rust](../rust-toolchain.toml) when changing machines. Install the locked packages once, then choose the development session or the release build below. The development session runs until stopped.

```text
npm --prefix frontend ci
npm --prefix frontend run tauri:dev
npm --prefix frontend run tauri -- build --no-bundle -- --locked
```

Use `npm --prefix frontend ls --depth=0` and `npm --prefix frontend run tauri -- --version` to check the installed tools. The [dev override](../crates/vault-tauri/tauri.dev.conf.json) uses port 4200. Angular alone does not provide native IPC. For browser comparisons use the [regression guide](lot12-regression.md) with the matching Playwright Chromium installation (`npx playwright install chromium` from `frontend` if missing). For real IPC use the [isolated Windows procedure](../frontend/native-validation/README.md). See the [change paths](technical-overview.md#find-a-change) to select tests.

The development identifier `com.syht.vault.dev` has separate data from the ordinary identifier `com.syht.vault`. Use a separate data directory or app identifier for acceptance builds. Keep disposable copies of incompatible preproduction databases for rejection checks.

Generate Android scaffolding with `npm --prefix frontend run tauri -- android init` when needed. After configuring the SDK, NDK and JDK, use `npm --prefix frontend run tauri -- android dev` or `npm --prefix frontend run tauri -- android build --debug --apk --target aarch64`. Keep the maintained Android source inputs and permissions when regenerating scaffolding. Preserve the tracked `mipmap-anydpi-v26/ic_launcher.xml` when regenerating icons. The adaptive icon insets the existing Vault foreground by 20% per side for the launcher mask; generated foreground bitmaps, the background and legacy launcher images retain the existing artwork. The Windows icon is independent of this resource. Verify the APK independently on physical hardware. [Android adaptive icon guidance](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive)

On Windows, confirm Node and npm versions from the build shell and use PowerShell 7.4 or newer for the native WebView2 validation harness. For targeted Linux validation in WSL2, keep the Linux checkout, dependency installation and Cargo target on the Linux filesystem. Access Windows artifacts via the mounted drive when needed. Run the Linux binary under WSLg and record the WebKitGTK environment. The Linux native build requires D-Bus development headers (`libdbus-1-dev` on Ubuntu). Authenticated providers require an unlocked Secret Service collection in the user's D-Bus session.

On Android, set JAVA_HOME, ANDROID_HOME and NDK_HOME for the build shell. Use a dedicated application ID for acceptance and check the APK signature and ARM64 ABI before installing with adb. A physical-device pass covers touch, system picker content URIs, Back and activity resume.

## Checks

Build the frontend before native-feature Cargo commands so Tauri can embed the assets. Windows is the primary local validation platform. Use local Linux or WSL only for Linux-specific compatibility risks or to investigate a Linux issue. The full Windows and Ubuntu CI matrix runs the same validations and builds the frontend once through the native Tauri build hook before native-feature Cargo commands. The Ubuntu step in `.github/workflows/foundation.yml` installs `libdbus-1-dev` explicitly because the approved Linux Keyring backend links to D-Bus through `dbus-secret-service` and `libdbus-sys`. The package supplies the headers and `dbus-1.pc` used at compile time. The CI step does not provision a runtime keyring. The targeted native credential test runs separately against an unlocked Secret Service collection.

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

## Foundation CI

The [PR entry point](../.github/workflows/ci.yml) and the [main and manual entry point](../.github/workflows/foundation-main.yml) share the [Foundation checks](../.github/workflows/foundation.yml). A newer run cancels an older run of the same PR. Post-integration and manual executions do not share that cancellation group.

For a PR, classify the tested merge result against its base using the event commit IDs. For a push, inspect the entire before-to-after range. The comparison base supplies the classification script. A base predating the script gets full validation. Only its exact documentation allowlist can select the lightweight path and its Git whitespace check. Mixed changes and uncertain comparisons fall back to the full Windows and Ubuntu matrix. Manual dispatch always runs the full matrix. Successful PR validation requires either a verified documentation-only diff that passes the whitespace check or successful completion on both platforms. The stable check is named **Foundation PR gate** and applies to PRs.

The full matrix keeps locked Cargo builds and npm installs from the frontend lockfile. The npm cache stores downloads and keys on that lockfile. Rust caching uses the pinned Rust Cache action with OS, architecture, toolchain and dependency isolation. Rust cache writes are limited to successful full runs on main. Inspect job summaries, restore logs and post-job save logs on normal runs for exact and fallback hits, misses, archive size, and transfer or cleanup time. Compare similar runs separately by OS and cache state before making claims about net savings.

After a regular PR has successfully published **Foundation PR gate** on GitHub Actions, a repository administrator can open **Settings → Rules → Rulesets → Protection de main**, edit **Require status checks to pass** and add **Foundation PR gate** from GitHub Actions. Remove any older individual Foundation checks from that requirement, keep the other rules and save. Verify that the PR shows the gate as required and that the individual jobs remain visible in the workflow results.
