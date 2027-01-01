# Vault interface conventions

**L12.5e.2 · accepted design, 7/7 · #123**. Start here for any interface change. **Keep** marks working references at `34dfddb`. **E1** refers to [audit decisions](lot12-ui-audit.md#owner-decisions) and **P01–P07** to [accepted design decisions](lot12-ui-design.md#accepted-design). See [delivery status](lot12-ui-design.md#accepted-design) for implementation and qualification.

1. Find the role below. Follow the [dialog and feedback tables](ui-interactions.md) for focus, announcements and failure handling.
2. Start from the closest working consumer. Look at its other host, mobile layout and mutation policy. Inspect computed style when a parent supplies a value.
3. Choose the smallest shared unit with the same meaning and lifetime. Keep one use local. A second use warrants comparison. See [reuse and validation](lot12-ui-design.md) before introducing an import.
4. Record intentional visual changes separately from exact refactors. Use the [review checklist](#review-checklist).

Paths start in `frontend/src/app`. Catalog-family filenames below are in `catalog/`. Global rules live in `../styles.scss` with `../_appearance-palettes.scss`. Dimensions in px assume a 16 px root. Let text zoom, wrapping and safe areas increase height.

## Foundations

| Role and reference | Convention and location | Exceptions and check |
| --- | --- | --- |
| Canvas and depth · Shell, Dashboard | **Keep** `--background` for page and inset fields, `--header` for chrome, `--surface` for panels, `--raised` for menus and dialogs. One-pixel `--border`, `--text` for content and `--muted` for support. Use root properties. | Preserve page-specific layering and the provider surface. Inspect actual painted ancestors, including hover and translucent mixes. Pair system mode before bootstrap with explicit light/dark. |
| Action and selection · Catalog and Shell | **Keep** accent for links, focus and secondary ink, primary + primary-text for strong actions. Use hover-surface for transient feedback and active-surface plus checked, pressed or current semantics for committed selection. | Preserve the segmented radio fill. Never depend on hue or hover alone. Test hover on selected rows, keyboard and coarse pointer. |
| Status and feedback · CSV, enrichment | **P04** Require ≥4.5:1 without rounding up on actual backgrounds in all 20 palette/theme combinations. Root `--positive-text` is Emerald, light `#00743D` and dark `#50D78D`. Use for positive offers (600), Create badge, success heading and earlier completed checks. Use `--danger-text` for Invalid and warning ink for conflict. | Keep `--status-finished` for its existing graphical roles, 13% CSV and 17% status-pill tints, accent for ready enrichment and muted for excluded. Preserve selection, [domain differences](lot12-ui-audit.md#v09--comparison-and-status-text), artwork and brand colors. Refer material color changes to the owner. |
| Type · styles.scss 103–135 | **Keep** system UI, body 1rem/1.45, h1 clamp(1.55rem, 3.8vw, 2rem)/1.15, h2 1.12rem/1.3. **P07** h3 or field group heading 1rem/600, labels 0.875–1rem/600, values 400, metadata/help 0.875rem with body leading. Keep errors readable at label scale. | Keep 1.3rem discovery, 1.35rem small detail title, existing 0.88rem metadata and 0.76rem pills where labels fit. Preserve logical heading levels independent of size. Test long titles, enlarged text and FR/EN. |
| Rhythm · dialog-actions, WorkDiscovery | **E1-10 · P07** 0.25rem label-to-field, 0.4rem between commands, 0.45rem inside actions, 0.5rem related rows, 0.75–1rem between groups. Prefer wrapping flex for commands, grid for aligned fields, min-width 0 on flexible children. | Preserve row-specific padding and 0.45/0.55rem optical adjustments. Compare baseline and edge alignment in a populated view. Group selectors locally before creating spacing variables. |
| Radii and elevation | **Keep** global `--radius` 0.65rem for cards/actions, 0.48rem fields, 0.4rem icons, 0.9rem dialog, round pills. Use the profile menu shadow (0 0.25rem 0.85rem #17172a17) and dialog shadow (0 0.3rem 1.5rem #18182a24) only for their overlays. | CSV panels at 0.75rem and inset markers stay local. Test overlay boundaries, backdrop and scrolling in dark mode. |
| Icons and motion | **Keep** 20 px round-cap SVG at 1.65 stroke, 16 px search, 18.4 px detail, Shell stroke 1.8. Match local viewBox and currentColor. PendingIndicator spinner 750 ms, overlay 130 ms, drawer 160 ms. | Preserve brand artwork, reduced-motion overrides and stable textual pending state. Avoid a new icon registry. Check actual CSS stroke precedence, disabled state, touch and reduced motion. |
| Hit area and focus | **P07** aim for 44 × 44 on standalone targets. Use the existing 2 px accent outline and 2–3 px offset for keyboard focus. Keep visible boundaries in forced colors. | Compact links and removable chips use adjacent spacing and clear names. Keep the 32 px coarse-pointer sort control pending device checks. Measure the label or button hitbox separately from its glyph. Never overlap navigation and unlink regions. |

## Commands

**Keep** native buttons for actions and anchors for navigation. Give non-submit buttons an explicit type. Pick one emphasis class. Use an icon modifier for geometry. **P07** Keep shared appearance in styles.scss and leave event handlers and loading ownership with each caller unless a dedicated control owns the action.

**QuickTheme.** Use the native `button[vaultQuickTheme]` and explicitly bind its accessible name to the translated next action with `#quickTheme="vaultQuickTheme"` and `[attr.aria-label]="quickTheme.action()"` in every consumer. The component owns the button type, icon and single toggle. Never add another theme change handler. Keep visual classes local. Only Shell binds `[title]="quickTheme.action()"`. Check keyboard focus, one change per activation and live language updates.

| Role | Example and rule | Verify or avoid |
| --- | --- | --- |
| Primary | Catalog create, dialog submit. Solid primary, primary-hover on enabled hover/press, primary-text throughout. Default family geometry is minimum 2.75rem, padding 0.55rem × 1rem, 0.93rem/650, centered inline-flex. | **P01** Keep primary icons white on hover and press via the role. Narrow the neutral icon hover selector to exclude role-owned colors. Avoid adding page overrides or copying simulation `!important`. Verify all five sites including WorkDetail. |
| Secondary, quiet, contextual | Cancel or Edit in secondary accent, optional bordered-control on competing surfaces. Quiet back-link or native summary for navigation/disclosure. Neutral icon-only triggers use text or muted with accent hover. | Avoid two dominant actions for one choice. Keep enabled hover, pressed and persistent selected states distinct. Anchor destinations retain URL, focus and open-in-new-context semantics. |
| Destructive | **P01** Quiet red entry, including hover. Match Collection to Saga. Solid red only for final destructive confirmation, with the [final action label](#final-action-labels) chosen by scope. Focus Cancel first. Unlink removes a relation, personal removal retains shared data. | Keep aria-disabled with a reachable explanation for a referenced work. Never trigger a write from Escape or initial focus. Check both dialog and inline backup variants. |
| Icon, close and return | Use icon-button for well-known actions, with translated accessible name, matching tooltip where useful and decorative SVG hidden. Icon + text for ambiguous actions. Back-link returns to origin. Header close is trailing, named and separate from form submit. | Use the [16-dialog matrix](ui-interactions.md#dialog-matrix). Hover-only explanations fail on touch. Preserve larger close target even with small glyph. |
| Disabled and busy | Keep native disabled and existing 0.55 opacity where unavailable. Explain persistent restrictions. Reject repeated submits in the handler too. Mark the affected region busy and expose a meaningful pending state. | aria-disabled alone cannot block events. Keep read-only content navigable. Preserve focus on a stable element when a focused command is replaced or disabled. Test pointer, Enter, Space, latency and refusal. |

**P07** Page heading first, related actions trailing and aligned centrally. Wrap related commands below at narrow widths. In decision footers put auxiliary actions first, then safe exit, then explicit commit, aligned to the end. On small screens allow full-width rows in the same DOM order. Preserve existing CSV stacking, local sort reset, previous/next order, inline row operations and shortcuts. Do not reverse tab order with CSS.

**Work creation shortcuts (#137, R05).** Use `a[vaultWorkShortcut]` for the icon-only links on Dashboard, Catalog and Library lists and work details. The caller owns RouterLink, query handling, localized aria-label and title. Match the primary icon button in Collections (44 px and 1.05rem plus). Leave membership, picker, CSV choice and submit actions with their current labels and guards.

**Illustration layers (#137, R01–R02).** Use the [shared artwork styles](../frontend/src/_artwork.scss). Lighthouse belongs to Dashboard, Starry Valley to Library, Pine Lake to Catalog and Distant Lands to Collections including the open collection. Keep the left anchor and natural right fade. Only the image layer receives the panorama factor, including the Milky Way. At full strength the source alpha is unchanged. The 200 px wind map and sidebar multiply the common engraving factor by 0.34 and 0.27 in light mode, 0.323 and 0.2565 in dark mode. Keep artwork inert and protect text where it actually wraps. Preserve the original shelf and give navigation and profile controls priority when height is limited. Scope header protection to direct controls so it cannot reach nested dialogs.

## Forms

| Role | Preferred implementation | Exceptions and checks |
| --- | --- | --- |
| Text, numbers and dates | **Keep** `.vault-input` geometry (44 px minimum, 0.6rem block and 0.65rem inline padding, 1 px border). **P07** 1rem text for new standard fields. Label above, help adjacent, identify required inputs in text and native semantics. Use labelled groups with legend. | Keep Catalog dense edit labels and their existing field type until separately reviewed. Preserve partial dates, numeric precision, keyboard modes and native spinners. No general conversion to date controls. Verify paste, IME and decimal locales. |
| Search and selects | **E1-08** WorkDiscovery owns both provider instances in `work-discovery.scss` with explicit 44 px minimum and 1rem type. **P03** Full width in creation and through 600 px. Above 600 px in enrichment fit content with a minimum of `min(14rem, 100%)` and a panel-width cap. Match search-field icon inset and reserve 2rem for native select chevron. | Preserve the separate 2.05rem title inset and local debounce, paging and homonym handling. Keep forced-color native arrow. Check the same provider and longest option under both parents. |
| Compact preference | **P03** DiscoverySettings repeated selects only, 40 px and 0.875rem on fine desktop, 44 px and 1rem through 600 px or coarse pointer. Keep trigger and label aligned. | Additional wrap is visible on board 06. Verify account scanning and wrapping. Do not propagate compact sizing to search or validation forms. |
| Checkbox and radio | **Keep** native input and whole clickable label. Reuse 20 px vault-checkbox for choice lists and vault-choice for comparable row actions. Use native boxes in preferences. Type selection and appearance retain their visible segmented or preview surface. | Preserve B1 1 × 1 hidden radio and visible sibling focus. Arrow keys move radio selection. Test forced colors, long labels, selection, disabled states and text zoom. |
| Multiline and associated commands | LibraryTracking uses a six-row textarea, counter, explicit save and separate Clear. Keep read-only CSV preview selectable and scrollable. Align paired commands at field edge and wrap below before squeezing text. | Enter adds a line in comments. Preserve progress-field Enter, native form submit, no accidental Enter deletion, and copy/download feedback. Check mobile keyboard and scroll. |
| Validation | **P02** After explicit submission reveal the first invalid input in DOM order, including collapsed sections. After rendering, focus and scroll it clear of sticky controls. Associate a stable local error ID via aria-describedby alongside help, use aria-invalid and visible text. | Clear obsolete local errors as the value changes. Keep unrelated write refusals. Use one announcement path per error. Avoid moving focus on every keystroke. Test invalid title followed by invalid chapters and a refused save. |

Prefer explicit opt-in field classes. Catalog ancestor selectors at `styles.scss:644–659` currently supply inherited sizes. Set the cross-host contract in the owning component with enough specificity to win in both load orders. Test direct and later navigation before narrowing any legacy fallback. Keep hidden inputs, checkbox drawing and radio layout outside broad rules.

## Feedback and guidance

Use the [twelve feedback categories](ui-interactions.md#feedback-matrix) to choose the owner, lifetime, announcement and permitted action. Keep ordinary help beside its field. For a consequential notice use the existing leading rule with `.info` for context, `.success` for a confirmed result or `.warning` for a limitation. Reserve danger for errors or explicit destructive actions. Keep Emerald for positive text. State the outcome and safe next step in words.

- Reserve space between the picker diagnostic and actions. Let results scroll and wrap the row contents before compressing titles. Check both vertical separation and horizontal bounds at 200% text.
- Give each provider account one visible, wrapping test status. Keep the icon decorative. Use the same result on touch and keyboard. Avoid hover-only explanations, raw exceptions, credentials and provider data.
- Keep feedback translatable while visible. On language change retain the route, draft, selection and operation state. Use typed labels for known CSV fields and a generic row instruction for unknown fields. Preserve singular and plural counts.
- On invalid dates request a valid date and show all accepted precisions in the active language, `AAAA`, `AAAA-MM`, `AAAA-MM-JJ` or `YYYY`, `YYYY-MM`, `YYYY-MM-DD`. Preserve the end-date ordering instruction, field association and first-error focus.

## Data and navigation

- **Keep** Dashboard journeys, linked Catalog cards and Library rows distinct. Use MediaPortrait for scoped images and placeholders, RatingSummary for aggregates, StarRating for personal half-star input and LibraryTracking for progress, comments and save queue. Keep percentages or counts readable independently of color. Parent owns titles, links, metadata ordering, grid/list mode and exact return.
- **Keep** the personal cover ahead of shared only on eligible paths. CoverEditor owns selection. Saga shared rows omit the personal input. Preserve full accessible text around ellipses, wrapping for work names, badges for passive state, named remove buttons next to chips and separate association links. Verify long translated metadata, empty artwork and #109 average wrapping.
- **Keep** heading and back destination consistent with origin, route criteria, profile generation, sort scope, pagination and density. Restore the exact card or draw trigger. Preserve menu Escape, arrow and outside behavior in LanguageSelector, Shell and local profile/cover controls. Restore focus before dropping a trigger where possible.
- **Keep** Shell at 720 and 721–970 px, filters 48rem, grid 36rem and below 320, form 46rem, tracking 43rem, provider search 600, enrichment 640, transfer 410 and large list 1350 px. Match Catalog's 768/1350 JS sizing and keep first visible item on resize. Preserve centered content caps by role (form 54rem, detail 66rem, discovery 46rem, enrichment 68rem, CSV 52/80rem).
- **P05** Place CSV step labels below markers through 380 px inclusive. Keep whole words and the final check in surface ink on accent. Switch to vertical steps when enlarged text no longer fits. Never shrink or hide labels. Keep footer actions visible with safe-area padding, scroll space and Tab/Shift+Tab. Check each affected threshold ±1, long FR/EN, rotation and mobile keyboard. Browser emulation cannot settle physical keyboard occlusion.

## Action glossary

**P07** Use these pairs by meaning. Keep domain nouns, inflections, existing plural rules, date precision and gendered publication labels. Translate live via typed catalogs and I18n. Share a key only where context and grammar agree.

| Français | English | Intent |
| --- | --- | --- |
| Ajouter / Créer | Add / Create | Include an existing work or create a new entity. |
| Modifier / Enregistrer | Edit / Save | Open editing or persist a draft. |
| Annuler / Fermer | Cancel / Close | Decline or abandon a temporary choice versus dismiss consultation. |
| Continuer la modification / Abandonner les modifications | Continue editing / Discard changes | Preserve a draft or explicitly lose it. |
| Retirer de la bibliothèque / Supprimer | Remove from library / Delete | Scope to one profile or name the entity deleted. |
| Dissocier / Supprimer la saga | Unlink / Delete saga | Remove a relation or the group. Never imply deletion of member works. |
| Appliquer / Confirmer / Vérifier | Apply / Confirm / Review | Apply a choice, consent to a stated consequence, inspect validity. Prefer the actual final verb such as Import. Reserve Validate for explicit validation only. |
| Réessayer / Ouvrir la fiche / Retour au catalogue | Retry / Open details / Back to catalog | Retry only a known safe operation. Name the destination when only navigation failed. |

### Final action labels

When the title or consequence clearly identifies the object and scope, use the verb alone on the final button. Keep the object in the initial menu action and contextual accessible name when needed. For example, **Supprimer le profil / Delete profile** opens a named confirmation whose final action uses **Supprimer / Delete** (`catalog.deleteAction`).

| Final action FR / EN | Choose it when |
| --- | --- |
| Supprimer / Delete | The user permanently deletes the identified profile, work, collection, saga or backup. |
| Retirer de la bibliothèque / Remove from library | Personal removal could be confused with deleting the shared work. |
| Dissocier / Unlink | Only the association ends. |
| Abandonner / Discard | Unsaved edits will be lost. |
| Restaurer la sauvegarde / Restore backup · Importer les données / Import selected data | The operations affect different data. Retain the qualifier that distinguishes their scope. |

## Role and reference consumer

| Role | Owner | Reference and second consumer |
| --- | --- | --- |
| Commands, icon targets and destructive decisions | Global styles.scss supplies the role. The host owns the action and current target. | Profile confirmation, WorkDetail, CollectionEditor and Sagas. PortableImport keeps an inline decision. |
| Theme action | QuickTheme on a native button. Host supplies name, tooltip and placement. | Shell header and sidebar, profile surface. |
| Search, choice and comparison | Native inputs, shared field styles and compact labels. comparison-value.ts formats localized values through each host adapter. | CatalogImport and WorkEnrichment. Preserve numeric minutes, CSV object fields and offer ordering. |
| Selecting existing works | WorkPicker owns selection, lock, count and local feedback. Callers own keys, writes and recovery. | Saga work IDs and personal Collection entry IDs. The ordered Saga list retains its own identity markup. |
| Lists and navigation | Catalog owns the three result layouts. Shell owns navigation, Settings and the 720/721 transition. | Compare Catalog, Library and Collection in both views. Check cover, link and independent quick action separately. |

## Review checklist

- Identify the saved target in a destructive decision. Show its consequences and a useful qualifier for similar entries. A pending rename is not the saved identity. Keep Remove, Unlink and Discard distinct from Delete.
- At narrow widths and enlarged text, check the last row, outline, actual center hit, keyboard in both directions and touch before focus. Inspect the active scroll container separately from an inert page. Move a sticky summary into normal flow if it conceals the task. Do not shrink targets or text to fit.
- Compare affected hosts with an unchanged witness at ordinary density. Record intended visual changes separately from exact refactor comparisons. Check actual contrast without rounding. For imports, verify the [production graph and regression journeys](lot12-regression.md#cross-screen-controls-135).


1. Which existing owner and consumer match this role? Is a local exception documented with a reason?
2. Check both themes, FR/EN pressure points, relevant desktop and narrow widths, keyboard focus, touch, accessible names, contrast and motion.
3. Test empty, pending, selected, disabled, refused and uncertain paths where applicable. Which owner announces each result and what may safely be retried?
4. Check direct and delayed loading, encapsulated styles and initial bytes on changed imports. Preserve B1–B3, WorkDetail, C4 and the [regression ledger](lot12-regression.md).
5. Link before/after evidence and scope. Update this page only for accepted changes in meaning, reusable examples or exceptions.

For new responsive changes, prefer representative desktop and mobile layouts at ordinary text size. Preserve existing enlarged-text tests. The owner-approved sampling policy governs dedicated extreme-layout campaigns. See the [regression register](lot12-regression.md#follow-up-sampling).
