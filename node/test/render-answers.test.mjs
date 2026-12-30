// What the render tools answer a page in place of GitHub (node/render/cdn.mjs,
// net-harness.mjs, live-proxy.mjs, git-reads.mjs): which files they may read,
// that no write leaves, and that one kind of read has one answer however it is
// taken. Browser-free and offline. The repositories are scratch ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, rmSync, existsSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { isLiveRead, isWrite, readEsm, resolveCdn, REPO } from '../render/cdn.mjs';
import { guardAndRecord, serveRepo, siblingTree, visit } from '../render/net-harness.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const home = scratch('render-home-');
process.env.HOME = process.env.USERPROFILE = home;
delete process.env.GIT_TERMINAL_PROMPT;
const { keep, liveFetch, recall } = await import('../render/live-proxy.mjs');
const { gitReader } = await import('../render/git-reads.mjs');
const { fabParts } = await import('../render/fab-parts.mjs');
const { thumbFor } = await import('../render/measure.mjs');

const API = 'https://api.github.com/repos/';
const RAW = { accept: 'application/vnd.github.raw+json' };
// Run fn with these variables and nothing else of the kind set.
async function withEnv(vars, fn) {
  const names = ['SHOT_SIBLINGS', 'SHOT_GIT_API', 'SHOT_LIVE_API'], kept = names.map(k => process.env[k]);
  names.forEach(k => { if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; });
  try { return await fn(); } finally { names.forEach((k, i) => { if (kept[i] === undefined) delete process.env[k]; else process.env[k] = kept[i]; }); }
}

// This repository and the private one beside it, both with an origin.
const top = scratch('estate-');
const own = scratchRepo({ origin: true, at: path.join(top, 'web-tools'), files: { 'docs/a.md': '# A\n', 'lib/x.js': 'x\n' } });
const store = scratchRepo({ origin: true, at: path.join(top, 'web-tools-private'), files: { 'notes/a.txt': 'private words',
  'state/activity.json': { repos: { [REPO]: { openPRs: [{ number: 7, head: 'claude/private-name' }] } } } } });
const text = (r) => String(r.body || '');
const STORE = API + 'mehrlander/web-tools-private/';

test('SHOT_SIBLINGS keeps an unnamed checkout out of every answer, git\'s included', async () => {
  const asks = ['contents/notes/a.txt', 'contents/notes/a.txt?ref=main', 'contents/notes?ref=main', 'branches/main', 'commits?sha=main', 'git/trees/main:notes']
    .map(p => STORE + p).concat(API + REPO + '/pulls/7', STORE.replace('api.github.com/repos', 'raw.githubusercontent.com') + 'main/notes/a.txt');
  for (const SHOT_GIT_API of [undefined, '1', 'siblings']) await withEnv({ SHOT_SIBLINGS: '', SHOT_GIT_API }, () => {
    for (const url of asks) assert.ok(!/^2/.test(resolveCdn(url, own.dir, null, RAW).status ?? 200) || resolveCdn(url, own.dir, null, RAW).kind === 'continue', `${url} with SHOT_GIT_API=${SHOT_GIT_API}`);
    assert.equal(siblingTree(STORE + 'git/trees/main?recursive=1', own.dir), null);
  });
  await withEnv({ SHOT_SIBLINGS: 'web-tools-private', SHOT_GIT_API: '1' }, () => {
    assert.equal(text(resolveCdn(asks[1], own.dir, null, RAW)), 'private words', 'a named one is read');
    assert.equal(JSON.parse(text(resolveCdn(API + REPO + '/pulls/7', own.dir, null))).head.ref, 'claude/private-name');
    assert.match(siblingTree(STORE + 'git/trees/main?recursive=1', own.dir), /notes\/a\.txt/);
  });
});

test('no address climbs out of the repository it names', () => withEnv({ SHOT_SIBLINGS: '' }, async () => {
  const out = '..%2fweb-tools-private%2fnotes%2fa.txt';
  mkdirSync(path.join(own.dir, 'node_modules/p'), { recursive: true });
  const urls = [API + REPO + '/contents/' + out, API + REPO + '/contents/' + out + '?ref=main', `https://raw.githubusercontent.com/${REPO}/main/${out}`,
    'https://mehrlander.github.io/web-tools/' + out, 'https://esm.sh/p/..%2f..%2f' + out];
  for (const url of urls) assert.doesNotMatch(Buffer.from(text(resolveCdn(url, own.dir, null, RAW))).toString(), /private words/, url);
  assert.equal(readEsm('/p/..%2f..%2f' + out, own.dir), null);
  process.env.SHOT_SIBLINGS = 'web-tools-private';
  for (const url of [STORE + 'contents/..%2fweb-tools%2fdocs%2fa.md', STORE + 'git/trees/main:..%2fweb-tools%2fdocs'])
    assert.equal(resolveCdn(url, own.dir, null, RAW).status, 404, url);
  const { origin, close } = await serveRepo(own.dir);
  try {
    assert.equal((await fetch(origin + '/' + out)).status, 403);
    assert.equal(await (await fetch(origin + '/docs/a.md')).text(), '# A\n');
  } finally { close(); }
}));

