# Vault App - Development Guidelines

## 1. Project overview

Vault is a local-first application with local profiles, a shared six-type catalog, personal libraries, tracking, ratings, covers, Dashboard and optional online discovery. It uses Angular and TypeScript, Rust and Tauri 2, generated ts-rs contracts, and SQLite with rusqlite.

Use the [functional reference](docs/functional-overview.md), [architecture](docs/technical-overview.md), [provider reference](docs/external-providers.md), [validation guide](docs/validation.md) and [roadmap](docs/roadmap.md). Maintain one implementation of each business rule and record durable conclusions in those references.

## 2. Team organization

The main Codex agent is the operational Engineering Coordinator. Architect,
Developer, Tester, and Reviewer are available specialists, not mandatory stages.

The coordinator owns the outcome: understand requirements and approved scope,
perform or delegate work according to section 12, integrate and verify results,
and obtain the human approvals required by sections 4 and 11.

## 3. General development principles

- Understand the existing implementation before modifying it.
- Prefer simple and maintainable solutions.
- Favor functional value and proportionate solutions. Avoid overengineering and do not anticipate resilience, distribution, or scaling requirements without a concrete need.
- Avoid unnecessary abstractions.
- Respect separation of responsibilities.
- Keep changes scoped to the requested feature.
- Do not introduce dependencies without approval.
- Never hide technical debt or known defects.

## 4. Git workflow

The main branch is named `main`.

Use a dedicated branch for an independent feature, bugfix or refactoring. An explicitly approved delivery group may share one branch across closely related increments, with a defined scope and a planned integration point in the roadmap. Keep unrelated work outside that branch. Revisit the grouping with the owner if dependencies, risk or review size change.

Each delivery group goes through one integration Pull Request into `main`. The next group's branch starts from the updated `main`. The coordinator explicitly reports when the planned merge point is reached, including the accepted scope, outstanding issues, independent review and CI status for the candidate revision. Reaching that point does not authorize Git operations.

Branch naming:

- feature/<issue-number>-<description>
- fix/<issue-number>-<description>
- refactor/<issue-number>-<description>
- chore/<description>

An approved delivery group may use a descriptive `feature/<description>` name. Its integration Pull Request references the issues for all included increments.

All changes must be associated with a GitHub Issue and reach `main` through a Pull Request. Increments in an approved delivery group are submitted together through the group's integration Pull Request.

### GitHub tracking

- GitHub Issues provide operational tracking. The roadmap and reference documents remain the functional and technical sources of truth.
- Codex may consult, create, and update issues for validated work. Associate issues with the relevant Pull Requests.
- Close an issue as completed only when its completion has actually been validated. With human approval, an obsolete or superseded issue may be closed with a clear explanation without claiming implementation. Do not delete issues without explicit user authorization.
- Creating branches or Pull Requests, staging, committing, pushing, and merging require explicit user authorization.
- Write GitHub issue and Pull Request titles and descriptions in English.

Never:

- Commit directly to main.
- Force push to main.
- Merge a Pull Request autonomously.
- Bypass GitHub Actions checks.

## 5. Development workflow

Adapt the workflow to the scope, dependencies, and risk:

1. Understand the requirement, existing implementation, and approved decisions.
2. When genuine architectural decisions remain, prepare a proportionate architecture proposal and obtain human approval before implementation. Do not reopen approved decisions or require a formal architecture phase for routine work.
3. Work on the authorized branch for the increment or its approved delivery group. Create a branch only when the Git workflow calls for a new one.
4. Implement the authorized scope using the execution and delegation policy in section 12.
5. Validate according to the stages and applicable checks in section 9.
6. Obtain independent review as required by section 12.
7. Submit a Pull Request at the integration point defined by the Git workflow, subject to authorization.
8. Obtain human approval and merge according to the Git workflow.

The coordinator and any delegated Developer must not implement an unapproved
architectural change or treat a request for analysis as implementation authorization.
Never start implementation while material functional requirements or architectural
decisions remain unresolved. Routine technical decisions within an approved
scope do not require a separate architecture proposal or intermediate human approval.

## 6. Rust, SQLite and IPC quality

