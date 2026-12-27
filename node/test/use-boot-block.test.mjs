// use-boot-block.test.mjs — the ?use= boot, which is how every render link in
// the conventions reaches a branch.
//
// A loader page imports lib/entry.js, which under ?use= fetches that ref's
// lib/gh-api.js from raw.githubusercontent and blob-imports it. The blob: URL
// carries no ref for gh-api to parse out of import.meta.url, so entry.js hands
// it one: window.__ghBlobBoot = { repo, ref }, read at gh-api.js's module scope.
//
// The defect this exists for: pages/audit-render.html shipped a hand-rolled
// copy of that block setting { ref, base }. `repo` was undefined, every load
// asked api.github.com for /repos//contents/…, and the page rendered blank with
// a FAB on it. The suite was green, because no test sets `use` and the toss's
// #gh= route is what injects it. Some sixty pages carried their own copy of the
// block then. Since 2026-09-26 there is one copy, in lib/entry.js, and since
// 2026-12-27 the pre-build pages share one too, runAt in lib/own-version.js.
// Two pages fetch dist/<bundle>.js themselves: the app and pages/dictate.html,
// which name the commit a branch stands at first.
//
// So this reads the blocks as text and holds two things: no page hand-rolls
// the chain block again, and the blocks that remain carry what the runtime
// needs, in the right order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const walk = dir => readdirSync(dir).flatMap(name => {
  const full = path.join(dir, name);
  if (name === 'node_modules') return [];
  if (statSync(full).isDirectory()) return walk(full);
  return name.endsWith('.html') ? [full] : [];
});

const pages = ['app', 'pages', 'popups', 'lib', 'archive']
  .flatMap(d => walk(path.join(repoRoot, d)))
  .map(full => ({ rel: path.relative(repoRoot, full).split(path.sep).join('/'),
                  src: readFileSync(full, 'utf8') }));

