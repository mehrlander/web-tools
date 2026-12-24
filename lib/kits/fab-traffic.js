// kits/fab-traffic.js: the sidebar's Traffic tab, what a page load and its calls cost (window.FabTraffic).
// Three bands, the boot, the API and the browser's stores, and the line the
// collapsed tab keeps. The arithmetic is kits/traffic.js.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabTraffic = {
  joined() {
    // The readout tracks the ledger's running totals (kept by gh-boot apart
    // from the rows, so trimming an old call does not deflate the figure). The
    // boot read is taken once, lazily, since Resource Timing does not change
    // after load; a resource added later (a lazy kit, an image) shows up on the
    // next refresh.
    this._trafficTick();
    this._trafficListener = () => this._trafficTick();
    window.addEventListener('traffic', this._trafficListener);
  },
  left() { window.removeEventListener('traffic', this._trafficListener); },
  seats: () => ({ trafficLine: `
            <!-- Traffic's compact readout: load weight, API calls and remaining quota. -->
            <button x-show="activeTab === 'traffic' && trafficLine" @click="activeTab = 'traffic'; refreshTraffic()"
                    class="shrink-0 w-full flex items-center gap-1.5 px-2.5 py-1 border-b text-left transition-colors"
                    :class="trafficHot ? 'bg-warning/10 border-warning/30 hover:bg-warning/20' : 'bg-base-200/40 border-base-300 hover:bg-base-200'"
                    :data-title-tip="'This load: ' + trafficLoadTitle">
              <i class="ph ph-arrows-down-up text-[13px] shrink-0"
                 :class="trafficHot ? 'text-warning' : 'text-base-content/40'"></i>
              <span class="font-mono text-[12px] tabular-nums truncate"
                    :class="trafficHot ? 'text-warning' : 'text-base-content/60'"
                    x-text="trafficLine"></span>
            </button>`,
    traffic: `
              <!-- TRAFFIC. Three bands, three different questions that all get
                   called "size", kept apart because they do not share a unit:
                   BOOT is what one page load cost (fixed, cacheable, Resource
                   Timing), API is what browsing has spent since (grows, and a
                   rate limit bounds it), STORAGE is what the origin keeps (not
                   traffic at all, so it rides as one line rather than a band).
                   The arithmetic and every honesty rule live in lib/kits/traffic.js;
                   this is only its rendering. -->
              <div x-init="_crumbD('d:traffic')" x-show="activeTab === 'traffic'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div x-show="trafficError" class="text-sm text-base-content/50 italic px-3 py-6 text-center" x-text="trafficError"></div>

                <!-- WHOSE traffic, in a toss. Inspect has carried this caveat
                     since it learned to scan the subject frame, and a tab whose
                     selling point is honest numbers cannot carry less: the
                     shell's weight is not the tossed page's, and reporting one
                     as the other is the exact failure the undisclosed/cached
                     split exists to prevent. Where the subject frame is
                     readable the bands describe the SUBJECT and the shell's
                     cost is named beside it; where it is not (#gz= renders
                     under an opaque origin), the numbers stay the shell's and
                     say so. -->
                <div x-show="viaToss" class="px-2.5 pt-2 flex items-start gap-1.5 text-[12px] text-base-content/50">
                  <i class="ph ph-disc shrink-0 mt-0.5"></i>
                  <span x-show="trafSubject" class="min-w-0">
                    The tossed page, measured inside its frame. The toss-render shell
                    around it cost <span class="font-mono" x-text="fmtB(trafShellWire)"></span> more.
                  </span>
                  <span x-show="!trafSubject" class="min-w-0">
                    These describe the toss-render shell, not the tossed page: its frame
                    could not be read from here.
                  </span>
                </div>

                <template x-if="trafBoot">
                  <div>
                    <div class="px-2.5 pt-2 pb-0.5 flex items-baseline justify-between gap-2">
                      <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Boot</div>
                      <div class="text-[11px] text-base-content/40">this page load</div>
                    </div>
                    <div class="px-2.5 pb-1.5">
                      <!-- When every row withheld its size, the headline says so
                           rather than totalling to a bold 0 B. Same rule as the
                           group rows, applied one level up: it fires for real
                           whenever a page's resources are all cross-origin
                           without Timing-Allow-Origin, and "0 B wire" there is
                           the most confident wrong number the tab could print. -->
                      <div class="font-mono text-[13px] tabular-nums" x-show="trafBoot.undisclosed === trafBoot.count && trafBoot.count">
                        <span class="font-semibold">No sizes disclosed</span><span class="text-base-content/50">, by any of the origins involved</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafBoot.ms)"></span>
                      </div>
                      <div class="font-mono text-[13px] tabular-nums" x-show="!(trafBoot.undisclosed === trafBoot.count && trafBoot.count)">
                        <span class="font-semibold" x-text="fmtB(trafBoot.wire)"></span><span class="text-base-content/50"> wire</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtB(trafBoot.decoded)"></span><span class="text-base-content/50"> decoded</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafBoot.ms)"></span>
                      </div>
                      <!-- The qualifier, never dropped: a total that silently
                           excluded cached and undisclosed rows would read as
                           complete when it is not. -->
                      <div class="text-[11px] text-base-content/50 mt-0.5" x-show="trafBoot.cached || trafBoot.undisclosed">
                        <span x-text="trafBoot.count"></span> resources<span x-show="trafBoot.cached">, <span x-text="trafBoot.cached"></span> from cache</span><span x-show="trafBoot.undisclosed">, <span x-text="trafBoot.undisclosed"></span> not disclosing size</span>
                      </div>
                    </div>

                    <!-- Weight by role. The bar is the answer most of the time:
                         you see which band owns the load without reading a
                         digit. -->
                    <div class="px-2.5 pb-2 space-y-1">
                      <template x-for="g in trafBootGroups" :key="g.group">
                        <div>
                          <!-- A group whose rows all withheld their size reads
                               "not disclosed", never "0 B": the whole band is
                               worthless if an unmeasurable row can pass for a
                               free one. A partial group shows what it knows and
                               says how many rows it could not count. -->
                          <div class="flex items-baseline gap-2 text-[12px]">
                            <span class="flex-1 truncate" x-text="g.label"></span>
                            <span x-show="g.undisclosed && g.undisclosed < g.count"
                                  class="text-[11px] text-base-content/40" x-text="'+' + g.undisclosed + ' n/d'"></span>
                            <span class="font-mono text-[11px] text-base-content/40 tabular-nums" x-text="g.count"></span>
                            <span class="font-mono tabular-nums shrink-0"
                                  :class="g.undisclosed === g.count ? 'text-base-content/40 text-[11px]' : ''"
                                  x-text="g.undisclosed === g.count ? 'not disclosed' : fmtB(g.wire)"></span>
                          </div>
                          <div class="h-1 rounded bg-base-300/60 overflow-hidden mt-0.5">
                            <div class="h-full rounded bg-primary/60" :style="'width:' + trafPct(g.wire) + '%'"></div>
                          </div>
                        </div>
                      </template>
                    </div>

                    <button @click="trafRowsOpen = !trafRowsOpen"
                            class="w-full px-2.5 py-1 flex items-center gap-1.5 text-[12px] text-base-content/50 hover:bg-base-200 transition-colors">
                      <i class="ph text-[13px]" :class="trafRowsOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                      <span x-text="(trafRowsOpen ? 'Hide' : 'Show') + ' all ' + trafBoot.count + ' resources'"></span>
                    </button>
                    <div x-show="trafRowsOpen" class="px-2 pb-2 space-y-0.5">
                      <template x-for="(r, i) in trafBoot.rows" :key="i">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="size-1.5 rounded-full shrink-0"
                                :class="r.state === 'network' ? 'bg-primary/70' : r.state === 'cached' ? 'bg-success/60' : 'bg-base-content/20'"
                                :data-title-tip="r.state"></span>
                          <span class="flex-1 font-mono truncate" :data-title-tip="r.name" x-text="r.short"></span>
                          <span class="font-mono text-[11px] tabular-nums shrink-0"
                                :class="r.state === 'network' ? '' : 'text-base-content/40'"
                                x-text="r.state === 'network' ? fmtB(r.wire) : (r.state === 'cached' ? 'cached' : 'n/d')"></span>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <div class="px-2.5 pt-2 pb-0.5 flex items-baseline justify-between gap-2 border-t border-base-300/60">
                  <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">API</div>
                  <div class="text-[11px] text-base-content/40">since this page opened</div>
                </div>
                <!-- One list, two cuts, because they answer different halves of
                     the question and neither is a superset of the other. WHAT
                     was called (endpoint shape) and WHERE it landed (the repo in
                     the URL). The repo cut is what separates an estate crawl,
                     which touches many repos, from browsing, which touches one,
                     and no amount of endpoint grouping can show that. A toggle
                     rather than two lists: the band is already the tallest thing
                     in the drawer. -->
                <div class="px-2.5 pb-1 flex items-center gap-1" x-show="trafTotals && trafTotals.calls">
                  <template x-for="cut in [['endpoint','by endpoint'],['repo','by repo']]" :key="cut[0]">
                    <button @click="trafCut = cut[0]"
                            class="px-1.5 py-0.5 rounded text-[11px] transition-colors"
                            :class="trafCut === cut[0] ? 'bg-primary/10 text-primary font-semibold' : 'text-base-content/50 hover:bg-base-200'"
                            x-text="cut[1]"></button>
                  </template>
                </div>
                <div x-show="!trafTotals || !trafTotals.calls" class="text-[13px] text-base-content/50 italic px-3 py-3 text-center">
                  No calls yet.
                </div>
                <template x-if="trafTotals && trafTotals.calls">
                  <div>
                    <div class="px-2.5 pb-1.5">
                      <div class="font-mono text-[13px] tabular-nums">
                        <span class="font-semibold" x-text="trafTotals.calls"></span><span class="text-base-content/50" x-text="trafTotals.calls === 1 ? ' call' : ' calls'"></span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtB(trafTotals.wire)"></span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafTotals.ms)"></span><span class="text-base-content/50"> waiting</span>
                      </div>
                      <!-- Writes get their own line, above the caveats rather
                           than among them. A PUT to contents/ is the most
                           consequential thing this library does over a network
                           and it shares an endpoint shape with every file read,
                           so nothing else on this tab would distinguish it. -->
                      <div class="text-[12px] mt-0.5 flex items-center gap-1 text-warning font-semibold" x-show="trafTotals.writes">
                        <i class="ph ph-pencil-simple text-[13px]"></i>
                        <span x-text="trafTotals.writes + (trafTotals.writes === 1 ? ' write' : ' writes')"></span>
                        <span class="font-normal text-base-content/50">to the repository</span>
                      </div>
                      <div class="text-[11px] text-base-content/50 mt-0.5" x-show="trafTotals.unknown || trafTotals.errors || trafTrimmed">
                        <span x-show="trafTotals.unknown"><span x-text="trafTotals.unknown"></span> without a declared length</span><span x-show="trafTotals.unknown && trafTotals.errors">, </span><span x-show="trafTotals.errors" class="text-error"><span x-text="trafTotals.errors"></span> failed</span><span x-show="trafTrimmed">, <span x-text="trafTrimmed"></span> older calls dropped from the list</span>
                      </div>
                      <!-- The exact figure here, not the strip's rounded one:
                           the strip is a glance, this is where you come when
                           the glance worried you. -->
                      <div class="text-[11px] mt-0.5" x-show="trafRate !== null"
                           :class="trafRate !== null && trafRate < 500 ? 'text-warning font-semibold' : 'text-base-content/50'">
                        <span class="font-mono tabular-nums" x-text="trafRateExact"></span> of the hourly rate limit left<span x-show="trafReset" x-text="', resets in ' + trafReset"></span>
                      </div>
                    </div>
                    <!-- Grouped by endpoint shape, which says WHAT KIND of call
                         was made and deliberately does not claim who made it:
                         the endpoints are shared (contents/ by every load and
                         read, by gh-store's writes, and by the config crawl;
                         commits by the crawl, recentFiles and the sidebar), so
                         a count here does not name a subsystem. The write badge
                         is the axis that does separate something, and it
                         separates the consequential thing. Full account, and
                         what caller attribution would cost, in lib/kits/traffic.js. -->
                    <div class="px-2 pb-2 space-y-0.5" x-show="trafCut === 'repo'">
                      <template x-for="g in trafRepos" :key="g.repo">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="flex-1 truncate font-mono" :class="g.named ? '' : 'text-base-content/40 font-sans italic'" x-text="g.repo"></span>
                          <span x-show="g.writes" class="text-warning text-[11px] font-semibold" x-text="g.writes + 'w'"></span>
                          <span x-show="g.errors" class="text-error text-[11px] font-semibold" x-text="g.errors + ' err'"></span>
                          <span class="font-mono text-[11px] text-base-content/50 tabular-nums shrink-0" x-text="g.calls + '×'"></span>
                          <span class="font-mono tabular-nums shrink-0 w-14 text-right"
                                :class="g.unknown === g.calls ? 'text-base-content/40 text-[11px]' : ''"
                                x-text="g.unknown === g.calls ? 'no length' : fmtB(g.wire)"></span>
                        </div>
                      </template>
                    </div>
                    <div class="px-2 pb-2 space-y-0.5" x-show="trafCut === 'endpoint'">
                      <template x-for="g in trafGroups" :key="g.group">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="flex-1 truncate" x-text="g.label"></span>
                          <span x-show="g.writes" class="text-warning text-[11px] font-semibold" x-text="g.writes + 'w'"
                                :data-title-tip="g.writes + ' of these changed something'"></span>
                          <span x-show="g.errors" class="text-error text-[11px] font-semibold" x-text="g.errors + ' err'"></span>
                          <span class="font-mono text-[11px] text-base-content/50 tabular-nums shrink-0" x-text="g.calls + '×'"></span>
                          <span class="font-mono tabular-nums shrink-0 w-14 text-right"
                                :class="g.unknown === g.calls ? 'text-base-content/40 text-[11px]' : ''"
                                x-text="g.unknown === g.calls ? 'no length' : fmtB(g.wire)"></span>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <!-- STORAGE, and the name is the platform's rather than one of
                     ours: the Storage Standard's word, DevTools' word (Application
                     → Storage), and exactly what is being measured (Web Storage
                     plus whatever navigator.storage.estimate reports, which is
                     quota-managed: IndexedDB, Cache API, and nothing else).
                     "Quota" was the other candidate and was rejected because the
                     API band one line up already says "of the hourly rate limit
                     left"; two quotas on one screen is worse than a plain word.
                     It carried a coined heading, Resident, borrowed from OS
                     memory management, and that word spanned two things the
                     platform keeps apart. Under it sat the sentence "what a
                     reload would not have to fetch again", which describes the
                     HTTP CACHE. estimate() cannot see the HTTP cache: measured
                     2026-08-05, 300 KB of cached response moved it 0 to 0, while
                     an IndexedDB write moved it at once. The question that
                     sentence asked is answered one band up, by Boot's cached
                     rows, where it belongs.
                     One line by default, because on the app the honest answer
                     is a few hundred bytes and a heading over that is a promise
                     the band cannot keep. It opens itself where there is mass,
                     which is the handful of pages holding blobs in IndexedDB
                     (pdf-inspect, compression-helper, the data shelf). -->
                <div class="border-t border-base-300/60">
                  <button @click="trafStoreOpen = !trafStoreOpen"
                          class="w-full px-2.5 py-1.5 flex items-center gap-1.5 text-[12px] hover:bg-base-200 transition-colors text-left">
                    <i class="ph text-[13px] text-base-content/40" :class="trafStoreOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                    <span class="text-base-content/50">storage</span>
                    <span class="flex-1 font-mono tabular-nums text-base-content/70 truncate" x-text="trafStoreLine"></span>
                  </button>
                  <div x-show="trafStoreOpen" class="px-2.5 pb-3 space-y-0.5 text-[12px]">
                    <template x-for="s in trafStores" :key="s.name">
                      <div class="flex items-baseline gap-2">
                        <span class="flex-1 truncate" x-text="s.name"></span>
                        <span class="font-mono text-[11px] text-base-content/50 tabular-nums" x-text="s.keys + (s.keys === 1 ? ' key' : ' keys')"></span>
                        <span class="font-mono tabular-nums shrink-0" x-text="fmtB(s.bytes)"></span>
                      </div>
                    </template>
                    <!-- Named databases beat one origin total: "12 MB somewhere"
                         is not actionable, "pdfInspect 12 MB" is. Not every
                         browser exposes the list, so the total stands alone
                         where it does not. -->
                    <template x-for="db in trafDbs" :key="db">
                      <div class="flex items-baseline gap-2">
                        <span class="flex-1 truncate font-mono" x-text="db"></span>
                        <span class="text-[11px] text-base-content/40">IndexedDB</span>
                      </div>
                    </template>
                    <div class="flex items-baseline gap-2" x-show="trafEstimate">
                      <span class="flex-1 truncate">origin storage, all stores</span>
                      <span class="font-mono tabular-nums shrink-0" x-text="fmtB(trafEstimate)"></span>
                    </div>
                    <div x-show="!trafStores.length && !trafEstimate" class="text-base-content/50 italic">
                      Nothing stored for this origin.
                    </div>
                    <div class="text-[11px] text-base-content/40 pt-1">
                      Read once when the tab opened. Quota-managed storage and Web Storage
                      only: the browser's HTTP cache is not counted here, and shows up as
                      the cached rows under Boot instead.
                    </div>
                  </div>
                </div>
              </div>` }),
  members() {
    return {
      // Traffic. trafBoot/trafGroups are snapshots taken when the tab opens or
      // on the refresh button; the readout strip is the one live figure, driven
      // by the coalesced 'traffic' event so a crawl does not re-render the
      // drawer a hundred times a second.
      trafBoot: null, trafBootGroups: [], trafRowsOpen: false,
      trafGroups: [], trafTotals: null, trafTrimmed: 0,
      trafRate: null, trafReset: '', trafStores: [], trafEstimate: 0,
      trafDbs: [], trafStoreOpen: false,
      // Which cut of the API ledger the list is showing: what was called, or
      // where it landed.
      trafCut: 'endpoint', trafRepos: [],
      trafficError: '', trafLive: { calls: 0, wire: 0 },
      // In a toss: whether the bands describe the tossed subject (its frame was
      // readable) and what the shell around it cost, so the caveat line can say
      // which of the two the numbers belong to.
      trafSubject: false, trafShellWire: 0,
      fmtT(n) { return window.Traffic ? window.Traffic.fmtMs(n) : String(Math.round(n || 0)) + 'ms'; },
      fmtN(n) { return window.Traffic ? window.Traffic.fmtCount(n) : String(n); },

      trafPct(v) {
        const max = this.trafBootGroups.reduce((m, g) => Math.max(m, g.wire || 0), 0);
        if (!max || !v) return 0;
        return Math.max(2, Math.round((v / max) * 100));
      },

      // The Traffic tab's summary. Three facts: what this
      // load cost, how many calls browsing has added, and what quota is left.
      // Empty until the boot read lands, so the strip never shows a zero that
      // would read as "nothing loaded".
      get trafficLine() {
        const T = window.Traffic;
        if (!T || !this.trafBoot || !this.trafBoot.count) return '';
        return T.summary({ boot: this.trafBoot, api: { calls: this.trafLive.calls }, rate: this.trafRate });
      },

      // Tinted only for the two things worth interrupting a glance: the rate
      // limit running down, and calls that failed.
      get trafficHot() {
        return (this.trafRate !== null && this.trafRate < 500) || this.trafLive.errors > 0;
      },

      get trafRateExact() {
        return this.trafRate === null ? '' : String(this.trafRate).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      },

      get trafficLoadTitle() {
        if (!this.trafBoot) return '';
        return this.fmtB(this.trafBoot.wire) + ' over the wire, '
          + this.fmtB(this.trafBoot.decoded) + ' decoded, '
          + this.trafBoot.count + ' resources; '
          + this.trafLive.calls + ' calls since. Tap for the breakdown.';
      },

      // Pull traffic.js on demand. It rides the boot chain, so this only fires
      // for a page that mounted the fab without one; a failure downgrades the
      // tab rather than breaking the drawer.
      async _ensureTrafficLib() {
        if (window.Traffic) return true;
        if (this._trafficLibTried) return false;
        this._trafficLibTried = true;
        try { await window.gh.load('kits/traffic.js'); } catch (e) {}
        if (!window.Traffic) return false;
        this._trafficTick();
        return true;
      },

      // Cheap, coalesced, and called on every 'traffic' event: the running
      // totals plus a boot re-read only when the resource count actually moved.
      // Resource Timing is append-only, so the count is a sufficient dirty bit.
      _trafficTick() {
        const T = window.Traffic;
        if (!T) { this._ensureTrafficLib(); return; }
        const tot = window.__trafficTotals || { calls: 0, wire: 0, errors: 0 };
        this.trafLive = { calls: tot.calls || 0, wire: tot.wire || 0, errors: tot.errors || 0 };
        const rate = window.__trafficRate;
        this.trafRate = (rate === undefined || rate === null) ? null : rate;

        // In a readable toss the strip follows the bands onto the subject, or
        // the header would quote the shell's weight while the tab underneath it
        // described the tossed page. Outside a toss this branch never runs.
        if (this.viaToss) {
          const sub = this._readSubjectTraffic();
          if (sub) {
            this.trafSubject = true;
            this.trafShellWire = T.readBoot().wire;
            this.trafBoot = sub.boot;
            this.trafBootGroups = sub.groups;
            if (sub.live) this.trafLive = { calls: sub.live.calls || 0, wire: sub.live.wire || 0, errors: sub.live.errors || 0 };
            this.trafRate = sub.rate;
            return;
          }
          this.trafSubject = false;
        }

        let n = 0;
        try { n = performance.getEntriesByType('resource').length; } catch (e) {}
        if (this._bootCount !== n || !this.trafBoot) {
          this._bootCount = n;
          this.trafBoot = T.readBoot();
          this.trafBootGroups = T.bootGroups(this.trafBoot.rows);
        }
      },

      // In a toss the viewer is looking at the subject, not at this shell, so
      // the bands must describe the subject wherever its frame can be read.
      // Same reachability rule Inspect uses: a #gh= render is a same-origin
      // srcdoc frame and readable, a #gz= payload runs under an opaque origin
      // and throws. Returns null when there is nothing honest to report, which
      // is what puts the caveat line up instead.
      _readSubjectTraffic() {
        if (!this.viaToss || !window.__tossFrame) return null;
        try {
          const win = window.__tossFrame.contentWindow;
          if (!win || !win.performance) return null;
          const T = window.Traffic;
          // No navigation entry: a srcdoc frame did not fetch a document, and
          // folding its zero in would read as a free page load.
          const boot = T.boot(win.performance.getEntriesByType('resource'), null);
          const entries = win.__traffic || [];
          return {
            boot,
            groups: T.bootGroups(boot.rows),
            api: T.apiGroups(entries),
            repos: T.repoGroups(entries),
            totals: T.apiTotals(entries),
            live: win.__trafficTotals || null,
            rate: (win.__trafficRate === undefined) ? null : win.__trafficRate,
          };
        } catch (e) { return null; }
      },

      // The full read, on tab open and on the refresh button. Everything except
      // the storage estimate is synchronous over data already in memory.
      async refreshTraffic() {
        this.trafficError = '';
        if (!await this._ensureTrafficLib()) {
          this.trafficError = 'lib/kits/traffic.js could not be loaded, so there are no meters to read.';
          return;
        }
        const T = window.Traffic;
        const shellBoot = T.readBoot();
        const sub = this._readSubjectTraffic();
        this.trafSubject = !!sub;
        this.trafShellWire = shellBoot.wire;

        this.trafBoot = sub ? sub.boot : shellBoot;
        this.trafBootGroups = sub ? sub.groups : T.bootGroups(shellBoot.rows);
        this._bootCount = this.trafBoot.count - 1;

        if (sub) {
          this.trafGroups = sub.api;
          this.trafRepos = sub.repos;
          this.trafTotals = sub.live
            ? { ...sub.totals, calls: sub.live.calls, wire: sub.live.wire, unknown: sub.live.unknown, errors: sub.live.errors, ms: sub.live.ms }
            : sub.totals;
          this.trafTrimmed = (sub.live && sub.live.trimmed) || 0;
          this.trafRate = sub.rate;
          this._trafficResident();
          return;
        }

        const entries = window.__traffic || [];
        this.trafGroups = T.apiGroups(entries);
        this.trafRepos = T.repoGroups(entries);
        this.trafTotals = T.apiTotals(entries);
        const tot = window.__trafficTotals;
        // The ledger trims; its totals do not. Where they disagree, the totals
        // are the honest figure and the rows are a recent sample of it.
        if (tot) {
          this.trafTrimmed = tot.trimmed || 0;
          this.trafTotals = { ...this.trafTotals, calls: tot.calls, wire: tot.wire, unknown: tot.unknown, errors: tot.errors, ms: tot.ms };
        }
        this._trafficTick();
        await this._trafficResident();
      },

      // Storage is origin-scoped, so it is the same answer for the shell and
      // for a subject rendered inside it, and both paths end here. The rate
      // reset rides along because it is read from the same globals.
      async _trafficResident() {
        const T = window.Traffic;
        const reset = window.__trafficRateReset;
        if (reset && reset > Date.now()) {
          const mins = Math.round((reset - Date.now()) / 60000);
          this.trafReset = mins < 1 ? 'under a minute' : (mins < 60 ? mins + 'm' : Math.round(mins / 60) + 'h');
        } else this.trafReset = '';

        const stores = [];
        for (const [store, name] of [[window.localStorage, 'localStorage'], [window.sessionStorage, 'sessionStorage']]) {
          const row = T.storageRows(store, name);
          if (row && row.keys) stores.push(row);
        }
        this.trafStores = stores;
        try {
          const est = await navigator.storage.estimate();
          this.trafEstimate = est && est.usage ? est.usage : 0;
        } catch (e) { this.trafEstimate = 0; }
        // indexedDB.databases() is not universal, so its absence is a missing
        // detail rather than a failure: the origin total still stands.
        try {
          this.trafDbs = typeof indexedDB !== 'undefined' && indexedDB.databases
            ? (await indexedDB.databases()).map(d => d.name).filter(Boolean)
            : [];
        } catch (e) { this.trafDbs = []; }
        // Open on arrival only where there is something with mass to look at.
        // 100 KB is the line between "a token and some UI state" and "this page
        // is holding your data", which is the only case worth a scroll.
        this.trafStoreOpen = this.trafEstimate > 100 * 1024 || this.trafDbs.length > 0;
      },

      // The one-line summary the collapsed row carries. Web Storage and the
      // origin estimate are two different measurements, so they are named
      // separately rather than added into a single figure that is neither.
      get trafStoreLine() {
        const keys = this.trafStores.reduce((n, s) => n + s.keys, 0);
        const bytes = this.trafStores.reduce((n, s) => n + s.bytes, 0);
        const bits = [];
        if (keys) bits.push(this.fmtB(bytes) + ' in ' + keys + (keys === 1 ? ' key' : ' keys'));
        if (this.trafEstimate) bits.push(this.fmtB(this.trafEstimate) + ' in ' + (this.trafDbs.length ? this.trafDbs.length + ' database' + (this.trafDbs.length === 1 ? '' : 's') : 'quota storage'));
        return bits.length ? bits.join(' · ') : 'nothing stored';
      },
    };
  },
};
