// The app's swipe carousel: the two lists that have to agree.
//
// A dashboard view is swipeable only if its container carries data-pane, since
// that attribute is what the pager's element lookup keys on. estateNav is the
// other list, the ordered set of stops the gesture walks. They drifted: the
// lookup answered 'estate' and 'stage' alone while the nav had already grown
// Tools, Map, and Proposals, so a swipe could page INTO one of those (the
// commit runs the tab's own go()) and then found no pane and no-op'd. The
// carousel was a one-way trip, and nothing reported it, because a pane lookup
// that returns null is also the correct answer on a repo view.
//
// So this asserts the join rather than either side: for every nav stop, the
// pane key the shell computes exists in the markup. The shell's app() lives
// inline in app/index.html, hence the shell.mjs harness.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { page, makeShell } from './shell.mjs';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

// The estate component's source, for the pill-row join below. Read as text for
// the same reason the shell is: the markup is a template string inside it, so
// the two lists this checks are both literals in one file.
const estateSrc = readFileSync(
  path.join(repoRoot, 'lib/alpineComponents/estate.js'), 'utf8');

// The estate's sub-views share one container, so they all name it; every other
// stop names itself.
const ESTATE_VIEWS = ['branches', 'lists', 'stage'];

// Literal attributes only: the pager's own lookup builds the selector from a
// template, and matching that string back would be circular.
const paneKeys = (src = page) =>
  new Set([...src.matchAll(/data-pane="([a-z][a-z-]*)"/g)].map(m => m[1]));

test('every estateNav stop resolves to a pane that exists in the markup', () => {
  const { shell } = makeShell();
  const panes = paneKeys();
  const nav = shell.estateNav;
  assert.ok(nav.length >= 6, 'the nav carries the dashboard set');
  for (const v of nav) {
    shell.view = v.view;
    const key = shell._paneKey;
    assert.ok(panes.has(key),
      `nav stop "${v.view}" wants data-pane="${key}", which no element carries`);
  }
});

test('the estate sub-views all resolve to the one estate pane', () => {
  const { shell } = makeShell();
  for (const view of ESTATE_VIEWS) {
    shell.view = view;
    assert.equal(shell._paneKey, 'estate', view);
  }
});

test('a repo view is not a carousel stop', () => {
  const { shell } = makeShell();
  const panes = paneKeys();
  for (const view of ['landing', 'files', 'config', 'atlas', 'app', 'public']) {
    shell.view = view;
    assert.equal(panes.has(shell._paneKey), false,
      `${view} must not carry a pane: an iframe or repo view owns its own gestures`);
  }
});

// The same drift one level down, and it fails more quietly still. A tab in
// Activity's row names the shell method that opens its pane (PANES, estate.js).
// A name the shell does not have is a dead tab: it renders and its tap does
// nothing.
const PANES = new Function(estateSrc.match(/const TALL = .*;/)[0] + estateSrc.match(/const PANES = \[\n[\s\S]*?\n    \];/)[0] + 'return PANES;')();

test('every Activity tab opens its own pane', () => {
  assert.ok(PANES.length > 6);
  assert.equal(new Set(PANES.map((p) => p.key)).size, PANES.length);
  for (const { key, go, args = [] } of PANES) {
    const { shell } = makeShell();
    shell.view = 'repos';
    shell.syncUrl = () => {}; shell.checkCache = () => {}; shell.hasToken = () => false;
    assert.equal(typeof shell[go], 'function', `${key} calls shell.${go}(), which the shell does not define`);
    shell[go](...args);
    assert.equal(shell.view, key, `shell.${go}() did not open the ${key} pane`);
  }
});

test('no pane is declared that the nav cannot reach', () => {
  const { shell } = makeShell();
  shell.waitingCount = 1;
  // A nav entry reaches every view it declares, not just its primary one:
  // `views` is what navOn() highlights on, so it is what "reachable" means.
  // Activity has covered three sub-views this way for a while; Surfaces now
  // covers two (the shelf and the working surface), and the second of those
  // owns a pane, which is what made the narrower walk here start lying.
  const reachable = new Set(shell.estateNav.flatMap(v => (v.views || [v.view]).map(view => {
    shell.view = view;
    return shell._paneKey;
  })));
  for (const key of paneKeys()) {
    assert.ok(reachable.has(key), `data-pane="${key}" is unreachable from estateNav`);
  }
});

