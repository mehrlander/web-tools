// map-projects.js: the Map's Projects, Research and Exploration tabs, and the local checkouts (map.js, MAP_PARTS), in a file of their own.
// The projects, research accounts and explorations each repository declares in
// its .web-tools.json, read through kits/work-declarations.js.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapProjects() {
  Alpine.data('mapProjects', function () {
    const {
      tally, mapToolbar, repoStrip, MAP_PANE,
    } = window.MapUi;

    return {
      tabAbout() {
        return { notes: [this.mapTab === 'projects' && 'A project gathers related work. Its research keeps questions and findings.'] };
      },

      tabReads(tab) { if (tab !== 'checkouts') return this.readWork(); },
      declarationsChanged() { this.researchTrees = {}; this.workInboxes = {}; if (this.onResearch) return this.readWork(); },
      get onResearch() { return ['research', 'exploration'].includes(this.mapTab); },
      async readWork(force = false) {
        await this.loadWorkDeclarations(force);
        if (this.onResearch) await this.loadResearchTrees(force);
        if (this.mapTab === 'projects') await this.loadInboxes(force);
      },
      // How many files each declared inbox holds, a .gitkeep aside; null where
      // the folder is absent, so its row can leave it out.
      workInboxes: {},
      async loadInboxes(force = false) {
        const at = r => r.repo + '@' + (r.ref || 'main') + ':' + r.inbox;
        await window.GH.readEach(this.workRows.filter(r => r.inbox && (force || !(at(r) in this.workInboxes))), async r => {
          try {
            const held = await new window.GH({ token: window.TOKEN, repo: r.repo, ref: r.ref || 'main' }).ls(r.inbox);
            this.workInboxes[at(r)] = held.filter(e => e.name !== '.gitkeep').length;
          } catch (e) { if (e.status !== 404) throw e; this.workInboxes[at(r)] = null; }
        }, { where: 'Map: Projects', what: 'inbox of', id: at });
      },

      tabSources({ add, config }) {
        switch (this.mapTab) {
          case 'projects':
            config(); add('docs/CONSTELLATION.md', 'Reference'); break;
          case 'research':
          case 'exploration':
            config(); add('research/README.md', 'Reference'); break;
          case 'checkouts':
            add('state/local-work.json', 'Observations', 'Lenovo companion observation', this.registry(), 'background'); break;
        }
      },

      template: `
          <!-- ── Projects, Probes and Exploration ────────────
               Search, repository scope, count and Refresh sit in the shared
               toolbar; the declarations they read are in Sources and methods. -->
          <!-- One list of workspaces: each repository first, then its declared
               projects under it. The parts a workspace has sit beside its name,
               and one it lacks is left out. -->
          <section x-show="mapTab==='projects'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="workQ" data-find-noun="project" :data-find-count="workProjectCount" placeholder="Projects by name, path or repo" class="grow min-w-0">
              </label>
              ${tally('project', 'workProjectCount')}
              <button type="button" class="btn btn-sm btn-ghost" @click="tapJob('declarations', () => readWork(true))" :disabled="workLoading">Refresh</button>`)}

            <p x-show="workLoading" class="text-base-content/60">Loading projects…</p>
            <p x-show="workError" x-text="workError" class="text-error text-sm mb-3" role="status"></p>
            <p x-show="!hasToken()" class="text-sm text-base-content/60 mb-4">Showing Web Tools. Sign in to include your other repositories.</p>
            <div class="flex flex-col" data-pattern="list" data-part="list" data-map-workspaces>
              <template x-for="row in workRows" :key="row.key">
                <div class="grid grid-cols-1 gap-x-6 gap-y-1 px-2 py-2 border-b border-base-200 @2xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] @2xl:items-baseline"
                     :class="row.kind === 'repo' ? 'bg-base-200/40' : ''"
                     data-part="item" :data-map-workspace="row.kind">
                  <!-- Name: a repository in mono with its glyph; a project
                       indented under it with its own icon and its folder. -->
                  <div class="flex items-center gap-2.5 min-w-0" :class="row.kind === 'project' ? 'pl-6' : ''" data-part="title">
                    <span class="flex size-5 shrink-0 items-center justify-center">
                      <img x-show="workIconSrc(row)" :src="workIconSrc(row)" alt="" class="block size-5">
                      <span x-show="row.kind === 'repo' && repoMark(row.repo)" class="inline-block size-5 shrink-0 bg-current text-base-content/60 [mask:var(--mark)_center/contain_no-repeat]"
                            :style="markStyle(repoMark(row.repo))" aria-hidden="true"></span>
                      <i x-show="!workIconSrc(row) && !(row.kind === 'repo' && repoMark(row.repo))" class="ph text-lg" :class="[workGlyph(row), row.kind === 'repo' ? 'text-base-content/60' : 'text-base-content/40']"></i>
                    </span>
                    <div class="min-w-0">
                      <a :href="row.kind === 'repo' ? workAppUrl(row, 'landing') : workAppUrl(row, 'project')"
                         class="hover:text-primary" :class="row.kind === 'repo' ? 'font-mono font-semibold' : 'font-medium'"
                         x-text="row.label"></a>
                      <p x-show="row.path && row.path.toLowerCase() !== row.label.toLowerCase()" class="text-sm font-mono text-base-content/40 break-all" x-text="row.path"></p>
                    </div>
                  </div>
                  <div x-show="workParts(row).length" class="flex flex-wrap gap-x-5 gap-y-1 @2xl:pl-0" :class="row.kind === 'project' ? 'pl-14' : 'pl-7'" data-part="meta">
                    <template x-for="part in workParts(row)" :key="part.k">
                      <span class="contents">
                        <a x-show="part.href" :href="part.href" :target="part.out ? '_blank' : null" :rel="part.out ? 'noopener' : null" class="inline-flex items-center gap-1.5 text-base-content/70 hover:text-primary" :data-map-part="part.k">
                          <i class="ph text-lg" :class="part.icon"></i><span x-text="part.n"></span></a>
                        <button x-show="part.kind" type="button" @click="showProjectResearch(row, part.kind)" class="inline-flex items-center gap-1.5 text-base-content/70 cursor-pointer hover:text-primary" :data-map-part="part.k">
                          <i class="ph text-lg" :class="part.icon"></i><span class="tabular-nums" x-text="part.n"></span></button>
                        <span x-show="!part.href && !part.kind" class="inline-flex items-center gap-1.5 text-base-content/70" :data-map-part="part.k">
                          <i class="ph text-lg" :class="part.icon"></i><span class="tabular-nums" x-text="part.n"></span></span>
                      </span>
                    </template>
                  </div>
                </div>
              </template>
              <p x-show="workSources && !workRows.length" class="text-base text-base-content/50 py-4">No workspace matches this search.</p>
            </div>
          </section>
          <!-- Probes and Exploration are one section over two kinds of account. -->
          <section x-show="mapTab==='research' || mapTab==='exploration'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search"><i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="researchQ" data-find-noun="research account" :data-find-count="researchRows.length" placeholder="Research by title, path, repo or lifecycle" class="grow min-w-0"></label>
          <span x-show="mapTab !== 'exploration'" class="contents">${tally('probe', 'researchRows.length')}</span>
          <span x-show="mapTab === 'exploration'" class="contents">${tally('exploration', 'researchRows.length')}</span>
          <button x-show="researchProject" type="button" class="btn btn-sm btn-ghost max-w-full" @click="researchProject = ''" x-text="'Clear project: ' + researchProject"></button>
          <button type="button" class="btn btn-sm btn-ghost" @click="tapJob('declarations', () => readWork(true))" :disabled="workLoading">Refresh</button>`,
              repoStrip('researchRepoItems', 'researchRepo', "researchRepo = r.key; researchProject = ''"))}
            <p x-show="workLoading" class="text-base-content/60">Loading research…</p>
            <p x-show="workError" x-text="workError" class="text-error text-sm mb-3" role="status"></p>
            <p x-show="!hasToken()" class="text-sm text-base-content/60 mb-4">Showing Web Tools. Sign in to include your other repositories.</p>
            <p x-show="researchLeft" class="text-warning text-sm mb-3" :data-title-tip="researchLeft?.tip" x-text="researchLeft?.text"></p>
            <p x-show="!workLoading && !workError && !researchRows.length" class="text-base-content/60">No research accounts match this selection.</p>
            <div class="grid grid-cols-1 @lg:grid-cols-2 gap-3" data-pattern="card-grid" data-part="list">
              <template x-for="r in researchRows" :key="r.repo + ':' + r.path">
                <article class="rounded-xl border border-base-300 p-4 min-w-0 flex flex-col gap-2" data-part="item" data-map-research>
                  <div class="flex items-start gap-2 min-w-0">
                    <i class="ph text-lg mt-0.5 text-base-content/50 shrink-0" :class="/README\\.md$/i.test(r.path) ? 'ph-folder-simple' : 'ph-file-text'"></i>
                    <button type="button" @click="openResearchAccount(r)" class="font-semibold text-primary text-left hover:underline min-w-0" data-part="title" x-text="r.label"></button>
                    <a x-show="r.kind === 'probe'" :href="probeHref(r)" class="ml-auto shrink-0 cursor-pointer text-base-content/50 hover:text-primary" aria-label="Open the probe's page" data-map-research-page><i class="ph ph-arrow-square-out text-lg"></i></a>
                  </div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/60">
                    <span data-part="meta" x-text="r.repo.split('/').pop()"></span>
                    <span x-show="researchDate(r)" class="tabular-nums" data-part="meta" x-text="researchDate(r)"></span>
                    <span x-show="r.lifecycle" class="badge badge-sm badge-ghost" data-part="meta" data-map-research-lifecycle x-text="r.lifecycle"></span>
                    <a x-show="r.project" :href="r.project ? workAppUrl(r.project, 'project') : ''" class="text-primary hover:underline" data-part="links" x-text="r.project?.label"></a>
                  </div>
                  <div x-show="researchParts(r).length" class="flex flex-wrap gap-1.5" data-part="links" data-map-research-parts>
                    <template x-for="p in researchParts(r)" :key="p.key">
                      <button type="button" @click="openResearchPart(r, p)" class="badge badge-ghost gap-1 hover:badge-primary" :aria-label="'Open its ' + p.label">
                        <i class="ph" :class="p.icon"></i><span class="tabular-nums" x-text="p.files.length"></span><span x-text="p.files.length === 1 ? p.one : p.label"></span>
                      </button>
                    </template>
                  </div>
                  <p class="text-xs text-base-content/50 break-all" data-part="meta" x-text="r.path"></p>
                </article>
              </template>
            </div>
          </section>
          <!-- ── Checkouts: the repository checkouts on the Lenovo ──────────
               The gh folder's checkouts as the Lenovo companion last observed
               them (lib/alpineComponents/local-work.js, its checkouts pane),
               read from web-tools-private's background branch with a token.
               Mounted only while open. -->
          <section x-show="mapTab==='checkouts'" data-map-checkouts data-at="map-checkouts">
            <template x-if="mapTab==='checkouts'"><div x-data="localWork('checkouts')"></div></template>
          </section>
      `,

      workQ: '',
      researchQ: '',
      researchRepo: '',
      researchProject: '',
      // One recursive tree per declaring repository, keyed repo@ref: a
      // declaration names only its write-up, and the tree supplies the files
      // filed beside it. A tree that was not read is named in researchLeft.
      researchTrees: {}, researchLeft: null,
      validResearchEntry(r){ return window.WorkDeclarations.validResearch(r); },
      // The Projects tab's rows: every estate repository as a workspace of its
      // own, its declared projects under it. A repository's research counts
      // every account it declares, its projects' included. A repository whose
      // projects match the search keeps its own row as their heading.
      get workRows(){
        const held = window.hasWords(this.workQ), accounts = this.researchAccounts;
        const counts = rows => ({ probes: rows.filter(r => r.kind !== 'exploration').length,
          explorations: rows.filter(r => r.kind === 'exploration').length });
        return this.shownWorkSources.flatMap(s => {
          const c = s.config, own = accounts.filter(r => r.repo === s.repo), projects = this.workProjects(s);
          const folder = (dir, base = '') => typeof dir === 'string' && dir ? base + dir.replace(/^\/+|\/+$/g, '') : '';
          const raw = Object.fromEntries((Array.isArray(c.projects) ? c.projects : []).filter(p => p?.path).map(p => [p.path, p]));
          const root = { kind: 'repo', key: s.repo, repo: s.repo, ref: s.ref, path: '', label: s.repo.split('/').pop(),
            icon: typeof c.icon === 'string' ? c.icon : '', landing: !!c.landing, app: this.workAppPage(s), outpost: false,
            inbox: folder(c.inbox), projects: projects.length, ...counts(own) };
          const kids = projects.map(p => ({ ...p, kind: 'project', key: s.repo + ':' + p.path,
            // A project landing on the repository's own page adds no app.
            landing: p.landing && raw[p.path]?.landing !== c.landing,
            inbox: folder(raw[p.path]?.inbox), ...counts(own.filter(r => r.project?.path === p.path)) }));
          const hit = r => held(r.label, r.path, r.repo);
          const shown = kids.filter(hit);
          return hit(root) || shown.length ? [root, ...(hit(root) && !shown.length ? kids : shown)] : [];
        });
      },
      // The repository's own app where it names no landing: the app/ page its
      // manifest opens as an app view, and for the hub the app itself.
      workAppPage(s){
        const own = (Array.isArray(s.config.pages) ? s.config.pages : []).find(p => p?.appView && /^app\//.test(p.path || ''));
        return own ? s.repo + ':' + own.path : '';
      },
      workInbox(row){ return this.workInboxes[row.repo + '@' + (row.ref || 'main') + ':' + row.inbox]; },
      // The projects the rows show, for the toolbar's tally.
      get workProjectCount(){ return this.workRows.filter(r => r.kind === 'project').length; },
      // What a workspace has beyond its README, each part with where it opens.
      // Research splits by the tab that lists it: Probes or Exploration.
      workParts(row){
        const at = tab => this.workAppUrl(row, row.kind === 'project' ? 'project' : 'landing', tab);
        return [
          row.projects && { k: 'projects', n: window.plural(row.projects, 'project'), icon: 'ph-folder-simple' },
          (row.landing || row.app || row.key === this.hub()) && { k: 'app', n: 'App', icon: 'ph-app-window',
            href: row.landing ? at('app') : this.workAppHref(row.app) },
          row.inbox && this.workInbox(row) !== null && { k: 'inbox', n: ['Inbox', this.workInbox(row)].filter(x => x !== undefined).join(' '), icon: 'ph-tray', out: true,
            href: window.RepoAddress.github.tree(row.repo, row.ref || 'main', row.inbox) },
          row.outpost && { k: 'outpost', n: 'PowerShell outpost', icon: 'ph-terminal-window', href: at('outpost') },
          row.probes && { k: 'probes', n: window.plural(row.probes, 'probe write-up'), icon: 'ph-magnifying-glass', kind: 'probe' },
          row.explorations && { k: 'explorations', n: window.plural(row.explorations, 'exploration'), icon: 'ph-compass', kind: 'exploration' },
        ].filter(Boolean);
      },
      // The app at its opening view, or on one app page.
      workAppHref(page){
        const u = new URL(this.workAppUrl({ repo: this.hub() }, 'dashboard'));
        u.search = '';
        if (page) u.searchParams.set('app', page);
        if (window.MapUi.useRef() !== 'main') u.searchParams.set('use', window.MapUi.useRef());
        return u.href;
      },
      workIconSrc(row){
        return row.kind === 'project' ? (window.__app?.projectIconSrc?.(row.repo, row) || '') : '';
      },
      workGlyph(row){
        if (row.icon?.startsWith('ph-')) return row.icon;
        return row.kind === 'repo' ? 'ph-folder-simple' : 'ph-kanban';
      },
      // The repository strips' items (repoStrip): [{ key, label, n, title }],
      // key '' for All where the tab has an All, labels short, counts the
      // rows each repository holds on that tab.
      get researchRepoItems(){
        const n = repo => this.researchAccounts.filter(r => this.researchOnTab(r) && (!repo || r.repo === repo)).length;
        return [{ key: '', label: 'All', n: n('') },
          ...this.shownWorkSources.map(s => ({ key: s.repo, label: s.repo.split('/').pop(), n: n(s.repo), title: s.repo }))];
      },
      get researchRows(){
        const hit = window.hasWords(this.researchQ);
        return this.researchAccounts.filter(r => this.researchOnTab(r) && (!this.researchRepo || r.repo === this.researchRepo) &&
          (!this.researchProject || r.project?.path === this.researchProject) &&
          hit(r.label, r.path, r.repo, r.lifecycle));
      },
      // The Probes tab lists case studies too (docs/case-studies.md); Exploration lists its own.
      researchOnTab(r){ return this.mapTab === 'exploration' ? r.kind === 'exploration' : r.kind !== 'exploration'; },
      // The tab opens at its top: a row far down this list would otherwise
      // leave the reader among the cards, past the count and the filter.
      showProjectResearch(p, kind = 'probe'){
        this.researchRepo = p.repo; this.researchProject = p.path; this.researchQ = '';
        this.setTab(kind === 'exploration' ? 'exploration' : 'research');
        this.$nextTick(() => { const pane = this.$el.closest(MAP_PANE); if (pane) pane.scrollTop = 0; });
      },
      async loadResearchTrees(force = false){
        if (!window.ResearchParts) await window.gh.load('kits/research-parts.js');
        const at = s => s.repo + '@' + s.ref, holds = s => Array.isArray(s.config.research) && s.config.research.some(r => /(^|\/)README\.md$/i.test(r?.path || ''));
        const { unread } = await window.GH.readEach(this.shownWorkSources.filter(s => holds(s) && (force || !this.researchTrees[at(s)])), async s => {
          const tree = await new window.GH({ token: window.TOKEN, repo: s.repo, ref: s.ref }).req('git/trees/' + encodeURIComponent(s.ref) + '?recursive=1');
          if (tree.truncated) this.noteOf(new Error('GitHub cut the file list of ' + at(s) + ' short'), 'Some files beside its research are not listed');
          this.researchTrees[at(s)] = tree.tree.filter(e => e.type === 'blob').map(e => e.path);
        }, { where: 'Map: Research', what: 'file list of', id: at });
        this.researchLeft = window.GH.leftOut(unread, 'file list');
      },
      // A folder account's other files by kind: [{ key, label, icon, files }].
      // A single-file account has none.
      researchParts(r){
        return window.ResearchParts?.group(r.path, this.researchTrees[r.repo + '@' + r.ref]) || [];
      },
      openResearchPart(r, part){
        const dir = r.path.replace(/README\.md$/i, '');
        return this.openFileDeck(part.files.map(f => ({ path: r.repo === this.hub() ? f : r.repo + '@' + r.ref + ':' + f,
          subject: f.slice(dir.length) })), 0, { key: 'research:' + r.repo + ':' + dir + part.key,
          icon: part.icon, label: d => ({ title: d.subject }) });
      },
      researchDate(r){ return (r.path.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || ''; },
      // A probe's own page, at the version this view runs at, as textLabHref
      // reaches its page.
      probeHref(r){
        return this.componentDemoUrl({ path: 'pages/probe.html', query: 'src=' + encodeURIComponent(r.repo + (r.ref && r.ref !== 'main' ? '@' + r.ref : '') + ':' + r.path) });
      },
      openResearchAccount(r){
        const rows = this.researchRows;
        return this.openFileDeck(rows.map(a => ({ path: a.repo === this.hub() ? a.path : a.repo + '@' + a.ref + ':' + a.path, subject: a.label })),
          rows.findIndex(a => a.repo === r.repo && a.path === r.path), { key: 'research:' + rows.map(a => a.repo + '@' + a.ref + ':' + a.path).join('|'),
            icon: 'ph-magnifying-glass', label: d => ({ title: d.subject }) });
      },
      isResearchDocument(repo, path){
        if (/(^|\/)(research|probes)\//.test(path)) return true;
        return this.researchAccounts.some(r => r.repo === repo && (path === r.path ||
          (/\/README\.md$/i.test(r.path) && path.startsWith(r.path.slice(0, -9)))));
      },
    };
  });
}
if (window.Alpine?.data) registerMapProjects();
else document.addEventListener('alpine:init', registerMapProjects);
(window.__mapParts = window.__mapParts || {}).projects = true;
