// How a page of pages/ starts: the version a link chooses is the one that runs, and a
// library that does not come is said on the page. Until Alpine starts such a page is
// hidden or has buttons that do nothing, and nothing of the library can speak for it.
//
// A page that takes the whole library in one file (dist/web-tools.js) does so through
// lib/start.js, which is run here; one that takes it in parts imports lib/entry.js.
// PARTS, paths from pages/, are the latter held to it so far; add one here as its start is repaired.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runAt } from '../../lib/own-version.js';
import { bundleEntries } from '../build/bundle-text.mjs';

const PARTS = ['gist-editor', 'annotate', 'citations', 'compression-helper', '../lib/kits/demos/peek', 'transform', 'xlsx-picker'];
const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');

// `code` as a module of a page at `search`, where a file of the library that is imported
// fails (`comes` false) and GitHub answers with `ok`. `log` is what happened, in order.
async function run(code, { search = '', ok = true, comes = false, gh, win = {}, then = '' } = {}) {
  const log = [], fetched = [], said = [], window = win;
  const el = (tag) => ({ tag, style: {}, setAttribute() {}, replaceChildren(...k) { for (const x of k) said.push(x?.textContent ?? x); }, append(...k) { this.replaceChildren(...k); }, querySelector: () => el(),
    set innerHTML(t) { said.push(t); }, set textContent(t) { said.push(t); this.t = t; }, get textContent() { return this.t; } });
  const body = Object.assign(el(), { hidden: true, removeAttribute(a) { if (a === 'x-cloak') this.hidden = false; } });
  const document = { body, createElement: el, getElementById: () => body };
  const URL_ = Object.assign(class extends URL {}, { createObjectURL: () => 'blob:x', revokeObjectURL() {} });
  const location = { search, hash: '', href: 'https://x/pages/a.html' }, real = globalThis.fetch;
  const fetch = async (u) => { fetched.push(u); return { ok, status: ok ? 200 : 404, text: async () => '' }; };
  Object.assign(globalThis, { location, fetch });   // own-version.js reads the page's own
  let failed = '';
  try {
    await new Function('window', 'document', 'location', 'import_', 'fetch', 'URL', 'Blob', 'gh', 'return (async () => {'
      + code.replace(/^export /gm, '').replace(/\bimport\(/g, 'import_(') + '\n' + then + '})()')(
      window, document, location, async (u) => { if (/\/own-version\.js$/.test(u)) return { runAt }; log.push('import ' + u); if (!comes) throw new Error('the file did not come'); }, fetch, URL_, class {},
      gh && { load: async (f) => { log.push('load ' + f); await gh(f); } }).catch((e) => { failed = e.message; });
  } finally { globalThis.fetch = real; delete globalThis.location; }
  return { log, fetched, said: said.filter(Boolean).join(' '), hidden: body.hidden, failed, window };
}
// own way: start.js is a module, and what it imports is answered here
const start = (o = {}) => run(read('lib/start.js'), { then: `await start(${JSON.stringify(o.files || [])});`, ...o });

test('a page whose library does not come says so', async () => {
  const module = (html) => [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => /import\(/.test(c));
  for (const [name, s, cloaked] of [['lib/start.js', await start(), true],
    ...await Promise.all(PARTS.map(async (name) => { const page = read(`pages/${name}.html`); return [name, await run(module(page)), /<body[^>]*x-cloak/.test(page)]; }))]) {
    assert.equal(s.log.filter((l) => l.startsWith('import ')).length, 1, name);
    assert.match(s.said, /the file did not come/, name);
    if (cloaked) assert.equal(s.hidden, false, name + ' stays hidden');
  }
});

test('refs= in a link chooses the library, and use= where there is none, as in lib/entry.js', async () => {
  const at = (ref) => [`https://raw.githubusercontent.com/mehrlander/web-tools/${ref}/dist/web-tools.js`];
  const asks = async (search, win) => { const s = await start({ search, win }); return s.fetched.length ? s.fetched : s.log.filter((l) => l.startsWith('import ')); };
  const refs = '?use=A&refs=mehrlander/home@H&refs=mehrlander/web-tools@F:lib/a.js&refs=mehrlander/web-tools@B';
  assert.deepEqual(await asks('?refs=mehrlander/web-tools@B'), at('B'));
  assert.deepEqual(await asks(refs), at('B'));
  assert.deepEqual(await asks(refs + '&refs=mehrlander/web-tools@C'), at('C'), 'the last of two, as the library names itself');
  assert.deepEqual(await asks('?use=A'), at('A'));
  assert.deepEqual(await asks(refs, { __lib: 'L' }), at('L'), "a renderer's own choice first");
  for (const main of ['', '?use=main', '?refs=mehrlander/home@H']) assert.deepEqual(await asks(main), ['import ../dist/web-tools.js']);
  assert.match((await start({ search: '?use=gone', ok: false })).said, /HTTP 404/);
});

test("the page's own files run in order, and what waits for them goes on when one does not come", async () => {
  const win = {};
  const s = await start({ win, comes: true, files: ['kits/a.js', 'kits/b.js', 'kits/c.js'], gh: async (f) => { if (f === 'kits/b.js') throw new Error('no b'); } });
  assert.deepEqual(s.log.slice(-3), ['import ../dist/web-tools.js', 'load kits/a.js', 'load kits/b.js']);
  await win.__depsReady;   // shut, this case never ends
  assert.deepEqual([s.failed, s.said], ['no b', ''], 'lib/gh-auth.js says it');
  // A component that starts as the library comes in finds the promise.
  assert.ok((await start()).window.__depsReady instanceof Promise, 'made though the library never came');
});

// A page that has to take dist/web-tools.js itself, with its reason.
const ITS_OWN = {};
const pages = execFileSync('git', ['ls-files', 'pages/*.html'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n').map((f) => ({ f,
  code: read(f).replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '') }));

