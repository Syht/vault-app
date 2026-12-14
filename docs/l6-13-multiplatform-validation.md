# L6.13 — Integrated multiplatform validation

**Status:** Proposed for owner approval. Execution starts after approval on `feature/multiplatform-integration` from updated `main`. L6.14 is a separate milestone. See the [roadmap](roadmap.md) and [approved porting plan](l6-2b-porting-plan.md#l613--integrated-multiplatform-parity-validation).

## Integrated baseline and evidence

[PR #54](https://github.com/Syht/vault-app/pull/54) integrated L6.10–L6.12 into `main` at `e7d6f0c`. Its source tree matches the accepted PR head `3d33552`. The [post-merge Foundation workflow](https://github.com/Syht/vault-app/actions/runs/49397583380) is the relevant Windows and Ubuntu CI gate. Use the actual packaged candidate, its revision, configuration and artifact hashes for further native evidence.

| Existing evidence | Reuse in L6.13 |
| --- | --- |
| [Foundation](l6-3b-validation.md), [persistence and profiles](l6-4-persistence-profiles.md), [catalog](l6-5-catalog.md), [libraries](l6-6-personal-libraries.md) | Reuse validated rules and fixtures for startup, incompatible database preservation, all six models, Unicode identity, pagination and library associations. Exercise startup and persistence once with the integrated v7 application. |
| [Tracking and ratings](l6-7-personal-tracking.md), [covers](l6-8-covers.md), [Dashboard](l6-9-dashboard.md) | Reuse accepted form, rating, gesture, theme and visual evidence. Exercise their combined behavior on an imported work across two profiles. Recheck native picker and touch where platform-specific wiring matters. |
| [Provider acceptance](l6-12-joint-acceptance.md), [local confirmation](external-preview-confirmation-acceptance.md), [search retention](external-search-retention.md) | Carry forward the three-platform provider/type matrix, 42 checks and both follow-up recipes. Use one fresh real provider journey per platform following a native offline/reconnect cycle. Rotate providers across the three platforms. |

Record each reused result with its originating revision/artifact, platform and behavior, and the reason it still applies. Source-tree equivalence carries forward applicable application behavior. A changed package, runtime or affected path calls for a targeted rerun. Automated browser simulations support component behavior. Real provider checks and device-specific behavior require native evidence.

## Cross-feature risks and parity gaps

| Risk to exercise | Integrated assertion |
| --- | --- |
| Import or reuse can interact with profile switches and delayed work | One shared work and independent memberships. A→B→A rejects stale confirmation, picker and tracking updates. A canceled or failed operation leaves the database and unrelated drafts intact. |
| Profile deletion can affect work reuse, attribution, covers and aggregate ratings | Delete one of two disposable profiles after exercising both libraries. Its personal cover, tracking and rating disappear. For example, two ratings of 3.5 and 4.0 yield 3.75, then 3.5 after the second profile is deleted. The other profile retains membership, progress and cover. Shared metadata, shared cover and source attribution remain available. Dashboard counts and mean recompute. |
| Native network loss can interact with snapshots, results and persistence | Disable connectivity for the full native process, including Rust, using a platform-appropriate scoped or test-network method. Confirm an already prepared preview while it is valid. Edit local data and restart offline. Sources, covers, profile and tracking remain readable. A cold external query fails with appropriate feedback. Restore network, make a distinct real search and confirm an addition. |
| Storage and runtime configuration can diverge across targets | Check isolated v7 paths, fresh initialization, restart, desktop single-instance behavior, file pickers and Android content URI/physical touch. Open a disposable copy of an incompatible v6 database and verify explicit rejection and preservation. |

The approved parity target preserves local product behavior and provenance, including the Legacy end-to-end invariants for private tracking, shared averages, Dashboard, protected catalog deletion and restart. Local profiles replace Legacy online accounts and authentication. SQLite and typed IPC replace PostgreSQL and REST. Existing preproduction v6 data is preserved, with a v7 acceptance environment and no migration. No confirmed new parity gap is established by this study.

Data loss, cross-profile changes, incorrect identity or provenance, a blocked offline local workflow, or inability to complete a required native journey is blocking. Record other observed defects with severity, affected platform and owner decision. An unavailable provider or device leaves pending evidence. Automatic foreground activation of a running desktop instance remains deferred to Lot 7. Verified-rights provider artwork, portable exchange, backup/restore, synchronization, release packaging and wider Android adaptations belong to their approved later scope. Preserve the documented provider-specific factual import and license policies.

## Technical execution proposal

1. Establish the candidate revision and platform matrix. Check the post-merge CI, resolved dependency locks, schema fingerprint, generated contracts and the reusable evidence above. Reuse an equivalent green Windows/Ubuntu pipeline. Run affected Rust, real SQLite, IPC, Angular, Clippy and contract checks when source or environment changes invalidate the baseline.
2. Package an isolated executable for Windows and Linux/WSLg and an ARM64 Android candidate. Use disposable profiles and databases. Record OS, WebView, ABI, artifact hash and any seeded data. Prefer reusing existing native smoke tooling. Verify startup, storage path and desktop instance lock autonomously where feasible.
3. Run a combined journey on real SQLite and IPC. Import or reuse a work, attach it to two profiles, edit a retained field, set different progress and ratings, and verify personal/shared cover fallback plus Dashboard. Check restart, deletion and mean recalculation. Use deterministic controlled tests for timing, rollback, quota and expiry cases that cannot be reliably staged by the owner. Verify integrity and foreign keys read-only at the end.
4. On Windows, Linux/WSLg and physical Android, verify actual offline/reconnect behavior and one live search, preview and confirmed addition per platform. Record evidence by stage and keep the already accepted provider/type matrix for the remaining combinations. Automate desktop journeys when the native harness can observe the real UI or IPC. Report device or provider failures with the exact missing proof. Rerun only impacted checks after a fix and obtain independent review of the evidence.

## Proposed owner recipe

The coordinator prepares the three candidates and runs technical and autonomous native checks first. The owner performs the following remaining physical or visual controls, plus any desktop step whose native evidence could not be collected.

1. **Physical Android.** Open the prepared two-profile scenario. Use the system picker and touch controls to attach a personal cover and change progress. Switch profiles and check the shared cover fallback and independent progress. Check Back navigation around the picker and a preview. Background and reopen the app, then verify the active profile and saved state.
2. **Physical Android offline/reconnect.** Prepare one real preview, disconnect the device from the network and confirm. Change a local field or tracking value, restart offline, check Sources and Dashboard, and confirm that a new external query fails. Reconnect and complete one real search, preview and addition. Choose a provider complementary to the desktop runs.
3. **Desktop only where evidence is missing.** One short platform check for any unresolved picker, single-instance, offline restart or real provider journey. Reuse accepted visual evidence, with a targeted check only for an observed native rendering or interaction discrepancy.

## Decisions for approval

- Use Linux/WSLg as the Linux validation environment, consistent with the earlier acceptance. Native Linux and Wayland qualification require distinct evidence if added to scope.
- Accept the existing per-provider/type acceptance matrix and rotate one fresh provider journey per platform, instead of repeating all combinations. Require a second run only for a demonstrated gap or affected change.
- Allocate owner time to physical Android and desktop controls with missing native evidence. Use the existing two-profile and v7 fixtures where their data is suitable, in isolated recipe environments.
- Confirm severity decisions on any observed gap. Defer dependency upgrades to their own approved work. A necessary production fix discovered during validation receives scoped implementation and regression checks.
