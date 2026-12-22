# L12.5b · Startup and portable capture (#113)

[Accepted diagnosis](lot12-c2.md) · [Plan](lot12-technical-plan.md#l125b-sequence) · [Regression gates](lot12-regression.md#c2-regression-gates)

The owner definitively accepted L12.5b locally **7/7 without additional reservations**, following [L12.5a · 6/6](lot12-c2.md#owner-decisions). **Only variant C is retained.** The common #113 branch starts this step at `9236584`. Its production sources match integrated `1b8787a`. [PR #115](https://github.com/Syht/vault-app/pull/115) integrated both steps at `ac11987a` (same tree as `6509f53`) and closed [#113](https://github.com/Syht/vault-app/issues/113). Grouped native qualification remains outstanding.

## Accepted decisions

1. **Measurements.** Accept the 66 main pairs, including unchanged-binary controls, with the exclusions and separate follow-ups below. In six instrumented warm pairs at 5,000 works with an older identical backup, median paired savings were 407 ms (76.9%) for works and sources, 341 ms (50.4%) for capture, 341 ms (50.4%) for the worker and 356 ms (54.4%) for the second profile wait. The 32 additional checks on open databases used four process pairs. Neither startup nor verified publication has a guaranteed speedup.
2. **First render.** Keep the initial trigger, visibility rules, periodic and resume checks and native admission. [Deferral](#initial-check) could lose a short session's backup opportunity.
3. **Capture.** Retain [two reusable statements](#capture-candidate) to reduce work inside the single read transaction and shorten waits behind it. Keep SQL execution counts, full rebinding, per-work isolation, ordering, existing decoders, all associations, attributions and JPEG handling. Retain the deterministic reader and recovery test.
4. **C+ deferred.** No batch variant was built. The residual 126 ms includes essential work. Revisit only if new evidence isolates enough avoidable work to justify the extra complexity.
5. **Publication and persistence.** Preserve synchronization, verification, restoration and durability. Monitor the JPEG interval and first personal commits on recently copied databases. Keep [#114](https://github.com/Syht/vault-app/issues/114) in its own PR after C2 and before L12.6.
6. **Open observations.** Keep the unexplained 100-work publication and conflicting profile-switch timings in the [L12.6 checks](lot12-regression.md#c2-integrated-qualification). Successful follow-ups do not resolve the anomaly.
7. **Integrity and evidence.** Accept the [validation record](validation.md#l125b--capture-readers-113), independent review and archived evidence with the documented limits. Integrated Windows and physical Android qualification remains due at L12.6.

## Initial check

The independent Architect and coordinator found a counterexample to deferral. [Shell](../frontend/src/app/shell.ts) checks visibility and submits at first render. A due visible session can close, suspend or hide after that submission and before [profile guards](../frontend/src/app/routes.ts) resolve or [Dashboard](../frontend/src/app/dashboard.ts) has its context and layout. The current attempt can already have completed in that interval. Closing cannot guarantee completion of new asynchronous work. Neither a five-minute tick nor a future visible event recovers a terminated session or the previous calendar day.

Navigation completion precedes data readiness. Direct routes, empty Catalog or Library, no profile, auto-selection, selection among several profiles, active profile changes, redirected or cancelled navigation, blocked guards and failed requests provide no common guaranteed later deadline. A timer or idle fallback leaves the same gap. A fallback at the existing deadline preserves the contention. Reserving the portability lock while waiting for the UI would extend refusals and change concurrency. At a later admission, preferences, inventory, mutations and local day can already differ.

Keep first render, periodic and visible-transition checks, hidden suppression and the native operation guard intact. No B or D builds. This is a feasibility decision accepted by the owner, with no claimed experimental scheduling gain.

## Capture candidate

The [dataset loop](../crates/vault-core/src/portability/dataset.rs) creates one [media reader](../crates/vault-core/src/catalog/store.rs) and one [source reader](../crates/vault-core/src/catalog/store/external.rs) per capture. Each closure owns a prepared statement. Each call binds the complete UUID as a BLOB, uses the existing decoders and drops its rows before reuse. Source grouping and result vectors start empty for each work. Single-work callers still create a reader for one call. No connection-wide policy change.

The ID scan, join projections, canonical ordering, missing values and failure propagation remain intact. Genres, contributors and averages already use cached statements. The average and presentation fields still run through the same decoders even where they are omitted from export. For N nonempty works the two families require 2 preparations instead of 2N. **SELECT executions remain unchanged**, including the estimated 26,259 for the base 5,000 fixture. An empty scan also prepares both statements.

The [single transaction](../crates/vault-core/src/portability/staging.rs) still spans metadata, all profiles, associations and one stored JPEG at a time. Capture also serves manual, export and safety paths. The worker becomes available after capture. Hashing, file sync, staging, JPEG validation, integrity checks, rename and pruning remain under portability admission. The unchanged-content path still captures and compares in full when due.

## Windows protocol and results

Use the eleventh local evidence set under `.agent/native-validation/lot12-evidence/113-l12.5b/`. RUN.md describes reproduction. Work ran on the same Windows host and HDD as [L12.5a](lot12-c2.md#reproduction-and-comparability), WebView2 159.0.4402.72, 900 × 650 at DPR 1, locked offline release builds, Rust 1.100.1, Node 24.22.1 and npm 11.19.1. The engine and Angular size warnings remain. All eight disposable SQLite inputs matched the frozen hashes, sizes, counts, schema 11, integrity and foreign keys. Only synthetic data and validation storage were used. No application clocks or durability settings changed.

- A and C are uninstrumented builds with the same production Angular bundle. AI and CI add equivalent native markers, transaction phases and two Shell marks in isolated copies only. Each successful instrumented startup required one initial call and its resolved promise. Native guard occupancy is approximated by the interval inside the command, just after acquisition until just before release. It excludes transport. A second explicit IPC after the first Catalog card checks admission on uninstrumented launches. It can repeat an unchanged capture or itself publish a missing file. The primary stock driver did not persist the pre-call count. Its final files alone cannot prove spontaneous Shell publication, even on first and changed starts. The eight isolated retries do record that count. Consequently uninstrumented peak memory includes this check and the original Shell promise cannot be inferred from that reply alone.
- Each process uses a new database copy, with WebView reuse except for fresh pairs. Old seeds retain the original bytes with a changed day in the name. The changed fixture renames a profile. No-change controls use A twice, with a nominal C label. Repeated strata reverse order across pairs. Some individual scenarios have only one pair. No timing correction, cross-build pooling or historical pooling. Files were checked by count, preserved prior digest, v2 framing digest, logical data including JPEG blocks and stamped fingerprint across matching cases.
- The 134 planned slots comprise 64 UI, 56 instrumented and 14 unchanged-binary controls. Exclude one matched pair as described below, leaving **132 observations in 66 pairs**. A concurrent-build pilot and one timed-out attempt are separate. The fresh A attempt at 5,000 attached but did not observe the Dashboard within 15 seconds. A temporary preparation directory remained after process termination. The replacement pair used two unused WebViews and a 60-second observation deadline. No completed keys were repeated.
- In the excluded 100-work changed pair, C reached the Dashboard at 855 ms. Only the old file was observed before the explicit follow-up. The new verified file was stamped at +125,995 ms. The follow-up may itself have triggered publication. The WebView was visible when checked later. The initial trigger, its visibility at render, admission and outcome are unknown. This is a missed or failed initial publication observation, with no established cause. Four separate alternating follow-up pairs checked the count **before** the explicit call. All eight produced the new file without intervention. The instrumented pair also succeeded. Other stock publication stamps precede the end of the scripted first action, indirect evidence for the initial call. Keep the anomaly open for qualification. No evidence ties it to statement reuse, and retries cannot prove that it never happens.
- The ledger and plan, raw timings, exclusions, tables and scripts remain local. The tables below use milliseconds except native peak working set in MiB (WebView children excluded). A and C are separate medians. Paired values are median C minus A within pairs, unscaled MAD and range. Relative changes are medians of individual percentage differences. Lower counts pairs with C below A. Full dispersion per arm is in summary.csv. The source sub-timer sums per-ID calls. A includes repeated preparation and drop. C prepares once inside the work loop interval but outside that sub-timer, with final drop later. Use worker time for total cost. “works” includes “sources”. “jpeg” includes spool writes and transaction completion. “worker” encloses capture. “wait2” is the second profile job before Dashboard. “promise” includes the Shell round trip. “ready” is the visible populated journey heading, “catalog” the first click to rendered card plus a frame and “usable” spawn to that completed action.

### Instrumented startup with an older identical backup

| Group | Works | Condition | Measure | Pairs | A | C | Paired C − A | Relative | Lower |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| phaseI | 100 | same | works | 3 | 12.1 | 2.0 | -9.3 ± 1.8 [-11.8 to -7.4] | -80.6% | 3 |
| phaseI | 100 | same | sources | 3 | 2.2 | 0.1 | -2.0 ± 0.4 [-2.3 to -1.5] | -94.1% | 3 |
| phaseI | 100 | same | capture | 3 | 46.5 | 5.5 | -41.0 ± 43.3 [-101.4 to 2.3] | -88.1% | 2 |
| phaseI | 100 | same | worker | 3 | 46.6 | 5.7 | -41.0 ± 43.4 [-101.4 to 2.4] | -87.9% | 2 |
| phaseI | 100 | same | wait2 | 3 | 42.0 | 0.5 | -41.5 ± 45.1 [-101.9 to 3.6] | -98.9% | 2 |
| phaseI | 1000 | same | works | 3 | 94.5 | 21.0 | -74.0 ± 0.5 [-89.5 to -73.5] | -80.8% | 3 |
| phaseI | 1000 | same | sources | 3 | 16.6 | 1.2 | -15.4 ± 0.2 [-19.6 to -15.2] | -93.7% | 3 |
| phaseI | 1000 | same | capture | 3 | 177.1 | 83.4 | -93.7 ± 36.7 [-130.4 to -3.0] | -52.9% | 3 |
| phaseI | 1000 | same | worker | 3 | 201.3 | 83.5 | -130.4 ± 10.0 [-140.5 to -3.0] | -62.7% | 3 |
| phaseI | 1000 | same | wait2 | 3 | 195.1 | 64.8 | -130.3 ± 8.0 [-138.6 to -122.3] | -66.8% | 3 |
| phaseI | 5000 | same | works | 6 | 533.8 | 126.2 | -407.4 ± 41.0 [-608.7 to -345.2] | -76.9% | 6 |
| phaseI | 5000 | same | sources | 6 | 97.3 | 7.1 | -87.7 ± 4.9 [-133.9 to -68.5] | -92.9% | 6 |
| phaseI | 5000 | same | jpeg | 6 | 176.6 | 243.1 | 51.4 ± 40.9 [1.6 to 529.6] | 28.0% | 0 |
| phaseI | 5000 | same | capture | 6 | 711.7 | 378.5 | -341.0 ± 49.5 [-713.9 to 188.9] | -50.4% | 5 |
| phaseI | 5000 | same | worker | 6 | 711.8 | 378.7 | -341.0 ± 49.6 [-713.9 to 189.0] | -50.4% | 5 |
| phaseI | 5000 | same | wait2 | 6 | 705.9 | 340.4 | -355.8 ± 53.3 [-713.9 to -269.6] | -54.4% | 6 |
| phaseI | 5000 | same | promise | 6 | 909.1 | 805.0 | -148.0 ± 229.0 [-876.1 to 1,052.0] | -17.1% | 4 |
| phaseI | 5000 | same | peakMiB | 6 | 64.4 | 64.7 | -0.1 ± 0.2 [-0.2 to 0.5] | -0.1% | 3 |
| controlI | 5000 | same | works | 3 | 482.0 | 534.7 | 70.6 ± 17.8 [52.7 to 324.2] | 16.1% | 0 |
| controlI | 5000 | same | jpeg | 3 | 152.9 | 605.8 | 452.8 ± 140.4 [26.5 to 593.2] | 296.1% | 0 |
| controlI | 5000 | same | worker | 3 | 642.9 | 1,150.9 | 508.0 ± 411.1 [96.9 to 920.5] | 79.0% | 0 |
| controlI | 5000 | same | wait2 | 3 | 637.3 | 1,146.0 | 508.7 ± 410.9 [95.7 to 919.6] | 79.8% | 0 |

### Uninstrumented startup and first action

| Group | Works | Condition | Measure | Pairs | A | C | Paired C − A | Relative | Lower |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ui | 100 | same | ready | 3 | 993.0 | 838.0 | -150.0 ± 144.0 [-294.0 to 475.0] | -15.4% | 2 |
| ui | 100 | same | catalog | 3 | 47.7 | 49.6 | 3.5 ± 3.5 [0.0 to 7.7] | 7.3% | 0 |
| ui | 100 | same | usable | 3 | 1,059.0 | 907.0 | -148.0 ± 137.0 [-285.0 to 478.0] | -14.2% | 2 |
| ui | 1000 | same | ready | 3 | 2,272.0 | 2,163.0 | -157.0 ± 1,300.0 [-1,457.0 to 1,159.0] | -5.4% | 2 |
| ui | 1000 | same | catalog | 3 | 46.2 | 52.0 | 6.3 ± 8.9 [-2.6 to 44.2] | 13.8% | 1 |
| ui | 1000 | same | usable | 3 | 2,334.0 | 2,225.0 | -114.0 ± 1,271.0 [-1,448.0 to 1,157.0] | -3.8% | 2 |
| ui | 5000 | same | ready | 7 | 3,431.0 | 1,924.0 | -1,506.0 ± 632.0 [-2,806.0 to 265.0] | -40.9% | 6 |
| ui | 5000 | same | catalog | 7 | 57.3 | 53.6 | 1.0 ± 2.3 [-371.6 to 3.3] | 1.9% | 3 |
| ui | 5000 | same | usable | 7 | 3,701.0 | 1,997.0 | -1,879.0 ± 517.0 [-2,806.0 to 264.0] | -43.3% | 6 |
| ui | 5000 | same | fcp | 7 | 2,177.9 | 1,177.0 | -982.9 ± 719.4 [-2,271.3 to 260.0] | -40.8% | 6 |
| ui | 5000 | same | peakMiB | 7 | 65.2 | 65.1 | -0.3 ± 0.1 [-0.4 to 0.3] | -0.4% | 5 |
| ui | 5000 | first | ready | 3 | 2,130.0 | 2,550.0 | -249.0 ± 299.0 [-548.0 to 4,403.0] | -11.7% | 2 |
| ui | 5000 | first | catalog | 3 | 58.2 | 50.7 | -8.4 ± 0.1 [-8.5 to -4.6] | -14.4% | 3 |
| ui | 5000 | first | usable | 3 | 2,206.0 | 2,615.0 | -254.0 ± 307.0 [-561.0 to 4,394.0] | -11.5% | 2 |
| control | 5000 | same | ready | 4 | 2,608.5 | 4,585.5 | 2,101.0 ± 2,405.0 [-1,871.0 to 7,697.0] | 81.2% | 1 |
| control | 5000 | same | catalog | 4 | 52.6 | 52.5 | 3.1 ± 4.0 [-4.2 to 14.6] | 6.4% | 1 |
| control | 5000 | same | usable | 4 | 2,675.5 | 4,655.5 | 2,105.0 ± 2,410.0 [-1,877.0 to 7,723.0] | 79.3% | 1 |

### Interpretation and C+ decision

In all six warm unchanged pairs at 5,000, work and source reads fell by at least 345 ms, beyond the largest observed absolute same-binary difference for this phase (324 ms). The reduction also appears at smaller volumes. At 1,000 the bare and rich variants saved 83.8 and 84.6 ms respectively in that loop (two pairs each). This is consistent with avoiding repeated preparation, formatting and finalization. No timer isolates compiler CPU. The JPEG interval increased in all six 5,000 pairs, sometimes offsetting the gain. Its median paired increase of 51 ms is below the variation seen between identical executables. Earlier spool activity could overlap different disk work on recently copied files. That mechanism was not measured.

The profile wait fell in six of six pairs. Worker time fell in five. The 341 ms paired median worker improvement is smaller than the 508 ms absolute median difference in the three startup controls. The direction is encouraging but the magnitude depends on storage. One first-backup pair at 5,000 reduced capture from 581 to 389 ms and profile wait from 575 to 383 ms. The changed pair increased capture from 453 to 483 ms. Verified publication moved in opposite directions (24.50 to 18.24 s first, 20.88 to 26.41 s changed). At 1,000 first capture rose from 131 to 179 ms while the JPEG phase rose by 113 ms. Disabled and already-published controls had no capture and profile waits below 0.02 ms. Single pairs establish paths only.

A 1,506 ms median Dashboard gain on unchanged warm starts at 5,000 is within A/A variation. Even FCP differed by 983 ms. From FCP to observed Dashboard the paired median difference was −514 ms (MAD 501, range −1,048 to +5) against controls spanning −525 to +516 ms. CDP polling, scheduling, filesystem cache and uncontrolled host load limit attribution. The fresh WebView pairs at 100 / 1,000 / 5,000 changed by +776 / −3,377 / −7,145 ms, one pair each. There is no reliable end-to-end startup speedup or evidence of a consistent shift to the first Catalog click.

**Defer C+ without building it.** At 5,000 the entire residual work loop takes a median 126 ms, including row decoding, object construction and the ID scan. Only 7 ms are in sources. At 1,000 the loop takes 21 ms. These are ceilings on removable work for these observations. Existing single-ID genre, contributor and average queries still execute, but the measured residual does not isolate a large avoidable share above worker variability. Even eliminating the entire work loop would leave the JPEG spool, verification and most admission time intact. Batching would require deterministic per-ID reconstruction, preserving absent groups, per-role order and attribution scope, plus a connection-specific bind budget and memory checks. The cost and new error surface are disproportionate. No batch boundaries, new parameter limits or combined candidate apply to C. Both readers still bind one parameter.

## Repeated checks and integrity

Four alternating pairs of instrumented processes reopened the same frozen 5,000-work fixture. Within each, four explicit checks after the startup check used the same open database and older identical content. No intervening writes or new files. Reduce each process to its median before pairing. These 32 checks are clustered in eight processes. They are separate from startup and from L12.5a's real timer.

| Metric in ms | A | C | Paired median ± MAD [range] | Largest absolute within-process difference |
| --- | ---: | ---: | ---: | ---: |
| Works and sources | 785.5 | 168.4 | −617.2 ± 30.6 [−720.8 to −576.5] | 81.8 |
| JPEG interval | 225.9 | 244.5 | +32.3 ± 9.8 [−8.7 to +45.1] | 278.3 |
| Capture | 1017.8 | 425.0 | −581.9 ± 29.1 [−744.3 to −547.7] | 278.2 |
| Worker | 1018.0 | 425.2 | −581.9 ± 29.1 [−744.2 to −547.8] | 278.3 |
| IPC through reply | 1217.9 | 637.1 | −567.1 ± 32.7 [−752.9 to −533.5] | 282.3 |

Within-process differences compare the medians of the first and last two checks. They do not measure between-process variability. The work loop consistently improved, and the worker gain survived JPEG variability in this separate experiment. Results do not imply a guaranteed gain for every launch, storage medium or scheduled check.

The first standalone oracle build reused an executable after source copying preserved old modification times. Reject that comparison in full. Rebuild both arms with explicit source timestamps, check compiler activity, source hashes and distinct executable hashes. At fixed export time the five pairs (100 / 1,000 / 5,000 base, bare and rich) matched exactly in length, bytes including all JPEGs, archive SHA-256 and content fingerprint. Each C archive was prepared, restored to a fresh destination and captured again. The resulting bytes and fingerprint matched A. The 5,000-work file was 144,446,547 bytes. The deterministic test also rebinds the same readers across a film with multiple references, a book with none and the film again, independent of UUID ordering. See [automated results](validation.md#l125b--capture-readers-113).

## Concurrency and failure checks

Three alternating AI/CI pairs at 5,000 launched a real daily check after CSV review. A burst 20 ms later requested Dashboard, Catalog, search, pagination, detail, shared JPEG, a rating and an episode change. Confirm the capture phase against the recorded submission timestamps. After both mutations and readback, repeat the reads and change both values again during publication. These are command round trips, including queuing, without route rendering. File contents match the earlier snapshot despite the concurrent edits. The existing mutation tests verify subsequent detection. The same-day rule still skips publication after a stamped backup.

| Instrumented metric in ms | A | C | Paired median ± MAD [range] |
| --- | ---: | ---: | ---: |
| Worker capture job | 721.6 | 325.0 | −435.1 ± 38.8 [−473.9 to −361.1] |
| Dashboard request during capture | 707.5 | 316.2 | −429.0 ± 44.5 [−473.5 to −357.0] |
| First tracking job queue | 712.7 | 324.9 | −425.0 ± 48.3 [−473.4 to −354.9] |
| First tracking service | 4660.2 | 4618.5 | −719.1 ± 113.0 [−832.1 to −41.7] |
| First tracking COMMIT | 4659.0 | 4617.1 | −719.4 ± 112.6 [−831.9 to −41.9] |
| Verified publication | 19910.2 | 20236.1 | +415.6 ± 1123.2 [−707.6 to +1750.1] |
| Daily IPC | 21649.0 | 20762.1 | +78.1 ± 240.7 [−1111.6 to +318.8] |

The paired median savings for the other five reads in the burst span 424 to 429 ms. Their publication-phase medians are 3 to 11 ms on both arms. The first two writes are concurrent, so tracking job order is reported separately from named IPC replies. COMMIT dominates first service with either binary. The second job also waits for the first write. The publication-phase rating and progress differences have mixed signs. These newly copied files, a shared SATA disk, and the changed timing of the spool and sync can all affect this comparison. No general persistence conclusion. If first commits remain slow, separately compare identical settled copies with and without a daily publication before changing persistence. Keep L12.5a's manual experiments separate.

On the rich fixture, profile selection during capture succeeded in every instrumented run. Queue time fell from 182 to 74 ms (paired −108 ms). Service rose from 1133 to 1322 ms (paired +235 ms). Total IPC went from 1353 to 1401 ms, with paired differences +127, +283 and +5 ms. The paired median increase of 127 ms prompted the uninstrumented follow-up below. No change was made to profile writes.

Duplicate daily checks, manual backup and CSV preparation received Busy. A previously prepared confirmation received `csv_preview_busy` before consumption, both during capture and later. Explicit retry with the same token and decisions added exactly one item (5,001 total). Replay returned `review_expired`. The native test separately covers expiry during refusal. The unchanged Angular tests cover decision retention and uncertain transport. No guarantee of shorter portability lock occupancy follows from faster capture.

Fixed-date real daily IPC at 100 and rich 1,000 matched both standalone oracle hashes and fingerprints. Killing CI during staged JPEG insertion preserved the older archive. Relaunch completed publication and cleared the interrupted workspace. A deletion-denying handle on the partial file produced `unavailable` without replacing the prior valid file. Relaunch and manual retry succeeded.

The [#114](https://github.com/Syht/vault-app/issues/114) scenario reproduced on instrumented C (CI) with retention one. After the new verified file appeared, the locked previous file prevented pruning. Two successful checks still left both. Re-saving preferences retained the new file with its original digest. No observed loss or aggravation. The defect remains open for its own PR.

### Uninstrumented follow-up and recommendation

Three additional 5,000-work pairs used the same action burst on uninstrumented builds. Times run from invocation through actual IPC resolution, with no rendering. The first burst targets capture and the later requests target publication. Only AI/CI establish internal phase alignment.

| Command in ms | A | C | Paired median ± MAD [range] |
| --- | ---: | ---: | ---: |
| Early Dashboard | 990.3 | 295.1 | −690.0 ± 266.8 [−969.3 to −423.2] |
| Early rating | 3741.5 | 3056.7 | −684.8 ± 156.7 [−1541.7 to −528.1] |
| Early progress | 4652.1 | 3490.1 | −609.4 ± 234.5 [−2396.8 to −374.9] |
| Daily IPC | 24119.7 | 18403.9 | −5817.1 ± 59.5 [−5876.6 to −1842.4] |

The other five early reads saved 690–696 ms in paired medians. These bursts show a tangible benefit to reads arriving behind capture. The much larger change in total daily time conflicts with the instrumented series. Later writes also differ across series. There is no basis for attributing these changes to statement preparation or promising faster publication.

Four uninstrumented rich profile-switch pairs did not reproduce a consistent slowdown. Median IPC was 1399 vs 1331 ms, paired −113 ms (MAD 190, range −425 to +498). Keep the contrary instrumented result visible. Neither a profile gain nor absence of small shifts is established.

The owner accepted the recommendation to retain C alone for lower work-read cost and shorter contention. Keep the scheduling decision, defer C+, leave publication and persistence alone, and preserve complete comparison. Monitor the unexplained initial publication, profile switch and first writes at integrated qualification. The current evidence cannot certify every startup or predict a physical Android result.

## Independent review and disposition

The GPT-6.2 Sol Medium Reviewer examined the diff, scripts, traces and validation logs read-only. No blocking finding or disagreement on C alone. The review confirmed the transaction boundary, per-ID reset, corrected archive comparisons, CSV admission and retention outcome. It prompted clarification of the source-call timer, the instrumented fault build and the limits of post-check file counts. At L12.6 observe initial visibility, the Shell reply and the files **before any fallback IPC**. Keep the adverse instrumented profile-switch result alongside the four uninstrumented pairs.

The owner reported that external analysis of the 20-file ZIP confirmed the ledger counts, paired calculations, four byte-identical recomputed tables, eleven negative aggregation cases and consistency of the Rust diff. The local closeout independently regenerated ten tables from the extracted ZIP. The Windows builds, native IPC, fault injection and restoration exercises ran locally. The external analysis reviewed their evidence.

The 187 ledger rows include 132 main observations, two matched exclusions, one timeout, one pilot and 51 separate scenarios. The local archive includes REVIEW.md and scripts. The external package is `.agent/artifacts/113-l12.5b-review.zip`. Keep both through L12.6 acceptance. The separate [#114 design](lot12-retention-recovery.md) reuses the C2 retention evidence and adds isolated Windows characterizations.
