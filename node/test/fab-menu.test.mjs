// fab-menu.test.mjs — what the launcher does besides open the ring: the long
// press (and right-click) that shows or hides the page's header, the paths
// that replaced the long-press menu's rows (the no-token badge's paste card,
// the Probe view's bridge test, the ring's walkthrough circle), and the
// `menu` contract's read, which still feeds the ring.
//
//   THE LONG PRESS FLIPS THE PAGE'S HEADER TOGGLE. It reads the page's
//   `toggles` contract for the entry keyed 'header' and calls its set(!on);
//   a page that declares none gets nothing.
//
//   THE PAGE IS READ AT GESTURE TIME, NOT AT SCAN TIME. The drawer's component
//   scan is detect(), and detect() runs when the DRAWER opens, so the long
//   press and the ring do their own narrow read (_scanPage).
//
//   IT READS EACH ELEMENT'S OWN SCOPE. Alpine's $data returns the merged data
//   STACK, so every component nested inside a contributor answers for the
//   contributor's properties too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, until, mount, runLib } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';
import { fabSource } from './fab-source.mjs';
import { fakeGH } from './fake-gh.mjs';


const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
// gh-auth rides along for the same reason: the credential card asks it whether
// a string is shaped like a token, and every page carrying the fab boots it
// first (gh-boot.js). It patches GH.prototype, so a minimal GH stands in.
window.GH = class { get headers() { return {}; } async req() { return {}; } };
const Alpine = await startAlpine(window, [
  'lib/gh-auth.js',
  // The declaration pair rides along because the launcher menu asks what the
  // page declared, and a stub would let the fab agree with a shape the kits do
  // not actually write. src-doc first: md-doc declares through it. Loading them
  // costs nothing, since declare and declaredIn touch no marked, which md-doc
  // only reads inside the parsing paths.
  'lib/kits/claude-mark.js', 'lib/kits/assistant-mark.js',
  'lib/kits/src-doc.js', 'lib/kits/md-doc.js',
  'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountRoot(path = 'app/index.html') {
  const { el: root, data: d, done } = await mount(window, `<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="${path}"></div>`);
  const surface = root.querySelector('[data-dom-shot-ignore]');
  // jsdom implements no pointer capture, and onDown calls for it unguarded.
  surface.setPointerCapture = () => {};
  return { root, d, done, surface };
}
const mountFab = async () => (await mountRoot()).d;

// The loader a page has, holding the probe's kit alone, and frames that run at
// once, until the case ends. Returns the files asked for.
function probeLoader(t, d) {
  const was = { gh: window.gh, frame: window.requestAnimationFrame }, asked = [];
  t.after(async () => {
    try { if (window.Probe?.on) d.probeOff(); d.closeRadial(); await tick(2); }
    finally { window.gh = was.gh; window.requestAnimationFrame = was.frame; }
  });
  window.gh = { load: async (p) => { asked.push(p); if (p === 'kits/probe.js') runLib(window, 'lib/kits/probe.js'); } };
  window.requestAnimationFrame = (fn) => { fn(); return 0; };
  return asked;
}

// A contributor mounted into the page the fab is floating over, exactly as
// the app is: a plain x-data whose scope carries `menu`.
async function mountPage(html) {
  const host = doc.createElement('div');
  host.innerHTML = html;
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(2);
  return host;
}

// Wait for an x-show binding to settle, bounded. Alpine applies effects on its
// own schedule and a test that counts flushes is measuring the scheduler.
const shown = async (get) => {
  await until(() => get() && get().style.display !== 'none', 'it to show');
  return get();
};

// Alpine applies an x-show hide on a later task.
const hidden = (el, what) => until(() => el.style.display === 'none', what + ' to hide');

// An empty page. A launcher left mounted hears every event a later case sends,
// and is slow to draw.
const clearPages = () => {
  for (const el of [...doc.body.children]) { Alpine.destroyTree(el); el.remove(); }
};

test('with nothing declaring one, the page contributes no rows', async () => {
  clearPages();
  const d = await mountFab();
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 0, 'a page that contributes nothing adds no circle');
});

test('a page contributes its rows, and they carry the side they came from', async () => {
  clearPages();
  const d = await mountFab();
  // A fixture, not the app's actual row: what this file guards is the fab's
  // READ of the contract, and the shell owns its own wording (shell-intake).
  await mountPage(`<div x-data="{ menu: [{ label: 'Do the thing', icon: 'ph-clipboard-text', run(){} }] }"></div>`);
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 1);
  assert.equal(d.pageMenu[0].label, 'Do the thing');
  assert.equal(d.pageMenu[0].icon, 'ph-clipboard-text');
  assert.equal(d.pageMenu[0].side, 'shell');
});

test('the read happens on every open, so a component that mounts late still lands', async () => {
  clearPages();
  const d = await mountFab();
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 0, 'nothing to contribute yet');
  await mountPage(`<div x-data="{ menu: [{ label: 'Late', run(){} }] }"></div>`);
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 1,
    'a menu cached at boot would be permanently wrong on a lazily mounted view');
});

test('a component nested inside a contributor does not contribute it a second time', async () => {
  clearPages();
  const d = await mountFab();
  await mountPage(`<div x-data="{ menu: [{ label: 'Once', run(){} }] }">
      <div x-data="{ other: 1 }"><div x-data="{ third: 2 }"></div></div>
    </div>`);
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 1,
    'reading $data instead of the element’s own scope is how one row became fourteen');
});

test('the fab does not read its own subtree', async () => {
  clearPages();
  const d = await mountFab();
  d.$root.insertAdjacentHTML('beforeend', `<div x-data="{ menu: [{ label: 'Its own', run(){} }] }"></div>`);
  await tick(2);
  d.readPageMenu();
  assert.equal(d.pageMenu.length, 0,
    'the drawer is full of x-data; none of it is the page');
});

test('a row with no label is dropped rather than painted blank', async () => {
  clearPages();
  const d = await mountFab();
  await mountPage(`<div x-data="{ menu: [{ icon: 'ph-dot', run(){} }, { label: 'Real', run(){} }] }"></div>`);
  d.readPageMenu();
  // Joined rather than deep-equalled: pageMenu is built inside the jsdom realm,
  // so its Array is not this realm's and deepStrictEqual fails on the prototype
  // while reporting "same structure but not reference-equal".
  assert.equal([...d.pageMenu].map(m => m.label).join(','), 'Real');
});

test('a contributor whose menu getter throws is skipped, not fatal', async () => {
  clearPages();
  const d = await mountFab();
  await mountPage(`<div x-data="{ get menu(){ throw new Error('nope') } }"></div>`);
  await mountPage(`<div x-data="{ menu: [{ label: 'Survivor', run(){} }] }"></div>`);
  d.readPageMenu();
  assert.equal([...d.pageMenu].map(m => m.label).join(','), 'Survivor',
    'one bad contributor must not take the whole read down with it');
});

// ── The long press shows or hides the header ─────────────────────────────
//
// The owner, 2026-12-10: "What if long press just brought the header chrome
// in and out simple as that. Like full screen mode." The header is the page's,
// declared through its toggles contract as the entry keyed 'header'.

const headerPage = () => mountPage(`<div x-data="{ hdr: true, get toggles() { return [
    { key: 'width', label: 'Width', on: false, set() { window.__widthSet = true; } },
    { key: 'header', label: 'Header', on: this.hdr, set: v => { this.hdr = v; } }] } }"></div>`);

// Since 2026-12-18 the long press opens the ring (the owner: "a long tap would
// bring up the array of buttons, the button ring"), and the header switch is
// a circle on that ring, shown only where the page declares the toggle.

test('the ring\'s header circle flips the page\'s header toggle, and only that', async () => {
  clearPages();
  window.__widthSet = false;
  const d = await mountFab();
  const host = await headerPage();
  const page = window.Alpine.$data(host.firstElementChild);
  d.open = false;
  d.openRadial();
  const hdr = d.radialItems.find(r => r.key === 'header');
  assert.ok(hdr, 'the ring carries a header circle');
  assert.equal(hdr.label, 'Hide the header');
  d.runRadial(hdr);
  assert.equal(page.hdr, false, 'the header goes');
  assert.equal(d.radial, false, 'and the ring is put away');
  d.openRadial();
  assert.equal(d.radialItems.find(r => r.key === 'header').label, 'Show the header', 'the circle reads the state as the ring opens');
  d.runRadial(d.radialItems.find(r => r.key === 'header'));
  assert.equal(page.hdr, true, 'and comes back');
  assert.equal(window.__widthSet, false, 'the other toggles are left alone');
  assert.equal(d.open, false, 'no drawer');
  assert.equal(d.bottom, '', 'no floor panel');
});

