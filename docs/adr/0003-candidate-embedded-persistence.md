# ADR 0003 — Embedded persistence

**Status:** Accepted.

Use rusqlite with bundled SQLite for a self-contained runtime and direct SQL. Run storage calls on blocking workers, enable foreign keys on each connection and keep dependent writes atomic in explicit transactions. Use UUID v4 BLOB keys for portable business entities.

Use a numeric schema version and deterministic fingerprint to identify each incompatible preproduction baseline. Vault reports incompatible data and preserves the file. Released migrations are immutable, with later schema changes delivered through ordered incremental migrations. Portable replacement, backup and restoration follow their own validation and design. See [technical architecture](../technical-overview.md).

Reconsider the direct SQL approach only if platform or maintenance needs establish a concrete limitation that a different persistence library would address.
