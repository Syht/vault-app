import assert from 'node:assert/strict';
import { join } from 'node:path';
import { initializeFixture as initializeCatalog } from './catalog-fixture.mjs';
import { initializeFixture } from './profiles-fixture.mjs';

async function chooseLanguage(page, selector, language) {
  const trigger = selector.locator('.language-trigger');
  await trigger.focus();
  await trigger.press('ArrowDown');
  const option = selector.locator(`[role="menuitemradio"][lang="${language}"]`);
  await option.waitFor();
  await page.keyboard.press(language === 'fr' ? 'Home' : 'End');
  // Use the focused item for the keyboard activation regardless of the initial selection.
  if (!(await option.evaluate((element) => element === document.activeElement))) {
    await page.keyboard.press('ArrowDown');
  }
  assert.ok(await option.evaluate((element) => element === document.activeElement));
  await page.keyboard.press('Enter');
  await page.locator(`html[lang="${language}"]`).waitFor();
  await selector.getByRole('menu').waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate((element) => element === document.activeElement));
}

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

  for (const [width, theme, language] of [
    [1280, 'light', 'en'],
    [1280, 'dark', 'fr'],
    [390, 'light', 'fr'],
    [390, 'dark', 'en'],
  ]) {
    const mobile = width === 390;
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      locale: language === 'fr' ? 'fr-CA' : 'en-GB',
      colorScheme: theme,
      reducedMotion: 'reduce',
    });
    try {
      await page.addInitScript(initializeFixture);
      await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
      await page.goto(base + 'profiles?empty');
      await page.locator(`html[lang="${language}"]`).waitFor();
      const capture = async (scene) => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({ path: join(output, `${scene}-${language}-${theme}-${width}.png`) });
      };
      const firstLaunchSelector = page.locator('.header-inner app-language-selector');
      const trigger = firstLaunchSelector.locator('.language-trigger');
      await trigger.waitFor();
      await capture('first-launch');
      await trigger.click();
      const menu = firstLaunchSelector.getByRole('menu');
      await menu.waitFor();
      await menu
        .locator(`[role="menuitemradio"][lang="${language}"][aria-checked="true"]`)
        .waitFor();
      if ((!mobile && theme === 'light') || (mobile && theme === 'dark')) {
        await capture('language-menu');
      }
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      assert.ok(await trigger.evaluate((element) => element === document.activeElement));

      const name = page.locator('.welcome .profile-form input');
      await name.fill('Camille');
      const other = language === 'fr' ? 'en' : 'fr';
      await chooseLanguage(page, firstLaunchSelector, other);
      assert.equal(await name.inputValue(), 'Camille');
      await chooseLanguage(page, firstLaunchSelector, language);

      await page.goto(base + 'profiles');
      const profileList = page.locator('.profile-list');
      await profileList.waitFor();
      await profileList.evaluate((list) => list.setAttribute('data-mount-check', 'original'));
      const settings = page.locator('.settings-trigger:visible');
      await settings.waitFor();
      if ((!mobile && theme === 'light') || (mobile && theme === 'dark')) await capture('gear');
      await settings.press('Enter');
      const workspace = page.locator('.settings-workspace');
      await workspace.waitFor();
      assert.equal(await profileList.isVisible(), false);
      if (mobile) {
        if (theme === 'light') await capture('categories');
        await workspace.locator('.settings-category').click();
      }
      const selector = workspace.locator('app-language-selector');
      await selector.waitFor();
      await capture('general');
      await chooseLanguage(page, selector, other);
      if (mobile) {
        await workspace.locator('.settings-back').click();
        await workspace.locator('.settings-category').waitFor();
      }
      if (mobile) await workspace.locator('.settings-back').click();
      else await settings.click();
      await profileList.waitFor();
      assert.equal(await profileList.getAttribute('data-mount-check'), 'original');
      assert.ok(await settings.evaluate((element) => element === document.activeElement));
      await page.reload();
      await profileList.waitFor();
      await page.locator(`html[lang="${other}"]`).waitFor();
    } finally {
      await page.close();
    }
  }

  const draftPage = await browser.newPage({ viewport: { width: 1280, height: 600 }, locale: 'en' });
  try {
    await draftPage.addInitScript(initializeCatalog);
    await draftPage.goto(base + 'catalog/new');
    await draftPage.getByRole('button', { name: 'Create manually' }).click();
    const draft = draftPage
      .locator('.catalog-form-grid input[type=text], .catalog-form-grid input:not([type])')
      .first();
    await draft.fill('Unsaved title');
    const gear = draftPage.locator('.settings-trigger:visible');
    await draftPage.evaluate(() => window.scrollTo(0, 100));
    const before = await draftPage.evaluate(() => scrollY);
    assert.ok(before > 0);
    await gear.evaluate((button) => button.click());
    const workspace = draftPage.locator('.settings-workspace');
    await chooseLanguage(draftPage, workspace.locator('app-language-selector'), 'fr');
    await draftPage.keyboard.press('Escape');
    await draft.waitFor();
    assert.equal(await draft.inputValue(), 'Unsaved title');
    assert.equal(new URL(draftPage.url()).pathname, '/catalog/new');
    await draftPage.waitForFunction((position) => Math.abs(scrollY - position) < 2, before);
    await draftPage.screenshot({
      path: join(output, 'creation-fr-light-1280.png'),
      fullPage: true,
    });
  } finally {
    await draftPage.close();
  }

  const discoveryPage = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: 'en',
  });
  try {
    await discoveryPage.addInitScript(initializeCatalog, { discovery: true });
    await discoveryPage.goto(base + 'catalog?title=Dune');
    const filter = discoveryPage.getByRole('searchbox');
    await filter.waitFor();
    assert.equal(await filter.inputValue(), 'Dune');
    await discoveryPage.getByRole('button', { name: 'List view' }).click();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await discoveryPage.locator('#vault-navigation nav a[href^="/catalog"]').click();
    assert.equal(await filter.inputValue(), 'Dune');
    assert.equal(
      await discoveryPage.getByRole('button', { name: 'List view' }).getAttribute('aria-pressed'),
      'true',
    );
    await discoveryPage.screenshot({ path: join(output, 'catalog-en-light-1280.png') });
    await discoveryPage.goto(base + 'catalog/new');
    const query = discoveryPage.getByRole('searchbox', { name: /^(Title|Titre)$/ });
    await query.fill('Dune');
    const search = discoveryPage.getByRole('button', { name: 'Search online' });
    await search.click();
    const results = discoveryPage.locator('[aria-labelledby="external-results-heading"]');
    const candidate = results.getByRole('button', { name: /Dune Messiah/ });
    await candidate.waitFor();
    await discoveryPage.evaluate(() => (globalThis.fixtureHoldOnlineSearch = true));
    await search.click();
    await results.getByText('Searching Open Library…').waitFor();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    const workspace = discoveryPage.locator('.settings-workspace');
    await chooseLanguage(discoveryPage, workspace.locator('app-language-selector'), 'fr');
    await discoveryPage.evaluate(() => globalThis.fixtureRejectOnlineSearch());
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await results.getByText(/résultats précédents/).waitFor();
    assert.equal(await query.inputValue(), 'Dune');
    await discoveryPage.screenshot({ path: join(output, 'discovery-fr-light-1280.png') });
    await candidate.click();
    await discoveryPage.locator('.edition-panel').waitFor();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await discoveryPage.locator('.edition-panel').waitFor();
    await discoveryPage.getByRole('button', { name: 'Prévisualiser l’œuvre', exact: true }).click();
    await discoveryPage.locator('.catalog-form').waitFor();
    await discoveryPage.screenshot({
      path: join(output, 'preview-fr-light-1280.png'),
      fullPage: true,
    });
  } finally {
    await discoveryPage.close();
  }

  for (const [width, language, theme] of [
    [1280, 'fr', 'dark'],
    [390, 'en', 'light'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      locale: language,
      colorScheme: theme,
      userAgent:
        width === 390 ? 'Mozilla/5.0 (Android 14) Chrome/130 Mobile Safari/537.36' : undefined,
    });
    try {
      await page.addInitScript(initializeCatalog, { tracking: true, dashboard: 'populated' });
      await page.addInitScript((value) => localStorage.setItem('vault.theme', value), theme);
      const capture = async (scene) => {
        await page.locator('.shell-content h1').first().waitFor();
        await page.screenshot({ path: join(output, `${scene}-${language}-${theme}-${width}.png`) });
      };
      await page.goto(base + 'dashboard');
      await capture('dashboard');
      await page.goto(base + 'library');
      await capture('library');
      await page.goto(base + 'catalog');
      await page.locator('.card-title').first().waitFor();
      await page.locator('.card-title').first().click();
      await capture('detail');
      if (width === 390) {
        await page.goto(base + 'catalog');
        await page.getByRole('searchbox').fill('Dune');
        const gear = page.locator('.mobile-header .settings-trigger');
        await gear.click();
        await page.waitForURL(/title=Dune/);
        await page.locator('.settings-category').click();
        await page.locator('.settings-general').waitFor();
        await page.evaluate(() => history.back());
        await page.locator('.settings-category').waitFor();
        await page.evaluate(() => history.back());
        await page.locator('.settings-workspace').waitFor({ state: 'hidden' });
        await page.waitForFunction(
          () => document.querySelector('input[type=search]')?.value === 'Dune',
        );
        await gear.click();
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.locator('#vault-navigation nav a[href^="/library"]').click();
        await page.waitForURL(/\/library(?:\?|$)/);
      }
    } finally {
      await page.close();
    }
  }
}
