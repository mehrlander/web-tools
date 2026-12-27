// The Page tab's reads (kits/fab-page.js) when the page changes under them, when
// one fails and when a branch moves. Which branches it lists is
// fab-floor-branches.test.mjs's.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, readerSees, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REPO = 'me/app', iso = (days) => new Date(Date.now() - days * 86400000).toISOString();
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://me.github.io/app/a.html' });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/repo-address.js',
  'lib/kits/doc-kinds.js', 'lib/kits/recent-renders.js', 'lib/kits/repo-activity-cache.js', 'lib/kits/user-calls.js', ...STATE_FILES,
  'lib/kits/pulls.js', 'lib/alpineComponents/fab.js']);
let host, d, done, gh, notes, tokens = 3000;
const pull = (number, ref) => ({ number, title: 'PR ' + number, head: { ref, sha: 's' + number }, base: { ref: 'main' }, updated_at: iso(1), body: '' });

beforeEach(async () => {
  forgetFiles(window);
  notes = []; window.__note = (e, o) => notes.push(o.why);
  gh = fakeGH({
    files: { 'state/activity.json': { repos: { [REPO]: { defaultBranch: 'trunk', openPRs: [], scan: { branches: [{ name: 'claude/x', sha: 'x1', date: iso(2) }] } } } } },
    answers: { pulls: [pull(1, 'claude/one')], 'pulls/1/files': [{ filename: 'a.html', status: 'modified' }], commits: [],
      'compare/**': { files: [{ filename: 'b.html', status: 'modified' }] }, '/user': { login: 'me' } },
  });
  window.GH = gh.GH;
  ({ el: host, data: d, done } = await mount(window, `<div x-data="fab()" data-repo="${REPO}" data-path="a.html"></div>`));
  const token = 'tok' + ++tokens;
  d._savedToken = () => token;
  d.detect = d.refreshLayers = () => {};
});
afterEach(() => { done(); window.sessionStorage.clear(); });
// What the page says in one of its parts, once it is open there.
const says = (part, re) => { d.openFloor('branches'); return until(() => { const el = host.querySelector(`[data-fab-floor-${part}]`); return el && readerSees(el) && re.test(el.textContent); }, re + ' on the page'); };
const names = () => [...d.floorFirst].map((b) => b.name);

test('a page opened while another\'s branches are being read gets its own', async () => {
  let let_go, asked = 0;
  gh.answers.pulls = () => asked++ ? [pull(1, 'claude/one')] : new Promise((go) => { let_go = () => go([pull(1, 'claude/one')]); });
  const first = d.loadFloorBranches();
  await until(() => let_go, 'the first page\'s list');
  d.path = 'b.html';
  const second = d.loadFloorBranches();
  let_go();
  await Promise.all([first, second]);
  assert.equal(d.floorFirstFor, REPO + '|b.html');
  assert.deepEqual(names(), ['claude/x']);
});

test('comparisons are made with the repository\'s own default branch, and again only once the branch moves', async () => {
  await d.loadFloorBranches();
  const compares = () => gh.requests.filter((r) => r.path.startsWith('compare/')).map((r) => r.path);
  assert.deepEqual(compares().map((p) => p.split('...')[0]), ['compare/trunk']);
  await d.loadFloorBranches(true);
  assert.equal(compares().length, 1, 'a branch that stands still is compared once');
  gh.files['state/activity.json'] = { repos: { [REPO]: { defaultBranch: 'trunk', openPRs: [], scan: { branches: [{ name: 'claude/x', sha: 'x2', date: iso(1) }] } } } };
  await d.loadFloorBranches(true);
  assert.equal(compares().length, 2);
});

test('a list that could not be read is named, and is read again on the next visit', async () => {
  gh.answers.pulls = 500;
  await d.loadFloorBranches();
  assert.match(window.GH.leftOut(d.floorUnread).text, /open pull requests/);
  await says('left', /open pull requests/);
  assert.equal(d.floorBranchesNote, '', 'and not that no branch changes the page');
  gh.answers.pulls = [pull(1, 'claude/one')];
  await d.loadFloorBranches();
  assert.equal(d.floorUnread.length, 0);
  assert.deepEqual(names(), ['claude/one']);
});

test('what landed says it could not be read', async () => {
  gh.answers.commits = 403;
  await d.loadFloorBranches();
  await says('landed-left', /Could not read what landed: GitHub refused the read \(403\)/);
  gh.answers.commits = [{ sha: 'c1', commit: { message: 'Merge pull request #7 from me/x' } }];
  gh.answers['pulls/7'] = { number: 7, title: 'Seven', merged_at: iso(1), base: { ref: 'trunk' }, head: { ref: 'x' }, body: '' };
  await d.loadFloorBranches(true);
  assert.equal(d.floorLandedError, '');
  assert.deepEqual([...d.floorLandedRows].map((r) => r.number), [7]);
});

test('the older branches are listed though the open pull requests did not read, and the page says which it lacks', async () => {
  const tip = (name, days, oid) => ({ name, target: { oid: name + '-tip', committedDate: iso(days), messageHeadline: '', file: { oid } } });
  gh.answers['POST /graphql'] = (r) => /BranchesForPath/.test(r.body.query)
    ? { data: { repository: { defaultBranchRef: { name: 'trunk', target: { file: { oid: 'f0' } } }, refs: { pageInfo: {}, nodes: [tip('trunk', 0, 'f0'), tip('claude/old', 90, 'f1'), tip('claude/older', 95, 'f2')] } } } } : 403;
  gh.answers[''] = { default_branch: 'trunk' };
  gh.answers.branches = [];
  gh.answers.pulls = 500;
  await says('older', /Older branches/);
  const line = host.querySelector('[data-fab-floor-older]');
  line.click();
  await until(() => /2 older branches differ from trunk here/.test(line.textContent), 'the count');
  const rows = host.querySelector('[data-fab-floor-older] + ul');
  await until(() => rows.querySelectorAll('li').length === 2 && /pull request not read/.test(readerSees(rows)), 'the rows');
  await says('left', /open pull requests/);

  // A later reading that has them takes the reason away.
  gh.answers.pulls = [{ ...pull(4, 'claude/old'), title: 'The old one' }];
  gh.answers['pulls/4/files'] = [{ filename: 'z.html', status: 'modified' }];
  d._scanForget();
  await d.loadFloorBranches(true);
  assert.equal(d.floorOlderLabel, '2 older branches differ from trunk here');
  assert.equal(d.floorLeft, null);
  await until(() => /The old one/.test(rows.textContent), 'the pull request');
});
