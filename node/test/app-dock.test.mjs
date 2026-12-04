// The app's dock (app/index.html, DOCKS): a second view beside the primary
// one, addressed by ?dock=<key> so a link reproduces the pair. Executed through
// the shell harness, which has no DOM for the dock's body: these checks cover
// the address and the menu row. A headless screenshot of the app with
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

test('the long-press menu row for Recent opens and closes the dock', () => {
  const { shell } = makeShell();
  const row = () => shell.menu.find(m => /Recent/.test(m.label));
  assert.equal(row().label, 'Dock Recent beside the view');
  row().run();
  assert.equal(shell.dock, 'recent');
  assert.equal(row().label, 'Close the Recent dock');
  row().run();
  assert.equal(shell.dock, '');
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
  assert.equal(shell.menu.find(m => /Map/.test(m.label))?.label, 'Close the Map dock');
});
