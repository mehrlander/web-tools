// What a JSON document says it is, and where it opens.
//
// docs/formats.csv lists the formats web-tools defines or renders. A document
// names its format under one of five keys (schema, kind, format, profile,
// envelope), and the row's id_key says which. Some formats write no id at all
// and are known only by their shape. Until this kit, every renderer knew only
// its own key, so a link had to name the renderer: #audit=, #src= on
// user-call.html, #gh= on idea-board.html. This kit reads the id from the
// document so that pages/open.html needs only the address.
//
// identify(doc) -> [{ id, key }]   every format id the document writes, the
//                                  narrowest first: a surface's profile
//                                  before its schema
// pick(doc, rows) -> { row, id, key } | null
//                                  the first claim that names a row of
//                                  formats.csv under that row's id_key;
//                                  failing that, a SHAPES match
// target(row, addr) -> url | null  the page that opens the row's documents,
//                                  relative to the web-tools root: the toss
//                                  route when the row has one, else `opens`
//
// Pure: no fetch, no DOM. Attaches to window.FormatId, loaded via
// gh.load('kits/format-id.js'); node/test/format-id.test.mjs runs it in Node.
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
    // A surface carries its identity in the manifest; anything else at the top.
    for (const where of [doc.manifest, doc]) {
      if (!where || typeof where !== 'object') continue;
      for (const key of KEYS) {
        const id = idOf(where[key]);
        if (id && !out.some((c) => c.id === id)) out.push({ id, key });
      }
    }
    return out;
  }

  // Formats that write no id, known by the fields their contracts require.
  // Each test is the narrowest one the contract supports; a new entry belongs
  // here only until its producer writes an id.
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

  // `opens` is a page and the parameter it reads the address from, written
  // pages/x.html#src or pages/x.html?src.
  function target(row, addr) {
    if (!row || !addr) return null;
    if (row.route) return `pages/toss-render.html#${row.route}=${addr}`;
    const m = /^(pages\/[\w.\/-]+\.html)([#?])([a-z][\w-]*)$/.exec(row.opens || '');
    return m ? `${m[1]}${m[2]}${m[3]}=${addr}` : null;
  }

  window.FormatId = { identify, pick, target, SHAPES, KEYS };
})();