test('on a page that declares no header toggle, the ring has no header circle', async () => {
  clearPages();
  const d = await mountFab();
  await mountPage(`<div x-data="{ toggles: [{ key: 'width', label: 'Width', on: false, set() {} }] }"></div>`);
  d.openRadial();
  assert.equal(d.radialItems.some(r => r.key === 'header'), false);
  assert.equal(d.toggleHeader(), false);
  d.closeRadial();
});

test('a long press opens the ring, and a second one leaves it up', async () => {
  clearPages();
  const d = await mountFab();
  await headerPage();
  d.open = false;
  assert.equal(d.longPress(), true);
  assert.equal(d.radial, true);
  d.longPress();
  assert.equal(d.radial, true);
  assert.equal(d.open, false, 'no drawer');
  d.closeRadial();
});

test('the long-press timer opens the ring and spends the release', async () => {
  clearPages();
  const d = await mountFab();
  const host = await headerPage();
  const page = window.Alpine.$data(host.firstElementChild);
  d.open = false;
  d.onDown({ clientX: 0, clientY: 0, pointerId: 1, button: 0, currentTarget: { setPointerCapture(){} } });
  assert.equal(d.lpCue, true, 'the press cue runs while the press is held');
  assert.equal(d.radial, false);
  await until(() => d.radial, 'the ring to open');
  assert.equal(d.radial, true, 'the hold opened the ring');
  assert.equal(d.lpCue, false, 'and the cue is spent');
  assert.equal(page.hdr, true, 'the header is left alone');
  d.onMove({ clientX: 60, clientY: 60 });
  assert.equal(d.dragged, false, 'a move after the long press fired is not a drag');
  d.onUp({});
  assert.equal(d.radial, true, 'the release behind it is not a tap');
  assert.equal(d.open, false);
  d.closeRadial();
});

// ── The paste row ─────────────────────────────────────────────────────────
//
// Built in rather than contributed since 2026-08-22, which is what makes its
// two endings the subject. A document that can SHOW the stage takes its own
// paste and stays put; every other one parks the paste and leaves for the app,
// because the stage is a store array held for one page load and the navigation
// that reaches a Stage is what would otherwise discard it.
//
// The test for the first ending is a mounted component exposing pasteAnywhere,
// read off each element's OWN scope for the same reason readPageMenu is: a
// component nested inside the app answers for the app's methods through the
// merged data stack, so a nested-scope read would find a host on every page
// that has one anywhere above it.

// A clipboard kit and a handoff kit, stubbed at the shape the row uses. The
// real ones are exercised by their own files; what this one watches is the
// ORDER, since the whole design turns on nothing being awaited before the read.
function stubPasteKits(win, { flavors = [{ kind: 'text', type: 'text/plain', text: 'x' }] } = {}) {
  const log = [];
  win.io = { pasteItems: async () => { log.push('read'); return flavors; } };
  win.StageHandoff = { put: async (fl) => { log.push('park:' + fl.length); return fl.length; } };
  return log;
}

test('off the app, the paste is parked and the app is opened on the Stage', async () => {
  clearPages();
  const d = await mountFab();
  const log = stubPasteKits(window);
  const went = [];
  d._go = (u) => went.push(u);
  await d.pasteToStage();
  assert.deepEqual(log, ['read', 'park:1'], 'the clipboard is read first and parked after');
  assert.deepEqual(went, ['https://mehrlander.github.io/web-tools/app/?view=stage']);
  assert.equal(d.outError, '', 'a paste that worked has nothing to report');
});

test('on a document that can show the stage, the paste stays put', async () => {
  clearPages();
  const d = await mountFab();
  const log = stubPasteKits(window);
  const went = [];
  d._go = (u) => went.push(u);
  let staged = 0;
  await mountPage(`<div x-data="{ pasteAnywhere(){ window.__stagedHere = (window.__stagedHere || 0) + 1 } }"></div>`);
  await d.pasteToStage();
  staged = window.__stagedHere || 0;
  assert.equal(staged, 1, 'the app owns its own paste; the fab must not take it away');
  assert.deepEqual(log, [], 'nothing is read or parked when the page will do it');
  assert.deepEqual(went, [], 'a document already showing the Stage has nowhere to go');
  delete window.__stagedHere;
});

test('a component nested inside the host does not make every page a host', async () => {
  clearPages();
  const d = await mountFab();
  stubPasteKits(window);
  d._go = () => {};
  const page = await mountPage(`<div x-data="{ outer: 1 }"><div x-data="{ pasteAnywhere(){} }"><div x-data="{ other: 1 }"></div></div></div>`);
  // The nested child answers for pasteAnywhere through the merged stack; the
  // scan must find the component that has it, by its own scope.
  const own = page.querySelector('[x-data*="pasteAnywhere"]')._x_dataStack[0];
  assert.ok(d._stageHost() === own, 'the host itself is found');
});

test('an empty clipboard reports rather than navigating to an empty Stage', async () => {
  clearPages();
  const d = await mountFab();
  stubPasteKits(window, { flavors: [] });
  const went = [];
  d._go = (u) => went.push(u);
  await d.pasteToStage();
  assert.match(d.outError, /Nothing came off the clipboard/);
  assert.deepEqual(went, []);
  assert.equal(d.open, true, 'the menu has closed, so the drawer is where a failure can be read');
  assert.equal(d.activeTab, 'render');
});

test('a refused park reports and stays, rather than leaving for a Stage with nothing on it', async () => {
  clearPages();
  const d = await mountFab();
  stubPasteKits(window);
  window.StageHandoff = { put: async () => { throw new Error('That paste is 4096K, too large to carry across'); } };
  const went = [];
  d._go = (u) => went.push(u);
  await d.pasteToStage();
  assert.match(d.outError, /too large to carry across/);
  assert.deepEqual(went, []);
});

test('a tap that beats the warm-up is told so, in the clipboard\'s own terms', async () => {
  clearPages();
  const d = await mountFab();
  delete window.io;
  const went = [];
  d._go = (u) => went.push(u);
  // Reported, never rejected: the row is wired straight to the markup, so a
  // rejection here would reach nobody at all.
  await d.pasteToStage();
  assert.match(d.outError, /still loading/);
  assert.equal(d.open, true);
  assert.deepEqual(went, []);
});

// The third built-in row. It is not part of the `menu` contract (nothing on
// the page can move it or take it away), so what is worth holding is that it
// stays a FIXED address: the deployed app at the default branch, carrying no
// ref, no ?use= pin, and nothing off the view it is leaving.
test('the home row aims at the deployed app, not at this view', async () => {
  clearPages();
  const d = await mountFab();
  d.repo = 'mehrlander/home';
  d.path = 'projects/budget-drs/app/view/app.html';
  d.ref = 'claude/some-branch';
  assert.equal(d.homeUrl, 'https://mehrlander.github.io/web-tools/app/');
});

test('a re-pointed shell goes home to its own base', async () => {
  clearPages();
  const d = await mountFab();
  d.appBase = 'https://example.test/app/';
  assert.equal(d.homeUrl, 'https://example.test/app/',
    'writing the address out a second time is how the two copies part');
});

