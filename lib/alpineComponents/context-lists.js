// context-lists.js: two tabs of the Context view (?view=context, the Docs
// view's key until 2026-12-14, which still opens it), each a plain list.
//
//   Sources      (?view=context&tab=sources): every row of
//                docs/context-sources.csv, grouped by its `circle`, each with
//                how and when it arrives and its gloss. The Map's Harness ›
//                Context tab keeps the full analysis (questions, overlaps,
//                connections, the private half); this tab is the catalog.
//   Invocations  (?view=context&tab=invocations): the registry's
//                lists/invocations.json, the short words an owner types to
//                invoke a practice ("SPUR"), each with its meaning. The Lists
//                view's Invocations tab is where the list is edited.
//
// contextList({ mode }) is the component; the shell mounts one per tab
// (app/index.html, DOCS_OWN) and stamps `item` as the selected row's id.
document.addEventListener('alpine:init', () => {
  const HUB = 'mehrlander/web-tools';
  // The view's reads on arrival run as jobs (gh-boot.js, the job
  // ledger), so the Traffic page can say which calls they made and why.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  const SOURCES = 'docs/context-sources.csv';
  const INVOCATIONS = 'lists/invocations.json';
  const CIRCLES = { environment: 'Environment', plugin: 'The portable plugin', repo: 'This repository', session: 'The session' };

  Alpine.data('contextList', (opts = {}) => ({
    description: 'Context view, Sources and Invocations tabs: the context-sources registry grouped by circle, and the registry\'s invocations list, each filterable.',
    mode: opts.mode === 'invocations' ? 'invocations' : 'sources',
    rows: [],
    q: '',
    busy: false,
    err: '',
    loaded: false,

    get ref() {
      try { return window.GH?.refFor?.(HUB) || 'main'; } catch { return 'main'; }
    },
    get registry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get sel() { return window.__app?.docsDefaultItem || ''; },
    get sourceHref() {
      return this.mode === 'sources' ? this.blob(HUB, SOURCES) : this.blob(this.registry, INVOCATIONS);
    },
    get shown() {
      const q = this.q.trim().toLowerCase();
      if (!q) return this.rows;
      return this.rows.filter(r => r.hay.includes(q));
    },
    // Sources only: the shown rows by circle, in the registry's order.
    get groups() {
      const out = [];
      for (const r of this.shown) {
        let g = out.find(x => x.k === r.circle);
        if (!g) out.push(g = { k: r.circle, n: CIRCLES[r.circle] || r.circle, rows: [] });
        g.rows.push(r);
      }
      return out;
    },
    blob(repo, path) {
      if (!repo || !path) return '';
      const [p, frag] = path.split('#');
      const url = window.RepoAddress?.github?.blob?.(repo, repo === HUB ? this.ref : 'main', p) || '';
      return url && frag ? url + '#' + frag : url;
    },
    pick(id) {
      const next = this.sel === id ? '' : id;
      window.__app?.goDocs?.(this.mode, { item: next });
    },

    init() {
      const box = document.createElement('div');
      box.innerHTML = this.template;
      this.$el.replaceChildren(box.firstElementChild);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el.firstElementChild); });
      asJob('Context: ' + (this.mode || 'list'), 'arrival', () => this.load());
    },
    async load() {
      this.busy = true;
      try {
        if (this.mode === 'sources') {
          if (!window.Csv && window.gh?.load) await window.gh.load('kits/csv.js');
          const gh = new window.GH({ token: window.TOKEN, repo: HUB, ref: this.ref });
          const { text } = await gh.get(SOURCES);
          this.rows = window.Csv.rows(text).map(r => ({
            id: r.id, circle: r.circle, title: r.item, repo: r.repo, path: r.path,
            meta: [...new Set([r.arrives, r.when, r.reach && r.reach !== 'every' ? r.reach : ''].filter(Boolean))].join(' · '),
            gloss: r.gloss, discretion: r.discretion, role: r.role,
            hay: [r.id, r.item, r.path, r.gloss, r.circle, r.arrives, r.when, r.role].join(' ').toLowerCase(),
          }));
        } else {
          if (!window.TOKEN) { this.err = 'The invocations list is in ' + this.registry + ', which needs a token to read.'; return; }
          if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry, ref: 'main' });
          const { items } = await window.Lists.read(reg, INVOCATIONS);
          this.rows = (items || []).map(it => ({
            id: it.id, title: it.text || '', note: it.note || '', at: (it.created_at || '').slice(0, 10),
            hay: [it.text, it.note].join(' ').toLowerCase(),
          })).sort((a, b) => a.title.localeCompare(b.title));
        }
        this.loaded = true;
      } catch (e) {
        this.err = 'Could not read ' + (this.mode === 'sources' ? SOURCES : INVOCATIONS) + ': ' + (e?.message || e);
      } finally { this.busy = false; }
    },

    template: `
      <div class="flex min-w-0 flex-col gap-3" :data-context-list="mode">
        <div class="flex flex-wrap items-center gap-2">
          <label class="input input-sm input-bordered flex w-64 max-w-full items-center gap-2">
            <i class="ph ph-magnifying-glass opacity-50"></i>
            <input type="search" x-model="q" class="grow" :placeholder="mode === 'sources' ? 'Filter sources' : 'Filter invocations'" :aria-label="mode === 'sources' ? 'Filter sources' : 'Filter invocations'">
          </label>
          <span class="text-sm text-base-content/60" x-show="loaded" x-text="shown.length + (shown.length === 1 ? ' row' : ' rows')"></span>
          <span class="loading loading-spinner loading-sm" x-show="busy"></span>
          <div class="ml-auto flex items-center gap-1">
            <template x-if="mode === 'sources'">
              <button class="btn btn-ghost btn-sm gap-1" @click="window.__app?.goMap?.('context')" title="The full analysis: questions, overlaps, connections and the private half">
                <i class="ph ph-compass"></i>Map › Context</button>
            </template>
            <template x-if="mode === 'invocations'">
              <button class="btn btn-ghost btn-sm gap-1" @click="window.__app?.goLists?.('invocations')" title="Add or edit an invocation in the Lists view">
                <i class="ph ph-list-checks"></i>Edit in Lists</button>
            </template>
            <a class="btn btn-ghost btn-sm gap-1" :href="sourceHref" target="_blank" rel="noopener"><i class="ph ph-github-logo"></i>Source</a>
          </div>
        </div>
        <div class="alert alert-warning text-sm" x-show="err" x-text="err"></div>

        <template x-if="mode === 'sources'">
          <div class="flex flex-col gap-4">
            <template x-for="g in groups" :key="g.k">
              <section class="flex flex-col gap-1">
                <h3 class="text-sm font-semibold text-base-content/70"><span x-text="g.n"></span> <span class="font-normal text-base-content/40" x-text="g.rows.length"></span></h3>
                <ul class="divide-y divide-[var(--color-base-200)] rounded-box border border-base-200">
                  <template x-for="r in g.rows" :key="r.id">
                    <li :data-context-source="r.id" class="px-3 py-2" :class="sel === r.id ? 'bg-primary/5' : ''">
                      <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <button class="text-left font-medium hover:text-primary" @click="pick(r.id)" x-text="r.title"></button>
                        <a class="link link-hover font-mono text-xs text-base-content/50 break-all" :href="blob(r.repo, r.path)" target="_blank" rel="noopener" x-text="r.path" x-show="r.path"></a>
                        <span class="badge badge-ghost badge-sm" x-text="r.meta" x-show="r.meta"></span>
                      </div>
                      <p class="mt-0.5 text-sm text-base-content/70" x-text="r.gloss" x-show="r.gloss"></p>
                    </li>
                  </template>
                </ul>
              </section>
            </template>
          </div>
        </template>

        <template x-if="mode === 'invocations'">
          <ul class="divide-y divide-[var(--color-base-200)] rounded-box border border-base-200">
            <template x-for="r in shown" :key="r.id">
              <li :data-invocation="r.id" class="px-3 py-2" :class="sel === r.id ? 'bg-primary/5' : ''">
                <div class="flex items-baseline gap-2">
                  <button class="text-left font-semibold hover:text-primary" @click="pick(r.id)" x-text="r.title"></button>
                  <span class="ml-auto shrink-0 text-xs text-base-content/40" x-text="r.at"></span>
                </div>
                <p class="mt-0.5 text-sm text-base-content/70" x-text="r.note" x-show="r.note"></p>
              </li>
            </template>
          </ul>
        </template>
      </div>`,
  }));
});
