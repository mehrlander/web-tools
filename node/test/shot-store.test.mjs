// Screenshots web-tools makes are kept in web-tools-private's thumbs/, never in
// this public repository (node/build/shot-store.mjs): a page or a UI unit can
// show private data. Two public shots did: the Waiting view's open user calls
// (2026-10-06) and a session's compaction summary on the Compactions page's
// thumbnail (2026-11-22). The galleries read the shots with the viewer's token.
//
// Held here: no screenshot folder is tracked, each writer aims at the store, and the name pages-shots gives a page's shot is the one the
// app's catalogThumbPath and the gallery's catalog look up.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { STORE_ROOT, UNIT_SHOTS, pageShot } from '../build/shot-store.mjs';
import { STORES } from '../build/ui-recipes.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const src = (f) => readFileSync(path.join(repoRoot, f), 'utf8');

test('this repository tracks no screenshot folder', () => {
  const r = spawnSync('git', ['ls-files', '--', 'pages/thumbs', 'data/ui-units/thumbs'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.split('\n').filter(Boolean), []);
});

test('every screenshot writer aims at the private store', () => {
  assert.ok(path.basename(STORE_ROOT) === 'web-tools-private'
    || path.basename(STORE_ROOT) === 'web-tools-private-main'
    || path.basename(STORE_ROOT) === 'main' && path.basename(path.dirname(STORE_ROOT)) === 'web-tools-private');
  for (const s of STORES) assert.ok(s.thumbs.startsWith(STORE_ROOT + path.sep), `${s.name} units' shots go to ${s.thumbs}`);
  // Each writer runs a browser when loaded, so its output path is read, not run.
  const writers = {
    'pages-shots.mjs': /path\.join\(STORE_ROOT, pageShot\(src\)\)/,
    'component-shots.mjs': /const OUT = path\.join\(STORE_ROOT, UNIT_SHOTS\)/,
    'diagram-shots.mjs': /const OUT = path\.join\(STORE_ROOT, DIAGRAM_SHOTS\)/,
    'ui-shots.mjs': /import \{[^}]*\bSTORES\b[^}]*\} from '\.\/ui-recipes\.mjs'/,
    'repo-pages-shots.mjs': /if \(!opts\.repo \|\| !opts\.root \|\| !opts\.out\)/,  // the caller names the folder
  };
  assert.deepEqual(readdirSync(path.join(repoRoot, 'node/build')).filter(f => f.endsWith('-shots.mjs')).sort(), Object.keys(writers).sort());
  for (const [f, aim] of Object.entries(writers)) assert.match(src('node/build/' + f), aim, f);
  assert.ok(UNIT_SHOTS.startsWith('thumbs/mehrlander/web-tools/'));
});

test("a page's shot has the name the app and the gallery look up", () => {
  const m = src('app/index.html').match(/function catalogThumbPath\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'catalogThumbPath was not found');
  const app = new Function('return (' + m[0] + ')')();
  for (const p of ['pages/diff-tool.html', 'pages/news/news.html', 'lib/kits/demos/note.html', 'skills/tree/demo.html'])
    assert.equal(pageShot(p), app('mehrlander/web-tools', p, ''), p);
  const rows = parseCsv(src('pages/pages.csv'));
  assert.ok(rows.length > 50, 'the gallery catalog has its pages');
  for (const r of rows) assert.equal(r.thumb, pageShot(r.code.replace(/^.*\/blob\/main\//, '')), r.title);
});
