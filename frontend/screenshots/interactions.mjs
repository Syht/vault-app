import assert from 'node:assert/strict';

async function focused(locator) {
  await locator.and(locator.page().locator(':focus')).waitFor();
}

// Delay the first write, then release it as a refusal. Subsequent requests reach
// the original fixture, including its real in-memory membership and exclusions.
async function refuseFirst(page, command) {
  await page.evaluate((command) => {
    const ipc = globalThis.__TAURI_INTERNALS__;
    const invoke = ipc.invoke.bind(ipc);
    window.writes = [];
    ipc.invoke = async (name, args) => {
      if (name === command) {
        window.writes.push(args.request);
        if (window.writes.length === 1)
          return new Promise((_, reject) => {
            window.refuseWrite = () => reject({ code: 'busy' });
          });
      }
      return invoke(name, args);
    };
  }, command);
}

async function checkLock(page, dialog) {
  await page.waitForFunction(() => window.writes.length === 1);
  await dialog.getByRole('button', { name: 'Annuler', exact: true, disabled: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 1);
  assert.equal(await dialog.locator('button:enabled').count(), 0);
  await page.evaluate(() => window.refuseWrite());
  await dialog.locator('[role=alert]').waitFor();
  assert.equal(await page.evaluate(() => window.writes.length), 1);
}

export async function interactionGuards({ page, fixture, go, shot }) {
  await fixture({ tracking: true, sagaReview: true, collectionPolish: true }, 'fr');
  const dialog = page.locator('dialog[open]');
  const escape = async (trigger) => {
    await dialog.getByRole('button', { name: 'Annuler', exact: true }).focus();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await focused(trigger);
  };
  await go('catalog');
  const sort = page.locator('.sort-button');
  await sort.click();
  await dialog.locator('select').last().selectOption('release_date');
  await dialog.locator('.criterion-row').waitFor();
  await refuseFirst(page, 'replace_sort');
  await dialog.locator('.primary').click();
  await checkLock(page, dialog);
  await escape(sort);
  assert.equal(await page.locator('.sort-chip').count(), 0);

  await page.getByRole('link', { name: /La Carte des rivages/ }).click();
  const link = page.locator('.work-saga-heading button');
  await link.click();
  await dialog.getByRole('searchbox').fill('Draft');
  await refuseFirst(page, 'change_saga');
  await dialog.locator('[type=submit]').click();
  await checkLock(page, dialog);
  await escape(link);

  await go('catalog/sagas');
  const create = page.locator('.saga-heading .primary');
  await create.click();
  await dialog.locator('input').fill('Draft');
  await refuseFirst(page, 'change_saga');
  await dialog.locator('[type=submit]').click();
  await checkLock(page, dialog);
  await escape(create);
  await page.locator('.summary-link').first().click();
  const add = page.locator('.saga-detail-heading .primary');
  await add.click();
  await dialog.getByRole('checkbox').first().check();
  await escape(add);
  await page.locator('.saga-detail-heading .secondary').click();
  const name = page.locator('form.editor:visible input');
  await name.fill('Draft');
  const rows = page.locator('.editing .work-link strong');
  const original = await rows.allTextContents();
  await page.locator('.row-actions').first().locator('button').nth(1).click();
  await page.waitForFunction(
    (text) => document.querySelector('.editing .work-link strong')?.textContent === text,
    original[1],
  );
  const trash = page.locator('.saga-heading .danger');
  await trash.click();
  await focused(dialog.locator('.secondary'));
  await refuseFirst(page, 'change_saga');
  await dialog.locator('.destructive').click();
  await checkLock(page, dialog);
  await escape(trash);
  assert.equal(await name.inputValue(), 'Draft');
  assert.deepEqual(await rows.allTextContents(), original.reverse());
  await shot('SagaDraft');

  await go('collections?collectionsFixture=1');
  await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
  const edit = page.locator('.secondary.collection-control');
  await edit.click();
  await dialog.locator('input').fill('Draft');
  const remove = dialog.locator('.delete-collection');
  for (const key of ['Escape', 'Enter']) {
    await remove.press('Enter');
    await focused(dialog.locator('.secondary'));
    if (key === 'Escape') {
      await refuseFirst(page, 'change_collection');
      await dialog.locator('.destructive').click();
      await checkLock(page, dialog);
      await dialog.locator('.secondary').focus();
    }
    await page.keyboard.press(key);
    await focused(remove);
    assert.equal(await dialog.locator('input').inputValue(), 'Draft');
  }
  await escape(edit);
  await page.getByRole('link', { name: /Les Archives des marées/ }).click();
  const associate = page.locator('app-work-collections .collection-heading button');
  await associate.click();
  await dialog.getByRole('searchbox').fill('Draft');
  await refuseFirst(page, 'change_collection');
  await dialog.locator('.primary').click();
  await checkLock(page, dialog);
  await escape(associate);
}

export async function pickerWrites({ page, fixture, go, shot }) {
  await fixture({ tracking: true, sagaReview: true, collectionPolish: true }, 'fr');
  for (const collection of [false, true]) {
    const label = collection ? 'Collection' : 'Saga';
    await go(collection ? 'collections?collectionsFixture=1' : 'catalog/sagas');
    if (collection) await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
    else await page.locator('.summary-link').first().click();
    const add = page.locator(
      collection ? '.primary.collection-control' : '.saga-detail-heading .primary',
    );
    const dialog = page.locator('dialog[open]');
    const checks = dialog.getByRole('checkbox');
    const submit = dialog.locator('.primary');
    await refuseFirst(page, collection ? 'change_collection' : 'change_saga');
    await add.click();
    await checks.nth(1).waitFor();
    const titles = await dialog.locator('.pick-row strong').allTextContents();
    await checks.first().check();
    await dialog.locator('.primary:enabled').focus();
    const box = await submit.boundingBox();
    await submit.press('Enter');
    await dialog.locator('.primary:disabled').waitFor();
    await focused(dialog.locator('h2'));
    assert.equal(await dialog.locator('input:enabled').count(), 0);
    assert.deepEqual(await submit.boundingBox(), box);
    assert.match(await submit.innerText(), /1/);
    assert.equal(await dialog.getByRole('status').innerText(), 'Enregistrement…');
    await submit.dispatchEvent('click');
    await page.keyboard.press('Enter');
    await shot(label + 'Pending');
    await checkLock(page, dialog);
    await focused(submit);
    assert.equal(await checks.first().isChecked(), true);
    assert.equal(await dialog.locator(':checked').count(), 1);
    assert.equal(await dialog.getByRole('alert').count(), 1);
    assert.equal(await page.locator('main > [role=alert]').count(), 0);
    await shot(label + 'Refused');
    if (page.viewportSize().width === 320) {
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      const alert = await dialog.getByRole('alert').boundingBox();
      const actions = await dialog.locator('.dialog-actions').last().boundingBox();
      assert.ok(alert.y + alert.height + 4 <= actions.y, 'Picker error overlaps its actions');
      await focused(submit);
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    }
    await submit.click();
    await dialog.waitFor({ state: 'hidden' });
    const writes = await page.evaluate(() => window.writes);
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[1], writes[0]);
    const ids = collection ? writes[0].change.entry_ids : writes[0].work_ids;
    assert.equal(ids.length, 1);
    const saved = page
      .locator(collection ? '[data-work-id]' : '.work-link')
      .filter({ hasText: titles[0] });
    await saved.waitFor();
    const id = collection
      ? await saved.getAttribute('data-work-id')
      : (await saved.getAttribute('href')).split('?')[0].split('/').at(-1);
    if (collection) assert.notEqual(ids[0], id);
    else assert.equal(ids[0], id);
    await focused(add);
    await add.click();
    await page.waitForFunction((expected) => {
      const rows = [...document.querySelectorAll('dialog[open] .pick-row strong')];
      return (
        rows.length === expected.length &&
        rows.every((row, index) => row.textContent === expected[index])
      );
    }, titles.slice(1));
    assert.deepEqual(await dialog.locator('.pick-row strong').allTextContents(), titles.slice(1));
    assert.equal(await dialog.locator(':checked').count(), 0);
    assert.equal(await page.locator('main [role=alert]').count(), 0);
    await shot(label + 'Reopen');
  }
}

