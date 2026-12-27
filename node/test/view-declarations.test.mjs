// The view declarations registry (lib/kits/view-declarations.js) and the app's
// table (lib/kits/app-views.js), which took over quick-find's VIEW_PREFIXES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { makeWindow, runLib } from './bootstrap.mjs';
import { fabSource } from './fab-source.mjs';
import { makeShell } from './shell.mjs';

const root = new URL('../../', import.meta.url);
const src = (p) => readFileSync(new URL(p, root), 'utf8');

// Files of lib/ in a window of their own.
const boot = (...files) => runLib(makeWindow().window, ...files);

// One component's data object, off the page: its element is never attached, so
// no template is drawn, and every method but init and destroy only records its
// name, unless `real` names it. What is left is what the component declares, and
// what it calls on a re-read.
function component(file, name, kits = [], { real = [], opts } = {}) {
  const { window } = makeWindow();
  const factories = {}, calls = [];
  window.Alpine = global.Alpine = { data: (n, f) => { factories[n] = f; }, $data: () => null, store: () => ({}) };
  window.gh = { load: async () => {} }; window.GH = {};
  for (const f of ['kits/view-declarations.js', ...kits.map(k => 'kits/' + k + '.js'), 'alpineComponents/' + file]) window.eval(src('lib/' + f));
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const c = factories[name](opts), own = Object.getOwnPropertyDescriptors(c);
  for (const [k, d] of Object.entries(own))
    if (typeof d.value === 'function' && !['init', 'destroy', ...real].includes(k)) c[k] = (...a) => { calls.push(k); return a[0]; };
  c.$el = c.$root = window.document.createElement('div');
  c.$nextTick = c.$watch = () => {};
  return { c, own, calls, window, D: window.ViewDeclarations };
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

test('every former view prefix still opens its view, in the same order, and no two views share one', () => {
  const window = boot('lib/kits/view-declarations.js', 'lib/kits/app-views.js');
  const got = window.ViewDeclarations.prefixed();
  assert.deepEqual([...got.map(v => v.id)].filter(id => BEFORE[id]), Object.keys(BEFORE));
  for (const [id, words] of Object.entries(BEFORE))
    for (const w of words) assert.equal(window.ViewDeclarations.byPrefix(w)?.id, id, w);
  const all = [...got.flatMap(v => [...v.search.prefix])];
  assert.deepEqual(all.filter((w, i) => all.indexOf(w) !== i), []);
  assert.equal(window.ViewDeclarations.byPrefix('commit').id, 'writes');
  assert.equal(window.ViewDeclarations.get('search'), null, 'Search is no view');
  assert.equal(window.ViewDeclarations.get('sessions').search.kind, 'filter');
  assert.equal(window.ViewDeclarations.get('sessions').search.inline, true);
  assert.equal(window.ViewDeclarations.get('icons').search.sub, 'Map');
});

test('quick-find opens exactly the views the registry declares, and holds no table of its own', () => {
  const { own, D } = component('quick-find.js', 'quickFind', ['doc-kinds']);
  const find = q => own.viewPrefix.value(q, {})?.v.id;
  assert.equal(find('pages:x'), undefined, 'nothing is declared yet');
  D.declare('new-view', { search: { kind: 'filter', prefix: ['zz'] } });
  assert.equal(find('zz:x'), 'new-view');
});

test('a view declared before the registry loads is queued, not lost, and the app\'s table joins it', () => {
  const { window } = makeWindow();
  window.__viewDeclarationQueue = [['early', { search: { kind: 'filter', prefix: ['early'] } }]];
  runLib(window, 'lib/kits/view-declarations.js', 'lib/kits/app-views.js');
  const ids = [...window.ViewDeclarations.prefixed().map(v => v.id)];
  assert.ok(ids.includes('early') && ids.includes('sessions'), ids.join());
});

test('a second declare merges search and refresh; a second load keeps both', () => {
  const window = boot('lib/kits/view-declarations.js');
  const D = window.ViewDeclarations;
  window.ViewDeclarations.declare('calls', { search: { kind: 'filter', prefix: ['Call'] } });
  D.declare('calls', { refresh: [{ label: 'Read again', kind: 're-read', run: () => 1 }] });
  D.declare('calls', { refresh: [{ label: 'Read again', kind: 're-read', run: () => 2 }] });
  D.declare('calls', { refresh: [{ label: 'Crawl', kind: 'crawl', run: () => 3 }] });
  runLib(window, 'lib/kits/view-declarations.js');
  const e = window.ViewDeclarations.get('calls');
  assert.deepEqual([...e.search.prefix], ['call']);
  assert.deepEqual([...e.refresh.map(r => r.label)], ['Read again', 'Crawl']);
  assert.equal(e.refresh[0].run(), 2);
});

test('Ctrl+R runs the default re-read once, then leaves the key to the browser', async () => {
  const window = boot('lib/kits/view-declarations.js');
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
  const { c, D } = component('state-view.js', 'stateView');
  D.declare('state', { refresh: [{ label: 'Re-read the caches', kind: 're-read', run: () => {} }] });
  c.init();
  D.current = () => 'state';
  assert.equal(D.defaultRefresh().label, 'Re-read the ages');
  assert.ok(!/Re-read the ages \(does not run any crawl\)/.test(src('lib/alpineComponents/state-view.js')), 'the Derived heading\'s Ages button is retired');
});

test('the FAB header keeps no hard-refresh button; the Refresh section holds it', () => {
  const fab = fabSource();
  assert.ok(!fab.includes('data-title-tip="Hard refresh: reload bypassing the browser cache"'));
  assert.match(fab, /data-fab-refresh[\s\S]*?@click="hardRefresh\(\)" aria-label="Hard refresh"/);
});

// [file, its Alpine.data name, the view it declares on, the method its re-read runs]
for (const [file, name, id, method] of [
  ['tending.js', 'tending', 'tending', 'load'],
  ['program.js', 'program', 'program', 'refresh'],
  ['token-usage.js', 'tokenUsage', 'token-usage', 'refresh'],
  ['powershell-outpost-view.js', 'powershellOutpostView', 'project', 'reload'],
  ['chats-view.js', 'chatsView', 'chats', 'retryChats'],
  ['stage.js', 'stager', 'stage', 'rebuild'],
  ['local-work.js', 'localWork', 'page', 'load'],
]) test(file + ' declares its re-read on mount' + (name === 'stager' ? '' : ' and forgets it on unmount'), async () => {
  const { c, calls, D } = component(file, name, ['sync-status', 'map-ui', 'programs', 'stage-link', 'stage-intake']);
  await c.init();
  const [r, ...more] = D.get(id).refresh;
  assert.deepEqual([r.kind, more.length], ['re-read', 0]);
  calls.length = 0;
  await r.run();
  assert.deepEqual(calls, [method]);
  if (name === 'stager') return;  // the bench stays mounted once opened
  c.destroy();
  assert.equal(D.get(id).refresh.length, 0);
});

// The shortcut on pages outside the app (inquiry refresh-shortcut-k8qopw): the
// kit listens for the key itself on every window that loads it, so a page that
// declares a re-read takes Ctrl or Cmd+R with no wiring of its own, and the
// app no longer adds a second listener.
test('the kit takes Ctrl or Cmd+R on any page that declares a re-read, and leaves it under a deck', async () => {
  const { window } = makeWindow(), keyListeners = [];
  window.addEventListener = (t, f) => { if (t === 'keydown') keyListeners.push(f); };
  runLib(window, 'lib/kits/view-declarations.js', 'lib/kits/view-declarations.js');
  assert.equal(keyListeners.length, 1, 'one listener, however often the file loads');
  let runs = 0;
  window.ViewDeclarations.declare('page', { refresh: [{ label: 'Read again', kind: 're-read', run: () => { runs++; } }] });
  const press = (o = {}) => { const e = { key: 'r', ctrlKey: true, defaultPrevented: false, prevented: false, preventDefault() { this.prevented = true; }, ...o }; keyListeners[0](e); return e; };
  assert.equal(press().prevented, true);
  await Promise.resolve();
  assert.equal(runs, 1);
  assert.equal(press().prevented, false, 'a second press within 1.5 s is the browser\'s reload');
  window.swipeDeck = { stack: [1] };
  assert.equal(press({}).prevented, false, 'a deck in front keeps the key');
  delete window.swipeDeck;
  assert.equal(press({ defaultPrevented: true }).prevented, false, 'a key another handler took is left alone');
});

test('the app\'s own key handling leaves Ctrl or Cmd+R to the kit', () => {
  const { shell, win, listeners, doc } = makeShell();
  win.ViewDeclarations = { declare: () => {} };
  shell.wireViewRefresh();
  assert.deepEqual([listeners.window.keydown, listeners.document.keydown], [undefined, undefined]);
  shell.wireAppTypeahead();
  assert.equal(listeners.window.keydown.length, 1);
  const target = { tagName: 'BODY', closest: () => null };
  Object.assign(doc, { body: target, activeElement: target, querySelector: () => null, querySelectorAll: () => [] });
  for (const mod of ['ctrlKey', 'metaKey']) {
    const e = { key: 'r', target, [mod]: true, preventDefault: () => assert.fail('the app took the key') };
    listeners.window.keydown[0](e);
  }
});

test('the Map declares a re-read that remounts it with fresh reads, and an open Context section one of its own', async () => {
  const map = opts => component('map.js', 'map', ['map-ui', 'map-deck', 'map-patterns'], { real: ['declareReread', 'reread'], opts });
  const { c, D, window } = map();
  const steps = [];
  window.GH = { freshFor: ms => steps.push(ms > 0 && 'fresh') };
  Object.assign(window.Alpine, { destroyTree: el => steps.push(el === c.$root && 'down'), initTree: el => steps.push(el === c.$root && 'up') });
  window.__app = {};
  c.init();
  D.current = () => 'map';
  assert.equal(D.defaultRefresh().label, 'Re-read this tab');
  await D.defaultRefresh().run();
  assert.deepEqual(steps, ['fresh', 'down', 'up']);

  const { c: section, D: views, window: page } = map({ host: 'docs' });
  page.__app = { docsTab: 'growth' };
  section.init();
  assert.deepEqual([...views.get('docs').refresh.map(r => r.label)], ['Re-read this section']);
  page.__app.docsTab = '';
  section.declareReread();
  assert.equal(views.get('docs').refresh.length, 0, 'the document list declares its own');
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

test('no document calls the app or a framing page the shell', () => {
  // The phrases the retired senses were written in. A shell that runs commands
  // is the ordinary word, so a document that means one is named here. Files
  // .gitattributes marks write-once keep the words they were written with, and
  // docs.csv is read in place of docs/README.md, which is generated from it.
  const old = /\b(?:app|toss|hosted|nested|framing|viewer)[ -]shell\b|\bthe[ \n]shell\b/i;
  const ordinary = {
    'docs/headless-vendoring.md': 'the command shell reaching a CDN',
    'data/ui-units/README.md': 'defines `shell`, a value of the attribution column',
    'data/ui-units/codebook.md': 'the UI unit whose key is `shell`',
  };
  const files = execFileSync('git', ['ls-files', '--', '*.md', 'docs/docs.csv', ':(exclude,attr:edit=write-once)*', ':(exclude,attr:edit=regenerated)*', ':!archive', ':!outside', ':!pages/drop', ':!docs/prototypes'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  assert.ok(files.length > 100, 'the file list is empty or cut');
  assert.ok(old.test('under the toss shell') && !old.test('a shell script'), 'the pattern reads the phrases');
  assert.deepEqual(files.filter(f => old.test(src(f)) !== (f in ordinary)), [], 'say Web Tools, Toss Render or the framing page; a listed document with no use left comes off the list');
});

test('a refresh that fails is said, and the control is free again', async () => {
  const window = boot('lib/kits/view-declarations.js'), notes = [];
  window.__note = (e, o) => notes.push([e.message, o.why]);
  const r = { label: 'Read again', kind: 're-read', run: async () => { throw new Error('HTTP 500'); } };
  await window.ViewDeclarations.run(r);
  assert.deepEqual(notes, [['HTTP 500', 'the refresh "Read again" failed']]);
  assert.equal(r.busy, false);
});
