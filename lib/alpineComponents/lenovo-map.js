// lenovo-map.js: the Map's Lenovo tab, under Harness. The owner's Lenovo laptop
// runs the estate's unattended work, which the Background program in
// web-tools-private owns (programs/background/README.md). The tab draws that
// program's Gemini figure, the jobs the Lenovo daemon starts, and lists where
// the app and the estate keep the rest of the Lenovo's material.
//
// The figure is the one a program declares under `figures` in web-tools-
// private's .web-tools.json with the key `gemini`: the Background program's,
// or another program's while the declaration is elsewhere. The same program's
// other figures drawn in lanes (`layout`, the session processing figure among
// them) follow it as tabs. Their nodes and edges CSVs are read with a token on
// main, once per page load, and drawn with kits/figure-lanes.js, or with
// kits/diagram.js through window.Programs (alpineComponents/program.js) where
// a figure has no lanes layout, so a box reads as it does on the program's
// own figure tab, which keeps the fuller list-and-card reading. A tapped box
// opens its row beside the figure, or under it on a narrow pane; a link chip
// opens the other figure at the job they share.
document.addEventListener('alpine:init', () => {
  const MANIFEST = '.web-tools.json';
  const FIGURE = 'gemini';
  const LAYOUTS = ['lanes', 'stages'];
  const registry = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
  const hasToken = () => !!window.__app?.hasToken?.();
  // An app address, kept on the page the app is open in (so a ?use= preview stays one).
  const app = (q) => { const u = new URL(location.href), keep = u.searchParams.get('use'); return u.pathname + '?' + (keep ? 'use=' + encodeURIComponent(keep) + '&' : '') + q; };
  const blob = (repo, path) => window.RepoAddress?.github.blob(repo, 'main', path) || '';
  // Where the rest of the Lenovo's material is kept. A map key opens that Map
  // tab; `view` opens another app view; `repo`+`path` opens the file.
  const PLACES = [
    { i: 'ph-git-branch', n: 'Checkouts', map: 'checkouts', gloss: 'The repository checkouts on the Lenovo, by repository.' },
    { i: 'ph-clock-clockwise', n: 'Scheduled', map: 'scheduled', gloss: 'The scheduled tasks, the daemon rows among them, with their last runs.' },
    { i: 'ph-flag-pennant', n: 'Outposts', map: 'outposts', gloss: 'Places outside git that hold estate material, and their upkeep.' },
    { i: 'ph-chats', n: 'Local sessions', view: 'view=sessions&tab=local', gloss: 'The Codex and Gemini conversations the Lenovo companion captured.' },
    { i: 'ph-laptop', n: 'Background program', program: 'background', gloss: 'The program that owns the Lenovo\'s unattended work: its plots, processes and measure.' },
    { i: 'ph-stethoscope', n: 'Daemon check', repo: 'private', path: 'programs/background/daemon_check.py', gloss: 'Whether the poller and the scheduler are running, from what the daemon writes to the background branch.' },
    { i: 'ph-paper-plane-tilt', n: 'Errands', repo: 'private', path: 'errands/README.md', gloss: 'Requests a cloud session files for the Lenovo (Gemini and Codex), and the results it returns.' },
    { i: 'ph-desktop-tower', n: 'Machines', repo: 'mehrlander/web-tools', path: 'docs/machines.md', gloss: 'Where work can run, the Lenovo among the machines.' },
  ];
  // Read once per page: a remount on the tab's return reads these.
  let FIG = null, LOADING = null;

  Alpine.data('lenovoMap', () => ({
    // `kit` starts true only when every kit the figure reads is already
    // loaded. The getters read window.Programs and window.FigureLanes, which
    // are not reactive, so `kit` turning true in loadKit is what draws them
    // again; a tab reached after another tab loaded kits/diagram.js must
    // therefore start false.
    set: FIG, figKey: FIGURE, err: '', authed: hasToken(), pick: '', lane: '', w: 760,
    kit: !!(window.Diagram && window.Programs && window.FigureLanes),

    init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-1 flex flex-col gap-6" data-lenovo-map data-at="lenovo">
          <div class="flex flex-col gap-2 min-w-0" data-part="figure-block" data-at="lenovo-figure">
            <div class="flex items-baseline gap-2 flex-wrap">
              <h3 x-show="(set?.figs || []).length < 2" class="font-semibold text-base flex items-center gap-1.5"><i class="ph text-lg text-primary" :class="fig?.icon || 'ph-flow-arrow'" aria-hidden="true"></i><span x-text="fig?.label || 'Lenovo jobs'"></span></h3>
              <div x-show="(set?.figs || []).length > 1" role="tablist" class="tabs tabs-box tabs-sm" data-part="figure-tabs" data-at="lenovo-figure-tabs">
                <template x-for="g in (set?.figs || [])" :key="g.key">
                  <button type="button" role="tab" class="tab gap-1" :class="g.key === figKey && 'tab-active'" :aria-selected="g.key === figKey" :data-figure="g.key"
                          @click="showFig(g.key)"><i class="ph" :class="g.icon" aria-hidden="true"></i><span x-text="g.label"></span></button>
                </template>
              </div>
              <a x-show="fig" :href="programHref" @click="goProgram($event)" class="text-sm text-base-content/60 hover:text-primary inline-flex items-center gap-1"
                 data-title-tip="The same figure as a list beside a card strip"><i class="ph ph-arrow-square-out" aria-hidden="true"></i><span x-text="'Open in ' + (fig?.ownerLabel || 'its program')"></span></a>
            </div>
            <p x-show="!authed" class="text-base-content/60" x-text="'The figure reads ' + registry + ', which only a token reads.'"></p>
            <div x-show="authed && !fig && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
            <div x-show="err" class="text-error font-mono text-sm" x-text="err"></div>
            <template x-if="fig">
              <div class="flex flex-col gap-2 min-w-0">
                <p x-show="fig.caption" class="text-sm text-base-content/60" data-part="caption" x-text="fig.caption"></p>
                <div class="grid grid-cols-1 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] gap-4 items-start min-w-0">
                  <div x-show="compact" class="min-w-0 overflow-x-auto" data-part="compact" x-html="compact"
                       @click="choose($event)" @keydown.enter.prevent="choose($event)" @keydown.space.prevent="choose($event)"></div>
                  <aside class="min-w-0 @5xl:sticky @5xl:top-2 @5xl:col-start-2 @5xl:row-start-1 @5xl:row-span-2" :class="compact ? '' : 'order-last @5xl:order-none'" data-part="detail" data-at="lenovo-detail">
                    <template x-if="!cur && !compact"><div class="flex items-center gap-2 text-base-content/60 py-2"><i class="ph ph-hand-tap text-lg"></i><span>Tap a box</span></div></template>
                    <template x-if="cur">
                      <div class="card card-border bg-base-100 card-sm">
                        <div class="card-body gap-3">
                          <h4 class="font-semibold text-lg leading-tight" x-text="cur.title"></h4>
                          <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                            <template x-for="(r, ix) in cur.rows" :key="ix">
                              <div class="contents">
                                <dt class="text-base-content/50 whitespace-nowrap" x-text="r.k"></dt>
                                <dd class="min-w-0 break-words">
                                  <template x-if="r.path"><a :href="fileHref(r.repo, r.path)" target="_blank" rel="noopener" class="font-mono text-xs link link-hover break-all" x-text="r.v"></a></template>
                                  <template x-if="!r.path && r.links"><div class="flex flex-wrap gap-x-3 gap-y-0.5">
                                    <template x-for="l in r.links" :key="l.v"><a :href="fileHref(l.repo, l.path)" target="_blank" rel="noopener" class="font-mono text-xs link link-hover break-all" x-text="l.v"></a></template>
                                  </div></template>
                                  <template x-if="!r.path && !r.links"><span x-text="r.v"></span></template>
                                </dd>
                              </div>
                            </template>
                          </dl>
                        </div>
                      </div>
                    </template>
                  </aside>
                  <div class="min-w-0 @5xl:col-start-1" data-part="figure" :data-figure="figKey" x-init="watchWidth($el)" x-html="svg"
                       @click="choose($event)" @keydown.enter.prevent="choose($event)" @keydown.space.prevent="choose($event)"></div>
                </div>
                <a class="text-xs text-base-content/50 hover:text-primary inline-flex items-center gap-1 self-start" :href="fileHref('', fig.nodes)" target="_blank" rel="noopener">
                  <i class="ph ph-file-csv" aria-hidden="true"></i><span x-text="registry + ':' + fig.nodes"></span></a>
              </div>
            </template>
          </div>

          <div class="flex flex-col gap-2 min-w-0" data-part="places" data-at="lenovo-places">
            <h3 class="font-semibold text-base flex items-center gap-1.5"><i class="ph ph-laptop text-lg text-primary" aria-hidden="true"></i><span>Elsewhere</span></h3>
            <ul class="grid grid-cols-1 @2xl:grid-cols-2 gap-x-6 gap-y-1 min-w-0">
              <template x-for="p in places" :key="p.n">
                <li class="min-w-0">
                  <a :href="placeHref(p)" @click="goPlace($event, p)" :target="p.path ? '_blank' : null" :rel="p.path ? 'noopener' : null" :data-lenovo-place="p.n"
                     class="flex items-start gap-2.5 rounded-box px-2 py-1.5 hover:bg-base-200 min-w-0">
                    <i class="ph text-lg text-base-content/60 shrink-0 mt-0.5" :class="p.i" aria-hidden="true"></i>
                    <span class="min-w-0">
                      <span class="block font-medium" x-text="p.n"></span>
                      <span class="block text-sm text-base-content/60" x-text="p.gloss"></span>
                    </span>
                  </a>
                </li>
              </template>
            </ul>
          </div>
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.load();
    },

    async load() {
      if (FIG) { this.set = FIG; return this.loadKit(); }
      if (!this.authed) return;
      try {
        if (!LOADING) LOADING = (async () => {
          if (!window.Csv && window.gh?.load) await window.gh.load('kits/csv.js');
          const gh = new window.GH({ token: window.TOKEN, repo: registry(), ref: 'main' });
          const programs = JSON.parse((await gh.get(MANIFEST)).text).programs || [];
          // The Background program's figure first; any other program's while it is declared there.
          const owner = [...programs].sort((a, b) => (b.name === 'background') - (a.name === 'background'))
            .find(p => (p.figures || []).some(f => f?.key === FIGURE));
          if (!owner) throw new Error('no program declares a "' + FIGURE + '" figure');
          // This figure first, then the program's other figures drawn in lanes.
          const decl = [owner.figures.find(x => x.key === FIGURE), ...owner.figures.filter(x => x?.key !== FIGURE && LAYOUTS.includes(x?.layout))]
            .filter(f => f && typeof f.nodes === 'string' && typeof f.edges === 'string');
          const figs = await Promise.all(decl.map(async f => {
            const [nodes, edges] = await Promise.all([f.nodes, f.edges].map(async p => window.Csv.rows((await gh.get(p)).text)));
            const by = typeof f.bands?.by === 'string' ? f.bands.by : '';
            const rows = (f.bands?.rows || []).filter(b => b?.key).map(b => ({ key: b.key, label: b.label || b.key, note: b.note || '' }));
            return { key: f.key, label: f.label || f.key, icon: /^ph-[a-z0-9-]+$/.test(f.icon || '') ? f.icon : 'ph-flow-arrow',
              caption: f.caption || '', nodes: f.nodes, edges: f.edges, bands: by && rows.length ? { by, rows } : null,
              layout: LAYOUTS.includes(f.layout) ? f.layout : '', decl: f.layout === 'lanes' ? f.lanes : f.layout === 'stages' ? f.stages : null,
              nodeRows: nodes, edgeRows: edges };
          }));
          return { owner: owner.name, ownerLabel: owner.label || owner.name, labels: Object.fromEntries(programs.map(p => [p.name, p.label || p.name])), figs };
        })();
        FIG = await LOADING;
        this.set = FIG;
        await this.loadKit();
      } catch (e) {
        LOADING = null;
        this.err = 'The Gemini figure did not load (' + registry() + '): ' + (e?.message || e);
      }
    },
    async loadKit() {
      if (!window.Diagram && window.gh?.load) await window.gh.load('kits/diagram.js').catch(() => {});
      if (!window.Programs && window.gh?.load) await window.gh.load('alpineComponents/program.js').catch(() => {});
      if (!window.FigureLanes && window.gh?.load) await window.gh.load('kits/figure-lanes.js').catch(() => {});
      this.kit = !!(window.Diagram && window.Programs);
    },
    // Redraw at the pane's width: columns where it is wide, one stack where it is not.
    watchWidth(el) {
      new ResizeObserver(() => { if (el.clientWidth) this.w = el.clientWidth; }).observe(el);
    },

    get registry() { return registry(); },
    get places() { return PLACES; },
    // The figure shown: the tab picked, else the first.
    get fig() {
      const figs = this.set?.figs || [];
      const f = figs.find(g => g.key === this.figKey) || figs[0];
      return f ? { ...f, owner: this.set.owner, ownerLabel: this.set.ownerLabel, labels: this.set.labels } : null;
    },
    // The figure's lanes layout, while the kit is loaded and the rows carry what it reads.
    lanesOf(f) { return this.kit && f?.layout && window.FigureLanes?.usable(f.layout, f.nodeRows) ? f.layout : ''; },
    get links() {
      const L = window.FigureLanes, f = this.fig, out = new Map();
      if (!L || !this.lanesOf(f)) return out;
      const side = g => ({ key: g.key, label: g.label, layout: this.lanesOf(g), rows: g.nodeRows });
      for (const g of this.set.figs) if (g.key !== f.key && this.lanesOf(g)) for (const [k, v] of L.crossLinks(side(f), side(g))) if (!out.has(k)) out.set(k, v);
      return out;
    },
    showFig(key, item = '') {
      if (!(this.set?.figs || []).some(g => g.key === key)) return;
      this.figKey = key;
      this.pick = item;
    },
    get flow() {
      const f = this.fig;
      return f && window.Programs ? window.Programs.flowOf(f.nodeRows, f.edgeRows, f.labels, f.owner, f.bands) : null;
    },
    get svg() {
      const f = this.fig, layout = this.lanesOf(f);
      if (layout) {
        const L = window.FigureLanes, o = { sel: this.pick, links: this.links };
        return layout === 'lanes' ? L.jobsHtml(L.jobs(f.nodeRows, f.edgeRows, f.decl), o) : L.flowHtml(L.flow(f.nodeRows, f.edgeRows, f.decl), o);
      }
      const D = this.kit ? window.Diagram : null, fl = this.flow;
      if (!D || !fl) return '';
      const w = Math.max(320, Math.round(this.w || 760));
      const out = D.flow(fl.nodes, fl.edges, { width: w, columns: w >= 640, sel: this.pick, bands: this.fig.bands?.rows });
      return `<svg data-diagram="program-figure-flow" viewBox="0 0 ${out.w} ${out.h}" width="${out.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="${window.esc ? window.esc(f.label) : 'Lenovo jobs'}">${out.svg}</svg>`;
    },
    // The compact form of a lanes figure, shown above its card and the full drawing.
    get compact() {
      const f = this.fig, L = window.FigureLanes;
      return this.lanesOf(f) === 'lanes' && L ? L.compactHtml(L.jobs(f.nodeRows, f.edgeRows, f.decl), { sel: this.pick, lane: this.lane }) : '';
    },
    get cur() {
      const f = this.fig;
      if (!f || !this.pick) return null;
      if (this.lanesOf(f) === 'stages') return window.FigureLanes.flowDetail(this.pick, f.nodeRows, f.edgeRows, f.decl);
      if (!window.Programs) return null;
      return window.Programs.detailOf(f.nodeRows.find(r => r.id === this.pick), f.nodeRows, f.edgeRows, f.labels, f.bands);
    },
    choose(e) {
      // A link chip opens the other figure at the job they share.
      const a = e?.target?.closest?.('[data-fig-link]');
      if (a?.dataset.figLink) { e.preventDefault?.(); return this.showFig(a.dataset.figLink, a.dataset.figItem || ''); }
      // A lane's icon in the compact form names the lane in its caption.
      const ln = e?.target?.closest?.('[data-lane-pick]')?.getAttribute('data-lane-pick') || '';
      if (ln) { this.lane = this.lane === ln ? '' : ln; return; }
      const k = e?.target?.closest?.('[data-node]')?.getAttribute('data-node') || '';
      if (k) { this.lane = ''; this.pick = this.pick === k ? '' : k; }
    },
    fileHref(repo, path) { return blob(repo || registry(), path); },
    get programHref() { return app('view=program&program=' + (this.fig?.owner || 'background') + '&tab=' + (this.fig?.key || FIGURE)); },
    goProgram(e) {
      if (!window.__app?.goProgram) return;
      e.preventDefault();
      window.__app.goProgram(this.fig?.owner || 'background', this.fig?.key || FIGURE);
    },
    placeHref(p) {
      if (p.map) return app('view=map&tab=' + p.map);
      if (p.program) return app('view=program&program=' + p.program);
      if (p.view) return app(p.view);
      return blob(p.repo === 'private' ? registry() : p.repo, p.path);
    },
    goPlace(e, p) {
      const a = window.__app;
      if (p.map && a?.goMap) { e.preventDefault(); a.goMap(p.map); }
      else if (p.program && a?.goProgram) { e.preventDefault(); a.goProgram(p.program); }
    },
  }));
});
