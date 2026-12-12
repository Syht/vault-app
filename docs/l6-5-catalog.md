# L6.5 — Shared catalog

Issue #40; approved architecture and increment scope: [L6.2a](l6-2a-target-architecture.md) and [L6.2b](l6-2b-porting-plan.md). L6.6 library references, covers and providers are not implemented here.

## Historical functional matrix

All types require a nonblank title (up to 255 Unicode scalar values), type and publication state. Description, release/end dates and genres are optional. Dates are valid exact calendar dates `0001-01-01` through `9999-12-31`; no date ordering is imposed. Specific text fields are optional, maximum 255 scalar values; integer counts and durations are optional signed i32 including zero.

| Type | Optional specific fields |
| --- | --- |
| Book | author, edition, page count |
| Film | director, duration in minutes, box office, budget, saga |
| Series | seasons and episodes counts, showrunner, network, episode format |
| Anime | studio, episodes count, adapted from |
| Manga | mangaka, illustrator, chapters and volumes counts, demographic |
| Comics | scenarist, volumes count, illustrator, colorist, publisher |

Publication states: `UPCOMING`, `ONGOING`, `HIATUS`, `COMPLETE`, `CANCELED`. Episode formats: `VARIABLE_LENGTH`, `FIVE_MIN`, `TEN_MIN`, `TWENTY_MIN`, `THIRTY_MIN`, `FORTY_MIN`, `FIFTY_MIN`. Adaptations: `MANGA`, `LIGHT_NOVEL`, `VISUAL_NOVEL`, `VIDEO_GAME`, `WEBTOON`, `ANIME_ORIGINAL`, `DRAMA`. Demographics: `SHONEN`, `SEINEN`, `SHOJO`, `JOSEI`. The stable 30 genre codes are defined once in the core catalog vocabulary.

Money crosses IPC as decimal strings and is stored as signed integer hundredths; exact HALF_UP rounding deliberately differs from the historical Java Float intermediate. No currency is implied. Title identity preserves display text and derives a normalized key; dated and undated identities use separate unique indexes. Filters combine title, type, state and genre; title search is literal and ordering is binary normalized title then UUID. Page size is 1–100.

## Preproduction database

Schema version 2 extends the mutable initial schema. A version 1 database is rejected explicitly and retained unchanged; no migration or reset runs automatically. Before starting a fresh development database, close Vault, make and verify a backup of the existing application-local `vault.sqlite3` including any SQLite journal files, then manually move the originals together to a separate safe directory. On the next launch Vault initializes a new database. Never perform this on user data without the owner's informed choice. The native application-local directory is platform-dependent; see [L6.4](l6-4-persistence-profiles.md). On Android, preserve data using a suitable user-controlled backup before any manual action; uninstalling or clearing data deletes app-private storage and is not an acceptable backup.

## Validation

Validation and native acceptance remain in progress. Do not equate browser screenshots using mocked IPC with native runtime or database testing. Unicode parity is verified against a Java 21 oracle for a finite corpus; full Unicode parity must not be claimed without evidence.

### Current validation and remaining acceptance

On the current working tree, 22 Rust core tests and 7 Tauri tests passed (one subprocess helper ignored directly and invoked by its parent); workspace Clippy, rustfmt, generated contract drift, 22 Angular tests, lint, formatting and frontend build passed. ts-rs warns that it ignores serde `deny_unknown_fields` while generating TypeScript; runtime serde continues to enforce it. The Java 21 oracle comparison covered 60,515 canonical normalization entries, 17,576 sigma combinations and cased classification across Unicode scalars; segmentation parity outside the tested corpus is not established. The targeted independent review approved after corrections.

Edge screenshots in `.agent/screenshots/l6-5/` use mocked IPC and isolated demonstration data; they are not native/SQLite tests. Native Windows, WSL/Linux and Android builds and manual journeys remain to be performed after visual review. Verify CRUD, filtering, restart, Android Back, both themes, and profile non-regression.

