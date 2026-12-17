# Vault architecture

This document describes the delivered Lot 6 baseline. See the [Lot 7 specification](lot7-functional-specification.md) for planned behavior and the [roadmap](roadmap.md) for delivery.

Vault uses Angular for presentation, Tauri 2 for the native boundary, Rust for application logic, and SQLite v7 for local data. The [functional reference](functional-overview.md) defines user-visible guarantees. The [provider reference](external-providers.md) covers external search and imports.

## Boundaries and execution

`vault-core` owns the catalog, profiles, libraries, tracking, Dashboard, covers and provider adapters. Its application API is independent of Tauri. Use shared domain rules for identity, validation, attribution and summaries. Keep SQL in persistence modules and provider decoding in the corresponding adapter. Introduce abstractions only for demonstrated uses.

`vault-tauri` composes the application, resolves native paths, handles pickers and capability checks, and translates narrow commands to core operations. The local WebView receives explicit Serde DTOs. TypeScript contracts are generated deterministically with ts-rs and consumed by the typed Angular command map. Verify registration, app manifest permissions, local capability, serialization and actual packaged invocation when changing a command. Keep database internals, arbitrary paths and URLs outside the WebView boundary. Errors use stable structured codes and safe diagnostics without raw provider responses, paths, SQL or sensitive data.

A dedicated blocking worker owns a SQLite connection with foreign keys, bounded pending work and a finite busy timeout. Complete asynchronous provider requests and bounded image processing before entering a short write transaction. Compound writes recheck relevant identity, references and ownership inside the transaction. SQLite constraints protect concurrent attempts and failures roll back the full operation.

Catalog counts and durations range from 0 to 2,147,483,647. Vault rounds optional film amounts to cents with HALF_UP and enforces a maximum of 9,999,999,999,999.99 after rounding. Zero and absent values remain distinct. The Unicode 15.0 title-identity profile keeps code points introduced later inert at normalization boundaries. Fixtures cover nonbreaking whitespace, decomposed accents, Greek final sigma and Turkish I. Use the shared Rust normalization for identity and literal search.

Catalog titles and subtype text fields allow at most 255 Unicode scalar values. The normalized title key must be nonempty and at most 768 scalars. Those fields and the description reject NUL. Catalog and library queries use zero-based pages of 1–100 results, with an offset no greater than 2,147,483,647. Media type, publication and consumption status, episode format, adaptation source and demographic use stable enumerated codes. Genres use a fixed code list. The [catalog model](../crates/vault-core/src/catalog.rs) defines the allowed values.

## Data directory and persistence

The production configuration uses platform-local application data. Windows uses user-local storage, Linux follows XDG and Android uses the app sandbox. Desktop processes take a file lock for their canonical data directory and report contention. Diagnostic, development and acceptance environments use distinct data locations. The preproduction database checks its numeric version and deterministic schema fingerprint at startup. Incompatible files are reported and preserved. Published schema migrations must remain immutable and supported upgrades must be ordered and atomic.

SQLite uses parameterized SQL, strict tables, explicit foreign keys and checked columns. Rust generates UUID v4 identifiers, stored as 16-byte BLOBs and represented as canonical strings in IPC. Dates are validated calendar dates and timestamps are UTC.

| Data | Rule |
| --- | --- |
| Profiles | Active profile is persisted. An operation captures the active profile and context generation and validates both atomically before a private mutation. An A → B → A switch still invalidates the first context. Discard stale UI responses. Local profiles are organizational contexts. |
| Catalog and genres | One media table holds the six variants. SQLite checks prohibit values in subtype columns that do not apply. Stable genre codes are independent of labels and use a separate indexed join. Optional counts and durations are nonnegative integers. Film amounts use exact integer minor units with checked conversion. |
| Identity | Normalize titles with NFC, whitespace collapsing and locale-independent lowercase, then NFC again. Preserve the supported Unicode behavior, including combining marks and contextual sigma. Match identity on type, normalized title and optional release date. Separate partial unique indexes allow a dated and an undated work to coexist. Search is literal, including percent and underscore, with a stable normalized-title and identifier order. |
| Library and Dashboard | At most one entry per profile and work. Personal status transitions are unrestricted. Progress is positive, type-specific and optional. Season and episode are set or cleared together. Rating is nullable, stored in integer half-points from 2 to 20, and the shared mean uses all non-null personal ratings with two-place half-up rounding. Dashboard counts and in-progress rows are scoped by active context. The native in-progress limit is 1–12. |
| Covers | Shared and personal images are separate BLOBs, keyed by work or library entry. A personal cover takes precedence. The native pipeline accepts JPEG or PNG up to 10 MiB and 20 million pixels, normalizes orientation, composites transparency on white and writes bounded JPEG up to 800 × 1200 and 500 KiB. Lists load cover bytes on demand with context and revision checks. |
| Provider data | A global unique provider, namespace and external-ID tuple identifies a reference. Field attribution records source, credit, rights and a latched modified flag. Provenance is readable offline. |

