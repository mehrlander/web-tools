// kits/new-material.js — the New badge's review store.
//
// Inquiry new-badge-k5o3y2, question 7: the header's sparkle counts the floor
// panel's New page rows (lib/kits/fab-new.js, PAGES_BODY) not yet
// marked reviewed, and opens that page. A row's key is
// `change <owner/repo#n> <its last change>`; `page <row key> <its last change>`
// is the form before 2026-12-16, still read back. The per-unit rows of
// data/new-material.csv retired that day; their records, keyed
// `<owner/repo#n> <unit>`, may still sit in the store and are read by nothing.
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
// The record is { reviewed: { "<key>": "<UTC ISO>" } }. A write adds to a fresh
// read under that read's sha, and reads again if another write landed between
// the two, so two devices that each mark a different row keep both. Keys leave
// it only by `remove`, the Undo of a Mark all reviewed.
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
        async remove(ids) {
          const cur = readLocal();
          for (const id of ids) delete cur[id];
          writeLocal(cur);
          return cur;
        },
      };
    }
    // The file as it stands, with this page's own copy in place of an answer
    // from before its last write (kits/last-write.js).
    const read = async () => {
      let got = null;
      try { got = await gh.get(PATH, window.GH.FRESH); } catch (e) { if (e?.status !== 404) throw e; }
      if (!window.LastWrite && window.gh?.load) await window.gh.load('kits/last-write.js').catch(() => {});
      const mine = window.LastWrite?.ours(gh.repo, PATH, got && got.sha, gh.ref);
      if (mine?.text != null) got = mine;
      return { sha: got?.sha, reviewed: (got && JSON.parse(got.text)?.reviewed) || {} };
    };
    const TRIES = 3;
    let last = Promise.resolve();   // one write at a time
    const write = async (ids, drop) => {
      if (typeof gh.save !== 'function' && window.gh && window.gh.load) await window.gh.load('gh-store.js');
      const n = ids.length, message = `New badge: ${drop ? 'not reviewed' : 'reviewed'} ${n === 1 ? ids[0] : n + ' items'}`;
      for (let tries = 1; ; tries++) {
        const { sha, reviewed } = await read(), at = new Date().toISOString();
        for (const id of ids) if (drop) delete reviewed[id]; else reviewed[id] ||= at;
        try { await gh.save(PATH, { reviewed }, message, { sha, strict: true }); return reviewed; }
        catch (e) { if (![409, 422].includes(e?.status) || tries >= TRIES) throw e; }
      }
    };
    const queue = (ids, drop) => (last = last.catch(() => {}).then(() => write(ids, drop)));
    return {
      kind: 'shared',
      load: async () => (await read()).reviewed,
      add: (ids) => queue(ids, false),
      remove: (ids) => queue(ids, true),
    };
  }

  window.NewMaterial = { PATH, LOCAL, reviews };
})();
