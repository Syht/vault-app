# Vault roadmap

The [functional overview](functional-overview.md), [technical architecture](technical-overview.md) and [validation record](validation.md) describe the application delivered in Lot 6. The [Lot 7 functional specification](lot7-functional-specification.md) and [provider reference](external-providers.md#lot-7-planned-discovery) define the approved target. GitHub tracks delivery.

## Lot 7 — Local features and qualification

[Lot 7 milestone](https://github.com/Syht/vault-app/milestone/8)

| Increment | Scope | Integration plan | Issue |
| --- | --- | --- | --- |
| L7.1 | Historical CI diagnostic and approved optimizations | Diagnostic first, based exclusively on completed runs. Separate workflow approval and PR. | [#56](https://github.com/Syht/vault-app/issues/56) |
| L7.2 | English/French internationalization and terminology corrections across the existing UI | Functionally accepted with 16/16 manual checks. Integrated in [PR #68](https://github.com/Syht/vault-app/pull/68). | [#57](https://github.com/Syht/vault-app/issues/57) |
| L7.3 | Settings, display modes, ten palettes, unsaved title changes, and sidebar and creation-label refinements | Functionally accepted with 20/20 owner checks and final visual approval. Integration into `main` awaits an authorized PR and successful CI. | [#58](https://github.com/Syht/vault-app/issues/58) |
| L7.4 | Rust, SQLite and IPC model, identity and tracking, including removal of first-release channels and platforms | Model checkpoint validated on the shared L7.4/L7.5 branch. Common owner acceptance reached 20/20. | [#34](https://github.com/Syht/vault-app/issues/34) |
| L7.5 | Forms, details, catalog, libraries and Dashboard, including removal of the TV-series first-release field | Common owner acceptance reached 20/20 on Windows and physical Android. The common PR awaits authorization and CI. | [#59](https://github.com/Syht/vault-app/issues/59) |
| L7.6 | External providers, configuration, covers and discovery | Final owner acceptance complete on Windows and physical Android, including the API credential layout and cover editor. Complementary acceptance passed 7/7. Ready for the single integration PR into `main`. | [#60](https://github.com/Syht/vault-app/issues/60) |
| L7.7 | Offline backup, restoration and portable exchange | After the shared model stabilizes and L7.6 resolves provider storage and export eligibility. | [#16](https://github.com/Syht/vault-app/issues/16) |
| L7.8 | Native desktop configuration | Owner accepted all nine manual checks on Windows and physical Android. Integrated in [PR #73](https://github.com/Syht/vault-app/pull/73). Native Linux desktop qualification remains due before the first public distribution. | [#61](https://github.com/Syht/vault-app/issues/61) · [Validation](validation.md#l78-owner-acceptance) |
| L7.9 | Remaining cross-cutting ergonomics | Final candidate accepted on Windows and physical Android (eight scenarios on each, no remaining feedback). Integration into `main` is pending. | [#29](https://github.com/Syht/vault-app/issues/29) · [Validation](validation.md#l79-final-owner-acceptance) |
| L7.10 | Integrated qualification, documentation and final integration | Start after L7.9 is merged and the owner confirms the local `main` is updated. Qualify Windows and Android, keep Windows and Linux CI coverage, and run targeted local Linux checks for Linux-specific risks. Public beta and public distribution are outside Lot 7. | [#62](https://github.com/Syht/vault-app/issues/62) |

Full native Linux qualification, including manual acceptance, is required before the first production release.

L7.4 and L7.5 have two distinct development and validation stages and one approved integration PR. Before integrating, validate generated IPC and serialization, SQLite identity/concurrency and profile isolation, and complete native catalog, library, Dashboard and import journeys. The existing Open Library, TVmaze and Wikidata paths must still work, including requesting a publication format if unknown. Each independent delivery starts from updated main after the preceding integration. Branches and PRs require explicit authorization.

## Later delivery

- [Lot 8](https://github.com/Syht/vault-app/milestone/7) tracks Android adaptation and delivery. [#20](https://github.com/Syht/vault-app/issues/20)
- [Future milestones](https://github.com/Syht/vault-app/milestone/9) include possible synchronization between installations, selective profile export and consolidating the initial SQLite schema as version 1 before the first production release. The latter establishes the baseline for immutable incremental migrations after production. Broader verified-rights artwork and a dedicated workflow for external enrichment of existing titles also remain future work. [#32](https://github.com/Syht/vault-app/issues/32) · [#33](https://github.com/Syht/vault-app/issues/33) · [#63](https://github.com/Syht/vault-app/issues/63) · [#64](https://github.com/Syht/vault-app/issues/64) · [#65](https://github.com/Syht/vault-app/issues/65)

## Lot 6 integration

The native foundation, catalog and personal workflows went through [PR #49](https://github.com/Syht/vault-app/pull/49). Covers and Dashboard went through [PR #53](https://github.com/Syht/vault-app/pull/53). External discovery went through [PR #54](https://github.com/Syht/vault-app/pull/54).

The owner accepted the final standalone candidate in L6.13. [#19](https://github.com/Syht/vault-app/issues/19) · [Acceptance evidence](validation.md#owner-acceptance-l613)

L6.14 integrated the standalone cleanup and acceptance record into main through [PR #55](https://github.com/Syht/vault-app/pull/55). [#48](https://github.com/Syht/vault-app/issues/48) is closed. [Lot 6 milestone](https://github.com/Syht/vault-app/milestone/6)
