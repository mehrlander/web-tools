// alpineComponents/branch-brief.js — the branch page's Notes section: the
// notes about the branch, its files and its PRs, read from the registry's
// notes store, and a note added there addressed to the branch. What breaks
// without it: another branch's notes shown here, a PR's notes missing, or the
// section drawn for a reader who cannot reach the registry.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REG = 'me/registry';
const NOTES = REG + ':notes/notes.jsonl';
const seed = [
  { id: 'n1', at: '2026-09-01T00:00:00Z', author: 'claude/x', about: 'me/tools@feat/a', text: 'on the branch' },
  { id: 'n2', at: '2026-09-02T00:00:00Z', author: 'me', about: 'me/tools@feat/a:lib/x.js', text: 'on a file' },
  { id: 'n3', at: '2026-09-03T00:00:00Z', author: 'me', about: 'me/tools#443', text: 'on the PR' },
  { id: 'n4', at: '2026-09-04T00:00:00Z', author: 'me', about: 'note:n1', text: 'a reply' },
  { id: 'n5', at: '2026-09-05T00:00:00Z', author: 'me', about: 'me/tools@feat/ab', text: 'another branch' },
  { id: 'n6', at: '2026-09-06T00:00:00Z', author: 'me', about: 'me/tools#9', text: 'another PR' },
  { id: 'n7', at: '2026-09-07T00:00:00Z', author: 'me', about: 'me/tools#444', text: 'on the closed PR' },
];
const lines = (notes) => notes.map(n => JSON.stringify(n) + '\n').join('');
const pr = (number, state) => ({ number, title: 'PR ' + number, state, body: '', head: { ref: 'feat/a' } });

const { window } = makeWindow();
const gh = fakeGH({
  files: { [NOTES]: lines(seed) },
  answers: {
    '/user': { login: 'me' },
    'compare/**': { ahead_by: 1, behind_by: 0, total_commits: 1, commits: [], files: [] },
    pulls: [pr(443, 'open'), pr(444, 'closed')],
    commits: [],
  },
});
window.GH = gh.GH;
window.__app = { REGISTRY_REPO: REG };
await startAlpine(window, ['lib/kits/branch-status.js', 'lib/kits/branch-brief.js', 'lib/kits/notes.js',
  'lib/alpine-bundle.js', 'lib/alpineComponents/file-review.js', 'lib/alpineComponents/branch-brief.js'], { plugins: ['collapse'] });

const open = async () => {
  const m = await mount(window, 'branchBrief', { props: { repo: 'me/tools', base: 'main', branch: 'feat/a', framed: true,
    facts: { ahead: 1, behind: 0, sessions: [] } } });
  await until(() => !m.data.loading && m.data.brief.prs.length === 2, 'the brief');
  return m;
};

test('without a token there is no Notes section', async () => {
  window.TOKEN = '';
  const { data: d, el, done } = await open();
  assert.equal(d.notesOn, false);
  assert.equal(el.querySelector('[data-notes-section]'), null);
  done();
});

test('the branch, its files and each of its PRs show, with the reply under its note; neighbours do not', async () => {
  window.TOKEN = 'tkn';
  window.BranchBrief.forget();
  const { data: d, el, done } = await open();
  await until(() => d.noteRows.length, 'the notes');
  assert.equal(d.noteRows.map(n => n.id + n.depth).join(' '), 'n70 n30 n20 n10 n41');
  assert.ok(el.querySelector('[data-notes-section]'));
  done();
});

test('a note added on the page is about the branch, and is appended rather than saved over', async () => {
  window.TOKEN = 'tkn';
  window.BranchBrief.forget();
  const { data: d } = await open();
  await until(() => d.noteRows.length, 'the notes');
  // Another session's note, written after the page read the file.
  const meanwhile = { id: 'n8', at: '2026-09-08T00:00:00Z', author: 'claude/y', about: 'me/tools@feat/a', text: 'written meanwhile' };
  gh.files[NOTES] += lines([meanwhile]);
  d.noteDraft = 'ready for review';
  await d.addNote();
  const saved = gh.files[NOTES].trim().split('\n').map(JSON.parse), last = saved.at(-1);
  assert.deepEqual(saved.slice(0, -1), [...seed, meanwhile]);
  assert.equal(last.about, 'me/tools@feat/a');
  assert.equal(last.author, 'me');
  assert.equal(d.noteDraft, '');
  assert.ok(d.noteRows.some(n => n.text === 'ready for review'));
});
