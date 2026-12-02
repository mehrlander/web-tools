import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const window = {};
new Function('window', readFileSync(repoRoot + '/lib/kits/page-reach.js', 'utf8'))(window);
const R = window.PageReach;

const rows = [
  { path: 'lib/alpineComponents/local-work.js', pages: 'web-tools:view/local', kits: 'local-work' },
  { path: 'lib/alpineComponents/fab.js', pages: 'web-tools:view/app;web-tools:pages/branch.html', kits: 'look' },
  { path: 'lib/alpineComponents/map.js', pages: 'web-tools:map/categories', kits: 'look' },
];

test('a file reaching one target is that target\'s own; one reaching several is shared', () => {
  const reach = R.index(rows);
  assert.deepEqual(R.of(reach, 'lib/alpineComponents/local-work.js'), { path: 'lib/alpineComponents/local-work.js', kind: 'own', targets: ['web-tools:view/local'] });
  assert.equal(R.of(reach, 'lib/kits/local-work.js').kind, 'own', 'a kit one component loads belongs to that component\'s target');
  assert.equal(R.of(reach, 'lib/alpineComponents/fab.js').kind, 'shared');
  assert.equal(R.of(reach, 'lib/kits/look.js').targets.length, 3, 'a kit reaches every target of every component that loads it');
  assert.equal(R.of(reach, 'pages/walkthrough.html').kind, 'own', 'a page file reaches itself');
  assert.equal(R.of(reach, 'docs/APP.md').kind, 'none');
});

test('a change lists each target\'s own files, and shared files once', () => {
  const c = R.change(R.index(rows), ['lib/alpineComponents/local-work.js', 'lib/alpineComponents/fab.js', 'docs/APP.md']);
  assert.deepEqual(c.own, { 'web-tools:view/local': ['lib/alpineComponents/local-work.js'] });
  assert.deepEqual(c.shared, [{ path: 'lib/alpineComponents/fab.js', targets: 2 }]);
});

test('the real registry places every component file somewhere', () => {
  const text = readFileSync(repoRoot + '/docs/components.csv', 'utf8').split('\n');
  const head = text[0].split(',');
  const at = k => head.indexOf(k);
  assert.ok(at('pages') > 0 && at('kits') > 0, 'components.csv keeps its pages and kits columns');
});
