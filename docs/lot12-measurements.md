# Vault 0.5.0 measurement record

[L12.1 audit](lot12-technical-audit.md) · [#91](https://github.com/Syht/vault-app/issues/91) · 21 December 2026

All results below were collected on Windows for `v0.5.0` at `f3e4aa18f23893f0678c011f3993c96e2ba79d7e`. Only the Discovery layout reproduction in the audit uses simulated IPC. Values are **median [minimum–maximum]** in milliseconds unless marked otherwise. Small samples characterize this host. They do not establish percentiles, targets or portable speed ratios.

## Reproduction conditions

- Windows 11 Pro x64 build 26300, Core i7-13700F, 24 logical processors, 34,193,793,024 bytes visible RAM, local D: volume. Storage model, power state, background scanning, graphics load and OS file caches uncontrolled. No reboot, cache purge or process priority change. The exploratory run concurrent with compilation was discarded.
- Rust 1.100.1 MSVC, Cargo locked release, bundled SQLite 3.54.1, schema 11. Angular 22.3.3, CLI/build 22.3.1 production, Node 26.15.0, npm 12.2.3. Tauri 2.13.0 with WebView2 159.0.4402.72, Playwright over loopback CDP. Client viewport 900 × 650, DPR 1. One local profile, no online provider calls.
- Use [the native configuration recipe](../frontend/native-validation/README.md) with a fresh validation identifier, `appDirectoriesOverride` below an empty ignored work directory and a separate `WEBVIEW2_USER_DATA_FOLDER`. Verify both the identifier and absolute data path in the executable **before** launching. Never replace an existing database. This run used `com.syht.vault.validation.f3e4aa18` and `.agent/tmp/l12/data`. The benchmark build used `npm --prefix frontend run tauri -- build --no-bundle --config <absolute-config> -- --locked --offline` with cached dependencies. EXE SHA-256 `68a41e778436d1e670b21e8023927595341bf1b4a779b263723b5bf87c6df679`. This was an instrumented session using an unmodified application binary built with isolation settings. It is not an owner acceptance package.
- Build standalone probes outside the application with `rustc --edition=2024 -O` against the release build's `vault_core`, `tokio`, `rusqlite`, `uuid` and `image` libraries. Use `Instant`, a current-thread Tokio runtime blocking on public async calls, sequential requests and `Profiles::shutdown` before opening a file for fixture preparation. Use `performance.now()` in the WebView for IPC and DOM timing. For comparison, keep the same stages and ordering, record toolchain changes, and repeat baseline and candidate interleaved when investigating differences.

### Fixture recipe

1. For each N of 100, 1,000 and 5,000 create three fresh SQLite files with `Profiles::start` and `create("Audit", None)`. Generate UTF-8 without BOM, semicolons and CRLF including the last record. Header `media_type;title;format;description;genres;release_date`. For zero-based i, cycle BOOK, FILM, SERIES, ANIME, MANGA, COMICS. Use `Orbit ` plus i padded to five digits. Set format SERIES only for MANGA and COMICS. Repeat `Abc def ` 20 times including the final space. Use `DRAMA|SCI-FI` when i is divisible by 3, otherwise ADVENTURE. Year is 1980 + (i modulo 45). Check byte counts below. No originals, credits, conflicts or provider references.
2. Parse, review and confirm all rows as new works. For the fixture-building series set `confirm_identity` and `keep_sources` true. On the third database add membership, ratings and covers in a separate parameterized fixture transaction with foreign keys on. Use new UUID v4 values for entries, revisions and sagas. For i modulo 10 below 6, add an entry with status indexed by i modulo 4 in [TO_CONSUME, IN_PROGRESS, FINISHED, DROPPED] and rating 2 + (i modulo 19) half-points. Every fifth work gets the **same** prepared 800 × 1,200 JPEG with its own revision. No personal covers or comments. Run exports before and after adding one saga per 20 works, named `Arc ` plus the zero-based block number and containing the first five in order, positions 1–5.
3. Validate version 11, `integrity_check = ok` and empty `foreign_key_check` on all three final fixtures. These passed. Copy the closed file to a fresh isolated `vault.sqlite3` for each native series. UUIDs and timestamps vary. This test stresses mixed media, cover volume and the CSV row ceiling. It does not model multi-profile contention, rich contributors, duplicate-heavy enrichment or the largest possible catalog.

| Works | Library | Covers | Sagas | Final SQLite bytes | CSV input bytes |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 60 | 20 | 5 | 3,096,576 | 19,950 |
| 1,000 | 600 | 200 | 50 | 29,224,960 | 199,050 |
| 5,000 | 3,000 | 1,000 | 250 | 145,260,544 | 995,052 |

## Startup and resources

Time immediately before process spawn through a visible `#journey-heading` on the populated Dashboard, including CDP attachment (retry delay 30 ms). This measures when the section is available to the probe. It includes process and WebView creation, initialization, navigation and automation overhead. For each N run three pairs, fresh WebView folder then relaunch reusing it. The database and backup directory persist across pairs. After readiness wait 1.2 s. End the fresh-profile process there. On warm launches include the resource, IPC and UI scenarios below before stopping. Wait 600 ms between processes. The probe terminated the test process and could interrupt automatic publication, particularly at 5,000. A fresh WebView profile is a **cold profile** proxy. Physical cold boot and first installation with no data remain unmeasured.

Then use a new copy of each original fixture, `daily-backup-v1.json` set to `{"enabled":false,"retention":3}` in test storage only, and the same three warm WebView folders once each. The two series ran in sequence. Changes in cache warmth, interrupted backup cleanup, desktop activity and CDP preclude assigning their entire difference to backups. Also time `Profiles::start` alone five times on each closed baseline file, including the first observation. First opens of 251 and 1,831 ms account for the two conspicuous outliers.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Cold profile, defaults | 5258.62 [4916.85–5813.10] | 6057.61 [5116.76–9131.83] | 8055.16 [7333.62–11139.50] |
| Warm relaunch, defaults | 1087.77 [958.14–1218.06] | 1826.71 [1473.44–4404.39] | 2547.19 [2406.00–3507.75] |
| Warm relaunch, daily off | 774.60 [769.92–1159.05] | 480.89 [450.48–800.95] | 715.84 [624.84–1042.49] |
| Core start alone | 5.01 [4.91–251.25] | 25.96 [24.87–1830.63] | 121.06 [117.28–123.94] |

For the controlled relaunches, enumerate the Vault PID and WebView2 descendants (seven processes total). Take a sample 1.2 s after readiness, a second after a 2.2 s wait and sampler startup (actual interval 2.49–2.53 s), and a third after the IPC sequence below. Report second-sample working sets and private bytes, summed CPU deltas across the tree and elapsed-time normalized CPU where 100% is one logical processor. Working sets can double-count shared pages. These are brief post-launch samples, **not** steady-state leak tests, peaks or system CPU percentages.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Tree working set, MiB | 365.67 [365.04–368.84] | 368.12 [366.50–371.91] | 366.07 [365.10–368.30] |
| Tree private, MiB | 209.87 [209.59–214.92] | 213.02 [207.92–213.38] | 211.18 [208.68–211.34] |
| Vault working set alone, MiB | 33.25 [33.12–34.51] | 33.70 [32.57–34.68] | 32.61 [32.51–33.15] |
| Post-launch CPU, % of one logical CPU | 4.99 [2.49–5.00] | 4.94 [4.36–4.99] | 8.07 [7.45–8.15] |
| IPC sequence CPU, ms | 265.62 [234.38–375.00] | 359.38 [265.62–375.00] | 484.38 [390.62–500.00] |

With default daily checks, early CPU deltas over a similar wait reached 2.13 CPU seconds at 5,000. The separate backup probe below isolates the work without inferring continuous idle consumption.

## List queries, IPC and rendering

On each controlled warm launch use `window.__TAURI_INTERNALS__.invoke` directly inside the real WebView, resolve `get_profile_state.active` first, and time fulfillment including deserialization. One untimed call then ten sequential calls per command, pooled over three launches (30). Use page 0, size 20, default sort, no other filters. Use `expected` for library and Dashboard. The title fragment `0001` matches 11 works. A compact UTF-8 JSON reserialization of the first page costs 15,463–15,464 bytes for Catalog and 16,707–16,709 for Library. These are payload estimates. Transport framing and exclusive Tauri overhead were not instrumented.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| App version | 0.90 [0.70–3.70] | 1.00 [0.70–1.50] | 0.95 [0.70–1.30] |
| Catalog | 1.90 [1.50–2.70] | 2.30 [2.00–5.10] | 4.30 [3.40–6.50] |
| Library | 1.95 [1.70–2.30] | 2.30 [2.00–3.40] | 4.15 [3.60–6.70] |
| Catalog title | 1.65 [1.50–2.10] | 1.90 [1.60–2.90] | 2.40 [2.00–4.30] |
| Catalog DRAMA | 1.90 [1.60–2.20] | 2.30 [2.00–3.50] | 4.40 [3.80–6.60] |
| Library IN_PROGRESS | 1.90 [1.60–2.30] | 2.40 [2.00–3.00] | 4.35 [3.80–5.90] |
| Dashboard limit 3 | 1.50 [1.30–2.30] | 1.80 [1.60–2.40] | 3.95 [3.30–6.10] |
| Shared JPEG, binary | 2.20 [1.90–2.70] | 2.10 [1.80–3.10] | 2.35 [2.00–3.20] |

For SQLite replay use the bundled library read-only. Reconstruct the two statements of `count_filtered` and `list_filtered` from `MEDIA_SOURCE`, `FILTER`, `MEDIA_FIELDS` and `COVER_JOINS` in [store.rs](../crates/vault-core/src/catalog/store.rs). Bind unused filters to NULL, missing-state flag to 0 and library profile to the active UUID blob for library cases. Use `ORDER BY m.normalized_title COLLATE BINARY, m.id LIMIT 20 OFFSET 0` with bound limit and offset. Time prepare, bind and stepping all rows, excluding model conversion and related queries. Eleven samples per statement after one preliminary iteration (the unfiltered 5,000 case used that iteration for `EXPLAIN QUERY PLAN`). Separately take 11 whole `Profiles::list_catalog` calls after export, including queue, sort, hydration and related reads.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Catalog count | 0.07 [0.06–0.08] | 0.35 [0.33–0.41] | 1.78 [1.73–2.56] |
| Catalog page | 0.19 [0.18–0.22] | 0.21 [0.20–0.23] | 0.19 [0.18–0.34] |
| Library count | 0.06 [0.06–0.07] | 0.34 [0.34–0.39] | 1.83 [1.76–1.98] |
| Library page | 0.19 [0.18–0.33] | 0.20 [0.20–0.22] | 0.20 [0.19–0.22] |
| DRAMA count | 0.07 [0.07–0.08] | 0.39 [0.38–0.40] | 1.96 [1.90–2.14] |
| DRAMA page | 0.20 [0.19–0.24] | 0.22 [0.21–0.23] | 0.21 [0.20–0.25] |
| IN_PROGRESS count | 0.07 [0.07–0.07] | 0.38 [0.37–0.40] | 1.93 [1.86–2.06] |
| IN_PROGRESS page | 0.23 [0.21–0.35] | 0.25 [0.24–0.40] | 0.24 [0.23–0.27] |
| Title count | 0.05 [0.05–0.06] | 0.13 [0.11–0.21] | 0.30 [0.27–0.37] |
| Title page | 0.20 [0.19–0.23] | 0.28 [0.26–0.38] | 0.48 [0.47–0.60] |
| Core Catalog, full call | 0.77 [0.71–1.06] | 1.77 [1.29–1.98] | 4.56 [4.02–7.93] |

The 5,000-work plan shows `SCAN m` for count and `SCAN m USING INDEX media_catalog_order` for the ordered page. Membership and cover joins use indexed lookups. The count grows more than the first page, but remains small in this sample. The core and WebView series ran separately under different cache conditions. Subtracting them would yield a misleading transport cost.

After IPC calls click the Catalog link from Dashboard, then Library from filtered Catalog. Poll each animation frame for a route-specific `.catalog-card` and wait one more frame. Measure the additional delay to the first card image with positive `naturalWidth` plus a frame. Dispatch one input event with `0001` into the search field and time the first matching `.card-title` plus a frame. Three runs, ten cards per unfiltered page. This is a DOM readiness proxy. It excludes human typing, complete grid decoding and compositor presentation.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Catalog navigation | 47.90 [45.60–49.10] | 33.70 [32.90–43.70] | 35.00 [34.30–36.90] |
| Catalog extra to first image | 2.20 [2.20–6.90] | 6.80 [4.50–7.00] | 4.30 [4.00–7.50] |
| Catalog title filter | 319.50 [319.30–319.60] | 319.40 [319.40–319.50] | 319.50 [319.50–326.50] |
| Library navigation | 27.70 [27.70–27.70] | 27.60 [27.60–27.70] | 27.70 [27.60–27.70] |
| Library extra to first image | 7.00 [6.90–7.00] | 7.00 [7.00–7.00] | 6.90 [6.80–7.00] |
| Library title filter | 319.40 [319.40–326.30] | 326.30 [319.30–326.50] | 319.40 [319.40–326.40] |

`Catalog.searchTitle` waits 300 ms before navigation. Most of the observed filter delay is intentional. A different delay is a UX decision with consequences for request volume.

## Covers, CSV and backups

Generate two RGB8 gradients with deterministic noise at 400 × 600 and 1,600 × 2,400. For each image seed unsigned 32-bit x with 13. For every successive byte update x to (1664525 × x + 1013904223) modulo 2³². Emit floor(column × 160 / width) + floor(row × 50 / height) + (x >> 27). Use the locked image crate JPEG encoder at quality 90. Time seven `prepare_cover` calls per input, excluding generation. The 140,551-byte input took **10.28 [9.92–10.73] ms**, producing 132,128 bytes at original dimensions. The 2,217,320-byte input took **88.78 [86.74–90.35] ms**, producing 140,756 bytes at 800 × 1,200. Use the latter for fixtures and `read_cover` with the first item's ID, shared revision, shared scope and null context. These data cover one texture and codec. They cannot establish a need for thumbnail storage.

For normal core import take three new databases per size, parse with delimiter detection, call `review_csv` then `confirm_csv` with one Create decision per physical line, no saga selections, `confirm_identity=false` and `keep_sources=true` (all source lists empty). The earlier fixture-building series with acknowledgement true also took 142 [141–159], 845 [658–1,083] and 3,538 [3,142–3,582] ms for confirmation. Review and parse were slower in that series too. This variation makes it unsafe to infer the cost of the acknowledgement branch from separate runs.

Independently, launch a fresh isolated database three times per size with daily backups off and warm WebView profiles. Create a profile and time `prepare_dropped_catalog_csv` with the same bytes and JSON-quoted filename in `x-vault-csv-name`. Time `apply_catalog_csv` using the returned token, Create, no acknowledgement and no sources retained, as in `CatalogImport.defaults`. Check returned count and `list_catalog.total` equal N (9/9). Preview JSON reserialized to 60,158 / 602,260 / 3,015,563 bytes. Timing excludes decision construction, file picker and Angular review rendering.

For export time three `capture_csv_catalog` and `csv_transfer::encode` calls per variant on the same fixtures, without sagas first. No filter. The core resets pagination to 100. Output with sagas was 24,075 / 238,100 / 1,190,186 bytes. Saving through the OS picker and filesystem was excluded.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Core parse | 0.67 [0.40–0.67] | 2.78 [2.71–2.86] | 13.77 [13.41–14.04] |
| Core review | 1.62 [1.48–2.12] | 12.88 [12.63–13.19] | 64.55 [64.10–65.11] |
| Core confirmation | 134.28 [125.67–142.54] | 474.79 [446.47–503.04] | 2113.03 [2077.40–2165.88] |
| Native preview via IPC | 6.40 [5.40–6.50] | 33.30 [32.90–34.90] | 143.60 [140.40–149.10] |
| Native confirmation via IPC | 154.90 [154.20–164.00] | 491.00 [459.20–543.60] | 2599.90 [2335.70–2774.00] |
| Export capture, no sagas | 3.79 [3.78–4.55] | 55.31 [51.18–55.42] | 434.22 [416.83–441.25] |
| Export capture, with sagas | 4.17 [3.75–4.23] | 74.57 [65.90–85.21] | 979.32 [946.41–1039.43] |
| Encode, with sagas | 0.38 [0.36–0.42] | 5.00 [4.44–5.08] | 28.83 [26.83–28.89] |

For each populated fixture run `Profiles::capture_portable`, `PortableSnapshot::content_fingerprint` and `publish_verified(Manual)` three times to a separate private folder. Vary only the export second and require identical content fingerprints. Nine archives were published and verified by Vault. Sizes were 2,889,205 / 28,889,505 / 144,446,551 bytes. The manual publication and daily publication share `publish`. This sequence isolates the common work and includes the extra fingerprint needed for daily checks. It is not a timed end-to-end scheduler invocation.

| Scenario | 100 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: |
| Capture | 9.84 [9.56–9.94] | 81.64 [76.03–107.66] | 425.19 [410.80–427.22] |
| Content fingerprint | 2.19 [2.12–2.27] | 20.69 [20.44–22.86] | 105.67 [102.75–107.66] |
| Verified publication | 618.09 [499.19–863.80] | 2470.24 [2385.57–4523.05] | 11525.98 [10175.31–15219.95] |

The first stage occupies the SQLite worker. Publication includes writing, syncing, reopening and rebuilding a private staging database, with JPEG validation and integrity checks. It runs outside the live SQLite worker for daily backups. No breakdown within publication was measured. Its full duration must not be reported as UI freeze time.

## Production build

The release hook ran `npm run build`. [Angular budgets](../frontend/angular.json) and CLI decimal sizes follow. Initial estimated transfer was 164.45 kB. This estimate does not describe the cost of executing local embedded assets.

| Output | Raw kB | Warning / error kB | Excess over warning |
| --- | ---: | ---: | ---: |
| Initial JS 738.51 + global styles 27.46 | 765.97 | 500 / 1,000 | 265.97 |
| Catalog component styles | 11.22 | 10 / 12 | 1.22 |

The Catalog stylesheet is a separate budget metric, not an additional download to add to the initial total. Lazy chunks were Catalog import 35.75, enrichment 26.63, sagas 16.00 and collections 7.16 kB. Build succeeded with both budget warnings, an npm environment warning (`global-ignore-file`) and 19 ts-rs attribute warnings. Bundle splitting requires before/after checks of both Dashboard and first Catalog navigation. A single build establishes sizes only.

## Evidence retention

The L12.1 closeout preserved the 0.5.0 evidence in `.agent/native-validation/lot12-evidence/v0.5.0/`. This local directory is ignored by Git and outside routine cleanup. Keep it through **L12.6 acceptance**, including after #91 merges. Verify the SHA-256 manifest before reuse and before removing any original. Never overwrite this archive with candidate results.

- 33 files from `.agent/tmp/l12/` preserve probes, synthetic fixture definitions, parameters, logs and samples. Absolute checkout paths in archived logs and configuration were normalized. `sources.json` records original hashes and the normalized files.
- Six Discovery diagnostics from `.agent/screenshots/discovery/` record the known overflow with simulated IPC. The two images from `.agent/artifacts/lot12-reference/` describe intended changes for #100 and #101. They do not represent the original appearance of Vault.
- `RUN.md` gives the local replay commands, tool versions, fixture parameters, run order and expected outputs. All 43 entries in `SHA256SUMS.txt` were verified. The archived and original measurement summaries matched. The manifest SHA-256 is `c1750fc2a8300502a5f8180530b1b6e8c77c64571e2f94b877c4274556dfc924`.

The disposable benchmark databases, portable files and WebView profiles had already been removed after measurement. The archive preserves the samples and generators. Exact UUIDs, timestamps and original database bytes cannot be recovered from them. [L12.2a](lot12-regression.md) established separate compatibility fixtures and functional and graphical references from the tag under the [regression protocol](validation.md#lot-12-regression-protocol). Keep both sets through L12.6 acceptance.

For L12.5 and L12.6, use separate clean working directories for the tag and candidate. Recheck fixture counts and sizes first. Compare matched runs with completed backups separately from the original interrupted-launch series. Record new source-rich CSV fixtures separately from the original source-free series. Keep local archives, user databases and private logs out of the PR.

## L12.5a · integrated Windows baseline

Use the [C2 protocol, results and limits](lot12-c2.md) for prospective comparisons on integrated L12.4. Keep this historical tag series independent. Preserve the separate local archive at `.agent/native-validation/lot12-evidence/113-l12.5a/` through L12.6 acceptance.

The owner accepted the integrated Windows baseline **6/6 without reservations**. Separate the 105 main launches, overlap and fault scenarios, controls and five original write pairs from the additional 12-process transaction study. Count the ten-minute sequence once. WebView variability, the SATA HDD, recently copied files and internal completion markers limit attribution. Keep the paired deltas distinct from differences of independent medians.

For comparisons following the [L12.5b protocol](lot12-c2-results.md#windows-protocol-and-results), alternate matched revisions with no-change controls on identical frozen inputs. Compare uninstrumented builds for user-visible outcomes and identically instrumented builds for attribution. Check actual IPC results and produced archives. Apply no fixed timing correction. Preserve raw runs, exclusions, order effects and dispersion. Require a reproducible gain beyond control variability and no functional regression.

## L12.5b · paired Windows experiment

The owner accepted [L12.5b locally, 7/7](lot12-c2-results.md#accepted-decisions), retaining C alone. The Windows comparison used the frozen L12.5a fixtures and retained 66 pairs. Keep separate the instrumented worker observations, uninstrumented user timings, unchanged-binary controls and repeated checks within one process. Do not combine them with the historical tag or the 105-launch diagnostic.

At 5,000 works with an older identical backup, the six warm instrumented pairs saved a median 407 ms (76.9%) in the work loop, 341 ms (50.4%) in both capture and worker occupancy and 356 ms (54.4%) waiting for the second profile read. Each result is the median of within-pair changes. Subtracting separate arm medians gives a different statistic. Four additional process pairs with 32 checks on open databases saved a median 582 ms of worker time. See the [full results](lot12-c2-results.md#windows-protocol-and-results) for dispersion, the adverse JPEG intervals, exclusions and contrary observations. No guaranteed end-to-end startup or publication gain follows.
