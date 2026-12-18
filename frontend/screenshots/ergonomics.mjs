import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';

export async function captureErgonomics(browser, base, output) {
  for (const [mode, width, height] of [
    ['desktop', 1440, 960],
    ['mobile', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      const prefix = `${mode}-${theme}`;
      const panels = [];
      const snap = async (label) => {
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          width: document.documentElement.scrollWidth,
          unexpected: globalThis.fixtureUnexpected,
        }));
        assert.equal(layout.theme, theme);
        assert.ok(layout.width <= width, `${mode} overflow: ${layout.width}`);
        assert.deepEqual(layout.unexpected, []);
        const image = await page.screenshot();
        panels.push({ label, src: `data:image/png;base64,${image.toString('base64')}` });
      };
      try {
        await page.addInitScript(initializeFixture, { discovery: true });
        await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);

        for (const [path, label] of [
          ['catalog', 'Catalog filters'],
          ['library', 'Library filters'],
        ]) {
          await page.goto(base + path);
          if (mode === 'mobile') await page.getByRole('button', { name: /^Filters/ }).click();
          const genre = page.getByLabel('Genre filter');
          await genre.selectOption('ACTION');
          await page.waitForURL(/genre=ACTION/);
          const clear = page.getByRole('button', { name: 'Clear filters' });
          assert.equal(await clear.isEnabled(), true);
          const search = await page.locator('.search-field').boundingBox();
          const reset = await clear.boundingBox();
          assert.ok(search.x < reset.x && search.y <= reset.y, 'Shared filter alignment');
          await snap(label);
          await clear.click();
          await page.waitForURL((url) => !url.searchParams.has('genre'));
        }

        await page.goto(base + 'library/new');
        await page.getByRole('searchbox', { name: 'Title' }).fill('Dune Messiah');
        await page.getByRole('button', { name: 'Search online' }).click();
        await page
          .getByRole('region', { name: 'Open Library results' })
          .getByRole('button', { name: /Dune Messiah/ })
          .click();
        await page.getByRole('button', { name: 'Preview title' }).click();
        await page.getByRole('heading', { name: 'Review Open Library title' }).waitFor();
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        const title = page.getByRole('heading', { name: 'Dune Messiah', exact: true });
        await title.waitFor();
        const add = page.locator('.detail-navigation').getByRole('link', { name: 'Add a title' });
        assert.ok(
          (await add.boundingBox()).y < (await title.boundingBox()).y,
          'Add action above title',
        );
        const sources = page.getByRole('region', { name: 'Sources' });
        const manage = page.getByRole('region', { name: 'Manage title' });
        assert.equal(await sources.locator('details[open]').count(), 0);
        assert.ok((await sources.boundingBox()).y < (await manage.boundingBox()).y);
        await manage.getByRole('button', { name: 'Remove from library' }).waitFor();
        assert.equal(
          await manage
            .getByRole('button', { name: 'Delete from catalog' })
            .getAttribute('aria-disabled'),
          'true',
        );
        await manage.getByText('In a library', { exact: true }).waitFor();
        await page.screenshot({ path: join(output, `${prefix}-detail.png`), fullPage: true });
        if (mode === 'mobile') {
          await page.evaluate(() => window.scrollTo(0, 0));
          await snap('Detail navigation');
        }
        await sources.locator('summary').click();
        await sources.getByRole('button', { name: 'View source' }).waitFor();
        await manage.scrollIntoViewIfNeeded();
        await snap('Sources and title management');

        await page.goto(base + 'catalog/new');
        await page.locator('.type-picker label').filter({ hasText: 'Manga' }).click();
        await page.getByRole('searchbox', { name: 'Title' }).fill('Berserk');
        await page.getByRole('button', { name: 'Search online' }).click();
        await page
          .getByRole('region', { name: 'Wikidata results' })
          .getByRole('button', { name: /Berserk/ })
          .first()
          .click();
        await page.getByRole('heading', { name: 'Review Wikidata title' }).waitFor();
        const format = page.getByLabel('Publication format');
        assert.equal(await format.inputValue(), '');
        await page.getByLabel('Target demographic').waitFor();
        assert.equal(await page.getByLabel('Target demographic').inputValue(), 'SEINEN');
        assert.equal(
          await page.getByRole('button', { name: 'Create', exact: true }).isEnabled(),
          false,
        );
        assert.equal(await page.locator('.catalog-form .sources-disclosure[open]').count(), 0);
        if (mode === 'mobile') {
          await page.getByLabel('Publication format').scrollIntoViewIfNeeded();
          await snap('Import requiring a format');
        }

        await page.goto(base + 'catalog/new');
        await page.locator('.type-picker label').filter({ hasText: 'Manga' }).click();
        await page.getByRole('searchbox', { name: 'Title' }).fill('Paper Mangas');
        await page.getByRole('button', { name: 'Create manually' }).click();
        assert.equal(await page.getByLabel('Publication format').inputValue(), 'SERIES');
        await page.getByLabel('Publication status').selectOption('UPCOMING');
        const date = page.getByLabel('Publication date', { exact: true });
        await date.fill('2000');
        await date.blur();
        await page.getByText('The planned start is already past.').waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Create', exact: true }).isEnabled(),
          true,
        );
        const author = page.locator('#field-authors');
        await author.fill('Ari Martin');
        await author.press('Enter');
        await author.fill('Lou Roy');
        await page
          .locator('app-contributor-input')
          .first()
          .getByRole('button', { name: 'Add', exact: true })
          .click();
        await page.getByRole('button', { name: 'Remove Ari Martin' }).waitFor();
        await page.getByRole('button', { name: 'Remove Lou Roy' }).waitFor();
        await page.getByRole('region', { name: 'Manga details' }).scrollIntoViewIfNeeded();
        await snap('Format and ordered contributors');
        await page.screenshot({ path: join(output, `${prefix}-manga-form.png`), fullPage: true });

        for (const [id, referenced] of [
          ['102', true],
          ['106', false],
        ]) {
          await page.goto(base + 'catalog/00000000-0000-4000-8000-000000000' + id);
          await manage.getByRole('button', { name: 'Add to library', exact: true }).waitFor();
          const deletion = manage.getByRole('button', { name: 'Delete from catalog' });
          assert.equal(await deletion.getAttribute('aria-disabled'), referenced ? 'true' : null);
          assert.equal(
            await manage.getByText('In a library', { exact: true }).isVisible(),
            referenced,
          );
        }
      } finally {
        await page.close();
      }

      const columns = mode === 'desktop' ? 2 : 3;
      const board = await browser.newPage({
        viewport: { width: mode === 'desktop' ? 1840 : 1260, height: 900 },
      });
      try {
        await board.setContent(`<!doctype html><html lang="en"><style>
          * { box-sizing: border-box }
          body { margin: 0; padding: 24px; font: 16px system-ui; background: ${theme === 'dark' ? '#171925' : '#f5f4fc'}; color: ${theme === 'dark' ? '#f0eef9' : '#17172a'} }
          h1 { font-size: 24px; margin: 0 0 8px }
          p { margin: 0 0 20px }
          main { display: grid; grid-template-columns: repeat(${columns}, minmax(0, 1fr)); gap: 20px }
          h2 { font-size: 16px; margin: 0 0 6px }
          img { display: block; width: 100%; height: auto; border: 1px solid #828097; border-radius: 6px }
        </style><h1>Vault L7.5 · ${mode} · ${theme}</h1><p>Simulated IPC</p><main>${panels
          .map(({ label, src }) => `<section><h2>${label}</h2><img alt="" src="${src}"></section>`)
          .join('')}</main></html>`);
        await board.evaluate(() =>
          Promise.all(Array.from(document.images, (image) => image.decode())),
        );
        await board.screenshot({ path: join(output, `board-${prefix}.png`), fullPage: true });
        console.log(`board-${prefix}.png`);
      } finally {
        await board.close();
      }
    }
  }
}
