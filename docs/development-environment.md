# Development environment

## Native foundation

The L6.3b workspace uses Node.js 26.15.0, npm 12.2.3 and Rust 1.100.1 with rustfmt and Clippy. Angular 22.3.3 uses CLI/build 22.3.1 and TypeScript 6.0.3. Tauri and its CLI/API use 2.13.0; see the manifests and lockfiles for the complete resolved versions. Install the platform prerequisites documented by [Tauri](https://v2.tauri.app/start/prerequisites/). Windows needs MSVC and WebView2; Linux needs WebKitGTK development packages; Android additionally needs its SDK, NDK, JDK and Rust targets.

From the repository root, install locked frontend dependencies with `npm --prefix frontend ci`. Use `npm --prefix frontend run tauri:dev` for development and `npm --prefix frontend run tauri -- build --no-bundle` for a native build. The development identifier `com.syht.vault.dev` is separate from the distribution identifier `com.syht.vault`. The current application initializes an embedded SQLite database in its application data directory. Keep acceptance builds in separate data directories or use dedicated application identifiers when switching between incompatible preproduction schemas.

On Windows, ensure the intended Node executable is first in `PATH`: an IDE may prepend its own runtime. Android scaffolding is generated on demand with `npm --prefix frontend run tauri -- android init`; use `npm --prefix frontend run tauri -- android dev` or `npm --prefix frontend run tauri -- android build --debug --apk` after configuring the SDK, NDK and JDK. Device execution is a separate validation.

On a clean checkout, run `npm --prefix frontend run build` before native-feature Cargo checks: Tauri embeds the frontend distribution. Checks from the root: `cargo fmt --all -- --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings`, `cargo test --locked --workspace`, `cargo run --locked -p vault-tauri --no-default-features --bin export-contracts -- --check`, and `npm --prefix frontend run lint`, `format:check`, `test -- --watch=false` or `build`. The GitHub workflow executes these checks and native builds on Windows and Linux; device startup remains a separate manual validation.

When adding or renaming a Tauri command, verify the handler registration, application manifest and intended webview capability together. Exercise the new or changed commands through an actual packaged webview and isolated data directory. A successful build, Rust tests and browser IPC fixtures do not prove that the packaged webview can invoke a command. See the [L6.6 native IPC regression record](l6-6-personal-libraries.md#windows-ipc-regression) for the failure and the Windows regression runner.

## Historical Java environment

> **Historical reference:** The Java application and its tooling have been retired. All commands below apply only to the historical checkout and do not describe the future workspace.

## Prerequisites

- JDK 21; Git; Docker Engine with Docker Compose and access to PostgreSQL image `postgres:16.4` and Mailpit image `axllent/mailpit:latest`.
- Node.js 20.17.0 and npm 10.8.3, the versions configured in `pom.xml`. The repository npm wrapper can install them through Maven; system npm can also be used.
- Maven 3.9.9 is supplied by the Maven wrapper. Internet access is needed for the initial download of dependencies and Docker images. DBeaver is optional.

## After cloning

From the repository root, install frontend dependencies (Git Bash on Windows):

```bash
./npmw install
```

The Maven wrapper downloads its Maven distribution and backend dependencies when first invoked. Maven can also install its configured Node and npm versions. Do not commit credentials or secrets.

## Start and stop

For daily development, start all services from the repository root:

```bash
npm run dev:start
```

This waits for PostgreSQL and Mailpit, then starts the native backend and Angular with their wrappers. The backend and frontend logs have separate prefixes, and Angular hot reload remains enabled. Open `http://localhost:4200` and the Mailpit inbox at `http://127.0.0.1:8025`. Ctrl+C stops the backend and Angular processes started by this command. PostgreSQL and Mailpit remain running to avoid stopping services already in use; stop them explicitly with `npm run docker:dev:down` when appropriate. No database volume is removed.

The command requires the backend port (8080 by default), Angular port 4200, and BrowserSync ports 9000 and 3001 to be free. It exits if either native process fails. On Windows, it uses Git Bash at `C:/Program Files/Git/bin/bash.exe`. `SERVER_PORT` can select another backend port for this command and its Angular proxy.

On Windows, native development processes run in private Job Objects. If PowerShell cannot compile the small interop helper or Windows denies Job assignment, startup fails before the wrappers run. On Linux, cleanup uses private process groups; a child that deliberately leaves its group is outside that protection. Docker services remain independent of this cleanup.

An intermittent Angular startup `AggregateError` observed before BrowserSync starts remains unexplained and is tracked in [#35](https://github.com/Syht/vault-app/issues/35); it was not reproduced during the latest manual acceptance.

For debugging, the services can still be started individually:

```bash
npm run docker:dev:up
./mvnw -Pdev -Dskip.installnodenpm -Dskip.npm spring-boot:run
./npmw start
```

Run the backend and Angular in separate terminals. The individual Angular proxy also follows `SERVER_PORT` when set in its terminal. Stop native processes with Ctrl+C; stop Docker services with:

```bash
npm run docker:dev:down
```

The backend binds to `127.0.0.1:8080` by default.

The Compose project `vault-dev` uses the persistent volume `vault-dev_postgresql-data`, separate from launcher installations. Starting again reuses it. Do not use `down --volumes` if the data should be kept.

### PostgreSQL and DBeaver

| Setting  | Default     |
| -------- | ----------- |
| Host     | `127.0.0.1` |
| Port     | `15432`     |
| Database | `vault`     |
| User     | `vault`     |
| Password | `vault-dev` |

`VAULT_DEV_DB_PORT` and `VAULT_DEV_DB_PASSWORD` override the port and password for both Compose and the backend. Set the same values in each terminal or IDE process, before starting either service; no permanent Windows environment variable is required. PostgreSQL applies its initialization password only to a new volume: changing the variable does not change an existing database password. `dev:start` does not recreate existing containers. If the published port configuration changes, run `npm run docker:dev:up` with the new setting first to apply the Compose configuration, then run `npm run dev:start`; the named database volume is retained.

### Pre-production schema changes

L5.2 adds personal cover storage directly to the original domain schema changeset. A development database initialized from an older revision may therefore fail Liquibase checksum validation. Reinitialize a disposable database only after an explicit decision; never automatically remove or reset an existing volume. The historical pre-production policy is available in `AGENTS.md` at the read-only `legacy-java-v0.1.0` tag; the current SQLite target policy is in [L6.2a](l6-2a-target-architecture.md).

## JWT and account email

The `dev` profile has a fixed, public JWT key for local development and does not require `VAULT_JWT_SECRET`. It must never be used for a deployment. To override it for one terminal or IDE process, set `VAULT_JWT_SECRET` to standard padded Base64 encoding of exactly 64 bytes. Changing the key invalidates existing tokens and pending account codes. The launcher-managed `local` profile and `prod` still require their own private key; the launcher creates a separate key per installation.

Mailpit receives development emails at `127.0.0.1:1025`. Open its inbox at [http://127.0.0.1:8025](http://127.0.0.1:8025) to retrieve registration activation and password recovery codes. Mailpit captures messages locally; it does not deliver them to external recipients. Both published ports bind exclusively to loopback.

To use another SMTP service, override `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, and any authentication or TLS settings for the backend process. Never commit SMTP credentials. Activated accounts can sign in without an SMTP service.

## Optional external discovery

The Open Library, TVmaze and Wikidata providers are disabled by default. For local development, enable only the desired providers using Spring configuration; Open Library additionally requires a real contact email for its User-Agent. For example, in a local configuration supplied to the backend process (do not commit personal contact details):

```yaml
application:
  external-media:
    providers:
      open-library: true
      tvmaze: true
      wikidata: true
    open-library-contact-email: your-contact@example.org
```

The Add a work screen reports whether a provider is disabled, locally misconfigured or ready to try. Ready does not guarantee that the remote service is reachable. Local search and manual creation remain available without providers. Installer-facing configuration is a Lot 6 concern.

For a temporary PowerShell session, the three providers can also be enabled before starting the usual development command:

```powershell
$env:SPRING_APPLICATION_JSON = '{"application":{"external-media":{"providers":{"open-library":true,"tvmaze":true,"wikidata":true},"open-library-contact-email":"YOUR_REAL_CONTACT_EMAIL"}}}'
npm run dev:start
```

Replace the placeholder with a real contact address; do not commit it. The setting is inherited only by processes started from that terminal. After stopping the native processes with Ctrl+C, remove it from the session with `Remove-Item Env:SPRING_APPLICATION_JSON`. PostgreSQL and Mailpit continue running until explicitly stopped as described above.

## Tests

```bash
npm run ci:frontend:test
npm run lint
npm run prettier:check
npm run ci:backend:test
```

Backend integration tests use Docker/Testcontainers. Run targeted tests where appropriate; the commands above are the project-wide checks.

### Maven on Windows

Use Git Bash at `C:/Program Files/Git/bin/bash.exe` and the Unix wrapper `./mvnw`. The project has documented a `mvnw.cmd` invocation problem; do not retry it. If Git Bash cannot run the wrapper, select the wrapper-installed Maven 3.9.9 executable in PowerShell:

```powershell
$vaultWrapperMaven = Get-ChildItem -LiteralPath (Join-Path ([Environment]::GetFolderPath('UserProfile')) '.m2/wrapper/dists/apache-maven-3.9.9') -Filter mvn.cmd -Recurse | Select-Object -First 1 -ExpandProperty FullName
& $vaultWrapperMaven -ntp --batch-mode -Pdev '-Dskip.installnodenpm' '-Dskip.npm' spring-boot:run
```

For npm scripts that expand shell variables, configure npm to use Git Bash as its script shell on Windows. The historical backend validation command and offline options are documented in `AGENTS.md` at the read-only `legacy-java-v0.1.0` tag.
