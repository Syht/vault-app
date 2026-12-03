# Vault – Functional Overview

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

The actual consumption progress is tracked separately in each user's personal library.

The list of supported media types may evolve over time.

---

## 2. Core Concepts

Vault relies on three main concepts: the shared catalog, user accounts, and personal libraries.

Understanding their separation is essential to understanding the intended behavior of the application.

### 2.1. Shared Catalog

The catalog contains the works that have been added to Vault.

It is shared by all users belonging to the same application installation.

A catalog entry represents a work independently of any particular user's consumption of it. It contains the information necessary to identify and describe that work.

For example, a catalog entry may contain information such as its title, media type, description, release information, or other relevant metadata.

The catalog should not be populated with every work returned by an external search. A work should only be permanently stored in the local database when a user actually adds it to their personal library.

This approach is intended to prevent unnecessary data storage and keep the catalog focused on works that are genuinely relevant to its users.

#### Shared catalog entries

When multiple users want to follow the same work, they should all reference the same catalog entry.

For example:

- User A adds _One Piece_ to their personal library.
- User B later searches for _One Piece_ and wants to add it to their own library.
- Vault should reuse the existing catalog entry rather than creating another one.

This ensures that work-related information is shared while personal tracking information remains independent.

The application should therefore distinguish between information describing the work itself and information describing an individual user's relationship with that work.

### 2.2. User Accounts

Vault retains an account and authentication system.

Although the application is initially intended for a single real-life user, account management is deliberately maintained for two reasons:

- To practice and implement fundamental web application concepts, including user management and authentication.
- To preserve the possibility of future multi-user features and evolutions.

Multiple accounts should be able to coexist within the same application installation.

Each account has its own personal library, while all accounts share the same local catalog.

Authentication and account management should therefore be considered part of the intended product, rather than temporary development features.

### 2.3. Personal Libraries

Each user has their own personal library containing the works they have decided to follow.

A personal library is made of references to shared catalog entries, along with information specific to that user.

For each work, the user can independently manage:

- Their personal consumption status.
- Their current consumption progress, when applicable.
- Their personal rating.
- Other personal tracking information that may be introduced in the future.

These properties must remain independent between users.

For example, two users may follow the same TV series while having different statuses, different episode progress, and different ratings.

One user may have completed the series while another has only watched the first few episodes.

Neither user's personal information should overwrite or affect the other's.

---

## 3. Work Discovery and Addition

Vault should make adding works to a personal library as simple as possible.

The application should support both external discovery and manual creation.

### 3.1. External Sources

Vault should be able to query one or more external services to help users discover works and retrieve their information.

These services are intended to facilitate the addition process, not to become a mandatory dependency of the application.

Depending on the media type, different external providers may be used. There is currently no assumption that a single service can cover every supported type of media.

When a user searches for a work, Vault may query the relevant external sources and display the results.

The user should be able to select a result and use the retrieved information to facilitate the addition process.

For example, information retrieved from an external API could automatically populate the fields of the manual work creation form, reducing the amount of information the user needs to enter.

The user should remain in control of the addition process.

#### External data persistence

External search results should not automatically become permanent catalog entries.

A work should only be stored in the local catalog when a user confirms its addition to their personal library.

If the same work is already present in the local catalog, Vault should reuse the existing entry.

The exact external providers, supported information, and data retrieval mechanisms remain to be determined during the technical and architectural design phases.

### 3.2. Manual Work Creation

Users must be able to manually add a work when it cannot be found through external sources.

Manual creation must also remain available when external services are unavailable, including when the application is used without an Internet connection.

The user should be able to provide the information necessary to identify and describe the work.

The newly created work is stored in the shared local catalog and added to the user's personal library.

External sources are therefore optional conveniences rather than prerequisites for using Vault.

### 3.3. Reusing Existing Catalog Entries

Before creating a new catalog entry, Vault should be able to identify whether the work already exists locally.

If it does, the existing entry should be reused.

This applies whether the work was originally created manually or imported using an external source.

The goal is to maintain one shared representation of a given work within an application installation, avoiding unnecessary duplicates.

The precise matching and duplicate detection rules will be defined during the design phase.

---

## 4. Personal Consumption Tracking

Personal consumption tracking is the central feature of Vault.

Users should be able to organize their personal libraries according to their current relationship with each work.

### 4.1. Consumption Status

Each work in a user's personal library has an individual consumption status.

The expected statuses are:

#### To Consume

The user wants to consume the work in the future.

This status is equivalent to a personal wishlist.

The work is already part of the user's personal library, but the user has not necessarily started consuming it.

#### In Progress

The user is currently consuming the work.

This status also covers situations where consumption is temporarily paused.

A separate paused status is not considered necessary at this stage.

A work marked as In Progress should allow the user to record their exact current position.

#### Finished

The user has completed the work.

A finished work remains in the personal library so that the user can retain a history of everything they have consumed.

It must not be automatically removed from the library when marked as Finished.

If the user decides to revisit or consume the work again, they can change its status back to In Progress and update their progress accordingly.

