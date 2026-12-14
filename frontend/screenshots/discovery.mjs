import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureDiscovery(browser, base, output) {
  for (const [mode, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await page.addInitScript(initializeFixture, { discovery: true });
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

        await page.goto(base + 'dashboard');
        await page.getByRole('link', { name: 'Add a work' }).click();
        await page.getByRole('heading', { name: 'Add a work' }).waitFor();
        await page.getByRole('button', { name: 'Create manually' }).waitFor();
        if (mode === 'mobile') {
          const columns = await page
            .locator('.type-picker')
            .evaluate((picker) => getComputedStyle(picker).gridTemplateColumns.split(' ').length);
          assert.equal(columns, 3);
          const actions = (await page.locator('.search-actions').boundingBox()).width;
          const search = (
            await page.getByRole('button', { name: 'Search Open Library' }).boundingBox()
          ).width;
          assert.ok(Math.abs(search - actions) < 1, 'Expected a full-width search button');
        }
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune');
        await page.getByRole('button', { name: 'Search Open Library' }).click();
        const local = page.getByRole('region', { name: 'Local catalog' });
        const external = page.getByRole('region', { name: 'Open Library results' });
        await local.getByRole('button', { name: 'Add Dune to my library' }).waitFor();
        await external.getByRole('button', { name: /Dune Messiah/ }).waitFor();
        await capture('results');

        await external.getByRole('button', { name: /Dune Messiah/ }).click();
        await page.locator('.edition-panel select').selectOption('custom');
        await page.getByLabel('Open Library edition ID (optional)').waitFor();
        await page.locator('.edition-panel select').selectOption('OL27071040M');
        await capture('edition', true);
        await page.getByRole('button', { name: 'Preview work' }).click();
        await page.getByRole('heading', { name: 'Review Open Library work' }).waitFor();
        await page.getByLabel('Publication status').selectOption('COMPLETE');
        await capture('review', true);
        await page.locator('summary').filter({ hasText: 'Open Library source values' }).click();
        await capture('original-values', true);

        await page.getByRole('button', { name: 'Confirm and add' }).click();
        await page.getByRole('heading', { name: 'Dune Messiah' }).waitFor();
        await page.getByRole('region', { name: 'Sources' }).waitFor();
        await capture('sources', true);

        await page.goto(base + 'catalog/new');
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune');
        await page.getByRole('button', { name: 'Search Open Library' }).click();
        await external.getByRole('button', { name: /Dune Frank Herbert/ }).click();
        await page.getByRole('button', { name: 'Preview work' }).click();
        await page.getByRole('heading', { name: 'Reuse catalog work' }).waitFor();
        assert.equal(await page.getByLabel('Publication status').count(), 0);
        await capture('reuse', true);
      } finally {
        await page.close();
      }
    }
  }
}
