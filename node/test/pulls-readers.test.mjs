// Two views beside the launcher that read what pull requests changed through
// kits/pulls.js: Rendered's By page and the app-route join. Counted here are
// the requests, and what each shows where GitHub refuses the lists.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HUB = 'mehrlander/web-tools';
const merged = (n) => ({ number: n, title: 'PR ' + n, node_id: 'n' + n, body: '', merged_at: '2026-12-01T00:00:' + String(n % 60).padStart(2, '0') + 'Z', merge_commit_sha: 'a'.repeat(40) });
const github = (answers) => fakeGH({
  files: { 'docs/components.csv': 'path,pages,kits\nlib/alpineComponents/fab.js,web-tools:pages/branch.html,\n', 'docs/kits.csv': 'path,pages,kits\n' },
  answers: { pulls: Array.from({ length: 60 }, (_, i) => merged(i + 1)), 'git/trees/*': 404, 'contents/looks': 404, ...answers },
});
const together = { 'POST /graphql': (r) => ({ data: { nodes: r.body.variables.ids.map((id) => ({ number: +id.slice(1), repository: { nameWithOwner: HUB },
  files: { totalCount: 1, pageInfo: { hasNextPage: false }, nodes: [{ path: 'pages/branch.html', changeType: 'MODIFIED' }] } })) } }) };

async function byPage(gh) {
  const { window } = makeWindow({ html: '<!doctype html><html><body><div x-data="looks()"></div></body></html>', url: 'https://localhost/app/' });
  window.GH = gh.GH;
  window.TOKEN = 'tok_1234';
  window.gh = { load: async () => {} };
  window.linkedSwiper = { attach: () => ({ pick() {}, destroy() {} }) };
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/page-reach.js', 'lib/kits/recent-renders.js', 'lib/kits/csv.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js',
    'lib/kits/pulls.js', 'lib/alpineComponents/looks.js']);
  const d = Alpine.$data(window.document.querySelector('[x-data]'));
  await until(() => !d.pagesBusy, 'By page');
  return { window, d };
}
const lists = (gh) => gh.requests.filter((r) => /\/files$/.test(r.full)).length;

test('By page reads sixty merged pull requests in three requests', async () => {
  const gh = github(together), { d } = await byPage(gh);
  assert.equal(d.pagesError, '');
  assert.equal(d.prCount, 60);
  assert.equal(gh.requests.filter((r) => r.full === '/graphql').length, 3);
  assert.equal(lists(gh), 0);
});

test('By page says which pull requests it could not read, and why it is empty where it could read none', async () => {
  const some = await byPage(github({ 'POST /graphql': 403, 'pulls/7/files': 500, 'pulls/*/files': [{ filename: 'pages/branch.html', status: 'modified' }] }));
  assert.equal(some.d.prCount, 59);
  assert.equal(some.window.document.querySelector('[data-at="rendered-left"]').textContent, '1 pull request could not be read: web-tools#7');
  const none = github({ 'POST /graphql': 403, 'pulls/*/files': 403 }), { d } = await byPage(none);
  assert.match(d.pagesError, /could not be read: GitHub refused the read \(403\)/);
  assert.ok(lists(none) <= 6, 'a refusal ends the reads');
});

test('the app-route join reads thirty open pull requests together, and none again until a head moves', async () => {
  const open = Array.from({ length: 30 }, (_, i) => ({ ...merged(i + 1), merged_at: null, head: { ref: 'b' + i, sha: 's' + i }, base: { ref: 'main' } }));
  const gh = github({ ...together, pulls: () => open });
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.GH = gh.GH;
  window.notes = []; window.__note = (e, o) => window.notes.push(o.why);
  runLib(window, 'lib/kits/repo-address.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/pulls.js', 'lib/kits/route-join.js');
  const read = () => window.RouteJoin.branchFiles(new gh.GH({ repo: HUB, token: 'tok_1234' }), HUB);
  assert.equal((await read()).length, 30);
  assert.equal(gh.requests.length, 3, 'the list and two of files');
  await read();
  assert.equal(gh.requests.length, 4, 'the list alone');
  open[0] = { ...open[0], head: { ref: 'b0', sha: 'moved' } };
  gh.answers['pulls/1/files'] = [{ filename: 'x.js', status: 'added' }];
  assert.deepEqual([...(await read())[0].files], ['x.js']);
  gh.answers.pulls = 500;
  assert.equal((await read()).length, 0);
  assert.deepEqual(window.notes, ['No app view names the branches that change it']);
});
