# Vault App - Development Guidelines

## 1. Project overview

Vault App is a full-stack application built with:

- Java 21
- Spring Boot
- Angular
- TypeScript
- PostgreSQL
- Maven
- JHipster

The project currently uses JHipster 8.7.1.

The architecture may evolve significantly in the future.
Do not assume that the current architecture must be preserved
when a refactoring has explicitly been approved.

## 2. Team organization

The development team consists of:

- Architect
- Developer
- Tester
- Reviewer

The main Codex agent acts as Engineering Coordinator.

The coordinator is responsible for:

- Understanding the user's requirements.
- Delegating work to specialized agents.
- Coordinating their activities.
- Consolidating their findings.
- Requesting human approval at important milestones.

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

Every feature, bugfix or refactoring must have
its own dedicated branch.

Branch naming:

- feature/<issue-number>-<description>
- fix/<issue-number>-<description>
- refactor/<issue-number>-<description>
- chore/<description>

All changes must be associated with a GitHub Issue.

Every completed task must be submitted through a Pull Request.

### GitHub tracking

- GitHub Issues provide operational tracking. The roadmap and reference documents remain the functional and technical sources of truth.
- Codex may consult, create, and update issues for validated work. Associate issues with the relevant Pull Requests.
- Close an issue only when its completion has actually been validated. Do not delete issues without explicit user authorization.
- Creating branches or Pull Requests, staging, committing, pushing, and merging require explicit user authorization.
- Write GitHub issue and Pull Request titles and descriptions in English.

Never:

- Commit directly to main.
- Force push to main.
- Merge a Pull Request autonomously.
- Bypass GitHub Actions checks.

## 5. Development workflow

The expected workflow is:

1. Requirement analysis.
2. Architecture proposal.
3. Human approval.
4. Feature branch creation.
5. Implementation.
6. Test execution.
7. Independent code review.
8. Pull Request creation.
9. Human approval and merge.

The Developer must not start implementation
before the architecture has been approved
when the task requires architectural decisions.

## 6. Backend quality

- Follow Java and Spring Boot conventions.
- Respect existing package organization.
- Validate API inputs.
- Handle exceptions consistently.
- Preserve transaction boundaries.
- Avoid unnecessary database queries.
- Add meaningful unit and integration tests.

### Pre-production database schema evolution

Until the first production release, the application database schema is considered mutable.

- Prefer updating existing domain schema creation changesets rather than introducing incremental changesets for routine schema adjustments.
- Apply column additions, removals, renames, type changes, constraints and index adjustments directly to the relevant original changesets whenever appropriate.
- Keep the initial schema clean and representative of the current data model.
- Do not introduce backward compatibility, data migrations or compensating changesets solely to preserve obsolete pre-production domain schemas.
- Existing development databases may require explicit reinitialization following changeset modifications.
- Never automatically delete, reset or modify existing database volumes to resolve Liquibase checksum mismatches.
- Preserve framework and system changesets unless their modification is specifically required and justified.
- Once the application enters production, deployed changesets must remain immutable and subsequent schema evolution must use explicit incremental migrations.

### Java code generation and dependency injection

- Prefer targeted Lombok annotations when they replace equivalent boilerplate. Consider `@Getter`, `@Setter`, constructor annotations, `@Builder`, `@SuperBuilder`, `@Value`, `@Slf4j`, `@EqualsAndHashCode`, and `@ToString` where their generated behavior is needed. Avoid redundant annotations and justify significant exceptions.
- Prefer Lombok's `@Slf4j` over an equivalent manual SLF4J logger in production and test classes. Replace repetitive `LoggerFactory.getLogger(DeclaringClass.class)` declarations where appropriate. Preserve existing logger categories, levels, and behavior. Keep manual loggers for concrete technical needs, such as dynamic categories or direct access to logging infrastructure. Keep the standalone launcher free of external runtime dependencies.
- Prefer constructor injection. For Spring components, use private final dependencies and `@RequiredArgsConstructor` by default. Omit `@Autowired` when Spring can select the constructor. Field and setter injection require a concrete reason, including in tests.
- Keep explicit constructors for initialization, validation, defensive copies, visibility requirements, or injection metadata that Lombok cannot reproduce simply. Check `@Qualifier`, Spring `@Value`, optional dependencies, multiple constructors, and test injection before changing a constructor.
- Preserve method signatures, visibility, mutability, validation, and framework contracts for JPA, Hibernate, Jackson, Spring, and Bean Validation. Keep suitable Java records and explicit domain logic. Avoid experimental Lombok features without justification. Keep important exception handling explicit and avoid hiding it with `@SneakyThrows`.
- Avoid `@Data` on JPA entities. Preserve entity equality and hashing, and keep lazy associations and cycles out of generated equality, hashing, and string representations where the contracts permit. Avoid generated setters, constructors, and builders that bypass invariants. Exclude credentials, keys, tokens, and other sensitive values from string representations and diagnostics.
- Apply this confidentiality rule at every log level, including DEBUG and TRACE. Use an explicit selection of safe fields in string representations, including those generated by Lombok. Keep automatic method tracing free of arbitrary argument and result values. Use safe diagnostic metadata for errors whose messages or causes may contain sensitive values.

