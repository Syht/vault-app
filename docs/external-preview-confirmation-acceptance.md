# Local import confirmation — focused acceptance

**Owner result:** The focused manual acceptance passed in full on Windows, Linux/WSLg and physical Android. The 42 joint provider checks remain accepted. Issues #45, #46 and #47 remain open pending validation of the final search-results retention refinement.

The 42 checks from [joint provider acceptance](l6-12-joint-acceptance.md) remain applicable. Use the updated candidates and an isolated recipe database on Windows, Linux/WSLg and physical Android.

The candidates in `.agent/artifacts/` are named `Vault-L6.12-Local-Confirmation-Windows-x64.exe`, `Vault-L6.12-Local-Confirmation-Linux-x64` and `Vault-L6.12-Local-Confirmation-Android-arm64-debug.apk`. Keep the desktop executable in a writable folder so it can create its own `vault-l612-confirmation-data` directory. Android uses the separate package ID `com.syht.vault.l612.localconfirmation`.

1. On each platform, open a real preview, edit one offered field and disable outbound network access for the app. Confirm within 30 minutes. Reopen the work and check the edited value and attribution of retained data. Distribute Open Library, TVmaze and Wikidata across the three platforms. Include a prepared manual cover on one run and verify the cover after saving.
2. On one platform, keep a preview open beyond 30 minutes. Confirm and verify that the draft and any still-valid staged cover remain visible. Refresh explicitly once connected, review the new preview and confirm. If the cover has also expired, prepare it again. The form shows no countdown.
3. If Wikidata returns a cooldown during this session, confirm an already opened Wikidata preview and verify that the import still succeeds. The deterministic Rust fixture confirms all three prepared snapshots without provider access.

Record the platform, candidate, provider and outcome for each run. Keep issues #45, #46 and #47 open pending owner approval of this correction.