For disposable development data only, the Windows database is normally `%LOCALAPPDATA%\com.syht.vault\vault.sqlite3`; Linux is `$XDG_DATA_HOME/com.syht.vault/vault.sqlite3` (or `~/.local/share/com.syht.vault/vault.sqlite3` when unset). Close Vault and preserve the original database and any journal files together before moving them manually to a verified backup location. Do not execute automatic deletion or reset. Android app-private data needs a verified user-controlled backup and device-specific procedure; do not uninstall or clear app data as a shortcut.

### Catalog visual improvements

The catalog now uses responsive profile-aware navigation, portrait media placeholders, distinct grid and compact list views, mobile filter disclosure and a searchable multi-genre selector. Detail and form layouts use the L6.4 theme tokens and exact monetary strings. The 30 Angular tests, lint, formatting and frontend build passed after mobile navigation focus corrections; the catalog stylesheet exceeds the configured 4 kB warning budget (7.79 kB). Rust validation is unchanged. Current screenshots still require regeneration; earlier Edge captures represent the preceding UI. Native builds remain deferred pending graphical approval.

### Visual review tooling follow-up

Edge headless with an isolated temporary profile opened its DevTools WebSocket but did not answer the initial `Page.enable` command; the same method had produced the earlier L6.4 captures. Both Node 24 and the documented Node 26 were tried. Existing Edge processes were not terminated. Firefox is installed but no browser driver was found; WSL returned access denied in this session. No current-UI captures were produced; existing PNGs predate the visual changes.

The catalog component emits 7.79 kB of CSS against the 4 kB warning and 8 kB error thresholds. A targeted audit found no major duplication or clearly unused block: the styles cover responsive filters, grid/list, detail, forms and genre selection. A possible future threshold is 10 kB warning / 12 kB error, subject to owner approval; no budget was changed.

A Windows intermediate custom-protocol debug build succeeded using `cargo build --offline --locked -p vault-tauri --bin vault-tauri --features custom-protocol`. It embeds the current frontend and is available at `target/debug/vault-tauri.exe` for manual visual review. This is not final native acceptance. It refuses incompatible v1 databases without resetting them; preserve existing user data and follow the database instructions above.

### Session resumption (2026-12-11)

The approved anyComponentStyle budget is now 10 kB warning and 12 kB error. The frontend build passed with `npm run build -- --output-path ../.agent/l65-build-session`; the usual output directory was locked during a concurrent build. Node 24.22.1 and npm 11.19.1 responded. A standalone Edge headless instance with an isolated profile did not accept a DevTools connection on port 19333. Playwright and its Chromium were not locally installed; a temporary npm installation produced no output and was stopped after waiting. No new screenshots or visual review were obtained. Previous captures remain outdated. No native artifacts were rebuilt.

### Playwright visual captures

Chromium launched successfully through the existing external Playwright installation. The 19 browser captures in `.agent/screenshots/l6-5/` use the existing demonstration fixture and simulated Tauri IPC; they are not native or SQLite validation. The four views cover 1440 × 900 and 390 × 844 in both themes; three additional mobile captures show navigation, filters and the genre picker. The detail and form captures include the full page. Inspection found no visible horizontal overflow or major spacing or theme inconsistency; small secondary labels deserve review at native scale. Horizontal document width was checked for every capture.

To reproduce locally with the current assets, run `node .agent/capture-l65.cjs`; its Playwright import points to the externally installed temporary package and the server uses `.agent/l65-build-session/browser`. Refresh those assets when the UI changes. For future increments, keep a separately maintained, version-pinned Playwright installation in a stable developer tools directory and parameterize the local script path; adding a project dependency or configuration requires separate approval.

### Final visual refinements and versioned captures

