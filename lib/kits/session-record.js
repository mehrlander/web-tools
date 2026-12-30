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
// WHERE A RECORD IS. Older records leave the store's main for the archive,
// mehrlander/session-histories, which files each one under the program that
// ran the session (claude-code/2026/10/2026-10-01-4ffa8342.json). Links go on
// naming them by short id or by their path under sessions/. `locate` looks on
// main first, since a record that came back is newer than its archived copy,
// and reads the archive's file tree, once per page, only when main has no
// match. An archived record keeps its sessions/ path as its identity, which
// is what its topics and usage files are named by; `source` is the file's
// path in the archive. `readArchived` reads one, and marks it `_archive`, so a
// reader can fetch its evidence and link its file from the right repository.
// An archive that cannot be read throws rather than answering "no record".
//
// WHAT THE OWNER TYPED. Antigravity stores a prompt inside a <USER_REQUEST>
// wrapper with its own metadata blocks after it. `requestText` answers the
// owner's text alone, and `ownerText` puts it on every prompt of a record. The
// rule is web-tools-private's sessions/tools/search.py, request_text: a prompt
// that opens with the wrapper, in an Antigravity record, and nothing else.
//
// READING ONE. `read(repo, path)` is the record whole, by whichever of the
// above it needs, with its packed evidence decoded (kits/session-evidence.js).
//
// WHAT IS NOT READ UNASKED. A long session's shards can pass 2 GB, which a phone
// cannot hold, and nearly all of it is its subagents' own work. A shard that holds
// `agents` rows alone says so in the head (`fields`). Where those pass AGENTS_BYTES
// they are left out: `agents` is empty and the record has `_left`, their bytes. A
// record whose other shards pass MOST_BYTES is refused, with an error that has
// `large`, the bytes of all of them, and `head`, which a page can draw. Once the
// reader asks, `allow(repo, path)` has `read` read everything.
//
// Attaches to window.SessionRecord, loaded via gh.load('kits/session-record.js').
(() => {
  const FORMAT = 'sharded/1';
  const POOL = 8;   // shards read at once
  const TTL_MS = 60000;   // how long a read is kept
  const AGENTS_BYTES = 8e6, MOST_BYTES = 60e6;
  const STORE = 'mehrlander/web-tools-private';
  const ARCHIVE = 'mehrlander/session-histories';

  const isSharded = (head) => !!head && typeof head === 'object' && head.format === FORMAT && Array.isArray(head.shards);
  function rawBytes(value, path) {
    if (typeof value === 'string') return new TextEncoder().encode(value);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    throw new Error('Session shard ' + path + ' did not read as text or bytes.');
  }

  const OP = 'at,del,rows', PATCH_OP = 'at,id,patch', PATCH_PARTS = ['drop', 'set', 'lists', 'keys'];
  const keysOf = (o) => Object.keys(o || {}).sort().join();
  const newer = (what) => new Error(`Session shard has ${what}, which this page does not know. Reload the page for the current reader.`);

  function splice(rows, at, del, add, where) {
    if (!Number.isInteger(at) || !Number.isInteger(del) || at < 0 || del < 0 || at + del > rows.length)
      throw new Error(`Session shard op out of range on ${where}: at ${at} del ${del} of ${rows.length}`);
    rows.splice(at, del, ...add);
  }

  // A new row: `row` with its patch applied, in the order shards.py states:
  // the keys dropped, the values set, the splices on its nested lists, then the
  // order of the keys.
  function patched(row, patch, where) {
    const unknown = Object.keys(patch).filter((k) => !PATCH_PARTS.includes(k));
    if (unknown.length) throw newer(`a patch on ${where} with ${unknown.join(', ')}`);
    let out = { ...row };
    for (const k of patch.drop || []) {
      if (!Object.hasOwn(out, k)) throw new Error(`Session shard patch on ${where} drops ${k}, which the row lacks`);
      delete out[k];
    }
    Object.assign(out, patch.set);
    for (const [k, ops] of Object.entries(patch.lists || {})) {
      const rows = Object.hasOwn(out, k) ? out[k] : [];
      if (!Array.isArray(rows)) throw new Error(`Session shard patch on ${where} edits ${k}, which is not a list`);
      out[k] = [...rows];
      for (const [at, del, add] of ops) splice(out[k], at, del, add, where + '.' + k);
    }
    if (patch.keys) {
      if ([...patch.keys].sort().join() !== keysOf(out)) throw new Error(`Session shard patch on ${where} orders keys the row does not have`);
      out = Object.fromEntries(patch.keys.map((k) => [k, out[k]]));
    }
    return out;
  }

  // A field's ops in the order listed, each against the list as the previous
  // op left it: a splice of rows, or a patch of the one row it names. Any other
  // op is refused. Mutates `state`.
  function applyOps(state, ops) {
    for (const [field, fieldOps] of Object.entries(ops || {})) {
      const rows = (state[field] ||= []);
      for (const op of fieldOps) {
        const kind = keysOf(op);
        if (kind === OP) splice(rows, op.at, op.del, op.rows, field);
        else if (kind === PATCH_OP) {
          if (!rows[op.at] || rows[op.at].id !== op.id)
            throw new Error(`Session shard patch on ${field} at ${op.at} of ${rows.length} does not find row ${op.id}`);
          rows[op.at] = patched(rows[op.at], op.patch, field + ' ' + op.id);
        } else throw newer(`an op on ${field} with ${kind.replaceAll(',', ', ')}`);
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

  // `agents: false` leaves the subagents' rows out: a shard of theirs alone is not
  // read, and one that holds both, from an older writer, gives the rest.
  async function assemble(head, read, { pool = POOL, agents = true } = {}) {
    if (!isSharded(head)) return head;
    const entries = agents ? head.shards : head.shards.filter((e) => !agentsAlone(e));
    const raws = new Array(entries.length);
    let i = 0;
    const worker = async () => {
      while (i < entries.length) {
        const n = i++, e = entries[n];
        let got;
        try { got = await read(e.path, e); }
        catch (err) {
          if (err?.status === 404) got = null;
          else throw new Error('Session shard ' + e.path + ' could not be read: ' + (err?.message || err));
        }
        if (got == null) throw new Error('Session record is missing shard ' + e.path);
        const raw = rawBytes(got, e.path);
        if (await window.GH.sha256(raw) !== e.sha256) throw new Error('Session shard ' + e.path + ' does not match its sha256');
        raws[n] = raw;
      }
    };
    await Promise.all(Array.from({ length: Math.min(Math.max(1, pool), entries.length) }, worker));
    const state = {};
    for (let n = 0; n < raws.length; n++) {
      const { ops } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raws[n]));
      if (!agents) delete ops.agents;
      applyOps(state, ops);
      raws[n] = null;
    }
    return fullRecord(head, state);
  }

  const bytesOf = (entries) => entries.reduce((n, e) => n + (e.bytes || 0), 0);
  const agentsAlone = (e) => Array.isArray(e.fields) && e.fields.length === 1 && e.fields[0] === 'agents';
  // The record of a head as `read` gives it: whole once allowed, else as WHAT IS NOT READ says.
  async function rowsOf(head, client, key) {
    if (!isSharded(head) || ALLOWED.has(key)) return assemble(head, fromClient(client));
    const all = bytesOf(head.shards), agents = bytesOf(head.shards.filter(agentsAlone));
    if (all - agents > MOST_BYTES) {
      throw Object.assign(new Error(`This session's record is ${window.Traffic.fmtBytes(all)}, too much to read without asking.`), { large: all, head: mark(ownerText(head), '__v_skip', true) });
    }
    if (agents <= AGENTS_BYTES) return assemble(head, fromClient(client));
    return mark(await assemble(head, fromClient(client), { agents: false }), '_left', agents);
  }

  const REQUEST = /^\s*<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/;
  const wraps = (rec) => rec?.engine === 'antigravity' && String(rec.format || '').startsWith('local-conversation/');
  function requestText(rec, text) {
    const m = wraps(rec) && REQUEST.exec(String(text || ''));
    return m ? m[1].trim() : text;
  }

  // The record with each prompt's `text`, and `opening_ask`, as the owner typed
  // it. A changed prompt keeps the stored text as `as_sent`, so a view of the
  // raw record still has the metadata. Done on the record in hand, since its
  // readers hold one object per record, and doing it twice changes nothing.
  function ownerText(rec) {
    if (!wraps(rec)) return rec;
    if (Array.isArray(rec.prompts)) rec.prompts = rec.prompts.map((p) => {
      const text = requestText(rec, p?.text);
      return p && text !== p.text ? { ...p, text, as_sent: p.text } : p;
    });
    if (rec.opening_ask) rec.opening_ask = requestText(rec, rec.opening_ask);
    return rec;
  }

  // A read through a GH client: contents by path, falling back to the blob by
  // sha over the contents cap (GH.prototype.bytes), at the client's ref.
  // One request for each: `bytes` makes two for a file over 1 MB.
  const fromClient = (client) => async (path, entry) => entry?.bytes > 1e6 && client.rawBytes ? client.rawBytes(path) : (await client.bytes(path)).bytes;

  // The day and short id an address carries: `4ffa8342`, `2026-10-01-4ffa8342`
  // or a record's path. A path that is not a record's names nothing.
  function nameOf(idOrPath) {
    const s = String(idOrPath || '').trim(), file = s.split('/').pop().replace(/\.json(\.gz)?$/i, '');
    const m = /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(file);
    return m ? { day: m[1], short: m[2] } : { day: '', short: s.includes('/') ? '' : file };
  }

  // The record path an id names among `paths`: the whole short id, on its day
  // where the address gives one, else a PREFIX that exactly one record starts
  // with (a Codex short id is sixteen characters, and links often carry eight).
  // `many` says a prefix named several, which is no answer rather than a guess.
  function match(paths, { day, short }) {
    if (!short) return { path: '', many: false };
    const exact = paths.filter((p) => p.endsWith(`-${short}.json`));
    if (exact.length) return { path: exact.find((p) => p.endsWith(`/${day}-${short}.json`)) || exact[0], many: false };
    if (!/^[0-9a-f]{6,}$/i.test(short)) return { path: '', many: false };
    const lc = short.toLowerCase();
    const hits = [...new Set(paths.filter((p) => /-([0-9a-f]+)\.json$/.exec(p)?.[1].startsWith(lc)))];
    return { path: hits.length === 1 ? hits[0] : '', many: hits.length > 1 };
  }

  const clientOf = (repo) => new window.GH({ token: window.TOKEN, repo, ref: 'main' });
  const asJob = (what, fn) => window.GH.job('Session: ' + what, fn);

  // Thrown whole, with no status of its own: a 404 here is about the archive,
  // never about the session.
  const archiveError = (lead, e) => new Error(lead + ' ' + window.GH.why(e), { cause: e });

  // Every file on a repository's main. Past its limit GitHub cuts the list
  // short and says so, and a list cut short cannot say a record is not there.
  async function filesOf(repo) {
    const tree = await asJob('files of ' + repo, () => clientOf(repo).req('git/trees/main?recursive=1'));
    if (tree?.truncated) throw new Error('GitHub cut the list of files in ' + repo + ' short, so whether it holds a session is not known');
    return tree?.tree || [];
  }
  // The records' paths on main, kept a minute for the slides of a deck that
  // each ask by id.
  const LISTS = new Map();
  const listing = (repo = STORE) => window.GH.once(LISTS, repo, async () => (await filesOf(repo))
    .filter((n) => n.type === 'blob' && /^sessions\/\d{4}\/\d{2}\//.test(n.path)).map((n) => n.path), { ttl: TTL_MS });

  // The same for one month's folder, 0.2 MB where the list above is 5 MB.
  const inMonth = (repo, month) => window.GH.once(LISTS, repo + ' ' + month, async () => {
    const dir = 'sessions/' + month, tree = await window.GH.found(asJob('files of ' + dir, () => clientOf(repo).req('git/trees/main:' + dir)));
    return tree?.truncated ? [] : (tree?.tree || []).filter((n) => n.type === 'blob').map((n) => dir + '/' + n.path);
  }, { ttl: TTL_MS });
  // Where a session most likely is: the month its address names, else this month and the last.
  const monthsOf = (day) => day ? [day.slice(0, 7).replace('-', '/')]
    : [0, 1].map((back) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7).replace('-', '/'); });

  // The archive's records by identity path. One read per page: the tree is
  // about 0.9 MB of JSON. Its compactions/ and evidence/ files do not match.
  const HELD = /^[^/]+\/(\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}-[0-9a-f]+\.json)(\.gz)?$/;
  let held = null;
  function archived() {
    if (held) return held;
    const read = (async () => {
      const map = new Map();
      for (const n of await filesOf(ARCHIVE)) {
        const m = n.type === 'blob' && HELD.exec(n.path);
        if (!m) continue;
        // Frozen, so a reactive host reading a record's `_archive` gets this
        // object and not a proxy of it, which a fixed property may not answer.
        map.set('sessions/' + m[1], Object.freeze({ repo: ARCHIVE, path: 'sessions/' + m[1], source: n.path,
          archived: true, sha: n.sha, size: n.size, gzip: !!m[2] }));
      }
      return map;
    })();
    held = read;
    read.catch(() => { if (held === read) held = null; });   // a failure is not the answer for the page's life
    return read;
  }

  // Where a session's record is: { repo, path, source, archived } and, for an
  // archived one, the blob's { sha, size, gzip }; null when neither place has
  // it. `archive: false` asks about main alone. An archived answer is kept, so
  // `read` reads its path from the archive.
  async function locate(idOrPath, { repo = STORE, archive = true } = {}) {
    const name = nameOf(idOrPath);
    if (!name.short) return null;
    // A whole short id on file is the answer; a prefix is weighed against every record.
    // An address that names its day has had its month read, so the archive comes next, and
    // every record last, for a session filed under another month than its address says.
    const files = (await Promise.all(monthsOf(name.day).map((m) => inMonth(repo, m)))).flat();
    const everywhere = async () => match(await listing(repo), name);
    let hit = match(name.day ? files : files.filter((p) => p.endsWith(`-${name.short}.json`)), name);
    if (!hit.path && !name.day) hit = await everywhere();
    if (!hit.path && !hit.many && archive && repo === STORE && /^[0-9a-f]{6,}$/i.test(name.short)) {
      let map;
      try { map = await archived(); }
      catch (e) { throw archiveError(`Session ${name.short} is not in ${STORE}, and the archive that may hold it, ${ARCHIVE}, could not be read:`, e); }
      const place = map.get(match([...map.keys()], name).path);
      if (place) { ARCHIVED.set(keyOf(repo, place.path), { at: Date.now(), place }); return place; }
    }
    if (!hit.path && !hit.many && name.day) hit = await everywhere();
    return hit.path ? { repo, path: hit.path, source: hit.path, archived: false } : null;
  }

  // An archived record, whole. Read by blob id, so a large file is one raw
  // download. `_blob` is what the session's topics file compares itself with,
  // and only an ungzipped copy has the blob id the record had on main.
  async function readArchived(place) {
    const g = clientOf(place.repo);
    let bytes;
    try { bytes = await g._blobBytes(place.sha); }
    catch (e) { throw archiveError(`The record is in the archive, ${place.repo}, which could not be read:`, e); }
    if (place.gzip) {
      if (!window.GzPayload) await window.gh.load('kits/gz-payload.js');
      bytes = await window.GzPayload.gunzipBytes(bytes);
    }
    const rec = await rowsOf(JSON.parse(new TextDecoder().decode(bytes)), g, keyOf(STORE, place.path));
    mark(rec, '_archive', place);
    if (!place.gzip) mark(rec, '_blob', place.sha);
    if (place.size) mark(rec, '_size', place.size);
    return rec;
  }

  // The one reader. `evidence: false` leaves packed evidence packed, for a
  // caller that wants the record's own fields. A record main no longer holds is
  // read from the archive where `locate` has found it there, and with
  // `archive: true` it is looked for.
  //
  // Kept a minute, since a live session's record is rewritten at every Stop,
  // and let go when another is read after that: one can run to 57 MB. Marked
  // __v_skip, which Alpine's reactivity leaves alone: nothing writes into a
  // record, and a proxy for each object read out of the largest was hundreds of
  // thousands of them.
  const RECORDS = new Map(), ARCHIVED = new Map(), ALLOWED = new Set();
  const keyOf = (repo, path) => JSON.stringify([repo, path]);
  const mark = (rec, k, value) => { if (rec && typeof rec === 'object' && !Object.hasOwn(rec, k) && Object.isExtensible(rec)) Object.defineProperty(rec, k, { value }); return rec; };
  const kept = (repo, path) => { const a = ARCHIVED.get(keyOf(repo, path)); return a && Date.now() - a.at < TTL_MS ? a.place : null; };

  async function readStored(repo, path, archive) {
    const place = kept(repo, path), g = clientOf(repo);
    if (place) return readArchived(place);
    let file;
    try { file = await g.get(path); }
    catch (e) {
      const at = archive && e?.status === 404 ? await locate(path, { repo }) : null;
      if (!at) throw e;
      return readStored(repo, at.path, false);
    }
    const head = JSON.parse(file.text), rec = await rowsOf(head, g, keyOf(repo, path));
    // What its topics file compares itself with: the stored blob, which for a
    // sharded record is the head's, and the whole record's size.
    if (file.sha) mark(rec, '_blob', file.sha);
    const size = isSharded(head) ? head.record_bytes || file.size : file.size;
    return size ? mark(rec, '_size', size) : rec;
  }
  async function whole(rec, repo = STORE) {
    if (rec && Object.hasOwn(rec, 'evidence_encoding')) {
      if (!window.SessionEvidence) await window.gh.load('kits/session-evidence.js');
      // An archived record's chunks sit beside it, under the same blob ids.
      rec = await window.SessionEvidence.decode(rec, !rec.evidence_encoding?.chunks ? {}
        : { load_chunk: window.SessionEvidence.chunkLoader(clientOf(rec._archive ? rec._archive.repo : repo)) });
    }
    return mark(ownerText(rec), '__v_skip', true);
  }
  async function read(repo, path, { evidence = true, archive = false } = {}) {
    const key = keyOf(repo, path);
    for (const [k, v] of RECORDS) if (Date.now() >= v.until) RECORDS.delete(k);
    const rec = await window.GH.once(RECORDS, key, () => asJob('record ' + nameOf(path).short,
      async () => mark(await readStored(repo, path, archive), '__v_skip', true)), { ttl: TTL_MS });
    try { return evidence ? await whole(rec, repo) : rec; }
    catch (e) { RECORDS.delete(key); throw e; }
  }

  const allow = (repo, path) => { ALLOWED.add(keyOf(repo, path)); RECORDS.delete(keyOf(repo, path)); };

  // What a page says while it reads one.
  const archiveLine = (place) => 'Reading from the archive'
    + (place?.size ? ', ' + window.Traffic.fmtBytes(place.size) : '');
  // The same for a path `locate` found in the archive, or '' for one on main.
  const archiveLineAt = (repo, path) => { const place = kept(repo, path); return place ? archiveLine(place) : ''; };

  window.SessionRecord = { FORMAT, STORE, ARCHIVE, isSharded, applyOps, assemble, fromClient,
                           requestText, ownerText, listing, locate, archived, readArchived, archiveLine, archiveLineAt,
                           whole, read, allow };
})();
