# External providers

External discovery is user-initiated. Vault shows local and online matches separately and offers manual creation independently of connectivity. Search results and preview are transient. For identical criteria Vault retains selectable results while a request is pending or fails. Usable responses replace the previous results, including valid empty responses. Criteria or context changes invalidate the old results and late replies.

## Transport and cache

Rust uses a reusable HTTPS client with fixed provider endpoints, verified TLS via Rustls and embedded Mozilla public roots, no redirects and no automatic retries. TLS-intercepting proxies and private roots are outside the supported scope. Limits are 3 seconds to connect, 8 seconds per request, 15 seconds per operation including quota waits, and 256 KiB per streamed body. Budgets are provider-specific. HTTP 429/503 cooldown honors delay or HTTP-date Retry-After and falls back to five seconds when the header is unusable. Diagnostics expose safe phase, category, status and elapsed time. They omit raw responses, queries, full URLs, headers and private context.

Each provider caches up to 64 complete search responses, keyed by media type and trimmed query, for two minutes. This includes valid empty responses. Cache lookup precedes provider budget checks. Erroneous and partial responses are outside the cache.

## Lot 6 provider mapping

The following mapping records the accepted Lot 6 baseline. L7.4 changes to fields, precision and resolution are documented below.

| Provider | Selection and offered facts | Rights |
| --- | --- | --- |
| Open Library | Books. Search `/search.json` with an encoded title and explicit fields, up to 12 works. Verify canonical `OL…W` identity by key. Optional `OL…M` edition is fetched and checked for unambiguous work membership. Offer title, author, optional edition name and page count. First publication year is a cue, never a fabricated full date. | Vault's internal `LicenseRef-OpenLibrary-Factual-Metadata` policy covers selected facts with credit and canonical URL. |
| TVmaze | Series. Search `/search/shows` with encoded query, deduplicate positive numeric IDs and show up to 12. Exclude Anime-tagged results. Validate ID on preview. Offer title, full premiere date, network or streaming service, recognized genres, supported release state and credible aired counts. | CC BY-SA 4.0, with TVmaze credit and native-validated canonical source. Future distribution of adapted data must account for ShareAlike. |
| Wikidata | Film, Anime, Manga and Comics. Use the fixed Action API and canonical QIDs. Prefer French title, then unique original title and supported label fallbacks. Offer supported titles, genres, exact dates and type-specific factual metadata. | CC0 applies to structured data, with Wikidata credit and canonical item link. |

Use the public project contact `vault-app@outlook.fr` in the identified User-Agent. Open Library uses at most three requests per second and TVmaze uses a minimum 500 ms interval. TVmaze maps Running to Ongoing, Ended to Complete and In Development with a strictly future premiere to Upcoming. Preview validates the ID and canonical URL and requests embedded episodes. If only that response exceeds the cap, use one show-only fallback under the same deadline. Count regular aired episodes with reliable continuity, excluding specials and future airings. When date or sequence evidence is ambiguous, omit counts. Offer a completed show's end date only if it matches the last reliably aired regular episode and agrees with premiere chronology. Snapshot counts are editable and do not constrain personal tracking.

Wikidata uses `wbsearchentities` and batched `wbgetentities`, up to two pages of twenty search hits, at most ten qualified items, and a shared serialized budget of thirty requests per rolling minute. The second page is conditional on fewer than five qualified hits. The Action API's `ratelimited` and `maxlag` errors also start cooldown. Validate positive work classes with `P31` and at most three `P279` edges, cycle detection and up to 50 uncached class lookups. The class cache holds up to 256 entries for five minutes. Keep distinct canonical IDs for homonyms. Exclude incompatible work/part/edition classes, generic franchise entries and unresolved classifications. Qualify again when opening or refreshing a preview. Reject redirects that change the selected identity. An oversized optional enrichment can omit fields. When qualification or primary work data fails, report provider failure. Preserve qualified partial results with explicit feedback.

| Wikidata type | Optional facts |
| --- | --- |
| Film | Publication date, director, exact whole-minute runtime and verified film-series name. |
| Anime | Supported start/end dates, studio, exact episode count and recognized adaptation medium. |
| Manga | Supported dates, mangaka, illustrator, scoped chapter and volume counts and recognized demographic. |
| Comics | Supported dates, writer, illustrator, colorist, publisher and scoped volume count. |

