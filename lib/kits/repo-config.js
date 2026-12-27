// repo-config: a repository's .web-tools.json, read, cleaned and saved one way
// (window.RepoConfig), for the Config view, the repository dialog and each
// button that changes one field of it.
//
// A save goes under the sha the read gave, so a commit that landed meanwhile
// fails the save instead of being replaced by it.
(() => {
  const FILE = '.web-tools.json';
  // The fields a form binds, for a repository that has no file yet.
  const TEMPLATE = { icon: '', estate: false, group: '', note: '', order: 0, landing: '', pins: [], stage: { files: [], targets: [] } };

  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const text = (v) => typeof v === 'string' ? v.trim() : v;
  const filled = (list) => list.map(text).filter(Boolean);
  // An entry keeps the shape it was authored in, a bare path or an object. One
  // with no path goes, and so does an empty text field.
  const entries = (list, fields, path) => list.map((e) => {
    if (typeof e === 'string') return path(e.trim());
    if (!isObject(e) || !String(e.path || '').trim()) return null;
    const c = { ...e, path: path(String(e.path).trim()) };
    for (const k of fields) if (text(c[k]) === '') delete c[k]; else if (k in c) c[k] = text(c[k]);
    return c;
  }).filter(Boolean);

  // The least a file needs to say: an absent key means its default.
  function clean(o) {
    const c = JSON.parse(JSON.stringify(o || {}));
    for (const k of ['icon', 'mark', 'tone', 'weight', 'group', 'note', 'landing', 'scope']) {
      const v = String(c[k] || '').trim();
      if (v) c[k] = v; else delete c[k];
    }
    if (c.estate !== true) delete c.estate;
    if (!c.order) delete c.order; else c.order = Number(c.order);
    if (Array.isArray(c.pins)) c.pins = filled(c.pins);
    if (Array.isArray(c.projects)) c.projects = entries(c.projects, ['label', 'landing'], (p) => p.replace(/\/+$/, ''));
    if (Array.isArray(c.pages)) {
      c.pages = entries(c.pages, ['title', 'note', 'icon', 'thumb', 'project', 'viewLabel'], (p) => p);
      for (const p of c.pages) if (p.appView !== true) delete p.appView;
    }
    if (isObject(c.stage)) {
      for (const k of ['files', 'targets']) {
        if (Array.isArray(c.stage[k])) c.stage[k] = filled(c.stage[k]);
        if (!c.stage[k]?.length) delete c.stage[k];
      }
      if (!Object.keys(c.stage).length) delete c.stage;
    }
    for (const k of ['pins', 'projects', 'pages']) if (Array.isArray(c[k]) && !c[k].length) delete c[k];
    return c;
  }
  const print = (o) => JSON.stringify(clean(o), null, 2);

  // What keeps a text from being this file: '' when nothing does.
  function problem(draft) {
    try { return isObject(JSON.parse(draft)) ? '' : 'Top-level value must be an object'; }
    catch (e) { return String(e.message || e).replace(/^JSON\.parse:\s*/, ''); }
  }

  // { config, sha, text }, with no sha where there is no file. `broken` says
  // why the text is no config, which a reader can mend. A read that failed for
  // any reason but a 404 throws.
  async function read(gh) {
    const r = await window.GH.found(gh.get(FILE, window.GH.FRESH));
    if (!r) return { config: null, sha: null, text: '', broken: '' };
    const why = problem(r.text);
    return { config: why ? null : JSON.parse(r.text), sha: r.sha || null, text: r.text, broken: why && FILE + ' does not read as a config: ' + why };
  }

  // The sha the file now has.
  async function save(gh, config, sha, message = 'Update .web-tools.json via Web Tools') {
    if (typeof gh.save !== 'function') await window.gh.load('gh-store.js');
    return (await gh.save(FILE, config, message, { sha: sha || undefined, strict: true }))?.content?.sha || null;
  }
  const saveFailed = (e, then) => e?.status === 409 || e?.status === 422
    ? 'Not saved: .web-tools.json changed on GitHub after it was loaded. ' + then
    : 'Save failed: ' + (e?.message || e);

  // Change some fields of the file as it is now: change(config) edits it.
  async function patch(gh, change, message) {
    const r = await read(gh).catch((e) => { throw new Error('could not read .web-tools.json, so nothing was saved (' + (e?.message || e) + ')'); });
    if (r.broken) throw new Error(r.broken + ', so nothing was saved');
    const config = r.config || {};
    change(config);
    await save(gh, config, r.sha, message);
    return config;
  }

  window.RepoConfig = { FILE, TEMPLATE, clean, print, problem, read, save, saveFailed, patch };
})();
