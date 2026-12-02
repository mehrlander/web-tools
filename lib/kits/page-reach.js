// Which pages and app views a changed file reaches, and whether it is one
// page's own file or a shared one (inquiry activity-scope-51a6xp, with
// page-changes-abbayb). Read from two registries the commit hook
// regenerates: docs/components.csv, whose `pages` column names the UI units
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
  // A change's files grouped by target: each target's own files, and the
  // shared files listed once with the count of targets they reach.
  function change(index, paths) {
    const own = {}, shared = [];
    for (const p of paths || []) {
      const r = of(index, p);
      if (r.kind === 'own') (own[r.targets[0]] ||= []).push(p);
      else if (r.kind === 'shared') shared.push({ path: p, targets: r.targets.length });
    }
    return { own, shared };
  }
  window.PageReach = { index, of, change, target };
})();
