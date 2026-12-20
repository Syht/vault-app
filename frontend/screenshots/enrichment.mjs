import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureEnrichment(browser, base, output) {
  const [cover] = await makeCovers(browser);
  const title = 'Les Archives des marées';
  const id = '00000000-0000-4000-8000-000000000102';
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
      await page.addInitScript(initializeFixture, { enrichment: true, covers: [cover] });
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.theme', theme);
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.language', 'fr');
      }, theme);
      const capture = async (label, element) => {
        await element.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (width >= 390 && theme === 'dark') {
          await element.scrollIntoViewIfNeeded();
          await page.mouse.move(0, 0);
          await page.screenshot({ path: join(output, `${width}-${label}.png`) });
        }
      };
      await page.goto(`${base}catalog/${id}?title=Archives`);
      const access = page.getByRole('link', { name: 'Enrichir l’œuvre' });
      await access.waitFor();
      assert.equal(await access.getAttribute('title'), 'Enrichir l’œuvre');
      assert.match(
        await access.evaluate((link) => link.nextElementSibling.getAttribute('aria-label')),
        /Modifier/,
      );
      await capture('fiche', access);
      await access.click();
      const titleField = page.getByRole('searchbox');
      await titleField.waitFor();
      assert.equal(await titleField.inputValue(), title);
      await capture('recherche', titleField);
      await page.getByRole('button', { name: 'Rechercher en ligne' }).click();
      await page.locator('#external-39480').click();
      const date = page.getByRole('checkbox', { name: 'Date de sortie' });
      const duration = page.getByRole('checkbox', { name: /Durée/ });
      await date.waitFor();
      assert.ok(await date.isChecked());
      assert.equal(await duration.isChecked(), false);
      const useCover = page.getByRole('checkbox', { name: 'Utiliser la couverture proposée' });
      await page
        .getByRole('checkbox', { name: 'Utiliser la couverture proposée', checked: true })
        .waitFor();
      if (width < 640) {
        await page.getByRole('button', { name: 'Afficher les champs inchangés' }).click();
        await page.getByRole('checkbox', { name: 'Titre', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Masquer les champs inchangés' }).click();
      }
      await capture('comparaison', page.getByRole('heading', { name: 'Enrichir l’œuvre' }));
      await page.getByRole('button', { name: 'Tout désélectionner' }).click();
      await page.getByRole('checkbox', { name: 'Date de sortie', checked: false }).waitFor();
      await page.getByRole('button', { name: 'Champs manquants' }).click();
      await page.getByRole('checkbox', { name: 'Date de sortie', checked: true }).waitFor();
      await page.getByRole('button', { name: 'Toutes les différences' }).click();
      await page.getByRole('checkbox', { name: /Durée/, checked: true }).waitFor();
      await duration.uncheck();
      await page.getByRole('button', { name: 'Changer', exact: true }).click();
      const discardDialog = page.getByRole('dialog');
      await discardDialog.waitFor();
      await discardDialog.getByRole('button', { name: /Continuer/ }).click();
      const genres = page.getByRole('combobox', { name: 'Genres' });
      assert.equal(await genres.inputValue(), 'complement');
      await genres.selectOption('replace');
      assert.match(await genres.locator('..').innerText(), /Aventure et Mystère/);
      await capture('listes', genres);
      await genres.selectOption('complement');
      const saga = page.getByRole('checkbox', { name: /Associer à la saga/ });
      assert.equal(await saga.isChecked(), false);
      await saga.check();
      const sagaChoice = page.getByRole('combobox', { name: 'Choisir la saga existante' });
      await sagaChoice.selectOption({ index: 2 });
      await capture('saga', saga);
      await useCover.waitFor();
      await useCover.check();
      await page.locator('.cover-comparison img').waitFor();
      await capture('couvertures', page.locator('.cover-comparison img'));
      await page
        .getByRole('checkbox', { name: 'Associer les nouvelles références externes' })
        .check();
      await page.getByRole('button', { name: /^Appliquer/ }).click();
      const identity = page.getByRole('heading', { name: 'Vérifier l’identité de l’œuvre' });
      await capture('confirmation', identity);
      await page.getByRole('button', { name: 'Conserver cette œuvre et appliquer' }).click();
      await access.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('title'), 'Archives');
      assert.equal(new URL(page.url()).pathname, `/catalog/${id}`);
      const submitted = await page.evaluate(() => globalThis.fixtureEnrichment);
      assert.deepEqual(
        submitted.selections.map(({ field }) => field),
        ['release_date', 'director', 'genres'],
      );
      assert.equal(submitted.selections[2].mode, 'complement');
      assert.equal(submitted.identity_review, 'enrichment-identity');
      assert.equal(submitted.saga_id, '00000000-0000-4000-8000-000000000023');
      assert.equal(submitted.cover_token, 'provider-cover-fixture');
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
      assert.deepEqual(errors, []);
      console.log(`Enrichment simulated IPC passed at ${width}px (${theme} Indigo)`);
    } finally {
      await page.close();
    }
  }
  const known = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await known.addInitScript(initializeFixture, { enrichment: true });
    await known.addInitScript(() => localStorage.setItem('vault.language', 'fr'));
    await known.goto(`${base}catalog/${id}/enrich?known=1`);
    await known.getByText('Source : TMDB').waitFor();
    assert.equal(await known.getByRole('searchbox').count(), 0);
    await known.getByText(/La couverture est indisponible/).waitFor();
    assert.equal(
      await known
        .getByRole('checkbox', { name: 'Associer les nouvelles références externes' })
        .count(),
      0,
    );
    await known.getByRole('button', { name: /^Appliquer/ }).click();
    await known.getByRole('link', { name: 'Enrichir l’œuvre' }).waitFor();
    const request = await known.evaluate(() => globalThis.fixtureEnrichment);
    assert.equal(request.cover_token, null);
    assert.equal(request.add_references, false);
    assert.deepEqual(
      request.selections.map(({ field }) => field),
      ['release_date', 'director'],
    );
    console.log(
      'Enrichment simulated IPC opened a known reference and applied metadata after cover failure',
    );
  } finally {
    await known.close();
  }
}
