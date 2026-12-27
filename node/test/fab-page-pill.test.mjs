// fab-page-pill.test.mjs — the floor panel's page pill (the owner,
// 2026-12-14, sketch A without its icon or count): the strip's first pill,
// whose face is the identifier of the page in view, so the one view about
// this page reads apart from the views about the estate. Its key stays
// `branches`, and since 2026-12-15 it is where the panel opens when nothing
// names a view, New second.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, makeWindow, startAlpine, tick, mount } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/traffic.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab(path = 'pages/branch.html') {
  const { el: host, data: d } = await mount(window, `<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="${path}"></div>`);
  for (const k of ['loadPages', 'loadStanding', 'loadRecent', 'loadFloorFinds', 'loadFloorBranches']) d[k] = async () => {};
  return { d, host };
}
const pill = (host) => host.querySelector('[data-fab-bottom-tabs] [role="tab"]');
const faces = (host) => [pill(host).querySelector('[data-fab-page-ident]').textContent, pill(host).querySelector('[data-fab-page-ident-short]').textContent];

test('the page pill leads the strip, keyed branches, its face the page\'s file name, with no icon and no count', async () => {
  const { d, host } = await mountFab();
  try {
    const p = pill(host);
    assert.equal(p.dataset.floorKey, 'branches', 'the first pill keeps the key ?floor=branches names');
    assert.deepEqual(faces(host), ['branch.html', 'branch.html'], 'a page under pages/ is named by its file name');
    assert.equal(p.querySelector('i'), null, 'no icon up front');
    assert.equal(p.querySelector('.tabular-nums'), null, 'no count badge');
    assert.equal(p.querySelectorAll('span').length, 2, 'only the two faces, wide and narrow');
    assert.match(p.querySelector('[data-fab-page-ident]').className, /\bmax-sm:hidden\b/);
    assert.match(p.querySelector('[data-fab-page-ident-short]').className, /\bsm:hidden\b/);
    for (const s of p.querySelectorAll('span')) assert.match(s.className, /\btruncate\b/, 'each face ends in an ellipsis when too long');
    assert.equal(window.FabParts.floorViews[0].label, 'Page', 'the Map\'s Structure chart names it generically');
    d.openFloor('branches'); await tick(3);
    assert.equal(d.bottom, 'branches', 'the key opens the page\'s page');
    assert.equal(p.getAttribute('aria-selected'), 'true');
    d.closeFloor(); await tick(2); d.bottomLast = '';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'branches', 'with nothing named, the panel opens on the page pill (the owner, 2026-12-15)');
    assert.equal(d.FLOOR_SUBJECTS[1], 'new', 'and New is the second pill');
    d.closeFloor(); await tick(2);
    d.floorAddress({ tab: 'new' }); await tick(3);
    assert.equal(d.bottom, 'new', '?floor=new still opens New');
    d.floorAddress({ tab: 'page' }); await tick(3);
    assert.equal(d.bottom, 'branches', '?floor=page names the page pill\'s view');
    d.closeFloor(); await tick(2); d.bottomLast = 'new';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'new', 'a remembered floor opens where it was left');
  } finally { host.remove(); }
});

test('a toss names repo and path, narrowed to the file name', async () => {
  const { d, host } = await mountFab();
  try {
    d.viaToss = true; d.repo = 'o/r'; d.path = 'docs/guide/plan.md';
    d._pageIdentRead(); await tick(2);
    assert.deepEqual(faces(host), ['o/r:docs/guide/plan.md', 'plan.md']);
  } finally { host.remove(); }
});

test('an app view names its route and the tab selected in its first strip', async () => {
  const strip = doc.createElement('main');
  strip.innerHTML = '<div data-slot="frame:tabs"><button role="tab" aria-selected="false">Structure</button><button role="tab" aria-selected="true">Overview <span class="badge">3</span></button></div>';
  doc.body.appendChild(strip);
  const tabs = () => [strip.firstElementChild];
  const tabLabel = (el) => el.firstChild.textContent.trim();
  window.__app = { view: 'map', routeLabel: (k) => (k === 'map' ? 'Map' : k), tabStrips: tabs, tabLabel };
  const { d, host } = await mountFab('app/index.html');
  try {
    d._pageIdentRead(); await tick(2);
    assert.deepEqual(faces(host), ['Map › Overview', 'Overview']);
    // Before the shell has joined docs/app-routes.csv, routeLabel answers
    // the key: the header's nav label stands in.
    window.__app = { view: 'docs', routeLabel: (k) => k, estateNav: [{ view: 'docs', label: 'Docs' }], tabStrips: () => [], tabLabel };
    d._pageIdentRead(); await tick(2);
    assert.deepEqual(faces(host), ['Docs', 'Docs'], 'a view without tabs is its route alone');
    window.__app = { view: 'lists', routeLabel: (k) => k, tabStrips: () => [], tabLabel };
    d._pageIdentRead(); await tick(2);
    assert.equal(faces(host)[0], 'Lists', 'and with neither, the key, capitalized');
  } finally { host.remove(); strip.remove(); delete window.__app; }
});

