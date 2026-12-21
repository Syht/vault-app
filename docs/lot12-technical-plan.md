# Lot 12 — Code quality, maintainability and performance

Indicative version `0.6.0`. Lot 12 follows the closed [Lot 11 milestone](https://github.com/Syht/vault-app/milestone/13) and precedes [Vault 1.0.0 Production readiness](https://github.com/Syht/vault-app/milestone/7). See the [roadmap](roadmap.md) and [Lot 12 milestone](https://github.com/Syht/vault-app/milestone/14).

Vault was developed by AI agents. The goal is to make the project easier for a human developer to understand, take ownership of and evolve. Assess the whole project, then agree on a proportionate set of corrections with the owner.

The [L12.1 audit](lot12-technical-audit.md) and [baseline measurements](lot12-measurements.md) are ready for owner arbitration. The proposed sequence remains provisional.

## Indicative increments

| Increment | Scope |
| --- | --- |
| [L12.1](https://github.com/Syht/vault-app/issues/91) | Read-only technical audit and reproducible baseline measurements. |
| L12.2 | Architecture, reuse, simplification and code quality. |
| L12.3 | Performance and resource optimization. |
| L12.4 | Robustness, defensive security and improvements to tests. |
| L12.5 | Maintainability documentation, follow-up audit and integrated qualification. |

Reassess L12.2–L12.5 after the audit. Open implementation issues only after the owner has decided which proposals to pursue. Define the detailed audit strategy, model selection and agent organization at kickoff.

## L12.1 audit scope and evidence

- Review readability, conventions, control flow and complexity, and how easily a maintainer can trace representative workflows from Angular through Tauri IPC to Rust and SQLite.
- Find textual and functional duplication, reimplemented mechanisms, inconsistent reuse and avoidable indirection. Review responsibility boundaries, dependency direction, obsolete implementations, dead code and unused dependencies.
- Include the work detail saga membership presentation and the split between navigation and removal in [#100](https://github.com/Syht/vault-app/issues/100). Compare Genres and Creators chips, removal controls and hover, keyboard focus and disabled states in [#101](https://github.com/Syht/vault-app/issues/101). Keep implementation subject to post-audit arbitration. The owner reference images are retained locally under `.agent/artifacts/lot12-reference/`.
- Include read-only dialog conventions in the harmonization audit. Prefer an accessible close icon in the header, dismissal by clicking outside and Escape, and remove redundant footer close buttons. Preserve explicit confirmation and unsaved-change safeguards where dismissal affects data or abandons pending edits.
- Measure startup, memory, UI responsiveness and the cost of Rust, SQLite, Tauri, IPC and Angular work. Include cover processing and rendering, import and export, and the initial frontend bundle budget overrun.
- Review error handling, concurrency, data integrity, defensive security and dependency maintenance. Assess the relevance, coverage, reliability and maintainability of tests.
- Review technical documentation, development setup and the handover path for a human maintainer.

Record each finding with its affected files or workflow, reproducible evidence, priority and rationale, expected benefit, regression risk and validation strategy. Separate observed results from hypotheses and record gaps in evidence. Deliver a prioritized set of proposals and the reference measurements for owner arbitration. L12.1 leaves application code unchanged.

## Measurements and delivery

Use representative libraries of different sizes, with documented data composition and distributions. Record the revision, build profile, toolchain, platform and hardware, dataset, scenario, and measurement procedure. Distinguish cold and warm runs where relevant and record variability across repeated runs. Repeat the same measurements for approved optimizations and keep the before and after results comparable. Choose performance targets from the baseline and the owner's priorities.

Preserve accepted functionality, usability and data contracts. Any proposed change to these requires an explicit owner decision. Group the approved work into independent, coherent PRs with a focused validation plan for each. L12.5 compares the resulting code and measurements with L12.1, updates the handover documentation and qualifies the integrated lot.

Production readiness follows Lot 12. It retains production packaging, the final SQLite baseline and full integrated qualification and regression checks on Windows, native Linux and physical Android, with owner manual acceptance.
