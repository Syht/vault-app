# Vault – Functional Overview

> **Status:** Functional target. The Java implementation of Lots 1–5 was retired and remains available as a historical baseline; the Rust/Tauri foundation, SQLite persistence, local profiles and the shared catalog are implemented. The owner approved [L6.6 personal libraries](l6-6-personal-libraries.md) on Windows, Linux/WSLg and Android, including the final Android date-field correction. The following sections describe the functional target for subsequent increments as well. Local profiles below supersede Java account and authentication flows. See the [roadmap](roadmap.md) and [L6.2a](l6-2a-target-architecture.md).

## 1. Product Vision

### 1.1. Purpose

Vault is a standalone application designed to help users manage a personal collection of media works and keep track of their consumption.

Its primary objective is to allow users to know exactly where they stand across all the works they follow, remember what they have already completed, and easily retrieve works they intend to discover or resume.

Rather than relying on separate tracking systems for books, anime, manga, movies, or TV series, Vault aims to provide a single place to manage all of them.

The application should make it easy to answer questions such as:

- What am I currently watching or reading?
- Where exactly did I stop in a particular work?
- Which works have I already completed?
- What would I like to watch or read next?
- Which works did I start but eventually abandon?

### 1.2. Supported media types

Vault is intended to support various types of media, including:

- Anime
- Books
- Comics
- Manga
- Movies
- TV series

The application should be designed around the concept of a media work rather than being limited to a single medium.

Each work is considered a single catalog entry. For example, a TV series or an anime is represented as one work, rather than requiring each season or episode to be registered as a separate work.

An adaptation for another medium is a separate work. For example, a manga, an animated adaptation, and a live-action adaptation of the same story have separate catalog entries and personal tracking. Seasons, episodes, volumes, and chapters are parts used to track progress within a work, not separate catalog works.

Remakes and reboots are treated as separate works. Managing multiple editions of the same book is not an intended library use case; detailed rules for unusual variants remain open for future clarification.

The actual consumption progress is tracked separately in each user's personal library.

The list of supported media types may evolve over time.

---

## 2. Core Concepts

Vault relies on three main concepts: the shared catalog, local profiles, and personal libraries.

Understanding their separation is essential to understanding the intended behavior of the application.

### 2.1. Shared Catalog

The catalog contains the works that have been added to Vault.

It is shared by all users belonging to the same application installation.

A catalog entry represents a work independently of any particular user's consumption of it. It contains the information necessary to identify and describe that work.

For example, a catalog entry may contain information such as its title, media type, description, release information, or other relevant metadata.

The catalog should not be populated with every work returned by an external search. A user may create a work directly in the shared catalog. A library addition can instead create a new work or reuse an existing catalog entry on confirmation.

This approach is intended to prevent unnecessary data storage and keep the catalog focused on works that are genuinely relevant to its users.

#### Shared catalog entries

When multiple users want to follow the same work, they should all reference the same catalog entry.

For example:

- User A adds _One Piece_ to their personal library.
- User B later searches for _One Piece_ and wants to add it to their own library.
- Vault should reuse the existing catalog entry rather than creating another one.

This ensures that work-related information is shared while personal tracking information remains independent.

Descriptive information about a catalog work is shared and may be added, changed, or removed by users. Such changes are visible to all users who follow that work. Initially, all users have the same rights, including the ability to add, edit, and delete catalog works when deletion conditions are met. A more differentiated role system may be considered later.

Removing a work from a personal library does not remove it from the shared catalog. A catalog work remains even when no personal library references it and is never deleted automatically for that reason. Any user may delete a catalog work through a direct deletion action, but only when no personal library references it.

The application should therefore distinguish between information describing the work itself and information describing an individual user's relationship with that work.

### 2.2. Local profiles

My library is the home destination when a profile is active. Creating the first profile, selecting a profile or activating the Vault logo opens My library. The Active profile area opens profile management on desktop and in the mobile menu. Catalog and My library share the device's saved grid or list preference.

