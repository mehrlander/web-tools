// What the Map keeps of a reader's place now that a tab's file mounts when the
// tab is first shown (lib/alpineComponents/map.js, MAP_PARTS).
//
// By then the shell has rewritten the address, a token may have landed, and a
// file or a library may have failed to load. Each case here failed when the tabs
// first left the Map's own component (web-tools#2390).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, until, repoRoot, captureAlpineErrors, fakeLayout, readerSettles, runLib } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';

// The address as the shell leaves it: a Context section is ?view=context.
const { window } = makeWindow({ url: 'https://localhost/app/?view=context&tab=comments' });
const { document } = window;
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
const { asked } = await mountMap(window, Alpine);

let token = false;
const shell = over => {
  window.__app = Alpine.reactive({ mapTab: 'aims', docsTab: '', mapCtx: {}, _authState: 'public',
    hasToken: () => token, goMapTab() {}, goDocs() {},
    setMapCtx(spec) { this.mapCtx = { ...this.mapCtx, ...spec }; }, ...over });
  return window.__app;
};
// The Map mounted in a pane, with one tab open; `part` answers for a mounted part.
const mount = async (args, over) => {
  const app = shell(over), pane = document.createElement('div'), el = document.createElement('div');
  pane.dataset.pane = 'map';
  el.setAttribute('x-data', `map(${args})`);
  pane.append(el); document.body.append(pane);
  Alpine.initTree(el);
  await tick(4);
  const part = key => { const p = el.querySelector(`[data-map-part="${key}"]`); return p && Alpine.$data(p); };
  return { app, pane, el, data: Alpine.$data(el), part, close: () => { Alpine.destroyTree(el); pane.remove(); } };
};

test('a link to Comments or to Growth keeps what it names, though the part mounts after the address is rewritten', async () => {
  const c = await mount("{ host: 'docs' }", { docsTab: 'comments', mapCtx: { about: 'fab' } });
  assert.equal(c.part('comments').cmtQ, 'fab');
  assert.equal(c.app.mapCtx.about, 'fab', 'and the shell still holds it, so the address does');
  c.close();
  const g = await mount("{ host: 'docs' }", { docsTab: 'growth', mapCtx: { growthrepo: 'mehrlander/home' } });
  assert.equal(g.part('growth').growthRepo, 'mehrlander/home');
  g.close();
});

test('Comments reads a payload that lists a comment\'s lines, and an older one that puts the line number first', async () => {
  const c = await mount("{ host: 'docs' }", { docsTab: 'comments' });
  const of = rows => { const d = c.part('comments').cmtIndex({ files: [['lib/x.js', rows]] }, 'o/r', 'main'); return JSON.parse(JSON.stringify({ blocks: d.blocks, docs: [...d.docs.keys()] })); };
  const now = of([['header', ['Read docs/x.md', 'first'], ['docs/x.md'], []], ['comment', 'then this', [], []]]);
  assert.deepEqual(now.blocks.map(b => [b.kind, b.text, b.refs]), [['header', 'Read docs/x.md\nfirst', ['docs/x.md']], ['comment', 'then this', []]]);
  assert.deepEqual(now.docs, ['docs/x.md']);
  assert.deepEqual(of([[1, 'header', 'Read docs/x.md\nfirst', ['docs/x.md'], []], [40, 'comment', 'then this', [], []]]), now);
  c.close();
});

test('a pick in Tests shows a phone the list\'s head, its filter rows, clear of the pinned tabs', async () => {
  const m = await mount('', { mapTab: 'tests' });
  const nav = m.el.querySelector('[data-map-sticky="nav"]'), filters = m.el.querySelector('[data-test-filters]');
  const at = (el, box) => { el.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, ...box }); };
  nav.style.position = 'sticky';
  at(nav, { bottom: 140 });
  const pick = async top => {
    at(filters, { top }); m.pane.scrollTop = 900;
    m.part('tests').toggleDim('kind', 'behavior'); await tick(3);
    return m.pane.scrollTop;
  };
  assert.equal(await pick(240), 900, 'rows in view stay under the finger');
  assert.equal(await pick(100), 852, 'rows the tabs cover come out below them');
  nav.style.position = '';
  assert.equal(await pick(100), 900, 'nothing is pinned on a desktop');
  m.close();
});

