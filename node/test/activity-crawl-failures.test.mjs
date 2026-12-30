// What a failed read may not do to the hourly activity pass. Each case runs
// node/activity-crawl.mjs over a GitHub kept in memory between passes, with one
// thing refused, then looks at what the registry holds, at the log and at the
// exit code. A pass that follows with everything well must put it right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

// `world`: `registry` is path -> text, `repos` name -> { pushed, commits, branches,
// files: path -> text }. `refuse` is [the start of a method and address, a status];
// a status of 0 drops the connection. `race` is a save another writer gets in first.
const GITHUB = `import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const at = process.env.WORLD, w = JSON.parse(readFileSync(at, 'utf8'));
process.on('exit', () => writeFileSync(at, JSON.stringify(w)));
const sha = (t) => createHash('sha1').update(t).digest('hex');
const say = (body, status = 200) => Response.json(body, { status }), b64 = (t) => Buffer.from(t).toString('base64');
const no = (status) => say({ message: 'refused' }, status);
const spent = () => say({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input.url || input), method = init.method || 'GET', p = decodeURIComponent(url.pathname), body = init.body && JSON.parse(init.body);
  const refused = (w.refuse || []).find(([start]) => (method + ' ' + p).startsWith(start));
  if (refused) { if (!refused[1]) throw new Error('dropped'); return no(refused[1]); }
  if (p === '/graphql') {
    if (w.graphql === 'spent') return spent();
    if (body.query.includes('viewer')) return say({ data: { viewer: { login: 'me' } } });
    if (w.graphql === 'spent mid-pass') return spent();
    const all = w.repos[body.variables.owner + '/' + body.variables.name].branches;
    return say({ data: { repository: { refs: { pageInfo: { hasNextPage: false }, nodes: all.map((b) => ({ name: b.name, target: { oid: b.sha, committedDate: b.date, messageHeadline: '', history: { nodes: [] } } })) } } },
      ...(w.graphql === 'partial' ? { errors: [{ message: 'Something went wrong' }] } : {}) });
  }
  const [, name, rest] = p.match(/^\\/repos\\/([\\w-]+\\/[\\w-]+)\\/?(.*)$/) || [];
  if (name === 'mehrlander/web-tools-private') {
    const file = rest.match(/^contents\\/(.+)$/)?.[1];
    if (file && method === 'PUT') {
      if (w.race?.[file]) { w.registry[file] = w.race[file]; delete w.race[file]; }
      const held = w.registry[file];
      if (held != null && sha(held) !== body.sha) return no(body.sha ? 409 : 422);
      w.registry[file] = Buffer.from(body.content, 'base64').toString();
      return say({ content: { sha: sha(w.registry[file]) } });
    }
    if (file && w.registry[file] != null) return say({ type: 'file', sha: sha(w.registry[file]), encoding: 'base64', content: b64(w.registry[file]) });
    if (file) {
      const inside = Object.keys(w.registry).filter((f) => f.startsWith(file + '/'));
      return inside.length ? say(inside.map((f) => ({ type: 'file', path: f, name: f.slice(file.length + 1), sha: sha(w.registry[f]) }))) : no(404);
    }
    return say({ sha: 'c1', object: { sha: 'c1' }, tree: { sha: 't1' } });      // the shards' one commit
  }
  const repo = w.repos[name];
  if (!repo) return no(404);
  if (!rest) return say({ pushed_at: repo.pushed, default_branch: 'main' });
  if (rest === 'commits') return repo.commits.length ? say(repo.commits.map((c) => ({ sha: c.sha, commit: { message: 'work', committer: { date: c.date } } }))) : no(409);
  if (rest === 'branches') return say(repo.branches.map((b) => ({ name: b.name, commit: { sha: b.sha } })));
  if (rest.startsWith('compare/')) return say({ status: 'ahead', ahead_by: 1, behind_by: 0, total_commits: 0, commits: [], files: [], merge_base_commit: { sha: 'base' } });
  if (rest.startsWith('git/trees/')) return say({ sha: 't', tree: Object.entries(repo.files).map(([f, t]) => ({ path: f, type: 'blob', sha: sha(t), size: t.length })) });
  const text = repo.files[rest.replace('contents/', '')];
  if (rest.startsWith('contents/') && text != null) return say({ type: 'file', sha: sha(text), encoding: 'base64', content: b64(text) });
  return rest === 'pulls' ? say([]) : no(404);
};
`;
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const ACTIVITY = 'state/activity.json', FILES = 'state/files.json', DOCS = 'state/docs.json', WORDS = 'state/content-index.json';

