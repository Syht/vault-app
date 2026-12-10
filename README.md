# Vault App

Vault is a local-first application for a shared catalog of anime, books, comics, manga, movies and TV series, with separate personal libraries, progress and ratings. Core workflows must work offline; external discovery is optional.

## Current state

The repository currently contains the completed Lots 1–5 Java/Spring Boot, Angular, JHipster and PostgreSQL application. Its behavior and tests are preserved by the `legacy-java-v0.1.0` tag. The approved Rust/Tauri/SQLite reconstruction has **not** yet been implemented. L6.3a will retire the legacy application and prototype; L6.3b will create the new workspace after the necessary approvals.

The target retains Angular and uses Rust, Tauri 2, SQLite with rusqlite and ts-rs contracts. Local profiles share the catalog and retain separate libraries, without authentication. See the [functional overview](docs/functional-overview.md), [target architecture](docs/l6-2a-target-architecture.md), [reconstruction plan](docs/l6-2b-porting-plan.md) and [roadmap](docs/roadmap.md).

The [development environment](docs/development-environment.md) describes the currently present Java baseline, not the future workspace. Portable exchange, backups, restoration and synchronization are outside Lot 6. No experimental Java database migration is planned.