Classify using positive work evidence, including animated features as Film, whole anime/ONA/OVA, manga works or one-shots, and comics series or positively identified original albums. Resolve names in batches. Ignore deprecated or out-of-scope statements, use applicable preferred statements, omit inconsistent scalars, and require exact validated Gregorian days for persisted dates. Month and year can supply an indicative year. End dates require a compatible start. Manga one-shots and original comics albums can use publication-date fallback. Supplementary credits, counts, units and optional fields require unambiguous evidence. Vault excludes provider prose, artwork and ratings from these imports. See [Open Library API](https://openlibrary.org/developers/api), [TVmaze API](https://www.tvmaze.com/api) and [Wikidata access](https://www.wikidata.org/wiki/Wikidata:Data_access).

## Lot 6 snapshot and attribution

Open Library offers no inferred publication status or free-form genres. The user supplies the publication status when creating a book. Work facts are attributed to the work reference and facts from a verified optional edition to the edition reference. Confirmation can proceed with work-level data alone.

Preview verifies rights and prepares an opaque UUID tied to reference, optional edition, media type, destination, revision and any required active profile generation. Eight normalized snapshots, at most 64 KiB each, are retained in process with a 30-minute monotonic deadline. A snapshot can confirm offline and is consumed on successful save. User edits remain in the draft when the token is unavailable. Explicit refresh fetches current evidence and presents material differences. The verification timestamp is retained but excluded from material comparison. Cover tokens are independent.

Verify provider work-to-edition membership during preview or explicit refresh. In the SQLite transaction, resolve a validated provider reference before exact local identity and recheck local reference ownership, type, conflicts and destination. Conflicting references or a changed local resolution require an explicit error or renewed review. Retained unchanged offered values receive attribution on a new work. Edited draft values are local inputs. An added reference on reuse can serve as identification only. A later change or removal of an attributed field latches its modified flag. Canonical source and supported license links use the native allowlisted opener. Sources and modification markers are available offline.

## L7.4 compatibility of existing providers

The existing Open Library, TVmaze and Wikidata adapters use the target catalog model. Keep verified dates at their actual year, month or day precision. An Open Library publication year can populate a year-precision field. TVmaze channel and streaming platform are outside the target, including search cues and import previews. Wikidata supplies a format only where classification establishes it. A format required for persistence and absent from provider evidence remains a user choice.

Wikidata leaves publication status unspecified, including when a compatible end date is available. The anime episode count uses a unique unqualified, unitless count on the classified whole-work item. Qualified counts and facts on season or part items do not supply a whole-work total.

Verified work and edition reference owners take precedence over title candidates. Different owners for references in one verified preview produce a conflict. An unlinked reference uses the same exhaustive candidate resolution as manual creation. The preview lease permits offline confirmation and renews the review when relevant local state changes. Explicit reuse preserves existing metadata and tracking. Field attribution applies only to retained provider values on new titles. Reuse can attach a verified identification reference without attributing unused values.

## Lot 7 planned discovery

The approved [Lot 7 specification](lot7-functional-specification.md) and this section define the target provider configuration and workflows for L7.6. The completed 16 December 2026 benchmark covered 25 titles on nine APIs, with successful authenticated access to TMDB, MyAnimeList and Metron. Its observations used the Lot 6 model and need remapping to the target, without a new benchmark.

| Media | Default | Alternatives |
| --- | --- | --- |
| Film | TMDB | Wikidata |
| TV series | TVmaze | TMDB |
| Book | Open Library | BnF |
| Anime | MyAnimeList | Wikidata |
| Manga | MyAnimeList | MangaUpdates, Wikidata |
| Comics | BnF | Metron, Open Library, Wikidata |

Kitsu is deferred and Comic Vine is excluded. Keep one product for personal use, with one active provider per search. Installation-wide settings provide per-media preferences, individual enable/disable, metadata language (interface language by default, French or English), and cover suggestions on by default subject to rights. Offer a labeled language fallback without machine translation. Switching provider temporarily retains query and compatible filters and leaves the preference intact for the next opening. On failure explain the problem and offer an alternative without automatic failover. Reset discovery preferences while retaining API credentials, titles and personal data. Users manage individual API credentials and explicitly test connection. Store credentials securely per platform and exclude them from exports and backups. No Vault account or provider password.

Use collapsed media/provider-specific filters, incremental pages, identifying information and progressively loaded images. Fetch full details only upon selection. Share catalog and preview forms where appropriate. Preserve results, filters and scroll when returning. Warn about material ambiguities such as seasons, editions and unreliable counts. Confirm abandonment of modified drafts. Discard out-of-order network responses. Use the same functional flow on desktop and Android.

Preview permits editing or completing applicable values and retaining, replacing or removing a proposed image. A failed image fetch does not block confirmation. Add to my library defaults on, with catalog-only save available. Keep offline local workflows and confirmation of verified snapshots. Preserve field and image provenance and required credits. Match an edition to its metadata and cover. Avoid automatic season aggregation, disclose partial results and distinguish published units, planned totals, zero and unknown. Accept WebP for manual and external input with internal JPEG normalization. Apply target identity and field validation. Never automatically replace existing metadata or covers. The dedicated workflow for voluntary enrichment of an existing title is deferred beyond Lot 7 ([#65](https://github.com/Syht/vault-app/issues/65)). Editing an import preview before creation remains in L7.6.

Provider selection for personal use does not establish contractual clearance. TMDB has a six-month cache ceiling. Permanent normalized imports, image storage and portability under MyAnimeList and MangaUpdates terms remain uncertain. Resolve concrete restrictions in L7.6, including eligible fields and images, attribution, retention, and implications for full backup and export in L7.7. Reuse the completed benchmark. Keep installation-local storage, backups and redistribution distinct. The approved behavior retains user titles without automatic expiration or mandatory synchronization. Reassess rights before public distribution, commercial use or sharing. See [TMDB terms](https://www.themoviedb.org/api-terms-of-use), [MyAnimeList agreement](https://myanimelist.net/static/apiagreement.html) and [MangaUpdates policy](https://mangaupdates.apidocumentation.com/).