- Follow idiomatic Rust naming and formatting; use rustfmt and Clippy. Keep modules focused and visibility minimal. Do not introduce dead code, premature abstractions or unjustified dependencies.
- Handle errors and optional values explicitly. Avoid uncontrolled panics in production paths. Do not use application `unsafe` without a specific, explicitly justified exception.
- Validate inputs, preserve invariants and factor shared business rules into one implementation. Keep the core independent of Tauri. Keep the core architecture focused on its current Rust domain and persistence needs.
- Use parameterized SQL, explicit transactions and foreign keys. Do not perform network or image processing while holding a database transaction. Respect the approved SQLite concurrency model.
- Keep the preproduction initial schema mutable and use a numeric version and deterministic fingerprint to detect incompatible revisions. Report incompatibility explicitly; never automatically remove or reset data. After production release keep applied migrations immutable and use ordered incremental migrations.
- Expose narrow typed IPC commands and generate TypeScript contracts with ts-rs. Verify generated contract drift and actual serialization. Grant minimal native capabilities; do not expose arbitrary SQL, paths or network access to the webview.
- Protect credentials and sensitive data in diagnostics at every log level; never log arbitrary arguments, results or unsafe error details. Preserve safe, actionable error handling.

## 7. Frontend quality

- Follow Angular and TypeScript conventions.
- Use strict typing.
- Avoid unnecessary subscriptions.
- Handle asynchronous operations correctly.
- Keep components focused.
- Use reactive forms where appropriate.
- Add tests for relevant behavior.
- For significant interface changes, capture representative screenshots of the implemented UI in both themes and relevant screen sizes. Prefer the versioned Playwright capture tooling when direct native validation is unnecessary or unavailable. Keep captures in the ignored `.agent/screenshots/` directory and report their paths. Explicitly identify simulated IPC; browser simulations do not validate native runtime or SQLite.
- When the owner supplies approved visual references, compare the implemented interface against them at the relevant sizes and states. Preserve Vault's existing visual identity and avoid unrelated redesign.
- Prefer labeled comparison boards with four desktop captures or four to six mobile captures. Keep individual captures for long forms and details that need a larger view. Prepare sets for ChatGPT sharing within its 20-file limit per upload.

## 8. Project commands

### Owner manual acceptance artifacts

- On Windows, provide one standalone `.exe` that runs by double-click without installation or prior setup. Use initially empty acceptance storage isolated from personal data and persist its contents between launches.
- On Android, provide one signed, directly installable APK when mobile acceptance is relevant.
- Provide prefilled data or additional owner acceptance variants only on explicit request. Automated validation may use any fixtures, data and environments needed for its checks.
- Build complete owner acceptance artifacts at actual acceptance milestones or when necessary for native qualification, as specified in section 9; do not rebuild them after each intermediate edit.

Use the scripts and tools that actually exist in the current revision. Use the current Rust/Tauri/Angular workspace and its documented commands; do not present future commands as currently available. Do not replace tooling or introduce dependencies without approval.

## 9. Testing requirements

- Adapt validation to the scope and risk: meaningful Rust unit tests, real SQLite integration and transaction tests, IPC contract tests, Angular tests and targeted multiplatform validation when affected. Run architectural boundary checks where relevant.
- Reports must distinguish validation of the current revision from results reused from earlier revisions.
- Never claim that a test passed unless it was executed.
- Never delete a failing test to obtain a successful build.
- Investigate failures before modifying code.
- Report tests that could not be executed.
- Distinguish existing failures from newly introduced failures.

### Validation stages and evidence

- **Development:** run targeted checks for the current change, especially affected behavior, regression risks, and relevant static analysis. Run integrated builds or native smoke tests when required to investigate or establish runtime behavior, not by default after each edit.
- **Stabilized candidate:** run the complete set of applicable quality, functional, integration and platform checks for the delivery scope. Before presenting the definitive owner acceptance candidate, execute locally the applicable CI checks using the current workflow and actual commands (including lint, formatting, static analysis, tests, contract and boundary checks, and builds as relevant). Follow the platform strategy below for platform-specific jobs, and explicitly report checks that cannot be reproduced locally; CI itself remains required.
- **Corrections to a candidate:** assess the affected behavior, shared code, dependencies and risk; rerun the affected checks and necessary regressions. Reuse earlier verified evidence only when its revision and continued applicability can be established. Repeat broader qualification when the impact warrants it.
- Rebuild full acceptance artifacts only for genuine owner acceptance candidates or concrete native qualification needs. Ensure the delivered artifacts correspond to the accepted candidate revision; when a correction affects the delivered binaries, rebuild and verify the affected artifacts before delivery.
- Keep owner manual acceptance short and focused on new functionality, significant risks, and behavior affected by corrections. This does not reduce required technical qualification, ergonomic assessment, or independent review.

