import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureComments(browser, base, output) {
  const polish = process.argv[3] === 'polish';
  const geometry = (panel) =>
    panel.evaluate((section) => {
      const top = section.getBoundingClientRect().top;
      return [
        '.comment-heading',
        '#tracking-status',
        '.tracking-position fieldset',
        '.tracking-rating',
      ].map((selector) => {
        const rect = section.querySelector(selector)?.getBoundingClientRect();
        return rect ? rect.top - top : null;
      });
    });
  const focusOutline = (control) =>
    control.evaluate((element) => {
      if (document.activeElement !== element || !element.matches(':focus-visible')) {
        throw new Error('Expected visible keyboard focus');
      }
      const { outlineColor, outlineWidth, outlineStyle, outlineOffset } = getComputedStyle(element);
      return { outlineColor, outlineWidth, outlineStyle, outlineOffset };
    });
  const long = [
    'Une excellente découverte. L’univers est particulièrement bien construit, la mise en scène réussie et les personnages sont développés avec beaucoup de soin.',
    'Le dernier tiers est un peu lent, mais la conclusion reste mémorable.',
    'UnMotSansEspaces'.repeat(16) + ' <img src=x onerror=alert(1)>',
  ].join('\n\n');
  for (const [platform, width, height, theme] of [
    ['windows', 1440, 960, 'dark'],
    ['android', 390, 844, 'dark'],
    ['compact', 320, 740, 'dark'],
    ['clair', 390, 844, 'light'],
  ]) {
    if (polish && width === 320) continue;
    const short =
      width === 320
        ? 'Une ambiance exceptionnelle.\n\nUne fin mémorable.'
        : 'Une ambiance exceptionnelle et des personnages très attachants.\n\nLa conclusion reste mémorable.';
    const page = await browser.newPage({
      ...(width < 500 ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, { tracking: true });
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.language', 'fr');
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.theme', theme);
      }, theme);
      await page.goto(base + 'library');
      await page.getByRole('link', { name: /A Map of Distant Shores/ }).click();
      const panel = page.getByRole('region', { name: 'Mon suivi' });
      const add = panel.getByRole('button', { name: 'Ajouter un commentaire' });
      const edit = panel.getByRole('button', { name: 'Modifier le commentaire' });
      const comment = panel.getByRole('region', { name: 'Mon commentaire' });
      const dialog = page.getByRole('dialog', { name: 'Mon commentaire' });
      const field = dialog.getByRole('textbox');
      const save = dialog.getByRole('button', { name: 'Enregistrer' });
      const clip = async (label, target = panel) => {
        await target.scrollIntoViewIfNeeded();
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
          (!polish || platform === 'android' || label === 'modale')
        ) {
          await page.mouse.move(0, 0);
          await page.screenshot({ path: join(output, platform + '-' + label + '.png') });
        }
      };
      await add.waitFor();
      assert.equal(await comment.count(), 0);
      assert.equal(await add.getAttribute('title'), 'Ajouter un commentaire');
      await clip('sans-commentaire');
      const withoutComment = polish ? await geometry(panel) : null;
      let sharedOutline;
      if (polish) {
        await add.press('Tab');
        await page.keyboard.press('Shift+Tab');
        sharedOutline = await focusOutline(add);
        assert.equal(sharedOutline.outlineWidth, '2px');
        assert.equal(sharedOutline.outlineStyle, 'solid');
      }
      await add.click();
      if (!polish) {
        await field.fill('😀'.repeat(4000));
        assert.equal(await save.isEnabled(), true);
        await field.fill('😀'.repeat(4001));
        assert.equal(await save.isDisabled(), true);
        assert.equal((await field.inputValue()).length, 8002);
      }
      await field.fill(short);
      await save.click();
      await edit.waitFor();
      assert.equal(await add.count(), 0);
      assert.equal(await comment.locator('p').textContent(), short);
      await page.evaluate(() => document.fonts.ready);
      await comment.getByRole('button', { name: 'Afficher plus' }).waitFor({ state: 'hidden' });
      await clip('avec-commentaire');

      if (polish) {
        assert.deepEqual(await geometry(panel), withoutComment);
        await edit.press('Enter');
      } else await edit.click();
      assert.equal(await field.inputValue(), short);
      if (polish) {
        assert.deepEqual(await focusOutline(field), sharedOutline);
      }
      await clip('modale', dialog);
      if (polish) {
        await dialog.getByRole('button', { name: 'Annuler' }).click();
        await page.goto(base + 'library/00000000-0000-4000-8000-000000000103');
        await add.waitFor();
        const withProgress = await geometry(panel);
        assert.notEqual(withProgress[2], null);
        const progress = panel.getByRole('spinbutton').first();
        await progress.focus();
        assert.deepEqual(await focusOutline(progress), sharedOutline);
        await add.click();
        await field.fill(short);
        await save.click();
        await edit.waitFor();
        assert.deepEqual(await geometry(panel), withProgress);
        assert.deepEqual(errors, []);
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
        continue;
      }
      await dialog.getByRole('button', { name: 'Effacer' }).click();
      await page.waitForFunction(() => document.querySelector('dialog textarea')?.value === '');
      await dialog.getByRole('button', { name: 'Annuler' }).click();
      assert.equal(await comment.locator('p').textContent(), short);

      await edit.click();
      await field.fill(long);
      await save.click();
      const more = comment.getByRole('button', { name: 'Afficher plus' });
      await more.waitFor();
      assert.equal(await more.getAttribute('aria-expanded'), 'false');
      await clip('commentaire-long');
      await more.click();
      const less = comment.getByRole('button', { name: 'Afficher moins' });
      await less.waitFor();
      assert.equal(await less.getAttribute('aria-expanded'), 'true');
      assert.equal(await comment.locator('p').textContent(), long);
      assert.equal(await comment.locator('img').count(), 0);
      await less.click();
      await more.waitFor();
      await edit.click();
      await dialog.getByRole('button', { name: 'Effacer' }).click();
      await save.click();
      await add.waitFor();
      assert.equal(await comment.count(), 0);
      await page.goto(base + 'catalog/00000000-0000-4000-8000-000000000106');
      await page.locator('.detail-hero').waitFor();
      assert.equal(await panel.count(), 0);
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
    } finally {
      await page.close();
    }
  }
}
