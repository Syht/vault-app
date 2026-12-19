# Lot 7 functional specification

Approved on 16 December 2026. This is the planned product behavior. The [functional overview](functional-overview.md), [architecture](technical-overview.md), and [provider reference](external-providers.md) describe the delivered Lot 6 baseline. See the [roadmap](roadmap.md) for issue ownership and delivery boundaries.

## Catalog and personal tracking

The shared catalog represents titles and personal libraries own tracking. Title and immutable media type are required. Manga and comics also require a publication format. Everything else in shared metadata is optional. Common metadata comprises an original title, description, multiple genres, shared cover, applicable dates, and optional publication status without a default. Contributor roles are ordered lists of people or organizations. Other fields are single-valued.

| Media and format | Start date meaning | Shared metadata specific to the media | Personal progress |
| --- | --- | --- | --- |
| Book | First publication of the work | Authors, edition, pages, literary cycle or series | None |
| Film | Release | Directors, runtime in minutes, film series | None |
| TV series | First airing | Creators, seasons, episodes, typical episode duration | Season and episode |
| Anime | First airing | Studios, seasons, episodes, typical episode duration, source material | Season and episode |
| Manga one-shot | Publication | Authors, illustrators, target demographic | None |
| Manga series | Publication or serialization start | Same roles and demographic, chapters and volumes | Chapter |
| Standalone comic album | Publication | Writers, illustrators, colorists, publisher | None |
| Comics series | Publication start | Same roles and publisher, volumes | Volume |

Autonomous titles and films allow UPCOMING, COMPLETE and CANCELED. TV series, anime, manga series and comics series also allow ONGOING and HIATUS. End date applies only to these four serialized families and only when status is COMPLETE, CANCELED or absent. Cancellation before release leaves the end date empty. The form supports clearing status and filtering missing status without a sixth code. A known planned start is allowed. Book publisher, film budget and box office, and anime TV/OVA/ONA format are outside the target. TV creator replaces showrunner without automatic conversion. L7.4 and L7.5 remove first-release channels and platforms from TV-series metadata, contracts and screens.

Manga format is One-shot / Série (Series), with Series selected by default for manual creation. Comics format is Standalone album / Album autonome or Series / Série with no initial choice. An autonomous album may belong to a cycle. One volume alone does not establish one-shot status. Import requests a format when the provider cannot establish it. A suggested manga Series choice is a user decision, never an attributed provider value.

Typical episode duration for anime and TV is either minutes, Variable, or unknown. The input retains a temporarily hidden minute value in the draft. Show episode only when exactly one season is known and progress is absent or in season 1. Otherwise show season and episode, including with zero or unknown seasons or prior progress above season 1.

Personal status initializes to TO_CONSUME. All four statuses remain independent of publication and progress. Keep optional half-point ratings from 1 to 10, the mean from local ratings only, and independent personal covers. Display the mean only when a rating exists. Book page tracking is removed permanently. Switching manga or comics to an autonomous format makes existing personal progress dormant across profiles, hides it from active tracking and Dashboard summaries, and restores it when returning to Series. No direct mutation of dormant progress. Explain the effect when changing format. Ratings, statuses, associations and personal covers are preserved.

### Form behavior and validation

