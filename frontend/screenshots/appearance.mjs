import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { initializeFixture as initializeProfiles } from './profiles-fixture.mjs';

const palettes = [
  'indigo',
  'ocean',
  'forest',
  'amber',
  'graphite',
  'lagoon',
  'terracotta',
  'garnet',
  'dusty-rose',
  'plum',
];

async function openAppearance(page, base, compact) {
  await page.goto(base + 'dashboard');
  if (compact) await page.locator('.menu-toggle').click();
  await page.locator('#vault-navigation .settings-trigger').click();
  await page.locator('.settings-category[data-category="appearance"]').click();
}

function option(page, name, value) {
  return page.locator(`label:has(input[name="appearance-${name}"][value="${value}"])`);
}

async function verifyContrast(page, palette, mode) {
  const ratios = await page.evaluate(() => {
    const element = document.documentElement;
    const context = document.createElement('canvas').getContext('2d');
    const styles = getComputedStyle(element);
    const luminance = (token) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = styles.getPropertyValue(token).trim();
      context.fillRect(0, 0, 1, 1);
      const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      return channels.reduce((sum, channel, index) => {
        const value = channel / 255;
        const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        return sum + [0.2126, 0.7152, 0.0722][index] * linear;
      }, 0);
    };
    return [
      ['--accent', '--active-surface'],
      ['--text', '--surface'],
      ['--muted', '--surface'],
      ['--primary-text', '--primary'],
      ['--primary-text', '--primary-hover'],
      ['--danger-text', '--surface'],
    ].map(([first, second]) => {
      const pair = [luminance(first), luminance(second)].sort((left, right) => left - right);
      return { first, second, ratio: (pair[1] + 0.05) / (pair[0] + 0.05) };
    });
  });
  for (const { first, second, ratio } of ratios) {
    assert.ok(ratio >= 4.5, `${palette}/${mode} ${first}/${second} contrast ${ratio.toFixed(2)}`);
  }
}

