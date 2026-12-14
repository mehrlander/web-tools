// fab-page-pill.test.mjs — the floor panel's page pill (the owner,
// 2026-12-14, sketch A without its icon or count): the strip's first pill,
// whose face is the identifier of the page in view, so the one view about
// this page reads apart from the views about the estate. Its key stays
// `branches`, and its page ends on one line of this load's traffic.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/traffic.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab(path = 'pages/branch.html') {
  const host = doc.createElement('div');
  host.innerHTML = `<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="${path}"></div>`;
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  for (const k of ['loadPages', 'loadTopics', 'loadStanding', 'loadRecent', 'loadFloorFinds', 'loadFloorBranches', 'loadFront']) d[k] = async () => {};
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
    assert.equal(window.FabParts.floorViews[0].label, 'This page', 'the Map\'s Structure chart names it generically');
    d.openFloor('branches'); await tick(3);
    assert.equal(d.bottom, 'branches', 'the key opens the page\'s page');
    assert.equal(p.getAttribute('aria-selected'), 'true');
    d.closeFloor(); await tick(2); d.bottomLast = '';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'new', 'with nothing named, the panel still opens on New');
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

test('the page\'s page ends on this load\'s traffic, honest about undisclosed sizes, with the way to the Traffic tab', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('branches'); await tick(3);
    const line = host.querySelector('[data-fab-floor-page="branches"] [data-fab-floor-traffic]');
    assert.ok(line, 'the line sits on the page\'s page');
    assert.equal(line.parentElement.lastElementChild, line, 'at its foot');
    d.trafBoot = { count: 0, wire: 0, undisclosed: 0, rows: [] }; await tick(2);
    assert.equal(line.style.display, 'none', 'no line before the boot read lands, rather than a zero');
    d.trafBoot = { count: 4, wire: 0, undisclosed: 4, rows: [] }; d.trafLive = { calls: 2, wire: 0, errors: 0 }; d.trafRate = 4321; await tick(2);
    // Alpine shows an x-show element on the next frame, not in a microtask.
    await new Promise(r => window.setTimeout(r, 60)); await tick(2);
    assert.notEqual(line.style.display, 'none');
    assert.match(line.textContent, /size undisclosed · 2 calls · 4\.3k left/, 'a load that disclosed no size is not 0 B');
    let opened = 0; d.openDrawer = () => { opened++; d.open = true; };
    line.querySelector('[data-fab-floor-traffic-open]').click(); await tick(2);
    assert.equal(opened, 1, 'the control opens the sidebar');
    assert.equal(d.activeTab, 'traffic', 'on its Traffic tab');
  } finally { host.remove(); }
});
