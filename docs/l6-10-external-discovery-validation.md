# L6.10 — External discovery acceptance

The [approved design](l6-10-external-discovery.md) and [tracking issue #45](https://github.com/Syht/vault-app/issues/45) cover book discovery and import. The [Phase 1 record](l6-10-connectivity-validation.md#owner-acceptance) contains the separate connectivity acceptance.

The owner approved the r2 interface and technical validation record. Open Library subsequently passed the [joint provider acceptance](l6-12-joint-acceptance.md) on Windows, Linux/WSLg and physical Android, including the accepted local confirmation and search retention refinements. The Windows steps below retain the original L6.10 artifact context.

## Windows acceptance

For r2, run `.agent/artifacts/Vault-L6.10-Discovery-Windows-r2-x64.exe`. The app uses the same acceptance identifier and opens the same v7 database as the first Windows build.

From the repository, launch the current acceptance executable under `.agent/artifacts/`. The app uses the dedicated identifier `com.syht.vault.l610.acceptance` and an isolated SQLite v7 database. Existing Vault data and the Phase 1 probe use separate identifiers. To build the Windows executable, use the [project toolchain](development-environment.md), set the approved public contact in `VAULT_OPEN_LIBRARY_CONTACT`, and pass a Tauri build config with that identifier to the ordinary desktop build.

1. Create a profile and open **Add a work** from Dashboard. Select **Book**, type `The Hobbit`, and select **Search Open Library**. Check that results are separate from the local catalog. Preview Tolkien's work, optionally choose the suggested edition, check the source and page count if supplied, and choose a publication status. Confirm the addition and check the library entry and its sources after restarting.
2. From **Catalog → New work**, search for a different book and confirm it for the shared catalog. Check that it is absent from My library. Add it from **My library → Add a work** using local search. Check that another profile has its own membership and that retrying leaves a single entry per profile.
3. Edit an attributed value from the Catalog and save. Check that the corresponding source field shows **Edited in Vault**, including after restarting. Change an imported value before confirming a separate addition and check that this local value has no attribution.
4. Disconnect the machine from the network and open an imported book. Check that its sources are readable. Attempt an Open Library search and check the error, then use **Create manually** and confirm that the title and type were kept. Reconnect and verify Open Library search again.
5. In each of the three entry points, check immediate access to **Create manually**, readability at narrow widths, and no external action for a type without a provider. Check cancellation before confirmation and a profile switch while preparing an addition.

The [joint acceptance record](l6-12-joint-acceptance.md) confirms real search, preview and confirmed import on all three platforms.

## Windows r2 refinements

- On a narrow viewport, check the three-column media-type grid, full-width Open Library action and centered manual action. Under a result, check the optional edition label, the edition title, and the alternate edition identifier entry.
- Preview a result that resolves to an existing work. Review the compact local target and pending references. Confirm reuse without a publication status. Use **Edit matching details** to correct title or release date, and review the new target if confirmation reports a change.
- Expand **Open Library source values** during review. On a saved work, check field attribution, retained credits and rights, identification-only references, edited fields and the canonical URL disclosure.
- The Playwright suite writes the 24 desktop and mobile captures in both themes under `.agent/screenshots/l6-10/r2/` using simulated IPC.
- The r2 Windows release build, 88 Angular tests, lint, formatting and independent review passed. The native import and SQLite evidence below was recorded before this frontend refinement. SHA-256 `36232a84d733e5ff08a73259d91b00f5a3e2f3773a72cf41ab0e5d6804d4ba55`.

## Engineering evidence

- The intermediate packaged Windows smoke run used WebView2 158.0.4370.61 and an isolated SQLite v7 database. It searched for The Hobbit, previewed work `OL27482W` with edition `OL31900393M`, and confirmed a catalog-only import. It checked cross-profile isolation, reuse, idempotent attachment, stale generation rejection and the modified attribution flag.
- The same run restarted with an unreachable HTTPS proxy for the process. It verified offline provenance and manual creation, then confirmed a real Dune import from the Dashboard through the packaged UI. SQLite integrity and foreign-key checks passed.
- Independent review identified a stale local Add callback that could override newer navigation. The fix invalidates the callback on navigation, with a regression test. Focused re-review approved the fix.
- The final Angular suite passed all 85 tests. The Playwright `discovery` suite captured 20 views under `.agent/screenshots/l6-10/discovery/`, covering results, edition selection, review, reuse and sources on desktop and mobile in both themes. Browser captures use simulated IPC.
- The final Rust workspace test run passed 75 core tests and 19 Tauri tests. One existing lock-owner subprocess fixture was ignored. The suite includes v6 file preservation, reference conflicts, renewed confirmation, profile switching and transactional rollback.
- Rust formatting, workspace Clippy, generated contract drift, Angular lint and frontend formatting checks passed. The existing ts-rs serde attribute warnings remain visible.
- The final Windows x64 acceptance executable was rebuilt with the navigation fix. SHA-256 `d0fc639b0d5f6b06020866c1afdadb77ea88015a21961dfe60ac3f40d403fe11`. The real packaged smoke results above apply to the intermediate build. The final regression test and captures include the navigation fix.