export async function captureAppearance(browser, base, output) {
  const desktop = await browser.newPage({ viewport: { width: 1080, height: 980 } });
  const samples = [];
  try {
    await desktop.addInitScript(initializeFixture);
    await desktop.addInitScript(() => localStorage.setItem('vault.language', 'en'));
    await openAppearance(desktop, base, false);
    for (const palette of palettes) {
      await option(desktop, 'palette', palette).click();
      const name = await option(desktop, 'palette', palette).getAttribute('title');
      assert.ok(name);
      await desktop.locator('.active-palette').getByText(name, { exact: true }).waitFor();
      for (const mode of ['light', 'dark']) {
        await option(desktop, 'mode', mode).click();
        await desktop.locator(`html[data-palette="${palette}"][data-theme="${mode}"]`).waitFor();
        await verifyContrast(desktop, palette, mode);
        const preview = await desktop.locator('.appearance-preview').screenshot();
        samples.push({ name, mode, preview: preview.toString('base64') });
      }
    }
    await desktop.emulateMedia({ colorScheme: 'dark' });
    await option(desktop, 'mode', 'system').click();
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), null);
    assert.equal(
      await desktop.locator('html').evaluate((node) => getComputedStyle(node).colorScheme),
      'dark',
    );
    await desktop.emulateMedia({ colorScheme: 'light' });
    assert.equal(
      await desktop.locator('html').evaluate((node) => getComputedStyle(node).colorScheme),
      'light',
    );
    await desktop.locator('.appearance-reset').click();
    await desktop.locator('html[data-palette="indigo"]:not([data-theme])').waitFor();
  } finally {
    await desktop.close();
  }

  const board = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  try {
    await board.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Vault appearance</title>
      <style>
        body { margin: 0; padding: 24px; color: #242431; background: #e8e8ee; font: 16px system-ui; }
        h1 { margin: 0 0 18px; font-size: 24px; }
        main { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
        figure { margin: 0; padding: 8px; background: white; border-radius: 6px; }
        figcaption { margin-bottom: 6px; font-weight: 600; }
        img { display: block; width: 100%; }
      </style><h1>Vault · Appearance</h1><main>${samples
        .map(
          ({ name, mode, preview }) => `<figure><figcaption>${name} · ${mode}</figcaption>
          <img alt="" src="data:image/png;base64,${preview}"></figure>`,
        )
        .join('')}</main></html>`);
    await board.locator('body').screenshot({ path: join(output, 'palette-comparison.png') });
  } finally {
    await board.close();
  }

  for (const [width, mode, language, palette] of [
    [1440, 'light', 'en', 'indigo'],
    [1440, 'dark', 'fr', 'lagoon'],
    [390, 'light', 'fr', 'amber'],
    [390, 'dark', 'en', 'plum'],
    [320, 'light', 'fr', 'amber'],
    [320, 'dark', 'fr', 'dusty-rose'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: width < 720 ? 844 : 980 },
      reducedMotion: 'reduce',
    });
    try {
      await page.addInitScript(initializeFixture);
      await page.addInitScript((value) => localStorage.setItem('vault.language', value), language);
      await openAppearance(page, base, width < 720);
      await option(page, 'mode', mode).click();
      const swatches = page.locator('.palette-option');
      const positions = await swatches.evaluateAll((elements) =>
        elements.map((element) => {
          const { top, width, height } = element.getBoundingClientRect();
          return { top, width, height };
        }),
      );
      assert.ok(positions.every((target) => target.width >= 44 && target.height >= 44));
      assert.equal(new Set(positions.map((target) => target.top)).size, width < 720 ? 2 : 1);
      assert.equal(
        positions.filter((target) => target.top === positions[0].top).length,
        width < 720 ? 5 : 10,
      );
      await page.getByRole('radio', { name: /Indigo/ }).focus();
      await page.keyboard.press('ArrowRight');
      await page.locator('html[data-palette="ocean"]').waitFor();
      const previewBefore = await page.locator('.appearance-preview').boundingBox();
      const choice = option(page, 'palette', palette);
      const name = await choice.getAttribute('title');
      assert.ok(name);
      await choice.click();
      await page.locator('.active-palette').getByText(name, { exact: true }).waitFor();
      assert.equal(await page.getByRole('radio', { name, exact: true }).isChecked(), true);
      assert.deepEqual(await page.locator('.appearance-preview').boundingBox(), previewBefore);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({
        path: join(output, `appearance-${language}-${mode}-${width}.png`),
        fullPage: true,
      });
    } finally {
      await page.close();
    }
  }
  const name = 'Camille Morgan de la Fontaine de Saint-Exupéry avec un nom de profil très long';
  const page = await browser.newPage({
    viewport: { width: 320, height: 844 },
    reducedMotion: 'reduce',
  });
  try {
    await page.addInitScript(initializeProfiles, { activeName: name });
    await page.addInitScript(() => {
      localStorage.setItem('vault.language', 'fr');
      localStorage.setItem('vault.theme', 'dark');
    });
    await page.goto(base + 'profiles');
    await page.locator('.profile-list').getByText(name, { exact: true }).waitFor();
    await page.locator('.menu-toggle').click();
    const profile = page.locator('.sidebar .profile-link');
    assert.ok((await profile.getAttribute('aria-label')).includes(name));
    const dimensions = await profile.locator('strong').evaluate((element) => ({
      height: element.clientHeight,
      fullHeight: element.scrollHeight,
      lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
    }));
    assert.ok(dimensions.height <= 2 * dimensions.lineHeight + 1);
    assert.ok(dimensions.fullHeight > dimensions.height);
    await page.screenshot({ path: join(output, 'long-profile-fr-dark-320.png') });
  } finally {
    await page.close();
  }
  console.log('Verified twenty appearance combinations, six layouts and the long profile name.');
}
