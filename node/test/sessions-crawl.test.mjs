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
import { repoRoot } from '../repo-root.mjs';

const read = (...p) => readFileSync(path.join(repoRoot, ...p), 'utf8');
const shellSrc = read('app', 'index.html');
const runnerSrc = read('node', 'sessions-crawl.mjs');
const workflowSrc = read('.github', 'workflows', 'activity-cache.yml');

// gh-api.js's codec, which the app and the runner both have booted: the reply
// prints are base64'd through it.
const { default: GH } = await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href);
const win = { GH };
for (const f of ['lib/kits/csv.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
                 'lib/kits/session-index.js', 'lib/kits/crawl-runs.js', 'lib/kits/session-record.js', 'lib/kits/sessions-crawl.js'])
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

// Its own copy of the reader left a 2 s timer running after every --git pass.
test('the runner reads git through the shared batch reader', () => {
  const runner = readFileSync(path.join(repoRoot, 'node', 'sessions-crawl.mjs'), 'utf8');
  assert.match(runner, /import \{[^}]*createGitBatch[^}]*\} from '\.\/git-gh\.mjs'/);
  assert.doesNotMatch(runner, /function createGitBatch/);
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
  const unavailable = new Set(), refused = new Set();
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
      if (p.startsWith('git/blobs/')) {
        reads.push(p);
        if (unavailable.has(p.slice(10))) throw new Error('record temporarily unavailable');
        return { content: Buffer.from(blobs.get(p.slice(10))).toString('base64') };
      }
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
        order.push('save ' + p); writes.push(p);
        if (refused.has(p)) throw Object.assign(new Error('503'), { status: 503 });
        // A shard is saved as its compact text; a later read parses it.
        files[p] = { doc: JSON.parse(typeof doc === 'string' ? doc : JSON.stringify(doc)), sha: 'w' + (++w) };
        return { content: { sha: files[p].sha } };
      },
      readTitles: async () => null, loadIndex: async () => X, runs: CrawlRuns, warn: () => {},
      onBuilt: (b) => order.push('built:' + b.complete),
      ...opts,
    });
    return { ...r, reads: reads.length, writes: [...writes], order };
  };
  const reindex = async () => C.reindex({
    reg, listing: await C.listRecords(reg, S), loadIndex: async () => X, warn: () => {},
    readFold: async (p) => files[p] || null,
    saveFold: async (p, doc) => { files[p] = { doc: JSON.parse(typeof doc === 'string' ? doc : JSON.stringify(doc)), sha: 'w' + (++w) }; return {}; },
  });
  return { put, pass, reindex, files, tree, unavailable, refused, reg };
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

test('an Antigravity wrapper reaches neither the ask nor the index, nor stays on a carried ask', async () => {
  // Without the wrapper is kits/session-record.js, requestText.
  const ask = '<USER_REQUEST>\n' + 'Look at the vermilion page. '.repeat(20) + '\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nchartreuse\n</ADDITIONAL_METADATA>';
  const s = store([record(1, { format: 'local-conversation/2', assistant: 'gemini', engine: 'antigravity',
    short: '991771759e3098e9', session_id: '991771759e3098e9-x', opening_ask: ask, prompts: [{ text: ask }] })]);
  await s.pass();
  const shard = Object.entries(s.files).find(([p]) => p.startsWith('state/sessions-index/'))[1].doc;
  assert.deepEqual([...X.search([shard], 'vermilion')], ['991771759e3098e9']);
  assert.deepEqual([...X.search([shard], 'chartreuse')], []);
  const row = s.files[S.CACHE_PATH].doc.rows[0];
  assert.match(row.ask, /^Look at the vermilion page\./);
  row.ask = ask.slice(0, 240);   // as the summarizer cut it before the wrapper came off
  const again = await s.pass();
  assert.equal(again.reads, 0);
  assert.match(again.doc.rows[0].ask, /^Look at the vermilion page\./);
  assert.equal(again.committed, true);
  assert.equal((await s.pass()).committed, false, 'settled after one pass');
});

