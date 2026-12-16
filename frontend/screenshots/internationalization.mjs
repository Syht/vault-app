import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture } from './profiles-fixture.mjs';

export async function captureInternationalization(browser, base, output) {
  for (const [locale, language, heading] of [
    ['fr-CA', 'fr', 'Vault n’a pas pu démarrer'],
    ['de-DE', 'en', 'Vault could not start'],
  ]) {
    const page = await browser.newPage({ locale });
    try {
      await page.goto(base + 'startup-error.html#database-incompatible');
      await page.locator(`html[lang="${language}"]`).waitFor();
      await page.getByRole('heading', { name: heading }).waitFor();
      await page.locator('#database-incompatible').waitFor();
      assert.equal(await page.title(), 'Vault');
    } finally {
      await page.close();
    }
  }

  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      for (const language of ['en', 'fr']) {
        const page = await browser.newPage({
          viewport: { width, height: width === 390 ? 844 : 900 },
          locale: language === 'fr' ? 'fr-CA' : 'en-GB',
          colorScheme: theme,
          reducedMotion: 'reduce',
        });
        try {
          await page.addInitScript(initializeFixture);
          await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
          await page.goto(base + 'profiles?empty');
          await page.locator(`html[lang="${language}"]`).waitFor();
          const welcome = page.locator('.welcome');
          const firstLaunchSelector = welcome.locator('app-language-selector select');
          await firstLaunchSelector.waitFor();
          const capture = async (scene) => {
            assert.ok(
              await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            );
            await page.screenshot({
              path: join(output, `${scene}-${language}-${theme}-${width}.png`),
            });
          };
          await capture('first-launch');

          const name = welcome.locator('.profile-form input');
          await name.fill('Camille');
          const other = language === 'fr' ? 'en' : 'fr';
          await firstLaunchSelector.selectOption(other);
          await page.locator(`html[lang="${other}"]`).waitFor();
          assert.equal(await name.inputValue(), 'Camille');
          await firstLaunchSelector.selectOption(language);

          await page.goto(base + 'profiles');
          const profileList = page.locator('.profile-list');
          await profileList.waitFor();
          await profileList.evaluate((list) => list.setAttribute('data-mount-check', 'original'));
          const settings = page.locator('.settings-trigger:visible');
          if (!(await settings.count())) {
            await page
              .getByRole('button', { name: /open navigation|ouvrir la navigation/i })
              .click();
          }
          await settings.click();
          const selector = page.locator('.settings-panel app-language-selector select');
          await selector.waitFor();
          await capture('general');

          await selector.selectOption(other);
          await page.locator(`html[lang="${other}"]`).waitFor();
          assert.equal(await profileList.getAttribute('data-mount-check'), 'original');
          await page.reload();
          await profileList.waitFor();
          await page.locator(`html[lang="${other}"]`).waitFor();
        } finally {
          await page.close();
        }
      }
    }
  }
}
