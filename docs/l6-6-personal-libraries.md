# L6.6 — Personal libraries

L6.6 (#41) adds a separate local library for each profile. **My library** is the home screen after startup with an active profile, first profile creation, profile selection or activation of the Vault logo. Welcome and profile selection remain available when needed. Profile management is accessible from **Active profile** in the sidebar and the mobile menu. The home destination may be revisited in L6.9. A work can belong to several libraries and appears at most once in each.

**New work** in Catalog and **Add a work** in My library open the same manual form directly. Catalog saves only the shared work. My library creates or reuses the work and adds it to the active profile in one transaction. These entry points will also open the shared discovery and preview flow once providers are available.

To find an existing work, search Catalog. Each grid card and list row offers a quick add button that stays on the results page. In list view the button sits before the chevron and its slot remains reserved after addition. The result displays **In my library** and is announced to assistive technology. Details offer add and confirmed removal, with feedback next to the personal action. When a library references a work, the catalog delete action remains keyboard focusable, announces the restriction and cannot open the confirmation or issue a delete command. Removing a work from a library leaves the shared work available.

Adding returns one of three outcomes: created a work and added it, reused an existing work and added it, or found the association already present. The latter two preserve all shared metadata. Catalog and My library share one grid/list preference that persists across restarts independently of the active profile. Title search, type filtering and responsive pagination reuse the catalog presentation.

## Persistence and context

SQLite schema v3 adds a library entry with its UUID, profile and media references and a unique profile/media pair. Profile deletion cascades to its entries in the existing profile transaction. The media foreign key restricts deletion, with a global reference check inside the same writer transaction for a domain error. Manual creation resolves the existing catalog identity and commits the work, genres and association together. Personal commands compare the expected profile context before reading or writing. The UI also discards results from an outdated context.

The preproduction baseline has a new version and fingerprint. Existing v2 files are incompatible and kept intact. Use a separate data directory for v3 acceptance. Tracking and ratings are scheduled for L6.7, covers for L6.8 and the dashboard for L6.9.

## Windows IPC regression

The first acceptance build registered the library handlers but omitted the four commands from the Tauri application manifest and the capability for the local `main` webview. This caused Tauri to reject the calls before argument decoding or SQLite access. The manifest and the capability now explicitly declare the four commands.

The [Windows native regression runner](../frontend/native-validation/personal-library.ps1) drives the real WebView2 IPC bridge and checks the persisted SQLite state after restart. Build a Windows release with a unique `com.syht.vault.l66.smoke.<8 hex digits>` identifier and set `app.appDirectoriesOverride` to a fresh absolute child path under `.agent/l66-native-validation/`. Pass the same values to `-Identifier` and `-DataPath`, and the compiled binary to `-Executable`. The runner checks these values before launching the executable. Use the repository's Node.js version and PowerShell 7.4 or later.

## Windows acceptance

The owner confirmed all 56 native Windows r3 checks and approved the L6.6 business behavior on 13 December 2026. The final ergonomics round has its own acceptance checks. Final multiplatform validation follows approval of that round.

The r4 release build and isolated native smoke test passed on Windows. The smoke test verified My library at startup, the list preference after restart and in Catalog, quick add through the real IPC bridge, focus on the blocked delete explanation and SQLite integrity. The browser suite also exercised keyboard activation with Enter and verified that the list action keeps its reserved space.

1. Start Vault, create two profiles, and verify that My library opens after first creation, profile selection and restart. Check the Vault logo and the Active profile link on both menu layouts.
2. Create a work from **Catalog → New work** and check that it is absent from the library. Add it using the quick action in the grid, verify that the page stays open and check the membership marker and global delete restriction. Repeat with another work in list view.
3. Use **My library → Add a work** to open the form directly. Create a work, then submit an identical identity with different metadata. Check the outcomes and confirm the original work remains intact.
4. Switch profiles. Verify that membership changes and that the global delete restriction remains. Add the same work in the other library, remove it from the first, then delete the second profile and confirm the shared work remains.
5. Check list and grid, type filtering, literal search, pagination, confirmations and both themes.
6. Change the layout in Catalog and confirm it follows in My library and survives restart and profile selection. Add a work in list view and check that the chevron stays in place. Focus a blocked Delete button with the keyboard and activate it to read the explanation.

Run the browser capture suite with `npm --prefix frontend run screenshots -- library` after building Angular. Captures are saved under `.agent/screenshots/l6-6/final/`. The suite simulates IPC and does not validate Tauri or SQLite.