Multiple local profiles share one installation's catalog and have separate libraries. Profiles are organizational contexts, not authentication or security boundaries; they have no password or email confirmation, and users may switch freely. When no profile exists, offer creation; remember and reopen the last used profile. If it is unavailable, select the only remaining profile or offer a choice. Confirm deletion, prohibit deleting the last profile and atomically remove its personal data while preserving the shared catalog and other profiles. If the active profile is deleted, transition coherently to a remaining profile. Shared means reflect deleted ratings. See [L6.2a](l6-2a-target-architecture.md) for stale-context protection.

### 2.3. Personal Libraries

Each user has their own personal library containing the works they have decided to follow.

A personal library is made of references to shared catalog entries, along with information specific to that user.

For each work, the user can independently manage:

- Their personal consumption status: `TO_CONSUME`, `IN_PROGRESS`, `FINISHED`, or `DROPPED`.
- Their current consumption progress, when applicable.
- Their personal rating.

These properties must remain independent between users.

For example, two users may follow the same TV series while having different statuses, different episode progress, and different ratings.

One user may have completed the series while another has only watched the first few episodes.

Neither user's personal information should overwrite or affect the other's.

---

### Personal and shared covers

Shared and personal covers were available in the Java baseline and are scheduled for reconstruction in L6.8. The target catalog supports a shared cover. A personal cover belongs only to its library entry and is deleted with that entry; adding, replacing or deleting it never changes the shared cover. For the active profile, display personal cover first, then shared cover, then a placeholder. For manual creation, prefer a personal cover by default with an explicit shared-cover choice. A user may supply an image for lawful private use; shared manual images require appropriate rights. No provider image may be downloaded automatically when its rights are unknown, even for personal storage. Provider images in the shared catalog require verified sharing rights and preserved provenance, license and attribution. Personal covers were implemented in the Java baseline and are planned for reconstruction; verified-rights provider artwork import remains future work.

## 3. Work Discovery and Addition

**Java baseline and target discovery behavior:** External search is voluntary; local search remains independent. Results are transient until confirmation. Users can edit metadata before and after import, use imported works offline, and missing covers never block import. Existing works are not silently overwritten, metadata is not automatically refreshed, and external ratings do not enter Vault averages. External identifiers and provenance are preserved; a matching reference differs from a source actually used. Open Library supplies books, TVmaze supplies series, and Wikidata supplies anime, manga, comics and movies. See the [provider assessment](external-metadata-providers.md).

In L6.6, **New work** in Catalog and **Add a work** in My library open the same manual form directly. Catalog remains the place to search for existing works, which can be added from its results or from work details. The same buttons will become entry points for shared provider discovery and preview. The entry point sets the destination: the shared catalog, or the shared catalog and the active personal library in a single transaction.

The application should support both external discovery and manual creation.

### 3.1. External Sources

Vault should allow users to search the local catalog whether or not an Internet connection is available. If a work is found locally, the user can add it to their personal library by reusing the existing catalog entry, unless it is already in that user's library.

When an Internet connection is available, Vault may also query one or more external services to help users discover works and retrieve their information.

These services are intended to facilitate the addition process, not to become a mandatory dependency of the application.

Depending on the media type, different external providers may be used. There is currently no assumption that a single service can cover every supported type of media.

When a user searches for a work, Vault can present matching local catalog entries and, when online, results from relevant external sources. The application should make clear whether a local work is already in the current user's library or is only present in the shared catalog.

The user should be able to select a result and use the retrieved information to facilitate the addition process.

For example, information retrieved from an external API could automatically populate the fields of the manual work creation form, reducing the amount of information the user needs to enter.

The user should remain in control of the addition process.

#### External data persistence

External search results should not automatically become permanent catalog entries.

A result from an external source is transient until the user confirms the selected destination. Catalog confirmation stores or reuses the shared work. Library confirmation also creates or reuses the association for the active profile in the same transaction.

