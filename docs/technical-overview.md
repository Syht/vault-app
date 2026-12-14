# Vault Technical Overview

> **Status:** The reconstruction is complete through L6.12. [Joint discovery and import acceptance](l6-12-joint-acceptance.md) passed on Windows, Linux/WSLg and physical Android. The third integration into `main` is complete via [PR #54](https://github.com/Syht/vault-app/pull/54).

The [functional overview](functional-overview.md) defines product behavior. [L6.2a](l6-2a-target-architecture.md) is the authoritative approved target architecture and data model; [L6.2b](l6-2b-porting-plan.md) defines the reconstruction and validation plan. ADRs record the product, runtime and persistence decisions. The tag `legacy-java-v0.1.0` and the read-only `../vault-app-legacy` worktree preserve the historical source, contracts and tests.

The target uses Angular presentation, a Tauri 2 native boundary, Rust domain and services in `vault-core`, SQLite through rusqlite and TypeScript IPC contracts generated with ts-rs. L6.6 adds separate local libraries over the shared catalog at schema v3. L6.7 extends the association with tracking and exact half-point ratings in schema v4. L6.7 r4 tightens catalog numeric constraints in the v5 preproduction baseline. Existing v3 and v4 files are preserved and acceptance uses a separate v5 environment. Profiles do not authenticate users or isolate them from others using the installation. External providers are optional; local workflows remain available offline. The approved model preserves Unicode identity, atomic create-or-reuse, ratings and progress, covers and provenance. Details and remaining implementation checks belong in L6.2a, not duplicated here.

[L6.8](l6-8-covers.md) introduces schema v6, with a normalized JPEG per cover owner and scoped binary IPC for lazy cover reads. Earlier databases remain intact and use separate application data directories.

[L6.9](l6-9-dashboard.md) adds a profile-scoped dashboard snapshot via native IPC and keeps the v6 schema.

L6.10 introduced SQLite v7 for external references and field attribution. L6.11 and L6.12 added TVmaze and Wikidata while retaining the v7 schema and fingerprint. Existing incompatible files are reported and preserved.

The Rust discovery service uses native HTTPS and typed IPC for provider search and preview. Complete search responses are cached for two minutes. Confirmation uses a verified 30-minute snapshot, with reference resolution, profile checks and writes performed in the SQLite transaction. See the [confirmation decision](external-preview-confirmation.md) and [search retention record](external-search-retention.md).

Experimental Java/PostgreSQL data will not be migrated. Lot 6 reconstructs functional parity and validates Windows, Linux and Android; it does not implement portable exchange, backup, restoration or synchronization. Lot 7 covers new local features and a desktop beta; Lot 8 covers Android adaptations and delivery. Connected accounts and synchronization require a separate approved design.
