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

### L7.6 approved data handling

The owner's final policy for L7.6 and later lots is to use metadata and covers available through integrated APIs for strictly personal, non-commercial and very low-volume use. The owner accepts the uncertainty and associated risk for that use. Retain source provenance and relevant attribution, including required credits in About. Respect API access mechanisms and technical limits. Record concrete restrictions if they surface during implementation. Do not reopen this decision or repeat systematic contractual or retention studies in later lots. Public redistribution remains outside the approved use.

Every saved work must remain usable offline and fully restorable from a personal L7.7 backup. Vault will not expire, automatically purge or require refresh of saved works. Credentials and transient responses stay outside portable backups.

- TMDB: the benchmark record identifies a six-month cache limit. The current source and the owner's decision under uncertainty are recorded in [TMDB retention evidence](#tmdb-retention-evidence).
- MyAnimeList: its API agreement restricts alteration of provider content and establishes a 24-hour response deadline after specified removal or modification requests. This is not a cache lifetime. Document how factual field mapping differs from modifying editorial text or images and assess any explicit conflict before release.
- MangaUpdates: credit the source and space requests. The policy asks clients to cache and does not specify a duration or grant image rights.
- BnF: retain the source and retrieval date for descriptive metadata under the Open Licence. Evaluate any Gallica image separately.
- Metron: retain credit, licence, source and modification notices for CC BY-SA metadata. Its licence does not cover publisher cover images.
- Preserve the existing Open Library factual, TVmaze CC BY-SA and Wikidata CC0 metadata paths. Check the rights of each image independently of the associated metadata.

### L7.6 implemented mapping and storage

| Provider | Durable import | Images |
| --- | --- | --- |
| Open Library | Book work and verified edition facts. Positively classified comics can supply publishing facts with a distinct work identity. | Cover supplied through the provider API where available, with attribution. |
| TVmaze | Series facts, with TVmaze and CC BY-SA 4.0 attribution and edited-field flags. | Cover supplied through the provider API where available, with attribution. |
| Wikidata | Structured fields under CC0, with item identity and retrieval date. | For Film, Vault checks the poster statement and the individual Wikimedia Commons file. It accepts a uniquely identified poster with verified CC0, CC BY 4.0 or CC BY-SA 4.0 terms and required credit. |
| BnF | Book and positively classified Comics records with the ARK, BnF credit, retrieval date and Open Licence 2.0. | No Gallica images are imported in this increment. |
| MyAnimeList | Factual Anime and Manga fields. The provider API client ID is required. Editorial text, ratings and planned counts are excluded. | Matching Anime or Manga image through the provider CDN, when available. |
| MangaUpdates | Factual Manga fields and canonical reference under the provider attribution policy. | Original and thumbnail from the provider CDN. |
| Metron | Factual Comics series fields with Metron, record URL, retrieval date, CC BY-SA 4.0 and edit indicators. Use a revocable API token from the Metron account page. | No cover retrieval in the Comics series integration. Publisher cover images are excluded from Metron's CC BY-SA metadata licence. |
| TMDB | With a locally configured API read token, search and import selected factual Film and TV series metadata, with the original TMDB reference and field provenance. On new installations TMDB is first for Film, with TVmaze first for TV series. Saved preferences are preserved. | Sized posters from the TMDB image CDN, with credit. |

#### TMDB retention evidence

