// The app's dock (app/index.html, DOCKS): a second view beside the primary
// one, addressed by ?dock=<key> so a link reproduces the pair. Executed through
// the shell harness, which has no DOM for the dock's body: these checks cover
// the address (?dock.<key>= included), the orientation, no Dock row in the menu, the
// drop zones' reading of a drop, and the frame's moves. A headless screenshot of the app with
// ?dock=recent (npm run shot) is the check on layout.

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

test('deepLinkParams writes ?dock= while a dock is open, and ?dockpct= only at a non-default size', () => {
  const { shell } = makeShell();
  assert.equal(shell.deepLinkParams(new URLSearchParams()).has('dock'), false, 'with no dock open, the address has no dock key');
  shell.dock = 'recent';
  let p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('dock'), 'recent');
  assert.equal(p.has('dockpct'), false, 'the default size is not written');
  shell.dockPct = 50;
  p = shell.deepLinkParams(new URLSearchParams('dock=old&dockpct=22'));
  assert.equal(p.get('dockpct'), '50');
  shell.dock = '';
  p = shell.deepLinkParams(new URLSearchParams('dock=recent&dockpct=50'));
  assert.equal(p.has('dock') || p.has('dockpct'), false, 'closing the dock clears both keys');
});

test('readDockParams opens only a DOCKS key, and sizes outside 20 to 80 fall to the default', () => {
  const { shell } = makeShell();
  shell.readDockParams(new URLSearchParams('dock=recent&dockpct=55'));
  assert.equal(shell.dock, 'recent');
  assert.equal(shell.dockPct, 55);
  shell.readDockParams(new URLSearchParams('dock=nonesuch&dockpct=95'));
  assert.equal(shell.dock, '', 'an unknown key opens no dock');
  assert.equal(shell.dockPct, shell.DOCK_PCT, 'an out-of-range size falls to the default');
});

test('setDock calls history.replaceState and never pushState', () => {
  const { shell, history } = makeShell();
  const calls = [];
  history.pushState = (...a) => calls.push(['push', a[2]]);
  history.replaceState = (...a) => calls.push(['replace', a[2]]);
  shell.setDock('recent');
  shell.setDock('nonesuch');
  shell.setDock('');
  assert.deepEqual(calls.map(c => c[0]), ['replace', 'replace']);
  assert.match(calls[0][1], /[?&]dock=recent\b/);
  assert.doesNotMatch(calls[1][1], /dock=/);
});

test('the app contributes no launcher row: a dock opens by its address or a drag, and closes from its header', () => {
  const { shell } = makeShell();
  // kits/fab-ring.js draws a row for each entry of a component's `menu`.
  assert.equal(shell.menu, undefined, 'no menu contribution, so no Dock row');
  shell.readDockParams(new URLSearchParams('dock=recent&dockat=below'));
  assert.equal(shell.dock, 'recent', 'the New page docks by ?dock=recent');
  assert.equal(shell.dockAt, 'below');
  shell.setDock('');
  assert.equal(shell.dock, '', 'the header\'s close is setDock(\'\')');
  assert.equal(shell.dockAt, '', 'and closing clears the orientation');
});

// The Front dock retired on 2026-12-17 for the Sessions view's Gemini tab
// (the owner: "we can retire the dock version"). Its address opens that tab
// rather than a dock, with the dock's keys dropped from the address.
test('?dock=front opens the Sessions view on the Gemini tab, not a dock', () => {
  const { shell, history } = makeShell({ search: '?dock=front&dockpct=40&dockat=below' });
  const replaced = [];
  history.replaceState = (...a) => replaced.push(a[2]);
  const u = shell.parseUrl();
  assert.equal(u.view, 'sessions');
  assert.equal(u.tab, 'gemini');
  assert.equal(replaced.length, 1, 'the address is rewritten in place');
  assert.match(replaced[0], /[?&]view=sessions\b/);
  assert.match(replaced[0], /[?&]tab=gemini\b/);
  assert.doesNotMatch(replaced[0], /dock/);
  shell.readDockParams(new URLSearchParams('dock=front'));
  assert.equal(shell.dock, '', 'front is no dock key');
  assert.equal(shell.dockDefOf('front'), null, 'nor a view that docks');
});

test('under sm a dock addressed beside shows below', () => {
  const { shell } = makeShell();
  shell._dockRoom = false;
  shell._dockWide = false;
  shell.setDock('recent', 'side');
  assert.equal(shell.dockAt, 'side', 'the address keeps the choice');
  assert.equal(shell.dockBeside, false, 'the layout shows it below');
  shell._dockRoom = true;
  assert.equal(shell.dockBeside, true, 'from sm it shows beside');
});

