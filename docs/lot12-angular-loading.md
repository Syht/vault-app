# Angular loading and shared styles · L12.5d · #121

**[Corrected candidate accepted locally, 3/3](#local-acceptance). Integrated.** [PR #122](https://github.com/Syht/vault-app/pull/122) integrated C4 at `34dfddb` (same tree as `2d96320`) and closed #121. The following measurements and initial review describe the first C4 candidate. [Issue #121](https://github.com/Syht/vault-app/issues/121) follows [the accepted plan](lot12-technical-plan.md#ten-accepted-decisions). [PR #120](https://github.com/Syht/vault-app/pull/120) closed #119 at `dc312737e13d77286bf90d08c10d3a45998d534d`. Its Git tree matches the accepted C1 tip `ad38151b`. This is the immediate reference. The [L12.4 extraction record](lot12-work-detail.md) describes the eager implementation before C4.

## Production output

[Historical L12.1](lot12-measurements.md#production-build) reported 765.97 kB initial including 27.46 kB global CSS, 164.45 kB estimated transfer and an 11.22 kB Catalog stylesheet warning at `f3e4aa1`. Rebuild integrated L12.4 (`1b8787a`) and the C1 frontend with the same Angular 22.3.3, CLI 22.3.1 production options and Node 26.15.0 as the experiments below. Raw bytes use the actual output lengths. Transfer estimates are CLI decimal kB. The initial column includes 27,866 bytes of global CSS in every row.

| Build | Initial JS | Initial | Transfer | Lazy JS (files) | Initial + lazy | First Catalog | First detail |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Integrated L12.4 | 748603 | 776469 | 165.73 | 85889 (4) | 862358 | 0 | 0 |
| Integrated C1 | 760466 | 788332 | 168.24 | 85889 (4) | 874221 | 0 | 0 |
| Lazy Catalog only | 577474 | 605340 | 138.02 | 267289 (9) | 872629 | 181198 | 0 |
| One shared route entry | 473346 | 501212 | 119.29 | 370960 (11) | 872172 | 284716 | 284716 |
| Separate routes | 473354 | 501220 | 119.30 | 372309 (14) | 873529 | 216849 | 104744 |
| Separate routes with one style copy removed for sizing only | 473354 | 501220 | 119.30 | 368857 (14) | 870077 | 216849 | 101292 |

First access counts incremental bytes from Dashboard, following static imports recursively and counting each file once. All browser files, including unchanged public assets, total 2,644,406 bytes on C1 and 2,643,714 on the separate candidate. Angular excludes the 407-byte synchronous theme initializer and HTML from the initial budget. Browser traces confirm the initializer, stylesheet and main module at startup. The local WebView reads embedded resources. CLI transfer estimates cannot predict disk, parsing, execution or elapsed time.

**Recommendation 1.** Keep separate `loadComponent` imports in [routes.ts](../frontend/src/app/routes.ts). The type-only references retain guard typing. All eight list, creation and edit routes reuse one loader. All three detail origins use the existing route factory. No URL, guard order, data, router options, preload, resolver, store or lifecycle change. Shell, Dashboard, profile management, recovery, settings, translations, portrait and rating display stay eager. The first-render, visibility and periodic backup hooks stay in Shell. The Catalog client moves out of main.

- Startup drops by 287,112 bytes (36.4%). The initial warning remains at 1,220 bytes above 500 kB with 498,780 bytes to the 1 MB error limit. The largest component sheet is Catalog at 8,005 bytes with 1,995 and 3,995 bytes to the 10/12 kB thresholds. No budget or dependency change.
- Catalog first requests nine chunks including its 133,084-byte page, discovery, ordering, picker, CSV templates, collection editor, cover and source controls. The 69,198-byte detail module includes tracking, rating input and work collections. Detail first requests five chunks. The two paths share 35,546 bytes, including the Catalog client, fields, sources and cover editor. After Catalog, detail needs one more file. After detail, Catalog needs 181,303 more bytes. The other existing entry points include CSV import, enrichment, collections and sagas.
- Grouping saves three output files and 1,357 bytes across the build. It also brings list and form dependencies to every first detail visit and tracking to every first list. Separate entry points require no new barrel. Angular emits small shared modules including 221 bytes for saga names and 837 bytes for RxJS interop. There is no manual split for these helpers. The observed cost includes module discovery and first execution.

**Recommendation 2.** Keep [catalog-shared.scss](../frontend/src/app/catalog/catalog-shared.scss) scoped in both components. The earlier L12.4b result of 3,481 bytes predates the final L12.4 styles. The current build records a 2,309-byte component input after optimization and two identical 3,445-byte scoped strings in the JS. Removing the detail reference in an isolated size-only negative control saves 3,452 deferred bytes including syntax (0.4% of combined output) and zero initial bytes. That incomplete build cannot render a correct detail. Moving common selectors such as `.status-pill`, `.genre-tags` and `.catalog-page .dialog p` to global CSS would add startup work and could reach descendants, change specificity or alter rule order. A Sass include alone would still emit both copies. Keep the existing cascade and encapsulation.

## Browser trials

Playwright Chromium on loopback with simulated IPC, fresh contexts, the populated Dashboard fixture and a 1,440 × 900 viewport. Four rounds alternate the order of the five builds, with two distinct paths per build per round. Each measurement starts at navigation time origin for the Dashboard DOM marker or at the click for a transition. A transition ends one animation frame after the target card or heading is observed. These elapsed values include data and rendering work. The Dashboard marker precedes any guarantee of physical display. Local compilation was active during these exploratory browser observations. Small samples and competing load limit comparisons.

| Median ms | Dashboard (8) | Catalog first (4) | Detail after Catalog | Detail first from Dashboard (4) | Catalog after detail | First list return from Catalog path |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| L12.4 | 95.4 | 39.9 | 32.4 | 37.4 | 32.0 | 33.6 |
| C1 | 93.4 | 37.9 | 32.5 | 39.2 | 30.6 | 33.2 |
| Catalog only | 94.6 | 49.0 | 33.7 | 34.0 | 49.8 | 33.0 |
| Grouped | 102.8 | 83.3 | 33.5 | 49.0 | 30.0 | 33.1 |
| Separate | 79.6 | 59.5 | 39.3 | 40.3 | 45.1 | 33.4 |

Keep the unfavorable first-use values. First Catalog reached 115.9 ms with separate entries and 192.5 ms grouped. Dashboard reached 665.1 ms with Catalog alone. No attribution to a specific external cause. All 40 runs matched the expected chunk sets and loaded no extra module on the repeated path. The sampled target rectangles were stable across the two observed frames. The check cannot exclude every transient paint.

## Windows production WebView and IPC

Two locked release binaries with the same integrated Rust code, isolated identifiers and scratch storage, embedding the respective production builds. Windows WebView2 159.0.4402.72 at 900 × 650. Each launch starts with a new WebView directory and a copy of the frozen C2 synthetic 1,000-work database. Four pairs alternate C1 and separate routes. Pairs 0 and 3 open Catalog first, pairs 1 and 2 open a Library detail directly from Dashboard. Daily publication is disabled for these timings. The first-render check still occurs once per initial page. Keep two C1 pilots outside the comparison.

| Elapsed ms | C1 | Separate |
| --- | ---: | ---: |
| Process to observed Dashboard link, min / median / max | 4526 / 5338.5 / 7014 | 4963 / 5944 / 6603 |
| Theme script request to observed Dashboard link, median | 153.1 | 145.9 |
| Main resource duration, median | 13.7 | 10.8 |
| Catalog first, both observations | 61.5, 46.0 | 90.8, 65.5 |
| First detail after that list | 77.6, 71.9 | 52.4, 68.7 |
| First detail from Dashboard | 50.4, 47.7 | 67.6, 59.2 |
| Catalog after that detail | 59.3, 60.2 | 70.5, 60.3 |
| First list return, observed range across both paths | 103.4–122.9 | 109.0–119.9 |
| Repeated detail, range | 24.8–27.3 | 22.6–24.9 |
| Repeated return, range | 22.9–28.0 | 27.6–30.3 |

- Whole-launch differences in pair order were +773, −411, −529 and +1,404 ms. They include fresh profile initialization, native startup and observation over CDP. The renderer interval aligns the page time origin with the host clock and includes selector detection. The main entry measures local resource timing alone. No reliable whole-launch speedup or slowdown follows from four pairs. No cold OS cache guarantee.
- First Catalog resource requests spanned 12.9–13.7 ms and the following detail 4.3–4.5 ms. Detail first spanned 9.3–9.9 ms. Catalog after that took 10.5–11.8 ms for the remaining resources. These spans overlap other work. Each view rendered, both direct paths also loaded after a document navigation and no repeated route required another chunk.
- IPC entries for list reads had medians of 3.9 and 4.2 ms. Media reads were 3.6 and 2.8 ms. The disabled backup check took 12.9–17.3 and 17.4–19.8 ms respectively. Resource Timing cannot distinguish transport, queueing and SQLite. A second Dashboard read appeared on departure in all four split runs (3.2–3.9 ms) and none of the reference runs. This is consistent with the profile guard refreshing context while Dashboard remains mounted during the asynchronous import. No writes or repeated loop observed. Changing profile or refresh semantics for this read is out of scope.
- The separate offline check enabled daily publication. External DNS resolution was restricted from launch, background networking disabled and the WebView directory absent. CDP offline emulation was active 1,388 ms after process start, before the first script request at about 4,741 ms. The WebView reported offline at Dashboard and after direct reload. The first Catalog and detail visits, repeated visits, direct detail reload and return worked. Recorded HTTP resources used only Tauri and IPC localhost origins. A spontaneous backup check completed in 4,072.2 ms. One 28,889,505-byte daily file passed its trailing SHA-256 check before reload and remained the only daily. No explicit fallback call. This checks embedded availability and publication during use. Physical disconnection, full restore and integrated Android behavior are outside this run.
- In the first offline attempt the harness asserted a completed resource entry immediately after navigation, while preparation directories still existed. It stopped the process before observing completion. Retain the interrupted trace separately. The successful replay waits for the IPC entry and checks the file before any reload. No application change or durability conclusion from the interruption.

## Regression, review and limits

- Angular 233 tests across 19 files, ESLint, Prettier and production build passed. Existing routed tests exercise pending writes, draft cancellation, profile generations and stale responses. No new business rule or permanent suite was needed. Native builds retain the known ts-rs warnings. No change to contracts, budgets, schema, backend or backup timing policy.
- The existing simulated regression harness compared 264 pairs across lists, WorkDetail, discovery, relationships, covers and editing, random selection, dialogs, CSV, empty lists and Dashboard. All matched in pixels and recorded geometry. An additional 36 pairs cover direct Library detail, keyboard return to the focused card and reopening the focused heading in French and English, light and dark, 320, 390 and 1,440 px. Same PNG bytes, control boxes and focus, no page overflow. First observed detail grid and list heading flex were present. Existing historical exceptions remain in the [regression register](lot12-regression.md).
- With no active profile the guard redirected before any lazy module request. A deliberately delayed Catalog response could not replace a later focused Library detail. A subsequent list visit worked. A separate injected failed Catalog request produced the expected browser console error. Dashboard remained visible. A second navigation and direct reload worked in that browser. No new automatic recovery, preload or cache. No assertion about a permanently missing asset or all WebView failure modes.
- Independent read-only review and native follow-up were favorable. The initial reservation on offline startup was resolved by enabling emulation before script loading. Keep the extra read, native sample sizes, clock boundaries and lack of an IPC breakdown visible. No material routing, isolation or data-integrity finding.
- **Original proposal, subsequently retained subject to the post-write checks.** Retain separate loaders for the smaller startup graph and independent direct access, accepting the measured first-use cost and unchanged warning. Preserve the two scoped style copies. The net bundle reduction is only 692 bytes. No claim of a smaller installer or predictable startup gain. Integrated Windows and physical Android acceptance remains in L12.6.

## Reproduction

Use the C4 evidence paths in the [technical plan](lot12-technical-plan.md). The technical kit includes a full patch, input hashes, scripts, raw build graphs, logs, paired timings and offline audit. The graphics kit contains simulated captures and geometry. Reference and candidate in the isolated runs use `main-HLVW7FJ6.js` and `main-CWTMLR6M.js`. The workspace candidate emits `main-ED4LYJV5.js` (119.37 kB estimated initial transfer). Module paths differ through the dependency junction. All tracked frontend inputs matched the isolated candidate. Every emitted browser file matched after substituting generated module filenames. No comparison depends on mixing these builds.

## Confirmed writes and deferred navigation

### Owner decisions and initial failures

The first C4 review retained six decisions. Keep independent loading despite first-use latency and the extra Dashboard read. Keep both encapsulated style copies and the unchanged budgets, accepting the original 1,220-byte warning excess. Require post-write failure checks before acceptance. Preserve the first qualification within its scope through L12.6. Deliver the complete application and tests together, followed by documentation. External analysis verified the original manifests, supplied files, patch, graphs, statistics and visual comparisons and read the Angular and native logs.

That additional check **failed** on the first split build. In four fresh WebView2 processes, blocking just the first destination script after the IPC reply left the original form or the deleted detail active. Both showed “Could not complete the request. Please try again.” or “Impossible de terminer l’opération. Réessayez.” SQLite already contained the creation or reflected the deletion. A second submission invoked creation again and triggered identity review. Explicit distinct confirmation produced two UUIDs in the English run. Both deletion retries invoked deletion again. Refusals and lost replies were separate simulations. The owner confirmed both findings after external review of the unchanged post-write supplement.

The five complementary decisions guide this correction.

1. Complete the form on acknowledgement. Retain the saved or reused identity, destination and feedback. Offer navigation alone on retry.
2. Remove deleted detail and controls immediately. Preserve the original list target and query parameters.
3. Keep refusals and missing acknowledgements on the existing error paths. Never infer success. Respect guards and invalidate obsolete results.
4. Keep recovery local to the Angular views. Show the outcome in both languages and direct keyboard focus to the available action.
5. Require permanent tests, both native failure injections in both languages, visual rechecks and independent review before resubmission. Keep one issue and one future PR.

### Corrected candidate

[WorkWriteResult and its notice](../frontend/src/app/catalog/work-write-result.ts) are shared by Catalog, WorkDetail and enrichment. They hold navigation arguments and a local outcome, with no mutation callback, storage or global error interceptor. A rejected navigation explains what failed after the confirmed write. A false result or interrupted departure offers a neutral confirmation if the view survives. The notice stays out of the way of another active navigation. Retry disappears while the request runs. Leaving discards this local state. A new visit does not replay a write.

Manual creation, editing, identity decisions, Library additions and provider confirmations preserve their own destinations. The provider may target the Library from Catalog. Library feedback uses the existing created, added or already-present distinction. The ignored-cover warning survives. The existing refusal and unknown-response paths can still require checking data before retrying. There is no new guarantee of idempotence for unacknowledged writes. Successful navigation retains existing behavior. No Core, IPC, SQLite, data-format, backup-policy or budget change.

**Review history.** Two new DOM tests failed before correction alongside 104 passing tests. The first implementation needed a wait for the routed view to render. Independent read-only review then identified an object-identity check that discarded equivalent profile refreshes and an inaccurate failure message for concurrent navigation. The second version passed 114 targeted tests at 502,113 initial bytes (`main-52TKGDL4.js`). Its 264 nominal pairs matched. The earlier recovery matrix used `main-I5DZ6F63.js`. Neither is the final native qualification. The final change also keeps an outstanding local addition through a cancelled departure, suppresses automatic redirection after interruption and reports the precise Library outcome. It uses the search request bound to the logical profile and generation. Replacement, destruction and actual context changes invalidate obsolete results. The reviewer rechecked the changes and examined the final evidence. Both original findings were resolved. Verdict **approved with reservations** for the evidence limits below, with no outstanding significant code finding.

### Final production graph

| Bytes | C1 | Initial C4 | Corrected C4 |
| --- | ---: | ---: | ---: |
| Dashboard initial | 788332 | 501220 | 502235 |
| Dashboard and direct detail | 788332 | 605964 | 610896 |
| Dashboard and Catalog | 788332 | 718069 | 723015 |
| Both routes visited | 788332 | 787267 | 792614 |
| Deferred JS | 85889 | 372309 | 377055 |
| All JS and CSS | 874221 | 873529 | 879290 |

The final workspace build `main-LTNTWBKW.js` contains 474,369 JS bytes plus 27,866 global CSS bytes at entry (119.37 kB estimated combined transfer). Startup saves 286,097 bytes (36.3%) against C1. The original C4 comparison changes by +1,015 initial bytes with the new translations. All 134 entry inputs, including 36 application modules, match after normalizing the dependency junction. The result view lives in one additional deferred module of 3,516 bytes (`chunk-CN-P5ef9.js`), shared by Catalog, detail and enrichment. Catalog now loads 220,780 bytes in ten chunks and direct detail 108,661 in six. They share 39,062 bytes. Visiting both costs 4,282 bytes more than C1. The entire JS and CSS output costs 5,069 bytes more than C1 and 5,761 more than initial C4. The complete browser directory totals 2,649,475 bytes.

The initial warning exceeds 500 kB by 2,235 bytes with 497,765 bytes left before the error. Component styles measure 8,005 bytes for Catalog, 3,387 for detail, 4,147 for discovery, 3,156 for enrichment and 270 for the notice. The largest sheet retains 1,995 and 3,995 bytes of headroom. The two scoped 3,445-byte strings remain. Reuse earlier timings and offline emulation only for the original split design. The correction adds a small shared request on first use. No new startup or latency claim.

### Revalidation and limits

- Final build, ESLint, Prettier, 119 targeted and 248 total Angular tests in 19 files passed. Fifteen additional tests cover repeated failures, guard release, cancellation, stale results and equivalent write branches. The native validation build retains the known ts-rs attribute warnings.
- Six fresh Windows WebView2 159.0.4402.72 processes used the final browser assets and the same integrated Rust code with isolated storage. Each started from a separate frozen 100-title copy with daily backups disabled. The deletion setup inserted one distinct disposable title before observation. CDP blocked only `chunk-B38MISEs.js` for direct creation or `chunk-DopOKGYC.js` for direct deletion. The asset was absent from the source document before submission. The first blocked request started after the write response. Both languages passed both scenarios. A second attempt with Enter failed again. After unblocking, Space recovered in the same document. No persistent failed-import cache was observed in this engine. Two unblocked controls also passed.
- One create or delete IPC per measured operation, no identity call. In both creation runs 100 became 101 with the same UUID in SQLite, route and reloaded detail. The heading regained focus. In both deletion runs 101 became 100. No stale controls remained, the list opened and direct IPC returned `missing_media`. Focus after returning to the list was on the document as in the unblocked control. Other media row digests matched throughout. Read-only SQLite results matched after reload and process termination. The native traces include actual requests and resource timings. Raw CDP send events alone are not a count of mutations. Process exit is distinct from a power-loss test.
- Simulated IPC on the production frontend covered 24 recovery views across both themes, languages and 320, 390 and 1,440 px. All result panels and focused retry controls were in view without horizontal overflow, including submission from the end of forms scrolled by 412–1,087 px. Two failed loads followed by keyboard recovery left one write. Eight busy or lost-response controls never showed a confirmed result. Two late import failures stayed on the chosen Dashboard. Direct enrichment retained the title and query after identity review and a single application. Fixtures are in-memory. Refusals, lost replies and concurrency here provide no native persistence evidence.
- **298/300 nominal pairs identical.** All indexed geometry matched. The standard run matched 262/264 and the bilingual keyboard run 36/36. Both R2-08 sort frames at 390 px matched the historic alternate paint exactly. A separate 42-case replay matched 41, retaining that same light frame. See the [regression record](lot12-regression.md#c4-loading-follow-up). No threshold, reference or mask changed.

Persistent missing assets, physical disconnection and hardware power failure are outside this evidence.

## Local acceptance

The owner accepted `main-LTNTWBKW.js` **3/3 without further remarks**. PR #122 integrated that tree into `main` at `34dfddb` and closed #121. The [six initial decisions and five complementary decisions](#owner-decisions-and-initial-failures) remain in effect. The corrected measurements below supersede the original warning allowance.

1. **Confirmed writes.** Retain the Angular correction. Retry only navigation after confirmed creation or deletion. Keep profile and generation checks and separate handling of refusals and uncertain replies.
2. **Loading and budgets.** Accept 502,235 initial bytes, down 36.3% against C1, with 2,235 bytes above the warning and 5,069 additional bytes across all JS and CSS. Keep independent loading, scoped styles and existing budgets. The timings and offline emulation apply to the first split candidate. First access can cost more and overall startup is not guaranteed to improve.
3. **Qualification.** Accept 248 Angular tests, six real Windows runs, 24 recovery views and 298 identical pairs out of 300. Accept both historical R2-08 renders with unchanged geometry. Preserve the [review limits](#revalidation-and-limits) and keep all five archives and separate local evidence outside Git through L12.6 acceptance.

External analysis checked both new archives, the hashes of the three earlier archives, the patch, build graphs, supplied results and screenshots. It reviewed the Angular and Windows logs without rerunning those tests. Integrated Windows and physical Android qualification remains scheduled for L12.6.

## Comparison display #133

Production Angular build bytes on Node 26.15.0 and npm 12.2.3 with the unchanged lockfile. D03 and both D06 experiments start from D05 + D07 independently.

| State | Initial | Deferred | JS + CSS | Global CSS | Largest scoped |
| --- | ---: | ---: | ---: | ---: | ---: |
| `eca07f9` · main-57NNPAHX | 509654 | 399318 | 908972 | 29374 | 8005 |
| D05 | 509654 | 399054 | 908708 | 29374 | 8005 |
| D05 + D07 | 509474 | 399054 | 908528 | 29374 | 8005 |
| D03 rejected | 509474 | 398789 | 908263 | 29374 | 8005 |
| D06 host label rejected | 509305 | 399054 | 908359 | 29374 | 8005 |
| D06 explicit name · main-K22C74HF · accepted locally | 509352 | 399054 | 908406 | 29374 | 8005 |

D05 saves 264 deferred bytes. D07 and the retained D06 save 180 and 122 initial bytes respectively. The accepted change reduces initial output by 302 bytes and total JS/CSS by 566 bytes. Neither rejected experiment contributes to these savings. The CLI initial transfer estimate rises from 120.85 to 121.01 kB.

The six deferred entries remain separate. Catalog and WorkDetail keep their own 139731 and 76467 bytes. Static closures remain 231188 in ten requests and 116655 in six, sharing 40188 bytes. The rejected D03 variant adds 430 bytes to Catalog and saves 265 on Sagas. AppearanceSettings goes from 4269 to 4186 scoped bytes and Shell from 5342 to 5243. Detail stays at 3396, CSV at 5895, enrichment at 3119 and catalog-shared at 2309. Scoped compilation sizes are distinct from their contributions to minified JS.

CSV entry 37907 → 37566, enrichment 27209 → 26810. One additional 476-byte deferred file shared exclusively by those routes reduces aggregate output by 264 bytes. First CSV access goes from 45800 bytes in three requests to 45935 in four. Enrichment goes from 67666 in five to 67743 in six. From Dashboard, CSV then enrichment requests 4 + 4 chunks, reverse order 6 + 2, compared with 3 + 4 and 5 + 2. Observed repeat visits requested no additional chunks. R01 accepts this first-use cost. These observations use Chromium with simulated IPC. Verify native first access in L12.6. Chromium direct visits match production graphs in both themes. The unchanged static 407-byte theme-init.js is requested separately and excluded from Angular totals. Initial warning remains 9352 bytes over 500 kB. Budgets unchanged. No startup or latency conclusion.
