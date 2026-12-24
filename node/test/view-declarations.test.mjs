// The view declarations registry (lib/kits/view-declarations.js) and the app's
// table (lib/kits/app-views.js), which took over quick-find's VIEW_PREFIXES.
// Run in a bare vm with a stand-in window and document: no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { fabSource } from './fab-source.mjs';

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
  writes: ['write', 'writes', 'commit', 'commits'], props: ['prop', 'props'], chats: ['chat', 'chats'], local: ['local'],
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
  window.ViewDeclarations.declare('calls', { search: { kind: 'filter', prefix: ['Call'] } });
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

// The next slice (inquiry refresh-shortcut-k8qopw): the buttons the
// declarations cover are retired, and each view with a re-read declares it.
test('State marks its ages re-read as the default, after the shell has declared its cache re-read', () => {
  const { window } = boot('lib/kits/view-declarations.js');
  const D = window.ViewDeclarations;
  D.declare('state', { refresh: [{ label: 'Re-read the caches', kind: 're-read', run: () => {} }] });
  const sv = src('lib/alpineComponents/state-view.js');
  assert.match(sv, /label: 'Re-read the ages', kind: 're-read', default: true/);
  D.declare('state', { refresh: [{ label: 'Re-read the ages', kind: 're-read', default: true, run: () => {} }] });
  D.current = () => 'state';
  assert.equal(D.defaultRefresh().label, 'Re-read the ages');
  assert.ok(!/Re-read the ages \(does not run any crawl\)/.test(sv), 'the Derived heading\'s Ages button is retired');
});

test('the FAB header keeps no hard-refresh button; the Refresh section holds it', () => {
  const fab = fabSource();
  assert.ok(!fab.includes('data-title-tip="Hard refresh: reload bypassing the browser cache"'));
  assert.match(fab, /data-fab-refresh[\s\S]*?@click="hardRefresh\(\)" aria-label="Hard refresh"/);
});

test('each view with a re-read button declares it, and a view that unmounts forgets it', () => {
  const views = {
    'tending.js': 'tending', 'program.js': 'program', 'token-usage.js': 'token-usage',
    'powershell-outpost-view.js': 'project', 'chats-view.js': 'chats', 'stage.js': 'stage',
  };
  for (const [file, id] of Object.entries(views)) {
    const s = src('lib/alpineComponents/' + file);
    assert.match(s, new RegExp(`ViewDeclarations\\?\\.declare\\?\\.\\('${id}'`), file + ' declares on ' + id);
    if (file !== 'stage.js') assert.match(s, new RegExp(`ViewDeclarations\\?\\.forget\\('${id}'`), file + ' forgets on destroy');
  }
  const lw = src('lib/alpineComponents/local-work.js');
  assert.match(lw, /ViewDeclarations\?\.declare\?\.\(this\._declaredOn/);
  assert.match(lw, /forget\(this\._declaredOn/);
});

// The shortcut on pages outside the app (inquiry refresh-shortcut-k8qopw): the
// kit listens for the key itself on every window that loads it, so a page that
// declares a re-read takes Ctrl or Cmd+R with no wiring of its own, and the
// app no longer adds a second listener.
test('the kit takes Ctrl or Cmd+R on any page that declares a re-read, and leaves it under a deck', async () => {
  const keyListeners = [];
  const listeners = {};
  const document = {
    addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    dispatchEvent: (e) => { (listeners[e.type] || []).forEach(f => f(e)); return true; },
    querySelector: () => null,
  };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const window = { document, addEventListener: (t, f) => { if (t === 'keydown') keyListeners.push(f); } };
  const ctx = vm.createContext({ window, document, CustomEvent, Date, Promise, console });
  vm.runInContext(src('lib/kits/view-declarations.js'), ctx);
  vm.runInContext(src('lib/kits/view-declarations.js'), ctx);
  assert.equal(keyListeners.length, 1, 'one listener, however often the file loads');
  let runs = 0;
  document.dispatchEvent(new CustomEvent('web-tools:declare-view', { detail: { id: 'page', entry: { refresh: [{ label: 'Read again', kind: 're-read', run: () => { runs++; } }] } } }));
  const press = (o = {}) => { const e = { key: 'r', ctrlKey: true, defaultPrevented: false, prevented: false, preventDefault() { this.prevented = true; }, ...o }; keyListeners[0](e); return e; };
  assert.equal(press().prevented, true);
  await Promise.resolve();
  assert.equal(runs, 1);
  assert.equal(press().prevented, false, 'a second press within 1.5 s is the browser\'s reload');
  window.swipeDeck = { stack: [1] };
  assert.equal(press({}).prevented, false, 'a deck in front keeps the key');
  delete window.swipeDeck;
  assert.equal(press({ defaultPrevented: true }).prevented, false, 'a key another handler took is left alone');
  const app = src('app/index.html');
  assert.ok(!/wireViewRefresh\(\)\{[\s\S]*?addEventListener\('keydown'[\s\S]*?\n  \},/.test(app.slice(app.indexOf('wireViewRefresh(){'), app.indexOf('wireAppTypeahead(){'))), 'the app adds no listener of its own');
});

test('the Map declares a re-read that remounts it with fresh reads', () => {
  const map = src('lib/alpineComponents/map.js');
  assert.match(map, /ViewDeclarations\?\.declare\?\.\('map', \{ refresh: \[\{\s*label: 'Re-read this tab', kind: 're-read', default: true,\s*run: \(\) => window\.__app\?\.remountMap\?\.\(\)/);
  const app = src('app/index.html');
  assert.match(app, /async remountMap\(\)\{[\s\S]*?window\.GH\?\.freshFor\?\.\(8000\);[\s\S]*?this\.mapSeen = false;[\s\S]*?this\.mapSeen = true;/);
});

test('no code file calls the app a shell on window', () => {
  // `shell` named six things here; the app's own object is window.__app and a
  // view declares through window.ViewDeclarations. The name is split so this
  // file passes its own check.
  const name = '__' + 'shell';
  const files = execFileSync('git', ['ls-files', '*.js', '*.mjs', '*.html', '*.py', ':!dist'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  assert.ok(files.length > 100, 'the file list is empty or cut');
  assert.deepEqual(files.filter(f => src(f).includes(name)), []);
});
