// work-declarations.js: the estate's work declarations, the `projects` and
// `research` entries in each repository's .web-tools.json, read once by a
// shared path. The Map's Projects, Probes and Exploration tabs and the
// Activity group's Research pane read them through this kit.
//
//   readConfigsCache(registry, token, force, draw)  the registry's config
//                              cache (state/configs.json), parsed, {} where
//                              there is none; `draw` as StateFiles.read has it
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
//   readSources(o) -> { sources, errors, readErrors }; readErrors leaves out
//                     what is wrong with a research entry
//     o: { hub, hubRef, registry, token, authed, force, selRef(repo, path), draw }
//     authed (default: a token is given) decides whether the cache is read.
//     The hub's manifest is read at hubRef; signed in, every estate
//     repository's comes from the config cache, re-read at its selected ref
//     where that is not main. Sorted hub first, then by name. `draw(sources)`
//     is called while those reads are out, with what the page or this device
//     holds of the cache.
//
// Attaches to window.WorkDeclarations, loaded via
// gh.load('kits/work-declarations.js').
(() => {
  // Several loaders of the Map read the config cache at once. The page holds one
  // copy of it (kits/state-files.js), which GitHub names current at most a minute
  // before it is given here, or now for a forced load. Nothing writes to it.
  async function readConfigsCache(registry, token, force, draw) {
    if (!window.StateFiles) await window.gh.load('kits/state-files.js');
    const reg = new window.GH({ token, repo: registry, ref: 'main' });
    return (await window.StateFiles.read(reg, 'state/configs.json', { fresh: !!force, draw })).doc || {};
  }
  // The Map still asks for this (lib/alpineComponents/map.js). No copy outlives a
  // token or a crawl of this page, so there is nothing to do.
  function dropConfigsShare() {}

  const workPath = (path) => window.RepoAddress.isPath(path);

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
        landing: !!p.landing, inbox: !!p.inbox, outpost: !!p.powershellOutpost }));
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

  const hubFirst = (hub) => (a, b) => (a.repo === hub ? -1 : b.repo === hub ? 1 : 0) || a.repo.localeCompare(b.repo);
  async function readSources({ hub, hubRef = 'main', registry, token, authed = !!token, force = false, selRef = () => 'main', draw = null }) {
    const sources = [], errors = [];
    const read = async (repo, ref) => {
      const config = JSON.parse((await new window.GH({ token, repo, ref }).get('.web-tools.json', window.GH.FRESH)).text);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid repository manifest');
      return config;
    };
    const members = (cache) => Object.entries(cache?.repos || {}).filter(([, e]) => e?.config?.estate === true);
    const refIn = (repo) => repo === hub ? hubRef : selRef(repo, '.web-tools.json');
    const early = draw && ((cache) => draw(members(cache).filter(([repo]) => refIn(repo) === 'main')
      .map(([repo, e]) => ({ repo, ref: 'main', config: e.config })).sort(hubFirst(hub))));
    const estate = authed && readConfigsCache(registry, token, force, early);
    if (estate) estate.catch(() => { /* said below */ });
    try { sources.push({ repo: hub, ref: hubRef, config: await read(hub, hubRef) }); }
    catch (e) { errors.push('Web Tools declarations unavailable: ' + (e?.message || e)); }
    if (estate) {
      // A cache that did not refresh is still what this device last read of it.
      const cache = await estate.catch((e) => {
        errors.push('Other repositories ' + (e.at ? 'not refreshed, shown as of ' + window.GH.ago(e.at) : 'unavailable') + ': ' + window.GH.why(e));
        return e.doc;
      });
      await Promise.all(members(cache).filter(([repo]) => repo !== hub).map(async ([repo, e]) => {
        const ref = refIn(repo);
        try { sources.push({ repo, ref, config: ref === 'main' ? e.config : await read(repo, ref) }); }
        catch (err) { errors.push(repo + ' declarations unavailable: ' + (err?.message || err)); }
      }));
    }
    const readErrors = errors.slice();
    for (const s of sources) {
      const raw = s.config.research;
      if (raw !== undefined && (!Array.isArray(raw) || raw.some(r => !validResearch(r))))
        errors.push(s.repo + ' has an invalid research declaration.');
    }
    sources.sort(hubFirst(hub));
    return { sources, errors, readErrors };
  }

  window.WorkDeclarations = { LIFECYCLES, readConfigsCache, dropConfigsShare, workPath, validResearch, projects, research, readSources };
})();
