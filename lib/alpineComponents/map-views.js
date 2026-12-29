// map-views.js: the Map's Views tab (map.js, MAP_PARTS), in a file of its own.
// The app's own addresses, ranked by when the code behind each last changed
// (kits/route-activity.js), with the pull requests that touch them.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapViews() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'views',
        shape: 'collection',
        row: 'One view of the app, an address it can be sent to.',
        key: 'key; views are grouped by stop',
        sources: [
          { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'base', note: 'the row keyed shell is not a view; it is the Shell line at the foot; the tab reads only with a token' },
          { source: 'POST /graphql (LastCommits)', kind: 'endpoint', role: 'joined', on: 'file path, in the view\'s files', note: 'the date of a view, which orders the list, and of each file on its card' },
          { source: 'GET /repos/mehrlander/web-tools/pulls?state=open&per_page=30', kind: 'endpoint', role: 'joined', on: 'a file the pull request changes, in the view\'s files', note: 'the open and nearby counts; titles and links on the card' },
          { source: 'POST /graphql (MergedFiles)', kind: 'endpoint', role: 'joined', on: 'file path, in the view\'s files', cache: 'indexedDB:web-tools-kept-files/blobs', note: 'the files each open pull request changes, kept until its head moves' },
          { source: 'GET /repos/mehrlander/web-tools/pulls/{number}/files', kind: 'endpoint', role: 'joined', on: 'file path, in the view\'s files', cache: 'indexedDB:web-tools-kept-files/blobs', note: 'the same files, for a pull request the GraphQL read did not answer or that is the only one left to read' },
          { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'group, in rows whose registry is app-routes', note: 'the group\'s label, on the picked view\'s card only' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapViews', function () {
    const {
      useRef, esc, tally, mapToolbar,
    } = window.MapUi;

    return {
      tabReads() { return this.loadAppViews(); },

      tabSources({ add }) {
        add('docs/app-routes.csv', 'Route declarations', '', this.hub(), this.viewsRef || useRef());
      },

      template: `
          <!-- ── Views: the app's own destinations, dated ────────────────
               Every address the app can be sent to, ranked by when the code
               behind it last moved, with whatever is open against it now.

               It reads docs/app-routes.csv, one row an address, and joins it to
               the hub's own history.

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
               route with no narrow file is a route with no code of its own. -->
          <section x-show="mapTab==='views'">
            ${mapToolbar(`<div x-show="authedHub && viewRows.length" class="flex items-center flex-wrap gap-x-3 gap-y-1 text-sm">
              ${tally('route', 'viewRows.length')}
              <span x-show="viewsInFlight" class="text-primary" x-text="viewsInFlight + ' with an open pull request'"></span>

              <span x-show="viewsRef !== 'main'"
                    class="badge badge-sm badge-ghost font-mono gap-1"
                    :data-title-tip="'read at ' + viewsRef">
                <i class="ph ph-git-branch"></i><span x-text="viewsRef"></span></span>
              <span class="ml-auto font-mono text-sm text-base-content/40"
                    x-show="viewsLoadedAt" x-text="'read ' + window.GH.ago(viewsLoadedAt)"></span>
            </div>`)}
            <p x-show="!authedHub" class="text-base text-base-content/60">
              Views are read from the hub's own history. Add a token on Repos to see them.
            </p>

            <div x-show="authedHub && viewsBusy && !viewRows.length"
                 class="text-base text-base-content/50 italic py-6">Reading dates…</div>

            <div x-show="authedHub && viewsError"
                 class="rounded-xl border border-warning/40 bg-warning/10 p-4 mb-4">
              <div class="flex items-start gap-2">
                <i class="ph ph-warning-circle text-lg text-warning shrink-0 mt-0.5"></i>
                <div class="min-w-0">
                  <p class="text-base" x-text="viewRows.length ? 'No dates' : 'Could not read the views.'"></p>
                  <p class="text-sm text-base-content/60 font-mono mt-1 break-words" x-text="viewsError"></p>
                </div>
              </div>
              <button @click="loadAppViews(true)" :disabled="viewsBusy"
                      class="btn btn-ghost btn-sm gap-1.5 text-base mt-2">
                <i class="ph" :class="viewsBusy ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                <span x-text="viewsBusy ? 'Reading…' : 'Retry'"></span>
              </button>
            </div>

            <p x-show="viewsLeft && !viewsError" class="text-sm text-error mb-3" x-text="viewsLeft?.text" :data-title-tip="viewsLeft?.tip || null"></p>

            <!-- Ranked, then folded into nav stops, with the order taken from the
                 ranking so that freshest first holds at both levels (the kit). A
                 stop that owns one route draws as a plain row. -->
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
                 x-effect="mapTab === 'views' && viewIds && [viewsBusy] && $nextTick(() => viewMount($el))">
              <div data-views-list role="listbox" aria-label="Views" data-slot="list" data-part="list">
              <template x-for="s in viewStops" :key="s.stop">
                <div role="group" :aria-label="s.stop">
                  <div x-show="!s.solo" class="flex items-baseline gap-2 px-2.5 mt-2 border-b border-base-300 sticky top-0 z-10 bg-base-100" data-part="group">
                    <span class="text-base font-semibold" x-text="s.stop"></span>
                    <span class="text-sm text-base-content/60 tabular-nums" data-part="meta" x-text="plural(s.rows.length, 'view')"></span>
                  </div>
                  <template x-for="r in s.rows" :key="r.key">
                    <div :data-row="r.key" data-part="item" role="option" :tabindex="r.key === viewSel ? 0 : -1" :aria-selected="String(r.key === viewSel)"
                         class="flex cursor-pointer items-baseline gap-2 border-b border-base-200 py-1.5 pr-2.5 hover:bg-base-200 aria-selected:bg-primary/10" :class="s.solo ? 'pl-2.5' : 'pl-6'">
                      <span class="text-base font-medium shrink-0" data-part="title" x-text="r.label"></span>
                      <code class="min-w-0 truncate text-sm text-base-content/50 font-mono" data-part="meta" x-text="viewShortAddress(r) + (viewAddressTruncated(r) ? '…' : '')"></code>
                      <span x-show="r.tabs?.length > 1" class="shrink-0 text-sm tabular-nums text-base-content/60" data-part="meta" x-text="plural(r.tabs?.length || 0, 'tab')"></span>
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
                       :data-title-tip="viewShellRow.touch.subject" x-text="window.GH.agoShort(viewShellRow.touch.date)"></a>
                  </template>
                </div>
              </template>
              </div>
              <div data-views-card data-part="detail"></div>
            </div>
          </section>
      `,

      // ── Views: the app's own destinations, dated ──────────────────────────
      // Every address the app can be sent to, ranked by when the code behind
      // it last moved, with whatever pull request is open against it now.
      //
      // The manifest, the pull-request file lists and the pool are the shell's
      // (loadRouteJoin there): the estate's branch rows read the same join for
      // their own chips, so one read serves both panes.
      get routeManifest(){ return window.__app?.routeManifest || null; },
      get routeBranchFiles(){ return window.__app?.routeBranchFiles || []; },
      get routeJoinRef(){ return window.__app?.routeJoinRef || ''; },
      get viewsRef(){ return window.__app?.routesRef || 'main'; },
      get authedHub(){ return this.hasToken(); },
      viewTouches: {},        // path -> { date, sha, subject, url, author }
      viewsBusy: false,
      viewsLoadedAt: '',
      viewsError: '', viewsLeft: null,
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
      viewGroupLabel(key){ return (this.routeManifest?.groups || []).find(g => g.key === key)?.label || key; },
      get viewIds(){ return this.viewRows.map(r => r.key + ':' + (r.lastTouch?.sha || '') + ':' + r.branches.length).join(' '); },
      // A row's age, or why it has none: it is drawn in the shell's own file,
      // or GitHub gave its files no date. With no date read at all it is blank,
      // and the box above the list says so once.
      get viewDated(){ return Object.keys(this.viewTouches).length > 0; },
      viewWhen(r){
        if (!r.lastTouch) return !r.hasOwnCode ? 'no own file' : this.viewDated ? 'no date' : '';
        return window.GH.agoShort(r.lastTouch.date) + (r.borrowed ? ', shared file' : '');
      },
      // One view: what it shows, the note kept for it, the pull requests and files it stands on with
      // their dates, its tabs, and its address in full.
      viewCard(r){
        const link = (href, text, cls = 'link decoration-base-content/30 hover:text-primary') => '<a class="' + cls + ' min-w-0 break-words" target="_blank" rel="noopener" href="' + esc(href) + '">' + esc(text) + '</a>';
        const block = (label, rows) => rows.length ? '<section class="flex flex-col gap-1.5"><h3 class="text-sm font-semibold text-base-content/60">' + label + '</h3>' + rows.join('') + '</section>' : '';
        const row = (left, right) => '<div class="flex flex-wrap items-baseline gap-x-3"><span class="min-w-0 break-all">' + left + '</span><span class="ml-auto text-sm text-base-content/60 whitespace-nowrap">' + right + '</span></div>';
        const pr = b => row(link(b.url, '#' + b.pr + ' ' + b.title), '<span data-title-tip="' + esc(b.hits.join(', ')) + '">' + this.plural(b.hits.length, 'file') + '</span>');
        // The other views a file draws, each a button that picks it; past three, how many.
        const byFile = window.routeActivity.routesByFile(this.routeManifest), label = key => this.viewRows.find(x => x.key === key)?.label || key;
        const also = f => { const keys = (byFile.get(f.path) || []).filter(k => k !== r.key);
          return !keys.length ? '' : keys.length > 3 ? 'in ' + this.plural(f.routes, 'view')
            : 'also ' + keys.map(k => '<button type="button" class="link cursor-pointer decoration-base-content/30 hover:text-primary" data-view-pick="' + esc(k) + '">' + esc(label(k)) + '</button>').join(', '); };
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-view-card="' + esc(r.key) + '"><p>' + esc(r.what) + '</p>'
          + '<div class="flex flex-wrap items-center gap-3">' + (this.viewIsOpenable(r) ? '<button type="button" class="btn btn-sm btn-primary btn-soft" data-view-open="' + esc(r.key) + '">Go to ' + esc(r.label) + '<i class="ph ph-arrow-right" aria-hidden="true"></i></button>' : '')
          + '<code class="font-mono text-sm text-base-content/60 break-all">' + esc(r.address) + '</code><span class="text-sm text-base-content/60">Scope: ' + esc(this.viewGroupLabel(r.group)) + '</span></div>'
          + block('Note', r.note ? ['<p>' + esc(r.note) + '</p>'] : [])
          + block('Last change', r.lastTouch ? [row(link(r.lastTouch.url, r.lastTouch.subject), esc(window.GH.agoShort(r.lastTouch.date)))] : [])
          + block('Open pull requests', r.branches.map(pr)) + block('Open on a shared file', r.nearBranches.map(pr))
          + (r.files.length ? block('Files', r.files.map(f => row(link(window.RepoAddress.github.blob(window.__app?.ROUTES_REPO || this.hub(), this.viewsRef, f.path), f.path),
              [also(f), f.touch ? window.GH.agoShort(f.touch.date) : this.viewDated ? 'no date' : ''].filter(Boolean).join(' · '))))
            : block('Files', ['<p>None of its own. Drawn in ' + '<code class="font-mono text-sm">app/index.html</code></p>']))
          + (r.tabs?.length ? block('Tabs', ['<div class="flex flex-wrap gap-1.5">' + r.tabs.map(t => '<span class="badge badge-ghost">' + esc(t) + '</span>').join('') + '</div>']) : '') + '</article>';
      },
      viewMount(root){
        const rows = () => this.viewStops.flatMap(s => s.rows);
        return this.strip(root, { sel: 'viewSel', rows, later: this.viewsBusy, id: r => r.key, name: r => ({ title: r.label }), card: r => this.viewCard(r),
          drawn: el => {
            for (const b of el.querySelectorAll('[data-view-open]')) b.onclick = () => this.openAppView(rows().find(r => r.key === b.dataset.viewOpen));
            for (const b of el.querySelectorAll('[data-view-pick]')) b.onclick = () => root.querySelector('[data-row="' + b.dataset.viewPick + '"]')?.click();
          },
          noun: 'view', splitter: 'map-views', listMax: 'max-h-[min(38dvh,18rem)]' });
      },

      // Counts the narrow join only. Counting `near` too is what made the first
      // render claim work open on eleven of twenty-four routes off three PRs.
      get viewsInFlight(){ return this.viewRows.filter(r => r.branches.length).length; },

      async loadAppViews(force){
        if (!this.authedHub || this.viewsBusy || (this.viewsLoadedAt && !force)) return;
        this.viewsBusy = true;
        this.viewsError = '';
        this.asksAgain('viewsError');
        this.viewsLeft = null;
        try {
          // `retry`, since the loader answers a failed file with the same failure.
          if (!window.routeActivity) await window.gh.load('kits/route-activity.js', { retry: true });
          if (!window.RouteJoin) await window.gh.load('kits/route-join.js', { retry: true });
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
          const { touches, unread } = await window.RouteJoin.dates(gh, paths, ref);
          this.viewTouches = touches;
          this.viewsLeft = window.GH.leftOut(unread, 'file');
          if (paths.length && !Object.keys(touches).length) throw new Error('GitHub gave no date for any of ' + paths.length + ' files at ' + ref);
          this.viewsLoadedAt = new Date().toISOString();
        } catch (e) {
          this.viewsError = (e.at ? e.at + ': ' : '') + window.GH.why(e);
          this.noteOf(e, 'The views show no dates', undefined, 'viewsError');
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
