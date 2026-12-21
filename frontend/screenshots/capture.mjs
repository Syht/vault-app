import { chromium } from 'playwright';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, resolve, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeFixture as catalogFixture } from './catalog-fixture.mjs';
import { initializeFixture as profilesFixture } from './profiles-fixture.mjs';
import { captureDashboard } from './dashboard.mjs';
import { captureCovers } from './covers.mjs';
import { captureCollections } from './collections.mjs';
import { captureComments } from './personal-comments.mjs';
import { captureTracking } from './tracking.mjs';
import { captureDiscovery } from './discovery.mjs';
import { captureAppearance } from './appearance.mjs';
import { captureInternationalization } from './internationalization.mjs';
import { captureErgonomics } from './ergonomics.mjs';
import { captureOrdering } from './ordering.mjs';
import { captureRandomSelection } from './random-selection.mjs';
import { captureSagas } from './sagas.mjs';
import { capturePortability } from './portability.mjs';
import { captureEnrichment } from './enrichment.mjs';
import { captureCsvImport } from './csv-import.mjs';

const frontend = resolve(fileURLToPath(new URL('..', import.meta.url)));
const assets = resolve(frontend, process.env.VAULT_SCREENSHOT_ASSETS ?? 'dist/vault-app/browser');
const suite = process.argv[2] ?? 'all';
const run = process.argv[3];
if (suite === 'regression' && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(run ?? ''))
  throw new Error('Provide a fresh regression run name');
const screenshotPaths = {
  regression: '../.agent/screenshots/regression/' + run,
  library: '../.agent/screenshots/library',
  tracking: '../.agent/screenshots/tracking',
  comments: '../.agent/screenshots/l91',
  collections: '../.agent/screenshots/l92',
  covers: '../.agent/screenshots/covers',
  dashboard: '../.agent/screenshots/dashboard',
  discovery: '../.agent/screenshots/discovery',
  enrichment:
    process.argv[3] === 'final'
      ? '../.agent/screenshots/lot10-final'
      : process.argv[3] === 'polish'
        ? '../.agent/screenshots/lot10-retouches'
        : '../.agent/screenshots/lot10',
  internationalization: '../.agent/screenshots/l723',
  appearance: '../.agent/screenshots/l73',
  ergonomics: '../.agent/screenshots/l75-ergonomics',
  portability: '../.agent/screenshots/l77',
  ordering: '../.agent/screenshots/l82',
  sagas: '../.agent/screenshots/l83',
  random: '../.agent/screenshots/l84',
  'csv-import':
    process.argv[3] === 'recipe-feedback'
      ? '../.agent/screenshots/lot11-recipe-feedback'
      : process.argv[3] === 'dialog'
        ? '../.agent/screenshots/lot11-template-dialog'
        : process.argv[3] === 'followup'
          ? '../.agent/screenshots/lot11-native-followup'
          : process.argv[3] === 'menu'
            ? '../.agent/screenshots/lot11-menu'
            : process.argv[3] === 'export'
              ? '../.agent/screenshots/lot11-export'
              : '../.agent/screenshots/lot11-final',
};
const output = resolve(
  frontend,
  screenshotPaths[suite] ?? '../.agent/screenshots/catalog-and-profiles',
);
const {
  app: { security },
} = JSON.parse(await readFile(resolve(frontend, '../crates/vault-tauri/tauri.conf.json'), 'utf8'));
const { csp, dangerousDisableAssetCspModification: disabledCspModification } = security;
if (
  disabledCspModification === true ||
  (Array.isArray(disabledCspModification) && disabledCspModification.includes('style-src'))
) {
  throw new Error('Production Tauri must inject style nonces for packaged Angular styles');
}
const styleDirective = /(?:^|;\s*)style-src [^;]+/;
if (!styleDirective.test(csp)) throw new Error('Production Tauri CSP must define style-src');
if (
  ![
    'regression',
    'all',
    'catalog',
    'profiles',
    'responsive',
    'pagination',
    'creation',
    'library',
    'tracking',
    'comments',
    'collections',
    'covers',
    'dashboard',
    'discovery',
    'enrichment',
    'csv-import',
    'internationalization',
    'appearance',
    'ergonomics',
    'portability',
    'ordering',
    'sagas',
    'random',
  ].includes(suite)
)
  throw new Error(
    'Choose regression, all, catalog, profiles, responsive, pagination, creation, library, tracking, comments, collections, covers, dashboard, discovery, enrichment, csv-import, internationalization, ergonomics, portability, ordering, sagas, random or appearance',
  );
