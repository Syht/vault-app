import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';

function installCsvFixture(theme) {
  localStorage.setItem('vault.theme', theme);
  localStorage.setItem('vault.palette', 'indigo');
  localStorage.setItem('vault.language', 'fr');
}

function hookCsv() {
  const native = globalThis.__TAURI_INTERNALS__;
  const invoke = native.invoke.bind(native);
  const work = (title) => ({
    title,
    description: null,
    original_title: null,
    release_date: null,
    end_date: null,
    release_state: null,
    genres: ['DRAMA'],
    details: {
      media_type: 'SERIES',
      episodes_count: 12,
      seasons_count: 1,
      creators: [],
      episode_duration: null,
    },
  });
  const rows = [
    { line: 2, input: work('Les Archives des marées'), candidates: [], sagas: [], sources: [] },
    {
      line: 3,
      input: work('La Station du nord'),
      candidates: [
        {
          id: 'existing',
          title: 'La Station du nord',
          release_date: { precision: 'year', year: 2024 },
          identity_matches: [],
          fields: [
            {
              field: 'release_date',
              current: { precision: 'year', year: 2024 },
              proposed: { precision: 'day', year: 2024, month: 4, day: 4 },
              difference: 'more_precise',
              complement: null,
            },
            {
              field: 'seasons_count',
              current: null,
              proposed: 1,
              difference: 'missing',
              complement: null,
            },
            {
              field: 'genres',
              current: ['SCI-FI'],
              proposed: ['DRAMA'],
              difference: 'complementary',
              complement: ['SCI-FI', 'DRAMA'],
            },
            {
              field: 'episodes_count',
              current: 10,
              proposed: 12,
              difference: 'conflicting',
              complement: null,
            },
          ],
        },
      ],
      sagas: [
        {
          name: 'Chroniques des marées',
          candidates: [{ id: 'saga', name: 'Chroniques des marées', work_count: 3 }],
        },
      ],
      sources: [
        {
          reference: { provider: 'tvmaze', namespace: 'show', external_id: '8912' },
          verified_at: '2024-04-04T11:00:00Z',
          attributions: [],
          canonical_url: 'https://www.tvmaze.com/shows/8912',
        },
      ],
    },
    { line: 4, input: null, error: 'release_date', candidates: [], sagas: [], sources: [] },
  ].map((row) => ({
    error: null,
    source_issue: null,
    reference_owner: null,
    batch_duplicate: false,
    ...row,
  }));
  native.invoke = async (command, args) => {
    if (command === 'prepare_catalog_csv')
      return { token: 'csv-fixture', source_name: 'catalogue-partage.csv', rows };
    if (command === 'apply_catalog_csv') {
      globalThis.fixtureCsvDecisions = args.decisions;
      return args.decisions.length;
    }
    return invoke(command, args);
  };
}

export async function captureCsvImport(browser, base, output) {
  for (const [width, height, theme] of [
    [1440, 960, 'dark'],
    [390, 844, 'dark'],
    [320, 740, 'dark'],
    [390, 844, 'light'],
  ]) {
    const page = await browser.newPage({
      ...(width < 500 ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: theme,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture);
      await page.addInitScript(installCsvFixture, theme);
      await page.goto(`${base}catalog`);
      await page.evaluate(hookCsv);
      await page.getByRole('link', { name: 'Importer un catalogue CSV' }).click();
      const capture = async (name) => {
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${width} ${theme} ${name}`,
        );
        if (width >= 390 && theme === 'dark')
          await page.screenshot({ path: join(output, `${width}-${name}.png`) });
      };
      await page.getByRole('heading', { name: 'Choisir un fichier' }).waitFor();
      await capture('fichier');
      await page.getByRole('button', { name: 'Choisir un fichier CSV' }).click();
      const row = page.locator('.review-row').filter({ hasText: 'La Station du nord' });
      await row.locator('summary').click();
      await row.getByRole('combobox', { name: 'Action', exact: true }).selectOption('existing');
      await row.getByRole('checkbox', { name: /Date de sortie/ }).waitFor();
      assert.equal(await row.getByRole('checkbox', { name: /Date de sortie/ }).isChecked(), true);
      assert.equal(await row.getByRole('checkbox', { name: /Épisodes/ }).isChecked(), false);
      await row.getByRole('checkbox', { name: /Genres/ }).check();
      assert.equal(
        await row.getByRole('combobox', { name: /Modification de la liste/ }).inputValue(),
        'complement',
      );
      await capture('comparaison');
      await row.getByRole('heading', { name: 'Sources transférées' }).scrollIntoViewIfNeeded();
      if (width < 1440) await capture('sources-et-saga');
      await page.getByRole('button', { name: 'Passer à la confirmation' }).click();
      await page.getByRole('heading', { name: 'Confirmer l’import' }).waitFor();
      await page.evaluate(() => scrollTo(0, 0));
      await capture('confirmation');
      await page.getByRole('button', { name: 'Appliquer l’import' }).click();
      await page.getByText('Lignes importées : 2.').waitFor();
      const decisions = await page.evaluate(() => globalThis.fixtureCsvDecisions);
      assert.equal(decisions.length, 2);
      assert.deepEqual(
        decisions[1].action.fields.map(({ field }) => field),
        ['release_date', 'seasons_count', 'genres'],
      );
      assert.deepEqual(decisions[1].sagas, [{ index: 0, target: 'saga' }]);
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
    } finally {
      await page.close();
    }
  }
}
