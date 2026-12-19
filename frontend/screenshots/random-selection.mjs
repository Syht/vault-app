import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureRandomSelection(browser, base, output) {
  const covers = await makeCovers(browser, true);
  for (const [platform, width, height, theme] of [
    ['windows', 1440, 960, 'dark'],
    ['android', 390, 844, 'dark'],
    ['compact', 320, 740, 'dark'],
    ['light', 320, 740, 'light'],
  ]) {
    const mobile = width < 500;
    const view = mobile ? 'library' : 'catalog';
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, { sagaReview: true, tracking: true, covers });
      await page.addInitScript(
        ({ theme, view }) => {
          localStorage.setItem('vault.language', 'fr');
          localStorage.setItem('vault.palette', 'indigo');
          localStorage.setItem('vault.theme', theme);
          localStorage.setItem(
            'vault.fixture.ordering.00000000-0000-4000-8000-000000000001.' + view,
            JSON.stringify([{ criterion: 'title', direction: 'descending' }]),
          );
        },
        { theme, view },
      );
      await page.goto(base + view);
      const pick = page.getByRole('button', { name: 'Choisir une œuvre au hasard', exact: true });
      const toolbar = page.locator('.catalog-toolbar');
      await pick.and(page.locator(':enabled')).waitFor();
      assert.equal(await pick.getAttribute('title'), 'Choisir une œuvre au hasard');
      const [count, dice, sort, toggle] = await Promise.all(
        ['.catalog-count', '.random-button', '.sort-button', '.view-picker'].map((selector) =>
          toolbar.locator(selector).boundingBox(),
        ),
      );
      assert.ok(count.x < dice.x && dice.x < sort.x && sort.x < toggle.x);
      assert.ok(dice.width >= 44 && dice.height >= 44 && toggle.x + toggle.width <= width);
      assert.deepEqual(
        await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          palette: document.documentElement.dataset.palette,
          fits: document.documentElement.scrollWidth <= innerWidth,
        })),
        { theme, palette: 'indigo', fits: true },
      );
      await page.evaluate(() => document.fonts.ready);
      if (width >= 390) {
        await page.screenshot({
          path: join(output, platform + (mobile ? '-bibliotheque.png' : '-catalogue.png')),
        });
      }

      const saga = '00000000-0000-4000-8000-000000000201';
      const params = mobile ? 'title=Carte&status=IN_PROGRESS' : 'title=e&size=1&page=1';
      await page.goto(base + view + '?' + params + '&saga_id=' + saga);
      await pick.and(page.locator(':enabled')).waitFor();
      await page.getByRole('button', { name: 'Vue en liste', exact: true }).click();
      const originalUrl = page.url();
      const firstVisible = await page
        .locator('[data-work-id]')
        .first()
        .getAttribute('data-work-id');
      const calls = await page.evaluateHandle(() => {
        const tauri = globalThis.__TAURI_INTERNALS__;
        const invoke = tauri.invoke.bind(tauri);
        const calls = [];
        tauri.invoke = (command, args, options) => {
          calls.push({ command, args });
          if (command.startsWith('pick_')) {
            return new Promise((resolve) => setTimeout(resolve, 150)).then(() =>
              globalThis.fixturePickEmpty ? null : invoke(command, args, options),
            );
          }
          return invoke(command, args, options);
        };
        return calls;
      });
      if (mobile) await pick.tap();
      else await pick.press('Enter');
      await pick.and(page.locator(':disabled')).waitFor();
      await pick.evaluate((button) => button.click());
      await page.waitForURL(new RegExp('/' + view + '/[^?]+'));
      assert.equal(new URL(page.url()).search, new URL(originalUrl).search);
      const chosenId = new URL(page.url()).pathname.split('/').at(-1);
      if (!mobile) assert.notEqual(chosenId, firstVisible);
      else assert.equal(chosenId, firstVisible);
      const draws = (await calls.jsonValue()).filter(({ command }) => command.startsWith('pick_'));
      assert.equal(draws.length, 1);
      assert.equal(draws[0].command, 'pick_' + view);
      assert.equal(draws[0].args.request.query.saga_id, saga);
      assert.equal(draws[0].args.request.query.title, mobile ? 'Carte' : 'e');
      if (mobile) {
        assert.equal(draws[0].args.request.query.status, 'IN_PROGRESS');
        assert.equal(draws[0].args.request.expected.generation, '1');
        await page.goBack();
      } else {
        assert.equal(draws[0].args.request.query.page, 1);
        await page.getByRole('link', { name: /Retour au catalogue/i }).click();
      }
      await pick.and(page.locator(':enabled')).waitFor();
      assert.equal(page.url(), originalUrl);
      assert.equal(
        await page.locator('[data-work-id]').first().getAttribute('data-work-id'),
        firstVisible,
      );
      assert.equal(
        await page
          .getByRole('button', { name: 'Vue en liste', exact: true })
          .getAttribute('aria-pressed'),
        'true',
      );
      assert.ok(await page.locator('.sort-chip').count());
      assert.equal(await page.locator('.search-field input').inputValue(), mobile ? 'Carte' : 'e');

      await page.evaluate(() => {
        globalThis.fixturePickEmpty = true;
      });
      await pick.click();
      await pick.and(page.locator(':enabled')).waitFor();
      assert.equal(page.url(), originalUrl);

      const search = page.locator('.search-field input');
      await search.fill('Introuvable');
      await page.getByText('0 œuvre', { exact: true }).waitFor();
      assert.equal(await pick.isDisabled(), true);
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
      if (width === 390) {
        await search.blur();
        await page.screenshot({ path: join(output, 'android-sans-resultat.png') });
      }
      if (width === 390) {
        const listUrl = base + 'catalog?many=1&size=10';
        await page.goto(listUrl);
        await pick.and(page.locator(':enabled')).waitFor();
        await page.locator('.view-picker button').first().click();
        for (const useHistory of [false, true]) {
          await page.evaluate(() => window.scrollTo(0, 160));
          await page.waitForFunction(() => window.scrollY === 160);
          await pick.evaluate((button) => button.click());
          await page.waitForURL(/\/catalog\/[^?]+/);
          if (useHistory) await page.goBack();
          else await page.getByRole('link', { name: /Retour au catalogue/i }).click();
          await pick.and(page.locator(':enabled')).waitFor();
          await page.waitForFunction(() => window.scrollY === 160);
          assert.equal(page.url(), listUrl);
        }
      }
    } finally {
      await page.close();
    }
  }
}
