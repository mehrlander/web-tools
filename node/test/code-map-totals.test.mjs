// The code map's sums: what a build, a view and a page weigh.
//
// The committed map (data/code-map/web-tools.json) holds per-file bytes and no
// sum over them. Every change in lib/ moves a sum, so while the file held them
// two open pull requests nearly always conflicted on lines neither had written.
// The view adds them up as it loads (lib/alpineComponents/code-map.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
const src = read('lib/alpineComponents/code-map.js');
const withTotals = new Function(src.slice(src.indexOf('  const reacher = data'), src.indexOf('  // The settled force layout')) + '; return withTotals;')();

test('the committed map holds no sum that every change in lib/ would move', () => {
  const map = JSON.parse(read('data/code-map/web-tools.json'));
  assert.deepEqual(map.bundles.map(b => Object.keys(b).sort()), map.bundles.map(() => ['key', 'label', 'path']));
  assert.deepEqual(map.routes.filter(r => r.bundle).map(r => r.key), []);
  assert.deepEqual(map.files.filter(f => f.reach).map(f => f.path), []);
});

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

// Until 2026-12-25 the builder also read the build's second table, what each
// file registers, whose short lines replaced 103 files' sizes: estate.js
// counted as 53 bytes. The build drops a file's comments and keeps its line
// breaks, two bytes each in the string, which is the least a file can weigh.
test('a file\'s size in a build is its source, not another line naming it', () => {
  const map = JSON.parse(read('data/code-map/web-tools.json'));
  const small = map.files.flatMap(f => Object.entries(f.bundle || {}).filter(([, b]) => b.raw < 2 * (f.lines - 1)).map(([k, b]) => `${f.path} (${f.lines} lines) is ${b.raw} bytes in ${k}`));
  assert.deepEqual(small, []);
  for (const { key, path: out } of map.bundles) {
    const sum = map.files.reduce((t, f) => t + (f.bundle?.[key]?.raw || 0), 0), size = Buffer.byteLength(read(out));
    assert.ok(sum > size * 0.9 && sum < size, `${key}: its files add up to ${sum} of ${out}'s ${size} bytes`);
  }
});
