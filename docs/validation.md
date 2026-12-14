# Vault validation

## Technical checks and evidence

Run the [development checks](development-environment.md#checks) for the candidate. Keep ordinary CI deterministic with controlled provider responses and real disposable SQLite files. Check schema/fingerprint, integrity, foreign keys, persistence and rejection without modifying incompatible files. Exercise IPC serialization and runtime permissions separately from contract generation. Run relevant native packaged scenarios when platform configuration or capabilities are involved.

Record each check with the revision, OS, WebView, ABI or device, relevant data configuration, artifact hash and outcome. Distinguish Rust fixture tests, browser screenshots with simulated IPC, packaged native IPC, and human device interaction. Reuse earlier evidence when the relevant source, configuration and environment still apply. A screenshot or compile result is insufficient evidence of an actual provider or native picker journey.

Useful checks include Unicode identity and literal search, privacy-safe diagnostics, profile A → B → A context, timed and bounded provider handling, offline snapshot confirmation, prepared cover lease behavior, atomic rollback, duplicate detection, exact ratings and means, cover precedence, and reopened Sources and Dashboard. For interface changes use the [capture tooling](../frontend/screenshots/README.md) in both themes and relevant viewport sizes.

The [Windows native validation harnesses](../frontend/native-validation/README.md) exercise packaged WebView2 IPC, library persistence, covers and Dashboard on isolated v7 candidates.

## Accepted coverage

| Coverage | Evidence |
| --- | --- |
| Foundation and local workflows | Windows, Linux/WSLg and physical Android acceptance covers startup, profiles, six media types, catalog and separate libraries, tracking and ratings, covers and Dashboard. The native lock and reproducible database acceptance checks use disposable data. |
| External discovery | The owner passed 42 joint checks across the three platforms. All six types were searched, previewed and imported through the three providers, with persistence, provenance and offline/reconnect checks. The local confirmation recipe passed on all three platforms. The four targeted Windows search retention checks passed. |
| Windows integrated candidate | Real Open Library preview, offline confirmation and edits, restart and fresh reconnect import succeeded via packaged WebView2. Verified two-profile tracking, reference protection, mean recalculation, persisted Sources, native lock, SQLite v7 integrity and preservation of an incompatible v6 copy. |
| Linux/WSLg integrated candidate | Native TVmaze offline confirmation with cover, reconnect import, Dashboard and sources, two-profile tracking/cover isolation and profile deletion passed. Packaged WSLg UI confirmed Wikidata and showed Sources. Verified path with spaces, native lock, reopen and v6 refusal without alteration. |
| Physical Android integrated candidate | Signed ARM64 APK installed and launched on Android 17. Real Wikidata search, preview and import, consumed-token rejection, restart persistence and SQLite v7 integrity passed. |

The integrated application code has passed the [Windows and Ubuntu Foundation workflow](https://github.com/Syht/vault-app/actions/runs/49397583380). Accepted integration evidence applies to equivalent sources and native configuration. WSLg results establish coverage for that environment. Native Linux desktop and Wayland qualification require separate evidence.

The autonomous integrated runs used source revision `ef3473a` with isolated recipe data and application identifiers. These hashes identify the binaries used for that evidence.

| Candidate | SHA-256 |
| --- | --- |
| Windows x64 | `23ad23712c73cf00f393a5e486a410f8674285cf9ee8f34d06fb6f843d8a8e01` |
| Linux x64 | `5549063943a32fa3a98c0f890788ed267c826eeb63f50d7214172fcc9a65ac70` |
| Android ARM64 | `db146f8daf81e75bb882c306ab93942ae96c6387c6f74b57d5ace2e255541a86` |

## Reproducible native procedure

1. Build an isolated candidate using the [development environment](development-environment.md). Use a new v7 database for fresh initialization. For compatibility rejection, use a disposable copy and compare the file hash before and after the rejection. Launch a second desktop process against the same directory to verify lock contention, then close and reopen.
2. On native builds, choose one real provider journey per platform and reuse the detailed provider/type matrix when the relevant implementation remains equivalent. From Dashboard import a representative work, add progress and rating, reuse it under another profile, and verify independent state and cover fallback. Use disposable profiles to check deletion and the recalculated shared mean. Reopen to check persistence.
3. Disable network access for the entire native app, including Rust, using a scoped method or test network. Prepare the preview before disconnecting, confirm while the snapshot is valid, edit local data and restart offline. Read the stored sources, tracking and cover. Establish a cold query failure distinct from cache behavior. Reconnect and complete a live search and confirmation. A browser-only block cannot verify the native transport.
4. On physical Android exercise the platform picker, touch input, Back and activity resume. Check actual device and WebView behavior and grant debug access only to the isolated validation package. Keep desktop checks manual where native automation leaves a gap.

Build the isolated connectivity probe separately when investigating HTTPS and IPC. For desktop, run `npm --prefix frontend run tauri -- build --no-bundle --features connectivity-probe --config tauri.connectivity-probe.conf.json` with the public contact set in `VAULT_OPEN_LIBRARY_CONTACT`. Use a separate generated project for the Android probe. Confirm the probe capability stays outside ordinary application builds. Report outcome, phase, status and elapsed time without recording query contents or raw payloads.

In the isolated Android source copy with its own frontend dependencies and SDK environment, generate and build the probe with the same contact variable.

```text
npm --prefix frontend run tauri -- android init --ci --skip-targets-install --config tauri.connectivity-probe.conf.json
npm --prefix frontend run tauri -- android build --debug --apk --target aarch64 --features connectivity-probe --config tauri.connectivity-probe.conf.json
```

## Final L6.13 manual checks

Use the exact reviewed candidate and record hashes. On Android verify the picker, touch and Back navigation, activity resume and one integrated offline/reconnect scenario. Desktop effort is reserved for native visual or interaction checks with missing evidence. The 42 provider checks and follow-up recipes remain evidence for unchanged behavior. Re-run each affected check after a fix. Data loss, cross-profile changes, incorrect identity or provenance and failure of core local offline behavior block acceptance. A missing device or provider result leaves the corresponding check pending.
