import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';

const [reference, candidate, output, ...groups] = process.argv.slice(2);
assert.ok(
  output,
  'Expected reference, candidate, fresh report directory and optional journey names',
);
async function inventory(dir) {
  const { browser, instant, cases } = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'));
  const files = (await readdir(dir)).filter((file) => file.endsWith('.png')).sort();
  assert.deepEqual(files, Object.keys(cases).sort(), dir);
  for (const name of groups)
    assert.ok(
      files.some((file) => cases[file].group === name),
      name,
    );
  const scope = files.filter((file) => !groups.length || groups.includes(cases[file].group));
  assert.ok(scope.length);
  return { browser, instant, scope, cases };
}
const before = await inventory(reference);
const after = await inventory(candidate);
assert.equal(before.browser, after.browser);
assert.equal(before.instant, after.instant);
assert.deepEqual(before.scope, after.scope);
await mkdir(output);

async function comparePixels([a, b]) {
  async function decode(data) {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    return image;
  }
  const left = await decode(a);
  const right = await decode(b);
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(left.width, right.width));
  const h = (canvas.height = Math.max(left.height, right.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  function pixels(image) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, w, h);
  }
  const diff = pixels(left);
  const original = new Uint32Array(diff.data.buffer);
  const current = new Uint32Array(pixels(right).data.buffer);
  let changed = 0;
  for (let i = 0; i < original.length; i++) {
    const x = i % w,
      y = Math.floor(i / w);
    if (
      original[i] !== current[i] ||
      (x < left.width && y < left.height) !== (x < right.width && y < right.height)
    ) {
      changed++;
      diff.data.set([255, 0, 128, 255], i * 4);
    } else original[i] = 0;
  }
  if (changed) ctx.putImageData(diff, 0, 0);
  return {
    changed,
    sizes: [
      [left.width, left.height],
      [right.width, right.height],
    ],
    png: changed ? canvas.toDataURL().split(',')[1] : null,
  };
}

const browser = await chromium.launch();
try {
  assert.equal(browser.version(), before.browser);
  const page = await browser.newPage();
  const results = [];
  for (const file of before.scope) {
    const inputs = await Promise.all(
      [reference, candidate].map((dir) => readFile(join(dir, file), 'base64')),
    );
    const { changed, sizes, png } = await page.evaluate(comparePixels, inputs);
    const geometry = isDeepStrictEqual(before.cases[file], after.cases[file]);
    if (png) await writeFile(join(output, file), Buffer.from(png, 'base64'));
    results.push({ file, changed, sizes, geometry });
  }
  const failures = results.filter((item) => item.changed || !item.geometry);
  await writeFile(
    join(output, 'results.json'),
    JSON.stringify({ reference, candidate, groups, results }, null, 2),
  );
  console.log(results.length, 'pairs,', failures.length, 'differences');
  if (failures.length) {
    console.table(failures.map(({ file, changed, geometry }) => ({ file, changed, geometry })));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