The theme control now uses the approved sun and moon icons in the desktop sidebar header and mobile top bar. The mobile drawer has a close button, the desktop detail width is limited to 66rem, and the Comics icon depicts a comic page. The theme remains global. The current frontend build passed, as did 31 Angular tests, frontend lint and formatting. The versioned Playwright 1.66.0 capture tooling and its commands are described in `frontend/screenshots/README.md`.

Both capture suites ran against the current browser build and generated 23 images in `.agent/screenshots/l6-5/`. They use demonstration data and simulated IPC, not native or SQLite validation. Visual inspection found no obvious overflow or major inconsistency. Native builds and acceptance remain deferred. The existing external Playwright installation was reused because registry installation stalled; the offline installation failed with `ENOTCACHED`, so a clean `npm ci` remains unverified.

### Final native build and acceptance status

The owner definitively approved the L6.5 interface and Playwright tooling and reports successful clean `npm.cmd ci`, Chromium installation, frontend build and screenshots in an independent PowerShell terminal. No further graphical changes were requested.

Windows debug custom-protocol and Ubuntu WSL release custom-protocol builds succeeded; Android ARM64 debug APK and AAB builds succeeded. The approved frontend was rebuilt and embedded. Artifacts: `target/debug/vault-tauri.exe`, WSL `/var/tmp/vault-l65-linux-target/release/vault-tauri`, and `crates/vault-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`. The WSL artifact is temporary. Android used the installed stable Rust target and Android Studio JDK 25; Java 8 source/target warnings are additional to the previously documented Gradle deprecations, Kotlin cross-drive fallback and symlink copy fallback. The ts-rs `deny_unknown_fields` warning remains known; runtime serde enforces it.

A Windows executable configured with isolated Tauri data directories created a blank SQLite v2 database (integrity check OK, zero profiles and works). A synthetic L6.4 database was explicitly refused and its SHA-256 remained unchanged. WebView2 diagnostic connections timed out, so actual catalog IPC, works restart persistence and cross-profile interactions were not established by this native run. Earlier 22 core and 7 Tauri tests remain applicable to the unchanged Rust code. Browser screenshots use simulated IPC. L6.4 owner acceptance applies to its earlier artifacts, not this revision. Native manual acceptance remains pending; WSLg is not native Linux/Wayland qualification.

For safe acceptance, use a separate Windows user account, an isolated Linux `XDG_DATA_HOME`, and on Android a separate device or Android user without existing Vault data. Existing private Android data cannot be assumed accessible or backed up via ordinary file browsing; retain the existing installation and use a verified device-specific backup before any action affecting it. Never uninstall or clear app data as a backup.

### Native rendering regression and correction

Owner acceptance was suspended after the Windows and WSLg applications rendered the shell and catalog without component styles. The production CSP permits the external global stylesheet but blocks Angular's dynamically inserted component `<style>` elements without a nonce. The screenshot server previously sent no CSP; the development CSP also permits inline styles. Routes are statically imported, so lazy chunks are not the cause. Under the production policy, Chromium reproduced three `style-src-elem` violations and unstyled block layouts on the previous build.

The packaged HTML now contains a style nonce marker. Tauri supplies a per-response nonce and Angular receives it through `CSP_NONCE`; the CSP itself remains unchanged. The Welcome header width constraint was removed without changing its central content. The screenshot harness now simulates the production policy and nonce and checks representative computed layouts; it is not native evidence. With simulated IPC and CSP, the corrected build produced the expected shell, catalog, detail, form and mobile layouts with no style violations. Production build, 31 Vitest tests, lint, formatting and 23 browser captures/assertions passed.

The corrected Windows custom-protocol debug executable was rebuilt at `target/debug/vault-tauri.exe` (SHA-256 `4FB03ECD52ADFD60A308270CEE5CDDCE8A00BD7E2EFC64B5E04A13462679ED07`). Native WebView automation remains blocked in this environment; the corrected native rendering and screenshots have not been verified. Linux and Android artifacts predate this fix. Before future owner acceptance, open the actual packaged app on isolated data, create/select a profile and check Welcome, sidebar, catalog, detail, form, theme and resizing; browser screenshots alone cannot replace this smoke test.

