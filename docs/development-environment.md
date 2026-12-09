# Development environment

## Prerequisites

- JDK 21; Git; Docker Engine with Docker Compose and access to PostgreSQL image `postgres:16.4`.
- Node.js 20.17.0 and npm 10.8.3, the versions configured in `pom.xml`. The repository npm wrapper can install them through Maven; system npm can also be used.
- Maven 3.9.9 is supplied by the Maven wrapper. Internet access is needed for the initial download of dependencies and Docker images. DBeaver is optional.

## After cloning

From the repository root, install frontend dependencies (Git Bash on Windows):

```bash
./npmw install
```

The Maven wrapper downloads its Maven distribution and backend dependencies when first invoked. Maven can also install its configured Node and npm versions. Do not commit credentials or secrets.

## Start and stop

Start the dedicated persistent development database from the repository root:

```bash
npm run docker:db:up
```

Start the backend in another terminal, with the Maven `dev` profile explicitly selected:

```bash
./mvnw -Pdev -Dskip.installnodenpm -Dskip.npm spring-boot:run
```

Start Angular in a third terminal:

```bash
./npmw start
```

Open `http://localhost:4200`; the Angular development proxy forwards API requests to `http://localhost:8080`. The backend binds to `127.0.0.1:8080`. Stop Angular and the backend with Ctrl+C, then stop PostgreSQL while preserving its volume:

```bash
npm run docker:db:down
```

The Compose project `vault-dev` uses the persistent volume `vault-dev_postgresql-data`, separate from launcher installations. Starting again reuses it. Do not use `down --volumes` if the data should be kept.

### PostgreSQL and DBeaver

| Setting  | Default     |
| -------- | ----------- |
| Host     | `127.0.0.1` |
| Port     | `15432`     |
| Database | `vault`     |
| User     | `vault`     |
| Password | `vault-dev` |

`VAULT_DEV_DB_PORT` and `VAULT_DEV_DB_PASSWORD` override the port and password for both Compose and the backend. Set the same values in each terminal or IDE process, before starting either service; no permanent Windows environment variable is required. PostgreSQL applies its initialization password only to a new volume: changing the variable does not change an existing database password.

## JWT and account email

The `dev` profile has a fixed, public JWT key for local development and does not require `VAULT_JWT_SECRET`. It must never be used for a deployment. To override it for one terminal or IDE process, set `VAULT_JWT_SECRET` to standard padded Base64 encoding of exactly 64 bytes. Changing the key invalidates existing tokens and pending account codes. The launcher-managed `local` profile and `prod` still require their own private key; the launcher creates a separate key per installation.

The development SMTP default is `localhost:25`. Registration activation and password recovery require a working SMTP server and a mailbox accessible to the tester; activated accounts can sign in without SMTP. To use a local mail testing service, start it separately and override `SPRING_MAIL_HOST` and `SPRING_MAIL_PORT` for the backend process, for example `127.0.0.1` and `1025` if the chosen service listens there. View the activation or recovery code in that service. Configure authentication and TLS as appropriate for the selected SMTP server; never commit its credentials. The backend does not start a mail testing service automatically.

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

For npm scripts that expand shell variables, configure npm to use Git Bash as its script shell on Windows. The backend validation command and offline options are documented in [AGENTS.md](../AGENTS.md).