### Platform strategy from L7.3 onward

- Use Windows as the primary platform for local development and validation.
- Run local Linux or WSL checks when changes introduce a compatibility risk specific to Linux or when investigating an observed Linux issue. Reuse Windows results for equivalent tests, static analysis and builds when no such risk exists.
- Keep the existing Windows and Linux coverage in GitHub Actions.
- Qualify Android locally when the changed functionality affects Android behavior.
- Before the first production release of Vault, perform full qualification on native Linux, including manual acceptance.

## 10. Security and permissions

- Never expose credentials or secrets.
- Never commit environment files containing secrets.
- Never perform destructive database operations without approval.
- Never modify production infrastructure autonomously.
- Ask before changing authentication or authorization rules.

## 11. Human approval

Human approval is required before:

- Implementing an architectural change.
- Introducing or upgrading dependencies.
- Changing database structure in a potentially destructive way.
- Merging a Pull Request.
- Performing destructive operations.

The human developer retains final responsibility
for all changes.

## 12. Orchestration and delegation policy

### Execution and delegation gate

Direct execution by the Engineering Coordinator is the default.

- Perform routine CSS, documentation, ESLint, mechanical fixes, minor localized functional changes, and ordinary execution of existing tests directly. Delegate such work only if a concrete difficulty or significant risk is established that requires specialist expertise or independent examination.
- Before every delegation, establish the concrete benefit (specialist expertise, independent review, or meaningful parallel work), an independently bounded scope, and the expected outcome. Do not delegate merely because a role exists or to transfer routine command execution. If direct execution is sufficient, do not launch a specialist.
- **L7.7 pilot:** keep multi-agent operation enabled but allow at most one active specialist thread at a time, as configured. The coordinator may continue independent work while that specialist runs, without overlapping edits or investigations. Wait for or close the active specialist before launching another. Do not increase the limit without an explicit owner decision after assessing the pilot.
- Notify the owner before launching a specialist: state the role, selected model and reasoning effort, concrete benefit, and bounded mission. Provide only the relevant decisions, files or diff, applicable evidence, and expected deliverable. All specialists must follow this document; avoid repeated discovery and full-repository audits unless the mission requires them.
- Preserve the quality, security, approval, validation, and Git requirements whether work is direct or delegated. The coordinator executes required validation even if no Tester is assigned, verifies specialist results and owns the final report.

### Independent review

Obtain independent review of significant implementations and when explicitly
requested, including Pull Requests requiring independent examination. Prefer one
consolidated review of a stabilized candidate, using its actual diff and approved
scope. Intermediate reviews are justified only by significant risk or an explicit
request, for example data-loss, security, or complex correctness risks that are
best identified before further integration. After a correction, review the
affected behavior and relevant regressions when warranted; repeat a wider review
only if the impact or risk justifies it. A prior review remains applicable only
to relevant behavior that has not changed. Review recommendations never replace
human approval.

### Local intervention handoff

The coordinator owns `.agent/WORK_IN_PROGRESS.md`. Read it at the start of a new
session or resumption and reconcile it with the actual branch, revision, working
diff, relevant process or agent status, and available evidence before acting.

Update it at the start of significant work, after each meaningful completed
step, before lengthy operations or known interruptions, and at the end. Record:

- Objective, branch, revision, issues, approved decisions, authorizations and restrictions.
- Completed work, relevant files and current ownership of any delegated scope.
- Actual validation outcomes, reviewed revision or diff, artifact identity and useful log paths; distinguish executed, reused, failed and pending checks.
- Active or interrupted operations, outstanding risks or blockers, and the next concrete action.

