// gallery.js: a repository's pages as cards, each with its screenshot, its live page or
// its source. web-tools' own come from its catalog, pages/pages.csv, and any other
// repository's from the `pages` its .web-tools.json declares, drawn through toss-render.
//
//   x-data="gallery()"                   the Pages view: folder chips and a filter over the cards
//   x-data="gallery({ framed: false })"  a repository's Pages tab: the cards alone
//
// A card opens on the screenshot the private registry keeps of its page
// (kits/page-thumbs.js), where a token can read it.
document.addEventListener('alpine:init', () => {
  const WHERE = 'alpineComponents/gallery.js', DEFAULT_REPO = 'mehrlander/web-tools';
  // The app sits beside pages/, so the catalog's addresses are taken from there.
  const REBASE = '../pages/';
  // data-pattern and data-part name a Card grid's parts (data/ui-units/codebook.md);
  // nothing at runtime reads them.
  // A column alone, a phone's, draws a card as a row, a small screenshot beside
  // the name and controls, and full width once its live page or source is open.
  const CARDS = `<div data-pattern="card-grid" data-part="list">
        <template x-for="g in filteredGroups" :key="g.label">
          <section class="mb-10">
            <h2 x-show="g.label" class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-3 flex items-center gap-2" data-part="group">
              <i class="ph ph-folder"></i><span x-text="g.label"></span>
              <span class="badge badge-ghost badge-sm" x-text="g.items.length" data-part="meta"></span>
            </h2>
            <div class="grid gap-4 @max-xl:gap-2 @xl:grid-cols-2 @3xl:grid-cols-3">
              <template x-for="p in g.items" :key="p.href">
                <div class="card bg-base-100 border border-base-300 shadow-sm overflow-hidden" :class="p.view==='shot' && '@max-xl:flex-row'" data-part="item">

              <div class="relative bg-base-200/40 border-b border-base-300 aspect-[16/10] overflow-hidden" :class="p.view==='shot' && '@max-xl:aspect-auto @max-xl:w-28 @max-xl:shrink-0 @max-xl:border-b-0 @max-xl:border-r'" data-part="body">
                <a :href="p.href" x-show="p.view==='shot'" class="block w-full h-full @max-xl:absolute @max-xl:inset-0">
                  <!-- No src until there is one: an empty one is an error to a browser,
                       which would say that a screenshot still on its way had failed. -->
                  <img :src="p.thumb || null" :alt="p.label" loading="lazy"
                       class="w-full h-full object-cover object-top"
                       @error="p.shotMissing = true; p.shotWhy = 'failed'" x-show="!p.shotMissing">
                  <div x-show="p.shotMissing"
                       class="w-full h-full flex items-center justify-center text-base-content/30 text-base @max-xl:text-sm gap-1">
                    <i class="ph" :class="SHOT_FACE[p.shotWhy][0]"></i><span x-text="SHOT_FACE[p.shotWhy][1]"></span>
                  </div>
                </a>
                <template x-if="p.view==='live'">
                  <iframe :src="p.live" loading="lazy"
                          sandbox="allow-scripts allow-same-origin allow-popups"
                          class="w-full h-full bg-base-100"></iframe>
                </template>
                <pre x-show="p.view==='html'"
                     class="w-full h-full overflow-auto m-0 p-2 text-base leading-snug bg-base-100"
                     x-text="p.source"></pre>

              </div>

              <!-- Tinted, so the footer reads as the card's own rather
                   than as page under the shot. -->
              <div class="card-body p-3 gap-1 bg-base-200/60 min-w-0 @max-xl:p-2">
                <div class="flex items-baseline gap-2 min-w-0">
                  <a :href="p.href" class="font-semibold text-base hover:text-primary transition-colors truncate"
                     x-text="cardName(p)" :data-title-tip="cardName(p)" data-part="title"></a>
                  <span x-show="cardFile(p)" class="font-mono text-sm text-base-content/50 truncate shrink-[4] min-w-16"
                        x-text="cardFile(p)" :data-title-tip="cardFile(p)" data-part="meta"></span>
                </div>
                <p x-show="p.note" class="text-base text-base-content/60" :class="p.view==='shot' && '@max-xl:line-clamp-2'" x-text="p.note" data-part="summary"></p>
                <div class="flex items-center gap-1 mt-auto pt-1" data-part="actions">
                  <template x-for="[v, icon, tip] in CARD_FACES" :key="v">
                    <button class="btn btn-sm btn-square text-base" :data-title-tip="tip" :aria-label="tip" :aria-pressed="p.view===v"
                            :class="p.view!==v ? 'btn-ghost text-base-content/50' : (v===p.home ? 'btn-active' : 'btn-primary')"
                            @click="show(p, v)"><i class="ph" :class="icon"></i></button>
                  </template>
                  <span class="grow"></span>
                  <button @click="inspect(p)" data-title-tip="Open in Files" aria-label="Open in Files"
                          class="btn btn-sm btn-square btn-ghost text-base text-base-content/50 hover:text-primary">
                    <i class="ph ph-arrow-right"></i></button>
                  <a :href="p.code" target="_blank" data-title-tip="Source on GitHub" aria-label="Source on GitHub"
                     class="btn btn-sm btn-square btn-ghost text-base text-base-content/50 hover:text-primary">
                    <i class="ph ph-github-logo"></i></a>
                </div>
              </div>

                </div>
              </template>
            </div>
          </section>
        </template>
      </div>`;
  const FRAMED = `
      <div x-show="!loaded && !err" class="flex justify-center py-20">
        <span class="loading loading-dots loading-md opacity-30"></span>
      </div>
      <p x-show="err" class="text-error text-base" x-text="err"></p>
      <template x-if="loaded">
      <div>
        <div class="flex items-center gap-3 mb-8">
          <!-- One line that scrolls sideways on a phone, wrapping above it. -->
          <div class="flex grow min-w-0 items-center gap-1.5 sm:flex-wrap max-sm:overflow-x-auto no-scrollbar scroll-strip"
               data-slot="frame:count-chips">
          <template x-for="c in chips" :key="c.key">
            <button class="btn font-mono shrink-0"
                    :class="filter===c.key ? 'btn-primary' : 'btn-ghost text-base-content/60'"
                    @click="filter=c.key">
              <span><span class="opacity-80 font-normal" x-text="c.pre"></span><span x-text="c.seg"></span></span>
              <span class="opacity-80 font-normal" x-text="c.count"></span>
            </button>
          </template>
          </div>
          <label class="input input-bordered flex shrink-0 items-center gap-1.5 w-48" data-slot="frame:search">
            <i class="ph ph-magnifying-glass opacity-50"></i>
            <!-- data-find-input: the Pages view's own filter, so a bare
                 keystroke narrows this list instead of opening the
                 sidebar finder (wireAppTypeahead). -->
            <input type="search" x-model.debounce="q" placeholder="Pages by name, title or note" data-find-input data-find-noun="page" :data-find-count="filteredGroups.reduce((n, g) => n + g.items.length, 0)" class="grow min-w-0">
          </label>
        </div>

        <p x-show="!filteredGroups.length" class="text-base-content/40 text-base">
          No pages match<span x-show="q"> “<span x-text="q"></span>”</span> here.
          <button x-show="elsewhere" class="link link-primary" @click="filter='all'" x-text="elsewhere + ' in other folders'"></button>
        </p>

        ${CARDS}
      </div>
      </template>`;
  const PLAIN = `
      <div x-show="!loaded && !err" class="flex justify-center py-20">
        <span class="loading loading-dots loading-md opacity-30"></span>
      </div>
      <p x-show="err" class="text-error text-base py-8" x-text="err"></p>
      <p x-show="loaded && !filteredGroups.length" class="text-base-content/40 italic text-base py-8">
        No pages found in this repository.
      </p>
      ${CARDS}`;

  Alpine.data('gallery', ({ framed = true } = {}) => ({
    description: "A repository's pages as cards, each with its screenshot, its live page or its source: the hub's catalog, or the pages a manifest declares",
    template: framed ? FRAMED : PLAIN,
    loaded: false,
    err: '',
    _loadKey: null,
    filter: framed ? 'main' : 'all',
    q: '',
    groups: [],

    // What the catalog is made from: the hub's is one file, and another
    // repository's is its declared pages, once its manifest has been read.
    subject(){
      const s = Alpine.store('browser'), repo = s.repo || DEFAULT_REPO;
      return repo === DEFAULT_REPO ? repo : JSON.stringify([repo, s.ref, window.__app.configAt === repo + '@' + s.ref && (s.config?.pages || [])]);
    },
    async init(){
      window.mountTemplate(this);
      this.$watch(() => this.subject(), () => this.load());
      if (framed) this.declare();
      await this.load();
      if (!framed) return;
      const p = new URLSearchParams(location.search);
      const f = p.get('filter');
      if (f && (f === 'all' || this.groups.some(g => g.top === f))) this.filter = f;
      this.q = p.get('q') || '';
      this.$watch(() => window.__app.view === 'pages' && this.filter + '\n' + this.q, (shown) => { if (shown) this.syncUrl(); });
    },

    async load(){
      const s = Alpine.store('browser'), repo = s.repo || DEFAULT_REPO, key = this.subject();
      if (this._loadKey === key) return;
      this._loadKey = key;
      this.loaded = false; this.err = '';
      if (repo === DEFAULT_REPO){
        let rows;
        try {
          rows = await window.GH.job('Pages: the catalog', 'arrival', async () => {
            const r = await fetch('../pages/pages.csv');
            if (!r.ok) throw new Error('pages.csv answered ' + r.status);
            return window.Csv.rows(await r.text());
          });
        } catch (e) {
          window.__note?.(e, { where: WHERE, why: 'The Pages view lists nothing' });
          if (this._loadKey === key) { this._loadKey = null; this.err = 'The page catalog did not read: ' + (e?.message || e); }
          return;
        }
        if (this._loadKey !== key) return;   // another repository is open now
        const byGroup = new Map();
        for (const p of rows){
          const g = byGroup.get(p.group) ?? { label: p.group, top: p.top, items: [] };
          byGroup.set(p.group, g);
          g.items.push({ ...p, href: REBASE + p.href, thumb: '', shot: p.thumb, live: REBASE + p.href + '?use=main',
            repo, path: null, view: 'shot', home: 'shot', source: '', shotMissing: true, shotWhy: 'loading' });
        }
        this.groups = [...byGroup.values()];
        this.loadThumbs(this.groups.flatMap(g => g.items));
      } else {
        this.err = window.__app.configErr;
        if (this.err || window.__app.configAt !== repo + '@' + s.ref) { this.groups = []; return; }   // not read, or still being read
        // Another repository's: one group of its declared `pages`. An entry may name a
        // page in another (owner/repo[@ref]:path).
        // By `order`, 0 where there is none, then by the entry's place in the list,
        // which its author chose; not by label, as app views collected from many lists
        // are.
        const entries = (Array.isArray(s.config?.pages) ? s.config.pages : []).filter(p => p && p.path)
          .map((p, idx) => ({ p, idx }))
          .sort((a, b) => (
            (Number.isFinite(a.p.order) ? a.p.order : 0) -
            (Number.isFinite(b.p.order) ? b.p.order : 0)
          ) || (a.idx - b.idx))
          .map(x => x.p);
        // One page can be several cards, each with its `query`. One that is a project's
        // landing is a whole app and never opens live (projectPages says why).
        const landings = new Set((window.__app?.repoProjects(repo) || [])
          .filter(pr => pr.landing).map(pr => {
            const t = window.RepoAddress.from(pr.landing, repo, '');
            return t.repo + ':' + t.path;
          }));
        const items = entries.map(p => {
          const t = window.RepoAddress.declared(p, s), app = landings.has(t.repo + ':' + t.path);
          return {
            href: t.url, live: t.url, thumb: '',
            label: p.title || t.path.split('/').pop(),
            title: p.title || '', note: p.note || '',
            code: t.code, repo: t.repo, ref: t.ref, path: t.path, query: t.query,
            view: app ? 'shot' : 'live', home: app ? 'shot' : 'live', source: '', shotMissing: app, shotWhy: 'loading',
          };
        });
        // Assigned first, so the thumbs land through the reactive copy.
        this.groups = [{ label: '', top: 'main', items }];
        this.loadThumbs(this.groups[0].items);
      }
      this.loaded = true;
    },

    // Each card's cached screenshot (kits/page-thumbs.js), which it opens on where there is one,
    // unless the reader has picked a face. Read with the token as a data URL, since an
    // <img src> cannot carry one.
    async loadThumbs(items){
      const shell = window.__app;
      if (!shell?.hasToken?.() || !window.GH) { for (const it of items) it.shotWhy = 'token'; return; }
      // Read once this gallery is on screen (PageThumbs.whenShown), and through
      // the shared cache: one tree read, then only the images not yet stored.
      window.PageThumbs.whenShown(this.$el, () => window.GH.job('Page screenshots', 'arrival', () => Promise.all(items.map(async it => {
        try {
          const url = await window.PageThumbs.src(it.shot || window.PageThumbs.pathOf(it.repo, it.path, it.query));
          if (!url) { it.shotWhy = 'none'; return; }
          it.thumb = url; it.home = 'shot'; it.shotMissing = false;
          if (!it.picked) it.view = 'shot';
        } catch (e) { it.shotWhy = 'failed'; window.__note?.(e, { where: WHERE, why: 'A page card has no screenshot' }); }
      }))));
    },

    syncUrl(){
      const p = new URLSearchParams(location.search);
      if (this.filter === 'main') p.delete('filter'); else p.set('filter', this.filter);
      if (this.q.trim()) p.set('q', this.q.trim()); else p.delete('q');
      window.UrlParams.restamp(p);
    },

    get chips(){
      const tops = [...new Set(this.groups.map(g => g.top))].filter(t => t !== 'main');
      const outside = t => t === 'kit-demos' || t === 'skill-demos';
      tops.sort((a, b) => outside(a) - outside(b) || a.localeCompare(b));
      const countTop = t => this.groups.filter(g => g.top === t).reduce((n, g) => n + g.items.length, 0);
      const all = this.groups.reduce((n, g) => n + g.items.length, 0);
      const path = t => t === 'kit-demos' ? ['lib/', 'kits/demos/']
        : t === 'skill-demos' ? ['skills/', '*/demo.html'] : ['pages/', t + '/'];
      return [
        { key: 'all',  pre: '', seg: 'All',    count: all },
        // The pages directly in the folder, so named by what it matches:
        // pages/ alone reads as the parent of the folders after it.
        { key: 'main', pre: 'pages/', seg: '*.html', count: countTop('main') },
        ...tops.map(t => ({ key: t, pre: path(t)[0], seg: path(t)[1], count: countTop(t) })),
      ];
    },
    get visibleGroups(){
      if (this.filter === 'all') return this.groups.filter(g => g.items.length);
      return this.groups.filter(g => g.top === this.filter && g.items.length);
    },
    // How many pages of any folder the search finds, for when the one selected has none.
    get elsewhere(){
      const hit = window.hasWords(this.q);
      return this.filter === 'all' ? 0 : this.groups.reduce((n, g) => n + g.items.filter(p => hit(p.label, p.title, p.note)).length, 0);
    },
    get filteredGroups(){
      const hit = window.hasWords(this.q);
      return this.visibleGroups
        .map(g => ({ ...g, items: g.items.filter(p => hit(p.label, p.title, p.note)) }))
        .filter(g => g.items.length);
    },
    CARD_FACES: [['shot', 'ph-image', 'Screenshot'], ['live', 'ph-play', 'Live preview'], ['html', 'ph-code', 'HTML source']],
    get SHOT_FACE(){ return window.PageThumbs.FACE; },
    // A card is named by what the page calls itself. Its file name stands
    // beside that only where the two say different things.
    cardName(p){ return p.title || p.label; },
    cardFile(p){
      const file = String(p.path || p.href || '').split(/[?#]/)[0].split('/').pop().replace(/\.html$/, '');
      const flat = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '');
      return flat(file) === flat(this.cardName(p)) ? '' : file;
    },
    async show(p, v){
      p.view = v; p.picked = true;
      if (v !== 'html' || p.sourceRead) return;
      p.source = 'Loading…';
      try {
        p.source = await window.GH.job('Page source', 'tap', async () => {
          // A declared page through the client, with the token; the hub's own from
          // this site.
          if (p.path) {
            const s = Alpine.store('browser');
            const g = (p.repo === s.repo && (!p.ref || p.ref === s.ref))
              ? s.gh : new window.GH({ token: window.TOKEN, repo: p.repo, ...(p.ref ? { ref: p.ref } : {}) });
            return (await g.get(p.path)).text;
          }
          const r = await fetch(p.href);
          if (!r.ok) throw new Error('the page answered ' + r.status);
          return r.text();
        });
        p.sourceRead = true;
      } catch (e) { p.source = '// The source did not read: ' + (e?.message || e); }   // asked again at the next tap
    },
    // Open a card's source in Files. The hub's cards name their file by its
    // address on GitHub alone, which is right for a demo kept outside pages/.
    async inspect(p){
      const path = p.path || p.code?.split('/blob/main/')[1];
      if (!path) return;
      await window.__app.ensureBrowser(p.repo);
      await window.__app.openFile(path);
    },

    // The view's data model (kits/view-declarations.js): what one row is and what the
    // rows are built from. node/test/view-models.test.mjs holds it to the code.
    declare(){
      window.ViewDeclarations?.declare?.('pages', { model: /* view-model */ {
        shape: 'collection', row: 'One page in a repository\'s page catalog.',
        key: 'the page address (href): the page path for the hub; the target repository, ref, path and query for any other repository',
        sources: [
          { source: 'mehrlander/web-tools:pages/pages.csv', kind: 'file', role: 'base', note: 'when the repository in view is the hub; fetched from the deployed site as ../pages/pages.csv, not through the GitHub API' },
          { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'its pages entries, when the repository in view is not the hub' },
          { source: 'GET /repos/mehrlander/web-tools-private/git/trees/main:thumbs?recursive=1', kind: 'endpoint', role: 'joined', on: 'the thumbs/ path: the thumb column for the hub, else built from target repository, path and query', note: 'gives the blob sha of each cached screenshot; read only with a token' },
          { source: 'GET /repos/mehrlander/web-tools-private/git/blobs/{sha}', kind: 'endpoint', role: 'joined', on: 'the blob sha of the thumbs/ path', cache: 'indexedDB:web-tools-thumbs/png', note: 'the screenshot bytes' },
          { source: '{target repo}:{page path}', kind: 'file', role: 'joined', on: 'the target repository, ref and path', note: 'the page drawn live on its card when it has no cached screenshot and is not a project landing; repositories other than the hub' },
        ],
      } /* /view-model */ });
    },
  }));
});