test('the opened drawer shows the bottom quick-links dock with Tools, Bridge, Antigravity, and labeled AI links', async () => {
  clearPages();
  const d = await mountFab();
  d.toggle();
  await tick(3);
  const dock = d.$root.querySelector('[data-fab-dock]');
  assert.ok(dock, 'bottom quick-links dock mounts inside the opened drawer');
  assert.ok(dock.previousElementSibling.matches('[data-fab-allowances][data-active]'));
  assert.ok(dock.previousElementSibling.hidden, 'without a launcher the strip takes no space');
  assert.ok(d.$root.hasAttribute('data-web-tools-fab'), 'the normal FAB identifies itself across the userscript isolated world');
  const home = dock.querySelector('[data-fab-dock-home]');
  assert.equal(home?.getAttribute('href'), d.homeUrl);
  assert.ok(home?.querySelector('svg.size-5'), 'Tools link uses larger 20px icon');
  assert.equal(home?.querySelector('span')?.textContent, 'Tools');

  const bridge = dock.querySelector('[data-fab-dock-bridge]');
  assert.ok(bridge, 'dock reserves the Bridge binding for a userscript registration');
  assert.equal(bridge.getAttribute('href'), null);
  assert.equal(bridge.style.display, 'none', 'unregistered browsers see no Bridge button');
  assert.equal(bridge.querySelector('svg')?.classList.contains('size-5'), true);
  assert.equal(bridge.querySelectorAll('span')[1]?.textContent, 'Bridge');

  doc.documentElement.setAttribute('data-wt-bridge-registered-url', 'https://lenovo.fixture.ts.net/');
  try {
    window.dispatchEvent(new window.Event('wt:bridge-registration'));
    await shown(() => bridge);
    assert.equal(bridge.getAttribute('href'), 'https://lenovo.fixture.ts.net/');
    assert.notEqual(bridge.style.display, 'none');
    assert.equal(bridge.getAttribute('data-title-tip'), 'Open Bridge');
  } finally {
    doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
  }

  const expectedLinks = [
    ['https://antigravity.google.com/', 'Antigravity'],
    ['https://claude.ai/code', 'Claude Code'],
    ['https://chatgpt.com/codex', 'Codex'],
    ['https://gemini.google.com', 'Gemini'],
  ];
  for (const [url, label] of expectedLinks) {
    const link = dock.querySelector(`a[href="${url}"]`);
    assert.ok(link, `dock links to ${url}`);
    const svgEl = link.querySelector('svg');
    assert.ok(svgEl, `dock link ${url} renders an SVG mark`);
    assert.equal(svgEl.classList.contains('size-5'), true, `dock link ${label} uses larger size-5 icon`);
    const spans = link.querySelectorAll('span');
    assert.equal(spans[spans.length - 1]?.textContent, label, `dock link ${url} displays ${label} label`);
  }
  assert.ok(dock.querySelector('a[href="https://antigravity.google.com/"] clipPath#fab-ag-clip'), 'Antigravity dock mark uses rainbow arch SVG');
});

test('the opened drawer reserves a header embed slot with full-width dock and renders native account-usage allowances', async () => {
  clearPages();
  const prevToken = window.TOKEN;
  const prevGH = window.GH;
  const now = new Date().toISOString();
  const reset = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  window.TOKEN = 'ghp_fixturetokenvalue000000000000000000';
  const gh = fakeGH({
    files: {
      'mehrlander/web-tools-private@background:state/account-usage.json': {
        schema: 1,
        observedAt: now,
        providers: [
          { provider: 'claude', status: 'available', observedAt: now, windows: [{ id: 'five_hour', label: 'All models', usedPercent: 34, resetsAt: reset, durationMinutes: 300 }] },
          { provider: 'codex', status: 'available', observedAt: now, windows: [{ id: 'codex:primary', label: 'Codex', usedPercent: 18, resetsAt: reset, durationMinutes: 300 }] },
          { provider: 'gemini', status: 'available', observedAt: now, windows: [{ id: 'gemini-weekly', label: 'Gemini', usedPercent: 52, resetsAt: reset, durationMinutes: 10080 }] },
        ],
      },
    },
    answers: {
      '/repos/mehrlander/web-tools': { default_branch: 'main' },
      '/repos/mehrlander/web-tools/commits': [],
      '/repos/mehrlander/web-tools/pulls': [],
    },
  });
  window.GH = gh.GH;
  try {
    const d = await mountFab();
    d.toggle();
    await until(() => d.$root.querySelector('[data-fab-allowances]')?.hidden === false, 'native allowances to load');
    const slot = d.$root.querySelector('[data-fab-drawer-slot]');
    assert.ok(slot, 'drawer header provides an embedded FAB slot');
    const dock = d.$root.querySelector('[data-fab-dock]');
    assert.ok(!dock.className.includes('pr-14!'), 'dock fills full drawer width without a corner gutter');
    const strip = d.$root.querySelector('[data-fab-allowances]');
    assert.equal(strip.getAttribute('data-native'), '1');
    assert.equal(strip.hidden, false, 'native strip shows once account-usage.json loads');
    assert.ok(gh.reads.includes('mehrlander/web-tools-private@background:state/account-usage.json'));
    const text = strip.querySelector('[data-fab-allowance-meters]')?.textContent || '';
    assert.match(text, /Claude[\s\S]*34%/);
    assert.match(text, /Codex[\s\S]*18%/);
    assert.match(text, /Gemini[\s\S]*52%/);
    const button = strip.querySelector('[data-fab-allowance-meters] button');
    const panel = strip.querySelector('[data-fab-allowance-panel]');
    const current = d.allowanceProviders;
    const prior = { provider: 'claude', status: 'stale', observedAt: new Date(Date.now() - 86400000).toISOString(),
      notice: 'Sign in to Claude Code on the Lenovo to connect usage.',
      windows: [{ id: 'past', usedPercent: 56, durationMinutes: 300, resetsAt: new Date(Date.now() - 60000).toISOString() }] };
    d.allowanceProviders = [prior];
    await until(() => button.textContent.includes('Sign in'), 'sign-in label');
    assert.equal(button.querySelector('[aria-hidden]'), null, 'no expired fill or pace tick');
    button.click();
    await until(() => panel.textContent.includes('Last reading'), 'last successful reading');
    assert.match(panel.textContent, /Sign in to Claude Code on the Lenovo/);
    assert.doesNotMatch(panel.textContent, /56%/);
    d.allowanceProviders = [{ ...prior, notice: '' }];
    await until(() => button.textContent.includes('Stale'), 'stale label without a sign-in notice');
    assert.match(panel.textContent, /recent usage reading/);
    d.allowanceProviders = current;
    await until(() => button.querySelector('[aria-hidden]'), 'meter after a fresh reading');
    assert.match(button.textContent, /34%/);
    assert.doesNotMatch(panel.textContent, /Last reading|Sign in/);
  } finally {
    window.TOKEN = prevToken;
    window.GH = prevGH;
  }
});

test('a token and old app addresses do not opt an unregistered browser into Bridge', async () => {
  const previousApp = window.__app;
  const previousToken = window.TOKEN;
  const previousUrl = window.localStorage.getItem('wt_bridge_url');
  window.__app = { bridgeUrl: 'https://app-cache.fixture.ts.net/' };
  window.TOKEN = 'fixture-token';
  window.localStorage.setItem('wt_bridge_url', 'https://site-cache.fixture.ts.net/');
  doc.documentElement.setAttribute('data-wt-bridge-url', 'https://configured.fixture.ts.net/');
  doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
  try {
    const d = await mountFab();
    d.toggle();
    await tick(3);
    const bridge = d.$root.querySelector('[data-fab-dock-bridge]');
    assert.ok(bridge);
    assert.equal(d.dockBridgeUrl, '');
    assert.equal(bridge.style.display, 'none');
    assert.equal(bridge.getAttribute('href'), null);
    window.dispatchEvent(new window.Event('wt:bridge-url'));
    await tick(2);
    assert.equal(d.dockBridgeUrl, '', 'legacy configuration announcements do not enable the button');
  } finally {
    window.__app = previousApp;
    window.TOKEN = previousToken;
    if (previousUrl === null) window.localStorage.removeItem('wt_bridge_url');
    else window.localStorage.setItem('wt_bridge_url', previousUrl);
    doc.documentElement.removeAttribute('data-wt-bridge-url');
  }
});

test('Bridge registration can arrive after the drawer opens and disappear when cleared', async () => {
  doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
  const d = await mountFab();
  d.toggle();
  await tick(3);
  const bridge = d.$root.querySelector('[data-fab-dock-bridge]');
  assert.equal(bridge.style.display, 'none');
  doc.documentElement.setAttribute('data-wt-bridge-registered-url', 'https://lenovo.fixture.ts.net/');
  await shown(() => bridge);
  assert.notEqual(bridge.style.display, 'none', 'late userscript discovery updates the already-open drawer');
  assert.equal(bridge.getAttribute('href'), 'https://lenovo.fixture.ts.net/');
  assert.equal(bridge.getAttribute('target'), '_blank');
  assert.match(bridge.getAttribute('rel'), /noopener/);
  doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
  await until(() => bridge.style.display === 'none', 'the shortcut to go');
  assert.equal(d.dockBridgeUrl, '');
  assert.equal(bridge.getAttribute('href'), null, 'clearing also removes its old destination');
});

