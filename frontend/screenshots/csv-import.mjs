import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';

function installCsvFixture(theme) {
  localStorage.setItem('vault.theme', theme);
  localStorage.setItem('vault.palette', 'indigo');
  localStorage.setItem('vault.language', 'fr');
}

async function captureCsvFollowup(browser, base, output) {
  const dialogOnly = process.argv[3] === 'dialog';
  const viewports = [
    [1440, 960],
    [390, 844],
    [320, 740],
  ];
  for (const [width, height] of viewports) {
    for (const theme of ['dark', 'light']) {
      const windows = width === 1440;
      const page = await browser.newPage({
        ...(!windows
          ? devices['Pixel 7']
          : { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }),
        viewport: { width, height },
        deviceScaleFactor: 1,
        colorScheme: theme,
      });
      try {
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.addInitScript(initializeFixture);
        await page.addInitScript(installCsvFixture, theme);
        await page.goto(`${base}catalog/import`);
        await page.evaluate(hookCsv, true);
        const capture = async (label) => {
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          if (width >= 390)
            await page.screenshot({ path: join(output, `${width}-${theme}-${label}.png`) });
        };
        await page.getByRole('button', { name: 'Livre' }).click();
        const dialog = page.getByRole('dialog', { name: 'CSV' });
        await dialog
          .getByRole('button', { name: 'Copier', exact: true })
          .and(dialog.locator('button:enabled'))
          .waitFor();
        const content = await dialog.getByRole('textbox').inputValue();
        assert.match(content, /^media_type;title;original_title;description;.*;sagas\n/);
        assert.ok(await dialog.getByRole('textbox').evaluate((element) => element.readOnly));
        await dialog.getByRole('button', { name: 'Copier', exact: true }).click();
        await dialog.getByText('Modèle copié.').waitFor();
        assert.equal(
          (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'),
          content,
        );
        await dialog.getByRole('button', { name: 'Télécharger le CSV' }).click();
        await dialog.getByText('CSV enregistré.').waitFor();
        const download = dialog.getByRole('button', { name: 'Télécharger le CSV' });
        const copy = dialog.getByRole('button', { name: 'Copier', exact: true });
        assert.equal(await download.getAttribute('title'), 'Télécharger le CSV');
        assert.equal((await download.innerText()).trim(), '');
        const downloadBox = await download.boundingBox();
        const copyBox = await copy.boundingBox();
        assert.ok(
          Math.abs(downloadBox.y + downloadBox.height / 2 - copyBox.y - copyBox.height / 2) <= 1,
        );
        await capture('modele');
        await dialog.getByRole('button', { name: 'Fermer' }).click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Film', exact: true }).click();
        await dialog
          .getByRole('button', { name: 'Télécharger le CSV' })
          .and(dialog.locator('button:enabled'))
          .waitFor();
        await page.evaluate(() => {
          globalThis.fixtureTemplateError = true;
        });
        await dialog.getByRole('button', { name: 'Télécharger le CSV' }).click();
        await dialog.getByRole('alert').getByText('Impossible d’enregistrer le CSV.').waitFor();
        await page.mouse.click(2, 2);
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Exemple de catalogue mixte' }).click();
        await dialog
          .getByRole('button', { name: 'Copier', exact: true })
          .and(dialog.locator('button:enabled'))
          .waitFor();
        assert.match(await dialog.getByRole('textbox').inputValue(), /sagas;vault_transfer/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (windows) await page.keyboard.press('Escape');
        else await dialog.getByRole('button', { name: 'Fermer' }).click();
        await dialog.waitFor({ state: 'hidden' });
        if (dialogOnly) continue;
        if (!windows) continue;

        assert.equal(
          await page.evaluate(() => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(['test'], 'outside.csv'));
            return document.querySelector('h1').dispatchEvent(
              new DragEvent('drop', {
                dataTransfer: transfer,
                bubbles: true,
                cancelable: true,
              }),
            );
          }),
          false,
        );

        const drop = async (names, type = 'drop') =>
          page.locator('.file-picker').evaluate(
            (element, config) => {
              const transfer = new DataTransfer();
              for (const name of config.names)
                transfer.items.add(new File(['media_type;title\nFILM;Test\n'], name));
              element.dispatchEvent(
                new DragEvent(config.type, {
                  dataTransfer: transfer,
                  bubbles: true,
                  cancelable: true,
                }),
              );
            },
            { names, type },
          );
        await drop(['wrong.txt']);
        await page.getByRole('alert').getByText('Déposez un seul fichier CSV à la fois.').waitFor();
        await drop(['a.csv', 'b.csv']);
        await page.getByRole('alert').getByText('Déposez un seul fichier CSV à la fois.').waitFor();
        await drop(['drop.csv'], 'dragover');
        await page.locator('.drop-active').waitFor();
        await capture('depot');
        await drop(['drop.csv']);
        await page.getByText('drop.csv', { exact: true }).waitFor();
        assert.ok(await page.evaluate(() => globalThis.fixtureDrop > 0));
        const first = page.locator('.review-row', { hasText: 'Les Lumières du soir' });
        const second = page.locator('.review-row', { hasText: 'Double B' });
        const third = page.locator('.review-row', { hasText: 'Double C' });
        await first.getByText('À vérifier', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Suivante' }).click();
        for (const item of [second, third]) {
          await item.locator('summary').click();
          await item.getByRole('combobox', { name: 'Action', exact: true }).selectOption('ignore');
        }
        await page.getByRole('button', { name: 'Précédente' }).click();
        await first.getByText('À créer', { exact: true }).waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Continuer', exact: true }).isDisabled(),
          true,
        );
        await page.getByRole('combobox', { name: 'Afficher les lignes' }).selectOption('excluded');
        await second.locator('summary').click();
        await second.getByRole('combobox', { name: 'Action', exact: true }).selectOption('create');
        await page.getByRole('combobox', { name: 'Afficher les lignes' }).selectOption('all');
        await first.getByText('À vérifier', { exact: true }).waitFor();
        const catalogMatch = page.locator('.review-row', { hasText: 'La Station du nord' });
        await catalogMatch.locator('summary').click();
        const action = catalogMatch.getByRole('combobox', { name: 'Action', exact: true });
        await action.selectOption('existing');
        await catalogMatch.getByRole('checkbox', { name: 'Épisodes' }).check();
        await action.selectOption('ignore');
        await action.selectOption('existing');
        assert.ok(await catalogMatch.getByRole('checkbox', { name: 'Épisodes' }).isChecked());
        await page.getByRole('button', { name: 'Suivante' }).click();
        const referenceA = page.locator('.review-row', { hasText: 'Référence A' });
        const referenceB = page.locator('.review-row', { hasText: 'Référence B' });
        await referenceA.getByText('À vérifier', { exact: true }).waitFor();
        await referenceB.locator('summary').click();
        await referenceB
          .getByRole('combobox', { name: 'Action', exact: true })
          .selectOption('ignore');
        await referenceA.getByText('À créer', { exact: true }).waitFor();
      } finally {
        await page.close();
      }
    }
  }
}