- Show applicable form fields even when empty. Until a comics format is selected, show common fields and defer format-dependent fields. Hide empty or inapplicable metadata on details while leaving applicable tracking controls available. No preliminary Yes/No control for saga, cycle, edition or contributors.
- Keep temporarily hidden values in the draft. Before saving, list populated metadata that would be removed and request explicit confirmation or allow returning to edit. Require an allowed or empty publication status. Preserve attribution history and never save incompatible active metadata.
- Preserve date precision as absent, year, year-month or day. Validate calendar values and years 0001–9999. Block chronological inversion only when the latest possible end predates the earliest possible start. Overlap, equality and a date on just one side are allowed.
- Known seasons, episodes, chapters and volumes are integers from zero through 2,147,483,647. Zero means no released units. Missing means unknown. A started season counts. Use releases actually published or aired. Pages and runtimes use positive integers up to the same maximum. Personal positions are positive integers and season and episode are set or cleared together.
- Warn without blocking for a certainly past upcoming start, a certainly future ongoing, hiatus or completed start, or a certainly future completed end, using the local date and partial-date bounds. Warn for upcoming with a positive published count or complete with a known zero. Unknown status and unknown counts produce no corresponding warnings. Do not infer values or enforce arithmetic relationships between totals.
- Warn for progress above comparable published totals. Compare chapter, volume and season with known totals, and compare episode to a total only for season 1 of a known single-season title or another explicitly established comparable scope. Preserve autosave and allow the values to stand without repeated dialogs.
- Validate centrally in Rust across manual creation, editing and import and present field errors in the UI. Preserve current text and NUL limits, including 255 Unicode scalars for titles and applicable short text and 768 for normalized title keys. Clean optional blanks to absent. Reject blank contributors and duplicates within a role using case and whitespace normalization while preserving accents and entered order. A contributor can have multiple roles. An identical original title is valid and need not be repeated visually. New collection limits remain a technical decision.

### Controlled vocabulary

Genres are optional and shared across types. Do not infer a genre from type or introduce an Other genre. Groups are editorial only. Approved English / French labels:

- Action / Action, Adventure / Aventure, Comedy / Comédie, Drama / Drame, Romance / Romance, Horror / Horreur, Mystery / Mystère, Thriller / Thriller, Crime / Policier, Noir / Noir, Psychological / Psychologique, Slice of life / Tranche de vie.
- Fantasy / Fantasy, Science fiction / Science-fiction, Supernatural / Surnaturel, Cyberpunk / Cyberpunk, Post-apocalyptic / Post-apocalyptique, Steampunk / Steampunk, Mecha / Mecha, Superhero / Super-héros.
- Historical / Historique, War / Guerre, Western / Western, Sport / Sport, Martial arts / Arts martiaux, Biography / Biographie, Documentary / Documentaire, Musical / Musical, Animation / Animation, Family / Famille.
- Add Non-fiction / Non-fiction and Dystopian / Dystopie, for 32 in total.

Anime Source material / Origine is optional and single-valued. Original / Original, Manga / Manga, Light novel / Light novel, Novel / short story (Roman ou nouvelle), Visual novel / Visual novel, Video game / Jeu vidéo, Webtoon / Webtoon, Comics / BD / Comics, Film / Film, TV series / Série TV, Other source / Autre source. Unknown differs from Original and Other source. Choose the primary source without a mandatory relation to a title. Do not blindly map legacy or provider Drama values. Manga Target demographic / Public cible is optional and single-valued. Shōnen, Seinen, Shōjo, Josei and Kodomo are distinct from genre and are never inferred from content.

### Identity and candidate resolution

- Preserve immutable UUIDs, unique profile/title associations, deletion protection for referenced titles and globally unique qualified provider references, including verified edition references. Remove absolute uniqueness of title/type/date. Allow distinct titles even with identical metadata after explicit confirmation.
- Keep Unicode, case and whitespace normalization with significant accents and punctuation. Compare main and original title in both directions. Search both literally, deduplicate results and retain current primary-title ordering with UUID tie-break. No fuzzy matching or automatic transliteration.
- Present same-type candidates with a matching normalized title in creation and unlinked imports. Order exact known dates, overlapping ranges, unknown dates, then disjoint ranges. Overlap is compatible and non-transitive. Even different dates remain candidates. Use contributors with comparable roles, date, original title, format and cover as cues. Do not infer identity or match across types or adaptations.
- Offer reuse, explicit distinct creation or return to edit. With no candidate proceed normally. In the catalog reuse opens the title. In a library it adds the association if absent or opens the existing entry. Direct UUID selection requires no comparison. Reuse preserves catalog and personal data. A verified linked external reference takes precedence and conflicts must never silently reassign it. Unlinked references may be attached after verified confirmation without attributing unused values.
- Preserve offline confirmation from a verified preview and recheck identity, reference, context and the candidate set in the write transaction. Ask again on a relevant change. Editing a main title, original title or date that introduces a candidate requires explicit acknowledgment or return to edit, without repeating the warning for unrelated edits. No automatic merge or cleanup. Keep partial dates and discriminating data visible without inventing fields.

