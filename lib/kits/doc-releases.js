// kits/doc-releases.js — held documentation releases read from web-tools-private doc-releases/ (window.DocReleases).
//
// Reads `doc-release/1` records and their `.decisions.jsonl` logs using the same
// IndexedDB sha cache as kits/user-calls.js (UserCalls.shaStore), returning normalized items
// compatible with HeldDoc, HeldEdits, DocsHeld, and Waiting (`DOCS` mode).
//
//   DocReleases.list({ token, fresh })      -> doc-release/1 records, newest first
//   DocReleases.listAll({ token, fresh })   -> doc-releases merged with legacy documentation user-calls
//   DocReleases.fromTree(entries, opts)     -> pure assembly from a git tree
//   DocReleases.href(r)                     -> Docs view URL for a release or user call
//   DocReleases.decisionsPath(r, path)      -> `.decisions.jsonl` path for doc-release/1, else `.answers.jsonl`
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'doc-releases';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const APP = PAGES.replace(/pages\/$/, 'app/');
  const DB = 'web-tools-doc-releases';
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

  // The sha -> text cache is UserCalls.shaStore under this kit's own database
  // name, as kits/inquiry-records.js uses it. Without UserCalls the list still
  // reads, fetching every blob.
  const defaultStore = () => window.UserCalls?.shaStore?.(DB) || null;

  async function fromTree(entries, { text, store = defaultStore() }) {
    const blobs = new Map((entries || []).filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
    const names = [...blobs.keys()];
    const decsOf = new Map(names.filter((n) => n.endsWith('.decisions.jsonl'))
      .map((n) => [n.slice(0, -'.decisions.jsonl'.length), blobs.get(n)]));
    const relNames = names.filter((n) => n.endsWith('.json'));
    const wanted = [...new Set([...relNames.map((n) => blobs.get(n)), ...decsOf.values()])];
    let have = new Map();
    try { if (store) have = await store.getMany(wanted); } catch {}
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
    try { if (store && fetched.length) await store.putMany(fetched); } catch {}
    try { if (store) await store.keep(new Set(wanted)); } catch {}
    return releases.filter(Boolean).sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  }

  function list({ token, fresh = false } = {}) {
    return memo('releases', fresh, async () => {
      if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js').catch(() => {});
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
    STORE, DIR, list, listAll, fromTree, href, decisionsPath,
    clear() { cache.clear(); },
  };
})();