test('a jump in Tests scrolls the pane alone, and stops clear of the pinned tabs', async () => {
  const m = await mount('', { mapTab: 'tests' });
  const runs = m.el.querySelector('[data-test-execution]');
  const nav = m.el.querySelector('[data-map-sticky="nav"]');
  runs.getBoundingClientRect = () => ({ top: 5000 });
  m.pane.getBoundingClientRect = () => ({ top: 60 });
  nav.getBoundingClientRect = () => ({ bottom: 140 });
  const jump = () => { m.pane.scrollTop = 30; m.part('tests').jumpTests('testRuns'); return m.pane.scrollTop; };
  nav.style.position = 'sticky';
  assert.equal(jump(), 30 + 5000 - 140 - 12);
  nav.style.position = '';
  assert.equal(jump(), 30 + 5000 - 60 - 12, 'nothing is pinned on a desktop');
  assert.ok(window.document.activeElement === runs.querySelector('h3'), 'focus goes with it');
  m.close();
});

test('Context picks its usage up when a token lands after it opened', async () => {
  const m = await mount('', { mapTab: 'context' });
  assert.ok(m.data.skillsReg, 'the skills registry loaded with the tab');
  assert.equal(m.part('harness'), null, 'and the Skills tab\'s part is not mounted');
  assert.ok(!asked.some(a => a.path === 'state/sessions.json'), 'no token, no private read');
  token = true; window.TOKEN = 'ghp_test';
  m.app._authState = 'auth';
  await until(() => m.data.docReads, 'the sessions cache');
  assert.equal(m.data.docReadsSessions, 42);
  m.close(); token = false;
});

test('a tab whose file fails to load says so, and tries again on Retry and on a second visit', async () => {
  const m = await mount('', { mapTab: 'aims' });
  delete window.__mapParts.peeves;
  const loads = [], src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/map-peeves.js'), 'utf8');
  window.gh = { load: async (p, o) => { if (!/map-peeves/.test(p)) return; loads.push(o); if (loads.length < 3) throw new Error('offline'); new window.Function(src)(); } };
  m.app.mapTab = 'peeves';
  await until(() => m.data.partBroken, 'the failure');
  assert.match(m.data.partWait, /^This tab could not be loaded: offline/);
  m.el.querySelector('[data-map-part-wait] button').click();
  await until(() => loads.length > 1 && m.data.partBroken, 'the second failure');
  assert.equal(loads.length, 2, 'Retry asks again');
  assert.match(m.data.partWait, /offline/);
  m.app.mapTab = 'aims'; await tick(2);
  m.app.mapTab = 'peeves';
  await until(() => m.part('peeves'), 'the tab');
  assert.equal(loads.length, 3);
  assert.ok(loads.every(o => o?.retry), 'each ask is a new try, since the loader answers from its own record of the last one');
  assert.equal(m.data.partWait, '');
  assert.ok(m.part('peeves'));
  m.close();
});

// lib/gh-boot.js wraps gh.load and is network-bound, so its wrapper is lifted
// out and run over a stub, as gh-boot-look.test.mjs does.
test('gh.load answers a failed path with the same failure, and tries it again only when asked to', async () => {
  const src = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
  const from = src.indexOf('  const STALL_MS = '), end = src.indexOf('\n  };\n', from) + 5;
  const calls = [], w = { __loadedScripts: [], gh: new (class { async load(p) { calls.push(p); if (calls.length < 2) throw new Error('offline'); return 'ran'; } })() };
  new Function('window', 'loadCache', 'fire', src.slice(from, end))(w, new Map(), () => {});
  await assert.rejects(w.gh.load('x.js'), /offline/);
  await assert.rejects(w.gh.load('x.js'), /offline/);
  assert.equal(calls.length, 1, 'an ordinary ask costs no second request');
  assert.equal(await w.gh.load('x.js', { retry: true }), 'ran');
  assert.equal(await w.gh.load('x.js', { retry: true }), 'ran');
  assert.equal(calls.length, 2, 'and a load that worked is not run twice');
  assert.deepEqual(w.__loadedScripts.map(e => [e.path, e.status, e.error]), [['x.js', 'ok', null]], 'one row a file');
});