export async function interactionRecovery({ page, fixture, go, shot }) {
  await fixture(
    { tracking: true, sagaReview: true, collectionPolish: true, enrichment: true },
    'fr',
  );
  for (const collection of [false, true]) {
    const label = collection ? 'Collection' : 'Saga';
    await go(collection ? 'collections?collectionsFixture=1' : 'catalog/sagas');
    if (collection) await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
    else await page.locator('.summary-link').first().click();
    const add = page.locator(
      collection ? '.primary.collection-control' : '.saga-detail-heading .primary',
    );
    await add.click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('checkbox').first().check();
    const title = await dialog.locator('.pick-row strong').first().innerText();
    await page.evaluate((collection) => {
      const ipc = globalThis.__TAURI_INTERNALS__;
      const invoke = ipc.invoke.bind(ipc);
      window.writeCount = 0;
      let failRead = false;
      ipc.invoke = async (name, args) => {
        if (name === (collection ? 'change_collection' : 'change_saga')) {
          window.writeCount++;
          const result = await invoke(name, args);
          failRead = true;
          return result;
        }
        if (failRead && name === (collection ? 'list_collections' : 'read_saga')) {
          failRead = false;
          throw { code: 'busy' };
        }
        return invoke(name, args);
      };
    }, collection);
    await dialog.locator('.primary').click();
    await dialog.waitFor({ state: 'hidden' });
    const retry = page.getByRole('button', { name: 'Réessayer', exact: true });
    await focused(retry);
    assert.equal(await page.locator('main > [role=alert]').count(), 0);
    assert.match(
      await page.locator('main > [role=status]:not(.visually-hidden)').innerText(),
      /Modifications enregistrées/,
    );
    await shot(label + 'Refresh');
    await retry.click();
    await page
      .locator(collection ? '[data-work-id]' : '.work-link')
      .filter({ hasText: title })
      .waitFor();
    assert.equal(await page.evaluate(() => window.writeCount), 1);
    await focused(add);
    await shot(label + 'Recovered');
  }
  await go('catalog/00000000-0000-4000-8000-000000000102');
  await page.getByRole('link', { name: 'Enrichir l’œuvre' }).click();
  await page.getByRole('button', { name: 'Rechercher en ligne' }).click();
  await page.locator('#external-39480').click();
  const duration = page.getByRole('checkbox', { name: /Durée/ });
  await duration.check();
  await page.getByRole('button', { name: 'Changer', exact: true }).click();
  const discard = page.getByRole('dialog');
  await focused(discard.locator('[autofocus]'));
  assert.equal(await discard.getAttribute('aria-describedby'), 'enrichment-discard-description');
  assert.ok(await discard.locator('#enrichment-discard-description').innerText());
  await shot('Discard');
  await page.keyboard.press('Escape');
  await discard.waitFor({ state: 'hidden' });
  assert.equal(await duration.isChecked(), true);
}
