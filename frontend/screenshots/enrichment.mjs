import assert from 'node:assert/strict';
import { join } from 'node:path';
import { devices } from 'playwright';
import { initializeFixture } from './catalog-fixture.mjs';
import { makeCovers } from './covers.mjs';

export async function captureEnrichment(browser, base, output) {
  const polish = ['polish', 'final'].includes(process.argv[3]);
  const sagaAlignment = process.argv[3] === 'saga-alignment';
  const [cover, currentCover] = await makeCovers(browser);
  const title = 'Les Archives des marées';
  const id = '00000000-0000-4000-8000-000000000102';
  for (const [width, height, theme] of [
    [1440, 960, 'dark'],
    [390, 844, 'dark'],
    [320, 740, 'dark'],
    [390, 844, 'light'],
  ]) {
    if (sagaAlignment && (width > 390 || theme !== 'dark')) continue;
    const page = await browser.newPage({
      ...(width < 500 ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: theme,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript(initializeFixture, {
        enrichment: true,
        covers: polish ? [cover, currentCover] : [cover],
        enrichmentExistingCover: polish,
      });
      await page.addInitScript((theme) => {
        localStorage.setItem('vault.theme', theme);
        localStorage.setItem('vault.palette', 'indigo');
        localStorage.setItem('vault.language', 'fr');
      }, theme);
      const capture = async (label, element, alignTop = false) => {
        await element.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (
          !sagaAlignment &&
          width >= 390 &&
          theme === 'dark' &&
          (process.argv[3] !== 'final' || ['comparaison', 'reference-a-confirmer'].includes(label))
        ) {
          if (alignTop) {
            await element.evaluate((node) => {
              window.scrollBy(0, node.getBoundingClientRect().top - 12);
            });
          } else {
            await element.scrollIntoViewIfNeeded();
          }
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
      if (polish) {
        const heading = page.getByRole('heading', { name: title, exact: true });
        await page.keyboard.press('Tab');
        await heading.focus();
        assert.ok(
          await heading.evaluate((item) => {
            const style = getComputedStyle(item);
            const accent = getComputedStyle(document.documentElement)
              .getPropertyValue('--accent')
              .trim();
            const probe = document.createElement('span');
            probe.style.color = accent;
            document.body.append(probe);
            const expected = getComputedStyle(probe).color;
            probe.remove();
            return (
              style.outlineWidth === '2px' &&
              style.outlineOffset === '3px' &&
              style.outlineStyle === 'solid' &&
              style.outlineColor === expected
            );
          }),
        );
      }
      await capture('fiche', access);
      await access.click();
      const titleField = page.getByRole('searchbox');
      await titleField.waitFor();
      assert.equal(await titleField.inputValue(), title);
      if (!polish) await capture('recherche', titleField);
      await page.getByRole('button', { name: 'Rechercher en ligne' }).click();
      await page.locator('#external-39480').click();
      const date = page.getByRole('checkbox', { name: 'Date de sortie' });
      const duration = page.getByRole('checkbox', { name: /Durée/ });
      await date.waitFor();
      assert.ok(await date.isChecked());
      assert.equal(await duration.isChecked(), false);
      const useCover = page.getByRole('checkbox', { name: 'Utiliser la couverture proposée' });
      await page
        .getByRole('checkbox', { name: 'Utiliser la couverture proposée', checked: !polish })
        .waitFor();
      const actions = page.locator('.enrichment-actions');
      const visibleActions = async () => {
        const rect = await actions.boundingBox();
        assert.ok(
          rect && rect.y >= 0 && rect.y + rect.height <= height + 1,
          'Action bar is outside the viewport',
        );
        for (const control of [
          actions.getByRole('status'),
          actions.getByRole('link'),
          actions.getByRole('button', { name: 'Appliquer', exact: true }),
        ]) {
          const item = await control.boundingBox();
          assert.ok(
            item && item.y >= rect.y - 1 && item.y + item.height <= rect.y + rect.height + 1,
          );
        }
      };
      if (polish) {
        await visibleActions();
        assert.equal(await actions.getByRole('button', { name: 'Appliquer' }).isEnabled(), true);
        assert.match(await actions.innerText(), /3 modifications sélectionnées/);
        assert.ok(
          await date.evaluate(
            (input) =>
              getComputedStyle(input).appearance === 'none' &&
              input.parentElement.getBoundingClientRect().height >= 44,
          ),
        );
        if (width < 640) {
          assert.equal(
            await date.evaluate((input) => getComputedStyle(input.parentElement).gridRowStart),
            '1',
          );
        }
      }
      if (width < 640) {
        await page.getByRole('button', { name: 'Afficher les champs inchangés' }).click();
        await page.getByRole('checkbox', { name: 'Titre', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Masquer les champs inchangés' }).click();
      }
      await capture('comparaison', page.getByRole('heading', { name: 'Enrichir l’œuvre' }));
      await page.getByRole('button', { name: 'Tout désélectionner' }).click();
      await page.getByRole('checkbox', { name: 'Date de sortie', checked: false }).waitFor();
      const reference = page.getByRole('checkbox', {
        name: 'Associer les nouvelles références externes',
      });
      await page
        .getByRole('checkbox', {
          name: 'Associer les nouvelles références externes',
          checked: false,
        })
        .waitFor();
      assert.ok(await reference.isEnabled());
      assert.equal(await actions.getByRole('button', { name: 'Appliquer' }).isEnabled(), false);
      await reference.check();
      await date.check();
      await reference.and(page.locator('input:disabled')).waitFor();
      assert.equal(await reference.isEnabled(), false);
      await date.uncheck();
      await reference.and(page.locator('input:enabled')).waitFor();
      assert.ok(await reference.isEnabled());
      assert.ok(await reference.isChecked());
      await reference.uncheck();
      await actions.getByRole('button', { name: 'Appliquer', disabled: true }).waitFor();
      assert.equal(await actions.getByRole('button', { name: 'Appliquer' }).isEnabled(), false);
      const sagaOnly = page.getByRole('checkbox', { name: /Associer à la saga/ });
      await sagaOnly.check();
      assert.equal(await reference.isChecked(), false);
      assert.ok(await reference.isEnabled());
      await sagaOnly.uncheck();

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
      if (!polish || width < 640) await capture('listes', genres);
      await genres.selectOption('complement');
      const saga = page.getByRole('checkbox', { name: /Associer à la saga/ });
      assert.equal(await saga.isChecked(), false);
      await saga.check();
      if (sagaAlignment) {
        assert.ok(
          await saga.evaluate((input) => {
            const label = input.parentElement;
            const text = label.querySelector('span').getBoundingClientRect();
            const box = input.getBoundingClientRect();
            return (
              label.getBoundingClientRect().height >= 44 &&
              box.right <= text.left &&
              box.y < text.bottom &&
              box.bottom > text.top &&
              document.documentElement.scrollWidth <= innerWidth
            );
          }),
        );
        console.log(`Saga checkbox alignment passed at ${width}px`);
        continue;
      }
      const sagaChoice = page.getByRole('combobox', { name: 'Choisir la saga existante' });
      await sagaChoice.selectOption({ index: 2 });
      await capture(polish && width >= 640 ? 'listes-et-saga' : 'saga', sagaChoice);
      await useCover.waitFor();
      const images = page.locator('.cover-comparison img');
      await images.first().waitFor();
      if (polish) {
        await images.nth(1).waitFor();
        await page.locator('.cover-comparison').scrollIntoViewIfNeeded();
        await visibleActions();
        if (width >= 640) {
          const rectangles = await page
            .locator('.cover-comparison app-media-portrait')
            .evaluateAll((nodes) => nodes.map((node) => [node.clientWidth, node.clientHeight]));
          assert.deepEqual(rectangles[0], rectangles[1]);
          assert.ok(rectangles[0][0] >= 160 && rectangles[0][0] <= 200);
        }
        assert.equal(await useCover.isChecked(), false);
      }
      await capture(
        'couvertures',
        polish ? useCover.locator('xpath=ancestor::section[1]') : images.first(),
        polish,
      );
      await useCover.check();
      if (polish) {
        const externalReference = page.getByText('TMDB · Œuvre · 39480');
        await capture(
          'reference-a-confirmer',
          externalReference.locator('xpath=ancestor::section[1]'),
          true,
        );
        await visibleActions();
      }
      assert.ok(await reference.isChecked());
      assert.equal(await reference.isEnabled(), false);
      assert.match(await reference.locator('..').innerText(), /Requis/);
      await page.getByRole('button', { name: /^Appliquer/ }).click();
      const identity = page.getByRole('heading', { name: 'Vérifier l’identité de l’œuvre' });
      if (polish) {
        const review = page.locator('.identity');
        await review.scrollIntoViewIfNeeded();
        await visibleActions();
        const panel = await review.boundingBox();
        const bar = await actions.boundingBox();
        assert.ok(panel && bar && panel.y >= 0 && panel.y + panel.height <= bar.y + 1);
        assert.equal(await actions.getByRole('button', { name: 'Appliquer' }).isEnabled(), false);
      }
      await capture('confirmation', polish ? page.locator('.identity') : identity);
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
      if (polish) {
        const sources = page
          .locator('details')
          .filter({ has: page.getByText('Sources', { exact: true }) });
        await sources.locator('summary').click();
        const provenance = page.getByText('Modifié dans Vault · peut combiner plusieurs sources');
        await capture('sources', provenance.first());
        assert.equal(await provenance.count(), 2);
      }
      assert.deepEqual(await page.evaluate(() => globalThis.fixtureUnexpected), []);
      assert.deepEqual(errors, []);
      console.log(`Enrichment simulated IPC passed at ${width}px (${theme} Indigo)`);
    } finally {
      await page.close();
    }
  }
  if (process.argv[3] === 'polish' || sagaAlignment) return;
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
