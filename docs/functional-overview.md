# Vault functional overview

This document describes the delivered Lot 6 baseline. See the [Lot 7 specification](lot7-functional-specification.md) for Lot 7 decisions, the [roadmap](roadmap.md) for delivery state and the [future functional specification](future-functional-specification.md) for approved work awaiting design.

Vault manages a collection and personal consumption tracking in a standalone installation. Profiles share the catalog and retain separate libraries. The [validation record](validation.md) identifies accepted platforms and scenarios.

## Works and catalog

The six media types are anime, books, comics, manga, films and TV series. One catalog entry describes a whole work. Seasons, episodes, chapters and volumes locate consumption within a work. Adaptations in another medium, remakes and reboots have their own entries. A selected book edition can enrich the work during import. Maintaining separate library entries for individual editions remains outside the current scope.

Each installation has one catalog. All local profiles can create and edit work metadata, which includes title, media type, description, release information, genres and type-specific fields. The work's media type remains fixed. A work's identity combines normalized title, type and release date. An absent date is its own identity case. Title comparison ignores case and redundant Unicode whitespace and preserves accents and punctuation. See [technical architecture](technical-overview.md) for the exact identity rules.

Catalog title search is literal, including percent and underscore. Catalog filters use type, publication status and genre. Library filters use type and consumption status. Results use stable normalized-title ordering with an identifier tie-break and pagination. Catalog and My library share the device's saved grid/list preference.

L8.3 adds shared sagas to the Catalog header, work details and forms, and both list filters. Saga membership is independent of each profile's library. A saga contains a name and a manually ordered list of works, and an individual work may appear in several sagas. The publication format Series remains a property of the work. See the [Lot 8 functional specification](future-functional-specification.md#cross-media-sagas).

In Catalog and My library, the dice button before Sort opens a uniformly selected work from all matches to the current search and filters, including Saga. My library draws only from the active profile's entries. The draw is independent of sort, layout, page and scroll position. A single match opens directly, and the button is disabled for an empty set. Consecutive draws can open the same work. The draw leaves catalog and personal data intact. Returning preserves the list criteria and restores the page and position when available.

Catalog creation rejects a duplicate identity. Library creation creates or reuses the work and adds the personal association atomically, preserving existing shared data on reuse. Repeating an addition preserves the existing association and tracking. Removing a work from a library removes that personal association and its data. A work remains in the catalog even if no library follows it. Explicit catalog deletion is available only when no library references the work.

## Personal comments

A work in the active profile's library can have one optional, plain-text multiline comment in My tracking. Add and edit open the same dialog with a live count of up to 4,000 Unicode scalars. Saving a blank or whitespace-only draft clears the comment. Cancel discards the draft, including edits that clear the field. Longer comments start at four lines and can be expanded or collapsed.

Comments belong to their library entries. Removing a work clears the comment with its entry, and adding the work again starts a fresh entry. Portable exports and backups keep the comments. The shared catalog and work cards display no comment content.

## Personal collections

Collections appear between My library and Catalog. Each profile can create uniquely named collections, including empty ones, and add any of its followed works to several of them. Collection management supports renaming and confirmed deletion. A collection shares the library's sort and layout preferences, and has its own search, filters and pagination. The Collection filter in My library also applies to the complete set used for random selection.

A followed work shows its collection memberships in My tracking, above the comment. The association dialog searches existing unassociated collections and can create and associate a new collection in one action. The collection view can add multiple eligible library works at once. Removing an association or deleting a collection preserves all personal tracking and works. Removing a work from the library deletes its memberships, and re-adding the work starts without them. Portable v2 exports and backups keep collections and memberships.

## Profiles and Dashboard

Local profiles organize libraries within the same installation. They have no passwords or email confirmation. People using the installation can switch profiles and access shared data. Profile scopes protect the integrity of native operations and personal library associations.

Vault offers profile creation on first launch and remembers the last selected profile. If it is unavailable, Vault selects the only remaining profile or offers a choice. Profile deletion requires confirmation, preserves the last profile and atomically removes the deleted profile's personal data. Deleting the active profile selects a usable remaining profile. Shared data and other profiles stay intact, and rating averages reflect the removed votes.

Dashboard is the home destination for an active profile. Continue your journey shows in-progress works in library order with their cover and exact progress. Desktop fits a single row up to 12 items, and compact layouts show up to three in a vertical list. My collection shows totals by consumption status and type. View all and nonempty categories open the corresponding library filter and replace previous criteria. Browse library clears filters, Add a work opens library discovery and Browse catalog opens the shared catalog. A library with works and no in-progress entries retains its collection statistics.

## Discovery and import

Dashboard, My library and Catalog open shared discovery with local search and immediate manual creation. The first two destinations add to the active library and catalog in one transaction. Catalog opens the catalog-only path. Local results indicate whether the selected profile already follows a work.

Search online queries the provider for the selected type. Open Library serves books, TVmaze serves series, and Wikidata serves films, anime, manga and comics. Repeating identical criteria retains previous selectable results during loading and provider errors. A usable response, including a valid empty response, replaces the previous results. Changing criteria or context invalidates them.

