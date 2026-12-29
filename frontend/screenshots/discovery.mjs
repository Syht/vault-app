import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureDiscovery(browser, base, output) {
  const covers = await makeCovers(browser);
  for (const [mode, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844],
    ['compact', 320, 740],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await page.addInitScript(initializeFixture, { discovery: true, covers });
        await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
        const capture = async (scene, fullPage = false) => {
          const layout = await page.evaluate(() => ({
            theme: document.documentElement.dataset.theme,
            width: document.documentElement.scrollWidth,
            unexpected: globalThis.fixtureUnexpected,
          }));
          assert.equal(layout.theme, theme);
          assert.ok(layout.width <= width, `Discovery overflow at ${mode} width`);
          assert.deepEqual(layout.unexpected, []);
          const path = `discovery-${scene}-${mode}-${theme}.png`;
          await page.screenshot({ path: join(output, path), fullPage });
          console.log(path);
        };

        await page.goto(base + 'catalog/new');
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune');
        await page.getByRole('button', { name: 'Create manually' }).click();
        await page.getByLabel('Publication status').selectOption('UPCOMING');
        const date = page.getByLabel('Publication date', { exact: true });
        await date.fill('2000');
        await date.blur();
        await page.getByText('The planned start is already past.').waitFor();
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        const comparison = page.getByRole('region', { name: 'Matching titles' });
        await comparison.getByText('Dune', { exact: true }).waitFor();
        await capture('manual-identity', true);
        await comparison.getByRole('button', { name: 'Use existing title' }).click();
        await page.getByRole('heading', { name: 'Dune', exact: true }).waitFor();

        await page.goto(base + 'catalog/00000000-0000-4000-8000-000000000105/edit');
        await page.getByLabel('Publication format').selectOption('ONE_SHOT');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        const removal = page.getByRole('region', { name: 'Confirm changes' });
        await removal.getByText('Chapters', { exact: true }).waitFor();
        await removal.getByText('Volumes', { exact: true }).waitFor();
        await capture('format-change', true);

        await page.goto(base + 'library');
        if (mode !== 'desktop') await page.getByRole('button', { name: /^Filters/ }).click();
        const genre = page.getByLabel('Genre filter');
        await genre.selectOption('ACTION');
        await page.waitForURL(/genre=ACTION/);
        assert.equal(await genre.inputValue(), 'ACTION');
        await capture('library-genre');

        await page.goto(base + 'dashboard');
        await page.getByRole('link', { name: 'Add a title' }).click();
        await page.getByRole('heading', { name: 'Add a title' }).waitFor();
        await page.getByRole('button', { name: 'Create manually' }).waitFor();
        const types = page.getByRole('radio').and(page.locator('[name="discovery-media-type"]'));
        assert.equal(await types.count(), 6);
        for (const type of await types.all()) {
          const box = await type.boundingBox();
          assert.deepEqual([box.width, box.height], [1, 1]);
        }
        assert.ok(
          (await page.getByRole('searchbox', { name: 'Title' }).boundingBox()).height >= 44,
        );
        assert.ok(await types.first().isChecked());
        await types.first().press('ArrowRight');
        assert.ok(await types.nth(1).isChecked());
        const focused = page.locator('.type-picker input:focus-visible:checked + span');
        assert.ok(await focused.isVisible());
        const outline = await focused.evaluate((label) => {
          const style = getComputedStyle(label);
          return [style.outlineWidth, style.outlineStyle, style.outlineColor];
        });
        assert.deepEqual(outline.slice(0, 2), ['2px', 'solid']);
        assert.notEqual(outline[2], 'rgba(0, 0, 0, 0)');
        await page.keyboard.press('ArrowLeft');
        assert.ok(await types.first().isChecked());
        if (mode !== 'desktop') {
          const columns = await page
            .locator('.type-picker')
            .evaluate((picker) => getComputedStyle(picker).gridTemplateColumns.split(' ').length);
          assert.equal(columns, 3);
          const actions = (await page.locator('.search-actions').boundingBox()).width;
          const search = (await page.getByRole('button', { name: 'Search online' }).boundingBox())
            .width;
          assert.ok(Math.abs(search - actions) < 1, 'Expected a full-width search button');
        }
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune');
        await page.getByRole('button', { name: 'Search online' }).click();
        const local = page.getByRole('region', { name: 'Local catalog' });
        const external = page.getByRole('region', { name: 'Open Library results' });
        await local.getByRole('button', { name: 'Add Dune to my library' }).waitFor();
        await external.getByRole('button', { name: /Dune Messiah/ }).waitFor();
        await external.getByText('Filter results').click();
        await external.getByLabel('Publication year').waitFor();
        await page.getByLabel('External providers', { exact: true }).waitFor();
        assert.equal(await page.locator('#discovery-provider').count(), 0);
        await capture('results');

        await external.getByRole('button', { name: /Dune Messiah/ }).click();
        await page.locator('.edition-panel select').selectOption('custom');
        await page.getByLabel('Open Library edition ID (optional)').waitFor();
        await page.locator('.edition-panel select').selectOption('OL27071040M');
        await capture('edition', true);
        await page.getByRole('button', { name: 'Preview title' }).click();
        await page.getByRole('heading', { name: 'Review Open Library title' }).waitFor();
        assert.equal(
          await page.getByRole('checkbox', { name: /Add to library/ }).isChecked(),
          true,
        );
        assert.equal(await page.getByText('Continue manually', { exact: true }).count(), 0);
        await page.getByLabel('Publication status').selectOption('COMPLETE');
        await capture('review', true);
        await page.getByRole('checkbox', { name: /Add to library/ }).scrollIntoViewIfNeeded();
        await capture('destination');
        await page.locator('summary').filter({ hasText: 'Open Library source values' }).click();
        await capture('original-values', true);

        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await page.getByRole('heading', { name: 'Dune Messiah' }).waitFor();
        await page.getByRole('region', { name: 'Sources' }).waitFor();
        await capture('sources', true);

        await page.goto(base + 'catalog/new');
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune');
        await page.getByRole('button', { name: 'Search online' }).click();
        await external.getByRole('button', { name: /Dune Frank Herbert/ }).click();
        await page.getByRole('button', { name: 'Preview title' }).click();
        await page.getByRole('heading', { name: 'Use existing title' }).waitFor();
        await page.locator('.import-target img').waitFor();
        await page
          .locator('.import-target')
          .getByText(/Frank Herbert/)
          .waitFor();
        assert.equal(await page.getByLabel('Publication status').count(), 0);
        await capture('reuse', true);

        await page.goto(base + 'library/new');
        await page.locator('.type-picker label').filter({ hasText: 'TV series' }).click();
        await page.getByRole('searchbox', { name: 'Title' }).fill('Breaking Bad');
        await page.getByRole('button', { name: 'Search online' }).click();
        const tvmaze = page.getByRole('region', { name: 'TVmaze results' });
        const breakingBad = tvmaze.getByRole('button', { name: /Breaking Bad.*2008/ });
        await breakingBad.waitFor();
        await local.getByText('No results found in the local catalog.').waitFor();
        await capture('tvmaze-results');

        await breakingBad.click();
        await page.getByRole('heading', { name: 'Review TVmaze title' }).waitFor();
        assert.equal(await page.locator('.edition-panel').count(), 0);
        assert.equal(await page.getByLabel('Episodes', { exact: true }).inputValue(), '62');
        assert.equal(
          await page.getByLabel('First aired', { exact: true }).inputValue(),
          '2008-01-20',
        );
        await page.locator('summary').filter({ hasText: 'TVmaze source values' }).click();
        await capture('tvmaze-review', true);

        await page.getByLabel('Episodes', { exact: true }).fill('61');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await page.getByRole('heading', { name: 'Breaking Bad' }).waitFor();
        const sources = page.getByRole('region', { name: 'Sources' });
        await sources.locator('summary').click();
        await sources.getByText(/Metadata provided by TVmaze/).waitFor();
        assert.equal(await sources.getByText('Edited in Vault').count(), 0);
        await sources.getByRole('button', { name: 'View source' }).click();
        await sources.getByRole('button', { name: 'View license' }).click();
        await page.waitForFunction(() => globalThis.fixtureExternalLinks.length === 2);
        const reference = { provider: 'tvmaze', namespace: 'show', external_id: '169' };
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureExternalLinks), [
          { reference, kind: 'source' },
          { reference, kind: 'license' },
        ]);
        await capture('tvmaze-sources', true);

        await page.goto(base + 'catalog/new');
        await page.locator('.type-picker label').filter({ hasText: 'TV series' }).click();
        await page.getByRole('searchbox', { name: 'Title' }).fill('The Simpsons');
        await page.getByRole('button', { name: 'Search online' }).click();
        await tvmaze.getByRole('button', { name: /The Simpsons/ }).click();
        await page.getByRole('heading', { name: 'Review TVmaze title' }).waitFor();
        assert.equal(await page.getByLabel('Episodes', { exact: true }).inputValue(), '');
        await page
          .getByText('Aired season and episode counts are unavailable for this preview.')
          .waitFor();
        await capture('tvmaze-review-without-counts', true);

        for (const [type, title, field, value] of [
          ['Film', 'Oldboy', 'directors', 'Park Chan-wook'],
          ['Anime', 'Frieren', 'source_material', 'MANGA'],
          ['Manga', 'Berserk', 'demographic', 'SEINEN'],
          ['Comics', 'La Foire aux immortels', 'writers', 'Enki Bilal'],
        ]) {
          await page.goto(base + 'library/new');
          await page
            .locator('.type-picker label')
            .filter({ hasText: type })
            .click({ timeout: 90000 });
          await page.getByRole('searchbox', { name: 'Title' }).fill(title);
          await page.getByRole('button', { name: 'Search online' }).click();
          const wikidata = page.getByRole('region', { name: 'Wikidata results' });
          const matches = wikidata.getByRole('button', { name: new RegExp(title, 'i') });
          await matches.first().waitFor();
          if (type === 'Film') {
            assert.equal(await matches.count(), 2);
            await wikidata
              .getByText('Some results could not be retrieved.', { exact: false })
              .waitFor();
            await local.getByText('No results found in the local catalog.').waitFor();
            await matches.first().scrollIntoViewIfNeeded();
            await matches.first().getByText('Illustrative cover · CC0-1.0').waitFor();
            await matches.first().locator('img[src^="blob:"]').waitFor();
            await matches.last().scrollIntoViewIfNeeded();
            await page.waitForFunction(
              () => typeof globalThis.fixtureFinishThumbnail === 'function',
            );
            await capture('wikidata-partial-results');
            await page.evaluate(() => (globalThis.fixtureHoldOnlineSearch = true));
            await page.getByRole('button', { name: 'Search online' }).click();
            await wikidata.getByText('Searching Wikidata…').waitFor();
            assert.equal(await matches.count(), 2);
            assert.equal(await matches.first().isEnabled(), true);
            await capture('wikidata-refresh-retained', true);
            await page.evaluate(() => globalThis.fixtureRejectOnlineSearch());
            await wikidata.getByText('Previous results are still available.').waitFor();
            assert.equal(await matches.count(), 2);
            assert.equal(await matches.first().isEnabled(), true);
            await capture('wikidata-cooldown-retained', true);
          }
          await matches.first().click();
          await page.getByRole('heading', { name: 'Review Wikidata title' }).waitFor();
          if (type === 'Film') {
            await page.locator('app-cover-editor img[src^="blob:"]').waitFor();
            assert.equal(await page.evaluate(() => globalThis.fixtureThumbnailReads), 1);
            await page.evaluate(() => globalThis.fixtureFinishThumbnail());
            const editor = page.locator('app-cover-editor');
            await editor.getByText('Illustrative cover · CC0-1.0').waitFor();
            const coverMenu = editor.getByRole('button', { name: 'Change cover' });
            await coverMenu.click();
            await editor.getByRole('button', { name: 'Choose a file' }).waitFor();
            await capture('provider-cover-menu');
            await coverMenu.press('Escape');
          }
          assert.equal(await page.locator('.edition-panel').count(), 0);
          const statusLabel =
            { Film: 'Release status', Anime: 'Airing status' }[type] ?? 'Publication status';
          assert.equal(await page.getByLabel(statusLabel).inputValue(), '');
          if (type === 'Manga') {
            const format = page.getByLabel('Publication format');
            assert.equal(await format.inputValue(), '');
            assert.equal(
              await page.getByRole('button', { name: 'Create', exact: true }).isEnabled(),
              false,
            );
            await format.selectOption('SERIES');
            await capture('wikidata-manga-review', true);
            await page.getByRole('button', { name: 'Create', exact: true }).click();
            await page.getByRole('region', { name: 'Sources' }).waitFor();
            continue;
          }
          if (field === 'directors' || field === 'writers') {
            await page
              .locator('app-contributor-input')
              .filter({ has: page.locator(`#field-${field}`) })
              .getByRole('button', { name: `Remove ${value}` })
              .waitFor();
          } else {
            assert.equal(await page.locator(`#field-${field}`).inputValue(), value);
          }
          if (type === 'Anime') {
            assert.equal(await page.getByLabel('Episodes', { exact: true }).inputValue(), '');
          }
          if (type === 'Comics') {
            assert.equal(
              await page.getByLabel('Publication date', { exact: true }).inputValue(),
              '1980',
            );
          }
          await capture(`wikidata-${type.toLowerCase()}-review`, true);
          if (type === 'Film') {
            const provenance = page.locator('.form-section.sources-disclosure');
            await provenance.locator('summary').click();
            await provenance
              .getByText('https://commons.wikimedia.org/wiki/File:Fixture.jpg')
              .waitFor();
            await page.getByRole('button', { name: 'Remove Park Chan-wook' }).click();
            const director = page.getByLabel('Director', { exact: true });
            await director.fill('Park Chan-Wook');
            await director.press('Enter');
          }
          await page.getByRole('button', { name: 'Create', exact: true }).click();
          const wikidataSources = page.getByRole('region', { name: 'Sources' });
          await wikidataSources.locator('summary').click();
          await wikidataSources.getByText(/Metadata provided by Wikidata · CC0 1.0/).waitFor();
          if (type === 'Film') {
            assert.deepEqual(await page.evaluate(() => globalThis.fixtureConfirmedCover), {
              token: 'provider-cover-fixture',
              scope: 'shared',
            });
            assert.equal(await wikidataSources.getByText('Edited in Vault').count(), 0);
            await wikidataSources.getByRole('button', { name: 'View license' }).click();
            await page.waitForFunction(() => globalThis.fixtureExternalLinks.length === 1);
            await page.mouse.move(0, 0);
            await capture('wikidata-sources', true);
          }
        }
        await page.goto(base + 'dashboard');
        if (mode !== 'desktop') await page.locator('.menu-toggle').click();
        await page.locator('#vault-navigation .settings-trigger').click();
        await page.locator('.settings-category[data-category="discovery"]').click();
        await page.getByRole('heading', { name: 'External providers' }).waitFor();
        await page.getByLabel('Metadata language').waitFor();
        await capture('provider-settings');
        await page.getByRole('heading', { name: 'API credentials' }).scrollIntoViewIfNeeded();
        await capture('provider-credentials');
        const configured = page.getByRole('group', { name: 'MyAnimeList', exact: true });
        assert.equal(await configured.getByLabel('API credential for MyAnimeList').count(), 0);
        await configured.getByRole('button', { name: 'Edit', exact: true }).click();
        await configured.getByLabel('API credential for MyAnimeList').waitFor();
        await configured.getByRole('button', { name: 'Cancel', exact: true }).click();
        await configured
          .getByLabel('API credential for MyAnimeList')
          .waitFor({ state: 'detached' });
        const tmdb = page.getByRole('group', { name: 'TMDB', exact: true });
        await tmdb.getByRole('button', { name: 'Test connection' }).click();
        await tmdb.getByText('Connection succeeded.').waitFor();
        await configured.getByRole('button', { name: 'Test connection' }).click();
        await configured
          .getByText('Could not connect. Check the credential and your network, then try again.')
          .waitFor();
        assert.equal(await configured.getByRole('status').count(), 1);
        assert.ok((await configured.getByRole('status').boundingBox()).height > 10);
        await configured.getByText('Configured', { exact: true }).waitFor();
        await tmdb.getByText('Connection succeeded.').waitFor();
        const remove = tmdb.getByRole('button', { name: 'Remove credential' });
        assert.equal(await remove.getAttribute('title'), 'Remove credential');
        assert.equal((await remove.textContent()).trim(), '');
        const test = tmdb.getByRole('button', { name: 'Test connection' });
        assert.equal(
          await test.evaluate((button) => getComputedStyle(button).borderTopWidth),
          '1px',
        );
        const testBox = await test.boundingBox();
        const statusBox = await tmdb.locator('.connection-slot').boundingBox();
        assert.ok(statusBox.x >= testBox.x + testBox.width);
        const metron = page.getByRole('group', { name: 'Metron', exact: true });
        const inputBox = await metron.getByLabel('API credential for Metron').boundingBox();
        const saveBox = await metron
          .getByRole('button', { name: 'Save', exact: true })
          .boundingBox();
        assert.ok(saveBox.x >= inputBox.x + inputBox.width);
        assert.ok(Math.abs(saveBox.y - inputBox.y) < 2);
        await page
          .getByRole('heading', { name: 'API credentials' })
          .evaluate((heading) => heading.scrollIntoView({ block: 'start' }));
        await capture('provider-credentials');
        await page.goto(base + 'dashboard');
        if (mode !== 'desktop') await page.locator('.menu-toggle').click();
        await page.locator('#vault-navigation .settings-trigger').click();
        await page.locator('.settings-category[data-category="about"]').click();
        await page.getByRole('img', { name: 'TMDB', exact: true }).waitFor();
        await page.getByText('This product uses the TMDB API', { exact: false }).waitFor();
        await capture('tmdb-attribution');
      } finally {
        await page.close();
      }
    }
  }
}
