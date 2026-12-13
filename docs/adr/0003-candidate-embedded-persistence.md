# ADR 0003 — Embedded persistence

**Status: Accepted.** The owner approved SQLite with rusqlite at L6.1 closure after validating transactions, rollback and restart persistence on Windows, Ubuntu WSLg and a physical Android device.

Use rusqlite with bundled SQLite to keep the runtime self-contained and use SQL directly. Run database operations on blocking workers and enable foreign keys on each connection. Keep multi-row operations atomic with explicit write transactions. This experiment uses a small schema and an experimental single-profile exchange format. Replacement semantics, backups and restoration require separate decisions.

SQLx would add query tooling and an async interface. Diesel would add a typed query DSL. Neither is needed to exercise the prototype. Revisit only if the Android build or production migration and maintenance requirements disclose a concrete limitation.

At L6.2a closure, the owner approved UUID v4 BLOB keys, the target logical model, and a numeric schema version with a deterministic fingerprint for incompatible preproduction baseline revisions. Incompatibility must produce an explicit error without automatic data removal or reset; the concrete fingerprint mechanism remains to be defined before the first schema. Released migrations become immutable. See the [approved target design](../l6-2a-target-architecture.md).