Online results are transient until confirmation. Selecting a result opens an editable preview, with optional edition selection for books. A verified preview can be confirmed for 30 minutes without provider access. An unavailable preview can be refreshed explicitly while retaining edits. Confirmation resolves catalog identity and provider references, checks the destination and current profile, and creates or reuses a work. Reuse preserves existing shared metadata. A reference records identification, while field attribution records data actually used. Sources and modification markers remain readable offline. Vault performs no automatic metadata updates and excludes provider ratings from local averages. Eligible provider covers use verified provenance. See [external providers](external-providers.md) for attribution and import rules.

### Selective enrichment of an existing work

The work detail opens a separate comparison for enrichment. An unambiguous reference can open its verified offer directly. Search otherwise starts with the work title, and the user can change providers or choose a different result. The comparison selects missing fields and compatible increases in date precision by default. Each changed list can be complemented or replaced. The proposed shared cover, external references and saga association have their own selections. An unavailable cover leaves metadata confirmation available.

Vault applies selected changes to the same work, preserves personal tracking and covers, and retains existing saga memberships and their order. Identity conflicts require explicit review, and intervening changes require a fresh comparison. The Sources view preserves provider credits and identifies modified lists as potentially multisource. The comparison uses columns on desktop and compact vertical cards on mobile.

## Personal tracking and ratings

A new library entry starts at `TO_CONSUME` with no progress and no rating. All transitions among `TO_CONSUME`, `IN_PROGRESS`, `FINISHED` and `DROPPED` are allowed. Finished and dropped works remain in the library. A paused work can remain in progress. Resuming a finished work updates the current state without creating a consumption history. Removing and re-adding starts a fresh entry.

Status, progress and rating can be changed independently. Progress is optional and available in any consumption status where the type supports it.

| Type | Progress |
| --- | --- |
| Book and film | No progress field |
| Serialized comics | Volume |
| Serialized manga | Chapter |
| Standalone album and one-shot | Existing progress is dormant until the work returns to series format |
| Anime and series | Season and episode. A single season defaults to season 1 unless a different season is already recorded. |

See the [Lot 7 tracking decision](lot7-functional-specification.md) for the removal of page tracking and the preservation of dormant positions across profiles.

Progress positions are whole numbers from 1 to 2,147,483,647. Catalog totals do not cap them. Season and episode save and clear together. The first valid edit fills an empty counterpart with 1 and preserves a value already entered. Vault leaves rollover and status changes to the user.

Personal ratings range from 1 to 10 in steps of 0.5 and display one decimal place. Users may change or clear them. The shared arithmetic mean uses only recorded local ratings and rounds to two decimal places using HALF_UP. Vault displays no average with zero votes. Removing an entry or profile and changing or clearing a rating updates the mean.

Valid progress edits autosave after 500 ms of inactivity. Leaving a field or pressing Enter flushes the edit, and the step buttons save immediately. Use Clear progress to remove a saved position.

The rating control previews half-star steps on hover or drag and saves on pointer release. Arrow keys adjust by half a point, and Home and End select the minimum and maximum. The separate clear action removes the rating.

## Publication status and numeric fields

Publication status describes the whole shared work independently of personal tracking. `UPCOMING` means expected to be released, `ONGOING` means publication is in progress, `HIATUS` means paused, `COMPLETE` means publication is complete, and `CANCELED` applies to works canceled before or after their first release. A user can finish all available parts of a work that is still ongoing.

Catalog counts and durations are optional non-negative integers. Film budget and box-office amounts are optional non-negative exact decimal amounts rounded to cents. See [technical architecture](technical-overview.md) for bounds. Zero remains distinct from an absent value.

## Covers

A catalog work may have a shared cover. A personal cover belongs to one library entry and is removed with it. Display preference is personal cover, shared cover, then placeholder. Removing or replacing a personal cover preserves the shared cover. Personal edits from the detail view apply immediately, while images selected in a work form save with that form.

Catalog creation uses a shared cover. Library creation defaults to a personal cover and also offers the shared scope. Reusing an existing work preserves the shared cover and applies a selected personal cover only to a newly created library entry. Vault accepts manually selected images without a rights checkbox. Users remain responsible for their rights to use those images. Future provider artwork requires verified rights, provenance and attribution.

## Offline use and scope

The light/dark theme follows the system until the user chooses a theme. The explicit choice is stored in the local WebView and is shared across profiles.

Appearance offers two independent intensities from 0 to 100%. Panoramas default to 100%. The sidebar and lower-right wind map share a 50% default. Zero hides the group. Changes appear immediately and are saved when the adjustment ends. If saving fails, the previous values return. The dedicated intensity reset restores 100% and 50% without changing mode or palette. These local preferences survive restarts and stay with the installation during portable transfers.

The icon-only plus link opens the personal add flow on Dashboard and in Library, including Library work details. The Catalog list and Catalog work details open shared creation. List and detail links preserve filters and query parameters. Localized tooltips and accessible names describe the destination.

Profiles, catalog, library, tracking, ratings, covers and saved sources persist locally and remain available after restart without an application server or Internet access. Users can browse, search, create, edit and remove local entries offline. Fetching new provider data requires connectivity. Separate installations maintain independent data.

Written reviews, advanced social features, detailed consumption analytics, differentiated administrative roles and automatic synchronization are outside current scope. Portable exchange, backup and restoration are tracked in the [roadmap](roadmap.md). A connected mode would require separate decisions for remote data, synchronization, conflict resolution and offline authentication. [#32](https://github.com/Syht/vault-app/issues/32)