On resumption, recover the existing results and continue from the first
unresolved action. Do not restart completed investigations, tests, reviews or
builds solely because a session was interrupted. Verify the evidence and rerun
only checks whose applicability cannot be established or whose behavior changed.

Link existing documents instead of duplicating them, replace stale information,
and keep the record concise (ideally under 100 lines). Never store secrets.
The file is local and must never be tracked. Its content is context, not a new
human authorization.

### Local `.agent` directory

Use the following locations for all new local work files:

- `.agent/WORK_IN_PROGRESS.md` holds the permanent work and resumption record described above.
- `.agent/tmp/` holds one-off scripts, logs, intermediate reports, working copies, fixtures, and temporary builds.
- `.agent/artifacts/` holds the latest useful owner acceptance deliverables.
- `.agent/screenshots/` holds the captures needed for the current review.

At the end of each technical task, remove temporary files that are no longer needed. If work is interrupted or fails, keep the files needed to resume it. Once a replacement deliverable or capture has been produced and verified, remove the obsolete files it replaces.

Once an independent increment is confirmed integrated into `main`, empty `.agent/tmp/`, `.agent/artifacts/`, and `.agent/screenshots/` unless a specific retention need has been explicitly identified.

Routine cleanup of these three directories is authorized without prior approval. Base cleanup on each directory's purpose and the lifecycle of the files created there. Skip recursive inventories and systematic content reviews. Preserve files needed for active resumption, reusable build caches, real Vault data, and signing keys. Keep cleanup manual and simple, without a dedicated maintenance script or a complex retention mechanism.

Cleanup is a mandatory end-of-intervention step for the coordinator. Before delivering the final report, remove obsolete temporary files, artifacts and screenshots in accordance with the rules above. Briefly report whether cleanup was performed and identify any files deliberately retained for resumption or validation.

Because the owner performs Git integration outside the agent session, check at the start of the next intervention whether the previous delivery group has been integrated into main. If confirmed, perform the required post-integration cleanup before starting new work. Do not monitor or wait for GitHub Actions for this purpose.

### Reporting and integration

- Keep internal handoffs and specialist reports concise and actionable. Report findings, actual validation, blockers, and relevant changes, with file references when useful. Do not duplicate already available reports or transcribe routine command output.
- Summarize command output using exit status, relevant counts, and actionable warnings or failures. Keep detailed logs in `.agent/tmp/` when useful for diagnosis, traceability, or resumption; inspect them selectively. Never suppress or conceal meaningful failures.
- Consolidate the results into one concise user-facing report. The coordinator remains responsible for its accuracy and for identifying limitations and remaining risks.

### Model selection for specialized agents

Explicitly select the model and reasoning effort at every launch of an Architect,
Developer, Tester, or Reviewer. The role configuration provides a fallback default,
not a reason to use the same model for every mission. Apply the execution and
delegation gate first; the table below does not authorize delegation. Choose
the least costly supported combination appropriate to the complexity, risk,
and independence required; escalate when evidence or complexity warrants it.

| Role      | Mission                                                            | Model           | Effort             |
| --------- | ------------------------------------------------------------------ | --------------- | ------------------ |
| Architect | Bounded technical analysis or comparison of established approaches | `gpt-6.1-terra` | `medium`           |
| Architect | Significant architectural or cross-component design decisions      | `gpt-6.2-sol`   | `medium`           |
| Developer | Elementary mechanical changes                                      | `gpt-6-luna`    | `medium`           |
| Developer | Routine refactoring                                                | `gpt-6.1-terra` | `low`              |
| Developer | Well-scoped functional changes                                     | `gpt-6.1-terra` | `medium`           |
| Developer | Complex or sensitive development                                   | `gpt-6.2-sol`   | `medium`           |
| Tester    | Test execution and result collection                               | `gpt-6-luna`    | `medium`           |
| Tester    | Simple investigations                                              | `gpt-6-luna`    | `high`             |
| Tester    | Routine test implementation                                        | `gpt-6.1-terra` | `medium`           |
| Tester    | Complex security, concurrency, persistence, or integration testing | `gpt-6.2-sol`   | `medium`           |
| Reviewer  | Targeted follow-up or ordinary independent code review             | `gpt-6.1-terra` | `medium`           |
| Reviewer  | Sensitive changes or complex independent review                    | `gpt-6.2-sol`   | `medium`           |

