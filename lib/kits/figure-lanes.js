// figure-lanes.js — a declared diagram drawn as HTML lanes rather than an SVG flow:
// boxes in lanes by what starts each job, facet chips in place of text lines,
// conditions as amber chips, and the material each arrow carries.
//
// Two layouts, each named by a diagram's `layout` in web-tools-private's
// .web-tools.json (`diagrams`, read by alpineComponents/diagram-map.js):
//
//   lanes    a job a row (the Background program's Lenovo jobs). A row's
//            `starts` picks its lane; rows with a `tick_order` are the steps of
//            the ordered lane, numbered in that order, the row whose order is 0
//            being the lane's own head. Within a step a row that starts another
//            way (a daemon row on a schedule) is drawn inside the step's first
//            box under its `cron`; a row naming another in `within` is drawn
//            inside it as the same call. Chips: `call` (engine), `writes_to`,
//            `cron`; `gate` is the amber condition over the box; `note` is one
//            line, which may lead with a Phosphor icon name.
//   stages   a part a row (the session processing figure). A row of kind
//            `lane` heads a lane in its `stage`; the lane's `input`, `step`,
//            `output` and `reader` rows fill its four columns; `field` rows
//            fill a lane drawn as a record card, grouped by `group`; `note`
//            rows close their stage. An edge's `via` and `icon` name the
//            material on the arrow into a column, its `gate` the condition.
//            An edge from another lane is drawn as a link to that lane.
//
// Shared: `confirmed` = no draws a box dashed, which means not confirmed in
// code and nothing else. `items` (and a lanes row's `note`) hold lines split
// on "|", each optionally led by a Phosphor icon name. A row whose id (or a
// lane's `jobs`) matches a row of another declared diagram carries
// a link chip to it: the host passes `links`, id -> { fig, id, label }.
//
// The kit returns HTML strings for x-html and touches no DOM, so node tests
// can call it. Every class is written out whole so the app's CSS build finds
// it. A box is stamped data-node="<id>", for Diagram.keyAt and linked-swiper;
// a link chip is a button stamped data-fig-link="<figure key>" and
// data-fig-item="<id>", which the host answers before the box's own tap.
//
// window.FigureLanes exposes:
//   FACETS                       the facet values: label, icon, tone
//   usable(layout, rows)         whether the rows carry what the layout needs
//   jobs(rows, edges, decl)      the lanes model: { lanes, order, legend }
//   jobsHtml(model, opts)        its HTML; opts { sel, links }
//   compact(model)               the lanes model as tiles placed in px: { w, h, lanes, tiles, arrows }
//   compactHtml(model, opts)     its HTML, one screen tall with a two-line caption; opts { sel, lane }
//   flow(rows, edges, decl)      the stages model: { stages, order, legend }
//   flowHtml(model, opts)        its HTML; opts { sel, links }
//   flowCompact(model)           the stages model as tiles placed in px: { w, h, lanes, tiles, arrows }
//   flowCompactHtml(model, opts) its HTML, one screen tall with a two-line caption; opts { sel, lane }
//   flowDetail(id, rows, edges, decl)   a lane's card rows: { title, rows: [{ k, v, repo?, path?, links? }] }
//   order(layout, rows, edges, decl)    [{ id, label, group }] in reading order, for a list or a deck
//   crossLinks(a, b)             links for figure a's boxes to figure b: id -> { fig, id, label }
(() => {
  const esc = s => window.esc(s);
  const clean = v => String(v ?? '').trim();
  const list = v => clean(v).split(';').map(s => s.trim()).filter(Boolean);
  const no = v => clean(v).toLowerCase() === 'no';
  const fileOf = v => clean(v).split(/[:/]/).pop();
  const blob = v => { const m = clean(v).match(/^([\w.-]+\/[\w.-]+):(.+)$/); return m ? { v: clean(v), repo: m[1], path: m[2] } : { v: clean(v), repo: '', path: '' }; };
  const glyph = v => /^ph-[a-z0-9-]+$/.test(clean(v)) ? clean(v) : '';
  // "<icon> text|<icon> text" -> [{ icon, text }], the icon a Phosphor class
  const lines = v => clean(v).split('|').map(s => s.trim()).filter(Boolean)
    .map(s => { const m = s.match(/^(ph-[a-z0-9-]+)\s+(.+)$/); return m ? { icon: m[1], text: m[2] } : { icon: '', text: s }; });

  // A tone is a tinted chip whose text stays the base colour, so it reads in
  // light and dark themes alike; only the icon carries the colour.
  const TONE = {
    primary: { chip: 'bg-primary/10 border-[color-mix(in_oklab,var(--color-primary)_45%,var(--color-base-100))]', icon: 'text-primary' },
    secondary: { chip: 'bg-secondary/10 border-[color-mix(in_oklab,var(--color-secondary)_45%,var(--color-base-100))]', icon: 'text-secondary' },
    success: { chip: 'bg-success/10 border-[color-mix(in_oklab,var(--color-success)_50%,var(--color-base-100))]', icon: 'text-success' },
    accent: { chip: 'bg-accent/10 border-[color-mix(in_oklab,var(--color-accent)_50%,var(--color-base-100))]', icon: 'text-accent' },
    info: { chip: 'bg-base-100 border-[color-mix(in_oklab,var(--color-info)_55%,var(--color-base-100))]', icon: 'text-info' },
    neutral: { chip: 'bg-base-200 border-base-300', icon: 'text-base-content/70' },
    // The theme's warning is a pale peach in winter, so a condition uses the
    // app's amber, with its own dark text, which reads on either theme.
    warning: { chip: 'bg-amber-100 border-amber-400 text-amber-950', icon: 'text-amber-500' },
  };
  // Borders are opaque mixes, not alpha: an alpha border fringes on a
  // rounded box in some renderers.
  const PRIMARY_EDGE = 'border-[color-mix(in_oklab,var(--color-primary)_55%,var(--color-base-100))]';
  const FACETS = {
    starts: {
      tick: { label: 'Each daemon tick', short: 'each tick', icon: 'ph-arrows-clockwise' },
      schedule: { label: 'On a schedule', short: 'on a schedule', icon: 'ph-clock' },
      errand: { label: 'An errand is filed', short: 'errand filed', icon: 'ph-paper-plane-tilt' },
      desktop: { label: 'Desktop app', short: 'desktop app', icon: 'ph-desktop' },
      hand: { label: 'By hand', short: 'by hand', icon: 'ph-hand-pointing' },
      inside: { label: 'Inside another call', short: 'inside another call', icon: 'ph-arrow-elbow-down-right' },
      stop: { label: 'Session Stop hook', short: 'Stop hook', icon: 'ph-stop-circle' },
      hosted: { label: 'Hosted workflow', short: 'hosted', icon: 'ph-cloud' },
    },
    call: {
      text: { label: 'Gemini text', icon: 'ph-sparkle', fill: true, tone: 'primary' },
      agent: { label: 'Gemini agent', icon: 'ph-robot', tone: 'primary' },
      script: { label: 'Plain script', icon: 'ph-terminal-window', tone: 'neutral' },
    },
    writes_to: {
      background: { label: 'background', icon: 'ph-git-branch', tone: 'secondary' },
      main: { label: 'main', icon: 'ph-git-commit', tone: 'success' },
      lenovo: { label: 'Lenovo only', icon: 'ph-hard-drives', tone: 'neutral' },
      other: { label: 'another repo', icon: 'ph-arrow-square-out', tone: 'accent' },
    },
  };
  const gemini = r => (FACETS.call[clean(r?.call)]?.tone === 'primary') || (!clean(r?.call) && !!clean(r?.engine) && clean(r?.engine) !== 'none');

  // ── Pieces ─────────────────────────────────────────────────────────────
  const icon = (name, cls = '', fill = false) => name ? `<i class="${fill ? 'ph-fill' : 'ph'} ${name} ${cls}" aria-hidden="true"></i>` : '';
  const chip = (ic, text, tone = 'neutral', o = {}) => {
    const t = TONE[tone] || TONE.neutral;
    return `<span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 text-base-content max-w-full ${t.chip}${o.dashed ? ' border-dashed' : ''}"${o.title ? ` data-title-tip="${esc(o.title)}"` : ''}>`
      + icon(ic, 'shrink-0 ' + t.icon, o.fill) + `<span class="min-w-0 [overflow-wrap:anywhere]">${esc(text)}</span></span>`;
  };
  const gateChip = text => clean(text) ? `<span class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold leading-4 max-w-full ${TONE.warning.chip}" data-part="gate">`
    + icon('ph-diamond', 'shrink-0 ' + TONE.warning.icon, true) + `<span class="min-w-0 [overflow-wrap:anywhere]">${esc(clean(text))}</span></span>` : '';
  const callChip = r => { const f = FACETS.call[clean(r.call)]; return f ? chip(f.icon, f.label, f.tone, { fill: f.fill }) : ''; };
  const writesChips = r => list(r.writes_to).map(v => {
    const f = FACETS.writes_to[v];
    return f ? chip(f.icon, f.label, f.tone) : chip(FACETS.writes_to.other.icon, v, FACETS.writes_to.other.tone, { title: 'Writes to another repository' });
  }).join('');
  const cronChip = text => clean(text) ? chip('ph-clock', clean(text), 'info') : '';
  const linkChip = l => l ? `<button type="button" data-fig-link="${esc(l.fig)}" data-fig-item="${esc(l.id)}" class="inline-flex items-center gap-1 rounded-full border border-dashed border-[color-mix(in_oklab,var(--color-primary)_55%,var(--color-base-100))] bg-base-100 px-2 py-0.5 text-xs font-medium leading-4 text-primary hover:bg-primary/10 cursor-pointer max-w-full">`
    + icon('ph-link-simple', 'shrink-0') + `<span class="min-w-0 truncate">${esc(l.label)}</span></button>` : '';
  // The legend's sample of a link chip, which links nowhere.
  const linkSample = label => `<span class="inline-flex items-center gap-1 rounded-full border border-dashed border-[color-mix(in_oklab,var(--color-primary)_55%,var(--color-base-100))] bg-base-100 px-2 py-0.5 text-xs font-medium leading-4 text-primary">`
    + icon('ph-link-simple', 'shrink-0') + `<span>${esc(clean(label) || 'also in the other figure')}</span></span>`;
  const lineList = (xs, cls = 'text-sm') => xs.length ? `<ul class="flex flex-col gap-1 ${cls}">` + xs.map(x =>
    `<li class="flex items-start gap-1.5 min-w-0">${icon(x.icon || 'ph-dot-outline', 'mt-0.5 shrink-0 text-base-content/70')}<span class="min-w-0 [overflow-wrap:anywhere]">${esc(x.text)}</span></li>`).join('') + '</ul>' : '';
  const stepBadge = n => `<span class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral text-neutral-content text-xs font-bold tabular-nums" data-part="step">${esc(n)}</span>`;
  const BOX = 'rounded-box border p-2.5 flex flex-col gap-1.5 min-w-0 text-left cursor-pointer transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]';
  const boxTone = r => (gemini(r) ? ' ' + PRIMARY_EDGE + ' bg-primary/5' : ' border-base-300 bg-base-100') + (no(r.confirmed) ? ' border-dashed' : '');
  const nodeAttrs = (id, sel, label) => `data-node="${esc(id)}" role="button" tabindex="0" aria-selected="${sel === id}" aria-label="${esc(label)}"`;

  // ── lanes: the jobs figure ─────────────────────────────────────────────
  const laneDecl = decl => {
    const rows = (Array.isArray(decl?.rows) ? decl.rows : []).filter(b => b && clean(b.key));
    return { by: /^[a-z][a-z0-9_]*$/.test(clean(decl?.by)) ? clean(decl.by) : 'starts', rows };
  };
  const ordOf = r => { const v = clean(r.tick_order); return v === '' || !/^\d+(\.\d+)?$/.test(v) ? null : Number(v); };
  const jobs = (rowsIn, edgesIn, declIn) => {
    const decl = laneDecl(declIn);
    const rows = (rowsIn || []).filter(r => r?.id && r.label);
    const ids = new Set(rows.map(r => r.id));
    const edges = (edgesIn || []).filter(e => e?.from && e.to && ids.has(e.from) && ids.has(e.to));
    const inside = new Map(); // host id -> rows drawn inside as the same call
    for (const r of rows) { const w = clean(r.within); if (w && ids.has(w) && w !== r.id) (inside.get(w) || inside.set(w, []).get(w)).push(r); }
    const nested = r => { const w = clean(r.within); return !!(w && ids.has(w) && w !== r.id); };
    const head = rows.find(r => ordOf(r) === 0 && !nested(r)) || null;
    const ordered = head ? clean(head[decl.by]) || 'tick' : 'tick';
    const runs = new Map(); // host id -> rows of the same step that start another way
    const steps = new Map();
    for (const r of rows) {
      if (nested(r) || r === head) continue;
      const o = ordOf(r);
      if (o === null) continue;
      (steps.get(o) || steps.set(o, []).get(o)).push(r);
    }
    const stepList = [...steps.keys()].sort((a, b) => a - b).map((o, i) => {
      const all = steps.get(o);
      const main = all.filter(r => clean(r[decl.by]) === ordered);
      const top = main.length ? main : all.slice(0, 1);
      const host = top[0];
      const rest = all.filter(r => !top.includes(r));
      if (rest.length) runs.set(host.id, rest);
      return { n: i + 1, order: o, rows: top };
    });
    const placed = new Set([head?.id, ...stepList.flatMap(s => s.rows.map(r => r.id)), ...[...runs.values()].flat().map(r => r.id), ...[...inside.values()].flat().map(r => r.id)].filter(Boolean));
    const others = new Map();
    for (const r of rows) {
      if (placed.has(r.id)) continue;
      const k = clean(r[decl.by]) || 'other';
      (others.get(k) || others.set(k, []).get(k)).push(r);
    }
    const known = decl.rows.map(b => clean(b.key));
    const laneKeys = [ordered, ...known.filter(k => k !== ordered && others.has(k)), ...[...others.keys()].filter(k => k !== ordered && !known.includes(k))];
    const meta = k => {
      const d = decl.rows.find(b => clean(b.key) === k) || {}, f = FACETS.starts[k] || {};
      return { key: k, label: clean(d.label) || f.label || k, icon: glyph(d.icon) || f.icon || 'ph-circle', note: clean(d.note) };
    };
    const lanes = laneKeys.map(k => k === ordered
      ? { ...meta(k), head, steps: stepList, boxes: others.get(k) || [] }
      : { ...meta(k), head: null, steps: [], boxes: others.get(k) || [] })
      .filter(l => l.head || l.steps.length || l.boxes.length);
    // Reading order: each top box, then what it holds.
    const order = [];
    const visit = (r, lane) => {
      order.push({ id: r.id, label: r.label, group: lane.label });
      for (const x of inside.get(r.id) || []) visit(x, lane);
      for (const x of runs.get(r.id) || []) visit(x, lane);
    };
    for (const l of lanes) {
      if (l.head) visit(l.head, l);
      for (const s of l.steps) for (const r of s.rows) visit(r, l);
      for (const r of l.boxes) visit(r, l);
    }
    const all = rows;
    const legend = {
      call: Object.keys(FACETS.call).filter(k => all.some(r => clean(r.call) === k)),
      writes_to: [...new Set(all.flatMap(r => list(r.writes_to)))],
      gate: all.some(r => clean(r.gate)),
      cron: all.some(r => clean(r.cron)),
      dashed: all.some(r => no(r.confirmed)),
    };
    return { lanes, order, legend, inside, runs, edges, byId: new Map(rows.map(r => [r.id, r])), laneOf: new Map(order.map(o => [o.id, o.group])) };
  };

  const legendHtml = (lg, extra = '') => {
    const parts = [
      ...lg.call.map(k => { const f = FACETS.call[k]; return chip(f.icon, f.label, f.tone, { fill: f.fill }); }),
      ...lg.writes_to.map(k => { const f = FACETS.writes_to[k]; return f ? chip(f.icon, f.label, f.tone) : chip(FACETS.writes_to.other.icon, k, 'accent'); }),
      lg.cron ? chip('ph-clock', 'schedule', 'info') : '',
      lg.gate ? gateChip('only if') : '',
      extra,
      lg.dashed ? '<span class="inline-flex items-center rounded-box border border-dashed border-base-content/50 px-2 py-0.5 text-xs font-medium leading-4">not confirmed in code</span>' : '',
    ].filter(Boolean);
    return parts.length ? `<div class="flex flex-wrap items-center gap-1.5 text-sm" data-part="legend"><span class="font-semibold mr-1">Key</span>${parts.join('')}</div>` : '';
  };

  const jobsHtml = (m, o = {}) => {
    if (!m) return '';
    const sel = clean(o.sel), links = o.links || new Map();
    const label = id => m.byId.get(id)?.label || id;
    // Edges drawn by place (the head to its lane's boxes, a step host to
    // what it runs, boxes stacked in one step) are not repeated as lines.
    const drawn = new Set();
    const between = (a, b) => m.edges.find(x => x.from === a.id && x.to === b.id) || m.edges.find(x => x.from === b.id && x.to === a.id);
    for (const l of m.lanes) {
      for (const r of [...l.steps.flatMap(s => s.rows), ...l.boxes]) if (l.head) drawn.add(l.head.id + '>' + r.id);
      for (const s of l.steps) s.rows.forEach((r, i) => { const e = i && between(s.rows[i - 1], r); if (e) drawn.add(e.from + '>' + e.to); });
    }
    for (const [h, xs] of [...m.inside, ...m.runs]) for (const x of xs) drawn.add(h + '>' + x.id);
    const crossLines = r => {
      const out = [];
      for (const e of m.edges) {
        const key = e.from + '>' + e.to;
        if (drawn.has(key)) continue;
        if (e.to === r.id && e.from !== r.id) out.push({ icon: 'ph-arrow-bend-down-right', text: 'From ' + label(e.from) + (clean(e.via) ? ': ' + clean(e.via) : ''), dashed: no(e.confirmed) });
        if (e.from === r.id && e.to !== r.id) out.push({ icon: 'ph-arrow-right', text: 'To ' + label(e.to) + (clean(e.via) ? ': ' + clean(e.via) : ''), dashed: no(e.confirmed) });
      }
      return out.length ? `<ul class="flex flex-col gap-1 text-xs" data-part="links">` + out.map(x =>
        `<li class="flex items-start gap-1.5 min-w-0">${icon(x.icon, 'mt-0.5 shrink-0 text-base-content/70')}<span class="min-w-0 [overflow-wrap:anywhere]${x.dashed ? ' italic' : ''}">${esc(x.text)}</span></li>`).join('') + '</ul>' : '';
    };
    const box = (r, small = false) => {
      const chips = [callChip(r), writesChips(r), linkChip(links.get(r.id))].join('');
      const kids = (m.inside.get(r.id) || []);
      const runs = (m.runs.get(r.id) || []);
      return `<div ${nodeAttrs(r.id, sel, r.label)} class="${BOX}${boxTone(r)}${small ? ' p-2' : ''}">`
        + `<div class="font-semibold leading-tight${small ? ' text-sm' : ''}">${esc(r.label)}</div>`
        + (clean(r.script) ? `<div class="font-mono text-xs [overflow-wrap:anywhere]">${esc(fileOf(r.script))}</div>` : '')
        + (chips ? `<div class="flex flex-wrap gap-1">${chips}</div>` : '')
        + lineList(lines(r.note), 'text-xs')
        + kids.map(x => `<div class="flex flex-col gap-1 border-l-2 border-[color-mix(in_oklab,var(--color-primary)_45%,var(--color-base-100))] pl-2 ml-0.5"><div class="flex items-center gap-1 text-xs font-medium">${icon('ph-arrow-elbow-down-right', 'text-primary')}<span>Same call</span></div>${box(x, true)}</div>`).join('')
        + (runs.length ? `<div class="flex flex-col gap-2 border-l-2 border-base-300 pl-2 ml-0.5" data-part="runs">` + runs.map(x =>
            `<div class="flex flex-col gap-1"><div class="flex flex-wrap items-center gap-1">${cronChip(x.cron) || chip((FACETS.starts[clean(x.starts)] || {}).icon || 'ph-circle', (FACETS.starts[clean(x.starts)] || {}).short || clean(x.starts))}${gateChip(x.gate)}</div>${box({ ...x, cron: '' }, true)}</div>`).join('') + '</div>' : '')
        + crossLines(r)
        + '</div>';
    };
    const over = (parts) => parts.filter(Boolean).length ? `<div class="flex flex-wrap items-center gap-1.5 min-h-6">${parts.filter(Boolean).join('')}</div>` : '';
    const laneHtml = l => {
      const headChip = l.head ? `<span ${nodeAttrs(l.head.id, sel, l.head.label)} class="inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-100 px-2 py-0.5 text-xs font-medium leading-4 cursor-pointer hover:border-primary aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]${no(l.head.confirmed) ? ' border-dashed' : ''}">${icon('ph-terminal-window', 'shrink-0 text-base-content/70')}<span class="font-mono">${esc(fileOf(l.head.script) || l.head.label)}</span></span>` : '';
      const steps = l.steps.map(s => {
        const parts = s.rows.map((r, i) => {
          let lead = [];
          if (i === 0) lead = [stepBadge(s.n), gateChip(r.gate)];
          else {
            const prev = s.rows[i - 1];
            const e = between(prev, r);
            lead = [icon('ph-arrow-down', 'text-base-content/70'), e && clean(e.via) ? chip('ph-file', clean(e.via), 'neutral', { dashed: no(e.confirmed) }) : '', gateChip(r.gate)];
          }
          return over(lead) + box(r);
        }).join('');
        return `<div class="flex flex-col gap-1.5 min-w-0" data-part="tick-step" data-step="${s.n}">${parts}</div>`;
      }).join('');
      const boxes = l.boxes.map(r => `<div class="flex flex-col gap-1.5 min-w-0">${over([gateChip(r.gate), cronChip(r.cron)])}${box(r)}</div>`).join('');
      const grid = l.steps.length ? 'grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-4 gap-3 items-start' : 'grid grid-cols-1 gap-3 items-start';
      return `<section class="rounded-box bg-base-200/70 p-3 flex flex-col gap-3 min-w-0" data-part="lane" data-lane="${esc(l.key)}">`
        + `<header class="flex flex-wrap items-center gap-2">${icon(l.icon, 'text-xl text-primary')}<h4 class="font-semibold">${esc(l.label)}</h4>${l.head ? gateChip(l.head.gate) + headChip : ''}</header>`
        + (l.note ? `<p class="text-sm -mt-1.5">${esc(l.note)}</p>` : '')
        + (steps ? `<div class="${grid}">${steps}</div>` : '')
        + (boxes ? `<div class="${grid}">${boxes}</div>` : '')
        + '</section>';
    };
    const [first, ...rest] = m.lanes;
    const ordered = first && first.head ? first : null;
    const sideLanes = ordered ? rest : m.lanes;
    return `<div class="@container flex flex-col gap-4 min-w-0" data-figure-lanes="jobs" data-diagram="program-figure-lanes">`
      + legendHtml(m.legend, links.size ? linkSample(o.linkLabel) : '')
      + (ordered ? laneHtml(ordered) : '')
      + (sideLanes.length ? `<div class="grid grid-cols-1 @3xl:grid-cols-2 gap-4 items-start">${sideLanes.map(laneHtml).join('')}</div>` : '')
      + '</div>';
  };

  // ── compact: the jobs figure in one screen ─────────────────────────────
  // The lanes model as tiles of one size with no words: a tile's icon and
  // tone are its engine, an amber diamond its condition, a clock its
  // schedule. The ordered lane runs left to right, a column per step, the
  // head first; a row drawn inside another is a small tile attached to its
  // host. A lane with a row that feeds the head sits above the ordered lane,
  // any other below, each of its tiles under or over the tile it shares an
  // edge with where that column is free. Every coordinate is computed here,
  // so the arrows need no measuring in the page and a node test can hold
  // the geometry.
  // Limits, tuned on the Lenovo's 15 jobs and 13 edges. Height grows with
  // the tallest step: a fifth job in one step passes 320 px. An arrow can
  // cross a tile where an edge joins two tick-lane tiles in different
  // columns, or where a side-lane tile's partner is not the tile nearest
  // its lane and the column to the partner's right holds tiles at that row.
  const CT = { tile: 36, mini: 24, gap: 8, col: 18, pad: 4, icon: 28, lane: 6 };
  const compact = (m) => {
    if (!m || !m.lanes.length) return null;
    const T = CT, tick = m.lanes.find(l => l.head) || null;
    if (!tick) return null;
    const cols = [{ rows: [tick.head] }, ...tick.steps.map(s => ({ rows: [...s.rows, ...(m.runs.get(s.rows[0].id) || [])] }))];
    const sides = m.lanes.filter(l => l !== tick);
    const feedsHead = l => l.boxes.some(r => m.edges.some(e => e.from === r.id && e.to === tick.head.id));
    const above = sides.filter(feedsHead), below = sides.filter(l => !feedsHead(l));
    const x0 = T.pad + T.icon + T.pad;
    let x = x0;
    for (const c of cols) {
      c.x = x;
      c.w = T.tile + (c.rows.some(r => (m.inside.get(r.id) || []).length) ? 2 + T.mini : 0);
      x += c.w + T.col;
    }
    const w = x - T.col + T.pad;
    const sideH = T.tile + 2 * T.pad;
    const tall = Math.max(...cols.map(c => c.rows.length));
    const tickH = tall * T.tile + (tall - 1) * T.gap + 2 * T.pad;
    const tiles = [], lanes = [], at = new Map();
    const put = (r, tx, ty, o = {}) => {
      const t = { id: r.id, label: r.label, x: tx, y: ty, size: o.mini ? T.mini : T.tile, call: clean(r.call), gate: clean(r.gate), cron: clean(r.cron),
        starts: clean(r.starts), dashed: no(r.confirmed), mini: !!o.mini, lane: o.lane, col: o.col ?? -1, row: o.row ?? -1 };
      tiles.push(t); at.set(r.id, t);
      return t;
    };
    // A side lane's tiles. A tile takes the column of the tile it shares an
    // edge with when that tile is the one nearest the side lane, so the arrow
    // is straight; otherwise the nearest free column to the right, so the
    // arrow leaves its partner sideways and turns once. Straight ones first.
    const sideRow = (l, y, isAbove) => {
      const taken = new Set();
      const partner = r => { const e = m.edges.find(e => (e.from === r.id || e.to === r.id) && e.from !== e.to); return e ? (e.from === r.id ? e.to : e.from) : ''; };
      const colOf = id => cols.findIndex(c => c.rows.some(r => r.id === id));
      const facing = (c, id) => c >= 0 && (isAbove ? cols[c].rows[0] : cols[c].rows[cols[c].rows.length - 1]).id === id;
      const want = l.boxes.map(r => { const pid = partner(r), c = colOf(pid); return { r, c, straight: facing(c, pid) }; });
      const free = from => { for (let i = Math.max(0, from); i < cols.length; i++) if (!taken.has(i)) return i; return cols.findIndex((_, i) => !taken.has(i)); };
      const place = (x, c) => { if (c < 0) return; taken.add(c); put(x.r, cols[c].x, y + T.pad, { lane: l.key, col: c }); };
      for (const x of want.filter(x => x.straight)) place(x, taken.has(x.c) ? free(x.c + 1) : x.c);
      for (const x of want.filter(x => !x.straight && x.c >= 0)) place(x, free(x.c + 1));
      for (const x of want.filter(x => x.c < 0)) place(x, free(0));
      lanes.push({ key: l.key, label: l.label, note: l.note, icon: l.icon, x: 0, y, w, h: sideH });
    };
    let y = 0;
    for (const l of above) { sideRow(l, y, true); y += sideH + T.lane; }
    const tickY = y;
    lanes.push({ key: tick.key, label: tick.label, note: tick.note, icon: tick.icon, x: 0, y, w, h: tickH });
    cols.forEach((c, ci) => c.rows.forEach((r, ri) => {
      const t = put(r, c.x, tickY + T.pad + ri * (T.tile + T.gap), { lane: tick.key, col: ci, row: ri });
      (m.inside.get(r.id) || []).forEach((k, ki) => put(k, c.x + T.tile + 2 + ki * (T.mini + 2), t.y + (T.tile - T.mini) / 2, { mini: true, lane: tick.key, col: ci, row: ri }));
    }));
    y += tickH + T.lane;
    for (const l of below) { sideRow(l, y, false); y += sideH + T.lane; }
    const h = y - T.lane;
    // Arrows. The steps in order along the top row; an edge inside a column
    // as a short arrow or, past the next tile, a rail down the column's left;
    // an edge to another lane straight when the two tiles share a column, by
    // one corner otherwise. An edge from the head into its own lane is the
    // step order and is not drawn twice. A solid arrow is what runs next: the
    // step order, and a step's host to a row it runs. A dotted arrow carries
    // material and starts nothing, so a job started by hand does not read as
    // one the daemon runs. An edge not confirmed in code is drawn fainter.
    const arrows = [];
    const mid = t => ({ cx: t.x + t.size / 2, cy: t.y + t.size / 2, r: t.x + t.size, b: t.y + t.size });
    for (let i = 0; i + 1 < cols.length; i++) {
      const a = at.get(cols[i].rows[0].id), b = at.get(cols[i + 1].rows[0].id), ay = mid(a).cy;
      arrows.push({ kind: 'step', flow: 'runs', from: a.id, to: b.id, d: `M${cols[i].x + cols[i].w + 2} ${ay}H${b.x - 3}` });
    }
    for (const e of m.edges) {
      const a = at.get(e.from), b = at.get(e.to);
      if (!a || !b || a.mini || b.mini) continue;
      const A = mid(a), B = mid(b), dashed = no(e.confirmed);
      const runs = (m.runs.get(a.id) || []).some(r => r.id === b.id), flow = runs ? 'runs' : 'material';
      if (a.lane === tick.key && b.lane === tick.key) {
        if (a.id === tick.head.id) continue;
        if (a.col === b.col && b.row === a.row + 1) arrows.push({ kind: 'edge', flow, from: a.id, to: b.id, dashed, d: `M${A.cx} ${A.b + 1}V${b.y - 3}` });
        else if (a.col === b.col && b.row > a.row) arrows.push({ kind: 'edge', flow, from: a.id, to: b.id, dashed, d: `M${a.x} ${A.cy + 10}H${a.x - 6}V${B.cy}H${b.x - 3}` });
        else arrows.push({ kind: 'edge', flow, from: a.id, to: b.id, dashed, d: `M${A.r + 1} ${A.cy}H${B.cx}V${b.row > 0 ? b.y - 3 : B.b + 3}` });
        continue;
      }
      // One end is in a side lane: `s` is that end, `t` the other.
      const sideFirst = a.lane !== tick.key, s = sideFirst ? a : b, t = sideFirst ? b : a, S = mid(s), Tm = mid(t);
      const up = s.y > t.y; // the side tile is below
      const sEdge = up ? s.y : S.b, tEdge = up ? Tm.b : t.y;
      if (s.col === t.col || t.lane !== tick.key) {
        arrows.push({ kind: 'cross', flow, from: a.id, to: b.id, dashed, d: sideFirst ? `M${S.cx} ${sEdge + (up ? -1 : 1)}V${tEdge + (up ? 3 : -3)}` : `M${Tm.cx} ${tEdge + (up ? 1 : -1)}V${sEdge + (up ? -3 : 3)}` });
      } else {
        const out = S.cx > Tm.cx; // the corner is on the side tile's column
        const tx = out ? Tm.r : t.x;
        arrows.push({ kind: 'cross', flow, from: a.id, to: b.id, dashed, d: sideFirst ? `M${S.cx} ${sEdge + (up ? -1 : 1)}V${Tm.cy}H${tx + (out ? 3 : -3)}` : `M${tx + (out ? 1 : -1)} ${Tm.cy}H${S.cx}V${sEdge + (up ? -3 : 3)}` });
      }
    }
    return { w, h, lanes, tiles, arrows, byId: m.byId };
  };
  // The markup the two compact forms share: a tile, a lane's band behind its
  // button, an arrow, a caption's two lines, and the frame that holds them.
  const tileBtn = (t, sel, tone, marks) => `<button type="button" ${nodeAttrs(t.id, sel, t.label)} data-title-tip="${esc(t.label)}" data-part="tile"`
    + ` class="absolute inline-flex items-center justify-center rounded-lg border cursor-pointer transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)] aria-selected:border-primary ${tone}${t.dashed ? ' border-dashed' : ''}"`
    + ` style="left:${t.x}px;top:${t.y}px;width:${t.size}px;height:${t.size}px">${marks}`
    + (t.gate ? `<span class="absolute -top-1.5 -left-1.5 inline-flex" data-part="gate">${icon('ph-diamond', 'text-sm ' + TONE.warning.icon, true)}</span>` : '')
    + '</button>';
  const tileTone = call => FACETS.call[call]?.tone === 'primary' ? PRIMARY_EDGE + ' bg-primary/10' : 'border-base-300 bg-base-100';
  const laneBand = (l, picked, mark, tall) => `<div class="absolute rounded-box bg-base-200/70" data-part="lane" data-lane="${esc(l.key)}" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;height:${l.h}px"></div>`
    + `<button type="button" data-lane-pick="${esc(l.key)}" aria-pressed="${picked === l.key}" data-title-tip="${esc(l.label)}" aria-label="${esc(l.label)}"`
    + ` class="absolute inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-pressed:bg-primary/15 aria-pressed:ring-2 aria-pressed:ring-[var(--color-primary)]"`
    + ` style="left:${l.x + CT.pad}px;top:${l.y + CT.pad}px;width:${CT.icon}px;height:${tall}px">${mark}</button>`;
  const arrowPath = a => `<path d="${a.d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"${a.flow === 'material' ? ' stroke-dasharray="0.1 4"' : ''}${a.dashed ? ' opacity="0.5"' : ''} marker-end="url(#figure-lanes-arrow)" data-from="${esc(a.from)}" data-to="${esc(a.to)}" data-kind="${a.kind}" data-flow="${a.flow}"/>`;
  const twoLines = (ic, first, second) => ic + `<span class="min-w-0 flex flex-col"><span class="font-semibold [overflow-wrap:anywhere]">${esc(first)}</span>`
    + (second ? `<span class="[overflow-wrap:anywhere]">${esc(second)}</span>` : '') + '</span>';
  const compactFrame = (c, mark, bands, tiles, caption) => `<div class="flex flex-col gap-1 min-w-0" ${mark}>`
    + `<div class="relative shrink-0" style="width:${c.w}px;height:${c.h}px">${bands}`
    + `<svg class="absolute inset-0 pointer-events-none text-base-content/70" width="${c.w}" height="${c.h}" viewBox="0 0 ${c.w} ${c.h}" aria-hidden="true">`
    + '<defs><marker id="figure-lanes-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerUnits="userSpaceOnUse" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="currentColor"/></marker></defs>'
    + c.arrows.map(arrowPath).join('') + `</svg>${tiles}</div>`
    + `<div class="flex items-start gap-1.5 min-h-12 min-w-0 text-base leading-6" data-part="compact-caption" aria-live="polite">${caption || icon('ph-hand-tap', 'shrink-0 text-xl text-primary') + '<span>Tap a tile</span>'}</div>`
    + '</div>';
  // The caption names the pick in two lines that wrap and are never cut: a
  // job's label over its engine and what starts it, or, for a tapped lane
  // icon (opts.lane), the lane's label over its note. Two lines are reserved,
  // so a pick does not move the page.
  const compactHtml = (m, o = {}) => {
    const c = m && m.tiles ? m : compact(m);
    if (!c) return '';
    const pickedLane = c.lanes.some(l => l.key === clean(o.lane)) ? clean(o.lane) : '';
    const sel = pickedLane ? '' : clean(o.sel);
    const tile = t => {
      const f = FACETS.call[t.call] || { icon: 'ph-circle', tone: 'neutral' }, tone = TONE[f.tone] || TONE.neutral;
      return tileBtn(t, sel, tileTone(t.call), icon(f.icon, (t.mini ? 'text-base ' : 'text-xl ') + tone.icon, f.fill)
        + (t.cron ? `<span class="absolute -bottom-1.5 -right-1.5 inline-flex rounded-full bg-base-100" data-part="cron">${icon('ph-clock', 'text-sm text-info', true)}</span>` : ''));
    };
    const r = sel ? c.byId.get(sel) : null, ln = c.lanes.find(l => l.key === pickedLane);
    const f = r ? FACETS.call[clean(r.call)] : null, st = r ? FACETS.starts[clean(r.starts)] : null;
    const caption = ln ? twoLines(icon(ln.icon, 'shrink-0 text-xl text-primary'), ln.label, ln.note)
      : r ? twoLines(icon(f?.icon || 'ph-circle', 'shrink-0 text-xl ' + (TONE[f?.tone] || TONE.neutral).icon, f?.fill), r.label, [f?.label, st?.short].filter(Boolean).join(' · ')) : '';
    return compactFrame(c, 'data-figure-lanes="compact" data-diagram="program-figure-compact"',
      c.lanes.map(l => laneBand(l, pickedLane, icon(l.icon, 'text-xl text-primary'), CT.tile)).join(''), c.tiles.map(tile).join(''), caption);
  };

  // ── stages: the session processing figure ──────────────────────────────
  const KIND_COL = { input: 0, step: 1, output: 2, reader: 3 };
  const COLS = ['Reads', 'Step', 'Writes', 'Read in'];
  const stageDecl = decl => {
    const rows = (Array.isArray(decl?.rows) ? decl.rows : []).filter(b => b && clean(b.key))
      .map(b => ({ key: clean(b.key), label: clean(b.label) || clean(b.key), cols: Array.isArray(b.cols) && b.cols.length === 4 ? b.cols.map(clean) : COLS }));
    return { by: /^[a-z][a-z0-9_]*$/.test(clean(decl?.by)) ? clean(decl.by) : 'stage', rows };
  };
  const flow = (rowsIn, edgesIn, declIn) => {
    const decl = stageDecl(declIn);
    const rows = (rowsIn || []).filter(r => r?.id);
    const ids = new Set(rows.map(r => r.id));
    const edges = (edgesIn || []).filter(e => e?.from && e.to && ids.has(e.from) && ids.has(e.to));
    const laneRows = rows.filter(r => clean(r.kind) === 'lane' && r.label);
    const laneOf = new Map(rows.map(r => [r.id, clean(r.kind) === 'lane' ? r.id : clean(r.lane)]));
    const stageKeys = [...decl.rows.map(b => b.key), ...new Set(rows.map(r => clean(r[decl.by])).filter(k => k && !decl.rows.some(b => b.key === k)))];
    let letter = 0;
    const stages = stageKeys.map((k, i) => {
      const d = decl.rows.find(b => b.key === k) || { key: k, label: k, cols: COLS };
      const lanes = laneRows.filter(r => clean(r[decl.by]) === k).map(r => {
        const parts = rows.filter(x => clean(x.lane) === r.id && x.id !== r.id);
        const cols = [[], [], [], []];
        for (const x of parts) if (clean(x.kind) in KIND_COL) cols[KIND_COL[clean(x.kind)]].push(x);
        const fields = parts.filter(x => clean(x.kind) === 'field');
        const groups = [...new Set(fields.map(x => clean(x.group)))].map(g => ({ label: g, fields: fields.filter(x => clean(x.group) === g) }));
        const record = !cols.some(c => c.length) && (groups.length > 0 || !!clean(r.items));
        return { row: r, id: r.id, letter: record ? '' : String.fromCharCode(65 + letter++), cols, groups, record };
      });
      const notes = rows.filter(x => clean(x.kind) === 'note' && clean(x[decl.by]) === k);
      const noteGroups = [...new Set(notes.map(x => clean(x.group)))].map(g => ({ label: g, notes: notes.filter(x => clean(x.group) === g) }));
      return { key: k, n: i + 1, label: d.label, cols: d.cols, lanes, noteGroups };
    }).filter(s => s.lanes.length || s.noteGroups.length);
    const order = stages.flatMap(s => s.lanes.map(l => ({ id: l.id, label: l.row.label, group: s.label, letter: l.letter })));
    const lanesById = new Map(stages.flatMap(s => s.lanes).map(l => [l.id, l]));
    const legend = {
      starts: [...new Set(laneRows.map(r => clean(r.starts)).filter(k => FACETS.starts[k]))],
      call: Object.keys(FACETS.call).filter(k => rows.some(r => clean(r.call) === k)),
      writes_to: [...new Set(rows.flatMap(r => list(r.writes_to)))],
      gate: edges.some(e => clean(e.gate)),
      cron: false,
      dashed: rows.some(r => no(r.confirmed)) || edges.some(e => no(e.confirmed)),
    };
    return { stages, order, legend, edges, rows, byId: new Map(rows.map(r => [r.id, r])), laneOf, lanesById };
  };

  const flowHtml = (m, o = {}) => {
    if (!m) return '';
    const sel = clean(o.sel), links = o.links || new Map();
    const laneName = id => { const l = m.lanesById.get(m.laneOf.get(id)); return l ? (l.letter ? l.letter + '. ' : '') + l.row.label : (m.byId.get(id)?.label || id); };
    const material = e => clean(e.via) ? chip(glyph(e.icon) || 'ph-file', clean(e.via), 'neutral', { dashed: no(e.confirmed) }) : '';
    const arrow = (into, lane) => {
      const es = m.edges.filter(e => into.some(x => x.id === e.to) && m.laneOf.get(e.from) === lane.id);
      const seen = new Set(), bits = [];
      for (const e of es) { const k = clean(e.via) + '|' + clean(e.gate); if (seen.has(k)) continue; seen.add(k); bits.push(material(e) + gateChip(e.gate)); }
      return `<div class="flex flex-wrap items-center gap-1 min-h-6" data-part="arrow">${icon('ph-arrow-down', 'text-lg text-base-content/70 @xl:hidden')}${icon('ph-arrow-right', 'text-lg text-base-content/70 hidden @xl:inline')}${bits.join('')}</div>`;
    };
    // An edge that crosses lanes is drawn as a link to the other lane.
    const cross = (x, lane, dir) => m.edges.filter(e => dir === 'in' ? e.to === x.id && m.laneOf.get(e.from) !== lane.id : e.from === x.id && m.laneOf.get(e.to) !== lane.id).map(e => {
      const other = dir === 'in' ? e.from : e.to;
      return `<li class="flex flex-col gap-1 min-w-0"><span class="flex items-start gap-1.5 text-sm font-medium">${icon(dir === 'in' ? 'ph-arrow-bend-down-right' : 'ph-arrow-right', 'mt-0.5 shrink-0 text-primary')}<span class="min-w-0">${esc((dir === 'in' ? 'From ' : 'To ') + laneName(other))}</span></span>`
        + (clean(e.via) || clean(e.gate) ? `<span class="flex flex-wrap gap-1 pl-5">${material(e)}${gateChip(e.gate)}</span>` : '') + '</li>';
    }).join('');
    const crossList = (xs, lane, dir) => { const h = xs.map(x => cross(x, lane, dir)).join(''); return h ? `<ul class="flex flex-col gap-1.5" data-part="cross">${h}</ul>` : ''; };
    const colHead = t => `<div class="text-xs font-semibold uppercase tracking-wide text-base-content/75">${esc(t)}</div>`;
    const inputs = (xs, lane) => xs.map(x => `<div class="flex flex-col gap-1.5 min-w-0"><div class="font-medium text-sm leading-snug">${esc(x.label)}</div>${lineList(lines(x.items))}</div>`).join('') + crossList(xs, lane, 'in');
    const stepBox = (xs, lane) => xs.map(x => `<div class="rounded-box border p-2.5 flex flex-col gap-1.5 min-w-0${boxTone(x)}">`
      + `<div class="font-semibold text-sm leading-snug">${esc(x.label)}</div>`
      + (list(x.script).length ? `<div class="flex flex-col font-mono text-xs">${list(x.script).map(s => `<span class="[overflow-wrap:anywhere]">${esc(fileOf(s))}</span>`).join('')}</div>` : '')
      + `<div class="flex flex-wrap gap-1">${callChip(x)}</div>${lineList(lines(x.items), 'text-xs')}</div>`).join('') + crossList(xs, lane, 'in');
    const outputs = (xs, lane) => xs.map(x => `<div class="flex flex-col gap-1 min-w-0"><div class="flex flex-col font-mono text-xs">${lines(x.items).map(p => `<span class="[overflow-wrap:anywhere]">${esc(p.text)}</span>`).join('')}</div><div class="flex flex-wrap gap-1">${writesChips(x)}</div></div>`).join('');
    const readers = (xs, outs, lane) => lineList(xs.map(x => ({ icon: glyph(x.icon), text: x.label }))) + crossList(outs, lane, 'out');
    const laneHtml = (l, stage) => {
      const r = l.row, lk = links.get(r.id);
      const when = clean(r.when) ? chip((FACETS.starts[clean(r.starts)] || {}).icon || 'ph-clock', clean(r.when), 'info') : '';
      const head = `<header class="flex flex-wrap items-center gap-2">`
        + (l.letter ? `<span class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-content text-xs font-bold">${esc(l.letter)}</span>` : icon(glyph(r.icon) || 'ph-file-text', 'text-2xl text-primary'))
        + `<h5 class="font-semibold leading-tight">${esc(r.label)}</h5>${when}${l.record ? writesChips(r) : ''}${linkChip(lk)}</header>`;
      const cls = `rounded-box border bg-base-100 p-3 flex flex-col gap-3 min-w-0 cursor-pointer transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]${no(r.confirmed) ? ' border-dashed border-base-content/40' : ' border-base-300'}`;
      if (l.record) {
        return `<section ${nodeAttrs(r.id, sel, r.label)} class="${cls}" data-part="record">${head}`
          + lineList(lines(r.items))
          + `<div class="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4 gap-3">${l.groups.map(g => `<div class="flex flex-col gap-1.5 min-w-0"><div class="text-sm font-semibold">${esc(g.label)}</div>${lineList(g.fields.map(x => ({ icon: glyph(x.icon), text: x.label })))}</div>`).join('')}</div>`
          + `<div class="grid grid-cols-1 @xl:grid-cols-2 gap-3">${crossList([r], l, 'in')}${crossList([r], l, 'out')}</div></section>`;
      }
      const [ins, steps, outs, reads] = l.cols;
      const col = (i, body, into) => `<div class="flex flex-col gap-1.5 min-w-0" data-col="${i}">${colHead(stage.cols[i])}${i ? arrow(into, l) : ''}${body}</div>`;
      return `<section ${nodeAttrs(r.id, sel, r.label)} class="${cls}" data-part="flow-lane">${head}`
        + `<div class="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4 gap-x-4 gap-y-3">`
        + col(0, inputs(ins, l), [])
        + col(1, stepBox(steps, l), steps)
        + col(2, outputs(outs, l), outs)
        + col(3, readers(reads, outs, l), reads)
        + '</div></section>';
    };
    const notesHtml = s => s.noteGroups.map(g => `<div class="rounded-box border border-base-300 bg-base-200/60 p-3 flex flex-col gap-1.5" data-part="notes">${g.label ? `<div class="text-sm font-semibold">${esc(g.label)}</div>` : ''}${lineList(g.notes.map(x => ({ icon: glyph(x.icon), text: x.label })))}</div>`).join('');
    const legend = legendHtml(m.legend, [
      ...m.legend.starts.map(k => chip(FACETS.starts[k].icon, FACETS.starts[k].short, 'info')),
      chip('ph-file', 'material on the arrow', 'neutral'),
      links.size ? linkSample(o.linkLabel) : '',
    ].join(''));
    return `<div class="@container flex flex-col gap-5 min-w-0" data-figure-lanes="stages" data-diagram="program-figure-stages">${legend}`
      + m.stages.map(s => `<section class="flex flex-col gap-3 min-w-0" data-part="stage" data-stage="${esc(s.key)}">`
        + `<div class="flex items-center gap-2">${stepBadge(s.n)}<h4 class="font-semibold text-base">${esc(s.label)}</h4></div>`
        + s.lanes.map(l => laneHtml(l, s)).join('') + notesHtml(s) + '</section>').join('')
      + '</div>';
  };

  // ── flowCompact: the stages figure in one screen ───────────────────────
  // The stages model as tiles of one size with no words, a tile per lane in a
  // band per stage, the bands top to bottom in their order. A tile's icon and
  // tone are the engine of its step, or its own icon where it has none (the
  // record); an amber diamond is a condition on an arrow into it, and the
  // mark at its lower right is what starts it. A stage's lanes that exchange
  // material with another stage stand in one row; its other lanes stand in a
  // second, each under or beside the lane of its own stage it shares an edge
  // with. An arrow is one per pair of lanes and is dotted, since every edge
  // here carries material and starts nothing. Every coordinate is computed,
  // as compact()'s are.
  // Limits, tuned on the 11 lanes of the session processing diagram: five
  // lanes in a row pass 340 px, and an arrow that skips a stage runs straight
  // through the bands between, across a tile where one stands in its column.
  const ST = { tile: CT.tile, pad: CT.pad, icon: CT.icon, col: 28, gap: 20, lane: 18 };
  const flowCompact = m => {
    const stages = (m?.stages || []).filter(s => s.lanes.length);
    if (!stages.length) return null;
    const T = ST, stageOf = new Map(stages.flatMap((s, i) => s.lanes.map(l => [l.id, i])));
    const pairs = new Map(), gates = new Map();
    for (const e of m.edges) {
      const from = m.laneOf.get(e.from), to = m.laneOf.get(e.to);
      if (clean(e.gate) && !gates.has(to)) gates.set(to, clean(e.gate));
      if (from === to || !stageOf.has(from) || !stageOf.has(to)) continue;
      const k = from + '>' + to, had = pairs.get(k);
      pairs.set(k, { from, to, dashed: no(e.confirmed) && (!had || had.dashed) });
    }
    const links = [...pairs.values()];
    const other = (id, i, same) => links.filter(p => p.from === id || p.to === id).map(p => p.from === id ? p.to : p.from).filter(x => (stageOf.get(x) === i) === same);
    // A stage's rows, each a list of lanes by column, the crossing lanes
    // nearest the stage they exchange with.
    const placed = stages.map((s, i) => {
      const main = s.lanes.filter(l => other(l.id, i, false).length), rest = s.lanes.filter(l => !main.includes(l));
      if (!main.length || !rest.length) return { rows: [s.lanes], n: s.lanes.length };
      const under = [], free = from => { let c = from; while (under[c]) c++; return c; };
      for (const l of rest.filter(l => other(l.id, i, true).length)) under[free(Math.max(0, main.findIndex(x => other(l.id, i, true).includes(x.id))))] = l;
      for (const l of rest.filter(l => !under.includes(l))) under[free(0)] = l;
      const up = main.some(l => other(l.id, i, false).some(x => stageOf.get(x) < i));
      return { rows: up ? [main, under] : [under, main], n: Math.max(main.length, under.length) };
    });
    const cols = Math.max(...placed.map(p => p.n)), step = T.tile + T.col, x0 = T.pad + T.icon + T.pad;
    const w = x0 + cols * step - T.col + T.pad;
    const lanes = [], tiles = [], at = new Map();
    let y = 0;
    stages.forEach((s, i) => {
      const { rows, n } = placed[i], left = x0 + (cols - n) * step / 2, h = 2 * T.pad + rows.length * (T.tile + T.gap) - T.gap;
      lanes.push({ key: s.key, n: s.n, label: s.label, x: 0, y, w, h, rows: rows.length });
      rows.forEach((row, ri) => row.forEach((l, ci) => {
        const t = { id: l.id, label: (l.letter ? l.letter + '. ' : '') + l.row.label, x: left + ci * step, y: y + T.pad + ri * (T.tile + T.gap), size: T.tile,
          call: clean(l.cols[1].find(x => FACETS.call[clean(x.call)])?.call), icon: glyph(l.row.icon), starts: clean(l.row.starts), when: clean(l.row.when),
          gate: gates.get(l.id) || '', dashed: no(l.row.confirmed), lane: s.key, row: ri, col: ci, stage: i };
        tiles.push(t); at.set(l.id, t);
      }));
      y += h + T.lane;
    });
    const mid = t => t.x + t.size / 2, foot = t => t.y + t.size;
    const arrows = links.map(p => {
      const a = at.get(p.from), b = at.get(p.to), down = b.stage > a.stage, ax = mid(a), bx = mid(b);
      let d;
      if (a.stage !== b.stage) {
        // Through the gutter beside the lane it leaves.
        const la = lanes[a.stage], g = down ? la.y + la.h + T.lane / 2 : la.y - T.lane / 2;
        d = `M${ax} ${down ? foot(a) + 1 : a.y - 1}${ax === bx ? '' : `V${g}H${bx}`}V${down ? b.y - 3 : foot(b) + 3}`;
      } else if (a.col === b.col) d = `M${ax} ${b.row > a.row ? foot(a) + 1 : a.y - 1}V${b.row > a.row ? b.y - 3 : foot(b) + 3}`;
      else {
        // Through the space between the stage's two rows, or, where it has
        // one, just under it; it leaves beside the middle, where an arrow in
        // the same column may stand.
        const two = lanes[a.stage].rows > 1, side = t => two && t.row ? t.y : foot(t), out = t => two && t.row ? -1 : 1;
        const g = two ? lanes[a.stage].y + T.pad + T.tile + T.gap / 2 : foot(a) + T.pad + 3;
        d = `M${ax + (bx > ax ? 8 : -8)} ${side(a) + out(a)}V${g}H${bx}V${side(b) + 3 * out(b)}`;
      }
      return { kind: a.stage === b.stage ? 'edge' : 'cross', flow: 'material', from: p.from, to: p.to, dashed: p.dashed, d };
    });
    return { w, h: y - T.lane, lanes, tiles, arrows };
  };
  // The caption names the pick as compactHtml's does: a lane's letter and
  // label over its engine and when it runs, or a tapped stage's label.
  const flowCompactHtml = (m, o = {}) => {
    const c = m && m.tiles ? m : flowCompact(m);
    if (!c) return '';
    const pickedLane = c.lanes.some(l => l.key === clean(o.lane)) ? clean(o.lane) : '';
    const sel = pickedLane ? '' : clean(o.sel);
    const face = (t, cls) => { const f = FACETS.call[t.call]; return f ? icon(f.icon, cls + ' ' + (TONE[f.tone] || TONE.neutral).icon, f.fill) : icon(t.icon || 'ph-circle', cls + ' text-primary'); };
    const tile = t => tileBtn(t, sel, tileTone(t.call), face(t, 'text-xl')
      + (FACETS.starts[t.starts] ? `<span class="absolute -bottom-1.5 -right-1.5 inline-flex rounded-full bg-base-100" data-part="starts">${icon(FACETS.starts[t.starts].icon, 'text-sm text-base-content/70')}</span>` : ''));
    const p = c.tiles.find(t => t.id === sel), ln = c.lanes.find(l => l.key === pickedLane);
    const caption = ln ? twoLines(stepBadge(ln.n), ln.label, '') : p ? twoLines(face(p, 'shrink-0 text-xl'), p.label, [FACETS.call[p.call]?.label, p.when].filter(Boolean).join(' · ')) : '';
    return compactFrame(c, 'data-figure-lanes="stages-compact" data-diagram="program-figure-stages-compact"',
      c.lanes.map(l => laneBand(l, pickedLane, stepBadge(l.n), CT.tile)).join(''), c.tiles.map(tile).join(''), caption);
  };

  // A lane's card: what it reads and writes, its scripts as links, the
  // arrows into and out of it with their material and conditions, and its evidence.
  const flowDetail = (id, rowsIn, edgesIn, declIn) => {
    const m = flow(rowsIn, edgesIn, declIn);
    const l = m.lanesById.get(id);
    if (!l) return null;
    const r = l.row, stage = m.stages.find(s => s.lanes.includes(l));
    const joinItems = x => [clean(x.label), ...lines(x.items).map(i => i.text)].filter(Boolean).join('; ');
    const edgeText = e => [clean(e.via), clean(e.gate) && 'only if ' + clean(e.gate), no(e.confirmed) && '(unconfirmed)'].filter(Boolean).join(', ');
    const name = x => { const ln = m.lanesById.get(m.laneOf.get(x)); return ln ? (ln.letter ? ln.letter + '. ' : '') + ln.row.label : (m.byId.get(x)?.label || x); };
    const scripts = l.cols[1].flatMap(x => list(x.script)).map(blob);
    const partIds = new Set([r.id, ...l.cols.flat().map(x => x.id)]);
    const ins = m.edges.filter(e => partIds.has(e.to) && !partIds.has(e.from));
    const outs = m.edges.filter(e => partIds.has(e.from) && !partIds.has(e.to));
    const inner = m.edges.filter(e => partIds.has(e.from) && partIds.has(e.to));
    const rows = [
      stage && { k: 'Stage', v: stage.label },
      clean(r.when) && { k: 'Runs', v: clean(r.when) },
      ...l.cols[0].map((x, i) => ({ k: i ? '' : stage?.cols[0] || 'Reads', v: joinItems(x) })),
      ...l.cols[1].map((x, i) => ({ k: i ? '' : 'Step', v: joinItems(x) })),
      scripts.length === 1 ? { k: 'Script', ...scripts[0] } : scripts.length ? { k: 'Scripts', v: scripts.map(s => s.v).join('; '), links: scripts } : null,
      ...l.cols[1].filter(x => FACETS.call[clean(x.call)]).map((x, i) => ({ k: i ? '' : 'Engine', v: FACETS.call[clean(x.call)].label })),
      ...l.cols[2].map((x, i) => ({ k: i ? '' : 'Writes', v: lines(x.items).map(p => p.text).join('; ') + (clean(x.writes_to) ? ' (' + list(x.writes_to).map(w => FACETS.writes_to[w]?.label || w).join(', ') + ')' : '') })),
      l.cols[3].length ? { k: stage?.cols[3] || 'Read in', v: l.cols[3].map(x => clean(x.label)).join('; ') } : null,
      ...l.groups.map((g, i) => ({ k: i ? '' : 'Holds', v: g.label + ': ' + g.fields.map(x => clean(x.label)).join('; ') })),
      ...inner.filter(e => clean(e.via) || clean(e.gate)).map((e, i) => ({ k: i ? '' : 'Carries', v: edgeText(e) })),
      ...ins.map((e, i) => ({ k: i ? '' : 'From', v: name(e.from) + (edgeText(e) ? ': ' + edgeText(e) : '') })),
      ...outs.map((e, i) => ({ k: i ? '' : 'To', v: name(e.to) + (edgeText(e) ? ': ' + edgeText(e) : '') })),
      (clean(r.confirmed) || clean(r.evidence)) && { k: no(r.confirmed) ? 'Unconfirmed' : 'Evidence', v: clean(r.evidence) },
    ].filter(Boolean);
    return { title: (l.letter ? l.letter + '. ' : '') + r.label, rows };
  };

  const usable = (layout, rows) => {
    const rs = (rows || []).filter(r => r?.id);
    if (layout === 'lanes') return rs.some(r => clean(r.starts) || clean(r.tick_order));
    if (layout === 'stages') return rs.some(r => clean(r.kind) === 'lane');
    return false;
  };
  // Link chips between two declared diagrams: a stages lane names the
  // jobs it covers in `jobs` (else its own id); a lanes row links to the
  // first lane naming it, and a lane to the first job it names that exists.
  // Each figure is { key, label, layout, rows }; the map is for `a`.
  const crossLinks = (a, b) => {
    const out = new Map();
    if (!a || !b || a.key === b.key) return out;
    const [jobsFig, flowFig] = a.layout === 'lanes' && b.layout === 'stages' ? [a, b] : a.layout === 'stages' && b.layout === 'lanes' ? [b, a] : [];
    if (!jobsFig) return out;
    const jobIds = new Set((jobsFig.rows || []).filter(r => r?.id && r.label).map(r => r.id));
    for (const lane of (flowFig.rows || []).filter(r => r?.id && clean(r.kind) === 'lane')) {
      const named = (list(lane.jobs).length ? list(lane.jobs) : [lane.id]).filter(id => jobIds.has(id));
      if (!named.length) continue;
      if (a === flowFig) out.set(lane.id, { fig: b.key, id: named[0], label: b.label });
      else for (const id of named) if (!out.has(id)) out.set(id, { fig: b.key, id: lane.id, label: b.label });
    }
    return out;
  };
  const order = (layout, rows, edges, decl) => layout === 'lanes' ? jobs(rows, edges, decl).order : layout === 'stages' ? flow(rows, edges, decl).order : [];

  window.FigureLanes = { FACETS, usable, jobs, jobsHtml, compact, compactHtml, flow, flowHtml, flowCompact, flowCompactHtml, flowDetail, order, crossLinks };
})();
