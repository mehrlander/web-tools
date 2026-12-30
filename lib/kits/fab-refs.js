// kits/fab-refs.js: the head of the sidebar's Render tab, the repository, branch, commit and file a view is rendered at (window.FabRefs).
// The ref bar and its menus, the compare bar, the width bar and the file picker,
// with the moves that render the view at another of each. The floor panel's Page
// tab reads its branches here too.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabRefs = {
  joined() {
    // A width the shell booted with (?w=) is already applied to the frame,
    // so the bar reads it rather than re-asserting it.
    this.frameWidth = window.__tossWidthNow || 0;
  },
  // The branch scan is a file's, and the menus and the comparison a view's.
  subjectChanged({ repo, ref, path }) {
    this.refMenu = false; this.commitMenu = false;
    this.compareMenu = false;
    if (repo) { this._div = {}; this.subjectPages = null; }
    if (ref || path) {
      this.pageBranches = []; this.pageBranchesLoaded = false; this.scanNote = this.pullsNote = '';
      this.docCopies = null; this.showUnsanctioned = false;
    }
  },
  seats: () => ({ refs: `
              <!-- Repository, branch, pinned commit and file, in address order. -->
              <div x-init="_crumbD('d:render-head')" x-show="activeTab === 'render'" class="shrink-0">
              <!-- THE REF BAR: which ref this view is rendered at, and the way to
                   another one. It replaces two things that used to be separate and
                   were both worse for it.
                   It replaces the escape BANNER, which was warning-tinted, said
                   "Previewing <ref>", and did nothing when tapped. A bar naming
                   the current selection is exactly the shape of a picker, so not
                   being one read as a dead control; its branch name is one now,
                   and it is present at the default branch too, where the banner was hidden
                   and the question "what am I looking at" went unanswered.
                   It replaces the branch LIST that filled the tab below, whose
                   rows selected a ref and then waited for a ✓ on the row to
                   confirm. Two taps is the shape of a dangerous operation, and
                   this one navigates a preview: the cost of a wrong tap is the
                   back button. One tap goes. What the list was occupying, the
                   whole body of the tab, is now the branch's guide (below). -->
              <!-- The repository opens the broad browser; the file row below
                   stays within the displayed revision. -->
              <div class="relative shrink-0 border-b border-base-300 bg-base-100 px-2.5 py-1.5 z-30"
                   @click.outside="ghMenu = false" data-render-identity>
                <div class="flex items-center gap-1.5">
                  <button type="button" @click.stop="subjectLocal || toggleRepoPicker()" data-render-repo-toggle
                          :disabled="subjectLocal || !repo" :aria-expanded="repoPickerOpen"
                          :aria-label="repo ? 'Browse repositories, starting with ' + repo : subjectLabel"
                          class="group/id flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          :class="subjectLocal && 'cursor-default'">
                    <span class="min-w-0 flex-1 truncate font-mono text-sm font-bold group-hover/id:text-primary transition-colors"
                          x-text="repo || subjectLabel || 'Source unknown'"></span>
                    <i x-show="!subjectLocal" class="ph shrink-0 text-xs opacity-40"
                       :class="repoPickerOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                  </button>
                    <button x-show="repo" x-ref="ghMenuBtn" @click="toggleGhMenu()"
                            :data-title-tip="'GitHub links for ' + repo + ' at ' + viewingRef"
                            aria-label="GitHub links"
                            class="mt-0.5 shrink-0 flex items-center gap-0.5 opacity-40 hover:opacity-90 transition-opacity">
                      <i class="ph ph-github-logo text-base"></i>
                      <i class="ph text-[10px]" :class="ghMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                    </button>
                </div>
                <div x-show="subjectLocal" class="font-mono text-[12px] text-base-content/60">not in a repo</div>
                <!-- Host refs wrap the nested component so the FAB owns the ref.
                     Keyed mounts discard a tree when the repository or ref changes. -->
                <div x-ref="repoPicker" @path-pick="renderRepoPicked($event.detail)">
                  <template x-for="pickerKey in (pickerReady &amp;&amp; repo &amp;&amp; !subjectLocal ? [repo + '@' + viewingRef] : [])" :key="pickerKey">
                    <div x-data="pathPicker({ trigger: false, dense: true, gh: () => self.pickerGh(), roots: () => self.pickerRoots(), startRepo: () => self.repo })"></div>
                  </template>
                </div>
                  <div x-show="ghMenu" x-cloak x-menu.end="$refs.ghMenuBtn"
                       class="fixed z-30 w-60 max-h-[60vh] overflow-y-auto overscroll-contain rounded-box border border-base-300 bg-base-100 shadow-xl py-1">
                    <div class="px-3 pb-1 text-[11px] font-mono uppercase tracking-wider text-base-content/40 truncate"
                         x-text="'at ' + viewingRef"></div>
                    <template x-for="r in ghRows" :key="r.key">
                      <a :href="r.url" target="_blank" rel="noopener" @click="ghMenu = false"
                         class="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-base-200 transition-colors">
                        <i class="ph shrink-0 opacity-60" :class="r.icon"></i>
                        <span class="truncate" x-text="r.label"></span>
                      </a>
                    </template>
                  </div>
              </div>

              <div x-show="!subjectLocal" class="relative shrink-0 border-b text-[13px] z-20" data-render-version
                   :class="offRef ? 'bg-warning/10 border-warning/30' : 'bg-base-200/50 border-base-300'">
                <!-- WHERE THIS VIEW STANDS, as rows (owner, 2026-11-03: layout
                     6.1 of six rounds of mockups). The first row is the LINE, the
                     branch this view belongs to, with ↑ and ↓ against the default
                     branch and an ✕ that goes to it. A pinned commit sits indented
                     under its line, as a commit sits on a branch, with ↓ against
                     the line's latest and an ✕ that unpins it. The default branch
                     is never drawn as the line's parent, since it is a branch too,
                     and there is no house: that icon belongs to the home repo. The
                     bar says where the view stands and nothing more (owner,
                     2026-11-03: "a breadcrumb path is not exactly a kitchen
                     sink"), so a PR's title is the guide's, below, and the
                     branch row's 🌿 opens the branch's page. The branch name
                     opens the branches with another version of this page. Only
                     the 🌿 and the two ✕ buttons carry tips. See refPinned. -->
                <div class="flex flex-col gap-0.5 px-2.5 py-1.5 text-[12px] leading-5" data-ref-bar>
                  <div x-show="!refPinned || refLine" class="flex items-center gap-1 min-w-0">
                    <button type="button" @click="toggleRefMenu()" data-ref-toggle
                            aria-label="Branches with another version of this page"
                            class="min-w-0 inline-flex items-center gap-1 rounded -mx-1 px-1 hover:bg-base-content/10">
                      <i class="ph ph-git-branch shrink-0 text-[13px] opacity-70"></i>
                      <span class="truncate font-mono font-semibold" x-text="refLine || viewingRef"></span>
                    </button>
                    <template x-if="refLineStanding">
                      <span class="shrink-0 flex items-center gap-1 font-mono text-[11px]" data-ref-line-standing>
                        <span :class="refLineStanding.ahead ? 'text-success' : 'opacity-40'" x-text="'↑' + refLineStanding.ahead"></span>
                        <span :class="refLineStanding.behind ? 'text-warning' : 'opacity-40'" x-text="'↓' + refLineStanding.behind"></span>
                      </span>
                    </template>
                    <a x-show="refLine && refLine !== (defaultBranch || 'main')" :href="branchPageUrl" target="_blank" rel="noopener" data-ref-branch-page
                       aria-label="Branch page" data-title-tip="Branch page"
                       class="shrink-0 inline-flex items-center justify-center size-5 rounded-full text-[12px] hover:bg-base-content/10"><span aria-hidden="true">🌿</span></a>
                    <button x-show="offRef && refLine && refLine !== (defaultBranch || 'main')" type="button" @click="returnToLive()" data-ref-leave
                            :aria-label="'Leave this branch for ' + (defaultBranch || 'main')" :data-title-tip="'Leave this branch for ' + (defaultBranch || 'main')"
                            class="shrink-0 inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                      <i class="ph ph-x text-[11px] opacity-60"></i>
                    </button>
                  </div>
                  <template x-if="refPinned">
                    <div class="flex items-center gap-1 min-w-0" data-ref-pin>
                      <span x-show="refLine" class="shrink-0 font-mono opacity-25 pl-[3px]">└</span>
                      <i class="ph-fill ph-push-pin shrink-0 text-[11px] text-warning"></i>
                      <span class="shrink-0 font-mono font-semibold" x-text="'@' + refSha"></span>
                      <template x-if="refPinStanding">
                        <span class="shrink-0 font-mono text-[11px]" data-ref-pin-standing
                              :class="refPinStanding.kind === 'behind' ? 'text-warning' : 'font-sans opacity-50'"
                              x-text="refPinStanding.text"></span>
                      </template>
                      <span x-show="newerChecked" class="shrink-0 text-[11px] opacity-40" data-ref-pin-checked
                            data-title-tip="When this view last asked its branch for newer commits" x-text="newerChecked"></span>
                      <button type="button" @click="unpin()" data-ref-unpin
                              :aria-label="unpinLabel" :data-title-tip="unpinLabel"
                              class="shrink-0 inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                        <i class="ph ph-x text-[11px] opacity-60"></i>
                      </button>
                    </div>
                  </template>
                  <!-- THE COMMIT ROW UNPINNED (owner, 2026-12-08: "something
                       fairly plain at the top that would say like 'Latest
                       branch commits' if there is not a pinned commit"). It
                       takes the pin row's place and opens the line's recent
                       commits; a choice pins the view as a commit link does
                       (pickCommit). -->
                  <template x-if="!refPinned">
                    <div class="flex items-center gap-1 min-w-0" data-ref-commits>
                      <span class="shrink-0 font-mono opacity-25 pl-[3px]">└</span>
                      <button type="button" @click="toggleCommitMenu()" data-ref-commits-toggle
                              :aria-expanded="commitMenu ? 'true' : 'false'"
                              :aria-label="'Recent commits on ' + (refLine || viewingRef)"
                              class="min-w-0 inline-flex items-center gap-1 rounded -mx-1 px-1 hover:bg-base-content/10">
                        <i class="ph ph-git-commit shrink-0 text-[12px] opacity-60"></i>
                        <span class="truncate opacity-70">Latest branch commits</span>
                        <i class="ph shrink-0 text-[10px] opacity-40" :class="commitMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                      </button>
                    </div>
                  </template>
                </div>
                <div class="relative px-2.5 pb-1.5" data-render-file>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <button type="button" @click.stop="togglePicker()" data-render-file-toggle
                            :disabled="!repo || !path" :aria-expanded="pickerOpen"
                            :aria-label="'Choose a file in ' + repo + ' at ' + viewingRef"
                            :data-title-tip="path + ' at ' + viewingRef"
                            class="flex min-w-0 flex-1 items-center gap-1 text-left hover:text-primary transition-colors">
                      <i class="ph ph-file shrink-0 text-[13px] opacity-50"></i>
                      <span class="min-w-0 flex-1 truncate font-mono text-[12px]" x-text="path || 'no path on this URL'"></span>
                      <i class="ph shrink-0 text-xs opacity-40" :class="pickerOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                    </button>
                  </div>
                  <div x-ref="picker" @path-pick="renderPicked($event.detail)">
                    <template x-for="pickerKey in (pickerReady &amp;&amp; repo ? [repo + '@' + viewingRef] : [])" :key="pickerKey">
                      <div x-data="pathPicker(self.filePickerOptions())"></div>
                    </template>
                  </div>
                </div>
                <!-- The dropdown: the old list, one tap per row, no confirm. Same
                     two-line row (identity and verdict over standing against the
                     default branch), so nothing was lost in the move; only the
                     second tap went.
                     It OVERLAYS rather than pushing. In flow it would shove the
                     guide down by its own height on open and yank it back on
                     close, which reads as the pane having been replaced; a picker
                     should cover what is behind it and give it back untouched. -->
                <div x-show="refMenu" x-cloak
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="flex items-center justify-between px-0.5 pb-1 shrink-0">
                    <div class="text-[12px] uppercase tracking-wider opacity-50 font-semibold flex items-center gap-1">
                      Branches
                      <i x-show="branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                    </div>
                    <button @click="loadPageBranches(true)" class="text-[12px] link link-hover"
                            :class="pageBranchesLoading ? 'opacity-50 pointer-events-none' : ''">refresh</button>
                  </div>
                  <template x-for="b in refMenuRows" :key="b.name">
                    <div class="contents">
                    <!-- For a documentation path, the fold over the branches
                         carrying a copy that is neither main's nor the
                         reviewing holder's. Reachable, never the default. -->
                    <template x-if="b.fold">
                      <button type="button" @click="toggleUnsanctioned()" data-unsanctioned-toggle
                              :aria-expanded="showUnsanctioned"
                              data-title-tip="Branches carrying another copy of this document that no open review holds: old work, abandoned pull requests. Not the live text."
                              class="flex items-center gap-1.5 px-1.5 py-1 mt-1 rounded text-[12px] text-left border-t border-base-300 opacity-70 hover:opacity-100">
                        <i class="ph text-xs" :class="showUnsanctioned ? 'ph-caret-down' : 'ph-caret-right'"></i>
                        <i class="ph ph-warning text-warning/80"></i>
                        <span x-text="'Unsanctioned copies (' + b.n + ')'"></span>
                      </button>
                    </template>
                    <template x-if="!b.fold">
                    <!-- The name is the whole target: tapping it renders there.
                         The standing row keeps its anchors (PR, session), which is
                         why the two are siblings rather than one button. -->
                    <div class="flex flex-col gap-0.5 px-1.5 py-1 rounded transition-colors"
                         :class="[b.name === viewingRef ? 'bg-warning/10' : 'hover:bg-base-300/50',
                                  (b.status === 'same' || b.status === 'missing') ? 'opacity-50' : '']">
                      <button @click="goToRef(b.name)"
                              :disabled="b.name === viewingRef"
                              :data-title-tip="b.name === viewingRef ? 'This is what you are looking at.'
                                      : (!viaToss && !tossUrl) ? 'Toss renders through toss-render, which serves owner repos only.'
                                      : 'Render this page at ' + b.name"
                              class="flex items-center gap-1.5 text-[13px] font-mono w-full min-w-0 text-left"
                              :class="b.name === viewingRef ? 'cursor-default' : 'cursor-pointer'">
                        <i class="ph text-sm shrink-0"
                           :class="b.status === 'baseline' ? 'ph-house-line opacity-50' : 'ph-git-branch opacity-50'"></i>
                        <span class="truncate" :class="b.name === viewingRef && 'font-bold'" x-text="b.name"></span>
                        <span x-show="b.name === viewingRef" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-warning/20 text-warning" data-title-tip="the ref this view is currently rendered at">current</span>
                        <span x-show="copyOf(b) === 'main'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-success/15 text-success" data-title-tip="The live copy of this document">live</span>
                        <span x-show="copyOf(b) === 'holder'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-info/15 text-info"
                              :data-title-tip="'Held for review: ' + ((docCopies && docCopies.holders && docCopies.holders[b.name]) || '')">in review</span>
                        <span x-show="copyOf(b) === 'unsanctioned'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-base-content/10 opacity-70" data-title-tip="No open review holds this copy">unsanctioned</span>
                        <span class="shrink-0 text-[11px] font-sans font-semibold uppercase tracking-wide ml-auto"
                              :class="b.status === 'differs' ? 'text-primary' : 'text-base-content/40'"
                              x-text="b.status === 'differs' ? 'differs' :
                                      b.status === 'baseline' ? 'baseline' :
                                      b.status === 'same' ? 'same' :
                                      b.status === 'missing' ? 'no file' : ''"></span>
                      </button>
                      <div class="flex items-center gap-1.5 text-[12px] pl-[18px] w-full opacity-70">
                        <!-- Divergence against the default branch, fetched
                             only for the rows worth spending a call on. -->
                        <span x-show="b.div" class="shrink-0 font-mono flex items-center gap-1">
                          <span x-show="b.div && b.div.ahead" class="text-success" x-text="'↑' + (b.div && b.div.ahead)" data-title-tip="commits on this branch not on the default branch"></span>
                          <span x-show="b.div && b.div.behind" class="text-warning" x-text="'↓' + (b.div && b.div.behind)" data-title-tip="commits on the default branch not on this one"></span>
                          <span x-show="b.div && !b.div.ahead && !b.div.behind" class="opacity-50">even</span>
                          <span x-show="b.div && b.div.merged" class="text-[11px] font-sans uppercase tracking-wide opacity-60" data-title-tip="every commit here is already on the default branch">merged</span>
                        </span>
                        <span x-show="b.divBusy" class="loading loading-dots loading-xs opacity-40"></span>
                        <!-- The open PR, and the Claude Code session that
                             authored the branch (lifted from the guide PR
                             footer by gh.pulls). Same pair the estate's
                             Open view carries, same brand logomark. -->
                        <a x-show="b.pr" :href="prUrl(b.pr && b.pr.number)" target="_blank"
                           class="shrink-0 font-mono hover:text-primary transition-colors"
                           :data-title-tip="'Open PR #' + (b.pr && b.pr.number) + (b.pr && b.pr.draft ? ' (draft)' : '')"
                           x-text="'#' + (b.pr && b.pr.number)"></a>
                        <template x-if="branchAssistantMark(b)">
                          <a :href="branchSessionUrl(b)" :target="branchSessionUrl(b) ? '_blank' : null"
                             :data-title-tip="branchAssistantTitle(b)"
                             class="shrink-0 flex items-center hover:opacity-75 transition-opacity"
                             :class="branchSessionUrl(b) ? 'cursor-pointer' : 'cursor-default pointer-events-none'"
                             x-html="branchAssistantMark(b)"></a>
                        </template>
                        <span class="truncate opacity-70" x-text="b.subject || ''" :data-title-tip="b.subject || ''"></span>
                        <span x-show="b.ago" class="ml-auto shrink-0 opacity-60 whitespace-nowrap"
                              x-text="b.ago" :data-title-tip="b.date"></span>
                      </div>
                    </div>
                    </template>
                    </div>
                  </template>
                  <button x-show="hiddenBranchCount || showAllBranches" @click="expandBranches()"
                          class="text-[12px] opacity-50 hover:opacity-90 py-1 px-1 text-left">
                    <span x-show="!showAllBranches" x-text="'+ ' + hiddenBranchCount + ' more (same or no copy of this page)'"></span>
                    <span x-show="showAllBranches">collapse the unchanged</span>
                  </button>
                  <div x-show="!pageBranches.length && !pageBranchesLoading" class="text-[12px] opacity-50 py-1 px-1">No branches loaded.</div>
                </div>
                <!-- The commit row's list: the line's recent commits, newest
                     first, one tap pins the view at one. Overlays, as the
                     branch dropdown does. -->
                <div x-show="commitMenu" x-cloak data-ref-commit-menu
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="flex items-center gap-1 px-0.5 pb-1 shrink-0 min-w-0">
                    <span class="shrink-0 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Commits on</span>
                    <span class="truncate font-mono text-[12px] opacity-70" x-text="refLine || viewingRef"></span>
                  </div>
                  <div x-show="branchCommitsBusy" class="px-1.5 py-1"><span class="loading loading-dots loading-xs opacity-40"></span></div>
                  <template x-for="c in branchCommits" :key="c.sha">
                    <button type="button" @click="pickCommit(c)" data-ref-commit
                            :aria-label="'Pin the view at ' + c.short + ': ' + c.subject"
                            class="flex items-center gap-1.5 px-1.5 py-1 rounded text-left text-[13px] min-w-0 hover:bg-base-300/50 transition-colors">
                      <span class="min-w-0 flex-1 truncate" x-text="c.subject"></span>
                      <span class="shrink-0 font-mono text-[11px] opacity-60" x-text="c.short"></span>
                      <span class="shrink-0 w-[7ch] text-right text-[11px] opacity-50 whitespace-nowrap" x-text="c.ago" :data-title-tip="c.date"></span>
                    </button>
                  </template>
                  <div x-show="branchCommitsNote" class="text-[12px] opacity-50 py-1 px-1" x-text="branchCommitsNote"></div>
                </div>
              </div>

              <!-- THE COMPARE BAR: the second ref, under the first.

                   The ref bar answers "which version am I looking at". This
                   answers "against what", which is the same kind of question
                   about the same file, so it is the same kind of row rather
                   than a control somewhere else. Together they are the whole
                   of the sidebar's claim on versions: it owns which one, and
                   it owns the comparison, and a surface showing the file owns
                   neither.

                   It appears only for a subject that ANNOUNCED a base (today,
                   a file deck slide). A page rendered at a ref has no second
                   version in play and would get a control with nothing to act
                   on; a changeset slide arrives already being compared against
                   its merge base, and this is the control for that fact.

                   Off is a real state and it is not the same as "the default".
                   Turning comparison off leaves the reader with the file and
                   nothing else, which is what reading a doc wants; returning
                   to the announced base is one tap from there. -->
              <div x-show="!subjectLocal && subjectBase" x-cloak
                   class="relative shrink-0 border-b border-base-300 bg-base-200/30 text-[13px] z-10">
                <div class="flex items-center gap-1.5 px-2.5 py-1.5">
                  <i class="ph ph-git-diff shrink-0 opacity-50"></i>
                  <button @click="toggleCompareMenu()"
                          class="flex items-center gap-1.5 min-w-0 flex-1 text-left rounded transition-colors hover:bg-base-content/10 -mx-1 px-1 py-0.5"
                          :data-title-tip="compareOff ? 'Not comparing. Tap to pick a version to compare against.'
                                             : 'Comparing against ' + compareName + '. Tap to change.'">
                    <span class="shrink-0 opacity-50">vs</span>
                    <span class="min-w-0 truncate font-mono" :class="compareOff ? 'opacity-40 italic' : 'font-semibold'"
                          x-text="compareOff ? 'nothing' : compareName"></span>
                    <span x-show="!compareOff && !compareRef" class="shrink-0 text-[10px] font-sans uppercase tracking-wide opacity-40"
                          data-title-tip="the merge base this changeset was computed against">merge base</span>
                    <i class="ph shrink-0 opacity-50 text-xs" :class="compareMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                  </button>
                  <button x-show="!compareOff" @click="compareStop()" class="shrink-0 btn btn-ghost btn-xs px-1"
                          data-title-tip="Stop comparing and just read the file">
                    <i class="ph ph-x"></i></button>
                </div>

                <div x-show="compareMenu" x-cloak
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="px-0.5 pb-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold shrink-0">
                    Compare against
                  </div>
                  <!-- The announced base first, because it is the one answer
                       that is not a guess: the changeset was computed against
                       it, so its patch is the only patch that is true. -->
                  <button @click="compareWith('')" :disabled="!compareOff && !compareRef"
                          class="flex items-center gap-1.5 px-1.5 py-1 rounded text-[13px] font-mono text-left transition-colors"
                          :class="(!compareOff && !compareRef) ? 'bg-warning/10 cursor-default' : 'hover:bg-base-300/50 cursor-pointer'">
                    <i class="ph ph-git-merge text-sm shrink-0 opacity-50"></i>
                    <span class="truncate" x-text="subjectBaseName || subjectBase"></span>
                    <span class="shrink-0 text-[10px] font-sans uppercase tracking-wide opacity-40 ml-auto">merge base</span>
                  </button>
                  <template x-for="b in compareTargets" :key="'cmp-' + b.name">
                    <button @click="compareWith(b.name)" :disabled="b.name === compareRef"
                            class="flex items-center gap-1.5 px-1.5 py-1 rounded text-[13px] font-mono text-left transition-colors"
                            :class="[b.name === compareRef ? 'bg-warning/10 cursor-default' : 'hover:bg-base-300/50 cursor-pointer',
                                     (b.status === 'same' || b.status === 'missing') ? 'opacity-50' : '']">
                      <i class="ph text-sm shrink-0"
                         :class="b.status === 'baseline' ? 'ph-house-line opacity-50' : 'ph-git-branch opacity-50'"></i>
                      <span class="truncate" x-text="b.name"></span>
                      <span class="shrink-0 text-[11px] font-sans font-semibold uppercase tracking-wide ml-auto"
                            :class="b.status === 'differs' ? 'text-primary' : 'text-base-content/40'"
                            x-text="b.status === 'differs' ? 'differs' :
                                    b.status === 'baseline' ? 'baseline' :
                                    b.status === 'same' ? 'same' :
                                    b.status === 'missing' ? 'no file' : ''"></span>
                    </button>
                  </template>
                  <div x-show="pageBranchesLoading" class="px-1.5 py-1"><span class="loading loading-dots loading-xs opacity-40"></span></div>
                  <!-- Two empty states, because they mean different things: the
                       scan has not answered, or it answered and the merge
                       base is the only other version there is. -->
                  <div x-show="!pageBranches.length && !pageBranchesLoading"
                       class="text-[12px] opacity-50 py-1 px-1">No branches loaded.</div>
                  <div x-show="pageBranches.length && !compareTargets.length"
                       class="text-[12px] opacity-50 py-1 px-1">No other branch to compare against.</div>
                  <button x-show="!compareOff" @click="compareStop()"
                          class="text-[12px] opacity-50 hover:opacity-90 py-1 px-1 text-left">stop comparing</button>
                </div>
              </div>

              <!-- THE WIDTH BAR: which SHAPE this view is rendered at, under the
                   bar naming which ref it is rendered at. Two facets of one
                   question, so they stack rather than sitting in different tabs.
                   Every preset resolves to the same mechanism, a frame of that
                   width, because a frame is the only thing in a browser that
                   honestly IS a viewport; the shell owns the lever and this only
                   calls it. Inside a toss that costs nothing, since the frame is
                   already there. Outside one it means going to the renderer, the
                   same trip goToRef already makes, which is also what makes the
                   answer trustworthy: the page boots fresh at the target width,
                   so a component that read innerWidth once at mount read the
                   right number.
                   The one thing it cannot fake is the pointer and hover media
                   queries, so the caveat is printed rather than left for the
                   reader to discover through a hover state that never appears.
                   Deliberately NOT wired to the launcher's off-ref tint. That
                   indicator exists because rendering off the default branch is
                   invisible; a page rendered at another width announces itself
                   on sight, so a second meaning on one mark would cost the first
                   its precision. The bar tints itself and carries its own way
                   back, which is where the ref bar puts the same offer. -->
              <!-- One row, two kinds of control: the width presets, then past a
                   hairline the page's own toggles. Both answer how this view is
                   being presented, so they share a line rather than stacking.

                   IT HAS TO FIT ON ONE LINE, at a drawer's width on a phone,
                   which is what decides the labelling. Four labelled presets
                   plus one labelled toggle wrapped, measured on a 390pt device,
                   so THE PRESETS GO ICON-ONLY under a single "Width" label,
                   spending one word on the group instead of four on its members.
                   The icons carry it: a phone, a tablet, and a monitor are the
                   three things being named, and the arrows are the device you
                   are holding. The toggle keeps its word, since an icon alone
                   cannot say which part of a page it means, and it is the odd
                   one out in a row otherwise about size.

                   Nothing here explains itself in prose. A contributed toggle
                   used to render a hint line under the row, and it cost two
                   lines to say what the tooltip and the address already said.
                   The one line that remains is the width caveat, which appears
                   only off Actual and reports something no icon can. -->
              <div x-show="widthReachable || pageToggles.length" class="shrink-0 border-b"
                   :class="frameWidth ? 'bg-warning/10 border-warning/30' : 'bg-base-200/50 border-base-300'">
                <div class="flex items-center gap-0.5 px-1.5 py-1">
                  <span x-show="widthReachable"
                        class="shrink-0 pl-1 pr-0.5 text-[11px] font-semibold uppercase tracking-wide text-base-content/40">Width</span>
                  <template x-for="p in WIDTHS" :key="p.w">
                    <button x-show="widthReachable" @click="setWidth(p.w)" :aria-label="p.label"
                            :data-title-tip="p.w ? p.label + ': render this page in a ' + p.w + 'px viewport' : 'Actual: render at the width this device has'"
                            class="shrink-0 px-1.5 py-0.5 rounded transition-colors"
                            :class="p.w === frameWidth
                              ? (p.w ? 'bg-warning/20 text-warning' : 'bg-primary/10 text-primary')
                              : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-base leading-none" :class="p.icon"></i>
                    </button>
                  </template>
                  <div x-show="widthReachable && pageToggles.length" class="mx-1 h-4 w-px bg-base-300 shrink-0"></div>
                  <!-- The page's own on/off controls. Lit reads ON, which is
                       also the default state of everything contributed so far,
                       so an unlit control is the one saying something. -->
                  <template x-for="t in pageToggles" :key="t.from + ':' + t.key">
                    <button @click="setPageToggle(t, !t.on)" :data-title-tip="t.title || t.label"
                            :aria-pressed="t.on ? 'true' : 'false'"
                            class="flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-semibold transition-colors min-w-0"
                            :class="t.on ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-sm shrink-0" :class="t.icon || 'ph-toggle-left'"></i>
                      <span class="truncate" x-text="t.label"></span>
                    </button>
                  </template>
                </div>
                <div x-show="frameWidth" class="px-2.5 pb-1 text-[11px] leading-snug text-base-content/50">
                  <span class="font-mono" x-text="frameWidth + 'px'"></span> viewport.
                  Layout only: touch and hover still answer as this device.
                </div>
              </div>
              </div>` }),
  members() {
    const scans = new Map();   // the reads kept (_scanRead)
    return {

      // WHAT THE PAGE IN VIEW WAS SCANNED FOR, kept a minute (gh-api.js, once), so
      // a reader who swipes a deck of files there and back asks once for each.
      // For what GraphQL answers and for lists worth parsing once; the client
      // keeps a plain read a minute by itself.
      _scanRead(key, make) { return window.GH.once(scans, key, make, { ttl: 60000 }); },
      _scanForget() { scans.clear(); },
      // This same tab at another ref of the page: only the address's ref
      // changes, so ?top, the page's own query and its fragment all stay. The
      // address is written as the renderer writes it, the page query encoded
      // inside it, since its & and = would otherwise split the tab's query.
      _topUrlAt(ref) {
        const t = this._topAddress();
        if (!t || !ref) return '';
        const R = window.RepoAddress, p = R.splitPin(ref);
        const v = R.fmt({ repo: t.repo, ref: p.ref, branch: p.branch, path: t.path }) + (t.pageQuery ? '?' + t.pageQuery : '');
        const enc = (x) => encodeURIComponent(x).replace(/%2F/g, '/').replace(/%40/g, '@').replace(/%3A/g, ':');
        const q = String(location.search);
        return location.origin + location.pathname + q.slice(0, t.at) + enc(v) + q.slice(t.end) + location.hash;
      },
      // The shape the view is rendered at, in CSS px, 0 being the device's own.
      // Four presets and no free field: the useful question is "does this hold
      // up as a phone / as a desktop", which three fixed widths answer, and a
      // number box would invite tuning a width until the layout passes.
      // The numbers are Tailwind's own breakpoints plus a common phone, so each
      // one lands in the middle of a band rather than on its edge, where a page
      // is ambiguous about which rules apply: 390 is under sm (640), 820 is
      // between md (768) and lg (1024), 1280 is xl exactly, the width the widest
      // rules are written for.
      frameWidth: 0,
      WIDTHS: [
        { w: 0,    label: 'Actual',  icon: 'ph-arrows-out-line-horizontal' },
        { w: 390,  label: 'Phone',   icon: 'ph-device-mobile' },
        { w: 820,  label: 'Tablet',  icon: 'ph-device-tablet' },
        { w: 1280, label: 'Desktop', icon: 'ph-monitor' },
      ],
      pageBranches: [], pageBranchesLoading: '', pageBranchesLoaded: false,
      showAllBranches: false, _branchGh: null,
      // A documentation path's sanctioned copies (kits/doc-copies.js):
      // { doc, holders: { branch: why }, for } once read, and whether the
      // folded group of unsanctioned copies is open.
      docCopies: null, showUnsanctioned: false,
      // What the branch menu lacks: the comparison of the branches (scanNote), or
      // their pull requests (pullsNote).
      scanNote: '', pullsNote: '',
      get branchNote() { return [this.scanNote, this.pullsNote].filter(Boolean).join(' '); },
      // Does the subject's repo serve GitHub Pages? null until asked, which
      // liveTwin reads as "assume yes": the behavior every Pages-served page had
      // before the question existed.
      subjectPages: null,
      frameError: '',

      // The ref bar's dropdown, and the guide pane's rendered body. prBodyFor
      // records which PR the rendered html belongs to, so the render runs once
      // per PR rather than on every reactive read.
      refMenu: false, ghMenu: false, ghRowsTick: 0,
      // The commit row's list (loadBranchCommits): rows, the read in flight,
      // a note when there is nothing to list, and the line the rows belong to.
      commitMenu: false, branchCommits: [], branchCommitsBusy: false, branchCommitsNote: '', _commitsFor: '',
      compareMenu: false,

      // Page-contributed STATE, the counterpart to pageActions and the same
      // question this tab's own controls ask: the ref bar is which code is
      // running, the width presets are what shape it is laid out at, and a
      // contributed toggle is whatever else the page is being presented at.
      // A row is { key, label, icon, on, title, set }. There is no `hint`: the
      // row has one line to spend and a control that needs a paragraph is the
      // wrong control.
      //
      // BINARY on purpose. The first cut took a general `modes` list, each a
      // segmented bar of its own, and the app's had three segments naming
      // the whole shell. Two of them were the sidebar, which already answers
      // to the header's hamburger and to the address, so the drawer was
      // carrying a duplicate control and a row of chrome to hold it. What is
      // left is the part with no other owner, and a binary needs no row.
      //
      // Re-read from the component on every paint (modeSrc), not copied at
      // scan time, so the lit state is the page's live answer. In this window
      // that is enough on its own, since the page's getter is reactive and this
      // getter reads through it. Across the toss boundary it is not: a subject
      // frame runs its own Alpine, whose reactivity this shell's effects do not
      // observe, so setPageToggle bumps _modeTick to force the repaint the
      // subject cannot ask for.
      get pageToggles() {
        this._modeTick;
        return this.groups.flatMap(g => {
          let list = [];
          try { list = Array.isArray(g.modeSrc?.toggles) ? g.modeSrc.toggles : []; } catch (err) {}
          return list.map(t => ({ ...t, from: g.name, side: g.shell ? 'shell' : 'subject' }));
        });
      },

      setPageToggle(t, on) {
        if (!t || typeof t.set !== 'function' || on === t.on) return;
        this.outError = '';
        try { t.set(on); }
        catch (e) { this.outError = (e && e.message) || String(e); }
        this._modeTick++;
      },

      // Is there a deployed page to leave a preview FOR? Three things have to be
      // true, and all three were assumed until 2026-08-20, which is how the
      // escape button came to offer a github.io URL that 404s for every private
      // repo in the estate.
      //
      // A ROUTED subject is read through a renderer at every ref, so it has no
      // page of its own; goToRef carried that one case as a special case from
      // the day the data route landed, and it is this predicate's first clause
      // now. A LOCAL subject is a paste, with no repo behind it. And a repo
      // serving no Pages has no deployed twin at ANY ref: for those the toss is
      // not a preview of the page, it IS the page, which is the whole of home
      // and every other private repo here.
      //
      // Unasked (null) reads as true, so nothing changes for a Pages-served
      // page before the flag lands.
      get liveTwin() {
        if (this.subjectRoute || this.subjectLocal) return false;
        return this.subjectPages !== false;
      },

      // The canonical deployed URL for the current subject, if it has one
      // (a github.io Pages page). Empty for a repo that isn't Pages-served.
      canonicalUrl() {
        if (!this.liveTwin) return '';
        if (!this.repo || !this.path) return '';
        const [owner, name] = this.repo.split('/');
        if (!owner || !name) return '';
        return 'https://' + owner + '.github.io/' + name + '/' + this.path;
      },

      // Leave the preview for the live page. From a toss, go to the subject's
      // canonical deployed URL; from a ?use= page, drop the use param and reload.
      returnToLive() {
        // With no deployed twin the canonical version is this same view at the
        // default branch, read through the renderer like every other ref. So
        // re-address in place rather than leaving for a URL that 404s, which is
        // what an empty canonicalUrl used to turn into: a button that did
        // nothing at all.
        if (!this.liveTwin) return this.renderAtRef(this.defaultBranch || 'main');
        this._handOffDrawer();
        if (this.viaToss) {
          const url = this.canonicalUrl();
          if (url) location.href = url;
          return;
        }
        // A top-level toss has no ?use= to drop: dropping it reloaded the
        // same pinned page. Its live page is the deployed one, with the
        // page's own query.
        if (this._topAddress()) {
          const url = this.topLiveUrl;
          if (url) location.href = url;
          return;
        }
        try {
          const u = new URL(location.href);
          u.searchParams.delete('use');
          location.href = u.toString();
        } catch (e) { location.reload(); }
      },

      // The toss address for the picked ref — toss-render's #gh mode, which only
      // accepts allowlisted owners (so no toss for other repos). Inside a toss
      // the fab already IS the renderer, so re-addressing goes via __tossNavigate.
      get tossUrl() {
        if (this.viaToss) return '';
        if (this._topAddress()) return this._topUrlAt(this.frameRef || 'main');
        if (!this.repo || !this.path || this.repo.split('/')[0] !== 'mehrlander') return '';
        return 'https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=' +
          this.repo + '@' + (this.frameRef || 'main') + ':' + this.path;
      },

      // The interesting rows: the baseline, anything holding a different copy
      // of this page, and anything unjudged. The bulk (same bytes, or no copy
      // at all) is real but not worth the height until asked for.
      //
      // For a documentation path the sanctioned copies (main, then the
      // holder) lead, and the unsanctioned ones show only while their group
      // is open, apart from the one on screen.
      get visibleBranches() {
        const shown = this.showAllBranches ? this.pageBranches : this.pageBranches.filter(b =>
          b.status !== 'same' && b.status !== 'missing' || b.name === this.frameRef);
        const ctx = this.docCtx;
        if (!ctx) return shown;
        const { sanctioned, unsanctioned, rest } = window.DocCopies.partition(shown, ctx);
        return [...sanctioned,
                ...unsanctioned.filter(b => this.showUnsanctioned || b.name === this.frameRef), ...rest];
      },
      get hiddenBranchCount() {
        const seen = new Set(this.visibleBranches);
        return this.pageBranches.filter(b => !seen.has(b) && this.copyOf(b) !== 'unsanctioned').length;
      },

      // Expanding reveals rows that were never worth a compare call; fill in
      // the newly visible ones (still capped, see loadDivergence).
      expandBranches() {
        this.showAllBranches = !this.showAllBranches;
        if (this.showAllBranches && this._branchGh) this.$nextTick(() => this.loadDivergence(this._branchGh));
      },

      // Pure classification for the branch scan: mark each branch by how its
      // copy of the page relates to the default branch's, and order the list
      // baseline → differs → unknown → same → missing, newest-first within a
      // group. "Differs" is the row the tab exists for: a branch carrying
      // another version of the page you are looking at.
      classifyRows(branches, defaultBranch, defaultOid) {
        const rows = branches.map(b => ({
          ...b,
          div: null, divBusy: false,   // filled lazily by loadDivergence()
          pr: null,                    // filled by loadBranchPulls()
          session: '',                 // authoring session, same loader
          status: b.name === defaultBranch ? 'baseline'
                : !('fileOid' in b) ? 'unknown'
                : !b.fileOid ? 'missing'
                : b.fileOid === defaultOid ? 'same' : 'differs'
        }));
        const rank = { baseline: 0, differs: 1, unknown: 2, same: 3, missing: 4 };
        return rows.sort((a, b) =>
          (rank[a.status] - rank[b.status]) || (b.date || '').localeCompare(a.date || ''));
      },

      // The branch scan: which branches hold a DIFFERENT version of this page?
      // One GraphQL read (branchesForPath) compares the page's blob id at every
      // branch tip against the default branch's. Where it cannot run, the plain
      // dated list stands in, its rows 'unknown', still selectable, and
      // `scanNote` says why. A scan belongs to the page it was asked for
      // (_pageKey): one that lands after the view has moved on is dropped.
      _pageKey() { return this.repo + '|' + this.path; },
      loadPageBranches(force) {
        const key = this._pageKey();
        if (force) { this.pageBranchesLoaded = false; this._scanForget(); this._div = {}; this._cmp = {}; }
        else if (this.pageBranchesLoaded) return Promise.resolve();
        return this._oneRead('branches ' + key, async () => {
          this.pageBranchesLoading = key;
          this.frameError = ''; this.scanNote = this.pullsNote = '';
          try { await window.GH.job('Launcher: branches of the page', force ? 'tap' : 'arrival', () => this._loadPageBranches(key)); }
          catch (e) {
            window.__note?.(e, { where: 'kits/fab-refs.js', why: 'The branch menu is empty' });
            if (this._pageKey() === key) this.frameError = 'Branches: ' + window.GH.why(e);
          } finally { if (this.pageBranchesLoading === key) this.pageBranchesLoading = ''; }
        });
      },
      async _loadPageBranches(key) {
        const path = this.path, token = this._savedToken(), gh = new window.GH({ repo: this.repo || this.HUB, token });
        let seen = null, list = null, note = '';
        if (path && typeof gh.branchesForPath === 'function') {
          try { seen = await this._scanRead('path|' + key, () => gh.branchesForPath(path)); }
          catch (e) {
            window.__note?.(e, { where: 'kits/fab-refs.js', why: 'No branch is marked as holding another copy of ' + path });
            note = 'Every branch is listed, since their copies of this file could not be compared: ' + (token ? window.GH.why(e) : 'that needs a token') + '.';
          }
        }
        if (!seen) {
          // The whole list, so it is keyed on the repository alone.
          try { list = typeof gh.branchesDated === 'function' ? await this._scanRead('all|' + this.repo, () => gh.branchesDated()) : null; }
          catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'Branches are listed without their dates' }); }
          list ||= (await gh.branches()).map(b => ({ name: b.name, date: '', ago: '' }));
        }
        if (this._pageKey() !== key) return;
        if (seen) this.defaultBranch = seen.defaultBranch || 'main';
        this.scanNote = note;
        this.pageBranches = this.classifyRows(seen ? seen.branches : list, this.defaultBranch, seen ? seen.defaultOid : null);
        this.pageBranchesLoaded = true;
        this._branchGh = gh;
        // The guide rendered before the scan knew the branch names; a
        // slashed ref in one of its blob links may split better now.
        this.renderPrBody(true);
        this.loadRepoFacts();
        this.loadBranchPulls(gh);
        if (this.refMenu) this.loadRefDetails(gh);
      },

      // The repository's default branch, and whether it serves Pages, which only
      // the REST repository object says. Unread, the first stays the guess and
      // the second reads as "assume yes" (liveTwin).
      async loadRepoFacts() {
        const repo = this.repo;
        if (!repo) return;
        try {
          const r = await new window.GH({ repo, token: this._savedToken() }).req('/repos/' + repo, { quiet: true });
          if (this.repo !== repo) return;
          if (r?.default_branch) this.defaultBranch = r.default_branch;
          this.subjectPages = !!r?.has_pages;
        } catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'The default branch of ' + repo + ' is taken to be ' + this.defaultBranch }); }
      },

      // Ahead/behind the default branch, for the rows the list actually shows.
      // One REST compare per branch, so this is scoped to the handful holding a
      // different copy of this page; the rest fill in if you expand the list. A
      // failure leaves the row unannotated until the next reading. `_div` keeps
      // the counts across scans, since they belong to the branch pair and a scan
      // is run again for every file of a deck the reader swipes through.
      _div: {},
      // One compare per branch pair and tip, whoever asks: the promise of its
      // counts and file list, until a forced scan clears it with _div. A failure
      // evicts itself.
      _cmp: {},
      _pairKey(repo, base, b) { return (repo || '') + '|' + base + '...' + b.name + (b.sha ? '@' + b.sha : ''); },
      _compareRead(gh, repo, base, b) {
        const key = this._pairKey(repo, base, b);
        if (this._cmp[key]) return this._cmp[key];
        const p = this._cmp[key] = Promise.resolve(gh.compare(base, b.name)).then(c => {
          const div = { ahead: (c && c.ahead_by) || 0, behind: (c && c.behind_by) || 0,
                        // "behind or identical" means every commit here is already on the
                        // default branch. Squash merges defeat this, so it is a hint, not
                        // the content-level verdict lib/kits/branch-status.js computes.
                        merged: ((c && c.ahead_by) || 0) === 0 };
          this._div[key] = div;
          return { div, files: ((c && c.files) || []).map(f => f.filename) };
        });
        p.catch(() => { if (this._cmp[key] === p) delete this._cmp[key]; });
        return p;
      },

      async loadDivergence(gh, names) {
        const base = this.defaultBranch || 'main', repo = this.repo;
        if (typeof gh?.compare !== 'function') return;
        const want = (names
          ? this.pageBranches.filter(b => names.includes(b.name))
          : this.visibleBranches
        ).filter(b => b.status !== 'baseline' && !b.div && !b.divBusy).slice(0, 12);
        await window.GH.job('Launcher: how far each branch stands', 'arrival', async () => {
          for (const row of want) {
            row.div = this._div[this._pairKey(repo, base, row)] || null;
            if (row.div) continue;
            row.divBusy = true;
            try { row.div = (await this._compareRead(gh, repo, base, row)).div; }
            catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'How far ' + row.name + ' stands from ' + base + ' is not shown' }); }
            row.divBusy = false;
          }
        });
      },

      // Attach each branch's open PR, and with it the Claude Code session that
      // authored the branch (gh.pulls lifts the session URL out of the guide
      // PR body's footer). One REST call for the whole list, kept a minute, since
      // this runs after every scan and a scan after every swipe of a file deck.
      async loadBranchPulls(gh) {
        if (typeof gh?.pulls !== 'function') return;
        const key = this._pageKey();
        let pulls = [];
        try { pulls = await this._scanRead('pulls|' + this.repo, () => gh.pulls('open', 100)) || []; }
        catch (e) {
          window.__note?.(e, { where: 'kits/fab-refs.js', why: 'Branches show no open pull request' });
          if (this._pageKey() === key) this.pullsNote = 'The open pull requests could not be read: ' + window.GH.why(e) + '.';
        }
        if (this._pageKey() !== key) return;
        const byHead = new Map(pulls.map(p => [p.head, p]));

        for (const row of this.pageBranches) {
          const p = byHead.get(row.name);
          if (p) row.pr = { number: p.number, session: p.session || '', draft: p.draft,
                            title: p.title || '', body: p.body || '' };
          row.session = this._sessWalkFor(row.name) || p?.session || '';
        }
        // The guide pane has nothing to show until this call lands, so it is
        // driven from here rather than watched: the PR body arrives exactly
        // once per scan, with the rows.
        this.renderPrBody();
        this.loadBranchPrs();
        this.loadDocCopies(gh, pulls);
      },

      // What only the ref menu shows: each row's ahead/behind (loadDivergence)
      // and its authoring session (loadBranchSessions). Read when the menu
      // opens, or when a scan lands while it is open, never for the floor's
      // Page tab, whose rows show neither.
      loadRefDetails(gh) {
        if (!gh) return;
        this.loadDivergence(gh);
        this.loadBranchSessions(gh);
      },
      // The authoring session, from the branch's own commit trailer rather
      // than the PR body. The body only answers while a PR is open, which is
      // a rounding error against a branch estate (2 of 404 branches in
      // mehrlander/home), so gating the mark on a PR left it dark for nearly
      // every row. The estate's Open view moved off that source; this is the
      // same move for the render tab.
      //
      // This list comes from branchesDated() and has no compare to read, so it
      // takes the ancestor walk, which is approximate. The PR body
      // (loadBranchPulls) stays the fallback, and the walk, once read, is kept
      // per repo for later scans.
      _sessWalk: null,
      _sessWalkFor(name) {
        const w = this._sessWalk;
        return (w && w.repo === this.repo && w.walk[name]) || '';
      },
      async loadBranchSessions(gh) {
        if (typeof gh?.branchesDatedSessions !== 'function') return;
        const repo = this.repo;
        try { this._sessWalk = { repo, walk: await this._scanRead('walk|' + repo, () => gh.branchesDatedSessions().then(r => r.sessions)) || {} }; }
        catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'Branches with no open pull request name no session' }); return; }
        for (const row of this.pageBranches) row.session = this._sessWalkFor(row.name) || row.pr?.session || '';
      },

      // Which copies of a documentation file are sanctioned: main's and the
      // branch holding it for review (kits/doc-copies.js, after
      // skills/hooks/doc-route.py). Every other branch carrying a different
      // copy folds under "Unsanctioned copies". A path that is not
      // documentation leaves docCopies.doc null and the list as it was.
      async loadDocCopies(gh, pulls) {
        const key = this.repo + ':' + this.path;
        try {
          const r = await (await this._need('kits/doc-copies.js', 'DocCopies')).read({ gh, repo: this.repo, path: this.path,
            token: this._savedToken(), rows: this.pageBranches, pulls });
          if (key === this.repo + ':' + this.path) this.docCopies = { ...r, for: key };
        } catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'No copy of ' + this.path + ' is marked as the sanctioned one' }); }
      },
      get docCtx() {
        const d = this.docCopies;
        return d && d.doc && d.for === this.repo + ':' + this.path
          ? { doc: d.doc, holders: d.holders, defaultBranch: this.defaultBranch || 'main' } : null;
      },
      copyOf(b) { return this.docCtx ? window.DocCopies.copyOf(b, this.docCtx) : ''; },
      toggleUnsanctioned() {
        this.showUnsanctioned = !this.showUnsanctioned;
        if (this.showUnsanctioned && this._branchGh) this.$nextTick(() => this.loadDivergence(this._branchGh));
      },
      get unsanctionedBranches() { return this.docCtx ? this.pageBranches.filter(b => this.copyOf(b) === 'unsanctioned') : []; },
      // The ref menu's rows: the visible branches, and for documentation one
      // folding row ahead of the unsanctioned copies, which follow it only
      // while it is open.
      get refMenuRows() {
        const rows = this.visibleBranches;
        const n = this.unsanctionedBranches.length;
        if (!n) return rows;
        const at = rows.findIndex(b => this.copyOf(b) !== 'main' && this.copyOf(b) !== 'holder');
        const fold = { name: '__unsanctioned', fold: true, n };
        return at < 0 ? [...rows, fold] : [...rows.slice(0, at), fold, ...rows.slice(at)];
      },

      prUrl(n) { return window.RepoAddress.github.pull(this.repo || this.HUB, n); },

      branchAssistant(b){
        return window.assistantMark?.classify?.({ ...b, repo: b?.repo || this.repo }) || 'unknown';
      },
      branchAssistantMark(b){
        const a = this.branchAssistant(b);
        return window.assistantMark?.svg?.(a, { cls: 'w-3.5 h-3.5' }) || '';
      },
      branchAssistantTitle(b){
        const a = this.branchAssistant(b);
        const label = window.assistantMark?.label?.(a) || a;
        const url = this.branchSessionUrl(b);
        if (url) return 'Open the ' + label + ' session that authored this branch';
        return label + ' branch';
      },
      branchSessionUrl(b){
        const a = this.branchAssistant(b);
        return a === 'claude' ? (b?.session || '') : '';
      },

      // ── The ref bar, the dropdown, and the guide ────────────────────────

      toggleRefMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.ghMenu = false;
        this.commitMenu = false;
        this.refMenu = !this.refMenu;
        if (this.refMenu) Promise.resolve(this.loadPageBranches())
          .then(() => { if (this.refMenu && this.pageBranchesLoaded) this.loadRefDetails(this._branchGh); }).catch(() => {});
      },

      // The commit row: the line's recent commits, read on open through the
      // minute cache. One REST call; anonymous reads are allowed, since the
      // reader asked for this list.
      toggleCommitMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.ghMenu = false;
        this.refMenu = false;
        this.commitMenu = !this.commitMenu;
        if (this.commitMenu) this.loadBranchCommits();
      },
      async loadBranchCommits() {
        const repo = this.repo || this._pageRepo(), line = this.refLine || this.viewingRef || '';
        const key = repo + '@' + line;
        if (this._commitsFor === key && this.branchCommitsBusy) return;
        if (this._commitsFor !== key) this.branchCommits = [];
        this._commitsFor = key; this.branchCommitsNote = '';
        if (!repo || !line || !window.GH) { this.branchCommitsNote = 'No branch to read.'; return; }
        this.branchCommitsBusy = true;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() });
          const list = await window.GH.job('Launcher: latest commits', 'tap', () => gh.req('commits?sha=' + encodeURIComponent(line) + '&per_page=20', { quiet: true }));
          if (this._commitsFor !== key) return;
          this.branchCommits = (Array.isArray(list) ? list : []).map(c => {
            const date = c.commit?.committer?.date || c.commit?.author?.date || '';
            return { sha: String(c.sha || ''), short: String(c.sha || '').slice(0, 7), date, ago: window.GH.ago(date),
                     subject: String(c.commit?.message || '').split('\n')[0].slice(0, 120) };
          });
          if (!this.branchCommits.length) this.branchCommitsNote = 'No commits found on ' + line + '.';
        } catch (e) {
          if (this._commitsFor === key) { this.branchCommitsNote = 'Could not read the commits: ' + window.GH.why(e); this._commitsFor = ''; }
        } finally { if (this._commitsFor === key || !this._commitsFor) this.branchCommitsBusy = false; }
      },
      // A choice pins the view the way a commit link does: branch@sha, so the
      // pin row keeps its line and its ↓ against the line's latest.
      pickCommit(c) {
        if (!c || !c.sha) return;
        this.commitMenu = false;
        const line = this.refLine || this.viewingRef;
        this.goToRef((line ? line + '@' : '') + c.sha.slice(0, 12));
      },

      // One tap: select and render. The confirm step this replaces treated a
      // preview swap as if it were destructive; it costs a back button.
      goToRef(name) {
        if (!name || name === this.viewingRef) return;
        this.refMenu = false; this.commitMenu = false;
        this.frameRef = name;
        // The default branch means "leave the preview for the live deployed
        // page" only where one exists; returnToLive asks liveTwin and
        // re-addresses instead where it does not, so this hands it both cases
        // rather than carrying a second copy of the test.
        if (name === (this.defaultBranch || 'main')) return this.returnToLive();
        this.renderAtRef(name);
      },
      // The deployed page a top-level toss is a version of, with the page's
      // own query: the renderer's gh= and top dropped.
      get topLiveUrl() {
        const t = this._topAddress();
        const base = t && this.canonicalUrl();
        if (!base) return '';
        const own = [t.pageQuery].concat(String(location.search).replace(/^\?/, '').split('&')
          .filter(kv => kv && !/^(gh|top)(=|$)/.test(kv))).filter(Boolean).join('&');
        return base + (own ? '?' + own : '') + location.hash;
      },
      get refSha() { return this.refPinned ? String(this.viewingRef).slice(0, 7) : ''; },
      // The line against the default branch; null while unknown, and for the
      // default branch itself.
      get refLineStanding() {
        const l = this.line;
        if (!l || !this.refLine || this.refLine === (this.defaultBranch || 'main')) return null;
        return { ahead: l.ahead, behind: l.behind };
      },
      // The pin against its line's latest; null while unknown.
      get refPinStanding() {
        const p = this.refPinned && this.pin;
        if (!p) return null;
        if (p.gone) return { kind: 'gone', text: 'not on ' + p.branch };
        if (!p.newer) return { kind: 'latest', text: 'latest' };
        return { kind: 'behind', text: '↓' + p.newer };
      },
      get unpinLabel() {
        return this.refLine ? 'Unpin: show ' + this.refLine + ' live' : 'Go to ' + (this.defaultBranch || 'main');
      },
      // The pin row's ✕: show the pin's line live. The default branch, and a
      // pin whose line is unknown, go through returnToLive, which knows
      // whether a live page exists.
      unpin() {
        const line = this.refLine;
        if (!line || line === (this.defaultBranch || 'main')) return this.returnToLive();
        this.goToRef(line);
      },
      // The badge's tap: redraw at the branch's tip.
      goNewer() {
        const n = this.newer;
        if (!n) return;
        this.goToRef(n.target);
      },

      // ── The compare bar: the second ref ──────────────────────────────────
      //
      // The surface showing the file does not decide what it is compared
      // against; this does, and it says so on one channel the way the deck
      // says what it is showing on another. Two globals and two events, no
      // reference held in either direction.
      //
      // The announced base is a SHA (a changeset's merge base) with a display
      // name beside it, so the pair travels: `base` is what a client fetches,
      // `baseName` is what a reader is told. An override is a branch, where
      // the two are the same string.

      get compareName() {
        return this.compareRef || this.subjectBaseName || this.subjectBase || '';
      },
      // What the file surface is told, or null for "do not compare".
      get comparePair() {
        if (this.compareOff || !this.subjectBase) return null;
        if (this.compareRef) return { base: this.compareRef, baseName: this.compareRef };
        return { base: this.subjectBase, baseName: this.subjectBaseName || this.subjectBase };
      },
      // The rows worth offering, which is the ref bar's list minus the ref you
      // are already on: a file compared against itself is the one answer known
      // in advance.
      get compareTargets() {
        return this.visibleBranches.filter(b => b.name !== this.viewingRef);
      },

      toggleCompareMenu() {
        this.compareMenu = !this.compareMenu;
        if (this.compareMenu) { this.refMenu = false; this.commitMenu = false; this.loadPageBranches(); }
      },
      // '' means the announced base, which is also how the reader comes back
      // from an override without having to remember what it was.
      compareWith(name) {
        this.compareMenu = false;
        this.compareRef = name || '';
        this.compareOff = false;
        this.publishCompare();
      },
      compareStop() {
        this.compareMenu = false;
        this.compareOff = true;
        this.publishCompare();
      },
      // The global is for a surface that mounts later (the next deck slide);
      // the event is for the ones already mounted. Same pair, same reasoning,
      // as __tossSubject and toss-subject in the other direction.
      // `off` is a field rather than a null payload, because null already
      // means "nobody has published anything" to a card reading the global at
      // mount, and a deck that has just opened must not read the previous
      // deck's silence as an instruction.
      publishCompare() {
        const c = this.comparePair;
        const detail = { repo: this.repo, ref: this.viewingRef, off: !c,
                         base: c ? c.base : '', baseName: c ? c.baseName : '' };
        window.__compareRef = detail;
        window.dispatchEvent(new CustomEvent('web-tools:compare-ref', { detail }));
      },

      // ── The width half of the same question ──────────────────────────────
      // Reachable wherever there is a frame to size, or an address that can
      // make one. The second half is the same allowlist tossUrl already
      // enforces, so a page from a repo the renderer will not serve gets no
      // width bar at all rather than four buttons that do nothing.
      // The test is the LEVER, not viaToss: on the renderer's own empty panel
      // there is no subject yet and viaToss is false, but the frame and its
      // lever are both right there, and a width set before a render is simply
      // the width the next render arrives at.
      get widthReachable() {
        return typeof window.__tossWidth === 'function' || !!this.tossUrl;
      },

      setWidth(w) {
        if (w === this.frameWidth) return;
        // Inside a toss the frame is already the viewport: resize it and the
        // subject re-lays out in place, no navigation and nothing reloaded.
        if (typeof window.__tossWidth === 'function') {
          this.frameWidth = window.__tossWidth(w);
          return;
        }
        // Outside one, the only honest answer is a frame, so go get one.
        const url = this.widthUrl(w);
        if (!url) return;
        this._handOffDrawer();
        location.href = url;
      },

      // The toss address for this page at a given width. ?w= rides the
      // RENDERER's query, beside ?lib= and outside the #gh= address: the
      // fragment says what to show, the query says how. Inside the address it
      // would be read as part of the PAGE's own query and handed to the page,
      // which is not what asked for it.
      widthUrl(w) {
        const base = this.tossUrl;
        if (!base) return '';
        const cut = base.indexOf('#');
        const head = cut < 0 ? base : base.slice(0, cut);
        const frag = cut < 0 ? '' : base.slice(cut);
        return head + (w ? '?w=' + w : '') + frag;
      },

      // ── The path picker: render any file, not just this one ─────────────
      // The drawer's whole subject is rendering a file at a ref. The ref half
      // has a picker; this is the other half. It reuses the app's tap-through
      // selector rather than growing a second tree walker, which is also why
      // path-picker gained an injectable GH: its one hidden dependency was
      // Alpine's browser store, and the fab mounts on pages that have none.

      _picker(name = 'picker') {
        const host = this.$refs && this.$refs[name];
        if (!host) return null;
        // NOT firstElementChild. The mount is behind a keyed loop, and Alpine
        // leaves the <template> in the DOM and inserts the content AFTER it,
        // so the first child is the template and carries no instance. Read the
        // children for the one that published itself instead, which is what
        // path-picker's own contract offers (__pathPicker on its root).
        for (const el of host.children) if (el.__pathPicker) return el.__pathPicker;
        return null;
      },
      get pickerOpen() { const p = this._picker(); return !!(p && p.open); },
      get repoPickerOpen() { const p = this._picker('repoPicker'); return !!(p && p.open); },
      togglePicker() {
        const p = this._picker();
        if (!p) return;
        this.ghMenu = false;
        this.refMenu = false; this.commitMenu = false;
        const other = this._picker('repoPicker');
        if (other) other.open = false;
        p.toggle();
      },
      toggleRepoPicker() {
        const p = this._picker('repoPicker');
        if (!p) return;
        this.ghMenu = false;
        this.refMenu = false; this.commitMenu = false;
        const other = this._picker();
        if (other) other.open = false;
        p.toggle();
      },
      filePickerOptions() {
        const cut = (this.path || '').lastIndexOf('/');
        return {
          trigger: false, dense: true, gh: () => this.pickerGh(),
          base: { repo: this.repo, ref: this.viewingRef, dir: '' },
          start: cut < 0 ? '' : this.path.slice(0, cut),
        };
      },

      // The picker reads through a GH aimed at the repo on screen. A fresh
      // instance rather than window.gh, since the loader's own ref is the code
      // this page booted, not the ref the viewer is looking at.
      pickerGh() {
        const token = this._savedToken();
        if (!window.GH) return null;
        return new window.GH({ repo: this.repo || this.HUB, ref: this.viewingRef, token });
      },

      // The repository header browses default branches; the file row browses
      // the displayed ref. Every root needs an explicit ref so path-picker
      // cannot inherit the page's code selection or the displayed commit.
      // HEAD remains the default-branch fallback when metadata is unavailable.
      async pickerRoots() {
        const repo = this.repo;
        if (!repo) return [];
        // The owner is dropped when it matches this page's, and only then. In a
        // one-account estate every row would otherwise spend a third of a narrow
        // panel restating the same prefix; where the owner differs it is the
        // most important part of the name and stays.
        const owner = repo.split('/')[0] + '/';
        const short = n => (n.startsWith(owner) ? n.slice(owner.length) : n);
        const gh = this.pickerGh();
        let list = [];
        try { if (gh?.repos) list = await gh.repos('', { quiet: true }) || []; }
        catch (e) { window.__note?.(e, { where: 'kits/fab-refs.js', why: 'The picker offers this repository alone' }); }
        let current = list.find(r => r.full_name === repo);
        if (!current?.default_branch && gh?.req) {
          try { current = await gh.req('/repos/' + repo, { quiet: true }); }
          catch (e) { /* HEAD still reaches the repository's default branch */ }
        }
        const root = (name, ref) => ({ repo: name, ref: ref || 'HEAD', label: short(name) });
        return [root(repo, current?.default_branch), ...list
          .filter(r => r.full_name && r.full_name !== repo)
          .map(r => root(r.full_name, r.default_branch))];
      },

      // A picked file is a request to render it, which is the same routing the
      // guide's links get, with one deliberate difference: here EVERY file
      // resolves somewhere. openTarget stays conservative because it is
      // re-aiming links somebody else wrote, and turning a source link into a
      // viewer would be presumptuous; a file the viewer just chose in a picker
      // labelled "render" carries no such doubt, so an unrecognized extension
      // opens in the data view (which reads anything, as code when it must).
      async renderPicked(detail) {
        const p = this._picker();
        if (p) p.open = false;
        if (!detail || !detail.path) return;
        if ((detail.repo != null && detail.repo !== this.repo)
            || (detail.ref != null && detail.ref !== this.viewingRef)) return;
        return this._renderPickedAt(this.repo, this.viewingRef, detail.path);
      },
      async renderRepoPicked(detail) {
        const p = this._picker('repoPicker');
        if (p) p.open = false;
        if (!detail || !detail.path) return;
        const repo = detail.repo || this.repo;
        const ref = detail.ref || 'HEAD';
        return this._renderPickedAt(repo, ref, detail.path);
      },
      async _renderPickedAt(repo, ref, path) {
        const context = this.repo + '@' + this.viewingRef;
        // renderTarget's kit may not be here yet; see renderAtRef.
        if (!window.GuideRender) await this._needGuideKit();
        if (context !== this.repo + '@' + this.viewingRef) return;
        const t = this.renderTarget(repo, ref, path, true);
        if (!t) return;
        // A file change at a pin keeps the branch as its navigation context.
        const branch = repo === this.repo && ref === this.viewingRef && this.refPinned ? this.refLine : '';
        if (branch) {
          const addr = window.RepoAddress.fmt({ repo, ref, branch, path });
          t.url = t.url.replace(t.addr, () => addr);
          t.addr = addr;
          t.branch = branch;
        }
        if (repo === this.repo) this.frameRef = ref || this.viewingRef;
        this.goTarget(t);
      },

      // Where a target goes when the renderer has to be reloaded rather than
      // re-addressed in place. `t.url` is the DURABLE address, hardcoded at
      // github.io so it is worth copying and worth bookmarking; it is the wrong
      // thing to navigate to from inside a running renderer, for two reasons.
      // It drops the renderer's query, so a ?lib= or ?w= the link carried is
      // silently lost on the first pick. And it jumps origins,
      // which is fine in a browser and is not fine in the in-app one, where a
      // cross-origin hop out of the current page is exactly what does not come
      // back. Already on toss-render, only the fragment has to change.
      tossHref(t) {
        if (!t) return '';
        if (!/\/toss-render\.html$/.test(location.pathname)) return t.url;
        return location.origin + location.pathname + location.search +
               '#' + (t.route || 'gh') + '=' + t.addr;
      },

      goTarget(t) {
        if (!t || !t.url) return;
        // An in-document slide is not a page to navigate TO. The reader is
        // somewhere in a set they assembled or a changeset they are walking,
        // and answering "show me this at main" by leaving for a single-file
        // renderer throws away the list, their place in it, and the way back.
        // A surface that can show the file where it stands says so by
        // installing the handle, so it is asked first and its answer is
        // authoritative: false means it cannot show that file, and then this
        // is a real navigation after all.
        //
        // THE HANDLE IS THE CLAIM, not the route name. This read
        // `subjectRoute === 'deck'`, which was the only announcer at the time
        // and made the test look like a whitelist; the second one (the stage,
        // route 'stage') would then have had to either lie about its route or
        // watch its reader be navigated out from under it. A route says which
        // door the file came through, and nothing about it can establish
        // whether the surface can re-address. What establishes that is the
        // surface having installed a handle, which is what is asked here. The
        // route is still required, since a page with no routed subject at all
        // is not showing a file in this document.
        if (this.subjectRoute && typeof window.__deckNavigate === 'function') {
          const a = this._addrParts(t.addr);
          try { if (a && window.__deckNavigate(a)) return; } catch (e) {}
        }
        // The drawer survives the trip, the same as a ref switch: you are
        // stepping through the files a guide names, and the list you are
        // stepping through should still be there on the far side.
        this._handOffDrawer();
        if (this.viaToss) {
          if (!t.route && typeof window.__tossNavigate === 'function') {
            window.__tossNavigate(t.addr); return;
          }
          if (t.route && typeof window.__tossRoute === 'function') {
            window.__tossRoute(t.route, t.addr); return;
          }
        }
        this._go(this.tossHref(t));
      },

      // ── The GitHub menu ─────────────────────────────────────────────────
      // The mark beside the path used to be one link to one blob, which is the
      // narrowest thing GitHub can be asked and left its commits, the branch,
      // and the PR list with no route at all. lib/kits/github-links.js already names
      // that set for the app's sidebar, so the rows come from there and this
      // adds only the two that need a file to mean anything.

      toggleGhMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.refMenu = false; this.commitMenu = false;
        this.ghMenu = !this.ghMenu;
        if (this.ghMenu) this._needGithubLinks();
      },

      // github-links.js is not in the auto-boot set (it is not a component), so
      // it is loaded when the menu opens; ghRows gives the rows it can build
      // itself until then.
      async _needGithubLinks() {
        await this._selfLoad('kits/github-links.js', () => !!window.GithubLinks);
        this.ghRowsTick++;
      },

      get ghRows() {
        this.ghRowsTick;                       // re-read after a lazy load lands
        const repo = this.repo;
        if (!repo) return [];
        const ref = this.viewingRef;
        const G = window.RepoAddress.github;
        const rows = window.GithubLinks
          ? window.GithubLinks.rows(repo, { ref, defaultRef: this.defaultBranch || 'main' })
          : [{ key: 'home', label: 'Repository', icon: 'ph-house', url: G.repo(repo) },
             { key: 'commits', label: 'Commits', icon: 'ph-git-commit', url: G.commits(repo, ref) }];
        // The file rows. They belong here rather than in github-links.js because
        // that module speaks about a REPO; only this drawer knows which file the
        // viewer is standing in.
        const file = this.path ? [
          { key: 'file', label: 'This file', icon: 'ph-file-code',
            url: G.blob(repo, ref, this.path) },
          { key: 'fileCommits', label: 'Commits for this file', icon: 'ph-clock-counter-clockwise',
            url: G.commits(repo, ref, this.path) },
        ] : [];
        return [...file, ...rows];
      },

      get branchPageUrl() {
        // A pin's branch page is its line's: a commit has no branch page.
        return window.RepoAddress.branch(this.repo || this.HUB, this.refLine || this.viewingRef);
      },

      // The branch list is the disambiguator for a slashed ref, and it is
      // already loaded here.
      get knownRefs() {
        return [this.defaultBranch || 'main', ...this.pageBranches.map(b => b.name)].filter(Boolean);
      },
      // Null-safe rather than assumed: these three are called synchronously
      // from the path picker as well as from the guide, and a page whose
      // self-load has not landed yet should get "no opinion" rather than a
      // TypeError inside a click handler.
      splitBlobRef(rest) { return window.GuideRender?.splitBlobRef(rest, this.knownRefs) || null; },
      openTarget(href) { return window.GuideRender?.openTarget(href, this.knownRefs) || null; },
      renderTarget(repo, ref, path, any) {
        return window.GuideRender?.renderTarget(repo, ref, path, any) || null;
      },

      // The toss action. In a toss, re-address the shell at the picked ref in
      // place (toss-render re-fetches, re-stamps the subject, this fab re-adopts).
      // Outside one, go TO the toss: navigate to toss-render at the picked ref,
      // same tab, so the fab rides along and the escape handle brings you back.
      // No bespoke overlay renderer — toss-render is the one renderer now.
      async renderAtRef(refArg) {
        const ref = refArg || this.frameRef || 'main';
        if (this.viaToss) {
          if (!this.repo || !this.path) return;
          // Through renderTarget rather than straight to __tossNavigate, which
          // speaks #gh= only: the subject may be a markdown file the shell is
          // showing through the data route, and switching ITS ref has to come
          // back through that same route or the shell would try to mount a
          // .md as a page. One routing table decides, here as everywhere.
          //
          // The table is in the guide kit, which a toss shell (fab.js alone,
          // no pre-build) has only once the drawer has rendered a PR guide.
          // Before that renderTarget answered null and this did nothing: the
          // newer badge's tap and its menu row, reported 2026-10-29, and the
          // branch dropdown alike. So it waits for the kit, and only when the
          // kit is missing, so a shell that has it still re-addresses at once.
          if (!window.GuideRender) await this._needGuideKit();
          const t = this.renderTarget(this.repo, ref, this.path, true);
          if (t) this.goTarget(t);
          return;
        }
        if (this.tossUrl) { this._handOffDrawer(); location.href = this.tossUrl; }
      },
    };
  },
};
