# Lot 12 — Code quality, maintainability and performance

Indicative version `0.6.0`. Lot 12 follows the closed [Lot 11 milestone](https://github.com/Syht/vault-app/milestone/13) and precedes [Vault 1.0.0 Production readiness](https://github.com/Syht/vault-app/milestone/7). See the [roadmap](roadmap.md) and [Lot 12 milestone](https://github.com/Syht/vault-app/milestone/14).

Vault was developed by AI agents. The goal is to make the project easier for a human developer to understand, take ownership of and evolve. Assess the whole project, then agree on a proportionate set of corrections with the owner.

The owner accepted all ten [L12.1 audit](lot12-technical-audit.md) decisions with no outstanding arbitration. The fixed reference is `v0.5.0` (`f3e4aa1`). The [measurements](lot12-measurements.md) describe that revision. The audit covers architecture, maintainability, interface consistency, performance, defensive controls, test reliability and developer handover. The documentation PR for #91 authorizes no implementation.

## Approved increments

| Increment | Scope and acceptance |
| --- | --- |
| [L12.1](https://github.com/Syht/vault-app/issues/91) | [PR #103](https://github.com/Syht/vault-app/pull/103) integrated the audit, baseline, owner decisions and [regression protocol](validation.md#lot-12-regression-protocol) at `2d8ae06`. Preserve the evidence through L12.6. |
| [L12.2](https://github.com/Syht/vault-app/issues/104) | One branch `feature/104-regression-baseline-and-validation` and one PR after both steps. **L12.2a** freezes the [reference and coverage matrix](lot12-regression.md). The owner accepted the reference and limits **5/5** at `36e903b`. **L12.2b** restores the four Windows suites (E1), updates the [handover guide](technical-overview.md#find-a-change) (E2) and corrects Discovery overflow (B1). The owner accepted [L12.2b results](lot12-regression.md#l122b-differences) **6/6**, including the 18 intentional differences. [PR #105](https://github.com/Syht/vault-app/pull/105) integrated L12.2 at `079c1dd` on 2026-12-21 and closed #104. |
| [L12.3](https://github.com/Syht/vault-app/issues/106) | The owner accepted **L12.3a** (D1) **6/6** and [**L12.3b** (A2) **6/6**](validation.md#l123b-domain-rules-106). [PR #107](https://github.com/Syht/vault-app/pull/107) integrated both at `6856cfd` and closed #106. |
| [L12.4a–b · A1](https://github.com/Syht/vault-app/issues/108) | One branch `refactor/108-routed-work-detail`. **a** covers [architecture, characterization and decisions](lot12-work-detail.md). The owner accepted a **8/8** at `8ac8979` without reservations. **b** implements A1-D3, D2, D1 and the [routed detail](lot12-work-detail.md#l124b-ownership-after-extraction). Independent review is complete. Both visual matrices match. The owner accepted b **9/9** on `main-5VWL2QRY.js`. [PR #110](https://github.com/Syht/vault-app/pull/110) integrated both steps at `311d061` and closed #108. The tree matches `bc9f5e6`. |
| L12.4c–d · B2/B3 | Use `feature/100-catalog-visual-consistency` from integrated A1. **c** covers #100, #101 and [#109](https://github.com/Syht/vault-app/issues/109) (R3-05 shared average overflow). The owner definitively accepted L12.4c **8/8** without reservations on `main-HBVVUHHD.js` from `311d061`. Both historical saga modes passed on the tag and integrated A1 before visual edits. See the [candidate register](lot12-regression.md#l124c-change-register). **d** covers the [read-only CSV dialogs](lot12-regression.md#l124d-dialog-inventory-and-change-register) under [#111](https://github.com/Syht/vault-app/issues/111). The owner definitively accepted L12.4d **9/9** locally on `main-YJEPFJI7.js` from `86bc6bd`. [PR #112](https://github.com/Syht/vault-app/pull/112) integrated L12.4c and L12.4d at `1b8787a` (same tree as `ae78b44`) and closed #100, #101, #109 and #111. |
| L12.5 | The owner accepted [L12.5a](lot12-c2.md#owner-decisions) **6/6 without reservations**. The owner definitively accepted [L12.5b locally, 7/7](lot12-c2-results.md#accepted-decisions). Retain C alone, preserve first-render checks and defer C+. [PR #115](https://github.com/Syht/vault-app/pull/115) integrated both steps at `ac11987a` (same tree as `6509f53`) and closed [#113](https://github.com/Syht/vault-app/issues/113). Keep the [L12.6 observations](lot12-regression.md#c2-integrated-qualification) open. [Daily retention recovery](lot12-retention-recovery.md) for [#114](https://github.com/Syht/vault-app/issues/114) has an [accepted design, 10/10](lot12-retention-recovery.md#accepted-design-and-phase-2-status) and [G2 accepted locally, 8/8](lot12-retention-validation.md#owner-acceptance-and-final-recovery-check). [PR #117](https://github.com/Syht/vault-app/pull/117) integrated G2 at `5c604ce3` (same tree as `ffd5a15`) on 2026-12-22 and closed #114. The owner accepted the [publication design](lot12-daily-publication.md) **7/7**, including B for decisions 3 and 6. The owner accepted [2A/2B](lot12-daily-validation.md) and seven complementary decisions. The owner definitively accepted [#116 locally, 8/8](lot12-daily-results.md#final-owner-acceptance). [PR #118](https://github.com/Syht/vault-app/pull/118) integrated the accepted tree at `a596517` and closed #116. [L12.5c (C1 CSV, #119)](https://github.com/Syht/vault-app/issues/119) starts from that integrated revision. L12.5c is [accepted locally, 2/2](lot12-csv-performance.md#final-owner-acceptance) and [PR #120](https://github.com/Syht/vault-app/pull/120) integrated the accepted tree at `dc312737`, closing #119. The owner accepted [L12.5d (C4, #121) locally, 3/3](lot12-angular-loading.md#local-acceptance), including independent loading, the confirmed-write correction and the revised warning. [PR #122](https://github.com/Syht/vault-app/pull/122) integrated C4 at `34dfddb` (same tree as `2d96320`) and closed #121. Keep budgets unchanged and the two component scopes isolated. Use integrated L12.4 as the loading baseline for C4. Measure first access to Catalog and WorkDetail and their offline behavior. Evaluate CSV (C1) independently. Retain optimizations only on measured benefit with preserved behavior. |
| L12.5e | The owner accepted [L12.5e.1](lot12-ui-audit.md#owner-decisions) **14/14** and [L12.5e.2](lot12-ui-design.md#accepted-design) **7/7**, including Emerald for P04. [PR #124](https://github.com/Syht/vault-app/pull/124) integrated #123 at `a36a801` (same tree as `7701aec`) and closed the issue. Use the [interface conventions](ui-conventions.md). [L12.5e.3a #125](https://github.com/Syht/vault-app/issues/125) covers interaction safeguards on `fix/125-ui-interactions` for one PR. [PR #126](https://github.com/Syht/vault-app/pull/126) integrated the accepted #125 tree at `71fca42` and closed the issue. [L12.5e.3b #127](https://github.com/Syht/vault-app/issues/127) has final local owner acceptance. [PR #130](https://github.com/Syht/vault-app/pull/130) integrated the accepted tree at `cc4a548` and closed #127. [L12.5e.3c #131](https://github.com/Syht/vault-app/issues/131) has [final local owner acceptance, C01–C07](validation.md#feedback-and-language-131). [PR #132](https://github.com/Syht/vault-app/pull/132) integrated the accepted tree at `eca07f9` and closed #131. [L12.5e.3d #133](https://github.com/Syht/vault-app/issues/133) has [final local owner acceptance, R01–R06](validation.md#angular-reuse-133). [PR #134](https://github.com/Syht/vault-app/pull/134) integrated the accepted tree at `73d150e` and closed #133. [L12.5e.4 #135](https://github.com/Syht/vault-app/issues/135) has [final local owner acceptance](lot12-ui-convergence-review.md#final-local-acceptance) for R01–R11, C01–C08 and F01–F05. [PR #136](https://github.com/Syht/vault-app/pull/136) integrated the accepted tree at `3875eab` (identical to `69c5d97`), closed #135 and completed L12.5e. Each [later increment](lot12-ui-design.md#delivery-and-validation) needs its own owner instruction, issue, branch and PR. Integrated native checks belong to L12.6. Preserve the accepted B1–B3, WorkDetail and C4 contracts. No change to historical references. |
| L12.5f.4 | [#137](https://github.com/Syht/vault-app/issues/137) on `feature/137-illustration-intensity` from `3875eab`. [Final local owner acceptance, R01–R07](validation.md#illustrations-and-work-shortcuts-137). Integration is pending. One future PR groups five commits in order covering work shortcuts, intensity preferences, offline artwork, browser checks and documentation. |
| L12.5g | Planned only. Add optional time-based switching between light and dark themes. Under [R04](ui-interactions.md#illustration-intensities), clarify in French and English that the appearance reset covers mode and palette. Distinguish it from the separate intensity reset. |
| L12.6a | Planned only. Evaluate feasibility and attempt an experimental iOS IPA exclusively with free tools and services. Its result does not gate Vault 1.0.0. |
| L12.6b | Repeat the audit and comparable measurements against `v0.5.0`, review cumulative functional and visual differences, update documentation and qualify the integrated Windows and physical Android candidates with the owner. |

### L12.5b sequence

The [seven accepted decisions](lot12-c2-results.md#accepted-decisions) close the local experiments for #113.

| Step | Local outcome |
| --- | --- |
| L12.5b.1 | Reject deferral on [short-session risk](lot12-c2-results.md#initial-check). Keep the existing trigger, visibility and admission rules. |
| L12.5b.2 | Retain only C. Reuse prepared work and source statements within each snapshot. Preserve the transaction and SQL execution count. |
| L12.5b.3 | Defer C+ without building it. The residual loop includes required decoding and reconstruction. Reconsider batching only with new evidence. |
| L12.5b.4 | Accept the 66 main pairs, separate follow-ups, [validation](validation.md#l125b--capture-readers-113) and independent review. Retain the initial publication, profile switch, JPEG and first-write observations for L12.6. |

## Functional and visual non-regression

Preserve Vault 0.5.0 behavior, stored data, usability and appearance throughout all six increments. Only the individually approved corrections below may change the corresponding outcomes. The [regression protocol](validation.md#lot-12-regression-protocol) is mandatory.

- **Before application changes**, establish the immutable functional, visual and data reference from `v0.5.0` at `f3e4aa18f23893f0678c011f3993c96e2ba79d7e`. The [L12.1 evidence archive](lot12-measurements.md#evidence-retention) supplies the measurements and selected images. The L12.2a reference set includes the matrix, populated schema 11 fixture and portable v2 archive produced by the tag. Keep the following five historical evidence sets separate through L12.6 acceptance. Under `.agent/native-validation/lot12-evidence/`, retain `v0.5.0/` (L12.1), `regression-v0.5.0/` (L12.2a), `104-l12.2b/`, `106-l12.3a/` and `106-l12.3b/`. The last set includes both L12.3b R2-08 renders and their diagnostic. Also retain `108-l12.4a/`, `108-l12.4b/` and `100-l12.4c/` as three separate sets.
- **Before refactoring**, add characterization tests for observable behavior that existing checks do not protect. For every increment, test the affected paths and other consumers of shared code. Automate Playwright image comparisons at 1440 × 900, 390 × 844 and 320 × 740 in both themes. Check interactions, accessibility and persisted outcomes too.
- **At acceptance**, any regression, unexplained difference or missing required check blocks the affected scope. Record and justify each intentional difference individually. Never refresh the original reference to make a check pass. Keep development recipes short and targeted.
- **In L12.6**, compare the entire integrated candidate directly with the original reference to detect cumulative changes. Reconcile every exception and obtain integrated owner qualification on Windows and physical Android.

### Evidence retention

**R07 · #137.** Through L12.6 acceptance, keep the three [verified archives](validation.md#retained-archives-for-137) separate. Preserve `.agent/screenshots/f4/`, `.agent/screenshots/regression/f4-witness/`, `.agent/screenshots/regression/f4-dialog/` and `.agent/tmp/f4/` with the qualified patches and build evidence. Keep the final documentation and split checks in `.agent/tmp/f4-final/` separately. Earlier references remain frozen. L12.6b carries the integrated native checks previously assigned to L12.6.

Keep the original [#133 qualification](validation.md#angular-reuse-133) archives and `SHA256SUMS.txt` under `.agent/artifacts/133/` through **L12.6 acceptance**. Each archive includes its own manifest in the file count.

| Archive | Files | Manifest entries | SHA-256 |
| --- | ---: | ---: | --- |
| `133-technical.zip` | 998 | 997 | `cde406ff814998b84a113e2b3683f0c1e2fa1c9feadbba929ef4838202f11898` |
| `133-graphics.zip` | 1718 | 1717 | `480371956e2eee5cc5cd94dda405eea78a10ec9bd81d0283e411c86cafdeab3c` |

Retain the following separately outside Git over the same period.

- `.agent/tmp/e3d/` contains the qualified `133.patch`, six builds, `sizes.json`, logs, reports, scripts and discarded sources in `experiment/` and `firstTheme/`.
- `.agent/screenshots/e3d/index.html` indexes the paired images, boards, masks, first passes and replays. Keep the measurements and simulated request records alongside them.
- `.agent/tmp/e3d-final/` contains the post-acceptance patch series, cumulative patch, state hashes, checks, documents, commit inventory, PR draft and `133-finalisation.zip`. Preserve the original review materials unchanged.

Keep the two [#131 qualification](validation.md#feedback-and-language-131) archives and `131-feedback-SHA256SUMS.txt` together in `.agent/artifacts/131/` through **L12.6 acceptance**. The older `.agent/artifacts/131-feedback-*` files predate the final picker spacing. Keep them separate. Each ZIP contains one additional file, its own `MANIFEST.sha256`, excluded from the manifest entry count.

| Archive | Files | Manifest entries | SHA-256 |
| --- | ---: | ---: | --- |
| `131-feedback-technical.zip` | 1,469 | 1,468 | `932a9ff9d81266eb20a88701112e858f28dbadb07e66f664516d467995c1634d` |
| `131-feedback-graphics.zip` | 2,782 | 2,781 | `874c96ef9250ea2983b3cd91e1f9c7481114d820885b4af32abbbcb010b9bb64` |

Retain the separate local evidence for the same period, outside Git.

- `.agent/tmp/e3c/` contains the qualified `131.patch`, reconstruction log, reports, scripts, build logs, before/after assets and `sizes7.json`, `sizes9.json` and `sizes.json`. Preserve the original review documents inside the archives.
- `.agent/screenshots/e3c/` contains the index, original pairs, boards, measurements, comparison masks and intermediate trials. Under `.agent/screenshots/regression/` keep `131base/`, `131review11/` and intermediate `131*` runs. Use the [series inventory](lot12-regression.md#feedback-and-language-131) to identify the applicable build.
- `.agent/tmp/e3c-final/` holds the post-acceptance patch series, Git statistics, intermediate checks, file hashes, replay evidence and unpublished PR draft.

Keep the five [#127 qualification](validation.md#visual-roles-and-contrast-127) archives under `.agent/artifacts/` through L12.6 acceptance. Each row names the corresponding subdirectory under both `.agent/tmp/` (scripts, logs, builds and measurements) and `.agent/screenshots/` (captures and comparisons). Preserve intermediate trials separately from final runs.

| Directory | Archives | Manifest entries |
| --- | --- | --- |
| `e3b/` | `127-ui-technical-review.zip`, `127-ui-graphics-review.zip` | 287 + 1,243 |
| `e3b-b04/` | `127-ui-technical-b04-supplement.zip`, `127-ui-graphics-b04-supplement.zip` | 210 + 583 |
| `e3b-label/` | `127-ui-profile-label-supplement.zip` | 48 |

All five SHA-256 digests and 2,371 manifest entries were verified. Keep these local files outside Git, including the final split and replay evidence in `.agent/tmp/127-final/`.

Keep the [original and revised #125 evidence](validation.md#evidence-retention-for-125) separately through L12.6 acceptance.

Retain all four [#123 review archives](validation.md#ui-design-evidence) in `.agent/artifacts/`, the e1 and e2 folders under `.agent/tmp/` and `.agent/screenshots/`, including original trials, and the separate Emerald projection in `.agent/tmp/123-final/` through L12.6 acceptance.

Through **L12.6 acceptance**, preserve the following independent #114 sets alongside the eleven historical sets (3,953 entries) and 34 separate checks. Do not refresh the original snapshots to reflect later decisions.

- `.agent/native-validation/114-phase1/` (eight entries) and `.agent/artifacts/114-phase1-review.zip` retain the approved design and loss reproductions.
- `.agent/native-validation/114-phase2/` (135 entries) and `.agent/artifacts/114-phase2-review.zip` and `.agent/artifacts/114-phase2-graphics.zip` retain the reviewed F candidate, the A/B campaigns and the original review records.
- `.agent/native-validation/114-phase2-G/` (130 entries) and `.agent/artifacts/114-phase2-G-review.zip` and `.agent/artifacts/114-phase2-G-graphics.zip` retain the external findings, F reproductions, revised source and runtime manifests, separate measurements, UI comparisons and renewed independent review. Preserve the five distinct A, B, F, G1 and G2 executables, results, frozen data and reproduction inputs. See [retention validation](lot12-retention-validation.md).

- `.agent/native-validation/114-final-recovery/` retains the separate Windows recovery check, copied synthetic archives, logs and verifiable manifest. The five original #114 review and graphics ZIPs above remain immutable.
- Keep `.agent/native-validation/116-phase1/` and `.agent/artifacts/116-phase1-review.zip` independently through L12.6 acceptance. See the [publication diagnosis](lot12-daily-publication.md) for the integrated baseline and experiment scope.
- Retain the separate [2A/2B evidence](lot12-daily-validation.md) in `.agent/native-validation/116-phase2ab/` and `.agent/artifacts/116-phase2ab-review.zip` through L12.6 acceptance.
- Retain the separate [2C/2D qualification](lot12-daily-results.md), `.agent/native-validation/116-phase2cd/`, `.agent/screenshots/116-candidate/` and both `.agent/artifacts/116-phase2cd-*.zip` through L12.6 acceptance. Keep the original ZIPs, manifests and functional and instrumented executables at their recorded revisions. Later documentation updates belong to the working tree.
- Keep [#121 C4 evidence](lot12-angular-loading.md) in `.agent/native-validation/c4/`, `.agent/screenshots/regression/c4-*`, `.agent/screenshots/121/` and `.agent/artifacts/121-c4-{review,graphics}.zip` separately through L12.6 acceptance.
- Keep all five C4 ZIPs and the separate validation files outside Git through L12.6 acceptance. Retain the original post-write failures in `.agent/native-validation/c4-postwrite/`, `.agent/screenshots/121-postwrite/` and `.agent/artifacts/121-c4-postwrite.zip`. Keep the [corrected evidence](lot12-angular-loading.md#revalidation-and-limits) separately in `.agent/native-validation/c4-fix/` (including validation-only executable traceability), `.agent/screenshots/121-fix/`, the regression runs above and `.agent/artifacts/121-c4-fix-{review,graphics}.zip` through L12.6 acceptance.
- Keep [#119 C1 evidence](lot12-csv-performance.md) in `.agent/native-validation/c1/` (83 entries) and `.agent/artifacts/119-c1-review.zip` separately through L12.6 acceptance. Retain the raw results, rejected Cargo binary-reuse trials with their exclusion reasons, executable traceability and original reviewed snapshots. Record later decisions in the working documentation.

Keep the eight historical sets listed above (2,619 entries) and the separate ninth archive `111-l12.4d/` (1,097 entries) until L12.6 acceptance. The nine main manifests cover 3,716 entries. Verify the nested 25-entry L12.4a visual manifest independently. Retain the [quick-add traces](lot12-regression.md#library-quick-add-diagnostic) separately in `.agent/native-validation/lot12-library-quick-add/` through the same milestone. Preserve the #109 diagnostic independently at `.agent/native-validation/lot12-r3-05/`, with its own image and manifest. Keep archive contents and candidate files immutable.

The tenth independent set is `.agent/native-validation/lot12-evidence/113-l12.5a/`. Its 114 manifest entries bring the ten-set total to **3,830** (3,716 + 114). Count listed files, excluding the top-level manifests themselves. Keep the 25 nested checks, one #109 check and eight Library quick-add checks outside this total. All ten manifests and all three separate checks were verified at L12.5a closeout.

Keep the independent eleventh set `.agent/native-validation/lot12-evidence/113-l12.5b/` alongside these ten sets through L12.6 acceptance. Its 123 entries bring the total to **3,953 primary entries** excluding top-level manifests. Verification covered all eleven sets and separately the 25 nested entries, one #109 entry and eight Library quick-add entries. Preserve the frozen inputs, raw runs, exclusions, scripts, reproduction instructions, reviews and both verified 20-file ZIPs, including `.agent/artifacts/113-l12.5b-review.zip`. Archived documents preserve the pre-decision state. The [accepted results](lot12-c2-results.md#accepted-decisions) govern the final disposition.

Preserve the frozen C2 inputs, separate ledgers, pilot and timer evidence, scripts, logs, summaries, review, RUN.md and the 20-file external analysis package `.agent/artifacts/113-contre-analyse.zip` through **L12.6 acceptance**. The C2 manifest SHA-256 is `00852b801b6d685ce3fd89624a21c5e095093ccadcfc55c55e9891eabb9fba5a`. Archived documents capture the reviewed state before the final decisions. Use separate copies for reproduction and new campaigns.

## Ten accepted decisions

The identifiers below map to the [audit findings and validation strategies](lot12-technical-audit.md#decisions-and-sequence). The owner accepted all ten without reservation. Each increment still requires authorization to start.

| Decision | Increment | Scope and limits |
| --- | --- | --- |
| 1 · E1 | L12.2 | Maintain one current SQLite schema expectation (11), keep historical cases explicit and prove an unexpected version still fails. Run each of the four suites end to end on isolated Windows release data including persistence, integrity and foreign keys. |
| 2 · E2 | L12.2 | Document current entry points, supported tool versions and the tracking and CSV change paths. Verify the setup and handover instructions. |
| 3 · B1 | L12.2 | Narrow the form selector without hiding overflow. Rerun the interrupted Discovery scenario in full and check ordinary controls, keyboard selection and visible focus across all six render configurations. |
| 4 · D1 | L12.3 | Distinguish refusal before CSV preview consumption from late refusal, expiry or unknown outcome. Keep choices and allow explicit manual retry only for a confirmed reusable token. Otherwise reconcile the outcome and require fresh verification before writing. Cover backup overlap, late refusal, expiry, rollback and double submission with independent review. |
| 5 · A2 | L12.3 | Separately share Rust eligibility predicates and exercise equivalent format, date, publication state and discarded-field cases across Angular and Rust. Use existing Rust saga whitespace semantics in Angular. Test NFC, U+0085, U+FEFF, homonyms and CSV without rewriting stored names or changing title rules. |
| 6 · A1 | L12.4 | Characterize Catalog, Library and Collections navigation, then progressively extract routed work detail. Preserve URLs, Back, random return, scroll, filters, focus, drafts, pending writes and profile changes. Require focused independent review and no visual change from extraction. |
| 7 · B2/B3 | L12.4 | Review [#100](https://github.com/Syht/vault-app/issues/100) saga navigation versus unlinking and [#101](https://github.com/Syht/vault-app/issues/101) genre and contributor removal controls separately, including hover, focus, disabled states and touch targets. Collections stays visually unchanged. Limit close icon, outside dismissal, Escape and redundant footer removal to affected read-only dialogs. Close only the topmost dialog, restore focus and protect confirmations and edits. |
| 8 · C2 | L12.5 | Alternate comparable runs and let backups finish. Separate startup, wait time, SQLite capture and publication. Check actions during work, first backup, unchanged next day, edits, concurrent CSV, interruption, verification, restore and retention. Preserve daily semantics. |
| 9 · C1 | L12.5 | Evaluate grouped CSV reads with both sagas and attributed sources. Compare bytes, order, provenance and round trips. Profile import confirmation separately and preserve atomicity and review safeguards. |
| 10 · C4 | L12.5 | Evaluate deferred Catalog loading and duplicated styles. Measure bundle size, startup, first and repeated Catalog access and offline navigation. Keep Angular budgets unchanged. |

Retain the current architecture and single SQLite worker. A3 and A4 are deferred pending concrete evidence. Broad rewrites, additional caches, parallel SQLite workers and unjustified contract changes remain outside the approved scope. C3 records the observed list and cover performance and carries no optimization commitment.

## Measurements and delivery

Use representative libraries of different sizes, with documented data composition and distributions. Record the revision, build profile, toolchain, platform and hardware, dataset, scenario, and measurement procedure. Distinguish cold and warm runs where relevant and record variability across repeated runs. Repeat the same measurements for approved optimizations and keep the before and after results comparable. Choose performance targets from the baseline and the owner's priorities.

Any further change to accepted functionality, appearance, usability or data contracts requires an explicit owner decision. Group the approved work into independent, coherent PRs with a focused validation plan for each. L12.6 compares the resulting code and measurements with L12.1, updates the handover documentation and qualifies the integrated lot.

Production readiness follows Lot 12. It retains production packaging, the final SQLite baseline and full integrated qualification and regression checks on Windows, native Linux and physical Android, with owner manual acceptance.