const request = (url, method = 'GET', body = null, headers = {}) => ({ url: () => url, method: () => method, postData: () => body, headers: () => headers,
  resourceType: () => 'fetch', frame: () => null });
const gql = (query) => JSON.stringify({ query });
const GRAPHQL = 'https://api.github.com/graphql';

test('a GraphQL query is a read; a mutation is a write wherever it stands', () => {
  for (const q of ['query{a}', '{ a }', 'query($t: String = "mutation {x}") { a(b: "} mutation") }', '# mutation\nquery { mutation }', 'fragment F on X { mutation } query { ...F }',
    '"""\n} mutation { a }\n""" query { a }'])
    assert.ok(isLiveRead('POST', GRAPHQL, gql(q)), q);
  for (const q of ['mutation{a}', '  mutation M{a}', '# note\nmutation{a}', 'fragment F on X{id} mutation M{a}', 'query A{a}mutation B{b}', ',mutation{a}', 'query A($x: I = {a: 1}){a} # }\n mutation{b}'])
    assert.ok(!isLiveRead('POST', GRAPHQL, gql(q)), q);
  assert.ok(!isLiveRead('POST', GRAPHQL, JSON.stringify([{ query: 'mutation{a}' }])), 'a list of operations');
  assert.ok(!isWrite(request(GRAPHQL, 'POST', gql('query{a}'))));
  assert.ok(isWrite(request('https://uploads.github.com/repos/o/r/releases/1/assets', 'POST')));
  assert.ok(!isWrite(request('https://example.com/x', 'POST')), 'another host is not GitHub\'s');
});

test('the shared route sends no write, whatever SHOT_LIVE_API says, and lets a GraphQL query go', async () => {
  let handler;
  const reqs = [], did = [];
  await guardAndRecord({ route: async (_, h) => { handler = h; }, on() {} }, { origin: 'http://127.0.0.1:9', root: own.dir, reqs });
  const go = async (...args) => { await handler({ request: () => request(...args), fulfill: (f) => did.push(f), continue: () => did.push('left') }); return did.at(-1); };
  await withEnv({ SHOT_LIVE_API: '1' }, async () => {
    for (const [url, method] of [[API + 'mehrlander/home/issues', 'POST'], [API + REPO + '/git/refs', 'POST'], [API + REPO + '/contents/docs/a.md', 'PUT']])
      assert.equal((await go(url, method, '{}')).status, 409, 'and not 403, which opens the token view');
    assert.equal((await go(GRAPHQL, 'POST', gql('# x\nmutation{a}'))).status, 409);
    assert.ok(reqs.every(r => r.kind === 'WRITE-BLOCKED'));
    assert.equal(await go(GRAPHQL, 'POST', gql('query{a}')), 'left');
  });
  // The page's own headers decide the form of an answer, as they do in a screenshot.
  await withEnv({}, async () => {
    assert.equal(String((await go(API + REPO + '/commits/main', 'GET', null, { accept: 'application/vnd.github.sha' })).body), own.git('rev-parse', 'HEAD'));
    assert.equal(String((await go(STORE + 'contents/notes/a.txt', 'GET', null, RAW)).body), 'private words');
  });
});

test('a file asked for raw is the file, and otherwise the JSON around it, by every rule', async () => {
  const forms = [[{}, REPO, '', '# A\n', 'docs/a.md'], [{}, REPO, '?ref=main', '# A\n', 'docs/a.md'], [{ SHOT_GIT_API: '1' }, REPO, '?ref=main', '# A\n', 'docs/a.md'],
    [{}, 'mehrlander/web-tools-private', '', 'private words', 'notes/a.txt'], [{ SHOT_GIT_API: '1' }, 'mehrlander/web-tools-private', '?ref=main', 'private words', 'notes/a.txt']];
  for (const [env, repo, ref, words, file] of forms) await withEnv(env, () => {
    const url = `${API}${repo}/contents/${file}${ref}`, where = url + JSON.stringify(env);
    for (const accept of ['application/vnd.github.raw', 'application/vnd.github.raw+json', 'application/vnd.github.v3.raw'])
      assert.equal(text(resolveCdn(url, own.dir, null, { accept })), words, where + accept);
    assert.equal(Buffer.from(JSON.parse(text(resolveCdn(url, own.dir, null, { accept: 'application/vnd.github+json' }))).content, 'base64').toString(), words, where);
  });
});

