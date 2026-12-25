// kits/fab-new.js: the floor panel's New tab, one row per change with the pages it touched (window.FabNew).
// Open pull requests from the activity cache and merged ones from a search, with
// the headlines that name them. The app's header counts its rows not yet
// reviewed, and the app's dock draws the same list (pagesBody).
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  new: {
    template: 'PAGES_BODY', pattern: 'list',
    departs: 'Items are grouped into day bands; an item is one pull request with a pill per page it changed, and expands its walkthrough stops in place.',
    loaders: ['loadRecent', '_recentActivity', '_recentEnrich', '_mergedSearch', '_prFiles', '_routeManifest', '_hubPageTitles', '_repoPageTitles', '_walkShapesFill', 'loadNews', '_sessionLoad'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'not yet reviewed count', kind: 'file', from: 'mehrlander/web-tools-private:reviews/new-material.json', key: 'reviewed', note: 'written on a first review saved with a token; absent on main until then, and kept in localStorage without a token' },
        { field: 'where reviews are kept', kind: 'derived', from: 'whether a token is saved' },
        { field: 'session filter', kind: 'endpoint', from: 'GET /search/commits (Claude-Session trailer)', key: 'items[].{repository.full_name,sha}' },
        { field: 'session filter label', kind: 'derived', from: 'the session the floor was opened for' },
        { field: 'rows shown', kind: 'derived', from: 'the newest FLOOR_FINDS, and as many more per tap of Show more' },
      ] },
      { part: 'Item group', fields: [
        { field: 'day band', kind: 'derived', from: 'the row\'s time, as a local day' },
      ] },
      { part: 'Item', fields: [
        { field: 'open pull request pages', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.openPRs[].{number,title,head,updatedAt,pages,body}' },
        { field: 'open pull request files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}/files', key: '[].filename' },
        { field: 'merged pull requests', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].{number,title,pull_request.merged_at,body}' },
        { field: 'merged pull request files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}/files', key: '[].filename' },
        { field: 'merged pull request files', kind: 'endpoint', from: 'POST /graphql (MergedFiles)', key: 'nodes[].files.nodes[].path' },
        { field: 'pull requests of a commit', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}/pulls', key: '[].{number,title,merged_at,body}' },
        { field: 'files of a direct commit', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/commits/{sha}', key: 'files[].filename' },
        { field: 'view a file draws', kind: 'file', from: 'mehrlander/web-tools:docs/app-routes.csv', key: 'files' },
      ] },
      { part: 'Title', fields: [
        { field: 'page title (this repo)', kind: 'file', from: 'mehrlander/web-tools:pages/pages.csv', key: 'title by href' },
        { field: 'page title (another repo)', kind: 'file', from: '{owner}/{repo}:.web-tools.json', key: 'pages[].title' },
        { field: 'view label', kind: 'file', from: 'mehrlander/web-tools:docs/app-routes.csv', key: 'label' },
        { field: 'view group label', kind: 'file', from: 'mehrlander/web-tools:docs/vocabularies.csv', key: 'app-routes rows, through routeActivity.manifest' },
      ] },
      { part: 'Meta', fields: [
        { field: 'pull request number', kind: 'derived', from: 'openPRs[].number' },
        { field: 'merge date', kind: 'derived', from: 'pull_request.merged_at' },
        { field: 'repo tint', kind: 'file', from: '{owner}/{repo}:.web-tools.json', key: 'tone' },
        { field: 'walkthrough mark', kind: 'derived', from: 'the PR body\'s Walkthrough link' },
        { field: 'walkthrough step count', kind: 'file', from: 'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json', key: 'steps[]' },
        { field: 'seen (dimmed)', kind: 'browser', from: 'localStorage:wt:recentSeen' },
      ] },
      { part: 'Summary', fields: [
        { field: 'guide line', kind: 'derived', from: 'the PR body\'s "What this PR does" line' },
        { field: 'headline', kind: 'file', from: 'mehrlander/web-tools-private:progress/headlines/{YYYY-Www}.json', key: 'headlines[].{line,prs}' },
      ] },
      { part: 'Body', fields: [
        { field: 'walkthrough stops', kind: 'file', from: 'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json', key: 'steps[]' },
      ] },
    ],
    models: [
      { row: 'One pull request, open or merged in the last 14 days, with the pages and views it changed; with a session chosen, also one of its commits that no pull request brought in.',
        key: 'the repository and pull request number, or the repository and commit sha',
        base: ['mehrlander/web-tools-private:state/activity.json', 'GET /search/issues (is:pr is:merged)', 'GET /search/commits (Claude-Session trailer)'],
        joined: {
          'mehrlander/web-tools-private:reviews/new-material.json': 'repository, pull request number and time of the last change',
          'GET /repos/{owner}/{repo}/pulls/{number}/files': 'pull request number',
          'POST /graphql (MergedFiles)': 'pull request node id',
          'GET /repos/{owner}/{repo}/commits/{sha}/pulls': 'commit sha',
          'GET /repos/{owner}/{repo}/commits/{sha}': 'commit sha',
          'mehrlander/web-tools:docs/app-routes.csv': 'changed file path in the files column',
          'mehrlander/web-tools:pages/pages.csv': 'page path',
          '{owner}/{repo}:.web-tools.json': 'repository and page path',
          'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json': 'walkthrough id in the pull request body',
          'mehrlander/web-tools-private:progress/headlines/{YYYY-Www}.json': 'repository and pull request number',
          'localStorage:wt:recentSeen': 'row key',
        },
        cache: {
          'GET /search/issues (is:pr is:merged)': 'localStorage:wt:mergedSearch:{repository}',
          'GET /repos/{owner}/{repo}/pulls/{number}/files': 'localStorage:wt:prFiles:{pull request}, or sessionStorage:wt:recentFiles:{pull request}@{update time} while it is open',
          'GET /repos/{owner}/{repo}/commits/{sha}/pulls': 'localStorage:wt:commitPulls:{sha}',
          'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json': 'localStorage:fab.walkShape.{id}',
          'POST /graphql (MergedFiles)': 'localStorage:wt:prFiles:{pull request}',
          'GET /repos/{owner}/{repo}/commits/{sha}': 'localStorage:wt:commitFiles:{sha}',
        },
      },
    ],
    outside: {
      'mehrlander/web-tools:docs/vocabularies.csv': 'read with the routes for the group labels, which no row shows',
    },
  },
}; // FLOOR_ANATOMY end

