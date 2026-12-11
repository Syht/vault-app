import { chromium } from 'playwright';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, resolve, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeFixture as catalogFixture } from './catalog-fixture.mjs';
import { initializeFixture as profilesFixture } from './profiles-fixture.mjs';

const frontend = resolve(fileURLToPath(new URL('..', import.meta.url)));
const assets = resolve(frontend, process.env.VAULT_SCREENSHOT_ASSETS ?? 'dist/vault-app/browser');
const output = resolve(frontend, '../.agent/screenshots/l6-5');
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
const suite = process.argv[2] ?? 'all';
if (!['all', 'catalog', 'profiles'].includes(suite))
  throw new Error('Choose all, catalog or profiles');
await readFile(join(assets, 'index.html'));
await mkdir(output, { recursive: true });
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
  browser = await chromium.launch();
  const base = `http://127.0.0.1:${server.address().port}/`;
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
          await context.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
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
              await page.locator('.menu-close').click();
            }
            await page.getByLabel('List view').click();
            await page.locator('.catalog-results:not(.grid)').waitFor();
            await shot('list');
            await page.locator('.catalog-card[href$="102"]').click();
            await page.locator('.catalog-detail').waitFor();
            await assertDisplay('.detail-hero', 'grid');
            await shot('detail', true);
            await page.locator('.catalog-detail .dialog-actions a').click();
            await page.locator('#field-director').waitFor();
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
