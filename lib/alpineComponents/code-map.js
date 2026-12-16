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
//
// The Bands form is drawn with kits/diagram.js's box() and tones. A band per
// layer, each family a tile packed into the band's columns. Edges are not
// drawn at rest, where 794 of them would be a thicket; a tapped family draws
// its own, out to the families it uses (accent) and in from the families that
// use it (info), and the detail beside the figure lists its files, each
// opening the file. &family= holds the pick.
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
  let FG = null;

  Alpine.data('codeMap', (opts = {}) => ({
    host: opts.host || 'map',
    data: null, err: '', sel: '', width: 1100, layer: '', form: 'overview', grain: 'files', size: 'bundle', shared: true,

    async init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-3" data-code-map>
          <div x-show="!data && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="data">
            <div class="grid grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-6 items-start">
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
                <div x-ref="fig" class="min-w-0" data-at="code-figure" x-html="form === 'overview' ? overview : form === 'radial' ? radial : form === 'force' ? force : fig" @click="pick($event)" @keydown.enter="pick($event)" @keydown.space.prevent="pick($event)"></div>
              </div>
              <aside class="min-w-0 @4xl:sticky @4xl:top-2 @max-4xl:order-first" data-part="detail" data-at="code-detail">
                <template x-if="!detail">
                  <div class="flex items-center gap-2 text-base-content/60 py-2"><i class="ph ph-hand-tap text-lg"></i><span x-text="form === 'overview' ? 'Tap a view, family or page for its files and bytes' : 'Tap a family for its files and links'"></span></div>
                </template>
                <template x-if="detail">
                  <div class="card card-border bg-base-100 card-sm">
                    <div class="card-body gap-3">
                      <div class="flex items-start gap-2">
                        <i class="ph text-xl text-primary mt-0.5" :class="detail.icon"></i>
                        <div class="min-w-0 flex-1">
                          <h3 class="font-semibold text-lg leading-tight" x-text="detail.title"></h3>
                          <div class="text-sm text-base-content/60" x-text="detail.sub"></div>
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm btn-square" aria-label="Clear the pick" @click="choose('')"><i class="ph ph-x text-lg"></i></button>
                      </div>
                      <ul class="flex flex-col" data-part="list">
                        <template x-for="f in detail.files" :key="f.path">
                          <li><a x-blob="hub + ':' + f.path" target="_blank" rel="noopener" class="flex items-baseline gap-2 py-0.5 hover:text-primary cursor-pointer">
                            <span class="font-mono text-sm truncate" x-text="f.path"></span>
                            <span class="ml-auto flex items-center gap-2 text-xs text-base-content/50 tabular-nums shrink-0">
                              <span x-show="f.bundle" class="flex items-center gap-0.5" :data-title-tip="f.page ? 'Reaches ' + f.bundleText + ' of dist/web-tools.js' : 'Adds ' + f.bundleText + ' to dist/app.js'"><i class="ph ph-package"></i><span x-text="f.bundleText"></span></span>
                              <span x-show="f.draw" class="flex items-center gap-0.5" :data-title-tip="'Drawn in ' + f.draw + ' ms on this page'"><i class="ph ph-timer"></i><span x-text="f.draw"></span></span>
                              <span class="flex items-center gap-0.5" :class="!f.tests && 'text-warning'" :data-title-tip="f.tests ? f.tests + ' node/test files name it' : 'No node/test file names it'"><i class="ph ph-flask"></i><span x-text="f.tests"></span></span>
                              <span x-text="f.lines.toLocaleString() + ' ln'"></span></span></a></li>
                        </template>
                      </ul>
                      <template x-for="g in detail.rel" :key="g.name">
                        <div x-show="g.items.length">
                          <div class="flex items-center gap-1.5 text-sm font-medium" :class="g.cls"><i class="ph" :class="g.icon"></i><span x-text="g.name"></span><span class="tabular-nums opacity-70" x-text="g.items.length"></span></div>
                          <div class="flex flex-wrap gap-1 pt-1">
                            <template x-for="r in g.items" :key="r.key">
                              <button type="button" class="badge badge-ghost gap-1 cursor-pointer hover:text-primary" @click="choose(r.key)"
                                      :data-title-tip="r.via"><span x-text="r.title"></span><span class="tabular-nums opacity-60" x-text="r.n"></span></button>
                            </template>
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
              </aside>
            </div>
          </template>
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      try { const q = new URLSearchParams(location.search); this.sel = q.get('family') || ''; if (['bands', 'radial', 'force'].includes(q.get('form'))) this.form = q.get('form'); } catch {}
      // The figure's column: the whole width below 56rem (the @4xl break),
      // else what the 22rem detail and the gap leave.
      new ResizeObserver(() => {
        const w = this.$el.clientWidth, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        if (w) this.width = Math.max(300, Math.round(w >= 56 * rem ? w - 22 * rem - 1.5 * rem : w));
      }).observe(this.$el);
      if (!window.Diagram) await window.gh?.load?.('kits/diagram.js').catch(() => {});
      if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js').catch(() => {});
      if (!window.Traffic?.fmtBytes) await window.gh?.load?.('kits/traffic.js').catch(() => {});
      if (!window.treemap?.squarify) await window.gh?.load?.('kits/treemap.js').catch(() => {});
      try {
        const gh = new window.GH({ token: window.TOKEN, repo: HUB(), ref: useRef() });
        this.data = JSON.parse((await asJob((this.host === 'view' ? 'Code' : 'Map') + ': code map', 'arrival', () => gh.get(PAYLOAD))).text);
      } catch (e) { this.err = 'Code map load failed: ' + (e?.message || e); }
      if (this.data) this.$nextTick(() => window.__loadReady?.(this.host === 'view' ? 'code' : 'map'));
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

    choose(key) {
      this.sel = this.sel === key ? '' : key;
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
    pick(e) { const k = window.Diagram?.keyAt(e); if (k) this.choose(k); },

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
    get overview() {
      const D = window.Diagram, T = window.treemap, data = this.data;
      if (!D || !T?.squarify || !data) return '';
      const W = this.width, narrow = W < 640, pad = 4, gap = 10, head = 20;
      const sideW = narrow ? W - 2 * pad : Math.round(W * 0.27), mainW = narrow ? W - 2 * pad : W - 2 * pad - sideW - gap;
      const app = data.bundles?.find(b => b.key === 'app'), lib = data.bundles?.find(b => b.key === 'lib');
      const famBytes = new Map();
      for (const f of data.files) if (f.bundle?.app) famBytes.set(f.family, (famBytes.get(f.family) || 0) + f.bundle.app.raw);
      const esc = D.esc, sel = this.sel;
      let svg = '';
      const tile = (r, key, title, sub, layer) => {
        if (r.w < 2 || r.h < 2) return '';
        const on = key === sel, x = r.x + 1, y = r.y + 1, w = r.w - 2, h = r.h - 2;
        let s = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="${TILE[layer] || TILE.route} cursor-pointer ${on ? 'stroke-[var(--color-primary)]' : 'stroke-[color-mix(in_oklab,var(--color-base-content)_18%,transparent)]'}" stroke-width="${on ? 2.5 : 1}" data-node="${esc(key)}" role="button" tabindex="0" aria-label="${esc(title + ', ' + sub)}"/>`;
        const fit = (t, size) => { const n = Math.floor((w - 8) / (size * 0.56)); return n < 3 ? '' : t.length > n ? t.slice(0, n - 1) + '…' : t; };
        if (h >= 16 && w >= 28) { const t = fit(title, 11); if (t) s += `<text x="${(x + 4).toFixed(1)}" y="${(y + 13).toFixed(1)}" font-size="11" font-weight="600" class="fill-[var(--color-base-content)] pointer-events-none">${esc(t)}</text>`; }
        if (h >= 30 && w >= 40) { const t = fit(sub, 10); if (t) s += `<text x="${(x + 4).toFixed(1)}" y="${(y + 26).toFixed(1)}" font-size="10" class="fill-[color-mix(in_oklab,var(--color-base-content)_65%,transparent)] pointer-events-none">${esc(t)}</text>`; }
        return s;
      };
      const bandHead = (x, y, text, note) => `<text x="${x + 2}" y="${y + 14}" font-size="13" font-weight="700" class="fill-[var(--color-base-content)]">${esc(text)}<tspan font-size="11" font-weight="400" class="fill-[color-mix(in_oklab,var(--color-base-content)_60%,transparent)]">  ${esc(note)}</tspan></text>`;
      const treemap = (items, x, y, w, h) => {
        const list = items.filter(i => i.weight > 0).sort((a, b) => b.weight - a.weight);
        T.squarify(list, x, y, w, h).forEach((r, i) => { const it = list[i]; svg += tile(r, it.key, it.title, it.sub, it.layer); });
      };
      // Band heights follow the square root of each band's bytes, so the
      // biggest band does not flatten the rest.
      const fams = L => data.families.filter(F => L.includes(F.layer) && famBytes.get(F.key));
      const famItems = L => fams(L).map(F => ({ key: F.key, title: F.title, weight: famBytes.get(F.key), sub: fmt(famBytes.get(F.key)) + (F.files.length > 1 ? ' · ' + F.files.length + ' files' : ''), layer: F.layer }));
      const routes = (data.routes || []).filter(r => r.key !== 'shell' && r.bundle?.raw);
      const bands = [
        { label: 'Views', note: routes.length + ' views · what each one\'s files reach; views share files', items: routes.map(r => ({ key: 'route:' + r.key, title: r.key, weight: r.bundle.raw, sub: fmt(r.bundle.raw), layer: 'route' })), scale: 0.2 },
        { label: 'Components', layers: ['component'] },
        { label: 'Kits', layers: ['kit'] },
        { label: 'Loader and ops', layers: ['scaffolding', 'op'] },
      ].map(B => {
        const items = B.items || famItems(B.layers), sum = items.reduce((n, i) => n + i.weight, 0);
        return { ...B, items, sum, note: B.note || items.length + (items.length === 1 ? ' family · ' : ' families · ') + fmt(sum) };
      });
      const unit = mainW * (narrow ? 0.9 : 0.55) / Math.sqrt(Math.max(...bands.map(B => B.sum * (B.scale || 1))) || 1);
      let y = pad;
      // The shell: one bar, the whole build.
      const shellKey = 'route:shell';
      svg += bandHead(pad, y, 'Shell', 'app/index.html imports dist/app.js');
      y += head + 2;
      svg += tile({ x: pad, y, w: mainW, h: 36 }, shellKey, 'App shell · dist/app.js', app ? fmt(app.raw) + ' · ' + fmt(app.gz) + ' gzipped · ' + app.files + ' files' : '', 'entry');
      y += 36 + gap;
      for (const B of bands) {
        const h = Math.max(48, Math.round(unit * Math.sqrt(B.sum * (B.scale || 1))));
        svg += bandHead(pad, y, B.label, B.note);
        y += head + 2;
        treemap(B.items, pad, y, mainW, h);
        y += h + gap;
      }
      // Pages beside: a block per boot family, its height by its page count.
      const px = narrow ? pad : pad + mainW + gap;
      let py = narrow ? y + 6 : pad;
      const pageFams = data.families.filter(F => F.layer === 'page');
      const nPages = pageFams.reduce((n, F) => n + F.files.length, 0);
      svg += bandHead(px, py, 'Pages', nPages + ' pages' + (lib ? ' · pre-build ' + fmt(lib.raw) : ''));
      py += head + 2;
      const colH = narrow ? Math.max(260, nPages * 9) : Math.max(260, y - py - gap);
      const each = colH - (pageFams.length - 1) * gap - pageFams.length * (head + 2);
      for (const F of pageFams) {
        const h = Math.max(40, Math.round(each * F.files.length / Math.max(1, nPages)));
        svg += bandHead(px, py, F.title, F.files.length + '');
        py += head + 2;
        const items = F.files.map(p => { const f = this.fileBy.get(p) || {}; return { key: F.key, title: base(p), weight: Math.max(bundleOf(f), 4096), sub: bundleOf(f) ? 'reach ' + fmt(bundleOf(f)) : 'no lib code', layer: 'page' }; });
        treemap(items, px, py, sideW, h);
        py += h + gap;
      }
      const H = Math.ceil(Math.max(y, py) - gap + pad);
      return `<svg viewBox="0 0 ${W} ${H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="Web Tools as one picture: shell, views, components, kits and loader sized by the bytes each adds to dist/app.js, with pages beside">${svg}</svg>`;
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
      const W = Math.max(320, this.width), H = Math.round(W < 640 ? W * 1.1 : Math.min(W * 0.7, 820));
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

    // The figure: a band per layer, families packed into its columns by
    // shortest column first, so tiles of unequal height leave few gaps.
    get fig() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return '';
      const W = this.width, pad = 4, gutter = W < 640 ? 0 : 112, gap = 8, bandGap = 10;
      const ncol = Math.max(1, Math.floor((W - 2 * pad - gutter) / 190));
      const cw = (W - 2 * pad - gutter - gap * (ncol - 1)) / ncol;
      const out = new Set(), inn = new Set();
      for (const e of this.famEdges) { if (e.from === this.sel) out.add(e.to); if (e.to === this.sel) inn.add(e.from); }
      const tone = F => F.key === this.sel ? 'primary' : out.has(F.key) ? 'accent' : inn.has(F.key) ? 'info' : F.kind === 'audience' ? 'ghost' : 'neutral';
      const node = F => {
        const others = F.files.filter(p => p !== F.head).map(base);
        const total = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0);
        const bun = F.files.reduce((n, p) => n + bundleOf(this.fileBy.get(p)), 0);
        return { key: F.key, title: F.title, tone: tone(F),
          sub: (F.files.length > 1 ? F.files.length + ' files · ' : '') + total.toLocaleString() + ' ln' + (bun ? ' · ' + fmt(bun) : ''),
          lines: others.length ? [others.slice(0, 8).join(' · ') + (others.length > 8 ? ' +' + (others.length - 8) : '')] : []
        };
      };
      const pos = new Map();
      let svg = '', y = pad;
      data.layers.forEach((L, bi) => {
        if (this.layer && this.layer !== L.key) return;
        const fams = data.families.filter(F => F.layer === L.key);
        if (!fams.length) return;
        const top = y;
        let labelH = 0;
        if (gutter) {
          let ty = y + 22;
          for (const l of D.wrap(L.label, gutter - 16, 13)) { svg += `<text x="${pad + 8}" y="${ty}" font-size="13" font-weight="700" class="fill-[var(--color-base-content)]">${D.esc(l)}</text>`; ty += 17; }
          svg += `<text x="${pad + 8}" y="${ty + 1}" font-size="12" class="fill-[color-mix(in_oklab,var(--color-base-content)_60%,transparent)]">${fams.length} ${fams.length === 1 ? 'family' : 'families'}</text>`;
          labelH = ty + 8 - y;
        } else {
          svg += `<text x="${pad + 2}" y="${y + 14}" font-size="13" font-weight="700" class="fill-[var(--color-base-content)]">${D.esc(L.label)} · ${fams.length}</text>`;
          y += 22;
        }
        // The shell band holds one file; its tile is narrow like the others'
        // would be if more entries joined it.
        const compact = L.key === 'entry', n = compact ? Math.max(1, Math.floor((W - 2 * pad - gutter) / 132)) : ncol;
        const w = compact ? (W - 2 * pad - gutter - gap * (n - 1)) / n : cw;
        const colY = Array(n).fill(y + 10);
        for (const F of fams) {
          const c = colY.indexOf(Math.min(...colY)), x = pad + gutter + c * (w + gap);
          const nd = node(F);
          if (compact && F.key !== 'app/index') delete nd.sub;
          const b = D.box(nd, x, colY[c], w, { sel: this.sel });
          svg += b.svg; pos.set(F.key, { x, y: colY[c], h: b.h, w });
          colY[c] += b.h + gap;
        }
        const h = Math.max(...colY) - gap + 10 - top;
        svg = `<rect x="${pad}" y="${top}" width="${W - 2 * pad}" height="${Math.max(h, labelH)}" rx="8" class="${bi % 2 ? 'fill-transparent' : 'fill-[color-mix(in_oklab,var(--color-base-content)_4%,transparent)]'}"/>` + svg;
        y = top + Math.max(h, labelH) + bandGap;
      });
      // The picked family's edges, drawn over the tiles: a curve from the
      // source tile's right edge to the target tile's left edge.
      let wires = '';
      const at = pos.get(this.sel);
      if (at) for (const e of this.famEdges) {
        if (e.from !== this.sel && e.to !== this.sel) continue;
        const a = pos.get(e.from), b = pos.get(e.to);
        if (!a || !b) continue;
        const x1 = a.x + a.w / 2, y1 = a.y + Math.min(a.h / 2, 18), x2 = b.x + b.w / 2, y2 = b.y + Math.min(b.h / 2, 18);
        const bend = Math.max(30, Math.abs(y2 - y1) / 3);
        const cls = e.from === this.sel ? 'stroke-[var(--color-accent)]' : 'stroke-[var(--color-info)]';
        wires += `<path d="M${x1} ${y1}C${x1} ${y1 + Math.sign(y2 - y1 || 1) * bend} ${x2} ${y2 - Math.sign(y2 - y1 || 1) * bend} ${x2} ${y2}" class="fill-none ${cls} opacity-60" stroke-width="1.5"/>`;
      }
      const H = Math.ceil(y - bandGap + pad);
      return `<svg viewBox="0 0 ${W} ${H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="Web Tools browser code: families by layer">${svg}<g class="pointer-events-none">${wires}</g></svg>`;
    },
  }));
});