// THE PAGES LIST'S BODY, one copy for two hosts: the floor panel's New
// page and the app's dock (app/index.html, DOCKS.recent), which mounts it
// against this component's own state so both read one list. Each host
// supplies the scrolling wrapper and its padding. Exposed on the component as
// `pagesBody`.
//
// ONE ROW PER CHANGE, since 2026-12-16: a pull request, open or merged, with
// the pages it changed as pills under it (the owner, 2026-12-16: one PR that
// touched eight views had made eight rows repeating its line). A page is
// something that renders at an address: an app view, a page of this app, or a
// page of another repo's app. Renderables only (the owner, 2026-12-08);
// documentation review lives in Docs. The rows come from the open pull
// requests (the activity cache, as Renders read it) and the pull requests
// merged in the last two weeks (GitHub's search, one query per repo the cache
// covers; _mergedLoad), shaped by kits/recent-renders.js changes(): a page
// changed by two pull requests is a pill under each. A row's first line is
// the change's "What this PR does" from its guide (RecentRenders.summary), or
// a headline citing the PR where the guide has none, beside its state: on
// main with the merge date, or on an open branch with its PR number. Its
// second line is a wrap of pills, one per page, coloured by kind
// (newsPillClass) and named where it is (pageLabel: a view's label, else the
// page's declared title or its repo-relative path, with the repo's short name
// first outside web-tools); a pill opens its page. Every pull request read is
// a row, one with no page and no Walkthrough included. A tap on the row opens
// the change's Walkthrough where its guide carries one, marked with footprints
// and a line saying where it opens and what it shows, else the pull request's
// diff on the branch page (RecentRenders.diffHref), marked "diff".
// The rows fall into the recency bands Renders used (pageBands: today,
// yesterday, this week, earlier). The check on a row, or a
// right-click (or a long press that raises one), marks the change reviewed
// in the New badge's review store (pageReviewed). Narrowed to one session by
// an address (&floor.session=, floorAddress), the list opens on a strip that
// says so, with an "All work" control that clears it. The newest FLOOR_FINDS
// rows are drawn, then as many more per tap of "Show more"; a band's count and
// the count waiting for review are of every row.
const PAGES_BODY = `
  <!-- THE NEW BADGE (inquiry new-badge-k5o3y2, question 7): the header's
       sparkle counts these rows until each is marked reviewed, here or by a
       right-click on the row. A row's mark is keyed on its last change, so a
       later push or merge shows it again. -->
  <div x-show="pageRows.length" class="flex items-center gap-2 px-1 pb-1 text-sm min-w-0" data-fab-pages-review>
    <i class="ph ph-sparkle text-base shrink-0 text-info"></i>
    <span class="tabular-nums" x-text="pagesUnreviewed.length ? pagesUnreviewed.length + ' not yet reviewed' : 'All reviewed'"></span>
    <i x-show="newsKind" class="ph text-base text-base-content/40" :class="newsKind === 'shared' ? 'ph-cloud-check' : 'ph-browser'"
       :data-title-tip="newsKind === 'shared' ? 'Reviews are saved to the registry, for every device' : 'Reviews are saved in this browser only: no token'"></i>
    <button type="button" x-show="pagesUnreviewed.length > 1" @click="pagesReview(pagesUnreviewed)" :disabled="newsBusy"
            class="btn btn-ghost btn-xs ml-auto shrink-0 text-base-content/75 hover:text-primary" data-fab-pages-review-all>Mark all reviewed</button>
  </div>
  <div x-show="pagesSession" class="flex items-center gap-2 px-1 pb-1 text-sm min-w-0" data-fab-pages-filter>
    <i class="ph ph-funnel text-base shrink-0 text-base-content/60"></i>
    <span class="truncate min-w-0" x-text="pagesFilterLabel" :data-title-tip="pagesSession ? 'claude.ai session ' + pagesSession : ''"></span>
    <button type="button" @click="pagesFilterClear()" class="btn btn-ghost btn-xs gap-1 ml-auto shrink-0" data-fab-pages-filter-clear
            aria-label="Show every session's work" data-title-tip="Show every session's work"><i class="ph ph-x"></i>All work</button>
  </div>
  <div x-show="pagesError" class="text-sm text-base-content/60 px-1 py-2" x-text="pagesError"></div>
  <div x-show="!pagesError &amp;&amp; pagesLoading &amp;&amp; !pageRows.length" class="text-sm text-base-content/50 px-1 py-2"
       x-text="pagesSession ? 'Reading the activity cache and this session\\'s commits…' : 'Reading the activity cache and the merged pull requests…'"></div>
  <div x-show="!pagesError &amp;&amp; !pagesLoading &amp;&amp; pagesAt &amp;&amp; !pageRows.length" class="text-sm text-base-content/50 px-1 py-2"
       x-text="pagesSession ? 'This session has no open or merged pull request yet.' : 'No pull request is open or recently merged.'"></div>
  <div class="flex flex-col gap-2 min-w-0" data-fab-pages-list x-effect="_pagesReach(Math.min(pagesShown, pageRows.length))">
    <template x-for="b in pageBandsShown" :key="b.key">
      <section class="flex flex-col min-w-0" :data-fab-pages-band="b.key">
        <h3 class="flex items-center gap-1.5 px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-base-content/60">
          <span x-text="b.label"></span><span class="font-mono tabular-nums" x-text="b.n"></span>
        </h3>
        <ul class="flex flex-col divide-y divide-base-300">
          <template x-for="r in b.rows" :key="r.key">
            <li class="min-w-0" data-fab-page-row x-effect="r.to = pageDest(r)" :data-key="r.key" :data-state="r.state" :data-kind="r.kind" :data-fab-seen="r.seen ? 'yes' : 'no'"
                :data-fab-reviewed="pageReviewed(r) ? 'yes' : 'no'" :data-items="r.items.length"
                @contextmenu="$event.preventDefault(); pageReviewed(r) || pagesReview([r])">
              <div class="flex items-stretch gap-0.5 min-w-0">
              <div class="flex-1 flex flex-col min-w-0">
              <button type="button" @click="pagesGo(r)" :data-title-tip="pageWhere(r, r.to)"
                      class="flex flex-col gap-0.5 rounded px-1 py-1 hover:bg-base-200 min-w-0 text-left cursor-pointer border border-transparent"
                      :class="(recentOpened === r.key ? 'ring-1 ring-primary' : '') + (r.to?.stays ? '' : ' border-dashed !border-base-content/30')"
                      :data-fab-stays="r.to?.stays ? 'yes' : 'no'">
                <span class="flex items-center gap-2 min-w-0 w-full" :class="r.seen ? 'opacity-60' : ''">
                  <span class="min-w-0 flex-1 truncate text-sm text-base-content/90" data-fab-page-headline
                        :data-fab-page-line="r.summary ? 'summary' : r.headline ? 'headline' : 'title'" x-text="pageLabel(r)"></span>
                  <i x-show="!r.to?.stays" class="ph ph-arrow-up-right text-sm shrink-0" data-fab-recent-leaves></i>
                  <i x-show="r.walk &amp;&amp; !walkShapeOf(r)?.stops?.length" class="ph ph-footprints text-sm shrink-0 text-primary" data-fab-page-walk="yes"
                     aria-label="Opens its walkthrough" :data-title-tip="'Opens its walkthrough' + (walkWords(r) ? ': ' + walkWords(r) : '')"></i>
                  <span class="shrink-0 flex items-center gap-1 font-mono text-xs text-base-content/60 whitespace-nowrap" data-fab-page-state
                        :data-title-tip="r.state === 'open' ? 'On an open branch: ' + r.repo + '#' + r.number + ', pushed ' + r.at : 'On main: ' + r.id + (r.number ? ', merged ' : ', committed ') + r.at">
                    <i class="ph text-sm" :class="r.state === 'open' ? 'ph-git-pull-request text-primary' : 'ph-git-merge text-success'"></i>
                    <span x-text="r.state === 'open' ? pagePr(r) : pageDate(r.at)"></span>
                  </span>
                </span>
                <span class="flex items-center gap-2 min-w-0 w-full pl-1 text-xs text-base-content/70">
                  <span class="shrink-0 inline-flex items-center gap-0.5 font-medium" :class="pageDestClass(r, r.to)" data-fab-page-dest
                        :data-dest="r.to?.mark"><i class="ph text-sm" :class="r.to?.icon"></i><span x-text="r.to?.name"></span></span>
                  <span x-show="!r.walk" class="shrink-0 inline-flex items-center gap-0.5" data-fab-page-diff
                        :data-title-tip="'Opens the diff of ' + pagePr(r) + (r.number ? ' on the branch page' : ' on GitHub')"><i class="ph ph-git-diff text-sm"></i><span>diff</span></span>
                  <template x-if="r.walk &amp;&amp; walkShapeOf(r)">
                    <span class="flex items-center gap-2 min-w-0" data-fab-walk-kinds :aria-label="walkWords(r)">
                      <span class="font-mono tabular-nums" data-fab-walk-steps
                            x-text="walkShapeOf(r).steps + (walkShapeOf(r).steps === 1 ? ' step' : ' steps')"></span>
                      <template x-for="k in walkShapeOf(r).kinds" :key="k.id">
                        <span class="inline-flex items-center gap-0.5 rounded-full bg-base-200 px-1.5 py-px" :data-fab-walk-kind="k.id"
                              :data-title-tip="walkKindWords(k)"><i class="ph text-sm" :class="k.icon"></i><span class="font-mono tabular-nums" x-text="k.n"></span></span>
                      </template>
                    </span>
                  </template>
                </span>
              </button>
              <ul x-show="r.items.length" class="flex flex-wrap gap-1 pl-2 pr-1 pb-1 min-w-0" data-fab-page-items>
                <template x-for="t in r.items" :key="t.key">
                  <li class="min-w-0 max-w-full">
                    <button type="button" @click="pagesGo(t)" :data-title-tip="pageWhere(t)" data-fab-page-pill :data-pill="t.kind" :data-key="t.key"
                            class="max-w-full rounded-full px-2 py-px text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-transparent"
                            :class="newsPillClass(t) + (recentOpened === t.key ? ' ring-1 ring-primary' : '') + (pageStays(t) ? '' : ' border-dashed !border-base-content/30')"
                            :data-fab-stays="pageStays(t) ? 'yes' : 'no'">
                      <i x-show="t.kind === 'doc'" class="ph text-sm shrink-0" :class="recentIcon(t.path)"></i>
                      <span class="truncate" x-text="pageLabel(t)"></span>
                      <i x-show="!pageStays(t)" class="ph ph-arrow-up-right text-sm shrink-0" data-fab-recent-leaves></i>
                    </button>
                  </li>
                </template>
              </ul>
              </div>
              <button type="button" @click="pageReviewed(r) || pagesReview([r])" :disabled="newsBusy &amp;&amp; !pageReviewed(r)"
                      class="shrink-0 flex items-center justify-center rounded px-1.5 cursor-pointer hover:bg-base-200" data-fab-page-review
                      :class="pageReviewed(r) ? 'text-success/70' : 'text-base-content/40 hover:text-primary'"
                      :aria-pressed="pageReviewed(r) ? 'true' : 'false'"
                      :aria-label="pageReviewed(r) ? 'Reviewed' : 'Mark reviewed'" :data-title-tip="pageReviewed(r) ? 'Reviewed' : 'Mark reviewed'">
                <i class="ph text-base" :class="pageReviewed(r) ? 'ph-fill ph-check-circle' : 'ph-check-circle'"></i>
              </button>
              <button type="button" x-show="walkShapeOf(r) &amp;&amp; walkShapeOf(r).stops &amp;&amp; walkShapeOf(r).stops.length" @click="walkToggle(r)"
                      class="shrink-0 flex flex-col items-center justify-center gap-0.5 rounded px-1.5 hover:bg-base-200 text-base-content/70 cursor-pointer" data-fab-walk-toggle
                      :aria-expanded="walkOpen[r.key] ? 'true' : 'false'"
                      :aria-label="(walkOpen[r.key] ? 'Hide' : 'Show') + ' the walkthrough\\'s stops'" :data-title-tip="(walkOpen[r.key] ? 'Hide' : 'Show') + ' the walkthrough\\'s stops'">
                <i class="ph ph-footprints text-sm text-primary"></i>
                <i class="ph text-sm" :class="walkOpen[r.key] ? 'ph-caret-up' : 'ph-caret-down'"></i>
              </button>
              </div>
              <template x-if="walkOpen[r.key] &amp;&amp; walkShapeOf(r)">
                <ol class="flex flex-wrap gap-1 pl-6 pr-1 pt-0.5 pb-1.5 min-w-0" data-fab-walk-stops>
                  <template x-for="(st, i) in walkShapeOf(r).stops" :key="i">
                    <li class="min-w-0 max-w-full">
                      <button type="button" @click="walkStopGo(r, i)" data-fab-walk-stop :data-stop="st.n"
                              class="max-w-full inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-100 px-2 py-0.5 text-xs hover:bg-base-200 cursor-pointer"
                              :class="walkStopStays(r, i) ? '' : 'border-dashed'"
                              :data-title-tip="walkStopWhere(r, i, st)">
                        <span class="font-mono tabular-nums text-base-content/60" x-text="st.n"></span>
                        <i class="ph text-sm shrink-0" :class="(walkKindOf(st.kind) || {}).icon"></i>
                        <span class="truncate" x-text="st.label"></span>
                        <i x-show="!walkStopStays(r, i)" class="ph ph-arrow-up-right text-sm shrink-0"></i>
                      </button>
                    </li>
                  </template>
                </ol>
              </template>
            </li>
          </template>
        </ul>
      </section>
    </template>
  </div>
  <div x-show="pageRows.length > pagesShown" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-pages-foot>
    <span x-text="'Showing ' + pagesShown + ' of ' + pageRows.length"></span>
    <button type="button" class="btn btn-ghost btn-xs" data-fab-pages-more @click="pagesMore += FLOOR_FINDS">Show more</button>
  </div>
`;

