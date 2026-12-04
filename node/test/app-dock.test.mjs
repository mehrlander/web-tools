// The app's dock (app/index.html, DOCKS): a second view beside the primary
// one, addressed by ?dock=<key> so a link reproduces the pair. Executed through
// the shell harness, which has no DOM for the dock's body: these checks cover
// the address and the menu row, and the screenshot covers the layout.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell } from './shell.mjs';

test('?dock= rides every stamp, and ?dockpct= only off its default', () => {
  const { shell } = makeShell();
  assert.equal(shell.deepLinkParams(new URLSearchParams()).has('dock'), false, 'no dock, no key');
  shell.dock = 'recent';
  let p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('dock'), 'recent');
  assert.equal(p.has('dockpct'), false, 'the default size is not stamped');
  shell.dockPct = 50;
  p = shell.deepLinkParams(new URLSearchParams('dock=old&dockpct=22'));
  assert.equal(p.get('dockpct'), '50');
  shell.dock = '';
  p = shell.deepLinkParams(new URLSearchParams('dock=recent&dockpct=50'));
  assert.equal(p.has('dock') || p.has('dockpct'), false, 'closing the dock clears both keys');
});

test('the address restores only a dockable key, and a size within bounds', () => {
  const { shell } = makeShell();
  shell.readDockParams(new URLSearchParams('dock=recent&dockpct=55'));
  assert.equal(shell.dock, 'recent');
  assert.equal(shell.dockPct, 55);
  shell.readDockParams(new URLSearchParams('dock=nonesuch&dockpct=95'));
  assert.equal(shell.dock, '', 'an unknown key opens no dock');
  assert.equal(shell.dockPct, shell.DOCK_PCT, 'an out-of-range size falls to the default');
});

test('opening and closing the dock replaces the address rather than pushing one', () => {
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

test('the long-press menu row toggles the dock', () => {
  const { shell } = makeShell();
  const row = () => shell.menu.find(m => /dock/i.test(m.label));
  assert.equal(row().label, 'Dock Recent beside the view');
  row().run();
  assert.equal(shell.dock, 'recent');
  assert.equal(row().label, 'Close the Recent dock');
  row().run();
  assert.equal(shell.dock, '');
});
