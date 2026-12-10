# L6.0 — Multiplatform feasibility study

> **Historical context:** Historical L6.0 study: subsequent approved decisions, including clean-slate reconstruction and UUID v4, supersede conflicting recommendations and ordering below. See L6.2a and L6.2b.

[ADR 0001](adr/0001-local-first-product-direction.md) records accepted product decisions. Everything below is a recommendation or a hypothesis to verify. The [existing roadmap](roadmap.md) and [Java technical overview](technical-overview.md) remain the reference for the delivered application.

L6.1 is complete. The owner approved Angular, Rust, Tauri 2, SQLite with rusqlite, and ts-rs after building a debug Android APK and manually validating local operation on Windows, Ubuntu WSLg and a physical Android device. [ADR 0002](adr/0002-candidate-native-runtime.md) and [ADR 0003](adr/0003-candidate-embedded-persistence.md) record the decision.

An earlier Windows check reached Wikidata over HTTPS. The owner's later online searches failed on all three targets for an unknown reason. Multiplatform provider operation is mandatory for acceptance of the provider port. The [L6.1 report](l6-1-prototype-validation.md) records the distinct results, the Gradle 10 compatibility warning, and release checks still due.

## Options evaluated in L6.0

This section records the pre-prototype analysis. The accepted ADRs above govern technology selection.

Tauri documents support for all three targets. Desktop is the lower-risk starting point because the application shell, installation and file workflows are more conventional. Android viability depends on the real device and plugin checks below. If a mobile plugin is insufficient, keep the same Angular and Rust core and evaluate a small Android-specific bridge. If Tauri itself fails the Android gate, evaluate a native Android shell around the core before committing to the shared shell. Both are fallback proposals.

