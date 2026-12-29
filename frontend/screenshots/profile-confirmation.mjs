import assert from 'node:assert/strict';

const longProfileName = 'W'.repeat(252) + 'End';
const usualProfileName = 'Profil de test';

async function inspectConfirmation(dialog) {
  return dialog.evaluate((d) => {
    const rect = (element) => {
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right };
    };
    const dc = getComputedStyle(d);
    const innerLeft = rect(d).x + parseFloat(dc.borderLeftWidth);
    const innerRight = innerLeft + d.clientWidth;
    const elements = [...d.querySelectorAll('h2, p, button, .destructive-icon')];
    const details = elements.map((e) => {
      const r = rect(e);
      const style = getComputedStyle(e);
      const range = document.createRange();
      range.selectNodeContents(e);
      const lines = [...range.getClientRects()];
      return {
        tag: e.tagName,
        text: e.textContent.trim(),
        name: e.getAttribute('aria-label'),
        rect: r,
        scrollWidth: e.scrollWidth,
        clientWidth: e.clientWidth,
        overflowWrap: style.overflowWrap,
        font: style.fontSize,
        textOverflow: style.textOverflow,
        textRight: Math.max(r.right, ...lines.map((l) => l.right)),
        spills: lines.some((x) => x.right > innerRight + 1 || x.left < innerLeft - 1),
        focus: e === document.activeElement,
        focusVisible: e.matches(':focus-visible'),
        centerReachable: e.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        ),
      };
    });
    return {
      box: rect(d),
      scrollWidth: d.scrollWidth,
      clientWidth: d.clientWidth,
      scrollHeight: d.scrollHeight,
      clientHeight: d.clientHeight,
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      scrollTop: d.scrollTop,
      direction: dc.direction,
      elements: details,
    };
  });
}

export async function profileConfirmation(
  { page, width, fixture, go, shot },
  lang = 'fr',
  evidence,
) {
  if (width !== 320) return;
  await fixture({ deletionProfileName: longProfileName }, lang);
  const scope = page.locator('.profile-list');
  const dialog = page.locator('dialog[open]');
  const check = async (id, description, trigger) => {
    const cancel = dialog.locator('.dialog-actions .secondary');
    const destructive = dialog.locator('.dialog-actions .destructive');
    const close = dialog.locator('.dialog-close');
    await cancel.and(page.locator(':focus-visible')).waitFor();
    assert.equal((await destructive.innerText()).trim(), lang === 'fr' ? 'Supprimer' : 'Delete');
    assert.ok((await description.innerText()).trim().length > 0);
    const start = await inspectConfirmation(dialog);
    if (!evidence) {
      assert.equal(start.scrollWidth, start.clientWidth, id);
      assert.equal(start.elements.find((e) => e.focus)?.centerReachable, true, id);
      assert.ok(
        start.elements.every((e) => !e.spills),
        id,
      );
      assert.ok(
        start.elements
          .filter((e) => e.tag !== 'BUTTON')
          .every((e) => e.textOverflow !== 'ellipsis'),
      );
    }
    assert.ok(
      start.elements
        .filter((e) => e.tag === 'BUTTON')
        .every(({ rect }) => rect.width >= 44 && rect.height >= 44),
    );
    await shot(lang + id + 'Start');
    if (await close.count()) {
      await page.keyboard.press('Shift+Tab');
      await close.and(page.locator(':focus-visible')).waitFor();
      const top = await inspectConfirmation(dialog);
      if (!evidence)
        assert.equal(top.elements.find((e) => e.focus)?.centerReachable, true, JSON.stringify(top));
      evidence?.(id + 'Top', top);
      await shot(lang + id + 'Top');
      await page.keyboard.press('Tab');
      await cancel.and(page.locator(':focus-visible')).waitFor();
    }
    await page.keyboard.press('Tab');
    await destructive.and(page.locator(':focus-visible')).waitFor();
    const end = await inspectConfirmation(dialog);
    if (!evidence)
      assert.equal(end.elements.find((e) => e.focus)?.centerReachable, true, JSON.stringify(end));
    await shot(lang + id + 'Focus');
    await page.keyboard.press('Shift+Tab');
    await cancel.and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    await trigger.and(page.locator(':focus')).waitFor();
    evidence?.(id + 'Start', start);
    evidence?.(id + 'Focus', end);
  };
  for (const zoom of [100, 200]) {
    await go('profiles');
    await page.evaluate((size) => (document.documentElement.style.fontSize = size + '%'), zoom);
    for (const [caseId, name] of [
      ['Usual', usualProfileName],
      ['Unbroken', longProfileName],
    ]) {
      const row = scope
        .locator('.profile-row')
        .filter({ has: page.getByText(name, { exact: true }) });
      const trigger = row.locator('.profile-actions > button');
      await trigger.press('Enter');
      await scope.locator('.actions-panel:visible .danger').press('Enter');
      const description = dialog.locator('#delete-description');
      await description.filter({ hasText: name }).waitFor();
      await check(caseId + zoom, description, trigger);
      assert.equal(await scope.locator('.profile-actions > button').count(), 2);
    }
    await go('catalog/00000000-0000-4000-8000-000000000106');
    await page.evaluate((size) => (document.documentElement.style.fontSize = size + '%'), zoom);
    const remove = page.locator('.work-action-group .danger:not([aria-disabled])').last();
    await remove.press('Enter');
    await check('Work' + zoom, dialog.locator('p'), remove);
  }
}
