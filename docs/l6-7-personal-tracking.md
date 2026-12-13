# L6.7 — Personal tracking and ratings

L6.7 is tracked in [#42](https://github.com/Syht/vault-app/issues/42). The owner approved all 71 native Windows checks on the initial L6.7 build and accepted its business behavior. The owner accepted the subsequent Windows refinements and the final L6.7 version on Windows, Linux/WSLg and Android. L6.7 is closed.

## Behavior

Every newly added library entry starts at **To consume** with no progress and no rating. Adding an existing membership preserves its tracking. Removing it deletes only the membership, including its tracking. Adding again starts a new entry.

The four consumption statuses are **To consume**, **In progress**, **Finished** and **Dropped**. All transitions are allowed, and status, progress and rating can be changed independently. Progress is optional. Books use pages, comics use volumes, manga use chapters, anime and series use season and episode together, and films have no progress. Values are positive 32-bit integers. Step buttons save a valid position immediately, in the order of the clicks. The first valid season or episode edit fills its empty counterpart with 1 and saves the pair together. Manual edits save after 500 ms of inactivity, on blur or Enter. Leaving the detail flushes valid edits before navigation. Clear progress cancels any timed save and clears the whole position. Failed writes leave the draft available for retry. Tracking confirmations are announced without adding visible banners. Catalog totals do not clamp a position, and there is no automatic rollover or status transition.

The ten-star control previews a half-point value without writing. A click or horizontal drag commits at the end of the gesture, and vertical scrolling or a canceled gesture leaves the saved rating unchanged. Keyboard arrows adjust by a half-point, Home and End reach 1 and 10, and Clear rating restores the unrated state.

My library shows personal status, optional progress and optional personal rating. Its consumption-status filter combines with title and type, with the same mobile collapse and reset behavior as Catalog. Catalog shows the shared average and keeps its publication status and quick add. The detail places My tracking immediately after the work header and uses two columns when space permits. Personal ratings have one decimal and shared averages have two. Gold stars and explicit labels identify each value, and the shared average appears once in the detail header.

## Persistence and native IPC

The initial SQLite v4 baseline introduced tracking on the existing association and retains the profile cascade and catalog deletion restriction. Startup checks the version and fingerprint. Existing v3 files are preserved and rejected as incompatible. There is no automatic migration or reset. The original Windows v4 acceptance build uses its own identifier, `com.syht.vault.l67.acceptance`.

Rating is stored in integer half-points from 2 to 20 or NULL. The shared average uses only non-null votes, including votes from profiles other than the active one. Rust rounds the integer ratio to hundredths using HALF_UP. The DTO transports hundredths and the UI formats two decimal places. An unrated work has no average. Changing, clearing or removing ratings affects the next read, without an aggregate cache. Page reads collect tracking, ratings and genres in batches bounded by the page.

`update_library_tracking` receives the entry UUID, expected active context and one typed change. A write validates the position against the media type inside its transaction and updates only the relevant fields. The entry UUID protects a new membership from a delayed request on an earlier one. The profile generation rejects stale operations after switching away and back. The UI also discards results from an outdated view or context.

The handler, Tauri manifest and main webview permission declare the new command. The isolated [WebView2 runner](../frontend/native-validation/README.md) exercises the real IPC boundary. It was first run against SQLite v4 and subsequently against v5. Browser captures use simulated IPC and cannot validate Tauri authorization.

## Validation record

The Rust workspace passed 42 tests with one existing subprocess fixture ignored. The tests cover the six media types, independent updates, exact rounding, multi-profile aggregates, status filtering and preservation of incompatible v3 bytes. Clippy, rustfmt and the generated contract check passed. The Angular suite passed 48 tests, including no write while dragging the stars and cancellation without saving. Lint and formatting checks passed. Independent review approved the implementation after corrections to live announcements and feedback when a concurrent membership action blocks saving.

The Windows WebView2 smoke test passed on a fresh isolated database and after restart. It exercised the packaged command for status, progress and rating, cross-profile averages, stale context, removal and re-addition with a new UUID, and a keyboard half-point change from the detail view. A read-only SQLite check verified schema v4, integrity, foreign keys and persisted tracking. The browser suite produced 28 captures across light and dark themes at mobile and desktop widths, including book, series and film details. These automated checks do not substitute for the owner’s platform acceptance.

## Windows acceptance

1. Add works of all six types. Check initial status, type-specific position controls and independence between status, progress and rating. Use plus/minus and direct entry, test an invalid pair and record valid progress beyond the catalog totals.
2. Rate with mouse, touch and keyboard. Check half-stars, one write per completed gesture, vertical scrolling, cancellation and clearing. Switch profiles during an interaction to verify separation.
3. Give the same work different ratings across profiles. Verify Catalog's two-decimal mean, then clear, remove and re-add a membership, and delete a profile. Check the resulting mean and the preservation of the shared work.
4. Filter My library by consumption status, verify both layouts and the other filters, and reopen the app to verify persistence.

The initial acceptance used `.agent/artifacts/Vault-L6.7-Windows.exe` and the captures under `.agent/screenshots/l6-7/`. Covers and dashboard are outside this increment.

The initial acceptance executable's SHA-256 is `ae86a54f5444cd4ed76ce43d6170f8156cdc6e9a6b646dc462bed9460bfa10a5`.

### Focused Windows review of r2

Run `.agent/artifacts/Vault-L6.7-Windows-r2.exe`. The identifier remains `com.syht.vault.l67.acceptance`, so the executable reuses the existing v4 acceptance data. Check rating labels and precision in both themes and layouts, tracking placement and columns, step and direct entry behavior, mobile filter collapse and reset, and alignment of list navigation actions. The new captures are under `.agent/screenshots/l6-7/refinements/`.

The r2 Angular suite passed 51 tests, including ordered step writes, incomplete pairs, retry after failure, preservation of a newer draft and removal of a stale confirmation when a later step fails. The Playwright refinement suite passed with 38 captures and simulated IPC. The Windows release build passed. The r1 native IPC and SQLite results remain the baseline for the unchanged Rust code and command contract.

### Focused Windows review of r3

The owner approved all nine Windows r2 checks. Run `.agent/artifacts/Vault-L6.7-Windows-r3.exe` with the same acceptance identifier and existing v4 data. Verify initialization, the three manual auto-save triggers, navigation, Clear progress and the shared select chevron. Browser captures are under `.agent/screenshots/l6-7/r3/`.

The r3 Windows build, 54 Angular tests, lint, independent review and Playwright tracking suite passed. The browser run used simulated IPC and produced 38 captures. The Rust, SQLite and IPC code is unchanged. The r3 executable has SHA-256 `fac2555a86a9c65605e169f2d0b35b114411b7097484f2b03b9ec7e12e31e54a`.

### Catalog numeric validation (r4)

The owner approved the r3 Windows changes. The next focused acceptance covers numeric metadata in both creation paths and work editing. Optional counts and durations accept whole numbers from zero through 2,147,483,647. Film budgets and box office accept non-negative exact decimal amounts, rounded HALF_UP to cents with the previous maximum of 9,999,999,999,999.99 after rounding. A negative amount is rejected even if it would round to zero. A blank field remains absent and zero remains a value. Personal tracking and rating rules are unchanged.

The audit covers book pages, comic volumes, manga chapters and volumes, anime episodes, series seasons and episodes, and film duration, budget and box office. Both creation paths and editing share the same Angular form rules. Rust checks these values before writing, and SQLite enforces the stored ranges independently.

The new constraints change the schema fingerprint and the preproduction baseline advances from v4 to v5. All v4 databases are incompatible with this baseline, even if they contain no negative values. Opening an incompatible database leaves its contents intact. Values are neither clamped nor converted to null, and no existing database is scanned or migrated automatically. A decision about recovering data, including how negative values should be treated, would be necessary only if a migration is requested.

Run `.agent/artifacts/Vault-L6.7-Windows-r4.exe` for the targeted Windows review. Its separate identifier `com.syht.vault.l67.numeric.acceptance` opens an independent v5 database. The previous executable retains the v4 acceptance environment.

The r4 executable has SHA-256 `f40d462b6760964b3fb31dabe933d6d46e9b9fa30863ac6d910dd44358dd526e`.

The 64 Angular and 44 Rust tests passed (one existing subprocess fixture ignored). Angular covers negative and zero values for each affected media type and field. Clippy, the generated contract check, independent review, lint, formatting and Windows release build passed. The WebView2 regression rejected negative values through all three native write paths, then checked restart, schema v5 and SQLite integrity. A Rust integration test confirmed that rejecting a v4 file with negative metadata leaves it unchanged byte for byte.

### Final acceptance and closure

- Initial implementation (`8c0ebc3`): 71 owner-approved native Windows checks, with separate browser and WebView2 regression evidence above.
- Interaction refinements (`6cd081a`): nine owner-approved Windows r2 checks and approval of the r3 auto-save and navigation refinements.
- Numeric validation and schema v5 (`c1b397a65e892e32c88dfa78409eafec0122ab5e`): owner-approved final Windows, Linux/WSLg and Android acceptance. The r4 automated and native regression results are recorded above.
- [Foundation validation run 49101533211](https://github.com/Syht/vault-app/actions/runs/49101533211) passed on Windows and Ubuntu for the exact final application SHA. Closure changes only documentation. Existing validations were reused.

The first reconstruction integration point is reached. The integration review and Pull Request into `main` are separate from increment closure. L6.8 has not started.
