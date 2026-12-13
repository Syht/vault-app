import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture as catalogFixture } from './catalog-fixture.mjs';

export async function captureTracking(browser, base, output) {
  for (const [mode, width, height] of [
    ['desktop', 1440, 1000],
    ['mobile', 390, 844],
    ['mobile-landscape', 844, 390],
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
        const capture = async (view, locator) => {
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
          const path = join(output, name);
          if (locator) await locator.screenshot({ path });
          else await page.screenshot({ path, fullPage: true });
          console.log(name);
        };
        const workLink = page.getByRole('link', { name: /A Map of Distant Shores/ });
        const tracking = page.getByRole('region', { name: 'My tracking' });
        const assertTrackingPlacement = async () => {
          await tracking.waitFor();
          const layout = await tracking.evaluate((panel) => {
            const host = panel.closest('app-library-tracking');
            const columns = panel.querySelector('.tracking-columns');
            return {
              followsHero: host.previousElementSibling.matches('.detail-hero'),
              columnCount: getComputedStyle(columns).gridTemplateColumns.split(' ').length,
              hostWidth: host.getBoundingClientRect().width,
            };
          });
          assert.ok(layout.followsHero, 'Tracking must be directly below the work header');
          if (mode === 'desktop') assert.equal(layout.columnCount, 2);
          if (mode === 'mobile') assert.equal(layout.columnCount, 1);
          if (mode === 'mobile-landscape') {
            assert.equal(layout.columnCount, layout.hostWidth >= 43 * 16 ? 2 : 1);
          }
        };
        if (mode === 'mobile-landscape') {
          await page.goto(base + 'library');
          await workLink.click();
          await assertTrackingPlacement();
          await capture('my-tracking', tracking);
          continue;
        }

        for (const section of ['catalog', 'library']) {
          await page.goto(base + section);
          await workLink.waitFor();
          await workLink.getByText(section === 'catalog' ? '8.25' : 'Page 126').waitFor();
          const wholeRating = page
            .getByRole('link', { name: /Glass Garden/ })
            .getByText(section === 'catalog' ? '8.00' : '8.0', { exact: true });
          await page.getByRole('button', { name: 'Grid view' }).click();
          await page.locator('.catalog-results.grid').waitFor();
          await wholeRating.waitFor();
          await capture(`${section}-grid`);
          await page.getByRole('button', { name: 'List view' }).click();
          await page.locator('.catalog-results:not(.grid)').waitFor();
          await wholeRating.waitFor();
          await capture(`${section}-list`);
          if (mode === 'mobile') {
            const toggle = page.getByRole('button', { name: /^Filters/ });
            const filterPanel = page.locator('#secondary-filters');
            assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
            await filterPanel.waitFor({ state: 'hidden' });
            await capture(`${section}-filters-closed`);
            await toggle.click();
            await filterPanel.waitFor();
            assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
            await capture(`${section}-filters-open`);
            await toggle.click();
            await filterPanel.waitFor({ state: 'hidden' });
          }
        }

        await workLink.click();
        await assertTrackingPlacement();
        const rating = page.getByRole('slider', { name: 'My rating' });
        const status = page.getByLabel('Consumption status', { exact: true });
        assert.equal(await rating.getAttribute('aria-valuenow'), '8.5');
        assert.equal(await status.inputValue(), 'IN_PROGRESS');
        await capture('my-tracking');

        await rating.press('ArrowRight');
        const displayedMessage = async (message) => {
          const announcement = tracking.getByRole('status').filter({ hasText: message });
          await announcement.waitFor({ state: 'attached' });
          assert.ok(
            await announcement.evaluate(
              (element) =>
                element.classList.contains('visually-hidden') && element.offsetHeight <= 1,
            ),
          );
        };
        await displayedMessage('Rating saved.');
        assert.equal(await rating.getAttribute('aria-valuenow'), '9');
        await tracking.getByText('9.0 / 10', { exact: true }).waitFor();
        const progress = tracking.getByRole('spinbutton');
        assert.equal(await tracking.getByRole('button', { name: 'Save progress' }).count(), 0);
        assert.equal(await progress.inputValue(), '126');
        await page.getByRole('button', { name: 'Increase page' }).click();
        await displayedMessage('Progress saved.');
        assert.equal(await progress.inputValue(), '127');
        const back = page.getByRole('link', { name: /Back to my library/ });
        await back.click();
        await workLink.getByText('Page 127').waitFor();
        await workLink.click();
        await page.getByRole('button', { name: 'Decrease page' }).click();
        await displayedMessage('Progress saved.');
        assert.equal(await progress.inputValue(), '126');
        await progress.fill('127');
        await displayedMessage('Progress saved.');
        await progress.fill('128');
        await progress.press('Enter');
        await displayedMessage('Progress saved.');
        await progress.fill('129');
        await progress.press('Tab');
        await displayedMessage('Progress saved.');
        await back.click();
        await workLink.click();
        await progress.waitFor();
        assert.equal(await progress.inputValue(), '129');
        await progress.fill('130');
        await back.evaluate((link) => link.click());
        await workLink.getByText('Page 130').waitFor();
        await workLink.click();
        assert.equal(await progress.inputValue(), '130');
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
        const openFilters = async () => {
          if (mode !== 'mobile') return;
          const toggle = page.getByRole('button', { name: /^Filters/ });
          await toggle.waitFor();
          if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
        };
        await openFilters();
        await statusFilter.selectOption('IN_PROGRESS');
        await page.getByRole('link', { name: /City of Lanterns/ }).waitFor();
        await workLink.waitFor({ state: 'hidden' });
        if (mode === 'mobile') {
          const toggle = page.getByRole('button', { name: /^Filters/ });
          await toggle.getByText('1', { exact: true }).waitFor();
        }
        await openFilters();
        await statusFilter.selectOption('FINISHED');
        await workLink.waitFor();
        await workLink.click();
        await page.getByRole('heading', { name: 'My tracking' }).waitFor();
        assert.equal(await rating.getAttribute('aria-valuenow'), '9');
        assert.equal(await status.inputValue(), 'FINISHED');
        assert.equal(await progress.inputValue(), '');
        await tracking.getByRole('button', { name: 'Clear rating' }).click();
        await displayedMessage('Rating cleared.');
        assert.equal(await rating.getAttribute('aria-valuetext'), 'No rating');

        await back.click();
        await openFilters();
        await statusFilter.selectOption('');
        await page.getByRole('link', { name: /City of Lanterns/ }).click();
        assert.equal(await page.getByRole('spinbutton', { name: 'Season' }).inputValue(), '2');
        assert.equal(await page.getByRole('spinbutton', { name: 'Episode' }).inputValue(), '4');
        await capture('my-tracking-series');
        await tracking.getByRole('button', { name: 'Clear progress' }).click();
        await displayedMessage('Progress cleared.');
        await tracking.getByRole('button', { name: 'Increase episode' }).click();
        await displayedMessage('Progress saved.');
        assert.equal(await tracking.getByRole('spinbutton', { name: 'Season' }).inputValue(), '1');
        assert.equal(await tracking.getByRole('spinbutton', { name: 'Episode' }).inputValue(), '1');
        await back.click();
        await page
          .getByRole('link', { name: /City of Lanterns/ })
          .getByText('Season 1 · Episode 1')
          .waitFor();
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