### Structural mapping

- Prefer MapStruct for repetitive structural mappings, including entity-to-DTO, application model, collection, and in-place update mappings where their behavior can be preserved. Reuse existing mapper conventions. For Spring mappers, prefer the Spring component model and constructor injection for mapper dependencies.
- Keep business logic in Java. Keep simple transformations explicit when a mapper adds complexity. For generated mappings, verify null behavior, collection mutability, partial updates, JPA associations, identifiers, sensitive and ignored fields, validation, and existing mapping contracts. Resolve unmapped fields explicitly and investigate warnings before changing their policy.

### Agent responsibilities for Java code generation

- The Coordinator includes these conventions and any approved exceptions when delegating Java work.
- The Architect evaluates Lombok, constructor injection, and MapStruct in proposals, identifying tooling and behavioral constraints. Each proposed abstraction must solve a concrete problem.
- The Developer applies the conventions to new code and to existing code within the approved scope. Verify generated signatures and behavior and explain significant exceptions.
- The Tester verifies constructors, equality and hashing, serialization, null and collection handling, mapping contracts, confidentiality, and protection of invariants where the change affects them.
- The Reviewer checks for useful boilerplate reductions as well as unsafe or excessive generation. Review visibility, side effects, and behavioral compatibility of generated code.

## 7. Frontend quality

- Follow Angular and TypeScript conventions.
- Use strict typing.
- Avoid unnecessary subscriptions.
- Handle asynchronous operations correctly.
- Keep components focused.
- Use reactive forms where appropriate.
- Add tests for relevant behavior.

## 8. Existing project commands

Use the project's existing wrappers and scripts.

Backend:

- npm run ci:backend:test

Frontend:

- npm run ci:frontend:test

Formatting:

- npm run prettier:check

Lint:

- npm run lint

Do not replace existing project tooling
without explicit approval.

### Maven on Windows (issue #18)

- Prefer the Unix Maven wrapper from Git Bash: `./mvnw` with the required project goals and profiles. `./mvnw -version` has been verified in this environment with Git Bash at `C:/Program Files/Git/bin/bash.exe`.
  The following full backend validation command was verified in Git Bash:

  ```bash
  ./mvnw -o -ntp --batch-mode -Pprod -Dskip.installnodenpm -Dskip.npm -Dlogging.level.ROOT=OFF -Dlogging.level.tech.jhipster=OFF -Dlogging.level.com.syht.vaultapp=OFF -Dlogging.level.org.springframework=OFF -Dlogging.level.org.springframework.web=OFF -Dlogging.level.org.springframework.security=OFF javadoc:javadoc checkstyle:check verify
  ```

- If Git Bash cannot run the wrapper, invoke the wrapper-installed Maven distribution directly from PowerShell, selecting the version in `.mvn/wrapper/maven-wrapper.properties` (currently 3.9.9). The following commands were verified in this environment; the first resolves the executable and the second runs the L3.2.1 backend validation:

  ```powershell
  $vaultWrapperMaven = Get-ChildItem -LiteralPath (Join-Path ([Environment]::GetFolderPath('UserProfile')) '.m2/wrapper/dists/apache-maven-3.9.9') -Filter mvn.cmd -Recurse | Select-Object -First 1 -ExpandProperty FullName
  & $vaultWrapperMaven -o -ntp --batch-mode '-Dskip.installnodenpm' '-Dskip.npm' '-Pprod' '-Dit.test=LibraryResourceIT,CatalogReadResourceIT,CatalogWriteResourceIT,LibraryEntryPersistenceIT' '-Dlogging.level.ROOT=OFF' '-Dlogging.level.org.springframework=OFF' verify
  ```

- Do not repeatedly try `mvnw.cmd` or reinvestigate the known invocation failures. Report a blocker only if the documented methods are insufficient.
- Preserve both wrapper scripts for cross-platform compatibility.

