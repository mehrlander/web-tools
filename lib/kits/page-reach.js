// Which pages and app views a changed file reaches, and whether it is one
// page's own file or a shared one (inquiry activity-scope-51a6xp, with
// page-changes-abbayb). Read from two generated
// registries: docs/components.csv, whose `pages` column names the UI units
// a component shows in, and docs/kits.csv, whose `used_by` column names the
// pages and components that load a kit. A unit rolls up to its view (a Map
// tab to the Map view), since a change list is read per page or view; the
// finer unit stays in `units`. A file reaching one target is that target's
// own; a file reaching more is shared, so a page's history lists it once as
// shared rather than as a change of its own.
(() => {
  const split = v => String(v || '').split(';').filter(Boolean);
  // web-tools:map/categories → web-tools:view/map; web-tools:view/project/app
  // → web-tools:view/project; a page stays itself.
  function target(unit) {
    const [repo, rest = ''] = unit.split(':');
    const [head, sub] = rest.split('/');
    if (head === 'map') return repo + ':view/map';
    if (head === 'view' && sub) return repo + ':view/' + sub;
    return unit;
  }
  // The unit an app address names: view=map&tab=tests → web-tools:map/tests,
  // view=docs&tab=classes → web-tools:view/docs/classes; '' where it names no tab.
  const unitAt = (view, tab) => !view || !tab ? '' : view === 'map' ? 'web-tools:map/' + tab
    : 'web-tools:view/' + (KEYS[view] || view) + '/' + tab;
  function index(components, kits) {
    const units = new Map();
    const add = (path, list) => {
      const set = units.get(path) || new Set();
      list.forEach(u => set.add(u));
      units.set(path, set);
    };
    for (const row of components || []) add(row.path, split(row.pages));
    const of = file => /^pages\/.+\.html$/.test(file) ? ['web-tools:' + file] : [...(units.get(file) || [])];
    for (const row of kits || []) add(row.path, split(row.used_by).flatMap(of));
    for (const row of components || []) for (const kit of split(row.kits)) add('lib/kits/' + kit + '.js', split(row.pages));
    return units;
  }
  // One file: own (one target), shared (several), or none (no page reaches
  // it, such as a doc or a test). A page file reaches itself.
  function of(index, path) {
    const page = /^pages\/.+\.html$/.test(path) ? ['web-tools:' + path] : [];
    const units = [...new Set([...page, ...(index.get(path) || [])])].sort();
    const targets = [...new Set(units.map(target))].sort();
    return { path, kind: targets.length === 0 ? 'none' : targets.length === 1 ? 'own' : 'shared', targets, units };
  }
  // The key the app opens for each key an address may still write, as
  // LinkRoute.viewKey has it (page-reach.test.mjs holds the two together).
  const KEYS = { context: 'docs', content: 'tools', usage: 'token-usage', looks: 'rendered', waiting: 'calls' };
  // The target a walkthrough opens on, from the page its record names:
  // app/?view=map&tab=x → web-tools:view/map; pages/x.html#… → that page.
  function ofPage(page) {
    const p = String(page || '').replace(/^\//, '');
    const view = /^app\/(?:index\.html)?\?(?:.*&)?view=([\w-]+)/.exec(p);
    if (view) return target('web-tools:view/' + (KEYS[view[1]] || view[1]));
    const file = /^(pages\/[^?#]+\.html)/.exec(p);
    return file ? 'web-tools:' + file[1] : '';
  }
  // One row per target, for a page-focused list: the merged changes that
  // touched the target's own files, newest first, and the walkthroughs that
  // open on it. A change touching only shared files is counted once in
  // `sharedOnly` rather than listed under every page it reaches. A row's
  // `shared` holds the changes that reached it through shared files alone,
  // kept apart from `changes` and only on a row that exists for another
  // reason, so a shared file makes no row of its own.
  // prs: [{number, title, merged, files, …}], every other key carried onto
  // the entry; looks: [{page, …}]. An entry's `files` are the target's own
  // files the change touched and its `sharedFiles` the shared files reaching
  // the target.
  function targets(index, prs, looks) {
    const rows = new Map();
    const at = t => rows.get(t) || rows.set(t, { target: t, changes: [], shared: [], looks: [], latest: '' }).get(t);
    const later = [];
    let sharedOnly = 0;
    for (const { files, ...pr } of prs || []) {
      const own = {}, shared = {};
      for (const p of files || []) {
        const r = of(index, p);
        if (r.kind === 'own') (own[r.targets[0]] ||= []).push(p);
        else if (r.kind === 'shared') for (const t of r.targets) (shared[t] ||= []).push(p);
      }
      if (!Object.keys(own).length && Object.keys(shared).length) sharedOnly++;
      for (const t of Object.keys(own)) {
        const r = at(t);
        r.changes.push({ ...pr, files: own[t], sharedFiles: shared[t] || [] });
        if (pr.merged > r.latest) r.latest = pr.merged;
      }
      for (const t of Object.keys(shared)) if (!own[t]) later.push([t, { ...pr, files: [], sharedFiles: shared[t] }]);
    }
    for (const l of looks || []) {
      const t = ofPage(l.page);
      if (!t) continue;
      const r = at(t);
      r.looks.push(l);
      if ((l.made || '') > r.latest) r.latest = l.made || '';
    }
    for (const [t, c] of later) if (rows.has(t)) rows.get(t).shared.push(c);
    const newest = (a, b) => String(b.merged).localeCompare(String(a.merged));
    for (const r of rows.values()) { r.changes.sort(newest); r.shared.sort(newest); }
    const list = [...rows.values()].sort((a, b) => b.latest.localeCompare(a.latest) || a.target.localeCompare(b.target));
    return { rows: list, sharedOnly };
  }
  // The files that are one target's own: the page file itself, and each
  // registry file that reaches that target alone. The FAB's Render tab reads
  // the commits of these files for the page's change list (inquiry
  // page-changes-abbayb); a shared file is left out, as in `targets`. Given a
  // `unit` of that target (one Map tab), the files that draw the unit, where
  // it has any, with a file drawing fewer units first.
  function ownFiles(index, t, unit) {
    const page = /^web-tools:(pages\/.+\.html)$/.exec(t || '');
    const out = new Set(page ? [page[1]] : []);
    for (const p of index.keys()) {
      const r = of(index, p);
      if (r.kind === 'own' && r.targets[0] === t) out.add(p);
    }
    const all = [...out].sort();
    const mine = unit ? all.filter(p => index.get(p)?.has(unit)) : [];
    return mine.length ? mine.sort((a, b) => index.get(a).size - index.get(b).size) : all;
  }
  window.PageReach = { index, of, target, ofPage, targets, ownFiles, unitAt };
})();
