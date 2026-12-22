// reach-figures.js: figures for a Search dashboard of what a search reaches,
// as SVG strings; no app surface draws them yet. A search moves material through four layers, and each figure
// draws one or more of them apart from the rest:
//
//   exists    what a lane holds, by month (state/search-reach.json)
//   loaded    the months a search reads, and the bytes that costs
//   matched   the hits among what was loaded
//   drawn     the hits a list shows, its first page
//
// Pure and DOM-free, in diagram.js's convention (inquiry diagram-kit-o08dnw in
// web-tools-private's tracker): each function returns markup for x-html,
// since an Alpine <template> inside <svg> draws nothing, and colour is
// daisyUI's colour variables, so a figure follows the theme. A host keeps the
// state (the range, the query, the hovered mark) and hands it in.
//
// The violin is the range control from the owner's CodePen "Violin range
// component" (Mark-E/pen/WbvJaJG), ported without React: a month axis whose
// thickness is the lane's bulk that month, two handles choosing the months to
// load, and the chosen span filled. The pen's source could not be fetched
// when this was written (2026-12-12), so the port follows the owner's
// description rather than the pen's code.
//
// window.ReachFigures exposes:
//   months(from, to)                 every YYYY-MM from `from` through `to`
//   bytes(n)                         a byte count as 3.2 MB, 640 KB
//   violin(lane, opts)               the range violin: { svg, w, h, x(month) }
//   ticks(points, opts)              hits over time as ticks: { svg, w, h }
//   field(files, opts)               every file as a dot, hits lit: { svg, w, h, points }
//   layers(rows, opts)               exists ⊃ loaded ⊃ matched ⊃ drawn bars: { svg, w, h }
//   nearest(points, x, y, r)         the point within r of (x, y), or null
(() => {
  // Escaping is the ambient bundle's (lib/vanilla-bundle.js), read at call time.
  const esc = s => window.esc(s);
  const C = {
    on: 'fill-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] stroke-[var(--color-primary)]',
    off: 'fill-[color-mix(in_oklab,var(--color-base-content)_12%,transparent)] stroke-[color-mix(in_oklab,var(--color-base-content)_30%,transparent)]',
    axis: 'stroke-[color-mix(in_oklab,var(--color-base-content)_25%,transparent)]',
    text: 'fill-[color-mix(in_oklab,var(--color-base-content)_65%,transparent)]',
    strong: 'fill-[var(--color-base-content)]',
    hit: 'stroke-[var(--color-accent)]',
    hitDim: 'stroke-[color-mix(in_oklab,var(--color-accent)_35%,transparent)]',
    handle: 'fill-[var(--color-base-100)] stroke-[var(--color-primary)]',
  };

  function months(from, to) {
    const out = [];
    let [y, m] = String(from).split('-').map(Number);
    const [ty, tm] = String(to).split('-').map(Number);
    if (!y || !ty) return out;
    while (y < ty || (y === ty && m <= tm)) {
      out.push(y + '-' + String(m).padStart(2, '0'));
      if (++m > 12) { m = 1; y++; }
    }
    return out;
  }

  function bytes(n) {
    n = +n || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + ' MB';
    if (n >= 1e3) return Math.round(n / 1e3) + ' KB';
    return n + ' B';
  }

  // A smooth closed outline through the month centres, mirrored about the
  // midline: Catmull-Rom converted to cubic Béziers, which passes through
  // every month's own thickness rather than averaging it away.
  function smooth(pts) {
    if (pts.length < 2) return pts.length ? `M ${pts[0][0]} ${pts[0][1]}` : '';
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }

  /**
   * The range violin. `lane` is { months: { 'YYYY-MM': { [measure]: n, bytes } } };
   * opts: { axis: [from, to] (the shared clock), measure ('words' | 'chats' | …),
   * sel: [from, to] or null, w, h, max (the measure's scale, shared across
   * lanes so two violins compare), label (left), ticks: [{ month, n }] drawn
   * inside the body, handles (default true) }.
   */
  function violin(lane, opts = {}) {
    const ax = months(...opts.axis);
    const w = opts.w || 640, h = opts.h || 64, pad = 10, mid = h / 2;
    const step = (w - pad * 2) / Math.max(1, ax.length);
    const x = (m) => pad + (ax.indexOf(m) + 0.5) * step;
    const val = (m) => +(lane?.months?.[m]?.[opts.measure || 'words'] || 0);
    const max = opts.max || Math.max(1, ...ax.map(val));
    const half = (m) => { const v = val(m); return v ? Math.max(1.5, Math.sqrt(v / max) * (mid - 4)) : 0; };
    const have = ax.filter(m => lane?.months?.[m]);
    const out = [];
    if (have.length) {
      // One outline per run of consecutive months, so a gap in the archive
      // reads as a gap rather than a pinch.
      const runs = [];
      for (const m of ax) { if (lane.months[m]) { const r = runs.at(-1); if (r && ax.indexOf(r.at(-1)) === ax.indexOf(m) - 1) r.push(m); else runs.push([m]); } }
      const [sa, sb] = opts.sel || [];
      for (const run of runs) {
        const top = run.map(m => [x(m), mid - half(m)]), bot = run.map(m => [x(m), mid + half(m)]).reverse();
        const l = x(run[0]) - step / 2, r = x(run.at(-1)) + step / 2;
        const shape = smooth([[l, mid - half(run[0]) * 0.6], ...top, [r, mid - half(run.at(-1)) * 0.6]])
          + ' L ' + smooth([[r, mid + half(run.at(-1)) * 0.6], ...bot, [l, mid + half(run[0]) * 0.6]]).slice(2) + ' Z';
        out.push(`<path d="${shape}" class="${C.off}" stroke-width="1"/>`);
        if (sa && sb) {
          const cl = Math.max(l, x(sa) - step / 2), cr = Math.min(r, x(sb) + step / 2);
          if (cr > cl) {
            const id = 'clip-' + (opts.id || 'v') + '-' + run[0];
            out.push(`<clipPath id="${id}"><rect x="${cl}" y="0" width="${cr - cl}" height="${h}"/></clipPath>`);
            out.push(`<path d="${shape}" class="${C.on}" stroke-width="1" clip-path="url(#${id})"/>`);
          }
        }
      }
    }
    for (const t of opts.ticks || []) {
      if (!t.n || ax.indexOf(t.month) < 0) continue;
      const hh = Math.min(mid - 3, 3 + Math.sqrt(t.n) * 2.2);
      out.push(`<path d="M ${x(t.month)} ${mid - hh} V ${mid + hh}" class="${t.dim ? C.hitDim : C.hit}" stroke-width="3" stroke-linecap="round"/>`);
    }
    if (opts.sel && opts.handles !== false) {
      for (const [i, m] of opts.sel.entries()) {
        const hx = x(m) + (i ? step / 2 : -step / 2);
        out.push(`<g data-handle="${i ? 'to' : 'from'}" class="cursor-ew-resize"><rect x="${hx - 6}" y="2" width="12" height="${h - 4}" rx="6" class="${C.handle}" stroke-width="2"/>`
          + `<path d="M ${hx - 1.5} ${mid - 6} V ${mid + 6} M ${hx + 1.5} ${mid - 6} V ${mid + 6}" class="${C.hit.replace('accent', 'primary')}" stroke-width="1"/></g>`);
      }
    }
    return { svg: `<svg viewBox="0 0 ${w} ${h}" width="100%" class="block touch-none select-none" role="img" aria-label="${esc(opts.label || 'bulk by month')}">${out.join('')}</svg>`,
             w, h, x, step, pad, axis: ax };
  }

  /**
   * Hits over time as ticks, the session view's chrono ticks laid on a clock.
   * points: [{ at: 'YYYY-MM-DD…', key, drawn }]; opts: { axis, w, h, hot }.
   * A drawn hit (on the list's page) is full strength, a matched one beyond
   * it is dim, and `hot` (a key) is lifted.
   */
  function ticks(points, opts = {}) {
    const ax = months(...opts.axis);
    const w = opts.w || 640, h = opts.h || 22, pad = 10;
    const step = (w - pad * 2) / Math.max(1, ax.length);
    const xAt = (at) => {
      const m = String(at).slice(0, 7), i = ax.indexOf(m);
      if (i < 0) return null;
      const day = +String(at).slice(8, 10) || 15;
      return pad + (i + (day - 0.5) / 31) * step;
    };
    const dim = [], on = [], hot = [];
    for (const p of points || []) {
      const px = xAt(p.at);
      if (px === null) continue;
      (p.key && p.key === opts.hot ? hot : p.drawn ? on : dim).push(`M ${px.toFixed(1)} 3 V ${h - 3}`);
    }
    const base = `<path d="M ${pad} ${h - 0.5} H ${w - pad}" class="${C.axis}" stroke-width="1"/>`;
    return { svg: `<svg viewBox="0 0 ${w} ${h}" width="100%" class="block" role="img" aria-label="hits over time">${base}`
      + `<path d="${dim.join(' ')}" class="${C.hitDim}" stroke-width="1"/>`
      + `<path d="${on.join(' ')}" class="${C.hit}" stroke-width="1.25"/>`
      + `<path d="${hot.join(' ')}" class="stroke-[var(--color-primary)]" stroke-width="2.5"/></svg>`, w, h };
  }

  /**
   * Every file as a dot, hits lit: the Growth chart's field turned to "which
   * of all files matched". files: [{ p, at: 'YYYY-MM-DD' (first seen), w (words) }];
   * opts: { lit: Set of paths, hot: path, w, h, axis }. Across is when the
   * file first appeared, up is its words on a log scale.
   */
  function field(files, opts = {}) {
    const w = opts.w || 640, h = opts.h || 180, pad = 14;
    const ax = months(...opts.axis);
    const step = (w - pad * 2) / Math.max(1, ax.length);
    const maxW = Math.max(10, ...files.map(f => f.w || 0));
    const ly = (n) => h - pad - (Math.log10(Math.max(1, n)) / Math.log10(maxW)) * (h - pad * 2);
    const lit = opts.lit || new Set();
    const points = [], dim = [], on = [];
    files.forEach((f, k) => {
      const i = ax.indexOf(String(f.at).slice(0, 7));
      if (i < 0) return;
      // A file's place inside its month is spread by its index, so a week's
      // batch of new files reads as a column rather than one dot.
      const px = pad + (i + 0.1 + ((k * 0.618) % 1) * 0.8) * step, py = ly(f.w);
      points.push({ x: px, y: py, f });
      (lit.has(f.p) ? on : dim).push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${lit.has(f.p) ? 3.5 : 2}"${f.p === opts.hot ? ' stroke-width="2"' : ''} class="${lit.has(f.p) ? 'fill-[var(--color-accent)] stroke-[var(--color-base-100)]' : 'fill-[color-mix(in_oklab,var(--color-base-content)_22%,transparent)]'}${f.p === opts.hot ? ' stroke-[var(--color-primary)]' : ''}"/>`);
    });
    const yl = [10, 100, 1000, 10000].filter(n => n <= maxW).map(n => `<text x="2" y="${ly(n) + 3}" class="${C.text} text-[9px]">${n >= 1000 ? n / 1000 + 'k' : n}</text>`);
    return { svg: `<svg viewBox="0 0 ${w} ${h}" width="100%" class="block" role="img" aria-label="files, hits lit">${yl.join('')}${dim.join('')}${on.join('')}</svg>`, w, h, points };
  }

  function nearest(points, x, y, r = 10) {
    let best = null, bd = r * r;
    for (const p of points || []) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d <= bd) { bd = d; best = p; } }
    return best;
  }

  /**
   * The four layers as nested bars, one row per lane. rows: [{ lane, exists,
   * loaded, matched, drawn, unit }] with counts in the lane's own unit; each
   * bar is a share of `exists` on a square-root scale, so a page of 25 drawn
   * hits stays visible beside thousands of sessions. opts: { w, rowH }.
   */
  function layers(rows, opts = {}) {
    const w = opts.w || 640, rowH = opts.rowH || 26, lab = opts.labelW ?? 0;
    const out = [];
    rows.forEach((r, i) => {
      const y = i * (rowH + 6), span = w - lab;
      const sx = (n) => r.exists ? Math.sqrt(Math.min(n, r.exists) / r.exists) * span : 0;
      const bars = [
        ['exists', r.exists, 'fill-[color-mix(in_oklab,var(--color-base-content)_10%,transparent)]'],
        ['loaded', r.loaded, 'fill-[color-mix(in_oklab,var(--color-primary)_35%,transparent)]'],
        ['matched', r.matched, 'fill-[color-mix(in_oklab,var(--color-accent)_55%,transparent)]'],
        ['drawn', r.drawn, 'fill-[var(--color-accent)]'],
      ];
      bars.forEach(([k, n, cls], j) => {
        const inset = j * 3;
        out.push(`<rect data-layer="${k}" x="${lab}" y="${y + inset}" width="${Math.max(n ? 2 : 0, sx(n)).toFixed(1)}" height="${rowH - inset * 2}" rx="3" class="${cls}"/>`);
      });
    });
    return { svg: `<svg viewBox="0 0 ${w} ${rows.length * (rowH + 6)}" width="100%" class="block" role="img" aria-label="exists, loaded, matched, drawn">${out.join('')}</svg>`, w, h: rows.length * (rowH + 6) };
  }

  window.ReachFigures = { months, bytes, violin, ticks, field, layers, nearest };
})();
