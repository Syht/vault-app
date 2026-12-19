import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureSagas(browser, base, output) {
  const covers = await makeCovers(browser, true);
  for (const [label, width, height] of [
    ['windows', 1440, 960],
    ['android', 390, 844],
    ['compact', 320, 740],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, { sagaReview: true, covers });
      await page.addInitScript(() => {
        localStorage.setItem('vault.language', 'fr');
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.theme', 'dark');
      });
      const capture = async (state) => {
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          palette: document.documentElement.dataset.palette,
          horizontalFit: document.documentElement.scrollWidth <= innerWidth,
          dialogFit: [...document.querySelectorAll('dialog[open]')].every(
            (dialog) =>
              dialog.scrollWidth <= dialog.clientWidth &&
              dialog.getBoundingClientRect().right <= innerWidth,
          ),
        }));
        assert.deepEqual(layout, {
          theme: 'dark',
          palette: 'indigo',
          horizontalFit: true,
          dialogFit: true,
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        if (width > 320) await page.screenshot({ path: join(output, `${label}-${state}.png`) });
      };

      await page.goto(base + 'catalog');
      const entry = page.getByRole('link', { name: 'Sagas', exact: true });
      await entry.waitFor();
      const filters = page.getByRole('button', { name: /^Filtres/ });
      if (await filters.isVisible()) await filters.click();
      const sagaFilter = page.getByLabel('Saga', { exact: true });
      await sagaFilter.selectOption({ label: 'Les Chroniques des marées' });
      await page.waitForURL(/saga_id=/);
      await page.getByText('4 œuvres', { exact: true }).waitFor();
      await capture('catalogue');

      await entry.click();
      const saga = page.getByRole('link', { name: /Les Chroniques des marées/ });
      await saga.waitFor();
      await capture('gestion');
      await saga.click();
      await page.getByRole('heading', { name: 'Les Chroniques des marées' }).waitFor();
      assert.equal(await page.locator('.work-link').count(), 4);
      await capture('consultation');
      await page.getByRole('button', { name: 'Modifier la saga' }).click();
      const move = page.getByRole('button', { name: /Descendre · La Carte/ });
      await move.click();
      await page
        .locator('.work-link')
        .first()
        .filter({ hasText: /Archives/ })
        .waitFor();
      await capture('edition');
      await page.getByRole('button', { name: 'Annuler', exact: true }).click();

      await page.getByRole('button', { name: 'Ajouter une œuvre' }).click();
      const picker = page.getByRole('dialog');
      await picker.getByRole('checkbox', { name: /Horizon/ }).check();
      assert.equal(await picker.getByRole('checkbox', { name: /Archives/ }).count(), 0);
      await capture('selecteur');
      await picker.getByRole('button', { name: 'Annuler' }).click();

      await page.getByRole('link', { name: /La Carte des rivages/ }).click();
      await page.getByRole('link', { name: 'Les Cartographes de l’inconnu' }).waitFor();
      await capture('fiche');
      await page.getByRole('button', { name: 'Associer une saga' }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Les Mondes de verre/ })
        .waitFor();
      await capture('association');
    } finally {
      await page.close();
    }
  }
}