Package the Angular UI with Tauri 2. Keep Rust domain rules and use cases independent of Tauri, with thin typed commands and adapters for SQLite, discovery and native files. Keep writes in the Rust core. Use explicit SQL and a dedicated database worker as a first experiment with rusqlite. SQLx offers migrations, query checking and an async interface backed by SQLite workers. Diesel offers typed queries and explicit SQLite write transactions, at the cost of checking how well the DSL fits this schema. Compare Android linking, transaction rollback, migrations, backup and maintenance on the same scenario before selecting a driver. [rusqlite](https://github.com/rusqlite/rusqlite) · [SQLx](https://docs.rs/sqlx/latest/sqlx/sqlite/) · [Diesel](https://docs.rs/diesel/latest/diesel/sqlite/struct.SqliteConnection.html)

Generate TypeScript DTOs and use small typed command wrappers with ts-rs, or generate wrappers too with Tauri Specta if its release-candidate dependency is acceptable. Check Serde tags, missing versus null values, date formats, string identifiers and typed errors. Make generated bindings reproducible and check their drift in CI. [ts-rs](https://github.com/Aleph-Alpha/ts-rs) · [Tauri Specta](https://specta.dev/docs/tauri-specta)

Load packaged UI assets and restrict IPC to named use cases and the intended WebView. Declare and test the policy for custom commands as well as plugin capabilities. Validate all IPC inputs in Rust. Avoid arbitrary filesystem, shell, SQL or network commands. Use a restrictive CSP, treat provider text as data and open approved external links outside the privileged WebView. Serve bounded cover bytes or narrowly scoped assets by application-issued reference and verify caching on profile changes. [Tauri capabilities](https://v2.tauri.app/security/capabilities/) · [Asset scope](https://v2.tauri.app/security/asset-protocol/)

Run HTTPS in Rust against configured providers. Test reqwest with rustls and normal certificate validation, including platform trust and proxies. Bound total time, body size, redirects, concurrency and request budgets. Preserve opt-in, Open Library identification and work/edition handling, Wikidata's bounded classification, TVmaze's series mapping, Retry-After, provenance, rights restrictions and safe diagnostics. Keep networking outside database write transactions. [Provider reference](external-metadata-providers.md) · [reqwest](https://docs.rs/reqwest/latest/reqwest/)

## Cost and behavior to preserve

| Disposition         | Vault components                                                                                                                                                       | Relative cost |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Keep                | Angular views, reactive forms, styles, translations, design assets and pure presentation tests                                                                         | Low           |
| Adapt               | Catalog, library, discovery and cover services, routing, profile state, HTTP mocks and acceptance drivers                                                              | Medium        |
| Port                | `LibraryService`, `CatalogWriteService`, rating/progress and provenance rules, provider parsing and budgets, image processing, schema invariants and integration cases | High          |
| Retire after parity | Active Spring REST and OpenAPI runtime contracts, JPA/Liquibase/PostgreSQL runtime, Java launcher and Docker, JWT and SMTP account flows                               | Medium        |

Use the historical OpenAPI contract from the legacy tag to enumerate DTO variants and behaviors, then replace HTTP-specific status and header semantics with explicit IPC results. Reuse fixtures, assertions and acceptance journeys as specifications, including L5 provider fixtures and `scripts/e2e/vault-local.cjs`. Port Java persistence and REST tests into Rust use-case, SQLite and IPC tests. Keep Angular tests that exercise presentation and adapt HTTP doubles. Preserve the Java baseline in Git without operating two backends long term.

Preserve atomic confirmation of work, external reference, new provenance, library entry and optional cover. Preserve partial uniqueness for normalized title/type with known versus missing date, unique provider references and profile/work pairs, rating and progress checks, and deletion only when no library references the work. Use explicit foreign keys on every connection and short serialized writes or immediate transactions with bounded busy handling. Exercise races, late rollback and schema upgrades. Recreate these guarantees with SQLite constraints and versioned migrations instead of translating PostgreSQL locking or Liquibase files mechanically. [SQLite transactions](https://www.sqlite.org/lang_transaction.html) · [Foreign keys](https://www.sqlite.org/foreignkeys.html)

Create parity fixtures for NFC, whitespace and case normalization, half-step ratings from one to ten, and exclusive progress units with season and episode paired. The current cover pipeline bounds input at 10 MiB and 20 megapixels and output at 800 × 1200 pixels and 500 KiB. Check the same limits and revoke cached object URLs when covers or profiles change.

For backups, evaluate a consistent SQLite snapshot, with rotation and validation before restore. Keep the portable business export separate. Include selected libraries, their referenced works, covers and provenance, and define the full export's treatment of unreferenced catalog works. Stage and validate imports before previewing their replacement scope. Require confirmation and a verified pre-import backup, then replace atomically. Evaluate opaque portable IDs independently of catalog matching and provider IDs. Define format versions, archive limits, compatibility and corruption behavior. [SQLite Online Backup API](https://www.sqlite.org/backup.html)

## Original prototype plan

Use one isolated Angular screen from Vault, a small Rust core and a disposable SQLite database. On all three platforms, demonstrate a packaged launch without a local HTTP server or Docker, a typed command with a typed error, and one transaction creating a work, library entry and cover. Force a late failure and verify no partial writes. Restart and verify data and image. Make one representative provider HTTPS request and verify a bounded failure offline while local operations still work. Export using the native picker, reimport the file and verify identical business data. Check cancellation without mutation and record OS, WebView and toolchain versions.

| Platform | Required proof                                                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows  | Install on a clean target with the chosen WebView2 provisioning, then verify routes, image rendering and native file dialogs.                                                                                                                                                         |
| Linux    | Test on the oldest proposed distribution baseline with WebKitGTK. Verify bundle dependencies, CSS, routing and native dialogs.                                                                                                                                                        |
| Android  | Test on a real device and the proposed minimum OS/WebView. Verify app-private persistence after activity recreation and process death, suspend/resume, image memory, and native document opening and creation with content URIs. Check backup policy against OS-managed cloud backup. |

Angular 18.2.5 is the starting reference and is outside active support. Verify actual routed screens, forms, CSS, fonts and cover previews on the three WebViews, then select a supported Angular upgrade path for release. Android may require a narrow native bridge for save/create if the plugin cannot satisfy the picker workflow. Plan CI on native desktop runners and an Android SDK/NDK runner, with signed artifacts and clean-install and upgrade smoke checks. [Angular compatibility](https://angular.dev/reference/versions) · [Tauri WebViews](https://v2.tauri.app/reference/webview-versions/) · [Prerequisites](https://v2.tauri.app/start/prerequisites/) · [Dialog](https://v2.tauri.app/plugin/dialog/) · [Android Auto Backup](https://developer.android.com/identity/data/autobackup) · [Distribution](https://v2.tauri.app/distribute/)

## Agreed development order

1. Complete stack validation in Lot 6. L6.1 is complete.
2. Port Vault at functional parity in Lot 6 with the explicitly approved local-profile adaptations. Evaluate portable identifiers during data-model design.
3. Develop new local features in Lot 7, including portable exchange, backup, restoration and UI refinements.
4. Prepare and distribute the desktop beta in Lot 7, then adapt and distribute Android in Lot 8. Connected evolution remains deferred.

The official roadmap, issues and milestones are tracked separately for L6.2.
