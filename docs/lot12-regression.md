# Vault 0.5.0 regression reference

[L12.2a · #104](https://github.com/Syht/vault-app/issues/104) follows [PR #103](https://github.com/Syht/vault-app/pull/103). This records the baseline for the [Lot 12 protocol](validation.md#lot-12-regression-protocol). The owner accepted L12.2a at `36e903b` **5/5**, including coverage and the documented limits. The original matrix and findings below describe the pre-change baseline. See [L12.2b](#l122b-differences) for the separate candidate record.

## Scope and evidence

All original cases use `v0.5.0` at `f3e4aa18f23893f0678c011f3993c96e2ba79d7e`. The test tools are on `feature/104-regression-baseline-and-validation` based on `2d8ae06914ecef5e26a0245e86604fee24b4762f`. Only documentation changed between the two commits. The second capture is an independent replay of the same original. The L12.2a baseline contains no application changes.

- **Visual cases** below run on Windows in headless Chromium against the tag's production Angular assets with simulated IPC. Every ID maps to six `visual/<ID>-<width>-<theme>.png` files and entries in `visual/index.json`. The index records route, theme, language, palette, viewport, document size, scroll, focused element, control rectangles, client and scroll widths, position and disabled state. Geometry is measured at viewport size even for full-page PNGs.
- **Fixture scope** starts a fresh browser context per journey, width and theme. Unless indicated otherwise Camille Martin is active, Alex Morgan is inactive and the six-type catalog comes from [catalog-fixture.mjs](../frontend/screenshots/catalog-fixture.mjs). Generated landscapes include a distinct personal book cover. The shell uses the portability fixture. Relationships and CSV use French, other journeys English. Navigation within a loaded page retains simulated mutations. A full navigation rebuilds fixture state. No browser case writes SQLite or contacts a provider.
- **Functional cases** use Angular tests, simulated browser interactions or the real Rust core as indicated. The populated SQLite and portable fixtures have their own synthetic identities. They are independent of the UI examples. The [capture journeys](../frontend/screenshots/regression.mjs) contain the exact actions and assertions. Expected outcomes also include the recorded view and geometry, even when a test makes no explicit assertion about a label.
- **Candidate record** for every replay must name the candidate commit and any working diff, groups and IDs, environment, commands, actual result, evidence directory, intended differences and owner disposition. Preserve each run separately. Missing checks, unexpected failures and unexplained deltas block the affected scope. At L12.6 run the entire matrix directly against the original and reconcile cumulative changes.

## Original coverage and remaining gaps

Unless qualified, source locations below are relative to `frontend/src/app` and `crates/vault-core/src/profiles`. The inventory describes risk coverage, not line coverage. The visual matrix and the two new Rust cases extend the original tests.

| Domain | Existing protection exercised | Added protection and remaining risk |
| --- | --- | --- |
| R1 | `app.spec.ts`, `shell.spec.ts`, `dashboard.spec.ts`, `theme-preference.spec.ts` and `tests.rs` cover first profile, stale selection, language, appearance, menu, totals and persisted active profile. | Welcome, general settings, empty and populated Dashboard plus restart in the data replay. Cold offline launch and real OS preferences still need native checks. |
| R2 | `catalog/catalog.spec.ts` covers route criteria, delayed genres, debouncing, clearing on failure and paging. `tests/foundation_tests.rs` covers SQL ordering and filters. `catalog/store.rs` in core covers random offsets. | Paired list/grid captures, sort draft, page changes, single pending draw and exact return. Simulated sorting cannot establish SQL order. Keep real filters, random and filtered export tests together. |
| R3 | `routes.spec.ts`, `catalog/catalog.spec.ts` and `tests/identity_tests.rs` cover failed edit load, contributor order, dirty navigation guards, identity and dormant progress. | Three origins, deep link, focus, cancellation, removed fields and reuse. Extend pending write, profile switch and draft cases before extracting routed detail. |
| R4 | `catalog/library-tracking.spec.ts`, `tests.rs` and `tests/foundation_tests.rs` cover status, independent updates, membership lifecycle, progress, ratings and comments. | Keyboard rating, comment cancellation, shared film with different ratings, covers and comments on restart. Native input, interrupted save and IME behavior remain risks. |
| R5 | `catalog/work-discovery.spec.ts`, `catalog/catalog.spec.ts`, cover specs, `tests/external_tests.rs` and `tests/cover_tests.rs` cover stale results, outages, staged cover replacement, enrichment, rights and attribution. | Local and external selection, credits, cover precedence, keyboard radio focus and measured overflow. No live service or native picker qualification. |
| R6 | Genre and contributor tests in `catalog/catalog.spec.ts` and real saga, collection and ordering tests in `tests/foundation_tests.rs`. Existing scripts exercise selected themes, sizes and modal actions. | Paired hover, focus, homonym, destructive confirmation and nested dismissals. Keep touch, long labels, locked controls and each shared consumer in scope when updating #100 and #101. |
| R7 | `tests/csv_import_tests.rs`, `csv_catalog_capture_uses_filters_without_ui_pagination` and `frontend/screenshots/csv-import.mjs` cover transfer, enrichment, homonyms, duplicates and rollback. | Nested templates, review decisions, sticky footer, success, filtered export and Busy loss. The simulated refusal cannot distinguish native token consumption. Add timed backup overlap, late Busy, expired token and double submission before D1. |
| R8 | `tests.rs` and `tests/portability_tests.rs` cover schema rejection, lock recovery, legacy backups, safety publication, rollback and pruning. | A fixed original DB and backup now survive cross-revision replay. Recovery, preview and settings use simulated IPC. Native daily scheduling, interruption and cross-device transfer remain separate checks. |

## Visual scenario matrix

Each row names the group used for targeted replay. Unless a mutation is stated, the action must leave catalog and personal data unchanged. Mutations here are simulated only.

| ID | Group and starting point | Action and expected result |
| --- | --- | --- |
| R1-01 | shell · empty installation | Open Welcome. Profile creation and import are available. |
| R1-02 | shell · Profiles with Camille | Open Settings, General via the mobile menu where collapsed. Show language and appearance controls without changing preferences. |
| R1-03 | dashboard · populated | Open Dashboard. Recent titles include season 2 episode 4, covers, totals and navigation. |
| R1-04 | empty · no entries | Open Dashboard. Show the empty library invitation without invented progress. |
| R2-01 | lists · Catalog with 70 extra works | Select grid. Show cards and page controls with shared metadata. |
| R2-02 | lists · same catalog | Switch to list. Preserve the first work and adapt page capacity. |
| R2-03 | lists · Catalog title UnknownXYZ | Show no results, zero cards and disabled draw. |
| R2-04 | lists · Library with tracking | Select grid. Show only memberships with personal ratings and progress. |
| R2-05 | lists · same library | Switch to list. Keep the same works and personal indicators. |
| R2-06 | lists · Library after rating | Expand filters where necessary. Choose Action. Query contains `genre=ACTION` and displays the resulting subset. |
| R2-07 | lists · populated Catalog list | Next page changes the first ID. Capture the bottom controls. Previous restores the first ID. |
| R2-08 | relationships · Catalog | Open Sort. Add release date then title. Show two ordered criteria. Apply displays active chips in the catalog scope. |
| R2-09 | draw · Library filtered to two in-progress works | Trigger by keyboard. Hold IPC pending. Disable the draw, ignore a second click and send one filtered request. |
| R2-10 | draw · chosen last matching work | Focus detail heading. Browser Back on narrow widths or the Library link on desktop restores URL, IDs, order and draw focus. |
| R3-01 | lists · Catalog filtered to science fiction | Enter on first card. Focus detail heading. Back restores genre and focus to the originating work. |
| R3-02 | lists · Library book | Open A Map of Distant Shores. Show personal cover, tracking and 8.5 rating before the change. |
| R3-03 | coversAndEditing · manga edit by ID | Select one-shot and save. Review removal of chapters and volumes before any write. |
| R3-04 | discovery · manual Dune with upcoming year 2000 | Warn about past start, review matching title, reuse Dune without creating a duplicate. |
| R3-05 | relationships · À regarder avec des amis | Open Les Archives des marées. Two memberships and existing comment are visible. Return to the same collection after R4-02. |
| R4-01 | lists · R3-02 | ArrowRight changes 8.5 to 9.0. Preserve rating focus and surrounding tracking controls. |
| R4-02 | relationships · R3-05 | Replace comment draft in dialog. Cancel preserves the original and discards the draft. |
| R5-01 | coversAndEditing · direct Library book URL | Open personal options over the 360 px wide cover. Escape hides Replace. Editing exposes the 240 px wide shared image instead. |
| R5-02 | coversAndEditing · after cancelling edit | Remove the personal cover. The shared image becomes visible on the same detail. |
| R5-03 | discovery · Catalog creation | Search Dune locally. Find the existing book and author. Record the measured B1 overflow. |
| R5-04 | discovery · new Dune search | Search online and expand result filters. Show local Dune and Open Library results together. B1 applies. |
| R5-05 | discovery · Dune Messiah | Select edition OL27071040M and preview. Add to library is selected by default. Change publication status to complete. |
| R5-06 | discovery · confirmed preview | Create and show Dune Messiah with the Sources region. |
| R5-07 | discovery · R5-03 | Right arrow selects Film with visible focus and no local match. Left arrow restores Book. B1 applies. |
| R6-01 | coversAndEditing · edit Library book | Focus Remove Maya Lowell and hover first genre removal. Show distinct contributor and genre controls. Cancel leaves both intact. |
| R6-02 | relationships · Collections | Open À regarder avec des amis. Two cards remain while hovering the collection removal button. |
| R6-03 | relationships · same collection | Manage and request deletion. Cancel the confirmation, then the editor. Collection and both memberships remain. |
| R6-04 | relationships · Catalog book La Carte des rivages lointains | Show two linked sagas. Hover unlink without navigating or deleting. Original appearance is distinct from the #100 target. |
| R6-05 | relationships · same work | Open association. Search Veilleurs du large. Existing homonym and explicit creation are distinct. See A2 below for separator probes. |
| R7-01 | csv · Catalog CSV menu | Open Book template over the selector. Escape closes only the preview, then the selector. |
| R7-02 | csv · import catalogue-partage.csv | Four rows, three requiring decisions. Footer is sticky. |
| R7-03 | csv · after excluding unresolved rows | Continue to confirmation for exactly one work. No earlier application. |
| R7-04 | csv · apply confirmation | Send one decision. Display one imported row. |
| R7-05 | csv · fresh import, same exclusions | Simulate Busy at apply. The tag displays an error, returns to file selection and loses review choices. Known D1 defect. |
| R7-06 | csv · Catalog filtered to Archive | Filtered export is enabled and passes the title criterion to simulated IPC. |
| R8-01 | shell · empty Welcome | Activate import with Enter. Empty-installation preview disables profile creation. Cancel returns focus to Import. |
| R8-02 | shell · corrupt database recovery | Preview recovery. Restore stays disabled until typing VAULT. No restore is submitted here. |
| R8-03 | shell · Settings, portability | Inspect the first local backup, focus preview heading and cancel back to the same button. |

## Complementary functional and data cases

These IDs have no separate image requirement. For cases using existing tests, follow the named suite and assertions on the original and the affected revision. The archived logs and corresponding test sources establish the original results.

| ID | Input and action | Expected result and evidence |
| --- | --- | --- |
| R1-11 | Welcome with no profiles, submit a first name, then select another profile and restart | Selection completes before navigation. Active identity survives reopening. See `app.spec.ts`, `persists_profiles_and_last_selection_in_a_real_file`. |
| R1-12 | Change language with invalid draft, change theme from either header, dismiss settings | Draft and translated error survive. Theme is global. Escape closes the drawer. See app, theme and shell specs. |
| R2-11 | Use scoped sort and filters with records outside the first page, then draw and return | SQL filters before paging, includes matching rows on other pages and preserves separate profile sort scopes. Browser restores criteria, layout and scroll. See foundation tests, `catalog/store.rs` random tests and `random` browser suite. |
| R3-11 | Enter each type, change dates, format or eligible fields, decline a dirty navigation, retry identity confirmation | Incompatible inputs fail without writes. Preserve drafts and dormant progress. Never reuse consumed review. See core `catalog/tests.rs`, `tests/identity_tests.rs` and catalog spec. See the A2 matrix below for publication eligibility. |
| R3-12 | Change profile during add or external review | Ignore pending response or suspend reuse, never associate the work to the new context. See `catalog/catalog.spec.ts`. |
| R4-11 | Add shared work, queue distinct tracking updates, delete library entry | Preserve unrelated fields, recompute shared average and remove only that entry’s personal state. See `tests.rs` and `tests/foundation_tests.rs`. |
| R4-12 | Save a series progress change, fail a pending write and retry | Apply only confirmed tracking changes and expose errors. See `library-tracking.spec.ts` and `tracking_uses_type_specific_positions_and_keeps_fields_independent`. |
| R5-11 | Provider outage or stale preview, replace a pending automatic image with a file | Local search and manual fallback remain available. No stale cover is saved. Retain draft on refresh. See catalog, cover and discovery specs. |
| R5-12 | Enrich selected fields with verified source and cover, then reject changed provider rights | Keep historical credit and untouched fields. Invalid rights leave DB unchanged. See `tests/external_tests.rs` and `tests/cover_tests.rs`. |
| R6-11 | Compare accented decomposed name, tab, U+0085 and U+FEFF, then review identical saga names | Rust collapses U+0085 and retains U+FEFF, with lowercase NFC. The original UI does the reverse for these separators. See new `saga_matching_keeps_rust_whitespace_and_nfc_semantics` and the R6-05 journey. |
| R6-12 | Reorder a saga with a failing update, delete another saga or remove a collection member | Roll back failed reorder. Unlink without deleting shared works. See foundation tests. |
| R7-11 | Drop mixed CSV, resolve cross-page duplicates and toggle selective enrichment | Exclusions recompute earlier conflicts, field choices survive action changes and duplicate references block until resolved. See `csv-import followup` on desktop. |
| R7-12 | Export filtered results, reimport six types with saga order and attribution, introduce late reference conflict | Whole filtered selection independent of pagination. No transfer of personal state. Preserve existing library and historical credit. Roll back entire conflicting batch. See core CSV tests and `tests/csv_import_tests.rs`. |
| R8-11 | Open a disposable copy of the original populated file twice | Schema 11 on input, no reset, Beta remains active, original data and both JPEGs preserved. |
| R8-12 | Prepare original v2, preview and restore to a fresh installation, reopen twice and re-export | Empty destination confirmation, no automatic active profile, same logical dataset and JPEGs after restoration. Both paths check integrity and foreign keys. |
| R8-13 | Hold external write lock, invalidate preview, fail safety publication and fail mid-replacement | Surface Busy and recover. Reject stale preview. Preserve destination on failure and recover previous data from safety copy where published. See `maps_external_write_lock_to_busy_and_recovers` and portability tests. |

### Data oracle

The original tag's `fixture` in [portability_tests.rs](../crates/vault-core/src/profiles/tests/portability_tests.rs) creates the six works, profiles, shared saga order, source, library, personal data and sort keys. A separate export-only test appended in a second isolated tag copy selects Beta, adds Alpha to the same film with a different comment and rating, adds the comic to Beta's collection and makes the personal JPEG distinct. The original implementation creates the database and writes the backup using `PortableSnapshot`. The archive retains that helper and the exact pair. Regeneration would produce new UUIDs and timestamps.

- `data/vault.sqlite3` (217,088 bytes) and `data/portable.vault` (6,927 bytes) contain one book, film, series, anime, manga and comic. Alpha has an in-progress film, 8 half-points and “Alpha only”. Beta has the same film finished, 15 half-points and a two-line comment, plus a standalone comic retaining dormant volume 3.
- Two Homonym sagas include one empty and one ordered Comics → Book → Film. Each profile has an À revoir collection, empty for Alpha and containing both entries for Beta. Collection membership is a set. Beta's catalog sort is descending title, Library sort descending personal rating then ascending film director. The film has a TMDB reference, modified title attribution and credited shared image. See `data/logical.json` for independent SQL readings.
- `replay_frozen_database_and_portable_backup` compares each recaptured dataset and each prepared re-export against the original v2 dataset including foundation metadata. It compares stored JPEG bytes directly to the copied database. It checks the input schema independently and compares opened versions with a fresh current database. Installation preferences, active selection and credentials are outside portable data. An equivalent logical re-export need not have identical archive bytes.

## Results and known failures

- Checked all 295 source blobs against the Git tree, including the second extraction up to its appended export test. The locked production build succeeded with pre-existing warnings for the initial bundle (765.97 kB against 500 kB) and `catalog.scss` (11.22 kB against 10 kB). npm reported a deprecated transitive resolver and four blocked install scripts. No dependencies or settings changed.
- Original Angular tests passed, 158 in 16 files. Rust release core passed 179 tests, including the 177 existing cases and both additions on unchanged application sources with the opt-in fixture supplied. Cargo formatting, core release Clippy with test targets and warnings denied, and Prettier on the five screenshot files passed. The focused read-only review identified a future schema-version false alarm. The replay now checks version 11 on input and the fresh installation's schema after open. The final Rust run includes this adjustment.
- Original Playwright `random`, `csv-import followup` and `portability` passed. Original `discovery` failed at `discovery.mjs:24` on desktop results. Original `sagas` stopped at `sagas.mjs:147` expecting two `.work-saga-chip` elements. The tag uses `.work-saga-list li.compact-chip`. R6-04 independently finds both actual entries. Later steps in those two old scripts remain unverified. Neither original assertion was removed. Reconcile the stale test selector when taking up #100.
- The four Windows suites with stale 7/9 schema checks remain blocked per the [audit](lot12-technical-audit.md). No E1 repair, E2 handover work, B1 fix, new Tauri suite run, CI, native package, Windows acceptance or physical Android qualification is claimed here. The real database checks use the Rust core on Windows. The browser does not validate Tauri transport, the system picker, WebView2 or Android.
- **No intended application difference in L12.2a.** R5-03, R5-04 and R5-07 are the only cases with document overflow, 18 configurations in total. Actual widths are 2037, 642 and 525 px at 1440, 390 and 320 px in both themes. For B1 separately record each affected case, including full-page width and hidden radio bounds, and verify visible keyboard focus and ordinary fields. Preserve the failing original assertion and rerun its entire journey. Unrelated differences block acceptance.
- R7-05 records D1 without demonstrating a real overlap. R6-11 records A2. Expected changes must be documented before those corrections. Keep the approved #100 and #101 design images in the separate L12.1 archive. They are future targets, never substitutes for the tag. No automatic update or approval of different output is allowed.

### Comparator qualification

All six configurations use Chromium 160.0.8195.19 with Playwright 1.66.0 on Windows 11 build 26300, system UI fonts, Node 26.15.0, npm 12.2.3 and Rust 1.100.1 MSVC. Use 1440 × 900, 390 × 844 and 320 × 740 at DPR 1 in light and dark, indigo, browser locale en-US, UTC at 2026-12-19 12:00, reduced motion, animations disabled, hidden caret and a mouse at the origin except named hovers. Narrow captures use the same mouse input model to expose B1. The original random suite also exercises simulated touch. Record OS, browser and font changes before attributing differences to the application.

1. Exploratory pairs differed in 39 and 43 images. Diagnostics showed small edge changes, a 97 px scroll shift on provider review and desktop page sizes changing during the 180 ms resize delay. Software rendering alone did not remove the variability. Use sRGB, no GPU or partial rasterization, one raster thread, explicit list settling, local search results after debounce and heading focus before resetting provider review scroll. Wait for fonts, decoded images and layout. After those controls one pair still showed “Searching” instead of “No results” at R5-07 despite equal geometry. Require the exact empty result and two consecutive identical frames within a bounded capture. Frame selection never reads the reference.
2. Final independent tag runs A and B matched on **252 of 252** PNGs byte-for-byte, with zero changed pixels and identical recorded state. An additional targeted capture of `discovery lists relationships` matched **138 of 138**. Each comparison checks the declared image inventory, browser, clock, dimensions, decoded pixels and indexed state. There is no tolerance, mask or ignored region.
3. On a disposable copy of `empty`, inverting one red channel at (5, 5) in R1-04 at 320 light produced exactly one changed pixel. Incrementing only document width for 390 dark yielded zero changed pixels and failed geometry. Four untouched pairs passed. Exit status was 1. A subset passed as the whole matrix and a request to reuse the original run name each failed with exit 1. The archived probe includes the one-pixel difference image.
4. Saved results are evidence of repeatability in this environment. Pixel equality cannot detect unexercised behavior. Compare geometry, dialogs, focus, clipping, target sizes, sticky controls and shared consumers as well. If a capture becomes unstable, diagnose with two new original runs and retain any anomalous result. Never loosen thresholds or regenerate a reference to clear a failure.

## Replay

Keep the separate, Git-ignored, read-only set `.agent/native-validation/lot12-evidence/regression-v0.5.0/` through **L12.6 acceptance**, including after integration. The 355 manifest entries cover the production assets, fixtures, original images, scenario definitions, tool sources, environment, logs, repeat hashes and comparison reports. `RUN.md` explains the original export and negative probe. `checks/stable.json`, `checks/targeted.json` and `checks/probe.json` record the final comparisons. The [L12.1 archive](lot12-measurements.md#evidence-retention) retains its own 43 verified entries. Neither set is recoverable from a clone alone. Read-only attributes protect against accidental writes. The pinned digest detects changes.

Run from repository root in PowerShell. Verify before every use and before cleanup. If anything is missing or changed, stop and recover from verified originals.

```powershell
$ErrorActionPreference = 'Stop'
$ref = (Resolve-Path '.agent/native-validation/lot12-evidence/regression-v0.5.0').Path
$manifest = Join-Path $ref 'SHA256SUMS.txt'
if ((Get-FileHash -LiteralPath $manifest).Hash -ne 'c9a00ce5b694ce83234250ea35cfccdeb9e8783fab3a2cb89a71c8836cc9d46b') {
  throw 'Unexpected reference manifest'
}
foreach ($line in Get-Content -LiteralPath $manifest) {
  $sha, $name = $line -split '  ', 2
  if ((Get-FileHash -LiteralPath (Join-Path $ref $name)).Hash -ne $sha) {
    throw "Reference mismatch in $name"
  }
}
```

For the data replay the test reads the originals and operates on disposable storage. The test is opt-in because the original pair stays local. A normal green suite alone does not count as a replay.

```powershell
$env:VAULT_REGRESSION_DIR = Join-Path $ref 'data'
$test = 'profiles::tests::portability_tests::replay_frozen_database_and_portable_backup'
try {
  $log = cargo test --locked --release -p vault-core $test -- --exact --ignored
  $log
  if ($LASTEXITCODE -or $log -notcontains "test $test ... ok" -or
      -not ($log -match '^test result: ok\. 1 passed;')) { throw 'Missing or failed data replay' }
} finally {
  Remove-Item Env:VAULT_REGRESSION_DIR
}
```

For an independent original capture use the verified `browser` directory as `VAULT_SCREENSHOT_ASSETS` with the frozen tooling and tag CSP. It was built from `git archive v0.5.0` with `npm --prefix frontend ci --offline --no-audit --no-fund` and `npm --prefix frontend run build`. Match the installed Chromium and fonts recorded in `visual/index.json` and `provenance/fonts.txt`. For an actual candidate use its own fresh production build. Clear any asset override first so the comparison cannot silently target the old build.

```powershell
Remove-Item Env:VAULT_SCREENSHOT_ASSETS -ErrorAction SilentlyContinue
npm --prefix frontend run build
if ($LASTEXITCODE) { throw 'Candidate build failed' }
$run = 'candidate-' + (Get-Date -Format yyyyMMdd-HHmmss)
$groups = @()
node frontend/screenshots/capture.mjs regression $run @groups
if ($LASTEXITCODE) { throw 'Incomplete capture' }
$actual = ".agent/screenshots/regression/$run"
node frontend/screenshots/compare.mjs "$ref/visual" $actual "$actual-diff" @groups
if ($LASTEXITCODE) { throw 'Review differences or comparison failure' }
```

For a targeted pass set `$groups` to the same explicit names for both commands, for example `@('discovery', 'lists', 'relationships')`. All groups are `shell`, `dashboard`, `empty`, `lists`, `draw`, `coversAndEditing`, `discovery`, `relationships` and `csv`. Leave the array empty for the full L12.6 comparison. Use fresh output names. A failed journey leaves no complete index. A successful comparison writes `results.json`. Pixel differences also produce a magenta difference PNG. For geometry-only differences compare the two indexed states. Preserve the candidate, logs and differences for review. Never copy a candidate into the reference directory.

Use `npm --prefix frontend run test -- --watch=false` and `cargo test --locked --release -p vault-core` for the complementary suites. For the existing browser checks use `node frontend/screenshots/capture.mjs` followed by `random`, `csv-import followup`, `portability`, `sagas` or `discovery` separately. Run these with current assets in isolated storage. Before changing the harness for an approved correction, retain the original expectation and document the new case-specific assertion, observed difference and disposition separately. No development manual recipe is required for unchanged application code. Integrated Windows and physical Android checks including offline restart and transfer remain due in L12.6.

## L12.2b differences

Recorded before editing application styles on `36e903b` for B1 in #104. Each row covers 1440 × 900, 390 × 844 and 320 × 740 in both themes. Only the six visually hidden type radios may lose the dimensions of ordinary inputs. Document width must fall from 2037 / 642 / 525 to 1440 / 390 / 320 CSS px respectively. Preserve all visible content at the original viewport, the radio group semantics and normal control dimensions.

| Case | Expected difference and reason |
| --- | --- |
| R5-03 | Local book result. Remove the horizontal scroll range caused by the hidden radios. Title field, provider selector, local result and visible type labels stay in place. |
| R5-04 | Expanded online filters. Remove the overflow and the extra right-hand strip in the full-page PNG. Keep the local work, provider cards and filter fields unchanged. |
| R5-07 | Film selected with ArrowRight. Reduce only the hidden inputs and document width. Keep the selected label and visible keyboard outline. ArrowLeft must still return to Book. |

No other change is expected. Review any extra differences individually. Keep the original assertion in the Discovery suite and both original archives.

### Observed on the L12.2b candidate

Windows, production Angular assets, Playwright 1.66.0 with headless Chromium 160.0.8195.19, same simulated IPC, clock and capture settings as the original. Candidate `36e903b` plus the #104 working diff. The only application edit excludes `.visually-hidden` from the ordinary catalog input selector in [styles.scss](../frontend/src/styles.scss). The six absolutely positioned radios previously inherited viewport width and a 44 px minimum height. They now occupy 1 × 1 px at unchanged origins. No overflow masking, markup change, tolerance or reference update.

Ran the full capture and comparison commands above with `$run = 'b1'` and all nine groups. The strict comparison returned **1** for exactly the 18 declared differences. The other **234/252** pairs matched in pixels and recorded state. Checked every changed control, document size, focus and PNG extent against the ledger. Both themes gave the same result at each size.

| ID | Observed in each theme at 1440 / 390 / 320 | Owner disposition |
| --- | --- | --- |
| R5-03 | Document 2037 → 1440 / 642 → 390 / 525 → 320. Six radio boxes corrected. Viewport PNGs identical. | Accepted in L12.2b for all six configurations |
| R5-04 | Same document and radio corrections. Only the excess 597 / 252 / 205 px on the right disappeared from the full page. The removed areas account for all 545061 / 262332 / 213405 differing pixels respectively. | Accepted in L12.2b for all six configurations |
| R5-07 | Same document and radio corrections, including the focused input rectangle. Unchanged label, visible outline and viewport pixels. Keyboard selection and return passed. | Accepted in L12.2b for all six configurations |

The owner accepted L12.2b **6/6** without reservations, including all 18 intentional differences and the 234 unchanged comparisons. Retain the original expectations for cumulative comparison in L12.6.

The original `discovery` journey completed on both original sizes, then passed with the additional compact size and radio assertions through TMDB attribution in all six configurations (156 distinct images). The `covers` and `appearance` journeys also passed, including ordinary cover controls and theme choices. R2 lists, R3 editing, R4 tracking and the other shared consumers in the full matrix showed no unexpected differences. These browser runs use simulated IPC.

Local evidence under `.agent/native-validation/lot12-evidence/104-l12.2b/` contains `b1/`, `b1-diff/`, `deltas.tsv` and validation logs. Compare with the original `regression-v0.5.0/visual/`. Review boards are under `.agent/screenshots/L12.2b/`. Retain the candidate evidence separately through L12.6 acceptance and keep comparing against the original tag. See [Windows and data results](validation.md#l122b-candidate-104).

## L12.3a intended differences

Recorded on `079c1dd` before application edits for [#106](https://github.com/Syht/vault-app/issues/106). The three B1 differences above remain separate. Use the original reference at all three widths and in both themes. Browser cases simulate IPC.

| Case | Expected change | Disposition |
| --- | --- | --- |
| R7-05 · confirmed temporary refusal | The original generic Busy simulation loses the review. Exercise a confirmed reusable refusal separately. Stay on confirmation with the file, decisions, exclusions and counts intact. Announce the temporary condition inline with a manual retry, with no automatic submission. Check return to the same review page and filters. | Accepted in all six configurations |
| R7-05 · generic Busy or uncertain response | Retain the original generic Busy test as a non-retryable case. Require a fresh review after a consumed preview. For ambiguous outcomes explain the need to check current data before another write. Remove any unsupported claim that the batch was rolled back. | Accepted separately, including the uncertain-result message |

Keep the successful, unblocked path and all unrelated screens unchanged. Expose both messages in English and French. Verify focus, visible actions and overflow. Compare the new state separately from the original failure screen.

The owner accepted D1 **6/6**, including the six R7-05 differences and vertical scrolling at 320 px. The existing wrap in the French review step label is outside D1.

### D1 characterization before application changes

- [CatalogImport](../frontend/src/app/catalog/catalog-import.ts) holds the review and decisions. [CatalogClient](../frontend/src/app/catalog/catalog-client.ts) invokes `prepare_catalog_csv` or `prepare_dropped_catalog_csv`. [Portability](../crates/vault-tauri/src/native/portability.rs) serializes these operations with backups and restores. A successful review replaces the single pending UUID, monotonic creation instant and in-memory plan. The file name and rows go to Angular. No retry extends the 30-minute lifetime.
- `apply_catalog_csv` takes the operation guard before checking decision count, converting data, locking the preview and checking UUID and age. Deserialization, admission and validation can fail before consumption. Only `pending.take()` removes the matching plan. A missing, replaced or expired token fails review. Generic `busy` can also originate **after** consumption from [worker admission](../crates/vault-core/src/profiles.rs) or SQLite contention via [error mapping](../crates/vault-tauri/src/native.rs). Angular clears every decision in `finally` and the generic error claims cancellation.
- [Confirmation](../crates/vault-core/src/catalog/store/csv_import.rs) starts an immediate transaction, recomputes review facts for selected rows, checks identity, targets, fields, sources and sagas and commits once. A failed write must leave no partial batch. A lost receiver does not stop admitted work. Neither a transport error nor the lack of a success response proves rollback. Require a fresh serialized preview against current data and explicit decisions after an uncertain result. Never resend the old request.
- The two new core tests hold an external writer through confirmation and drop a reply receiver before the worker processes an import. The first returns storage Busy with zero works. The second commits once, rejects a competing stale review and exposes the new match on fresh review. All 18 filtered CSV tests passed before application changes.
- Windows release executable from L12.2 (same application tree as `079c1dd`), isolated WebView2, synthetic schema 11 copy extended to 1,000 works, daily checks disabled. A dropped one-row film CSV was prepared before starting `create_local_backup`. Two calls starting 20 ms later returned `busy`. Backup completed in about 794 ms. The count was still 1,000. A controlled same-token probe then added one work, replay returned `review_expired` and SQLite had 1,001 works, exactly one addition, integrity OK and no foreign key violations. This direct IPC probe demonstrates a specific ordering. It cannot certify token reuse for a generic Busy response.

### D1 observed differences

Candidate `079c1dd` plus the L12.3a working diff. The initial `csv` capture matched all 36 original pairs. After the change, `regression d1full` with the production build and the same Playwright settings returned 252 pairs. The strict comparison against `v0.5.0` exited 1 as expected. No threshold or reference changed.

| Compared with | Identical | Previously accepted B1 | New D1 |
| --- | ---: | ---: | ---: |
| Original `v0.5.0` | 228 | 18 | 6 |
| Accepted L12.2b (`b1`) | 246 | 0 | 6 |

All 246 unaffected PNG files and their indexed state match the accepted B1 evidence exactly. The six R7-05 pairs now simulate the **confirmed early** refusal instead of an undifferentiated refusal. The original generic Busy path remains a separate assertion in the same journey. It returns to file selection with no direct retry. The changed screen retains step three, file name, one creation, zero enrichments and three exclusions. A second refusal retains the same payload. Enter on the retry button submits once and reaches success.

| Viewport | Changed pixels, light / dark | Observation |
| --- | ---: | --- |
| 1440 × 900 | 150664 / 150638 | Alert, summary and both actions visible. |
| 390 × 844 | 79606 / 79620 | Stacked actions visible. |
| 320 × 740 | 58972 / 58964 | Document height 866 px. Scroll down for the actions. No horizontal overflow. The step label already wraps on the original. |

Additional full-page captures cover both languages, both themes and all sizes. Returning to review clears the temporary message and preserves the payload. Suppressing the simulated success response displays an uncertainty warning and removes the retry action. The supplemental images are separate from the numbered comparison. See [validation](validation.md#l123a-csv-confirmation-106) and the local boards in `.agent/screenshots/L12.3a/`. Keep `.agent/native-validation/lot12-evidence/106-l12.3a/` separate from previous evidence for the cumulative L12.6 check.

Replaying the **original** `079c1dd` CSV journey separately against the candidate (generic `busy` in both runs) gave 30/36 identical pairs. The six R7-05 differences are the revised refusal text and its wrapping. Controls below the alert moved down one line (23.19 CSS px) at 320 and 1440, with identical geometry at 390. File selection remains required. These are alternate observations of the same six IDs, not six additional cases. The original snapshots remain immutable.

## L12.3b change register

Expected before application edits (#106)

- R3-11: no expected change. Characterize eight type/format combinations × six states, date validity and actual loss of values separately.
- R6-11: align both Angular saga comparisons with Rust. U+0085 separates words and trims at the edges. U+FEFF stays significant everywhere, including creation and association. Only comparison keys collapse internal whitespace, lowercase and normalize to NFC. No title, persisted name, ordering or CSV format changes.
- R6-05: invert only the two separator probes before the ordinary association capture. The existing homonym should appear for U+0085 and disappear for U+FEFF. No new pixel differences expected. Keep B1 and D1 separate.

### A2 observations and owner acceptance

The publication matrices use BOOK, FILM, SERIES, ANIME, MANGA (SERIES / ONE_SHOT) and COMICS (SERIES / STANDALONE_ALBUM). Each tests six states with and without a populated end date. SERIES, ANIME and both SERIES formats are serialized.

| State | Serialized | Other |
| --- | --- | --- |
| Absent, COMPLETE, CANCELED | Allowed, end optional | Allowed, no end |
| UPCOMING | Allowed, no end | Allowed, no end |
| ONGOING, HIATUS | Allowed, no end | Invalid state, no end |

Rust checks submission errors including state precedence and overlapping date bounds. Angular checks visible controls and warnings about populated drafts. Rust identity review distinguishes a replacement from a discarded value, including zero counts and separately dormant progress. R6-11 now matches the two Rust separator cases in search, draft and association. The R6-05 ordinary frames remain unchanged after the probes.

Both complete captures used the same production build and the unchanged strict comparator. The second matched all 252 L12.3a cases. Against `v0.5.0`, 228 were identical, 18 were accepted B1 (R5-03/04/07) and six were accepted D1 (R7-05). The owner accepted the 252 matches against L12.3a and the R6-11 and R6-05 behavior as part of A2 acceptance at **6/6**, without reservations. No A2 visual difference was accepted.

The first run also differed at **R2-08, 390 light** (1,883 pixels in the first sort criterion, equal indexed geometry). Two fresh `relationships` runs with frozen scripts and original assets matched 42/42 each. A local timing probe on the original build reproduced **both** PNGs byte-for-byte. Changing both criteria in one task yielded the reference. Painting after adding the first criterion, then adding the second yielded the anomalous image. The first row had the same bounding rectangle in both. The owner accepted the diagnosis of pre-existing rendering variability. Keep both runs, both renders and the diagnostic under `106-l12.3b` through L12.6 acceptance. Future mismatches still require investigation under the same acceptance criteria. No reference, threshold or mask changed.

## L12.4a work detail reference

[The behavior matrix and three existing defects](lot12-work-detail.md) supplement R1–R6 for [#108](https://github.com/Syht/vault-app/issues/108). The application under test is integrated L12.3, `6856cfd`. The Git tree equals the accepted PR head `6129724`. Only documents changed after `f065991` in that PR. All 12 archived non-document source hashes match the integrated blobs, including the original harness. Reuse `106-l12.3b/a2repeat` for the **252** immediately preceding frames and recorded states. This remains separate from the original tag and the B1, D1 and A2 evidence. The archived repeat comparison against D1 has 252 identical results. No new difference is authorized for A1. Retain the R2-08 diagnostic and investigate every discrepancy, including a recurrence.

**Supplemental reference.** The opt-in [workDetail journey](../frontend/screenshots/regression.mjs) uses the same fixed clock, Windows Chromium, viewport/theme combinations, production assets from `6856cfd` and simulated IPC. The default nine groups remain unchanged. The existing book and film views are R3-02 and R3-05. The additional full-page images use Camille with tracking in English. A1-03 shows City of Lanterns at episode 4, A1-04 Glass Garden with a single season and empty episode, A1-05 Paper Horizon at chapter 8 and A1-06 The Night Courier as an untracked standalone album. Each checks contributor and viewport containment. Additional actions verify keyboard Escape and focus after cancelling deletion, then keyboard return to the second result on page index 1 with title `e`, genre DRAMA, saved title sort and list layout. No write to shared or personal data is expected.

Two final runs `a1base` and `a1repeat` matched **24/24** in pixels and indexed state. Retain `.agent/native-validation/lot12-evidence/108-l12.4a/visual/` through L12.6, separately from the five previous sets. Its 25-entry `SHA256SUMS.txt` digest is `b5956d92598f2f4180eac075860c15517e713c78122b9f9b01b2130ed1cf4278`. Verify the manifest and entries as in [Replay](#replay) before use. The repeat is disposable after verification.

For L12.4b, first verify all six archived sets and the nested visual manifest. Build the new candidate as in Replay, without an asset override. Run the default matrix and the supplement separately from the repository root with fresh output names.

```powershell
$evidence = '.agent/native-validation/lot12-evidence'
$images = '.agent/screenshots/regression'
$run = 'a1-' + (Get-Date -Format yyyyMMdd-HHmmss)
node frontend/screenshots/capture.mjs regression $run
if ($LASTEXITCODE) { throw 'Incomplete default capture' }
node frontend/screenshots/compare.mjs "$evidence/106-l12.3b/a2repeat" "$images/$run" "$images/$run-diff"
if ($LASTEXITCODE) { throw 'Investigate the 252-case comparison' }
node frontend/screenshots/capture.mjs regression "$run-detail" workDetail
if ($LASTEXITCODE) { throw 'Incomplete detail capture' }
node frontend/screenshots/compare.mjs "$evidence/108-l12.4a/visual" "$images/$run-detail" "$images/$run-detail-diff" workDetail
if ($LASTEXITCODE) { throw 'Investigate the 24-case comparison' }
```

Keep the original comparison and cumulative ledger for L12.6. No image replacement, tolerance, mask or legacy saga script change. See [current validation](validation.md#l124b-routed-work-detail-108).

## L12.4b approved differences

The owner accepted a **8/8** at `8ac8979`. The sixth immutable archive `108-l12.4a/` contains 37 entries, including the original visual manifest, index, captures, harness, lockfile, routed tests, logs, failed probes, repeat result and replay notes. Its outer SHA-256 manifest digest is `7eb0f1c49e3c999277caea845e8e40d8fe2e1d9d36216765f975a0e78dfef3ad`. Retain all six through L12.6 acceptance.

| Case on integrated L12.3 | Approved difference before implementation |
| --- | --- |
| A1-D3, same detail with changed query | Keep the current tracking panel, intent, retry state and original 500 ms deadline. Update return links without replacing the user's input with a stale value. Real context changes retain their guards. |
| A1-D2, new work and query together | Issue one media read per effective navigation. Keep profile, generation, explicit and membership refreshes. No visual difference intended. |
| A1-D1, failed saga read then successful work | Remove the obsolete alert on the new detail. Preserve a genuine current failure and reject late results. Only the stale alert and its occupied space should disappear. |

These cases are additional functional probes outside the numbered images. Expect zero differences across both accepted visual sets. The subsequent extraction permits no further change.

## L12.4b comparison ledger

**Accepted candidate (9/9).** The final build `main-5VWL2QRY.js` uses the L12.4a capture script unchanged. `a1reviewed` matches **252/252** against `106-l12.3b/a2repeat`. `a1revieweddetail` matches **24/24** against `108-l12.4a/visual`. Each PNG also matches byte for byte and the parsed indices are equal, regardless of key insertion order. Both runs cover the three widths and two themes. The direct original-tag comparison exited 1 with the exact same 252 result rows as `106-l12.3b/a2repeat-diff/results.json`. The 228 unchanged cases, 18 B1 cases (R5-03/04/07) and six D1 cases (R7-05) constitute the entire cumulative register. A2 and A1 add no numbered image change.

**Investigated intermediate differences.** Each row below had identical indexed geometry. The ranges are inclusive device pixels. Separate diagnostic captures on the verified original `regression-v0.5.0/browser` reproduced both complete PNG hashes for each row. Neither the later match nor the prior R2-08 diagnosis was used as a waiver.

| Run and case | Different pixels and bounds | Original build reproduction, intermediate → reference SHA-256 prefixes |
| --- | --- | --- |
| `fixed` · R6-05, 320 dark | 109, x 261–271 y 231–242 | `probe1/probe0` → `probe2`, `09ba4a41` → `a40240de` |
| `a1final` · R2-08, 390 light | 1,883, x 33–355 y 274–367 | `sortpaint` → `sortsame`, `c7312098` → `fb26696b` |
| `a1final` · R2-08, 390 dark | 1,884, x 33–355 y 274–367 | `sortpaint` → `sortsame`, `10aeb2fd` → `1d486e63` |

- R6-05 changes only the native search clear icon. Painting an empty search before filling the final value reproduces the first variant. Painting the populated value before the last fill reproduces the second. The final text, create action and input rectangle (x 33.59, y 214.70, 252.81 × 44.38) agree. The unchanged `fixedagain` run then matched all 42 relationships cases.
- R2-08 affects the first sort row. Adding release date, painting it and then adding title reproduces both intermediate frames. Dispatching both changes in one task reproduces both references. The first row measures 322.81 × 99.38 at x 33.59, y 267.69 for both schedules and themes. The earlier `a1candidate` run matched 252 + 24 before review. `a1final` was the first review fix, with 250/252 and 24/24. The final reactive version was captured independently.
- No threshold, reference, mask, production timing or historical saga script change. Investigate every future difference individually.

**Retention.** Keep `.agent/native-validation/lot12-evidence/108-l12.4b/` separate through L12.6 acceptance. Its 201-entry manifest has SHA-256 `fc9e3d01ee965d02edc2257fc933ecad093cc460bd9719458d5d2638b361e8e1`. See `RUN.md` for input hashes, checkpoints, diagnostic scripts, logs, differences, candidate indices, image lists and reconstruction. Byte-identical PNGs are backed by the two verified archives above. Use the candidate's own index and verify every file against its `images.txt`. For a fresh original comparison use the default run above and `node frontend/screenshots/compare.mjs "$evidence/regression-v0.5.0/visual" "$images/$run" "$images/$run-tag"`. Inspect all rows, including geometry-only differences. Keep all six earlier archives intact.

### R3-05 shared average at 320 px

During final review the owner observed `8,50 / 10 Moyenne partagée` extending beyond the right border on the French film detail *Les Archives des marées*. The byte-identical R3-05 images from L12.3 and L12.4b establish that the presentation defect predates A1. Track the correction in [#109](https://github.com/Syht/vault-app/issues/109) with #100 and #101 in L12.4c. Retain the diagnostic copy at `.agent/native-validation/lot12-r3-05/R3-05-320-light.png` with its SHA-256 manifest. The #109 diagnostic remains separate from the [nine evidence sets](lot12-technical-plan.md#evidence-retention).

The L12.4c check covers the detail border and inner spacing, natural label wrapping, the star and numeric value as a visual group, current font size and current layout where space is sufficient. Verify French and English at 1440, 390 and 320 px in both themes, across work types and representative average values of different widths. Record the approved correction as a separate visual difference under the strict protocol.

## L12.4c change register

Before application edits, reconstructed the 252 + 24 immediate references using the L12.4b indices and verified all PNG digests and 182 inputs. Keep the cumulative tag comparison independent. The two L12.1 owner images are design targets. R3-05 is a diagnostic copy. Complementary before captures use main-5VWL2QRY.js with long names, interaction states and forced averages.

- #100 expects only linked WorkDetail sagas to become stacked rows with navigation, translated hint and separate unlink area. Inspect R6-04, R3-05 and underlying content in R6-05 and R4-02, including scroll offsets, downstream sections and focus. Preserve staged choices, personal collection chips, all empty states and dialog behavior.
- #101 expects only editable genre and contributor buttons to change glyph, hover and focus. Inspect R6-01, R3-03 and creation/editing cases R3-04 and R5-03/04/05/07 for wrapping and vertical movement. Preserve passive genres and unrelated buttons.
- #109 expects the detailed shared label to wrap only on insufficient space. Inspect R3-01/02/05, R4-01/02, R5-01/02/06, R6-04/05 and A1-03–06 for hero height and downstream shifts. Leave dashboard and list summaries unchanged. Check inner edge, both languages, all six types, 8.50, 10.00 and absent averages separately.
- Investigate all other changes including R2-08 and the R6-05 search control independently. No masks or threshold changes.

The selector-only repair uses list items within the membership list. Standard (four viewports) and final-review (three) both completed on isolated v0.5.0 scripts with original browser assets and on integrated main, with the old size assertion intact. No further historical saga failure. The first isolated harness launch lacked the CSP file and was repeated with the tag configuration.

### Observed candidate differences

Both themes for every listed width. Values in triples use 1440 / 390 / 320 px. Shifts refer to the final control in document coordinates, before viewport scrolling. All comparisons retain original pixels and layout metadata. Both strict comparators exit 1 for the differences below. The owner definitively accepted L12.4c **8/8** without reservations on `main-HBVVUHHD.js` from `311d061`. [PR #112](https://github.com/Syht/vault-app/pull/112) integrated both steps at `1b8787a`.

| Cases | Issue and observed change | Indirect movement in CSS px |
| --- | --- | --- |
| R3-03 and R6-01, all widths (12) | #101 centered glyph and compact hover or focus paint on removable tags | Geometry unchanged, no downstream shift. |
| R3-01/02, R4-01, R5-01/02, 320 (10) and A1-04, 320 (2 supplemental) | #109 shared label below the value | +23.40625 downstream. Document height rounds to +23 or +24. |
| R3-05 and R4-02, all widths (12) | #100 one row plus #109 only at 320 | +49.375 / +72.5625 / +95.96875. Comment dialog scroll delta 0 / 0 / +23. Four wide R4-02 results differ in geometry only. |
| R6-04 and R6-05, all widths (12) | #100 two rows plus #109 only at 320 | +128.75 / +140.34375 / +163.75. Hover scroll delta +14 / +74 / +62. |

The eight cases common to #100 and #109 count once. Immediate matches 206/252 and 22/24. Cumulative matches 182/252. The 70 cumulative differences equal the exact union of the prior 18 B1 and six D1 results and the 46 new historical results. R2-08 matched. R6-05 and R4-02 retain their dialog rectangles. A secondary inspection of the full strict diff found zero changed pixels inside each dialog 12 px from the edges, including search. No comparison mask was applied. Personal collection screens and dialogs R6-02/03 match throughout. Personal tracking, read-only genres and collection chips retain their styling.

The supplemental rating probe ran 216 cases per version (six types, two languages, three widths, two themes, 8.50, 10.00 or absent). At 320 the prior inner overruns were 24.94 and 32.58 px in French, 4.66 and 12.58 px in English. All 144 visible candidate means fit the hero content edge with the star aligned to the number and text at 13.28 px. The other 72 cases had no summary.

Keep the [eight separate evidence sets](lot12-technical-plan.md#evidence-retention) and the separate #109 diagnostic through L12.6 acceptance. The eight top-level manifests cover 2,619 entries. See RUN.md, the full matrices and `review/registre.csv` for each scenario, width, theme, pixel count and movement. The A1 matrix begins at L12.4a and has no tag equivalent.

## L12.4d dialog inventory and change register

Issue [#111](https://github.com/Syht/vault-app/issues/111), base `86bc6bd`. The coordinator and Architect inspected 16 native HTML dialog declarations. Unless stated otherwise, showModal focuses the first eligible control, Escape requests cancellation and the browser restores the previous focus. Only the CSV chooser and preview support native outside dismissal. Only the chooser stacks another dialog. Other dialogs keep explicit actions and native cancellation rules.

| Component and consumers | Function and classification | Close, focus and protection |
| --- | --- | --- |
| Catalog, shared list | CSV template chooser, passive consultation | Header close, Escape or outside. Focus goes from close to template choices. Return to the persistent CSV menu button because the menu item becomes hidden. |
| CsvTemplates in Catalog and CatalogImport | Read-only preview with auxiliary copy and download | Header close, Escape or outside. Native return to template button. Generation guards fetch and clipboard feedback. Saving disables both actions while the native save runs. Retain all footer actions and feedback. |
| App, profiles | Create profile, edit | Name focus, cancel or X, block cancellation during write, close after success. |
| App, profiles | Delete profile, destructive | Cancel focus, X or cancel, clear target on close, close before deletion. |
| CatalogOrdering in Catalog, Library and collection | Sort draft | Cancel or apply, block cancellation while persisting. Reset edits only the draft. |
| WorkPicker in Sagas and collection detail | Search and temporary picks | Search focus, cancel during search, guard pending addition, close on success. |
| CollectionEditor in Collections and collection detail | Name draft and destructive confirmation | Name autofocus. Delete switches the same dialog to confirmation, cancel returns to editor. Block cancellation while saving. |
| WorkCollections on tracked details | Search, create or associate | Search focus, cancel or close after success, block cancellation during write. |
| WorkDetail from Catalog, Library or collection | Saga search, create or associate | Search focus, cancel or close after success, guard pending changes. |
| LibraryTracking on tracked details | Personal comment draft | Textarea autofocus. Cancel and Escape share handling. Pending save blocks cancellation. Explicit focus return after save. |
| Sagas list | Create saga, edit | Name field, cancel or successful creation, busy cancellation guard. |
| Sagas detail | Delete saga, destructive | Cancel autofocus, block cancellation during write, close on success. |
| WorkDetail, three routes | Remove library entry, destructive | Cancel autofocus, explicit confirmation closes before async removal. |
| WorkDetail, three routes | Delete shared work, destructive | Cancel autofocus, reject in-use work, close before async deletion. |
| Catalog create and edit | Discard draft, confirmation | Continue editing autofocus. Escape resolves the pending navigation guard with refusal. |
| WorkEnrichment | Discard draft, confirmation | Same safe default and guard resolution for enrichment choices. |

Sensitive operations include CSV review and application with busy guard and native leave confirmation, backup, restore, file selection and deletion. Their inline controls, system prompts and file pickers retain their own lifecycle. Filters, cover menus, profile and language actions, mobile drawer and loading overlays are outside this modal inventory. Shell Escape already defers to open dialogs.

### Expected differences before application edits

On accepted `main-HBVVUHHD.js`, capture B3-01 chooser hover, B3-02 nested mixed template with keyboard focus, B3-03 scrolled mixed template with hover and B3-04 English import preview with hover. Use both themes and all three widths. Preserve the 252 historical and 24 A1 cases. Expect only the preview X to match the chooser icon width in R7-01 and B3-02/03/04. Translated native tooltips and focus recovery have no intended layout effect. Keep heading, template text, margins, scroll, useful actions and protected dialogs stable. Compare every observed change including background and geometry.

Before edits, both CSV dialogs already had header close buttons, native outside dismissal and Escape. Neither had a tooltip or redundant close footer. The rapid reopening probe reproduced a stale close event clearing the next preview. Removing the active template trigger also lost focus. Guard the new preview and provide a local fallback for missing triggers. Keep the existing asynchronous guards and never validate from dismissal.

### L12.4d results against accepted L12.4c

The owner definitively accepted `main-YJEPFJI7.js` from `86bc6bd` locally **9/9** without reservations. [PR #112](https://github.com/Syht/vault-app/pull/112) integrated L12.4c and L12.4d at `1b8787a` (same tree as `ae78b44`) and closed #100, #101, #109 and #111. Acceptance covers the six R7-01 and 18 B3-02 through B3-04 differences below. Preserve original references, thresholds and masks and inspect each future difference individually. [Validation and review](validation.md#l124d-read-only-dialogs). The complete strict runs use unmodified comparison rules and separate manifests. Each named case covers 1440, 390 and 320 px in light and dark.

| Matrix | Equal | Differences | Scope |
| --- | ---: | ---: | --- |
| Historical against L12.4c | 246/252 | 6 | R7-01 stacked Book preview only |
| A1 against L12.4c | 24/24 | 0 | Both previously accepted A1-04 changes carried forward |
| Dialogs against L12.4c | 6/24 | 18 | B3-01 identical. B3-02 mixed keyboard focus, B3-03 scrolled hover and B3-04 English import hover each change six times |
| Historical against v0.5.0 | 176/252 | 76 | Exact union of the 70 accepted results and six R7-01 differences. Zero overlap |

**Rendering.** The preview formerly applied a 0.9rem width to every SVG, including the close glyph. Restricting that rule to choices and footer actions lets the X use the existing 1.25rem global SVG width, matching the chooser. At 16 px the SVG viewport widens from 14.4 to 20 px. The square viewBox scales the centered strokes within the same 44 × 44 button. Each of the 24 changed images has 64 changed pixels inside a 12 × 12 box. Inclusive bounds at 1440, 390 and 320 respectively are (961,306)–(972,317), (335,267)–(346,278) and (265,215)–(276,226). Geometry matches in every case. The tooltip title mirrors the translated accessible name. Native tooltips are checked by attribute. They contribute no image pixels. No background, scroll, layout or footer movement.

**Behavior.** Both surfaces retain native closedby="any", Escape and separate header buttons. The chooser returns to the persistent CSV button, falling back to the catalog heading when removed. The preview normally uses native restoration. If focus remains in a closed preview or on the body, use the first available template button. A queued close for a previously closed preview now exits if the dialog has reopened. Reset on open still invalidates previous requests. Tests reopen Book or Film in the same task, clear previous success and error messages, and verify pending download protection and rejection isolation. The browser probes remove triggers deliberately in both contexts.

**Investigations.** The first full run had nine differences against L12.4c and 78 against the tag. Preserve both that run and the second full run above. R2-08 at 390 first matched the historical paint-between-criteria variant in both themes (1,883 light and 1,884 dark pixels). The second matched the same-frame variant in both themes. Replaying the two historical probes on L12.4c reproduced all four whole-image hashes from L12.4b. After the R4-02 harness correction, the 42-case relationships group on L12.4c matched same-frame light and paint dark. The candidate matched paint in both. All other cases in those runs matched their reference, including R6-05. See logs/report.log for each hash.

R4-02 at 320 light first differed by 2,269 pixels. It overlaps a previously accepted tag difference. A normal replay alone did not diagnose it. On L12.4c, tracing and controlling the timing reproduced the exact initial failure PNG. Autofocus reached an empty field, selection covered 0–0, Angular wrote the original text and moved the selection to 50–50, then insertion appended ten characters. Waiting for the initial value yielded a 0–50 replacement and a ten-character draft. Cancellation and reopening restored the original in both probes. This is a Playwright synchronization issue. The corrected scenario waits for the bound value, checks focus, verifies the exact draft before and after the shot and checks cancellation. The complete comparisons above predate that test-only correction. The affected group was rechecked independently on both versions, with all six R4-02 images matching. No production comment changes.

Keep `.agent/native-validation/lot12-evidence/111-l12.4d/` and its RUN.md, manifests, strict results, diagnostics, review boards and per-image ledger through L12.6 acceptance.

### Library quick-add diagnostic

Both L12.4c and L12.4d failed the quick-add check twice before passing on the third run. The original failures lack the URL and activation timeline needed for attribution. Isolated Playwright copies exercised Archive of Tides with simulated IPC, both themes and a 1440 × 1000 viewport against the archived production assets. The table gives counts **per build**.

| Timing | Runs | URL at snapshot → activation → assertion | Outcome |
| --- | ---: | --- | --- |
| Normal | 6 | Plain → plain → plain | All passed. Pagination appeared later. |
| Wait for grid pagination before snapshot | 2 | Paged → paged → paged | Both passed. |
| Delay activation by 90 ms after snapshot | 2 | Plain → paged → paged | URL equality failed in both themes. Membership changed correctly. |
| No activation | 2 | Plain → no click → paged | No add call. Button remained available. |

Plain means `/catalog` and paged means `/catalog?page=0&size=12`. The grid's 180 ms resize timer recalculates page capacity and replaces the query. In delayed light/dark runs the replacement preceded the click by 56/40 ms on L12.4c and 24/34 ms on L12.4d. Catalog reads preceded the single `add_to_library` call. Every activated run lost the add button and showed membership. The no-click controls confirmed that pagination can change independently of the action.

This demonstrates a timing weakness in the full-URL check on both builds. No application defect or B3 regression was observed. It does not establish why the four historical runs failed. For a future harness update, wait for the expected pagination and rendered grid before recording the URL, then retain strict equality and the membership and button checks. No permanent quick-add test change was made. Keep the [separate traces](lot12-technical-plan.md#evidence-retention) and the original failures.

## C2 regression gates

The [L12.5a decisions](lot12-c2.md#owner-decisions) defined these gates for #113. The owner accepted [L12.5b locally, 7/7](lot12-c2-results.md#accepted-decisions). The initial trigger stays in place. Only C was retained. Batch-specific gates apply if C+ is reconsidered.

- **Initial route.** Cover active, absent and changing profiles, empty data, slow or failed routes, cancelled or blocked navigation, short sessions, hidden and visible transitions, resume and local midnight. Keep timer and resume opportunities. Compare Dashboard availability, first Catalog access, profile switch and first changed personal write. Reject missed backup opportunities or displaced stalls.
- **Capture.** Preserve one coherent read transaction, exact order, associations across scopes, sources and attributions, missing values, JPEG ownership and bytes. Check concurrent changes after capture, SQLite binding limits, batch boundaries and peak memory. Require identical exported bytes at fixed export time and identical content fingerprints. Exercise the [frozen data oracle](#data-oracle), full restore and rollback.
- **Publication and contention.** Verify resolved IPC results and actual files, including archive integrity, images, interruption recovery and protection of prior valid backups. Keep daily, manual and safety files distinct. Preserve CSV decisions on `csv_preview_busy`, expiry on replay and fresh review after uncertain results. Record the [#114](https://github.com/Syht/vault-app/issues/114) retention failure independently. [PR #117](https://github.com/Syht/vault-app/pull/117) integrated G2 at `5c604ce3`. See the [recovery gates](lot12-retention-recovery.md#future-validation-matrix), including fresh publication and last-valid-copy protection. See the [phase 2 evidence and remaining checks](lot12-retention-validation.md).
- **Comparison.** Apply the [paired protocol](lot12-measurements.md#l125a--integrated-windows-baseline) and review any regression before retaining a change. Integrated Windows and physical Android qualification remains due at L12.6.

### C2 integrated qualification

At L12.6 on integrated Windows and physical Android, retain the following checks before accepting the affected journeys.

1. Revisit the excluded C pair at 100 works with changed content and an earlier daily backup. Record application visibility at first render, the initial Shell trigger, actual IPC response and the backup inventory **before any explicit fallback call**. The file appeared around 126 seconds and the explicit call could have triggered it. All eight follow-ups published beforehand. The cause remains open.
2. If the anomaly recurs, preserve timestamps, lifecycle transitions, admission and reply traces, and file state before and after any separate retry. Investigate every potentially missed opportunity before accepting the journey. Verify periodic and resume checks independently.
3. Switch profiles during capture. Check the selected profile, personal data and first interactions. Compare queue, service and total latency. Three instrumented pairs gave a median paired +127 ms, four uninstrumented pairs −113 ms with mixed signs. No systematic regression was established.
4. Monitor the JPEG interval (higher in all six instrumented warm 5,000-work unchanged pairs), first personal writes and SQLite COMMIT. Recently copied databases and mechanical storage can affect the measurements. If delays persist, propose a focused comparison on settled copies with and without concurrent publication before any broader investigation.

5. Qualify #114 recovery with a missing or unwritable inspection journal on physical Android. Verify whether an intact private daily can reach the normal document picker by a supported route, then verify full validation, confirmation and restore on a separate synthetic installation. The [Windows recovery check](lot12-retention-validation.md#windows-recovery-with-an-unavailable-inspection-journal) used filesystem access and Windows sharing modes.
6. PR #118 integrated #116. During L12.6, verify valid daily coverage across startup, resume, clock changes, restart, unreadable files and inspection holds. Compare actual file identities and preparation results with IPC outcomes, including replacement without unsafe removal or repeated copies. See the [publication diagnosis](lot12-daily-publication.md) and [candidate qualification and short recipe](lot12-daily-results.md).

## C4 loading follow-up

[The C4 candidate](lot12-angular-loading.md) retains the existing route and visual references. During L12.6 verify first offline Dashboard, list and direct Library detail visits on Windows and physical Android, including keyboard or system Back, pending progress, initial styles and a daily check. Observe first-use delay and resource errors separately from cold process startup. Preserve the earlier C2, #114 and #116 checks.

The [corrected C4 build](lot12-angular-loading.md#revalidation-and-limits) matched 262/264 standard pairs and 36/36 direct detail and keyboard pairs against C1. Geometry matched throughout. Both R2-08 frames at 390 px varied in the first criterion of the sort dialog. Light differed by 1,883 pixels and dark by 1,884. Full PNG hashes for the candidate (`c7312098`, `10aeb2fd`) and reference (`fb26696b`, `1d486e63`) matched the respective L12.4b `sortpaint` and `sortsame` files byte for byte. A fresh relationships-only replay matched 41/42, with the same light alternate and the reference dark image. Keep both strict comparison failures without masks or exceptions to the checker. No new rendering variant was observed. The owner [accepted both historical renders](lot12-angular-loading.md#local-acceptance) for C4 without changing future comparison criteria.

The 24 additional result views cover both languages, themes and all three widths with simulated IPC. In L12.6 include the first save from a long form and deletion of a disposable title. Check that the detail or list opens once, the correct origin survives and no prior command remains. If loading fails after confirmation, retry only navigation and verify the resulting title count.

## Interaction changes #125

L12.5e.3a compares the integrated [#124](https://github.com/Syht/vault-app/pull/124) tree `a36a801` with the local [#125](https://github.com/Syht/vault-app/issues/125) candidate. The owner accepted the revised local candidate under [R01–R05](validation.md#final-acceptance-of-125). PR #126 integrated the tree at `71fca42` and closed #125. Keep this register separate from the unchanged `v0.5.0` references. [Validation and limitations](validation.md#angular-interactions-125).

| Finding and decision | Intentional change and owner | Comparisons and preserved behavior |
| --- | --- | --- |
| B03 · E1-02, P02 | WorkPicker blocks Apply during the latest lookup. Freeze the submitted set, search, paging and actions during apply. Reserve one status line, focus the heading, restore Add after refusal and keep choices. Parents reconcile confirmed writes independently from retryable reads. | E1 07, 24 and E2 04. Check Saga work IDs and Collection entry IDs, counts, exclusions, refusal, refresh failure and reopened membership. The extra line costs about 23 px at rest. It avoids adding a row during saving. |
| B01, B05 · E1-03 | Use the seven local Cancel paths on idle native cancel. Protect writes, active steps, pending drafts and parent context. | E1 06, 19. Check sort, both immediate associations, Saga creation and deletion, collection editor and picker. Preserve native control Escape, B3 stacked CSV dismissal, outside click, close generation and fallback focus. |
| B02, behavioral V02 · E1-04, P01 | CollectionEditor focuses Cancel on replacement, then the trash action or name on return. Keep the typed name. Preserve the underlying Saga editor’s order and name. | E1 04–05 and E2 03, 18. Check repeated keyboard transitions and refusal. Deletion, removal and unlinking stay distinct. No change to destructive colors. |
| B04, B06 · E1-05, P02 | Catalog reveals and centers the first invalid field, associates its local text, and removes corrected errors independently. Retain business refusals. Wait for initialized comment, rendered sort criteria and refreshed rows. | E1 08 and E2 07–08. Check title, partial dates, numeric fields, collapsed matching details and subsequent corrections. The earlier comment and sort timing traces do not establish user data loss. |
| D04 · E1-13, P07 | WorkEnrichment links its discard paragraph as Catalog does. | Check the described decision, safe initial focus and Escape with preserved choices. Keep separate guards, pending decisions, covers, destruction and navigation ownership. |

The opt-in Playwright journeys `interactionGuards`, `pickerWrites` and `interactionRecovery` run with the existing regression capture command. Use `protectedDialogs`, `dialogFocus`, `dialogRecovery`, `dialogs`, `importDialog` and `relationships` for adjacent controls. Continue the cumulative comparison in L12.5e.4. Keep physical keyboard, text input, assistive announcements and system Back in L12.6.

After external review, A02 adds a local recovery view when a collection is deleted and navigation to the collection list fails. The view announces the deletion, focuses the return action, excludes obsolete rows and controls, and retries navigation from the current context. A04 shortens the final Saga and Collection actions to Supprimer / Delete while preserving the explicit dialog titles, consequence descriptions and the safe initial action. In the normal 320 px matrix this keeps both actions on one line. The 200% text check allows wrapping and scrolls the focused control into view. The approved WorkPicker spacing and refusal movement stay as measured in the original evidence. See [follow-up validation](validation.md#follow-up-after-external-review).

The final review accepted the short labels and the navigation-only recovery. At 320 px in French, the normal-size confirmation is 50.39 px shorter. At 200% root text size, word breaks in Supprimer and Annuler and the initially out-of-view Collection action remain in the [L12.5e.3b regression scope](lot12-ui-design.md#enlarged-text-checks-for-l125e3b). Chromium verified keyboard reach and the action center after focus scrolled it into view. Retain physical touch and keyboard checks in L12.6. See [final acceptance and evidence](validation.md#final-acceptance-of-125).


## Visual roles and contrast #127

Baseline `71fca42` has the approved #125 tree. Compare the production Angular builds in Chromium with simulated IPC. The owner accepted #127 locally and PR #130 integrated its tree at `cc4a548`. Keep the cumulative comparison with `v0.5.0` and the unchanged [E1/E2 evidence](lot12-ui-audit.md). [Qualification and limits](validation.md#visual-roles-and-contrast-127).

| Findings | Intentional differences and scope |
| --- | --- |
| V01, D01 | Primary icon foreground stays white at rest, hover, press, focus and disabled. Danger role keeps its quiet red ink, including Saga entry. Neutral icon hover and specific unavailable states retain their visual feedback. Keep native controls and dialogue policies. Cover all five primary icon consumers. |
| V02, R03 | Collection joins Saga, Profile and WorkDetail permanent deletion confirmations using the filled final action. Work removal, unlink and inline backup confirmation retain their own wording and responsibilities. Narrow confirmations use more viewport width and wrap between words. At 320 px and 200% root text, Collection and Saga dialogs widen from 250 to 296 px, eliminate measured word splits and permit tabbing to the visible action. The masked page behind the dialog can still overflow at that text size. Check physical keyboard and touch in L12.6. |
| V03, D02 | The provider field owns its density across both hosts. Creation uses the panel width. Enrichment uses the panel width through 600 px, then content width with a 14 rem minimum bounded by the panel. Keep the familiar native select and chevron. Preserve the specialized search positioning and filter density from the guide. |
| V04, V05 | Preferences allow a 44 px native checkbox label target on narrow or coarse-pointer views. Keep compact desktop label density, label hit areas on picker and comparison rows, and native radio behavior. The shared custom checkbox falls back to native drawing in forced colors. Keep independent hit regions in compact association chips and the existing 32 px coarse-pointer targets for sort and unlink. |
| V06 | CSV steps put labels below markers through 380 px inclusive. At 320 px and 200% root text the step list runs vertically. Keep complete French words, the active marker and all labels. The completed final marker retains surface ink on accent. In B3-04 at 320 px the CSV steps and following links move behind the overlay. The foreground preview, focused Close and controls remain intact. |
| V07, V08 | Retain context-specific heading scales, surface radius, icon size and elevation. The confirmation width and padding, step layouts and role-specific target sizing address observed issues. Keep existing typography and motion outside those controls, including special treatments for compact chips, titles and sticky actions. |
| V09 | Use exact Emerald tokens for positive text, weight 600 for CSV and enrichment offers, and danger ink for Invalid. Preserve badge tints and inclusion. Measure painted layers and separate text from markers. No decorative status or brand color changes. |
| Profile deletion (B04, L01) | At 320 px check an ordinary name and 255 unbroken characters, both themes and languages, 100% and 200% root text. Allow emergency wrapping in the description and move the title below the icon and Close when space runs out. Keep the compact sticky footer opaque with a divider. Tab from Cancel to the short final action, reverse to Close, then cancel and verify the trigger regains focus. Scroll to the last consequence above the actions. Follow the [label convention](ui-conventions.md#final-action-labels). |

## Feedback and language #131

Use the [accepted #131 decisions](validation.md#feedback-and-language-131), [feedback matrix](ui-interactions.md#feedback-matrix) and [operation outcomes](ui-interactions.md#operation-outcomes-and-recovery) for changes to these journeys. Keep the #125 addition and deletion recoveries and the C4 navigation-only retry intact.

| Journey | Regression checks |
| --- | --- |
| Discovery and settings | For TMDB, MyAnimeList and Metron check pending, success, missing credential and failed connection with synthetic IPC. One visible wrapping status per account, no secrets or raw errors. Retain the diagnosis after a refused credential change. Keep incomplete results visible during refresh and distinguish retained results, empty data, no year match and failure. |
| Forms and CSV | Switch languages with a draft, error and result on screen. Preserve route, values, field associations and independent server refusals. Check all three date precisions and end-date order. Verify localized columns, unknown field fallback, singular and plural counts, exclusions, conflicts and the sticky footer. Only `csv_preview_busy` keeps the preview and choices for retry after submission. A lost reply requires inspection and fresh review. |
| WorkPicker | Exercise Saga and Collection. Preserve selection, single announcement, focus and write lock on refusal. Reopen without stale diagnostics. After confirmed writes, retry only the parent read. Check the gap between the full message and the actions at 200% root text. |
| Backups and A01 | Distinguish coverage, publication, effective preference, pending cleanup and persistent warnings below the limit. Simulate a reply lost before and after replacement. Change the phrase and try the old preview after selecting a new one. Check explicit busy refusal, ordinary unavailability and startup recovery separately. Preserve the safety backup and confirmation requirements. |
| WorkDetail and A02 | For addition and removal separately require one write across repeated read failures and recovery. Verify enabled shared actions, restored focus, explicit refusal, unknown outcome, late responses, profile generation, UUID and route changes. On uncertain removal check Stay, Escape, a downstream veto, supersession, actual departure and reconciliation with the same, missing or different entry. Assert no progress writes while uncertain. |

### Comparison series for #131

Chromium with simulated IPC compared production assets against `main-AZ25JWGY.js` at `cc4a548`. French and English, light and dark themes and widths of 320, 390 and 1,440 px are covered across the targeted series. Retain each series with its actual build and the [original files](lot12-technical-plan.md#evidence-retention).

| Pairs and local directories | Candidate build | Exact | Visible change | Metadata only |
| --- | --- | ---: | ---: | ---: |
| 228 messages, forms, CSV and backups · `e3c/baseline` → `feedback7` | `main-INUBT5FN.js` | 12 | 216 | 0 |
| 120 picker, discovery and detail cases · `e3c/extraRef` → `extra11` | `main-57NNPAHX.js` | 0 | 120 | 0 |
| 16 uncertain departures · `e3c/leaveRef` → `leaveAfter` | `main-INUBT5FN.js` | 0 | 16 | 0 |
| 180 controls · `regression/131base` → `131review11` | `main-57NNPAHX.js` | 98 | 80 | 2 |
| **544 pairs** | **20 boards** | **110** | **432** | **2** |

The earlier pairs do not exercise the credential input alignment or the subsequent picker spacing change. On `main-XGF72YH3.js`, `focus9` revisited 152 cases after aligning the mobile input and Save button. Of these, 140 PNGs matched and 12 varied with touch hover, scroll position or transient layout. The additional `suite9-*` Discovery, CSV, CSV recipe and internationalization runs also passed. Keep these repeats outside the 544 total.

The final build corrected overlap with Cancel at 320 px and 200% text. Across 32 picker refusals the minimum measured gap was 7.578125 px. Reviewed visible changes include copy, warning and success treatments, picker spacing, wrapping and recovery actions. R7-02 in both themes at 320 px moved a detail control by 23.1875 px after a longer CSV diagnostic, with identical pixels. A desktop CollectionPending observation preceded query normalization on an earlier run. The final control routes match. Preserve the intermediate evidence and the two enlarged-text views of progress confirmation before and after scrolling.

## Comparison display #133

Run `npm run screenshots -- regression <fresh-name> comparisonDisplay` from frontend against each build. This opt-in journey changes language through Settings with CSV or enrichment open, toggles the theme by keyboard and verifies focus, tooltip, persistence, list output and retained choices. Keep the existing CSV and enrichment confirmation suites.

The ignored e3d index identifies the immutable `eca07f9` reference and production variants. The accepted main series comprises the following pairs.

| Scope | Reference → accepted | Pairs |
| --- | --- | ---: |
| App, Shell and appearance | ref4 → themeFinal | 92 |
| CSV, enrichment and Dashboard | ref2 → valuesFinal | 30 |
| Compact work identities in French and English | ref1/refEN → identityFinal/identityFinalEN | 60 |
| Live language and theme switches | hotRef → hotFinal | 12 |
| Picker writes and WorkDetail controls | witnessRef → witness | 60 |
| Breakpoints, pressed, disabled and enlarged text | edgeRef → edge | 72 |

 All 326 pairs match with zero changed pixels and identical recorded metadata. Keep testing the two local identity templates together across the ordered Saga list and both pickers. Verify long titles, missing years, fallback images, personal and shared cover scope, focus and distinct work and entry selection keys. The edge probe forces disabled appearance radios only for inspection. Its 200% text cases retain existing document overflow on some narrow CSV, enrichment and settings pages. Collection and Saga backgrounds also overflow on some enlarged fixtures.

**R05 follow-up.** On the synthetic long-title Saga picker at 320 px and 200%, the lower button is partly outside the visible dialog at the captured scroll position in both builds. A separate focus replay (focus0 → focus1, 42 identical pairs including 12 added focus states) brought the entire button into view in both builds. This clipping predates #133. In L12.5e.4 recheck access to Add at 320 px with 200% text and long titles. In L12.6 verify touch access, scrolling and actual reachability of the actions on device. Keyboard replay alone does not establish touch access.

Initial theme label checks in ref0 and ref3 encountered synchronization issues before the stable ref4 series. Keep the separate D03 failure masks for all 16 narrow picker differences out of 60. For the intermediate D06 build only, CSV-en-320-light differed by 919 pixels at the sticky footer button and bottom edge with equal recorded geometry. Both 24-case replays against the original reference and the final pass matched. The exact cause remains unknown. No threshold or reference changed. See [qualification limits](validation.md#angular-reuse-133).

## Cross-screen controls (#135)

Use the existing production capture setup and a fresh run name. Select relevant supplemental journeys explicitly, keeping the base matrix unchanged. Windows and physical Android remain due at L12.6. See the [candidate results](lot12-ui-convergence-review.md#revised-candidate).

| Risk | Durable check | Additional qualification when affected |
| --- | --- | --- |
| Destructive target and focus | visualRoles and profileConfirmation, daily-backups and routed detail specs | Check saved identity after draft rename, first and last of a long backup list, ambiguity, changed inventory, Escape, cancellation and survivor focus. |
| CSV and enrichment | csvChoices and comparisonDisplay | At 320/390 check the real center hit, Tab and reverse Tab, disabled and enabled continuation, counts and selected fields. Measure 4.5 minimum on composed backgrounds for the applicable palette and status set. |
| Picker | pickerTouch and pickerWrites | Verify last choice at 320/200%, submitted identifier type, one pending submission, retained choice and focus. Complement with long-title FR/EN swipes, refusal and recovery on both hosts. |
| Writes | catalog, work-detail.routes and daily-backups specs, interactionGuards and interactionRecovery | Inject refusal, lost reply on either side of mutation, delayed secondary reads and failed navigation. Verify visible advice and call count. |
| Shared styles and loading | lists, dashboard, shell, visualRoles, then run `node screenshots/loading-boundaries.mjs <path-to-browser-stats.json>` from frontend on production --stats-json output | Compare affected and witness views. Keep six lazy entries, Catalog and WorkDetail independent and the comparison formatter shared only by CSV and enrichment. Check both first-visit orders after import changes. |

The opt-in journeys use `npm run screenshots -- regression <fresh-name> csvChoices backupActions pickerTouch comparisonDisplay visualRoles`. The two backup modes are covered by backupActions. A focus match alone does not establish a visible control. Keep the final native checks for Back, touch and rotation, IME, screen readers, file operations and first WebView loads separate from Chromium IPC simulations.

### Follow-up sampling

After the owner-authorized C05/C06 checks, prioritize ordinary 1440 and 390 px use, targeted 320 px at normal text and real devices at L12.6. Keep existing automated guards and earlier evidence, including the picker and CSV checks above. Do not start further campaigns specifically looking for or fixing 320 px with 200% text without an explicit request. Still report ordinary-use failures, data loss and genuinely unusable actions.

For delayed shared work writes, verify the active element after rendering, the single alert, Tab and reverse Tab, an intentional move to another control, unchanged draft, one dispatch and navigation-only recovery on acknowledgement. See the [targeted observations](lot12-ui-convergence-review.md#targeted-follow-up).

The owner accepted these sampling and preservation rules as F03. Use the [final local evidence and native limits](lot12-ui-convergence-review.md#evidence-and-limits) when qualifying related changes.

## Illustration and shortcut checks (#137)

Run `npm run screenshots -- regression <fresh-name> illustrations` on a production build. Art-01 through Art-05 cover Dashboard assets and shortcut, Appearance, a zero-intensity restart, Catalog after failure and reset, and the Collections dialog. Check both themes at normal text sizes. Keep F03 in force. Reuse shell, dashboard, lists and visualRoles as witnesses.

Compare 1440 × 900 with the eight approved references and a paired integrated build. Inspect 390 px, a reduced-height sidebar and the 2560 px fade. Verify the fixed corner after scrolling and distinguish card occlusion from a missing layer. Check both routes from the lists and details, their query strings and the empty Dashboard. Measure the cold PNG requests separately from deferred JS. At L12.6b check offline WebView loading, real restarts, retained settings after portable transfers, touch dragging, focus, system Back and contrast on Windows and physical Android.

The owner accepted the [#137 evidence and limits](validation.md#illustrations-and-work-shortcuts-137). Preserve these distinctions when comparing later builds.

- Art-05 opens the Collections editor, verifies that the heading button’s protection does not reach the dialog buttons and closes the dialog with Escape. Check normal and reduced heights without displacing navigation.
- On Dashboard, Catalog and Library lists and both detail routes, compare the plus with Collections, including focus, accessible name and tooltip. Check the destination and preserve any applicable filters. Keep CSV choices and membership commands distinct.
- During a drag, check preview changes before the first write. Verify a single write at release, zero after restart, keyboard rollback on refusal, cancellation and reset. Confirm that switching profile or theme and applying portable transfers preserve both values.
- Recheck the corner after scrolling in the visible 200 × 200 square. Separate measured token contrast from visual inspection of text near artwork.
