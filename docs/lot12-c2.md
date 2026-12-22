# L12.5a · C2 startup and daily backups

[Issue #113](https://github.com/Syht/vault-app/issues/113) · [Plan](lot12-technical-plan.md) · [Historical measurements](lot12-measurements.md) · [Validation](validation.md)

Diagnostic only. PR #112 merged at `1b8787a4c5106761835282987a7dd87ff4c4bea4`. Its tree matches `ae78b4447723658004dab29fc2648968899a836a`, including all 183 final input hashes. GitHub reports #100, #101, #109 and #111 completed. Rehashed all nine primary sets (3,716 entries), nested visual manifest (25), #109 (1) and Library quick-add (8). Retain these and the independent local C2 evidence through L12.6 acceptance. Grouped Windows and physical Android acceptance remains open.

## Owner decisions

The owner definitively accepted L12.5a **6/6 without reservations**. The owner also reported that an external analysis of the 20-file package confirmed the 137 unique records, queue delays, paired personal-write differences and retention defect. These decisions govern the earlier options discussed below.

1. Accept the Windows diagnosis on `1b8787a`, independent review, [validation record](validation.md#l125a--c2-characterization-113) and documented limits. Preserve the frozen fixtures and separate campaigns through L12.6 acceptance.
2. Approve an isolated feasibility experiment for initial route coordination. Keep periodic and resume checks. Preserve the current trigger if any backup opportunity is at risk or latency shifts to Catalog, profile switching or the first real edit.
3. Evaluate prepared statement reuse for works and sources independently. Consider bounded batches only after measuring the remaining cost. Apply the [C2 regression gates](lot12-regression.md#c2-regression-gates) to both.
4. Defer the unchanged-content shortcut. Keep full capture and comparison when due. No cache or change indicator. The proposed SQLite counters cannot establish continuity across all writes, imports, restores, database reopenings and inventory changes.
5. Defer publication changes and general persistence work. Keep file sync, archive reopening, integrity checks and JPEG validation. Keep both write campaigns separate. If subsequent campaigns still show slow first writes, propose a focused check on settled files before considering wider changes.
6. Track the reproduced P2 retention defect in [#114](https://github.com/Syht/vault-app/issues/114) and its own PR after C2, targeting completion before L12.6. See the subsequent [accepted recovery policy](lot12-retention-recovery.md#accepted-design-and-phase-2-status). No retention fix belongs in #113.

The owner subsequently accepted [L12.5b locally, 7/7](lot12-c2-results.md#accepted-decisions). Only C was retained. The first-render check stays in place and C+ is deferred. This document preserves the original diagnosis and options. [PR #115](https://github.com/Syht/vault-app/pull/115) integrated both steps at `ac11987a` (same tree as `6509f53`) and closed [#113](https://github.com/Syht/vault-app/issues/113). The later [retention investigation](lot12-retention-recovery.md#evidence-and-risk) tested the preference and clock-ordering risks identified below.

## Code map

1. [Native initialize](../crates/vault-tauri/src/native.rs) resolves installation storage, waits for the blocking lock and writability probe, initializes portability (including interrupted-work cleanup) and discovery preferences, then resolves the selected database. [Profiles::start](../crates/vault-core/src/profiles.rs) waits for the dedicated SQLite thread. [Open](../crates/vault-core/src/profiles/schema.rs) enables foreign keys and timeout, builds a reference schema, checks version, fingerprint, integrity, foreign keys and genres. Store may persist selection of a sole profile. Only then does native build the hidden WebView and apply desktop configuration.
2. Angular bootstraps [Shell](../frontend/src/app/shell.ts). The [initial route and Dashboard guard](../frontend/src/app/routes.ts) each check profile state, with a fallback selection for one profile. [Dashboard](../frontend/src/app/dashboard.ts) needs an active context and layout limit. It rejects stale responses. A painted shell, a populated journey section and successful navigation to rendered Catalog cards are three distinct milestones.
3. Shell schedules after render, every 300 seconds and on visibility changes. Hidden callbacks return. Each visible callback sends local calendar day and UTC export time. [Daily IPC](../crates/vault-tauri/src/native/portability.rs) claims a nonblocking shared operation guard, reads preferences (default enabled, keep three) and lists private files. Any stamp for today ends the check even after later edits. Otherwise compare against the first stamped daily in descending modification time and ID order. The [inventory](../crates/vault-core/src/portability/inventory.rs) uses filenames and file metadata. It does not open old payloads for this decision. Unstamped dailies count toward retention. Duplicates during the guard get Busy. Shell ignores Busy and signals other failures.
4. The bounded worker queue serializes ordinary requests and [capture](../crates/vault-core/src/portability/staging.rs). A read transaction gathers [metadata](../crates/vault-core/src/portability/dataset.rs), [foundation rows](../crates/vault-core/src/portability/dataset/foundation.rs) and one stored JPEG at a time into a private spool. No image re-encoding here. Capture returns after commit and spool flush. Subsequent ordinary writes can commit while verification uses the earlier snapshot. An empty first snapshot exits without publication. Otherwise a blocking task normalizes export time to null and hashes length-framed metadata and spooled bytes. Equality leaves the old stamp intact. A later check therefore starts again.
5. Publication writes framed metadata and JPEGs with a digest to a fresh partial, flushes, syncs and closes it. Reopening checks framing, limits and digest, spools images again, decodes metadata, creates staging SQLite, validates domain data, inserts works, sources, associations and libraries, validates each JPEG, commits and closes. It removes the staging spool, reopens SQLite with integrity checks, drops staging, renames, then prunes daily files. Directory sync is Unix-only. Workspace cleanup on drop is best effort. A failure after rename can leave a visible same-day file and outstanding retention work. See the reproduced case below.
6. Portability admission spans the whole operation, including verification and pruning. CSV preparation, confirmation, manual backup and restore compete for it. A live preview rejected before consumption gets `csv_preview_busy` and keeps its original expiry. Other errors require fresh review. Restore additionally holds the worker for verified safety publication, transactional replacement and context invalidation. Do not extrapolate daily responsiveness to restore.

### Work counts inferred from code

For the base fixtures, one capture executes a profile query, ID scan, library and cover-index queries, five foundation scans, one membership query per saga, one JPEG query per cover and five reads per work (media, genres, contributors, averages and joined sources). That gives 9 + 5N + N/20 + N/5 SELECT executions, excluding transaction control and SQLite internals. No sort scopes here. The average and several presentation fields read by [read_media](../crates/vault-core/src/catalog/store.rs) do not enter the portable work. No per-statement timing or physical disk-read counter is implied. Each unchanged comparison writes and rereads the full JPEG spool once, with additional logical SQLite reads. OS caching is uncontrolled.

## Reproduction and comparability

Use the local `.agent/native-validation/lot12-evidence/113-l12.5a/RUN.md` and scripts on a dedicated Windows desktop with private storage. The independent v0.5.0 measurements include interrupted launches and a separate core publication probe. They cannot establish a regression or gain against this series. C2 uses the integrated L12.4 tree, locked production builds, real IPC, WebView2 and loopback CDP. First-use means a new WebView directory on a running host. No machine cold boot, system clock manipulation, provider calls or private user files.

L12.1 generator, third database per volume, same CSV sizes and six-type cycle. Schema 11, integrity and foreign keys checked before use. One profile, 60% membership, 20% repeated 800 × 1200 JPEG, five members per saga, no external references. SQLite sizes 3,096,576 / 29,233,152 / 145,248,256 bytes differ from historical sizes by 0 / +8,192 / −12,288 bytes. UUIDs and timestamps vary. Match by composition and reuse the exact frozen C2 files within comparisons. At 1,000 only, bare deletes covers without vacuum. Rich adds a second profile, 200 personal JPEGs and 167 attributed TMDB references alongside 200 shared JPEGs. Rich changes multiple factors together.

Use a new storage copy per process. Seed once from genuine verified daily output. Keep today's name or replace only the local day component with 2020-01-01. For changed content rename the synthetic profile before launch. Rotate five conditions through five warm slots and reverse size order on alternate rounds. Alternate fresh off and first pairs. Exclude seeds, fault, timer and control runs from these strata. Wait for the daily completion marker and a settling interval before termination. The marker is emitted on drop just before guard release, including on errors. It excludes the final IPC reply. Shell-triggered rows corroborate the paths with markers and file counts but do not record the resolved promise. Record that result explicitly for any candidate. Check file counts. Only the explicit interruption probe kills an in-flight publication.

Spawn uses host wall time before process creation. Native events use system microseconds, worker wait and service use monotonic elapsed times, CDP observes the visible populated heading, and paint uses browser FCP relative to spawn. Catalog click through first card plus a frame is a scripted first action. It includes routing and rendering. CDP attachment and polling can miss earlier readiness. Queue wait is from submission to dispatch, service includes reply delivery. The final trace identifies job categories. Profile and tracking subtypes require chronology. The earlier timer trace has unnamed jobs. Back-to-back phase intervals include logging and small intervening work. Windows scheduling, filesystem cache, antivirus, GPU load and power state are uncontrolled. Raw events, medians, unscaled median absolute deviations (MAD), minima and maxima are local. Small series describe this host only.

## Windows production observations

Windows build 26300, i7-13700F, 34.19 GB RAM, D: NTFS, Rust 1.100.1, SQLite 3.54.1, WebView2 159.0.4402.72, 900 × 650 at DPR 1. The IDE used Node 24.22.1 and npm 11.19.1 for both builds (engine warning against 26/12). The production bundle exceeded the existing warning budget, unchanged here. See hashes.log for binaries and fixtures.log for inputs. The three seed sizes exactly match L12.1. No inference about speed across different build environments.

The main series comprises 75 warm, 18 fresh, six variant and six instrumentation control launches. The pilot had interleaved writes from two Rust modules. Exclude its comparative rows, keep the separately verified timer sequence. The replacement probe emits one write per record and identifies worker classes. Windows refused one post-exit directory rotation after completed row 17. Retry before launch, retaining completed rows only once. The raw append-only ledger is authoritative. [Summarizer](../scripts/lot12/c2-summary.py) produces summary.csv, including sample counts, median, MAD and extremes. All times below are ms. Independent medians need not sum.

### Startup

Dashboard readiness by condition, median ± MAD [range]. Five launches per warm cell and three per fresh cell.

| Condition | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Warm off | 1587 ± 432 [1149–4036] | 1402 ± 534 [795–2172] | 2154 ± 795 [1359–6675] |
| Warm today | 1424 ± 123 [1137–1744] | 1229 ± 322 [907–2497] | 2717 ± 1280 [1273–3997] |
| Warm first | 1258 ± 93 [1112–2067] | 1585 ± 544 [938–2221] | 4337 ± 1004 [2334–5341] |
| Warm previous equal | 1502 ± 371 [1131–2834] | 2025 ± 483 [798–2945] | 3061 ± 555 [1685–5265] |
| Warm previous changed | 1618 ± 524 [761–2327] | 1364 ± 109 [866–2045] | 2897 ± 947 [1950–5203] |
| Fresh off | 7915 ± 831 [6884–8746] | 8858 ± 396 [4611–9254] | 11526 ± 3019 [8507–20539] |
| Fresh first | 7158 ± 2294 [4864–9648] | 12566 ± 601 [6936–13167] | 13769 ± 381 [13388–16345] |

Warm first backup, five launches per size. Durations except where explicitly relative to spawn.

| Marker | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Spawn to native main | 12.6 | 12.6 | 176 |
| Storage preparation | 1.3 | 1.3 | 1.4 |
| Profile worker and SQLite open | 7.6 | 38.4 | 178 |
| WebView builder | 326 | 296 | 547 |
| Spawn to daily IPC | 1175 | 1419 | 3035 |
| Spawn to first contentful paint | 1230 | 1466 | 3083 |
| Second profile job queue | 8.3 | 129 | 784 |
| Dashboard job execution | 0.81 | 1.27 | 7.91 |
| Catalog action after readiness | 42.7 | 44.4 | 55.6 |
| Spawn to Catalog cards | 1318 | 1645 | 4687 |
| Spawn to daily completion | 2328 | 5544 | 21349 |

In all 45 warm checks requiring capture the second profile job waited over 1 ms. None of the 30 off/today checks did. At 5,000 the median wait was 784 / 833 / 757 ms for first / equal / changed. Profile execution itself was sub-millisecond in the warm first series at that size. The Dashboard query then ran with median queue wait 0.014 ms. The queue order explains a real delay preceding Dashboard access. The difference between process-to-heading medians also includes unrelated noise. SQLite opening alone reached 2,113 ms once at 5,000. First paint can precede usable data. A fresh WebView adds substantial time even with daily disabled. Three pairs cannot establish an effect of backups on fresh profile creation.

### Verified first daily backup

Warm medians, five per size. Nested rows overlap their parent. No verification bypass.

| Duration | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Internal daily command through drop | 1258 | 3901 | 19805 |
| Capture to flushed spool | 13.7 | 134 | 788 |
| Works and sources | 10.7 | 91.9 | 541 |
| Of which sources | 2.1 | 17.5 | 98.5 |
| JPEG reads through spool flush | 2.9 | 28.9 | 165 |
| Content fingerprint | 2.9 | 29.3 | 153 |
| Write through verified rename | 1232 | 3727 | 18919 |
| Metadata serialization | 0.13 | 1.07 | 5.21 |
| Framing, digest and writes | 80 | 117 | 292 |
| File sync | 279 | 665 | 5148 |
| Reopened stream verification and spool | 3.4 | 31.8 | 255 |
| Metadata decode | 0.66 | 3.05 | 21.3 |
| Staging open and setup | 280 | 231 | 674 |
| Work reconstruction | 32 | 291 | 2298 |
| Image insertion including validation | 219 | 1160 | 6034 |
| Of which JPEG validation | 88 | 950 | 5429 |
| Commit, close and spool removal | 181 | 673 | 2716 |
| Reopen and schema/integrity checks | 6.9 | 40.6 | 224 |
| Rename | 0.58 | 36.6 | 0.78 |
| Prune and final cleanup | 0.65 | 4.1 | 19.7 |

At 5,000, capture was 788 ± 100 [458–1275], fingerprint 153 ± 16 [110–182], publication 18,919 ± 3,025 [15,523–24,629]. The capture prefix including profile reads took 0.43 ms, libraries 2.93, cover index 2.80 and foundation 1.90. Staging library and foundation took 103 and 15 ms. Sync varied from 2,873 to 8,397 ms. JPEG validation and durability account for large portions of publication. No evidence that serialization dominates. The storage model, background I/O and scanner effects remain unmeasured.

At 1,000, bare / base / rich publication medians were 1,173 / 3,727 / 7,399 ms (3 / 5 / 3 trials). Corresponding capture medians were 111 / 134 / 163 ms and fingerprints 6 / 29 / 50 ms. Metadata reads remain even without JPEGs. Bytes and image count covary, so no independent per-byte versus per-image estimate. JPEGs are blocks inside a spool and archive, not individual filesystem files.

### Repetition

Real timer, 1,000 works, visible throughout, one process, unchanged previous day. The initial trigger overlapped test activity. Keep it separate from timing comparisons. Subsequent intervals were 299.963 and 299.997 seconds. No clock changes or simulated intervals.

| Trigger | Capture | Fingerprint | Check | New files |
| --- | ---: | ---: | ---: | ---: |
| Startup | 272.9 | 40.9 | 322.1 | 0 |
| First timer | 215.7 | 41.4 | 261.8 | 0 |
| Second timer | 186.6 | 35.0 | 227.9 | 0 |

The two repeat jobs performed 10,518 inferred SELECT executions, including 400 JPEG reads, wrote 56,302,400 spool bytes and read the same amount back. These logical operations would be avoidable with reliable unchanged evidence. The first comparison remains necessary. Warm equal launches at 5,000 took 1,020 ± 235 [785–2120] per check. The post-hash interval includes disposal and scheduling (median 291 ms). At 100, Dashboard execution coincided with unusually long equal checks (median 90 ms versus 0.81 on first). No isolated cause established.

### Failures, visibility and overlap

- Three actual Win32 minimize/restore cycles verified the iconic state on the main HWND. The WebView emitted **zero** visibility changes in this run. A first attempt could not identify a unique window and is excluded. In the same real IPC process, three explicitly simulated hidden/visible DOM pairs increased capture count from one to four without publication. Do not equate window focus, minimization and document visibility. Behavior on other desktops and Android is open.
- Restart with an older equal file repeated capture. A rating edit after equality followed by an invalid day failed before publication. A valid retry published, same-day retry skipped and next simulated day rechecked without another file. Only the IPC date or seed filename changed. Malformed preferences returned corrupt, valid replacement permitted another check. Off then on was exercised in each overlap trial.
- Stopping a changed-data process during staging left two temporary directories and the original backup. Restart cleaned both and successfully published. A read handle denying delete on the manual partial caused unavailable at publication. The previous daily digest remained intact. The residual workspace disappeared at restart and manual retry succeeded. These are one-shot fault injections. No exhaustive power-loss claim. The Rust suite covers failed safety publication and replacement rollback. No data loss demonstrated.
- In the rich fixture, profile selection during manual capture succeeded in 1,384 ms with a 7,771 ms backup (one observation). Recheck context before applying delayed operations. The 1,000-work control compared alternated uninstrumented and traced builds. Manual IPC took 4,250 ± 395 [3,482–4,645] versus 3,795 ± 149 [3,647–4,448] (five each). Dashboard startup took 1,192 ± 233 [959–2,938] versus 2,169 ± 8 [1,287–2,177] (three each). Differences vary in sign. These samples do not isolate trace overhead or establish equivalence. Do not subtract a correction. Repeat stock controls before crediting small changes.

Four 5,000-work runs with daily initially disabled, real CSV review, reactivation and explicit daily request. Eight IPC calls launched in a burst about 20 ms later, then sequentially after the burst plus 500 ms. Wall times are IPC medians. These calls measure command response, excluding form editing, debounce and repaint. Inspect job timestamps for actual phase overlap. Concurrent burst and sequential repeat have different load.

| Action | Burst during capture | Later during publication |
| --- | ---: | ---: |
| Dashboard | 717 | 12 |
| Catalog / search / page | 723 / 725 / 729 | 11 / 6 / 9 |
| Detail / shared image | 730 / 730 | 4 / 5 |
| Rating / progress | 4858 / 5551 | 3.8 / 3.3 |

Worker capture service was 731 ± 37 [687–1077]. In the burst the first tracking job waited 677–1076 ms and ran 3700–4136 ms overlapping file sync. The following update waited 4377–4987 ms behind it. The later writes repeated values, so their times cannot estimate fresh commits. Concurrent manual and duplicate daily requests and CSV preparation returned Busy (medians 5.5, 6.2 and 5.0). Both early and later confirmations returned csv_preview_busy (5.1 and 3.4). In all four runs explicit retry applied once, replay expired and final count was 5,001. Daily IPC took 22,450 ± 1,587 [20,641–24,836]. The native guard does not freeze all ordinary IPC for this duration.

### Supplementary matched writes

Because repeated equal writes in the burst were misleading, alternate five idle and five manual-backup processes at 5,000. Change both rating and progress twice per process, sequentially, starting 30 ms after the manual request or idle baseline, with a 600 ms gap between pairs. Confirm returned tracking values. First rating IPC was 1,544 ± 472 [926–5,281] idle and 5,766 ± 243 [3,012–7,912] with backup. Worker wait medians were 0.012 and 960 ms, service 1,538 and 4,839 ms. First progress took 171 versus 879 ms. Second rating and progress took 220 / 160 idle versus 993 / 719 with backup despite queue medians under 0.02 ms. File sync overlapped the first rating in all five backup runs. The exact I/O mechanism is unresolved. A slow idle first commit, filesystem caches, scanning, scheduling and SQLite journaling may contribute. Do not equate time in service with CPU. These results justify treating real write latency as an acceptance gate and investigating disk contention independently before changing publication. They do not justify weakening sync.

## Options assessed before owner acceptance

1. **Prioritize startup ordering** (medium complexity). The profile guard waits behind capture on 45/45 warm eligible launches. Experiment with releasing only the initial trigger after the first functional route renders, with a bounded fallback for failed, empty, hidden or slow routes. Fold simultaneous startup notifications into one pending check and re-evaluate the current day when running. Preserve later timer and visibility semantics. Potential to remove much of the measured queue wait, uncertain effect on total startup and possible displacement to the first Catalog action. Losing a backup opportunity on short sessions disqualifies this change. Avoid fixed sleeps. Compare with unchanged behavior and option 2 alone. Test short exits, route errors, profile switch, midnight, hidden/resume, CSV contention and concurrent edits before retaining.
2. **Reduce capture reads** (medium to high complexity). The 541 ms works loop at 5,000 includes 99 ms of source reads even without sources. Prototype bounded reads using existing catalog population primitives and stable ID ordering inside the same transaction. Preserve nulls, work and source order, credits, genres, provenance, all association scopes and exact metadata. Avoid calculating unused display aggregates only if equivalent validation remains. Start with one read family and stop if little benefit. No JPEG buffering across the dataset. Alternative is statement reuse alone. Benefit bounded by capture components, with no direct saving on publication. Compare identical logical snapshots, fingerprints and restored rows including attributed sources, empty relations, multiple scopes, batch boundaries and rollbacks.
3. **Avoid repeated successful unchanged work** (higher correctness risk). Two real timer repeats cost 402 ms of worker time at 1,000. Current behavior remains the safe alternative. Consider only after specific approval a volatile proof of a successful equal comparison on this worker. Always reacquire the guard, read preferences and relist files. Match day, worker and selected database identity, inventory baseline and conservative change evidence. A possible pair is connection total changes for local writes and SQLite data_version for other connections. Neither alone is sufficient. Validate behavior under rollback, external writes and connection replacement first. Capture the token before establishing the read snapshot, reject uncertainty or disagreement and never sample a newer token at publication completion. Recheck on day, preferences, inventory or worker changes. No carry-over across restart, recovery or restore. Never mark Busy, failed, cancelled or uncertain operations successful. This would avoid periodic reads only, with no first-launch benefit. Do not persist a dirty flag. If completeness cannot be proved, retain full comparison.
4. **Defer publication redesign**. JPEG validation, file sync and staging dominate. Reusing the live snapshot instead of reading the written archive, omitting sync, relaxing integrity, deduplicating by revision or bypassing safety publication would lose guarantees. Keep the existing verifier. A separate bounded experiment on staging statement reuse may target the 2.30 s work reconstruction only after the priorities above. Complexity and restore parity risk are significant. Require corruption rejection, byte-for-byte payload checks, memory bounds, failure injection and rollback. Defer JPEG parallelism, a second SQLite worker, schema or IPC changes. The existing guard already refuses overlapping requests quickly. No evidence supporting automatic retries or new CSV behavior.

### Mutation review for option 3

[Worker arms](../crates/vault-core/src/profiles.rs), [replacement](../crates/vault-core/src/profiles/store.rs) and [recovery](../crates/vault-core/src/portability/recovery.rs) are the review boundary. Cover all paths including direct store writes outside the profile wrapper.

- Profile creation, name data and deletion with cascades. Active selection changes context but is absent from the portable payload. Conservative rechecks are safe.
- Save/create/update/delete media, create-and-add, identity decisions, provider confirmation, enrichment, external references, field attributions, manual corrections, shared cover bytes, dimensions, provenance and deletion. Include combined saga and cover saves, replacement, detachments, genre and ordered contributor edits.
- Membership add/remove, tracking state, rating, dormant or active progress, comments, personal image replacement/removal, personal collections and membership, profile sort keys and order, saga creation, rename, delete, association and reordering.
- CSV confirmation (creation and enrichment, exclusions, source retention, sagas and rollback), restore replacement, recovery database selection, process restart, interrupted transactions and concurrent commit after capture. Include deletion of the last data. Test inventory deletion, reordering, settings toggles and failed retention independently. Profile generation, restore epoch, timestamps, file size and row counts each miss ordinary changes.
- Preferences, credentials, preview-only actions, cover revision alone and export timestamp do not determine logical identity. False positives may waste work. A false negative could suppress a required backup and disqualifies this option.

### Acceptance gates

Keep one independently revertible experiment per approved option. Alternate stock and candidate on identical inputs and comparable completed-work conditions. Use the same WebView protocol and repeat noisy cells until the direction is stable across independent blocks. Report paired deltas, MAD, tails and any reversed pairs. Retain only reproducible improvements exceeding control variation on the targeted metric with no material transfer to other actions. Otherwise keep current behavior. No percentage promise.

- Ordering must remove startup capture ahead of the second profile request on the normal route. Check Dashboard, Catalog and first real edit latency, missed daily opportunities, short sessions and completion. Measure cold profiles separately.
- Capture must reduce worker service and queued interaction delays. Record query counts, bytes and peak memory. Require identical fingerprints for matched inputs, full restore equality and no increased stale-context or Busy failures.
- Any unchanged shortcut must show zero recaptures on proven stable repeats and zero missed relevant mutations against a full-comparison oracle. Run date, restart, inventory, fault and race tests. Do not change the existing same-day skip rule.
- In every option verify valid prior files, interruption cleanup, all retention levels, manual/daily/safety separation, opt-in frozen replay, restore rollback, CSV decision retention and uncertain-result handling. Rerun applicable regression checks. L12.6 retains grouped native acceptance.

## Consolidation after resumption

The local ledger contains 137 unique successful keys. Of these, 105 belong to the main series (93 base launches, six variants, six controls), four to overlap, ten to manual overhead, ten to personal writes and eight to individual scenarios. The latter have no pooled metrics. The 12 pilot rows include three seeds, the real periodic sequence, seven exploratory launches and one missing-reply error due to interleaved markers. period.log duplicates the timer row only. Never count it twice. The original periodic launch coincided with compilation. Reuse its intact trigger sequence, not its launch performance.

The summarizer checks the exact key matrix, classifications, ordered marker sequences, duration units and job categories. It records errors, duplicates, omissions, scenario exclusions and unavailable paint in audit.csv and fails on invalid quantitative rows. Nine fresh FCP observations were null (eight off, one first). The CDP probe sampled paint entries once. No estimate replaces missing FCP. Heading and Catalog timings remain usable. Other than added pair statistics the regenerated aggregate rows match the original CSV. Profile jobs are identified by order and class. Every instrumented base launch in the main series had two profile jobs before Dashboard and one later. The second matches the route guard by code and order, without an IPC request ID. The queued backup preceded it whenever a capture ran. Service and wait use monotonic microseconds divided by 1,000. Native phase differences use system timestamps in microseconds, browser IPC uses performance.now in ms. Logging can lag reply delivery. The worker category aggregates for overlap mix startup and later jobs. Never use those pooled means or medians to assign a specific action. Concurrent Catalog jobs cannot be individually distinguished in worker logs. The command-level IPC records identify them separately.

### Individual paired differences

Manual minus idle at 5,000, matching iteration and fixture. Rows give milliseconds. The first call changed rating from 4 to 19, then progress from absent to S2E5. The second changed rating to 18 and progress to S2E6.

| Pair | Idle first | Manual first | First delta | Idle second | Manual second | Second delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 1534 | 5766 | +4232 | 331 | 637 | +305 |
| 1 | 1544 | 3012 | +1468 | 651 | 591 | −60 |
| 2 | 5281 | 7912 | +2631 | 213 | 993 | +781 |
| 3 | 2016 | 6009 | +3994 | 220 | 1196 | +976 |
| 4 | 926 | 5637 | +4711 | 170 | 1120 | +950 |

First and second paired median deltas were +3994 ± 717 and +781 ± 195. Progress deltas were +713 ± 47 [256–760] and +560 ± 155 [381–965]. These differ from differences between independent medians. Manual includes no daily fingerprint. Daily overlap used a concurrent burst and repeated equal writes. Do not combine them. Each pair used different processes, with order alternated but no randomized host state. The original first action always changed rating. First-write effects, page location and type of edit are confounded.

Instrumented minus stock readiness deltas were +328, +985, −769 at 1,000. Manual IPC paired median was −338 ± 235 [−650–966]. Neither supports a fixed correction. Compare stock to stock for user outcomes and identically traced arms for attribution. Repeat within matched blocks including no-change control pairs. Require consistent sign and magnitude beyond control variability on the target measure. Report order reversals and suspend attribution when effects overlap noise.

### Detailed constraints on the options

**Ordering.** A first router success alone precedes the asynchronous Dashboard result. Waiting only for that result could miss profiles, empty states and failures. Compare keeping the current trigger with coordinating initial reads through the active route's first rendered terminal state (populated, empty, profile chooser or error). Cancelled navigation must hand off to the replacement or a terminal failure. A stalled route with no terminal event is a reason to keep the current trigger unless an independently reliable fallback exists. An idle callback cannot guarantee eventual execution. Hidden, close and suspend paths may lack time to publish. Never assume an asynchronous shutdown hook will finish. Re-evaluate visibility, local day, settings and inventory on admission. Keep periodic and resume opportunities independent. Reject any experiment that loses a backup opportunity or simply moves the queue to first Catalog access, profile change or real edit. The measured queue is an opportunity bound for a single job, not a predicted wall-time gain.

**Read families.** Try reuse of the per-work media and source statements first, retaining bindings and reset/error semantics. Genres, contributors and averages already use cached statements, still executed per work. Reuse limits compilation but leaves execution count unchanged. Bounded ID batches can reduce repeated executions across those families, followed by ordered sources and attributions. Keep a single deferred read transaction and exact ID, role, position, source and field order. Preserve empty groups, missing optional values, duplicate semantics, cross-profile associations, comments, sort scopes and JPEG ownership. Avoid Cartesian joins and whole-dataset image buffers. Cap each batch below the connection's variable limit after reserved parameters, test limit edges and compare peak memory. A direct database read of the same captured rows must still pass all current validation. Compare exact canonical bytes for fixed export times, fingerprints and all restored fields and images. No direct reduction in verified publication follows from faster capture.

**Volatile evidence.** [SQLite total changes](https://www.sqlite.org/c3ref/total_changes.html) counts completed local DML including foreign-key actions and triggers, with exceptions including implicit REPLACE deletions and INSTEAD OF views. It is not a commit sequence. [PRAGMA data_version](https://www.sqlite.org/pragma.html#pragma_data_version) observes other connections' commits between samples on the same connection. It misses local writes. Neither is a portable generation across connections. Reject a preflight key sampled only after capture. If ever prototyped, sample on the worker before the snapshot, check agreement after the transaction, attach that exact evidence to a successful equality result and compare again on the worker before each shortcut. Treat the comparison point as a read boundary. A subsequent commit must invalidate the next check. Never overwrite newer evidence with late task results. Require a supported single installation writer and database lifecycle. Fall back on uncertain external writes or file replacement, counter reset/wrap, unsupported settings, unknown SQL paths, configuration changes, cancellations, ambiguous replies, failed or interrupted operations, inventory changes (including legacy, ordering and selected stamp), context replacement, rollback uncertainty and all day or worker transitions. A stamp is not evidence that the file remains readable. Do not use any hint to skip required publication, verification or outstanding retention. Given the small periodic sample and the cost of proving these boundaries, defer the shortcut.

### Reproduced defect · incomplete daily retention after publication

**P2 functional defect tracked separately in [#114](https://github.com/Syht/vault-app/issues/114).** In a dedicated 100-work real IPC process, set retention to one, change a rating and keep the previous verified file open without delete sharing. The new daily passed verification and rename. Pruning returned unavailable. After releasing the handle, same-day retry succeeded without capture and next-day retry succeeded after equal comparison, both leaving **two** files. Re-saving the same preference pruned to one, preserving the new digest. See retention.jsonl. Day arguments were synthetic. Concurrent compilation makes this a functional check only. The test identified no lost backup. Excess unencrypted files can persist beyond the configured limit, consume space and clear the visible failure on a later successful check. A later successful daily publication also invokes pruning by code. Saving preferences renames the settings file before pruning. An error there can therefore accompany an already applied setting. This second partial outcome follows from code and was not fault-injected. Restart cleanup only handles temporary work. No automatic catch-up was observed in the two retries. Do not silently fold a correction into timing changes. The separate fix must recover automatically after a blocker clears, including after restart and without another publication. Preserve valid files on publication failure and avoid deleting a previous backup before successful verification. A future modification timestamp on an older file or tied timestamps can also change the retention survivor. There is no explicit fresh-path exception. This separate risk follows from ordering, without a native clock-skew reproduction. Resolve priority before adding retries.

The release portability group passed 13 tests, one opt-in ignored, after adding order coverage. The new test uses valid archive bytes and controlled filesystem modification times with artificial stamp names. It checks descending modification time then UUID, legacy unstamped daily participation, equal-day ties, exact survivor bytes and full staging. A newer calendar label alone does not win. Existing separate tests cover safety and manual exclusion. The earlier opt-in replay remains applicable because only test code changed.

### Bundled SQLite check

counter.rs ran against the fixture build's bundled rusqlite. Observed (total changes, data version) on a disposable two-table database with foreign keys enabled. Initial (2,1), delete plus cascade then rollback (4,1), committed delete with cascade (6,1), other connection insert (6,2), same-value local update (7,2), reopened (0,1). This demonstrates unnecessary invalidations and loss of continuity on reopening. These counters do not constitute a complete change proof. No hint implemented.

### Isolated transaction probe

Because the original trace could not separate commit from SQL execution, a second production build measured three manual/idle pairs per volume with alternating order. Separate detail.jsonl and detail-summary.csv, 12 processes and 48 verified writes with readback. The first attempted setup stopped before the first transaction on an incorrect probe query for busy_timeout. detail-excluded.jsonl retains the failure. No application failure inferred. With direct PRAGMA reads on the worker, the bundled SQLite connection reported journal_mode delete, [synchronous 2 (FULL)](https://www.sqlite.org/pragma.html#pragma_synchronous), locking_mode normal, foreign_keys 1, busy_timeout 5000 ms, pages 4096 bytes, cache_size −2000, temp_store 0, compiled MAX_VARIABLE_NUMBER 32766. No settings changed. D: is NTFS on a SATA HDD, 512-byte logical and 4096-byte physical sectors. Use bounded SQL batches below the actual runtime limit even if the build permits more.

| Volume and arm | First rating IPC | Queue | Service | First commit ± MAD [range] | First progress commit | Second rating commit | Second progress commit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 idle | 529 | 0.008 | 526 | 525 ± 145 [380–722] | 157 | 114 | 121 |
| 1,000 manual | 788 | 53 | 729 | 729 ± 183 [545–2634] | 396 | 130 | 126 |
| 5,000 idle | 1824 | 0.007 | 1821 | 1820 ± 240 [1580–3240] | 136 | 132 | 120 |
| 5,000 manual | 2827 | 364 | 2459 | 2458 ± 263 [2195–2759] | 445 | 322 | 209 |

Immediate transaction start, generation and ownership checks, media lookup and response reconstruction each stayed below 0.4 ms. Validation plus UPDATE reached 107.2 ms. Commit dominated all first rating service times and exceeded 90% of service on 42 of 48 updates. The worker measures elapsed time including blocking. [SQLite rollback-journal commit](https://www.sqlite.org/atomiccommit.html) involves journal and database durability operations. No filesystem call trace separates those, lock transitions, device latency, scanning or scheduling. The five-second busy timeout is a limit on lock handling, not a measured wait. The first commit is already costly without publication. All trials use recently copied files. OS flushing of those copies, first-write state and volume are confounded. The difference between the two 5,000 campaigns cautions against pooling them or projecting to established user files. Separately arbitrate further first-write I/O investigation on settled copies if needed. No independent persistence defect established.

Paired manual minus idle first rating **commit** differences were +1912, +203, +165 ms at 1,000 and +375, −481, +878 ms at 5,000. The 5,000 paired median is +375 ms compared with +638 ms between independent medians. Second rating commit differences at 5,000 were −464, +295 and −13 ms. All six manual first rating service intervals overlap file sync, but the paired signs preclude claiming a fixed publication penalty. This localizes work in commit without identifying which I/O causes each delay.

## Independent review and follow-up

The interrupted attempt produced no usable review. A new independent GPT-6.2 Sol Medium Reviewer inspected the diff, code, tests, scripts and raw evidence read-only. The Reviewer confirmed 137 unique records, a single timer sequence, profile waits of 5.788–1471.877 ms on the 45 warm captures versus 0.006–0.028 ms on the other 30, commit dominance in 42/48 edits and the retention defect. Review prompted exact archive byte comparison, a final targeted rerun (13 passed), paired commit deltas, explicit internal marker limitations and separation of test revisions. The local REVIEW.md records the evidence handoff and unresolved retention policy.

The Architect identified the worker boundary and conditional change-token approach. The Reviewer favors ordering before targeted reads and deferring volatile evidence. The [owner decisions](#owner-decisions) retain this order subject to the startup safety gate.