If the same work is already present in the local catalog, Vault should reuse the existing entry.

The approved port uses Open Library, TVmaze and Wikidata; provider mappings, terms and rights must be verified during their respective increments.

### 3.2. Manual Work Creation

Users must be able to manually add a work when it cannot be found through external sources.

Manual creation must also remain available when external services are unavailable, including when the application is used without an Internet connection.

The user should be able to provide the information necessary to identify and describe the work.

Direct catalog creation stores the work in the shared catalog and rejects an identity duplicate. Creation from a personal library creates and adds the work atomically, or reuses a matching existing work without overwriting its shared data.

External sources are therefore optional conveniences rather than prerequisites for using Vault.

### 3.3. Reusing Existing Catalog Entries

Before creating a new catalog entry, Vault should be able to identify whether the work already exists locally.

If it does, the existing entry should be reused.

This applies whether the work was originally created manually or imported using an external source.

The goal is to maintain one shared representation of a given work within an application installation, avoiding unnecessary duplicates. If the work is already in the current user's library, the application should show that distinction rather than add it again.

A work is unique within an installation by its normalized title, media type, and release date. An unknown release date remains absent and participates in the identity as the unknown-date case: only one work with the same normalized title and media type may have an unknown date. Titles are compared without case or redundant Unicode whitespace while preserving accents and punctuation. The exact normalization rules are recorded in the [L6.2a target design](l6-2a-target-architecture.md#identity-and-atomic-operations).

---

## 4. Personal Consumption Tracking

Personal consumption tracking is the central feature of Vault.

Users should be able to organize their personal libraries according to their current relationship with each work.

The catalog supports title search and filters by media type, publication status and genre. The personal library supports title search and filters by media type and consumption status. Results use stable normalized-title ordering with an identifier tie-break and pagination; title matching is literal, including `%` and `_`. Preserve the historical behavior described in L6.2a and L6.2b.

### 4.1. Consumption Status

Each work in a user's personal library has an individual consumption status.

There are no rules for transitions between personal consumption statuses.

The validated statuses are:

#### To Consume (`TO_CONSUME`)

The user wants to consume the work in the future.

This status is equivalent to a personal wishlist.

The work is already part of the user's personal library, but the user has not necessarily started consuming it.

#### In Progress (`IN_PROGRESS`)

The user is currently consuming the work.

This status also covers situations where consumption is temporarily paused.

A separate paused status is not considered necessary at this stage.

A work marked as In Progress should allow the user to record their exact current position.

#### Finished (`FINISHED`)

The user has completed the work.

A finished work remains in the personal library. The current status represents the user's current tracking state; Vault does not need to keep a separate history of repeated consumption sessions.

It must not be automatically removed from the library when marked as Finished.

If the user decides to revisit or consume the work again, they can change its status back to In Progress and update their progress accordingly.

#### Dropped (`DROPPED`)

The user has decided to abandon the work and no longer intends to continue consuming it.

This status allows users to distinguish abandoned works from works that are simply still in progress.

Abandoning a work does not remove it from the personal library. Removing a work from the library is a separate action that removes the user's personal tracking of it.

### 4.2. Consumption Progress

Vault should allow users to track their exact position within a work.

The information required to describe progress depends on the type of media.

The principal progress unit depends on the media type:

- Books: page.
- Movies: no progress position is required; a user can mark a movie as finished.
- Comics: volume.
- Manga: chapter.
- TV series and anime: season and episode, for example `S01E03`.

The application should not treat progress as a generic percentage alone.

The intention is to let users record precise, meaningful information that allows them to resume a work exactly where they left off.

Progress information belongs to the user's personal library, not to the shared catalog entry.

Two users following the same work must therefore be able to maintain completely different progress values.

Each media type uses its principal progress unit listed above. Progress is not required for media that do not call for it.

### 4.3. Personal Ratings

Users should be able to assign a personal rating to works in their library.

The rating represents the individual user's opinion of a work on a decimal scale from 1 to 10, in increments of 0.5.

Each user's rating must be associated with their personal library, and may be changed at any time while the work remains in that library. When one or more users have rated a work, Vault also provides a shared overall rating visible to all users. This overall rating is the arithmetic mean of the personal ratings given to the work.

Different users must therefore be able to rate the same work independently.

A comment or written review system is not part of the initial functional scope.

It may be considered in the future, but the priority is to provide a simple rating mechanism.

---

## 5. Publication Status

Each work has one current publication status, independent of every user's personal consumption status. The status applies to the work as a whole, not separately to its seasons, volumes, or chapters.

The validated statuses are:

- **Upcoming (`UPCOMING`):** The work is expected to be released but has not yet been released.
- **Ongoing (`ONGOING`):** Publication of the work is in progress.
- **Hiatus (`HIATUS`):** Publication is temporarily paused.
- **Complete (`COMPLETE`):** The creator has finished telling the work's story.
- **Canceled (`CANCELED`):** The work has been canceled and will not be completed. This includes works canceled before their first release as well as works canceled after publication began.

`COMPLETE` and `CANCELED` are distinct outcomes: a canceled work is not complete. `RELEASED` is not used as a status; the fact that a work has been released does not by itself mean that its publication is complete. `REBOOTED` is not a status because a reboot is treated as a separate work.

Publication status must not be confused with personal consumption status. For example, a user may have marked an `ONGOING` work as `FINISHED` because they have consumed all currently available parts. Another user may not have started the same work.

---

## 6. Standalone and Offline Operation

**Future connected offline-first mode:** A personal library, including metadata and covers needed to consult it, must be stored on the device and remain readable and editable without Internet or a remote server. Shared remote catalog, provider access and synchronization require connectivity. Synchronization, conflict resolution, offline authentication and remote storage will be designed separately in [#32](https://github.com/Syht/vault-app/issues/32). This is not implemented in Lot 5.

### 6.1. Standalone Application

Vault is intended to operate as a standalone application.

It must not depend on a remote application server or a permanently available external service to provide its core functionality.

Each application installation manages its own local data.

The application stores local profiles, the shared catalog and personal library associations in embedded SQLite (schema v3 as of L6.6). Catalog counts and durations are optional non-negative integers. Film budget and box-office amounts are optional non-negative decimals, stored as exact cents with the established rounding and bounds. Zero remains distinct from an absent value. These catalog fields are separate from personal progress, which uses strictly positive positions.

### 6.2. Local Data Persistence

All application data must be stored locally and persist between application restarts.

Closing and reopening Vault must not result in the loss of:

- Local profiles.
- The shared catalog.
- Personal libraries.
- Consumption statuses.
- Consumption progress.
- Personal ratings.
- Other stored application information.

Data should remain available independently of whether the application currently has Internet access.

### 6.3. Offline Availability

Core application features must remain available without an Internet connection.

When offline, users should still be able to:

- Select a local profile and access its personal library.
- Browse their locally stored catalog.
- Find works in their library, including works marked Finished or Dropped.
- Change consumption statuses.
- Update their progress.
- Change personal ratings.
- Manually add new works.
- Modify information associated with locally stored works.
- Remove a work from their personal library.

External discovery services will naturally be unavailable without an Internet connection.

However, their unavailability must not prevent users from managing the information already stored locally or manually adding new works.

### 6.4. External Services Are Optional

External APIs are intended only to improve the discovery and addition experience.

Vault must remain usable even if:

- There is no Internet connection.
- An external provider is temporarily unavailable.
- An external provider changes or discontinues its service.
- A particular type of work is not supported by any available provider.

The local catalog and personal libraries must remain independent of those services.

---

## 7. Target Platforms and Data Isolation

The approved standalone target is Windows, Linux and Android. Lot 6 validates parity on all three platforms; Lot 8 covers further Android adaptations and delivery. Each installation owns its local data and supports offline core workflows. Profiles on an installation share the catalog but have independent personal libraries; they do not prevent another person using the installation from accessing those libraries. Separate installations do not synchronize automatically. The Rust/Tauri application stores local profiles, the shared six-type catalog and personal libraries in SQLite. Personal tracking and ratings start in L6.7.

---

## 8. Initial Scope and Open Decisions

Vault's initial objective is to provide a reliable and convenient way to maintain a personal catalog of media works and track consumption progress.

The initial scope focuses on:

- Managing a shared catalog of works.
- Supporting multiple local profiles within one installation.
- Maintaining independent personal libraries.
- Searching the local catalog and, when online, external sources.
- Adding works through external discovery or manual creation, including offline creation.
- Reusing existing catalog entries to avoid duplicates.
- Distinguishing works already in a personal library from works only in the shared catalog.
- Managing personal consumption statuses and removing works from a personal library independently of catalog deletion.
- Tracking progress using a principal unit suited to the media type, when applicable.
- Retaining finished and abandoned works in the personal library.
- Assigning personal ratings.
- Finding and organizing library works through search, filters, and sorting, including by media type and consumption status.
- Providing standalone and offline operation.

The following capabilities are outside the initial functional scope:

- Written comments and reviews.
- Advanced social features.
- Sharing personal libraries between separate installations.
- Automatic synchronization across devices.
- Detailed analytics and consumption statistics.
- Automatic metadata updates from external services.
- Differentiated user roles beyond the initial shared administrative and maintenance rights.

The following details remain open and must not be treated as settled rules:

- Whether and how uncommon variants, such as individual editions of a book, should be represented when their differences matter to a user.
- Future changes to provider choices and their terms; the current port scope uses Open Library, TVmaze and Wikidata as described in L6.2b.

These topics may be revisited as Vault evolves.

---

## 9. Representative User Journeys

These examples describe expected user-visible behavior without prescribing how Vault implements it.

### Adding a work from an external source

When online, a user searches external sources and selects a result. The retrieved information can prefill the work description. On confirmation, Vault creates or reuses the shared entry. When the search started in My library, confirmation also adds it to the active profile's library.

### Adding a work manually while offline

Without an Internet connection, a user can enter the information needed to identify and describe a work. Catalog saves the shared work, while My library saves the work and adds it to the active profile's library.

### Adding a work already in the catalog

A user finds a work in the local catalog. Vault indicates whether it is already in that user's library. If it is only followed by another profile, the user can add the existing catalog work to their own library without creating a duplicate.

### Tracking, finishing, and resuming a work

A user marks a work `IN_PROGRESS` and updates its progress using the principal unit for its media type. When they finish it, they mark it `FINISHED`; it remains in their library and its final progress may be retained. If they later resume it, they can return it to `IN_PROGRESS` and update progress. Vault does not need to retain a separate history of these sessions.

### Removing a work from a personal library

A user can remove a work from their library, which ends their personal tracking of it. The shared catalog entry remains, even if no personal library references it. A user must explicitly request catalog deletion, and deletion is only allowed when no personal library references the work.

---

## 10. Current Project State

Lots 1–5 delivered the Java/Spring Boot, Angular and PostgreSQL behavioral baseline, including catalog, libraries, covers, dashboard and external providers. That code was retired in L6.3a and remains available in the historical reference. The Rust/Tauri foundation and SQLite-backed local profiles, shared six-type catalog and personal libraries are complete through L6.6. [L6.7 personal tracking and ratings](l6-7-personal-tracking.md) are implemented and await Windows acceptance. Covers and subsequent features remain planned. L6.2a and L6.2b define the target and reconstruction plan; see the [roadmap](roadmap.md) for progress. Portable exchange, backup, restoration and synchronization are outside Lot 6.
