# L6.12 — Wikidata discovery

**Status:** Design and joint manual acceptance plan approved by the owner on 2026-12-14. Tracking [#47](https://github.com/Syht/vault-app/issues/47). This extends the [approved porting plan](l6-2b-porting-plan.md#l612--wikidata-integration) and the shared Open Library and TVmaze flow. The read-only Legacy reference is `legacy-java-v0.1.0`, especially `WikidataProvider`, `WikidataMetadata`, `WikidataProviderTest`, `ExternalMediaServiceTest`, `ExternalMediaResourceIT` and [the Legacy verification record](external-metadata-providers.md).

## Search and classification

- Route Film, Anime, Manga and Comics to Wikidata. Keep Search online, the secondary provider label, distinct local and online results, immediate manual creation and the existing import destinations. Display Wikidata on results, preview and Sources. Titles and available year/credit cues help users select among homonyms. An edition selector remains specific to Open Library.
- Use the Action API at the fixed HTTPS origin `www.wikidata.org`. Search items with `wbsearchentities`, then use batched `wbgetentities` to validate the results. Preserve Legacy ranking, deduplicate resolved QIDs in ranking order, show at most ten qualified items, and use at most two pages of twenty hits. Fetch the second page when fewer than five results qualify, using a continuation in the primary language or English fallback as in Legacy. Keep the Legacy French-first title policy, then a unique original title and the configured label fallbacks. [Wikidata data access](https://www.wikidata.org/wiki/Wikidata:Data_access)
- Qualify using positive work classes and explicit conflicting classes from Legacy, following `P31` and up to three `P279` edges with cycle detection. Use explicit evidence over label, description or query text. Film accepts film classes, including positively identified animated features. Anime accepts whole anime series, ONA and OVA. Manga accepts manga works, series and one-shots. Comics accepts a comics series or a positively identified original album/graphic novel with a title claim, writing credit and publication/start evidence. Exclude franchise, generic television, season, episode, compilation, edition or issue candidates where those claims invalidate the work classification. Membership alone does not disqualify an original album. An adaptation can qualify as its own work in its evidenced medium. Separate QIDs for homonyms remain separate choices.
- Proposed tightening over Legacy: apply conflicting-medium exclusions consistently across the four types, and extend edition and part exclusions to Film and Manga where claims explicitly identify those roles. Reject a result whose eligibility remains unresolved at the graph budget. At preview and confirmation, requalify the selected canonical QID. A newly redirected identity requires a new selection.

## Field mapping

Use the existing media-specific editing fields and validation. All four types offer title and supported genres (`P136`, Legacy allowlist). Release status remains user-supplied for new works where required. Personal data stays user-entered.

| Vault type | Proposed import from Legacy |
| --- | --- |
| Film | Publication date (`P577`), director (`P57`), exact whole runtime in minutes (`P2047`), saga (`P179`, with a verified film-series target). |
| Anime | Start/end (`P580/P582`), a uniquely supported animation studio (`P272` role qualifier or confirmed studio class), exact unqualified episode count (`P1113`), adaptation medium (`P144`, recognized source class only). |
| Manga | Start/end (`P580/P582`), publication-date fallback only for one-shots, mangaka and illustrator (`P50/P110`), scoped chapter and volume counts (`P2635`), recognized demographic (`P2360`). |
| Comics | Start/end (`P580/P582`), publication-date fallback for original albums/graphic novels, writer (`P58`, `P50` fallback only for a positively identified original album without a scriptwriting claim), illustrator, colorist and publisher (`P110/P6338/P123`), scoped volume count (`P2635`). |

Apply qualifier scope before rank selection, ignore deprecated statements, prefer applicable preferred statements, and omit unresolved or contradictory scalar values. Resolve names in batches and require a unique supported identity for singular fields. Identify counts by their unit or an explicit part qualifier; exclude ranges, unknown units and durations that would require rounding. For dates, require an unambiguous exact Gregorian day to persist, validated against the existing domain. Month or year precision can supply a year for disambiguation. Persist an end date only with an exact compatible start and end on or after it. Omit ratings, artwork, prose, monetary amounts, external site identifiers and claims outside the field map.

## Transport and bounded resolution

- Reuse Rust HTTPS, fixed origins, redirects disabled, structured diagnostics, the existing 256 KiB streaming cap and the public Vault contact `vault-app@outlook.fr` in the identifying User-Agent. Share the Wikidata budget across all four media types. Serialize provider access and start with the Legacy limit of 30 requests per rolling minute. Honor Retry-After, HTTP 429/503 and Action API `ratelimited` or `maxlag` in HTTP 200 through safe errors and cooldown. [API etiquette](https://www.mediawiki.org/wiki/API:Etiquette), [Wikimedia rate limits](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits)
- Limit requested properties and label languages, use batches no larger than 50 IDs, and use smaller claim-heavy batches. Split on the local size cap only, sharing the existing 15-second deadline across the operation including queue waits, with a bounded request budget. Resolve class parents level by level, with at most 50 uncached class IDs per qualification and the Legacy 256-entry, five-minute class cache for search. Revalidate classification and evidence that affect preview and confirmation. Resolve credit labels and applicable role/source evidence only for selected details; avoid per-hit enrichment calls. Use no SPARQL or background refresh.
- Keep qualified results when a batch can be safely skipped, with an explicit incomplete-results state. Treat oversized optional enrichment as an omitted field. Treat an unreadable primary entity or inability to qualify any candidate because of an upstream or size failure as a provider error. A genuine empty result remains a normal result. Local search and manual creation stay available throughout.

## Identity, contracts and provenance

- Use the canonical positive decimal QID prefixed with `Q` as a string and store `wikidata/item/<QID>` at work granularity. Build `https://www.wikidata.org/wiki/<QID>` natively from the validated ID. Route canonical source and CC0 links through the native allowlisted opener. Show original offered values in preview. Offline, the grouped Sources presentation shows the persisted reference, source URL, attributed field codes, edit markers, credit and rights. Current field values are stored on the work. CC0 applies to Wikidata structured data. [Wikidata licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)
- Add the provider, item namespace, four offered-detail variants and necessary field codes in core and generated ts-rs contracts. Reuse typed confirmation choices and the existing form and Sources components. The [approved local confirmation flow](external-preview-confirmation.md) uses the verified preview snapshot. An explicit refresh compares changed provider values and rights before renewed confirmation. Reuse the shared SQLite transaction for conflicts, atomic reference addition, deliberate reuse without overwrite and profile generation checks, including A→B→A. No network request enters a write transaction.
- Keep SQLite v7 and its fingerprint, with no migration or new dependency. Existing provider, namespace and attribution codes use text storage. Verify existing Open Library and TVmaze rows and detail reads against the same schema.

## Technical validation

Port representative Legacy fixtures for redirects, same-title works, ambiguity, media conflicts, cycles and depth, editions and original albums, rank/qualifiers, quantities, precision and protocol failures. Add controlled coverage for batch splitting and caps, throttling, partial search, oversize primary vs enrichment, field attribution and reconfirmation on a changed value or type. Reuse shared tests and extend SQLite, IPC and UI scenarios where Wikidata adds an integration path. Verify generated contracts, the unchanged fingerprint and existing data, run independent review, and capture representative desktop/mobile screens in both themes with simulated IPC identified when applicable.

Build Windows, Linux/WSLg and Android candidates. On feasible native runtimes, exercise a live search and confirmed import for each Wikidata type, record canonical IDs and retained fields, and read existing Open Library and TVmaze records. Target Interstellar or the two Oldboy films, Frieren anime and manga, and an original comics album such as La Foire aux immortels. Treat Legacy live examples as candidate fixtures because Wikidata can change.

## Joint manual acceptance

Follow the [joint acceptance checklist](l6-12-joint-acceptance.md) with the three artifacts from the same candidate.

Use one integrated candidate revision with an isolated recipe database on Windows, Linux/WSLg and physical Android. On each platform, record one real search, preview and confirmed addition for Open Library, TVmaze and each of the four Wikidata types. Record selected work IDs, destination and retained fields. Distribute entry points across Dashboard, My library and Catalog within the existing matrix. Distribute a book-only import and an edition-assisted import, a TVmaze show with aired counts and one with absent counts, plus the key Wikidata distinction cases (film homonyms, anime versus manga adaptation, original album versus edition). Verify those variants once where needed and reuse results from the platform matrix.

On each platform run one common offline/reconnect cycle with native access disabled: reopen Sources and check local search/manual creation, observe an online failure in the app, reconnect and repeat the query successfully. Within the matrix, exercise compact reuse and cross-profile behavior once end-to-end, confirming no overwrite and correct destination; reuse automated conflict, rollback, profile race, cooldown and reconfirmation coverage for forced conditions. Verify attribution, canonical source and license links once per distinct provider policy; record device/OS, artifact and revision, network conditions, query/ID, persistence after reopen and actual outcome. Keep [#45](https://github.com/Syht/vault-app/issues/45), [#46](https://github.com/Syht/vault-app/issues/46) and [#47](https://github.com/Syht/vault-app/issues/47) open through acceptance. After joint acceptance and integration checks, integrate `feature/external-discovery` into `main`, then start L6.13 from updated `main` and reuse still-applicable evidence.

## Approved implementation details

The owner approved conservative classification and mapping, French-first display with Legacy fallbacks, distinct partial results, the shared network limits and operation deadline, canonical QID with CC0, and the existing dependencies and SQLite v7 fingerprint. Search must accept original and international titles. The common interface shows a discreet partial-results message and a neutral message when TVmaze counts are unavailable. The reuse summary includes the shared cover and available distinguishing details. Provenance labels remain readable in both themes.

## Candidate evidence

- Angular production build, lint, formatting and 92 specifications passed. The 64 captures in `.agent/screenshots/l6-12/r1/` use simulated IPC and cover both themes at 1440 × 900 and 390 × 844.
- The Rust workspace suite (including 95 core tests), strict Clippy and the generated IPC contract check passed in WSL. Rust formatting and `git diff --check` passed in the workspace.
- Independent review cleared the two findings after the adapter propagated provider errors during enrichment and the design clarified offline provenance. A subsequent adapter change preserves an actionable retry delay when an earlier incomplete batch yielded no results.
- Under WSLg the packaged UI opened a live Oldboy preview from Dashboard. The native Rust runner confirmed all four Wikidata imports on a copy of the receipt database. A read-only comparison confirmed SQLite v7 integrity and identical Open Library and TVmaze work rows, four references and thirteen attributions. Wikidata work QIDs were Q475693, Q115792176, Q18558978 and Q2261631.
- The Windows x64 candidate is available. The automated WebView2 test did not reach a stable IPC target. The separate Windows Cargo smoke run stalled before it could issue requests. Windows end-to-end import remains an explicit acceptance check.
- The Android candidate manifest declares Internet access and the ARM64 native library. APK Signature Scheme v2 verification passed. No device was attached for standalone Android runtime testing.

| Candidate | SHA-256 |
| --- | --- |
| Windows x64 | `2bef93ae7382bafb92ad0aca77c299dae353cd4deb3a863a41179d32f5746162` |
| Linux x64 | `e5d4863137913f53d296ec8ed81c414f5e2ee1ad6ccc163aed46d99831cd2787` |
| Android ARM64 | `e27a199330d11635581f9dec02bac38e313878093f0e0b40bfb375c8c535c51b` |
