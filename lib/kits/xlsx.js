// lib/kits/xlsx.js — OOXML (.xlsx) structural inspector: unzip, walk every
// XML/rels part, and surface the internal cross-references (shared strings,
// styles, sheet rels, comments, calc chain, defined names) plus reconstructed
// sheet data. No DOM rendering, no jQuery/Tabulator. analyze() takes
// already-extracted XML strings and is synchronous and part-order-independent:
// what needs two parts (shared-string values, "which sheets does this file
// touch") resolves in a finalize pass after every part is walked. readZip() is
// the thin wrapper a page actually calls.
//
// window.xlsxKit:
//   readZip(fileOrArrayBuffer) -> result (async; JSZip loads lazily)
//       result: { el, connectedPaths, conns, partNames, xl: { sheets, strings, styles,
//       fonts, fills, borders, xfs, definedNames, calcChain, unread, ... } }
//   analyze(parts)             the synchronous core readZip wraps
//   views.{paths, connections, unconnected, files, sources, pivots}(result)
//   summary(result)            { total, connected, unconnected, connectedPct }
//   sheetRows(sheet, xl?)      [{ Row, A, B, ... }], values formatted when xl given
//   sheetLayout(sheet, xl, opts)  the sheet as a page: cells in place, merges,
//                              sizes, styles, images, cf, notes, links; stops
//                              at opts.maxRows (2000) / maxCells (30000) and
//                              says so in `truncated`
//   formulaText(sheet, row, col)  a cell's stored formula as '=<text>', the
//                              master's text under '=[fill N] ' for a
//                              shared-formula follower, '' for an entered cell
//   formulaFor(sheet, row, col)  a cell's own formula, a shared follower's
//                              rebuilt from its master (shiftRefs), for a paste
//   shiftRefs(text, dr, dc)    relative A1 references moved, as a fill does
//   cellRefs(text, { names, local })  the ranges a formula reads, sheet prefixes
//                              and defined names resolved, in formula order
//   workbookNotes(xl)          every comment and validation rule as one list of
//                              { sheet, cell, span, kind, author, title, text, options }
//   cellStyle(xl, styleIndex)  { bold, italic, underline, strike, size, color,
//                              fontName, fill, border, align, valign, wrap,
//                              indent, format }, or null for an unstyled cell
//   dxfStyle(xl, dxfId)        the same record for a conditional format
//   cfApplies(rule, cell)      true, false, or null for a rule not decided here
//   profileColumns, profileRows, pivotRecords, mashupPayload, readMashup, cellFormat,
//   formatValue, formatKind, serialToDate, colLetter, colIndex
//   cellText(raw, type, format, date1904)  a cell as Excel shows it
//   sheetsInOrder(xl)          [{ key, s }], in the workbook's own order
//   normalizePath(from, target)  a relationship's target as a part path, null
//                              for an address outside the file
//   loadZip()                  JSZip, loaded once
//
// THREE BOUNDARIES, each a place the kit declines rather than guesses. An
// `expression` conditional rule is a formula, so it is skipped and counted in
// sheetLayout's `cfSkipped`. Pictures are read from DrawingML anchors, not
// from legacy VML, so a comment's text is read but not the box Excel draws it
// in. A list validation resolves an inline list, a cell range or a defined
// name; a formula returns null and the cell carries only its prompt.
(() => {
  let jszipMod;
  const loadZip = async () => {
    if (typeof JSZip !== 'undefined') return JSZip;
    const load = async () => jszipMod ??= await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm').then(m => m.default);
    return jszipMod || window.GH.job('Load JSZip', 'tap', load);
  };

  // Part names in number order: sheet2 before sheet10.
  const byPart = (a, b) => a.localeCompare(b, 'en', { numeric: true });

  // The sheets as the workbook orders them, then any it does not claim.
  const sheetsInOrder = (xl) => Object.entries(xl?.sheets || {}).map(([key, s]) => ({ key, s }))
    .sort((a, b) => (a.s.index ?? 1e9) - (b.s.index ?? 1e9) || byPart(a.key, b.key));

  // Zero-based column index -> A1-style letters (0 -> 'A', 26 -> 'AA').
  const colLetter = (n) => {
    let s = '';
    for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
    return s;
  };

  // 'AA5' -> 26 (zero-based column index); ignores the row digits. -1 if unparsable.
  const colIndexFromRef = (ref) => {
    const m = /^([A-Z]+)/.exec(ref || '');
    if (!m) return -1;
    return [...m[1]].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
  };

  // 'B7' -> 7. The row half of an A1 reference.
  const rowFromRef = (ref) => Number(/(\d+)\s*$/.exec(ref || '')?.[1]) || 0;

  // 'A1:C3' -> { r1, c1, r2, c2 }, rows 1-based and columns 0-based to match
  // colIndexFromRef. Normalised, since a range may be written either way round.
  const parseRange = (ref) => {
    const [a, b] = String(ref || '').split(':');
    if (!a || !b) return null;
    const r1 = rowFromRef(a), r2 = rowFromRef(b);
    const c1 = colIndexFromRef(a), c2 = colIndexFromRef(b);
    if (!r1 || !r2 || c1 < 0 || c2 < 0) return null;
    return { r1: Math.min(r1, r2), c1: Math.min(c1, c2),
             r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
  };

  // 'FF4472C4' or '4472C4' -> '#4472c4'. An ARGB alpha byte is dropped rather
  // than honoured: Excel writes FF for everything a cell fill or font uses.
  const hexOf = (v) => {
    const s = String(v || '').trim();
    if (/^[0-9a-fA-F]{8}$/.test(s)) return '#' + s.slice(2).toLowerCase();
    if (/^[0-9a-fA-F]{6}$/.test(s)) return '#' + s.toLowerCase();
    return null;
  };

  const directChildren = (node, name) => [...node.children].filter(c => c.nodeName === name);
  const directChild = (node, name) => directChildren(node, name)[0];

  // A node's tag without its namespace prefix: theme1.xml writes `a:clrScheme`,
  // and drawings and charts have prefixes of their own. A main tag has none by
  // the time a part is walked (unprefixed, below).
  const tag = (node) => node.localName || String(node.nodeName).replace(/^.*:/, '');
  const kidsNamed = (node, name) => [...(node?.children || [])].filter(c => tag(c) === name);
  const kidNamed = (node, name) => kidsNamed(node, name)[0];

  // A relationship id (`r:id`, `r:embed`), under whatever prefix the file gives
  // the relationships namespace.
  const relId = (node, name = 'id') =>
    [...(node?.attributes || [])].find(a => a.prefix && a.localName === name)?.value || node?.getAttribute(name) || null;

  // A part whose main tags are written with a prefix (<x:worksheet>, as the Open
  // XML SDK and the tools built on it write) with the prefix taken off, so both
  // readers see the one form. Read from the root only: Excel ends a pivot table
  // with an <x14:pivotTableDefinition> of its own, which in a short part sat
  // within reach and was read as the root, blanking the pivot's name and cache.
  const PREFIXED = /^\uFEFF?(?:\s|<\?[^>]*\?>|<!--[\s\S]*?-->)*<([\w.-]+):(?:worksheet|workbook|sst|styleSheet|comments|table|pivotTableDefinition|pivotCacheDefinition|pivotCacheRecords|calcChain|connections)[\s>]/;
  const unprefixed = (xml) => {
    const p = PREFIXED.exec(xml.slice(0, 4096))?.[1];
    return p ? xml.replace(new RegExp('(</?)' + p.replace(/[.]/g, '\\.') + ':', 'g'), '$1') : xml;
  };

  // 'A1' or 'A1:C3', space-separated, which is how every range list in the
  // format is written: a conditional format's `sqref`, a validation's, a merge.
  const parseSqref = (ref) => String(ref || '').trim().split(/\s+/).filter(Boolean)
    .map(part => part.includes(':') ? parseRange(part) : (() => {
      const r = rowFromRef(part), c = colIndexFromRef(part);
      return r && c >= 0 ? { r1: r, c1: c, r2: r, c2: c } : null;
    })())
    .filter(Boolean);

  const inRange = (ranges, row, col) =>
    ranges.some(r => row >= r.r1 && row <= r.r2 && col >= r.c1 && col <= r.c2);

  // Excel escapes a character it cannot write literally as `_xHHHH_`, and a
  // validation prompt written on several lines arrives as `_x000a_`. Left as
  // written it reads as a typo in the middle of OFM's own field instructions.
  const unescapeXlsx = (s) => !s || !s.includes('_x') ? String(s ?? '') : String(s).replace(/_x([0-9A-Fa-f]{4})_/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)));

  // English Metric Units, the measure every drawing offset is written in.
  // 914400 to the inch, so 9525 to a CSS pixel at 96dpi.
  const EMU_PER_PX = 9525;
  const emuToPx = (v) => Math.round((Number(v) || 0) / EMU_PER_PX);

  // A colour as written, resolved in finalize(). `theme` needs the palette and
  // `indexed` needs the legacy table; `rgb` is already an answer but is kept in
  // the same shape so one resolver serves all three.
  const colorSpec = (node) => {
    if (!node) return null;
    const rgb = node.getAttribute('rgb');
    const indexed = node.getAttribute('indexed');
    const theme = node.getAttribute('theme');
    if (rgb == null && indexed == null && theme == null) return null;
    return { rgb, indexed: indexed == null ? null : Number(indexed),
             theme: theme == null ? null : Number(theme), tint: Number(node.getAttribute('tint') || 0) };
  };

  // Text of an <is> (inline string) or an <si> (shared string). A plain one is
  // a single <t>; a rich one splits into <r> runs each carrying its own <t>,
  // and the value is the runs concatenated. Every <t> descendant, in document
  // order, covers both without a special case.
  //
  // Except <rPh>, which is a phonetic hint (furigana over a Japanese reading)
  // and carries its own <t>. It is not part of the value, and concatenating it
  // would interleave a pronunciation guide into the cell.
  const richText = (node) =>
    node ? [...node.getElementsByTagName('t')]
      .filter(t => t.parentNode?.nodeName !== 'rPh')
      .map(t => unescapeXlsx(t.textContent)).join('')
    : '';

  // ── READING XML AS TEXT, for the two parts that are large and regular ───
  //
  // A worksheet's <sheetData> and sharedStrings.xml grow with the data, and
  // every other part grows with the workbook's design. MEASURED 2026-10-24 on
  // a 100,000-row, 12-column sheet: readZip took 41 s, about a third of it in
  // DOMParser building some 2.5 million nodes and most of the rest walking
  // them, each node through every branch below. Those two parts are read by
  // position instead (analyze's scanSheetData and scanSharedStrings), into
  // the same structures; every irregular part, and everything in a worksheet
  // outside <sheetData>, still goes through the DOM.
  const XML_ENT = /&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g;
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unxml = (s) => s.indexOf('&') < 0 ? s : s.replace(XML_ENT, (m) => {
    const k = m.slice(1, -1);
    if (k[0] !== '#') return ENT[k];
    const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
  });
  // The `>` that closes a start tag, skipping any inside a quoted value.
  const tagEnd = (s, from) => {
    let q = 0;
    for (let i = from; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (q) { if (c === q) q = 0; }
      else if (c === 34 || c === 39) q = c;
      else if (c === 62) return i;
    }
    return -1;
  };
  const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const attrsOf = (s, from, to) => {
    const out = {};
    for (const m of s.slice(from, to).matchAll(ATTR)) out[m[1]] = unxml(m[2] ?? m[3]);
    return out;
  };
  // Whether `<name` at `at` opens that element and not a longer one (`<c`
  // against `<col`): the next character ends the name.
  const opens = (s, at, len) => {
    const c = s.charCodeAt(at + len);
    return c === 32 || c === 62 || c === 47 || c === 9 || c === 10 || c === 13;
  };
  // richText's rule as text: every <t> joined, except a phonetic run's, and
  // Excel's own escape still in it, for the inventory.
  const T_RUN = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  const textRuns = (s) => {
    const body = s.indexOf('<rPh') < 0 ? s : s.replace(/<rPh[\s>][\s\S]*?<\/rPh>/g, '');
    let out = '';
    for (const m of body.matchAll(T_RUN)) out += unxml(m[1]);
    return out;
  };
  // The inventory keeps every path's count and attribute names, and at most
  // this many distinct values of each, which is what the File parts and
  // Unmapped tables show. Without a cap a sheet's cell references alone were
  // 1.3 million strings held for those two tables.
  const CENSUS_CAP = 1000;
  const censusAdd = (set, v) => { if (set.size < CENSUS_CAP) set.add(v); };

  // OpenXML Chart parser (<c:chartSpace> -> structured chart model).
  const CHART_POINT_LIMIT = 10000;
  const chartNumber = (value) => {
    if (value == null || String(value).trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  const chartDescendants = (node, name) => [...(node?.getElementsByTagName('*') || [])].filter(e => tag(e) === name);
  const chartTitle = (node) => {
    const title = kidNamed(node, 'title');
    return chartDescendants(title, 't').map(e => e.textContent).join('') ||
      chartDescendants(title, 'v')[0]?.textContent || '';
  };
  // Rich text as its paragraphs, one line each; null where there is none.
  const richLines = (tx) => {
    const rich = kidNamed(tx, 'rich');
    if (!rich) return null;
    const lines = kidsNamed(rich, 'p').map(p => chartDescendants(p, 't').map(e => e.textContent).join(''));
    return lines.some(Boolean) ? lines : null;
  };
  // A series' data labels: what the series shows by default, and each point's
  // own label where it has one (custom rich text, its own flags, or deleted).
  // Positions and leader lines are not read; a preview places labels itself.
  const chartLabels = (dLbls) => {
    if (!dLbls) return null;
    const on = (el, name) => ['1', 'true'].includes(kidNamed(el, name)?.getAttribute('val'));
    const points = {};
    kidsNamed(dLbls, 'dLbl').forEach(d => {
      const i = chartNumber(kidNamed(d, 'idx')?.getAttribute('val'));
      if (!Number.isInteger(i)) return;
      const lines = richLines(kidNamed(d, 'tx'));
      points[i] = on(d, 'delete') ? { deleted: true }
        : { text: lines ? lines.join('\n') : null, showVal: on(d, 'showVal') };
    });
    return {
      showVal: on(dLbls, 'showVal'), deleted: on(dLbls, 'delete'), points,
      formatCode: kidNamed(dLbls, 'numFmt')?.getAttribute('formatCode') || '',
    };
  };

  // A DrawingML colour as written under a fill: an explicit rgb, a theme slot,
  // or a system colour's last value, with the modifiers Excel applies to it.
  // Resolved by paintChart, since a theme slot needs theme1.xml.
  const drawingColor = (fill) => {
    const node = [...(fill?.children || [])].find(e => ['srgbClr', 'schemeClr', 'sysClr'].includes(tag(e)));
    if (!node) return null;
    const kind = tag(node);
    return {
      rgb: kind === 'srgbClr' ? node.getAttribute('val') : kind === 'sysClr' ? node.getAttribute('lastClr') : null,
      scheme: kind === 'schemeClr' ? node.getAttribute('val') : null,
      mods: Object.fromEntries([...node.children].map(m => [tag(m), Number(m.getAttribute('val')) / 100000])),
    };
  };
  // DrawingML names a theme slot; xl.theme holds them in SpreadsheetML order.
  const DRAWING_SCHEME = { lt1: 0, bg1: 0, dk1: 1, tx1: 1, lt2: 2, bg2: 2, dk2: 3, tx2: 3,
    accent1: 4, accent2: 5, accent3: 6, accent4: 7, accent5: 8, accent6: 9, hlink: 10, folHlink: 11 };
  const rgbToHsl = (r, g, b) => {
    [r, g, b] = [r / 255, g / 255, b / 255];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  };
  const hslToRgb = (h, s, l) => {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r, g, b].map(v => (v + m) * 255);
  };
  // Shade mixes toward black and tint toward white; lumMod and lumOff scale and
  // shift HSL luminance, which is how Excel writes "Accent 1, Lighter 40%".
  // Applied in that fixed order rather than document order, an approximation
  // that only matters when one colour carries both kinds.
  function resolveDrawingColor(spec, theme) {
    const hex = !spec ? null : spec.rgb ? hexOf(spec.rgb) : (theme || [])[DRAWING_SCHEME[spec.scheme]] || null;
    if (!hex) return null;
    let rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const { lumMod, lumOff, shade, tint } = spec.mods || {};
    if (Number.isFinite(shade)) rgb = rgb.map(c => c * shade);
    if (Number.isFinite(tint)) rgb = rgb.map(c => c * tint + 255 * (1 - tint));
    if (Number.isFinite(lumMod) || Number.isFinite(lumOff)) {
      const [h, s, l] = rgbToHsl(...rgb);
      rgb = hslToRgb(h, s, Math.min(1, Math.max(0, l * (Number.isFinite(lumMod) ? lumMod : 1) + (Number.isFinite(lumOff) ? lumOff : 0))));
    }
    return '#' + rgb.map(c => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('');
  }

  // Series colours against the workbook's theme, which a chart part cannot see
  // on its own. A line takes its stroke. A bar or slice takes its FILL and never
  // its outline, which Excel often writes white or as noFill.
  function paintChart(chart, theme) {
    chart.autoColors = (theme || []).slice(4, 10).filter(Boolean);
    for (const s of chart.series) {
      s.color = resolveDrawingColor(chart.subType === 'line' ? (s.stroke || s.fill) : s.fill, theme);
      s.pointColors = Object.fromEntries(Object.entries(s.points || {})
        .map(([i, spec]) => [i, resolveDrawingColor(spec, theme)]).filter(([, c]) => c));
    }
    return chart;
  }

  function parseChartXml(docOrStr, theme = null) {
    const doc = typeof docOrStr === 'string' ? new DOMParser().parseFromString(docOrStr, 'application/xml') : docOrStr;
    if (!doc || doc.getElementsByTagName('parsererror').length) return null;
    const chartEl = chartDescendants(doc, 'chart')[0];
    const plot = kidNamed(chartEl, 'plotArea');
    if (!plot) return null;
    const types = [...plot.children].filter(e => /Chart$/.test(tag(e)));
    const typeNode = types[0];
    const chartType = typeNode ? tag(typeNode) : 'unknown';
    const grouping = kidNamed(typeNode, 'grouping')?.getAttribute('val') || null;
    const subType = chartType === 'barChart'
      ? (kidNamed(typeNode, 'barDir')?.getAttribute('val') === 'bar' ? 'bar' : 'column')
      : chartType.replace(/Chart$/, '');
    const unsupported = [];
    if (types.length > 1) unsupported.push('Combination charts');
    if (!['barChart', 'lineChart', 'pieChart', 'doughnutChart'].includes(chartType)) unsupported.push(`${subType} charts`);
    const stackable = chartType === 'barChart' && grouping === 'stacked';
    if (grouping && !['clustered', 'standard'].includes(grouping) && !stackable) unsupported.push(`${grouping} grouping`);
    if (kidNamed(plot, 'dateAx')) unsupported.push('Date axes');
    const legendEl = kidNamed(chartEl, 'legend');
    const legend = legendEl ? { pos: kidNamed(legendEl, 'legendPos')?.getAttribute('val') || 'r' } : null;
    const readAxis = (el) => {
      const scaling = kidNamed(el, 'scaling');
      if (kidNamed(scaling, 'logBase')) unsupported.push('Logarithmic axes');
      return {
        min: chartNumber(kidNamed(scaling, 'min')?.getAttribute('val')),
        max: chartNumber(kidNamed(scaling, 'max')?.getAttribute('val')),
        majorUnit: chartNumber(kidNamed(el, 'majorUnit')?.getAttribute('val')),
        reversed: kidNamed(scaling, 'orientation')?.getAttribute('val') === 'maxMin',
        title: chartTitle(el),
        formatCode: kidNamed(el, 'numFmt')?.getAttribute('formatCode') || '',
        gridlines: !!kidNamed(el, 'majorGridlines'),
      };
    };
    if (kidsNamed(plot, 'valAx').length > 1) unsupported.push('Multiple value axes');

    // The point index is a position, not a sorting hint. Absent points stay null.
    const readData = (el, numeric) => {
      const pts = chartDescendants(el, 'pt');
      const count = chartNumber(chartDescendants(el, 'ptCount')[0]?.getAttribute('val')) || 0;
      const indices = pts.map(p => Number(p.getAttribute('idx')));
      const length = indices.reduce((n, i) => Math.max(n, i + 1), Math.max(count, 0));
      if (!Number.isInteger(length) || length > CHART_POINT_LIMIT || indices.some(i => !Number.isInteger(i) || i < 0)) {
        unsupported.push('Chart data exceeds preview limits');
        return { values: [], ref: null, formatCode: '' };
      }
      const values = Array(length).fill(null);
      pts.forEach((p, i) => {
        const text = kidNamed(p, 'v')?.textContent;
        values[indices[i]] = numeric ? chartNumber(text) : (text ?? null);
      });
      return {
        values,
        ref: chartDescendants(el, 'f')[0]?.textContent?.trim() || null,
        formatCode: chartDescendants(el, 'formatCode')[0]?.textContent || '',
      };
    };
    const defaultMarkers = kidNamed(typeNode, 'marker')?.getAttribute('val') === '1';
    // Absent, varyColors is on for a pie and off otherwise; present without a
    // val, the schema's boolean default makes it on.
    const vary = kidNamed(typeNode, 'varyColors');
    const varyColors = vary ? !['0', 'false'].includes(vary.getAttribute('val')) : ['pieChart', 'doughnutChart'].includes(chartType);
    const series = kidsNamed(typeNode, 'ser').map((ser, index) => {
      const tx = kidNamed(ser, 'tx');
      const categories = readData(kidNamed(ser, 'cat'), false);
      const values = readData(kidNamed(ser, 'val'), true);
      const markerNode = kidNamed(ser, 'marker');
      const marker = {
        symbol: kidNamed(markerNode, 'symbol')?.getAttribute('val') || (defaultMarkers ? 'auto' : 'none'),
        size: chartNumber(kidNamed(markerNode, 'size')?.getAttribute('val')) || 5,
      };
      if (!['auto', 'none', 'circle', 'square', 'diamond', 'triangle', 'x', 'plus', 'dash', 'dot', 'star'].includes(marker.symbol)) unsupported.push('Custom markers');
      const spPr = kidNamed(ser, 'spPr');
      const line = kidNamed(spPr, 'ln');
      // A point's own fill (c:dPt) overrides the series', keyed by point index.
      const points = Object.fromEntries(kidsNamed(ser, 'dPt')
        .map(p => [chartNumber(kidNamed(p, 'idx')?.getAttribute('val')), drawingColor(kidNamed(kidNamed(p, 'spPr'), 'solidFill'))])
        .filter(([i, spec]) => Number.isInteger(i) && spec));
      return {
        index: chartNumber(kidNamed(ser, 'idx')?.getAttribute('val')) ?? index,
        name: kidNamed(tx, 'v')?.textContent || chartDescendants(tx, 'v')[0]?.textContent || `Series ${index + 1}`,
        categories: categories.values,
        categoriesRef: categories.ref,
        values: values.values,
        valuesRef: values.ref,
        formatCode: values.formatCode,
        fill: drawingColor(kidNamed(spPr, 'solidFill')),
        stroke: drawingColor(kidNamed(line, 'solidFill')),
        points,
        color: null,
        pointColors: {},
        marker,
        lineWidth: chartNumber(line?.getAttribute('w')) == null ? 3 : Number(line.getAttribute('w')) / 9525,
        noLine: !!kidNamed(line, 'noFill'),
        labels: chartLabels(kidNamed(ser, 'dLbls')),
      };
    });
    const sharedCategories = series.find(s => s.categories.length)?.categories || [];
    series.forEach(s => { if (!s.categories.length && !s.categoriesRef) s.categories = sharedCategories; });
    return paintChart({
      title: chartTitle(chartEl), titleLines: richLines(kidNamed(kidNamed(chartEl, 'title'), 'tx')), chartType, subType, grouping, legend, series, varyColors,
      blanks: kidNamed(chartEl, 'dispBlanksAs')?.getAttribute('val') || 'gap',
      valueAxis: readAxis(kidNamed(plot, 'valAx')),
      categoryAxis: readAxis(kidNamed(plot, 'catAx')),
      unsupported,
    }, theme);
  }

  // Resolve direct worksheet references only after sheets and shared strings
  // are complete. A chart cache can store zero for a genuinely blank cell.
  // Formula cells use their saved value; this reader does not recalculate Excel.
  function resolveChartData(chart, xl) {
    const readRange = (ref, numeric) => {
      const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/i.exec(ref || '');
      if (!m) return null;
      const name = (m[1]?.replace(/''/g, "'") || m[2]).toLowerCase();
      const sheet = Object.values(xl.sheets).find(s => s.name?.toLowerCase() === name);
      if (!sheet) return null;
      const c1 = colIndexFromRef(m[3].toUpperCase()), c2 = colIndexFromRef((m[5] || m[3]).toUpperCase());
      const r1 = Number(m[4]), r2 = Number(m[6] || m[4]);
      const count = (r2 - r1 + 1) * (c2 - c1 + 1);
      if (c1 !== c2 && r1 !== r2 || count < 1 || count > CHART_POINT_LIMIT || r1 < 1 || c2 > 16383 || r2 > 1048576) return null;
      const rows = new Map(sheet.rows.map(row => [row.row, row]));
      const values = [];
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
        const row = rows.get(r), raw = row?.cells[c];
        if (row?.types[c] === 'e') chart.unsupported.push('Error values in chart data');
        if (row?.formulas[c] && (raw == null || raw === '')) chart.unsupported.push('Chart formulas without saved results');
        values.push(numeric ? chartNumber(raw) : (raw == null || raw === '' ? null : String(raw)));
      }
      return values;
    };
    for (const series of chart.series) {
      for (const [key, numeric] of [['categories', false], ['values', true]]) {
        const ref = series[key + 'Ref'];
        if (!ref) continue;
        const values = readRange(ref, numeric);
        if (values) series[key] = values;
        else chart.unsupported.push('Chart source cannot be resolved');
      }
    }
    chart.unsupported = [...new Set(chart.unsupported)];
  }


  // ---- style records, read the same way from <cellXfs>'s tables and from a
  // conditional rule's <dxf> ------------------------------------------------

  function readFont(node) {
    const sz = Number(kidNamed(node, 'sz')?.getAttribute('val'));
    // A dxf writes `<i val="0"/>` to turn italic OFF, so the presence of the
    // element is not the answer; its val is, wherever it has one.
    const on = (name) => {
      const el = kidNamed(node, name);
      if (!el) return false;
      const v = el.getAttribute('val');
      return v == null || v === '1' || v === 'true';
    };
    return {
      bold: on('b'), italic: on('i'), underline: on('u'), strike: on('strike'),
      size: isFinite(sz) && sz > 0 ? sz : 11,
      color: colorSpec(kidNamed(node, 'color')),
      name: kidNamed(node, 'name')?.getAttribute('val') || null,
    };
  }

  // A fill is a pattern, and only `solid` is a flat colour a renderer can
  // reproduce honestly. Excel's default fills are `none` and `gray125`, and
  // both mean "nothing to draw"; the second is the diagonal hatch Excel
  // reserves as fill index 1 and it is never what an author chose. For a solid
  // fill the colour is fgColor, which reads backwards; bgColor on a solid
  // pattern is almost always the meaningless `indexed="64"` sentinel. A
  // DIFFERENTIAL fill, the kind a conditional rule carries, inverts that and
  // takes bgColor: reading fgColor there returns nothing, and the rule then
  // paints no colour while still looking implemented.
  function readFill(node, opts) {
    const p = kidNamed(node, 'patternFill');
    if (!p) return null;
    const pattern = p.getAttribute('patternType') || (opts?.differential ? 'solid' : 'none');
    if (pattern === 'none' || pattern === 'gray125') return null;
    const first = opts?.differential ? 'bgColor' : (pattern === 'solid' ? 'fgColor' : 'bgColor');
    const second = first === 'fgColor' ? 'bgColor' : 'fgColor';
    return colorSpec(kidNamed(p, first)) ?? colorSpec(kidNamed(p, second));
  }

  function readBorder(node) {
    const edge = (side) => {
      const e = kidNamed(node, side);
      const style = e?.getAttribute('style');
      if (!style || style === 'none') return null;
      return { style, color: colorSpec(kidNamed(e, 'color')) };
    };
    return { top: edge('top'), right: edge('right'),
             bottom: edge('bottom'), left: edge('left') };
  }

  // A CACHE VALUE, in the six shapes OOXML writes it. The same element names
  // serve a cacheField's <sharedItems> and a record's cells, so one reader does
  // both. `x` is the seventh and appears only in a record: an index into its
  // field's shared items, resolved in finalize because the records part may be
  // walked before the definition that explains it.
  //
  // A boolean is kept as a boolean and a missing cell as null rather than as
  // the empty string, since "" is a value a text field can hold and a blank is
  // not the same fact.
  function cacheValue(node) {
    const v = node.getAttribute('v');
    switch (tag(node)) {
      case 's': return unescapeXlsx(v ?? '');
      case 'n': return Number(v);
      case 'd': return v ?? '';
      case 'b': return v === '1' || v === 'true';
      case 'e': return v ?? '#N/A';
      case 'm': return null;
      default: return undefined;      // not a value element
    }
  }

  // One element of a pivot table part into `setup`, which pivotSetup resolves.
  const PIVOT_SUBTOTALS = [['sumSubtotal', 'Sum'], ['countASubtotal', 'Count'], ['avgSubtotal', 'Average'], ['maxSubtotal', 'Max'], ['minSubtotal', 'Min'],
    ['productSubtotal', 'Product'], ['countSubtotal', 'Count of numbers'], ['stdDevSubtotal', 'StdDev'], ['stdDevPSubtotal', 'StdDevp'],
    ['varSubtotal', 'Var'], ['varPSubtotal', 'Varp']];
  function readPivotSetup(node, path, setup) {
    const at = (k) => node.getAttribute(k);
    const num = (v) => v == null ? null : Number(v);
    const flag = (k) => at(k) === '1' || at(k) === 'true';
    if (node.nodeName === 'rowFields') setup.rows = kidsNamed(node, 'field').map(f => Number(f.getAttribute('x')));
    if (node.nodeName === 'colFields') setup.columns = kidsNamed(node, 'field').map(f => Number(f.getAttribute('x')));
    if (node.nodeName === 'pageFields') setup.filters = kidsNamed(node, 'pageField')
      .map(f => ({ field: Number(f.getAttribute('fld')), item: num(f.getAttribute('item')) }));
    if (node.nodeName === 'dataField' && path.endsWith('dataFields.dataField')) {
      // A calculation added after Excel 2007 is in the extension, and wins.
      const later = [...(node.getElementsByTagName?.('*') || [])].map(e => e.getAttribute('pivotShowAs')).find(Boolean);
      setup.values.push({
        field: Number(at('fld')), name: unescapeXlsx(at('name') || ''), by: at('subtotal') || 'sum',
        showAs: later || at('showDataAs') || 'normal', baseField: num(at('baseField')), baseItem: num(at('baseItem')),
        numFmtId: at('numFmtId') || '',
      });
    }
    if (node.nodeName === 'pivotField' && path.endsWith('pivotFields.pivotField')) {
      // A sort by a value names that value under the field number -2, which
      // the file writes unsigned.
      const by = [...(kidNamed(node, 'autoSortScope')?.getElementsByTagName?.('*') || [])]
        .find(e => tag(e) === 'reference' && e.getAttribute('field') === '4294967294');
      setup.fields.push({
        name: unescapeXlsx(at('name') || ''), sort: at('sortType') || 'manual',
        sortBy: by ? Number(kidNamed(by, 'x')?.getAttribute('v') || 0) : null,
        // The layout. The format counts these four as on where it says nothing.
        ...Object.fromEntries(['compact', 'outline', 'subtotalTop', 'showAll'].map(k => [k, !/^(0|false)$/.test(at(k) || '')])),
        subtotals: PIVOT_SUBTOTALS.filter(([k]) => flag(k)).map(([, n]) => n),
        subtotal: !/^(0|false)$/.test(at('defaultSubtotal') || ''), blank: flag('insertBlankRow'),
        repeat: [...(node.getElementsByTagName?.('*') || [])].some(e => /^(1|true)$/.test(e.getAttribute('fillDownLabels') || '')),
        items: kidsNamed(kidNamed(node, 'items'), 'item').map(i => {
          const on = (k) => /^(1|true)$/.test(i.getAttribute(k) || '');
          return { x: num(i.getAttribute('x')), kind: i.getAttribute('t') || 'data', name: unescapeXlsx(i.getAttribute('n') || ''), hidden: on('h'), gone: on('m') };
        }),
      });
    }
    if (node.nodeName === 'filter' && path.endsWith('filters.filter') && at('fld') != null) {
      const top = [...(node.getElementsByTagName?.('*') || [])].find(e => tag(e) === 'top10');
      const vals = [...(node.getElementsByTagName?.('*') || [])].filter(e => tag(e) === 'customFilter').map(e => e.getAttribute('val') || '');
      setup.conditions.push({
        field: Number(at('fld')), type: at('type') || '', by: num(at('iMeasureFld')),
        one: unescapeXlsx(at('stringValue1') || top?.getAttribute('val') || vals[0] || ''),
        two: unescapeXlsx(at('stringValue2') || vals[1] || ''),
        bottom: !!top && /^(0|false)$/.test(top.getAttribute('top') || ''),
      });
    }
  }

  // A pivot cache can hold every row of its source, so the records are capped
  // and the cap is REPORTED rather than silently applied: a reader comparing a
  // record count against what is on screen has to be able to see the cut.
  const MAX_PIVOT_RECORDS = 20000;

  // <connection type="N">. The code, not the provider: a reader wants to know
  // a query is a web query without the kit claiming to understand the URL.
  const CONNECTION_KIND = {
    1: 'ODBC', 2: 'DAO', 3: 'File', 4: 'Web', 5: 'OLE DB', 6: 'Text', 7: 'ADO', 8: 'DSP',
  };

  const ALL_SHEETS = Symbol('all-sheets'); // placeholder resolved in finalize()

  // parts: [[path, xmlString], ...] or {path: xmlString}. Walk order doesn't
  // matter for correctness — see the module comment above.
  // `opts.dom` reads every part through the DOM, the scanners off: the
  // reference the two text readers are tested against, and a way back if one
  // ever misreads a file.
  function analyze(parts, opts) {
    const steps = analyzeSteps(parts, opts);
    for (;;) { const r = steps.next(); if (r.done) return r.value; }
  }

  // THE READ IN SLICES, for a page that must keep painting. analyze() is the
  // same read run to the end in one go; here it stops every `sliceMs` (40 by
  // default), lets the browser paint and take input, tells `onProgress` the
  // fraction read, and goes on. On a 100,000-row sheet the read is about
  // three seconds of work either way; sliced, the page holds still for none
  // of it, and the reader can be told how far it has got.
  const nextTask = () => new Promise((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); res(); };
    ch.port2.postMessage(0);
  });
  async function analyzeSliced(parts, opts) {
    const steps = analyzeSteps(parts, opts);
    const slice = opts?.sliceMs ?? 40;
    for (;;) {
      const until = performance.now() + slice;
      let r, last = 0;
      do { r = steps.next(); if (!r.done) last = r.value; } while (!r.done && performance.now() < until);
      if (r.done) return r.value;
      opts?.onProgress?.(last);
      await nextTask();
    }
  }

  // The read itself, yielding the fraction of the parts' text read so far:
  // between parts, every 2,048 rows of a sheet, every 16,384 strings, and
  // every 4,096 rows as they are frozen at the end.
  function* analyzeSteps(parts, opts) {
    const entries = Array.isArray(parts) ? parts : Object.entries(parts);
    const total = entries.reduce((n, [, x]) => n + (x?.length || 0), 0) || 1;
    let done = 0;
    const at = (more = 0) => Math.min(1, (done + more) / total);

    const el = {};              // "file::path" -> { count, attr:{name:Set}, text:Set }
    const connectedFiles = new Set();
    const conns = {};            // file -> { sheets:Set|ALL_SHEETS, types:Set }
    const xl = {
      sheets: {},                // sheetN -> { usedStrings:Set, usedStyles:Set, cellCount, formulas, mergedCells, dimension, sharedFormulas, cols, merges, freeze, rawRows:Map<row,{cols,ht,hidden}> }
      strings: [],
      styles: new Set(),
      unread: [],                // what is in the file and not here: a sheet by its name, another part by its path
      relationships: {},
      workbookSheets: [],        // workbook order: [{ name, sheetId, rid }]
      numFmts: {},               // custom format id -> format code
      cellXfs: [],               // cellXfs index -> numFmtId (a cell's `s`)
      date1904: false,           // the workbook's epoch; see serialToDate
      definedNames: [],
      calcChain: [],

      // ---- WHAT THE WORKBOOK REACHES OUTSIDE ITSELF, and what it summarises
      // of its own data. Both were walked as XML and interpreted as nothing
      // until 2026-09-13, so a workbook driven by a query or organised around
      // a pivot read here as a plain grid with unexplained parts beside it.
      connections: [],           // xl/connections.xml -> [{ id, name, kind, detail }]
      pivotCaches: {},           // cache part -> { recordCount, source, fields, sharedItems }
      pivotRecords: {},          // records part -> [[cell…]], resolved in finalize
      pivotTables: {},           // table part -> { name, cacheId, ref, rowFields… }
      pivotCacheRefs: {},        // workbook cacheId -> rId, joined to a part in finalize
      tables: {},                // table part -> { id, name, displayName, ref, headerRowCount, totalsRowCount, styleInfo }

      // ---- APPEARANCE, which is everything below and is the half this kit
      // ignored until 2026-09-04. A cell's `s` indexes cellXfs; that entry
      // names a font, a fill, a border and an alignment as well as the number
      // format the kit already read. Without the other four a form drawn by
      // OFM (a title band, a gray input area, a ruled box) reaches a reader as
      // a bare grid of strings, which is what it did.
      //
      // Colours are stored as SPECS here and resolved in finalize(), because a
      // theme colour is defined in theme1.xml and analyze() is deliberately
      // part-order-independent: styles.xml may be walked first. This is the
      // same reason shared-string values resolve there.
      theme: [],                 // theme colour index -> '#rrggbb'
      fonts: [],                 // fontId -> { bold, italic, underline, strike, size, color, name }
      fills: [],                 // fillId -> '#rrggbb' | null (null is "no fill", not white)
      borders: [],               // borderId -> { top, right, bottom, left } of { style, color }
      xfs: [],                   // cellXfs index -> { numFmtId, fontId, fillId, borderId, align… }
      dxfs: [],                  // dxfId -> the differential format a conditional rule applies
      drawings: {},              // drawing part -> [{ from, to, ext, embed, name }]
      charts: {},                // chart part -> parsed chart model
      media: {},                 // 'xl/media/image1.png' -> data: URI, attached by readZip
      commentAuthors: {},        // comments part -> [author name], authorId is the index
      commentParts: {},          // comments part -> [{ ref, authorId, text }]
    };

    const touch = (fn, type, sheets) => {
      connectedFiles.add(fn);
      const c = (conns[fn] ??= { sheets: new Set(), types: new Set() });
      c.types.add(type);
      if (sheets === ALL_SHEETS) c.sheets = ALL_SHEETS;
      else if (c.sheets !== ALL_SHEETS) sheets?.forEach(s => c.sheets.add(s));
    };

    // A worksheet's key, its part's name: 'xl/worksheets/sheet3.xml' is sheet3.
    // A chart sheet (xl/chartsheets/) is not a worksheet and has none.
    const sheetOf = (fn) => /(?:^|\/)worksheets\/([^/]+)\.xml$/.exec(fn)?.[1];

    // The inventory record at a path, as the DOM walk keeps it.
    const census = (key) => (el[key] ??= { count: 0, attr: {}, text: new Set() });
    const noteTag = (rec, attrs) => {
      rec.count++;
      for (const k in attrs) censusAdd(rec.attr[`@${k}`] ??= new Set(), attrs[k]);
    };
    // The DOM walk's inventory over a fragment of text: every tag under
    // `prefix` by its path, its attributes, and a childless element's text.
    // For the few cells and strings that are not plain, so the inventory
    // matches the DOM's without a DOM.
    const TAG = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
    const censusFragment = (prefix, s) => {
      const stack = [];
      TAG.lastIndex = 0;
      for (let m; (m = TAG.exec(s));) {
        if (m[1]) {
          const fr = stack.pop();
          if (fr && !fr.child) { const text = unxml(s.slice(fr.end, m.index)).trim(); if (text) censusAdd(fr.rec.text, text); }
          continue;
        }
        if (stack.length) stack[stack.length - 1].child = true;
        const rec = census(`${prefix}.${stack.map(f => f.name).concat(m[2]).join('.')}`);
        rec.count++;
        for (const a of m[3].matchAll(ATTR)) censusAdd(rec.attr[`@${a[1]}`] ??= new Set(), unxml(a[2] ?? a[3]));
        if (!m[4]) stack.push({ name: m[2], rec, end: m.index + m[0].length, child: false });
      }
    };

    // A worksheet cut at its <sheetData>: the cells' text, and the part with
    // an empty element in their place. Null where there is nothing to cut:
    // no cells.
    function splitSheetData(xml) {
      const at = xml.indexOf('<sheetData');
      if (at < 0 || !opens(xml, at, 10)) return null;
      const te = tagEnd(xml, at + 10);
      if (te < 0 || xml.charCodeAt(te - 1) === 47) return null;
      const close = xml.indexOf('</sheetData>', te);
      if (close < 0) return null;
      return { body: xml.slice(te + 1, close), at: te + 1, rest: xml.slice(0, at) + '<sheetData/>' + xml.slice(close + 12) };
    }

    // THE ROWS, as the DOM branch for <row> and <c> builds them: the same
    // rawRows entries, counters and shared-formula masters, and inventory
    // records at the same paths. The inventory stops at the cell's own
    // children; the runs inside an inline string are counted as its <t>.
    function* scanSheetData(fn, body, offset) {
      const sheetName = sheetOf(fn);
      const sheet = xl.sheets[sheetName];
      if (!sheet) return;
      touch(fn, 'sheet-data', [sheetName]);
      const base = `${fn}::worksheet.sheetData`;
      const rowRec = census(`${base}.row`), cRec = census(`${base}.row.c`);
      let i = 0, rowsRead = 0;
      for (;;) {
        const rs = body.indexOf('<row', i);
        if (rs < 0) break;
        if (!opens(body, rs, 4)) { i = rs + 4; continue; }
        const te = tagEnd(body, rs + 4);
        if (te < 0) break;
        const self = body.charCodeAt(te - 1) === 47;
        const ra = attrsOf(body, rs + 4, self ? te - 1 : te);
        let inner = '';
        if (self) i = te + 1;
        else {
          const ce = body.indexOf('</row>', te);
          inner = body.slice(te + 1, ce < 0 ? body.length : ce);
          i = ce < 0 ? body.length : ce + 6;
        }
        noteTag(rowRec, ra);
        const rowNum = Number(ra.r) || (sheet.rawRows.size + 1);
        const cols = new Map();
        let nextIdx = 0, j = 0;
        for (;;) {
          const cs = inner.indexOf('<c', j);
          if (cs < 0) break;
          if (!opens(inner, cs, 2)) { j = cs + 2; continue; }
          const ct = tagEnd(inner, cs + 2);
          if (ct < 0) break;
          const cSelf = inner.charCodeAt(ct - 1) === 47;
          const ca = attrsOf(inner, cs + 2, cSelf ? ct - 1 : ct);
          let cin = '';
          if (cSelf) j = ct + 1;
          else {
            const ce = inner.indexOf('</c>', ct);
            cin = inner.slice(ct + 1, ce < 0 ? inner.length : ce);
            j = ce < 0 ? inner.length : ce + 4;
          }
          noteTag(cRec, ca);
          let idx = colIndexFromRef(ca.r);
          if (idx < 0) idx = nextIdx;
          nextIdx = idx + 1;
          const t = ca.t || null;
          // <v>, <f> and <is>, each at most once, found by position.
          let v = null, f = null, fa = null, is = null, tags = 0, isPlain = false;
          const vs = cin.indexOf('<v');
          if (vs >= 0 && opens(cin, vs, 2)) {
            const vt = tagEnd(cin, vs + 2);
            if (cin.charCodeAt(vt - 1) === 47) { v = ''; tags += 1; }
            else { const ve = cin.indexOf('</v>', vt); v = unxml(cin.slice(vt + 1, ve < 0 ? cin.length : ve)); tags += 2; }
          }
          const fs = cin.indexOf('<f');
          if (fs >= 0 && opens(cin, fs, 2)) {
            const ft = tagEnd(cin, fs + 2);
            const fSelf = cin.charCodeAt(ft - 1) === 47;
            fa = attrsOf(cin, fs + 2, fSelf ? ft - 1 : ft);
            if (fSelf) { f = ''; tags += 1; }
            else { const fe = cin.indexOf('</f>', ft); f = unxml(cin.slice(ft + 1, fe < 0 ? cin.length : fe)); tags += 2; }
          }
          if (t === 'inlineStr') {
            const ss = cin.indexOf('<is');
            if (ss >= 0 && opens(cin, ss, 3)) {
              const it = tagEnd(cin, ss + 3);
              const ie = cin.indexOf('</is>', it);
              const isIn = cin.charCodeAt(it - 1) === 47 ? '' : cin.slice(it + 1, ie < 0 ? cin.length : ie);
              is = textRuns(isIn);
              // `<is><t>text</t></is>`, which is how most writers other than
              // Excel store every string, is a plain cell too.
              if (cin.charCodeAt(it - 1) !== 47 && isIn.startsWith('<t>') && isIn.indexOf('<', 3) === isIn.length - 4) {
                isPlain = true;
                tags += 4;
              }
            }
          }
          // A plain cell (a value, a formula, both) is inventoried by hand;
          // anything else in it (an inline string's runs, an extLst) goes
          // through the fragment walk, which counts every tag as the DOM did.
          let lt = 0;
          for (let k = cin.indexOf('<'); k >= 0; k = cin.indexOf('<', k + 1)) lt++;
          if (lt !== tags) censusFragment(`${base}.row.c`, cin);
          else {
            if (v != null) { const r = census(`${base}.row.c.v`); r.count++; const s = v.trim(); if (s) censusAdd(r.text, s); }
            if (f != null) { const r = census(`${base}.row.c.f`); noteTag(r, fa); const s = f.trim(); if (s) censusAdd(r.text, s); }
            if (isPlain) {
              census(`${base}.row.c.is`).count++;
              const r = census(`${base}.row.c.is.t`); r.count++; const s = is.trim(); if (s) censusAdd(r.text, s);
            }
          }
          // The counters the DOM branch for <c> keeps.
          sheet.cellCount++;
          if (ca.s) { sheet.usedStyles.add(ca.s); xl.styles.add(ca.s); }
          if (t === 's' && v) sheet.usedStrings.add(Number(v));
          if (f != null) sheet.formulas++;
          const si = f != null && fa?.t === 'shared' ? (fa.si ?? null) : null;
          if (si != null && f) sheet.sharedFormulas[si] = f;
          cols.set(idx, {
            shared: t === 's', raw: t === 'inlineStr' ? unescapeXlsx(is) : (v ?? ''),
            type: t, style: ca.s || null,
            formula: f != null ? (f || true) : false,
            sharedId: si,
          });
        }
        const ht = Number(ra.ht);
        const level = Number(ra.outlineLevel);
        sheet.rawRows.set(rowNum, {
          cols,
          ht: (ra.customHeight === '1' || ra.customHeight === 'true') && isFinite(ht) && ht > 0 ? ht : null,
          hidden: ra.hidden === '1' || ra.hidden === 'true',
          // As the DOM branch reads it: the row's depth in a row group.
          level: isFinite(level) && level > 0 ? Math.min(level, 7) : 0,
          style: (ra.customFormat === '1' || ra.customFormat === 'true') && ra.s ? ra.s : null,
        });
        if ((++rowsRead & 2047) === 0) yield at(offset + i);
      }
    }

    // THE STRING TABLE, by position: one entry per <si>, empty or rich alike,
    // since the index is the position and a skipped entry shifts every
    // string after it. False when the part does not look like one, so the
    // DOM path reads it instead.
    function* scanSharedStrings(fn, xml) {
      // Not `at`: that name is the progress function this generator yields.
      const sst = xml.indexOf('<sst');
      if (sst < 0 || !opens(xml, sst, 4)) return false;
      const te = tagEnd(xml, sst + 4);
      if (te < 0) return false;
      touch(fn, 'shared-strings');
      noteTag(census(`${fn}::sst`), attrsOf(xml, sst + 4, xml.charCodeAt(te - 1) === 47 ? te - 1 : te));
      const siRec = census(`${fn}::sst.si`);
      let i = te + 1;
      for (;;) {
        const ss = xml.indexOf('<si', i);
        if (ss < 0) break;
        if (!opens(xml, ss, 3)) { i = ss + 3; continue; }
        const st = tagEnd(xml, ss + 3);
        if (st < 0) break;
        let text = '';
        noteTag(siRec, attrsOf(xml, ss + 3, xml.charCodeAt(st - 1) === 47 ? st - 1 : st));
        if (xml.charCodeAt(st - 1) === 47) i = st + 1;
        else {
          const se = xml.indexOf('</si>', st);
          const inner = xml.slice(st + 1, se < 0 ? xml.length : se);
          text = textRuns(inner);
          // A plain entry, one <t> with no attributes, by hand; a rich one
          // or one carrying xml:space through the fragment walk.
          if (inner.startsWith('<t>') && inner.indexOf('<', 3) === inner.length - 4) {
            const r = census(`${fn}::sst.si.t`); r.count++;
            const s = text.trim(); if (s) censusAdd(r.text, s);
          } else censusFragment(`${fn}::sst.si`, inner);
          i = se < 0 ? xml.length : se + 5;
        }
        xl.strings.push(unescapeXlsx(text));
        if ((xl.strings.length & 16383) === 0) yield at(i);
      }
      return true;
    }

    function* walkPart(fn, xml) {
      // As an XML parser gives it: one line feed for a line's end, and a CDATA
      // section read, which only the DOM does.
      let xmlString = unprefixed(xml.includes('\r') ? xml.replace(/\r\n?/g, '\n') : xml);
      const viaDom = opts?.dom === true || xmlString.includes('<![CDATA[');
      if (!viaDom && /sharedStrings\.xml$/i.test(fn) && (yield* scanSharedStrings(fn, xmlString))) return;
      // A worksheet's cells are read as text and the rest of it through the
      // DOM with an empty <sheetData/> standing in, so every branch below
      // still sees the part's merges, rules, validations, links and panes.
      const cells = !viaDom && sheetOf(fn) ? splitSheetData(xmlString) : null;
      if (cells) xmlString = cells.rest;
      let root;
      let doc;
      try {
        doc = new DOMParser().parseFromString(xmlString, 'text/xml');
        root = doc.documentElement;
        if (!root || doc.getElementsByTagName('parsererror').length) throw new Error('not XML');
      } catch {
        xl.unread.push(fn);
        return;
      }
      if (/charts?\/chart\d*\.xml$/i.test(fn)) {
        touch(fn, 'chart', ALL_SHEETS);
        const parsed = parseChartXml(doc);
        if (parsed) xl.charts[fn] = parsed;
      }
      (function walk(node, path) {
        const key = `${fn}::${path}`;
        const rec = (el[key] ??= { count: 0, attr: {}, text: new Set() });
        rec.count++;
        for (const name of node.getAttributeNames?.() ?? [])
          censusAdd(rec.attr[`@${name}`] ??= new Set(), node.getAttribute(name));
        if (!node.childElementCount) {
          const s = node.textContent?.trim();
          if (s) censusAdd(rec.text, s);
        }
        recordConnections(node, fn, path);
        for (const c of node.children) walk(c, `${path}.${c.nodeName}`);
      })(root, root.nodeName);
      if (cells) yield* scanSheetData(fn, cells.body, cells.at);
    }

    function recordConnections(node, fn, path) {
      if (fn === '[Content_Types].xml') touch(fn, 'content-types', ALL_SHEETS);

      if (fn.includes('.rels')) {
        if (fn.includes('workbook.xml.rels')) touch(fn, 'workbook-rels', ALL_SHEETS);
        else {
          const sn = sheetOf(fn.replace('/_rels/', '/').replace(/\.rels$/, ''));
          if (sn) touch(fn, 'sheet-rels', [sn]);
          else touch(fn, 'relationships', ALL_SHEETS);
        }
      }

      if (fn.endsWith('workbook.xml')) touch(fn, 'workbook', ALL_SHEETS);

      const sheetName = sheetOf(fn);
      if (sheetName) {
        const sheet = (xl.sheets[sheetName] ??= {
          usedStrings: new Set(), usedStyles: new Set(),
          cellCount: 0, mergedCells: 0, formulas: 0, rawRows: new Map(),
          // The used range as the file declares it (`<dimension ref>`), and
          // the text of each shared-formula master by its `si` index.
          dimension: null, sharedFormulas: {},
          // Geometry, which is what makes a sheet a page rather than a list.
          cols: [], merges: [], freeze: null,
          defaultRowHeight: 15, defaultColWidth: null,
          // Three kinds of content the sheet carries beside its cells, each
          // invisible in a value grid: the rules that repaint a cell, the
          // field-level instructions and choice lists OFM attaches to its
          // form inputs, and the drawings anchored over the grid.
          conditionalFormats: [], validations: [], drawingRid: null, images: [],
          comments: [],
          // The links the sheet carries, resolved in finalize().
          hyperlinks: [],
        });
        touch(fn, 'sheet-data', [sheetName]);

        if (node.nodeName === 'dimension' && path.endsWith('worksheet.dimension')) {
          sheet.dimension = node.getAttribute('ref') || null;
        }

        if (node.nodeName === 'row') {
          const rowNum = Number(node.getAttribute('r')) || (sheet.rawRows.size + 1);
          const cols = new Map();
          let nextIdx = 0;
          for (const c of directChildren(node, 'c')) {
            let idx = colIndexFromRef(c.getAttribute('r'));
            if (idx < 0) idx = nextIdx;
            nextIdx = idx + 1;
            // A value can sit in three places, not one. t="s" indexes sharedStrings and is
            // resolved in finalize(); t="inlineStr" puts the text in <is> and
            // has NO <v> at all, so reading <v> alone silently produced an
            // empty cell (fixed 2026-08-15); everything else is <v>, whether
            // that is a number, a date serial, a boolean, or a formula result.
            const t = c.getAttribute('t');
            const raw = t === 'inlineStr'
              ? richText(directChild(c, 'is'))
              : directChild(c, 'v')?.textContent ?? '';
            // THE FORMULA, as the file writes it: no leading '=', since that
            // is Excel's UI rather than the stored text. `true` where the cell
            // is computed and the text is not there to have: a SHARED formula's
            // master carries the text and every cell after it only its index.
            // Truthy either way, which is what profileColumns reads (a computed
            // cell counted apart from an entered one).
            const f = directChild(c, 'f');
            // THE SHARED-FORMULA INDEX rides beside the text, or beside the
            // absence of it, and the master's text is kept per sheet under that
            // index, so formulaFor can rebuild a follower's own formula.
            const si = f && f.getAttribute('t') === 'shared' ? f.getAttribute('si') : null;
            if (si != null && f.textContent) sheet.sharedFormulas[si] = f.textContent;
            cols.set(idx, {
              shared: t === 's', raw, type: t || null, style: c.getAttribute('s') || null,
              formula: f ? (f.textContent || true) : false,
              sharedId: si,
            });
          }
          // `ht` is the row's own height in points and only counts when the
          // author set one; a row with customHeight off follows the sheet
          // default and must not be pinned to whatever Excel last measured.
          const custom = node.getAttribute('customHeight');
          const ht = Number(node.getAttribute('ht'));
          // `outlineLevel` is the row's depth in Excel's row grouping (Data >
          // Group), 1 to 7, absent at 0. A collapsed group is written as its
          // rows `hidden` at a level above 0, which is what lets the layout
          // tell a folded group from a row somebody hid.
          const level = Number(node.getAttribute('outlineLevel'));
          const fmt = node.getAttribute('customFormat');
          sheet.rawRows.set(rowNum, {
            cols,
            ht: (custom === '1' || custom === 'true') && isFinite(ht) && ht > 0 ? ht : null,
            hidden: node.getAttribute('hidden') === '1' || node.getAttribute('hidden') === 'true',
            level: isFinite(level) && level > 0 ? Math.min(level, 7) : 0,
            // THE ROW'S FORMAT, which Excel paints on every cell of the row
            // that has no <c> of its own: `s` counts only with customFormat
            // set. A banner row written as one styled row and a title in A1
            // is the shape openpyxl's row_dimensions produce.
            style: (fmt === '1' || fmt === 'true') && node.getAttribute('s') ? node.getAttribute('s') : null,
          });
        }

        // A <col> covers a RANGE of columns (min..max, both 1-based), so widths
        // are stored as the ranges the file wrote rather than expanded: a sheet
        // may declare one width for columns 5 through 16384 and expanding that
        // is 16k entries for one fact.
        if (node.nodeName === 'col' && path.endsWith('cols.col')) {
          const w = Number(node.getAttribute('width'));
          sheet.cols.push({
            min: Number(node.getAttribute('min')) || 1,
            max: Number(node.getAttribute('max')) || Number(node.getAttribute('min')) || 1,
            width: isFinite(w) && w > 0 ? w : null,
            hidden: node.getAttribute('hidden') === '1' || node.getAttribute('hidden') === 'true',
            // The column's format, for a cell with no <c> and no row format.
            style: node.getAttribute('style') || null,
          });
        }

        // Where a group's summary row sits: below its detail rows unless the
        // sheet says otherwise, which is Excel's default and openpyxl's.
        if (node.nodeName === 'outlinePr' && path.endsWith('sheetPr.outlinePr')) {
          sheet.summaryBelow = node.getAttribute('summaryBelow') !== '0' && node.getAttribute('summaryBelow') !== 'false';
        }

        if (node.nodeName === 'sheetFormatPr') {
          const rh = Number(node.getAttribute('defaultRowHeight'));
          const cw = Number(node.getAttribute('defaultColWidth'));
          if (isFinite(rh) && rh > 0) sheet.defaultRowHeight = rh;
          if (isFinite(cw) && cw > 0) sheet.defaultColWidth = cw;
        }

        // A RULE THAT REPAINTS A CELL. The ranges live on the parent element
        // and the rule on the child, so both are read here rather than in two
        // passes. `priority` is ascending: 1 outranks 2.
        if (node.nodeName === 'cfRule' && path.endsWith('conditionalFormatting.cfRule')) {
          const owner = node.parentNode;
          sheet.conditionalFormats.push({
            ranges: parseSqref(owner?.getAttribute?.('sqref') || ''),
            type: node.getAttribute('type') || '',
            operator: node.getAttribute('operator') || '',
            dxfId: node.getAttribute('dxfId') == null ? null : Number(node.getAttribute('dxfId')),
            priority: Number(node.getAttribute('priority') || 1e9),
            stopIfTrue: node.getAttribute('stopIfTrue') === '1',
            text: node.getAttribute('text') || '',
            formulas: kidsNamed(node, 'formula').map(f => f.textContent || ''),
          });
        }

        // WHAT A FORM SAYS ABOUT ITS OWN INPUTS, and there are two kinds. A
        // `list` names the choices a cell accepts; a validation with no type
        // at all carries only Excel's input message, the note that appears when
        // you select the cell. OFM's fee form has thirteen of the second kind
        // and every one is a field instruction the reader could not otherwise
        // see ("Enter the four digit fee code from the 2008 Fee Inventory").
        if (node.nodeName === 'dataValidation') {
          sheet.validations.push({
            ranges: parseSqref(node.getAttribute('sqref') || ''),
            type: node.getAttribute('type') || '',
            operator: node.getAttribute('operator') || '',
            promptTitle: unescapeXlsx(node.getAttribute('promptTitle') || ''),
            prompt: unescapeXlsx(node.getAttribute('prompt') || ''),
            formula1: (kidNamed(node, 'formula1')?.textContent || '').trim(),
            formula2: (kidNamed(node, 'formula2')?.textContent || '').trim(),
          });
        }

        // Which drawing part holds this sheet's pictures. Resolved through the
        // sheet's own rels in finalize(), for the same reason the workbook's
        // sheet list is: the rels part may not have been walked yet.
        if (node.nodeName === 'drawing' && path.endsWith('worksheet.drawing')) {
          sheet.drawingRid = relId(node);
        }


        // A LINK ON A CELL. Excel writes one element per link with the cells it
        // covers and one of two destinations: `r:id`, a relationship of the
        // sheet whose target is the URL (resolved in finalize, since the rels
        // part may not have been walked yet), or `location`, a place in this
        // workbook written as 'Sheet'!A1. A HYPERLINK() formula is neither and
        // is not read here.
        if (node.nodeName === 'hyperlink' && path.endsWith('hyperlinks.hyperlink')) {
          sheet.hyperlinks.push({
            ranges: parseSqref(node.getAttribute('ref') || ''),
            rid: relId(node),
            location: unescapeXlsx(node.getAttribute('location') || '') || null,
            tooltip: unescapeXlsx(node.getAttribute('tooltip') || '') || null,
            href: null,
          });
        }

        // Frozen panes. `state` distinguishes a frozen split from a dragged
        // one, and only the frozen kind is a fact about the document rather
        // than about where somebody left their scrollbar.
        if (node.nodeName === 'pane' && path.endsWith('sheetView.pane')) {
          const state = node.getAttribute('state') || '';
          if (state.startsWith('frozen')) {
            sheet.freeze = { x: Number(node.getAttribute('xSplit') || 0) || 0,
                             y: Number(node.getAttribute('ySplit') || 0) || 0 };
          }
        }

        if (node.nodeName === 'c' && path.endsWith('sheetData.row.c')) {
          sheet.cellCount++;
          const s = node.getAttribute('s');
          if (s) { sheet.usedStyles.add(s); xl.styles.add(s); }
          if (node.getAttribute('t') === 's') {
            const i = directChild(node, 'v')?.textContent;
            if (i) sheet.usedStrings.add(Number(i));
          }
          if (directChild(node, 'f')) sheet.formulas++;
        }

        // WHERE the merge is, not only how many there are. The count answers a
        // structural question ("does this sheet merge at all"); a renderer
        // needs the range, and the DP Addendum's 218 of them are most of what
        // makes it read as a form.
        if (node.nodeName === 'mergeCell' && path.endsWith('mergeCells.mergeCell')) {
          sheet.mergedCells++;
          const range = parseRange(node.getAttribute('ref'));
          if (range) sheet.merges.push(range);
        }
      }

      if (fn.includes('sharedStrings.xml')) {
        touch(fn, 'shared-strings'); // sheets resolved in finalize(), once every sheet is known
        // THE INDEX IS THE POSITION, so every <si> pushes exactly once even
        // when it has no text. Two kinds used to be dropped instead, and a
        // dropped entry does not blank one cell: it shifts every string after
        // it by one, so the sheet fills with real text belonging to other
        // cells and nothing looks broken.
        //
        // A RICH <si> is the common one. It holds <r> runs rather than a bare
        // <t>, so the old directChild(node,'t') found nothing. The OFM decision
        // package addendum has 6 rich entries among 163, and read through this
        // kit its form drew "Total Square Feet" where the workbook says
        // "Section One: Current Facility Information and Utilization". Found
        // 2026-09-04 by rendering the sheet and comparing it to Excel, which is
        // the first thing in this estate that could have caught it: a grid of
        // plausible strings in plausible places reads as correct.
        if (path.endsWith('.si')) xl.strings.push(richText(node));
      }

      // A cell's `s` attribute indexes cellXfs, and that entry's numFmtId names
      // a format code: either a custom one declared in <numFmts> or a built-in
      // id with no code written anywhere in the file. Without this join every
      // date is a bare serial and every currency a bare float, which is the one
      // gap in this kit with consequences a reader can see.
      if (fn.includes('styles.xml')) {
        touch(fn, 'styles', ALL_SHEETS);
        if (path.endsWith('numFmts.numFmt')) {
          const id = node.getAttribute('numFmtId');
          if (id) xl.numFmts[id] = node.getAttribute('formatCode') || '';
        }
        // Document order IS the index, so these are pushed as walked.
        if (path.endsWith('cellXfs.xf')) {
          xl.cellXfs.push(node.getAttribute('numFmtId') || '0');
          const al = directChild(node, 'alignment');
          // `applyFill`/`applyBorder`/`applyFont` are Excel's own switches for
          // "use the named record or inherit". Absent means apply, which is
          // why the test is against an explicit '0' rather than for a '1'.
          const off = (name) => { const v = node.getAttribute(name); return v === '0' || v === 'false'; };
          xl.xfs.push({
            numFmtId: node.getAttribute('numFmtId') || '0',
            fontId: Number(node.getAttribute('fontId') || 0) || 0,
            fillId: off('applyFill') ? 0 : Number(node.getAttribute('fillId') || 0) || 0,
            borderId: off('applyBorder') ? 0 : Number(node.getAttribute('borderId') || 0) || 0,
            align: al?.getAttribute('horizontal') || null,
            valign: al?.getAttribute('vertical') || null,
            wrap: al?.getAttribute('wrapText') === '1' || al?.getAttribute('wrapText') === 'true',
            shrink: al?.getAttribute('shrinkToFit') === '1' || al?.getAttribute('shrinkToFit') === 'true',
            indent: Number(al?.getAttribute('indent') || 0) || 0,
          });
        }

        if (path.endsWith('fonts.font')) xl.fonts.push(readFont(node));
        if (path.endsWith('fills.fill')) xl.fills.push(readFill(node));
        if (path.endsWith('borders.border')) xl.borders.push(readBorder(node));

        // A DIFFERENTIAL format: the font, fill and border a conditional rule
        // applies ON TOP of whatever the cell already has, so every part is
        // optional and an absent one means "leave it alone". Its fill reads
        // the OTHER way round from a normal one, bgColor rather than fgColor,
        // which is the trap: reading fgColor here returns nothing and the rule
        // paints no colour at all while still looking implemented.
        if (path.endsWith('dxfs.dxf')) {
          const font = kidNamed(node, 'font');
          const fill = kidNamed(node, 'fill');
          const border = kidNamed(node, 'border');
          xl.dxfs.push({
            font: font ? readFont(font) : null,
            fill: fill ? readFill(fill, { differential: true }) : null,
            border: border ? readBorder(border) : null,
          });
        }
      }

      // A PICTURE ANCHORED OVER THE GRID. A twoCellAnchor pins both corners to
      // cells and resizes with them; a oneCellAnchor pins the top-left and
      // carries its own extent. Both are read; absoluteAnchor is not, since it
      // positions against the sheet rather than against any cell and there is
      // nothing to attach it to in a table.
      //
      // THE DUPLICATION TRAP: Excel wraps an anchor in <mc:AlternateContent>
      // with the same picture in <mc:Choice> and again in <mc:Fallback>, so a
      // walker that takes every anchor draws the OFM addendum's logo twice,
      // slightly offset. Only the Choice is read.
      if (/^xl\/drawings\/drawing\d+\.xml$/.test(fn)) {
        touch(fn, 'drawing', ALL_SHEETS);
        const kind = tag(node);
        if (kind === 'twoCellAnchor' || kind === 'oneCellAnchor') {
          let inFallback = false;
          for (let p = node.parentNode; p && p.nodeType === 1; p = p.parentNode) {
            if (tag(p) === 'Fallback') { inFallback = true; break; }
          }
          if (!inFallback) {
            const corner = (which) => {
              const c = kidNamed(node, which);
              if (!c) return null;
              return { col: Number(kidNamed(c, 'col')?.textContent || 0) || 0,
                       colOff: Number(kidNamed(c, 'colOff')?.textContent || 0) || 0,
                       row: Number(kidNamed(c, 'row')?.textContent || 0) || 0,
                       rowOff: Number(kidNamed(c, 'rowOff')?.textContent || 0) || 0 };
            };
            const ext = kidNamed(node, 'ext');
            // The blip's r:embed or chart's r:id points at the media or chart part through
            // the DRAWING's own rels, not the sheet's.
            const blip = [...node.getElementsByTagName('*')].find(e => tag(e) === 'blip');
            const embed = relId(blip, 'embed');
            const chartEl = [...node.getElementsByTagName('*')].find(e => tag(e) === 'chart');
            const chartRid = relId(chartEl);
            const nv = [...node.getElementsByTagName('*')].find(e => tag(e) === 'cNvPr');
            const name = nv?.getAttribute('name') || nv?.getAttribute('descr') || '';
            const baseAnchor = {
              from: corner('from'), to: corner('to'),
              ext: ext ? { cx: Number(ext.getAttribute('cx') || 0), cy: Number(ext.getAttribute('cy') || 0) } : null,
              name,
            };
            if (embed) {
              (xl.drawings[fn] ??= []).push({
                kind: 'image',
                ...baseAnchor,
                embed,
              });
            } else if (chartRid) {
              (xl.drawings[fn] ??= []).push({
                kind: 'chart',
                ...baseAnchor,
                chartRid,
              });
            }
          }
        }
      }

      if (fn.includes('theme')) {
        touch(fn, 'theme', ALL_SHEETS);
        // The palette a `theme="N"` colour indexes, in <clrScheme> order, with
        // one correction: the scheme writes dk1, lt1, dk2, lt2 and Excel's
        // indices are lt1, dk1, lt2, dk2, so the first two pairs swap. Getting
        // that backwards turns a white title on a dark band into black on
        // white, which reads as plausible and is wrong.
        if (tag(node) === 'clrScheme') {
          xl.theme = [...node.children].map(entry => {
            const c = entry.firstElementChild;
            if (!c) return null;
            return tag(c) === 'sysClr'
              ? hexOf(c.getAttribute('lastClr'))
              : hexOf(c.getAttribute('val'));
          });
          const t = xl.theme;
          if (t.length >= 4) xl.theme = [t[1], t[0], t[3], t[2], ...t.slice(4)];
        }
      }

      // A COMMENT IS A NOTE SOMEBODY LEFT ON A CELL, and in these workbooks it
      // is where OFM's own staff wrote the hint that does not fit on the form.
      // The kit counted them and read no text until 2026-09-04.
      //
      // Two things make the part hard to place. Its number is its own, not the
      // sheet's: comments1.xml can belong to sheet5. And the text is a run
      // sequence, whose first run is conventionally the author's name with a
      // colon, which Excel adds and a reader does not want repeated beside the
      // author field. The join is done in finalize; here the parts are read.
      // `comments?`: Excel names the part comments1.xml, and openpyxl writes
      // xl/comments/comment1.xml, which the plural alone missed, so every
      // comment in such a workbook read as absent.
      if (/comments?\d*\.xml$/.test(fn) && !/threaded/i.test(fn)) {
        touch(fn, 'comments', ALL_SHEETS);   // narrowed to its own sheet in finalize
        if (node.nodeName === 'author') {
          (xl.commentAuthors[fn] ??= []).push(node.textContent || '');
        }
        if (node.nodeName === 'comment') {
          const ref = node.getAttribute('ref');
          if (ref) {
            (xl.commentParts[fn] ??= []).push({
              ref,
              authorId: Number(node.getAttribute('authorId') || 0) || 0,
              text: richText(kidNamed(node, 'text')),
            });
          }
        }
      }

      // EVERY EXTERNAL SOURCE THE WORKBOOK DECLARES, in one part. `type` is a
      // numeric code and CONNECTION_KIND names it; the kit classifies the code
      // rather than interpreting the provider string, the same line cellFormat
      // draws around a number format. The detail is whichever child element the
      // kind puts it in, which is why one field cannot be read off `connection`
      // alone.
      if (fn.endsWith('connections.xml')) {
        touch(fn, 'connections', ALL_SHEETS);
        if (node.nodeName === 'connection') {
          const db = kidNamed(node, 'dbPr'), web = kidNamed(node, 'webPr'), txt = kidNamed(node, 'textPr');
          const command = db?.getAttribute('command') || '';
          const connStr = db?.getAttribute('connection') || '';
          xl.connections.push({
            id: node.getAttribute('id') || '',
            name: unescapeXlsx(node.getAttribute('name') || ''),
            type: node.getAttribute('type') || '',
            kind: CONNECTION_KIND[node.getAttribute('type')] || 'Unknown',
            description: unescapeXlsx(node.getAttribute('description') || ''),
            // A Power Query connection is an OLE DB connection whose provider
            // is Microsoft's Mashup engine, so the M it runs is NOT here: it is
            // in the DataMashup blob readMashup() opens. Flagged so a reader
            // following a query lands there instead of on this string.
            powerQuery: /Microsoft\.Mashup/i.test(connStr),
            detail: unescapeXlsx(
              web?.getAttribute('url') || txt?.getAttribute('sourceFile') || command || connStr),
          });
        }
      }

      // A PIVOT CACHE IS THE DATA; A PIVOT TABLE IS ONE VIEW OF IT. They live in
      // separate parts and several tables may share one cache, so the two are
      // collected apart and joined in finalize through the workbook's own
      // cacheId map rather than by part number, which nothing guarantees.
      if (/pivotCacheDefinition\d*\.xml$/.test(fn)) {
        touch(fn, 'pivot-cache', ALL_SHEETS);
        const cache = (xl.pivotCaches[fn] ??= {
          recordCount: null, source: null, fields: [], sharedItems: [], recordsPart: null,
          connectionId: '', groupItems: [], formulas: [], groups: [], spans: [],
        });
        if (node.nodeName === 'cacheSource') cache.connectionId = node.getAttribute('connectionId') || '';
        if (node.nodeName === 'pivotCacheDefinition') {
          const n = Number(node.getAttribute('recordCount'));
          cache.recordCount = isFinite(n) ? n : null;
        }
        // The range the cache was built from, named by DISPLAY sheet name
        // (the one thing in an .xlsx that addresses a sheet the way a reader
        // does) or, for a cache over a table, by that table's name.
        if (node.nodeName === 'worksheetSource') {
          cache.source = {
            sheet: unescapeXlsx(node.getAttribute('sheet') || ''),
            ref: node.getAttribute('ref') || '',
            name: unescapeXlsx(node.getAttribute('name') || ''),
            // A relationship id means the range is in another workbook.
            external: !!relId(node),
          };
        }
        if (node.nodeName === 'cacheField' && path.endsWith('cacheFields.cacheField')) {
          cache.fields.push(unescapeXlsx(node.getAttribute('name') || ''));
          // Parallel to `fields` by index, the shape the row record already
          // uses for styles and types. A field with no <sharedItems> keeps an
          // empty list, which is what a records part's <x> would then index
          // into and miss, honestly.
          cache.sharedItems.push([]);
          cache.groupItems.push([]);
          cache.formulas.push(unescapeXlsx(node.getAttribute('formula') || ''));
          // How a grouped field was made: by a step over the dates or numbers
          // of field `base`, or, with no step, by hand.
          const group = kidNamed(node, 'fieldGroup'), step = kidNamed(group, 'rangePr');
          const made = group && (step || kidNamed(group, 'discretePr'));
          cache.groups.push(made ? {
            base: Number(group.getAttribute('base') ?? cache.fields.length - 1),
            by: step ? step.getAttribute('groupBy') || 'range' : '', every: Number(step?.getAttribute('groupInterval') || 1),
            from: step?.getAttribute('startDate') || step?.getAttribute('startNum') || '', to: step?.getAttribute('endDate') || step?.getAttribute('endNum') || '',
          } : null);
          const held = kidNamed(node, 'sharedItems');
          const ends = ['Date', 'Value'].map(k => [held?.getAttribute('min' + k), held?.getAttribute('max' + k)]).find(e => e[0] != null && e[1] != null);
          cache.spans.push(ends || null);
        }
        // A grouped field's own items (Jan, Feb…), kept beside the shared ones.
        if (path.endsWith(`cacheFields.cacheField.fieldGroup.groupItems.${node.nodeName}`)) {
          const value = cacheValue(node);
          if (value !== undefined) cache.groupItems[cache.groupItems.length - 1]?.push(value);
        }
        // EXACTLY the shared-items path. A cacheField may also carry a
        // <fieldGroup><groupItems> of the same element names, and folding those
        // in would shift every <x> index in the records by however many groups
        // the author made.
        if (path.endsWith(`cacheFields.cacheField.sharedItems.${node.nodeName}`)) {
          const value = cacheValue(node);
          if (value !== undefined) cache.sharedItems[cache.sharedItems.length - 1]?.push(value);
        }
      }

      // THE ROWS BEHIND A PIVOT. Stored as read and resolved in finalize: an
      // <x> cell is an index into the cache definition's shared items and the
      // definition may not have been walked yet, which is the same reason
      // shared strings resolve there.
      if (/pivotCacheRecords\d*\.xml$/.test(fn)) {
        touch(fn, 'pivot-records', ALL_SHEETS);
        const rec = (xl.pivotRecords[fn] ??= { rows: [], total: 0, truncated: false });
        if (node.nodeName === 'r' && path.endsWith('pivotCacheRecords.r')) {
          rec.total++;
          if (rec.rows.length >= MAX_PIVOT_RECORDS) { rec.truncated = true; return; }
          rec.rows.push([...node.children].map(c => {
            if (tag(c) === 'x') return { x: Number(c.getAttribute('v') || 0) };
            const value = cacheValue(c);
            return value === undefined ? null : { v: value };
          }));
        }
      }

      if (/tables?\/table\d*\.xml$/i.test(fn)) {
        touch(fn, 'table', ALL_SHEETS);
        const tbl = (xl.tables[fn] ??= {
          id: '', name: '', displayName: '', ref: '', sheet: null,
          headerRowCount: 1, totalsRowCount: 0,
          styleInfo: null, autoFilter: null, columns: [],
        });
        if (node.nodeName === 'table') {
          tbl.id = node.getAttribute('id') || '';
          tbl.name = unescapeXlsx(node.getAttribute('name') || '');
          tbl.displayName = unescapeXlsx(node.getAttribute('displayName') || tbl.name);
          tbl.ref = node.getAttribute('ref') || '';
          const hrc = node.getAttribute('headerRowCount');
          tbl.headerRowCount = hrc != null ? Number(hrc) : 1;
          const trc = node.getAttribute('totalsRowCount');
          tbl.totalsRowCount = trc != null ? Number(trc) : 0;
        }
        if (node.nodeName === 'autoFilter') {
          tbl.autoFilter = node.getAttribute('ref') || '';
        }
        if (node.nodeName === 'tableColumn') {
          tbl.columns.push({
            id: node.getAttribute('id') || '',
            name: unescapeXlsx(node.getAttribute('name') || ''),
          });
        }
        if (node.nodeName === 'tableStyleInfo') {
          tbl.styleInfo = {
            name: node.getAttribute('name') || '',
            showFirstColumn: node.getAttribute('showFirstColumn') === '1',
            showLastColumn: node.getAttribute('showLastColumn') === '1',
            showRowStripes: node.getAttribute('showRowStripes') !== '0',
            showColumnStripes: node.getAttribute('showColumnStripes') === '1',
          };
        }
      }

      if (/pivotTable\d*\.xml$/.test(fn)) {
        touch(fn, 'pivot-table', ALL_SHEETS);   // narrowed to its own sheet in finalize
        const pt = (xl.pivotTables[fn] ??= {
          name: '', cacheId: '', ref: '', sheet: null, cachePart: null,
          rowFields: 0, colFields: 0, pageFields: 0, dataFields: [],
          firstHeaderRow: 1, firstDataRow: 1, firstDataCol: 1, styleInfo: null, rowGrandTotals: true, colGrandTotals: true,
          // What pivotSetup reads: a field is its index in the cache, and -2
          // in a row or column list is the values themselves.
          setup: { rows: [], columns: [], filters: [], values: [], fields: [], conditions: [] },
          pageRows: 0, pageCols: 0,
        });
        if (node.nodeName === 'pivotTableDefinition') {
          pt.name = unescapeXlsx(node.getAttribute('name') || '');
          pt.cacheId = node.getAttribute('cacheId') || '';
          pt.rowGrandTotals = node.getAttribute('rowGrandTotals') !== '0';
          pt.colGrandTotals = !/^(0|false)$/.test(node.getAttribute('colGrandTotals') || '');
        }
        if (node.nodeName === 'location') {
          pt.ref = node.getAttribute('ref') || '';
          const fhr = node.getAttribute('firstHeaderRow');
          if (fhr != null) pt.firstHeaderRow = Number(fhr);
          const fdr = node.getAttribute('firstDataRow');
          if (fdr != null) pt.firstDataRow = Number(fdr);
          const fdc = node.getAttribute('firstDataCol');
          if (fdc != null) pt.firstDataCol = Number(fdc);
          pt.pageRows = Number(node.getAttribute('rowPageCount')) || 0;
          pt.pageCols = Number(node.getAttribute('colPageCount')) || 0;
        }
        if (node.nodeName === 'pivotTableStyleInfo') {
          pt.styleInfo = {
            name: node.getAttribute('name') || '',
            showRowHeaders: node.getAttribute('showRowHeaders') === '1',
            showColHeaders: node.getAttribute('showColHeaders') === '1',
            showRowStripes: node.getAttribute('showRowStripes') === '1',
            showColStripes: node.getAttribute('showColStripes') === '1',
            showLastColumn: node.getAttribute('showLastColumn') === '1',
          };
        }
        if (node.nodeName === 'rowFields') pt.rowFields = kidsNamed(node, 'field').length;
        if (node.nodeName === 'colFields') pt.colFields = kidsNamed(node, 'field').length;
        if (node.nodeName === 'pageFields') pt.pageFields = kidsNamed(node, 'pageField').length;
        // The measures, which are the only fields with a name a reader wrote.
        if (node.nodeName === 'dataField' && path.endsWith('dataFields.dataField'))
          pt.dataFields.push(unescapeXlsx(node.getAttribute('name') || ''));
        readPivotSetup(node, path, pt.setup);
      }

      // The workbook's cacheId -> relationship map, the only statement of which
      // cache part a pivot table's `cacheId` means.
      if (fn.endsWith('workbook.xml') && path.endsWith('pivotCaches.pivotCache')) {
        const id = node.getAttribute('cacheId');
        const rid = relId(node) || '';
        if (id && rid) xl.pivotCacheRefs[id] = rid;
      }

      if (fn.includes('calcChain.xml')) {
        touch(fn, 'calc-chain', ALL_SHEETS);
        if (node.nodeName === 'c') {
          const r = node.getAttribute('r');
          // `i` is the sheet's sheetId, and one left out repeats the entry before it.
          if (r) xl.calcChain.push({ cell: r, sheetId: node.getAttribute('i') || xl.calcChain.at(-1)?.sheetId || '' });
        }
      }

      if (fn.includes('app.xml') || fn.includes('core.xml'))
        touch(fn, fn.includes('app.xml') ? 'app-properties' : 'core-properties', ALL_SHEETS);

      // The <sheets> element is the ONLY place a sheet's display name and its
      // workbook order live. Everything else in an .xlsx addresses a sheet by
      // part file (sheetN.xml) or by workbook index, and the two are unrelated
      // once a workbook has been reordered or a sheet deleted. Collected here
      // and joined to the part files in finalize(), once the rels are known.
      // The 1904 epoch is a workbook-wide switch, off by default, and getting it
      // wrong shifts every date by four years and a day rather than failing.
      if (fn.endsWith('workbook.xml') && path.endsWith('workbookPr')) {
        const d = node.getAttribute('date1904');
        if (d === '1' || d === 'true') xl.date1904 = true;
      }

      if (fn.endsWith('workbook.xml') && path.endsWith('sheets.sheet')) {
        xl.workbookSheets.push({
          name: node.getAttribute('name') || '',
          sheetId: node.getAttribute('sheetId') || '',
          rid: relId(node) || '',
          // Omitted means visible. `veryHidden` is kept distinct from `hidden`
          // rather than folded in: only the second can be unhidden from
          // Excel's own menu, so a reader auditing a workbook wants the two
          // apart.
          state: node.getAttribute('state') || 'visible',
        });
      }

      if (fn.endsWith('workbook.xml') && path.includes('definedNames.definedName')) {
        const name = node.getAttribute('name');
        if (name) xl.definedNames.push({
          name, sheetId: node.getAttribute('localSheetId') || 'global', reference: node.textContent,
        });
      }

      if (fn.includes('.rels') && node.nodeName === 'Relationship') {
        const target = node.getAttribute('Target'), type = node.getAttribute('Type');
        if (target && type) {
          const owner = fn.replace('/_rels/', '/').replace('.rels', '');
          // `id` rides along because the workbook's <sheet r:id> points at a
          // part through this map and nothing else resolves it.
          (xl.relationships[owner] ??= []).push({ id: node.getAttribute('Id') || '', target, type: type.split('/').pop() });
        }
      }
    }

    for (const [fn, xmlString] of entries) {
      yield* walkPart(fn, xmlString);
      done += xmlString?.length || 0;
      yield at();
    }

    // ---- finalize: cross-file info that needs every part already walked ----
    const connectedPaths = new Set();
    for (const key of Object.keys(el)) {
      if (connectedFiles.has(key.split('::')[0])) connectedPaths.add(key);
    }

    const allSheetNames = Object.keys(xl.sheets).sort(byPart);
    for (const c of Object.values(conns)) {
      if (c.sheets === ALL_SHEETS) c.sheets = new Set(allSheetNames);
    }
    const sharedStringsFile = Object.keys(conns).find(fn => fn.includes('sharedStrings.xml'));
    if (sharedStringsFile) {
      const used = allSheetNames.filter(s => xl.sheets[s].usedStrings.size > 0);
      conns[sharedStringsFile].sheets = new Set(used.length ? used : allSheetNames);
    }

    // Every sheet's name, order and visibility, which only workbook.xml holds.
    // A sheet the workbook does not claim keeps nulls, not a guess.
    const relsById = Object.fromEntries(
      (xl.relationships['xl/workbook.xml'] || []).filter(r => r.id).map(r => [r.id, r.target]));
    for (const s of Object.values(xl.sheets)) Object.assign(s, { name: null, sheetId: null, index: null, visibility: null });
    xl.workbookSheets.forEach((ws, index) => {
      const part = normalizePath('xl/', relsById[ws.rid] || `worksheets/sheet${ws.sheetId}.xml`) || '';
      const sheet = xl.sheets[sheetOf(part)];
      if (sheet) Object.assign(sheet, { name: ws.name, sheetId: ws.sheetId, index, visibility: ws.state });
      else xl.unread = [...xl.unread.filter(p => p !== part), ws.name];   // damaged, or a chart sheet
    });
    // A workbook with no <sheets> at all (a fragment, a hand-built fixture)
    // falls back to part order.
    if (!xl.workbookSheets.length) allSheetNames.forEach((key, index) => { xl.sheets[key].index = index; });

    // Resolve shared-string cell values now that xl.strings is complete, and
    // freeze each sheet's rows in row order.
    let frozen = 0;
    for (const sheet of Object.values(xl.sheets)) {
      const ordered = [...sheet.rawRows.entries()].sort(([a], [b]) => a - b);
      const rows = [];
      for (const [row, { cols, ht, hidden, level, style }] of ordered) {
        rows.push({
          row,
          height: ht,
          hidden,
          level,
          // The row format's style index, or null; see the <row> reader.
          style: style ?? null,
          cells: Object.fromEntries([...cols.entries()].map(([idx, { shared, raw }]) =>
            [idx, shared ? (xl.strings[Number(raw)] ?? '') : raw])),
          // Parallel to `cells` rather than folded into it, so the existing
          // shape is untouched and a consumer that does not care about formats
          // pays nothing. Only cells carrying an `s` appear.
          styles: Object.fromEntries([...cols.entries()]
            .filter(([, c]) => c.style != null).map(([idx, c]) => [idx, c.style])),
          // Likewise for the `t` attribute, which is what separates a number
          // from a string of digits and therefore decides how a cell aligns.
          types: Object.fromEntries([...cols.entries()]
            .filter(([, c]) => c.type != null).map(([idx, c]) => [idx, c.type])),
          // The formula text where the file stored one, `true` where the cell
          // is computed and it did not. Only computed cells appear.
          formulas: Object.fromEntries([...cols.entries()]
            .filter(([, c]) => c.formula).map(([idx, c]) => [idx, c.formula])),
          // The shared-formula index of each cell that has one, master and
          // follower alike; the master's text is sheet.sharedFormulas[si].
          shared: Object.fromEntries([...cols.entries()]
            .filter(([, c]) => c.sharedId != null).map(([idx, c]) => [idx, c.sharedId])),
        });
        if ((++frozen & 4095) === 0) yield at();
      }
      sheet.rows = rows;
      delete sheet.rawRows;
    }

    for (const chart of Object.values(xl.charts)) resolveChartData(chart, xl);

    // Colours last, because a theme colour needs theme1.xml and analyze() does
    // not promise it was walked first. Every spec collected during the walk
    // resolves here, once, against the finished palette.
    const paint = (spec) => resolveColor(spec, xl.theme);
    const paintBorder = (b) => b && Object.fromEntries(
      Object.entries(b).map(([side, e]) => [side, e && { style: e.style, color: paint(e.color) || '#000000' }]));
    xl.fonts = xl.fonts.map(f => ({ ...f, color: paint(f.color) }));
    xl.fills = xl.fills.map(paint);
    xl.borders = xl.borders.map(paintBorder);
    xl.dxfs = xl.dxfs.map(d => ({
      font: d.font ? { ...d.font, color: paint(d.font.color) } : null,
      fill: paint(d.fill),
      border: paintBorder(d.border),
    }));
    for (const chart of Object.values(xl.charts)) paintChart(chart, xl.theme);

    const relsOf = (key) => xl.relationships[`xl/worksheets/${key}.xml`] || [];
    const partsOf = (key, type) => relsOf(key).filter(r => type.test(r.target || ''))
      .map(r => normalizePath('xl/worksheets/', r.target));

    // Each sheet's pictures and charts, joined through the sheet's own rels to the drawing
    // part and through THAT part's rels to the media or chart. Two hops, and the second
    // is the one worth naming: a blip's r:embed or chart's r:id is scoped to the drawing, so
    // resolving it against the sheet's rels finds the wrong part or none.
    for (const [key, sheet] of Object.entries(xl.sheets)) {
      sheet.drawings = [];
      sheet.images = [];
      if (!sheet.drawingRid) continue;
      const target = relsOf(key).find(r => r.id === sheet.drawingRid)?.target;
      if (!target) continue;
      const drawingPart = normalizePath('xl/worksheets/', target);
      const relsMap = Object.fromEntries(
        (xl.relationships[drawingPart] || []).map(r => [r.id, normalizePath(drawingPart, r.target)]));
      const drawings = (xl.drawings[drawingPart] || []).map(a => {
        if (a.kind === 'chart' || a.chartRid) {
          const chartPart = relsMap[a.chartRid];
          return { ...a, kind: 'chart', chartPart, chart: xl.charts[chartPart] || { title: '', series: [], unsupported: ['Chart data could not be read'] } };
        }
        const mediaPart = relsMap[a.embed];
        return { ...a, kind: 'image', part: mediaPart || null };
      }).filter(a => ((a.kind === 'chart' && a.chart) || (a.kind === 'image' && a.part)) && a.from);
      sheet.drawings = drawings;
      sheet.images = drawings.filter(d => d.kind === 'image');
    }

    // A sheet's comments, found BY TYPE among its relationships. Nothing in the
    // sheet XML names the comments part: <legacyDrawing> points at the VML that
    // draws the red corner, and the comments themselves ride a relationship
    // with no referring element. Matching on the part name rather than on the
    // relationship type, which arrives with a full schema URL, keeps this from
    // depending on how the writer spelled it.
    for (const [key, sheet] of Object.entries(xl.sheets)) {
      const part = partsOf(key, /comments?\d*\.xml$/i).find(p => !/threaded/i.test(p));
      if (!part) continue;
      if (conns[part]) conns[part].sheets = new Set([key]);
      const authors = xl.commentAuthors[part] || [];
      sheet.comments = (xl.commentParts[part] || []).map(c => ({
        ref: c.ref,
        author: authors[c.authorId] || '',
        // Excel writes the author's name as the first run followed by a colon
        // and a newline. It is the same string the author field already
        // carries, so a reader shown both sees it twice; dropped here rather
        // than at the render, since every consumer would otherwise repeat it.
        text: stripAuthorPrefix(c.text, authors[c.authorId] || ''),
      }));
    }

    // Each pivot table to the sheet it is drawn on and to the cache it reads.
    // The sheet comes from the sheet's own rels, the cache from the workbook's
    // cacheId map; a table whose cache the file does not declare keeps a null
    // part rather than the nearest-numbered one.
    const cachePartById = Object.fromEntries(
      Object.entries(xl.pivotCacheRefs)
        .map(([id, rid]) => [id, relsById[rid] ? normalizePath('xl/', relsById[rid]) : null])
        .filter(([, part]) => part));
    for (const [key, sheet] of Object.entries(xl.sheets)) {
      sheet.pivotTables = partsOf(key, /pivotTable\d*\.xml$/i).filter(part => xl.pivotTables[part]);
      for (const part of sheet.pivotTables) xl.pivotTables[part].sheet = key;
    }
    for (const pt of Object.values(xl.pivotTables)) pt.cachePart = cachePartById[pt.cacheId] || null;

    for (const [key, sheet] of Object.entries(xl.sheets)) {
      sheet.tables = partsOf(key, /table\d*\.xml$/i).filter(part => xl.tables[part]);
      for (const part of sheet.tables) xl.tables[part].sheet = key;
    }

    // Each cache definition to the records part it declares, through its OWN
    // rels. Not by matching the number in the filename: the pairing is
    // conventional rather than guaranteed, and the rels state it.
    for (const [part, cache] of Object.entries(xl.pivotCaches)) {
      const rel = (xl.relationships[part] || [])
        .find(r => /pivotCacheRecords\d*\.xml$/i.test(r.target || ''));
      if (!rel) continue;
      const target = normalizePath(part, rel.target);
      if (!xl.pivotRecords[target]) continue;
      cache.recordsPart = target;
      // An <x> cell is an index into its OWN field's shared items, so the
      // column position is what picks the list. A record longer than the field
      // list, or an index the list does not reach, resolves to null rather than
      // to a neighbouring field's value.
      const items = cache.sharedItems;
      xl.pivotRecords[target].rows = xl.pivotRecords[target].rows.map(row =>
        row.map((cell, i) => {
          if (!cell) return null;
          if (!('x' in cell)) return cell.v;
          const list = items[i];
          return list && cell.x < list.length ? list[cell.x] : null;
        }));
    }
    // The sheet each pivot part actually belongs to, now that it is known: a
    // pivot table touched every sheet while it was only reachable as ALL_SHEETS.
    for (const [part, pt] of Object.entries(xl.pivotTables))
      if (pt.sheet && conns[part]) conns[part].sheets = new Set([pt.sheet]);
    for (const [part, tbl] of Object.entries(xl.tables))
      if (tbl.sheet && conns[part]) conns[part].sheets = new Set([tbl.sheet]);

    // A link's URL lives in the sheet's rels, keyed by the r:id the element
    // carries; a `location` link needs no join.
    for (const [key, sheet] of Object.entries(xl.sheets)) {
      if (!sheet.hyperlinks?.length) continue;
      for (const h of sheet.hyperlinks) {
        if (h.rid) h.href = relsOf(key).find(r => r.id === h.rid && r.type === 'hyperlink')?.target || null;
      }
    }

    return { el, connectedPaths, conns, xl };
  }

  // The author's name, off the front of a comment's own text. Excel writes
  // "Name:\n" as the first run; a comment somebody typed without that prefix is
  // left exactly as written, which is why this matches rather than slices.
  function stripAuthorPrefix(text, author) {
    const t = String(text || '');
    if (!author) return t.trim();
    const head = author + ':';
    if (!t.startsWith(head)) return t.trim();
    return t.slice(head.length).replace(/^[\s\r\n]+/, '').trim();
  }

  // A rels target is relative to its owner's directory and may be written with
  // a leading slash or with `../` hops, neither of which a zip entry name has.
  // An address outside the file (http:, mailto:) is null.
  function normalizePath(from, target) {
    const t = String(target || '');
    if (!t || /^[a-z][\w+.-]*:/i.test(t)) return null;
    if (t.startsWith('/')) return t.slice(1);
    const base = from.endsWith('/') ? from : from.slice(0, from.lastIndexOf('/') + 1);
    const out = [];
    for (const seg of (base + t).split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
    return out.join('/');
  }

  // ---- colour -------------------------------------------------------------

  // Excel's legacy indexed palette. Only the first 24 entries and the two
  // sentinels matter in practice: 64 is "automatic" (the window's own text or
  // background colour, so no answer of ours) and 65 is the window background.
  const INDEXED_COLORS = [
    '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff',
    '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff',
    '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#c0c0c0', '#808080',
  ];

  // A tint lightens (positive) or darkens (negative) a theme colour. Excel
  // applies it in HSL luminance; the linear approximation below is within a
  // couple of levels for the shades a workbook actually uses, which are the
  // -0.15 and -0.35 grays every OFM form is banded with.
  function applyTint(hex, tint) {
    if (!hex || !tint) return hex;
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const shift = (c) => tint < 0 ? Math.round(c * (1 + tint)) : Math.round(c + (255 - c) * tint);
    return '#' + ch.map(c => shift(c).toString(16).padStart(2, '0')).join('');
  }

  // A colour spec to '#rrggbb', or null where the file declines to say. Null is
  // not white: a cell with no fill shows whatever is behind it, and painting
  // that white would erase a banded row underneath a merge.
  function resolveColor(spec, theme) {
    if (!spec) return null;
    if (spec.rgb) return hexOf(spec.rgb);
    if (spec.indexed != null) return INDEXED_COLORS[spec.indexed] || null;
    if (spec.theme != null) return applyTint((theme || [])[spec.theme] || null, spec.tint);
    return null;
  }

  // ---- number formats ----------------------------------------------------
  //
  // Excel writes no format code for its built-in ids, so a reader carries them.
  const BUILTIN_NUMFMT = {
    0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
    5: '"$"#,##0_);("$"#,##0)', 6: '"$"#,##0_);[Red]("$"#,##0)',
    7: '"$"#,##0.00_);("$"#,##0.00)', 8: '"$"#,##0.00_);[Red]("$"#,##0.00)',
    9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
    14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
    18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
    22: 'm/d/yy h:mm',
    37: '#,##0_);(#,##0)', 38: '#,##0_);[Red](#,##0)',
    39: '#,##0.00_);(#,##0.00)', 40: '#,##0.00_);[Red](#,##0.00)',
    41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)',
    42: '_("$"* #,##0_);_("$"* (#,##0);_("$"* "-"_);_(@_)',
    43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)',
    44: '_("$"* #,##0.00_);_("$"* (#,##0.00);_("$"* "-"??_);_(@_)',
    45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0',
    49: '@',
  };
  // The built-in currency and accounting ids, which carry a symbol we do not
  // reproduce; naming them as currency is the useful part.
  const BUILTIN_CURRENCY = new Set([5, 6, 7, 8, 37, 38, 39, 40, 41, 42, 43, 44]);

  // A private-use sentinel standing in for literal text while the rest of a code
  // is read. It has to be a character no format code and no value can contain.
  const LIT = '\uE000';

  // A code with its literals taken out, each a LIT and kept in order: quoted
  // text, an escaped character, and a currency symbol in brackets (`[$€-407]`,
  // how Excel writes a chosen currency). Other brackets (colours, conditions,
  // locales), width padding (`_x`) and repeat fill (`*x`) go: a browser has
  // nothing to draw them with. Without this `"day "0` reads as a date on its `d`.
  function bareCode(code) {
    const literals = [];
    let money = false;
    const bare = code.replace(/"([^"]*)"|\\(.)|\[\$([^\]-]*)[^\]]*\]|\[[^\]]*\]|[_*]./g, (_, quoted, escaped, symbol) => {
      const text = quoted ?? escaped ?? symbol;
      if (!text) return '';
      money ||= !!symbol;
      literals.push(text);
      return LIT;
    });
    let i = 0;
    return { code: bare, money, fill: (t) => t.replaceAll(LIT, () => literals[i++]).trim() };
  }

  // What a format code MEANS, which is all a reader needs to decide how to
  // print a value.
  function formatKind(code, numFmtId) {
    if (code == null) return 'general';
    if (code === 'General' || code === '') return 'general';
    if (code === '@') return 'text';
    const id = Number(numFmtId);
    // An elapsed-time code is a duration, not a clock reading, and printing it
    // as a time of day would be wrong rather than merely ugly.
    if (/\[[hms]+\]/i.test(code)) return 'duration';
    const { code: bare, money } = bareCode(code);
    const section = bare.split(';')[0];
    if (/General/i.test(section)) return 'number';
    // `m` or `mm` is month or minute depending on neighbours, so it is never the
    // sole evidence for a date; `s` and `h` are unambiguous, and so is `mmm`.
    const hasDate = /[yd]|mmm/i.test(section);
    const hasTime = /[hs]/i.test(section);
    if (hasDate && hasTime) return 'datetime';
    if (hasDate) return 'date';
    if (hasTime) return 'time';
    if (section.includes('%')) return 'percent';
    if (money || BUILTIN_CURRENCY.has(id) || /[$€£¥]/.test(section)) return 'currency';
    return 'number';
  }

  // The format a cell's `s` resolves to. Returns null for a cell with no style,
  // which is the common case and is not the same as a General style.
  function cellFormat(xl, styleIndex) {
    if (styleIndex == null) return null;
    const numFmtId = xl.cellXfs[Number(styleIndex)];
    if (numFmtId == null) return null;
    const code = xl.numFmts[numFmtId] ?? BUILTIN_NUMFMT[Number(numFmtId)] ?? null;
    return { numFmtId, code, kind: formatKind(code, numFmtId) };
  }

  // An Excel serial to a Date, in UTC.
  //
  // 25569 is the serial for 1970-01-01, so the subtraction lands on the JS
  // epoch directly. The correction below it is the famous one: Excel counts a
  // 1900-02-29 that never existed, deliberately, to stay compatible with Lotus
  // 1-2-3. Serials at or below 59 sit before that phantom day and are one short
  // of the linear count; from 61 the two agree again. Serial 60 IS the phantom
  // day and has no correct answer, so it lands on 1900-02-28.
  function serialToDate(serial, date1904) {
    const n = Number(serial);
    if (!isFinite(n)) return null;
    const shifted = date1904 ? n + 1462 : n;
    const ms = (shifted - 25569) * 86400000;
    // Rounded, since a Date cuts a part of a millisecond and 0:05 would read 0:04.
    return new Date(Math.round(ms) + (!date1904 && n < 60 ? 86400000 : 0));
  }

  const pad = (n, w = 2) => String(n).padStart(w, '0');

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
                  'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];


  // WHICH SECTION OF A CODE APPLIES. A format is up to four sections separated
  // by semicolons: positive, negative, zero, text. Two sections mean the second
  // is for negatives; one means it covers everything. A negative under a code
  // with its own negative section is printed WITHOUT a minus sign, because the
  // section supplies the notation, which is how `(1,234)` accounting columns
  // work and why prefixing a minus there would print `-(1,234)`. A section may
  // carry its own condition instead (`[<=9999999]###-####;(###) ###-####`), and
  // then the first that holds is used, or the first that has none.
  const CONDITION = /\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]/;
  const HOLDS = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b,
    '>=': (a, b) => a >= b, '=': (a, b) => a === b, '<>': (a, b) => a !== b };
  function pickSection(code, n) {
    const parts = String(code).split(';');
    if (parts.some(p => CONDITION.test(p))) {
      const at = parts.find(p => { const c = CONDITION.exec(p); return !c || HOLDS[c[1]](n, Number(c[2])); });
      return { code: at ?? parts[0], signed: n < 0 };
    }
    if (n < 0 && parts.length > 1) return { code: parts[1], signed: false };
    if (n === 0 && parts.length > 2) return { code: parts[2], signed: false };
    return { code: parts[0], signed: n < 0 };
  }

  // A number with no format, as Excel prints it: at most 15 digits, where the
  // file stores 17 (1.1 is stored 1.1000000000000001).
  const general = (n) => String(Number(n.toPrecision(15)))
    .replace(/e([+-])(\d+)$/, (_, sign, digits) => 'E' + sign + digits.padStart(2, '0'));

  // One formatter per shape: making one costs more than a hundred uses of it.
  const formatters = new Map();
  function digits(n, decimals, minInt, grouped) {
    const key = `${decimals}:${minInt}:${grouped}`;
    if (!formatters.has(key)) formatters.set(key, new Intl.NumberFormat('en-US', {
      minimumFractionDigits: decimals, maximumFractionDigits: decimals,
      minimumIntegerDigits: Math.max(minInt, 1), useGrouping: grouped,
    }));
    return formatters.get(key).format(n);
  }

  // One section applied to one number: `0` and `#` digit places, `.` decimals,
  // `,` grouping, `%` (which scales by 100) and the literals bareCode kept. Null
  // for a code it does not draw (scientific, a fraction), so the caller prints
  // the stored number.
  const DIGITS = /[0#?][0#?,]*(\.[0#?]*)?,*|\.[0#?]+,*/g;
  function applyNumberCode(section, value) {
    const { code, fill } = bareCode(section);
    if (/General/i.test(code)) return fill(code.replace(/General/i, general(Math.abs(value))));
    if (/[0#?]E[+-]|[0#?]\s*\/\s*[\d#?]/i.test(code)) return null;

    let n = value;
    if (code.includes('%')) n = n * 100;
    // A comma AFTER the last digit place scales down by a thousand per comma,
    // and is not printed: `#,##0.0,,` shows millions with one decimal. A comma
    // between digit places groups. Both can sit in one code.
    const runs = code.match(DIGITS);
    if (!runs) return fill(code);
    // Places in several runs (`000-00-0000`) fill from the right, across what
    // stands between them; the first place takes the digits left over.
    if (runs.length > 1) {
      if (/[.,]/.test(runs.join(''))) return null;
      const left = [...String(Math.round(Math.abs(n)))];
      const first = code.search(/[0#?]/);
      return fill([...code].map((ch, i) => ({ ch, i })).reverse().map(({ ch, i }) =>
        !/[0#?]/.test(ch) ? ch : i === first ? left.splice(0).join('') || (ch === '0' ? '0' : '')
          : left.pop() ?? (ch === '0' ? '0' : '')).reverse().join(''));
    }
    const mask = runs[0];
    const tail = /,*$/.exec(mask)[0].length;
    const [intMask, decMask = ''] = mask.slice(0, mask.length - tail).split('.');
    const intTail = decMask ? /,*$/.exec(intMask)[0].length : 0;
    const grouped = intMask.slice(0, intMask.length - intTail).includes(',');
    const decimals = decMask.replace(/[^0#?]/g, '').length;
    const minInt = (intMask.replace(/,/g, '').match(/0/g) || []).length;
    if (tail + intTail) n = n / Math.pow(1000, tail + intTail);

    let body = digits(Math.abs(n), decimals, minInt, grouped);
    // `#` before the point means "no digit here if there is nothing to show",
    // which is what makes `#.##` print `.5` rather than `0.5`.
    if (minInt === 0 && Math.abs(n) < 1 && body.startsWith('0')) body = body.slice(1);
    return fill(code.replace(mask, () => body));
  }

  // One section applied to one date. Tokenised first and substituted second,
  // so a replacement's own letters cannot be re-read: replacing `mmm` with
  // `September` and then scanning for `d` would find the `e`, and then the `p`.
  //
  // `m` IS THE ONLY REAL AMBIGUITY IN THE GRAMMAR: month, or minute. Excel
  // reads it as minutes when it sits next to an hour or a seconds token, and
  // as a month otherwise. The neighbour that decides it is the previous or
  // next DATE-LETTER token, not the previous character. Reading the character
  // instead is a bug that hides well: in `m/d/yy h:mm` the token before the
  // final `mm` is a colon, so the rule missed the `h` behind it and printed
  // the month, which under a March date drew 12:03 for noon exactly.
  function applyDateCode(section, date) {
    const code = section.replace(/\[[^\]]*\]/g, '');
    const ampm = /AM\/PM|A\/P/i.test(code);
    let h = date.getUTCHours();
    const meridiem = h < 12 ? 'AM' : 'PM';
    if (ampm) h = (h % 12) || 12;

    const token = /AM\/PM|A\/P|yyyy|yy|mmmmm|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|"[^"]*"|\\.|[_*].|\.0+|./gi;
    const parts = [...code.matchAll(token)].map(([t]) => ({ t, low: t.toLowerCase() }));
    const isLetter = (p) => /^(yy|yyyy|m{1,5}|d{1,4}|hh?|ss?)$/.test(p.low);
    const neighbour = (i, step) => {
      for (let j = i + step; j >= 0 && j < parts.length; j += step) {
        if (isLetter(parts[j])) return parts[j].low;
      }
      return '';
    };

    let out = '';
    parts.forEach((p, i) => {
      const { t, low } = p;
      if (t.startsWith('"')) { out += t.slice(1, -1); return; }
      if (t.startsWith('\\')) { out += t.slice(1); return; }
      if (/^[_*]./.test(t)) return;
      if (/^\.0/.test(t)) { out += '.' + pad(date.getUTCMilliseconds(), 3).slice(0, t.length - 1); return; }
      if (low === 'am/pm') { out += meridiem; return; }
      if (low === 'a/p') { out += meridiem[0]; return; }
      if (low === 'yyyy') { out += date.getUTCFullYear(); return; }
      if (low === 'yy') { out += pad(date.getUTCFullYear() % 100); return; }
      if (low === 'dddd') { out += DAYS[date.getUTCDay()]; return; }
      if (low === 'ddd') { out += DAYS[date.getUTCDay()].slice(0, 3); return; }
      if (low === 'dd') { out += pad(date.getUTCDate()); return; }
      if (low === 'd') { out += date.getUTCDate(); return; }
      if (low === 'hh') { out += pad(h); return; }
      if (low === 'h') { out += h; return; }
      if (low === 'ss') { out += pad(date.getUTCSeconds()); return; }
      if (low === 's') { out += date.getUTCSeconds(); return; }
      if (low === 'mmmmm') { out += MONTHS[date.getUTCMonth()][0]; return; }
      if (low === 'mmmm') { out += MONTHS[date.getUTCMonth()]; return; }
      if (low === 'mmm') { out += MONTHS[date.getUTCMonth()].slice(0, 3); return; }
      if (low === 'mm' || low === 'm') {
        const before = neighbour(i, -1), after = neighbour(i, 1);
        const minutes = before === 'h' || before === 'hh' || after === 's' || after === 'ss';
        const v = minutes ? date.getUTCMinutes() : date.getUTCMonth() + 1;
        out += low === 'mm' ? pad(v) : v;
        return;
      }
      out += t;
    });
    return out.trim();
  }

  // A cell's value printed the way its format says to read it. What the code
  // above does not draw prints as the plain number, not as an approximation.
  //
  // A ROUNDED VALUE IS WHAT EXCEL DRAWS AND IS NOT THE WHOLE TRUTH. `0%` on
  // 0.125 is `13%` here, as it is in the workbook. Callers that need the stored
  // value have it: it is the `raw` passed in, and the sheet renderer carries it
  // as each cell's tooltip for exactly this reason.
  function formatValue(raw, format, date1904) {
    const kind = format?.kind;
    if (raw === '' || raw == null) return '';
    if (!kind || kind === 'general' || kind === 'text') return String(raw);
    const n = Number(raw);
    if (!isFinite(n)) return String(raw);

    if (kind === 'duration') {
      const total = Math.round(Math.abs(n) * 86400);
      const sign = n < 0 ? '-' : '';
      return `${sign}${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
    }

    const code = format?.code;
    if (kind === 'date' || kind === 'time' || kind === 'datetime') {
      const d = serialToDate(n, date1904);
      if (!d || isNaN(d)) return String(raw);
      if (code) {
        const drawn = applyDateCode(pickSection(code, n).code, d);
        if (drawn) return drawn;
      }
      // No code to follow, so ISO, which is unambiguous where a guess is not.
      const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
      const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
      return kind === 'date' ? date : kind === 'time' ? time : `${date} ${time}`;
    }

    if (!code) return String(raw);
    const section = pickSection(code, n);
    const drawn = applyNumberCode(section.code, n);
    if (!drawn) return general(n);
    return (section.signed && !drawn.startsWith('-') ? '-' : '') + drawn;
  }

  // A cell as Excel shows it: its type decides first (a text cell is never read
  // as a number, a logical one is TRUE or FALSE), then its format.
  function cellText(raw, type, format, date1904) {
    if (raw === '' || raw == null) return '';
    if (type === 'b') return /^(1|true)$/i.test(raw) ? 'TRUE' : 'FALSE';
    if (type === 's' || type === 'str' || type === 'inlineStr' || type === 'e') return String(raw);
    if (!format || format.kind === 'general') return isFinite(Number(raw)) && String(raw).trim() ? general(Number(raw)) : String(raw);
    return formatValue(raw, format, date1904);
  }

  // Reconstruct one sheet's rows (xl.sheets[name] from an analyze() result)
  // into row objects keyed by column letter: { Row, A, B, C, ... }. Sparse
  // rows/columns are honored (gaps left absent), not compacted.
  //
  // Pass the analyze() result's `xl` as the second argument to get values read
  // through their number format: dates as ISO rather than as five-digit
  // serials. Omitting it keeps the raw behaviour, which is what every existing
  // caller wants and what a structural inspection should show.
  function sheetRows(sheet, xl) {
    return (sheet.rows || []).map(({ row, cells, styles, types }) => {
      const obj = { Row: row };
      for (const [idx, v] of Object.entries(cells)) {
        obj[colLetter(Number(idx))] = xl
          ? cellText(v, types?.[idx], cellFormat(xl, styles?.[idx]), xl.date1904)
          : v;
      }
      return obj;
    });
  }

  // ---- layout: a sheet as a page ------------------------------------------
  //
  // sheetRows() answers "what values are in this sheet", which is the right
  // question for a data grid and the wrong one for a form. sheetLayout()
  // answers "what does this sheet LOOK like": every cell in its own place,
  // merges resolved to spans, columns at the widths the author set, rows at
  // their heights, and a style index per cell for the caller to paint with.
  //
  // Still no DOM and no CSS. The caller turns a style record into whatever it
  // draws with, which is what keeps this kit testable in node and reusable by
  // anything that is not the viewer.

  // COLUMN PROFILING: what each column of a sheet actually holds. Neither the
  // value grid nor the structure views answer it, and it is the first question
  // anyone asks of a data table. The browser counterpart to wps's
  // Get-ColumnRole and Format-DistinctPreview, which is the one capability the
  // crosswalk recorded as present in PowerShell and absent here.
  //
  // KIND IS DECIDED BY MAJORITY of the non-empty cells, not by the first one. A
  // numeric column with a "Total" label in its last row is a number column with
  // a label in it, and reading row 200 as the answer is the failure this guards
  // against. `mixed` is reported only when no kind holds a majority.
  //
  // A column is addressed by its zero-based index, the same as sheet.rows'
  // cells, with the A1 letter beside it for a reader.
  function profileColumns(sheet, xl, opts) {
    const cfg = opts || {};
    const headerRow = cfg.headerRow === undefined ? 1 : cfg.headerRow;
    const keep = cfg.distinct === undefined ? 12 : cfg.distinct;
    const all = sheet.rows || [];
    const header = headerRow == null ? null : all.find(r => r.row === headerRow);
    const body = headerRow == null ? all : all.filter(r => r.row !== headerRow);
    const scanned = cfg.maxRows ? body.slice(0, cfg.maxRows) : body;

    // Every column any scanned row writes to, plus any the header names: a
    // column whose values are all blank is still a column if it has a heading.
    const cols = new Set();
    for (const r of [...scanned, ...(header ? [header] : [])])
      for (const k of Object.keys(r.cells || {})) cols.add(Number(k));

    const cellKind = (raw, t, style) => {
      if (t === 's' || t === 'inlineStr' || t === 'str') return 'text';
      if (t === 'b') return 'boolean';
      if (t === 'e') return 'error';
      const kind = cellFormat(xl, style)?.kind;
      if (kind === 'date' || kind === 'datetime' || kind === 'time') return 'date';
      // An unstyled cell with no `t` is a number in OOXML, but a hand-built
      // part and a text-typed column both reach here, so the value decides.
      return isFinite(Number(raw)) && String(raw).trim() !== '' ? 'number' : 'text';
    };

    return [...cols].sort((a, b) => a - b).map(idx => {
      const counts = new Map();          // value -> times seen
      const kinds = new Map();           // kind -> times seen
      let filled = 0, computed = 0, min = null, max = null;
      for (const r of scanned) {
        const raw = r.cells?.[idx];
        if (raw === undefined || raw === null || String(raw).trim() === '') continue;
        filled++;
        if (r.formulas?.[idx]) computed++;
        const value = String(raw);
        counts.set(value, (counts.get(value) || 0) + 1);
        const kind = cellKind(raw, r.types?.[idx], r.styles?.[idx]);
        kinds.set(kind, (kinds.get(kind) || 0) + 1);
        const n = Number(raw);
        if (kind === 'number' && isFinite(n)) {
          min = min === null ? n : Math.min(min, n);
          max = max === null ? n : Math.max(max, n);
        }
      }
      const ranked = [...kinds.entries()].sort((a, b) => b[1] - a[1]);
      const top = ranked[0];
      const kind = !top ? 'empty' : top[1] * 2 > filled ? top[0] : 'mixed';
      // The ROLE a column plays, which is a different question from what type
      // its cells are: an id column and a code column are both text. The
      // ladder and its names are Get-ColumnRole's from wps's ExcelCom.ps1, so
      // the two routes report a column the same way and a reader moving
      // between them is not learning a second vocabulary.
      const role =
        !filled ? 'Empty'
        : counts.size === 1 ? 'Constant'
        : counts.size === filled && filled === scanned.length ? 'Key'
        : kind === 'number' ? 'Measure'
        : kind === 'text' && counts.size <= (cfg.categorical === undefined ? 25 : cfg.categorical) ? 'Categorical'
        : 'Plain';
      return {
        col: idx,
        letter: colLetter(idx),
        header: header ? String(header.cells?.[idx] ?? '') : '',
        rows: scanned.length,
        filled,
        blank: scanned.length - filled,
        // A column every one of whose values was computed is a derived column,
        // and that is a different thing from data somebody entered.
        computed,
        distinct: counts.size,
        kind,
        role,
        kinds: Object.fromEntries(ranked),
        min, max,
        // Most common first, so a coded column shows its codes and a free-text
        // column shows that its values barely repeat.
        top: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, keep).map(([value, count]) => ({ value, count })),
      };
    });
  }

  // The profile as a table's rows, the same in the Structure view and in an
  // extract.
  function profileRows(sheet, xl, headerRow = 1) {
    return profileColumns(sheet, xl, { headerRow: headerRow || null }).map(c => ({
      Column: c.letter,
      Header: c.header,
      Role: c.role,
      Kind: c.kind,
      Filled: c.filled,
      Blank: c.blank,
      Computed: c.computed,
      Distinct: c.distinct,
      Min: c.min ?? '',
      Max: c.max ?? '',
      'Most common': c.top.slice(0, 4).map(t => `${t.value} (${t.count})`).join(', '),
    }));
  }

  // Excel's column width is measured in characters of the default font. This is
  // the documented conversion for an 11pt Calibri "0" glyph of 7 pixels, plus the
  // 5px of cell padding Excel adds: approximate, since a browser does not lay
  // out Calibri at Excel's metrics, and much closer than fitting to content.
  const widthToPx = (chars) => Math.round(chars * 7) + 5;
  const heightToPx = (points) => Math.round(points * 4 / 3);

  const DEFAULT_COL_WIDTH = 8.43;

  // A cell's resolved appearance: the four style records its `s` names, joined
  // and flattened. Returns null for a cell with no style at all, which is the
  // common case and is cheaper than a record of nulls.
  function cellStyle(xl, styleIndex) {
    if (styleIndex == null || styleIndex === '') return null;
    const xf = xl.xfs?.[Number(styleIndex)];
    if (!xf) return null;
    const font = xl.fonts?.[xf.fontId] || null;
    const border = xl.borders?.[xf.borderId] || null;
    return {
      bold: !!font?.bold, italic: !!font?.italic, underline: !!font?.underline,
      strike: !!font?.strike,
      size: font?.size ?? 11, color: font?.color || null, fontName: font?.name || null,
      fill: xl.fills?.[xf.fillId] || null,
      border: border && (border.top || border.right || border.bottom || border.left) ? border : null,
      align: xf.align || null, valign: xf.valign || null,
      wrap: !!xf.wrap, shrink: !!xf.shrink, indent: xf.indent || 0,
      format: cellFormat(xl, styleIndex),
    };
  }

  // ---- conditional formats ------------------------------------------------
  //
  // WHAT IS EVALUATED AND WHAT IS NOT, because the split is the honest part.
  // A `cellIs` rule compares the cell to constants and a text rule matches a
  // literal, so both are decidable from the cell alone. An `expression` rule is
  // a formula, and evaluating one means a formula engine: cell references,
  // relative-address rewriting per cell of the range, and Excel's function
  // library. Those are SKIPPED and counted, never guessed, since a rule applied
  // wrongly is worse than a rule not applied. Across the OFM workbooks the
  // split is 6 decidable rules to 29 expressions, so a caller that cares can
  // read `cfSkipped` off the layout and say so.

  const asNumber = (formula) => {
    const t = String(formula ?? '').trim().replace(/^=/, '');
    // A quoted string, a reference or a call is not a constant this can use.
    if (!/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return null;
    return Number(t);
  };
  const asText = (formula) => {
    const t = String(formula ?? '').trim().replace(/^=/, '');
    const m = /^"(.*)"$/s.exec(t);
    return m ? m[1] : null;
  };

  const CF_COMPARE = {
    equal: (a, b) => a === b, notEqual: (a, b) => a !== b,
    greaterThan: (a, b) => a > b, greaterThanOrEqual: (a, b) => a >= b,
    lessThan: (a, b) => a < b, lessThanOrEqual: (a, b) => a <= b,
  };

  // Does this rule fire on this cell? `null` means the rule is one this kit
  // does not decide, which the caller counts rather than treats as false.
  function cfApplies(rule, cell) {
    const text = String(cell?.text ?? '');
    // Excel compares text without regard to case.
    const low = text.toLowerCase(), want = String(rule.text || '').toLowerCase();
    // `raw` carries the stored value only where the DRAWN one differs from it,
    // so a plain number has none and its own text is the stored value. Reading
    // `raw` alone made every unformatted cell look non-numeric, and a numeric
    // rule then declined to decide on exactly the cells it was written for.
    const raw = cell?.raw ?? text;
    switch (rule.type) {
      case 'containsBlanks': return text === '';
      case 'notContainsBlanks': return text !== '';
      case 'containsText': return !!want && low.includes(want);
      case 'notContainsText': return !want || !low.includes(want);
      case 'beginsWith': return !!want && low.startsWith(want);
      case 'endsWith': return !!want && low.endsWith(want);
      case 'cellIs': {
        const value = Number(raw);
        const numeric = raw !== '' && isFinite(value);
        if (rule.operator === 'between' || rule.operator === 'notBetween') {
          const lo = asNumber(rule.formulas[0]), hi = asNumber(rule.formulas[1]);
          if (lo == null || hi == null) return null;
          if (!numeric) return false;
          const within = value >= Math.min(lo, hi) && value <= Math.max(lo, hi);
          return rule.operator === 'between' ? within : !within;
        }
        const compare = CF_COMPARE[rule.operator];
        if (!compare) return null;
        const n = asNumber(rule.formulas[0]);
        if (n != null) return numeric && compare(value, n);
        const s = asText(rule.formulas[0]);
        return s != null ? compare(low, s.toLowerCase()) : null;
      }
      default: return null;   // expression, colorScale, dataBar, iconSet, top10…
    }
  }

  // A dxf as the same record shape cellStyle returns, so one renderer path
  // paints both. Every field is optional here: a conditional format that only
  // sets a fill must leave the cell's own font alone, so an absent part comes
  // back undefined rather than as a default that would overwrite it.
  function dxfStyle(xl, dxfId) {
    const d = xl?.dxfs?.[Number(dxfId)];
    if (!d) return null;
    const out = {};
    if (d.font) {
      if (d.font.bold) out.bold = true;
      if (d.font.italic) out.italic = true;
      if (d.font.underline) out.underline = true;
      if (d.font.strike) out.strike = true;
      if (d.font.color) out.color = d.font.color;
    }
    if (d.fill) out.fill = d.fill;
    if (d.border && (d.border.top || d.border.right || d.border.bottom || d.border.left)) {
      out.border = d.border;
    }
    return Object.keys(out).length ? out : null;
  }

  // Rows and columns as drawn, capped. The caps are not a nicety: the fee-code
  // reference in home's submittal set is 94,000 value cells, and one element
  // per cell is a page that takes seconds to lay out and megabytes to hold.
  // Past the cap the layout stops and SAYS SO in `truncated`, so the caller can
  // offer the grid rather than quietly showing a third of a sheet.
  // Each drawn cell a hyperlink covers gets `link: { href, location, tooltip }`.
  // A link with neither destination (an unresolved r:id) marks nothing, since
  // a cell drawn as a link that goes nowhere is worse than plain text. Where
  // two links cover one cell the LATER one wins: OFM's DP addendum carries a
  // stale single-cell link under a newer range link on A50, and the newer
  // one's `display` is the text the cell shows.
  function markLinks(out, sheet) {
    const links = (sheet?.hyperlinks || []).filter(h => h.href || h.location).reverse();
    if (!links.length) return;
    for (const row of out) for (const c of row.cells) {
      const h = links.find(h => h.ranges.some(r =>
        row.row >= r.r1 && row.row <= r.r2 && c.col >= r.c1 && c.col <= r.c2));
      if (h) c.link = { href: h.href, location: h.location, tooltip: h.tooltip };
    }
  }

  function sheetLayout(sheet, xl, opts) {
    const maxCells = opts?.maxCells ?? 30000;
    const maxRows = opts?.maxRows ?? 2000;
    const rows = sheet?.rows || [];
    const merges = sheet?.merges || [];

    // The drawn range covers the ANCHORS too, not only the cells. A picture or
    // chart on an otherwise empty sheet is the whole content of that sheet, and
    // stopping at the last row that holds a value drops it.
    // Loops, not Math.max(...spread): a call takes only so many arguments, and
    // a sheet can hold more cells than that (DOH's FNCal, 84,360 formulas on one
    // sheet, threw RangeError here).
    const anchored = [...(sheet?.drawings || []), ...(sheet?.images || [])];
    let lastRow = 0, lastCol = -1;
    for (const r of rows) {
      if (r.row > lastRow) lastRow = r.row;
      for (const k of Object.keys(r.cells)) if (+k > lastCol) lastCol = +k;
    }
    for (const m of merges) if (m.c2 > lastCol) lastCol = m.c2;
    for (const a of anchored) {
      lastRow = Math.max(lastRow, (a.to?.row ?? a.from.row) + 1);
      lastCol = Math.max(lastCol, a.to?.col ?? a.from.col);
    }
    if (lastRow < 1 || lastCol < 0) {
      return { cols: [], rows: [], maxCol: -1, freeze: null, truncated: null,
               images: [], drawings: [], cfSkipped: 0, empty: true };
    }

    // Merge anchors carry the span; every other cell the merge covers is
    // skipped, since a covered cell in an .xlsx still exists and still carries
    // a style, and emitting it would push the row one column right per merge.
    const anchors = new Map();
    const covered = new Set();
    for (const m of merges) {
      anchors.set(`${m.r1}:${m.c1}`, { cols: m.c2 - m.c1 + 1, rows: m.r2 - m.r1 + 1 });
      for (let r = m.r1; r <= m.r2; r++) {
        for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(`${r}:${c}`);
      }
    }

    // A cell the file never wrote takes its row's format, else its column's,
    // as Excel paints it. A cell with a <c> keeps its own `s`, absent or not.
    const colStyle = (i) => (sheet.cols || []).find(c => i + 1 >= c.min && i + 1 <= c.max)?.style ?? null;
    const colWidth = (i) => {
      const spec = (sheet.cols || []).find(c => i + 1 >= c.min && i + 1 <= c.max);
      if (spec?.hidden) return 0;
      return widthToPx(spec?.width ?? sheet.defaultColWidth ?? DEFAULT_COL_WIDTH);
    };
    // TEXT THAT RUNS PAST THE LAST COLUMN takes more columns with it. Excel
    // draws past the used range, so a title in the last used column spills
    // into blank columns and the row format paints them; a drawing that stops
    // at the used range cut the OSA letter banner at column B. Needs a caller
    // that can measure text (`opts.textWidth(text, styleIndex)`), and adds at
    // most 40 columns.
    if (opts?.textWidth) {
      let reach = lastCol;
      for (const r of rows) {
        if (r.row > maxRows) break;
        let c = -1;
        for (const k of Object.keys(r.cells)) if (r.cells[k] !== '' && r.cells[k] != null && +k > c) c = +k;
        if (c < 0 || anchors.has(`${r.row}:${c}`) || covered.has(`${r.row}:${c}`)) continue;
        const t = r.types?.[c];
        const raw = r.cells[c];
        if (!(t === 's' || t === 'str' || t === 'inlineStr') && isFinite(Number(raw))) continue;
        const st = cellStyle(xl, r.styles?.[c]);
        if (st?.wrap || st?.shrink || ['right', 'center', 'centerContinuous', 'distributed'].includes(st?.align)) continue;
        const text = cellText(raw, t, cellFormat(xl, r.styles?.[c] ?? null), xl?.date1904);
        const need = opts.textWidth(text, r.styles?.[c] ?? null) + 6;
        let have = 0;
        for (let k = c; k <= lastCol; k++) have += colWidth(k);
        let end = lastCol;
        while (have < need && end < lastCol + 40) { end++; have += colWidth(end); }
        if (end > reach) reach = end;
      }
      lastCol = reach;
    }
    const cols = Array.from({ length: lastCol + 1 }, (_, i) => ({ index: i, width: colWidth(i) }));

    const byRow = new Map(rows.map(r => [r.row, r]));
    const out = [];
    let cells = 0, truncated = null;
    for (let n = 1; n <= lastRow; n++) {
      if (out.length >= maxRows || cells >= maxCells) {
        truncated = { fromRow: n, lastRow, reason: out.length >= maxRows ? 'rows' : 'cells' };
        break;
      }
      const row = byRow.get(n);
      // A row the file never wrote is still a row on screen, and skipping it
      // would slide every row number below it out of line with the gutter.
      // A hidden row is dropped, except inside a row group: there it is a
      // folded detail row, kept and marked so a renderer can unfold it.
      if (row?.hidden && !row.level) continue;
      const emitted = [];
      for (let c = 0; c <= lastCol; c++) {
        if (covered.has(`${n}:${c}`)) continue;
        const raw = row?.cells?.[c];
        const written = row?.cells && Object.hasOwn(row.cells, c);
        const styleIndex = written ? (row.styles?.[c] ?? null) : (row?.style ?? colStyle(c));
        const type = row?.types?.[c] ?? null;
        const format = cellFormat(xl, styleIndex);
        const text = cellText(raw, type, format, xl?.date1904);
        // Excel's General alignment: numbers right, everything else left. A
        // cell explicitly formatted as text is a string however it is stored,
        // which is what the `t="@"` codes on account numbers and fund codes
        // are for.
        const stringy = type === 's' || type === 'str' || type === 'inlineStr' ||
                        type === 'b' || type === 'e';
        const numeric = !stringy && format?.kind !== 'text' &&
                        raw !== '' && raw != null && isFinite(Number(raw));
        const span = anchors.get(`${n}:${c}`);
        emitted.push({
          col: c, text, numeric, style: styleIndex,
          // The stored value, where the drawn one is a rounded or reformatted
          // version of it. Handed to the reader as a tooltip rather than
          // dropped, because a format can hide a decimal a budget turns on.
          raw: text !== String(raw ?? '') ? String(raw ?? '') : null,
          colSpan: span?.cols ?? 1, rowSpan: span?.rows ?? 1,
        });
        cells++;
      }
      markSpill(emitted, xl, row?.formulas);
      out.push({
        row: n,
        height: heightToPx(row?.height ?? sheet.defaultRowHeight ?? 15),
        cells: emitted,
        level: row?.level || 0,
        hidden: !!row?.hidden,
      });
    }

    const cfSkipped = markConditional(out, sheet);
    markNotes(out, sheet, xl);
    markLinks(out, sheet);
    markTablesAndPivots(out, sheet, xl);
    const drawings = placeDrawings(sheet, xl, out, cols);
    const images = drawings.filter(d => d.kind === 'image');

    return { cols, rows: out, maxCol: lastCol, freeze: sheet.freeze || null,
             truncated, images, drawings, cfSkipped, empty: false,
             outline: rowOutline(out, sheet) };
  }

  // THE ROW GROUPS, as Excel draws them in its left margin. A group at level L
  // is a maximal run of consecutive rows whose level is L or more, so a level-2
  // group always sits inside a level-1 one. Its summary row, which carries the
  // +/- box, is the row just after the run, or just before it where the sheet
  // sets summaryBelow="0". A group is collapsed when every row in it is hidden,
  // which is how Excel saves one; the `collapsed` attribute on the summary row
  // is advisory and openpyxl does not write it. Null when the sheet has none.
  function rowOutline(rows, sheet) {
    let levels = 0;
    for (const r of rows) if (r.level > levels) levels = r.level;
    if (!levels) return null;
    const summaryBelow = sheet.summaryBelow !== false;
    const groups = [];
    for (let L = 1; L <= levels; L++) {
      let start = -1;
      for (let i = 0; i <= rows.length; i++) {
        const inRun = i < rows.length && rows[i].level >= L &&
          (start < 0 || rows[i].row === rows[i - 1].row + 1);
        if (inRun && start < 0) { start = i; continue; }
        if (inRun) continue;
        if (start >= 0) {
          const run = rows.slice(start, i);
          const r1 = run[0].row, r2 = run[run.length - 1].row;
          groups.push({ level: L, r1, r2, summary: summaryBelow ? r2 + 1 : r1 - 1,
                        collapsed: run.every(r => r.hidden) });
          start = i < rows.length && rows[i].level >= L ? i : -1;
        }
      }
    }
    return { levels, summaryBelow, groups };
  }

  // Each cell's winning conditional rule, as a dxf index on `cell.cf`. Returns
  // how many RULES could not be decided, which is the number a caller needs to
  // say honestly that this is not the whole of what Excel would paint. Rules,
  // not checks: one expression rule over a 500-cell range is one thing this
  // kit does not do, and counting it 500 times would report a gap five hundred
  // times its size.
  //
  // Priority is ASCENDING in OOXML, so rule 1 outranks rule 2, and the first
  // rule that fires and names a format wins. `stopIfTrue` is honoured for the
  // same reason it exists, though with one format per cell it only matters for
  // a rule that fires and carries no dxf.
  function markConditional(rows, sheet) {
    const formats = (sheet.conditionalFormats || []).slice()
      .sort((a, b) => a.priority - b.priority);
    if (!formats.length) return 0;
    const undecided = new Set();
    for (const row of rows) {
      for (const cell of row.cells) {
        cell.cf = null;
        for (const rule of formats) {
          if (!inRange(rule.ranges, row.row, cell.col)) continue;
          const fires = cfApplies(rule, cell);
          if (fires === null) { undecided.add(rule); continue; }
          if (!fires) continue;
          if (rule.dxfId != null) { cell.cf = rule.dxfId; break; }
          if (rule.stopIfTrue) break;
        }
      }
    }
    return undecided.size;
  }

  // EVERYTHING SAID ABOUT A CELL THAT IS NOT ITS VALUE, in one place. Three
  // sources, and a reader has no reason to care which is which: Excel's input
  // message, the choices a list validation allows, and a comment somebody left.
  // Attached as `cell.note`, which a renderer shows however it likes; nothing
  // here decides that.
  //
  // `kind` is the strongest thing the cell carries, for a renderer choosing one
  // marker: a comment outranks a choice list, which outranks an instruction.
  // The text of all three is kept either way.
  function markNotes(rows, sheet, xl) {
    const rules = sheet.validations || [];
    const comments = new Map((sheet.comments || []).map(c => [c.ref, c]));
    if (!rules.length && !comments.size) return;
    const lists = new Map();   // formula -> resolved options, resolved once
    for (const row of rows) {
      for (const cell of row.cells) {
        const hit = rules.find(v => inRange(v.ranges, row.row, cell.col));
        const comment = comments.get(colLetter(cell.col) + row.row) || null;
        let options = null;
        if (hit?.type === 'list' && hit.formula1) {
          if (!lists.has(hit.formula1)) lists.set(hit.formula1, listOptions(hit.formula1, sheet, xl));
          options = lists.get(hit.formula1);
        }
        const title = hit?.promptTitle || '';
        const prompt = hit?.prompt || '';
        if (!comment && !title && !prompt && !options?.length) continue;
        cell.note = {
          kind: comment ? 'comment' : options?.length ? 'list' : 'instruction',
          title, prompt, options: options || null,
          comment: comment ? { author: comment.author, text: comment.text } : null,
        };
      }
    }
  }

  // What a list validation allows: an inline `"a,b,c"`, or the cells a range
  // or a defined name stands for, on this sheet or another. A formula returns
  // null rather than a guess, and the cell then carries only its prompt.
  function listOptions(formula, sheet, xl) {
    const f = String(formula).trim().replace(/^=/, '');
    const inline = /^"(.*)"$/s.exec(f);
    if (inline) return inline[1].split(',').map(s => s.trim()).filter(Boolean);

    const text = String(namedBy(xl?.definedNames, f, sheet.index)?.reference ?? f).trim().replace(/^=/, '');
    const [ref, more] = cellRefs(text);
    if (!ref || more || ref.external || ref.text !== text) return null;
    const target = ref.sheet ? Object.values(xl?.sheets || {}).find(s => s.name === ref.sheet) : sheet;
    const out = [];
    for (const row of target?.rows || []) {
      if (row.row < ref.r1 || row.row > ref.r2) continue;
      for (const [c, v] of Object.entries(row.cells || {})) {
        if (c >= ref.c1 && c <= ref.c2 && v !== '') out.push(String(v));
      }
    }
    return out.length ? out : null;
  }

  // Regional marking for native Excel Tables (ListObjects) and PivotTables.
  // Neither writes visual theme styles into cell formatting (cellXfs), so
  // this labels structural roles (headers, striping, subtotals, grand totals,
  // filter carets, and hierarchy parent toggles) from the table bounding boxes.
  function markTablesAndPivots(rows, sheet, xl) {
    if (!xl) return;

    // 1. Tables (ListObjects / QueryTables)
    const tables = (sheet.tables || []).map(p => xl.tables?.[p]).filter(Boolean);
    for (const tbl of tables) {
      const rng = parseRange(tbl.ref);
      if (!rng) continue;
      const hrc = tbl.headerRowCount != null ? tbl.headerRowCount : 1;
      const trc = tbl.totalsRowCount != null ? tbl.totalsRowCount : 0;
      const dataStart = rng.r1 + hrc;
      const dataEnd = rng.r2 - trc;
      const showStripes = tbl.styleInfo ? tbl.styleInfo.showRowStripes : true;

      for (const r of rows) {
        if (r.row < rng.r1 || r.row > rng.r2) continue;
        const isHeader = r.row < dataStart;
        const isTotal = trc > 0 && r.row > dataEnd;
        const isData = !isHeader && !isTotal;
        const isStripe = isData && showStripes && ((r.row - dataStart) % 2 === 1);

        for (const cell of r.cells) {
          if (cell.col < rng.c1 || cell.col > rng.c2) continue;
          if (isHeader) {
            cell.tableRole = 'tbl-hdr';
            // Excel draws the dropdown only where the table keeps its filter.
            if (tbl.autoFilter) cell.hasFilter = true;
          } else if (isTotal) {
            cell.tableRole = 'tbl-total';
          } else if (isStripe) {
            cell.tableRole = 'tbl-stripe';
          } else {
            cell.tableRole = 'tbl-data';
          }
        }
      }
    }

    // 2. Pivot Tables
    const pivots = (sheet.pivotTables || []).map(p => xl.pivotTables?.[p]).filter(Boolean);
    for (const pt of pivots) {
      const rng = parseRange(pt.ref);
      if (!rng) continue;
      const fdr = pt.firstDataRow != null ? pt.firstDataRow : 1;
      const dataStartRow = rng.r1 + fdr;
      const fdc = pt.firstDataCol != null ? pt.firstDataCol : 1;
      const dataStartCol = rng.c1 + fdc;

      for (const r of rows) {
        if (r.row < rng.r1 || r.row > rng.r2) continue;
        const isHeaderRow = r.row < dataStartRow;
        const isGrandTotal = pt.rowGrandTotals && r.row === rng.r2;

        let isSubtotal = false;
        if (!isHeaderRow && !isGrandTotal) {
          for (const c of r.cells) {
            if (c.col >= rng.c1 && c.col < dataStartCol) {
              const txt = (c.text || '').trim();
              if (txt && /total$/i.test(txt) && !/grand total$/i.test(txt)) {
                isSubtotal = true;
                break;
              }
            }
          }
        }

        for (const cell of r.cells) {
          if (cell.col < rng.c1 || cell.col > rng.c2) continue;
          if (isHeaderRow) {
            cell.pvtRole = 'pvt-hdr';
            // The dropdown sits on the field buttons only: the row-label
            // headers just above the data, and the column-label header on the
            // top row. Item captions such as FY2028 carry none.
            if (cell.text && ((r.row === dataStartRow - 1 && cell.col < dataStartCol) ||
                (pt.colFields > 0 && r.row === rng.r1 && cell.col === dataStartCol))) cell.hasFilter = true;
          } else if (isGrandTotal) {
            cell.pvtRole = 'pvt-grandtotal';
          } else if (isSubtotal) {
            cell.pvtRole = 'pvt-subtotal';
          } else if (cell.col < dataStartCol) {
            cell.pvtRole = 'pvt-row-hdr';
            // A collapse box means an item has children, so only a pivot with
            // more than one row field draws one.
            if (pt.rowFields > 1 && cell.text && !cell.text.includes('Total') && cell.col === rng.c1) {
              cell.hasHierarchyToggle = true;
            }
          } else {
            cell.pvtRole = 'pvt-data';
          }
        }
      }
    }
  }


  // A CELL'S FORMULA AS TEXT, for a reader rather than for an engine. `row` is
  // one of sheet.rows and `col` its zero-based column. A shared-formula
  // follower stores no text of its own, only the index of the master it was
  // filled from, so it reads '=[fill N] <master text>': the master's text,
  // marked as not being this cell's own, since the references in it are the
  // master's and Excel shifts them per cell. A computed cell whose text the
  // file did not store at all reads a bare '='. Same shape as the `cells`
  // extract in kits/xlsx-extract.js, which writes it the same way.
  function formulaText(sheet, row, col) {
    const f = row?.formulas?.[col];
    if (typeof f === 'string') return '=' + f;
    if (f !== true) return '';
    const si = row?.shared?.[col];
    return si != null ? `=[fill ${si}] ${sheet?.sharedFormulas?.[si] ?? ''}`.trimEnd() : '=';
  }

  // A CELL'S OWN FORMULA, as Excel would show it in the cell: '=' and the
  // text, '' for an entered cell, null for a computed cell whose formula the
  // file does not let us say. Unlike formulaText, a shared-formula follower
  // gets its OWN formula: the master's text with every relative reference
  // moved by the follower's offset from the master, which is exactly what
  // Excel does when it fills a formula down or across. An absolute part ($)
  // stays put. This is the text a paste into Excel enters as a formula.
  //
  // The master is the one cell of the group that stores the text; found once
  // per sheet and kept beside it.
  const masters = new WeakMap();
  function formulaFor(sheet, row, col) {
    const f = row?.formulas?.[col];
    if (typeof f === 'string') return '=' + f;
    if (f !== true) return '';
    const si = row?.shared?.[col];
    const text = si != null ? sheet?.sharedFormulas?.[si] : null;
    if (text == null) return null;
    if (!masters.has(sheet)) {
      const m = {};
      for (const r of sheet.rows || []) {
        for (const [c, ff] of Object.entries(r.formulas || {})) {
          const id = r.shared?.[c];
          if (typeof ff === 'string' && id != null && !m[id]) m[id] = { r: r.row, c: Number(c) };
        }
      }
      masters.set(sheet, m);
    }
    const at = masters.get(sheet)[si];
    if (!at) return null;
    return '=' + shiftRefs(text, row.row - at.r, Number(col) - at.c);
  }

  // Every relative A1 reference in a formula moved by dr rows and dc columns:
  // cells (B3, $B3, B$3), whole columns (F:F) and whole rows (3:5). Text in
  // double quotes is left alone, and so are a sheet name in single quotes, a
  // table's column in brackets, and a word followed by "(" (a function, LOG10 is
  // not a cell), by "!" (a sheet called FY2024) or by "[" (a table called T1).
  // A reference moved off the sheet becomes #REF!, as Excel writes it.
  function shiftRefs(text, dr, dc) {
    if (!dr && !dc) return text;
    const moveCol = (abs, letters) => {
      if (abs) return abs + letters;
      const n = colIndexFromRef(letters) + dc;
      return n < 0 || n > 16383 ? null : colLetter(n);
    };
    const moveRow = (abs, digits) => {
      if (abs) return abs + digits;
      const n = Number(digits) + dr;
      return n < 1 || n > 1048576 ? null : String(n);
    };
    const REF = /"(?:[^"]|"")*"|'(?:[^']|'')*'(?=!)|\[[^\]]*\]|(?<![A-Za-z0-9_.])(?:(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(![])|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![A-Za-z0-9_(])|(\$?)(\d+):(\$?)(\d+)(?![A-Za-z0-9_.(]))/g;
    return text.replace(REF,
      (m, ca, cl, ra, rd, c1a, c1, c2a, c2, r1a, r1, r2a, r2) => {
        if (cl) {
          const c = moveCol(ca, cl), r = moveRow(ra, rd);
          return c == null || r == null ? '#REF!' : c + r;
        }
        if (c1) {
          const a = moveCol(c1a, c1), b = moveCol(c2a, c2);
          return a == null || b == null ? '#REF!' : `${a}:${b}`;
        }
        if (!r1) return m;
        const a = moveRow(r1a, r1), b = moveRow(r2a, r2);
        return a == null || b == null ? '#REF!' : `${a}:${b}`;
      });
  }

  // THE RANGES ONE FORMULA READS, in the order it names them, each once:
  // cells (B3, $B$3), areas (A1:C9), whole columns (F:F) and whole rows (3:5),
  // with any sheet prefix (Ledger!A1, 'Q1 / Q2'!A1:B4, [1]Rates!B2 for another
  // workbook, Jan:Mar!B4 for a 3D reference), and the defined names among
  // `names` (xl.definedNames) resolved to the ranges they stand for. The same
  // A1 grammar shiftRefs moves, plus the prefixes.
  //
  // Each is { text, sheet, external, name, address, r1, c1, r2, c2 }: `text`
  // as the formula writes it, `sheet` null for the formula's own sheet (and
  // the first sheet of a 3D span), `external` the [n] of another workbook or
  // null, `name` the defined name it came through or null, `address` without
  // `$`, rows from 1 and columns from 0. A whole column runs rows 1 to
  // 1048576 and a whole row columns 0 to 16383, Excel's edges.
  //
  // NOT READ: a structured reference (Table1[Col]) names a table's column,
  // whose cells are the table's to say, and an INDIRECT or OFFSET builds an
  // address at run time. A name local to a sheet is taken when `local` is that
  // sheet's index (xl's `index`); otherwise the workbook's own is.
  const MAX_ROW = 1048576, MAX_COL = 16383;
  const CELL_REF = new RegExp(
    // the sheet prefix, quoted or bare, with an optional [n] workbook
    `(?<![\\w.$'!\\]])(?:'((?:[^']|'')+)'!|((?:\\[\\d+\\])?[A-Za-z_\\u00C0-\\uFFFF][\\w.\\u00C0-\\uFFFF]*(?::[A-Za-z_\\u00C0-\\uFFFF][\\w.\\u00C0-\\uFFFF]*)?)!)?` +
    // the area: a cell or two, two columns, or two rows
    `(?<![\\w.$])(\\$?[A-Za-z]{1,3}\\$?\\d+(?::\\$?[A-Za-z]{1,3}\\$?\\d+)?|\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}|\\$?\\d+:\\$?\\d+)` +
    `(?![\\w.(\\[!:$])`, 'g');
  const NAME_WORD = /(?<![\w.$'!\]\\])([A-Za-z_\\][\w.]*)(?![\w.(\[!:])/g;
  // Text that holds no reference, blanked to spaces so positions still line
  // up: string literals and a structured reference's brackets (not [1], which
  // is a workbook).
  const blankLiterals = (text) => {
    let t = String(text || '').replace(/"(?:[^"]|"")*"/g, (m) => '"' + ' '.repeat(m.length - 2) + '"');
    for (let prev = null; prev !== t;) {
      prev = t;
      t = t.replace(/\[(?!\d+\])[^[\]]*\]/g, (m) => ' '.repeat(m.length));
    }
    return t;
  };
  function areaOf(area) {
    const a = area.replace(/\$/g, '').toUpperCase();
    const [x, y = x] = a.split(':');
    const cell = (s) => { const m = /^([A-Z]+)(\d+)$/.exec(s); return m ? { r: +m[2], c: colIndexFromRef(m[1]) } : null; };
    let p = cell(x), q = cell(y);
    if (!p && /^[A-Z]+$/.test(x)) { p = { r: 1, c: colIndexFromRef(x) }; q = { r: MAX_ROW, c: colIndexFromRef(y) }; }
    else if (!p) { p = { r: +x, c: 0 }; q = { r: +y, c: MAX_COL }; }
    if (!p || !q || p.c > MAX_COL || q.c > MAX_COL || p.r < 1 || q.r < 1) return null;
    const r1 = Math.min(p.r, q.r), r2 = Math.max(p.r, q.r), c1 = Math.min(p.c, q.c), c2 = Math.max(p.c, q.c);
    return { address: a.includes(':') ? a : x, r1, c1, r2, c2 };
  }
  // The defined name a word stands for: one local to the sheet, else the
  // workbook's own.
  function namedBy(names, word, local) {
    const pool = (names || []).filter(d => String(d.name).toLowerCase() === word.toLowerCase());
    return pool.find(d => local != null && String(d.sheetId) === String(local))
      || pool.find(d => d.sheetId == null || d.sheetId === 'global');
  }
  function cellRefs(text, { names = [], local = null } = {}) {
    const src = String(text || '').replace(/^=/, '');
    const t = blankLiterals(src);
    const out = [], seen = new Set();
    const push = (ref) => {
      const k = [ref.external, (ref.sheet || '').toLowerCase(), ref.address].join('\u0001');
      if (seen.has(k)) return;
      seen.add(k);
      out.push(ref);
    };
    const hits = [];
    for (const m of t.matchAll(CELL_REF)) {
      const area = areaOf(m[3]);
      if (!area) continue;
      // Followed by `[` in the source: a table named like a cell (T1[Col]).
      if (src[m.index + m[0].length] === '[') continue;
      let sheet = m[1] != null ? m[1].replace(/''/g, "'") : m[2] ?? null, external = null;
      const ext = sheet && /^\[(\d+)\](.*)$/.exec(sheet);
      if (ext) { external = Number(ext[1]); sheet = ext[2] || null; }
      if (sheet && sheet.includes(':') && m[1] == null) sheet = sheet.split(':')[0];
      hits.push({ at: m.index, ref: { text: src.slice(m.index, m.index + m[0].length), sheet, external, name: null, ...area } });
    }
    // A name is a bare word outside every reference just found.
    if (names.length) {
      const covered = t.replace(CELL_REF, (m) => ' '.repeat(m.length));
      for (const m of covered.matchAll(NAME_WORD)) {
        const d = namedBy(names, m[1], local);
        if (!d) continue;
        for (const r of cellRefs(d.reference || '')) {
          hits.push({ at: m.index, ref: { ...r, text: m[1], name: d.name } });
        }
      }
    }
    hits.sort((a, b) => a.at - b.at);
    for (const h of hits) push(h.ref);
    return out;
  }

  // EVERY ANNOTATION IN A WORKBOOK, in one list. Excel shows a comment only on
  // the cell it sits on, one at a time, which is why a sheet full of guidance
  // is read by hovering around it hoping to find them all. This is the other
  // reading: sheet, cell, what kind of note it is, who wrote it, what it says.
  //
  // Built from the sheets rather than from a layout, so it costs nothing to
  // ask before anything is drawn and it does not stop at a draw cap.
  function workbookNotes(xl) {
    const out = [];
    for (const { key, s } of sheetsInOrder(xl)) {
      const name = s.name || key;
      for (const c of s.comments || []) {
        out.push({ sheet: name, cell: c.ref, kind: 'comment',
                   author: c.author || '', title: '', text: c.text || '', options: null });
      }
      // A validation covers a RANGE, and one row per cell of it would bury the
      // list: the fee form's thirteen instructions cover ninety-seven cells.
      // One row per rule, addressed at the range's first cell.
      for (const v of s.validations || []) {
        const options = v.type === 'list' && v.formula1 ? listOptions(v.formula1, s, xl) : null;
        if (!v.prompt && !v.promptTitle && !options?.length) continue;
        const first = v.ranges?.[0];
        out.push({
          sheet: name,
          cell: first ? colLetter(first.c1) + first.r1 : '',
          span: v.ranges?.length
            ? v.ranges.map(r => r.r1 === r.r2 && r.c1 === r.c2
                ? colLetter(r.c1) + r.r1
                : `${colLetter(r.c1)}${r.r1}:${colLetter(r.c2)}${r.r2}`).join(' ')
            : '',
          kind: options?.length ? 'list' : 'instruction',
          author: '', title: v.promptTitle || '', text: v.prompt || '', options: options || null,
        });
      }
    }
    return out;
  }

  // A drawing's place (picture or native chart), expressed as an OFFSET FROM A CELL
  // rather than from the top-left of the sheet. The renderer then positions it
  // inside that cell and never has to know the height of its own header row or the
  // width of its gutter, and an item stays put when a row above it is hidden.
  //
  // A cell covered by a merge is not drawn, so an item anchored inside one is
  // moved to the merge's anchor cell with the difference added to its offset.
  function placeDrawings(sheet, xl, rows, cols) {
    const drawings = sheet.drawings || sheet.images || [];
    if (!drawings.length) return [];
    const drawn = new Set(rows.map(r => r.row));
    const width = (c) => cols[c]?.width || 0;
    const span = (from, to) => { let n = 0; for (let c = from; c < to; c++) n += width(c); return n; };
    const heightBetween = (r1, r2) => rows
      .filter(r => r.row >= r1 && r.row < r2)
      .reduce((a, r) => a + r.height, 0);

    const out = [];
    for (const d of drawings) {
      const isChart = d.kind === 'chart';
      const src = isChart ? null : xl?.media?.[d.part];
      if (!isChart && !src) continue;
      if (!drawn.has(d.from.row + 1)) continue;   // from.row is 0-based
      let row = d.from.row + 1, col = d.from.col;
      let dx = emuToPx(d.from.colOff), dy = emuToPx(d.from.rowOff);

      const cover = (sheet.merges || []).find(m =>
        row >= m.r1 && row <= m.r2 && col >= m.c1 && col <= m.c2);
      if (cover) {
        dx += span(cover.c1, col);
        dy += heightBetween(cover.r1, row);
        row = cover.r1; col = cover.c1;
      }

      let w, h;
      if (d.to) {
        w = span(d.from.col, d.to.col) - emuToPx(d.from.colOff) + emuToPx(d.to.colOff);
        h = heightBetween(d.from.row + 1, d.to.row + 1) - emuToPx(d.from.rowOff) + emuToPx(d.to.rowOff);
      } else if (d.ext) {
        w = emuToPx(d.ext.cx); h = emuToPx(d.ext.cy);
      }
      if (!(w > 0) || !(h > 0)) continue;
      out.push({
        kind: isChart ? 'chart' : 'image',
        row, col, dx, dy, width: w, height: h,
        src,
        chart: d.chart || null,
        name: d.name || '',
      });
    }
    return out;
  }

  // HOW FAR A CELL'S TEXT MAY RUN PAST ITS OWN COLUMN. Excel does not clip a
  // label to its column: text spills across the neighbouring cells for as long
  // as they are empty, which is why a sheet can carry a heading in a nine-
  // character column and still read. Clipping instead is not a small
  // difference. On the OFM prioritization worksheet every section heading sits
  // in an unmerged cell in column B, and clipped they read "The Ag", "Policy
  // R", "Policy A", "Combin".
  //
  // Four conditions, each one a case where Excel does not spill either: a
  // WRAPPED cell grows downward instead, a SHRINK-TO-FIT cell scales its text
  // into its own column, a MERGED cell already has its span, and a NUMBER is
  // never spilled (Excel draws ##### rather than overflow a figure into a
  // column it does not belong to). Nothing else stops a run but a neighbour
  // holding a value or a formula, which is Excel's whole rule. A FILLED
  // neighbour does not: the banded headings on the OFM prioritization
  // worksheet sit in a nine-character column B with the band running to L, and
  // treating the band as a stop clipped every one of them to "Policy R".
  // Table cell backgrounds all paint before any cell's content, so a later
  // cell's fill cannot cover an earlier cell's spilled text.
  function markSpill(cells, xl, formulas) {
    const at = new Map(cells.map((c, i) => [c.col, i]));
    const blank = (col) => {
      const i = at.get(col);
      if (i == null) return false;             // covered by a merge
      const c = cells[i];
      // A formula that returns "" still holds the cell, as in Excel.
      return c.text === '' && c.colSpan === 1 && c.rowSpan === 1 && !formulas?.[col];
    };
    for (const c of cells) {
      c.spillLeft = 0;
      c.spillRight = 0;
      if (!c.text || c.numeric || c.colSpan > 1 || c.rowSpan > 1) continue;
      const st = cellStyle(xl, c.style);
      if (st?.wrap || st?.shrink) continue;
      const align = st?.align || 'left';
      const right = align === 'left' || align === 'general' || align === 'fill' ||
                    align === 'center' || align === 'centerContinuous' || align === 'justify';
      const left = align === 'right' || align === 'center' || align === 'centerContinuous';
      if (right) while (blank(c.col + c.spillRight + 1)) c.spillRight++;
      if (left) while (c.col - c.spillLeft - 1 >= 0 && blank(c.col - c.spillLeft - 1)) c.spillLeft++;
    }
  }

  // ---- views: pure table builders over an analyze() result -----------------

  function pathsView({ el, connectedPaths }) {
    return Object.entries(el).map(([path, data]) => {
      const [file, xmlPath] = path.split('::');
      const features = [
        ...Object.entries(data.attr).map(([a, vs]) => `${a} (${vs.size})`),
        ...(data.text.size ? [`#text (${data.text.size})`] : []),
      ];
      const connected = connectedPaths.has(path);
      return {
        File: file,
        Path: xmlPath,
        Features: features.join(', '),
        Count: data.count,
        Connected: connected ? 'Yes' : 'No',
        'Connection Type': connected ? file.split('/').pop().replace('.xml', '').replace('.rels', '') : '',
      };
    });
  }

  function connectionsView({ xl }) {
    const named = xl.definedNames.map(d => ({ d, on: new Set(cellRefs(d.reference).map(r => r.sheet)) }));
    return sheetsInOrder(xl).map(({ key: name, s }) => {
      // `localSheetId` counts the workbook's sheets from 0; calcChain's `i` is
      // the sheet's own sheetId.
      const namedRanges = named.filter(({ d, on }) =>
        d.sheetId === String(s.index) || (d.sheetId === 'global' && s.name && on.has(s.name))).length;
      const calcChainCells = s.sheetId ? xl.calcChain.filter(c => c.sheetId === s.sheetId).length : 0;
      return {
        Sheet: name,
        // The name a reader would recognize, kept beside the part key rather
        // than replacing it: the part key is what every other view addresses.
        Name: s.name ?? '',
        Order: s.index == null ? '' : s.index + 1,
        Cells: s.cellCount,
        Strings: s.usedStrings.size,
        'String Ids': [...s.usedStrings].join(', '),
        Styles: s.usedStyles.size,
        Formulas: s.formulas,
        'Merged Cells': s.mergedCells,
        Comments: s.comments.length,
        'Named Ranges': namedRanges,
        'Calc Chain': calcChainCells,
        // WHAT IS HERE BUT NOT ON SCREEN. A hidden sheet, row or column is
        // still data, and a reader auditing a workbook is usually looking for
        // exactly this; a value grid cannot show it by construction.
        Visibility: s.visibility ?? '',
        'Hidden Rows': (s.rows || []).filter(r => r.hidden).length,
        'Hidden Cols': hiddenColumnCount(s),
        Pivots: (s.pivotTables || []).length,
      };
    });
  }

  // THE ROWS BEHIND A PIVOT, as objects keyed by the cache's field names, which
  // is the shape sheetRows returns for a worksheet. Takes the cache PART, since
  // several pivot tables may share one cache and the records belong to the
  // cache rather than to any of them.
  //
  // Returns null when that cache declares no records part, which is a real
  // case: a workbook saved with "refresh on open" and no cached data has a
  // definition and nothing behind it.
  function pivotRecords(xl, cachePart, opts) {
    const cache = xl.pivotCaches?.[cachePart];
    if (!cache?.recordsPart) return null;
    const held = xl.pivotRecords[cache.recordsPart];
    if (!held) return null;
    const limit = opts?.limit;
    const rows = (limit ? held.rows.slice(0, limit) : held.rows).map(row =>
      Object.fromEntries(cache.fields.map((name, i) => [name || colLetter(i), row[i] ?? null])));
    return {
      rows,
      fields: cache.fields,
      // `total` is what the part actually contained and `declared` is what the
      // definition claims. The two disagreeing is a fact about the file worth
      // seeing rather than one to reconcile away.
      total: held.total,
      declared: cache.recordCount,
      truncated: held.truncated || (limit != null && held.rows.length > limit),
    };
  }

  // HOW A PIVOT TABLE IS SET UP, in the names a reader knows: what Excel's
  // field list shows (which fields are in the filters, columns, rows and
  // values), with what Excel keeps behind a menu, namely what is filtered out,
  // the sort and how each value is computed. `part` is a key of
  // xl.pivotTables. Every field entry carries `field`, its index in `fields`;
  // the values standing on an axis are the entry `{ values: true }`.
  const PIVOT_BY = { sum: 'Sum', count: 'Count', average: 'Average', max: 'Max', min: 'Min', product: 'Product',
    countNums: 'Count of numbers', stdDev: 'StdDev', stdDevp: 'StdDevp', var: 'Var', varp: 'Varp' };
  const PIVOT_SHOW = { percentOfTotal: '% of grand total', percentOfRow: '% of row total', percentOfCol: '% of column total',
    percentOfParentRow: '% of parent row total', percentOfParentCol: '% of parent column total', percentOfParent: '% of parent total, by',
    percent: '% of', difference: 'difference from', percentDiff: '% difference from', runTotal: 'running total in',
    percentOfRunningTotal: '% running total in', rankAscending: 'rank, smallest first, in', rankDescending: 'rank, largest first, in', index: 'index' };
  const PIVOT_TEST = { Equal: '=', NotEqual: '≠', BeginsWith: 'begins with', NotBeginsWith: 'does not begin with', EndsWith: 'ends with',
    NotEndsWith: 'does not end with', Contains: 'contains', NotContains: 'does not contain', GreaterThan: '>', GreaterThanOrEqual: '≥',
    LessThan: '<', LessThanOrEqual: '≤', Between: 'between', NotBetween: 'not between', OlderThan: 'before', OlderThanOrEqual: 'on or before',
    NewerThan: 'after', NewerThanOrEqual: 'on or after' };
  function pivotSetup(xl, part) {
    const pt = xl?.pivotTables?.[part];
    if (!pt) return null;
    const cache = pt.cachePart ? xl.pivotCaches[pt.cachePart] : null;
    const { rows, columns, filters, values, fields: props, conditions } = pt.setup;
    // A field of the data model is `[Table].[Column].[Column]`: its last part.
    const short = (n) => /^\[.*\]$/.test(n) ? n.slice(1, -1).split('].[').pop() : n;
    const nameOf = (i) => props[i]?.name || short(cache?.fields[i] || '') || `Field ${i + 1}`;
    const say = (v) => v == null || !String(v).trim() ? '(blank)' : v === true ? 'TRUE' : v === false ? 'FALSE'
      : String(v).replace(/^(\d{4}-\d\d-\d\d)T00:00:00$/, '$1');
    const itemName = (i, item) => {
      if (item?.name) return say(item.name);
      const list = cache?.groupItems[i]?.length ? cache.groupItems[i] : cache?.sharedItems[i];
      return item?.x != null && list && item.x < list.length ? say(list[item.x]) : null;
    };
    const valueName = (k) => values[k] ? values[k].name || `${PIVOT_BY[values[k].by] || values[k].by} of ${nameOf(values[k].field)}` : '';
    const condition = (c) => {
      if (/^(count|percent|sum)$/.test(c.type))
        return `${c.bottom ? 'bottom' : 'top'} ${c.one}${c.type === 'percent' ? '%' : ''}${c.by != null ? ` by ${valueName(c.by)}` : ''}`;
      const m = /^(caption|value|date)(\w+)$/.exec(c.type);
      const test = m && PIVOT_TEST[m[2]];
      // The relative dates (thisYear, Q1, M3) are said as words.
      if (!test) return c.type.replace(/^M(\d+)$/, 'month $1').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^q(\d)$/, 'Q$1');
      return [m[1] === 'value' && c.by != null ? valueName(c.by) : '', test, c.one, c.two && 'and ' + c.two].filter(Boolean).join(' ');
    };
    // The items a filter leaves, by name where three or fewer are shown or
    // left out, else as a count. An item gone from the source is not counted.
    const shown = (i) => {
      const items = (props[i]?.items || []).filter(x => x.kind === 'data' && !x.gone);
      const off = items.filter(x => x.hidden), on = items.filter(x => !x.hidden);
      if (!off.length) return '';
      const names = (l) => l.length <= 3 && l.every(x => itemName(i, x) != null) ? l.map(x => itemName(i, x)).join(', ') : null;
      const kept = on.length ? names(on) : null, left = names(off);
      return kept != null && on.length <= off.length ? 'only ' + kept : left != null ? 'without ' + left : `${on.length} of ${items.length} items`;
    };
    const filterOf = (i) => [shown(i), ...conditions.filter(c => c.field === i).map(condition)].filter(Boolean).join('; ');
    // A sort the author set by hand shows only as an order that is neither up
    // nor down. Months and weekdays have an order of their own.
    const sortOf = (i) => {
      const p = props[i];
      if (!p) return '';
      const by = p.sortBy != null ? ` by ${valueName(p.sortBy)}` : '';
      const list = p.items.filter(x => x.kind === 'data' && !x.gone && x.x != null).map(x => itemName(i, x)).filter(n => n != null && n !== '(blank)');
      if (p.sort !== 'manual') {
        const ends = !list.length ? ['', ''] : list.every(n => /^\d{4}-\d\d-\d\d/.test(n)) ? ['oldest', 'newest']
          : list.every(n => isFinite(n)) ? ['smallest', 'largest'] : ['A', 'Z'];
        const down = p.sort === 'descending';
        return (down ? '↓' : '↑') + (by || (ends[0] ? ` ${ends[+down]} to ${ends[+!down]}` : down ? ' descending' : ' ascending'));
      }
      if (cache?.groupItems[i]?.length) return '';
      if (list.length < 3 || list.every(n => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)/i.test(n))) return '';
      const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: list.every(n => n !== '' && isFinite(n)) });
      const way = (d) => list.every((n, k) => !k || cmp(list[k - 1], n) * d <= 0);
      return way(1) || way(-1) ? '' : 'manual order';
    };
    // WHAT EXCEL'S SETTINGS DIALOGS HOLD, as [label, words] pairs, leaving out
    // what is off or does not apply: the last field of an axis heads no group,
    // so it has no subtotal or layout of its own.
    const said = (list) => list.filter(([, v]) => v);
    const renamed = (i) => { const from = short(cache?.fields[i] || ''); return from && from !== nameOf(i) ? from : ''; };
    const plain = (v) => String(v).replace(/T.*$/, '');
    const grouped = (i) => {
      const g = cache?.groups[i];
      if (!g) return '';
      if (!g.by) return 'by hand';
      const by = g.by === 'range' ? `by ${g.every}` : g.by === 'days' && g.every > 1 ? `every ${g.every} days` : 'by ' + g.by.replace(/s$/, '');
      return by + (g.base !== i && cache.fields[g.base] ? ` of ${nameOf(g.base)}` : '') + (g.from && g.to ? `, ${plain(g.from)} → ${plain(g.to)}` : '');
    };
    const form = (p) => !p.outline ? 'tabular' : p.compact ? 'compact' : 'outline';
    const about = (i, axis) => {
      const p = props[i], heads = p && axis && axis.filter(x => x >= 0).at(-1) !== i;
      const span = cache?.spans[i];
      return said([
        ['Source name', renamed(i)],
        ['Formula', cache?.formulas[i]],
        ['Grouped', grouped(i)],
        ['Sort', p && axis ? sortOf(i) : ''],
        ['Filter', conditions.filter(c => c.field === i).map(condition).join('; ')],
        ['Subtotals', !heads ? '' : p.subtotals.length ? p.subtotals.join(', ') : !p.subtotal ? 'none' : axis === rows && p.outline && p.subtotalTop ? 'above each group' : 'below each group'],
        ['Layout', heads && axis === rows ? [form(p), p.repeat && 'labels repeated', p.blank && 'blank row after each'].filter(Boolean).join(', ') : ''],
        ['Empty items', p && axis && p.showAll ? 'shown' : ''],
        // Numbers only: for dates the file's own end is the day after the last.
        ['Range', !cache?.groups[i] && span?.every(v => isFinite(v)) ? span.map(v => Number(v).toLocaleString('en-US')).join(' → ') : ''],
      ]);
    };
    // The items of a field, `on` where the pivot shows them; for a field that
    // is not placed, the values its source holds.
    const itemsOf = (i) => {
      const list = (props[i]?.items || []).filter(x => x.kind === 'data' && !x.gone).map(x => ({ name: itemName(i, x), on: !x.hidden })).filter(x => x.name != null);
      const page = filters.find(f => f.field === i && f.item != null);
      const only = page && itemName(i, props[i]?.items[page.item]);
      return only != null && page ? list.map(x => ({ name: x.name, on: x.name === only }))
        : list.length ? list : (cache?.sharedItems[i] || []).map(v => ({ name: say(v), on: true }));
    };
    // A number format, as a number drawn in it.
    const drawn = (id) => {
      const code = xl.numFmts[id] ?? BUILTIN_NUMFMT[Number(id)];
      return !id || id === '0' || !code ? '' : formatValue(1234.5, { code, numFmtId: id, kind: formatKind(code, id) }, xl.date1904);
    };
    const placed = (i) => i === -2 ? { field: null, name: 'Values', values: true, filter: '', sort: '' }
      : { field: i, name: nameOf(i), filter: filterOf(i), sort: sortOf(i) };
    const out = {
      name: pt.name, sheet: xl.sheets[pt.sheet]?.name || pt.sheet || '', ref: pt.ref,
      rows: rows.map(placed), columns: columns.map(placed),
      filters: filters.map(({ field, item }) => {
        const one = item != null ? itemName(field, props[field]?.items[item]) : null;
        return { field, name: nameOf(field), filter: one != null ? one : filterOf(field) || 'all', sort: '' };
      }),
      values: values.map((v, k) => {
        const by = `${PIVOT_BY[v.by] || v.by} of ${nameOf(v.field)}`, name = valueName(k);
        const show = PIVOT_SHOW[v.showAs] || '';
        const base = v.baseField != null && / (of|from|in|by)$|^% of$/.test(show) ? ' ' + nameOf(v.baseField) : '';
        // The two reserved base items: the item before and the item after.
        const from = !/^(percent|difference|percentDiff)$/.test(v.showAs) ? '' : v.baseItem === 1048828 ? ', the previous item'
          : v.baseItem === 1048829 ? ', the next item' : ((n) => n != null ? ': ' + n : '')(itemName(v.baseField, props[v.baseField]?.items[v.baseItem]));
        const how = show ? show + base + from : '';
        return { about: said([['Source field', nameOf(v.field)], ['Summary', PIVOT_BY[v.by] || v.by], ['Shown as', how], ['Formula', cache?.formulas[v.field]], ['Format', drawn(v.numFmtId)]]),
          field: v.field, name, by: name.trim().toLowerCase() === by.toLowerCase() ? '' : by, formula: cache?.formulas[v.field] || '', show: how };
      }),
    };
    const area = {};
    for (const k of ['filters', 'columns', 'rows', 'values']) for (const f of out[k]) if (f.field != null) (area[f.field] ??= []).push(k);
    out.fields = (cache?.fields || props).map((_, i) => ({ field: i, name: nameOf(i), areas: area[i] || [], filtered: !!filterOf(i) || filters.some(f => f.field === i && f.item != null),
      calculated: !!cache?.formulas[i], about: about(i, rows.includes(i) ? rows : columns.includes(i) ? columns : null), items: itemsOf(i) }));
    const forms = new Set((rows.length > 1 ? rows.slice(0, -1) : rows).filter(i => props[i]).map(i => form(props[i])));
    out.layout = { form: [...forms].join(' and '),
      totals: pt.rowGrandTotals && pt.colGrandTotals ? 'rows and columns' : pt.rowGrandTotals ? 'rows' : pt.colGrandTotals ? 'columns' : 'none' };
    out.source = pivotSource(xl, cache);
    return out;
  }

  // A PIVOT'S SOURCE ROWS, WITH ITS SETUP AS THE TABLE EXPLORER HOLDS ONE
  // (kits/tabular-explorer.js, PivotFields), so that a reader can move the
  // fields without touching the workbook. `state` is the explorer's starting
  // pivot, `columns` its columns ({ field, title }), and `left` what the
  // explorer has no place for, as { name, why } in a reader's words. The rows
  // are the ones the pivot was last computed from, kept in its cache, and where
  // it keeps none the source range as it stands now (`from` says which, and
  // `more` how many rows were not read). Null where there is neither.
  const PIVOT_AGG = { sum: 'sum', average: 'avg', min: 'min', max: 'max', count: 'count' };
  function pivotStart(xl, part) {
    const p = pivotSetup(xl, part);
    if (!p) return null;
    const pt = xl.pivotTables[part], cache = pt.cachePart ? xl.pivotCaches[pt.cachePart] : null;
    const held = cache && pivotRecords(xl, pt.cachePart);
    const say = (v) => v == null ? '' : v === true ? 'TRUE' : v === false ? 'FALSE' : typeof v === 'string' ? v.replace(/^(\d{4}-\d\d-\d\d)T00:00:00$/, '$1') : v;
    // A calculated field, and a grouping kept as a field of its own, have no
    // values in the source.
    const made = (i) => !!cache.formulas[i] || (cache.groups[i] && cache.groups[i].base !== i);
    const has = new Set(), key = (i) => 'f' + i;
    let rows, from, more = 0;
    if (held?.rows.length) {
      from = 'cache';
      more = Math.max(0, held.total - held.rows.length);
      const own = xl.pivotRecords[cache.recordsPart].rows;
      cache.fields.forEach((_, i) => { if (!made(i)) has.add(i); });
      rows = own.map(r => Object.fromEntries([...has].map(i => [key(i), say(r[i])])));
    } else {
      const { sheet, ref } = p.source?.place || {}, [q] = ref ? parseSqref(ref.replace(/\$/g, '')) : [];
      const s = q && Object.values(xl.sheets).find(x => x.name === sheet);
      if (!s) return null;
      from = 'sheet';
      // A table's range counts its totals row, which is no record.
      const table = Object.values(xl.tables).find(t => t.ref === ref && xl.sheets[t.sheet] === s);
      const at = s.rows.filter(r => r.row >= q.r1 && r.row <= q.r2 - (table?.totalsRowCount || 0));
      const text = (r, c) => {
        const raw = r.cells[c], format = cellFormat(xl, r.styles?.[c]), type = r.types?.[c];
        if (raw == null || raw === '') return '';
        if (type === 'b') return cellText(raw, type);
        if (type && type !== 'n') return String(raw);
        const d = format?.kind === 'date' && serialToDate(raw, xl.date1904);
        return d ? say(d.toISOString().slice(0, 19)) : isFinite(raw) ? Number(raw) : String(raw);
      };
      const head = at.find(r => r.row === q.r1), cols = new Map();
      for (let c = q.c1; head && c <= q.c2; c++) {
        const i = cache.fields.findIndex(n => n === String(head.cells[c] ?? ''));
        if (i >= 0 && !made(i)) { cols.set(c, i); has.add(i); }
      }
      rows = at.filter(r => r !== head).map(r => Object.fromEntries([...cols].map(([c, i]) => [key(i), text(r, c)])));
      if (!rows.length || !has.size) return null;
    }
    const left = [], lose = (name, why) => left.push({ name: name.trim(), why });
    const state = { rows: [], cols: [], value: null, agg: 'count', filters: [], excluded: {}, ranges: {} };
    const setup = pt.setup, name = (i) => p.fields[i].name;
    const why = (i) => cache.formulas[i] ? 'a calculated field' : cache.groups[i] ? `grouped ${groupWords(i)}` : 'not a column of the source';
    const groupWords = (i) => p.fields[i].about.find(([k]) => k === 'Grouped')?.[1] || '';
    for (const [area, to] of [['rows', 'rows'], ['columns', 'cols'], ['filters', 'filters']])
      for (const f of p[area]) if (f.field != null) {
        if (has.has(f.field)) state[to].push(key(f.field));
        else lose(f.name, `${area.slice(0, -1)} field, ${why(f.field)}`);
      }
    // The explorer draws no table without a field on the rows.
    if (!state.rows.length && state.cols.length) {
      [state.rows, state.cols] = [state.cols, []];
      lose('Columns', 'on the rows here, which need a field');
    }
    const cant = (v) => !has.has(v.field) ? why(v.field) : !PIVOT_AGG[v.by] ? `no ${PIVOT_BY[v.by] || v.by} here`
      : v.by !== 'count' && [...state.rows, ...state.cols].includes(key(v.field)) ? 'also on an axis' : '';
    const first = setup.values.findIndex(v => !cant(v));
    setup.values.forEach((v, k) => {
      const said = p.values[k].name;
      if (k !== first) { lose(said, cant(v) || 'one value at a time'); return; }
      if (v.by !== 'count') Object.assign(state, { value: key(v.field), agg: PIVOT_AGG[v.by] });
      else if (rows.some(r => r[key(v.field)] === '')) lose(said, 'rows are counted, with the blank ones');
      if (p.values[k].show) lose(said, 'shown as ' + p.values[k].show);
    });
    if (first < 0 && setup.values.length) lose('Values', 'rows are counted instead');
    // What each field leaves out, by the source's own values: an item can carry
    // a name of the author's, which the source does not.
    const used = [...state.rows, ...state.cols, ...state.filters].map(k => Number(k.slice(1)));
    for (const i of new Set(used)) {
      const f = p.fields[i], list = cache.sharedItems[i] || [];
      const items = (setup.fields[i]?.items || []).filter(x => x.kind === 'data');
      const page = setup.filters.find(x => x.field === i && x.item != null);
      const only = page && setup.fields[i]?.items[page.item];
      const off = items.filter(x => only ? x !== only : x.hidden);
      if (cache.groups[i]) {
        lose(f.name, `grouped ${groupWords(i)}: single values here${off.length ? ', and its filter' : ''}`);
      } else if (off.length) {
        const kept = new Set(items.filter(x => !off.includes(x)).map(x => String(say(list[x.x]))));
        const values = [...new Set(off.filter(x => x.x < list.length).map(x => String(say(list[x.x]))))].filter(v => !kept.has(v));
        if (values.length) state.excluded[key(i)] = values.sort();
        if (off.some(x => x.x == null || x.x >= list.length)) lose(f.name, 'part of its filter');
      }
      const test = f.about.find(([k]) => k === 'Filter');
      if (test) lose(f.name, 'filter: ' + test[1]);
    }
    const sorted = [...p.rows, ...p.columns].filter(f => f.sort).map(f => `${f.name.trim()} ${f.sort}`);
    if (sorted.length) lose('Sort', `${sorted.join(', ')}; the largest group is first here`);
    const heads = p.fields.filter(f => f.about.some(([k, v]) => k === 'Subtotals' && v !== 'none')).map(f => f.name.trim());
    if (heads.length) lose('Subtotals', 'of ' + heads.join(', '));
    return { name: p.name, source: p.source?.text || '', from, more, rows,
      columns: [...has].map(i => ({ field: key(i), title: name(i) })), state, left };
  }

  // What a pivot cache was built from: `text` for a reader, `place` the range
  // it stands for ({ sheet, ref }) where it is in this workbook, else null.
  function pivotSource(xl, cache) {
    if (!cache) return null;
    const records = cache.recordCount || cache.recordsPart && xl.pivotRecords[cache.recordsPart]?.total || 0;
    const src = cache.source;
    if (!src) {
      const c = xl.connections.find(c => String(c.id) === cache.connectionId);
      return c ? { text: c.name, place: null, records } : null;
    }
    const table = !src.sheet && src.name ? Object.values(xl.tables)
      .find(t => [t.displayName, t.name].some(n => n && n.toLowerCase() === src.name.toLowerCase())) : null;
    const place = src.external ? null : table ? { sheet: xl.sheets[table.sheet]?.name || table.sheet, ref: table.ref }
      : src.sheet && src.ref ? { sheet: src.sheet, ref: src.ref } : null;
    return { text: src.name || (src.sheet ? `${src.sheet}!${src.ref}` : src.ref), name: src.external ? '' : src.name, place, records };
  }

  // The pivot table a cell stands in, as its part, or null. `row` from 1 and
  // `col` from 0. The filters stand above the table's own range, a blank row
  // between, each a name and a value with a column between two of them.
  function pivotAt(xl, sheet, row, col) {
    const has = (q) => q && row >= q.r1 && row <= q.r2 && col >= q.c1 && col <= q.c2;
    return (sheet?.pivotTables || []).find(part => {
      const pt = xl.pivotTables[part], [q] = parseSqref(pt?.ref);
      return q && (has(q) || (pt.pageRows && has({ r1: q.r1 - 1 - pt.pageRows, r2: q.r1 - 2, c1: q.c1, c2: q.c1 + 3 * Math.max(1, pt.pageCols) - 2 })));
    }) || null;
  }

  // The last column any row of this sheet writes to, zero-based; -1 for empty.
  // A <col> range may run to 16384, so a hidden-column count has to be read
  // against what the sheet actually uses or it reports the spreadsheet's
  // maximum width as a finding.
  function usedWidth(sheet) {
    let max = -1;
    for (const r of sheet.rows || [])
      for (const k of Object.keys(r.cells || {})) max = Math.max(max, Number(k));
    return max;
  }

  function hiddenColumnCount(sheet) {
    const last = usedWidth(sheet);
    if (last < 0) return 0;
    let n = 0;
    for (const c of sheet.cols || []) {
      if (!c.hidden) continue;
      // <col min/max> is 1-based and inclusive; `last` is a zero-based index.
      const from = Math.max(1, c.min), to = Math.min(c.max, last + 1);
      if (to >= from) n += to - from + 1;
    }
    return n;
  }

  // ONE ROW PER EXTERNAL SOURCE. Deliberately not folded into connectionsView,
  // which despite its name is the per-sheet resource table: these are the
  // workbook's connections in the Excel sense, and the two answer different
  // questions.
  function sourcesView({ xl }) {
    return xl.connections.map(c => ({
      Id: c.id,
      Name: c.name,
      Kind: c.kind,
      Type: c.type,
      'Power Query': c.powerQuery ? 'yes' : '',
      Detail: c.detail,
      Description: c.description,
    }));
  }

  // One row per pivot table, joined to the cache it reads. `Records` and
  // `Cache Fields` are the cache's, so two tables over one cache repeat them,
  // which is the truth about the file rather than a duplicate.
  function pivotsView({ xl }) {
    return Object.entries(xl.pivotTables).map(([part, pt]) => {
      const cache = pt.cachePart ? xl.pivotCaches[pt.cachePart] : null;
      const sheet = pt.sheet ? xl.sheets[pt.sheet] : null;
      return {
        Pivot: pt.name,
        Sheet: sheet?.name || pt.sheet || '',
        Range: pt.ref,
        Rows: pt.rowFields,
        Cols: pt.colFields,
        Filters: pt.pageFields,
        Measures: pt.dataFields.join(', '),
        Source: cache?.source ? `${cache.source.sheet || cache.source.name}!${cache.source.ref}` : '',
        Records: cache?.recordCount ?? '',
        'Cache Fields': cache ? cache.fields.length : '',
        Part: part,
      };
    });
  }

  function unconnectedView({ el, connectedPaths }) {
    const category = (file, path) =>
      path?.match(/(?:^|\.)(extLst|ext)(?:\.|$)/)?.[1] ||
      (file.match(/(?:^|\/)xl\/([^/]+)/)?.[1] || file.split('/')[0] || file).replace(/\.\w+$/, '');
    return Object.entries(el)
      .filter(([p]) => !connectedPaths.has(p))
      .map(([p, v]) => {
        const [file, path] = p.split('::');
        return {
          Category: category(file, path),
          File: file,
          Path: path,
          Count: v.count,
          Attributes: Object.keys(v.attr).length,
          'Has Text': v.text.size ? 'Yes' : 'No',
        };
      })
      .sort((a, b) => a.Category.localeCompare(b.Category) || b.Count - a.Count);
  }

  function filesView({ el, connectedPaths, conns }) {
    const byFile = {};
    for (const [key, data] of Object.entries(el)) {
      const fn = key.split('::')[0];
      const f = (byFile[fn] ??= { pathCount: 0, connected: 0, attrs: new Set(), hasText: false });
      f.pathCount++;
      if (connectedPaths.has(key)) f.connected++;
      for (const a of Object.keys(data.attr)) f.attrs.add(a);
      if (data.text.size) f.hasText = true;
    }
    return Object.entries(byFile).map(([fn, stats]) => {
      const info = conns[fn] || { sheets: new Set(), types: new Set() };
      const sheets = [...info.sheets].sort(byPart);
      const lower = fn.toLowerCase(); // case-insensitive: real part names are
                                      // mixed-case (sharedStrings.xml, calcChain.xml)
      const category =
        /worksheets\/[^/]+\.xml$/.test(fn) ? 'Sheet Data' :
        fn === '[Content_Types].xml' ? 'Content Types' :
        /(app\.xml|core\.xml)/.test(fn) ? 'Properties' :
        ['Theme', 'Styles', 'Shared Strings', 'Workbook', 'Comments', 'Calc Chain']
          .find(k => lower.includes(k.replace(' ', '').toLowerCase())) ||
        (fn.includes('.rels') ? 'Relationships' : 'Other');
      return {
        File: fn,
        Category: category,
        Paths: stats.pathCount,
        Connected: stats.connected,
        'Sheets Touched': sheets.join(', '),
        Sheets: sheets.length,
        'Conn Types': [...info.types].join(', ') || 'None',
        'Attr Count': stats.attrs.size,
        Attrs: [...stats.attrs].filter(a => !a.startsWith('@xmlns')).map(a => a.replace(/^@/, '')).join(', '),
        'Has Text': stats.hasText ? 'Yes' : 'No',
      };
    }).sort((a, b) => a.Category.localeCompare(b.Category) || a.File.localeCompare(b.File));
  }

  function summary({ el, connectedPaths }) {
    const total = Object.keys(el).length, connected = connectedPaths.size;
    return { total, connected, unconnected: total - connected, connectedPct: total ? (connected / total) * 100 : 0 };
  }

  // ---- Power Query -------------------------------------------------------
  //
  // A workbook's queries are the one thing in it that is not stored as XML.
  // The M source sits base64-encoded inside a <DataMashup> element in a
  // customXml part, and those bytes are themselves a ZIP behind an 8-byte
  // header, so the M is two containers deep inside a file that is already a
  // container. Nothing about the workbook's own structure points at it: a
  // reader that walks parts, as analyze() does, sees only an opaque blob.
  //
  // Ported 2026-08-15 from Get-PowerQuery in mehrlander/home's
  // projects/wps/app/Modules/ExcelService/ExcelXml.ps1, which is where this
  // was worked out and where it stayed. The PowerShell walks ZIP local file
  // headers by hand because it had no zip library in reach; here JSZip is
  // already loaded for the workbook itself, so the inner container is read the
  // same way as the outer one and the byte-walking drops out. The 8-byte
  // header is the one piece that does not: it is version (uint32 LE) then the
  // length of the parts ZIP (uint32 LE), and skipping it blindly is what the
  // original did.
  const MASHUP_RE = /<DataMashup[^>]*>([\s\S]*?)<\/DataMashup>/;

  // The <DataMashup> payload as bytes, plus the header it carries. Pure and
  // synchronous, so the parsing is testable without a zip library.
  function mashupPayload(xmlString) {
    const m = MASHUP_RE.exec(String(xmlString || ''));
    if (!m) return null;
    const b64 = m[1].replace(/\s+/g, '');
    if (!b64) return null;
    let bytes;
    try { bytes = window.GH.decodeBytes(b64); } catch { return null; }
    if (bytes.length < 8) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(0, true);
    const declared = view.getUint32(4, true);
    // Trust the declared length only when it fits; a truncated or padded blob
    // falls back to "everything after the header", which is what the original
    // assumed unconditionally.
    const end = declared > 0 && 8 + declared <= bytes.length ? 8 + declared : bytes.length;
    return { version, declaredLength: declared, zip: bytes.subarray(8, end) };
  }

  // Every M section in a workbook's mashup, in path order. `Formulas/Section1.m`
  // is the usual and often only one.
  async function readMashup(xmlString) {
    const payload = mashupPayload(xmlString);
    if (!payload) return null;
    const ZipLib = await loadZip();
    let zip;
    try { zip = await ZipLib.loadAsync(payload.zip); } catch { return null; }
    const sections = await Promise.all(
      Object.entries(zip.files)
        .filter(([path, f]) => !f.dir && /\.m$/i.test(path))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(async ([path, f]) => ({ path, m: await f.async('string') }))
    );
    return { version: payload.version, sections };
  }

  // ONE READ PER WORKBOOK. The Sheet, Grid and Structure readings and the
  // workbench door each asked for the same file, and each read it whole: on
  // a 100,000-row sheet, switching to Structure repeated a 41-second read.
  // Reads are kept by a fingerprint of the bytes, so a caller holding its own
  // copy (the viewer decodes one per reading, the Stage keeps another) finds
  // the first caller's result. The fingerprint is the length and a hash of
  // the first 4 KB and the last 64 KB, which is where a zip keeps its central
  // directory, a CRC for every part; two different workbooks do not share it
  // in practice. The two most recent reads are kept, as promises, so two
  // readings mounting at once share one read. The result is shared, so a
  // caller treats it as read-only; `{ fresh: true }` reads anew.
  const READS = new Map();
  const READS_KEPT = 2;
  const readKey = (u8) => {
    let h = 0x811c9dc5;
    const take = (from, to) => { for (let i = from; i < to; i++) { h ^= u8[i]; h = Math.imul(h, 0x01000193); } };
    take(0, Math.min(4096, u8.length));
    take(Math.max(0, u8.length - 65536), u8.length);
    return `${u8.length}:${(h >>> 0).toString(36)}`;
  };
  function readZip(input, opts) {
    const u8 = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
    const key = u8 && !opts?.fresh ? readKey(u8) : null;
    if (key && READS.has(key)) {
      const kept = READS.get(key);
      READS.delete(key);
      READS.set(key, kept);
      // A caller arriving while the read is under way hears its progress too.
      if (opts?.onProgress) kept.listeners.add(opts.onProgress);
      return kept.read;
    }
    const listeners = new Set(opts?.onProgress ? [opts.onProgress] : []);
    const read = readZipOnce(input, { ...opts, onProgress: (p) => {
      for (const fn of listeners) { try { fn(p); } catch { /* a listener's fault is its own */ } }
    } });
    if (key) {
      READS.set(key, { read, listeners });
      while (READS.size > READS_KEPT) READS.delete(READS.keys().next().value);
      read.catch(() => { if (READS.get(key)?.read === read) READS.delete(key); });
    }
    return read;
  }

  // THE ZIP, OPENED BY THE BROWSER. A workbook is a plain zip, and the
  // browser inflates with DecompressionStream in native code: on the
  // 100,000-row sheet that was 0.37 s against JSZip's 0.97 s, with identical
  // text out. The central directory is read here, entry by entry; anything
  // this does not cover (ZIP64, encryption, a method other than stored or
  // deflate, a damaged directory) returns null and JSZip opens the file as
  // before. Each entry is `{ name, bytes() }`, inflated only when asked.
  function nativeEntries(u8) {
    if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    if (count === 0xffff || p === 0xffffffff) return null;
    const names = new TextDecoder();
    const out = [];
    for (let k = 0; k < count; k++) {
      if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) return null;
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = names.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if ((flags & 1) || (method !== 0 && method !== 8)) return null;
      if (csize === 0xffffffff || usize === 0xffffffff || off === 0xffffffff) return null;
      if (name.endsWith('/')) continue;
      if (off + 30 > u8.length || dv.getUint32(off, true) !== 0x04034b50) return null;
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const data = u8.subarray(start, start + csize);
      out.push({ name, bytes: method === 0 ? async () => data
        : async () => new Uint8Array(await new Response(new Blob([data]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
    }
    return out;
  }

  // gh-api.js owns base64 (node/test/base64-one-owner.test.mjs); every page
  // boots it first.
  const base64Of = (bytes) => window.GH.toBase64(bytes);

  // Desktop Excel writes customXml/item1.xml (the DataMashup carrier) as
  // UTF-16LE with a BOM (FF FE), while its other XML parts are UTF-8. Both
  // TextDecoder('utf-8') and JSZip's async('string') decode UTF-16LE as
  // null-interleaved characters, hiding <DataMashup> from MASHUP_RE and DOMParser.
  const utf8Text = new TextDecoder('utf-8');
  const utf16leText = new TextDecoder('utf-16le');
  const utf16beText = new TextDecoder('utf-16be');
  function decodeXmlBytes(bytes) {
    if (bytes.length >= 2) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16leText.decode(bytes.subarray(2));
      if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16beText.decode(bytes.subarray(2));
    }
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return utf8Text.decode(bytes.subarray(3));
    }
    return utf8Text.decode(bytes);
  }

  // The parts as `[path, text]` and the media as `[path, base64]`, natively
  // where nativeEntries can, else through JSZip. `opts.zip: 'jszip'` forces
  // the second, which the tests compare the first against.
  async function openParts(input, opts) {
    const u8 = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
    if (u8 && opts?.zip !== 'jszip') {
      try {
        const entries = nativeEntries(u8);
        if (entries) {
          const parts = await Promise.all(entries.filter(e => /\.(xml|rels)$/.test(e.name))
            .map(async e => [e.name, decodeXmlBytes(await e.bytes())]));
          return { names: entries.map(e => e.name), parts, media: entries.filter(e => e.name.startsWith('xl/media/'))
            .map(e => [e.name, async () => base64Of(await e.bytes())]) };
        }
      } catch { /* JSZip below reads it, or says why it cannot */ }
    }
    const ZipLib = await loadZip();
    const zip = await ZipLib.loadAsync(input);
    const files = Object.entries(zip.files).filter(([, f]) => !f.dir);
    const parts = await Promise.all(files.filter(([path]) => /\.(xml|rels)$/.test(path))
      .map(async ([path, f]) => [path, decodeXmlBytes(await f.async('uint8array'))]));
    return { names: files.map(([path]) => path), parts, media: files.filter(([path]) => path.startsWith('xl/media/'))
      .map(([path, f]) => [path, () => f.async('base64')]) };
  }

  async function readZipOnce(input, opts) {
    const { names, parts, media } = await openParts(input, opts);
    const result = await analyzeSliced(parts, opts);
    result.partNames = names;

    // MEDIA, attached here for the same reason the mashup is: analyze() takes
    // XML strings by contract, and a PNG is neither XML nor a string. Each
    // image becomes a data: URI, since the page drawing it has no zip to fetch
    // from. Only the raster formats a browser draws; an EMF or WMF logo is
    // skipped rather than handed over as a broken <img>.
    const MEDIA_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
                         gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
    await Promise.all(media.map(async ([path, base64]) => {
      const ext = (path.split('.').pop() || '').toLowerCase();
      const mime = MEDIA_MIME[ext];
      if (!mime) return;
      result.xl.media[path] = `data:${mime};base64,${await base64()}`;
    }));

    // analyze() is synchronous by contract, and inflating the mashup is not,
    // so the queries are attached here rather than inside it. Any customXml
    // part can carry it; item1.xml is convention, not rule.
    for (const [path, xml] of parts) {
      if (!/customXml\//i.test(path) || !MASHUP_RE.test(xml)) continue;
      const mashup = await readMashup(xml);
      if (mashup) { result.xl.powerQuery = { part: path, ...mashup }; break; }
    }
    return result;
  }

  window.xlsxKit = {
    readZip,
    analyze,
    views: {
      paths: pathsView, connections: connectionsView, unconnected: unconnectedView, files: filesView,
      // `connections` is the per-sheet resource table and predates these two;
      // `sources` is the workbook's connections in the Excel sense.
      sources: sourcesView, pivots: pivotsView,
    },
    profileColumns, profileRows,
    pivotRecords, pivotSetup, pivotStart, pivotAt,
    sheetRows,
    sheetLayout,
    workbookNotes,
    formulaText,
    formulaFor,
    shiftRefs,
    cellRefs,
    cellStyle,
    dxfStyle,
    cfApplies,
    summary,
    colLetter, colIndex: colIndexFromRef,
    mashupPayload,
    readMashup,
    cellFormat,
    formatValue,
    formatKind,
    cellText,
    serialToDate,
    parseChartXml,
    sheetsInOrder,
    normalizePath,
    loadZip,
  };
})();