test('dockBeside follows the width rule while ?dockat= is absent', () => {
  const { shell } = makeShell();
  shell.setDock('recent');
  shell._dockRoom = true;
  shell._dockWide = true;
  assert.equal(shell.dockBeside, true);
  shell._dockWide = false;
  assert.equal(shell.dockBeside, false);
  shell.setDock('recent', 'below');
  shell._dockWide = true;
  assert.equal(shell.dockBeside, false, 'below holds on a wide window');
});

test('?dockat= round-trips through dockParams and readDockParams', () => {
  const { shell } = makeShell();
  shell.readDockParams(new URLSearchParams('dock=recent&dockat=below'));
  assert.equal(shell.dockAt, 'below');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('dockat'), 'below');
  shell.readDockParams(new URLSearchParams('dock=recent&dockat=sideways'));
  assert.equal(shell.dockAt, '', 'an unknown orientation falls to the width rule');
  assert.equal(shell.deepLinkParams(new URLSearchParams('dockat=side')).has('dockat'), false, 'and is not written');
  shell.readDockParams(new URLSearchParams('dockat=side'));
  assert.equal(shell.dockAt, '', 'no dock, no orientation');
  shell.setDock('map', 'side');
  const p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('dock'), 'map');
  assert.equal(p.get('dockat'), 'side');
  shell.setDock('');
  assert.equal(shell.deepLinkParams(new URLSearchParams('dockat=side')).has('dockat'), false, 'closing clears it');
});

// A DataTransfer as a drop hands it over: types, and data readable by type.
const dropOf = (data) => ({ types: Object.keys(data), getData: (t) => data[t] || '' });

test('a dock zone takes a header tab bare, and an app link with the keys it carries', () => {
  const { shell } = makeShell();
  const keyOf = (data) => shell.dropDock(dropOf(data));
  assert.deepEqual({ ...keyOf({ [shell.VIEW_DRAG]: 'map', 'text/uri-list': 'https://localhost/app/?view=map&tab=reach' }) },
    { key: 'map', query: '' }, 'a header tab docks its view bare');
  assert.deepEqual({ ...keyOf({ 'text/uri-list': 'https://localhost/app/index.html?view=lists' }) }, { key: 'lists', query: '' });
  assert.deepEqual({ ...keyOf({ 'text/uri-list': 'https://localhost/app/?view=map&tab=reach&header=0' }) },
    { key: 'map', query: 'tab=reach' }, 'the view\'s keys ride along; the shell\'s reading keys do not');
  assert.equal(keyOf({ 'text/uri-list': 'https://localhost/app/?view=program&program=surfacing&tab=files' })?.query,
    'program=surfacing&tab=files', 'a named program carries its tab');
  assert.deepEqual({ ...keyOf({ 'text/uri-list': 'https://localhost/app/?view=program' }) },
    { key: 'program', query: '' }, 'the program comparison docks without a name');
  for (const href of ['https://localhost/app/?view=lists#x=1',
                      'https://elsewhere.example/app/?view=lists', 'https://localhost/pages/branch.html'])
    assert.equal(keyOf({ 'text/uri-list': href }), null, href + ' does not dock');
});

test('a tab of a view\'s own strip docks the view as it stands and carries the tab to replay', () => {
  const { shell } = makeShell();
  shell._tabDrag = { key: 'map', query: 'tab=overview', replay: { strip: 0, label: 'Reach' } };
  const d = shell.dropDock(dropOf({ [shell.VIEW_DRAG]: 'map' }));
  assert.equal(d.key, 'map');
  assert.equal(d.replay.label, 'Reach');
  shell.dockZoneDrop({ dataTransfer: dropOf({ [shell.VIEW_DRAG]: 'map' }), preventDefault(){} }, 'side');
  assert.equal(shell.dock, 'map');
  assert.equal(shell.dockQuery, 'tab=overview');
  assert.deepEqual({ ...shell._dockReplay }, { strip: 0, label: 'Reach' }, 'held for the frame\'s load');
});

// The window of a docked frame, with a strip of tabs in each place named.
const strip = (slot, on = 'Files') => `<div data-slot="frame:${slot}">${[['Files', 'Files'], ['Reach', 'Reach <span class="badge">3</span>']]
  .map(([name, html]) => `<button role="tab" aria-selected="${name === on}">${html}</button>`).join('')}</div>`;
const frameOf = (html) => {
  const { window } = new JSDOM(`<main>${html}</main>`);
  // jsdom lays nothing out, so every element answers with one box.
  window.Element.prototype.getClientRects = () => [{}];
  return window;
};

