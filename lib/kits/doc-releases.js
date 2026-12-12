// kits/doc-releases.js — held documentation releases read from web-tools-private doc-releases/ (window.DocReleases).
//
// Reads `doc-release/1` records and their `.decisions.jsonl` logs using the same
// IndexedDB sha cache pattern as kits/user-calls.js, returning normalized items
// compatible with HeldDoc, HeldEdits, DocsHeld, and Waiting (`DOCS` mode).
//
//   DocReleases.list({ token, fresh })      -> doc-release/1 records, newest first
//   DocReleases.listAll({ token, fresh })   -> doc-releases merged with legacy documentation user-calls
//   DocReleases.fromTree(entries, opts)     -> pure assembly from a git tree
//   DocReleases.href(r)                     -> Docs view URL for a release or user call
//   DocReleases.decisionsPath(r, path)      -> `.decisions.jsonl` path for doc-release/1, else `.answers.jsonl`
//   DocReleases.memStore()                  -> in-memory sha cache store
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'doc-releases';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const APP = PAGES.replace(/pages\/$/, 'app/');
  const DB = 'web-tools-doc-releases';
  const BLOBS = 'blobs';
  const cache = new Map();

  const client = (repo, token) => new window.GH({ token: token ?? window.TOKEN, repo, ref: 'main' });
  const memo = (key, fresh, make) => {
    if (!fresh && cache.has(key)) return cache.get(key);
    const p = make();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    return p;
  };
  const jsonl = (text) => String(text || '').split('\n').filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

  let dbp = null;
  const openDb = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(BLOBS);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error(DB + ' is blocked'));
  }));
  const tx = async (mode, fn) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(BLOBS, mode), out = fn(t.objectStore(BLOBS));
      t.oncomplete = () => resolve(out);
      t.onerror = t.onabort = () => reject(t.error);
    });
  };
  const idbStore = {
    async getMany(shas) {
      const m = new Map();
      await tx('readonly', (s) => { for (const k of shas) { const r = s.get(k); r.onsuccess = () => { if (typeof r.result === 'string') m.set(k, r.result); }; } });
      return m;
    },
    putMany: (entries) => tx('readwrite', (s) => { for (const [k, v] of entries) s.put(v, k); }),
    keep: (shas) => tx('readwrite', (s) => {
      const r = s.getAllKeys();
      r.onsuccess = () => { for (const k of r.result) if (!shas.has(k)) s.delete(k); };
    }),
  };
  const memStore = (m = new Map()) => ({
    map: m,
    async getMany(shas) { return new Map(shas.filter((k) => m.has(k)).map((k) => [k, m.get(k)])); },
    async putMany(entries) { for (const [k, v] of entries) m.set(k, v); },
    async keep(shas) { for (const k of [...m.keys()]) if (!shas.has(k)) m.delete(k); },
  });
  let blobStore = null;
  const defaultStore = () => blobStore || (blobStore = (() => {
    try { return typeof indexedDB !== 'undefined' && indexedDB ? idbStore : memStore(); } catch { return memStore(); }
  })());

  async function fromTree(entries, { text, store = defaultStore() }) {
    const blobs = new Map((entries || []).filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
    const names = [...blobs.keys()];
    const decsOf = new Map(names.filter((n) => n.endsWith('.decisions.jsonl'))
      .map((n) => [n.slice(0, -'.decisions.jsonl'.length), blobs.get(n)]));
    const relNames = names.filter((n) => n.endsWith('.json'));
    const wanted = [...new Set([...relNames.map((n) => blobs.get(n)), ...decsOf.values()])];
    let have = new Map();
    try { have = await store.getMany(wanted); } catch {}
    const fetched = [];
    const read = (sha) => {
      if (have.has(sha)) return have.get(sha);
      const p = Promise.resolve(text(sha)).then((t) => { fetched.push([sha, t]); return t; });
      have.set(sha, p);
      p.catch(() => have.delete(sha));
      return p;
    };
    const releases = await Promise.all(relNames.map(async (n) => {
      const id = n.slice(0, -'.json'.length);
      try {
        const r = JSON.parse(await read(blobs.get(n)));
        const decisions = decsOf.has(id) ? jsonl(await Promise.resolve(read(decsOf.get(id))).catch(() => '')) : [];
        const status = r.status || 'held';
        return {
          ...r,
          id: r.id || id,
          kind: 'documentation',
          question: r.question || r.summary || r.brief || id,
          brief: r.brief || r.summary || '',
          _repo: STORE,
          _ref: 'main',
          _path: DIR + '/' + n,
          _source: 'doc-release',
          decisions,
          answers: decisions,
          open: status === 'held' && !decisions.length,
        };
      } catch { return null; }
    }));
    try { if (fetched.length) await store.putMany(fetched); } catch {}
    try { await store.keep(new Set(wanted)); } catch {}
    return releases.filter(Boolean).sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  }

  function list({ token, fresh = false } = {}) {
    return memo('releases', fresh, async () => {
      const g = client(STORE, token);
      let tree;
      try { tree = await g.req('git/trees/main:' + DIR, window.GH.FRESH); }
      catch (e) { if (e?.status === 404) return []; throw e; }
      const text = async (sha) => new TextDecoder().decode(await g._blobBytes(sha));
      return fromTree(tree?.tree, { text });
    });
  }

  async function listAll({ token, fresh = false } = {}) {
    if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js').catch(() => {});
    const [rels, calls] = await Promise.all([
      list({ token, fresh }).catch(() => []),
      window.UserCalls?.list ? window.UserCalls.list({ token, fresh }).catch(() => []) : Promise.resolve([]),
    ]);
    const legacy = (calls || []).filter((c) => c.kind === 'documentation');
    return [...rels, ...legacy].sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  }

  const href = (r) => {
    if (r?._source === 'doc-release' || r?.schema === 'doc-release/1' || String(r?._path || '').startsWith(DIR + '/')) {
      return APP + '?view=docs&item=' + encodeURIComponent(r.id || '');
    }
    return window.UserCalls?.href?.(r) || '';
  };

  const decisionsPath = (r, p = r?._path) => {
    const path = String(p || '');
    if (r?._source === 'doc-release' || r?.schema === 'doc-release/1' || path.startsWith(DIR + '/')) {
      return path.replace(/\.json$/, '.decisions.jsonl');
    }
    return path.replace(/\.json$/, '.answers.jsonl');
  };

  window.DocReleases = {
    STORE, DIR, list, listAll, fromTree, memStore, href, decisionsPath,
    clear() { cache.clear(); },
  };
})();
