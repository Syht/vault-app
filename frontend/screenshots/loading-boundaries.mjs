import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run against the same production --stats-json output used for captures.
const { outputs } = JSON.parse(await readFile(process.argv[2], 'utf8'));
const entries = new Map(
  Object.entries(outputs)
    .filter(([file, data]) => file.endsWith('.js') && data.entryPoint)
    .map(([file, data]) => [data.entryPoint, file]),
);
const lazy = [
  'catalog',
  'work-detail',
  'catalog-import',
  'work-enrichment',
  'collections',
  'sagas',
];
assert.deepEqual(
  [...entries.keys()].sort(),
  ['src/main.ts', ...lazy.map((n) => 'src/app/catalog/' + n + '.ts')].sort(),
);

function closure(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const edge of outputs[file].imports ?? []) {
    if (edge.kind === 'import-statement' && !edge.external) closure(edge.path, seen);
  }
  return seen;
}
const main = entries.get('src/main.ts');
const initial = closure(main);
const shared = Object.keys(outputs).filter((file) =>
  Object.hasOwn(outputs[file].inputs, 'src/app/catalog/comparison-value.ts'),
);
assert.equal(shared.length, 1);
assert.ok(!initial.has(shared[0]));
for (const name of lazy) {
  const file = entries.get('src/app/catalog/' + name + '.ts');
  assert.ok(!initial.has(file), name);
  const loaded = closure(file);
  for (const other of entries.values())
    if (other !== main && other !== file)
      assert.ok(!loaded.has(other), file + ' eagerly imports ' + other);
  assert.equal(loaded.has(shared[0]), ['catalog-import', 'work-enrichment'].includes(name), name);
  console.log(
    name,
    [...loaded].filter((chunk) => !initial.has(chunk)),
  );
}
