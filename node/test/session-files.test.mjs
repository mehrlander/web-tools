// alpineComponents/session-brief.js — the Files tab as a list over a strip of
// file cards (house style rule 11, kits/linked-swiper.js; owner, 2026-11-17).
//
// What is pinned: rows group by checkout and branch, the files the session
// reached most often leading; a file its branch changed carries the change's line counts and its card is the
// branch page's card (fileReview) on that change; a file only read, changed
// and not in the branch's change, or kept in a scratchpad, says which; and the
// card's door opens that branch's changed files full screen at it.
//
// Over the real list kits in jsdom. The branch's compare is a stand-in for
// BranchBrief.readBrief, and fileReview is a stand-in that records what it
// was handed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const record = {
  schema: 13, short: 'ab12cd34', day: '2026-10-01', prompts: [], replies: [],
  repos: [{ name: 'web-tools', branch: 'claude/x' }],
  files: { 'web-tools/lib/a.js': { edit: 3 }, 'web-tools/docs/b.md': { read: 5 }, 'web-tools/lib/c.js': { write: 3 },
           'scratchpad/notes.txt': { write: 1 }, 'web-tools/lib/z.js': { edit: 1 } },
};
const { window, problems } = makeWindow({ html: '<html><body><div id="f" x-data="sessionBrief(window.__f)"></div></body></html>' });
window.claudeMark = { svg: () => '<svg></svg>' };
window.gh = { load: async () => {} };
window.readAloud = {}; window.TitleTip = {}; window.ClosingState = {};
window.chatRender = { ready: async () => {} };
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
fakeLayout(window);
window.GH = fakeGH().GH;window.TOKEN = 't';
// The branch's change against main: a.js changed, c.js written but not in it.
window.BranchBrief = { readBrief: async (gh, o) => ({ compare: { merge_base_commit: { sha: 'base1' },
  files: [{ filename: 'lib/a.js', status: 'modified', additions: 4, deletions: 1, patch: '@@ -1 +1 @@\n-old\n+new' },
          { filename: 'lib/z.js', status: 'added', additions: 2, deletions: 0, patch: '+z' }] } }) };
const reviews = [];
const decks = [];
window.fileDeck = { open: (o) => decks.push(o) };
window.__f = { record, repo: 'me/private', framed: true, lent: true, pane: 'files' };
window.document.addEventListener('alpine:init', () => window.Alpine.data('fileReview', (o) => ({ init() { reviews.push(o); } })));
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/assistant-mark.js', 'lib/kits/session-render.js',
  'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/alpine-bundle.js', 'lib/kits/session-record.js', 'lib/alpineComponents/session-brief.js']);
const el = window.document.getElementById('f');
const d = Alpine.$data(el);
const rows = () => [...el.querySelectorAll('[data-file-list] [data-file]')];
await until(() => d.diffsState === 'read' && rows().length === 5);
await tick(6);

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('rows group by checkout and branch, the files reached most often first, and a changed file carries its line counts', () => {
  assert.deepEqual(rows().map((r) => r.getAttribute('data-file')),
    ['web-tools/docs/b.md', 'web-tools/lib/a.js', 'web-tools/lib/c.js', 'web-tools/lib/z.js', 'scratchpad/notes.txt']);
  const heads = [...el.querySelectorAll('[data-file-list] .sticky')].map((h) => h.textContent);
  assert.equal(heads.length, 2);
  assert.match(heads[0], /^web-tools · /);
  assert.doesNotMatch(rows()[0].textContent, /\+\d/, 'a file only read has none');
  assert.match(rows()[1].textContent, /\+4\s*−1/, 'the change\'s counts');
});

test('a changed file\'s card is the branch page\'s card, on the branch\'s change', async () => {
  await until(() => reviews.length);
  const r = reviews.find((x) => x.path === 'lib/a.js');
  assert.ok(r, 'fileReview mounted for the changed file');
  assert.deepEqual([r.repo, r.ref, r.base, r.status, r.additions, r.deletions, r.open, r.bare],
    ['me/web-tools', 'claude/x', 'base1', 'modified', 4, 1, true, true]);
  assert.match(r.patch, /\+new/);
});

test('a file only read, changed off the branch, or in a scratchpad says which', async () => {
  // The strip draws the picked card and its neighbours, each with its own icon.
  const notes = () => Object.fromEntries([...el.querySelectorAll('[data-file-note]')].map((n) => [n.querySelector('i').className.split(' ')[1], n.querySelector('p').textContent]));
  d._fileSwiper.pick('web-tools/docs/b.md');
  await until(() => notes()['ph-eye'], 'the note on the file read');
  assert.equal(notes()['ph-eye'], 'Read, not changed.');
  d._fileSwiper.pick('web-tools/lib/c.js');
  await until(() => notes()['ph-pencil-simple'], 'the note on the file written');
  assert.equal(notes()['ph-pencil-simple'], "Changed by the session and not in its branch's change against main.");
  d._fileSwiper.pick('scratchpad/notes.txt');
  await until(() => notes()['ph-archive'], 'the note on the scratchpad file');
  assert.match(notes()['ph-archive'], /scratchpad/);});

test('the door opens the branch\'s changed files full screen at the file', async () => {
  d._fileSwiper.pick('web-tools/lib/a.js');
  await tick(6);
  decks.length = 0;
  el.querySelector('[data-file-strip] [data-swipe-cards]').click();
  await until(() => decks.length);
  assert.equal(decks[0].repo, 'me/web-tools');
  assert.deepEqual(JSON.parse(JSON.stringify(decks[0].files.map((f) => f.path))), ['lib/a.js', 'lib/z.js']);
  assert.equal(decks[0].start, 0);
});

test('the door opens the deck at the picked file, not the first', async () => {
  d._fileSwiper.pick('web-tools/lib/z.js');
  await tick(6);
  decks.length = 0;
  el.querySelector('[data-file-strip] [data-swipe-cards]').click();
  await until(() => decks.length);
  assert.deepEqual(JSON.parse(JSON.stringify(decks[0].files.map((f) => f.path))), ['lib/a.js', 'lib/z.js']);
  assert.equal(decks[0].start, 1);
});
