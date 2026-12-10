# Vault Project Roadmap

> **Purpose:** Central delivery roadmap for the Vault refactoring. The Functional Overview is the authority for product behavior; the Technical Overview records the validated architectural direction and the current technical baseline. This roadmap explains how to progress from that baseline toward those targets.
>
> **Last updated:** 2026-12-07
>
> **Roadmap status:** Proposed for review
>
> **Progress status:** Lots 1–4 are `COMPLETED` and integrated. Lot 5 is `IN_PROGRESS` at resilience, provider quotas and duplicates L5.7; Lot 6 is `NOT_STARTED`.

## 1. Product and delivery direction

Vault is a standalone application for tracking cultural works, including anime, TV series, movies, books, comics, and manga. Users can discover or manually create works, reuse entries in a shared catalog, keep separate personal libraries, record their current consumption status and progress, and rate works. The personal rating remains private to its user; an arithmetic mean is visible to users of the same installation.

The current delivery target is a Windows and Linux web application backed by a local PostgreSQL service whose lifecycle is managed with Vault. The catalog and accounts are local to an installation. Core local workflows should not depend on external discovery providers. Standalone Windows and Linux remain the current target; a standalone Android application is a future objective. A connected offline-first mode is a separate future architecture tracked in #32 and is not required for Lot 5.

This is a progressive refactor, not a presumption that every current component must be replaced. The existing project is a JHipster-generated Spring Boot and Angular application. The shared catalog and account-specific library model are implemented; Lot 4 provides the integrated Angular local workflows. The target work therefore reuses useful foundations where they fit, while replacing global media tracking behavior with shared catalog and account-specific library behavior.

## 2. Validated decisions and delivery constraints

These decisions constrain all lots. They are not open roadmap questions.

### Catalog and personal libraries

- Users of one installation share catalog works and their descriptive metadata.
- Each user has a separate personal library. Consumption status, progress, and personal rating belong to that user's relationship with a catalog work.
- Removing a work from one personal library never deletes the catalog entry. A catalog entry is never deleted automatically when it has no library references.
- Any user may explicitly delete a catalog work only when no personal library references it. This is separate from personal library removal.
- Initially, all users have the same rights. A differentiated role system is a possible later evolution.

### Tracking, publication, and ratings

- Personal consumption statuses are `TO_CONSUME`, `IN_PROGRESS`, `FINISHED`, and `DROPPED`. Transitions between any two statuses are unrestricted. A temporary pause remains `IN_PROGRESS`; no separate session history is required. A finished work remains in the user's library and may be resumed.
- Progress uses one fixed unit for each media type: books use pages; movies require no progress position; comics use volumes; manga use chapters; TV series and anime use seasons and episodes. Alternative or simultaneous units are outside the validated scope.
- Publication status applies to the work as a whole and is one of `UPCOMING`, `ONGOING`, `HIATUS`, `COMPLETE`, or `CANCELED`. `RELEASED` and `REBOOTED` are not statuses.
- A personal rating is from 1 to 10 in increments of 0.5. The shared overall rating is the arithmetic mean of personal ratings and is displayed to two decimal places. Personal ratings remain separate from that shared mean.

### Accounts, local operation, and data

- Multiple accounts can use one installation, sharing its catalog but not their personal tracking.
- Creating an account requires an email transport for confirmation; Internet access depends on the selected mail service. Signing in to an existing account must work offline.
- PostgreSQL is the local database for the initial web mode. Vault manages its local service lifecycle and stored data persists across application and database restarts.
- Separate installations do not automatically share or synchronize their data. Remote-hosted PostgreSQL is a secondary future option; standalone Android is a major long-term objective. Neither is part of the current web delivery scope.
- There is no existing business data to preserve or migrate. Liquibase schema migrations are still required to create the full schema from a blank PostgreSQL database and evolve it over time. Example CSV data is disposable.
- External providers are optional discovery and metadata sources. Search results are not saved to the catalog automatically; a confirmed addition reuses a matching local work or creates one. Manual work creation and local catalog use must not depend on providers.

## 3. Current baseline and reuse posture

This summary reflects the repository and the prior read-only audit; it is not a requirement to preserve the existing design.

