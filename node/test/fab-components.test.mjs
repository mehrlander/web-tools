// fab-components.test.mjs — verifies FAB sidebar component metadata join:
// synchronous pre-load fallback, post-load registry join across library aliases,
// inline shell components, path-disambiguated page components, kind icons,
// Map deep-link hrefs, and About fallback list header + visible-first sorting.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

// docs/components.csv in small: a library file whose component has another
// name, one that leads a view, and `app` in both the shell and a page.
const csvText = `path,names,source,leads,mounted_by,pages
app/index.html#app,app,shell,,app/index.html,web-tools:view/shell
lib/alpineComponents/map.js,map,library,map,app/index.html,web-tools:map/agents;web-tools:map/aims
lib/alpineComponents/quick-find.js,quickFind,library,,app/index.html,web-tools:view/landing
pages/chat-results.html,app,page,,pages/chat-results.html,web-tools:pages/chat-results.html
pages/dictate.html,dictate,page,,pages/dictate.html,web-tools:pages/dictate.html
`;

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="visibleBox" style="width:10px;height:10px;"></div>
    <div id="hiddenBox"></div>
    <div id="f" x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>
  </body></html>`,
});

const Alpine = await startAlpine(window, [
  'lib/kits/csv.js',
  'lib/kits/guide-render.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/fab.js',
]);
const doc = window.document;
const el = doc.getElementById('f');
const d = Alpine.$data(el);

// Mock visible vs hidden layout geometry for aboutComponentGroups sorting.
const visEl = doc.getElementById('visibleBox');
visEl.getClientRects = () => [{ width: 10, height: 10 }];
visEl.getBoundingClientRect = () => ({ left: 0, right: 10, top: 0, bottom: 10 });

// Stub GH for lazy loadCompIndex() without hitting the network.
window.GH = class {
  async get(p) {
    if (p === 'docs/components.csv') return { text: csvText };
    throw new Error('Unexpected read: ' + p);
  }
};

test('pre-load componentLinks preserves synchronous alpineComponents/<name>.js fallback', () => {
  assert.equal(d.compIndex, null);
  const links = d.componentLinks({ name: 'fab', shell: false });
  assert.match(links[0].u, /github\.com\/mehrlander\/web-tools\/blob\/main\/alpineComponents\/fab\.js$/);
  assert.equal(d.compKind({ name: 'fab' }).kind, 'unknown');
});

test('loadCompIndex joins library aliases, shell components, and disambiguates page components by path', async () => {
  await d.loadCompIndex();
  assert.ok(d.compIndex, 'compIndex loaded');

  // Aliased library file (quickFind -> lib/alpineComponents/quick-find.js)
  const qfMeta = d.compMeta({ name: 'quickFind', shell: false });
  assert.equal(qfMeta?.file, 'lib/alpineComponents/quick-find.js');
  const qfLinks = d.componentLinks({ name: 'quickFind', shell: false });
  assert.match(qfLinks[0].u, /\/blob\/main\/lib\/alpineComponents\/quick-find\.js$/);
  assert.equal(d.compKind({ name: 'quickFind', shell: false }).kind, 'piece');

  // View-leading library file
  const mapKind = d.compKind({ name: 'map', shell: false });
  assert.equal(mapKind.kind, 'view');
  assert.match(mapKind.icon, /ph-app-window/);
  assert.ok(d.compPagesInfo({ name: 'map', shell: false })?.total >= 1);
  assert.match(d.compMapHref({ name: 'map', shell: false }), /\?view=map&tab=components&component=lib%2FalpineComponents%2Fmap\.js$/);

  // Shell inline component on app/index.html
  const appMeta = d.compMeta({ name: 'app', shell: true });
  assert.equal(appMeta?.file, 'app/index.html#app');
  assert.equal(d.compKind({ name: 'app', shell: true }).kind, 'shell');
  assert.match(d.componentLinks({ name: 'app', shell: true })[0].u, /\/blob\/main\/app\/index\.html$/);
  assert.match(d.compMapHref({ name: 'app', shell: true }), /component=app%2Findex\.html%23app$/);

  // Colliding page-inline component (`app` also lives in pages/chat-results.html)
  const savedPath = d.path;
  try {
    d.path = 'pages/chat-results.html';
    const pageApp = d.compMeta({ name: 'app', shell: false });
    assert.equal(pageApp?.file, 'pages/chat-results.html');
    assert.equal(d.compKind({ name: 'app', shell: false }).kind, 'page');
    assert.match(d.componentLinks({ name: 'app', shell: false })[0].u, /\/blob\/main\/pages\/chat-results\.html$/);

    // Unrelated page must not misattribute another page's inline component
    d.path = 'pages/unrelated.html';
    assert.equal(d.compMeta({ name: 'dictate', shell: false }), null);
    assert.equal(d.compKind({ name: 'dictate', shell: false }).kind, 'inline');
    assert.match(d.componentLinks({ name: 'dictate', shell: false })[0].u, /\/blob\/main\/pages\/unrelated\.html$/);
  } finally {
    d.path = savedPath;
  }
});

test('About fallback list renders descriptive header and sorts visible groups first', async () => {
  d.open = true;
  d.activeTab = 'render';
  await tick(4);
  d.groups = [
    { key: 'shell:alpha', name: 'alpha', shell: true, description: 'Hidden shell piece', aboutSrcs: [], instances: [] },
    { key: 'page:quickFind', name: 'quickFind', shell: false, description: 'Visible finder', aboutSrcs: [], instances: [{ id: 'v1', name: 'quickFind', label: '#visibleBox' }] },
    { key: 'page:beta', name: 'beta', shell: false, description: 'Hidden page piece', aboutSrcs: [], instances: [] },
  ];
  d._elById = new Map([['v1', visEl]]);
  await tick(4);

  assert.deepEqual(
    d.aboutComponentGroups.map(g => g.name),
    ['quickFind', 'beta', 'alpha'],
    'visible components come first, then page components before shell components',
  );
  const head = el.querySelector('[data-fab-about-components-head]');
  assert.ok(head && /Components loaded on this page/.test(head.textContent));
  await until(() => head.style.display !== 'none', 'the header to show');
});
