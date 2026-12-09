# Integrated browser validation

The `scripts/e2e/vault-local.cjs` scenario exercises the built application against PostgreSQL and Mailpit in an isolated Compose project. It uses two accounts and a real Edge browser to check account activation and recovery, catalog creation and reuse, cover upload, library tracking, rating, shared metadata and mean, dashboard, removal and deletion, then restarts the isolated application to check persistence. Mouse and emulated touch rating gestures are exercised; emulation is not a physical touch-device test.

## Prerequisites and execution

Build a uniquely tagged Jib application image for the current revision, without replacing `vaultapp:latest`. Make the selected image, `postgres:16.4` and `axllent/mailpit:latest` available locally. On Windows, the default Edge path is `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`; `VAULT_EDGE_BIN` can override it. From PowerShell at the repository root:

```powershell
$env:VAULT_E2E_IMAGE = 'vaultapp:your-unique-validation-tag'
node scripts/e2e/vault-local.cjs
```

The script creates a unique Compose project and PostgreSQL volume, uses random validation credentials, and stops its services after the run. It preserves the validation volume, existing volumes and `vaultapp:latest`. Output and browser artifacts are stored under `target/vault-local-e2e` by default; `VAULT_E2E_OUTPUT` overrides the path. Review temporary resources before any later cleanup.

The `--launcher` mode separately tests the official launcher and its supported image pair; it requires the launcher JAR and local `vaultapp:latest` and `postgres:16.4` images. `VAULT_LAUNCHER_JAR` overrides the launcher path. Do not replace an existing `vaultapp:latest` image for validation. The direct Compose browser scenario and official launcher smoke validate different boundaries.

The browser scenario blocks external hostname resolution, but does not disconnect the host or server from the Internet. Full offline operation remains tracked in [#19](https://github.com/Syht/vault-app/issues/19). Do not interpret a browser DNS restriction as a full offline test.
