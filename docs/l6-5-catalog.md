# L6.5 — Shared catalog

Issue #40. Scope and architecture: [target architecture](l6-2a-target-architecture.md) and [porting plan](l6-2b-porting-plan.md). The catalog is shared across local profiles. Personal libraries, covers, providers and the dashboard belong to later increments.

## Functional scope and rules

Catalog users can create, view, edit, delete, search and filter works, select genres and browse grid or list views. Every work has a type, publication state and nonblank title of at most 255 Unicode scalar values. Description, release/end dates and genres are optional. Dates are exact calendar dates from `0001-01-01` to `9999-12-31`, with no ordering constraint. Type-specific text fields are optional and limited to 255 scalar values; counts and durations are optional signed i32 values, including zero.

| Type | Optional specific fields |
| --- | --- |
| Book | author, edition, page count |
| Film | director, duration in minutes, box office, budget, saga |
| Series | seasons and episodes counts, showrunner, network, episode format |
| Anime | studio, episodes count, adapted from |
| Manga | mangaka, illustrator, chapters and volumes counts, demographic |
| Comics | scenarist, volumes count, illustrator, colorist, publisher |

Publication states are `UPCOMING`, `ONGOING`, `HIATUS`, `COMPLETE` and `CANCELED`. Episode formats, adaptation sources, demographics and the 30 stable genre codes are defined in the core vocabulary. Money crosses IPC as decimal strings and is stored in integer hundredths; exact HALF_UP rounding deliberately differs from the historical Java Float intermediate. No currency is implied. Title identity preserves display text and derives a normalized key; dated and undated identities have separate unique indexes. Search is literal; filters combine title, type, state and genre, with binary normalized-title then UUID ordering.

## Persistence and IPC

SQLite preproduction schema version 2 extends the mutable initial schema. A version 1 database is explicitly rejected and left intact; no migration or reset runs automatically. Version 2 data, including profiles and works, must be preserved. Close Vault and verify a backup of the database and associated SQLite journal files before any owner-directed manipulation. The usual desktop locations are `%LOCALAPPDATA%\com.syht.vault\vault.sqlite3` and `$XDG_DATA_HOME/com.syht.vault/vault.sqlite3` (default `~/.local/share/com.syht.vault/vault.sqlite3`). Android app-private data requires a verified device-specific backup; uninstalling or clearing app data is not a backup. See [L6.4](l6-4-persistence-profiles.md).

Typed Tauri commands use generated ts-rs contracts and the existing profile-context protections. Catalog requests use backend pagination with page sizes from 1 to 100. The core owns validation and identity rules; no arbitrary SQL is exposed to the webview.

## Navigation and presentation

At startup, no profiles opens Welcome; a known active profile opens the catalog; one inactive profile is selected before opening the catalog; several inactive profiles open profile selection. Creating the first profile opens the catalog. After a successful work creation, the detail view offers **New work**, leading to a blank form; ordinary detail views and edits do not show it.

L6.6 supersedes the L6.5 startup destination with [My library as home](l6-6-personal-libraries.md).

Desktop pagination estimates capacity from the main area and grid/list mode, debounces resizing, preserves the prior offset when possible and caps requests at 100. Android and narrow screens retain ten works per page. The wide list uses two columns in reading order; smaller screens retain the grouped single-column list. Pagination controls disappear when unnecessary. Theme selection is global. Native selects use local themed chevrons and revert to native appearance in forced colors.

## Playwright and CSP

The versioned [capture tooling](../frontend/screenshots/README.md) runs against a production frontend build. From `frontend`, install locked dependencies and Chromium with `npm ci` and `npx playwright install chromium`, then run `npm run build` and `npm run screenshots`. Additional targeted modes are `npm run screenshots -- responsive`, `-- pagination` and `-- creation`. Captures are stored under ignored `.agent/screenshots/l6-5/`.

The fixtures simulate IPC and use demonstration data; browser results do not validate native runtime, SQLite or actual IPC serialization. Production CSP allows the external global stylesheet but requires a nonce for Angular's injected component styles. Tauri supplies a per-response nonce to the initial style marker, which Angular receives through `CSP_NONCE`. The Playwright server simulates the production CSP and nonce, and checks representative layouts. Future acceptance must also open the actual packaged app on isolated data and check rendering before and after profile selection.

## Validation and acceptance

The preceding implementation passed 22 Rust core tests and 7 Tauri tests (one subprocess helper ignored directly and invoked by its parent), workspace Clippy, rustfmt and generated contract drift checks. The final frontend corrections passed the production build, 38 Vitest tests, lint, formatting and the targeted Playwright creation journey with simulated IPC and CSP. That journey covers creation, the subsequent blank form, and absence of the action on ordinary viewing, editing and history return. Responsive browser checks and independent targeted reviews passed. These results are reused from their respective tested revisions; Rust code was unchanged by the later frontend work.

The owner reports all 58 manual acceptance scenarios passed on Windows, Linux/WSLg and Android on the earlier L6.5 artifacts. The owner subsequently approved the ergonomic and graphical improvements, including consecutive creation and wide-list borders, in native Windows. The owner subsequently reports that all 16 complementary scenarios passed on Linux/WSLg and Android.

The owner confirmed the final Android action, system-bar rendering and application behavior. The complete L6.5 manual acceptance is approved. Preserve existing v2 data. WSLg is not native Linux/Wayland qualification.

Known limitations: ts-rs warns that it ignores serde `deny_unknown_fields` while generating TypeScript; runtime serde enforces it. The Java 21 Unicode oracle covered a finite corpus, not all segmentation cases. Android builds have reported Gradle deprecations, Kotlin cross-drive fallback and symlink-to-copy fallback; WSLg has reported Mesa/EGL warnings. Actual native screen-reader and forced-colors behavior have not been independently established.

Android targets edge-to-edge and applies system-bar and display-cutout insets to the native activity container, while retaining keyboard insets. System bars use a dark surface with light icons independent of the Vault theme. The customized MainActivity is versioned despite the generated Android tree being ignored; restore it before running Android initialization if the generated tree has been removed.

L6.5 is complete. Foundation validation [run 48981609156](https://github.com/Syht/vault-app/actions/runs/48981609156) passed on application revision `0844c159ffbf29c56e1760e669aefaaffe1b85cc`. The subsequent closure edits are documentation-only.
