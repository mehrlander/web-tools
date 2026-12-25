// floor-threads.js: the floor panel's Threads tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE THREADS TAB: the workthreads (inquiry workthreads-15tb14, position D),
// read from the registry's background branch, sessions/workthreads/
// current.json, which sessions/tools/workthreads.py there writes. One row a
// workthread, most recent activity first: a mark for its state, its title
// linking to its first inquiry's page (else its newest pull request), the age
// of its last activity, its Next, and a line of who it waits on, its
// milestone count and its pull requests. FLOOR_FINDS rows, then as many more
// per tap of "Show more"; the count above them is of every one. Without that
// file the rows are the open inquiry records (position A): title, program,
// the age of the last Progress log entry and its Next: clause. Read once each
// time the panel opens (loadFloorThreads) and on a tap of the ring; the
// clock's tick does not read it again.
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page box, so its methods run in the
// panel's scope (Alpine merges it), which lends _savedToken, _selfLoad, _age,
// noteRegistry, FLOOR_FINDS, recentPageHref and recentGoPage. It hands the panel a handle
// (floorPartHandle): refresh for the ring, busy for its spinner. Registered
// as Alpine.data('floorThreadsTab'), at once when Alpine is already running
// (the panel loads this file on demand), on alpine:init otherwise;
// window.__floorParts.threads says it is there.
// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  threads: {
    template: 'inline', pattern: 'list',
    departs: 'Two columns at wide container widths. Reads the workthreads list when the background branch has one, else the open inquiry records.',
    loaders: ['loadFloorThreads'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'rows shown', kind: 'derived', from: 'the newest FLOOR_FINDS, and as many more per tap of Show more' },
      ] },
      { part: 'Item', fields: [
        { field: 'workthreads', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[], on the background branch' },
        { field: 'open inquiry records (no workthreads list)', kind: 'endpoint', from: 'GET /repos/mehrlander/web-tools-private/git/trees/main:inquiries', key: 'tree[] .md blobs' },
      ] },
      { part: 'Title', fields: [
        { field: 'title', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].title' },
        { field: 'title (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter title' },
        { field: 'link', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].inquiries[0], else prs[0].url' },
      ] },
      { part: 'Meta', fields: [
        { field: 'state', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].state' },
        { field: 'age of last activity', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].last_activity' },
        { field: 'who it waits on', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].{waits_on,waiting}' },
        { field: 'milestone count', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].milestones[]' },
        { field: 'pull requests', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].prs[].{ref,url,merged}' },
        { field: 'program (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter program' },
        { field: 'age of last progress (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'Progress log, last entry\'s date' },
      ] },
      { part: 'Summary', fields: [
        { field: 'next step', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].next' },
        { field: 'next step (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'Progress log, last entry\'s Next: clause' },
      ] },
    ],
    models: [
      { row: 'One workthread, or, when the background branch has no list of them, one open inquiry.',
        key: 'the workthread id or the inquiry id',
        base: ['mehrlander/web-tools-private:sessions/workthreads/current.json', 'mehrlander/web-tools-private:inquiries/{id}.md'],
        cache: {
          'mehrlander/web-tools-private:inquiries/{id}.md': 'indexedDB:web-tools-inquiry-records/blobs',
        },
      },
    ],
    outside: {
      'GET /repos/mehrlander/web-tools-private/git/trees/main:inquiries': 'lists the inquiry records the rows are read from',
    },
  },
}; // FLOOR_ANATOMY end

