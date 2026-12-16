// code-map.js: the Map's Code tab, web-tools' browser code and pages as
// families in layers. It reads data/code-map/web-tools.json, which
// node/build/code-map.mjs generates at commit from lib/, app/index.html,
// pages/*.html and the two pre-builds in dist/, and decides nothing itself:
// layers, families, edges and bundle bytes arrive
// resolved (the lesson of budget-drs's Lineage view, whose renderer-side
// classification went stale). Inquiry code-map in web-tools-private holds
// what a family is and what joins this figure next (measures, tests).
//
// The Overview form, the default, reads top-down: the shell over the app's
// views, its components, its kits and its loader, each a treemap sized by
// the bytes it adds to dist/app.js, with the pages beside. A view's size is
// what its declared files reach, so views overlap and do not sum to the shell.
// The Bands form gives each layer its families as tiles (kits/diagram.js's
// box()). Both forms draw a group per layer, its header above it and its
// figure in its own container, which scrolls inside itself when taller than
// the viewport allows. A tapped node opens its files and links in a
// panel-tip (kits/panel-tip.js) anchored to it. &family= holds the pick.
document.addEventListener('alpine:init', () => {
  const PAYLOAD = 'data/code-map/web-tools.json';
  const HUB = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
  const useRef = () => {
    try { return window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  // The map's read on arrival runs as a job (gh-boot.js, the job ledger), so
  // the Traffic page can say which calls it made.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  const KIND_ICON = { household: 'ph-house-line', pages: 'ph-browser', route: 'ph-squares-four', stem: 'ph-git-fork', audience: 'ph-users-three', loader: 'ph-gear-six', entry: 'ph-door-open', folder: 'ph-terminal-window' };
  const base = p => p.split('/').pop().replace(/\.(js|html)$/, '');
  // Each layer's colour in the force form, as whole class names so Tailwind
  // finds them: [legend swatch, node fill].
  const LAYER_TONE = {
    entry: ['bg-neutral', 'fill-[var(--color-neutral)]'], component: ['bg-primary', 'fill-[var(--color-primary)]'],
    kit: ['bg-secondary', 'fill-[var(--color-secondary)]'], scaffolding: ['bg-warning', 'fill-[var(--color-warning)]'], op: ['bg-info', 'fill-[var(--color-info)]'],
    script: ['bg-success', 'fill-[var(--color-success)]'], page: ['bg-accent', 'fill-[var(--color-accent)]'],
  };
  // The overview's tile fills: the layer's colour thinned into the page.
  const TILE = {
    entry: 'fill-[color-mix(in_oklab,var(--color-neutral)_22%,var(--color-base-100))]', route: 'fill-[color-mix(in_oklab,var(--color-neutral)_10%,var(--color-base-100))]',
    component: 'fill-[color-mix(in_oklab,var(--color-primary)_18%,var(--color-base-100))]', kit: 'fill-[color-mix(in_oklab,var(--color-secondary)_18%,var(--color-base-100))]',
    scaffolding: 'fill-[color-mix(in_oklab,var(--color-warning)_20%,var(--color-base-100))]', op: 'fill-[color-mix(in_oklab,var(--color-info)_20%,var(--color-base-100))]',
    page: 'fill-[color-mix(in_oklab,var(--color-accent)_18%,var(--color-base-100))]',
  };
  // Byte counts read through the estate's one formatter (kits/traffic.js).
  const fmt = n => window.Traffic?.fmtBytes ? window.Traffic.fmtBytes(n, '') : String(n);
  // The bytes a file adds to the app's build; a page's, what it reaches in
  // the whole library's build.
  const bundleOf = f => f?.bundle?.app?.raw || f?.reach?.raw || 0;
  // The settled force layout, kept outside Alpine's reactive state so reading
  // it from a getter never schedules another render.
  let FG = null, FIG = null;

  Alpine.data('codeMap', (opts = {}) => ({
    host: opts.host || 'map',
    data: null, err: '', sel: '', width: 1100, rem: 16, tipOpen: false, tipAt: { x: 0, y: 0, w: 320, h: 480 }, tipClose: '', layer: '', form: 'overview', grain: 'files', size: 'bundle', shared: true,

    async init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-3" data-code-map>
          <div x-show="!data && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="data">
            <div class="min-w-0">
                <div class="flex items-center gap-1.5 overflow-x-auto pb-2" role="group" aria-label="Layers" data-part="filters" data-at="code-layers">
                  <div class="join shrink-0 mr-1" role="group" aria-label="Form" data-at="code-form">
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'overview' && 'btn-active'" @click="setForm('overview')" aria-label="Overview" data-title-tip="Shell, views, components and kits top-down, pages beside, sized by bundle bytes"><i class="ph ph-stack text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'bands' && 'btn-active'" @click="setForm('bands')" aria-label="Bands" data-title-tip="Families as tiles in layer bands"><i class="ph ph-rows text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'radial' && 'btn-active'" @click="setForm('radial')" aria-label="Radial" data-title-tip="Layers, families and files as a radial tree"><i class="ph ph-circles-three text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'force' && 'btn-active'" @click="setForm('force')" aria-label="Force" data-title-tip="Files or families as a force-directed graph"><i class="ph ph-graph text-lg"></i></button>
                  </div>
                  <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" :class="layer === '' ? 'badge-primary' : 'badge-ghost'" @click="layer = ''">
                    All <span class="tabular-nums opacity-70" x-text="data.families.length"></span></button>
                  <template x-for="L in data.layers" :key="L.key">
                    <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" x-show="count(L.key)"
                            :class="layer === L.key ? 'badge-primary' : 'badge-ghost'" @click="layer = layer === L.key ? '' : L.key"
                            :data-title-tip="L.note"><span x-text="L.label"></span> <span class="tabular-nums opacity-70" x-text="count(L.key)"></span></button>
                  </template>
                </div>
                <div x-show="form === 'force'" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-2" data-part="filters" data-at="code-force">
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
                  <span class="flex items-center gap-2 text-xs text-base-content/60">
                    <template x-for="L in data.layers" :key="L.key"><span class="flex items-center gap-1" x-show="count(L.key)"><span class="inline-block size-2.5 rounded-full" :class="layerFill(L.key, 'bg')"></span><span x-text="L.label"></span></span></template>
                  </span>
                </div>
                <div x-ref="fig" class="grid grid-cols-1 gap-4 items-start min-w-0" :class="figure.side.length && '@4xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]'" data-at="code-figure" @click="pick($event)" @keydown.enter="pick($event)" @keydown.space.prevent="pick($event)">
                  <template x-for="col in [figure.main, figure.side]">
                    <div class="flex flex-col gap-4 min-w-0" x-show="col.length">
                      <template x-for="g in col" :key="g.key">
                        <section class="min-w-0" :data-group="g.key">
                          <h3 x-show="g.label" class="flex items-baseline gap-2 pb-1 min-w-0"><span class="font-semibold text-sm shrink-0" x-text="g.label"></span><span class="text-xs text-base-content/60 truncate" x-text="g.note"></span></h3>
                          <div class="min-w-0 overflow-y-auto overscroll-contain" :class="g.scroll && 'max-h-[70vh]'" x-html="g.svg"></div>
                        </section>
                      </template>
                    </div>
                  </template>
                </div>
                <div x-show="!detail" class="flex items-center gap-2 text-sm text-base-content/60 pt-2"><i class="ph ph-hand-tap text-lg"></i><span x-text="form === 'overview' ? 'Tap a view, family or page for its files and bytes' : 'Tap a family for its files and links'"></span></div>
              </div>
          </template>
          <div x-ref="tip" x-show="tipOpen && detail" role="dialog" :aria-label="detail ? detail.title : ''" data-part="detail" data-at="code-detail"
               class="fixed z-[1000] rounded-xl border border-base-300 bg-base-100 shadow-lg px-3 py-2.5 text-sm flex flex-col gap-2 overflow-hidden"
               :style="{ left: tipAt.x + 'px', top: tipAt.y + 'px', width: tipAt.w + 'px', maxHeight: tipAt.h + 'px' }">
            <div x-html="tipClose"></div>
            <template x-if="detail">
              <div class="flex flex-col gap-2 min-h-0 overflow-y-auto overscroll-contain pr-6">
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
                        <span class="flex items-center gap-0.5" :class="!f.tests && 'text-warning'" :data-title-tip="f.tests ? f.tests + ' node/test files name it' : 'No node/test file names it'"><i class="ph ph-flask"></i><span x-text="f.tests"></span></span>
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
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      try { const q = new URLSearchParams(location.search); this.sel = q.get('family') || ''; if (['bands', 'radial', 'force'].includes(q.get('form'))) this.form = q.get('form'); } catch {}
      // The figure takes the whole width; the detail is a panel-tip over it.
      new ResizeObserver(() => {
        const w = this.$el.clientWidth;
        if (w) { this.width = Math.max(300, Math.round(w)); this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; }
      }).observe(this.$el);
      await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
      if (window.PanelTip && this.$refs.tip) window.PanelTip.wire(this.$refs.tip, { onClose: () => { this.tipOpen = false; }, except: ['[data-node]'], stale: 'geometry' });
      if (!window.Diagram) await window.gh?.load?.('kits/diagram.js').catch(() => {});
      if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js').catch(() => {});
      if (!window.Traffic?.fmtBytes) await window.gh?.load?.('kits/traffic.js').catch(() => {});
      if (!window.treemap?.squarify) await window.gh?.load?.('kits/treemap.js').catch(() => {});
      try {
        const gh = new window.GH({ token: window.TOKEN, repo: HUB(), ref: useRef() });
        this.data = JSON.parse((await asJob((this.host === 'view' ? 'Code' : 'Map') + ': code map', 'arrival', () => gh.get(PAYLOAD))).text);
      } catch (e) { this.err = 'Code map load failed: ' + (e?.message || e); }
      if (this.data) this.$nextTick(() => { window.__loadReady?.(this.host === 'view' ? 'code' : 'map'); if (this.sel) this.openTip(); });
    },

    get hub() { return HUB() + (useRef() === 'main' ? '' : '@' + useRef()); },
    count(layer) { return (this.data?.families || []).filter(F => F.layer === layer).length; },

    // File edges lifted to families: from family -> to family -> the file
    // pairs behind it, so the detail can say which files join two families.
    get famEdges() {
      const fam = new Map((this.data?.files || []).map(f => [f.path, f.family])), out = new Map();
      for (const e of this.data?.edges || []) {
        const a = fam.get(e.from), b = fam.get(e.to);
        if (!a || !b || a === b) continue;
        const k = a + '>' + b;
        if (!out.has(k)) out.set(k, { from: a, to: b, pairs: [] });
        out.get(k).pairs.push(base(e.from) + ' ' + (['mounts', 'imports', 'frames'].includes(e.kind) ? e.kind : 'loads') + ' ' + base(e.to));
      }
      return [...out.values()];
    },
    get lines() { return new Map((this.data?.files || []).map(f => [f.path, f.lines])); },
    get fileBy() { return new Map((this.data?.files || []).map(f => [f.path, f])); },

    // A pick opens its detail as a panel-tip on the tapped node; a second tap
    // on the same node, the ✕, Escape or a press outside closes it.
    choose(key, keep) {
      this.sel = this.sel === key && !keep ? '' : key;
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
        const n = [...(this.$refs.fig?.querySelectorAll('[data-node]') || [])].find(x => x.getAttribute('data-node') === this.sel) || this.$refs.fig;
        if (!n) return;
        const r = n.getBoundingClientRect(), top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
        el = { left: r.left, right: r.right, top, bottom: Math.max(top, bottom) };
      }
      // Before the tip has drawn, its height is estimated, so the first
      // placement already picks the side with room; the next frame measures it.
      const at = t => { const p = P.place(el, t, { width: innerWidth >= 768 ? 400 : 340, maxHeight: Math.min(innerHeight * 0.75, 560), ...(t && t.offsetHeight ? {} : { height: 420 }), align: 'center', gutter: 8, gap: 6 });
        return { x: p.left, y: p.top, w: p.width, h: p.maxHeight || Math.min(innerHeight * 0.75, 560) }; };
      this.tipClose = P.closeHTML(true);
      this.tipAt = at(null);
      this.tipOpen = true;
      this.$nextTick(() => requestAnimationFrame(() => { if (this.tipOpen && this.$refs.tip) this.tipAt = at(this.$refs.tip); }));
    },
    // The figure as groups, each a header and an SVG in its own container,
    // memoised so the template's two columns read one build.
    get figure() {
      const key = [this.form, this.width, this.sel, this.layer, this.size, this.grain, this.shared].join('|');
      if (FIG?.key === key && FIG.data === this.data) return FIG.v;
      const none = { main: [], side: [] };
      const v = !this.data ? none : this.form === 'overview' ? this.overviewGroups : this.form === 'bands' ? this.bandGroups
        : { main: [{ key: this.form, label: '', note: '', svg: this.form === 'radial' ? this.radial : this.force }], side: [] };
      if (v.main.some(g => g.svg)) FIG = { key, data: this.data, v };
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
        sub: [L?.label, F.files.length + (F.files.length === 1 ? ' file' : ' files'), total.toLocaleString() + ' lines', bun && (F.layer === 'page' ? 'reach ' : '') + fmt(bun) + (F.layer === 'page' ? '' : ' in dist/app.js')].filter(Boolean).join(' · '),
        files: F.files.map(p => this.fileRow(p)),
        rel: [
          { name: 'Uses', icon: 'ph-arrow-down-right', cls: 'text-accent', items: rel('out') },
          { name: 'Used by', icon: 'ph-arrow-up-left', cls: 'text-info', items: rel('in') },
          { name: 'Shares data with', icon: 'ph-database', cls: 'text-base-content/70', items: this.dataFams(F.key).map(([k, via]) => ({ key: k, title: byKey.get(k)?.title || k, n: via.length, via: via.slice(0, 6).join(' · ') })) },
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
      const out = new Map();
      for (const e of this.data.edges) if (['loads', 'mounts'].includes(e.kind)) { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); }
      const seen = new Set(), q = r.files.filter(p => !p.startsWith('pages/') && this.fileBy.has(p));
      while (q.length) { const p = q.pop(); if (seen.has(p)) continue; seen.add(p); for (const t of out.get(p) || []) if (!t.startsWith('pages/')) q.push(t); }
      const files = [...seen].map(p => this.fileRow(p)).filter(f => f.bundle).sort((a, b) => b.bundle - a.bundle);
      const b = r.bundle || {};
      return { title: r.key === 'shell' ? 'App shell' : 'View: ' + r.key, icon: KIND_ICON.route,
        sub: [files.length + ' files reached', fmt(b.raw || 0) + ' in dist/app.js', fmt(b.gz || 0) + ' gzipped file by file'].join(' · '),
        files, rel: [{ name: 'Frames', icon: 'ph-browser', cls: 'text-accent', items: r.files.filter(p => p.startsWith('pages/')).map(p => ({ key: this.fileBy.get(p)?.family || p, title: base(p), n: 1, via: p })) }] };
    },

    // ── Overview: the whole shape top-down, sized by bundle bytes ─────────
    // Bands of treemaps: the shell, the views, then the app's components,
    // kits and loader by family, each tile's area the bytes it adds to
    // dist/app.js; the pages stand beside as a column, each page sized by
    // what it reaches in dist/web-tools.js and grouped by how it boots.
    get overviewGroups() {
      const D = window.Diagram, T = window.treemap, data = this.data;
      if (!D || !T?.squarify || !data) return { main: [], side: [] };
      const W = this.width, narrow = W < 56 * this.rem, side = 18 * this.rem;
      const mainW = narrow ? W : W - side - this.rem, sideW = narrow ? W : side;
      const vh = Math.max(360, innerHeight || 800), cap = Math.round(vh * 0.62);
      const app = data.bundles?.find(b => b.key === 'app'), lib = data.bundles?.find(b => b.key === 'lib');
      const famBytes = new Map();
      for (const f of data.files) if (f.bundle?.app) famBytes.set(f.family, (famBytes.get(f.family) || 0) + f.bundle.app.raw);
      const esc = D.esc, sel = this.sel, users = this.famUsers;
      const tile = (r, it) => {
        if (r.w < 2 || r.h < 2) return '';
        const on = it.key === sel, x = r.x + 1, y = r.y + 1, w = r.w - 2, h = r.h - 2;
        let s = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="${TILE[it.layer] || TILE.route} cursor-pointer ${on ? 'stroke-[var(--color-primary)]' : 'stroke-[color-mix(in_oklab,var(--color-base-content)_18%,transparent)]'}" stroke-width="${on ? 2.5 : 1}" data-node="${esc(it.key)}" role="button" tabindex="0" aria-label="${esc(it.title + ', ' + it.sub)}"/>`;
        const fit = (t, size) => { const n = Math.floor((w - 6) / (size * 0.56)); return n < 3 ? '' : t.length > n ? t.slice(0, n - 1) + '…' : t; };
        const txt = (t, ty, size, cls, bold) => `<text x="${(x + 3).toFixed(1)}" y="${ty.toFixed(1)}" font-size="${size}"${bold ? ' font-weight="600"' : ''} class="${cls} pointer-events-none">${esc(t)}</text>`;
        if (h >= 13 && w >= 24) { const t = fit(it.title, 10.5); if (t) s += txt(t, y + 11, 10.5, 'fill-[var(--color-base-content)]', true); }
        if (h >= 24 && w >= 36) { const t = fit(it.sub, 9.5); if (t) s += txt(t, y + 21.5, 9.5, 'fill-[color-mix(in_oklab,var(--color-base-content)_65%,transparent)]'); }
        if (it.more && h >= 35 && w >= 36) { const t = fit(it.more, 9.5); if (t) s += txt(t, y + 32, 9.5, 'fill-[color-mix(in_oklab,var(--color-base-content)_65%,transparent)]'); }
        return s;
      };
      const svgOf = (items, w, h, label) => {
        const list = items.filter(i => i.weight > 0).sort((a, b) => b.weight - a.weight);
        const body = T.squarify(list, 0, 0, w, h).map((r, i) => tile(r, list[i])).join('');
        return `<svg viewBox="0 0 ${w} ${h}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="${esc(label)}">${body}</svg>`;
      };
      const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
      const famItems = Ls => data.families.filter(F => Ls.includes(F.layer) && famBytes.get(F.key)).map(F => {
        const lines = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0);
        return { key: F.key, title: F.title, weight: famBytes.get(F.key), layer: F.layer,
          sub: fmt(famBytes.get(F.key)) + ' · ' + lines.toLocaleString() + ' ln',
          more: plural(F.files.length, 'file', 'files') + (users.get(F.key) ? ' · used by ' + users.get(F.key) : '') };
      });
      const routes = (data.routes || []).filter(r => r.key !== 'shell' && r.bundle?.raw);
      const bands = [
        { key: 'views', label: 'Views', note: routes.length + ' views · what each one\'s files reach; views share files',
          items: routes.map(r => ({ key: 'route:' + r.key, title: r.key, weight: r.bundle.raw, sub: fmt(r.bundle.raw), more: plural(r.bundle.files, 'file', 'files'), layer: 'route' })) },
        { key: 'component', label: 'Components', layers: ['component'] },
        { key: 'kit', label: 'Kits', layers: ['kit'] },
        { key: 'loader', label: 'Loader and ops', layers: ['scaffolding', 'op'] },
      ].map(B => {
        const items = B.items || famItems(B.layers), sum = items.reduce((n, i) => n + i.weight, 0);
        return { ...B, items, sum, note: B.note || plural(items.length, 'family', 'families') + ' · ' + fmt(sum) + ' in dist/app.js' };
      });
      // Heights follow the square root of each band's bytes against the
      // components' band, which gets half the viewport; the views overlap, so
      // their band is held to a third of it. None outgrows the viewport.
      const comp = bands.find(B => B.key === 'component')?.sum || 1;
      const unit = Math.min(cap, Math.round(vh * 0.5), mainW * (narrow ? 1.1 : 0.6)) / Math.sqrt(comp);
      const main = [{ key: 'shell', label: 'Shell', note: 'app/index.html imports dist/app.js',
        svg: svgOf([{ key: 'route:shell', title: 'App shell · dist/app.js', weight: 1, layer: 'entry', sub: app ? fmt(app.raw) + ' · ' + fmt(app.gz) + ' gzipped · ' + app.files + ' files' : '' }], mainW, 30, 'The app shell and its build') }];
      for (const B of bands) {
        const h = B.key === 'views' ? Math.round(Math.min(vh * 0.32, mainW * 0.45)) : Math.min(cap, Math.max(44, Math.round(unit * Math.sqrt(B.sum))));
        main.push({ key: B.key, label: B.label, note: B.note, svg: svgOf(B.items, mainW, h, B.label + ' sized by bytes in dist/app.js') });
      }
      // Pages beside: a block per boot family, its height by its page count.
      const pageFams = data.families.filter(F => F.layer === 'page');
      const sideOut = pageFams.map(F => {
        const items = F.files.map(p => { const f = this.fileBy.get(p) || {}, b = bundleOf(f);
          return { key: F.key, title: base(p), weight: Math.max(b, 4096), layer: 'page', sub: b ? 'reach ' + fmt(b) : 'no lib code', more: f.routes ? 'framed by ' + f.routes.join(', ') : '' }; });
        const h = Math.min(cap, Math.max(90, Math.round(F.files.length * (narrow ? 14 : 16))));
        return { key: F.key, label: F.title, note: plural(F.files.length, 'page', 'pages') + (F.key === 'pages:prebuild' && lib ? ' · each imports ' + fmt(lib.raw) : ''), svg: svgOf(items, sideW, h, F.title + ' sized by what each reaches') };
      });
      return narrow ? { main: [...main, ...sideOut], side: [] } : { main, side: sideOut };
    },

    // ── Force: files or families as a force-directed graph ────────────────
    // Nodes repel, code edges pull, the shell is pinned at the centre, and
    // the layout settles in a fixed number of steps from a seeded start, so a
    // reader sees the same picture twice. Shared data adds dashed edges that
    // pull more weakly: two files bound by a registry rather than by code.
    get sizes() {
      const z = [['bundle', 'Bundle', 'Node area by bytes the file adds to dist/app.js; a page, by what it reaches in dist/web-tools.js'], ['lines', 'Lines', 'Node area by lines of code'], ['bytes', 'Bytes', 'Node area by bytes'], ['users', 'Fan-in', 'Node area by how many files load, mount or call it'], ['tests', 'Tests', 'Node area by how many node/test files name it']];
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
        if (!v.hidden && v.ms != null) ms.set(v.view, Math.max(ms.get(v.view) || 0, v.ms));
      for (const r of this.data?.routes || []) if (ms.has(r.key)) for (const f of r.files) out.set(f, Math.max(out.get(f) || 0, ms.get(r.key)));
      return out;
    },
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
      const fam = new Map((this.data?.files || []).map(f => [f.path, f.family])), out = new Map();
      for (const e of this.dataEdges) {
        const a = fam.get(e.from), b = fam.get(e.to);
        if (a === b || (a !== key && b !== key)) continue;
        const o = a === key ? b : a;
        if (!out.has(o)) out.set(o, new Set());
        out.get(o).add(e.via.split('/').pop());
      }
      return [...out].map(([k, v]) => [k, [...v]]).sort((x, y) => y[1].length - x[1].length);
    },
    get forceGraph() {
      const data = this.data;
      if (!data) return null;
      const W = Math.max(320, this.width), H = Math.round(Math.min(W < 640 ? W * 1.1 : W * 0.7, 820, (innerHeight || 900) * 0.8));
      const key = [this.grain, this.shared, this.layer, W].join('|');
      if (FG?.key === key && FG.data === data) return FG;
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
        nodes = files.map(f => ({ id: f.path, fam: f.family, label: f.path === 'app/index.html' ? 'App shell' : f.path.split('/').pop().replace(/\.(js|html)$/, ''), layer: f.layer, lines: f.lines, bytes: f.bytes, bundle: bundleOf(f), users: users.get(f.path) || 0, tests: f.tests || 0, files: [f.path] }));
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
          const f = (d / k) * (l.kind === 'data' ? 0.25 : 1);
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
      FG = { key, data, W, H, nodes, links };
      return FG;
    },
    get force() {
      const D = window.Diagram, g = this.forceGraph;
      if (!D || !g) return '';
      const live = this.liveReads, draw = this.liveDraw;
      const metric = n => this.size === 'reads' ? n.files.reduce((s, p) => s + (live.get(p) || 0), 0)
        : this.size === 'draw' ? Math.max(0, ...n.files.map(p => draw.get(p) || 0)) : n[this.size] || 0;
      const max = Math.max(1, ...g.nodes.map(metric)), big = this.grain === 'families' ? 30 : 20;
      const rad = n => 2.5 + Math.sqrt(metric(n) / max) * big;
      const sel = this.sel, touched = new Set();
      if (sel) for (const l of g.links) { const a = g.nodes[l.i], b = g.nodes[l.j]; if (a.fam === sel || b.fam === sel) { touched.add(a.fam); touched.add(b.fam); } }
      let lines = '', dots = '', labels = '';
      for (const l of g.links) {
        const a = g.nodes[l.i], b = g.nodes[l.j], hit = sel && (a.fam === sel || b.fam === sel);
        if (sel && !hit) continue;
        const cls = hit ? 'stroke-[color-mix(in_oklab,var(--color-base-content)_70%,transparent)]' : 'stroke-[color-mix(in_oklab,var(--color-base-content)_14%,transparent)]';
        lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="${cls}" stroke-width="${hit ? 1.4 : 1}"${l.kind === 'data' ? ' stroke-dasharray="4 3"' : ''}/>`;
      }
      const ranked = [...g.nodes].sort((a, b) => metric(b) - metric(a)), top = new Set(ranked.slice(0, g.W < 640 ? 6 : 16));
      for (const n of g.nodes) {
        const on = n.fam === sel, near = touched.has(n.fam), dim = sel && !on && !near;
        dots += `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${rad(n).toFixed(1)}" class="${this.layerFill(n.layer)} cursor-pointer ${on ? 'stroke-[var(--color-base-content)]' : 'stroke-[var(--color-base-100)]'}" stroke-width="${on ? 2.5 : 1}" opacity="${dim ? 0.18 : 0.85}" data-node="${D.esc(n.fam)}" role="button" tabindex="0" aria-label="${D.esc(n.label)}"/>`;
        if (on || (sel ? near && top.has(n) : top.has(n)))
          labels += `<text x="${(n.x + rad(n) + 3).toFixed(1)}" y="${(n.y + 4).toFixed(1)}" font-size="11"${on ? ' font-weight="600"' : ''} class="fill-[var(--color-base-content)] pointer-events-none">${D.esc(n.label)}</text>`;
      }
      return `<svg viewBox="0 0 ${g.W} ${g.H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="Web Tools source code as a force-directed graph">${lines}${dots}${labels}</svg>`;
    },

    // The radial form, after the home repo's Common ground map: the repo at the
    // centre, then a ring of layers, a ring of families and an outer ring of
    // files, each node's arc proportional to the files under it. The picked
    // family's edges run between its files and the other files as curves bent
    // toward the centre, so a dependency reads as a chord across the tree.
    get radial() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return '';
      const S = Math.max(320, Math.min(this.width, 1000)), c = S / 2, R = S / 2 - (S < 600 ? 70 : 150);
      const rings = [0, R * 0.34, R * 0.68, R], esc = D.esc;
      const fams = data.families.filter(F => !this.layer || F.layer === this.layer);
      const layers = data.layers.map(L => ({ ...L, fams: fams.filter(F => F.layer === L.key) })).filter(L => L.fams.length);
      const total = fams.reduce((n, F) => n + F.files.length, 0) || 1;
      const at = (r, a) => [c + r * Math.cos(a), c + r * Math.sin(a)];
      const fileAt = new Map(), famAt = new Map();
      let a = -Math.PI / 2, lines = '', dots = '', labels = '';
      const out = new Set(), inn = new Set();
      for (const e of this.famEdges) { if (e.from === this.sel) out.add(e.to); if (e.to === this.sel) inn.add(e.from); }
      const hue = F => F.key === this.sel ? 'var(--color-primary)' : out.has(F.key) ? 'var(--color-accent)' : inn.has(F.key) ? 'var(--color-info)' : 'color-mix(in oklab,var(--color-base-content) 35%,transparent)';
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
          const on = F.key === this.sel;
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
      const famOf = new Map(data.files.map(f => [f.path, f.family]));
      if (this.sel) for (const e of data.edges) {
        const fa = famOf.get(e.from), fb = famOf.get(e.to);
        if (fa === fb || (fa !== this.sel && fb !== this.sel) || !fileAt.has(e.from) || !fileAt.has(e.to)) continue;
        const p = at(rings[3] - 4, fileAt.get(e.from)), q = at(rings[3] - 4, fileAt.get(e.to));
        const m = at(rings[1] * 0.5, (fileAt.get(e.from) + fileAt.get(e.to)) / 2);
        wires += `<path d="M${p[0]} ${p[1]}Q${(m[0] + c) / 2} ${(m[1] + c) / 2} ${q[0]} ${q[1]}" class="fill-none ${fa === this.sel ? 'stroke-[var(--color-accent)]' : 'stroke-[var(--color-info)]'} opacity-50" stroke-width="1.25"/>`;
      }
      dots += `<circle cx="${root[0]}" cy="${root[1]}" r="8" class="fill-[var(--color-neutral)]"/>`;
      return `<svg viewBox="0 0 ${S} ${S}" class="block w-full h-auto max-h-[85vh]" font-family="inherit" role="img" aria-label="Web Tools source code as a radial tree: layers, families, files">${lines}<g class="pointer-events-none">${wires}</g>${dots}${labels}</svg>`;
    },

    // The Bands form: a group per layer, its families as tiles packed into
    // columns by shortest column first, each tile giving lines, bundle bytes
    // and fan-in. A picked family tints the families it uses (accent) and
    // those that use it (info).
    get bandGroups() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return { main: [], side: [] };
      const W = this.width, gap = 6;
      const ncol = Math.max(2, Math.floor(W / 150)), cw = (W - gap * (ncol - 1)) / ncol;
      const out = new Set(), inn = new Set(), users = this.famUsers;
      for (const e of this.famEdges) { if (e.from === this.sel) out.add(e.to); if (e.to === this.sel) inn.add(e.from); }
      const tone = F => F.key === this.sel ? 'primary' : out.has(F.key) ? 'accent' : inn.has(F.key) ? 'info' : F.kind === 'audience' ? 'ghost' : 'neutral';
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
          const b = D.box(nd, x, colY[c], cw, { sel: this.sel });
          svg += b.svg; colY[c] += b.h + gap;
        }
        const H = Math.max(1, Math.ceil(Math.max(...colY) - gap));
        main.push({ key: L.key, label: L.label, scroll: true,
          note: fams.length + (fams.length === 1 ? ' family' : ' families') + ' · ' + lines.toLocaleString() + ' ln' + (bytes ? ' · ' + fmt(bytes) : '') + ' · ' + L.note,
          svg: `<svg viewBox="0 0 ${W} ${H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="${D.esc(L.label)}: families by layer">${svg}</svg>` });
      }
      return { main, side: [] };
    },
  }));
});
