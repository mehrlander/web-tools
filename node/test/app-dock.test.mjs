// The app's dock (app/index.html, DOCKS): a second view beside the primary
// one, addressed by ?dock=<key> so a link reproduces the pair. Executed through
// the shell harness, which has no DOM for the dock's body: these checks cover
// the address (?dock.<key>= included), the orientation, the menu row, the
// drop zones' reading of a drop, and the frame's moves. A headless screenshot of the app with
// ?dock=recent (npm run shot) is the check on layout.

import test from 'node:test';
import assert from 'node:assert/strict';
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

test('the Dock row docks what is showing (Front where nothing else can dock), offers beside and below, and closes from its label or the pressed button', () => {
  const { shell } = makeShell();
  shell._dockRoom = true;
  const row = () => shell.menu.find(m => m.label === 'Dock' || m.label === 'Undock');
  const btn = (label) => row().buttons.find(b => b.label === label);
  assert.equal(shell.menu.filter(m => /Dock/i.test(m.label)).length, 1, 'one Dock row');
  assert.deepEqual(row().buttons.map(b => b.label).join(','), 'Dock beside,Dock below');
  row().run();
  assert.equal(shell.dock, 'front', 'on a view that cannot dock, the label docks Front');
  assert.equal(shell.dockAt, '', 'by the width rule');
  assert.equal(row().label, 'Undock');
  row().run();
  assert.equal(shell.dock, '');
  btn('Dock below').run();
  assert.equal(shell.dock, 'front');
  assert.equal(shell.dockAt, 'below');
  assert.equal(btn('Dock below').pressed, true);
  assert.equal(btn('Dock beside').pressed, false);
  btn('Dock beside').run();
  assert.equal(shell.dockAt, 'side', 'the other button moves the open dock');
  assert.equal(shell.dock, 'front');
  btn('Dock beside').run();
  assert.equal(shell.dock, '', 'the pressed button closes the dock');
  assert.equal(shell.dockAt, '', 'and closing clears the orientation');
});

test('under sm the Dock row offers below only, and a dock addressed beside shows below', () => {
  const { shell } = makeShell();
  shell._dockRoom = false;
  shell._dockWide = false;
  assert.equal(shell.dockMenuRow.buttons.map(b => b.label).join(','), 'Dock below');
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
    'program=surfacing&tab=files', 'a view whose `when` the keys meet docks');
  for (const href of ['https://localhost/app/?view=program', 'https://localhost/app/?view=lists#x=1',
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
  assert.equal(shell.dock, '', 'Program without its key does not dock');
  shell.readDockParams(new URLSearchParams('dock=program&dock.program=surfacing'));
  assert.equal(shell.dock, 'program');
  shell.readDockParams(new URLSearchParams('dock=recent&dock.tab=x'));
  assert.equal(shell.dockQuery, '', 'a DOCKS row carries no keys');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).has('dock.tab'), false);
});

test('the frame\'s own moves re-address the dock without reloading it, and the header names the tab', () => {
  const { shell } = makeShell();
  shell.setDock('map', 'side', 'tab=overview');
  const src = shell._dockSrc;
  shell.dockFrameMoved({ location: { search: '?view=map&tab=reach&header=0&sidebar=0' }, document: { querySelectorAll: () => [] } });
  assert.equal(shell.dockQuery, 'tab=reach');
  assert.equal(shell._dockSrc, src, 'the iframe\'s src is untouched');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('dock.tab'), 'reach');
  shell.dockFrameMoved({ location: { search: '?view=app&app=x' } });
  assert.equal(shell.dock, 'map', 'a move to a view that cannot dock is not followed');
  shell.dockTabLabel = 'Reach';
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
  assert.equal(shell.dockMenuRow.label, 'Undock');
  assert.equal(shell.dockMenuRow.title, 'Close the Map dock');
});

test('a dock opens on the floor panel\'s view, else the one it showed last, else Front, and never on the main view', () => {
  const { shell } = makeShell();
  let closed = 0;
  const fab = { bottom: 'new', bottomLast: 'new', closeFloor() { closed++; this.bottom = ''; } };
  shell._fabData = () => fab;
  shell.view = 'map';
  assert.equal(shell.dockTarget.key, 'recent', 'the floor panel up on New leads, docked as Recent (DOCK_OF_FLOOR)');
  shell.dockShowing('below');
  assert.equal(shell.dock, 'recent');
  assert.equal(shell.dockAt, 'below');
  assert.equal(closed, 1, 'and the panel goes down, having handed its view over');
  shell.setDock('');
  assert.equal(shell.dockTarget.key, 'recent', 'with the panel down, the view it showed last');
  shell.dockShowing();
  assert.equal(closed, 1, 'and there is no panel to put away');
  shell.setDock('');
  fab.bottom = 'console'; fab.bottomLast = 'console';
  assert.equal(shell.dockTarget.key, 'front', 'a floor view that cannot dock gives way to Front');
  fab.bottom = ''; fab.bottomLast = '';
  for (const view of ['map', 'docs', 'landing']) {
    shell.view = view;
    assert.equal(shell.dockTarget.key, 'front', 'never the main view (' + view + ')');
  }
});
