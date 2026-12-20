# Lot 11 — CSV import and export

[Issue #80](https://github.com/Syht/vault-app/issues/80). Target Vault 0.5.0. The owner approved the initial decisions at 13/13, export at 5/5 and revised decisions at 4/4. The final technical decisions were accepted at 11/11. Vault 0.5.0 starts on `feature/lot11-csv-import-export`.

## CSV v1

A header and one record per work. Accept UTF-8 with optional BOM, comma or semicolon, LF or CRLF, and quoted cells with doubled quotes and embedded newlines. Detect the separator from the header and ask for an explicit choice when ambiguous. Export UTF-8 with BOM, semicolon and CRLF for French spreadsheet interoperability. The import preview preserves literal text. Spreadsheet software can interpret formula-like cells, so recommend opening exports as text or importing through the spreadsheet's text wizard. Preserve values in the reimportable CSV.

Required columns are `media_type` and `title`. Use the existing Vault media codes and applicability rules. Optional common columns are `original_title`, `description`, `release_date`, `end_date`, `release_state` and `genres`. Use partial ISO dates and stable Vault enum codes. Blank means absent and zero remains a value. The optional type-specific columns are:

| Type | Columns |
| --- | --- |
| BOOK | authors, edition, page_count |
| FILM | directors, duration |
| SERIES | seasons_count, episodes_count, creators, episode_duration |
| ANIME | studios, seasons_count, episodes_count, episode_duration, source_material |
| MANGA | format, authors, illustrators, chapters_count, volume_count, demographic |
| COMICS | format, writers, volume_count, illustrators, colorists, publisher |

Accept pipe-delimited lists and JSON arrays of strings. Export lists as JSON arrays, preserving contributor order and allowing punctuation in names. Use `variable` or integer minutes for episode duration. Require the Vault format code for manga and comics. Reject duplicate headers and nonempty fields incompatible with the row type. Flag unknown headers before preview to catch spelling errors. Export the stable union of columns, with blank inapplicable cells. Manual files may omit unused columns.

Minimal example:

```csv
media_type;title;release_date
FILM;Les Archives des marées;2024
```

Mixed example with optional transfer columns:

```csv
media_type;title;release_date;release_state;genres;directors;duration;seasons_count;episode_duration;sagas;vault_transfer
FILM;Les Archives des marées;2024-04-04;COMPLETE;"[""ADVENTURE"",""MYSTERY""]";"[""Avery Quinn""]";117;;;"[""Chroniques des marées""]";
SERIES;Person of Interest;2011-09-22;COMPLETE;"[""DRAMA""]";;;5;43;;"{""version"":1,""sources"":[{""reference"":{""provider"":""tvmaze"",""namespace"":""show"",""external_id"":""4""},""canonical_url"":""https://www.tvmaze.com/shows/4/person-of-interest"",""verified_at"":""2026-12-20T12:00:00Z"",""attributions"":[{""field"":""release_date"",""source_url"":""https://www.tvmaze.com/shows/4/person-of-interest"",""rights_policy"":""CC-BY-SA-4.0"",""credit"":""TVmaze"",""modified"":false}]}]}"
```

The six bundled manual templates list the common and type-specific CSV columns plus `sagas`. Leave optional cells blank or omit optional columns, including `end_date` for standalone works. Keep `media_type`, `title`, and `format` for manga and comics. The advanced mixed template includes the optional `vault_transfer` column. Verification timestamps, attributions and provenance in actual Vault exports come from the stored record. The template viewer and native download use the same bundled files.

## Export and sagas

Export all shared catalog rows or the full filtered result, including Saga filters, independently of pagination. Reuse the catalog eligibility and ordering rules and take a consistent snapshot. Exclude personal data, credentials, cover images, local work identifiers and saga order. Expose one native save dialog and the selected scope and count in the UI.

The optional `sagas` column carries names only. Reuse L8.3 normalization and name lookup. A unique match is used, no match proposes creation, and multiple matches require a choice. Append selected new memberships in file order using the existing append operation. Preserve all prior links and positions. If distinct source sagas share a normalized name, warn on export that names alone cannot preserve their distinction; require an explicit destination choice or omit those associations on import.

## References, identity and field provenance

The optional versioned `vault_transfer` JSON cell carries existing source references, canonical URLs, historical verification timestamps and field attributions including the modified flag. It can be omitted from any manual file. Validate the structure, field applicability, source URLs, licenses, media compatibility and reference uniqueness with the existing portable/provider rules where applicable. A transferred source makes no live verification claim. Disclose that the CSV is editable and retains historical source information; no certification or network lookup. Keep export within Vault's existing personal-use policy. Files with invalid technical metadata can be corrected or explicitly imported as uncredited local fields after showing what will be omitted.

Resolve all known reference owners before the title/date candidate review. An owner match is a candidate for enrichment. References owned by different works or incompatible media types block reference transfer for the row. A distinct creation cannot claim a reference owned by another work. With no owner match, use Vault's existing identity matching and also flag collisions within the batch. Never copy a source installation's SQLite work IDs.

For creation, preserve transferred attribution only for fields retained from the row. For enrichment, keep existing compatible credits and apply incoming credits to selected values that contribute to the result. A merged list retains its contributors and modified markers. A replacement removes superseded credits. Identical fields and no-op list merges create no new field credits; incoming references may still be explicitly linked if ownership checks pass. Preserve source timestamps and flags; where the same source already exists, keep its local verification history and reconcile field credits against the actual resulting value.

## Grouped review and implementation boundaries

Use three steps: choose file, review rows, confirm. Show counts and filter rows by ready, invalid, identity review and excluded. For candidates, offer Ignore, Enrich existing work and Create distinct after confirmation. Use an expandable row or detail panel with the Lot 10 comparison, individual selections and list complement or replacement. Default to missing values and compatible date precision only after the target is chosen. Keep contradictions unselected. Multiple rows affecting the same work require one selected row in v1 so results are order-independent. No navigation through individual catalog pages is required. Use stacked cards at mobile widths.

Share the source-neutral parts of Lot 10 comparison and application rules; keep verified provider preview and CSV transfer trust checks separate. Reuse native picker and file handling, `MediaInput`, validation, identity candidates, source validation, saga append and the SQLite worker. Parse bounded files outside the write transaction. Confirm selected rows in one transaction after rechecking relevant catalog, reference and saga state. A stale plan opens a new review. A failed write rolls back the selected batch. No supplier requests occur in the transaction. Reuse existing tables and portable v2; model transfer warnings as preview/session state. If a durable historical-source indicator distinct from existing verification timestamps is required in Sources, seek approval for a model change before implementation.

Import and export share hard limits of 10 MiB and 5,000 works. Reject an oversized export before publishing any file. Keep all six offline templates available in the application. Retain the formula interpretation notice without altering literal values. The native SQLite 11 and portable v2 formats carry forward. The feature starts with Rust and typed IPC, then Angular integration. Review transaction integrity independently and qualify Windows and Android natively at the integrated Lot 11 milestone.

The owner approved an established Rust CSV parser separately. Vault pins `csv` 1.4.0, compatible with the project's pinned Rust toolchain, for reading and writing Vault CSV v1.

The implementation keeps one native review in memory for up to 30 minutes. Confirmation rechecks identity, references, field credits and saga choices in a single SQLite write transaction. Any late conflict rolls back the complete selection. Preview data has a separate 16 MiB ceiling to bound candidate comparisons when a small CSV matches many existing works or large metadata values. The user can split a file if it reaches this ceiling. Android uses the existing bounded document staging and verified publishing paths.
