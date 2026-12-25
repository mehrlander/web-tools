// alpineComponents/branch-brief.js — the per-file cards it mounts.
//
// One thing under test, and it is a trap rather than a feature: an x-data
// expression is the ONE place Alpine injects every registered component name
// into the evaluation scope, so inside `x-data="fileReview(cardOpts(f))"` a
// bare `this.repo` resolves to the `repo` DATA PROVIDER, not to the branch
// component's own repo string. Each card was handed Alpine's provider wrapper
// as its repo, every content fetch addressed /repos/(...i)=>n.bind(e)(...i)/…,
// and the cards lost their Diff, New, and Base tabs with nothing said.
//
// It only reproduces with the full library registered, which is how
// pages/branch.html boots (dist/web-tools.js) and is why the unit tests missed
// it: registering `repo` alongside is the whole fixture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REPO = 'acme/widgets';

const compare = {
  ahead_by: 2, behind_by: 0, total_commits: 2,
  commits: [
    { sha: 'aaa1111', commit: { message: 'first', committer: { date: '2026-07-20T00:00:00Z' } } },
    { sha: 'bbb2222', commit: { message: 'second', committer: { date: '2026-07-24T00:00:00Z' } } },
  ],
  files: [
    { filename: 'lib/a.js', status: 'modified', additions: 3, deletions: 1, patch: '@@ -1 +1 @@' },
    { filename: 'docs/b.md', status: 'added', additions: 9, deletions: 0, patch: '@@ -0,0 +1 @@' },
    ...['b', 'c', 'd'].map(n => ({ filename: `lib/${n}.js`, status: 'modified', additions: 1, deletions: 0, patch: '@@ -1 +1 @@' })),
  ],
};

const { window, problems } = makeWindow();
const gh = fakeGH({
  files: Object.fromEntries(compare.files.map(f => [f.filename, 'x'])),
  answers: { 'compare/**': compare, pulls: [], commits: [] },
});
window.GH = gh.GH;
window.TOKEN = 'tkn';

// repo.js is the collision: registering it is what makes `repo` a data
// provider. file-review.js is the card the branch view mounts.
await startAlpine(window, ['lib/kits/branch-status.js', 'lib/kits/branch-brief.js', 'lib/alpine-bundle.js',
  'lib/alpineComponents/repo.js', 'lib/alpineComponents/file-review.js', 'lib/alpineComponents/branch-brief.js'], { plugins: ['collapse'] });
const { data } = await mount(window, 'branchBrief', { props: { repo: REPO, branch: 'feat/x', base: 'main' } });

const pathOf = (read) => read.slice(read.indexOf(':') + 1);
const cards = () => [...window.document.querySelectorAll('[x-data^="fileReview"]')];
await until(() => cards().length > 1 && gh.reads.some(r => pathOf(r) === 'docs/b.md'), 'the first slides and their reads');

test('the slide in view and its neighbour have cards: the reviewable file, then the first of the others', () => {
  assert.deepEqual(cards().map(el => window.Alpine.$data(el).path),
    ['docs/b.md', 'lib/a.js']);
});

test('each card gets the repo as a string, not the repo data provider', () => {
  for (const el of cards()) {
    const d = window.Alpine.$data(el);
    assert.equal(typeof d.repo, 'string', 'card repo is a string');
    assert.equal(d.repo, REPO);
  }
});

test('the ref pair reaches the cards too', () => {
  const d = window.Alpine.$data(cards()[0]);
  assert.equal(d.ref, 'feat/x');
  assert.equal(d.baseName, 'main');
});

test('only the slides near the swiper fetch, whatever the branch holds', () => {
  // A slide is mounted open, so it reads what it shows: a document its own
  // bytes, code both sides of its diff. What bounds the cost is the lazy mount,
  // the slide in view and its neighbours, so a long branch reads three files at
  // load rather than all of them. The Files list, where it shows, reads nothing.
  const cardReads = gh.reads.map(pathOf).filter(f => f !== 'data/design/content.csv');
  assert.equal(data.swipeFiles.length, 5);
  const near = new Set(data.swipeFiles.slice(0, 2).map(f => f.path));
  assert.ok(cardReads.length > 0, 'the slide in view reads its file');
  assert.ok(cardReads.every(f => near.has(f)),
    'and nothing past its neighbour was read: ' + JSON.stringify(cardReads));
  assert.ok(gh.reads.map(pathOf).includes('data/design/content.csv'),
    'and the pane still makes its one registry probe');
});

test('a card addresses the real repo when it does fetch', async () => {
  // `this.repo` inside an x-data expression can resolve to the `repo` DATA
  // PROVIDER, and every contents call then addresses a function. Paging on
  // mounts one more card, which reads both sides of its diff.
  gh.reads.length = 0;
  data.go(1);
  await until(() => gh.reads.length > 1, 'both sides of the third file');
  assert.deepEqual([...new Set(gh.reads)].sort(), [REPO + '@feat/x:lib/b.js', REPO + '@main:lib/b.js']);
});

test('mounting the branch view is quiet', () => {
  assert.deepEqual(problems, []);
});
