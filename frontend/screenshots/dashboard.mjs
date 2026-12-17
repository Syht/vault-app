import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

async function waitForCapacity(page, height, width) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction((viewportWidth) => {
    if (!matchMedia(`(width: ${viewportWidth}px)`).matches) return false;
    const journey = document.querySelector('.journey');
    const requests = globalThis.dashboardRequests;
    if (!journey || !requests.length) return false;
    const capacity =
      innerWidth <= 768
        ? 3
        : Math.max(1, Math.min(12, Math.floor((journey.clientWidth + 12) / 192)));
    return journey.children.length === capacity && requests.at(-1) === capacity;
  }, width);
}

export async function captureDashboard(browser, base, output) {
  const covers = await makeCovers(browser, true);
  for (const theme of ['light', 'dark']) {
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 1920, height: 1080 },
      { width: 412, height: 850 },
    ]) {
      const mode = viewport.width > 1600 ? 'wide' : viewport.width > 768 ? 'desktop' : 'mobile';
      for (const state of ['empty', 'inactive', 'few', 'populated']) {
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
              .getByText('No titles are in progress yet.', { exact: true })
              .first()
              .waitFor();
          } else {
            await page.getByText('Season 2 · Episode 4', { exact: true }).waitFor();
            if (state === 'populated') await waitForCapacity(page, viewport.height, viewport.width);
            await page.waitForFunction(() => {
              const images = [...document.querySelectorAll('.journey img')];
              return (
                images.length >= 2 && images.every((image) => image.complete && image.naturalWidth)
              );
            });
          }
          const actions = page.locator(
            state === 'empty' ? '.library-empty .actions' : '.dashboard-heading .actions',
          );
          assert.equal(await actions.locator('a[href="/library/new"]').count(), 1);
          assert.equal(await actions.locator('a[href="/catalog"]').count(), 1);
          assert.equal(await page.locator('main a[href="/catalog"]').count(), 1);
          assert.equal(await page.locator('main a[href="/library/new"]').count(), 1);
          if (state !== 'empty') {
            assert.equal(await page.locator('.status-bar [data-status]').count(), 4);
            const share = await page
              .locator('.status-bar span')
              .evaluateAll((segments) =>
                segments.reduce(
                  (total, segment) => total + Number.parseFloat(segment.style.width),
                  0,
                ),
              );
            assert.ok(Math.abs(share - 100) < 0.01);
          }
          if ((state === 'populated' || state === 'few') && mode !== 'mobile') {
            const tops = await page
              .locator('.work-info > strong')
              .evaluateAll((titles) => titles.map((title) => title.getBoundingClientRect().top));
            assert.ok(Math.max(...tops) - Math.min(...tops) < 1, JSON.stringify(tops));
            const width = (await page.locator('.work').first().boundingBox()).width;
            assert.ok(width >= 180 && width <= 200);
          }
          assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const name = [state, mode, theme].join('-') + '.png';
          await page.screenshot({ path: join(output, name), fullPage: true });
          if (state === 'few') assert.equal(await page.locator('.journey > li').count(), 2);
          if (state === 'populated') {
            if (mode === 'desktop') {
              await waitForCapacity(page, viewport.height, 1920);
              await waitForCapacity(page, viewport.height, 2800);
              assert.equal(
                await page.locator('.journey > li').count(),
                12,
                JSON.stringify(
                  await page.evaluate(() => [
                    innerWidth,
                    document.querySelector('.journey').clientWidth,
                    globalThis.dashboardRequests,
                  ]),
                ),
              );
              await waitForCapacity(page, viewport.height, 412);
              await waitForCapacity(page, viewport.height, viewport.width);
              const requests = await page.evaluate(() => globalThis.dashboardRequests);
              assert.ok(requests.every((limit, index) => !index || requests[index - 1] !== limit));
            }
            await page.getByRole('link', { name: 'View all titles in progress' }).click();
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
