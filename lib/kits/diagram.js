// diagram.js — a small SVG kit for the figures the Web Tools app generates: tones from daisyUI's colour tokens, wrapped text, boxes, orthogonal edges, and an org-chart layout with a phone variant.
// The first figure drawn with it is the Map's Overview › Structure chart
// (alpineComponents/map.js, structureFig). Inquiry diagram-kit-o08dnw in
// web-tools-private's tracker records what the kit is for and what joins it.
//
// The kit returns SVG markup as strings, for x-html: an Alpine <template>
// inside <svg> draws nothing (html-style mechanics). It holds no state and
// touches no DOM, so node tests can call it. Colour is Tailwind classes over
// daisyUI's colour variables (fill-[var(--color-primary)]), so a figure follows
// the theme with no colour literals. Text width is estimated from the font
// size, not measured, so a label wraps a little early rather than overflows.
//
// window.Diagram exposes:
//   TONES                         tone name → { box, title, sub } class strings
//   esc(s)                        escape text for SVG markup
//   wrap(text, width, size)       words → lines that fit `width` at `size`
//   boxHeight(node, w)            the height box() will draw `node` at
//   box(node, x, y, w)            a labelled box: { svg, h }
//   elbow(x1, y1, x2, y2, mid)    a vertical-horizontal-vertical path's d
//   rail(x, y1, x2, y2)           a down-then-across path's d (an indented child)
//   org(tree, opts)               lay out and draw a tree: { svg, w, h }
//   rows(tree)                    the tree as list rows: [{ node, key, depth }]
//   find(tree, key)               a node by key, with its ancestors: { node, path }
//   step(rows, key, dir)          the key of the keyed row dir (+1 or -1) away
//   keyAt(event)                  the data-node key a tap or key press landed on
//
// SELECTION, shared by every figure with a detail. A node with a `key` is
// stamped data-node="<key>" and drawn as a button; org(tree, { sel }) draws
// the node whose key is `sel` in the primary stroke. The host keeps the
// selected key (the Map keeps it in the address), answers a tap with keyAt,
// and draws the detail itself. rows() feeds the phone's list, the same
// nodes in reading order with their depth, so the list and the chart are
// one tree and select one key.
//
// A node is { key?, title, sub?, lines?, tone?, addr?, tip?, children?, cols?, span? }.
// `sub` is a second line in a smaller face, `lines` are further small lines
// (wrapped), `addr` is stamped as data-addr so the host routes a tap, `tip`
// becomes the box's <title>. `cols: 2` lays the node's children in two
// balanced columns; `span` weights a top-level column's width.
(() => {
  // Escaping is the ambient bundle's (lib/vanilla-bundle.js), read at call time.
  const esc = s => window.esc(s);

  // Each tone is a daisyUI colour at a low fill and a firmer stroke, so boxes
  // read as groups in light and dark themes alike. daisyUI's colours are CSS
  // variables rather than Tailwind theme colours on these pages, so each class
  // names its variable (fill-primary would generate no rule).
  const TONES = {
    neutral: { box: 'fill-[var(--color-base-200)] stroke-[color-mix(in_oklab,var(--color-base-content)_25%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    root: { box: 'fill-[var(--color-neutral)] stroke-[var(--color-neutral)]', title: 'fill-[var(--color-neutral-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-neutral-content)_80%,transparent)]' },
    primary: { box: 'fill-[color-mix(in_oklab,var(--color-primary)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-primary)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    secondary: { box: 'fill-[color-mix(in_oklab,var(--color-secondary)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-secondary)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    accent: { box: 'fill-[color-mix(in_oklab,var(--color-accent)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-accent)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
    info: { box: 'fill-[color-mix(in_oklab,var(--color-info)_10%,transparent)] stroke-[color-mix(in_oklab,var(--color-info)_60%,transparent)]', title: 'fill-[var(--color-base-content)]', sub: 'fill-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' },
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
      while (word.length > max) { if (line) { out.push(line); line = ''; } out.push(word.slice(0, max - 1) + '-'); word = word.slice(max - 1); }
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
      lines: (node.lines || []).flatMap(l => wrap(l, inner, S)),
    };
  };
  const boxHeight = (node, w) => {
    const f = faces(node, w);
    return Math.ceil(PAD * 2 + f.title.length * T * LEAD + (f.sub.length + f.lines.length) * S * LEAD);
  };

  const box = (node, x, y, w, o = {}) => {
    const f = faces(node, w), h = boxHeight(node, w), tone = TONES[node.tone] || TONES.neutral;
    let ty = y + PAD + T, out = '';
    for (const l of f.title) { out += `<text x="${x + PAD}" y="${ty}" font-size="${T}" font-weight="600" class="${tone.title}">${esc(l)}</text>`; ty += T * LEAD; }
    ty += S - T;
    // A sub that is an address or a path is set in the mono face; words are not.
    const mono = /^\S+$/.test(String(node.sub || '').trim()) && /[/?=.]/.test(node.sub) ? ' font-mono' : '';
    for (const l of f.sub) { out += `<text x="${x + PAD}" y="${ty}" font-size="${S}" class="${tone.sub}${mono}">${esc(l)}</text>`; ty += S * LEAD; }
    for (const l of f.lines) { out += `<text x="${x + PAD}" y="${ty}" font-size="${S}" class="${tone.sub}">${esc(l)}</text>`; ty += S * LEAD; }
    // A keyed node selects; an unkeyed one with an address routes. Either is
    // a control, so it takes the focus and answers a hover.
    const on = node.key != null && node.key === o.sel;
    const link = node.key != null
      ? ` data-node="${esc(node.key)}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(node.title)}" class="group cursor-pointer outline-none"`
      : node.addr ? ` data-addr="${esc(node.addr)}" role="link" tabindex="0" class="group cursor-pointer"` : '';
    const hover = link ? ' group-hover:stroke-[var(--color-primary)] group-focus-visible:stroke-[var(--color-primary)]' : '';
    const ring = on ? ' !stroke-[var(--color-primary)]' : '';
    const svg = `<g${link}>${node.tip || node.addr ? `<title>${esc(node.tip || node.addr)}</title>` : ''}`
      + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="${tone.box}${hover}${ring}" stroke-width="${on ? 3 : 1.25}"/>${out}</g>`;
    return { svg, h };
  };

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

  window.Diagram = { TONES, esc, wrap, boxHeight, box, elbow, rail, org, rows, find, step, keyAt };
})();
