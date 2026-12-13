# L6.4 — SQLite and local profiles

Issue: #39. Architecture and functional rules remain in [L6.2a](l6-2a-target-architecture.md) and [L6.2b](l6-2b-porting-plan.md).

## Implementation

`vault.sqlite3` resides in Tauri's application-local data directory, under the existing desktop instance lock. `rusqlite` 0.43.0 uses bundled SQLite 3.54.1; direct dependencies also include `uuid` 1.29.3 (v4), `sha2` 0.11.3 and `tokio` 1.54.1 (sync). SQLite supplies UTC timestamps. The initial STRICT schema contains only `profile` and the singleton `active_profile`; UUIDs are 16-byte BLOBs. The selection references a profile with a restrictive foreign key. Names are trimmed, nonempty and need not be unique.

The SQLite owner uses a bounded queue of 16 pending jobs plus one running job. Admission is nonblocking; queue saturation and SQLite lock contention return busy. Foreign keys are enabled and checked; the busy timeout is five seconds. Composite writes use immediate transactions. Shutdown closes admission, drains accepted work and closes the connection. Context generation changes only after a successful transaction changing the selection. Deleting the active profile selects the oldest remaining profile, with UUID as tie-breaker.

`user_version` is 1. At opening, the application creates a reference schema in memory from the embedded DDL and compares SHA-256 fingerprints of sorted `(type, name, tbl_name, sql)` rows from `sqlite_schema`, excluding SQLite internal objects. Fields have explicit null markers and big-endian length prefixes. Integrity and foreign-key checks are separate. Existing empty, incompatible or corrupt files are not reset. Before production, revise the initial schema and its version or fingerprint together; after release use ordered immutable migrations.

## Validation

Automated checks on the earlier implementation revision: 11 Rust core tests; 6 Tauri tests (one subprocess fixture ignored when run directly); Clippy for both crates; Rust formatting; generated contract drift; 5 Angular tests, lint and build; and a Windows native debug build. Core tests cover real files, rollback, schema and integrity checks, locking, saturation, shutdown and stale contexts. The Windows build emitted Cargo’s binary/library PDB filename collision warning. Final owner acceptance is recorded below. A successful build or an emulated UI test does not establish a native journey.

| Platform | Manual creation, selection, deletion, restart and error display |
| --- | --- |
| Windows | Passed by owner on final artifacts |
| Linux | Passed by owner on final artifacts (WSLg) |
| Android | Passed by owner on final artifacts |

## Native validation and manual acceptance — 2026-12-11

The following observations and pending statements are historical; final owner acceptance is recorded at the end of this document.

- Windows x86-64: the custom-protocol debug executable built successfully using `cargo build --offline --locked -p vault-tauri --bin vault-tauri --features custom-protocol`. An independently configured executable with an isolated Tauri data-directory override created a real SQLite file (`user_version=1`, `integrity_check=ok`) and reopened it after a profile and selection were inserted into that isolated file. The profile and selection survived restart. An intentionally incompatible version was refused with exit 1 and a safe diagnostic; the isolated profile and version were retained. This validates native open/reopen and refusal, not creation through the UI.
- Ubuntu 24.04.1 WSLg/X11 and WebKitGTK 2.52.6: `cargo test --offline --locked --workspace` passed (11 core, 6 Tauri, one subprocess fixture ignored directly). The release custom-protocol binary built offline. In isolated directories, native WebKit interaction verified empty startup, name rejection, profile creation and selection, last-profile protection, cancel focus and focus restoration, active-profile deletion and fallback, and persistence across two restarts. The main harness stopped later on an accessibility-label assertion; do not treat it as a complete acceptance run.
- Separate Linux native checks verified concurrent-launch refusal (exit 2), independent directories, and a SQLite write lock producing the IPC busy message without changing selection; selection succeeded after rollback. Incompatible, corrupt and unavailable storage produced the expected displayed errors and exit 1; synthetic database hashes remained unchanged. WSLg is not qualification of native Linux or Wayland.
- The first Windows launch attempted to isolate data using `LOCALAPPDATA`, but Tauri uses the Windows known-folder API. It created a new empty database at `%LOCALAPPDATA%\com.syht.vault\vault.sqlite3`; it was left untouched. All subsequent automated Windows database operations used a Tauri-configured isolated directory.
- The direct `cargo build -p vault-tauri` requested both library (`staticlib`, `cdylib`, `rlib`) and binary targets. Their normalized names both map to `vault_tauri.pdb` on Windows, so Cargo warned that debug symbol output may collide. The binary-only command above did not emit that warning. This concerns potentially overwritten or mismatched debugger symbols; no functional runtime failure was observed or proven from the warning.
- Android: an ARM64 debug APK was built offline with SDK `D:\Sdk`, NDK 28.2.13676358, JDK 21 and the already-installed Rust 1.100.1 stable toolchain. Package `com.syht.vault`, minimum API 24; `apksigner` verified v2 signature. SHA-256 `F6FAFA1828BE3EBEBA88853E43B5EFF784D77B3438788F8A89F9A80E69FEEDB1`. Gradle reported deprecated APIs; Kotlin fell back from its daemon due to cross-drive paths, and Tauri copied libraries when symlinks were denied. No device was connected; the available emulator is x86_64 and this APK contains ARM64 only.
- The ignored Rust fixture `holds_lock_in_child` is invoked indirectly by the passing `terminating_the_owner_process_releases_the_lock` test with `--ignored`, in a subprocess. Its direct ignored status is intentional.

