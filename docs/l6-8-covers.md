# L6.8 — Shared and personal covers

Status: completed. Final functional and graphical acceptance approved on Windows, Linux/WSLg and Android. Tracking issue [#43](https://github.com/Syht/vault-app/issues/43).

## Behavior

Catalog creation and editing use a shared cover. Library creation defaults to a personal cover and allows choosing a shared cover. The General information section contains the cover preview in both forms. Library creation uses a Personal / Shared segmented control with Personal selected by default. Every local profile can edit the shared catalog and its covers, and manually selected images require no rights confirmation. Provider artwork remains subject to license, provenance and reuse rules. The active profile manages its personal cover beside the work detail’s primary image. Edit work previews the shared cover.

Display resolves the active profile's personal cover, then the shared cover, then the type illustration. Reusing an existing work preserves its shared cover and metadata. A personal cover chosen during library creation applies only when creating a new library entry. The form reports when reuse leaves the chosen cover unapplied.

Image previews preserve the source proportions inside the existing 2:3 frame. Cancelling the native picker, choosing an invalid replacement or failing to save preserves the stored cover.

## Storage and native boundary

The preproduction baseline is SQLite v6. The version and schema fingerprint are checked at startup. Existing v5 and earlier databases stay intact. Acceptance uses the separate identifier `com.syht.vault.l68.acceptance`.

Each owner has at most one normalized JPEG. The shared BLOB belongs to a media row. The personal BLOB belongs to a library entry. Both cascade when their owner is removed. Metadata, library association and cover changes commit together where applicable. Normalization runs before beginning a write transaction.

The native picker returns a file or Android content URI to Rust. Input is bounded to 10 MiB and 20 million pixels. JPEG and PNG are validated by decoding, and the normalized image fits inside 800 × 1200 pixels and 500 KiB. Normalization applies the orientation, composites transparency on white, preserves aspect ratio without upscaling, and re-encodes RGB pixels without source metadata. A quality ladder targets 250 KiB. Paths and URIs remain native. The native cache holds up to eight prepared images for up to 30 minutes. Handles are scoped to the operation, target and active profile context. Successful writes consume the handle; failed writes can retry within its lifetime.

List responses contain references and dimensions. Image bytes travel separately as binary IPC after intersection with the viewport. The frontend cache caps entries at 48 and allows four concurrent reads, also enforced natively. It invalidates by cover revision and revokes released personal and evicted object URLs. The same renderer can serve dashboard work summaries.

The image crate enables JPEG and PNG only. JPEG input uses strict decoding through the already resolved zune-jpeg 0.5.15. Image and the Tauri plugins offer MIT or Apache-2.0, and zune-jpeg also offers Zlib. Their declared minimum Rust versions fit the workspace toolchain. The resolved lockfile passed RustSec audit with the existing unmaintained chrono warning (RUSTSEC-2026-0543). The Tauri dialog plugin handles native selection and the filesystem plugin opens selected desktop files. On Android the filesystem plugin drops asset range information, so an internal Kotlin adapter uses the ContentResolver stream and copies at most 10 MiB plus one byte into a private staging file. Rust checks the size again and removes the staging file after reading. Dialog 2.9.0 requires fs 2.8.0 or later, so the owner approved the pinned 2.8.0 replacement for 2.7.1. The webview uses Vault's typed application commands and receives no arbitrary native file access.

## Initial build validation

- The initial acceptance build passed 60 Rust tests, with one subprocess fixture ignored. Tests cover real SQLite transactions, stale profile generations, reuse, cascade cleanup, unchanged v5 files, strict JPEG decoding and bounded normalization.
- The initial native Windows WebView2 run verified command permissions, raw JPEG IPC, persistence after restart, personal-cover removal, and read-only SQLite v6 integrity and foreign-key checks. This run seeds disposable image fixtures. The interactive suite also exercises the picker, but UI Automation could not locate its dialog in the available desktop session.
- The Playwright suite produced 24 captures using simulated IPC and original geometric JPEG illustrations in portrait, square and landscape formats. The captures cover both themes, desktop and mobile, Catalog grid and list, My library, work details and both creation forms.
- The final Linux/WSL Cargo check and Android ARM64 debug APK build passed. Interactive Linux and Android picker behavior remains part of platform acceptance.

## Windows r2

The cover preview moved into General information. On wide forms it sits beside the main fields, with the description below. Narrow forms center the preview above the fields. Work details expose a Personal cover control under the primary image and keep library membership actions separate. Edit work displays the stored shared image.

The manual rights checkbox and its cover IPC fields were removed. The existing profile, target and token checks still apply. SQLite v6 and its fingerprint are unchanged. R2 opens the existing L6.8 acceptance database.

R2 passed 66 Angular tests and 15 Tauri tests (one subprocess fixture ignored). The cover browser suite produced 36 captures across themes and viewport sizes, and checked responsive placement, shared-cover editing, personal removal and fallback, and both manual creation IPC payloads. The production frontend build stayed within the existing CSS budget. Independent review approved the mobile actions and context reset.

The packaged r2 WebView2 test reached token validation through all four simplified replacement commands. It verified raw JPEG reads, restart persistence, fallback after personal cover removal and SQLite v6 integrity on seeded disposable data.

The owner approved all eight Windows r2 acceptance checks, including the interactive cover workflow.

## Windows r3

The cover's three-dot menu gives access to the personal actions without changing the height of the work header. Choosing a valid image saves it immediately. Removing a personal cover immediately restores the shared image or the generic illustration. Cancellation, invalid images and failed saves preserve the previous cover. An operation remains bound to its original library entry and profile context, and stale responses cannot update the current detail view.

On wide forms, General information keeps the fields and description together beside the cover. Narrow forms still center the cover above the fields. Catalog and library forms continue to commit their cover changes with the rest of the form.

All 74 Angular tests passed. Eight new tests cover immediate replacement and removal, repeat clicks during a write, picker cancellation, invalid files, a failed write and stale picker and write responses. The browser scenarios verified that opening the menu leaves the work header in place, and exercised keyboard dismissal, immediate removal and replacement. The 36 captures cover both themes on desktop and mobile and use simulated IPC. Independent review, frontend lint and formatting passed.

## Final multiplatform acceptance

On 2026-12-13, the owner approved the final functional behavior and visual rendering on Windows, Linux/WSLg and Android. This follows the earlier Windows r2 approval and the targeted r3 automated checks recorded above. The final application revision is `4130697c14b8ff061de7a803432e6b9fe0ac7c38`.

The first [Foundation CI run for that revision](https://github.com/Syht/vault-app/actions/runs/49165227488) passed on Windows and failed on two Ubuntu frontend tests for the cover cache. The test-only follow-up `741daa187d31018c261fe3d2afc2b80c65ae7b3e` stubs the native IPC boundary directly. The targeted cache tests passed on Windows and the ten targeted cover tests passed on Ubuntu/WSL. The accepted application code is identical on both commits. [Foundation CI for the follow-up](https://github.com/Syht/vault-app/actions/runs/49166526636) passed both Ubuntu and Windows jobs. Issue #43 was closed as completed.

## Windows acceptance reference

Launch `.agent/artifacts/Vault-L6.8-Windows-r3.exe`. It uses `%LOCALAPPDATA%/com.syht.vault.l68.acceptance/vault.sqlite3`, a dedicated v6 database.

Windows r3 SHA-256: `6a12d56f6339718e6aabfa47a1eef48558ad88791b70c880b22563715f2a687d`.

Windows r2 SHA-256: `cf1a2e4f674291eedc0423e3c9d5625e5fb2055ad31b469e1cfcb84298efecf3`.

Initial Windows build SHA-256: `cfbd621dd0a5e56adbd89a6361f7393a82f1640ecdbb8b384cbcaaf3c89d89a0`.

1. Choose a JPEG and a PNG from the native dialog in each creation form. Compare portrait, square and landscape previews, covers and placeholders.
2. Save a manually selected shared image. Switch to another profile and edit the shared cover. Cancel a selection and try an invalid replacement, then edit unrelated metadata and confirm that the original cover remains.
3. Open the personal cover menu with keyboard and touch controls. Check that opening and closing it leaves the work header in place. Choose, replace and remove a personal cover and verify immediate persistence, the shared or generic fallback, and isolation across profiles. Cancel the picker and try an invalid image to check that the previous cover stays visible.