await readFile(join(assets, 'index.html'));
if (suite === 'regression') {
  await mkdir(resolve(output, '..'), { recursive: true });
  await mkdir(output);
} else await mkdir(output, { recursive: true });
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(assets, '.' + (extname(pathname) ? pathname : '/index.html'));
  if (relative(assets, file).startsWith('..')) return res.writeHead(403).end();
  try {
    if (extname(file) === '.html') {
      // Mirror Tauri's per-response style nonce for the browser-only smoke check.
      const nonce = randomBytes(16).toString('base64');
      const policy = csp.replace(styleDirective, `$& 'nonce-${nonce}'`);
      const html = await readFile(file, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': policy });
      return res.end(
        html.replace(
          '<style id="tauri-style-nonce">',
          `<style id="tauri-style-nonce" nonce="${nonce}">`,
        ),
      );
    }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await new Promise((resolveListen, reject) => {
  server.once('listening', resolveListen);
  server.once('error', reject);
});
let browser;
try {
  browser = await chromium.launch(
    suite === 'regression'
      ? {
          args: [
            '--disable-gpu',
            '--force-color-profile=srgb',
            '--disable-partial-raster',
            '--num-raster-threads=1',
          ],
        }
      : {},
  );
  const base = `http://127.0.0.1:${server.address().port}/`;
  if (suite === 'regression') {
    const { captureRegression } = await import('./regression.mjs');
    await captureRegression(browser, base, output, process.argv.slice(4));
  } else if (suite === 'collections') {
    await captureCollections(browser, base, output);
  } else if (suite === 'enrichment') {
    await captureEnrichment(browser, base, output);
  } else if (suite === 'csv-import') {
    await captureCsvImport(browser, base, output);
  } else if (suite === 'comments') {
    await captureComments(browser, base, output);
  } else if (suite === 'random') {
    await captureRandomSelection(browser, base, output);
  } else if (suite === 'sagas') {
    await captureSagas(browser, base, output);
  } else if (suite === 'ordering') {
    await captureOrdering(browser, base, output);
  } else if (suite === 'portability') {
    await capturePortability(browser, base, output);
  } else if (suite === 'appearance') {
    await captureAppearance(browser, base, output);
  } else if (suite === 'ergonomics') {
    await captureErgonomics(browser, base, output);
  } else if (suite === 'internationalization') {
    await captureInternationalization(browser, base, output);
  } else if (suite === 'discovery') {
    await captureDiscovery(browser, base, output);
  } else if (suite === 'dashboard') {
    await captureDashboard(browser, base, output);
  } else if (suite === 'covers') {
    await captureCovers(browser, base, output);
  } else if (suite === 'tracking') {
    await captureTracking(browser, base, output);
  } else if (suite === 'library') {
    for (const theme of ['light', 'dark']) {
      for (const viewport of [
        { width: 1440, height: 1000 },
        { width: 412, height: 850 },
      ]) {
        const page = await browser.newPage({
          viewport,
          colorScheme: theme,
          reducedMotion: 'reduce',
        });
        try {
          await page.addInitScript(catalogFixture);
          await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
          const capture = async (name) => {
            const layout = await page.evaluate(async () => {
              await document.fonts.ready;
              return {
                theme: document.documentElement.dataset.theme,
                width: document.documentElement.scrollWidth,
                unexpected: globalThis.fixtureUnexpected,
              };
            });
            if (layout.width > viewport.width || layout.theme !== theme || layout.unexpected.length)
              throw new Error(`Unexpected state for ${name}: ${JSON.stringify(layout)}`);
            const filename = `${name}-${theme}-${viewport.width}.png`;
            await page.screenshot({
              path: join(output, filename),
              fullPage: true,
            });
            console.log(filename);
          };
          const addWithoutNavigation = async (title) => {
            const url = page.url();
            const heading = page.getByRole('heading', { name: 'Catalog' });
            const top = await heading.evaluate((element) => element.offsetTop);
            const link = page.getByRole('link').filter({ hasText: title });
            const add = page.getByRole('button', { name: `Add ${title} to my library` });
            await add.click();
            await link.getByText('In my library', { exact: true }).waitFor();
            if (page.url() !== url || (await add.count()) !== 0)
              throw new Error(`Quick add for ${title} must update the result without navigating`);
            const announcement = page
              .getByRole('status')
              .filter({ hasText: 'Existing title added' });
            await announcement.waitFor({ state: 'attached' });
            if (
              (await announcement.evaluate((element) => element.offsetHeight)) > 1 ||
              (await heading.evaluate((element) => element.offsetTop)) !== top
            )
              throw new Error('The quick add announcement must not shift the results');
          };
          const menu = page.locator('.menu-toggle');
          const switchSection = async (name) => {
            if (await menu.isVisible()) await menu.click();
            await page.getByRole('link', { name, exact: true }).click();
          };
          const listResults = page.locator('.catalog-results:not(.grid)');
          const useList = async () => {
            await page.getByRole('button', { name: 'List view' }).click();
            await listResults.waitFor();
          };
          await page.goto(base);
          await page.waitForURL(base + 'dashboard');
          await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
          await switchSection('My library');
          await page.getByRole('heading', { name: 'My library' }).waitFor();
          await page.locator('.catalog-results.grid .catalog-card').first().waitFor();
          const mobile = await menu.isVisible();
          if (mobile) await menu.click();
          await page.getByRole('link', { name: /Active profile: Camille Martin/ }).waitFor();
          await capture('active-profile');
          if (mobile) await page.keyboard.press('Escape');
          await page.goto(base + 'library?empty=1');
          await page.getByText('Your library is empty.', { exact: false }).waitFor();
          await capture('library-empty');
          await page.getByRole('link', { name: 'Add your first title' }).click();
          await page.waitForURL((url) => url.pathname === '/library/new');
          await page.goto(base + 'library');
          await page.locator('.catalog-card').first().waitFor();
          await capture('library-grid');
          await useList();
          await capture('library-list');
          await page.getByRole('link', { name: 'Add a title' }).click();
          await page.waitForURL((url) => url.pathname === '/library/new');
          await page.goto(base + 'library/new');
          await page.getByRole('button', { name: 'Create manually' }).click();
          await page.getByRole('heading', { name: 'Create and add a title' }).waitFor();
          await capture('library-create');
          await page
            .locator('.catalog-form')
            .getByRole('textbox', { name: 'Title', exact: true })
            .fill('New library book');
          await page.getByRole('button', { name: 'Create', exact: true }).click();
          await page.getByText('Title created and added to your library.').waitFor();
          await page.getByRole('link', { name: /Back to my library/ }).click();
          await page.getByRole('link').filter({ hasText: 'New library book' }).waitFor();
          await switchSection('Catalog');
          await listResults.locator('.catalog-card').first().waitFor();

          await page.goto(base + 'catalog/new');
          await page.getByRole('button', { name: 'Create manually' }).click();
          await page.getByRole('heading', { name: 'Create a title' }).waitFor();
          await capture('catalog-create');
          await page
            .locator('.catalog-form')
            .getByRole('textbox', { name: 'Title', exact: true })
            .fill('New catalog book');
          await page.getByRole('button', { name: 'Create', exact: true }).click();
          await page.getByRole('heading', { name: 'New catalog book' }).waitFor();
          await page.getByRole('button', { name: 'Add to library', exact: true }).waitFor();

          await page.goto(base + 'catalog');
          await listResults.locator('.catalog-card').first().waitFor();
          await page.getByRole('button', { name: 'Grid view' }).click();
          await page.locator('.catalog-results.grid .catalog-card').first().waitFor();
          await page.getByRole('button', { name: 'Add Archive of Tides to my library' }).waitFor();
          await capture('catalog-quick-add-grid');
          await addWithoutNavigation('Archive of Tides');
          await useList();
          const alignment = await listResults.locator('li').evaluateAll((rows) =>
            rows.map((row) => {
              const edge = row.getBoundingClientRect().right;
              const chevron = row.querySelector('.card-chevron').getBoundingClientRect();
              const add = row.querySelector('.quick-add')?.getBoundingClientRect();
              return {
                offset: edge - chevron.right,
                width: chevron.width,
                overlap: (add?.right ?? 0) > chevron.left,
              };
            }),
          );
          if (
            alignment.some(
              ({ offset, width, overlap }) =>
                Math.abs(offset - alignment[0].offset) > 1 || !width || overlap,
            )
          )
            throw new Error(
              `List rows must reserve space for quick add and align chevrons: ${JSON.stringify(alignment)}`,
            );
          await capture('catalog-quick-add-list');
          await addWithoutNavigation('City of Lanterns');
          await switchSection('My library');
          await listResults.locator('.catalog-card').first().waitFor();
          await page.getByRole('link').filter({ hasText: 'City of Lanterns' }).waitFor();
          await page.getByRole('link').filter({ hasText: 'Archive of Tides' }).click();
          await page.getByRole('button', { name: 'Remove from library' }).waitFor();
          await capture('library-detail');
          await page.getByRole('link', { name: 'Edit details' }).click();
          await page.getByRole('heading', { name: 'Edit details' }).waitFor();
          await page.getByRole('link', { name: 'Cancel' }).click();
          await page.getByRole('link', { name: /Back to my library/ }).waitFor();
          await page.getByRole('link', { name: 'Edit details' }).click();
          await page.getByRole('button', { name: 'Save', exact: true }).click();
          await page.getByRole('link', { name: /Back to my library/ }).waitFor();
          await page.getByRole('button', { name: 'Remove from library' }).click();
          await capture('library-removal');
          await page
            .locator('dialog[open]')
            .getByRole('button', { name: 'Remove from library', exact: true })
            .click();
          await page.getByText('Title removed from your library.').waitFor();
          const blockedDelete = page.locator(
            'button[aria-disabled="true"][aria-describedby="delete-restriction"]:enabled',
          );
          await blockedDelete.focus();
          await page.keyboard.press('Enter');
          await page.locator('#delete-restriction:focus').waitFor();
          if (await page.locator('main dialog[open]').count())
            throw new Error('Blocked delete must focus its explanation without opening a dialog');
          await capture('library-delete-blocked');
        } finally {
          await page.close();
        }
      }
    }
  } else if (suite === 'creation') {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    try {
      await page.addInitScript(catalogFixture);
      await page.goto(base + 'catalog?many=1');
      await page.locator('.catalog-card').first().waitFor();
      await page.getByLabel('List view').click();
      await page.waitForTimeout(700);
      const bordersValid = await page.locator('.catalog-results:not(.grid) li').evaluateAll(
        (rows) =>
          rows.length > 1 &&
          rows.every((row) => {
            const style = getComputedStyle(row);
            const link = getComputedStyle(row.querySelector('.catalog-card'));
            return (
              [
                style.borderTopWidth,
                style.borderRightWidth,
                style.borderBottomWidth,
                style.borderLeftWidth,
              ].every((width) => width === '1px') &&
              [
                link.borderTopLeftRadius,
                link.borderTopRightRadius,
                link.borderBottomRightRadius,
                link.borderBottomLeftRadius,
              ].every((radius) => parseFloat(radius) > 0)
            );
          }),
      );
      if (!bordersValid) throw new Error('List rows must have complete borders and rounded links');
      await page.screenshot({ path: join(output, 'creation-list-wide.png') });
      await page.goto(base + 'catalog?genre=SCI-FI');
      const origin = page.locator('.catalog-card').first();
      await origin.waitFor();
      const id = await origin.getAttribute('data-work-id');
      await origin.press('Enter');
      await page.locator('.catalog-detail h1:focus').waitFor();
      const shortcuts = page.locator('.detail-shortcuts');
      const create = shortcuts.getByRole('link', { name: 'Create a title' });
      await create.waitFor();
      const edit = page.getByRole('link', { name: 'Edit details' });
      if ((await edit.count()) !== 1) throw new Error('Expected exactly one detail edit action');
      await page.getByRole('link', { name: /Back to catalog/ }).click();
      await page.waitForURL(base + 'catalog?genre=SCI-FI');
      await page.locator(`[data-work-id="${id}"]:focus`).waitFor();
      await origin.press('Enter');
      await edit.click();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await create.waitFor();
      await create.click();
      await page.getByRole('searchbox', { name: 'Title' }).fill('Test creation');
      await page.getByRole('button', { name: 'Create manually' }).click();
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      await page.locator('.catalog-detail').waitFor();
      await page.getByRole('link', { name: 'Create a title' }).waitFor({ timeout: 5000 });
      await page.screenshot({ path: join(output, 'creation-success-detail.png') });
      await page.getByRole('link', { name: 'Create a title' }).click();
      await page.getByRole('heading', { name: 'Create a title' }).waitFor();
      if ((await page.getByRole('searchbox', { name: 'Title' }).inputValue()) !== '')
        throw new Error('Form is not blank');
      await page.goBack();
      await page.locator('.catalog-detail').waitFor();
      await create.waitFor();
      await edit.waitFor();
    } finally {
      await page.close();
    }
  } else if (suite === 'pagination') {
    for (const [label, width, height] of [
      ['desktop', 1280, 900],
      ['wide', 1920, 1080],
      ['mobile', 390, 844],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.addInitScript(catalogFixture);
        await page.goto(base + 'catalog?many=1');
        await page.locator('.catalog-card').first().waitFor();
        await page.waitForTimeout(600);
        await page.screenshot({ path: join(output, `pagination-${label}-grid.png`) });
        await page.getByLabel('List view').click();
        await page.waitForTimeout(700);
        await page.screenshot({ path: join(output, `pagination-${label}-list.png`) });
      } finally {
        await page.close();
      }
    }
  } else if (suite === 'responsive') {
    for (const width of [360, 390, 1280, 1440, 1920, 2560, 3840]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce',
      });
      try {
        await page.addInitScript(catalogFixture);
        await page.goto(base + 'catalog');
        await page.locator('.catalog-card').first().waitFor();
        const check = async () => {
          const layout = await page.evaluate(() => {
            const rect = (selector) => {
              const element = document.querySelector(selector);
              if (!element) return null;
              const r = element.getBoundingClientRect();
              return { left: r.left, right: r.right, width: r.width };
            };
            return {
              viewport: innerWidth,
              scroll: document.documentElement.scrollWidth,
              sidebar: rect('.sidebar'),
              content: rect('.catalog-page'),
              form: rect('.catalog-form'),
              detail: rect('.catalog-detail'),
              detailStart:
                rect('.catalog-page').left +
                Number.parseFloat(
                  getComputedStyle(document.querySelector('.catalog-page')).paddingLeft,
                ),
            };
          });
          if (layout.scroll > layout.viewport + 1)
            throw new Error(`Overflow at ${width}: ${JSON.stringify(layout)}`);
          if (width > 720 && Math.abs(layout.sidebar.width - 260) > 1)
            throw new Error(`Sidebar at ${width}: ${JSON.stringify(layout)}`);
          if (width >= 1280 && Math.abs(layout.content.width - (width - layout.sidebar.width)) > 2)
            throw new Error(
              `Catalog does not fill main area at ${width}: ${JSON.stringify(layout)}`,
            );
          if (width >= 1280 && layout.form && Math.abs(layout.form.left - layout.detailStart) > 2)
            throw new Error(
              `Form is not aligned with the main content at ${width}: ${JSON.stringify(layout)}`,
            );
          if (layout.detail && layout.detail.width > 1058)
            throw new Error(`Detail exceeds maximum width at ${width}: ${JSON.stringify(layout)}`);
          for (const name of ['content', 'form', 'detail']) {
            const item = layout[name];
            if (item && (item.left < -1 || item.right > width + 1))
              throw new Error(`${name} out of viewport at ${width}`);
          }
        };
        await check();
        if (width === 1920)
          await page.screenshot({ path: join(output, 'responsive-catalog-1920-light.png') });
        await page.getByLabel('List view').click();
        await check();
        await page.goto(base + 'catalog?media_type=FILM');
        await page.locator('.catalog-card[data-work-id$="102"]').click();
        await page.locator('.catalog-detail').waitFor();
        await check();
        await page.locator('.detail-shortcuts a[aria-label="Edit details"]').click();
        await page.locator('#field-directors').waitFor();
        await check();
        if (width === 1920)
          await page.screenshot({
            path: join(output, 'responsive-form-1920-light.png'),
            fullPage: true,
          });
        console.log(`responsive ${width} passed`);
      } finally {
        await page.close();
      }
    }
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
      try {
        await page.addInitScript(profilesFixture);
        await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
        await page.goto(base + 'profiles');
        await page.locator('.profile-list').waitFor();
        await page.screenshot({ path: join(output, `responsive-profiles-1920-${theme}.png`) });
        const catalogPage = await browser.newPage({ viewport: { width: 1920, height: 900 } });
        try {
          await catalogPage.addInitScript(catalogFixture);
          await catalogPage.addInitScript(
            (value) => localStorage.setItem('vault.theme', value),
            theme,
          );
          await catalogPage.goto(base + 'catalog');
          await catalogPage.locator('.catalog-card').first().waitFor();
          await catalogPage
            .locator('.sidebar .theme-toggle:visible')
            .screenshot({ path: join(output, `responsive-theme-${theme}.png`) });
        } finally {
          await catalogPage.close();
        }
      } finally {
        await page.close();
      }
    }
  } else
    for (const [mode, width, height] of [
      ['desktop', 1440, 900],
      ['mobile', 390, 844],
    ]) {
      for (const theme of ['light', 'dark']) {
        for (const selected of suite === 'all' ? ['catalog', 'profiles'] : [suite]) {
          const context = await browser.newContext({
            viewport: { width, height },
            reducedMotion: 'reduce',
          });
          try {
            await context.addInitScript(selected === 'catalog' ? catalogFixture : profilesFixture);
            await context.addInitScript(
              (value) => localStorage.setItem('vault.theme', value),
              theme,
            );
            const page = await context.newPage();
            const assertDisplay = async (selector, expected) => {
              const display = await page
                .locator(selector)
                .evaluate((element) => getComputedStyle(element).display);
              if (display !== expected)
                throw new Error(`${selector}: expected display ${expected}, got ${display}`);
            };
            const navigate = async (target, selector) => {
              await page.goto(base + target);
              await page.locator(selector).first().waitFor();
              await page.evaluate(() => document.fonts.ready);
            };
            const shot = async (view, fullPage = false) => {
              const size = await page.evaluate(() => ({
                actual: document.documentElement.scrollWidth,
                viewport: innerWidth,
                theme: document.documentElement.dataset.theme,
              }));
              if (size.actual > size.viewport || size.theme !== theme)
                throw new Error(`Unexpected viewport or theme: ${JSON.stringify(size)}`);
              const unexpected = await page.evaluate(() => globalThis.fixtureUnexpected ?? []);
              if (unexpected.length)
                throw new Error(`Unexpected mock IPC calls: ${unexpected.join(', ')}`);
              const name = `${selected}-${view}-${mode}-${theme}.png`;
              await page.screenshot({ path: join(output, name), fullPage });
              console.log(name);
            };
            if (selected === 'profiles') {
              await navigate('profiles', '.profile-list');
              await shot('list');
            } else {
              await navigate('catalog', '.catalog-card');
              await assertDisplay(
                mode === 'desktop' ? '.vault-shell.authenticated' : '.mobile-header',
                mode === 'desktop' ? 'grid' : 'flex',
              );
              await assertDisplay('.catalog-results.grid', 'grid');
              await shot('grid');
              if (mode === 'mobile' && theme === 'light') {
                await page.locator('.menu-toggle').click();
                await shot('menu');
                await page.keyboard.press('Escape');
              }
              await page.getByLabel('List view').click();
              await page.locator('.catalog-results:not(.grid)').waitFor();
              await shot('list');
              await page.goto(base + 'catalog?media_type=FILM');
              await page.locator('.catalog-card[data-work-id$="102"]').click();
              await page.locator('.catalog-detail').waitFor();
              await assertDisplay('.detail-hero', 'grid');
              await shot('detail', true);
              await page.locator('.detail-shortcuts a[aria-label="Edit details"]').click();
              await page.locator('#field-directors').waitFor();
              await assertDisplay('.catalog-form form', 'grid');
              await shot('form', true);
              if (mode === 'mobile' && theme === 'light') {
                await page.locator('.genre-picker summary').click();
                await page.locator('.genre-picker').scrollIntoViewIfNeeded();
                await shot('genres');
                await navigate('catalog?genre=SCI-FI', '.catalog-card');
                await page.locator('.filter-toggle').click();
                await shot('filters');
              }
            }
          } finally {
            await context.close();
          }
        }
      }
    }
} finally {
  await browser?.close();
  server.close();
}
