# L6.7 — Personal tracking and ratings

L6.7 is tracked in [#42](https://github.com/Syht/vault-app/issues/42). The Windows functional and visual acceptance is pending. Definitive multiplatform validation follows Windows approval.

## Behavior

Every newly added library entry starts at **To consume** with no progress and no rating. Adding an existing membership preserves its tracking. Removing it deletes only the membership, including its tracking. Adding again starts a new entry.

The four consumption statuses are **To consume**, **In progress**, **Finished** and **Dropped**. All transitions are allowed, and status, progress and rating can be changed independently. Progress is optional. Books use pages, comics use volumes, manga use chapters, anime and series use season and episode together, and films have no progress. Values are positive 32-bit integers. The form supports direct entry and step buttons. Save and clear apply to the position only. Catalog totals do not clamp a position, and there is no automatic rollover or status transition.

The ten-star control previews a half-point value without writing. A click or horizontal drag commits at the end of the gesture, and vertical scrolling or a canceled gesture leaves the saved rating unchanged. Keyboard arrows adjust by a half-point, Home and End reach 1 and 10, and Clear rating restores the unrated state.

My library shows personal status, optional progress and optional personal rating. Its consumption-status filter combines with title and type. Catalog shows the shared average and keeps its publication status and quick add. The detail separates My tracking from the work's shared average and catalog metadata.

## Persistence and native IPC

SQLite v4 stores tracking on the existing association and retains the profile cascade and catalog deletion restriction. Startup checks the version and fingerprint. Existing v3 files are preserved and rejected as incompatible. There is no automatic migration or reset. The Windows acceptance build uses its own identifier, `com.syht.vault.l67.acceptance`.

Rating is stored in integer half-points from 2 to 20 or NULL. The shared average uses only non-null votes, including votes from profiles other than the active one. Rust rounds the integer ratio to hundredths using HALF_UP. The DTO transports hundredths and the UI formats two decimal places. An unrated work has no average. Changing, clearing or removing ratings affects the next read, without an aggregate cache. Page reads collect tracking, ratings and genres in batches bounded by the page.

`update_library_tracking` receives the entry UUID, expected active context and one typed change. A write validates the position against the media type inside its transaction and updates only the relevant fields. The entry UUID protects a new membership from a delayed request on an earlier one. The profile generation rejects stale operations after switching away and back. The UI also discards results from an outdated view or context.

The handler, Tauri manifest and main webview permission declare the new command. The isolated [WebView2 runner](../frontend/native-validation/README.md) exercises the real IPC boundary against SQLite v4. Browser captures use simulated IPC and cannot validate Tauri authorization.

## Validation record

The Rust workspace passed 42 tests with one existing subprocess fixture ignored. The tests cover the six media types, independent updates, exact rounding, multi-profile aggregates, status filtering and preservation of incompatible v3 bytes. Clippy, rustfmt and the generated contract check passed. The Angular suite passed 48 tests, including no write while dragging the stars and cancellation without saving. Lint and formatting checks passed. Independent review approved the implementation after corrections to live announcements and feedback when a concurrent membership action blocks saving.

The Windows WebView2 smoke test passed on a fresh isolated database and after restart. It exercised the packaged command for status, progress and rating, cross-profile averages, stale context, removal and re-addition with a new UUID, and a keyboard half-point change from the detail view. A read-only SQLite check verified schema v4, integrity, foreign keys and persisted tracking. The browser suite produced 28 captures across light and dark themes at mobile and desktop widths, including book, series and film details. Physical touch and final cross-platform acceptance remain manual checks.

## Windows acceptance

1. Add works of all six types. Check initial status, type-specific position controls and independence between status, progress and rating. Use plus/minus and direct entry, test an invalid pair and record valid progress beyond the catalog totals.
2. Rate with mouse, touch and keyboard. Check half-stars, one write per completed gesture, vertical scrolling, cancellation and clearing. Switch profiles during an interaction to verify separation.
3. Give the same work different ratings across profiles. Verify Catalog's two-decimal mean, then clear, remove and re-add a membership, and delete a profile. Check the resulting mean and the preservation of the shared work.
4. Filter My library by consumption status, verify both layouts and the other filters, and reopen the app to verify persistence.

Use the artifact `.agent/artifacts/Vault-L6.7-Windows.exe` and the captures under `.agent/screenshots/l6-7/`. Covers and dashboard are outside this increment.

The acceptance executable's SHA-256 is `ae86a54f5444cd4ed76ce43d6170f8156cdc6e9a6b646dc462bed9460bfa10a5`.
