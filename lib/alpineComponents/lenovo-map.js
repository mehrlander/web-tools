// lenovo-map.js: the Map's Lenovo tab, under Harness. The owner's Lenovo laptop
// runs the estate's unattended work, which the Background program in
// web-tools-private owns (programs/background/README.md). The tab draws that
// program's Gemini figure, the jobs the Lenovo daemon starts, and lists where
// the app and the estate keep the rest of the Lenovo's material.
//
// The figure is the one a program declares under `figures` in web-tools-
// private's .web-tools.json with the key `gemini`: the Background program's,
// or another program's while the declaration is elsewhere. Its nodes and edges
// CSVs are read with a token on main, once per page load, and drawn with
// kits/diagram.js through window.Programs (alpineComponents/program.js), so a
// box reads as it does on the program's own Gemini tab, which keeps the fuller
// list-and-card reading. A tapped box opens its row beside the figure, or
// under it on a narrow pane.
document.addEventListener('alpine:init', () => {
  const MANIFEST = '.web-tools.json';
  const FIGURE = 'gemini';
  const registry = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
  const hasToken = () => !!window.__app?.hasToken?.();
  // An app address, kept on the page the app is open in (so a ?use= preview stays one).
  const app = (q) => { const u = new URL(location.href), keep = u.searchParams.get('use'); return u.pathname + '?' + (keep ? 'use=' + encodeURIComponent(keep) + '&' : '') + q; };
  const blob = (repo, path) => window.RepoAddress?.github.blob(repo, 'main', path) || `https://github.com/${repo}/blob/main/${path}`;
  // Where the rest of the Lenovo's material is kept. A map key opens that Map
  // tab; `view` opens another app view; `repo`+`path` opens the file.
  const PLACES = [
    { i: 'ph-git-branch', n: 'Checkouts', map: 'checkouts', gloss: 'The repository checkouts on the Lenovo, by repository.' },
    { i: 'ph-clock-clockwise', n: 'Scheduled', map: 'scheduled', gloss: 'The scheduled tasks, the daemon rows among them, with their last runs.' },
    { i: 'ph-flag-pennant', n: 'Outposts', map: 'outposts', gloss: 'Places outside git that hold estate material, and their upkeep.' },
    { i: 'ph-chats', n: 'Local sessions', view: 'view=sessions&tab=local', gloss: 'The Codex and Gemini conversations the Lenovo companion captured.' },
    { i: 'ph-laptop', n: 'Background program', program: 'background', gloss: 'The program that owns the Lenovo\'s unattended work: its plots, processes and measure.' },
    { i: 'ph-stethoscope', n: 'Daemon check', repo: 'private', path: 'programs/background/daemon_check.py', gloss: 'Whether the poller and the scheduler are running, from what the daemon writes to the background branch.' },
    { i: 'ph-paper-plane-tilt', n: 'Errands', repo: 'private', path: 'errands/README.md', gloss: 'Requests a cloud session files for the Lenovo, and the results it returns.' },
    { i: 'ph-desktop-tower', n: 'Machines', repo: 'mehrlander/web-tools', path: 'docs/machines.md', gloss: 'Where work can run, the Lenovo among the machines.' },
  ];
  // Read once per page: a remount on the tab's return reads these.
  let FIG = null, LOADING = null;

  Alpine.data('lenovoMap', () => ({
    fig: FIG, err: '', authed: hasToken(), pick: '', w: 760, kit: !!window.Diagram,

    init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-1 flex flex-col gap-6" data-lenovo-map data-at="lenovo">
          <div class="flex flex-col gap-2 min-w-0" data-part="figure-block" data-at="lenovo-figure">
            <div class="flex items-baseline gap-2 flex-wrap">
              <h3 class="font-semibold text-base flex items-center gap-1.5"><i class="ph ph-flow-arrow text-lg text-primary" aria-hidden="true"></i><span>Gemini jobs</span></h3>
              <a x-show="fig" :href="programHref" @click="goProgram($event)" class="text-sm text-base-content/60 hover:text-primary inline-flex items-center gap-1"
                 data-title-tip="The same figure as a list beside a card strip"><i class="ph ph-arrow-square-out" aria-hidden="true"></i><span x-text="'Open in ' + (fig?.ownerLabel || 'its program')"></span></a>
            </div>
            <p x-show="!authed" class="text-base-content/60" x-text="'The figure reads ' + registry + ', which only a token reads.'"></p>
            <div x-show="authed && !fig && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
            <div x-show="err" class="text-error font-mono text-sm" x-text="err"></div>
            <template x-if="fig">
              <div class="flex flex-col gap-2 min-w-0">
                <p x-show="fig.caption" class="text-sm text-base-content/60" data-part="caption" x-text="fig.caption"></p>
                <div class="grid grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] gap-4 items-start min-w-0">
                  <div class="min-w-0" data-part="figure" x-ref="pane" x-html="svg"
                       @click="choose($event)" @keydown.enter.prevent="choose($event)" @keydown.space.prevent="choose($event)"></div>
                  <aside class="min-w-0 @4xl:sticky @4xl:top-2" data-part="detail" data-at="lenovo-detail">
                    <template x-if="!cur"><div class="flex items-center gap-2 text-base-content/60 py-2"><i class="ph ph-hand-tap text-lg"></i><span>Tap a box</span></div></template>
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
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); this.watchWidth(); });
      this.load();
    },

    async load() {
      if (FIG) { this.fig = FIG; return this.loadKit(); }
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
          const f = owner.figures.find(x => x.key === FIGURE);
          const [nodes, edges] = await Promise.all([f.nodes, f.edges].map(async p => window.Csv.rows((await gh.get(p)).text)));
          const by = typeof f.bands?.by === 'string' ? f.bands.by : '';
          const rows = (f.bands?.rows || []).filter(b => b?.key).map(b => ({ key: b.key, label: b.label || b.key, note: b.note || '' }));
          return { owner: owner.name, ownerLabel: owner.label || owner.name, labels: Object.fromEntries(programs.map(p => [p.name, p.label || p.name])),
            caption: f.caption || '', nodes: f.nodes, edges: f.edges, bands: by && rows.length ? { by, rows } : null, nodeRows: nodes, edgeRows: edges };
        })();
        FIG = await LOADING;
        this.fig = FIG;
        await this.loadKit();
      } catch (e) {
        LOADING = null;
        this.err = 'The Gemini figure did not load (' + registry() + '): ' + (e?.message || e);
      }
    },
    async loadKit() {
      if (!window.Diagram && window.gh?.load) await window.gh.load('kits/diagram.js').catch(() => {});
      if (!window.Programs && window.gh?.load) await window.gh.load('alpineComponents/program.js').catch(() => {});
      this.kit = !!(window.Diagram && window.Programs);
    },
    // Redraw at the pane's width: columns where it is wide, one stack where it is not.
    watchWidth() {
      const ro = new ResizeObserver(() => { const el = this.$refs.pane; if (el?.clientWidth) this.w = el.clientWidth; });
      ro.observe(this.$el);
    },

    get registry() { return registry(); },
    get places() { return PLACES; },
    get flow() {
      const f = this.fig;
      return f && window.Programs ? window.Programs.flowOf(f.nodeRows, f.edgeRows, f.labels, f.owner, f.bands) : null;
    },
    get svg() {
      const D = this.kit ? window.Diagram : null, fl = this.flow;
      if (!D || !fl) return '';
      const w = Math.max(320, Math.round(this.w || 760));
      const out = D.flow(fl.nodes, fl.edges, { width: w, columns: w >= 640, sel: this.pick, bands: this.fig.bands?.rows });
      return `<svg viewBox="0 0 ${out.w} ${out.h}" width="${out.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="Gemini jobs">${out.svg}</svg>`;
    },
    get cur() {
      const f = this.fig;
      if (!f || !this.pick || !window.Programs) return null;
      return window.Programs.detailOf(f.nodeRows.find(r => r.id === this.pick), f.nodeRows, f.edgeRows, f.labels, f.bands);
    },
    choose(e) {
      const k = window.Diagram?.keyAt(e) || '';
      if (k) this.pick = this.pick === k ? '' : k;
    },
    fileHref(repo, path) { return blob(repo || registry(), path); },
    get programHref() { return app('view=program&program=' + (this.fig?.owner || 'background') + '&tab=' + FIGURE); },
    goProgram(e) {
      if (!window.__app?.goProgram) return;
      e.preventDefault();
      window.__app.goProgram(this.fig?.owner || 'background', FIGURE);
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
