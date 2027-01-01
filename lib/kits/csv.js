// CSV, small and shared.
//
// Third copy of this parse was the trigger: node/build/registries-load.mjs has
// the Node one, lib/kits/content-registry.js had a private one, and the Map
// view's Registries tab needed a browser one when docs/properties.json became
// docs/registries.csv and docs/properties.csv on 2026-08-16. The estate's rule
// is that the third recurrence earns a fix, so this is the fix. The Node copy
// stayed beside it until 2026-10-24; registries-load.mjs now reads this file
// through node/build/kit-shim.mjs, and csv-one-owner.test.mjs holds the line.
//
// Deliberately narrow: comma-separated, double-quote quoting with "" escapes,
// one record per line. Every registry that uses it keeps its prose single-line
// by construction, which is what lets the parse stay this size. A registry that
// needs embedded newlines wants a different format, not a bigger parser.
(function () {
  function parseLine(line) {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  // Any CSV file's rows of cells, for showing one: a line break inside quotes
  // stays in its cell, and a leading byte order mark goes. The registries have
  // neither, and `rows` reads those.
  function cells(text) {
    const records = [];
    let open = false;
    for (const l of String(text || '').replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
      if (open) records[records.length - 1] += '\n' + l; else records.push(l);
      if (l.split('"').length % 2 === 0) open = !open;
    }
    return records.filter(l => l.trim()).map(parseLine);
  }

  // One record back out, quoting the cells that need it.
  const line = cells => cells.map(v => /[",\r\n]/.test(v = String(v ?? '')) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',');

  // Header-driven, so a column reorder upstream cannot silently shift meanings.
  // A row with more cells than the header has a comma outside quotes, which moves
  // every later cell to the wrong name, so it is told.
  function rows(text) {
    const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const head = parseLine(lines[0]).map(h => h.trim());
    return lines.slice(1).map((line, n) => {
      const f = parseLine(line);
      if (f.length > head.length) window.__note?.(new Error(`Row ${n + 2}, ${f[0]}, has ${f.length} cells under ${head.length} headings (${head.slice(0, 3).join(', ')}…)`),
        { where: 'kits/csv.js', why: 'A row of a CSV file is read with its cells out of place' });
      return Object.fromEntries(head.map((h, i) => [h, (f[i] ?? '').trim()]));
    });
  }

  // What differs between two copies of a file, by row and cell: a row both hold
  // is left out, and the rest pair by their first cell, a repeated one in order.
  // [{ key, kind: 'added' | 'removed' | 'changed', cells: [{ col, was, now }] }],
  // in the new copy's order with the removed rows last. A changed row gives the
  // cells that differ, and under `rest` ({ col, text }) the others it fills; an
  // added or removed one gives each cell it fills but the first.
  function changes(was, now) {
    const read = (text) => {
      const [head = [], ...body] = cells(text);
      return { head: head.map(h => h.trim()), body: body.map(r => ({ r, id: line(r) })) };
    };
    const a = read(was), b = read(now), cols = [...new Set([...b.head, ...a.head])];
    const at = (t, x, col) => x?.r[t.head.indexOf(col)] ?? '';
    if (a.head.join() === b.head.join()) {
      const same = new Map();
      for (const x of a.body) same.set(x.id, [...(same.get(x.id) || []), x]);
      b.body = b.body.filter(x => { const twin = same.get(x.id)?.shift(); if (twin) twin.met = true; return !twin; });
      a.body = a.body.filter(x => !x.met);
    }
    const old = new Map();
    for (const x of a.body) old.set(x.r[0], [...(old.get(x.r[0]) || []), x]);
    const pairs = b.body.map(x => [old.get(x.r[0])?.shift(), x]);
    for (const left of old.values()) for (const x of left) pairs.push([x, null]);
    return pairs.map(([x, y]) => ({
      key: (y || x).r[0], kind: !x ? 'added' : !y ? 'removed' : 'changed',
      cells: cols.map(col => ({ col, was: at(a, x, col), now: at(b, y, col) })).filter((c, i) => c.was !== c.now && (i || (x && y))),
      ...(x && y ? { rest: cols.slice(1).map(col => ({ col, text: at(b, y, col) })).filter(c => c.text && c.text === at(a, x, c.col)) } : {}),
    })).filter(r => r.kind !== 'changed' || r.cells.length);
  }

  // A blank cell means NOT ASSERTED. Where a column has to tell that from
  // "checked, and the answer is none", its value domain carries an explicit
  // token; list() returns [] for a blank cell, while split() retains [''].
  // Values can contain the delimiter (an assertion name did), so it is escaped
  // on the way out and honoured on the way back. Backslash escapes itself.
  // Consume each escape pair once: an escaped backslash before a semicolon
  // ends the value, while an escaped semicolon stays inside the value.
  const split = (s) => {
    const text = String(s), out = [];
    let cur = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\\' && (text[i + 1] === '\\' || text[i + 1] === ';')) cur += text[++i];
      else if (ch === ';') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const join = (xs) => xs.map(x => String(x).replace(/\\/g, '\\\\').replace(/;/g, '\\;')).join(';');
  const list = (s) => (s ? split(s).map(x => x.trim()).filter(Boolean) : []);

  window.Csv = { parseLine, line, cells, changes, rows, list, split, join };
})();