test('every page that takes the whole library does so through lib/start.js', () => {
  // own way: which file a page imports is said by its text alone
  assert.deepEqual(pages.filter(({ code }) => /import\([^)]*dist\/web-tools\.js|runAt\(/.test(code)).map(({ f }) => f), Object.keys(ITS_OWN));
  const started = pages.filter(({ code }) => /lib\/start\.js/.test(code));
  assert.ok(started.length > 20, `${started.length} pages were read`);
  for (const { f, code } of started) {
    const up = '../'.repeat(f.split('/').length - 1), no = (what) => assert.fail(`${f}: ${what}`);
    // Its first two lines fetch lib/start.js and main's library, and only main's: another version's
    // is fetched by its name. A stylesheet or a script ahead of them would hold them up.
    const [tag, start, ahead] = /<link rel="modulepreload" href="([^"]*)">\n<script>(.*)<\/script>/.exec(code) || no('nothing is fetched ahead');
    assert.equal(start, up + 'lib/start.js', f);
    const wrote = (search) => { let out = ''; new Function('document', 'location', ahead)({ write: (t) => { out += t; } }, { search }); return out; };
    assert.equal(wrote('?id=1'), `<link rel="modulepreload" href="${up}dist/web-tools.js">`, f);
    assert.equal(wrote('?use=A') + wrote('?refs=mehrlander/web-tools@B'), '', f);
    // own way: a browser waits by the order of the tags, which jsdom does not
    assert.doesNotMatch(code.slice(0, code.indexOf(tag)), /<link[^>]*stylesheet|<script[^>]*\ssrc=/, f + ': something is waited for before them');
    const [, error, from, list = ''] = /<script type="module" onerror="([^"]*)">\s*import \{ start \} from '([^']*)';[\s\S]*?\bawait start\((?:\[([^\]]*)\])?\);/.exec(code) || no('it starts in another shape');
    assert.equal(from, up + 'lib/start.js', f);
    const says = [];
    new Function('document', error)({ documentElement: { prepend: (t) => says.push(t) } });
    assert.match(says.join(), /This page could not start: lib\/start\.js did not load/, f);
    for (const [, file] of list.matchAll(/'([^']+)'/g)) assert.ok(existsSync(path.join(repoRoot, 'lib', file)), `${f} asks for ${file}`);
  }
});

test('a page that takes Alpine from a CDN by its own tag says when it does not come', () => {
  for (const name of ['launcher', 'reception', 'pip-steps']) {
    const page = read(`pages/${name}.html`);
    const tag = page.match(/<script[^>]*alpinejs[^>]*>/)[0], says = [];
    // own way: the tag's handler is run, not a file of lib/
    new Function('document', tag.match(/ onerror="([^"]*)"/)?.[1] || '')({ body: { prepend: (t) => says.push(t) } });
    assert.match(says.join(), /did not start, because Alpine did not load/, name);
  }
});

test('the rest of the library comes once the page shows, and no file a page starts with is in it', async () => {
  const heard = {};
  let asks = 0;
  const win = { addEventListener: (type, fn) => { heard[type] = fn; }, removeEventListener: (type) => { delete heard[type]; }, GH: { rest: () => { asks++; } } };
  await start({ win, comes: true, files: ['kits/a.js'], gh: async () => {} });
  assert.equal(asks, 0, 'not while the page starts');
  heard['web-tools:content']();
  assert.deepEqual([asks, Object.keys(heard)], [1, []]);
  const first = new Set(bundleEntries(read('dist/web-tools.js')).map((e) => e.path));
  const pages = execFileSync('git', ['ls-files', 'pages/*.html'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n').filter((f) => read(f).includes('lib/start.js'));
  assert.ok(pages.length > 20, pages.length + ' pages');
  // The annotator is 32 KB, and one page starts with it: that page waits, not the rest.
  const waits = pages.flatMap((f) => [.../\bstart\(\[([^\]]*)\]/.exec(read(f))?.[1].matchAll(/'([^']+)'/g) || []].filter(([, k]) => k !== 'kits/annotate.js' && !first.has('lib/' + k)).map(([, k]) => f + ': ' + k));
  assert.deepEqual(waits, [], 'add it to FIRST in node/build/build-lib.mjs, or the page waits for the second file');
});