window.FabNew = {
  joined() {
    this._pagesWatch();
    this.floorPartHandle('new', { refresh: () => this.loadPages(true), busy: () => this.newsLoading });
  },
  left() {
    if (this._pagesEffect) { try { window.Alpine?.release?.(this._pagesEffect); } catch (e) {} this._pagesEffect = null; }
  },
  seats: () => ({ push: `
        <!-- THE NEWEST PUSH'S PANEL-TIP: which pull request the header's
             age belongs to, what it does (its guide's summary line), how long
             ago it was pushed, and a link to its branch page. The house
             panel-tip contract (kits/panel-tip.js): a tap on the age pins it,
             and a second tap, Escape and a press outside close it. Teleported, since
             the panel's transform would carry a fixed child with it. -->
        <template x-teleport="body">
          <div x-show="pushTip &amp;&amp; pushTipCard" x-cloak role="dialog" data-fab-push-tip
               :aria-label="pushTipCard ? 'Newest push: ' + pushTipCard.title : 'Newest push'"
               class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
               :style="pushTip ? 'left:' + pushTip.x + 'px;top:' + pushTip.y + 'px;width:' + pushTip.w + 'px;max-height:' + pushTip.mh + 'px' : ''">
            <div x-html="pushTipClose"></div>
            <template x-if="pushTipCard">
              <div class="flex flex-col gap-1.5 p-3 text-sm">
                <div class="font-semibold leading-snug break-words" x-text="pushTipCard.title" data-part="title"></div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/70">
                  <span class="flex items-center gap-1 font-mono" data-part="pr"><i class="ph ph-git-pull-request text-primary"></i><span x-text="pushTipCard.repo + '#' + pushTipCard.number"></span></span>
                  <span class="flex items-center gap-1 font-mono min-w-0 break-all" data-part="branch"><i class="ph ph-git-branch"></i><span x-text="pushTipCard.branch"></span></span>
                </div>
                <p x-show="pushTipCard.summary" class="leading-snug text-base-content/80" x-text="pushTipCard.summary" data-part="summary"></p>
                <div class="flex items-center gap-3 text-xs">
                  <span class="text-base-content/70" x-text="'Pushed ' + clockAgo(pushTipCard.updatedAt)" data-part="ago"></span>
                  <a :href="recentPageHref(recentBranchPage(pushTipCard))" target="_blank" rel="noopener" data-part="open"
                     class="ml-auto flex items-center gap-1 link link-hover text-primary">🌿 Open the branch</a>
                </div>
              </div>
            </template>
          </div>
        </template>`,
    new: `
              <!-- THE NEW PAGE, the first of the estate's subjects: every page an open pull
                   request or one merged in the last two weeks changed, one row
                   per page, newest change first (PAGES_BODY says what a row is
                   and where it comes from). Since 2026-12-08 it holds what the
                   New page (a headline per row) and the Renders page (a file per
                   row) held apart. -->
                ${PAGES_BODY}` }),
  members() {
    return {
      get pagesFilterLabel() { return this.pagesSession ? 'One session\'s work, open and merged' : 'All work'; },
      // The strip's clear: back to every session's work, and the address with it.
      pagesFilterClear() {
        if (this._pagesFilter('')) this.loadPages();
      },

      // ── The New page's open source: the activity cache ─────────────────
      // Rows from the activity cache the app's crawl writes, plus the file
      // lists of the newest few PRs, since the cache keeps only HTML pages.
      // Cost per open: the cache read (none in the app once the Activity view
      // has loaded it, and a 304 on a repeat) and up to RECENT_FILES PR file
      // lists, each stored for the session under the PR's updatedAt, so a
      // second open refetches only a PR that has moved.
      RECENT_FILES: 8,
      _recentFiles: {},
      async loadRecent(force) {
        if (this.recentLoading) return;
        if (!force && this.recentAt && Date.now() - this.recentAt < 60000) return;
        const token = this._savedToken();
        if (!token) {
          this.recentError = 'Save a GitHub token to list recent work: the activity cache is in a private repository.';
          return;
        }
        this.recentLoading = true; this.recentError = '';
        try {
          if (!window.RecentRenders) await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders);
          if (!window.RecentRenders) throw new Error('kits/recent-renders.js did not load');
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders;
          const repos = await this._recentActivity(token, force);
          this._recentRepos = repos;
          this._recentBuild();
          // Narrowed to a session, its own open PRs are the ones worth a file list.
          const mine = this.pagesSession && 'https://claude.ai/code/session_' + this.pagesSession;
          const open = mine ? R.prs(repos).filter(pr => pr.sessions.includes(mine)) : R.prs(repos);
          await this._recentEnrich(open.slice(0, this.RECENT_FILES), token);
          this._recentBuild();
          this.recentAt = Date.now();
          this._recentStatuses(token, force).catch(() => {});
        } catch (e) {
          this.recentError = 'Could not read the activity cache: ' + (e?.message || e);
        } finally { this.recentLoading = false; }
      },
      async _recentActivity(token, force) {
        const est = this._estate();
        if (!force && est && est.activity && Object.keys(est.activity).length) return est.activity;
        const A = window.RepoActivityCache;
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
        const r = await reg.get(A?.CACHE_PATH || 'state/activity.json', force ? window.GH.FRESH : {});
        return JSON.parse(r.text).repos || {};
      },
      async _recentEnrich(prs, token) {
        const R = window.RecentRenders;
        await Promise.all(prs.map(async pr => {
          const key = R.filesKey(pr);
          if (this._recentFiles[key]) return;
          const store = 'wt:recentFiles:' + key;
          try {
            const held = sessionStorage.getItem(store);
            if (held) { this._recentFiles[key] = JSON.parse(held); return; }
          } catch (e) {}
          try {
            const gh = new window.GH({ repo: pr.repo, token });
            const files = await gh.req('pulls/' + pr.number + '/files?per_page=100');
            const paths = (files || []).filter(f => f.status !== 'removed').map(f => f.filename);
            this._recentFiles[key] = paths;
            try { sessionStorage.setItem(store, JSON.stringify(paths)); } catch (e) {}
          } catch (e) { /* the row keeps its cached pages */ }
        }));
      },
      _recentRepos: null,
      // The card the push panel-tip reads: the newest, as the age shows it.
      get pushTipCard() { return this.pushTip ? this.recentLatest : null; },
      // The panel-tip opens above the header where the page has room, else
      // below it, from the age's left edge, and on a phone takes the width
      // inside a 16px gutter.
      async pushTipToggle(el) {
        if (this.pushTip) { this.pushTip = null; return; }
        if (!this._pushTipWired) {
          this._pushTipWired = true;
          try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) {}
        }
        const a = el.getBoundingClientRect(), g = 16, w = Math.min(360, window.innerWidth - 2 * g);
        const above = a.top - 8, below = window.innerHeight - a.bottom - 8;
        this.pushTipClose = window.PanelTip ? window.PanelTip.closeHTML(true) : '';
        this.pushTip = { w, x: Math.max(g, Math.min(a.left - 8, window.innerWidth - w - g)), y: a.bottom + 4, mh: Math.max(above, below), up: above > below };
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-push-tip]');
          if (!t || !this.pushTip) return;
          if (this.pushTip.up) this.pushTip.y = Math.max(8, a.top - 4 - t.offsetHeight);
          if (t._fabWired || !window.PanelTip) return;
          t._fabWired = true;
          window.PanelTip.wire(t, { onClose: () => { this.pushTip = null; }, except: ['[data-fab-push-age]'], stale: false });
        });
      },
      // THE NEW LIST (PAGES_BODY): a row per change, an open or merged pull
      // request with the pages it changed as items (kits/recent-renders.js
      // changes()), newest first, in bands by the local day of the change.
      //
      // THE ROWS ARE BUILT ONCE PER CHANGE OF THEIR SOURCES, not once per
      // read. An effect set up in init (_pagesWatch) runs _pagesBuild when a
      // source it read changes and keeps the result in _pagesMemo, so every
      // reader (the bands, the header's count, the labels) shares one set of
      // row objects and a binding that reads a row re-runs only when the rows
      // change. Built on each read, the rows were new objects on every
      // evaluation, and the clock's tick re-ran every row's bindings once a
      // second (node/test/fab-clock-idle.test.mjs).
      _pagesMemo: { rows: [], noKit: true },
      _pagesEffect: null,
      _pagesWatch() {
        const A = window.Alpine;
        if (this._pagesEffect || !A?.effect) return;
        this._pagesEffect = A.effect(() => { this._pagesMemo = this._pagesBuild(); });
      },
      get pagesOut() {
        const m = this._pagesMemo;
        // Before init's effect, or before the kit loaded with no source
        // changed since, build on the read as before.
        if (!this._pagesEffect || (m.noKit && window.RecentRenders?.changes)) return this._pagesBuild();
        return m;
      },
      _pagesBuild() {
        // The reactive sources are read before the kit check, so a build
        // made before kits/recent-renders.js loads still tracks them.
        const repos = this._recentRepos, files = this._recentFiles, seen = this._recentSeenAt;
        const R = window.RecentRenders;
        if (!R || !R.changes) return { rows: [], noKit: true };
        const cite = this.newsCite;
        const session = this.pagesSession;
        const merged = (session ? (this.sessionFor === session ? this.sessionChanges : []) : this.mergedChanges).map(m => {
          const h = cite.get(m.pr);
          return { ...m, line: h ? String(h.line || '').replace(/`/g, '') : '', hkey: h ? h.key : '' };
        });
        const out = R.changes(repos || {}, { files, seen, merged, renderable: true, session });
        const tones = this.repoTones;
        for (const r of out.rows) for (const t of r.items) if (t.kind === 'app' && !t.tone && tones[t.repo]) t.tone = tones[t.repo];
        return out;
      },
      get pageRows() { return this.pagesOut.rows; },
      // Every row's items, the pages the changes reach: what the labels,
      // the plans and the Docs view's count are read for.
      get pageItems() { return this.pageRows.flatMap(r => r.items); },
      get pageBands() {
        const rows = this.pageRows;
        const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
        const today = this.clockDay || day(Date.now()), DAY = 86400000;
        const BANDS = [['today', 'Today', today], ['yesterday', 'Yesterday', today - DAY], ['week', 'This week', today - 6 * DAY], ['earlier', 'Earlier', -Infinity]];
        const out = BANDS.map(([key, label]) => ({ key, label, rows: [] }));
        for (const r of rows) {
          const t = Date.parse(r.at || '') || 0, at = t ? day(t) : -Infinity;
          out[BANDS.findIndex(([, , from]) => at >= from)].rows.push(r);
        }
        return out.filter(b => b.rows.length);
      },
      // The bands as far as the rows shown are drawn (floorReach), each with its
      // full count (`n`).
      pagesMore: 0,
      get pagesShown() { return this.FLOOR_FINDS + this.pagesMore; },
      _pagesReach(n) { this.$nextTick(() => this._floorReachTo('new', n)); },
      get pageBandsShown() {
        let left = Math.min(this.pagesShown, this.floorReach.new);
        return this.pageBands.map(b => {
          const rows = b.rows.slice(0, left);
          left -= rows.length;
          return { ...b, n: b.rows.length, rows };
        }).filter(b => b.rows.length);
      },
      get pagesLoading() { return this.recentLoading || this.newsLoading || this.mergedLoading; },
      get pagesAt() {
        const other = this.pagesSession ? this.sessionAt : this.mergedAt;
        return this.recentAt && other ? Math.max(this.recentAt, other) : 0;
      },
      // Either source alone still draws its rows; the page says what failed
      // only when neither has read.
      get pagesError() {
        if (this.pageRows.length) return '';
        return this.recentError || this.mergedError;
      },
      // The open source (the activity cache) first, since its repos are the
      // ones the merged search covers, with the headlines beside it; then the
      // merged search, at most once a minute; then the labels and tones of the
      // repos the rows name.
      async loadPages(force) {
        await Promise.all([this.loadRecent(force), this.loadNews(force)]);
        const token = this._savedToken();
        if (!token) { this.mergedError = 'Save a GitHub token to list merged pull requests: the activity cache that names the repos is in a private repository.'; return; }
        // Narrowed to a session, its landed work stands in for the merged
        // search, read at most once a minute for the same session.
        if (this.pagesSession) {
          const s = this.pagesSession;
          if (!this.mergedLoading && (force || this.sessionFor !== s || !this.sessionAt || Date.now() - this.sessionAt >= 60000)) {
            await this._sessionLoad(s, token).catch((e) => { this.mergedError = 'Could not search this session\'s commits on main: ' + (e?.message || e); });
          }
        } else if (!this.mergedLoading && (force || !this.mergedAt || Date.now() - this.mergedAt >= 60000)) {
          await this._mergedLoad(token).catch((e) => { this.mergedError = 'Could not search merged pull requests: ' + (e?.message || e); });
        }
        await this._labelsFill(token).catch(() => {});
        await this._walkShapesFill(token).catch(() => {});
        this._floorAtApply();
      },
      _floorAtApply() {
        const at = this._floorAt, i = !at ? -1 : this.pageBands.flatMap(b => b.rows).findIndex(r => r.key === at || r.items.some(t => t.key === at));
        if (i < 0) return;
        this._floorAt = '';
        while (i >= this.pagesShown) this.pagesMore += this.FLOOR_FINDS;
        this.floorReach.new = Infinity;
        this.recentOpened = at;
        this._floorWhenDrawn('new', () => {
          const el = [...(this.$root?.querySelectorAll('[data-fab-page-row], [data-fab-page-pill]') || [])].find(e => e.dataset.key === at);
          try { el?.scrollIntoView?.({ block: 'nearest' }); } catch (e) {}
        });
      },
      // The titles of this app's pages (pages/pages.csv), and each other
      // repo's tone and page titles (its .web-tools.json), for the repos the
      // rows name, each read once per page load.
      async _labelsFill(token) {
        if (!this._hubTitles) this._hubTitles = await this._hubPageTitles(token);
        const repos = [...new Set(this.pageItems.filter(r => r.kind !== 'view' && r.repo !== 'mehrlander/web-tools').map(r => r.repo))]
          .filter(r => !(r in this.repoTitles));
        if (!repos.length) return;
        const got = await Promise.all(repos.map(async r => [await this._repoTone(r), await this._repoPageTitles(r)]));
        this.repoTones = { ...this.repoTones, ...Object.fromEntries(repos.map((r, i) => [r, got[i][0]])) };
        this.repoTitles = { ...this.repoTitles, ...Object.fromEntries(repos.map((r, i) => [r, got[i][1]])) };
      },
      // A row says where its page is: a view by its label; any other page by
      // its title where its repo declares one (pages/pages.csv here, a repo's
      // .web-tools.json pages elsewhere), else by its repo-relative path, with
      // the repo's short name first when it is not this one.
      pageLabel(r) {
        // A change row reads by its pull request: the guide line, else a
        // citing headline, else the title.
        if (r.kind === 'change') return r.summary || r.headline || r.title || this.pagePr(r);
        if (r.kind === 'view') return r.label || '';
        const hub = r.repo === 'mehrlander/web-tools';
        const title = hub ? (this._hubTitles || {})[r.path] : (this.repoTitles[r.repo] || {})[r.path];
        const name = title || r.path;
        return hub ? name : String(r.repo || '').split('/').pop() + ' · ' + name;
      },
      pageDate(at) {
        const t = Date.parse(at || '');
        if (!Number.isFinite(t)) return '';
        const d = new Date(t);
        return (d.getMonth() + 1) + '/' + d.getDate();
      },
      _recentBuild() {
        this._recentSeenAt = this._recentSeen();
        const out = window.RecentRenders.cards(this._recentRepos || {}, { files: this._recentFiles, seen: this._recentSeenAt });
        this.recentCards = out.cards; this.recentNext = out.next;
        this._recentPlan().catch(() => {});
        this._walkShapesFill(this._savedToken()).catch(() => {});
      },
      _recentSeenAt: {},
      // Which cards this viewer has rendered from, keyed by PR and push, kept
      // in this browser only: a convenience, so a lost store means every card
      // reads as unseen again, nothing worse.
      _recentSeen() {
        try { return JSON.parse(localStorage.getItem('wt:recentSeen') || '{}') || {}; } catch (e) { return {}; }
      },
      _recentMarkSeen(key) {
        const seen = this._recentSeen();
        seen[key] = Date.now();
        const keep = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 200);
        try { localStorage.setItem('wt:recentSeen', JSON.stringify(Object.fromEntries(keep))); } catch (e) {}
      },
      async openRecentFile(card, path) {
        if (!card || !path) return;
        this._recentMarkSeen(card.key);
        await this.openRecentRow({ key: card.key, repo: card.repo, branch: card.branch, path }, this.recentPlans[card.key + ':' + path]);
        if (this._recentRepos) this._recentBuild();
      },
      // ── The headlines: the New page's optional lines ────────────────────
      // The newest two weeks of headlines and the acknowledgements, read on
      // opening the page, at most once a minute. A headline is never a source
      // of rows: it rides under a merged page as one muted line where it
      // cites the pull request that changed the page (newsCite). Without a
      // token the lines cannot be read (the registry is private).
      async loadNews(force) {
        if (this.newsLoading) return;
        if (!force && this.newsAt && Date.now() - this.newsAt < 60000) return;
        const token = this._savedToken();
        if (!token) {
          // No token: the reviews are kept in this browser, and the headlines,
          // in a private repository, are not read.
          if (!this._newsStore) {
            try {
              if (!window.NewMaterial) await this._selfLoad('kits/new-material.js', () => !!window.NewMaterial);
              this._newsStore = window.NewMaterial.reviews({});
              this.newsKind = this._newsStore.kind;
              this.newsReviewed = await this._newsStore.load();
            } catch (e) { /* the rows still show, unmarked */ }
          }
          this.newsError = 'Save a GitHub token to read what is new: the headlines are in a private repository.';
          return;
        }
        this.newsLoading = true; this.newsError = '';
        try {
          if (!window.Headlines) await this._selfLoad('kits/headlines.js', () => !!window.Headlines);
          if (!window.NewMaterial) await this._selfLoad('kits/new-material.js', () => !!window.NewMaterial);
          const gh = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          this._newsStore = window.NewMaterial.reviews({ gh });
          this.newsKind = this._newsStore.kind;
          const [list, reviewed] = await Promise.all([window.Headlines.load({ gh, weeks: 2 }), this._newsStore.load()]);
          this.newsList = list; this.newsReviewed = reviewed || {};
          this.newsAt = Date.now();
        } catch (e) {
          this.newsError = 'Could not read the headlines: ' + (e?.message || e);
        } finally { this.newsLoading = false; }
      },
      // `owner/repo#n` to the newest headline citing it.
      get newsCite() {
        const cite = new Map();
        for (const h of [...this.newsList].sort((a, b) => String(b.date).localeCompare(String(a.date))))
          for (const pr of h.prs || []) if (!cite.has(pr)) cite.set(pr, h);
        return cite;
      },
      // ── The New page's merged source: the search ────────────────────────
      //
      // The pull requests merged in the last MERGED_DAYS days in each repo the
      // activity cache covers, from GitHub's REST search: one query per repo,
      // read MERGED_PER_PAGE at a time for at most MERGED_PAGES pages
      // (_mergedSearch), with each one's merge time (pull_request.merged_at) and the
      // Walkthrough in its guide. Search has its own rate limit, 30 queries a
      // minute with a token, so each repo's answer is kept in this browser for
      // MERGED_TTL (wt:mergedSearch:<owner/repo>). `mergedCappedRepos` names
      // the repos the page limit stopped with more left, `mergedCapped` counts
      // the merged pull requests it left out there, and `mergedPaging` holds
      // each repo's pages and pull requests read.
      //
      // Each pull request's pages are derived from its changed files, never
      // authored. Three kinds, one pill shape: a VIEW of this app (the route
      // table's reading, kits/route-activity.js routesTouched, the light-blue
      // chip the branch view and the estate's branch rows draw for a route),
      // a PAGE of this app (pages/*.html, neutral), and a page of ANOTHER
      // REPO's app, tinted with that repo's own `tone`. A merged pull
      // request's files never change, so each list is fetched once and kept
      // in this browser (wt:prFiles:<owner/repo#n>). Group cold misses by
      // node ID. MERGED_FETCH bounds the individual REST reads left over.
      MERGED_BATCH: 25,
      MERGED_DAYS: 14,
      MERGED_PER_PAGE: 100,
      MERGED_PAGES: 10,
      MERGED_TTL: 300000,
      MERGED_FETCH: 6,
      mergedLoading: false,
      // One repo's merged pull requests in the window, a page of
      // MERGED_PER_PAGE at a time, newest update first. Paging stops at the
      // first of: a short page (search has no more), a page whose oldest merge
      // falls before the window, the search's own total, or MERGED_PAGES pages
      // (search answers 1000 results at most). An item merged before the
      // window is dropped. `capped` is true when the page limit stopped it
      // with more left; `total` is search's count for the query.
      async _mergedSearch(repo, token) {
        const key = 'wt:mergedSearch:' + repo;
        try {
          const held = JSON.parse(localStorage.getItem(key) || 'null');
          if (held && Date.now() - held.at < this.MERGED_TTL && held.v === 2) return held;
        } catch (e) {}
        const from = Date.now() - this.MERGED_DAYS * 86400000;
        const since = new Date(from).toISOString().slice(0, 10);
        const q = encodeURIComponent('is:pr is:merged merged:>=' + since + ' repo:' + repo);
        const gh = new window.GH({ repo, token });
        const W = window.RecentRenders?.walkthrough || (() => '');
        const S = window.RecentRenders?.summary || (() => '');
        const items = [];
        let total = 0, pages = 0, capped = false;
        for (let page = 1; page <= this.MERGED_PAGES; page++) {
          const res = await gh.req('/search/issues?q=' + q + '&sort=updated&order=desc&per_page=' + this.MERGED_PER_PAGE + '&page=' + page);
          pages = page;
          total = (res && res.total_count) || total;
          const got = ((res && res.items) || []).map(i => ({ number: i.number, nodeId: i.node_id, title: i.title || '',
            at: (i.pull_request && i.pull_request.merged_at) || i.closed_at || '', walk: W(i.body), summary: S(i.body) }));
          const inWindow = got.filter(i => !(Date.parse(i.at) < from));
          items.push(...inWindow);
          const oldest = Math.min(...got.map(i => Date.parse(i.at)).filter(Number.isFinite));
          if (got.length < this.MERGED_PER_PAGE || oldest < from || (total && page * this.MERGED_PER_PAGE >= total)) break;
          if (page === this.MERGED_PAGES) capped = true;
        }
        const out = { v: 2, at: Date.now(), total, pages, capped, items };
        try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
        return out;
      },
      // The pages one merged pull request's files reach: this app's views
      // and pages/*.html, and another repo's HTML pages. Renderables only
      // (the owner, 2026-12-08); documentation review lives in Docs. The rule
      // is kits/recent-renders.js targets(), which the Walkthrough check
      // (node/walkthrough-check.mjs) reads too.
      _mergedTargets(repo, paths, routes, R) {
        return (R || window.RecentRenders).targets(repo, paths, routes, window.routeActivity);
      },
      // The header needs New before the panel opens. On a fresh browser
      // read the missing file lists together. Old search entries lack node
      // IDs and can expire normally. Keep answers even if storage is full.
      async _mergedPaths(list, token) {
        const paths = new Map();
        const missing = [];
        for (const m of list) {
          const held = this._cachedPrFiles(m.pr);
          if (held) paths.set(m.pr, held);
          else if (m.nodeId) missing.push(m);
        }
        if (missing.length < 2 || !token) return paths;
        const gh = new window.GH({ repo: missing[0].repo, token });
        if (!gh.mergedFiles) return paths;
        for (let i = 0; i < missing.length; i += this.MERGED_BATCH) {
          const batch = missing.slice(i, i + this.MERGED_BATCH);
          let result;
          try { result = await gh.mergedFiles(batch.map(m => m.nodeId)); }
          catch (e) { break; } // a proxy may block GraphQL
          for (const { pr } of batch) {
            const files = result.get(pr);
            if (!files) continue;
            paths.set(pr, files);
            this._keepPrFiles(pr, files);
          }
        }
        return paths;
      },
      async _mergedLoad(token) {
        this.mergedLoading = true; this.mergedError = '';
        try {
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders || (await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders), window.RecentRenders);
          const routes = await this._routeManifest(token);
          const repos = Object.keys(this._recentRepos || {});
          const found = await Promise.all(repos.map(repo => this._mergedSearch(repo, token)
            .then(s => ({ repo, s }), () => ({ repo, s: null }))));
          this.mergedCapped = found.reduce((n, f) => n + (f.s && f.s.capped ? Math.max(0, (f.s.total || 0) - f.s.items.length) : 0), 0);
          this.mergedCappedRepos = found.filter(f => f.s && f.s.capped).map(f => f.repo);
          this.mergedPaging = Object.fromEntries(found.filter(f => f.s).map(f => [f.repo, { pages: f.s.pages, prs: f.s.items.length, total: f.s.total, capped: !!f.s.capped }]));
          const list = found.flatMap(f => ((f.s && f.s.items) || []).map(i => ({ ...i, repo: f.repo, pr: f.repo + '#' + i.number })));
          const known = await this._mergedPaths(list, token);
          const out = [];
          // Once GitHub refuses a read (the token, or the hour's limit) it
          // refuses the rest, so the lists not kept here are left for the next load.
          let refused = false;
          for (let i = 0; i < list.length; i += this.MERGED_FETCH) {
            await Promise.all(list.slice(i, i + this.MERGED_FETCH).map(async (m) => {
              let paths = known.get(m.pr) || this._cachedPrFiles(m.pr);
              if (!paths && refused) return;
              try { paths ||= await this._prFiles(m.pr, token); }
              catch (e) { if ([401, 403, 429].includes(e?.status)) refused = true; return; }
              // `paths` too: the Branches page reads which merged PRs changed its page.
              out.push({ pr: m.pr, repo: m.repo, number: m.number, at: m.at, title: m.title, walk: m.walk, summary: m.summary || '',
                         paths, targets: this._mergedTargets(m.repo, paths, routes, R) });
            }));
          }
          out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
          this.mergedChanges = out;
          this.mergedAt = Date.now();
          this._recentPlan().catch(() => {});
        } finally { this.mergedLoading = false; }
      },
      // ONE SESSION'S LANDED WORK, for the addressed filter. GitHub's commit
      // search indexes default branches alone, so one search on the session's
      // Claude-Session trailer, across every owner the activity cache names,
      // answers with exactly its commits that landed, newest first; the newest
      // SESSION_COMMITS are read. Each commit's merged pull request
      // (commits/<sha>/pulls) is one request, kept in this browser under its
      // sha, since a landed commit's pull request cannot change; that pull
      // request's pages are then read as the merged search's are (_prFiles,
      // _mergedTargets), so a row carries its guide line and Walkthrough. A
      // commit no pull request brought in is read at the commit. What is still
      // on an open branch comes from the activity cache, as it does for everyone's.
      SESSION_COMMITS: 40,
      async _sessionLoad(session, token) {
        this.mergedLoading = true; this.mergedError = '';
        try {
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders || (await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders), window.RecentRenders);
          const routes = await this._routeManifest(token);
          const repos = this._recentRepos || {};
          const owners = [...new Set(Object.keys(repos).map(r => r.split('/')[0]).filter(Boolean))];
          const q = R.sessionQuery(session, owners.length ? owners : ['mehrlander']);
          if (!q) return;
          const gh = new window.GH({ repo: Object.keys(repos)[0] || 'mehrlander/web-tools', token });
          const found = await gh.req('/search/commits?q=' + encodeURIComponent(q) + '&sort=committer-date&order=desc&per_page=100');
          const commits = ((found && found.items) || []).map(c => ({
            repo: c.repository?.full_name || '', sha: c.sha,
            at: c.commit?.committer?.date || c.commit?.author?.date || '',
            subject: String(c.commit?.message || '').split('\n')[0] }))
            .filter(c => c.repo && c.sha).slice(0, this.SESSION_COMMITS);
          const pulls = {};
          for (let i = 0; i < commits.length; i += this.MERGED_FETCH) {
            await Promise.all(commits.slice(i, i + this.MERGED_FETCH).map(async c => {
              try { pulls[c.sha] = await this._commitPulls(c, token, R); } catch (e) { /* the commit lists nothing this read */ }
            }));
          }
          const { prs, loose } = R.landed(commits, pulls);
          const out = [];
          for (let i = 0; i < prs.length; i += this.MERGED_FETCH) {
            await Promise.all(prs.slice(i, i + this.MERGED_FETCH).map(async m => {
              let paths;
              try { paths = await this._prFiles(m.pr, token); } catch (e) { return; }
              out.push({ ...m, targets: this._mergedTargets(m.repo, paths, routes, R) });
            }));
          }
          await Promise.all(loose.map(async c => {
            let paths;
            try { paths = await this._commitFiles(c, token); } catch (e) { return; }
            out.push({ pr: c.repo + '@' + c.sha, repo: c.repo, number: null, sha: c.sha, at: c.at, title: c.subject,
                       walk: '', summary: c.subject, targets: this._mergedTargets(c.repo, paths, routes, R) });
          }));
          out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
          if (this.pagesSession !== session) return;
          this.sessionChanges = out; this.sessionFor = session;
          this.sessionAt = Date.now();
          this._recentPlan().catch(() => {});
        } finally { this.mergedLoading = false; }
      },
      // The merged pull requests a landed commit came in by, shaped for
      // RecentRenders.landed, kept in this browser under the commit's sha.
      async _commitPulls(c, token, R) {
        const key = 'wt:commitPulls:' + c.sha;
        try { const held = localStorage.getItem(key); if (held) return JSON.parse(held); } catch (e) {}
        const list = await new window.GH({ repo: c.repo, token }).req('commits/' + c.sha + '/pulls');
        const out = (Array.isArray(list) ? list : []).filter(p => p && p.merged_at).map(p => ({
          number: p.number, title: p.title || '', at: p.merged_at, walk: R.walkthrough(p.body), summary: R.summary(p.body) }));
        try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
        return out;
      },
      // A landed commit's files, for one no pull request brought in.
      async _commitFiles(c, token) {
        const key = 'wt:commitFiles:' + c.sha;
        try { const held = localStorage.getItem(key); if (held) return JSON.parse(held); } catch (e) {}
        const d = await new window.GH({ repo: c.repo, token }).req('commits/' + c.sha);
        const paths = ((d && d.files) || []).filter(f => f.status !== 'removed').map(f => f.filename);
        try { localStorage.setItem(key, JSON.stringify(paths)); } catch (e) {}
        return paths;
      },
      _cachedPrFiles(pr) {
        try {
          const held = JSON.parse(localStorage.getItem('wt:prFiles:' + pr));
          if (Array.isArray(held)) return held;
        } catch (e) {}
      },
      _keepPrFiles(pr, paths) {
        try { localStorage.setItem('wt:prFiles:' + pr, JSON.stringify(paths)); } catch (e) {}
      },
      async _prFiles(pr, token) {
        const held = this._cachedPrFiles(pr);
        if (held) return held;
        const m = /^([^#]+)#(\d+)$/.exec(pr);
        if (!m) return [];
        const gh = new window.GH({ repo: m[1], token });
        const files = await gh.req('pulls/' + m[2] + '/files?per_page=100');
        const paths = (files || []).filter(f => f.status !== 'removed').map(f => f.filename);
        this._keepPrFiles(pr, paths);
        return paths;
      },
      async _routeManifest(token) {
        if (this._routes) return this._routes;
        if (!window.routeActivity) await this._selfLoad('kits/route-activity.js', () => !!window.routeActivity);
        if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
        const gh = new window.GH({ repo: 'mehrlander/web-tools', token, ref: 'main' });
        const [routes, vocab] = await Promise.all([gh.get('docs/app-routes.csv').then(r => r.text),
          gh.get('docs/vocabularies.csv').then(r => r.text).catch(() => '')]);
        const C = window.Csv;
        this._routes = window.routeActivity.manifest(
          C.rows(routes).map(r => ({ ...r, files: C.list(r.files), tabs: C.list(r.tabs) })), C.rows(vocab));
        return this._routes;
      },
      async _repoTone(repo) {
        try { const m = window.RepoMark ? await window.RepoMark.manifest(repo) : null; return (m && m.tone) || ''; } catch (e) { return ''; }
      },
      // A page pill reads by the page's title, where one is declared: this
      // app's pages by pages/pages.csv, another repo's by the pages its
      // .web-tools.json lists. Without one, the pill keeps the file slug.
      async _hubPageTitles(token) {
        if (this._hubTitles) return this._hubTitles;
        try {
          if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          const gh = new window.GH({ repo: 'mehrlander/web-tools', token, ref: 'main' });
          const text = (await gh.get('pages/pages.csv')).text;
          this._hubTitles = Object.fromEntries(window.Csv.rows(text).filter(r => r.href && r.title).map(r => ['pages/' + r.href, r.title]));
        } catch (e) { this._hubTitles = {}; }
        return this._hubTitles;
      },
      async _repoPageTitles(repo) {
        try {
          const m = window.RepoMark ? await window.RepoMark.manifest(repo) : null;
          const out = {};
          for (const pg of (m && Array.isArray(m.pages) ? m.pages : [])) {
            const t = pg && (pg.title || pg.viewLabel);
            if (pg && pg.path && t && !out[pg.path]) out[pg.path] = t;
          }
          return out;
        } catch (e) { return {}; }
      },
      // The pill's look: one shape, coloured by kind. A view wears the route
      // chip's light blue; a page of this app, the page chip's neutral; another
      // repo's app, that repo's tone, or the neutral when it declares none.
      newsPillClass(t) {
        if (t.kind === 'view') return 'bg-primary/10 text-primary hover:bg-primary/20';
        if (t.kind === 'app' && t.tone) return 'bg-' + t.tone + '-500/15 text-' + t.tone + '-800 hover:bg-' + t.tone + '-500/25';
        return 'bg-base-200/80 text-base-content/80 hover:bg-base-300';
      },
      // A tap on a row: in the app, the page opens in the page area through
      // the app's own router, so the launcher, this panel and the sidebar
      // stay as they are and Back returns. A view goes by its ?view= address
      // (newsGo); a walkthrough by the link resolver the app gives a dropped
      // link; any other page, on its branch or on main, by the plan _planOf
      // made for it. Off the app, a view or walkthrough leaves for its
      // address, and a page opens as goTarget re-addresses it.
      async pagesGo(r) {
        if (!r) return;
        // A change row whose PR guide carries a Walkthrough opens it: the
        // change shown step by step on its pages. Without one, the PR's diff
        // on the branch page.
        if (r.kind === 'change') { this.recentOpened = r.key; return this._walkGo(this._changeHref(r), r); }
        if (r.kind === 'view') { this.recentOpened = r.key; return this.newsGo(r); }
        if (r.card) this._recentMarkSeen(r.card.key);
        const row = { key: r.key, repo: r.repo, branch: r.branch, path: r.path };
        await this.openRecentRow(row, r.kind === 'doc' ? await this._planOf(row) : this.recentPlans[r.key]);
        if (r.card && this._recentRepos) this._recentBuild();
      },
      async _walkShapesFill(token) {
        const R = window.RecentRenders;
        if (!R || !R.walkShape) return;
        const asked = this._walkAsked || (this._walkAsked = new Set());
        const urls = [...new Set(this.pageRows.map(r => r.walk).filter(Boolean))]
          .filter(u => !(u in this.walkShapes) && !asked.has(u));
        if (!urls.length) return;
        urls.forEach(u => asked.add(u));
        const KEY = 'fab.walkShape.';
        let reg = null;
        const got = await Promise.all(urls.map(async (url) => {
          const ref = R.walkRef(url);
          if (!ref) return [url, { error: 'not a stored or carried walkthrough' }];
          if (ref.steps) return [url, R.walkShape(ref.steps, ref.page)];
          // A shape kept before stops were recorded (2026-12-10) is read again.
          try { const kept = JSON.parse(localStorage.getItem(KEY + ref.id) || 'null'); if (kept && kept.steps && kept.stops) return [url, kept]; } catch (e) {}
          try {
            reg = reg || new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
            const rec = JSON.parse((await reg.get(R.walkPath(ref.id))).text);
            const shape = R.walkShape(rec && rec.steps, (rec && rec.page) || ref.page);
            try { localStorage.setItem(KEY + ref.id, JSON.stringify(shape)); } catch (e) {}
            return [url, shape];
          } catch (e) { return [url, { error: e?.message || String(e) }]; }
        }));
        this.walkShapes = { ...this.walkShapes, ...Object.fromEntries(got) };
      },
      // A New page row's review key, its pull request and last change, so a
      // later push shows it again. `change ` keeps it apart from a headline's
      // key (`headline <week>/<id>`) in the same store. A mark made before
      // 2026-12-16, when a row was a page, read `page <page row key> <at>`;
      // a change counts as reviewed too when every page row it replaces
      // (`was`, recent-renders.js changes()) carries such a mark.
      pageReviewKey(r) { return 'change ' + r.id + ' ' + (r.at || ''); },
      pageReviewed(r) {
        const m = this.newsReviewed;
        if (m[this.pageReviewKey(r)]) return true;
        return !!(r.was && r.was.length && r.was.every(k => m['page ' + k + ' ' + (r.at || '')]));
      },
      // The rows the header's sparkle counts (app/index.html, newCount).
      get pagesUnreviewed() { return this.pageRows.filter(r => !this.pageReviewed(r)); },
      // A row reviewed acknowledges the headline riding under it too.
      pagesReview(rows) {
        const keys = rows.flatMap(r => [this.pageReviewKey(r), ...(r.hkey && !this.newsReviewed[r.hkey] ? [r.hkey] : [])]);
        return this.newsAck(keys.map(key => ({ key })));
      },
      // Acknowledge lines: shown at once, then written; a failed write puts
      // them back and says why. Another review can land during the write, so
      // each step starts from what is shown then.
      async newsAck(rows) {
        if (!this._newsStore || !rows.length) return;
        const keys = rows.map(h => h.key), at = new Date().toISOString(), was = this.newsReviewed;
        this.newsReviewed = { ...was, ...Object.fromEntries(keys.map(k => [k, was[k] || at])) };
        this.newsBusy = true;
        try {
          const saved = await this._newsStore.add(keys);
          this.newsReviewed = { ...this.newsReviewed, ...saved };
        } catch (e) {
          this.newsReviewed = Object.fromEntries(Object.entries(this.newsReviewed).filter(([k]) => k in was || !keys.includes(k)));
          this.newsError = 'Not saved as acknowledged: ' + (e?.message || e);
        } finally { this.newsBusy = false; }
      },
      // A Recent card's pull request, where one of the newest companions
      // names it among its `prs`, shows that session's last closing state.
      // The card's own session link cannot be matched: it names the claude.ai
      // session, and a companion is named by the record's harness id. Reads
      // the newest RECENT_FILES companions, which the Topics tab shares.
      async _recentStatuses(token, force) {
        await this._watchKits();
        const W = window.WatchFeed;
        const { reg, names } = await this._topicIndex(token, force, this.RECENT_FILES);
        const docs = await Promise.all(names.slice(0, this.RECENT_FILES).map(n =>
          this._topicDoc(reg, n).then(d => W.session(d, { at: n.at })).catch(() => null)));
        this._topicStatusFrom(docs);
      },
      // Newest session first, so the first to name a pull request wins.
      _topicStatusFrom(sessions) {
        const map = { ...this.topicStatus };
        for (const s of [...sessions].reverse()) if (s?.state) for (const k of s.prs) map[k] = s.state.line;
        this.topicStatus = map;
      },
      // topicStatus is read first, so Alpine tracks it even while the kit has
      // not loaded and the lookup cannot run yet.
      recentStatus(c) {
        const map = this.topicStatus;
        return (c && window.WatchFeed && map[window.WatchFeed.prKey(c.repo, c.number)]) || '';
      },
      recentLabel(path) { return window.RecentRenders?.label(path) || String(path || '').split('/').pop(); },
      recentPrHref(c) { return window.RepoAddress?.github.pull(c.repo, c.number) || ''; },
      // How many Markdown rows on main the Docs view's list lacks, which open
      // in the file view instead. A merged row is listed by construction
      // (_mergedTargets), and an unheld row on an open branch goes to the file
      // view by rule, not for want of a listing, so this is normally 0.
      get docsFallback() {
        if (!this._docsIdx) return 0;
        return this.pageItems.filter(r => this.isMarkdown(r.path) && r.state === 'main' && !this._docsItemOf(r.repo, r.path, true)).length;
      },
      async _recentPlan() {
        const plans = {};
        for (const c of this.recentCards) for (const f of c.files) {
          const k = c.key + ':' + f;
          try { plans[k] = this.recentPlans[k] || await this._planOf({ key: c.key, repo: c.repo, branch: c.branch, path: f }); } catch (e) {}
        }
        // The New page's rows on main, keyed as the row is (main:<id>).
        for (const r of this.pageItems) {
          if (r.state !== 'main' || !r.path || r.kind === 'view' || plans[r.key]) continue;
          try { plans[r.key] = this.recentPlans[r.key] || await this._planOf({ key: r.key, repo: r.repo, branch: 'main', path: r.path }); } catch (e) {}
        }
        this.recentPlans = plans;
      },
      // Read by the buttons: a file whose plan is not in yet draws as staying,
      // which is where every file in the app lands.
      recentStays(c, f) { const p = c && this.recentPlans[c.key + ':' + f]; return p ? p.stays : true; },
      recentWhere(c, f) {
        const p = c && this.recentPlans[c.key + ':' + f];
        return (p && !p.stays ? 'Leaves for ' : 'Opens in ') + (p ? p.where : 'the page area above') + ': ' + f;
      },
    };
  },
};
