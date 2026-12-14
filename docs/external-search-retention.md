# External discovery — retain results during a repeated search

The owner accepted the correction technically, functionally and visually on Windows. All four targeted checks passed on candidate `3939648`: prompt repeat with retained rows, retention during and after a network error after the cache expired, preview after reconnection, and invalidation on criteria changes plus valid empty responses. The 42 joint provider checks and the local confirmation recipe on Windows, Linux/WSLg and physical Android remain accepted.

The shared discovery interface retains the previous results for the same trimmed title, media type and active context while a new search is pending. The rows remain selectable under the normal preview rules. A usable response replaces the displayed rows, including a valid empty response. A timeout, cooldown or other error keeps the rows visible with the applicable feedback. Changes in criteria or destination context invalidate the old rows. In-flight tracking and request identity guard duplicate submissions and late responses.

Open Library already kept complete search responses for two minutes with a bounded 64-entry cache. TVmaze had no search-result cache, and Wikidata cached class resolution only. The adapters reuse the bounded search cache so a valid complete response, including an empty result, can be served before checking the network budget. Wikidata scopes its entries to the requested media type. Partial results remain usable for the current search. They do not enter the cache. Provider budgets and cooldown rules apply to cache misses as before.

## Verification

The Angular production build, lint, formatting and 94 tests passed. The Rust workspace suite passed 102 core and 20 native and IPC tests, with one pre-existing ignored fixture. Strict Clippy, Rust formatting and generated IPC contract verification passed. Controlled cases cover bounded expiry, valid empty responses, type separation and cache hits while a provider is busy or in cooldown.

Independent review approved the correction after two regressions were addressed. A malformed TVmaze response cannot replace previous rows or enter the cache. Returning to the criteria of a stale in-flight request displays the pending state and prevents duplicate submission without accepting the stale response.

The final Windows executable returned identical results for three real searches and their immediate repeat through packaged WebView2 IPC. The measured first/repeat times were 3,583/3 ms for Open Library, 100/2 ms for TVmaze and 6,603/3 ms for Wikidata.

The eight targeted captures in `.agent/screenshots/l6-12/r2/` show the retained rows during refresh and cooldown in both themes and viewport sizes, with simulated IPC.

## Focused Windows acceptance

Run `.agent/artifacts/Vault-L6.12-Search-Retention-Windows-x64.exe` from a writable directory. Its isolated recipe data is stored in the adjacent `vault-l612-search-data` folder. SHA-256 `8ef1a5e9b4281db42044b7d5d4b3799d716967898fe25689ea94b2575de4611c`.

1. Select Film, search Oldboy and wait for the results. Search again immediately. The rows remain visible and a warm search returns promptly.
2. With the same rows still visible, wait at least two minutes after the last network search and disable outbound network access. Search again. The rows remain visible during the request and after the network error. Restore network access to preview a retained result.
3. Change the title or media type. Verify that the previous rows clear and that an earlier response cannot bring them back. A successful empty response shows the usual empty state.

Use the isolated Windows candidate and a recipe database. The other accepted scenarios remain covered by their existing records.