const log = scratchRepo({ files: { 'old.txt': 'one\ntwo\nthree\nfour\n', 'gone.txt': 'x\n', 'same.txt': 'x\n' } });
log.git('mv', 'old.txt', 'new.txt'); log.git('rm', '-q', 'gone.txt');
log.commit('change', { 'added.txt': 'y\n', 'same.txt': 'z\n' }, '2026-01-02T00:00:00Z');
log.commit('later', { 'same.txt': 'zz\n' }, '2026-01-03T00:00:00Z');

test('a commit list pages and dates its commits the same by either rule', async () => {
  for (const env of [{}, { SHOT_GIT_API: '1' }]) await withEnv(env, () => {
    const page = (n) => JSON.parse(text(resolveCdn(`${API}${REPO}/commits?sha=main&per_page=2&page=${n}`, log.dir, null))).map(c => c.commit.message);
    assert.deepEqual([page(1), page(2), page(3)], [['later', 'change'], ['seed'], []], JSON.stringify(env));
    // The sidebar's Recent list reads the author's date.
    const [first] = JSON.parse(text(resolveCdn(`${API}${REPO}/commits?sha=main&per_page=1`, log.dir, null)));
    assert.equal(Date.parse(first.commit.author.date), Date.parse('2026-01-03T00:00:00Z'), JSON.stringify(env));
  });
});

test('a commit says which files it added, removed and renamed, a merge against its first parent', () => withEnv({}, () => {
  const files = (sha) => Object.fromEntries(JSON.parse(text(resolveCdn(`${API}${REPO}/commits/${sha}`, log.dir, null))).files.map(f => [f.filename, f.status + (f.previous_filename ? ' ' + f.previous_filename : '')]));
  assert.deepEqual(files(log.git('rev-parse', 'HEAD~1')), { 'added.txt': 'added', 'gone.txt': 'removed', 'new.txt': 'renamed old.txt', 'same.txt': 'modified' });
  log.git('checkout', '-q', '-b', 'side', 'HEAD~1'); log.commit('side', { 'side.txt': 's\n' }); log.git('checkout', '-q', 'main');
  log.git('merge', '-q', '--no-ff', '-m', 'merge', 'side');
  assert.deepEqual(files('main'), { 'side.txt': 'added' });
}));

test('the activity record is read again only when its commit moves', () => withEnv({ SHOT_GIT_API: '1' }, () => {
  const pull = () => JSON.parse(text(resolveCdn(API + REPO + '/pulls/7', own.dir, null))).state;
  assert.equal(pull(), 'open');
  // The object is taken away: only a second parse would miss it.
  const id = store.git('rev-parse', 'origin/main:state/activity.json'), at = path.join(store.dir, '.git/objects', id.slice(0, 2), id.slice(2));
  const bytes = readFileSync(at); rmSync(at, { force: true });
  assert.equal(pull(), 'open');
  writeFileSync(at, bytes);
  store.commit('closed', { 'state/activity.json': { repos: { [REPO]: { openPRs: [], branchPRs: [{ number: 7, state: 'merged' }] } } } });
  store.git('push', '-q', 'origin', 'main');
  assert.equal(pull(), 'closed');
}));

test('a page that is not there ends the load, and is not timed', async () => {
  const page = (status) => ({ goto: async () => ({ status: () => status }) });
  await assert.rejects(visit(page(404), 'x'), /answered 404/);
  assert.equal((await visit(page(200), 'x')).status(), 200);
});

