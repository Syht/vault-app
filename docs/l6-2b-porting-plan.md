# L6.2b — Reconstruction and validation plan

Status: **Approved — L6.2b completed**. This plan does not authorize implementation, deletion or commits. [L6.2a](l6-2a-target-architecture.md), the ADRs and functional overview remain authoritative. The reference tag `legacy-java-v0.1.0` peels to `c06a64bf2f03f86d0ccd0616a24e5d41e29a2f99`. Preserve historical guarantees except explicitly approved adaptations. No experimental Java/PostgreSQL data migration is planned. Portable import/export, backup, restoration and synchronization are outside Lot 6.

## Clean-slate transition

Rebuild within the existing Git repository, retaining its history, tags, issues, milestones, useful documentation and project configuration. L6.3a removes the entire legacy application and infrastructure and the prototype; L6.3b initializes a fresh Rust/Tauri/Angular application. These are two distinct commits on the working branch. L6.3a is an explicit exception to intermediate buildability; L6.3b restores a buildable, runnable project. Thereafter each increment builds with only its implemented routes and contracts. Never maintain a second active implementation, unused REST services, fake business results or temporary logic intended to be replaced in the next increment. Hide or clearly mark unavailable capabilities until their real vertical slice exists.

In L6.3a inventory every path to remove or retain before deletion: Java sources/resources/tests, Maven and wrappers, launcher, JHipster generators and scaffolding, PostgreSQL and Docker/Compose infrastructure, old Angular application and tooling, prototype, scripts, CI and documentation references. Retain useful documentation, repository metadata, agent configurations adapted in L6.2c and other non-obsolete files; classify individually rather than deleting indiscriminately. Verify the detached `../vault-app-legacy` worktree or read-only tag is accessible and matches the reference. Never modify it, run its builds or use its agent configuration. Preserve the POC report and evidence in permanent documentation, record the exact Git commit containing the last prototype version, and repair links in ADRs and feasibility documentation before removing the prototype. The Java tag predates the prototype and cannot serve as its evidence. Do not automatically delete or reset databases, Docker volumes, local data or system installations.

L6.3b creates Angular directly on a maintained version. Study and obtain approval for Angular, Node.js, TypeScript and associated dependency versions and compatibility before initialization; no sequential upgrade of the old Angular project. Selectively reuse historical components, styles, assets and meaningful tests from the read-only reference when their real feature is built, adapting to IPC and the new toolchain. Reconstruct routes, forms, cards, covers and dashboard as useful; avoid carrying over obsolete auth/admin screens, generated REST adapters or JHipster scaffolding. Keep historical functional and OpenAPI contracts as references, not an active backend.

Replace old Maven/server, launcher, Docker and HTTP lifecycle scripts and CI jobs with proportionate Rust formatting, Clippy, unit and real SQLite integration tests; deterministic ts-rs generation/drift and IPC serialization checks; Angular lint/build and relevant tests; and native platform build checks as available. Device-level checks remain explicit gates. In L6.3a document the intentionally non-buildable state and update CI so it does not pretend the application still exists; restore meaningful checks in L6.3b. No old database volumes are changed.

## Approved chronology

L6.0 feasibility and L6.1 multiplatform POC are complete; L6.2a architecture and L6.2b this plan are complete. L6.2c covers roadmap, GitHub tracking and agent configuration separately. The following implementation stages require the relevant authorization. Each stage adds focused automated tests and independent review, plus interactive validation of delivered functionality. Targeted native capabilities are validated on applicable platforms as they arrive. Schema work follows L6.2a: numeric version and deterministic initial fingerprint, with explicit incompatibility and no automatic reset.

### L6.3a — Legacy application and prototype retirement

**Prerequisites and scope:** complete L6.2c and obtain explicit authorization for the inventory and removal. Execute the clean-slate transition and evidence preservation above; do not initialize the new application. Reference: legacy tag and prototype's last immutable commit.

**Acceptance and validation:** inventory accounts for removed and retained paths; historical sources and POC evidence remain accessible; documentation links resolve; no active legacy application or prototype remains. Review the diff and links without running application tests or builds. The repository intentionally does not compile at this point. Proposed separate commit: `refactor: retire legacy application and feasibility prototype`.

### L6.3b — Native Rust, Tauri and Angular foundation

