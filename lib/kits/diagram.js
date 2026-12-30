// diagram.js — a small SVG kit for the figures the Web Tools app generates: tones from daisyUI's colour tokens, wrapped text, boxes, orthogonal edges, and an org-chart layout and a layered flow, each with a phone variant.
//
// The kit returns SVG markup as strings, for x-html: an Alpine <template>
// inside <svg> draws nothing (html-style mechanics). It holds no state and
// touches no DOM, so node tests can call it. Colour is Tailwind classes over
// daisyUI's colour variables (fill-[var(--color-primary)]), so a figure follows
// the theme with no colour literals. That arbitrary-value form generates a
// rule on any page; the plain form (fill-primary) also does on a page that
// boots through lib/gh-boot.js, which registers the theme colours with
// Tailwind (`@theme inline`). Text width is estimated from the font
// size, not measured, so a label wraps a little early rather than overflows.
//
// window.Diagram exposes:
//   TONES                         tone name → { box, title, sub } class strings
//   esc(s)                        escape text for SVG markup
//   wrap(text, width, size)       words → lines that fit `width` at `size`
//   boxHeight(node, w)            the height box() will draw `node` at
//   box(node, x, y, w)            a labelled box: { svg, h }
//                                 node.mark { n, tip } adds a count pill on its lower right border
//   elbow(x1, y1, x2, y2, mid)    a vertical-horizontal-vertical path's d
//   rail(x, y1, x2, y2)           a down-then-across path's d (an indented child)
//   org(tree, opts)               lay out and draw a tree: { svg, w, h }
//   flow(nodes, edges, opts)      lay out and draw a directed flow, banded with opts.bands: { svg, w, h }
//   chain(nodes, opts)            lay out and draw nodes in order as rows of boxes joined by arrows: { svg, w, h, per }
//   layers(nodes, edges)          a flow's columns, as flow() orders them
//   rows(tree)                    the tree as list rows: [{ node, key, depth }]
//   find(tree, key)               a node by key, with its ancestors: { node, path }
//   step(rows, key, dir)          the key of the keyed row dir (+1 or -1) away
//   keyAt(event)                  the data-node key a tap or key press landed on
//   lineAt(event)                 the key of the box's line (lineKeys) nearest a tap
//   tiles(tree, opts)             a two-level tree as HTML tiles: a string of markup
//   tile(node, opts)              one such tile, for a legend that shows the tones it explains
//
// SELECTION, shared by every figure with a detail. A node with a `key` is
// stamped data-node="<key>" and drawn as a button; org(tree, { sel }) draws
// the node whose key is `sel` in the primary stroke. The host keeps the
// selected key (the Map keeps it in the address), answers a tap with keyAt,
// and draws the detail itself. rows() feeds the phone's list, the same
// nodes in reading order with their depth, so the list and the chart are
// one tree and select one key.
//
// A node is { key?, title, sub?, lines?, tone?, addr?, tip?, children?, cols?, span?, band?, within? }.
// `sub` is a second line in a smaller face, `lines` are further small lines
// (wrapped), `addr` is stamped as data-addr so the host routes a tap, `tip`
// becomes the box's title-tip (data-title-tip, kits/title-tip.js, which the
// host page loads): a tap opens it on a box that neither selects nor routes,
// a hover or keyboard focus on any box. An edge's `tip` is a title-tip too,
// with a tap target wider than its line. `cols: 2` lays the node's children in two
// balanced columns; `span` weights a top-level column's width. `band` and
// `within` place a flow's node in a banded flow (see flow).
(() => {
  // Escaping is the ambient bundle's (lib/vanilla-bundle.js), read at call time.
  const esc = s => window.esc(s);

  // Each tone is a daisyUI colour at a low fill and a firmer stroke, so boxes
  // read as groups in light and dark themes alike. Each class names its daisyUI colour
  // variable, a form that works whether or not the page registers the theme
  // colours with Tailwind (see the header).
  const TONES = {
    neutral: { box: 'fill-[var(--color-base-200)] stroke-[color-mix(in_oklab,var(--color-base-content)_25%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    root: { box: 'fill-[var(--color-neutral)] stroke-[var(--color-neutral)]', title: 'fill-[var(--color-neutral-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-neutral-content)_80%,transparent)]' },
    primary: { box: 'fill-[color-mix(in_oklab,var(--color-primary)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-primary)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    secondary: { box: 'fill-[color-mix(in_oklab,var(--color-secondary)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-secondary)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    accent: { box: 'fill-[color-mix(in_oklab,var(--color-accent)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-accent)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    info: { box: 'fill-[color-mix(in_oklab,var(--color-info)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-info)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    // A white box with a grey stroke: set apart from every washed tone.
    plain: { box: 'fill-[var(--color-base-100)] stroke-[color-mix(in_oklab,var(--color-base-content)_30%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    ghost: { box: 'fill-[var(--color-base-100)] stroke-[color-mix(in_oklab,var(--color-base-content)_30%,transparent)] [stroke-dasharray:4_3]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
  };
  const EDGE = 'fill-none stroke-[color-mix(in_oklab,var(--color-base-content)_35%,transparent)]';

  // Face sizes in user units, and the average glyph width as a share of the
  // size (system-ui runs about 0.55 for mixed case).
  const T = 14, S = 12, PAD = 8, LEAD = 1.3, GLYPH = 0.56;

  const wrap = (text, width, size = S) => {
    const max = Math.max(4, Math.floor(width / (size * GLYPH)));
    const out = [];
    let line = '';
    for (let word of String(text ?? '').split(/\s+/).filter(Boolean)) {
      // A word too long for a line breaks after its last separator (- _ . / :)
      // that fits, so a file name or a hyphenated word splits where it already
      // divides; only a word with none is cut and marked with a hyphen.
      while (word.length > max) {
        if (line) { out.push(line); line = ''; }
        const at = Math.max(...[...'-_./:'].map(c => word.lastIndexOf(c, max - 1)));
        if (at > 0) { out.push(word.slice(0, at + 1)); word = word.slice(at + 1); }
        else { out.push(word.slice(0, max - 1) + '-'); word = word.slice(max - 1); }
      }
      if (!line) line = word;
      else if ((line + ' ' + word).length <= max) line += ' ' + word;
      else { out.push(line); line = word; }
    }
    if (line) out.push(line);
    return out;
  };

  const faces = (node, w) => {
    const inner = w - 2 * PAD;
    return {
      title: wrap(node.title, inner, T),
      sub: node.sub ? wrap(node.sub, inner, S) : [],
      lines: (node.lines || []).flatMap((l, i) => wrap(l, inner, S).map(text => ({ text, key: node.lineKeys?.[i] }))),
    };
  };
  // `linesOn` names the node's lines to set in the selection's colour, and
  // `lineKeys` a key for each line, which lineAt reads from a tap.
  const boxHeight = (node, w) => {
    const f = faces(node, w);
    return Math.ceil(PAD * 2 + f.title.length * T * LEAD + (f.sub.length + f.lines.length) * S * LEAD);
  };

  // `o.h`, when larger than the content needs, sets the box's height, so a
  // banded flow can draw boxes inside it (flow's `within`).
  const box = (node, x, y, w, o = {}) => {
    const f = faces(node, w), h = Math.max(boxHeight(node, w), o.h || 0), tone = TONES[node.tone] || TONES.neutral;
    let ty = y + PAD + T, out = '';
    for (const l of f.title) { out += `<text x="${x + PAD}" y="${ty}" font-size="${T}" font-weight="600" class="${tone.title}">${esc(l)}</text>`; ty += T * LEAD; }
    ty += S - T;
    // A sub that is an address or a path is set in the mono face; words are not.
    const mono = /^\S+$/.test(String(node.sub || '').trim()) && /[/?=.]/.test(node.sub) ? ' font-mono' : '';
    for (const l of f.sub) { out += `<text x="${x + PAD}" y="${ty}" font-size="${S}" class="${tone.sub}${mono}">${esc(l)}</text>`; ty += S * LEAD; }
    const lit = node.linesOn?.length ? new Set(node.linesOn.flatMap(l => wrap(l, w - 2 * PAD, S))) : null;
    for (const { text: l, key } of f.lines) { out += `<text x="${x + PAD}" y="${ty}" font-size="${S}"${key ? ` data-line="${esc(key)}"` : ''}${lit?.has(l) ? ' font-weight="700" class="fill-[var(--color-primary)]"' : ` class="${tone.sub}"`}>${esc(l)}</text>`; ty += S * LEAD; }
    // `more` draws a caret at the right: a pick opens something to read.
    if (node.more) out += `<text x="${x + w - PAD}" y="${y + PAD + T}" font-size="${T + 2}" text-anchor="end" aria-hidden="true" class="${tone.sub}">›</text>`;
    // A keyed node selects; an unkeyed one with an address routes. Either is
    // a control, so it takes the focus and answers a hover.
    const on = node.key != null && node.key === o.sel;
    // `still` draws a figure nothing answers a tap on, so no box is a control.
    const link = o.still ? '' : node.key != null
      ? ` data-node="${esc(node.key)}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(node.title)}" class="group cursor-pointer outline-none"`
      : node.addr ? ` data-addr="${esc(node.addr)}" role="link" tabindex="0" class="group cursor-pointer"` : '';
    const hover = link ? ' group-hover:stroke-[var(--color-primary)] group-focus-visible:stroke-[var(--color-primary)]' : '';
    const ring = on ? ' !stroke-[var(--color-primary)]' : '';
    // The tip is a title-tip (kits/title-tip.js), in the DOM where a phone
    // and a screenshot reach it. A box that selects or routes keeps its tap,
    // so there the tip opens on hover and keyboard focus only (TIP_HOVER).
    const tip = node.tip ? ` data-title-tip="${esc(node.tip)}"${node.key == null && node.addr ? TIP_HOVER : ''}` : '';
    const svg = `<g${link}${tip}>`
      + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="${tone.box}${node.dash ? ' [stroke-dasharray:4_3]' : ''}${hover}${ring}" stroke-width="${on ? 3 : 1.25}"/>${out}${mark(node.mark, x + w, y + h)}</g>`;
    return { svg, h };
  };

  // A node's `mark` is { n, tip }: a count beside a small page glyph, in a
  // pill set over the box's lower right border, so the box keeps its size.
  // The pill hangs MARK below the box; a layout that draws marks leaves that
  // room under its last row (chain does). The tip names what is counted.
  const MARK = 9;
  const mark = (m, right, bottom) => {
    if (!m || !m.n) return '';
    const text = String(m.n), w = 23 + text.length * 7, x = right - w - 6, y = bottom - MARK;
    return `<g data-mark${m.tip ? ` data-title-tip="${esc(m.tip)}"` : ''}>`
      + `<rect x="${x}" y="${y}" width="${w}" height="${2 * MARK}" rx="${MARK}" class="fill-[var(--color-base-100)] stroke-[color-mix(in_oklab,var(--color-base-content)_35%,transparent)]" stroke-width="1"/>`
      + `<path d="M${x + 6} ${y + 4}h4l3 3v7h-7z" class="${EDGE}" stroke-width="1" stroke-linejoin="round"/>`
      + `<text x="${x + 16}" y="${y + 13.5}" font-size="12" class="fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]">${esc(text)}</text></g>`;
  };

  // On a box whose tap routes: a touch tap opens no tip, a hover still does.
  // (A keyed box is role="button", which the title-tip kit already leaves its tap.)
  const TIP_HOVER = ' data-title-tip-tap="none"';
  const elbow = (x1, y1, x2, y2, mid = (y1 + y2) / 2) => `M${x1} ${y1}V${mid}H${x2}V${y2}`;
  const rail = (x, y1, x2, y2) => `M${x} ${y1}V${y2}H${x2}`;
  const path = d => `<path d="${d}" class="${EDGE}" stroke-width="1.25"/>`;

  // The height a stack will take, so two columns can be balanced before drawing.
  const stackHeight = (node, w, o) => {
    const own = boxHeight(node, w), kids = node.children || [];
    if (!kids.length) return own;
    if (node.cols === 2 && w >= o.splitMin) {
      const cw = (w - o.indent - o.gap) / 2, [a, b] = split(kids, cw, o);
      return own + o.gap + Math.max(colHeight(a, cw, o), colHeight(b, cw, o));
    }
    return own + o.gap + colHeight(kids, w - o.indent, o);
  };
  const colHeight = (kids, w, o) => kids.reduce((n, k, i) => n + stackHeight(k, w, o) + (i ? o.gap : 0), 0);
  // Greedy balance in order: fill the first column to about half the total.
  const split = (kids, w, o) => {
    const hs = kids.map(k => stackHeight(k, w, o)), half = hs.reduce((a, b) => a + b, 0) / 2;
    let acc = 0, cut = kids.length;
    for (let i = 0; i < kids.length; i++) { if (acc + hs[i] / 2 > half) { cut = i; break; } acc += hs[i]; }
    return [kids.slice(0, Math.max(1, cut)), kids.slice(Math.max(1, cut))];
  };

  // A node, then its children stacked below it, each indented and joined to a
  // rail down the parent's left side. Returns the markup and the bottom edge.
  const stack = (node, x, y, w, o) => {
    const b = box(node, x, y, w, o);
    let svg = b.svg, bottom = y + b.h;
    const kids = node.children || [];
    if (!kids.length) return { svg, bottom };
    const railX = x + o.indent / 2;
    const column = (list, cx, cw, rx, from = bottom) => {
      let cy = bottom + o.gap, last = bottom;
      for (const k of list) {
        const s = stack(k, cx, cy, cw, o);
        const mid = cy + Math.min(boxHeight(k, cw) / 2, 14);
        svg += path(rail(rx, from, cx, mid));
        svg += s.svg; last = Math.max(last, s.bottom); cy = s.bottom + o.gap;
      }
      return last;
    };
    if (node.cols === 2 && w >= o.splitMin) {
      const cw = (w - o.indent - o.gap) / 2, [a, b2] = split(kids, cw, o);
      const left = x + o.indent, right = left + cw + o.gap;
      // The second column drops its own rail in the gutter, so its edges
      // never cross the first column's boxes.
      bottom = Math.max(column(a, left, cw, railX), column(b2, right, cw, right - o.gap / 2, bottom));
    } else bottom = column(kids, x + o.indent, w - o.indent, railX);
    return { svg, bottom };
  };

  // The org chart: the root centred on top, its children as columns joined by
  // a bus, each column a stack. With `columns: false` (the phone variant) the
  // whole tree is one indented stack, which reads top to bottom at any width.
  const org = (tree, opts = {}) => {
    const o = { width: 1200, gap: 10, indent: 18, pad: 4, columns: true, splitMin: 300, ...opts };
    // The phone variant is one stack all the way down: no node splits.
    if (!o.columns && opts.splitMin === undefined) o.splitMin = Infinity;
    const W = o.width, inner = W - 2 * o.pad;
    let svg = '', h = 0;
    if (!o.columns) {
      const s = stack(tree, o.pad, o.pad, inner, o);
      svg = s.svg; h = s.bottom + o.pad;
    } else {
      const kids = tree.children || [], spans = kids.map(k => k.span || 1), total = spans.reduce((a, b) => a + b, 0);
      const unit = (inner - o.gap * 2 * (kids.length - 1)) / total;
      const rw = Math.min(inner, Math.max(260, unit * 1.4)), rx = o.pad + (inner - rw) / 2;
      const r = box(tree, rx, o.pad, rw, o);
      svg = r.svg;
      const busY = o.pad + r.h + 18, top = busY + 18;
      let x = o.pad, bottom = top;
      kids.forEach((k, i) => {
        const cw = unit * spans[i];
        svg += path(elbow(rx + rw / 2, o.pad + r.h, x + Math.min(cw / 2, 60), top, busY));
        const s = stack(k, x, top, cw, o);
        svg += s.svg; bottom = Math.max(bottom, s.bottom); x += cw + o.gap * 2;
      });
      h = bottom + o.pad;
    }
    return { svg, w: W, h: Math.ceil(h) };
  };

  // A small arrowhead pointing `dir` (+1 right, -1 left, 0 down) with its tip at x, y.
  const head = (x, y, dir, on) => {
    const d = dir === 0 ? `M${x - 4} ${y - 6}L${x} ${y}L${x + 4} ${y - 6}Z` : `M${x - 6 * dir} ${y - 4}L${x} ${y}L${x - 6 * dir} ${y + 4}Z`;
    return `<path d="${d}" class="${on ? 'fill-[var(--color-primary)]' : 'fill-[color-mix(in_oklab,var(--color-base-content)_45%,transparent)]'}"/>`;
  };
  const line = (d, dashed, on) => `<path d="${d}" class="${on ? 'fill-none stroke-[var(--color-primary)]' : EDGE}" stroke-width="${on ? 2.5 : 1.25}"${dashed ? ' stroke-dasharray="4 3"' : ''}/>`;
  // An edge as one group: its line and arrowhead, and, where it has a tip, a
  // title-tip on the group with an unseen stroke 18 units wide along the same
  // path, so a finger that lands near a 1.25-unit line opens the tip.
  const edge = (d, e, arrow) => e.tip
    ? `<g data-title-tip="${esc(e.tip)}" class="outline-none"><path d="${d}" fill="none" stroke="transparent" stroke-width="18" pointer-events="stroke"/>${line(d, e.dashed, e.on)}${arrow}</g>`
    : `<g>${line(d, e.dashed, e.on)}${arrow}</g>`;

  // Each node's layer, the longest path to it from a node nothing points at,
  // and the layers in order, each sorted by the mean place of its sources in
  // the layer before (one barycentre pass), ties in the order given.
  const layers = (nodes, edges) => {
    const keys = nodes.map(n => n.key), into = new Map(keys.map(k => [k, []]));
    for (const e of edges) if (into.has(e.to) && into.has(e.from)) into.get(e.to).push(e.from);
    const lay = new Map(), seen = new Set();
    const depth = k => {
      if (lay.has(k)) return lay.get(k);
      if (seen.has(k)) return 0;   // a cycle: break it where it is met
      seen.add(k);
      const d = Math.max(-1, ...into.get(k).map(depth)) + 1;
      lay.set(k, d);
      return d;
    };
    keys.forEach(depth);
    const out = [];
    for (const n of nodes) (out[lay.get(n.key)] ||= []).push(n);
    const at = new Map();
    out.forEach((col, i) => {
      if (i) {
        const bary = n => { const s = into.get(n.key).map(k => at.get(k)).filter(v => v != null); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : Infinity; };
        col.sort((a, b) => bary(a) - bary(b) || nodes.indexOf(a) - nodes.indexOf(b));
      }
      col.forEach((n, j) => at.set(n.key, j));
    });
    return { cols: out.filter(Boolean), into };
  };

  // A directed flow: nodes as boxes in layers left to right, each edge an
  // orthogonal line with an arrowhead, dashed where `dashed` is set. Each
  // source keeps its own vertical channel in the gap after its column, and an
  // edge that skips a layer its own in the gap before its target, so lines
  // from two boxes never share a vertical. An edge that skips a layer
  // runs across at its source's height where that height is clear of the
  // columns it passes, and otherwise drops to its own lane below them. With
  // `columns: false` (the phone variant) the flow is one indented stack: each
  // node under its first source, joined by a rail, and an edge from any other
  // source named in a line of its box.
  // An edge is { from, to, dashed?, tip?, on? }, `on` drawing it in the
  // selection's colour. `still: true` draws the boxes as
  // plain marks, for a flow no tap acts on.
  //
  // With `bands` ([{ key, label, note? }], top to bottom) the flow is also
  // banded: each node's `band` names its row, and a box keeps its column,
  // so a row reads as one level and the columns still read as data flow.
  // A node with `within` (another node's key) is drawn inside that node's
  // box, and an edge to or from it is drawn to that box. The phone variant
  // lists each band under its label, every edge named in its target's box.
  const flow = (nodes, edges, opts = {}) => {
    const o = { width: 1200, gap: 12, colGap: 44, indent: 20, pad: 4, columns: true, sel: '', ...opts };
    if (Array.isArray(o.bands) && o.bands.length) return banded(nodes, edges, o);
    const byKey = new Map(nodes.map(n => [n.key, n]));
    const live = edges.filter(e => byKey.has(e.from) && byKey.has(e.to) && e.from !== e.to);
    const { cols } = layers(nodes, live);
    const inner = o.width - 2 * o.pad;
    let svg = '', h = 0;
    if (o.columns) {
      const cw = (inner - o.colGap * (cols.length - 1)) / Math.max(1, cols.length), pos = new Map();
      cols.forEach((col, i) => {
        let y = o.pad;
        const x = o.pad + i * (cw + o.colGap);
        for (const n of col) { const b = box(n, x, y, cw, o); svg += b.svg; pos.set(n.key, { x, y, h: b.h, col: i }); y += b.h + o.gap; }
        h = Math.max(h, y - o.gap + o.pad);
      });
      // A channel a source, spread across the gap after its column.
      const sources = cols.map(col => col.filter(n => live.some(e => e.from === n.key)));
      // A skip edge whose source height would cross a box in a column it
      // passes takes a lane below those columns, one lane an edge.
      const boxes = [...pos.values()], bottom = h - o.pad;
      let lanes = 0;
      const skips = live.filter(e => pos.get(e.to).col - pos.get(e.from).col > 1);
      // The channels of the gap before column i: its skip edges' after its sources'.
      const into = i => skips.filter(e => pos.get(e.to).col === i), width = i => (sources[i - 1]?.length || 0) + into(i).length + 1;
      for (const e of live) {
        const a = pos.get(e.from), b = pos.get(e.to), list = sources[a.col];
        const y1 = a.y + Math.min(a.h / 2, 16), y2 = b.y + Math.min(b.h / 2, 16), x1 = a.x + cw;
        if (b.col > a.col) {
          const x2 = b.x, gx = x1 + o.colGap * (list.findIndex(n => n.key === e.from) + 1) / width(a.col + 1);
          const skip = b.col - a.col > 1, cx = skip ? x2 - o.colGap + o.colGap * (sources[b.col - 1].length + into(b.col).indexOf(e) + 1) / width(b.col) : gx;
          const between = skip ? boxes.filter(p => p.col > a.col && p.col < b.col) : [];
          let d = `M${x1} ${y1}H${cx}V${y2}H${x2 - 1}`;
          if (between.some(p => y1 >= p.y - 2 && y1 <= p.y + p.h + 2)) {
            const ly = Math.max(...between.map(p => p.y + p.h)) + o.gap + lanes++ * 8;
            d = `M${x1} ${y1}H${gx}V${ly}H${cx}V${y2}H${x2 - 1}`;
            h = Math.max(h, ly + o.pad, bottom + o.pad);
          }
          svg += edge(d, e, head(x2, y2, 1, e.on));
        } else {
          // Back or across within a column: out the right side and round.
          const rx = x1 + o.colGap / 3;
          svg += edge(`M${x1} ${y1}H${rx}V${y2}H${b.x + cw + 1}`, e, head(b.x + cw, y2, -1, e.on));
        }
      }
    } else {
      // The tree under each first source, in layer order.
      const order = cols.flat(), parent = new Map(), kids = new Map(order.map(n => [n.key, []]));
      for (const n of order) {
        const e = live.find(x => x.to === n.key && order.indexOf(byKey.get(x.from)) < order.indexOf(n));
        if (e) { parent.set(n.key, e); kids.get(e.from).push(n); }
      }
      let y = o.pad;
      // `from` is where the rail starts: the source's bottom edge for its
      // first child, the previous child's arrow for each later one, so no
      // two rails share a segment.
      const place = (n, d, from) => {
        const x = o.pad + d * o.indent, w = inner - d * o.indent;
        const extra = live.filter(e => e.to === n.key && e !== parent.get(n.key))
          .map(e => 'Also from ' + byKey.get(e.from).title + (e.dashed ? ' (unconfirmed)' : ''));
        const b = box({ ...n, lines: [...(n.lines || []), ...extra] }, x, y, w, o);
        const e = parent.get(n.key), my = y + Math.min(b.h / 2, 16);
        b.mid = my;
        if (e) {
          const rx = x - o.indent / 2;
          svg += edge(`M${rx} ${from}V${my}H${x - 1}`, e, head(x, my, 1, e.on));
        }
        svg += b.svg;
        y += b.h + o.gap;
        let next = y - o.gap;
        for (const k of kids.get(n.key)) next = place(k, d + 1, next);
        return b.mid;
      };
      for (const n of order) if (!parent.has(n.key)) place(n, 0, 0);
      h = y - o.gap + o.pad;
    }
    return { svg, w: o.width, h: Math.ceil(h) };
  };

  // The banded flow (flow's `bands`). Band labels sit in a left gutter on
  // alternate washes; a box's column is its layer among the top-level nodes,
  // and edges keep flow's routing: a channel a source in the gap after its
  // column.
  const BAND_WASH = 'fill-[color-mix(in_oklab,var(--color-base-content)_4%,transparent)]';
  const BAND_TITLE = 'fill-[var(--color-base-content)]';
  const BAND_NOTE = 'fill-[color-mix(in_oklab,var(--color-base-content)_60%,transparent)]';
  const banded = (nodes, edges, o) => {
    const byKey = new Map(nodes.map(n => [n.key, n]));
    const host = n => n.within && byKey.has(n.within) && n.within !== n.key ? host(byKey.get(n.within)) : n;
    const top = nodes.filter(n => host(n) === n);
    const inner = new Map(top.map(n => [n.key, nodes.filter(m => m !== n && host(m) === n)]));
    // An edge to or from an inner node is drawn to its host's box, once.
    const seen = new Set(), live = [];
    for (const e of edges) {
      if (!byKey.has(e.from) || !byKey.has(e.to)) continue;
      const from = host(byKey.get(e.from)).key, to = host(byKey.get(e.to)).key, k = from + '>' + to;
      if (from === to || seen.has(k)) continue;
      seen.add(k); live.push({ ...e, from, to });
    }
    const bands = o.bands.map(b => ({ key: b.key, label: b.label || b.key, note: b.note || '' }));
    if (top.some(n => !bands.some(b => b.key === n.band))) bands.push({ key: undefined, label: 'Other', note: '' });
    const bandOf = n => { const i = bands.findIndex(b => b.key === n.band); return i < 0 ? bands.length - 1 : i; };
    const { cols } = layers(top, live), colOf = new Map();
    cols.forEach((c, i) => c.forEach(n => colOf.set(n.key, i)));
    const rowGap = 8, cellPad = 10;
    // A box with its inner boxes, drawn below its own text.
    const cellH = (n, w) => boxHeight(n, w) + inner.get(n.key).reduce((s, m) => s + boxHeight(m, w - 2 * PAD) + PAD, 0);
    const cell = (n, x, y, w, extra = []) => {
      const own = { ...n, lines: [...(n.lines || []), ...extra] }, h = cellH(own, w);
      let svg = box(own, x, y, w, { ...o, h }).svg, iy = y + boxHeight(own, w);
      for (const m of inner.get(n.key)) { svg += box(m, x + PAD, iy, w - 2 * PAD, o).svg; iy += boxHeight(m, w - 2 * PAD) + PAD; }
      return { svg, h };
    };
    const label = (b, x, y, w) => {
      let svg = '', ty = y + T;
      for (const l of wrap(b.label, w, 13)) { svg += `<text x="${x}" y="${ty}" font-size="13" font-weight="700" class="${BAND_TITLE}">${esc(l)}</text>`; ty += 13 * LEAD; }
      ty += S - T + 2;
      for (const l of b.note ? wrap(b.note, w, S) : []) { svg += `<text x="${x}" y="${ty}" font-size="${S}" class="${BAND_NOTE}">${esc(l)}</text>`; ty += S * LEAD; }
      return { svg, h: ty - y - S * LEAD + 6 };
    };
    const inner_w = o.width - 2 * o.pad;
    let svg = '', y = o.pad;
    if (o.columns) {
      const gutter = Math.round(Math.min(160, Math.max(96, inner_w * 0.13))), n = Math.max(1, cols.length);
      const cw = (inner_w - gutter - o.colGap * (n - 1)) / n, x0 = o.pad + gutter, pos = new Map();
      bands.forEach((b, bi) => {
        const members = top.filter(m => bandOf(m) === bi);
        if (!members.length) return;
        const lab = label(b, o.pad + 8, y + cellPad, gutter - 16);
        let body = '', rowH = lab.h;
        for (let c = 0; c < n; c++) {
          let cy = y + cellPad;
          for (const m of cols[c].filter(k => bandOf(k) === bi)) {
            const x = x0 + c * (cw + o.colGap), d = cell(m, x, cy, cw);
            body += d.svg; pos.set(m.key, { x, y: cy, h: d.h, col: c }); cy += d.h + o.gap;
          }
          rowH = Math.max(rowH, cy - o.gap - y - cellPad);
        }
        const h = rowH + 2 * cellPad;
        svg += `<rect x="${o.pad}" y="${y}" width="${inner_w}" height="${h}" rx="8" class="${bi % 2 ? 'fill-transparent' : BAND_WASH}"/>` + lab.svg + body;
        y += h + rowGap;
      });
      const sources = cols.map(col => col.filter(m => live.some(e => e.from === m.key)));
      for (const e of live) {
        const a = pos.get(e.from), b = pos.get(e.to), list = sources[a.col];
        const y1 = a.y + Math.min(a.h / 2, 16), y2 = b.y + Math.min(b.h / 2, 16), x1 = a.x + cw;
        if (b.col > a.col) {
          const gx = x1 + o.colGap * (list.findIndex(m => m.key === e.from) + 1) / (list.length + 1);
          const cx = b.col - a.col > 1 ? b.x - o.colGap / 2 : gx;
          svg += edge(`M${x1} ${y1}H${cx}V${y2}H${b.x - 1}`, e, head(b.x, y2, 1));
        } else {
          const rx = x1 + o.colGap / 3;
          svg += edge(`M${x1} ${y1}H${rx}V${y2}H${b.x + cw + 1}`, e, head(b.x + cw, y2, -1));
        }
      }
      y -= rowGap;
    } else {
      bands.forEach((b, bi) => {
        const members = cols.flat().filter(m => bandOf(m) === bi);
        if (!members.length) return;
        const lab = label(b, o.pad + 2, y, inner_w - 4);
        svg += lab.svg; y += lab.h + 4;
        for (const m of members) {
          const from = live.filter(e => e.to === m.key).map(e => byKey.get(e.from).title + (e.dashed ? ' (unconfirmed)' : ''));
          const d = cell(m, o.pad, y, inner_w, from.length ? ['From ' + from.join(', ')] : []);
          svg += d.svg; y += d.h + o.gap;
        }
        y += 10;
      });
      y -= o.gap + 10;
    }
    return { svg, w: o.width, h: Math.ceil(y + o.pad) };
  };

  // A chain: nodes in order as boxes in rows, left to right, an arrow from
  // each to the next, and from a row's last box down to the next row's first.
  // The rows hold as many boxes as `width` fits at `min` or wider, balanced
  // so no row is left with one, so the whole chain shows at any width with no
  // scroll: nine steps are three rows of three on a phone, one row on a desk.
  // A row's boxes share its tallest box's height.
  const chain = (nodes, opts = {}) => {
    const o = { width: 600, min: 96, gap: 18, rowGap: 18, pad: 2, sel: '', then: '', ...opts };
    // opts.then is each arrow's title-tip: what the step from one box to the next means.
    const arrow = (d, end) => edge(d, { tip: o.then }, end);
    const n = nodes.length, inner = o.width - 2 * o.pad;
    if (!n) return { svg: '', w: o.width, h: 0, per: 0 };
    const fit = Math.max(1, Math.floor((inner + o.gap) / (o.min + o.gap)));
    const per = Math.ceil(n / Math.ceil(n / fit));
    const cw = (inner - o.gap * (per - 1)) / per;
    let svg = '', y = o.pad, last = null;
    for (let r = 0; r * per < n; r++) {
      const row = nodes.slice(r * per, (r + 1) * per), h = Math.max(...row.map(k => boxHeight(k, cw)));
      row.forEach((k, i) => {
        const x = o.pad + i * (cw + o.gap);
        if (i) svg += arrow(`M${x - o.gap} ${y + h / 2}H${x - 1}`, head(x, y + h / 2, 1));
        else if (last) { const d = `M${last.x + cw / 2} ${last.y}V${last.y + o.rowGap / 2}H${x + cw / 2}V${y - 1}`; svg += arrow(d, head(x + cw / 2, y, 0)); }
        svg += box(k, x, y, cw, { ...o, h }).svg;
        last = { x, y: y + h };
      });
      y += h + o.rowGap;
    }
    return { svg, w: o.width, h: Math.ceil(y - o.rowGap + o.pad + (nodes.some(k => k.mark?.n) ? MARK : 0)), per };
  };

  const rows = (tree, depth = 0, out = []) => {
    if (!tree) return out;
    out.push({ node: tree, key: tree.key, depth });
    (tree.children || []).forEach(k => rows(k, depth + 1, out));
    return out;
  };
  const find = (tree, key, path = []) => {
    if (!tree || key == null || key === '') return null;
    if (tree.key === key) return { node: tree, path };
    for (const k of tree.children || []) { const f = find(k, key, [...path, tree]); if (f) return f; }
    return null;
  };
  const step = (list, key, dir) => {
    const keyed = list.filter(r => r.key != null), i = keyed.findIndex(r => r.key === key);
    return i < 0 ? '' : keyed[(i + dir + keyed.length) % keyed.length].key;
  };
  const keyAt = e => e?.target?.closest?.('[data-node]')?.getAttribute('data-node') || '';
  // The keyed line of the tapped box a tap is nearest, since a line is shorter
  // than a finger; '' where the title or the sub is nearer, or no text is
  // within a finger's reach of it.
  const lineAt = e => {
    const box = e?.target?.closest?.('[data-node]');
    if (!box || !Number.isFinite(e.clientY)) return '';
    const off = t => { const r = t.getBoundingClientRect(); return Math.abs(e.clientY - (r.top + r.bottom) / 2); };
    const near = [...box.querySelectorAll('text')].map(t => ({ t, d: off(t) })).sort((a, b) => a.d - b.d)[0];
    return near && near.d <= 22 && near.t.getAttribute('data-line') || '';
  };

  // ── tiles: a two-level tree too broad for boxes at phone width ──────────
  // The one layout here that returns HTML, so its labels are set by the
  // browser and it needs no width. tree is { title, icon?, children: groups },
  // a group { key?, title, icon?, img?, tone?, children: leaves }, a leaf { key,
  // title, icon?, img?, mask?, tone?, tip?, count?, dim?, leaves?, within? };
  // `img` is an image address drawn in the icon's place, and `mask` one drawn
  // in the tile's ink. `count` sits at the tile's right, `dim` fades a tile a
  // search left out, `leaves` marks one that goes to another view, and
  // `within` steps a leaf in under the one above it. A root with no key opens
  // nothing and is drawn as a plain label. A keyed group or leaf is a button stamped
  // data-node, for keyAt; `tip` is its title-tip; opts.sel marks one key as
  // current. Phone behaviour: where its container is under 80rem each group
  // is its head followed by its leaves, wrapping as lines of tiles, so
  // nothing scrolls sideways; from 80rem the root sits over a bus and each
  // group is a column, its leaves on a rail beneath it. opts.compact makes
  // the narrow form a matrix: a row per group, its name at the left and its
  // leaves as squares holding their marks alone, for a tree whose labelled
  // tiles would run past a phone screen; the caller names a square on tap.
  // opts.headWidth, a width class, replaces the names' w-28 where every name
  // is short, which leaves room for more squares to a row. opts.words leaves
  // the leaves' marks out of the narrow form, for a tree whose names alone
  // just fit a phone's first screen.
  const TILE = {
    root: 'bg-neutral border-neutral text-neutral-content',
    neutral: 'bg-base-200 border-base-300 text-base-content',
    plain: 'bg-base-100 border-base-300 text-base-content',
    primary: 'bg-primary/15 border-[color-mix(in_oklab,var(--color-primary)_60%,var(--color-base-100))] text-base-content',
    accent: 'bg-accent/15 border-[color-mix(in_oklab,var(--color-accent)_60%,var(--color-base-100))] text-base-content',
    secondary: 'bg-secondary/15 border-[color-mix(in_oklab,var(--color-secondary)_60%,var(--color-base-100))] text-base-content',
    ghost: 'bg-base-100 border-dashed border-[color-mix(in_oklab,var(--color-base-content)_35%,var(--color-base-100))] text-base-content/70',
  };
  const LINE = 'bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]';
  // o.small draws the tile as a square holding its mark alone where the
  // container is under 80rem, its title kept as the accessible name; from
  // 80rem it is the labelled tile.
  const tile = (n, o = {}, extra = '') => {
    const on = n.key != null && n.key === o.sel;
    // A node's own mark, where it has one, stands before its glyph would.
    // `mask` is a mark drawn in the tile's own ink, so it reads on a dark head.
    const mark = n.mask ? `<span class="inline-block size-4 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]" style="--mark:url(&quot;${esc(n.mask)}&quot;)" aria-hidden="true"></span>`
      : n.img ? `<img src="${esc(n.img)}" alt="" class="size-4 shrink-0">` : n.icon ? `<i class="ph ${esc(n.icon)} shrink-0" aria-hidden="true"></i>` : '';
    const body = mark + `<span class="truncate${o.small ? ' hidden @7xl:inline' : ''}">${esc(n.title)}</span>`
      + (n.count ? `<span class="ml-auto pl-1 tabular-nums${o.small ? ' hidden @7xl:inline' : ''}">${esc(n.count)}</span>` : '')
      + (n.leaves ? '<i class="ph ph-arrow-right shrink-0' + (n.count ? '' : ' ml-auto') + '" aria-hidden="true"></i>' : '');
    const size = o.small ? 'size-8 justify-center text-base @7xl:size-auto @7xl:h-7 @7xl:justify-start @7xl:px-1.5 @7xl:text-sm' : 'h-7 px-1.5 text-sm';
    const cls = `inline-flex items-center gap-1 min-w-0 max-w-full rounded-md border leading-5 ${size} ${TILE[n.tone] || TILE.plain}${n.dim ? ' opacity-30' : ''}${on ? ' ring-2 ring-[var(--color-primary)]' : ''} ${extra}`;
    const tip = n.tip && !o.small ? ` data-title-tip="${esc(n.tip)}"` : '';
    const name = o.small ? ` aria-label="${esc(n.title)}"` : '';
    return n.key != null
      ? `<button type="button" data-node="${esc(n.key)}" aria-current="${on ? 'true' : 'false'}"${tip}${name} class="${cls} cursor-pointer hover:border-primary focus-visible:border-primary">${body}</button>`
      : `<span${tip}${name} class="${cls}">${body}</span>`;
  };
  const tiles = (tree, opts = {}) => {
    const o = { sel: '', label: '', compact: false, ...opts }, groups = tree?.children || [];
    // A leaf's own piece of the rail: across to it, and up to the leaf above.
    const onRail = `@7xl:w-full @7xl:relative @7xl:before:absolute @7xl:before:-left-2 @7xl:before:top-1/2 @7xl:before:w-2 @7xl:before:h-px @7xl:before:bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]`
      + ` @7xl:after:absolute @7xl:after:-left-2 @7xl:after:bottom-1/2 @7xl:after:h-8 @7xl:first:after:h-[1.125rem] @7xl:after:w-px @7xl:after:bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]`;
    // A column's piece of the bus: a tick down to its head, and the line to
    // its neighbours, which the first and last columns cut at their tick.
    const onBus = `@7xl:relative @7xl:pt-4 @7xl:px-1 @7xl:before:absolute @7xl:before:top-0 @7xl:before:inset-x-0 @7xl:before:h-px @7xl:before:bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]`
      + ` @7xl:first:before:left-4 @7xl:last:before:right-auto @7xl:last:before:w-4`
      + ` @7xl:after:absolute @7xl:after:top-0 @7xl:after:left-4 @7xl:after:h-4 @7xl:after:w-px @7xl:after:bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]`;
    // Labelled tiles stand 24px tall under 80rem, not the tile's own 28, so a
    // tree of 50 leaves ends within a phone's first screen.
    const low = '!h-6 @7xl:!h-7';
    // Compact: under 80rem a group is one row, its mark and name at the left
    // and its leaves as squares holding their marks alone.
    const head = g => o.compact
      ? tile(g, o, 'font-medium ' + (o.headWidth || 'w-28') + ' shrink-0 !px-0 !bg-transparent !border-transparent @7xl:w-auto @7xl:!px-1.5 @7xl:!bg-neutral @7xl:!border-neutral @7xl:text-neutral-content')
      : tile({ tone: 'root', ...g }, o, 'font-medium ' + low);
    const leaves = o.compact ? 'flex flex-wrap gap-0.5 flex-1 min-w-0 @7xl:flex-none @7xl:flex-nowrap' : 'contents';
    const cols = groups.map(g => `<div role="group" aria-label="${esc(g.title)}" data-part="group" class="flex ${o.compact ? 'items-start gap-1.5' : 'flex-wrap items-center gap-1' + (o.words ? ' gap-y-px' : '')} min-w-0 @7xl:flex-col @7xl:flex-nowrap @7xl:items-stretch @7xl:gap-1 ${onBus}">`
      + head(g)
      + `<div class="${leaves} @7xl:flex @7xl:flex-col @7xl:gap-1 @7xl:ml-3 @7xl:pl-2 @7xl:min-w-0">${(g.children || []).map(l => tile(l, { ...o, small: o.compact }, (o.words ? '@max-7xl:[&>i:first-child]:hidden ' : '') + onRail + (o.compact ? '' : ' ' + low) + (l.within ? ' @7xl:ml-5 @7xl:!w-[calc(100%-1.25rem)] @7xl:before:!-left-7 @7xl:before:!w-7 @7xl:after:!-left-7' : ''))).join('')}</div></div>`).join('');
    return `<div class="@container" role="group"${o.label ? ` aria-label="${esc(o.label)}"` : ''}>`
      + `<div class="hidden @7xl:flex flex-col items-center">${tile({ tone: 'root', ...tree, children: null }, o, 'font-semibold px-3' + (tree.key == null ? ' !bg-transparent !border-transparent !text-base-content' : ''))}<span class="h-3 w-px ${LINE}"></span></div>`
      + `<div class="flex flex-col ${o.words ? 'gap-px' : o.compact ? 'gap-1' : 'gap-2'} @7xl:grid @7xl:grid-flow-col @7xl:auto-cols-fr @7xl:gap-0 @7xl:items-start">${cols}</div></div>`;
  };

  window.Diagram = { TONES, esc, wrap, boxHeight, box, elbow, rail, org, flow, chain, layers, rows, find, step, keyAt, lineAt, tile, tiles };
})();
