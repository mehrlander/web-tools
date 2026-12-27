// How a page of pages/ starts: the version a link chooses is the one that runs, and a
// library that does not come is said on the page. Until Alpine starts such a page is
// hidden or has buttons that do nothing, and nothing of the library can speak for it.
//
// A page that takes the whole library in one file (dist/web-tools.js) takes a chosen
// version of it through lib/own-version.js; one that takes it in parts imports lib/entry.js. These are the pages held
// to it so far; add one here as its start is repaired.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runAt } from '../../lib/own-version.js';

const WHOLE = ['inquiry', 'user-call', 'matter', 'open', 'cat-map', 'compactions', 'probe-snap', 'probe', 'idea-board'];
const PARTS = ['gist-editor', 'annotate', 'citations', 'compression-helper', 'peek', 'transform', 'xlsx-picker'];

// The page's module script, up to where the library is in, run with an import that fails.
async function start(name, { search = '', ok = true } = {}) {
  const page = readFileSync(path.join(repoRoot, 'pages', name + '.html'), 'utf8');
  const code = [...page.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => /import\(/.test(c));
  const fetched = [], imported = [], said = [];
  const el = () => ({ style: {}, setAttribute() {}, replaceChildren(...k) { for (const x of k) said.push(x?.textContent ?? x); }, append(...k) { this.replaceChildren(...k); },
    set innerHTML(t) { said.push(t); }, set textContent(t) { said.push(t); this.t = t; }, get textContent() { return this.t; } });
  const body = Object.assign(el(), { hidden: true, removeAttribute(a) { if (a === 'x-cloak') this.hidden = false; } });
  const run = new Function('window', 'document', 'location', 'import_', 'fetch', 'URL', 'Blob', 'return (async () => {' + code.replace(/\bimport\(/g, 'import_(') + '\n})()');
  const URL_ = Object.assign(class extends URL {}, { createObjectURL: () => 'blob:x', revokeObjectURL() {} });
  const location = { search, hash: '', href: 'https://x/pages/' + name + '.html' }, real = globalThis.fetch;
  const fetch = async (u) => { fetched.push(u); return { ok, status: ok ? 200 : 404, text: async () => '' }; };
  Object.assign(globalThis, { location, fetch });   // own-version.js reads the page's own
  try {
    await run({}, { body, createElement: el, getElementById: () => body }, location,
      async (u) => { if (/\/own-version\.js$/.test(u)) return { runAt }; imported.push(u); throw new Error('the file did not come'); }, fetch, URL_, class {}).catch(() => {});
  } finally { globalThis.fetch = real; delete globalThis.location; }
  return { fetched, imported, said: said.filter(Boolean).join(' '), hidden: body.hidden, cloaked: /<body[^>]*x-cloak/.test(page) };
}

test('a page whose library does not come says so', async () => {
  for (const name of [...WHOLE, ...PARTS]) {
    const s = await start(name);
    assert.equal(s.imported.length, 1, name);
    assert.match(s.said, /the file did not come/, name);
    if (s.cloaked) assert.equal(s.hidden, false, name + ' stays hidden');
  }
});

test('refs= in a link chooses the library, and use= where there is none, as in lib/entry.js', async () => {
  const at = (ref) => [`https://raw.githubusercontent.com/mehrlander/web-tools/${ref}/dist/web-tools.js`];
  for (const name of WHOLE) {
    assert.deepEqual((await start(name, { search: '?refs=mehrlander/web-tools@B' })).fetched, at('B'), name);
    assert.deepEqual((await start(name, { search: '?use=A&refs=mehrlander/web-tools@B' })).fetched, at('B'), name);
    assert.deepEqual((await start(name, { search: '?use=A' })).fetched, at('A'), name);
    assert.match((await start(name, { search: '?use=gone', ok: false })).said, /HTTP 404/, name);
  }
});

test('a page that takes Alpine from a CDN by its own tag says when it does not come', () => {
  for (const name of ['launcher', 'reception', 'pip-steps']) {
    const page = readFileSync(path.join(repoRoot, 'pages', name + '.html'), 'utf8');
    const tag = page.match(/<script[^>]*alpinejs[^>]*>/)[0], says = [];
    new Function('document', tag.match(/ onerror="([^"]*)"/)?.[1] || '')({ body: { prepend: (t) => says.push(t) } });
    assert.match(says.join(), /did not start, because Alpine did not load/, name);
  }
});