// ── The Activity group's front door ──────────────────────────────────────
// The group opens on Inquiries. Every deep link into the Branches pane (a
// branch-detail event, a repo's abandoned set, the branch-count badge) still
// goes there.
test('the Activity nav and the signed-in front door both open Inquiries', () => {
  const { shell } = makeShell();
  const activity = shell.estateNav.find(v => v.label === 'Activity');
  assert.ok(activity, 'the Activity stop is still in the nav');
  assert.equal(activity.view, 'inquiries', 'its identity is the pane it opens');
  assert.ok(activity.views.includes('branches'),
    'and Branches still keeps the stop lit, so the group is one stop');

  activity.go();
  assert.equal(shell.view, 'inquiries', 'tapping Activity lands on Inquiries');

  shell.view = 'map';
  shell.hasToken = () => true;
  shell.goDashboard();
  assert.equal(shell.view, 'inquiries', 'and so does the signed-in front door');

  shell.view = 'inquiries';
  shell.hasToken = () => false;
  shell.goDashboard();
  // The Repos grid is the Map's Estate › Repos subview since 2026-12-16.
  assert.equal(shell.view, 'map', 'a signed-out viewer still lands on the Repos grid');
  assert.equal(shell.mapTab, 'estate', 'in Map › Estate › Repos');
  assert.equal(shell.estateSeen, true, 'with the estate it reads mounted');
});

// The pane draws session rows AND a branch tile under each, so arriving on it
// with a cold branch cache would draw current sessions over stale branches.
test('arriving at Sessions checks both caches it renders', () => {
  const { shell } = makeShell();
  const called = [];
  shell.hasToken = () => true;
  shell.syncUrl = () => {};
  shell.checkCache = (key) => { called.push(key); return Promise.resolve(null); };
  shell.goSessions();
  assert.equal(shell.view, 'sessions');
  assert.deepEqual(called.sort(), ['activity', 'sessions']);
});

// ── The Activity entry's badge ───────────────────────────────────────────
test('the badge of open calls is not zero when they did not read', async () => {
  const { shell, win } = makeShell();
  shell.hasToken = () => true;
  win.GH = {};
  const open = [{ id: 'a', open: true }, { id: 'b', open: false }];
  const kit = { window: { GH: { FRESH: {} } } };
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/user-calls.js'), 'utf8'))(kit.window);
  const badge = async (list) => {
    win.UserCalls = { ...kit.window.UserCalls, list };
    await shell.loadWaitingCount();
    const v = shell.estateNav.find((x) => x.label === 'Activity');
    return [v.badge, v.badgeTip];
  };
  assert.deepEqual(await badge(async () => open), [1, '']);
  assert.deepEqual(await badge(async () => Object.assign([...open], { unread: [{ id: 'c' }] })), ['1+', 'Not every user call could be read']);
  assert.deepEqual(await badge(async () => { throw new Error('403'); }), ['?', 'Not every user call could be read']);
  assert.deepEqual(await badge(async () => []), [0, '']);
});

test('a component in <main> is mounted on the first visit to its view, not at the start', () => {
  const doc = new (makeWindow().window.DOMParser)().parseFromString(page, 'text/html');
  assert.deepEqual([...doc.querySelectorAll('main [x-data]')].map((el) => el.getAttribute('x-data')), [],
    'put it in <template x-if="...Seen">: it runs and draws on every start otherwise');
});

test('a Context tab opened by its address leaves the Documents list unread until it is opened', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  for (const tab of ['glossary', 'sources', 'default']) {
    shell.goDocs(tab);
    assert.deepEqual([shell.docsSeen, shell.docsListSeen], [true, false], tab);
  }
  shell.goDocs();
  assert.equal(shell.docsListSeen, false, 'the header button keeps the tab in view');
  shell.goDocs('list');
  assert.equal(shell.docsListSeen, true);
});

// ── What the page does ahead of the view, and after it ───────────────────
test('the crawl files a view draws from are asked for before it is built, and none signed out', async () => {
  for (const [search, token, files] of [['?view=sessions', 'tkn', ['configs', 'sessions', 'activity']], ['?view=branches', 'tkn', ['configs', 'activity']],
    ['?view=repos', 'tkn', ['configs']], ['', 'tkn', ['configs']], ['?view=sessions', '', []]]) {
    const { readAhead, win } = makeShell({ search });
    const asked = [];
    win.GH = fakeGH().GH;
    win.GH.token = () => token;
    win.StateFiles = { read: async (gh, file) => { asked.push(gh.repo + ' ' + file); } };
    readAhead();
    await until(() => asked.length >= files.length, 'the files of ' + search);
    assert.deepEqual(asked, files.map((k) => 'mehrlander/web-tools-private state/' + k + '.json'), search + ' ' + token);
  }
});

test('what the reader did not come for waits for the first row of a view that has rows, and for no other view', async () => {
  let row = null;
  const { shell, doc } = makeShell();
  doc.querySelector = (sel) => (sel === 'main [data-part="item"]' ? row : null);
  let up = false;
  const waits = shell._awaitRows('sessions').then(() => { up = true; });
  // own way: that nothing happens, over the real wait
  await tick(4);
  assert.equal(up, false, 'no row is drawn');
  row = { checkVisibility: () => true };
  await waits;
  row = null;
  assert.equal(await shell._awaitRows('map'), true, 'a view with none is not waited for');
});
