# Vault Technical Overview

> **Status:** The repository currently contains the completed Lots 1–5 Java/Spring Boot, Angular, JHipster and PostgreSQL application. The Rust/Tauri/SQLite target is approved but not implemented. L6.3a will retire the legacy application; L6.3b will initialize a fresh workspace after the required approvals.

The [functional overview](functional-overview.md) defines product behavior. [L6.2a](l6-2a-target-architecture.md) is the authoritative approved target architecture and data model; [L6.2b](l6-2b-porting-plan.md) defines the reconstruction and validation plan. ADRs record the product, runtime and persistence decisions. The tag `legacy-java-v0.1.0` and the read-only `../vault-app-legacy` worktree preserve the historical source, contracts and tests.

The target uses Angular presentation, a Tauri 2 native boundary, Rust domain and services in `vault-core`, SQLite through rusqlite and TypeScript IPC contracts generated with ts-rs. A shared catalog is combined with separate local-profile libraries. Profiles do not authenticate users or isolate them from others using the installation. External providers are optional; local workflows remain available offline. The approved model preserves Unicode identity, atomic create-or-reuse, ratings and progress, covers and provenance. Details and remaining implementation checks belong in L6.2a, not duplicated here.

Experimental Java/PostgreSQL data will not be migrated. Lot 6 reconstructs functional parity and validates Windows, Linux and Android; it does not implement portable exchange, backup, restoration or synchronization. Lot 7 covers new local features and a desktop beta; Lot 8 covers Android adaptations and delivery. Connected operation remains future work and requires its own approved design.