| Area                                        | Roadmap posture                                                | Current evidence and implication                                                                                                                                                           |
| ------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spring Boot, Angular, Maven, JHipster       | Keep as the current web baseline, subject to normal validation | These frameworks and the project tooling are already present. The long-term reuse of every generated component is not implied.                                                             |
| PostgreSQL and Liquibase                    | Keep the database choice; refactor schema and migrations       | PostgreSQL configuration and Liquibase changelogs exist. The target schema must represent shared catalog data separately from user tracking and must initialize from a blank database.     |
| Account and email flows                     | Implemented                                                    | Registration, activation and recovery use email codes; activated accounts can sign in offline.                                                                                             |
| Media domain and CRUD                       | Refactor or replace affected behavior                          | `Media` holds shared catalog information and `LibraryEntry` holds personal tracking. The unified catalog API and separate personal-library operations are implemented on the Lot 4 branch. |
| Angular account/admin scaffold              | Reuse where useful                                             | Login, account, shared UI, and administrative screens are reused alongside the Vault catalog and personal-library journeys.                                                                |
| Generated media screens and CRUD experience | Replace for Vault user journeys                                | Vault catalog and personal-library workflows replace the generated media experiences in the integrated client.                                                                             |
| Sample CSV data                             | Disposable                                                     | Files under `src/main/resources/config/liquibase/data/` are test/example data and are not business data to preserve.                                                                       |
| External discovery                          | Build as an optional capability                                | No selected provider is a baseline dependency. Local catalog and manual workflows must stand independently.                                                                                |

## 4. Delivery phases and roadmap lots

The phases group the six agreed lots for readability. They do not add a preparatory Lot 0. Schema changes are developed incrementally with the work that needs them; Lot 6 validates their complete lifecycle rather than postponing all migrations until the end.

### Cross-cutting Java refactor

