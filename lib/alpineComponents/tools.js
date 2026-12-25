document.addEventListener('alpine:init', function() {
  Alpine.data('tools', function() {
    // The Tools view: every page the estate declares, as a list beside a live
    // preview of the selected one, so a page can be seen without leaving the
    // app.
    //
    // THE LIST. Each page any repo's .web-tools.json declares under `pages`,
    // read from the shell's config cache (window.__app.estateConfigs, already
    // loaded for the sidebar, so no extra fetch), grouped by repo in the
    // sidebar's order, under a one-line row of repo pills with counts. Hidden
    // repos stay out. The cache is token-gated, so without a token the list
    // holds only the hub's utilities below.
    //
    // THE HUB'S UTILITIES. docs/tools.csv names a handful of hub pages (the
    // text-diff tool, the transform round-trip, and so on) and the icon each
    // gets. It is a CROSSWALK over the page gallery: the page's title and
    // description are joined from pages/pages.csv at load, never copied
    // (node/test/properties-registry.test.mjs gates that, and that every row
    // still resolves to a page). Those rows join the hub's group in the list;
    // they used to fill a card gallery of their own.
    //
    // THE PREVIEW. The selected page renders in a frame at the address the
    // shell would give it as an app view (shell.appViewAddress), so a private
    // page renders through toss-render with the reader's token. A full app,
    // which brings its own shell, previews at its own address. Up and Down in
    // the list move the selection.
    //
    // THE KIND. A page declaration may carry `kind` (docs/manifest-fields.csv,
    // pages[].kind), one of KINDS: domain, a repo's own subject (the budget);
    // operational, how the system works (maps, dashboards, reports); tool, a
    // utility (the diff tool). A page that declares none gets one by
    // inferKind and shows it as inferred. The three values are proposed and
    // the owner's to trim (inquiry top-level-views in web-tools-private).
    //
    // THE SCHEMES. Question 1 of that inquiry asks whether the three are the
    // right values, so two alternatives sit beside them, picked by the Scheme
    // row or ?kinds=: two folds operational and tool into system against the
    // subject; four splits reference (glossaries, guides, explainers) out of
    // the other two. Each is read off the three-kind value and the page's
    // words, so a declaration in any scheme still lands. The Inferred chip
    // narrows the list to pages that declare no kind, the ones a declaration
    // would settle.
    //
    // "Find undeclared" reads one recursive tree per listed repo and lists the
    // .html files no manifest names (the hub's gallery, pages/pages.csv, counts
    // as declared for the hub), so they can be declared or retired. It runs on
    // a tap, not at load: a tree per repo is too much for every visit.
    const HUB = 'mehrlander/web-tools';
    const MANIFEST = 'docs/tools.csv';
    // Paths that hold HTML but are not pages a reader opens.
    const NOT_PAGES = /(^|\/)(node_modules|dist|thumbs|fixtures|test|tests|vendor)\//;
    const KINDS = [
      { k: 'domain', n: 'Domain', i: 'ph-globe-hemisphere-west', tip: "A repository's own subject, such as the budget" },
      { k: 'operational', n: 'Operational', i: 'ph-gauge', tip: 'How the system works: maps, dashboards, reports' },
      { k: 'tool', n: 'Tool', i: 'ph-wrench', tip: 'A utility, such as the diff tool' },
    ];
    const SCHEMES = {
      three: { n: 'Three', kinds: KINDS },
      two: { n: 'Two', kinds: [
        { k: 'subject', n: 'Subject', i: 'ph-globe-hemisphere-west', tip: "A repository's own subject: what a domain page shows" },
        { k: 'system', n: 'System', i: 'ph-gear-six', tip: 'The estate itself: operational pages and tools together' },
      ] },
      four: { n: 'Four', kinds: [...KINDS, { k: 'reference', n: 'Reference', i: 'ph-book-open-text', tip: 'A page read to learn a term or a rule: glossaries, guides, explainers' }] },
    };
    const REFERENCE_WORDS = /\b(glossary|guide|reference|explainer|primer|handbook|manual|policy|policies|conventions|readme|about|terms|vocabular)/i;
    const schemeOf = (k) => SCHEMES[k] ? k : 'three';
    // A row's kind in a scheme, from its three-kind value and its words.
    const kindIn = (scheme, r) => {
      if (scheme === 'two') return r.kind === 'domain' || r.kind === 'subject' ? 'subject' : 'system';
      if (scheme === 'four') return r.kind === 'reference' || (r.kind !== 'tool' && REFERENCE_WORDS.test(r.words)) ? 'reference'
        : ({ subject: 'domain', system: 'operational' })[r.kind] || r.kind;
      return ({ subject: 'domain', system: 'operational', reference: 'operational' })[r.kind] || r.kind;
    };
    // The estate's own repositories: a page there with no declared kind is
    // about the system unless its name says it is a utility.
    const SYSTEM_REPOS = /^mehrlander\/(web-tools|web-tools-private|home)$/;
    const TOOL_WORDS = /\b(diff|tool|transform|convert|compress|shorter|render|viewer|editor|picker|generator|helper|playground|clipboard)/i;
    const OPS_WORDS = /\b(map|atlas|dashboard|report|board|status|growth|session|program|monitor|audit|approve|compaction|entit|inventory|census|activity)/i;
    // The kind a page gets when it declares none: a hub utility listed in
    // docs/tools.csv is a tool; otherwise its title and path are read for a
    // utility's or a report's words, and a page in a subject repository that
    // matches neither is that repository's domain.
    const inferKind = (repo, path, title, listed) => {
      if (listed) return 'tool';
      const words = (title || '') + ' ' + path;
      if (TOOL_WORDS.test(words)) return 'tool';
      if (OPS_WORDS.test(words) || SYSTEM_REPOS.test(repo)) return 'operational';
      return 'domain';
    };

    // The view's reads run as jobs (gh-boot.js, the job
    // ledger), so the Traffic page can say which calls they made and why.
    const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
    const WHERE = 'alpineComponents/tools.js';
    // What the hub's two files gave, null for one that could not be read.
    let utilities = null, catalog = null;
    return {
      description: 'Content view (?view=content): every page the estate\'s manifests declare, plus the hub utilities named in docs/tools.csv, grouped by repo in a list beside a live preview of the selected page, filtered by kind (domain, operational, tool; declared or inferred); an on-demand scan lists undeclared pages.',
      KINDS,
      SCHEMES,
      get schemeKinds(){ return SCHEMES[this.scheme].kinds; },
      kindOf(r){ return kindIn(this.scheme, r); },
      setScheme(k){
        this.scheme = schemeOf(k); this.kind = '';
        try {
          const u = new URL(location.href);
          if (this.scheme === 'three') u.searchParams.delete('kinds'); else u.searchParams.set('kinds', this.scheme);
          history.replaceState(history.state, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
        } catch {}
      },

      template: `
        <div class="h-full min-h-0 flex flex-col gap-2" data-pattern="list-detail">
          <div class="flex items-center gap-2">
            <span class="badge badge-ghost badge-sm font-mono tabular-nums" x-text="declaredCount"></span>
            <input type="search" x-model="q" placeholder="Pages by title, note or repo"
                   class="input input-sm input-bordered grow max-w-xs">
            <div class="grow"></div>
            <button class="btn btn-xs btn-ghost border border-base-300 font-normal" @click="scanUndeclared()" :disabled="!!scanning">
              <i class="ph ph-file-dashed"></i>
              <span x-text="scanning ? 'Scanning ' + scanning : (scanned ? undeclaredTotal + ' undeclared' : 'Find undeclared')"></span>
              <span data-unscanned :class="unscanned ? '' : 'hidden'" :data-title-tip="unscanned?.tip"><i class="ph ph-warning text-warning mr-1"></i><span x-text="unscanned?.text"></span></span>
            </button>
          </div>
          <div class="flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]" data-part="kinds" data-at="content-kinds">
            <span class="text-xs text-base-content/50 mr-1 w-8">Kind</span>
            <button class="btn btn-xs rounded-full font-normal" :class="!kind ? 'btn-primary' : 'btn-ghost border-base-300'"
                    @click="kind = ''">All <span class="font-mono opacity-60" x-text="kindCount()"></span></button>
            <template x-for="k in schemeKinds" :key="k.k">
              <button class="btn btn-xs rounded-full font-normal gap-1" :class="kind === k.k ? 'btn-primary' : 'btn-ghost border-base-300'"
                      :data-title-tip="k.tip" @click="kind = kind === k.k ? '' : k.k" :data-kind="k.k">
                <i class="ph" :class="k.i"></i><span x-text="k.n"></span>
                <span class="font-mono opacity-60" x-text="kindCount(k.k)"></span>
              </button>
            </template>
            <span class="mx-1 h-4 w-px shrink-0 bg-base-300"></span>
            <button class="btn btn-xs rounded-full font-normal gap-1 italic" :class="onlyInferred ? 'btn-primary' : 'btn-ghost border-base-300'"
                    data-title-tip="Only pages that declare no kind (pages[].kind), whose kind is inferred" @click="onlyInferred = !onlyInferred" data-at="content-inferred">
              Inferred <span class="font-mono opacity-60 not-italic" x-text="inferredCount"></span></button>
          </div>
          <div class="flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]" data-part="schemes" data-at="content-schemes">
            <span class="text-xs text-base-content/50 mr-1 w-8" data-title-tip="Which set of kinds sorts the list (?kinds=): inquiry top-level-views, question 1">Set</span>
            <template x-for="[k, sc] in Object.entries(SCHEMES)" :key="k">
              <button class="btn btn-xs rounded-full font-normal gap-1" :class="scheme === k ? 'btn-primary' : 'btn-ghost border-base-300'"
                      @click="setScheme(k)" :data-scheme="k" :data-title-tip="sc.kinds.map(x => x.n).join(', ')">
                <span x-text="sc.n"></span><span class="opacity-60" x-text="sc.kinds.length + ' kinds'"></span></button>
            </template>
          </div>
          <div class="flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]" data-part="filters">
            <span class="text-xs text-base-content/50 mr-1 w-8">Repo</span>
            <button class="btn btn-xs rounded-full font-normal" :class="!pageRepo ? 'btn-primary' : 'btn-ghost border-base-300'"
                    @click="pageRepo = ''">All <span class="font-mono opacity-60" x-text="declaredCount"></span></button>
            <template x-for="g in groups" :key="g.repo">
              <button class="btn btn-xs rounded-full font-normal gap-1" :class="pageRepo === g.repo ? 'btn-primary' : 'btn-ghost border-base-300'"
                      @click="pageRepo = pageRepo === g.repo ? '' : g.repo">
                <i class="ph" :class="g.icon"></i><span x-text="g.short"></span>
                <span class="font-mono opacity-60" x-text="g.declared"></span>
              </button>
            </template>
          </div>

          <div x-show="loading" class="flex justify-center py-12"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div data-content-unread class="text-base" :class="unread ? '' : 'hidden'"><i class="ph ph-warning text-warning mr-1"></i><span x-text="unread"></span></div>

          <div x-show="!loading" class="flex-1 min-h-0 grid gap-3 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] @3xl:grid-rows-1 @3xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <div class="min-h-0 overflow-y-auto border border-base-300 rounded-box outline-none" tabindex="0"
                 @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" data-part="list">
              <template x-for="g in shownGroups" :key="g.repo">
                <div>
                  <div class="sticky top-0 z-10 bg-base-200 flex items-center gap-1.5 px-2 py-1 text-sm font-semibold">
                    <i class="ph text-base-content/60" :class="g.icon"></i><span x-text="g.short"></span>
                    <span class="font-mono text-xs text-base-content/50" x-text="g.rows.length"></span>
                  </div>
                  <template x-for="r in g.rows" :key="r.key">
                    <button type="button" class="w-full flex items-center gap-2 px-2 py-0.5 text-left min-w-0"
                            :class="sel === r.key ? 'bg-primary/10 text-primary' : 'hover:bg-base-200'"
                            :data-key="r.key" @click="select(r.key)" data-part="item">
                      <i class="ph shrink-0" :class="r.undeclared ? 'ph-file-dashed text-base-content/40' : r.icon + ' text-base-content/50'"></i>
                      <span class="truncate" :class="r.undeclared && 'font-mono text-sm text-base-content/60'" x-text="r.title"></span>
                      <span x-show="!r.undeclared" class="ml-auto shrink-0 text-xs text-base-content/40" :class="r.kindInferred && 'italic'"
                            :data-title-tip="r.kindInferred ? 'Inferred; the page declares no kind' : 'Declared in the manifest'" x-text="kindOf(r)"></span>
                    </button>
                  </template>
                </div>
              </template>
              <div x-show="!shownGroups.length" class="p-3 text-base-content/50">No page matches.</div>
            </div>

            <div class="min-h-0 flex flex-col border border-base-300 rounded-box overflow-hidden" data-part="detail">
              <template x-if="current">
                <div class="flex flex-col h-full min-h-0">
                  <div class="px-3 py-2 border-b border-base-300 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span class="font-semibold inline-flex items-center gap-1.5">
                      <i class="ph text-base-content/60" :class="current.undeclared ? 'ph-file-dashed' : current.icon"></i>
                      <span x-text="current.title"></span>
                    </span>
                    <span x-show="!current.undeclared" class="badge badge-sm badge-ghost gap-1" :class="current.kindInferred && 'italic'" data-at="content-kind"
                          :data-title-tip="current.kindInferred ? 'Inferred; the page declares no kind (pages[].kind)' : 'Declared in the manifest (pages[].kind)'"
                          x-text="kindOf(current) + (current.kindInferred ? ', inferred' : '')"></span>
                    <a :href="current.sourceUrl" target="_blank" rel="noopener"
                       class="font-mono text-xs text-base-content/50 hover:text-primary truncate"
                       x-text="current.repo + ':' + current.path"></a>
                    <div class="grow"></div>
                    <a :href="current.appHref" class="btn btn-xs btn-primary font-normal"><i class="ph ph-app-window"></i>Open in app</a>
                    <a :href="current.ownUrl" target="_blank" rel="noopener" class="btn btn-xs btn-ghost border-base-300 font-normal"><i class="ph ph-arrow-square-out"></i>Own address</a>
                    <p x-show="current.note" class="hidden @3xl:block basis-full text-sm text-base-content/70" x-text="current.note"></p>
                  </div>
                  <!-- Keyed on the address, so each page picked is a new frame: a
                       navigation of this one would add a history entry of its
                       own, for Back to spend before the app's. -->
                  <template x-for="src in [current.previewUrl]" :key="src">
                    <iframe :src="src" loading="lazy" class="flex-1 min-h-0 w-full bg-base-100 border-0"
                            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>
                  </template>
                </div>
              </template>
            </div>
          </div>
        </div>`,

      loading: false,
      unread: '',      // which part of the list could not be read
      q: '',
      pageRepo: '',
      kind: '',
      // The set of kinds in force (SCHEMES), from ?kinds=, and the Inferred chip.
      scheme: schemeOf(new URLSearchParams(location.search).get('kinds')),
      onlyInferred: false,
      sel: '',
      // Declared pages and hub utilities, one row per page.
      rows: [],
      // repo -> paths no manifest names, filled by scanUndeclared.
      undeclared: {},
      scanning: '',
      scanned: false,
      unscanned: null,   // { text, tip } of the repositories the scan could not read

      init(){
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('tools', { model: /* view-model */ {
          shape: 'collection', row: 'One page a repository declares, or one hub utility.',
          key: 'the declaring repository, the page path and its query',
          sources: [
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'base', note: 'each repository\'s pages[]; the shell reads it into window.__app.estateConfigs and the view reads that memory, not the file' },
            { source: 'mehrlander/web-tools:docs/tools.csv', kind: 'file', role: 'base', note: 'adds a row for each utility no manifest declares' },
            { source: 'mehrlander/web-tools:pages/pages.csv', kind: 'file', role: 'joined', on: 'page path', note: 'title and note of a docs/tools.csv row; also counts a page as declared in the undeclared scan' },
            { source: 'GET /repos/{owner}/{repo}/git/trees/HEAD?recursive=1', kind: 'endpoint', role: 'base', note: 'only after a tap on Find undeclared: adds a row per HTML file no manifest names' },
          ],
        } /* /view-model */ });
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        asJob('Content: pages', 'arrival', () => this.load());
        // The shell reads the settings again after a crawl or a save.
        this.$watch(() => window.__app?.estateConfigs, () => this.build());
      },

      // A page as the shell would frame it: the same address an app view gets.
      previewUrl(repo, ref, path, query){
        const shell = window.__app;
        try {
          if (shell?.appViewAddress) {
            return shell.appViewAddress({ repo, ref, path, query }, { hub: shell.DEFAULT_REPO || HUB, refs: window.__refs || {} });
          }
        } catch {}
        return '../pages/toss-render.html#gh=' + repo + (ref ? '@' + ref : '') + ':' + path + (query ? '?' + query : '');
      },
      row(repo, cfg, mark, t, pg, listed = false){
        const title = pg.title || pg.viewLabel || t.path.split('/').pop().replace(/\.html?$/, '');
        const declaredKind = [...KINDS, ...SCHEMES.two.kinds, ...SCHEMES.four.kinds].some(k => k.k === pg.kind) ? pg.kind : '';
        const query = typeof pg.query === 'string' ? pg.query.replace(/^\?/, '') : '';
        const [owner, name] = t.repo.split('/');
        const own = 'https://' + owner + '.github.io/' + name + '/' + t.path + (query ? '?' + query : '');
        return {
          repo, short: repo.split('/')[1] || repo,
          repoIcon: mark?.icon || cfg?.icon || 'ph-bookmark-simple',
          group: mark?.group || cfg?.group || '',
          order: Number.isFinite(mark?.order) ? mark.order : (Number.isFinite(cfg?.order) ? cfg.order : 0),
          title,
          kind: declaredKind || inferKind(t.repo, t.path, title, listed),
          kindInferred: !declaredKind,
          words: title + ' ' + (pg.note || '') + ' ' + t.path,
          note: pg.note || '',
          icon: pg.icon || 'ph-browser',
          path: t.path,
          page: t.repo + ':' + t.path,
          appHref: pg.fullApp ? own : '?app=' + t.repo + (t.ref ? '@' + t.ref : '') + ':' + t.path + (query ? '&on=' + encodeURIComponent(query) : ''),
          ownUrl: own,
          previewUrl: pg.fullApp ? own : this.previewUrl(t.repo, t.ref, t.path, query),
          sourceUrl: window.RepoAddress.github.blob(t.repo, t.ref || 'main', t.path),
          key: repo + '|' + t.path + (query ? '?' + query : ''),
          pageOrder: Number.isFinite(pg.order) ? pg.order : 0,
          undeclared: !!pg.undeclared,
        };
      },

      // The declared pages are in the shell's memory, so they are listed before
      // the hub's two files answer, and without them if they do not.
      async load(){
        this.loading = true;
        const shell = window.__app, unread = [];
        try { await shell?.appViewsReady; } catch {}
        this.build();
        this.loading = !this.rows.length;
        const gh = new window.GH({ token: window.TOKEN, repo: HUB });
        const read = async (path, what) => {
          try { return window.Csv.rows((await gh.get(path)).text); }
          catch (e) { window.__note?.(e, { where: WHERE, why: 'the ' + what + ' are missing' }); unread.push(what + ' (' + window.GH.why(e) + ')'); return null; }
        };
        [utilities, catalog] = await Promise.all([read(MANIFEST, 'hub utilities'), read('pages/pages.csv', 'titles of hub utilities')]);
        if (shell?.estateReposErr) unread.push('declared pages (' + shell.estateReposErr + ')');
        this.unread = unread.length ? 'Not read: ' + unread.join(', ') : '';
        this.build();
        this.loading = false;
      },
      build(){
        const shell = window.__app, configs = shell?.estateConfigs || {};
        const hidden = shell?.resolveHidden ? shell.resolveHidden(configs[shell.REGISTRY_REPO]) : new Set();
        const marks = Object.fromEntries((shell?.estateRepos || []).map(r => [r.repo, r]));
        // A row is a page AND its query: budget-drs declares one app page
        // under many routes, and each route is its own row.
        const rows = [], seen = new Set();
        const add = r => { if (!seen.has(r.key)) { seen.add(r.key); rows.push(r); } };
        for (const [repo, cfg] of Object.entries(configs)) {
          if (hidden.has(repo) || !Array.isArray(cfg?.pages)) continue;
          for (const pg of cfg.pages) {
            if (!pg?.path) continue;
            const t = window.RepoAddress.parse(pg.path) || { repo, ref: '', path: pg.path };
            add(this.row(repo, cfg, marks[repo], t, pg));
          }
        }
        const titles = new Map((catalog || []).map(p => ['pages/' + p.href, p]));
        for (const it of utilities || []) {
          const t = window.RepoAddress.parse(it.path) || { repo: HUB, ref: '', path: it.path };
          // A utility a manifest already declares keeps that row.
          if (rows.some(r => r.page === t.repo + ':' + t.path)) continue;
          const id = t.repo === HUB ? titles.get(t.path) : null;
          add(this.row(t.repo, configs[t.repo], marks[t.repo], t,
            { title: id?.title, note: id?.note, icon: it.icon || 'ph-wrench', order: 100, kind: it.kind }, true));
        }
        this.rows = rows;
        if (!this.sel && this.flat.length) this.sel = this.flat[0].key;
      },

      get declaredCount(){ return this.rows.length; },
      kindCount(k){ return this.rows.filter(r => (!k || this.kindOf(r) === k) && (!this.pageRepo || r.repo === this.pageRepo)).length; },
      get inferredCount(){ return this.rows.filter(r => r.kindInferred && (!this.pageRepo || r.repo === this.pageRepo)).length; },
      // Repos with pages, in the sidebar's order: group, order, name.
      get groups(){
        const by = new Map();
        const all = [...this.rows];
        for (const [repo, paths] of Object.entries(this.undeclared)) {
          const base = this.rows.find(r => r.repo === repo);
          for (const path of paths) {
            all.push(this.row(repo, null, base ? { icon: base.repoIcon, group: base.group, order: base.order } : null,
              { repo, ref: '', path }, { title: path, undeclared: true, order: 1000 }));
          }
        }
        for (const r of all) {
          if (!by.has(r.repo)) by.set(r.repo, { repo: r.repo, short: r.short, icon: r.repoIcon, group: r.group, order: r.order, rows: [], declared: 0 });
          const g = by.get(r.repo);
          g.rows.push(r);
          if (!r.undeclared) g.declared++;
        }
        const groups = [...by.values()];
        for (const g of groups) g.rows.sort((a, b) => (a.undeclared - b.undeclared) || (a.pageOrder - b.pageOrder) || a.title.localeCompare(b.title));
        return groups.sort((a, b) => a.group.localeCompare(b.group) || (a.order - b.order) || a.repo.localeCompare(b.repo));
      },
      get shownGroups(){
        const q = this.q.trim().toLowerCase();
        return this.groups
          .filter(g => !this.pageRepo || g.repo === this.pageRepo)
          .map(g => ({ ...g, rows: g.rows.filter(r => (!this.kind || (!r.undeclared && this.kindOf(r) === this.kind))
            && (!this.onlyInferred || (!r.undeclared && r.kindInferred))
            && (!q || (r.title + ' ' + r.note + ' ' + r.repo + ' ' + r.path + ' ' + this.kindOf(r)).toLowerCase().includes(q))) }))
          .filter(g => g.rows.length);
      },
      get flat(){ return this.shownGroups.flatMap(g => g.rows); },
      get current(){ return this.flat.find(r => r.key === this.sel) || this.flat[0] || null; },
      get undeclaredTotal(){ return Object.values(this.undeclared).reduce((n, l) => n + l.length, 0); },

      select(key){ this.sel = key; },
      // Up and Down move the selection through the visible rows and keep the
      // selected row in view.
      step(d){
        const list = this.flat;
        if (!list.length) return;
        const i = Math.max(0, list.findIndex(r => r.key === (this.current?.key)));
        this.sel = list[Math.min(list.length - 1, Math.max(0, i + d))].key;
        this.$nextTick(() => [...this.$el.querySelectorAll('[data-key]')]
          .find(e => e.dataset.key === this.sel)?.scrollIntoView?.({ block: 'nearest' }));
      },

      // One recursive tree per listed repo, four at a time; an .html file no
      // manifest names is undeclared. A repo whose tree fails or comes back cut
      // short is counted as unread, and so is the hub without its catalog, which
      // is where its pages are declared.
      async scanUndeclared(){
        if (this.scanning) return;
        const declared = new Set([...this.rows.map(r => r.page), ...(catalog || []).map(p => HUB + ':pages/' + p.href)]);
        const found = {}, unread = [], queue = [...this.groups];
        const scan = async ({ repo, short }) => {
          this.scanning = short;
          try {
            if (repo === HUB && !catalog) throw new Error('pages/pages.csv, which declares its pages, was not read');
            const res = await new window.GH({ token: window.TOKEN, repo }).req('git/trees/HEAD?recursive=1');
            if (res.truncated) throw new Error('GitHub cut its list of files short');
            const list = (res.tree || [])
              .filter(e => e.type === 'blob' && /\.html?$/i.test(e.path) && !NOT_PAGES.test(e.path))
              .map(e => e.path)
              .filter(path => !declared.has(repo + ':' + path))
              .sort();
            if (list.length) found[repo] = list;
          } catch (e) {
            unread.push({ id: repo, error: window.GH.why(e) });
            window.__note?.(e, { where: WHERE, why: 'the undeclared pages of ' + repo + ' are not counted' });
          }
        };
        this.unscanned = null;
        await asJob('Content: undeclared pages', 'tap', () => Promise.all(Array.from({ length: 4 }, async () => {
          for (let g; (g = queue.shift());) await scan(g);
        })));
        this.undeclared = found;
        this.unscanned = window.GH.leftOut(unread, 'repo');
        this.scanning = '';
        this.scanned = true;
      },
    };
  });
});
