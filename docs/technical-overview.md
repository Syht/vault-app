# Vault Technical Overview

> **Status:** This document records validated architectural directions, distinguishes decisions that remain open, and describes the current baseline. It is not a detailed implementation plan.

## 1. Purpose and relationship to the functional overview

This document describes how Vault's functional responsibilities may be organized. The [Functional Overview](functional-overview.md) remains the authority for product behavior. This document does not define a detailed data schema, class structure, API endpoint list, provider choice, or implementation plan.

The target architecture must support a local, standalone application with multiple accounts in one installation, a catalog shared by those accounts, and a separate personal library for each account. Separate installations own separate data. Automatic synchronization between installations is outside the current scope.

## 2. Architectural principles

- Keep core catalog and library operations available without an Internet connection.
- Keep shared work descriptions separate from account-specific consumption tracking.
- Make external discovery optional. A provider outage must not prevent use of local data or manual work creation.
- Assign the local Spring Boot and PostgreSQL lifecycle to the Vault launcher in the initial web mode.
- Preserve data across application and database process restarts.
- Preserve a future option to host PostgreSQL remotely for shared multi-user or multi-device access; deployment and security details remain to be designed.

## 3. Conceptual responsibilities

| Responsibility     | Scope                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Account and access | Authenticate a local account and identify the current account for personal operations.               |
| Shared catalog     | Store descriptive metadata, one current publication status, and the overall rating for each work.    |
| Personal library   | Track which catalog works an account follows, with its own consumption status, progress, and rating. |
| Discovery          | Search the local catalog at all times and optionally search external providers when online.          |
| Local persistence  | Retain account, catalog, and library information between restarts.                                   |
| External providers | Return temporary discovery results or metadata when available; they do not own Vault's core data.    |

The catalog is shared only within an installation. Each account's library and tracking values remain independent. Initially, all users have the same rights, including catalog maintenance and deletion when the validated conditions are met. Differentiated roles or permissions may be introduced later.

An adaptation, remake, or reboot is a separate work and can have separate tracking. Seasons, episodes, volumes, and chapters are progress units within a work. A relationship between separate works could help users navigate related adaptations, but whether Vault needs to represent those relationships is still open.

## 4. Main interaction flow

The initial web mode is expected to follow this conceptual flow:

```mermaid
flowchart LR
    Web[Angular web client] <--> App[Vault application services]
    App <--> DB[(Local PostgreSQL)]
    App -. online discovery only .-> External[Optional external providers]
```

For a search, Vault checks the local catalog whether or not a connection is available. If online, it may also present results from external providers. The interface distinguishes an entry already in the current account's library from one that exists only in the shared catalog.

Adding a local work reuses its catalog entry. An external result is not persisted automatically: the user confirms the addition, after which Vault reuses a matching local entry or creates one and adds it to the user's library. Manual creation remains available offline. Removing a work from a personal library removes that account's tracking and never deletes the shared catalog entry. Removing the last personal-library reference must never delete a catalog work automatically. Any user may explicitly delete a catalog work, but only when no personal library references it.

## 5. Backend responsibilities

