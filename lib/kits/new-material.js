// kits/new-material.js — the "New" badge, as data and a review store.
//
// Inquiry new-badge-k5o3y2: app material a merged pull request added or
// altered carries a "New" mark until the owner says it was reviewed. The rows
// are data/new-material.csv, one per pull request and UI unit, which the
// merging session confirms from the candidates node/new-material.mjs derives.
// Each row carries the pull request guide's "What this PR does" sentence and
// the pointers the popover links: the inquiry record, a look link, the session.
//
// A unit is a data/ui-units key, `<repo>:<path>`, such as
// `web-tools:view/rendered/walkthroughs` or `web-tools:map/showing`. Its
// parents are its path's prefixes, so a mark rolls up by prefix:
//
//   mark(rows, key)  'new' when a row names `key` itself, 'dot' when a row
//                    names a unit under it, '' otherwise
//   viewOf(unit)     the app view the unit sits in: `view/<v>` gives v and
//                    `map/<tab>` gives 'map'; '' for a unit no view holds,
//                    such as `fab/recent`, which then shows in the list only
//
// Review state goes through one adapter, reviews(opts), with two backings:
//
//   shared   reviews/new-material.json in the registry repository (default
//            mehrlander/web-tools-private), read and written with the
//            viewer's token, as the Lists view writes lists/. One record for
//            every device the owner signs in on.
//   browser  localStorage, for a viewer with no token. Says so: `kind` is
//            'browser', and the panel names it.
//
// The record is { reviewed: { "<pr> <unit>": "<UTC ISO>" } }. A write
// re-reads the file first and adds to what it finds, so two devices that each
// mark a different row keep both. Rows are never removed from it.
//
// Pure apart from reviews(): no DOM, no Alpine. Attaches window.NewMaterial,
// loaded via gh.load('kits/new-material.js').
(() => {
  const PATH = 'reviews/new-material.json';
  const LOCAL = 'wt.new-material.reviewed';

  const idOf = r => r.pr + ' ' + r.unit;
  const rest = unit => String(unit || '').replace(/^[\w.-]+:/, '');

  function viewOf(unit) {
    const p = rest(unit).split('/');
    if (p[0] === 'view' && p[1]) return p[1];
    if (p[0] === 'map') return 'map';
    return '';
  }

  // The rows still awaiting review, newest merge first.
  function open(rows, reviewed) {
    const done = reviewed || {};
    return (rows || []).filter(r => r.pr && r.unit && !done[idOf(r)])
      .sort((a, b) => String(b.merged).localeCompare(String(a.merged)));
  }

  function mark(rows, key) {
    if (!key) return '';
    let under = false;
    for (const r of rows || []) {
      if (r.unit === key) return 'new';
      if (r.unit.startsWith(key + '/')) under = true;
    }
    return under ? 'dot' : '';
  }

  // One group per pull request, in the rows' order: { pr, merged, line,
  // inquiry, session, rows }. A pull request's rows share its one line.
  function byPr(rows) {
    const out = [], at = new Map();
    for (const r of rows || []) {
      let g = at.get(r.pr);
      if (!g) { g = { pr: r.pr, merged: r.merged, line: r.line, inquiry: r.inquiry, session: r.session, rows: [] }; at.set(r.pr, g); out.push(g); }
      g.rows.push(r);
    }
    return out;
  }

  // `owner/repo#n` → { repo, n, url }.
  function pull(pr) {
    const m = String(pr || '').match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
    return m ? { repo: m[1], n: +m[2], url: window.RepoAddress ? window.RepoAddress.github.pull(m[1], m[2]) : '' } : null;
  }

  // The one line as HTML: escaped, with `code` spans drawn as code.
  const lineHtml = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    .replace(/`([^`]+)`/g, '<code>$1</code>');

  // A unit's label for a list row: the path after the repo, `/` read as `›`.
  const label = unit => rest(unit).replace(/^view\//, '').split('/').join(' › ');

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
    return {
      kind: 'shared',
      load: read,
      async add(ids) {
        const cur = await read(), at = new Date().toISOString();
        for (const id of ids) cur[id] ||= at;
        if (typeof gh.save !== 'function' && window.gh && window.gh.load) await window.gh.load('gh-store.js');
        const n = ids.length;
        await gh.save(PATH, { reviewed: cur }, n === 1 ? `New badge: reviewed ${ids[0]}` : `New badge: reviewed ${n} items`);
        return cur;
      },
    };
  }

  window.NewMaterial = { PATH, LOCAL, idOf, viewOf, open, mark, byPr, pull, label, lineHtml, reviews };
})();
