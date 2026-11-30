// A session record, whole however it is stored. Most records under sessions/
// in the private registry are one JSON file, rewritten at every Stop, and this
// returns those exactly as read. A SHARDED record (format "sharded/1") keeps
// that path for its HEAD, which holds every field that is not a row list, and
// keeps the rows in immutable shard files under
// sessions/shards/YYYY/MM/<day>-<short>/<seq>.json, one per Stop until they
// merge. The format and its reference assembler are web-tools-private's
// sessions/tools/shards.py; this is the same assembly for a page or a Node
// caller, and node/test/session-record.test.mjs holds it to fixtures that
// reference wrote.
//
// The caller supplies the read: `read(path)` resolves to the shard's text or
// bytes (a string, Uint8Array or ArrayBuffer), or null when there is none. So
// a browser reads through its GH client (`fromClient`, large-file safe) and a
// crawl that already holds blob ids reads by sha, and neither reaches a
// global here. Each shard's raw bytes are checked against the sha256 its head
// lists before any op of it is applied, and a missing or mismatched shard
// throws: half a record is never returned as the record.
//
// Attaches to window.SessionRecord, loaded via gh.load('kits/session-record.js').
(() => {
  const FORMAT = 'sharded/1';
  const POOL = 4;   // shards read at once
  const SHARD_PATH = /^sessions\/shards\//;

  const isSharded = (head) => !!head && typeof head === 'object' && head.format === FORMAT && Array.isArray(head.shards);
  // A shard file, which a listing of records must never take for a record.
  const isShardPath = (p) => SHARD_PATH.test(String(p || ''));

  function rawBytes(value, path) {
    if (typeof value === 'string') return new TextEncoder().encode(value);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    throw new Error('Session shard ' + path + ' did not read as text or bytes.');
  }

  async function sha256(bytes) {
    const subtle = globalThis.crypto?.subtle || (typeof window !== 'undefined' && window.crypto?.subtle);
    if (!subtle) throw new Error('Session shard verification is unavailable (no crypto.subtle).');
    const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
    return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // A field's ops in the order listed, each against the list as the previous
  // op left it. Mutates `state`.
  function applyOps(state, ops) {
    for (const [field, fieldOps] of Object.entries(ops || {})) {
      const rows = (state[field] ||= []);
      for (const op of fieldOps) {
        const { at, del } = op;
        if (!Number.isInteger(at) || !Number.isInteger(del) || at < 0 || del < 0 || at + del > rows.length)
          throw new Error(`Session shard op out of range on ${field}: at ${at} del ${del} of ${rows.length}`);
        rows.splice(at, del, ...(op.rows || []));
      }
    }
    return state;
  }

  // The record in the head's `keys` order: a key the head holds comes from the
  // head, any other is an assembled row list.
  function fullRecord(head, state) {
    const rec = {};
    for (const k of head.keys || []) rec[k] = Object.hasOwn(head, k) ? head[k] : (state[k] || []);
    return rec;
  }

  async function assemble(head, read, { pool = POOL } = {}) {
    if (!isSharded(head)) return head;
    const entries = head.shards;
    const raws = new Array(entries.length);
    let i = 0;
    const worker = async () => {
      while (i < entries.length) {
        const n = i++, e = entries[n];
        let got;
        try { got = await read(e.path); }
        catch (err) {
          if (err?.status === 404) got = null;
          else throw new Error('Session shard ' + e.path + ' could not be read: ' + (err?.message || err));
        }
        if (got == null) throw new Error('Session record is missing shard ' + e.path);
        const raw = rawBytes(got, e.path);
        if (await sha256(raw) !== e.sha256) throw new Error('Session shard ' + e.path + ' does not match its sha256');
        raws[n] = raw;
      }
    };
    await Promise.all(Array.from({ length: Math.min(Math.max(1, pool), entries.length) }, worker));
    const state = {};
    for (let n = 0; n < raws.length; n++) {
      applyOps(state, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raws[n])).ops);
      raws[n] = null;
    }
    return fullRecord(head, state);
  }

  // A read through a GH client: contents by path, falling back to the blob by
  // sha over the contents cap (GH.prototype.bytes), at the client's ref.
  const fromClient = (client) => async (path) => (await client.bytes(path)).bytes;

  window.SessionRecord = { FORMAT, isSharded, isShardPath, applyOps, assemble, fromClient };
})();