function github(...names) {
  const dir = scratch('activity-failures-'), preload = path.join(dir, 'github.mjs'), at = path.join(dir, 'world.json');
  writeFileSync(preload, GITHUB);
  const g = {
    repos: Object.fromEntries(names.map((n) => [n, { pushed: ago(3), commits: [{ sha: 'tip-1', date: ago(3) }],
      branches: [{ name: 'main', sha: 'tip-1', date: ago(3) }, { name: 'claude/x', sha: 'x-1', date: ago(3) }], files: { 'notes/private-plan.md': 'one two' } }])),
    registry: { 'state/configs.json': JSON.stringify({ repos: Object.fromEntries(names.map((n) => [n, { config: { estate: true } }])) }) },
    held: (file) => JSON.parse(g.registry[file] ?? 'null'),
    entry: (name, file = ACTIVITY) => g.held(file)?.repos?.[name],
    // One pass, with `wrong` going on in it.
    pass(wrong = {}, args = ['--all']) {
      writeFileSync(at, JSON.stringify({ repos: g.repos, registry: g.registry, ...wrong }));
      const r = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, 'node/activity-crawl.mjs', ...args],
        { cwd: repoRoot, encoding: 'utf8', timeout: 60000, env: { ...process.env, WORLD: at, GH_TOKEN: 'a-token', GH_WRITE_TOKEN: '', GITHUB_STEP_SUMMARY: '' } });
      g.registry = JSON.parse(readFileSync(at, 'utf8')).registry;
      return { status: r.status, said: r.stdout + r.stderr };
    },
    push(name) {
      const repo = g.repos[name];
      Object.assign(repo, { pushed: ago(0), commits: [{ sha: 'tip-2', date: ago(0) }, ...repo.commits], files: { ...repo.files, 'notes/new.md': 'three more words' } });
      repo.branches = [{ name: 'main', sha: 'tip-2', date: ago(0) }, { name: 'claude/y', sha: 'y-1', date: ago(0) }, ...repo.branches.slice(1)];
    },
  };
  return g;
}
const stands = (g, name, was) => {
  for (const file of [ACTIVITY, FILES, DOCS, WORDS]) assert.deepEqual(g.entry(name, file), was[file], file);
};
const all = (g, name) => Object.fromEntries([ACTIVITY, FILES, DOCS, WORDS].map((f) => [f, g.entry(name, f)]));
const healed = (g, name) => {
  const r = g.pass();
  assert.equal(r.status, 0, r.said);
  assert.equal(g.entry(name).recentCommits[0].sha, 'tip-2');
  assert.deepEqual(g.entry(name).scan.branches.map((b) => [b.name, b.group]), [['claude/y', 'active'], ['claude/x', 'active']]);
  for (const f of [FILES, DOCS, WORDS]) assert.equal(g.entry(name, f).sha, 'tip-2', f);
};

const WRONG = {
  'a refused read of the commits': { refuse: [['GET /repos/me/a/commits', 502]] },
  'a GraphQL allowance spent in the middle of the pass, answered with status 200': { graphql: 'spent mid-pass' },
  'a branch list that came with errors beside it': { graphql: 'partial' },
};
for (const [what, wrong] of Object.entries(WRONG)) {
  test(`${what} keeps the entry and its indexes, fails the run, and the next pass reads it again`, () => {
    const g = github('me/a');
    const first = g.pass();
    assert.equal(first.status, 0, first.said);
    const was = all(g, 'me/a');
    assert.equal(was[ACTIVITY].counts.active, 1);
    assert.equal(was[DOCS].words, 2);
    g.push('me/a');
    const r = g.pass(wrong);
    assert.equal(r.status, 1, r.said);
    assert.match(r.said, /^me\/a: crawl failed, its earlier entry stands/m);
    assert.doesNotMatch(r.said, /private-plan|claude\/x/);
    stands(g, 'me/a', was);
    healed(g, 'me/a');
  });
}

test('a GraphQL allowance spent before the pass stops it with nothing saved', () => {
  const g = github('me/a');
  g.pass(); g.push('me/a');
  const before = { ...g.registry }, r = g.pass({ graphql: 'spent' });
  assert.equal(r.status, 1);
  assert.match(r.said, /GraphQL is unreachable \(200 with errors\)/);
  assert.deepEqual(g.registry, before);
  healed(g, 'me/a');
});

