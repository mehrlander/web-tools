// usage-chart.js — a session's context and cost per prompt as one SVG chart,
// drawn from kits/session-usage.js's reading (SessionUsage.read or
// SessionUsage.fromExtract). The session view's Cost tab and the Compactions
// card draw with it, so the two show the same chart.
//
//   UsageChart.svg(u, W, o) -> the chart's SVG as a string, W pixels wide
//     o.ph        the panel's height (default 150)
//     o.combined  cost drawn with the context: the cost bars behind the
//                 context line, context on the left axis and dollars on the
//                 right, the two sharing gridlines. The left axis is in the
//                 line's hue and the bars are grey, so each axis reads as
//                 its series'. Its legend names each series and, where
//                 the row has room, gives the two cost entries their totals
//                 for the session: what the grey of the bars adds up to
//                 beside "normal cost", and the orange beside "idle
//                 re-load".
//     o.pick      the index in u.compactions to pick out (a tinted column and
//                 a filled mark), or -1 for none
//     o.href(c)   where a compaction's mark goes; by default its summary on
//                 pages/compactions.html
//   UsageChart.mark(host, u, k)  mark prompt k (or none, -1) in the chart
//                 drawn in host: the band across the panel and the dot on
//                 the line
//   UsageChart.at(e)             the prompt index under an event, or -1
//   UsageChart.HUES              the two series hues, { a, b }: blue for the
//                 context and what reading it costs, orange for an idle
//                 re-load. The Usage tab's bars take them from here, so one
//                 colour means one thing on both
//
// Pure string building and attribute setting; the host owns sizing, redraws
// and what a tap does. A string rather than an x-for, since an x-for inside
// <svg> draws nothing (html-style mechanics), and a string redraws at a new
// width in one go. Sized in the host's own pixels, so its text is the size it
// says. Hit areas carry data-k (the prompt's index) and a title-tip with its
// figures; compaction marks are links carrying data-cost-compaction and
// data-name (the summary's id). Its fill- and stroke- classes on theme colours
// compile because the pages that load it boot through lib/gh-boot.js, which
// registers the theme colours with Tailwind.
(function () {
  const money = (v) => {
    if (!Number.isFinite(v)) return '';
    return v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2);
  };
  const tok = (v) => v >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : v ? Math.round(v / 1000) + 'k' : '0';
  // Addresses and labels go into the markup through the page's one escape
  // (lib/vanilla-bundle.js).
  const attr = (v) => (window.esc ? window.esc(v) : String(v));
  const summaryHref = (c) => 'https://mehrlander.github.io/web-tools/pages/compactions.html#at=' + encodeURIComponent(c.name);

  // Reading the context, an idle re-load, a session's helpers.
  const HUES = { a: '#2a78d6', b: '#eb6834', c: '#1baf7a' };

  function svg(u, W, o = {}) {
    const ph = o.ph || 150;
    const hue = HUES;
    // The context line is drawn a touch lighter than its hue, so it sits
    // back from the marks on it and the bars behind it.
    const LINE = 0.55;
    const rows = u.prompts, n = rows.length || 1;
    const one = !!o.combined;
    // A session whose every prompt ran on a model with no price draws no cost:
    // zero dollars would say it was free.
    const free = rows.length > 0 && rows.every(r => r.unpriced && !r.cost);
    const cost = one && !free;
    const L = 46, R = cost ? 38 : 6, FS = 12;
    const t1 = one ? 18 : 22, h1 = ph;
    const foot = t1 + h1, xrow = one ? 16 : 24, H = foot + xrow;
    const pw = W - L - R, band = pw / n;
    const X = (k) => L + band * (k + 0.5);
    const f = (v) => Math.round(v * 10) / 10;
    // Ticks at 1, 2, 2.5 or 5 of a power of ten, about four to a panel and
    // two to a short one.
    const ticks = (max, h) => {
      if (!(max > 0)) return [0, 1];
      const raw = max / (h < 120 ? 2 : 4), p = 10 ** Math.floor(Math.log10(raw));
      const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw);
      const out = [];
      for (let v = 0; v < max + step * 0.999; v += step) out.push(+v.toPrecision(12));
      return out;
    };
    // Two intervals exactly, so two axes on one panel share their gridlines.
    const halves = (max) => {
      const raw = max / 2, p = 10 ** Math.floor(Math.log10(raw));
      const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw);
      return [0, step, +(2 * step).toPrecision(12)];
    };
    const cash = o.money || money;
    const usd = (v, step) => (o.money ? (v ? o.money(v) : '0') : '$' + (step < 1 ? v.toFixed(2) : v));
    const ctxMax = Math.max(1, ...rows.map(r => r.context || 0), ...u.compactions.map(c => c.before || 0));
    const t1s = one ? halves(ctxMax) : ticks(ctxMax, h1), y1max = t1s[t1s.length - 1];
    const costMax = Math.max(0.01, ...rows.map(r => r.cost + (r.agents || 0)));
    const t2s = cost ? halves(costMax) : [], y2max = t2s[t2s.length - 1], step2 = t2s[1] - t2s[0];
    const Y1 = (v) => t1 + h1 - (v / y1max) * h1;
    const Y2 = (v) => foot - (v / y2max) * h1;
    const ink = 'fill="currentColor"';
    const S = [];
    S.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="block select-none" font-size="${FS}" role="img" aria-label="${cost ? 'Context and cost of each prompt' : 'Context after each prompt'}">`);
    // Combined: one row of legend, each series named beside its swatch. A
    // bar is one prompt's cost in dollars at API list prices: grey, the
    // normal cost, for what it cost with the cache warm, and orange for what
    // re-loading the cache after an idle hour added. Each total follows its name while the row
    // has room, in whole dollars from ten up.
    if (one) {
      const tt = u.totals || {};
      const sum = o.money || ((v) => v >= 10 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + Math.max(0, v).toFixed(2));
      const entries = (full) => [
        ['line', 'context'],
        ...(!cost ? [] : [['bar', 'normal cost' + (full && Number.isFinite(tt.modelled) ? ' ' + sum(tt.modelled - (tt.reload || 0)) : '')]]),
        ...(rows.some(r => r.reload) ? [['idle', 'idle re-load' + (full && Number.isFinite(tt.reload) ? ' ' + sum(tt.reload) : '')]] : []),
        ...(cost && rows.some(r => r.agents) ? [['agents', 'helpers' + (full && Number.isFinite(tt.agents) ? ' ' + sum(tt.agents) : '')]] : []),
      ];
      const width = (es) => es.reduce((w, e) => w + 16 + e[1].length * 6 + 10, -10);
      const es = width(entries(true)) <= W ? entries(true) : entries(false);
      let lx = 0;
      for (const [kind, label] of es) {
        S.push(kind === 'line'
          ? `<line x1="${f(lx)}" x2="${f(lx + 12)}" y1="${t1 - 12}" y2="${t1 - 12}" stroke="${hue.a}" stroke-opacity="${LINE}" stroke-width="2" stroke-linecap="round"/>`
          : `<rect x="${f(lx + 1)}" y="${t1 - 17}" width="10" height="10" rx="2" ${kind === 'idle' ? `fill="${hue.b}"` : kind === 'agents' ? `fill="${hue.c}"` : `${ink} fill-opacity=".3"`}/>`);
        S.push(`<text data-usage-legend="${kind}" x="${f(lx + 16)}" y="${t1 - 8}" ${ink} fill-opacity=".7">${attr(label)}</text>`);
        lx += 16 + label.length * 6 + 10;
      }
    }
    // The panel's heading: chrome, in the text colour.
    if (!one) S.push(`<text x="0" y="${t1 - 10}" ${ink} fill-opacity=".75" font-weight="600">Context after each prompt</text>`);
    // Gridlines and their labels, recessive.
    for (const v of t1s) S.push(`<line x1="${L}" x2="${W - R}" y1="${f(Y1(v))}" y2="${f(Y1(v))}" stroke="currentColor" stroke-opacity=".12"/>`
      + `<text x="${L - 6}" y="${f(Y1(v) + 4)}" text-anchor="end" ${one ? `fill="${hue.a}"` : `${ink} fill-opacity=".55"`}>${tok(v)}</text>`);
    for (const v of t2s) S.push(`<text data-usage-right x="${W - R + 6}" y="${f(Y2(v) + 4)}" ${ink} fill-opacity=".55">${usd(v, step2)}</text>`);
    // The picked compaction's column, in the line's hue, under everything:
    // which drop the reader is looking at. At least 8px wide, so it shows
    // when the prompts are packed.
    const picked = o.pick >= 0 ? u.compactions[o.pick] : null;
    const pk = picked ? rows.findIndex(r => r.n === picked.prompt) : -1;
    if (pk >= 0) {
      const pw2 = Math.max(band, 8);
      S.push(`<rect data-usage-pick x="${f(X(pk) - pw2 / 2)}" y="${t1}" width="${f(pw2)}" height="${h1}" fill="${hue.a}" fill-opacity=".16" pointer-events="none"/>`);
    }
    // The marked prompt's band across the panel, under the marks.
    S.push(`<rect data-cost-band x="0" y="${t1}" width="${f(Math.max(band, 2))}" height="${foot - t1}" fill="currentColor" fill-opacity=".08" visibility="hidden" pointer-events="none"/>`);
    // Bars: the warm part from the axis, the idle re-load stacked on it, and
    // what the session's helpers used on that.
    if (cost) {
      const bw = band >= 4 ? band - Math.max(1, band * 0.25) : band * 0.85;
      rows.forEach((r, k) => {
        const x = f(X(k) - bw / 2), base = foot;
        const hr = (r.rest / y2max) * h1, hl = (r.reload / y2max) * h1;
        if (hr > 0) S.push(`<rect data-usage-bar x="${x}" y="${f(base - hr)}" width="${f(bw)}" height="${f(hr)}" ${ink} fill-opacity=".3"/>`);
        if (hl > 0) {
          const gap = hl > 3 && bw > 3 ? 1 : 0;
          S.push(`<rect x="${x}" y="${f(base - hr - hl)}" width="${f(bw)}" height="${f(Math.max(0, hl - gap))}" fill="${hue.b}"/>`);
        }
        const ha = ((r.agents || 0) / y2max) * h1;
        if (ha > 0) S.push(`<rect data-usage-agents x="${x}" y="${f(base - hr - hl - ha)}" width="${f(bw)}" height="${f(Math.max(0, ha - (ha > 3 && bw > 3 ? 1 : 0)))}" fill="${hue.c}"/>`);
      });
    }
    // The context line. A compaction draws the climb to the context it
    // compacted, then a dashed drop to where the prompt ended.
    const byPrompt = new Map();
    for (const c of u.compactions) if (c.prompt) (byPrompt.get(c.prompt) || byPrompt.set(c.prompt, []).get(c.prompt)).push(c);
    let d = '', pen = false;
    const drops = [];
    rows.forEach((r, k) => {
      if (r.context == null) return;
      const x = f(X(k));
      const cs = byPrompt.get(r.n) || [];
      if (cs.length && pen) {
        const top = Math.max(...cs.map(c => c.before || 0));
        d += `L${x},${f(Y1(top))} `;
        drops.push(`<line x1="${x}" x2="${x}" y1="${f(Y1(top))}" y2="${f(Y1(r.context))}" stroke="${hue.a}" stroke-opacity="${LINE}" stroke-width="1.5" stroke-dasharray="3 3"/>`);
        pen = false;
      }
      d += `${pen ? 'L' : 'M'}${x},${f(Y1(r.context))} `;
      pen = true;
    });
    S.push(`<path d="${d.trim()}" fill="none" stroke="${hue.a}" stroke-opacity="${LINE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`, ...drops);
    // The hover dot on the line.
    S.push(`<circle data-cost-dot r="3.5" cx="0" cy="0" fill="${hue.a}" class="stroke-base-100" stroke-width="1.5" visibility="hidden" pointer-events="none"/>`);
    // Prompt numbers under the bars, spaced to stay apart at any width.
    const every = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => s * band >= 26) || 1000;
    const xy = foot + (one ? 13 : 17);
    S.push(`<text x="${L - 6}" y="${xy}" text-anchor="end" ${ink} fill-opacity=".55">prompt</text>`);
    rows.forEach((r, k) => {
      // The first prompt is labelled too, where it clears the next label.
      if (r.n % every && !(r.n === 1 && (every - 1) * band >= 26)) return;
      S.push(`<text x="${f(X(k))}" y="${xy}" text-anchor="middle" ${ink} fill-opacity=".55">${r.n}</text>`);
    });
    // Hit areas, one per prompt, so a title-tip opens beside
    // the mark under the pointer. They carry the figures.
    const when = (iso) => {
      const t = new Date(iso);
      return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', '
        + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    };
    rows.forEach((r, k) => {
      const tip = [when(r.at), window.plural(r.steps, 'model step'),
                   r.context != null ? tok(r.context) + ' context' : '',
                   r.unpriced && !r.cost ? 'no price for its model' : cash(r.cost) + (r.reload ? ', ' + cash(r.reload) + ' of it idle re-load' : '')
                     + (r.unpriced ? ' (partly unpriced)' : ''),
                   r.agents ? 'helpers ' + cash(r.agents) : '',
                   r.compaction ? 'compacted' : ''].filter(Boolean).join(' · ');
      const a = `data-k="${k}" data-title-tip="${tip}" data-title-tip-lead="Prompt ${r.n}" fill="transparent" class="cursor-pointer outline-none"`;
      S.push(`<rect ${a} x="${f(L + band * k)}" y="${t1}" width="${f(band)}" height="${h1}"/>`);
    });
    // Compaction marks, last so they take the pointer: each opens its
    // summary. The picked one is filled in the line's hue.
    //
    // Marks crowd on a phone, so there two closer than a gap a finger can tell
    // apart are drawn sideways of their prompts, whose dashed drops stay put.
    // Each mark's hit area is the part of its circle nearer to it than to any
    // other mark, so a tap opens the nearest and never the one drawn last; the
    // circle itself takes no tap, since a later one can lie over its neighbor.
    const href = o.href || summaryHref, HIT = 12, APART = 10;
    const places = u.compactions.map((c) => {
      const k = rows.findIndex(r => r.n === c.prompt);
      return k < 0 || c.before == null || !c.name ? null : { x: f(X(k)), y: f(Y1(c.before)) };
    });
    if (W < 640) {
      const seen = places.filter(Boolean), room = seen.length * APART <= pw;
      for (let pass = 0, moved = room; moved && pass < 200; pass++) {
        moved = false;
        for (let i = 1; i < seen.length; i++) {
          const a = seen[i - 1], b = seen[i], short = APART - (b.x - a.x);
          if (short < 0.2 || Math.abs(b.y - a.y) >= HIT * 2) continue;
          a.x = Math.max(L, a.x - short / 2); b.x = Math.min(W - R, Math.max(a.x + APART, b.x));
          a.x = Math.min(a.x, b.x - APART); moved = true;
        }
      }
      for (const p of seen) p.x = f(p.x);
    }
    // A circle as a polygon, cut along the line midway to each near mark.
    const hitArea = (p) => {
      let pts = Array.from({ length: 24 }, (_, i) => [p.x + HIT * Math.cos(i * Math.PI / 12), p.y + HIT * Math.sin(i * Math.PI / 12)]);
      for (const q of places) {
        const dx = q ? q.x - p.x : 0, dy = q ? q.y - p.y : 0, near = dx * dx + dy * dy;
        if (!near || near >= HIT * HIT * 4) continue;
        const past = ([x, y]) => (x - p.x) * dx + (y - p.y) * dy - near / 2;
        pts = pts.flatMap((a, i) => {
          const b = pts[(i + 1) % pts.length], pa = past(a), pb = past(b), t = pa / (pa - pb);
          return [...(pa <= 0 ? [a] : []), ...(pa * pb < 0 ? [[a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]] : [])];
        });
      }
      return pts.map(([x, y]) => f(x) + ',' + f(y)).join(' ');
    };
    let ci = 0;
    for (const c of u.compactions) {
      ci++;
      const at = places[ci - 1];
      if (!at) continue;
      const { x, y } = at;
      const tip = 'Compaction ' + ci + ' of ' + u.compactions.length + ': ' + tok(c.before) + ' to '
        + (c.after != null ? tok(c.after) : '?') + ' context, a summary of ' + c.chars.toLocaleString('en-US') + ' characters';
      const on = c === picked;
      S.push(`<a href="${attr(href(c))}" target="_top" data-cost-compaction${o.href ? ` data-name="${c.name}"` : ''}${on ? ' data-picked' : ''} data-title-tip="${tip}" aria-label="${tip}">`
        + `<polygon points="${hitArea(at)}" fill="transparent"/>`
        + (on ? `<circle cx="${x}" cy="${y}" r="6" fill="${hue.a}" class="stroke-base-100" stroke-width="2" pointer-events="none"/></a>`
          : `<circle cx="${x}" cy="${y}" r="4.5" class="fill-base-100" stroke="currentColor" stroke-opacity=".75" stroke-width="1.5" pointer-events="none"/></a>`));
    }
    S.push('</svg>');
    return S.join('');
  }

  // Mark prompt k (or none): the band and the dot.
  function mark(host, u, k) {
    const svg = host?.querySelector('svg');
    if (!svg) return;
    const band = svg.querySelector('[data-cost-band]'), dot = svg.querySelector('[data-cost-dot]');
    const hit = k >= 0 ? svg.querySelector(`rect[data-k="${k}"]`) : null;
    const r = k >= 0 ? u?.prompts[k] : null;
    if (!hit || !r) { band.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); return; }
    band.setAttribute('x', hit.getAttribute('x'));
    band.setAttribute('visibility', 'visible');
    const line = svg.querySelector('path');
    if (r.context == null || !line) { dot.setAttribute('visibility', 'hidden'); return; }
    // The dot sits on the line's own vertex for this prompt.
    const pts = (line.getAttribute('d').match(/[ML][\d.]+,[\d.]+/g) || []).map(s => s.slice(1).split(',').map(Number));
    const cx = +hit.getAttribute('x') + (+hit.getAttribute('width')) / 2;
    const v = pts.filter(p => Math.abs(p[0] - cx) < 0.2).pop();
    if (!v) { dot.setAttribute('visibility', 'hidden'); return; }
    dot.setAttribute('cx', v[0]); dot.setAttribute('cy', v[1]);
    dot.setAttribute('visibility', 'visible');
  }

  const at = (e) => {
    const el = e && e.target instanceof Element ? e.target.closest('[data-k]') : null;
    return el ? +el.getAttribute('data-k') : -1;
  };

  // What was spent each day, a column a day: the parts of `days`, each
  // { day, label, parts }, stacked in the order of `tones`
  // ([part, fill, opacity]). A day's title-tip gives its figure.
  function dayChart(days, W, o) {
    const ph = o.ph || 150, L = 46, R = 6, T = 8, foot = T + ph, H = foot + 18;
    const total = (d) => o.tones.reduce((a, [k]) => a + d.parts[k], 0);
    const top = Math.max(0.01, ...days.map(total)), raw = top / 2, p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw), max = 2 * step;
    const f = (v) => Math.round(v * 10) / 10, band = (W - L - R) / (days.length || 1), bw = Math.min(48, band * 0.8);
    const S = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="block select-none" font-size="12" role="img" aria-label="What was spent each day">`];
    for (const v of [0, step, max]) {
      const y = f(foot - (v / max) * ph);
      S.push(`<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".12"/><text x="${L - 6}" y="${f(y + 4)}" text-anchor="end" fill="currentColor" fill-opacity=".55">${v ? o.money(v) : 0}</text>`);
    }
    const every = Math.ceil(48 / band);
    days.forEach((d, k) => {
      let y = foot;
      const x = L + band * k;
      for (const [key, fill, op] of o.tones) {
        const h = (d.parts[key] / max) * ph;
        if (h <= 0) continue;
        y -= h;
        S.push(`<rect data-usage-part="${key}" x="${f(x + (band - bw) / 2)}" y="${f(y)}" width="${f(bw)}" height="${f(Math.max(0.5, h - (h > 3 ? 1 : 0)))}" fill="${fill}" fill-opacity="${op}"/>`);
      }
      if ((days.length - 1 - k) % every === 0) S.push(`<text x="${f(x + band / 2)}" y="${foot + 14}" text-anchor="middle" fill="currentColor" fill-opacity=".55">${attr(d.label)}</text>`);
      S.push(`<rect data-usage-day="${attr(d.day)}" data-title-tip-lead="${attr(d.label)}" data-title-tip="${attr(o.money(total(d)))}" x="${f(x)}" y="${T}" width="${f(band)}" height="${ph}" fill="transparent"/>`);
    });
    return S.join('') + '</svg>';
  }

  window.UsageChart = { dayChart, svg, mark, at, HUES, money, tok };
})();
