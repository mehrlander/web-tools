// kits/fab-guide.js: the body of the sidebar's Render tab, the branch's guide and what surrounds it (window.FabGuide).
// The guide in the pull request's body and the walk through a branch's pull
// requests, the version on screen, the page's last change and its merged changes,
// the page's own account of itself (About), and its actions.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabGuide = {
  // The guide and the version belong to the repository and the ref; the page's
  // last change to the file as well.
  subjectChanged({ ref, path }) {
    if (ref) {
      this.ver = null; this.verLoaded = false; this.verError = '';
      // prBodyFor back to null (not ''), which is the "nothing rendered
      // yet" state rather than "rendered a PR-less ref".
      this.prBodyHtml = ''; this.prBodyFor = null; this.prTargets = [];
      // The PR walk is the ref's, so it goes with the ref.
      this.prHistory = []; this._prsFor = ''; this.guideIdx = 0;
    }
    if (ref || path) this.pageLast = null;
    // Both scans fall back to the hub repo when `repo` is empty, which is
    // right for a page whose repo could not be inferred and wrong for a
    // subject that HAS no repo: it would list web-tools' branches beside a
    // pasted CSV and invite rendering it at one.
    if (!this.open || this.subjectLocal) return;
    if (ref) this.loadVersion();
    // A ref change re-reads the guide; a swipe (same ref, one file along)
    // re-reads only the file's own last change. The branch scan re-runs
    // when the dropdown is next opened, not here.
    if (this.activeTab === 'render') {
      if (ref) this.loadGuide();
      else if (path) this.loadPageLast();
    }
  },
  seats: () => ({ guide: `
              <div x-init="_crumbD('d:render-body')" x-show="activeTab === 'render'" class="min-h-0 flex-1 flex flex-col">
                <div x-show="!path" class="text-sm text-base-content/50 italic px-3 py-6 text-center">
                  No page path detected on this URL.
                </div>
                <template x-if="path">
                  <div class="p-2 flex flex-col gap-2 min-h-0 flex-1">
                    <!-- THE GUIDE: the branch's own account of itself, which is
                         its guide PR body. The list that used to fill this space
                         answered "what other refs exist", a question worth one
                         bar and a dropdown, not a whole tab. This answers "what
                         is this branch, and what should I look at", which is the
                         question you actually have while standing in a preview.
                         The body is written to be that answer (see
                         docs/CONVERSATION.md), so the fab is reading a document
                         that already exists rather than inventing a report.
                         The links inside it are re-aimed on the way in: a blob
                         link to a page becomes a toss of that page at this ref,
                         a blob link to markdown or data becomes a data-view
                         read. So the guide stops being a list of addresses to
                         copy and becomes the thing it describes, one tap deep. -->
                    <div x-init="_crumbD('d:rb-guide')" class="min-h-0 flex-1 flex flex-col">
                      <!-- THE PR CARD'S HEAD (owner, 2026-12-08: "structure it a
                           little more intentionally, confidently, as the PR
                           info for this branch that has been designated"). A
                           BRANCH VIEW label with the frisbee, then the PR's
                           number and state badge, then its title (below, in
                           the body). Off the default branch only: the default
                           branch is what branch views are measured against,
                           so it keeps the plain standing report. -->
                      <div class="flex items-center justify-between gap-2 mb-1 shrink-0" data-branch-view-head>
                        <div x-show="branchViewLabel" class="flex items-center gap-1.5 min-w-0" data-branch-view-label>
                          <span aria-hidden="true" class="text-lg leading-none">🥏</span>
                          <span class="text-[12px] font-bold uppercase tracking-widest text-base-content/70">Branch view</span>
                          <i x-show="branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                        </div>
                        <i x-show="!branchViewLabel && branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                        <!-- The PR walk. A branch outlives its PR here: a merge
                             ends the PR, the next push opens another, and the
                             merged one's body is often the better account of
                             what the branch did. So the arrows step through
                             every PR the branch has had, newest first, and the
                             pair only appears when there is more than one. -->
                        <template x-if="guideCount > 1">
                          <div class="ml-auto flex items-center gap-0.5 shrink-0">
                            <button @click="stepGuide(1)" :disabled="guideIdx >= guideCount - 1"
                                    class="px-0.5 opacity-50 hover:opacity-100 disabled:opacity-20 transition-opacity"
                                    data-title-tip="Older PR for this branch" aria-label="Older PR">
                              <i class="ph ph-caret-left text-sm"></i>
                            </button>
                            <span class="text-[11px] font-mono opacity-50 tabular-nums"
                                  x-text="(guideIdx + 1) + '/' + guideCount"></span>
                            <button @click="stepGuide(-1)" :disabled="guideIdx <= 0"
                                    class="px-0.5 opacity-50 hover:opacity-100 disabled:opacity-20 transition-opacity"
                                    data-title-tip="Newer PR for this branch" aria-label="Newer PR">
                              <i class="ph ph-caret-right text-sm"></i>
                            </button>
                          </div>
                        </template>
                      </div>

                      <div x-show="guideBusy" class="flex justify-center py-3 shrink-0">
                        <span class="loading loading-dots loading-md opacity-50"></span>
                      </div>

                      <div x-show="!guideBusy" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                        <template x-if="guidePr">
                          <div class="flex flex-col gap-2">
                            <div class="flex items-center gap-2 min-w-0" data-branch-view-pr>
                              <a :href="prUrl(guidePr.number)" target="_blank" rel="noopener"
                                 class="font-mono text-sm font-semibold link link-hover" x-text="'PR #' + guidePr.number"></a>
                              <span class="badge badge-sm badge-soft" :class="guideState.cls" x-text="guideState.label"></span>
                            </div>
                            <h3 class="text-base font-semibold leading-snug" x-text="guidePr.title"></h3>

                            <!-- What the body points at, lifted out of it. The
                                 prose still carries every link in place; this
                                 strip is the same set with the prose removed,
                                 for the reader who came to look rather than to
                                 read. Renderable targets only: a chip promising
                                 a render has to deliver one. -->
                            <div x-show="prTargets.length" class="flex flex-wrap gap-1">
                              <template x-for="t in prTargets" :key="t.url">
                                <a :href="t.url" @click.prevent="goTarget(t)" :data-title-tip="t.title"
                                   class="inline-flex items-center gap-1 max-w-full px-1.5 py-0.5 rounded border border-base-300 bg-base-200/60 hover:border-primary hover:text-primary transition-colors text-[12px] font-mono">
                                  <i class="ph shrink-0 text-sm" :class="t.icon"></i>
                                  <span class="truncate" x-text="t.label"></span>
                                </a>
                              </template>
                            </div>

                            <!-- Styled from kits/guide-render.js at drawer
                                 size, not from a class list here. The rules
                                 that decide whether a body is legible (list
                                 markers, link color, code, pre) are the same
                                 ones the branch page needs, and two copies of
                                 them is how one surface quietly loses its
                                 bullets. The kit carries the reason the
                                 typography plugin is not used.
                                 (No backticks in this comment: the template is
                                 a template literal and one would close it.) -->
                            <div x-show="prBodyHtml" x-html="prBodyHtml"
                                 @click="onGuideClick($event)"
                                 :class="guideBodyClass"></div>
                            <div x-show="!prBodyHtml && guidePr.body" class="text-[12px] opacity-50">Rendering…</div>
                            <div x-show="!guidePr.body" class="text-[12px] opacity-50 italic">This PR has an empty body.</div>
                          </div>
                        </template>

                        <!-- No PR, and still not blank. Two different nothings,
                             and conflating them would misreport: the default
                             branch is not missing a guide, it is the thing
                             guides are written against. Either way the STANDING
                             INFO below is shown, which is where the version chip
                             went: what commit this ref is at, which PR that code
                             came from, and how long ago. On the default branch
                             that is the only version question anyone has, and it
                             is the branch this pane is emptiest for. -->
                        <div x-show="!guidePr" class="flex flex-col gap-2 text-[13px]">
                          <!-- No prose. A ref with no PR says so in one chip; the
                               default branch says nothing, since the standing card
                               below is its whole answer. -->
                          <div x-show="(refLine || viewingRef) !== (defaultBranch || 'main')" class="text-[12px] opacity-50 italic"
                               x-text="'No pull request on ' + (refLine || viewingRef)"></div>
                          <!-- HISTORY, under a heading of its own (owner, 2026-11-02:
                               "is that part of the guide or is that below the
                               guide? I don't know what that represents"). Two
                               rows, each named for what it answers: the latest
                               pull request merged into this ref's history and
                               how many commits sit on it, and when this file
                               last changed. -->
                          <div x-show="ver" data-ref-history
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Branch history</div>
                          <div x-show="ver" class="flex flex-col gap-0.5 rounded border border-base-300/70 bg-base-200/40 px-2 py-1.5 text-[12px] min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph ph-git-merge opacity-50 shrink-0"></i>
                              <span class="shrink-0 opacity-60">Last merge</span>
                              <template x-if="ver && ver.pr">
                                <a :href="ver.prUrl" target="_blank" rel="noopener"
                                   class="link link-hover text-primary font-mono shrink-0"
                                   :data-title-tip="ver.prTitle || ('pull request #' + ver.pr)"
                                   x-text="'#' + ver.pr"></a>
                              </template>
                              <span x-show="ver && !ver.pr" class="opacity-50">none in the last 30 commits</span>
                              <span x-show="ver && ver.pr && ver.ago" class="opacity-40 truncate ml-auto" x-text="ver && ver.ago"></span>
                            </div>
                            <div class="pl-5 text-[11px] opacity-60">
                              <span x-text="ver && (ver.since > 0 ? ver.since + ' commit' + (ver.since === 1 ? '' : 's') + ' since, up to ' : 'up to ')"></span>
                              <a :href="ver && ver.tipUrl" target="_blank" rel="noopener"
                                 class="link link-hover font-mono" x-text="'@' + (ver && ver.sha)"></a>
                            </div>
                          </div>
                          <!-- THE PAGE ITSELF: when this file last moved on this
                               ref, which the row above cannot say. One commits read
                               filtered by path (loadPageLast). -->
                          <div x-show="pageLast" data-ref-page-history
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Page history</div>
                          <div x-show="pageLast" class="flex flex-col gap-0.5 rounded border border-base-300/70 bg-base-200/40 px-2 py-1.5 text-[12px] min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph ph-file-text opacity-50 shrink-0"></i>
                              <span class="shrink-0 opacity-60">This file last changed</span>
                              <a :href="pageLast && pageLast.url" target="_blank" rel="noopener"
                                 class="link link-hover font-mono shrink-0" x-text="'@' + (pageLast && pageLast.sha)"></a>
                              <span x-show="pageLast && pageLast.ago" class="opacity-40 shrink-0 ml-auto" x-text="pageLast && pageLast.ago"></span>
                            </div>
                            <div class="pl-5 truncate text-[11px] opacity-70"
                                 :data-title-tip="pageLast && pageLast.subject" x-text="pageLast && pageLast.subject"></div>
                          </div>
                          <!-- Other versions, once the dropdown's scan has run; the
                               caret in the ref bar is what runs it. -->
                          <button x-show="pageBranchesLoaded && otherVersions.length" @click="toggleRefMenu()"
                                  class="self-start inline-flex items-center gap-1.5 px-2 py-1 rounded border border-base-300 hover:border-primary hover:text-primary transition-colors text-[12px]">
                            <i class="ph ph-git-branch"></i>
                            <span x-text="otherVersions.length + (otherVersions.length === 1 ? ' branch carries' : ' branches carry') + ' another version'"></span>
                          </button>
                          <div x-show="verLoading" class="text-[12px] opacity-50">checking version…</div>
                          <div x-show="verError" class="text-[12px] text-error/70 break-all" x-text="verError"></div>

                          <div class="flex flex-wrap gap-1">
                            <!-- What it refreshes is the two history rows above, so
                                 it says so and does both. -->
                            <button @click="loadVersion(true); loadPageLast(); loadPageChanges(null, true)" aria-label="Refresh the branch and page history"
                                    class="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-base-300 hover:border-primary hover:text-primary transition-colors text-[12px]">
                              <i class="ph ph-arrows-clockwise"></i><span>Refresh history</span>
                            </button>
                          </div>
                        </div>
                        <div class="mt-2 flex flex-col gap-2">
                          <!-- PAGE CHANGES (inquiry page-changes-abbayb): the merged
                               pull requests that changed this page's or app
                               view's own files, under the guide or the history
                               rows, whichever the pane shows,
                               newest first, each with its guide's one sentence.
                               The row pins the page at that change's merge
                               commit, so the ref bar's pin row and its ✕ bring
                               the reader back; the walkthrough icon, where the
                               guide names a stored one (look=id), opens it at
                               that same commit, where every step was made.
                               Shared files (fab.js, say) are no page's own, so a
                               change to one is not listed here. loadPageChanges. -->
                          <div x-show="pageChanges.length || pageChangesBusy || pageChangesNote" data-page-changes
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Page changes</div>
                          <div x-show="pageChangesBusy &amp;&amp; !pageChanges.length" class="text-[12px] opacity-50">reading merged changes…</div>
                          <div x-show="pageChangesNote" class="text-[12px] opacity-50" x-text="pageChangesNote"></div>
                          <ul x-show="pageChanges.length" class="flex flex-col rounded border border-base-300/70 bg-base-200/40 divide-y divide-base-300/60 text-[12px] min-w-0">
                            <template x-for="c in pageChanges" :key="c.number">
                              <li class="flex items-start gap-1.5 px-2 py-1.5 min-w-0" data-page-change>
                                <button type="button" @click="goToRef(c.ref)" :disabled="viewingRef === c.sha"
                                        :aria-label="'Show this page at the merge of #' + c.number"
                                        class="flex min-w-0 flex-1 flex-col gap-0.5 text-left rounded -mx-1 px-1 hover:bg-base-content/10 disabled:cursor-default"
                                        :class="viewingRef === c.sha &amp;&amp; 'bg-warning/10'">
                                  <span class="flex items-center gap-1.5 min-w-0">
                                    <i class="ph ph-git-merge opacity-50 shrink-0"></i>
                                    <span class="font-mono shrink-0" x-text="'#' + c.number"></span>
                                    <span class="truncate opacity-60" x-text="c.title"></span>
                                    <span x-show="c.ago" class="shrink-0 opacity-40 ml-auto" x-text="c.ago"></span>
                                  </span>
                                  <span x-show="c.sentence" class="pl-5 text-[12px] leading-snug" x-text="c.sentence"></span>
                                </button>
                                <span class="flex shrink-0 items-center gap-0.5 pt-px">
                                  <a x-show="c.walk" :href="c.walk" data-page-change-walk
                                     aria-label="Walkthrough of this change" data-title-tip="Walkthrough of this change, at its merge"
                                     class="inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                                    <i class="ph ph-footprints text-[13px] text-primary"></i>
                                  </a>
                                  <a :href="prUrl(c.number)" target="_blank" rel="noopener"
                                     :aria-label="'Pull request #' + c.number" :data-title-tip="'Pull request #' + c.number"
                                     class="inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                                    <i class="ph ph-arrow-square-out text-[12px] opacity-50"></i>
                                  </a>
                                </span>
                              </li>
                            </template>
                          </ul>
                        </div>
                        <!-- ABOUT THIS PAGE, under the guide since 2026-12-13 (inquiry
                             fab-sidebar-state-y2oe6d, questions 4 and 5): what the page
                             says through its about declaration, or the components it
                             loads, then its notes. It was the first tab, About, until
                             Render became the first and default tab. openAbout runs
                             with loadGuide when the tab opens. -->
                        <div class="mt-3 border-t border-base-300/60 pt-2 space-y-3" data-fab-about data-fab-about-content>
                          <div class="text-[12px] uppercase tracking-wider opacity-50 font-semibold">About this page</div>
                        <!-- REFRESH: what refresh means for the page on screen, as its views
                             declared it (kits/view-declarations.js), each with when it last
                             ran, then the hard refresh. A scope of its own, so the FAB's
                             state carries none of it; the registry's event redraws it, and
                             a pointer over it re-reads the ages. No timer: an interval here
                             would hold every headless test of the FAB open. -->
                        <section data-fab-refresh data-at="fab-refresh" x-data="{ rs: [], tick: 0,
                            read() { const D = window.ViewDeclarations; this.rs = D ? D.refreshes().slice() : []; this.tick++; },
                            ago(r) { const t = window.ViewDeclarations?.lastAt(r) || 0; if (!t) return 'not run yet';
                              const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; } }"
                            x-init="read(); document.addEventListener('web-tools:views-declared', () => read())" @pointerenter="tick++">
                          <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold mb-1">Refresh</div>
                          <template x-for="(r, i) in rs" :key="r.label">
                            <div class="flex items-center gap-2 py-1">
                              <div class="grow min-w-0">
                                <div class="text-[13px]"><span x-text="r.label"></span><span x-show="(tick, r.label === window.ViewDeclarations?.defaultRefresh()?.label)" class="text-base-content/50"> · Ctrl or Cmd+R</span></div>
                                <div class="text-[12px] text-base-content/55" x-text="(tick, r.kind + ', ' + ago(r))"></div>
                              </div>
                              <button type="button" class="btn btn-ghost btn-xs max-sm:h-11 shrink-0" :disabled="!!r.busy"
                                      @click="window.ViewDeclarations.run(r)" :aria-label="r.label">
                                <i class="ph ph-arrows-clockwise text-base" :class="r.busy && 'animate-spin'" aria-hidden="true"></i>Run</button>
                            </div>
                          </template>
                          <p x-show="!rs.length" class="text-[12px] text-base-content/55 py-1">No refresh declared for this view; the browser's reload is the refresh.</p>
                          <div class="flex items-center gap-2 py-1">
                            <div class="grow min-w-0">
                              <div class="text-[13px]">Hard refresh</div>
                              <div class="text-[12px] text-base-content/55">Clear Cache Storage and reload past the browser cache</div>
                            </div>
                            <button type="button" class="btn btn-ghost btn-xs max-sm:h-11 shrink-0" @click="hardRefresh()" aria-label="Hard refresh">
                              <i class="ph ph-arrow-clockwise text-base" aria-hidden="true"></i>Reload</button>
                          </div>
                          <!-- DATA: the declared data model of the view on screen (inquiry
                               view-data-model-7zlexc; kits/view-declarations.js holds the
                               declarations and the reads). One row is, Built from, and what
                               the page fetched of it. Built only while the sidebar is open on
                               this tab (x-if), so a closed sidebar holds none of it. It sits
                               inside the Refresh scope to redraw on that scope's tick, which
                               the registry's event and a pointer over the section advance, so
                               it adds no listener and no timer. Its effect also reads the
                               shell's view and tab fields (seen), as the find pill's does (and
                               the program's name, since the Program view with none named
                               lists every program and has a model of its own), and
                               loads on the next tick, once the address is written; a tab a
                               view keeps to itself (Sessions) shows here once the pointer is
                               back over the section. A page
                               booted from a bundle holds no model: the first redraw asks the
                               registry to read dist/view-models.json, once, and the registry's
                               event redraws. A read that fails is not made again by a redraw:
                               the section says so and offers Try again, and a sidebar opened
                               anew (a fresh section) tries once more. The page's fetch records are plain arrays read
                               once per redraw, never bound. A source with no matching fetch
                               reads "no fetch recorded": a cache may have served it. -->
                          <template x-if="open && activeTab === 'render'">
                            <div data-fab-data data-at="fab-data" class="mt-3 border-t border-base-300/60 pt-2" x-data="{ id: null, at: '', tabs: [], pick: null, m: null, f: null, wait: false, fresh: true, failed: false,
                                load() { if (typeof location === 'undefined') return; const D = window.ViewDeclarations; const id = D ? D.currentId() : null;
                                  const q = new URLSearchParams(location.search), at = q.get('tab') || (id === 'program' && !q.get('program') ? 'all' : '');
                                  if (id !== this.id || at !== this.at) { this.id = id; this.at = at; this.pick = null; }
                                  this.name = (q.get('view') || id || '') + (at ? ' / ' + at : '');
                                  this.tabs = D ? D.model(id) : [];
                                  const fresh = this.fresh; this.fresh = false;
                                  if (D && !this.tabs.length && !D.modelsLoaded() && !this.wait && (fresh || !D.modelsFailed())) this.read(fresh);
                                  this.failed = !!D && !this.tabs.length && D.modelsFailed();
                                  const m = D ? D.modelFor(id, this.pick ?? at) : null;
                                  this.m = m; this.f = m ? D.fetched(m) : null; },
                                name: '',
                                read(retry) { const D = window.ViewDeclarations; this.wait = true; this.failed = false;
                                  D.loadModels(null, { retry }).then(() => { this.wait = false; this.failed = D.modelsFailed(); }); },
                                seen(a) { return a && [a.view, a.landingTab, a.mapTab, a.projectTab, a.listsTab, a.programTab, a.programName, a.waitingTab, a.docsTab, a.hereTab, a.stageTab]; },
                                none() { return this.wait ? 'Reading the declared models.' : this.failed ? 'The declared models could not be read.' : !this.tabs.length ? 'No data model declared for this view.' : (this.pick ?? this.at) ? 'No data model declared for this tab.' : 'This tab shows no rows.'; },
                                repo(s) { const i = s.source.indexOf(':'); return s.kind === 'file' && i > 0 ? s.source.slice(0, i) : ''; },
                                path(s) { const i = s.source.indexOf(':'); return s.kind === 'file' && i > 0 ? s.source.slice(i + 1) : s.source; },
                                icon(s) { return s.kind === 'endpoint' ? 'ph-plugs-connected' : s.kind === 'browser' ? 'ph-browser' : /[/*]$/.test(s.source) ? 'ph-folder' : 'ph-file'; },
                                kind(s) { return s.kind === 'endpoint' ? 'An endpoint' : s.kind === 'browser' ? 'Held in the browser' : 'A repository file'; },
                                got() { return this.f ? this.f.sources.filter(s => s.state === 'fetched').length : 0; },
                                asked() { return this.f ? this.f.sources.filter(s => s.state === 'fetched' || s.state === 'none').length : 0; } }"
                                x-effect="(tick, pick, seen(window.__app), $nextTick(() => load()))">
                              <div class="flex items-baseline gap-2 mb-1">
                                <span class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Data</span>
                                <span class="font-mono text-[12px] text-base-content/70 break-all" data-fab-data-view x-text="name"></span>
                              </div>
                              <p x-show="!m" class="text-[12px] text-base-content/55 py-1 flex items-center gap-2" data-fab-data-none>
                                <span x-text="none()"></span>
                                <button x-show="failed && !wait" type="button" class="btn btn-xs max-sm:h-11 font-normal" data-fab-data-retry @click="read(true)">Try again</button>
                              </p>
                              <div x-show="tabs.length > 1" class="flex gap-1 overflow-x-auto pb-1" data-fab-data-tabs>
                                <template x-for="t in tabs" :key="t.tab">
                                  <button type="button" class="btn btn-xs max-sm:h-11 shrink-0 font-normal" :class="m && t.tab === m.tab ? 'btn-neutral' : 'btn-ghost'"
                                          @click="pick = t.tab" x-text="t.label || t.tab || 'list'"></button>
                                </template>
                              </div>
                              <template x-if="m">
                                <div class="space-y-2">
                                  <div data-fab-data-row>
                                    <div class="text-[12px] text-base-content/55">One row is</div>
                                    <div class="text-[13px] leading-5" x-text="m.row"></div>
                                    <div x-show="m.key" class="text-[12px] text-base-content/55 flex items-baseline gap-1">
                                      <i class="ph ph-key" data-title-tip="What identifies a row" aria-label="What identifies a row"></i><span x-text="m.key"></span>
                                    </div>
                                  </div>
                                  <div data-fab-data-sources>
                                    <div class="text-[12px] text-base-content/55 flex items-center gap-2">
                                      <span>Built from</span>
                                      <span x-show="asked()" class="tabular-nums" data-fab-data-summary x-text="got() + ' of ' + asked() + ' fetched'"></span>
                                    </div>
                                    <template x-for="s in f.sources" :key="s.source">
                                      <div class="flex items-start gap-1.5 py-1 min-w-0" data-fab-data-source :data-role="s.role" :data-state="s.state">
                                        <i class="ph text-base shrink-0 mt-0.5 text-base-content/50" :class="icon(s)" :data-title-tip="kind(s)" :aria-label="kind(s)"></i>
                                        <div class="grow min-w-0">
                                          <div class="font-mono text-[13px] break-all" :class="s.role === 'base' && 'font-semibold'" x-text="path(s)"></div>
                                          <div class="text-[12px] text-base-content/55 flex flex-wrap gap-x-2">
                                            <span x-show="repo(s)" class="font-mono break-all" x-text="repo(s)"></span>
                                            <span x-show="s.role === 'base'">supplies the rows</span>
                                            <span x-show="s.role === 'joined'" x-text="'joined on ' + (s.on || 'the row key')"></span>
                                          </div>
                                        </div>
                                        <div class="shrink-0 max-w-[45%] text-right text-[12px] tabular-nums">
                                          <span x-show="s.state === 'fetched'" class="text-success inline-flex items-center gap-1">
                                            <i class="ph ph-check-circle" aria-hidden="true"></i><span>fetched</span></span>
                                          <span x-show="s.state === 'none'" class="text-base-content/50">no fetch recorded</span>
                                          <span x-show="s.state === 'untold'" class="text-base-content/50"
                                                data-title-tip="Its path is set at run time, so the fetch record cannot tell it from another file">path set at run time</span>
                                          <span x-show="s.state === 'browser'" class="text-base-content/50">in the browser</span>
                                          <div x-show="s.cache && s.state === 'none'" class="font-mono text-base-content/50 break-all" x-text="s.cache" data-title-tip="A browser store that can serve this source without a fetch"></div>
                                        </div>
                                      </div>
                                    </template>
                                  </div>
                                </div>
                              </template>
                            </div>
                          </template>
                        </section>
                        <template x-if="pageAbout">
                          <div class="space-y-3">
                            <div>
                              <div class="text-[15px] font-semibold" x-text="pageAbout.title"></div>
                              <!-- NO text-balance. CSS text-wrap:balance evens the line lengths
                                   by narrowing the measure. The description takes the
                                   drawer's full width, as a view's reading text does. -->
                              <p x-show="(pageAbout.lede || []).length" class="text-[14px] leading-6 text-base-content/80 mt-1" data-fab-about-lede>
                                <template x-for="(p, i) in (pageAbout.lede || [])" :key="i"><span><template x-if="!p.run"><span x-text="p.t"></span></template><template x-if="!!p.run"><button type="button" @click="aboutRun(p.run)" :data-title-tip="p.tip || null"
                                  class="underline decoration-dotted underline-offset-4 hover:text-primary" x-text="p.t"></button></template></span></template>
                              </p>
                            </div>
                            <template x-for="(n, i) in (pageAbout.notes || [])" :key="'n' + i">
                              <p class="text-[13px] leading-5 text-base-content/70" x-text="n"></p>
                            </template>
                            <div x-show="(pageAbout.sources || []).length" data-fab-about-sources>
                              <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold mb-1">Sources</div>
                              <template x-for="s in (pageAbout.sources || [])" :key="s.addr || s.path">
                                <div class="flex items-start gap-1.5 py-1">
                                  <div class="grow min-w-0">
                                    <button type="button" @click="aboutRun(s.open)" class="font-mono text-[13px] text-left break-all hover:text-primary" x-text="s.path"></button>
                                    <div class="text-[12px] text-base-content/55 flex flex-wrap gap-x-2">
                                      <span x-text="s.role"></span><span class="font-mono break-all" x-text="s.repo + ' · ' + s.ref"></span>
                                    </div>
                                    <p x-show="s.note" class="text-[12px] text-base-content/55" x-text="s.note"></p>
                                  </div>
                                  <a x-show="s.href" :href="s.href" target="_blank" rel="noopener" data-title-tip="Open on GitHub"
                                     class="btn btn-ghost btn-square btn-xs max-sm:h-11 max-sm:w-11 shrink-0 text-base-content/60" :aria-label="'Open ' + s.path + ' on GitHub'">
                                    <i class="ph ph-github-logo text-base" aria-hidden="true"></i></a>
                                </div>
                              </template>
                            </div>
                            <template x-for="(sec, i) in (pageAbout.sections || [])" :key="'s' + i">
                              <section>
                                <div class="text-[13px] text-base-content/70 flex items-baseline gap-2 mb-1">
                                  <span x-text="sec.label"></span><span class="badge badge-ghost badge-sm font-mono" x-text="sec.rows.length"></span>
                                </div>
                                <div class="space-y-2">
                                  <template x-for="r in sec.rows" :key="r.term">
                                    <div class="text-[13px]">
                                      <span class="font-mono font-semibold text-base-content/70" x-text="r.term"></span>
                                      <template x-for="t in (r.tags || [])" :key="t"><span class="badge badge-ghost badge-sm ml-1" x-text="t"></span></template>
                                      <div class="text-base-content/60" x-text="r.gloss"></div>
                                      <div x-show="(r.values || []).length" class="mt-0.5 pl-2 border-l border-base-300">
                                        <template x-for="v in (r.values || [])" :key="v.v"><div><span class="font-mono text-primary/80" x-text="v.v"></span><span x-show="v.gloss" class="text-base-content/50" x-text="' ' + v.gloss"></span></div></template>
                                      </div>
                                    </div>
                                  </template>
                                </div>
                              </section>
                            </template>
                            <div x-show="(pageAbout.links || []).length" class="flex flex-wrap gap-x-3">
                              <template x-for="l in (pageAbout.links || [])" :key="l.label">
                                <button type="button" @click="aboutRun(l.run)" class="text-[13px] text-primary hover:underline" x-text="l.label + ' ↗'"></button>
                              </template>
                            </div>
                            <button x-show="pageAbout.record" type="button" @click="aboutRun(pageAbout.record && pageAbout.record.run)"
                                    class="text-[13px] text-primary hover:underline" x-text="((pageAbout.record && pageAbout.record.label) || '') + ' ↗'"></button>
                          </div>
                        </template>
                        <template x-if="!pageAbout">
                          <div class="space-y-2">
                            <div x-show="aboutComponentGroups.length > 0"
                                 class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold"
                                 data-fab-about-components-head>Components loaded on this page</div>
                            <template x-for="g in aboutComponentGroups" :key="g.key">
                              <div class="text-[13px]">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                  <i class="ph text-sm shrink-0" :class="compKind(g).icon" :data-title-tip="compKind(g).tip" aria-hidden="true"></i>
                                  <span class="font-mono font-semibold text-base-content/70" x-text="g.name"></span>
                                  <span x-show="g.shell && viaToss" class="text-[11px] uppercase tracking-wide text-base-content/40">shell</span>
                                  <a x-show="compMapHref(g)" :href="compMapHref(g)" target="_blank" rel="noopener"
                                     @click="openCompInMap(g, $event)"
                                     class="ml-auto size-5 flex items-center justify-center rounded text-base-content/50 hover:text-primary hover:bg-base-200"
                                     data-title-tip="Open in Map > Components" aria-label="Open in Map > Components">
                                    <i class="ph ph-map-trifold text-xs" aria-hidden="true"></i>
                                  </a>
                                </div>
                                <p class="text-base-content/70 leading-5 mt-0.5" x-text="g.description"></p>
                              </div>
                            </template>
                            <p x-show="aboutComponentGroups.length === 0" class="text-[13px] text-base-content/50">No description declared.</p>
                          </div>
                        </template>
                        <div class="border-t border-base-300 pt-2" data-fab-note-list>
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-[13px] font-semibold text-base-content/70" x-text="noteLoaded ? notesList.length + (notesList.length === 1 ? ' note' : ' notes') : 'Notes'"></span>
                            <div class="flex items-center gap-1">
                              <button x-show="notesList.length" @click="noteCopyAll()" class="btn btn-ghost btn-xs gap-1" aria-label="Copy notes">
                                <i class="ph ph-copy"></i> Copy
                              </button>
                              <!-- The composer is the floor panel's Notes tab, so
                                   a note is written with the page in view; the notes
                                   already written stay here, beside what the page
                                   says about itself. -->
                              <button @click="openNotes()" class="btn btn-ghost btn-xs gap-1" data-fab-about-write aria-label="Write a note">
                                <i class="ph ph-chat-text"></i> Write
                              </button>
                            </div>
                          </div>
                          <span x-show="noteLoading" class="loading loading-dots loading-xs" aria-label="Loading notes"></span>
                          <template x-for="n in notesList" :key="n.id">
                            <div class="py-2 border-t border-base-200" :class="n.depth ? 'pl-3 border-l border-base-300' : ''">
                              <div class="text-[12px] text-base-content/50" :data-vote="n.vote || null"
                                   x-text="n.author + ' · ' + n.at.slice(0, 10) + (n.vote === 'up' ? ' · votes up' : n.vote === 'down' ? ' · votes down' : '')"></div>
                              <blockquote x-show="n.anchor && n.anchor.exact" class="border-l-2 border-base-300 pl-2 mt-1 text-sm italic text-base-content/60" x-text="n.anchor && n.anchor.exact"></blockquote>
                              <p class="text-sm leading-relaxed whitespace-pre-wrap break-words" x-text="n.text"></p>
                            </div>
                          </template>
                        </div>
                        </div>
                        </div>
                      </div>
                    </div>

                    <div x-show="frameError" class="text-[12px] text-error font-mono break-all shrink-0" x-text="frameError"></div>

                    <div x-init="_crumbD('d:rb-take')" class="contents"></div>
                    <!-- The take browser. A phone cannot expose the descriptions
                         that used to live only in title attributes, so a row of
                         terse buttons asked the reader to act before they knew
                         what each output contained. One house-deck door now
                         turns those outputs into full cards: swipe to compare,
                         then use the one explicit verb on the card. The page's
                         own actions follow as a plain row; the region takes are
                         Peek's verbs on the picked element. -->
                    <div class="border-t border-base-300/60 pt-2 pb-2 flex flex-col gap-1.5 shrink-0">
                      <div class="flex items-baseline gap-1.5 px-0.5">
                        <span class="text-[12px] uppercase tracking-wider opacity-40 font-semibold shrink-0">Take</span>
                        <span class="text-[12px] font-mono opacity-70 truncate" :data-title-tip="takeDetail" x-text="takeSubject"></span>
                        <span x-show="outBusy" class="loading loading-spinner loading-xs ml-auto shrink-0"></span>
                      </div>
                      <button @click="openTakeDeck()" data-fab-take-browser
                              :disabled="outBusy || !takeDeckItems.length"
                              class="btn btn-sm w-full justify-start gap-2 border-base-300 bg-base-100 shadow-none">
                        <i class="ph ph-cards-three text-lg text-primary"></i>
                        <span class="font-semibold">Browse outputs</span>
                        <span class="ml-auto font-mono text-[11px] opacity-50"
                              x-text="takeDeckItems.length"></span>
                        <i class="ph ph-caret-right text-xs opacity-40"></i>
                      </button>
                      <div x-show="pageActionRow.length" class="flex flex-wrap items-center gap-1" data-fab-page-actions>
                        <span class="text-[12px] uppercase tracking-wider opacity-40 font-semibold shrink-0 px-0.5 mr-0.5">Page</span>
                        <template x-for="a in pageActionRow" :key="a.key">
                          <button @click="runAction(a)" :data-title-tip="a.desc"
                                  :class="outBusy &amp;&amp; 'pointer-events-none opacity-60'"
                                  class="btn btn-xs btn-ghost bg-base-200 hover:bg-base-300 gap-1 font-normal px-1.5 max-w-full">
                            <i class="ph shrink-0 text-sm opacity-60" :class="a.icon"></i>
                            <span class="truncate" x-text="a.label"></span>
                            <i x-show="viaToss &amp;&amp; a.side === 'shell'"
                               class="ph ph-browsers shrink-0 text-xs opacity-40"></i>
                          </button>
                        </template>
                      </div>
                    </div>
                      <div x-show="outMsg" class="text-[12px] text-success font-mono break-all" x-text="outMsg"></div>
                      <div x-show="outError" class="text-[12px] text-error font-mono break-all" x-text="outError"></div>
                    </div>
                  </template>
                </div>` }),
  members() {
    return {
      ver: null, verLoading: false, verError: '', verLoaded: false,
      prBodyHtml: '', prBodyFor: null, prTargets: [], prTargetsByAddr: {},
      // Every PR ever opened for the shown branch, and which one the arrows are
      // parked on. _prsFor records the branch the list belongs to, so a ref
      // switch invalidates it without a watcher.
      prHistory: [], _prsFor: '', _prsBusy: false, guideIdx: 0,
      pageLast: null,   // { sha, url, subject, ago }: the last commit touching this file on this ref
      // The page's merged changes (loadPageChanges): rows, the read in flight,
      // a one-line reason the list is empty, and the repo|path it was read for.
      pageChanges: [], pageChangesBusy: false, pageChangesNote: '', _changesFor: '',

      // Run a page action. If its run() resolves to a string, flash it as
      // feedback (e.g. "Copied"); errors surface the same way.
      //
      // A subject-side action's closure belongs to the frame's window, and
      // calling it from a click in this drawer leaves that document unfocused.
      // Measured: that alone rejects a clipboard write with NotAllowedError,
      // "Document is not focused" — activation propagates to a same-origin
      // child frame, focus does not. So focus the frame before invoking. That
      // one line covers every action that copies, including the io.copy ones,
      // whose document.hasFocus() branch is the same fault seen from the other
      // side; no page has to know it is being run from outside.
      //
      // Navigation cannot be fixed that way, because `location.href = ...`
      // inside the frame moves the FRAME, which is the opposite of what an
      // action like the app's bust-out means. An action that navigates
      // returns { nav } instead of doing it, and the FAB performs it here,
      // where the address bar is.
      async runAction(a) {
        this.outError = ''; this.outMsg = '';
        const subject = a.side === 'subject';
        try {
          if (subject) { try { window.__tossFrame?.contentWindow?.focus(); } catch (err) {} }
          const m = await a.run();
          if (m && typeof m === 'object' && m.nav) { location.href = m.nav; return; }
          const msg = typeof m === 'string' ? m : (m && typeof m === 'object' ? m.msg : '');
          if (msg) {
            this.outMsg = msg;
            setTimeout(() => { if (this.outMsg === msg) this.outMsg = ''; }, 1400);
          }
        } catch (e) {
          // The throw crossed a window boundary, so it is the SUBJECT's failure,
          // not the drawer's, and the reader cannot see which window it came
          // from. Say so. (`e instanceof Error` is false across realms; reading
          // `.message` still works, which is why nothing here tests the type.)
          const msg = (e && e.message) || String(e);
          this.outError = subject ? 'In ' + (a.from || 'the subject') + ': ' + msg : msg;
          setTimeout(() => { this.outError = ''; }, 2500);
        } finally {
          // Hand focus back, so the drawer the reader is still looking at keeps
          // the keyboard.
          if (subject) { try { window.focus(); } catch (err) {} }
        }
      },
      // Page-contributed buttons, flattened across every component that exposes
      // an `actions` array. An action may name the take group it belongs in
      // (`group: 'Copy'`), which is how toss-render files "Copy toss link" with
      // the other clipboard outputs instead of standing apart; anything that
      // does not declare one lands under "Page".
      // Carry the contributing component through, so a take row can say where an
      // action came from, and which SIDE it came from: inside a toss the drawer
      // carries the subject's actions and this renderer's at once, and the two
      // can offer the same bare label ("Link" from both). `from` names the
      // component, `side` names the window it lives in, which is also what
      // runAction needs to invoke it correctly.
      get pageActions() {
        return this.groups.flatMap(g => (g.actions || []).map(a =>
          ({ ...a, from: g.name, side: g.shell ? 'shell' : 'subject' })));
      },

      // A row of the About tab acts in the page (opens a file, switches a tab),
      // so the drawer steps out of the way first.
      aboutRun(fn) {
        if (typeof fn !== 'function') return;
        this.outError = '';
        this.close();
        try {
          const r = fn();
          if (r && typeof r.catch === 'function') r.catch(e => { this._reportInDrawer((e && e.message) || String(e)); });
        } catch (e) { this._reportInDrawer((e && e.message) || String(e)); }
      },

      // Where a contributed action came from, in the reader's terms. Outside a
      // toss there is one page and the plain wording holds. Inside one, "this
      // page" is the ambiguous phrase the old text used, so name which is which.
      actionOrigin(a) {
        const who = a.from || 'unknown';
        if (!this.viaToss) return 'Contributed by this page (' + who + '), not by the toolbar.';
        return a.side === 'subject'
          ? 'Contributed by the page you are viewing (' + who + '), not by the toolbar.'
          : 'Contributed by this renderer (' + who + '), not by the page you are viewing.';
      },

      // "What am I looking at?" Reads recent commits for the booted ref and
      // tells the story up to that tip: the latest PR merge that precedes it
      // (the version), plus any commits sitting on top of that merge. On main
      // those extra commits are direct pushes; on a branch they're its own
      // unmerged commits. The PR number comes from the merge commit subject
      // (Merge pull request #N) and its title from the body, so nothing needs
      // hand-stamping. Lazy: fires on first drawer open, refreshable.
      async loadVersion(force) {
        if (force) this.verLoaded = false;
        if (this.verLoaded || this.verLoading) return;
        if (!window.GH) { this.verError = 'window.GH not available on this page'; return; }
        this.verError = '';
        this.verLoading = true;
        const repo = this.repo || 'mehrlander/web-tools';
        // Prefer the ref gh-api.js actually booted from (set on a ?use= page),
        // since that's the code running; fall back to the page's own ref. In a
        // toss, __bundleRef pins the SHELL's lib chain, not the subject — the
        // adopted ref is the one the viewer is looking at, so use it directly.
        const ref = this.viaToss ? (this.ref || 'main') : (window.__bundleRef || this.ref || 'main');
        const token = this._savedToken();
        try {
          const gh = new window.GH({ repo, ref, token });
          // quiet: a background version check must never hijack the page with
          // the token-entry prompt on a 401/403 — we surface verError instead.
          const list = await gh.req('commits?sha=' + encodeURIComponent(ref) + '&per_page=30', { quiet: true });
          const tip = list[0];
          let mergeIdx = -1, pr = null;
          for (let i = 0; i < list.length; i++) {
            const m = list[i].commit.message.split('\n')[0].match(/^Merge pull request #(\d+)/);
            if (m) { mergeIdx = i; pr = m[1]; break; }
          }
          const merge = mergeIdx >= 0 ? list[mergeIdx] : null;
          let prTitle = '';
          if (merge) {
            const lines = merge.commit.message.split('\n').map(l => l.trim()).filter(Boolean);
            if (lines.length > 1) prTitle = lines[lines.length - 1].slice(0, 80);
          }
          const dated = merge || tip;
          this.ver = {
            ref,
            sha: tip ? tip.sha.slice(0, 7) : '',
            tipUrl: tip ? tip.html_url : '',
            pr,
            prTitle,
            prUrl: pr ? window.RepoAddress.github.pull(repo, pr) : '',
            since: mergeIdx >= 0 ? mergeIdx : list.length,
            ago: dated ? this._ago(dated.commit.committer.date) : ''
          };
          this.verLoaded = true;
        } catch (e) {
          this.verError = 'Version: ' + ((e && e.message) || String(e));
        }
        this.verLoading = false;
      },

      // ── The guide, and the PRs it can walk ──────────────────────────────

      // The PR the scan found, which is the OPEN one for the ref on display.
      // It is the starting point rather than the whole story: a branch in this
      // estate routinely carries several PRs over its life, since a merge ends a
      // PR but not the branch, and the next push opens a new one.
      // A pin's PRs are its line's, which is the key loadBranchPrs files them
      // under too.
      get currentPr() {
        const ref = this.refLine || this.viewingRef;
        const row = this.pageBranches.find(b => b.name === ref);
        return (row && row.pr) || null;
      },

      // What the arrows walk: every PR ever opened for this branch, newest
      // first, with the open one first when the fuller list has not loaded yet.
      get branchPrs() {
        const all = this._prsFor === (this.refLine || this.viewingRef) ? this.prHistory : [];
        if (all.length) return all;
        return this.currentPr ? [this.currentPr] : [];
      },
      get guidePr() { return this.branchPrs[this.guideIdx] || this.branchPrs[0] || null; },
      get guideCount() { return this.branchPrs.length; },
      // The PR card's state badge: GitHub's four states, daisyUI's colors.
      get guideState() {
        const p = this.guidePr || {};
        if (p.state === 'merged') return { label: 'Merged', cls: 'badge-secondary' };
        if (p.state === 'closed') return { label: 'Closed', cls: 'badge-error' };
        if (p.draft) return { label: 'Draft', cls: 'badge-neutral' };
        return { label: 'Open', cls: 'badge-success' };
      },
      // BRANCH VIEW heads the guide off the default branch, PR or not.
      get branchViewLabel() {
        const r = this.refLine || this.viewingRef;
        return !!r && r !== (this.defaultBranch || 'main');
      },
      stepGuide(n) {
        const next = this.guideIdx + n;
        if (next < 0 || next >= this.guideCount) return;
        this.guideIdx = next;
        this.renderPrBody();
      },

      // ── The guide, on open ──────────────────────────────────────────────
      // Three cheap reads, at once, none waiting on the branch scan: the repo's
      // facts (default branch, whether it serves Pages), every PR this ref has
      // had, and the last commit that touched this file on this ref. The scan
      // behind the ref bar (branchesForPath over 500-odd heads, then a compare
      // per row and a session walk) is the dropdown's and runs when it opens.
      // Until 2026-09-02 the guide waited on all of that: two loading marks and
      // several seconds ahead of a body that needed one REST call.
      loadGuide() {
        if (this.subjectLocal || !window.GH) return;
        const gh = this._guideGh();
        this.loadRepoFacts(gh);
        this.loadBranchPrs();
        this.loadPageLast(gh);
        this.loadPageChanges(gh);
      },
      _guideGh() {
        const token = this._savedToken();
        return new window.GH({ repo: this.repo || 'mehrlander/web-tools', token });
      },
      async loadRepoFacts(gh) {
        if (!this.repo) return;
        try {
          const r = await this._scanRead('repo|' + this.repo, () => gh.req('/repos/' + this.repo, { quiet: true }));
          if (r && r.default_branch) this.defaultBranch = r.default_branch;
          this.subjectPages = !!(r && r.has_pages);
        } catch (e) { /* unknown stays unknown */ }
      },
      async loadPageLast(gh) {
        const repo = this.repo || 'mehrlander/web-tools', ref = this.viewingRef, path = this.path;
        if (!path || !window.GH) { this.pageLast = null; return; }
        gh = gh || this._guideGh();
        try {
          const list = await this._scanRead('last|' + repo + '|' + ref + '|' + path, () => gh.req(
            'commits?path=' + encodeURIComponent(path) + '&sha=' + encodeURIComponent(ref) + '&per_page=1', { quiet: true }));
          if (this.viewingRef !== ref || this.path !== path) return;   // moved on meanwhile
          const c = (list || [])[0];
          this.pageLast = c ? {
            sha: String(c.sha || '').slice(0, 7), url: c.html_url || '',
            subject: String(c.commit?.message || '').split('\n')[0].slice(0, 100),
            ago: this._ago(c.commit?.committer?.date || c.commit?.author?.date || ''),
          } : null;
        } catch (e) { this.pageLast = null; }
      },
      // THE PAGE'S CHANGE LIST (inquiry page-changes-abbayb, questions 2 to 4).
      // Its own files come from kits/page-reach.js over the default branch's
      // registries; their recent commits there, each mapped to the merged pull
      // request that carried it (commits/<sha>/pulls), give the entries. A
      // page file or an app view, in web-tools, whose registries PageReach reads, and
      // only with a token: one read is about twenty calls, against an
      // anonymous limit of sixty an hour shared by the whole browser. Reads go
      // through _scanRead, so a reopen inside a minute asks nothing again.
      async loadPageChanges(gh, force) {
        const repo = this.repo || 'mehrlander/web-tools', path = this.path, base = this.defaultBranch || 'main';
        const view = this._changesView(), key = repo + '|' + path + '|' + view;
        if (!force && (this._changesFor === key || this.pageChangesBusy)) return;
        this._changesFor = key; this.pageChanges = []; this.pageChangesNote = '';
        const page = /^pages\/[^?#]+\.html$/.test(path);
        if (!path || this.subjectLocal || !window.GH || repo !== 'mehrlander/web-tools' || !(page || view)) return;
        if (!this.hasToken) { this.pageChangesNote = 'Save a GitHub token to list this page\'s merged changes.'; return; }
        this.pageChangesBusy = true;
        try {
          if (!window.PageReach && !await this._selfLoad('kits/page-reach.js', () => !!window.PageReach)) throw new Error('kits/page-reach.js did not load');
          const R = window.PageReach, q = { quiet: true };
          const hub = new window.GH({ repo, ref: base, token: this._savedToken() });
          gh = gh || this._guideGh();
          const [comp, kits] = await Promise.all(['docs/components.csv', 'docs/kits.csv']
            .map(f => this._scanRead('reg|' + repo + '|' + base + '|' + f, () => hub.get(f))));
          const target = page ? 'web-tools:' + path : R.target('web-tools:view/' + view);
          const files = R.ownFiles(R.index(R.csv(comp.text), R.csv(kits.text)), target).slice(0, 8);
          const lists = await Promise.all(files.map(f => this._scanRead('chg|' + repo + '|' + base + '|' + f, () => gh.req(
            'commits?path=' + encodeURIComponent(f) + '&sha=' + encodeURIComponent(base) + '&per_page=8', q)).catch(() => [])));
          const seen = new Set(), when = c => String(c.commit?.committer?.date || '');
          const commits = lists.flat().filter(c => c && c.sha && !seen.has(c.sha) && seen.add(c.sha))
            .sort((a, b) => when(b).localeCompare(when(a))).slice(0, 10);
          const prs = new Map();
          let next = 0;
          const worker = async () => {
            while (next < commits.length) {
              const c = commits[next++];
              try {
                const list = await this._scanRead('cpr|' + repo + '|' + c.sha, () => gh.req('commits/' + c.sha + '/pulls', q));
                for (const p of list || []) if (p && p.merged_at && p.base?.ref === base && !prs.has(p.number)) prs.set(p.number, p);
              } catch (e) { if (e?.status === 401 || e?.status === 403) throw e; }
            }
          };
          await Promise.all([0, 1, 2, 3].map(worker));
          if (this._changesFor !== key) return;
          const site = 'https://mehrlander.github.io/web-tools/';
          this.pageChanges = [...prs.values()].sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, 8).map(p => {
            const g = R.guideEntry(p.body), sha = String(p.merge_commit_sha || '').slice(0, 12);
            return {
              number: p.number, title: p.title || '', sentence: g.sentence, sha, ref: sha ? base + '@' + sha : '',
              ago: this._ago(p.merged_at),
              walk: g.look && sha ? site + 'pages/toss-render.html?top&gh=' + repo + '@' + base + '@' + sha + ':' + path
                + (page ? '' : '&view=' + encodeURIComponent(view)) + '#look=' + encodeURIComponent(g.look) : '',
            };
          }).filter(c => c.ref);
          if (!this.pageChanges.length) this.pageChangesNote = 'No merged pull request in the recent commits of this ' + (page ? 'page' : 'view') + '\'s own files.';
        } catch (e) {
          if (this._changesFor === key) { this.pageChangesNote = e?.message || String(e); this._changesFor = ''; }
        } finally {
          this.pageChangesBusy = false;
        }
      },
      // The app view on screen, for the change list: the app's ?view= read
      // from the window showing it (the subject frame inside a toss). '' on
      // a page, and on the app with no view named.
      _changesView() {
        if (this.path !== 'app/index.html') return '';
        try { return new URLSearchParams(this._subjectWin().location.search).get('view') || ''; } catch (e) { return ''; }
      },
      // The guide's own loading mark: only while the PR read is out and there
      // is nothing at all to show, never while the branch scan runs.
      get guideBusy() { return this._prsBusy && !this.branchPrs.length; },
      // The dropdown's rows that hold a different version of this file, for
      // the one line the standing card says about them once the scan has run.
      get otherVersions() {
        return this.visibleBranches.filter(b => b.name !== this.viewingRef
          && b.status !== 'same' && b.status !== 'missing' && b.status !== 'baseline');
      },

      // Every PR whose head is this branch, open or not. One REST call, made
      // when the guide pane is shown for a branch, because the scan's single
      // open-PR list cannot answer it: a merged PR is gone from that list while
      // its body is often the better account of what the branch did.
      async loadBranchPrs() {
        // A pinned commit's PRs are its branch's: searched by the commit ID
        // the guide said "no pull request" for a commit on a branch with one.
        const ref = this.refLine || this.viewingRef;
        if (this._prsFor === ref || this._prsBusy) return;
        this._prsBusy = true;
        try {
          const token = this._savedToken();
          const gh = new window.GH({ repo: this.repo, token });
          // Through kits/branch-brief.js where the page has it, because that is
          // the SAME CALL behind a sixty-second read-through cache, and on a
          // page running the branch deck the deck has already made it: the
          // drawer joins the cached read instead of issuing a second identical
          // one. Where the kit is absent (a plain page with only the fab) this
          // falls back to the bare call it always made. Not a saving in
          // latency alone; it is one fewer entry against the rate limit per
          // branch looked at.
          const list = window.BranchBrief?.readGuide
            ? (await window.BranchBrief.readGuide(gh, { repo: this.repo, branch: ref })).pulls
            : await gh.req('pulls?state=all&head='
                + encodeURIComponent((this.repo || '').split('/')[0] + ':' + ref)
                + '&per_page=20', { quiet: true });
          const rows = (list || []).map(p => ({
            number: p.number, title: p.title || '', body: p.body || '',
            draft: !!p.draft, state: p.merged_at ? 'merged' : p.state,
            updatedAt: p.updated_at || '',
          })).sort((a, b) => b.number - a.number);
          this.prHistory = rows;
          this._prsFor = ref;
          this.guideIdx = 0;
          if (rows.length) this.renderPrBody();
        } catch (e) { /* the scan's open PR is still the fallback */ }
        this._prsBusy = false;
      },
      get guideBodyClass() { return window.GuideRender?.bodyClass('drawer') || 'text-[13px]'; },

      // The guide body, rendered once per PR through the shared kit. The
      // drawer supplies only what it alone knows: the branch list that
      // disambiguates a slashed ref, and the ref on display, which breaks the
      // chip strip's dedupe tie in favor of the version being looked at.
      // `quiet` re-renders the body already on screen (the branch scan landed
      // and knownRefs grew) and swaps it in only when the output differs, so a
      // reader mid-scroll is not reset for a render that changed nothing.
      async renderPrBody(quiet) {
        const pr = this.guidePr;
        const key = pr ? String(pr.number) : '';
        if (quiet) { if (this.prBodyFor !== key || !pr || !pr.body) return; }
        else {
          if (this.prBodyFor === key) return;
          this.prBodyFor = key;
          this.prBodyHtml = ''; this.prTargets = [];
          if (!pr || !pr.body) return;
        }
        try {
          if (!await this._needGuideKit()) return;
          await this._needMarked();
        } catch (e) { if (!quiet) this.prBodyHtml = ''; return; }
        if (this.prBodyFor !== key) return;     // a switch landed while loading
        const out = window.GuideRender.render(pr.body, {
          knownRefs: this.knownRefs, preferRef: this.viewingRef,
        });
        if (quiet && out.html === this.prBodyHtml) return;
        this.prTargets = out.targets;
        this.prTargetsByAddr = out.byAddr;
        this.prBodyHtml = out.html;
      },

      // The prose is x-html, so its links carry no Alpine bindings; one
      // delegated handler on the container does the interception instead. Only
      // a link renderPrBody recognized is claimed (it stamped the address);
      // everything else keeps the browser's own behavior.
      onGuideClick(e) {
        const a = e.target && e.target.closest && e.target.closest('a[data-render-addr]');
        if (!a) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;  // let a deliberate new tab through
        const t = this.prTargetsByAddr[a.getAttribute('data-render-addr')];
        if (!t) return;
        e.preventDefault();
        this.goTarget(t);
      },

      // The Render tab's open: the guide, and About's content under it.
      openRender() {
        this.openAbout();
        return this.loadGuide();
      },
      openAbout() {
        this.detect();
        this.loadCompIndex();
        this.noteSync();
        this.loadNoteItems();
      },
    };
  },
};