test('a repository whose branch walk always fails shows its branches, and each pass says it failed', () => {
  const g = github('me/a'), names = () => g.entry('me/a').scan.branches.map((b) => b.name).sort();
  assert.equal(g.pass({ graphql: 'spent mid-pass' }).status, 1);
  assert.deepEqual(names(), ['claude/x']);
  g.repos['me/a'].branches.push({ name: 'claude/z', sha: 'z-1', date: ago(0) });
  const r = g.pass({ graphql: 'spent mid-pass' });
  assert.equal(r.status, 1, 'though nothing was pushed since: ' + r.said);
  assert.match(r.said, /^me\/a: its branches did not read with their dates/m);
  assert.deepEqual(names(), ['claude/x', 'claude/z']);
  assert.equal(g.pass().status, 0);
  assert.equal(g.entry('me/a').counts.active, 2, 'and the first walk that works gives them their dates');
});

test('a repository with no commit yet is no failure', () => {
  const g = github('me/a');
  Object.assign(g.repos['me/a'], { commits: [], branches: [] });
  const r = g.pass();
  assert.equal(r.status, 0, r.said);
  assert.deepEqual(g.entry('me/a').recentCommits, []);
});

test('a save that meets another writer keeps what they wrote, and still saves its own', () => {
  const g = github('me/a', 'me/b', 'me/c');
  g.pass();
  g.push('me/a'); g.push('me/b');
  const theirs = g.held(ACTIVITY);
  for (const n of ['me/b', 'me/c']) theirs.repos[n] = { ...theirs.repos[n], hash: 'theirs', prReach: 'theirs' };
  const docs = g.held(DOCS);
  docs.repos['me/b'] = { ...docs.repos['me/b'], sha: 'theirs' };
  const r = g.pass({ race: { [ACTIVITY]: JSON.stringify(theirs), [DOCS]: JSON.stringify(docs) } });
  assert.equal(r.status, 0, r.said);
  for (const n of ['me/b', 'me/c']) assert.deepEqual(g.entry(n), theirs.repos[n], n);
  assert.equal(g.entry('me/a').recentCommits[0].sha, 'tip-2');
  assert.deepEqual([g.entry('me/a', DOCS).sha, g.entry('me/b', DOCS).sha], ['tip-2', 'theirs']);
  healed(g, 'me/b');
});

test('an index that could not be read fails the run', () => {
  const g = github('me/a');
  g.pass(); g.push('me/a');
  const r = g.pass({ refuse: [['GET /repos/me/a/git/trees/tip-2', 502]] });
  assert.equal(r.status, 1, r.said);
  assert.equal(g.entry('me/a', FILES).sha, 'tip-1');
  assert.equal(g.pass().status, 0);
  assert.equal(g.entry('me/a', FILES).sha, 'tip-2');
});

for (const status of [502, 0]) {
  test(`a file that does not read (${status || 'no answer'}) fails the run, is read again, and is not named in the log`, () => {
    const g = github('me/a');
    const r = g.pass({ refuse: [['GET /repos/me/a/contents/', status]] });
    assert.equal(r.status, 1, r.said);
    for (const kit of ['Doc', 'Content']) assert.match(r.said, new RegExp(`${kit} index: me/a: 1 not read, left for the next run`));
    assert.doesNotMatch(r.said, /private-plan/);
    assert.equal('unread' in g.entry('me/a', DOCS), false, 'about the pass, not the repository');
    assert.equal(g.pass().status, 0);
    assert.deepEqual([g.entry('me/a', DOCS).words, g.entry('me/a', WORDS).docs, g.entry('me/a', WORDS).pending], [2, 1, 0]);
  });
}

test('a registry file that is not JSON is not quoted in the log', () => {
  const g = github('me/a');
  g.pass(); g.push('me/a');
  for (const file of [DOCS, ACTIVITY, 'state/configs.json']) {
    const kept = g.registry[file];
    g.registry[file] = 'private words, not JSON';
    const r = g.pass();
    assert.equal(r.status, 1, file);
    assert.doesNotMatch(r.said, /private w/, file);
    g.registry[file] = kept;
  }
});

test('a dry run that could not read a repository exits 1', () => {
  const g = github('me/a', 'me/b');
  g.pass(); g.push('me/a');
  assert.equal(g.pass({}, ['--all', '--dry-run']).status, 0);
  assert.equal(g.pass({ refuse: [['GET /repos/me/b', 502]] }, ['--all', '--dry-run']).status, 1);
});