Use Sol with `high` reasoning only for exceptionally challenging missions.
Use only model and effort combinations supported by the current environment.
If Luna does not support `medium`, use `high`. If another requested combination
is unavailable, select a suitable supported alternative within this policy and
report it. Do not silently escalate beyond Luna, Terra, or Sol; ask the owner before
using Astra or another model outside this policy. To change the model of an existing
agent, close the previous thread before launching its replacement when required
by the concurrency limit. Launch a new agent in the same role with a concise
handoff and keep its permanent configuration intact.

### Architect

The Architect analyzes meaningful architectural decisions, major refactoring,
cross-component design questions and complex technical risks. This role is
strictly read-only and recommends rather than authorizes implementation.

### Developer

The Developer implements only authorized, independently bounded work with
resolved material requirements and architectural decisions. Coordinate file
ownership before edits and report deviations from the approved plan. The
coordinator remains free to implement authorized work directly.

### Tester

The Tester provides specialized test design, substantial coverage analysis,
nontrivial regression diagnosis or complex qualification. The role may modify
tests only when explicitly assigned to do so and must never modify production
code or delete tests.

### Reviewer

The Reviewer performs independent review within the policy above. This role is
strictly read-only, assesses the actual diff against the assigned reference
revision or prior independently reviewed diff, and never approves a Pull Request
automatically.

### Respect for approvals and decisions

Distinguish discussion, recommendations, approved implementation, and actual
execution. Analysis is not authorization to modify application code. Apply the
approval boundaries in sections 4 and 11. Do not reopen approved architecture or
functional decisions or seek their approval again unless significant new
evidence changes their applicability. Explain that evidence and its concrete
impact if a new decision is necessary.

In particular, respect the owner's finalized external-provider and offline
retention decisions recorded in the provider reference. Do not repeat rights
investigations solely because a provider is used in a later increment; handle
actual technical limits, attributions, security and material new facts within
the approved scope.

### Proposed commit messages

Whenever an agent modifies project files, it must inspect the actual Git diff
and include a proposed commit message in its final report. The message must
describe only verified changes made by that intervention, not unrelated or
pre-existing work.

Use the Conventional Commits format:

`<type>(<scope>): <short description>`

Use an appropriate type: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`,
`build`, or `ci`. Write the message in English, keep it concise and descriptive,
and use the imperative mood where appropriate. Include a useful scope and an
issue reference when applicable. For unrelated changes, propose separate
messages and identify the associated files or changes.

The coordinator must present the proposed message or messages to the user
within a French explanation, while keeping the message itself in English.

Preparing a message does not authorize committing. Agents must not commit,
push, merge, alter Git history, or stage files unless the user explicitly
authorizes that action. Preserve existing user changes and never include them
in a proposal without verifying the diff.

## Language and naming conventions

### Communication

- The primary coordinator must communicate with the user in French.
- All user-facing explanations, questions, proposals, architecture discussions, and summaries must be written in French.
- Specialized agents may use English internally, but their findings must be consolidated and presented to the user in French.
- If the user explicitly requests another language, follow that request.

### Source code

- All new source code must be written in English.
- Use English for all identifiers, including classes, interfaces, methods, variables, constants, enums, properties, and test names.
- All new code comments and code documentation must be written in English.
- All log messages and exception messages written in the source code must be in English.
- Do not introduce French identifiers or comments in new code, even when the surrounding business domain uses French terminology.
- When modifying existing code, follow the English naming convention for new or modified elements. Do not perform unrelated mass renaming solely to translate existing identifiers.

### Repository text format

- Use UTF-8 and LF line endings for repository text files. Git attributes, EditorConfig and Prettier enforce this convention; preserve binary files unchanged.

### Technical consistency

- Follow the naming conventions and idioms of the language and framework in use.
- Prefer clear, descriptive English names over literal translations of French business terminology.
- Preserve established domain concepts when translating them would make the business meaning ambiguous. If necessary, document the mapping between the business term and the English identifier.
