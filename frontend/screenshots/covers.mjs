import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';

export async function makeCovers(browser, includeDashboardCover = false) {
  const page = await browser.newPage();
  const scenes = [
    [1, 'shared', 240, 360, '#183044', '#f3b66b', '#396074', '#142635'],
    [2, 'shared', 360, 240, '#20384b', '#f7d7a8', '#288290', '#133249'],
    [3, 'shared', 280, 280, '#3c2b54', '#efbe88', '#916087', '#36274f'],
    [4, 'shared', 240, 360, '#742d45', '#ffca95', '#a7626f', '#451f3b'],
    [1, 'personal', 360, 220, '#243848', '#ffe8ad', '#567e69', '#203f40'],
  ];
  if (includeDashboardCover)
    scenes.push([5, 'shared', 240, 360, '#263f38', '#fdf1af', '#758b57', '#253f49']);
  try {
    const covers = [];
    for (const [id, scope, width, height, sky, sun, ridge, shore] of scenes) {
      // Original geometric landscapes drawn for this fixture.
      await page.setContent(
        '<body style="margin:0"><svg width="' +
          width +
          '" height="' +
          height +
          '" viewBox="0 0 360 360" preserveAspectRatio="none">' +
          '<rect width="360" height="360" fill="' +
          sky +
          '"/><circle cx="242" cy="106" r="52" fill="' +
          sun +
          '"/>' +
          '<path d="M0 235L78 132l22 24 48-84 99 147 48-75 65 80v136H0Z" fill="' +
          ridge +
          '"/>' +
          '<path d="M0 282q83-65 168-40t192-8v126H0Z" fill="' +
          shore +
          '"/>' +
          '<path d="M172 360q-58-45 26-72t32-51q74 18 2 58t-9 65Z" fill="' +
          sun +
          '" opacity=".76"/>' +
          '<path d="M0 0h360v360H0Z" fill="none" stroke="' +
          sun +
          '" stroke-width="14" opacity=".45"/></svg>',
      );
      const bytes = await page.locator('svg').screenshot({ type: 'jpeg', quality: 92 });
      covers.push({
        id: '00000000-0000-4000-8000-00000000010' + id,
        scope,
        ref: { revision: 'original-' + id + '-' + scope, width, height },
        bytes: [...bytes],
      });
    }
    return covers;
  } finally {
    await page.close();
  }
}

