# Browser screenshots

From `frontend`, install the locked development dependencies and Chromium:

```sh
npm ci
npx playwright install chromium
npm run build
npm run screenshots -- catalog
npm run screenshots -- profiles
npm run screenshots -- library
npm run screenshots -- tracking
npm run screenshots -- covers
npm run screenshots -- dashboard
npm run screenshots -- discovery
npm run screenshots -- internationalization
npm run screenshots -- csv-import
```

`npm run screenshots` runs the catalog and profiles suites and writes their captures to the ignored `.agent/screenshots/catalog-and-profiles/` directory. The script serves the current `dist/vault-app/browser` build locally; rebuild after changes. To use an alternate existing browser build, set `VAULT_SCREENSHOT_ASSETS` to its path (relative to `frontend` or absolute).

Use `npm run screenshots -- regression <fresh-name> [journey...]` for paired regression captures with simulated IPC. The [R1–R8 guide](../../docs/lot12-regression.md#replay) lists journey names, fixed conditions, integrity checks and the `compare.mjs` command. The run writes a new directory under `.agent/screenshots/regression/`. It never refreshes an existing reference.

The `library` suite writes to `.agent/screenshots/library/`. It exercises library navigation from Dashboard, the active profile link, both creation forms, the shared layout preference, quick add in the grid and list, and personal removal with shared deletion protection. Captures cover desktop and mobile widths in both themes.

The `tracking` suite writes to `.agent/screenshots/tracking/`. It captures the Catalog and My library in grid and list layouts, plus book, series and film tracking details, at desktop and mobile widths in both themes. The suite also captures the open and closed mobile filter panels and the tracking panel in mobile landscape. It exercises keyboard rating, status changes and filtering, and automatic progress saves through typing and the stepper.

The `covers` suite writes to `.agent/screenshots/covers/`. It generates original JPEG landscapes in portrait, square and landscape formats and captures the catalog, library, detail and both creation forms.

The `dashboard` suite writes to `.agent/screenshots/dashboard/`. It captures an empty library, a collection without in-progress works and dashboards with two or many in-progress works and original fixture artwork, at standard desktop, wide desktop and mobile widths in both themes. It checks the number of cards, resize limits, contiguous request deduplication and exact filter links.

The `discovery` suite writes to `.agent/screenshots/discovery/`. It captures independent local and online results, Open Library edition selection, import reviews across all providers, compact reuse and saved sources at 1440 × 900, 390 × 844 and 320 × 740 in both themes. It checks document width, the six hidden radios, ordinary title height, arrow selection and the visible focus outline. The TVmaze scenes exercise both available and missing aired counts, attribution after editing, and requests to open the source and license. These flows use simulated IPC.

The `internationalization` suite captures the Settings control and profile row, a creation form and an import preview. It samples English and French at desktop and mobile widths in light and dark themes. It checks keyboard language selection, persistence after reload and preservation of the active view and draft when returning from Settings. Captures are saved in `.agent/screenshots/internationalization-ergonomics/`.

The `ergonomics` suite creates labeled desktop and mobile comparison boards plus full-page forms in both themes under `.agent/screenshots/l75-ergonomics/`. It uses simulated IPC.

The fixtures deliberately simulate Tauri IPC and supply demonstration data. These browser screenshots do not validate native runtime, SQLite, or actual IPC serialization. No browser binaries or screenshots belong in version control. Vitest remains the frontend unit and component test runner.

The `csv-import` suite checks the Catalog menu and export scope, file picker and templates, row review, confirmation and result in French at 1440, 390 and 320 CSS pixels in dark Indigo and at 390 pixels in light Indigo. It validates exclusion scope across pages, metadata defaults, comparison control placement, list complement, saga and confirmation payload with simulated IPC. Dark captures at 1440 and 390 pixels are saved in `.agent/screenshots/lot11-final/`.

Run `npm run screenshots -- appearance` to qualify the twenty palette and luminosity combinations and capture representative English and French desktop and mobile layouts in `.agent/screenshots/l73/`. The suite uses simulated IPC.

Run `npm run screenshots -- random` for the L8.4 scenarios with simulated IPC. The suite checks draw navigation and list restoration, empty results and duplicate activation, and toolbar geometry at 1440, 390 and 320 CSS pixels. It writes the three French dark Indigo captures to `.agent/screenshots/l84/`.

The `comments` suite captures the empty, saved, editing and long-comment states in French dark Indigo at 1440 and 390 CSS pixels under `.agent/screenshots/l91/`. It also checks 320 px and light Indigo with simulated IPC.

The `collections` suite exercises personal collection routes, filters, editing and association with simulated IPC. It captures the French dark Indigo review at 1440 and 390 CSS pixels under `.agent/screenshots/l92/` and checks 320 px and light Indigo.
