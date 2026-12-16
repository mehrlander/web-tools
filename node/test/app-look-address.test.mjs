// A walkthrough opened at an app view's address (lib/kits/look.js inside
// app/index.html). Two things the shell has to get right for the walkthrough
// to find its anchors at all.
//
// The ADDRESS has to open the view. The failing link, from the owner's iPhone
// on 2026-12-10, was ?app=budget-drs&view=session&tab=bills#look=261210-ai1n67:
// view=session was read as the shell's own view, which does not exist, and the
// app opened the Overview, so no anchor of budget-drs was on screen to find.
//
// The WALKTHROUGH'S KEYS have to stay the address's. Handed to the view as its
// query, stop= changed the frame's src at every step and reloaded the framed
// page; dropped from the fragment when the view rewrote it, a reload lost the
// walkthrough's place.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeShell } from './shell.mjs';

const urlParams = readFileSync(path.join(repoRoot, 'lib/kits/url-params.js'), 'utf8');
const LOOK_KIT = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');

function shellAt(search, hash = '') {
  const h = makeShell({ search, browserStore: { repo: '' } });
  new Function('window', urlParams)(h.win);
  h.location.search = search;
  h.location.hash = hash;
  return h;
}

test('?app= with the view\'s keys in the query opens the app view, and the keys ride to it', () => {
  const { shell: app } = shellAt('?app=budget-drs&view=session&tab=bills', '#look=261210-ai1n67');
  const u = app.parseUrl();
  assert.equal(u.view, 'app', 'the app view, not a shell view named session');
  assert.equal(u.app, 'budget-drs');
  assert.equal(u.on, 'view=session&tab=bills', 'the view\'s own keys become its ?on= fallback');
  assert.equal(app.subjectParamsFor(u), 'view=session&tab=bills',
    'and reach the view, since the fragment holds only the walkthrough');
});

test('the fragment still wins over keys in the query, and a bare ?app= carries none', () => {
  const { shell: app } = shellAt('?app=budget-drs&view=session', '#view=requests&look=x');
  assert.equal(app.subjectParamsFor(app.parseUrl()), 'view=requests');
  const bare = shellAt('?app=budget-drs').shell;
  assert.equal(bare.parseUrl().on, '');
  assert.equal(bare.parseUrl().view, 'app');
});

test('the browsed ref and the app route\'s own keys stay the shell\'s', () => {
  const { shell: app } = shellAt('?app=budget-drs&ref=dev&appLabel=Budget&tab=bills');
  assert.equal(app.parseUrl().on, 'tab=bills');
});

test('an address without ?app= is read as before', () => {
  const { shell: app } = shellAt('?view=sessions&tab=local');
  const u = app.parseUrl();
  assert.equal(u.view, 'sessions');
  assert.equal(u.on, '');
});

test('the shell\'s look keys are the kit\'s, and stop=', () => {
  const { shell: app } = shellAt('');
  const kit = LOOK_KIT.match(/const KEYS = \[([^\]]*)\]/);
  assert.ok(kit, 'look.js KEYS not found');
  const keys = kit[1].split(',').map(k => k.trim().replace(/'/g, ''));
  assert.deepEqual([...app.LOOK_FRAGMENT_KEYS].sort(), [...keys, 'stop'].sort());
});

test('a walkthrough\'s keys never reach the view as its query', () => {
  const { shell: app } = shellAt('?app=budget-drs', '#view=session&look=261210-ai1n67&stop=3&stage=x');
  assert.equal(app.subjectParamsFor(app.parseUrl()), 'view=session');
});

test('switching app views keeps the walkthrough\'s keys in the fragment', () => {
  const { shell: app, location: loc } = shellAt('');
  app.syncUrl = () => {};
  loc.hash = '#old=1&look=261210-ai1n67&stop=2&stage=x';
  app.goAppView({ key: 'me/home:b.html', repo: 'me/home', path: 'b.html', query: 'view=session' });
  assert.equal(app._nextHash, '#look=261210-ai1n67&stop=2&stage=x&view=session');
});

test('the view writing its route keeps the walkthrough\'s keys in the fragment', () => {
  const { shell: app, location: loc, history: hist, win } = shellAt('?app=budget-drs');
  let wrote = '';
  hist.replaceState = (s, t, u) => { wrote = u; };
  hist.pushState = (s, t, u) => { wrote = u; };
  app.view = 'app';
  app.appView = { key: 'k', repo: 'me/budget', path: 'app.html', query: '' };
  loc.hash = '#view=session&look=261210-ai1n67&stop=4';
  win.__tossSubjectRoute = { search: '?view=session&tab=bills', push: false };
  app.onSubjectRoute();
  assert.equal(wrote, '/app/index.html?app=budget-drs#look=261210-ai1n67&stop=4&view=session&tab=bills');
});

test('a frame is never handed a walkthrough\'s keys, whoever built the view\'s query', () => {
  const { shell: app } = shellAt('');
  const at = app.appViewAddress({ repo: 'me/budget', path: 'app.html', query: 'view=session&look=261210-ai1n67&stop=2&tab=bills' },
    { hub: 'mehrlander/web-tools' });
  assert.equal(at, '../pages/toss-render.html#gh=me/budget:app.html?view=session&tab=bills');
  const src = app.appViewAddress.toString();
  const inline = src.match(/const LOOK = \[([^\]]*)\]/);
  assert.ok(inline, 'the inline list was not found');
  assert.deepEqual(inline[1].split(',').map(k => k.trim().replace(/'/g, '')).sort(), [...app.LOOK_FRAGMENT_KEYS].sort(),
    'the inline list is LOOK_FRAGMENT_KEYS');
});
