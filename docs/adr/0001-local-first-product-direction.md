# ADR 0001 — Local-first product direction

**Status: Accepted for product direction.** Technology selection was subsequently accepted in ADRs 0002 and 0003.

The Java 21, Spring Boot, Angular and PostgreSQL application integrated through PR #36 is the validated behavioral reference. Its documentation and implementation remain available in Git. Migration of experimental data from that application is outside scope.

- Vault will be a personal, standalone application on Windows, Linux and Android. It will open in its own application window without an external browser. Core workflows will work offline with local data.
- Local profiles have no password or email confirmation. Users can switch profiles freely, and Vault opens the library automatically when exactly one profile exists. Profiles organize libraries and do not authenticate users or isolate them from other people using the same installation. Native operations and data integrity still require protection.
- Profiles share a catalog and retain separate libraries, ratings, statuses, progress and personal covers. Optional external discovery and metadata provenance remain supported.
- Users can export the complete collection or select profiles. The portable exchange format is versioned and independent of the database engine. Replacement imports require validation, a preview, a warning, explicit confirmation and a prior backup. UUID v4 identifiers are approved for portable business entities. Future cross-device matching and exchange mechanisms remain to be designed.
- Vault supports manual and automatic local backups. Remote synchronization is optional future work.
- The first public release will be a 0.x beta, with UI and UX refinements completed before publication.

At L6.2a closure, profile creation, last-used selection and confirmed deletion semantics were approved, including protection of the last profile and atomic removal of personal data. See the [approved target design](../l6-2a-target-architecture.md) for the complete rules. This decision does not authorize implementation.
