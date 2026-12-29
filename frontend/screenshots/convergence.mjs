import assert from 'node:assert/strict';
import { hookCsv } from './csv-import.mjs';
import { installPortability } from './portability.mjs';

// A focused descendant can still be behind a sticky footer or outside a clipping ancestor.
async function reachable(control, focus = false) {
  const box = await control.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return {
      x,
      y,
      width,
      height,
      hit: element.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
      focused: element.matches(':focus-visible'),
    };
  });
  const viewport = control.page().viewportSize();
  assert.ok(
    box.hit &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= viewport.width + 1 &&
      box.y + box.height <= viewport.height + 1,
    control + ' ' + JSON.stringify(box),
  );
  if (focus) assert.ok(box.focused, control.toString());
  return box;
}

async function tap(control) {
  const { x, y, width, height } = await reachable(control);
  await control.page().touchscreen.tap(x + width / 2, y + height / 2);
}

async function center(control) {
  await control.evaluate((e) => e.scrollIntoView({ block: 'center' }));
}

async function textSize(page, percent) {
  await page.evaluate((n) => (document.documentElement.style.fontSize = n + '%'), percent);
}

export async function csvChoices({ page, fixture, go, shot, language }) {
  await fixture({ enrichment: true }, language);
  for (const size of [100, 200]) {
    const id = 'Choices' + language + size;
    await go('catalog/import');
    await page.locator('.file-picker').waitFor();
    await page.locator('html[lang=' + language + ']').waitFor();
    await page.evaluate(hookCsv);
    await page.locator('.file-picker .primary').click();
    const footer = page.locator('.review-footer');
    const proceed = footer.locator('button');
    await footer.waitFor();
    await textSize(page, size);
    assert.ok(await proceed.isDisabled());
    assert.match(await footer.locator('.needs-review').innerText(), /3/);
    await page.evaluate(() => scrollTo(0, 0));
    await shot(id + 'Top');
    const row = page.locator('.review-row').filter({ hasText: 'La Station du nord' });
    await row.locator('summary').click();
    await row.locator('select').first().selectOption('existing');
    const choice = row.getByRole('checkbox', { name: /Genres/ });
    await center(choice);
    await tap(choice);
    await row.locator('.field-mode select').waitFor();
    assert.ok(await choice.isChecked());
    await choice.focus();
    await page.keyboard.press('Tab');
    await reachable(row.locator('.field-mode select'), true);
    await shot(id + 'Tab');
    await page.keyboard.press('Shift+Tab');
    await reachable(choice, true);
    await shot(id + 'Back');
    await page.locator('.review-actions button').click();
    await footer.locator('.needs-review').waitFor({ state: 'hidden' });
    assert.ok(await proceed.isEnabled());
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await shot(id + 'Ready');
    await tap(proceed);
    await page.locator('.confirmation-totals').waitFor();
  }
}

export async function backupActions({ page, theme, go, shot, language }) {
  await installPortability(page, theme, language);
  await go('profiles');
  await page.locator('html[lang=' + language + ']').waitFor();
  await page.locator('.menu-toggle').click();
  await page.locator('#vault-navigation .settings-trigger').click();
  await page.locator('[data-category=portability]').click();
  const commands = page.locator('.backup-actions').first().locator('button');
  const check = async (count) => {
    await commands.first().waitFor();
    assert.equal(await commands.count(), count);
    for (const button of await commands.all()) {
      await center(button);
      const box = await reachable(button);
      assert.ok(box.x >= 4 && box.x + box.width <= page.viewportSize().width - 4);
    }
  };
  for (const size of [100, 200]) {
    await textSize(page, size);
    await check(3);
    await shot('Backups' + language + size);
    const trigger = commands.last();
    await tap(trigger);
    const cancel = page.locator('.backup-list .secondary');
    await cancel.and(page.locator(':focus')).waitFor();
    await reachable(cancel);
    await page.keyboard.press('Tab');
    await reachable(page.locator('.backup-list .destructive'), true);
    // Let the touch highlight fade before comparing consecutive frames.
    await page.waitForTimeout(300);
    await shot('BackupConfirm' + language + size);
    await page.keyboard.press('Escape');
    await trigger.and(page.locator(':focus')).waitFor();
    await reachable(trigger, true);
  }
  await go('?recovery=database-corrupt');
  for (const size of [100, 200]) {
    await textSize(page, size);
    await check(2);
    await shot('Recovery' + language + size);
  }
}

export async function pickerTouch({ page, fixture, go, shot }) {
  await fixture({ tracking: true, collectionPolish: true, sagaReview: true }, 'fr');
  for (const collection of [false, true]) {
    await go(collection ? 'collections?collectionsFixture=1' : 'catalog/sagas');
    if (collection) await page.getByRole('link', { name: /À regarder avec des amis/ }).click();
    else await page.locator('.summary-link').first().click();
    const trigger = page.locator(
      collection ? '.primary.collection-control' : '.saga-detail-heading .primary',
    );
    await textSize(page, 200);
    await trigger.click();
    const last = page.locator('dialog[open] .pick-row input').last();
    await last.waitFor();
    await center(last);
    await tap(last);
    const submit = page.locator('dialog[open] .primary:enabled');
    await submit.waitFor();
    await reachable(submit);
    await shot((collection ? 'Collection' : 'Saga') + 'LastTouch');
    await page.keyboard.press('Escape');
    await trigger.and(page.locator(':focus')).waitFor();
  }
}

// Use the painted background through translucent comparison rows.
export async function positiveContrast(page, selector, theme) {
  await page.locator(selector).first().waitFor();
  const values = await page.locator(selector).evaluateAll((elements) => {
    const rgba = (value) => {
      if (value.startsWith('color(srgb '))
        return value
          .slice(11, -1)
          .trim()
          .split(/[\s/]+/)
          .map(Number);
      const a = value.match(/[\d.]+/g).map(Number);
      return [...a.slice(0, 3).map((n) => n / 255), a[3] ?? 1];
    };
    const over = (p, q) => {
      const a = p[3] ?? 1,
        b = q[3] ?? 1,
        c = a + b * (1 - a);
      return c
        ? [...p.slice(0, 3).map((v, i) => (v * a + q[i] * b * (1 - a)) / c), c]
        : [0, 0, 0, 0];
    };
    const lum = (c) =>
      c
        .slice(0, 3)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    return elements.map((e) => {
      const style = getComputedStyle(e),
        c = rgba(style.color);
      let bg = [0, 0, 0, 0];
      for (let n = e; n && bg[3] < 1; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.backgroundImage !== 'none' || s.opacity !== '1')
          throw Error('Unsupported layer ' + e.className);
        bg = over(bg, rgba(s.backgroundColor));
      }
      if (bg[3] < 1) throw Error('Background not opaque');
      const a = lum(over(c, bg)),
        b = lum(bg);
      return {
        color: style.color,
        weight: style.fontWeight,
        ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      };
    });
  });
  for (const sample of values) {
    assert.equal(sample.weight, '600');
    assert.equal(sample.color, theme === 'dark' ? 'rgb(80, 215, 141)' : 'rgb(0, 116, 61)');
    assert.ok(sample.ratio >= 4.5, JSON.stringify(sample));
  }
}
