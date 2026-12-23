import assert from 'node:assert/strict';
import { hookCsv } from './csv-import.mjs';

async function focused(control) {
  await control.and(control.page().locator(':focus')).waitFor();
}

async function dismissOutside(page, mobile, x = 6, y = 6) {
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function checkClose(button, label) {
  assert.equal(await button.getAttribute('aria-label'), label);
  const box = await button.boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44);
  await focused(button);
}

export async function dialogs({ page, fixture, go, shot, mobile }) {
  await fixture({}, 'fr');
  await go('catalog');
  await page.evaluate(hookCsv);
  const menu = page.getByRole('button', { name: 'CSV', exact: true });
  const chooser = page.locator('dialog[aria-labelledby="catalog-csv-templates"]');
  const preview = page.locator('app-csv-templates dialog');
  const close = preview.locator('.dialog-close');
  const chooserClose = chooser.locator(':scope > .dialog-heading button');
  const mixed = page.getByRole('button', { name: 'Exemple de catalogue mixte' });
  await menu.click();
  await page.getByRole('button', { name: 'Modèles CSV', exact: true }).click();
  await checkClose(chooserClose, 'Fermer');
  await shot('B3-01', false, chooserClose);
  await page.keyboard.press('Tab');
  await focused(chooser.locator('app-csv-templates li button').first());
  await page.keyboard.press('Shift+Tab');
  await focused(chooserClose);
  await mixed.click();
  await preview.locator('button.primary:enabled').waitFor();
  await checkClose(close, 'Fermer');
  await page.keyboard.press('Tab');
  await focused(preview.locator('textarea'));
  await page.keyboard.press('Shift+Tab');
  await focused(close);
  assert.ok(await close.evaluate((el) => el.matches(':focus-visible')));
  await shot('B3-02');
  const area = preview.locator('textarea');
  assert.ok(await area.evaluate((el) => el.readOnly && el.scrollHeight > el.clientHeight));
  await area.click();
  await area.press('Control+End');
  await page.waitForFunction(() => document.querySelector('dialog[open] textarea').scrollTop > 0);
  await shot('B3-03', false, close);
  const box = await preview.boundingBox();
  await page.mouse.move(box.x + 12, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(6, 6, { steps: 5 });
  await page.mouse.up();
  assert.equal(await page.locator('dialog[open]').count(), 2);
  await dismissOutside(page, mobile);
  await preview.waitFor({ state: 'hidden' });
  await focused(mixed);
  assert.equal(await page.locator('dialog[open]').count(), 1);
  await page.waitForFunction(() => !document.querySelector('app-csv-templates textarea').value);
  await mixed.press('Enter');
  await preview.locator('button.primary:enabled').waitFor();
  await page.keyboard.press('Escape');
  await focused(mixed);
  await chooserClose.click();
  await focused(menu);
  await menu.click();
  await page.getByRole('button', { name: 'Modèles CSV', exact: true }).click();
  const trigger = await menu.boundingBox();
  await dismissOutside(page, mobile, trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
  await focused(menu);
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
}

export async function importDialog({ page, fixture, go, shot, mobile }) {
  await fixture();
  const preview = page.locator('app-csv-templates dialog');
  const close = preview.locator('.dialog-close');
  await go('catalog/import');
  await page.evaluate(hookCsv);
  const book = page.getByRole('button', { name: 'Book', exact: true });
  await book.click();
  await preview.locator('button.primary:enabled').waitFor();
  await checkClose(close, 'Close');
  await shot('B3-04', false, close);
  await preview.getByRole('button', { name: 'Download CSV' }).click();
  await preview.locator('[role=status]:not(:empty)').waitFor();
  await close.click();
  await focused(book);
  await page.waitForFunction(() => !document.querySelector('app-csv-templates textarea').value);
  await book.click();
  await preview.waitFor();
  await dismissOutside(page, mobile);
  await focused(book);
}

export async function protectedDialogs({ page, fixture, go }) {
  await fixture({ tracking: true, sagaReview: true, collectionPolish: true }, 'fr');
  const modal = page.locator('dialog[open]');
  const check = async () => {
    assert.equal(await modal.count(), 1);
    assert.notEqual(await modal.getAttribute('closedby'), 'any');
    await page.mouse.click(6, 6);
    assert.equal(await modal.count(), 1);
  };
  await go('catalog');
  await page.locator('.sort-button').click();
  await modal.getByLabel('Ajouter un critère').selectOption('release_date');
  await modal.locator('.criterion-row').first().waitFor();
  await check();
  assert.equal(await modal.locator('.criterion-row').count(), 1);
  await modal.getByRole('button', { name: 'Annuler' }).click();
  assert.equal(await page.locator('.sort-chip').count(), 0);
  await page.getByRole('link', { name: /La Carte des rivages/ }).click();
  await page.getByRole('button', { name: 'Associer une saga' }).click();
  await modal.getByRole('searchbox').fill('Unpublished');
  await check();
  assert.equal(await modal.getByRole('searchbox').inputValue(), 'Unpublished');
  await go('collections?collectionsFixture=1');
  await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
  await page.getByRole('button', { name: 'Gérer la collection' }).click();
  await modal.getByRole('textbox').fill('Draft');
  await check();
  await modal.getByRole('button', { name: 'Supprimer la collection' }).click();
  await check();
  await modal.getByRole('button', { name: 'Annuler' }).click();
  assert.equal(await modal.getByRole('textbox').inputValue(), 'Draft');
  await modal.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('link', { name: /Les Archives des marées/ }).click();
  await page.getByRole('button', { name: 'Modifier le commentaire' }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('.comment-dialog[open] textarea')?.value ===
      'Une excellente découverte, à revoir avec des amis.',
  );
  await modal.getByRole('textbox').fill('Draft');
  await check();
  assert.equal(await modal.getByRole('textbox').inputValue(), 'Draft');
}

export async function dialogRecovery({ page, fixture, go }) {
  await fixture();
  await go('catalog/import');
  const book = page.getByRole('button', { name: 'Book', exact: true });
  await page.evaluate(hookCsv);
  const dialog = page.locator('app-csv-templates dialog');
  const copy = dialog.getByRole('button', { name: 'Copy', exact: true });
  const download = dialog.getByRole('button', { name: 'Download CSV' });
  const content = dialog.getByRole('textbox');
  const feedback = dialog.locator('.template-feedback');
  const reopen = async (label) => {
    // Open synchronously so the previous close event arrives during the new session.
    await dialog.evaluate(
      (el, title) =>
        new Promise((resolve) => {
          const trigger = [...el.parentElement.querySelectorAll('li button')].find(
            (button) => button.textContent.trim() === title,
          );
          el.addEventListener('close', () => resolve(), { once: true });
          el.close();
          trigger.click();
        }),
      label,
    );
    await page.waitForFunction((title) => {
      const preview = document.querySelector('app-csv-templates dialog[open]');
      return (
        preview?.querySelector('h2').textContent.trim() === title &&
        preview
          .querySelector('textarea')
          .value.includes(title === 'Book' ? ';authors;' : ';directors;')
      );
    }, label);
    assert.equal((await feedback.innerText()).trim(), '');
  };
  await book.click();
  await dialog.locator('button.primary:enabled').waitFor();
  assert.equal(await dialog.locator('.dialog-close').getAttribute('title'), 'Close');
  const original = await content.inputValue();
  await download.click();
  await dialog.getByText('CSV saved.').waitFor();
  await reopen('Book');
  assert.equal(await content.inputValue(), original);
  assert.ok((await copy.isEnabled()) && (await download.isEnabled()));
  await page.evaluate(() => {
    globalThis.fixtureTemplateError = true;
  });
  await download.click();
  await dialog.getByText('Could not save the CSV.').waitFor();
  await reopen('Film');
  assert.ok((await copy.isEnabled()) && (await download.isEnabled()));
  await page.evaluate(() => {
    const native = globalThis.__TAURI_INTERNALS__;
    const invoke = native.invoke;
    native.invoke = (command, args) =>
      command === 'save_csv_template'
        ? new Promise((_, reject) => {
            globalThis.failSave = () => reject({ code: 'unavailable' });
          })
        : invoke(command, args);
  });
  await download.click();
  await page.waitForFunction(() => !!globalThis.failSave);
  await reopen('Book');
  assert.ok((await copy.isDisabled()) && (await download.isDisabled()));
  await page.evaluate(() => globalThis.failSave());
  await dialog.locator('button.primary:enabled').waitFor();
  assert.ok(await download.isEnabled());
  assert.equal((await feedback.innerText()).trim(), '');
  assert.equal(await content.inputValue(), original);

  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Film', exact: true }).click();
  await dialog.waitFor();
  await page
    .locator('app-csv-templates li button')
    .nth(1)
    .evaluate((button) => button.remove());
  await dialog.locator('.dialog-close').click();
  await focused(book);
}

export async function dialogFocus({ page, fixture, go }) {
  await fixture({}, 'fr');
  await go('catalog');
  const menu = page.locator('.csv-trigger');
  await menu.click();
  await page.getByRole('button', { name: 'Modèles CSV', exact: true }).click();
  const chooser = page.locator('dialog[aria-labelledby="catalog-csv-templates"]');
  assert.equal(
    await chooser.locator(':scope > .dialog-heading button').getAttribute('title'),
    'Fermer',
  );
  const buttons = chooser.locator('li button');
  await buttons.last().click();
  await page.locator('app-csv-templates dialog[open]').waitFor();
  assert.equal(
    await page.locator('app-csv-templates .dialog-close').getAttribute('title'),
    'Fermer',
  );
  await buttons.last().evaluate((button) => button.remove());
  await page.keyboard.press('Escape');
  await focused(buttons.first());
  await menu.evaluate((button) => button.remove());
  await page.keyboard.press('Escape');
  await focused(page.locator('.catalog-heading h1'));
}
