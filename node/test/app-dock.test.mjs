// The app's dock (app/index.html, DOCKS): a second view beside the primary
// one, addressed by ?dock=<key> so a link reproduces the pair. Executed through
// the shell harness, which has no DOM for the dock's body: these checks cover
// the address, the orientation, the menu row and the drop zones' reading of
// a drop. A headless screenshot of the app with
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

test('the long-press Dock row docks Recent, offers beside and below, and closes from its label or the pressed button', () => {
  const { shell } = makeShell();
  shell._dockRoom = true;
  const row = () => shell.menu.find(m => m.label === 'Dock' || m.label === 'Undock');
  const btn = (label) => row().buttons.find(b => b.label === label);
  assert.equal(shell.menu.filter(m => /Dock/i.test(m.label)).length, 1, 'one Dock row');
  assert.deepEqual(row().buttons.map(b => b.label).join(','), 'Dock beside,Dock below');
  row().run();
  assert.equal(shell.dock, 'recent', 'the label docks Recent');
  assert.equal(shell.dockAt, '', 'by the width rule');
  assert.equal(row().label, 'Undock');
  row().run();
  assert.equal(shell.dock, '');
  btn('Dock below').run();
  assert.equal(shell.dock, 'recent');
  assert.equal(shell.dockAt, 'below');
  assert.equal(btn('Dock below').pressed, true);
  assert.equal(btn('Dock beside').pressed, false);
  btn('Dock beside').run();
  assert.equal(shell.dockAt, 'side', 'the other button moves the open dock');
  assert.equal(shell.dock, 'recent');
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

test('a dock zone takes the page\'s own tab, and an app link naming only a dockable view', () => {
  const { shell } = makeShell();
  assert.equal(shell.dropDockKey(dropOf({ [shell.VIEW_DRAG]: 'map', 'text/uri-list': 'https://localhost/app/?view=map' })), 'map');
  assert.equal(shell.dropDockKey(dropOf({ 'text/uri-list': 'https://localhost/app/index.html?view=lists' })), 'lists');
  assert.equal(shell.dropDockKey(dropOf({ 'text/uri-list': 'https://localhost/app/?view=lists&header=0' })), 'lists',
    'the keys a docked frame sets itself are allowed');
  for (const href of ['https://localhost/app/?view=project', 'https://localhost/app/?view=lists&repo=a/b',
                      'https://localhost/app/?view=lists#x=1', 'https://elsewhere.example/app/?view=lists',
                      'https://localhost/pages/branch.html'])
    assert.equal(shell.dropDockKey(dropOf({ 'text/uri-list': href })), '', href + ' does not dock');
});

test('a drop a zone cannot dock is left for the window\'s drop', () => {
  const { shell } = makeShell();
  let prevented = false;
  const e = { dataTransfer: dropOf({ 'text/uri-list': 'https://elsewhere.example/' }), preventDefault: () => { prevented = true; } };
  shell.dockZoneDrop(e, 'side');
  assert.equal(prevented, false, 'unprevented, so wireAppDrop opens or stages it');
  assert.equal(shell.dock, '');
  e.dataTransfer = dropOf({ 'text/uri-list': 'https://localhost/app/?view=map' });
  shell.dockZoneDrop(e, 'below');
  assert.equal(prevented, true);
  assert.equal(shell.dock, 'map');
  assert.equal(shell.dockAt, 'below');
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
  assert.ok(shell.dockChoices.some(c => c.key === 'recent') && shell.dockChoices.some(c => c.key === 'map'));
  assert.equal(shell.dockMenuRow.label, 'Undock');
  assert.equal(shell.dockMenuRow.title, 'Close the Map dock');
});
