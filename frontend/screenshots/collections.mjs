import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureCollections(browser, base, output) {
  const polish = process.argv[3] === 'polish';
  const refreshed = new Set(['grille', 'liste', 'editeur', 'appartenances']);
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
      await page.addInitScript(initializeFixture, {
        tracking: true,
        sagaReview: true,
        collectionPolish: polish,
      });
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
        if (
          width >= 390 &&
          theme === 'dark' &&
          (!polish || refreshed.has(label) || (platform === 'windows' && label === 'filtre'))
        ) {
          await page.mouse.move(0, 0);
          await page.screenshot({ path: join(output, platform + '-' + label + '.png') });
        }
      };
      await page.goto(base + 'collections?collectionsFixture=1');
      const collection = page.getByRole('link', { name: /À regarder avec des amis/ });
      await collection.waitFor();
      if (!polish) await capture('gestion');
      await collection.click();
      await page.getByRole('heading', { name: 'À regarder avec des amis' }).waitFor();
      const cards = page.locator('.catalog-card');
      await cards.first().waitFor();
      assert.equal(await cards.count(), 2);
      assert.equal(await page.getByLabel('Collection', { exact: true }).count(), 0);
      const remove = page.getByRole('button', {
        name: /Retirer de cette collection.*Les Archives/,
      });
      const assertRemoval = async () => {
        await remove.waitFor();
        const box = await remove.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44);
        assert.equal(await remove.getAttribute('title'), 'Retirer de cette collection');
        assert.equal(await remove.locator('path').getAttribute('d'), 'M5 12h14');
        await assertDanger(remove);
      };
      const assertDanger = async (control) => {
        const color = await control.evaluate((element) => {
          const reference = document.createElement('span');
          reference.style.color = 'var(--danger-text)';
          element.append(reference);
          const matches = getComputedStyle(element).color === getComputedStyle(reference).color;
          reference.remove();
          return matches;
        });
        assert.equal(color, true);
      };
      if (polish) {
        const placeholder = width < 500 ? 'Rechercher…' : 'Rechercher dans cette collection…';
        assert.equal(
          await page.locator('.catalog-filters input').getAttribute('placeholder'),
          placeholder,
        );
        await assertRemoval();
      }
      await capture('grille');
      await page.getByRole('button', { name: 'Vue en liste' }).click();
      await page.locator('.catalog-results:not(.grid)').waitFor();
      if (polish) await assertRemoval();
      await capture('liste');

      await page.getByRole('button', { name: 'Gérer la collection' }).click();
      const management = page.getByRole('dialog', { name: 'Gérer la collection' });
      await management.waitFor();
      if (polish) {
        const trash = management.getByRole('button', { name: 'Supprimer la collection' });
        const cancel = management.getByRole('button', { name: 'Annuler' });
        const save = management.getByRole('button', { name: 'Enregistrer' });
        await assertDanger(trash);
        assert.equal(await trash.getAttribute('title'), 'Supprimer la collection');
        const [left, middle, right] = await Promise.all([
          trash.boundingBox(),
          cancel.boundingBox(),
          save.boundingBox(),
        ]);
        assert.ok(left.x < middle.x && middle.x < right.x);
        assert.equal(left.y + left.height / 2, right.y + right.height / 2);
        await capture('editeur', management);
        await trash.click();
        const confirmation = page.getByRole('dialog', { name: 'Supprimer la collection' });
        await confirmation.getByRole('button', { name: 'Supprimer la collection' }).waitFor();
        await confirmation.getByRole('button', { name: 'Annuler' }).click();
      } else {
        await capture('editeur', management);
      }
      await management.getByRole('button', { name: 'Annuler' }).click();

      if (polish) {
        await page.getByRole('link', { name: /Les Archives des marées/ }).click();
        const panel = page.getByRole('region', { name: 'Mon suivi' });
        const memberships = panel.getByRole('region', { name: 'Collections' });
        const comment = panel.getByRole('region', { name: 'Mon commentaire' });
        await memberships.getByRole('link', { name: 'Mes films préférés' }).waitFor();
        await comment.getByText('Une excellente découverte, à revoir avec des amis.').waitFor();
        assert.equal(await memberships.getByRole('link').count(), 2);
        const [ratingBox, membershipBox, commentBox] = await Promise.all([
          panel.getByRole('heading', { name: 'Ma note' }).boundingBox(),
          memberships.boundingBox(),
          comment.boundingBox(),
        ]);
        assert.ok(
          ratingBox.y < membershipBox.y && membershipBox.y + membershipBox.height < commentBox.y,
        );
        assert.equal(
          await memberships
            .getByRole('button', { name: /Retirer/ })
            .first()
            .locator('path')
            .getAttribute('d'),
          'm6 6 12 12M18 6 6 18',
        );
        await capture('appartenances', comment);
        await page.getByRole('link', { name: /Retour à la collection/ }).click();
        await remove.click();
        await page
          .getByRole('link', { name: /Les Archives des marées/ })
          .waitFor({ state: 'hidden' });
        assert.equal(await page.getByRole('dialog').count(), 0);

        await page.goto(base + 'library?collectionsFixture=1');
        const collectionFilter = page.getByLabel('Collection', { exact: true });
        const filters = page.getByRole('button', { name: /^Filtres/ });
        if (width < 500) await filters.click();
        await collectionFilter.waitFor();
        if (width === 1440) {
          assert.equal(
            await page.locator('.catalog-filters input').getAttribute('placeholder'),
            'Rechercher dans ma bibliothèque…',
          );
          assert.deepEqual(
            await page
              .locator('.named-filter-select')
              .evaluateAll((selects) =>
                selects.map((select) => getComputedStyle(select).textOverflow),
              ),
            ['ellipsis', 'ellipsis'],
          );
          const defaults = await page.locator('.catalog-filters select').evaluateAll((selects) => {
            const canvas = document.createElement('canvas').getContext('2d');
            return selects.map((select) => {
              const style = getComputedStyle(select);
              canvas.font = style.font;
              const label = select.options[0].label;
              const available =
                select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
              return { label, fits: canvas.measureText(label).width <= available };
            });
          });
          assert.equal(defaults.length, 5);
          assert.ok(
            defaults.every(({ fits }) => fits),
            JSON.stringify(defaults),
          );
        }
        await collectionFilter.selectOption({ label: 'Mes films préférés' });
        await page.getByText('1 œuvre', { exact: true }).waitFor();
        await capture('filtre');
        assert.deepEqual(errors, []);
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        continue;
      }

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