#### Dropped

The user has decided to abandon the work and no longer intends to continue consuming it.

This status allows users to distinguish abandoned works from works that are simply still in progress.

### 4.2. Consumption Progress

Vault should allow users to track their exact position within a work.

The information required to describe progress depends on the type of media.

Examples include:

- Anime or TV series: current season and episode.
- Books: current page.
- Manga or comics: current volume, page, or chapter.
- Other sequential works: the relevant position within their structure.

The application should not treat progress as a generic percentage alone.

The intention is to let users record precise, meaningful information that allows them to resume a work exactly where they left off.

Progress information belongs to the user's personal library, not to the shared catalog entry.

Two users following the same work must therefore be able to maintain completely different progress values.

The exact progress information supported for each media type will be refined during the design phase.

### 4.3. Personal Ratings

Users should be able to assign a personal rating to works in their library.

The rating represents the individual user's opinion of a work.

Ratings must be associated with the user's personal library rather than the shared catalog.

Different users must therefore be able to rate the same work independently.

A comment or written review system is not part of the initial functional scope.

It may be considered in the future, but the priority is to provide a simple rating mechanism.

The exact rating scale and interaction will be defined later.

---

## 5. Publication Status

In addition to a user's personal consumption status, each work has a publication status.

This information describes the publication or release situation of the work itself, independently of any user's progress.

The intended publication statuses are:

- **Ongoing:** The work is still being published or released.
- **Canceled:** The work has been canceled.
- **Released:** The work has been released.
- **Hiatus:** Publication is temporarily on hold.
- **Upcoming:** The work has not yet been released.
- **Rebooted:** The work has been rebooted.

Publication status is fundamentally different from personal consumption status.

For example, a user may have marked an ongoing anime as Finished because they have watched all currently available episodes, even though new episodes are still being released.

Similarly, a work may have a publication status of Released while a particular user has not yet started consuming it.

These two concepts must remain independent.

---

## 6. Standalone and Offline Operation

### 6.1. Standalone Application

Vault is intended to operate as a standalone application.

It must not depend on a remote application server or a permanently available external service to provide its core functionality.

Each application installation manages its own local data.

The application should launch and manage its local database as part of its startup and runtime lifecycle.

The technical solution used to achieve this may differ depending on the target platform and will be determined during the architecture design phase.

### 6.2. Local Data Persistence

All application data must be stored locally and persist between application restarts.

Closing and reopening Vault must not result in the loss of:

- User accounts.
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

- Access their accounts and personal libraries.
- Browse their locally stored catalog.
- Consult their consumption history.
- Change consumption statuses.
- Update their progress.
- Change personal ratings.
- Manually add new works.
- Modify information associated with locally stored works.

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

Vault is initially developed as a web application, with the possibility of providing an Android application in the future.

Both versions should follow the same fundamental principles:

- The application operates autonomously.
- Its data is stored locally.
- Data persists between application restarts.
- Core features remain available offline.
- External services are optional.

Each installation owns its own local data.

At this stage, a centralized cloud database or automatic synchronization between separate installations is not part of the defined functional scope.

Within a single installation, however, multiple user accounts can coexist and share the same local catalog while maintaining independent personal libraries.

The technical approach used to support these principles across platforms remains an architectural decision.

---

## 8. Functional Scope and Future Considerations

Vault's initial objective is to provide a reliable and convenient way to maintain a personal catalog of media works and track consumption progress.

The initial scope focuses on:

- Managing a shared catalog of works.
- Supporting multiple user accounts within one installation.
- Maintaining independent personal libraries.
- Adding works through external discovery or manual creation.
- Reusing existing catalog entries to avoid duplicates.
- Managing personal consumption statuses.
- Tracking precise consumption progress.
- Retaining finished and abandoned works in personal history.
- Assigning personal ratings.
- Providing standalone and offline operation.

The following capabilities are not part of the initial priority or have not yet been defined:

- Written comments and reviews.
- Advanced social features.
- Sharing personal libraries between separate installations.
- Automatic synchronization across devices.
- Detailed analytics and consumption statistics.
- The exact external API providers and their supported media categories.
- Automatic metadata updates from external services.
- The exact rating scale and presentation.
- Advanced management of recurring or multiple consumption sessions.

These topics may be revisited as Vault evolves.

---

## 9. Current Project State

This document describes the intended functional behavior of Vault, not the current implementation.

The project is still at an early stage:

- The backend is incomplete and requires substantial review and refactoring.
- The frontend currently consists mainly of the initial JHipster-generated scaffold.
- The actual user interface and user experience have not yet been implemented.
- Some existing behavior may not reflect the intended functional requirements described here.
- The technical architecture and several implementation details remain open for discussion.

The purpose of this document is to establish a shared functional direction before entering the detailed analysis and architecture design phases.

It should be used as a high-level reference when analyzing the existing code, identifying functional gaps, proposing architectural changes, and planning future development.

It is not intended to define detailed technical specifications or dictate implementation choices.
