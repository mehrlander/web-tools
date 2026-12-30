// kits/session-record.js against fixtures written by the reference assembler
// (web-tools-private sessions/tools/shards.py, prepare over three Stops, the
// third of which edits a middle row of `calls`), and the readers that use it:
// the sessions crawl and python/doc-reads.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { GIT_ENV, scratchRepo } from './scratch-git.mjs';

const FIX = path.join(repoRoot, 'node/test/fixtures/session-shards');
const REL = 'sessions/2026/11/2026-11-29-abcdef12.json';
const files = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.set(path.relative(FIX, full).split(path.sep).join('/'), readFileSync(full));
  }
})(FIX);
const head = JSON.parse(files.get(REL).toString('utf8'));
const whole = JSON.parse(files.get('whole.json').toString('utf8'));
const R = loadKit('session-record.js').SessionRecord;
const read = async (p) => files.get(p) ?? null;

test('the fixture is a sharded head whose third shard edits a middle row', () => {
  assert.equal(head.format, 'sharded/1');
  assert.equal(head.shards.length, 3);
  const ops = JSON.parse(files.get(head.shards[2].path).toString('utf8')).ops.calls;
  assert.ok(ops.some(op => op.del > 0 && op.at > 0 && op.at + op.del < whole.calls.length));
});

test('a sharded head assembles to its whole record, in key order and byte for byte', async () => {
  const rec = await R.assemble(head, read);
  assert.deepEqual(rec, whole);
  assert.deepEqual(Object.keys(rec), Object.keys(whole));
  const bytes = Buffer.from(JSON.stringify(rec, null, 2) + '\n');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), head.record_sha256);
});