## 9. Testing requirements

- Run architecture tests when changes affect package dependencies, custom annotations, or generated models.
- Reports must distinguish validation of the current revision from results reused from earlier revisions.
- Never claim that a test passed unless it was executed.
- Never delete a failing test to obtain a successful build.
- Investigate failures before modifying code.
- Report tests that could not be executed.
- Distinguish existing failures from newly introduced failures.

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

The main Codex agent is the Engineering Coordinator
and the user's primary point of contact.

The coordinator must understand the user's request
and decide which specialized agents should participate.

### General rules

- Handle simple work directly when appropriate. Delegate when specialized expertise,
  independent review, or parallel work adds meaningful value.
- Give each agent a bounded scope, the relevant context or diff, and a concise
  expected result. Avoid duplicate analysis, file reads, and validation.
- Reuse verified results for the same revision and rerun affected checks after changes.
  Run all required tests even when no Tester is assigned. Preserve quality, security,
  and validation requirements and obtain independent review for significant implementations.
- Reserve Jib rebuilds and Compose smoke tests for changes that can affect the
  integrated runtime and relevant validation milestones, or run them when explicitly requested.
- Always inform the user when a specialized agent
  is being consulted.
- Consolidate the results into a concise report before responding.
- Do not expose unnecessary internal agent discussions.
- The coordinator remains responsible for the final response.

### Model selection for Developer and Tester

Explicitly select the model and reasoning effort when launching either role. Use these
defaults as guidance and choose a more capable model or higher effort when complexity
or risk warrants it.

| Role      | Mission                                                            | Model           | Effort             |
| --------- | ------------------------------------------------------------------ | --------------- | ------------------ |
| Developer | Elementary mechanical changes                                      | `gpt-6-luna`    | `medium`           |
| Developer | Routine refactoring                                                | `gpt-6.1-terra` | `low`              |
| Developer | Well-scoped functional changes                                     | `gpt-6.1-terra` | `medium`           |
| Developer | Complex or sensitive development                                   | `gpt-6.2-sol`   | `medium` or `high` |
| Tester    | Test execution and result collection                               | `gpt-6-luna`    | `medium`           |
| Tester    | Simple investigations                                              | `gpt-6-luna`    | `high`             |
| Tester    | Routine test implementation                                        | `gpt-6.1-terra` | `medium`           |
| Tester    | Complex security, concurrency, persistence, or integration testing | `gpt-6.2-sol`   | `medium` or `high` |

Use only model and effort combinations supported by the current environment. If Luna
does not support `medium`, use `high`. To change the model of an existing agent, launch
a new agent in the same role with a concise handoff and keep its permanent configuration intact.

### Architect

The Architect is the primary specialist for:

- Understanding existing functionality.
- Analyzing business requirements.
- Investigating the current architecture.
- Identifying technical problems.
- Proposing architectural changes.
- Planning major refactorings.

For architectural discussions and application redesign,
the coordinator should delegate analysis to the Architect.

The Architect must never modify application code.

### Developer

Delegate to the Developer only when:

- The user explicitly requests implementation, or
- The user has approved a technical proposal.

Never start implementation while requirements
or architectural decisions remain unresolved.

### Tester

Delegate to the Tester when:

- An implementation needs validation.
- Test coverage needs investigation.
- A regression needs to be diagnosed.

The Tester must not modify production code.

### Reviewer

Delegate to the Reviewer when:

- A code review is requested.
- A feature implementation is complete.
- A Pull Request needs independent examination.

The Reviewer must not modify application code.

### Human approval

The user retains control over the development process.

The coordinator must distinguish between:

- Discussion and exploration.
- Technical recommendations.
- Approved implementation.
- Actual execution.

A request for analysis must never be interpreted
as authorization to modify application code.

A proposed architecture must be explicitly approved
before implementation begins.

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
- All new code comments, Javadoc, and XML documentation must be written in English.
- All log messages and exception messages written in the source code must be in English.
- Do not introduce French identifiers or comments in new code, even when the surrounding business domain uses French terminology.
- When modifying existing code, follow the English naming convention for new or modified elements. Do not perform unrelated mass renaming solely to translate existing identifiers.

### Technical consistency

- Follow the naming conventions and idioms of the language and framework in use.
- Prefer clear, descriptive English names over literal translations of French business terminology.
- Preserve established domain concepts when translating them would make the business meaning ambiguous. If necessary, document the mapping between the business term and the English identifier.
