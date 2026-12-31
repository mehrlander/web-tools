// kits/view-declarations.js — one declaration per view: its search, its
// refreshes and its data model.
//
// window.ViewDeclarations.
// A view says once what its search box is, what "refresh" means for it and
// what its rows are built from, and every surface that needs one reads it
// here instead of keeping a table of its own: the sidebar finder's view
// prefixes (quick-find.js), the FAB's Refresh section (kits/fab-guide.js) and Data tab
// (kits/fab-data.js), and the Ctrl or Cmd+R shortcut (onKey below, wired here on every page
// that loads this file). Inquiry view-search-9l12tr, question 5, inquiry
// refresh-shortcut-k8qopw and inquiry view-data-model-7zlexc, all in
// web-tools-private.
//
//   declare(id, {     (a view's route key, or page/<name> for pages/<name>.html)
//     search:  { kind: 'filter'|'find'|'query'|'none', prefix: [...], inline,
//                title, icon, sub, go(S) },
//     refresh: [{ label, kind, run, last?, default?, remounts? }],
//     model:   { shape, row, key, sources: [{ source, kind, role, on?, cache?, note? }], slots? }
//              or { default?, tabs: [{ tab, label?, shape, row, key, sources, slots? }] },
//     item:    () => ({ kind, fill, has }),   the item on screen, for a model with slots
//   })
//
// A second declare for the same id MERGES: a `search` or a `model` given
// replaces the one held, and a refresh replaces the held one with the same
// label. That lets the app declare a view's search from its table while the
// view's own component adds the refresh its load(true) offers, and its model,
// when it mounts.
//
// THE MODEL is what the view shows and what that is built from (MODEL_SHAPES,
// MODEL_KINDS and MODEL_ROLES below). `shape` comes first: a 'collection' is a
// list of items of one kind, a 'record' is one item with its parts, a
// 'summary' is counts over many items, 'mixed' is several kinds of item on one
// view, and a 'tool' works on what the reader enters. `row` is one sentence:
// what one item is, or for a record what the record is. `key` is what
// identifies it. A source is a repository file ('owner/repo:path', with
// {placeholders} for the parts computed at runtime), an endpoint ('GET /path'
// or 'POST /graphql (Operation)') or what the browser holds
// ('localStorage:key', 'indexedDB:db/store', 'memory:what'). Its role is
// 'base' where it supplies the rows and 'joined' where it adds to them, with
// `on` the value it is matched by. A view whose row differs by tab declares
// `tabs`, one entry per &tab= value, and `default`, the tab it opens on when
// the address names none (the first entry where `default` is left out; a
// default with no entry is a tab that shows no rows). A tab written '{name}'
// stands for every tab the model does not name; without one, a tab the model
// does not name has no model.
//
// `slots` says which property fills each place on the page, so the Data tab can
// draw the page with the properties' names in place of their values
// (kits/data-wireframe.js, which gives a slot's form and the page's marks),
// and what each value's icon and tooltip are.
//
// A view whose tabs live in files of their own declares its model in parts:
// each file declares the same id with `part: true` and its own `tabs`, and a
// part adds its tabs to the ones held in place of replacing them. The Map does
// this (alpineComponents/map.js, MAP_PARTS), whose tab files load as each tab
// is first opened. The built file (MODELS) holds the parts as one model, each
// tab with the file it is written in.
//
// fill(id, { <placeholder>: value }) gives the values a page put in the
// {placeholders} of its sources, once it knows them: a string, a list where
// one source stands for several files, or null for a source this record does
// not have. A value written 'owner/repo:path' (or with @ref) stands for the
// whole source, and a value under a source's own text is
// for that source alone. The Data tab then names the files instead of the blanks.
//
// A model is written in the view's own file as a plain literal between the
// comments /* view-model */ and /* /view-model */, strings, arrays and objects
// only, so node/build/view-models.mjs can read it at commit and derive
// docs/view-models.csv, and node/test/view-models.test.mjs can hold it to the
// code, and derive dist/view-models.json, the same models keyed by view id.
// The bundles (dist/app.js, dist/web-tools.js) are built without the literals,
// so a page booted from one holds no view's model until the Data tab opens and
// loadModels() fetches that file, once. A page booted through the gh.load
// chain runs the literal with the view's file and holds it as a Map entry.
//
// REFRESH KINDS, from the refresh-shortcut inventory: 're-read' reads this
// view's source again and is what the shortcut runs; 'crawl' runs a crawl that
// may write, and is only ever a named control; 'reload' reloads the page;
// 'recompute' and 'retry' stay with the view. The shortcut takes the first
// re-read (or the one marked `default`); a view with none leaves the key to
// the browser. A second press within RELOAD_MS, or Shift with it, is also left
// to the browser, so a real reload is always one more press away. One marked
// `remounts` mounts its view anew, and what is typed there goes. The app runs the
// others by itself after a token is saved (tokenSaved, app/index.html).
//
// A page outside the app registers the same way. A page that declares before
// this file has loaded can push [id, entry] pairs onto
// window.__viewDeclarationQueue; they are declared on load.
//
// Loaded as standing equipment (gh-boot.js BOOT), since the FAB that lists the
// refreshes is on every page. No import/export; the one global is the API.
(function () {
  // Loaded twice (BOOT and a page's own chain) is loaded once: a second run
  // would drop every declaration already made.
  if (window.ViewDeclarations) return;
  const KINDS = ['re-read', 'crawl', 'reload', 'recompute', 'retry'];
  const SEARCH_KINDS = ['filter', 'find', 'query', 'none'];
  const MODEL_SHAPES = ['collection', 'record', 'summary', 'mixed', 'tool'];
  const MODEL_KINDS = ['file', 'endpoint', 'browser'];
  const MODEL_ROLES = ['base', 'joined'];
  const MODELS = 'dist/view-models.json';
  const RELOAD_MS = 1500;
  const views = new Map(), fills = new Map(), records = new Map();
  // The models read from MODELS, by view id; null until loadModels() has run.
  // `failed` once a read of MODELS has failed: no read follows it unasked.
  let built = null, loading = null, failed = false;
  let order = 0;
  let lastPress = 0;

  const emit = () => {
    try { document.dispatchEvent(new CustomEvent('web-tools:views-declared')); } catch {}
  };

  const normSearch = (s) => {
    if (!s) return null;
    const prefix = [].concat(s.prefix || []).map(p => String(p).toLowerCase());
    return { ...s, kind: SEARCH_KINDS.includes(s.kind) ? s.kind : 'filter', prefix };
  };
  // A model as held: always a list of tabs, a view with one grain holding one
  // entry whose tab is ''. An entry without a row sentence or a source is
  // dropped, and a model left with none is not held.
  const normModel = (m) => {
    if (!m || typeof m !== 'object') return null;
    const tabs = (Array.isArray(m.tabs) ? m.tabs : [m]).map(t => ({
      tab: String(t?.tab || ''), label: String(t?.label || ''),
      shape: MODEL_SHAPES.includes(t?.shape) ? t.shape : 'collection', row: String(t?.row || ''), key: String(t?.key || ''),
      file: String(t?.file || ''),
      sources: [].concat(t?.sources || []).filter(s => s && s.source).map(s => ({
        source: String(s.source), kind: MODEL_KINDS.includes(s.kind) ? s.kind : 'file',
        role: MODEL_ROLES.includes(s.role) ? s.role : 'base',
        on: String(s.on || ''), cache: String(s.cache || ''), note: String(s.note || ''),
      })),
      slots: [].concat(t?.slots || []).filter(s => s && s.key && s.from),
    })).filter(t => t.row && t.sources.length);
    return tabs.length ? { default: m.default == null ? null : String(m.default), file: String(m.file || ''), part: !!m.part, tabs } : null;
  };
  // A model with a part's tabs in it, in place of any it held under the same names.
  const withPart = (m, part) => ({ ...m, tabs: [...m.tabs.filter(t => !part.tabs.some(x => x.tab === t.tab)), ...part.tabs] });
  const normRefresh = (r) => ({ ...r, busy: false, kind: KINDS.includes(r.kind) ? r.kind : 're-read' });

  // ── DECLARED AGAINST FETCHED ─────────────────────────────────────────────
  // Pure reads over the two records gh-boot keeps, for the FAB's Data
  // tab: window.__traffic, one row per request the page made, with the
  // view on screen (`where`) and the repository path a get() was after
  // (`via`); and window.__ghFiles, one entry per path get() returned. Both
  // see fetches only. A source served from browser storage, reused from
  // memory or built into dist/app.js leaves no row, so a declared source with
  // no match has "no fetch recorded" and is not missing. Nothing here runs
  // until asked.

  // One request as { method, repo, path, api, op }: `repo` and `path` where
  // the address names a repository file or folder, `api` the address's path.
  const fetchOf = (e) => {
    const url = String(e?.url || ''), method = String(e?.method || 'GET').toUpperCase();
    let api = url;
    try { api = decodeURIComponent(new URL(url, 'https://x.invalid/').pathname); } catch {}
    const at = api.indexOf('/repos/');
    if (at > 0) api = api.slice(at);
    const out = { method, repo: '', path: e?.via ? String(e.via).replace(/^\/+/, '') : '', api, op: String(e?.op || '').split('#')[0] };
    let m;
    if ((m = api.match(/^\/repos\/([^/]+\/[^/]+)\/contents\/?(.*)$/))) { out.repo = m[1]; out.path = out.path || m[2]; }
    else if ((m = api.match(/^\/repos\/([^/]+\/[^/]+)\/git\/trees\/[^:/]+:(.+)$/))) { out.repo = m[1]; out.path = m[2] + '/'; }
    else if ((m = api.match(/^\/repos\/([^/]+\/[^/]+)\//))) out.repo = m[1];
    else if (/raw\.githubusercontent\.com/.test(url) && (m = api.match(/^\/([^/]+\/[^/]+)\/[^/]+\/(.+)$/))) { out.repo = m[1]; out.path = out.path || m[2]; }
    else if (!out.path && /\.[a-z0-9]{2,5}$/i.test(api)) out.path = api.replace(/^\/+/, '');
    return out;
  };
  const rx = (s) => s.replace(/[.+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]*\}/g, '[^?#]+').replace(/\*/g, '[^?#]*');
  // A test for one declared source: does this request fetch it. A file source
  // 'owner/repo:path' matches on the path, and on the repository where both
  // sides name one; a folder ('dir/' or 'dir/*') also matches its listing. A
  // path served from the page's own origin matches by its ending. An endpoint
  // matches on method and path, a GraphQL one on its operation's name.
  //
  // A source whose path is computed at run time cannot be told from another
  // in the records: '{owner}/{repo}:{path}' would match every file. told()
  // says whether a source names enough to be matched: a file source needs a
  // run of three letters or digits in its path outside the {placeholders} and
  // the extension, and an endpoint must not end in a placeholder for a file
  // ('/contents/{path}', '/git/blobs/{sha}'). A source that fails it claims
  // no request.
  const endpointOf = (src) => {
    const m = String(src).match(/^([A-Z]+)\s+(.*?)(?:\s+\(([^{}()]+)\))?$/) || [];
    return { method: m[1] || '', path: String(m[2] || '').split('?')[0], op: m[3] || '' };
  };
  const told = (s) => {
    const src = String(s?.source || '');
    if (s?.kind === 'endpoint') {
      const e = endpointOf(src);
      return !!e.op || !/\/(contents|blobs)\/\{[^}]*\}$/.test(e.path);
    }
    if (s?.kind !== 'file') return false;
    return /[a-z0-9]{3}/i.test(src.slice(src.indexOf(':') + 1).replace(/\.[a-z0-9]+$/i, '').replace(/\{[^}]*\}/g, ' '));
  };
  const sourceTest = (s) => {
    if (!told(s)) return () => false;
    const src = String(s?.source || '');
    if (s?.kind === 'endpoint') {
      const e = endpointOf(src);
      if (e.op) return (f) => f.op === e.op;
      const re = new RegExp('^' + rx(e.path) + '$');
      return (f) => f.method === e.method && re.test(f.api.split('?')[0]);
    }
    if (s?.kind !== 'file') return () => false;
    const i = src.indexOf(':'), repo = i < 0 ? '' : src.slice(0, i), p = src.slice(i + 1).replace(/^\/+/, '');
    const dir = p.replace(/\/\*?[^/]*$/, '/');
    const folder = /[/*]$/.test(p) || /\*/.test(p.split('/').pop());
    const re = new RegExp('(^|/)' + rx(p) + (/\/$/.test(p) ? '.*' : '') + '$');
    const reDir = folder ? new RegExp('(^|/)' + rx(dir) + '$') : null;
    return (f) => !!f.path && (!repo || repo.includes('{') || !f.repo || f.repo === repo)
      && (re.test(f.path) || !!(reDir && reDir.test(f.path.replace(/\/?$/, '/'))));
  };
  // One model entry (a tab's) against the records: each source with its state
  // and how many requests fetched it. 'fetched' where a request or a returned
  // file matches it, 'none' where none does, 'untold' where its path is
  // computed at run time and the records cannot tell it from another source
  // (told above), 'browser' for what the browser holds.
  // `names` are the files or addresses a source turned out to be: from the
  // page's fill (`said`), else the paths its fetches name, which can include a
  // file another source of the same form asked for. 'absent' is a source the
  // page's fill says this record does not have.
  const SLOT = /\{([^{}]+)\}/g;
  const filledIn = (src, fill) => {
    if (fill && src in fill) return [].concat(fill[src] ?? []).map(String).filter(Boolean).map(v => v.replace(/@[^:]*(?=:)/, ''));
    const slots = [...src.matchAll(SLOT)].map(m => m[1]);
    if (!fill || !slots.some(k => k in fill)) return null;
    let out = [src];
    for (const k of slots) {
      if (!(k in fill)) continue;
      const vals = [].concat(fill[k] ?? []).map(String).filter(Boolean);
      if (!vals.length) return [];
      out = out.flatMap(o => vals.map(v => /^[^:/\s]+\/[^:/\s]+:./.test(v) ? v.replace(/@[^:]*(?=:)/, '') : o.split('{' + k + '}').join(v)));
    }
    return [...new Set(out)];
  };
  const repoOf = (s) => { const i = s.indexOf(':'); return i > 0 && !/^[A-Z]+ /.test(s) ? s.slice(0, i) : ''; };
  const shortName = (s) => { const i = s.indexOf(':'); return i > 0 && !/^[A-Z]+ /.test(s) ? s.slice(i + 1) : s; };
  const fetched = (entry, { traffic = [], files = {} } = {}, fill = null) => {
    const reqs = traffic.map(fetchOf);
    const got = Object.values(files || {}).map(x => ({ method: 'GET', repo: '', path: String(x.path || '').replace(/^\/+/, ''), api: '', op: '' }));
    const sources = (entry?.sources || []).map(s => {
      const real = s.kind === 'browser' ? null : filledIn(s.source, fill);
      if (real && !real.length) return { ...s, state: 'absent', calls: 0, names: [] };
      if (real && !real.some(x => /\{/.test(x))) {
        const hits = real.map(x => { const t = sourceTest({ ...s, source: x }); return reqs.filter(t).length || (got.some(t) ? 1 : 0); });
        const n = hits.filter(Boolean).length;
        return { ...s, state: n === real.length ? 'fetched' : n ? 'some' : 'none', calls: hits.reduce((a, b) => a + b, 0), names: real.map(shortName), repo: [...new Set(real.map(repoOf))].filter(Boolean).join(', '), said: true };
      }
      if (s.kind === 'browser') return { ...s, state: 'browser', calls: 0 };
      if (!told(s)) return { ...s, state: 'untold', calls: 0 };
      const test = sourceTest(s);
      const hit = reqs.filter(test), calls = hit.length, had = got.filter(test);
      const names = /\{|\*/.test(s.source) ? [...new Set([...hit, ...had].map(f => (s.kind === 'file' ? f.path : f.method + ' ' + f.api)).filter(x => x && !/\/$/.test(x)))] : [];
      return { ...s, state: calls || had.length ? 'fetched' : 'none', calls, names };
    });
    return { sources };
  };
  const held = (id) => {
    if (id == null) return null;
    const own = views.get(String(id))?.model || null, all = built?.[String(id)] || null;
    return own?.part && all ? withPart(all, own) : own || all;
  };

  const api = {
    KINDS, SEARCH_KINDS, MODEL_SHAPES, MODEL_KINDS, MODEL_ROLES, RELOAD_MS,

    declare(id, entry = {}) {
      id = String(id || 'page');
      const held = views.get(id) || { id, search: null, refresh: [], model: null, at: 0 };
      if (entry.search !== undefined) held.search = normSearch(entry.search);
      if (entry.item !== undefined) held.item = entry.item;
      if (entry.model !== undefined) {
        const m = normModel(entry.model);
        held.model = m?.part && held.model?.part ? withPart(held.model, m) : m;
      }
      for (const r of [].concat(entry.refresh || [])) {
        if (!r || !r.label || typeof r.run !== 'function') continue;
        const n = normRefresh(r);
        const i = held.refresh.findIndex(x => x.label === n.label);
        if (i >= 0) held.refresh[i] = { ...n, lastRun: held.refresh[i].lastRun };
        else held.refresh.push(n);
      }
      held.at = ++order;
      views.set(id, held);
      emit();
      return held;
    },
    // The record a page shows, as kits/record-models.js counts it: what it
    // holds and what it is tied to. The Data tab draws it above the files read.
    showRecord(id, model) { if (model) records.set(String(id), model); else records.delete(String(id)); emit(); },
    record(id = api.modelId()) { return records.get(String(id)) || null; },
    // Drop one refresh (a view's component leaving) or the whole entry.
    forget(id, label) {
      const held = views.get(String(id));
      if (!held) return;
      if (label == null) views.delete(String(id));
      else held.refresh = held.refresh.filter(r => r.label !== label);
      emit();
    },
    get(id) { return views.get(String(id)) || null; },
    all() { return [...views.values()]; },

    // The views with a search prefix, in declaration order: quick-find's lane.
    prefixed() { return api.all().filter(v => v.search && v.search.prefix.length); },
    byPrefix(p) {
      p = String(p || '').toLowerCase();
      return api.prefixed().find(v => v.search.prefix.includes(p)) || null;
    },

    // Which view is on screen. The app sets `current` to read its own view;
    // elsewhere it is the most recently declared entry that has a refresh.
    current: null,
    currentId() {
      if (typeof api.current === 'function') { try { return api.current(); } catch { return null; } }
      const withRefresh = api.all().filter(v => v.refresh.length).sort((a, b) => b.at - a.at);
      return withRefresh[0]?.id || null;
    },
    // Whose model the FAB's Data tab shows: the app's view, or the page file
    // itself outside the app, as page/<file name without .html>.
    modelId() {
      if (typeof api.current === 'function') return api.currentId();
      const page = String(window.location?.pathname || '').match(/\/pages\/(?:.*\/)?([\w-]+)\.html$/);
      return page ? 'page/' + page[1] : api.currentId();
    },
    refreshes(id = api.currentId()) { return id == null ? [] : (api.get(id)?.refresh || []); },
    defaultRefresh(id = api.currentId()) {
      const rs = api.refreshes(id).filter(r => r.kind === 're-read');
      return rs.find(r => r.default) || rs[0] || null;
    },
    // The declared model of a view, as its list of tabs; [] where it declared
    // none, or where the page booted from a bundle and loadModels() has not
    // run. modelFor picks one entry. A model with one grain answers for every
    // tab. A model with tabs answers for the tab named, else for its '{…}'
    // entry, else with null: that tab has no model. With no tab named it
    // answers for the tab the view opens on: `default`, which shows no rows
    // where the model has no entry for it, else the first entry. A model
    // declared in parts has no first entry, so it answers null.
    model(id = api.modelId()) { return held(id)?.tabs || []; },
    modelFor(id = api.modelId(), tab = '') {
      const m = held(id);
      if (!m) return null;
      if (m.tabs.length === 1 && !m.tabs[0].tab) return m.tabs[0];
      const want = String(tab || '');
      const exact = (t) => m.tabs.find(x => x.tab === t) || null;
      if (want) return exact(want) || m.tabs.find(x => /^\{.*\}$/.test(x.tab)) || null;
      return m.default != null ? exact(m.default) : m.part ? null : m.tabs[0];
    },
    // The item on screen, as the view's own `item` gives it; null where none is.
    itemOf(id = api.modelId()) { try { return views.get(String(id))?.item?.() || null; } catch { return null; } },
    filled: filledIn,
    // What the page put in its sources' placeholders (THE MODEL, above).
    fill(id, values) {
      const at = fills.get(String(id)) || {};
      fills.set(String(id), { ...at, ...Object.fromEntries(Object.entries(values || {}).filter(([, v]) => v !== undefined)) });
      emit();
    },
    // The file the model is written in: the page's own, else the one the
    // built file names, for the tab where the model is declared in parts. ''
    // where neither is known.
    modelFile(id = api.modelId(), tab = '') {
      const page = String(id || '').match(/^page\/(.+)$/);
      return page ? 'pages/' + page[1] + '.html' : (built?.[String(id)]?.tabs.find(t => t.tab === tab)?.file || built?.[String(id)]?.file || '');
    },
    // Read MODELS once, for a page whose bundle was built without the
    // literals. Resolves true when it added models. A read that fails (no
    // token, a rate limit, offline) is NOT tried again by a later call: the
    // caller redraws often, and each try is a request against the reader's
    // rate limit. Only a call with { retry: true } reads again, which the
    // Data tab makes on its Try again button and when it is next opened.
    // `read` is a path-to-text reader, the loader's by default. The loader's
    // read is made with `quiet` (gh-auth.js): the Data tab states this
    // failure itself, so a refusal here does not send the reader to the Token
    // page, as a refused read does by default.
    modelsLoaded() { return !!built; },
    modelsFailed() { return failed; },
    loadModels(read, { retry = false } = {}) {
      if (built || (failed && !retry)) return Promise.resolve(false);
      if (loading) return loading;
      read = read || (async (p) => (await window.gh.get(p, { quiet: true })).text);
      failed = false;
      const fetchText = async () => await read(MODELS);
      const text = window.GH.job('View models', 'the Data tab opened', fetchText);
      return (loading = text.then((text) => {
        const all = JSON.parse(text), out = {};
        for (const id of Object.keys(all)) { const m = normModel(all[id]); if (m) out[id] = m; }
        built = out; loading = null; emit();
        return true;
      }).catch((e) => {
        window.__note?.(e, { where: 'view-declarations', why: 'the view models did not load' });
        loading = null; failed = true;
        return false;
      }));
    },
    fetchOf, sourceTest, told,
    // What the page fetched of a view's declared model, read once from the
    // page's records when called.
    fetched(entry, records, id = api.modelId()) {
      return fetched(entry, records || { traffic: window.__traffic || [], files: window.__ghFiles || {} }, fills.get(String(id)));
    },
    // When a refresh last ran: the view's own reading if it gives one, else
    // the last time it was run from here.
    lastAt(r) {
      try { const v = typeof r.last === 'function' ? r.last() : r.last; if (v) return +new Date(v) || 0; } catch {}
      return r.lastRun || 0;
    },
    async run(r) {
      if (!r) return;
      r.busy = true; emit();
      // The key and the panel's button both call this and wait for nothing, so
      // a refresh that rejects is said here.
      try { return await r.run(); }
      catch (e) { window.__note?.(e, { where: 'view-declarations', why: 'the refresh "' + (r.label || 'Read again') + '" failed' }); }
      finally { r.busy = false; r.lastRun = Date.now(); emit(); }
    },

    // Ctrl or Cmd+R. Returns true when it took the key.
    onKey(e, now = Date.now()) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || !(e.key === 'r' || e.key === 'R')) return false;
      if (e.shiftKey) return false;
      const r = api.defaultRefresh();
      if (!r) return false;
      if (now - lastPress < RELOAD_MS) { lastPress = 0; return false; }
      lastPress = now;
      e.preventDefault();
      api.run(r);
      return true;
    },
    // Whether a key press belongs to something in front of the view rather
    // than the view: a deck takeover or an open dialog. The app and a page
    // may replace it.
    skip() {
      try { return !!(window.swipeDeck?.stack?.length || document.querySelector?.('dialog[open]')); } catch { return false; }
    },
    _reset() { views.clear(); order = 0; lastPress = 0; api.current = null; built = null; loading = null; failed = false; },
  };

  window.ViewDeclarations = api;
  // THE KEY, on every page that loads this file: the app (gh-boot's BOOT and
  // the app's own chain) and a page outside it alike, so a page that declares
  // a re-read takes Ctrl or Cmd+R with no wiring of its own. One listener per
  // window, since this file runs once per window; a framed page has its own
  // window and so its own listener, which hears the keys pressed inside it.
  // A key another handler already took is left alone.
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        let skip = false;
        try { skip = api.skip(e); } catch {}
        if (!skip) api.onKey(e);
      });
    }
  } catch {}
  const queued = window.__viewDeclarationQueue;
  if (Array.isArray(queued)) for (const [id, entry] of queued.splice(0)) api.declare(id, entry);
})();
