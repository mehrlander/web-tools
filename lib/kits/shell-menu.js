// kits/shell-menu.js: the menu of a repository and of its kin (window.ShellMenu): what can
// be done to one, its places on GitHub, the switchers among the repositories, the
// projects and the programs, and a view's own rows. alpineComponents/repo-menu.js draws
// the rows this lists.
//
// A trigger calls toggleRepoMenu or hoverRepoMenu, which are the page's: they hold the
// trigger's element and the hover's clock, and anchorMenu places this menu and the
// Activity view's own.
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellMenu = {
  seats: () => ({
    menu: `
      <!-- The shared repo menu: actions from a sidebar row, GitHub destinations from the
           Repos grid, or both from Activity's repo chip. Fixed, from the trigger's rect, and
           mounted out here past <aside>, because the rows' own column scrolls and would clip
           it; z-[55] clears the drawer that opens it.
           Entering the panel cancels the countdown the trigger's mouseleave started, so the
           way across the gap does not close it. -->
      <div x-show="repoMenuAt" x-cloak @click.outside="repoMenuAt = null" data-at-open="repo-menu-open"
           @mouseenter="cancelMenuClose()" @mouseleave="hoverLeaveMenu()"
           class="fixed z-[55] max-h-[60vh] overflow-y-auto rounded-lg border border-base-300 bg-base-100 shadow-lg"
           :style="repoMenuStyle">
        <div x-data="repoMenu()" @repo-menu-done="repoMenuAt = null"></div>
      </div>`,
  }),
  members({ notify }) {
    return {
      // Flip one repo and write the registry back (kits/repo-config.js).
      async toggleRepoHidden(repo){
        if (!this.hasToken() || !repo) return;
        this.closeRepoMenu();
        const hide = !this.isRepoHidden(repo);
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.REGISTRY_REPO, ref: 'main' });
          let list = [];
          await window.RepoConfig.patch(reg, (cfg) => {
            list = (Array.isArray(cfg.hidden) ? cfg.hidden : []).filter(x => typeof x === 'string' && x !== repo);
            if (hide) list.push(repo);
            list.sort();
            // An empty list is dropped rather than written as []: the field means
            // "these are hidden", and a repo hiding nothing should read as a config
            // that never mentioned hiding.
            if (list.length) cfg.hidden = list; else delete cfg.hidden;
          }, (hide ? 'Hide ' : 'Show ') + repo + ' on the estate via Web Tools');
          this._hiddenOverride = list;
          this.estateHidden = [...list];
          await this.loadEstateSidebar();
          // The Repos grid reads the same cache on its own clock, so tell it the
          // list moved rather than waiting for the crawl that will confirm it.
          document.dispatchEvent(new CustomEvent('web-tools:hidden-changed', { detail: { repo, hidden: hide } }));
          notify((hide ? 'Hidden: ' : 'Showing: ') + repo, 'alert-success', 'check');
        } catch (e) {
          notify('Could not update the hide list: ' + (e?.message || e), 'alert-error', 'warning');
        }
      },
      // The project's folder on GitHub (lib/kits/github-links.js does the encoding, so
      // a branch with slashes in its name survives). The ref follows what a tap on
      // the row itself would browse: the browsed ref for the open repo, the
      // default branch otherwise.
      projectGithubUrl(repo, p){
        if (!window.GithubLinks) return '';
        const s = Alpine.store('browser');
        const open = repo === s.repo;
        const ref = open && s.ref && s.ref !== s.defaultRef ? s.ref : '';
        return window.GithubLinks.pathUrl(repo, p.path, ref);
      },
      // A satellite row is a head row too, since its label is a repo name, which
      // is all `head` means; `child` indents it under its parent's row.
      get estateRepoMenuItems(){
        const current = Alpine.store('browser').repo;
        return this.estateSwitcherRows.map(r => ({
          key: 'repo:' + r.repo,
          label: r.short,
          title: r.child ? r.repo + ': satellite of ' + (r.host.split('/')[1] || r.host) + (r.hint ? ' › ' + r.hint : '') : r.repo,
          icon: r.child ? 'ph-planet' : (r.icon || 'ph-folder-simple'),
          markHtml: r.child ? '' : this.repoMarkHtml(r, { cls: 'text-sm', color: 'text-base-content/70' }),
          current: r.repo === current,
          head: true,
          child: !!r.child,
          hint: r.hint || '',
          run: () => {
            this.closeRepoMenu();
            if (r.repo !== current) this.openPinned(r.repo);
          },
        }));
      },
      // The repo menu's rows (lib/alpineComponents/repo-menu.js draws them). A head row
      // names a place and opens it: the repository under this app's mark, then under
      // GitHub's, with the places inside it below. A row the caller adds is bold, above the
      // first rule. The GitHub keys take a gh: prefix, since a repeated key drops a row
      // from the loop.
      // Where every row leaves the app, the out-arrows are left out. Opens on hover where
      // the pointer can (hoverRepoMenu), after 140 ms, and closes 220 ms after the pointer
      // leaves the trigger and the panel; a second tap on the trigger closes it.
      get repoMenuItems(){
        if (this.menuKind === 'github') return this.githubMenuItems;
        if (this.menuKind === 'projects') return this.projectMenuItems;
        if (this.menuKind === 'programs') return this.programMenuItems;
        // The Program view's views, opened from the Map's mark on its masthead:
        // every row is the caller's, each with its own run.
        if (this.menuKind === 'views') return this.menuExtra;
        if (this.menuKind === 'repos') return this.estateRepoMenuItems;
        if (this.menuKind !== 'repo') return [...this.menuExtra, ...this.repoActionItems];
        // The repository twice, under this app's mark and GitHub's, then the places inside
        // GitHub.
        const repo = this.menuRepo;
        const short = repo.split('/')[1] || repo;
        const [ghHome, ...ghRest] = this.githubMenuItems.map(r => ({ ...r, key: 'gh:' + r.key }));
        return [
          ...this.menuExtra,
          { key: 'open', head: true, label: short, mark: 'app',
            title: 'Open ' + repo + ' here' },
          ghHome && { ...ghHome, head: true, label: short, icon: 'ph-github-logo',
                      title: repo + ' on GitHub' },
          ...ghRest,
        ].filter(Boolean);
      },
      // The project switcher: the repository's own front, then every project its manifest
      // declares. A project opens on the tab in view when every project has it (Overview,
      // Docs, Files), else on its Overview.
      get projectMenuItems(){
        const repo = this.menuRepo;
        const tab = ['overview', 'docs', 'files'].includes(this.projectTab) ? this.projectTab : 'overview';
        const open = this.project;
        return [
          { key: 'open', head: true, label: repo.split('/')[1] || repo, mark: 'app', title: 'Open ' + repo + ' here' },
          ...this.repoProjects(repo).map(p => ({ key: 'project:' + p.path, label: p.label, title: p.path,
            icon: this.projectGlyph(p), img: this.projectIconSrc(repo, p), current: p.path === this.projectPath,
            run: () => this.goProject(p.path, tab) })),
          // The open project's own door, which the masthead no longer draws: its
          // folder on GitHub.
          open && { key: 'project-github', label: open.label + ' on GitHub', icon: 'ph-github-logo', external: true,
                    url: this.projectGithubUrl(repo, open), title: open.path + ' on GitHub' },
        ].filter(Boolean);
      },
      // The Program view's switcher, opened from the program mark: every program
      // under its own icon and nothing else, the open one's label in primary. A
      // program opens on the tab in view where it has one.
      get programMenuItems(){
        const open = this.view === 'program' ? this.sidebarPrograms.find(p => p.name === this.programName) : null;
        return this.sidebarPrograms.map(p => ({ key: 'program:' + p.key, label: p.label, title: p.path || p.name,
          icon: p.icon, img: window.Programs?.iconSrc(p) || '', current: !!open && p.key === open.key,
          run: () => this.goProgram(p.name, this.programTab) }));
      },
      // Rows the caller adds for this opening, each with its own `run`: Activity's chip
      // adds "Show only this repo". On the actions and repo menus, and all there is on the
      // views menu.
      menuExtra: [],
      // What is done TO a repository, not inside one. Hide writes the registry; its row
      // serves showing too, from the sidebar, the card and the Hidden section.
      get repoActionItems(){
        const repo = this.menuRepo;
        const hidden = this.isRepoHidden(repo);
        const member = hidden || this.estateConfigs?.[repo]?.estate === true;
        return [
          { key: 'config', label: 'Config', icon: 'ph-gear-six' },
          this.menuRepoOutbox && { key: 'outbox', label: 'Open outbox', icon: 'ph-tray-arrow-up' },
          { key: 'copy', label: 'Copy browse link', icon: 'ph-link' },
          this.hasToken() && member && {
            key: 'hide',
            label: hidden ? 'Show on the estate' : 'Hide from the estate',
            icon: hidden ? 'ph-eye' : 'ph-eye-closed',
            title: hidden
              ? 'Put ' + repo + ' back on the sidebar and the Repos grid'
              : 'Keep ' + repo + ' off the estate lists (registry hide list; reversible)',
            run: () => this.toggleRepoHidden(repo),
          },
        ].filter(Boolean);
      },
      // Where the menu's repo lives on GitHub (lib/kits/github-links.js). The ref rides
      // along only for the OPEN repo, since a ref is meaningless for one you are
      // not browsing.
      get githubMenuItems(){
        const repo = this.menuRepo;
        if (!repo || !window.GithubLinks) return [];
        const s = Alpine.store('browser');
        const open = repo === s.repo;
        return window.GithubLinks.rows(repo, {
          ref: open ? s.ref : '', defaultRef: open ? s.defaultRef : '',
        });
      },
      // A repo's declared outbox, from the config cache the estate already holds:
      // the folder it stages material in for others to pull. Menu-only, so a repo
      // that declares none simply has no row, and no read is spent asking.
      get menuRepoOutbox(){
        const cfg = this.estateConfigs?.[this.menuRepo];
        return (cfg && window.RepoAddress) ? window.RepoAddress.box(cfg, 'outbox', this.menuRepo) : null;
      },
      // `kind` picks the item list ('actions' by default, 'github' for the button
      // beside it); `opts` reaches anchorMenu, so a trigger at the left edge of its
      // row can ask for align:'left' (the Activity view's repo chip does).
      openRepoMenu(repo, ev, kind = 'actions', opts = {}){
        this.crumbMenu = false;
        this.menuRepo = repo;
        this.menuKind = kind;
        this.menuExtra = kind !== 'github' && Array.isArray(opts.extra) ? opts.extra : [];
        // A rule takes height too, so the measure that decides whether the panel
        // fits below the trigger allows for the ones that will actually be drawn
        // (above a head row that does not follow another head row).
        const items = this.repoMenuItems;
        const rules = items.filter((r, i) => r.head && i && !items[i - 1]?.head).length;
        this.repoMenuAt = this.anchorMenu(ev, items.length + rules * 0.5, opts);
        // The Activity view runs a second anchored panel of its own, so announce
        // the open rather than have every caller remember to put the other one
        // away. Announced HERE, at the moment of opening, not when a hover starts:
        // a pointer merely passing over a trigger should close nothing.
        document.dispatchEvent(new CustomEvent('web-tools:repo-menu-open'));
      },
      async runRepoMenu(key){
        const repo = this.menuRepo;
        if (!repo) return;
        // Dispatch reads the ROW, not the key, since the combined list mixes three
        // kinds: a contributed row brings its own handler, a GitHub row carries a
        // url and leaves the app, and the rest fall through to the shell's own
        // navigation below.
        const row = this.repoMenuItems.find(r => r.key === key);
        if (typeof row?.run === 'function'){ row.run(); return; }
        if (row?.url){ window.open(row.url, '_blank', 'noopener'); return; }
        if (key === 'config' && repo !== Alpine.store('browser').repo) return this.openRepoDialog(repo);
        if (key === 'copy'){
          const url = location.origin + location.pathname + '?repo=' + encodeURIComponent(repo);
          if (await window.copy.text(url)) notify('Browse link copied', 'alert-success', 'check'); else notify('Could not copy the link');
          return;
        }
        // What is left acts INSIDE a repo, so make it the open one first.
        await this.ensureBrowser(repo);
        if (Alpine.store('browser').repo !== repo) return;
        if (key === 'outbox'){
          this.openFolder(this.menuRepoOutbox?.dir || '');
          return;
        }
        if (key === 'config') this.goConfig();
        else if (key === 'open') this.goLanding();
      },
    };
  },
};
