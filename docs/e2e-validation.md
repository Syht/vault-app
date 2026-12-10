> **Historical reference:** The legacy application and scripts have been retired. All commands below apply only to the historical checkout.

# Integrated browser validation

> **Historical context:** Historical Java/HTTP validation and evidence for the tagged baseline. These commands do not validate the future native reconstruction.

The `scripts/e2e/vault-local.cjs` scenario exercises the built application against PostgreSQL and Mailpit in an isolated Compose project. It uses two accounts and a real Edge browser to check account activation and recovery, catalog creation and reuse, cover upload, library tracking, rating, shared metadata and mean, dashboard, removal and deletion, then restarts the isolated application to check persistence. Mouse and emulated touch rating gestures are exercised; emulation is not a physical touch-device test.

## Prerequisites and execution

Build a uniquely tagged Jib application image for the current revision, without replacing `vaultapp:latest`. Make the selected image, `postgres:16.4` and `axllent/mailpit:latest` available locally. On Windows, the default Edge path is `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`; `VAULT_EDGE_BIN` can override it. From PowerShell at the repository root:

```powershell
$env:VAULT_E2E_IMAGE = 'vaultapp:your-unique-validation-tag'
node scripts/e2e/vault-local.cjs
```

The script creates a unique Compose project and PostgreSQL volume, uses random validation credentials, and stops its services after the run. It preserves the validation volume, existing volumes and `vaultapp:latest`. Output and browser artifacts are stored under `target/vault-local-e2e` by default; `VAULT_E2E_OUTPUT` overrides the path. Review temporary resources before any later cleanup.

The `--launcher` mode separately tests the official launcher and its supported image pair; it requires the launcher JAR and local `vaultapp:latest` and `postgres:16.4` images. `VAULT_LAUNCHER_JAR` overrides the launcher path. Do not replace an existing `vaultapp:latest` image for validation. The direct Compose browser scenario and official launcher smoke validate different boundaries.

The browser scenario blocks external hostname resolution, but does not disconnect the host or server from the Internet. Do not interpret that browser DNS restriction as a full offline test.

## Lot 5 acceptance

- **Automated validation:** On revision `e0e1a5c9b38a3e4a1475f1c87e51a1433cca210c`, 198 backend unit and architecture tests, 306 PostgreSQL integration tests, and 388 frontend tests passed. OpenAPI generation, Checkstyle, Spotless, ESLint, Prettier, the Angular production build and `git diff --check` passed. A pre-existing Windows JAR lock prevented the combined Maven lifecycle; integration tests and Jib succeeded through separate goals.
- **Agent integrated acceptance:** A uniquely tagged Jib image and a fresh isolated PostgreSQL database were used with two accounts, Mailpit and real providers. Search, preview, confirmed import and attribution were exercised in Angular for Frieren, Berserk, Dune (including an optional edition), La Foire aux immortels, Interstellar and Breaking Bad. Reuse, cover isolation, provenance, restart and tracking were checked. With the backend's outbound network actually disconnected, stored works remained accessible and local tracking editable; this did not disconnect the host.
- **User manual acceptance:** All 42 functional checks passed on `localhost:4200`, including the six media types, covers, attribution, account isolation and ratings. The user disconnected the host from the Internet, verified offline use, restart and persistence, then confirmed provider searches resumed after reconnection. The user also validated `npm run dev:start` after its process-cleanup correction.

These are distinct validations, not a claim that the committed Lot 4 browser script automatically runs the Lot 5 real-provider or host-disconnection scenarios. Remaining release checks are tracked in [#19](https://github.com/Syht/vault-app/issues/19).
