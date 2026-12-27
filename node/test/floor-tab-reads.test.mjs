// The floor panel's tabs over a GitHub that fails or is slow: a read that
// fails is said on the page and not shown as an empty list, and an answer that
// comes after the reader has moved on leaves what is shown as it is. The page
// of a file and New have the same in floor-page-reads.test.mjs and
// floor-new-reads.test.mjs, the Prompts, Questions and Stage pages' failures
// are in their own files, and an unread list in a search in
// fab-search-page.test.mjs.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, readerSees, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { fakeGH, blobSha } from './fake-gh.mjs';
import { later } from './lists-github.mjs';

const { window } = makeWindow({ url: 'https://mehrlander.github.io/web-tools/app/' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/watch-feed.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
  'lib/kits/lists.js', 'lib/kits/user-calls.js', 'lib/kits/panel-tip.js', 'lib/kits/search-groups.js', 'lib/kits/file-index.js',
  'lib/kits/session-index.js', 'lib/kits/content-index.js', ...STATE_FILES, 'lib/kits/estate-search.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
  ...['prompts', 'finds', 'questions', 'standing'].map((k) => `lib/alpineComponents/floor-${k}.js`),
]);
Alpine.store('browser', { stage: [], gh: null });
const list = (id, text) => ({ items: [{ id, text, session: 'aaaaaaaa', created_at: '2026-12-20T10:00:00Z', hits: [] }] });
const FILES = {
  'lists/finds.json': list('f1', 'A find'), 'lists/questions.json': list('q1', 'A question?'), 'lists/prompts.json': list('p1', 'A prompt'),
  'state/sessions.json': { rows: [{ id: 'aaaaaaaa', spawned: [['session_1', '🎼 Bach', ['program-session'], '2026-12-01']] }] },
  '.web-tools.json': {},
};
let host, d, done, gh;
beforeEach(async () => {
  window.localStorage.clear(); forgetFiles(window);
  window.__note = () => {};
  // The folder of lists, as a later read of one asks for it.
  gh = fakeGH({ files: { ...FILES }, answers: { 'git/trees/main:lists': () => ({ tree: Object.keys(FILES).filter((p) => p.startsWith('lists/'))
    .map((p) => ({ path: p.slice(6), type: 'blob', sha: blobSha(FILES[p]) })) }) } });
  window.GH = gh.GH;
  ({ el: host, data: d, done } = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>'));
  d._savedToken = () => 'token';
});
afterEach(() => { done(); Alpine.store('browser').stage = []; for (const k of ['StageIntake', 'StageLink', '__app']) delete window[k]; });
const says = (sel, re) => until(() => { const el = host.querySelector(sel); return el && re.test(readerSees(el)); }, re + ' in ' + sel);
// The frame after a change: Alpine shows and hides a frame late, and jsdom would
// run a hide and a show due in one frame out of order.
const drawn = () => new Promise((r) => window.requestAnimationFrame(() => setTimeout(r)));
// A file that answers when told to.
const slow = (path, answer) => { const gate = later(); gh.files[path] = async () => { await gate.wait; return answer ?? FILES[path]; }; return gate.go; };

test('a Finds or Sessions list that does not read says so, and shows once it does', async () => {
  for (const [tab, path, page, why, row] of [
    ['finds', 'lists/finds.json', '[data-fab-floor-list="finds"]', /Could not read the finds: GitHub had a fault of its own \(500\)/, 'A find'],
    ['standing', 'state/sessions.json', '[data-fab-floor-standing]', /Could not read the session index: GitHub had a fault of its own \(500\)/, 'Bach'],
  ]) {
    gh.files[path] = 500; window.localStorage.clear(); forgetFiles(window);   // so it is read as on a first visit
    d.openFloor(tab);
    await says(page, why);
    assert.doesNotMatch(readerSees(host.querySelector(page)), /No find is logged|No session is standing/);
    gh.files[path] = FILES[path];
    d.floorRefresh();
    await says(page, new RegExp(row));
  }
});

test('a list still being read when the reader picks another says nothing there, and is drawn when they come back', async () => {
  for (const [tab, path, row] of [['finds', 'lists/finds.json', 'A find'], ['prompts', 'lists/prompts.json', 'A prompt']]) {
    window.localStorage.clear();   // so the list is read as on a first visit
    const go = slow(path);
    d.openFloor(tab);
    await until(() => gh.reads.some((r) => r.endsWith(path)), 'the read');
    d.openFloor('questions');
    await says('[data-fab-floor-list="questions"]', /A question\?/);
    const shown = host.querySelector('[data-fab-question]');
    go();
    await until(() => !d.floorParts[tab].busy(), 'the late answer');
    assert.equal(d.floorShown, 'questions');
    assert.equal(host.querySelector('[data-fab-question]'), shown);
    d.openFloor(tab);
    await says(`[data-fab-floor-list="${tab}"]`, new RegExp(row));
    assert.equal(gh.reads.filter((r) => r.endsWith(path)).length, 1, 'read once');
  }
});

test('a refresh that fails after the reader picked another list is not said over that one', async () => {
  d.openFloor('questions');
  await says('[data-fab-floor-list="questions"]', /A question\?/);
  d.openFloor('finds');
  await says('[data-fab-floor-list="finds"]', /A find/);
  const gate = later();
  gh.answers['git/trees/main:lists'] = async () => { await gate.wait; return 500; };
  d.floorRefresh();
  await until(() => d.floorParts.finds.busy(), 'the refresh');
  d.openFloor('questions');
  gate.go();
  await until(() => /Could not refresh/.test(d.floorParts.finds.note()), 'the failure');
  assert.equal(d.floorNote, '');
  await drawn();
  assert.equal(readerSees(host.querySelector('[data-fab-floor-note]')), '', 'no reason over the questions');
  d.openFloor('finds');
  await says('[data-fab-floor-note]', /Could not refresh: GitHub had a fault of its own \(500\)/);
});

const tree = (...paths) => ({ tree: paths.map((path) => ({ path, type: 'blob', size: 1 })) });
const hits = () => [...host.querySelectorAll('[data-fab-search-hit]')].map((el) => el.dataset.path || el.dataset.key);

test('a folder, a word and a session search that do not read say why, and not that nothing was found', async () => {
  gh.answers['git/trees/**'] = 500;
  await d.floorSearchOpen({ repo: 'me/gone' });
  await says('[data-fab-search-note]', /^Could not search: .*500/);
  gh.files['state/sessions.json'] = 403;
  await d.floorSearchOpen({ q: 'floor', group: 'sessions' });
  await says('[data-fab-search-note]', /^Could not search: .*403/);
  assert.equal(readerSees(host.querySelector('[data-fab-search-empty]')), '');
  gh.files['state/file-index.json'] = gh.files['state/content-index.json'] = 500;
  await d.floorSearchOpen({ q: 'floor', repo: 'me/words' });
  await says('[data-fab-search-note]', /could not/i);
});

test('a folder or a search that answers after the next one was asked is not drawn over it', async () => {
  const folder = later();
  gh.answers['/repos/me/a/git/trees/**'] = async () => { await folder.wait; return tree('of-a.md'); };
  gh.answers['/repos/me/b/git/trees/**'] = tree('of-b.md');
  const first = d.floorSearchOpen({ repo: 'me/a' });
  await until(() => gh.requests.some((r) => r.repo === 'me/a'), 'the first folder');
  await d.floorSearchOpen({ repo: 'me/b' });
  await until(() => hits().join() === 'of-b.md', 'the second folder');
  folder.go(); await first; await drawn();
  assert.deepEqual([hits(), d.floorSearchSpec.repo], [['of-b.md'], 'me/b']);

  gh.answers['contents/lists'] = 404;
  for (const p of ['lists/to-do.json', 'lists/jot.json', 'lists/pin.json', 'lists/snag.json', 'lists/ping.json', 'lists/note.json']) gh.files[p] ??= { items: [] };
  const go = slow('lists/snag.json', { items: [{ id: 's1', text: 'a snag of the floor' }] });
  const search = d.floorSearchOpen({ q: 'floor', group: 'lists' });
  await until(() => gh.reads.some((r) => r.endsWith('lists/snag.json')), 'the lists');
  await d.floorSearchOpen({ repo: 'me/b', group: 'files' });
  await until(() => hits().join() === 'of-b.md', 'the folder');
  go(); await search; await drawn();
  assert.deepEqual([hits(), d.floorSearchSpec.group], [['of-b.md'], 'files']);
});

test('a staged file read after another was opened does not take its place', async () => {
  const NOTE = { local: true, id: 1, name: 'notes.md', isText: true, text: 'my note', size: 7 }, REF = { repo: 'me/a', ref: '', path: 'a.md' };
  Object.assign(window, { __app: { goStage() {} }, StageLink: { fmtItem: (it) => it.path || it.name },
    StageIntake: { keyOf: (it) => it.local ? 'local:' + it.id : it.repo + ':' + it.path } });
  const go = slow('a.md', 'the file');
  Alpine.store('browser').stage = [NOTE, REF];
  d.showStaged([REF]);
  await until(() => gh.reads.length, 'the read');
  d.stageToggle(d.floorStaged.find((r) => r.key === 'local:1'));
  await says('[data-fab-staged-text]', /^my note$/);
  go();
  await until(() => d.stageTexts['me/a:a.md'], 'the late text');
  await drawn();
  assert.equal(readerSees(host.querySelector('[data-fab-staged-text]')), 'my note');
});

test('a staged file that fails to read after another was opened leaves the open one without its error', async () => {
  const NOTE = { local: true, id: 1, name: 'notes.md', isText: true, text: 'my note', size: 7 }, REF = { repo: 'me/a', ref: '', path: 'b.md' };
  Object.assign(window, { __app: { goStage() {} }, StageLink: { fmtItem: (it) => it.path || it.name },
    StageIntake: { keyOf: (it) => it.local ? 'local:' + it.id : it.repo + ':' + it.path } });
  const go = slow('b.md', 500);
  Alpine.store('browser').stage = [NOTE, REF];
  d.showStaged([REF]);
  await until(() => gh.reads.length, 'the read');
  const shown = d._stageShow(d.floorStaged.find((r) => r.key === 'me/a:b.md'));
  d.stageToggle(d.floorStaged.find((r) => r.key === 'local:1'));
  go();
  await shown;
  assert.equal(d.stageErr, '');
});
