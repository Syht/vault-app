# Vault validation

This document describes the delivered Lot 6 baseline. See the [Lot 7 specification](lot7-functional-specification.md) for planned behavior and the [roadmap](roadmap.md) for delivery.

## Technical checks and evidence

Run the [development checks](development-environment.md#checks) for the candidate. Keep ordinary CI deterministic with controlled provider responses and real disposable SQLite files. Check schema/fingerprint, integrity, foreign keys, persistence and rejection without modifying incompatible files. Exercise IPC serialization and runtime permissions separately from contract generation. Run relevant native packaged scenarios when platform configuration or capabilities are involved.

Record each check with the revision, OS, WebView, ABI or device, relevant data configuration, artifact hash and outcome. Distinguish Rust fixture tests, browser screenshots with simulated IPC, packaged native IPC, and human device interaction. Reuse earlier evidence when the relevant source, configuration and environment still apply. A screenshot or compile result is insufficient evidence of an actual provider or native picker journey.

Useful checks include Unicode identity and literal search, privacy-safe diagnostics, profile A → B → A context, timed and bounded provider handling, offline snapshot confirmation, prepared cover lease behavior, atomic rollback, duplicate detection, exact ratings and means, cover precedence, and reopened Sources and Dashboard. For interface changes use the [capture tooling](../frontend/screenshots/README.md) in both themes and relevant viewport sizes.

The [Windows native validation harnesses](../frontend/native-validation/README.md) exercise packaged WebView2 IPC, library persistence, covers and Dashboard on isolated v7 candidates.

## Accepted coverage

| Coverage | Evidence |
| --- | --- |
| Foundation and local workflows | Windows, Linux/WSLg and physical Android acceptance covers startup, profiles, six media types, catalog and separate libraries, tracking and ratings, covers and Dashboard. The native lock and reproducible database acceptance checks use disposable data. |
| External discovery | The owner passed 42 joint checks across the three platforms. All six types were searched, previewed and imported through the three providers, with persistence, provenance and offline/reconnect checks. The local confirmation recipe passed on all three platforms. The four targeted Windows search retention checks passed. |
| Windows integrated candidate | Real Open Library preview, offline confirmation and edits, restart and fresh reconnect import succeeded via packaged WebView2. Verified two-profile tracking, reference protection, mean recalculation, persisted Sources, native lock, SQLite v7 integrity and preservation of an incompatible v6 copy. |
| Linux/WSLg integrated candidate | Native TVmaze offline confirmation with cover, reconnect import, Dashboard and sources, two-profile tracking/cover isolation and profile deletion passed. Packaged WSLg UI confirmed Wikidata and showed Sources. Verified path with spaces, native lock, reopen and v6 refusal without alteration. |
| Physical Android integrated candidate | Signed ARM64 APK installed and launched on Android 17. Real Wikidata search, preview and import, consumed-token rejection, restart persistence and SQLite v7 integrity passed. |

The integrated application code has passed the [Windows and Ubuntu Foundation workflow](https://github.com/Syht/vault-app/actions/runs/49397583380). Accepted integration evidence applies to equivalent sources and native configuration. WSLg results establish coverage for that environment. Native Linux desktop and Wayland qualification require separate evidence.

The autonomous integrated runs used source revision `ef3473a` with isolated recipe data and application identifiers. These hashes identify the binaries used for that evidence.

| Candidate | SHA-256 |
| --- | --- |
| Windows x64 | `23ad23712c73cf00f393a5e486a410f8674285cf9ee8f34d06fb6f843d8a8e01` |
| Linux x64 | `5549063943a32fa3a98c0f890788ed267c826eeb63f50d7214172fcc9a65ac70` |
| Android ARM64 | `db146f8daf81e75bb882c306ab93942ae96c6387c6f74b57d5ace2e255541a86` |

## Standalone candidate validation

The [Foundation run for f48567f](https://github.com/Syht/vault-app/actions/runs/49409623704) passed the frontend build, Rust formatting, Clippy, Rust tests, generated contract check and frontend lint on Windows and Ubuntu. Frontend formatting failed on both jobs and skipped frontend tests and native builds. The local Prettier correction passes the formatting check.

The standalone application sources match the integrated baseline after accounting for private Unicode normalizer renames and comments. The fixture inputs and expected keys, SQLite schema and fingerprint code, generated IPC, native configuration and dependency locks match the baseline. This supports reuse of the accepted integrated workflows.

The standalone Linux x64 build passed WSLg startup with a path containing spaces, lock contention, reopen, SQLite v7 integrity and foreign-key checks, and rejection of an incompatible v6 copy with its byte hash preserved. The fresh WSLg schema fingerprint matched the integrated Android v7 database at `aa1433fd22c481aa016edf01cdd5a3e29fdc85417fd7f688db255e4be6ec0000`.

The isolated Android ARM64 debug APK passed signature and ABI checks. Its manifest permissions matched the integrated APK after substituting its application ID. Installation and launch passed on physical Android 17 with WebView 158.0.8127.92. A read-only copy of its database passed SQLite v7 integrity and foreign-key checks.

The standard Windows x64 native build and the isolated acceptance build passed. The isolated executable initialized a v7 database that passed integrity and foreign-key checks after shutdown. The local Angular suite passed all 94 tests.

The Windows WebView2 library, Dashboard and binary cover IPC suites passed with isolated v7 data. The library runner now opens the loaded library card in the same poll that identifies it, avoiding a race during navigation. Interactive cover selection was assigned to the owner because UI Automation could not open the picker on the validation desktop.

| Standalone acceptance artifact | SHA-256 |
| --- | --- |
| Windows x64 | `8500056ca10e57f4e95d8e822cedf6513e2a2887498a63e7cbd363203780a320` |
| Linux x64 | `8677ae32b44f4c258ed61fa89f935c2c86840b0161501b2ff737aa66adaa78ca` |
| Android ARM64 debug APK | `6ad6139d5d1876a242a21452daceff63a9d4f70ad99003571ad2c46f16a226f2` |

## Reproducible native procedure

1. Build an isolated candidate using the [development environment](development-environment.md). Use a new v7 database for fresh initialization. For compatibility rejection, use a disposable copy and compare the file hash before and after the rejection. Launch a second desktop process against the same directory to verify lock contention, then close and reopen.
2. On native builds, choose one real provider journey per platform and reuse the detailed provider/type matrix when the relevant implementation remains equivalent. From Dashboard import a representative work, add progress and rating, reuse it under another profile, and verify independent state and cover fallback. Use disposable profiles to check deletion and the recalculated shared mean. Reopen to check persistence.
3. Disable network access for the entire native app, including Rust, using a scoped method or test network. Prepare the preview before disconnecting, confirm while the snapshot is valid, edit local data and restart offline. Read the stored sources, tracking and cover. Establish a cold query failure distinct from cache behavior. Reconnect and complete a live search and confirmation. A browser-only block cannot verify the native transport.
4. On physical Android exercise the platform picker, touch input, Back and activity resume. Check actual device and WebView behavior and grant debug access only to the isolated validation package. Keep desktop checks manual where native automation leaves a gap.

Build the isolated connectivity probe separately when investigating HTTPS and IPC. For desktop, run `npm --prefix frontend run tauri -- build --no-bundle --features connectivity-probe --config tauri.connectivity-probe.conf.json` with the public contact set in `VAULT_OPEN_LIBRARY_CONTACT`. Use a separate generated project for the Android probe. Confirm the probe capability stays outside ordinary application builds. Report outcome, phase, status and elapsed time without recording query contents or raw payloads.

In the isolated Android source copy with its own frontend dependencies and SDK environment, generate and build the probe with the same contact variable.

```text
npm --prefix frontend run tauri -- android init --ci --skip-targets-install --config tauri.connectivity-probe.conf.json
npm --prefix frontend run tauri -- android build --debug --apk --target aarch64 --features connectivity-probe --config tauri.connectivity-probe.conf.json
```

## Owner acceptance L6.13

The owner accepted the final standalone candidate and reported 15 of 15 manual controls passed. Windows native picker passed 2/2. Physical Android profiles and native interactions passed 6/6. Android offline confirmation, persistence and reconnect passed 7/7. This completes the native picker coverage that Windows UI Automation could not provide.

The published revision `1aca3fbd3493fa101c2ad31828f369d6c46aedb0` passed both Windows and Ubuntu Foundation jobs, including Angular tests and native builds. [Foundation run](https://github.com/Syht/vault-app/actions/runs/49415608473) · [L6.13 tracking](https://github.com/Syht/vault-app/issues/19)

## Reusable L6.13 manual checks

Use the isolated final artifacts and record the artifact SHA-256, OS or Android version, WebView version and each result. Start with disposable profiles and data. Launch the Windows executable from a disposable folder. Copy the Linux executable to a disposable directory in WSL, set its executable bit and launch it under WSLg. Install the Android APK on the physical device as a separate application.

1. **Android picker and profile isolation.** Create two local profiles and add the same series to both. Assign a shared cover, then select a different personal cover in profile A using the system picker. Cancel a second selection with Back and verify the cover stays in place. Enter season and episode, wait for autosave, then drag the rating control and release on a half step. Switch to profile B and verify shared cover fallback and independent progress and rating. Return to A and verify its saved values.
2. **Android offline and reconnect.** Prepare a live provider preview for My library. Use Back from a preview once, reopen it, disconnect both Wi-Fi and mobile data, and confirm while the preview is valid. Edit local tracking, switch the theme, background and resume the app, then restart offline. Verify the selected profile, theme, progress, Sources and Dashboard. A different uncached search must report the connection failure. Reconnect and complete a fresh live search, preview and addition.
3. **Windows picker.** Open the cover picker on the final Windows executable, cancel once, select a JPEG or PNG and verify the result after reopening. Reuse the accepted Linux/WSLg and Windows provider journeys and visual coverage for the equivalent application behavior.

Record each affected check again after a fix. Data loss, cross-profile changes, incorrect identity or provenance and failure of core local offline behavior block acceptance. A missing device or provider result leaves the corresponding check pending. The 42 provider checks and follow-up recipes remain evidence for unchanged behavior.

## Lot 6 integration review

The standalone project builds from the Angular, Rust and Tauri workspace with bundled SQLite and the documented platform prerequisites. The native application starts with local storage and requires no backend service. The integrated acceptance preserves profile isolation and transactional catalog reuse, title identity and literal search, deletion protection, tracking and exact rating averages, cover precedence, Dashboard, offline operation and provider provenance. The native boundary continues to use typed IPC, scoped permissions and structured errors. SQLite v7 keeps the schema fingerprint and refusal of incompatible data.

The independent review of `1aca3fb` against `main` at `e7d6f0c` approved the integration scope. Executable normalizer code and fixture literals match after private symbol renames. Application configuration, schema, IPC, permissions and dependency locks match the reviewed baseline. The L6.13 evidence applies to this documentation-only closure.

The Windows UI Automation picker limitation is covered by the owner's manual pass. Linux evidence covers WSLg and Android evidence covers the signed debug ARM64 APK on physical hardware. Native Linux desktop and Wayland qualification, desktop beta distribution and Android release delivery are future work. The approved identity rule can reuse identical undated titles of the same type. Revisiting that rule is tracked in [#34](https://github.com/Syht/vault-app/issues/34). Ongoing confidentiality validation of IPC and diagnostics remains tracked in [#17](https://github.com/Syht/vault-app/issues/17).

The locked Cargo and npm audit scans reported no known vulnerabilities. RustSec flagged transitive `chrono 0.4.46` as unmaintained, with no fixed version available. The pending Dependabot proposals for `tslib`, `rusqlite` and TypeScript remain separate changes requiring their own validation. [RustSec advisory](https://rustsec.org/advisories/RUSTSEC-2026-0543.html) · [tslib #50](https://github.com/Syht/vault-app/pull/50) · [rusqlite #51](https://github.com/Syht/vault-app/pull/51) · [TypeScript #52](https://github.com/Syht/vault-app/pull/52)

## L7.2.2 localization checkpoint

Run the Angular tests, lint and production build. With local Playwright Chromium installed, run `npm run screenshots -- internationalization` from the frontend directory. The scenarios use simulated IPC and cover the first launch, settings, keyboard language selection, locale persistence, draft and scroll retention, catalog filters and layout, pending discovery, and the Android-style history sequence.

Windows acceptance uses separate first-launch and populated scenarios with separate application and WebView2 data. The populated scenario uses a disposable SQLite fixture with all six media types. Android acceptance uses a separately identified ARM64 debug application. The owner passed 10 of 10 manual checks on Windows and Android, including the Android system Back behavior. Linux validation for this checkpoint is automated.

## L7.2.3 localization finalization

The owner passed 6 of 6 targeted manual checks for L7.2.3. The 10 of 10 L7.2.2 checks remain valid, for a cumulative 16 of 16. L7.2 is functionally accepted and awaits integration. The owner reported a startup error with the prefilled Windows executable. That artifact variant is retired. Future owner acceptance artifacts follow the [repository guidelines](../AGENTS.md#owner-manual-acceptance-artifacts).

Run the Angular tests, lint and production build on Windows and Ubuntu/WSL. Use the internationalization screenshot suite with simulated IPC to validate the mobile Settings entry, profile layout, language switching, draft retention and Android-style history. Capture the settings control and profile row on desktop and mobile in both themes, plus representative French creation and import forms.

Keep the L7.2.2 manual results for the previously accepted workflows. Use isolated Windows first-launch and populated candidates and a signed ARM64 Android candidate for the final changes. Verify that all three package the same frontend build. Linux coverage is automated for this delivery.