test('opening the FAB asks for the userscript registration again', async () => {
  let registered = 'https://first.fixture.ts.net/';
  let requests = 0;
  const reply = () => {
    requests++;
    doc.documentElement.setAttribute('data-wt-bridge-registered-url', registered);
    window.dispatchEvent(new window.Event('wt:bridge-registration'));
  };
  window.addEventListener('wt:bridge-registration-request', reply);
  try {
    const d = await mountFab();
    assert.equal(d.dockBridgeUrl, registered, 'registration is requested on mount');
    const initialRequests = requests;
    registered = 'https://changed.fixture.ts.net/';
    d.toggle();
    await tick(3);
    const bridge = await shown(() => d.$root.querySelector('[data-fab-dock-bridge]'));
    assert.ok(requests > initialRequests, 'opening asks for a fresh read');
    assert.equal(bridge.getAttribute('href'), registered);
  } finally {
    window.removeEventListener('wt:bridge-registration-request', reply);
    doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
  }
});

test('Bridge registration rejects unsafe addresses and removes query and fragment state', async () => {
  const d = await mountFab();
  for (const [raw, expected] of [
    ['https://lenovo.fixture.ts.net/bridge/?token=fixture#view=now', 'https://lenovo.fixture.ts.net/bridge/'],
    ['http://localhost:47831/', 'http://localhost:47831/'],
    ['http://127.0.0.1:47831/', 'http://127.0.0.1:47831/'],
    ['http://lenovo.fixture.ts.net/', ''],
    ['https://user:password@lenovo.fixture.ts.net/', ''],
    ['javascript:alert(1)', ''],
    ['data:text/html,fixture', ''],
    ['not a URL', ''],
    ['', ''],
  ]) {
    doc.documentElement.setAttribute('data-wt-bridge-registered-url', raw);
    d._syncBridgeUrl();
    assert.equal(d.dockBridgeUrl, expected, raw);
  }
  doc.documentElement.removeAttribute('data-wt-bridge-registered-url');
});

test('running a row calls its run', async () => {
  const d = await mountFab();
  let ran = 0;
  d.runMenuRow({ label: 'x', run: () => { ran++; } });
  assert.equal(ran, 1);
});

test('a row that throws reports rather than escaping', async () => {
  const d = await mountFab();
  d.outError = '';
  d.runMenuRow({ label: 'x', run: () => { throw new Error('clipboard refused'); } });
  assert.equal(d.outError, 'clipboard refused');
});

test('a row that rejects reports too, instead of an unhandled rejection nobody sees', async () => {
  const d = await mountFab();
  d.outError = '';
  d.runMenuRow({ label: 'x', run: () => Promise.reject(new Error('async refused')) });
  await tick(2);
  assert.equal(d.outError, 'async refused');
});

test('a malformed row is a no-op, not a crash', async () => {
  const d = await mountFab();
  assert.doesNotThrow(() => { d.runMenuRow(null); d.runMenuRow({ label: 'x' }); });
});

// ── The right-click spends the gesture it raised ─────────────────────────────
//
// A right-click delivers pointerdown and pointerup around the contextmenu
// event, so without the flag the pointerup behind it reads as a tap and opens
// the drawer as well. Since 2026-12-18 the right-click opens the ring, as the
// long press does.

test('a right-click opens the ring and does not also open the drawer or flip the header', async () => {
  clearPages();
  const d = await mountFab();
  const host = await headerPage();
  d.open = false;
  d.onDown({ clientX: 0, clientY: 0, pointerId: 1, currentTarget: { setPointerCapture(){} } });
  d.onContextMenu();
  d.onUp({});
  assert.equal(d.radial, true, 'the ring opened');
  assert.equal(d.open, false, 'the pointerup behind it is not a tap');
  assert.equal(window.Alpine.$data(host.firstElementChild).hdr, true, 'the header is left alone');
  d.closeRadial();
});

test('the press it consumed does not eat the NEXT ordinary tap', async () => {
  // The flag is per gesture. onDown clears it, so a contextmenu whose pointerup
  // never arrives (a platform that swallows it) cannot leave the launcher inert.
  const d = await mountFab();
  d.open = false;
  d.onDown({ clientX: 0, clientY: 0, pointerId: 1, currentTarget: { setPointerCapture(){} } });
  d.onContextMenu();
  // no onUp: the gesture is abandoned
  d.closeRadial();
  d.onDown({ clientX: 0, clientY: 0, pointerId: 2, currentTarget: { setPointerCapture(){} } });
  assert.equal(d.lpFired, false, 'a fresh press starts unspent');
  d.onUp({});
  assert.equal(d.open, true, 'so the next tap opens the drawer');
  d.close();
});

// ── The annotator's document ─────────────────────────────────────────────
//
// The note dock annotates the page in view: inside a readable toss, the
// subject frame, probed directly rather than taken on the drawer's scan flag,
// since before the drawer has opened that flag is still false.
test('over a toss, the subject frame is probed rather than taken on the scan flag', async () => {
  clearPages();
  const framed = doc.implementation.createHTMLDocument('subject');
  window.__tossFrame = { contentDocument: framed, contentWindow: { document: framed } };
  const d = await mountFab();
  d.viaToss = true;
  assert.equal(d.subjectReached, false, 'the drawer has not been opened, so no scan has run');
  assert.equal(d._subjectWin().document, framed, 'the frame is readable now, whatever the scan flag says');
  delete window.__tossFrame;
});

test('a sealed frame falls back to the shell rather than throwing', async () => {
  clearPages();
  window.__tossFrame = { get contentDocument() { throw new Error('cross-origin'); } };
  const d = await mountFab();
  d.viaToss = true;
  assert.equal(d._subjectWin().document, doc, 'an unreadable subject leaves the shell as all there is');
  delete window.__tossFrame;
});

test('the probe is standing equipment: the footer arms it into the panel, and the panel takes it off', async (t) => {
  // WHY THE FAB OWNS THIS AT ALL. kits/probe.js was reachable only through
  // `?probe=` on the address, so a reader already looking at the fault had to
  // retype the URL to instrument it, on the phone where that class of fault
  // lives. A diagnostic that lives on one page can be run on one page.
  clearPages();
  const d = await mountFab();
  const asked = probeLoader(t, d);

  assert.equal(d.probeOn, false);
  await d.openProbe();
  await tick(2);
  // Opening the panel can also load page-report. Its timing must not replace
  // the evidence that the button requested and actually armed the probe.
  assert.deepEqual(asked.filter(p => p === 'kits/probe.js'), ['kits/probe.js']);
  assert.equal(d.probeOn, true, 'the button has to actually arm it, not only ask for the file');
  assert.equal(d.bottom, 'probe', 'and opens the panel on its tab');
  const box = doc.getElementById('wt-probe');
  assert.ok(box && box.closest('[data-fab-probe-host]'), 'the reading is drawn inside the panel');
  assert.equal(box.hasAttribute('data-corner'), false, 'not in a corner over the page');

  // THE MIRROR. `probeOn` reads across into another realm's window.Probe,
  // which Alpine cannot track, so the pressed state reads a mirror, refreshed
  // when the ring opens.
  d.openRadial();
  assert.equal(d.probeArmed, true);
  d.closeRadial();

  // A second tap shows the reading again rather than taking the probe off.
  await d.openProbe();
  assert.equal(d.probeOn, true);

  // Leaving the tab turns the probe off (fab-sidebar-state-y2oe6d question
  // 7), since the tab is always there to turn it on again; a held trace is
  // being read, so it stays on, in the Probe tab, while the panel is away.
  d.closeFloor(); await tick(2);
  assert.equal(d.probeOn, false, 'put away, an unheld probe goes off');
  assert.equal(doc.getElementById('wt-probe'), null);
  await d.openProbe(); await tick(2);
  assert.equal(d.probeOn, true, 'the tab arms it again');
  d.probeVerb('hold'); await tick(2);
  d.closeFloor(); await tick(2);
  const kept = doc.getElementById('wt-probe');
  assert.ok(kept && kept.closest('[data-fab-probe-host]') && !kept.hasAttribute('data-corner'),
    'a held reading stays in the Probe tab, not the corner');
  await d.openProbe(); await tick(2);
  assert.ok(doc.getElementById('wt-probe').closest('[data-fab-probe-host]'), 'and shows there on the next open');

  d.probeOff(); await tick(2);
  assert.equal(d.probeOn, false);
  assert.equal(doc.getElementById('wt-probe'), null);
  assert.equal(d.bottom, '', 'the tab goes with it');
  d.openRadial();
  assert.equal(d.probeArmed, false);
  d.closeRadial();
});