**Prerequisites:** L6.3a, approved compatible dependency versions and implementation authorization. Initialize fresh `vault-core` and `vault-tauri` packages and Angular shell; introduce native paths, desktop single-instance per data directory, narrow IPC/ts-rs contracts, error conventions and blocking execution boundary. Build CI for the new stack. Do not create speculative domain abstractions.

**Acceptance and validation:** application builds, launches and exits without Java/PostgreSQL; a concurrent desktop launch reports contention and exits cleanly; automatic activation is deferred to Lot 7; only real shell routes are reachable. Verify Rust/Angular builds, formatting/lint, IPC serialization and generated contract drift; manually test desktop startup, path and single instance, and native Android shell when available. Validate file locking, independent directories, process termination and platform paths. Proposed separate commit: `feat: initialize native Rust Tauri and Angular workspace`.

### L6.4 — SQLite persistence and local profiles

**Prerequisite:** L6.3b. Introduce schema version/fingerprint, SQLite blocking owner, foreign keys, explicit transactions, UUIDs and active-profile generation. Implement first-profile creation, last-used startup, selection, switching and confirmed deletion, including protection of the last profile.

**Acceptance and validation:** profiles survive restart; selection and deletion follow L6.2a, including stale operation rejection after A→B→A. Test real SQLite initialization, restart, incompatible fingerprint, rollback and context races, plus IPC and Angular flows; manually exercise creation, selection, deletion and restart. Decide fingerprint mechanism and active-profile transition before implementation. Extend deletion atomically whenever later tables arrive.

### L6.5 — Shared catalog and six media types

**Prerequisite:** L6.4. Introduce one Unicode normalization and identity policy, duplicate constraints, genre vocabulary and catalog create/read/edit/delete for all six types. Use the historical catalog UI, OpenAPI and tests as references; selectively reuse suitable presentation.

**Acceptance and validation:** create, browse, search, edit and explicitly delete unreferenced works for each type; preserve field bounds, immutable type, dated/undated identity, literal wildcard search and deterministic ordering. Test Rust Unicode fixtures, validation, SQLite constraints and concurrent duplicate writes, IPC and Angular forms; manually exercise all types and offline restart. Confirm Unicode equivalence and legacy bounds/collation. L6.6 extends deletion protection when library references exist; do not build a temporary competing resolution path.

### L6.6 — Personal libraries

**Prerequisite:** L6.5. Introduce one entry per profile/work, add existing work, manual create-or-reuse and removal. Reuse catalog identity and transactional work resolution, active context and shared errors; do not overwrite reused work data. Reference: `LibraryResourceIT` and library/catalog UI.

The final L6.6 navigation opens My library with the active profile. Active profile opens profile management, and Catalog and My library share one persisted grid/list preference. See the [L6.6 record](l6-6-personal-libraries.md) for the approved interaction and acceptance status.

**Acceptance and validation:** two profiles share works but have separate entries; creating or adding is atomic, duplicates are rejected, library removal preserves the catalog and catalog deletion is blocked while any profile references it. Test real SQLite uniqueness, add/delete races, rollback and profile deletion, IPC and Angular flows; manually add, reuse, remove and switch profiles. Status/rating/progress controls are absent until L6.7, not simulated.

### L6.7 — Personal tracking and ratings

**Prerequisite:** L6.6. Introduce shared validation for unrestricted status transitions, fixed media-specific progress units, half-point ratings and aggregate means. Reference: `LibraryEntryTest`, `LibraryEntryPersistenceIT` and tracking UI.

**Acceptance and validation:** all statuses and valid progress for all types work, invalid combinations fail, ratings and no-vote/two-decimal means match reference, and other profiles remain independent. Deleting a rating or profile updates the shared mean. Test Rust validation, SQLite constraints/rollback, IPC and Angular; manually track and rate across profiles and restart.

### L6.8 — Shared and personal covers

**Prerequisites:** L6.6–L6.7. Introduce one image processing pipeline, native picker, shared and personal storage and fallback, extending the existing atomic create/reuse and deletion operations. Reference: `CoverImageProcessorTest` and cover UI.

