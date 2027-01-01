import { positiveContrast, csvChoices, backupActions, pickerTouch } from './convergence.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';
import { interactionGuards, pickerWrites, interactionRecovery } from './interactions.mjs';
import { visualRoles } from './visual-roles.mjs';
import { profileConfirmation } from './profile-confirmation.mjs';
import { hookCsv } from './csv-import.mjs';
import { installPortability } from './portability.mjs';
import {
  dialogs,
  importDialog,
  protectedDialogs,
  dialogRecovery,
  dialogFocus,
} from './dialogs.mjs';

const journeys = {
  shell,
  dashboard,
  lists,
  discovery,
  relationships,
  csv,
  coversAndEditing,
  empty,
  draw,
};
// Supplemental references are opt-in. The original matrix stays at 252 cases.
const supplemental = {
  illustrations,
  csvChoices,
  backupActions,
  pickerTouch,
  comparisonDisplay,
  profileConfirmation,
  visualRoles,
  interactionGuards,
  pickerWrites,
  interactionRecovery,
  workDetail,
  dialogs,
  importDialog,
  protectedDialogs,
  dialogRecovery,
  dialogFocus,
};
const sizes = [
  [1440, 900],
  [390, 844],
  [320, 740],
];
const instant = '2026-12-19T12:00:00Z';

export async function captureRegression(browser, base, output, selected) {
  const groups = selected.length ? selected : Object.keys(journeys);
  assert.equal(new Set(groups).size, groups.length);
  const covers = await makeCovers(browser, true);
  const cases = {};
  for (const group of groups) {
    assert.ok(Object.hasOwn(journeys, group) || Object.hasOwn(supplemental, group), group);
    for (const theme of ['light', 'dark']) {
      await Promise.all(
        (group === 'pickerTouch'
          ? sizes.slice(2)
          : ['backupActions', 'csvChoices'].includes(group)
            ? sizes.slice(1).flatMap((size) => ['fr', 'en'].map((lang) => [...size, lang]))
            : sizes
        ).map(async ([width, height, language]) => {
          const page = await browser.newPage({
            viewport: { width, height },
            deviceScaleFactor: 1,
            hasTouch:
              ['pickerTouch', 'backupActions', 'csvChoices'].includes(group) ||
              (['dialogs', 'importDialog'].includes(group) && width < 500),
            locale: 'en-US',
            timezoneId: 'UTC',
            colorScheme: theme,
            reducedMotion: 'reduce',
          });
          page.setDefaultTimeout(7500);
          const errors = [];
          page.on('pageerror', (e) => errors.push(e.message));
          const fixture = async (options = {}, language = 'en') => {
            await page.addInitScript(initializeFixture, { covers, ...options });
            await page.addInitScript(
              ({ theme, language }) => {
                localStorage.setItem('vault.theme', theme);
                localStorage.setItem('vault.palette', 'indigo');
                localStorage.setItem('vault.language', language);
              },
              { theme, language },
            );
          };
          const check = async () => {
            assert.deepEqual(errors, []);
            assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected ?? []), []);
          };
          const shot = async (id, fullPage = false, hover = null) => {
            const file = `${id}-${width}-${theme}.png`;
            assert.ok(!cases[file]);
            // A list resize schedules a new page size after 180 ms, even on first render.
            if (await page.locator('.catalog-toolbar').count()) await page.waitForTimeout(350);
            if (hover) await hover.hover();
            else await page.mouse.move(0, 0);
            await page.evaluate(async () => {
              await document.fonts.ready;
              await Promise.all(
                [...document.images]
                  .filter((img) => img.currentSrc && (img.complete || img.loading !== 'lazy'))
                  .map((img) => img.decode()),
              );
              await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            });
            // The compositor can still show the preceding frame after the DOM is ready.
            // Settle within one run independently of the reference or any comparison result.
            const frame = () =>
              page.screenshot({ fullPage, animations: 'disabled', caret: 'hide' });
            let previous = await frame();
            for (let attempt = 0; attempt < 4; attempt++) {
              const state = await page.evaluate(layout);
              const png = await frame();
              if (previous.equals(png)) {
                assert.equal(state.theme, theme);
                assert.deepEqual(await page.evaluate(layout), state, file);
                await check();
                await writeFile(join(output, file), png, { flag: 'wx' });
                cases[file] = { group, width, height, fullPage, ...state };
                return;
              }
              previous = png;
            }
            assert.fail('Unstable frames for ' + file);
          };
          try {
            await page.clock.setFixedTime(new Date(instant));
            const journey = journeys[group] ?? supplemental[group];
            await journey({
              page,
              theme,
              fixture,
              shot,
              go: (path) => page.goto(base + path),
              mobile: width < 500,
              width,
              language,
            });
            await check();
          } catch (e) {
            console.error(group, width, theme, page.url(), errors);
            throw e;
          } finally {
            await page.close();
          }
        }),
      );
      console.log(group, theme, Object.keys(cases).length);
    }
  }
  await writeFile(
    join(output, 'index.json'),
    JSON.stringify({ browser: browser.version(), instant, cases }, null, 2),
  );
}

