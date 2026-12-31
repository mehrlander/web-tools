import test from 'node:test';
import assert from 'node:assert/strict';
import { testFiles } from '../testing/select.mjs';
import { partFiles } from '../testing/suite.mjs';
import { ranked, fitting, parts, branchChanges } from '../testing/quick.mjs';
import { repoRoot } from '../repo-root.mjs';
import { scratchRepo } from './scratch-git.mjs';

const t = (name) => `node/test/${name}.test.mjs`;
const row = (name, ms, extra = {}) => ({ path: t(name), elapsed_ms: ms, files: [t(name)], directories: [], missing: [], ...extra });
const names = (list) => list.map((x) => x.path.replace(/^node\/test\/|\.test\.mjs$/g, ''));
const order = (rows, changed, extra = {}) => names(ranked({ rows, tests: rows.map((r) => r.path), changed, ...extra }));

test('a changed test comes first, then the reader fewest others share, and an unrelated test is left out', () => {
  const rows = [row('common-a', 900, { files: ['lib/a.js'] }), row('common-b', 900, { files: ['lib/a.js'] }),
    row('own', 900, { files: ['lib/b.js'] }), row('unrelated', 100), row('touched', 900)];
  assert.deepEqual(order(rows, ['lib/a.js', 'lib/b.js', t('touched')]), ['touched', 'own', 'common-a', 'common-b']);
});

test('of two alike the quicker comes first, and a tree-wide check comes before readers that others share', () => {
  const rows = [row('slow', 9000, { files: ['lib/a.js'] }), row('fast', 1000, { files: ['lib/a.js'] }), row('rule', 1000)];
  assert.deepEqual(order(rows, ['lib/a.js'], { gates: [t('rule')] }), ['rule', 'fast', 'slow']);
});

test('a test named for the changed file, one the last run never saw, and one that looks for an absent path all have a reason', () => {
  const rows = [row('widget', 1000), row('absent', 1000, { missing: ['lib/new'] }), row('listing', 1000, { directories: ['lib'] }), row('root', 1000, { directories: ['.'] })];
  const list = ranked({ rows, tests: [...rows.map((r) => r.path), t('fresh')], changed: ['lib/new/widget.js'] });
  assert.deepEqual(Object.fromEntries(list.map((x) => [names([x])[0], x.why])), {
    widget: 'named for lib/new/widget.js', fresh: 'not in the last full run',
    absent: 'looks for lib/new/widget.js', listing: 'lists the folder of lib/new/widget.js' });
});

test('the set stops at the time given, a later test that still fits is taken, and a changed test runs whatever it costs', () => {
  const list = [{ path: 'a', ms: 600, why: 'reads x' }, { path: 'b', ms: 600, why: 'reads x' }, { path: 'c', ms: 300, why: 'reads x' }, { path: 'd', ms: 5000, why: 'changed' }];
  const { picked, used, left } = fitting(list, 1000);
  assert.deepEqual([picked.map((x) => x.path), used, left], [['a', 'c', 'd'], 5900, 1]);
  assert.deepEqual(fitting(list, 9000, 500).picked.map((x) => x.path), ['c', 'd'], 'and none longer than the limit by itself, unless it changed');
});

test("a pull request's change is read from its merge with main, in a checkout two commits deep", () => {
  const repo = scratchRepo({ files: { 'lib/a.js': '1' } });
  repo.git('checkout', '-q', '-b', 'work');
  repo.commit('b', { 'lib/b.js': '1' });
  repo.git('checkout', '-q', 'main');
  repo.commit('c', { 'lib/c.js': '1' });
  repo.git('merge', '-q', '--no-ff', '-m', 'merge', 'work');
  assert.deepEqual(branchChanges(repo.dir, 'HEAD^1'), ['lib/b.js']);
});

test('the parts hold every picked test once and share the time evenly', () => {
  const picked = [5, 4, 3, 3, 2, 1].map((s, i) => ({ path: `t${i}`, ms: s * 1000 }));
  const out = parts(picked, 2);
  assert.deepEqual(out.map((p) => p.ms), [9000, 9000]);
  assert.deepEqual(out.flatMap((p) => p.tests.map((x) => x.path)).sort(), picked.map((x) => x.path));
});

test('the changes are those since the branch left its base, uncommitted work included, and a missing base says what to do', () => {
  const repo = scratchRepo({ files: { 'lib/a.js': '1' } });
  repo.git('checkout', '-q', '-b', 'work');
  repo.commit('b', { 'lib/b.js': '1' });
  repo.put({ 'lib/c.js': '1' });
  assert.deepEqual(branchChanges(repo.dir, 'main'), ['lib/b.js', 'lib/c.js']);
  assert.throws(() => branchChanges(repo.dir, 'origin/nowhere'), /cannot compare this checkout with origin\/nowhere.*Fetch it, or name another with --base/s);
});

test('the eight parts of the whole suite hold every test file exactly once', () => {
  const all = Array.from({ length: 8 }, (_, i) => partFiles(`${i + 1}/8`)).flat();
  assert.deepEqual(all.sort(), testFiles(repoRoot));
  for (const wrong of ['0/8', '9/8', '1', '1/0', 'a/b']) assert.throws(() => partFiles(wrong), /--part takes I\/N/);
});
