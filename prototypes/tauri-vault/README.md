# Vault L6.1 feasibility prototype

This isolated application exercises Angular, Rust, Tauri and SQLite with disposable data. Its application identifier is `com.syht.vault.feasibility`. It reuses Vault's Sass theme and the reactive chapter form pattern. The experimental JSON file exports one profile. Import creates a new local profile, reuses exact-title manga and commits all imported rows together. Keep the file private if it contains personal information. The format is disposable and does not specify production identity, replacement, backup or migration behavior.

## Toolchain inventory

| Target                          | Observed tools                                                                                                                                   | Missing or pending                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 11 Pro x64, build 26300 | Rust and Cargo 1.100.1 in the user cargo directory, MSVC Build Tools 2022, WebView2 158.0.4370.61, Node 24.22.1, npm 11.19.1, JDK 21.0.3         | Put Cargo on the session PATH. Node 24 is outside Angular 18's supported build matrix. Use Node 22 LTS for reproducible builds.                                                                          |
| Ubuntu 24.04.1 WSL2             | Rust and Cargo 1.100.1 in the user cargo directory, GCC 13.3, GTK 3.24.41, WebKitGTK 2.52.6, WSLg 1.0.79, Node 18.19.1, npm 9.2.0, JDK 21.0.13.1 | Standalone Linux distribution packaging and minimum supported WebKitGTK are separate release checks.                                                                                                     |
| Android                         | Android Studio present on Windows, Java 21 and four Rust Android targets present on both hosts                                                   | SDK tools, installed platforms, build tools, side-by-side NDK and ADB not found in the default SDK locations. Ubuntu's SDK command-line tools directory is empty. No connected device has been verified. |

These are observed environment versions, not minimum supported versions. The frontend and Rust dependency resolutions are fixed by the two lockfiles. The main choices are Angular 18.2.5, Tauri 2.13.0, TypeScript 5.5.4, rusqlite 0.37 with bundled SQLite, ts-rs 12 and reqwest 0.12 with rustls.

## Build and run

From `prototypes/tauri-vault`, use one host per installation of Node dependencies. For WSL, copy the checkout to the Linux filesystem or use a separate checkout to avoid mixing platform-specific binaries. The theme import also needs the tracked `src/main/webapp/content/scss/_vault-theme.scss` from the checkout.

```sh
npm ci
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --debug --no-bundle
```

In PowerShell use `npm.cmd` if script execution is restricted and prepend `$env:USERPROFILE\.cargo\bin` to the process PATH. In WSL use `export PATH="$HOME/.cargo/bin:$PATH"`. Run the resulting `vault-feasibility` executable from `src-tauri/target/debug` (add `.exe` on Windows). This executable embeds the static UI. Do not treat `tauri dev` with its dev server as proof of the packaged startup.

If needed, install [Tauri's documented prerequisites](https://v2.tauri.app/start/prerequisites/). On Windows select Desktop development with C++ in Visual Studio Build Tools and install WebView2 if missing. On Ubuntu install `build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev` and ensure a working desktop session or WSLg. Install a supported Node version for Angular 18 and stable Rust using the official installers.

## Android device procedure

1. In Windows Android Studio SDK Manager, install SDK Command-line Tools, Platform-Tools, the SDK platform and Build-Tools requested by the generated Gradle project, and the matching side-by-side NDK. Point this shell's `ANDROID_HOME`, `NDK_HOME` and `JAVA_HOME` at those installations. The four Rust Android targets are already installed on this machine. See [Tauri Android prerequisites](https://v2.tauri.app/start/prerequisites/#android).
2. From the prototype directory run `npm.cmd ci`, `npm.cmd run tauri -- android init`, then `npm.cmd run tauri -- android build --debug --apk --target aarch64` for an ARM64 device. Keep the generated Gradle project and artifacts local to the prototype.
3. Enable USB debugging, connect the device and accept its authorization prompt. Verify `adb devices`, install the generated debug APK with `adb install -r <apk>`, and open Vault Feasibility. Check the Android version, device ABI and Android System WebView version.
4. Export a Windows profile with a manga, chapter and PNG/JPEG/WebP cover. Copy the file to Android Downloads and import it through the picker. Verify the cover and chapter, change the chapter, force stop with `adb shell am force-stop com.syht.vault.feasibility`, reopen and check persistence. Export the modified profile, copy the file back to Windows, import it, and compare the chapter and image. Cancel both pickers once and verify no library changes. Keep the two files separate.

## Manual acceptance

On each platform create two profiles, switch between them, and add a manga with a cover to one profile. Submit a different title with **Try rollback**, confirm the deliberate failure and that the second title is absent, then add that same title normally. Set a chapter, close the window and restart. Search Wikidata with connectivity, then disconnect that test device and repeat the search. Record elapsed time and error, and verify that the local library remains usable. Export and import a profile using the native selectors. A successful build, a shell opening and a completed interactive flow are separate observations.

## Validation and residual risks

- The seven Rust tests passed on Windows and Ubuntu WSL. They cover generated DTOs, late rollback of manga, entry and cover, persistence across database reopen, transfer between two databases, invalid foreign keys and atomic import failure. The TypeScript command arguments are maintained separately from generated DTOs, so call-shape regressions still need native IPC coverage.
- Windows built Angular and a debug executable with the custom protocol. A live WebView2 smoke check exercised the IPC shapes for profile and manga creation, cover bytes, chapter update and forced rollback. After restarting the executable, the Angular screen displayed the persisted cover and switched themes. One live Wikidata search yielded five results in about 0.46 seconds. A separate launch with a deliberately unreachable HTTPS proxy returned `networkUnavailable` in about 2.0 seconds while SQLite remained usable. This simulated network failure leaves the host connection intact. The smoke check did not verify the native picker round trip. Windows accessibility automation could not drive the dialog in this session, so complete that check interactively.
- The Windows debug executable was 24,348,672 bytes, excluding debug symbols. In two WebView2 debug launches, the smoke probe reached the Angular screen in 0.47–0.50 seconds. These are local observations with the runtime already installed, without an installer or a cold-start protocol.
- Ubuntu WSL built the frontend with its Linux Node installation and compiled the debug executable with the custom protocol. Running it with WSLg/X11 created the 900 × 700 native window and a new app-private database. The debug executable was 285,823,552 bytes. The parent process reported about 182 MiB RSS at idle, excluding WebKit child processes. This is a single debug observation, not a release benchmark. The graphics backend warned that DRI3 was unavailable. The full interactive Linux checklist is pending.
- The packaged frontend links an external stylesheet. Inline critical CSS is disabled because its generated load handler would conflict with the CSP. Angular 18's toolchain still brings deprecated transitive dependencies. Review framework support before porting.
- Export writes directly to the chosen document. A write failure can leave an empty or partial file. Before production, design a durable replacement flow per platform. On Android the locked dialog and filesystem plugins use the system picker and resolve content URIs through native file descriptors. Confirmation on a real device is required, including file length and readability after export.
- Wikidata is a bounded HTTPS connectivity sample. It uses a fixed endpoint, no redirects, an eight-second minimum request gap, a two-second connect timeout, a six-second total timeout and a capped response. The results are not qualified as manga and do not enter the library.
- Android APK compilation, installation, process-death persistence, and native picker or cross-device validation are pending. The app ID, SDK/NDK versions, Android WebView floor, packaging, diagnostics and production data policies are still provisional.
