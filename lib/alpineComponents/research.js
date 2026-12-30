// research.js: the Research pane (?view=research), an Activity pane beside
// Inquiries and Tasks. The estate's research declarations (probes,
// explorations and case studies, each a `research` entry in a repository's
// .web-tools.json) as a list beside, or over, a strip of one card per entry
// (html-style rule 11, through kits/linked-swiper.js), modeled on the
// Inquiries pane (alpineComponents/inquiries.js).
//
// The declarations come from kits/work-declarations.js, the reading the Map's
// Probes and Exploration tabs use: the hub's manifest at the selected
// revision, and signed in every estate repository's from the registry's
// config cache. A repository the shell hides from the sidebar is left out, as
// the Map leaves it out.
//
// A row gives the entry's kind, label, lifecycle and date (the date in its
// path), then its repository, project and folder. The list runs newest date
// first. A box narrows by words in the label, path, repository or lifecycle
// (data-find-input), and three filter rows narrow by kind, by lifecycle and
// by repository. The lifecycle row's options are the values the entries
// carry, in the order kits/work-declarations.js's LIFECYCLES gives (the order
// docs/manifest-fields.csv names), with any value it does not name after
// them and "Not stated" last, so a value added to the manifest shows here
// without an edit. These facets and the newest-first order are a working
// default under the owner's Go-ahead of 2026-12-16 (inquiry research-tab,
// question 1); the owner may change them.
// A card is the entry's record (alpineComponents/probe-record.js), the body
// pages/probe.html shows, with a link to that page.
//
// The shell (app/index.html) holds the open entry as `researchItem`
// (`&item=<owner/repo>:<path>`) and takes a pick through setResearchItem.
(() => {
  const HUB = 'mehrlander/web-tools';
  const esc = (s) => window.esc(String(s ?? ''));
  const refOf = (repo, path) => window.GH.refFor(repo, path) || 'main';
  const KINDS = [
    { value: 'probe', label: 'Probes', icon: 'ph-flask' },
    { value: 'exploration', label: 'Explorations', icon: 'ph-compass' },
    { value: 'case-study', label: 'Case studies', icon: 'ph-books' },
  ];
  const kindOf = (k) => KINDS.find((x) => x.value === k) || KINDS[0];
  const NONE = '(none)';
  const dateOf = (path) => (path.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || '';

  document.addEventListener('alpine:init', () => Alpine.data('research', () => {
    // Its element, the strip of cards, the count of reads, so only the latest
    // is drawn, and what the shell's config refresh runs. Held here: a field
    // the component does not declare would be the app's, shared with the other
    // panes.
    let host = null, strip = null, runs = 0, again = null;
    return {
    description: 'Research pane: the estate\'s research declarations (probes, explorations and case studies), newest first, each row giving its kind, label, lifecycle, date, repository and project, filtered by kind, lifecycle and repository, beside the selected entry\'s record: its question, method, findings as steps and the files beside it.',
    rows: [], loading: true, err: '', sel: '',
    q: '', kind: '', life: '', repo: '',

    template: `
      <div class="flex h-full min-h-0 flex-col gap-2">
        <label class="input input-sm flex min-w-0 items-center gap-2 sm:max-w-xs" data-slot="frame:search">
          <i class="ph ph-magnifying-glass text-base-content/40" aria-hidden="true"></i>
          <input type="search" x-model.debounce.150ms="q" data-find-input data-find-noun="research entry" :data-find-count="shown.length"
                 placeholder="Research by word" aria-label="Filter research" class="grow min-w-0 text-base">
        </label>
        <template x-for="f in filters" :key="f.key">
          <div x-show="f.options.length > 1" class="scroll-strip flex flex-none items-center gap-2 overflow-x-auto whitespace-nowrap" data-slot="frame:filters">
            <span class="w-24 flex-none max-sm:hidden text-sm text-base-content/60" x-text="f.label"></span>
            <button class="badge max-sm:h-8 max-sm:px-3 cursor-pointer gap-1 hover:opacity-75" :class="!$data[f.key] ? 'badge-primary' : 'badge-ghost'" @click="setFilter(f.key, '')">All</button>
            <template x-for="o in f.options" :key="o.value">
              <button class="badge max-sm:h-8 max-sm:px-3 cursor-pointer gap-1 hover:opacity-75" :class="$data[f.key] === o.value ? 'badge-primary' : 'badge-ghost'"
                      :data-title-tip="o.full || null" @click="setFilter(f.key, o.value)"><i x-show="o.icon" class="ph" :class="o.icon" aria-hidden="true"></i><span x-text="o.label"></span><span class="font-mono text-xs tabular-nums opacity-60" x-text="o.n"></span></button>
            </template>
          </div>
        </template>
        <p x-show="err" class="flex-none text-sm text-error" role="status" x-text="err"></p>
        <p x-show="!loading && !hasToken()" class="flex-none text-sm text-base-content/60">Showing Web Tools. Sign in to include your other repositories.</p>
        <div x-show="loading && !rows.length" class="flex flex-none items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Reading the declarations</div>
        <p data-shown="empty" x-show="!loading && !rows.length && !err" class="flex-none py-3 text-base text-base-content/60">No research is declared.</p>
        <div x-show="rows.length" class="flex min-h-0 flex-1 flex-col">
          <div x-ref="root" class="max-sm:-mx-4" data-pattern="linked-swiper">
            <div x-ref="list" role="listbox" aria-label="Research entries" data-part="list" class="max-sm:px-4"></div>
            <div x-ref="card" data-part="detail"></div>
          </div>
        </div>
      </div>`,

    init() {
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the FAB sidebar's Data tab and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.ViewDeclarations?.declare?.('research', { model: /* view-model */ {
        shape: 'collection', row: 'One research declaration: a probe, an exploration or a case study.',
        key: 'the repository and write-up path',
        sources: [
          { source: 'mehrlander/web-tools:.web-tools.json', kind: 'file', role: 'base', note: 'Its `research` entries, read at the selected revision' },
          { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'base', note: 'The `research` and `projects` entries of every other estate repository\'s manifest' },
          { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'Read in place of the cached manifest where that repository\'s selected ref is not main' },
          { source: '{repo}:{write-up path}', kind: 'file', role: 'joined', on: 'the write-up path', note: 'On the opened card: the question, method and findings' },
          { source: 'GET /repos/{owner}/{repo}/contents/{write-up folder}', kind: 'endpoint', role: 'joined', on: 'the write-up folder', note: 'On the opened card: the files beside the write-up' },
        ],
      } /* /view-model */ });
      host = this.$el;
      window.mountTemplate(this);
      this.start();
      this.$watch('q', () => this.redraw());
      this.$watch(() => window.__app?.researchItem, (id) => {
        if (!id || id === this.sel || (this.rows.length && !this.rowOf(id))) return;
        if (!this.ids.includes(id)) { this.q = ''; this.kind = ''; this.life = ''; this.repo = ''; this.sel = id; this.redraw(); return; }
        this.sel = id;
        strip?.show(id);
        this.reveal();
      });
      // A sign-in, or the shell rewriting the config cache, reads again.
      this.$watch(() => window.__app?._authState, () => this.load());
      again = () => this.load();
      document.addEventListener('web-tools:configs-refreshed', again);
    },
    destroy() { strip?.destroy(); document.removeEventListener('web-tools:configs-refreshed', again); },
    el(name) { return host?.querySelector('[x-ref="' + name + '"]') || null; },

    hasToken() { return !!window.__app?.hasToken?.(); },
    registry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },

    async start() {
      try {
        if (!window.WorkDeclarations) await window.gh.load('kits/work-declarations.js');
        if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js');
        if (!window.dragSplitter) await window.gh.load('kits/drag-splitter.js');
        if (!window.linkedSwiper) await window.gh.load('kits/linked-swiper.js');
      } catch (e) { this.err = 'Could not load the view: ' + (e?.message || e); this.loading = false; return; }
      await this.load();
    },

    // ── Reading ───────────────────────────────────────────────────────────
    load(force = false) {
      const run = ++runs, W = window.WorkDeclarations;
      this.loading = true;
      const take = (sources) => {
        const hidden = window.__app?.estateHidden || [];
        this.rows = W.research(sources.filter((s) => !hidden.includes(s.repo)))
          .map((r) => ({ ...r, id: r.repo + ':' + r.path, date: dateOf(r.path) }))
          .sort((a, b) => b.date.localeCompare(a.date) || a.label.localeCompare(b.label));
      };
      // What the page or this device holds is listed while the reads are out.
      const draw = (sources) => { if (run === runs && sources.length) { take(sources); this.loading = false; this.redraw(); } };
      return window.GH.job('Research: declarations', 'arrival', async () => {
        try {
          const { sources, errors } = await W.readSources({ hub: HUB, hubRef: refOf(HUB), registry: this.registry(),
            token: window.TOKEN, authed: this.hasToken(), force, selRef: refOf, draw });
          if (run !== runs) return;
          take(sources);
          this.err = errors.join(' ');
        } catch (e) {
          window.__note?.(e, { where: 'alpineComponents/research.js', why: 'The research entries are not as declared now' });
          if (run === runs) this.err = 'Research declarations unavailable: ' + window.GH.why(e);
        } finally { if (run === runs) { this.loading = false; this.redraw(); } }
      });
    },

    // ── The list ──────────────────────────────────────────────────────────
    rowOf(id) { return this.rows.find((r) => r.id === id) || null; },
    get shown() {
      const hit = window.hasWords(this.q);
      return this.rows.filter((r) => this.keep(r) && hit(r.label, r.path, r.repo, r.lifecycle));
    },
    get ids() { return this.shown.map((r) => r.id); },
    // An entry's value for a filter row; an entry with no lifecycle is
    // NONE, the "Not stated" option.
    facet(r, key) { return key === 'life' ? (r.lifecycle || NONE) : r[key]; },
    // Whether an entry passes every filter row but `skip`.
    keep(r, skip) { return ['kind', 'life', 'repo'].every((k) => k === skip || !this[k] || this.facet(r, k) === this[k]); },
    // Each row's counts are over the rows the other filters leave.
    get filters() {
      const left = (key) => this.rows.filter((r) => this.keep(r, key));
      const count = (key, value) => left(key).filter((r) => this.facet(r, key) === value).length;
      const order = window.WorkDeclarations?.LIFECYCLES || [];
      const rank = (v) => v === NONE ? Infinity : order.includes(v) ? order.indexOf(v) : order.length;
      const lives = [...new Set(this.rows.map((r) => this.facet(r, 'life')))]
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      return [
        // An option is any value an entry carries, so a row keeps its options
        // (some at 0) while another row narrows, and does not drop out.
        { key: 'kind', label: 'Kind', options: KINDS.filter((k) => this.rows.some((r) => r.kind === k.value)).map((k) => ({ ...k, n: count('kind', k.value) })) },
        { key: 'life', label: 'Lifecycle', options: lives.map((v) => ({ value: v, label: v === NONE ? 'Not stated' : v, n: count('life', v) })) },
        { key: 'repo', label: 'Repository', options: [...new Set(this.rows.map((r) => r.repo))].map((repo) => ({ value: repo,
          label: repo.split('/').pop(), full: repo, n: count('repo', repo) })) },
      ];
    },
    setFilter(key, value) { this[key] = value; this.redraw(); },

    redraw() {
      if (this.loading && !this.rows.length) return;
      const ids = this.ids, named = window.__app?.researchItem || '';
      this.sel = ids.includes(named) ? named : ids.includes(this.sel) ? this.sel : ids[0] || '';
      this.$nextTick(() => {
        if (!this.el('list')) return;
        this.el('list').innerHTML = this.shown.map((r) => this.rowHtml(r)).join('')
          || '<p class="px-3 py-6 text-base text-base-content/60">No research matches.</p>';
        if (!strip) this.mount();
        else strip.mount();
        this.reveal();
      });
    },
    reveal() {
      const run = () => { if (this.el('list') && this.sel) window.linkedSwiper?.mark(this.el('list'), 'research', this.sel); };
      requestAnimationFrame(() => requestAnimationFrame(run));
      setTimeout(run, 400);
    },
    // The kind's icon and the label on up to two lines; then the date, the
    // lifecycle, the repository, the project and the folder, where the folder
    // is not the usual dated one, which would only say the date again.
    rowHtml(r) {
      const k = kindOf(r.kind), folder = /^research\/\d{4}-\d{2}-\d{2}/.test(r.path) ? '' : r.path.replace(/\/?README\.md$/i, '');
      const life = r.lifecycle ? `<span class="badge badge-ghost badge-sm flex-none" data-part="meta">${esc(r.lifecycle)}</span>` : '';
      const date = r.date ? `<span class="flex-none font-mono text-xs tabular-nums text-base-content/60" data-part="meta">${esc(r.date)}</span>` : '';
      const proj = r.project ? `<span aria-hidden="true">·</span><span class="flex-none text-base-content/70">${esc(r.project.label)}</span>` : '';
      return `<div data-research="${esc(r.id)}" tabindex="-1" data-part="item"`
        + ` class="cursor-pointer border-b border-base-200 px-3 py-1.5 hover:bg-base-200/60 aria-selected:bg-primary/10">`
        + `<div class="flex items-start gap-2.5"><i class="ph ${k.icon} mt-0.5 flex-none text-lg text-base-content/50" data-title-tip="${esc(k.label)}" aria-label="${esc(k.label)}"></i>`
        + `<span class="line-clamp-2 min-w-0 text-base font-medium" data-part="title">${esc(r.label)}</span></div>`
        + `<div class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 pl-[1.875rem] text-sm text-base-content/60" data-part="summary">`
        + `${date}${life}<span class="flex-none">${esc(r.repo.split('/').pop())}</span>${proj}`
        + (folder ? `<span class="min-w-28 grow basis-0 truncate font-mono text-xs" data-title-tip="${esc(r.path)}"><span aria-hidden="true">· </span>${esc(folder)}</span>` : '') + '</div></div>';
    },

    // ── The cards ─────────────────────────────────────────────────────────
    mount() {
      strip = window.linkedSwiper.attach({
        root: this.el('root'), list: this.el('list'), detail: this.el('card'), key: 'research',
        ids: () => this.ids, sel: () => this.sel,
        noun: 'research entry', dragSplitter: 'research-list', listMax: 'max-h-[36dvh]', slim: true,
        wide: 'grid-cols-[minmax(0,400px)_minmax(0,1fr)]',
        slidePad: 'px-3.5 pt-2 pb-3 max-sm:px-3',
        head: ({ i, n, tight }) => this.headHtml(this.ids[i], i, n, tight),
        body: (id, el) => { this.fill(id, el); },
        release: (i, el) => { el.replaceChildren(); },
        empty: '<p class="py-12 text-center text-base text-base-content/60">No research matches.</p>',
        onPick: (id) => {
          this.sel = id;
          window.__app?.setResearchItem?.(id);
        },
      });
    },
    headHtml(id, i, n, tight) {
      const r = this.rowOf(id), k = kindOf(r?.kind);
      const G = window.RepoAddress.github, link = (href, icon, tip) => `<a href="${esc(href)}" target="_blank" rel="noopener" class="btn btn-ghost btn-xs btn-square flex-none hover:text-primary" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}"><i class="ph ${icon} text-lg"></i></a>`;
      const links = r ? link(this.pageHref(r), 'ph-arrow-square-out', 'Open this record on its own page')
        + link(/README\.md$/i.test(r.path) ? G.tree(r.repo, r.ref || 'main', r.path.replace(/\/?README\.md$/i, '')) : G.blob(r.repo, r.ref || 'main', r.path), 'ph-github-logo', 'This write-up on GitHub') : '';
      return `<i class="ph ${k.icon} mr-2 flex-none text-lg text-base-content/60" aria-hidden="true"></i>`
        + window.linkedSwiper.head({ title: r?.label || id }, i, n, 'research entry', { tight, slim: true, wrap: true, beside: links });
    },
    // A card is the entry's record, read at its repository's selected ref.
    fill(id, el) {
      const r = this.rowOf(id);
      el.replaceChildren();
      if (!r) return;
      const slot = document.createElement('div');
      slot.className = 'min-w-0';
      slot.__probeOpts = { src: this.src(r), decl: r, inView: true };
      slot.setAttribute('x-data', 'probeRecord($el.__probeOpts)');
      el.append(slot);
      window.Alpine.initTree(slot);
    },
    src(r) { return r.repo + (r.ref && r.ref !== 'main' ? '@' + r.ref : '') + ':' + r.path; },
    // The record's own page, at the version this view runs at, as the Map's
    // Probes tab reaches it.
    pageHref(r) { return window.RepoAddress.ownPage('probe.html', '#src=' + encodeURIComponent(this.src(r))); },
    };
  }));
})();