test('reads may answer with text, bytes or an ArrayBuffer, one shard at a time or all at once', async () => {
  const asText = async (p) => files.get(p)?.toString('utf8') ?? null;
  const asBuffer = async (p) => { const b = files.get(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  assert.deepEqual(await R.assemble(head, asText, { pool: 1 }), whole);
  assert.deepEqual(await R.assemble(head, asBuffer, { pool: 8 }), whole);
});

test('a whole record is returned as read, without a single read', async () => {
  let reads = 0;
  assert.equal(await R.assemble(whole, async () => { reads++; return null; }), whole);
  assert.equal(reads, 0);
});

test('a shard that does not match its sha256 is refused', async () => {
  const bad = async (p) => p === head.shards[1].path ? Buffer.from(files.get(p).toString('utf8').replace('second ask', 'second asK')) : files.get(p);
  await assert.rejects(R.assemble(head, bad), /0002\.json does not match its sha256/);
});

test('a missing shard is refused, whether the read answers null or 404', async () => {
  const gone = head.shards[0].path;
  await assert.rejects(R.assemble(head, async (p) => p === gone ? null : files.get(p)), /missing shard .*0001\.json/);
  await assert.rejects(R.assemble(head, async (p) => { if (p === gone) throw Object.assign(new Error('Not Found'), { status: 404 }); return files.get(p); }),
    /missing shard .*0001\.json/);
});

test('an op out of range is refused', () => {
  assert.throws(() => R.applyOps({ calls: [1, 2] }, { calls: [{ at: 1, del: 2, rows: [] }] }), /out of range on calls/);
  assert.deepEqual(R.applyOps({ calls: [1, 2, 3] }, { calls: [{ at: 1, del: 1, rows: ['b'] }, { at: 3, del: 0, rows: [4] }] }), { calls: [1, 'b', 3, 4] });
});

// ── A changed agent as a patch of its row ──────────────────────────────────
// fixtures/session-patches is prepare over four Stops, the last two with
// patches on: a longer list, then an agent inserted before a patched one, with
// keys dropped, added and reordered.

const PATCHED = path.join(repoRoot, 'node/test/fixtures/session-patches');
const patchedFile = (p) => readFileSync(path.join(PATCHED, p));
const patchedHead = JSON.parse(patchedFile('sessions/2026/12/2026-12-12-fedcba98.json'));
const patchedShard = (n) => JSON.parse(patchedFile(patchedHead.shards[n].path));

test('a session of whole-row and patch shards assembles byte for byte', async () => {
  const parts = patchedHead.shards.map((s, n) => (patchedShard(n).ops.agents || []).flatMap(op => Object.keys(op.patch || { rows: 1 })));
  assert.deepEqual(parts[1], ['rows']);
  assert.deepEqual([...new Set(parts[2].concat(parts[3]))].sort(), ['drop', 'keys', 'lists', 'rows', 'set']);
  const rec = await R.assemble(patchedHead, async (p) => patchedFile(p));
  assert.equal(JSON.stringify(rec, null, 2) + '\n', patchedFile('whole.json').toString('utf8'));
  assert.equal(createHash('sha256').update(JSON.stringify(rec, null, 2) + '\n').digest('hex'), patchedHead.record_sha256);
});

test('an op or a patch this reader does not know, or that does not fit, is refused', () => {
  const row = { id: 'a', n: 1, calls: [1, 2] };
  const patch = (p, more) => ({ at: 0, id: 'a', patch: p, ...more });
  for (const [op, says] of [
    [{ at: 0, del: 0 }, /an op on agents with at, del, which this page does not know\. Reload/],
    [{ at: 0, del: 0, rows: [], more: 1 }, /does not know/], [patch({ move: 1 }), /a patch on agents a with move, which this page does not know/],
    [patch({}, { id: 'b' }), /does not find row b/], [patch({}, { at: 1 }), /does not find/], [patch({ drop: ['x'] }), /drops x/],
    [patch({ lists: { n: [[0, 0, [1]]] } }), /not a list/], [patch({ lists: { calls: [[1, 2, []]] } }), /out of range on agents a\.calls/],
    [patch({ keys: ['id', 'n'] }), /orders keys/],
  ]) {
    const state = { agents: [row] };
    assert.throws(() => R.applyOps(state, { agents: [op] }), says);
    assert.deepEqual(state, { agents: [{ id: 'a', n: 1, calls: [1, 2] }] });
  }
});

test('shard paths are never record paths', async () => {
  const win = { GH: (await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href)).default };
  for (const f of ['lib/kits/csv.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js'])
    new Function('window', readFileSync(path.join(repoRoot, f), 'utf8'))(win);
  for (const p of files.keys()) if (p.startsWith('sessions/shards/')) {
    assert.equal(win.RepoSessionsCache.isRecordPath(p), false, p);
  }
  assert.equal(win.RepoSessionsCache.isRecordPath(REL), true);
});

// ── What the owner typed ───────────────────────────────────────────────────

const META = '\n<ADDITIONAL_METADATA>\nThe current local time is noon.\n</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>\nmodel\n</USER_SETTINGS_CHANGE>';
const asked = (more = {}) => ({ format: 'local-conversation/2', engine: 'antigravity',
  opening_ask: '<USER_REQUEST>\nFind the caf\u00e9 page\n</USER_REQUEST>' + META,
  prompts: [{ at: '1', text: '<USER_REQUEST>\nFind the caf\u00e9 page\n</USER_REQUEST>' + META }, { at: '2', text: 'plain' }], ...more });

test('an Antigravity prompt reads as the owner typed it, and keeps the stored text beside it', () => {
  const sent = asked().prompts[0].text, rec = R.ownerText(asked());
  assert.equal(rec.opening_ask, 'Find the caf\u00e9 page');
  assert.deepEqual(rec.prompts, [{ at: '1', text: 'Find the caf\u00e9 page', as_sent: sent }, { at: '2', text: 'plain' }]);
  assert.deepEqual(R.ownerText(structuredClone(rec)), rec, 'a second pass changes nothing');
});

test('no other record is unwrapped, and a tag inside a prompt is left alone', () => {
  for (const more of [{ engine: 'codex' }, { engine: undefined, format: undefined }])
    assert.deepEqual(R.ownerText(asked(more)), asked(more));
  const quoting = 'Why does <USER_REQUEST>x</USER_REQUEST> show?';
  assert.equal(R.requestText(asked(), quoting), quoting);
  assert.equal(R.requestText(asked(), '<USER_REQUEST>never closed'), '<USER_REQUEST>never closed');
});

// ── The crawl reads a head by its blob and its shards by the listing's shas ──

test('the sessions crawl lists the head alone and assembles it from the same tree', async () => {
  const win = { GH: (await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href)).default };
  for (const f of ['lib/kits/csv.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
                   'lib/kits/session-record.js', 'lib/kits/sessions-crawl.js'])
    new Function('window', readFileSync(path.join(repoRoot, f), 'utf8'))(win);
  const { RepoSessionsCache: S, SessionsCrawl: C } = win;
  const blobs = new Map(), tree = [];
  for (const [p, b] of files) if (p.startsWith('sessions/')) {
    const sha = createHash('sha1').update(b).digest('hex');
    blobs.set(sha, b); tree.push({ path: p, type: 'blob', sha });
  }
  const reg = {
    req: async (p) => p.startsWith('git/blobs/') ? { content: blobs.get(p.slice(10)).toString('base64') } : { tree },
    decode: (b64) => Buffer.from(b64, 'base64').toString('utf8'),
  };
  const listing = await C.listRecords(reg, S);
  assert.deepEqual(listing.map(e => e.path), [REL]);
  assert.deepEqual(await C.readRecord(reg, listing[0].sha, listing.shardShas), whole);
  // A shard the listing does not hold fails the record rather than halving it.
  await assert.rejects(C.readRecord(reg, listing[0].sha, new Map()), /missing shard/);
});

