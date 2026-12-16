// kits/work-declarations.js holds the app's one list of research lifecycle
// values (LIFECYCLES), which the Map and the Research pane validate by and the
// Research pane orders its Lifecycle filter by. docs/manifest-fields.csv is
// where the values are declared, in the summary of `research[].lifecycle`
// ("planning (...), investigating (...) ..."). This holds the two equal, in
// order, so a value added to the manifest's declaration fails here until the
// kit lists it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

function declared() {
  const row = read('docs/manifest-fields.csv').split('\n').find((l) => l.startsWith('research[].lifecycle,'));
  assert.ok(row, 'docs/manifest-fields.csv declares research[].lifecycle');
  return [...row.matchAll(/(?:^|[\s,"])([a-z]+) \(/g)].map((m) => m[1]);
}

function kit() {
  const ctx = { window: {} };
  vm.runInNewContext(read('lib/kits/work-declarations.js'), ctx);
  return ctx.window.WorkDeclarations;
}

test("the kit's lifecycle values are the manifest's, in its order", () => {
  const values = declared();
  assert.ok(values.length >= 2, 'the summary names its values as "value (gloss)"');
  assert.deepEqual([...kit().LIFECYCLES], values);
});

test('an entry is valid with each declared lifecycle, or none, and invalid with another', () => {
  const W = kit(), entry = { path: 'research/x/README.md', label: 'X', kind: 'probe' };
  assert.ok(W.validResearch(entry));
  for (const lifecycle of declared()) assert.ok(W.validResearch({ ...entry, lifecycle }), lifecycle);
  assert.ok(!W.validResearch({ ...entry, lifecycle: 'not-a-lifecycle' }));
});