## Localization and terminology

L7.2 applies these corrections to the **existing** English and French UI. Later screens use the same terminology from their first delivery. Embed both languages for offline use. Start with the supported system language or English fallback. The preference is installation-wide, persists, and is selectable before the first profile and in Settings. Switching is immediate and preserves input and in-flight work, including previews and prepared covers. Localize dates at their actual precision, numbers, decimals, plurals, errors, confirmations, empty states, tooltips and accessibility text. System-controlled dialogs may use the system language. Catalog content, identity, sorting, codes and provider metadata language remain independent. Internal Work identifiers do not require a terminology-driven rename.

| English | French |
| --- | --- |
| Title (catalog entity) | Œuvre |
| Title (field) | Titre |
| Add a title | Ajouter une œuvre |
| Create a title | Créer une œuvre |
| Edit details | Modifier la fiche |
| Delete from catalog | Supprimer du catalogue |
| Details | Détails |
| No results found | Aucun résultat |
| 12 titles | 12 œuvres |
| Use existing title | Utiliser une œuvre existante |
| Create a distinct title | Créer une œuvre distincte |
| Dashboard | Tableau de bord |
| Catalog | Catalogue |
| My library | Ma bibliothèque |
| Settings | Paramètres |
| Profiles | Profils |
| My tracking | Mon suivi |
| Add to library | Ajouter à la bibliothèque |
| Remove from library | Retirer de la bibliothèque |
| Search online | Rechercher en ligne |
| Create manually | Créer manuellement |
| Sources | Sources |
| Edited in Vault | Modifié dans Vault |
| Media type | Type de média |
| Book, Film, TV series, Anime, Manga, Comics | Livre, Film, Série TV, Anime, Manga, BD et comics |

Omit the generic entity term where context suffices. Personal Status / Statut uses Planned / À découvrir for TO_CONSUME in mixed views, Plan to read / À lire for reading media, Plan to watch / À voir for viewing media. IN_PROGRESS is In progress / En cours, FINISHED is Completed / Terminé and DROPPED is Dropped / Abandonné.

Use the same action labels in the catalog and personal library, and apply them to new interfaces.

| Action | English | French |
| --- | --- | --- |
| Create a title manually or from a verified provider preview | Create | Créer |
| Confirm verified reuse of an existing title from a provider preview | Confirm | Confirmer |
| Save changes to a title | Save | Enregistrer |
| Add an existing title to the library | Add | Ajouter |
| Cancel | Cancel | Annuler |
| Delete | Delete | Supprimer |

| Code | Standalone written | Serialized written | Film | TV and anime |
| --- | --- | --- | --- | --- |
| Field | Publication status / Statut de publication | Publication status / Statut de publication | Release status / Statut de sortie | Airing status / Statut de diffusion |
| UPCOMING | Upcoming / À paraître | Upcoming / À paraître | Upcoming / À venir | Upcoming / À venir |
| ONGOING | — | Ongoing / En cours | — | Airing / En cours de diffusion |
| HIATUS | — | On hiatus / En pause | — | On hiatus / En pause |
| COMPLETE | Published / Publié | Completed / Terminé | Released / Sorti | Ended / Terminé |
| CANCELED | Canceled / Annulé | Canceled / Annulé | Canceled / Annulé | Canceled / Annulé |

