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
    loaders: ['loadRecent', '_recentActivity', '_recentEnrich', '_mergedRead', '_mergedSearch', '_sessionRead', '_targetsFill', '_routeManifest', '_hubPageTitles', '_repoPageTitles', '_walkShapesFill', 'loadNews'],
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
          'GET /search/issues (is:pr is:merged)': 'indexedDB:web-tools-kept-files/blobs',
          'GET /repos/{owner}/{repo}/pulls/{number}/files': 'indexedDB:web-tools-kept-files/blobs',
          'GET /repos/{owner}/{repo}/commits/{sha}/pulls': 'indexedDB:web-tools-kept-files/blobs',
          'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json': 'indexedDB:web-tools-kept-files/blobs',
          'POST /graphql (MergedFiles)': 'indexedDB:web-tools-kept-files/blobs',
          'GET /repos/{owner}/{repo}/commits/{sha}': 'indexedDB:web-tools-kept-files/blobs',
        },
      },
    ],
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
//
// THE ACTIVITY TAB (&floor.activity=1, fab.js ACTIVITY; floor-tab-groups-ptuo4j)
// is this list with the workthreads in it (kits/inquiry-records.js, workthreads).
// Each day holds the threads and the pull requests no thread claims, newest
// first. A thread draws THREAD_HEAD and under it the pull requests it claims that
// this list holds, THREAD_ROWS of them until its "Show" is tapped; the head names
// the rest by number. A pull request two threads claim is under both. A thread's
// day is that of its newest pull request here, or of its own last activity.
const THREAD_ROWS = 3;
const THREAD_HEAD = `
          <div class="flex flex-col gap-0.5 min-w-0 px-1 pt-1 pb-0.5" :data-fab-activity-thread="b.thread.id">
            <div class="flex items-baseline gap-1.5 min-w-0">
              <i class="ph text-sm shrink-0 self-center" :class="threadStateMark(b.thread.state)" :data-title-tip="b.thread.state" :aria-label="b.thread.state"></i>
              <a :href="threadHref(b.thread)" @click.prevent="threadGo(b.thread)" data-fab-activity-link
                 class="min-w-0 flex-1 truncate text-sm font-semibold cursor-pointer hover:text-primary" x-text="b.thread.title" :data-title-tip="b.thread.title"></a>
              <span x-show="b.thread.waitsOn" class="inline-flex items-center self-center gap-1 shrink-0 text-xs text-base-content/60" :data-title-tip="'Waits on ' + b.thread.waitsOn + (b.thread.waiting ? ': ' + b.thread.waiting : '')">
                <i class="ph text-sm" :class="{ owner: 'ph-user', session: 'ph-robot', external: 'ph-globe-simple' }[b.thread.waitsOn] || 'ph-hourglass'" aria-hidden="true"></i><span x-text="b.thread.waitsOn"></span>
              </span>
              <span x-show="b.thread.at" class="shrink-0 self-center font-mono text-xs tabular-nums text-base-content/50" x-text="window.GH.agoShort(b.thread.at)" :data-title-tip="'Last activity ' + b.thread.at"></span>
            </div>
            <div x-show="b.thread.next" class="flex items-start gap-1.5 text-xs text-base-content/70 min-w-0">
              <i class="ph ph-arrow-bend-down-right text-sm shrink-0" aria-label="Next"></i>
              <span class="min-w-0 line-clamp-2" x-text="b.thread.next"></span>
            </div>
            <div x-show="b.others.length" class="flex items-center gap-1.5 pl-5 text-xs text-base-content/60 min-w-0" data-fab-activity-others>
              <i class="ph ph-git-pull-request text-sm shrink-0" aria-label="Its other pull requests"></i>
              <template x-for="p in b.others.slice(0, 4)" :key="p.ref">
                <a :href="p.url" target="_blank" rel="noopener" class="font-mono tabular-nums cursor-pointer hover:text-primary" x-text="'#' + p.n" :data-title-tip="p.ref + (p.merged ? ', merged' : ', not merged')"></a>
              </template>
              <span x-show="b.others.length > 4" class="tabular-nums text-base-content/50" x-text="'+' + (b.others.length - 4)"></span>
            </div>
          </div>`;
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
    <!-- Mark all takes every row, those under Show more too, so the last
         press can be taken back until another mark is made. -->
    <div class="ml-auto flex shrink-0 items-center">
      <button type="button" x-show="newsUndo" @click="newsTakeBack()" :disabled="newsBusy"
              class="btn btn-ghost btn-xs pointer-coarse:btn-sm gap-1 text-base-content/75 hover:text-primary" data-fab-pages-review-undo><i class="ph ph-arrow-counter-clockwise"></i>Undo</button>
      <button type="button" x-show="pagesUnreviewed.length > 1" @click="pagesReviewAll()" :disabled="newsBusy"
              class="btn btn-ghost btn-xs pointer-coarse:btn-sm text-base-content/75 hover:text-primary" data-fab-pages-review-all x-text="'Mark all ' + pagesUnreviewed.length + ' reviewed'"></button>
    </div>
  </div>
  <div x-show="pagesSession" class="flex items-center gap-2 px-1 pb-1 text-sm min-w-0" data-fab-pages-filter>
    <i class="ph ph-funnel text-base shrink-0 text-base-content/60"></i>
    <span class="truncate min-w-0" x-text="pagesFilterLabel" :data-title-tip="pagesSession ? 'claude.ai session ' + pagesSession : ''"></span>
    <button type="button" @click="pagesFilterClear()" class="btn btn-ghost btn-xs gap-1 ml-auto shrink-0" data-fab-pages-filter-clear
            aria-label="Show every session's work" data-title-tip="Show every session's work"><i class="ph ph-x"></i>All work</button>
  </div>
  <div x-show="pageRows.length &amp;&amp; newsError" class="px-1 pb-1 text-sm text-error" x-text="newsError" data-fab-news-error></div>
  <div x-show="pagesLeft" class="px-1 pb-1 text-sm text-error" x-text="pagesLeft?.text" :data-title-tip="pagesLeft?.tip || null" data-fab-pages-left></div>
  <div x-show="activityError" data-shown="failed" class="px-1 pb-1 text-sm text-error" x-text="activityError" data-fab-activity-error></div>
  <div x-show="activityAt &amp;&amp; !activityError &amp;&amp; !activityThreads.length" class="px-1 pb-1 text-xs text-base-content/60" data-fab-activity-none>No list of threads was found, so only pull requests are here.</div>
  <div x-show="activityMade" class="px-1 pb-1 text-xs text-base-content/60" data-fab-activity-made
       x-text="window.plural(activityThreads.length, 'thread') + ', listed ' + window.GH.agoShort(activityMade) + ' ago'" :data-title-tip="'Threads listed ' + activityMade"></div>
  <div x-show="pagesError" data-shown="failed" class="text-sm text-base-content/60 px-1 py-2" x-text="pagesError"></div>
  <div x-show="!pagesError &amp;&amp; pagesLoading &amp;&amp; !pageRows.length" class="px-1 py-2" role="status" aria-label="Loading"><span class="loading loading-spinner loading-sm text-base-content/50"></span></div>
  <div x-show="!pagesError &amp;&amp; !pagesLoading &amp;&amp; pagesAt &amp;&amp; !pageRows.length" data-shown="empty" class="text-sm text-base-content/50 px-1 py-2"
       x-text="pagesSession ? 'This session has no open or merged pull request yet.' : 'No pull request is open or recently merged.'"></div>
  <div class="flex flex-col gap-2 min-w-0" data-fab-pages-list x-effect="_pagesReach(Math.min(pagesShown, pagesTotal))">
    <template x-for="b in pageBandsShown" :key="b.key">
      <section class="flex flex-col min-w-0" :data-fab-pages-band="b.key">
        <h3 x-show="b.label" class="flex items-center gap-1.5 px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-base-content/60">
          <span x-text="b.label"></span><span class="font-mono tabular-nums normal-case" x-text="b.cut ? b.rows.length + ' of ' + b.n : b.n"></span>
        </h3>
        <template x-if="b.thread">${THREAD_HEAD}
        </template>
        <ul class="flex flex-col divide-y divide-base-300" :class="b.thread ? 'ml-2.5 pl-1.5 border-l-2 border-base-300' : ''">
          <template x-for="r in b.rows" :key="r.key">
            <li class="min-w-0" data-fab-page-row x-effect="r.to = pageDest(r)" :data-key="r.key" :data-state="r.state" :data-kind="r.kind" :data-fab-seen="r.seen ? 'yes' : 'no'"
                :data-fab-reviewed="pageReviewed(r) ? 'yes' : 'no'" :data-items="r.items.length"
                @contextmenu="$event.preventDefault(); pageReviewed(r) || pagesReview([r])">
              <div class="flex items-stretch gap-0.5 min-w-0">
              <div class="flex-1 flex flex-col min-w-0">
              <button type="button" @click="pagesGo(r)" :data-title-tip="pageWhere(r, r.to)"
                      class="flex flex-col max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 gap-0.5 rounded px-1 py-1 hover:bg-base-200 min-w-0 text-left cursor-pointer"
                      :class="recentOpened === r.key ? 'ring-1 ring-primary' : ''"
                      :data-fab-stays="r.to?.stays ? 'yes' : 'no'">
                <!-- On a phone both lines dissolve into the button, so the
                     sentence has the row's whole width and what stood beside it
                     closes the line under it. -->
                <span class="max-sm:contents flex items-center gap-2 min-w-0 w-full" :class="r.seen ? 'opacity-60' : ''">
                  <span class="min-w-0 flex-1 max-sm:basis-full line-clamp-6 break-words sm:line-clamp-1 text-sm text-base-content/90" :class="r.seen ? 'max-sm:opacity-60' : ''" data-fab-page-headline
                        :data-fab-page-line="r.summary ? 'summary' : r.headline ? 'headline' : 'title'" x-text="pageLabel(r)"></span>
                  <i x-show="!r.to?.stays" class="ph ph-arrow-up-right text-sm shrink-0 max-sm:order-1" data-fab-recent-leaves></i>
                  <i x-show="r.walk &amp;&amp; !walkShapeOf(r)?.stops?.length" class="ph ph-footprints text-sm shrink-0 max-sm:order-1 text-primary" data-fab-page-walk="yes"
                     aria-label="Opens its walkthrough" :data-title-tip="'Opens its walkthrough' + (walkWords(r) ? ': ' + walkWords(r) : '')"></i>
                  <span class="shrink-0 max-sm:order-1 flex items-center gap-1 font-mono text-xs text-base-content/60 whitespace-nowrap" data-fab-page-state
                        :data-title-tip="r.state === 'open' ? 'On an open branch: ' + r.repo + '#' + r.number + ', pushed ' + r.at : 'On main: ' + r.id + (r.number ? ', merged ' : ', committed ') + r.at">
                    <i class="ph text-sm" :class="r.state === 'open' ? 'ph-git-pull-request text-primary' : 'ph-git-merge text-success'"></i>
                    <span x-text="r.state === 'open' ? pagePr(r) : pageDate(r.at)"></span>
                  </span>
                </span>
                <span class="max-sm:contents flex items-center gap-2 min-w-0 w-full pl-1 text-xs text-base-content/70">
                  <span class="shrink-0 inline-flex items-center gap-0.5 font-medium" :class="pageDestClass(r, r.to)" data-fab-page-dest
                        :data-dest="r.to?.mark"><i class="ph text-sm" :class="r.to?.icon"></i><span x-text="r.to?.name"></span></span>
                  <span x-show="!r.walk" class="shrink-0 inline-flex items-center gap-0.5" data-fab-page-diff
                        :data-title-tip="'Opens the diff of ' + pagePr(r) + (r.number ? ' on the branch page' : ' on GitHub')"><i class="ph ph-git-diff text-sm"></i><span>diff</span></span>
                  <template x-if="r.walk &amp;&amp; walkShapeOf(r)">
                    <span class="flex items-center gap-2 min-w-0" data-fab-walk-kinds :aria-label="walkWords(r)">
                      <span class="font-mono tabular-nums" data-fab-walk-steps
                            x-text="window.plural(walkShapeOf(r).steps, 'step')"></span>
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
                            class="max-w-full rounded-full px-2 py-px text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            :class="newsPillClass(t) + (recentOpened === t.key ? ' ring-1 ring-primary' : '')"
                            :data-fab-stays="pageStays(t) ? 'yes' : 'no'">
                      <span class="truncate" x-text="pageLabel(t)"></span>
                      <i x-show="!pageStays(t)" class="ph ph-arrow-up-right text-sm shrink-0" data-fab-recent-leaves></i>
                    </button>
                  </li>
                </template>
              </ul>
              </div>
              <button type="button" @click="pageReviewed(r) || pagesReview([r])" :disabled="newsBusy &amp;&amp; !pageReviewed(r)"
                      class="shrink-0 flex items-center justify-center rounded px-1.5 pointer-coarse:w-11 cursor-pointer hover:bg-base-200" data-fab-page-review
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
        <button type="button" x-show="b.more" @click="activityOpen[b.thread.id] = !activityOpen[b.thread.id]" class="btn btn-ghost btn-xs self-start ml-4" data-fab-activity-more
                :aria-expanded="b.thread &amp;&amp; activityOpen[b.thread.id] ? 'true' : 'false'" x-text="b.thread &amp;&amp; activityOpen[b.thread.id] ? 'Show fewer' : 'Show ' + b.more + ' more'"></button>
      </section>
    </template>
  </div>
  <div x-show="pagesTotal > pagesShown" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-pages-foot>
    <span x-text="'Showing ' + pagesShown + ' of ' + pagesTotal"></span>
    <button type="button" class="btn btn-ghost btn-xs" data-fab-pages-more @click="pagesMore += FLOOR_FINDS">Show more</button>
        </div>
        <div x-show="landedNow.older" class="px-1 pb-2 text-xs text-base-content/50" data-fab-pages-older
       x-text="landedNow.older + (pagesSession ? ' older commits of this session are not listed' : ' older pull requests are not listed')"></div>
