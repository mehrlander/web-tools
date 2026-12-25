// kits/estate-branches.js: the Branches list (window.EstateBranches): its scopes, windows
// and filters, the cards, and the list beside an open branch.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateBranches = {
  members({ memo }) {
    return {
      get openRowsShown(){ return this.openRows.slice(0, this.branchShowN); },
      // ── Scope: which `group`s the list shows ─────────────────────────────
      // The second axis, beside the repo filter.
      // `lead` is the condition neighbouring chips share, drawn once at the head
      // of their tray. Stranded and Landed are the scan's verdict, which
      // only branches older than the crawl's recent line get. Without the word,
      // Landed read as the place for the merged branches the cards show, most
      // of which are recent and so have no verdict at all.
      BRANCH_SCOPES: [
        // Recent leads and is the default: the view's question is "what am I
        // working on", and the window control renders under Recent alone.
        { key: 'active', label: 'Recent', icon: 'ph-pulse',
          note: 'Committed inside the window below, whatever became of it.' },
        // Named for both halves of what it holds. As "Open" under the pull
        // request's icon, it read as a count of open pull requests, and most
        // of what it holds is stranded work with none.
        { key: 'open', label: 'In flight', icon: 'ph-circle-half',
          note: 'Work in flight at ANY age: an open PR, or content the scan found nowhere on the default branch. The window does not narrow this, since an open PR from three months ago is still open work.' },
        { key: 'stranded', label: 'Stranded', icon: 'ph-warning-circle', lead: 'older',
          note: 'Older branches holding content that exists nowhere on the default branch.' },
        { key: 'landed', label: 'Landed', icon: 'ph-check-circle', lead: 'older',
          note: 'Older branches whose content is on the default branch. Likely history, and the set a cleanup pass deletes.' },
        // A closed-unmerged branch is work someone decided against, which the
        // content scan cannot see: abandoned work is landed nowhere, so there
        // it hides among the stranded.
        { key: 'abandoned', label: 'Abandoned', icon: 'ph-x-circle',
          note: 'Branches whose pull request was closed without merging: work that was decided against, still sitting in the branch list.' },
        // The one scope about the other pane's reach. Most of these name a
        // session in their commit trailer that the recorder's store never
        // held, so the branch row is the only account of the work.
        { key: 'unrecorded', label: 'No session record', icon: 'ph-clock-counter-clockwise',
          note: 'No session record stands behind these. The Sessions pane can name them and cannot describe them, so this row is the only account of what they are.' },
        { key: 'found', label: 'Findings', icon: 'ph-plant',
          note: 'Branches an open tending finding concerns, by the branch or the pull request it heads. Each row says what was found; the Tending view is where it is read and handled.' },
        { key: 'all', label: 'All', icon: 'ph-list-bullets',
          note: 'Every branch the crawl scanned, in every group.' },
      ],
      setBranchLayout(k){
        if (this._strip) this.closeDetail();
        this.branchTab = k === 'table' ? 'table' : 'cards';
        window.__app?.goBranchesTab?.(this.branchTab === 'table' ? 'table' : '');
      },
      setBranchWindow(d){ window.__app?.setBranchWindow?.(d); },
      // The window unit is days throughout (daysOf is fractional, so a sub-day
      // window filters correctly); only the label speaks in hours.
      windowLabel(d){ return d < 1 ? Math.round(d * 24) + 'h' : d + 'd'; },
      // How many recent branches each window step would keep, on the step
      // itself, so a reader sees what a wider one adds before choosing it.
      windowCount(d){
        return this.queriedBranchRows.filter(r => r.group === 'active' && this.daysOf(r) <= d).length;
      },
      // The scope chips, each with its live count off the full list. A fixed
      // set, unlike the repo chips: a scope that is empty right now is still
      // worth naming (an empty Stranded is an answer), and a fixed row keeps
      // each scope in the same place from visit to visit.
      get branchScopes(){
        const all = this.queriedBranchRows;
        // Two counts wait on a store of their own, and before it lands every
        // branch reads as unrecorded and none as found. Null shows as an ellipsis.
        const owed = { unrecorded: !this.sessionRows_.length,
                       found: !this.notesRead && !this.noteItems.length };
        return memo('branchScopes', [Alpine.raw(this.allBranchRows), this.activityQuery.trim(), this.branchWindow, Alpine.raw(this.sessionRows_),
          Alpine.raw(this.openFindings), owed.unrecorded, owed.found, Math.floor(Date.now() / 60000)], () => {
          const reach = owed.unrecorded ? null : this.sessionReach;
          return this.BRANCH_SCOPES.map(s => ({ ...s, count: owed[s.key] ? null : all.filter(r => this.inScope(r, s.key, reach)).length }));
        });
      },
      get branchScopeGroups(){
        const out = [];
        for (const s of this.branchScopes) {
          const last = out.at(-1);
          if (s.lead && last?.lead === s.lead) last.scopes.push(s);
          else out.push({ key: s.key, lead: s.lead || '', scopes: [s] });
        }
        return out;
      },
      get scopeMeta(){ return this.BRANCH_SCOPES.find(s => s.key === this.branchScope) || this.BRANCH_SCOPES[0]; },
      branchAccent(row){
        const s = this.branchState(row);
        return s === 'ready' ? 'border-success bg-success/10'
             : s === 'draft' ? 'border-warning bg-warning/10'
             // Merged is finished work, so it is marked and then gets out of
             // the way; a closed-unmerged branch is the one that wants a second
             // look, which is the only reason a warning tint is spent here.
             //
             // VIOLET, not blue, and the reason is that three vocabularies have
             // to agree about this one state: Claude Code's own session list
             // marks a merged branch purple, GitHub has meant purple by it for
             // years, and the conventions' closing states spend 🟣 on exactly
             // this. It was `primary` until 2026-08-16, which winter renders a
             // saturated blue, so this list was the only one of the three
             // disagreeing, and it disagreed with its own detail view too
             // (branch-brief's prStateClass has always said badge-secondary).
             // Moving it also frees blue, which in a row otherwise means
             // "interactive": the route chips, every hover, the lit filter.
             // The hue stays on the rail and leaves the fill, as on the tile
             // below: a day's list is mostly merged, and filled violet it
             // outweighed the open work.
             : s === 'merged' ? 'border-secondary/40 bg-base-100'
             : s === 'closed' ? 'border-error/40 bg-error/10'
             // The last two states are both plain, and they are NOT the same
             // claim: nopr says the index looked and there is no PR, unknown
             // says the index cannot see this far back. branchState goes to
             // some trouble to keep them apart and this rendered them
             // identically, so the distinction died at the last step. A DASHED
             // rail carries it: the row is otherwise unchanged, and a broken
             // line reads as "nothing established here" without spending a
             // hue, which is right for a state that is an absence of
             // knowledge rather than an outcome. Borrowed from Claude Code's
             // own session list, where a dashed ring marks a session with no
             // branch at all; near enough, both being absences, though ours
             // is "cannot see" rather than "is not there".
             : s === 'unknown' ? 'border-base-300 border-dashed bg-base-100'
             : 'border-base-300 bg-base-100';
      },
      get freshCount(){ return Object.keys(this.freshRows).length; },
    };
  },
  seats(shared) {
    const { agePill, chipLit, crawlBar, crawlLine, estatePill, moreButton, partPane, readFailure, signedOut } = shared, branchRowBody = window.EstateBranchRow.body(shared);
    return {
      branches: `
            <!-- No pane header: the pill row above names this pane. -->
            <!-- The determinate bar: repos finished over repos total, nothing
                 smoothed in between. It is what turns a long wait from "hung"
                 into "two thirds through". -->
            ${crawlBar('activity', 'activityBusy')}
            ${signedOut('Open branches live in the private registry.')}

            <!-- ── Scope chips ───────────────────────────────────────────────
                 The list's first axis: which of the scan's groups to show
                 (see BRANCH_SCOPES). A fixed row, unlike the repo chips below
                 it, since an empty scope is still an answer and a stable
                 position is worth more here than a tight row. Each carries its
                 count off the FULL list, so the row doubles as the estate's
                 whole branch list, and its tooltip carries the definition, so no
                 prose sits on the page. -->
            <div x-show="authed" class="flex items-center gap-2 mb-2 max-sm:flex-wrap">
              <!-- The layout switch: Cards (the default, no &tab=) or Table
                   (&tab=table), over the same rows. First in the row, as the
                   Sessions view's opens the row under its tabs, so the scope chips
                   scroll to its right rather than under it. -->
              <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="radiogroup" aria-label="Layout" data-slot="frame:branch-layout" data-at="branch-layout">
                <template x-for="v in [
                    { key: 'cards', label: 'Cards', icon: 'ph-cards', note: 'Each branch as a card, with its PR, its sessions and its links' },
                    { key: 'table', label: 'Table', icon: 'ph-table', note: 'The same branches as a sortable table with a filter under every column' },
                  ]" :key="v.key">
                  <button role="radio" @click="setBranchLayout(v.key)" :data-at="'branch-layout-' + v.key" :data-title-tip="v.note" :data-title-tip-lead="v.label"
                          :aria-checked="branchTab === v.key" :aria-label="v.label"
                          class="flex flex-none items-center gap-1.5 px-2 sm:px-3 py-1 rounded-md text-base font-medium transition-colors"
                          :class="branchTab === v.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph text-lg" :class="v.icon"></i><span class="hidden sm:inline" x-text="v.label"></span></button>
                </template>
              </div>
              <!-- A row of its own on a phone, where the reading beside it left
                   room for one chip of the eight. -->
              <div x-show="!activityLoading" data-slot="frame:count-chips" data-at="branch-scopes"
                   class="flex items-center gap-1.5 min-w-0 -mx-1 px-1 pb-0.5 overflow-x-auto max-sm:order-last max-sm:w-full">
                <template x-for="g in branchScopeGroups" :key="g.key">
                  <!-- Chips that share a condition share a tray, with the word
                       for it at its head. -->
                  <span class="shrink-0 flex items-center gap-1.5 rounded-full" :class="g.lead ? 'bg-base-200/50 pl-2.5' : ''" role="group" :aria-label="g.lead || null">
                    <span x-show="g.lead" class="text-sm text-base-content/60" x-text="g.lead"></span>
                    <template x-for="s in g.scopes" :key="s.key">
                      <button @click="branchScope = s.key" :data-title-tip="s.note"
                              class="${estatePill} transition-colors"
                              :class="${chipLit("branchScope === s.key")}">
                        <i class="ph text-base" :class="s.icon"></i>
                        <span x-text="s.label"></span>
                        <span class="font-mono opacity-60" x-text="s.count ?? '…'"></span></button>
                    </template>
                  </span>
                </template>
              </div>
              <!-- The branch cache's age, at the end of its own reach row. The
                   crawl's determinate bar stays above the list, where the
                   reader watching it is watching the list fill; this is the
                   reading, and the pill spins with the bar. -->
              <div class="ml-auto shrink-0 flex items-center gap-2">
                ${crawlLine('activity', 'activityBusy')}
                ${agePill('activity', "['activity']", 'Branches', 'freshCount', '', '', true)}
              </div>
            </div>

            <!-- ── The window, on Recent only ────────────────────────────────
                 Recent is the one scope that asks a question about TIME, so it
                 is the one that gets a window. In flight is a state (an open PR, or
                 content found nowhere on the default branch), and an open PR
                 from three months ago is still open work, so narrowing it by
                 age would hide the rows it exists to show.

                 This filters rows the crawl already stored; it does not
                 reclassify. Every row carries its date, so narrowing is free
                 and honest, while WIDENING past the crawl's classifier line
                 cannot invent rows it never stored. -->
            <div x-show="authed && branchScope === 'active'" data-slot="frame:filter-switch" data-at="branch-window"
                 class="flex items-center gap-1.5 mb-2 text-sm">
              <span class="text-base-content/50 shrink-0 sm:w-16">within</span>
              <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                <template x-for="d in [1/24, 1, 3, 7]" :key="d">
                  <button @click="setBranchWindow(d)"
                          class="px-2 py-0.5 rounded-md font-medium transition-colors"
                          :class="branchWindow === d ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                          ><span x-text="windowLabel(d)"></span>
                    <span class="font-mono opacity-60" x-text="windowCount(d)"></span></button>
                </template>
              </div>
            </div>

            <!-- ── Repo filter chips ─────────────────────────────────────────
                 Every row already names its repo, so these buy focus rather
                 than identification: narrow a cross-repo list to the one repo
                 in question. Only repos that HAVE open rows get a chip (the
                 estate is larger than the set with work in flight, and a row
                 of zeroes says nothing), and the row hides entirely below two
                 of them, since a filter with one option is furniture. It
                 scrolls sideways rather than wrapping, which is what keeps a
                 second row of controls from pushing the first branch off the
                 screen. -->
            <!-- ── Assistant filter chips ─────────────────────────────────── -->
            <div x-show="authed && !activityLoading && openAssistants.length > 1" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-2 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <span class="shrink-0 text-sm text-base-content/50 sm:w-16">assistant</span>
              <button @click="openAssistantFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("!activeAssistantFilter")}">
                All</button>
              <template x-for="a in openAssistants" :key="a.key">
                <button @click="openAssistantFilter = (activeAssistantFilter === a.key ? '' : a.key)" :data-title-tip="a.label"
                        class="${estatePill} transition-colors"
                        :class="${chipLit("activeAssistantFilter === a.key")}">
                  <span class="flex shrink-0" x-html="window.assistantMark?.svg(a.key, { cls: 'w-3.5 h-3.5 shrink-0', showHuman: true })"></span>
                  <span x-text="a.label"></span>
                  <span class="font-mono opacity-60" x-text="a.count"></span></button>
              </template>
            </div>
            <div x-show="authed && !activityLoading && openRepos.length > 1" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <span class="shrink-0 text-sm text-base-content/50 sm:w-16">repo</span>
              <button @click="openRepoFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("!activeRepoFilter")}">
                All</button>
              <template x-for="r in openRepos" :key="r.repo">
                <button @click="openRepoFilter = (activeRepoFilter === r.repo ? '' : r.repo)" :data-title-tip="r.repo"
                        class="${estatePill} transition-colors"
                        :class="${chipLit("activeRepoFilter === r.repo")}">
                  <span class="font-mono" x-text="r.short"></span>
                  <span class="font-mono opacity-60" x-text="r.count"></span></button>
              </template>
            </div>

            <div x-show="authed && activityLoading" class="flex justify-center py-16">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>

            ${readFailure('activity', 'branch')}
            <div x-show="authed && !activityLoading && !activityReadError && !openBranches.length"
                 class="rounded-xl bg-base-200/40 p-4 text-base text-base-content/60 max-w-lg">
              <span x-text="'Nothing in ' + scopeMeta.label + '.'"></span>
              <span x-show="!allBranchRows.length"> The branch cache is empty. “checked” above opens its State row, which has Refresh.</span>
              <span x-show="allBranchRows.length && !activityQuery.trim()" x-text="' ' + scopeMeta.note"></span>
              <span x-show="allBranchRows.length && activityQuery.trim() && !queriedBranchRows.length"
                    x-text="' No branch matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
              <span x-show="activityQuery.trim() && queriedBranchRows.length">
                <span x-text="' ' + window.plural(queriedBranchRows.length, 'branch matches', 'branches match') + ' outside this view.'"></span>
                <button type="button" class="link link-primary" @click="showQueryIn('branches')">Show all</button></span>
            </div>

            <!-- One row per live branch. A colored left rail plus faint tint
                 carries PR state (like the console's level rail); the branch name
                 is the highlight and opens it here. -->
            <!-- data-pattern and data-part declare this a List and name its
                 parts (data/ui-units/codebook.md, "Declaring a pattern in
                 markup"); nothing at runtime reads them. -->
            <div x-show="authed && openBranches.length && branchTab !== 'table' && !branchStrip" class="flex flex-col gap-2"
                 x-ref="branchCards" data-pattern="list" data-part="list">
              <!-- Paged like the session list, for the same reason: All held
                   1,123 rows on the live store, each a full branch row. -->
              <!-- Raised while its session menu is open: the hover filter
                   makes the row a stacking context, and the next row would
                   otherwise paint over the menu. -->
              <template x-for="row in openRowsShown" :key="row.repo + '/' + row.name">
                <div class="rounded-lg border-l-4 pl-3 py-2 transition-colors hover:brightness-[1.02] has-[details[open]]:relative has-[details[open]]:z-30"
                     :class="branchAccent(row) + (branchIsOpen(row) ? OPEN_ROW : SHUT_ROW)"
                     :aria-current="branchIsOpen(row) ? 'true' : null" data-part="item">
                  ${branchRowBody()}
                </div>
              </template>
              ${moreButton('openRowsShown.length', 'openRows.length', 'branchShowN += LIST_PAGE', 'branchShowN >= LIST_PAGE && ')}
            </div>

            <!-- ── Strip: one branch open beside the list ───────────────────
                 Opening a branch from Cards or Table shows it here: a compact
                 list of the rows it was opened from, beside the branch at 980px
                 of pane and over it narrower (kits/linked-swiper.js,
                 html-style rule 11), as Inquiries, Research and Rendered show
                 theirs. The slide is the deck's own branchBrief, mounted by the
                 same render, and its facts row goes into the strip's head row
                 through the kit's setChrome handle; the head's door opens the
                 takeover deck as a full view. All branches, Escape and Back
                 return to the list where it was left. History: wide Cards
                 only, beside a takeover elsewhere, on the owner's go-ahead of
                 2026-12-13 (inquiry sessions-list-table-0pgckp); every width
                 and both layouts since 2026-12-17. -->
            <div x-show="authed && branchStrip" x-cloak class="flex flex-col gap-2 min-w-0"
                 data-at="branch-strip" @keydown.escape.window.capture="escapeStrip('branches')">
              <div class="flex items-center gap-2">
                <button type="button" @click="closeStrip('branches')" class="btn btn-ghost btn-sm gap-1.5 text-base"
                        data-at="branch-strip-close" data-title-tip="Back to all branches (Esc)">
                  <i class="ph ph-caret-left"></i><span>All branches</span></button>
                <span class="font-mono text-sm text-base-content/50 tabular-nums"
                      x-text="window.plural(branchStripRows.length, 'branch', 'branches')"></span>
              </div>
              <div x-ref="bStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
                <div x-ref="bStripList" role="listbox" aria-label="Branches" class="max-sm:px-4">
                  <template x-for="r in branchStripRows" :key="r.repo + '/' + r.name">
                    <div :data-brow="r.repo + '@' + r.name" role="option" tabindex="-1" aria-selected="false"
                         class="cursor-pointer border-l-4 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary"
                         :class="branchAccent(r)" :data-title-tip="r.repo + ' / ' + r.name">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="font-mono text-sm font-semibold truncate" x-text="branchShort(r.name)"></span>
                        <span x-show="rowPR(r)" class="ml-auto flex-none flex items-center gap-1 font-mono text-xs text-base-content/60">
                          <i x-show="branchLineMark(r)" class="ph" :class="branchLineMark(r) ? branchLineMark(r).icon + ' ' + branchLineMark(r).cls : ''"></i>
                          <span x-text="'#' + rowPR(r)?.number"></span></span>
                      </div>
                      <div class="flex items-center gap-1 min-w-0 font-mono text-xs text-base-content/50">
                        <span class="inline-flex shrink-0" x-html="repoMarkHtml(r.repo)"></span>
                        <span class="truncate" x-text="repoShort(r.repo)"></span>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-ref="bStripCard"></div>
              </div>
            </div>

            ${partPane('table', 'tableOpen', 'branchTable')}`,
    };
  },
};