// ── python/doc-reads.py assembles a head from the same ref ──────────────────

test('doc-reads.py counts a sharded record and skips one whose shard is bad', () => {
  const store = mkdtempSync(path.join(os.tmpdir(), 'doc-reads-shards-'));
  try {
    const git = (...a) => execFileSync('git', ['-C', store, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    cpSync(path.join(FIX, 'sessions'), path.join(store, 'sessions'), { recursive: true });
    // Another session's whole record beside it, so the run has a session either way.
    writeFileSync(path.join(store, 'sessions/2026/11/2026-11-29-00000000.json'),
      JSON.stringify({ ...whole, session_id: '00000000-0000-0000-0000-000000000000' }));
    git('add', '-A'); git('commit', '-q', '-m', 'records');
    const run = () => {
      const out = path.join(store, 'out.json');
      const r = spawnSync('python3', [path.join(repoRoot, 'python/doc-reads.py'), store, '--ref', 'main',
        '--repo', 'mehrlander/fixture=' + store, '-o', out], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return { doc: JSON.parse(readFileSync(out, 'utf8')), stderr: r.stderr };
    };
    let r = run();
    assert.equal(r.doc.sessions, 2);
    assert.doesNotMatch(r.stderr, /skipped/);
    const shard = path.join(store, head.shards[2].path);
    writeFileSync(shard, readFileSync(shard, 'utf8').replace('Write e', 'Write E'));
    git('commit', '-q', '-am', 'tamper');
    r = run();
    assert.equal(r.doc.sessions, 1);
    assert.match(r.stderr, /skipped unreadable record sessions\/2026\/11\/2026-11-29-abcdef12\.json: .*sha256/);
  } finally { rmSync(store, { recursive: true, force: true }); }
});

test('doc-reads.py reads a session of patches, and skips one with an op it does not know', () => {
  const REC = 'sessions/2026/12/2026-12-12-fedcba98.json', last = patchedHead.shards[3].path;
  const store = scratchRepo({ files: Object.fromEntries([REC, ...patchedHead.shards.map(s => s.path)].map(p => [p, patchedFile(p)])) });
  const out = path.join(store.dir, 'out.json');
  const run = () => spawnSync('python3', [path.join(repoRoot, 'python/doc-reads.py'), store.dir, '--ref', 'main',
    '--repo', 'mehrlander/fixture=' + store.dir, '-o', out], { encoding: 'utf8', env: GIT_ENV });
  const read = run();
  assert.equal(read.status, 0, read.stderr);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).sessions, 1);
  assert.doesNotMatch(read.stderr, /skipped/);
  const later = patchedFile(last).toString('utf8').replace('"patch":', '"later":'), h = structuredClone(patchedHead);
  h.shards[3].sha256 = createHash('sha256').update(later).digest('hex');
  store.commit('A later op', { [last]: later, [REC]: h });
  assert.match(run().stderr, /skipped unreadable record .*fedcba98\.json: unknown op on agents: at, id, later/);
});

test('a shard whose bytes are not UTF-8 is refused even when its sha256 matches', async () => {
  const good = files.get(head.shards[1].path), at = good.indexOf('second ask');
  assert.ok(at > 0);
  const bad = Buffer.from(good); bad[at] = 0xff;
  const h = structuredClone(head);
  h.shards[1].sha256 = createHash('sha256').update(bad).digest('hex');
  if ('bytes' in h.shards[1]) h.shards[1].bytes = bad.length;
  await assert.rejects(R.assemble(h, async (p) => p === h.shards[1].path ? bad : files.get(p)), TypeError);
});
