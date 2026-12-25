// kits/doc-releases.js — doc holds, held documentation wording read from web-tools-private
// doc-holds/ and doc-releases/ (window.DocReleases, also window.DocHolds).
//
// Reads `doc-release/1` (or `doc-hold/1`) records and their `.decisions.jsonl` logs from
// both folders, doc-holds/ winning on a shared id, using the same
// IndexedDB sha cache as kits/user-calls.js (UserCalls.shaStore), returning normalized items
// compatible with HeldDoc, HeldEdits, DocsHeld, and Waiting (`DOCS` mode).
//
//   DocReleases.list({ token, fresh, kept }) -> doc holds from both folders, newest first.
//                                              `kept(holds, at)`, where given, is called
//                                              first with those this device last read, at
//                                              `at` (kits/kept-files.js). Two lists with
//                                              one `rev` are the same
//   DocReleases.kept({ token })             -> those alone, [holds, at], or null
//   DocReleases.some(ids, { token })        -> just those holds, from the last list when
//                                              it has them all, else by their own files
//   DocReleases.fromTree(entries, opts)     -> pure assembly from git tree entries; a path
//                                              without a folder is in doc-releases/
//                                              A hold whose record or decision log did not
//                                              read is left out of all three, and the array
//                                              then carries `unread`, [{ id, error }]
//   DocReleases.canon(id)                   -> the id an old hold goes by now, once read
//   DocReleases.about(ref)                  -> a hold's one-line `about`, from the record or
//                                              its id among the last list, or ''
//   DocReleases.isHold(c)                   -> whether a record is a doc hold
//   DocReleases.undecided(r, decisions)     -> the edit numbers the last decision
//                                              line leaves undecided; each record
//                                              carries them as `undecided`
//   DocReleases.href(r)                     -> Props URL for a release
//   DocReleases.decisionsPath(r, path)      -> a release's `.decisions.jsonl` path
//
// A PROPOSITION (kits/propositions.js) is a matter and its holds in one numbered
// record. list() and some() give each document of one as a hold with the id
// `<n>-<document>`, `proposition` naming the record and the draft, beside the
// holds not converted; an old hold's id finds its document.
//
// Documentation calls (user-calls/ of kind documentation) are retired: every
// one was closed and their files removed from the store, so this kit reads
// releases alone.
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'doc-releases';
  const DIRS = ['doc-holds', DIR];   // read order: the first holding an id wins
  const SCHEMAS = ['doc-release/1', 'doc-hold/1'];
  let last = new Map();
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const APP = PAGES.replace(/pages\/$/, 'app/');
  const DB = 'web-tools-doc-releases';
  const cache = new Map();

  const client = (repo, token) => new window.GH({ token: token ?? window.TOKEN, repo, ref: 'main' });
  const memo = (key, fresh, make) => {
    if (!fresh && cache.has(key)) return cache.get(key);
    let p = null;
    p = (async () => { try { return await make(); } catch (e) { if (cache.get(key) === p) cache.delete(key); throw e; } })();
    cache.set(key, p);
    return p;
  };
  const jsonl = (text) => String(text || '').split('\n').filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  // A log with text and no line that parses did not read: taken as no
  // decision, it would show a decided hold as open.
  const decisionsIn = (text) => {
    const got = jsonl(text);
    if (!got.length && String(text || '').trim()) throw new Error('the decision log is not JSON');
    return got;
  };
  const withUnread = (list, unread) => (unread.length ? Object.assign(list, { unread }) : list);

  // The sha -> text cache is UserCalls.shaStore under this kit's own database
  // name, as kits/inquiry-records.js uses it. Without UserCalls the list still
  // reads, fetching every blob.
  const defaultStore = () => window.UserCalls?.shaStore?.(DB) || null;

  // A verdict that settles an edit; 'open' and a missing entry do not.
  const DECIDED = new Set(['confirmed', 'discarded', 'amended']);
  // The edit numbers (from 1) the last decision line leaves undecided.
  // A new document has no edits array: it is decided whole, so it counts as
  // one edit, undecided until any line is written (the matter view and
  // kits/word-counts.js give it one row, edit 1).
  function undecided(r, decisions) {
    if (r?.new && !Array.isArray(r.edits)) return decisions.length ? [] : [1];
    const n = Array.isArray(r?.edits) ? r.edits.length : 0;
    const last = decisions.length ? decisions[decisions.length - 1] : null;
    const by = new Map(((last && last.decisions) || []).filter((d) => d && Number.isInteger(d.edit)).map((d) => [d.edit, d.decision]));
    return Array.from({ length: n }, (_, i) => i + 1).filter((k) => !last || !DECIDED.has(by.get(k)));
  }

  // A record as the views take it, with its decision lines and its place.
  // `undecided` is, while held, the edits the last line leaves without a
  // verdict: every edit before any line; after one, those it marks open or
  // does not name. Two matters sharing a release each decide their own edits,
  // so one line can leave the other's open.
  const shape = (r, id, decisions, path) => {
    const status = r.status || 'held';
    return {
      ...r,
      id: r.id || id,
      kind: 'documentation',
      question: r.question || r.summary || r.brief || id,
      brief: r.brief || r.summary || '',
      _repo: STORE,
      _ref: 'main',
      _path: path,
      _source: 'doc-release',
      decisions,
      answers: decisions,
      open: status === 'held' && !decisions.length,
      undecided: status === 'held' ? undecided(r, decisions) : [],
    };
  };
  const props = async () => {
    if (!window.Propositions && window.gh?.load) await window.gh.load('kits/propositions.js');
    return window.Propositions || null;
  };
  const canon = (id) => window.Propositions?.canonHold(id) ?? id;
  const ofProposition = (P, at, n) => P.holds(at.props.get(n), at.logs.get(n)).map((r) => shape(r, r.id, r.decisions, P.DIR + '/' + n + '.json'));
  const byDate = (a, b) => String(b.created || '').localeCompare(String(a.created || ''));

  // `many(shas)`, where given, reads a set of texts at once, as a Map by sha;
  // `text` reads what it leaves out. Without `text` the store's texts are all
  // there are, and it is left as it is.
  // `made` holds the holds already built, by their files' shas.
  async function fromTree(entries, { text, many = null, store = defaultStore(), made = null }) {
    const blobs = new Map((entries || []).filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
    const names = [...blobs.keys()];
    const decsOf = new Map(names.filter((n) => n.endsWith('.decisions.jsonl'))
      .map((n) => [n.slice(0, -'.decisions.jsonl'.length), blobs.get(n)]));
    const split = (n) => (n.includes('/') ? [n.slice(0, n.lastIndexOf('/')), n.slice(n.lastIndexOf('/') + 1)] : [DIR, n]);
    const relNames = names.filter((n) => n.endsWith('.json'));
    const wanted = [...new Set([...relNames.map((n) => blobs.get(n)), ...decsOf.values()])];
    let have = new Map();
    try { if (store) have = await store.getMany(wanted); } catch {}
    const fetched = [], bulk = await many?.(wanted.filter((sha) => !have.has(sha)));
    const read = (sha) => {
      if (have.has(sha)) return have.get(sha);
      const p = (async () => {
        if (!text) throw new Error('not kept on this device');
        try { const t = bulk?.get(sha) ?? await text(sha); fetched.push([sha, t]); return t; } catch (e) { have.delete(sha); throw e; }
      })();
      have.set(sha, p);
      return p;
    };
    const releases = await Promise.all(relNames.map(async (n) => {
      const key = n.slice(0, -'.json'.length), [dir, file] = split(n), id = file.slice(0, -'.json'.length);
      const shas = [n, blobs.get(n), decsOf.get(key)].join();
      if (made?.has(shas)) return made.get(shas);
      try {
        const r = JSON.parse(await read(blobs.get(n)));
        const decisions = decsOf.has(key) ? decisionsIn(await read(decsOf.get(key))) : [];
        const hold = shape(r, id, decisions, dir + '/' + file);
        made?.set(shas, hold);
        return hold;
      } catch (e) {   // one unreadable hold is not the list failing
        if (text) window.__note?.(e, { where: 'kits/doc-releases.js', why: 'The held document ' + id + ' is left out' });
        return { id, _path: dir + '/' + file, unread: e?.message || String(e) };
      }
    }));
    if (text) {
      try { if (store && fetched.length) await store.putMany(fetched); } catch {}
      try { if (store) await store.keep(new Set(wanted)); } catch {}
    }
    const byId = new Map();
    for (const r of releases) {
      const had = byId.get(r.id);
      if (!had || DIRS.indexOf(r._path.split('/')[0]) < DIRS.indexOf(had._path.split('/')[0])) byId.set(r.id, r);
    }
    const all = [...byId.values()];
    return withUnread(all.filter((r) => !r.unread).sort(byDate), all.filter((r) => r.unread).map((r) => ({ id: r.id, error: r.unread })));
  }

  // The holds of a proposition state `at` and of the two folders' listings. A
  // hold that has not moved is the same object from one to the next, since two
  // views list them and an answer given in one shows in the other.
  const made = new Map();
  async function assemble(P, at, trees, o = {}) {
    const entries = trees.flatMap((t, i) => (t.entries || []).map((e) => ({ ...e, path: DIRS[i] + '/' + e.path })));
    const old = await fromTree(entries, { ...o, made });
    const docs = (n) => { const k = n + ',' + at.revs?.get(n); return at.revs && made.get(k) || made.set(k, ofProposition(P, at, n)).get(k); };
    const all = [...(at ? [...at.props.keys()].flatMap(docs) : []), ...old.filter((r) => !at?.ids.has(r.id))].sort(byDate);
    const list = withUnread(all, [...(at?.unread || []), ...(old.unread || []).filter((u) => !at?.ids.has(u.id))]);
    return Object.defineProperty(list, 'rev', { value: [at?.rev, ...entries.map((e) => e.path + e.sha), ...(list.unread || []).map((u) => u.id)].join() });
  }

  async function list({ token, fresh = false, kept: early } = {}) {
    if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js').catch(() => {});
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const g = client(STORE, token), P = await props(), K = window.KeptFiles;
    const now = memo('releases', fresh, () => K.whole(g, [...DIRS, 'propositions'], async (again) => {
      // A folder not yet on main reads as empty; one read (sha cache, eviction) covers both.
      const [at, ...trees] = await Promise.all([P?.read({ token, fresh: fresh || again }), ...DIRS.map((d) => K.tree(g, d))]);
      const many = async (shas) => new Map((await Promise.all(DIRS.map((d, i) => {
        const here = new Set((trees[i].entries || []).map((e) => e.sha));
        return g.folderTexts?.(d, shas.filter((sha) => here.has(sha)));
      }))).flatMap((m) => [...(m || [])]));
      const all = await assemble(P, at, trees, { text: (sha) => K.text(g, sha), many });
      DIRS.forEach((d, i) => K.keepTree(g, d, trees[i]));
      last = new Map(all.map((r) => [r.id, r]));
      return all;
    }));
    return early ? K.first(now, () => kept({ token }), early) : now;
  }
  async function kept({ token } = {}) {
    if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js').catch(() => {});
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const g = client(STORE, token), P = await props();
    const [was, ...trees] = await Promise.all([P?.kept({ token }), ...DIRS.map((d) => window.KeptFiles.lastTree(g, d))]);
    return was && trees.every(Boolean) ? [await assemble(P, was[0], trees), Math.min(was[1], ...trees.map((t) => t.at))] : null;
  }

  // A few holds without the whole store: each id's record and decision log
  // read by path, in folder order, and assembled as list() assembles them. A
  // link to one matter needs only its own releases (matter-brief.js).
  async function some(ids, { token } = {}) {
    ids = [...new Set((ids || []).filter(Boolean))];
    if (ids.length && ids.every((id) => last.has(canon(id)))) return ids.map((id) => last.get(canon(id)));
    const g = client(STORE, token), P = await props(), made = [];
    for (const id of P ? [...ids] : []) {
      const at = await P.one(id, { token }), hit = P.resolve(id, at)[0];
      if (!hit) continue;
      const to = P.canonHold(id, at);
      made.push(...ofProposition(P, at, hit.n).filter((r) => r.id === to));
      ids = ids.filter((x) => x !== id);
    }
    const texts = new Map();
    const read = async (p) => { try { texts.set(p, (await g.get(p)).text); return true; } catch (e) { if (e?.status === 404) return false; throw e; } };
    // A record and its decision log are asked for together; the next folder
    // only when the first holds no record.
    await Promise.all(ids.map(async (id) => {
      for (const d of DIRS) {
        const [found] = await Promise.all([read(d + '/' + id + '.json'), read(d + '/' + id + '.decisions.jsonl')]);
        if (found) return;
        texts.delete(d + '/' + id + '.decisions.jsonl');
      }
    }));
    const entries = [...texts.keys()].map((p) => ({ type: 'blob', path: p, sha: p }));
    const old = await fromTree(entries, { text: (p) => texts.get(p), store: null });
    return withUnread([...made, ...old], old.unread || []);
  }

  const about = (ref) => {
    const r = typeof ref === 'string' ? last.get(canon(ref)) : ref;
    return typeof r?.about === 'string' ? r.about.trim() : '';
  };

  const isHold = (c) => c?._source === 'doc-release' || SCHEMAS.includes(c?.schema)
    || DIRS.some((d) => String(c?._path || '').startsWith(d + '/'));

  const href = (r) => (r?.id ? APP + '?view=props&item=' + encodeURIComponent(r.id) : '');

  const decisionsPath = (r, p = r?._path) => String(p || '').replace(/\.json$/, '.decisions.jsonl');

  window.DocReleases = window.DocHolds = { undecided, DECIDED,
    STORE, DIR, DIRS, list, kept, some, canon, fromTree, href, decisionsPath, about, isHold,
    clear() { cache.clear(); made.clear(); last = new Map(); },
  };
})();