**Current baseline:** The catalog and personal-library backend is implemented. Authenticated users can browse, search, create, replace and explicitly delete shared works. Personal-library operations and transactional create-and-add were integrated into `main` in [#13](https://github.com/Syht/vault-app/issues/13); unified catalog endpoints were integrated in [#26](https://github.com/Syht/vault-app/issues/26) through PR #30. The media APIs and DTOs are generated from OpenAPI specifications.

### Local catalog REST contract

The authenticated collection is `/api/catalog`, with details at `/{mediaId}`. IDs are `int64`. The collection accepts combined `title`, `mediaType`, `releaseState` and `genre` filters, `page` and `size` (default 0 and 10; maximum size 100), with pagination across media types. Title search uses the shared normalization rules and literal matching; results are ordered by normalized title and ID. `X-Total-Count` and `Link` provide pagination metadata. Lists and details expose the shared `overallRating` when available and `inLibrary` for the authenticated account, without exposing personal ratings. Related data is loaded in batches. The polymorphic `MediaDTO` preserves six subtype schemas. A TypeScript Angular client generated with OpenAPI Generator 7.9.0, `taggedUnions=true`, `ngVersion=18.2.5`, and `set=Array` was checked with strict TypeScript for all six variants; no generated Angular client is yet included in the application. Generate clients from the checked-in YAML: the Spring-generated runtime OpenAPI documentation may omit the allowed values of the `mediaType` query filter because the generated parameter is a string.

`POST` creates a catalog work without a client-supplied ID. `PUT /{id}` replaces editable fields completely: absent optional values are cleared, as are genres when absent or empty. The body ID must be absent or match the path. Bodies use the lowercase `mediaType` discriminator; the `mediaType` query filter uses uppercase enum values. The existing type cannot be changed; creation date, calculated values and personal library entries are not client-editable. `DELETE /{id}` removes only an unreferenced work and retains shared genres. Invalid input returns `400`; a missing work returns `404` and an attempted type change returns `400`; duplicate identity and referenced deletion return `409` with `error.catalog.duplicate` and `error.catalog.referenced`, respectively. PostgreSQL enforces the final integrity checks under concurrency. See the [OpenAPI contract](../src/main/resources/openapi/media-api-contract.yaml) for request and response details.

### Personal-library REST contract

The authenticated `/api/library/entries` collection accepts `GET` with combinable `title`, `mediaType`, `progressState`, `page` and `size` parameters. Results use normalized literal title matching, stable title-and-ID ordering, and the catalog pagination conventions. Each entry contains shared catalog data and the current account's personal tracking. `GET /{mediaId}` reads one entry; `PUT /{mediaId}` adds an existing catalog work idempotently; `DELETE /{mediaId}` removes only the personal entry and returns `204` even if it is absent. New entries start at `TO_CONSUME`; repeated addition preserves all existing tracking.

`POST /api/library/entries` accepts a typed catalog creation body, reuses the exact normalized-title, media-type and release-date identity when present, and otherwise creates the work. Matching metadata is never overwritten. The response is `201` for a new library entry or `200` for an existing one; `X-Catalog-Work-Created` separately reports whether the catalog work was created. A `201` includes `Location`. The development CORS configuration exposes the creation header. Integrated same-origin browser flows have been checked; cross-origin browser exposure remains to be verified in [#19](https://github.com/Syht/vault-app/issues/19).

`PUT /{mediaId}/progress-state` changes status, `PUT` or `DELETE /{mediaId}/progress` sets or clears progress, and `PUT` or `DELETE /{mediaId}/rating` sets or clears the personal rating. Successful updates return the entry; clearing an already unset value is idempotent and returns `204`. An inaccessible entry returns `404`. The [OpenAPI contract](../src/main/resources/openapi/media-api-contract.yaml) specifies bodies and error responses.

The authenticated identity determines ownership; no other account's tracking is returned. Catalog creation or reuse and entry insertion commit together. PostgreSQL uniqueness and foreign-key constraints provide final integrity; a recognized concurrent catalog identity conflict is retried once in a fresh transaction. Additions coordinate with catalog deletion through the catalog row lock. Tracking changes lock the current account's entry to prevent lost updates of separate fields. Shared averages are calculated from current non-null ratings and rounded to two decimals using HALF_UP. Batched loading keeps paginated reads from issuing one query per entry.

**Target direction:** the local application services should enforce the distinction between catalog operations and personal library operations. Each request involving personal tracking must be associated with the authenticated account. Shared metadata, publication status, and the overall rating are common to all accounts; consumption status, progress, and each user's personal rating are private to that account. The overall rating is the arithmetic mean of the personal ratings for the work. The backend remains responsible for consistent validation and error reporting across clients.

The catalog and library API contracts support the integrated Lot 4 local user-facing workflows.

### Java implementation baseline

The completed R1–R8 refactor uses targeted Lombok annotations for routine accessors, class loggers, and simple Spring constructor injection. Constructors and methods that enforce framework or domain contracts remain explicit. MapStruct generates Spring mappers for structural conversions. Java methods still handle collection contracts, genre resolution, and business logic. The media mapper leaves the Hibernate-managed creation timestamp outside the API mapping. User projections preserve their existing shape, and DTO-to-entity mapping excludes passwords and activation and reset fields. [AGENTS.md](../AGENTS.md) defines the development conventions.

Application logs use selected diagnostic fields. Automatic method tracing records method names and exception types without arguments, return values, exception messages, causes, or stack traces. Sensitive DTO and entity string representations expose only explicitly selected fields. PostgreSQL and Liquibase log at INFO by default. Third-party diagnostics and HTTP problem details remain separate confidentiality surfaces for review.

### Persisted media and genre identity

- All `Media` subtypes share identity by the non-null ID of the root `media` row. A root proxy and a concrete subtype for that row therefore compare equal. `Genre` has its own ID-based identity. Distinct transient instances with null IDs compare unequal.
- Each identity family uses a stable class-based hash code, independent of concrete type, proxy class, identifier assignment, and mutable fields. This keeps members reachable in hash collections across persistence and proxy comparisons.
- The identity methods use `HibernateProxy` and `getInternalIdentifier()` for proxies so comparisons can use the identifier without initializing the proxy. The `final` identity methods are a deliberate departure from Jakarta Persistence portability requirements. On Hibernate upgrades, verify symmetry and hash stability for transient, managed, and detached instances, including root and subtype proxies, and verify that equality and hashing issue no SQL. Retest genre collections through persist and merge.

## 6. Web client and future Android platform

The approved [Vault UI reference](design/vault-ui-reference.png) is the primary visual reference for Lot 4: preserve its composition, sidebar, proportions, hierarchy, palette, surfaces and information density, with adaptations for responsive layouts, accessibility and the light theme. For the personal library and tracking, the approved [library reference](design/vault-library-reference.png) and [tracking reference](design/vault-tracking-reference.png) define the visual hierarchy, layout and controls, with responsive and accessible adaptations. Their works and personal values are illustrative only.

**Current baseline:** the integrated client contains the Vault catalog, work management, personal library, tracking and dashboard alongside account and administration screens.

**Target direction:** the initial web client presents the catalog, account library, discovery results, and account-specific tracking. It must remain usable with the local application and database when the Internet is unavailable. The exact delivery and packaging details remain design decisions.

A standalone Android application is a major long-term objective, while the Windows and Linux web application remains the current delivery target. Android local storage and application services remain open decisions. Keep functional rules clear enough to evaluate reuse later without imposing a multiplatform architecture or assuming the same backend runtime will run on Android.

## 7. Local PostgreSQL lifecycle and future remote operation

### Implemented local runtime

- [The dedicated local Compose file](../src/main/docker/vault-local.yml) runs Spring Boot and PostgreSQL in one Compose project. The existing development Compose files and Spring profiles serve development separately. The [Spring `local` profile](../src/main/resources/config/application-local.yml) disables Spring Boot's Docker Compose integration.
- PostgreSQL has no published host port and is reached by Spring Boot over the project network. Each project scopes its network and named PostgreSQL volume to its project name. A normal stop or `docker compose down` without `--volumes` preserves the volume. Compose publishes the web application on `127.0.0.1` using a dynamically assigned host port mapped to container port `8080`.
- Compose waits for PostgreSQL to be healthy before starting Spring Boot. Liquibase runs synchronously during Spring startup. The readiness contract is HTTP 200 with status `UP` from `/management/health/readiness`, which includes application readiness and database health. A Liquibase failure prevents application readiness.
- Spring enables graceful shutdown with an eight-second timeout per shutdown phase. Graceful shutdown and recreation with the same volume have been validated. Completion of an in-flight HTTP request during shutdown remains to be validated no later than step E.
- Both images must be available locally at launch. Compose uses `pull_policy: never`. The current images are `postgres:16.4` and `vaultapp:latest`. The mutable application tag is temporary during development.

### Implemented launcher

Steps C1–C4 are complete. The [standalone launcher](../launcher/) uses Java 21 without external runtime dependencies. Initialize an installation explicitly once, then reuse it:

```text
java -jar <launcher-jar> run --init --installation-dir <path> --compose-file <absolute-path>
java -jar <launcher-jar> run --installation-dir <path>
```

The installation stores a stable identity, Compose file path, database credentials and a generated JWT key in private persistent configuration. A per-installation lock is held for the session and through controlled shutdown. Initialization does not silently replace an existing installation or its secrets.

The launcher resolves the endpoint actually selected by the Docker CLI, accepts only supported local Unix sockets or Windows named pipes, and pins it for subsequent commands without changing the user's Docker context. It checks Docker Engine 28.0 or later, required Compose features and local images. Conflicting inherited Docker and Compose settings are filtered, implicit `.env` loading is disabled, and required secrets are supplied only in process environments.

Before starting, the launcher validates the Compose configuration and images and refuses a project with existing containers. It starts with `up --no-build --pull never --wait --wait-timeout 300`; controlled shutdown uses `down --timeout 20` without deleting volumes or images. It confirms one application container and one matching loopback publication, then checks HTTP readiness on `127.0.0.1`. After readiness it displays the URL and attempts to open a browser; Enter, EOF or Ctrl+C requests shutdown, while closing the browser does not.

Windows Docker Desktop validation covered initialization, readiness, an activated account, protected API access, data and JWT persistence across restart, locking and interactive shutdown. The 330-second external startup cap is global even when Compose applies several 300-second wait windows; a slow but valid start may therefore become uncertain. The shutdown hook waits at most 70 seconds. The lock does not prevent independent manual Docker commands targeting the same project. An interrupted or timed-out Docker operation can leave its state uncertain; the launcher avoids blind concurrent cleanup. Forced JVM termination, system failure and recovery of residual projects remain step D. Image versioning and offline delivery remain open before distribution.

The current launcher is sufficient for functional development. All of D and advanced E work are deferred for reassessment during web application finalization in Lot 6; they do not gate functional lots. The following approved D1 decisions are retained for that reassessment, not implemented: explicit `recover`, no automatic adoption or restart, and refusal when ownership, engine or operation state is ambiguous; no automatic volume deletion or silent secret regeneration; persistent association with a stable Docker engine identity and a guard against silently recreating a lost provisioned PostgreSQL volume; controlled association for installations predating D, with engine migration deferred to backup and restore; an additional installation-UUID lock, Vault UUID labels alongside Compose labels, and minimal atomic local state without secrets. Labels indicate consistency, not protection against a privileged Docker user; local state is evidence to inspect, not proof of engine state. Moves and controlled backup/restore remain possible. The proof that an interrupted operation has ended, legacy association details, and Windows/Linux/WSL lock coordination remain open decisions.

The user wants to preserve the possibility of a future PostgreSQL instance hosted on a server for multi-user or multi-device access. That is a future operating mode, not the current data-sharing behavior. Moving or exposing PostgreSQL alone would not provide safe multi-device access. Such a mode would require revisiting where the application services run, how clients reach them, authentication and authorization, and the security boundaries around the data. No topology or synchronization behavior is selected here.

### Catalog cover transport

Catalog and library read models expose `hasCover` rather than image bytes. Authenticated `GET /api/catalog/{mediaId}/cover` serves the stored image with a private revalidation cache and ETag. Angular loads visible covers through its authenticated HTTP client and releases cached Blob URLs when no longer used. A conditional response still reads the stored bytes to calculate the ETag.

Create requests retain the existing optional Base64 `coverImage`. Catalog PUT requests explicitly choose `KEEP`, `REPLACE`, or `REMOVE` in `coverAction`; only `REPLACE` supplies `coverImage`. New images pass through the shared JPEG optimization processor. Existing images are not recompressed during metadata changes. Historical images may not meet the current output limits; assess their format, dimensions, and size before deciding on individual replacements. No bulk conversion is performed.

### External provider foundation (L5.1)

Authenticated `GET /api/external-media/search` and `GET /api/external-media/preview` return transient candidates and an editable proposal; `POST /api/external-media/import` confirms a reference, preview revision and user-edited media. The provider is re-read outside the database transaction. If its proposal or rights change, the API returns 409 and the client must preserve the user's edits for review against a new preview. The confirmed user values are not replaced with the reloaded proposal.

The selected provider is registered by media type and enabled explicitly through `application.external-media.providers.<id>`. Open Library (Book), TVmaze (Series) and Wikidata (Manga, Movie, Anime and Comics) adapters are implemented on the feature branch; they are disabled by default. See the [provider study](external-metadata-providers.md) for opt-in configuration, rate limits and data rights. Connection timeout defaults to 2 seconds and socket read inactivity timeout to 5 seconds; these do not impose a total response duration. Provider failures have distinct safe error categories. The initial importable license list is CC0-1.0, CC-BY-4.0 and CC-BY-SA-4.0; ODbL remains conditional on provider-specific clarification. Unsupported or uncertain provider descriptions are not offered for import.

`ExternalMediaReference` records provider, namespace, external identifier and granularity with a PostgreSQL uniqueness constraint, source URL and verification time. An empty imported-field map denotes a match only; populated entries record the source and rights of fields actually retained. A changed description is treated as derived unless the user declares it independent. External identity and existing catalog identity are checked before the shared media, reference and library addition are committed together; reuse does not overwrite existing metadata or personal tracking. No image is imported by L5.1.

### Provider resilience and reference conflicts (L5.7)

Provider requests retain per-provider local quotas and connection/read-inactivity timeouts. They do not have a total operation deadline: a continuously active response or several sequential requests may exceed the read timeout in total. A 503 carrying `Retry-After` pauses subsequent requests as an unavailable service; a 429 remains rate-limited. No automatic retry is introduced. Safe diagnostics record provider, operation, category, bounded phase and available HTTP status, without query text, contact details, raw response, credentials or binary data. The cause of the two L5.4 transient Wikidata `INVALID_RESPONSE` incidents is unknown.

When a known external reference identifies one catalog work but the exact confirmed business identity identifies another, import rejects the conflict instead of silently associating the wrong work. An edition reference already linked elsewhere likewise produces a conflict and rolls back. The normal reimport of a work after a title change remains possible when no other identity conflicts. A new, not-yet-linked external ID with an identical business identity may still denote an alias or a distinct work; the current model cannot infer that distinction. Strictly homonymous undated works remain a separate product decision in [#34](https://github.com/Syht/vault-app/issues/34).

### External discovery and import in Angular (L5.6)

The feature branch adds an Add a work flow with independent local catalog search, explicitly initiated online search, and manual creation. Provider availability is read from the authenticated backend: disabled, locally misconfigured and locally ready are distinct. Ready confirms only local configuration; an actual search can still report remote unavailability, rate limiting, communication failure or invalid data.

A selected external work and optional Open Library edition are previewed in the existing editable form. An optional personal cover is processed before and saved in the same transaction as a new library entry; reusing an existing entry does not replace its cover or shared metadata. On a changed-preview conflict, the user requests a fresh preview and confirms again; edits and the selected cover are preserved, while previously sourced description text with revoked rights is removed. A user can explicitly clear the source description and write an independent replacement.

Authenticated catalog provenance reads expose persisted imported-field rights; match-only references are omitted and changes to imported values are marked. The Data sources section displays source and license links and identifies modified fields without exposing sensitive provider configuration. Providers remain disabled by default; installation-facing configuration is deferred to Lot 6.

### External references and personal covers (Lot 5)

L5.1 associates multiple provider references with one work and distinguishes matching-only references from imported field provenance. Provider image license and attribution storage are deferred to the first adapter authorized to import artwork. Search is explicit; imported data is editable, never automatically refreshed, available offline, and cannot silently overwrite existing shared metadata. External ratings are excluded. [Provider evaluation](external-metadata-providers.md) records conditional choices and unresolved rights.

L5.2 adds an optional owner-only personal cover associated with a library entry, alongside the existing shared cover, with priority personal, shared, placeholder. Deleting the entry removes only its personal image. Image rights must be verified before any automatic download; manual shared images require suitable rights. Use the existing image processor and authenticated binary transport, with account-isolated cache and authorization including conditional responses. Read DTOs must not include bytes or require unnecessary binary column loads. Personal covers are implemented on the feature branch; automatic provider artwork import remains future work.

### Standalone and future connected operation

Windows and Linux currently use local PostgreSQL; standalone Android is a future target with its runtime and local storage to be designed separately. A possible connected offline-first architecture must persist the personal library and its required metadata and images on each device, permit local tracking changes when disconnected or the remote server is unavailable, and require connectivity only for the remote catalog, providers and synchronization. Synchronization, conflict resolution, offline identity and remote storage are deferred to [#32](https://github.com/Syht/vault-app/issues/32), distinct from remote PostgreSQL hosting in #22. No distributed storage or synchronization is introduced in Lot 5.

Personal covers in the standalone installation have no count quota. A configurable quota for a future hosted service may be considered separately; existing image size and optimization limits remain applicable.

## 8. Offline use, accounts, and external services

Creating an account requires email confirmation and a working email transport; a remote mail service may require Internet access. Existing activated accounts can sign in offline using local PostgreSQL. Password recovery requires email.

Registration creates an inactive account without a usable password. Activation verifies an email code and sets the password atomically; recovery verifies a separate code and replaces the password atomically. Each code has six digits, expires after 15 minutes and is single-use. Each flow allows five incorrect attempts per code and ten per account in a rolling hour; sends are at least 60 seconds apart and limited to five per account per rolling hour. Resending invalidates the previous code without resetting cumulative limits. Separate purpose-derived HMAC keys protect code verifiers; codes, passwords, secrets and verifiers are excluded from diagnostics. Recovery requests use a generic response, including when SMTP is unavailable.

Integrated validation exercised the Angular journeys with Mailpit, resend, expiration, code reuse and purpose separation, authentication and protected access, SMTP failure and recovery, persistence across restart, and offline sign-in. Account activation and password recovery require a functioning email transport; requesting a message does not guarantee delivery.

- **JWT contract.** Compose requires `VAULT_JWT_SECRET` and passes it to the application. The local profile uses it as `jhipster.security.authentication.jwt.base64-secret` for HS512. Spring requires exactly 64 bytes encoded in standard padded Base64 at startup. Tokens expire after 86,400 seconds, or 2,592,000 seconds with Remember Me enabled. The launcher generates and stores a cryptographically random key per installation. Reusing the key preserves the validity of unexpired tokens. Keep key material out of the repository, distributed configuration, and logs.
- **Password recovery limitation.** Resetting a password does not revoke JWTs already issued to that account; they remain valid until expiration. Per-account revocation is deferred for reassessment in Lot 6.
- **SMTP behavior.** With SMTP absent or unreachable, Spring can start and reach readiness. With no SMTP transport configured, registration returns HTTP 503 with `error.registration.mailUnavailable` before writing an account. Password reset requests keep a uniform response and leave stored reset state unchanged. Activation uses a six-digit email code and supports a limited resend when asynchronous delivery fails. An unconfirmed registration reserves its login until activation or administrative deletion; there is no automatic purge.

Local account, catalog, and library operations do not depend on external providers. External discovery is attempted only when connectivity is available. Results from providers remain temporary until the user confirms adding a work. Open Library and TVmaze adapters support books and series on the feature branch; Wikidata supports manga, movies, anime and comics with bounded type-specific qualification. Wikidata provides anime and comics on the feature branch. Provider-specific metadata handling remains subject to rights and design decisions.

Errors should preserve this separation: provider unavailability must not be reported as failure of local catalog access, and a local validation or persistence error should be distinguishable from an external search failure. Exact error messages and validation rules belong to later design.

## 9. Tracking concepts and validation boundaries

The Functional Overview defines four personal consumption statuses: `TO_CONSUME`, `IN_PROGRESS`, `FINISHED`, and `DROPPED`. The current status represents the account's tracking state; repeated consumption sessions do not have a separate history. A finished work may retain its final progress, and a user may resume it.

Progress is specific to the account and follows the validated principal unit for each supported media type:

| Media type          | Progress position  |
| ------------------- | ------------------ |
| Book                | Page               |
| Movie               | None required      |
| Comics              | Volume             |
| Manga               | Chapter            |
| TV series and anime | Season and episode |

Each media type uses its single validated principal progress unit shown above. The initial scope does not include additional units or simultaneous progress positions.

Transitions among `TO_CONSUME`, `IN_PROGRESS`, `FINISHED`, and `DROPPED` are unrestricted. A user may move directly from any one of these statuses to any other without transition-specific rules.

Publication status is a single status for the work as a whole, independent of personal consumption status. The validated list is `UPCOMING`, `ONGOING`, `HIATUS`, `COMPLETE`, and `CANCELED`. `COMPLETE` means the creator has finished telling the story; `CANCELED` includes cancellation before first release. `RELEASED` and `REBOOTED` are not statuses in the validated target.

Personal ratings belong to a user's library entry and use a decimal scale from 1 to 10 in increments of 0.5. When at least one personal rating exists, the shared catalog also exposes the arithmetic mean of all personal ratings for the work. The mean is calculated dynamically from non-null personal ratings and rounded to two decimal places using HALF_UP; it is absent when there are no ratings.

### Catalog identity and portable title comparison

The current validated identity rules can treat two distinct works with the same normalized title and media type, both without a release date, as one work. No fuzzy matching is involved. Reassessing this case is tracked in [#34](https://github.com/Syht/vault-app/issues/34); L5.7 does not change the identity model.

A catalog work is unique by its normalized title, immutable media type, and release date. An unknown date remains null. Two partial unique indexes enforce uniqueness separately for known and unknown dates. Accordingly, a work with an unknown release date and a work with a known release date can coexist, but updating a date must not create an existing triple. The database is the final authority when concurrent writes race.

The display title retains its accents and punctuation. Its comparison key is generated by the application using Unicode NFC normalization, collapsing Unicode `White_Space` sequences (Java regex `\s` with `UNICODE_CHARACTER_CLASS`) to one ASCII space, trimming that space at both ends, lowercase conversion independent of the system locale (`Locale.ROOT`), then NFC normalization again. Empty normalized titles are invalid. The key is not independently editable and must be recalculated whenever the title changes. Database uniqueness applies to the stored key; all application write paths must maintain its correspondence to the title. Direct database writes can bypass that invariant.

Android storage remains an open architectural decision. These rules and their Unicode test examples must be carried over to a future implementation; neither PostgreSQL collation nor SQLite's default ASCII-only case conversion defines the business rule. The partial-index approach is available on PostgreSQL and SQLite, but each platform owns its schema and migration implementation. No shared multiplatform persistence layer is implied.

## 10. Current baseline and reuse assessment

The following assessment records the baseline and direction for the local web application.

| Existing area                                           | Assessment                                         | Reason                                                                                                                                      |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Spring Boot, Angular, Maven, and JHipster baseline      | **Keep as the current web baseline**               | These are the technologies present in the repository. Continued long-term use of every generated component has not been separately decided. |
| PostgreSQL                                              | **Keep**                                           | PostgreSQL is the validated local database choice.                                                                                          |
| Local account authentication                            | **Keep local sign-in and completed account flows** | Activated accounts can sign in without SMTP; registration and recovery use email codes.                                                     |
| Descriptive media fields and supported media categories | **Refactor**                                       | Shared catalog metadata remains separate from personal tracking.                                                                            |
| Media tracking model and CRUD behavior                  | **Implemented**                                    | `LibraryEntry` holds independent tracking, exposed through the personal-library API.                                                        |
| Current Angular home and generated entity screens       | **Implemented and integrated**                     | Vault catalog, library, tracking and dashboard replace the generated media journeys.                                                        |
| Liquibase media schema and sample data                  | **Refactored in Lot 2**                            | The schema represents personal libraries; disposable media samples are loaded in the test context.                                          |

## 11. Migration and test strategy

The media schema is initialized directly from the refactored changelog. Databases initialized with the former media changelogs are incompatible with this rewritten history: Liquibase may reject their recorded checksums, and no upgrade path or conversion of old business data is provided. Do not bypass Liquibase checks or delete existing data or volumes to address this incompatibility. Account, authority, activation, and recovery schema and system data remain in their existing changelogs. The old global rating and progress values and old `RELEASED` value are not converted.

The corrected genre CSV is loaded only in the test context. A persistent test database initialized with its earlier contents may also fail Liquibase checksum validation and requires an explicit migration or recreation of disposable test data.

Testing should be built around observable responsibilities and user journeys:

- Verify that two accounts can track the same work independently while seeing the same shared description.
- Verify adding a local work, reusing an existing catalog entry, manual offline creation, and that removing a library reference never automatically deletes the catalog work. Verify explicit deletion by any user only when no personal library references the work.
- Verify progress behavior using the single principal unit for each media type and status changes, including finishing and resuming without session history.
- Verify that personal ratings are independent and that the shared overall rating is the arithmetic mean, visible to all accounts.
- Verify that core local operations remain usable with external providers unavailable and that existing-account authentication works offline.
- Verify database migrations and persistence across application/database restarts.
- Verify client behavior against backend validation and error responses.

These are test principles, not test results. No tests or migrations were run for this document.

## 12. Open decisions and references

The Functional Overview remains the source of functional scope. The following items are still open and should be resolved there or during later design; this document does not decide them:

- Detailed search, filtering, and sorting behavior beyond the minimum filters by media type and consumption status.
- Representation of uncommon work variants, including individual editions of a book.
- External providers and the media categories and metadata each supports.
- Whether related adaptations, remakes, or reboots should be linked for navigation, beyond treating them as separate works.
- Android's local runtime and storage integration.
- The application hosting and access model required to realize the validated future option of remotely hosted PostgreSQL for multi-user or multi-device access.

No framework change, detailed schema, endpoint design, provider, Android runtime, remote topology, or cross-installation synchronization is approved by this overview.