## Manual acceptance procedure

Run the following from the repository root in PowerShell. These normal executables use their usual application data; they do not erase it. Perform the first-start scenario only in an empty installation or an intentionally isolated test environment.

```powershell
.\target\debug\vault-tauri.exe
wsl -d Ubuntu --exec /var/tmp/vault-l64-linux-WSIQd2Pm/target/release/vault-tauri
& 'D:\Sdk\platform-tools\adb.exe' devices -l
& 'D:\Sdk\platform-tools\adb.exe' install -r 'crates\vault-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk'
& 'D:\Sdk\platform-tools\adb.exe' shell monkey -p com.syht.vault -c android.intent.category.LAUNCHER 1
```

The Linux executable is a WSL temporary build artifact, not an installer. Android requires an authorized ARM64 device. `install -r` updates the matching application and retains its data; a differently signed existing installation can prevent installation. Do not uninstall or clear its data. No device was attached during this validation.

On Windows, WSLg and Android, record pass/fail for the following:

1. On an empty installation the first-profile prompt appears. Reject an empty or whitespace-only name; create A and confirm A is active and cannot be deleted as the last profile.
2. Create B and C; each new profile becomes active. Select A, close and reopen Vault: A remains active and all profiles remain.
3. Open a deletion confirmation, cancel it and confirm nothing changes. Delete inactive B: A remains active. Delete active A: the oldest remaining profile C becomes active. Deleting C is prohibited.
4. Check light and dark system modes and mobile layout. With keyboard or device controls, opening confirmation focuses Cancel, keeps interaction within the dialog, Escape/back cancels where supported, and closing returns focus appropriately.
5. On Android background and resume the app, close and reopen it, and verify selection and profiles survive. Record device/OS and actual results separately from build results.

The dialog focus and Android back behavior depend on the platform WebView and require the manual check above; emulated Angular tests do not establish native focus behavior.

### Android device session

The owner connected a Samsung SM-S921B, Android 17, ARM64. The debug APK installed successfully and its main activity was observed running in the foreground through ADB. The owner reports success for first startup, creating and selecting profiles, persistence after closing and reopening, cancelling deletion, deleting inactive and active profiles, and last-profile protection. Empty-name rejection, background/resume, theme and dialog/back checks are pending. No application data was cleared.

### Loading feedback and Android update

The owner confirmed empty-name rejection and Android background/resume. The profile-switch loading text displaced content on the device; it was replaced with a fixed screen overlay. Five Angular tests, lint, formatting and build passed after this change. A new ARM64 debug APK was built and installed with data retained; SHA-256 `B1B72F40636CC2AF2AD718F253D648EE98B8B1114D4BA284E87B3B937300E7D9`. Owner confirmation of the overlay, system dark theme and Android back on the confirmation dialog is pending. The earlier Windows and Linux native binaries and graphical results predate this frontend change.

## Visual identity follow-up

The approved visual board is in `docs/visual/l6-4-approved-visual-board.png`. The local SVG logo and application icons interpret the approved references; the final Welcome illustration is the approved PNG below. Themes follow the system until explicitly changed and the selection is stored locally, independently of profiles. Profile avatars derive their colors from identifiers; a delayed indicator avoids flashing during short operations. Browser captures using simulated IPC are stored locally under `.agent/screenshots/l6-4/`.

The UI checks passed (10 Angular tests, lint, formatting and frontend build). Windows and Android builds were made before the final stale-context error correction and must be rebuilt; Linux build and final native acceptance remain pending. The independent review found a stale-context recovery issue, corrected after review, and a remaining assistive-technology announcement concern in the creation dialog. A targeted follow-up review is needed. After a clean Android initialization regenerate icons using `npm --prefix frontend run tauri -- icon ../../frontend/public/vault-logo.svg`.

