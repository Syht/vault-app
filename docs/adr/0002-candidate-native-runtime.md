# ADR 0002 — Native runtime and IPC

**Status:** Accepted.

Use Angular for the interface, Tauri 2 for the native window and platform integration, and Rust for core rules and persistence. The native package owns the IPC and platform boundary, while the core package remains usable without Tauri.

Generate TypeScript DTOs with ts-rs and keep a small typed command map. Validate both Rust serialization and TypeScript contract drift. Scope native commands to the main WebView and keep file selection and provider access behind narrow commands. WebView input never grants arbitrary paths, SQL or network URLs.

Profile operations carry a context generation so stale work cannot affect a newly selected profile. Desktop uses one running application instance per data directory. Bringing an existing instance to the foreground is a deferred enhancement. See [technical architecture](../technical-overview.md) and the [roadmap](../roadmap.md).