`;

window.FabNew = {
  joined() {
    this._pagesWatch();
    this.floorPartHandle('new', { refresh: (auto) => this.loadPages(true, auto), busy: () => this.pagesLoading });
  },
  left() {
    if (this._pagesEffect) { try { window.Alpine?.release?.(this._pagesEffect); } catch (e) {} this._pagesEffect = null; }
  },
  ticked() { this._clockDaySet(); },
  seats: () => ({ pushAge: `
              <!-- THE NEWEST PUSH'S AGE, compact (42m, 3h, 2d; 45s and 4m 12s
                   while fresh), and a tap on it pins a panel-tip on that pull
                   request (pushTipToggle), from the cards already read. A
                   hover tip names it, since the icon and age alone do not; the
                   tip steps aside while the panel-tip is pinned. -->
              <button type="button" x-show="recentLatest" class="max-sm:hidden relative flex items-center gap-0.5 rounded px-0.5 cursor-pointer hover:bg-blue-50/15 hover:text-blue-50 before:absolute before:-inset-y-1 before:inset-x-0 pointer-coarse:before:-inset-y-2.5 before:content-['']"
                      :class="pushTip ? 'bg-blue-50/15 text-blue-50' : ''"
                      @click="pushTipToggle($el)" data-fab-push-age :aria-expanded="pushTip ? 'true' : 'false'"
                      :aria-label="recentLatest ? 'The newest push, ' + clockAgo(recentLatest.updatedAt) + ': ' + recentLatest.title : ''"
                      :data-title-tip="recentLatest &amp;&amp; !pushTip ? 'Newest push, ' + clockAgo(recentLatest.updatedAt) + ': ' + recentLatest.title + '. Tap for details.' : null">
                <i class="ph ph-git-pull-request text-sm"></i><span x-text="recentLatest ? clockAge(recentLatest.updatedAt) : ''"></span>
              </button>`, push: `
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
                ${PAGES_BODY}` }),
  members() {
    const DAY = 86400000, NOTHING = Object.freeze({ rows: [], at: 0, loading: false, error: '', unread: [], bare: [], older: 0 });
    // What the rows show (_pagesFill): how often it has been asked for, and what has
    // been asked of GitHub since the list was last read, by whether New is on screen.
    // One that did not read is asked for again when the list is next read, not each
    // time it is drawn.
    let fills = 0;
    const tried = { true: new Set(), false: new Set() };
    return {
      // The open pull requests of the activity cache, one card each
      // (kits/recent-renders.js), whose newest push the header names.
      recentCards: [],
      // Local midnight of clockNow's day. It changes once a day, so what
      // sorts by day (the New list's bands) does not re-run on each tick.
      clockDay: new Date().setHours(0, 0, 0, 0),
      recentError: '',
      // The newest card by push time, which the header's clock reads.
      get recentLatest() {
        return this.recentCards.reduce((a, c) => (!a || (c.updatedAt || '') > (a.updatedAt || '') ? c : a), null);
      },
      _clockDaySet() {
        const day = new Date(this.clockNow).setHours(0, 0, 0, 0);
        if (day !== this.clockDay) this.clockDay = day;
      },
      // How long ago a time was, against the ticking clock rather than the moment
      // of the read, so the age moves while it is on screen: 45s and 4m 12s while
      // under five minutes, when the seconds still say something, then 42m, 3h and
      // 2d. clockAgo is the sentence form.
      clockAge(iso, units = ['s', 'm', 'h', 'd'], end = '') {
        const ms = this.clockNow - Date.parse(iso || ''), [us, um, uh, ud] = units;
        if (!(ms >= 0)) return '';
        const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
        return (s < 60 ? s + us : m < 5 ? m + um + ' ' + (s % 60) + us : m < 60 ? m + um : m < 1440 ? Math.floor(m / 60) + uh : Math.floor(m / 1440) + ud) + end;
      },
      clockAgo(iso) { return this.clockAge(iso, [' s', ' min', ' h', ' d'], ' ago'); },
      get pagesFilterLabel() { return this.pagesSession ? 'One session\'s work, open and merged' : 'All work'; },
      // The strip's clear: everyone's work again, and the filter's address gone.
      pagesFilterClear() {
        if (this._pagesFilter('')) this.loadPages();
      },
      // ── The New list's open half ────────────────────────────────────────
      // Each open pull request in the activity cache (kits/recent-renders.js),
      // with the files the crawl read for it, or its pull request's own file list
      // where the crawl holds none, for the newest RECENT_FILES of them.
      RECENT_FILES: 8,
      _recentFiles: {}, recentUnread: [],
      _recentRepos: null,
      _recentSeenAt: {},
      loadRecent(force) {
        return this._readList(this, 'recent', { what: 'the activity cache', force,
          unsigned: 'Save a GitHub token to list recent work: the activity cache is in a private repository.' }, async (token) => {
          const R = await this._need('kits/recent-renders.js', 'RecentRenders');
          const take = (repos) => { if (repos !== this._recentRepos) { this._recentRepos = repos; this._recentBuild(); } };
          take(await this._recentActivity(token, force, take));
          // One session's list wants that session's open pull requests' files.
          const mine = this.pagesSession && window.RepoAddress.session('session_' + this.pagesSession);
          const bare = R.prs(this._recentRepos).filter(pr => !mine || pr.sessions.includes(mine)).slice(0, this.RECENT_FILES).filter(pr => !pr.paths);
          this.recentUnread = [];
          if (!bare.length) return;
          try { this.recentUnread = await this._recentEnrich(bare, token); this._recentBuild(); }
          catch (e) { window.__note?.(e, { where: 'kits/fab-new.js', why: 'Open pull requests show the pages the crawl found' }); }
        });
      },
      // The page's copy of the activity cache (kits/state-files.js), its
      // repositories; `draw` is given them first as last read.
      async _recentActivity(token, force, draw) {
        const S = await this._need('kits/state-files.js', 'StateFiles');
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' }), repos = (doc) => doc?.repos || {};
        return repos((await S.read(reg, 'state/activity.json', { fresh: !!force, draw: draw && ((doc) => draw(repos(doc))) })).doc);
      },
      // The files of open pull requests, into _recentFiles. Gives back those
      // that could not be read (kits/pulls.js, unread).
      async _recentEnrich(prs, token) {
        const P = await this._need('kits/pulls.js', 'Pulls');
        const { files, unread } = await P.files(prs.map(pr => ({ repo: pr.repo, number: pr.number, head: pr.headSha || pr.updatedAt })), { token });
        for (const pr of prs) if (files.has(P.id(pr))) this._recentFiles[window.RecentRenders.filesKey(pr)] = files.get(P.id(pr));
        return unread;
      },
      _recentBuild() {
        this._recentSeenAt = this._recentSeen();
        this.recentCards = window.RecentRenders.cards(this._recentRepos || {}, { files: this._recentFiles, seen: this._recentSeenAt }).cards;
      },
      // The card the push panel-tip reads: the newest, as the age shows it.
      get pushTipCard() { return this.pushTip ? this.recentLatest : null; },
      // Over the header where the page has room, since the panel lies under it.
      pushTipToggle(el) {
        if (this.pushTip) { this.pushTip = null; return undefined; }
        return this._tipOpen(this, 'pushTip', el, {}, { box: '[data-fab-push-tip]', by: '[data-fab-push-age]', width: 360, prefer: 'above' });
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
        const repos = this._recentRepos, files = this._recentFiles, seen = this._recentSeenAt, landed = this.landedNow.rows;
        const R = window.RecentRenders;
        if (!R || !R.changes) return { rows: [], noKit: true };
        const cite = this.newsCite;
        const merged = landed.map(m => {
          const h = cite.get(m.pr);
          return { ...m, line: h ? String(h.line || '').replace(/`/g, '') : '', hkey: h ? h.key : '' };
        });
        const out = R.changes(repos || {}, { files, seen, merged, renderable: true, session: this.pagesSession });
        const tones = this.repoTones;
        for (const r of out.rows) for (const t of r.items) if (t.kind === 'app' && !t.tone && tones[t.repo]) t.tone = tones[t.repo];
        return out;
      },
      get pageRows() { return this.pagesOut.rows; },
      // Every row's items, the pages the changes reach.
      get pageItems() { return this.pageRows.flatMap(r => r.items); },
      get pageBands() { return this._bands(this.pageRows); },
      // Rows, or whatever has an `at`, by the local day of it.
      _bands(list) {
        const day = (back) => { const d = new Date(this.clockDay); return d.setDate(d.getDate() - back); };
        const BANDS = [['today', 'Today', day(0)], ['yesterday', 'Yesterday', day(1)], ['week', 'This week', day(6)], ['earlier', 'Earlier', -Infinity]];
        const out = BANDS.map(([key, label]) => ({ key, label, rows: [] }));
        for (const r of list) {
          const at = Date.parse(r.at || '') || 0;
          out[BANDS.findIndex(([, , from]) => at >= from)].rows.push(r);
        }
        return out.filter(b => b.rows.length);
      },
      // The bands as far as the rows shown are drawn (floorReach), each with its
      // full count (`n`).
      pagesMore: 0,
      get pagesShown() { return this.FLOOR_FINDS + this.pagesMore; },
      _pagesReach(n) { this.$nextTick(() => { this._floorReachTo('new', n); if (this._newShows()) this._pagesFill(); }); },
      get pageBandsShown() {
        let left = Math.min(this.pagesShown, this.floorReach.new);
        if (this.ACTIVITY) return this._segments(left);
        return this.pageBands.map(b => {
          const rows = b.rows.slice(0, left);
          left -= rows.length;
          // Cut by Show more, not by a first draw still on its way down.
          return { ...b, n: b.rows.length, rows, cut: rows.length < b.rows.length && this.floorReach.new >= Math.min(this.pagesShown, this.pageRows.length) };
        }).filter(b => b.rows.length);
      },
      // ── The Activity tab ────────────────────────────────────────────────
      ACTIVITY: !!window.FabParts?.floor.activity,
      activityThreads: [], activityMade: '', activityLoading: false, activityError: '', activityAt: 0, activityOpen: {},
      _loadActivity(force) {
        return this._readList(this, 'activity', { what: 'the threads', every: Infinity, force, unsigned: '' }, async (token) => {
          const R = await this._need('kits/inquiry-records.js', 'InquiryRecords');
          const file = await window.GH.found(new window.GH({ token, repo: this.noteRegistry(), ref: 'background' }).get(R.WORKTHREADS, force ? window.GH.FRESH : {}));
          const doc = file && JSON.parse(file.text);
          this.activityThreads = doc ? R.workthreads(doc) : [];
          this.activityMade = doc?.generated_at || '';
        });
      },
      // The threads, each with its listed pull requests, and the pull requests no
      // thread claims, one { at, rows, thread } each, newest first. Narrowed to one
      // session, only the threads that hold a row.
      get activityEntries() {
        const all = this.pageRows, byId = new Map(all.map(r => [r.id, r])), claimed = new Set(), when = (x) => Date.parse(x.at || '') || 0;
        const threads = this.activityThreads.map(thread => {
          const mine = new Set(thread.prs.map(p => p.ref)), rows = all.filter(r => mine.has(r.id));
          rows.forEach(r => claimed.add(r.id));
          return { thread, rows, at: [thread, ...rows].reduce((a, b) => when(b) > when(a) ? b : a).at, others: thread.prs.filter(p => !byId.has(p.ref)) };
        }).filter(e => e.rows.length || !this.pagesSession);
        return [...threads, ...all.filter(r => !claimed.has(r.id)).map(r => ({ at: r.at, rows: [r] }))].sort((a, b) => when(b) - when(a));
      },
      get pagesTotal() { return this.ACTIVITY ? this.activityEntries.length : this.pageRows.length; },
      // The first `left` entries as the sections the list draws: a thread is one,
      // and so is each run of pull requests between two. The first of a day has its name.
      _segments(left) {
        const out = [];
        for (const b of this._bands(this.activityEntries)) {
          const n = b.rows.filter(e => e.thread).length, k = b.rows.length - n, first = out.length;
          for (const e of b.rows.slice(0, Math.max(0, left))) {
            const last = out.length > first && out.at(-1);
            if (!e.thread && last && !last.thread) { last.rows.push(...e.rows); continue; }
            const t = e.thread, top = out.length === first;
            out.push({ key: b.key + ':' + (t ? t.id : e.rows[0].key), label: top ? b.label : '',
              n: !top ? '' : [n && window.plural(n, 'thread'), k && window.plural(k, 'other pull request')].filter(Boolean).join(', '),
              thread: t, others: e.others || [], more: t ? Math.max(0, e.rows.length - THREAD_ROWS) : 0,
              rows: t && !this.activityOpen[t.id] ? e.rows.slice(0, THREAD_ROWS) : [...e.rows] });
          }
          left -= b.rows.length;
        }
        return out;
      },
      // The rows the list shows, whatever has been drawn of them so far.
      _pagesOn() { return this.ACTIVITY ? this._segments(this.pagesShown).flatMap(s => s.rows) : this.pageRows.slice(0, this.pagesShown); },
      get pagesLoading() { return this.activityLoading || this.recentLoading || this.newsLoading || this.landedNow.loading; },
      get pagesAt() { return this.recentAt && this.landedNow.at ? Math.max(this.recentAt, this.landedNow.at) : 0; },
      // Either source alone still draws its rows; the page says in their place
      // what failed only when there are none, and else over them (pagesLeft).
      get pagesError() { return this.pageRows.length ? '' : this.recentError || this.landedNow.error; },
      // What the rows lack: a source that did not read, else the repositories
      // and pull requests that did not. { text, tip }, or null.
      get pagesLeft() {
        const land = this.landedNow, text = this.recentError || land.error;
        if (!this.pageRows.length) return null;
        return text ? { text, tip: '' } : window.GH?.leftOut?.([...this.recentUnread, ...land.unread, ...(land.bare || []).filter(u => land.rows.some(m => m.pr === u.id))]) || null;
      },
      // The open source (the activity cache) first, since its repositories are
      // the ones asked for merged work; then what landed; and then what the rows
      // on screen show beside their line. The headlines and reviews come beside.
      async loadPages(force, auto) {
        tried.true.clear(); tried.false.clear();
        const news = this.loadNews(force);
        if (this.ACTIVITY && this._newShows()) this._loadActivity(force && !auto);
        await this.loadRecent(force);
        await this._landedLoad(force);
        await Promise.all([news, this._pagesFill()]);
        this._floorAtApply();
      },
      _floorAtApply() {
        const at = this._floorAt, is = (r) => r.key === at || r.items.some(t => t.key === at);
        const list = this.ACTIVITY ? this._bands(this.activityEntries).flatMap(b => b.rows) : this.pageBands.flatMap(b => b.rows), i = !at ? -1 : list.findIndex(e => this.ACTIVITY ? e.rows.some(is) : is(e));
        if (i < 0) return;
        this._floorAt = '';
        if (list[i].thread) this.activityOpen[list[i].thread.id] = true;
        while (i >= this.pagesShown) this.pagesMore += this.FLOOR_FINDS;
        this.floorReach.new = Infinity;
        this.recentOpened = at;
        this._floorWhenDrawn('new', () => {
          const el = [...(this.$root?.querySelectorAll('[data-fab-page-row], [data-fab-page-pill]') || [])].find(e => e.dataset.key === at);
          try { el?.scrollIntoView?.({ block: 'nearest' }); } catch (e) {}
        });
      },
      // ── What the rows show beside their line ────────────────────────────
      // The pages each landed change reached, those pages' titles and tones,
      // where a tap on each leads, and what a walkthrough shows: asked for the
      // rows on screen and, as more are shown, for those. While New is not on
      // screen (the header counts its rows at boot) only what costs few
      // requests is read. The app may show it beside its view (?dock=recent).
      _newShows() { return this.bottom === 'new' || this.floorDocked === 'new' || window.__app?.dock === 'recent'; },
      _pagesFill() {
        const token = this._savedToken(), shows = this._newShows();
        if (!token) return Promise.resolve();
        fills++;
        return this._oneRead('rows of New ' + shows, () => window.GH.job('Floor: the rows of New', shows ? 'arrival' : 'boot', async () => {
          const had = tried[shows], rows = () => this._pagesOn();
          for (let more = true; more;) {
            const asked = fills, land = this.landedNow;
            const on = new Set(rows().map(r => r.id)), some = land.rows.filter(m => !m.targets && on.has(m.pr) && !had.has(m.pr));
            some.forEach(m => had.add(m.pr));
            if (some.length) await this._targetsFill(land, some, token, shows);
            const urls = rows().map(r => r.walk).filter(u => u && !had.has(u));
            urls.forEach(u => had.add(u));
            await Promise.all([this._labelsFill(token, rows()).then(() => this._recentPlan(rows())), this._walkShapesFill(token, urls)]);
            // Asked for while this one read, it may be for rows that came since.
            more = some.length + urls.length > 0 || fills > asked;
          }
        })).catch(e => window.__note?.(e, { where: 'kits/fab-new.js', why: 'Rows of New show no pages' }));
      },
      // The renderables a landed change reached, on its row: this app's views and
      // pages/*.html, and another repository's HTML pages (kits/recent-renders.js,
      // targets), worked out from the files kits/pulls.js reads.
      async _targetsFill(land, some, token, alone) {
        const P = await this._need('kits/pulls.js', 'Pulls'), routes = await this._routeManifest(token);
        const { files, unread } = await P.files(some.filter(m => m.number), { token, alone });
        const loose = alone ? some.filter(m => !m.number) : [];
        const { unread: more } = await window.GH.readEach(loose, async m => files.set(m.pr, await P.commitFiles(m.repo, m.sha, token)),
          { where: 'kits/fab-new.js', what: 'commit', id: m => m.pr });
        // Where nothing was read the rows stand as they are: the list asks again for
        // what it lacks each time its rows are replaced (_pagesReach).
        if (files.size) land.rows = land.rows.map(m => files.has(m.pr) ? { ...m, targets: window.RecentRenders.targets(m.repo, files.get(m.pr), routes, window.routeActivity) } : m);
        land.bare = [...(land.bare || []).filter(u => !some.some(m => m.pr === u.id)), ...unread, ...more];
      },
      // The titles of this app's pages (pages/pages.csv), and each other
      // repo's tone and page titles (its .web-tools.json), for the repos the
      // rows name, each read once per page load.
      async _labelsFill(token, rows = this.pageRows) {
        const named = [...new Set(rows.flatMap(r => r.items).filter(t => t.kind !== 'view').map(t => t.repo))];
        if (!this._hubTitles && named.includes(this.HUB)) this._hubTitles = await this._hubPageTitles(token);
        const repos = named.filter(r => r !== this.HUB && !(r in this.repoTitles));
        if (!repos.length) return;
        const got = await Promise.all(repos.map(async r => [await this._repoTone(r), await this._repoPageTitles(r)]));
        this.repoTones = { ...this.repoTones, ...Object.fromEntries(repos.map((r, i) => [r, got[i][0]])) };
        this.repoTitles = { ...this.repoTitles, ...Object.fromEntries(repos.map((r, i) => [r, got[i][1]])) };
      },
      async _hubPageTitles(token) {
        try {
          const C = await this._need('kits/csv.js', 'Csv'), gh = new window.GH({ repo: this.HUB, token, ref: 'main' });
          const file = await window.GH.found(gh.get('pages/pages.csv'));
          return Object.fromEntries(C.rows(file?.text || '').filter(r => r.href && r.title).map(r => ['pages/' + r.href, r.title]));
        } catch (e) { window.__note?.(e, { where: 'kits/fab-new.js', why: 'Pages are named by their paths' }); return null; }
      },
      async _repoTone(repo) { return (await window.RepoMark?.manifest(repo))?.tone || ''; },
      async _repoPageTitles(repo) {
        const m = await window.RepoMark?.manifest(repo), out = {};
        for (const pg of Array.isArray(m?.pages) ? m.pages : []) {
          const t = pg && (pg.title || pg.viewLabel);
          if (pg && pg.path && t && !out[pg.path]) out[pg.path] = t;
        }
        return out;
      },
      // The app's routes, without their groups, which no row shows.
      async _routeManifest(token) {
        if (this._routes) return this._routes;
        const RA = await this._need('kits/route-activity.js', 'routeActivity'), C = await this._need('kits/csv.js', 'Csv');
        const { text } = await new window.GH({ repo: this.HUB, token, ref: 'main' }).get('docs/app-routes.csv');
        return this._routes = RA.manifest(C.rows(text).map(r => ({ ...r, files: C.list(r.files), tabs: C.list(r.tabs) })), []);
      },
      // Where a tap on each page leads (_planOf).
      async _recentPlan(rows = this.pageRows) {
        if (!window.GuideRender) await this._needGuideKit();
        const plans = {};
        for (const t of rows.flatMap(r => r.items)) {
          if (!t.path || t.kind === 'view' || this.recentPlans[t.key] || plans[t.key]) continue;
          plans[t.key] = await this._planOf({ key: t.key, repo: t.repo, branch: t.branch, path: t.path });
        }
        if (Object.keys(plans).length) this.recentPlans = { ...this.recentPlans, ...plans };
      },
      // What each walkthrough shows (walkShapeOf). One a link carries is counted
      // where it stands; a stored one is read from the registry once and kept on
      // this device, since it is written once and never edited.
      async _walkShapesFill(token, urls) {
        const R = window.RecentRenders, shapes = {}, stored = [];
        for (const url of new Set(urls)) {
          const ref = url in this.walkShapes ? null : R.walkRef(url) || {};
          if (ref?.steps) shapes[url] = R.walkShape(ref.steps, ref.page);
          else if (ref?.id) stored.push({ url, ...ref, name: 'walkthrough ' + ref.id });
          else if (ref) shapes[url] = { error: 'not a stored or carried walkthrough' };
        }
        if (stored.length) {
          const K = await this._need('kits/kept-files.js', 'KeptFiles'), reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const kept = await K.recall(reg, stored.map(s => s.name)), fresh = [];
          await window.GH.readEach(stored, async (s) => {
            if (kept.has(s.name)) { shapes[s.url] = kept.get(s.name); return; }
            const file = await window.GH.found(reg.get(R.walkPath(s.id))), rec = file && JSON.parse(file.text);
            shapes[s.url] = rec ? R.walkShape(rec.steps, rec.page || s.page) : { error: 'no such walkthrough' };
            if (rec) fresh.push([s.name, shapes[s.url]]);
          }, { where: 'kits/fab-new.js', what: 'walkthrough', id: s => s.id });
          if (fresh.length) K.remember(reg, fresh);
        }
        if (Object.keys(shapes).length) this.walkShapes = { ...this.walkShapes, ...shapes };
      },
      repoTones: {}, repoTitles: {}, _hubTitles: null, _routes: null,
      // A row says where its page is: a view by its label; any other page by
      // its title where its repo declares one (pages/pages.csv here, a repo's
      // .web-tools.json pages elsewhere), else by its repo-relative path, with
      // the repo's short name first when it is not this one.
      pageLabel(r) {
        // A change row reads by its pull request: the guide line, else a
        // citing headline, else the title.
        if (r.kind === 'change') return r.summary || r.headline || r.title || this.pagePr(r);
        if (r.kind === 'view') return r.label || '';
        const hub = r.repo === this.HUB;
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
      _recentSeen() {
        try { return JSON.parse(localStorage.getItem('wt:recentSeen') || '{}') || {}; } catch (e) { return {}; }
      },
      _recentMarkSeen(key) {
        const seen = this._recentSeen();
        seen[key] = Date.now();
        const keep = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 200);
        try { localStorage.setItem('wt:recentSeen', JSON.stringify(Object.fromEntries(keep))); } catch (e) {}
      },
      // ── The headlines and the reviews ───────────────────────────────────
      // The newest two weeks of headlines (kits/headlines.js) and the New
      // badge's review store. A headline is never a source of rows: it rides
      // under a merged change as one muted line where it cites the pull request
      // (newsCite). Without a token the reviews are kept in this browser, and the
      // headlines, in a private repository, are not read.
      newsList: [], newsReviewed: {}, newsLoading: false, newsError: '', newsAt: 0, newsKind: '', newsBusy: false, _newsStore: null,
      async loadNews(force) {
        if (!this._savedToken() && !this._newsStore) await this._reviewsRead({}).catch(e => window.__note?.(e, { where: 'kits/fab-new.js', why: 'No row is marked reviewed' }));
        return this._readList(this, 'news', { what: 'the headlines', force,
          unsigned: 'Save a GitHub token to read what is new: the headlines are in a private repository.' }, async (token) => {
          const gh = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const [list] = await Promise.all([this._need('kits/headlines.js', 'Headlines').then(H => H.load({ gh, weeks: 2 })), this._reviewsRead({ gh })]);
          this.newsList = list;
        });
      },
      async _reviewsRead(where) {
        this._newsStore = (await this._need('kits/new-material.js', 'NewMaterial')).reviews(where);
        this.newsKind = this._newsStore.kind;
        this.newsReviewed = await this._newsStore.load() || {};
      },
      // `owner/repo#n` to the newest headline citing it.
      get newsCite() {
        const cite = new Map();
        for (const h of [...this.newsList].sort((a, b) => String(b.date).localeCompare(String(a.date))))
          for (const pr of h.prs || []) if (!cite.has(pr)) cite.set(pr, h);
        return cite;
      },
      // ── What landed ─────────────────────────────────────────────────────
      // `landed` holds each list read, 'merged' for everyone's and a session's
      // under its id, so a filter set or cleared while a read is out neither
      // waits for it nor takes its answer. A row: { pr, repo, number, at, title,
      // walk, summary, targets }, `targets` once _targetsFill has read its files;
      // a commit no pull request brought in has `sha` and no number. `unread`
      // names what was left out for a failed read, `bare` the rows whose files did
      // not read, `older` counts what GitHub's
      // search or SESSION_COMMITS cut off.
      //
      // EVERYONE'S is the pull requests merged in the last MERGED_DAYS days in
      // each repository the activity cache covers, from GitHub's search, which
      // allows 30 questions a minute. This device keeps the list
      // (kits/kept-files.js), so it is drawn at once and one question brings what
      // has changed since. Of the repositories with no kept list, those whose newest
      // hundred pull requests, as the cache has them (prReach), go back past those
      // days share a question for each owner; each other is asked for by itself,
      // since search answers a thousand results at most. The app counts these rows
      // on every view, so they are asked for as it opens.
      MERGED_DAYS: 14,
      MERGED_PER_PAGE: 100,
      MERGED_PAGES: 10,
      landed: {},
      get landedNow() { return this.landed[this.pagesSession || 'merged'] || NOTHING; },
      _landedLoad(force) {
        const session = this.pagesSession, key = session || 'merged';
        if (!session && !this._recentRepos) return Promise.resolve();
        this.landed[key] ||= { ...NOTHING };
        const land = this.landed[key];
        return this._readList(land, '', { what: session ? 'this session\'s commits on main' : 'the merged pull requests', key: 'landed ' + key, force,
          unsigned: 'Save a GitHub token to list merged pull requests: the activity cache that names the repos is in a private repository.' },
          async (token) => {
            const R = await this._need('kits/recent-renders.js', 'RecentRenders');
            await (session ? this._sessionRead(land, session, token, R) : this._mergedRead(land, token, R));
          });
      },
      async _mergedRead(land, token, R) {
        const K = await this._need('kits/kept-files.js', 'KeptFiles'), NAME = 'merged pull requests';
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' }), repos = Object.keys(this._recentRepos);
        const asked = Date.now(), from = asked - this.MERGED_DAYS * DAY, iso = (t) => new Date(t).toISOString();
        const kept = (await K.recall(reg, [NAME])).get(NAME);
        // repository -> its merged pull requests, by number
        const lists = new Map(kept?.at > from ? Object.entries(kept.repos).filter(([r]) => repos.includes(r)).map(([r, l]) => [r, new Map(l.map(i => [i.number, i]))]) : []);
        const known = lists.size && kept.older || 0;
        const draw = () => {
          const was = new Map(land.rows.map(m => [m.pr, m.targets]));
          land.rows = [...lists].flatMap(([repo, l]) => [...l.values()].map(i => ({ ...i, repo, pr: repo + '#' + i.number, targets: was.get(repo + '#' + i.number) })))
            .filter(i => Date.parse(i.at) >= from).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        };
        if (lists.size && !land.rows.length) draw();
        const merged = 'is:pr is:merged merged:>=' + iso(from).slice(0, 10) + ' ';
        const absent = repos.filter(r => !lists.has(r)), few = absent.filter(r => this._recentRepos[r]?.prReach < iso(from));
        const asks = absent.filter(r => !few.includes(r)).map(repo => ({ of: [repo], id: repo, q: merged + 'repo:' + repo }));
        for (const owner of new Set(few.map(r => r.split('/')[0]))) {
          const its = repos.filter(r => r.startsWith(owner + '/')), of = its.filter(r => few.includes(r));
          asks.push({ of, id: of.join(' and '), q: merged + 'user:' + owner + its.filter(r => !of.includes(r)).map(r => ' -repo:' + r).join('') });
        }
        // GitHub's search can lag the merge it lists, so it is asked from an hour before.
        if (lists.size) asks.push({ id: 'what merged since ' + iso(kept.at), q: merged + 'updated:>=' + iso(kept.at - 3600000).slice(0, 19) + 'Z '
          + [...new Set([...lists.keys()].map(r => 'user:' + r.split('/')[0]))].join(' ') });
        const { got, unread: failed } = await window.GH.readEach(asks, async a => ({ ...a, ...await this._mergedSearch(a.q, from, token, R) }), { where: 'kits/fab-new.js', what: 'list of', id: a => a.id });
        const unread = failed.flatMap(({ id, error }) => (asks.find(a => a.id === id).of || [id]).map(id => ({ id, error })));
        if (!got.length && unread.length) throw new Error(unread[0].error);
        for (const { of = [], items } of got) {
          for (const repo of of) lists.set(repo, new Map());
          for (const { repo, ...i } of items) lists.get(repo || of[0])?.set(i.number, i);
        }
        draw();
        land.unread = unread;
        land.older = got.reduce((n, g) => n + g.older, known);
        if (!unread.length) K.remember(reg, [[NAME, { at: asked, older: land.older, repos: Object.fromEntries([...lists].map(([r, l]) => [r, [...l.values()].filter(i => Date.parse(i.at) >= from)])) }]]);
      },
      // One question of GitHub's search, newest update first, to its last page:
      // a short one, one whose oldest merge falls before `from`, or the last
      // MERGED_PAGES allows, since search answers a thousand results at most.
      // `older` is how many that left out.
      async _mergedSearch(q, from, token, R = window.RecentRenders) {
        const gh = new window.GH({ token }), items = [];
        for (let page = 1; ; page++) {
          const res = await gh.req('/search/issues?q=' + encodeURIComponent(q) + '&sort=updated&order=desc&per_page=' + this.MERGED_PER_PAGE + '&page=' + page);
          const got = (res?.items || []).map(i => ({ number: i.number, nodeId: i.node_id, repo: (i.repository_url || '').split('/repos/')[1] || '', title: i.title || '',
            at: i.pull_request?.merged_at || i.closed_at || '', walk: R.walkthrough(i.body), summary: R.summary(i.body) }));
          items.push(...got.filter(i => !(Date.parse(i.at) < from)));
          const total = res?.total_count || 0, all = page * this.MERGED_PER_PAGE;
          if (got.length < this.MERGED_PER_PAGE || all >= total || got.some(i => Date.parse(i.at) < from)) return { items, older: 0 };
          if (page === this.MERGED_PAGES) return { items, older: total - items.length };
        }
      },
      // ONE SESSION'S, for the addressed filter. GitHub's commit search indexes
      // default branches alone, so one search on the session's Claude-Session
      // trailer, across every owner the activity cache names, answers with exactly
      // its commits that landed; the newest SESSION_COMMITS are taken. Each came
      // in by a merged pull request (kits/pulls.js), or by none.
      SESSION_COMMITS: 40,
      async _sessionRead(land, session, token, R) {
        const P = await this._need('kits/pulls.js', 'Pulls');
        const owners = [...new Set(Object.keys(this._recentRepos || {}).map(r => r.split('/')[0]).filter(Boolean))];
        const q = R.sessionQuery(session, owners.length ? owners : [this.HUB.split('/')[0]]);
        if (!q) return;
        const found = await new window.GH({ token }).req('/search/commits?q=' + encodeURIComponent(q) + '&sort=committer-date&order=desc&per_page=100');
        const all = (found?.items || []).map(c => ({ repo: c.repository?.full_name || '', sha: c.sha,
          at: c.commit?.committer?.date || c.commit?.author?.date || '', subject: String(c.commit?.message || '').split('\n')[0] })).filter(c => c.repo && c.sha);
        const commits = all.slice(0, this.SESSION_COMMITS), pulls = {};
        const { unread } = await window.GH.readEach(commits, async (c) => {
          pulls[c.sha] = (await P.ofCommit(c.repo, c.sha, token)).map(p => ({ number: p.number, title: p.title, at: p.at, walk: R.walkthrough(p.body), summary: R.summary(p.body) }));
        }, { where: 'kits/fab-new.js', what: 'commit', id: c => c.repo + '@' + c.sha.slice(0, 7) });
        const { prs, loose } = R.landed(commits, pulls), was = new Map(land.rows.map(m => [m.pr, m.targets]));
        land.rows = [...prs, ...loose.map(c => ({ pr: c.repo + '@' + c.sha, repo: c.repo, number: null, sha: c.sha, at: c.at, title: c.subject, walk: '', summary: c.subject }))]
          .map(m => ({ ...m, targets: was.get(m.pr) })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        land.unread = unread;
        land.older = Math.max(all.length, found?.total_count || 0) - commits.length;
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
        await this.openRecentRow(row, this.recentPlans[r.key]);
        if (r.card && this._recentRepos) this._recentBuild();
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
        this.newsUndo = null;
        const keys = rows.flatMap(r => [this.pageReviewKey(r), ...(r.hkey && !this.newsReviewed[r.hkey] ? [r.hkey] : [])]);
        return this.newsAck(keys.map(key => ({ key })));
      },
      // Every row at once, with the keys this press adds kept for Undo.
      newsUndo: null,
      async pagesReviewAll() {
        const rows = this.pagesUnreviewed, was = this.newsReviewed;
        await this.pagesReview(rows);
        const added = Object.keys(this.newsReviewed).filter(k => !was[k] && rows.some(r => k === this.pageReviewKey(r) || k === r.hkey));
        this.newsUndo = added.length ? added : null;
      },
      async newsTakeBack() {
        const keys = this.newsUndo;
        if (!keys || !this._newsStore) return;
        this.newsBusy = true;
        try { this.newsReviewed = await this._newsStore.remove(keys); this.newsUndo = null; }
        catch (e) { this.newsError = 'Not taken back: ' + (e?.message || e); }
        finally { this.newsBusy = false; }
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
    };
  },
};