R1–R8 is complete. It aligned application logging, constructor injection, DTO and entity boilerplate, media and genre identity, and Spring mappings with the [Java implementation baseline](technical-overview.md#java-implementation-baseline). Lot 1 is complete.

- **Deferred account follow-up:** Characterize `User` equality with Hibernate proxies. Assess consolidating the public DTO conversion constructors with `UserMapper` and explicitly listing allowed fields in sensitive projections. Review HTTP problem details for raw exception or cause messages and paths, particularly under the `local` profile.
- **Catalog persistence:** Schema uniqueness for `media_genre (media_id, genre_id)` and subtype `media_id` columns is implemented. Catalog replacement uses `@MappingTarget` on the managed entity, with explicit genre handling ([#2](https://github.com/Syht/vault-app/issues/2)).
- **Lot 6 release and dependency validation:** Check third-party diagnostics for sensitive values and repeat the media and genre proxy tests on Hibernate upgrades.
- **Build warnings to investigate:** Maven reports dependency convergence warnings (including `jsr305`, `commons-io`, and `commons-text`) and Lombok reports that the generated `MediaDTO` collection initializer is ignored by `@SuperBuilder`. Assess the effective dependencies and builder defaults before changing tooling or behavior. Javadoc generation also reports missing comments and tags, including in generated sources; track these documentation warnings here without treating a successful incremental Javadoc invocation as a fresh generation.

### Phase A — Local foundation

#### Lot 1 — Local lifecycle, persistence, and accounts

**Objective:** Establish the local runtime and account foundation required by the initial standalone web mode.

**Scope and expected results**

- Define and deliver the local PostgreSQL start, readiness, stop, and restart lifecycle managed with Vault.
- Persist database contents across application and PostgreSQL restarts.
- Support account creation with email confirmation when email transport is available, and offline sign-in for an already existing account.
- Ensure local account and application workflows do not require a remote application server. Do not equate loss of Internet access with loss of the local PostgreSQL service.
- Keep initial account rights uniform; do not introduce differentiated roles as part of this lot.

**Local lifecycle delivery steps**

| Step | Scope                                                                                                                                   | Status                              |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| A    | Dedicated local Compose project                                                                                                         | Completed                           |
| B    | Spring `local` profile, Liquibase, readiness, graceful shutdown, JWT, and optional SMTP                                                 | Completed and technically validated |
| C    | Standalone Vault launcher, including secret generation and storage per installation                                                     | Completed and technically validated |
| D    | Persistence guarantees, incident recovery, installation isolation and locking, and backup and restore                                   | Deferred for reassessment in Lot 6  |
| E    | Advanced integrated validation and packaging, including distribution and completion of in-flight HTTP requests during graceful shutdown | Deferred for reassessment in Lot 6  |

The completed A–C foundation and email-code account flows complete Lot 1. D and advanced E are deferred to Lot 6 and do not block the functional lots. Integrated validation covered registration, activation, recovery, SMTP failure and retry, persistence, and offline sign-in.

The [Technical Overview](technical-overview.md#7-local-postgresql-lifecycle-and-future-remote-operation) records launcher limitations and the deferred D1 decisions. Reassess D and E in Lot 6, including validation of an in-flight HTTP request during graceful shutdown.

**Dependencies:** None among the roadmap lots. This lot establishes prerequisites for Lot 2.

**Validation criteria**

- A fresh local installation can start the application and its PostgreSQL service, reach readiness, and shut both down through the intended local workflow.
- Account, catalog, and library data written to PostgreSQL remain after stopping and restarting the application and database.
- A confirmed existing account can sign in with Internet access disabled while local services are available.
- New account creation completes only through the email-confirmation flow and is verified with connectivity available.
- Provider or email-service unavailability does not make existing-account sign-in depend on a remote service.

**Tests and review:** PostgreSQL lifecycle and persistence integration tests; account registration and existing-account offline sign-in scenarios; Architect review of lifecycle boundaries; Tester verification on a clean local setup; Reviewer review of the implementation.

**Dependencies and risks:** End-to-end acceptance covers the launcher-managed runtime and the account flows. Password recovery remains email-based and falls outside offline acceptance.

**Current status:** `COMPLETED`

### Phase B — Domain and local backend

#### Lot 2 — Catalog, libraries, and personal tracking model

**Objective:** Establish the domain rules and persistence model that separate shared works from account-specific tracking.

**Scope and expected results**

- Represent shared catalog works, supported media types, descriptive metadata, and the five validated publication statuses.
- Represent each personal library as account-specific tracking of shared catalog works.
- Keep personal consumption status, the fixed per-media progress unit, and personal rating separate from shared catalog information.
- Represent the shared arithmetic mean of personal ratings, displayed to two decimal places, without conflating it with an individual's rating.
- Apply the validated unrestricted status transitions, one fixed progress unit per media type, and explicit catalog deletion eligibility. No session-history feature is in scope.
- Produce Liquibase schema changes alongside this work, sufficient to create the evolving model from a blank database. No business-data migration is required.

**Existing areas:** `domain/Media.java` and its media subclasses, `Genre`, `LibraryEntry`, media DTOs/mappers/repositories/services, `src/main/resources/config/liquibase/changelog/00_init_media_schema.xml`, related changelogs, and media sample CSV files. Personal rating and progress are held on the library entry.

**Dependencies:** Lot 1's account identity and persistent local database foundations.

**Validation criteria**

- Two accounts can refer to the same catalog work while their status, progress, and personal rating remain independent.
- Shared descriptive metadata, publication status, and the two-decimal overall rating are common to both accounts.
- Valid progress uses only the fixed unit for its media type; movies do not require a progress position.
- All transitions among the four personal consumption statuses are accepted, and a finished work can be resumed without a session-history record.
- Catalog deletion is eligible only when no personal library references the work; loss of the final reference alone does not delete it.
- The Liquibase changelog sequence creates the model from a blank PostgreSQL database.

**Tests and review:** Unit tests for domain rules (including rating range and 0.5 increments, mean calculation and two-decimal presentation); PostgreSQL integration tests for account/catalog/library isolation and deletion integrity; blank-database migration test; Architect validates the conceptual mapping before detailed implementation.

**Dependencies and risks:** This is the main structural pivot from the existing global `Media` tracking fields. Avoid designing frontend behavior against a provisional model. No old business ratings, progress values, or publication values need conversion because there is no business data to retain.

**Current status:** `COMPLETED` and integrated in `main` under [#12](https://github.com/Syht/vault-app/issues/12).

#### Lot 3 — Catalog and library backend operations

**Objective:** Expose and enforce the local catalog and personal-library behavior through backend operations.

**Scope and expected results**

- Browse and search local catalog entries; distinguish works already followed by the current account from works only in the shared catalog.
- Create works manually and add existing catalog works to the current account's library without duplicating them.
- Read and update shared descriptive metadata and publication status.
- Add, update, and remove personal library tracking, including status, applicable progress, and personal rating.
- Return the shared rating mean with two decimal places.
- Enforce the personal rating range of 1–10 and increments of 0.5 at the backend boundary.
- Permit explicit catalog deletion by any user only when no personal library references the work; never delete automatically on personal library removal.
- Apply consistent input validation, authentication context, error behavior, and transactional integrity across operations.

**Existing areas:** A unified catalog REST API and separate personal-library operations, with type-specific DTOs, OpenAPI descriptions, services, repositories and mappers.

**Dependencies:** Lot 2's validated domain and persistence model. Lot 1 account identity is required for every personal operation.

**Validation criteria**

- A second account can find and add an existing shared work without creating a duplicate catalog entry.
- Updating shared metadata is visible across accounts, while one account's tracking updates do not alter another's values.
- Library removal leaves the catalog entry in place, including when it removes the last personal reference.
- Explicit deletion succeeds for any user only when no library references exist, and is rejected while any reference remains.
- External provider availability is not required for local browsing, manual creation, or personal tracking.

**Tests and review:** Service/domain unit tests; API integration tests with at least two accounts; server-side rejection tests for ratings outside 1–10 or off the 0.5 increments; tests that all accounts see the arithmetic mean displayed to two decimal places; deletion and transaction tests; contract/error validation review. Tester verifies local workflows; Reviewer checks access and integrity boundaries.

**Dependencies and risks:** The API contract is a gating input to full frontend integration in Lot 4. Avoid parallel changes to domain constraints and API semantics without coordination. The implemented normalized-title search and filters form the initial baseline; further search and filter options remain open.

**Current status:** `COMPLETED` and integrated into `main` via PR #25. Catalog management ([#2](https://github.com/Syht/vault-app/issues/2)) is integrated, and personal-library operations and transactional create-and-add are implemented in [#13](https://github.com/Syht/vault-app/issues/13). Backend account isolation, two-account behavior, concurrency and integrity were validated; browser and offline end-to-end journeys remain for Lots 4 and 6.

### Phase C — User-facing local workflows

#### Lot 4 — Angular interface for local workflows

**Objective:** Replace generated media experiences with the essential Vault catalog and personal-library journeys.

**Scope and expected results**

- Provide local catalog browsing, work details, and the account's own library.
- Support adding an existing local catalog work, manual creation, personal removal, and the status/progress/rating workflows.
- Allow users to edit shared descriptive metadata and publication status; changes must be visible to every account using the installation.
- Present the fixed progress unit for each media type, the personal rating input in 0.5 increments, and the shared mean to two decimal places.
- Clearly distinguish shared work metadata and publication status from private tracking values.
- Provide basic work discovery and organization. Filtering by media type and consumption status is a validated minimum; detailed search, filters, and sort choices remain open.
- Preserve existing account flows and locally available workflows when the Internet is unavailable, subject to the local application and database being available.

**Existing areas:** Angular routing and account/authentication services, shared components, and generated entity screens under `src/main/webapp/app/entities/`. Existing screens can inform reusable UI patterns but do not implement Vault's intended journeys.

**Dependencies:** Lot 2 for stable domain behavior and Lot 3 for the backend contract. UI exploration and component work may start after the domain rules and an agreed API contract are stable; integration completion depends on Lot 3.

**Validation criteria**

- A user can complete representative local journeys: browse, add an existing work, manually create a work, track it, finish and resume it, rate it, and remove it from their library.
- The UI displays shared and personal information in the correct contexts and does not imply personal removal deletes the catalog work.
- A user can edit a work's shared metadata and publication status locally, and another account sees the changes while local services are available, including with Internet access disabled.
- Two accounts see the same catalog and shared mean but their own statuses, progress, and personal ratings.
- The UI remains usable for local workflows with Internet access disabled while local services remain available.
- The UI enforces media-specific progress input and rating increments and renders the shared mean to two decimals.

**Tests and review:** Angular unit/component tests; API-backed workflow tests including a two-account check that shared metadata edits are visible to the other account; end-to-end scenarios for the journeys above; full host-and-server offline check with local PostgreSQL and Vault available, deferred to #19. Tester validates the user-visible flows; Reviewer reviews UI/backend integration.

**Dependencies and risks:** Generated entity routes and forms may encode the old global-media model. Avoid building the full experience against mock contracts that differ from Lot 3. Detailed sorting and filtering are not prerequisites for a first usable local workflow.

**Current status:** `COMPLETED` and integrated through PR #30. Full host-and-server offline validation remains a release follow-up in [#19](https://github.com/Syht/vault-app/issues/19); minor visual polish is tracked in [#29](https://github.com/Syht/vault-app/issues/29).

### Phase D — Optional discovery

#### Lot 5 — Optional discovery providers

**Delivery steps:** L5.0 provider study and conditional selection ([provider study](external-metadata-providers.md)); L5.1 common architecture and provenance; L5.2 personal covers and image import policy; L5.3 Book/Series providers; L5.4 Manga/Movie; L5.5 Anime/Comics; L5.6 Angular search and import; L5.7 resilience, quotas and duplicates; L5.8 integrated and manual acceptance; L5.9 documentation and integration. Provider implementation remains gated by legal and practical validation; no provider approval is implied by the study.

**Current status:** `IN_PROGRESS` at L5.8. Angular discovery and import passed manual visual acceptance, and L5.7 resilience and duplicate handling were accepted. Integrated acceptance is underway; L5.9 and integration remain pending.

**Objective:** Add external discovery as an optional convenience without coupling it to local catalog use.

**Scope and expected results**

- Select providers and supported media categories only after the open provider decision is resolved.
- Search external results separately from the local catalog and make result source and current-account library membership clear.
- Use selected external metadata to prefill a user-controlled work addition flow; do not persist a search result automatically.
- On confirmation, reuse a matching local catalog entry when found or create and add a new work according to the agreed duplicate-handling behavior.
- Handle provider errors, rate limits, and unavailability without blocking local search, manual creation, or library operations.

**Existing areas:** No provider integration is established as a target dependency. Existing local media CRUD can be replaced behind the Lot 3 operations; provider selection is an open product/design decision.

**Dependencies:** Lots 3 and 4 for local add operations and UI integration. Provider research and option assessment can proceed in parallel with earlier lots, but provider-specific implementation should wait for an approved provider and media scope.

**Validation criteria**

- Search results from providers are transient until the user confirms an addition.
- Provider outage or absent Internet does not break local catalog and library journeys.
- A confirmed external result reuses an existing matching local work when applicable.
- Provider errors are distinguishable from local catalog or persistence errors.

**Tests and review:** Provider adapter unit tests using controlled responses; integration tests for success, empty results, rate limiting, and outage; end-to-end confirmation and local fallback scenarios. Tester verifies provider failure isolation; Reviewer assesses integration boundaries and data handling.

**Dependencies and risks:** Provider terms, coverage, quotas, and metadata quality vary and remain undecided. Do not make a provider a required startup or core data dependency.

### Phase E — Integrated delivery and schema assurance

#### Lot 6 — Integrated delivery and migrations

**Objective:** Prove that the complete local application can be initialized, evolved, restarted, and used reliably from a clean installation.

**Scope and expected results**

- Consolidate Liquibase schema migrations delivered progressively with Lots 1–5.
- Verify complete schema creation from a blank PostgreSQL database and reproducible application of successive schema changes.
- Verify start, stop, and restart behavior for Vault and its local PostgreSQL service, plus persistence of newly created accounts, catalog works, libraries, statuses, progress, and ratings.
- Run integrated local and offline acceptance scenarios, including provider-independent core workflows.
- Reassess deferred D resilience, recovery, isolation, and backup/restore work and advanced E distribution and packaging needs against the actual release requirements. Validate an in-flight HTTP request during graceful shutdown by this lot.
- Reassess per-account JWT revocation after password recovery; issued tokens currently remain valid until expiration.
- Resolve integration defects and record any remaining limitations against the roadmap.

This lot covers **schema** evolution only. No business-data migration, conversion, or preservation work is planned. Example CSV data remains disposable. The former media changelogs were rewritten in Lot 2: databases initialized with that former media schema are not an upgrade target and may fail Liquibase checksum validation. Existing data and volumes must not be deleted or Liquibase checks bypassed to work around this limitation.

**Existing areas:** `src/main/resources/config/liquibase/`, PostgreSQL configuration and Compose files, application packaging/startup configuration, CI test scripts, and the tests added with preceding lots.

**Dependencies:** Schema changes arrive with the relevant earlier lots. Integrated assurance depends on Lots 1–4; Lot 5 is included where provider integration is implemented, but optional discovery is not a prerequisite for proving local core behavior.

**Validation criteria**

- A blank PostgreSQL database reaches the latest schema through the committed Liquibase changelogs with repeatable results.
- Successive schema versions can be applied in order without manual data repair. This is schema evolution, not a requirement to migrate historical business data.
- Application and PostgreSQL stop/restart cycles preserve newly written application data.
- The integrated account, shared catalog, personal library, deletion, tracking, and rating journeys pass their acceptance checks.
- Existing-account sign-in works without Internet; local workflows remain available when external providers are unavailable.

**Tests and review:** Clean-database migration tests; schema upgrade/reproducibility checks; application/PostgreSQL lifecycle and persistence integration tests; complete end-to-end regression suite; Tester performs final acceptance and Reviewer checks the release candidate. Tests are added and run incrementally in earlier lots, not deferred to this phase.

**Dependencies and risks:** This is an integration gate, not a late migration project. Delayed schema changes or lifecycle decisions can create cross-lot rework, so each lot must keep its migrations and focused tests current. Packaging specifics may need additional design within the validated requirement that Vault manages its local PostgreSQL lifecycle.

**Initial status:** `NOT_STARTED`

## 5. Dependencies and recommended execution order

The main critical path is local persistence and account identity, then the catalog/library model, backend operations, and integrated user workflows. Optional provider exploration can happen earlier, but provider implementation follows stable local workflows.

```mermaid
flowchart TD
    L1[Lot 1: Local lifecycle and accounts] --> L2[Lot 2: Catalog and tracking model]
    L2 --> L3[Lot 3: Backend operations]
    L2 --> L4[Lot 4: Angular local workflows]
    L3 --> L4
    L3 --> L5[Lot 5: Optional providers]
    L4 --> L5
    L2 --> L6[Lot 6: Integrated delivery and migrations]
    L3 --> L6
    L4 --> L6
    L5 -. include provider assurance if delivered .-> L6
```

### Work that can overlap

- The Architect can refine Lot 2 boundaries and review Lot 1 outcomes while no implementation begins without the user's approval of the relevant proposal.
- External-provider research for Lot 5 can run in parallel with Lots 1–4. It must report options and tradeoffs rather than silently selecting a provider.
- Once Lot 2's domain rules and API contract are agreed, frontend design and component work can overlap backend implementation, provided work is split to avoid simultaneous edits to the same API/schema files.
- Tester can prepare scenarios and test data expectations while implementation proceeds. Independent Reviewer review follows coherent implementation increments rather than waiting until all six lots are complete.
- Liquibase changes and focused tests are part of the lots that change the schema. Lot 6 performs the complete clean-install and upgrade-path check.

### Gates before moving forward

1. **Lot 1 → Lot 2:** local PostgreSQL lifecycle and account identity are sufficiently stable for personal-data ownership.
2. **Lot 2 → Lots 3 and 4:** the catalog/library separation, fixed progress rules, rating semantics, and integrity constraints are agreed and captured in tests.
3. **Lot 3 → Lot 4 integration:** local operations and their validation/error contract are stable enough for UI integration.
4. **Lots 3 and 4 → Lot 5 implementation:** local addition workflows work independently; a provider and supported media scope have been selected.
5. **Lots 1–4 → Lot 6 completion:** local vertical workflows are integrated. Provider integration is validated if delivered but does not gate core local operation.

## 6. Progressive test and validation strategy

Validation is continuous. Each lot adds tests with the behavior it introduces; Lot 6 checks the assembled system rather than serving as the first test phase.

| Level                         | Introduced / emphasized                           | Validation focus                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests                    | Lots 1–5                                          | Domain rules, unrestricted status changes, fixed progress units, rating bounds/increments and mean, validation, account and provider behavior.                                                                        |
| Database integration tests    | Starting in Lots 1–2                              | PostgreSQL lifecycle, Liquibase initialization, persistence, shared catalog versus account-owned tracking, referential integrity, and delete constraints.                                                             |
| API/contract tests            | Lot 3 onward                                      | Authenticated account context, local operations, validation failures, consistent errors, and compatibility with the Angular client.                                                                                   |
| Angular component tests       | Lot 4                                             | State presentation, forms, input constraints, account-specific library state, and shared mean display.                                                                                                                |
| Functional/end-to-end tests   | Vertical slices in Lot 3–4, then Lot 6 regression | Representative journeys using at least two accounts and a real PostgreSQL-backed application.                                                                                                                         |
| Offline and resilience checks | Lots 1, 4, and 5; consolidated in Lot 6           | Disable Internet while keeping local services available; verify existing-account login and local core workflows. Separately test provider outage and local PostgreSQL failure so the failure modes are not conflated. |

At minimum, cross-account acceptance must verify that two users see the same catalog work, shared metadata and shared mean; that their statuses, fixed-unit progress, and personal ratings remain independent; and that catalog deletion is blocked while any personal reference exists. Removing the last library reference must leave the catalog work intact until an eligible explicit deletion is requested.

The Tester should validate behavior against the Functional Overview and the lot criteria. The Reviewer should independently examine implementation quality and whether boundaries match the Technical Overview. The coordinator presents lot outcomes and material decisions for user approval before subsequent implementation. Do not report tests as passing unless they were run.

## 7. Decisions still open

These questions are not prerequisites for the local data model unless noted. Resolve each before the affected implementation becomes difficult to change.

| Open decision                                                                                                    | Lots affected                                         | Needed by                                                    | If deferred                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Detailed catalog/library search, filters, and sort options beyond filtering by media type and consumption status | Lots 3–4                                              | Before finalizing the search and organization scope in Lot 4 | Search UI or API may need a follow-up increment; keep the first local search scope modest.                                      |
| External providers and the media categories/metadata each will support                                           | Lot 5                                                 | Before provider-specific implementation                      | Provider integration cannot be scoped or accepted; provider research may continue without commitment.                           |
| Representation of unusual work variants, such as editions of the same book                                       | Lots 2–3, potentially Lot 5                           | Before adding matching rules for such variants               | Duplicate matching may remain ambiguous for those cases; do not broaden the initial scope implicitly.                           |
| Whether separate adaptations, remakes, or reboots should be linked for navigation                                | Lots 2–4                                              | Before implementing related-work navigation                  | Separate work entries remain valid; no relationship behavior should be implied.                                                 |
| Android local runtime and storage approach                                                                       | Major long-term objective; architecture remains open  | Before Android architecture or implementation                | Android reuse and local database lifecycle remain uncommitted; do not constrain initial web delivery with an invented solution. |
| Hosting and access topology for a future remote PostgreSQL mode                                                  | Future deployment; may affect Lots 1 and 3 boundaries | Before enabling multi-device/multi-installation access       | A remote database alone is not a complete or secure multi-device mode; no such access is part of the initial release.           |

The following are explicitly **not open**: publication status values; personal consumption statuses and unrestricted transitions; fixed progress units; rating range, increments, arithmetic mean, and two-decimal display; catalog deletion conditions; no business-data migration; local PostgreSQL for the initial web mode; email-confirmed account creation; and offline sign-in to an existing account.

## 8. Roadmap tracking and maintenance

Each lot has exactly one current status:

- `NOT_STARTED`
- `IN_PROGRESS`
- `BLOCKED`
- `COMPLETED`

Update the status when the lot's actual progress changes. Use `BLOCKED` only with a concise explanation of the blocking dependency or decision. A lot is `COMPLETED` when its acceptance criteria are met, required tests and reviews have been reported, and remaining work has been recorded separately rather than hidden in the lot.

Maintain this document as the project-level view:

- Record newly validated decisions in Section 2 and remove resolved items from Section 7.
- Reflect approved scope changes in the affected lot, dependency, criteria, and tests.
- Keep detailed implementation tasks in GitHub issues; link or reference issues here when they are created, without copying their full task descriptions.
- Keep the issue scope and status consistent with this roadmap.
- Propose material roadmap changes to the user for approval before applying them.
- Refresh the update date when this document changes.

The roadmap does not authorize implementation. The user approves the next work before the Developer begins. For each approved lot, the Architect provides needed design input, the Developer implements the agreed scope, the Tester validates it, and the Reviewer performs independent review. Avoid parallel implementation where work touches the same schema, API contract, or frontend feature area.
