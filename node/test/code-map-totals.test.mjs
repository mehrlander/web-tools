// The code map's sums: what a build, a view and a page weigh.
//
// The map (data/code-map/web-tools.json) holds per-file bytes and no sum over
// them. The view adds them up as it loads (lib/alpineComponents/code-map.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
const src = read('lib/alpineComponents/code-map.js');
const withTotals = new Function(src.slice(src.indexOf('  const reacher = data'), src.indexOf('  // The settled force layout')) + '; return withTotals;')();

test('the view adds up each build, and what each view and page reaches', () => {
  const file = (path, raw, more) => ({ path, layer: 'kit', ...(raw ? { bundle: { app: { raw, gz: raw / 10 }, lib: { raw: raw * 2, gz: raw / 5 } } } : {}), ...more });
  const data = withTotals({
    bundles: [{ key: 'app' }, { key: 'lib' }],
    files: [file('lib/a.js', 100), file('lib/b.js', 200), file('lib/c.js', 400), file('lib/alone.js', 800), file('pages/p.html', 0, { layer: 'page' }), file('pages/q.html', 0, { layer: 'page' })],
    edges: [{ from: 'lib/a.js', to: 'lib/b.js', kind: 'loads' }, { from: 'lib/b.js', to: 'lib/a.js', kind: 'mounts' }, { from: 'lib/b.js', to: 'lib/c.js', kind: 'calls' },
      { from: 'pages/p.html', to: 'lib/c.js', kind: 'imports' }, { from: 'lib/a.js', to: 'pages/q.html', kind: 'frames' }],
    routes: [{ key: 'v', files: ['lib/a.js', 'pages/p.html', 'lib/gone.js'] }],
  });
  assert.deepEqual(data.bundles, [{ key: 'app', raw: 1500, gz: 150, files: 4 }, { key: 'lib', raw: 3000, gz: 300, files: 4 }]);
  assert.deepEqual(data.routes[0].bundle, { raw: 300, gz: 30, files: 2 }, 'loads and mounts are followed, a call is not, and a framed page is left out');
  assert.deepEqual(data.files.filter(f => f.reach).map(f => [f.path, f.reach]), [['pages/p.html', { raw: 800, gz: 80, files: 1 }], ['pages/q.html', { raw: 0, gz: 0, files: 0 }]]);
});
