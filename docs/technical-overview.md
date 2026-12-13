# Vault Technical Overview

> **Status:** L6.3a retired the historical application and prototype. The Angular/Rust/Tauri foundation, SQLite-backed local profiles and shared six-type catalog are complete through L6.5. [L6.6 personal libraries](l6-6-personal-libraries.md) are complete and accepted on Windows, Linux/WSLg and Android, including the final Android date-field correction. [L6.7 personal tracking and ratings](l6-7-personal-tracking.md) and [L6.8 shared and personal covers](l6-8-covers.md) are complete and accepted on Windows, Linux/WSLg and Android.

The [functional overview](functional-overview.md) defines product behavior. [L6.2a](l6-2a-target-architecture.md) is the authoritative approved target architecture and data model; [L6.2b](l6-2b-porting-plan.md) defines the reconstruction and validation plan. ADRs record the product, runtime and persistence decisions. The tag `legacy-java-v0.1.0` and the read-only `../vault-app-legacy` worktree preserve the historical source, contracts and tests.

The target uses Angular presentation, a Tauri 2 native boundary, Rust domain and services in `vault-core`, SQLite through rusqlite and TypeScript IPC contracts generated with ts-rs. L6.6 adds separate local libraries over the shared catalog at schema v3. L6.7 extends the association with tracking and exact half-point ratings in schema v4. L6.7 r4 tightens catalog numeric constraints in the v5 preproduction baseline. Existing v3 and v4 files are preserved and acceptance uses a separate v5 environment. Profiles do not authenticate users or isolate them from others using the installation. External providers are optional; local workflows remain available offline. The approved model preserves Unicode identity, atomic create-or-reuse, ratings and progress, covers and provenance. Details and remaining implementation checks belong in L6.2a, not duplicated here.

[L6.8](l6-8-covers.md) introduces schema v6, with a normalized JPEG per cover owner and scoped binary IPC for lazy cover reads. Earlier databases remain intact and use separate application data directories.

[L6.9](l6-9-dashboard.md) adds a profile-scoped dashboard snapshot via native IPC and keeps the v6 schema.

Experimental Java/PostgreSQL data will not be migrated. Lot 6 reconstructs functional parity and validates Windows, Linux and Android; it does not implement portable exchange, backup, restoration or synchronization. Lot 7 covers new local features and a desktop beta; Lot 8 covers Android adaptations and delivery. Connected operation remains future work and requires its own approved design.
