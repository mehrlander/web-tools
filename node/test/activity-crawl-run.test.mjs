// The hourly activity pass, node/activity-crawl.mjs --all, run as the workflow
// runs it, over a GitHub that a preload puts in place of fetch. A repository
// with nothing new costs two small reads and keeps its stored entry; every
// other one is crawled, and one that cannot be read keeps its entry too.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

const PUSHED = '2026-12-20T00:00:00Z', MARK = '2026-12-21T00:00:00Z', SINCE = '2026-12-21T12:00:00Z', LATER = '2026-12-24T00:00:00Z';
const entry = () => ({ pushedAt: PUSHED, openPRs: [{ number: 1, head: 'claude/x', updatedAt: MARK }], branchPRs: [], recentCommits: [],
  scan: { scannedAt: '2026-12-22T00:00:00Z', branches: [{ name: 'claude/old', sha: 'a1' }] } });
// What each repository has moved since its entry was stored.
const REPOS = {
  'me/quiet': { pushed: PUSHED, mark: MARK },
  'me/pull-moved': { pushed: PUSHED, mark: LATER },
  'me/pushed': { pushed: SINCE, mark: MARK },      // before the last branch scan, so no new scan is due
  'me/scan-due': { pushed: LATER, mark: MARK },
  'me/mark-unread': { pushed: PUSHED, mark: 500 },
  'me/new': { pushed: PUSHED, mark: MARK, stored: false },
  'me/unread': { pushed: 500 },
  'me/behind': { pushed: PUSHED, mark: MARK, commits: 30 },   // since its document authors were read
};
const names = Object.keys(REPOS);
const stored = Object.fromEntries(names.filter(n => REPOS[n].stored !== false).map(n => [n, entry()]));
stored['me/behind'].recentCommits = [{ sha: 'head', date: PUSHED }];

let out, said, saved, asked;
before(() => {
  const dir = scratch('activity-run-');
  const github = path.join(dir, 'github.mjs'), log = path.join(dir, 'log.json');
  writeFileSync(github, `import { writeFileSync } from 'node:fs';
const REPOS = ${JSON.stringify(REPOS)}, FILES = ${JSON.stringify({
      'state/configs.json': { repos: Object.fromEntries(names.map(n => [n, { config: { estate: true } }])) },
      'state/activity.json': { repos: stored },
      'state/docs.json': { repos: { 'me/behind': { sha: 'head', dirs: {}, authorship: { version: 1, main: { sha: 'old', complete: true, files: {} }, refs: {} } } } },
    })};
const asked = [], saved = {};
process.on('exit', () => writeFileSync(${JSON.stringify(log)}, JSON.stringify({ asked, saved })));
const say = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const missing = (status) => say({ message: 'no' }, status);
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input.url || input), method = init.method || 'GET', p = decodeURIComponent(url.pathname);
  asked.push(method + ' ' + p + url.search);
  if (p === '/graphql') return say({ data: { viewer: { login: 'me' }, repository: { refs: { pageInfo: { hasNextPage: false }, nodes: [] } } } });
  const file = p.match(/^\\/repos\\/mehrlander\\/web-tools-private\\/contents\\/(.+)$/)?.[1];
  if (file && method === 'PUT') { saved[file] = JSON.parse(Buffer.from(JSON.parse(init.body).content, 'base64').toString()); return say({ content: { sha: 's2' }, commit: { sha: 'c2' } }); }
  if (file && FILES[file]) return say({ type: 'file', sha: 's1', encoding: 'base64', content: Buffer.from(JSON.stringify(FILES[file])).toString('base64') });
  const [, name, rest] = p.match(/^\\/repos\\/(me\\/[\\w-]+)\\/?(.*)$/) || [], repo = REPOS[name];
  if (!repo) return missing(404);
  if (rest.startsWith('git/trees/')) return say({ tree: [] });
  if (!rest) return repo.pushed === 500 ? missing(500) : say({ pushed_at: repo.pushed, default_branch: 'main' });
  if (rest === 'pulls' && url.searchParams.get('per_page') === '1') return repo.mark === 500 ? missing(500) : say([{ number: 1, updated_at: repo.mark }]);
  if (/^(pulls|commits|branches)$/.test(rest)) return say([]);
  if (rest === 'compare/old...head') return say({ status: 'ahead', total_commits: repo.commits, ahead_by: repo.commits,
    commits: Array.from({ length: repo.commits }, (_, i) => ({ sha: 'c' + i, parents: [{}] })).slice((url.searchParams.get('page') - 1) * 6).slice(0, 6) });
  if (/^commits\\/c\\d+$/.test(rest)) return say({ parents: [{}], commit: { message: '' }, files: [] });
  return missing(404);
};
`);
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(github).href, 'node/activity-crawl.mjs', '--all'],
    { cwd: repoRoot, encoding: 'utf8', timeout: 60000, env: { ...process.env, GH_TOKEN: 'a-token', GH_WRITE_TOKEN: '' } });
  out = r; said = r.stdout + r.stderr;
  ({ asked, saved } = JSON.parse(readFileSync(log, 'utf8')));
});

const readsOf = (repo) => asked.filter(a => a.startsWith('GET /repos/' + repo) && !a.includes('/contents/') && !a.includes('/git/'));

test('a repository with no push and no pull request touched is carried after two small reads', () => {
  assert.match(said, /^me\/quiet: unchanged/m, said);
  assert.deepEqual(readsOf('me/quiet').slice(0, 2).map(a => a.replace(/\?.*/, '')), ['GET /repos/me/quiet', 'GET /repos/me/quiet/pulls']);
  assert.equal(readsOf('me/quiet').length, 2, readsOf('me/quiet').join('\n'));
  assert.deepEqual(saved['state/activity.json'].repos['me/quiet'], stored['me/quiet'], 'its entry stays as it was');
});

test('a moved pull request, a push, no stored entry or a mark that did not read is each crawled', () => {
  for (const n of ['me/pull-moved', 'me/pushed', 'me/scan-due', 'me/mark-unread', 'me/new']) {
    assert.doesNotMatch(said, new RegExp('^' + n + ': unchanged', 'm'), n);
    assert.match(said, new RegExp('^' + n + ': (summary only|scan)', 'm'), n + '\n' + said);
  }
  assert.equal(saved['state/activity.json'].repos['me/pushed'].pushedAt, SINCE, 'and the new push is stored');
});

test('a repository that cannot be read keeps its entry, is named, and fails the run', () => {
  assert.match(said, /^me\/unread: cannot read the repo/m);
  assert.deepEqual(saved['state/activity.json'].repos['me/unread'], stored['me/unread']);
  const runs = saved['state/activity.json'].runs, last = Array.isArray(runs) ? runs.at(-1) : runs;
  assert.deepEqual([last.checked, last.changed, last.failed], [names.length, 5, 1], 'the stored record of the run counts it');
  assert.equal(out.status, 1, 'so the workflow shows it');
});

test('the document authors are read up to the head of a repository a busy hour behind', () => {
  assert.deepEqual(saved['state/docs.json']?.repos['me/behind'].authorship.main, { sha: 'head', complete: true, files: {} }, said);
  assert.equal(readsOf('me/behind').filter(a => /\/commits\/c\d+/.test(a)).length, 30, 'one read a commit');
});
