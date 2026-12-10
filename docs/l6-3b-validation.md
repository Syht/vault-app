# L6.3b validation record

Status: complete and accepted; L6.3b provides the native foundation. This record distinguishes observations from outstanding checks. The application is a foundation, not functional parity.

## Observations from the interrupted session

- The official Angular generator initialized the frontend. The project pins Node 26.15.0, npm 12.2.3 and Rust 1.100.1; the developer reported successful frontend lint, formatting, three Vitest tests and production build with Node 26/npm 12. These results precede the final SCSS and startup-error changes and affected checks must be repeated.
- The developer reported five Rust tests passing on Windows and WSL Linux, including cross-process lock release after termination. The final startup-error changes require affected checks again.
- A Windows graphical smoke showed the real `0.1.0` version via IPC and a contention window. This preceded the final exit-code correction and needs confirmation on the final executable.
- An Android aarch64 debug APK assembled after adding the npm bridge for the split workspace. No Android device was connected; compilation is not device validation. The Gradle build emitted deprecation warnings and a Kotlin daemon cross-drive fallback.
- npm audit reported zero vulnerabilities at the time of the prior install; this is not a guarantee of security. Rust dependency advisory checking remains to be recorded.
- Node 26.15.0 was installed by the user. A WSL Rust toolchain installation occurred implicitly during a diagnostic in the previous session; during resumption, rustup also automatically downloaded or repaired the pinned Windows toolchain on the first validation command. Automatic installation was then disabled for subsequent checks.

## Remaining validation

Recheck changed frontend and native code, generated contracts, independent review, clean startup and contention on Windows and Linux including paths with spaces, development/distribution separation, Android device startup, and CI execution. Record exact results and limitations as they become available. Do not equate compilation with a native functional smoke test.

## Resumption

- Windows `cargo fmt --all -- --check` and `cargo test --offline --locked --workspace` passed: five tests passed; the ignored helper is executed by its parent subprocess test.
- Independent review found that a clean CI runner needed the Angular build before native Cargo checks. The workflow and development instructions were corrected; the reviewer approved that correction by inspection. CI itself has not run on GitHub.
- Final revision: Windows and WSL Ubuntu passed offline locked Rust tests (five tests each), Clippy, generated contract drift verification and native debug custom-protocol compilation. Windows rustfmt passed.
- Final Windows graphical smoke: the WebView displayed the actual IPC version `0.1.0`. Concurrent launch displayed the error and exited 2 after closure; the owner and subsequent restart exited 0.
- Final WSLg/X11 smoke: concurrent launch exited 2, two different data directories ran simultaneously, restart succeeded, and an unavailable data path exited 1. The checks included an XDG data path containing spaces. The rendered IPC version was not inspected on Linux.
- Final Windows frontend lint, Prettier, three Vitest tests and production build passed with Node 26.15.0.
- The independent reviewer approved the code and the CI ordering correction. The GitHub workflow has not yet run. Android device startup, Linux rendered IPC, Windows data paths with spaces, actual development/distribution separation and desktop release builds remain to validate. Rust advisory audit is unavailable because cargo-audit is not installed.

## Targeted follow-up — 2026-12-10, commit 67de8c8

- npm audit scanned the resolved lockfile and reported zero known vulnerabilities. Rust `cargo audit` scanned 410 locked crates and returned success with one unmaintained warning: `chrono` 0.4.46, RUSTSEC-2026-0543; no fixed upgrade was reported. These databases cannot guarantee the absence of unknown vulnerabilities.
- The Android aarch64 debug APK was rebuilt successfully from the current revision, with the locked Rust dependencies. SHA-256: `8278EDB751FF78190D9A9F6606E79C2692512C76F2417B6E3CB9F43BC2CEEC54`. It identifies as `com.syht.vault` version 0.1.0, minimum Android API 24. Gradle reports deprecated APIs before Gradle 10. No device was attached and no Android runtime test was performed.
- Windows release build succeeded. Windows smoke with test data paths containing spaces verified two independent directories, simultaneous instances, explicit contention and exit 2, normal exit and restart. WSLg/X11 visually displayed the IPC version `0.1.0`. Linux release compilation succeeded. The earlier cross-process termination tests remain valid for this unchanged revision.
- Windows release build passed using `npm --prefix frontend run tauri -- build --no-bundle -- --locked`. The tested executable is `target/release/vault-tauri.exe`; the test used an isolated Tauri data-directory override. Linux release passed with `cargo build --offline --locked --release -p vault-tauri --bin vault-tauri --features custom-protocol`. The tested Linux executable is `/var/tmp/vault-l63b-native-release-20261210/vault-distribution` inside WSL. These are native builds, not installers.
- WSLg/X11 ran distribution and development variants simultaneously with the exact development overlay, distinct identifiers and locks in an XDG data path with spaces. Both windows displayed `Version 0.1.0`. A local HTTP server served the development bundle; `ng serve` and HMR were not exercised in this test.

## Manual acceptance procedure (completed; results below)

From the repository root in PowerShell, run `./target/release/vault-tauri.exe`. Expect the Vault window and `Version 0.1.0`; launch it again while open and expect the explicit already-running message. Close both and check that Vault starts again. The executable is the current Windows distribution build.

From the same root in PowerShell, run `wsl -d Ubuntu --exec /var/tmp/vault-l63b-native-release-20261210/vault-distribution` in a WSLg session. Expect Vault and `Version 0.1.0`, then check the concurrent-launch message and restart as above. The executable is a local WSL test artifact; `/var/tmp` is not a permanent distribution location.

Connect an ARM64 Android device with USB debugging authorized. From the repository root in PowerShell run:

```powershell
& 'D:\Sdk\platform-tools\adb.exe' devices
& 'D:\Sdk\platform-tools\adb.exe' install -r 'crates\vault-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk'
& 'D:\Sdk\platform-tools\adb.exe' shell monkey -p com.syht.vault -c android.intent.category.LAUNCHER 1
```

Confirm that `adb devices` lists an authorized device before installation. `install -r` replaces an existing installation of the same application ID while retaining its data; this debug package may conflict with an app signed using another key. Expect the Vault screen and `Version 0.1.0`, close and reopen it, and verify that it starts normally. No database or business functionality is expected. The APK above was built for the current commit; no device was connected during automated validation.

GitHub CI results and the completed manual acceptance are recorded below.

## Owner manual acceptance

The owner reported all 12 checks passed on the current foundation:

| Platform | Checks passed |
| --- | --- |
| Windows | Launch, version 0.1.0, second launch refused with an explicit message, restart after closure. |
| Linux / WSLg | Launch, version 0.1.0, second launch refused with an explicit message, restart after closure. |
| Android | APK installation, launch, version 0.1.0, closure and reopening. |

## Dependency audit clarification and GitHub CI

`cargo-audit` is installed at the user's Cargo bin directory. The prior audit and the current `Cargo.lock` refer to the same Git blob (`1731c56bd3f8de17f456fb22baec9db2ce002fc8`), identical to commit `67de8c8`. A repeat using the locally available advisory database reports the same unmaintained warning RUSTSEC-2026-0543 for `chrono` 0.4.46. Audit scans the entire lockfile, including packages not selected in the active dependency graph.

`chrono` is not a direct workspace dependency. The lockfile lists it under `serde_with` 3.25.0, which is reached through Tauri's `tauri-utils`; `serde_with` declares the `chrono` integration optional. Both `cargo tree -i chrono --workspace --target all` and the same query with all workspace features return no active reverse dependency. Thus the warning applies to a package retained in the lockfile, not an observed active dependency for the checked workspace features and targets. This does not guarantee absence in future configurations or of other advisories. No dependencies were altered or warnings suppressed.

GitHub Actions run 48648676973 on `67de8c8` failed: Windows Prettier reported 18 files, and Ubuntu Rust test `existing_lock_excludes_a_canonical_alias_but_not_another_directory` failed on reacquiring the lock. The cause has not yet been established. The local working tree also contains pre-existing deletions of `.github/workflows/ci.yml` and `.github/dependabot.yml`; they were preserved. GitHub's active `main` ruleset has no named required status checks, so it does not enforce the foundation checks. These failures were corrected and the successful follow-up run is recorded below.

## CI failure analysis and local corrections

GitHub run 48648676973 failed on commit `67de8c8`; the restored workflow and Dependabot files match that commit and are currently untracked relative to HEAD.

- Ubuntu: the lock reacquisition test raced with the separate process-termination test. Linux tracing reproduced a child inheriting the locked file descriptor between `fork` and `execve`, so dropping the parent's descriptor did not yet release `flock`. The unmodified test binary failed 79 of 1,000 parallel runs under WSL and passed 100 isolated and 100 serial runs. A test-only mutex now synchronizes these two tests; production locking and all assertions remain unchanged. After the change, the integrated WSL suite passed (5 tests; one helper ignored and used by its parent), followed by 1,000 parallel passes and 25 passes with delayed `execve`. Windows workspace tests also passed (5 tests). Future tests spawning children in this binary must participate in this synchronization.
- Windows: Prettier reported 18 files, while the local checkout used LF and passed. A CRLF copy reproduces the Prettier failure. The runner log does not record its Git line-ending configuration, so CRLF checkout is the supported explanation rather than directly observed proof. Git attributes now force LF for frontend text and its EditorConfig declares LF. Local Prettier passes; a checkout simulation with `core.autocrlf=true` produced LF for checked frontend files and passed targeted formatting checks.

The focused independent review approved the changes. `cargo fmt --all -- --check` and `git diff --check` passed. The corrected GitHub run succeeded as recorded below.

## Repository-wide line endings

The repository convention is UTF-8 and LF. The general Git attribute is `* text=auto eol=lf`; binary overrides remain in place. The root EditorConfig declares UTF-8/LF, the frontend EditorConfig inherits it, and Prettier explicitly uses LF. No CRLF exception is currently required by the repository.

Prettier passed. A `core.autocrlf=true` checkout-index simulation checked all 107 tracked paths: no text file contained CRLF and binary contents matched the index. Local tracked text files were normalized without functional changes, except four existing agent TOML files in the sandbox-protected `.codex` directory; their current working copies still use CRLF, while a future checkout follows the LF attributes. No Git configuration was changed. The lock tests were not repeated. The restored GitHub files remain untracked and untouched. GitHub CI remains to run on the corrected revision.

## Final acceptance

L6.3b is complete and accepted by the owner. GitHub Actions [Foundation validation run 48660581726](https://github.com/Syht/vault-app/actions/runs/48660581726) succeeded for Windows and Ubuntu on pushed commit `d5c11c50773c442a16954310c5ba8d04f2c8a33a`. The owner approved all 12 manual Windows, WSLg and Android checks recorded above. Independent review approved the foundation and focused CI fixes.

Residual limitations remain: the `chrono` unmaintained advisory concerns an inactive lockfile entry, Gradle reports deprecated APIs before Gradle 10, WSLg is not native Linux release qualification, and automatic foreground activation is deferred to Lot 7. The main ruleset does not name required status checks. Security and confidentiality checks must be extended as new functionality is introduced.
