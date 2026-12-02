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

## 9. Testing requirements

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