test('the long-press menu is gone: its rows live on the ring, the badge and the Probe view', async () => {
  // The rows and the methods are two files apart in review and one tap apart in
  // use: a renamed method leaves a button that looks right and does nothing.
  const src = fabSource();
  const app = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');
  assert.doesNotMatch(src, /fabMenu|openFabMenu|menuRows|annAim/, 'no menu state, no menu rows, no aims');
  assert.doesNotMatch(app, /get menu\(\)/, 'the app contributes no menu row');
  assert.match(app, /key: 'header'[\s\S]*set: v => this\.setHeader\(v\)/, 'the app declares the header toggle the long press flips');
  clearPages();
  const { d, root } = await mountRoot(), did = [];
  for (const k of ['pasteToStage', 'openNotes', 'openPanel', 'closeFloor', 'openPeek', 'openProbe']) d[k] = () => { did.push(k); };
  const circle = (key) => d.radialItems.find(r => r.key === key);
  assert.deepEqual([...d.radialItems].map(r => r.key), ['floor', 'paste', 'note', 'pad'], 'the probe and Peek are not on the ring');
  for (const key of ['paste', 'note', 'floor']) circle(key).run();
  assert.deepEqual(did, ['pasteToStage', 'openNotes', 'openPanel'], 'Paste, Note and the floor panel are its circles');
  d.bottom = 'new';
  circle('floor').run();
  assert.equal(did.at(-1), 'closeFloor', 'the floor circle puts an open panel away');
  await tick(2);   // the open panel's footer is drawn
  for (const [tool, opens] of [['peek', 'openPeek'], ['probe', 'openProbe']]) {
    root.querySelector(`[data-fab-floor-footer] [data-fab-bottom-${tool}]`).click();
    assert.equal(did.at(-1), opens, `the floor footer has ${tool}`);
  }
  assert.doesNotMatch(src, /x-text="probeOn|:class="probeOn/,
    'bound to the live cross-realm read, the pressed state renders once and then lies');
});

test('the probe\'s verbs sit in the panel beside its reading, and only while one is on', async (t) => {
  // Every one of the probe's verbs was a keyboard chord, which is no verb at
  // all on the device this instrument is aimed at. Reported 2026-09-10, from a
  // phone.
  clearPages();
  const d = await mountFab();
  probeLoader(t, d);
  const verbs = () => [...doc.querySelectorAll('[data-fab-bottom] button[aria-label]')]
    .map((b) => b.getAttribute('aria-label'))
    .filter((l) => /capture|trace|edge|probe off/i.test(l));

  await tick(2);
  assert.deepEqual(verbs(), [], 'off, there is nothing to send and nothing to hold');

  await d.openProbe();
  await tick(2);
  assert.deepEqual(verbs(),
    ['Snapshot the capture', 'Hold the trace'], 'Hold is on the footer, under the reading; Move and Off are gone: leaving the tab is off, the splitter is the way out of the way; filing is the Snapshot row\'s');

  // Hold, whose glyph is the state: a mirror again, since the kit's flag is a
  // cross-realm read Alpine cannot track.
  await d.probeVerb('hold');
  assert.equal(window.Probe.held, true);
  assert.equal(d.probeHeld, true, 'the pause glyph has to flip or it lies');
  await d.probeVerb('hold');
  assert.equal(d.probeHeld, false);

  // Move is gone too: the panel stays anchored to the bottom (the owner,
  // 2026-12-04), so the verb does nothing and the panel stays put.
  await d.probeVerb('move');
  assert.equal(d.bottom, 'probe');
  assert.match(d.$root.querySelector('[data-fab-bottom]').className, /\bbottom-0\b/);

  d.probeOff();
  await tick(2);
  assert.deepEqual(verbs(), []);
});

test('send files where there is a token and hands over the capture where there is not', async (t) => {
  clearPages();
  const d = await mountFab();
  probeLoader(t, d);

  // THE ROUTE IS DECIDED BEFORE THE AWAIT, which is the whole reason
  // `hasToken` is read before the tap rather than as a fallback after a failed
  // write: iOS spends the gesture on the first await, so a share offered after
  // a refused file arrives with no transient activation and is refused too.
  let sent = null;
  window.PageReport = { watch() {}, send: async (doc) => { sent = doc; return { ok: true, path: 'logs/page/2026-09-10/x-1234.json' }; } };
  window.localStorage.setItem('ghToken', 'a-token');
  await d.openProbe();
  await tick(1);
  assert.equal(d.hasToken, true);
  await d.probeVerb('send');
  assert.ok(sent && sent.probeId, 'the capture itself is what goes, not a summary of it');
  assert.match(d.outMsg, /^Filed x-1234\.json/);

  // No token, no write: the honest answer on a phone is the share sheet, and
  // the clipboard behind it for a browser with neither.
  window.localStorage.removeItem('ghToken');
  let copied = null;
  window.navigator.clipboard = { writeText: async (t) => { copied = t; } };
  await d.openProbe();
  await tick(1);
  assert.equal(d.hasToken, false);
  await d.probeVerb('send');
  assert.ok(copied && JSON.parse(copied).probeId, 'and it is the same capture, whole');
  assert.match(d.outMsg, /clipboard/);
  // AND IT SAYS SO WHERE THE READER IS LOOKING. `outMsg` is a line inside the
  // drawer's take area, which a row tapped from the launcher menu never opens,
  // so a send that reported only there reported to nobody. Filing has the kit's
  // own note on the overlay; this path builds the JSON itself and would have
  // had nothing, so it writes a trace line instead.
  assert.ok(window.Probe.trace().some((r) => r.tag === 'probe:send' && /clipboard/.test(r.detail)),
    'the outcome has to reach the overlay, not a panel that is shut');

  d.probeOff();
  window.PageReport = undefined;
});

// The probe is running and its snapshot fails to build, as it does when the page
// chain in sessionStorage holds a damaged entry. The reader pressed Copy beside
// the probe's own reading and would be told there is no probe on this view.
test('a snapshot that fails to build is not reported as no probe on this view', async (t) => {
  clearPages();
  const d = await mountFab();
  const wasClip = window.navigator.clipboard;
  t.after(() => { window.navigator.clipboard = wasClip; });
  let copied = 0, shut = false;
  window.navigator.clipboard = { writeText: async () => { if (shut) throw new Error('no'); copied++; } };
  probeLoader(t, d);
  // What pressing Copy says: the fab's own line, its error line, and any line
  // the press added to the trace.
  const press = async () => {
    d.outMsg = ''; d.outError = '';
    const before = window.Probe?.on ? window.Probe.trace().length : 0;
    await d.probeSnapCopy();
    await tick(1);
    return { msg: d.outMsg, error: d.outError,
             // Array.from, so both are this realm's arrays and compare by what they hold.
             trace: window.Probe?.on ? Array.from(window.Probe.trace().slice(before), (r) => r.tag + ' ' + r.detail) : [] };
  };

  const absent = await press();
  assert.ok(absent.msg || absent.error, 'with no probe on, the press says so');

  await d.openProbe();
  await tick(2);
  assert.match((await press()).msg, /copied/i, 'a probe that is on copies its snapshot');
  assert.equal(copied, 1);
  shut = true;
  assert.equal((await press()).msg, 'Could not copy the snapshot: the clipboard refused it', 'a refused write is not told as a copy');
  shut = false;

  const real = window.Probe.snapshot;
  window.Probe.snapshot = () => { throw new TypeError("Cannot read properties of null (reading 'start')"); };
  let failed;
  try { failed = await press(); } finally { window.Probe.snapshot = real; }
  assert.equal(copied, 1, 'nothing was copied');
  assert.ok(failed.msg || failed.error || failed.trace.length, 'the press says something');
  assert.notDeepEqual(failed, absent, 'a running probe that failed says what an absent one says: ' + failed.msg);
  assert.equal(failed.msg, "Could not build the snapshot: Cannot read properties of null (reading 'start')");
  assert.deepEqual(failed.trace, ["probe:copy snapshot failed: Cannot read properties of null (reading 'start')"], 'in the trace too');
  const line = () => window.document.querySelector('[data-fab-probe-err]');
  await until(() => line()?.textContent === failed.msg && line().style.display !== 'none', 'the reason under the buttons');
  await press();
  assert.equal(d.probeErr, '', 'a copy that works takes it away');

  // Snapshot, beside Copy, builds the same capture where there is no token to
  // file it with, and said there was nothing to send.
  d.hasToken = false;
  window.Probe.snapshot = () => { throw new TypeError('no start'); };
  try { await d.probeVerb('send'); } finally { window.Probe.snapshot = real; }
  assert.equal(d.outMsg, 'Could not build the snapshot: no start');
});