test('a Markdown library that failed to load is asked for again by the next document', async () => {
  const had = window.DOMPurify; delete window.DOMPurify; delete window.marked;
  const scripts = () => [...document.head.querySelectorAll('script[src*="marked"]')];
  const ask = async () => { const read = window.MapUi.sheetMarked(); read.catch(() => {}); await tick(1); return [read, scripts().at(-1)]; };
  const [first, one] = await ask();
  one.onerror();
  await assert.rejects(first, /did not load/);
  const [second, two] = await ask();
  assert.notEqual(two, one, 'a new request');
  for (const s of document.head.querySelectorAll('script[src*="cdn.jsdelivr.net"]')) s.onload();
  await second;
  window.DOMPurify = had;
});

test('Scheduled\'s About says which machine starts a task and whose clock each time is on', async () => {
  const m = await mount('', { mapTab: 'scheduled' });
  assert.match(m.data.about.notes.join(' '), /the Lenovo starts its own\. The registry's times are UTC; this tab's are local\./);
  m.close();
});

test('the app\'s page loads no Map kit by name, since its bundle boots them', () => {
  // A preview (?use=) runs this page over another ref's bundle. A file that ref
  // lacks stops the page's load chain, and with it every kit listed after it.
  const page = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');
  assert.deepEqual([...page.matchAll(/gh\.load\('(kits\/map-[\w-]+\.js)'\)/g)].map(m => m[1]), []);
  const boot = readFileSync(path.join(repoRoot, 'dist/app.js'), 'utf8');
  for (const k of ['map-ui', 'map-deck', 'map-patterns']) assert.ok(boot.includes(`await window.gh.load("kits/${k}.js");`), k);
});

test('an address that opens a tab already on the page moves it, and no other tab', async () => {
  const c = await mount("{ host: 'docs' }", { docsTab: 'comments', mapAsked: null });
  const ask = async (tab, ctx) => { Object.assign(c.app, { docsTab: tab, mapCtx: ctx, mapAsked: { ...ctx } }); await tick(4); };
  await ask('comments', { about: 'fab' });
  assert.equal(c.part('comments').cmtQ, 'fab');
  await ask('comments', { about: 'map' });
  assert.equal(c.part('comments').cmtQ, 'map', 'Back or a second link');
  await ask('growth', { growthrepo: 'mehrlander/home' });
  assert.equal(c.part('comments').cmtQ, 'map', 'an address for another tab leaves this one as it was');
  await ask('policy', { h: 'show' });
  assert.equal(c.part('policy').policySel, 'show');
  c.part('policy').policyQ = 'nothing holds this';
  await ask('policy', { h: 'merged' });
  assert.deepEqual([c.part('policy').policySel, c.part('policy').policyQ], ['merged', ''], 'the filter clears, so the list holds the entry');
  c.close();
});

test('a Map mounted again opens on the shell\'s tab, not on the one the page arrived with', async () => {
  const held = window.location.href;
  window.history.replaceState({}, '', '/app/?view=map&tab=tests');
  document.dispatchEvent(new window.Event('alpine:init'));
  const first = await mount('', { mapTab: 'aims' });
  assert.equal(first.data.mapTab, 'tests', 'a tab the shell does not know is taken from the address');
  first.app.mapTab = 'forms'; await tick(4);
  first.close();
  const again = await mount('', { mapTab: 'forms' });
  assert.equal(again.data.mapTab, 'forms');
  again.close();
  window.history.replaceState({}, '', held);
});

test('a tab read again is drawn again, and nothing of the page before it runs', async () => {
  const m = await mount('', { mapTab: 'overview' });
  await until(() => m.el.querySelector('[data-map-row]'), 'the tab');
  const was = console.warn, said = [];
  console.warn = (...a) => said.push(String(a[0]).split('\n')[0]);
  try {
    for (let n = 0; n < 2; n++) {
      const old = m.el.querySelector('[data-map-row]');
      m.data.reread();
      await until(() => { const now = m.el.querySelector('[data-map-row]'); return now && now !== old; }, 'the tab again');
      await readerSettles(m.el, { quiet: 60 });
    }
  } finally { console.warn = was; }
  assert.deepEqual([...new Set(said)], []);
  m.close();
});

