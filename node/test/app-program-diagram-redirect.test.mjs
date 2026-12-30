// The Background program's two diagram tabs are Map tabs, and a saved
// walkthrough cannot be edited: an address for either tab opens the Map tab
// that draws its diagram, with the picked box and any fragment kept
// (app/index.html, programDiagramRedirect).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell } from './shell.mjs';

const open = search => makeShell({ search }).shell.parseUrl();

for (const [tab, to, key] of [['gemini', 'lenovo', 'job'], ['session-flow', 'processes', 'lane']]) {
  test(`?view=program&program=background&tab=${tab} opens the Map's ${to} tab`, () => {
    const u = open(`?view=program&program=background&tab=${tab}`);
    assert.deepEqual([u.view, u.tab, u.program, u[key]], ['map', to, '', '']);
    const picked = open(`?view=program&program=background&tab=${tab}&item=topics`);
    assert.deepEqual([picked.view, picked.tab, picked[key], picked.item], ['map', to, 'topics', '']);
  });
}

test('the Map\'s Session processing address opens Processes with its pick kept', () => {
  for (const lane of ['', 'topics-told', 'topics']) {
    const u = open('?view=map&tab=session-processing' + (lane && '&lane=' + lane));
    assert.deepEqual([u.view, u.tab, u.lane], ['map', 'processes', lane]);
  }
});

test('the redirect reaches the Background program\'s diagram tabs and no other address', () => {
  assert.deepEqual([open('?view=program&program=background&tab=changes')].map(u => [u.view, u.program, u.tab]), [['program', 'background', 'changes']]);
  assert.equal(open('?view=program&program=sessions&tab=gemini').view, 'program');
  const sessions = open('?view=sessions&tab=gemini');
  assert.deepEqual([sessions.view, sessions.tab], ['sessions', 'gemini'], 'the Sessions view\'s own Gemini tab stays');
});

test('a pick rides its own Map tab\'s address and no other', async () => {
  const { shell } = makeShell({ search: '?view=map&tab=processes&lane=topics' });
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.mapCtx.lane, 'topics');
  assert.match(String(shell.deepLinkParams(new URLSearchParams())), /tab=processes&lane=topics/);
  shell.goMapItem('lenovo', 'step1');
  const p = shell.deepLinkParams(new URLSearchParams());
  assert.deepEqual([p.get('tab'), p.get('job'), p.get('lane')], ['lenovo', 'step1', null]);
});
