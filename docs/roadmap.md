# Vault roadmap

The [functional overview](functional-overview.md), [technical architecture](technical-overview.md) and [validation record](validation.md) describe Vault and its qualification. The [Lot 7 functional specification](lot7-functional-specification.md) and [provider reference](external-providers.md) record the accepted scope and provider decisions. GitHub tracks delivery.

## Lot 7 — Local features and qualification

[Lot 7 milestone](https://github.com/Syht/vault-app/milestone/8)

| Increment | Scope | Integration plan | Issue |
| --- | --- | --- | --- |
| L7.1 | Historical CI diagnostic and approved optimizations | Diagnostic and workflow work integrated in [PR #67](https://github.com/Syht/vault-app/pull/67). | [#56](https://github.com/Syht/vault-app/issues/56) |
| L7.2 | English/French internationalization and terminology corrections across the existing UI | Functionally accepted with 16/16 manual checks. Integrated in [PR #68](https://github.com/Syht/vault-app/pull/68). | [#57](https://github.com/Syht/vault-app/issues/57) |
| L7.3 | Settings, display modes, ten palettes, unsaved title changes, and sidebar and creation-label refinements | Functionally accepted with 20/20 owner checks and final visual approval. Integrated in [PR #69](https://github.com/Syht/vault-app/pull/69). | [#58](https://github.com/Syht/vault-app/issues/58) |
| L7.4 | Rust, SQLite and IPC model, identity and tracking, including removal of first-release channels and platforms | Model checkpoint validated on the shared L7.4/L7.5 branch. Common owner acceptance reached 20/20. Integrated in [PR #70](https://github.com/Syht/vault-app/pull/70). | [#34](https://github.com/Syht/vault-app/issues/34) |
| L7.5 | Forms, details, catalog, libraries and Dashboard, including removal of the TV-series first-release field | Common owner acceptance reached 20/20 on Windows and physical Android. Integrated in [PR #70](https://github.com/Syht/vault-app/pull/70). | [#59](https://github.com/Syht/vault-app/issues/59) |
| L7.6 | External providers, configuration, covers and discovery | Final owner acceptance complete on Windows and physical Android, including the API credential layout and cover editor. Complementary acceptance passed 7/7. Integrated in [PR #71](https://github.com/Syht/vault-app/pull/71). | [#60](https://github.com/Syht/vault-app/issues/60) |
| L7.7 | Offline backup, restoration and portable exchange | Integrated in [PR #72](https://github.com/Syht/vault-app/pull/72). | [#16](https://github.com/Syht/vault-app/issues/16) |
| L7.8 | Native desktop configuration | Owner accepted all nine manual checks on Windows and physical Android. Integrated in [PR #73](https://github.com/Syht/vault-app/pull/73). Native Linux desktop qualification remains due before the first public distribution. | [#61](https://github.com/Syht/vault-app/issues/61) · [Validation](validation.md#l78-owner-acceptance) |
| L7.9 | Remaining cross-cutting ergonomics | Final candidate accepted on Windows and physical Android (eight scenarios total, no remaining feedback). Integrated in [PR #74](https://github.com/Syht/vault-app/pull/74). | [#29](https://github.com/Syht/vault-app/issues/29) · [Validation](validation.md#l79-final-owner-acceptance) |
| L7.10 | [Approved About, icons, palette and rating refinements](lot7-functional-specification.md#l710-approved-finishing-work), integrated qualification, documentation and Lot 7 closure | Owner acceptance complete for `0.1.0`. The integrated recipe passed 9/9 on Windows and physical Android, and the final visual refinements were accepted from captures. Integrated into `main` in [PR #81](https://github.com/Syht/vault-app/pull/81) after CI passed. Lot 7 is closed. Windows and Linux CI coverage remains in scope. Public beta and public distribution are outside Lot 7. | [#62](https://github.com/Syht/vault-app/issues/62) · [Final acceptance](validation.md#l710-final-owner-acceptance) |

Full native Linux qualification, including manual acceptance, remains required before the first public distribution.

L7.4 and L7.5 have two distinct development and validation stages and one approved integration PR. Before integrating, validate generated IPC and serialization, SQLite identity/concurrency and profile isolation, and complete native catalog, library, Dashboard and import journeys. The existing Open Library, TVmaze and Wikidata paths must still work, including requesting a publication format if unknown. Each independent delivery starts from updated main after the preceding integration. Branches and PRs require explicit authorization.

## Lot 8 — Search and navigation

[Lot 8 milestone](https://github.com/Syht/vault-app/milestone/10)

Vault `0.1.0` is the first complete functional milestone. The `v0.1.0` tag identifies the accepted Lot 7 integration commit `faec2fa`. Lot 8 opens application version `0.2.0` on `feature/lot8-data-foundation`.

| Increment | Scope | Issue |
| --- | --- | --- |
| L8.1 | Shared data foundation for Lots 8 and 9. Owner accepted 3/3 after the tracking validation fix. Integrated in [PR #83](https://github.com/Syht/vault-app/pull/83). | [#82](https://github.com/Syht/vault-app/issues/82) |
| L8.2 | Advanced catalog and library ordering. Owner accepted the feature for integration with 12/12 visual checks and the applicable automated evidence. Integrated in [PR #85](https://github.com/Syht/vault-app/pull/85). Native owner acceptance is recorded in the integrated Lot 8 result. | [#75](https://github.com/Syht/vault-app/issues/75) · [Validation](validation.md#l82-integration-acceptance) |
| L8.3 | Cross-media sagas, saga filtering and schema 11 archive recovery. Owner accepted the final functional and graphical results, including the 11/11 visual review and final adjustments. Integrated into `main` in [PR #86](https://github.com/Syht/vault-app/pull/86). Native owner acceptance is recorded in the integrated Lot 8 result. | [#76](https://github.com/Syht/vault-app/issues/76) · [Validation](validation.md#l83-integration-acceptance) |
| L8.4 | Random selection over the complete filtered result set, including Saga. Owner definitively accepted the functional and graphical results (7/7) without further corrections. Integrated in [PR #87](https://github.com/Syht/vault-app/pull/87). Native owner acceptance is recorded in the integrated Lot 8 result. | [#77](https://github.com/Syht/vault-app/issues/77) · [Validation](validation.md#l84-random-selection) |

The [approved functional requirements](future-functional-specification.md) and [approved L8.1 design](lot8-data-foundation.md) define the preparation scope. L8.1 qualifies persistence and archive compatibility before the dependent increments. L8.1 has its own integration PR.

All four Lot 8 increments are integrated at `d62dff5`. The owner definitively accepted Vault `0.2.0` on Windows and physical Android with **5/5** integrated scenarios and no outstanding defects or remarks. The [final validation record](validation.md#final-lot-8-owner-acceptance) identifies the tested candidates and platform results. This acceptance covers SQLite 11 and portable format v2.

The documentation closure integrated in [PR #88](https://github.com/Syht/vault-app/pull/88) at `6795edd`. The owner tagged that commit `v0.2.0` and the [Lot 8 GitHub milestone](https://github.com/Syht/vault-app/milestone/10) is closed.

## Lot 9 — Personalization

Vault `0.3.0` groups two independently integrated increments under the [Lot 9 milestone](https://github.com/Syht/vault-app/milestone/11).

| Increment | Scope | Issue |
| --- | --- | --- |
| L9.1 | Personal comments in work details. The owner definitively accepted the graphical and functional results (8/8), including the tracking heading and editor focus retouches. Integrated in [PR #89](https://github.com/Syht/vault-app/pull/89). | [#78](https://github.com/Syht/vault-app/issues/78) · [Validation](validation.md#l91-personal-comments) |
| L9.2 | Personal collections and collection filters, including random selection. Definitively accepted by the owner at 11/11 for the functional and graphical review and 6/6 for the final retouches, with no outstanding feedback. Integrated in [PR #92](https://github.com/Syht/vault-app/pull/92). | [#79](https://github.com/Syht/vault-app/issues/79) · [Validation](validation.md#l92-personal-collections) |

The owner definitively accepted Vault `0.3.0` on Windows and physical Android, with **5/5** scenarios passed and no defects or remarks. The acceptance applies to the standalone Windows EXE and signed Android ARM64 APK built from `d2b18da`. The [validation record](validation.md#lot-9-integrated-native-qualification) contains the candidate hashes. [PR #94](https://github.com/Syht/vault-app/pull/94) integrated the closure at `6b7986e`, which carries the owner's `v0.3.0` tag. The milestone is closed and the local acceptance kit was removed. Frontend budget warnings remain scheduled for the [Lot 12 audit](lot12-technical-plan.md).

## Lot 10 — Work enrichment

Vault `0.4.0` opens [Lot 10](https://github.com/Syht/vault-app/milestone/12) on `feature/lot10-work-enrichment` for [#65](https://github.com/Syht/vault-app/issues/65). The owner accepted the functional and visual decisions at **15/15**, with no remarks. Work starts with the Rust and IPC foundation, followed by Angular integration and visual review. The grouped Windows and Android native qualification follows feature acceptance. The [provider reference](external-providers.md#lot-10--selective-work-enrichment) records the approved field-level provenance policy with SQLite 11 and portable v2.

The owner definitively accepted the final refinements at **4/4**, with no further remarks. [PR #95](https://github.com/Syht/vault-app/pull/95) integrated [#65](https://github.com/Syht/vault-app/issues/65) at `ce66407`. The owner definitively accepted the corrected `10abdbe` candidates at **5/5** on Windows and physical Android, with no defects or remarks. [PR #97](https://github.com/Syht/vault-app/pull/97) integrated the correction and closure at `4ed2c7a`, the verified local and remote target of the owner's `v0.4.0` tag, and closed [#96](https://github.com/Syht/vault-app/issues/96). The milestone is closed. The [validation record](validation.md#final-lot-10-owner-acceptance) preserves the candidate hashes. The frontend budget warnings remain with the [Lot 12 audit](lot12-technical-plan.md).

## Later delivery

| Delivery | Version target | Scope |
| --- | --- | --- |
| [Lot 11 — CSV import and export](https://github.com/Syht/vault-app/milestone/13) | `0.5.0` | [Non-destructive shared catalog import and export #80](https://github.com/Syht/vault-app/issues/80). Initial decisions 13/13, export 5/5, revised decisions 4/4 and final technical decisions 11/11 accepted. Owner functional and graphical review definitively accepted 9/9. Closed after integration and native acceptance on Windows and Android. [Transfer design](lot11-csv-transfer-proposal.md) · [Validation](validation.md#lot-11--csv-import-and-export). |
| [Lot 12 — Code quality, maintainability and performance](https://github.com/Syht/vault-app/milestone/14) | Indicative `0.6.0` | The [audit report](lot12-technical-audit.md) uses `v0.5.0` as its baseline. The owner accepted [all ten decisions](lot12-technical-plan.md#ten-accepted-decisions) from [L12.1 #91](https://github.com/Syht/vault-app/issues/91). [PR #103](https://github.com/Syht/vault-app/pull/103) integrated L12.1 at `2d8ae06`. [L12.2 #104](https://github.com/Syht/vault-app/issues/104) has one branch and one integration PR. [L12.2a regression evidence](lot12-regression.md) was accepted **5/5** at `36e903b`. [L12.2b](lot12-regression.md#l122b-differences) was accepted **6/6** for Windows validation, handover, Discovery and regression results. [PR #105](https://github.com/Syht/vault-app/pull/105) integrated L12.2 at `079c1dd` on 2026-12-21 and closed #104. [L12.3 #106](https://github.com/Syht/vault-app/issues/106) uses one branch and one PR. The owner accepted L12.3a (D1) **6/6**. The owner accepted [L12.3b (A2) **6/6**](validation.md#l123b-domain-rules-106). [PR #107](https://github.com/Syht/vault-app/pull/107) integrated L12.3 at `6856cfd` and closed #106. [#108](https://github.com/Syht/vault-app/issues/108) groups L12.4a [characterization and proposal](lot12-work-detail.md) and L12.4b extraction in one PR. The owner accepted L12.4a **8/8** at `8ac8979` without reservations. [L12.4b](validation.md#l124b-routed-work-detail-108) includes the three targeted fixes and the routed detail. Independent review is complete with 252 + 24 identical comparisons. The owner definitively accepted L12.4b **9/9** on `main-5VWL2QRY.js`. [PR #110](https://github.com/Syht/vault-app/pull/110) integrated both steps at `311d061` and closed #108. The tree matches `bc9f5e6`. [L12.4c](lot12-regression.md#l124c-change-register) is locally accepted **8/8** without reservations on `main-HBVVUHHD.js` from `311d061`. Integration is pending on `feature/100-catalog-visual-consistency`. A second PR will group L12.4c (#100, #101 and [#109](https://github.com/Syht/vault-app/issues/109) for the R3-05 overflow) and L12.4d (affected read-only dialogs), after both steps receive owner acceptance. The [six-increment plan](lot12-technical-plan.md#approved-increments) assigns work detail and visual corrections to L12.4 and measured performance work to L12.5. Use integrated L12.4 as the loading baseline and measure first access and offline behavior for Catalog and WorkDetail. [Regression checks](validation.md#lot-12-regression-protocol) apply throughout. L12.6 compares the integrated result with the original tag and qualifies Windows and physical Android. |
| [Production readiness](https://github.com/Syht/vault-app/milestone/7) | `1.0.0` | [Residual Android production work #20](https://github.com/Syht/vault-app/issues/20), production packaging, [final SQLite baseline #64](https://github.com/Syht/vault-app/issues/64) and final qualification including manual acceptance on native Linux. |

The owner definitively accepted Lot 11 with no defect or remark. The initial native recipe passed **5/5** on Windows and physical Android at `3b5c438`, and the final complementary recipe passed **6/6** after the corrections through `4f72dc1`. [PR #98](https://github.com/Syht/vault-app/pull/98) integrated [#80](https://github.com/Syht/vault-app/issues/80). The [final validation record](validation.md#final-lot-11-owner-acceptance) distinguishes the two candidate sets. [Qualification PR #102](https://github.com/Syht/vault-app/pull/102) merged into `main` at [`f3e4aa18f23893f0678c011f3993c96e2ba79d7e`](https://github.com/Syht/vault-app/commit/f3e4aa18f23893f0678c011f3993c96e2ba79d7e). The annotated [`v0.5.0` tag](https://github.com/Syht/vault-app/tree/v0.5.0) points to this integration commit. [Milestone #13](https://github.com/Syht/vault-app/milestone/13) closed with no open issues. Frontend budgets and issues [#100](https://github.com/Syht/vault-app/issues/100) and [#101](https://github.com/Syht/vault-app/issues/101) remain tracked for L12.5 and L12.4 respectively.

Production readiness follows Lot 12 and retains full final qualification on Windows, native Linux and physical Android, including owner manual acceptance.

Android parity was established in Lot 6. Lot 7 added and qualified native workflows on physical Android, including offline use and portable transfer with Windows. See the [validation record](validation.md#l710-final-owner-acceptance). The former Android milestone tracks the remaining production scope under the 1.0.0 milestone.

The [Future milestone](https://github.com/Syht/vault-app/milestone/9) retains [verified-rights artwork #33](https://github.com/Syht/vault-app/issues/33), [selective profile export #63](https://github.com/Syht/vault-app/issues/63) and [synchronization #32](https://github.com/Syht/vault-app/issues/32). Synchronization stays deferred until actual Vault use demonstrates a concrete need.

## Lot 6 integration

The native foundation, catalog and personal workflows went through [PR #49](https://github.com/Syht/vault-app/pull/49). Covers and Dashboard went through [PR #53](https://github.com/Syht/vault-app/pull/53). External discovery went through [PR #54](https://github.com/Syht/vault-app/pull/54).

The owner accepted the final standalone candidate in L6.13. [#19](https://github.com/Syht/vault-app/issues/19) · [Acceptance evidence](validation.md#owner-acceptance-l613)

L6.14 integrated the standalone cleanup and acceptance record into main through [PR #55](https://github.com/Syht/vault-app/pull/55). [#48](https://github.com/Syht/vault-app/issues/48) is closed. [Lot 6 milestone](https://github.com/Syht/vault-app/milestone/6)