Apply grammatical agreement in context. Validate both languages on Windows and Android, including mobile overflow and offline mid-edit switching. Apply the platform validation strategy in [AGENTS.md](../AGENTS.md#platform-strategy-from-l73-onward) for local Linux checks. Translation mechanism, catalogs and localization of IPC errors remain technical decisions.

## Settings and visual design

### L7.3 follow-up from L7.2 acceptance

- Use Create / Créer for the button that creates a title, including creation from an external provider. Keep the other action distinctions in the approved glossary.
- Diagnose the disappearance of the profile button and Settings gear in the desktop sidebar during title creation. Restore access while preserving drafts and safe profile context changes.
- Move the profile avatar left so its horizontal center aligns with the Settings gear. Limit the gear's interactive and highlighted area to approximately 44 × 44 px.
- Remove the mobile sidebar close icon and retain the other closing mechanisms.
- Move the quick theme toggle closer to the right edge of the sidebar on desktop and mobile.
- Widen the desktop sidebar to approximately 260 px and retain the current mobile width. Confirm both indicative dimensions during L7.3 visual review.

### Unsaved title changes

Protect manual creation, creation from a provider preview and edits to an existing title whenever leaving would discard unsaved changes. This covers the main navigation, profile management, Cancel and Back, including Android system Back. Compare the current form against its initial values. An untouched form, a form restored to its initial values and a successfully saved form can close normally. Settings and appearance or language changes keep the draft open without prompting.

Use one localized confirmation. The English title and message are “Discard changes?” and “Unsaved changes will be lost.” The actions are “Continue editing” and “Discard”. The French equivalents are “Abandonner les modifications ?”, “Les modifications non enregistrées seront perdues.”, “Continuer l’édition” and “Abandonner”. Continuing keeps the entire form and its context. Drafts are held only while editing. Keep the existing profile, verified preview and provenance safeguards.

### Appearance

Provide populated sections only. General holds language, Appearance holds mode, palette and preview, External providers and Data arrive with their features, and About requires useful content. Light / Clair, Dark / Sombre and System / Système are independent of palette. New installations follow live system appearance and retain explicit existing preferences. Install-wide mode and palette apply immediately and persist offline. Reset appearance to Indigo and System alone. Quick toggle selects the opposite of effective brightness and keeps the palette. Return to System in Settings. Preserve grid/list preference and never recolor cover images.

Approved palettes, English / French, are Indigo / Indigo (default), Ocean / Océan, Forest / Forêt, Amber / Ambre, Graphite / Graphite, Lagoon / Lagon, Terracotta / Terracotta, Garnet / Grenat, Dusty rose / Rose poudré and Plum / Prune. All twenty light/dark combinations need visual review on representative desktop and mobile screens in both languages. Exact colors and interaction states require visual approval. Keep component layout and interactions, preserve semantic colors and do not rely on color alone. No custom color picker.

Display the palette choices as circular swatches with 44 × 44 px minimum targets, a selection ring and a checkmark. Put the active palette name beside the group heading and expose the individual names on desktop hover and to assistive technology. Fit ten across on desktop when space permits and keep two rows of five on mobile down to 320 px. Limit the sidebar profile name to two visible lines with ellipsis while retaining the complete name in profile management and the accessible link label.

Keep the visual identity and structure. Harmonize spacing, alignment, dimensions, interactions, warnings, errors, confirmations, loading and empty states. Group form fields and detail metadata without imposing a wizard. Enable save once required fields and applicable validation pass. Use consistent multi-entry controls. Keep grid and list with identifying information, verify readability, contrast, keyboard flow and touch targets, and adapt layouts without dropping Android features. Review visually throughout delivery.

## Backup, restore and portability

Use one versioned, SQLite-independent .vault file for a full offline export and replacement import across PC and Android. Include shared catalog, profiles and UUIDs, libraries, statuses, ratings, active and dormant progress, both types of covers, provenance and external references. Preserve destination language, appearance, provider preferences and credentials. Exclude credentials, caches and logs. Selective profiles, merging and synchronization are outside this lot.

Validate compatibility and integrity before any change. Preview export date, profiles and principal counts. Compare profile UUID sets independently of names. Matching sets require standard confirmation and a warning that changes missing from the file will be lost. Partial overlap requires a stronger warning and typed confirmation. Disjoint profiles require a critical warning discouraging import and typed confirmation. A blank installation without significant user data uses simple confirmation. Create and verify a safety backup before replacement or stop. Perform replacement atomically, including failure or interruption. Restore uses the same safeguards.

Settings provides manual, daily and safety backups, inspection, restore and manual deletion, with individual and total sizes. Backups are full and standalone. Daily backups default on whenever Vault is open and data changed, with configurable retention of 1, 2, 3, 5 or 7, default 3. Manual backups persist until deliberate deletion. Retain the last verified pre-import safety backup independently. After production apply the equivalent independent rule before future migrations. Remove the prior safety copy only after verifying the new copy. No historical migration or conversion in Lot 7.

Backups and transfer lists the newest local copies first and offers separate actions to export a saved copy or the current data. The welcome header offers import before creating the first profile and suspends profile creation during import confirmation. If the active database cannot open, the recovery screen can inspect or export local backups and restore a selected local backup or external file into a fresh database in the same installation. Recovery preserves the damaged database and its associated files.

## Native configuration and qualification

Desktop has one instance. A second launch restores and raises the existing window. Restore previous geometry and maximized state and move windows back to an available display if needed. Closing the main window exits, without a tray process. No launch at system startup or permanent background service. Respect Android lifecycle. Verify Linux focus behavior in supported environments.

L7.1 starts with a separate historical diagnostic, using only already completed CI executions. Examine caching, redundant compilation and independent parallelism. Submit recommendations before workflow changes. Preserve platform and test coverage and use subsequent comparable regular runs, including warm and cold cache when available. No artificial duration target or measurement-only runs.

L7.10 qualifies the integrated application without a public beta. Validate native Windows and Android workflows, both languages, offline operation, integration boundaries, portability and representative appearance. Exercise Linux-specific compatibility risks locally, keep Linux CI coverage, and complete full native Linux qualification with manual acceptance before the first production release. Preserve preproduction schema version and fingerprint checks. Incompatible development databases may be consciously recreated. Consolidation of SQLite schema version 1 belongs to future preproduction release preparation, with immutable ordered migrations only after the first production delivery.

## L7.5 owner acceptance follow-up

The owner passed 12 of 12 checks for the common L7.4 and L7.5 candidate on Windows and physical Android and approved these interface refinements before integration.

- Share the catalog and personal library filter layout, including the search field and Clear filters. Use consistent left alignment and margins, with appropriate maximum widths for forms and details.
- Place Add a title at the top of detail views, aligned to the right on desktop and able to wrap on mobile. Group the library and shared catalog actions under Manage title. Keep removal and deletion distinct, with their existing confirmations and reference protection.
- Show Sources in a collapsed disclosure after metadata and genres and before work management. Apply the same placement and default state to all media and external previews. Preserve source, attribution and license access.
- Style internal links and buttons consistently, with discreet hover feedback and visible keyboard focus. Present non-blocking warnings in a secondary, sufficiently contrasting style.
- Use one shared contributor input with an Add button, Enter support and individually removable chips. Preserve contributor order. Manual manga creation defaults to Series. Unknown provider format requires an explicit choice while common fields remain visible.
- Keep the validated blocking date rule. Continue manually leaves the verified provider path and still uses the normal local identity review. Removal of Continue manually and the destination panel stays in L7.6.

## L7.9 owner-approved ergonomics

- Opening a title detail moves keyboard focus to its heading when the originating control is removed. The detail return link preserves the list query and restores the originating card when it is present.
- Detail pages offer an icon-only shared catalog edit and an accent plus for the current catalog or library flow. Keep the plus available after saving to support repeated creation. Removal and deletion stay in the management sections.
- Manual creation, editing and provider review group titles and type-specific metadata. On desktop, the title and original title share the right column, while media type and publication status occupy the left column. For manga and comics, the format takes the left position beside the original title and the status follows. On mobile, the original title follows the title and precedes the applicable format and cover. Desktop keeps the cover beside the fields. Cover dimensions are consistent with or without an image.
- New cover selection defaults to shared where permitted. Explicit personal selections remain available and provider cover restrictions stay in force. In the form the cover caption identifies its provider and keeps its credit and rights information. The scope selector retains an accessible name.
- Title management groups library membership and shared deletion in two compact rows. Icons have the applicable action names and tooltips. A catalog deletion blocked by a library entry shows the short reason below the shared catalog label. Existing confirmation and protection rules apply.
- Catalog and library grids fit two columns from 320 CSS pixels on narrow screens. The list layout is preserved. Cover scope options display their labels without splitting words.
- Search shows the provider hint when no provider selector is visible. Recovery places the unencrypted-export disclosure near the backup export controls. First-launch import and backup actions retain their icon presentation and accessible names.

## L7.10 approved finishing work

L7.10 consists of these refinements, integrated qualification, documentation reconciliation and Lot 7 closure. See the [final owner acceptance record](validation.md#l710-final-owner-acceptance) for the scope of native and visual validation. The capabilities in the [future functional specification](future-functional-specification.md) are outside this increment.

### About

Show Vault's identity and actual build version, a short description as a local multimedia library, a GitHub repository link, an issue-reporting entry point, and an action to copy useful technical diagnostics. The copied payload must exclude personal data, private paths, secrets and identifiers. Include applicable provider data sources, credits and licences, preserving required notices such as TMDB, and third-party component licence notices. Show Vault's own licence only if it is defined. Release notes may follow when distributed releases exist. Automatic updating is outside scope.

### Navigation icons

Use Lucide `house` for Dashboard and `layers` for Catalog. Keep the current My Library icon.

### Palettes

Keep Indigo and Grey unchanged. Slightly increase chroma for the other eight palettes while preserving contrast, hue identity and restrained saturation. Reference swatches are Blue `#268FC8`, Green `#369773`, Amber `#D69B28`, Turquoise `#199FA0`, Terracotta `#CE7751`, Raspberry `#BA4E6C`, Pink `#CE7EAC` and Purple `#A06BC8`. These are visual targets for tuning each palette's tones in both themes.

### Ratings

Use brighter gold stars in light mode, with indicative fill `#F6CB36` and outline `#976600`. Keep the numeric value distinct and high-contrast, preferably neutral. Preserve full, empty and half-star states, palette-independent semantic colors and the existing dark theme. Synchronize the displayed number with the current preview during touch, pointer hold or other previews. Keep tentative interaction state distinct from the persisted half-point rating. Persist once on commit, with existing cancellation and accessible keyboard and assistive-technology behavior.

## Implementation gaps and decisions

L7.5 adds a Genre filter to the personal library. Reuse the catalog filter behavior and allow it to combine with existing library filters on desktop and mobile.

L7.6 removes the Confirm destination panel from the external import preview for both catalog and library entry points. Remove Continue manually after verifying how it affects import and provenance. The current action clears the verified review and keeps the prefilled draft for manual creation. Preserve verified confirmation, destination checks and provenance recording for external imports. Apply the shared action glossary to the new interfaces.

| Delivered baseline | Required change or decision |
| --- | --- |
| Required publication status, exact dates, scalar contributors, numeric page tracking, old TV runtime categories and no manga/comics format | Add optional status, partial dates, role lists, required formats and shared duration semantics. Remove book tracking and implement dormancy for format changes. Remove the TV-series first-release field. Decide collection limits and technical storage in L7.4 and presentation in L7.5. |
| Unique dated/undated normalized title indexes and automatic reuse on exact match | Retain UUID and reference uniqueness and replace absolute title uniqueness with explicit, transactionally rechecked candidates. Design index and candidate confirmation contracts and test concurrent edits/imports. |
| Existing system-following brightness and persistent explicit Light/Dark toggle, without a dedicated settings route, locale preference or palette selection | Add bilingual switching and installation preferences. Agree on translation and IPC error mapping, and visually approve palette values. |
| Fixed discovery provider per medium and JPEG/PNG manual covers | Apply the target discovery configuration and WebP support. L7.6 resolves provider restrictions for durable import and portable exchange. Dedicated external enrichment of existing titles is future work. |
| Desktop data-directory lock rejects competing processes | Preserve exclusion and design approved single-instance signaling and focus handling, including Linux. |
| Versioned/fingerprinted development schema with no portable archive workflow | Define archive format and bounds, blank-installation criteria, confirmation text, atomic replacement and invalidation of stale contexts. A development schema change needs no historical data conversion. |

The approved behavior is the target of technical design. Resolve technical choices in their respective increments and validate palette colors and interaction states in L7.3. Consult the [provider reference](external-providers.md#lot-7-planned-discovery) for the approved discovery flow.
