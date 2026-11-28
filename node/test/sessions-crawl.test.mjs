// The sessions crawl as a kit: lib/kits/sessions-crawl.js, the pass the app
// used to hold inline and now shares with the headless runner
// (node/sessions-crawl.mjs), so the hourly Action can refresh
// state/sessions.json and the phone's state/session-menu.json without a browser.
//
// Held here, each a way the pair could look right and be wrong:
//
//   * ONE crawler. CI and the page run the same fold, so a test that only
//     exercised the kit would pass while a copy of it sat in the shell.
//   * ONE budget. The shell's two constants and the kit's defaults are the same
//     numbers, or CI reads a different slice of records than the app does.
//   * COMPLETE means complete. The app marks the store unchanged only after a
//     complete pass, so a capped pass has to say it was not one.
//   * PAST THE CAP is remembered. A record the fold reads and does not keep
//     used to read as new on every pass; with 125 of them against 120 reads a
//     pass (2026-10-05) no pass was ever complete and each read 120 records.
//
// No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from './bootstrap.mjs';

const read = (...p) => readFileSync(path.join(repoRoot, ...p), 'utf8');
const shellSrc = read('app', 'index.html');
const runnerSrc = read('node', 'sessions-crawl.mjs');
const workflowSrc = read('.github', 'workflows', 'activity-cache.yml');

// gh-api.js's codec, which the app and the runner both have booted: the reply
// prints are base64'd through it.
const { default: GH } = await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href);
const win = { GH };
for (const f of ['lib/kits/csv.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
                 'lib/kits/session-index.js', 'lib/kits/crawl-runs.js', 'lib/kits/sessions-crawl.js'])
  new Function('window', read(f))(win);
const { RepoSessionsCache: S, SessionIndex: X, CrawlRuns, SessionsCrawl: C } = win;

// ── One crawler, one budget ────────────────────────────────────────────────

