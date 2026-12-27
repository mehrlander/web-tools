// docs/harness-tools.csv and docs/harness-limits.csv: the tools each
// assistant harness offers and the limits observed in its environment, the
// two registries the Map view's Tools tab reads.
//
// The rows are compiled by hand from changelogs, vendor documentation, the
// session records and docs/environment/, which CI cannot reach, so this holds
// their shape, not their truth: one row per key, a harness the tab lays out,
// dates that parse and run forward, a basis wherever a date is given, and a
// first use that names its session.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
const tools = parseCsv(read('docs/harness-tools.csv'));
const limits = parseCsv(read('docs/harness-limits.csv'));
// The harnesses the tab lays out, from its own list.
const HARNESSES = new Function('return ' + read('lib/alpineComponents/map-tools.js').match(/const HARNESSES = (\[[\s\S]*?\n    \]);/)[1])().map(h => h.k);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

for (const [file, rows] of [['harness-tools', tools], ['harness-limits', limits]]) {
  test(`${file}: one row per harness and name, on a harness the tab lays out`, () => {
    const seen = new Set();
    for (const r of rows) {
      const k = `${r.harness}+${r.name}`;
      assert.ok(!seen.has(k), `${k} appears twice`);
      seen.add(k);
      assert.ok(HARNESSES.includes(r.harness), `${k}: harness ${r.harness} is not one of ${HARNESSES.join(', ')}`);
    }
  });

  test(`${file}: every date parses, and a dated arrival says how it was found`, () => {
    for (const r of rows) {
      for (const c of ['arrived', 'checked', 'retired', 'first_use'])
        if (r[c]) assert.match(r[c], DATE, `${r.harness}+${r.name}: ${c} is ${r[c]}`);
      if (r.arrived) assert.ok(r.basis, `${r.harness}+${r.name} has an arrival date and no basis`);
    }
  });
}

test('harness-tools: a first use names its session, and a first-use date is that first use', () => {
  for (const r of tools) {
    assert.equal(!!r.first_use, !!r.first_use_session, `${r.harness}+${r.name}: first_use and first_use_session go together`);
    if (r.basis === 'first-use') assert.equal(r.arrived, r.first_use, `${r.harness}+${r.name}: a first-use arrival is the first use`);
  }
});

test('harness-limits: a limit is checked no earlier than it arrived, and a retired one says when it was last probed', () => {
  for (const r of limits) {
    if (r.arrived && r.checked) assert.ok(r.checked >= r.arrived, `${r.name}: checked ${r.checked} before it arrived ${r.arrived}`);
    if (r.retired) assert.ok(r.checked, `${r.name}: a retired limit says when it was last probed`);
  }
});