The official [API onboarding guide](https://developer.themoviedb.org/docs/getting-started) links to the [terms accepted on API registration](https://www.themoviedb.org/documentation/api/terms-of-use). That page could not be opened during verification. A direct request to the [terms URL cited in the transcription](https://www.themoviedb.org/api-terms-of-use) returned HTTP 403 on December 18, 2026. The official [FAQ](https://developer.themoviedb.org/docs/faq) confirms non-commercial use with attribution and gives no retention duration.

The [APIs.io transcription, Caching section](https://apis.io/api-terms/tmdb/tmdb-terms-of-service/#caching) identifies terms effective October 20, 2023, reports reading the publisher's page on November 10, 2026, and reproduces a clause limiting caching of information obtained from TMDB or its APIs to six months. This gives specific secondary evidence of a cache restriction. The current primary wording and its applicability to selected facts stored in a private catalog or personal backup remain unverified. Under the owner's approved treatment of contractual uncertainty, Vault supports durable factual imports for personal, non-commercial use. It excludes TMDB editorial prose and ratings. Poster retrieval uses the separately documented cover policy. It does not impose expiry on saved works. The About screen includes the approved TMDB logo and the notice required by the official FAQ.

The bundled logo is the unmodified [TMDB short blue SVG](https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg).

Preferences are versioned installation data, independent of SQLite and profiles. Resetting them preserves titles and native credentials. Windows uses Credential Manager, Linux uses Secret Service over the user's D-Bus session, and Android encrypts a file in its no-backup directory with a non-exportable Android Keystore key. Credentials are excluded from L7.7 exports. The Windows Credential Manager backend follows the operating system's policy for roaming credentials.

Pagination queries fixed provider endpoints for BnF, MyAnimeList, MangaUpdates, Metron, Open Library and TMDB. TVmaze and Wikidata use their bounded lookup flow. The UI can filter loaded candidates by supplied publication year. The metadata language controls supported labels or upstream search preference for Wikidata, MyAnimeList, Open Library and TMDB. When supported, search results mark a fallback title.

Visible results load supported cover thumbnails progressively. Requests are queued, and rows removed before loading are skipped. Selection cancels outstanding thumbnail requests without waiting for them. When suggestions are enabled, Vault prepares the cover in the background. Preparation reuses the bounded native cache for the same provider reference and media type, or verifies the exact edition separately. Once the prepared image is displayed, it is included on save unless replaced or removed. Catalogue and library imports store attributed provider covers as shared covers so their provenance remains attached to the work. A local file selected for a library creation can be personal or shared. The local file chooser and saving the work remain available while an optional provider cover is still in preparation. Vault fetches images over HTTPS from fixed provider hosts and normalizes them for local storage. API credentials are used for provider metadata calls only.

### Cover follow-up from owner acceptance

The original candidate enabled image retrieval only for Wikidata films with a unique, unqualified Commons poster statement and an accepted licence. The other seven providers showed placeholders even when the upstream data included images. The follow-up adds the following sources for low-volume personal use, with the original provider credited and the image stored with the title for offline use. The internal `LicenseRef` policy identifiers identify the retrieval policy. They do not grant rights to redistribute third-party artwork.

| Provider | Representative evidence and behavior |
| --- | --- |
| TMDB | The Matrix and Person of Interest had working poster CDN files. Vault uses the current authenticated film or series record's `poster_path`, with sized URLs on the fixed image host. The retention uncertainty described above also matters for posters. The FAQ permits non-commercial use of data and images with attribution. |
| TVmaze | Person of Interest exposed a working medium poster JPEG. Vault uses the medium image from the matching series record. TVmaze explicitly describes indefinite client caching in its [image guidelines](https://www.tvmaze.com/api#images). Its guidance for public hosting is separate. |
| Open Library | The Hobbit had covers in the Open Library Covers repository. Vault uses the selected edition's cover when an edition was verified and uses the work's cover otherwise. A missing image is requested with `default=false`. The [Covers API](https://openlibrary.org/dev/docs/api/covers) discourages crawling and gives separate advice for public-facing pages. |
| MangaUpdates | 20th Century Boys provides distinct original and thumbnail URLs, and the thumbnail was downloaded successfully. Vault uses both fixed-host image variants with credit. The [API policy](https://mangaupdates.apidocumentation.com/) encourages caching and attribution. Artwork ownership remains distinct. |
| MyAnimeList | The Cowboy Bebop image CDN returned a JPEG. Vault requests the provider's `main_picture.medium` for the matching Anime or Manga record with its configured client ID. The [API agreement](https://myanimelist.net/static/apiagreement.html) could not be retrieved directly. The scope of reported alteration restrictions for technical processing such as routine image normalization remains uncertain. |
| Wikidata | The Matrix had two `P18` images and no `P3383` poster. The Cowboy Bebop anime item had neither. Vault specifically uses a film poster, with individual Commons licence and credit checks. A franchise illustration or unrelated still is not substituted. |
| BnF | The first three SRU records for each of Les Misérables and Astérix le Gaulois had no Gallica URL. One Astérix record described a cover resource by internal identifier only. Durable import can use a cover where a future resolver can confirm an exact resource from the BnF collections and apply the [Gallica terms](https://gallica.bnf.fr/accueil/fr/html/conditions-dutilisation-de-gallica). Manual covers remain available. |
| Metron | A public Watchmen request requires authentication. The documented cover art is associated with issues, and Metron [explicitly excludes publisher cover artwork from its metadata licence](https://metron-project.github.io/blog/commercial-api-use#cover-images). Vault keeps manual selection for series. An issue-level association with its own image provenance could support a future offer where the artwork is eligible. |

Changing the save destination recalculates the local match against the original verified snapshot. The active profile generation is rechecked even for catalog-only confirmation. A provider cover is prepared outside the transaction and bound to the verified preview. Its JPEG bytes, file URL, licence, credit, source reference and retrieval date persist with the title. Image retrieval failure leaves manual selection and confirmation available. SQLite v9 refuses an incompatible file without editing it. L7.7 exports must include the saved title, accepted covers, provenance and external references, together with the other portable data defined in the functional specification.

## Lot 10 — Selective work enrichment

The owner accepted the functional and visual decisions for [#65](https://github.com/Syht/vault-app/issues/65) at 15/15. Enrichment starts from the detail of a single existing work. It uses compatible configured providers, opens an unambiguous known reference directly, and otherwise starts a title-prefilled search with explicit source and result selection. The dedicated comparison shows current and offered values, side by side on desktop and stacked on mobile. Missing fields and compatible increases in date precision are selected initially. Identical and unavailable offers produce no changes. Selected lists default to adding new values and show the resulting list before confirmation. Shared cover replacement is explicit when one already exists. Saga suggestions and new external references are reviewed separately from metadata.

Confirmation keeps the work ID and media type, preserves personal data and existing associations, and checks current values, reference ownership, identity conflicts and selected saga associations in the write transaction. Confirmations use a verified temporary snapshot and can run offline while it is valid. Existing provider coverage, rights, and quotas apply. Image preparation runs independently of the metadata write.

The proposed implementation reuses the bounded discovery snapshot store, provider search and verification, native cover preparation, catalog validation and identity review, and SQLite worker transactions. An enrichment preview binds the verified offer to the existing work and its relevant local state. Confirmation sends field selections and list operations, with selected values derived in Rust from the snapshot. An intervening change invalidates the relevant review. Saga suggestions use L8.3 name resolution and append membership through the existing saga operation.

**Pending technical decision for mixed-source lists.** SQLite 11 and portable v2 store provenance by external reference and field. They preserve credits and a modified flag, with no way to associate individual genre or contributor values with their sources. The proposed policy records a complete replacement matching the verified offer as direct attribution. For a complemented list containing local or other-source values, the provider credit records a contribution to a modified field. Compatible earlier credits remain visible, and the Sources view identifies the list as modified. This preserves supplier credit across export and restore within the existing format. Exact attribution per list value would require separate schema and portability design.
