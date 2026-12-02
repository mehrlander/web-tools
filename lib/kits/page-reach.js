// Which pages and app views a changed file reaches, and whether it is one
// page's own file or a shared one (inquiry activity-scope-51a6xp, with
// page-changes-abbayb). Read from docs/components.csv, which the commit hook
// regenerates: a component's `pages` column names every target it mounts
// in, and its `kits` column names the kits it loads. A file reaching one
// target is that target's own; a file reaching more is shared, so a page's
// history lists it once as "shared", not as a change of its own.
(() => {
  const split = v => String(v || '').split(';').filter(Boolean);
  function index(rows) {
    const reach = new Map();
    const add = (path, targets) => {
      const set = reach.get(path) || new Set();
      targets.forEach(t => set.add(t));
      reach.set(path, set);
    };
    for (const row of rows || []) {
      const targets = split(row.pages);
      add(row.path, targets);
      for (const kit of split(row.kits)) add('lib/kits/' + kit + '.js', targets);
    }
    return reach;
  }
  // One file: own (one target), shared (several), or none (no page reaches
  // it, such as a doc or a test). A page file reaches itself.
  function of(reach, path) {
    const page = /^pages\/.+\.html$/.test(path) ? ['web-tools:' + path] : [];
    const targets = [...new Set([...page, ...(reach.get(path) || [])])].sort();
    return { path, kind: targets.length === 0 ? 'none' : targets.length === 1 ? 'own' : 'shared', targets };
  }
  // A change's files grouped by target: each target's own files, and the
  // shared files listed once with the count of targets they reach.
  function change(reach, paths) {
    const own = {}, shared = [];
    for (const p of paths || []) {
      const r = of(reach, p);
      if (r.kind === 'own') (own[r.targets[0]] ||= []).push(p);
      else if (r.kind === 'shared') shared.push({ path: p, targets: r.targets.length });
    }
    return { own, shared };
  }
  window.PageReach = { index, of, change };
})();