Deleting a profile atomically removes its memberships, tracking and personal covers, recomputes affected means and preserves shared records and the other profiles. The last profile cannot be deleted. A library association prevents catalog deletion. Removing an association leaves its work intact. An eligible catalog deletion cascades to its owned genre links, covers and references.

Cover preparation uses a native picker with file paths on desktop and a content URI on Android. The in-memory cache holds up to eight prepared images for 30 minutes. Each handle is scoped to the target, operation and relevant profile context. Successful writes consume it. A failed write can be retried while the handle remains valid. Image normalization removes source metadata. Binary cover reads are revision-scoped and bounded to four concurrent reads.

Manual and external creation share identity and reuse rules. Reusing an existing work preserves shared fields and covers. A changed import target requires renewed confirmation before writing. A successful import commits work, genre links, references, attribution, optional cover and optional library membership as one unit. See the [provider reference](external-providers.md).

## Lot 7.2 localization design

L7.2 is delivered through one integration PR with three checkpoints. L7.2.1 establishes the localization foundation and covers navigation, first-profile flows and the minimal General settings surface. L7.2.2 localizes the remaining interfaces and applies the approved bilingual glossary throughout the current model. L7.2.3 completes the remaining localization and responsive navigation corrections, with offline acceptance on Windows and Android and automated Ubuntu/WSL checks. See [functional requirements](lot7-functional-specification.md#localization-and-terminology).

Use bundled TypeScript catalogs organized by feature, with typed keys and parameters, Angular signals for live rendering, and Intl for dates, numbers and plurals. Retain message keys and parameters for runtime feedback so current messages can be rendered again after a language change. Make behavioral decisions from structured IPC error codes and use localized fallback messages for unknown failures. Keep persisted data, provider metadata, IPC codes and catalog rules language-independent. Preserve the precision of date and number displays. Normalize a single decimal point or comma at input boundaries without interpreting grouping separators.

The WebView stores the explicit English or French selection independently of profiles. Regional variants of the system language select their supported base language, with English fallback. The active language also sets the document language. General settings and the first-launch selector use the same preference. Changing language keeps the routed view and its state mounted. The static startup failure page uses the system language with English fallback and a neutral Vault title. Native selectors may follow the system language.

L7.2.2 extends the catalogs to the Dashboard, catalog, personal library, editing, tracking, covers and provider discovery. User-entered content and provider metadata retain their original language.

The shared compact language control displays the current language code followed by a bundled flag. Its menu lists both native language names and marks the active choice. First launch places it beside the theme control. General settings pairs it with an installation-wide preference hint. The shared Settings button sits above the profile separator in the sidebar on desktop and in the mobile menu. Opening Settings from that menu closes the menu.

Settings is a full-page shell workspace with a category navigation and content area. Mobile presents the category list and selected content separately. General is the only category in L7.2.1. Opening Settings keeps the routed page mounted and temporarily out of view. While Settings is open, its button is selected and the main navigation is visually inactive. A main navigation link closes Settings, including a link to the current view. The desktop button and Escape close Settings, with open menus and dialogs taking priority. Mobile uses one hierarchical back action from General to categories and then to Vault. Android system Back follows that hierarchy. Closing the workspace restores the underlying scroll position and returns focus to the desktop Settings button or the mobile menu button.

## Lot 7.3 appearance and title drafts

Settings keeps the current route mounted and restores focus and scroll when it closes. The WebView keeps installation-wide appearance preferences in `vault.theme` and `vault.palette`. A missing or invalid mode follows the system and an unknown palette falls back to Indigo. Startup restores the CSS attributes before Angular renders. CSS follows the system scheme in the absence of an explicit mode, and the theme service observes live changes for the quick toggle. Palette overrides share the existing component tokens, with separate semantic status, rating and danger colors.

The creation and edit routes use the same discard confirmation and compare the current title form against its baseline. The router restores history position when Back is declined. Successful persistence clears the dirty state before navigation. The confirmation never persists drafts or changes the rules for profile context and verified external imports.
