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
    {
      line: 5,
      input: work('Les Lumières du soir'),
      batch_duplicate: true,
      candidates: [],
      sagas: [],
      sources: [],
    },
  ].map((row) => ({
    error: null,
    source_issue: null,
    reference_owner: null,
    batch_duplicate: false,
    ...row,
  }));
  let previews = 0;
  native.invoke = async (command, args) => {
    if (command === 'export_catalog_csv') {
      (globalThis.fixtureCsvExports ??= []).push(args.request.query.title);
      return {
        saved: true,
        count: args.request.query.title ? 1 : 3,
        spreadsheet_warning: false,
        saga_name_collision: false,
      };
    }
    if (command === 'prepare_catalog_csv') {
      const fileRows =
        previews++ === 0
          ? rows
          : [
              ...rows,
              ...Array.from({ length: 26 }, (_, index) => ({
                ...rows[0],
                line: index + 6,
                input: work(`Volume ${index + 1}`),
                batch_duplicate: true,
              })),
            ];
      return { token: 'csv-fixture', source_name: 'catalogue-partage.csv', rows: fileRows };
    }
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
      await page.goto(`${base}catalog?title=Inexistant`);
      await page.evaluate(hookCsv);
      const capture = async (name) => {
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${width} ${theme} ${name}`,
        );
        if (width >= 390 && theme === 'dark')
          await page.screenshot({ path: join(output, `${width}-${name}.png`) });
      };
      const menu = page.getByRole('button', { name: 'CSV', exact: true });
      const scope = page.locator('#catalog-csv-actions');
      const full = scope.getByRole('button', { name: 'Exporter le catalogue', exact: true });
      const filtered = scope.getByRole('button', { name: 'Exporter les résultats filtrés' });
      await page.getByText('Aucun résultat.', { exact: false }).waitFor();
      const filters = page.locator('.catalog-filters');
      const position = await filters.boundingBox();
      await menu.click();
      await scope
        .locator('button:enabled')
        .filter({ hasText: /^\s*Exporter le catalogue\s*$/ })
        .waitFor();
      assert.equal(await filtered.isDisabled(), true);
      assert.deepEqual(await filters.boundingBox(), position);
      await capture('export-vide');
      await full.click();
      await page.getByRole('searchbox').fill('Archive');
      await page.waitForURL(/title=Archive/);
      await menu.click();
      await scope
        .locator('button:enabled')
        .filter({ hasText: /^\s*Exporter les résultats filtrés\s*$/ })
        .waitFor();
      await capture('menu-csv');
      await filtered.click();
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureCsvExports), [null, 'Archive']);
      if (await scope.isHidden()) await menu.click();
      await scope.getByRole('button', { name: 'Modèles CSV' }).click();
      const templates = page.getByRole('dialog', { name: 'Modèles CSV' });
      await templates.waitFor();
      assert.equal(await templates.locator('a[download]').count(), 7);
      await capture('modeles');
      await templates.getByRole('button', { name: 'Fermer' }).click();
      await menu.click();
      await scope.getByRole('link', { name: 'Importer un catalogue' }).click();
      await page.getByRole('heading', { name: 'Choisir un fichier CSV' }).waitFor();
      await capture('fichier');
      assert.equal(await page.locator('app-csv-templates a[download]').count(), 7);
      await page.getByRole('button', { name: 'Parcourir les fichiers' }).click();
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
      await row.locator('summary').click();
      assert.equal(
        await page
          .locator('.row-status')
          .allTextContents()
          .then((items) => items.map((item) => item.trim()).join('|')),
        'À créer|À enrichir|Invalide|À vérifier',
      );
      await page.evaluate(() => scrollTo(0, 0));
      await capture('verification');
      assert.equal(
        await page.getByRole('button', { name: 'Continuer', exact: true }).isDisabled(),
        true,
      );
      await page.getByText('2 lignes à traiter', { exact: true }).waitFor();
      await row.locator('summary').click();
      const comparison = row.locator('.fields');
      await comparison.evaluate((node) => node.scrollIntoView({ block: 'start' }));
      const checkboxAtRight = await comparison
        .locator('.field')
        .first()
        .evaluate((field) => {
          const label = field.querySelector('.field-name span').getBoundingClientRect();
          const box = field.querySelector('input').getBoundingClientRect();
          return box.left > label.left && box.top < label.bottom;
        });
      assert.equal(checkboxAtRight, true);
      await capture('comparaison');
      assert.equal(
        await row.getByRole('combobox', { name: 'Chroniques des marées' }).inputValue(),
        'saga',
      );
      await row
        .getByRole('heading', { name: 'Sources transférées' })
        .evaluate((node) => node.scrollIntoView({ block: 'start' }));
      if (width < 1440) await capture('sources-et-saga');
      await page.getByRole('combobox', { name: 'Afficher les lignes' }).selectOption('ready');
      await page.getByRole('button', { name: 'Exclure 2 lignes à traiter', exact: true }).click();
      await page.getByRole('button', { name: 'Continuer', exact: true }).click();
      await page.getByRole('heading', { name: 'Confirmer l’import' }).waitFor();
      await page.evaluate(() => scrollTo(0, 0));
      await capture('confirmation');
      await page.getByRole('button', { name: 'Importer 2 œuvres' }).click();
      await page.getByText('Lignes importées : 2.').waitFor();
      assert.deepEqual(await page.locator('[data-result]').allTextContents(), ['1', '1', '2']);
      await capture('bilan');
      const decisions = await page.evaluate(() => globalThis.fixtureCsvDecisions);
      assert.equal(decisions.length, 2);
      assert.deepEqual(
        decisions[1].action.fields.map(({ field }) => field),
        ['release_date', 'seasons_count', 'genres'],
      );
      assert.deepEqual(decisions[1].sagas, [{ index: 0, target: 'saga' }]);
      await page.getByRole('button', { name: 'Importer un autre fichier' }).click();
      await page.getByRole('button', { name: 'Suivante' }).click();
      await page.getByRole('button', { name: 'Exclure 29 lignes à traiter', exact: true }).click();
      await page.getByRole('option', { name: 'Exclues (29)' }).waitFor({ state: 'attached' });
      await page.getByRole('combobox', { name: 'Afficher les lignes' }).selectOption('ready');
      await page.locator('.review-row', { hasText: 'Les Archives des marées' }).waitFor();
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
    } finally {
      await page.close();
    }
  }
}
