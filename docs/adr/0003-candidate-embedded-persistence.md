# ADR 0003 — Embedded persistence

**Status: Accepted.** The owner approved SQLite with rusqlite at L6.1 closure after validating transactions, rollback and restart persistence on Windows, Ubuntu WSLg and a physical Android device.

Use rusqlite with bundled SQLite to keep the runtime self-contained and use SQL directly. Run database operations on blocking workers and enable foreign keys on each connection. Keep multi-row operations atomic with explicit write transactions. This experiment uses a small schema and an experimental single-profile exchange format. Production migrations, portable identity, replacement semantics, backups and restoration require separate decisions.

SQLx would add query tooling and an async interface. Diesel would add a typed query DSL. Neither is needed to exercise the prototype. Revisit only if the Android build or production migration and maintenance requirements disclose a concrete limitation.