test('a probe that cannot load opens the drawer, since that is where the reason is', async (t) => {
  // The failure path is the one that must be readable: the reader taps Probe,
  // nothing appears, and without this the sentence saying why sits behind a
  // drawer they have no reason to open. Success leaves it shut, because the
  // overlay appearing is the answer.
  clearPages();
  const d = await mountFab();
  // An earlier case in this file left the kit's closure alive in this window,
  // so the idle object it installs still carries a working arm(): clear it, or
  // this is a test of a probe that loads perfectly.
  window.Probe = undefined;
  const wasGh = window.gh;
  t.after(() => { window.gh = wasGh; });
  window.gh = { load: async () => {} };          // resolves, registers nothing
  d.open = false;
  await d.openProbe();
  assert.equal(d.probeArmed, false);
  assert.equal(d.open, true, 'a failure has to put its own explanation on screen');
  assert.match(d.outMsg, /cannot load/);
  assert.doesNotMatch(d.outMsg, /\?probe=/, 'the address goes through the same load, so it is no way round');
});

// ── The gesture that raises the ring must not also toggle the drawer ────────
//
// A long press and a right-click raise the SAME ring (a menu until
// 2026-12-10, the header switch until 2026-12-18), and both have to spend
// the gesture, since the release behind either still reaches onUp. The long
// press does it with a flag set by its own timer. The right-click did it with
// a flag set by onContextMenu, and that half was wrong for a reason no reading
// of this file would have caught: it assumed the contextmenu event lands
// BETWEEN pointerdown and pointerup. macOS and Linux raise the context menu on
// the press, so it does; Windows raises it on the release, so pointerup ran
// first with the flag still false and toggled the drawer under the menu.
//
// Both orders are dispatched here, against the component's own handlers
// through the template's bindings, because the defect is not in either
// handler's body. It is in the order they run in, which only a dispatched
// sequence can express.
const sendPointer = (el, type, init) =>
  el.dispatchEvent(new window.MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 0, ...init,
  }));

test('right-click opens the ring without toggling the drawer, in either platform\'s event order', async () => {
  clearPages();
  const { d, surface } = await mountRoot();
  const page = window.Alpine.$data((await headerPage()).firstElementChild);

  // macOS and Linux: the context menu is raised by the PRESS.
  d.open = false;
  sendPointer(surface, 'pointerdown', { button: 2, buttons: 2 });
  sendPointer(surface, 'contextmenu', { button: 2 });
  sendPointer(surface, 'pointerup', { button: 2, buttons: 0 });
  await tick(2);
  assert.equal(d.radial, true, 'the ring is what a right-click is for');
  assert.equal(d.open, false, 'and the drawer is not');
  assert.equal(page.hdr, true, 'nor the header');
  d.closeRadial();

  // Windows: the context menu is raised by the RELEASE, so pointerup arrives
  // first. This is the order the 2026-09-08 fix did not cover.
  d.open = false;
  sendPointer(surface, 'pointerdown', { button: 2, buttons: 2 });
  sendPointer(surface, 'pointerup', { button: 2, buttons: 0 });
  sendPointer(surface, 'contextmenu', { button: 2 });
  await tick(2);
  assert.equal(d.radial, true);
  assert.equal(d.open, false, 'the release must not toggle the drawer');
  d.closeRadial();

  // AND IT MUST NOT CLOSE ONE EITHER. toggle() is symmetric, so a right-click
  // over an open drawer failed the same way in the other direction.
  d.open = true;
  sendPointer(surface, 'pointerdown', { button: 2, buttons: 2 });
  sendPointer(surface, 'pointerup', { button: 2, buttons: 0 });
  sendPointer(surface, 'contextmenu', { button: 2 });
  await tick(2);
  assert.equal(d.open, true, 'a right-click leaves the drawer exactly as it found it');
  d.closeRadial();
});

test('a ctrl+click reporting button 0 still spends its gesture, and a plain tap still opens the drawer', async () => {
  clearPages();
  const { d, surface } = await mountRoot();
  await headerPage();

  // Safari on macOS reports button 0 for a ctrl+click and raises contextmenu
  // from it, so the button number says nothing and onContextMenu's flag is the
  // only thing that stops the release from counting as a tap.
  d.open = false;
  sendPointer(surface, 'pointerdown', { button: 0, buttons: 1, ctrlKey: true });
  sendPointer(surface, 'contextmenu', { button: 0, ctrlKey: true });
  sendPointer(surface, 'pointerup', { button: 0, buttons: 0, ctrlKey: true });
  await tick(2);
  assert.equal(d.radial, true);
  assert.equal(d.open, false);
  d.closeRadial();

  // The gesture the launcher exists for is untouched: press, release, the
  // drawer, at once.
  d.open = false;
  sendPointer(surface, 'pointerdown', { button: 0, buttons: 1 });
  sendPointer(surface, 'pointerup', { button: 0, buttons: 0 });
  await tick(2);
  assert.equal(d.open, true, 'a left tap opens the drawer');
  assert.equal(d.radial, false, 'with the ring never opened');
  d.close();
});

// ── The touch guard, and what it must not cancel ─────────────────────────────
//
// holdTouch cancels touchstart across the launcher's whole subtree, because
// only a cancelled touch stops a drag from reaching the host of a sheet-
// presented in-app browser (docs/ios-sheet-drags.md). A cancelled touchstart
// also suppresses the compatibility click AND an anchor's navigation, so every
// element the subtree activates by a tap has to be exempt.
//
// It named 'button' alone until 2026-09-20, which shipped the credential rows
// dead on every touch device: they are anchors, because that is the form that
// hands a custom scheme to the system, so the tap produced no navigation, no
// click, and not even the report those rows carry for a hand-off nothing
// accepts. It was invisible from a desktop browser, which has no touchstart,
// and invisible from the suite, which had nothing reading the two together.
//
// These read the RENDERED launcher rather than the selector, so a control
// added in a third element type fails here instead of on a phone.
const sendTouch = (el, type = 'touchstart') => {
  const ev = new window.Event(type, { bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
};

test('every tappable control on the launcher survives the touch guard', async () => {
  clearPages();
  const { root, d } = await mountRoot();
  d.hasToken = false;          // the token badge is gated on it
  // Declared on the page, since the launcher reads the declaration again 1.5 s
  // after it mounts, which a slow run reaches before the rows are counted.
  const decl = doc.createElement('script');
  decl.id = 'look-walkthroughs';
  decl.type = 'application/json';
  decl.textContent = JSON.stringify({ Tour: [{ at: 'x' }], 'Deep dive': [{ at: 'x' }] });
  doc.body.appendChild(decl);
  d.readPageWalks();
  d.walkChoice = true;         // the walkthrough choice's rows
  await tick(4);

  const wrap = root.querySelector('[data-fab-wrap]');
  const badge = wrap.querySelector('[data-fab-token-badge]');
  assert.ok(badge, 'the no-token badge renders');
  const rows = [...wrap.querySelectorAll('[data-fab-walk-choice] [data-fab-walk]')];
  assert.equal(rows.length, 2, 'one row per walkthrough');

  // Everything carrying a click handler is what a reader taps.
  const clickable = [...wrap.querySelectorAll('*')].filter(el =>
    el.getAttributeNames().some(n => n === '@click' || n === 'x-on:click' || n === '@click.stop'));
  assert.ok(clickable.includes(badge) && rows.every(r => clickable.includes(r)), 'the badge and the rows are among them');

  for (const el of clickable) {
    const ev = sendTouch(el);
    assert.equal(ev.defaultPrevented, false,
      'a tap on <' + el.tagName.toLowerCase() + '> "'
      + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)
      + '" is cancelled by holdTouch, so on a phone it does nothing at all');
  }
  decl.remove();
});

function browserPlatform(t, userAgent, maxTouchPoints) {
  for (const [key, value] of Object.entries({ userAgent, maxTouchPoints })) {
    const nav = window.navigator, original = Object.getOwnPropertyDescriptor(nav, key);
    Object.defineProperty(nav, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(nav, key, original);
      else delete nav[key];
    });
  }
}

