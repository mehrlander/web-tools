// The view declarations registry (lib/kits/view-declarations.js) and the app's
// table (lib/kits/app-views.js), which took over quick-find's VIEW_PREFIXES.
// Run in a bare vm with a stand-in window and document: no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const src = (p) => readFileSync(new URL(p, root), 'utf8');

function boot(...files) {
  const listeners = {};
  const document = {
    addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    dispatchEvent: (e) => { (listeners[e.type] || []).forEach(f => f(e)); return true; },
  };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const window = { document };
  const ctx = vm.createContext({ window, document, CustomEvent, Date, Promise, console });
  for (const f of files) vm.runInContext(src(f), ctx, { filename: f });
  return { window, document, CustomEvent };
}

// The prefixes quick-find's VIEW_PREFIXES held on main before the move, less
// search:, which left with the Search view (2026-12-15): Search is the floor
// panel's, reached by Enter on any plain query.
const BEFORE = {
  sessions: ['session', 'sessions'], branches: ['branch', 'branches'],
  writes: ['write', 'writes', 'commit', 'commits'], chats: ['chat', 'chats'], local: ['local'],
  pages: ['page', 'pages'], contents: ['contents', 'map'], icons: ['icon', 'icons'],
  projects: ['project', 'projects'], distribution: ['distribution'], checkouts: ['checkout', 'checkouts'],
  research: ['research'], exploration: ['exploration'], 'map-tools': ['tool', 'tools'],
  peeves: ['peeve', 'peeves'], docs: ['doc', 'docs'], glossary: ['glossary', 'term', 'terms'],
  comments: ['comment', 'comments'], tables: ['table', 'tables'], registries: ['registry', 'registries'],
  attributes: ['attribute', 'attributes'], public: ['public'], names: ['name', 'names'],
};

test('the app table declares every former view prefix, unchanged and in order', () => {
  const { window } = boot('lib/kits/view-declarations.js', 'lib/kits/app-views.js');
  const got = window.ViewDeclarations.prefixed();
  assert.deepEqual([...got.map(v => v.id)], Object.keys(BEFORE));
  for (const v of got) assert.deepEqual([...v.search.prefix], BEFORE[v.id], v.id);
  assert.equal(window.ViewDeclarations.byPrefix('commit').id, 'writes');
  assert.equal(window.ViewDeclarations.get('search'), null, 'Search is no view');
  assert.equal(window.ViewDeclarations.get('sessions').search.kind, 'filter');
  assert.equal(window.ViewDeclarations.get('sessions').search.inline, true);
  assert.equal(window.ViewDeclarations.get('icons').search.sub, 'Map');
});

test('quick-find keeps no table of its own', () => {
  const qf = src('lib/alpineComponents/quick-find.js');
  assert.ok(!/VIEW_PREFIXES\s*=/.test(qf));
  assert.match(qf, /ViewDeclarations\?\.prefixed\(\)/);
});

test('the app table declared before the registry loads is queued, not lost', () => {
  const { window } = boot('lib/kits/app-views.js', 'lib/kits/view-declarations.js');
  assert.equal(window.ViewDeclarations.prefixed().length, Object.keys(BEFORE).length);
});

test('a second declare merges search and refresh; a second load keeps both', () => {
  const { window, document, CustomEvent } = boot('lib/kits/view-declarations.js');
  const D = window.ViewDeclarations;
  window.__shell.declareView('calls', { search: { kind: 'filter', prefix: ['Call'] } });
  D.declare('calls', { refresh: [{ label: 'Read again', kind: 're-read', run: () => 1 }] });
  D.declare('calls', { refresh: [{ label: 'Read again', kind: 're-read', run: () => 2 }] });
  document.dispatchEvent(new CustomEvent('web-tools:declare-view',
    { detail: { id: 'calls', entry: { refresh: [{ label: 'Crawl', kind: 'crawl', run: () => 3 }] } } }));
  vm.runInContext(src('lib/kits/view-declarations.js'), vm.createContext({ window, document, CustomEvent }));
  const e = window.ViewDeclarations.get('calls');
  assert.deepEqual([...e.search.prefix], ['call']);
  assert.deepEqual([...e.refresh.map(r => r.label)], ['Read again', 'Crawl']);
  assert.equal(e.refresh[0].run(), 2);
});

test('Ctrl+R runs the default re-read once, then leaves the key to the browser', async () => {
  const { window } = boot('lib/kits/view-declarations.js');
  const D = window.ViewDeclarations;
  let runs = 0;
  D.declare('state', { refresh: [
    { label: 'Run the crawl', kind: 'crawl', run: () => { throw new Error('never the shortcut'); } },
    { label: 'Re-read', kind: 're-read', run: () => { runs++; } },
  ] });
  D.declare('pages', { search: { prefix: ['page'] } });
  let view = 'state';
  D.current = () => view;
  const key = (o = {}) => ({ key: 'r', ctrlKey: true, prevented: false, preventDefault() { this.prevented = true; }, ...o });

  const a = key(); assert.equal(D.onKey(a, 10_000), true); assert.equal(a.prevented, true);
  await Promise.resolve();
  assert.equal(runs, 1);
  const b = key(); assert.equal(D.onKey(b, 10_500), false); assert.equal(b.prevented, false);
  assert.equal(D.onKey(key({ shiftKey: true }), 20_000), false);
  assert.equal(D.onKey(key({ ctrlKey: false, metaKey: true }), 30_000), true);
  assert.equal(D.onKey(key({ key: 'f' }), 40_000), false);
  view = 'pages';
  assert.equal(D.onKey(key(), 50_000), false, 'no refresh declared: the browser reloads');
});
