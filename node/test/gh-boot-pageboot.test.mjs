// The load-race guard: gh-boot's FAB timer must wait for a page-published
// window.__pageBoot before starting its own Alpine. The race is real and was
// hit live (shorter.html on a phone through a #gh= toss: the chain's four
// sequential API round trips outran the 1500ms timer, and gh-boot's Alpine
// initialized the page's inline x-data against helpers that had not loaded).
// gh-boot itself is network-bound, so its mount block is cut out and run on a
// clock the test moves.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';

const boot = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

// The mount block, run in a window holding `props`: each file it loads, with
// the clock's reading. A wait passes at once and moves the clock by its length.
const mountBlock = boot.match(/  try \{\n    if \([^\n]*wantsFab\(window\)[\s\S]*?\n  \} catch \(e\) \{[^\n]*/)[0];
const FAB_BOOT = { fab: 'fab', picker: 'picker', alpine: 'alpine' };
function runMount(props) {
  const win = Object.assign(new JSDOM('').window, props), loads = [];
  let now = 0;
  new Function('window', 'document', 'wantsFab', 'FAB_BOOT', 'gh', 'setTimeout', 'Date', mountBlock)(
    win, win.document, () => true, FAB_BOOT, { load: async f => { loads.push([f, now]); } },
    (fn, ms) => setImmediate(() => { now += ms; fn(); }), { now: () => now });
  return loads;
}
const spin = async () => { for (let i = 0; i < 400; i++) await new Promise(setImmediate); };

test('gh-boot awaits window.__pageBoot before its Alpine fallback', async () => {
  let fail;
  const loads = runMount({ __pageBoot: new Promise((_, reject) => { fail = reject; }) });
  await spin();
  assert.deepEqual(loads, [], 'nothing loads while the page chain runs');
  fail(new Error('a file did not load'));
  await spin();
  assert.deepEqual(loads.map(([f]) => f), ['fab', 'picker', 'alpine'], 'a failed page chain must not block the FAB mount');
});

test('the canonical boot block publishes window.__pageBoot', () => {
  // New pages copy the README block, so the guard has to be in it by
  // construction; per-page adoption elsewhere is tracked, not asserted here.
  assert.match(readme, /window\.__pageBoot\s*=\s*\(async \(\) => \{/);
  assert.match(readme, /await window\.__pageBoot/);
});

test('gh-boot also waits for loader quiescence, so unguarded pages are covered', async () => {
  // The second layer: pages that publish no __pageBoot (all of them, today)
  // are protected by the in-flight tally gh-api.js keeps on the GH class.
  const loading = runMount({ GH: { _loading: 1, _loadQuietAt: 0 } });
  const justQuiet = runMount({ GH: { _loading: 0, _loadQuietAt: 1400 } });
  await spin();
  assert.deepEqual(loading[0], ['fab', 13500], 'waits out its whole allowance while files are in flight');
  assert.deepEqual(justQuiet[0], ['fab', 1800], 'and 400ms past the last one');
  const api = readFileSync(path.join(repoRoot, 'lib/gh-api.js'), 'utf8');
  assert.match(api, /C\._loading = \(C\._loading \|\| 0\) \+ 1/, 'the loader counts up');
  assert.match(api, /finally \{\s*C\._loading -= 1;\s*C\._loadQuietAt = Date\.now\(\);/, 'and down, with the quiet stamp, on every exit');
});
