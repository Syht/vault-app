# Vault App

Vault is a local-first application for a shared catalog of anime, books, comics, manga, movies and TV series, with separate personal libraries, progress and ratings. Core workflows must work offline; external discovery is optional.

## Current state

L6.3a retired the Lots 1–5 Java application and feasibility prototype. The `legacy-java-v0.1.0` tag preserves the historical application and tests. The reconstruction is complete through L6.9, with functional and graphical acceptance on Windows, Linux/WSLg and Android. Angular and Rust/Tauri provide local profiles, the shared catalog, personal libraries, progress, ratings and manually selected shared and personal covers persisted in SQLite. The dashboard summarizes the active profile’s library. External discovery remains a future increment.

The target retains Angular and uses Rust, Tauri 2, SQLite with rusqlite and ts-rs contracts. Local profiles share the catalog and retain separate libraries, without authentication. See the [functional overview](docs/functional-overview.md), [target architecture](docs/l6-2a-target-architecture.md), [reconstruction plan](docs/l6-2b-porting-plan.md) and [roadmap](docs/roadmap.md).

The [development environment](docs/development-environment.md) describes the foundation prerequisites and commands; its Java instructions are historical. Portable exchange, backups, restoration and synchronization are outside Lot 6. No experimental Java database migration is planned. The preproduction native schema is v6. Existing databases with incompatible versions or fingerprints are reported and preserved.
