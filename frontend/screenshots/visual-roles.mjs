import assert from 'node:assert/strict';
import { hookCsv } from './csv-import.mjs';

export async function visualRoles({ page, width, fixture, go, shot }) {
  await fixture(
    { tracking: true, collectionPolish: true, sagaReview: true, discovery: true },
    'fr',
  );
  await go('collections?collectionsFixture=1');
  const create = page.locator('.saga-heading .primary.icon-button');
  await create.hover();
  const color = (element) => getComputedStyle(element).color;
  assert.equal(await create.locator('svg').evaluate(color), 'rgb(255, 255, 255)');
  await page.mouse.down();
  assert.equal(await create.locator('svg').evaluate(color), 'rgb(255, 255, 255)');
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await shot('VisualPrimaryHover', false, create);

  await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
  const edit = page.locator('.secondary.collection-control');
  const dialog = page.locator('dialog[open]');
  if (width === 320) await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await edit.press('Enter');
  const name = dialog.locator('input');
  await name.fill('Brouillon');
  const trash = dialog.locator('.delete-collection');
  await trash.press('Enter');
  assert.equal(await dialog.locator('.deletion-target').innerText(), 'À regarder avec des amis');
  await dialog
    .getByRole('button', { name: 'Annuler', exact: true })
    .and(page.locator(':focus'))
    .waitFor();
  await page.keyboard.press('Tab');
  const confirm = dialog.getByRole('button', { name: 'Supprimer', exact: true });
  await confirm.and(page.locator(':focus')).waitFor();
  const reachable = await confirm.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return (
      button.matches(':focus-visible') &&
      button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    );
  });
  assert.equal(reachable, true);
  await shot('VisualDeleteFocus');
  await page.keyboard.press('Escape');
  await trash.and(page.locator(':focus')).waitFor();
  assert.equal(await name.inputValue(), 'Brouillon');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));

  await page.locator('.collection-control.primary').click();
  const row = dialog.locator('.pick-row').first();
  const choice = row.getByRole('checkbox');
  await choice.waitFor();
  for (const forcedColors of ['none', 'active']) {
    await page.emulateMedia({ forcedColors, reducedMotion: 'reduce' });
    await row.locator('strong').click();
    assert.equal(await choice.isChecked(), true);
    await choice.focus();
    await page.keyboard.press('Space');
    assert.equal(await choice.isChecked(), false);
    await page.keyboard.press('Space');
    assert.equal(await choice.isChecked(), true);
    if (forcedColors === 'active') {
      assert.equal(await choice.evaluate((e) => getComputedStyle(e).appearance), 'auto');
      await shot('VisualChoiceForced');
    }
    await page.keyboard.press('Space');
    assert.equal(await choice.isChecked(), false);
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.emulateMedia({ forcedColors: 'none' });
  await go('catalog/new');
  const select = page.locator('.provider-select');
  await select.waitFor();
  assert.ok((await select.boundingBox()).height >= 44);
  assert.equal(await select.evaluate((e) => getComputedStyle(e).fontSize), '16px');

  await go('catalog/import');
  await page.evaluate(hookCsv);
  await page.locator('.file-picker button').click();
  const invalid = page.locator('.row-status[data-status=invalid]').first();
  await invalid.waitFor();
  assert.equal(
    await invalid.evaluate((e) => getComputedStyle(e).color),
    await page.evaluate(() => {
      const label = document.createElement('span');
      label.style.color = 'var(--danger-text)';
      document.body.append(label);
      const value = getComputedStyle(label).color;
      label.remove();
      return value;
    }),
  );
  if (width === 320) {
    const step = page.locator('.steps li').first();
    assert.equal(await step.evaluate((e) => getComputedStyle(e).flexDirection), 'column');
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    assert.equal(await step.evaluate((e) => getComputedStyle(e).flexDirection), 'row');
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  await shot('VisualCsvStatuses');
}
