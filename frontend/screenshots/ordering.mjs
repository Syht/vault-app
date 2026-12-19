import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureOrdering(browser, base, output) {
  const modalOnly = process.argv[3] === 'modal-only';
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
        await page.mouse.move(0, 0);
        const layout = await page.evaluate(() => {
          const root = document.documentElement;
          const modal = document.querySelector('.ordering-dialog');
          const actionsFit = Array.from(modal.querySelectorAll('.criterion-actions')).every(
            (row) => row.scrollWidth <= row.clientWidth,
          );
          const chipsFit = Array.from(document.querySelectorAll('.sort-chip')).every(
            (chip) =>
              chip.getBoundingClientRect().right <= innerWidth &&
              getComputedStyle(chip).whiteSpace === 'nowrap',
          );
          return {
            theme: root.dataset.theme,
            palette: root.dataset.palette,
            noOverflow: root.scrollWidth <= innerWidth,
            modalFits: !modal.open || (modal.scrollWidth <= modal.clientWidth && actionsFit),
            chipsFit,
          };
        });
        assert.deepEqual(layout, {
          theme,
          palette: 'indigo',
          noOverflow: true,
          modalFits: true,
          chipsFit: true,
        });
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        assert.deepEqual(failures, []);
        if (!modalOnly || (state === 'dialog' && theme === 'dark')) {
          await page.screenshot({ path: join(output, `${label}-${theme}-${state}.png`) });
        }
      };
      const view = mobile ? 'library' : 'catalog';
      const otherView = mobile ? 'catalog' : 'library';
      await page.goto(base + view);
      const sort = page.getByRole('button', { name: 'Trier', exact: true });
      const open = async () => {
        await page.locator('.sort-button:enabled').waitFor();
        if (mobile) await sort.tap();
        else {
          await page.keyboard.press('Tab');
          await sort.focus();
          const focusRing = await sort.evaluate((button) => {
            const style = getComputedStyle(button);
            return button.matches(':focus-visible') && parseFloat(style.outlineWidth) > 0;
          });
          assert.ok(focusRing, 'The keyboard opener retains a visible focus ring');
          await sort.press('Enter');
        }
      };
      const direction = (container, criterion, order) =>
        container.getByRole('button', {
          name: `${criterion} · ${order} · Inverser le sens`,
          exact: true,
        });
      const activate = (button) => (mobile ? button.tap() : button.press('Enter'));
      const dialog = page.getByRole('dialog');
      const summary = page.getByRole('group', { name: 'Critères de tri actifs' });
      await sort.waitFor();
      const sortPosition = await sort.boundingBox();
      const viewPosition = await page.locator('.view-picker').boundingBox();
      const countPosition = await page.locator('.catalog-count').boundingBox();
      assert.equal(
        sortPosition.y + sortPosition.height / 2,
        viewPosition.y + viewPosition.height / 2,
      );
      assert.ok(countPosition.x < sortPosition.x && sortPosition.x < viewPosition.x);
      assert.equal(
        await page.locator('.search-field input').getAttribute('placeholder'),
        mobile ? 'Rechercher…' : 'Rechercher des œuvres…',
      );
      if (width === 320) {
        const heading = await page.locator('.catalog-heading h1').boundingBox();
        const addWork = await page.locator('.catalog-heading a').boundingBox();
        assert.ok(addWork.y >= heading.y + heading.height);
      }
      assert.equal(await summary.count(), 0);
      if (theme === 'dark') await capture('default');

      await open();
      const add = dialog.getByLabel('Ajouter un critère');
      const chevron = await add.evaluate((el) => getComputedStyle(el).backgroundImage);
      assert.ok(chevron.includes(`select-chevron-${theme}.svg`));
      if (mobile) {
        assert.equal(
          await page
            .locator('.sort-button')
            .evaluate((el) => getComputedStyle(el).webkitTapHighlightColor),
          'rgba(0, 0, 0, 0)',
        );
      }
      await add.selectOption('release_date');
      await add.selectOption('shared_mean_rating');
      await add.selectOption('title');
      const moveUp = dialog.getByRole('button', { name: 'Monter · Note moyenne partagée' });
      await activate(moveUp);
      await moveUp.and(page.locator(':disabled')).waitFor();
      assert.match(await dialog.locator('li').first().innerText(), /Note moyenne partagée/);
      const toDescending = direction(dialog, 'Note moyenne partagée', 'Croissant');
      assert.equal((await toDescending.innerText()).trim(), '');
      if (mobile) {
        assert.equal(
          await toDescending.evaluate((el) => getComputedStyle(el).webkitTapHighlightColor),
          'rgba(0, 0, 0, 0)',
        );
      }
      await activate(toDescending);
      await direction(dialog, 'Note moyenne partagée', 'Décroissant').waitFor();
      const positions = await dialog.locator('.criterion-row').evaluateAll((rows) =>
        rows.map((row) => {
          const arrow = row.querySelector('.direction').getBoundingClientRect();
          const label = row.querySelector('.criterion-label').getBoundingClientRect();
          const actions = row.querySelector('.criterion-actions').getBoundingClientRect();
          return (
            arrow.right <= label.left &&
            arrow.top < label.bottom &&
            label.top < arrow.bottom &&
            (label.right <= actions.left || label.bottom <= actions.top) &&
            actions.right <= row.getBoundingClientRect().right
          );
        }),
      );
      assert.deepEqual(positions, [true, true, true]);
      assert.deepEqual(await saved(), []);
      await capture('dialog');
      const removeDraft = dialog.getByRole('button', { name: 'Supprimer · Titre', exact: true });
      await removeDraft.click();
      await removeDraft.waitFor({ state: 'detached' });
      assert.equal(await dialog.locator('li').count(), 2);
      await dialog.getByRole('button', { name: 'Annuler', exact: true }).click();
      assert.deepEqual(await saved(), []);

      await open();
      await add.selectOption('shared_mean_rating');
      await add.selectOption('release_date');
      await add.selectOption('title');
      await activate(direction(dialog, 'Note moyenne partagée', 'Croissant'));
      await dialog.getByRole('button', { name: 'Appliquer', exact: true }).click();
      const quick = direction(summary, 'Note moyenne partagée', 'Décroissant');
      await quick.waitFor();
      assert.equal(await summary.getByText('Note moyenne', { exact: true }).count(), 1);
      assert.equal(await summary.getByText('Publication / sortie', { exact: true }).count(), 1);
      assert.equal(await summary.getByRole('button', { name: 'Réinitialiser' }).count(), 0);
      assert.deepEqual(await sort.boundingBox(), sortPosition);
      await capture('active');
      await activate(quick);
      await direction(summary, 'Note moyenne partagée', 'Croissant').waitFor();
      const remove = summary.getByRole('button', { name: 'Supprimer · Titre', exact: true });
      await activate(remove);
      await remove.waitFor({ state: 'detached' });
      await page.reload();
      await direction(summary, 'Note moyenne partagée', 'Croissant').waitFor();
      await page.goto(base + otherView);
      await page.locator('.sort-button:enabled').waitFor();
      assert.equal(await summary.count(), 0);

      await page.goto(base + view + '?media_type=BOOK');
      await open();
      await dialog.getByRole('button', { name: 'Réinitialiser', exact: true }).click();
      assert.equal((await saved())[0].length, 2);
      await add.selectOption('book_page_count');
      await dialog.getByRole('button', { name: 'Appliquer', exact: true }).click();
      await direction(summary, 'Nombre de pages', 'Croissant').waitFor();
      await page.goto(base + view);
      await page.locator('.sort-button:enabled').waitFor();
      assert.equal(await summary.count(), 0);
      await open();
      await dialog.getByText('Inactif avec ce filtre').waitFor();
      await dialog.getByRole('button', { name: 'Réinitialiser', exact: true }).click();
      assert.equal((await saved())[0].length, 1);
      await dialog.getByRole('button', { name: 'Appliquer', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(await saved(), [[]]);
    } finally {
      await page.close();
    }
  }
}
