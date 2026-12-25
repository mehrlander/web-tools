// kits/route-activity.js — rank the app's own routes by when the code behind
// each last moved, and join each to the work in flight against it.
//
// The estate has three readings of its motion already (branches, sessions,
// guides) and all three are keyed to GIT: a branch, the session that ran it,
// the body that accounts for it. None of them says WHICH PART OF THE UI moved,
// and the UI is what most of the work is. This is the fourth reading, keyed to
// the ADDRESS: for each destination the app can be sent to, when did its code
// last change, and is anything open against it now.
//
// THE JOIN IS FILES, AND FILES ARE COARSER THAN ROUTES. This is the honest
// limit and the pane states it rather than hiding it. Nine routes render out of
// lib/alpineComponents/estate.js, so a commit there lights all nine; the shell
// (app/index.html) holds the router and every pane's outer
// markup, so a commit there lights everything and is therefore excluded from
// attribution and reported on its own. What survives that is still a real
// reading, and the exclusions are themselves the finding: a route with no file
// of its own has no code of its own, which is a fact about the app the app
// could not previously state.
//
// Pure. No fetch, no DOM, no Alpine: the caller hands in the manifest, a
// path -> last-commit map, and whatever branches it knows about, and gets rows
// back. Same split as lib/kits/guide-index.js and lib/kits/repo-activity-cache.js
// (pure fold here, crawl in the shell), which is what makes it testable.
//
//   routeActivity.routesByFile(manifest)          -> Map path -> [route keys]
//   routeActivity.rank(manifest, { touches, branches, now }) -> ranked rows
//   routeActivity.shellRow(manifest, { touches })  -> the excluded shell's own row
//
// Attaches to window.routeActivity, loaded via gh.load('kits/route-activity.js').
(() => {
  // A file carrying more than this many routes says nothing about any one of
  // them when it changes. It is still listed on every row it belongs to, and
  // still dates the row when it is the only file there is; what it loses is
  // the right to be the row's REASON, so a row backed only by wide files reads
  // "shared" rather than claiming a date it did not earn.
  const WIDE = 3;

  // The deployed app: the one page every route is an address INTO, so a route
  // link is this plus a query and never a path of its own.
  const APP = 'https://mehrlander.github.io/web-tools/app/';
  // The renderer a route link at a ref goes through (viewUrl below).
  const TOSS = 'https://mehrlander.github.io/web-tools/pages/toss-render.html';
  // What the app loads at a branch. Named here because the staleness rule
  // below is about this file and not about lib/ in general.
  const BUNDLE = 'dist/app.js';   // the app's own pre-build since 2026-09-02; dist/web-tools.js serves the other pages

  const list = (v) => Array.isArray(v) ? v : [];

  // Which routes each declared file carries. Built from the manifest alone, so
  // "shared" is derived and never authored: a file becomes shared by being
  // named twice, which is the only way it could have become shared in fact.
  function routesByFile(manifest) {
    const m = new Map();
    for (const r of list(manifest?.routes)) {
      for (const p of list(r.files)) {
        if (!m.has(p)) m.set(p, []);
        m.get(p).push(r.key);
      }
    }
    return m;
  }

  // Newest of a set of touches. A touch is whatever the caller read for a path
  // ({ date, sha, subject, url, author }); only `date` is required, and a path
  // with no touch simply does not vote.
  function newest(touches) {
    let best = null;
    for (const t of touches) {
      if (!t || !t.date) continue;
      if (!best || t.date > best.date) best = t;
    }
    return best;
  }

  // One route's row. `own` files are the ones narrow enough to date the row;
  // every declared file is still reported, with its own touch and its share
  // count, so the reader can see what the row is standing on.
  function rowFor(route, { byFile, touches, branches, shell }) {
    const files = list(route.files)
      .filter(p => p !== shell)
      .map(p => {
        const keys = byFile.get(p) || [];
        return { path: p, routes: keys.length, shared: keys.length > 1,
                 wide: keys.length >= WIDE, touch: touches[p] || null };
      });
    const own = files.filter(f => !f.wide);
    // The row's date comes from its narrow files when it has any, and falls
    // back to its wide ones when it does not, flagged so the reading is never
    // silently borrowed from a file nine routes share.
    const lastTouch = newest(own.map(f => f.touch)) || newest(files.map(f => f.touch));
    const borrowed = !!lastTouch && !own.some(f => f.touch && f.touch.date === lastTouch.date);
    // The branch join takes the same rule as the date, and for the same reason.
    // A PR that edits estate.js touches nine routes' declared files, so a naive
    // join reports work open on all nine; the first render of this pane said
    // "11 with work open" off three PRs. A branch is OPEN ON a route when it
    // touches a narrow file, and merely NEAR it when its only hit is a file
    // several routes share. Both are shown; only the first is counted.
    const narrow = new Set(own.map(f => f.path));
    const paths = new Set(files.map(f => f.path));
    const hits = (b) => list(b.files).filter(p => paths.has(p));
    const touching = list(branches).filter(b => hits(b).length);
    const open = [], near = [];
    for (const b of touching) {
      const h = hits(b);
      (h.some(p => narrow.has(p)) ? open : near).push({ ...b, hits: h });
    }
    return {
      ...route,
      files,
      ownCount: own.length,
      hasOwnCode: files.length > 0,
      lastTouch,
      borrowed,
      branches: open,
      nearBranches: near,
      // A route nothing is open against and nothing has touched still belongs
      // in the list: the inventory is the point, and an untouched route is the
      // one reading a recency list alone would never surface.
      quiet: !lastTouch && open.length === 0,
    };
  }

  // Three tiers, then date within each. The tiers are the whole point of the
  // ordering: a flat sort by date puts a route at the top because a file nine
  // routes share happened to move, which is the reading this pane exists to
  // avoid making. So a row dated by its OWN narrow file outranks every
  // borrowed one however fresh, a borrowed date outranks no date at all, and
  // an undated row falls to the bottom rather than to the top on an empty
  // string. Work open breaks a tie inside a tier, and manifest order breaks
  // what is left, so the order is total and stable.
  function tier(r) { return r.lastTouch ? (r.borrowed ? 1 : 0) : 2; }

  function rank(manifest, opts = {}) {
    const touches = opts.touches || {};
    const branches = list(opts.branches);
    const byFile = routesByFile(manifest);
    const shell = manifest?.shell || '';
    const rows = list(manifest?.routes).map((r, i) =>
      ({ ...rowFor(r, { byFile, touches, branches, shell }), _i: i }));
    rows.sort((a, b) => {
      const at = tier(a), bt = tier(b);
      if (at !== bt) return at - bt;
      const ad = a.lastTouch?.date || '', bd = b.lastTouch?.date || '';
      if (ad !== bd) return ad < bd ? 1 : -1;
      if (a.branches.length !== b.branches.length) return b.branches.length - a.branches.length;
      return a._i - b._i;
    });
    return rows.map(({ _i, ...r }) => r);
  }

  // The shell's own row: excluded from attribution above precisely because it
  // touches everything, and reported here so the exclusion is visible rather
  // than felt as a gap.
  function shellRow(manifest, opts = {}) {
    const p = manifest?.shell || '';
    if (!p) return null;
    const touches = opts.touches || {};
    return { path: p, touch: touches[p] || null,
             routes: list(manifest?.routes).length, note: manifest?.shellNote || '' };
  }

  // Every path the caller has to read a last-commit for, deduped, shell
  // included. The shell's own reading needs it and no route's does.
  function pathsToRead(manifest) {
    const s = new Set(routesByFile(manifest).keys());
    if (manifest?.shell) s.add(manifest.shell);
    return [...s];
  }

  // Fold ranked rows into their nav STOPS, which is the level the router lost.
  // Six sub-tabs are addressed as their own ?view= key because each used to be
  // a nav stop and kept its key when its pane moved under another; listing
  // those at the same rank as live destinations is what made a flat list read
  // oddly. `stop` puts the level back.
  //
  // ORDER IS INHERITED, NOT RECOMPUTED. `rank` has already sorted by tier then
  // date, so grouping by first appearance gives exactly "stops by their
  // freshest member, rows by recency inside" with no second sort to disagree
  // with the first. An earlier draft grouped by a fixed manifest order and cost
  // the pane its headline, an hour-old route sitting below a six-day-old one;
  // taking the order from the ranking is what makes grouping safe here.
  //
  // A stop owning ONE route is not a grouping and says so (`solo`), so the pane
  // can render it as a plain row rather than a section of one.
  function stops(rows) {
    const out = [], byStop = new Map();
    for (const r of list(rows)) {
      const key = r.stop || r.label || r.key;
      let g = byStop.get(key);
      if (!g) { g = { stop: key, rows: [], group: r.group }; byStop.set(key, g); out.push(g); }
      g.rows.push(r);
    }
    for (const g of out) {
      g.solo = g.rows.length === 1;
      // The stop's own reading is its freshest row's, which is its first: the
      // rows arrived in rank order and grouping preserved it.
      g.lastTouch = g.rows[0].lastTouch || null;
      g.borrowed = !!g.lastTouch && g.rows[0].borrowed;
      g.open = g.rows.reduce((n, r) => n + r.branches.length, 0);
    }
    return out;
  }

  // The join run backwards: given a changed-file list, which routes does it
  // touch. `rank` answers "what is open against this route" for a pane that
  // starts from routes; this answers "what is this branch working on" for a
  // pane that starts from branches. Same rule in both directions, deliberately:
  // a hit on a narrow file is ON the route, a hit only on a file three or
  // more routes share is NEAR it, and the shell is never a hit at all. Two
  // panes disagreeing about the same pair of facts would be worse than either
  // pane not showing it.
  function routesTouched(manifest, files) {
    const byFile = routesByFile(manifest);
    const shell = manifest?.shell || '';
    const set = new Set(list(files));
    const on = [], near = [];
    for (const r of list(manifest?.routes)) {
      const own = [], any = [];
      for (const p of list(r.files)) {
        if (p === shell || !set.has(p)) continue;
        any.push(p);
        if ((byFile.get(p) || []).length < WIDE) own.push(p);
      }
      if (!own.length) { if (any.length) near.push({ ...r, hits: any }); continue; }
      const tab = tabFor(r, any);
      on.push(tab ? { ...r, hits: any, tab } : { ...r, hits: any });
    }
    return { on, near };
  }

  // WHICH SUB-TAB, when the caller says which files each of a route's tabs
  // reads (`tabFiles`: tab key -> exact paths). The app builds Map's from the
  // links in docs/map-tabs.csv (tabFilesFrom, below). The answer is the tab
  // most of the hits belong to, and only when one tab leads: a branch that adds
  // a document also writes its row in docs/docs.csv, another tab's file, so "every
  // hit in one tab" would seldom answer. A tie, or no hit in any tab (the
  // component itself is every tab), names none, and the chip stays the route.
  // Carried from web-tools #850, where the same idea was five substring tests
  // hard-coded into this kit.
  function tabFor(route, hits) {
    const count = {};
    for (const [k, files] of Object.entries(route?.tabFiles || {}))
      for (const p of list(hits)) if (list(files).includes(p)) count[k] = (count[k] || 0) + 1;
    const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]);
    if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return '';
    return ranked[0][0];
  }

  // tabFiles from map-tabs.csv rows: each lede's `refs` (phrase=path pairs),
  // exact files only. A folder ref claims nothing, since `docs/` would put half
  // the repository on the Docs tab.
  function tabFilesFrom(rows) {
    const out = {};
    for (const r of list(rows)) {
      const files = String(r?.refs || '').split(';')
        .map(p => p.slice(p.indexOf('=') + 1).trim())
        .filter(p => p && !p.endsWith('/'));
      if (r?.tab && files.length) out[r.tab] = files;
    }
    return out;
  }

  // THE NEAR SET AS ONE SLOT, and the pixels are the argument. A file is wide
  // precisely by being declared many times, so a branch touching one brushes
  // every route that declares it: seven, for the app's own estate.js. Rendered
  // as a chip each, that is two lines of ghosted labels above the one line that
  // answers the question, on a phone, every time. The fact is worth keeping,
  // since it says the branch is not as narrow as the solid chips suggest, and
  // it is worth exactly one slot.
  //
  // The note is here rather than in either view because both views draw it and
  // a second copy is a second thing to drift: branch-brief built this string
  // inline and the estate's rows rendered the near set as links instead, which
  // is the disagreement `routesTouched` exists to prevent. It is also the rule
  // against offering the link: every route in this set is one the rule says the
  // branch cannot be claimed to change, so a chip that opened one would hand a
  // reader the address the set exists to withhold.
  function nearNote(near) {
    const rs = list(near);
    if (!rs.length) return '';
    const files = [...new Set(rs.flatMap(r => list(r.hits)))];
    return rs.map(r => r.label).join(', ')
         + ': touched only through ' + files.join(', ')
         + ', which several routes share, so this branch cannot be said to change them';
  }


  // ── The manifest, and the address it yields ─────────────────────────────
  //
  // Assembling the manifest was written out three times: in estate.js, in
  // branch-brief.js, and in the test that holds this file honest. Three copies
  // of a shape is three ways for a reader of one of them to be wrong about the
  // other two, and the shell row is exactly the part that reads as a sibling
  // key until you notice it is not. So the fold owns its own input shape.
  //
  // Rows arrive PARSED, with `files` and `tabs` already split, because the two
  // callers reach for different CSV readers (window.Csv in the browser,
  // registries-load.mjs in the suite) and neither belongs in a pure fold. What
  // this owns is which row is the shell, which vocabulary rows are the groups,
  // and the fact that the shell is not a route.
  function manifest(routeRows, vocabRows) {
    const all = list(routeRows);
    const shell = all.find(r => r.key === 'shell');
    return {
      // `app` and `shell` are the same path under two names, and both are kept
      // because they answer different questions: the file to read, and the
      // path attribution has to exclude.
      app: shell?.files?.[0] || '',
      shell: shell?.files?.[0] || '',
      shellNote: shell?.what || '',
      groups: list(vocabRows)
        .filter(v => v.registry === 'app-routes' && v.property === 'group')
        .map(v => ({ key: v.value, label: v.label, gloss: v.gloss })),
      routes: all.filter(r => r.key !== 'shell'),
    };
  }

  // Whether a route can be OPENED from a row rather than merely named on one.
  // Only a bare `?view=<key>` qualifies: an address carrying a placeholder (a
  // repo, a file path, a promoted page) cannot be opened from a row that does
  // not know which one, and a link that lands nowhere is worse than no link.
  function openable(route) { return /^\?view=[a-z][a-z-]*$/.test(route?.address || ''); }

  // The address that opens a route AT A REF, which is the whole point of the
  // reverse join being drawn at all. A chip that says "this branch is working
  // on Stage" and then opens Stage on main has dropped the branch at the one
  // moment it mattered.
  //
  // At a ref it is a toss of the app: toss-render hands the framed app its
  // ref, so the app boots the branch's bundle. The toss supersedes `?use=` as
  // the preview link (docs/showing-consolidation.md); `?use=` links already
  // handed over keep working. The same address python/showing.py writes for
  // the lib-only case, deliberately, so the app and the script cannot hand a
  // reader two different links for one question. It carries ?top, as every
  // toss of the app does: the app routes on its own address, and a framed
  // preview drops the history entries it writes, so Back would leave the
  // preview instead of walking its views.
  function viewUrl(route, ref) {
    if (!openable(route)) return '';
    const q = '?view=' + route.key + (route.tab ? '&tab=' + encodeURIComponent(route.tab) : '');
    if (!ref) return APP + q;
    return TOSS + '?top#gh=mehrlander/web-tools@' + encodeURIComponent(ref).replace(/%2F/g, '/') + ':app/index.html' + q;
  }

  // The caveat that rides every link at a branch and is invisible without it.
  // Because the app loads the BUNDLE and not lib/, a branch that changed a
  // component without running `npm run build:lib` serves last week's code under
  // a link that resolves, renders, and looks right. The commit hook rebuilds,
  // so this fires on an unpushed rebuild or a --no-verify commit; either way the
  // reader wants to know before trusting what they see.
  function bundleStale(files) {
    const paths = list(files);
    return paths.some(p => p.startsWith('lib/')) && !paths.includes(BUNDLE);
  }

  window.routeActivity = { WIDE, APP, TOSS, BUNDLE, manifest, openable, viewUrl, bundleStale,
                           routesByFile, rank, stops, routesTouched, tabFor, tabFilesFrom, nearNote, shellRow,
                           pathsToRead, newest };
})();