test('the docked frame presses the replayed tab in the strip it was dragged from', async () => {
  const { shell } = makeShell();
  const window = frameOf(strip('tabs') + strip('subtabs'));
  const pressed = [];
  window.document.querySelectorAll('[role="tab"]').forEach((t, i) => t.addEventListener('click', () => pressed.push(i)));
  shell._dockReplay = { strip: 1, label: 'Reach' };
  await shell._dockRunReplay(window);
  assert.deepEqual(pressed, [3], 'Reach of the second strip, its badge left out of its name');
  assert.equal(shell._dockReplay, null, 'and only once');
});

test('?dock.<key>= carries the docked view\'s keys into the frame and back out of the address', () => {
  const { shell } = makeShell();
  shell.readDockParams(new URLSearchParams('dock=map&dock.tab=reach&dockat=side'));
  assert.equal(shell.dock, 'map');
  assert.equal(shell.dockQuery, 'tab=reach');
  assert.match(shell._dockSrc, /\?view=map&tab=reach&header=0&sidebar=0$/);
  const p = shell.deepLinkParams(new URLSearchParams('dock.list=old'));
  assert.equal(p.get('dock.tab'), 'reach');
  assert.equal(p.has('dock.list'), false, 'a stale dock key is cleared');
  shell.readDockParams(new URLSearchParams('dock=program'));
  assert.equal(shell.dock, 'program', 'the comparison opens without a program key');
  assert.equal(shell.dockQuery, '');
  shell.readDockParams(new URLSearchParams('dock=program&dock.program=surfacing'));
  assert.equal(shell.dock, 'program');
  assert.equal(shell.dockQuery, 'program=surfacing');
  shell.readDockParams(new URLSearchParams('dock=recent&dock.tab=x'));
  assert.equal(shell.dockQuery, '', 'a DOCKS row carries no keys');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).has('dock.tab'), false);
});

test('the frame\'s own moves re-address the dock without reloading it, and the header names the tab', async () => {
  const { shell, history } = makeShell(), stamped = [];
  shell.setDock('map', 'side', 'tab=overview');
  const src = shell._dockSrc;
  history.replaceState = (...a) => stamped.push(a[2]);
  shell.dockFrameMoved({ location: { search: '?view=map&tab=reach&header=0&sidebar=0' }, document: frameOf(strip('tabs', 'Reach') + strip('subtabs')).document });
  assert.equal(shell.dockQuery, 'tab=reach');
  assert.match(stamped.at(-1) || '', /dock\.tab=reach/, 'the page\'s address says the tab the frame moved to');
  assert.equal(shell._dockSrc, src, 'the iframe\'s src is untouched');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('dock.tab'), 'reach');
  shell.dockFrameMoved({ location: { search: '?view=app&app=x' } });
  assert.equal(shell.dock, 'map', 'a move to a view that cannot dock is not followed');
  await until(() => shell.dockTabLabel, 'the label of the tab selected in the frame');
  assert.equal(shell.dockLabel, 'Map \u00b7 Reach');
  shell.setDock('lists');
  assert.equal(shell.dockQuery, '', 'a new key opens bare');
  assert.equal(shell.dockTabLabel, '');
});

test('an app view docks in a frame when ?view= alone opens it', () => {
  const { shell } = makeShell();
  assert.equal(shell.dockDefOf('map')?.frame, true);
  assert.equal(shell.dockDefOf('map').title, 'Map', 'the header nav names it');
  for (const key of ['project', 'landing', 'app', 'nonesuch'])
    assert.equal(shell.dockDefOf(key), null, key + ' needs more than ?view= or is not a view');
  shell.setDock('map');
  assert.equal(shell.dock, 'map');
  assert.match(shell.dockFrameSrc, /\?view=map&header=0&sidebar=0$/);
  assert.equal(shell.dockLabel, 'Map', 'the header names the docked view, and nothing else');
});


test('a dock whose launcher was not there in time is mounted when it next opens', async () => {
  const { shell, doc } = makeShell(), mounts = [];
  let launcher = false;
  doc.querySelector = () => ({});
  Object.defineProperty(shell, 'dockDef', { value: { mount: () => launcher && mounts.push(1) } });
  shell.dock = 'recent';
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wait = shell._dockMount();
    for (let i = 0; i < 200; i++) { mock.timers.tick(50); await null; await null; await null; }
    await wait;
  } finally { mock.timers.reset(); }
  launcher = true;
  await shell._dockMount();
  assert.deepEqual([mounts.length, shell._dockMounted], [1, 'recent']);
});
