# Vault roadmap

The [functional overview](functional-overview.md), [technical architecture](technical-overview.md) and [validation record](validation.md) describe the application delivered in Lot 6. The [Lot 7 functional specification](lot7-functional-specification.md) and [provider reference](external-providers.md#lot-7-planned-discovery) define the approved target. GitHub tracks delivery.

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
| L7.10 | [Approved About, icons, palette and rating refinements](lot7-functional-specification.md#l710-approved-finishing-work), integrated qualification, documentation and Lot 7 closure | Owner acceptance complete for `0.1.0`. The integrated recipe passed 9/9 on Windows and physical Android, and the final visual refinements were accepted from captures. Integration into `main` and Lot 7 closure are pending. Windows and Linux CI coverage remains in scope. Public beta and public distribution are outside Lot 7. | [#62](https://github.com/Syht/vault-app/issues/62) · [Final acceptance](validation.md#l710-final-owner-acceptance) |

Full native Linux qualification, including manual acceptance, remains required before the first public distribution.

L7.4 and L7.5 have two distinct development and validation stages and one approved integration PR. Before integrating, validate generated IPC and serialization, SQLite identity/concurrency and profile isolation, and complete native catalog, library, Dashboard and import journeys. The existing Open Library, TVmaze and Wikidata paths must still work, including requesting a publication format if unknown. Each independent delivery starts from updated main after the preceding integration. Branches and PRs require explicit authorization.

## Version milestones

Vault `0.1.0` is the first complete functional milestone. Keep that version on the Lot 7 candidate. After acceptance and merge into `main`, the owner will create the `v0.1.0` Git tag manually. The next development branch will use `0.2.0`. Public distribution is outside this milestone.

## Later delivery

- [Lot 8](https://github.com/Syht/vault-app/milestone/7) tracks Android adaptation and delivery. [#20](https://github.com/Syht/vault-app/issues/20)
- The existing [Future milestone](https://github.com/Syht/vault-app/milestone/9) also retains verified-rights artwork, selective profile export and the preproduction SQLite version 1 baseline. [#33](https://github.com/Syht/vault-app/issues/33) · [#63](https://github.com/Syht/vault-app/issues/63) · [#64](https://github.com/Syht/vault-app/issues/64)

### Proposed delivery groups

The [future functional specification](future-functional-specification.md) records approved product requirements. The sequence below is a proposal for owner arbitration. Lot numbers remain unassigned and Lot 8 retains its existing scope and milestone.

| Group | Proposed scope | Tracking |
| --- | --- | --- |
| Search and navigation | Advanced ordering, cross-media sagas and random selection. Establish saga filtering before qualifying random selection with sagas. Separate saga migration as an independent delivery if design requires it. | [#75](https://github.com/Syht/vault-app/issues/75), [#76](https://github.com/Syht/vault-app/issues/76), [#77](https://github.com/Syht/vault-app/issues/77) |
| Personalization | Personal comments and collections. Extend random selection to collection filters when collections land. | [#78](https://github.com/Syht/vault-app/issues/78), [#79](https://github.com/Syht/vault-app/issues/79) |
| External enrichment | Explicit review and selective updates to an existing catalog title. Keep its design and qualification independent from bulk import. | [#65](https://github.com/Syht/vault-app/issues/65) |
| Bulk CSV import | Standalone design and delivery for validated bulk import, using the established identity and portability rules. | [#80](https://github.com/Syht/vault-app/issues/80) |
| Synchronization | Deferred until real use demonstrates a need. | [#32](https://github.com/Syht/vault-app/issues/32) |

Groups with significant complexity need their own design, qualification and integration scope. None of the proposed groups is part of L7.10.

## Lot 6 integration

The native foundation, catalog and personal workflows went through [PR #49](https://github.com/Syht/vault-app/pull/49). Covers and Dashboard went through [PR #53](https://github.com/Syht/vault-app/pull/53). External discovery went through [PR #54](https://github.com/Syht/vault-app/pull/54).

The owner accepted the final standalone candidate in L6.13. [#19](https://github.com/Syht/vault-app/issues/19) · [Acceptance evidence](validation.md#owner-acceptance-l613)

L6.14 integrated the standalone cleanup and acceptance record into main through [PR #55](https://github.com/Syht/vault-app/pull/55). [#48](https://github.com/Syht/vault-app/issues/48) is closed. [Lot 6 milestone](https://github.com/Syht/vault-app/milestone/6)
