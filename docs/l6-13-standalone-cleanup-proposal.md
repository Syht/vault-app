# Standalone Vault documentation and source cleanup

**Status:** Proposal for owner approval before any cleanup. The final L6.13 manual acceptance will use the cleaned candidate.

## Inventory and disposition

| Area | Candidate disposition | Content to preserve |
| --- | --- | --- |
| `README.md`, `functional-overview.md`, `roadmap.md` | Keep and update as the entry point, current behavior reference and forward plan. Remove reconstruction narrative from their current descriptions. | Six media types, local profiles, opt-in discovery, offline operation, accepted behavior and future scope. |
| `technical-overview.md`, `l6-2a-target-architecture.md` | Consolidate the overlapping guidance into one current architecture reference. | Angular/Tauri/Rust boundaries, generated IPC, storage paths, SQLite v7 fingerprint, refusal of incompatible files, title identity, transactional writes and profile generations. |
| `l6-10-external-discovery.md`, `l6-11-tvmaze.md`, `l6-12-wikidata.md`, preview confirmation and search retention decisions | Consolidate delivered external behavior into one provider reference. Withdraw superseded studies and alternate proposals after transferring durable facts. | Supported fields and attribution for each provider, Open Library's internal factual policy, TVmaze CC BY-SA 4.0, Wikidata CC0, native transport limits, snapshot and cache semantics, provider errors and edition handling. |
| `development-environment.md`, `e2e-validation.md`, validation and acceptance notes from L6.3b through L6.13 | Keep the current native build guide. Consolidate reusable fixtures, procedures, accepted evidence and limitations in one validation reference. Remove superseded Java/HTTP instructions and intermediate recipes after verification of coverage and links. | Windows/Linux/Android runner setup, artifact and revision traceability, isolated v7 data, native offline checks and reproducible UI tooling. |
| `l6-1-prototype-validation.md`, `multiplatform-feasibility.md`, `external-metadata-providers.md`, `l6-2b-porting-plan.md` and increment-specific records | Transfer still-applicable risks, scope and invariants. Remove obsolete feasibility, comparison and transition documents once the current references cover those decisions. | Confirmed platform boundaries, approved functional scope and deferred work. Historical copies remain in Git. |
| Three files in `docs/adr/`, `docs/design/`, `docs/visual/` | Retain ADR identifiers and accepted decisions, rewriting their context for the current application. Keep current design references and unique acceptance material, with a link audit before retiring any image. | Local-first direction, desktop/mobile runtime choices, embedded persistence and current responsive conventions. |
| `AGENTS.md`, `.codex/`, repository configuration | Update guidance to reference current product and architecture docs. Remove operational instructions tied to the old worktree. Review config references individually. Obsolete Maven and Eclipse ignore patterns are candidates for removal; keep current Cargo, Node, Gradle and IDE rules. | Branch and review rules, validation rigor, current platform tooling, approved safety and access boundaries. |
| Rust and Angular, tests and scripts | Limit source changes to historical private names and comments, including normalization names in `catalog/titles.rs` and `catalog/unicode_age.rs`. Review scripts and test captions for retired paths. Keep current screenshot tooling and the isolated native connectivity probe unless a separate decision retires it. | Unicode identity and oracle values, public IPC and schema, provider algorithms, runtime behavior and coverage. The current Android JDK and Kotlin/Java interop paths remain platform requirements. |
| `frontend/native-validation/` | Assess the v5/v6-specific library, covers and Dashboard harnesses and their launchers. Adapt reusable checks to an isolated v7 candidate or retire each old harness after verifying equivalent coverage. Publish only verified current commands in the validation guide. | Native IPC, picker, storage and restart assertions, including the distinction between real native runs and simulated screenshots. |
| Detached `vault-app-legacy` worktree and local ignored material | Inspect state before proposing removal. Verify the retained tag and Git object, check tracked, untracked and ignored data, and surface user-owned material for decision. Remove the worktree only after explicit approval and without force. | `legacy-java-v0.1.0`, Git history, historical issues and PRs. Local validation artifacts must remain available until evidence has been transferred or the owner approves disposal. |

## Target documentation structure

- `README.md` for current capabilities and links.
- `docs/functional-overview.md` for user-visible workflows and guarantees.
- `docs/technical-overview.md` for the current architecture and data model.
- `docs/external-providers.md` for provider contracts, data policies and operational behavior.
- `docs/development-environment.md` for native build, test and troubleshooting commands.
- `docs/validation.md` for reproducible procedures, the accepted platform matrix and evidence references.
- `docs/roadmap.md` and `docs/adr/` for upcoming scope and durable decisions, with selected design references in `docs/design/`.

## Change boundary and verification

Keep the cleanup as a distinct change on `feature/multiplatform-integration`, after the technical baseline is recorded. Link and transfer durable facts before retiring documents. Compare the old and new behavior-critical files and fixtures. Verify the SQLite schema and fingerprint, generated contracts, dependency locks, native capabilities and title normalization test values. Run link and reference checks plus format, lint, test and native build checks where touched. Publish the exact cleaned artifacts and reuse evidence for unaffected behavior. Final L6.13 manual acceptance covers that cleaned candidate. L6.14 reconciles remaining evidence and closes the lot after that acceptance.

The read-only inventory found the detached worktree at the tagged commit `c06a64b`, with no tracked changes, untracked entries or ignored entries reported. Recheck that state just before any separately authorized removal. Leave the tag, history and existing GitHub records intact.

Local diagnostic scripts and intermediate fixtures under `.agent/` are separate from the tracked cleanup. Inventory their current consumers, retain evidence used for the final recipe, and flag historical normalization tools or retired paths for optional disposal. Keep platform terms such as JDK, Android Java interop and JavaScript prototype APIs.
