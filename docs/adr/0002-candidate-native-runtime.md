# ADR 0002 — Candidate native runtime and IPC

**Status: Proposed.** L6.1 authorizes an isolated experiment. Product adoption requires approval after review.

The prototype packages Angular 18.2.5 in Tauri 2 and keeps native commands separate from Rust persistence and rules. It uses ts-rs for DTOs and a small typed TypeScript command map. This avoids adopting a release-candidate binding generator. The map is maintained explicitly and needs joint Rust and TypeScript validation. Commands are scoped to the main WebView. File selection stays behind domain commands. No SQL, arbitrary paths or network URLs are accepted from the WebView.

The shared shell is preferable if the same packaged UI, native picker and persistence flows work on all targets. An Android bridge or separate Android shell remains an alternative if the shared shell fails the mobile gate. Review the [prototype evidence](../../prototypes/tauri-vault/README.md) before adoption.
