import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureSagas(browser, base, output) {
  const covers = await makeCovers(browser, true);
  const finalReview = process.argv[3] === 'final-review';
  const viewports = [
    ['windows', 1440, 960, 'dark'],
    ['android', 390, 844, 'dark'],
    ['compact', 320, 740, 'dark'],
    ['light', 390, 844, 'light'],
  ];
  for (const [label, width, height, theme] of finalReview ? viewports.slice(0, 3) : viewports) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, { sagaReview: true, covers });
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.language', 'fr');
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.theme', theme);
      }, theme);
      const capture = async (state) => {
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(0, 0);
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
          theme,
          palette: 'indigo',
          horizontalFit: true,
          dialogFit: true,
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        const refreshed =
          state === 'fiche' ||
          (width === 1440 && state === 'catalogue') ||
          (width === 390 && ['consultation', 'association'].includes(state));
        if (width > 320 && theme === 'dark' && (!finalReview || refreshed))
          await page.screenshot({
            path: join(output, `${label}-${state}.png`),
            fullPage: state === 'fiche',
          });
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
      assert.equal(await sagaFilter.getAttribute('title'), 'Les Chroniques des marées');
      if (finalReview) {
        assert.equal(
          await sagaFilter.evaluate((select) => getComputedStyle(select).textOverflow),
          'ellipsis',
        );
      }
      await capture('catalogue');

      await entry.click();
      const saga = page.getByRole('link', { name: /Les Chroniques des marées/ });
      await saga.waitFor();
      if (!finalReview) {
        await page.getByRole('button', { name: 'Créer une saga' }).click();
        await page
          .getByRole('dialog')
          .getByRole('textbox', { name: 'Nom' })
          .fill('Veilleurs du large');
        await page
          .getByRole('dialog')
          .getByText(/portent déjà ce nom/)
          .waitFor();
        await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
        await capture('gestion');
      }
      await saga.click();
      await page.getByRole('heading', { name: 'Les Chroniques des marées' }).waitFor();
      assert.equal(await page.locator('.work-link').count(), 4);
      if (finalReview && width <= 390) {
        const header = page.locator('.saga-detail-heading');
        const title = await header.locator('h1').boundingBox();
        const count = await header.locator('.muted').boundingBox();
        const actions = await header.locator('.dialog-actions').boundingBox();
        const bounds = await header.boundingBox();
        assert.ok(title.width >= bounds.width - 1);
        assert.ok(title.y + title.height <= actions.y);
        assert.ok(Math.abs(count.y + count.height / 2 - actions.y - actions.height / 2) <= 1);
        assert.ok(Math.abs(actions.x + actions.width - bounds.x - bounds.width) <= 1);
      }
      await capture('consultation');
      if (!finalReview) {
        await page.getByRole('button', { name: 'Modifier la saga' }).click();
        await page
          .getByRole('heading', { name: 'Les Chroniques des marées' })
          .waitFor({ state: 'hidden' });
        assert.equal(
          await page.getByRole('textbox', { name: 'Nom' }).inputValue(),
          'Les Chroniques des marées',
        );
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
        assert.equal(await picker.getByRole('button', { name: 'Ajouter (0)' }).isDisabled(), true);
        await picker.getByRole('checkbox', { name: /Horizon/ }).check();
        const workSearch = picker.getByRole('searchbox');
        await workSearch.fill('Jardin');
        await picker.getByRole('checkbox', { name: /Jardin/ }).waitFor();
        await workSearch.fill('');
        await picker.getByRole('checkbox', { name: /Horizon/ }).waitFor();
        assert.equal(await picker.getByRole('checkbox', { name: /Horizon/ }).isChecked(), true);
        assert.equal(await picker.getByRole('button', { name: 'Ajouter (1)' }).isEnabled(), true);
        assert.equal(await picker.getByRole('checkbox', { name: /Archives/ }).count(), 0);
        await capture('selecteur');
        await picker.getByRole('button', { name: 'Annuler' }).click();
      }

      await page.getByRole('link', { name: /La Carte des rivages/ }).click();
      await page.getByRole('link', { name: 'Les Cartographes de l’inconnu' }).waitFor();
      assert.equal(await page.locator('.detail-section .work-saga-list li').count(), 2);
      assert.equal(await page.locator('.catalog-detail .work-sagas').count(), 1);
      if (finalReview) {
        const sagaTitle = page.getByRole('heading', { name: 'Sagas', exact: true });
        const genresTitle = page.getByRole('heading', { name: 'Genres', exact: true });
        const typography = (heading) =>
          heading.evaluate((node) => {
            const { fontSize, fontWeight } = getComputedStyle(node);
            return { fontSize, fontWeight };
          });
        assert.deepEqual(await typography(sagaTitle), await typography(genresTitle));
        const remove = await page.locator('.work-saga-list li button').first().boundingBox();
        if (await page.locator('.work-saga-list .saga-row').count()) {
          assert.ok(remove.width >= 44 && remove.height >= 44);
        } else {
          assert.ok(remove.width >= 24 && remove.height >= 24 && remove.height <= 32);
        }
      }
      assert.equal(
        await page
          .locator('.work-sagas')
          .evaluate(
            (section) =>
              section.previousElementSibling?.tagName === 'DL' &&
              section.parentElement?.nextElementSibling
                ?.querySelector('h2')
                ?.textContent?.trim() === 'Genres',
          ),
        true,
      );
      await capture('fiche');
      await page.getByRole('button', { name: 'Associer une saga' }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Les Mondes de verre/ })
        .waitFor();
      const association = page.getByRole('dialog');
      assert.equal(await association.locator('input').count(), 1);
      const sagaName = association.getByRole('searchbox');
      if (finalReview) {
        assert.equal(await sagaName.getAttribute('placeholder'), 'Rechercher ou créer une saga…');
        await sagaName.fill('Les Traversées du levant');
        const create = association.getByRole('button', {
          name: 'Créer « Les Traversées du levant »',
        });
        await create.waitFor();
        assert.equal(await association.getByText(/portent déjà ce nom/).count(), 0);
        await capture('association');
        await create.click();
        await association.waitFor({ state: 'hidden' });
        await page
          .locator('.work-saga-list li')
          .getByRole('link', { name: 'Les Traversées du levant' })
          .waitFor();
        assert.equal(await page.locator('.work-saga-list li').count(), 3);

        await page.getByRole('button', { name: 'Associer une saga' }).click();
        await sagaName.fill('Veilleurs du large');
        await association.getByText(/portent déjà ce nom/).waitFor();
        const reuse = association.getByRole('button', { name: /Veilleurs du large.*0 œuvre/ });
        await reuse.waitFor();
        await association.getByRole('button', { name: 'Créer « Veilleurs du large »' }).click();
        await association.waitFor({ state: 'hidden' });
        const createdHomonym = page
          .locator('.work-saga-list li')
          .getByRole('link', { name: 'Veilleurs du large' });
        await createdHomonym.waitFor();
        assert.equal(await page.locator('.work-saga-list li').count(), 4);
        await createdHomonym.click();
        await page.getByRole('heading', { name: 'Veilleurs du large' }).waitFor();
        await page.locator('.work-link').getByText('La Carte des rivages lointains').waitFor();
        await page.getByRole('link', { name: 'Retour' }).click();
        const homonyms = page.getByRole('link', { name: /^Veilleurs du large/ });
        await homonyms.last().waitFor();
        assert.equal(await homonyms.count(), 2);
        continue;
      }
      await capture('association');
      await sagaName.fill('Veilleurs du large');
      await association.getByText(/portent déjà ce nom/).waitFor();
      await sagaName.fill('Une nouvelle saga');
      assert.equal(
        await association.getByRole('button', { name: 'Créer « Une nouvelle saga »' }).count(),
        1,
      );
      await association.getByRole('button', { name: 'Annuler' }).click();
      assert.equal(await page.locator('.work-saga-list li').count(), 2);
    } finally {
      await page.close();
    }
  }
}
