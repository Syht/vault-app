# L6.10 — External discovery and Open Library

Status: **Design approved on 2026-12-14. Phase 1 accepted on all three platforms. Phase 2 authorized.** Tracking issue [#45](https://github.com/Syht/vault-app/issues/45). This design applies the [target architecture](l6-2a-target-architecture.md) and [porting plan](l6-2b-porting-plan.md#l610--network-diagnostics-shared-discovery-and-open-library). L6.10 delivers book discovery through Open Library. TVmaze (series) and Wikidata (films, anime, manga and comics) join the shared flow in L6.11 and L6.12.

## Approved decisions

- Use reqwest 0.13.5 with Rustls and embedded Mozilla public roots from `webpki-root-certs`, plus `httpdate`, `serde_json` and the required Tokio features, subject to successful dependency resolution and native builds. TLS-intercepting proxies and their private roots are outside the approved scope.
- Use the public project contact `vault-app@outlook.fr` in the Open Library User-Agent. Phase 1 passes the address to the probe build as `VAULT_OPEN_LIBRARY_CONTACT`. A probe built without this setting uses the anonymous quota.
- Keep the Legacy factual import policy and optional edition. `LicenseRef-OpenLibrary-Factual-Metadata` identifies Vault's internal reuse policy. Open Library publishes its own statement on rights in contributed material. [Open Library licensing](https://openlibrary.org/developers/licensing)
- Use the isolated preproduction v7 SQLite baseline in Phase 2. Existing v6 files are preserved as incompatible and the build uses a separate acceptance identifier. The approved scope excludes a v6 migration.
- Keep the temporary connectivity diagnostics separate from the application delivered to users. Complete Phase 1 with a real request and owner acceptance on Windows, Linux/WSLg and physical Android before starting Phase 2.

## Phase 1 — Native network diagnostics

The [connectivity acceptance procedure](l6-10-connectivity-validation.md) lists the separate probe artifacts, build commands and platform checks.

The [L6.1 record](l6-1-prototype-validation.md) documents a successful automated Wikidata search in the native Windows WebView2 application and later manual failures on Windows, Linux/WSLg and Android. A deliberately unreachable HTTPS proxy produced a simulated Windows failure. The cause of the manual failures remains unknown.

The prototype source at `785128a`, under `prototypes/tauri-vault`, already used asynchronous Rust, a fixed host and bounded timeouts. Its discovery module mapped send and body-read failures and unsuccessful HTTP statuses other than 429 to `networkUnavailable`. The provider's 429 and the local eight-second request gap shared the same error code. Several UI actions shared a busy state. The evidence leaves provider, environment, IPC and UI hypotheses open.

1. For each platform, record the application revision, OS, WebView, clock and relevant network conditions. Compare a minimal public Open Library request from the host environment with the fixed request in native Rust. On Linux, run the control from WSL. An equivalent fixed Wikidata request is optional if it helps isolate a historical discrepancy.
2. Distinguish client initialization, connection, TLS where identifiable, HTTP status, bounded body read and decoding. Report a broader connection category when the underlying error does not identify a cause. On the physical Android device inspect the final APK for `android.permission.INTERNET` and use filtered process diagnostics. [Android networking](https://developer.android.com/develop/connectivity/network-ops/connecting)
3. Check packaged Tauri IPC and its capability independently, then verify the visible loading, success and error states through the diagnostic UI. Record the last successful phase and the first failing phase on each platform.

### Shared transport

- Use a reusable asynchronous HTTPS client in `vault-core`, initialized on demand. Adapters define fixed hosts and paths and encode validated parameters. Validate certificate chains and hostnames. Refuse redirects and disable automatic retries. Check proxy settings recognized by the client during diagnosis. The local WebView uses the narrow IPC boundary.
- Centralize request deadlines, per-provider budgets, bounded in-flight work, response caps enforced during streaming and HTTP classification. The initial limits are 3 s to connect, 8 s per request, 15 s per composed operation including any quota wait, and 256 KiB per body. Adjust from measured results. Honor both delay-seconds and HTTP-date forms of `Retry-After` on 429 and 503 with a local fallback for absent or invalid headers. During cooldown return a retry delay for an explicit user action. [reqwest ClientBuilder](https://docs.rs/reqwest/0.13.5/reqwest/struct.ClientBuilder.html) · [Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after)
- Report distinct outcomes for configuration, connection or timeout, rate limit, unavailability and invalid response. Preserve safe provider, operation, phase, category, status and elapsed time where available. Keep search terms, complete URLs, headers, raw responses, profile data, proxy details and unfiltered errors out of diagnostics. Local startup and operations stay independent of client initialization.
- reqwest 0.13.5 is already present transitively in the workspace lockfile. Activating Rustls and using the crate directly changes the resolved features and may add transitive crates. Review the resolved graph and builds. Use `tls_certs_only` with the embedded Mozilla roots to avoid Android's native verifier initialization and maintain the same public trust roots across the acceptance targets. Bundled roots update with builds. Use `httpdate` to parse HTTP dates and reuse Serde and Tokio. Angular uses the existing Tauri IPC stack. [reqwest features](https://docs.rs/crate/reqwest/latest/features) · [Embedded Mozilla roots](https://docs.rs/webpki-root-certs/latest/webpki_root_certs/) · [HTTP dates](https://docs.rs/httpdate/latest/httpdate/)

## Phase 2 — Shared discovery and confirmation

### Creation flow

- Dashboard and My library share `/library/new` and attach the confirmed work to the active profile. Catalog uses `/catalog/new` and confirms the shared work and its sources.
- Keep local search independent of provider access and show local and external results in distinct sections. Reuse the catalog query and the existing library membership status. From Catalog, a local result opens its detail. From My library or Dashboard it can be added directly. Keep **Create manually** immediately available with the entered title and type.
- Offer an explicit **Search Open Library** action for books. Expose external search actions only for types backed by an implemented provider. Preserve Vault's compact forms, list components and responsive layout, using the supplied design reference for the discovery screen.
- Show a candidate's title, available authors and indicative first publication year. Let the user preview the work alone or with a chosen edition. Follow Legacy behavior with an optional suggested edition and an edition identifier field when there is no suggestion. Populate the editable existing work form, show the sources for proposed fields and ask for the required publication status.
- Before confirmation show the destination and whether Vault expects to create or reuse a work. On reuse, show the local work and the changes that will be saved. Discard out-of-date replies after a query, type, edition, route or profile change. Search and preview are transient. Cancellation ends the flow without writes.

### Open Library adapter

Use `/search.json` with an encoded title query and explicit field list. Keep the Legacy limit of twelve works and use language preference to aid ranking. Normalize both documented short and prefixed identifiers. Preview the canonical `OL…W` key by reading the search endpoint by key and verifying the returned identity. For an explicitly chosen `OL…M` edition, load `/books/{id}.json` and verify its identifier and unambiguous work membership. The edition augments the same work. [Search and editions](https://openlibrary.org/dev/docs/api/search) · [Open Library API](https://openlibrary.org/developers/api)

Import the title and author from the work and valid edition name and page count from the chosen edition. Leave unavailable optional fields empty. Show the year as a selection cue without deriving a full date. Exclude provider prose, artwork, ratings, free-form genres and inferred publication status. A manually selected cover uses the existing pipeline. Attribute the eligible facts under Vault's approved reuse policy and retain the Open Library credit and canonical URL. [Open Library licensing](https://openlibrary.org/developers/licensing)

Use an application User-Agent with the project's public contact and cap the identified client at three requests per second. Treat missing production contact as an unavailable provider and explain it in the external search view. Keep the Legacy in-memory search cache defaults of up to 64 entries for two minutes. Preview and confirmation read the provider again. [Open Library API usage and quotas](https://openlibrary.org/developers/api)

The discovery service dispatches search and preview by supported type. Each provider owns endpoints, identifiers, decoding, mapping, limits and rights rules. Confirmation and provenance use shared code. TVmaze and Wikidata add their own adapters at their scheduled increments. Offline, outage, invalid response, rate limit, unavailable rights, disappeared result, reference conflict and stale context have distinct actionable outcomes. Preserve drafts on recoverable errors and keep a manual path available. The feature is user-initiated and avoids background refresh, online rating import and synchronization.

Legacy behavior was checked read-only at `legacy-java-v0.1.0` in `OpenLibraryProvider`, `ExternalMediaService`, `LibraryService.addExternal` and the `add-work` component.

### Confirmation and persistence

1. Reload the authoritative preview and compare a deterministic revision over source identifiers, normalized offered values, source URLs, reuse rules and credits. Any revision change requires fresh confirmation. Keep the user's edits visible when asking them to review new data. If the source cannot be verified or allowed, suspend external confirmation and preserve the manual path. Finish network and optional cover preparation before the writer transaction.
2. Use the existing SQLite worker and an immediate write transaction. Recheck the active profile and context generation after asynchronous work for a library destination, including A→B→A. Resolve the canonical reference, then check exact identity using the existing type, normalized title and optional date rules on the validated draft. Reject disagreement between the two matches, an incompatible type, or an edition attached to a different work. Exact identity can also reuse an unreferenced local work. Allow distinct provider references on the same work. Similar titles only inform the user.
3. Reconfirm if the local target changes from the one shown, including a planned creation becoming reuse. Return the updated resolution before writing. A repeat association to the same entry is an idempotent success. On reuse preserve existing metadata, sources and covers. New references serve for identification only. A new personal entry may receive a manually selected personal cover. On creation commit the work, genres, references, attributions, optional manual cover and optional library entry together. Roll back the complete operation on failure.
4. Attribute factual fields retained with their validated offered values. Attribute edition values to the edition reference. Fields replaced or removed in the draft are local inputs. On a later catalog edit, changing or clearing an attributed value permanently sets its `modified` flag. Compare persisted values in the same transaction. The details view shows local source and credit, imported fields and modifications, and identifies matching-only references. The details remain readable offline.

Add two `STRICT` tables. `external_reference` stores its key, an indexed catalog work FK, provider, namespace, external identifier, granularity, canonical source URL and verification time. A unique constraint on `(provider, namespace, external_id)` applies across the catalog. `field_attribution` is keyed by `(reference_id, field_code)` and records source, rights policy or license, credit and the latched modified flag. Cascade eligible work deletion to references and their attributions. Removing a library entry or profile preserves shared references. A library association continues to restrict catalog deletion.

Bump the isolated preproduction schema to v7 with an updated deterministic fingerprint. Reject incompatible files without editing or deleting them.

### IPC

Proposed typed commands are `search_external` (type and query), `preview_external` (typed reference and optional edition), `confirm_external` (reference, edition, revision, edited data, destination, local resolution and expected profile context for library), and a detail-only source read by work ID. Preview carries offered fields and provenance, revision and proposed local outcome. Confirmation distinguishes created, reused, already present and renewed confirmation. Reuse the native cover selection token where applicable. Native validation owns URLs, rights and provenance. The list and Dashboard projections stay small.

Generate DTOs with ts-rs, extend the typed Angular command map, register commands in the Tauri handler and app manifest, and grant only the needed local capability. Verify actual JSON including error details and retry delays.

## Validation

The owner approved the technical and visual results for r2. The Phase 2 manual matrix below runs in the joint provider acceptance after L6.12. See the [acceptance record](l6-10-external-discovery-validation.md).

| Level | Evidence |
| ----- | -------- |
| Phase 1 native connectivity | Build for Windows, Linux/WSLg and a physical Android target. Execute the fixed real request in the packaged app through the diagnostic IPC and UI on all three platforms. Record revision, artifact, OS, WebView, result, elapsed time and any failing phase. Inspect the APK manifest and verify the feature is absent from ordinary application IPC and UI. |
| Controlled Rust and SQLite | Cover bounded response reading, encoding, malformed and empty data, deadlines, 429/503 and both Retry-After forms. Phase 2 adds edition membership, stale preview and rights, no writes before confirmation, both destinations, exact identity and reference conflicts, retry, concurrency, rollback, profile and catalog deletion, A→B→A, offline attribution and v6 file preservation. Keep ordinary CI deterministic. |
| IPC and Angular | Check regenerated DTOs, runtime JSON and packaged permissions. Phase 2 adds the three entry points, manual flow, destinations, stale replies, failure states and review without draft loss. Capture both themes and desktop/mobile in `.agent/screenshots/`, marking simulated IPC. |
| Phase 2 native acceptance | On each of Windows, Linux/WSLg and Android physical, execute a real Open Library search, preview and confirmed import. Verify persistence, attribution and destination after restart. Also cover catalog-only confirmation, cross-profile reuse, and a native network interruption with an offline manual save and search after reconnecting. Cover all three entry points and both work-only and edition flows across the matrix. |

Run the relevant format, lint, Clippy, tests, contract-drift and build checks from the [development guide](development-environment.md), and obtain independent review. The branch integration point follows acceptance of L6.10–L6.12.
