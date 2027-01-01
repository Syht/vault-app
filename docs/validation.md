# Vault validation

This document describes the delivered Lot 6 baseline. See the [Lot 7 specification](lot7-functional-specification.md) for planned behavior and the [roadmap](roadmap.md) for delivery.

## Local platform strategy from L7.3 onward

Use Windows for routine development, test execution, static analysis and builds. Run local Linux or WSL checks for a compatibility risk specific to Linux or to investigate an observed Linux issue. Use the existing Windows and Linux GitHub Actions coverage. Validate Android when the changed functionality calls for it. Complete full qualification on native Linux, including manual acceptance, before Vault's first production release. Historical evidence retains its original platform scope.

## Technical checks and evidence

Run the [development checks](development-environment.md#checks) for the candidate. Keep ordinary CI deterministic with controlled provider responses and real disposable SQLite files. Check schema/fingerprint, integrity, foreign keys, persistence and rejection without modifying incompatible files. Exercise IPC serialization and runtime permissions separately from contract generation. Run relevant native packaged scenarios when platform configuration or capabilities are involved.

Record each check with the revision, OS, WebView, ABI or device, relevant data configuration, artifact hash and outcome. Distinguish Rust fixture tests, browser screenshots with simulated IPC, packaged native IPC, and human device interaction. Reuse earlier evidence when the relevant source, configuration and environment still apply. A screenshot or compile result is insufficient evidence of an actual provider or native picker journey.

Useful checks include Unicode identity and literal search, privacy-safe diagnostics, profile A → B → A context, timed and bounded provider handling, offline snapshot confirmation, prepared cover lease behavior, atomic rollback, duplicate detection, exact ratings and means, cover precedence, and reopened Sources and Dashboard. For interface changes use the [capture tooling](../frontend/screenshots/README.md) in both themes and relevant viewport sizes.

The [historical Windows native validation harnesses](../frontend/native-validation/README.md) exercise packaged WebView2 IPC, library persistence, covers and Dashboard on isolated v7 candidates. The v8 integration gate needs fixtures and assertions for the new DTOs, candidate decisions and progress rules.

## L7.4 model checkpoint

Use the locked workspace tests and generated-contract drift check on Windows. The SQLite tests exercise the STRICT v8 schema, contributor order, partial dates, version rejection, transaction rollback, candidate changes and profile isolation. The provider tests use controlled responses and verified snapshots. The Angular tests and browser captures cover the temporary bridge, including operations that require an L7.5 decision interface. Browser captures use simulated IPC.

The locked Windows workspace run passed 110 core tests and 20 Tauri tests with debug symbols disabled locally. The lock-owner subprocess fixture is ignored as a standalone test and exercised by its parent test. Clippy with warnings denied, Rust formatting and the TypeScript contract drift check passed. The native tests cover the wire payloads. Runtime invocation in a packaged WebView remains part of the shared integration gate.

The Windows production frontend build reached 545.63 kB against the existing 500 kB warning threshold. The standard Angular run passed all 146 tests, and ESLint and Prettier passed. The discovery, tracking and Dashboard browser suites completed across light and dark themes at desktop and mobile widths. See the [browser capture guide](../frontend/screenshots/README.md).

L7.5 must exercise the complete native flows on v8 before the shared integration PR, including reviewed writes with staged covers, profile changes during confirmation, offline import, and current library and Dashboard projections. See the [roadmap](roadmap.md) and [technical overview](technical-overview.md).

The L7.4 follow-up passed 113 core tests and 21 Tauri tests on Windows, with the same subprocess fixture ignored as a standalone test. The regression coverage checks confirmed catalog creation and editing with shared covers, rollback and retry after a failed personal cover write, refusal to apply a submitted cover on reuse, and the typed cover request. The Wikidata regression checks year precision, absent inferred status and exclusion of season-scoped episode counts. Contract drift, Clippy, Rust formatting and the simulated discovery suite passed. Independent review approved the follow-up.

## L7.6 external providers

Use the isolated Windows executable and Android APK. Check that the selected provider, metadata language and cover suggestion preference survive restart. Enter the MyAnimeList client ID and Metron API token directly in Settings, use Test connection and verify that restoring defaults preserves the credentials. Test account removal with a disposable credential.

Search through each enabled provider for an applicable media type. For paginated providers, load another page, then change provider and verify that the previous results clear while the query survives. Open a verified preview, edit a field and change the destination while offline. Confirm the title and check that retained provider fields carry attribution, edited values stay local and the saved title remains usable after an offline restart. Test a profile switch while a confirmation is open. On Film imports, check the optional Wikimedia Commons image, its credit and manual replacement. A failed image suggestion must leave confirmation available.

For TMDB, enter the API read token, select TMDB for a Film or TV series search, and check its canonical source on the saved title. Check that the attribution is visible in About in both themes. Selecting TMDB explicitly leaves the current per-type preference intact.

The final Windows executable passed the live TMDB connection test and the complete Film and TV series imports on a disposable catalog. Both records were read with persisted sources after restarting with external requests blocked for the validation process. The owner's original catalog was restored afterward. The final browser suite passed 149 tests, and the final Rust code passed 127 core tests and 23 Tauri tests, with two native opt-in tests outside the normal suite. Independent review covered the TMDB adapter, credential usage, preference migration and application attribution.

The final ARM64 APK includes TMDB and uses application ID `com.syht.vault.acceptance.l76final`. Its v2 signature was verified. The delivered file installed and started on the Android 17 emulator, then reopened the saved Wikimedia title, source and attributed JPEG after restart in airplane mode. An external search failed as expected during the offline check. The initial validation harness timed out waiting for the WebView debug target. The same APK passed with a longer startup allowance. Live authenticated provider imports were qualified on Windows.

Use `cargo test --locked -p vault-tauri --lib native_store_round_trip -- --ignored` for the targeted Windows Credential Manager and Linux Secret Service test. It writes, reads and removes a disposable entry using the application backend. Run Linux with an unlocked Secret Service collection in the current D-Bus session.

On WSL, the application round trip also passed against the persistent GNOME Keyring login collection. A separate disposable probe built with the production Linux Keyring 3.6.3 features wrote a sentinel in one isolated D-Bus session and read it in a second session after daemon restart. Both sessions unlocked the same isolated collections on disk.

The final Windows WebView2 smoke test verified the preferences and credential across restart, reset with the credential retained, credential removal, and read-only SQLite v9 integrity and foreign-key checks. The Rust suite passed 123 core and 22 Tauri tests. The targeted credential test passed in Windows Credential Manager and with an unlocked Secret Service session collection in WSL. The browser test suite passed 149 checks. The discovery captures cover both themes and desktop and mobile layouts with simulated IPC. Public endpoint checks for BnF and MangaUpdates verified connectivity. Packaged discovery and import still require their own checks.

The v2-signed ARM64 APK installed and started on the Android 17 emulator using its isolated application ID. A disposable credential and preferences survived process restart. Reset preserved the credential, removal succeeded, and a read-only copy of the isolated SQLite v9 database passed integrity and foreign-key checks.

With credentials configured locally by the owner, the isolated Windows executable passed the MyAnimeList and Metron connection checks. A live search and verified preview returned source records for MyAnimeList Anime, MyAnimeList Manga, and Metron Comics. This run stopped at preview to preserve the owner's acceptance catalog.

On disposable Windows and Android catalogs, Open Library, TVmaze, Wikidata, BnF and MangaUpdates each passed live search, verified preview, local destination change, confirmation and persisted provenance on restart. The Android emulator was switched to airplane mode for confirmation and for the restart and readback. On Windows, a separate disposable catalog confirmed and reopened the MyAnimeList anime and manga and the Metron comics with their sources. A network search failed during Windows readback as expected. The owner's original catalog was restored after the test.

The discovery captures exercise both an eligible poster thumbnail with visible credit and a result using the media-type placeholder. They use simulated IPC. Separate live Windows and Android checks used Wikidata item Q136106895, The Old Silo Farm. Vault returned a credited CC0 thumbnail, prepared the eligible cover, rebound the import locally and persisted its source, credit and licence. After restart with external requests blocked for the Windows validation process and the Android emulator in airplane mode, network search failed as expected. Both builds read back the title, its source and the attributed JPEG.

### L7.6 complementary acceptance

The owner fully accepted the final L7.6 candidate on Windows and a physical Android device, including the final API credential layout and the shared cover editor in the work creation form. The accepted flow keeps selection available during thumbnail loading, reuses downloaded images, and saves the verified cover shown in the form unless the owner replaces or removes it. No acceptance items remain open.

The preceding complementary acceptance passed 7 of 7 checks on Windows and physical Android, including MyAnimeList Anime covers.

The simulated IPC scenario holds a thumbnail response until after a different result is selected. It checks that the preview opens while the request is pending and displays the selected work's already downloaded image. The credential scenario verifies that a configured credential can show a successful connection test independently of its configuration status.

The final signed APK passed the cache reuse check on an Android emulator. A live Wikidata result supplied an attributed JPEG. With airplane mode enabled and a fresh provider request confirmed unavailable, Vault prepared the image from its native cache and saved it with its provenance. After an offline restart it read back the stored JPEG and source. The final Windows standalone passed startup and restart on an isolated SQLite v9 catalogue.

On a fresh installation, check that Film defaults to TMDB and that existing installations keep their selected provider order. Open each Settings category, verify that About presents Vault and its version above the TMDB attribution, and check that a configured credential can be tested, edited or removed. Editing can be cancelled. Failed operations keep the last known configured state visible. Verify that **Suggest covers** controls the optional image path.

Use the common-title cases and provider boundaries in the [cover diagnosis](external-providers.md#cover-follow-up-from-owner-acceptance). Verify the thumbnail appears after scrolling the result into view, and that saving a suggested cover retains its credit and source when the title is reopened offline. For Open Library, verify that selecting a specific edition binds its cover attribution to that edition. A missing image must leave the result usable and manual cover selection available.

The complementary Angular suite passed 149 tests and the Rust workspace run passed 127 Core and 23 Tauri tests. The browser capture scenarios checked the credential edit and cancel flow with simulated IPC. The first Windows live run obtained and saved covers with provenance from Open Library, TVmaze, MangaUpdates and MyAnimeList Manga. TMDB returned a thumbnail for The Matrix while the larger requested variant failed to prepare. The first MyAnimeList Anime request for Cowboy Bebop failed to read a thumbnail.

The final Windows follow-up confirmed five attributed JPEGs, from Open Library, TVmaze, TMDB (The Matrix), MyAnimeList Manga and MangaUpdates, and read all five after restart with external requests blocked. The MyAnimeList Anime thumbnail also failed on Fullmetal Alchemist: Brotherhood. Its metadata import remains qualified separately. The authenticated qualification restored the owner's original catalog.

The complementary Android APK signature was verified. The emulator imported The Hobbit, Person of Interest and 20th Century Boys through Open Library, TVmaze and MangaUpdates. Each had a credited thumbnail and a saved cover and source. All three attributed JPEGs were read after restart in airplane mode. The first harness run skipped cover preparation for the public-provider test phase. The corrected harness passed without an application change.

## L7.4 and L7.5 owner acceptance

Start from an empty, isolated installation on Windows and Android. Use two profiles for the tracking and confirmation checks. Exercise the following journeys in both interface languages.

- Create a title with a partial date, ordered contributors and a cover. Create another with the same title, compare the candidates, return to editing, then choose reuse or distinct creation. Check that reuse preserves the existing covers and tracking. Repeat an identity-changing edit and verify that an unrelated edit does not require the same review.
- Create a serialized manga or comics title with published counts and track it in both profiles. Change to an autonomous format, inspect the populated fields listed for removal and confirm. Check the library and Dashboard in both profiles, then restore Series and verify that the prior progress reappears. Check that ratings, statuses and personal covers survive.
- Check typical episode duration in minutes, variable and unknown, including restoring hidden minutes in the draft. Check a date or published-count warning and progress above a comparable total. Save the valid values and verify that the warnings do not prevent persistence.
- Combine Genre, type, title and personal status in the library. Verify the total and clear filters on both desktop and mobile. Check the layout in light and dark themes and use Android system Back during a modified draft and during a review.
- Preview a title with each existing provider. For a Wikidata title without an established format, select the required format before creation. Disconnect after a verified preview, confirm while offline, then reopen the item and inspect Sources. Also exercise a profile change during a library preview and a reviewed write with a staged cover.

The packaged Windows v8 suite is documented with the [native validation harness](../frontend/native-validation/README.md). The discovery, tracking and Dashboard browser captures exercise simulated IPC. See the [capture guide](../frontend/screenshots/README.md).

### L7.5 candidate checks

The candidate based on `661f717` with the L7.5 changes passed the locked Windows workspace suites (113 core and 21 Tauri tests), contract drift, Clippy, Rust formatting, 146 Angular tests, ESLint and Prettier. One subprocess fixture is ignored as a standalone test and exercised by its parent. The frontend build completed at 564.28 kB against the existing 500 kB warning threshold.

The standalone Windows executable was tested from disposable copies. The native L7.5 suite exercised WebView2 IPC for identity review and reuse, catalog and library Genre filters, two-profile dormancy and progress restoration, the Dashboard and persistence after restart. Read-only SQLite v8 integrity and foreign-key checks passed. A fresh copy opened the first-profile screen without forced navigation. The owner artifact starts with separate, empty storage and keeps it next to the executable.

The signed ARM64 debug APK installed and started on the Android 17 emulator with Chromium WebView 145. The native L7.5 scenario passed for identity review, Genre filtering, progress across profiles, Dashboard and restart. A read-only copy of its SQLite database passed v8, integrity and foreign-key checks. Using the three existing providers, the Android app obtained verified previews and confirmed them with airplane mode enabled. Sources were available after each write. Physical device interaction and the native cover picker remain owner acceptance checks.

| Owner artifact | SHA-256 |
| --- | --- |
| `Vault-L7.5-Windows.exe` | `90DB133E6CF0E969B9302C7F58DFE89D782948839F3B95D9462383DA59D8C89F` |
| `Vault-L7.5-Android-arm64.apk` | `F975A865D9908DD218177300D8490A52B6EF66249DED3600629AA5E907BECA7C` |

Both artifacts embed `main-UAYJNTG7.js`. The Android acceptance application ID is `com.syht.vault.acceptance.l75`. Captures in `.agent/screenshots/discovery/`, `.agent/screenshots/tracking/`, `.agent/screenshots/dashboard/` and `.agent/screenshots/l723/` use simulated IPC.

### Owner result and complementary acceptance

The owner reported 12 of 12 passed checks for the common candidate on Windows and physical Android. The approved refinements are recorded in the [functional specification](lot7-functional-specification.md#l75-owner-acceptance-follow-up). Earlier results remain the baseline for the native model, transactions and provider behavior. The complementary review focuses on layout, controls, contributor order, tab and Enter behavior, metadata visibility in an unknown-format import, and the transition from a verified preview to local identity review.

The owner then reported 8 of 8 complementary checks passed on Windows and physical Android, bringing the cumulative owner acceptance to 20 of 20. The final CSS adjustment compacts the Manage title groups and adds a 14 px gap above the confirmation message. Its targeted browser check covers desktop and mobile, in both themes, with simulated IPC. The acceptance binaries and previous qualification evidence apply to the accepted candidate before this CSS adjustment.

The complementary candidate passed 148 Angular tests, ESLint, Prettier and the production build. The startup and ergonomic smoke tests on packaged Windows WebView2 and the Android 17 emulator verified the manual Manga default, contributor addition by Enter and button, persisted order, and detail navigation and management controls. The browser suites covered filters, provider previews and Sources, contributor controls and a non-blocking field warning with simulated IPC. Independent review covered the final application changes. The bundle reached 568.71 kB against the existing 500 kB warning threshold.

The updated artifacts embed `main-CXZ3P7CE.js`. Windows uses the initially empty `vault-l75-review-data` directory next to the executable. The ARM64 APK is signed and uses `com.syht.vault.acceptance.l75review`. Both variants keep the previously accepted candidate's data separate.

| Updated owner artifact | SHA-256 |
| --- | --- |
| `Vault-L7.5-Windows.exe` | `3963CD174F80FD67D27BCDAB5047EEBBF60799FF0AA8CE834ECC1D2E6672C524` |
| `Vault-L7.5-Android-arm64.apk` | `F849E2D0477A1EB248C263D1E9990DA225EE45A76115974A7458525B26539A91` |

The four labeled boards in `.agent/screenshots/l75-ergonomics/` cover light and dark themes with four desktop or six mobile views per board. Individual full-page detail and Manga form captures are available in the same directory. The [L7.4 issue record](https://github.com/Syht/vault-app/issues/34#issuecomment-7823978562) and the [L7.5 issue record](https://github.com/Syht/vault-app/issues/59#issuecomment-7823978434) record the owner result and approved follow-up.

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

L7.2.2 Windows acceptance used separate first-launch and populated scenarios with separate application and WebView2 data. The populated scenario used a disposable SQLite fixture with all six media types. Android acceptance used a separately identified ARM64 debug application. The owner passed 10 of 10 manual checks on Windows and Android, including the Android system Back behavior. Linux validation for this checkpoint is automated.

## L7.2.3 localization finalization

The owner passed 6 of 6 targeted manual checks for L7.2.3. The 10 of 10 L7.2.2 checks remain valid, for a cumulative 16 of 16. L7.2 was integrated in [PR #68](https://github.com/Syht/vault-app/pull/68). The owner reported a startup error with the historical prefilled Windows executable. The default Windows owner acceptance artifact is one standalone executable with initially empty, isolated storage that persists across launches. Prefilled data or additional owner acceptance variants require an explicit request. Automated validation can use disposable fixtures. See the [repository guidelines](../AGENTS.md#owner-manual-acceptance-artifacts).

The L7.2.3 validation plan included Angular tests, lint and the production build on Windows and Ubuntu/WSL. The internationalization screenshot suite covered the mobile Settings entry, profile layout, language switching, draft retention and Android-style history with simulated IPC. It captured the settings control and profile row on desktop and mobile in both themes, plus representative French creation and import forms.

The L7.2.2 manual results remain evidence for the previously accepted workflows. The L7.2.3 acceptance plan used isolated Windows first-launch and populated candidates and a signed ARM64 Android candidate from the same frontend build. Linux coverage for L7.2 was automated.

## L7.3 appearance and unsaved title changes

Run the Angular tests, lint, formatting check and production build locally on Windows. With local Playwright Chromium installed, run `npm run screenshots -- appearance` and `npm run screenshots -- internationalization` from the frontend directory. The appearance suite checks selected text and control contrast across all twenty palette and luminosity combinations and produces a comparison board and representative layouts. The internationalization suite also exercises preserving drafts across Settings, refusing and accepting discard, and the compact Settings history across resizing and Android-style Back. Both browser suites use simulated IPC.

On the owner acceptance builds, use initially empty, isolated storage. Verify that an explicit mode and palette survive an offline restart and that System follows host appearance. Change mode and palette during creation, then return to the same draft. Check that the quick toggle retains the palette, and that appearance reset preserves language and grid/list. Check the drawer and sidebar at the intended widths and with long forms. Exercise manual and provider creation and editing an existing title. Test navigation, Profile, Cancel and physical Android Back with an untouched draft, a changed draft, restored values and a successfully saved form. Check the confirmation in English and French and verify that declining leaves the draft and its provider context available. Approve the palette colors and sidebar dimensions before integration.

The L7.3 candidate passed 147 Angular tests on Windows, lint, formatting and the production build. The initial bundle was 537.54 kB against the 500 kB warning threshold. The appearance, internationalization and provider discovery browser suites passed with simulated IPC. The independent review approved the candidate after corrections for a cover being prepared and Settings history across Android rotation.

The owner artifacts both embed `main-EBQAOLFU.js` and `styles-6Z5SUDVS.css`. The standalone Windows x64 executable passed two native WebView2 launches, persisted an explicit theme in the isolated test WebView and left the acceptance database empty with successful SQLite integrity and foreign-key checks. The ARM64 debug APK passed signature verification, installation and a cold launch on a physical Android 17 device, with an empty profile list in System and Indigo.

Before the local platform strategy changed, Ubuntu WSL passed the 147 Angular tests, lint and the build for the same frontend. A native WSLg/X11 run confirmed appearance changes and reset, draft continuation and discard, and persistence across restart. The harness ended at an assertion expecting a detail screen after Cancel returned to the catalog as designed. Its read-only SQLite checks were not reached. These results remain evidence for the checks actually completed.

### L7.3 owner acceptance and final visual refinement

The owner passed 16 of 16 controls on Windows and physical Android, including all twenty palette and brightness combinations, preference persistence and draft protection. The owner confirmed that opening Settings with the gear keeps the draft intact and needs no discard confirmation.

The complementary review checklist covers the circular swatches and two-line profile name in the sidebar. Verify the selected palette name and marker, keyboard navigation, swatch names on desktop hover and through assistive technology, and the 44 × 44 px minimum target. On desktop check a row of ten when width permits. On mobile check two rows of five at 320 px in both modes. Verify that long sidebar names use at most two lines and that the full profile name is available in profile management and the link's accessible name. The 16 earlier checks remain accepted for behavior outside this refinement.

The final visual candidate passed 13 targeted Angular tests on Windows, lint, formatting and the production build. Playwright with simulated IPC checked all twenty palette and brightness combinations, six layouts including both modes at 320 px, and the long profile name. The independent review approved the refinement. The Windows executable passed two native launches with an empty profile list. The executable and the signed ARM64 APK embed the same frontend. The Android device was unavailable during the automated follow-up. The owner subsequently confirmed the updated APK starts on physical Android.

The complementary owner review passed 4 of 4 checks:

- Windows palette selector.
- Windows long sidebar profile name.
- Updated APK startup and palette selector on physical Android.
- Long sidebar profile name on physical Android.

The owner approved the final visuals and reported no anomalies. Cumulative owner acceptance is 20 of 20 checks. L7.3 is functionally accepted. Integration into `main` is pending an authorized pull request and successful CI on the integration candidate.

## L7.7 offline backups and portable restoration

The SQLite integration fixtures round-trip all six catalog types, multiple profiles, dormant tracking, shared and personal JPEG bytes, external references and attribution. They also verify that changes after preview invalidate the operation, safety publication failure preserves the destination, a forced SQL error during replacement rolls back, daily retention preserves manual and safety copies, and recovery leaves the damaged database and its sidecars in place.

On Windows, the isolated standalone application created a manual backup, skipped a second daily backup for unchanged data, required typed confirmation for overlapping profiles and created a verified safety copy before restore. The startup recovery window restored an Android-produced archive from its local inventory, preserved the damaged SQLite file by hash and reopened the replacement. Windows native external picker automation could not select the dialog in the available desktop session. On Android, the isolated ARM64 build imported the Windows-produced file offline before creating a profile, exported through the system document picker with readback verification and recovered from an external file while preserving the damaged database. The recovered Android data reopened offline.

The final signed ARM64 APK also restored a private manual backup on the Android emulator after an intentionally damaged active database. The test verified that the damaged database stayed byte-identical and that Vault reopened the replacement in airplane mode.

Ubuntu WSL ran the targeted portability core suite. The browser suite captured the first-launch import, settings and recovery at desktop and mobile widths in both themes with simulated IPC. Browser captures do not establish native storage or picker behavior. The independent review found no concrete defects in the diff against `2c6717a` and requested native qualification before acceptance.

The integrated Windows worktree passed 137 core and 23 Tauri tests, with two Tauri tests ignored, and 154 Angular tests. Strict Clippy, Rust formatting, IPC contract drift, ESLint, Prettier and the packaged Windows build passed. The Angular build retains its initial-bundle budget warning. The isolated Windows EXE and Android v2-signed ARM64 APK are in `.agent/artifacts/l77/`. GitHub Actions and owner acceptance remain pending.

The ergonomics follow-up combines language and appearance under General. The portability capture suite covers the welcome action, import preview, recovery, General and backup settings at desktop and mobile widths in French and English and both themes. Its simulated IPC checks welcome confirmation blocking, backup action labels and the distinct inputs to current-data export and saved-backup export. The native inventory regression checks newest-first ordering across backup kinds.

The standalone lock-owner subprocess fixture is ignored because its parent test starts and exercises it. The standalone credentials smoke test is ignored by default because it needs the OS credentials backend and writes a disposable entry there.

On the refreshed Windows candidate, native backup creation, daily change detection, typed restore, safety publication and recovery reopening passed. The final frontend passed 154 tests, ESLint and Prettier. The targeted Rust portability suite passed 11 tests, and workspace Clippy passed with warnings denied.

The refreshed Windows EXE and Android v2-signed ARM64 APK embed `main-5TJ6YLKS.js` and are available in `.agent/artifacts/l77-final/`. On the final Android APK, the offline recovery preview reported the selected external document's display name, the original damaged SQLite file kept its hash and the recovered installation reopened on the emulator.

The final Android native export check created a saved backup, added a profile, then exported the saved copy and the current data through the system picker in airplane mode. The saved export excluded the new profile and the current export included it.

### L7.7 owner acceptance

The owner accepted the final candidate at `fbaaba8` after reviewing all affected interfaces and completing the remaining manual scenarios on Windows and a physical Android device. The owner reported no anomalies. This completes the Windows external picker and physical Android acceptance coverage.

Targeted Linux core tests passed under Ubuntu WSL. Native Linux file picker qualification remains an explicit follow-up outside the L7.7 acceptance gate.

## L7.8 desktop lifecycle

The Windows standalone candidate on an isolated installation restored the original minimized window and brought it to the foreground on a second launch. Another launch while the window was open exited with the original instance still running. Native tests verified saved normal bounds, maximized reopening, a reachable fallback for coordinates outside all monitors, an ordinary reopen after minimizing, and process termination after closing the window. A second launch also restored and focused the recovery window while preserving the original damaged SQLite bytes.

The L7.7 native Windows regression covered manual backup, daily change detection, typed restore, safety backup, startup recovery and reopening the replacement database. The desktop geometry unit tests cover mixed-scale resizing and negative monitor coordinates, as well as replacement of the preferences file and unreadable content fallback. The frontend is unchanged and its 154 tests, ESLint and Prettier passed on this candidate.

On Ubuntu under WSLg/XWayland, Vault owned its D-Bus service and a second launch exited successfully while the original window remained active. An X11 close request terminated the process and saved the geometry. The reopened client area measured 760 × 540. WSLg did not expose a minimized state to the X11 test, and exact outer-position restoration was not established under its compositor. Physical mixed-DPI displays and other Linux compositors remain manual qualification items.

The v2-signed ARM64 acceptance APK passed first-launch external import in airplane mode, Home and resume, private manual backup, and cold reopen on the emulator. It also recovered from an external .vault file while preserving the deliberately damaged database hash, then reopened the replacement. The Single Instance plugin is absent from the Android dependency graph.

The additional Windows test uncovered a resize transition that could replace normal bounds with maximized bounds. The corrected Windows binary passed maximize, close, reopen and unmaximize with the original bounds, and started and closed successfully with an invalid preference and with a directory blocking preference replacement. The independent follow-up review approved the correction. The Windows-only change leaves the Linux and Android runtime evidence applicable.

Qualification totals are 138 core, 26 Tauri and 154 Angular tests passed. The Tauri count was confirmed on the corrected sources. The two ignored Tauri cases are the lock-owner child fixture exercised by its parent and the opt-in OS credential store smoke test. The tests cover storage lock exclusion and worker shutdown with accepted writes. Workspace Clippy and the generated IPC contract check passed.

### L7.8 owner acceptance

The owner accepted the candidate recorded in `0247333` after passing all nine manual checks, with no anomalies or usability feedback.

- Windows single instance (2/2): second launch, and restoration and foreground activation.
- Windows geometry and lifecycle (4/4): remembered window geometry, remembered maximization, recovery after disconnecting the second display, and complete process exit.
- Physical Android (3/3): offline import, return to the foreground, and data persistence.

Full qualification on a native Linux desktop remains a follow-up before the first public distribution. It includes restoring and activating a minimized window and verifying its position after restart. The WSLg evidence above remains limited to that environment. This follow-up does not block L7.8 integration.

## L7.9 cross-cutting ergonomics

### Initial candidate qualification

The L7.9 review starts from `9e1ff85` and follows the owner decisions in the [functional specification](lot7-functional-specification.md#l79-owner-approved-ergonomics). Windows frontend validation uses Node 26.15.0. The Angular suite passed 154 tests, ESLint and Prettier passed, and the production bundle was reproducible with `main-RKH4BZ42.js` and `styles-2HNRIH6G.css`. The initial bundle totals 630.09 kB against the existing 500 kB warning budget.

Rustfmt, strict Clippy, workspace tests (138 Core and 26 Tauri passed, two Tauri tests ignored), and the IPC contract drift check passed on Windows. The independent review found no actionable issue in the application diff.

Browser scenarios with simulated IPC covered catalog and profiles, responsive layouts, successive creation, library, tracking, covers, Dashboard, discovery, appearance, localization and portability in French and English. Targeted French captures exercised manual creation for all six media types, detail shortcuts, an import preview, and mixed-cover grids at 320, 390 and 1,440 CSS pixels. At 320 pixels the grid kept two columns with the same portrait height for a cover and a placeholder, and an operable 44-pixel quick-add control. The scenarios also verify the catalog-to-detail focus, the filtered return, and focus restoration when cancelling a backup preview.

The local before-and-after boards are under `.agent/screenshots/l79/comparatifs/`. The final artifacts supersede the initial binaries. The initial manual procedure is in `.agent/artifacts/l79/recette-manuelle.md`. Browser evidence uses simulated IPC. GitHub Actions remains part of integration.

Windows WebView2 and the Android 17 emulator both loaded the packaged bundle and passed real first launch, successive creation, shared edit, keyboard focus and return, manual backup inspection and cancellation, and persistence after a cold launch. Windows also restored a test backup from recovery, reopened the restored installation and preserved the hash of the damaged database. Native cover selection and live provider requests were outside these candidate checks. The owner's physical Android results are recorded below.

The standalone Windows executable uses `vault-l79-data` beside the executable and the APK uses `com.syht.vault.acceptance.l79`. Both start with isolated storage. The ARM64 APK uses the Android debug signing key and passed APK Signature Scheme v2 verification. The local frontend checks used npm 11.21.3 with the installed locked dependency set. CI uses npm 12.2.3 and retains Ubuntu coverage.

### L7.9 final visual refinements

The owner passed all five manual scenarios on Windows and physical Android for the preceding candidate and then requested the final form alignment, cover presentation and default scope, and compact title management rows. The final implementation changes the frontend. The preceding Rust, contract and Windows recovery evidence remains applicable to the unchanged paths.

The current frontend passed 155 Angular tests, ESLint, Prettier, and the production build. The initial bundle retains its budget warning at 631.82 kB. Targeted Playwright scenarios with simulated IPC covered capture suites for creation, editing, import, covers, library, ergonomics and responsive layouts. French and English probes checked desktop alignment and mobile field order at 1,440, 390 and 320 CSS pixels, the default shared cover, provider caption and disabled personal option for a provider image, and all three title management states across both themes and multiple palettes. The independent review found no actionable issue.

The final standalone Windows EXE and v2-signed ARM64 debug APK both loaded `main-UVNBJRNX.js`. Real IPC and SQLite on Windows and the Android 17 emulator verified all three title management states, the blocked deletion focus, personal removal preserving the catalog title, and confirmed deletion of the disposable title after removal of its final library association. Installing the final APK as an update preserved the previously seeded profile. The final candidate retains the same acceptance storage identifiers. The automated native checks used disposable data. The owner exercised native cover selection in the final manual recipe, and the final candidate's live provider coverage remains limited to the owner-reported recipe result.

The targeted boards are `.agent/screenshots/l79/finitions/gestion.png` and `.agent/screenshots/l79/finitions/formulaires-et-couverture.png`. Artifacts, SHA-256 checksums and the short final owner recipe are in `.agent/artifacts/l79-final/`.

### L7.9 final owner acceptance

The owner accepted the final Windows standalone executable and signed ARM64 APK after passing all five initial scenarios and all three final scenarios across Windows and physical Android (eight scenarios total). The final recipe covered form layout across creation, editing and import review, cover presentation and shared/personal scope, and the three title-management states. The owner reported no functional or ergonomic defects and no remaining feedback.

| Accepted artifact | SHA-256 |
| --- | --- |
| `Vault-L7.9-Windows.exe` | `F3DE7E2E270356ED59774327F1859CA9D9A458A862DE40D5654B8E0E81FC3738` |
| `Vault-L7.9-Android-arm64.apk` | `E45EBD923DC745BEBF05C67575AEBC8E7F967BDE55512CCFB86CD064D384F3B2` |

The accepted application diff is on `feature/ux-refinement`, based on `9e1ff85`. The accepted candidate was integrated through [PR #74](https://github.com/Syht/vault-app/pull/74) at `d8cdedd`. The initial bundle budget warning, the opt-in credential store smoke test, and the previously recorded platform limits remain documented above. Full native Linux qualification, including minimized-window activation and position restoration, remains due before first public distribution. L7.10 implementation and qualification were subsequently authorized.

## L7.10 integrated qualification

Candidate baseline: `8da4420` plus the L7.10 finishing diff on `feature/lot7-final-qualification`. The [final owner acceptance](#l710-final-owner-acceptance) records the disposition of the integrated candidate and subsequent visual refinements.

Windows development checks passed on the candidate: 155 Angular tests, ESLint, Prettier, and the production frontend build. The existing initial bundle warning remains (637.98 kB against the 500 kB threshold). Rustfmt, strict Clippy, generated IPC drift and workspace tests passed for the same Rust sources (138 Core and 26 Tauri tests, two ignored). The Tauri contract build retains known ts-rs serde-attribute warnings. The ignored tests remain the subprocess fixture and opt-in native credential store test.

Browser checks with simulated IPC covered catalog and profiles, layout and filters, repeated creation, personal library and tracking, covers, Dashboard, external discovery, language switching, portable import and recovery. Final reruns covered the affected rating, appearance, discovery and library workflows. The rating check holds and moves the pointer through a half-step, verifies that the numeric value and slider ARIA value follow the stars, and cancels without saving. The appearance suite checks all twenty palette and brightness combinations. French desktop and mobile captures of About and the rating preview are under `.agent/screenshots/l710/`. Targeted independent reviews found no actionable issue in the finishing diff or in the preview and notice-loading corrections.

The native Linux target passed a locked Tauri backend check under Ubuntu WSL. This is compilation evidence. Native desktop Linux lifecycle and manual acceptance remain due before the first public distribution.

Earlier native evidence remains applicable to unchanged paths, including the complete provider matrix and credential behavior in L7.6, offline exchange in L7.7, native lifecycle in L7.8, and Windows and physical Android owner acceptance in L7.9 (eight scenarios total). The final manual recipe targets remaining integration risks and the finishing work. No public release is part of Lot 7.

The final Windows standalone loaded `main-PVTLMKW3.js` on WebView2 with isolated storage. Native checks passed first launch, successive creation, editing, all six media types with tracking, profile isolation, keyboard return to the originating list, mouse rating preview and commit, About diagnostic copy and bundled notice access, manual backup preview and cancellation, and persistence after a cold launch. A recovery test restored a local archive and preserved the deliberately damaged SQLite file byte-for-byte. A second launch preserved the original window and exited successfully. Live TVmaze search, verified preview, import and Sources passed in the same Windows candidate.

The signed ARM64 debug APK loaded the same bundle on the Android 17 emulator. Native checks passed first launch, all six types with tracking and profile isolation, edit, successive creation, return navigation, touch rating preview and commit, About diagnostic copying and notice access, manual backup inspection, Home/resume and cold restart. Live TVmaze search, preview, confirmation and Sources passed after retrying the reported preview-in-use condition while the cover was prepared. An earlier fixed ADB port was unavailable; the qualification used a dynamic loopback forward. These are emulator results. Native cover picker and cross-platform transfer on the final acceptance artifacts remain part of the manual recipe; prior provider and exchange regressions are retained as evidence for unchanged behavior. GitHub Actions remains part of integration.

| Candidate artifact | SHA-256 |
| --- | --- |
| `Vault-L7.10-Windows.exe` | `A699293280C784CC69D2A811AF2BE34902D16C07BA624EBE4BE0BBE1A70F38F4` |
| `Vault-L7.10-Android-arm64.apk` | `1CDC39A793AED4919C98233C1327322A1747DDE3BED4279C293AEDF79F621CCF` |

The Windows candidate uses `vault-l710-data` beside the executable and the APK uses `com.syht.vault.acceptance.l710`. APK Signature Scheme v2 and the ARM64 ABI were verified. The artifacts and owner recipe are in `.agent/artifacts/l710/`.

### L7.10 integrated owner recipe

The owner passed 9/9 on Windows and physical Android, including data exchange between the platforms. TVmaze import and cover retrieval passed. The Welcome illustration displayed in real use; the issue seen in an automated capture was not reproducible. These results apply to the integrated artifacts above.

### L7.10 targeted follow-up

Native selects use the same light/dark chevron across catalog filters and forms, tracking, discovery, provider settings and backup retention. The native control and its forced-colors appearance remain available. In the packaged follow-up, About placed the existing Welcome asset below the credits and licence notices. Android's adaptive launcher resource insets the existing foreground 20% per side; the Windows icon is unchanged.

Targeted verification passed 155 Angular tests, ESLint, Prettier, the production build and the catalog/profile, tracking, discovery, portability and appearance browser suites. The French Chromium probe verified chevron, padding and no horizontal overflow in representative catalog, library, discovery and Settings views in both themes. It also checked forced-colors fallback, keyboard retention and the decoded About illustration. Windows WebView2 verified the packaged version, provider and retention selects and the actual About image. The initial bundle warning remains at 637.54 kB. Earlier integrated evidence remains applicable to the unchanged workflows.

The updated Android 17 emulator install passed the same packaged select and About checks. The signed ARM64 APK contains the adaptive inset, with all 15 launcher bitmaps byte-identical to the integrated APK. The system App Info capture shows the full logo inside the circular mask. The French Chromium boards and native Android before/after evidence are in `.agent/screenshots/l710-final/`.

| Updated 0.1.0 artifact | SHA-256 |
| --- | --- |
| `Vault-L7.10-Windows.exe` | `6A0154745D42D37D868392F2E47E5177DE7A73B0873F59A1C80A56E04584815B` |
| `Vault-L7.10-Android-arm64.apk` | `3BB6C0B108C4D5827D7F9E3980D4F5BDE6852253E322B7CD15A1C8455AFFCB80` |

Both corrected artifacts load `main-65NBRA7H.js`. The updated APK keeps the acceptance ID and v2 signature. The artifacts and targeted owner recipe are in `.agent/artifacts/l710-final/`.

The final About layout places the existing illustration beside the heading and Vault identity, with the description spanning the section below. On desktop, the illustration grows to 416 px at a 1440 px viewport, aligns with the bottom of the identity block, and sits outside the header flow. The desktop layout was checked at seven widths from 721 to 1440 px without unintended overlap or horizontal overflow.

The final mobile-only adjustment enlarges the illustration to 245 px at a 390 px viewport and 164 px at 320 px. Chromium with simulated IPC confirmed unchanged header and content positions, with no overlap or horizontal overflow at eight widths from 320 to 720 px. The desktop geometry at 1440 px matched the preceding check. The mobile French dark-mode capture at 390 × 844 is in `.agent/screenshots/l710-about-position/`, alongside the existing desktop capture. The native artifacts above predate these layout adjustments.

### L7.10 final owner acceptance

The owner accepted Vault `0.1.0` for [L7.10 (#62)](https://github.com/Syht/vault-app/issues/62) with no outstanding feedback. The integrated recipe passed 9/9 on Windows and physical Android, including cross-platform data exchange. The owner also accepted the unified select chevrons, the corrected Android launcher icon and the final About illustration on desktop and mobile. The final graphical changes were accepted from captures with simulated IPC, with native launcher evidence from the packaged follow-up described above. No native artifacts were rebuilt for the final About layouts. Each set of binaries and fingerprints retains the qualification scope recorded above.

Existing warnings, ignored tests and platform limits remain applicable. Full native Linux desktop qualification, including manual acceptance, remains due before the first public distribution. [PR #81](https://github.com/Syht/vault-app/pull/81) integrated Lot 7 into `main` at `faec2fa` with successful Windows and Linux CI. The `v0.1.0` tag points to that integration commit.

## L8.1 — Shared data foundation

The [approved L8.1 design](lot8-data-foundation.md) applies from SQLite schema 10 and portable format v2. The version of the application remains 0.2.0. Schema 9 is recovered through a portable archive into a new database. The old database remains in place.

The automated fixture `crates/vault-core/src/profiles/tests/fixtures/vault-0.1.0.vault` was produced by the actual writer at `v0.1.0` (`faec2fa`) using synthetic data. It has two profiles with separate tracking for one film, the six media types, historical literary series, film saga and comics cycle, two covers and provider attribution. The archive is also used to verify re-export to v2 and strict rejection of invalid relationships and metadata. The v2 round trip adds same-name sagas, ordered cross-media membership, comments, collections and independent sort preferences. Transaction and fingerprint tests cover a mid-restore failure, safety backup verification and changes to each new aggregate.

The initial implementation at `ec0e1ee` passed 145 core tests and 26 Tauri tests on Windows. The opt-in credential-store test and the lock-owner subprocess fixture were ignored as standalone tests. Strict Clippy, Rust formatting and generated TypeScript contract checks passed. Frontend ESLint, Prettier and all 155 Angular tests passed with the installed Node 24.22.1 and npm 11.19.1. CI uses its workflow-pinned toolchain. The platform build reports the existing Angular initial-bundle budget warning at 639.89 kB against 500 kB. Existing ts-rs attribute warnings remain.

The independent reviewer examined the persistence and compatibility diff and the saved-backup re-export. The reviewer found a missing branch for current-installation export in the first re-export diff, then confirmed it was restored.

### Initial native qualification and artifacts

The isolated standalone executable opens with an empty profile list via real WebView2 IPC and reports 0.2.0. Against a genuine SQLite schema 9 database created from the tagged 0.1.0 code, startup reports incompatibility and the database SHA-256 is identical before and after the launch. Automated testing already covers restoration into a new database. The initial local WebView2 automation did not complete the Windows restore and external picker checks. The owner exercised the native paths during the recipes below.

On the Android 17 emulator, the signed ARM64 APK restored the genuine 0.1.0 archive from the recovery screen via native IPC, reopened with two profiles and saved a v2 archive. The original SQLite 9 file retained its SHA-256. A second native backup captured a saga with two ordered works, a multiline comment, a collection and membership, and a library sort preference. Both v2 archives preserve the legacy logical data and JPEG blocks. This emulator run did not exercise the bidirectional transfer on physical Android. See the initial owner result below.

The initial artifacts were reused after comparing the build copy with the integration diff. The acceptance builds use a dedicated identifier, with Windows data in `vault-l81-data` beside the executable and Android package `com.syht.vault.acceptance.l81`. The Android APK contains the verified ARM64 library with debug symbols removed. The isolated copy also contains a later test-only fixture producer outside the integration diff. No application behavior changes were made at handoff. No deviations from the approved persistence design were identified.

| Artifact | SHA-256 |
| --- | --- |
| `Vault-0.2.0-L8.1.exe` | `28d37b4bc8fdc8dec587ae0ce161cefbe789fd399962fee1e620038473945f6a` |
| `Vault-0.2.0-L8.1-arm64.apk` | `1fde5883271987a021a91e9967a8d3f357ec07952c1647c178025cec4ae09b0b` |
| `fixtures/vault-0.1.0.vault` | `f8298193dd958724e6ee2d7c65aa543a2c31229dcad208813ea752a346fd49e3` |
| `fixtures/vault-0.1.0.sqlite3` | `f9684994d7b70ec7adb8c0e47d429452db51de8e0eef65c491eb99e10fd9577f` |
| `fixtures/android-recovery-v2.vault` | `2e315c85d75d6f05782ea4511c88b8cf1856319ecd013d668acb402799547df8` |
| `fixtures/android-foundation-v2.vault` | `976bba422aff4253db44a24ea38294fdbb2a780ffa2a436a0bfa6ec8de005608` |

### Initial owner result and fixture defect

Initial owner acceptance reached **2/3**. The Windows recovery fixture failed on Catalog and My Library after restore, even though the Dashboard showed one finished film for Beta. Windows → physical Android and physical Android → Windows passed with the owner's valid 0.1.0 data. Those transfer results apply to the previously tested candidate and data.

The original synthetic fixture inserted `volume = 3` directly into Beta's film tracking row. A volume position is valid for comics. The insert bypassed Rust's type-specific tracking validation. SQLite checks the shape and numeric range of tracking positions, and the previous archive preparation inserted them without checking the work's media type. All three original kit archives contained the same invalid row. The original fixture test compared captured data and counts without selecting Beta and reading the restored lists. The Dashboard counts finished entries via grouped SQL and only loads work cards for in-progress entries. Both lists decode the film's tracking and mapped the invalid position to the generic internal error.

The failing case was reproduced in Rust before the fix. Archive preparation now shares the tracking-position decoder used by live reads and rejects invalid media/position combinations in both v1 and v2 before a destination can be replaced. A dormant position valid for the media type survives a format change and remains portable. The corrected synthetic v1 data was restored and exported by the genuine 0.1.0 code. Tests verify the original v1 rejection, the equivalent v2 rejection, actual Catalog and My Library queries as Beta after valid restoration, and the v2 round trip with valid dormant tracking.

The corrected revision at `296063c` passed all 146 core tests, strict Clippy for the core crate, formatting, and the diff check. The regenerated v2 fixtures were produced and read back with the corrected build. The v1-derived v2 retains the same logical data and JPEG blocks.

The original fixture is retained in the test suite as `invalid-film-progress-v1.vault`; the original kit archives are retained as reproduction evidence under `.agent/tmp/l81-invalid/`. The prior frontend and IPC checks are applicable to their unchanged code. The owner transfer successes are recorded above. The follow-up review found no concrete defect in the corrected tracking validation; qualification remains tied to the corrected build.

### Corrected native candidates

Both candidates were rebuilt from the corrected sources with isolated acceptance storage. The Windows executable initialized an empty SQLite 10 database and passed its integrity check. APK Signature Scheme v2 and the ARM64 ABI were verified. The corrected package installed on the Android 17 emulator and initialized isolated storage. The owner subsequently verified the affected paths with these packages in the complementary recipe below.

| Corrected artifact in `.agent/artifacts/l81-fix/` | SHA-256 |
| --- | --- |
| `Vault-0.2.0-L8.1-fix.exe` | `49fef6e44e351a3c657d9c6ba9dff65f3743bc53f403de4a61c1d21591bed590` |
| `Vault-0.2.0-L8.1-fix-arm64.apk` | `55670b3e5c042054798ce81ef4ddcc1aaf26bd4af709d1b804ed80222f7d6f7d` |
| `fixtures/vault-0.1.0.sqlite3` | `0010bf6fc533128308c27ad8bc2fe46e8d769989ef8507dd49adcda865507055` |
| `fixtures/vault-0.1.0.vault` | `02af47b87156a40ddcedf9de35bec6255ab9bb51da4c83067d1da9167a3caad2` |
| `fixtures/recovered-v2.vault` | `c50437c9f5e1f22ea84ba0144366e84b1ef8a36a49525775fc07ed2db255fc9d` |
| `fixtures/foundation-v2.vault` | `aaeea92ec2668c9522ff0e17e78e302c14030185f636f342be697322f9073218` |

### Complementary owner recipe

Use the corrected acceptance builds and `fixtures/vault-0.1.0.sqlite3` and `fixtures/vault-0.1.0.vault` from `.agent/artifacts/l81-fix/`. Use a fresh Windows folder to avoid the previous disposable installation.

1. Copy the corrected legacy database into `vault-l81-fix-data/vault.sqlite3` next to the executable and record its SHA-256. Start Vault, restore the corrected v1 archive from the recovery screen, then reopen. Verify that the old database hash is unchanged.
2. Select Beta. Verify six works in Catalog, one finished film in My Library with rating 7.5/10, and the shared and personal covers. Select Alpha and verify the same film has an in-progress status and a rating of 4/10. Reopen to check persistence.
3. Export the corrected Windows installation, import the v2 file on the corrected Android acceptance app and open Beta's library. Use `fixtures/recovered-v2.vault` as a known valid v2 input and `fixtures/foundation-v2.vault` if checking a v2 archive with the new relations. Confirm the original failing archive is rejected if checking the error case.

### Final owner acceptance

The owner completed the complementary recipe with the corrected kit and confirmed that Windows recovery and post-restore browsing now work. The initial result was 2/3. Both directional transfers on the initial candidate with the owner's valid 0.1.0 data remain accepted. The successful follow-up on the corrected candidate resolves the remaining check, bringing final owner acceptance to **3/3**.

The documentation closeout reuses the initial platform and frontend evidence and the targeted validation of the corrected candidate. No application changes, rebuilds or test reruns were required for this closeout. L8.1 is ready for its independent integration PR and the required CI checks.

## L8.2 — Advanced catalog and library ordering

The initial browser review candidate used the [approved ordering rules](lot8-data-foundation.md#tris-et-index). Angular edited a temporary draft in a native HTML dialog with Apply and Cancel, and exposed quick inversion, removal and reset. Reordering used explicit Up and Down buttons. Saved criteria unavailable under the current media-type filter stay in the dialog and disappear from the active summary until the filter is compatible.

On Windows, the workspace run passed 149 core and 26 Tauri tests, with two Tauri tests ignored by design. The final core run passed 150 tests after adding the all-media criterion and status sequence check. Core integration tests query returned items in both views and cover mixed directions, filter and search composition, pagination, partial-date precision, zero and missing counts, variable duration, contributor order, rating precision, and separate profile and view preferences. The portable v2 regression verifies that restored preferences govern the actual catalog and library results. Angular passed 155 tests. Strict Clippy, rustfmt, generated contract drift, ESLint and Prettier passed. The frontend build retains the existing initial-bundle budget warning at 653.10 kB against 500 kB.

An in-memory SQLite plan check used 2,400 works across six media types and 5,400 tracking rows across three profiles. Default ordering used the catalog title index. The sampled advanced plans used the existing tracking and contributor indexes and a temporary B-tree for ordering, with select timings of about 6.3 ms for the date/rating search and 1.1 ms for the filtered library sort across ten warm executions. These are local samples with synthetic data. No schema or index change was needed.

The independent reviewer found no concrete defects in the inspected diff and conditioned the recommendation on qualification and visual acceptance. The versioned Chromium ordering suite exercises keyboard reordering, touch, cancellation without writes, quick actions, restored simulated preferences, independent views and criteria that become inactive after filtering. Chromium uses simulated IPC. The revised capture set is described below.

### L8.2 graphical follow-up

The owner approved moving Sort into the result toolbar, compacting and shortening the active chips, and keeping global reset in the modal. The revised modal uses directional arrows, reorder chevrons and the shared select styles. At narrow widths the heading keeps its words intact, the add action can wrap and search uses a shorter placeholder.

The rectangular mobile overlay reproduced immediately after a Chromium touch interaction on the original button and cleared after 500 ms. Moving the mouse away alone did not clear it. The revised controls suppress Chromium's transient tap highlight while keeping keyboard focus and pressed feedback.

The corrected frontend build and 54 targeted Catalog tests passed for the changes in `e8d8dfd`. The Chromium suite with simulated IPC verified keyboard focus, touch activation, toolbar stability, chip and dialog commands, cancellation without writes, modal-only reset, the shared select chevron and horizontal fit at all three viewport sizes. The eight French Indigo captures in `.agent/screenshots/l82/` replace the initial review set. The frontend build reports 656.51 kB against the existing 500 kB initial bundle warning.

The second owner review accepted 11/12 checks. The final adjustment in `05dbbab` places the direction arrow before each criterion number and keeps the number next to the label. Reorder and removal controls remain grouped on the right and wrap below at narrow widths. The frontend build and Chromium ordering suite passed with simulated IPC. The suite checked the relative control positions and horizontal fit at 320 px, plus keyboard and touch interactions. Only the two dark Indigo modal captures at 1440 × 960 and 390 × 844 were refreshed.

### L8.2 integration acceptance

The owner accepted the final graphical candidate at **12/12** and accepted the earlier automated qualification within its recorded scope. On application revision `05dbbab`, the Rust, SQLite and IPC evidence from the initial implementation in `6890452` remains applicable. Both follow-up commits leave those paths and the generated contracts untouched. The initial Angular suite covers the implementation baseline, the targeted Catalog run covers the toolbar and dialog changes in `e8d8dfd`, and the final build and Chromium run cover the last template and layout change. Chromium uses simulated IPC throughout.

The independent review found no concrete defects in the initial implementation diff. Its findings remain applicable to the unchanged core and IPC paths. The subsequent frontend changes are covered by the targeted checks and owner visual acceptance above. Closeout reused this evidence and checked the Git diff for whitespace errors.

L8.2 is accepted for an independent integration PR into `main`. Integration still requires successful GitHub Actions checks and owner merge authorization. The individual L8.2 native qualification was canceled. Native Windows and Android qualification, including the owner's manual recipe for L8.2, is due at integrated Lot 8 acceptance after L8.3 and L8.4.

## L8.3 — Cross-media sagas

The feature candidate on `feature/lot8-cross-media-sagas`, based on `27b4dc0`, exposes the Catalog entry point, saga management and ordered detail, multi-work selection, work-detail and draft association, and the shared filter across views. SQLite schema 11 removes book literary series, film saga and comics cycle. The archive compatibility adapter abandons those values and the obsolete film-saga attribution without conversion. It preserves portable v2 and restores actual v2 sagas and their manual order. The genuine v0.1.0 v1 archive and the v2 round trip both exercise restored reads through the Catalog and My Library.

The final core run passed 153 tests. The workspace run before the last core-only corrections passed 152 core tests and 26 Tauri tests, with two Tauri tests ignored by design. Targeted coverage includes multiple cross-media memberships, normalization and homonyms, ordered append and removal, profile libraries, shared filtering with sorting and pagination, tracking preservation, automatic provider matching, stale choices and transaction rollback. Strict historical validation tests reject malformed obsolete values.

Angular passed 155 tests. The production frontend build passed with the existing 500 kB initial bundle budget warning (671.05 kB). ESLint, Prettier, rustfmt, strict workspace Clippy and generated contract drift checks passed. The versioned Chromium saga suite verified French dark Indigo layouts at 1440, 390 and 320 px and produced fourteen captures at 1440 and 390 px in `.agent/screenshots/l83/`. It verified filtering, the ordered list, chevrons, selection exclusion and detail association controls. The L8.2 ordering suite also passed. Both browser suites use simulated IPC.

Independent review of persistence and portability identified three issues corrected within the feature candidate. A matching draft and provider suggestion share one new saga. Older grouping values and their obsolete attribution retain their historical validations before removal. An explicitly chosen provider match is revalidated even if only one candidate remains. The targeted follow-up found no remaining mismatch in these changes.

The initial candidate proceeded to the graphical follow-up below.

### L8.3 graphical follow-up

The owner accepted the functional scope and requested adjustments to match the supplied layouts and existing Vault controls. The revised Catalog header pairs the bordered Sagas action with work creation. Saga views use the shared search, form, dialog and icon button styles. The work selector shows portraits, selection counts and chevron pagination when needed. The work detail places Sagas inside Details after the media metadata and before Genres, preserving the position of personal tracking. The association dialog uses one field for search and explicit creation, with a non-blocking homonym warning.

Angular passed 155 tests. The production frontend build, ESLint, Prettier and Git whitespace checks passed. The existing initial bundle warning remains at 674.16 kB against the 500 kB budget. The Chromium suite renewed fourteen French dark Indigo captures at 1440 and 390 px, checked the same flows at 320 px and verified a light Indigo pass at 390 px. It covers the placement of saga chips, edition controls, selection persistence across searches, the single association field and cancellation. The L8.2 ordering suite passed with the extracted shared dialog styling. Browser validation uses simulated IPC. This follow-up changed the frontend only and reuses the earlier Rust and Tauri evidence.

### L8.3 final graphical adjustments

The owner accepted the second graphical review at **11/11**, subject to four localized adjustments. The association dialog uses the revised prompt, the desktop saga filter takes slightly more space from search, mobile saga details align the actions with the work count, and work details use matching Sagas and Genres headings with more compact saga chips.

The focused Chromium run on the changes from `f74b560` verified the full creation path from a work detail at 1440, 390 and 320 px. An unused name displayed the contextual action, confirmation immediately added the linked chip, and a deliberate homonym showed a warning and created a distinct saga containing the work. The run uses simulated IPC. It also checked the mobile heading layout, truncation styling, heading typography and compact control dimensions.

The production frontend build passed with the existing initial bundle warning at 674.40 kB against 500 kB. Five French dark Indigo captures were replaced and the nine other accepted captures were retained.

### L8.3 integration acceptance

The owner definitively accepted the functional and graphical results on application revision `2582e5d`, including the **11/11** second graphical review and the final targeted adjustments. The closeout inspected the complete feature diff against `main` at `27b4dc0` and passed the Git whitespace check. It reused the recorded automated checks and independent review.

The Rust, SQLite, Tauri and generated IPC changes are confined to `578d172`. The two later commits preserve that scope, including the independently reviewed archive and transaction corrections. The 155 Angular tests, broader Chromium saga and L8.2 ordering runs, and light-theme check cover the graphical follow-up in `f74b560`. The focused Chromium run and frontend build cover the final adjustments in `2582e5d`. Chromium used simulated IPC throughout.

L8.3 is accepted for an independent integration PR into `main`. Integration still requires successful GitHub Actions checks and owner merge authorization. The Windows and Android native recipe, including schema 11 archive recovery, remains scheduled for integrated Lot 8 acceptance after L8.4.

## L8.4 random selection

The accepted implementation at `3e23394` on `feature/lot8-random-selection`, based on `4c1da1c`, passed the locked Windows workspace suites (154 Core and 26 Tauri tests, two Tauri tests ignored by design). Deterministic SQLite tests enumerate draw offsets across a filtered set larger than the page and check that SQLite reports no writes. The profile-worker tests cover the Catalog and My library, combined search and saga filters, stale profile context, empty and singleton results, and different saved sort directions. Rustfmt, strict Clippy and the generated IPC contract drift check pass. The contract check emits the existing ts-rs and no-default-feature warnings.

Angular passed 155 tests, ESLint, Prettier and the production build. The initial bundle reports the existing size warning at 676.86 kB against the 500 kB threshold. Independent review of the draw, profile context, IPC and navigation found no actionable issue.

Chromium with simulated IPC verifies direct detail navigation, an off-page selection, empty results and an empty draw response, duplicate activation, and restoration of search, filters, sort, layout, page and scroll. Scroll restoration is exercised via the detail link and browser history. The toolbar fits at 1440, 390 and 320 CSS pixels and is checked in dark and light Indigo. The three French dark Indigo captures are in `.agent/screenshots/l84/`.

The screenshot fixture supplies the descending Title preference through `read_sort` and returns paginated works in fixture insertion order. This accounts for the apparent mismatch between the active sort chip and the captured cards. Real SQLite lists apply the saved sort before pagination. The accepted Rust suite includes a descending Title regression with Saga, search and pagination.

The owner definitively accepted the functional and graphical results (7/7) without further corrections. The acceptance update changes documentation only, so the existing automated and review evidence applies to the implementation. The independent PR targets `main`. Successful CI and owner merge authorization remain integration gates. Windows and Android native IPC and manual qualification are scheduled for integrated Lot 8 after L8.4. Vault stays at 0.2.0.

## Integrated Lot 8 native acceptance

The Windows standalone candidate and Android ARM64 acceptance package are built from the integrated application at `d62dff5`. Vault remains at 0.2.0 with SQLite 11 and portable format v2. The acceptance builds use `com.syht.vault.acceptance.lot8`. The Windows build uses `vault-lot8-data` beside the executable. The Android package stores data in its own application sandbox. These isolation settings are applied in a temporary build copy.

The four increments retain the evidence recorded above. The integrated revision includes [#83](https://github.com/Syht/vault-app/pull/83), [#85](https://github.com/Syht/vault-app/pull/85), [#86](https://github.com/Syht/vault-app/pull/86) and [#87](https://github.com/Syht/vault-app/pull/87). The integrated frontend build completed at 676.86 kB against the existing 500 kB initial bundle warning. The existing suites were not repeated.

The kit under `.agent/artifacts/lot8/` includes the genuine 0.1.0 v1 archive already used by the automated recovery tests, a matching disposable SQLite 9 database reconstructed from its rows and the historical DDL, and an enriched v2 archive. The v2 archive uses the current writer and adds two shared sagas, one work with overlapping membership, and profile- and view-specific ordering. Both archives retain the six media types, Alpha and Beta with different film ratings and statuses, and the original shared and personal JPEG blocks. The v2 archive adds series and anime progress through the current tracking API.

The targeted fixture verification used the integrated Core. It rejected the SQLite 9 file as incompatible, recovered the v1 archive into a new SQLite 11 file and compared the previous database byte for byte. It restored the generated v2 archive into a fresh store and opened Catalog and My library under both profiles. Both profiles retained their film status and rating with no progress on the film. The v2 check covered two sagas, five memberships, five saved sort criteria, episode progress on two serialized works, and both covers.

### Technical native checks

- The final Windows EXE launched with empty isolated storage. Native local restore recovered v1 from an incompatible SQLite 9 installation and preserved the original database SHA-256. A separate empty installation restored v2. After restart, both profiles could list all six catalog works and their own library entries. Native draws verified a Saga and media-type match, a singleton in each library and an empty catalog result. Read-only SQLite integrity and foreign-key checks passed for the empty, recovered and v2-restored installations.
- The final Android APK passed APK Signature Scheme v2 verification with the local acceptance debug certificate. Its only native ABI is `arm64-v8a`. The 21 loadable file-backed sections of the stripped library matched the compiled ARM64 library. The APK installed and started with empty isolated data on the Android 17 emulator. Native local restore of v2 succeeded. After relaunch, both profiles browsed their libraries and drew eligible works, with the expected two sagas, order, filters and sort preferences.
- Both packaged WebViews served the same frontend entry from the integrated build. Its SHA-256 was `182f82ae0d135549a446e7c8d82b6b6a40e1c4b504826d41b60d161be5f503dc`. Intermediate packaging configuration issues with embedded assets and Android plugin namespaces were corrected in the isolated copy. The Windows file-picker automation did not complete on the test desktop, so the automated native restoration checks used the existing local-backup commands. The owner subsequently qualified archive recovery and bidirectional transfers as recorded below.

| Kit file | SHA-256 |
| --- | --- |
| `Vault-Lot8-Windows.exe` | `a9d9cb7d2aa7be5a6ad7cdbec56a02f0d017d2ecad02b7bf756d0250a99aa677` |
| `Vault-Lot8-Android-ARM64.apk` | `aea0b2af79903f842b33c01a225ad6a720fdb837625f751576e2565e0c98ff91` |
| `fixtures/historique-schema9.sqlite3` | `4c3e6f823b13947c0a47dbb8c4b00cb32f552fe3c4acf31ee0b05cc29d230f20` |
| `fixtures/historique-v1.vault` | `02af47b87156a40ddcedf9de35bec6255ab9bb51da4c83067d1da9167a3caad2` |
| `fixtures/recette-lot8-v2.vault` | `abd2579ce2d462aadc80f4c45552b2f47b5ea51e3a93953e20972d74c00bec26` |

The kit's `SHA256SUMS.txt` also records the recipe checksum.

### Owner recipe

The kit's `RECETTE.md` provides file names, expected values, isolation instructions and the five scenarios below.

1. On Windows, recover the genuine v1 archive over a disposable incompatible SQLite 9 installation. Compare the old database hash before and after, then check preserved historical data and the absence of the three retired grouping fields and any automatically created sagas.
2. On Windows, use the v2 fixture to check combined criteria, directions, reordering, removal and filtering. Verify persistence after restart and independence by profile and view.
3. On Windows, check shared sagas across media types, membership from both entry points, multiple memberships, manual order and Saga filtering. Removing a membership or a saga preserves works and tracking.
4. Draw from Catalog on Windows and from My library on physical Android, with active Saga and other filters. Check direct navigation, list restoration and the empty state.
5. Transfer Windows → physical Android → Windows. Check profiles, tracking, ratings, covers, sort preferences, and the altered saga order and memberships.

### Final Lot 8 owner acceptance

The owner definitively accepted Vault `0.2.0` on Windows and physical Android with **5/5** scenarios and no defects or remarks. This result applies to the standalone EXE and signed ARM64 APK built at `d62dff5`, identified by the hashes above.

| Scenario | Owner result |
| --- | --- |
| Data recovery | Recovered the v1 archive from a SQLite 9 installation and preserved the old database and expected historical data. |
| Advanced ordering | Verified combined criteria, reordering, persistence and independence by profile and view. |
| Shared sagas | Verified creation, multiple memberships, manual order, filtering and removal with tracking preserved. |
| Random selection | Verified Windows and physical Android with eligible filtered draws, direct detail navigation, list restoration and empty results. |
| Portability | Transferred Windows → physical Android → Windows and verified sagas, ordering, profiles, ratings, progress and covers. |

The increment-level automated evidence and targeted SQLite fixture verification, the technical native checks on Windows and the Android 17 emulator, and the owner recipe on Windows and physical Android constitute separate evidence. The closure changes only documentation. The existing suites and native builds were reused for this record.

SQLite 11 and portable format v2 apply to the accepted candidate. Milestone closure follows integration of the documentation PR. The owner will create the tag manually on the final integrated commit.

## L9.1 personal comments

The Vault 0.3.0 candidate is based on `6795edd` on `feature/lot9-personal-comments`. The app uses SQLite 11 and portable format v2. The scoped tracking IPC reuses the L8.1 comment writer. The targeted Core and IPC checks cover multiline text, the 4,000-scalar boundary, NUL rejection, profile switching and library entry ownership, clearing, and removal and re-add. The portable v2 test also reads the restored comment through library tracking. On Windows, 155 Core tests passed. The Tauri suite passed 26 tests on the final wire fixture, with two ignored by design. Rustfmt, strict Clippy and the generated IPC contract drift check passed. The existing ts-rs exporter warnings remain.

Angular passed 158 tests, including the queued-save and stale response regressions after the editor context changes. ESLint, Prettier and the production frontend build passed. The bundle reports the existing initial size warning at 687.86 kB against the 500 kB threshold. Independent review identified a stale editor response race. A follow-up review confirmed the correction and found no further actionable issue.

Chromium with simulated IPC checked creation, editing and cancellation, clearing, plain-text multiline rendering, the Unicode counter and the 4,001-scalar save guard, expansion and collapse, and the absence of controls outside the library. It checked the layouts at 1440, 390 and 320 CSS pixels and in dark and light Indigo, with mobile touch and an Android user agent for the narrow layouts. The eight French dark Indigo captures are in `.agent/screenshots/l91/`.

The owner accepted the L9.1 graphical and functional review at **8/8**, subject to two graphical corrections. The tracking heading now keeps the height of the touch-sized add control in both comment states. The editor uses the same keyboard focus outline width, offset and accent color as the existing controls.

The targeted Chromium run with simulated IPC confirmed identical status, progress and rating positions with and without a comment on desktop and Android-sized layouts. It compared the editor focus outline with the existing controls on 1440 px desktop and 390 px Android layouts, including light Indigo. The two Android tracking views and both focused editor captures were refreshed. The four other accepted captures were retained. The frontend build and formatting and lint checks for the touched files passed. The build retains the initial size warning at 688.08 kB against the 500 kB threshold. Earlier functional and Rust evidence remains applicable.

The owner definitively accepted L9.1 at **8/8**, including both graphical retouches in `7630cdf`. The functional evidence applies to `0b4ef45`, and the targeted frontend checks apply to the retouched candidate. Vault 0.3.0 is consistent across the Cargo and npm manifests and lockfiles, Tauri configuration and simulated version responses. The Cargo bump is in `246f5a6`, and the other version fields are in `0b4ef45`. The acceptance update changes documentation only.

L9.1 is ready for an independent integration PR into `main`. Successful CI and owner merge authorization remain integration gates. Native Windows and Android qualification is scheduled for integrated Lot 9 after L9.2.

## L9.2 personal collections

The Vault 0.3.0 candidate on `feature/lot9-personal-collections` is based on `5ecdc72`. SQLite remains at schema 11 and portable archives at v2. The Windows workspace passed 156 Core and 26 Tauri tests, with two Tauri tests ignored by design. The collection regression checks normalized name uniqueness, cross-profile reads and writes, multiple and cross-media memberships, duplicate and atomic batch additions, creation rollback, include and exclude filtering, a draw independent of pagination, comment preservation and removal and re-add. The existing portable v2 test round-trips the collection and membership data.

Angular passed 158 tests. ESLint, Prettier, Rustfmt, strict Clippy and the generated IPC contract drift check passed. The production frontend build reports the existing initial bundle warning at 724.04 kB against the 500 kB threshold. Chromium with simulated IPC checked collection management, library reuse, filtered draw and return, batch and work-detail association, duplicate detection against hidden memberships, and removal. The French dark Indigo captures are in `.agent/screenshots/l92/` at 1440 and 390 CSS pixels. The run also checked long names and chips at 320 px and light Indigo. The shared picker regression in the saga suite passed. Independent review found no actionable issue in profile isolation, transactions, filtering and navigation, including the follow-up on card links and list return.

The owner accepted the graphical and functional review at **11/11**, subject to localized visual retouches on `d0d37f6`. Collection cards use a semantic removal-colored minus in grid and list. Work-detail collection chips retain their existing crosses. The collection search has a dedicated desktop placeholder. The editor uses a left-aligned trash icon and right-aligned Cancel and Save. The desktop library filter widths prioritize full default labels and preserve ellipsis for long Saga and Collection names.

Targeted Chromium checks with simulated IPC covered the 44 px removal controls, immediate removal with no dialog, the desktop and mobile placeholders, the editor confirmation and action alignment, all five default filter labels at 1440 px, and the order of rating, collections and comment. Layout also passed at 320 px and semantic action colors were checked in light Indigo. Nine French dark Indigo captures were replaced in `.agent/screenshots/l92/`; the other seven were retained. The final frontend build passed with budget warnings for the initial bundle (725.61 kB against 500 kB) and Catalog styles (10.32 kB against 10 kB). The prior functional and native-layer evidence remains applicable.

The owner definitively accepted L9.2 with **11/11** functional and graphical checks and **6/6** final retouch checks, with no further feedback. The implementation evidence applies to `d0d37f6` and the targeted retouch evidence to `d2c9b9c`. Subsequent changes are documentation only. Existing qualification evidence was reused.

The initial bundle and Catalog stylesheet budget warnings remain open points for the [Lot 12 audit](lot12-technical-plan.md). The independent integration PR targets `main`. Integrated Lot 9 native qualification on Windows and Android follows its merge.

## Lot 9 integrated native qualification

The Windows and Android candidates use integrated revision `d2b18dafb5e717020c79685c357734282932725c`, which includes L9.1 [PR #89](https://github.com/Syht/vault-app/pull/89) and L9.2 [PR #92](https://github.com/Syht/vault-app/pull/92). Vault reports `0.3.0`. The SQLite schema is 11 and the portable archive header records format v2. The packaging copy isolates Windows data in `vault-lot9-data` beside the standalone EXE and Android data in the `com.syht.vault.acceptance.lot9` sandbox.

### Automated evidence and feature reviews

The [L9.1](#l91-personal-comments) and [L9.2](#l92-personal-collections) automated, graphical and independent review evidence applies to the integrated behavior. The final L9.2 source follow-up reformats the collection filter stylesheet. The integrated frontend build passed with the existing 725.61 kB initial bundle and 10.32 kB Catalog stylesheet warnings, recorded for [Lot 12](lot12-technical-plan.md). The 10 targeted Core portability tests passed on the integrated revision, including complete dataset and JPEG round trips, schema 11 recovery, and rollback and safety backup safeguards. The documentation closeout reuses this evidence and the native checks below.

### Technical native checks

- The Windows standalone launched with empty isolated storage on WebView2 and generated the v2 fixture through the native backup command. Native IPC verified distinct profile comments and collections, rejection of stale and cross-profile requests, batch membership, comment update and clearing, and preservation of ratings and progress after collection removal. Native WebView navigation verified an eligible draw with Collection, Saga and media filters, return to that filtered library, and long comment expansion and collapse.
- The Windows executable restored the fixture into an empty installation and over matching profiles. The matching-profile test rejected invalid confirmation and verified the safety backup. Read-only SQLite integrity and foreign-key checks passed on the disposable Windows stores.
- Android package metadata identifies Vault 0.3.0, version code 3000 and the single `arm64-v8a` ABI. The APK passed APK Signature Scheme v2 verification with one local development signer. It installed and launched with no profiles on the Android 17 emulator using ARM64 translation. Both candidates served the integrated `main-C72WJ4P7.js` entry.
- The packaged Android WebView restored the Windows fixture through native local-backup IPC. It verified profile data, the combined filtered draw and return, and long comment expansion and collapse. A new comment and a collection rename persisted across an Android relaunch. The Android-produced v2 backup then restored over matching profiles in Windows with a safety backup. A new Windows launch retained the Android changes, original comments and memberships, ratings, episode progress and the library sort. SQLite 11, integrity and foreign-key checks passed on the Android database copy and the restored Windows store. The technical transfers used the app-private backup inventories. The native file pickers and physical touch interactions remain in the owner recipe.

### Acceptance kit

The kit in `.agent/artifacts/lot9/` contains the following files. The portable fixture has two profiles, four shared works, five personal library entries, a cross-media saga, three personal collections, overlapping memberships, distinct comments and ratings on the same title, and episode progress. The EXE and APK leave storage empty at first launch.

| Kit file | SHA-256 |
| --- | --- |
| `Vault-Lot9-Windows.exe` | `bae8a2c413a102bfc65a62712e8e59e63fbfdbeede726edd788bce2df69e6ed0` |
| `Vault-Lot9-Android-ARM64.apk` | `5942edb7d8b7276940021a0f3c51df0f0799e85c7b56223f4f0852b49da64619` |
| `fixtures/recette-lot9-v2.vault` | `69349fa0e8746eb80bb7543c45384127f3b6428b674c6cf614aa863b2dfe1b75` |
| `RECETTE.md` | `36b2be9737f7cdf9759b5259168fcabed8c33cdfd5e77b1f6834b5f0db58ddc2` |

### Final Lot 9 owner acceptance

The owner definitively accepted **5/5 scenarios** on Windows and physical Android, with no defects or remarks. Acceptance applies to the standalone Windows EXE and the signed Android ARM64 APK from `d2b18dafb5e717020c79685c357734282932725c`, identified by the SHA-256 hashes above.

1. **Personal comments.** Creation, editing, deletion, long comment expansion and persistence after relaunch.
2. **Personal collections.** Creation, renaming, batch additions, multiple memberships and removal with tracking preserved.
3. **Profile isolation.** Independent comments, ratings, collections and memberships.
4. **Navigation and filtering.** Combined Collection and Saga filters, sorting, random selection and restoration of the navigation context.
5. **Portability.** Windows → physical Android → Windows transfer via the native file pickers, with existing data and Android changes preserved and a safety backup created.

[PR #94](https://github.com/Syht/vault-app/pull/94) integrated the closure at `6b7986eb28d31ed86239bce31bfea53b5536198a`. The owner's `v0.3.0` tag was verified locally and on GitHub against that commit. The Lot 9 milestone is closed and the local kit was removed after integration.

## Lot 10 selective work enrichment

The [#65](https://github.com/Syht/vault-app/issues/65) candidate is on `feature/lot10-work-enrichment` above `52a94b1`. Vault is 0.4.0 with SQLite 11 and portable format v2. The owner accepted the functional and visual decisions at 15/15 and approved [field-level provenance for supplemented lists](external-providers.md#lot-10--selective-work-enrichment). Acceptance of the implementation is pending.

- The Windows workspace passed 159 Core and 27 Tauri tests. The two ignored Tauri cases are the lock-owner subprocess fixture and the opt-in credentials smoke test. A follow-up run passed all four enrichment tests after adding the identity review case. These tests exercise the real SQLite worker, preservation of personal entries, date and list comparison, no-op attribution, mixed-source credits after portable export and restore, direct attribution on replacement, stale and rebound previews, reference ownership, identity review without merging, and rollback of metadata, references and saga association after a late write failure. The IPC test rejects client-supplied values in enrichment selections.
- Rustfmt, strict workspace Clippy, generated IPC contract drift, ESLint and scoped Prettier checks passed. The integrated Angular suite passed 158 tests before the final comparison-label and small-screen visibility refinements. The final frontend build passed with existing initial bundle (741.23 kB) and Catalog stylesheet (10.32 kB) warnings, tracked for [Lot 12](lot12-technical-plan.md).
- The versioned Chromium enrichment suite uses simulated IPC. It passed at 1440, 390 and 320 px in French dark Indigo and at 390 px in light Indigo. It exercised the detail entry, prefilled search, selection, list operations, saga choice, discard protection, cover choice, identity confirmation and return to the original detail and query. The known-reference scenario applied metadata after a cover preparation failure. The 14 dark Indigo captures are in `.agent/screenshots/lot10/`.
- The existing discovery capture suite stopped on a desktop overflow reproduced at the same step on baseline `52a94b1`. The remaining functional assertions passed in a disposable copy that reported viewport overflows as warnings. The versioned discovery suite retains its overflow assertion.
- Independent Sol medium review against `52a94b1` and the focused follow-up on final Rust changes found no actionable integrity, reference, provenance or IPC issue. Native Windows and Android qualification is scheduled for integrated Lot 10 after feature acceptance.

### Owner review and targeted refinements

The owner accepted the functional and visual review at **13/13**, subject to refinements to the detail-title keyboard focus, Vault form controls, mobile comparison density, desktop cover sizing, external reference consent and persistent comparison actions. The owner accepted the previous functional evidence and independent review. The initial capture set is retained for comparison. Final acceptance of the refinements is pending.

The detail title receives programmatic focus when the page loads and the document body is still focused. Its keyboard-visible outline now uses Vault's 2 px accent and 3 px offset. The enrichment page uses the shared checkbox, choice row and select styles. At mobile widths each comparison checkbox sits beside its field title, and unchanged fields remain hidden until requested. Desktop retains the column comparison and uses matching cover frames of about 186 px each.

The targeted Chromium suite with simulated IPC passed in French at 1440, 390 and 320 px in dark Indigo and at 390 px in light Indigo. It verified the detail-title focus and sparkles position, the mobile checkbox position and touch target, the list and saga controls, matching desktop cover sizes and an existing cover with replacement initially unchecked. It also checked the persistent count, Cancel and Apply at several scroll positions, the visible reference consent requirement, the identity panel above the action bar, and the Sources view showing modified genre credits for both providers. The 15 renewed captures are in `.agent/screenshots/lot10-retouches/`. The prior 14 captures remain in `.agent/screenshots/lot10/`.

The frontend build, ESLint and scoped Prettier checks passed. The frontend budget warnings are 741.69 kB for the initial bundle and 10.38 kB for Catalog styles and remain tracked under Lot 12. The previously documented discovery overflow and its assertion are unchanged. Vault 0.4.0, SQLite 11 and portable v2 carry forward with the earlier Rust, IPC and independent-review evidence. Native qualification remains scheduled for integrated Lot 10.

The owner accepted the first refinements at **8/8** and approved the three final adjustments at **3/3**, with no remarks. The final candidate removes the inner frames around reference, saga and cover checkboxes and uses Vault's bordered secondary buttons for bulk selection. When selected metadata or a cover requires new references from the verified offer, the comparison checks and locks their association and labels it Required. Applying the comparison confirms that association. Removing the dependency restores the earlier voluntary choice. Saga-only selections do not require a reference. The existing IPC request and Rust checks still enforce preview validity, reference ownership, identity review and atomic writes.

The targeted simulated IPC suite passed in French at 1440, 390 and 320 px in dark Indigo and at 390 px in light Indigo. It checked the required state, restoration of the voluntary choice, saga-only selection, the selection count and Apply, explicit identity confirmation, and the known-reference path without a new association. Four new screenshots are in `.agent/screenshots/lot10-final/`. The frontend build, ESLint and scoped Prettier passed. The initial bundle (741.49 kB) and Catalog styles (10.38 kB) budget warnings remain with Lot 12. Earlier Rust and native evidence was reused.

The owner definitively accepted the final refinements at **4/4**, with no further remarks, and authorized preparation of the independent PR. The final mobile correction keeps the saga checkbox to the left of its wrapping label while preserving the touch target. The frontend build and targeted simulated IPC alignment checks passed at 390 and 320 px. Existing capture sets and qualification evidence are retained through integration. Integrated Windows and Android native qualification follows the merge.

## Lot 10 integrated native qualification

The initial acceptance candidates used `ce66407398de31c291575822e838ca27fce8e9e5`, the integrated [PR #95](https://github.com/Syht/vault-app/pull/95) revision. Its committed tree matches the reviewed feature head `2768882`. The branch is `chore/lot10-final-qualification`. Vault is 0.4.0 with SQLite 11 and portable format v2. The Windows standalone keeps isolated data in `vault-lot10-data` beside the executable. Android uses the `com.syht.vault.acceptance.lot10` package sandbox.

### Reused evidence

The feature-level automated tests, independent review and visual acceptance above carry forward. The integrated frontend build passed at 741.49 kB for the initial bundle and 10.38 kB for Catalog styles. The budget warnings remain with Lot 12. The two logs documenting the pre-existing discovery overflow and the functional follow-up are retained.

### Native technical checks

- The Windows executable started with empty isolated storage and opened a known TVmaze record in the packaged WebView. Live TVmaze search, verified previews, selected field confirmation, the required-association check and rejection of a reference owned by another work passed. The merged genre field retained the local Adventure value and a modified TVmaze attribution, and the precise date received direct attribution. The Windows relaunch preserved the two profiles' personal tracking, collection membership, work IDs and existing saga order. An enriched portable backup was written through native IPC. The two-provider attribution case remains covered by the feature's automated portable round-trip test.
- A disposable Windows installation restored the owner archive. With a known TVmaze reference, saving a provider cover and then enriching without selecting the cover preserved that cover. Selecting a provider cover and an unlinked reference in the same operation failed with `invalid_field:cover_provenance`. The transaction rolled back the metadata, reference and cover. The cover writer requires the reference to exist, but the enrichment transaction writes new references later. This defect remains open on the integrated revision.
- The APK passed signature scheme v2 verification with one local development signer. It declares only the ARM64 ABI and version 0.4.0 (version code 4000). The Android emulator installed it and started with no profiles. Both packaged WebViews loaded `main-JU3BY7OJ.js`.
- The Android emulator restored the enriched Windows archive and retrieved a verified offer for the known Better Call Saul reference from live TVmaze. Confirmation succeeded after airplane mode and Wi-Fi disablement removed the active default network. After relaunch, the Android changes and both profiles' data remained intact. The Android v2 backup restored over matching profiles on Windows, produced a safety backup and preserved the changes and provenance after relaunch. The technical transfers used app-private local backup inventories. Physical Android interactions and external file pickers remain for owner acceptance.

### Original acceptance kit

The original kit at `ce66407` contained the files below. The portable v2 fixture has two profiles with distinct tracking, a collection, an ordered saga and a TVmaze reference and shared cover on Breaking Bad. The fixture restored into fresh Windows storage with a clean SQLite 11 integrity and foreign-key check.

| File | SHA-256 |
| --- | --- |
| `Vault-Lot10-Windows.exe` | `7a5a696aee0ce728d2bcadcbdcd33bd829e1820276a034fd6802d407ceb4ab4b` |
| `Vault-Lot10-Android-ARM64.apk` | `787582b0c104ef891a2211671beacde91121067c8affefacdbfe783cd7bde443` |
| `fixtures/recette-lot10-v2.vault` | `74284fe27f628b6981c7d60a4739fe4d0bbaac6b051ee1f8956bf368e816634a` |
| `RECETTE.md` | `957ae6a952ca4a9d212ddd8418ea99e8bd68a78cc599217b9517144c8d1e742b` |

The cover defect blocked owner acceptance of the original kit.

### Cover provenance correction

The integrated Windows candidate at `ce66407` rejected a proposed cover selected together with its new external reference with `invalid_field:cover_provenance`. The transaction rolled back. [Issue #96](https://github.com/Syht/vault-app/issues/96) tracks the defect from [#65](https://github.com/Syht/vault-app/issues/65) and [PR #95](https://github.com/Syht/vault-app/pull/95).

Enrichment now writes the selected metadata and associations, saves external references and their field attributions, then writes the selected cover. The cover writer still checks that its source belongs to the same work. Identity, reference ownership and verified-preview checks precede the writes. The original SQLite transaction covers every write.

The five targeted enrichment tests passed on Windows. The new SQLite regression verifies simultaneous cover and reference association, conflict refusal, replacement with an existing reference, preservation of an unselected cover and personal tracking, and cover provenance after portable v2 export and restore. A trigger fails the cover insert after the reference exists and proves rollback of metadata and attribution. The independent Sol medium review found no actionable issue.

A disposable standalone Windows release replayed the failing scenario through real WebView2 IPC and live TVmaze. On Better Call Saul, a previously unlinked work from the Lot 10 fixture, one confirmation saved the new reference, its provider cover and the selected precise date. Native readback verified the same work ID, the date attribution and the stored cover provenance. SQLite 11 integrity and foreign-key checks passed. Core Clippy with warnings denied and rustfmt passed.

The correction retains Vault 0.4.0, SQLite 11 and portable format v2. The owner consolidated the fix and Lot 10 closeout on `chore/lot10-final-qualification`. The corrective commit is `10abdbe5956ebfcb0775987726b55f1ac7a91b8e`. The original feature evidence applies to the unchanged frontend, and the five SQLite tests and independent review apply to the recovered correction. The closure PR will carry `Closes #96` after owner acceptance.

### Regenerated owner candidates

The two candidates built from `10abdbe` reused the integrated frontend bundle. On native Windows and the Android 17 emulator, the exact owner fixture was restored and Better Call Saul was enriched using live TVmaze. One confirmation saved the new reference, its verified cover and the precise date on the same work. Readback and cold relaunch confirmed the matching cover provenance and date attribution. SQLite 11 integrity and foreign-key checks passed on both stores. The Windows executable is x64 and reports 0.4.0. The APK passed signature scheme v2 verification with one development signer and contains only the ARM64 native ABI.

The regenerated kit replaces the earlier binaries. The archive is byte-identical to the original portable v2 fixture. The four earlier scenarios are retained and a fifth verifies simultaneous application of a provider cover and its new reference.

| File | SHA-256 |
| --- | --- |
| `Vault-Lot10-Windows.exe` | `de72780d4c907a16a1808938b306216acb310bebc7f654c1dba6941ce4dc4b4b` |
| `Vault-Lot10-Android-ARM64.apk` | `b0240d33c2d6f2ac3518f5b50dd924f3d2ab2868787a32118e4fb58285efe1ca` |
| `fixtures/recette-lot10-v2.vault` | `74284fe27f628b6981c7d60a4739fe4d0bbaac6b051ee1f8956bf368e816634a` |
| `RECETTE.md` | `b6c45efd7246562cf87f0705a1a9361b41d1aa6f60ac1d84524c5b890ee052a2` |

### Final Lot 10 owner acceptance

The owner definitively accepted **5/5 scenarios** on Windows and physical Android, with no defects or remarks. This acceptance applies to the Windows EXE and signed Android ARM64 APK built from `10abdbe5956ebfcb0775987726b55f1ac7a91b8e`, identified by the regenerated-candidate SHA-256 hashes above.

1. Known reference, external search and cancellation.
2. Selective enrichment, provenance, preservation of personal data and persistence.
3. Offline confirmation of a verified preview on physical Android.
4. Portable Windows → physical Android → Windows transfer with a safety backup.
5. Simultaneous application of a provider cover, its new reference and a precise date, validating the [#96](https://github.com/Syht/vault-app/issues/96) correction.

The documentation closeout reuses the automated, independent review and technical native evidence above. [PR #97](https://github.com/Syht/vault-app/pull/97) integrated the fix and qualification record at `4ed2c7a719f7da3f3c48edfe0c05f924befc8ae5` and closed [#96](https://github.com/Syht/vault-app/issues/96). The owner's annotated `v0.4.0` tag was verified locally and on GitHub at `4ed2c7a719f7da3f3c48edfe0c05f924befc8ae5`, the PR #97 integration. The Lot 10 milestone is closed and the obsolete local kit was removed after integration.

## Lot 11 — CSV import and export

The [#80](https://github.com/Syht/vault-app/issues/80) feature candidate builds on the codec and export commit `99f733c`. Vault remains at 0.5.0 with SQLite 11 and portable backup format v2. The Catalog uses a three-step CSV flow for file selection, row review and atomic confirmation.

The Core suite passed 174 tests, with 13 targeted CSV tests rerun after the final lint correction. The CSV SQLite tests cover database export and reimport across the six media types, complete filtered snapshots, saga append order and explicit resolution of homonyms, selective metadata and list enrichment, independent comments from two profiles, historical verification and multisource credits across transfer, namespace and ownership conflicts, stale matches introduced after preview, and full rollback after a late conflict. The codec and seven bundled examples were rechecked on this candidate. Workspace compilation, strict Core Clippy, Rust formatting, IPC contract drift, scoped ESLint and Prettier, and Git whitespace checks passed.

Angular passed 158 tests. Chromium with simulated IPC checked the grouped review and confirmation payload, selected date precision, unchecked contradictions, list complement, source and saga controls and overflow at 1440, 390 and 320 px in dark Indigo and 390 px in light Indigo. The graphical follow-up below supersedes the initial capture set.

The independent transaction and provenance review found issues with cross-type namespaces, stale identity matches, historical credits on emptied fields and ambiguous sagas. The fixes add reference namespace and field applicability checks, bind confirmation to the visible candidate set, preserve compatible historical credits, and require explicit saga selection or omission. The independent follow-up had no remaining actionable high-risk findings in the corrected scope.

The production frontend build passed with existing initial bundle (753.51 kB) and Catalog stylesheet (10.38 kB) budget warnings, tracked under [Lot 12](lot12-technical-plan.md). The existing discovery overflow remains documented with its original assertion. Owner functional and graphical acceptance is pending. Native Windows and physical Android qualification is scheduled after integration.

### Lot 11 graphical follow-up

The owner accepted the functional foundations and existing technical evidence at `3eefacf`, and approved the graphical changes to the full CSV journey. The follow-up covers the three-step indicator, file picker and templates, row summaries and comparison, transferred sources and saga controls, grouped exclusions, confirmation and result. The Catalog groups CSV entry points and offers both export scopes when a title search or any catalog filter is active. The native implementation and contracts carry forward.

The 54 targeted Catalog tests, production frontend build, scoped ESLint and Prettier, and Git whitespace checks passed. The versioned Chromium suite exercised both export scopes under a title-only search, the seven template links, row statuses, pagination-independent exclusions, checkbox placement, selection defaults, saga selection display and the confirmed import payload. Checks used simulated IPC in French at 1440, 390 and 320 px in dark Indigo and 390 px in light Indigo. The final refinements below supersede the capture set. The 756.59 kB initial bundle and 10.58 kB Catalog stylesheet budget warnings remain tracked in Lot 12.

### Lot 11 final graphical refinements

The owner accepted the second functional and graphical review **9/9**, subject to the final refinements on top of `163de67`. The Catalog header now has a single CSV menu and both entry points share the seven download actions. Filtered export requires matching results. Complete export remains available when the visible search is empty and the shared catalog contains works. Group exclusion targets invalid and unresolved rows across all pages and filters. Ready rows stay selected, and the footer counts the remaining issues until they have been resolved or explicitly excluded. The success summary uses the submitted create/enrich decisions after the atomic import succeeds and the count reported by native IPC.

The scoped Catalog suite passed 54 tests. The production frontend build, scoped ESLint and Prettier, and Git whitespace checks passed. The simulated IPC browser suite verified that opening the CSV menu leaves the Catalog layout in place, the empty-result and matching title export paths, the download actions, valid and problematic row counts, exclusions across pages, comparison geometry and confirmation counts in dark Indigo at 1440, 390 and 320 px and light Indigo at 390 px. Updated French dark captures are in `.agent/screenshots/lot11-final/`. The existing Rust, SQLite and IPC integrity evidence carries forward. Vault 0.5.0, SQLite 11 and portable backup format v2 remain in use. The 760.21 kB initial bundle and 11.08 kB Catalog stylesheet budget warnings remain tracked in Lot 12. The existing discovery overflow keeps its original assertion. The definitive acceptance is recorded below.

### Lot 11 definitive owner acceptance

The owner definitively accepted the functional and graphical review at **9/9**, with no blocking reservations, at `01fcf8c`. The two authorized final corrections reuse the Catalog success notification with localized singular and plural counts and anchor the desktop CSV panel to its trigger, while retaining the mobile anchor. The single PR closes [#80](https://github.com/Syht/vault-app/issues/80) upon integration. Integrated Windows and physical Android qualification follows merge.

The targeted Chromium run with simulated IPC passed at 1440, 390 and 320 px in dark Indigo and 390 px in light Indigo. It checked the French singular and plural success messages, separate error styling, desktop trigger and mobile header alignment, viewport containment, and stable Catalog geometry while opening the panel. The Angular production build, scoped ESLint and `git diff --check main` passed. Prior validation carries forward for the rest of the lot. The current initial bundle (760.55 kB) and Catalog stylesheet (11.16 kB) warnings remain under Lot 12.

The owner accepted the notification and menu-anchor corrections. The final menu restores the Upload, Download and table icons. The targeted Chromium pass checked uniform icon alignment, the disabled filtered-export action, and viewport containment and stable layout at 1440, 390 and 320 px in light and dark Indigo. The two French dark menu captures are in `.agent/screenshots/lot11-menu/`. The frontend build reports 760.98 kB initial bundle and 11.22 kB Catalog styles, tracked in Lot 12.
### Lot 11 integrated native qualification

The qualification branch starts at integrated [PR #98](https://github.com/Syht/vault-app/pull/98) revision `68cba790f0078a481031bc2148de7b9e65c7aba5`. Its source tree matches the reviewed feature head `d6db8f7`. The workspace, Tauri and frontend versions are Vault 0.5.0. SQLite remains at schema 11 and portable backup format v2 carries forward. The packaging copy isolates Windows data in `vault-lot11-data` beside the executable and uses the Android acceptance application ID `com.syht.vault.acceptance.lot11`.

The earlier automated tests, independent integrity review and owner feature acceptance at 9/9 apply to this integrated source tree. Technical native checks are separate from the owner recipe on Windows and physical Android.

- The Windows standalone reported Vault 0.5.0 through WebView2 IPC. Native open and save dialogs exercised CSV import, full export and title-filtered export. Three works were created after excluding an invalid row. Selective enrichment preserved the work ID, existing saga and unselected episode count, added a saga and date precision, and recorded two modified historical field credits. Late reference ownership conflict rolled back the whole selected batch. SQLite 11 inspection confirmed integrity, foreign keys, both profiles' distinct comments and the expected saga memberships. The export held three shared works, the filtered file one, and neither carried personal comments. Cold relaunch retained the three works and the exported CSV reopened as a valid native preview. A retry after startup backup activity cleared a transient busy response.
- The signed ARM64 baseline ran on the Android 17 emulator using ARM64 translation. The native document picker imported two local works, then opened the Windows export in airplane mode, with Wi-Fi off and no active default network. The second import created two works and selected the existing Archives match. Native save wrote a four-work export. Its readback retained the local Archives genre, the Station's precise date, both historical credits, existing sagas and unselected episode count. All four works remained after a cold launch. Physical Android testing remains part of owner acceptance.

The Android transfer exposed an off-by-one physical line number in the review of CSV files exported with CRLF endings. Corrective commit `3b5c43897634d7c9e8dde4bcf6cd4e77ec7e5f7b` records record starts during the existing quote validation scan, including blank lines and quoted multiline values. All 14 focused CSV tests passed, including the added BOM/CRLF regression and the SQLite transfer and rollback tests.

Both owner candidates were regenerated from `3b5c43897634d7c9e8dde4bcf6cd4e77ec7e5f7b`. The corrected Windows standalone reopened the Windows export at physical lines 2–4 and the Android export at lines 2–5, recognizing three existing works and one new work. SQLite 11 integrity, foreign keys, personal comments and historical attribution passed again. The corrected APK installed over the earlier Android acceptance build using the same development signer. After a cold launch offline, it retained the four works and reopened the Windows CSV via the native picker with correct physical lines 2–4. APK metadata reports version 0.5.0 and only `arm64-v8a`; Android signature schemes v2 and v3 verified with one signer.

| Candidate | SHA-256 |
| --- | --- |
| `Vault-Lot11-Windows.exe` | `df63511a9d537d647a6cad5bb585152185239db5f0f6dda74c25623f3a47b26e` |
| `Vault-Lot11-Android-ARM64.apk` | `b05f0e2a665179b54106a33b57a0d7b447501a0ac98359a9c4d75f7532d4630a` |

The kit in `.agent/artifacts/lot11/` contains four synthetic CSV files, the five-scenario recipe, source identification and verified checksums. Frontend budget warnings remain with Lot 12. Owner Windows and physical Android acceptance is pending before qualification PR preparation, milestone closure and tagging.

### Lot 11 native owner acceptance and follow-up

The owner accepted the five scenarios **5/5 on Windows and physical Android** for `3b5c43897634d7c9e8dde4bcf6cd4e77ec7e5f7b`, with the candidate hashes above. The subsequent decisions were accepted **7/7**, with an additional correction to resolve conflicts dynamically after CSV row exclusion. Acceptance of the follow-up remains separate.

The Station du nord sample intentionally transfers TVmaze series references `show/8912` and `show/8913`. SQLite readback found one reference and one modified genre credit for each ID, with historical verification timestamps `2024-01-02T03:04:05Z` and `2024-01-03T03:04:05Z` respectively. The Sources view previously displayed the same provider heading and resulting genre list for both. It now includes provider, reference kind and external ID. Reimport of identical references and credits is covered by SQLite tests without changing ownership or history rules.

The detail edit cover control still uses a verified preview binding for provider images. The standard edit route has no such binding. The dedicated enrichment flow supplies that binding and continues to support selective cover application. Bringing provider search back into ordinary edit would require reintroducing a verified search and preview flow, so the existing behavior is retained.

The saga presentation and chip harmonization observations are tracked in [#100](https://github.com/Syht/vault-app/issues/100) and [#101](https://github.com/Syht/vault-app/issues/101), under the Lot 12 audit. No application changes for these observations are included here.

The follow-up preview resolves title, selected target and reference conflicts across the active batch. Row exclusion removes its contribution to the conflict counts. Reinstatement rechecks the batch and restores the previous field selections when the destination is unchanged. The SQLite confirmation counts selected rows while preserving catalog identity checks and transaction rollback. The 15 focused CSV tests passed, including repeated identical source import, exclusion of internal duplicates, a remaining catalog match and rollback after a late reference conflict.

The template modal reads the bundled CSV asset, supports selection and copy, and delegates explicit saving to the native picker with an allowlisted template ID. The Windows drop path passes bounded bytes and a filename to the existing parser and preview path. The shell blocks default Windows file navigation outside the import picker. The desktop Tauri build check and generated contract drift check passed. Both commands are registered and allowed by the local main webview capability. The recovery capability grants neither command.

Chromium with simulated IPC verified reading the real template, clipboard content, save feedback and errors at 1440, 390 and 320 px in light and dark Indigo. The Windows layout checks exercised file hover and drop, invalid and multiple files, off-target cancellation, three matching rows on two pages, reinstatement, retained enrichment selections, and a conflict between distinct titles sharing a reference. Six screenshots are in `.agent/screenshots/lot11-native-followup/`. Scoped ESLint, Rust formatting and Git whitespace checks passed. The frontend budget warnings remain with Lot 12. Follow-up native WebView and document picker qualification and regenerated candidates await owner acceptance of these corrections.
### Lot 11 complete CSV templates

The owner accepted the graphical and functional review of the qualification corrections **7/7**. The initial native acceptance remains **5/5** on Windows and physical Android at `3b5c438`. The follow-up commit is `0910b58`.

The field audit against the approved CSV v1 specification found that the codec and selective import already covered the six media types. The gap was in the bundled examples. The six manual templates now show common and applicable media-specific columns and saga names. Standalone examples leave the end date blank. The advanced mixed template includes `vault_transfer`. The existing exclusions of personal data, images, local identifiers and saga order carry forward. The read-only preview uses the existing Vault input style and the selection and download actions have distinct icons.

All 16 focused CSV tests passed. The template checks cover complete headers, successful parsing and equality after export and reimport. A SQLite regression selects the proposed field differences for all six complete templates and compares the stored metadata with the original input. Chromium reviewed the full manual template and the longer mixed example at 1440, 390 and 320 px in light and dark Indigo. Copy and save feedback checks use simulated IPC for saving. The production frontend build passed, with 765.17 kB for the initial bundle and 11.22 kB for Catalog styles, followed under Lot 12. Regenerated candidates and the complementary native recipe follow validation and commit.
The owner accepted the completed templates, their presentation and validation. The final template dialog uses a header close icon, light dismissal and the native Escape behavior. Copy is the primary action and icon-only download has an accessible name and tooltip. The focused Chromium run verified the three dismissal methods, aligned actions, copy, simulated save feedback and errors, and viewport containment at 1440, 390 and 320 px in light and dark Indigo. The production frontend build passed with a 765.36 kB initial bundle and 11.22 kB Catalog styles, tracked in Lot 12. The updated dialog captures are in `.agent/screenshots/lot11-template-dialog/`.
### Lot 11 complementary recipe feedback

The owner reported that the complementary manual recipe met expectations apart from six layout and interaction observations on `c634590`. The initial Windows and physical Android acceptance remains **5/5**. The corrections widen the main Collections page, keep CSV consultation feedback beside the actions with fixed geometry, and apply the close icon, outside dismissal and Escape to the Catalog template chooser. The CSV review footer centers one- and two-line status content. Starting another import returns to the drop area on Windows and opens the picker on Android, with the file selection step available after cancellation.

The targeted Chromium run checked Collections width against the Catalog, search and results alignment, stable dialog and action geometry for copy, save and error feedback, dismissal of only the active stacked dialog, both footer states and visibility of the last row after scrolling, and the platform-specific import restart and cancellation at 1440, 390 and 320 px with simulated IPC. The production frontend build passed. Its 765.97 kB initial bundle and 11.22 kB Catalog stylesheet warnings remain tracked under Lot 12. New screenshots are in `.agent/screenshots/lot11-recipe-feedback/`. The owner will build native candidates and perform the final manual checks.

The final CSV review footer adjustment adds a full border, rounded corners and uniform inset spacing on the standard panel surface. The targeted Chromium check passed at 1440, 390 and 320 px with simulated IPC, including both counter states and visibility of the last row above the sticky footer. The desktop and mobile footer screenshots were refreshed. The frontend build passed with the same Lot 12 warnings.

### Final Lot 11 owner acceptance

The owner definitively accepted the final complementary native recipe **6/6**, with no defect or remark, following the six corrections above. The source revision associated with this acceptance is `4f72dc1187793a08b0bc5f8648b765c1d4847e6b`, which includes the last footer adjustment. The owner built and tested the updated Windows and Android candidates. Their exact filenames, checksums and binary-to-commit build records were not supplied. The hashes in the initial qualification section identify only the original standalone Windows EXE and signed Android ARM64 APK from `3b5c43897634d7c9e8dde4bcf6cd4e77ec7e5f7b`, accepted **5/5** on Windows and physical Android.

The final qualification reuses the recorded automated, independent review, graphical and native evidence at the revisions and environments documented above. Vault remains at 0.5.0, SQLite at schema 11 and portable backups at format v2. The qualification PR follows [integration PR #98](https://github.com/Syht/vault-app/pull/98) for [issue #80](https://github.com/Syht/vault-app/issues/80). [Qualification PR #102](https://github.com/Syht/vault-app/pull/102) merged into `main` at [`f3e4aa18f23893f0678c011f3993c96e2ba79d7e`](https://github.com/Syht/vault-app/commit/f3e4aa18f23893f0678c011f3993c96e2ba79d7e). The annotated [`v0.5.0` tag](https://github.com/Syht/vault-app/tree/v0.5.0) points to this integration commit. [Milestone #13](https://github.com/Syht/vault-app/milestone/13) closed with no open issues. Frontend budget warnings and the observations tracked in #100 and #101 remain in Lot 12.

## Lot 12 — L12.1 technical baseline

[Audit #91](lot12-technical-audit.md) and [measurement procedure and results](lot12-measurements.md) use the tagged 0.5.0 integration revision above. The current Windows release build, 177 core tests, 27 Tauri library tests (two ignored), 158 Angular tests, TypeScript unused checks and generated contract comparison passed. The two frontend budget overruns and generator warnings remain. Windows measurements used synthetic databases, native IPC and a dedicated application identifier. A backup/CSV overlap returned Busy before consuming the preview. The audit records the separate UI handling risk.

The existing simulated Discovery suite failed its desktop width assertion. A scoped diagnostic replay confirmed off-screen hidden radio inputs at 1440, 390 and 320 px in light and dark themes. The isolated database phase of all four Windows smoke suites failed its first version assertion against the current schema 11 fixture (expected 7 or 9). Neither finding was corrected in the audit. No application change or new native acceptance is claimed. The owner accepted all ten planning decisions (10/10) with no outstanding arbitration. The additional preservation requirement applies to every increment. Integrated Windows and physical Android qualification is scheduled for L12.6. The checks below are planned.

## Lot 12 regression protocol

The [six-increment plan](lot12-technical-plan.md#approved-increments) and [ten decisions](lot12-technical-plan.md#ten-accepted-decisions) require preservation of Vault 0.5.0 behavior, data, usability and appearance. Refactoring and optimization alone permit no observable change. **Any regression, unexplained difference or missing required check blocks acceptance of the affected scope.** An intended change is acceptable only within an explicitly approved correction.

### Establish the reference before changes

1. **L12.1 evidence preserved.** The [measurement archive](lot12-measurements.md#evidence-retention) contains the original probes, readings, limited Discovery diagnostics and owner design references. [PR #103](https://github.com/Syht/vault-app/pull/103) closed #91 at `2d8ae06`. The [L12.2a matrix, replay commands and evidence](lot12-regression.md) are separate from that archive. The owner accepted the reference and its coverage, including documented limits, **5/5** at `36e903b`. Both steps of [#104](https://github.com/Syht/vault-app/issues/104) shipped together in [PR #105](https://github.com/Syht/vault-app/pull/105). Keep the L12.1 measurements, L12.2a reference and L12.2b results in three separate archives through L12.6 acceptance.
2. **First step of L12.2, before any application code changes.** Verify that `v0.5.0` resolves to `f3e4aa18f23893f0678c011f3993c96e2ba79d7e`. Use an isolated clean checkout of that revision, the locked toolchain and production assets. Inventory existing tests against the matrix below. Exercise and capture the original behavior, expected persisted outcomes and representative screens. Add characterization tests against the original implementation wherever a planned refactor lacks protection. Run them before and after the change.
3. **Freeze the evidence.** Use two synthetic profiles sharing a catalog with all six types. Keep the fixture definitions, initial database, portable v2 export, scenario records, original images, environment and SHA-256 inventory in a separate immutable local set under `.agent/native-validation/lot12-evidence/` through L12.6 acceptance. Verify hashes before use and before any cleanup. Use disposable copies for all checks. Keep tagged originals, approved corrections and candidate results distinct.
4. **Known failures.** Record original failures independently of expected behavior. Capture the Discovery overflow before correcting it. Preserve its assertion. Record schema 7/9 smoke failures as obsolete test expectations and replay repaired checks against the tag where feasible. Mark blocked or unexecuted checks explicitly. A missing baseline must be obtained from the verified tag before proceeding with the affected change. Candidate output cannot fill the gap.

### Representative coverage

Assign stable case IDs within each row. Record starting profile and data, route, action, expected screen and persisted outcome, reference and candidate revisions, platform, real or simulated IPC, evidence path, result and disposition. Include empty, populated, loading, disabled, failed and successful states where applicable.

| Cases | Paths and observable outcomes | Shared consumers and regression risks |
| --- | --- | --- |
| R1 · Shell and profiles | Offline startup and restart, create or switch profiles, Dashboard empty and populated, language, theme, preferences and navigation | Profile isolation, stale responses, totals, recent tracking and persistence across launches |
| R2 · Lists and search | Catalog and Library list/grid, sorting, filters, pagination, empty results, random draw and return | Collections, selection dialogs, Dashboard and filtered CSV export must retain membership, order and criteria |
| R3 · Detail and editing | Enter from Catalog, Library and Collections, deep link, Back, scroll and focus, create, edit, cancel, discard and identity review | Fields for all six types, serialization and dates, pending drafts, removed fields and profile change during a request |
| R4 · Personal data | Add and remove membership, progress, ratings, comments, pending saves and restart | Shared averages, individual libraries, collections, personal cover precedence and rollback |
| R5 · Discovery and covers | Search and select, manual fallback, offline preview, selective enrichment, credits, image loading, replacement, cancellation and errors | Hidden radios and ordinary inputs, source attribution, images in Dashboard, cards and detail |
| R6 · Interactive controls | Sagas, collections, genre and contributor values, long names, hover, keyboard focus, disabled controls, touch and unlink versus navigate | Preserve collection appearance, editing semantics, confirmation safeguards and focus after dismissing only the topmost dialog |
| R7 · CSV | Templates, six types, review across pages, exclusions, conflicts, selective enrichment, export and reimport | Backup overlap, early versus late Busy, expired or reused preview, rollback, attribution, saga order and exclusion of personal data |
| R8 · Persistence and recovery | Open a copy of the 0.5.0 database, restart, backup and restore portable v2, contention and failed writes | Check integrity, foreign keys, profile separation, safety backup, destination preservation and recovery |

### Automated comparisons and acceptance

- **Each increment.** Map changed files and shared mechanisms to the matrix. Run targeted functional, persistence and error checks for every affected consumer, including consumers outside the edited view. Keep owner recipes short and focused on residual risk. Record planned native deferrals separately from executed results.
- **Visual evidence.** Reuse [Playwright capture tooling](../frontend/screenshots/capture.mjs) and its fixtures. For each affected visual state automate baseline and candidate capture and image comparison at **1440 × 900, 390 × 844 and 320 × 740**, each in light and dark themes. Match browser build, OS, fonts, locale, clock, theme and accent, viewport, scale, scroll, data, focus and pointer state. Disable animations and wait for fonts, covers and stable layout. Record simulated IPC explicitly.
- **Review differences.** Pair by case, size and theme. Retain the original, candidate, machine-generated image diff, changed pixel count and geometry results. Check document width, clipping, spacing, focus, touch targets and sticky controls. Repeat identical captures to diagnose noise. Any exclusion must be narrow, demonstrated and recorded. Never update a graphical reference automatically, suppress a failing assertion or use a blanket tolerance to clear a failure.
- **Intentional changes.** Before the change, record one entry per expected difference with case, affected area, approved decision or issue, rationale and expected outcome. Record the observed delta, evidence and owner disposition after comparison. Keep approved results separately for subsequent checks while preserving the original. #100 and #101 have distinct owner references. Neither permits unrelated changes to Collections or the detail extraction. An unplanned change to accepted behavior or appearance needs explicit owner approval.
- **Data compatibility.** For affected increments and the final pass, open a disposable copy of the populated tag database without reset. Restore the tag's portable v2 file into separate isolated storage. Compare logical works and metadata, profiles, library memberships, tracking, ratings, comments, saga and collection order, sources, credits and shared/personal covers against the original expectations. Verify restart, integrity and foreign keys, round trips and preservation after failure. Respect the portable format's exclusions for installation preferences and credentials.
- **L12.6.** Replay all R1–R8 cases against the immutable tag reference, including previously unchanged consumers. Compare all six visual configurations directly with the original and reconcile cumulative differences individually. Repeat comparable performance measurements, run the applicable automated suites and qualify the integrated Windows and physical Android candidates with the owner, including offline use and cross-platform transfer. Record candidate identities, coverage, exceptions and manual results. Browser simulations cannot establish native success. Full production qualification including native Linux remains scheduled before 1.0.0.

### L12.2b candidate (#104)

The owner accepted L12.2a **5/5** at `36e903b`. The following Windows results apply to that commit plus the L12.2b working diff on `feature/104-regression-baseline-and-validation`. [B1 evidence and individual decisions](lot12-regression.md#l122b-differences) remain separate from the original baseline. The owner accepted L12.2b **6/6** without reservations, covering the four Windows suites, handover documentation, R5-03, R5-04 and R5-07 and the regression results (18 intentional differences accepted, 234 unchanged pairs). Only the acceptance record changed after validation. [PR #105](https://github.com/Syht/vault-app/pull/105) integrated L12.2 at `079c1dd` on 2026-12-21 and closed #104.

**E1** used [the Windows runner](../frontend/native-validation/README.md) with PowerShell 7.6.11 and real WebView2 IPC. One isolated release build per application revision, no bundle. All four scenarios passed on the unchanged application and were run again on the CSS candidate. Each candidate run started with an empty validation directory and a fresh WebView2 profile, restarted against its own data and ended with a read-only schema 11 check, `integrity_check = ok`, zero foreign key violations and business assertions. Candidate executable SHA-256 `0BF0083336A3B36BE13E4995B4CC707DDF2915C08576DDF0EB9FBDECE9FADE98`.

| Suite | Candidate outcome after restart |
| --- | --- |
| `library` | Identity review and reuse preserved shared fields. Isolation, removal, averages and filters passed. Two works, one in-progress membership, chapter 42, warning above zero published chapters and keyboard rating 8.5 → 9 persisted as 18 half-points. |
| `dashboard` | Order, limits, empty summaries and stale profile checks passed. Four in-progress titles under Dashboard A retained chapter 17. |
| `covers` | Real picker cancellation, invalid files, binary IPC, one-use handles and isolation passed. Both images survived restart. Removing the personal image restored shared precedence, with one shared row and no personal rows. |
| `l75` | Identity, Genre filters, dormant and restored progress and Dashboard passed. Profiles A and B retained chapters 14 and 29. |

Restoring the checks exposed obsolete payloads, removed book-page progress, changed labels and language assumptions. Fixtures now use typed dates, contributor lists, manga chapter progress, explicit identity review and current numeric boundaries. Retired film fields must still fail. A first-match status query raced the delayed chapter warning despite a correctly persisted rating. The test now requires both messages. The picker can be nested under the Vault window and shell items reused its numeric button ID. An exploratory cancellation produced an unintended preview. The run stopped with zero works and zero stored covers. The runner now targets native Button controls within the process dialog and checks the fixture path before opening. Focused independent review found no further issue on the observed trees.

**Negative and compatibility controls.** All four version-12 copies failed specifically at the expected schema 11 assertion, then all four unchanged originals passed. The release log confirms byte preservation or refusal for databases 1, 4, 5 and 6, schema and integrity mismatch rejection, genuine v1 archive restoration, data and attribution preservation, busy recovery, invalidated preview, failed safety publication and replacement rollback. The separate `--exact --ignored` log explicitly reports `profiles::tests::portability_tests::replay_frozen_database_and_portable_backup ... ok` and one pass for R8-11 and R8-12. This covers the tag database and portable v2, including reopening both, logical re-export, JPEG bytes, integrity and foreign keys. Historical tests are unchanged.

**E2 and shared checks.** Verified local links and source entry points, MSVC toolchain and CLI versions, locked npm install in a separate directory from local cache, production build, documented negative and frozen replay commands, 16 CSV Rust tests and browser CSV follow-up. Checked dev CLI options and configuration without starting a normal development session. Workspace passed 178 core and 27 Tauri tests. Release core passed 178 plus the separate frozen replay. The native credential-store test and lock subprocess fixture were skipped as standalone tests. Formatting, strict Clippy, contract drift, ESLint, Prettier and 158 Angular tests passed. Existing ts-rs attribute warnings and Angular budgets remain visible (initial 765.99 kB against 500 kB, Catalog 11.22 kB against 10 kB).

No CI result or integrated native acceptance is claimed. Keep the legacy saga script unchanged until the start of #100 in L12.4, then fix and replay its entire journey on the original tag before the related UI changes. Windows and physical Android acceptance remain due in L12.6.

### L12.3a CSV confirmation (#106)

[Issue #106](https://github.com/Syht/vault-app/issues/106) uses one branch and one PR for D1 and A2. The owner accepted D1 **6/6**, including the six intentional R7-05 differences and vertical scrolling at 320 px. The owner also accepted [A2](#l123b-domain-rules-106) **6/6**. Results below apply to the validated D1 changes at `034de26`. Keep the [five local evidence sets](lot12-technical-plan.md#functional-and-visual-non-regression) separate through L12.6 acceptance. See the [pre-change diagnosis and visual record](lot12-regression.md#l123a-intended-differences) and [recovery sequence](technical-overview.md#recover-from-a-csv-refusal).

| Condition | Required result and evidence |
| --- | --- |
| Valid preview and occupied portability operation | Only `csv_preview_busy` retains the file name, plan, confirmation, choices, exclusions, enrichment fields, source and saga decisions, filter and page. Two refusals followed by explicit retry submit identical decisions. No timer retries. |
| Duplicate, replaced, expired or changed match | One caller claims the token. Another cannot claim it. `review_expired` requires fresh review. Tests advance the stored creation instant past the limit without sleeping and change a matching title after preparation. |
| Late storage Busy, invalid field or review required | Drop the old UI token and require fresh verification. The UI makes no rollback claim. The writer lock test checks zero writes. A late reference conflict checks complete rollback including source, attribution and saga rows. |
| Lost reply, unexpected failure or inconsistent success count | Warn that the import may have succeeded. No direct retry. Require a new native preview reading the current catalog and explicit verification before another confirmation. An overlapping preparation returns Busy until the operation completes. A dropped worker receiver still permits commit. A fresh review sees the new match. |

**Windows IPC.** Reused the verified pre-change isolated L12.2 release. Built a second release with the [isolated no-bundle procedure](../frontend/native-validation/README.md) under `906416b0`, SHA-256 `3655825C78B2870081667A65E53D54FCF8782FEC2A0E988439F934C72C527D62`. Direct WebView2 IPC exercised the final Rust implementation. Subsequent Angular-only guards for a blocked new preparation and unexpected return count were checked in Angular and browser tests where applicable. No native UI acceptance is inferred.

The local evidence directory `.agent/native-validation/lot12-evidence/106-l12.3a/` retains the probe and logs. To repeat, copy `overlap.mjs` to a fresh `.agent/tmp/<run>/` and run `node overlap.mjs <suffix> csv_preview_busy` there with a newly isolated executable and unused data path. The probe copies the original synthetic database, extends it to 1,000 works and uses a separate WebView2 profile. The backup overlap depends on scheduling. The Rust guard test holds admission deterministically.

- Two early refusals during a 703 ms backup left 1,000 works. Explicit retry added one, then the original token expired.
- An external `BEGIN IMMEDIATE` held the writer. Concurrent confirmation was refused and a new preview could not read prematurely. Late Busy consumed the token and added nothing. A separate blocked write completed after lock release. Ignoring its returned count and preparing again showed one candidate. The core test separately drops a real receiver before execution.
- A conflicting insertion invalidated another review. The final count was 1,003 including that deliberate insertion. Checked each title, SQLite integrity and foreign keys.

**Automated checks.** The workspace passed 180 core and 28 Tauri tests. The standalone credential-store test and child lock fixture were skipped. The opt-in `replay_frozen_database_and_portable_backup` passed separately in release (one exact test). The 18 filtered CSV tests, including dynamic conflicts, selective enrichment, source ownership, duplicate resolution, idempotent enrichment and rollback, passed before and after the application change. Angular passed 164 tests in 17 files. Rust formatting, strict Clippy, generated contract drift, ESLint, Prettier and production build passed. Existing ts-rs warnings and Angular budgets remain (initial 766.70 kB, Catalog 11.22 kB).

Run `node frontend/screenshots/capture.mjs csv-import` and then each of `followup`, `recipe-feedback`, `dialog`, `export` and `menu` as a single extra argument. All six passed with simulated IPC. The [full regression procedure](lot12-regression.md#replay) requires individual review of the 18 accepted B1 differences and six D1 differences.

Focused independent review found no blocking issue in token consumption, concurrent admission, rollback, uncertain results or decision preservation. It was a read-only review. Native Windows and physical Android integrated acceptance remains due in L12.6.

**Commit split check.** An isolated archive of `7ee411b` failed the production Angular build with TS1360. The generated union includes `csv_preview_busy` and `ipc-error.ts` checks the keys exhaustively. Moving only `frontend/src/app/i18n/ipc-error.ts` from the second commit to the first in the isolated copy fixed the build. `cargo check --locked -p vault-tauri` and `export-contracts --check` passed on that copy. The partial profile message map already has a generic fallback. The CSV translations belong with the interface in the second commit. The cumulative code after the adjusted second commit matches `0d01d4d` and passed the production Angular build. The existing history remains in place.

## L12.3b domain rules (#106)

The owner accepted A2 **6/6** without reservations. Acceptance covers the eligibility and loss warnings, Unicode cases R6-11 and R6-05, the publication matrix and dedicated data replay, the 252 matches against accepted D1 and the R2-08 diagnosis, independent review and deferred qualification, and the commit split and single PR scope. The tested application and harness match `f065991`. Integration is pending. See the [matrix and timing diagnosis](lot12-regression.md#l123b-change-register) and [maintenance guide](technical-overview.md#change-publication-eligibility-or-saga-matching). Keep `.agent/native-validation/lot12-evidence/106-l12.3b/` separate from all four earlier sets until L12.6 acceptance.

- Before production edits, 183 Core and 166 Angular tests passed including characterization. The new CSV fixture initially omitted explicit creation decisions. It was corrected before the baseline run. A Windows link attempt overlapped a running test executable and succeeded on a separate run.
- Candidate `cargo test --locked --workspace` passed 183 Core and 28 Tauri tests. The default run ignored the opt-in frozen replay and two native helpers. The paired publication matrices exercised 48 state/format combinations with and without end dates. Separate checks cover partial chronology, zero counts, explicit replacement, external matching, CSV reuse and order, selective enrichment, rollback and live preview refusal.
- Angular passed 167 tests in 17 files with `VITEST_MAX_WORKERS=2` and `npm --prefix frontend run test -- --watch=false`. The first parallel attempt timed out starting workers and executed no tests. ESLint, Prettier and production build passed. Existing budget warnings cover the initial bundle (766.71 kB) and Catalog stylesheet (11.22 kB).
- Playwright with simulated IPC passed `creation`, `discovery`, `enrichment` and all six CSV commands listed above. The original saga script remains deferred to #100 in L12.4. The Windows D1 overlap evidence belongs to the accepted stage. No new native UI qualification was run. Integrated Windows and physical Android remain due in L12.6.
- Independent read-only review of the application and test diff found no blocking issue with eligibility, field loss, Unicode or CSV. No change to contracts, title identity, stored data, schema or portable format in A2.
- Rustfmt, strict workspace Clippy and `export-contracts --check` passed. The existing ts-rs and no-default-feature exporter warnings remain.
- **A2 commit split.** The initial 5/7/5 proposal grouped the Rust changes, then the Angular changes and R6-05 probes, then the documentation. It was assessed through per-layer builds and source comparison. The actual history contains 5/6/6 files. `874f8b6` contains the five Rust files, `8201226` contains the six Angular files including `saga-name.ts` and the spec, and `f065991` contains the five documentation files plus the R6-05 probe changes in `frontend/screenshots/regression.mjs`. The validation results in this section apply to the cumulative candidate matching `f065991`. The intermediate commits were not tested as exact snapshots.
- Explicit release replay with `VAULT_REGRESSION_DIR` pointing to the verified original data passed. Checked `replay.log` for `test profiles::tests::portability_tests::replay_frozen_database_and_portable_backup ... ok` and `1 passed`, zero ignored. The test copies SQLite 11 and reads portable v2 into disposable storage, restores, reopens and compares datasets and covers.

## L12.4a work detail characterization (#108)

[PR #107](https://github.com/Syht/vault-app/pull/107) merged to `main` at `6856cfd1ac7fba8101ce26f39d583eaa5c1cad3a` and #106 closed as completed. Local main, origin/main and GitHub matched at branch creation. The accepted head and integrated commit share tree `8a11d6a84b26f18c39c9a00f8c416ef065d7de0e`. Rechecked the five manifests in plan order with 43, 355, 295, 372 and 679 matching entries (1,744 total). Retain all five through L12.6. #100 and #101 remain open.

At `8ac8979` on `refactor/108-routed-work-detail`, only tests, capture tooling and documentation differed from `6856cfd`. See [A1 findings, diagnostic reproductions and proposal](lot12-work-detail.md). The Architect completed independent read-only analysis. The owner accepted L12.4a **8/8** at `8ac8979` including the limits and the three [approved corrections](lot12-regression.md#l124b-approved-differences).

- Windows, Node 26.15.0, npm 12.2.3. Production build passed with existing warnings for the initial bundle (766.71 kB) and Catalog stylesheet (11.22 kB). Scoped ESLint and Prettier passed on the new spec and modified capture script.
- With `$env:VITEST_MAX_WORKERS='2'`, `npm --prefix frontend run test -- --watch=false` returned 194 passed and three skipped across 18 files. Adding `--include=src/app/catalog/work-detail.routes.spec.ts --reporters=verbose` returned **27 passed and three skipped**. These route tests use real guards and components with simulated client calls and dialog methods. Initial harness failures included observing queued work too early, delaying only one of multiple reads and missing the sort dialog close method in the test DOM. Resolved in the tests. The final run has no unhandled errors.
- Three diagnostic assertions failed on unmodified production code before qualification. The verbose run confirms A1-D1 (stale saga error), A1-D2 (duplicate reads) and A1-D3 (unblurred progress lost on delayed query change). At that checkpoint each executed and reported its observed exception as skipped. None counts as a success or an approved behavior. The owner authorized all three fixes in L12.4b.
- [Supplemental Playwright replay](lot12-regression.md#l124a-work-detail-reference) passed twice with simulated IPC, **24/24** identical. The prior 252 results were verified for reuse, not rerun. No historical saga script change. No new Rust, SQLite, live provider, native UI or CI result. Previous evidence applies to unchanged application sources. Windows and physical Android acceptance remain due in L12.6.

## L12.4b routed work detail (#108)

**Status.** The owner accepted L12.4a **8/8** without reservations. The owner definitively accepted L12.4b **9/9**, without reservations, on `main-5VWL2QRY.js` from the working tree based on `8ac8979`. [PR #110](https://github.com/Syht/vault-app/pull/110) integrated both steps at `311d061` and closed #108. The tree matches `bc9f5e6`. #100, #101 and [#109](https://github.com/Syht/vault-app/issues/109) belong to L12.4c, followed by read-only dialogs in L12.4d. See [ownership](lot12-work-detail.md#l124b-ownership-after-extraction) and the [comparison ledger](lot12-regression.md#l124b-comparison-ledger).

**Before extraction.** Production sources at `8ac8979` matched integrated `6856cfd`. Rechecked 1,744 previous manifest entries, 37 L12.4a entries and 25 nested visual entries. Each fix retained the diagnostic assertion and removed its conditional skip. The two then one remaining skips below belong to the still-unfixed diagnostics at those checkpoints only.

| Checkpoint | Result |
| --- | --- |
| A1-D3 | 32 passed, two remaining diagnostics. S2E4 → S2E5 survives consecutive return-query changes. No write at 499 ms, one at the original 500 ms, no second write. Covered an earlier response, retry, departure and changed generation. The retry test waits for the observable failure before acting. |
| A1-D2 | 34 passed, one remaining diagnostic. The real router reads one then two exactly once each on a combined ID/query change. A query-only change can retain an in-flight read. Context reloads and explicit mutation reads remain active. |
| A1-D1 | 36/36. A successful new work clears the previous saga error. An obsolete rejection cannot reintroduce it or hide a real current failure. All three original diagnostics passed together in `logs/d1.log` before moving code. |
| All fixes | 203/203 Angular. 137/138 targeted frames plus 24/24. R6-05 diagnosed independently against original assets and 42/42 on the unchanged relationships repeat. |
| B1 and B2 | 203/203 Angular at each step. After separating loading and local styles, 162/162 targeted frames and 24/24 supplemental before the route transfer. |
| B3 and B4 | A missing `MediaType` import stopped the first B3 compile. Corrected, then 203/203. Async coverage grew to 44 route tests. The first independent review identified one issue, described below. |

**Review.** The reviewer examined the cumulative application and tests including all five new files. On same-work query navigation, transient confirmations and a previous history position could persist. `review-red.log` reproduced two stale notices. A successful-navigation effect now refreshes notices and history separately from reads and tracking. The combined draft, notice and scroll test passed (45/45). Follow-up review raised a render-order risk with a plain field. A scroll-only test passed even before the signal change, so this second concern was preventive. Back and Enrich now both read a signal. The test verifies a 50 → 350 change without a notice change or forced render after navigation. Final focused review closed the issue with no remaining finding. The reviewer performed read-only inspection. The coordinator ran the checks.

**Final Windows validation.** `108-l12.4b/candidate-inputs.txt` covers 182 inputs including untracked files and the CSP configuration. SHA-256 `37946c59785f6bb758ac2319869fe0e40a3f8bed20724fce23b4d4c2f4217450`. The final build is `main-5VWL2QRY.js`. Logs and earlier build identities are in that archive.

- Same Angular commands as L12.4a, two workers. **213/213** in 18 files, **46/46** routed with no skipped diagnostics. Verified the three original successes in `logs/accept-routed.log`. All original assertions remain, including both halves of the A2 saga checks. New controlled responses cover rating and cover in both orders, re-added entries, stale generations, profile changes, destruction, late reads, redirects, failures and busy state. ESLint, Prettier and production build passed.
- Playwright with simulated IPC passed all 12 `node frontend/screenshots/capture.mjs <suite>` checks on this build. Suites were `random`, `collections`, `enrichment`, `library`, `catalog`, `creation`, `tracking`, `covers`, `comments`, `dashboard`, `ordering` and `discovery`. Separate final 252 and 24 comparisons both passed. The historical saga script remains deferred to #100.
- Backend, generated IPC, dependencies, SQLite and portable format are unchanged. Reuse the L12.3b workspace, contract and explicit SQLite 11 / portable v2 replay evidence above. No new Rust, live provider, native UI or persistence result. Integrated Windows and physical Android qualification remains due in L12.6.

**Bundle and CSS.** Angular initial raw size increases from 766.71 to 773.80 kB (+7.09, about 0.92%). Estimated transfer rises from 164.61 to 165.40 kB. The initial 500 kB warning remains, below the 1 MB error limit. Global CSS stays at 27.48 kB with the same file hash. The 11.22 kB Catalog warning disappeared after splitting the rules. Component warning/error limits remain 10/12 kB.

The original tag and integrated `6856cfd` have identical Catalog SCSS, lockfile and Angular configuration. Counting decoded UTF-8 bytes of the scoped style strings in the frozen and final production JavaScript gives 25,520 before, 21,878 for Catalog and 7,123 for WorkDetail now. The two copies of the 3,481-byte shared sheet account for the entire 3,481-byte increase in those strings. The remaining bundle increase includes the independent component, template and lifecycle code. Angular's per-file budget measurement precedes these scoped strings. No entire form sheet is duplicated or promoted to global CSS. This bounded cost preserves encapsulation and the original cascade. Keep loading and performance work in L12.5.

### Nine accepted decisions

1. A1-D3 preserves input, draft and the original 500 ms autosave deadline, including concurrency, failure and retry.
2. A1-D2 and A1-D1 remove duplicate reads and stale saga errors while retaining legitimate refreshes. The three diagnostics now pass as active regression tests.
3. Work, profile, generation and personal-entry isolation passed review. P2 was resolved. The scroll signal is a preventive safeguard.
4. WorkDetail owns all three detail routes with their guards. Catalog retains lists, creation and editing.
5. The accepted cost is 206 additional TypeScript lines and 7.09 kB of initial bundle growth, including 3,481 bytes from a second inclusion of scoped shared styles. Budget limits remain in place.
6. The owner accepted 213 Angular tests including 46 routed cases, 12 Playwright journeys with simulated IPC and the documented limits. Retain the seven evidence sets through L12.6 acceptance.
7. The 252 and 24 comparisons matched exactly. R2-08 and R6-05 were reproduced on v0.5.0. Future discrepancies still require individual investigation.
8. The existing R3-05 French average overflow at 320 px is scheduled for L12.4c in #109.
9. Keep `dd14e4d` and `8ac8979`. Deliver L12.4b in one application and test commit, then one documentation commit. The owner handles staging, commits and push.

The final documentation check matched all 182 inputs to the accepted candidate manifest and verified 1,982 entries across the seven top-level evidence manifests. The nested visual manifest was verified separately. Production, browser and test results are reused from the matching candidate.

## L12.4c targeted Catalog presentation

The owner definitively accepted L12.4c **8/8** without reservations on `main-HBVVUHHD.js` from `311d061`. Acceptance covers #100, #101 and #109 on `feature/100-catalog-visual-consistency`. [PR #112](https://github.com/Syht/vault-app/pull/112) integrated L12.4c and L12.4d at `1b8787a` (same tree as `ae78b44`) and closed #100, #101, #109 and #111. Windows and physical Android acceptance remains at L12.6.

- Windows, Node 24.22.1, Chromium 160.0.8195.19, simulated IPC. Angular 214/214 across 18 files, including 47/47 also run separately on routed details. ESLint, Prettier and production build passed. Existing initial warning at 776.05 kB against 500 kB, up 2.25 kB from L12.4b. No stylesheet warning or budget change.
- Both saga modes and creation, Collections, Catalog, Library, covers, tracking, Dashboard, comments, enrichment, ordering, random and Discovery completed. The unchanged Library script failed twice before a complete pass. A diagnostic copy reproduced an asynchronous URL change on accepted main at capture.mjs:246. Pagination added `?page=0&size=12` during grid quick add. The button was gone and membership visible. Keep this timing sensitivity visible for future replays. No change to pagination or its assertion.
- Complementary probes exercised keyboard removal and focus in create and edit, repeated removals, 44 px minimum targets, long contributor names, saga navigation by href, browser return and unlink. Disabled tag captures force the native button disabled property. Routed tests exercise failed homonym removal and pending saga controls. No screen-reader or native runtime qualification claimed.
- The owner accepted the selector-only repair, saga rows and unchanged association semantics, removal affordances and restored focus, and the 216 rating cases per version. The 46 historical and two supplemental differences against L12.4b are accepted. The cumulative tag comparison has 70 differences, including 24 accepted earlier. Preserve the existing budgets and use integrated L12.4 for L12.5 measurements.
- The five-commit split isolates the historical selector from the new saga row size assertion. Both saga modes pass independently at each of the two #100 checkpoints.
- See the [strict comparison register](lot12-regression.md#l124c-change-register). The presentation edits leave command contracts, SQLite, permissions and dependencies unchanged. Coordinator diff review only.

## L12.4d read-only dialogs

[Issue #111](https://github.com/Syht/vault-app/issues/111) on `feature/100-catalog-visual-consistency` from `86bc6bd`. The [inventory and results](lot12-regression.md#l124d-dialog-inventory-and-change-register) cover 15 HTML declarations and one inline Angular template. Only the CSV chooser and preview qualify. The owner definitively accepted L12.4d **9/9** without reservations on `main-YJEPFJI7.js`. [PR #112](https://github.com/Syht/vault-app/pull/112) integrated L12.4c and L12.4d at `1b8787a` (same tree as `ae78b44`) and closed #100, #101, #109 and #111. Integrated Windows and physical Android checks remain at L12.6.

- Windows, Node 24.22.1 and Chromium 160.0.8195.19 with simulated IPC. Production `main-YJEPFJI7.js` passed, initial 776.47 kB (+0.42 kB from 776.05 kB). The original 500 kB warning remains. No budget changes. Angular 214/214, ESLint, Prettier and diff checks passed. Reused the complete Angular run and build after test-only changes. Repeated lint and formatting on the final scripts.
- Both CSV consumers passed the dedicated checks. Browser tests cover tab order in both directions, focus-visible, displaced triggers, keyboard, mouse, touchscreen taps, drag from inside to outside, long text scrolling, pending saves and stacked dismissal. Negative outside-click probes cover ordering, saga association, collection editing and delete confirmation, and personal comments. Other protected declarations were classified by inspection and existing tests.
- CSV import standard, dialog, followup and recipe-feedback, ordering, comments, collections, sagas final-review, creation, portability and Library completed. Library initially failed twice at capture.mjs:246 on quick add, then passed unchanged. The earlier pagination timing diagnosis remains relevant. The failing runs did not record URL values, so the exact cause for these two runs is unconfirmed.
- The independent Sol 6.2 medium review found a P2 language initialization order dependency and P3 trailing whitespace. Separate English import and French catalog pages, formatting correction and targeted replays resolved both. The follow-up inspected the final scripts, focus handling and delayed close behavior and reported no remaining findings. The coordinator executed the browser comparisons.
- The owner accepted all 11 completed browser journeys with simulated IPC, the review follow-up and the six R7-01 and 18 B3 preview differences. Full matrices preceded the R4-02 script correction. Both versions then passed the 42-case targeted replay with the recorded R2-08 variants. Keep the two original Library failures per version and the unchanged third-run successes. The [controlled investigation](lot12-regression.md#library-quick-add-diagnostic) reproduced an assertion race on both builds. Attribution of the original failures remains open.
- Recheck initial bundle size and loading behavior in L12.5 without raising budgets. Preserve the [nine archives and separate diagnostics](lot12-technical-plan.md#evidence-retention) through L12.6 acceptance.

## L12.5a · C2 characterization (#113)

The owner definitively accepted [L12.5a and its six decisions](lot12-c2.md#owner-decisions) **6/6 without reservations**, including the independent review and measurement limits. Native Windows production probes exercise real IPC with disposable storage. This is diagnostic evidence, with grouped Windows and physical Android acceptance still due at L12.6.

- Before the final retention-order and exact archive byte assertions, the release core suite `cargo test --locked --offline --release -p vault-core` passed 185, one opt-in ignored. The [frozen replay](lot12-regression.md) separately used copies of the original schema 11 SQLite file and portable v2 archive. Verified the exact line `test profiles::tests::portability_tests::replay_frozen_database_and_portable_backup ... ok` and 1 passed, 0 failed, 0 ignored in replay.log.
- [Portability tests](../crates/vault-core/src/profiles/tests/portability_tests.rs) now characterize revision-only identity, a personal JPEG mutation after capture, publication of the earlier snapshot, rejection of invalid staging without losing the previous backup, interrupted workspace cleanup, all five retention levels and additional profile, attribution, source, cover and rating mutations. The final targeted portability group passed 13 tests with the opt-in replay ignored. It also checks modification-time ordering, UUID ties, legacy daily files, intact retained archives and exact captured bytes. Existing cases retain safety separation, full restore and rollback coverage.
- Native release `csv_refusal_requires_a_live_unclaimed_preview` passed 1/1. Angular CatalogImport and Shell passed 15/15 with Node 26.15.0. These include repeated refusal, retained decisions, expiry, ambiguous transport and invalid counts. See the C2 record for concurrent real IPC checks, reactivation, changed days, repeated equal content, interruption and publication failure.
- Closeout matched the test source and [aggregator](../scripts/lot12/c2-summary.py) to the archived copies. All nine negative aggregator cases were rejected. Recomputing the audit, paired differences, summary, transaction rows and detailed summary on copies produced five byte-identical tables. The [ten evidence sets](lot12-technical-plan.md#evidence-retention) and separate diagnostics passed checksum verification. No startup or backup campaign was repeated for closeout.
- [#114](https://github.com/Syht/vault-app/issues/114) tracks incomplete retention after successful publication. The two successful retries left an excess file. The preference re-save restored the limit. No backup loss was observed. At C2 closeout this P2 remained outside #113. [PR #117](https://github.com/Syht/vault-app/pull/117) subsequently closed it.

## L12.5b · capture readers (#113)

The owner definitively accepted [L12.5b locally, 7/7](lot12-c2-results.md#accepted-decisions), including the independent review and documented limits. C alone is retained. [PR #115](https://github.com/Syht/vault-app/pull/115) integrated both steps at `ac11987a` (same tree as `6509f53`) and closed [#113](https://github.com/Syht/vault-app/issues/113). Only capture reuses the readers across works. The initial trigger and all production frontend files are unchanged.

- Release Core passed 187 tests with one opt-in ignored before the explicit film/book/film sequence. After adding that deterministic sequence to the same test, the release suite again passed 187 with one ignored. Both dedicated runs on isolated copies logged `test profiles::tests::portability_tests::replay_frozen_database_and_portable_backup ... ok` and one pass. Both Clippy checks for Core with all targets and warnings denied passed, as did rustfmt.
- The targeted test checks ordered works, grouped sources and ordered attributions, empty results, rebinding, decode failure and a clean subsequent capture. The existing suite exercises concurrent post-capture mutation, invalid JPEG rejection, verified publication, all retention levels, manual and safety separation, full restore and rollback. See the [regression gates](lot12-regression.md#c2-regression-gates).
- Native release CSV admission passed 1/1 on the same production sources. The 15 L12.5a Angular tests remain applicable to the unchanged Shell and CSV UI. No production visual change. Preserve the Library quick-add diagnostic and its strict assertions. Native integrated Windows and physical Android qualification remains due at L12.6.

The first oracle comparison reused the same executable for both arms and was rejected. Forced rebuilds with distinct hashes yielded five matching archive pairs at fixed time, including JPEG bytes, content fingerprints and exact reexports after full restore. Two additional native IPC pairs matched the corresponding files at 100 and rich 1,000 works. Concurrent CSV tests preserved the preview and decisions on `csv_preview_busy`, applied exactly once on explicit retry and rejected token replay. Instrumented C reproduced #114 without observed aggravation.

Local closeout verified the four Rust files against the archived diff and hashes, the [eleven evidence sets](lot12-technical-plan.md#evidence-retention), separate diagnostics and both ZIPs. The L12.5b ZIP reproduced ten local tables and rejected eleven malformed ledgers. The owner reported independent external confirmation of four comparable tables, counts, paired calculations, the eleven negative cases and the Rust diff. Native campaigns ran locally. Keep the [integrated qualification checks](lot12-regression.md#c2-integrated-qualification) open, including initial publication before any fallback and profile selection during capture.

## Daily retention recovery design (#114)

At phase 1, GitHub main and local main matched `ac11987a`. The integrated tree equals the accepted C2 head `6509f53`. Rechecked 3,953 primary entries across eleven sets, the nested 25, #109, eight Library quick-add entries and both 20-file ZIPs. Reuse the C2 validation above without repeating performance campaigns.

The two archived real IPC cases confirm excess retention. [Thirteen additional Windows cases](lot12-retention-recovery.md#evidence-and-risk) ran in two isolated Core test invocations with adapted native command bodies. They reproduce partial pruning, committed preferences despite errors, process interruption and loss of a fresh or last valid daily under adverse selection. The tests characterize existing behavior. They do not validate a correction or exercise a new IPC build. Keep `.agent/native-validation/114-phase1/` separate from the eleven historical sets through L12.6 acceptance. The owner accepted the [design](lot12-retention-recovery.md#accepted-design-and-phase-2-status) 10/10. See [G2 acceptance, recovery and residual limits](lot12-retention-validation.md#owner-acceptance-and-final-recovery-check).

## G2 integration and daily publication diagnosis (#116)

[PR #117](https://github.com/Syht/vault-app/pull/117) closed #114 on 2026-12-22 at `5c604ce3d19a4ad253d4bb131b4c0f4ec4934695`. Verified the accepted `ffd5a15` tree, 24 G2 source hashes, validation executable, synthetic input and the separate #114 manifests (8 + 135 + 130 + 16 entries). Prior G2 automated checks and recovery experiments retain their original scope.

New [#116 Windows IPC evidence](lot12-daily-publication.md#experimental-matrix) reproduces both omissions, including a real restart with only a damaged daily. Five completed processes produced 48 daily reports. One additional empty-fixture attempt timed out before commands and succeeded on a targeted retry. These results characterize the integrated baseline. Keep phase 1 evidence through L12.6 acceptance.

## Daily validation and guarded removal (#116, 2A/2B)

The owner accepted [all seven decisions](lot12-daily-publication.md), including B for volatile reuse and pre-deletion qualification. The [intermediate record](lot12-daily-validation.md) distinguishes the two additional failing reference tests from the Windows Core and native Rust checks, frozen replay, independent review and targeted costs. At this accepted checkpoint the new protections were active on removal paths and automatic publication still used historical shortcuts.

## Daily coverage and recovery (#116, 2C/2D)

The [local qualification record](lot12-daily-results.md) separates historical failures, the pre-activation search failure, paired timing builds and the final Windows functional binary. The owner definitively accepted the complete candidate and all eight decisions. Finalization matched all 19 application and test files to the qualified snapshot and verified the archived evidence. [PR #118](https://github.com/Syht/vault-app/pull/118) integrated the accepted tree at `a596517` and closed #116. The integrated Windows and physical Android recipe belongs to L12.6.


## CSV transfer performance (L12.5c, #119)

The [C1 report](lot12-csv-performance.md) records the integrated reference, discarded measurements, paired Core and Windows IPC observations, independent review and frozen replay. The nine export fixtures matched byte for byte. The owner definitively accepted both C1 changes. The accepted Rust sources matched the evidence manifest. The external counter-analysis independently audited the recorded evidence. [PR #120](https://github.com/Syht/vault-app/pull/120) integrated the accepted tree at `dc312737` and closed #119. Keep the #119 evidence separate through L12.6 acceptance.

## Angular loading (L12.5d, #121)

[Initial loading evaluation](lot12-angular-loading.md). Separate Catalog and detail imports, unchanged encapsulation and budgets. Angular passed 233 tests in 19 files, ESLint, Prettier and production build. The initial warning remains at 501.22 kB. All 264 + 36 simulated visual comparisons matched. Four Windows pairs and one successful offline replay with real IPC are separate from physical Android and integrated acceptance. Independent review of that loading experiment was favorable.

[Post-write revalidation](lot12-angular-loading.md#revalidation-and-limits) follows two externally confirmed failures on that build. The correction passed 119 targeted and 248 total Angular tests, lint, formatting and production build. The new warning is 2,235 bytes above 500 kB. Four injected Windows failures with real IPC and two unblocked controls passed. Browser checks cover 24 recovery views, eight refused or uncertain cases, two races and enrichment. Of 300 nominal pairs, 298 matched exactly and two reproduced historical sort renders. Independent re-review resolved both findings with qualification limits recorded. The owner [accepted the corrected candidate locally, 3/3](lot12-angular-loading.md#local-acceptance) on `main-LTNTWBKW.js`. [PR #122](https://github.com/Syht/vault-app/pull/122) integrated C4 at `34dfddb` (same tree as `2d96320`) and closed #121. Integrated Windows and physical Android qualification remains due in L12.6.

## UI consistency and reuse audit (L12.5e.1, #123)

The [audit and coverage register](lot12-ui-audit.md) records observations on integrated `34dfddb`. The isolated production build reproduced the initial 502,235 bytes and its existing warning. The browser catalogue contains 700 current simulated-IPC screenshots, 51,556 DOM observations, 60 palette probes, two reused C4 originals and 30 comparison boards. Initial comment and sort guard assertions failed before the expected values rendered. With two waits in a local script copy, the three guard journeys passed all six configurations. Keep the failed trials alongside the successful samples. Separate interaction probes document open findings including cancellation and selection during a pending write.

Retain `.agent/artifacts/123-ui-technical.zip`, `.agent/artifacts/123-ui-graphics.zip` and the [local evidence locations](lot12-technical-plan.md) through L12.6 acceptance. This audit introduces no application change or new reference. No new Angular unit suite, native qualification or CI is claimed. The owner subsequently [accepted the audit](lot12-ui-audit.md#owner-decisions) 14/14 without reservation. The external check did not build Vault or execute Angular or native journeys.

## UI design evidence

The owner accepted [E1](lot12-ui-audit.md#owner-decisions) **14/14** and [E2](lot12-ui-design.md#accepted-design) **7/7**, including the [guide](ui-conventions.md) and [matrices](ui-interactions.md). [PR #124](https://github.com/Syht/vault-app/pull/124) integrated #123 at `a36a801` (same tree as `7701aec`) and closed the issue. Integrated native qualification remains with L12.6. Keep both E1 archives above and `123-e2-technical.zip` and `123-e2-graphics.zip` under `.agent/artifacts/` through L12.6 acceptance.

Reused all 20 hash-verified JavaScript and CSS assets from the isolated E1 production build of `34dfddb`. The coordinator ran fresh simulated-IPC browser journeys with the E1 harness extended outside Git. The 34 states at 1440 × 900, 390 × 844 and 320 × 740 in both themes give 204 current/simulation pairs, 408 originals, 18 design boards and 130 crops. Paired FR/EN examples cover pressure points, not every state. Current frames use real Angular components. Historical simulations used temporary CSS or DOM changes, including focus and disabled-state examples. Identical pairs are controls. No root horizontal overflow was measured. Sticky occlusion and real input behavior require subsequent checks.

For [V09](lot12-ui-audit.md#v09--comparison-and-status-text) the 14,120 readings include repeated cases, 5,080 current and 5,200 simulated ordinary text readings, 3,000 marker readings and 840 status CSS controls. The latter temporarily substitute status attributes without claiming an underlying data transition. Python independently reproduced the sRGB calculations. The lowest ordinary text ratio in the historical simulation was 4.807:1. These images use the superseded 50% mix wherever positive text changed. None shows the accepted Emerald treatment. A separate light-theme CSV file-step probe recorded 300 label observations at 25 widths in FR/EN. A trial limit of 360 px left breaks at 361 and 365. The accepted 380 px limit kept all tested words intact. The preliminary hidden-input and replaced-selector harness failures were resolved in the local copy. Additional aligned captures expose comparison values clear of the sticky footer. No new build, permanent test, unit suite, native run, CI, baseline or functional correction is claimed.

### External E2 assessment

The external reviewer verified the four E1/E2 ZIP hashes, 47 technical and 431 graphical E2 manifest entries, 408 capture hashes and 204 pairs. They examined all 18 boards, compared 130 crops with their originals, independently recomputed 14,120 contrast ratios, examined 300 supplementary CSV step observations and confirmed that the 20 Angular assets matched across inventories. They reviewed relevant sources and reuse directions and assessed three additional P04 color alternatives. They supported the design with the owner’s clarifications about picker stability, focus and recognizable green. They did not rebuild Vault, run Angular suites, replay application journeys or qualify native platforms. See the separate [internal review and limits](lot12-ui-design.md#internal-independent-counter-review).

### Emerald projection and implementation gate

During finalization the coordinator independently rechecked all four archive hashes, all 981 E1 and 478 E2 manifest entries, local PNGs, asset inventories and the 14,120 ratios. To reproduce the projection, take the simulated rows of `data/contrast.csv` in the E2 technical ZIP. Replace only the foreground of the positive CSV offers (missing, more precise, complementary), enrichment offers (missing, more precise), Create badge and success title with `#00743D` in light or `#50D78D` in dark. Keep recorded backgrounds and other text intact. Linearize the serialized sRGB channels before computing relative luminance and contrast. The separate offline script, CSV and summary live in `.agent/tmp/123-final/`. The historical archives remain unchanged.

| Ordinary text from ten palettes, two themes and three widths | Observations | Projected minimum, approximate | Limiting case |
| --- | ---: | ---: | --- |
| Emerald light | 450 | 4.885123:1 | Garnet, more precise enrichment |
| Emerald dark | 450 | 7.107605:1 | Amber, more precise enrichment |
| Entire simulation after substitution | 5,200 | 4.807052:1 | Lagoon light, unchanged À enrichir badge |

Separately, 480 earlier completed step checks projected with Emerald reach at least 5.5808:1. The 60 final checks kept in surface ink on accent reach at least 5.7843:1. These markers are outside the ordinary text count. These projections do not validate pixels or the future cascade. In L12.5e.3b check computed colors and visually review actual rendering across all ten palettes in both themes. Require unrounded ordinary text contrast ≥4.5:1 and clearly green emphasis. Refer any material change to the owner. No new browser or native campaign ran during finalization.

## Angular interactions #125

The [interaction register](lot12-regression.md#interaction-changes-125) tracks the local L12.5e.3a candidate against `a36a801`. No IPC, database, native, dependency or budget changes. The accepted [dialog matrix](ui-interactions.md) remains the contract. [PR #126](https://github.com/Syht/vault-app/pull/126) integrated the accepted candidate at `71fca42` and closed #125. See [final acceptance](#final-acceptance-of-125).

- On the unchanged application, eight focused tests failed and 74 passed in the Catalog run. Failures covered overlapping lookup and apply, mutable pending controls, stale Saga reads after destruction or a route change, stale editable membership after failed refresh, duplicate Collection refusal ownership, missing safe focus and invalid-field focus. Earlier fixture failures are retained separately.
- The E1 production assets match all 20 recorded hashes. The integrated frontend tree is unchanged from E1. Playwright used Chromium with simulated IPC, at 1440 × 900, 390 × 844 and 320 × 740 in both themes. Paired FR/EN runs cover the picker, destructive dialogs and form validation. Separate French runs cover write locks, profile-sensitive identifiers, read-only recovery, discard, comments, sort and B3 layers. Angular tests cover profile generations and destroyed callers.
- Original candidate, 2026-12-23. All 266 Angular tests passed in 19 files (C4 reference 248). ESLint, Prettier and production build passed. Recovery tests force two failed reads, block stale edits and duplicate writes, and allow one replacement pagination update after recovery. Reopen checks verify the saved rows and exclusions. Work detail retries return focus to Add for both association types.
- Initial 502,547 bytes vs 502,235 (+312, including +380 in bilingual catalog messages and −68 net elsewhere). The existing 500 kB warning remains, 2,547 bytes over. No new warning. Global CSS unchanged, largest scoped stylesheet 8,005 bytes. Thresholds remain 500 kB/1 MB and 10/12 kB. Deferred JS rose from 377,055 to 389,603 bytes for the local template, validation and recovery changes. All six lazy entries remain separate. Catalog and WorkDetail static import closures are 227,769/10 and 112,146/6 bytes/files, with 40,148 shared bytes and a 299,767-byte union. Neither pulls in the other entry.
- 132 paired FR/EN observations (11 states × 3 widths × 2 themes × 2 languages). A second click changed the reference count from one to two during the pending write and focus fell to BODY. The candidate keeps one selected item, a focused heading, one status region and unchanged dialog and action boxes during save. The single reserved line adds 23.19 px at rest. At 320 px in English a two-line Saga refusal moves Add down 11.59 px after the response. Both buttons and the message remain visible in both themes. Shift+Tab, Tab and Escape produced no second write.
- Strict unchanged comparator, 66 pairs within the 162 final supplemental frames. All pixels match. Six R6-03 records differ only in focus (BODY to Cancel), so the comparator returns a difference. Earlier R6-05 runs differed by 109 pixels at the native search clear control at 320 and 1440 dark, then at 1440 dark alone. Each 42-view replay matched the reference hashes. Cause unproven. Runs overlap and are not additive.
- Chromium accessibility tree, 12 French observations. Title and Chapters have distinct localized names and error descriptions after the intermediate duplicate was corrected. A simulated release-date refusal survives an unrelated local title failure and each correction clears only its own error. The existing date hint describes the format, not a specific calendar cause. B06 synchronization fixes do not establish lost user input.
- Read-only Architect analysis identified stale writes, cross-context reads and retry risks. The Reviewer requested surviving focus after successful association retries. Follow-up review cleared that reservation, including repeated failures and resize. Final B04 review found no material regression. Local evidence is retained separately through L12.6 acceptance.
- No native run or actual screen reader was involved. During L12.6 check WebView keyboard traversal and Escape, Android Back and soft keyboard occlusion, announcement count and real profile changes with a delayed write. Keep the integrated Windows and physical Android qualification and the C4 confirmed-write checks.

### Follow-up after external review

The external review of the original #125 candidate verified both ZIPs, 1,456 manifest entries and 1,152 capture records. It reconstructed the 28 changed files, checked compiled assets and recalculated the graphic comparisons and replays. The reviewer examined the Angular logs. The original measurements above remain a separate record.

| Decision | Revised candidate |
| --- | --- |
| A01 | WorkPicker stays as reviewed. The owner accepted the additional 23.19 px at rest and the 11.59 px movement after a two-line English refusal at 320 px. |
| A02 | Angular reproduced stale collection rows after a confirmed deletion and two cancelled navigations. The corrected view drops those rows and commands, announces the deletion and focuses Back to collections. Repeated recovery attempts navigate only. A late read, resize, different route or profile cannot restore the deleted view. |
| A03 | Read-only addition recovery, profile and ID checks remain covered by the final suite. |
| A04 | The owner accepted local cancellation, draft, stacking and safe-focus behavior. Final Saga and Collection confirmations use Supprimer / Delete, with explicit titles and consequences. At default text size both buttons fit on one row and remain 44 px high in the measured matrix. At 200% root text size the actions can wrap and the destructive action remains keyboard reachable. |
| A05 | Preserve first-invalid-field focus, descriptions and independent server errors. Improve the FR/EN date help in L12.5e.3c to explain both supported formats and calendar validity. |
| A06 | Keep the original suite, graphic comparisons, replays and intermittent native search clear-control differences in their original evidence. |

The revised suite passed 273 tests in 19 files, including seven new deletion cases. ESLint, Prettier and production build passed. The initial bundle is 502,655 bytes (+420 vs C4, +108 vs the original candidate). Deferred JS totals 390,978 bytes and all measured JS/CSS totals 893,633 bytes. The initial increase over the original candidate includes 135 bytes of bilingual catalog strings and a net reduction of 27 bytes elsewhere. All six lazy entries remain separate. The largest scoped CSS stays at 8,005 bytes. The existing initial warning remains, 2,655 bytes above the 500 kB threshold. No budget or global CSS change.

Chromium with simulated IPC covered FR/EN, both themes, and 320 × 740, 390 × 844 and 1440 × 900. The strict comparison includes 44 paired nominal frames, with 32 intentional confirmation differences and 12 identical destinations. In the 42-view relationship check, the six R6-03 confirmation records changed as expected and the other 36 matched. Recovery checks covered a rejected navigation, two further rejections and a successful return with one recorded deletion. Angular tests cover false navigation results and context changes. Physical device and native validation remain in L12.6.

The independent read-only Reviewer (GPT-6.1 Terra medium) approved the A02/A04 correction. The owner subsequently accepted the revised candidate under R01–R05.

### Final acceptance of #125

The owner accepted L12.5e.3a locally, with A01–A07 and R01–R05. PR #126 integrated #125 at `71fca42`. Native Windows and physical Android qualification remains in L12.6. The four-commit delivery and subsequent increment boundaries remain part of the accepted trajectory.

| Decision | Accepted outcome and follow-up |
| --- | --- |
| R01 | The Collection and Saga final buttons use Supprimer / Delete. Explicit titles and descriptions, safe initial focus on Cancel, focus return and drafts are preserved. The two 44 px actions share a row in the qualified normal-size configurations. The French dialog at 320 px is 50.39 px shorter. The solid red final action and broader destructive styling remain in L12.5e.3b. |
| R02 | A02 is resolved. External analysis first reproduced the stale rows by executing extracted TypeScript with simulated dependencies. The Angular test then reproduced them through the actual Catalog and CollectionEditor templates after one confirmed delete and two cancelled navigations. A confirmed deletion immediately retires the obsolete rows and controls, announces the result and focuses the return action. Retries navigate only. Route and profile guards and read invalidation protect against late results. Repeated navigation failures keep a single write. A refused write preserves its existing behavior. |
| R03 | At 320 px with 200% root text, the French Supprimer and Annuler labels can break inside words and the destructive Collection action can start outside the visible area. Chromium reached the action by keyboard and confirmed that its center became accessible after focus moved. Device accessibility qualification is deferred. [L12.5e.3b validation](lot12-ui-design.md#enlarged-text-checks-for-l125e3b) covers word breaks, stranded characters and punctuation, available width, scrolling, focus, touch, keyboard and requested text size. |
| R04 | Accept the revised 273 tests including seven A02 cases, lint, formatting, production build and favorable independent review. There are 32 intended confirmation differences, 12 identical nominal destinations, six intended Collection differences among 42 relationship views and 12 recovery destinations identical to their nominal counterparts. Keep the original result of 266 tests and its overlapping capture campaigns separate, including the intermittent 109-pixel differences of unestablished cause. Preserve WorkPicker spacing, confirmed-add recovery, Escape and draft safeguards, field validation and the planned bilingual date-help refinement in L12.5e.3c. |
| R05 | Deliver four verified changesets for one #125 PR. The first three were compiled in isolation and passed 142, 143 and 144 targeted tests respectively. The fourth incorporates cross-journey captures and validation documentation and retains the qualified application snapshot. |

The revised production graph totals 502,655 initial, 390,978 deferred and 893,633 total JS/CSS bytes. The initial increase is 420 bytes from C4 and 108 bytes from the first #125 candidate. All six deferred entries, C4 boundaries and budgets are preserved. The existing 500 kB warning is exceeded by 2,655 bytes.

The final external analysis verified the two original archive hashes, the 182 and 354 supplemental manifest entries and indexed screenshot hashes. It reconstructed all 28 working files from the complete patch and reproduced them by applying the four patches in sequence. It verified the 44 confirmation and destination pairs, the 42 relationship pairs, the 12 recovery destinations and the supplied compiled asset sizes. The external reviewer examined Angular and intermediate validation logs. Local Angular execution, Chromium with simulated IPC and external verification each retain their recorded scope.

### Evidence retention for #125

Retain the four ZIPs under `.agent/artifacts/` through L12.6 acceptance. The initial pair is `125-ui-technical.zip` and `125-ui-graphics.zip`. The revision is `125-ui-technical-supplement.zip` and `125-ui-graphics-supplement.zip`. Keep `125-ui-SHA256SUMS.txt` and `125-supplement-SHA256SUMS.txt` with them. Preserve the original reproductions, scripts, logs and measurements under `.agent/tmp/e3a/` and `.agent/screenshots/e3a/` and the separate follow-up under `.agent/tmp/e3a-revision/` and `.agent/screenshots/e3a-revision/`. The documentary closeout files and four final patches are under `.agent/tmp/125-final/`. All are local and excluded from Git.


## Visual roles and contrast #127

PR #126 integrated #125 at `71fca42d60c1b8cd1c80c9ca0b76d8cf23f671ed`, with the same tree as the accepted `d5966f5`. The owner accepted L12.5e.3b locally without reservations. PR #130 integrated it at `cc4a548d92e14ad27d71c68ea6b8d050b30e22d9` and closed #127. The tree matches `54abf279473bc9dbf0cb26d2330086f5befaa25b`. See the [intentional changes and exceptions](lot12-regression.md#visual-roles-and-contrast-127).

### Initial #127 candidate

- Angular 273/273 across 19 files, ESLint, Prettier and production compile passed. Optional Playwright `visualRoles` checks keyboard focus, 200% confirmation, draft preservation, label and Space activation, forced-color checkbox fallback with reduced motion, provider density and CSV layout. The adjacent #125 interaction, recovery, focus and passive dialogue journeys passed.
- Measured 9,880 contrast observations on each production build. The reference had 1,708 below 4.5:1 across texts and markers. The candidate had zero among those measured. Ordinary text minimum 4.807052:1 (Lagoon light, To enrich on the existing badge tint). Positive offers minimum 4.885123:1 (Garnet light) and 7.107605:1 (Amber dark), measured on the enrichment proposal. Tested visible states across 10 palettes, two themes, three widths, FR/EN and selected and unselected rows. These values match the E2 estimates to the reported precision. The lowest marker ratio was 5.580895:1. The checks use computed foregrounds and accumulated painted backgrounds without rounding for acceptance.
- The five primary icon sites were checked in five states across 20 palette/theme combinations. The additional quiet-danger Saga witness used the same state matrix. Compare neutral controls and scopes in the companion evidence. Provider width boundaries were exercised at 599/600/601 px, CSV at 379/380/381 px, and also at 320 px with enlarged text. Compact preferences include desktop coarse pointer. Chromium confirmed actual pointer and focus reach within the 200% confirmation, rather than estimating from widths.
- There are 244 strict same-name baseline/candidate pairs and 66 adjacent #125 control pairs. The latter include 58 identical pairs, six intentional Collection confirmation differences and two narrow CSV background layout differences behind B3-04. The dedicated baseline/candidate replay reproduced the same narrow backdrop difference in both themes and preserved the focused Close rectangle. The comparator and historical references were preserved. The [regression register](lot12-regression.md#visual-roles-and-contrast-127) distinguishes those expected changes.
- Initial 502,655 → 503,701 bytes (+1,046), including global CSS 27,866 → 28,607 (+741). Deferred 390,978 → 392,341 (+1,363). Total 893,633 → 896,042 (+2,409). Largest scoped CSS stays at 8,005. Retain the six lazy entries and Catalog and WorkDetail separation. Existing warning 3,701 bytes above 500 kB. No new budget warning or budget change.
- The read-only Reviewer found no material issue with cascade, indirect consumers, custom choices or preserved interaction paths. The review was independent of the test execution. Chromium used fixture IPC, so integrated WebView, device touch and keyboard, actual forced colors and assistive announcements remain in L12.6.

External review checked the two manifests, rebuilt the 22-file patch, verified 852 capture hashes and compiled resources, and recomputed all 19,760 contrasts and the 244 and 66 comparisons. Both affected CSV preview interiors matched. Across revisions the external reviewers assessed Angular results from logs. The executions reported here were local.

### Profile layout revision B04

External inspection identified a risk in the shared wrapping rule. Local Chromium reproduction at 320 px with a synthetic 255-character name without spaces gave 3,809 px of content at 100% and 7,610 px at 200% for 294 px available. The native constraints examined impose no explicit length cap. Even an ordinary French case reached 364 px at 200% and could push Close outside the header.

The [profile-only correction](lot12-regression.md#visual-roles-and-contrast-127) brought scroll width to 294 px across 64 geometry observations. The full name and consequences remained available. Of 48 strict comparisons, 24 changed as intended and 24 matched, including all 16 WorkDetail views. An intermediate sticky-footer build matched all 148 Collection, Saga, provider and preferences controls. Two independent read-only reviews covered wrapping and header scope, then sticky positioning. Both were favorable. The coordinator checked the subsequent opaque strip and divider in final captures and reran the profile matrix and visual role checks. External review accepted the technical correction and retained the final button wording for follow-up.

### Final profile label and owner decisions

Only the profile template and its Playwright assertion changed from B04. The final button now uses `catalog.deleteAction`. In 64 strict comparisons, the 48 profile changes were expected and 16 WorkDetail controls remained identical. At 320 px both actions fit in one row at 44 px high and stack at 88 px with 200% text. The French final button previously needed 121.5 px at 200%. Cancel retained initial focus, keyboard traversal and trigger restoration passed, and scrolling exposed the last line above the footer.

The final external review verified the 48 supplement entries, historical archive digests, reconstruction from both the integrated tree and B04, 64 geometry records and the 64-pair register. It independently recomputed the eight image pairs supplied individually in the lightweight supplement.

- **B01–B03** retain Emerald, proposal weight 600, badge backgrounds and Invalid ink, white primary icons, quiet destructive entry, solid final deletion and the 296 px Collection/Saga dialogs with stacked actions at 200%.
- **B04** raised the profile overflow issue resolved above. **B05** retains 44 px/16 px providers and 40 px/14 px desktop preferences, rising to 44 px/16 px on narrow or coarse-pointer layouts. **B06** accepts the responsive CSV markers, six Collection changes and two backdrop differences. **B07** retains the initial qualification, budget limits and three-part delivery.
- **R01** accepted the layout and requested a shorter final verb. **R02** retains Cancel focus, opaque sticky footer, divider and vertical scrolling. **R03** accepts the scoped comparisons with their revision boundaries. **R04** retains the B04 build and tests as the label baseline. **R05** assigns profile code and regression coverage to the first change.
- **L01** closes R01 with Supprimer / Delete and preserves the explicit menu, accessible names, title and full description. **L02** adopts the [scope rule](ui-conventions.md#final-action-labels). **L03** accepts the final qualification and three commits for one #127 PR. Keep the [five archives](lot12-technical-plan.md#evidence-retention) through L12.6 acceptance.

| Angular production bytes | Initial | Deferred | JS and CSS |
| --- | ---: | ---: | ---: |
| Integrated #125 | 502,655 | 390,978 | 893,633 |
| Initial #127 | 503,701 | 392,341 | 896,042 |
| B04 | 504,304 | 392,341 | 896,645 |
| Final label | 504,310 | 392,341 | 896,651 |

Both follow-ups passed 273 Angular tests, ESLint, Prettier and production builds. Final global CSS is 29,186 bytes, largest scoped sheet 8,005. Six lazy entries and C4 boundaries remain intact. Budgets are unchanged, with the historical initial warning now 4,310 bytes above 500 kB. The profile changes leave the earlier contrast scopes intact.

All browser results use Chromium with simulated IPC. At 200% the page behind the veil can still reach 344 px on a 320 px viewport. L12.6 must check integrated Windows and physical Android for touch, keyboard, scrolling long descriptions, readable consequences and reachable actions.

## Feedback and language #131

The owner definitively accepted L12.5e.3c locally, **7/7 without reservations**, within the limits below. [PR #132](https://github.com/Syht/vault-app/pull/132) integrated the accepted head `42708cf8553a6e64f3faa80dcd5a9de73411476a` into main at `eca07f9c1cbaf05be7d5fa1e2dca9ed94f52a231` and closed #131 as completed. Both trees are `874f063d9cd803bbf1fe2f7bc78711d7d0c74c2d`. [PR #130](https://github.com/Syht/vault-app/pull/130) integrated #127 at `cc4a548` with the approved tree and closed that issue.

### Qualification and provenance

The qualified patch against `cc4a548` covered 41 modified files and the new `discovery-settings.spec.ts` (+1,223 / −250). Its SHA-256 is `e892f6a09bc6b65ca991c0bbd9e8f0c884fdf480b9f7512b715832d7cf148812`. This identifies the state before documentation closeout. The [evidence plan](lot12-technical-plan.md#evidence-retention) preserves both original archives separately from the later documents and split.

| Angular production bytes | Initial | Deferred | Total JS/CSS | Global CSS |
| --- | ---: | ---: | ---: | ---: |
| Integrated #127 · `main-AZ25JWGY.js` | 504,310 | 392,341 | 896,651 | 29,186 |
| Accepted #131 · `main-57NNPAHX.js` | 509,654 | 399,318 | 908,972 | 29,374 |

Angular passed 301/301 tests across 20 files. ESLint, Prettier and production compilation passed. The six lazy entries and independent Catalog and WorkDetail loading paths remain intact. The largest scoped sheet is 8,005 bytes. The owner accepted the initial warning of 9,654 bytes above 500 kB. Keep budgets unchanged and track cumulative size at L12.5e.4. Core, SQLite, IPC contracts and native restoration mechanisms are unchanged.

The [comparison series](lot12-regression.md#comparison-series-for-131) distinguish retained and final builds. Chromium used simulated IPC. Of 544 pairs, 110 matched including metadata, 432 had reviewed visual differences and two differed only in metadata. The 20 boards complement the original captures. All 10,200 samples across ten palettes and both themes met 4.5:1 before rounding. The minimum was **5.134078827540197:1**. Emerald is retained.

During documentation closeout, isolated application of the first four patches passed production builds and targeted Angular checks of 167, 124, 13 and 35 tests respectively. The selections overlap. The fifth state reproduced the qualified frontend hashes, so its original full suite and build remain applicable. The sixth patch changes documentation only.

### Independent reviews and external analysis

The internal read-only Reviewer (GPT-6.2 Sol, medium) identified startup recovery ambiguity, missing credentials, CSV field labels and partial results during refresh. The resumed review checked these corrections and addressed a diagnostic lost on a refused credential change and a draft at risk after uncertain removal. Follow-up review identified a silent navigation veto and then an obsolete prompt after supersession. The owner authorized an explicit leave decision. The Reviewer checked the corrections, including navigation identity. The coordinator subsequently verified the ordinary import negative control, mobile credential alignment and picker spacing. These reviews did not run native fault injection.

The owner-reported external analysis then verified both archives, reconstructed the patch against the supplied reference, matched all 42 files and Git statistics, and checked the 17 Angular resource hashes for each build. It independently recalculated pixel differences for 544 pairs and the 10,200 contrast ratios from supplied colors. It examined A01 and A02 in code and tests, confirmed-write and draft protections, wording and representative visual states. It reviewed the Angular results in the logs without rerunning Angular, native journeys or the Unix failure. It found no additional defect requiring correction before integration.

### Owner decisions C01–C07

| Decision | Accepted scope |
| --- | --- |
| C01 · A02 | For valid unsaved progress after uncertain removal, focus Stay. Escape, canceled or superseded navigation and a read returning the same entry preserve the draft. Discard only at actual departure. Never write progress while membership is unknown. |
| C02 · A02 | Retain confirmed addition or removal through failed refreshes. Suspend stale commands, preserve safe shared data and retry only the read. Guard profile, UUID, route and late replies. Restore focus and commands on recovery. Keep refusals and unknown writes distinct. |
| C03 · A01 | Retire the uncertain preview even after phrase edits. Reopen Vault and inspect data before a voluntary fresh review. Preserve explicit refusals. Only startup recovery application treats `unavailable` as ambiguous. |
| C04 · F01/B03 | Apply the [twelve categories](ui-interactions.md#feedback-matrix). WorkPicker owns refusal, selection and dismissal. The surviving parent owns read recovery. Keep the error clear of actions at 200% text. |
| C05 · F02 | One directly readable, localized status per account, available by touch and keyboard. Distinguish absent credentials from connection failures without guessing a refusal cause or revealing secrets. |
| C06 · F03/A05 | Retain bilingual domain terms, plural rules, localized CSV fields and help for three date precisions with unchanged parsing. Separate busy, refused and unconfirmed imports. |
| C07 | Accept the evidence and limits, retain archives and local evidence through L12.6 acceptance and keep six commits in one PR. Isolate A01 and A02 with their permanent tests. |

### Boundaries and deferred checks

The [exceptional recovery rules](ui-interactions.md#operation-outcomes-and-recovery) follow two specific owner authorizations. For A01 the native code in `portability/recovery.rs` can report a Unix directory sync error after renaming the selection manifest. Earlier failures can map to the same `unavailable` result. This conclusion comes from source analysis and simulated Angular responses. The post-activation failure was never reproduced natively. Ordinary restoration retains its existing safety backup and transaction behavior.

At 320 px with 200% root text, targeted messages fit horizontally but some surrounding pages still overflow, including settings and collections. DOM and focus checks do not establish spoken output. At L12.6 qualify native Windows and physical Android, including screen reader announcements, touch scrolling and access to both progress confirmation actions with enlarged text.

## Angular reuse #133

**L12.5e.3d accepted locally by the owner, 6/6 without reservations within the documented limits.** [PR #134](https://github.com/Syht/vault-app/pull/134) merged at `73d150e` with the same tree as `4c72f22` and closed #133. [Design and experiments](lot12-ui-design.md#reuse-decisions-133), [loading](lot12-angular-loading.md#comparison-display-133) and [regression record](lot12-regression.md#comparison-display-133).

- Reproduced 301 tests and all 17 accepted JS/CSS hashes on the integrated tree. Eleven targeted tests passed before extraction including four new comparison cases.
- Candidate passed 305 tests in 21 files, ESLint, Prettier, production compilation with the existing warning and 326 strict Chromium pairs. Appearance, CSV and enrichment suites passed with simulated IPC. No real providers, SQLite or native runtime tested.
- Independent read-only architecture analysis identified the picker grid and early theme initialization risks. Independent code review of the proposed frontend changes found no concrete defect. The reviewer did not repeat builds, tests or captures. The Architect and Reviewer assessments preceded the external analysis and owner decision.
- Windows and physical Android qualification remain scheduled for L12.6, including native first access, touch, assistive technology and enlarged text. Keep [evidence separate](lot12-technical-plan.md#evidence-retention) until that acceptance.

### External analysis and owner decisions for #133

External analysis verified both ZIP hashes and manifests (997 technical and 1717 graphical entries), reconstructed the qualified patch on the supplied reference and matched the resulting files to the candidate (21 files, +443/−110). It checked hashes and volumes for all six build variants, D05 and D06 code, D07 groupings, observed D05 requests and representative views. It examined pixels and recorded metadata for the 326 main pairs, the separate 42 focus pairs (12 additional states) and the 16 divergent D03 pairs out of 60. The 305 Angular results were reviewed from logs. No Angular or Chromium rerun or additional native qualification was performed by the external analyst. No blocker or further application correction was identified.

The owner accepted R01 (D05 and its first-use request), R02 (local D07), R03 (withdraw D03), R04 (explicitly named native D06), R05 (qualification limits and [picker follow-up](lot12-regression.md#comparison-display-133)) and R06 (deferred extensions and delivery scope). Use one PR with five commits in order covering D05 with characterization, D07, D06 with tests, the cross-cutting Playwright journey and documentation. No D03 application commit. The finalization changes documentation only. Reuse the qualified frontend evidence after verifying source and asset identity.

## Cross-screen review #135

**[Initial review](lot12-ui-convergence-review.md), before corrections.** Windows on the relocated SSD, integrated `73d150e`. Production compilation reproduced 18/18 accepted Angular asset hashes (17 JS and one CSS) with the existing 9352-byte initial warning. The current Angular suite passed 305 tests in 21 files. Chromium with simulated IPC produced 722 originals and 34 boards. The [high-pressure checks](lot12-ui-convergence-review.md#high-pressure-checks) identify blocking enlarged CSV and backup interactions, further residuals and limits. No correction or acceptance is implied. Keep .agent/artifacts/135, .agent/tmp/e4 and .agent/screenshots/e4 separate from earlier evidence through L12.6 acceptance. Native qualification remains outstanding.

### Revised convergence candidate (#135)

Owner authorized R01–R11. [Candidate report](lot12-ui-convergence-review.md#revised-candidate) and [controls](lot12-regression.md#cross-screen-controls-135). On Windows at 73d150e plus working diff, production main-B22VP3JB.js, 325/325 Angular tests (207 targeted), lint, formatting, build and loading assertion passed. Existing warning +15588 bytes. Raw initial 515588, deferred 403520, total 919108, global CSS 29435, largest scoped 8996. Independent Sol medium review and follow-ups completed. Chromium simulated IPC only. Preserve original #135 evidence and separate .agent/tmp/e4r, .agent/screenshots/e4r and .agent/artifacts/135-revised through L12.6 acceptance. Human review, CI, Windows and physical Android remain outstanding.

### Targeted #135 follow-up

C01–C08, working tree based on 73d150e, accepted locally under F01–F05. [Report and limits](lot12-ui-convergence-review.md#targeted-follow-up). Angular 329/329 in 21 files, 211/211 in the three targeted suites (including 172 catalog and routed detail tests), ESLint, Prettier, production build and loading assertions passed. The existing initial warning remains. Chromium with simulated IPC on main-BIKRH5KO.js covered the delayed focus paths, cold routes, both CSV/enrichment orders and active Dashboard and WorkDetail comparisons. Keep .agent/tmp/e4c, .agent/screenshots/e4c and .agent/artifacts/135-corrections separately through L12.6 acceptance. Native speech, keyboard, touch, system Back, IME and WebView first loads remain outstanding. No CI or native run.

### Final local acceptance of 135

The owner accepted the qualified main-BIKRH5KO.js revision and all of L12.5e. See [final decisions and separate evidence scopes](lot12-ui-convergence-review.md#final-local-acceptance). The final external counter-analysis inspected records and reconstructed sources. Test and browser runs were executed locally by Codex. [PR #136](https://github.com/Syht/vault-app/pull/136) integrated the accepted tree at `3875eab` (identical to `69c5d97`), closed #135 and completed L12.5e. Device qualification remains due at L12.6b.

## Illustrations and work shortcuts #137

**Final local owner acceptance, R01–R07.** The owner accepted [L12.5f.4](https://github.com/Syht/vault-app/issues/137) under the documented limits with no additional reservations. The qualified patch from `3875eab` covers 45 files (+581/−54), SHA-256 `bcbb13e925cc9e37d2f3162fbd93a7641b5d5754ca37bd1ae5407770a9661aa7`. The [design decisions](lot12-ui-design.md#l125f4-design-decisions) are final. R07 retains five commits in one future PR. Integration, CI and native qualification remain pending.

### Local qualification and accepted limits

**R06 · before the last CSS correction.** The integrated baseline reproduced all 18 JS/CSS hashes of #135. The candidate with `styles-BGRADZNL.css` passed 339 Angular tests in 21 files and 120 regression captures. This revision supplied the 76 baseline and 96 candidate view records, graphical comparisons, loading measurements, 20 simulated shortcut activations and 180 color-pair measurements across ten palettes and both themes. The minimum of 4.5537:1 applies only to those measured pairs. It does not establish contrast for every text pixel over artwork.

Chromium with simulated IPC loaded only the current Dashboard panorama and visible engravings (549930 light and 517091 dark bytes on desktop). Library, Catalog and Collections then requested just their own new PNG, in that order. Detail, Profiles and returning to Dashboard requested no further PNG. Cold Catalog and WorkDetail use ten and six deferred modules respectively. The separate 407-byte theme initializer is unchanged.

**R06 · final application.** Production compilation, ESLint, Prettier, the six lazy entry checks and the [permanent Art-01 through Art-05 journey](lot12-regression.md#illustration-and-shortcut-checks-137) passed on `main-FG7ROUP7.js` and `styles-246VY3UA.css`. The 30 captures include the open Collections dialog and its controls. Escape dismissal was checked. Three simulated transfers (empty installation import, recovery and local restoration) retained 0 and 74. The last correction restricts the Collections heading selector to its direct button child. Replacing the descendant space with `>` reproduces the final compiled CSS exactly. All 17 generated JavaScript files are identical across the correction. This supports reuse of the earlier evidence outside the affected dialog.

| Raw bytes | Integrated #135 | Accepted #137 |
| --- | ---: | ---: |
| Initial Angular JS/CSS | 516137 | 525479 |
| Deferred | 404632 | 404389 |
| Total Angular | 920769 | 929868 |
| New offline artwork | 0 | 2293501 |

The owner accepted the 25479-byte overrun of the 500 kB initial warning threshold. Angular budgets remain unchanged. Angular, Playwright and Chromium runs were local. Browser IPC was simulated. Native Windows and physical Android checks remain due at L12.6b.

### Internal independent review

The read-only Reviewer found no blocking defect in persistence, shared rules, navigation or loading. The coordinator subsequently restricted the Collections selector and checked the affected dialog in both themes. The Reviewer inspected the code and logs without executing the suites or qualifying the native platforms.

### External counter-analysis

The external review verified both qualification manifests (89 and 260 entries), all twelve PNGs against the artistic originals and the eight reference mockups. It reconstructed the complete patch and five successive patches with identical results for the 45 files. It examined the 38 boards, selected individual captures, 96 candidate view records and the code for preferences, shortcuts and artwork layers.

The review independently counted 17799 changed pixels in light mode and 17435 in dark mode in the lower-right 200 × 200 square after scrolling. It reproduced the final CSS digest from the previous stylesheet, examined the Angular and Chromium logs and checked the limits of the contrast evidence. It recommended acceptance without additional application changes.

### Retained archives for #137

R07 keeps these three archives under `.agent/artifacts/` and the [local evidence sets](lot12-technical-plan.md#evidence-retention) separate through L12.6 acceptance. Counts exclude each archive’s own manifest.

| Archive | Entries | SHA-256 |
| --- | ---: | --- |
| `137/137-technical.zip` | 89 | `4ad98391270f0130d2897ad3456a95cfadbf5803bde8a52faf8dbdf7084b5f12` |
| `137/137-graphics.zip` | 260 | `61a1a827549f7819e0e44061dbc8076fe1485019b4be685f8346895f5910fd97` |
| `Vault-L12.5f-decors-retenus.zip` | 24 | `f5061014e561a2c84bf4846651d33d2965780498324d5f50c93af2738c5e449f` |

### Isolated commit checks

The documentation closeout preserved the first four patches. The first state built and passed 79 targeted tests in two files. The second built and passed 100 tests in four files without artwork assets or styling. It provides the sliders, live values, storage, rollback and reset. The third state connects the image layers and the illustrated preview. Its application sources and tests match the qualified version. The fourth adds the qualified Playwright journey. Only the fifth patch changes for documentation closeout.
