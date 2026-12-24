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
//            Four columns serve the path drawing: `short`, a name of a word
//            or two (lanes and readers); `pace`, when it runs; `slow`, what
//            holds it back; `agents`, a source's programs; and `wait`, how long a
//            result takes, "<minutes> <words>|<minutes> <words>", a first wait
//            and then a slower case.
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
//   compact(model)               the lanes model as rows placed in px: { w, h, bands, rows, lines, arrows }
//   compactHtml(model, opts)     its HTML, one screen tall with a key; opts { sel }
//   flow(rows, edges, decl)      the stages model: { stages, order, legend }
//   flowHtml(model, opts)        its HTML; opts { sel, links }
//   path(model)                  the stages model as one path: { rec, hub, sources, results, beside, way }, or null past its limits
//   pathHtml(model, opts)        its HTML, one phone screen tall; opts { sel, lit }
//   waitHtml(model, opts)        the same lanes by how long each result takes, from the `wait` column; opts { sel }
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
  // A row per job, in a band per way a job starts. The ordered lane's heading
  // is its head, and its steps are numbered down one line. A row that belongs
  // to a step (the rows after the step's first, what it runs, what it does in
  // the same call) hangs from it by an elbow. A row holds its engine's icon,
  // the job's name (`short`, else `label`) and at the right what starts it
  // (`when`, else its schedule, else its condition). A dotted arrow on the
  // right carries data between bands and starts nothing. Every coordinate is
  // computed here, so the arrows need no measuring in the page and a node
  // test can hold the geometry.
  // A lane with a row that feeds the head stands above the ordered lane, any
  // other below, its rows ordered so that their arrows nest.
  const CR = { w: 348, row: 28, band: 6, foot: 4, badge: 18, icon: 46, kid: 68, side: 18, rail: 9 };
  const compact = m => {
    if (!m || !m.lanes.length) return null;
    const T = CR, tick = m.lanes.find(l => l.head) || null, sides = m.lanes.filter(l => l !== tick);
    const feedsHead = l => tick && l.boxes.some(r => m.edges.some(e => e.from === r.id && e.to === tick.head.id));
    const laneKey = new Map();
    for (const l of m.lanes) for (const r of [l.head, ...l.steps.flatMap(s => s.rows.flatMap(x => [x, ...(m.inside.get(x.id) || []), ...(m.runs.get(x.id) || [])])), ...l.boxes]) if (r) laneKey.set(r.id, l.key);
    const cross = m.edges.filter(e => laneKey.has(e.from) && laneKey.has(e.to) && laneKey.get(e.from) !== laneKey.get(e.to));
    const when = r => clean(r.when) || clean(r.cron) || (clean(r.gate) && 'if ' + clean(r.gate));
    const rows = [], bands = [], at = new Map();
    let y = 0;
    const put = (r, x, o = {}) => {
      const t = { id: r.id, label: r.label, name: clean(r.short) || r.label, when: when(r), x, y, h: T.row, call: clean(r.call), gate: clean(r.gate), cron: clean(r.cron), dashed: no(r.confirmed), n: 0, host: '', head: false, ...o };
      t.cy = y + T.row / 2;
      rows.push(t); at.set(r.id, t); y += t.h;
      return t;
    };
    const band = (l, fill) => {
      const b = { key: l.key, label: l.label, note: l.note, icon: l.icon, y, head: l.head ? l.head.id : '' };
      bands.push(b);
      if (l.head) put(l.head, T.side, { name: l.label, head: true, lane: l.key, icon: l.icon });
      else y += T.row;
      fill();
      y += T.foot; b.h = y - b.y; y += T.band;
    };
    const rank = new Map((tick ? tick.steps : []).flatMap(s => s.rows).map((r, i) => [r.id, i]));
    const side = (l, above) => {
      const far = r => { const e = cross.find(e => e.from === r.id || e.to === r.id); return e ? rank.get(e.from === r.id ? e.to : e.from) ?? -1 : above ? Infinity : -1; };
      band(l, () => [...l.boxes].map((r, i) => ({ r, i, k: far(r) })).sort((a, b) => b.k - a.k || a.i - b.i).forEach(({ r }) => put(r, T.side, { lane: l.key })));
    };
    for (const l of sides.filter(feedsHead)) side(l, true);
    if (tick) band(tick, () => {
      for (const s of tick.steps) s.rows.forEach((r, i) => {
        const o = { lane: tick.key }, host = s.rows[0].id;
        put(r, i ? T.kid : T.icon, i ? { ...o, host } : { ...o, n: s.n });
        for (const k of m.inside.get(r.id) || []) put(k, T.kid, { ...o, host });
        for (const k of m.runs.get(r.id) || []) put(k, T.kid, { ...o, host });
      });
      for (const r of tick.boxes) put(r, T.icon, { lane: tick.key });
    });
    for (const l of sides.filter(l => !feedsHead(l))) side(l, false);
    // A row nothing starts but a person names at its right the job it
    // exchanges data with, since its arrow alone is slow to follow.
    for (const t of rows) if (!t.when) {
      const out = cross.find(e => e.from === t.id), into = cross.find(e => e.to === t.id), o = at.get(out ? out.to : into?.from);
      if (o) t.trade = { to: !!out, name: o.name };
    }
    // The line down the steps, an elbow to each row a step holds, and an
    // arrow per edge between bands, the longest on the outermost rail.
    const lines = [], steps = rows.filter(t => t.n);
    if (steps.length > 1) lines.push({ kind: 'steps', d: `M${T.badge} ${steps[0].cy}V${steps[steps.length - 1].cy}` });
    for (const t of rows.filter(t => t.host)) lines.push({ kind: 'part', from: t.host, to: t.id, d: `M${T.icon} ${at.get(t.host).cy + 11}V${t.cy}H${t.x - 11}` });
    const span = e => Math.abs(at.get(e.from).cy - at.get(e.to).cy), rails = [];
    const arrows = cross.map(e => ({ e, lo: Math.min(at.get(e.from).cy, at.get(e.to).cy), hi: Math.max(at.get(e.from).cy, at.get(e.to).cy) })).sort((a, b) => span(a.e) - span(b.e)).map(({ e, lo, hi }) => {
      let k = 0;
      while ((rails[k] || []).some(r => lo <= r.hi && hi >= r.lo)) k++;
      (rails[k] ||= []).push({ lo, hi });
      return { kind: 'cross', flow: 'material', from: e.from, to: e.to, dashed: no(e.confirmed), rail: k };
    });
    const inner = T.w - 9 - Math.max(0, rails.length - 1) * T.rail;
    for (const a of arrows) a.d = `M${inner - 8} ${at.get(a.from).cy}H${inner + a.rail * T.rail}V${at.get(a.to).cy}H${inner - 7}`;
    return { w: T.w, h: y - T.band, inner: inner - 12, bands, rows, lines, arrows };
  };
  const arrowPath = a => `<path d="${a.d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"${a.flow === 'material' ? ' stroke-dasharray="0.1 4"' : ''}${a.dashed ? ' opacity="0.5"' : ''} marker-end="url(#figure-lanes-arrow)" data-from="${esc(a.from)}" data-to="${esc(a.to)}" data-kind="${a.kind}" data-flow="${a.flow}"/>`;
  const arrowLayer = (c, paths) => `<svg class="absolute inset-0 pointer-events-none text-base-content/70" width="${c.w}" height="${c.h}" viewBox="0 0 ${c.w} ${c.h}" aria-hidden="true">`
    + '<defs><marker id="figure-lanes-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerUnits="userSpaceOnUse" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="currentColor"/></marker></defs>'
    + paths + '</svg>';
  // A picked job's row is ringed and its arrows take the primary color.
  const compactHtml = (m, o = {}) => {
    const c = m && m.rows ? m : compact(m);
    if (!c) return '';
    const sel = clean(o.sel), T = CR;
    const face = call => { const f = FACETS.call[call] || { icon: 'ph-circle', tone: 'neutral' }; return icon(f.icon, 'text-lg ' + (TONE[f.tone] || TONE.neutral).icon, f.fill); };
    const row = t => `<button type="button" ${nodeAttrs(t.id, sel, t.head ? t.name + ': ' + t.label : t.label)} data-title-tip="${esc(t.label)}" data-part="${t.head ? 'head' : 'job'}"`
      + ` class="absolute flex items-center gap-1.5 px-1 rounded-lg text-left text-sm cursor-pointer transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:bg-primary/10 aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]${t.dashed ? ' opacity-60' : ''}"`
      + ` style="left:${t.x - 14}px;top:${t.y}px;width:${c.inner - t.x + 14}px;height:${t.h}px">`
      + `<span class="inline-flex size-5 shrink-0 items-center justify-center">${t.head ? icon(t.icon, 'text-xl text-primary') : face(t.call)}</span>`
      + `<span class="min-w-0 flex-1 truncate ${t.head ? 'font-semibold' : ''}">${esc(t.name)}</span>`
      + (t.when ? `<span class="shrink-0 max-w-32 truncate text-xs text-base-content/70 tabular-nums" data-part="when">${esc(t.when)}</span>` : '')
      + (t.trade ? `<span class="shrink-0 max-w-40 inline-flex items-center gap-1 text-xs text-base-content/70" data-part="trade"><span>${t.trade.to ? 'to' : 'from'}</span><span class="truncate">${esc(t.trade.name)}</span></span>` : '') + '</button>';
    const badge = t => `<span class="absolute inline-flex size-5 items-center justify-center rounded-full bg-neutral text-neutral-content text-xs font-bold tabular-nums pointer-events-none" data-part="step" style="left:${T.badge - 10}px;top:${t.cy - 10}px">${t.n}</span>`;
    const bandHtml = b => `<div class="absolute rounded-box bg-base-200/70" data-part="lane" data-lane="${esc(b.key)}" style="left:0;top:${b.y}px;width:${c.w}px;height:${b.h}px"></div>`
      + (b.head ? '' : `<div class="absolute flex items-center gap-1.5 text-sm" style="left:${T.side - 9}px;top:${b.y}px;height:${T.row}px">${icon(b.icon, 'text-xl text-primary')}<span class="font-semibold">${esc(b.label)}</span></div>`);
    const engines = Object.keys(FACETS.call).filter(k => c.rows.some(r => r.call === k));
    const key = `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/70 pt-1" style="max-width:${c.w}px" data-part="compact-key">`
      + engines.map(k => `<span class="inline-flex items-center gap-1">${face(k)}<span>${esc(FACETS.call[k].label)}</span></span>`).join('')
      + (c.rows.some(t => t.n) ? '<span class="inline-flex items-center gap-1"><span class="inline-flex size-4 items-center justify-center rounded-full bg-neutral text-neutral-content font-bold" aria-hidden="true">1</span><span>run order</span></span>' : '')
      + (c.arrows.length ? '<span class="inline-flex items-center gap-1"><i class="ph ph-dots-three text-lg" aria-hidden="true"></i><i class="ph ph-caret-right -ml-2.5" aria-hidden="true"></i><span>data only, starts nothing</span></span>' : '') + '</div>';
    return `<div class="flex flex-col min-w-0" data-figure-lanes="compact" data-diagram="program-figure-compact"><div class="relative shrink-0" style="width:${c.w}px;height:${c.h}px">`
      + c.bands.map(bandHtml).join('') + arrowLayer(c, c.lines.map(l => `<path d="${l.d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity="0.5" data-kind="${l.kind}"/>`).join('') + c.arrows.map(a => arrowPath(a).replace('<path ', `<path${a.from === sel || a.to === sel ? ' class="text-primary"' : ''} `)).join(''))
      + c.rows.map(row).join('') + c.rows.filter(t => t.n).map(badge).join('') + `</div>${key}</div>`;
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

  // ── path: the stages figure as one picture ─────────────────────────────
  // From the agents that write a session, down to the places a person reads
  // what was made of it, one phone screen tall. The lanes and edges decide
  // what is drawn, and each word is a cell of the nodes CSV:
  //
  //   sources   each lane with an edge into the record: its machine (`icon`
  //             ph-cloud, else a laptop), a robot per name in `agents`
  //   record    the lane drawn as a sheet, its lines grey
  //   the hub   the lane the record feeds that feeds another lane in turn:
  //             the robot that reads each record, and the sheet it writes, its
  //             lines coloured. Its `slow` stands across its columns
  //   results   the hub, the lanes it feeds, then the record's other lanes, a
  //             column each: `pace`, the result (`short`), an icon per reader,
  //             and the first reader that has a `short`. A lane other than the
  //             hub with a `slow` has its pace in amber
  //   beside    the lanes that nothing on the path feeds, in a row at the foot
  //
  // A tap on a mark picks its lane; `lit` names a lane whose way down from the
  // sources is drawn in the primary color. Below its pace a column is lit for
  // its own lane only, since a lane the hub feeds does not pass through the
  // hub's column.
  // Phone: 342 px wide, which fits a 375 px window; a narrower one scrolls it
  // sideways, since five columns of words cannot go under 66 px each.
  // Limits: two sources and five results. More of either gives null, and the
  // tab then opens on the full drawing.
  const PT = { w: 342, record: 171, bus: 108, hub: 116, slow: 194, pace: 250, result: 300, places: 402, foot: 466, h: 516 };
  const path = m => {
    const rec = m?.lanesById && [...m.lanesById.values()].find(l => l.record);
    if (!rec) return null;
    const pairs = [], seen = new Set();
    for (const e of m.edges) {
      const from = m.laneOf.get(e.from), to = m.laneOf.get(e.to), k = from + '>' + to;
      if (from !== to && !seen.has(k) && m.lanesById.has(from) && m.lanesById.has(to)) { seen.add(k); pairs.push({ from, to }); }
    }
    const into = id => pairs.filter(p => p.to === id).map(p => p.from), out = id => pairs.filter(p => p.from === id).map(p => p.to);
    const sources = into(rec.id), direct = out(rec.id), hub = direct.find(id => out(id).length) || '';
    const fed = hub ? out(hub).filter(id => id !== rec.id && !direct.includes(id)) : [];
    const results = [...(hub ? [hub, ...fed] : []), ...direct.filter(id => id !== hub)];
    if (!sources.length || sources.length > 2 || !results.length || results.length > 5) return null;
    // Its columns hold short names only: rows without them leave the tab to the full drawing.
    if (![rec.id, ...results].every(id => clean(m.lanesById.get(id).row.short))) return null;
    const on = new Set([rec.id, ...sources, ...results]);
    const col = PT.w / results.length, x = i => (i + 0.5) * col;
    const lane = id => {
      const l = m.lanesById.get(id), r = l.row, reads = l.cols[3];
      return { id, label: (l.letter ? l.letter + '. ' : '') + r.label, short: clean(r.short) || r.label, pace: clean(r.pace), slow: clean(r.slow), waits: clean(r.wait).split('|').map(x => /^(\d+)\s+(.+)$/.exec(x.trim())).filter(Boolean).map(x => ({ min: +x[1], says: x[2] })), starts: clean(r.starts),
        icon: glyph(r.icon), agents: list(r.agents), call: clean(l.cols[1].find(s => FACETS.call[clean(s.call)])?.call),
        place: clean(reads.find(s => clean(s.short))?.short), placeIcon: glyph(reads.find(s => clean(s.short))?.icon) };
    };
    const span = hub ? 1 + fed.length : 0;
    return { rec: lane(rec.id), hub: hub && { ...lane(hub), stage: m.stages.find(s => s.lanes.some(l => l.id === hub))?.label || '' }, span, col,
      sources: sources.map((id, i) => ({ ...lane(id), right: i === 1 })),
      results: results.map((id, i) => ({ ...lane(id), x: x(i), fed: i < span })),
      beside: [...m.lanesById.keys()].filter(id => !on.has(id)).map(lane),
      besideLabel: m.stages.find(s => s.lanes.length && s.lanes.every(l => !on.has(l.id)))?.label || '',
      // A lane's way down from the sources, itself included.
      way: id => { const w = new Set(), go = k => { if (!on.has(k) || w.has(k)) return; w.add(k); into(k).forEach(go); }; go(id); return w; } };
  };
  // One robot, its head's centre at x, y.
  const robotG = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" stroke="currentColor" stroke-width="2" fill="none"><path d="M0 -9v-4M-4 4h8M-4.5 23v3M4.5 23v3"/><circle cy="-15" r="2" fill="currentColor" stroke="none"/>`
    + '<rect x="-11" y="-9" width="22" height="17" rx="4" fill="var(--color-base-100)"/><rect x="-9" y="11" width="18" height="12.5" rx="4" fill="var(--color-base-100)"/><path d="M-4 4h8"/><circle cx="-4.5" cy="-1.5" r="2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="-1.5" r="2" fill="currentColor" stroke="none"/></g>';
  const SHEET = [0.8, 0.55, 0.95, 0.7, 0.85, 0.5];
  const sheetG = (x, y, w, h, tones) => `<path d="M${x} ${y}h${w - 9}l9 9v${h - 9}h${-w}z" fill="var(--color-base-100)"/><path d="M${x + w - 9} ${y}v9h9" fill="none"/>`
    + SHEET.map((f, i) => `<rect x="${x + 6}" y="${y + 11 + i * (h - 16) / 6}" width="${(w - 12) * f}" height="4" rx="2" fill="${tones[i % tones.length]}" stroke="none"/>`).join('');
  const pathHtml = (m, o = {}) => {
    const c = path(m);
    if (!c) return '';
    const T = PT, sel = clean(o.sel), way = clean(o.lit) ? c.way(clean(o.lit)) : new Set();
    const go = (d, ids, lit = ids.every(i => way.has(i))) => `<path d="${d}" marker-end="url(#session-path-arrow)" stroke="currentColor" stroke-width="${lit ? 2.5 : 1.5}" class="${lit ? 'text-primary' : 'text-[color-mix(in_oklab,var(--color-base-content)_60%,var(--color-base-100))]'}" data-to="${esc(ids.at(-1))}"/>`;
    const face = (l, cls) => { const f = FACETS.call[l.call]; return f ? icon(f.icon, cls + ' ' + (TONE[f.tone] || TONE.neutral).icon, f.fill) : ''; };
    // Each mark is one button over the drawing; its words are its own.
    const mark = (l, part, [x, y, w, h], body, cls = '') => `<button type="button" ${nodeAttrs(l.id, sel, l.label)} data-part="${part}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"`
      + ` class="absolute rounded-lg cursor-pointer text-center text-sm leading-tight transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)] ${cls}">${body}</button>`;
    const AMBER = 'border border-amber-400 bg-amber-100 text-amber-950';
    const gray = 'color-mix(in oklab,var(--color-base-content) 35%,var(--color-base-100))';
    const machine = s => {
      const x = s.right ? T.w - 96 : 0, n = s.agents.length || 1, mid = x + 48;
      return (s.icon === 'ph-cloud' ? `<path d="M${x + 20} 56a15 15 0 0 1 0-30a23 23 0 0 1 42-9a19 19 0 0 1 16 39z"/>` : `<rect x="${x + 6}" y="4" width="84" height="48" rx="5"/><path d="M${x} 56h96" stroke-width="3.5"/>`)
        + `<g class="text-base-content">${Array.from({ length: n }, (_, i) => robotG(mid + (i - (n - 1) / 2) * 36, 28, 0.8)).join('')}</g>`;
    };
    const mid = T.record, busTo = r => `M${mid} 82V${T.bus}H${r.x}V${T.pace - 4}`;
    const hubMid = c.span * c.col / 2;
    const svg = `<svg class="absolute inset-0 pointer-events-none text-base-content/70" width="${T.w}" height="${T.h}" viewBox="0 0 ${T.w} ${T.h}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
      + '<defs><marker id="session-path-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto"><path d="M1 1L6 4L1 7" fill="none" stroke="context-stroke" stroke-width="1.5"/></marker></defs>'
      + c.sources.map(s => machine(s) + go(s.right ? `M${T.w - 100} 48H${mid + 30}` : `M100 48H${mid - 30}`, [s.id, c.rec.id])).join('')
      + sheetG(mid - 24, 20, 48, 60, [gray])
      + c.results.filter(r => !r.fed).map(r => go(busTo(r), [c.rec.id, r.id])).join('')
      + (c.hub ? go(`M${mid} 82V${T.bus}H34V${T.hub + 4}`, [c.rec.id, c.hub.id])
        + `<g class="text-primary"><path d="M8 ${T.hub + 58}V${T.hub + 32}a26 24 0 0 1 52 0v26z" fill="color-mix(in oklab,var(--color-primary) 10%,var(--color-base-100))"/>${robotG(34, T.hub + 30, 0.85)}${go(`M65 ${T.hub + 34}H82`, [c.hub.id, c.hub.id])}`
        + sheetG(88, T.hub + 4, 44, 54, ['var(--color-primary)']) + '</g>'
        + c.results.filter(r => r.fed).map(r => go(`M${r.x} ${T.slow + 36}V${T.pace - 4}`, [c.hub.id, r.id], r.id === clean(o.lit))).join('') : '')
      + c.results.map(r => go(`M${r.x} ${T.pace + 36}V${T.result - 4}`, [r.id], r.id === clean(o.lit)) + go(`M${r.x} ${T.result + 80}V${T.places - 5}`, [r.id], r.id === clean(o.lit))).join('') + '</svg>';
    const paceLine = l => l.pace ? `<span class="flex items-center justify-center gap-1 text-xs text-base-content/70">${icon('ph-clock', 'shrink-0')}<span>${esc(l.pace)}</span></span>` : '';
    const sources = c.sources.map(s => mark(s, 'source', [s.right ? T.w - 124 : 0, 0, s.right ? 124 : 110, 102],
      `<span class="absolute inset-x-0 bottom-1 flex flex-col gap-0.5 ${s.right ? 'items-end pr-1' : 'pl-1 pr-2.5'}"><span class="font-medium whitespace-nowrap tracking-tight">${esc(s.agents.join(', ') || s.short)}</span>${paceLine(s)}</span>`)).join('');
    const record = mark(c.rec, 'record', [mid - 46, 0, 92, 84], `<span class="absolute inset-x-0 top-0 text-xs font-semibold whitespace-nowrap">${esc(c.rec.short)}</span>`);
    const hub = c.hub ? mark(c.hub, 'hub', [0, T.hub - 2, 2 * hubMid + 8, 76], `<span class="absolute inset-x-0 bottom-0 text-xs font-semibold text-primary whitespace-nowrap tracking-tight">${esc(c.hub.stage)}</span>`) + (c.hub.slow ? mark(c.hub, 'slow', [0, T.slow, 2 * hubMid - 2, 36], `<span class="flex items-center gap-1.5 px-1.5 text-left text-sm leading-tight tracking-tight">${icon('ph-hourglass-medium', 'shrink-0 text-lg text-amber-500', true)}<span>${esc(c.hub.slow)}</span></span>`, AMBER) : '') : '';
    const results = c.results.map(r => {
      const x = r.x - c.col / 2 + 1, w = c.col - 2, slow = r.slow && r.id !== c.hub?.id;
      return mark(r, 'result', [x, T.pace, w, T.foot - T.pace - 6], `<span class="absolute inset-x-0 top-0 h-[34px] flex flex-col items-center justify-center rounded-lg text-xs tracking-tight whitespace-nowrap ${slow ? AMBER : 'bg-base-200'}" data-part="pace">${icon(r.starts === 'hand' ? 'ph-hand-pointing' : 'ph-clock', slow ? 'text-amber-500' : 'text-base-content/70')}<span>${esc(r.pace)}</span></span>`
        + `<span class="absolute inset-x-0 h-[78px] flex flex-col items-center pt-1 rounded-lg border bg-base-100 ${slow ? 'border-dashed border-amber-400' : 'border-base-300'}" style="top:${T.result - T.pace}px">${face(r, 'text-lg')}<span class="font-medium tracking-tight">${esc(r.short)}</span></span>`
        + `<span class="absolute inset-x-0 flex flex-col items-center gap-0.5" style="top:${T.places - T.pace}px"><span class="flex justify-center gap-px text-base text-base-content/80">${icon(r.placeIcon)}</span><span>${esc(r.place)}</span></span>`);
    }).join('');
    const beside = c.beside.length ? `<div class="absolute inset-x-0 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm tracking-tight" style="top:${T.foot}px" data-part="beside"><span class="w-full text-xs text-base-content/70">${esc(c.besideLabel)}</span>`
      + c.beside.map(l => `<button type="button" ${nodeAttrs(l.id, sel, l.label)} data-part="aside" class="inline-flex items-center gap-1 rounded-lg border border-base-300 bg-base-100 px-1 py-1 whitespace-nowrap cursor-pointer hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]">${face(l, '')}<span>${esc(l.short)}</span></button>`).join('') + '</div>' : '';
    const key = Object.keys(FACETS.call).filter(k => [...c.results, ...c.beside].some(l => l.call === k)).map(k => `<span class="inline-flex items-center gap-1">${face({ call: k }, 'text-base')}<span>${esc(FACETS.call[k].label)}</span></span>`).join('');
    return `<div class="flex flex-col gap-1 min-w-0" data-figure-lanes="path" data-diagram="session-path"><div class="relative shrink-0" style="width:${T.w}px;height:${T.h}px">`
      + `<div class="absolute inset-x-0 rounded-box bg-primary/5" style="top:${T.places - 6}px;height:${T.foot - T.places + 2}px"></div>${svg}${sources}${record}${hub}${results}${beside}</div>`
      + `<div class="flex flex-wrap gap-x-3 text-xs text-base-content/70" data-part="path-key">${key}</div></div>`;
  };

  // The same lanes by how long each result takes to appear: a bar per wait
  // named in the `wait` column, on one axis from the session's pause, whose ticks stand at the log of the
  // minutes. A lane someone starts by hand has no wait to measure, so its bar is
  // open, from the end of the hub's first wait. A phone shows it unchanged.
  const TICKS = [[0, 'from the pause'], [15, '15 min'], [60, '1 h'], [180, '3 h'], [1440, '1 day']];
  const waitHtml = (m, o = {}) => {
    const c = path(m);
    if (!c) return '';
    const W = PT.w, X0 = 6, X = v => X0 + (W - X0 - 26) * Math.log1p(v) / Math.log1p(1440), sel = clean(o.sel);
    const lanes = [...c.sources, ...c.results], from = c.hub?.waits[0]?.min || 0;
    const rows = lanes.flatMap(l => l.waits.length ? l.waits.map((w, i) => ({ l, ...w, again: i > 0 })) : l.starts === 'hand' ? [{ l, open: true, says: 'until someone starts it' }] : []);
    if (!rows.length) return '';
    const row = ({ l, min, says, again, open }) => {
      const x = open ? X(from) : X0, w = Math.max(12, (open ? W : X(min)) - x), inside = open || x + w > 220, f = FACETS.call[l.call];
      const tone = again || open ? 'bg-amber-100 border border-amber-400 text-amber-950' + (open ? ' border-dashed' : '') : f?.tone === 'primary' ? 'bg-primary text-primary-content' : 'bg-[color-mix(in_oklab,var(--color-base-content)_65%,var(--color-base-100))] text-base-100';
      const name = l.agents.join(', ') || l.short, place = l.place;
      return `<button type="button" ${nodeAttrs(l.id, sel, l.label)} data-part="wait" class="relative block w-full h-11 rounded-lg text-left text-sm leading-tight tracking-tight cursor-pointer hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-selected:ring-2 aria-selected:ring-[var(--color-primary)]">`
        + `<span class="absolute inset-x-1.5 top-1 flex items-center gap-1.5">${f ? icon(f.icon, 'shrink-0 text-base ' + (TONE[f.tone] || TONE.neutral).icon, f.fill) : icon('ph-file-text', 'shrink-0 text-base text-base-content/70')}<span class="font-medium whitespace-nowrap">${esc(name)}</span>`
        + (place && !again ? `<span class="ml-auto inline-flex items-center gap-1 text-xs text-base-content/70 whitespace-nowrap">${esc(place)}${icon(l.placeIcon, 'text-base')}</span>` : '') + '</span>'
        + `<span class="absolute top-6 h-4 rounded-full flex items-center justify-end px-2 text-xs whitespace-nowrap ${tone}" style="left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">${inside ? esc(says) : ''}</span>`
        + (inside ? '' : `<span class="absolute top-6 h-4 flex items-center text-xs text-base-content/70 whitespace-nowrap" style="left:${(x + w + 6).toFixed(1)}px">${esc(says)}</span>`) + '</button>';
    };
    return `<div class="relative shrink-0 pt-6" style="width:${W}px" data-figure-lanes="wait" data-diagram="session-wait">`
      + TICKS.map(([v, t]) => `<span class="absolute top-0 ${v ? '-translate-x-1/2' : ''} text-xs text-base-content/70 whitespace-nowrap" style="left:${X(v).toFixed(1)}px">${t}</span><span class="absolute top-5 bottom-0 w-px bg-base-300" style="left:${X(v).toFixed(1)}px" aria-hidden="true"></span>`).join('')
      + `<div class="flex flex-col gap-1">${rows.map(row).join('')}</div></div>`;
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
    const gates = [...new Set([...ins, ...inner].map(e => clean(e.gate)).filter(Boolean))];
    // What ran, on what, to what end, and when come first: a phone shows the
    // first few rows under the drawing.
    const rows = [
      scripts.length === 1 ? { k: 'Script', ...scripts[0] } : scripts.length ? { k: 'Scripts', v: scripts.map(s => s.v).join('; '), links: scripts } : null,
      ...l.cols[0].map((x, i) => ({ k: i ? '' : stage?.cols[0] || 'Reads', v: joinItems(x) })),
      ...l.cols[2].map((x, i) => ({ k: i ? '' : 'Writes', v: lines(x.items).map(p => p.text).join('; ') + (clean(x.writes_to) ? ' (' + list(x.writes_to).map(w => FACETS.writes_to[w]?.label || w).join(', ') + ')' : '') })),
      l.cols[3].length ? { k: stage?.cols[3] || 'Read in', v: l.cols[3].map(x => clean(x.label)).join('; ') } : null,
      gates.length && { k: 'Only if', v: gates.join('; ') },
      clean(r.when) && { k: 'Runs', v: clean(r.when) },
      clean(r.slow) && { k: 'Slow', v: clean(r.slow) },
      ...l.cols[1].map((x, i) => ({ k: i ? '' : 'Step', v: joinItems(x) })),
      ...l.cols[1].filter(x => FACETS.call[clean(x.call)]).map((x, i) => ({ k: i ? '' : 'Engine', v: FACETS.call[clean(x.call)].label })),
      ...l.groups.map((g, i) => ({ k: i ? '' : 'Holds', v: g.label + ': ' + g.fields.map(x => clean(x.label)).join('; ') })),
      ...inner.filter(e => clean(e.via) || clean(e.gate)).map((e, i) => ({ k: i ? '' : 'Carries', v: edgeText(e) })),
      ...ins.map((e, i) => ({ k: i ? '' : 'From', v: name(e.from) + (edgeText(e) ? ': ' + edgeText(e) : '') })),
      ...outs.map((e, i) => ({ k: i ? '' : 'To', v: name(e.to) + (edgeText(e) ? ': ' + edgeText(e) : '') })),
      stage && { k: 'Stage', v: stage.label },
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

  window.FigureLanes = { FACETS, usable, jobs, jobsHtml, compact, compactHtml, flow, flowHtml, path, pathHtml, waitHtml, flowDetail, order, crossLinks };
})();
