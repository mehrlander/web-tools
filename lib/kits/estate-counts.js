// kits/estate-counts.js: Sessions' Counts tab (window.EstateCounts): branches a session,
// sessions a branch, and the states sessions closed in.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateCounts = {
  members() {
    return {
      // ── The relation, as arithmetic ─────────────────────────────────────
      // The list answers "what happened". This answers "what shape is this",
      // which no row can: that the relation is a FAN (a session holds several
      // branches; a branch holds one session), which is the whole reason the
      // list nests this way round rather than the other.
      // What the join reached, for the Counts tab, whose histograms are the join.
      get sessionJoinNote(){
        const st = this.sessionTree.stats;
        return window.plural(st.viaAgent, 'branch reaches', 'branches reach') + ' a session record through the record\'s own session URL, '
             + st.viaName + ' through the branch name alone, '
             + st.stub + ' through a commit trailer with no record behind it, and '
             + window.plural(st.orphan, 'reaches', 'reach') + ' no session at all. A branch nothing places is unattributed, not sessionless.';
      },
      // ── How the estate's sessions END ────────────────────────────────────
      // The third histogram, and the only one of the three that counts
      // something a session SAID rather than something it committed. Over the
      // vocabulary's own order, not by count, for the reason the chips are:
      // the order runs from wanting something to finished, so the bars read as
      // a distribution along that scale.
      //
      // Two rows the other histograms have no analogue for, and both are
      // absences rather than states, which is why they sit under a rule at the
      // bottom instead of taking a bar in the ordering: a session that did not
      // close in the convention's shape, and a row summarised before the field
      // existed. Only the second is a gap a refresh closes, and keeping them
      // apart is the whole point of drawing them at all.
      get countsClosingStates(){
        const V = window.RepoSessionsCache?.ROW_V;
        const rows = this.shownSessionRows;
        const by = new Map();
        let none = 0, behind = 0;
        for (const r of rows) {
          if (r.state) by.set(r.state, (by.get(r.state) || 0) + 1);
          else if (V && r.v && r.v !== V) behind++;
          else none++;
        }
        const bars = this.SESSION_STATE_ORDER.filter(k => by.has(k))
          .map(k => ({ key: k, n: by.get(k),
                       mark: (this.SESSION_STATE[k] || [])[0] || '',
                       note: (this.SESSION_STATE[k] || [])[1] || '' }));
        const top = Math.max(1, ...bars.map(b => b.n), none, behind);
        const pct = n => Math.round((n / top) * 100);
        return {
          bars: bars.map(b => ({ ...b, pct: pct(b.n) })),
          none: { n: none, pct: pct(none) },
          behind: { n: behind, pct: pct(behind) },
          read: rows.length - none - behind,
          total: rows.length,
        };
      },
      // The two histograms that carry the argument: branches per session has a
      // long tail, sessions per branch does not.
      tally(counts){
        const c = {};
        for (const n of counts) c[n] = (c[n] || 0) + 1;
        const rows = Object.keys(c).map(Number).sort((a, b) => a - b).map(k => ({ k, n: c[k] }));
        const max = Math.max(1, ...rows.map(r => r.n));
        // A floor of 2%, so the row that holds ONE (the branch worked across
        // two sessions) draws a mark rather than nothing at all.
        return rows.map(r => ({ ...r, pct: Math.max(2, Math.round(r.n / max * 100)) }));
      },
      get countsBranchesPerSession(){
        return this.tally(this.shownSessionRows.map(r =>
          (r.repos || []).filter(x => x.branch && x.branch !== 'main').length));
      },
      get countsSessionsPerBranch(){
        return this.tally(this.allBranchRows.map(b => (b.sessions || []).length));
      },
      // Counted off the second histogram, so the words cannot say otherwise.
      // A branch is placed once (sessionTree), whatever its sessions number.
      get countsNestNote(){
        const n = this.countsSessionsPerBranch.reduce((s, r) => s + (r.k > 1 ? r.n : 0), 0);
        return 'A session can hold many branches, so the list nests branches under sessions. '
             + (n ? window.plural(n, 'branch was', 'branches were') + ' worked by more than one session; '
                  + (n === 1 ? 'it is' : 'each is') + ' listed once, under one of them.'
                  : 'No branch here was worked by more than one.');
      },
    };
  },
  seats() {
    return {
      counts: `
            <!-- ── Counts: the argument as arithmetic ─────────────────────── -->
            <div x-show="authed && sessionTab === 'counts'" class="flex flex-col gap-5" data-pattern="figure" data-diagram="sessions-counts-bars">
              <div>
                <h3 class="text-base font-medium">Branches per session</h3>
                <p class="text-base text-base-content/50 mb-2">
                  From the session records: the repo-branches a session committed to.</p>
                <template x-for="r in countsBranchesPerSession" :key="r.k">
                  <div data-shown="content" class="flex items-center gap-2 text-base">
                    <span class="w-6 text-right tabular-nums text-base-content/50" x-text="r.k"></span>
                    <div class="h-4 rounded-sm bg-primary/70" :style="'width:' + r.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="r.n"></span>
                  </div>
                </template>
              </div>
              <div>
                <h3 class="text-base font-medium">Sessions per branch</h3>
                <p class="text-base text-base-content/50 mb-2">
                  From the branch crawl: sessions read off each branch's commit trailers.</p>
                <template x-for="r in countsSessionsPerBranch" :key="r.k">
                  <div data-shown="content" class="flex items-center gap-2 text-base">
                    <span class="w-6 text-right tabular-nums text-base-content/50" x-text="r.k"></span>
                    <div class="h-4 rounded-sm bg-secondary/70" :style="'width:' + r.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="r.n"></span>
                  </div>
                </template>
              </div>
              <!-- The third histogram, and the one that is not about the
                   join. The two above count what a session COMMITTED; this
                   counts what it said it was leaving, which is the axis the
                   list's glyph column draws one row at a time. -->
              <div x-show="countsClosingStates.total">
                <h3 class="text-base font-medium">How sessions ended</h3>
                <p class="text-base text-base-content/50 mb-2">
                  The closing state each session's own reply ended in, read off the record.
                  Ordered as the vocabulary is, from wanting something to finished.</p>
                <template x-for="b in countsClosingStates.bars" :key="b.key">
                  <div class="flex items-center gap-2 text-base" :data-title-tip="b.note">
                    <span class="w-6 text-right leading-none" x-text="b.mark"></span>
                    <div class="h-4 rounded-sm bg-accent/70" :style="'width:' + b.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="b.n"></span>
                  </div>
                </template>
                <!-- The two absences, under a rule, because neither is a state
                     and putting either in the ordering above would say it was
                     one. They differ in the only way that matters here: a
                     refresh closes the second and can do nothing about the
                     first.

                     Their rows are shaped exactly like the bars above, symbol
                     then bar then count, so the lengths stay comparable; the
                     words go in a legend under them rather than trailing each
                     bar, where at 430px they wrapped to two lines and pushed
                     the bar off its own scale. -->
                <div class="mt-2 pt-2 border-t border-base-300 flex flex-col gap-0.5">
                  <div x-show="countsClosingStates.none.n" class="flex items-center gap-2 text-base"
                       data-title-tip="No closing state: a conversation captured on the Lenovo, or a reply that ended in none. No refresh will change it.">
                    <span class="w-6 text-right text-base-content/30 leading-none">–</span>
                    <div class="h-4 rounded-sm bg-base-content/20" :style="'width:' + countsClosingStates.none.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="countsClosingStates.none.n"></span>
                  </div>
                  <div x-show="countsClosingStates.behind.n" class="flex items-center gap-2 text-base"
                       data-title-tip="Not read yet: summarised before the field existed. Tap “checked” above to read these.">
                    <span class="w-6 text-right text-base-content/30 leading-none">◌</span>
                    <div class="h-4 rounded-sm bg-warning/40" :style="'width:' + countsClosingStates.behind.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="countsClosingStates.behind.n"></span>
                  </div>
                </div>
                <p class="text-base text-base-content/40 mt-2">
                  <span class="text-base-content/30">–</span> closed in no state ·
                  <span class="text-base-content/30">◌</span> summarised before the field existed;
                  a tap on “checked” above reads them.
                  <span x-text="countsClosingStates.read"></span> of
                  <span x-text="countsClosingStates.total"></span> name a state, taken from the newest
                  reply that carries one rather than the last.</p>
              </div>

              <div class="rounded-lg bg-base-200/50 p-3 text-base">
                <p class="font-medium mb-1">Why the list nests this way</p>
                <p class="text-base-content/70" x-text="countsNestNote"></p>
                <p class="text-base-content/70 mt-2" x-text="sessionJoinNote"></p>
                <p class="text-base-content/50 mt-2">
                  The zero row of the second histogram is not a claim that no session made those
                  branches. It is the count of branches whose commits carry no trailer.</p>
              </div>
            </div>`,
    };
  },
};
