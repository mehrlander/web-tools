// map-views.js: the Map's Views tab (map.js, MAP_PARTS), in a file of its own.
// The app's own addresses, ranked by when the code behind each last changed
// (kits/route-activity.js), with the pull requests that touch them.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapViews() {
  Alpine.data('mapViews', function () {
    const {
      useRef, esc, tally, mapToolbar,
    } = window.MapUi;

    const VIEW_SWIPER = new WeakMap();

    return {
      init() { this.partOpened('views', this); },

      tabReads() {
        const P = [];
        // Views dates one repo's own files, so it reads the hub's history
        // rather than a registry file: the loader is its own, and the x-effect
        // on the section covers the deep-link arrival this switch does not.
        P.push(this.loadAppViews());
        return Promise.all(P);
      },

      tabSources({ add }) {
        add('docs/app-routes.csv', 'Route declarations', '', this.hub(), this.viewsRef || useRef());
      },

      template: `
          <!-- ── Views: the app's own destinations, dated ────────────────
               Every address the app can be sent to, ranked by when the code
               behind it last moved, with whatever is open against it now.

               WHAT THIS TAB IS FOR. Every other tab in this strip reads a
               committed registry about the hub and renders it; this one reads
               docs/app-routes.csv, which is that same kind of file, and joins
               it to the hub's own history. It was Activity's fifth pill until
               2026-09-08, beside four cross-repo crawl caches keyed to who was
               working, and it answered a different question from all four: not
               who, but WHICH PART OF THE APP.

               THE JOIN IS FILES, AND FILES ARE COARSER THAN ROUTES. Nine
               routes render out of the estate component, so a commit there
               could date all nine; the shell holds the router and every pane's
               outer markup, so a commit there would date everything. The kit
               (lib/kits/route-activity.js) handles both by refusing the
               attribution rather than making it: the shell is excluded and gets
               its own row at the foot, and a file carrying three or more routes
               cannot be a row's REASON, only its fallback, in which case the
               row says "shared" beside the date. The exclusions are not a
               limitation the tab hides; they are what it has to show, because a
               route with no narrow file is a route with no code of its own,
               and that count is the header's second figure. -->
          <section x-show="mapTab==='views'" x-effect="mapTab === 'views' && authedHub && loadAppViews()">
            ${mapToolbar(`<div x-show="authedHub && viewRows.length" class="flex items-center flex-wrap gap-x-3 gap-y-1 text-sm">
              ${tally('route', 'viewRows.length')}
              <span x-show="viewsInFlight" class="text-primary" x-text="viewsInFlight + ' with an open pull request'"></span>
              <span class="text-base-content/60" x-text="viewsWithoutCode + ' with no file of their own'"></span>
              <span x-show="viewsRef !== 'main'"
                    class="badge badge-sm badge-ghost font-mono gap-1"
                    :data-title-tip="'read at ' + viewsRef">
                <i class="ph ph-git-branch"></i><span x-text="viewsRef"></span></span>
              <span class="ml-auto font-mono text-sm text-base-content/40"
                    x-show="viewsLoadedAt" x-text="'read ' + (agoShort(viewsLoadedAt) === 'now' ? 'just now' : agoShort(viewsLoadedAt) + ' ago')"></span>
            </div>`)}
            <p x-show="!authedHub" class="text-base text-base-content/60">
              Views are read from the hub's own history. Add a token on Repos to see them.
            </p>

            <div x-show="authedHub && viewsBusy && !viewRows.length"
                 class="text-base text-base-content/50 italic py-6">Reading dates…</div>

            <!-- Same shape as the Chats failure state, and for the same
                 reason: the loader will not retry itself, so the retry has to
                 be a gesture. -->
            <div x-show="authedHub && viewsError"
                 class="rounded-xl border border-warning/40 bg-warning/10 p-4 mb-4">
              <div class="flex items-start gap-2">
                <i class="ph ph-warning-circle text-lg text-warning shrink-0 mt-0.5"></i>
                <div class="min-w-0">
                  <p class="text-base">Could not read the views.</p>
                  <p class="text-sm text-base-content/60 font-mono mt-1 break-words" x-text="viewsError"></p>
                </div>
              </div>
              <button @click="loadAppViews(true)" :disabled="viewsBusy"
                      class="btn btn-ghost btn-sm gap-1.5 text-base mt-2">
                <i class="ph" :class="viewsBusy ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                <span x-text="viewsBusy ? 'Reading…' : 'Retry'"></span>
              </button>
            </div>

            <!-- RANKED, THEN FOLDED INTO NAV STOPS. Two earlier shapes were
                 both wrong and in opposite directions. A section per manifest
                 group cost the pane its headline: an hour-old route sat below
                 a six-day-old one because they were in different sections. A
                 flat list fixed that and introduced its own confusion, listing
                 six FOSSIL keys at the same rank as live destinations, since
                 the router addresses Sessions, Chats, Routes, Jot and Saved
                 as their own ?view= key even though each is a sub-tab of
                 something else. (They were all nav stops once; each kept its
                 key when its pane moved under another, so saved links resolve.)
                 Grouping by the declared stop puts that level back, and taking the order
                 from the ranking rather than recomputing it is what keeps
                 freshest-first true at both levels: see the kit. A stop that
                 owns one route is not a grouping and renders as a plain row. -->
            <!-- A PER-ROW BORDER KEYED ON THE LOOP INDEX, not divide-y plus a
                 divide colour. daisyUI ships no divide-* family, so
                 divide-base-300 compiles to nothing and is dropped silently,
                 and Tailwind v4 then defaults border-color to currentColor:
                 divide-y alone paints the hairlines in the TEXT colour. The
                 html-style skill states it at Key Conventions 7, and 8 says
                 to take the position from the loop rather than from an
                 adjacency selector inside an x-for. Held by
                 node/test/dead-family.test.mjs. -->
            <!-- The list and the picked view's card (kits/linked-swiper.js).
                 A nav stop's line is a group. What a view stands on, its files
                 with their dates and the pull requests on them, is the card's. -->
            <div x-show="authedHub && viewRows.length" data-views-root data-pattern="linked-swiper" data-at="view-strip"
                 x-effect="mapTab === 'views' && !viewsBusy && viewIds && $nextTick(() => viewMount($el))">
              <div data-views-list role="listbox" aria-label="Views" data-slot="list" data-part="list">
              <template x-for="s in viewStops" :key="s.stop">
                <div role="group" :aria-label="s.stop">
                  <div x-show="!s.solo" class="flex items-baseline gap-2 px-2.5 pt-3 pb-1 border-b border-base-300 sticky top-0 z-10 bg-base-100" data-part="group">
                    <span class="text-base font-semibold" x-text="s.stop"></span>
                    <span class="text-sm text-base-content/60 tabular-nums" data-part="meta" x-text="plural(s.rows.length, 'view')"></span>
                  </div>
                  <template x-for="r in s.rows" :key="r.key">
                    <div :data-row="r.key" data-part="item" role="option" :tabindex="r.key === viewSel ? 0 : -1" :aria-selected="String(r.key === viewSel)"
                         class="flex cursor-pointer items-baseline gap-2 border-b border-base-200 py-1.5 pr-2.5 hover:bg-base-200 aria-selected:bg-primary/10" :class="s.solo ? 'pl-2.5' : 'pl-6'">
                      <span class="text-base font-medium shrink-0" data-part="title" x-text="r.label"></span>
                      <code class="min-w-0 truncate text-sm text-base-content/50 font-mono" data-part="meta" x-text="viewShortAddress(r) + (viewAddressTruncated(r) ? '…' : '')"></code>
                      <span class="ml-auto shrink-0 inline-flex items-baseline gap-2">
                        <span x-show="r.branches.length" data-part="meta" class="badge badge-sm badge-primary badge-outline whitespace-nowrap self-center" x-text="r.branches.length + ' open'"></span>
                        <span x-show="r.nearBranches.length" data-part="meta" class="badge badge-sm badge-ghost whitespace-nowrap self-center max-sm:hidden"
                              data-title-tip="An open pull request changes a file this view shares" x-text="r.nearBranches.length + ' nearby'"></span>
                        <span class="text-sm tabular-nums whitespace-nowrap" data-part="meta" :class="r.lastTouch ? 'text-base-content/70' : 'text-base-content/50'" x-text="viewWhen(r)"></span>
                        <button type="button" @click.stop="openAppView(r)" :class="!viewIsOpenable(r) && 'invisible'" :aria-label="'Go to ' + r.label"
                                class="cursor-pointer text-base-content/50 hover:text-primary" data-part="actions"><i class="ph ph-arrow-right"></i></button></span>
                    </div>
                  </template>
                </div>
              </template>
              <!-- The shell is every view's file and so no view's date. -->
              <template x-if="viewShellRow">
                <div class="flex items-baseline gap-2 px-2.5 py-3 text-base">
                  <span class="font-medium">Shell</span>
                  <code class="min-w-0 truncate font-mono text-sm text-base-content/50" x-text="viewShellRow.path"></code>
                  <span class="text-sm text-base-content/60 whitespace-nowrap" x-text="'in all ' + viewShellRow.routes"></span>
                  <template x-if="viewShellRow.touch">
                    <a :href="viewShellRow.touch.url" target="_blank" rel="noopener" class="ml-auto shrink-0 text-sm tabular-nums text-base-content/70 hover:text-primary"
                       :data-title-tip="viewShellRow.touch.subject" x-text="agoShort(viewShellRow.touch.date)"></a>
                  </template>
                </div>
              </template>
              </div>
              <div data-views-card data-part="detail"></div>
            </div>
          </section>
      `,

      // ── Showing ───────────────────────────────────────────────────────────

      // ── Views: the app's own destinations, dated ──────────────────────────
      // Every address the app can be sent to, ranked by when the code behind
      // it last moved, with whatever pull request is open against it now.
      //
      // It was Activity's fifth pill until 2026-09-08 and belongs here instead.
      // The four panes it sat beside are cross-repo crawl caches keyed to who
      // was working; this reads ONE hand-authored registry
      // (docs/app-routes.csv) about ONE repo, joined to that repo's history,
      // which is what every tab in this view already is. The argument for
      // keeping it there was that Map is the coordination layer at rest and a
      // date is motion, but Docs already carries growth over time and Tests
      // carries staleness, so rest was never the line.
      //
      // NAMED FOR THE ?view= KEY, not "Routes", and the rename is the other
      // half of the move: this component already had a loadRoutes and a
      // ROUTES_MANIFEST, both about the SHOWING tab's address grammar and
      // neither about these. Two subjects under one word in one file is how a
      // reader ends up reading the wrong table.
      //
      // The manifest, the pull-request file lists and the pool are the shell's
      // (loadRouteJoin there): the estate's branch rows read the same join for
      // their own chips, so one read serves both panes.
      get routeManifest(){ return window.__app?.routeManifest || null; },
      get routeBranchFiles(){ return window.__app?.routeBranchFiles || []; },
      get routeJoinRef(){ return window.__app?.routeJoinRef || ''; },
      get viewsRef(){ return window.__app?.routesRef || 'main'; },
      get authedHub(){ return !!window.TOKEN; },
      agoShort(iso){ return this.agoOf(iso).replace(' ago', '').replace('just now', 'now'); },
      viewTouches: {},        // path -> { date, sha, subject, url, author }
      viewsBusy: false,
      viewsLoadedAt: '',
      viewsTried: false,      // attempt-once guard; guards the attempt, not success
      viewsError: '',
      viewSel: '',            // the picked row's key, whose card shows

      // ── Routes: the app's own destinations, dated ────────────────────────
      // Read the reactive fields FIRST and unconditionally: the kit is loaded
      // lazily, so an expression that
      // short-circuits on `window.routeActivity?` registers no dependency on
      // the state the loader writes and the pane never re-renders.
      get viewRows(){
        const m = this.routeManifest, touches = this.viewTouches, branches = this.routeBranchFiles;
        if (!window.routeActivity || !m) return [];
        return window.routeActivity.rank(m, { touches, branches });
      },
      // The rows folded into their nav stops, the level the router flattens
      // away. Order is the ranking's, not a second sort: see the kit.
      get viewStops(){
        const rows = this.viewRows;
        return window.routeActivity ? window.routeActivity.stops(rows) : [];
      },
      // The address, minus the placeholders a row cannot fill. `?view=app` is
      // the useful half of ?view=app&appRepo=<owner/repo>&appPath=<path>: the
      // rest is a shape, not an address, and at phone width it wrapped to a
      // second line to say what the row's own tone now says. The full form is
      // in the expanded detail, where a reader who wants the shape can get it.
      viewShortAddress(r){
        const a = r.address || '';
        const m = /^(\?view=[a-z][a-z-]*)&/.exec(a);
        return m ? m[1] : a;
      },
      viewAddressTruncated(r){ return this.viewShortAddress(r) !== (r.address || ''); },
      get viewShellRow(){
        const m = this.routeManifest, touches = this.viewTouches;
        if (!window.routeActivity || !m) return null;
        return window.routeActivity.shellRow(m, { touches });
      },
      // How many routes have no file of their own. The pane's one aggregate,
      // and the reason it is here rather than in the kit: it is a reading of
      // the app, and it belongs where the reading is shown.
      viewGroupLabel(key){ return (this.routeManifest?.groups || []).find(g => g.key === key)?.label || key; },
      get viewIds(){ return this.viewRows.map(r => r.key + ':' + (r.lastTouch?.sha || '') + ':' + r.branches.length).join(' '); },
      // A row's age, or why it has none: it is drawn in the shell's own file,
      // or GitHub gave its files no date.
      viewWhen(r){
        if (!r.lastTouch) return r.hasOwnCode ? 'no date' : 'no own file';
        return this.agoShort(r.lastTouch.date) + (r.borrowed ? ', shared file' : '');
      },
      // One view: what it shows, the pull requests and files it stands on with
      // their dates, its tabs, and its address in full.
      viewCard(r){
        const link = (href, text, cls = 'link decoration-base-content/30 hover:text-primary') => '<a class="' + cls + ' min-w-0 break-words" target="_blank" rel="noopener" href="' + esc(href) + '">' + esc(text) + '</a>';
        const block = (label, rows) => rows.length ? '<section class="flex flex-col gap-1.5"><h3 class="text-sm font-semibold text-base-content/60">' + label + '</h3>' + rows.join('') + '</section>' : '';
        const row = (left, right) => '<div class="flex flex-wrap items-baseline gap-x-3"><span class="min-w-0 break-all">' + left + '</span><span class="ml-auto text-sm text-base-content/60 whitespace-nowrap">' + right + '</span></div>';
        const pr = b => row(link(b.url, '#' + b.pr + ' ' + b.title), '<span data-title-tip="' + esc(b.hits.join(', ')) + '">' + this.plural(b.hits.length, 'file') + '</span>');
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-view-card="' + esc(r.key) + '"><p>' + esc(r.what) + '</p>'
          + '<div class="flex flex-wrap items-center gap-3">' + (this.viewIsOpenable(r) ? '<button type="button" class="btn btn-sm btn-primary btn-soft" data-view-open="' + esc(r.key) + '">Go to ' + esc(r.label) + '<i class="ph ph-arrow-right" aria-hidden="true"></i></button>' : '')
          + '<code class="font-mono text-sm text-base-content/60 break-all">' + esc(r.address) + '</code><span class="text-sm text-base-content/60">' + esc(this.viewGroupLabel(r.group)) + '</span></div>'
          + block('Last change', r.lastTouch ? [row(link(r.lastTouch.url, r.lastTouch.subject), esc(this.agoShort(r.lastTouch.date)))] : [])
          + block('Open pull requests', r.branches.map(pr)) + block('Open on a shared file', r.nearBranches.map(pr))
          + (r.files.length ? block('Files', r.files.map(f => row(link(window.RepoAddress.github.blob(window.__app?.ROUTES_REPO || this.hub(), this.viewsRef, f.path), f.path),
              [f.shared && 'in ' + this.plural(f.routes, 'view'), f.touch ? this.agoShort(f.touch.date) : 'no date'].filter(Boolean).join(' · '))))
            : block('Files', ['<p>None of its own. Drawn in ' + '<code class="font-mono text-sm">app/index.html</code></p>']))
          + (r.tabs?.length ? block('Tabs', ['<div class="flex flex-wrap gap-1.5">' + r.tabs.map(t => '<span class="badge badge-ghost">' + esc(t) + '</span>').join('') + '</div>']) : '') + '</article>';
      },
      async viewMount(root){
        const rows = this.viewStops.flatMap(s => s.rows);
        if (!root || !rows.length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        if (!rows.some(r => r.key === this.viewSel)) this.viewSel = rows[0].key;
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await window.gh.load(k);
        const had = VIEW_SWIPER.get(root);
        if (had) return void had.mount();
        const list = () => this.viewStops.flatMap(s => s.rows), byId = id => list().find(r => r.key === id);
        const drawn = el => { for (const b of el.querySelectorAll('[data-view-open]')) b.onclick = () => this.openAppView(byId(b.dataset.viewOpen)); };
        VIEW_SWIPER.set(root, window.linkedSwiper.attach({
          root, list: root.querySelector('[data-views-list]'), detail: root.querySelector('[data-views-card]'),
          key: 'row', noun: 'view', dragSplitter: 'map-views', listMax: 'max-h-[min(38dvh,18rem)]',
          ids: () => list().map(r => r.key), sel: () => this.viewSel, name: id => ({ title: byId(id)?.label || '' }),
          body: id => byId(id) ? this.viewCard(byId(id)) : '', drawn, onPick: id => { this.viewSel = id; },
        }));
        window.addEventListener('resize', () => { if (this.mapTab === 'views') this.paneFit(root, 320); });
      },
      get viewsWithoutCode(){ return this.viewRows.filter(r => !r.hasOwnCode).length; },
      // Counts the narrow join only. Counting `near` too is what made the first
      // render claim work open on eleven of twenty-four routes off three PRs.
      get viewsInFlight(){ return this.viewRows.filter(r => r.branches.length).length; },

      // What a BRANCH row is working on: the reciprocal of the Routes pane's
      // per-route branch list, off the same data and the same rule. Answers
      // only for the hub's own branches, because routes are one page in one
      // repo; every other repo's rows get nothing rather than a guess, which is
      // why this returns null instead of an empty result.
      async loadAppViews(force){
        if (!this.authedHub || this.viewsBusy) return;
        // Attempt-once, not success-once: guarding on viewsLoadedAt would make
        // one thrown error relaunch the load forever off the x-effect below.
        if (this.viewsTried && !force) return;
        this.viewsTried = true;
        if (!window.RouteJoin || !window.routeActivity) {
          try {
            await window.gh.load('kits/route-activity.js');
            await window.gh.load('kits/route-join.js');
          } catch { return; }
        }
        this.viewsBusy = true;
        this.viewsError = '';
        try {
          const ref = this.viewsRef;
          // The manifest and the pull-request file lists, shared with the
          // estate's Branches rows and held by the shell so one read serves
          // both. Re-run it only when no pane has it at this ref, or the caller
          // forced it: it is a manifest read, a pull list, and a file list per
          // open pull request.
          const gh = await window.__app.loadRouteJoin(
                       force || !this.routeManifest || this.routeJoinRef !== ref)
                     || new window.GH({ token: window.TOKEN, repo: window.__app.ROUTES_REPO, ref });
          const manifest = this.routeManifest;
          if (!manifest) throw new Error('no route manifest at ' + ref);

          // One last-commit read per declared file. The shell's own file
          // rides the same list, so its row is dated by the same mechanism even
          // though it is excluded from attribution.
          const paths = window.routeActivity.pathsToRead(manifest);
          this.viewTouches = await window.RouteJoin.dates(gh, paths, ref);
          // A read that fails leaves its file undated (RouteJoin.pool), so all
          // of them undated is a failure and not a reading.
          if (paths.length && !Object.keys(this.viewTouches).length) throw new Error('GitHub gave no date for any of ' + paths.length + ' files at ' + ref);
          this.viewsLoadedAt = new Date().toISOString();
        } catch (e) {
          this.viewsError = e?.message || String(e);
        } finally { this.viewsBusy = false; }
      },

      // Open a route from its row, through the shell's own dispatcher, so it is
      // the same navigation a header tab performs: no reload, one history
      // entry, and the URL stamped by the view's own rule.
      //
      // Only a bare `?view=<key>` is offered. An address carrying a placeholder
      // (a repo, a file path, a promoted page) cannot be opened from a row that
      // does not know which one, and a link that lands nowhere is worse than no
      // link; those rows show the address as text instead. The repo-scoped
      // views open against whichever repo is current, which is what tapping
      // them in the sidebar does.
      viewIsOpenable(r){ return !!window.routeActivity?.openable(r); },
      openAppView(r){
        if (!this.viewIsOpenable(r)) return;
        window.__app?.routeFromUrl?.({ view: r.key });
      },
    };
  });
}
if (window.Alpine?.data) registerMapViews();
else document.addEventListener('alpine:init', registerMapViews);
(window.__mapParts = window.__mapParts || {}).views = true;