test('a live read has a time limit, and its store drops what a week of runs did not read', async () => {
  const kept = path.join(home, '.cache/web-tools-live-reads'), said = [], error = console.error, real = globalThis.fetch;
  put(kept, { old: '{"headers":{}}\nold', fresh: '{"headers":{}}\nfresh' });
  const week = new Date(Date.now() - 8 * 864e5);
  utimesSync(path.join(kept, 'old'), week, week);
  let signal;
  globalThis.fetch = async (_, o) => { signal = o.signal; return new Response('{}', { headers: { etag: '"1"' } }); };
  console.error = (s) => said.push(s);
  try {
    await liveFetch('GET', API + 'o/r/pulls', {});
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual([existsSync(path.join(kept, 'old')), existsSync(path.join(kept, 'fresh'))], [false, true]);
    // Reading an answer marks it read.
    const mine = path.join(kept, 'mine');
    keep(mine, { a: '1' }, Buffer.from('body'));
    utimesSync(mine, week, week);
    assert.equal(String(recall(mine).body), 'body');
    assert.ok(Date.now() - statSync(mine).mtimeMs < 864e5);
    assert.equal(said.length, 0);
    keep(path.join(mine, 'under-a-file'), {}, Buffer.from('')); keep(path.join(mine, 'again'), {}, Buffer.from(''));
    assert.equal(said.length, 1, 'a failed write is said once');
    assert.deepEqual(readdirSync(kept).filter(f => /\.\d+$/.test(f)), [], 'no half-written file');
  } finally { console.error = error; globalThis.fetch = real; }
});

test('a fetch that fails is said once for its repository, without the login its address holds, and never asks for one', async () => {
  const repo = scratchRepo({ at: path.join(scratch('away-'), 'o/r') }), said = [], error = console.error;
  const seen = path.join(repo.dir, '..', 'prompt'), url = (u) => { try { repo.git('remote', 'remove', 'origin'); } catch {} repo.git('remote', 'add', 'origin', u); };
  console.error = (s) => said.push(s);
  try {
    url('https://user:secret@127.0.0.1:1/o/r');
    const read = gitReader({ own: repo.dir });
    assert.equal(await read(API + 'o/r/contents/README.md'), null);
    assert.equal(await read(API + 'o/r/contents/README.md?ref=other'), null);
    assert.equal(said.length, 1);
    assert.match(said[0], /failed, so what it was for is read from GitHub's API: \S/);
    assert.doesNotMatch(said[0], /secret/);
    url(repo.dir);
    repo.git('config', 'remote.origin.uploadpack', `echo "$GIT_TERMINAL_PROMPT" > "${seen}"; git-upload-pack`);
    await gitReader({ own: repo.dir })(API + 'o/r/contents/README.md');
    assert.equal(readFileSync(seen, 'utf8').trim(), '0');
  } finally { console.error = error; }
});

test('a launcher part that did not open stops the scenario with its reason', async () => {
  const kept = globalThis.window, doc = globalThis.document;
  const page = { waitForFunction: async () => {}, evaluate: async (fn) => fn() };
  const data = { partErr: { notes: 'GitHub answered 404' }, openPart: async (k) => k !== 'notes' };
  globalThis.document = { querySelector: () => null };
  globalThis.window = { Alpine: { $data: () => data }, FabParts: { kits: ['kits/fab-new.js', 'kits/fab-notes.js'] } };
  try {
    await assert.rejects(fabParts(page), /notes, GitHub answered 404/);
    data.openPart = async () => true;
    await fabParts(page);
  } finally { globalThis.window = kept; globalThis.document = doc; }
});

test('a page\'s stored picture is found where each repository is a folder holding main', () => {
  const lay = scratch('lay-'), shot = 'web-tools-private/main/thumbs/mehrlander/web-tools/pages/approve.png';
  put(lay, { 'web-tools/main/.git': 'x', 'web-tools-private/main/.git': 'x', [shot]: 'png' });
  assert.equal(thumbFor(path.join(lay, 'web-tools/main'), 'pages/approve.html'), path.join(lay, shot));
  assert.equal(thumbFor(path.join(lay, 'web-tools/main'), 'pages/none.html'), null);
});

test('the tally\'s line goes to stderr where stdout is closed', async () => {
  const { spawnSync } = await import('node:child_process'), { pathToFileURL } = await import('node:url');
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const url = pathToFileURL(path.join(repoRoot, 'node/render/api-tally.mjs')).href, line = 'render-api: renders=1 local=5 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { closeSync } from 'node:fs'; import * as t from ${JSON.stringify(url)};
    t.noteApi('https://api.github.com/a', 'local'); closeSync(1); t.endRender(); t.forwardTally(${JSON.stringify(line)});`], { encoding: 'utf8', env });
  assert.deepEqual(r.stderr.trim().split('\n'), ['render-api: renders=1 local=1 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-', line]);
});