test('Scheduled fills when a token lands after it opened', async () => {
  const held = [window.TOKEN, token]; window.TOKEN = ''; token = false;
  const m = await mount('', { mapTab: 'scheduled' });
  assert.match(m.part('harness').schedErr, /only a token reads/);
  asked.length = 0;
  token = true; window.TOKEN = 'ghp_test'; m.app._authState = 'auth';
  await until(() => asked.some(a => /scheduled/.test(a.path)), 'the registry to be asked for');
  await until(() => !m.part('harness').schedLoading, 'its answer');
  assert.doesNotMatch(m.part('harness').schedErr, /only a token reads/);
  m.close(); [window.TOKEN, token] = held;
});

test('Comments draws the rows a reader has reached, and its counts, keys, picks and lookup still work on every file', async () => {
  // The list's end, in view or out of it as the test says.
  let near = null, watching = 0;
  window.IntersectionObserver = class {
    constructor(tell, o) { this.tell = tell; this.o = o; }
    observe(end) { watching++; near = () => this.tell([{ isIntersecting: true, target: end }]); assert.equal(end.parentElement, this.o.root, 'the end sits in the list that scrolls'); }
    disconnect() {}
  };
  fakeLayout(window, { width: 800 });
  runLib(window, ...['swipe-deck', 'drag-splitter', 'linked-swiper', 'comment-view'].map(k => `lib/kits/${k}.js`));
  const c = await mount("{ host: 'docs' }", { docsTab: 'comments' }), p = c.part('comments');
  await until(() => p.cmtData, 'the payload');
  // 200 files, a.js first, since each holds a comment more than the next.
  const name = i => `lib/f${String(i).padStart(3, '0')}.js`;
  p.cmtData = Object.assign(p.cmtIndex({ files: Array.from({ length: 200 }, (_, i) => [name(i), Array.from({ length: 200 - i }, (_, k) => ['comment', i % 2 && !k ? 'an odd word' : 'words', [], []])]) }, 'o/r', 'main'), { _key: 'two hundred' });
  const list = c.el.querySelector('[data-comments-list]'), rows = () => [...list.querySelectorAll('[data-row]')];
  const chosen = () => rows().filter(r => r.getAttribute('aria-selected') === 'true').map(r => r.dataset.row);
  const drawn = n => until(() => rows().length === n, `${n} rows`);
  const key = k => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  await drawn(40);
  await until(() => c.data.stripAt(c.el.querySelector('[data-comments-root]')) && chosen().length, 'the strip');
  assert.deepEqual({ ...p.cmtTally }, { rows: 200, blocks: 20100 }, 'the counts are of every file');
  const head = () => c.el.querySelector('[data-comments-root] [data-ls="head"]').textContent;
  assert.match(head(), /1\/200/);

  const before = watching;
  near(); await drawn(80);
  await until(() => watching > before, 'the end to be watched again');

  rows()[78].click(); await tick(2);
  key('ArrowDown'); await drawn(119);
  key('ArrowDown'); await tick(2);
  assert.deepEqual(chosen(), ['file:' + name(80)]);
  assert.equal(document.activeElement.dataset.row, 'file:' + name(80), 'the keys go on past the rows first drawn');

  // The cards full screen reach any file, and the list follows.
  c.data.stripAt(c.el.querySelector('[data-comments-root]')).pick('file:' + name(170), 'deck');
  await until(() => chosen()[0] === 'file:' + name(170), 'the row the cards went to');
  assert.match(head(), /171\/200/);

  p.cmtQ = 'odd'; await until(() => p.cmtTally.rows === 100, 'the lookup');
  await until(() => rows().length === 40, 'a new list to start over');
  assert.deepEqual(chosen(), ['file:' + name(1)], 'on its first file, where the one picked is not in it');
  for (const n of [80, 120]) { near(); await drawn(Math.min(n, 100)); }
  near(); await tick(2);
  assert.equal(rows().length, 100, 'and end with the last');
  c.close();
  delete window.IntersectionObserver;

  // Without the browser's word on what is in view, every row is drawn.
  const all = await mount("{ host: 'docs' }", { docsTab: 'comments', mapCtx: { about: '' } });
  await until(() => all.part('comments').cmtDrawn === Infinity, 'the whole list');
  all.close();
});
