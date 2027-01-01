# Vault architecture

Vault 0.5.0 uses SQLite schema **11** and writes portable archives **v2**. Earlier lot sections record design history. Start with the [development setup and checks](development-environment.md), [functional guarantees](functional-overview.md), [provider reference](external-providers.md) and [roadmap](roadmap.md).

## Find a change

| Boundary | Start here | Responsibility |
| --- | --- | --- |
| Angular | [main.ts](../frontend/src/main.ts) → [routes](../frontend/src/app/routes.ts) → [Catalog](../frontend/src/app/catalog/catalog.ts) or [WorkDetail](../frontend/src/app/catalog/work-detail.ts) | Bootstrap Shell or Recovery, resolve views, coordinate catalog and library state. Follow the event binding into the component and the relevant client. Check [UI roles and owners](ui-conventions.md#role-and-reference-consumer), [interaction and recovery contracts](ui-interactions.md) and [Angular loading](lot12-angular-loading.md) before sharing styles or imports. |
| WebView → IPC | [CatalogClient](../frontend/src/app/catalog/catalog-client.ts) → [native.rs](../crates/vault-tauri/src/native.rs) | Search by the literal command name. Check the payload against [Rust contracts](../crates/vault-tauri/src/contracts.rs) and [generated TypeScript](../frontend/src/app/native/generated/contracts.ts). Regenerate from Rust. |
| Native host | [main.rs](../crates/vault-tauri/src/main.rs) → [lib.rs](../crates/vault-tauri/src/lib.rs) → [storage](../crates/vault-tauri/src/native/storage.rs) | Resolve and lock local storage, start the worker and register handlers. Match new commands to [build.rs](../crates/vault-tauri/build.rs) and the [main capability](../crates/vault-tauri/capabilities/main.json). Recovery has a separate capability. |
| Rust → SQLite | [Profiles](../crates/vault-core/src/profiles.rs) → [Store](../crates/vault-core/src/profiles/store.rs) → [catalog persistence](../crates/vault-core/src/catalog/store.rs) | Follow the queued job to its worker arm, context checks and transaction. Check [startup validation](../crates/vault-core/src/profiles/schema.rs) alongside the [schema](../crates/vault-core/src/profiles/schema.sql). |

### Change personal tracking

The three detail routes mount [WorkDetail](../frontend/src/app/catalog/work-detail.ts) with a typed origin. Catalog handles lists and forms. The owner accepted this boundary in L12.4b **9/9**. WorkDetail owns immediate saga rows and opts into the wrapping detailed RatingSummary. Other rating summaries remain compact. Catalog and ContributorInput share only the `.tag-remove` button style for editable genres and contributors. The genre disclosure or contributor input receives focus after removal. Keep personal collection chips and staged saga selection independent. A path change reloads detail once. A successful navigation refreshes return scroll and notices separately, so a query change leaves the tracking panel and timer intact. A profile or generation change invalidates pending responses even on the same URL. See the [A1 ownership map](lot12-work-detail.md#l124b-ownership-after-extraction). Use the [router tests](../frontend/src/app/catalog/work-detail.routes.spec.ts) to exercise actual guards with deferred client responses.

1. Trace the edit in [LibraryTracking](../frontend/src/app/catalog/library-tracking.ts) through its save queue to `WorkDetail.saveTracking`. `CatalogClient.updateTracking` sends `update_library_tracking` with `request: { entry_id, expected, change }`. The entry ID belongs to one membership. The expected context includes the active profile and generation.
2. Follow the handler through `Profiles::update_library_tracking` and `with_library_context` to `catalog/store.rs`. Check ownership and the specific change variant. For ratings, 9/10 persists as 18 half-points. Check the cross-profile mean as well as the private value.
3. On return the page checks the operation, context and entry again and merges only `my_tracking` and `average_rating_hundredths`. Test a delayed response after a profile switch or removal and re-add, plus restart persistence.

### Measure routed page loading

L12.5 resumes from integrated L12.4. Compare the first access to Catalog and WorkDetail and their behavior offline. Keep the existing initial bundle warning and the cost of the two scoped style inclusions visible in the [validation record](validation.md#l124b-routed-work-detail-108).

### Change a CSV field

1. Start with [csv_transfer.rs](../crates/vault-core/src/csv_transfer.rs). Check `COMMON` or the type-specific `DETAILS`, list and number decoding, `parse` and `encode`. Preserve technical columns, empty values and literal text. Check the [seven templates](../frontend/public/csv-templates) and [template links](../frontend/src/app/catalog/csv-templates.ts).
2. Follow [CatalogImport](../frontend/src/app/catalog/catalog-import.ts) and CatalogClient through `prepare_catalog_csv` or `prepare_dropped_catalog_csv` in [native portability](../crates/vault-tauri/src/native/portability.rs). Both reach preview. `apply_catalog_csv` takes a token and decisions. `export_catalog_csv` starts from the catalog query.
3. Trace `Profiles::review_csv` and `confirm_csv` into [csv_import.rs](../crates/vault-core/src/catalog/store/csv_import.rs). Check `prepare`, `compare`, `extra_values` and `select_fields` so preview and applied values agree. `confirm` rechecks decisions inside an immediate transaction. Exercise create, merge, skip, stale review, saga and reference handling and rollback.

### Recover from a CSV refusal

Only `apply_catalog_csv` can report `csv_preview_busy`. After checking decision count and conversion, `PortabilityState::claim_csv` holds the pending-preview mutex while checking the UUID and original 30-minute lifetime, attempting non-blocking admission and consuming a successful claim. A refused claim leaves the plan untouched. Every manual retry repeats those checks. The operation guard spans the worker reply. An unused preview can still expire or be replaced.

On any other failure discard the UI token. After an uncertain response a new file review is the reconciliation step. Preparation shares the operation guard and reads current matches through the same serial SQLite worker. If a reply receiver disappears after admission, the queued write still precedes that read. A delayed request arriving after replacement cannot claim the old token. Explicit review and confirmation are required again. No durable operation receipt is inferred from a failed IPC response.

### Change publication eligibility or saga matching

- `MediaDetails` in `crates/vault-core/src/catalog.rs` owns `is_serialized`, `allows_release_state` and `allows_end_date`. `catalog/validation.rs` checks eligibility, then compares the earliest start and latest end for overlapping partial dates. Save, identity review, warnings, external confirmation, enrichment, CSV and portable validation use `normalize_input`. Keep chronology in Rust.
- `catalog/identity.rs` compares the stored input with the proposed one. A forbidden field alone does not establish a loss. Check the original value and whether the proposal removed or replaced it. In `frontend/src/app/catalog/catalog.ts` the form also warns about unsaved values, including zero counts. Run both publication matrices when changing controls or validation.
- For saga search and homonyms, mirror `profiles/foundation.rs` (`normalized_name`) in `frontend/src/app/catalog/saga-name.ts`. Collapse Unicode White_Space to one internal space, lowercase, then NFC. U+0085 separates words and U+FEFF is significant, even at the edges. Trim only outer Unicode whitespace for submission. Keep display spelling and internal spacing. CSV and external suggestions use Rust matching. Keep title identity separate in `catalog/titles.rs`.

### Choose checks

Use the [commands](development-environment.md#checks) and the [regression matrix](lot12-regression.md). Start with affected tests, then include shared consumers.

| Change | Minimum useful evidence |
| --- | --- |
| Tracking or profile state | Angular tracking and catalog specs, Rust library and context tests, R3/R4 and Dashboard. For real persistence use the [isolated library runner](../frontend/native-validation/README.md). |
| CSV | `cargo test --locked -p vault-core csv`, template parsing and six-type round trip, `node frontend/screenshots/capture.mjs csv-import followup` and R7. |
| IPC or storage | Contract drift, serialization, handler and permissions, native invocation. For stored data include mismatch preservation, transaction tests and the explicit R8 database and archive replay. |
| Shared styles | Production build, affected journeys, both themes at all three widths and the same controls on other pages. Browser fixtures simulate IPC. |

## Boundaries and execution

`vault-core` owns the catalog, profiles, libraries, tracking, Dashboard, covers and provider adapters. Its application API is independent of Tauri. Use shared domain rules for identity, validation, attribution and summaries. Keep SQL in persistence modules and provider decoding in the corresponding adapter. Introduce abstractions only for demonstrated uses.

`vault-tauri` composes the application, resolves native paths, handles pickers and capability checks, and translates narrow commands to core operations. The local WebView receives explicit Serde DTOs. TypeScript contracts are generated deterministically with ts-rs and consumed by the typed Angular command map. Verify registration, app manifest permissions, local capability, serialization and actual packaged invocation when changing a command. Keep database internals, arbitrary paths and URLs outside the WebView boundary. Errors use stable structured codes and safe diagnostics without raw provider responses, paths, SQL or sensitive data.

A dedicated blocking worker owns a SQLite connection with foreign keys, bounded pending work and a finite busy timeout. Complete asynchronous provider requests and bounded image processing before entering a short write transaction. Compound writes recheck relevant identity, references and ownership inside the transaction. SQLite constraints protect concurrent attempts and failures roll back the full operation.

Page counts and durations must be positive when supplied. Season, episode, chapter and volume counts may be zero. The upper bound is 2,147,483,647. Zero and absent values remain distinct. The Unicode 15.0 title-identity profile keeps code points introduced later inert at normalization boundaries. Fixtures cover nonbreaking whitespace, decomposed accents, Greek final sigma and Turkish I. Use the shared Rust normalization for identity and literal search.

Catalog titles and subtype text fields allow at most 255 Unicode scalar values. The normalized title key must be nonempty and at most 768 scalars. Those fields and the description reject NUL. Catalog and library queries use zero-based pages of 1–100 results, with an offset no greater than 2,147,483,647. Media type, publication and consumption status, episode format, adaptation source and demographic use stable enumerated codes. Genres use a fixed code list. The [catalog model](../crates/vault-core/src/catalog.rs) defines the allowed values.

## Data directory and persistence

The production configuration uses platform-local application data. Windows uses user-local storage, Linux follows XDG and Android uses the app sandbox. Desktop processes take a file lock for their canonical data directory and report contention. Diagnostic, development and acceptance environments use distinct data locations. The preproduction database checks its numeric version and deterministic schema fingerprint at startup. Incompatible files are reported and preserved. Published schema migrations must remain immutable and supported upgrades must be ordered and atomic.

SQLite uses parameterized SQL, strict tables, explicit foreign keys and checked columns. Rust generates UUID v4 identifiers, stored as 16-byte BLOBs and represented as canonical strings in IPC. Dates are validated calendar dates and timestamps are UTC.

### L7.7 portability design (historical v1 framing)

Local manual, daily and safety backups use the same unencrypted versioned `.vault` format as portable exports. The logical payload preserves all functional data, including stored covers and provider provenance. Installation preferences and credentials remain in place. The SQLite worker captures a consistent snapshot. Restore validates in private staging, checks the destination again under a mutation gate, publishes and verifies a safety backup, then replaces functional rows in a single SQLite transaction. The gate extends through commit and context invalidation. An empty destination has no profiles, shared catalog works or shared sagas. Every other user-owned row references at least one of these roots.

The v1 envelope starts with the eight bytes `56 41 55 4c 54 0d 0a 1a`, followed by big-endian unsigned 32-bit values for version, JSON byte length and JPEG block count. The UTF-8 JSON payload precedes the JPEG blocks, each prefixed by its own big-endian unsigned 32-bit byte length. The final 32 bytes hold SHA-256 of every preceding byte. The reader rejects trailing bytes. Initial limits are 32 MiB of JSON, 100,000 blocks, 500 KiB per block and 4 GiB of aggregate JPEG bytes. The byte reader stages one JPEG block at a time. These limits are implementation bounds pending representative Android qualification.

The JSON root contains `exported_at`, `profiles`, `works`, `library` and `covers`. Works carry the six typed metadata variants, dates at their original precision and external sources with field attribution. Library entries preserve raw tracking fields so dormant values survive. The covers array describes each following JPEG block by owner UUID, scope, dimensions and optional provenance. Staging rebuilds internal reference keys, normalized search fields and cover revisions. Producer versions and SQLite schema versions are independent of this wire version. Changes to domain serialization must preserve the v1 JSON representation or introduce a reader for the original version.

Daily backups run while Vault is in use, at most once successfully per local calendar day when portable data changed. Daily retention applies exclusively to daily files. The last verified safety backup survives daily pruning independently of manual backups.

The installation backup inventory is initialized after locking the local data directory and before opening SQLite. If the active database is unreadable, the startup error surface allows inspection and export of verified local backups, including private Android backups, and explicit recovery from a selected backup. Recovery validates and populates a fresh database beside the damaged database, closes and verifies it, then durably publishes the selection of the new active database. Until publication succeeds the old selection remains active. Vault preserves the damaged database and its associated journal files in place. An invalid selection record or a missing selected database must fail closed instead of silently creating an empty database. Recovery preserves installation settings, credentials and the backup inventory.

The first-launch profile screen offers portable import before profile creation. The startup recovery screen also accepts an external `.vault` file. Local and external selections use the same archive preparation and validation. Recovery from an unreadable database requires explicit confirmation before switching the installation to the new database.

The import preview identifies the selected backup by type, date and size or uses the external document's display name. Android reads that name through the system document provider and falls back to a generic label when the provider supplies none. The webview receives the display name only.

### L7.8 desktop lifecycle

The desktop runtime registers Tauri Single Instance before storage startup. The plugin forwards a second launch for the same application identifier to the existing main or recovery window. Vault shows the window, restores it if minimized and requests focus. The canonical data-directory lock remains the SQLite exclusion boundary across application identifiers and when the Linux session bus is unavailable. Window activation on Linux remains subject to compositor or window-manager policy.

Vault saves the main window's last normal bounds, scale factor and maximized state in the installation-local `window-geometry-v1.json`. It writes a sibling temporary file and renames it over the preference after flushing the contents. A missing, invalid or unreadable preference leaves the window at its default geometry. Saving is best effort on close. Restoration chooses the available work area with the largest overlap, otherwise centers the window on the primary display. Size is rescaled for the destination display and bounded by its work area before reapplying maximization. On Windows, bounds matching the maximized frame are excluded from normal geometry capture during resize transitions. Minimized state is transient. Recovery windows use their own default geometry.

Closing the desktop window exits the runtime and drains the SQLite worker while holding the storage lock. Desktop window preferences remain outside the portable dataset. Android uses its existing startup and lifecycle path.

| Data | Rule |
| --- | --- |
| Profiles | Active profile is persisted. An operation captures the active profile and context generation and validates both atomically before a private mutation. An A → B → A switch still invalidates the first context. Discard stale UI responses. Local profiles are organizational contexts. |
| Catalog and genres | One media table holds the six variants. SQLite checks prohibit values in subtype columns that do not apply. Stable genre codes are independent of labels and use a separate indexed join. See the numeric bounds above. Film budget and box office are no longer input fields. |
| Identity | Normalize titles with NFC, whitespace collapsing and locale-independent lowercase, then NFC again. Preserve the supported Unicode behavior, including combining marks and contextual sigma. Use identity review for possible matches. Explicit reuse preserves the existing record and a confirmed distinct work can coexist. Search is literal, including percent and underscore, with a stable normalized-title and identifier order. |
| Library and Dashboard | At most one entry per profile and work. Personal status transitions are unrestricted. Progress is positive, type-specific and optional. Season and episode are set or cleared together. Rating is nullable, stored in integer half-points from 2 to 20, and the shared mean uses all non-null personal ratings with two-place half-up rounding. Dashboard counts and in-progress rows are scoped by active context. The native in-progress limit is 1–12. |
| Covers | Shared and personal images are separate BLOBs, keyed by work or library entry. A personal cover takes precedence. The native pipeline accepts JPEG, PNG or WebP up to 10 MiB and 20 million pixels, normalizes orientation, composites transparency on white and writes bounded JPEG up to 800 × 1200 and 500 KiB. Lists load cover bytes on demand with context and revision checks. |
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

Settings keeps the current route mounted and restores focus and scroll when it closes. The WebView keeps installation-wide appearance preferences in `vault.theme`, `vault.palette` and `vault.illustrations`. A missing or invalid mode follows the system and an unknown palette falls back to Indigo. Startup restores the CSS attributes before Angular renders. CSS follows the system scheme in the absence of an explicit mode, and the theme service observes live changes for the quick toggle. Palette overrides share the existing component tokens, with separate semantic status, rating and danger colors.

`ThemePreference` restores the JSON fields `panoramas` and `engravings` independently as integers from 0 to 100 when Shell or Recovery starts. It exposes normalized layer strengths and visibility attributes on the root. Input updates the in-memory preview. The native change event or the dedicated intensity reset writes the pair once. Cancellation and view teardown discard uncommitted input. A failed write restores the previous pair, including explicit zeros. Portable transfers leave WebView preferences in place. See [interaction rules](ui-interactions.md#illustration-intensities).

`frontend/public/artwork` contains the twelve original transparent PNGs. The [artwork styles](../frontend/src/_artwork.scss) resolve one effective theme and the mounted view through CSS properties. The shell positions each panorama from the left with its natural ratio, up to 2300 × 164. Only the current theme and visible artwork need image requests. The Settings preview uses the same Catalog image. The wind map uses a fixed root pseudo-element. The flexible sidebar scales two crops from the same file in the available gap. No image registry, route imports, timer, IPC or database work is needed.

The creation and edit routes use the same discard confirmation and compare the current title form against its baseline. The router restores history position when Back is declined. Successful persistence clears the dirty state before navigation. The confirmation never persists drafts or changes the rules for profile context and verified external imports.

## Lot 7.4 catalog model (historical schema 8)

L7.4 uses the existing SQLite owner and the initial STRICT schema at version 8. An incompatible version or schema fingerprint is refused without modifying the database. The shared media record stores scalar metadata and exact partial-date precision. The series column holds the literary series for a book or the cycle for a standalone comic album. Ordered contributors are stored per title and role with no shared people registry. Each role accepts at most 100 contributors with names of at most 255 Unicode scalars.

Title lookup compares both normalized title keys without an identity uniqueness constraint. Equal partial dates describe equal metadata and do not establish identity. Reuse and distinct creation are explicit decisions. Ephemeral review tokens bind the draft, action, applicable profile context and exhaustive candidate state. Writes re-evaluate that state inside the transaction. A material identity change with candidates requires review. Unrelated edits do not. Bound serialized write drafts to 512 KiB and candidate projections to 1 MiB. Report overflow rather than silently truncating candidates. Candidate-specific pagination is deferred until a demonstrated need.

Progress is dormant when a manga or comic changes to an autonomous format and reappears when the series format returns. Reuse preserves catalog and personal data. One known season implies season 1 in presentation unless stored progress is higher. Unknown and variable duration remain distinct. Ratings use exact half-points and an arithmetic HALF_UP mean rounded to two decimals. Provider facts retain their verified scope, provenance and precision. Unknown formats and statuses remain unknown.

L7.4 adapts Angular to the target contracts. Manual writes that require review and external previews with unlinked candidates show that confirmation is unavailable. A missing required comics or manga format blocks import, and manual comics creation awaits the format selector. The native confirmation command accepts an optional prepared cover for a distinct creation or a shared cover replacement or removal for an edit. Rust commits the work, library association when applicable, and cover together. The native lease is consumed after success and remains available after rollback if still valid. Reuse preserves covers. L7.5 presents these decisions within the existing forms, including the list of populated fields that will be cleared. An updated review keeps the draft intact and requires a fresh decision. The frontend calls the native draft warning command on relevant field changes or debounced progress edits. Library Genre filtering shares the catalog control, and the library query applies the same SQL genre predicate before counting and pagination. Both milestones share one branch and one integration PR.

## Design constraints for follow-up work

[L7.10 About](lot7-functional-specification.md#l710-approved-finishing-work) copies the native application version and a fixed platform family label. The project opener accepts two typed destinations and uses the existing native HTTPS launcher. The bundled notices are fetched from the app origin under the same-origin CSP allowance. The notice inventory combines Angular's production licence extraction, the Lucide icon notice and the locked Cargo runtime dependency trees for Windows x64, Linux x64 and Android ARM64. Refresh the inventory, shipped licence texts and applicable platform declarations when those components change. The rating slider shares its temporary half-point value with the numeric label and uses the existing tracking command on commit.

The [future capabilities](future-functional-specification.md) retain profile isolation for personal data. Random selection must see the complete filtered set.

[L8.1](lot8-data-foundation.md) extends the preproduction schema to version 10 with shared ordered sagas, library comments, profile-owned collections and profile/view sort preferences. Membership FKs enforce that the collection and library entry share an owner. The SQLite worker serializes functional writes in transactions. Existing schema-version and fingerprint checks remain in effect. An installation with SQLite v9 can recover a v1 backup into a new database while preserving the previous file.

The archive writer uses v2 with the same framing as v1. The v2 JSON root contains `data` with the historical sections and `foundation` with the new relations and preferences. The strict v1 reader populates the new sections as empty. Both versions use the same staged validation and restore. Exporting a saved v1 backup writes a v2 copy and preserves the source backup. New data contributes to the daily content comparison, including an empty saga on an otherwise empty installation. The existing IPC commands and payloads carry no new feature fields.

### L8.2 advanced ordering

Catalog and library load their saved ordering inside the SQLite read transaction. Both reuse the list filter for the count and the ordered result set. A typed SQL mapping applies the active criteria before pagination. Dashboard keeps its title order. Sorting uses NULLS LAST per key. A partial release date compares year, month and day separately, where missing lower-precision components follow known components in both directions. The mean rating orders by integer hundredths with the same half-up rounding as the displayed mean. Only the first contributor of a role participates.

The main webview reads and atomically replaces sort preferences through typed IPC tied to the active profile context. Catalog and library share one Angular component with an isolated draft and a compact summary. The existing results toolbar hosts the sort button independently of the summary height. Apply and quick actions refresh the query and return to page one. The existing query sequence and profile context discard outdated list results. The application version, SQLite schema and portable format retain their L8.1 versions.

### L8.3 cross-media sagas

SQLite schema 11 removes `media.series` and `media.saga`. The L8.1 `saga` and `saga_member` tables store the ordered cross-media memberships. Saga IDs are stable UUIDs. The SQLite worker serializes management, ordering and work-form membership changes. Catalog and library apply the saga predicate to the count and the ordered result set before pagination. The work selector applies the inverse predicate to exclude current members.

External film collection suggestions from TMDB and Wikidata are preview data. At confirmation the worker compares trimmed, whitespace-collapsed, lowercased NFC names and resolves the suggestion in the existing write transaction. Ambiguous choices return without saving and are rechecked on confirmation. Successful confirmation writes at most one provider membership, without removing existing provider-linked memberships.

Archives retain portable v2 framing and its shared saga section. The v1 and v2 readers accept the validated historical grouping fields only in the archive adapter, discard those values and the obsolete film-saga attribution, and preserve the other archive integrity checks. Historical metadata is never converted into sagas. Existing SQLite databases require archive recovery into schema 11. The application stays at version 0.2.0.

### L8.4 random selection

The `pick_catalog` and `pick_library` commands reuse the corresponding list request and return a work ID or null. The SQLite worker uses the same validated, bound filter predicates as listing, including Saga. The library command uses the existing active profile and generation guard. In one deferred read transaction, the worker counts matches and selects an offset sampled uniformly by rejection. The selection returns one ID. It skips presentation ordering and page limits, and uses the same eligibility predicates as the count. Future library collection filters can extend those shared predicates.

Angular opens the selected detail in the originating view and preserves its query parameters. The existing sort and layout preferences still govern the source list. Navigation history carries the scroll position for return. An empty draw refreshes the list. A pending draw blocks duplicate activation, and a response is discarded if the route, criteria or profile change. The commands write no data. SQLite schema 11, portable v2 and Vault 0.2.0 remain in use.

### L9.1 personal comments

The existing tracking update command accepts an explicit nullable comment. The profile generation and library-entry ownership checks run inside the write transaction. The core delegates validation and persistence to the L8.1 personal change, which checks NUL and the Unicode scalar limit, then maps whitespace-only input to null. The response reads the comment through the active profile's library row. Portable v2 already captures and restores this field. SQLite remains at schema 11.

Angular renders the stored comment as text and preserves line breaks. The tracking queue binds saves to the editor session and entry, so a queued request or late response from a previous editor cannot affect a newly opened editor. Native dialog cancellation discards the local draft. The textarea counts Unicode scalars without a UTF-16 length attribute, and the collapsed view measures the rendered text against four lines.

### L9.2 personal collections

Collection reads and writes carry the active profile and generation. SQLite constrains both sides of each membership to the same profile. The profile worker reuses the L8.1 writer and wraps create-and-associate and batch addition in a single transaction. Name normalization and ownership remain authoritative in Rust. The schema remains at 11 and portable archives at v2.

The library list and draw bind collection membership in their shared eligibility SQL. The work picker uses the same library query with the selected collection excluded. Collection lists reuse Catalog's library presentation, saved sort and layout, with their own URL criteria and return path. On a stale or inaccessible collection route, navigation returns to Collections. Both sagas and collections use the same paginated work picker with their respective search and apply callbacks.

The [convergence decisions](lot12-ui-convergence-review.md#final-local-acceptance) preserve separate Catalog and WorkDetail entries, the shared deferred CSV/enrichment comparison resource and the local owners of write feedback and dialog behavior.
