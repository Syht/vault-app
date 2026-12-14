# Vault Project Roadmap

> **Status:** Approved direction and current delivery status, 2026-12-14. This roadmap is an overview; the [functional overview](functional-overview.md), ADRs, [L6.2a](l6-2a-target-architecture.md) and [L6.2b](l6-2b-porting-plan.md) define behavior, architecture and detailed acceptance. Approval does not authorize implementation or Git operations.

## Baseline and target

Lots 1–5 are completed Java/Spring Boot, Angular and PostgreSQL functional heritage, preserved by `legacy-java-v0.1.0`. Their code was retired in L6.3a; it is not the target architecture. The Angular/Rust/Tauri 2 reconstruction is accepted through L6.9. SQLite stores local profiles, the shared six-type catalog, personal libraries, progress, ratings and shared and personal covers. Later features remain to be reconstructed. Reconstruction preserves functional guarantees with approved local profiles without authentication. No experimental Java data migration is planned.

## Delivery

| Stage      | Status                                      | Scope                                                                                                                                            |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lots 1–5   | Completed, archived as functional reference | Java lifecycle/accounts, catalog, personal libraries, Angular workflows, optional external providers.                                            |
| L6.0       | Completed                                   | Multiplatform feasibility study.                                                                                                                 |
| L6.1       | Completed                                   | Multiplatform proof of concept; online search failed during manual acceptance on all three platforms despite an automated Windows HTTPS success. |
| L6.2a      | Completed                                   | Approved target architecture and data model.                                                                                                     |
| L6.2b      | Completed                                   | Approved clean-slate reconstruction and validation plan.                                                                                         |
| L6.2c      | Completed                                   | Documentation, tracking and agent configuration consolidation.                                                                                   |
| L6.3a      | Completed                                   | Retire legacy application and prototype, preserve evidence and reference.                                                                        |
| L6.3b      | Completed                                   | Initialize fresh Rust/Tauri/Angular foundation after version approval.                                                                           |
| L6.4       | Completed                                   | SQLite persistence and local profiles.                                                                                                           |
| L6.5       | Completed                                   | Shared catalog and six media types.                                                                                                              |
| L6.6       | Completed                                   | [Personal libraries](l6-6-personal-libraries.md).                                                                                                |
| L6.7       | Completed                                   | [Personal tracking and ratings](l6-7-personal-tracking.md) ([#42](https://github.com/Syht/vault-app/issues/42)).                                 |
| L6.8       | Completed                                   | [Shared and personal covers](l6-8-covers.md) ([#43](https://github.com/Syht/vault-app/issues/43)).                                               |
| L6.9       | Completed                                   | [Dashboard](l6-9-dashboard.md) ([#44](https://github.com/Syht/vault-app/issues/44)). |
| L6.10      | Technically and visually approved            | [Connectivity and r2 approved](l6-10-external-discovery-validation.md). Joint manual acceptance passed ([#45](https://github.com/Syht/vault-app/issues/45)). |
| L6.11      | Technically and visually approved            | [TVmaze integration and validation](l6-11-tvmaze.md). Joint manual acceptance passed ([#46](https://github.com/Syht/vault-app/issues/46)). |
| L6.12      | Joint manual acceptance passed        | [Wikidata integration and joint acceptance plan](l6-12-wikidata.md) ([#47](https://github.com/Syht/vault-app/issues/47)). |
| L6.13      | Not started                                 | Integrated parity validation on Windows, Linux and Android.                                                                                      |
| L6.14      | Not started                                 | Port closure and integration.                                                                                                                    |
| Lot 7      | Future                                      | New local features, portable exchange, backup and restoration, user configuration, UX and first desktop beta.                                    |
| Lot 8      | Future                                      | Android adaptations and delivery.                                                                                                                |
| Later lots | Future                                      | Advanced features and potentially connected operation, subject to separate design and approval.                                                  |

L6.3a and L6.3b are separate commits; the first is deliberately not buildable and the second restores a runnable project. Only implemented routes become available during reconstruction. L6.2b specifies dependencies, acceptance and test traceability. Provider search must actually work on all three platforms; investigate the POC failure during L6.10. L6.13's Android parity gate does not imply Lot 8 delivery.

Portable exchange, backup, restoration and synchronization are excluded from Lot 6. Profiles are not authentication or a security boundary. Existing documented rules for shared catalog, personal tracking, provenance and covers remain applicable except for explicitly approved adaptations. Separate installations do not synchronize automatically. No destructive data or volume reset is automatic.

## Planned integration points

| Branch                               | Scope                                | Target integration into `main`                                                  |
| ------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------- |
| `feature/distribution-and-hardening` | Existing reconstruction through L6.7 | Merged in [PR #49](https://github.com/Syht/vault-app/pull/49).                  |
| `feature/covers-and-dashboard`       | L6.8 and L6.9                        | Merged in [PR #53](https://github.com/Syht/vault-app/pull/53).                    |
| `feature/external-discovery`         | L6.10, L6.11 and L6.12               | After acceptance of the shared discovery flow and all three provider increments |
| `feature/multiplatform-integration`  | L6.13 and L6.14                      | After integrated parity validation and port closure                             |

Each group is planned as one integration Pull Request. The next branch starts from updated `main`. The grouping may be revised with the owner if the actual work calls for it. The coordinator explicitly signals each merge point when reached, following [the Git workflow](../AGENTS.md#4-git-workflow).

L6.10–L6.12 each receive technical verification and feasible native smoke checks during implementation. After L6.12, the owner performs joint manual acceptance of Open Library, TVmaze and Wikidata on Windows, Linux/WSLg and physical Android. The joint session passed all 42 owner checks. Keep #45, #46 and #47 open pending the decision on [confirmation from a prepared preview](external-preview-confirmation.md). Integrate `feature/external-discovery` into `main` after that acceptance and the integration checks. Start L6.13 from the updated `main` and reuse still-applicable technical and acceptance evidence.

The first integration replaces the Java application on `main` with the native reconstruction. The historical tag remains the reference for the Java baseline. The candidate must include the L6.7 closure record and pass the project review and CI gates. Linux and Android manual acceptance remain separate from the desktop CI matrix. This integration is a source milestone and does not authorize release or distribution.

## Tracking

GitHub issues are operational tracking; this roadmap and referenced functional and technical documents remain sources of truth. Preserve closed Lots 1–5 milestones and history. Update statuses only when acceptance, validation and review have actually been completed. Significant roadmap and architectural changes require human approval.