Independent targeted review: approved after the browser harness was made to reject disabled Tauri style nonce injection. Native rendering remains a separate pending check.

### Final native visual refinements

The owner confirmed the previous Windows native CSP rendering correction; full acceptance remains pending. Desktop theme icons now measure 16px with a 36px sidebar target and compact keyboard focus; mobile retains its larger target. The catalog uses the available width, the form is centered, and native selects have consistent field, hover and option colors where supported. Open menus remain platform-rendered. The CSP is unchanged.

Production frontend build, 31 Vitest tests, lint and formatting passed. Versioned Playwright checks under simulated production CSP and simulated IPC passed at 360, 390, 1280, 1440, 1920, 2560 and 3840px, including catalog width, form centering, detail width and overflow. Representative captures are in `.agent/screenshots/l6-5/responsive-*.png`; these are not native validation. Windows debug custom-protocol was rebuilt; Linux and Android await owner validation. The known ts-rs serde warning remains.

### Native select chevrons

Catalog selects retain native HTML behavior with locally served themed SVG background chevrons and restored native appearance in forced-colors mode. The production CSP is unchanged. Frontend build, lint, formatting and Playwright screenshot suite under simulated CSP/IPC passed; native Windows debug was rebuilt. Verify native rendering and forced-colors behavior during owner acceptance.

### Final native acceptance restart

The owner definitively approved the interface. Windows debug was retained; Linux WSL release and Android ARM64 debug APK were rebuilt with the approved frontend. The `main-6YPJQUZK.js` marker was verified in both desktop binaries and the APK ARM64 library. An isolated WSL launch created a SQLite file and remained running until the 12-second timeout; Mesa/EGL reported graphics initialization warnings. No visual journey or profile selection was verified in this run. Prior Windows owner confirmation and earlier isolated database checks remain as recorded above; browser captures use simulated IPC. Android symlink fallback and ts-rs warnings remain known. No user database was accessed.

### Owner acceptance before ergonomic changes

The owner reports that all 58 manual acceptance scenarios passed on Windows, Linux/WSLg and Android for the preceding L6.5 artifacts. Subsequent ergonomic changes require their own validation; the earlier acceptance does not validate the modified revision.

### Ergonomic improvements after acceptance

The new frontend routes startup according to profile state and offers another blank creation after a successful creation. Desktop catalog pagination estimates visible capacity from the main area and view mode, debounces resizing, keeps the prior offset when possible and caps requests at 100. Android and narrow screens retain ten items. Pagination controls and the wide list layout were adjusted. Earlier owner acceptance does not cover these changes.

The frontend build, 38 tests, lint, formatting and targeted CSP-simulated Playwright captures passed. Captures `pagination-{desktop,wide,mobile}-{grid,list}.png` use 76 demonstration works and simulated IPC. Independent review approved after corrections. Windows debug custom-protocol was rebuilt; native owner acceptance of the new revision and subsequent Linux/Android rebuilds remain pending. The known ts-rs warning remains.

### Final ergonomic corrections

The owner approved the ergonomic changes after Windows review, except for consecutive creation and wide-list borders. The detail component previously read `getCurrentNavigation()` after navigation had completed and received null; it now reads transient information from the last successful navigation. The wide list gives each card four rounded corners while retaining grouped single-column styling.

The production frontend build, 38 tests, lint, formatting and targeted Playwright creation journey passed. The browser test uses simulated IPC and CSP; it checks normal viewing, editing, creation, a blank subsequent form and history navigation. Two-column border assertions passed. Captures are `.agent/screenshots/l6-5/creation-success-detail.png` and `creation-list-wide.png`. Windows debug was rebuilt; native owner verification is pending, and Linux/Android remain on earlier artifacts.