function registerFloorThreads() {
  Alpine.data('floorThreadsTab', () => ({
    // The Threads page's rows (loadFloorThreads); floorThreadsAt clears
    // when the panel is put away, so each opening reads once.
    floorThreads: [], floorThreadsLoading: false, floorThreadsError: '', floorThreadsAt: 0,
    floorThreadsSource: '', floorThreadsMade: '', floorThreadsEngine: '', floorThreadsMore: 0,
    init() {
      this.floorPartHandle('threads', { refresh: () => this.loadFloorThreads(true), busy: () => this.floorThreadsLoading });
      if (this.bottom === 'threads') this.loadFloorThreads();
      this.$watch('bottom', (v) => { if (v === 'threads') this.loadFloorThreads(); if (!v) this.floorThreadsAt = 0; });
    },
    // ── The Threads page ────────────────────────────────────────────────
    // The workthreads list, InquiryRecords.WORKTHREADS on the registry's
    // background branch, as InquiryRecords.workthreads reads it. Where the
    // branch has no list, or an empty one, the open inquiry records stand
    // in, through readAll (one tree read, a blob only for a record this
    // browser has not kept), the reader the Inquiries view uses. Read on
    // opening the page, once per opening of the panel (floorThreadsAt
    // clears when it is put away), and on a tap of the ring; never on the
    // clock's tick.
    async loadFloorThreads(force) {
      if (this.floorThreadsLoading || (!force && this.floorThreadsAt)) return;
      const token = this._savedToken();
      if (!token) { this.floorThreadsError = 'Save a GitHub token to read the threads: they are in a private repository.'; return; }
      this.floorThreadsLoading = true; this.floorThreadsError = '';
      try {
        if (!window.InquiryRecords) await this._selfLoad('kits/inquiry-records.js', () => !!window.InquiryRecords);
        const R = window.InquiryRecords;
        let rows = [], doc = null;
        try {
          const bg = new window.GH({ token, repo: this.noteRegistry(), ref: 'background' });
          doc = JSON.parse((await bg.get(R.WORKTHREADS, force ? window.GH.FRESH : {})).text);
          rows = R.workthreads(doc);
        } catch (e) { if (e?.status !== 404) throw e; /* no list on background yet: the inquiry records stand in */ }
        if (rows.length) {
          this.floorThreadsSource = 'workthreads';
          this.floorThreadsMade = doc.generated_at || '';
          this.floorThreadsEngine = doc.engine || '';
        } else {
          if (!window.UserCalls) await this._selfLoad('kits/user-calls.js', () => !!window.UserCalls).catch(() => {});
          const gh = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const { dir, records } = await R.readAll(gh, { fresh: force || this._floorThreadsRead });
          this._floorThreadsRead = true;
          rows = records.map(r => R.thread(r.name, r.text, dir)).filter(Boolean)
            .map(t => ({ ...t, href: 'pages/inquiry.html#id=' + t.id }))
            .sort((x, y) => (y.at || '').localeCompare(x.at || ''));
          this.floorThreadsSource = 'inquiries';
          this.floorThreadsMade = ''; this.floorThreadsEngine = '';
        }
        this.floorThreads = rows;
        this.floorThreadsAt = Date.now();
      } catch (e) {
        this.floorThreadsError = 'Could not read the threads: ' + (e?.message || e);
      } finally { this.floorThreadsLoading = false; }
    },
    // A Threads row's state as an icon and its hue: moving, waiting on
    // someone, landed, or idle past the list's window.
    threadStateMark(state) {
      return { active: 'ph-fill ph-circle text-primary', waiting: 'ph-hourglass-medium text-warning',
               landed: 'ph-fill ph-check-circle text-success', stale: 'ph-circle-dashed text-base-content/40' }[state] || 'ph-circle text-base-content/40';
    },
    // Where a Threads row's title goes: a page of this app in the page
    // area, a pull request in a new tab.
    threadHref(t) { return !t.href ? '#' : t.href.startsWith('pages/') ? this.recentPageHref(t.href) : t.href; },
    threadGo(t) {
      if (!t.href) return;
      if (t.href.startsWith('pages/')) this.recentGoPage(t.href);
      else window.open(t.href, '_blank', 'noopener');
    },
    template: `
          <div x-show="floorThreadsError" class="text-sm text-base-content/60 px-1 py-2" x-text="floorThreadsError"></div>
          <div x-show="!floorThreadsError &amp;&amp; floorThreadsLoading &amp;&amp; !floorThreads.length" class="text-sm text-base-content/50 px-1 py-2">Reading the threads…</div>
          <div x-show="!floorThreadsError &amp;&amp; !floorThreadsLoading &amp;&amp; floorThreadsAt &amp;&amp; !floorThreads.length" class="text-sm text-base-content/50 px-1 py-2">No inquiry is open.</div>
          <div x-show="floorThreads.length" class="flex items-baseline gap-2 px-1 pb-1 text-xs text-base-content/60" data-fab-threads-head>
            <span class="tabular-nums" x-text="floorThreads.length + (floorThreadsSource === 'workthreads' ? (floorThreads.length === 1 ? ' workthread' : ' workthreads') : (floorThreads.length === 1 ? ' open inquiry' : ' open inquiries'))"></span>
            <span x-show="floorThreadsMade" class="font-mono tabular-nums text-base-content/50" x-text="'listed ' + _age(floorThreadsMade)" :data-title-tip="'Listed ' + floorThreadsMade + (floorThreadsEngine ? ' by ' + floorThreadsEngine : '')" data-fab-threads-made></span>
          </div>
          <ul x-show="floorThreads.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Threads">
            <template x-for="t in floorThreads.slice(0, FLOOR_FINDS + floorThreadsMore)" :key="t.id">
              <li class="flex flex-col gap-0.5 min-w-0 px-1 py-1.5 border-b border-base-300" :data-fab-thread="t.id" :data-state="t.state || null">
                <div class="flex items-baseline gap-1.5 min-w-0">
                  <i x-show="t.state" class="ph text-sm shrink-0 self-center" :class="threadStateMark(t.state)" :data-title-tip="t.state" :aria-label="t.state" data-fab-thread-state></i>
                  <a :href="threadHref(t)" @click.prevent="threadGo(t)" data-fab-thread-link
                     class="min-w-0 flex-1 truncate text-sm font-medium cursor-pointer hover:text-primary" x-text="t.title" :data-title-tip="t.title"></a>
                  <span x-show="t.program" class="shrink-0 text-xs text-base-content/60" x-text="t.program" data-fab-thread-program></span>
                  <span x-show="t.at" class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="_age(t.at)" :data-title-tip="'Last activity ' + t.at" data-fab-thread-age></span>
                </div>
                <div x-show="t.next" class="flex items-start gap-1.5 text-xs text-base-content/70 min-w-0" data-fab-thread-next>
                  <i class="ph ph-arrow-bend-down-right text-sm shrink-0" aria-label="Next"></i>
                  <span class="min-w-0 line-clamp-2" x-text="t.next"></span>
                </div>
                <div x-show="t.waitsOn || t.milestones || (t.prs &amp;&amp; t.prs.length)" class="flex items-center gap-3 pl-5 text-xs text-base-content/60 min-w-0" data-fab-thread-meta>
                  <span x-show="t.waitsOn" class="inline-flex items-center gap-1 shrink-0" :data-title-tip="'Waits on ' + t.waitsOn + (t.waiting ? ': ' + t.waiting : '')" data-fab-thread-waits>
                    <i class="ph text-sm" :class="{ owner: 'ph-user', session: 'ph-robot', external: 'ph-globe-simple' }[t.waitsOn] || 'ph-hourglass'" aria-hidden="true"></i><span x-text="t.waitsOn"></span>
                  </span>
                  <span x-show="t.milestones" class="inline-flex items-center gap-1 shrink-0 tabular-nums" :data-title-tip="t.milestones + (t.milestones === 1 ? ' milestone' : ' milestones')" data-fab-thread-milestones>
                    <i class="ph ph-flag-pennant text-sm" aria-hidden="true"></i><span x-text="t.milestones"></span>
                  </span>
                  <span x-show="t.prs &amp;&amp; t.prs.length" class="inline-flex items-center gap-1.5 min-w-0 overflow-hidden" data-fab-thread-prs>
                    <i class="ph ph-git-pull-request text-sm shrink-0" aria-hidden="true"></i>
                    <template x-for="p in (t.prs || []).slice(0, 4)" :key="p.ref">
                      <a :href="p.url" target="_blank" rel="noopener" class="font-mono tabular-nums cursor-pointer hover:text-primary" :class="p.merged ? 'text-base-content/50' : 'text-primary'"
                         x-text="'#' + p.n" :data-title-tip="p.ref + (p.merged ? ', merged' : ', not merged')" data-fab-thread-pr></a>
                    </template>
                    <span x-show="(t.prs || []).length > 4" class="tabular-nums text-base-content/50" x-text="'+' + ((t.prs || []).length - 4)"></span>
                  </span>
                </div>
              </li>
            </template>
          </ul>
          <div x-show="floorThreads.length > FLOOR_FINDS + floorThreadsMore" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-threads-foot>
            <span x-text="'Showing ' + (FLOOR_FINDS + floorThreadsMore) + ' of ' + floorThreads.length"></span>
            <button type="button" class="btn btn-ghost btn-xs" data-fab-threads-more @click="floorThreadsMore += FLOOR_FINDS">Show more</button>
          </div>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorThreads();
else document.addEventListener('alpine:init', registerFloorThreads);
(window.__floorParts = window.__floorParts || {}).threads = true;
