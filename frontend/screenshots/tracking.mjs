import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture as catalogFixture } from './catalog-fixture.mjs';

export async function captureTracking(browser, base, output) {
  for (const [mode, width, height] of [
    ['desktop', 1440, 1000],
    ['mobile', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height },
        colorScheme: theme,
        reducedMotion: 'reduce',
      });
      try {
        await page.addInitScript(catalogFixture, { tracking: true });
        await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
        const capture = async (view) => {
          const layout = await page.evaluate(async () => {
            await document.fonts.ready;
            return {
              theme: document.documentElement.dataset.theme,
              width: document.documentElement.scrollWidth,
              unexpected: globalThis.fixtureUnexpected,
            };
          });
          assert.equal(layout.theme, theme);
          assert.ok(layout.width <= width, `${view} overflows at ${width}px`);
          assert.deepEqual(layout.unexpected, []);
          const name = `${view}-${mode}-${theme}.png`;
          await page.screenshot({ path: join(output, name), fullPage: true });
          console.log(name);
        };
        const workLink = page.getByRole('link', { name: /A Map of Distant Shores/ });
        for (const section of ['catalog', 'library']) {
          await page.goto(base + section);
          await workLink.waitFor();
          await workLink.getByText(section === 'catalog' ? '8.25' : 'Page 126').waitFor();
          await page.getByRole('button', { name: 'Grid view' }).click();
          await page.locator('.catalog-results.grid').waitFor();
          await capture(`${section}-grid`);
          await page.getByRole('button', { name: 'List view' }).click();
          await page.locator('.catalog-results:not(.grid)').waitFor();
          await capture(`${section}-list`);
        }

        await workLink.click();
        await page.getByRole('heading', { name: 'My tracking' }).waitFor();
        const rating = page.getByRole('slider', { name: 'My rating' });
        const status = page.getByLabel('Consumption status', { exact: true });
        assert.equal(await rating.getAttribute('aria-valuenow'), '8.5');
        assert.equal(await status.inputValue(), 'IN_PROGRESS');
        await capture('my-tracking');

        await rating.press('ArrowRight');
        const displayedMessage = (message) =>
          page.getByRole('status').filter({ hasText: message }).waitFor();
        await displayedMessage('Rating saved.');
        assert.equal(await rating.getAttribute('aria-valuenow'), '9');
        const progress = page.getByRole('spinbutton');
        assert.equal(await progress.inputValue(), '126');
        await progress.fill('127');
        await page.getByRole('button', { name: 'Save progress' }).click();
        await displayedMessage('Progress saved.');
        const back = page.getByRole('link', { name: /Back to my library/ });
        await back.click();
        await workLink.click();
        await progress.waitFor();
        assert.equal(await progress.inputValue(), '127');
        await page.getByRole('button', { name: 'Clear progress' }).click();
        await displayedMessage('Progress cleared.');
        assert.equal(await progress.inputValue(), '');
        await status.selectOption('FINISHED');
        await displayedMessage('Status saved.');
        await back.click();
        const statusFilter = page.getByRole('combobox', {
          name: 'Consumption status',
          exact: true,
        });
        await statusFilter.selectOption('IN_PROGRESS');
        await page.getByRole('link', { name: /City of Lanterns/ }).waitFor();
        await workLink.waitFor({ state: 'hidden' });
        await statusFilter.selectOption('FINISHED');
        await workLink.waitFor();
        await workLink.click();
        await page.getByRole('heading', { name: 'My tracking' }).waitFor();
        assert.equal(await rating.getAttribute('aria-valuenow'), '9');
        assert.equal(await status.inputValue(), 'FINISHED');
        assert.equal(await progress.inputValue(), '');

        await back.click();
        await statusFilter.selectOption('');
        await page.getByRole('link', { name: /City of Lanterns/ }).click();
        assert.equal(await page.getByRole('spinbutton', { name: 'Season' }).inputValue(), '2');
        assert.equal(await page.getByRole('spinbutton', { name: 'Episode' }).inputValue(), '4');
        await capture('my-tracking-series');
        await back.click();
        await page.getByRole('link', { name: /Archive of Tides/ }).click();
        await rating.waitFor();
        assert.equal(await page.getByRole('spinbutton').count(), 0);
        assert.equal(await status.inputValue(), 'TO_CONSUME');
        await capture('my-tracking-film');
      } finally {
        await page.close();
      }
    }
  }
}