## Visual review corrections

Creation-entry buttons may display a plus icon; form submission buttons do not. Profile rows share one rounded container and separators. The actions panel is positioned near its trigger with viewport-aware placement. The creation form carries its busy state separately from its live status. At this earlier review the welcome illustration was an SVG; the final approved PNG replaces it as recorded below.

Validation: 12 Angular tests, lint, formatting and frontend build passed. Edge browser captures use simulated IPC; 14 theme/viewport captures and a large illustration rendering are in `.agent/screenshots/l6-4/`. An additional simulated browser pass covered one and multiple profiles, active-row positions, long names, menu placement and keyboard focus; virtual keyboard behavior requires native acceptance. Native artifacts are intentionally deferred until visual approval.

The targeted independent review approved the corrections and confirmed the previous aria-busy reservation is resolved in the DOM and tests. Actual screen-reader announcement and Android virtual-keyboard behavior remain for native acceptance.

### Final visual refinements

At this earlier stage the dark-theme crescent and then-current SVG foliage, book contact and clapper hinge were refined without changing theme behavior or profile rules. Twelve Angular tests, lint, formatting, frontend build and diff check passed. Six relevant interface captures were refreshed using Edge with simulated IPC, together with a large SVG rendering. The targeted independent review approved after a disconnected plant stem was corrected. Native builds remain deferred pending visual approval.

### Final Welcome artwork and native builds

The owner-approved `frontend/public/vault-welcome-final.png` replaces the earlier SVG. Its SHA-256 matches the supplied original (`ef5c43dfa78f16dac462783d699dfcc5d3696e2b66475f134a6d9b601128e586`); it is 1973 × 797 RGBA. No image processing was applied. Four Welcome captures were refreshed in `.agent/screenshots/l6-4/` using Edge and simulated IPC.

On this revision, 12 Angular tests, lint, formatting, frontend build and `git diff --check` passed. Windows debug custom-protocol, Ubuntu WSL release custom-protocol and Android ARM64 debug APK builds succeeded. Android symlink creation was denied and the tooling used its copy fallback. Native journeys on these new artifacts remain pending; earlier manual results apply only to the earlier revision.

From the repository root in PowerShell, launch `./target/debug/vault-tauri.exe` on Windows or `wsl -d Ubuntu --exec /var/tmp/vault-l64-linux-WSIQd2Pm/target/release/vault-tauri` under WSLg. On an authorized ARM64 device use `& 'D:\Sdk\platform-tools\adb.exe' devices -l`, then `& 'D:\Sdk\platform-tools\adb.exe' install -r 'crates\vault-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk'` and `& 'D:\Sdk\platform-tools\adb.exe' shell monkey -p com.syht.vault -c android.intent.category.LAUNCHER 1`. Installation with `-r` keeps app data; never clear or uninstall it for this check. Follow the manual acceptance procedure above, including both themes and Android keyboard/back.

### Final owner acceptance and CI

The owner confirmed that the complete final manual acceptance passed on the newly built Windows, Linux/WSLg and Android artifacts, including the interface, logo, final Welcome illustration, themes and functional behavior. This is the owner’s reported acceptance, not evidence that a specific screen reader was exercised. Actual screen-reader announcement has not been separately established.

The approved L6.4 criteria are covered by the real SQLite and executor tests recorded above (including restart, constraints, rollback, busy and A → B → A), IPC serialization and safe-error tests, Angular tests and the owner’s native journeys. Edge screenshots and interaction checks used simulated IPC; they are visual evidence, not native or SQLite tests. Earlier WSLg automated checks and Android device observations are identified above; they predate the final artwork.

GitHub Actions Foundation validation [run 48797421116](https://github.com/Syht/vault-app/actions/runs/48797421116) succeeded on `f51db8e5c21149f9be55470d57f38adf0ec742fd`. Subsequent documentation-only changes require CI on their final revision before issue closure. WSLg does not qualify native Linux/Wayland; Android build fallback and Gradle warnings, the Windows PDB warning, and the untouched empty database mentioned above remain recorded limitations.

### Closure approval

The owner approved L6.4 closure and accepted the documented residual limitations. The latest pushed commit `91f4d4827b0f1ace7b7a725c2a93ed26c05e2d14` passed [Foundation validation run 48803216869](https://github.com/Syht/vault-app/actions/runs/48803216869). This closure update is documentation-only and follows that checked revision. Issue #17 remains open for ongoing confidentiality checks.
