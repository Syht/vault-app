# ADR 0001 — Local-first product direction

**Status:** Accepted.

Vault runs in its own application window on Windows, Linux and Android. Core catalog and library workflows use local data and work offline. Optional network discovery supplements manual creation and preserves the provenance of imported data.

Profiles are local organizational contexts without accounts, passwords or email confirmation. Profiles can switch freely and share the catalog. Each has independent library membership, statuses, progress, ratings and personal covers. Vault persists the last active profile, protects the last profile from deletion and removes a deleted profile's personal data atomically. See [functional behavior](../functional-overview.md) and [technical architecture](../technical-overview.md).

Approved future scope includes versioned, database-independent portable exchange of a whole collection or selected profiles. Replacement imports require validation, preview, warning, explicit confirmation and a prior backup. UUID v4 identifiers support portable business entities. Cross-device matching and optional synchronization require their own design. Manual and automatic local backups and the first 0.x desktop beta belong to [future delivery](../roadmap.md).