async function captureRecipeFeedback(browser, base, output) {
  for (const [width, height] of [
    [1440, 960],
    [390, 844],
    [320, 740],
  ]) {
    const windows = width === 1440;
    const page = await browser.newPage({
      ...(windows
        ? { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        : devices['Pixel 7']),
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    try {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.addInitScript(initializeFixture);
      await page.addInitScript(installCsvFixture, 'dark');
      await page.goto(`${base}collections`);
      const collections = page.locator('.collections-page');
      const search = collections.getByRole('searchbox');
      const results = collections.locator('ul.saga-rows');
      await results.waitFor();
      const capture = async (label) => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (width >= 390) await page.screenshot({ path: join(output, `${width}-${label}.png`) });
      };
      assert.equal((await search.boundingBox()).width, (await results.boundingBox()).width);
      const collectionsWidth = (await collections.boundingBox()).width;
      if (windows) await capture('collections');
      await page.goto(`${base}catalog`);
      assert.equal((await page.locator('.catalog-page').boundingBox()).width, collectionsWidth);
      await page.evaluate(hookCsv);
      const selector = page.getByRole('dialog', { name: 'Modèles CSV' });
      const preview = page.getByRole('dialog', { name: 'CSV', exact: true });
      const showTemplates = async () => {
        await page.getByRole('button', { name: 'CSV', exact: true }).click();
        await page.getByRole('button', { name: 'Modèles CSV', exact: true }).click();
      };
      await showTemplates();
      await selector.getByRole('button', { name: 'Livre' }).click();
      const copy = preview.getByRole('button', { name: 'Copier', exact: true });
      const download = preview.getByRole('button', { name: 'Télécharger le CSV' });
      await copy.and(preview.locator('button:enabled')).waitFor();
      const geometry = async () =>
        Promise.all([preview.boundingBox(), copy.boundingBox(), download.boundingBox()]);
      const before = await geometry();
      await copy.click();
      await preview.getByRole('status').getByText('Modèle copié.').waitFor();
      assert.deepEqual(await geometry(), before);
      await capture('modale');
      await download.click();
      await preview.getByRole('status').getByText('CSV enregistré.').waitFor();
      assert.deepEqual(await geometry(), before);
      await page.evaluate(() => {
        globalThis.fixtureTemplateError = true;
      });
      await download.click();
      await preview.getByRole('alert').getByText('Impossible d’enregistrer le CSV.').waitFor();
      assert.deepEqual(await geometry(), before);
      if (windows) await page.keyboard.press('Escape');
      else await page.mouse.click(2, 2);
      await preview.waitFor({ state: 'hidden' });
      assert.ok(await selector.isVisible());
      await page.mouse.click(2, 2);
      await selector.waitFor({ state: 'hidden' });
      await showTemplates();
      if (windows) await page.keyboard.press('Escape');
      else await selector.getByRole('button', { name: 'Fermer' }).click();
      await selector.waitFor({ state: 'hidden' });

      await page.getByRole('button', { name: 'CSV', exact: true }).click();
      await page.getByRole('link', { name: 'Importer un catalogue' }).click();
      const browse = page.getByRole('button', { name: 'Parcourir les fichiers' });
      await browse.click();
      const footer = page.locator('.review-footer');
      const status = footer.getByRole('status');
      const proceed = footer.getByRole('button', { name: 'Continuer' });
      const checkAligned = async () => {
        const [text, button] = await Promise.all([status.boundingBox(), proceed.boundingBox()]);
        assert.ok(Math.abs(text.y + text.height / 2 - button.y - button.height / 2) <= 1);
        assert.ok(text.x + text.width <= button.x);
      };
      await status.getByText('3 lignes à traiter').waitFor();
      await checkAligned();
      assert.equal(
        await footer.evaluate((element) => getComputedStyle(element).position),
        'sticky',
      );
      await page.getByRole('button', { name: 'Exclure 3 lignes à traiter' }).click();
      await status.getByText('1 œuvre prête').waitFor();
      await checkAligned();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const [last, bar] = await Promise.all([
        page.locator('.review-row').last().boundingBox(),
        footer.boundingBox(),
      ]);
      assert.ok(last.y + last.height <= bar.y + 1);
      await capture('bandeau');
      await proceed.click();
      await page.getByRole('button', { name: 'Importer 1 œuvre' }).click();
      await page.getByText('Lignes importées : 1.').waitFor();
      if (!windows)
        await page.evaluate(() => {
          globalThis.fixtureCancelPicker = true;
        });
      await page.getByRole('button', { name: 'Importer un autre fichier' }).click();
      await browse.waitFor();
      await browse.and(page.locator('button:enabled')).waitFor();
      assert.equal(await page.evaluate(() => globalThis.fixtureCsvPickerCalls), windows ? 1 : 2);
      assert.equal(await page.getByText('Déposez un fichier CSV ici').isVisible(), windows);
      assert.equal(await page.locator('.review-footer').count(), 0);
    } finally {
      await page.close();
    }
  }
}

export function hookCsv(followup = false) {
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
      batch_title_keys: ['SERIES:evening'],
      source_issue: 'invalid',
      candidates: [],
      sagas: [],
      sources: [],
    },
  ].map((row) => ({
    error: null,
    source_issue: null,
    reference_owner: null,
    batch_title_keys: [],
    ...row,
  }));
  let previews = 0;
  native.invoke = async (command, args) => {
    if (command === 'save_csv_template') {
      if (globalThis.fixtureTemplateError) throw { code: 'unavailable' };
      return args.template === 'book';
    }
    if (command === 'prepare_dropped_catalog_csv' && followup) {
      globalThis.fixtureDrop = args.byteLength;
      return {
        token: 'csv-followup',
        source_name: 'drop.csv',
        rows: [
          rows[1],
          { ...rows[3], source_issue: null },
          ...Array.from({ length: 25 }, (_, index) => ({
            ...rows[0],
            line: index + 10,
            input: work(`Volume ${index + 1}`),
          })),
          { ...rows[3], source_issue: null, line: 40, input: work('Double B') },
          { ...rows[3], source_issue: null, line: 41, input: work('Double C') },
          ...['Référence A', 'Référence B'].map((title, index) => ({
            ...rows[0],
            line: 42 + index,
            input: work(title),
            sources: rows[1].sources.map((source) => ({
              ...source,
              reference: { ...source.reference, external_id: '8913' },
            })),
          })),
        ],
      };
    }
    if (command === 'export_catalog_csv') {
      (globalThis.fixtureCsvExports ??= []).push(args.request.query.title);
      if (globalThis.fixtureCsvExportFailure) throw { code: 'unavailable' };
      return {
        saved: true,
        count: args.request.query.title ? 1 : 3,
        spreadsheet_warning: false,
        saga_name_collision: false,
      };
    }
    if (command === 'prepare_catalog_csv') {
      globalThis.fixtureCsvPickerCalls = (globalThis.fixtureCsvPickerCalls ?? 0) + 1;
      if (globalThis.fixtureCancelPicker) return null;
      const fileRows =
        previews++ === 0
          ? rows
          : [
              ...rows,
              ...Array.from({ length: 26 }, (_, index) => ({
                ...rows[0],
                line: index + 6,
                input: work(`Volume ${index + 1}`),
                batch_title_keys: ['SERIES:evening'],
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
  if (process.argv[3] === 'recipe-feedback') return captureRecipeFeedback(browser, base, output);
  if (['followup', 'dialog'].includes(process.argv[3]))
    return captureCsvFollowup(browser, base, output);
  const exportOnly = process.argv[3] === 'export';
  const menuOnly = process.argv[3] === 'menu';
  for (const [width, height, theme] of [
    [1440, 960, 'dark'],
    [390, 844, 'dark'],
    [320, 740, 'dark'],
    [390, 844, 'light'],
    ...(menuOnly
      ? [
          [320, 740, 'light'],
          [1440, 960, 'light'],
        ]
      : []),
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
      if (menuOnly) {
        const icons = await scope.locator('svg').evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            const control = node.parentElement.getBoundingClientRect();
            return {
              x: box.x,
              width: box.width,
              height: box.height,
              offset: Math.abs(box.y + box.height / 2 - control.y - control.height / 2),
              hidden: node.getAttribute('aria-hidden'),
            };
          }),
        );
        assert.equal(icons.length, 4);
        assert.ok(
          icons.every(
            ({ x, width, height, offset, hidden }) =>
              x === icons[0].x &&
              width === icons[0].width &&
              height === width &&
              width > 0 &&
              offset <= 1 &&
              hidden === 'true',
          ),
        );
        const panel = await scope.boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
        await capture('menu-csv');
        assert.deepEqual(errors, []);
        continue;
      }
      if (exportOnly) {
        const trigger = await menu.boundingBox();
        const panel = await scope.boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
        if (width > 576) {
          assert.ok(Math.abs(panel.x + panel.width - trigger.x - trigger.width) <= 1);
          assert.ok(Math.abs(panel.y - trigger.y - trigger.height - 6.4) <= 1);
        } else {
          const heading = await page.locator('.catalog-heading-actions').boundingBox();
          assert.ok(Math.abs(panel.x + panel.width - heading.x - heading.width) <= 1);
        }
      } else {
        await capture('export-vide');
      }
      await full.click();
      if (exportOnly)
        await page
          .locator('.catalog-success')
          .getByText('Export CSV enregistré, 3 œuvres.', { exact: true })
          .waitFor();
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
      if (exportOnly) {
        await page
          .locator('.catalog-success')
          .getByText('Export CSV enregistré, 1 œuvre.', { exact: true })
          .waitFor();
        await capture('export-succes');
        await page.evaluate(() => {
          globalThis.fixtureCsvExportFailure = true;
        });
        if (await scope.isHidden()) await menu.click();
        await filtered.click();
        await page
          .locator('.notice[role="status"]')
          .getByText('Impossible d’exporter', { exact: false })
          .waitFor();
        assert.equal(await page.locator('.catalog-success').count(), 0);
        assert.deepEqual(errors, []);
        continue;
      }
      if (await scope.isHidden()) await menu.click();
      await scope.getByRole('button', { name: 'Modèles CSV' }).click();
      const templates = page.getByRole('dialog', { name: 'Modèles CSV' });
      await templates.waitFor();
      assert.equal(
        await templates.locator('app-csv-templates button[aria-haspopup="dialog"]').count(),
        7,
      );
      await capture('modeles');
      await templates.getByRole('button', { name: 'Fermer' }).click();
      await menu.click();
      await scope.getByRole('link', { name: 'Importer un catalogue' }).click();
      await page.getByRole('heading', { name: 'Choisir un fichier CSV' }).waitFor();
      await capture('fichier');
      assert.equal(
        await page.locator('app-csv-templates button[aria-haspopup="dialog"]').count(),
        7,
      );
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
      if (await page.evaluate(() => /Windows/i.test(navigator.userAgent))) {
        await page.getByRole('button', { name: 'Parcourir les fichiers' }).click();
      }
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
