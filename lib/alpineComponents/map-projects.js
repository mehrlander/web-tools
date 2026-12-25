// map-projects.js: the Map's Projects, Research and Exploration tabs, and the local checkouts (map.js, MAP_PARTS), in a file of their own.
// The projects, research accounts and explorations each repository declares in
// its .web-tools.json, read through kits/work-declarations.js.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapProjects() {
  Alpine.data('mapProjects', function () {
    const {
      useRef, tally, mapToolbar, repoStrip,
    } = window.MapUi;

  // Board reads already started, by repo@ref:path, kept outside the component
  // so a render that asks for a board never writes reactive state it read.
  const WORK_BOARDS = new Map();

    // Probes and Exploration share one control set; each section mounts it
    // in its own toolbar, so the toolbar stays that section's first child.
    const researchControls = `<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search"><i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="researchQ" data-find-noun="research account" :data-find-count="researchRows.length" placeholder="Research by title, path, repo or lifecycle" class="grow min-w-0"></label>
          <span x-show="mapTab !== 'exploration'" class="contents">${tally('probe', 'researchRows.length')}</span>
          <span x-show="mapTab === 'exploration'" class="contents">${tally('exploration', 'researchRows.length')}</span>
          <button x-show="researchProject" type="button" class="btn btn-sm btn-ghost max-w-full" @click="researchProject = ''" x-text="'Clear project: ' + (researchProject === '.' ? 'repository root' : researchProject)"></button>
          <button type="button" class="btn btn-sm btn-ghost" @click="loadWorkDeclarations(true)" :disabled="workLoading">Refresh</button>`;
    const researchRepoStrip = repoStrip('researchRepoItems', 'researchRepo', "researchRepo = r.key; researchProject = ''");

    return {
      init() { this.partOpened('projects', this); },
      tabAbout() {
        return { notes: [this.mapTab === 'projects' && 'A project gathers related work. Its research keeps questions and findings; its optional tracker records work to do.'] };
      },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'projects': case 'research': case 'exploration':
            P.push(this.loadWorkDeclarations()); break;
        }
        return Promise.all(P);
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
          <!-- One table of workspaces: each repository first, as the workspace
               its root tracker, inbox and loose research belong to, then its
               declared projects under it. Every row has the same columns, so
               the parts a workspace can carry read down a column and the open
               work compares on one scale. On a narrow pane the columns fold
               into lines under the name and each value takes its own label. -->
          <section x-show="mapTab==='projects'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="workQ" data-find-noun="project" :data-find-count="workProjectCount" placeholder="Projects by name, path or repo" class="grow min-w-0">
              </label>
              ${tally('project', 'workProjectCount')}
              <button type="button" class="btn btn-sm btn-ghost" @click="loadWorkDeclarations(true)" :disabled="workLoading">Refresh</button>`)}

            <p x-show="workLoading" class="text-base-content/60">Loading projects…</p>
            <p x-show="workError" x-text="workError" class="text-error text-sm mb-3" role="status"></p>
            <p x-show="!hasToken()" class="text-sm text-base-content/60 mb-4">Showing Web Tools. Sign in to include your other repositories.</p>
            <div class="flex flex-col" data-pattern="list" data-part="list" data-map-workspaces>
              <div class="hidden @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)_10.5rem_5rem] gap-x-6 px-2 pb-2 border-b border-base-300 text-sm text-base-content/50">
                <span>Workspace</span>
                <span>Open tasks</span>
                <span class="grid grid-cols-3 text-center"><span>App</span><span>Inbox</span><span>Outpost</span></span>
                <span class="text-right">Research</span>
              </div>
              <template x-for="row in workRows" :key="row.key">
                <div class="grid grid-cols-1 gap-1.5 px-2 py-2.5 border-b border-base-200 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)_10.5rem_5rem] @2xl:gap-x-6 @2xl:items-center"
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
                      <p x-show="row.path && row.path !== row.label" class="text-sm font-mono text-base-content/40 break-all" x-text="row.path"></p>
                    </div>
                  </div>
                  <!-- Open tasks: one bar per board on the fullest board's
                       scale, in progress first, then on deck, then blocked. -->
                  <div class="min-w-0 pl-7 @2xl:block @2xl:pl-0" :class="row.tracker ? '' : 'hidden'" data-part="meta">
                    <template x-if="workTasks(row)">
                      <a :href="workTrackerUrl(row)" class="group flex flex-col gap-1">
                        <span class="flex h-1.5 w-full overflow-hidden rounded-full bg-base-200">
                          <span class="h-full bg-primary" :style="{ width: workBar(row, 'doing') }"></span>
                          <span class="h-full bg-base-content/30" :style="{ width: workBar(row, 'deck') }"></span>
                          <span class="h-full bg-warning" :style="{ width: workBar(row, 'blocked') }"></span>
                        </span>
                        <span class="text-sm text-base-content/60 group-hover:text-primary" x-text="workTaskLine(row)"></span>
                      </a>
                    </template>
                    <a x-show="row.tracker && !workTasks(row)" :href="workTrackerUrl(row)"
                       class="text-sm text-base-content/60 hover:text-primary">Tracker</a>
                    <span x-show="!row.tracker" class="hidden @2xl:inline text-base-content/30">–</span>
                  </div>
                  <!-- Parts: fixed slots, so a column reads as which
                       workspaces have one. On a narrow pane only the parts a
                       row has are shown, each with its name. -->
                  <div class="flex-wrap gap-x-4 gap-y-1 pl-7 text-sm @2xl:grid @2xl:grid-cols-3 @2xl:gap-0 @2xl:pl-0 @2xl:text-center"
                       :class="workParts(row).some(p => p.on) ? 'flex' : 'hidden'" data-part="meta">
                    <template x-for="part in workParts(row)" :key="part.k">
                      <span :class="part.on ? '' : 'hidden @2xl:inline'">
                        <a x-show="part.on && part.href" :href="part.href" class="inline-flex items-center gap-1 text-base-content/60 hover:text-primary">
                          <i class="ph text-lg" :class="part.icon"></i><span class="@2xl:hidden" x-text="part.n"></span></a>
                        <span x-show="part.on && !part.href" class="inline-flex items-center gap-1 text-base-content/60">
                          <i class="ph text-lg" :class="part.icon"></i><span class="@2xl:hidden" x-text="part.n"></span></span>
                        <span x-show="!part.on" class="text-base-content/30">–</span>
                      </span>
                    </template>
                  </div>
                  <div class="pl-7 text-sm @2xl:block @2xl:pl-0 @2xl:text-right @2xl:text-base" :class="row.research ? '' : 'hidden'" data-part="links">
                    <button x-show="row.research" type="button" @click="showProjectResearch(row)"
                            class="text-base-content/70 hover:text-primary"><span class="tabular-nums" x-text="row.research"></span><span class="@2xl:hidden"> research</span></button>
                    <span x-show="!row.research" class="hidden @2xl:inline text-base-content/30">–</span>
                  </div>
                </div>
              </template>
              <p x-show="workSources && !workRows.length" class="text-base text-base-content/50 py-4">No workspace matches this search.</p>
            </div>
          </section>
          <section x-show="mapTab==='research'">
            ${mapToolbar(researchControls, researchRepoStrip)}
            <div x-html="researchPanel()"></div>
          </section>
          <section x-show="mapTab==='exploration'">
            ${mapToolbar(researchControls, researchRepoStrip)}
            <div x-html="researchPanel()"></div>
          </section>
          <!-- ── Checkouts: the repository checkouts on the Lenovo ──────────
               The gh folder's checkouts as the Lenovo companion last observed
               them (lib/alpineComponents/local-work.js, its checkouts pane),
               read from web-tools-private's background branch with a token.
               Mounted only while open. -->
          <section x-show="mapTab==='checkouts'" data-map-checkouts data-at="map-checkouts">
            ${mapToolbar(``)}
            <template x-if="mapTab==='checkouts'"><div x-data="localWork('checkouts')"></div></template>
          </section>
      `,

      workQ: '',
      researchQ: '',
      researchRepo: '',
      researchProject: '',
      // One recursive tree per declaring repository, keyed repo@ref: a
      // declaration names only its write-up, and the tree supplies the files
      // filed beside it. null while the read is out, [] when it failed.
      researchTrees: {},
      workTrackerTarget(item){
        const raw = item?.tracker;
        if (!raw || typeof raw !== 'string') return null;
        if (this.workPath(raw)) return { repo: item.repo, ref: item.ref || 'main', path: raw };
        const a = window.RepoAddress?.parse?.(raw);
        return a && this.workPath(a.path) ? { repo: a.repo, ref: a.ref || 'main', path: a.path } : null;
      },
      validResearchEntry(r){ return window.WorkDeclarations.validResearch(r); },
      get workProjectGroups(){
        const q = this.workQ.trim().toLowerCase(), accounts = this.researchAccounts;
        return this.shownWorkSources.map(s => ({ repo: s.repo, ref: s.ref,
          tracker: typeof s.config.tracker === 'string' ? s.config.tracker : '',
          projects: this.workProjects(s).filter(p => (p.label + ' ' + p.path + ' ' + p.repo).toLowerCase().includes(q))
            .map(p => ({ ...p, researchCount: accounts.filter(r => r.repo === p.repo && r.project?.path === p.path).length }))
        })).filter(g => !q || g.projects.length || g.repo.toLowerCase().includes(q));
      },
      // The Projects tab's rows: every estate repository as a workspace of its
      // own (its root tracker, its inbox, research filed under no project),
      // its declared projects under it, all on one set of columns so a glance
      // down a column compares workspaces. A repository whose projects match
      // the search keeps its own row as their heading.
      get workRows(){
        const q = this.workQ.trim().toLowerCase(), accounts = this.researchAccounts;
        return this.shownWorkSources.flatMap(s => {
          const c = s.config, short = s.repo.split('/').pop();
          const root = { kind: 'repo', key: s.repo, repo: s.repo, ref: s.ref, path: '', label: short,
            icon: typeof c.icon === 'string' ? c.icon : '', landing: false, outpost: false,
            inbox: typeof c.inbox === 'string' && !!c.inbox,
            tracker: this.workTrackerTarget({ repo: s.repo, ref: s.ref, tracker: c.tracker }) ? c.tracker : '',
            research: accounts.filter(r => r.repo === s.repo && !r.project).length };
          const kids = this.workProjects(s).map(p => ({ ...p, kind: 'project', key: s.repo + ':' + p.path,
            research: accounts.filter(r => r.repo === p.repo && r.project?.path === p.path).length }));
          const hit = r => !q || (r.label + ' ' + r.path + ' ' + r.repo).toLowerCase().includes(q);
          const shown = kids.filter(hit);
          return hit(root) || shown.length ? [root, ...(hit(root) && !shown.length ? kids : shown)] : [];
        });
      },
      // The projects the rows show, for the toolbar's tally.
      get workProjectCount(){ return this.workRows.filter(r => r.kind === 'project').length; },
      // Open tasks per board, read from the board's CSV twin (skills/tasks/SKILL.md:
      // board.csv beside board.md), once per repo@ref:path (WORK_BOARDS) and
      // stored outside the render that asked. null while unread or
      // unreadable, so a missing board reads as a dash, not as an empty one.
      workBoards: {},
      workTasks(row){
        const t = this.workTrackerTarget(row);
        if (!t || !/\.md$/.test(t.path)) return null;
        if (t.repo !== this.hub() && !this.hasToken()) return null;
        const file = t.path.replace(/\.md$/, '.csv'), key = t.repo + '@' + t.ref + ':' + file;
        if (!(key in this.workBoards)) {
          if (!WORK_BOARDS.has(key)) WORK_BOARDS.set(key, this.readWorkBoard(t.repo, t.ref, file));
          queueMicrotask(async () => {
            const counts = await WORK_BOARDS.get(key);
            if (!(key in this.workBoards)) this.workBoards[key] = counts;
          });
        }
        return this.workBoards[key] || null;
      },
      // window.Programs reads the board (alpineComponents/program.js), since a
      // program's page counts and lists the same rows.
      readWorkBoard(repo, ref, file){
        return window.Programs?.readBoard(repo, ref, file, this.hasToken() ? window.TOKEN : '') || Promise.resolve(null);
      },
      // The fullest open board sets the bar's scale, so bars compare down the column.
      get workTaskMax(){
        return Math.max(1, ...Object.values(this.workBoards).filter(Boolean).map(b => b.deck + b.doing + b.blocked));
      },
      workBar(row, part){
        const b = this.workTasks(row);
        return b ? (100 * b[part] / this.workTaskMax).toFixed(1) + '%' : '0%';
      },
      workTaskLine(row){
        const b = this.workTasks(row);
        if (!b) return '';
        const line = [[b.doing, 'in progress'], [b.deck, 'on deck'], [b.blocked, 'blocked']]
          .filter(([n]) => n).map(([n, w]) => n + ' ' + w).join(' · ');
        return line || 'none open';
      },
      // The parts a workspace can carry beyond its README, in fixed slots:
      // a landing app, an inbox for deposits, a PowerShell outpost.
      workParts(row){
        const at = tab => row.kind === 'project' ? this.workAppUrl(row, 'project', tab) : '';
        return [
          { k: 'app', n: 'App', icon: 'ph-app-window', on: row.landing, href: at('app') },
          { k: 'inbox', n: 'Inbox', icon: 'ph-tray', on: row.inbox, href: '' },
          { k: 'outpost', n: 'Outpost', icon: 'ph-terminal-window', on: row.outpost, href: at('outpost') },
        ];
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
        const q = this.researchQ.trim().toLowerCase();
        return this.researchAccounts.filter(r => this.researchOnTab(r) && (!this.researchRepo || r.repo === this.researchRepo) &&
          (!this.researchProject || this.researchIn(r, this.researchProject)) &&
          (r.label + ' ' + r.path + ' ' + r.repo + ' ' + (r.lifecycle || '')).toLowerCase().includes(q));
      },
      // A project's path, or '.' for the repository root: research filed under
      // no project, which is what a repository's row in Projects counts.
      // The Probes tab lists case studies too (docs/case-studies.md); Exploration lists its own.
      researchOnTab(r){ return this.mapTab === 'exploration' ? r.kind === 'exploration' : r.kind !== 'exploration'; },
      researchIn(r, project){ return project === '.' ? !r.project : r.project?.path === project; },
      showProjectResearch(p){
        this.researchRepo = p.repo; this.researchProject = p.path || '.'; this.researchQ = '';
        const hasProbe = this.researchAccounts.some(r => r.repo === p.repo && this.researchIn(r, this.researchProject) && r.kind !== 'exploration');
        this.setTab(hasProbe ? 'research' : 'exploration');
      },
      workTrackerUrl(item){
        if (item.path && this.workPath(item.tracker)) return this.workAppUrl(item, 'project', 'board');
        const t = this.workTrackerTarget(item);
        return t ? window.RepoAddress.github.blob(t.repo, t.ref, t.path) : '';
      },
      async loadResearchTrees(){
        if (!window.ResearchParts) await window.gh.load('kits/research-parts.js');
        for (const s of this.shownWorkSources) {
          const k = s.repo + '@' + s.ref;
          if (k in this.researchTrees) continue;
          if (!(Array.isArray(s.config.research) && s.config.research.some(r => /(^|\/)README\.md$/i.test(r?.path || '')))) continue;
          this.researchTrees[k] = null;
          try {
            const tree = await new window.GH({ token: window.TOKEN, repo: s.repo, ref: s.ref })
              .req('git/trees/' + encodeURIComponent(s.ref) + '?recursive=1');
            this.researchTrees[k] = (tree?.tree || []).filter(e => e.type === 'blob').map(e => e.path);
          } catch { this.researchTrees[k] = []; }
        }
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
        const src = r.repo + (r.ref && r.ref !== 'main' ? '@' + r.ref : '') + ':' + r.path;
        const ref = useRef();
        return ref && ref !== 'main'
          ? '../pages/toss-render.html#gh=' + this.hub() + '@' + ref + ':pages/probe.html?src=' + encodeURIComponent(src)
          : '../pages/probe.html#src=' + encodeURIComponent(src);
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
      // The body under the shared toolbar (researchControls holds the search,
      // repository scope, count, project filter and Refresh).
      researchPanel(){
        return `<p x-show="workLoading" class="text-base-content/60">Loading research…</p>
        <p x-show="workError" x-text="workError" class="text-error text-sm mb-3" role="status"></p>
        <p x-show="!hasToken()" class="text-sm text-base-content/60 mb-4">Showing Web Tools. Sign in to include your other repositories.</p>
        <p x-show="!workLoading && !workError && !researchRows.length" class="text-base-content/60">No research accounts match this selection.</p>
        <div class="grid grid-cols-1 @lg:grid-cols-2 gap-3" data-pattern="card-grid" data-part="list"
             x-effect="(mapTab === 'research' || mapTab === 'exploration') && shownWorkSources.length && loadResearchTrees()">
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
        </div>`;
      },
    };
  });
}
if (window.Alpine?.data) registerMapProjects();
else document.addEventListener('alpine:init', registerMapProjects);
(window.__mapParts = window.__mapParts || {}).projects = true;
