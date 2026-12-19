# Approved future capabilities

The [roadmap](roadmap.md) records the approved sequence and release targets. The [approved L8.1 data foundation](lot8-data-foundation.md) defines persistence and the portable format.

## Advanced ordering

Catalog and library support shared criteria and additional media-specific criteria from existing metadata. Users can combine filters with an ordered list of sort criteria, reorder the criteria, and choose ascending or descending direction independently for each. Persist catalog and library preferences independently for each profile. Place missing values last in both directions. Use a deterministic identifier tie-break across pages. The existing normalized title order is the default.

Exclude catalog and library addition dates, personal activity dates and metadata modification dates. The [approved criterion list and ordering semantics](lot8-data-foundation.md#tris-et-index) govern L8.2.

Place Sort in the results toolbar immediately before the grid/list controls, with the result count on the left. Display active criteria below the toolbar as a full-width, wrapping summary. Chips use short labels and never wrap internally. Each chip reverses its direction on activation and has a separate removal control. Hide the summary when no custom criterion applies.

Use a numbered, responsive modal with full criterion labels. An arrow button before each criterion number changes direction. Keep the number next to the label. Group the reorder chevrons and remove control at the right, with wrapping allowed below the label on narrow screens. Keep the accessible names and tooltips explicit. The modal supports adding and removing criteria, with Reset, Cancel and Apply. Temporarily inapplicable criteria remain visible as inactive in the modal only. Cancel discards the draft, and Reset is available only in the modal.

At narrow widths, allow the add/create action to wrap below the view heading and use the short search placeholder while keeping the full accessible name. The criterion picker shares the standard select chevron and theme styles.

## Cross-media sagas

An optional shared saga can group works across all six media types. Let users reuse or select an existing saga, find works by saga, and filter catalog and library by saga. Inventory the current book literary series, film saga and comics cycle. Preserve historical values, work identities and provenance. Treat shared sagas as the primary grouping and navigation mechanism. On creation, warn non-blockingly about homonyms and offer reuse. Use historical metadata to suggest associations that require explicit confirmation. Refine display of the historical values in L8.3 to limit redundant or conflicting presentation. Relationship graphs, parent-child hierarchies and generalized work relations are outside scope.

## Random selection

Offer random selection in both catalog and library. Draw from all works matching the active criteria, independent of page, scroll position, grid/list mode and sort order. All statuses can participate. Honor every supported filter, including media type, genre, saga when available and future personal collections. Open the selected work without writing any data. Return to the originating list with its criteria intact. Design the action for empty results as well.

## Personal comments

Allow an optional free-form comment on a personal library entry. Keep it scoped to the owning profile and independent of shared catalog metadata. Other profiles have their own comments. Keep empty comments out of the detail view. Store one optional plain-text multiline comment with a 4,000 Unicode scalar limit, treat whitespace-only input as absent and reject NUL. Removing a work from the library deletes its comment. Re-adding the work starts with an empty comment. Include comments in portable backups and exports.

## Personal collections

Allow a profile to group works from its personal library into named collections. A work can belong to multiple collections. Keep these memberships personal and independent of catalog genres, statuses and sagas. Provide collection filters and include them in the random selection contract. Use the navigation order Dashboard, My Library, Collections, Catalog. Collections is a top-level sidebar entry with the Lucide `folders` icon and a dedicated page for the active profile. Opening a collection reuses the library grid, list, search, filters, sorting and random selection. Use the existing library sort preference across collections. Provide a collection filter in My Library and manage memberships from work details. A collection can be renamed, stay empty or be deleted independently of its entries. Removing a work from the library removes all memberships of that entry.

## External enrichment of an existing work

Offer a dedicated review of suggested provider metadata and images for an existing catalog entry. Apply only changes explicitly selected and confirmed. Preserve work identity, existing external references, personal data and applicable provenance and rights. Design conflict handling, source attribution and portable behavior using the [provider decisions](external-providers.md). Allocate an independent delivery group if needed. [#65](https://github.com/Syht/vault-app/issues/65)

## Bulk CSV import

Plan a standalone delivery group for migration from applications and spreadsheets and for progressively adding prepared records. Support shared catalog import without automatically adding every work to a personal library. Design and document a format with examples and media-specific templates where useful. Address validation of metadata and formats, preview, row errors and incompatible inputs, identity candidates and existing works, protections against incorrect creation or merging, transactional integrity and provenance and rights. Covers can be added or enriched later. Format and import semantics require prior design approval.

## Deferred decisions

Synchronization between installations stays deferred until actual Vault use confirms a need. Consider direct local-network exchange, a personal server, or retaining manual Vault archive transfer if sufficient. Keep the application local-first and usable offline. The design must address consistency and conflict resolution and cannot rely on copying the SQLite file. No synchronization architecture has been approved. [#32](https://github.com/Syht/vault-app/issues/32)

Quick progress editing from cards, detailed consumption history, a future releases calendar and general duplicate detection or cleanup are outside the plan. Progress serves chiefly as a durable resume marker after interruptions. Keep current identity protections. Revisit these ideas only after a new owner decision.
