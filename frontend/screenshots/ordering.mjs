import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureOrdering(browser, base, output) {
  for (const [label, width, height, theme] of [
    ['windows', 1440, 960, 'dark'],
    ['android', 390, 844, 'dark'],
    ['android-compact', 320, 740, 'light'],
  ]) {
    const mobile = width < 500;
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      reducedMotion: 'reduce',
    });
    try {
      await page.addInitScript(initializeFixture, {});
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.language', 'fr');
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.theme', theme);
      }, theme);
      const failures = [];
      page.on('pageerror', (error) => failures.push(error.message));
      const saved = () =>
        page.evaluate(() =>
          Object.keys(localStorage)
            .filter((key) => key.startsWith('vault.fixture.ordering.'))
            .map((key) => JSON.parse(localStorage.getItem(key))),
        );
      const capture = async (state) => {
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        assert.equal(await page.locator('html').getAttribute('data-palette'), 'indigo');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const dialogOverflow = await page
          .locator('app-catalog-ordering dialog')
          .evaluate((dialog) => dialog.open && dialog.scrollWidth > dialog.clientWidth);
        assert.equal(dialogOverflow, false);
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        assert.deepEqual(failures, []);
        await page.screenshot({ path: join(output, `${label}-${theme}-${state}.png`) });
      };
      const view = mobile ? 'library' : 'catalog';
      const otherView = mobile ? 'catalog' : 'library';
      await page.goto(base + view);
      const sort = page.getByRole('button', { name: 'Trier', exact: true });
      const open = () => (mobile ? sort.tap() : sort.press('Enter'));
      const dialog = page.getByRole('dialog');
      const summary = page.getByRole('group', { name: 'Critères de tri actifs' });
      await sort.waitFor();
      if (theme === 'dark') await capture('default');
      await open();
      const add = dialog.getByLabel('Ajouter un critère');
      await add.selectOption('release_date');
      await add.selectOption('shared_mean_rating');
      await add.selectOption('title');
      await dialog.getByRole('button', { name: 'Monter · Note moyenne partagée' }).press('Enter');
      await dialog.getByRole('button', { name: 'Note moyenne partagée · Croissant' }).click();
      assert.deepEqual(await saved(), []);
      await capture('dialog');
      await dialog.getByRole('button', { name: 'Annuler', exact: true }).click();
      assert.deepEqual(await saved(), []);
      await open();
      await add.selectOption('shared_mean_rating');
      await add.selectOption('release_date');
      await add.selectOption('title');
      const direction = dialog.getByRole('button', { name: 'Note moyenne partagée · Croissant' });
      await direction.click();
      await dialog.getByRole('button', { name: 'Appliquer', exact: true }).click();
      await summary.getByRole('button', { name: 'Note moyenne partagée · Décroissant' }).waitFor();
      await capture('active');
      const quick = summary.getByRole('button', { name: 'Note moyenne partagée · Décroissant' });
      if (mobile) await quick.tap();
      else await quick.press('Enter');
      await summary.getByRole('button', { name: 'Note moyenne partagée · Croissant' }).waitFor();
      await summary.getByRole('button', { name: 'Supprimer · Titre' }).click();
      await summary
        .getByRole('button', { name: 'Supprimer · Titre' })
        .waitFor({ state: 'detached' });
      await page.reload();
      await summary.getByRole('button', { name: 'Note moyenne partagée · Croissant' }).waitFor();
      await page.goto(base + otherView);
      await sort.waitFor();
      assert.equal(await summary.count(), 0);
      await page.goto(base + view + '?media_type=BOOK');
      await open();
      await add.selectOption('book_page_count');
      await dialog.getByRole('button', { name: 'Appliquer', exact: true }).click();
      await summary.getByRole('button', { name: 'Pages · Croissant' }).waitFor();
      await page.goto(base + view);
      await summary
        .getByRole('button', { name: 'Pages · Croissant' })
        .waitFor({ state: 'detached' });
      await open();
      await dialog.getByText('Inactif avec ce filtre').waitFor();
      await dialog.getByRole('button', { name: 'Annuler', exact: true }).click();
      await summary.getByRole('button', { name: 'Réinitialiser' }).click();
      await summary.waitFor({ state: 'detached' });
      assert.deepEqual(await saved(), [[]]);
    } finally {
      await page.close();
    }
  }
}