test('the shell delegates to the kit instead of holding its own copy', () => {
  assert.match(shellSrc, /await gh\.load\('kits\/sessions-crawl\.js'\)/);
  assert.match(shellSrc, /const listing = await C\.listRecords\(reg, S\);/);
  assert.match(shellSrc, /return await C\.fold\(\{/);
  assert.match(shellSrc, /window\.SessionsCrawl\.readTitles\(/);
  // Lines from inside the moved body. Present in the shell means the lift was
  // undone or duplicated back in.
  assert.doesNotMatch(shellSrc, /const take = stale\.slice\(0, this\.SESSIONS_MAX_FETCH\)/);
  assert.doesNotMatch(shellSrc, /'Update sessions cache \(state\/sessions\.json\)'/);
});

test('the runner calls the kit, and the hourly Action runs the runner', () => {
  assert.match(runnerSrc, /C\.listRecords\(reg, S\)/);
  assert.match(runnerSrc, /await C\.fold\(\{/);
  assert.match(runnerSrc, /via: gitArg \? 'daemon' : 'ci'/);
  assert.match(workflowSrc, /npm run sessions-refresh/);
  // The hourly pass is a dispatch from the scheduled-tasks workflow (scheduled-tasks.yml).
  assert.match(workflowSrc, /github\.event_name == 'workflow_dispatch'/);
});

test('the kit budget matches the constants the shell passes', () => {
  const constant = (name) => {
    const m = shellSrc.match(new RegExp(`^  ${name}: (\\d+),`, 'm'));
    assert.ok(m, `${name} is declared in the shell`);
    return +m[1];
  };
  assert.deepEqual(C.BUDGET, { maxFetch: constant('SESSIONS_MAX_FETCH'), pool: constant('SESSIONS_FETCH_POOL') });
});

// ── An in-memory registry ──────────────────────────────────────────────────

const hex8 = (n) => n.toString(16).padStart(8, '0');
function record(n, over = {}) {
  const t = new Date(Date.UTC(2026, 6, 1) + n * 3600e3);
  const day = t.toISOString().slice(0, 10);
  return {
    schema: 3, session_id: hex8(n) + '-x', short: hex8(n),
    agent_session: 'https://claude.ai/code/session_01T' + hex8(n),
    day, started: t.toISOString(), ended: new Date(+t + 1800e3).toISOString(),
    repos: [{ name: 'web-tools', branch: 'claude/r-' + n, lines: 1 }],
    opening_ask: 'ask ' + n, exchanges: 1, assistant_messages: 1,
    tools: {}, tokens: {}, files_total: 0, files: {}, calls_total: 0, failures: 0, transcript_bytes: 1,
    ...over,
  };
}
const recordPath = (r) => `sessions/${r.day.slice(0, 4)}/${r.day.slice(5, 7)}/${r.day}-${r.short}.json`;

function store(records) {
  const blobs = new Map(), tree = [];
  let shaN = 0;
  const put = (r) => {
    const sha = 'b' + (++shaN);
    blobs.set(sha, JSON.stringify(r));
    const p = recordPath(r);
    const at = tree.findIndex(e => e.path === p);
    if (at >= 0) tree[at].sha = sha; else tree.push({ path: p, type: 'blob', sha });
  };
  records.forEach(put);
  const files = {}, writes = [], reads = [];
  const reg = {
    req: async (p) => {
      if (p.startsWith('git/blobs/')) { reads.push(p); return { content: Buffer.from(blobs.get(p.slice(10))).toString('base64') }; }
      return { tree: tree.map(e => ({ ...e })) };
    },
    decode: (b64) => Buffer.from(b64, 'base64').toString('utf8'),
  };
  let w = 0;
  const pass = async (opts = {}) => {
    reads.length = 0; writes.length = 0;
    const order = [];
    const listing = await C.listRecords(reg, S);
    const r = await C.fold({
      reg, S, listing,
      readFold: async (p) => files[p] || null,
      saveFold: async (p, doc, message) => {
        order.push('save'); writes.push(p);
        files[p] = { doc: JSON.parse(JSON.stringify(doc)), sha: 'w' + (++w) };
        return { content: { sha: files[p].sha } };
      },
      readTitles: async () => null, loadIndex: async () => X, runs: CrawlRuns, warn: () => {},
      onBuilt: (b) => order.push('built:' + b.complete),
      ...opts,
    });
    return { ...r, reads: reads.length, writes: [...writes], order };
  };
  return { put, pass, files, tree };
}

// ── The fold ───────────────────────────────────────────────────────────────

test('a first pass folds every record and writes the cache, the phone menu and the index', async () => {
  const s = store(Array.from({ length: 30 }, (_, i) => record(i)));
  const r = await s.pass();
  assert.equal(r.reads, 30);
  assert.equal(r.complete, true);
  assert.equal(r.committed, true);
  assert.equal(r.doc.rows.length, 30);
  assert.ok(r.writes.includes(S.CACHE_PATH));
  assert.ok(r.writes.includes(S.MENU_PATH));
  assert.ok(r.writes.some(p => p.startsWith('state/sessions-index/')));
  assert.equal(r.sha, s.files[S.CACHE_PATH].sha, 'the sha handed back is the commit\'s');
});

test('a Lenovo record, named by a 16-character id, reaches the search index', async () => {
  // Codex and Gemini records captured on the Lenovo carry 16 hex characters
  // where a cloud session carries 8; the index matched 8 only.
  const lenovo = record(1, { short: '991771759e3098e9', session_id: '991771759e3098e9-x',
    prompts: [{ text: 'a vermilion question from the Lenovo' }] });
  const s = store([record(0), lenovo]);
  await s.pass();
  const shard = Object.entries(s.files).find(([p]) => p.startsWith('state/sessions-index/'));
  assert.ok(shard, 'an index shard was written');
  const said = X.search([shard[1].doc], 'vermilion');
  assert.deepEqual([...said], ['991771759e3098e9']);
});

test('a packed record reaches prose search without retaining or inflating its evidence payload', async () => {
  const original = record(1, { format: 'local-conversation/2', assistant: 'codex',
    prompts: [{ text: 'A vermilion packed conversation' }],
    replies: [{ text: 'The owner conversation stays available' }],
    evidence_encoding: { format: 'local-evidence-gzip/1', fields: ['calls'], original_bytes: 900,
      compressed_bytes: 100, sha256: 'a'.repeat(64), payload: 'intact-archive-payload' } });
  const s = store([original]);
  let projected = false;
  await s.pass({ S: { ...S, recordForCache(record) {
    const projection = S.recordForCache(record);
    assert.ok(record.evidence_encoding.payload);
    assert.equal('payload' in projection.evidence_encoding, false);
    projected = true;
    return projection;
  } } });
  assert.ok(projected);
  assert.equal(original.evidence_encoding.payload, 'intact-archive-payload');
  assert.equal(s.files[S.CACHE_PATH].doc.rows[0].docShell, null);
  const shard = Object.entries(s.files).find(([p]) => p.startsWith('state/sessions-index/'));
  assert.deepEqual([...X.search([shard[1].doc], 'vermilion')], [original.short]);
});

test('chunk assets are excluded from session discovery and owner text needs no chunk reads', async () => {
  const asset = 'sessions/evidence/' + 'a'.repeat(64) + '.json';
  const original = record(2, { format: 'local-conversation/2', assistant: 'codex',
    prompts: [{ text: 'A copper owner conversation' }],
    evidence_encoding: { format: 'local-evidence-gzip/1', fields: ['calls'], original_bytes: 900,
      compressed_bytes: 100, sha256: 'b'.repeat(64),
      chunks: [{ path: asset, sha256: 'c'.repeat(64), bytes: 100, blob: 'd'.repeat(40) }] } });
  const s = store([original]);
  s.tree.push({ path: asset, type: 'blob', sha: 'sidecar-blob' });
  const result = await s.pass();
  assert.equal(result.total, 1);
  assert.equal(result.reads, 1);
  assert.equal(result.doc.rows.length, 1);
  assert.equal(result.doc.rows[0].docShell, null);
  const shard = Object.entries(s.files).find(([p]) => p.startsWith('state/sessions-index/'));
  assert.deepEqual([...X.search([shard[1].doc], 'copper')], [original.short]);
});

test('a pass over an unmoved store reads nothing and writes nothing', async () => {
  const s = store(Array.from({ length: 30 }, (_, i) => record(i)));
  await s.pass();
  const r = await s.pass();
  assert.equal(r.reads, 0);
  assert.equal(r.committed, false);
  assert.deepEqual(r.writes, []);
  assert.equal(r.sha, s.files[S.CACHE_PATH].sha, 'and the sha is main\'s copy, which it matches');
});

test('a capped pass says it was not complete, before anything is written', async () => {
  const s = store(Array.from({ length: 30 }, (_, i) => record(i)));
  const r = await s.pass({ maxFetch: 10 });
  assert.equal(r.reads, 10);
  assert.equal(r.deferred, 20);
  assert.equal(r.complete, false);
  assert.equal(r.order[0], 'built:false', 'onBuilt comes first, so a failed save cannot skip it');
});

test('records past the row cap are read once, not on every pass', async () => {
  const s = store(Array.from({ length: S.ROW_CAP + 10 }, (_, i) => record(i)));
  const first = await s.pass({ maxFetch: 1000 });
  assert.equal(first.doc.rows.length, S.ROW_CAP);
  assert.equal(Object.keys(first.doc.capped).length, 10);
  const second = await s.pass({ maxFetch: 1000 });
  assert.equal(second.reads, 0, 'the overflow is known by sha');
  assert.equal(second.complete, true);
  // The oldest record is past the cap; a new sha brings it back for one read.
  s.put(record(0, { opening_ask: 'edited' }));
  const third = await s.pass({ maxFetch: 1000 });
  assert.equal(third.reads, 1);
});

// A cache with room left must read its capped records to fill it, so the list
// is dropped rather than carried, and the next pass reads them.
test('a cache that loses rows refills from the records past the cap', async () => {
  const s = store(Array.from({ length: S.ROW_CAP + 10 }, (_, i) => record(i)));
  await s.pass({ maxFetch: 1000 });
  s.tree.splice(s.tree.length - 20, 20);   // the twenty newest records leave the store
  const shrunk = await s.pass({ maxFetch: 1000 });
  assert.equal(shrunk.doc.rows.length, S.ROW_CAP - 20);
  assert.equal(shrunk.doc.capped, undefined);
  const refill = await s.pass({ maxFetch: 1000 });
  assert.equal(refill.reads, 10);
  assert.equal(refill.doc.rows.length, S.ROW_CAP - 10, 'every record left in the store has a row');
});

// The phone's reply prints cover the menu's recent sessions and nothing else,
// and a session's record is read for them only when it moved or when the file
// does not hold it yet: once, never on every pass.
test('the reply prints follow the menu\'s recent sessions, and read a record only once', async () => {
  const said = (n) => ({ replies: [{ text: Array.from({ length: 40 }, (_, i) => 'w' + n + 'x' + i).join(' ') }] });
  const s = store(Array.from({ length: 20 }, (_, i) => record(i, said(i))));
  const first = await s.pass();
  const prints = () => s.files[X.PRINTS.PATH].doc;
  const recent = () => s.files[S.MENU_PATH].doc.recent.map(e => e[0]);
  assert.ok(first.writes.includes(X.PRINTS.PATH));
  assert.deepEqual(prints().docs, recent(), 'the same sessions as the menu, in its order');
  assert.equal(recent().length, 16);
  assert.deepEqual([...X.readPrints(prints())[hex8(19)]].sort(), [...X.printsOf(said(19))].sort());

  const still = await s.pass();
  assert.equal(still.reads, 0);
  assert.deepEqual(still.writes, []);

  // The file's first build on a store that has not moved: each recent record
  // is read once to fill it, and the pass after reads nothing.
  delete s.files[X.PRINTS.PATH];
  const fill = await s.pass();
  assert.equal(fill.reads, 16);
  assert.deepEqual(fill.writes, [X.PRINTS.PATH]);
  assert.equal((await s.pass()).reads, 0);

  // A new session leads, read once with its record; the oldest of the sixteen
  // falls out of both files together.
  s.put(record(20, said(20)));
  const next = await s.pass();
  assert.equal(next.reads, 1);
  assert.deepEqual(prints().docs, recent());
  assert.equal(prints().docs[0], hex8(20));
  assert.ok(!prints().docs.includes(hex8(4)));
});

test('a titles read that fails returns null, so the fold carries the titles it has', async () => {
  const gh = { req: async () => { throw new Error('404'); } };
  assert.equal(await C.readTitles(gh, S, () => {}), null);
});

test('the runner supports --git and --out for local git reads and disk writes', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sc-git-test-'));
  const repo = path.join(tmp, 'repo');
  const out1 = path.join(tmp, 'out1');
  const out2 = path.join(tmp, 'out2');
  const git = (...args) => execFileSync('git', ['-c', 'core.protectNTFS=false', ...args], { cwd: repo, encoding: 'utf8' });
  try {
    mkdirSync(repo);
    git('init', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Tester');
    mkdirSync(path.join(repo, 'sessions', '2026', '07'), { recursive: true });
    writeFileSync(path.join(repo, 'sessions', '2026', '07', '2026-07-01-00000001.json'), JSON.stringify(record(1)));
    git('add', '.');
    git('commit', '-m', 'add record');
    git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');

    const env = { ...process.env, GH_TOKEN: '', GH_WRITE_TOKEN: '', GITHUB_TOKEN: '' };
    const runner = path.join(repoRoot, 'node', 'sessions-crawl.mjs');
    const res1 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out1], { env, encoding: 'utf8' });
    assert.match(res1, /Wrote: state\/sessions\.json/);
    assert.ok(existsSync(path.join(out1, 'state', 'sessions.json')));
    assert.ok(existsSync(path.join(out1, 'state', 'session-menu.json')));
    assert.ok(existsSync(path.join(out1, 'state', 'reply-prints.json')));
    const cacheDoc = JSON.parse(readFileSync(path.join(out1, 'state', 'sessions.json'), 'utf8'));
    assert.equal(cacheDoc.rows.length, 1);
    assert.equal(cacheDoc.rows[0].id, '00000001');

    // Simulate committing the generated state back into the repo at origin/main
    mkdirSync(path.join(repo, 'state'), { recursive: true });
    writeFileSync(path.join(repo, 'state', 'sessions.json'), readFileSync(path.join(out1, 'state', 'sessions.json')));
    writeFileSync(path.join(repo, 'state', 'session-menu.json'), readFileSync(path.join(out1, 'state', 'session-menu.json')));
    writeFileSync(path.join(repo, 'state', 'reply-prints.json'), readFileSync(path.join(out1, 'state', 'reply-prints.json')));
    git('add', '.');
    git('commit', '-m', 'Update sessions cache');
    git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');

    // Second pass over the updated origin/main writes nothing
    const res2 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out2], { env, encoding: 'utf8' });
    assert.match(res2, /No material change; nothing to commit\./);
    assert.ok(!existsSync(path.join(out2, 'state', 'sessions.json')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
