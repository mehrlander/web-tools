// kits/pulls.js: what a merged pull request changed and which one brought a
// commit, asked of GitHub once. Counted here are the requests: together where
// GraphQL answers, one each where it does not, none after a refusal, and none
// at all for what this device keeps.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REPO = 'me/app', NODES = '/graphql';
const files = (...paths) => paths.map((filename) => ({ filename, status: 'modified' }));
const nodes = (list) => ({ data: { nodes: list } });
const node = (number, paths) => ({ number, repository: { nameWithOwner: REPO },
  files: { totalCount: paths.length, pageInfo: { hasNextPage: false }, nodes: paths.map((path) => ({ path, changeType: 'MODIFIED' })) } });
const prs = (n) => Array.from({ length: n }, (_, i) => ({ repo: REPO, number: i + 1, nodeId: 'n' + (i + 1) }));

// A page with the kit on it. `device` carries what an earlier page kept.
function page(gh, device) {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.GH = gh.GH;
  window.localStorage.setItem('ghToken', 'tok_1234');
  window.localStorage.setItem('wt:kept', '1234');
  window.notes = [];
  window.__note = (e, o) => window.notes.push(o.why);
  runLib(window, 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/pulls.js');
  if (device) window.UserCalls.shaStore = device.UserCalls.shaStore;
  return window;
}
const asked = (gh, re) => gh.requests.filter((r) => re.test(r.full)).length;

test('merged pull requests are read together, and the next page asks nothing for them', async () => {
  const gh = fakeGH({ answers: { ['POST ' + NODES]: (r) => nodes(r.body.variables.ids.map((x) => node(+x.slice(1), ['a' + x + '.js']))) } });
  const first = page(gh), list = prs(30);
  const { files: got, unread } = await first.Pulls.files(list, { token: 'tok_1234' });
  assert.equal(got.size, 30);
  assert.deepEqual(got.get(REPO + '#7'), ['an7.js']);
  assert.equal(unread.length, 0);
  assert.equal(gh.requests.length, 2, 'twenty-five to a request');
  await first.Pulls.files(list, { token: 'tok_1234' });
  const second = page(gh, first);
  assert.equal((await second.Pulls.files(list, { token: 'tok_1234' })).files.size, 30);
  assert.equal(gh.requests.length, 2, 'neither this page nor the next one asks again');
});

test('where GraphQL is refused each is read alone, or, without `alone`, not at all', async () => {
  const gh = fakeGH({ answers: { ['POST ' + NODES]: 403, 'pulls/*/files': files('x.js') } });
  const w = page(gh);
  assert.equal((await w.Pulls.files(prs(5), { token: 'tok_1234', alone: false })).files.size, 0);
  assert.equal(asked(gh, /\/files$/), 0);
  assert.equal((await w.Pulls.files(prs(5), { token: 'tok_1234' })).files.size, 5);
  assert.equal(asked(gh, /\/files$/), 5);
});

test('a refusal ends the reads and names every pull request left out, and the next try asks again', async () => {
  const gh = fakeGH({ answers: { 'pulls/*/files': 403 } }), w = page(gh);
  const list = prs(40).map(({ nodeId, ...p }) => p);
  const { files: got, unread } = await w.Pulls.files(list, { token: 'tok_1234' });
  assert.equal(got.size, 0);
  assert.equal(unread.length, 40);
  assert.match(unread[39].error, /403/);
  assert.ok(asked(gh, /\/files$/) <= 6, 'no read after the refused ones: ' + asked(gh, /\/files$/));
  assert.match(w.notes[0], /me\/app#1 changed is left out/);
  gh.answers['pulls/*/files'] = files('x.js');
  assert.equal((await w.Pulls.files(list.slice(0, 2), { token: 'tok_1234' })).files.size, 2);
});

test('a pull request of more than a hundred files is read to its last page, removed files left out', async () => {
  const gh = fakeGH({ answers: { 'pulls/9/files': (r) => r.query.page === '1' ? files(...Array.from({ length: 100 }, (_, i) => i + '.js'))
    : [...files('last.js'), { filename: 'gone.js', status: 'removed' }] } });
  const { files: got } = await page(gh).Pulls.files([{ repo: REPO, number: 9 }], { token: 'tok_1234' });
  assert.equal(got.get(REPO + '#9').length, 101);
  assert.equal(got.get(REPO + '#9').at(-1), 'last.js');
});

test('an open pull request is read again once its head moves', async () => {
  const gh = fakeGH({ answers: { 'pulls/*/files': files('x.js') } }), w = page(gh);
  const read = (head) => w.Pulls.files([{ repo: REPO, number: 3, head }], { token: 'tok_1234' });
  await read('a'); await read('a');
  assert.equal(gh.requests.length, 1);
  await read('b');
  assert.equal(gh.requests.length, 2);
});

test('the pull request that brought a commit is kept, or that none did, and one still open is asked for again', async () => {
  const pr = { number: 4, title: 'T', body: 'B', merged_at: '2026-12-01T00:00:00Z', merge_commit_sha: 'm', base: { ref: 'main' }, head: { ref: 'x' } };
  const gh = fakeGH({ answers: { 'commits/c1/pulls': [pr, { ...pr, number: 5, merged_at: null }], 'commits/c2/pulls': [{ ...pr, merged_at: null }], 'commits/c3/pulls': [] } });
  const first = page(gh);
  assert.deepEqual(JSON.parse(JSON.stringify(await first.Pulls.ofCommit(REPO, 'c1', 'tok_1234'))),
    [{ number: 4, title: 'T', at: '2026-12-01T00:00:00Z', base: 'main', head: 'x', sha: 'm', body: 'B' }]);
  for (const c of ['c2', 'c3']) assert.equal((await first.Pulls.ofCommit(REPO, c, 'tok_1234')).length, 0);
  const second = page(gh, first);
  assert.equal((await second.Pulls.ofCommit(REPO, 'c1', 'tok_1234'))[0].number, 4);
  for (const c of ['c2', 'c3']) await second.Pulls.ofCommit(REPO, c, 'tok_1234');
  assert.equal(asked(gh, /c[13]\/pulls$/), 2);
  assert.equal(asked(gh, /c2\/pulls$/), 2);
});

test('a dropped connection is an error to the caller, and is not kept', async () => {
  const gh = fakeGH({ answers: { 'commits/c1/pulls': 0 } }), w = page(gh);
  await assert.rejects(w.Pulls.ofCommit(REPO, 'c1', 'tok_1234'));
  gh.answers['commits/c1/pulls'] = [];
  assert.equal((await w.Pulls.ofCommit(REPO, 'c1', 'tok_1234')).length, 0);
});
