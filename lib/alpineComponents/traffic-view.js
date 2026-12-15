// traffic-view.js: Traffic, the floor panel's Traffic page (fab.js, THE
// TRAFFIC PAGE), on every page the launcher runs on.
//
// The calls THE OPEN PAGE has made since it loaded, and the work that made
// them, read from memory. A lane heads it: this browser's calls over the last
// 24 hours, 7 days or 30 days, from the stores the traffic log keeps
// (lib/kits/traffic-log.js), so it outlives a reload and adds up every tab
// that filed to them; tapping a bar opens what it counts. Under it, from the
// same stores: the GitHub calls of the last 24 hours or 7 days by the file
// that made them (Traffic.callerRows), and the tripwires any app tab in this
// browser flagged in the last day (Traffic.TRIPWIRES, traffic-log.js watch).
// Below those everything is this page's: the timers armed to start work, every job the page started
// on its own (a cache check on arrival, a poll on a timer, a refresh a tap
// began), the page's own load (its files and the calls it made before a view
// was on screen), and the calls made for each view. Picking a row lists its
// calls below; the failed and not-found calls are filters on that list. It
// reads one open page and is gone on reload. The sidebar's Traffic tab reads
// the same call ledger as meters; this is the fuller view of it, with the job
// behind each call. What outlives the reload, in the app, is the kept record
// (lib/kits/traffic-log.js): 7 days of calls in this browser's IndexedDB,
// which the Store button under the lane files to web-tools-private as one
// file a tap (lib/kits/traffic-store.js). Under the Store row, every
// browser's stored files are listed (one call an open); a tap on one, or on a
// lane bar a file covers, reads it and lists its calls and its minutes.
//
// The data is gh-boot.js's: window.__jobs (the job ledger, with the frame that
// attributes a call to its job), window.__traffic (the call ledger, capped at
// 400 rows), window.__trafficTotals (counts that outlive the cap),
// window.__jobArmed (what is scheduled next) and window.__visibility (when the
// tab was hidden), plus the browser's Resource Timing entries for the files.
// The arithmetic is lib/kits/traffic.js's, so it tests without a browser.
// This file only reads and draws.
//
// trafficView(opts) takes two options:
//   embedded  drop the pane's own "Traffic" title line, for a host that
//             already names the page (the floor panel's pill)
//   source    a function returning the window whose ledgers to read, asked
//             on every read; the floor passes a readable toss's subject
//             frame. Its 'traffic' events redraw the pane too. Default: this
//             window.
//
// A row of tabs splits these into panes, one showing at a time: This
// browser (the lane and Store), Counter, Callers, Tripwires, This tab (the
// jobs and calls tables) and Stored. The view fills its host's height and
// never scrolls as a whole: the open pane takes the height left, its chart
// stretches to it and its tables scroll inside themselves. So the host gives
// it a bounded height (the floor's Traffic page clips and does not scroll;
// node/render/scenarios/traffic-floor-fit.mjs measures it at three heights).
//
// It costs nothing while closed: the floor mounts it by x-if, and its
// listeners and its clock go with it. Registered as Alpine.data('trafficView'),
// at once when Alpine is already running (the floor loads this file on
// demand, after alpine:init), on alpine:init otherwise; window.
// __trafficViewRegistered says it is there.
function registerTrafficView() {
  Alpine.data('trafficView', function (opts) {
    opts = opts || {};

    const CAUSE = {
      boot:    { label: 'on load',       icon: 'ph-power' },
      arrival: { label: 'on arrival',    icon: 'ph-sign-in' },
      return:  { label: 'on return',     icon: 'ph-eye' },
      timer:   { label: 'on a timer',    icon: 'ph-timer' },
      tap:     { label: 'on a tap',      icon: 'ph-hand-tap' },
    };
    const T = () => window.Traffic;
    const PANE_KEY = 'traffic:pane';
    // The first rows each long list draws, and how many more a tap adds.
    const LIMIT = { jobs: 20, calls: 40, flags: 3, stored: 50, minutes: 60 };
    // A "more" row under a windowed list: `n` is how many the list holds,
    // `lim` the property holding how many it draws.
    const more = (n, lim, step) => `
                <button type="button" x-show="${n} > ${lim}" class="w-full text-left px-2 py-1 border-t border-base-200 font-mono text-xs text-base-content/60 hover:bg-base-200/60 cursor-pointer"
                        @click="${lim} += ${step}" x-text="'Show ' + Math.min(${step}, ${n} - ${lim}) + ' more of ' + ${n}.toLocaleString()"></button>`;
    // Copies of ledger rows by key, reused while a row is unchanged, so a
    // redraw hands Alpine the same object and its row's bindings stay still.
    const same = (a, b) => {
      for (const k in b) if (a[k] !== b[k]) return false;
      for (const k in a) if (!(k in b)) return false;
      return true;
    };
    const keeper = () => {
      let held = new Map();
      return (list, key) => {
        const next = new Map();
        const out = list.map((x) => {
          const k = key(x), was = held.get(k);
          const keep = was && same(was, x) ? was : { ...x };
          next.set(k, keep);
          return keep;
        });
        held = next;
        return out;
      };
    };
    const keepCalls = keeper(), keepJobs = keeper(), keepRows = keeper(), keepFree = keeper(), keepFiles = keeper();
    // Job names by id, for each call's owner, rebuilt with each read.
    let jobNames = new Map();
    // The window the last read came from, and the windows whose 'traffic'
    // events this pane hears. Held here rather than on the component, so
    // Alpine never wraps a window in a reactive proxy.
    let from = window, heard = [];
    // Stored files read this open, decoded, by name: a file never changes,
    // so a second tap on it, or on a bar it covers, reads nothing.
    const decoded = new Map();
    // The two tables' columns, one string each so every row of a table, its
    // head included, lines up. They follow the table's own width (container
    // queries): a narrow table folds its timing columns into a second line
    // under the name and keeps the bars.
    const JOB_GRID = 'grid grid-cols-[1rem_minmax(0,1fr)_4.75rem_5.75rem] @3xl:grid-cols-[1rem_minmax(0,1fr)_6rem_5.5rem_3.5rem_minmax(0,6.5rem)_3.5rem_6.5rem_6.5rem] gap-x-2 items-center';
    const CALL_GRID = 'grid grid-cols-[minmax(0,1fr)_2.5rem_5rem] @2xl:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,8rem)_1rem_2.5rem_3.5rem_6.5rem] gap-x-2 items-center';
    // A stored call's columns: the live list's, with the view and the code
    // that made the call beside the job, since a stored file mixes every
    // view's calls. A narrow table folds those three under the address.
    const STORED_GRID = 'grid grid-cols-[minmax(0,1fr)_2.5rem_3.5rem] @3xl:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,8rem)_minmax(0,7rem)_minmax(0,8rem)_1rem_2.5rem_3.5rem] gap-x-2 items-center';
    const MINUTE_GRID = 'grid grid-cols-[minmax(0,1fr)_3rem_2.5rem_2.5rem_3rem] gap-x-2 items-center';
    const CALLER_GRID = 'grid grid-cols-[minmax(0,1fr)_5.5rem_2.5rem_3rem] @md:grid-cols-[minmax(0,1fr)_12rem_3rem_3.5rem] gap-x-2 items-center';
    const GROUP = 'px-2 py-1 border-t border-base-300 bg-base-200/50 font-mono text-xs uppercase tracking-wider text-base-content/50';
    const META = 'font-mono text-xs text-base-content/60';
    const DIM = 'font-mono text-xs text-base-content/50';
    const HEAD = 'font-mono text-xs uppercase tracking-wider text-base-content/50';
    // A row's two bars, calls and data, each value right-aligned before a bar
    // whose dark part went out while the tab was hidden.
    const bars = (r) => `
                  <span class="flex items-center gap-1.5 min-w-0" :data-title-tip="barTip(${r}, 'calls')">
                    <span class="w-7 shrink-0 whitespace-nowrap text-right font-mono tabular-nums" x-text="${r}.calls"></span>
                    <span class="flex-1 h-1.5 flex gap-[2px]">
                      <span x-show="bar(${r}, 'calls', true)" class="bg-primary" :class="bar(${r}, 'calls', false) ? '' : 'rounded-r-[3px]'" :style="'width:' + bar(${r}, 'calls', true) + '%'"></span>
                      <span x-show="bar(${r}, 'calls', false)" class="bg-primary/50 rounded-r-[3px]" :style="'width:' + bar(${r}, 'calls', false) + '%'"></span>
                    </span>
                  </span>
                  <span class="flex items-center gap-1.5 min-w-0" :data-title-tip="barTip(${r}, 'wire')">
                    <span class="w-12 shrink-0 whitespace-nowrap text-right font-mono tabular-nums text-xs" x-text="size(${r})"></span>
                    <span class="flex-1 h-1.5 flex gap-[2px]">
                      <span x-show="bar(${r}, 'wire', true)" class="bg-primary" :class="bar(${r}, 'wire', false) ? '' : 'rounded-r-[3px]'" :style="'width:' + bar(${r}, 'wire', true) + '%'"></span>
                      <span x-show="bar(${r}, 'wire', false)" class="bg-primary/50 rounded-r-[3px]" :style="'width:' + bar(${r}, 'wire', false) + '%'"></span>
                    </span>
                  </span>`;
    // The lane's figure: what the range holds.
    const FIG = 'font-mono text-xs tabular-nums whitespace-nowrap text-base-content/80';
    const clockTime = (t) => { try { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; } };
    const ago = (ms) => {
      const s = Math.max(0, Math.round(ms / 1000));
      if (s < 60) return s + 's';
      const m = Math.round(s / 60);
      if (m < 60) return m + 'm';
      const h = Math.floor(m / 60);
      return h + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
    };

    return {
      jobs: [], calls: [], armed: {},
      rows: { jobs: [], free: [] }, tt: {}, shown: [],
      files: null, fileRows: [], load: null,
      // The range picked (a key of Traffic.RANGES), its bars of this
      // browser's calls, oldest first, the scale's round top, where the axis
      // is marked, and when the store's record begins.
      range: 'day', ranges: [], bins: [], scaleMax: 0, marks: [], start: null,
      // Which browser the bars are this one: the reader's name for it from the
      // Here view, else its kind (lib/kits/browser-kind.js). The Here view is
      // where it is named, so the name links there.
      browserName: window.BrowserKind ? window.BrowserKind.name() : 'this browser',
      // The bar whose panel-tip is open, by key, so it stays on its bar as the
      // lane redraws; where the panel sits; and its ✕.
      tip: null, tipAt: { x: 0, y: 0, w: 0 }, tipClose: '',
      // The largest calls and bytes across every row, so each column of bars
      // shares one scale.
      maxCalls: 0, maxWire: 0, callMax: 0,
      now: Date.now(),
      // A row's key ('job:3', 'free:sessions', 'load'), a kind of call
      // ('failed', 'notfound'), or '' for every call.
      selected: '',
      // The counter strip (Traffic.counterStrip): its range and what it draws.
      counterRange: 'hour',
      counter: null,
      // What Store has filed and what this browser holds that it has not
      // (TrafficLog.held), whether a store is running, and its outcome.
      held: null, storing: false, storeMsg: '',
      // Every browser's stored files (TrafficLog.storedList, one call an
      // open), what is picked (a file or a lane bar) and what it holds, and
      // the stored panel's tab.
      stored: null, storedPick: null, storedView: null,
      storedBusy: false, storedErr: '', storedTab: 'calls',
      // The by-caller table (Traffic.callerRows): its range, its rows, the
      // busiest row's count; and the tripwire flags (traffic:flags).
      callerRange: 'day', callers: [], callerMax: 0, flags: [],
      // How many rows each long list draws; a "more" button under it raises
      // the count. Drawing every row of a full ledger cost over a second per
      // ledger event (node/render/scenarios/traffic-load-probe.mjs).
      jobLimit: LIMIT.jobs, callLimit: LIMIT.calls, flagLimit: LIMIT.flags,
      storedLimit: LIMIT.stored, minuteLimit: LIMIT.minutes,
      // The host's options (the file's header).
      embedded: !!opts.embedded,
      // The pane showing (a key of panes()), remembered in this browser.
      pane: (() => { try { return localStorage.getItem(PANE_KEY) || 'browser'; } catch (e) { return 'browser'; } })(),

      template: `
        <div class="@container flex flex-col gap-1.5 h-full min-h-0 min-w-0 text-sm">
          <template x-if="!embedded">
            <div class="shrink-0 font-semibold text-base"><i class="ph ph-arrows-down-up text-lg text-base-content/50 align-middle mr-1"></i>Traffic</div>
          </template>

          <!-- The tabs: one pane shows at a time and fills the height left,
               so the view never scrolls as a whole; each chart stretches to
               it and each table scrolls inside itself under a sticky head.
               A narrow view names only the open tab and shows the others'
               icons and counts. -->
          <div class="shrink-0 flex items-center min-w-0" data-panes>
            <div class="flex items-center rounded-lg bg-base-300/50 p-0.5 font-mono text-xs max-w-full overflow-x-auto" role="tablist" aria-label="Traffic">
              <template x-for="p in panes()" :key="p.key">
                <button type="button" role="tab" @click="setPane(p.key)" :aria-selected="pane === p.key ? 'true' : 'false'" :aria-label="p.label"
                        :data-pane-tab="p.key" :data-title-tip="p.tip"
                        class="relative shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded-md whitespace-nowrap cursor-pointer"
                        :class="pane === p.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-sm" :class="p.icon"></i>
                  <span :class="pane === p.key ? '' : 'hidden @lg:inline'" x-text="p.label"></span>
                  <span x-show="p.n" class="tabular-nums" :class="p.warn ? 'text-warning' : 'opacity-60'" x-text="p.n"></span>
                  <span x-show="p.dot" class="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary"></span>
                </button>
              </template>
            </div>
          </div>

          <!-- This browser's calls over the range picked, from the stores the
               traffic log keeps. The options are the record's extent: the
               stores keep exactly what the longest range draws
               (Traffic.RANGES). A bar's dark part went out while the tab was
               hidden, its light part in view; the two steps of the accent mark
               hidden and visible on every bar in the pane. The scale's round
               top stands at the right, the clock under the bars, the bar's
               length in the legend. It redraws once a minute, so it holds
               still while read. Tapping a bar opens its panel-tip, which steps
               to its neighbours; kits/panel-tip.js owns the way out. -->
          <div x-show="pane === 'browser'" class="flex-1 min-h-0 flex flex-col gap-1 min-w-0" data-pane="browser">
            <div class="shrink-0 flex items-center gap-x-3 gap-y-1 flex-wrap min-w-0">
              <div class="join" role="group" aria-label="Range">
                <template x-for="r in ranges" :key="r.key">
                  <button type="button" class="btn btn-xs join-item" :class="range === r.key && 'btn-active'"
                          :aria-pressed="range === r.key ? 'true' : 'false'" @click="setRange(r.key)" x-text="r.label"></button>
                </template>
              </div>
              <span class="${FIG}" x-text="rangeFig()"></span>
              <button type="button" class="${DIM} hover:text-base-content hover:underline truncate min-w-0 cursor-pointer" @click="window.__app?.goHere()" x-text="browserName"></button>
            </div>
            <div class="flex-1 min-h-10 grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[minmax(0,1fr)_auto_auto] gap-x-1.5">
              <div class="relative h-full flex items-end border-b border-base-300 cursor-pointer" data-lane @click="tapLane($event)">
                <div x-show="scaleMax" class="absolute inset-x-0 top-0 border-t border-dashed border-base-300 pointer-events-none"></div>
                <template x-for="m in marks.filter(m => m.line)" :key="'line:' + m.t">
                  <div class="absolute inset-y-0 w-px bg-base-300 pointer-events-none" :style="'left:' + (m.i / bins.length * 100) + '%'"></div>
                </template>
                <div x-show="tip" class="absolute inset-y-0 bg-base-content/10 pointer-events-none"
                     :style="tipBand()"></div>
                <template x-for="b in bins" :key="b.key">
                  <div class="relative flex-1 min-w-0 h-full pr-px flex flex-col justify-end pointer-events-none">
                    <div x-show="b.calls - b.hidden > 0" class="bg-primary/50 rounded-t-[1px]"
                         :style="'height:' + barH(b.calls - b.hidden) + '%'"></div>
                    <div x-show="b.hidden > 0" class="bg-primary"
                         :class="b.calls - b.hidden > 0 ? '' : 'rounded-t-[1px]'"
                         :style="'height:' + barH(b.hidden) + '%'"></div>
                  </div>
                </template>
              </div>
              <div class="h-full flex flex-col justify-between items-end ${DIM} tabular-nums leading-none">
                <span x-text="scaleMax ? scaleMax.toLocaleString() : ''"></span><span>0</span>
              </div>
              <div x-show="canStore()" class="relative h-1 mt-0.5 bg-base-200" data-store-band>
                <template x-for="m in storeMarks()" :key="m.kind + ':' + m.left">
                  <div class="absolute inset-y-0" :class="m.kind === 'stored' ? 'bg-success' : 'bg-warning'"
                       :style="'left:' + (m.left * 100) + '%;width:' + (m.width * 100) + '%'"></div>
                </template>
              </div>
              <div x-show="canStore()"></div>
              <div class="relative h-4 font-mono text-xs whitespace-nowrap text-base-content/50">
                <template x-for="m in marks" :key="'mark:' + m.t">
                  <span class="absolute top-0" :style="markAt(m)" x-text="markLabel(m)"></span>
                </template>
              </div>
              <div class="h-4 font-mono text-xs leading-4 text-base-content/50">now</div>
            </div>
            <!-- The legend, then Store, in the app only (where
                 kits/traffic-log.js runs): what this browser keeps in
                 IndexedDB for 7 days, filed on a tap as one file per store
                 (kits/traffic-store.js). The band under the lane marks each
                 store's stretch and the stretch not yet stored. -->
            <div class="shrink-0 flex items-center gap-x-4 gap-y-0.5 flex-wrap min-w-0 font-mono text-xs text-base-content/50">
              <span class="flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-[2px] bg-primary"></span>hidden</span>
              <span class="flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-[2px] bg-primary/50"></span>in view</span>
              <span x-text="'calls per ' + spanLabel()"></span>
              <span x-show="canStore()" class="contents" data-store>
                <span class="flex items-baseline gap-1.5 min-w-0"><span class="flex items-center gap-1 shrink-0"><span class="inline-block w-2 h-2 rounded-[2px] bg-success"></span>stored</span><span class="tabular-nums text-base-content/80" x-text="storedFig()"></span></span>
                <span class="flex items-baseline gap-1.5 min-w-0"><span class="flex items-center gap-1 shrink-0"><span class="inline-block w-2 h-2 rounded-[2px] bg-warning"></span>not stored</span><span class="tabular-nums text-base-content/80" x-text="unstoredFig()"></span></span>
                <span x-show="storeMsg" class="text-base-content/60 truncate min-w-0" x-text="storeMsg"></span>
                <button type="button" class="btn btn-xs ml-auto cursor-pointer" :disabled="storing" @click="storeNow()" data-store-button>
                  <span x-show="storing" class="loading loading-spinner loading-xs"></span>
                  <i x-show="!storing" class="ph ph-cloud-arrow-up"></i>Store
                </button>
              </span>
            </div>
          </div>

          <!-- The user's GitHub counter, per minute (Traffic.counterStrip). Each
               minute has two bars: what GitHub charged the account, from
               anywhere, and what this browser's app tabs sent. They are
               side by side, not stacked, because the second is not a part of
               the first (see Traffic.counterBins). -->
          <div x-show="pane === 'counter'" class="flex-1 min-h-0 flex flex-col gap-1 min-w-0" data-pane="counter" data-counter-strip>
            <div class="shrink-0 flex items-center gap-x-3 gap-y-1 flex-wrap min-w-0">
              <div class="join" role="group" aria-label="Counter range">
                <template x-for="r in counterRanges()" :key="r.key">
                  <button type="button" class="btn btn-xs join-item" :class="counterRange === r.key && 'btn-active'"
                          :aria-pressed="counterRange === r.key ? 'true' : 'false'" @click="counterRange = r.key; drawCounter()" x-text="r.label"></button>
                </template>
              </div>
              <span class="font-mono text-xs tabular-nums text-base-content/80 min-w-0" x-text="T().counterFig(counter)"></span>
            </div>
            <div class="flex-1 min-h-10 grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[minmax(0,1fr)] gap-x-1.5">
              <div class="relative h-full flex items-end border-b border-base-300">
                <template x-for="b in counter?.bins || []" :key="b.key">
                  <div class="flex-1 min-w-0 h-full pr-px flex items-end gap-px" :data-title-tip="T().counterTip(b, counter.step)">
                    <div class="flex-1 bg-warning rounded-t-[1px]"
                         :class="b.gap && 'bg-[repeating-linear-gradient(45deg,transparent_0_2px,rgb(0_0_0/0.2)_2px_4px)]'"
                         :style="'height:' + counterH(b.spent || 0) + '%'"></div>
                    <div class="flex-1 bg-info/60 rounded-t-[1px]" :style="'height:' + counterH(b.mine) + '%'"></div>
                  </div>
                </template>
              </div>
              <div class="h-full flex flex-col justify-between items-end ${DIM} tabular-nums leading-none">
                <span x-text="counter?.max ? counter.max.toLocaleString() : ''"></span><span>0</span>
              </div>
            </div>
            <div class="shrink-0 flex items-center gap-x-4 gap-y-0.5 flex-wrap font-mono text-xs text-base-content/50">
              <span class="flex items-center gap-1" :data-title-tip="counterSrc('charged')"><span class="inline-block w-2 h-2 rounded-[2px] bg-warning"></span>charged to your account</span>
              <span class="flex items-center gap-1" :data-title-tip="counterSrc('sent')"><span class="inline-block w-2 h-2 rounded-[2px] bg-info/60"></span>sent from this browser</span>
              <span x-text="'per ' + (counter?.step > 1 ? counter.step + ' minutes' : 'minute')"></span>
              <span class="ml-auto">now</span>
            </div>
          </div>

          <!-- By caller: the GitHub API calls this browser's app tabs made,
               by the file whose code asked (Traffic.callerRows over the
               stores' bins). A name in brackets is the job or view a call
               was filed under where no file could be read. -->
          <div x-show="pane === 'callers'" class="flex-1 min-h-0 flex flex-col gap-1 min-w-0" data-pane="callers" data-callers>
            <div class="shrink-0 flex items-center gap-x-3 gap-y-1 flex-wrap min-w-0">
              <div class="join" role="group" aria-label="Caller range">
                <template x-for="r in callerRanges()" :key="r.key">
                  <button type="button" class="btn btn-xs join-item" :class="callerRange === r.key && 'btn-active'"
                          :aria-pressed="callerRange === r.key ? 'true' : 'false'" @click="callerRange = r.key; drawCallers()" x-text="r.label"></button>
                </template>
              </div>
              <span class="${FIG}" x-text="callersFig()"></span>
            </div>
            <div class="@container flex-1 min-h-0 overflow-y-auto overscroll-contain" data-scroll="callers">
              <div class="sticky top-0 z-10 bg-base-200 ${CALLER_GRID} px-2 py-1 ${HEAD}">
                <span>Caller</span><span>Calls</span>
                <span class="text-right" data-title-tip="Answered 304 Not Modified to the app's own ETag, which GitHub does not charge">304</span>
                <span class="text-right" data-title-tip="Answered with an error other than 404, or not at all">Failed</span>
              </div>
              <template x-if="!callers.length">
                <div class="px-2 py-1 text-base-content/50">No calls recorded</div>
              </template>
              <template x-for="c in callers" :key="c.who">
                <div class="${CALLER_GRID} px-2 py-0.5 border-t border-base-200" data-caller>
                  <span class="truncate font-mono text-xs" :class="c.who.startsWith('(') || c.who === 'other' ? 'text-base-content/60' : ''" :data-title-tip="c.who" x-text="c.who"></span>
                  <span class="flex items-center gap-1.5 min-w-0">
                    <span class="w-12 shrink-0 text-right font-mono text-xs tabular-nums" x-text="c.calls.toLocaleString()"></span>
                    <span class="flex-1 h-1.5 flex"><span class="bg-primary/50 rounded-r-[3px]" :style="'width:' + (callerMax ? c.calls / callerMax * 100 : 0) + '%'"></span></span>
                  </span>
                  <span class="text-right font-mono text-xs tabular-nums text-base-content/60" x-text="c.n304 || ''"></span>
                  <span class="text-right font-mono text-xs tabular-nums" :class="c.failed ? 'text-error' : ''" x-text="c.failed || ''"></span>
                </div>
              </template>
            </div>
          </div>

          <!-- Tripwires: patterns a runaway leaves, flagged by the traffic log
               (kits/traffic-log.js, watch) and never acted on. The thresholds
               are Traffic.TRIPWIRES; each flag names the code that made the
               calls. -->
          <div x-show="pane === 'tripwires'" class="flex-1 min-h-0 flex flex-col gap-1 min-w-0" data-pane="tripwires" data-tripwires>
            <span class="shrink-0 ${FIG}" x-text="flags.length ? flags.length + (flags.length === 1 ? ' flag' : ' flags') + ' in the last day' : 'none in the last day'"></span>
            <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain grid content-start gap-1" data-scroll="tripwires">
              <template x-for="f in flags.slice(0, flagLimit)" :key="f.t + f.key">
                <div class="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2 items-baseline px-2 py-0.5 rounded-box bg-warning/10" data-flag>
                  <i class="ph text-warning" :class="flagIcon(f.kind)"></i>
                  <span class="min-w-0">
                    <span class="block" x-text="f.detail"></span>
                    <span class="block truncate ${DIM}" x-text="clockTime(f.t) + ' · ' + f.caller"></span>
                  </span>
                </div>
              </template>
              ${more('flags.length', 'flagLimit', 20)}
              <div class="flex flex-wrap gap-x-4 gap-y-0.5 pt-1">
                <template x-for="w in tripwireRules()" :key="w.kind">
                  <span class="inline-flex items-baseline gap-1 ${DIM}"><i class="ph shrink-0" :class="flagIcon(w.kind)"></i><span x-text="w.label"></span></span>
                </template>
              </div>
            </div>
          </div>

          <!-- This tab: two tables, stacked, side by side on a wide view: what
               the page did, as rows, beside the requests of the row picked.
               They share the pane's height and each scrolls inside itself. -->
          <div x-show="pane === 'tab'" class="flex-1 min-h-0 grid grid-rows-2 @3xl:grid-rows-1 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-2" data-pane="tab" data-pattern="list-detail">
            <div class="@container min-h-0 overflow-y-auto overscroll-contain" data-part="list">
              <div class="sticky top-0 z-10 bg-base-200 ${JOB_GRID} px-2 py-1 ${HEAD}">
                <span></span><span class="truncate normal-case tracking-normal" x-text="'since ' + clockTime(loadedAt)"></span>
                <span class="hidden @3xl:block">Why</span>
                <span class="hidden @3xl:block">At</span>
                <span class="hidden @3xl:block text-right">Took</span>
                <span class="hidden @3xl:block">Ended</span>
                <span class="hidden @3xl:block text-right" data-title-tip="Calls made while tab was hidden">Hidden</span>
                <span>Calls</span>
                <span>Data</span>
              </div>

              <!-- Armed: work scheduled to start, soonest first. -->
              <div x-show="armedRows().length" class="${GROUP}" data-part="group">Armed</div>
              <template x-for="a in armedRows()" :key="'armed:' + a.key">
                <div class="${JOB_GRID} px-2 py-1 border-t border-base-200">
                  <i class="ph ph-alarm text-base-content/40"></i>
                  <span class="min-w-0 col-span-3 @3xl:col-span-1">
                    <span class="block truncate" x-text="a.name"></span>
                    <span class="@3xl:hidden block truncate ${DIM}" x-text="'on a timer · ' + countdown(a)"></span>
                  </span>
                  <span class="hidden @3xl:flex items-center gap-1 ${META} truncate"><i class="ph ph-timer"></i><span>on a timer</span></span>
                  <span class="hidden @3xl:block ${META}" x-text="clockTime(a.at)"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="countdown(a)"></span>
                  <span class="hidden @3xl:block"></span><span class="hidden @3xl:block"></span>
                  <span class="hidden @3xl:block"></span><span class="hidden @3xl:block"></span>
                </div>
              </template>

              <!-- Jobs: work the page started on its own, newest first. -->
              <div class="${GROUP}" data-part="group" x-text="'Jobs ' + (rows.jobs.length || '')"></div>
              <template x-if="!rows.jobs.length">
                <div class="px-2 py-1 border-t border-base-200 text-base-content/50">None yet</div>
              </template>
              <!-- Oldest first in the DOM and newest first on screen, so a new
                   row is appended and the rows already drawn stay where they
                   are: x-for moves every row a prepend displaces, and each move
                   costs a style pass (traffic-load-probe.mjs). -->
              <div class="flex flex-col-reverse">
              <template x-for="r in rows.jobs.slice(0, jobLimit).reverse()" :key="r.key">
                <button type="button" @click="pick(r)" :id="'trafficjob-' + r.id" data-part="item" :aria-current="selected === r.key ? 'true' : null"
                        class="w-full text-left ${JOB_GRID} px-2 py-1 border-t border-base-200 hover:bg-base-200/60"
                        :class="selected === r.key ? 'bg-primary/10' : ''">
                  <i class="ph" :class="r.running ? 'ph-circle-notch animate-spin text-primary' : r.failed ? 'ph-x-circle text-error' : 'ph-check-circle text-base-content/40'"></i>
                  <span class="min-w-0">
                    <span class="block truncate" :class="selected === r.key ? 'text-primary font-medium' : ''" data-part="title" x-text="r.name"></span>
                    <span class="@3xl:hidden block truncate ${DIM}"
                          x-text="[cause(r.cause).label, clockTime(r.t), r.running ? 'for ' + ms(now - r.t) : ms(r.ms), r.running ? '' : r.outcome].filter(Boolean).join(' · ')"></span>
                  </span>
                  <span class="hidden @3xl:flex items-center gap-1 ${META} truncate"><i class="ph" :class="cause(r.cause).icon"></i><span x-text="cause(r.cause).label"></span></span>
                  <span class="hidden @3xl:block ${META}" x-text="clockTime(r.t)"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="r.running ? ms(now - r.t) : ms(r.ms)"></span>
                  <span class="hidden @3xl:block font-mono text-xs truncate" :class="r.failed ? 'text-error' : 'text-base-content/60'" x-text="r.running ? 'running' : r.outcome"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="r.hiddenCalls || ''"></span>
                  ${bars('r')}
                </button>
              </template>
              </div>
              ${more('rows.jobs.length', 'jobLimit', 40)}

              <!-- Not in a job: the page's own load first, then the requests
                   each view made for itself. -->
              <div class="${GROUP}" data-part="group" data-title-tip="Requests no job made: page load, then each view">Not in a job</div>
              <template x-if="load">
                <button type="button" @click="pick(load)" data-part="item" :aria-current="selected === 'load' ? 'true' : null"
                        class="w-full text-left ${JOB_GRID} px-2 py-1 border-t border-base-200 hover:bg-base-200/60"
                        :class="selected === 'load' ? 'bg-primary/10' : ''">
                  <i class="ph ph-download-simple text-base-content/40"></i>
                  <span class="min-w-0">
                    <span class="block truncate" :class="selected === 'load' ? 'text-primary font-medium' : ''" data-part="title">Page load</span>
                    <span class="@3xl:hidden block truncate ${DIM}" x-text="['on load', clockTime(loadedAt), ms(load.ms), loadEnded()].filter(Boolean).join(' · ')"></span>
                  </span>
                  <span class="hidden @3xl:flex items-center gap-1 ${META} truncate"><i class="ph ph-power"></i><span>on load</span></span>
                  <span class="hidden @3xl:block ${META}" x-text="clockTime(loadedAt)"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="ms(load.ms)"></span>
                  <span class="hidden @3xl:block ${META} truncate" x-text="loadEnded()"></span>
                  <span class="hidden @3xl:block"></span>
                  ${bars('load')}
                </button>
              </template>
              <template x-for="r in views()" :key="r.key">
                <button type="button" @click="pick(r)" data-part="item" :aria-current="selected === r.key ? 'true' : null"
                        class="w-full text-left ${JOB_GRID} px-2 py-1 border-t border-base-200 hover:bg-base-200/60"
                        :class="selected === r.key ? 'bg-primary/10' : ''">
                  <i class="ph ph-arrow-square-out text-base-content/40"></i>
                  <span class="min-w-0">
                    <span class="block truncate" :class="selected === r.key ? 'text-primary font-medium' : ''" data-part="title" x-text="whereLabel(r.where)"></span>
                    <span class="@3xl:hidden block truncate ${DIM}" x-text="'by view · ' + clockTime(r.t) + (r.last > r.t ? ' to ' + clockTime(r.last) : '')"></span>
                  </span>
                  <span class="hidden @3xl:block ${META}">by view</span>
                  <span class="hidden @3xl:block ${META}" x-text="clockTime(r.t)"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="r.last > r.t ? ms(r.last - r.t) : ''"></span>
                  <span class="hidden @3xl:block"></span>
                  <span class="hidden @3xl:block ${META} text-right tabular-nums" x-text="r.hiddenCalls || ''"></span>
                  ${bars('r')}
                </button>
              </template>
            </div>

            <!-- The requests of the row picked, or of one kind, or all of them.
                 Its head carries the totals and the kinds as filters. -->
            <div class="@container min-h-0 overflow-y-auto overscroll-contain" data-part="detail">
              <div class="sticky top-0 z-10 bg-base-200 flex items-center gap-x-2 gap-y-1 flex-wrap px-2 py-1">
                <span class="${HEAD}">Calls</span>
                <span class="truncate min-w-0 font-medium" x-show="selected" x-text="selectedLabel()"></span>
                <span class="${META}" x-text="shownLine()"></span>
                <div class="grow"></div>
                <div class="flex items-center rounded-lg bg-base-300/50 p-0.5 font-mono text-xs" role="tablist" aria-label="Which calls">
                  <button type="button" role="tab" @click="selected = ''; callLimit = LIMIT.calls; pickCalls()" :aria-selected="!selected"
                          class="px-1.5 py-0.5 rounded-md" :class="!selected ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">All</button>
                  <button type="button" role="tab" x-show="tt.failed" @click="pickKind('failed')" :aria-selected="selected === 'failed'"
                          class="px-1.5 py-0.5 rounded-md text-error" :class="selected === 'failed' ? 'bg-base-100 shadow-sm' : 'hover:bg-base-100/60'"
                          data-title-tip="Answered with an error, or not at all" x-text="'Failed ' + tt.failed"></button>
                  <button type="button" role="tab" x-show="tt.notFound" @click="pickKind('notfound')" :aria-selected="selected === 'notfound'"
                          class="px-1.5 py-0.5 rounded-md" :class="selected === 'notfound' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                          data-title-tip="Asked for a file that does not exist (404)" x-text="'Not found ' + tt.notFound"></button>
                </div>
              </div>
              <template x-if="!shown.length">
                <div class="px-2 py-2 text-base-content/50"
                     x-text="selRow() && selRow().calls ? 'Its calls have scrolled out of the 400 kept' : 'No calls'"></div>
              </template>
              <!-- Oldest first in the DOM, newest first on screen, as the jobs. -->
              <div class="flex flex-col-reverse">
              <template x-for="e in shown.slice(0, callLimit).reverse()" :key="e.n">
                <div class="${CALL_GRID} px-2 py-0.5 border-t border-base-200">
                  <span class="hidden @2xl:block ${DIM} tabular-nums" x-text="clockTime(e.t)"></span>
                  <span class="min-w-0">
                    <span class="block truncate" :data-title-tip="e.url"><span x-show="isWrite(e)" class="font-mono text-xs text-warning mr-1" x-text="e.method"></span><span x-text="callLabel(e)"></span></span>
                    <span x-show="e.error || e.status >= 400" class="block truncate font-mono text-xs"
                          :class="T().isFailed(e) ? 'text-error' : 'text-base-content/50'" x-text="e.error || e.msg || ''"></span>
                    <span class="@2xl:hidden block truncate ${DIM}"
                          x-text="[clockTime(e.t), e.ms ? ms(e.ms) : '', e.caller || callOwner(e), e.hidden ? 'hidden' : ''].filter(Boolean).join(' · ')"></span>
                  </span>
                  <span class="hidden @2xl:block truncate ${DIM}" x-text="callOwner(e)"></span>
                  <span class="hidden @2xl:flex items-center text-base-content/50">
                    <i x-show="e.jobBy === 'time'" class="ph ph-approximate-equals" data-title-tip="Credited by timing, not by stack"></i>
                    <i x-show="e.hidden && e.jobBy !== 'time'" class="ph ph-eye-slash" data-title-tip="Made while tab was hidden"></i>
                  </span>
                  <span class="font-mono text-xs tabular-nums text-right" :class="T().isFailed(e) ? 'text-error' : 'text-base-content/60'"
                        x-text="e.file ? (e.cached ? 'cache' : '') : (e.error ? 'fail' : (e.status || '…'))"></span>
                  <span class="hidden @2xl:block ${META} text-right tabular-nums" x-text="e.ms ? ms(e.ms) : ''"></span>
                  <span class="flex items-center gap-1.5 min-w-0">
                    <span class="w-12 shrink-0 whitespace-nowrap text-right font-mono text-xs tabular-nums text-base-content/60" x-text="T().fmtBytes(e.wire)"></span>
                    <span class="flex-1 h-1.5 flex"><span :class="e.hidden ? 'bg-primary' : 'bg-primary/50'" class="rounded-r-[3px]" :style="'width:' + callBar(e) + '%'"></span></span>
                  </span>
                </div>
              </template>
              </div>
              ${more('shown.length', 'callLimit', 100)}
            </div>
          </div>

          <!-- Stored, in the app only: every browser's files in
               web-tools-private's logs/traffic-store/, listed once an open
               from the directory's tree, on one line that scrolls sideways. A
               tap on a file, or on a lane bar a file covers, reads it
               (TrafficLog.storedFile, cached by sha) and lists its calls and
               minutes below; a bar's pick marks this tab with a dot. -->
          <div x-show="pane === 'stored'" class="flex-1 min-h-0 flex flex-col gap-1 min-w-0" data-pane="stored" data-stored>
            <div class="shrink-0 flex items-center gap-1 min-w-0 overflow-x-auto">
              <span class="${FIG} shrink-0 pr-1" x-text="storedListFig()"></span>
              <template x-for="f in stored?.files || []" :key="f.name">
                <button type="button" class="btn btn-xs shrink-0 font-mono font-normal cursor-pointer" data-stored-file
                        :class="storedPick?.key === 'file:' + f.name ? 'btn-primary' : 'btn-ghost border-base-300'"
                        :data-title-tip="f.name" @click="openStoredFile(f)">
                  <span x-text="spanWhen(f.from, f.to + 60000)"></span>
                  <span class="opacity-60" x-text="f.browser"></span>
                </button>
              </template>
            </div>
            <div x-show="storedPick" class="@container flex-1 min-h-0 overflow-y-auto overscroll-contain" data-stored-calls>
              <div class="sticky top-0 z-10 bg-base-200 flex items-center gap-x-2 gap-y-1 flex-wrap px-2 py-1">
                <span class="truncate min-w-0 font-medium" x-text="storedPick?.label || ''"></span>
                <span class="${META} truncate min-w-0" x-text="storedViewFig()"></span>
                <div class="grow"></div>
                <div class="flex items-center rounded-lg bg-base-300/50 p-0.5 font-mono text-xs" role="tablist" aria-label="Stored calls or minutes">
                  <button type="button" role="tab" @click="storedTab = 'calls'" :aria-selected="storedTab === 'calls'"
                          class="px-1.5 py-0.5 rounded-md cursor-pointer" :class="storedTab === 'calls' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                          x-text="'Calls ' + (storedView?.calls.length ?? '')"></button>
                  <button type="button" role="tab" @click="storedTab = 'minutes'" :aria-selected="storedTab === 'minutes'"
                          class="px-1.5 py-0.5 rounded-md cursor-pointer" :class="storedTab === 'minutes' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                          data-title-tip="Each minute's token count against this browser's own calls" x-text="'Minutes ' + (storedView?.minutes.length ?? '')"></button>
                </div>
                <button type="button" class="btn btn-xs btn-ghost btn-square cursor-pointer" aria-label="Close stored calls" @click="closeStored()"><i class="ph ph-x"></i></button>
              </div>
              <div x-show="storedBusy" class="px-2 py-2 flex items-center gap-2 text-base-content/60"><span class="loading loading-spinner loading-xs"></span>Reading the stored file</div>
              <div x-show="storedErr" class="px-2 py-2 font-mono text-xs text-error" x-text="storedErr"></div>
              <template x-if="storedView && storedTab === 'calls'">
                <div>
                  <div class="${STORED_GRID} px-2 py-0.5 ${DIM}">
                    <span class="hidden @3xl:block">Time</span><span>Address</span>
                    <span class="hidden @3xl:block">Job</span><span class="hidden @3xl:block">View</span>
                    <span class="hidden @3xl:block" data-title-tip="The lib file or page whose code made the call">Code</span>
                    <span class="hidden @3xl:block"></span><span class="text-right">Status</span><span class="text-right">Bytes</span>
                  </div>
                  <template x-if="!storedView.calls.length"><div class="px-2 py-2 text-base-content/50">No stored calls in this span</div></template>
                  <template x-for="c in storedView.calls.slice(0, storedLimit)" :key="c.key">
                    <div class="${STORED_GRID} px-2 py-0.5 border-t border-base-200">
                      <span class="hidden @3xl:block ${DIM} tabular-nums" x-text="clockTime(c.t)"></span>
                      <span class="min-w-0">
                        <span class="block truncate" :data-title-tip="c.addr"><span x-show="c.method !== 'GET'" class="font-mono text-xs text-warning mr-1" x-text="c.method"></span><span x-text="c.addr"></span></span>
                        <span x-show="c.err" class="block truncate font-mono text-xs" :class="c.status === 0 || c.status >= 400 ? 'text-error' : 'text-base-content/50'" x-text="c.err || ''"></span>
                        <span class="@3xl:hidden block truncate ${DIM}"
                              x-text="[clockTime(c.t), storedWho(c.job), storedWho(c.view), c.code, c.hidden ? 'hidden' : '', storedMany() ? c.browser : ''].filter(Boolean).join(' · ')"></span>
                      </span>
                      <span class="hidden @3xl:block truncate ${DIM}" x-text="storedWho(c.job)"></span>
                      <span class="hidden @3xl:block truncate ${DIM}" x-text="storedWho(c.view) + (storedMany() ? ' · ' + c.browser : '')"></span>
                      <span class="hidden @3xl:block truncate ${DIM}" :data-title-tip="c.code || ''" x-text="c.code || ''"></span>
                      <span class="hidden @3xl:flex items-center text-base-content/50"><i x-show="c.hidden" class="ph ph-eye-slash" data-title-tip="Made while tab was hidden"></i></span>
                      <span class="font-mono text-xs tabular-nums text-right" :class="c.status === 0 || c.status >= 400 ? 'text-error' : 'text-base-content/60'" x-text="c.status || 'fail'"></span>
                      <span class="font-mono text-xs tabular-nums text-right text-base-content/60" x-text="c.in == null ? '' : T().fmtBytes(c.in)"></span>
                    </div>
                  </template>
                  ${more('storedView.calls.length', 'storedLimit', 200)}
                </div>
              </template>
              <!-- A minute's rise in the token's count, against this browser's
                   own calls in it: what the rise holds beyond them (Other)
                   another caller spent. -->
              <template x-if="storedView && storedTab === 'minutes'">
                <div>
                  <div class="${MINUTE_GRID} px-2 py-0.5 ${DIM}">
                    <span>Minute</span><span class="text-right" data-title-tip="The token's used count GitHub reported">Token</span>
                    <span class="text-right" data-title-tip="The count's rise from the minute before">Rise</span>
                    <span class="text-right" data-title-tip="This browser's own calls">Mine</span>
                    <span class="text-right" data-title-tip="The rise beyond this browser's calls: another caller">Other</span>
                  </div>
                  <template x-if="!storedView.minutes.length"><div class="px-2 py-2 text-base-content/50">No minutes in this span</div></template>
                  <template x-for="m in storedView.minutes.slice(0, minuteLimit)" :key="m.key">
                    <div class="${MINUTE_GRID} px-2 py-0.5 border-t border-base-200 font-mono text-xs tabular-nums">
                      <span class="truncate text-base-content/60" x-text="minuteTime(m.t) + (storedMany() ? ' · ' + m.browser : '')"></span>
                      <span class="text-right text-base-content/60" x-text="m.tokenUsed ?? '–'"></span>
                      <span class="text-right text-base-content/60" x-text="m.rise ?? ''"></span>
                      <span class="text-right text-base-content/60" x-text="m.mine"></span>
                      <span class="text-right"><span x-show="m.other" class="badge badge-warning badge-xs font-mono tabular-nums" x-text="m.other"></span><span x-show="m.other === 0" class="text-base-content/40">0</span></span>
                    </div>
                  </template>
                  ${more('storedView.minutes.length', 'minuteLimit', 240)}
                </div>
              </template>
            </div>
          </div>

          <div x-ref="barTip" x-show="tip" role="dialog" aria-label="Calls in this bar"
               class="fixed z-[1000] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6"
               :style="{ left: tipAt.x + 'px', top: tipAt.y + 'px', width: tipAt.w + 'px' }">
            <div x-html="tipClose"></div>
            <template x-if="tipBar()">
              <div class="grid gap-1 pr-6">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="font-medium" x-text="tipWhen()"></span>
                  <span class="join ml-auto shrink-0">
                    <button type="button" class="btn btn-xs btn-square join-item" aria-label="Earlier" :disabled="tipIndex() <= 0" @click="stepTip(-1)"><i class="ph ph-caret-left"></i></button>
                    <button type="button" class="btn btn-xs btn-square join-item" aria-label="Later" :disabled="tipIndex() >= bins.length - 1" @click="stepTip(1)"><i class="ph ph-caret-right"></i></button>
                  </span>
                </div>
                <div class="font-mono text-xs tabular-nums" x-text="tipFig()"></div>
                <template x-for="o in tipOwners()" :key="o.who">
                  <div class="flex items-baseline gap-2 min-w-0">
                    <span class="truncate" x-text="o.who"></span>
                    <span class="ml-auto font-mono text-xs tabular-nums" x-text="o.n"></span>
                  </div>
                </template>
              </div>
            </template>
          </div>
        </div>`,

      init() {
        if (!this.panes().some(p => p.key === this.pane)) this.pane = 'browser';
        this.$el.innerHTML = this.template;
        this.read();
        this.listStored();
        // A ledger event redraws at most once a second (readSoon), and not at
        // all while the tab is hidden: the read waits for the tab to show.
        this._onTraffic = () => this.readSoon();
        this._onVisible = () => { if (!document.hidden && this._stale) { this._stale = false; this.read(); } };
        document.addEventListener('visibilitychange', this._onVisible);
        // This window's ledger events, and the source's when it is another
        // window, kept so destroy removes the listener from the one it was
        // added to.
        heard = [window];
        const src = this.src();
        if (src !== window) heard.push(src);
        for (const w of heard) { try { w.addEventListener('traffic', this._onTraffic); } catch (e) {} }
        this._onFlag = () => this.readFlags();
        window.addEventListener('traffic-flag', this._onFlag);
        // Durations and countdowns move by the second while the pane is open,
        // and the lane once a minute; a hidden tab skips the tick, since
        // nobody is reading it.
        this._tick = setInterval(() => {
          if (document.hidden) return;
          this.now = Date.now();
          if (this.now - (this._laneAt || 0) >= 60000) this.drawLanes();
        }, 1000);
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      },
      destroy() {
        for (const w of heard) { try { w.removeEventListener('traffic', this._onTraffic); } catch (e) {} }
        window.removeEventListener('traffic-flag', this._onFlag);
        document.removeEventListener('visibilitychange', this._onVisible);
        clearTimeout(this._readT);
        clearInterval(this._tick);
      },
      // The window whose ledgers the pane reads: the host's source while it
      // answers with a readable window, else this one.
      src() {
        if (typeof opts.source !== 'function') return window;
        try { const w = opts.source(); if (w && w.__traffic) return w; } catch (e) {}
        return window;
      },

      // A copy, so Alpine sees a change: the ledgers are plain arrays that
      // gh-boot mutates in place. Everything the tables draw is computed here,
      // once per ledger event, so the clock's tick moves only the labels that
      // read `now`.
      // The gap between redraws is ten times what the last one cost, from
      // one second to five, so a burst of calls keeps the pane's share of the
      // main thread near a tenth however much it holds.
      readSoon() {
        if (this._readT) return;
        const wait = Math.max(0, (this._readAt || 0) + (this._readGap || 1000) - Date.now());
        this._readT = setTimeout(() => {
          this._readT = null;
          if (document.hidden) { this._stale = true; return; }
          const t0 = performance.now();
          this.read();
          this.$nextTick(() => { this._readGap = Math.min(5000, Math.max(1000, 10 * (performance.now() - t0))); });
        }, wait);
      },
      read() {
        this._readAt = Date.now();
        const w = this.src();
        from = w;
        this.jobs = keepJobs(w.__jobs || [], j => j.id);
        this.calls = keepCalls(w.__traffic || [], e => e.n);
        jobNames = new Map(this.jobs.map(j => [j.id, j.name]));
        this.armed = { ...(w.__jobArmed || {}) };
        this.now = Date.now();
        if (!T()) return;
        const rows = T().jobRows(this.jobs, this.calls, this.now);
        this.rows = { jobs: keepRows(rows.jobs, r => r.key), free: keepFree(rows.free, r => r.key) };
        this.tt = T().tabTotals(w.__trafficTotals, this.calls, this.jobs);
        // Another window's files are its Resource Timing, with no navigation
        // entry: a srcdoc frame fetched no document of its own.
        this.files = w === window ? T().readFiles()
          : (() => { try { return T().pageFiles(w.performance.getEntriesByType('resource'), null); } catch (e) { return T().pageFiles([], null); } })();
        this.fileRows = keepFiles(T().fileCalls(this.files, this.loadedAt), e => e.n);
        const load = T().loadRow(this.files, this.calls, this.loadedAt);
        if (!this.load || !same(this.load, load)) this.load = load;
        // The lane keeps its own minute; a call does not redraw it.
        if (!this._laneAt) this.drawLanes();
        const all = [this.load, ...this.rows.jobs, ...this.views()];
        this.maxCalls = all.reduce((m, r) => Math.max(m, r.calls || 0), 0);
        this.maxWire = all.reduce((m, r) => Math.max(m, r.wire || 0), 0);
        this.pickCalls();
      },
      // The lane: the range's bars, from the browser's store for it, this
      // tab's newest calls added first.
      drawLanes() {
        if (!T()) return;
        this._laneAt = Date.now();
        this.ranges = T().RANGES;
        const r = this.rangeDef(), off = new Date().getTimezoneOffset();
        const all = window.TrafficLog ? window.TrafficLog.stores() : {};
        const store = all[r.store] || {};
        this.drawCallers(all);
        this.readFlags();
        this.bins = T().lastBins(store, this._laneAt, r, off);
        this.start = T().recordStart(store, off);
        this.scaleMax = T().niceMax(this.bins.reduce((m, b) => Math.max(m, b.calls), 0));
        // A day is named every three hours where an hour is 30 pixels or wider.
        const w = this.lane()?.clientWidth || 600;
        this.marks = T().axisMarks(this.bins, r, w / 24 >= 30 ? 3 : 6);
        if (this.tip && this.tipIndex() < 0) this.closeTip();
        this.drawCounter();
        this.readHeld();
      },
      // Store: TrafficLog.held() is read from IndexedDB, so it is fetched
      // with the lane's minute and after each store, not per draw.
      canStore() { return !!(window.TrafficStore && window.TrafficLog?.store); },
      async readHeld() {
        if (!window.TrafficLog?.held) return;
        this.held = await window.TrafficLog.held();
      },
      storeMarks() {
        const S = window.TrafficStore, h = this.held;
        if (!S || !h || !this.bins.length) return [];
        return S.laneMarks(h.history, h.unstored ? h.unstoredFrom : null, this.bins[0].t0, this.bins[this.bins.length - 1].t1);
      },
      storedFig() {
        const last = this.held?.history?.[this.held.history.length - 1];
        if (!last) return 'never';
        const when = (t) => { try { return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return t; } };
        return when(last.from) + ' → ' + when(last.to) + ' · ' + last.calls.toLocaleString() + ' calls · ' + T().fmtBytes(last.bytes);
      },
      unstoredFig() {
        const h = this.held;
        if (!h) return '';
        if (!h.ok) return 'unavailable';
        const n = h.unstored || 0;
        return n.toLocaleString() + (n === 1 ? ' call' : ' calls') + (n && h.unstoredFrom ? ' over ' + ago(Date.now() - h.unstoredFrom) : '');
      },
      async storeNow() {
        if (this.storing || !window.TrafficLog?.store) return;
        this.storing = true;
        this.storeMsg = '';
        try {
          const r = await window.TrafficLog.store();
          this.storeMsg = r.ok ? 'filed ' + r.path.split('/').pop() : r.why;
          // The new file joins the list without a second listing; with no sha
          // yet, a tap on it reads it by path.
          if (r.ok && this.stored?.ok && window.TrafficStore?.files) {
            const name = r.path.split('/').pop();
            const was = this.stored.files.filter(f => f.name !== name).map(f => ({ path: f.name, sha: f.sha, size: f.size }));
            this.stored = { ...this.stored, files: window.TrafficStore.files([{ path: name }, ...was]) };
          }
        } finally {
          this.storing = false;
          await this.readHeld();
        }
      },
      // Stored files (TrafficLog.storedList, storedFile): listed on open,
      // read on a tap, and shown as the stored panel's calls and minutes.
      // The tabs: each pane's name, icon and count, and where each pane's
      // data is kept, as the tab's title-tip.
      panes() {
        const files = this.stored?.files?.length || 0;
        return [
          { key: 'browser', label: 'This browser', icon: 'ph-chart-bar', n: '',
            tip: "Calls every app tab in this browser made, counted per tab into this browser's localStorage (traffic:quarters and traffic:hours). Other browsers and devices keep their own." },
          { key: 'counter', label: 'Counter', icon: 'ph-gauge', n: '', tip: this.counterSrc('head') },
          { key: 'callers', label: 'Callers', icon: 'ph-code', n: this.callers.length || '',
            tip: "GitHub API calls every app tab in this browser made, by the file whose code asked, kept in this browser's localStorage (traffic:quarters, traffic:hours). A name in brackets is a job or view, where no file could be read." },
          { key: 'tripwires', label: 'Tripwires', icon: 'ph-warning', n: this.flags.length || '', warn: this.flags.length > 0,
            tip: "Checked by every app tab in this browser against its own calls, and kept a day in this browser's localStorage (traffic:flags). A flag stops nothing." },
          { key: 'tab', label: 'This tab', icon: 'ph-browser', n: this.tt.calls || '',
            tip: "This tab's call ledger, held in memory (window.__traffic and window.__jobs) and cleared on reload." },
          ...(this.canRead() ? [{ key: 'stored', label: 'Stored', icon: 'ph-cloud', n: files || '', dot: !!this.storedPick && this.pane !== 'stored',
            tip: "Every browser's files in web-tools-private's logs/traffic-store/" }] : []),
        ];
      },
      setPane(k) {
        this.pane = k;
        try { localStorage.setItem(PANE_KEY, k); } catch (e) {}
      },
      canRead() { return !!(window.TrafficStore?.decode && window.TrafficLog?.storedList); },
      async listStored() {
        if (!this.canRead()) return;
        this.stored = await window.TrafficLog.storedList();
      },
      storedListFig() {
        const s = this.stored;
        if (!s) return 'listing';
        if (!s.ok) return 'unavailable: ' + s.why;
        const n = s.files.length;
        if (!n) return 'none yet';
        const b = new Set(s.files.map(f => f.browser)).size;
        return n + (n === 1 ? ' file' : ' files') + ' · ' + b + (b === 1 ? ' browser' : ' browsers');
      },
      async openStoredFile(f) {
        const key = 'file:' + f.name;
        if (this.storedPick?.key === key) return this.closeStored();
        await this.showStored({ key, label: this.spanWhen(f.from, f.to + 60000) }, [f], -Infinity, Infinity);
      },
      // A lane bar's stored calls, when a stored file covers it; a bar none
      // covers closes a bar's panel left open.
      async openStoredSpan(b) {
        const list = b && window.TrafficStore ? window.TrafficStore.covering(this.stored?.files, b.t0, b.t1) : [];
        if (!list.length) { if (this.storedPick?.kind === 'span') this.closeStored(); return; }
        await this.showStored({ key: 'span:' + b.key, kind: 'span', label: this.spanWhen(b.t0, b.t1) }, list, b.t0, b.t1);
      },
      async showStored(pick, list, t0, t1) {
        const S = window.TrafficStore;
        const n = (this._storedReq = (this._storedReq || 0) + 1);
        this.storedPick = pick;
        this.storedLimit = LIMIT.stored;
        this.minuteLimit = LIMIT.minutes;
        this.storedErr = '';
        this.storedBusy = list.some(f => !decoded.has(f.name));
        try {
          const read = await Promise.all(list.map(async f => {
            if (!decoded.has(f.name)) decoded.set(f.name, await window.TrafficLog.storedFile(f));
            return { f, d: decoded.get(f.name) };
          }));
          if (n !== this._storedReq) return;
          const calls = [], minutes = [];
          for (const { f, d } of read) {
            const w = S.within(d, t0, t1);
            for (const c of w.calls) calls.push({ ...c, browser: d.browser || f.browser, key: f.name + ':' + c.i });
            for (const m of w.minutes) minutes.push({ ...m, browser: d.browser || f.browser, key: f.name + ':' + m.t });
          }
          calls.sort((a, b) => b.t - a.t);
          minutes.sort((a, b) => b.t - a.t);
          const kinds = [...new Set(read.map(({ f, d }) => (d.browser || f.browser) + (d.browserKind ? ' (' + d.browserKind + ')' : '')))];
          this.storedView = { calls, minutes, browsers: kinds, files: read.length };
        } catch (e) {
          if (n === this._storedReq) { this.storedView = null; this.storedErr = String(e?.message || e).slice(0, 200); }
        } finally {
          if (n === this._storedReq) this.storedBusy = false;
        }
      },
      closeStored() { this._storedReq = (this._storedReq || 0) + 1; this.storedPick = null; this.storedView = null; this.storedErr = ''; this.storedBusy = false; },
      storedMany() { return (this.storedView?.browsers?.length || 0) > 1; },
      storedViewFig() {
        const v = this.storedView;
        if (!v) return '';
        const bytes = v.calls.reduce((s, c) => s + (c.in || 0), 0);
        return [v.browsers.join(', '), v.files > 1 ? v.files + ' files' : '', T().fmtBytes(bytes)].filter(Boolean).join(' · ');
      },
      // A caller as the stored file names it ("job:Poll (timer)",
      // "view:program"), without its prefix; a view by its route's label.
      storedWho(w) {
        if (!w) return '';
        const m = /^(job|view|frame):(.*)$/.exec(w);
        if (!m) return w;
        return m[1] === 'view' ? this.whereLabel(m[2]) : m[1] === 'frame' ? 'frame ' + m[2] : m[2];
      },
      minuteTime(t) { try { return new Date(t).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } },
      callerRanges() { return T()?.CALLER_RANGES || []; },
      drawCallers(all) {
        if (!T()?.callerRows) return;
        const r = T().CALLER_RANGES.find(x => x.key === this.callerRange) || T().CALLER_RANGES[0];
        const stores = all || (window.TrafficLog ? window.TrafficLog.stores() : {});
        this.callers = T().callerRows(stores[r.store] || {}, Date.now(), r.key, new Date().getTimezoneOffset());
        this.callerMax = this.callers.reduce((m, c) => Math.max(m, c.calls), 0);
      },
      callersFig() {
        const n = this.callers.reduce((m, c) => m + c.calls, 0);
        return n.toLocaleString() + (n === 1 ? ' call' : ' calls') + ' · ' + this.callers.length + (this.callers.length === 1 ? ' caller' : ' callers');
      },
      readFlags() {
        let f = [];
        try { f = JSON.parse(localStorage.getItem('traffic:flags') || '[]') || []; } catch (e) {}
        const now = Date.now();
        this.flags = f.filter(x => x && now - x.t < 24 * 3600000).sort((a, b) => b.t - a.t);
      },
      tripwireRules() { return Object.entries(T()?.TRIPWIRES || {}).map(([kind, w]) => ({ kind, label: w.label })); },
      flagIcon(k) { return { repeat: 'ph-repeat', failing: 'ph-warning-octagon', burst: 'ph-lightning' }[k] || 'ph-flag'; },
      counterRanges() { return T()?.COUNTER_RANGES || []; },
      counterSrc(k) { return T()?.COUNTER_SOURCE?.[k] || ''; },
      drawCounter() {
        if (!T()?.counterStrip || !window.TrafficLog?.counterStore) return;
        this.counter = T().counterStrip(window.TrafficLog.counterStore(), Date.now(), this.counterRange);
      },
      counterH(n) { return this.counter?.max ? Math.min(100, n / this.counter.max * 100) : 0; },
      // From the component's root, since a method run from a handler gets
      // that element as its $el, and the first draw runs before refs exist.
      lane() { return this.$root?.querySelector('[data-lane]'); },
      rangeDef() { return T().RANGES.find(r => r.key === this.range) || T().RANGES[0]; },
      setRange(k) {
        if (k === this.range) return;
        this.closeTip();
        this.range = k;
        this.drawLanes();
      },
      // The view rows, without the page's own early calls, which belong to
      // the load row.
      views() { return this.rows.free.filter(r => r.where); },

      pick(r) { this.selected = this.selected === r.key ? '' : r.key; this.callLimit = LIMIT.calls; this.pickCalls(); },
      pickKind(k) { this.selected = this.selected === k ? '' : k; this.callLimit = LIMIT.calls; this.pickCalls(); },
      pickCalls() {
        const sel = this.selected;
        const newest = (a, b) => b.t - a.t;
        if (sel === 'load') {
          this.shown = [...this.fileRows, ...this.calls.filter(e => e.job == null && !e.where)].sort(newest);
        } else if (sel === 'failed' || sel === 'notfound') {
          this.shown = this.calls.filter(sel === 'failed' ? T().isFailed : T().isNotFound).sort(newest);
        } else {
          const r = this.selRow();
          this.shown = r ? T().rowCalls(this.calls, r) : [...this.calls].sort(newest);
        }
        this.callMax = this.shown.reduce((m, e) => Math.max(m, e.wire || 0), 0);
      },
      selRow() {
        if (!this.selected) return null;
        if (this.selected === 'load') return this.load;
        const r = this.rows;
        return r.jobs.find(x => x.key === this.selected) || r.free.find(x => x.key === this.selected) || null;
      },
      selectedLabel() {
        if (this.selected === 'failed') return 'failed';
        if (this.selected === 'notfound') return 'not found';
        const r = this.selRow();
        if (!r) return '';
        return r.kind === 'job' || r.kind === 'load' ? r.name : this.whereLabel(r.where);
      },
      // The calls table's head: every call since the page loaded when nothing
      // is picked, otherwise what the picked set holds.
      shownLine() {
        if (!T()) return '';
        if (!this.selected) {
          const t = this.tt;
          const bits = [t.calls + (t.calls === 1 ? ' call' : ' calls'), T().fmtBytes(t.wire), (t.hidden || 'none') + ' hidden'];
          if (t.trimmed) bits.push('newest ' + t.held + ' listed');
          return bits.join(' · ');
        }
        const wire = this.shown.reduce((s, e) => s + (e.wire || 0), 0);
        return this.shown.length + ' · ' + T().fmtBytes(wire);
      },

      // A row's bar in one column, `key` being 'calls' or 'wire': the dark
      // part is what went out hidden, the light part the rest, both as a share
      // of the column's largest row.
      bar(r, key, hidden) {
        const max = key === 'wire' ? this.maxWire : this.maxCalls;
        if (!max || !r) return 0;
        const total = r[key] || 0;
        const h = (key === 'wire' ? r.hiddenWire : r.hiddenCalls) || 0;
        return ((hidden ? h : total - h) / max) * 100;
      },
      barTip(r, key) {
        if (!r) return '';
        const fmt = key === 'wire' ? (v) => T().fmtBytes(v) : (v) => v + (v === 1 ? ' call' : ' calls');
        const h = (key === 'wire' ? r.hiddenWire : r.hiddenCalls) || 0;
        const unsized = key === 'wire' && r.unknown ? ', ' + r.unknown + ' without size' : '';
        return fmt(r[key] || 0) + (h ? ', ' + fmt(h) + ' while hidden' : ', all in view') + unsized;
      },
      callBar(e) { return this.callMax && e.wire ? Math.max(4, e.wire / this.callMax * 100) : 0; },
      // The lane's figure: the range's calls, and when the record begins if
      // that is inside the range.
      rangeFig() {
        const n = this.bins.reduce((m, b) => m + b.calls, 0);
        const fig = n.toLocaleString() + (n === 1 ? ' call' : ' calls');
        if (!this.start || !this.bins.length || this.start <= this.bins[0].t0) return fig;
        const day = this.range === 'day' ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' };
        try { return fig + ' since ' + new Date(this.start).toLocaleString([], day); } catch (e) { return fig; }
      },
      barH(v) { return this.scaleMax ? v / this.scaleMax * 100 : 0; },
      spanLabel() {
        const m = this.rangeDef().span;
        return m < 60 ? m + ' minutes' : m === 60 ? 'hour' : (m / 60) + ' hours';
      },
      // An axis mark's place: centred on its bar's left edge, held inside the
      // lane at either end.
      markAt(m) {
        const x = m.i / (this.bins.length || 1) * 100;
        return 'left:' + x + '%;transform:translateX(-' + x + '%)';
      },
      markLabel(m) {
        const as = { hour: { hour: 'numeric' }, weekday: { weekday: 'short' }, date: { month: 'short', day: 'numeric' } }[m.label];
        try { return m.label === 'hour' ? new Date(m.t).toLocaleTimeString([], as) : new Date(m.t).toLocaleDateString([], as); } catch (e) { return ''; }
      },

      // The bar panel-tip. A tap on the lane picks the bar under it; a tap on
      // the same bar, the ✕, Escape or a press outside closes it.
      async tapLane(e) {
        const el = this.lane();
        if (!el || !this.bins.length) return;
        const r = el.getBoundingClientRect();
        const i = Math.max(0, Math.min(this.bins.length - 1, Math.floor((e.clientX - r.left) / r.width * this.bins.length)));
        if (this.tip === this.bins[i].key) return this.closeTip();
        await this.wireTip();
        this.openTip(i);
        this.openStoredSpan(this.bins[i]);
      },
      async wireTip() {
        if (this._tipWired) return;
        this._tipWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (!window.PanelTip || !this.$refs.barTip) return;
        window.PanelTip.wire(this.$refs.barTip, { onClose: () => this.closeTip(), except: ['[data-lane]'] });
      },
      openTip(i) {
        const lane = this.lane();
        if (!lane || !this.bins[i]) return;
        if (!window.PanelTip) return;
        // Centred on the bar, under the lane and its 16px of axis labels, or
        // over the lane when below it would run off the screen and there is
        // more room above (PanelTip.place, on a composed anchor).
        const r = lane.getBoundingClientRect();
        const x = r.left + (i + 0.5) / this.bins.length * r.width;
        const anchor = { left: x, right: x, top: r.top, bottom: r.bottom + 16 };
        const at = (t) => { const p = window.PanelTip.place(anchor, t, { width: 320, align: 'center', gutter: 8, gap: 6 });
          return { w: p.width, x: p.left, y: p.top }; };
        this.tipClose = window.PanelTip.closeHTML(true);
        this.tip = this.bins[i].key;
        this.tipAt = at(null);
        this.$nextTick(() => {
          const t = this.$refs.barTip;
          if (t && this.tip) this.tipAt = at(t);
        });
      },
      closeTip() { this.tip = null; },
      stepTip(d) {
        const i = this.tipIndex() + d;
        if (this.bins[i]) { this.tip = this.bins[i].key; this.openStoredSpan(this.bins[i]); }
      },
      tipIndex() { return this.bins.findIndex(b => b.key === this.tip); },
      tipBar() { return this.tip ? this.bins[this.tipIndex()] || null : null; },
      // An object, not a string: a string :style replaces the attribute and
      // with it the display x-show sets, which drew the band of a closed tip.
      tipBand() {
        const i = this.tipIndex(), n = this.bins.length || 1;
        return { left: (i / n * 100) + '%', width: (100 / n) + '%' };
      },
      // The bar's span on the reader's clock, minutes only where a bar has
      // them: "Thu, Oct 16, 2:15 PM to 2:30 PM", "Thu, Oct 16, 6 AM to 8 AM".
      tipWhen() {
        const b = this.tipBar();
        return b ? this.spanWhen(b.t0, b.t1) : '';
      },
      spanWhen(t0, t1) {
        const b = { t0, t1 };
        const at = (t) => new Date(t).toLocaleTimeString([], new Date(t).getMinutes()
          ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
        const day = (t) => new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        try {
          // A span past midnight names its end's day too.
          const end = day(b.t1 - 1) === day(b.t0) ? '' : day(b.t1) + ', ';
          return day(b.t0) + ', ' + at(b.t0) + ' to ' + end + at(b.t1);
        } catch (e) { return ''; }
      },
      tipFig() {
        const b = this.tipBar();
        if (!b) return '';
        if (!b.calls) return 'no calls';
        const seen = b.hidden === 0 ? 'all in view' : b.hidden === b.calls ? 'all hidden'
          : (b.calls - b.hidden) + ' in view · ' + b.hidden + ' hidden';
        const bits = [b.calls + (b.calls === 1 ? ' call' : ' calls'), seen, T().fmtBytes(b.wire)];
        if (b.errors) bits.push(b.errors + ' failed');
        return bits.join(' · ');
      },
      // Who made the bar's calls, busiest first: a job by name, or the view
      // on screen.
      tipOwners() {
        const b = this.tipBar();
        return b ? Object.entries(b.by).map(([who, n]) => ({ who, n })).sort((x, y) => y.n - x.n) : [];
      },
      get loadedAt() {
        let p = performance;
        try { if (from !== window && from.performance) p = from.performance; } catch (e) {}
        return p.timeOrigin || this.now;
      },

      // What the load row's Ended column says: its files, and how many came
      // from cache.
      loadEnded() {
        const l = this.load;
        if (!l) return '';
        return l.files + (l.files === 1 ? ' file' : ' files') + (l.cached ? ', ' + l.cached + ' cached' : '');
      },
      armedRows() {
        return Object.entries(this.armed).map(([key, a]) => ({ key, ...a })).sort((a, b) => a.at - b.at);
      },
      countdown(a) { return a.at > this.now ? 'in ' + ago(a.at - this.now) : 'due'; },

      cause(c) { return CAUSE[c] || { label: c || 'unstated', icon: 'ph-question' }; },
      jobName(id) { return jobNames.get(id) || 'job ' + id; },
      // Who a call belongs to, for the calls table's middle column when the
      // table is not already one row's: a job, or a file's kind.
      callOwner(e) {
        if (e.file) return e.kind || 'file';
        if (this.selected && this.selected !== 'failed' && this.selected !== 'notfound') return '';
        return e.job != null ? this.jobName(e.job) : '';
      },
      whereLabel(w) {
        if (!w) return 'Page load';
        return window.__app?.routeLabel?.(w) || w;
      },
      // A row's bytes, short enough for its column; calls with no disclosed
      // size are left out of the figure and counted in the tip.
      size(r) {
        if (!T() || !r || !r.calls) return '';
        return r.unknown === r.calls ? '?' : T().fmtBytes(r.wire);
      },
      isWrite(e) { return T()?.isWrite(e); },
      // A GitHub API call reads as its repo and path, the host and owner being
      // the same on nearly every row; a file, and anything else, as the kit's
      // label.
      callLabel(e) {
        if (e.via) return e.via;
        const s = String(e.url || '');
        if (!e.file) {
          const m = s.match(/^https:\/\/api\.github\.com\/(?:repos\/[^/]+\/([^/?#]+)\/)?([^?#]*)/);
          if (m) return (m[1] ? m[1] + ' · ' : '') + (m[2] || '/');
        }
        return T() ? T().label(s) : s;
      },
      clockTime, ago, LIMIT,
      ms(v) { return T() ? T().fmtMs(v) : ''; },
      T,
    };
  });
}
if (window.Alpine && window.Alpine.data) registerTrafficView();
else document.addEventListener('alpine:init', registerTrafficView);
window.__trafficViewRegistered = true;
