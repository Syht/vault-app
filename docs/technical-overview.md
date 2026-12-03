# Vault Technical Overview

> **Status:** This document records validated architectural directions, distinguishes decisions that remain open, and describes the current baseline. It is not a detailed implementation plan.

## 1. Purpose and relationship to the functional overview

This document describes how Vault's functional responsibilities may be organized. The [Functional Overview](functional-overview.md) remains the authority for product behavior. This document does not define a detailed data schema, class structure, API endpoint list, provider choice, or implementation plan.

The target architecture must support a local, standalone application with multiple accounts in one installation, a catalog shared by those accounts, and a separate personal library for each account. Separate installations own separate data. Automatic synchronization between installations is outside the current scope.

## 2. Architectural principles

- Keep core catalog and library operations available without an Internet connection.
- Keep shared work descriptions separate from account-specific consumption tracking.
- Make external discovery optional. A provider outage must not prevent use of local data or manual work creation.
- Keep the application responsible for the lifecycle of its local PostgreSQL service in the initial web mode.
- Preserve data across application and database process restarts.
- Preserve a future option to host PostgreSQL remotely for shared multi-user or multi-device access; deployment and security details remain to be designed.

## 3. Conceptual responsibilities

| Responsibility     | Scope                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Account and access | Authenticate a local account and identify the current account for personal operations.               |
| Shared catalog     | Store descriptive metadata and one current publication status for each work in an installation.      |
| Personal library   | Track which catalog works an account follows, with its own consumption status, progress, and rating. |
| Discovery          | Search the local catalog at all times and optionally search external providers when online.          |
| Local persistence  | Retain account, catalog, and library information between restarts.                                   |
| External providers | Return temporary discovery results or metadata when available; they do not own Vault's core data.    |

The catalog is shared only within an installation. Each account's library and tracking values remain independent. Initially, all users have the same rights; differentiated roles or permissions are outside the initial scope.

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

Adding a local work reuses its catalog entry. An external result is not persisted automatically: the user confirms the addition, after which Vault reuses a matching local entry or creates one and adds it to the user's library. Manual creation remains available offline. Removing a work from a personal library removes that account's tracking and never deletes the shared catalog entry. Removing the last personal-library reference must never delete a catalog work automatically. Whether explicit catalog deletion is offered, who may perform it, and under what conditions remains to be defined.

## 5. Backend responsibilities

**Current baseline:** Spring Boot services expose the current media CRUD operations, with persistence through JPA repositories and database migrations through Liquibase. The media APIs and DTOs are generated from OpenAPI specifications.

**Target direction:** the local application services should enforce the distinction between catalog operations and personal library operations. Each request involving personal tracking must be associated with the authenticated account. Shared metadata and publication status are common to all accounts; consumption status, progress, and rating are private to each account. The backend remains responsible for consistent validation and error reporting across clients.

The current CRUD surface is a prototype baseline, not a finalized API contract. The target behavior should be described in terms of user operations rather than preserving the current endpoint or service layout.

## 6. Web client and future Android platform

**Current baseline:** the repository contains an Angular client with JHipster account, administration, and shared UI scaffolding. It does not yet contain the Vault catalog or personal-library experience.

**Target direction:** the initial web client presents the catalog, account library, discovery results, and account-specific tracking. It must remain usable with the local application and database when the Internet is unavailable. The exact delivery and packaging details remain design decisions.

Android is a future platform constraint, not a confirmed implementation target for the initial release. Its integration with local storage and application services remains open. The architecture should keep functional rules and client-facing behavior clear enough to evaluate reuse later, but this overview does not assume that the same backend runtime can be reused on Android.

## 7. Local PostgreSQL lifecycle and future remote operation

**Validated for the initial web mode:** PostgreSQL is the selected database and runs as a process separate from the application process, on the local installation. Vault is responsible for starting and stopping that local database service. Stored data must persist across restarts of Vault and PostgreSQL.

**Current baseline:** development configuration connects to PostgreSQL on localhost, and Docker Compose can start PostgreSQL. This is not yet evidence that the final application manages a packaged local lifecycle or provides the complete standalone user experience. PostgreSQL is the accepted choice; H2 is not a proposed substitute.

The user wants to preserve the possibility of a future PostgreSQL instance hosted on a server for multi-user or multi-device access. That is a future operating mode, not the current data-sharing behavior. Moving or exposing PostgreSQL alone would not provide safe multi-device access. Such a mode would require revisiting where the application services run, how clients reach them, authentication and authorization, and the security boundaries around the data. No topology or synchronization behavior is selected here.

## 8. Offline use, accounts, and external services

Creating an account requires email confirmation and therefore an Internet connection. Signing in to an existing account must work offline. The local authentication path must not depend on remote email validation when a user signs in to an existing account.

Local account, catalog, and library operations do not depend on external providers. External discovery is attempted only when connectivity is available. Results from providers remain temporary until the user confirms adding a work. Provider selection, supported media, and handling of provider-specific metadata remain open decisions.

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

