// The renderer's commits endpoints (node/render/cdn.mjs), answered from local
// git, 2026-09-24. They were passed through to the live API, unauthenticated
// from a headless browser, and a rate-limit 403 made the app swap the view
// under test for its token screen. Browser-free: resolveCdn is a function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolveCdn } from '../render/cdn.mjs';
import { repoRoot } from '../repo-root.mjs';
import { scratchRepo } from './scratch-git.mjs';

const API = 'https://api.github.com/repos/mehrlander/web-tools/commits';
const R = (url) => resolveCdn(url, repoRoot);
const head = spawnSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();

test('a commit list is answered offline, main meaning the checkout', () => {
  // One, not two: CI checks out at depth 1, where HEAD has no parent to list.
  const r = R(API + '?sha=main&per_page=1');
  assert.equal(r.kind, 'fulfill');
  const list = JSON.parse(r.body);
  assert.equal(list.length, 1);
  assert.equal(list[0].sha, head);
  assert.match(list[0].commit.author.date, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/, 'dates in GitHub\'s UTC form');
  assert.ok(list[0].commit.message.length && list[0].commit.message === list[0].commit.message.trim());
});

test('a path filter returns that file\'s last commit', () => {
  // A repository of its own, since CI's checkout has one commit.
  const repo = scratchRepo({ files: { 'a.md': '1', 'b.md': '1' } });
  const want = repo.commit('change a', { 'a.md': '2' });
  repo.commit('change b', { 'b.md': '2' });
  const list = JSON.parse(resolveCdn(API + '?sha=main&path=a.md&per_page=1', repo.dir).body);
  assert.deepEqual(list.map(c => c.sha), [want]);
});

test('one commit carries its files and stats', () => {
  const git = (...a) => spawnSync('git', ['-C', repoRoot, ...a], { encoding: 'utf8' }).stdout;
  // Not a merge, whose files git names differently in each of its formats.
  const sha = git('rev-list', '--no-merges', '-n', '1', 'HEAD').trim();
  const c = JSON.parse(R(API + '/' + sha).body);
  assert.equal(c.sha, sha);
  assert.deepEqual(c.files.map(f => f.filename), git('show', '--name-only', '-z', '--format=', sha).split('\0').filter(Boolean));
  assert.deepEqual(c.parents.map(p => p.sha), git('log', '-1', '--format=%P', sha).split(/\s+/).filter(Boolean));
  assert.equal(c.stats.total, c.stats.additions + c.stats.deletions);
  assert.equal(c.stats.additions, c.files.reduce((n, f) => n + f.additions, 0));
});

test('an absent commit is a 404, not a pass-through', () => {
  const r = R(API + '/' + '0'.repeat(40));
  assert.equal(r.kind, 'fulfill');
  assert.equal(r.status, 404);
});

test('another repo\'s commits get no answer from this repo\'s history', () => {
  const r = R('https://api.github.com/repos/someone/else/commits');
  assert.ok(r.refused || r.kind === 'continue', 'left to the live-read rule (render-api-tally.test.mjs)');
});

// The sha media type, which the app's ?use= boot and the shell-pin probe use to
// resolve a branch name. Answered as JSON, the whole document became the ref.
test('commits/<ref> honors the sha media type with the bare sha', () => {
  const r = resolveCdn(API + '/main', repoRoot, null, { accept: 'application/vnd.github.sha' });
  assert.equal(r.kind, 'fulfill');
  assert.equal(r.body, head);
  assert.equal(JSON.parse(R(API + '/main').body).sha, head, 'the JSON shape is unchanged without it');
});
