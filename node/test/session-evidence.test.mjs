import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot, withTraffic } from './bootstrap.mjs';

function windowWithEvidence() {
  const window = { crypto: webcrypto };
  loadKit('gz-payload.js', { window });
  loadKit('session-evidence.js', { window });
  return window;
}

function packed(data = { calls: [{ at: '2026-11-28T10:00:01Z', name: 'Read', arg: 'source.py', body: 'Exact tool output café' }],
                         source_items: [{ id: 'native-1', data: { text: 'Native evidence 🌳' } }] }) {
  const raw = Buffer.from(JSON.stringify(data));
  const compressed = gzipSync(raw, { mtime: 0 });
  return { schema: 2, format: 'local-conversation/2', short: 'abcdef0123456789', assistant: 'codex', kind: 'user',
    capture: { state: 'complete' }, day: '2026-11-28',
    opening_ask: 'Read the source', prompts: [{ at: '2026-11-28T10:00:00Z', text: 'Read the source' }],
    replies: [{ at: '2026-11-28T10:00:02Z', text: 'The source was read' }],
    calls_total: 1, tools: { Read: 1 },
    evidence_encoding: { format: 'local-evidence-gzip/1', fields: Object.keys(data),
      original_bytes: raw.length, compressed_bytes: compressed.length,
      sha256: createHash('sha256').update(raw).digest('hex'), payload: compressed.toString('base64') } };
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const blobId = bytes => createHash('sha1').update(Buffer.from('blob ' + bytes.length + '\0')).update(bytes).digest('hex');

function chunked(record = packed(), partSize = 11) {
  const compressed = Buffer.from(record.evidence_encoding.payload, 'base64');
  const files = new Map(), chunks = [];
  for (let offset = 0; offset < compressed.length; offset += partSize) {
    const bytes = compressed.subarray(offset, offset + partSize);
    const sidecar = { format: 'local-evidence-chunk/1', sha256: sha256(bytes), bytes: bytes.length, payload: bytes.toString('base64') };
    const raw = Buffer.from(JSON.stringify(sidecar) + '\n');
    const blob = blobId(raw);
    chunks.push({ path: 'sessions/evidence/' + sha256(raw) + '.json', sha256: sidecar.sha256, bytes: bytes.length, blob });
    files.set(blob, raw);
  }
  const encoding = { ...record.evidence_encoding, chunks };
  delete encoding.payload;
  return { record: { ...record, evidence_encoding: encoding }, files,
    load_chunk: async descriptor => files.get(descriptor.blob) };
}

function rewriteSidecar(fixture, change, rawOverride) {
  const descriptor = fixture.record.evidence_encoding.chunks[0];
  const sidecar = JSON.parse(fixture.files.get(descriptor.blob));
  change(sidecar);
  const raw = Buffer.from(rawOverride || JSON.stringify(sidecar) + '\n');
  descriptor.path = 'sessions/evidence/' + sha256(raw) + '.json';
  descriptor.blob = blobId(raw);
  fixture.files.set(descriptor.blob, raw);
}

function technicalText(text) {
  const record = packed({ calls: [] });
  const raw = Buffer.from(text), compressed = gzipSync(raw, { mtime: 0 });
  record.evidence_encoding = { ...record.evidence_encoding, original_bytes: raw.length,
    compressed_bytes: compressed.length, sha256: sha256(raw), payload: compressed.toString('base64') };
  return record;
}

test('verified evidence round-trips without changing inline conversation or source identity', async () => {
  const window = windowWithEvidence();
  const record = packed();
  Object.defineProperty(record, '_blob', { value: 'stored-blob-sha' });
  const [first, second] = await Promise.all([window.SessionEvidence.decode(record), window.SessionEvidence.decode(record)]);
  assert.equal(first, second, 'one full record is shared between simultaneous detail readers');
  assert.equal(first._blob, 'stored-blob-sha');
  assert.equal(first.prompts, record.prompts);
  assert.equal(first.replies, record.replies);
  assert.equal(first.calls[0].body, 'Exact tool output café');
  assert.equal(first.source_items[0].data.text, 'Native evidence 🌳');
  assert.equal('evidence_encoding' in first, false);
  assert.equal('calls' in record, false, 'the archive envelope remains unchanged');
  assert.equal(await window.SessionEvidence.decode(first), first);
});

test('metadata, checksum, size and field collisions reject corrupt evidence', async () => {
  const window = windowWithEvidence();
  for (const [change, expected] of [
    [r => { r.evidence_encoding.format = 'unknown/1'; }, /Unsupported/],
    [r => { r.evidence_encoding.sha256 = '0'.repeat(64); }, /checksum/],
    [r => { r.evidence_encoding.original_bytes++; }, /original size/],
    [r => { r.evidence_encoding.original_bytes = 1; }, /declared size/],
    [r => { r.evidence_encoding.compressed_bytes++; }, /compressed size/],
    [r => { r.evidence_encoding.payload += '!'; }, /metadata/],
    [r => { r.evidence_encoding.fields.push('prompts'); }, /fields/],
    [r => { r.calls = []; }, /fields/],
    [r => { r.evidence_encoding.fields = ['calls']; }, /payload fields/],
  ]) {
    const record = packed();
    change(record);
    await assert.rejects(window.SessionEvidence.decode(record), expected);
  }
});

test('a failed verification can be retried after the source is replaced', async () => {
  const window = windowWithEvidence();
  const record = packed();
  const expected = record.evidence_encoding.sha256;
  record.evidence_encoding.sha256 = '0'.repeat(64);
  await assert.rejects(window.SessionEvidence.decode(record), /checksum/);
  record.evidence_encoding.sha256 = expected;
  assert.equal((await window.SessionEvidence.decode(record)).calls.length, 1);
});

test('cache and prose search do not inflate evidence or report packed calls as an empty observation', () => {
  const window = windowWithEvidence();
  loadKit('csv.js', { window });
  loadKit('closing-state.js', { window });
  loadKit('repo-sessions-cache.js', { window });
  loadKit('session-index.js', { window });
  const record = packed();
  record.files = { 'web-tools/docs/read.md': { Read: 1 } };
  window.SessionEvidence.decode = () => { throw new Error('A cache must not inflate the source archive'); };
  const row = window.RepoSessionsCache.summarize(record, 'stored-sha');
  assert.equal(row.calls, 1);
  assert.equal(row.docShell, null);
  assert.equal(row.skillCalls, null);
  assert.equal(row.defaultAt, null);
  assert.equal(row.spawned, null);
  assert.equal(row.docFilesPartial, true);
  assert.deepEqual(row.evidenceUnavailable, ['docShell', 'skillCalls', 'defaultAt', 'spawned']);
  assert.equal(row.evidence.state, 'packed');
  assert.ok(JSON.stringify(window.SessionIndex.turnsByMonth(record, '2026-11')).includes('The source was read'));
  assert.ok(!JSON.stringify(row).includes(record.evidence_encoding.payload));
  const projection = window.RepoSessionsCache.recordForCache(record);
  assert.notEqual(projection, record);
  assert.notEqual(projection.evidence_encoding, record.evidence_encoding);
  assert.equal('payload' in projection.evidence_encoding, false);
  for (const key of ['format', 'fields', 'original_bytes', 'compressed_bytes', 'sha256'])
    assert.deepEqual(projection.evidence_encoding[key], record.evidence_encoding[key]);
  assert.equal(projection.prompts, record.prompts);
  assert.equal(projection.replies, record.replies);
  assert.ok(record.evidence_encoding.payload.length, 'the full fetched archive remains intact');
});

test('exports require the full record and retain hydrated tool output', async () => {
  const window = windowWithEvidence();
  withTraffic(window);
  window.swipeDeck = { h: () => ({}) };
  const document = { createElement: () => ({ style: {}, append() {}, setAttribute() {} }) };
  for (const file of ['session-render.js', 'session-export.js'])
    new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits', file), 'utf8'))(window, document);
  const record = packed();
  assert.throws(() => window.sessionExport.model(record), /complete session record/);
  const full = await window.SessionEvidence.decode(record);
  const model = window.sessionExport.model(full);
  const result = window.sessionExport.markdown(full, null, { model, bodies: true });
  assert.ok(result.includes('Exact tool output café'));
});

test('forced-small chunks hydrate through immutable blob reads in exact order, with repeated parts preserved', async () => {
  const window = windowWithEvidence();
  const fixture = chunked(packed(), 1);
  const descriptors = fixture.record.evidence_encoding.chunks;
  const empty = Buffer.alloc(0);
  const emptySidecar = Buffer.from(JSON.stringify({ format: 'local-evidence-chunk/1', sha256: sha256(empty), bytes: 0, payload: '' }) + '\n');
  const emptyBlob = blobId(emptySidecar);
  fixture.files.set(emptyBlob, emptySidecar);
  descriptors.unshift({ path: 'sessions/evidence/' + sha256(emptySidecar) + '.json', sha256: sha256(empty), bytes: 0, blob: emptyBlob });
  assert.ok(new Set(descriptors.map(item => item.blob)).size < descriptors.length);
  const requests = [];
  const client = { async req(request) {
    requests.push(request);
    const blob = request.slice('git/blobs/'.length);
    return { sha: blob, encoding: 'base64', content: fixture.files.get(blob).toString('base64') };
  } };
  const full = await window.SessionEvidence.decode(fixture.record, { load_chunk: window.SessionEvidence.chunkLoader(client) });
  assert.equal(full.calls[0].body, 'Exact tool output café');
  assert.deepEqual(requests, descriptors.map(item => 'git/blobs/' + item.blob));
  assert.ok(fixture.record.evidence_encoding.chunks, 'the original archive descriptor list is unchanged');
});

test('missing, corrupt and misidentified evidence chunks fail before a partial record is returned', async () => {
  const window = windowWithEvidence();
  await assert.rejects(window.SessionEvidence.decode(chunked().record), /loader/);
  {
    const fixture = chunked();
    await assert.rejects(window.SessionEvidence.decode(fixture.record, { load_chunk: async () => { throw new Error('Missing evidence chunk'); } }), /Missing evidence chunk/);
  }
  for (const [change, expected] of [
    [fixture => { fixture.record.evidence_encoding.chunks[0].path = 'sessions/evidence/' + '0'.repeat(64) + '.json'; }, /path checksum/],
    [fixture => { const item = fixture.record.evidence_encoding.chunks[0]; const raw = fixture.files.get(item.blob); item.blob = '0'.repeat(40); fixture.files.set(item.blob, raw); }, /Git blob identity/],
    [fixture => { rewriteSidecar(fixture, sidecar => { sidecar.extra = true; }); }, /chunk metadata/],
    [fixture => { rewriteSidecar(fixture, sidecar => { const bytes = Buffer.from(sidecar.payload, 'base64'); bytes[0] ^= 1; sidecar.payload = bytes.toString('base64'); }); }, /content checksum/],
  ]) {
    const fixture = chunked();
    change(fixture);
    await assert.rejects(window.SessionEvidence.decode(fixture.record, { load_chunk: fixture.load_chunk }), expected);
  }
  const reordered = chunked();
  reordered.record.evidence_encoding.chunks.reverse();
  await assert.rejects(window.SessionEvidence.decode(reordered.record, { load_chunk: reordered.load_chunk }));
});

test('chunk metadata must be exact and cannot name assets outside the evidence store', async () => {
  const window = windowWithEvidence();
  for (const change of [
    fixture => { fixture.record.evidence_encoding.payload = 'AAAA'; },
    fixture => { fixture.record.evidence_encoding.chunks[0].path = 'sessions/2026/11/owner.json'; },
    fixture => { const descriptor = fixture.record.evidence_encoding.chunks[0]; descriptor.path = [descriptor.path]; },
    fixture => { fixture.record.evidence_encoding.chunks[0].bytes = 16 * 1024 * 1024 + 1; },
    fixture => { fixture.record.evidence_encoding.chunks[0].extra = true; },
  ]) {
    const fixture = chunked();
    change(fixture);
    let requested = false;
    await assert.rejects(window.SessionEvidence.decode(fixture.record, { load_chunk: async () => { requested = true; } }));
    assert.equal(requested, false);
  }
  const loader = window.SessionEvidence.chunkLoader({ req: async () => ({ sha: 'wrong', content: 'AAAA' }) });
  await assert.rejects(loader({ blob: 'a'.repeat(40) }), /blob identity/);
  let called = false;
  const guarded = window.SessionEvidence.chunkLoader({ req: async () => { called = true; } });
  await assert.rejects(guarded({ blob: ['a'.repeat(40)] }), /blob identity/);
  assert.equal(called, false);
});

test('duplicate technical and sidecar JSON keys are rejected, including escaped spellings and nested objects', async () => {
  const window = windowWithEvidence();
  for (const text of ['{"calls":[],"calls":[]}', '{"calls":[{"name":"a","name":"b"}]}',
                      '{"calls":[{"a":1,"\\u0061":2}]}'])
    await assert.rejects(window.SessionEvidence.decode(technicalText(text)), /duplicate key/);
  const fixture = chunked();
  const descriptor = fixture.record.evidence_encoding.chunks[0];
  const original = fixture.files.get(descriptor.blob).toString('utf8').trim();
  rewriteSidecar(fixture, () => {}, original.slice(0, -1) + ',"bytes":' + descriptor.bytes + '}');
  await assert.rejects(window.SessionEvidence.decode(fixture.record, { load_chunk: fixture.load_chunk }), /duplicate key/);
});
