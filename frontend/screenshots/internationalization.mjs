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
      await page.addInitScript(initializeFixture, {
        activeName:
          mobile && theme === 'dark' ? 'Camille' + 'LongName'.repeat(6) : 'Camille Martin',
      });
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
      await trigger.click();
      const menu = firstLaunchSelector.getByRole('menu');
      await menu.waitFor();
      await menu
        .locator(`[role="menuitemradio"][lang="${language}"][aria-checked="true"]`)
        .waitFor();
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
      const menuToggle = page.locator('.menu-toggle');
      const settings = page.locator('#vault-navigation .settings-trigger');
      if (mobile) {
        assert.equal(await page.locator('.mobile-header .settings-trigger').count(), 0);
        await menuToggle.click();
      }
      await settings.waitFor();
      const profile = page.locator('#vault-navigation .profile-link');
      await profile.waitFor();
      assert.equal(
        await settings.evaluate((gear) =>
          gear.nextElementSibling?.classList.contains('profile-link'),
        ),
        true,
      );
      assert.equal(await profile.evaluate((row) => row.scrollWidth <= row.clientWidth), true);
      await capture('gear');
      if (mobile && theme === 'dark') {
        await page.setViewportSize({ width: 640, height: 300 });
        await profile.scrollIntoViewIfNeeded();
        const bounds = await profile.boundingBox();
        assert.ok(
          bounds && bounds.y >= 0 && bounds.y + bounds.height <= 301,
          `Profile row outside the short mobile viewport: ${JSON.stringify(bounds)}`,
        );
        await page.setViewportSize({ width, height: 844 });
      }
      await settings.press('Enter');
      const workspace = page.locator('.settings-workspace');
      await workspace.waitFor();
      assert.equal(await settings.getAttribute('aria-pressed'), 'true');
      assert.equal(await profileList.isVisible(), false);
      if (mobile) {
        await workspace.locator('.settings-category[data-category="general"]').click();
      }
      const selector = workspace.locator('app-language-selector');
      await selector.waitFor();
      await chooseLanguage(page, selector, other);
      if (mobile) {
        await workspace.locator('.settings-back').click();
        await workspace.locator('.settings-category[data-category="general"]').waitFor();
      }
      if (mobile) await workspace.locator('.settings-back').click();
      else await settings.click();
      await profileList.waitFor();
      assert.equal(await profileList.getAttribute('data-mount-check'), 'original');
      assert.ok(
        await (mobile ? menuToggle : settings).evaluate(
          (element) => element === document.activeElement,
        ),
      );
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
    await draftPage.getByRole('button', { name: 'Créer', exact: true }).waitFor();
    await draftPage.getByText('0 sélectionné', { exact: true }).waitFor();
    await draftPage.screenshot({
      path: join(output, 'creation-fr-light-1280.png'),
      fullPage: true,
    });
    await draftPage.locator('#vault-navigation .profile-link').click();
    const discard = draftPage.getByRole('dialog', { name: 'Abandonner les modifications ?' });
    const continueEditing = discard.getByRole('button', { name: 'Continuer la modification' });
    await continueEditing.waitFor();
    assert.ok(await continueEditing.evaluate((element) => element === document.activeElement));
    await draftPage.screenshot({ path: join(output, 'discard-draft-fr-light-1280.png') });
    await draftPage.keyboard.press('Escape');
    await discard.waitFor({ state: 'hidden' });
    assert.equal(await draft.inputValue(), 'Unsaved title');
    await draftPage.getByRole('link', { name: 'Annuler', exact: true }).click();
    await discard.getByRole('button', { name: 'Abandonner', exact: true }).click();
    await draftPage.waitForURL(/\/catalog(?:\?|$)/);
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
    await candidate.click();
    await discoveryPage.locator('.edition-panel').waitFor();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await discoveryPage.locator('.desktop-settings-trigger').click();
    await discoveryPage.locator('.edition-panel').waitFor();
    await discoveryPage.getByRole('button', { name: 'Prévisualiser l’œuvre', exact: true }).click();
    await discoveryPage.locator('.catalog-form').waitFor();
    await discoveryPage.getByRole('button', { name: 'Créer', exact: true }).waitFor();
    await discoveryPage.getByText(/Valeurs sources.*Open Library/i).waitFor();
    await discoveryPage.screenshot({
      path: join(output, 'preview-fr-light-1280.png'),
      fullPage: true,
    });
  } finally {
    await discoveryPage.close();
  }

  const androidPage = await browser.newPage({
    viewport: { width: 390, height: 900 },
    locale: 'en',
    colorScheme: 'dark',
    userAgent: 'Mozilla/5.0 (Android 14) Chrome/130 Mobile Safari/537.36',
  });
  try {
    await androidPage.addInitScript(initializeCatalog);
    await androidPage.goto(base + 'catalog');
    await androidPage.getByRole('searchbox').fill('Dune');
    const gear = androidPage.locator('#vault-navigation .settings-trigger');
    await androidPage.locator('.menu-toggle').click();
    await gear.click();
    await androidPage.waitForURL(/title=Dune/);
    await androidPage.setViewportSize({ width: 900, height: 600 });
    await androidPage.locator('.settings-general').waitFor();
    await androidPage.setViewportSize({ width: 390, height: 900 });
    await androidPage.locator('.settings-general').waitFor({ state: 'hidden' });
    await androidPage.locator('.settings-category[data-category="general"]').click();
    await androidPage.locator('.settings-general').waitFor();
    await androidPage.evaluate(() => history.back());
    await androidPage.locator('.settings-category[data-category="general"]').waitFor();
    await androidPage.evaluate(() => history.back());
    await androidPage.locator('.settings-workspace').waitFor({ state: 'hidden' });
    await androidPage.waitForFunction(
      () => document.querySelector('input[type=search]')?.value === 'Dune',
    );
    await androidPage.locator('.catalog-button').click();
    await androidPage.getByRole('button', { name: 'Create manually' }).click();
    const title = androidPage.locator('.catalog-form input[required]');
    await title.fill('Android draft');
    await androidPage.evaluate(() => history.back());
    const discard = androidPage.getByRole('dialog', { name: 'Discard changes?' });
    await discard.getByText('Unsaved changes will be lost.').waitFor();
    await androidPage.screenshot({ path: join(output, 'discard-draft-en-dark-390.png') });
    await discard.getByRole('button', { name: 'Continue editing' }).click();
    await androidPage.waitForURL(/\/catalog\/new\?title=Dune/);
    assert.equal(await title.inputValue(), 'Android draft');
    await androidPage.evaluate(() => history.back());
    await discard.getByRole('button', { name: 'Discard', exact: true }).click();
    await androidPage.locator('.catalog-button').waitFor();
    assert.equal(await androidPage.getByRole('searchbox').inputValue(), 'Dune');
    await androidPage.locator('.menu-toggle').click();
    await gear.click();
    await androidPage.setViewportSize({ width: 1280, height: 900 });
    await androidPage.locator('#vault-navigation nav a[href^="/library"]').click();
    await androidPage.waitForURL(/\/library(?:\?|$)/);
  } finally {
    await androidPage.close();
  }
}
