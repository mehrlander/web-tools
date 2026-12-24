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
      useRef, tally, mapStickGroup, mapToolbar,
    } = window.MapUi;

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
              <span class="text-base-content/50"
                    x-text="'· ' + viewsWithoutCode + ' with no file of their own'"></span>
              <span x-show="viewsInFlight" class="text-primary"
                    x-text="'· ' + viewsInFlight + ' with work open'"></span>
              <span x-show="viewsFlattened" class="text-base-content/50"
                    data-title-tip="A sub-tab addressed as its own ?view= key. Each was a nav stop once and kept its key so saved links resolve, which is why it sits under another destination here."
                    x-text="'· ' + viewsFlattened + ' sub-tabs with a view key'"></span>
              <span x-show="viewsRef !== 'main'"
                    class="badge badge-sm badge-ghost font-mono gap-1"
                    :data-title-tip="'read at ' + viewsRef">
                <i class="ph ph-git-branch"></i><span x-text="viewsRef"></span></span>
              <span class="ml-auto font-mono text-sm text-base-content/40"
                    x-show="viewsLoadedAt" x-text="agoShort(viewsLoadedAt)"></span>
            </div>`)}
            <p x-show="!authedHub" class="text-base text-base-content/60">
              Routes are read from the hub's own history. Add a token on Repos to see them.
            </p>

            <div x-show="authedHub && viewsBusy && !viewRows.length"
                 class="text-base text-base-content/50 italic py-6">Dating the routes…</div>

            <!-- Same shape as the Chats failure state, and for the same
                 reason: the loader will not retry itself, so the retry has to
                 be a gesture. -->
            <div x-show="authedHub && viewsError"
                 class="rounded-xl border border-warning/40 bg-warning/10 p-4 mb-4">
              <div class="flex items-start gap-2">
                <i class="ph ph-warning-circle text-lg text-warning shrink-0 mt-0.5"></i>
                <div class="min-w-0">
                  <p class="text-base">Could not read the routes.</p>
                  <p class="text-sm text-base-content/60 font-mono mt-1 break-words" x-text="viewsError"></p>
                </div>
              </div>
              <button @click="loadAppViews(true)" :disabled="viewsBusy"
                      class="btn btn-ghost btn-sm gap-1.5 text-base mt-2">
                <i class="ph" :class="viewsBusy ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                <span x-text="viewsBusy ? 'Reading…' : 'Retry'"></span>
              </button>
            </div>

            <!-- The census, in one line. Three figures, and the second is the
                 one worth the pane: how many destinations have no code that is
                 theirs alone. It is a reading of the app's shape, not a to-do,
                 which is why it states the number and stops. -->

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
            <!-- Declared a List with named parts (data/ui-units/codebook.md,
                 "Declaring a pattern in markup"); nothing at runtime reads the
                 attributes. A nav stop's line is a group; the caret's
                 expansion is the item's body. -->
            <div x-show="authedHub && viewRows.length"
                 class="flex flex-col border-y border-base-300/50 mb-4"
                 data-pattern="list" data-part="list">
              <template x-for="(s, i) in viewStops" :key="s.stop">
                <div class="py-2" :class="i ? 'border-t border-base-300/50' : ''">
                  <!-- The stop's own line, only where it owns more than one
                       route. It carries no date of its own: the freshest row is
                       directly below it and would be saying the same thing
                       twice, which is the noise a heading is supposed to save. -->
                  <div x-show="!s.solo" class="flex items-baseline gap-2 mb-1.5 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                    <span class="text-base font-semibold" x-text="s.stop"></span>
                    <span class="font-mono text-sm text-base-content/30" data-part="meta"
                          :data-title-tip="s.rows.length + ' views under one nav stop'"
                          x-text="s.rows.length"></span>
                    <!-- nowrap: inside a badge a two-word label breaks across
                         two lines and the pill's own border reads as a strike
                         through the text. Measured at 390 px. -->
                    <span x-show="s.open" data-part="meta"
                          class="badge badge-sm badge-primary badge-outline font-mono shrink-0 whitespace-nowrap"
                          x-text="s.open + ' open'"></span>
                  </div>
                  <div :class="s.solo ? '' : 'pl-3 border-l-2 border-base-300/60 flex flex-col gap-2.5'">
                  <template x-for="r in s.rows" :key="r.key">
                    <div :class="s.solo ? '' : 'min-w-0'" data-part="item">
                      <!-- The row proper. The label opens the route where the
                           address can be honoured, and is plain text where it
                           cannot: an address carrying a placeholder has no
                           single destination, so offering a tap would be
                           offering a guess. -->
                      <div class="flex items-baseline gap-2 flex-wrap">
                        <button x-show="viewIsOpenable(r)" @click="openAppView(r)"
                                class="text-base font-medium hover:underline shrink-0" data-part="title"
                                :class="viewIsShell(r) ? 'text-base-content/60' : 'text-primary'"
                                x-text="r.label"></button>
                        <span x-show="!viewIsOpenable(r)" class="text-base font-medium shrink-0" data-part="title"
                              :class="viewIsShell(r) ? 'text-base-content/50' : ''"
                              x-text="r.label"></span>
                        <!-- The placeholders are trimmed off; the ellipsis says
                             so and the tooltip carries the full shape. -->
                        <code class="text-sm text-base-content/40 font-mono" data-part="meta" :data-title-tip="r.address">
                          <span x-text="viewShortAddress(r)"></span><span
                            x-show="viewAddressTruncated(r)" class="opacity-50">…</span></code>
                        <!-- The stop line already names the group for a folded
                             stop, so the row only says it when it stands alone. -->
                        <span x-show="s.solo" class="text-sm text-base-content/30" data-part="meta"
                              x-text="viewGroupLabel(r.group)"></span>
                        <span x-show="r.branches.length" data-part="meta"
                              class="badge badge-sm badge-primary badge-outline font-mono shrink-0 whitespace-nowrap"
                              x-text="r.branches.length + ' open'"></span>
                        <!-- A PR whose only hit is a file several routes share
                             is NEAR this route, not on it. Shown, because it
                             may well be the work; ghosted and uncounted,
                             because nothing here can tell. -->
                        <span x-show="r.nearBranches.length" data-part="meta"
                              class="badge badge-sm badge-ghost font-mono shrink-0 whitespace-nowrap"
                              :data-title-tip="'touches a file this route shares, so it may or may not be this route'"
                              x-text="r.nearBranches.length + ' near'"></span>
                        <div class="grow"></div>
                        <!-- The date, and the caveat attached to it rather
                             than filed somewhere else. "shared" means the row
                             is standing on a file several routes carry, so the
                             date is the truest available and not a claim about
                             this route in particular. -->
                        <template x-if="r.lastTouch">
                          <a :href="r.lastTouch.url" target="_blank" rel="noopener" data-part="meta"
                             class="font-mono text-sm tabular-nums shrink-0 hover:text-primary"
                             :class="r.borrowed ? 'text-base-content/30' : 'text-base-content/60'"
                             :data-title-tip="r.lastTouch.subject + ' · ' + r.lastTouch.shortSha">
                            <span x-text="agoShort(r.lastTouch.date)"></span>
                            <span x-show="r.borrowed" class="italic ml-1">shared</span>
                          </a>
                        </template>
                        <span x-show="!r.lastTouch" class="font-mono text-sm text-base-content/30 shrink-0" data-part="meta"
                              x-text="r.hasOwnCode ? 'unread' : 'no code'"></span>
                      </div>
                      <div class="flex items-baseline gap-2 mt-0.5">
                        <p class="text-sm text-base-content/50 min-w-0" data-part="summary" x-text="r.what"></p>
                        <button @click="toggleViewRow(r.key)" data-part="actions"
                                class="ml-auto shrink-0 text-sm text-base-content/40 hover:text-primary">
                          <i class="ph" :class="viewOpenRow === r.key ? 'ph-caret-up' : 'ph-caret-down'"></i>
                        </button>
                      </div>

                      <!-- Expanded: what the row is standing on. Every declared
                           file with its own date and how many routes it
                           carries, then the open PRs that touch it and which
                           file each one hit. This is where the coarseness
                           becomes legible instead of merely disclosed. -->
                      <template x-if="viewOpenRow === r.key">
                        <div class="mt-2 pl-3 border-l-2 border-base-300 flex flex-col gap-1.5" data-part="body">
                          <!-- The full address, where the row trimmed it. Here
                               rather than on the row because it is a shape to
                               read once, not a label to scan. -->
                          <code x-show="viewAddressTruncated(r)"
                                class="text-sm font-mono text-base-content/50 break-all"
                                x-text="r.address"></code>
                          <p x-show="r.note" class="text-sm text-base-content/50 italic" x-text="r.note"></p>
                          <p x-show="!r.files.length && !r.note" class="text-sm text-base-content/50 italic">
                            No file of its own.
                          </p>
                          <template x-for="f in r.files" :key="f.path">
                            <div class="flex items-baseline gap-2 text-sm">
                              <code class="font-mono text-base-content/70 truncate min-w-0" x-text="f.path"></code>
                              <span x-show="f.shared"
                                    class="shrink-0 text-base-content/30 font-mono"
                                    :data-title-tip="'carries ' + f.routes + ' routes'"
                                    x-text="'×' + f.routes"></span>
                              <div class="grow"></div>
                              <span class="font-mono tabular-nums text-base-content/40 shrink-0"
                                    x-text="f.touch ? agoShort(f.touch.date) : '—'"></span>
                            </div>
                          </template>
                          <template x-if="r.tabs">
                            <div class="flex items-center gap-1 flex-wrap pt-1">
                              <span class="text-sm text-base-content/40">tabs:</span>
                              <template x-for="t in r.tabs" :key="t">
                                <code class="text-sm font-mono text-base-content/50 bg-base-200/60 rounded px-1.5"
                                      x-text="t"></code>
                              </template>
                            </div>
                          </template>
                          <template x-for="b in r.branches.concat(r.nearBranches)" :key="b.pr">
                            <div class="flex items-baseline gap-2 text-sm pt-1">
                              <i class="ph ph-git-pull-request text-base shrink-0"
                                 :class="r.branches.includes(b) ? 'text-primary' : 'text-base-content/30'"></i>
                              <a :href="b.url" target="_blank" rel="noopener"
                                 class="hover:underline truncate min-w-0"
                                 :class="r.branches.includes(b) ? 'text-primary' : 'text-base-content/40'"
                                 x-text="'#' + b.pr + ' ' + b.title"></a>
                              <span x-show="!r.branches.includes(b)"
                                    class="shrink-0 italic text-base-content/30">near</span>
                              <span class="shrink-0 font-mono text-base-content/30"
                                    :data-title-tip="b.hits.join(', ')"
                                    x-text="b.hits.length + (b.hits.length === 1 ? ' file' : ' files')"></span>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>
                  </template>
                  </div>
                </div>
              </template>
            </div>

            <!-- The shell, on its own row, because it is every route's file
                 and therefore no route's signal. Excluding it silently would
                 leave a reader wondering why the busiest file in the app never
                 dates anything. -->
            <template x-if="authedHub && viewShellRow">
              <div class="rounded-xl border border-base-300 bg-base-200/30 p-3 text-sm">
                <div class="flex items-baseline gap-2 flex-wrap">
                  <i class="ph ph-browsers text-base text-base-content/50"></i>
                  <span class="font-medium text-base">Shell</span>
                  <code class="font-mono text-base-content/60" x-text="viewShellRow.path"></code>
                  <span class="text-base-content/40 font-mono"
                        x-text="'×' + viewShellRow.routes"></span>
                  <div class="grow"></div>
                  <template x-if="viewShellRow.touch">
                    <a :href="viewShellRow.touch.url" target="_blank" rel="noopener"
                       class="font-mono tabular-nums text-base-content/50 hover:text-primary"
                       :data-title-tip="viewShellRow.touch.subject"
                       x-text="agoShort(viewShellRow.touch.date)"></a>
                  </template>
                </div>
                <p class="text-base-content/50 mt-1" x-text="viewShellRow.note"></p>
              </div>
            </template>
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
      viewOpenRow: '',        // the expanded row's key; one at a time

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
      // The group survives as a per-row label rather than as a section, so the
      // one thing it must do is name itself. Kept off the row data because the
      // manifest already holds it and the kit should not copy it forward.
      viewGroupLabel(key){
        const m = this.routeManifest;
        return (m?.groups || []).find(g => g.key === key)?.label || key;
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
      // The shell group is not a screen this app draws (a promoted page, a
      // tokenless read of someone else's repo), so it reads in the muted tone
      // rather than announcing itself in the same weight as a real destination.
      viewIsShell(r){ return r.group === 'shell'; },
      // How many routes are sub-tabs wearing a top-level key. Stated ONCE, as a
      // figure beside the pane's other aggregates, rather than as a sentence
      // repeated on each folded stop: the sentence was identical three times
      // and cost two lines apiece on a phone, while the indent already says a
      // stop owns its rows. What the indent cannot say is how much of the list
      // this accounts for, so that is the part worth a number.
      get viewsFlattened(){
        return this.viewStops.reduce((n, s) => n + s.rows.length - 1, 0);
      },
      get viewShellRow(){
        const m = this.routeManifest, touches = this.viewTouches;
        if (!window.routeActivity || !m) return null;
        return window.routeActivity.shellRow(m, { touches });
      },
      // How many routes have no file of their own. The pane's one aggregate,
      // and the reason it is here rather than in the kit: it is a reading of
      // the app, and it belongs where the reading is shown.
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
          this.viewTouches = await window.RouteJoin.dates(
            gh, window.routeActivity.pathsToRead(manifest), ref);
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
      toggleViewRow(key){ this.viewOpenRow = this.viewOpenRow === key ? '' : key; },
    };
  });
}
if (window.Alpine?.data) registerMapViews();
else document.addEventListener('alpine:init', registerMapViews);
(window.__mapParts = window.__mapParts || {}).views = true;
