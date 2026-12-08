# Persistent development PostgreSQL

The development-only Compose configuration is separate from the Vault launcher and its installations. It creates a `vault-dev` project and a persistent `vault-dev_postgresql-data` volume. It never adopts or changes existing Vault volumes.

From the repository root, start the database and wait for its health check:

```powershell
npm run docker:db:up
```

In DBeaver, connect using PostgreSQL at `127.0.0.1:15432`, database `vault`, user `vault`, password `vault-dev`. The Vault backend uses the same settings under the `dev` profile and applies Liquibase migrations when it starts.

Set `VAULT_JWT_SECRET` in your terminal or IDE as described in the [development guide](../README.md#development). Then start the backend with the `dev` profile from your IDE or from Git Bash:

```bash
./mvnw -Dskip.installnodenpm -Dskip.npm spring-boot:run
```

In a separate terminal, start the Angular development server from the repository root:

```bash
./npmw start
```

Open the development server URL printed in the terminal; it proxies API requests to the backend. Stop Angular and the backend with Ctrl+C.

To choose another local password or port before the first database start, set the same values for Docker Compose and for the backend. In PowerShell:

```powershell
$env:VAULT_DEV_DB_PASSWORD = 'your-local-password'
$env:VAULT_DEV_DB_PORT = '15433'
npm run docker:db:up
```

Use the same password on subsequent starts. PostgreSQL reads its initialization password when it creates a database in a new volume.

Stop the backend and use `npm run docker:db:down` to stop PostgreSQL while keeping the volume. A subsequent `npm run docker:db:up` reuses it. The published port binds to `127.0.0.1` for local development.
