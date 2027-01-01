# L12.5e.2 · interface design, reuse and delivery

[Daily reference](ui-conventions.md) · [Interaction contracts](ui-interactions.md) · [E1 decisions](lot12-ui-audit.md#owner-decisions)

## Accepted design

The owner accepted E1 **14/14** and E2 **7/7**. [PR #124](https://github.com/Syht/vault-app/pull/124) integrated #123 at `a36a801` (same tree as `7701aec`) and closed the issue. [L12.5e.3a #125](validation.md#final-acceptance-of-125) was integrated by PR #126 at `71fca42`. [L12.5e.3b](validation.md#visual-roles-and-contrast-127) was integrated by PR #130 at `cc4a548` after owner acceptance. [L12.5e.3c #131](validation.md#feedback-and-language-131) was integrated by PR #132 at `eca07f9` after owner acceptance, 7/7. The E1 Architect's conclusions still apply.

| Decision | Accepted contract | Historical E2 boards |
| --- | --- | --- |
| P01 · actions | Keep primary icons white on hover and press. Use quiet red for destructive entry and solid red only for final destructive confirmation. Align Collection with Saga, focus Cancel and restore focus on return. Distinguish shared deletion, library removal and unlinking. | 01–03, 18 |
| P02 · selection and validation | Freeze WorkPicker, retain count and choices, stabilize footer and announce saving once, politely. Manage pending focus and restore it on refusal. On submit reveal, focus and describe the first invalid field. Clear obsolete input errors without hiding server refusals. | 04, 07–08 |
| P03 · fields | Provider selects use 44 px minimum height and 16 px type. Use full width in creation and through 600 px. Above 600 px in enrichment fit content with a 14rem floor capped at available panel width. Compact preferences use 40/14 px on desktop and 44/16 px through 600 px or with a coarse pointer. | 05–06, 16 |
| P04 · positive text | Use `--positive-text` in Emerald, light `#00743D` and dark `#50D78D`. Keep weight 600 for positive offers, CSV and enrichment distinctions, selection states, existing badge backgrounds and `--danger-text` for Invalid. Preserve `--status-finished` for its graphical roles, illustrations, substitute covers, brand colors and final check contrast. | 09–11, 17 show the superseded mix |
| P05 · CSV steps | Place whole labels below markers through 380 px inclusive. Restore the final check in surface ink on accent. Switch to vertical steps when enlarged text no longer fits. Never shrink or hide labels. | 12 |
| P06 · feedback | Distinguish information, waiting, success, warning and error by consequence. Keep short help quiet. Show one safe, visible provider failure reason for touch and keyboard in one status region. Distinguish refusal, uncertainty, confirmed write and subsequent navigation failure. | 13–15 |
| P07 · reuse | Adopt role conventions, bilingual glossary, matrices, justified exceptions and family checks. Prioritize D05 and D07. Align descriptions under D04. Evaluate D03 and D06 independently and conditionally. Defer generic navigation, dialog and reset abstractions. Preserve local owners, component scope, lazy boundaries and C4 budgets. | All and E1 controls |

**Reading the evidence.** Current frames show `34dfddb` with simulated IPC. E2 previews used temporary overrides. Their 50% finished/text mix looked too desaturated and too close to ordinary text. The owner selected Emerald to keep green immediately recognizable. The archived previews do not show Emerald. Its projection uses recorded backgrounds only. Production rendering still needs review in 3b.

At 320 px in both themes the WorkPicker simulation increased dialog height by 49.08 px. The recorded focus was `BODY` in both frames. These are implementation checks for 3a, not demonstrated application behavior. Verify footer stability, live status and focus through actual activation, pending state and refusal per [row 07](ui-interactions.md#dialog-matrix).

## Ownership map

The [E1 inventory](lot12-ui-audit.md#coverage-register) and `data/components.csv` in the E1 technical archive locate source declarations and static mounts. The following table covers all 30 components by responsibility. Names identify files in `frontend/src/app` or its `catalog` subdirectory.

| Existing owners | Reuse or compose | Leave with each caller |
| --- | --- | --- |
| Shell, App, Recovery, LanguageSelector, AppearanceSettings, About | Bootstrap chrome, language control, existing previews and notices | Routing, profile activation, alternate recovery bootstrap, credits and local history |
| DiscoverySettings, PortableImport, PendingIndicator | Provider settings, transfer modes and delayed status | Credential lifecycle, DailyBackups state, preview, restore phrase, permission to act |
| Dashboard, Catalog, CatalogOrdering, CatalogImport, CsvTemplates | Existing lists, ordering editor and type-specific CSV previews | Chart and journey navigation, density, filters, draw, draft, CSV decisions, token and export scope |
| WorkDetail, WorkDiscovery, WorkEnrichment, WorkSources, WorkWriteNotice | Common lookup, source attribution and destination-only recovery | Origin, selection, stale generations, comparison, retention and previously confirmed outcome |
| MediaPortrait, CoverEditor, ContributorInput, LibraryTracking, StarRating, RatingSummary | Scoped covers, contributor entry, tracking, interactive rating and read-only aggregate | Personal identity, preview lifetime, queue, flush, correction and accessible labels |
| Collections, CollectionEditor, WorkCollections, Sagas, WorkPicker | Name editor, immediate membership and staged multi-selection | Shared work IDs versus profile entry IDs, mutation, sorting, membership refresh and routing |

### Smallest appropriate unit

| Unit and target | Shared responsibility and consumers | Limits, dependency and stop rule |
| --- | --- | --- |
| CSS property · styles.scss | P04 positive text for CSV, enrichment and selected success headings. Define the two accepted theme values independently of palette tones. | Root definitions must resolve after palette overrides, including system dark. Do not edit the status swatch. Escalate any material color change to the owner. |
| CSS role class · styles.scss | P01 primary/icon interaction. P06 use `.notice` with local consequence modifiers for neutral, positive and warning consumers where geometry matches. | Preserve explicit text, native states and caller-owned role. Avoid broad descendant rules and initial bundle growth for one consumer. Keep existing error default until sites are classified. |
| Local component rule · work-discovery.scss | P03 make search select size explicit. Prefer `.search-panel label select` and one host-independent computed contract. | Verify actual specificity after Angular scoping and both route orders. Do not broaden Catalog selectors. Leave DiscoverySettings independent. |
| Group selectors · D07 | `appearance-settings.scss:32,146` group appearance and palette input overlays. `shell.scss:132,185` group category/back and sidebar/menu SVG geometry. | Same declarations and owner only. Verify intervening rules, pseudo-states and focus. Revert the grouping if matched order or pixels differ. |
| SCSS mixin | No new one warranted. Existing dark-theme mixin remains useful across system and explicit dark. | Introduce only for the same multi-rule structure needing independent scope. Inspect emitted CSS first. Similar flex rows across About and Dashboard do not qualify. |
| Pure function · D05 | Lazy CSV and enrichment comparison display. See typed boundary below. | No stateful service, global barrel or eager provider import. Stop on semantic drift. |
| Directive or local handler · B01 B05 D08 | Prefer explicit void cancel handlers invoking each owner's existing safe exit. Preserve local event boundaries in Catalog blur, CSV dragleave and LanguageSelector. | Do not merge the seven policies. Only revisit a directive for demonstrably identical event lifetime, focus return and teardown. No document-wide outside-click listener. |
| Presentation component · D03 D06 | Evaluate two independent small leaves below. | Preserve native host, local flex structure and route boundaries. Abandon either if consumers become harder to read or cost grows without sufficient benefit. |
| Composition · D01 D04 D09 D10 | Compose existing leaves. Align discard descriptions locally. Keep navigation, reset, drafts, outcomes and queues separate. | Avoid a universal button, modal, reset helper, icon registry or dependency. Keep `catalog-shared.scss` scoped in Catalog and WorkDetail. Measure matches for all five `sagas.scss` owners before moving any rules. |

### D05 · typed comparison formatter

**E1-11** targets `catalog-import.ts:427–450` and `work-enrichment.ts:399–418`. Candidate direct import from `catalog/comparison-value.ts`. Illustrative type contract only.

```ts
type ComparisonValue = string | number | string[] | PartialDate | null
declare function comparisonValue(
  field: string,
  value: ComparisonValue,
  mediaType: MediaType | null,
  i18n: I18n
): string
```

Read the language at call time. No cached strings or singleton state. Use generated types and existing `i18n/formats.ts` and `media-display.ts`. Keep the helper deterministic for the supplied translation context. Prefer a narrower translation interface only if existing functions already accept it.

| Input | Exact output obligation |
| --- | --- |
| Null, number, date | Em dash, locale formatNumber (including zero), formatCalendarDate retaining year/month/day precision. No invented components. |
| Array | Translate only genres through mediaLabel. Keep other strings, order, duplicates and empty arrays. Use the existing default Intl.ListFormat in the active language. No new sorting or punctuation. |
| Release state | With media context call publicationLabel exactly as today, preserving release grammar for six media types. With no context return raw value. Avoid adding format-specific arguments or widening casts beyond the existing release-state branch. |
| Format and other strings | Map format SERIES to serialPublicationFormat. Use mediaLabel for other format, demographic and source_material with raw fallback. Pass through titles, descriptions, creator strings and unfamiliar fields unchanged. Keep field-label functions separate. |
| CSV adapter | Accept `CsvField['current']` for current and proposed. Narrow non-null objects with a kind before calling the helper. Render variable via catalog.csvVariable or minutes with locale number and literal space + min. All other numbers, including a numeric CSV duration, keep their current lack of suffix. Pass row.input?.details.media_type or null. |
| Enrichment adapter | Accept ExternalFieldCode and `EnrichmentField['current']`. Numeric duration alone appends space + min after number formatting. Pass the current work type or null. Preserve unavailable/identical handling, checkbox defaults and complement modes outside the helper. |

Characterize each adapter before moving code. Include FR/EN, runtime switch, lists of zero/one/many, dates at all precisions, zero minutes, variable episodes, raw unknowns, absent context, film vs book and anime vs print SERIES. Compare exact Unicode including spaces, type-specific labels, screenshots and unchanged request decisions. Do not substitute external-display's sorted lists. If the common core needs workflow flags, keep differences in the adapters or narrow the extraction.

### D03 · optional compact identity

Only `sagas.html:298` and `work-picker.html:111` duplicate this exact fragment. Consider a lazy `catalog/compact-work-identity.ts` with required display input `work: Pick<Media,'id'|'input'|'shared_cover'>` and optional explicit `personal: CoverRef | null` default null. Render MediaPortrait, title, translated type and optional year. Sagas omits personal. WorkPicker passes its allowed personal cover. MediaPortrait keeps resolution and fallback. Never derive selection identity from the displayed media ID.

Keep position, navigation, row semantics, checkboxes, move/unlink actions, request keys and focus on the parent. Measure a single flex host with min-inline-size 0, the existing 2.5rem portrait and 0.15rem text gap. Scoped styles do not cross a new host. Do not assume a wrapper is free or hide it with display:contents. Test long titles, missing year, shared/personal precedence, missing images, keyboard and all three parent routes including collection picker. Benefit is one identity layout. No net simplification is proven for just two fragments. Retain both templates if host exceptions, cover plumbing or a new request outweigh it.

### D06 · optional native theme control

`app.html:21` and `shell.html:8` own the same action. Shell already reuses one template. Consider `app/quick-theme.ts` with selector `button[vaultQuickTheme]`, native type button, no extra wrapper, translated next-action aria-label and local SVG. Inject only I18n and ThemePreference. Read current state and call toggle once. No new preference store, emitted theme or duplicated click binding. Callers keep theme-toggle, icon-button and Shell theme-action. Retain the Shell tooltip via an opt-in host title if needed. Avoid forcing App's tooltip decision inside the leaf.

Compare all three mounts, settings/system transitions, locale changes, tooltip, keyboard Space/Enter, focus, SVG cascade and initial bytes. This is eager code. Share only if removing duplicated glyph and action logic yields simpler owners at acceptable measured cost. Otherwise keep Shell's existing template and App's local action.

### D04 · no new dialog abstraction

Match `catalog.html:1574` by associating the existing translated paragraph in `work-enrichment.html:307` with its own stable ID via aria-describedby. Keep title IDs distinct, Continue editing first, single resolution on dismissal, explicit rejection during saving, and local navigation guards. Test repeated leave, Escape, destruction and covers. A common service would take responsibility away from the only code that knows whether the draft has changed.

## Delivery and validation

Use one issue, branch and PR per increment in order, from updated main after each integration. Each launch requires a separate owner instruction. Branch patterns below apply to future issues. Characterization belongs in the PR it protects. Keep optional pilots out of required delivery if evidence is weak.

| Step and proposed branch | Scope and dependencies | Acceptance and review |
| --- | --- | --- |
| L12.5e.3a · `fix/125-ui-interactions` | B01–06, D04 and behavioral V02. WorkPicker, Catalog, Sagas, CollectionEditor, CatalogOrdering, WorkDetail, WorkCollections, WorkEnrichment, dialogs and regression fixtures. Start after #123 and owner instruction. Intentional focus, disabled controls and inline validation. | Apply the [matrix](ui-interactions.md). Compare E1 04–08, 19, 24 and E2 03–04, 07–08. Require independent review for write and draft risk. Check direct lazy routes and no additional eager helpers. |
| L12.5e.3b · `fix/127-ui-roles-contrast` | V01–09, D01–02. Global styles, CollectionEditor, Sagas, WorkDiscovery, DiscoverySettings, CSV and enrichment SCSS. Follow 3a focus/invalid states. Intentional color, sizing, emphasis and responsive changes only. | Compare E2 01–03, 05–06, 09–12, 16–18. Recheck all role states and contrast grid. Verify hidden radios, selection and labels. Apply the [enlarged-text exit checks](#enlarged-text-checks-for-l125e3b). Measure initial CSS and largest scoped style. Seek independent review if broad selector or responsive coupling changes. |
| L12.5e.3c · `fix/131-feedback-language` | F01–03 and B03 message ownership. Use 3a states and 3b roles. DiscoverySettings, WorkDiscovery, CatalogImport, PortableImport, parent/picker feedback, typed i18n and existing status leaves. Intentional copy and notice treatments. | E2 04, 13–15, E1 11–12, 18, 26–27, 30. One visible owner and announcement. Test language switch and all retry branches. Check eager translation imports. Independent review if any write permission, uncertain outcome or recovery path could change. |
| L12.5e.3d · `refactor/133-comparison-display` | D05 and D07 at constant rendering. Evaluate D03 and D06 as separate conditional experiments. Defer D08 and D09. Preserve D10 as a scope constraint. Freeze accepted 3b/3c outputs first. No intentional rendering change. | Exact strings, focus, actions, computed geometry and paired images for each affected consumer. Compare route graph and requests. Review independently if eager/lazy boundary or cover responsibility moves. Drop unsuccessful pilots without blocking D05. |
| L12.5e.4 · `chore/<id>-ui-convergence-review` | Reconcile every V, B, F and D entry, adopting agreed guidance only. Update technical overview, this reference, validation, regression register and separately approved agent guidance. | Consolidate historical sizes/themes, FR/EN pressure and cross-family states. Independent review of residual risks, loading and exceptions. No new native package solely for this review. L12.6 retains cumulative qualification. |

### Characterization and exit gates

- **3a.** Simulate delayed success, refusal, double activation, outstanding lookup, dismissal and stale profile or destroyed caller. Snapshot once. Prefer blocking Apply while the latest lookup is pending, then freeze search, selection and pagination during apply, including keyboard and event handlers. Ignore superseded results. Preserve replacement searches before apply. Test `change_saga.work_ids` and collection `entry_ids` with deliberately different work/entry IDs, expected personal context and exclusion scope. Reopen after confirmed refresh and assert exact rows, including unsubmitted choices. Separate write success from refresh failure. Never retry a confirmed write. Assert all seven idle cancels plus every guarded write, nested CSV and same-dialog swaps. Wait for actual comment value, criterion row and refreshed IDs, never a fixed sleep. Test first invalid, keyboard scroll, corrected value plus another invalid field and domain refusal. Check the pending picker count, footer position, single polite update, focus retention and refusal return at 320 px.
- **3b.** Exercise Collections create, Catalog collection append, Saga create and append, WorkDetail add. Check normal, hover, down, focus-visible and applicable disabled states under all ten palettes in both themes with computed color assertions. Include a neutral icon control and both provider hosts. For V09 verify actual computed Emerald ink, ordinary text pairs and visually distinct green in the rendered application across all ten palettes and both themes. Include both inclusion states, all tones, desktop and narrow backgrounds. Submit any material change to the accepted colors to the owner. Test labels at 320 and boundaries ±1 for changed rules, text zoom, forced colors, reduced motion, coarse pointer, sticky footer and reverse Tab. Keep ordinary text ≥4.5:1 without rounding up. Check markers separately.
- **3c.** Exercise status changes, retained results, pending vs unavailable, glyph plus visible account reason, backup cleanup vs coverage, CSV busy versus lost reply, canceled navigation and confirmed writes. Assert no duplicate request, obsolete message, secret or competing live region. Test direction of focus and translated copy in context.
- **Each future implementation.** Use current frontend scripts for targeted Angular tests, lint, format:check and production build. Use existing Playwright regression journeys for affected states. Measure focused changes first. Keep C4 initial warning/error at 500 kB/1 MB and component limits 10/12 kB. Reference 502,235 initial bytes, 8,005 Catalog component bytes and [C4 route controls](lot12-angular-loading.md#local-acceptance). Compare first, combined, repeat and offline route access if imports change. Inspect emitted scope and graph. Explain any growth and seek explicit acceptance, never raise budgets to hide it.
- **3d–4.** For transparent work compare before/after on the same toolchain against the immediately preceding accepted state. Investigate every difference including unstable historical cases. For intentional changes append ID, owner, rationale, baseline, candidate, states, measured difference, evidence and decision to [the regression register](lot12-regression.md). Keep historic images immutable. At 4 compare cumulative results with `v0.5.0` and intermediate accepted views. Every equivalent role must have a reference, ordinary and exceptional specimens, tested states and one owner. Require disposition of all 28 findings, documented exceptions with impact and owner approval, no unexplained loss of keyboard/touch access, unexpected visual drift or loading regression. Carry real Windows and physical Android checks to L12.6.

### L12.5e.4 · cross-application exit review

Closing the 28 findings alone is insufficient. Compare equivalent controls side by side, including unchanged consumers wherever they establish the reference or expose drift. Reuse verified evidence at unchanged revisions. Sample by risk across both themes, FR/EN and 1440 × 900, 390 × 844 and 320 × 740, adding boundary widths only for affected layouts.

| Family | Compare across owners | Check |
| --- | --- | --- |
| Buttons, icons and emphasis | Collections, Saga, WorkDetail | Native states, primary ink, destructive entry versus final action |
| Fields, selects, searches and filters | Creation, enrichment, preferences, Catalog | Density by role, parent cascade, wrapping and labels |
| Checks, radios and selection | WorkPicker, CSV, appearance | Keyboard, selected and disabled cues, retained count |
| Dialogs and confirmations | Collection, Saga, stacked CSV and draft exits | Cancel, topmost Escape, pending protection, entry and return focus |
| Messages, validation and waiting | Forms, provider accounts, backups and import | Visibility, one announcement, accurate consequence and retry |
| Badges, statuses and comparisons | CSV, enrichment, Library | Readable text on actual backgrounds, inclusion and domain distinctions |
| Cards, lists, work identity and covers | Dashboard, Catalog, Saga and picker | Long titles, personal precedence, placeholders and independent actions |
| Headings, navigation, spacing and fixed actions | Shell, lists, detail and import | Alignment, order, return context, unobscured content and focus |
| Responsive layout and touch | Narrow forms, menus, filters and footers | Rotation, zoom, target separation, sticky actions and access without hover |

Record each family’s reference, evidence, remaining exception and functional reason. Resolve or obtain explicit disposition for differences that disrupt learned behavior. Check for independently maintained equivalents and unnecessary overrides even when pixels match. Document the benefit of reuse or the reason to keep ownership local. Use focused repeatable checks in existing tooling, without a new framework or exhaustive product of states. Keep intentional changes and exact refactors separately traceable.

## Future agent guidance for separate approval

For L12.5e.4 only, subject to separate owner authorization, consider adding the following to AGENTS.md section 7. No configuration change is needed.

> Start with docs/ui-conventions.md. Identify the role and existing owner, reuse the closest working consumer and document any justified exception. Verify affected hosts, narrow layouts, focus and failure states. Separate intentional visual changes from transparent refactors and check loading boundaries when moving imports.

Prefer targeted assertions for role color pairs, control boxes, described errors, dialog transitions and single requests in the existing harness. Keep a small set of approved comparisons. Avoid raw CSS-value bans, snapshotting every permutation, new tooling or extraction based on a repetition count alone.

## Internal independent counter-review

The read-only Reviewer (GPT-6.1 Terra, medium) recommended approval with reservations. The targeted review found no material issue in the mapping of decisions, dialog and feedback ownership, focus, contrast targets, responsive rules, D03–D07 stop conditions or lazy-loading gates. It did not independently repeat the color measurements, inspect every consumer or verify packages. The coordinator cross-checked the ratios separately in Python and owns extraction checks. This review preceded the external assessment and Emerald choice. Native behavior remains for L12.6. No general extraction follows from this recommendation.

## Accepted scope of L12.5e.3c

P06 and P07 govern feedback and terminology. The [#125 A05 follow-up](validation.md#follow-up-after-external-review) adds bilingual help for valid partial dates with unchanged validation. [C04–C06](validation.md#feedback-and-language-131) cover these presentation decisions and B03 ownership.

The owner separately authorized two functional exceptions. A01 retires an uncertain portable preview. A02 recovers personal membership through reads alone and protects valid unsaved progress on uncertain removal. The subsequent exit decision applies only while that uncertainty and draft coexist. See [C01–C03 and recovery rules](ui-interactions.md#operation-outcomes-and-recovery). These exceptions leave other retry policies, persistence and IPC unchanged. C07 keeps A01 and A02 in separate commits with their own tests. Track cumulative initial and deferred size at L12.5e.4.

## Enlarged text checks for L12.5e.3b

R03 accepts the observed L12.5e.3a limit at 320 px and 200% root text size. The owner accepted the [3b results](validation.md#visual-roles-and-contrast-127) in both languages and themes. Retain these checks for subsequent changes. Check title and action word breaks, isolated characters and stranded punctuation. Ensure confirmations have usable width, actions remain discoverable and reachable by scrolling, and the focus indicator stays visible. Verify keyboard and touch traversal. Keep the requested text size and touch targets. Let controls wrap when necessary. Include the Collection and Saga confirmations in the final destructive treatment, with a solid red final action. Device qualification remains in L12.6. See [R01 and R03](validation.md#final-acceptance-of-125).

## Reuse decisions #133

[Final local owner acceptance](validation.md#angular-reuse-133) supersedes the exploratory options above for this increment. See [measurements](lot12-angular-loading.md#comparison-display-133) and [paired regression evidence](lot12-regression.md#comparison-display-133).

| Family | Accepted boundary and trade-off |
| --- | --- |
| R01 · D05 | Two lazy adapters directly import the pure typed function `comparisonValue` with a field, narrowed value, nullable media type and live I18n. Preserve date precision, localized numbers, list order and duplicates, raw unknowns and type-specific publication grammar. CSV keeps episode objects and unsuffixed numbers. Only enrichment adds minutes to numeric duration. Labels, diagnostics, selection, validation and writes stay local. The first comparison route requests one extra shared file. |
| R02 · D07 | Group two radio overlays in AppearanceSettings and four SVG selectors in Shell. The moved rules cross no competing input or SVG declaration. Selector lists preserve individual specificity, cascade, pseudo-states, responsive rules and encapsulation. Keep the settings trigger separate and preserve `sagas.scss` and `catalog-shared.scss`. |
| R03 · D03 | Drop the two-input flex component. The picker now uses a grid below 13rem. Its label must position the copy across both columns beneath the portrait and checkbox. At 320 px and 200% text the test title width allocation fell from 169.25 to 7.65625 CSS px and the first row grew from 778.28125 to 4250.375 px. The new Angular host broke 16 of 60 pairs. Coordinating grids across the parent and child adds complexity for two fragments. Simulated cover reads matched in order and content, including authorized personal precedence and shared-only Saga links. Revisit only if another consumer or structural change justifies a new design. Keep separate templates and the existing MediaPortrait, personal cover scope, keys and actions. WorkCollections also uses the shared copy style. |
| R04 · D06 | One native button component for two templates and three mounts owns the SVG, type, next action and single click. App and Shell bind the dynamically translated action exposed through `exportAs` as the accessible name. Only Shell provides a tooltip. Reject the first host-only label because ESLint could not verify button content. Preserve focus and one activation without a wrapper, extra shared state or duplicate events. Follow the [QuickTheme convention](ui-conventions.md#commands). The explicit binding needs a template reference and no option input or lint exception. Shell still initializes the palette before conditional rendering. |

**R06.** Defer shared post-write association recovery and focus restoration after operations. A common rule could reduce future drift, but pending writes, generations and surviving owners differ. Keep them local. CSV already reuses external field labels. Defer grouping the settings trigger because it shares dimensions alone. Its SVG stroke and flex rules remain local. D01, D02, D04 and D10 remain in force. D08 and D09 stay deferred.

## L12.5e delivery outcome

The [final local acceptance](lot12-ui-convergence-review.md#final-local-acceptance) covers #135 and the full L12.5e sequence. Keep the reuse decisions, local interaction owners and approved AGENTS.md guidance. [PR #136](https://github.com/Syht/vault-app/pull/136) integrated the accepted tree at `3875eab` (identical to `69c5d97`), closed #135 and completed L12.5e. Device qualification belongs to L12.6b.

## L12.5f.4 design decisions

The owner accepted [#137 locally](validation.md#illustrations-and-work-shortcuts-137) after external review. Integration remains pending. These decisions apply to the illustration increment and preserve the L12.5e baseline above.

| Decision | Accepted design |
| --- | --- |
| R01 | Keep the four [page assignments](ui-conventions.md#commands) at 100%, including the Milky Way. Distant Lands appears on the Collections list and inside an open collection. Preserve the tested composition, responsive framing and right fade, including the quieter mobile lake. |
| R02 | Keep Night Mobile and its original shelf, plus the 200 px Wind Map. Both default to 50% relative strength. The sidebar adapts to available height and opaque content may cover part of the corner. |
| R03 | Keep the two installation-wide [intensity controls](ui-interactions.md#illustration-intensities) and their independent reset. |
| R04 | Retain the current reset labels and behavior in #137. The [next increment](lot12-technical-plan.md#approved-increments) owns the bilingual wording change. |
| R05 | Keep the icon-only plus in the five verified work contexts. The 20 simulated activations preserved the intended destinations and navigation context. Creation, personal addition and other actions retain their distinct meanings. |

See [validation and retention](validation.md#illustrations-and-work-shortcuts-137) for the R06 evidence limits and R07 delivery plan.
