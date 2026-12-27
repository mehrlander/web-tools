// floor-standing.js: the floor panel's Standing tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-17; the owner, 2026-12-17: "Please move ahead, and
// then we can retire the dock version and proceed with the code
// organization").
//
// THE STANDING TAB: each standing session (WatchFeed.standing over the
// registry's state/sessions.json) with what its last closing state asks of
// the owner and its open pull requests. The tab is the list, so it carries no
// head and no count (the owner, 2026-12-15); the list takes the Finds page's
// two columns from @2xl and scrolls inside the page, with the link to each
// session's workers (pages/standing.html) under it.
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page, so its methods run in the
// panel's scope (Alpine merges it), which lends _savedToken, _selfLoad,
// _watchKits, _estate, noteRegistry, _topicDoc, _recentRepos (the activity
// cache Recent reads, loaded by the panel when the tab opens), _ago and the
// recentPageHref, recentGoPage and recentBranchPage links. Read on showing
// the tab, at most once in five minutes unless forced. It hands the panel a
// handle (floorPartHandle): refresh for the ring and busy for its spinner.
// Registered as Alpine.data('floorStandingTab'), at once when Alpine is
// already running (the panel loads this file on demand), on alpine:init
// otherwise; window.__floorParts.standing says it is there.
// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  standing: {
    template: 'inline', pattern: 'list',
    departs: 'No heading or count: the list scrolls inside the page, in two columns from @2xl. Its own component file (floor-standing.js, loaded on first show).',
    loaders: ['loadStanding'],
    parts: [
      { part: 'Item', fields: [
        { field: 'standing sessions', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[] tagged program-session' },
      ] },
      { part: 'Title', fields: [
        { field: 'seat name', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[][1], after the emoji' },
      ] },
      { part: 'Meta', fields: [
        { field: 'seat emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[][1], first token' },
        { field: 'closing state glyph and lead', kind: 'file', from: 'mehrlander/web-tools-private:sessions/topics/{YYYY}/{MM}/{day}-{short}.json', key: 'agenda[].state.{name,glyph}, on the background branch' },
        { field: 'age of last stop', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].ended, else started' },
      ] },
      { part: 'Summary', fields: [
        { field: 'closing line', kind: 'file', from: 'mehrlander/web-tools-private:sessions/topics/{YYYY}/{MM}/{day}-{short}.json', key: 'agenda[].state.line, on the background branch' },
      ] },
      { part: 'Links', fields: [
        { field: 'open pull requests', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.openPRs[].{head,title,number}' },
        { field: 'session page', kind: 'derived', from: 'rows[].id' },
      ] },
    ],
    models: [
      { row: 'One standing session.',
        key: 'the cloud session id',
        base: ['mehrlander/web-tools-private:state/sessions.json'],
        joined: {
          'mehrlander/web-tools-private:sessions/topics/{YYYY}/{MM}/{day}-{short}.json': 'day and short session id',
          'mehrlander/web-tools-private:state/activity.json': 'branch name',
        },
      },
    ],
  },
}; // FLOOR_ANATOMY end

function registerFloorStanding() {
  Alpine.data('floorStandingTab', () => ({
    standingList: [], standingLeft: null, standingLoading: false, standingError: '', standingAt: 0,
    init() {
      this.floorPartHandle('standing', { refresh: (auto) => this.loadStanding(auto ? 'timer' : true), busy: () => this.standingLoading });
      if (this.bottom === 'standing') this.loadStanding();
      this.$watch('bottom', (v) => { if (v === 'standing') this.loadStanding(); });
    },
    // The standing sessions: state/sessions.json's rows, the page's copy
    // (kits/state-files.js), then each standing session's topic companion for
    // its last closing line, as pages/standing.html does. The list this device
    // last read shows at once, with the lines it had then.
    loadStanding(force) {
      return this._readList(this, 'standing', { what: 'the session index', every: 300000, force,
        unsigned: 'Save a GitHub token to read the standing sessions: the session index is in a private repository.' }, async (token) => {
        const [W, S, K] = await Promise.all([this._watchKits(), this._need('kits/state-files.js', 'StateFiles'), this._need('kits/kept-files.js', 'KeptFiles'), this._selfLoad('kits/closing-state.js', () => !!window.ClosingState)]);
        const [reg, bg] = ['main', 'background'].map(ref => new window.GH({ token, repo: this.noteRegistry(), ref })), left = [], LINES = 'closing lines';
        const lines = this.standingList.length ? {} : (await K.recall(bg, [LINES])).get(LINES) || {};
        const early = (doc) => { if (!this.standingList.length) this.standingList = W.standing(doc?.rows).map(p => ({ ...p, last: lines[p.id], pending: !lines[p.id] })); };
        const list = W.standing((await S.read(reg, 'state/sessions.json', { fresh: !!force, draw: early })).doc?.rows);
        // A session with no companion yet has no closing line.
        const lastOf = async (some) => {
          const { unread } = await window.GH.readEach(some, async (p) => {
            const path = W.topicPath(p.day + '-' + p.short), doc = path && await window.GH.found(this._topicDoc(bg, { path, at: p.ended }));
            if (doc) p.last = W.lastState(doc);
          }, { where: 'alpineComponents/floor-standing.js', what: 'closing line of', id: p => p.name });
          left.push(...unread);
        };
        // The first reading shows the list before the closing lines are read,
        // with room kept for them. A ready session's line says whether it waits
        // on a merge, which decides its place, so those are read before it.
        const first = !this.standingList.length, late = first ? list.filter(p => p.state !== 'ready') : list;
        if (first) {
          await lastOf(list.filter(p => !late.includes(p)));
          this.standingList = list.map(p => ({ ...p, pending: late.includes(p) }));
        }
        await lastOf(late);
        this.standingList = list;
        K.remember(bg, [[LINES, Object.fromEntries(list.filter(p => p.last).map(p => [p.id, p.last]))]]);
        this.standingLeft = window.GH.leftOut(left, 'closing line');
      });
    },
    // Each standing session with what its last closing state asks of the
    // owner, the state's glyph and hue (kits/closing-state.js), and the open
    // pull requests on its or its workers' branches, from the activity
    // cache Recent reads. Those asking for an answer, a look or a merge come
    // first, and carry a rule in the state's hue.
    get standingRows() {
      const W = window.WatchFeed, C = window.ClosingState, list = this.standingList, repos = this._recentRepos;
      if (!W) return [];
      const prs = window.RecentRenders && repos ? window.RecentRenders.prs(repos) : [];
      return list.map((p) => {
        const { key, lead, line: rest } = W.current(p, p.last);
        const ask = W.ask(key, lead);
        const branches = new Set(p.branches);
        return { ...p, lead, rest, ask, tint: ['answer', 'look', 'merge'].includes(ask),
                 glyph: C?.GLYPH?.[key] || '', hue: C?.HUE?.[key] || 'inherit',
                 page: p.short ? 'pages/session.html#id=' + p.short : 'pages/standing.html',
                 prs: prs.filter(pr => branches.has(pr.branch)) };
      }).sort((a, b) => W.ASKS.indexOf(a.ask) - W.ASKS.indexOf(b.ask) || String(b.ended).localeCompare(String(a.ended)));
    },
    template: `
    <section class="flex flex-col gap-1 min-w-0 h-full" data-fab-floor-standing>
      <div data-shown="failed" x-show="standingError" class="text-sm text-base-content/60 px-1" x-text="standingError"></div>
      <div x-show="standingLeft" class="text-sm text-error px-1" x-text="standingLeft?.text" :data-title-tip="standingLeft?.tip || null" data-fab-standing-left></div>
      <div x-show="!standingError &amp;&amp; standingLoading &amp;&amp; !standingList.length" class="text-sm text-base-content/50 px-1">Reading the session index…</div>
      <div data-shown="empty" x-show="!standingError &amp;&amp; !standingLoading &amp;&amp; standingAt &amp;&amp; !standingList.length" class="text-sm text-base-content/50 px-1">No session is standing.</div>
      <ul class="flex-1 min-h-0 overflow-y-auto overscroll-y-contain content-start grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Standing sessions" data-fab-standing-list>
        <template x-for="p in standingRows" :key="p.id">
          <li class="min-w-0 flex flex-col border-b border-base-300" data-fab-front-session :data-ask="p.ask">
            <a :href="recentPageHref(p.page)" @click.prevent="recentGoPage(p.page)"
               class="flex items-start gap-2 rounded-r px-1 py-1 hover:bg-base-200 min-w-0 border-l-4"
               :style="{ borderLeftColor: p.tint ? p.hue : 'transparent' }">
              <span class="text-base leading-5 shrink-0 w-5 text-center" x-text="p.icon"></span>
              <span class="flex-1 min-w-0 flex flex-col">
                <span class="flex items-baseline gap-2 min-w-0">
                  <span class="text-sm font-medium shrink-0" x-text="p.name"></span>
                  <span x-show="p.lead" class="text-sm font-semibold truncate" :style="{ color: p.hue }" x-text="p.glyph + ' ' + p.lead"></span>
                </span>
                <span x-show="p.rest || p.pending" class="text-sm text-base-content/70 line-clamp-2" :class="p.pending ? 'min-h-10' : ''" x-text="p.rest"></span>
              </span>
              <span class="font-mono text-xs text-base-content/60 shrink-0 mt-0.5" x-text="window.GH.ago(p.ended)" :data-title-tip="'Last stop ' + p.ended"></span>
            </a>
            <div x-show="p.prs.length" class="flex flex-wrap gap-1 pl-8 pb-1 min-w-0">
              <template x-for="pr in p.prs.slice(0, 3)" :key="pr.repo + '#' + pr.number">
                <a :href="recentPageHref(recentBranchPage(pr))" @click.prevent="recentGoPage(recentBranchPage(pr))"
                   class="btn btn-ghost btn-xs gap-1 max-w-full min-w-0 font-normal text-sm" :data-title-tip="'Open the branch: ' + pr.title">
                  <i class="ph ph-git-pull-request"></i><span class="truncate" x-text="pr.title"></span>
                </a>
              </template>
              <span x-show="p.prs.length > 3" class="text-xs text-base-content/60 self-center" x-text="'+' + (p.prs.length - 3)"></span>
            </div>
          </li>
        </template>
      </ul>
      <a :href="recentPageHref('pages/standing.html')" @click.prevent="recentGoPage('pages/standing.html')" data-fab-standing-workers
         class="shrink-0 self-start flex items-center gap-1 px-1 pt-1 text-xs text-base-content/60 hover:text-primary cursor-pointer">
        Each session&#39;s workers<i class="ph ph-caret-right text-xs"></i>
      </a>
    </section>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorStanding();
else document.addEventListener('alpine:init', registerFloorStanding);
(window.__floorParts = window.__floorParts || {}).standing = true;
