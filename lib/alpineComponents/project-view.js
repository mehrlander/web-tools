// project-view.js: one project of the open repository (?view=project&project=<folder>),
// a workspace its manifest declares, shaped as the repository's front page is. Overview
// is its README, App its declared landing page; Pages and Docs are derived
// (projectPages, loadProjectDocs).
//
// What the address says is the shell's: the folder, the tab, the document open in Docs
// and the App tab's route (projectPath, projectTab, projectDocSel, projectAppRoute). A
// name not defined here is the shell's.
document.addEventListener('alpine:init', () => {
  const WHERE = 'alpineComponents/project-view.js';
  const TEMPLATE = `
      <div class="shrink-0 px-4 sm:px-6 pt-3">
      <!-- The masthead and the tab row share one line where they fit, and
           the tabs wrap under the masthead where they do not: on a phone
           the saved row is a fifth of what a landing page gets to draw in. -->
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <!-- One line: the project's mark, which opens the switcher among the repo's
           projects, its name, and the repo. -->
      <div class="flex items-center gap-2.5 min-w-[7rem] shrink">
        <button @click="toggleRepoMenu($store.browser.repo, $event.currentTarget, 'projects', { align: 'left' })"
                class="relative shrink-0 size-9 rounded-xl flex items-center justify-center transition-colors"
                :class="projectIconSrc($store.browser.repo, project) ? 'bg-base-200 hover:bg-base-300' : 'bg-primary/10 text-primary hover:bg-primary/20'"
                :aria-expanded="!!repoMenuAt && menuKind === 'projects'" aria-haspopup="menu"
                :data-title-tip="'Projects in ' + $store.browser.repo" :aria-label="'Projects in ' + $store.browser.repo" data-project-switch>
          <img x-show="projectIconSrc($store.browser.repo, project)" :src="projectIconSrc($store.browser.repo, project)" alt="" class="block size-5">
          <i x-show="!projectIconSrc($store.browser.repo, project)" class="ph-duotone text-xl" :class="projectGlyph(project)"></i>
          <i class="ph-bold ph-caret-down absolute -bottom-0.5 -right-0.5 text-[10px] leading-none rounded-full bg-base-100 p-0.5 text-base-content/60"></i></button>
        <h1 class="text-xl font-bold tracking-tight truncate" x-text="project.label"></h1>
        <button @click="goLanding()" class="hidden sm:block min-w-0 truncate font-mono text-xs text-base-content/40 hover:text-primary transition-colors"
                :data-title-tip="$store.browser.repo" x-text="$store.browser.repo"></button>
      </div>

      <!-- The tabs. Below sm a tab is its label alone, so that five fit a phone.
           App stands first where the project declares a landing, and Pages where the
           catalog has a page for it that App does not open. Docs is a mode of
           Files, not a tab. -->
      <div class="shrink-0 scroll-strip inline-flex max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs">
        <template x-if="project.landing">
          <button role="tab" @click="openProjectApp(projectFront)" :aria-selected="projectShown==='app'" data-project-app
                  :data-title-tip="projectLandingFull ? project.label + '\\'s app, outside Web Tools' : null"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="projectShown==='app' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph text-base" :class="projectLandingFull ? 'ph-arrow-square-out' : 'ph-app-window max-sm:hidden'"></i>App</button>
        </template>
        <button role="tab" @click="goProjectTab('overview')" :aria-selected="projectShown==='overview'"
                class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                :class="projectShown==='overview' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
          <i class="ph ph-house text-base hidden sm:inline"></i>Overview</button>
        <button role="tab" x-show="project.powershellOutpost" @click="goProjectTab('outpost')" :aria-selected="projectShown==='outpost'"
                class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                :class="projectShown==='outpost' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
          <span x-show="hubMarkSrc('docs/favicons/map/outposts.svg')" class="hidden sm:inline-block size-4 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                :style="markStyle(hubMarkSrc('docs/favicons/map/outposts.svg'))" aria-hidden="true"></span>
          <i x-show="!hubMarkSrc('docs/favicons/map/outposts.svg')" class="ph ph-desktop text-base hidden sm:inline"></i>Outpost</button>
        <button role="tab" x-show="projectPagesTab" @click="goProjectTab('pages')" :aria-selected="projectShown==='pages'"
                class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                :class="projectShown==='pages' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
          <i class="ph ph-squares-four text-base hidden sm:inline"></i>Pages
          <span class="font-mono text-xs opacity-60" x-text="projectPages.length"></span></button>
        <button role="tab" @click="goProjectTab(projectTab==='docs' ? 'docs' : 'files')" :aria-selected="projectTab==='files' || projectTab==='docs'"
                class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                :class="projectTab==='files' || projectTab==='docs' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
          <i class="ph ph-folder-simple text-base hidden sm:inline"></i>Files</button>
      </div>
      </div>

      <!-- Files has two modes: the folder-at-a-time browser, and Docs,
           the workspace's markdown as one tree (&tab=docs). The Map's
           compact count chip, as the PowerShell outpost view's filters. -->
      <div x-show="projectTab==='files' || projectTab==='docs'" class="mt-3 flex items-center gap-1" role="group" aria-label="All files or docs" data-files-mode data-slot="frame:subtabs">
        <button @click="goProjectTab('files')" :aria-pressed="projectTab==='files'"
                class="btn btn-xs max-sm:btn-sm gap-1" :class="projectTab==='files' ? 'btn-neutral' : 'btn-ghost'">
          <i class="ph ph-folder-simple text-sm"></i>All files</button>
        <button @click="goProjectTab('docs')" :aria-pressed="projectTab==='docs'"
                class="btn btn-xs max-sm:btn-sm gap-1" :class="projectTab==='docs' ? 'btn-neutral' : 'btn-ghost'">
          <i class="ph ph-files text-sm"></i>Docs<span x-show="projectDocsCount" class="opacity-60 tabular-nums" x-text="projectDocsCount"></span></button>
        <label x-show="projectTab==='docs'" class="ml-auto input input-xs max-sm:input-sm input-bordered flex items-center gap-1 w-44 max-w-[45%]" data-slot="frame:search">
          <i class="ph ph-magnifying-glass opacity-50"></i>
          <!-- data-find-input: Docs' own filter, so a bare keystroke narrows
               the tree instead of opening the sidebar finder. -->
          <input type="search" x-model.debounce="projectDocsQ" placeholder="Docs by path" data-find-input data-find-noun="doc" :data-find-count="projectDocsGroups.reduce((n, g) => n + g.files.length, 0)" class="grow min-w-0"></label>
      </div>
      </div>

      <!-- App: the project's landing page, opened from the App tab, or at a
           route (a page query, stamped as &item=) from a route card in Pages. -->
      <template x-if="projectShown==='app' && !fullAppExit">
        <iframe :src="projectLandingUrl" data-pattern="host" class="grow w-full border-0 bg-base-100 mt-2"
                sandbox="allow-scripts allow-same-origin allow-popups allow-downloads"></iframe>
      </template>

      <!-- Files: the project folder's tree beside the file it opens
           (alpineComponents/file-browser.js), based at the project so the
           crumbs never climb out of it. Remounted per project, repo and
           ref. -->
      <template x-if="projectTab==='files'">
        <div class="grow min-h-0 flex flex-col px-6 pb-6 mt-4">
          <template x-for="p in [project]" :key="p.path + '@' + $store.browser.repo + '@' + $store.browser.ref">
            <div class="grow min-h-0" data-pattern="linked-swiper" x-data="fileBrowser({ repo: $store.browser.repo, ref: $store.browser.ref || '', dir: p.path, wait: true })"></div>
          </template>
        </div>
      </template>

      <div x-show="projectShown!=='files' && projectShown!=='app'"
           class="grow min-h-0 overflow-y-auto px-6 pb-8 mt-4">

        <!-- THE OVERVIEW IS THE README, in every workspace, the promise a
             repo's Overview makes one level up. A landing is the App tab and a PowerShell outpost its own tab. -->
        <div x-show="projectShown==='overview'">
          <div x-show="texts.project.loading" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>
          <article data-shown="content" x-show="texts.project.html" data-pattern="document"
                   class="prose prose-sm !max-w-none prose-pre:bg-base-200 prose-pre:text-base-content"
                   @click="followDocLink($event)"
                   x-html="texts.project.html"></article>
          <p x-show="texts.project.error" class="text-error text-base py-8" x-text="texts.project.error"></p>
          <p data-shown="empty" x-show="texts.project.key && !texts.project.loading && !texts.project.html" class="text-base-content/40 italic text-base py-8">
            No README in this workspace on this ref. Open its files.
          </p>
        </div>

        <!-- Pages: the project's slice of the repo's catalog, as lean cards. A
             ROUTE card, the landing page with a query, is a door into the app:
             its face is the cached shot of that route, or where there is none
             the project's icon beside its name, and it opens the App tab at the route (openProjectApp) through a real
             link, so it still opens in a new tab. -->
        <div x-show="projectShown==='pages'" x-effect="loadProjectPageThumbs()">
          <!-- data-pattern and data-part declare this a Card grid and name
               its parts (data/ui-units/codebook.md, "Declaring a pattern
               in markup"); nothing at runtime reads them. -->
          <div class="grid items-start gap-4 @xl:grid-cols-2 @3xl:grid-cols-3" data-pattern="card-grid" data-part="list">
            <template x-for="pg in projectPages" :key="pg.key">
              <div class="card bg-base-100 border border-base-300 shadow-sm overflow-hidden" data-part="item">
                <template x-if="pg.route === null">
                  <a :href="pg.live" class="block relative bg-base-200/40 border-b border-base-300 aspect-[16/10] overflow-hidden" data-part="body">
                    <iframe :src="pg.live" loading="lazy"
                            sandbox="allow-scripts allow-same-origin"
                            class="w-full h-full bg-base-100 pointer-events-none"></iframe>
                  </a>
                </template>
                <template x-if="pg.route !== null && projectPageThumbs[pg.thumb] !== null">
                  <a :href="projectAppHref(pg.route)" @click="followProjectRoute($event, pg.route)" data-project-route
                     class="block relative bg-base-200/40 border-b border-base-300 aspect-[16/10] overflow-hidden" data-part="body">
                    <img x-show="projectPageThumbs[pg.thumb]" :src="projectPageThumbs[pg.thumb]" alt=""
                         class="w-full h-full object-cover object-top">
                  </a>
                </template>
                <div class="card-body p-3 gap-1">
                  <div class="flex items-center gap-2">
                    <template x-if="pg.route !== null && projectPageThumbs[pg.thumb] === null">
                      <span class="contents">
                        <img x-show="projectIconSrc($store.browser.repo, project)" :src="projectIconSrc($store.browser.repo, project)" alt="" class="block size-5 shrink-0">
                        <i x-show="!projectIconSrc($store.browser.repo, project)" class="ph ph-app-window text-xl shrink-0 text-base-content/40"></i></span>
                    </template>
                    <a :href="pg.route === null ? pg.live : projectAppHref(pg.route)"
                       @click="pg.route !== null && followProjectRoute($event, pg.route)" :data-project-route="pg.route !== null || null"
                       class="grow min-w-0 font-semibold text-base hover:text-primary transition-colors truncate"
                       x-text="pg.label" data-part="title"></a>
                    <a :href="pg.code" target="_blank" rel="noopener"
                       class="text-base-content/30 hover:text-base-content/60 shrink-0" data-title-tip="Source on GitHub" data-part="links">
                      <i class="ph ph-github-logo"></i></a>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- Files › Docs: every markdown file in the project, from one recursive
             tree read, as a folder tree. A document reads beside the tree and
             rides as &item=; before one is picked, the reader shows
             the project's own map of its documents, marked in the tree. Source packages are
             counted, not listed. -->
        <div x-show="projectTab==='docs'" class="@container">
          <div x-show="projectDocsLoading" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>
          <template x-if="!projectDocsLoading && projectDocs">
            <div class="grid gap-6 @3xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]" data-pattern="list-detail">
              <div class="min-w-0 flex-col" :class="projectDocSel ? 'hidden @3xl:flex' : 'flex'" data-part="list">
                <template x-for="r in projectDocsRows" :key="r.key">
                  <button @click="r.kind === 'dir' ? toggleProjectDocsDir(r.dir, r.open) : openProjectDoc(r.rel)"
                          class="flex items-center gap-2 py-1 pr-2 rounded-lg text-left transition-colors min-w-0"
                          :style="'padding-left:' + (0.5 + r.depth * 1.1) + 'rem'"
                          :class="r.kind === 'dir' ? 'text-base font-mono text-base-content/60 hover:bg-base-200'
                            : projectDocSel === r.rel ? 'text-base bg-primary/10 text-primary'
                            : 'text-base text-base-content/80 hover:bg-base-200' + (!projectDocSel && projectDocsMap === r.rel ? ' @3xl:bg-primary/10 @3xl:text-primary' : '')"
                          :aria-expanded="r.kind === 'dir' ? r.open : null" :aria-current="r.kind === 'file' && projectDocSel === r.rel ? 'true' : null"
                          :data-part="r.kind === 'dir' ? 'group' : 'item'" :data-project-doc="r.kind === 'file' ? r.rel : null">
                    <template x-if="r.kind === 'dir'">
                      <span class="flex items-center gap-2 min-w-0">
                        <i class="ph text-xs" :class="r.open ? 'ph-caret-down' : 'ph-caret-right'"></i>
                        <i class="ph" :class="r.open ? 'ph-folder-open' : 'ph-folder'"></i>
                        <span class="truncate" x-text="r.name"></span>
                        <span class="badge badge-ghost badge-sm" x-text="r.n" data-part="meta"></span>
                      </span>
                    </template>
                    <template x-if="r.kind === 'file'">
                      <span class="truncate pl-5" x-text="r.name.replace(/\.(md|markdown)$/i, '')" data-part="title"></span>
                    </template>
                  </button>
                </template>
                <p x-show="!projectDocsRows.length" class="text-base-content/40 italic text-base py-8">
                  No markdown files<span x-show="projectDocsQ"> match “<span x-text="projectDocsQ"></span>”</span>.
                </p>
                <p x-show="projectDocsSourced" class="mt-3 text-sm text-base-content/40"
                   x-text="projectDocsSourced + ' more inside source packages, not listed'"></p>
                <p x-show="projectDocsCut" class="mt-3 text-sm text-error">GitHub sent only part of this repository's file list.</p>
              </div>
              <div class="min-w-0" :class="projectDocSel ? 'block' : 'hidden @3xl:block'" data-part="detail">
                <div x-show="projectDocSel" class="flex items-center gap-1 mb-3 min-w-0">
                  <button @click="closeProjectDoc()" class="btn btn-ghost btn-sm btn-square @3xl:hidden" aria-label="Back to the tree">
                    <i class="ph ph-arrow-left text-base"></i></button>
                  <span class="min-w-0 truncate font-mono text-sm text-base-content/50" x-text="projectDocSel"></span>
                  <button @click="openFile(projectPath + '/' + projectDocSel)" class="ml-auto shrink-0 btn btn-ghost btn-sm btn-square"
                          data-title-tip="Open in the viewer" aria-label="Open in the viewer"><i class="ph ph-arrow-right text-base"></i></button>
                </div>
                <div x-show="projectDocSel && texts.doc.loading" class="flex justify-center py-16">
                  <span class="loading loading-dots loading-md opacity-30"></span>
                </div>
                <article data-shown="content" x-show="projectDocSel && !texts.doc.loading" data-pattern="document"
                         class="prose prose-sm !max-w-none prose-pre:bg-base-200 prose-pre:text-base-content"
                         @click="followDocLink($event)" x-html="texts.doc.html"></article>
                <p x-show="projectDocSel && texts.doc.error" class="text-error text-base" x-text="texts.doc.error"></p>
                <p data-shown="empty" x-show="projectDocSel && texts.doc.key && !texts.doc.loading && !texts.doc.html" class="text-base-content/40 italic text-base">No such document on this ref.</p>
                <article x-show="!projectDocSel && texts.map.html"
                         class="prose prose-sm !max-w-none prose-pre:bg-base-200 prose-pre:text-base-content"
                         @click="followDocLink($event)" x-html="texts.map.html"></article>
                <p x-show="!projectDocSel && !texts.map.html" class="text-base-content/40 italic text-base py-8">
                  Pick a document to read it here.
                </p>
              </div>
            </div>
          </template>
          <p x-show="!projectDocsLoading && !projectDocs" class="text-base-content/40 italic text-base py-8">
            Could not list this workspace's files on this ref<span x-text="projectDocsErr && ': ' + projectDocsErr"></span>.
          </p>
        </div>

        <!-- Outpost: the PowerShell outpost view
             (lib/alpineComponents/powershell-outpost-view.js). Keyed by a one-row
             x-for, so another project or ref mounts it again: it reads its
             manifest once, at init. -->
        <div x-show="projectShown==='outpost'">
          <template x-for="p in (projectShown==='outpost' ? [project] : [])" :key="p.path + '@' + $store.browser.ref">
            <div x-data="powershellOutpostView(p)"></div>
          </template>
        </div>

      </div>`;

  Alpine.data('projectView', () => ({
    description: "One project of a repository: its mark with the project switcher, its name, and tabs for its README, its app, its PowerShell outpost, its pages, and its files with its documents as a tree",
    template: TEMPLATE,
    ...window.RepoDoc.reader('project', 'doc', 'map'),   // the README, the document open in Docs, and what stands there before one is
    loadProjectReadme(){ if (this.projectPath) return this.readText('project', window.RepoDoc.READMES.map(n => this.projectPath + '/' + n), this.project?.label); },
    loadProjectDoc(){ if (this.projectPath && this.projectDocSel) return this.readText('doc', [this.projectPath + '/' + this.projectDocSel]); },
    projectPageThumbs: {},    // a route card's cached shot by thumb path, as a data URL: '' while it is read, null where there is none
    projectDocs: null,        // grouped listing; null = not loaded (or the tree read failed)
    projectDocsLoading: false,
    projectDocsErr: '',
    projectDocsCut: false,    // GitHub sent only part of the repository's list
    projectDocsMap: '',       // the project's own map of its documents, open until a document is picked
    projectDocsQ: '',
    projectDocsSourced: 0,    // markdown inside source packages, counted rather than listed
    _projectDocsKey: '',
    projectDocsOpen: {},      // folder -> open, where the reader has toggled it; all start closed
    // Whether Pages has a page that the App tab does not open.
    get projectPagesTab(){ return this.projectPages.some(pg => pg.route === null || pg.route !== this.projectFront); },
    // The tab drawn: the shell's (projectPane), except that Pages with no tab
    // of its own is the Overview.
    get projectShown(){ return this.projectTab === 'pages' && !this.projectPagesTab ? 'overview' : this.projectPane; },
    // Where the App tab goes: the project's own section of the landing, where the
    // catalog names exactly one for it, else the landing's front.
    get projectFront(){
      const own = this.projectPages.filter(pg => pg.route !== null);
      return own.length === 1 ? own[0].route : '';
    },
    // The App tab at a route into the app ('' for its front), which is where
    // the tab goes and where a route card in Pages goes. The frame's
    // address carries the route, so changing it reloads the app there.
    openProjectApp(route){ this.goProject(this.projectPath, 'app', route); },
    // A route card's click: a plain one opens the route in place, and one with a
    // modifier (a new tab or window) is left to the link it is.
    followProjectRoute(ev, route){
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      this.openProjectApp(route);
    },
    // The same place as an address, so a route card is a real link: open in a
    // new tab, copied, or followed cold. Built from the shell's own deep link
    // for the screen in view, with the tab and item swapped.
    projectAppHref(route){
      const p = this.deepLinkParams(new URLSearchParams());
      p.set('tab', 'app');
      if (route) p.set('item', route); else p.delete('item');
      return location.pathname + '?' + p.toString();
    },
    // Load what the open tab draws and nothing else. Pages needs no read here: its cards'
    // shots are its pane's own (loadProjectPageThumbs), since a cold link opens it before
    // the manifest arrives.
    refreshProjectPane(){
      if (this.projectTab === 'docs') { this.loadProjectDocs(); this.loadProjectDoc(); }
      else if (this.projectShown === 'overview') this.loadProjectReadme();
    },
    // The project's pages: the entries of the repository's catalog under its folder, or
    // that name it with a `project` key.
    // Where an entry's page is the project's own landing, the card is a ROUTE into the
    // app (`route` is its query), and the landing with no query is left out, since the
    // App tab is that. A route card shows its cached shot (loadProjectPageThumbs), or is a
    // row with the project's icon, and never a live preview: a private landing is inlined file by file
    // at each mount, 46 files and 9.7 MB for budget-drs.
    get projectPages(){
      const p = this.project;
      const s = Alpine.store('browser');
      if (!p || !Array.isArray(s.config?.pages)) return [];
      const out = [], land = this.projectLandingTarget;
      for (const e of s.config.pages){
        if (!e || !e.path) continue;
        const t = window.RepoAddress.declared(e, s);
        const claimed = e.project === p.path;
        const inFolder = t.repo === s.repo && t.path.startsWith(p.path + '/');
        if (!claimed && !inFolder) continue;
        const app = !!land && t.repo === land.repo && t.path === land.path;
        if (app && !t.query) continue;
        out.push({
          key: t.repo + ':' + t.path + (t.query ? '?' + t.query : ''),
          label: e.title || t.path.split('/').pop(),
          live: t.url,
          code: t.code,
          route: app ? t.query : null,
          thumb: app ? window.PageThumbs.pathOf(t.repo, t.path, t.query) : '',
        });
      }
      return out;
    },
    // The route cards' cached shots (kits/page-thumbs.js). An x-effect on the pane calls this,
    // again when the manifest arrives after a cold link; the key is set before the read,
    // which stops it repeating.
    loadProjectPageThumbs(){
      if (this.projectTab !== 'pages') return;
      const want = this.projectPages.filter(pg => pg.thumb && !(pg.thumb in this.projectPageThumbs));
      if (!want.length) return;
      if (!this.hasToken() || !window.GH) { for (const pg of want) this.projectPageThumbs[pg.thumb] = null; return; }
      for (const pg of want) {
        this.projectPageThumbs[pg.thumb] = '';
        window.GH.job('Page screenshots', 'arrival', () => window.PageThumbs.src(pg.thumb)).then(url => { this.projectPageThumbs[pg.thumb] = url || null; })
          .catch(e => { this.projectPageThumbs[pg.thumb] = null; window.__note?.(e, { where: WHERE, why: 'A page card has no screenshot' }); });
      }
    },
    // Docs: every markdown file in the project, from one recursive tree read per
    // repo@ref:project. null is a failed read, which [] is not.
    async loadProjectDocs(){
      const s = Alpine.store('browser');
      if (!this.projectPath || !s.repo || !s.gh) return;
      const key = s.repo + '@' + s.ref + ':' + this.projectPath;
      if (key === this._projectDocsKey) return;
      this._projectDocsKey = key;
      this.projectDocsLoading = true; this.projectDocs = null; this.projectDocsMap = ''; this.texts.map = {};
      const prefix = this.projectPath + '/';
      let all = null, cut = false, err = '';
      try {
        const t = await window.GH.job('Project: list its documents', 'arrival', () => s.gh.req('git/trees/' + encodeURIComponent(s.ref || 'HEAD') + '?recursive=1'));
        cut = !!t.truncated;
        all = (t.tree || [])
          .filter(n => n.type === 'blob' && n.path.startsWith(prefix) && /\.(md|markdown)$/i.test(n.path))
          .map(n => n.path.slice(prefix.length));
      } catch (e) {
        err = window.GH.why(e);
        window.__note?.(e, { where: WHERE, why: 'The documents of ' + this.projectPath + ' are not listed' });
      }
      // An answer for a project the reader has since left is dropped.
      if (key !== this._projectDocsKey) return;
      if (err) this._projectDocsKey = '';   // asked again on the next visit
      // Source packages are pulled material with a README each, not the workspace's
      // documentation (budget-drs: 1,605 of them against 300 documents), so they are
      // counted under the list and not in it.
      const rels = all?.filter(r => !this.isSourcePackageDoc(r));
      this.projectDocs = rels ? this.groupProjectDocs(rels) : null;
      this.projectDocsSourced = rels ? all.length - rels.length : 0;
      this.projectDocsErr = err; this.projectDocsCut = cut;
      this.projectDocsLoading = false;
      // The map a workspace keeps of its own documents stands beside the list:
      // docs/README.md, or DOCS.md, its older name, or the folder's own README.
      const map = this.projectDocsMap = ['docs/README.md', 'DOCS.md', 'README.md'].find(n => rels?.includes(n)) || '';
      if (map) await this.readText('map', [prefix + map]);
    },
    // A markdown file inside a source package: a dated pull under data/source/
    // or a supplied document set under source-docs/. Pure, so the rule is
    // testable beside groupProjectDocs.
    isSourcePackageDoc(rel){
      return /^data\/source\//.test(rel) || /(^|\/)source-docs\//.test(rel);
    },
    // Group project-relative markdown paths for the Docs tab: the workspace's
    // own root files first, then one group per folder in path order, each
    // folder's full relative path as its header so depth reads without a tree
    // control, READMEs leading their folder. Pure, so the shape is testable.
    groupProjectDocs(rels){
      const groups = new Map();
      for (const rel of rels){
        const i = rel.lastIndexOf('/');
        const dir = i === -1 ? '' : rel.slice(0, i);
        if (!groups.has(dir)) groups.set(dir, []);
        groups.get(dir).push({ name: i === -1 ? rel : rel.slice(i + 1), rel });
      }
      const readmeFirst = (a, b) =>
        (b.name.toLowerCase() === 'readme.md') - (a.name.toLowerCase() === 'readme.md')
        || a.name.localeCompare(b.name);
      return [...groups.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))   // '' sorts first: root leads
        .map(([dir, files]) => ({ dir, files: files.sort(readmeFirst) }));
    },
    get projectDocsGroups(){
      const q = this.projectDocsQ.trim().toLowerCase();
      const groups = this.projectDocs || [];
      if (!q) return groups;
      return groups
        .map(g => ({ ...g, files: g.files.filter(f => f.rel.toLowerCase().includes(q)) }))
        .filter(g => g.files.length);
    },
    get projectDocsCount(){
      return (this.projectDocs || []).reduce((n, g) => n + g.files.length, 0);
    },
    // Files › Docs as a tree: the grouped listing nested by folder, each folder
    // counting everything below it. Folders lead, closed, as in the file browser,
    // and a toggled one keeps the reader's choice; a filter opens every folder, since a
    // match hidden under a closed one would read as no match.
    get projectDocsRows(){
      const all = !!this.projectDocsQ.trim();
      const root = { dirs: new Map(), files: [] };
      for (const g of this.projectDocsGroups){
        let node = root, at = '';
        for (const seg of (g.dir ? g.dir.split('/') : [])){
          at = at ? at + '/' + seg : seg;
          if (!node.dirs.has(seg)) node.dirs.set(seg, { name: seg, dir: at, dirs: new Map(), files: [] });
          node = node.dirs.get(seg);
        }
        node.files.push(...g.files);
      }
      const count = n => (n.n = n.files.length + [...n.dirs.values()].reduce((t, d) => t + count(d), 0));
      count(root);
      const rows = [];
      const walk = (node, depth) => {
        for (const d of [...node.dirs.values()].sort((x, y) => x.name.localeCompare(y.name))){
          const open = all || (this.projectDocsOpen[d.dir] ?? false);
          rows.push({ key: 'd:' + d.dir, kind: 'dir', depth, name: d.name, dir: d.dir, n: d.n, open });
          if (open) walk(d, depth + 1);
        }
        for (const f of node.files) rows.push({ key: 'f:' + f.rel, kind: 'file', depth, name: f.name, rel: f.rel });
      };
      walk(root, 0);
      return rows;
    },
    toggleProjectDocsDir(dir, open){ this.projectDocsOpen = { ...this.projectDocsOpen, [dir]: !open }; },
    // A doc opens in the reader beside the tree, and its path rides as &item=.
    openProjectDoc(rel){ if (rel) this.goProject(this.projectPath, 'docs', this.projectPath + '/' + rel); },
    // Where the document had the list's place, the list comes back on its row.
    closeProjectDoc(){
      const rel = this.projectDocSel;
      this.goProject(this.projectPath, 'docs', this.projectPath + '/');
      if (window.innerWidth < 768) this.$nextTick(() => requestAnimationFrame(() =>
        this.$root.querySelector('[data-project-doc="' + CSS.escape(rel) + '"]')?.scrollIntoView({ block: 'center' })));
    },

    init(){
      window.mountTemplate(this);
      // What the open tab draws is read as it is shown, at the ref in view, and again at a
      // tap on a tab whose document did not read.
      const at = () => { const s = Alpine.store('browser'); return this.view === 'project' && [s.repo, s.ref, this.projectPath, this.projectTab, this.projectShown, this.projectTurn].join('\n'); };
      const read = (on) => { if (on) this.refreshProjectPane(); };
      this.$watch(at, read);
      read(at());
      this.$watch('projectPath', () => { this.projectDocsQ = ''; this.projectDocsOpen = {}; });
      // The view's data model (kits/view-declarations.js), which
      // node/test/view-models.test.mjs holds to the code.
      window.ViewDeclarations?.declare?.('project', { model: /* view-model */ {
        default: 'overview',
        tabs: [
          { tab: 'outpost',
            shape: 'mixed', row: 'One PowerShell outpost file; below the files, one local area the work computer holds with no repository counterpart.',
            key: 'the path inside the repository; for a local area, its name',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/git/trees/{commit}?recursive=1', kind: 'endpoint', role: 'base', note: 'files under the project folder that the outpost manifest places' },
              { source: '{repo}:{powershellOutpost manifest}', kind: 'file', role: 'joined', on: 'the path inside the project', note: 'assigns each file its area and install destination and names pending adoptions; a file it does not place is not a row' },
              { source: '{repo}:{project}/data/observations.csv', kind: 'file', role: 'joined', on: 'path', note: 'the state shown on the row; the manifest\'s observations field may name another path' },
              { source: '{repo}:{unitObservations file}', kind: 'file', role: 'joined', on: 'path', note: 'recorded changes, used in the row\'s state; read only when the manifest names it' },
              { source: '{repo}:{applications file}', kind: 'file', role: 'joined', on: 'path, inside the project', note: 'which applications each file serves; decides which rows an App chip keeps; read only when the manifest names it' },
              { source: '{repo}:{path}', kind: 'file', role: 'joined', on: 'the path inside the repository', note: 'the file\'s current text and its last known adopted text, compared to count pending changes in the row\'s state' },
              { source: 'GET /repos/{owner}/{repo}/commits?sha={ref}&path={path}&until={since}&per_page=1', kind: 'endpoint', role: 'joined', on: 'the path inside the repository', note: 'finds the version before a pending update, for the same count' },
              { source: 'indexedDB:wpsWorkspace/drafts', kind: 'browser', role: 'joined', on: 'the path inside the repository', note: 'the browser draft mark' },
            ],
          },
          { tab: 'pages',
            shape: 'collection', row: 'One page in the project repository\'s page catalog.',
            key: 'the target repository, path and query',
            sources: [
              { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'its pages entries that lie under the project folder or name the project; the project\'s own landing with no query is left out' },
              { source: 'GET /repos/mehrlander/web-tools-private/git/trees/main:thumbs?recursive=1', kind: 'endpoint', role: 'joined', on: 'the thumbs/ path built from target repository, path and query', note: 'gives the blob sha of the cached screenshot of a card that opens a route into the project\'s landing; other cards draw the live page; read only with a token' },
              { source: 'GET /repos/mehrlander/web-tools-private/git/blobs/{sha}', kind: 'endpoint', role: 'joined', on: 'the blob sha of the thumbs/ path', cache: 'indexedDB:web-tools-thumbs/png', note: 'the screenshot bytes, for a card that opens a route into the project\'s landing' },
              { source: '{target repo}:{page path}', kind: 'file', role: 'joined', on: 'the target repository, ref and path', note: 'the page drawn live on its card, for every card that is not a route into the project\'s landing' },
            ],
          },
          { tab: 'files',
            shape: 'collection', row: 'One folder or file in the folder shown.',
            key: 'the path inside the repository',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'base', note: 'the repository at the selected ref; the list starts at, and stays within, the project folder' },
            ],
          },
          { tab: 'docs',
            shape: 'collection', row: 'One markdown file in the project folder.',
            key: 'the path inside the project',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'base', note: 'markdown files under the project folder, without those in source packages' },
            ],
          },
        ],
      } /* /view-model */ });
    },
  }));
});
