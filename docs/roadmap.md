# Vault roadmap

The [functional overview](functional-overview.md), [technical architecture](technical-overview.md) and [validation record](validation.md) describe the current application and its acceptance evidence. The roadmap tracks delivery scope. GitHub issues track individual changes.

| Stage | Status | Scope |
| --- | --- | --- |
| Lots 1–5 | Closed | Completed milestones. |
| L6.0–L6.6 | Completed | Native foundation, SQLite, local profiles, shared catalog and personal libraries. [Integration #49](https://github.com/Syht/vault-app/pull/49) |
| L6.7 | Completed | Personal tracking and ratings. [#42](https://github.com/Syht/vault-app/issues/42) · [Integration #49](https://github.com/Syht/vault-app/pull/49) |
| L6.8–L6.9 | Completed | Shared and personal covers and Dashboard. [#43](https://github.com/Syht/vault-app/issues/43) · [#44](https://github.com/Syht/vault-app/issues/44) · [Integration #53](https://github.com/Syht/vault-app/pull/53) |
| L6.10–L6.12 | Completed | Shared discovery, native HTTPS, Open Library, TVmaze and Wikidata. [#45](https://github.com/Syht/vault-app/issues/45) · [#46](https://github.com/Syht/vault-app/issues/46) · [#47](https://github.com/Syht/vault-app/issues/47) · [Integration #54](https://github.com/Syht/vault-app/pull/54) |
| L6.13 | Final acceptance pending | Integrated technical baseline established on `feature/multiplatform-integration`. Final owner recipe covers the consolidated candidate on Windows, Linux/WSLg and physical Android. |
| L6.14 | Not started | Close Lot 6 after final acceptance. Resolve or explicitly accept remaining findings, reconcile validation and obtain independent review before integration. |
| Lot 7 | Future | Portable exchange, local backup and restoration, configuration and UX refinements including desktop window activation, and the first desktop beta. |
| Lot 8 | Future | Android-specific adaptations and delivery. |
| Later lots | Future | Advanced features and potentially connected operation, subject to separate design and approval. |

L6.13 and L6.14 share `feature/multiplatform-integration` and one integration PR into `main`. Integration requires owner approval and applicable CI. Source integration and platform acceptance do not grant publication approval.

Separate installations own independent local data. Connected operation and synchronization require a separate design. See [#32](https://github.com/Syht/vault-app/issues/32).
