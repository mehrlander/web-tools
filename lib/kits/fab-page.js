// kits/fab-page.js: the floor panel's Page tab, the branches and merges that change the page in view (window.FabPage).
// Pending branches, open pull requests first; what landed on the page lately; and
// the older branches whose copy differs, scanned on request.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  branches: {
    template: 'inline', pattern: 'list',
    departs: 'Three lists under headings (Pending, Recently landed, older branches collapsed) with two item shapes, rather than one list in groups.',
    loaders: ['loadFloorBranches', '_floorFirstRead', '_floorActRead', '_floorLandedRead', 'floorOlderToggle', '_loadPageBranches', '_floorTouchRead'],
    parts: [
      { part: 'List', fields: [
        { field: 'page in view', kind: 'browser', from: 'repo:path of the page' },
        { field: 'older branch count', kind: 'derived', from: 'the older branches' },
      ] },
      { part: 'Item', fields: [
        { field: 'open pull requests', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls?state=open', key: '[].{number,head.ref,head.sha,updated_at}' },
        { field: 'recent branch paths', kind: 'file', from: 'mehrlander/web-tools-private:state/activity/{owner}__{repo}.json', key: 'scan.branches[].{name,sha,date,paths}' },
        { field: 'recent branches, whole-estate file', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}' },
        { field: 'branches holding the page', kind: 'endpoint', from: 'POST /graphql (BranchesForPath)', key: 'repository.refs.nodes[].{name,committedDate,file(path).oid}' },
        { field: 'touches the page', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/compare/{base}...{branch}', key: 'files[].filename' },
        { field: 'open pull request files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}/files', key: '[].filename' },
        { field: 'landed pull requests', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits?path={path}&since={date}', key: '[].{sha,commit.message}' },
      ] },
      { part: 'Title', fields: [
        { field: 'branch name', kind: 'endpoint', from: 'POST /graphql (BranchesForPath)', key: 'refs.nodes[].name' },
        { field: 'landed pull request itself', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}', key: 'number, title, body, merged_at' },
        { field: 'landed pull request number', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}/pulls', key: 'number' },
      ] },
      { part: 'Meta', fields: [
        { field: 'stranded badge', kind: 'file', from: 'mehrlander/web-tools-private:state/activity/{owner}__{repo}.json', key: 'scan.branches[].group' },
        { field: 'current badge', kind: 'browser', from: 'memory:the ref in view' },
        { field: 'age', kind: 'derived', from: 'committedDate' },
        { field: 'pull request number', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls?state=open', key: '[].number' },
        { field: 'pull request state', kind: 'file', from: 'mehrlander/web-tools-private:state/activity/{owner}__{repo}.json', key: 'branchPRs[].{state,draft}' },
        { field: 'merge date', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}/pulls', key: 'merged_at' },
      ] },
      { part: 'Summary', fields: [
        { field: 'pull request title', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls?state=open', key: '[].title' },
        { field: 'landed guide line', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}/pulls', key: 'body, else title' },
      ] },
      { part: 'Links', fields: [
        { field: 'walkthrough', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}/pulls', key: 'body Walkthrough link' },
      ] },
    ],
    models: [
      { row: 'One branch that changes the page in view and is not on the default branch, or an older branch whose copy of the page differs.',
        key: 'the branch name in the repository of the page in view',
        base: ['GET /repos/{owner}/{repo}/pulls?state=open', 'mehrlander/web-tools-private:state/activity/{owner}__{repo}.json', 'mehrlander/web-tools-private:state/activity.json', 'POST /graphql (BranchesForPath)'],
        joined: {
          'memory:the ref in view': 'branch name',
          'GET /repos/{owner}/{repo}/pulls/{number}/files': 'pull request number',
          'GET /repos/{owner}/{repo}/compare/{base}...{branch}': 'branch name',
        },
        note: { 'mehrlander/web-tools-private:state/activity.json': 'the repository\'s entry, used in place of its own file when the panel or the app already holds the whole file' },
        cache: {
          'GET /repos/{owner}/{repo}/pulls/{number}/files': 'indexedDB:web-tools-kept-files/blobs',
          'GET /repos/{owner}/{repo}/compare/{base}...{branch}': 'indexedDB:web-tools-kept-files/blobs',
        },
      },
      { list: 'landed', label: 'Recently landed',
        row: 'One pull request merged in the last 14 days that changed the page in view.',
        key: 'the pull request number in the repository of the page in view',
        base: ['GET /repos/{owner}/{repo}/commits?path={path}&since={date}'],
        joined: {
          'GET /repos/{owner}/{repo}/pulls/{number}': 'pull request number in the commit message',
          'GET /repos/{owner}/{repo}/commits/{sha}/pulls': 'commit sha',
        },
        cache: {
          'GET /repos/{owner}/{repo}/pulls/{number}': 'indexedDB:web-tools-kept-files/blobs',
          'GET /repos/{owner}/{repo}/commits/{sha}/pulls': 'indexedDB:web-tools-kept-files/blobs',
        },
      },
    ],
    outside: {
      'repo:path of the page': 'the page in view, which every row is about',
    },
  },
}; // FLOOR_ANATOMY end

// One row of the floor's Branches page, a branch `b` from floorSorted: a tap
// renders the page at that branch, as the ref bar's dropdown does. Pending
// and the older list draw the same row.
const FLOOR_BRANCH_ROW = `
                    <li class="min-w-0" data-fab-floor-branch>
                      <button type="button" @click="goToRef(b.name)" :disabled="b.name === viewingRef"
                              :aria-label="'Render this page at ' + b.name"
                              class="flex w-full min-w-0 flex-col gap-0.5 px-2.5 py-2 text-left hover:bg-base-200 disabled:cursor-default"
                              :class="b.name === viewingRef ? 'bg-warning/10' : ''">
                        <span class="flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-git-branch shrink-0 text-sm text-base-content/50"></i>
                          <span class="min-w-0 truncate font-mono text-sm font-semibold" x-text="b.name"></span>
                          <span x-show="b.stranded" class="badge badge-xs badge-warning shrink-0" data-title-tip="Stranded: the Activity view's verdict, work that is not on the default branch and has gone quiet">stranded</span>
                          <span x-show="b.name === viewingRef" class="badge badge-xs badge-outline shrink-0">current</span>
                          <span x-show="b.ago" class="ml-auto shrink-0 text-xs text-base-content/50 whitespace-nowrap" x-text="b.ago" :data-title-tip="b.date"></span>
                        </span>
                        <span class="flex items-center gap-1.5 min-w-0 pl-5 text-xs">
                          <template x-if="b.prRow">
                            <span class="contents">
                              <span class="shrink-0 font-mono" x-text="'#' + b.prRow.number"></span>
                              <span class="badge badge-xs badge-soft shrink-0" :class="b.prRow.cls" x-text="b.prRow.label"></span>
                              <span class="min-w-0 truncate text-base-content/70" x-text="b.prRow.title"></span>
                            </span>
                          </template>
                          <span x-show="!b.prRow" class="text-base-content/50 italic" x-text="floorPrsUnread ? 'pull request not read' : 'no pull request'"></span>
                        </span>
                      </button>
                    </li>
`;

// The list of open pull requests, as a line names it when it was not read.
const OPEN_PRS = 'open pull requests';

window.FabPage = {
  joined() {
    this.floorPartHandle('branches', {
      refresh: () => this.loadFloorBranches(true),
      busy: () => this.floorFirstLoading || this.floorScanBusy || this.floorLandedBusy,
    });
  },
  // The tab is about the page in view, so it follows it.
  subjectChanged() { if ([this.bottom, this.floorDocked].includes('branches')) this.$nextTick(() => this.loadFloorBranches()); },
  seats: () => ({ page: `
              <!-- THE PAGE'S PAGE, first on the track since 2026-12-14 under
                   the page pill (FLOOR_PAGE_FACE), and the Branches page
                   before that (owner, 2026-12-08: "feature branch
                   activity not yet merged ... it gets to what we do with
                   stranded work"): Pending, the branches whose own commits
                   change this page and are not on the default branch, open
                   PRs first; Recently landed, the PRs merged in the last
                   MERGED_DAYS days that changed it; and, collapsed, the older
                   branches whose copy merely differs, scanned only when the
                   expander is tapped. floorSorted and the loaders above it
                   (loadFloorBranches) say where each answer comes from. -->
                <div class="flex items-center gap-1.5 px-1 pb-1.5 min-w-0 text-xs">
                  <i class="ph ph-file shrink-0 text-sm text-base-content/50"></i>
                  <span class="min-w-0 truncate font-mono text-base-content/70" x-text="(repo ? repo + ':' : '') + (path || 'no page')"></span>
                </div>
                <div data-shown="empty" x-show="!floorFirstLoading &amp;&amp; floorBranchesNote" class="px-1 py-1 text-sm text-base-content/60" x-text="floorBranchesNote"></div>
                <div x-show="!floorFirstLoading &amp;&amp; floorLeft" class="px-1 py-1 text-sm text-error" x-text="floorLeft?.text" :data-title-tip="floorLeft?.tip || null" data-fab-floor-left></div>
                <div x-show="floorBranches.length" class="px-1 pb-1 text-xs font-semibold text-base-content/60" data-fab-floor-pending-head>Pending · not on the default branch</div>
                <ul x-show="floorBranches.length" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                  <template x-for="b in floorBranches" :key="'fb-' + b.name">${FLOOR_BRANCH_ROW}</template>
                </ul>
                <div x-show="floorFirstLoading" class="flex justify-center py-3" data-fab-floor-first-dots><span class="loading loading-dots loading-md opacity-50"></span></div>
                <div x-show="floorLanded.length" class="px-1 pt-3 pb-1 text-xs font-semibold text-base-content/60" data-fab-floor-landed-head
                     x-text="'Recently landed · last ' + MERGED_DAYS + ' days'"></div>
                <ul x-show="floorLanded.length" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                  <template x-for="l in (floorLandedOpen ? floorLanded : floorLanded.slice(0, FLOOR_LANDED))" :key="'fl-' + l.pr">
                    <li class="flex items-center gap-1.5 min-w-0 px-2.5 py-2 text-xs" data-fab-floor-landed>
                      <a :href="prUrl(l.number)" @click="floorLink($event, prUrl(l.number))" class="shrink-0 font-mono link link-hover cursor-pointer" x-text="'#' + l.number"
                         :data-title-tip="'Open ' + pagePr({ repo, number: l.number }) + ' on the branch page'"></a>
                      <span class="min-w-0 truncate text-base-content/70" x-text="l.summary || l.title" :data-title-tip="l.title"></span>
                      <a x-show="l.walk" :href="l.walk" @click.prevent="_walkGo(l.walk)" class="shrink-0" aria-label="Open its walkthrough" data-title-tip="Open its walkthrough"><i class="ph ph-eye text-sm text-primary"></i></a>
                      <span class="ml-auto shrink-0 text-base-content/50 whitespace-nowrap" x-text="pageDate(l.at)" :data-title-tip="l.at"></span>
                    </li>
                  </template>
                </ul>
                <button x-show="floorLanded.length > FLOOR_LANDED" type="button" @click="floorLandedToggle()" data-fab-floor-landed-more
                        class="flex w-full items-center gap-1 px-1 py-1 text-left text-xs text-base-content/60 hover:text-base-content">
                  <i class="ph text-sm" :class="floorLandedOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                  <span x-text="floorLandedOpen ? 'Show the newest ' + FLOOR_LANDED : floorLandedMore ? 'Show more merged in the window' : 'Show all ' + floorLanded.length + ' merged in the window'"></span>
                </button>
                <div x-show="floorLandedError" class="px-1 py-1 text-sm text-error" x-text="floorLandedError" data-fab-floor-landed-left></div>
                <button x-show="floorFirstFor === repo + '|' + path" type="button" @click="floorOlderToggle()" data-fab-floor-older
                        :aria-expanded="floorOlderShown ? 'true' : 'false'"
                        class="mt-2 flex w-full items-center gap-1 px-1 py-1 text-left text-xs text-base-content/60 hover:text-base-content">
                  <i class="ph text-sm" :class="floorOlderShown ? 'ph-caret-down' : 'ph-caret-right'"></i>
                  <span x-text="floorOlderLabel"></span>
                  <span x-show="floorScanBusy" class="loading loading-dots loading-xs opacity-50"></span>
                </button>
                <ul x-show="floorOlder.length &amp;&amp; floorOlderShown" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                <template x-for="b in (floorOlderShown ? floorOlder : [])" :key="'fb-' + b.name">${FLOOR_BRANCH_ROW}</template>
                </ul>` }),
  members() {
    let sorted = null;   // what floorSorted last worked out, and from what
    return {
      // THE BRANCHES SUBJECT answers two questions about the page in view:
      // what work on it is not on the default branch yet (Pending), and what
      // landed on it lately (Recently landed). Everything else the branch scan
      // flags stays one tap away under "older branches".
      //
      // FIRST DRAW (_floorFirstRead) reads two things, side by side: the open
      // pull requests and this repo's activity entry. Its Pending holds
      //   - each open PR (the newest FLOOR_OPEN_PRS) whose files include the
      //     page, whatever its age;
      //   - each branch the crawl kept whose tip is newer than
      //     FLOOR_RECENT_DAYS, not landed, whose last PR did not merge or
      //     close, and whose changes against the default branch include the
      //     page, read from the crawl's path list, else a compare (at most
      //     FLOOR_COMPARES).
      // FLOOR_RECENT_DAYS is 14: Recently landed's window (MERGED_DAYS), and
      // inside the crawl's path lists, which reached 17 days back on
      // 2026-12-18; PR-less candidates on web-tools fell from 115 inside two
      // weeks to 7 in weeks three and four. The whole branch scan, five
      // serial GraphQL pages on web-tools, waits for a tap on the expander
      // (floorOlderToggle), which then runs the classification below over it.
      //
      // The candidates are the ref bar's branch scan (loadPageBranches): the
      // branches whose tip holds a different copy of the page. That blob test
      // alone overcounts, since a branch cut before main last changed the page
      // differs without touching it (372 rows on app/index.html, 2026-12-08).
      // So a candidate is Pending only when its own commits touch the page:
      //   - with an open PR, when the PR's changed files include the path
      //     (kits/pulls.js), whether or not the scan reached the PR's branch;
      //   - without one, when the three-dot compare of the default branch and
      //     the branch lists the path, read only for a branch whose tip is
      //     newer than FLOOR_CUTOFF_DAYS and whose last PR did not merge or
      //     close, at most FLOOR_COMPARES of them per scan.
      // Recently landed is read about this one file (_floorLandedRead): the
      // default branch's commits that changed the path in the last
      // MERGED_DAYS days, each mapped to the merged PR that brought it in.
      // floorAct is the activity cache's entry for this repo: its scan group
      // (BranchStatus.classify) marks a branch landed or stranded, and its
      // any-state PR index (branchPRs) names a PR that merged or closed.
      FLOOR_CUTOFF_DAYS: 30,
      FLOOR_RECENT_DAYS: 14,
      FLOOR_COMPARES: 20,
      FLOOR_OPEN_PRS: 40,
      // Recently landed: how many rows show folded, and whether the reader has
      // unfolded the rest.
      FLOOR_LANDED: 6, floorLandedOpen: false,
      floorAct: null, floorActFor: '',
      floorTouch: {}, floorTouchFor: '', floorTouchScanFor: '',
      floorPulls: [], floorOlderOpen: false,
      floorFirst: [], floorFirstFor: '', floorFirstLoading: false,
      floorScanFor: '', floorScanBusy: false, floorScanError: '',
      // What the first draw could not read (gh-api.js, leftOut), for the page
      // floorFirstFor names.
      floorUnread: [],
      async loadFloorBranches(force) {
        if (!this.open) { this.detect(); this.refreshLayers(); }
        if (!this.path || this.subjectLocal) return;
        const repo = this.repo, path = this.path, token = this._savedToken();
        if (!repo || !token) return;
        await Promise.all([this._floorFirstRead(force, repo, path, token),
          this._floorLandedRead(force, repo, path, token, this.floorLandedOpen ? Infinity : 0)]);
        if (this.floorScanFor === repo + '|' + path) await this._floorScanAll(force, repo, path, token);
      },
      // The older branches: the first tap runs the branch scan (the GraphQL
      // query for the page's blob on every branch) and its touch read; later
      // taps only fold and unfold, unless the scan failed.
      async floorOlderToggle() {
        if (this.floorOlderShown) { this.floorOlderOpen = false; return; }
        this.floorOlderOpen = true;
        if (this.floorScanFor !== this._pageKey()) await this._floorScanAll(false, this.repo, this.path, this._savedToken());
      },
      _floorScanAll(force, repo, path, token) {
        const key = repo + '|' + path;
        return this._oneRead('older branches ' + key, async () => {
          this.floorScanBusy = true; this.floorScanError = '';
          try {
            let unread = null;
            await window.GH.job('Floor: older branches', force ? 'tap' : 'arrival', async () => {
              await this.loadPageBranches(force);
              if (token) unread = await this._floorTouchRead(force, repo, path, token);
            });
            if (this._pageKey() !== key) return;
            // The branches are listed all the same, and the page's own line names
            // what this reading lacks (floorLeft).
            if (unread) this.floorUnread = [...this.floorUnread.filter(u => u.id !== OPEN_PRS && !unread.some(x => x.id === u.id)), ...unread];
            this.floorScanError = this.pageBranchesLoaded ? this.scanNote : this.frameError;
            if (this.pageBranchesLoaded) this.floorScanFor = key;
          } finally { this.floorScanBusy = false; }
        });
      },
      get floorOlderShown() { return this.floorOlderOpen && (this.floorScanBusy || this.floorScanFor === this._pageKey()); },
      get floorOlderLabel() {
        const base = this.defaultBranch || 'main';
        if (this.floorScanError) return 'Could not compare the branches with ' + base + ': ' + this.floorScanError;
        if (this.floorScanFor !== this._pageKey() || this.floorScanBusy) return 'Older branches that differ from ' + base + ' here';
        const n = this.floorOlder.length;
        return n ? window.plural(n, 'older branch differs', 'older branches differ') + ' from ' + base + ' here' : 'No older branch differs from ' + base + ' here';
      },
      // The touch answer the activity cache gives for one branch at one tip:
      // a listed page touches, an unlisted one does not unless the list was
      // capped, and a tip other than the crawl's is no answer (null).
      _floorCached(paths, path, name, sha) {
        const c = paths.get(name);
        if (!c || !sha || c.sha !== sha) return null;
        if (c.paths.includes(path)) return { via: 'cache', touches: true };
        return c.capped ? null : { via: 'cache', touches: false };
      },
      // WHICH BRANCHES CHANGE THE PAGE: { [branch]: { via: 'cache' | 'pr' |
      // 'compare', touches } }, a branch left out being unchecked. Asked of every
      // open pull request (the newest FLOOR_OPEN_PRS by update), the surest sign
      // of pending work, and of `rows`, the other branches with a tip no older
      // than `days` that are not landed, merged or closed. The activity cache
      // answers wherever it read the branch at the tip the page sees now. The
      // rest is asked of GitHub: a pull request's own file list, and a compare for
      // at most FLOOR_COMPARES branches. `known(touch, near)`, where given, is
      // called before those reads with what the cache answered.
      async _floorTouchOf(repo, path, token, pulls, rows, days, known) {
        const { group, last, paths } = this._floorLast(), touch = {}, gh = new window.GH({ repo, token });
        const open = new Set(pulls.map(p => p.head)), cut = Date.now() - days * 86400000;
        const asked = (list, name, sha) => list.filter(x => { const c = this._floorCached(paths, path, name(x), sha(x)); if (c) touch[name(x)] = c; return !c; });
        const prs = asked(pulls.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, this.FLOOR_OPEN_PRS), p => p.head, p => p.headSha);
        const near = rows.filter(b => !open.has(b.name) && group.get(b.name) !== 'landed'
          && !['merged', 'closed'].includes((last.get(b.name) || {}).state) && Date.parse(b.date) >= cut);
        const ask = asked(near, b => b.name, b => b.sha).slice(0, this.FLOOR_COMPARES);
        if (known) known(touch, near);
        const [ofPrs, ofBranches] = await Promise.all([
          prs.length && this._need('kits/pulls.js', 'Pulls').then(async (P) => {
            const { files, unread } = await P.files(prs.map(p => ({ repo, number: p.number, head: p.headSha || p.updatedAt })), { token });
            for (const p of prs) { const got = files.get(repo + '#' + p.number); if (got) touch[p.head] = { via: 'pr', touches: got.includes(path) }; }
            return unread;
          }),
          window.GH.readEach(ask, async (b) => { touch[b.name] = { via: 'compare', touches: (await this._floorCompareFiles(gh, repo, b)).includes(path) }; },
            { where: 'kits/fab-page.js', what: 'comparison with', id: b => b.name }),
        ]);
        return { touch, near, unread: [...ofPrs || [], ...ofBranches.unread] };
      },
      _floorTouchKeep(key, pulls, touch) {
        this.floorPulls = pulls;
        this.floorTouch = { ...(this.floorTouchFor === key ? this.floorTouch : {}), ...touch };
        this.floorTouchFor = key;
      },
      // FIRST DRAW, without the branch scan: the open PRs and the activity
      // entry, read side by side. The rows the cache answers for are drawn at
      // once, then those that take a PR's file list or a compare. A recent
      // branch's tip is the crawl's, so a push since the last crawl shows here
      // only through an open PR, and in full once the expander's scan runs. A
      // read that failed is named in `floorUnread`, and the next showing of the
      // tab asks again.
      _floorFirstRead(force, repo, path, token) {
        const key = repo + '|' + path;
        if (!force && this.floorFirstFor === key && !this.floorUnread.length) return Promise.resolve();
        return this._oneRead('page ' + key, async () => {
          let part = false;
          this.floorFirstLoading = true;
          try {
            await window.GH.job('Floor: the page\'s branches', force ? 'tap' : 'arrival', async () => {
              const gh = new window.GH({ repo, token });
              let pulls = [];
              const { unread } = await window.GH.readEach([
                [OPEN_PRS, async () => { pulls = await this._scanRead('pulls|' + repo, () => gh.pulls('open', 100)) || []; }],
                ['recent branches', () => this._floorActRead(force, repo, token)],
              ], ([, read]) => read(), { where: 'kits/fab-page.js', what: 'list of', id: ([name]) => name });
              if (this._pageKey() !== key) return;
              const act = this.floorActFor === repo ? this.floorAct : null;
              const draw = (touch, near) => {
                const row = (name, date, sha) => touch[name]?.touches ? [{ name, status: 'differs', date: date || '', ago: date ? window.GH.ago(date) : '', sha: sha || '' }] : [];
                this._floorTouchKeep(key, pulls, touch);
                this.floorFirst = [...pulls.flatMap(p => row(p.head, p.updatedAt, p.headSha)), ...near.flatMap(b => row(b.name, b.date, b.sha))];
                this.floorFirstFor = key;
              };
              const { touch, near, unread: more } = await this._floorTouchOf(repo, path, token, pulls,
                (act?.scan?.branches || []).filter(b => b && b.name), this.FLOOR_RECENT_DAYS,
                // A page drawn before keeps its rows until the new ones are all in.
                this.floorFirstFor !== key && ((...known) => { part = true; draw(...known); }));
              if (this._pageKey() !== key) return;
              draw(touch, near);
              part = false;
              this.floorUnread = [...unread, ...more];
            });
          } finally {
            this.floorFirstLoading = false;
            // Drawn in part and left: the next showing of the page reads it all.
            if (part && this.floorFirstFor === key) this.floorFirstFor = '';
          }
        });
      },
      // One repo's activity entry, from the New list's whole-estate copy or the
      // app's when either holds one, else its own file or the whole one's entry
      // (RepoActivityCache.readRepo). It names the default branch.
      async _floorActRead(force, repo, token) {
        if (!force && this.floorActFor === repo) return;
        const est = this._estate()?.activity;
        const held = !force && (this._recentRepos || (est && Object.keys(est).length ? est : null));
        const act = held ? held[repo] || null
          : await (await this._need('kits/repo-activity-cache.js', 'RepoActivityCache')).readRepo(
            new window.GH({ token, repo: this.noteRegistry(), ref: 'main' }), repo, force ? window.GH.FRESH : {});
        if (this.repo !== repo) return;
        this.floorAct = act; this.floorActFor = repo;
        if (act?.defaultBranch) this.defaultBranch = act.defaultBranch;
      },
      // `paths`: branch -> the paths it changes against the default branch,
      // for the rows the crawl read (absent: unread; `capped`: a floor), with
      // the tip they were read at (`sha`), so a reader can tell a stale list.
      _floorLast() {
        const act = this.floorActFor === this.repo ? this.floorAct : null;
        const changes = [...((act && act.scan && act.scan.branches) || []), ...((act && act.openPRs) || []).map(p => ({ ...p, name: p.head, sha: p.headSha }))]
          .filter(b => b && b.name && Array.isArray(b.paths));
        return {
          group: new Map(((act && act.scan && act.scan.branches) || []).map(b => [b.name, b.group || ''])),
          last: new Map(((act && act.branchPRs) || []).filter(p => p && p.head).map(p => [p.head, p])),
          paths: new Map(changes.map(b => [b.name, { paths: b.paths, capped: !!b.pathsCapped, sha: b.sha || '' }])),
        };
      },
      // The same question of every branch the scan found with another copy of
      // the page, for the older list. Gives back what it could not read, or null
      // where it had nothing to ask.
      async _floorTouchRead(force, repo, path, token) {
        const key = repo + '|' + path;
        if (!force && this.floorTouchScanFor === key) return null;
        const gh = new window.GH({ repo, token });
        const { got, unread: none } = await window.GH.readEach([OPEN_PRS], () => this._scanRead('pulls|' + repo, () => gh.pulls('open', 100)), { where: 'kits/fab-page.js', what: 'list of' });
        const pulls = got[0] || (none.length && this.floorTouchFor === key ? this.floorPulls : []);
        const { touch, unread: more } = await this._floorTouchOf(repo, path, token, pulls, this.pageBranches.filter(b => b.status === 'differs'), this.FLOOR_CUTOFF_DAYS);
        if (this._pageKey() !== key) return null;
        const unread = [...none, ...more];
        this._floorTouchKeep(key, pulls, touch);
        this.floorTouchScanFor = unread.length ? '' : key;
        return unread;
      },
      // The files a branch changes since it left the default branch (the
      // three-dot compare), kept on this device under the branch's tip, which
      // settles it: where it left is part of its history. The compare goes
      // through _compareRead, the memo loadDivergence reads too, so one branch
      // pair is compared once for both its file list and its counts.
      async _floorCompareFiles(gh, repo, b) {
        const store = b.sha && await this._need('kits/kept-files.js', 'KeptFiles'), name = 'branch files ' + b.sha;
        const kept = store && (await store.recall(gh, [name])).get(name);
        if (kept) return kept;
        // A branch with a history of its own, such as one that holds data, has no commit
        // in common with main, and GitHub answers 404. Nothing on it changes the page.
        const { files } = await this._compareRead(gh, repo, this.defaultBranch || 'main', b)
          .catch((e) => { if (e?.status === 404 && /common ancestor/i.test(e.message)) return { files: [] }; throw e; });
        if (store) await store.remember(gh, [[name, files]]);
        return files;
      },

      // RECENTLY LANDED, from one file's history. One request lists the
      // default branch's commits that changed the path since MERGED_DAYS ago
      // (commits?path=&since=). GitHub simplifies that history the way
      // `git log -- <path>` does, so a merge commit usually gives way to the
      // PR branch's own commits. Each commit maps to its PR by the cheapest
      // sign it carries:
      //   - "Merge pull request #N" or a squash title ending "(#N)": the
      //     number itself, then pulls/N for the title and guide;
      //   - "Merge … into <branch>" whose branch is a PR already found: the
      //     same PR, no request;
      //   - otherwise commits/<sha>/pulls, the merged PR that brought it.
      // Every answer is kept on this device (kits/pulls.js). The read stops once
      // it holds FLOOR_LANDED + 1 PRs (enough to know there is more); "Show
      // more" resolves the rest, a page of commits at a time. A commit whose pull
      // request did not read is asked for again by the next read.
      FLOOR_LANDED_PAGES: 5,
      MERGED_FETCH: 6,
      floorLandedRows: [], floorLandedFor: '', floorLandedMore: false, floorLandedBusy: false, floorLandedError: '',
      _floorLandedSrc: null,
      _floorLandedRead(force, repo, path, token, want) {
        const key = repo + '|' + path;
        if (!force && !want && this.floorLandedFor === key) return Promise.resolve();
        return this._oneRead('landed ' + key, async () => {
          this.floorLandedBusy = true;
          try { await window.GH.job('Floor: what landed on the page', force ? 'tap' : 'arrival', () => this._floorLandedNow(force, repo, path, token, want || this.FLOOR_LANDED + 1)); }
          catch (e) {
            window.__note?.(e, { where: 'kits/fab-page.js', why: 'What landed on ' + path + ' is not shown' });
            if (this._pageKey() === key) this.floorLandedError = 'Could not read what landed: ' + window.GH.why(e);
          } finally { this.floorLandedBusy = false; }
        });
      },
      async _floorLandedNow(force, repo, path, token, goal) {
        const [R, P] = await Promise.all([this._need('kits/recent-renders.js', 'RecentRenders'), this._need('kits/pulls.js', 'Pulls')]);
        const key = repo + '|' + path, gh = new window.GH({ repo, token });
        // A whole day, so that a read again within it is the same request.
        const from = new Date(Date.now() - this.MERGED_DAYS * 86400000).setUTCHours(0, 0, 0, 0);
        let src = this._floorLandedSrc;
        if (force || !src || src.key !== key) src = this._floorLandedSrc = { key, commits: [], page: 0, done: false, next: 0, rows: [], heads: new Set() };
        const again = [], unread = [];
        const add = (m) => {
          if (!m || src.rows.some(r => r.number === m.number) || Date.parse(m.at) < from) return;
          if (m.head) src.heads.add(m.head);
          src.rows.push({ pr: repo + '#' + m.number, repo, number: m.number, at: m.at, title: m.title, walk: R.walkthrough(m.body), summary: R.summary(m.body) });
        };
        const pullOf = async (c) => {
          const n = /^Merge pull request #(\d+)/.exec(c.line) || /\(#(\d+)\)\s*$/.exec(c.line);
          if (n) return P.one(repo, n[1], token);
          const all = await P.ofCommit(repo, c.sha, token);
          return all.find(p => p.base === this.defaultBranch) || all[0] || null;
        };
        while (src.rows.length < goal) {
          if (src.next >= src.commits.length) {
            if (src.done) break;
            const list = await gh.req('commits?path=' + encodeURIComponent(path) + '&since=' + new Date(from).toISOString() + '&per_page=100&page=' + (src.page + 1)) || [];
            src.page++;
            src.commits.push(...list.map(c => ({ sha: c.sha, line: String((c.commit && c.commit.message) || '').split('\n')[0] })));
            if (list.length < 100 || src.page >= this.FLOOR_LANDED_PAGES) src.done = true;
            if (!list.length) continue;
          }
          // At most MERGED_FETCH commits at a time, and no more than are
          // still wanted. A merge of the default branch into a PR branch
          // already found is skipped; one whose branch is not yet known
          // waits for the batch before it, which may name that branch.
          const batch = [], room = Math.min(this.MERGED_FETCH, goal - src.rows.length);
          while (src.next < src.commits.length && batch.length < room) {
            const c = src.commits[src.next];
            const into = /^Merge .* into (\S+)$/.exec(c.line);
            if (into && src.heads.has(into[1])) { src.next++; continue; }
            if (into && batch.length) break;
            batch.push(c); src.next++;
          }
          const found = new Map();
          const { unread: missed } = await window.GH.readEach(batch, async (c) => { found.set(c.sha, null); const p = await pullOf(c); found.set(c.sha, p || false); },
            { where: 'kits/fab-page.js', what: 'pull request of', id: c => c.sha.slice(0, 7) });
          batch.forEach(c => { if (found.get(c.sha) === null) again.push(c); else add(found.get(c.sha)); });
          unread.push(...missed);
          if (missed.length === batch.length) break;   // refused or offline: the rest would fail the same way
        }
        src.commits.splice(src.next, 0, ...again);
        src.rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
        if (this._pageKey() !== key) return;
        this.floorLandedRows = src.rows.slice();
        this.floorLandedMore = !(src.done && src.next >= src.commits.length);
        this.floorLandedError = window.GH.leftOut(unread, 'commit')?.text || '';
        this.floorLandedFor = key;
      },
      // "Show more" resolves every commit in the window; "Show the newest"
      // only folds the list back.
      floorLandedToggle() {
        this.floorLandedOpen = !this.floorLandedOpen;
        if (this.floorLandedOpen && this.floorLandedMore && this.repo && this.path)
          this._floorLandedRead(false, this.repo, this.path, this._savedToken(), Infinity);
      },
      // THE CLASSIFICATION, pure. `rows` are the branch scan's rows, `open`
      // maps a head to its open PR, `last` a head to its latest PR in any
      // state, `group` a head to the crawl's verdict, `touch` is
      // _floorTouchRead's answer and `cutoff` the oldest tip time (ms) worth
      // a compare. Each differing row goes to `pending` or to `older` with
      // its reason: landed, merged, closed, stale (tip before the cutoff),
      // untouched (its commits leave the page alone) or unchecked (no answer
      // yet, or past the compare cap). Pending puts rows with an open PR
      // first, then newest tip first; older is newest first.
      floorSort(rows, { open = new Map(), last = new Map(), group = new Map(), touch = {}, cutoff = 0 } = {}) {
        const pending = [], older = [];
        const judged = t => !t ? 'unchecked' : t.touches ? '' : 'untouched';
        for (const b of rows || []) {
          if (b.status !== 'differs') continue;
          const pr = open.get(b.name), prev = !pr && last.get(b.name);
          const why = group.get(b.name) === 'landed' ? 'landed'
            : pr ? judged(touch[b.name])
            : prev && (prev.state === 'merged' || prev.state === 'closed') ? prev.state
            : !(Date.parse(b.date) >= cutoff) ? 'stale'
            : judged(touch[b.name]);
          (why ? older : pending).push({ ...b, why, openPr: !!pr });
        }
        const newest = (a, b) => (b.date || '').localeCompare(a.date || '');
        pending.sort((a, b) => (b.openPr - a.openPr) || newest(a, b));
        older.sort(newest);
        return { pending, older };
      },
      // Worked out once for each set of answers, since every binding of the page
      // reads it.
      get floorSorted() {
        const from = [this._pageKey(), this.pageBranches, this.floorFirst, this.floorFirstFor, this.floorScanFor, this.floorTouch, this.floorTouchFor, this.floorPulls, this.floorAct, this.floorActFor];
        if (!sorted || from.some((x, i) => x !== sorted.from[i])) sorted = { from, lists: this._floorSorted() };
        return sorted.lists;
      },
      _floorSorted() {
        const key = this._pageKey();
        const { group, last } = this._floorLast();
        const touch = this.floorTouchFor === key ? this.floorTouch : {};
        const open = new Map((this.floorTouchFor === key ? this.floorPulls : []).map(p => [p.head, p]));
        // The scan's rows once the expander asked for them, else none; the
        // first draw's rows (an open PR or a recent branch that changes the
        // page) stand in for any branch the scan did not reach, and so do
        // open PRs the touch read found.
        const scan = this.floorScanFor === key ? this.pageBranches : [];
        const seen = new Set(scan.map(b => b.name));
        const first = (this.floorFirstFor === key ? this.floorFirst : []).filter(b => !seen.has(b.name) && seen.add(b.name));
        const extra = [...open.values()].filter(p => !seen.has(p.head) && touch[p.head] && touch[p.head].touches)
          .map(p => ({ name: p.head, status: 'differs', date: p.updatedAt || '', ago: '' }));
        const { pending, older } = this.floorSort([...scan, ...first, ...extra], { open, last, group, touch,
          cutoff: Date.now() - this.FLOOR_CUTOFF_DAYS * 86400000 });
        const STATE = { merged: ['Merged', 'badge-secondary'], closed: ['Closed', 'badge-error'] };
        const dress = b => {
          const pr = open.get(b.name) || b.pr, prev = !pr && last.get(b.name);
          const st = pr ? (pr.draft ? ['Draft', 'badge-neutral'] : ['Open', 'badge-success'])
                   : prev ? (STATE[prev.state] || (prev.draft ? ['Draft', 'badge-neutral'] : ['Open', 'badge-success'])) : null;
          const src = pr || prev;
          return { ...b, stranded: group.get(b.name) === 'stranded',
                   prRow: src ? { number: src.number, title: src.title || '', label: st[0], cls: st[1] } : null };
        };
        return { pending: pending.map(dress), older: older.map(dress) };
      },
      // Pending: the branches whose own commits change this page and are not
      // on the default branch. The pill counts these.
      get floorBranches() { return this.floorSorted.pending; },
      get floorOlder() { return this.floorSorted.older; },
      // Recently landed: the merged PRs of the last MERGED_DAYS days that
      // changed this page (_floorLandedRead), newest merge first.
      get floorLanded() {
        return this.repo && this.path && this.floorLandedFor === this._pageKey() ? this.floorLandedRows : [];
      },
      get floorPrsUnread() { return this.floorUnread.some(u => u.id === OPEN_PRS); },
      get floorLeft() { return this.floorFirstFor === this._pageKey() ? window.GH?.leftOut?.(this.floorUnread) || null : null; },
      get floorBranchesNote() {
        if (this.subjectLocal || !this.path) return 'This view is not a file in a repository.';
        if (!this.repo || !(this.hasToken || this._savedToken())) return 'Save a GitHub token to tell which branches change this page.';
        if (this.floorFirstLoading || this.floorFirstFor !== this._pageKey() || this.floorUnread.length) return '';
        return this.floorBranches.length ? '' : 'No open pull request, and no branch from the last ' + this.FLOOR_RECENT_DAYS + ' days, changes this page.';
      },
    };
  },
};
