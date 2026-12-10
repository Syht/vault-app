# L6.3b validation record

Status: in progress; L6.3b is not yet accepted. This record distinguishes observations from outstanding checks. The application is a foundation, not functional parity.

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