test('a view the app opens with no tap is named once it is there', async (t) => {
  const app = window.__app = window.Alpine.reactive({ view: 'landing', routeLabel: (k) => k, tabStrips: () => [], tabLabel: () => '' });
  const { host } = await mountFab('app/index.html');
  const time = fakeClock(t, window);   // the reading 1.5 s after the start is on the real one
  try {
    assert.equal(faces(host)[0], 'Landing');
    app.view = 'program';
    await time.advance(200);
    assert.equal(faces(host)[0], 'Program', 'however long the app took to open it');
  } finally { host.remove(); delete window.__app; }
});

test('a hosted app (?app=) is named by its own route after its mark, the file kept in the tip', async () => {
  const ident = window.FabParts.pageIdent;
  const hosted = { label: 'Budget lens', file: 'mehrlander/budget-drs:app/view/app.html', icon: 'ph-scales', img: '' };
  const r = ident({ hosted: { ...hosted, route: 'view=submittal&tab=overview' } });
  assert.equal(r.full, 'submittal › overview', 'the route\'s values in order, as Map › Overview reads');
  assert.equal(r.short, 'overview');
  assert.equal(r.icon, 'ph-scales', 'the manifest glyph when no mark has arrived');
  assert.match(r.tip, /mehrlander\/budget-drs:app\/view\/app\.html\?view=submittal&tab=overview/, 'the file and the route in the tip');
  const front = ident({ hosted: { ...hosted, route: '' } });
  assert.deepEqual([front.full, front.short], ['Budget lens', 'Budget lens'], 'at the front, the app\'s label');
  const marked = ident({ hosted: { ...hosted, route: '#view=bills', img: 'data:image/png;base64,AA' } });
  assert.deepEqual([marked.full, marked.img, marked.icon], ['bills', 'data:image/png;base64,AA', ''], 'the page\'s own mark wins over the glyph');
  assert.equal(ident({ hosted: { label: '', file: 'o/r:x/app.html', route: '' } }).icon, 'ph-app-window', 'a generic glyph when the manifest names none');

  window.__app = { view: 'app', SHELL_FRAGMENT_KEYS: ['stage', 'prompts', 'mode'], LOOK_FRAGMENT_KEYS: ['look', 'stop'],
    appView: { repo: 'mehrlander/budget-drs', path: 'app/view/app.html', label: 'Budget lens', icon: 'ph-scales', query: '' } };
  window.history.replaceState(null, '', '/web-tools/app/?app=budget-drs#view=submittal&tab=overview&look=abc');
  const { d, host } = await mountFab('app/index.html');
  try {
    d.viaToss = true; d.repo = 'mehrlander/budget-drs'; d.path = 'app/view/app.html';
    d._pageIdentRead(); await tick(2);
    assert.deepEqual(faces(host), ['submittal › overview', 'overview'], 'the fragment\'s route, less a walkthrough\'s keys, not the file');
    assert.ok(pill(host).querySelector('i.ph-scales[data-fab-page-ident-mark]'), 'the mark leads the pill');
    window.history.replaceState(null, '', '/web-tools/app/?app=budget-drs#view=bills');
    window.__tossSubjectMark = { icon: 'data:image/png;base64,AA', title: '' };
    window.dispatchEvent(new window.CustomEvent('toss-subject-route'));
    await new Promise(r => setTimeout(r, 200)); await tick(2);
    assert.equal(faces(host)[0], 'bills', 'a route write in the frame moves the pill');
    assert.equal(pill(host).querySelector('img[data-fab-page-ident-mark]')?.getAttribute('src'), 'data:image/png;base64,AA', 'and the announced mark replaces the glyph');
    window.history.replaceState(null, '', '/web-tools/app/?app=budget-drs');
    window.__app.appView.query = 'view=session';
    d._pageIdentRead(); await tick(2);
    assert.equal(faces(host)[0], 'session', 'before the first stamp, the view\'s query');
  } finally { host.remove(); delete window.__app; delete window.__tossSubjectMark; window.history.replaceState(null, '', '/'); }
});

test('the page\'s page carries no traffic line: the floor\'s own Traffic pill holds this load\'s calls', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('branches'); await tick(3);
    const page = host.querySelector('[data-fab-floor-page="branches"]');
    assert.ok(page);
    assert.doesNotMatch(page.textContent, /\b\d[\d.,]*\s*(calls?|requests?|[kM]?B)\b/i, 'no one-line readout on the page\'s page');
    assert.ok(host.querySelector('[data-fab-bottom-tabs] [data-fab-bottom-traffic]'), 'the Traffic pill is on the same strip');
    assert.equal(page.querySelector('[data-fab-bottom-traffic]'), null, 'and no second way to it on the page');
  } finally { host.remove(); }
});
