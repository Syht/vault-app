# CSV transfer performance · L12.5c · #119

**Accepted 2/2 and integrated by [PR #120](https://github.com/Syht/vault-app/pull/120).** The [L12.1 timings](lot12-measurements.md#covers-csv-and-backups) describe `v0.5.0` (`f3e4aa1`). The current reference is `a5965178f2f6af5a899ce837e594d101edb940da`, integrated PR #118, with the same tree as the accepted #116 tip `93245717d8ecae33b3af5d91aefbc177da91afdd`. GitHub confirmed #116 closed. C4 and integrated Windows and physical Android qualification remain separate.

## Final owner acceptance

The owner accepted L12.5c without reservations. GitHub closed #119 as completed. Integrated main `dc312737e13d77286bf90d08c10d3a45998d534d` has the same tree as the accepted `ad38151b21143350fc3d35d19395e9374c0f59e7`.

1. **CSV export.** Keep grouped saga memberships per page of 100 works and reuse the existing source reader. Preserve the read transaction, filters and sorts, order of works and associations, source provenance, cross-page saga name collision detection and exclusion of personal data. Accept byte identity for all nine verified exports and Core median reductions of 27% without sagas, 68% with frozen sagas and 72% with sagas and attributed sources at 5,000 works. Keep export-only and full-candidate Windows runs distinct, including the unfavorable 1,000-work observation. Further source-reader and work-projection changes are deferred.
2. **CSV import.** Reuse the prepared media write in the existing connection cache. Keep the same SQL, bindings, validation, business rules, transaction and affected-row checks, including for shared callers such as portable restore. Accept the 49.2% median Core reduction for 5,000 creations in a fresh database. Preserve both conflicting Windows IPC pairs on populated installations. They establish neither a predictable end-to-end gain nor a systematic regression. Preserve rollback, stale-decision detection, preview retention on `csv_preview_busy`, single application and replay rejection. Further import redesign is deferred.

### External counter-analysis

The external report was favorable. It verified the 11 outer and 65 inner manifest entries, ran the Python audit, independently recalculated the Core medians, reconciled export comparisons and traced executable identities and variants. It reconstructed all of `store.rs` and matched its SHA-256, examined the `tests.rs` diff, matched the nine archived documents against the reviewed versions and checked available validation logs. The original complete `tests.rs` was unavailable for external reconstruction. Finalization verified the complete `tests.rs` in the repository against its accepted SHA-256, along with `store.rs`. The external review used the logged outcomes for the Rust suites and Windows runs. Finalization verified the archive and reused the matching application results.

## Diagnosis

At 5,000 works the historical medians were 14 ms for Core parse, 65 ms for review and 2.11 s for confirmation. Native preview and confirmation took 144 ms and 2.60 s. Export capture took 434 ms without sagas and 979 ms with sagas, with 29 ms for encoding. These values describe L12.1 and do not enter the paired comparison.

CSV export counts the filtered selection, then reads groups of 100 works in a single transaction using the existing catalogue sort and filters. Each work originally invoked a saga summary query with a correlated membership test and aggregate member count, then prepared and ran a source query. At 5,000 works this meant 5,000 saga and 5,000 source queries. The CSV uses only saga names and their identity for the collision warning. The catalogue decoder also reads display-related metadata. Catalogue ordering can depend on personal configuration or shared ratings. The experiment retains all selection and ordering logic.

On the integrated Core reference at 5,000 works, four captures took 294–336 ms without sagas and 725–913 ms with sagas. Three fresh confirmation runs took 2.94–3.85 s, following 20–23 ms of parsing and 91–102 ms of review. These are new local observations on synthetic copies. Historical values remain attached to the original build.

A separate instrumented reference at 5,000 works attributed 384–445 ms to the saga calls, 64–79 ms to sources and 183–194 ms to catalogue pages with sagas. Encoding ran outside capture. The uninstrumented comparisons below exclude in-process probes. Early cached and batch trials reused the instrumented executable through the shared Cargo target. Their logs are preserved as rejected trials. Subsequent builds were forced and executable digests checked.

Import confirmation uses an immediate transaction. It rechecks the plan and identities, then writes through the existing catalogue save path. A separate timing build placed 1.58–2.10 s inside the main media write, 211–306 ms in genres, 4–5 ms in contributor handling for this fixture, 484–591 ms in cover handling and post-write readback, and 153–245 ms in COMMIT. Review inside confirmation measured 94–120 ms in those runs. Explicit source application with empty source lists cost under 1 ms. The remainder includes decision and identity checks, loop overhead and worker/response time. These timings do not separate SQLite execution from statement preparation within the main write. The prepared-statement experiment isolates the practical benefit of avoiding repeated preparation while preserving the SQL and bindings.

## Export implementation

Reuse the existing source reader for the transaction, keeping its query, order and decoder. Fetch saga memberships and names once per non-empty page using the existing media index and no member counts. Pages bind at most 100 UUIDs. The temporary map holds relationships for one page and output still follows page order. Within each work, the normalized name, name and UUID order matches the old summary order. The collision check remains global across pages and compares actual saga identities. The cache-only variant reused both old SQL statements. Its correlated query still dominated the saga case. A separate CSV projection for catalogue works and a batched source decoder were deferred. The measured improvement comes from the simpler saga query and reuse of the current source reader.

The permanent reference test uses existing catalogue lists and per-work saga/source readers as its oracle. It checks all six types, an empty catalogue, optional data, 203 works across three pages, configured descending order, media filtering, multiple sagas and attributed sources, normalized homonyms, absent links, multiline and quoted fields, byte equality, CSV round trip and exclusion of a private comment. Two preliminary fixture failures were corrected before qualification. The first used an unsupported SQLite bind type and the second an invalid attribution field code.


### Preliminary export variants

The exploratory runs below used distinct release binaries after the rejected Cargo reuse. Each cell gives the median [min–max] capture in ms at 5,000 works over four runs. These are exploratory runs executed in sequence. Use the paired full-candidate table for the final estimate.

| Variant | No sagas | Frozen sagas | Rich |
| --- | ---: | ---: | ---: |
| Reference | 282 [273–303] | 714 [669–789] | 721 [707–915] |
| Prepared readers only | 178 [177–180] | 650 [509–737] | 739 [725–770] |
| Grouped saga reads and existing source reader | 183 [179–189] | 176 [175–186] | 198 [188–241] |

The reference cells use the second reference arm, including the rich control. Reusing the source reader is enough to remove its repeated preparation. Batching its decoder would expand the change for less measured opportunity. The writer-only experiment on top of grouped export gave 1.45–1.75 s for 5,000 confirmations before the paired protocol.

## Import implementation

Retain reuse of the unchanged, fully bound media write statement through the existing per-connection cache. The normal save path still runs validation, source and association rules, readback and the affected-row check. The statement returns to the cache before later work and carries no business state. Review, token claim, transaction mode, rollback and error handling are unchanged. A dedicated bulk writer and skipped readback were excluded.

## Paired Core measurements

Windows release runs in reference, candidate, candidate, reference order. Four exports per size and fixture per arm in each pair, including the first. The figures below pool the eight samples for each size and fixture and give median [min–max] in milliseconds. Each arm opens an identical input copy. Shared host activity can contribute to dispersion. The dataset, implementation stage and included work determine which figures can be compared.

| Works | Fixture | Reference capture | Candidate capture | Reduction in median |
| ---: | --- | ---: | ---: | ---: |
| 100 | plain | 3.59 [3.39–4.71] | 1.80 [1.62–2.38] | 1.79 ms (50%) |
| 100 | base | 3.63 [3.49–4.10] | 2.13 [1.66–2.48] | 1.50 ms (41%) |
| 100 | rich | 5.29 [3.33–6.81] | 2.33 [1.82–3.27] | 2.97 ms (56%) |
| 1,000 | plain | 45.01 [42.05–54.66] | 27.96 [19.44–28.69] | 17.05 ms (38%) |
| 1,000 | base | 57.35 [51.14–82.00] | 27.76 [26.02–50.11] | 29.59 ms (52%) |
| 1,000 | rich | 78.99 [51.86–107.09] | 30.30 [26.83–34.27] | 48.68 ms (62%) |
| 5,000 | plain | 333.22 [272.92–430.15] | 243.26 [188.71–288.89] | 89.95 ms (27%) |
| 5,000 | base | 879.17 [668.83–1,007.88] | 284.82 [277.59–301.60] | 594.35 ms (68%) |
| 5,000 | rich | 818.82 [706.75–988.02] | 229.83 [195.58–298.67] | 589.00 ms (72%) |

Plain excludes sagas. Base preserves the original frozen saga assignments. Rich adds colliding names, relationships across page boundaries and attributed sources. At 5,000 works rich contains 253 sagas, 1,559 memberships and 357 source references with attributions. The query plan switches from scanning sagas with a correlated membership probe to using the existing media-to-saga index. All nine export fixtures matched byte for byte across both arms and both pairs. The raw report retains capture and encoding separately.

| Works | Reference confirmation | Candidate confirmation | Reduction in median |
| ---: | ---: | ---: | ---: |
| 100 | 473.61 [184.12–723.45] | 385.49 [299.10–1,076.02] | 88.12 ms (19%) |
| 1,000 | 901.83 [803.20–1,200.65] | 588.32 [475.54–940.31] | 313.51 ms (35%) |
| 5,000 | 3,798.72 [2,995.01–4,610.22] | 1,929.56 [1,689.61–2,084.83] | 1,869.16 ms (49%) |

Each confirmation uses a fresh database and the historical six-type creation input. Core durations include the worker round trip. Preparation and review remain separate in the raw results. The gain for a small occasional transfer is modest. The retained changes reduce the seconds spent in a large operation with no new persistent state.

## Windows with real IPC

The validation builds use a synthetic data root and fixed export destination in place of the picker. They run the real Tauri export, guard, capture, encode, sync, rename and reported result. The application candidate differs from the first optimized timing build only by the prepared media write, which does not participate in export. Timings include file output and WebView IPC, with four same-fixture runs per process. Absolute IPC times are not direct estimates of SQLite worker occupancy.

| Pair | Works | Reference export | Optimized export |
| --- | ---: | ---: | ---: |
| nr1/nb1 | 1,000 | 141.70 [124.10–309.00] | 116.55 [78.30–157.80] |
| nr1/nb1 | 5,000 | 1,589.85 [1,479.90–1,593.80] | 290.60 [262.60–364.40] |
| nr2/nb2 | 1,000 | 123.35 [100.70–173.00] | 361.10 [312.80–1,090.00] |
| nr2/nb2 | 5,000 | 1,297.15 [1,196.60–1,417.80] | 728.55 [392.90–1,330.60] |

One additional native 5,000-creation comparison added identical CSV inputs to synthetic rich installations. Preview took 1,179.40 ms on the reference and 1,247.10 ms on the candidate. Confirmation took 9,982.90 ms and 13,575.30 ms respectively. Decision construction was outside the confirmation timing. This first native observation favored the reference. The focused repeat in reverse order after local builds and tests took 1,009.00 / 1,009.00 ms for preview and 11,384.30 / 7,832.40 ms for confirmation (reference / candidate). The two IPC comparisons favor opposite arms and include WebView and worker activity. The second started after the workspace suite, contract check and frozen replay. Local concurrent use can contribute to dispersion. The replicated Core series provides the steadier comparison. No cause was assigned to individual outliers. The mixed IPC result does not establish a systematic slowdown or a predictable end-to-end gain.

Independent read-only checks of the four post-import databases found 10,001 works per installation (5,000 original, 5,000 bulk creations and one single-row probe). Integrity and foreign keys passed. Existing rows and relationships matched the input. All imported metadata and genre associations had the same logical digest after excluding newly generated UUIDs and creation timestamps.

Each main native run confirmed a real import once and rejected replay. In a separate final run with manual backup active, confirmation reported `csv_preview_busy`. The same token and decisions then applied once after completion and replay returned `review_expired`. Exports matched the Core outputs by SHA-256. The test did not require a change to the Angular panel, contracts or picker.

## Qualification and disposition

- The Windows workspace on final production sources passed 235 Core and 37 native tests, plus the separate frozen SQLite 11 and portable v2 replay. Existing CSV cases exercise stale review, source and saga decisions, and late-error rollback. The final 203-work fixture builds its rows in one transaction through the shared writer. The targeted test passed in 0.73 s with the same export assertions. Targeted Clippy also passed on this last test-only revision. Strict Clippy, rustfmt and generated contract drift checks passed.
- The independent reviewer found no blocking issue after the fixture corrections and the follow-up on cached statement lifetime, rollback and the shared save path. Application files and the functional candidate were compared. No dependency, budget, migration, contract, visual or format change was needed.
- The owner accepted both localized changes. Integrated Windows and physical Android qualification remains part of L12.6. The comparison measures these synthetic distributions and this Windows host. It does not characterize physical Android, all catalogues or latency tails.
- Keep the separate #119 evidence and technical kit through L12.6 acceptance together with the untouched historical sets. The local archive retains raw rejected trials with their disposition. The review kit omits binaries, populated inputs, dependencies and personal data.