These are principal units, not exclusive limits. In particular, manga and comics must not be arbitrarily restricted to a single type of progress position. Any additional units or combinations remain to be specified without changing the validated principal units above.

For example, relevant manga positions may include volume, chapter, or page; relevant comics positions may include volume, issue, or page. These are possible units, not a requirement to support every unit or to track several positions simultaneously. The conceptual design must not make such future choices impossible.

Transitions among `TO_CONSUME`, `IN_PROGRESS`, `FINISHED`, and `DROPPED` are unrestricted. A user may move directly from any one of these statuses to any other without transition-specific rules.

Publication status is intended to be a single status for the work as a whole, independent of personal consumption status. The current proposed list is `UPCOMING`, `ONGOING`, `HIATUS`, `COMPLETE`, and `CANCELED`. `COMPLETE` means the creator has finished telling the story; `CANCELED` includes cancellation before first release. The final status set has not been explicitly confirmed: earlier discussions also mentioned `RELEASED` and `REBOOTED`, and whether those statuses should be retained, replaced, or removed remains for the user to decide.

Ratings belong to a personal library entry, not the shared catalog. The validated rating range is decimal 1 to 10. The allowed increments and user interaction remain open and should be defined before final validation rules are set.

## 10. Current baseline and reuse assessment

The following assessment is based on a read-only repository audit. It describes likely reuse at a conceptual level and does not approve any implementation changes.

| Existing area                                           | Assessment                                | Reason                                                                                                                                            |
| ------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spring Boot, Angular, Maven, and JHipster baseline      | **Keep as the current web baseline**      | These are the technologies present in the repository. Continued long-term use of every generated component has not been separately decided.       |
| PostgreSQL                                              | **Keep**                                  | PostgreSQL is the validated local database choice.                                                                                                |
| Local account authentication                            | **Refactor**                              | It provides a starting point for offline sign-in, while registration and recovery currently rely on email flows.                                  |
| Descriptive media fields and supported media categories | **Refactor**                              | They can inform shared catalog behavior, but the current media model also stores personal tracking values globally.                               |
| Current media status, rating, and CRUD behavior         | **Replace**                               | These do not support independent account tracking, position-based progress, or removal from a personal library without deleting the catalog work. |
| Current Angular home and generated entity screens       | **Replace for Vault user journeys**       | They are scaffolding and do not implement catalog discovery or personal tracking.                                                                 |
| Existing Liquibase media schema and sample data         | **Refactor or replace after data review** | They do not represent personal libraries and include global status and rating fields.                                                             |

## 11. Migration and test strategy

The CSV files under `src/main/resources/config/liquibase/data/` are disposable test/sample data. They may be changed and must not be treated as the source of a final production migration.

The repository's current `rating` and `progressState` values are global to a media record, with no account association. They cannot be attributed to individual users automatically. Any migration of actual persisted data must first determine what data is real and valuable; this overview makes no assumption about production data. The old `RELEASED` publication value also cannot be mapped automatically to `COMPLETE`, because the meanings differ.

Testing should be built around observable responsibilities and user journeys:

- Verify that two accounts can track the same work independently while seeing the same shared description.
- Verify adding a local work, reusing an existing catalog entry, manual offline creation, and that removing the last library reference does not automatically delete the catalog work. Tests for explicit catalog deletion should follow the rules once they are defined.
- Verify progress behavior by supported media type and status changes, including finishing and resuming without session history.
- Verify that core local operations remain usable with external providers unavailable and that existing-account authentication works offline.
- Verify database migrations and persistence across application/database restarts.
- Verify client behavior against backend validation and error responses.

These are test principles, not test results. No tests or migrations were run for this document.

## 12. Open decisions and references

The Functional Overview remains the source of functional scope. The following items are still open and should be resolved there or during later design; this document does not decide them:

- Rating increments and user interaction within the validated decimal range of 1 to 10.
- Whether password recovery or reset should work offline; the current recovery flow relies on email, and offline behavior has not been decided.
- Detailed search, filtering, and sorting behavior beyond the minimum filters by media type and consumption status.
- Whether explicit catalog deletion is available, who may perform it, and any conditions attached to it.
- The final publication status set, including whether `RELEASED` and `REBOOTED` are retained, replaced, or removed.
- Additional progress units for media such as manga and comics, and whether more than one position may be tracked at the same time.
- Representation of uncommon work variants, including individual editions of a book.
- External providers and the media categories and metadata each supports.
- Whether related adaptations, remakes, or reboots should be linked for navigation, beyond treating them as separate works.
- Android's local runtime and storage integration.
- The application hosting and access model required to realize the validated future option of remotely hosted PostgreSQL for multi-user or multi-device access.

No framework change, detailed schema, endpoint design, provider, Android runtime, remote topology, or cross-installation synchronization is approved by this overview.
