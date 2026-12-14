# External import confirmation from a prepared preview

**Status:** Implemented and accepted by the owner on Windows, Linux/WSLg and physical Android. The joint manual acceptance passed all 42 checks. During the session Wikidata cooldown could block confirmation after a successful preview because the previous implementation reread the provider.

## Confirmation flow

After provider verification and local resolution succeed, keep the normalized `VerifiedPreview` in the shared Rust `Discovery` state and return an opaque UUID preparation token. Bind it to media type, provider reference, edition and destination, including profile ID and generation for personal-library imports. Store the authoritative source URLs, field values, policy and attribution alongside the snapshot. User edits remain in the confirmation draft and are validated using the existing rules. A token is eligible only in the same process, before its deadline and with matching bindings.

On confirmation, lease the prepared snapshot and proceed directly to the existing SQLite transaction. Recheck the active profile and generation, authoritative snapshot structure and supported rights policy, current reference ownership, exact local identity and expected reuse target. Preserve existing non-overwrite, attribution, cover and atomicity rules. If local resolution changed, return the updated local proposal from the same snapshot with the same deadline. Consume the token on a committed save, release the lease on rollback or reconfirmation, and reject concurrent use. The transaction is the final authority on local conflicts. Release the cache lock before waiting on any cover or database operation.

The successful fetch is authoritative for the bounded preview lifetime. Provider changes during that window become visible on an explicit refresh or a new preview. The old provider-change confirmation scenario moves to explicit refresh, where the application can compare the newly verified data and rights and retain the user's edits. The UI can keep the previously displayed values for that comparison after native expiry. Only the new Rust snapshot can authorize confirmation. Local-resolution reconfirmation remains transactional. This deliberately revises the existing provider-reread guarantee across Open Library, TVmaze and Wikidata.

The prepared snapshot records the UTC verification instant on its sources. New references retain that instant when saved. Timestamp differences alone do not change the authoritative revision or trigger a review.

## Lifetime and IPC

- Use a fixed 30-minute monotonic deadline from successful verification and keep at most eight snapshots for the app process, shared across providers. Keep only the normalized fields and sources, with a proposed 64 KiB maximum serialized snapshot size. Purge expired entries on cache access. Evict the oldest available entry on overflow. A slot in use stays leased until the operation completes. Eligibility is checked when the lease is acquired so a valid confirmation can finish an atomic write even if the deadline passes during the write.
- Reuse the temporary cover pattern of opaque UUID, bounded state, context binding, exclusive lease and consume-on-success. Keep independent state and expiry for import metadata and cover bytes. Use the existing UUID dependency and SQLite schema.
- Keep the preview and confirm commands. Add a generated `preview_token` to the preview and confirmation DTOs and a safe `external_preview_unavailable` error for expiry, eviction, restart or consumption. Keep the revision as a deterministic description of verified content where it is useful for refresh and comparisons. A mismatched token must never authorize a different import. An in-use token produces a retryable result.
- On expiration, keep the draft and show “This preview has expired. Refresh the preview to continue.” Refresh is explicit and rechecks the provider. Show no countdown during editing. Keep the existing manual path available when refresh is blocked. No automatic refetch or write follows token failure.

## Verification

Use controlled time and provider fixtures to prove that all three providers can confirm with zero additional HTTP calls while offline or in cooldown. Exercise expiry, eviction, restart, token tampering, wrong destination or edition, concurrent confirmation, rollback and retry, stale A→B→A context, cover lease handling, changed local resolution and changed data or rights on refresh. Update generated IPC and frontend tests for expiration, edit retention and renewed confirmation. Retain the completed joint acceptance evidence and repeat only affected native behavior if the change is implemented.

The final Rust workspace suite under WSL passed 99 core and 20 native/IPC tests, with one pre-existing ignored fixture. Strict Clippy, generated contracts, the Angular production build, lint, formatting and 93 Angular tests passed. The independent reviewer approved the correction after the verification timestamp fix. A native WSL smoke test confirmed Pride and Prejudice from Open Library, Better Call Saul from TVmaze and Oldboy from Wikidata using live previews and a copy of the v7 receipt database. The packaged WSLg UI also confirmed a Wikidata import from Dashboard and displayed the stored source. See the [focused manual recipe](external-preview-confirmation-acceptance.md).

The Windows candidate confirmed the same three live works through packaged WebView2 IPC. Each source retained the preview's verification timestamp and each consumed token was rejected on replay.

The ARM64 debug APK passed v2 signature and Internet permission checks, installed under its recipe package and started on a physical Android 17 device. The device foreground and WebView debugging session did not stay available for the automated import run. The focused owner recipe covers the Android import.

| Candidate | SHA-256 |
| --- | --- |
| Windows x64 | `682d80806556dca9707aff259c101191f467704aa6daa8d2aec6eba44ff6453c` |
| Linux x64 | `b46bc41696eac31cb4c7a1afe709f5c2c0fc72ed9006a9c7079da245e707901f` |
| Android ARM64 | `2e37f6855575dd41c9e52e6bbde5caef5eece94dc7f1786a52d36eb6bc2a8fc5` |