test('Windows touch laptops open GitHub and keep the draft across tab changes', async t => {
  clearPages();
  browserPlatform(t, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10);
  const d = await mountFab();
  d.openTokenCard();
  const card = await shown(() => doc.querySelector('[data-fab-token-card]'));
  assert.equal(card.querySelector('a[href^="shortcuts:"]'), null);
  const link = card.querySelector('[data-fab-create-token]');
  assert.equal(link.target, '_blank');
  assert.equal(link.href, 'https://github.com/settings/tokens/new?scopes=repo&description=web-tools');
  link.addEventListener('click', e => e.preventDefault());
  link.click();
  d.tokenDraft = 'unfinished';
  returnToPage();
  assert.equal(d.tokenDraft, 'unfinished');
  d.tokenCard = false;
  returnToPage();
  assert.equal(d.tokenCard, false);
});

test('a failed iPad shortcut leaves a fallback and no pending return', async t => {
  clearPages();
  browserPlatform(t, 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5);
  const d = await mountFab();
  d.openTokenCard();
  const link = await shown(() => doc.querySelector('[data-fab-get-token]'));
  assert.match(link.href, /Route-Gesture.*web-token/);
  let timeout;
  const schedule = window.setTimeout;
  t.mock.method(window, 'setTimeout', (fn, ms, ...args) => {
    if (ms === 2000) { timeout = fn; return; }
    return schedule.call(window, fn, ms, ...args);
  });
  link.addEventListener('click', e => e.preventDefault());
  link.click();
  timeout();
  assert.match(d.tokenMsg, /GitHub/);
  d.tokenCard = false;
  returnToPage();
  assert.equal(d.tokenCard, false);
});