// Record viewport coordinates separately from full-page PNGs, including sticky and focused controls.
function layout() {
  const root = document.documentElement;
  const box = (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height, el.clientWidth, el.scrollWidth];
  };
  return {
    theme: root.dataset.theme,
    palette: root.dataset.palette,
    language: root.lang,
    route: location.pathname + location.search,
    document: [root.scrollWidth, root.scrollHeight, scrollX, scrollY],
    focus: [
      document.activeElement.tagName,
      document.activeElement.getAttribute('aria-label'),
      ...box(document.activeElement),
    ],
    controls: [
      ...document.querySelectorAll(
        'h1,dialog[open],button,a,input,select,textarea,[role=slider],.review-footer',
      ),
    ]
      .filter((el) => el.getClientRects().length)
      .map((el) => [
        el.tagName,
        el.matches(':disabled'),
        getComputedStyle(el).position,
        ...box(el),
      ]),
  };
}

async function workDetail({ page, fixture, go, shot, mobile }) {
  await fixture({ tracking: true });
  for (const [suffix, title, contributor, unit, value] of [
    [3, 'City of Lanterns', 'Nina Hale', 'episode', '4'],
    [4, 'Glass Garden', 'Northlight Studio', 'episode', ''],
    [5, 'Paper Horizon', 'Kei Morita', 'chapter', '8'],
    [6, 'The Night Courier', 'Owen Reed', null, null],
  ]) {
    await go('catalog/00000000-0000-4000-8000-00000000010' + suffix);
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.locator('article').getByText(contributor, { exact: false }).first().waitFor();
    if (unit) assert.equal(await page.locator('#tracking-' + unit).inputValue(), value);
    else assert.equal(await page.getByRole('spinbutton').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('A1-0' + suffix, true);
  }

  const remove = page.locator('.work-actions button.danger');
  await remove.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.work-actions button.danger:focus-visible').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);

  // A normal card return uses different history state from a random draw.
  await page.evaluate(() => {
    localStorage.setItem('vault.catalog.layout', 'list');
    localStorage.setItem(
      'vault.fixture.ordering.00000000-0000-4000-8000-000000000001.catalog',
      JSON.stringify([{ criterion: 'title', direction: 'descending' }]),
    );
  });
  await go('catalog?many=1&title=e&genre=DRAMA&page=1&size=' + (mobile ? 10 : 14));
  const results = page.locator('.catalog-results:not(.grid)');
  await results.waitFor();
  await page.locator('.sort-chip').first().waitFor({ state: 'attached' });
  const ids = () =>
    results
      .locator('[data-work-id]')
      .evaluateAll((cards) => cards.map((card) => card.dataset.workId));
  const before = await ids();
  assert.ok(before.length > 1);
  const url = page.url();
  assert.equal(new URL(url).searchParams.get('page'), '1');
  const card = results.locator('[data-work-id]').nth(1);
  await card.press('Enter');
  await page.locator('article h1:focus-visible').waitFor();
  assert.equal(new URL(page.url()).search, new URL(url).search);
  await page.getByRole('link', { name: /Back to catalog/ }).press('Enter');
  await results.locator('[data-work-id]:focus-visible').waitFor();
  assert.equal(await results.locator(':focus').getAttribute('data-work-id'), before[1]);
  assert.equal(page.url(), url);
  assert.deepEqual(await ids(), before);
  assert.equal(await page.locator('.search-field input').inputValue(), 'e');
  await page.locator('.sort-chip').first().waitFor({ state: 'attached' });
}

async function shell({ page, theme, go, shot, mobile }) {
  await installPortability(page, theme, 'en');
  await go('?empty=1');
  const start = page.locator('.header-preferences').getByRole('button', { name: 'Import data' });
  await start.waitFor();
  await shot('R1-01');
  await start.press('Enter');
  await page.getByText('Import this backup into Vault?').waitFor();
  assert.ok(await page.locator('.welcome button[type=submit]').isDisabled());
  await shot('R8-01');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await start.and(page.locator(':focus')).waitFor();
  await go('?recovery=database-corrupt');
  await page.getByRole('button', { name: 'Import data' }).click();
  const phrase = page.getByRole('textbox', { name: 'Type VAULT to confirm' });
  await phrase.waitFor();
  const restore = page.getByRole('button', { name: 'Restore backup', exact: true });
  assert.ok(await restore.isDisabled());
  await shot('R8-02', true);
  await phrase.fill('VAULT');
  assert.ok(await restore.isEnabled());
  await go('profiles');
  if (mobile) await page.locator('.menu-toggle').click();
  await page.locator('#vault-navigation .settings-trigger').click();
  await page.locator('.settings-category[data-category=general]').click();
  await page.locator('.general-section > h3').last().waitFor();
  await shot('R1-02');
  if (mobile) await page.locator('.settings-back').click();
  await page.locator('.settings-category[data-category=portability]').click();
  const inspect = page.getByRole('button', { name: 'Inspect backup' }).first();
  await inspect.press('Enter');
  await page.locator('.preview h4:focus, .preview h3:focus').waitFor();
  await shot('R8-03');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await inspect.and(page.locator(':focus')).waitFor();
}

async function dashboard({ page, fixture, go, shot }) {
  await fixture({ tracking: true, dashboard: 'populated' });
  await go('dashboard');
  await page.getByText('Season 2 · Episode 4', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.journey img').length >= 2);
  await shot('R1-03', true);
}

async function lists({ page, fixture, go, shot, mobile }) {
  await fixture({ tracking: true });
  await go('catalog?many=1');
  const cards = page.locator('.catalog-card');
  await cards.first().waitFor();
  await page.getByLabel('Grid view').click();
  await page.locator('.catalog-results.grid').waitFor();
  await shot('R2-01');
  await page.getByLabel('List view').click();
  await page.locator('.catalog-results:not(.grid)').waitFor();
  await shot('R2-02');
  const first = await cards.first().getAttribute('data-work-id');
  await page.locator('.pagination button').last().click();
  await page.waitForFunction((old) => {
    const card = document.querySelector('.catalog-card');
    return card && card.dataset.workId !== old;
  }, first);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await shot('R2-07');
  await page.locator('.pagination button').first().click();
  await page.locator(`[data-work-id="${first}"]`).waitFor();
  await go('catalog?genre=SCI-FI');
  const origin = cards.first();
  const id = await origin.getAttribute('data-work-id');
  await origin.press('Enter');
  await page.locator('.catalog-detail h1:focus').waitFor();
  await shot('R3-01', true);
  await page.getByRole('link', { name: /Back to catalog/ }).click();
  await page.waitForURL(
    (url) => url.pathname === '/catalog' && url.searchParams.get('genre') === 'SCI-FI',
  );
  await page.locator(`[data-work-id="${id}"]:focus`).waitFor();
  await go('catalog?title=UnknownXYZ');
  await page.locator('.random-button:disabled').waitFor();
  assert.equal(await cards.count(), 0);
  await page
    .getByText(/No results/)
    .first()
    .waitFor();
  await shot('R2-03');
  await go('library');
  const book = page.getByRole('link', { name: /A Map of Distant Shores/ });
  await book.waitFor();
  await page.getByLabel('Grid view').click();
  await page.locator('.catalog-results.grid').waitFor();
  await shot('R2-04');
  await page.getByLabel('List view').click();
  await page.locator('.catalog-results:not(.grid)').waitFor();
  await shot('R2-05');
  await book.click();
  const rating = page.getByRole('slider', { name: 'My rating' });
  assert.equal(await rating.getAttribute('aria-valuenow'), '8.5');
  await shot('R3-02', true);
  await rating.press('ArrowRight');
  await page.getByText('9.0 / 10', { exact: true }).first().waitFor();
  assert.equal(await rating.getAttribute('aria-valuenow'), '9');
  await shot('R4-01', true);
  await page.getByRole('link', { name: /Back to my library/ }).click();
  await book.waitFor();
  if (mobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByLabel('Genre filter').selectOption('ACTION');
  await page.waitForURL(/genre=ACTION/);
  await shot('R2-06');
}

async function empty({ page, fixture, go, shot }) {
  await fixture({ dashboard: 'empty' });
  await go('dashboard');
  await page
    .getByText(/library is empty|no works in your library/i)
    .first()
    .waitFor();
  await shot('R1-04');
}

async function coversAndEditing({ page, fixture, go, shot }) {
  await fixture({ tracking: true });
  await go('library/00000000-0000-4000-8000-000000000101');
  const options = page.getByRole('button', { name: 'Personal cover options' });
  await page.waitForFunction(
    () => document.querySelector('.detail-hero img')?.naturalWidth === 360,
  );
  await options.click();
  const replace = page.getByRole('button', { name: 'Replace cover' });
  await replace.waitFor();
  await shot('R5-01');
  await options.press('Escape');
  await replace.waitFor({ state: 'hidden' });
  await page.getByRole('link', { name: 'Edit details' }).click();
  await page.waitForFunction(
    () => document.querySelector('.general-cover-layout img')?.naturalWidth === 240,
  );
  const contributor = page.getByRole('button', { name: 'Remove Maya Lowell' });
  await contributor.focus();
  await shot('R6-01', true, page.locator('.genre-tags button').first());
  await page.getByRole('link', { name: 'Cancel' }).click();
  await options.waitFor();
  await options.click();
  await page.getByRole('button', { name: 'Remove cover' }).click();
  await page.waitForFunction(
    () => document.querySelector('.detail-hero img')?.naturalWidth === 240,
  );
  await shot('R5-02');
  await go('catalog/00000000-0000-4000-8000-000000000105/edit');
  await page.getByLabel('Publication format').selectOption('ONE_SHOT');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const removal = page.getByRole('region', { name: 'Confirm changes' });
  await removal.getByText('Chapters', { exact: true }).waitFor();
  await removal.getByText('Volumes', { exact: true }).waitFor();
  await shot('R3-03', true);
}

async function discovery({ page, fixture, go, shot }) {
  await fixture({ discovery: true });
  await go('catalog/new');
  const title = page.getByRole('searchbox', { name: 'Title' });
  await title.fill('Dune');
  const manual = page.getByRole('button', { name: 'Create manually' });
  await manual.waitFor();
  const local = page.getByRole('region', { name: 'Local catalog' });
  await local.getByRole('link', { name: /Dune.*Frank Herbert/ }).waitFor();
  await shot('R5-03');
  const types = page.locator('.type-picker input');
  await types.first().press('ArrowRight');
  await page.locator('.type-picker input:focus:checked').waitFor();
  assert.ok(await types.nth(1).isChecked());
  await local.getByText('No results found in the local catalog.').waitFor();
  await shot('R5-07');
  await types.nth(1).press('ArrowLeft');
  assert.ok(await types.first().isChecked());
  await title.fill('Dune');
  await manual.click();
  await page.getByLabel('Publication status').selectOption('UPCOMING');
  const date = page.getByLabel('Publication date', { exact: true });
  await date.fill('2000');
  await date.blur();
  await page.getByText('The planned start is already past.').waitFor();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const comparison = page.getByRole('region', { name: 'Matching titles' });
  await comparison.getByText('Dune', { exact: true }).waitFor();
  await shot('R3-04', true);
  await comparison.getByRole('button', { name: 'Use existing title' }).click();
  await page.getByRole('heading', { name: 'Dune', exact: true }).waitFor();
  await go('catalog/new');
  await title.fill('Dune');
  await page.getByRole('button', { name: 'Search online' }).click();
  const external = page.getByRole('region', { name: 'Open Library results' });
  const result = external.getByRole('button', { name: /Dune Messiah/ });
  await result.waitFor();
  await external.getByText('Filter results').click();
  await external.getByLabel('Publication year').waitFor();
  await local.getByRole('link', { name: /Dune.*Frank Herbert/ }).waitFor();
  await shot('R5-04', true);
  await result.click();
  await page.locator('.edition-panel select').selectOption('OL27071040M');
  await page.getByRole('button', { name: 'Preview title' }).click();
  await page.getByRole('heading', { name: 'Review Open Library title' }).waitFor();
  assert.ok(await page.getByRole('checkbox', { name: /Add to library/ }).isChecked());
  await page.getByLabel('Publication status').selectOption('COMPLETE');
  await page.locator('h1:focus').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('R5-05', true);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('heading', { name: 'Dune Messiah' }).waitFor();
  await page.getByRole('region', { name: 'Sources' }).waitFor();
  await shot('R5-06', true);
}

async function relationships({ page, fixture, go, shot }) {
  await fixture({ tracking: true, sagaReview: true, collectionPolish: true }, 'fr');
  await go('collections?collectionsFixture=1');
  await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
  const remove = page.getByRole('button', { name: /Retirer de cette collection.*Les Archives/ });
  await remove.waitFor();
  assert.equal(await page.locator('.catalog-card').count(), 2);
  await shot('R6-02', false, remove);
  await page.getByRole('button', { name: 'Gérer la collection' }).click();
  const management = page.getByRole('dialog', { name: 'Gérer la collection' });
  await management.getByRole('button', { name: 'Supprimer la collection' }).click();
  const confirm = page.getByRole('dialog', { name: 'Supprimer la collection' });
  await confirm.waitFor();
  await shot('R6-03');
  await confirm.getByRole('button', { name: 'Annuler' }).click();
  await management.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('link', { name: /Les Archives des marées/ }).click();
  await page.getByText('Une excellente découverte, à revoir avec des amis.').waitFor();
  await page
    .getByRole('region', { name: 'Collections' })
    .getByRole('link', { name: 'Mes films préférés' })
    .waitFor();
  assert.equal(
    await page.getByRole('region', { name: 'Collections' }).getByRole('link').count(),
    2,
  );
  await shot('R3-05', true);
  await page.getByRole('button', { name: 'Modifier le commentaire' }).click();
  const comment = page.getByRole('dialog', { name: 'Mon commentaire' });
  const editor = comment.getByRole('textbox');
  const original = 'Une excellente découverte, à revoir avec des amis.';
  // Autofocus can precede Angular's first write to the textarea.
  await page.waitForFunction(
    (value) => document.querySelector('.comment-dialog[open] textarea')?.value === value,
    original,
  );
  assert.ok(await editor.evaluate((field) => field === document.activeElement));
  assert.equal(await editor.inputValue(), original);
  await editor.fill('Draft only');
  assert.equal(await editor.inputValue(), 'Draft only');
  await shot('R4-02');
  assert.equal(await editor.inputValue(), 'Draft only');
  await comment.getByRole('button', { name: 'Annuler' }).click();
  await comment.waitFor({ state: 'hidden' });
  await page.getByText(original, { exact: true }).waitFor();
  assert.equal(await page.getByText('Draft only').count(), 0);
  await page.getByRole('link', { name: /Retour à la collection/ }).click();
  await remove.waitFor();
  await go('catalog');
  await page.locator('.sort-button').click();
  const add = page.getByRole('dialog').getByLabel('Ajouter un critère');
  await add.selectOption('release_date');
  await add.selectOption('title');
  await shot('R2-08');
  await page.getByRole('dialog').getByRole('button', { name: 'Appliquer' }).click();
  await page.locator('.sort-chip').first().waitFor();
  await page.getByRole('link', { name: /La Carte des rivages/ }).click();
  await page.getByRole('link', { name: 'Les Cartographes de l’inconnu' }).waitFor();
  assert.equal(await page.locator('.work-saga-list li').count(), 2);
  await shot('R6-04', true, page.locator('.work-saga-list li button').first());
  await page.getByRole('button', { name: 'Associer une saga' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Les Mondes de verre/ }).waitFor();
  const search = dialog.getByRole('searchbox');
  const homonym = dialog.getByText(/portent déjà ce nom/);
  await search.fill('Veilleurs\u0085du large');
  await homonym.waitFor();
  await search.fill('Veilleurs\ufeffdu large');
  await homonym.waitFor({ state: 'detached' });
  await search.fill('Veilleurs du large');
  await dialog.getByRole('button', { name: 'Créer « Veilleurs du large »' }).waitFor();
  await shot('R6-05');
}

async function comparisonDisplay({ page, fixture, go, mobile, theme, shot }) {
  await fixture({ enrichment: true }, 'fr');
  const themeButton = page.locator('.theme-toggle:visible');
  async function switchLanguage() {
    if (mobile) await page.locator('.menu-toggle').click();
    await page.locator('#vault-navigation .settings-trigger').click();
    await page.locator('.settings-category[data-category=general]').click();
    await page.locator('.settings-language .language-trigger').click();
    await page.locator('[role=menuitemradio][lang=en]').click();
    await page.locator('html[lang=en]').waitFor();
    if (mobile) {
      await page.locator('.settings-back').click();
      await page.locator('.settings-categories').waitFor();
    }
    await page.keyboard.press('Escape');
    await page.locator('.settings-workspace').waitFor({ state: 'hidden' });
    const other = theme === 'dark' ? 'light' : 'dark';
    for (const [key, next] of [
      ['Enter', other],
      ['Space', theme],
    ]) {
      const action = 'Switch to ' + next + ' theme';
      await themeButton.and(page.getByRole('button', { name: action })).waitFor();
      assert.equal(await themeButton.getAttribute('title'), action);
      await themeButton.press(key);
      await page.locator('html[data-theme=' + next + ']').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('vault.theme')), next);
      assert.ok(await themeButton.evaluate((button) => button.matches(':focus-visible')));
    }
  }
  await go('catalog/import');
  await page.locator('.file-picker').waitFor();
  await page.evaluate(hookCsv);
  await page.getByRole('button', { name: 'Parcourir les fichiers' }).click();
  const row = page.locator('.review-row', { hasText: 'La Station du nord' });
  await row.locator('summary').click();
  await row.getByRole('combobox', { name: 'Action', exact: true }).selectOption('existing');
  await row.getByRole('checkbox', { name: 'Genres' }).check();
  const result = row.locator('.field-mode span');
  await result.filter({ hasText: /Science-fiction et Drame/ }).waitFor();
  await switchLanguage();
  await result.filter({ hasText: /Science fiction and Drama/ }).waitFor();
  assert.equal(await row.locator('.field-mode select').inputValue(), 'complement');
  await positiveContrast(page, "[data-difference='complementary'] .proposed-value > div", theme);
  await shot('ComparisonCSV', true);
  await go('catalog/00000000-0000-4000-8000-000000000102/enrich');
  await page.getByRole('button', { name: 'Rechercher en ligne' }).click();
  await page.locator('#external-39480').click();
  const comparison = page.locator('#enrichment-comparison');
  await comparison.getByText('Aventure et Mystère', { exact: true }).waitFor();
  const choices = () =>
    comparison
      .locator('input')
      .evaluateAll((inputs) => inputs.map((input) => [input.checked, input.disabled]));
  const before = await choices();
  await switchLanguage();
  await comparison.getByText('Adventure and Mystery', { exact: true }).waitFor();
  await comparison.getByText('117 min', { exact: true }).waitFor();
  assert.deepEqual(await choices(), before);
  await positiveContrast(page, '.field-proposed .positive', theme);
  await shot('ComparisonEnrichment', true);
}

async function csv({ page, fixture, go, shot }) {
  await fixture({}, 'fr');
  await go('catalog');
  await page.evaluate(hookCsv);
  const menu = page.getByRole('button', { name: 'CSV', exact: true });
  await menu.click();
  await page.getByRole('button', { name: 'Modèles CSV', exact: true }).click();
  const selector = page.getByRole('dialog', { name: 'Modèles CSV' });
  await selector.getByRole('button', { name: 'Livre' }).click();
  const preview = page.getByRole('dialog', { name: 'CSV', exact: true });
  await preview
    .getByRole('button', { name: 'Copier', exact: true })
    .and(preview.locator('button:enabled'))
    .waitFor();
  await shot('R7-01');
  await page.keyboard.press('Escape');
  await preview.waitFor({ state: 'hidden' });
  assert.ok(await selector.isVisible());
  await page.keyboard.press('Escape');
  await selector.waitFor({ state: 'hidden' });
  await menu.click();
  await page.getByRole('link', { name: 'Importer un catalogue' }).click();
  const browse = page.getByRole('button', { name: 'Parcourir les fichiers' });
  await browse.click();
  const footer = page.locator('.review-footer');
  await footer.getByText('3 lignes à traiter').waitFor();
  assert.equal(await footer.evaluate((el) => getComputedStyle(el).position), 'sticky');
  await shot('R7-02', true);
  await page.getByRole('button', { name: 'Exclure 3 lignes à traiter' }).click();
  await footer.getByText('1 œuvre prête').waitFor();
  await footer.getByRole('button', { name: 'Continuer' }).click();
  const apply = page.getByRole('button', { name: 'Importer 1 œuvre' });
  await apply.waitFor();
  await shot('R7-03');
  await apply.click();
  await page.getByText('1 ligne importée.').waitFor();
  assert.equal(await page.evaluate(() => globalThis.fixtureCsvDecisions.length), 1);
  await shot('R7-04');
  // R7-05 originally lost the review on Busy. Only a confirmed live token permits retry.
  await go('catalog/import');
  await page.evaluate(hookCsv);
  await page.evaluate(() => {
    const native = globalThis.__TAURI_INTERNALS__;
    const invoke = native.invoke.bind(native);
    globalThis.csvAttempts = [];
    native.invoke = async (command, args) => {
      if (command === 'apply_catalog_csv') {
        globalThis.csvAttempts.push(structuredClone(args));
        if (globalThis.csvAttempts.length <= 2) throw { code: 'csv_preview_busy' };
      }
      return invoke(command, args);
    };
  });
  await browse.click();
  await page.getByRole('button', { name: 'Exclure 3 lignes à traiter' }).click();
  await footer.getByRole('button', { name: 'Continuer' }).click();
  await apply.click();
  const retry = page.getByRole('button', { name: 'Réessayer l’import' });
  await retry.waitFor();
  await page
    .getByRole('alert')
    .filter({ hasText: 'Vos choix sont conservés pour cet aperçu' })
    .waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await shot('R7-05');
  assert.equal(await page.evaluate(() => globalThis.csvAttempts.length), 1);
  await retry.click();
  await retry.waitFor();
  assert.equal(await page.evaluate(() => globalThis.csvAttempts.length), 2);
  await retry.press('Enter');
  await page.getByText('1 ligne importée.').waitFor();
  const attempts = await page.evaluate(() => globalThis.csvAttempts);
  assert.deepEqual(attempts, Array(3).fill(attempts[0]));
  assert.equal(attempts[0].decisions.length, 1);

  // The undifferentiated Busy may follow consumption. It must still discard the token.
  await go('catalog/import');
  await page.evaluate(hookCsv);
  await page.evaluate(() => {
    const native = globalThis.__TAURI_INTERNALS__;
    const invoke = native.invoke.bind(native);
    native.invoke = async (command, args) => {
      if (command === 'apply_catalog_csv') throw { code: 'busy' };
      return invoke(command, args);
    };
  });
  await browse.click();
  await page.getByRole('button', { name: 'Exclure 3 lignes à traiter' }).click();
  await footer.getByRole('button', { name: 'Continuer' }).click();
  await apply.click();
  await page.locator('.csv-import > [role=alert]').waitFor();
  assert.ok(await browse.isVisible());
  assert.equal(await retry.count(), 0);
  assert.equal(await footer.count(), 0);
  await go('catalog?title=Archive');
  await page.evaluate(hookCsv);
  await page.locator('.catalog-card').first().waitFor();
  await menu.click();
  const filtered = page.getByRole('button', { name: 'Exporter les résultats filtrés' });
  await filtered.and(page.locator(':enabled')).waitFor();
  await shot('R7-06');
  await filtered.click();
  await page.locator('.catalog-success').waitFor();
  assert.deepEqual(await page.evaluate(() => globalThis.fixtureCsvExports), ['Archive']);
}

async function draw({ page, fixture, go, shot, mobile }) {
  await fixture({ tracking: true });
  await go('library?status=IN_PROGRESS');
  const pick = page.locator('.random-button');
  await pick.and(page.locator(':enabled')).waitFor();
  await page.waitForTimeout(350);
  const url = page.url();
  const ids = () =>
    page.locator('.catalog-card').evaluateAll((cards) => cards.map((card) => card.dataset.workId));
  const before = await ids();
  assert.equal(before.length, 2);
  await page.evaluate(() => {
    const native = globalThis.__TAURI_INTERNALS__;
    const invoke = native.invoke.bind(native);
    globalThis.draws = [];
    native.invoke = async (command, args) => {
      if (command === 'pick_library') {
        globalThis.draws.push(args.request.query.status);
        await new Promise((resolve) => {
          globalThis.releasePick = resolve;
        });
      }
      return invoke(command, args);
    };
  });
  await pick.press('Enter');
  await pick.and(page.locator(':disabled')).waitFor();
  await page.waitForFunction(() => !!globalThis.releasePick);
  await shot('R2-09');
  await pick.evaluate((button) => button.click());
  assert.deepEqual(await page.evaluate(() => globalThis.draws), ['IN_PROGRESS']);
  await page.evaluate(() => globalThis.releasePick());
  await page.locator('.catalog-detail h1:focus').waitFor();
  assert.ok(page.url().includes(before.at(-1)));
  if (mobile) await page.goBack();
  else await page.getByRole('link', { name: /Back to my library/ }).click();
  await pick.and(page.locator(':enabled')).waitFor();
  assert.equal(page.url(), url);
  assert.deepEqual(await ids(), before);
  await shot('R2-10');
}

async function illustrations({ page, fixture, go, shot, mobile, theme }) {
  const images = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/artwork/')) images.push(url.pathname.slice('/artwork/'.length));
  });
  await fixture({ tracking: true, dashboard: 'few' });
  await go('dashboard');
  const shortcut = page.getByRole('link', { name: 'Add a title', exact: true });
  await shortcut.waitFor();
  const box = await shortcut.boundingBox();
  assert.equal(box.width, 44);
  assert.equal(box.height, 44);
  assert.equal(await shortcut.getAttribute('href'), '/library/new');
  assert.equal(await shortcut.innerText(), '');
  await shot('Art-01');
  assert.ok(images.includes('lighthouse-' + theme + '.png'), JSON.stringify(images));
  assert.ok(images.includes('wind-map-' + theme + '.png'));
  assert.equal(images.includes('night-mobile-' + theme + '.png'), !mobile);
  assert.equal(images.length, mobile ? 2 : 3);
  const open = async () => {
    if (mobile) await page.locator('.menu-toggle').click();
    await page.locator('#vault-navigation .settings-trigger').click();
    await page.locator('[data-category="general"]').click();
  };
  await open();
  const panorama = page.getByRole('slider', { name: 'Panorama intensity' });
  const engravings = page.getByRole('slider', { name: 'Sidebar and corner intensity' });
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('vault.illustrations')));
  assert.equal(await panorama.inputValue(), '100');
  assert.equal(await engravings.inputValue(), '50');
  await shot('Art-02', true);
  await panorama.press('Home');
  await engravings.press('Home');
  assert.deepEqual(await stored(), { panoramas: 0, engravings: 0 });
  images.length = 0;
  await go('library');
  await page.locator('.catalog-card').first().waitFor();
  await shot('Art-03');
  assert.deepEqual(images, []);
  await open();
  await engravings.press('End');
  assert.deepEqual(await stored(), { panoramas: 0, engravings: 100 });
  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      Storage.prototype.setItem = save;
      if (key === 'vault.illustrations') throw new DOMException('Denied');
      save.call(this, key, value);
    };
  });
  await panorama.press('ArrowRight');
  await page.locator('.intensities [role=alert]').waitFor();
  assert.equal(await panorama.inputValue(), '0');
  await page.getByRole('button', { name: 'Reset intensities' }).click();
  await page.locator('.intensities [role=alert]').waitFor({ state: 'detached' });
  assert.deepEqual(await stored(), { panoramas: 100, engravings: 50 });
  await go('catalog');
  await page.locator('.catalog-card').first().waitFor();
  await shot('Art-04');
  const background = await page
    .locator('.shell-content')
    .evaluate((element) => getComputedStyle(element, '::before').backgroundImage);
  assert.ok(background.includes('pine-lake-' + theme + '.png'));
  await go('collections');
  await page.locator('.saga-heading > button.primary').click();
  const dialog = page.locator('dialog[open]');
  await dialog.waitFor();
  assert.ok(
    await dialog
      .locator('button')
      .evaluateAll(
        (buttons) =>
          buttons.length > 0 &&
          buttons.every((button) => getComputedStyle(button).boxShadow === 'none'),
      ),
  );
  await shot('Art-05');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}
