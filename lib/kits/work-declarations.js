// work-declarations.js: the estate's work declarations, the `projects` and
// `research` entries in each repository's .web-tools.json, read once by a
// shared path. The Map's Projects, Probes and Exploration tabs and the
// Activity group's Research pane read them through this kit.
//
// Moved out of alpineComponents/map.js on 2026-12-09, when the Research pane
// (alpineComponents/research.js) became the second reader, so that both list
// the same declarations by the same validation and share one fresh read of the
// config cache.
//
//   readConfigsCache(registry, token, force)  the registry's config cache
//                              (state/configs.json), parsed; one fresh read
//                              shared for SHARE_MS (below)
//   dropConfigsShare()         end that share early (a sign-in change, a
//                              configs-refreshed event)
//   workPath(path)             a repo-relative path with no '.', '..', ':'
//                              or query characters
//   LIFECYCLES                 the research[].lifecycle values, in their
//                              order, as docs/manifest-fields.csv names them
//                              (node/test/work-declarations-lifecycle.test.mjs
//                              holds the two equal)
//   validResearch(r)           a research entry the estate can list
//   projects(source)           a source's declared projects, normalized
//   research(sources)          every valid research entry across sources,
//                              as { ...entry, repo, ref, project }
//   readSources(o) -> { sources, errors }
//     o: { hub, hubRef, registry, token, authed, force, selRef(repo, path) }
//     authed (default: a token is given) decides whether the cache is read.
//     The hub's manifest is read at hubRef; signed in, every estate
//     repository's comes from the config cache, re-read at its selected ref
//     where that is not main. Sorted hub first, then by name.
//
// Attaches to window.WorkDeclarations, loaded via
// gh.load('kits/work-declarations.js').
(() => {
  // ONE FRESH READ OF THE CONFIG CACHE, SHARED. Several loaders read the
  // registry's state/configs.json (about 0.9 MB): work declarations, the data
  // census, estate columns and test execution. Each reads it FRESH, since a
  // loader caches its own result and a read it does make must see the file as
  // it is now, past GH's memo and the HTTP cache. Unjoined, those reads were
  // the Map's heaviest traffic: one load read the file seven times in four
  // minutes, and the traffic logs for 2026-10-16 to 30 came to 174 MB of it.
  // So a fresh read is shared: its in-flight promise, then its text, for
  // SHARE_MS from when it started. A forced load (Refresh) always starts a
  // new read, which later loaders then share; a failed read is dropped, so the
  // next loader reads again; a different token or registry is a miss; and
  // dropConfigsShare() ends the share early. Each caller parses its own copy,
  // so no two loaders hold one object.
  const SHARE_MS = 60_000;
  let share = null;
  function dropConfigsShare() { share = null; }
  async function readConfigsCache(registry, token, force) {
    const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
    const key = registry + ':' + path, now = Date.now();
    let s = share;
    if (force || !s || s.key !== key || s.token !== token || now - s.t >= SHARE_MS) {
      // The cache is live registry state, written on main.
      const text = new window.GH({ token, repo: registry, ref: 'main' }).get(path, window.GH.FRESH).then(r => r.text);
      s = share = { key, token, t: now, text };
      text.catch(() => { if (share === s) share = null; });
    }
    return JSON.parse(await s.text);
  }

  function workPath(path) {
    return typeof path === 'string' && !/[:\\\r\n?#]/.test(path) &&
      path.split('/').every(p => p && p !== '.' && p !== '..');
  }

  // The one list in the app. The Research pane's Lifecycle filter takes its
  // options from the entries themselves and uses this only for their order.
  const LIFECYCLES = ['planning', 'investigating', 'concluded', 'maintaining', 'revising'];

  function validResearch(r) {
    return !!r && workPath(r.path) && /\.md$/i.test(r.path) &&
      !/(^|\/)docs\//.test(r.path) && typeof r.label === 'string' && !!r.label.trim() &&
      ['probe', 'exploration', 'case-study'].includes(r.kind) &&
      (r.lifecycle === undefined || LIFECYCLES.includes(r.lifecycle));
  }

  function projects(s) {
    return (Array.isArray(s.config.projects) ? s.config.projects : []).map(p => typeof p === 'string' ? { path: p } : p)
      .filter(p => p && workPath(p.path)).map(p => ({ repo: s.repo, ref: s.ref, path: p.path,
        label: p.label || p.path.split('/').pop(), icon: typeof p.icon === 'string' ? p.icon : '',
        landing: !!p.landing, inbox: !!p.inbox, outpost: !!p.powershellOutpost,
        tracker: p.tracker === false ? '' : typeof p.tracker === 'string' ?
          (/\.md$/.test(p.tracker) ? p.tracker : p.tracker.replace(/\/$/, '') + '/board.md') : p.path + '/tracker/board.md' }));
  }

  // A repeated path in one manifest lists once; an entry under a declared
  // project carries that project, the deepest that holds it.
  function research(sources) {
    return (sources || []).flatMap(s => {
      const ps = projects(s).sort((a, b) => b.path.length - a.path.length);
      const seen = new Set();
      return (Array.isArray(s.config.research) ? s.config.research : []).filter(r => {
        if (!validResearch(r) || seen.has(r.path)) return false;
        seen.add(r.path); return true;
      }).map(r => ({ ...r, repo: s.repo, ref: s.ref,
        project: ps.find(p => r.path.startsWith(p.path + '/')) || null }));
    });
  }

  async function readSources({ hub, hubRef = 'main', registry, token, authed = !!token, force = false, selRef = () => 'main' }) {
    const sources = [], errors = [];
    const read = async (repo, ref) => {
      const config = JSON.parse((await new window.GH({ token, repo, ref }).get('.web-tools.json', window.GH.FRESH)).text);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid repository manifest');
      return config;
    };
    try { sources.push({ repo: hub, ref: hubRef, config: await read(hub, hubRef) }); }
    catch (e) { errors.push('Web Tools declarations unavailable: ' + (e?.message || e)); }
    if (authed) {
      try {
        const cache = await readConfigsCache(registry, token, force);
        await Promise.all(Object.entries(cache?.repos || {}).filter(([repo, e]) =>
          repo !== hub && e?.config?.estate === true).map(async ([repo, e]) => {
          const ref = selRef(repo, '.web-tools.json');
          try { sources.push({ repo, ref, config: ref === 'main' ? e.config : await read(repo, ref) }); }
          catch (err) { errors.push(repo + ' declarations unavailable: ' + (err?.message || err)); }
        }));
      } catch (e) { errors.push('Other repositories unavailable: ' + (e?.message || e)); }
    }
    for (const s of sources) {
      const raw = s.config.research;
      if (raw !== undefined && (!Array.isArray(raw) || raw.some(r => !validResearch(r))))
        errors.push(s.repo + ' has an invalid research declaration.');
    }
    sources.sort((a, b) => (a.repo === hub ? -1 : b.repo === hub ? 1 : 0) || a.repo.localeCompare(b.repo));
    return { sources, errors };
  }

  window.WorkDeclarations = { SHARE_MS, LIFECYCLES, readConfigsCache, dropConfigsShare, workPath, validResearch, projects, research, readSources };
})();