// The raw fetch is what identifies a hand-written ?use= block: the pre-build
// pages fetch dist/<bundle>.js. (The chain block lives in lib/entry.js, below.)
const RAW = /https:\/\/raw\.githubusercontent\.com\/([^/`'"]+\/[^/`'"]+)\/\$\{(\w+)\}\/([^`'"]+)/g;

// One block per raw fetch: from the `if (` guarding it to the revoke that ends
// it. Every page in the tree writes it in that shape.
//
// A raw fetch that does NOT blob-import is a different thing and not this
// gate's business: toss-render's bookmarklet reads a blob's text off
// raw.githubusercontent and hands it to the gzip route, and it recovers from a
// bad response rather than throwing on one.
function blocks(src) {
  return [...src.matchAll(RAW)].map(m => {
    const open = src.lastIndexOf('if (', m.index);
    const close = src.indexOf('revokeObjectURL', m.index);
    if (close < 0) return null;
    const text = src.slice(open, close);
    if (!/URL\.createObjectURL/.test(text) || !/await\s+import\s*\(/.test(text)) return null;
    return { repo: m[1], refVar: m[2], file: m[3], text };
  }).filter(Boolean);
}

const found = pages.flatMap(p => blocks(p.src).map(b => ({ ...b, rel: p.rel }))).filter(b => b.file.endsWith('.js'));

test('two pages fetch a pre-build themselves, and the rest go through runAt', () => {
  assert.deepEqual(found.map(b => b.rel).sort(), ['app/index.html', 'pages/dictate.html']);
  const shared = pages.filter(p => /m\.runAt\((ref|use), 'dist\/web-tools\.js'\)/.test(p.src));
  assert.ok(shared.length >= 25, `only ${shared.length} pages call runAt; the shape moved and this gate went blind`);
  assert.deepEqual(pages.filter(p => /\/web-tools[@/]\$\{\w+\}\/(lib|dist)\//.test(p.src)).map(p => p.rel).sort(),
    ['app/index.html', 'pages/dictate.html'], 'no other page reads its code at a version by hand');
});

test('a fetch that failed is never blob-imported', () => {
  // raw answers a bad ref with an HTML 404 page and a 200-shaped body is not
  // what makes it importable: the Blob sets its own JS type, so the page would
  // import the error page and fail somewhere unrelated.
  const bad = found.filter(b => !/if\s*\(!\w+\.ok\)\s*throw/.test(b.text)).map(b => b.rel);
  assert.deepEqual([...new Set(bad)], [],
    'a ?use= block blob-imports without checking the response');
});

test('the two wait for own-version.js before they run what they fetched', () => {
  for (const b of found) assert.match(b.text, /Promise\.all\(\[\s*fetch\([^;]*import\('\.\.\/lib\/own-version\.js'\)\.then\(m => m\.own\(\)[^;]*\]\);[\s\S]*await import\(/, b.rel);
});

// ── the chain family: one block, in lib/entry.js ────────────────────────────
// The one page allowed its own copy: an instrument whose subject is the boot.
// It takes entry.js's two routes apart to learn which one kills Safari's web
// process under a toss shell (docs/showing-consolidation.md, experiment E1), so
// routing it through entry.js would remove the variable it measures. Delete the
// page, and this line, when E1 is settled.
// The commit it boots at is main's own, asked of GitHub: no address names it.
const BOOT_PROBES = new Set(['pages/scratch/shell-pin-probe.html']);

test('no page hand-rolls the gh-api.js boot; the chain pages import lib/entry.js', () => {
  const rolled = pages.filter(p => !p.rel.startsWith('archive/') && !BOOT_PROBES.has(p.rel) &&
    /raw\.githubusercontent\.com\/[^`'"]*\/lib\/gh-api\.js/.test(p.src)).map(p => p.rel);
  assert.deepEqual(rolled, [],
    'a page fetches lib/gh-api.js itself; import lib/entry.js instead, which is the one copy');
  const importers = pages.filter(p => /import\(\s*['"`]https:\/\/mehrlander\.github\.io\/web-tools\/lib\/entry\.js/.test(p.src));
  assert.ok(importers.length >= 50,
    `only ${importers.length} pages import lib/entry.js; the shape moved and this gate went blind`);
  assert.ok(importers.some(p => p.rel === 'pages/audit-render.html'),
    'the page the defect shipped on no longer boots through entry.js');
});

// Runs entry.js's code and holds the values gh-api.js will read: the repo is
// web-tools itself, the ref the one the selection resolved. What own-version.js
// answers is refs-select.test.mjs's; here it lets everything through.
async function bootWith(search, ok = true) {
  const code = readFileSync(path.join(repoRoot, 'lib/entry.js'), 'utf8');
  const fetched = [], imported = [];
  const win = { document: { body: { hidden: true, removeAttribute() { this.hidden = false; }, replaceChildren(t) { this.says = t; } } } };
  const fn = new Function('window', 'location', 'import_', 'fetch', 'URL', 'Blob', 'URLSearchParams',
    'return (async () => {' + code
      .replace(/import\.meta\.url/g, "'https://x/lib/entry.js'")
      .replace(/\bimport\(/g, 'import_(') + '})();');
  const URL_ = Object.assign(function (...a) { return new URL(...a); }, {
    createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
  const failed = await fn(win, { search }, async u => {
      if (u === './own-version.js') return { own: async () => {} };
      imported.push([u, win.__ghBlobBoot?.ref]);
    },
    async u => { fetched.push(u); return { ok, status: ok ? 200 : 404, text: async () => '' }; },
    URL_, class { }, URLSearchParams).then(() => '', e => e.message);
  return { boot: win.__ghBlobBoot, fetched, imported, failed, body: win.document.body };
}

test('entry.js hands gh-api a repo and the fetched ref, before the import, and checks the response', async () => {
  // gh-api reads __ghBlobBoot at module scope, so it must be set first.
  assert.deepEqual((await bootWith('')).imported, [['./gh-api.js', 'main']]);
  assert.deepEqual((await bootWith('?use=Y')).imported, [['blob:x', 'Y']]);
  const bad = await bootWith('?use=gone', false);
  assert.match(bad.failed, /gh-api\.js@gone answered HTTP 404/);
  assert.deepEqual(bad.imported, [], 'a failed fetch must not be blob-imported');
  assert.match(bad.body.says, /did not load.*HTTP 404/, 'and the page says so');
  assert.equal(bad.body.hidden, false);
  // A path entry previews one file or folder over an otherwise unchanged library.
  const folder = await bootWith('?refs=mehrlander/web-tools@Z:lib/');
  assert.deepEqual([folder.boot.ref, folder.fetched], ['main', ['https://raw.githubusercontent.com/mehrlander/web-tools/Z/lib/gh-api.js']]);
});

test('entry.js stamps the web-tools repo and the ref the selection resolved', async () => {
  const none = await bootWith('');
  assert.deepEqual(none.boot, { repo: 'mehrlander/web-tools', ref: 'main' });
  assert.deepEqual(none.fetched, [], 'main is a native import, with no fetch');
  const use = await bootWith('?use=Y&refs=mehrlander/web-tools@X:lib/gh-api.js');
  assert.deepEqual(use.boot, { repo: 'mehrlander/web-tools', ref: 'Y' });
  assert.deepEqual(use.fetched, ['https://raw.githubusercontent.com/mehrlander/web-tools/X/lib/gh-api.js']);
  const refs = await bootWith('?refs=mehrlander/web-tools@X&use=Y');
  assert.equal(refs.boot.ref, 'X');
});