test('on iPhone the two controls that hand a custom scheme to the system are anchors', async t => {
  clearPages();
  browserPlatform(t, 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)', 5);
  const { root, d } = await mountRoot();
  d.hasToken = false;
  d.openTokenCard();
  d.bottomBuilt = true;
  d.bottom = 'probe';
  await tick(4);

  // A click handler cannot navigate to a custom scheme reliably; the anchor's
  // own href is what the system takes. Get token (in the paste card) and Test
  // the bridge (a verb on the Probe view's footer) both leave for Shortcuts.
  const get = doc.querySelector('[data-fab-token-card] [data-fab-get-token]');
  const bridge = root.querySelector('[data-fab-floor-footer] [data-fab-bridge]');
  for (const [name, a] of [['Get token', get], ['Test the bridge', bridge]]) {
    assert.ok(a, name + ' renders');
    assert.equal(a.tagName, 'A', name + ' is an anchor');
    assert.match(a.getAttribute('href') || '', /^shortcuts:\/\//, name + ' carries a shortcuts:// href');
  }
  // Both stand outside the guarded wrapper; a link inside it keeps its tap too.
  const link = doc.createElement('a');
  root.querySelector('[data-fab-wrap]').append(link);
  assert.equal(sendTouch(link).defaultPrevented, false, 'the guard spares a link');
  await until(() => bridge.style.display !== 'none', 'the bridge test to show on the Probe view');
  d.bottom = 'console';
  await hidden(bridge, 'the bridge test, which shows only there');
});

test('a tap on the no-token badge opens the paste card and is not a tap on the launcher', async () => {
  clearPages();
  const { root, d } = await mountRoot();
  d.hasToken = false;
  await tick(2);
  const badge = root.querySelector('[data-fab-token-badge]');
  for (const type of ['pointerdown', 'pointerup', 'click']) sendPointer(badge, type);
  await tick(2);
  assert.equal(d.tokenCard, true, 'the card is up');
  assert.equal(d.open, false, 'the drawer is not');
  assert.equal(d.radial, false, 'the ring is not');
  d.tokenCard = false;
  d.hasToken = true;
  await hidden(badge, 'the badge, with a token saved,');
});

test('the launcher disc itself is still guarded, which is what the guard is for', async () => {
  clearPages();
  const { surface } = await mountRoot();
  // The drag surface is a div driven by pointer events, so cancelling its
  // touchstart costs it nothing and buys the drag inside a sheet.
  assert.equal(sendTouch(surface).defaultPrevented, true,
    'exempting the rows must not exempt the drag handle');
});

// ── The token card ───────────────────────────────────────────────────────────
//
// The trip is: tap Get token, Shortcuts runs, swipe back. The card is what the
// reader comes back TO, so what is pinned here is that it raises itself on the
// return rather than waiting for a second long press, and that it refuses a
// value that is not shaped like a token. A wrong string saved silently fails
// later as a 401 on some unrelated read, which is the failure this whole
// section exists to end, arriving by the other door.
const returnToPage = () => doc.dispatchEvent(new window.Event('visibilitychange'));

test('coming back from Shortcuts raises the paste card, without a second long press', async () => {
  clearPages();
  const { d } = await mountRoot();
  d.hasToken = false;
  d._awaitingToken = true;
  returnToPage();
  await tick(2);
  assert.equal(d.tokenCard, true, 'the card is what the reader comes back to');
  assert.equal(d._awaitingToken, false, 'and the arming is spent, so an ordinary tab switch later does nothing');
});

test('and it does not raise itself on a tab switch nobody asked for', async () => {
  clearPages();
  const { d } = await mountRoot();
  d.hasToken = false;
  d.tokenCard = false;
  d._awaitingToken = false;          // no Get token tap preceded this
  returnToPage();
  await tick(2);
  assert.equal(d.tokenCard, false);
});

test('a token that arrived while away means there is nothing to paste', async () => {
  clearPages();
  const { d } = await mountRoot();
  d._awaitingToken = true;
  d._readToken = () => true;         // the trip succeeded by some other route
  returnToPage();
  await tick(2);
  assert.equal(d.tokenCard, false, 'no card over a browser that now has a token');
  assert.equal(d.hasToken, true);
});

test('the card lives outside the launcher root, whose transform would trap it', async () => {
  clearPages();
  const { root } = await mountRoot();
  const card = doc.querySelector('[data-fab-token-card]');
  assert.ok(card, 'the card renders');
  assert.equal(root.contains(card), false,
    'a position:fixed child inside the drag transform is positioned against it and travels with the launcher');
});

test('saving refuses what is not shaped like a token, and says what it got', async () => {
  clearPages();
  const { d } = await mountRoot();
  d.tokenCard = true;

  d.tokenDraft = '';
  d.saveTokenDraft();
  assert.match(d.tokenMsg, /Nothing in the field/);

  d.tokenDraft = 'hello world';
  d.saveTokenDraft();
  assert.match(d.tokenMsg, /does not look like a GitHub token/);
  assert.match(d.tokenMsg, /11 characters/, 'the length is the part that separates an empty paste from a wrong one');
  assert.equal(d.tokenCard, true, 'and the card stays up, since the reader has to act');

  // The shapes GitHub actually issues, plus the classic 40-hex.
  assert.equal(d._looksLikeToken('ghp_' + 'A'.repeat(36)), true);
  assert.equal(d._looksLikeToken('github_pat_' + 'a1B2'.repeat(10)), true);
  assert.equal(d._looksLikeToken('0123456789abcdef0123456789abcdef01234567'), true);
  assert.equal(d._looksLikeToken('ghp_short'), false);
  assert.equal(d._looksLikeToken('0123456789abcdef'), false);
});

test('the clipboard reader and the save check ask the same question', async () => {
  clearPages();
  const { d } = await mountRoot();
  // One answer, from one place: two copies of the shape test would be two
  // answers to give a reader about the same string.
  const good = 'ghp_' + 'B'.repeat(36);
  assert.equal(d._tokenFromFlavors([
    { kind: 'text', type: 'text/html', text: '<code>' + good + '</code>' },
    { kind: 'text', type: 'text/plain', text: '  ' + good + '  ' },
  ]), good, 'the first flavor that IS a token, not the first flavor');
  assert.equal(d._tokenFromFlavors([{ kind: 'text', type: 'text/plain', text: 'nope' }]), '');
});

// The door other surfaces use (kits/subject-channel.js, and the viewer's
// figures button): the drawer opens on the tab the event names.
test('web-tools:open-drawer opens the drawer on the tab it names', async () => {
  clearPages();
  const d = await mountFab();
  assert.equal(d.open, false);
  window.dispatchEvent(new window.CustomEvent('web-tools:open-drawer', { detail: { tab: 'text' } }));
  await tick(2);
  assert.equal(d.open, true);
  assert.equal(d.activeTab, 'text');
  // A tab the FAB does not have leaves the active one alone.
  window.dispatchEvent(new window.CustomEvent('web-tools:open-drawer', { detail: { tab: 'nope' } }));
  await tick(2);
  assert.equal(d.activeTab, 'text');
});

// A page's declared walkthroughs (kits/look.js reads them from
// #look-walkthroughs) are one circle on the tap's ring: one walkthrough starts
// at once, several open a choice, and a page that declares none has no circle.
async function mountWalks(walks) {
  const decl = doc.createElement('script');
  decl.type = 'application/json';
  decl.id = 'look-walkthroughs';
  decl.textContent = JSON.stringify(walks);
  doc.body.append(decl);
  const { root: host, d } = await mountRoot('pages/index.html');
  return { decl, host, d };
}
const walkCircle = (d) => [...d.radialItems].find(r => r.key === 'walk');

test('one declared walkthrough is one circle on the ring, and a tap starts it', async () => {
  clearPages();
  const steps = [{ say: 'Welcome' }, { at: 'main', say: 'The page' }];
  const { decl, host, d } = await mountWalks({ tour: steps, empty: [] });
  const was = window.Look;
  let started = null;
  window.Look = { linkTo() {}, start: (st) => { started = st; } };
  try {
    d.openRadial(); await tick(3);
    assert.equal(JSON.stringify(d.pageWalks), '["tour"]', 'a declared walkthrough with steps, and not an empty one');
    const c = walkCircle(d);
    assert.ok(c, 'the ring carries a walkthrough circle');
    assert.ok(c.deg < d.radialArc.from, 'below the floor panel\'s circle, clear of the four built in');
    const btn = host.querySelector('[data-fab-radial-item="walk"]');
    assert.ok(btn, 'drawn on the ring');
    btn.click(); await tick(3);
    assert.equal(d.radial, false, 'the circle puts the ring away');
    assert.equal(d.walkChoice, false, 'one walkthrough needs no choice');
    assert.equal(JSON.stringify(started), JSON.stringify(steps), 'and starts that walkthrough');
  } finally { window.Look = was; decl.remove(); host.remove(); }
});

test('several walkthroughs open a choice, and a row starts the one it names', async () => {
  clearPages();
  const { decl, host, d } = await mountWalks({ tour: [{ say: 'A' }], deep: [{ say: 'B' }] });
  const was = window.Look;
  let started = null;
  window.Look = { linkTo() {}, start: (st) => { started = st; } };
  try {
    d.openRadial(); await tick(3);
    assert.equal(walkCircle(d).label, 'Walkthroughs');
    d.runRadial(walkCircle(d)); await tick(3);
    assert.equal(d.walkChoice, true, 'the choice is up');
    assert.equal(started, null, 'nothing started yet');
    const rows = [...host.querySelectorAll('[data-fab-walk-choice] [data-fab-walk]')];
    assert.equal(rows.map(r => r.textContent.trim()).join(','), 'tour,deep');
    rows[1].click(); await tick(3);
    assert.equal(d.walkChoice, false, 'the row puts the choice away');
    assert.equal(JSON.stringify(started), JSON.stringify([{ say: 'B' }]), 'and starts that walkthrough');
  } finally { window.Look = was; decl.remove(); host.remove(); }
});

test('a page that declares no walkthrough has no walkthrough circle', async () => {
  clearPages();
  const d = await mountFab();
  d.openRadial(); await tick(2);
  assert.equal(walkCircle(d), undefined);
  assert.equal(d.radialItems.length, 4, 'the four built-in circles alone');
  d.closeRadial();
});

// A page that declares a walkthrough shows a badge on the launcher, top-left,
// and a tap on it starts the first one.
test('the walkthrough badge offers a declared walkthrough, hidden while the launcher wears the pad', async () => {
  clearPages();
  const { decl, host, d } = await mountWalks({ tour: [{ say: 'Welcome' }] });
  const was = window.Look;
  let started = null, stopped = 0;
  window.Look = { linkTo() {}, start: (steps) => { started = steps; }, stop: () => { stopped++; } };
  try {
    d.readPageWalks(); await tick(2);
    const badge = host.querySelector('[data-fab-walk-badge]');
    assert.ok(badge, 'the launcher carries the badge');
    assert.notEqual(badge.style.display, 'none', 'shown while the page declares a walkthrough');
    assert.match(badge.className, /-top-[\d.]+ -left-[\d.]+/, 'in the top-left corner');
    badge.click(); await tick(3);
    assert.equal(JSON.stringify(started), JSON.stringify([{ say: 'Welcome' }]), 'a tap starts it');
    d.raisePad();
    await hidden(badge, 'the badge, while the launcher wears the pad,');
    d.tap(null); await tick(2);
    assert.equal(d.padOn, false, 'a tap takes the pad off');
    decl.remove();
    d.readPageWalks();
    await hidden(badge, 'the badge, on a page with no walkthrough,');
  } finally { window.Look = was; decl.remove(); host.remove(); }
});

test('armed from the Probe tab, the reading never draws in the corner, not for one frame', async (t) => {
  // The owner saw the dark corner overlay flash before the reading moved into
  // the panel (2026-12-03, on web-tools#1770): the kit was armed bare, drew
  // its first frame in the corner, and only then was handed the panel. Every
  // overlay inserted is recorded with where it went, on the first load and on
  // a re-arm through the idle shape's arm().
  clearPages();
  const d = await mountFab();
  probeLoader(t, d);
  const seen = [];
  const mo = new window.MutationObserver((recs) => {
    for (const r of recs) for (const n of r.addedNodes) {
      if (n.nodeType === 1 && n.id === 'wt-probe') seen.push({ corner: n.hasAttribute('data-corner'), hosted: !!n.closest('[data-fab-probe-host]') });
    }
  });
  mo.observe(doc.documentElement, { childList: true, subtree: true });
  try {
    for (const pass of ['first load', 're-arm']) {
      seen.length = 0;
      await d.openProbe(); await tick(3);
      mo.takeRecords().forEach(() => {});
      await tick(1);
      assert.ok(seen.length, pass + ': the reading was drawn');
      assert.deepEqual(seen.filter((s) => s.corner || !s.hosted), [], pass + ': no overlay ever went to the corner');
      d.probeOff(); await tick(2);
    }
  } finally { mo.disconnect(); }
});

test('?probe=on or ?probe=1 opens the Probe tab armed; another value is the page\'s own and does nothing', async () => {
  // The owner, 2026-12-03: every probe reading goes through the FAB's Probe
  // tab, the address way in included. text-lab's ?probe=<id> and
  // toss-top-probe's ?probe=<errand id> are their own parameters.
  const was = window.location.href;
  try {
    for (const [v, opens] of [['on', true], ['1', true], ['p-123', false], ['off', false]]) {
      clearPages();
      window.history.replaceState(null, '', '/pages/index.html?probe=' + v);
      const d = await mountFab();
      let asked = 0;
      d._probeAddressDone = false;
      d.openProbe = () => { asked++; };
      d._probeFromAddress();
      assert.equal(asked, opens ? 1 : 0, '?probe=' + v);
    }
  } finally { window.history.replaceState(null, '', was); }
});
