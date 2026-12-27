// code-map.js: the Map's Code tab, web-tools' browser code and pages as
// families in layers. It reads data/code-map/web-tools.json, which
// node/build/code-map.mjs generates at commit from lib/, app/index.html,
// pages/*.html and the two pre-builds in dist/, and decides nothing itself:
// layers, families, edges and bundle bytes arrive
// resolved (the lesson of budget-drs's Lineage view, whose renderer-side
// classification went stale). Inquiry code-map in web-tools-private holds
// what a family is and what joins this figure next (measures, tests).
//
// Four forms, each filling the tab. The Overview, the default, is a treemap on
// a canvas (kits/treemap.js, treemap.view) of one of four roots: the app's
// build, its views, the pages or the source, each by one measure in bytes. A
// view's size is what its declared files reach, so views overlap and do not sum
// to the build. The Bands form gives each layer its families as tiles
// (kits/diagram.js, box()), a figure per layer. Radial and Force draw the
// source as a tree and as a graph. A tapped node opens its files and links in a
// panel-tip (kits/panel-tip.js) anchored to it; &family= holds the pick.
document.addEventListener('alpine:init', () => {
  const PAYLOAD = 'data/code-map/web-tools.json';
  const HUB = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
  const useRef = () => {
    try { return window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  const KIND_ICON = { household: 'ph-house-line', pages: 'ph-browser', route: 'ph-squares-four', stem: 'ph-git-fork', audience: 'ph-users-three', loader: 'ph-gear-six', entry: 'ph-door-open', folder: 'ph-terminal-window' };
  const base = p => p.split('/').pop().replace(/\.(js|html)$/, '');
  // Each layer's colour in the force form, as whole class names so Tailwind
  // finds them: [legend swatch, node fill].
  const LAYER_TONE = {
    entry: ['bg-neutral', 'fill-[var(--color-neutral)]'], component: ['bg-primary', 'fill-[var(--color-primary)]'],
    kit: ['bg-secondary', 'fill-[var(--color-secondary)]'], scaffolding: ['bg-warning', 'fill-[var(--color-warning)]'], op: ['bg-info', 'fill-[var(--color-info)]'],
    script: ['bg-success', 'fill-[var(--color-success)]'], page: ['bg-accent', 'fill-[var(--color-accent)]'],
  };
  // The overview's tiles: each layer's colour thinned into the page. The
  // canvas reads the CSS colour (resolved per theme); the legend's swatch is
  // the same mix as a whole class name, so Tailwind finds it.
  const TILE = {
    entry: ['var(--color-neutral)', 30, 'bg-[color-mix(in_oklab,var(--color-neutral)_30%,var(--color-base-100))]'],
    route: ['var(--color-neutral)', 16, 'bg-[color-mix(in_oklab,var(--color-neutral)_16%,var(--color-base-100))]'],
    component: ['var(--color-primary)', 30, 'bg-[color-mix(in_oklab,var(--color-primary)_30%,var(--color-base-100))]'],
    kit: ['var(--color-secondary)', 30, 'bg-[color-mix(in_oklab,var(--color-secondary)_30%,var(--color-base-100))]'],
    scaffolding: ['var(--color-warning)', 34, 'bg-[color-mix(in_oklab,var(--color-warning)_34%,var(--color-base-100))]'],
    op: ['var(--color-info)', 30, 'bg-[color-mix(in_oklab,var(--color-info)_30%,var(--color-base-100))]'],
    page: ['var(--color-accent)', 30, 'bg-[color-mix(in_oklab,var(--color-accent)_30%,var(--color-base-100))]'],
  };
  // In Views, a file's tile keeps its layer's colour where one view reaches it
  // and takes a third of it where several do.
  const VIEW_USE = {
    own: ['One view', 'bg-[color-mix(in_oklab,var(--color-neutral)_45%,var(--color-base-100))]'],
    shared: ['Several views', 'bg-[color-mix(in_oklab,var(--color-neutral)_14%,var(--color-base-100))]'],
  };
  const fmtPct = (n, d) => d ? (100 * n / d).toFixed(n / d < 0.01 ? 2 : 1) + '%' : '';
  const groupCount = n => window.plural(n.children.length, n.children.some(c => c.children) ? 'group' : 'file');
  // Byte counts read through the estate's one formatter (kits/traffic.js).
  const fmt = n => window.Traffic?.fmtBytes ? window.Traffic.fmtBytes(n, '') : String(n);
  // The bytes a file adds to the app's build; a page's, what it reaches in
  // the whole library's build.
  const bundleOf = f => f?.bundle?.app?.raw || f?.reach?.raw || 0;
  // What a set of files reaches through loads, mounts and imports, pages left out.
  const reacher = data => {
    const out = new Map(), isPage = p => p.startsWith('pages/');
    for (const e of data.edges) if (['loads', 'mounts', 'imports'].includes(e.kind)) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); }
    return starts => {
      const seen = new Set(), q = [...starts];
      while (q.length) { const p = q.pop(); if (seen.has(p)) continue; seen.add(p); for (const t of out.get(p) || []) if (!isPage(t)) q.push(t); }
      return seen;
    };
  };
  // The files a view declares, less any page it frames.
  const viewFiles = (r, has) => r.files.filter(p => !p.startsWith('pages/') && has(p));
  // What each build, view and page weighs, added up from the per-file bytes as
  // the payload loads. The committed file holds none of these sums
  // (node/build/code-map.mjs, BUNDLE BYTES).
  const withTotals = data => {
    const at = new Map(data.files.map(f => [f.path, f])), reach = reacher(data);
    const sum = (paths, key) => {
      const t = { raw: 0, gz: 0, files: 0 };
      for (const p of paths) { const b = at.get(p)?.bundle?.[key]; if (b) { t.raw += b.raw; t.gz += b.gz; t.files++; } }
      return t;
    };
    for (const b of data.bundles) Object.assign(b, sum(at.keys(), b.key));
    for (const r of data.routes) r.bundle = sum(reach(viewFiles(r, p => at.has(p))), 'app');
    for (const f of data.files) if (f.layer === 'page') f.reach = sum(reach([f.path]), 'lib');
    return data;
  };
  // The Bands form's build, kept outside Alpine's reactive state so reading it
  // from a getter never schedules another render.
  let FIG = null;
  // Lookups built once per payload, read off the raw payload rather than
  // Alpine's proxy: the overview's tree reads them thousands of times.
  const MEMO = new WeakMap();
  const memo = (data, k, build) => {
    const raw = window.Alpine?.raw ? Alpine.raw(data) : data;
    if (!raw) return build(raw);
    if (!MEMO.has(raw)) MEMO.set(raw, {});
    const m = MEMO.get(raw);
    return k in m ? m[k] : (m[k] = build(raw));
  };

  // On a narrow screen a group's tiles too small to hold a name stand as one
  // tile that says how many it holds and what the largest weighs. A tap opens
  // it at the full size, where their names fit; what is still too small there
  // is one tile again. `held` keeps each group's one while its size holds.
  const REST = '/~rest', NARROW = 640, NAMED = 2600, held = new WeakMap();
  const restOf = n => held.get(n)?.rest || (held.set(n, foldAt(n, n.weight, 358 * 600)), held.get(n).rest);
  const foldAt = (n, whole, area) => {
    const small = n.children.filter(c => c.weight / whole * area < NAMED);
    if (small.length < 4 || small.length === n.children.length) return { list: n.children };
    const rest = { key: n.key + REST, title: small.length + ' more', most: Math.max(...small.map(c => c.weight)), layer: small[0].layer, children: small, weight: small.reduce((s, c) => s + c.weight, 0), parent: n };
    return { list: [...n.children.filter(c => !small.includes(c)), rest], rest };
  };
  const fold = (n, root, box) => {
    if (!n.children || !box || box.clientWidth >= NARROW) return n.children;
    const area = box.clientWidth * box.clientHeight, was = held.get(n);
    if (was?.area === area && was.root === root) return was.list;
    const now = { ...foldAt(n, root.weight, area), area, root };
    held.set(n, now);
    return now.list;
  };

  Alpine.data('codeMap', (opts = {}) => {
  // The Overview's canvas view (treemap.view), kept out of Alpine's reactive
  // state so drawing never runs through its proxy.
  let OV = null;
  // The pressed colours, kept for one drawing (holds).
  let ON = {};
  // Ends the window listeners and the observers with the component.
  const life = new AbortController(), on = { signal: life.signal };
  const watching = O => { life.signal.addEventListener('abort', () => O.disconnect()); return O; };
  return ({
    host: opts.host || 'map',
    data: null, err: '', sel: '', boxH: 0, figW: 1100, figH: 600, at: 'app', tipOpen: false, tipAt: { x: 0, y: 0, w: 320, h: 480 }, layer: '', form: 'overview', grain: 'files', size: 'bundle', shared: true, eventLinks: true, use: '',

    destroy() { life.abort(); OV?.destroy(); OV = null; },
    async init() {
      window.mountTemplate(this, `
        <section x-ref="box" class="min-w-0 flex flex-col pt-1" data-code-map :style="boxH ? { height: boxH + 'px' } : {}">
          <div x-show="!data && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="data">
            <div data-shown="content" class="min-w-0 flex flex-col flex-1 min-h-0">
                <div class="flex flex-wrap items-center gap-1.5 pb-2 shrink-0 min-w-0" data-part="filters">
                  <div class="join shrink-0 mr-1" role="group" aria-label="Form" data-at="code-form">
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'overview' && 'btn-active'" @click="setForm('overview')" aria-label="Overview" data-title-tip="A treemap by bytes"><i class="ph ph-stack text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'bands' && 'btn-active'" @click="setForm('bands')" aria-label="Bands" data-title-tip="Families as tiles in layer bands"><i class="ph ph-rows text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'radial' && 'btn-active'" @click="setForm('radial')" aria-label="Radial" data-title-tip="Layers, families and files as a radial tree"><i class="ph ph-circles-three text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'force' && 'btn-active'" @click="setForm('force')" aria-label="Force" data-title-tip="Files or families as a force-directed graph"><i class="ph ph-graph text-lg"></i></button>
                  </div>
                  <!-- The other three forms draw the whole source, so Source is
                       the subject marked beside them; another subject is drawn
                       in the Overview. -->
                  <div class="join shrink-0" role="group" aria-label="Measure" data-at="code-roots">
                    <template x-for="r in roots" :key="r[0]">
                      <button type="button" class="btn btn-sm join-item cursor-pointer" :class="subject === r[0] && 'btn-active'" :aria-pressed="subject === r[0]" @click="setSubject(r[0])" :data-title-tip="r[2]" x-text="r[1]"></button>
                    </template>
                  </div>
                  <div x-show="form !== 'overview'" class="flex items-center gap-1.5 overflow-x-auto min-w-0 max-w-full" role="group" aria-label="Layers" data-at="code-layers">
                  <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" :class="layer === '' ? 'badge-primary' : 'badge-ghost'" @click="layer = ''">
                    All <span class="tabular-nums opacity-70" x-text="count('')"></span></button>
                  <template x-for="L in data.layers" :key="L.key">
                    <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" x-show="count(L.key)"
                            :class="layer === L.key ? 'badge-primary' : 'badge-ghost'" @click="layer = layer === L.key ? '' : L.key"
                            :data-title-tip="L.note"><span x-text="L.label"></span> <span class="tabular-nums opacity-70" x-text="count(L.key)"></span></button>
                  </template>
                </div>
                  <!-- The Overview's colour key: each layer drawn, with the bytes
                       its files hold wherever their family is boxed. A press
                       dims the tiles that hold none of it. -->
                  <div x-show="form === 'overview'" class="flex max-sm:flex-wrap items-center gap-1.5 overflow-x-auto min-w-0 max-w-full" role="group" aria-label="Colours" data-at="code-legend">
                    <span x-show="crumbNote" class="px-1 text-sm font-semibold tabular-nums text-base-content/70 whitespace-nowrap shrink-0" data-at="code-total" x-text="crumbNote"></span>
                    <template x-for="L in legend" :key="L.key">
                      <button type="button" class="badge sm:badge-lg gap-1.5 cursor-pointer shrink-0" :class="L.on ? 'badge-primary' : 'badge-ghost'" :aria-pressed="String(L.on)" @click="pressKey(L)">
                        <span class="inline-block size-3 rounded-sm" :class="[L.cls, L.on && 'ring-1 ring-primary-content']"></span><span x-text="L.label"></span> <span class="tabular-nums opacity-70" x-text="L.size"></span></button>
                    </template>
                  </div>
                </div>
                <div x-show="form === 'force'" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-2 shrink-0" data-part="filters" data-at="code-force">
                  <div class="join" role="group" aria-label="Nodes">
                    <template x-for="g in [['files', 'Files'], ['families', 'Families']]" :key="g[0]">
                      <button type="button" class="btn btn-xs join-item cursor-pointer" :class="grain === g[0] && 'btn-active'" @click="grain = g[0]" x-text="g[1]"></button>
                    </template>
                  </div>
                  <div class="join" role="group" aria-label="Size by">
                    <template x-for="z in sizes" :key="z[0]">
                      <button type="button" class="btn btn-xs join-item cursor-pointer" :class="size === z[0] && 'btn-active'" @click="size = z[0]" :data-title-tip="z[2]"><i class="ph ph-circle-half"></i><span x-text="z[1]"></span></button>
                    </template>
                  </div>
                  <label class="flex items-center gap-1.5 text-sm cursor-pointer" data-title-tip="Dashed: two files name the same repo data file"><input type="checkbox" class="toggle toggle-xs" x-model="shared"><span>Shared data</span></label>
                  <label class="flex items-center gap-1.5 text-sm cursor-pointer" data-title-tip="Dotted: one file sends an event the other listens for"><input type="checkbox" class="toggle toggle-xs" x-model="eventLinks"><span>Events</span></label>
                  <span class="flex items-center gap-2 text-xs text-base-content/60">
                    <template x-for="L in data.layers" :key="L.key"><span class="flex items-center gap-1" x-show="count(L.key)"><span class="inline-block size-2.5 rounded-full" :class="ringed({ layer: L.key }) ? 'border-2 border-accent' : layerFill(L.key, 'bg')"></span><span x-text="L.label"></span></span></template>
                  </span>
                </div>
                <nav x-show="form === 'overview' && crumbs.length > 1" class="flex items-center gap-1 pb-1.5 min-w-0 shrink-0 text-sm" aria-label="Level" data-at="code-crumbs">
                  <template x-for="(c, i) in crumbs" :key="c.at">
                    <span class="flex items-center gap-1 min-w-0" :class="i < crumbs.length - 1 ? 'shrink' : 'shrink-0 max-w-[70%]'">
                      <i x-show="i" class="ph ph-caret-right text-xs text-base-content/40"></i>
                      <button type="button" class="truncate cursor-pointer hover:text-primary" :class="i === crumbs.length - 1 ? 'font-semibold' : 'text-base-content/70'" @click="drill(c.at)" x-text="c.title"></button>
                    </span>
                  </template>
                </nav>
                <div x-ref="fig" class="relative flex-1 min-h-0 min-w-0" data-at="code-figure" @click="pick($event)" @keydown.enter="pick($event)" @keydown.space.prevent="pick($event)">
                  <template x-if="form === 'overview'"><div class="absolute inset-0 overflow-hidden rounded-box" data-at="code-overview" data-diagram="map-code-overview"><canvas data-overview class="absolute inset-0 w-full h-full rounded-box outline-none focus-visible:ring-2 focus-visible:ring-primary" x-init="mountOverview($el)"></canvas></div></template>
                  <template x-if="form === 'radial' || form === 'force'"><div class="absolute inset-0 flex justify-center overflow-hidden" :data-diagram="form === 'radial' ? 'map-code-radial' : 'map-code-force'" x-html="form === 'radial' ? radial : force"></div></template>
                  <template x-if="form === 'bands'">
                    <div class="absolute inset-0 overflow-y-auto overscroll-contain flex flex-col gap-4 min-w-0" data-diagram="map-code-families">
                      <template x-for="g in figure" :key="g.key">
                        <section class="min-w-0" :data-group="g.key">
                          <h3 class="flex items-baseline gap-2 pb-1 min-w-0"><span class="font-semibold text-sm shrink-0" x-text="g.label"></span><span class="text-xs text-base-content/60 truncate" x-text="g.note"></span></h3>
                          <div class="min-w-0 overflow-y-auto overscroll-contain" :style="{ maxHeight: Math.round(figH * 0.85) + 'px' }" x-html="g.svg"></div>
                        </section>
                      </template>
                    </div>
                  </template>
                </div>
              </div>
          </template>
          <div x-ref="hoverTip" class="hidden fixed z-[999] pointer-events-none max-w-[340px] rounded-lg border border-base-300 bg-base-100/95 shadow-lg px-2.5 py-2 text-xs text-base-content" data-at="code-hover"></div>
          <div x-ref="tip" x-show="tipOpen && detail" role="dialog" :aria-label="detail ? detail.title : ''" data-part="detail" data-at="code-detail"
               class="fixed z-[1000] rounded-xl border border-base-300 bg-base-100 shadow-lg px-3 py-2.5 text-sm flex flex-col gap-2 overflow-hidden"
               :style="{ left: tipAt.x + 'px', top: tipAt.y + 'px', width: tipAt.w + 'px', maxHeight: tipAt.h + 'px' }">
            <template x-if="detail">
              <div class="flex flex-col gap-2 min-h-0 overflow-y-auto overscroll-contain">
                <div class="flex items-start gap-2 min-w-0">
                  <i class="ph text-lg text-primary mt-0.5" :class="detail.icon"></i>
                  <div class="min-w-0">
                    <div class="font-semibold leading-tight" x-text="detail.title"></div>
                    <div class="text-xs text-base-content/60" x-text="detail.sub"></div>
                  </div>
                </div>
                <ul class="flex flex-col shrink-0 overflow-y-auto overscroll-contain max-h-48" data-part="list">
                  <template x-for="f in detail.files" :key="f.path">
                    <li><a x-blob="hub + ':' + f.path" target="_blank" rel="noopener" class="flex items-baseline gap-2 py-0.5 hover:text-primary cursor-pointer">
                      <span class="font-mono text-xs truncate" x-text="f.path.startsWith('lib/') ? f.path.slice(4) : f.path"></span>
                      <span class="ml-auto flex items-center gap-1.5 text-xs text-base-content/50 tabular-nums shrink-0">
                        <span x-show="f.bundle" class="flex items-center gap-0.5" :data-title-tip="f.page ? 'Reaches ' + f.bundleText + ' of dist/web-tools.js' : 'Adds ' + f.bundleText + ' to dist/app.js'"><i class="ph ph-package"></i><span x-text="f.bundleText"></span></span>
                        <span x-show="f.draw" class="flex items-center gap-0.5" :data-title-tip="'Drawn in ' + f.draw + ' ms on this page'"><i class="ph ph-timer"></i><span x-text="f.draw"></span></span>
                        <span class="flex items-center gap-0.5" :class="!f.tests && 'badge badge-sm badge-warning'" :data-title-tip="f.tests ? f.tests + ' node/test files name it' : 'No node/test file names it'"><i class="ph ph-flask"></i><span x-text="f.tests"></span></span>
                        <span x-text="f.lines.toLocaleString() + ' ln'"></span></span></a></li>
                  </template>
                </ul>
                <template x-for="g in detail.rel" :key="g.name">
                  <div x-show="g.items.length">
                    <div class="flex items-center gap-1.5 text-xs font-medium" :class="g.cls"><i class="ph" :class="g.icon"></i><span x-text="g.name"></span><span class="tabular-nums opacity-70" x-text="g.items.length"></span></div>
                    <div class="flex flex-wrap gap-1 pt-1">
                      <template x-for="r in g.items" :key="r.key">
                        <button type="button" class="badge badge-ghost badge-sm gap-1 cursor-pointer hover:text-primary" @click="choose(r.key, true)"
                                :data-title-tip="r.via"><span x-text="r.title"></span><span class="tabular-nums opacity-60" x-text="r.n"></span></button>
                      </template>
                    </div>
                  </div>
                </template>
              </div>
            </template>
          </div>
        </section>`);
      const readAt = () => { try { this.at = new URLSearchParams(location.search).get('at') || 'app'; } catch { this.at = 'app'; } };
      try { const q = new URLSearchParams(location.search); this.sel = q.get('family') || ''; if (['bands', 'radial', 'force'].includes(q.get('form'))) this.form = q.get('form'); } catch {}
      readAt();
      // Back and Forward walk the drill levels, which drill() pushes.
      // The shell restamps its own address on Back, so &at= is written again
      // once it has.
      const stampAt = () => { try { const u = new URL(location.href); if ((u.searchParams.get('at') || 'app') === this.at) return; if (this.at !== 'app') u.searchParams.set('at', this.at); else u.searchParams.delete('at'); history.replaceState(history.state, '', u); } catch {} };
      window.addEventListener('popstate', () => { readAt(); this.tipOpen = false; setTimeout(stampAt, 50); }, on);
      // The Overview's canvas follows the level, the pick and the theme.
      this.$watch('at', () => this.drawOverview());
      this.$watch('sel', () => OV?.paint());
      this.$watch('layer', () => OV?.canvas.isConnected && OV.build());
      this.$watch('use', () => OV?.canvas.isConnected && OV.build());
      const retheme = () => { if (OV?.canvas.isConnected) { OV.colors = this.resolveColors(); OV.retheme(OV.colors.theme); } };
      watching(new MutationObserver(retheme)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
      matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', retheme, on);
      // The figure takes the whole width; the detail is a panel-tip over it.
      // The view fits its pane: the box is as tall as the pane leaves below
      // its top, and each form draws to the figure area's own size, so the
      // pane never scrolls and anything taller scrolls inside its container.
      const fit = () => {
        const box = this.$el.querySelector('[data-code-map]');
        if (!box) return;
        const pane = this.$el.closest('[data-pane]'), top = box.getBoundingClientRect().top;
        let room;
        if (pane) {
          const pr = pane.getBoundingClientRect(), inner = pane.firstElementChild;
          const pb = inner ? parseFloat(getComputedStyle(inner).paddingBottom) || 0 : 0;
          room = pane.clientHeight - (top - pr.top + pane.scrollTop) - pb - 1;
        } else room = innerHeight - top - 16;
        this.boxH = Math.max(320, Math.floor(room));
      };
      const box = watching(new ResizeObserver(fit)), pane = this.$el.closest('[data-pane]');
      box.observe(this.$el);
      if (pane) box.observe(pane);
      window.addEventListener('resize', fit, on);
      // The figure area's own size, which every form draws to. A narrow one
      // starts on families: its files would stand closer than a finger can tell apart.
      let measured = false;
      const area = watching(new ResizeObserver(() => { const f = this.$el.querySelector('[data-at=code-figure]'); if (f && f.clientWidth) { if (!measured && f.clientWidth < 640) this.grain = 'families'; measured = true; this.figW = Math.round(f.clientWidth); this.figH = Math.max(200, Math.round(f.clientHeight)); } }));
      this.$watch('data', () => setTimeout(() => { fit(); const f = this.$el.querySelector('[data-at=code-figure]'); if (f) area.observe(f); }, 0));
      const kit = (has, path, why) => has || window.gh?.load?.(path).catch(e => window.__note?.(e, { where: 'code-map.js', why }));
      kit(window.TitleTip, 'kits/title-tip.js', 'The figure\'s marks show no tips');
      await Promise.all([kit(window.PanelTip, 'kits/panel-tip.js', 'A tapped file opens no panel'), kit(window.Diagram, 'kits/diagram.js', 'Three of the four forms are not drawn'),
        kit(window.Traffic?.fmtBytes, 'kits/traffic.js', 'Sizes show as bare counts'), kit(window.treemap?.squarify, 'kits/treemap.js', 'The Overview is not drawn')]);
      if (life.signal.aborted) return;
      const wire = this.$refs.tip && window.PanelTip?.wire(this.$refs.tip, { onClose: () => { this.tipOpen = false; }, except: ['[data-node]', 'canvas[data-overview]'], stale: 'geometry' });
      life.signal.addEventListener('abort', () => wire?.detach());
      try {
        const gh = new window.GH({ token: window.TOKEN, repo: HUB(), ref: useRef() });
        this.data = withTotals(JSON.parse((await window.GH.job((this.host === 'view' ? 'Code' : 'Map') + ': code map', 'arrival', () => gh.get(PAYLOAD))).text));
        const missing = [!window.treemap?.view && 'kits/treemap.js', !window.Diagram && 'kits/diagram.js'].filter(Boolean);
        if (missing.length) this.err = 'Not every form can be drawn: ' + missing.join(' and ') + ' did not load.';
      } catch (e) { this.err = 'Code map load failed: ' + window.GH.why(e); window.__note?.(e, { where: 'code-map.js', why: 'The Code tab is empty' }); }
      if (this.data) this.$nextTick(() => { if (this.sel) this.openTip(); });
    },

    get hub() { return HUB() + (useRef() === 'main' ? '' : '@' + useRef()); },
    // What a layer pill counts is what the form draws a mark for: files in the
    // Force form's Files, else families. '' counts every layer.
    count(layer) {
      if (this.form !== 'force') return (this.data?.families || []).filter(F => !layer || F.layer === layer).length;
      const files = (this.data?.files || []).filter(f => !layer || f.layer === layer);
      return this.grain === 'files' ? files.length : new Set(files.map(f => f.family)).size;
    },
    // The subject drawn: the Overview's root, and the source for the forms
    // that draw nothing else.
    get subject() { return this.form === 'overview' ? this.at.split('/')[0] : 'source'; },
    setSubject(k) {
      if (this.form !== 'overview') { if (k === 'source') return; this.setForm('overview'); }
      this.drill(k);
    },

    // File edges lifted to families: from family -> to family -> the file
    // pairs behind it, so the detail can say which files join two families.
    get famEdges() { return memo(this.data, 'famEdges', data => {
      const fam = this.famOfFile, out = new Map();
      for (const e of data?.edges || []) {
        const a = fam.get(e.from), b = fam.get(e.to);
        if (!a || !b || a === b) continue;
        const k = a + '>' + b;
        if (!out.has(k)) out.set(k, { from: a, to: b, pairs: [] });
        out.get(k).pairs.push(base(e.from) + ' ' + (['mounts', 'imports', 'frames'].includes(e.kind) ? e.kind : 'loads') + ' ' + base(e.to));
      }
      return [...out.values()];
    }); },
    get famOfFile() { return memo(this.data, 'famOfFile', data => new Map((data?.files || []).map(f => [f.path, f.family]))); },
    // The events a picked family or file sends out and hears from outside
    // it (data.events, from docs/components.csv), grouped by the other side,
    // each with the event names between them.
    eventGroups(mine, keyOf, titleOf) {
      const side = dir => {
        const out = new Map();
        for (const e of this.data?.events || []) {
          const [me, other] = dir === 'out' ? [e.from, e.to] : [e.to, e.from];
          if (!mine(me) || mine(other)) continue;
          const k = keyOf(other);
          if (!out.has(k)) out.set(k, new Set());
          out.get(k).add(e.event);
        }
        return [...out].map(([k, v]) => ({ key: k, title: titleOf(k), n: v.size, via: [...v].sort().join(' · ') }))
          .sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
      };
      return [{ name: 'Sends events to', icon: 'ph-broadcast', cls: 'text-accent', items: side('out') },
        { name: 'Hears events from', icon: 'ph-ear', cls: 'text-info', items: side('in') }];
    },
    // The family Bands, Radial and Force mark: the picked one, or the picked
    // file's. A picked view has none.
    get selFam() {
      const k = this.sel;
      return k.startsWith('file:') ? this.famOfFile.get(k.slice(5)) || '' : k.startsWith('route:') ? '' : k;
    },
    get lines() { return memo(this.data, 'lines', data => new Map((data?.files || []).map(f => [f.path, f.lines]))); },
    get fileBy() { return memo(this.data, 'fileBy', data => new Map((data?.files || []).map(f => [f.path, f]))); },

    // A pick opens its detail as a panel-tip on the tapped node; a second tap
    // on the same node, the ✕, Escape or a press outside closes it. A tap on
    // the picked node once its detail is closed opens it again.
    choose(key, keep) {
      this.sel = this.sel === key && this.tipOpen && !keep ? '' : key;
      if (this.sel) this.$nextTick(() => this.openTip()); else this.tipOpen = false;
      try {
        const u = new URL(location.href);
        if (this.sel) u.searchParams.set('family', this.sel); else u.searchParams.delete('family');
        history.replaceState(history.state, '', u);
      } catch {}
    },
    setForm(f) {
      this.form = f;
      try { const u = new URL(location.href); if (f !== 'overview') u.searchParams.set('form', f); else u.searchParams.delete('form'); history.replaceState(history.state, '', u); } catch {}
    },
    // The tip anchors to the point tapped (a big tile's own box can run past
    // the screen), or for a key press or a deep link to the node's box cut to
    // the viewport.
    pick(e) {
      const k = window.Diagram?.keyAt(e);
      if (!k) return;
      if (k.startsWith('at:')) return this.drill(k.slice(3));
      const pt = e.clientX || e.clientY ? { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY } : null;
      // The tap re-renders the figure, so the anchor keeps the key and the
      // point rather than the tapped element.
      this.anchor = { key: k, pt };
      this.choose(k);
    },
    openTip() {
      const P = window.PanelTip;
      if (!P || !this.sel) return;
      const A = this.anchor;
      let el = A?.key === this.sel && A.pt ? A.pt : null;
      if (!el) {
        let r;
        const box = OV?.canvas.isConnected && OV.scene.rects.get(this.keyNode(this.sel));
        if (box && this.form === 'overview') { const c = OV.canvas.getBoundingClientRect(); r = { left: c.left + box.x, right: c.left + box.x + box.w, top: c.top + box.y, bottom: c.top + box.y + box.h }; }
        else {
          const n = [...(this.$refs.fig?.querySelectorAll('[data-node]') || [])].find(x => x.getAttribute('data-node') === this.sel) || this.$refs.fig;
          if (!n) return;
          r = n.getBoundingClientRect();
        }
        const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
        el = { left: r.left, right: r.right, top, bottom: Math.max(top, bottom) };
      }
      // Before the tip has drawn, its height is estimated, so the first
      // placement already picks the side with room; the next frame measures it.
      const at = t => { const p = P.place(el, t, { width: innerWidth >= 768 ? 400 : 340, maxHeight: Math.min(innerHeight * 0.75, 560), ...(t && t.offsetHeight ? {} : { height: 420 }), align: 'center', gutter: 8, gap: 6 });
        return { x: p.left, y: p.top, w: p.width, h: p.maxHeight || Math.min(innerHeight * 0.75, 560) }; };
      this.tipAt = at(null);
      this.tipOpen = true;
      this.$nextTick(() => requestAnimationFrame(() => { if (this.tipOpen && this.$refs.tip) this.tipAt = at(this.$refs.tip); }));
    },
    // The figure as groups, each a header and an SVG in its own container,
    // memoised across the template's reads.
    get figure() {
      const key = [this.form, this.figW, this.sel, this.layer, this.size, this.grain, this.shared].join('|');
      if (FIG?.key === key && FIG.data === this.data) return FIG.v;
      const v = this.data && this.form === 'bands' ? this.bandGroups : [];
      if (v.some(g => g.svg)) FIG = { key, data: this.data, v };
      return v;
    },
    // How many other families use each family: its fan-in at family grain.
    get famUsers() {
      const n = new Map();
      for (const e of this.famEdges) n.set(e.to, (n.get(e.to) || 0) + 1);
      return n;
    },

    get detail() {
      if (this.sel.startsWith('route:')) return this.routeDetail;
      if (this.sel.startsWith('file:')) return this.fileDetail;
      const F = this.data?.families.find(x => x.key === this.sel);
      if (!F) return null;
      const L = this.data.layers.find(l => l.key === F.layer), byKey = new Map(this.data.families.map(x => [x.key, x]));
      const total = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0);
      const bun = F.files.reduce((n, p) => n + bundleOf(this.fileBy.get(p)), 0);
      const rel = (dir) => this.famEdges.filter(e => (dir === 'out' ? e.from : e.to) === F.key)
        .map(e => { const o = byKey.get(dir === 'out' ? e.to : e.from); return { key: o.key, title: o.title, n: e.pairs.length, via: e.pairs.slice(0, 6).join(' · ') + (e.pairs.length > 6 ? ' …' : '') }; })
        .sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
      return {
        title: F.title, icon: KIND_ICON[F.kind] || 'ph-circle',
        sub: [L?.label, window.plural(F.files.length, 'file'), total.toLocaleString() + ' lines', bun && (F.layer === 'page' ? 'reach ' : '') + fmt(bun) + (F.layer === 'page' ? '' : ' in dist/app.js')].filter(Boolean).join(' · '),
        files: F.files.map(p => this.fileRow(p)),
        rel: [
          { name: 'Uses', icon: 'ph-arrow-down-right', cls: 'text-accent', items: rel('out') },
          { name: 'Used by', icon: 'ph-arrow-up-left', cls: 'text-info', items: rel('in') },
          { name: 'Shares data with', icon: 'ph-database', cls: 'text-base-content/70', items: this.dataFams(F.key).map(([k, via]) => ({ key: k, title: byKey.get(k)?.title || k, n: via.length, via: via.slice(0, 6).join(' · ') })) },
          ...this.eventGroups(p => this.famOfFile.get(p) === F.key, p => this.famOfFile.get(p), k => byKey.get(k)?.title || k),
        ],
      };
    },

    fileRow(p) {
      const f = this.fileBy.get(p) || {}, b = bundleOf(f);
      return { path: p, lines: f.lines || 0, tests: f.tests || 0, draw: this.liveDraw.get(p) || 0, bundle: b, bundleText: b ? fmt(b) : '', page: f.layer === 'page' };
    },
    // A view picked in the overview: the files its declared files reach,
    // heaviest first, with the bytes they add to dist/app.js.
    get routeDetail() {
      const r = (this.data?.routes || []).find(x => 'route:' + x.key === this.sel);
      if (!r) return null;
      const files = [...reacher(this.data)(viewFiles(r, p => this.fileBy.has(p)))].map(p => this.fileRow(p)).filter(f => f.bundle).sort((a, b) => b.bundle - a.bundle);
      const b = r.bundle || {};
      return { title: r.key === 'shell' ? 'App shell' : 'View: ' + r.key, icon: KIND_ICON.route,
        sub: [files.length + ' files reached', fmt(b.raw || 0) + ' in dist/app.js'].join(' · '),
        files, rel: [{ name: 'Frames', icon: 'ph-browser', cls: 'text-accent', items: r.files.filter(p => p.startsWith('pages/')).map(p => ({ key: this.fileBy.get(p)?.family || p, title: base(p), n: 1, via: p })) }] };
    },

    // ── Overview: a zoomable treemap, sized by bytes ──────────────────────
    // Four roots, each one measure throughout: the app's build (layers,
    // families, files by bytes in dist/app.js), its views (each by the bytes
    // its declared files reach, then those files), the pages (by how each
    // boots, each page by what it reaches in dist/web-tools.js) and the
    // source (every layer, scripts and pages too, by source bytes). A level
    // draws its children and, inside each child big enough, the child's own
    // children, so the top level already shows the whole shape. A tap on a
    // tile with children goes down a level (&at=, a history entry, so Back
    // returns); a tap on a file opens its panel-tip.
    get roots() {
      return [['app', 'App build', 'Layers, families and files by the bytes each adds to dist/app.js'], ['views', 'Views', 'Each view by the bytes its declared files reach in dist/app.js'],
        ['pages', 'Pages', 'Pages by how each boots, each by what it reaches in dist/web-tools.js'], ['source', 'Source', 'Every layer, scripts and pages included, by source bytes']];
    },
    get tree() { return this.data ? memo(this.data, 'tree', data => {
      const fileBy = this.fileBy;
      const fileLeaf = (p, w, sub) => ({ key: 'file:' + p, title: base(p), weight: w, layer: fileBy.get(p)?.layer || 'kit', sub });
      const LAYERS = [['component', ['component']], ['kit', ['kit']], ['loader', ['scaffolding', 'op']]];
      const label = k => data.layers.find(L => L.key === (k === 'loader' ? 'scaffolding' : k))?.label || k;
      const famNodes = (pre, keys, w) => data.families.filter(F => keys.includes(F.layer)).map(F => {
        const files = F.files.map(p => fileLeaf(p, w(fileBy.get(p)), '')).filter(n => n.weight > 0);
        return { key: 'at:' + pre + '/' + F.key, title: F.title, layer: F.layer, children: files, weight: files.reduce((n, x) => n + x.weight, 0) };
      }).filter(n => n.weight > 0);
      const sum = ns => ns.reduce((n, x) => n + x.weight, 0);
      const appW = f => f?.bundle?.app?.raw || 0;
      // A kit only one component reaches is boxed with that component, so the
      // two boxes are named for that rather than for their layers.
      const BOX = { component: 'Components with their kits', kit: 'Shared kits' };
      // A layer of one family holds that family's files.
      const box = n => n.children.length === 1 && n.children[0].children ? { ...n, children: n.children[0].children } : n;
      const app = LAYERS.map(([k, keys]) => { const ch = famNodes('app/' + k, keys, appW); return box({ key: 'at:app/' + k, title: BOX[k] || label(k), layer: keys[0], children: ch, weight: sum(ch) }); });
      const appB = data.bundles?.find(b => b.key === 'app'), libB = data.bundles?.find(b => b.key === 'lib');
      // A view's files: what its declared files reach through loads and mounts.
      const reach = reacher(data);
      const views = (data.routes || []).filter(r => r.key !== 'shell' && r.bundle?.raw).map(r => {
        const ch = [...reach(viewFiles(r, p => fileBy.has(p)))].map(p => fileLeaf(p, appW(fileBy.get(p)), '')).filter(n => n.weight > 0);
        return { key: 'at:views/' + r.key, title: r.key, layer: 'route', children: ch, weight: r.bundle.raw };
      });
      const usedBy = new Map();
      for (const V of views) for (const f of V.children) usedBy.set(f.key, (usedBy.get(f.key) || 0) + 1);
      for (const V of views) for (const f of V.children) f.use = usedBy.get(f.key) > 1 ? 'shared' : 'own';
      const pages = data.families.filter(F => F.layer === 'page').map(F => {
        const ch = F.files.map(p => { const f = fileBy.get(p) || {}, b = bundleOf(f); return fileLeaf(p, Math.max(b, 4096), b ? 'reach ' + fmt(b) : 'no lib code'); });
        return { key: 'at:pages/' + F.key, title: F.title, layer: 'page', children: ch, weight: sum(ch) };
      });
      const srcW = f => f?.bytes || 0;
      const source = data.layers.map(L => { const ch = famNodes('source/' + L.key, [L.key], srcW); return box({ key: 'at:source/' + L.key, title: L.label, layer: L.key === 'script' ? 'op' : L.key, children: ch, weight: sum(ch) }); }).filter(n => n.weight);
      const root = {
        app: { key: 'at:app', title: 'App build', note: appB ? fmt(appB.raw) : '', children: app, weight: sum(app) },
        views: { key: 'at:views', title: 'Views', note: window.plural(views.length, 'view'), children: views, weight: sum(views) },
        pages: { key: 'at:pages', title: 'Pages', note: sum(pages.map(P => ({ weight: P.children.length }))) + ' pages' + (libB ? ' · the pre-build is ' + fmt(libB.raw) : ''), children: pages, weight: sum(pages) },
        source: { key: 'at:source', title: 'Source', note: fmt(sum(source)), children: source, weight: sum(source) },
      };
      // Each node knows its parent, for the breadcrumb and the drill animation.
      (function link(n, parent) { n.parent = parent; for (const c of n.children || []) link(c, n); })({ children: Object.values(root) }, null);
      for (const n of Object.values(root)) n.parent = null;
      return root;
    }) : null; },
    // The node at an address and the nodes above it.
    trail(at) {
      const R = this.tree && Alpine.raw(this.tree);
      if (!R) return [];
      // The tile that stands for the tiles too small to read (fold).
      if (at.endsWith(REST)) { const up = this.trail(at.slice(0, -REST.length)), n = up.at(-1), rest = n && restOf(n); return rest ? [...up, rest] : up; }
      const top = R[at.split('/')[0]] || R.app, path = [top];
      const want = 'at:' + at;
      const dfs = n => { if (n.key === want) return true; for (const c of n.children || []) if (c.children && want.startsWith(c.key + '/') || c.key === want) { path.push(c); if (dfs(c)) return true; path.pop(); } return false; };
      if (top.key !== want) dfs(top);
      return path;
    },
    get crumbs() { return this.trail(this.at).map(n => ({ at: n.key.slice(3), title: n.title })); },
    get crumbNote() {
      const t = this.trail(this.at), n = t[t.length - 1];
      if (!n) return '';
      return t.length === 1 ? n.note : fmt(n.weight) + ' · ' + groupCount(n);
    },
    drill(at) {
      if (at === this.at) return;
      this.at = at; this.tipOpen = false;
      try { const u = new URL(location.href); if (at !== 'app') u.searchParams.set('at', at); else u.searchParams.delete('at'); history.pushState(history.state, '', u); } catch {}
    },
    // The node an address names, from the tree (each node knows its parent).
    // Both return the raw node (not Alpine's proxy of it), which the canvas
    // view holds and compares.
    nodeAt(at) { const t = this.trail(at); return t[t.length - 1] || null; },
    keyNode(key) {
      if (!this.data) return null;
      return memo(this.data, 'byKey', () => {
        const m = new Map();
        (function walk(n) { m.set(n.key, n); for (const c of n.children || []) walk(c); })({ children: Object.values(Alpine.raw(this.tree)) });
        return m;
      }).get(key) || null;
    },
    // Each layer's tile colour and ink, resolved for the current theme: the
    // canvas cannot read a CSS variable, so a probe element computes it.
    resolveColors() {
      const T = window.treemap, probe = document.createElement('span');
      probe.className = 'hidden';
      this.$el.appendChild(probe);
      const css = c => { probe.style.color = ''; probe.style.color = c; return T.toHex(getComputedStyle(probe).color); };
      const mix = (v, p, b = 'var(--color-base-100)') => css(`color-mix(in oklab, ${v} ${p}%, ${b})`);
      const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
      const base = css('var(--color-base-100)'), ink = css('var(--color-base-content)');
      const tile = {}, pale = {}, strong = {};
      for (const [k, [v, p]] of Object.entries(TILE)) { tile[k] = mix(v, p); pale[k] = mix(v, p / 3); strong[k] = css(v); }
      const depth = [1, 2, 3, 4, 5, 6].map(d => mix('var(--color-base-content)', 3 + 3 * d));
      probe.remove();
      return { tile, pale, strong, theme: {
        surface: base, groupFill: d => depth[Math.min(d, 6) - 1], frame: rgba(ink, 0.14),
        headerInk: rgba(ink, 0.82), headerSub: rgba(ink, 0.55), dim: rgba(base, 0.82),
        selected: css('var(--color-primary)'), hoverFill: rgba(ink, 0.10), hoverRing: rgba(ink, 0.6),
        inkDark: '#0b0b0b', inkLight: '#ffffff',
      } };
    },
    layerLabel(k) { return k === 'route' ? 'View' : this.data?.layers.find(L => L.key === k)?.label || k; },
    // The share of a node's weight in each layer of its files, its own first.
    layerShares(n) {
      const by = new Map([[n.layer, 0]]), total = n.children.reduce((s, c) => s + c.weight, 0) || 1;
      for (const c of n.children) by.set(c.layer, (by.get(c.layer) || 0) + c.weight);
      return [...by].filter(([, w]) => w).map(([k, w]) => [k, w / total]);
    },
    // The files under this level, each once: a file two views reach is one.
    get levelFiles() {
      const n = this.data && this.nodeAt(this.at);
      if (!n) return [];
      const out = new Map();
      (function walk(x) { if (x.children) x.children.forEach(walk); else out.set(x.key, x); })(n);
      return [...out.values()];
    },
    // The colour key, by layer and, in Views, by how many views reach a file.
    // A page's tile is what it reaches rather than what it holds, so its layer
    // has no sum. One layer alone needs no key.
    get legend() {
      const files = this.levelFiles, sum = fs => fmt(fs.reduce((n, f) => n + f.weight, 0));
      const layers = Object.keys(TILE).map(k => ({ key: k, of: 'layer', on: this.layer === k, label: this.layerLabel(k), cls: TILE[k][2], files: files.filter(f => f.layer === k) }));
      const uses = this.at.startsWith('views') ? Object.entries(VIEW_USE).map(([k, [label, cls]]) => ({ key: k, of: 'use', on: this.use === k, label, cls, files: files.filter(f => f.use === k) })) : [];
      return [layers, uses].flatMap(set => { set = set.filter(L => L.files.length); return set.length > 1 ? set.map(({ files: fs, ...L }) => ({ ...L, size: sum(fs) })) : []; });
    },
    pressKey(L) { this[L.of] = L.on ? '' : L.key; },
    // Whether a tile holds a file of the pressed layer and use; a press on a
    // colour this level does not draw dims nothing.
    holds(n) {
      const k = [this.at, this.layer, this.use].join('|');
      if (ON.k !== k) ON = { k, on: this.legend.filter(L => L.on) };
      return !ON.on.length || (n.children || [n]).some(f => ON.on.every(L => f[L.of] === L.key));
    },
    // The hover card: the fields the atlas shows, read off a Code node.
    tipFor(n) {
      const T = window.treemap, root = OV?.root, one = n.children?.length === 1 && !n.children[0].children;
      const at = one ? n.children[0] : n, file = at.key.startsWith('file:');
      return T.tipHTML({ name: n.title, path: at.key.slice(file ? 5 : 3), size: fmt(n.weight),
        extra: file ? (at.sub || '') : groupCount(n), share: root?.weight ? fmtPct(n.weight, root.weight) : '',
        kind: this.layerLabel(n.layer), kindColor: OV?.colors?.strong[n.layer] || '',
        hint: file ? 'tap for its files and links' : 'tap to zoom in' }, window.Diagram?.esc || (x => x));
    },
    // The Overview's canvas: made when the form shows, drawn by the kit. A
    // level draws its children and, inside each, their own children; a tap
    // on a group goes down a level, a tap on a file opens its panel-tip.
    mountOverview(canvas) {
      const T = window.treemap;
      if (!T?.view) return;
      OV?.destroy();
      const self = this, colors = this.resolveColors();
      const single = n => n.children?.length === 1 && !n.children[0].children;
      OV = T.view(canvas, {
        wrap: canvas.parentElement,
        weight: n => n.weight, isGroup: n => !!n.children?.length, children: n => fold(n, OV?.root || n, canvas.parentElement), parent: n => n.parent,
        // Two levels at a time; a group of one file is drawn as that file.
        asLeaf: (n, depth) => depth >= 2 || single(n) || n.key.endsWith(REST),
        name: n => n.title, size: n => fmt(n.weight),
        color: n => (n.use === 'shared' ? OV.colors.pale : OV.colors.tile)[n.layer] || OV.colors.tile.route,
        visible: n => self.holds(n),
        // A family is filled by the layers of its files, in their shares, so
        // it keeps its colours when a tap opens it.
        split: n => n.children && self.layerShares(n).map(([k, share]) => ({ color: OV.colors.tile[k] || OV.colors.tile.route, share, note: share < .92 ? fmt(n.weight * share) : '' })),
        label: n => n.title,
        // A name too long for its tile breaks at a hyphen onto two lines, or
        // keeps its end where siblings share its first word.
        breakAt: '-',
        // A narrow tile keeps its size and drops the count of files.
        sub: (n, w) => n.most ? fmt(n.weight) + (w >= 150 ? ', up to ' + fmt(n.most) + ' each' : '') : n.children && !single(n) && w >= 90 ? fmt(n.weight) + ' · ' + groupCount(n) : n.sub || fmt(n.weight),
        theme: colors.theme,
        selected: () => { const n = self.keyNode(self.sel); return n && n.parent && single(n.parent) ? n.parent : n; },
        tip: { el: this.$refs.hoverTip, html: n => self.tipFor(n) },
        ariaLabel: 'Code treemap: arrow keys move between tiles and groups, Enter opens a file or zooms in, Backspace goes up',
        onClick: (hit, ev) => self.ovPick(hit.node, ev),
        onUp: () => self.up(),
      });
      OV.colors = colors;
      new ResizeObserver(() => { if (OV?.canvas === canvas) requestAnimationFrame(() => OV?.build()); }).observe(canvas.parentElement);
      OV.build(this.nodeAt(this.at));
    },
    drawOverview() {
      if (!OV?.canvas.isConnected) return;
      const node = this.nodeAt(this.at);
      if (OV.root && OV.root !== node) OV.setRoot(node); else OV.build(node);
    },
    ovPick(n, ev) {
      OV?.hideTip();
      if (n.children?.length === 1 && !n.children[0].children) n = n.children[0];
      if (n.key.startsWith('at:')) return this.drill(n.key.slice(3));
      // The tip anchors to the point tapped; a key press anchors to the tile.
      this.anchor = { key: n.key, pt: ev.fromKey ? null : { left: ev.clientX, right: ev.clientX, top: ev.clientY, bottom: ev.clientY } };
      this.choose(n.key);
    },
    // Backspace on the map: up one level.
    up() { const t = this.trail(this.at); if (t.length > 1) this.drill(t[t.length - 2].key.slice(3)); },
    // A file picked in the overview: its numbers and the files on each side.
    get fileDetail() {
      const p = this.sel.slice(5), f = this.fileBy.get(p);
      if (!f) return null;
      const L = this.data.layers.find(l => l.key === f.layer);
      const users = [], uses = [];
      for (const e of this.data.edges) { if (e.to === p) users.push(e.from); if (e.from === p) uses.push(e.to); }
      const item = q => ({ key: 'file:' + q, title: base(q), n: '', via: q });
      const b = f.bundle?.app, r = f.reach;
      return { title: base(p), icon: KIND_ICON[this.data.families.find(F => F.key === f.family)?.kind] || 'ph-file-code',
        sub: [L?.label, (f.lines || 0).toLocaleString() + ' lines', fmt(f.bytes || 0) + ' source', b ? fmt(b.raw) + ' in dist/app.js, ' + fmt(b.gz) + ' gzipped alone' : '', r?.raw ? 'reaches ' + fmt(r.raw) + ' of dist/web-tools.js' : ''].filter(Boolean).join(' · '),
        files: [this.fileRow(p)],
        rel: [{ name: 'Uses', icon: 'ph-arrow-down-right', cls: 'text-accent', items: [...new Set(uses)].map(item) },
          { name: 'Used by', icon: 'ph-arrow-up-left', cls: 'text-info', items: [...new Set(users)].map(item) },
          ...this.eventGroups(q => q === p, q => 'file:' + q, k => base(k.slice(5)))] };
    },

    // ── Force: files or families as a force-directed graph ────────────────
    // Nodes repel, code edges pull, the shell is pinned at the centre, and
    // the layout settles in a fixed number of steps from a seeded start, so a
    // reader sees the same picture twice. Shared data adds dashed edges that
    // pull more weakly: two files bound by a registry rather than by code.
    // Events add dotted edges, as weak: one file sends an event the other
    // listens for.
    get sizes() {
      const z = [['bundle', 'Bundle', 'Node area by the bytes a file adds to dist/app.js. A page adds none: its ring is what it reaches in dist/web-tools.js'], ['lines', 'Lines', 'Node area by lines of code'], ['bytes', 'Bytes', 'Node area by bytes'], ['users', 'Fan-in', 'Node area by how many files load, mount or call it'], ['tests', 'Tests', 'Node area by how many node/test files name it']];
      if (this.liveDraw.size) z.push(['draw', 'Draw', 'Node area by the longest draw this page timed for a view the file belongs to']);
      return this.liveReads.size ? [...z, ['reads', 'Reads', 'Node area by requests this page made for the file']] : z;
    },
    // Requests this page made for a source file, read from the traffic ledger
    // gh-boot keeps; a file served from the pre-build makes none.
    get liveReads() {
      const out = new Map();
      for (const t of window.__traffic || []) for (const f of this.data?.files || [])
        if (String(t.url || '').includes(f.path)) out.set(f.path, (out.get(f.path) || 0) + 1);
      return out;
    },
    // The longest draw this page timed for each view (window.__loadTiming,
    // kept by gh-boot), laid on the files docs/app-routes.csv declares for it.
    get liveDraw() {
      const ms = new Map(), out = new Map();
      for (const v of window.LoadTiming?.read?.()?.views || window.__loadTiming?.views || [])
        if (!v.hidden && v.ms != null && (v.kind || 'drawn') === 'drawn') ms.set(v.view, Math.max(ms.get(v.view) || 0, v.ms));
      for (const r of this.data?.routes || []) if (ms.has(r.key)) for (const f of r.files) out.set(f, Math.max(out.get(f) || 0, ms.get(r.key)));
      return out;
    },
    // A page's bundle bytes are what it reaches, not its own, so it is drawn as
    // a ring with the files it reaches showing inside.
    ringed(n) { return this.size === 'bundle' && n.layer === 'page'; },
    layerFill(layer, kind = 'fill') {
      const v = LAYER_TONE[layer] || LAYER_TONE.entry;
      return kind === 'bg' ? v[0] : v[1];
    },
    // Pairs of files that name the same data file, each with the files' paths
    // and the data file between them.
    get dataEdges() {
      const by = new Map();
      for (const f of this.data?.files || []) for (const r of f.reads || []) { if (!by.has(r)) by.set(r, []); by.get(r).push(f.path); }
      const out = [];
      for (const [via, fs] of by) for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) out.push({ from: fs[i], to: fs[j], via });
      return out;
    },
    dataFams(key) {
      const fam = this.famOfFile, out = new Map();
      for (const e of this.dataEdges) {
        const a = fam.get(e.from), b = fam.get(e.to);
        if (a === b || (a !== key && b !== key)) continue;
        const o = a === key ? b : a;
        if (!out.has(o)) out.set(o, new Set());
        out.get(o).add(e.via.split('/').pop());
      }
      return [...out].map(([k, v]) => [k, [...v]]).sort((x, y) => y[1].length - x[1].length);
    },
    // Laid out once per choice, in a box of 700 by 1,000, and drawn to the
    // figure's own size (force).
    get forceGraph() {
      if (!this.data) return null;
      const tall = this.figH > this.figW;
      return memo(this.data, ['force', this.grain, this.shared, this.eventLinks, this.layer, tall].join('|'), data => this.settle(data, tall ? 700 : 1000, tall ? 1000 : 700));
    },
    settle(data, W, H) {
      const files = data.files.filter(f => !this.layer || f.layer === this.layer || f.path === 'app/index.html');
      const users = new Map();
      for (const e of data.edges) users.set(e.to, (users.get(e.to) || 0) + 1);
      let nodes, idOf;
      if (this.grain === 'families') {
        const fams = new Map();
        for (const f of files) {
          if (!fams.has(f.family)) { const F = data.families.find(x => x.key === f.family); fams.set(f.family, { id: f.family, fam: f.family, label: F?.title || f.family, layer: F?.layer || f.layer, lines: 0, bytes: 0, bundle: 0, users: 0, tests: 0, files: [] }); }
          const n = fams.get(f.family); n.bundle += bundleOf(f); n.lines += f.lines; n.bytes += f.bytes; n.users += users.get(f.path) || 0; n.tests += f.tests || 0; n.files.push(f.path);
        }
        nodes = [...fams.values()]; idOf = p => files.find(f => f.path === p)?.family;
      } else {
        nodes = files.map(f => ({ id: f.path, fam: f.family, label: f.path === 'app/index.html' ? 'App shell' : base(f.path), layer: f.layer, lines: f.lines, bytes: f.bytes, bundle: bundleOf(f), users: users.get(f.path) || 0, tests: f.tests || 0, files: [f.path] }));
        idOf = p => p;
      }
      const at = new Map(nodes.map((n, i) => [n.id, i]));
      const links = [], seen = new Set();
      const link = (a, b, kind, via) => {
        const i = at.get(idOf(a)), j = at.get(idOf(b));
        if (i == null || j == null || i === j) return;
        const k = Math.min(i, j) + '-' + Math.max(i, j) + kind;
        if (seen.has(k)) return;
        seen.add(k); links.push({ i, j, kind, via });
      };
      for (const e of data.edges) link(e.from, e.to, 'code');
      if (this.shared) for (const e of this.dataEdges) link(e.from, e.to, 'data', e.via);
      if (this.eventLinks) for (const e of data.events || []) link(e.from, e.to, 'event', e.event);
      for (const l of links) { nodes[l.i].deg = (nodes[l.i].deg || 0) + 1; nodes[l.j].deg = (nodes[l.j].deg || 0) + 1; }
      // A seeded start: each layer on its own arc, so the run is repeatable.
      const order = data.layers.map(l => l.key), cx = W / 2, cy = H / 2;
      nodes.forEach((n, i) => {
        const li = Math.max(0, order.indexOf(n.layer)), a = (li / order.length) * 2 * Math.PI + i * 2.399963, r = Math.min(W, H) * (0.15 + 0.3 * ((i * 0.618) % 1));
        Object.assign(n, { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), vx: 0, vy: 0, pin: n.files.includes('app/index.html') });
        if (n.pin) { n.x = cx; n.y = cy; }
      });
      const N = nodes.length, k = Math.sqrt((W * H) / Math.max(1, N)) * (this.grain === 'families' ? 0.9 : 0.55);
      const cut2 = (k * 4) ** 2;
      for (let step = 0, t = Math.min(W, H) / 8; step < 320; step++, t *= 0.985) {
        for (const n of nodes) { n.dx = 0; n.dy = 0; }
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          const a = nodes[i], b = nodes[j];
          let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 0.01;
          // Repulsion stops at a few spacings, so a file with no edges is not
          // pushed to the border by every other node in the graph.
          if (d2 > cut2) continue;
          const f = (k * k) / d2;
          a.dx += dx * f; a.dy += dy * f; b.dx -= dx * f; b.dy -= dy * f;
        }
        for (const l of links) {
          const a = nodes[l.i], b = nodes[l.j], dx = a.x - b.x, dy = a.y - b.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          const f = (d / k) * (l.kind === 'code' ? 1 : 0.25);
          a.dx -= dx * f; a.dy -= dy * f; b.dx += dx * f; b.dy += dy * f;
        }
        for (const n of nodes) {
          if (n.pin) continue;
          n.dx += (cx - n.x) * (n.deg ? 0.12 : 0.5) * k / 10; n.dy += (cy - n.y) * (n.deg ? 0.12 : 0.5) * k / 10;
          const d = Math.sqrt(n.dx * n.dx + n.dy * n.dy) || 1, m = Math.min(d, t);
          n.x = Math.min(W - 12, Math.max(12, n.x + (n.dx / d) * m));
          n.y = Math.min(H - 12, Math.max(12, n.y + (n.dy / d) * m));
        }
      }
      return { W, H, nodes, links };
    },
    get force() {
      const D = window.Diagram, laid = this.forceGraph;
      if (!D || !laid) return '';
      const W = Math.max(280, this.figW), H = Math.max(200, this.figH);
      // The settled ball fills a narrow figure from edge to edge.
      const xs = laid.nodes.map(n => n.x), ys = laid.nodes.map(n => n.y), pad = 24;
      const fit = (all, side) => { const lo = Math.min(...all), span = Math.max(...all) - lo || 1; return v => pad + (v - lo) / span * (side - 2 * pad); };
      const [ax, ay] = W < 640 && laid.nodes.length ? [fit(xs, W), fit(ys, H)] : [v => v * W / laid.W, v => v * H / laid.H];
      const g = { ...laid, W, H, nodes: laid.nodes.map(n => ({ ...n, x: ax(n.x), y: ay(n.y) })) };
      const live = this.liveReads, draw = this.liveDraw;
      const metric = n => this.size === 'reads' ? n.files.reduce((s, p) => s + (live.get(p) || 0), 0)
        : this.size === 'draw' ? Math.max(0, ...n.files.map(p => draw.get(p) || 0)) : n[this.size] || 0;
      const max = Math.max(1, ...g.nodes.map(metric)), big = this.grain === 'families' ? 30 : 20;
      const rad = n => 2.5 + Math.sqrt(metric(n) / max) * big;
      const sel = this.selFam, touched = new Set();
      if (sel) for (const l of g.links) { const a = g.nodes[l.i], b = g.nodes[l.j]; if (a.fam === sel || b.fam === sel) { touched.add(a.fam); touched.add(b.fam); } }
      let lines = '', rings = '', dots = '', labels = '';
      for (const l of g.links) {
        const a = g.nodes[l.i], b = g.nodes[l.j], hit = sel && (a.fam === sel || b.fam === sel);
        if (sel && !hit) continue;
        const cls = hit ? 'stroke-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' : 'stroke-[color-mix(in_oklab,var(--color-base-content)_14%,transparent)]';
        lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="${cls}" stroke-width="${hit ? 1.4 : 1}"${l.kind === 'data' ? ' stroke-dasharray="4 3"' : l.kind === 'event' ? ' stroke-dasharray="1.5 3" stroke-linecap="round"' : ''}/>`;
      }
      const ranked = [...g.nodes].sort((a, b) => metric(b) - metric(a)), top = new Set(ranked.slice(0, g.W < 640 ? 6 : 16));
      // The heaviest are labelled first, and a label that would cover one
      // already placed is left out.
      const placed = [], clear = b => !placed.some(p => b.x < p.x + p.w && p.x < b.x + b.w && b.y < p.y + p.h && p.y < b.y + b.h);
      for (const n of ranked.sort((a, b) => (b.fam === sel) - (a.fam === sel))) {
        const on = n.fam === sel, near = touched.has(n.fam), dim = sel && !on && !near;
        const ring = this.ringed(n);
        if (ring) rings += `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${rad(n).toFixed(1)}" class="fill-transparent cursor-pointer ${on ? 'stroke-[var(--color-base-content)]' : 'stroke-[var(--color-accent)]'}" stroke-width="${on ? 2.5 : 1.5}" opacity="${dim ? 0.18 : 0.85}" data-node="${D.esc(n.fam)}" role="button" tabindex="0" aria-label="${D.esc(n.label)}"/>`;
        else dots += `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${rad(n).toFixed(1)}" class="${this.layerFill(n.layer)} cursor-pointer ${on ? 'stroke-[var(--color-base-content)]' : 'stroke-[var(--color-base-100)]'}" stroke-width="${on ? 2.5 : 1}" opacity="${dim ? 0.18 : 0.85}" data-node="${D.esc(n.fam)}" role="button" tabindex="0" aria-label="${D.esc(n.label)}"/>`;
        if (!on && !(top.has(n) && (!sel || near))) continue;
        const w = n.label.length * 6.2, right = n.x + rad(n) + 3, x = right + w > g.W ? Math.max(2, n.x - rad(n) - 3 - w) : right;
        const box = { x, y: n.y - 7, w, h: 14 };
        if (!clear(box)) continue;
        placed.push(box);
        labels += `<text x="${x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" font-size="11"${on ? ' font-weight="600"' : ''} class="fill-[var(--color-base-content)] pointer-events-none">${D.esc(n.label)}</text>`;
      }
      return `<svg viewBox="0 0 ${g.W} ${g.H}" width="${g.W}" height="${g.H}" class="block" font-family="inherit" role="img" aria-label="Web Tools source code as a force-directed graph">${lines}${rings}${dots}${labels}</svg>`;
    },

    // The radial form, after the home repo's Common ground map: the repo at the
    // centre, then a ring of layers, a ring of families and an outer ring of
    // files, each node's arc proportional to the files under it. The picked
    // family's edges run between its files and the other files as curves bent
    // toward the centre, so a dependency reads as a chord across the tree.
    get radial() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return '';
      const S = Math.max(280, Math.min(this.figW, this.figH)), c = S / 2, R = S / 2 - (S < 600 ? 70 : 150);
      const rings = [0, R * 0.34, R * 0.68, R], esc = D.esc;
      const fams = data.families.filter(F => !this.layer || F.layer === this.layer);
      const layers = data.layers.map(L => ({ ...L, fams: fams.filter(F => F.layer === L.key) })).filter(L => L.fams.length);
      const total = fams.reduce((n, F) => n + F.files.length, 0) || 1;
      const at = (r, a) => [c + r * Math.cos(a), c + r * Math.sin(a)];
      const fileAt = new Map(), famAt = new Map();
      let a = -Math.PI / 2, lines = '', dots = '', labels = '';
      const out = new Set(), inn = new Set();
      for (const e of this.famEdges) { if (e.from === this.selFam) out.add(e.to); if (e.to === this.selFam) inn.add(e.from); }
      const hue = F => F.key === this.selFam ? 'var(--color-primary)' : out.has(F.key) ? 'var(--color-accent)' : inn.has(F.key) ? 'var(--color-info)' : 'color-mix(in oklab,var(--color-base-content) 35%,transparent)';
      const line = (p, q) => `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" class="stroke-[var(--color-base-300)]" stroke-width="1"/>`;
      const label = (r, ang, text, size, bold, key) => {
        const deg = ang * 180 / Math.PI, flip = Math.cos(ang) < 0, [x, y] = at(r, ang);
        return `<text transform="translate(${x},${y}) rotate(${flip ? deg + 180 : deg}) translate(${flip ? -8 : 8},${size / 3})" text-anchor="${flip ? 'end' : 'start'}" font-size="${size}"${bold ? ' font-weight="600"' : ''}${key ? ` data-node="${esc(key)}" role="button" tabindex="0" aria-label="${esc(text)}" class="cursor-pointer fill-[var(--color-base-content)]"` : ' class="fill-[var(--color-base-content)]"'}>${esc(text)}</text>`;
      };
      const root = at(0, 0);
      for (const L of layers) {
        const span = 2 * Math.PI * L.fams.reduce((n, F) => n + F.files.length, 0) / total, la = a + span / 2, lp = at(rings[1], la);
        lines += line(root, lp);
        dots += `<circle cx="${lp[0]}" cy="${lp[1]}" r="6" class="fill-[var(--color-base-content)]"/>`;
        labels += label(rings[1], la, L.label, 12, true);
        let b = a;
        for (const F of L.fams) {
          const fs = 2 * Math.PI * F.files.length / total, fa = b + fs / 2, fp = at(rings[2], fa);
          famAt.set(F.key, fa);
          lines += line(lp, fp);
          const on = F.key === this.selFam;
          dots += `<circle cx="${fp[0]}" cy="${fp[1]}" r="${on ? 7 : 5}" fill="${hue(F)}" data-node="${esc(F.key)}" role="button" tabindex="0" aria-label="${esc(F.title)}" class="cursor-pointer${on ? ' stroke-[var(--color-base-100)]' : ''}"${on ? ' stroke-width="2"' : ''}/>`;
          if (on || (S >= 600 && (F.files.length > 1 || out.has(F.key) || inn.has(F.key)))) labels += label(rings[2], fa, F.title, 10, on, F.key);
          F.files.forEach((p, i) => {
            const ang = b + fs * (i + 0.5) / F.files.length, pp = at(rings[3], ang);
            fileAt.set(p, ang);
            if (F.files.length > 1) lines += line(fp, pp);
            dots += `<circle cx="${pp[0]}" cy="${pp[1]}" r="2.5" fill="${hue(F)}" data-node="${esc(F.key)}" class="cursor-pointer"/>`;
            if (on && S >= 600) labels += label(rings[3], ang, p.split('/').pop(), 10, false);
          });
          b += fs;
        }
        a += span;
      }
      // The picked family's file edges, each a curve through a point pulled
      // toward the centre.
      let wires = '';
      const famOf = this.famOfFile;
      if (this.selFam) for (const e of data.edges) {
        const fa = famOf.get(e.from), fb = famOf.get(e.to);
        if (fa === fb || (fa !== this.selFam && fb !== this.selFam) || !fileAt.has(e.from) || !fileAt.has(e.to)) continue;
        const p = at(rings[3] - 4, fileAt.get(e.from)), q = at(rings[3] - 4, fileAt.get(e.to));
        const m = at(rings[1] * 0.5, (fileAt.get(e.from) + fileAt.get(e.to)) / 2);
        wires += `<path d="M${p[0]} ${p[1]}Q${(m[0] + c) / 2} ${(m[1] + c) / 2} ${q[0]} ${q[1]}" class="fill-none ${fa === this.selFam ? 'stroke-[var(--color-accent)]' : 'stroke-[var(--color-info)]'} opacity-50" stroke-width="1.25"/>`;
      }
      dots += `<circle cx="${root[0]}" cy="${root[1]}" r="8" class="fill-[var(--color-neutral)]"/>`;
      return `<svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" class="block" font-family="inherit" role="img" aria-label="Web Tools source code as a radial tree: layers, families, files">${lines}<g class="pointer-events-none">${wires}</g>${dots}${labels}</svg>`;
    },

    // The Bands form: a group per layer, its families as tiles packed into
    // columns by shortest column first, each tile giving lines, bundle bytes
    // and fan-in. A picked family tints the families it uses (accent) and
    // those that use it (info).
    get bandGroups() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return [];
      const W = Math.max(280, this.figW - 12), gap = 6;
      const ncol = Math.max(2, Math.floor(W / 150)), cw = (W - gap * (ncol - 1)) / ncol;
      const out = new Set(), inn = new Set(), users = this.famUsers;
      for (const e of this.famEdges) { if (e.from === this.selFam) out.add(e.to); if (e.to === this.selFam) inn.add(e.from); }
      const tone = F => F.key === this.selFam ? 'primary' : out.has(F.key) ? 'accent' : inn.has(F.key) ? 'info' : F.kind === 'audience' ? 'ghost' : 'neutral';
      const main = [];
      for (const L of data.layers) {
        if (this.layer && this.layer !== L.key) continue;
        const fams = data.families.filter(F => F.layer === L.key);
        if (!fams.length) continue;
        let svg = '';
        const colY = Array(ncol).fill(0);
        let lines = 0, bytes = 0;
        for (const F of fams) {
          const ln = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0), bun = F.files.reduce((n, p) => n + bundleOf(this.fileBy.get(p)), 0);
          lines += ln; bytes += bun;
          const others = F.files.filter(p => p !== F.head).map(base);
          const nd = { key: F.key, title: F.title, tone: tone(F),
            sub: [F.files.length > 1 ? F.files.length + ' files' : '', ln.toLocaleString() + ' ln', bun ? fmt(bun) : '', users.get(F.key) ? 'used by ' + users.get(F.key) : ''].filter(Boolean).join(' · '),
            lines: others.length ? [others.slice(0, 5).join(' · ') + (others.length > 5 ? ' +' + (others.length - 5) : '')] : [] };
          const c = colY.indexOf(Math.min(...colY)), x = c * (cw + gap);
          const b = D.box(nd, x, colY[c], cw, { sel: this.selFam });
          svg += b.svg; colY[c] += b.h + gap;
        }
        const H = Math.max(1, Math.ceil(Math.max(...colY) - gap));
        main.push({ key: L.key, label: L.label,
          note: window.plural(fams.length, 'family', 'families') + ' · ' + lines.toLocaleString() + ' ln' + (bytes ? ' · ' + fmt(bytes) : '') + ' · ' + L.note,
          svg: `<svg viewBox="0 0 ${W} ${H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="${D.esc(L.label)}: families by layer">${svg}</svg>` });
      }
      return main;
    },
  });
  });
});
