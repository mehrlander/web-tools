// Reads the format id a JSON document writes under its row's id_key in
// docs/formats.csv. Gives the page that opens that format.
// Attaches window.FormatId = { identify, pick, target, SHAPES, KEYS }.
(() => {
  const KEYS = ['profile', 'schema', 'kind', 'format', 'envelope'];
  const VERSIONED = /^[a-z][a-z0-9-]*\/\d+$/;

  // { name, version } as the surface manifest writes schema and profile.
  const named = (v) => v && typeof v === 'object' && typeof v.name === 'string' && Number.isInteger(v.version)
    ? `${v.name}/${v.version}` : null;
  const idOf = (v) => (typeof v === 'string' && VERSIONED.test(v) ? v : named(v));

  function identify(doc) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
    const out = [];
    // A surface writes its ids in `manifest`; other formats at the top level.
    for (const where of [doc.manifest, doc]) {
      if (!where || typeof where !== 'object') continue;
      for (const key of KEYS) {
        const id = idOf(where[key]);
        if (id && !out.some((c) => c.id === id)) out.push({ id, key });
      }
    }
    return out;
  }

  // Formats that write no id, matched on the fields their contracts require.
  const SHAPES = [
    { id: 'idea-board', test: (d) => Array.isArray(d.ideas) && !!d.selection && typeof d.selection === 'object' },
    { id: 'chat-results', test: (d) => Array.isArray(d.results) && d.results.some((r) => r && (r.excerpts || r.transcript)) },
  ];

  function pick(doc, rows) {
    const byId = new Map((rows || []).map((r) => [r.id, r]));
    for (const c of identify(doc)) {
      const row = byId.get(c.id);
      if (row && row.id_key === c.key) return { row, ...c };
    }
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
      for (const s of SHAPES) {
        const row = byId.get(s.id);
        if (row && s.test(doc)) return { row, id: s.id, key: 'shape' };
      }
    }
    return null;
  }

  // The row's `page`, opened on the file at `addr`. `routes` is the rows of
  // docs/routes-routes.csv: a page one of them names opens through that toss
  // route (pages/toss-render.html#<key>=). A `page` that ends in no parameter
  // shows the format but takes no file's address, so it gives null.
  // A page that reads its record from its own store by name (`#id=`, `#at=`:
  // pages/matter.html, pages/compactions.html) takes the file's name without
  // `.json`, not the address.
  const BY_NAME = new Set(['id', 'at']);
  function target(row, addr, routes) {
    if (!row || !addr) return null;
    const m = /^(pages\/[\w.\/-]+\.html)([#?])([a-z][\w-]*)$/.exec(row.page || '');
    if (!m) return null;
    const route = (routes || []).find((r) => r.path === m[1]);
    if (route) return `pages/toss-render.html#${route.key}=${addr}`;
    if (!BY_NAME.has(m[3])) return `${m[1]}${m[2]}${m[3]}=${addr}`;
    const name = (/([^/:]+)\.json$/.exec(addr) || [])[1];
    return name ? `${m[1]}${m[2]}${m[3]}=${encodeURIComponent(name)}` : null;
  }

  window.FormatId = { identify, pick, target, SHAPES, KEYS };
})();
