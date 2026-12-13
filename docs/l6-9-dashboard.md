# L6.9 — Dashboard

Status: implementation for Windows acceptance. Tracking issue [#44](https://github.com/Syht/vault-app/issues/44).

The dashboard is the home for the active profile. It opens at startup, after first profile creation or profile selection, and from the Vault logo. Welcome and profile selection remain available when needed. Add a work opens the personal-library creation form. Browse catalog opens the existing catalog search.

Continue your journey displays up to three in-progress works in normalized-title and identifier order, using the same ordering as My library. It shows exact personal progress when recorded. The card uses the same cover precedence, lazy image loader and bounded cache as My library. The collection section shows the total, four consumption states and six media types. Links apply only the selected filter. Empty, no in-progress, loading and retry states remain distinct.

The get_dashboard command checks the active profile generation. SQLite groups the profile's entries by status and media type and reads a limited library projection in the same transaction. The response includes cover references and does not include image bytes. The view requests a fresh snapshot on entry or profile change and ignores obsolete responses. SQLite v6 and the existing dependencies are unchanged.

## Acceptance

Use the Windows executable under `.agent/artifacts/Vault-L6.9-Windows.exe`. Its identifier `com.syht.vault.l69.acceptance` isolates the acceptance data. Check startup and profile switching, empty and populated collections, exact filtered links, order and progress, and return from work and cover changes.

The dashboard Playwright suite writes to `.agent/screenshots/l6-9/` with simulated IPC. It covers empty, without in-progress, and populated libraries in both themes and on desktop and mobile.

## Validation record

- 76 Angular tests and 64 Rust tests passed. One existing subprocess fixture was ignored. Formatting, lint, Clippy and generated contract checks passed.
- The 12 browser captures verify all three collection states, both themes, mobile and desktop layout, and replacement of existing filter parameters.
- The Windows release SHA-256 is `57c3524772decad7ecbba72dd981ed4612fd5b21ca8938ffacbe0ba5d75c7171`.
- The isolated packaged Windows WebView2 regression passed: command permissions, exact progress, first three of four ordered works, profile isolation, stale generations, populated startup after restart, and SQLite v6 integrity and foreign keys. Independent frontend and backend reviews passed. Manual platform acceptance is pending.
