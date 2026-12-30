// The reader of kit use (node/build/kits-index.mjs, docs/kits.csv users): the
// loads a file writes out, and those whose path it joins as it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { builtLoads, deriveKits } from '../build/kits-index.mjs';
import { AHEAD } from '../build/registrations.mjs';
import { repoRoot } from '../repo-root.mjs';

const names = new Set(['csv', 'io', 'swipe-deck', 'title-tip']);
const reads = (code) => [...builtLoads(code, names)].sort();

test('a load path joined at run time is read from the list or table it is joined from', () => {
  const two = ['kits/csv.js', 'kits/io.js'];
  assert.deepEqual(reads("for (const kit of ['csv', 'io']) await gh.load('kits/' + kit + '.js');"), two);
  assert.deepEqual(reads("for (const [name, kit] of [['Csv', 'csv'], ['io', 'io']])\n  if (!window[name]) await this._need(`kits/${kit}.js`, name);"), two);
  assert.deepEqual(reads('const PARTS = { Csv: "csv", io: "io" };\nconst get = (n) => ghRef.load("kits/" + PARTS[n] + ".js");'), two);
  assert.deepEqual(reads("const PARTS = ['csv', 'io'];\nfor (const p of PARTS) gh.load('kits/' + p + '.js');"), two);
});

test('a name the call does not take is no load', () => {
  assert.deepEqual(reads("const tabs = ['csv', 'io']; gh.load('kits/' + name + '.js');"), []);
  assert.deepEqual(reads("for (const a of ['csv']) draw(a); for (const b of ['io']) gh.load('kits/' + b + '.js');"), ['kits/io.js']);
  assert.deepEqual(reads("for (const kit of ['csv']) link('lib/kits/' + kit + '.js');"), []);
});

test('the register counts the kits the app loads ahead and those a file loads by a built path', () => {
  const kits = new Map(deriveKits(repoRoot).map((k) => [k.path, k.used_by.split(';')]));
  for (const load of AHEAD) assert.ok(kits.get('lib/' + load).includes('app/index.html'), load);
  assert.ok(kits.get('lib/kits/report-layout.js').includes('lib/alpineComponents/transform-workbench.js'));
  assert.ok(kits.get('lib/kits/linked-swiper.js').includes('lib/alpineComponents/matter-brief.js'));
  assert.ok(kits.get('lib/kits/title-tip.js').includes('lib/alpineComponents/session-repos.js'));
});