**Acceptance and validation:** JPEG/PNG limits, output size and dimensions, personal override and shared fallback match L6.2a; reuse cannot overwrite shared cover; removal and invalid/failed writes preserve the correct data. Test image validation, SQLite atomicity, profile isolation, delayed A→B→A operations, IPC and Angular states. Manually select, replace and remove covers on target platforms including Android; verify picker permissions and codecs.

### L6.9 — Dashboard

**Prerequisites:** L6.7–L6.8. Reuse profile-scoped library summary and stable list, with no second calculation or dashboard table. Reference: `home.component` and its specs.

**Acceptance and validation:** counts and the bounded in-progress selection use the existing order and active profile. Desktop capacity follows the available width and mobile is capped at three. Mutations refresh the display, and empty/loading/error/retry and stale responses behave correctly. Test summary, ordering and Angular states; manually check two profiles and restart.

### L6.10 — Network diagnostics, shared discovery and Open Library

**Validation sequence for L6.10–L6.12:** Verify each increment technically, including feasible autonomous native tests. Technical clearance lets the next approved increment proceed. After L6.12, run owner-led manual acceptance of all three providers. The owner passed all 42 joint checks, the local confirmation recipe on all three platforms and all four targeted Windows search retention checks. See the [acceptance record](l6-12-joint-acceptance.md). [PR #54](https://github.com/Syht/vault-app/pull/54) integrated `feature/external-discovery` into `main` at `e7d6f0c`. Start L6.13 from updated `main` after approval and reuse applicable evidence. The platform and functional criteria below apply to the joint acceptance.

Extend Catalog's **New work** and My library's **Add a work** entry points with shared provider search, preview and manual or prefilled metadata entry. In L6.6 both buttons open the manual form directly. Confirmation keeps the entry point's destination. Catalog confirms the shared work alone, while My library also confirms the association with the active profile in the same transaction.

**Prerequisites:** L6.6–L6.8. Investigate the POC failure first using minimal real native requests and safe diagnostic categories. Manual online search failed on all three platforms although an automated Windows HTTPS check succeeded; the cause remains unknown. Introduce the shared provider dispatch, reference resolution and field attribution only with the first real Open Library book/work/edition search, preview and confirmation. Reuse identity, create-or-reuse, profile generation, cover and transaction rules. Reference: Open Library provider, `ExternalMediaServiceTest` and `ExternalMediaResourceIT`.

**Acceptance and validation:** transient search/preview, confirmed atomic create/reuse without overwrite, reference and edition conflict detection, attribution and modified flags, and renewed confirmation when data or rights change all match L6.2a. Offline, outage and rate limits preserve local workflows; no unverified automatic artwork or external ratings in means. Test controlled provider responses, SQLite rollback/conflicts, delayed A→B→A, IPC and Angular. Real search, preview and confirmed addition must work on Windows, Linux and Android; record platform, query and result. Diagnose HTTP/TLS, environment, request and UI separately. Resolve network and provider access before acceptance.

### L6.11 — TVmaze integration

**Prerequisite:** Technical clearance of L6.10. Add TVmaze series through the same shared discovery, reference, provenance and confirmation paths; no duplicate resolution framework. Reference: `TvmazeProviderTest` and external resource tests.

**Acceptance and validation:** real series search, preview and confirmed create/reuse, errors and offline fallback work using the shared invariants. Test controlled responses, conflicts/rollback, IPC and Angular; validate real provider flow on Windows, Linux and Android. Recheck provider-specific mapping and rights before implementation.

### L6.12 — Wikidata integration

**Prerequisite:** Technical clearance of L6.11, granted on 2026-12-14. Add Wikidata anime, manga, comics and films using the same discovery foundation after owner approval of the [L6.12 design](l6-12-wikidata.md). Reference: `WikidataProviderTest` and external resource tests.

**Acceptance and validation:** each supported type has real search, preview and confirmed create/reuse with correct mapping, attribution, conflicts and failures. Test controlled responses and shared transaction/IPC/UI behavior; validate real provider flows on Windows, Linux/WSLg and physical Android using the [joint acceptance plan](l6-12-wikidata.md#joint-manual-acceptance). Confirm provider-specific mappings and rights before implementation.

### L6.13 — Integrated multiplatform parity validation

See the [proposed execution and owner acceptance plan](l6-13-multiplatform-validation.md).

**Prerequisites:** L6.4–L6.12, the joint manual provider acceptance and integration of `feature/external-discovery` into `main`. Validate complete local and provider journeys on Windows, Linux and Android, including a physical Android device: initialization/restart, profiles, six types, shared catalog and two-profile isolation/deletion, tracking/means, covers, dashboard and all providers. Reuse earlier evidence where it covers the integrated revision and rerun affected or uncovered checks. Check native paths, pickers, desktop single-instance and physical touch gestures. Disable outbound network for the whole application including Rust, verify edits and restart, then reconnect and search; a browser-only DNS block is insufficient.

**Acceptance and validation:** full approved functional parity, including actual provider search, preview and confirmed addition on all three targets. Run combined Rust, real SQLite, IPC, Angular, contract and platform build checks, then record manual platform versions, steps, evidence and defects. A mock, build, HTTPS probe or another platform's result does not prove native search. Fix defects and rerun affected checks; device availability and provider/network access are scheduling risks.

After technical parity is established, propose a standalone cleanup for explicit owner approval. Keep it separate from parity fixes and preserve durable requirements, decisions and relevant validation evidence. Recheck affected behavior after cleanup. The owner's final L6.13 manual acceptance uses the cleaned candidate.

### L6.14 — Port closure and integration

**Prerequisite:** L6.13 technical parity and final manual acceptance of the cleaned candidate, with remaining defects resolved or explicitly accepted. Reconcile delivered behavior, standalone documentation, retained evidence, CI and dependencies. Verify that tracked source and documentation are independent of the retired stack and its worktree. Preserve the historical tag and Git history. Worktree removal requires separate explicit approval. Independent review and user acceptance close the port. Record deferred behavior and keep distribution in its designated lot.

## Shared components and sequencing

L6.3b introduces IPC DTOs, safe errors, paths and execution boundary; L6.4 introduces SQLite transactions, schema/fingerprint, UUIDs and profile generation. L6.5 introduces the single identity and genre rules; L6.6 reuses them for transactional create-or-reuse; L6.7 adds shared tracking validation and means; L6.8 adds one image pipeline; L6.9 reuses library summaries; L6.10 introduces shared provider reference and attribution logic used by L6.11–L6.12. Introduce each component at its first real use. Every newly introduced table extends profile/catalog deletion and rollback validation immediately. The split between catalog, library and tracking must not duplicate rules or require a disposable implementation.

## Functional and test traceability

The table groups guarantees rather than promising a one-for-one translation. **Keep** means retain a still-applicable Angular test with its reusable component; **port** means rewrite the behavioral check in Rust; **adapt** means validate the same invariant with real SQLite or actual IPC rather than PostgreSQL/REST; **replace** means equivalent observable validation for changed architecture; **drop** means the mechanism has no target counterpart. Historical paths below are relative to the tag, not files to modify.

| Scenario / invariant and representative historical evidence                                                                                                                                                                                                  | Disposition and target checks                                                                                                                                                                                                    | Increment                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Title normalization (NFC, Unicode spaces, case), dated/undated identities, collisions, literal `%`/`_`, deterministic pagination; `domain/MediaCatalogTest`, `CatalogReadResourceIT`, `CatalogWriteResourceIT`                                               | Port pure fixtures; adapt uniqueness, concurrent creates and literal search to SQLite; adapt form/list component tests to IPC. Verify Unicode and ordering on target platforms.                                                  | L6.5                                   |
| Six media variants, genre codes, immutable type, field constraints and exact monetary values; `MediaCatalogPersistenceIT`, catalog OpenAPI and form specs                                                                                                    | Port validation/serialization; adapt schema checks and round trips to SQLite/IPC; retain or adapt reusable form tests.                                                                                                           | L6.5                                   |
| Create, duplicate rejection and create-or-reuse without overwrite; referenced deletion blocked; `CatalogWriteResourceIT`, `LibraryResourceIT`                                                                                                                | Adapt to real SQLite, exercise rollback, concurrent duplicate and add/delete races, plus IPC and UI flows.                                                                                                                       | L6.5–L6.6; extend L6.8 and L6.10–L6.12 |
| Profile scoping, A→B→A delayed requests, selection and deletion including last-profile protection                                                                                                                                                            | Replace account context tests with Rust/SQLite and IPC context-generation tests; Angular switching and confirmation; extend atomic cleanup and means as tables arrive.                                                           | L6.4–L6.12                             |
| Unrestricted statuses, type-specific progress, half-point bounds, two-profile mean and no votes; `LibraryEntryTest`, `LibraryEntryPersistenceIT`, `LibraryResourceIT`, `library/*.spec.ts`                                                                   | Port domain checks; adapt persistence/transaction and IPC; keep/adapt Angular tracking tests, including deletion effects.                                                                                                        | L6.7, L6.13                            |
| Common/personal image formats, limits, transparency/aspect, fallback, isolation and atomicity; `CoverImageProcessorTest`, catalog cover specs, `LibraryResourceIT`                                                                                           | Port image rules; adapt BLOB and rollback tests to real SQLite, UI/IPC to native picker; manually verify platform picker.                                                                                                        | L6.8, L6.13                            |
| Dashboard counts, adaptive in-progress capacity, empty/loading/error/retry and profile switching; `home/home.component.spec.ts`                                                                                                                            | Keep/adapt component behavior, port shared summary checks; exercise delayed responses.                                                                                                                                           | L6.9                                   |
| Transient search/preview, provider parsing, failures, rate limits, reference/edition conflicts, re-confirmation, attribution/modified flags and cross-profile reuse; `ExternalMediaResourceIT`, `ExternalMediaServiceTest`, `service/external/*ProviderTest` | Port controlled provider/domain tests; adapt transaction, rollback and error contract to SQLite/IPC; adapt Angular search/import UI; real search on all three platforms is mandatory.                                            | L6.10–L6.13                            |
| Restart persistence, schema initialization, version/fingerprint rejection and integrity; PostgreSQL/Liquibase persistence suites                                                                                                                             | Replace engine-specific tests with real SQLite file and connection tests; verify rollback, foreign keys, explicit error, never automatic reset.                                                                                  | L6.4 onward, L6.13                     |
| Error safety and offline local operation; `LoggingConfidentialityTest`, external and catalog suites                                                                                                                                                          | Replace REST/error translation with sanitized IPC error tests and safe diagnostics; manually validate offline workflows and provider failure.                                                                                    | L6.3b–L6.13                            |
| Pure Angular cards, forms, shared presentation and applicable specs; `app/catalog`, `app/library`, `app/home`                                                                                                                                                | Keep where unchanged; adapt affected tests and services to actual IPC rather than HTTP mocks.                                                                                                                                    | L6.3b, L6.5–L6.12                      |
| JWT, email activation/recovery, account/admin, Spring/JHipster endpoints, launcher, Hibernate and PostgreSQL lock/retry mechanics                                                                                                                            | Drop obsolete mechanism-specific tests. Profile ownership, confidentiality, data integrity, native startup and user-visible failure guarantees receive equivalent checks above; do not recreate authentication or Java launcher. | L6.3b–L6.6                             |

Additional evidence: legacy suites are under `src/test/java/com/syht/vaultapp/`, notably `web/rest/`, `domain/` and `service/`; Angular specs are under `src/main/webapp/app/`. Existing end-to-end HTTP lifecycle scripts such as `scripts/e2e/vault-local.cjs` are replaced by native journeys preserving relevant behavioral assertions. No historical test counts are parity targets.

## Risks and implementation decisions

- Select and obtain approval for supported Angular, Node.js, TypeScript and compatible dependencies before L6.3b; verify current support and compatibility then.
- Define the SQLite initial-schema fingerprint, supported SQLite version and incompatibility presentation before L6.4; verify Unicode and ordering compatibility before L6.5.
- Validate the desktop file lock, clean contention behavior, platform paths and permissions in L6.3b; automatic foreground activation is deferred to Lot 7.
- Before L6.3a removal, verify historical access, retain POC evidence and identify its last immutable commit; correct links and preserve agent configurations and useful documentation. Do not touch databases, volumes or installations.
- Profile separation is organizational, not authentication. Preserve confidentiality, safe native permissions and data integrity when obsolete security and launcher tests are retired.
- Real external search, preview and confirmed addition remain required for each provider on Windows, Linux/WSLg and physical Android in the joint manual session after L6.12. Technical smoke checks during development supplement the joint session.

This approved plan does not modify the official roadmap or GitHub tracking; L6.2c addresses those separately.
