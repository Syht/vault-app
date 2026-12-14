# L6.9 — Dashboard

Status: completed. Tracking issue [#44](https://github.com/Syht/vault-app/issues/44).

The dashboard is the home for the active profile. It opens at startup, after first profile creation or profile selection, and from the Vault logo. Welcome and profile selection remain available when needed. Add a work opens the personal-library creation form. Browse catalog opens the existing catalog search.

Continue your journey displays in-progress works in normalized-title and identifier order, using the same ordering as My library. It shows exact personal progress when recorded. The card uses the same cover precedence, lazy image loader and bounded cache as My library. The collection section shows the total, four consumption states and six media types. Links apply only the selected filter. Empty, no in-progress, loading and retry states remain distinct.

The get_dashboard command checks the active profile generation and validates the requested limit from one to twelve. SQLite groups the profile's entries by status and media type and reads a limited library projection in the same transaction. The response includes cover references and does not include image bytes. The view requests a fresh snapshot on entry or profile change and ignores obsolete responses. SQLite v6 and the existing dependencies are unchanged.

## Acceptance

Use the Windows executable under `.agent/artifacts/Vault-L6.9-Windows.exe`. Its identifier `com.syht.vault.l69.acceptance` isolates the acceptance data. Check startup and profile switching, empty and populated collections, exact filtered links, order and progress, and return from work and cover changes.

The dashboard Playwright suite writes to `.agent/screenshots/l6-9/` with simulated IPC. It covers empty, without in-progress, and populated libraries in both themes and on desktop and mobile.

## Validation record

- 76 Angular tests and 64 Rust tests passed. One existing subprocess fixture was ignored. Formatting, lint, Clippy and generated contract checks passed.
- The 12 browser captures verify all three collection states, both themes, mobile and desktop layout, and replacement of existing filter parameters.
- The Windows release SHA-256 is `57c3524772decad7ecbba72dd981ed4612fd5b21ca8938ffacbe0ba5d75c7171`.
- The isolated packaged Windows WebView2 regression passed: command permissions, exact progress, first three of four ordered works, profile isolation, stale generations, populated startup after restart, and SQLite v6 integrity and foreign keys. Independent frontend and backend reviews passed.

## Windows r2

The refined dashboard uses compact journey cards, a segmented consumption bar and a single pair of quick actions. The empty library groups its actions inside the empty state. The desktop and mobile captures for this revision are in `.agent/screenshots/l6-9/r2/` and use simulated IPC.

Launch `.agent/artifacts/Vault-L6.9-Windows-r2.exe`. The identifier remains `com.syht.vault.l69.acceptance`, so this build opens the same SQLite v6 acceptance data.

R2 passed all 76 Angular tests, lint, formatting and independent review. The dashboard capture run generated 12 images and checked action placement, segment totals, desktop card alignment and exact filter links. The native WebView2 result above applies to the unchanged IPC and backend.

Windows r2 SHA-256: `999158cbdef752cbfb762a20c56e41844672cb1e188548e6b2b2b34c83ce0427`.

## Windows r3

The Dashboard uses the same page width and spacing as Catalog and My library. The desktop journey shows one row of compact cards. Its capacity follows the measured content width. Mobile retains a compact vertical list capped at three entries. Capacity changes are debounced and stale replies cannot replace the current snapshot. SQLite v6 and dependencies are unchanged.

Launch `.agent/artifacts/Vault-L6.9-Windows-r3.exe` to reuse the existing `com.syht.vault.l69.acceptance` data.

The 24 browser captures under `.agent/screenshots/l6-9/r3/` show empty, inactive, sparse and populated collections at mobile, standard desktop and wide desktop sizes in both themes. Browser IPC is simulated. The resize scenario traverses multiple desktop widths and mobile, verifying single-row capacity, the native limit ceiling and deduplication. The 77 Angular tests passed, including a delayed-response regression.

The Windows r3 release SHA-256 is `28a5941cac63c4bf97bda45f084068a0be723de6dcce752418e6919656de87a3`. Targeted Rust and IPC tests, lint, formatting, Clippy, generated contracts and independent review passed.

The final packaged Windows WebView2 regression passed on isolated data. It checked valid and invalid limits, stable order, exact counts and progress, stale profile generations, restart and SQLite integrity.

## Final acceptance

On 2026-12-14, the owner confirmed all eight r3 checks and final functional and visual acceptance on Windows, Linux/WSLg and Android. Both [Foundation jobs](https://github.com/Syht/vault-app/actions/runs/49304681178) passed on `6d81f8713ecac0e515c4d9059c0da64ed5015fc8`. [Issue #44](https://github.com/Syht/vault-app/issues/44) is closed as completed.

L6.8 and L6.9 reached the second reconstruction integration point in [PR #53](https://github.com/Syht/vault-app/pull/53), integrated into `main` at `bada1e0`.
