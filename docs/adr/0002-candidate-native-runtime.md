# ADR 0002 — Native runtime and IPC

**Status: Accepted.** The owner approved Angular, Rust, Tauri 2 and ts-rs as the target runtime and IPC approach at L6.1 closure.

The prototype packages Angular 18.2.5 in Tauri 2 and keeps native commands separate from Rust persistence and rules. It uses ts-rs for DTOs and a small typed TypeScript command map. This avoids adopting a release-candidate binding generator. The map is maintained explicitly and needs joint Rust and TypeScript validation. Commands are scoped to the main WebView. File selection stays behind domain commands. No SQL, arbitrary paths or network URLs are accepted from the WebView.

Manual acceptance confirmed the shared shell, local workflows and native pickers on Windows, Ubuntu WSLg and one physical Android device. Online search failed in those manual trials despite an earlier successful Windows HTTPS check. The provider port must demonstrate working external discovery across the three targets. See the [prototype evidence](../../prototypes/tauri-vault/README.md).
