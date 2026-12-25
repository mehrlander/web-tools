// kits/new-material.js — the New badge's review store.
//
// Inquiry new-badge-k5o3y2, question 7: the header's sparkle counts the floor
// panel's New page rows (lib/kits/fab-new.js, PAGES_BODY) not yet
// marked reviewed, and opens that page. A row's key is
// `page <row key> <its last change>`; a headline's (kits/headlines.js) is
// `headline <week>/<id>`. The per-unit rows of data/new-material.csv and their
// chips retired on 2026-12-16; their records, keyed `<owner/repo#n> <unit>`,
// may still sit in the store and are read by nothing.
//
// One adapter, reviews(opts), with two backings:
//
//   shared   reviews/new-material.json in the registry repository (default
//            mehrlander/web-tools-private), read and written with the
//            viewer's token, as the Lists view writes lists/. One record for
//            every device the owner signs in on.
//   browser  localStorage, for a viewer with no token. Says so: `kind` is
//            'browser', and the page names it.
//
// The record is { reviewed: { "<key>": "<UTC ISO>" } }. A write re-reads the
// file first and adds to what it finds, so two devices that each mark a
// different row keep both. Keys are never removed from it.
//
// No DOM, no Alpine. Attaches window.NewMaterial, loaded via
// gh.load('kits/new-material.js').
(() => {
  const PATH = 'reviews/new-material.json';
  const LOCAL = 'wt.new-material.reviewed';

  function readLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL) || '{}') || {}; } catch { return {}; }
  }
  function writeLocal(v) {
    try { localStorage.setItem(LOCAL, JSON.stringify(v)); } catch {}
  }

  // The review store. `gh` is a GH instance on the registry repository's main,
  // or null for the browser backing.
  function reviews({ gh } = {}) {
    if (!gh) {
      return {
        kind: 'browser',
        async load() { return readLocal(); },
        async add(ids) {
          const cur = readLocal(), at = new Date().toISOString();
          for (const id of ids) cur[id] ||= at;
          writeLocal(cur);
          return cur;
        },
      };
    }
    const FRESH = () => (window.GH && window.GH.FRESH) || { cache: 'no-store' };
    const read = async () => {
      try { return (JSON.parse((await gh.get(PATH, FRESH())).text) || {}).reviewed || {}; }
      catch (e) { if (e && e.status === 404) return {}; throw e; }
    };
    // One write at a time, each over the last one's marks too, since GitHub
    // can answer a read with the file as it was before the last write.
    let last = Promise.resolve(), mine = {};
    const add = async (ids) => {
      const cur = { ...mine, ...await read() }, at = new Date().toISOString();
      for (const id of ids) cur[id] ||= at;
      if (typeof gh.save !== 'function' && window.gh && window.gh.load) await window.gh.load('gh-store.js');
      const n = ids.length;
      await gh.save(PATH, { reviewed: cur }, n === 1 ? `New badge: reviewed ${ids[0]}` : `New badge: reviewed ${n} items`);
      return (mine = cur);
    };
    return {
      kind: 'shared',
      load: read,
      add(ids) { return (last = last.catch(() => {}).then(() => add(ids))); },
    };
  }

  window.NewMaterial = { PATH, LOCAL, reviews };
})();