test('a title one session listed names another, with no export read', async () => {
  const id = 'session_01Listed';
  const child = record(1, { agent_session: 'https://claude.ai/code/' + id });
  const s = store([record(0, { calls: [{ name: 'mcp__claude-code-remote__list_sessions', at: '2026-12-24T01:00:00Z', ok: true,
    body: '{"ccr":{"data":[{"id":"' + id + '", "title":"Bakery ledger"}, {"id":"session_01Elsewhere", "title":"No record here"}]}}' }] }), child]);
  const r = await s.pass();
  assert.equal(r.doc.rows.find(x => x.agent.endsWith(id)).title, 'Bakery ledger');
  assert.equal(r.titlesAt, '2026-12-24');
  assert.equal(r.doc.titlesFrom, S.SEEN_PATH);
  assert.deepEqual(Object.keys(s.files[S.SEEN_PATH].doc.titles), ['session_01Elsewhere', id]);
  // A later pass that reads only the named session still knows its title.
  s.put({ ...child, ended: '2026-12-24T02:00:00Z' });
  const again = await s.pass();
  assert.equal(again.reads, 1);
  assert.equal(again.doc.rows.find(x => x.agent.endsWith(id)).title, 'Bakery ledger');
  assert.ok(!again.writes.includes(S.SEEN_PATH), 'nothing new to keep');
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

test('a capped pass says it was not complete, before the cache is written', async () => {
  const s = store(Array.from({ length: 30 }, (_, i) => record(i)));
  const r = await s.pass({ maxFetch: 10 });
  assert.equal(r.reads, 10);
  assert.equal(r.deferred, 20);
  assert.equal(r.complete, false);
  assert.ok(r.order.indexOf('built:false') < r.order.indexOf('save ' + S.CACHE_PATH), 'so a failed save of it cannot skip onBuilt');
});

test('a month whose shard was not saved is read again, and the pass does not call itself complete', async () => {
  const talk = (n) => record(n, { schema: 4, prompts: [{ at: record(n).started, text: 'marmalade ' + n }] });
  const s = store([talk(1), talk(2)]), shard = X.shardPath('2026-07');
  const failed = [], searched = () => Object.keys(X.readShard(s.files[shard]?.doc || null)).length;
  s.refused.add(shard);
  const one = await s.pass({ onFailure: ({ phase }) => failed.push(phase) });
  assert.deepEqual(failed, ['search']);
  assert.equal(one.complete, false);
  assert.equal(one.committed, true, 'the cache still holds its rows');
  assert.ok(one.order.includes('built:false'));
  s.refused.clear();
  const two = await s.pass();
  assert.equal(two.reads, 2, 'read again, though no record moved');
  assert.equal(searched(), 2);
  assert.equal(two.complete, true);
  assert.equal((await s.pass()).reads, 0, 'and then at rest');
});

test('titles seen in a record are read again when they could not be saved', async () => {
  const s = store([record(1), record(2, { calls: [{ name: 'mcp__claude-code-remote__get_session', ok: true, at: record(2).ended,
    body: JSON.stringify({ id: 'session_01T' + hex8(1), title: 'Pick the marmalade' }) }] })]);
  s.refused.add(S.SEEN_PATH);
  assert.equal((await s.pass()).complete, false);
  s.refused.clear();
  assert.equal((await s.pass()).reads, 1, 'the one that names a title');
  assert.match(JSON.stringify(s.files[S.SEEN_PATH].doc), /Pick the marmalade/);
});

test('a record that cannot be read is reported with its path', async () => {
  const s = store([record(1), record(2)]), failed = [];
  s.unavailable.add('b2');
  await s.pass({ onFailure: ({ phase, path }) => failed.push([phase, path]) });
  assert.deepEqual(failed, [['records', recordPath(record(2))]]);
});

test('a file list GitHub cut short is read folder by folder, never taken as the whole', async () => {
  const s = store([record(1), record(800)]);
  const whole = s.tree.map((e) => ({ ...e }));
  const dir = (path, sha) => ({ path, sha, type: 'tree' });
  const cut = (at) => at === 'main' || at === 'sess';
  const reg = { req: async (p) => {
    const at = p.slice('git/trees/'.length).replace('?recursive=1', ''), all = p.endsWith('?recursive=1');
    if (all && cut(at)) return { truncated: true, tree: whole.slice(0, 1) };
    if (at === 'main') return { tree: [dir('inquiries', 'inq'), dir('sessions', 'sess'), dir('state', 'st')] };
    if (at === 'sess') return { tree: [dir('2026', 'y')] };
    if (at === 'y') return { tree: whole.map((e) => ({ ...e, path: e.path.slice('sessions/2026/'.length) })) };
    if (at === 'st') return { tree: [{ path: 'files.json', type: 'blob', sha: 'f', size: 9 }] };
    throw new Error('not asked for: ' + p);
  } };
  const listing = await C.listRecords(reg, S);
  assert.deepEqual(listing.map((e) => e.path).sort(), whole.map((e) => e.path).sort());
  assert.equal(listing.stateSizes.get('state/files.json'), 9);
  await assert.rejects(C.listRecords({ req: async () => ({ truncated: true, tree: [] }) }, S), /cut the list of files short/);
});

test('a bounded caller checkpoints source-only progress and reaches a later semantic change', async () => {
  const s = store([record(0), record(1, { calls: [{ output: 'old native evidence' }] }),
    record(2, { calls: [{ output: 'old native evidence' }] })]);
  await s.pass();
  // Only the oldest change affects the derived cache and search. The two
  // newer records have fresh native evidence without new owner prose.
  s.put(record(2, { calls: [{ output: 'native-only change' }] }));
  s.put(record(1, { calls: [{ output: 'another native-only change' }] }));
  s.put(record(0, { opening_ask: 'later semantic change', prompts: [{ text: 'chartreuse continuation' }] }));

  const unchanged = await s.pass({ maxFetch: 2 });
  assert.equal(unchanged.complete, false);
  assert.equal(unchanged.committed, false, 'the default keeps the semantic change policy');
  assert.equal(unchanged.checkpointed, false);
  assert.deepEqual(unchanged.writes, []);
  assert.equal(S.stalePaths(s.files[S.CACHE_PATH].doc, s.tree).length, 3);

  const first = await s.pass({ maxFetch: 2, checkpointProgress: true });
  assert.equal(first.requested, 2);
  assert.equal(first.read, 2);
  assert.equal(first.deferred, 1);
  assert.equal(first.complete, false);
  assert.equal(first.checkpointed, true);
  assert.deepEqual(first.writes, [S.CACHE_PATH], 'only official source SHA progress changes');
  assert.equal(S.stalePaths(s.files[S.CACHE_PATH].doc, s.tree).length, 1);

  const second = await s.pass({ maxFetch: 2, checkpointProgress: true });
  assert.equal(second.requested, 1);
  assert.equal(second.read, 1);
  assert.equal(second.complete, true);
  assert.equal(second.checkpointed, false);
  assert.equal(S.stalePaths(s.files[S.CACHE_PATH].doc, s.tree).length, 0);
  const shard = Object.entries(s.files).find(([p]) => p.startsWith('state/sessions-index/'));
  assert.deepEqual([...X.search([shard[1].doc], 'chartreuse')], [hex8(0)]);
  const final = await s.pass({ maxFetch: 2, checkpointProgress: true });
  assert.equal(final.complete, true);
  assert.equal(final.requested, 0);
  assert.equal(final.read, 0);
  assert.deepEqual(final.writes, []);
});

test('a failed source read remains incomplete and resumes after successful SHA progress', async () => {
  const s = store([record(0, { calls: [{ output: 'old native evidence' }] }),
    record(1, { calls: [{ output: 'old native evidence' }] })]);
  await s.pass();
  s.put(record(0, { calls: [{ output: 'native evidence zero' }] }));
  s.put(record(1, { calls: [{ output: 'native evidence one' }] }));
  const failedSha = s.tree.find(e => e.path === recordPath(record(0))).sha;
  s.unavailable.add(failedSha);
  const first = await s.pass({ maxFetch: 2, checkpointProgress: true });
  assert.equal(first.requested, 2);
  assert.equal(first.read, 1);
  assert.equal(first.deferred, 0);
  assert.equal(first.complete, false);
  assert.equal(first.checkpointed, true);
  assert.deepEqual(S.stalePaths(s.files[S.CACHE_PATH].doc, s.tree), [recordPath(record(0))]);
  s.unavailable.clear();
  const resumed = await s.pass({ maxFetch: 2, checkpointProgress: true });
  assert.equal(resumed.requested, 1, 'the successful source is not retried');
  assert.equal(resumed.read, 1);
  assert.equal(resumed.complete, true);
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

// ── Filing by turn month, and the reach summary ────────────────────────────

test('a session that talks across two months is filed in both, and the reach summary counts each', async () => {
  // Started in July, spoke again in August: the August talk belongs to the
  // August shard, which is what makes "the newest month" mean recent talk.
  const standing = record(0, {
    prompts: [{ at: '2026-07-01T00:10:00Z', text: 'a cobalt question in july' },
              { at: '2026-08-03T09:00:00Z', text: 'a saffron question in august' }],
    replies: [{ at: '2026-07-01T00:11:00Z', text: 'july answer' },
              { at: '2026-08-03T09:01:00Z', text: 'august answer here' }],
  });
  const s = store([standing, record(1)]);
  const r = await s.pass();
  assert.ok(r.writes.includes('state/sessions-index/2026-07.json'));
  assert.ok(r.writes.includes('state/sessions-index/2026-08.json'));
  const jul = s.files['state/sessions-index/2026-07.json'].doc;
  const aug = s.files['state/sessions-index/2026-08.json'].doc;
  assert.equal(aug.v, X.TURN_V);
  assert.deepEqual(aug.docs, ['00000000']);
  assert.deepEqual([...X.search([aug], 'saffron')], ['00000000']);
  assert.deepEqual([...X.search([aug], 'cobalt')], [], 'July talk stays in July');
  assert.deepEqual([...X.search([jul, aug], 'cobalt saffron')], ['00000000'], 'AND across months still matches');
  const reach = s.files['state/search-reach.json'].doc;
  assert.deepEqual(reach.lanes.sessions.months['2026-08'],
    { sessions: 1, prompts: 1, replies: 1, words: 8, bytes: JSON.stringify(aug).length });
  assert.equal(reach.lanes.sessions.months['2026-07'].sessions, 2);
});

test('a later pass that adds talk to a running session rewrites only the months it spoke in', async () => {
  const base = { prompts: [{ at: '2026-07-01T00:10:00Z', text: 'first words' }] };
  const s = store([record(0, base), record(1)]);
  await s.pass();
  s.put(record(0, { prompts: [...base.prompts, { at: '2026-08-02T00:00:00Z', text: 'viridian later' }] }));
  const r = await s.pass();
  assert.ok(r.writes.includes('state/sessions-index/2026-08.json'));
  assert.ok(!r.writes.includes('state/sessions-index/2026-07.json'), 'July did not move');
  assert.ok(r.writes.includes('state/search-reach.json'));
  const reach = s.files['state/search-reach.json'].doc;
  assert.deepEqual(Object.keys(reach.lanes.sessions.months), ['2026-07', '2026-08']);
  assert.equal(reach.lanes.sessions.months['2026-07'].sessions, 2, 'an unmoved month keeps its count');
});

test('reindex merges two records that share a short id instead of keeping the last', async () => {
  const a = record(0, { prompts: [{ at: '2026-07-01T00:00:00Z', text: 'amber only here' }] });
  const b = record(30, { short: '00000000', session_id: '00000000-y', prompts: [{ at: '2026-07-02T00:00:00Z', text: 'indigo only here' }] });
  const s = store([a, b]);
  const listing = await C.listRecords({ req: async (p) => p.startsWith('git/trees') ? { tree: s.tree.map(e => ({ ...e })) } : null }, S);
  assert.equal(listing.length, 2);
  const files = {};
  const blobs = new Map([[s.tree[0].sha, a], [s.tree[1].sha, b]]);
  const reg = { req: async (p) => ({ content: Buffer.from(JSON.stringify(blobs.get(p.slice(10)))).toString('base64') }),
                decode: (c) => Buffer.from(c, 'base64').toString('utf8') };
  const ri = await C.reindex({ reg, listing, loadIndex: async () => X, warn: () => {},
    readFold: async (p) => files[p] || null,
    saveFold: async (p, doc) => { files[p] = { doc: JSON.parse(typeof doc === 'string' ? doc : JSON.stringify(doc)) }; return {}; } });
  assert.deepEqual(ri.months, ['2026-07']);
  const shard = files['state/sessions-index/2026-07.json'].doc;
  assert.deepEqual([...X.search([shard], 'amber')], ['00000000']);
  assert.deepEqual([...X.search([shard], 'indigo')], ['00000000']);
  assert.deepEqual(shard.n, [[2, 0, 10]], 'counts add up across the two records, opening asks included');
});

// ── Sessions archived out of main ──────────────────────────────────────────

const SHARD_JUL = 'state/sessions-index/2026-07.json';
const talk = (day, text) => ({ prompts: [{ at: `2026-07-0${day}T01:00:00Z`, text }] });

test('a session archived out of main keeps its search entry, and one on main takes its current entry', async () => {
  const s = store([record(0, talk(1, 'cobalt orchard')), record(1, talk(2, 'saffron lantern'))]);
  await s.pass();
  const was = s.files[SHARD_JUL].doc;
  s.tree.splice(s.tree.findIndex(e => e.path === recordPath(record(0))), 1);
  s.put(record(1, talk(2, 'viridian lantern')));
  const r = await s.pass();
  assert.equal(r.complete, true, 'only a complete pass prunes');
  const now = s.files[SHARD_JUL].doc;
  const [gone, here] = [record(0).short, record(1).short];
  assert.deepEqual([...X.search([now], 'cobalt orchard')], [gone]);
  assert.deepEqual(X.readCounts(now)[gone], X.readCounts(was)[gone], 'its counts stand too');
  assert.deepEqual([...X.search([now], 'viridian')], [here]);
  assert.deepEqual([...X.search([now], 'saffron')], [], 'the entry of a session on main is replaced');
  assert.equal(s.files['state/search-reach.json'].doc.lanes.sessions.months['2026-07'].sessions, 2);
  // Back on main with other words: the record wins over the kept entry.
  s.put(record(0, talk(1, 'umber orchard')));
  await s.pass();
  assert.deepEqual([...X.search([s.files[SHARD_JUL].doc], 'cobalt')], []);
  assert.deepEqual([...X.search([s.files[SHARD_JUL].doc], 'umber')], [gone]);
});

test('a session on main still leaves a month before it started', async () => {
  const s = store([record(0, talk(1, 'cobalt'))]);
  await s.pass();
  const june = 'state/sessions-index/2026-06.json';
  s.files[june] = { doc: X.buildShard({ [record(0).short]: new Set(['stray']), eeeeeeee: new Set(['kept']) },
    { [record(0).short]: [1, 0, 1], eeeeeeee: [1, 0, 1] }), sha: 'x' };
  s.put(record(2, { prompts: [{ at: '2026-06-30T23:59:00Z', text: 'early words' }] }));
  await s.pass();
  assert.deepEqual([...X.search([s.files[june].doc], 'kept')], ['eeeeeeee']);
  assert.deepEqual([...X.search([s.files[june].doc], 'stray')], []);
});

test('reindex keeps what the shard holds for an archived session', async () => {
  const s = store([record(0, talk(1, 'cobalt orchard')), record(1, talk(2, 'saffron lantern'))]);
  await s.pass();
  s.tree.splice(s.tree.findIndex(e => e.path === recordPath(record(0))), 1);
  s.put(record(1, talk(2, 'viridian lantern')));
  await s.reindex();
  const now = s.files[SHARD_JUL].doc;
  assert.deepEqual([...X.search([now], 'cobalt')], [record(0).short]);
  assert.deepEqual([...X.search([now], 'saffron')], []);
  assert.deepEqual([...X.search([now], 'viridian')], [record(1).short]);
});

test('the reach summary recounts a month whose shard was restored by hand', async () => {
  const s = store([record(0, talk(1, 'cobalt'))]);
  await s.pass();
  const restored = X.buildShard({ ...X.readShard(s.files[SHARD_JUL].doc), eeeeeeee: new Set(['kept']) },
    { ...X.readCounts(s.files[SHARD_JUL].doc), eeeeeeee: [1, 1, 5] });
  s.files[SHARD_JUL] = { doc: restored, sha: 'x' };
  s.tree.push({ path: SHARD_JUL, type: 'blob', sha: 'x', size: X.shardText(restored).length });
  s.put(record(3, { prompts: [{ at: '2026-08-01T00:00:00Z', text: 'august words' }], opening_ask: '' }));
  await s.pass();
  assert.equal(s.files['state/search-reach.json'].doc.lanes.sessions.months['2026-07'].sessions,
    s.files[SHARD_JUL].doc.docs.length);
  assert.ok(s.files[SHARD_JUL].doc.docs.includes('eeeeeeee'));
});

test('the chats lane counts each month once and rereads only a month whose layers moved', async () => {
  const blobs = { s1: [{ url: 'u1' }, { url: 'u2' }], c1: [{ url: 'u2' }, { url: 'u3' }], s2: [{ url: 'u4' }] };
  const reads = [];
  const gh = {
    repo: 'mehrlander/chat-histories',
    req: async (p) => {
      if (p.startsWith('git/trees/')) return { tree: [
        { type: 'blob', path: 'summaries/by-month/2026-07.json', sha: 's1', size: 100 },
        { type: 'blob', path: 'catalog/by-month/2026-07.json', sha: 'c1', size: 50 },
        { type: 'blob', path: 'summaries/by-month/2026-08.json', sha: 's2', size: 30 },
        { type: 'blob', path: 'catalog/frontier.json', sha: 'f', size: 9 }] };
      reads.push(p);
      return { content: JSON.stringify(blobs[p.slice(10)]) };
    },
    decode: (c) => c,
  };
  const lane = await C.readChatReach(gh, null, () => {});
  assert.equal(lane.months['2026-07'].chats, 3, 'a chat in both layers counts once');
  assert.equal(lane.months['2026-07'].bytes, 150);
  assert.equal(reads.length, 3);
  reads.length = 0;
  const again = await C.readChatReach(gh, lane, () => {});
  assert.deepEqual(again, lane);
  assert.equal(reads.length, 0, 'unmoved months are not reread');
});

test('the runner supports --git and --out for local git reads and disk writes', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sc-git-test-'));
  const repo = path.join(tmp, 'repo');
  const out1 = path.join(tmp, 'out1');
  const out2 = path.join(tmp, 'out2');
  const out3 = path.join(tmp, 'out3');
  const git = (...args) => execFileSync('git', ['-c', 'core.protectNTFS=false', ...args], { cwd: repo, encoding: 'utf8' });
  try {
    mkdirSync(repo);
    git('init', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Tester');
    mkdirSync(path.join(repo, 'sessions', '2026', '07'), { recursive: true });
    for (const n of [0, 1, 2])
      writeFileSync(path.join(repo, recordPath(record(n))), JSON.stringify(record(n)));
    git('add', '.');
    git('commit', '-m', 'add record');
    git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');

    const env = { ...process.env, GH_TOKEN: '', GH_WRITE_TOKEN: '', GITHUB_TOKEN: '' };
    const runner = path.join(repoRoot, 'node', 'sessions-crawl.mjs');
    const reportPath = path.join(tmp, 'result.json');
    // --reindex rebuilds the shards and the reach summary and nothing else.
    const out4 = path.join(tmp, 'out4');
    const res4 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out4, '--reindex'], { env, encoding: 'utf8' });
    assert.match(res4, /3 records reindexed into 1 months/);
    assert.ok(!existsSync(path.join(out4, 'state', 'sessions.json')), 'a reindex leaves the cache alone');
    const reach = JSON.parse(readFileSync(path.join(out4, 'state', 'search-reach.json'), 'utf8'));
    assert.equal(reach.lanes.sessions.months['2026-07'].sessions, 3);
    const shardText = readFileSync(path.join(out4, 'state', 'sessions-index', '2026-07.json'), 'utf8');
    assert.ok(!shardText.includes('\n'), 'a shard is written compact');
    assert.equal(reach.lanes.sessions.months['2026-07'].bytes, shardText.length);

    // A derived write can fail after the main cache was built. The shared
    // browser fold catches that failure, but a publisher needs a failed run
    // without a completion report, followed by a normal retry.
    const blockedOutput = path.join(out1, 'state', 'session-menu.json');
    mkdirSync(blockedOutput, { recursive: true });
    writeFileSync(reportPath, JSON.stringify({ complete: true }));
    assert.throws(() => execFileSync(process.execPath, [runner, '--git', repo, '--out', out1,
      '--result', reportPath, '--max-fetch', '3'], { env, stdio: 'pipe' }), /Session cache outputs failed: menu/);
    assert.ok(!existsSync(reportPath), 'a failed derived write cannot certify completion');
    rmSync(blockedOutput, { recursive: true });
    const res1 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out1, '--result', reportPath, '--max-fetch', '2'], { env, encoding: 'utf8' });
    assert.match(res1, /Wrote: .*state\/sessions\.json/);
    assert.ok(existsSync(path.join(out1, 'state', 'sessions.json')));
    assert.ok(existsSync(path.join(out1, 'state', 'session-menu.json')));
    assert.ok(existsSync(path.join(out1, 'state', 'reply-prints.json')));
    const cacheDoc = JSON.parse(readFileSync(path.join(out1, 'state', 'sessions.json'), 'utf8'));
    assert.equal(cacheDoc.rows.length, 2);
    assert.equal(cacheDoc.rows[0].id, '00000002');
    const firstReport = JSON.parse(readFileSync(reportPath, 'utf8'));
    assert.deepEqual(firstReport, { schema: 'sessions-crawl-result/1', complete: false,
      total: 3, requested: 2, read: 2, deferred: 1, checkpointed: false,
      written: ['state/reply-prints.json', 'state/search-reach.json', 'state/session-menu.json', 'state/sessions-index/2026-07.json', 'state/sessions.json'] });
    assert.ok(!existsSync(path.join(out1, 'result.json')), 'the result is outside the publishable output');

    // Simulate committing the generated state back into the repo at origin/main
    const publish = (out, report) => {
      for (const p of report.written) {
        mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
        writeFileSync(path.join(repo, p), readFileSync(path.join(out, p)));
      }
      git('add', '.');
      git('commit', '-m', 'Update sessions cache');
      git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');
    };
    publish(out1, firstReport);

    // The second bounded pass reaches the deferred record. A later no-op
    // reports complete without pretending the first bounded pass was one.
    execFileSync(process.execPath, [runner, '--git', repo, '--out', out2, '--result', reportPath, '--max-fetch=2'], { env, encoding: 'utf8' });
    const secondReport = JSON.parse(readFileSync(reportPath, 'utf8'));
    assert.equal(secondReport.complete, true);
    assert.equal(secondReport.total, 3);
    assert.equal(secondReport.requested, 1);
    assert.equal(secondReport.read, 1);
    assert.equal(JSON.parse(readFileSync(path.join(out2, 'state', 'sessions.json'))).rows.length, 3);
    publish(out2, secondReport);
    const res3 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out3, '--result', reportPath, '--max-fetch', '2'], { env, encoding: 'utf8' });
    assert.match(res3, /No material change; nothing to commit\./);
    assert.ok(!existsSync(path.join(out3, 'state', 'sessions.json')));
    assert.deepEqual(JSON.parse(readFileSync(reportPath, 'utf8')), {
      schema: 'sessions-crawl-result/1', complete: true, total: 3, requested: 0,
      read: 0, deferred: 0, checkpointed: false, written: [] });

    assert.throws(() => execFileSync(process.execPath, [runner, '--git', repo, '--out', out3,
      '--max-fetch', '0'], { env, stdio: 'pipe' }), /positive integer/);
    assert.throws(() => execFileSync(process.execPath, [runner, '--git', repo, '--out', out2,
      '--result', path.join(out2, 'result.json')], { env, stdio: 'pipe' }), /outside the cache output/);
    assert.throws(() => execFileSync(process.execPath, [runner, '--git', path.join(tmp, 'missing'),
      '--out', out2, '--result', reportPath], { env, stdio: 'pipe' }));
    assert.ok(!existsSync(reportPath), 'a failed invocation removes the stale completion report');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('the runner reads concurrent multi-byte UTF-8 records accurately over git cat-file --batch', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sc-batch-utf8-'));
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
    // 10 records (> pool 6) with multi-byte UTF-8 characters (emojis + en dashes)
    // so byte lengths exceed UTF-16 code unit counts.
    const count = 10;
    for (let n = 0; n < count; n++) {
      const marker = `🟢 👁️‍🗨️ – record ${n} — café batchutf8-${n}`;
      const rec = record(n, {
        opening_ask: marker,
        prompts: [{ text: marker }],
        replies: [{ text: `reply ${n}: ${marker}` }],
      });
      writeFileSync(path.join(repo, recordPath(rec)), JSON.stringify(rec), 'utf8');
    }
    git('add', '.');
    git('commit', '-m', 'add utf8 records');
    git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');

    const env = { ...process.env, GH_TOKEN: '', GH_WRITE_TOKEN: '', GITHUB_TOKEN: '' };
    const runner = path.join(repoRoot, 'node', 'sessions-crawl.mjs');
    const reportPath = path.join(tmp, 'result.json');

    const res1 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out1, '--result', reportPath], { env, encoding: 'utf8' });
    assert.match(res1, /10 records listed; read 10\./);
    const cacheDoc = JSON.parse(readFileSync(path.join(out1, 'state', 'sessions.json'), 'utf8'));
    assert.equal(cacheDoc.rows.length, count);
    for (let n = 0; n < count; n++) {
      const row = cacheDoc.rows.find(r => r.id === hex8(n));
      assert.ok(row, `row ${hex8(n)} present`);
      assert.equal(row.ask, `🟢 👁️‍🗨️ – record ${n} — café batchutf8-${n}`);
    }
    const shard = JSON.parse(readFileSync(path.join(out1, 'state', 'sessions-index', '2026-07.json'), 'utf8'));
    assert.equal(X.search([shard], 'batchutf8').size, count);

    for (const p of JSON.parse(readFileSync(reportPath, 'utf8')).written) {
      mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
      writeFileSync(path.join(repo, p), readFileSync(path.join(out1, p)));
    }
    git('add', '.');
    git('commit', '-m', 'commit state');
    git('update-ref', 'refs/remotes/origin/main', 'refs/heads/main');

    // Second pass exercises readFold() against existing multi-byte UTF-8 state files.
    const res2 = execFileSync(process.execPath, [runner, '--git', repo, '--out', out2, '--result', reportPath], { env, encoding: 'utf8' });
    assert.match(res2, /No material change; nothing to commit\./);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
