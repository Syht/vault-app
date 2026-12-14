# L6.10 — Native connectivity acceptance

This procedure covers the temporary probe for [Phase 1](l6-10-external-discovery.md), tracked in [#45](https://github.com/Syht/vault-app/issues/45). The probe runs a fixed one-result Open Library title search for **The Hobbit** through native Rust. The public project contact is supplied through `VAULT_OPEN_LIBRARY_CONTACT` when building the acceptance artifacts. The probe uses its own application identifier, `com.syht.vault.l610.connectivity`, and starts without opening Vault's database.

## Run the probe on each platform

From the repository root, use the matching artifact under the ignored `.agent/artifacts/` directory.

| Platform | Artifact |
| -------- | -------- |
| Windows x64 | `Vault-L6.10-Connectivity-Windows-x64.exe` |
| Linux x64 / Ubuntu WSLg | `Vault-L6.10-Connectivity-Linux-x64` |
| Android ARM64, physical device | `Vault-L6.10-Connectivity-Android-arm64-debug.apk` |

On Windows, start the executable from Explorer or PowerShell. On WSLg, copy the executable to a temporary directory on the Linux filesystem and run it.

```bash
probe_dir=$(mktemp -d)
install -m 755 .agent/artifacts/Vault-L6.10-Connectivity-Linux-x64 "$probe_dir/probe"
"$probe_dir/probe"
```

On Android, connect the phone with USB debugging enabled and accept the device authorization prompt. Verify that ADB shows the device, install the probe and start its activity.

```powershell
adb devices
adb install -r .agent/artifacts/Vault-L6.10-Connectivity-Android-arm64-debug.apk
adb shell am start -n com.syht.vault.l610.connectivity/.MainActivity
```

1. Select **Run Open Library request**. Read the result in the application window. Expect `success`, phase `complete`, HTTP `200` and an elapsed time. The request travels through the packaged WebView's IPC to Rust and the result returns along the same IPC boundary.
2. Record the platform and OS version, WebView version, artifact hash, outcome, phase, HTTP status and elapsed time. On Android record the device model or ABI. On WSLg record the Linux distribution and WebKitGTK version.
3. For the connectivity failure check, disconnect the network for the whole application and run the same request once. On a USB-connected Android device, disable both Wi-Fi and mobile data. Check that the probe returns a classified failure and becomes ready for another action. Reconnect and verify another successful request after any displayed retry delay. A provider rate limit or outage should be recorded with the returned status and retry delay.

The source host, Android permissions and isolated Tauri command are checked independently of the visible application result. Probe acceptance requires a real result on all three platforms. Import and SQLite v7 belong to Phase 2.

## Rebuild

Use the [project toolchain](development-environment.md) and locked frontend dependencies. Set the build-time environment variable `VAULT_OPEN_LIBRARY_CONTACT` to the approved address before starting Cargo or Tauri.

```powershell
$env:VAULT_OPEN_LIBRARY_CONTACT = 'vault-app@outlook.fr'
npm --prefix frontend run tauri -- build --no-bundle --features connectivity-probe --config tauri.connectivity-probe.conf.json
```

Run the equivalent desktop command from the Linux checkout with its own frontend dependencies and export `VAULT_OPEN_LIBRARY_CONTACT` in the Linux shell. The desktop diagnostic uses separate frontend assets and application permissions through the probe configuration.

For Android, use an isolated source copy with its own frontend dependencies and generated Android project. Exclude the ordinary app's `crates/vault-tauri/gen/android` when copying. Configure the SDK, NDK and JDK as in the development guide before invoking the CLI.

```powershell
$env:VAULT_OPEN_LIBRARY_CONTACT = 'vault-app@outlook.fr'
npm --prefix frontend run tauri -- android init --ci --skip-targets-install --config tauri.connectivity-probe.conf.json
npm --prefix frontend run tauri -- android build --debug --apk --target aarch64 --features connectivity-probe --config tauri.connectivity-probe.conf.json
```

Inspect the final manifest with the Android SDK's `aapt dump badging <apk>`. Check the package, arm64 ABI and `android.permission.INTERNET`. Use the separate probe binary or APK corresponding to this build.

## Engineering checks

- The locked transport resolves reqwest 0.13.5, Rustls 0.23.49, webpki-root-certs 1.0.12, httpdate 1.0.3, serde_json 1.0.157 and Tokio 1.54.1. The updated workspace lockfile adds 54 package/name-version pairs and removes none.
- The Windows and Ubuntu WSL host controls each returned HTTP 200 and `/works/OL27482W` for the one-result **The Hobbit** request. Both controls ran at the anonymous quota before receipt of the public project contact. Packaged probe runs are recorded separately.
- The packaged Windows x64 build ran on Windows build 26300.10251 with WebView2 158.0.4370.61. A real request through the visible UI and native Tauri IPC showed `success`, `complete`, HTTP 200, and 753 ms. A separate launch with a deliberately unreachable HTTPS proxy showed `connection_failed` in 2061 ms. SHA-256 `ca6ac5546dc754bf7f370150ac96773e364594103a208fe07f28b597c937d9a2`.
- The packaged Linux x64 build ran under Ubuntu 24.04.1 WSLg and WebKitGTK 2.52.6. A real request through the visible UI and native Tauri IPC showed `success`, `complete`, HTTP 200, and 596 ms. A separate launch with a deliberately unreachable HTTPS proxy showed `connection_failed` in the UI and Rust diagnostics. This controls the probe process's access while the host stays connected. SHA-256 `dd7290fc9ace9a6d15816e515904992985ca5da363166b9098ca53e75e50b221`.
- The Android debug APK built for `arm64-v8a` with SDK 37 and NDK 28.2.13676358. The packaged manifest declares `android.permission.INTERNET` and the isolated launch activity. The packaged native library includes the public contact and `apksigner` verified the APK's v2 signature. Kotlin fell back from its daemon to a standalone compiler and the build completed with Gradle deprecation warnings. ADB reported no attached device, so physical Android startup, IPC, rendering and live HTTPS await acceptance. SHA-256 `c7bddf4a6cabe438f1e532c253ecea27e0308a679afd86f81fa48854dc20830b`.
- Independent review passed after the transport cooldown and HTTPS test corrections. The final automated checks passed with 61 core tests, 16 ordinary Tauri tests (one existing fixture ignored), 3 probe-feature tests, and 79 Angular tests. Workspace and probe Clippy, formatting, lint and ts-rs contract drift checks passed. The existing ts-rs attribute warnings were also emitted.

## Owner acceptance

The owner accepted Phase 1 after all nine manual checks passed on the packaged probes.

| Platform | Real Open Library request | Network disconnected | After reconnecting |
| -------- | ------------------------- | -------------------- | ------------------ |
| Windows | HTTP 200 | Failure correctly shown | Request succeeded |
| Linux/WSLg | HTTP 200 | Failure correctly shown | Request succeeded |
| Physical Android | HTTP 200 | Failure correctly shown | Request succeeded |

This manual acceptance supersedes the earlier lack of a physical Android run in the engineering checks. Phase 2 was authorized. L6.10 remains open until the owner accepts the import flow on all three platforms.
