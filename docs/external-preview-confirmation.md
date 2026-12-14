# External import confirmation from a prepared preview

**Status:** Proposed for owner approval. The joint manual acceptance passed all 42 checks. During the session Wikidata cooldown could block confirmation after a successful preview. The current confirmation rereads the provider by design.

## Proposed flow

After provider verification and local resolution succeed, keep the normalized `VerifiedPreview` in the shared Rust `Discovery` state and return an opaque UUID preparation token. Bind it to media type, provider reference, edition and destination, including profile ID and generation for personal-library imports. Store the authoritative source URLs, field values, policy and attribution alongside the snapshot. User edits remain in the confirmation draft and are validated using the existing rules. A token is eligible only in the same process, before its deadline and with matching bindings.

On confirmation, lease the prepared snapshot and proceed directly to the existing SQLite transaction. Recheck the active profile and generation, authoritative snapshot structure and supported rights policy, current reference ownership, exact local identity and expected reuse target. Preserve existing non-overwrite, attribution, cover and atomicity rules. If local resolution changed, return the updated local proposal from the same snapshot with the same deadline. Consume the token on a committed save, release the lease on rollback or reconfirmation, and reject concurrent use. The transaction is the final authority on local conflicts. Release the cache lock before waiting on any cover or database operation.

The successful fetch is authoritative for the bounded preview lifetime. Provider changes during that window become visible on an explicit refresh or a new preview. The old provider-change confirmation scenario moves to explicit refresh, where the application can compare the newly verified data and rights and retain the user's edits. The UI can keep the previously displayed values for that comparison after native expiry. Only the new Rust snapshot can authorize confirmation. Local-resolution reconfirmation remains transactional. This deliberately revises the existing provider-reread guarantee across Open Library, TVmaze and Wikidata.

## Lifetime and IPC

- Use a fixed five-minute monotonic deadline from successful verification and keep at most eight snapshots for the app process, shared across providers. Keep only the normalized fields and sources, with a proposed 64 KiB maximum serialized snapshot size. Purge expired entries on cache access. Evict the oldest available entry on overflow. A slot in use stays leased until the operation completes. Eligibility is checked when the lease is acquired so a valid confirmation can finish an atomic write even if the deadline passes during the write.
- Reuse the temporary cover pattern of opaque UUID, bounded state, context binding, exclusive lease and consume-on-success. Keep independent state and expiry for import metadata and cover bytes. Use the existing UUID dependency and SQLite schema.
- Keep the preview and confirm commands. Add a generated `preview_token` to the preview and confirmation DTOs and a safe `external_preview_unavailable` error for expiry, eviction, restart or consumption. Keep the revision as a deterministic description of verified content where it is useful for refresh and comparisons. A mismatched token must never authorize a different import. An in-use token produces a retryable result.
- On expiration, keep the draft and show “This preview has expired. Refresh the preview to continue.” Refresh is explicit and rechecks the provider. Keep the existing manual path available when refresh is blocked. No automatic refetch or write follows token failure.

## Verification

Use controlled time and provider fixtures to prove that all three providers can confirm with zero additional HTTP calls while offline or in cooldown. Exercise expiry, eviction, restart, token tampering, wrong destination or edition, concurrent confirmation, rollback and retry, stale A→B→A context, cover lease handling, changed local resolution and changed data or rights on refresh. Update generated IPC and frontend tests for expiration, edit retention and renewed confirmation. Retain the completed joint acceptance evidence and repeat only affected native behavior if the change is implemented.