export async function captureCovers(browser, base, output) {
  const covers = await makeCovers(browser);
  for (const theme of ['light', 'dark']) {
    for (const viewport of [
      { width: 1440, height: 1000 },
      { width: 412, height: 850 },
    ]) {
      const mode = viewport.width > 500 ? 'desktop' : 'mobile';
      const page = await browser.newPage({ viewport, colorScheme: theme, reducedMotion: 'reduce' });
      try {
        await page.addInitScript(initializeFixture, { tracking: true, covers });
        await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
        const capture = async (label) => {
          assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const name = [label, mode, theme].join('-') + '.png';
          await page.screenshot({ path: join(output, name), fullPage: true });
          console.log(name);
        };
        const imageReady = (selector) =>
          page.waitForFunction(
            (target) =>
              [...document.querySelectorAll(target)].some(
                (image) => image.complete && image.naturalWidth,
              ),
            selector,
          );
        await page.goto(base + 'catalog');
        await imageReady('.catalog-card img');
        await capture('catalog-grid');
        await page.getByLabel('List view').click();
        await imageReady('.catalog-card img');
        await capture('catalog-list');
        await page.goto(base + 'library');
        await page.locator('.catalog-card').first().waitFor();
        await page.getByLabel('Grid view').click();
        await imageReady('.catalog-card img');
        await capture('library-grid');
        await page.locator('.catalog-card[data-work-id$="101"]').click();
        await imageReady('.detail-hero img');
        assert.equal(await page.locator('.catalog-detail app-media-portrait').count(), 1);
        const options = page.getByRole('button', { name: 'Personal cover options' });
        const header = page.locator('.detail-hero');
        const before = await header.boundingBox();
        assert.equal(
          await page.getByRole('button', { name: 'Remove cover', exact: true }).count(),
          0,
        );
        await options.click();
        await page.getByRole('button', { name: 'Replace cover' }).waitFor();
        assert.deepEqual(await header.boundingBox(), before);
        await capture('personal-cover-actions');
        await options.press('Escape');
        await page.getByRole('button', { name: 'Replace cover' }).waitFor({ state: 'hidden' });
        await capture('personal-cover-detail');
        await page.getByRole('link', { name: 'Edit details' }).click();
        await page.waitForFunction(
          () => document.querySelector('.general-cover-layout img')?.naturalWidth === 240,
        );
        await capture('shared-cover-edit');
        await page.goto(base + 'library/00000000-0000-4000-8000-000000000101');
        await options.click();
        await page.getByRole('button', { name: 'Remove cover' }).click();
        await page.waitForFunction(
          () => document.querySelector('.detail-hero img')?.naturalWidth === 240,
        );
        await options.click();
        await page.getByRole('button', { name: 'Choose cover' }).click();
        await page.waitForFunction(async () => {
          const image = document.querySelector('.detail-hero img');
          if (!image?.complete) return false;
          const { items } = await globalThis.__TAURI_INTERNALS__.invoke('list_catalog', {
            request: { query: { page: 0, size: 20 } },
          });
          return items.some((item) => item.personal_cover?.revision === 'new-personal-cover');
        });
        await page.goto(base + 'catalog');
        await page.getByRole('link', { name: /Create a title/ }).click();
        await page.getByRole('button', { name: 'Create manually' }).click();
        await page.getByRole('button', { name: 'Choose cover' }).click();
        await page.getByRole('button', { name: 'Choose a file' }).click();
        assert.equal(await page.getByRole('checkbox', { name: /right to share/ }).count(), 0);
        await imageReady('.catalog-form app-cover-editor img');
        await capture('shared-cover-preview');
        await page
          .locator('.catalog-form')
          .getByRole('textbox', { name: 'Title', exact: true })
          .fill('Shared cover fixture');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await page.getByRole('heading', { name: 'Shared cover fixture' }).waitFor();
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureCoverWrites), [
          { kind: 'replace', token: 'cover-fixture' },
        ]);
        await page.goto(base + 'library');
        await page.getByRole('link', { name: /Add a title/ }).click();
        await page.getByRole('button', { name: 'Create manually' }).click();
        await page.getByRole('button', { name: 'Choose cover' }).click();
        await page.getByRole('button', { name: 'Choose a file' }).click();
        await imageReady('.catalog-form app-cover-editor img');
        assert.ok(await page.getByRole('radio', { name: 'Shared' }).isChecked());
        assert.equal(
          await page.getByRole('radio', { name: 'Shared' }).getAttribute('title'),
          'Available to every profile.',
        );
        await capture('library-shared-cover-preview');
        await page.getByRole('radio', { name: 'Personal' }).check();
        const placement = await page.locator('.general-cover-layout').evaluate((layout) => {
          const cover = layout.querySelector('app-cover-editor').getBoundingClientRect();
          const title = layout.querySelector('.original-title').getBoundingClientRect();
          const general = layout.querySelector('.general-fields').getBoundingClientRect();
          return {
            beside: cover.right < title.left && cover.right < general.left,
            between: title.bottom < cover.top && cover.bottom < general.top,
          };
        });
        assert.ok(mode === 'desktop' ? placement.beside : placement.between);
        await capture('personal-cover-preview');
        await page
          .locator('.catalog-form')
          .getByRole('textbox', { name: 'Title', exact: true })
          .fill('Library cover fixture');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await page.getByRole('heading', { name: 'Library cover fixture' }).waitFor();
        assert.deepEqual(await page.evaluate(() => globalThis.fixtureCoverWrites), [
          { token: 'cover-fixture', scope: 'personal' },
        ]);
      } finally {
        await page.close();
      }
    }
  }
}
