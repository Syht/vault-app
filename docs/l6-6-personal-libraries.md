# L6.6 — Personal libraries

Completed under [#41](https://github.com/Syht/vault-app/issues/41). The owner approved Windows, Linux/WSLg and Android acceptance, including the final Android date-field correction. The final application revision is `b3979cebf341311d17d721649e931efc7ed32038`. The next milestone is [L6.7 — Personal tracking and ratings (#42)](https://github.com/Syht/vault-app/issues/42), which has not started.

L6.6 (#41) adds a separate local library for each profile. **My library** is the home screen after startup with an active profile, first profile creation, profile selection or activation of the Vault logo. Welcome and profile selection remain available when needed. Profile management is accessible from **Active profile** in the sidebar and the mobile menu. The home destination may be revisited in L6.9. A work can belong to several libraries and appears at most once in each.

**New work** in Catalog and **Add a work** in My library open the same manual form directly. Catalog saves only the shared work. My library creates or reuses the work and adds it to the active profile in one transaction. These entry points will also open the shared discovery and preview flow once providers are available.

To find an existing work, search Catalog. Each grid card and list row offers a quick add button that stays on the results page. In list view the button sits before the chevron and its slot remains reserved after addition. The result displays **In my library** and is announced to assistive technology. Details offer add and confirmed removal, with feedback next to the personal action. When a library references a work, the catalog delete action remains keyboard focusable, announces the restriction and cannot open the confirmation or issue a delete command. Removing a work from a library leaves the shared work available.

Adding returns one of three outcomes: created a work and added it, reused an existing work and added it, or found the association already present. The latter two preserve all shared metadata. A repeat addition is a successful no-op. Catalog and My library share one grid/list preference that persists across restarts independently of the active profile. The library provides literal title search, a media type filter, stable normalized-title ordering and responsive pagination.

## Persistence and context

SQLite schema v3 adds a library entry with its UUID, profile and media references and a unique profile/media pair. Profile deletion cascades to its entries in the existing profile transaction. The media foreign key restricts deletion, with a global reference check inside the same writer transaction for a domain error. If an add commits first, it protects the work; if catalog deletion commits first, a later add by ID reports a missing work. Manual creation resolves the existing catalog identity by type, normalized title and release date (including an absent date), then commits any new work, genres and association together. Personal commands compare the expected profile and context generation before reading or writing. The UI discards results from an outdated context, including after switching away and back.

The preproduction baseline has a new version and fingerprint. Existing v2 files are incompatible and kept intact, without automatic migration or reset. Use the separate acceptance application identifier `com.syht.vault.l66.acceptance` on all three platforms. Tracking and ratings are scheduled for L6.7, covers for L6.8 and the dashboard for L6.9.

## Windows IPC regression

The first acceptance build registered the library handlers but omitted the four commands from the Tauri application manifest and the capability for the local `main` webview. This caused Tauri to reject the calls before argument decoding or SQLite access. The manifest and the capability now explicitly declare the four commands. For each new or renamed IPC command, check its handler registration, its application manifest entry and the permission in the intended webview capability. Verify the generated permissions in the native build and exercise the real command from the packaged webview against an isolated database. Rust handler tests, generated DTO checks and browser mocks cover different layers and can all pass while the native capability rejects the call.

The [Windows native regression runner](../frontend/native-validation/personal-library.ps1) drives the real WebView2 IPC bridge and checks the persisted SQLite state after restart. Build a Windows release with a unique `com.syht.vault.l66.smoke.<8 hex digits>` identifier and set `app.appDirectoriesOverride` to a fresh absolute child path under `.agent/l66-native-validation/`. Pass the same values to `-Identifier` and `-DataPath`, and the compiled binary to `-Executable`. The runner checks these values before launching the executable. Use the repository's Node.js version and PowerShell 7.4 or later.

## Validation and acceptance

The owner confirmed all 56 native Windows r3 checks on the application changes recorded in `d4d0a90`. For Windows r4, the owner confirmed all six ergonomic adjustments on `e4c8dab` and approved complete Windows functional and visual acceptance.

The final independent review approved `e4c8dab` without blocking findings. It verified that leaving profile management prevents a delayed redirect, and that recalculating the list preserves the accessible quick-add announcement. In the r4 intervention, 46 Angular tests and the Playwright library, creation and responsive suites passed. The isolated Windows WebView2 smoke test exercised all four library commands, persistence and SQLite integrity across restart, My library startup, the shared saved view, quick add and focus on the blocked delete explanation. The browser suite exercised Enter on the blocked action and checked the reserved quick-add slot.

[Foundation validation run 49038944426](https://github.com/Syht/vault-app/actions/runs/49038944426) passed on Windows and Ubuntu for the exact application revision. The CI result does not replace Linux/WSLg or Android manual acceptance.

The owner confirmed all 14 Linux/WSLg and all 15 Android checks on the `e4c8dab` builds. The only remaining visual issue was the Android date-field presentation, which was resolved and accepted separately on `b3979ce`.

### Acceptance builds for the functional baseline

The acceptance artifacts use application version `0.1.0` and identifier `com.syht.vault.l66.acceptance`. Windows r4 retains its existing acceptance directory. Linux can use a dedicated XDG data directory, and Android installs alongside the v2 application under a separate package name. Leave existing v2 files and installations in place.

The Windows PE version is `0.1.0` and the Linux release was compiled with Cargo version `0.1.0`. The Android manifest reports version name `0.1.0` and version code `1000`. The built frontend assets match across desktop and Android after accounting for the generated JavaScript filename. The main JavaScript content has SHA-256 `30c7a57c591c5def7492e337e0284c5a506337747512ff363e8272b7760d7c03`.

| Acceptance artifact under `.agent/artifacts/` | SHA-256 |
| --- | --- |
| `Vault-L6.6-Windows-r4.exe` | `c8ecde4c9165e865a9d7f34305e58402a78e23f4d5d1686e64d858bce108322c` |
| `Vault-L6.6-Linux-x86_64-e4c8dab` | `7f7499f11ef7f97aa313cd7caa8fd1a557af914c3c534b6cb473883b8d9ffc90` |
| `Vault-L6.6-Android-arm64-debug.apk` | `d7d8020220fb1e34da37c7836c56bbb1b6efba0908682b26c222dd113dc4760a` |

From Ubuntu under WSLg, copy the x86-64 executable into the Linux filesystem and start it with a dedicated data directory:

```bash
install -Dm755 /mnt/d/workFolder/workspace/vault-app/.agent/artifacts/Vault-L6.6-Linux-x86_64-e4c8dab "$HOME/.local/bin/vault-l66-acceptance"
XDG_DATA_HOME="$HOME/.local/share/vault-l66-acceptance" "$HOME/.local/bin/vault-l66-acceptance"
```

From PowerShell at the repository root, install the ARM64 debug APK on an authorized device and start its launcher activity:

```powershell
& D:/Sdk/platform-tools/adb.exe devices
& D:/Sdk/platform-tools/adb.exe install -r .agent/artifacts/Vault-L6.6-Android-arm64-debug.apk
& D:/Sdk/platform-tools/adb.exe shell am start -n com.syht.vault.l66.acceptance/.MainActivity
```

The Linux artifact is a dynamically linked executable built on Ubuntu under WSL. It uses GTK 3, WebKitGTK 4.1 and glibc 2.39 or newer. All shared libraries resolved in the build environment. WSLg acceptance does not qualify a native Linux desktop. The Android APK contains only ARM64 native code, requires API 24 or later, and has verified debug signing and zip alignment. An x86-64 emulator cannot run this APK. The owner completed manual runs with these artifacts.

1. Start Vault, create two profiles, and verify that My library opens after first creation, profile selection and restart. Check the Vault logo and the Active profile link on both menu layouts.
2. Create a work from **Catalog → New work** and check that it is absent from the library. Add it using the quick action in the grid, verify that the page stays open and check the membership marker and global delete restriction. Repeat with another work in list view.
3. Use **My library → Add a work** to open the form directly. Create a work, then submit an identical identity with different metadata. Check the outcomes and confirm the original work remains intact.
4. Switch profiles. Verify that membership changes and that the global delete restriction remains. Add the same work in the other library, remove it from the first, then delete the second profile and confirm the shared work remains.
5. Check list and grid, type filtering, literal search, pagination, confirmations and both themes.
6. Change the layout in Catalog and confirm it follows in My library and survives restart and profile selection. Add a work in list view and check that the chevron stays in place. Focus a blocked Delete button with the keyboard and activate it to read the explanation.

Run the browser capture suite with `npm --prefix frontend run screenshots -- library` after building Angular. Captures are saved under `.agent/screenshots/l6-6/final/`. The suite simulates IPC and does not validate Tauri or SQLite.

### Final Android date-field presentation (`b3979ce`)

The Android WebView rendered its own chevron for the two native date inputs. On the physical device the affected fields had `appearance: auto` and no CSS background image, so the chevron did not come from Vault's select styles. A shared Android-only rule replaces that appearance with a themed calendar at the same end inset as the select controls. The inputs retain their type, labels and native date chooser. Desktop and forced-colors rendering retain the platform appearance.

The Angular build, 46 component tests, lint and responsive browser suite passed. Browser checks covered creation and editing with empty and set dates in both themes, using desktop and emulated Android user agents. A signed in-place update on the Samsung SM-S921B succeeded. Native creation was checked in both themes with empty and set dates. A tap on each calendar opened the Android date picker, and dismissing it preserved the values. The native acceptance catalog was empty, so editing was exercised with browser fixtures. No work was saved during this visual check.

The owner passed all seven final Android checks, covering both themes, entry, editing, cancellation, clearing and persistence after restart. The tested update is `Vault-L6.6-Android-arm64-dates-final.apk`. It keeps the acceptance identifier, version and signing certificate. SHA-256 `ce5fc27e7a256e4324d3a84eaf06bc6dd90f21a39faf5aa3a4cb38da4c7c95d4`.

[Foundation validation run 49042106604](https://github.com/Syht/vault-app/actions/runs/49042106604) passed on Windows and Ubuntu for the final pushed application revision `b3979cebf341311d17d721649e931efc7ed32038`. The closure only updates documentation and GitHub tracking, so the existing tests and builds were used as evidence.
