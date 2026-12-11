# Browser screenshots

From `frontend`, install the locked development dependencies and Chromium:

```sh
npm ci
npx playwright install chromium
npm run build
npm run screenshots -- catalog
npm run screenshots -- profiles
```

`npm run screenshots` runs both suites. Screenshots are written to the ignored `.agent/screenshots/l6-5/` directory. The script serves the current `dist/vault-app/browser` build locally; rebuild after changes. To use an alternate existing browser build, set `VAULT_SCREENSHOT_ASSETS` to its path (relative to `frontend` or absolute).

The fixtures deliberately simulate Tauri IPC and supply demonstration data. These browser screenshots do not validate native runtime, SQLite, or actual IPC serialization. No browser binaries or screenshots belong in version control. Vitest remains the frontend unit and component test runner.
