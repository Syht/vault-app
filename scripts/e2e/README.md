# Vault local browser validation

The runner uses Node.js 22 or later, Java 21, the existing local Docker context, and Microsoft Edge. It opens the compiled Angular application from a uniquely tagged Jib image. PostgreSQL and Mailpit run in a fresh Compose project. The run directory and browser profiles are under `target/vault-local-e2e`. Database and JWT secrets are held in memory during the run, and the PostgreSQL volume is retained when the containers stop.

The official launcher permits `vaultapp:latest` and `postgres:16.4`. The real application and email workflows therefore run under direct Compose with the unique image and Mailpit. A separate launcher check uses the official image pair and verifies readiness, controlled shutdown and the PostgreSQL cluster after a restart. Neither path changes the active Docker context, replaces the existing tag or deletes volumes.

From the repository root, build production frontend assets and run the project's verification in Git Bash. Then build and retain a unique Jib image:

```bash
npm run webapp:build:prod
./mvnw -o -ntp --batch-mode -Pprod -Dskip.installnodenpm -Dskip.npm checkstyle:check verify
export VAULT_E2E_IMAGE="vaultapp:l47-$(git rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M%S)"
./mvnw -o -ntp --batch-mode -Pprod -Dskip.installnodenpm -Dskip.npm "-Dimage=$VAULT_E2E_IMAGE" jib:dockerBuild
```

In the same shell, run the browser checks:

```bash
node scripts/e2e/vault-local.cjs
```

Set `VAULT_EDGE_BIN` if Edge is installed elsewhere. The script uses browser requests and the local Mailpit API to complete activation and recovery. It checks the browser-observed creation header, account tracking, shared catalog edits, deletion, and persistence across a Compose restart. Edge has external hostname resolution disabled during the run, while loopback services remain reachable. This covers the browser's dependence on external hosts.

To start a fresh installation for manual review, run:

```bash
node scripts/e2e/vault-local.cjs --demo
```

Open the printed Vault and Mailpit URLs, then register a test account and retrieve the code from Mailpit. Press Enter in the terminal for a controlled stop.

To check the official launcher separately, build its JAR and run:

```bash
./mvnw -o -ntp --batch-mode -f launcher/pom.xml -DskipTests package
node scripts/e2e/vault-local.cjs --launcher
```

Use `VAULT_LAUNCHER_JAR` if you keep the official launcher JAR elsewhere. The official launcher writes private installation settings in its run directory.
