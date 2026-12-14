# L6.12 — Joint provider acceptance

**Owner result:** All 42 manual checks passed on Windows, Linux/WSLg and physical Android, covering the six media types, complementary scenarios, persistence and offline/reconnect cycles. The Wikidata cooldown finding was resolved by [confirmation from a prepared preview](external-preview-confirmation.md), accepted on all three platforms. The subsequent [search-results retention refinement](external-search-retention.md) passed all four targeted Windows checks. L6.10–L6.12 are accepted and integrated into `main` through [PR #54](https://github.com/Syht/vault-app/pull/54) at `e7d6f0c`.

Use the [L6.12 candidate and validation record](l6-12-wikidata.md) for all three platforms. Start with an isolated recipe database and two test profiles. Keep the candidate revision and platform, OS, WebView and device details in the acceptance record.

The candidate files are in the local `.agent/artifacts/` directory. Extract or copy each desktop binary to a writable folder and launch it from there. Desktop candidates store data next to the executable in `vault-l612-data`. On Linux, grant execute permission before launching. Install the ARM64 debug APK on the physical Android device as a separate application with package ID `com.syht.vault.l612.recipe`.

| Platform | Candidate artifact |
| --- | --- |
| Windows x64 | `Vault-L6.12-Discovery-Windows-x64.exe` |
| Linux x64 / WSLg | `Vault-L6.12-Discovery-Linux-x64` |
| Android ARM64 | `Vault-L6.12-Discovery-Android-arm64-debug.apk` |

## 1. Live imports

Run each row on Windows, Linux/WSLg and physical Android. Select a real online result, inspect the preview, confirm the addition and reopen the saved work. Record the canonical provider ID, destination and at least one retained field. Use the same candidate queries throughout where results are available.

| Media and provider | Query and selection | Variation to cover once across the three platforms |
| --- | --- | --- |
| Book · Open Library | The Hobbit, selecting the work by author and title | Confirm with an edition on one platform and without an edition on another. |
| Series · TVmaze | Breaking Bad, selecting the AMC show | Check counts and the editable snapshot. Also preview The Simpsons once to check the neutral message if counts are unavailable. |
| Film · Wikidata | Oldboy, selecting the 2003 or 2013 film by year or director | Verify distinct QIDs, `Q475693` and `Q1529637`. |
| Anime · Wikidata | Frieren, selecting the anime `Q115792176` | Check that the selected work has the anime type. |
| Manga · Wikidata | Berserk, selecting the manga `Q18558978` | Also search Frieren once under Manga and verify that the anime is excluded. |
| Comics · Wikidata | La Foire aux immortels, selecting the original album `Q2261631` | Check that the selected item represents the original work. |

Rotate Dashboard, My library and Catalog as starting points. Include both library and catalog-only destinations. Across the matrix, add an existing catalog work to the second profile and check that the compact reuse summary shows the expected local identity and that confirmation preserves the shared metadata. Check the source links once per provider, plus the license links for TVmaze and Wikidata. Check one edited field to see that Sources distinguishes a modified field from an identification-only reference.

## 2. Shared offline cycle

Run this cycle once per platform using any of the three providers. Disable outbound network access for the app's native process, reopen an imported detail and check Sources, then exercise local search and manual creation. Try an online search and record the feedback. Reconnect and verify that the same query works. Restart the app and check the saved addition and destination. Use the automated cases for forced partial results, conflicts, cooldown, profile races, rollback and changed-source reconfirmation.

## 3. Record

For each import record the platform, query, selected provider ID, destination, observed fields and pass/fail. For any discrepancy include the visible feedback and whether local actions remained available. The acceptance gates for the three tracking issues have been met. Integration and L6.13 follow in the order defined by the [porting plan](l6-2b-porting-plan.md).
