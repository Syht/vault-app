import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureDashboard(browser, base, output) {
  const covers = await makeCovers(browser, true);
  for (const theme of ['light', 'dark']) {
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 412, height: 850 },
    ]) {
      const mode = viewport.width > 500 ? 'desktop' : 'mobile';
      for (const state of ['empty', 'inactive', 'populated']) {
        const page = await browser.newPage({
          viewport,
          colorScheme: theme,
          reducedMotion: 'reduce',
        });
        try {
          await page.addInitScript(initializeFixture, { tracking: true, covers, dashboard: state });
          await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
          await page.goto(base + 'dashboard?title=previous&media_type=FILM&status=DROPPED');
          await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
          await page.getByRole('link', { name: 'Browse catalog', exact: true }).waitFor();
          if (state === 'empty') {
            await page
              .getByText(/library is empty|no works in your library/i)
              .first()
              .waitFor();
          } else if (state === 'inactive') {
            await page
              .getByText(/no works (are )?in progress/i)
              .first()
              .waitFor();
          } else {
            await page.getByText('Page 126', { exact: true }).waitFor();
            await page.waitForFunction(() => {
              const images = [...document.querySelectorAll('.journey img')];
              return (
                images.length === 3 && images.every((image) => image.complete && image.naturalWidth)
              );
            });
          }
          assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const name = [state, mode, theme].join('-') + '.png';
          await page.screenshot({ path: join(output, name), fullPage: true });
          if (state === 'populated') {
            assert.equal(await page.locator('.journey > li').count(), 3);
            await page.getByRole('link', { name: /view all works in progress/i }).click();
            await page.waitForURL(new URL('library?status=IN_PROGRESS', base).href);
            await page.goBack();
            await page.locator('a[href="/library?media_type=BOOK"]').click();
            await page.waitForURL(new URL('library?media_type=BOOK', base).href);
          }
          console.log(name);
        } finally {
          await page.close();
        }
      }
    }
  }
}
