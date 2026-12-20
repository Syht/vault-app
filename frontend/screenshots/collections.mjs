import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureCollections(browser, base, output) {
  for (const [platform, width, height, theme] of [
    ['windows', 1440, 960, 'dark'],
    ['android', 390, 844, 'dark'],
    ['compact', 320, 740, 'dark'],
    ['light', 390, 844, 'light'],
  ]) {
    const page = await browser.newPage({
      ...(width < 500 ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, { tracking: true, sagaReview: true });
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.language', 'fr');
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.theme', theme);
      }, theme);
      const capture = async (label, target) => {
        if (target) await target.scrollIntoViewIfNeeded();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
        assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'indigo');
        if (width >= 390 && theme === 'dark') {
          await page.mouse.move(0, 0);
          await page.screenshot({ path: join(output, platform + '-' + label + '.png') });
        }
      };
      await page.goto(base + 'collections?collectionsFixture=1');
      const collection = page.getByRole('link', { name: /À regarder avec des amis/ });
      await collection.waitFor();
      await capture('gestion');
      await collection.click();
      await page.getByRole('heading', { name: 'À regarder avec des amis' }).waitFor();
      const cards = page.locator('.catalog-card');
      await cards.first().waitFor();
      assert.equal(await cards.count(), 2);
      assert.equal(await page.getByLabel('Collection', { exact: true }).count(), 0);
      await capture('grille');
      await page.getByRole('button', { name: 'Vue en liste' }).click();
      await page.locator('.catalog-results:not(.grid)').waitFor();
      await capture('liste');

      await page.getByRole('button', { name: 'Gérer la collection' }).click();
      const management = page.getByRole('dialog', { name: 'Gérer la collection' });
      await management.waitFor();
      await capture('editeur', management);
      await management.getByRole('button', { name: 'Annuler' }).click();

      await page.getByRole('button', { name: 'Ajouter des œuvres', exact: true }).click();
      const picker = page.getByRole('dialog', { name: 'Ajouter des œuvres' });
      const picks = picker.getByRole('checkbox');
      await picks.first().waitFor();
      assert.equal(await picks.count(), 3);
      await picks.first().check();
      await picks.nth(1).check();
      const submit = picker.getByRole('button', { name: /Ajouter.*2/ });
      await submit.waitFor();
      await capture('ajout-groupe', picker);
      await submit.click();
      await picker.waitFor({ state: 'hidden' });
      await page.getByText('4 œuvres', { exact: true }).waitFor();

      const filters = page.getByRole('button', { name: /^Filtres/ });
      if (await filters.isVisible()) await filters.click();
      await page
        .getByLabel('Saga', { exact: true })
        .selectOption({ label: 'Les Chroniques des marées' });
      await page.waitForURL(/saga_id/);
      const dice = page.getByRole('button', { name: 'Choisir une œuvre au hasard' });
      await dice.click();
      await page.getByRole('link', { name: /Retour à la collection/ }).click();
      await page.waitForURL(/collections\/[^/?]+\?[^#]*saga_id/);
      assert.equal(
        await page.getByRole('button', { name: 'Vue en liste' }).getAttribute('aria-pressed'),
        'true',
      );

      const firstWork = page.getByRole('link', { name: /Les Archives des marées/ });
      await firstWork.click();
      const workCollections = page.getByRole('region', { name: 'Collections' });
      await workCollections.getByRole('link', { name: 'Mes films préférés' }).waitFor();
      assert.equal(await workCollections.getByRole('link').count(), 2);
      await capture('appartenances', workCollections);
      await workCollections
        .getByRole('button', { name: 'Ajouter à une collection', exact: true })
        .click();
      const association = page.getByRole('dialog', { name: 'Ajouter à une collection' });
      const search = association.getByRole('searchbox');
      await search.fill('  MES FILMS PRÉFÉRÉS ');
      assert.equal(await association.getByRole('button', { name: /Créer/ }).count(), 0);
      await search.fill('');
      await capture('association', association);
      await search.fill('À revoir');
      await association.getByRole('button', { name: /Créer.*À revoir/ }).click();
      await workCollections.getByRole('link', { name: 'À revoir' }).waitFor();

      await page.getByRole('link', { name: /Retour à la collection/ }).click();
      await page.getByRole('button', { name: /Retirer de cette collection.*Les Archives/ }).click();
      await firstWork.waitFor({ state: 'hidden' });
      await page.getByRole('link', { name: 'Retour aux collections' }).click();
      await page.getByRole('heading', { name: 'Collections', exact: true }).waitFor();
      await page.goto(base + 'library?collectionsFixture=1');
      if (await filters.isVisible()) await filters.click();
      await page
        .getByLabel('Collection', { exact: true })
        .selectOption({ label: 'Mes films préférés' });
      await page.waitForURL(/collection_id/);
      await page.getByText('1 œuvre', { exact: true }).waitFor();
      await capture('filtre');
      if (width === 320) {
        const rename = 'Une collection au nom particulièrement long ' + 'SansEspaces'.repeat(12);
        await page.goto(base + 'collections?collectionsFixture=1');
        await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
        await page.getByRole('button', { name: 'Gérer la collection' }).click();
        const editor = page.getByRole('dialog', { name: 'Gérer la collection' });
        await editor.getByRole('textbox').fill(rename);
        await editor.getByRole('button', { name: 'Enregistrer' }).click();
        await page.getByRole('heading', { name: rename }).waitFor();
        await capture('nom-long');
        const film = page.getByRole('link', { name: /Les Archives des marées/ });
        await film.click();
        await page
          .getByRole('region', { name: 'Collections' })
          .getByRole('link', { name: rename })
          .waitFor();
        await capture('pastille-longue');
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
    } finally {
      await page.close();
    }
  }
}
