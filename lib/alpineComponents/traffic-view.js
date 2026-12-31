// traffic-view.js: Traffic, the floor panel's Traffic page (fab.js, THE
// TRAFFIC PAGE), on every page the launcher runs on.
//
// FIVE PILLS head it, one per diagnostic question, each with its figure and,
// where it has a verdict, a dot (amber wants a look):
//   Now      the account's rate budget, the last 1h/6h counter, and all callers
//            and flags from the last hour
//   History  this browser's calls over 24 hours or 7 days against a normal day,
//            by-caller totals, tripwires, Store status, and stored logs
//   Live     one opening of a view as a timeline (kits/traffic-openings.js), this
//            tab's armed timers, failures, jobs, page load, and request log, and
//            this browser's failures and slow openings of the last 7 days
//   Routes   this browser's navigation route trail (Alt+H jumps straight here)
//   Browser  whether this page is making the browser sluggish, and what is
//            doing it (kits/browser-perf.js)
// Only the open pill's page is drawn (x-if).
//
// Wide hosts lay sections side by side in columns regardless of floor height;
// only narrow (< 640px) short hosts collapse sections into a segmented control,
// matching the floor panel's other multi-column tabs.
//
// The data is gh-boot.js's: window.__jobs (the job ledger, with the frame that
// attributes a call to its job), window.__traffic (the call ledger, capped at
// 400 rows), window.__trafficTotals (counts that outlive the cap),
// window.__jobArmed (what is scheduled next) and window.__notes (the failures the
// page went on without), plus the browser's Resource Timing entries for the files,
// localStorage['wt:navHistory'] for the route trail and localStorage['loadTiming:days']
// for the week's failures and slow openings (TrafficLog.week, kits/traffic-log.js). The arithmetic is
// lib/kits/traffic.js's, so it tests without a browser.
//
// trafficView(opts) takes two options:
//   embedded  drop the pane's own "Traffic" title line, for a host that
//             already names the page (the floor panel's pill)
//   source    a function returning the window whose ledgers to read, asked
//             on every read; the floor passes a readable toss's subject
//             frame. Its 'traffic' events redraw the pane too. Default: this
//             window.
//
// It costs nothing while closed: the floor mounts it by x-if, and its
// listeners and its clock go with it. Registered as Alpine.data('trafficView'),
// at once when Alpine is already running (the floor loads this file on
// demand, after alpine:init), on alpine:init otherwise; window.
// __trafficViewRegistered says it is there.

// THE FLOOR TABS' ANATOMY (inquiry ui-anatomy-25hs9f): for each FLOOR_VIEWS
// tab, the template that draws it, the UI codebook Body pattern it is closest
// to (data/ui-units/codes.csv) and how it departs from that pattern, the
// methods that load its data, and its parts (the codebook's part names, plus
// `Frame` for what describes the whole list: its count line, filter strip or
// a card above it, which the codebook codes on the frame axis), each with the
// fields it shows. A field's binding is where its value comes `from`:
//   file      repo:path, and the JSON key path read in it (`key`)
//   endpoint  a GitHub API call, and what is read from its answer
//   browser   what the browser holds: the page in view, its store, its
//             ledgers, localStorage or IndexedDB
//   derived   computed from another value, named in `from`
// `models` says, for each list of rows the tab draws, what one row is, what
// identifies it (`key`), the sources that supply the rows (`base`) and those
// matched to them (`joined`, each with the value it is matched by), a source
// written as the `from` of a field here; `cache` and `note` are keyed by
// source. A source that no row draws on goes
// in `outside`, with what it is for. A browser source a model names is
// written localStorage:, sessionStorage:, indexedDB: or memory:, then its key.
// node/build/view-models.mjs puts them in docs/view-models.csv.
// A field's `note` says what the drawing should add; a file source that does
// not exist yet is allowed only with a note saying when it will.
// node/build/floor-anatomy.mjs derives docs/floor-anatomy.csv from this
// literal at commit, and the Map's Anatomy tab draws it. Keep it a plain
// literal (strings, arrays, objects) ending on the marked line.
// node/test/floor-anatomy.test.mjs fails when a tab declared or in FLOOR_VIEWS
// (fab.js) lacks its pair, a source path does not exist, or a loader named here reads
// a path literal its tab does not declare: edit this beside the tab.
const FLOOR_ANATOMY = {
  traffic: {
    template: 'inline', pattern: 'list-detail',
    departs: 'Four dense diagnostic pills (Now, History, Live, Routes): Live carries list-detail for jobs and calls, Now pairs the rate counter with 1h callers, History pairs the 7-day lane and callers with stored logs and tripwires, and Routes lists navigation stops.',
    loaders: ['_floorTrafficLoad'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'calls per bin (the lane)', kind: 'browser', from: 'localStorage:traffic:hours' },
      ] },
      { part: 'List', fields: [
        { field: 'warnings', kind: 'browser', from: 'localStorage:traffic:flags' },
        { field: 'account rate counter', kind: 'browser', from: 'localStorage:traffic:counter' },
        { field: 'callers', kind: 'browser', from: 'localStorage:traffic:hours', key: 'calls per caller in each hour' },
        { field: 'callers in the last hour', kind: 'browser', from: 'localStorage:traffic:quarters', key: 'calls per caller in each quarter hour' },
        { field: 'stored logs', kind: 'file', from: 'mehrlander/web-tools-private:logs/traffic-store/{from}--{to}-{browser}.json', note: 'written on a first store; absent on main until then' },
        { field: 'route history', kind: 'browser', from: 'localStorage:wt:navHistory' },
        { field: 'failures and slow openings, 7 days', kind: 'browser', from: 'localStorage:loadTiming:days' },
      ] },
      { part: 'Item', fields: [
        { field: 'openings', kind: 'browser', from: 'memory:window.__loadTiming' },
        { field: 'files run in an opening', kind: 'browser', from: 'memory:window.__loadedScripts' },
        { field: 'failures', kind: 'browser', from: 'memory:window.__notes' },
        { field: 'jobs', kind: 'browser', from: 'memory:window.__jobs' },
        { field: 'armed timers', kind: 'browser', from: 'memory:window.__jobArmed' },
      ] },
      { part: 'Detail', fields: [
        { field: 'page load', kind: 'browser', from: 'memory:performance resource entries' },
        { field: 'slow frames', kind: 'browser', from: 'memory:window.BrowserPerf' },
        { field: 'calls of the picked job', kind: 'browser', from: 'memory:window.__traffic' },
      ] },
    ],
    models: [
      { list: 'now', label: 'Now',
        row: 'One file whose code called the GitHub API in the last hour.',
        key: 'the calling file',
        base: ['localStorage:traffic:quarters'],
      },
      { list: 'history', label: 'History',
        row: 'One file whose code called the GitHub API in the range chosen.',
        key: 'the calling file',
        base: ['localStorage:traffic:hours', 'localStorage:traffic:quarters'],
      },
      { list: 'stored', label: 'History, stored logs',
        row: 'One stored traffic log.',
        key: 'the file name',
        base: ['mehrlander/web-tools-private:logs/traffic-store/{from}--{to}-{browser}.json'],
      },
      { list: 'live', label: 'Live',
        row: 'One job, one armed timer, one view\'s calls made outside any job, or the page\'s own load, since this page loaded.',
        key: 'the job key, the timer key, the view, or load for the page\'s own load',
        base: ['memory:window.__jobs', 'memory:window.__jobArmed', 'memory:window.__traffic', 'memory:performance resource entries'],
      },
      { list: 'openings', label: 'Live, openings',
        row: 'One page load, or one view, tab or file opened since, with what ran and was read until its first content.',
        key: 'the view and when it was asked for',
        base: ['memory:window.__loadTiming'],
        joined: { 'memory:window.__jobs': 'time', 'memory:window.__traffic': 'the job, else time', 'memory:window.__notes': 'time and the job\'s name', 'memory:window.__loadedScripts': 'time' },
      },
      { list: 'week', label: 'Live, last 7 days',
        row: 'One different failure, or one slow page load or opening, that this browser met.',
        key: 'where, why and the message with its figures left out; or the time and the page or view',
        base: ['localStorage:loadTiming:days'],
      },
      { list: 'routes', label: 'Routes',
        row: 'One view or page opened in this browser.',
        key: 'the time and the address',
        base: ['localStorage:wt:navHistory'],
        joined: {
          'memory:window.__traffic': 'view',
        },
      },
      { list: 'browser', label: 'Browser',
        row: 'One slow frame of this page in the last five minutes.',
        key: 'the time and the duration',
        base: ['memory:window.BrowserPerf'],
      },
    ],
    outside: {
      'localStorage:traffic:counter': 'the rate figures above the callers',
      'localStorage:traffic:flags': 'the warnings above the callers',
    },
  },
}; // FLOOR_ANATOMY end
function registerTrafficView() {
  // ?names=alt tries the naming study's labels for two-meaning names
  // (inquiry top-level-views-f4ii4j, question 4): page timing says Boot, not
  // load, which stays gh.load's; GitHub traffic says requests, not calls,
  // which stay the owner's user calls.
  const NAMES_ALT = new URLSearchParams(location.search).get('names') === 'alt';
  Alpine.data('trafficView', function (opts) {
    opts = opts || {};

    const CAUSE = {
      boot:    { label: 'load',    icon: 'ph-power' },
      arrival: { label: 'arrival', icon: 'ph-sign-in' },
      return:  { label: 'return',  icon: 'ph-eye' },
      timer:   { label: 'timer',   icon: 'ph-timer' },
      tap:     { label: 'tap',     icon: 'ph-hand-tap' },
    };
    const PAGE_ALIAS = { day: 'history', stored: 'history', tab: 'live' };
    const VALID_PAGES = ['now', 'history', 'live', 'routes', 'browser'];
    const T = () => window.Traffic;
    const LIMIT = { lanes: 8, jobs: 24, calls: 50, flags: 8, stored: 60, minutes: 60, nowCallers: 25, callers: 15, routes: 40, scripts: 5, week: 5 };
    const more = (n, lim, step) => `
                <button type="button" x-show="${n} > ${lim}" class="w-full text-left px-1.5 py-0.5 border-t border-base-200 font-mono text-[11px] text-base-content/60 hover:bg-base-200/60 cursor-pointer"
                        @click="${lim} += ${step}" x-text="'Show ' + Math.min(${step}, ${n} - ${lim}) + ' more of ' + ${n}.toLocaleString()"></button>`;
    const seg = (prop, opts) => `
              <div x-show="split" class="join shrink-0 w-fit" role="tablist" aria-label="Section">${opts.map(([k, label]) => `
                <button type="button" role="tab" class="btn btn-xs join-item font-normal cursor-pointer" :class="${prop} === '${k}' && 'btn-active'"
                        :aria-selected="${prop} === '${k}' ? 'true' : 'false'" @click="${prop} = '${k}'" data-section="${k}">${label}</button>`).join('')}
              </div>`;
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
    const keepCalls = keeper(), keepJobs = keeper(), keepRows = keeper(), keepFree = keeper(), keepFiles = keeper(), keepNotes = keeper();
    let jobNames = new Map();
    let from = window, heard = [];
    const decoded = new Map();
    // This mount's own clocks and hands, none of them drawn. Kept here and not
    // on `this`: a name Alpine was not given lands on the outermost component,
    // where it outlives the pane and the next mount reads it.
    let laneAt = 0, perfAt = 0, tick = 0, readT = 0, readAt = 0, readGap = 1000, stale = false, storedReq = 0;
    let ro = null, tipWire = null, tipEl = null;
    let opened = null, laneTipWire = null, laneTipEl = null;   // the opening drawn, and its popup's
    const on = {};   // the listeners, for destroy()
    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/traffic-view.js', why });
    // A list that scrolls and fades where there is more below (cue()).
    const SCROLL = 'data-[more]:[mask-image:linear-gradient(to_bottom,black_calc(100%-2rem),transparent)] min-h-0 overflow-y-auto overscroll-contain';

    // Dense diagnostic column grids, stepping up at moderate container widths
    // (@md/@lg/@2xl) so desktop side-by-side panes show full tabular columns.
    const JOB_GRID = 'grid grid-cols-[0.875rem_minmax(0,1fr)_4.25rem_5rem] @lg:grid-cols-[0.875rem_minmax(0,1fr)_4.5rem_3rem_minmax(0,5.5rem)_4.25rem_5rem] @2xl:grid-cols-[0.875rem_minmax(0,1fr)_4.5rem_4.5rem_3rem_minmax(0,6rem)_3rem_5rem_5.5rem] gap-x-1.5 items-center';
    const CALL_GRID = 'grid grid-cols-[minmax(0,1fr)_2.25rem_4.25rem] @md:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,6rem)_0.875rem_2.25rem_2.75rem_5rem] gap-x-1.5 items-center';
    const STORED_GRID = 'grid grid-cols-[minmax(0,1fr)_2.25rem_3rem] @xl:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,6rem)_minmax(0,5.5rem)_minmax(0,6rem)_0.875rem_2.25rem_3rem] gap-x-1.5 items-center';
    const MINUTE_GRID = 'grid grid-cols-[minmax(0,1fr)_2.75rem_2.25rem_2.25rem_2.75rem] gap-x-1.5 items-center';
    const CALLER_GRID = 'grid grid-cols-[minmax(0,1fr)_4.75rem_2.25rem_2.5rem] @md:grid-cols-[minmax(0,1fr)_8.5rem_2.5rem_2.75rem] gap-x-1.5 items-center';
    const GROUP = 'px-1.5 py-0.5 border-t border-base-300 bg-base-200/50 font-mono text-[11px] uppercase tracking-wider text-base-content/50';
    const META = 'font-mono text-[11px] text-base-content/60';
    const DIM = 'font-mono text-[11px] text-base-content/50';
    const HEAD = 'font-mono text-[11px] uppercase tracking-wider text-base-content/50';
    const FIG = 'font-mono text-[11px] tabular-nums whitespace-nowrap text-base-content/80';

    const bars = (r) => `
                  <span class="flex items-center gap-1 min-w-0" :data-title-tip="barTip(${r}, 'calls')">
                    <span class="w-6 shrink-0 whitespace-nowrap text-right font-mono tabular-nums" x-text="${r}.calls"></span>
                    <span class="flex-1 h-1.5 flex gap-[1px]">
                      <span x-show="bar(${r}, 'calls', true)" class="bg-primary" :class="bar(${r}, 'calls', false) ? '' : 'rounded-r-[2px]'" :style="'width:' + bar(${r}, 'calls', true) + '%'"></span>
                      <span x-show="bar(${r}, 'calls', false)" class="bg-primary/50 rounded-r-[2px]" :style="'width:' + bar(${r}, 'calls', false) + '%'"></span>
                    </span>
                  </span>
                  <span class="flex items-center gap-1 min-w-0" :data-title-tip="barTip(${r}, 'wire')">
                    <span class="w-11 shrink-0 whitespace-nowrap text-right font-mono tabular-nums text-[11px]" x-text="size(${r})"></span>
                    <span class="flex-1 h-1.5 flex gap-[1px]">
                      <span x-show="bar(${r}, 'wire', true)" class="bg-primary" :class="bar(${r}, 'wire', false) ? '' : 'rounded-r-[2px]'" :style="'width:' + bar(${r}, 'wire', true) + '%'"></span>
                      <span x-show="bar(${r}, 'wire', false)" class="bg-primary/50 rounded-r-[2px]" :style="'width:' + bar(${r}, 'wire', false) + '%'"></span>
                    </span>
                  </span>`;
    // A failure or a slow opening: a title, what went wrong or was waited on, and
    // when. Each argument is an expression.
    const fact = (attr, icon, title, tip, said, meta, tone = 'text-error') => `
                    <div class="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-1.5 items-baseline px-1.5 py-0.5 border-t border-base-200" ${attr}>
                      <i class="ph ${icon}"></i>
                      <span class="min-w-0">
                        <span class="block truncate" :data-title-tip="${tip}" x-text="${title}"></span>
                        <span class="block truncate font-mono text-[11px] ${tone}" :data-title-tip="${said}" x-text="${said}"></span>
                        <span class="block truncate ${DIM}" x-text="[${meta}].filter(Boolean).join(' · ')"></span>
                      </span>
                    </div>`;
    // The stored files as chips, the newest six until asked for the rest.
    const storedChips = `
                    <div x-show="canRead() && stored?.files?.length" class="flex flex-wrap content-start gap-1 min-w-0">
                      <template x-for="f in storedFilesShown()" :key="f.name">
                        <button type="button" class="btn btn-xs font-mono font-normal max-w-full cursor-pointer" data-stored-file
                                :class="storedPick?.key === 'file:' + f.name ? 'btn-primary' : 'btn-ghost border-base-300'"
                                :data-title-tip="f.name" @click="openStoredFile(f)">
                          <span class="truncate" x-text="spanWhen(f.from, f.to + 60000)"></span>
                          <span class="opacity-60 truncate" x-text="f.browser"></span>
                        </button>
                      </template>
                      <button type="button" x-show="!storedAll && stored?.files?.length > 6" class="btn btn-xs btn-ghost cursor-pointer"
                              @click="storedAll = true" x-text="'+' + ((stored?.files?.length || 0) - 6) + ' more'"></button>
                    </div>`;
    const clockTime = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    // A wait, in its two largest units.
    const wait = (ms) => ms < 59500 ? Math.max(0, Math.round(ms / 1000)) + 's' : window.Traffic.fmtSpan(ms / 60000);

    return {
      jobs: [], calls: [], armed: {}, notes: [], week: { failures: [], leftOut: 0, slow: [] },
      rows: { jobs: [], free: [] }, tt: {}, shown: [],
      files: null, fileRows: [], load: null,
      range: 'day', ranges: [], bins: [], scaleMax: 0, marks: [], start: null,
      inApp: !!window.__app?.goHere,   // the app has a page about this browser; elsewhere its name is a name
      browserName: window.BrowserKind ? window.BrowserKind.name() : 'this browser',
      tip: null, tipAt: '',   // the bar's popup, and where it sits (PanelTip.place's style)
      maxCalls: 0, maxWire: 0, callMax: 0,
      now: Date.now(),
      selected: '',
      counterRange: 'hour',
      counter: null,
      held: null, storing: false, storeMsg: '',
      stored: null, storedAll: false, storedPick: null, storedView: null,
      storedBusy: false, storedErr: '', storedTab: 'calls',
      callerRange: 'day', callers: [], callerMax: 0, flags: [],
      showFlags: false,
      navRows: [], routeLimit: LIMIT.routes,
      jobLimit: LIMIT.jobs, callLimit: LIMIT.calls, flagLimit: LIMIT.flags,
      weekLimit: LIMIT.week, slowLimit: LIMIT.week,
      // The opening drawn over the jobs (kits/traffic-openings.js): the newest but this
      // pane's own, until one is picked.
      openings: [], openingPick: '', openingOn: '', openingSaid: '', openingDrawn: '', openingsErr: '',
      laneLimit: LIMIT.lanes, laneTip: null, laneTipAt: '',
      storedLimit: LIMIT.stored, minuteLimit: LIMIT.minutes,
      nowCallerLimit: LIMIT.nowCallers, callerLimit: LIMIT.callers, scriptLimit: LIMIT.scripts,
      page: 'now',
      compact: false, narrow: false, tall: false, wide: false,
      nowSub: 'counter', historySub: 'lane', liveSub: 'jobs', browserSub: 'page',
      // The Browser pill (kits/browser-perf.js): its summary, the element
      // counts of the page and its parts, the heap, and how many slow frames
      // it lists.
      perf: null, domRows: [], heapNow: null, frameLimit: 40,
      hourCallers: [], dayCalls: 0, baseline: null, hourCounter: null,
      embedded: !!opts.embedded,

      template: `
        <div class="flex flex-col gap-1.5 h-full min-h-0 min-w-0 text-xs" data-traffic-root>
          <template x-if="!embedded">
            <div class="font-semibold text-sm"><i class="ph ph-arrows-down-up text-base text-base-content/50 align-middle mr-1"></i>Traffic</div>
          </template>

          <!-- Compact diagnostic pills: each names a lens with its live figure
               and optional verdict dot. Only the open pill's body is mounted. -->
          <div class="scroll-strip flex w-fit max-w-full shrink-0 items-center gap-0.5 overflow-x-auto rounded-lg bg-base-200/60 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Traffic" data-traffic-pills data-at="traffic-pills">
            <template x-for="p in pills()" :key="p.key">
              <button type="button" role="tab" class="flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors" :class="page === p.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                      :aria-selected="page === p.key ? 'true' : 'false'" @click="setPage(p.key)" :data-traffic-pill="p.key" :data-at="'traffic-pill-' + p.key" :data-title-tip="p.tip">
                <span x-show="p.tone" class="inline-block w-1.5 h-1.5 rounded-full" :class="p.tone === 'warn' ? 'bg-warning' : 'bg-success'"></span>
                <span x-text="p.label"></span>
                <span class="font-mono text-[11px] tabular-nums text-base-content/70" x-text="p.fig"></span>
              </button>
            </template>
          </div>

          <!-- NOW: rate budget + 1h/6h counter on the left; last-hour callers + flags on the right. -->
          <template x-if="page === 'now'">
            <div class="flex-1 min-h-0 min-w-0 grid gap-x-3 gap-y-1.5" :class="mode === 'side' ? 'grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]' : 'grid-rows-[auto_minmax(0,1fr)]'" data-traffic-page="now">
              ${seg('nowSub', [['counter', 'Counter'], ['callers', 'Callers']])}
              <div x-show="!split || nowSub === 'counter'" data-scroll-area class="${SCROLL} grid gap-1.5 content-start min-w-0">
                <div x-show="budget()" class="grid gap-0.5" data-budget>
                  <div class="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap font-mono text-[11px] tabular-nums">
                    <span class="font-sans text-xs font-medium" x-text="budget() ? budget().used.toLocaleString() + ' of ' + budget().limit.toLocaleString() : ''"></span>
                    <span class="text-base-content/60" x-text="budget() ? 'resets ' + clockShort(budget().reset) : ''"></span>
                    <span :class="budget()?.burning ? 'text-warning font-semibold' : 'text-base-content/60'" x-text="budgetFig()"></span>
                  </div>
                  <div class="relative h-1.5 rounded-full bg-base-200 overflow-hidden">
                    <div class="absolute inset-y-0 left-0 bg-warning" :style="'width:' + (budget()?.usedPct || 0) + '%'"></div>
                    <div class="absolute inset-y-0 bg-warning/30" :style="'left:' + (budget()?.usedPct || 0) + '%;width:' + (budget()?.aheadPct || 0) + '%'"></div>
                  </div>
                </div>
                <div class="grid gap-1" data-counter-strip>
                  <div class="flex items-center gap-x-2 gap-y-0.5 flex-wrap min-w-0">
                    <span class="${HEAD} cursor-help" :data-title-tip="counterSrc('head')">GitHub counter</span>
                    <div class="join" role="group" aria-label="Counter range">
                      <template x-for="r in counterRanges()" :key="r.key">
                        <button type="button" class="btn btn-xs join-item" :class="counterRange === r.key && 'btn-active'"
                                :aria-pressed="counterRange === r.key ? 'true' : 'false'" @click="counterRange = r.key; drawCounter()" x-text="r.label"></button>
                      </template>
                    </div>
                    <span class="font-mono text-[11px] tabular-nums text-base-content/80 min-w-0" x-text="counterSums()"></span>
                    <span x-show="!compact" class="ml-auto flex items-center gap-2 font-mono text-[11px] text-base-content/50">
                      <span class="inline-flex items-center gap-1 cursor-help" :data-title-tip="counterSrc('charged')"><span class="inline-block w-2 h-2 rounded-[2px] bg-warning"></span>account</span>
                      <span class="inline-flex items-center gap-1 cursor-help" :data-title-tip="counterSrc('sent')"><span class="inline-block w-2 h-2 rounded-[2px] bg-info/60"></span>browser</span>
                    </span>
                  </div>
                  <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-1">
                    <div class="relative flex items-end border-b border-base-300" :class="compact ? 'h-8' : 'h-12'">
                      <template x-for="b in counter?.bins || []" :key="b.key">
                        <div class="flex-1 min-w-0 h-full pr-px flex items-end gap-px" :data-title-tip="T().counterTip(b, counter.step)">
                          <div class="flex-1 bg-warning rounded-t-[1px]"
                               :class="b.gap && 'bg-[repeating-linear-gradient(45deg,transparent_0_2px,rgb(0_0_0/0.2)_2px_4px)]'"
                               :style="'height:' + counterH(b.spent || 0) + '%'"></div>
                          <div class="flex-1 bg-info/60 rounded-t-[1px]" :style="'height:' + counterH(b.mine) + '%'"></div>
                        </div>
                      </template>
                    </div>
                    <div class="flex flex-col justify-between items-end ${DIM} tabular-nums leading-none" :class="compact ? 'h-8' : 'h-12'">
                      <span x-text="counter?.max ? counter.max.toLocaleString() : ''"></span><span>0</span>
                    </div>
                  </div>
                </div>
              </div>

              <div x-show="!split || nowSub === 'callers'" data-scroll-area class="${SCROLL} grid gap-1 content-start min-w-0">
                <template x-for="f in hourFlags()" :key="f.t + f.key">
                  <div class="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-1.5 items-baseline pl-1.5 py-0.5 border-l-2 border-warning" data-flag>
                    <i class="ph text-warning" :class="flagIcon(f.kind)"></i>
                    <span class="min-w-0"><span class="block" x-text="f.detail"></span><span class="block truncate ${DIM}" x-text="clockTime(f.t) + ' · ' + f.caller"></span></span>
                  </div>
                </template>
                <div class="grid gap-0.5" data-now-callers>
                  <div class="flex items-baseline gap-2">
                    <span class="${HEAD}" data-title-tip="GitHub API ${NAMES_ALT ? 'requests' : 'calls'} every app tab in this browser made in the last hour, by the file whose code asked">Callers, last hour</span>
                    <span class="${DIM} ml-auto tabular-nums" x-show="hourCallers.length" x-text="window.plural(hourCallers.length, 'caller')"></span>
                  </div>
                  <template x-if="!hourCallers.length"><span class="${DIM}">No calls in the last hour</span></template>
                  <template x-for="c in hourCallers.slice(0, nowCallerLimit)" :key="c.who">
                    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,5.5rem)_2.25rem_2.25rem] gap-1.5 items-center py-0.5 border-t border-base-200/70" data-now-caller>
                      <span class="truncate font-mono text-[11px]" :data-title-tip="c.who + ': ' + c.calls + ' calls' + (c.failed ? ', ' + c.failed + ' failed' : '')" x-text="c.who"></span>
                      <span class="h-1.5 flex"><span class="bg-primary/60 rounded-r-[2px]" :style="'width:' + c.calls / hourCallers[0].calls * 100 + '%'"></span></span>
                      <span class="font-mono text-[11px] tabular-nums text-right text-base-content/70" x-text="c.calls.toLocaleString()"></span>
                      <span class="font-mono text-[11px] tabular-nums text-right text-base-content/50" x-text="hourShare(c) + '%'"></span>
                    </div>
                  </template>
                  ${more('hourCallers.length', 'nowCallerLimit', 30)}
                </div>
              </div>
            </div>
          </template>

          <!-- HISTORY: 24h/7d browser lane, tripwires toggle, Store status + files,
               7d by-caller table, and inline stored-file/span inspector. -->
          <template x-if="page === 'history'">
            <div class="flex-1 min-h-0 min-w-0 flex flex-col gap-1.5" data-traffic-page="history">
              <div class="shrink-0 flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0">
                ${seg('historySub', [['lane', 'Calls'], ['callers', 'Callers'], ['stored', 'Stored'], ['flags', 'Tripwires']])}
                <div class="join" role="group" aria-label="Range">
                  <template x-for="r in ranges" :key="r.key">
                    <button type="button" class="btn btn-xs join-item" :class="range === r.key && 'btn-active'"
                            :aria-pressed="range === r.key ? 'true' : 'false'" @click="setRange(r.key)" x-text="r.label"></button>
                  </template>
                </div>
                <span class="${FIG}" x-text="rangeFig()"></span>
                <button type="button" x-show="inApp" class="${DIM} hover:text-base-content hover:underline truncate min-w-0" @click="window.__app.goHere()" x-text="browserName"></button>
                <span x-show="!inApp" class="${DIM} truncate min-w-0" x-text="browserName"></span>
                <button type="button" class="btn btn-xs gap-1 font-mono font-normal cursor-pointer"
                        :class="showFlags ? 'btn-active' : (flags.length ? 'btn-warning btn-outline' : 'btn-ghost')"
                        @click="toggleFlags()" data-flags-toggle
                        :data-title-tip="flags.length ? flags.length + ' tripwire flags in the last day' : 'Tripwire thresholds and flags (last 24h)'">
                  <i class="ph ph-flag"></i>
                  <span x-text="flags.length ? window.plural(flags.length, 'flag') : '0 flags'"></span>
                </button>
                <div x-show="canStore()" class="ml-auto flex items-center gap-x-2 gap-y-0.5 font-mono text-[11px]" data-store>
                  <span class="hidden @xl:inline text-base-content/60 truncate max-w-[14rem]" :data-title-tip="'Last stored: ' + storedFig()" x-text="unstoredShort()"></span>
                  <span x-show="storeMsg" class="text-base-content/60 truncate max-w-[10rem]" x-text="storeMsg"></span>
                  <button type="button" class="btn btn-xs cursor-pointer" :disabled="storing" @click="storeNow()" data-store-button>
                    <span x-show="storing" class="loading loading-spinner loading-xs"></span>
                    <i x-show="!storing" class="ph ph-cloud-arrow-up"></i>Store
                  </button>
                </div>
              </div>

              <div x-ref="barTip" x-show="tip" role="dialog" aria-label="Calls in this bar"
                   class="fixed z-[1000] overflow-y-auto overscroll-contain rounded-xl border border-base-300 bg-base-100 shadow-lg px-3 py-2 text-xs leading-5"
                   :style="tipAt">
                <template x-if="tipBar()">
                  <div class="grid gap-1">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="font-medium" x-text="tipWhen()"></span>
                      <span class="join ml-auto shrink-0">
                        <button type="button" class="btn btn-xs btn-square join-item" aria-label="Earlier" :disabled="tipIndex() <= 0" @click="stepTip(-1)"><i class="ph ph-caret-left"></i></button>
                        <button type="button" class="btn btn-xs btn-square join-item" aria-label="Later" :disabled="tipIndex() >= bins.length - 1" @click="stepTip(1)"><i class="ph ph-caret-right"></i></button>
                      </span>
                    </div>
                    <div class="font-mono text-[11px] tabular-nums" x-text="tipFig()"></div>
                    <button type="button" x-show="tipCovered()" class="btn btn-xs w-fit cursor-pointer" @click="readTipStored()"><i class="ph ph-database"></i>Stored calls</button>
                    <template x-for="o in tipOwners()" :key="o.who">
                      <div class="flex items-baseline gap-2 min-w-0">
                        <span class="truncate" x-text="o.who"></span>
                        <span class="ml-auto font-mono text-[11px] tabular-nums" x-text="o.n"></span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>

              <div class="flex-1 min-h-0 grid gap-x-3 gap-y-1.5"
                   :class="mode === 'side' ? ((wide && (storedPick || showFlags)) ? 'grid-cols-[minmax(0,1.2fr)_minmax(0,0.95fr)_minmax(0,1.15fr)]' : 'grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]') : (mode === 'stack' ? 'grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'grid-rows-1')">

                <!-- Col 1: Lane chart + store band + Stored files list -->
                <div x-show="!split || historySub === 'lane'" data-scroll-area class="${SCROLL} grid gap-1.5 content-start min-w-0">
                  <div class="grid gap-0.5 shrink-0">
                    <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-1">
                      <div class="relative flex items-end border-b border-base-300 cursor-pointer" :class="compact ? 'h-8' : 'h-12'" data-lane @click="tapLane($event)">
                        <div x-show="scaleMax" class="absolute inset-x-0 top-0 border-t border-dashed border-base-300 pointer-events-none"></div>
                        <div x-show="range === 'day' && baseline && scaleMax" class="absolute inset-x-0 border-t-2 border-dashed border-base-content/40 pointer-events-none" data-baseline
                             :style="'bottom:' + Math.min(100, barH((baseline?.mean || 0) / (bins.length || 1))) + '%'"></div>
                        <template x-for="m in marks.filter(m => m.line)" :key="'line:' + m.t">
                          <div class="absolute inset-y-0 w-px bg-base-300 pointer-events-none" :style="'left:' + (m.i / bins.length * 100) + '%'"></div>
                        </template>
                        <div x-show="tip" class="absolute inset-y-0 bg-base-content/10 pointer-events-none" :style="tipBand()"></div>
                        <template x-for="b in bins" :key="b.key">
                          <div class="relative flex-1 min-w-0 h-full pr-px flex flex-col justify-end pointer-events-none">
                            <div x-show="b.calls - b.hidden > 0" class="bg-primary/50 rounded-t-[1px]" :style="'height:' + barH(b.calls - b.hidden) + '%'"></div>
                            <div x-show="b.hidden > 0" class="bg-primary" :class="b.calls - b.hidden > 0 ? '' : 'rounded-t-[1px]'" :style="'height:' + barH(b.hidden) + '%'"></div>
                          </div>
                        </template>
                      </div>
                      <div class="flex flex-col justify-between items-end ${DIM} tabular-nums leading-none" :class="compact ? 'h-8' : 'h-12'">
                        <span x-text="scaleMax ? scaleMax.toLocaleString() : ''"></span><span>0</span>
                      </div>
                      <div x-show="canStore()" class="relative h-1 mt-0.5 bg-base-200" data-store-band>
                        <template x-for="m in storeMarks()" :key="m.kind + ':' + m.left">
                          <div class="absolute inset-y-0" :class="m.kind === 'stored' ? 'bg-success' : 'bg-warning'" :style="'left:' + (m.left * 100) + '%;width:' + (m.width * 100) + '%'"></div>
                        </template>
                      </div>
                      <div x-show="canStore()"></div>
                      <div class="relative h-3.5 font-mono text-[10px] whitespace-nowrap text-base-content/50">
                        <template x-for="m in marks" :key="'mark:' + m.t">
                          <span class="absolute top-0" :style="markAt(m)" x-text="markLabel(m)"></span>
                        </template>
                      </div>
                      <div></div>
                    </div>
                    <div x-show="!compact" class="flex items-center gap-x-3 gap-y-0.5 flex-wrap font-mono text-[11px] text-base-content/50">
                      <span class="flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-[2px] bg-primary"></span>hidden</span>
                      <span class="flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-[2px] bg-primary/50"></span>in view</span>
                      <span x-text="'per ' + spanLabel()"></span>
                      <span x-show="range === 'day' && baseline" class="flex items-center gap-1"><span class="inline-block w-3 border-t-2 border-dashed border-base-content/40"></span><span x-text="'normal ' + Math.round(baseline?.mean || 0).toLocaleString()"></span></span>
                    </div>
                  </div>

                  <!-- Stored status & archived log files (shown in Col 1 when not split) -->
                  <div x-show="!split && (canStore() || canRead())" class="grid gap-1 pt-1 border-t border-base-200 min-w-0" data-stored>
                    <div class="flex items-baseline gap-2 flex-wrap font-mono text-[11px]">
                      <span class="${HEAD} shrink-0">Stored</span>
                      <span x-show="canStore()" class="text-base-content/60 truncate" x-text="storedSummary()"></span>
                      <span x-show="canRead()" class="ml-auto text-base-content/50 truncate" x-text="storedListFig()"></span>
                    </div>
${storedChips}
                  </div>
                </div>

                <!-- Col 2: By caller table (shown on wide always, or on side/stack when no detail panel covers it) -->
                <div x-show="split ? (historySub === 'callers') : (wide || (!storedPick && !showFlags))" class="min-h-0 grid grid-rows-[auto_minmax(0,1fr)] gap-1 min-w-0" data-callers>
                  <div class="flex items-center gap-x-2 gap-y-0.5 flex-wrap min-w-0">
                    <span class="${HEAD}" data-title-tip="GitHub API ${NAMES_ALT ? 'requests' : 'calls'} every app tab in this browser made, by the file whose code asked, kept in this browser's localStorage (traffic:quarters, traffic:hours). A name in brackets is a job or view, where no file could be read.">Callers</span>
                    <div class="join" role="group" aria-label="Caller range">
                      <template x-for="r in callerRanges().filter(r => r.key !== 'hour')" :key="r.key">
                        <button type="button" class="btn btn-xs join-item" :class="callerRange === r.key && 'btn-active'"
                                :aria-pressed="callerRange === r.key ? 'true' : 'false'" @click="callerRange = r.key; drawCallers()" x-text="r.label"></button>
                      </template>
                    </div>
                    <span class="${FIG} ml-auto" x-text="callersFig()"></span>
                  </div>
                  <div data-scroll-area class="${SCROLL} @container">
                    <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 ${CALLER_GRID} px-1.5 py-0.5 ${HEAD}">
                      <span>Caller</span><span>Calls</span>
                      <span class="text-right" data-title-tip="Answered 304 Not Modified to the app's own ETag, which GitHub does not charge">304</span>
                      <span class="text-right" data-title-tip="Answered with an error other than 404, or not at all">Fail</span>
                    </div>
                    <template x-if="!callers.length">
                      <div class="px-1.5 py-1 text-base-content/50">No calls recorded</div>
                    </template>
                    <template x-for="c in callers.slice(0, callerLimit)" :key="c.who">
                      <div class="${CALLER_GRID} px-1.5 py-0.5 border-t border-base-200" data-caller>
                        <span class="truncate font-mono text-[11px]" :class="c.who.startsWith('(') || c.who === 'other' ? 'text-base-content/60' : ''" :data-title-tip="c.who" x-text="c.who"></span>
                        <span class="flex items-center gap-1 min-w-0">
                          <span class="w-10 shrink-0 text-right font-mono text-[11px] tabular-nums" x-text="c.calls.toLocaleString()"></span>
                          <span class="flex-1 h-1.5 flex"><span class="bg-primary/50 rounded-r-[2px]" :style="'width:' + (callerMax ? c.calls / callerMax * 100 : 0) + '%'"></span></span>
                        </span>
                        <span class="text-right font-mono text-[11px] tabular-nums text-base-content/60" x-text="c.n304 || ''"></span>
                        <span class="text-right font-mono text-[11px] tabular-nums" :class="c.failed ? 'text-error' : ''" x-text="c.failed || ''"></span>
                      </div>
                    </template>
                    ${more('callers.length', 'callerLimit', 40)}
                  </div>
                </div>

                <!-- Col 3 / Detail slot: Stored file inspector OR Tripwires -->
                <div x-show="split ? (historySub === 'stored' || historySub === 'flags') : (storedPick || showFlags)"
                     class="min-h-0 flex flex-col min-w-0">
                  <div x-show="split ? (historySub === 'stored') : !!storedPick" data-scroll-area class="${SCROLL} @container flex-1"
                       data-stored-calls>
                    <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap px-1.5 py-0.5">
                      <span class="${HEAD}">Stored</span>
                      <span class="truncate min-w-0 font-medium" x-text="storedPick?.label || 'pick a file'"></span>
                      <span class="${META} truncate min-w-0" x-text="storedViewFig()"></span>
                      <div class="grow"></div>
                      <div x-show="storedView" class="flex items-center rounded-md bg-base-300/50 p-0.5 font-mono text-[11px]" role="tablist" aria-label="Stored calls or minutes">
                        <button type="button" role="tab" @click="storedTab = 'calls'" :aria-selected="storedTab === 'calls'"
                                class="px-1.5 py-0.5 rounded" :class="storedTab === 'calls' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                                x-text="'Calls ' + (storedView?.calls.length ?? '')"></button>
                        <button type="button" role="tab" @click="storedTab = 'minutes'" :aria-selected="storedTab === 'minutes'"
                                class="px-1.5 py-0.5 rounded" :class="storedTab === 'minutes' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                                data-title-tip="Each minute's token count against this browser's own calls" x-text="'Minutes ' + (storedView?.minutes.length ?? '')"></button>
                      </div>
                      <button type="button" x-show="storedPick" class="btn btn-xs btn-ghost btn-square cursor-pointer" aria-label="Close stored calls" @click="closeStored()"><i class="ph ph-x"></i></button>
                    </div>
                    <div x-show="!storedPick" class="px-1.5 py-1.5 grid gap-1.5">
                      <div x-show="split && canStore()" class="font-mono text-[11px] text-base-content/70" x-text="storedSummary()"></div>
                      <div x-show="split">${storedChips}</div>
                      <div class="text-base-content/50" x-text="stored?.files?.length ? 'Tap a stored file or a covered lane bar to inspect its calls.' : 'Stored files: ' + storedListFig()"></div>
                    </div>
                    <div x-show="storedBusy" class="px-1.5 py-2 flex items-center gap-2 text-base-content/60"><span class="loading loading-spinner loading-xs"></span>Reading the stored file</div>
                    <div x-show="storedErr" class="px-1.5 py-2 font-mono text-[11px] text-error" x-text="storedErr"></div>
                    <template x-if="storedView && storedTab === 'calls'">
                      <div>
                        <div class="${STORED_GRID} px-1.5 py-0.5 ${DIM}">
                          <span class="hidden @xl:block">Time</span><span>Address</span>
                          <span class="hidden @xl:block">Job</span><span class="hidden @xl:block">View</span>
                          <span class="hidden @xl:block" data-title-tip="The lib file or page whose code made the call">Code</span>
                          <span class="hidden @xl:block"></span><span class="text-right">Status</span><span class="text-right">Bytes</span>
                        </div>
                        <template x-if="!storedView.calls.length"><div class="px-1.5 py-2 text-base-content/50">No stored calls in this span</div></template>
                        <template x-for="c in storedView.calls.slice(0, storedLimit)" :key="c.key">
                          <div class="${STORED_GRID} px-1.5 py-0.5 border-t border-base-200">
                            <span class="hidden @xl:block ${DIM} tabular-nums" x-text="dayTime(c.t)"></span>
                            <span class="min-w-0">
                              <span class="block truncate" :data-title-tip="c.addr"><span x-show="c.method !== 'GET'" class="font-mono text-[11px] text-warning mr-1" x-text="c.method"></span><span x-text="c.addr"></span></span>
                              <span x-show="c.err" class="block truncate font-mono text-[11px]" :class="c.status === 0 || c.status >= 400 ? 'text-error' : 'text-base-content/50'" x-text="c.err || ''"></span>
                              <span class="@xl:hidden block truncate ${DIM}"
                                    x-text="[dayTime(c.t), storedWho(c.job), storedWho(c.view), c.code, c.hidden ? 'hidden' : '', storedMany() ? c.browser : ''].filter(Boolean).join(' · ')"></span>
                            </span>
                            <span class="hidden @xl:block truncate ${DIM}" x-text="storedWho(c.job)"></span>
                            <span class="hidden @xl:block truncate ${DIM}" x-text="storedWho(c.view) + (storedMany() ? ' · ' + c.browser : '')"></span>
                            <span class="hidden @xl:block truncate ${DIM}" :data-title-tip="c.code || ''" x-text="c.code || ''"></span>
                            <span class="hidden @xl:flex items-center text-base-content/50"><i x-show="c.hidden" class="ph ph-eye-slash" data-title-tip="Made while tab was hidden"></i></span>
                            <span class="font-mono text-[11px] tabular-nums text-right" :class="c.status === 0 || c.status >= 400 ? 'text-error' : 'text-base-content/60'" x-text="c.status || 'fail'"></span>
                            <span class="font-mono text-[11px] tabular-nums text-right text-base-content/60" x-text="c.in == null ? '' : T().fmtBytes(c.in)"></span>
                          </div>
                        </template>
                        ${more('storedView.calls.length', 'storedLimit', 200)}
                      </div>
                    </template>
                    <template x-if="storedView && storedTab === 'minutes'">
                      <div>
                        <div class="${MINUTE_GRID} px-1.5 py-0.5 ${DIM}">
                          <span>Minute</span><span class="text-right" data-title-tip="The token's used count GitHub reported">Token</span>
                          <span class="text-right" data-title-tip="The count's rise from the minute before">Rise</span>
                          <span class="text-right" data-title-tip="This browser's own calls">Mine</span>
                          <span class="text-right" data-title-tip="The rise beyond this browser's calls: another caller">Other</span>
                        </div>
                        <template x-if="!storedView.minutes.length"><div class="px-1.5 py-2 text-base-content/50">No minutes in this span</div></template>
                        <template x-for="m in storedView.minutes.slice(0, minuteLimit)" :key="m.key">
                          <div class="${MINUTE_GRID} px-1.5 py-0.5 border-t border-base-200 font-mono text-[11px] tabular-nums">
                            <span class="truncate text-base-content/60" x-text="dayTime(m.t) + (storedMany() ? ' · ' + m.browser : '')"></span>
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

                  <div x-show="split ? (historySub === 'flags') : (!storedPick && showFlags)" data-scroll-area class="${SCROLL} flex-1 grid gap-1 content-start"
                       data-tripwires>
                    <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 flex items-center gap-x-2 px-1.5 py-0.5">
                      <span class="${HEAD}">Tripwires</span>
                      <span class="${FIG}" x-text="flags.length ? window.plural(flags.length, 'flag') + ' in 24h' : 'none in 24h'"></span>
                      <button type="button" x-show="!split" class="btn btn-xs btn-ghost btn-square ml-auto cursor-pointer" aria-label="Close tripwires" @click="showFlags = false"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="flex flex-wrap gap-x-3 gap-y-0.5 px-1.5">
                      <template x-for="w in tripwireRules()" :key="w.kind">
                        <span class="inline-flex items-baseline gap-1 ${DIM}"><i class="ph shrink-0" :class="flagIcon(w.kind)"></i><span x-text="w.label"></span></span>
                      </template>
                    </div>
                    <template x-for="f in flags.slice(0, flagLimit)" :key="f.t + f.key">
                      <div class="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-1.5 items-baseline pl-1.5 py-0.5 border-l-2 border-warning mx-1.5" data-flag>
                        <i class="ph text-warning" :class="flagIcon(f.kind)"></i>
                        <span class="min-w-0">
                          <span class="block" x-text="f.detail"></span>
                          <span class="block truncate ${DIM}" x-text="clockTime(f.t) + ' · ' + f.caller"></span>
                        </span>
                      </div>
                    </template>
                    ${more('flags.length', 'flagLimit', 20)}
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- LIVE: armed timers, failures, jobs, page load, and in-memory request ledger. -->
          <template x-if="page === 'live'">
            <div class="flex-1 min-h-0 min-w-0 flex flex-col gap-1" data-traffic-page="live">
              <div x-show="split" class="shrink-0 flex items-center gap-2 min-w-0">
                ${seg('liveSub', [['jobs', 'Jobs'], ['calls', 'Calls']])}
                <span class="${DIM} ml-auto" x-text="'since ' + clockTime(loadedAt)"></span>
              </div>
              <!-- Outside the lists, whose fade would cut it. -->
              <div x-ref="laneTip" x-show="laneTip" role="dialog" :aria-label="laneTip?.title"
                   class="fixed z-[1000] overflow-y-auto overscroll-contain rounded-xl border border-base-300 bg-base-100 shadow-lg px-3 py-2 text-xs leading-5"
                   :style="laneTipAt">
                <template x-if="laneTip">
                  <div class="grid gap-1 min-w-0" data-opening-tip>
                    <span class="font-medium min-w-0 break-words" x-text="laneTip.title"></span>
                    <template x-for="f in laneTip.fails" :key="f.at + f.message">
                      <div class="min-w-0 border-l-2 border-error pl-1.5"><span class="block break-words" x-text="f.why"></span><span class="block break-words font-mono text-[11px] text-error" x-text="f.message"></span></div>
                    </template>
                    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
                      <template x-for="f in laneTip.facts" :key="f[0]"><div class="contents"><dt class="text-base-content/60" x-text="f[0]"></dt><dd class="min-w-0 break-words" x-text="f[1]"></dd></div></template>
                    </dl>
                    <template x-for="(r, i) in laneTip.rows.slice(0, 40)" :key="i">
                      <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 border-t border-base-200 font-mono text-[11px]" data-opening-read>
                        <span class="min-w-0 [overflow-wrap:anywhere]" x-text="r.path + (r.repo ? ' · ' + r.repo : '')"></span>
                        <span class="text-right tabular-nums whitespace-nowrap text-base-content/60" x-text="[r.size, r.ms].filter(Boolean).join(' · ')"></span>
                        <span x-show="r.failed || r.status || r.came" class="col-span-2" :class="r.failed ? 'text-error' : 'text-base-content/60'" x-text="r.failed || r.status || r.came"></span>
                      </div>
                    </template>
                    <span x-show="laneTip.rows.length > 40" class="${DIM}" x-text="'and ' + (laneTip.rows.length - 40) + ' more'"></span>
                  </div>
                </template>
              </div>
              <div class="flex-1 min-h-0 grid gap-x-3 gap-y-1.5" :class="{ split: 'grid-rows-1', stack: 'grid-rows-[minmax(0,1fr)_minmax(0,1fr)]', side: 'grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' }[mode]" data-pattern="list-detail">
                <div x-show="!split || liveSub === 'jobs'" data-scroll-area class="${SCROLL} @container" data-part="list">
                  <div x-show="openingsErr" class="px-1.5 py-0.5 text-error" x-text="openingsErr"></div>
                  <div x-show="openings.length" class="grid gap-1 pb-2 min-w-0" data-openings>
                    <div class="flex gap-1 px-1.5 overflow-x-auto" role="group" aria-label="Openings">
                      <template x-for="o in openings" :key="o.key">
                        <button type="button" class="btn btn-xs shrink-0 gap-1 font-normal cursor-pointer" :class="openingOn === o.key ? 'btn-active' : 'btn-ghost'"
                                :aria-pressed="openingOn === o.key ? 'true' : 'false'" @click="pickOpening(o.key)" data-opening>
                          <i class="ph" :class="cause(o.cold ? 'boot' : 'tap').icon"></i><span x-text="o.name"></span>
                          <span class="font-mono text-[11px] tabular-nums text-base-content/60" x-text="o.ms"></span>
                        </button>
                      </template>
                    </div>
                    <p class="px-1.5 text-sm leading-5" data-opening-said x-text="openingSaid"></p>
                    <div x-html="openingDrawn" @click="tapOpening($event)"></div>
                  </div>
                  <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 ${JOB_GRID} px-1.5 py-0.5 ${HEAD}">
                    <span></span><span class="truncate" x-text="'Since ' + clockTime(loadedAt)"></span>
                    <span class="hidden @2xl:block">Why</span>
                    <span class="hidden @lg:block">At</span>
                    <span class="hidden @lg:block text-right">Took</span>
                    <span class="hidden @lg:block">Ended</span>
                    <span class="hidden @2xl:block text-right" data-title-tip="Calls made while tab was hidden">Hid</span>
                    <span>Calls</span>
                    <span>Data</span>
                  </div>

                  <div x-show="armedRows().length" class="${GROUP}" data-part="group">Armed</div>
                  <template x-for="a in armedRows()" :key="'armed:' + a.key">
                    <div class="${JOB_GRID} px-1.5 py-0.5 border-t border-base-200">
                      <i class="ph ph-alarm text-base-content/40"></i>
                      <span class="min-w-0 col-span-3 @lg:col-span-1">
                        <span class="block truncate" x-text="a.name"></span>
                        <span class="@lg:hidden block truncate ${DIM}" x-text="'timer · ' + countdown(a)"></span>
                      </span>
                      <span class="hidden @2xl:flex items-center gap-1 ${META} truncate"><i class="ph ph-timer"></i><span>timer</span></span>
                      <span class="hidden @lg:block ${META}" x-text="clockTime(a.at)"></span>
                      <span class="hidden @lg:block ${META} text-right tabular-nums" x-text="countdown(a)"></span>
                      <span class="hidden @lg:block"></span><span class="hidden @2xl:block"></span>
                      <span class="hidden @lg:block"></span><span class="hidden @lg:block"></span>
                    </div>
                  </template>

                  <div x-show="notes.length" class="${GROUP}" data-part="group" x-text="'Failures ' + notes.length"></div>
                  <template x-for="n in notes" :key="n.id">${fact('data-failure', 'ph-warning-circle text-error', 'n.why || n.where', 'n.why || n.where', 'n.message',
    "clockTime(n.last), n.count > 1 ? n.count + ' times' : '', n.job, n.why ? n.where : ''")}
                  </template>

                  <div x-show="week.failures.length" class="${GROUP}" data-part="group" data-title-tip="On every page of this site in this browser, kept 7 days and filed once a day"
                       x-text="'Failures, 7 days ' + week.failures.length + (week.leftOut ? ', and ' + week.leftOut + ' not listed' : '')"></div>
                  <template x-for="f in week.failures.slice(0, weekLimit)" :key="f.key">${fact('data-week-failure', 'ph-warning-circle text-error/60', 'f.why || f.where', 'f.why || f.where', 'f.message',
    "dayTime(f.last), f.count > 1 ? f.count + ' times on ' + window.plural(f.days, 'day') : '', visitsOf(f), f.job, f.why ? f.where : '', f.views.join(', ')")}
                  </template>
                  ${more('week.failures.length', 'weekLimit', 20)}
                  <div x-show="week.slow.length" class="${GROUP}" data-part="group" data-title-tip="The ten slowest page loads of each day, and the ten slowest openings of a second or more"
                       x-text="'Slow openings, 7 days ' + week.slow.length"></div>
                  <template x-for="s in week.slow.slice(0, slowLimit)" :key="s.t + ':' + (s.view || s.page)">${fact('data-week-slow', 'ph-hourglass-medium text-base-content/40',
    "ms(s.ms) + ' ' + (s.waits ? 'page load' : s.view)", 'waitTip(s)', 'waitLine(s)', "dayTime(s.t), visitsOf(s), s.page", 'text-base-content/60')}
                  </template>
                  ${more('week.slow.length', 'slowLimit', 20)}

                  <div class="${GROUP}" data-part="group" x-text="'Jobs ' + (rows.jobs.length || '')"></div>
                  <template x-if="!rows.jobs.length">
                    <div class="px-1.5 py-0.5 border-t border-base-200 text-base-content/50">None yet</div>
                  </template>
                  <div class="flex flex-col-reverse">
                  <template x-for="r in rows.jobs.slice(0, jobLimit).reverse()" :key="r.key">
                    <button type="button" @click="pick(r)" :id="'trafficjob-' + r.id" data-part="item" :aria-current="selected === r.key ? 'true' : null"
                            class="w-full text-left ${JOB_GRID} px-1.5 py-0.5 border-t border-base-200 hover:bg-base-200/60"
                            :class="selected === r.key ? 'bg-primary/10' : ''">
                      <i class="ph" :class="r.running ? 'ph-circle-notch animate-spin text-primary' : r.failed ? 'ph-x-circle text-error' : 'ph-check-circle text-base-content/40'"></i>
                      <span class="min-w-0">
                        <span class="block truncate" :class="selected === r.key ? 'text-primary font-medium' : ''" data-part="title" x-text="r.name"></span>
                        <span class="@lg:hidden block truncate ${DIM}"
                              x-text="[cause(r.cause).label, clockTime(r.t), r.running ? 'for ' + ms(now - r.t) : ms(r.ms), r.running ? '' : r.outcome].filter(Boolean).join(' · ')"></span>
                      </span>
                      <span class="hidden @2xl:flex items-center gap-1 ${META} truncate"><i class="ph" :class="cause(r.cause).icon"></i><span x-text="cause(r.cause).label"></span></span>
                      <span class="hidden @lg:block ${META}" x-text="clockTime(r.t)"></span>
                      <span class="hidden @lg:block ${META} text-right tabular-nums" x-text="r.running ? ms(now - r.t) : ms(r.ms)"></span>
                      <span class="hidden @lg:block font-mono text-[11px] truncate" :class="r.failed ? 'text-error' : 'text-base-content/60'" x-text="r.running ? 'running' : r.outcome"></span>
                      <span class="hidden @2xl:block ${META} text-right tabular-nums" x-text="r.hiddenCalls || ''"></span>
                      ${bars('r')}
                    </button>
                  </template>
                  </div>
                  ${more('rows.jobs.length', 'jobLimit', 40)}

                  <div class="${GROUP}" data-part="group" data-title-tip="Requests no job made: page load, then each view">Not in a job</div>
                  <template x-if="load">
                    <button type="button" @click="pick(load)" data-part="item" :aria-current="selected === 'load' ? 'true' : null"
                            class="w-full text-left ${JOB_GRID} px-1.5 py-0.5 border-t border-base-200 hover:bg-base-200/60"
                            :class="selected === 'load' ? 'bg-primary/10' : ''">
                      <i class="ph ph-download-simple text-base-content/40"></i>
                      <span class="min-w-0">
                        <span class="block truncate" :class="selected === 'load' ? 'text-primary font-medium' : ''" data-part="title">${NAMES_ALT ? 'Boot' : 'Page load'}</span>
                        <span class="@lg:hidden block truncate ${DIM}" x-text="['load', clockTime(loadedAt), ms(load.ms), loadEnded()].filter(Boolean).join(' · ')"></span>
                      </span>
                      <span class="hidden @2xl:flex items-center gap-1 ${META} truncate"><i class="ph ph-power"></i><span>load</span></span>
                      <span class="hidden @lg:block ${META}" x-text="clockTime(loadedAt)"></span>
                      <span class="hidden @lg:block ${META} text-right tabular-nums" x-text="ms(load.ms)"></span>
                      <span class="hidden @lg:block ${META} truncate" x-text="loadEnded()"></span>
                      <span class="hidden @2xl:block"></span>
                      ${bars('load')}
                    </button>
                  </template>
                  <template x-for="r in views()" :key="r.key">
                    <button type="button" @click="pick(r)" data-part="item" :aria-current="selected === r.key ? 'true' : null"
                            class="w-full text-left ${JOB_GRID} px-1.5 py-0.5 border-t border-base-200 hover:bg-base-200/60"
                            :class="selected === r.key ? 'bg-primary/10' : ''">
                      <i class="ph ph-arrow-square-out text-base-content/40"></i>
                      <span class="min-w-0">
                        <span class="block truncate" :class="selected === r.key ? 'text-primary font-medium' : ''" data-part="title" x-text="whereLabel(r.where)"></span>
                        <span class="@lg:hidden block truncate ${DIM}" x-text="'view · ' + clockTime(r.t) + (r.last > r.t ? ' to ' + clockTime(r.last) : '')"></span>
                      </span>
                      <span class="hidden @2xl:block ${META}">view</span>
                      <span class="hidden @lg:block ${META}" x-text="clockTime(r.t)"></span>
                      <span class="hidden @lg:block ${META} text-right tabular-nums" x-text="r.last > r.t ? ms(r.last - r.t) : ''"></span>
                      <span class="hidden @lg:block"></span>
                      <span class="hidden @2xl:block ${META} text-right tabular-nums" x-text="r.hiddenCalls || ''"></span>
                      ${bars('r')}
                    </button>
                  </template>
                </div>

                <div x-show="!split || liveSub === 'calls'" data-scroll-area class="${SCROLL} @container" data-part="detail">
                  <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap px-1.5 py-0.5">
                    <span class="${HEAD}">Calls</span>
                    <span class="truncate min-w-0 font-medium" x-show="selected" x-text="selectedLabel()"></span>
                    <span class="${META}" x-text="shownLine()"></span>
                    <div class="grow"></div>
                    <div class="flex items-center rounded-md bg-base-300/50 p-0.5 font-mono text-[11px]" role="tablist" aria-label="Which calls">
                      <button type="button" role="tab" @click="selected = ''; callLimit = LIMIT.calls; pickCalls()" :aria-selected="!selected"
                              class="px-1.5 py-0.5 rounded" :class="!selected ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">All</button>
                      <button type="button" role="tab" x-show="tt.failed" @click="pickKind('failed')" :aria-selected="selected === 'failed'"
                              class="px-1.5 py-0.5 rounded text-error" :class="selected === 'failed' ? 'bg-base-100 shadow-sm' : 'hover:bg-base-100/60'"
                              data-title-tip="Answered with an error, or not at all" x-text="'Fail ' + tt.failed"></button>
                      <button type="button" role="tab" x-show="tt.notFound" @click="pickKind('notfound')" :aria-selected="selected === 'notfound'"
                              class="px-1.5 py-0.5 rounded" :class="selected === 'notfound' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                              data-title-tip="Asked for a file that does not exist (404)" x-text="'404 ' + tt.notFound"></button>
                    </div>
                  </div>
                  <template x-if="!shown.length">
                    <div class="px-1.5 py-2 text-base-content/50"
                         x-text="selRow() && selRow().calls ? 'Its calls have scrolled out of the 400 kept' : 'No calls'"></div>
                  </template>
                  <div class="flex flex-col-reverse">
                  <template x-for="e in shown.slice(0, callLimit).reverse()" :key="e.n">
                    <div class="${CALL_GRID} px-1.5 py-0.5 border-t border-base-200">
                      <span class="hidden @md:block ${DIM} tabular-nums" x-text="clockTime(e.t)"></span>
                      <span class="min-w-0">
                        <span class="block truncate" :data-title-tip="e.url"><span x-show="isWrite(e)" class="font-mono text-[11px] text-warning mr-1" x-text="e.method"></span><span x-text="callLabel(e)"></span></span>
                        <span x-show="e.error || e.status >= 400" class="block truncate font-mono text-[11px]"
                              :class="T().isFailed(e) ? 'text-error' : 'text-base-content/50'" x-text="e.error || e.msg || ''"></span>
                        <span class="@md:hidden block truncate ${DIM}"
                              x-text="[clockTime(e.t), e.ms ? ms(e.ms) : '', e.caller || callOwner(e), e.hidden ? 'hidden' : ''].filter(Boolean).join(' · ')"></span>
                      </span>
                      <span class="hidden @md:block truncate ${DIM}" x-text="callOwner(e)"></span>
                      <span class="hidden @md:flex items-center text-base-content/50">
                        <i x-show="e.jobBy === 'time'" class="ph ph-approximate-equals" data-title-tip="Credited by timing, not by stack"></i>
                        <i x-show="e.hidden && e.jobBy !== 'time'" class="ph ph-eye-slash" data-title-tip="Made while tab was hidden"></i>
                      </span>
                      <span class="font-mono text-[11px] tabular-nums text-right" :class="T().isFailed(e) ? 'text-error' : 'text-base-content/60'"
                            x-text="e.file ? (e.cached ? 'cache' : '') : (e.error ? 'fail' : (e.status || '…'))"></span>
                      <span class="hidden @md:block ${META} text-right tabular-nums" x-text="e.ms ? ms(e.ms) : ''"></span>
                      <span class="flex items-center gap-1 min-w-0">
                        <span class="w-11 shrink-0 whitespace-nowrap text-right font-mono text-[11px] tabular-nums text-base-content/60" x-text="T().fmtBytes(e.wire)"></span>
                        <span class="flex-1 h-1.5 flex"><span :class="e.hidden ? 'bg-primary' : 'bg-primary/50'" class="rounded-r-[2px]" :style="'width:' + callBar(e) + '%'"></span></span>
                      </span>
                    </div>
                  </template>
                  </div>
                  ${more('shown.length', 'callLimit', 100)}
                </div>
              </div>
            </div>
          </template>

          <!-- ROUTES: navigation route trail in this browser, Alt+H jumps here. -->
          <template x-if="page === 'routes'">
            <div class="flex-1 min-h-0 min-w-0 flex flex-col gap-1" data-traffic-page="routes">
              <div class="shrink-0 flex items-center gap-2 min-w-0">
                <span class="${HEAD}" data-title-tip="Recent views and pages opened in this browser (localStorage wt:navHistory)">Route history</span>
                <span class="${FIG}" x-text="window.plural(navRows.length, 'stop')"></span>
                <kbd class="kbd kbd-xs font-mono text-[10px]">Alt+H</kbd>
                <button type="button" x-show="navRows.length" @click="clearRoutes()" class="btn btn-xs btn-ghost ml-auto cursor-pointer" data-routes-clear>Clear</button>
              </div>
              <div data-scroll-area class="${SCROLL} @container flex-1" data-routes-list>
                <template x-if="!navRows.length">
                  <div class="px-1.5 py-2 text-base-content/50">No routes recorded yet. Moving between views logs each stop here.</div>
                </template>
                <ul x-show="navRows.length" class="grid gap-x-4 @2xl:grid-cols-2 content-start" role="list" aria-label="Route history">
                  <template x-for="(r, idx) in navRows.slice(0, routeLimit)" :key="r.t + ':' + r.href + ':' + idx">
                    <li class="border-t border-base-200 min-w-0">
                      <button type="button" @click="openRoute(r.href)" data-route-item
                              class="w-full text-left flex items-baseline gap-2 px-1.5 py-1 hover:bg-base-200/60 cursor-pointer min-w-0">
                        <span class="${DIM} shrink-0 tabular-nums" x-text="dayTime(r.t)"></span>
                        <span class="font-medium truncate min-w-0" x-text="r.label || r.view || 'Web Tools'"></span>
                        <span class="${DIM} truncate min-w-0 flex-1" x-text="shortHref(r.href)" :data-title-tip="r.href"></span>
                        <span x-show="routeCalls(r.view) > 0" class="badge badge-ghost badge-xs font-mono tabular-nums shrink-0"
                              x-text="window.plural(routeCalls(r.view), 'call')"
                              data-title-tip="Calls recorded under this view in the current tab"></span>
                      </button>
                    </li>
                  </template>
                </ul>
                ${more('navRows.length', 'routeLimit', 40)}
              </div>
            </div>
          </template>

          <!-- BROWSER: is this page making the browser sluggish, and what is
               doing it (kits/browser-perf.js, kept from boot). The page side:
               the verdict against the kit's provisional thresholds, input
               delay, the heap where Chrome exposes it, element counts, and the
               scripts that spent the most time in long frames. The frames side:
               each slow frame, newest first, with the script, job and view
               behind it. Redrawn every two seconds while it shows. -->
          <template x-if="page === 'browser'">
            <div class="flex-1 min-h-0 min-w-0 grid gap-x-3 gap-y-1.5" :class="{ side: 'grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]', stack: 'grid-rows-[minmax(0,1fr)_minmax(0,1fr)]', split: 'grid-rows-[auto_minmax(0,1fr)]' }[mode]" data-traffic-page="browser">
              ${seg('browserSub', [['page', 'Page'], ['frames', 'Slow frames']])}
              <div x-show="!split || browserSub === 'page'" data-scroll-area class="${SCROLL} grid gap-2 content-start min-w-0" data-browser-page>
                <template x-if="!window.BrowserPerf"><div class="text-base-content/60">This page has no browser measures (kits/browser-perf.js did not load).</div></template>
                <div x-show="perf" class="flex items-baseline gap-2 min-w-0" data-browser-verdict>
                  <span class="inline-block w-2 h-2 rounded-full shrink-0" :class="perf?.verdict?.tone === 'warn' ? 'bg-warning' : perf?.verdict?.tone === 'ok' ? 'bg-success' : 'bg-base-300'"></span>
                  <span class="font-medium min-w-0" x-text="perf?.verdict?.text || ''"></span>
                </div>
                <div x-show="perf" class="grid gap-0.5" data-browser-input>
                  <span class="${HEAD}" data-title-tip="Pointer, drag, drop and key events slower than 40 ms (Event Timing), over the last 5 minutes. Amber over a 200 ms p75 (provisional).">Input delay, 5 min</span>
                  <span class="${FIG}" x-text="perf?.input?.n ? 'p75 ' + perf.input.p75 + ' ms · worst ' + perf.input.worst + ' ms (' + perf.input.worstName + ') · ' + perf.input.n + ' slow events' : 'no event slower than 40 ms'"></span>
                </div>
                <div x-show="heapNow" class="grid gap-0.5" data-browser-heap>
                  <span class="${HEAD}" data-title-tip="Chrome's performance.memory: approximate, coarsened by the browser, and for this tab's JavaScript only">JS heap, approximate</span>
                  <span class="${FIG}" x-text="heapFig()"></span>
                </div>
                <div class="grid gap-0.5" data-browser-dom>
                  <span class="${HEAD}" data-title-tip="The total includes readable frames, even hidden ones. Each document excludes its child documents. App, floor and launcher rows are parts of the host. A question mark means the frame cannot be read.">Elements</span>
                  <template x-for="(r, i) in domRows" :key="i">
                    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,6rem)_3.5rem] gap-2 items-center">
                      <span class="truncate font-mono text-xs" :data-title-tip="r.where" x-text="r.where"></span>
                      <span class="h-1.5 flex"><span class="bg-primary/50 rounded-r-[3px]" :style="'width:' + (domMax() ? r.n / domMax() * 100 : 0) + '%'"></span></span>
                      <span class="font-mono text-xs tabular-nums text-right" x-text="r.n == null ? '?' : r.n.toLocaleString()"></span>
                    </div>
                  </template>
                </div>
                <div x-show="perf?.scripts?.length" class="grid gap-0.5" data-browser-scripts>
                  <span class="${HEAD}" data-title-tip="Time each script spent in long animation frames over the last 5 minutes (Long Animation Frames, Chrome 123+)">Busiest in slow frames</span>
                  <template x-for="c in (perf?.scripts || []).slice(0, scriptLimit)" :key="c.who">
                    <div class="grid grid-cols-[minmax(0,1fr)_4rem] gap-2 items-baseline">
                      <span class="truncate font-mono text-xs" :data-title-tip="c.who" x-text="c.who"></span>
                      <span class="font-mono text-xs tabular-nums text-right" x-text="c.ms + ' ms'"></span>
                    </div>
                  </template>
                  ${more('(perf?.scripts?.length || 0)', 'scriptLimit', 20)}
                </div>
              </div>
              <div x-show="!split || browserSub === 'frames'" data-scroll-area class="${SCROLL} @container" data-browser-frames>
                <div class="sticky top-0 z-10 bg-base-100 border-b border-base-300 flex items-baseline gap-2 px-1.5 py-1">
                  <span class="${HEAD}" :data-title-tip="perf?.framesKind === 'tasks' ? 'Long tasks over 50 ms, last 5 minutes; this browser does not report long animation frames, so no script is named' : 'Long animation frames over 50 ms, last 5 minutes. Amber for one over 500 ms in the last minute (provisional).'" x-text="perf?.framesKind === 'tasks' ? 'Long tasks' : 'Slow frames'"></span>
                  <span class="${FIG}" x-text="(perf?.frames?.length || 0) + ' · worst ' + (perf?.worstFrame || 0) + ' ms'"></span>
                </div>
                <template x-if="!perf?.frames?.length"><div class="px-1.5 py-2 text-base-content/50">No slow frames in the last 5 minutes</div></template>
                <template x-for="f in (perf?.frames || []).slice(0, frameLimit)" :key="f.t + ':' + f.dur">
                  <div class="grid grid-cols-[auto_3.5rem_minmax(0,1fr)] gap-x-2 items-baseline px-1.5 py-0.5 border-t border-base-200" data-browser-frame>
                    <span class="${DIM} tabular-nums whitespace-nowrap" x-text="clockTime(f.t)"></span>
                    <span class="font-mono text-xs tabular-nums text-right" :class="f.dur > 500 ? 'text-warning font-semibold' : ''" x-text="f.dur + ' ms'"></span>
                    <span class="min-w-0">
                      <span class="block truncate font-mono text-xs" :data-title-tip="frameWho(f)" x-text="frameWho(f) || '(no script named)'"></span>
                      <span class="block truncate ${DIM}" x-text="[f.job, f.view ? whereLabel(f.view) : ''].filter(Boolean).join(' · ')"></span>
                    </span>
                  </div>
                </template>
                ${more('(perf?.frames?.length || 0)', 'frameLimit', 80)}
              </div>
            </div>
          </template>
        </div>`,

      init() {
        window.mountTemplate(this);
        try {
          ro = new ResizeObserver((entries) => {
            for (const e of entries) { const area = e.target !== this.$el && e.target.closest('[data-scroll-area]'); if (area) this.cue(area); }   // a part taken away is in none
            const h = this.$el.clientHeight, w = this.$el.clientWidth;
            this.compact = h < 300;
            this.tall = h >= 480;
            this.narrow = w < 640;
            this.wide = w >= 1100;
            this.cues();
          });
          ro.observe(this.$el);
        } catch (e) {}
        const want = window.__trafficWantPage;
        if (want) {
          window.__trafficWantPage = '';
          const mapped = PAGE_ALIAS[want] || want;
          if (VALID_PAGES.includes(mapped)) this.page = mapped;
        }
        this.read();
        this.readNavHistory();
        if (this.page === 'history') this.listStored();
        on.traffic = () => this.readSoon();
        on.visible = () => { if (!document.hidden && stale) { stale = false; this.read(); } };
        document.addEventListener('visibilitychange', on.visible);
        heard = [window];
        const src = this.src();
        if (src !== window) heard.push(src);
        for (const w of heard) { try { w.addEventListener('traffic', on.traffic); } catch (e) {} }
        on.flag = () => this.readFlags();
        window.addEventListener('traffic-flag', on.flag);
        on.nav = () => this.readNavHistory();
        window.addEventListener('web-tools:nav-history', on.nav);
        on.page = (e) => {
          const k = e?.detail?.page;
          if (k) { window.__trafficWantPage = ''; this.setPage(k); }
        };
        window.addEventListener('web-tools:traffic-page', on.page);
        tick = setInterval(() => {
          if (document.hidden) return;
          this.now = Date.now();
          if (this.now - laneAt >= 60000) this.drawLanes();
          if (this.page === 'browser' && this.now - perfAt >= 2000 && this.$el.getClientRects().length) this.drawBrowser();
        }, 1000);
        this.$el.addEventListener('scroll', (e) => { if (e.target?.hasAttribute?.('data-scroll-area')) this.cue(e.target); }, true);
        for (const k of ['browserSub', 'page', 'nowSub', 'historySub', 'liveSub', 'storedPick', 'storedTab', 'callerRange', 'showFlags', 'wide', 'narrow', 'compact', 'tall']) {
          this.$watch(k, () => this.cues());
        }
      },
      destroy() {
        for (const w of heard) { try { w.removeEventListener('traffic', on.traffic); } catch (e) {} }
        window.removeEventListener('traffic-flag', on.flag);
        window.removeEventListener('web-tools:nav-history', on.nav);
        window.removeEventListener('web-tools:traffic-page', on.page);
        document.removeEventListener('visibilitychange', on.visible);
        clearTimeout(readT);
        clearInterval(tick);
        ro?.disconnect();
        tipWire?.detach();
        laneTipWire?.detach();
      },
      src() {
        if (typeof opts.source !== 'function') return window;
        try { const w = opts.source(); if (w && w.__traffic) return w; } catch (e) {}
        return window;
      },

      readSoon() {
        if (readT) return;
        readT = setTimeout(() => {
          readT = 0;
          if (document.hidden) { stale = true; return; }
          const t0 = performance.now();
          this.read();
          this.$nextTick(() => { readGap = Math.min(5000, Math.max(1000, 10 * (performance.now() - t0))); });
        }, Math.max(0, readAt + readGap - Date.now()));
      },
      read() {
        readAt = Date.now();
        const w = this.src();
        from = w;
        this.jobs = keepJobs(w.__jobs || [], j => j.id);
        this.calls = keepCalls(w.__traffic || [], e => e.n);
        jobNames = new Map(this.jobs.map(j => [j.id, j.name]));
        this.armed = { ...(w.__jobArmed || {}) };
        this.notes = keepNotes([...(w.__notes || [])].reverse(), n => n.id);
        if (this.page === 'live') { this.readWeek(); this.readOpenings(); }
        this.now = Date.now();
        if (!T()) return;
        const rows = T().jobRows(this.jobs, this.calls, this.now);
        this.rows = { jobs: keepRows(rows.jobs, r => r.key), free: keepFree(rows.free, r => r.key) };
        this.tt = T().tabTotals(w.__trafficTotals, this.calls, this.jobs);
        this.files = w === window ? T().readFiles()
          : (() => { try { return T().pageFiles(w.performance.getEntriesByType('resource'), null); } catch (e) { return T().pageFiles([], null); } })();
        this.fileRows = keepFiles(T().fileCalls(this.files, this.loadedAt), e => e.n);
        const load = T().loadRow(this.files, this.calls, this.loadedAt);
        if (!this.load || !same(this.load, load)) this.load = load;
        if (!laneAt) this.drawLanes();
        if (this.page !== 'browser') this.perf = window.BrowserPerf ? window.BrowserPerf.summary(window.BrowserPerf.state, this.now) : null;
        const all = [this.load, ...this.rows.jobs, ...this.views()];
        this.maxCalls = all.reduce((m, r) => Math.max(m, r.calls || 0), 0);
        this.maxWire = all.reduce((m, r) => Math.max(m, r.wire || 0), 0);
        this.pickCalls();
        this.cues();
      },
      drawLanes() {
        if (!T()) return;
        laneAt = Date.now();
        this.ranges = T().RANGES;
        const r = this.rangeDef(), off = new Date().getTimezoneOffset();
        const all = window.TrafficLog ? window.TrafficLog.stores() : {};
        const store = all[r.store] || {};
        this.drawCallers(all);
        this.readFlags();
        this.bins = T().lastBins(store, laneAt, r, off);
        const day = T().RANGES.find(x => x.key === 'day');
        this.dayCalls = T().lastBins(all[day.store] || {}, laneAt, day, off).reduce((n, b) => n + b.calls, 0);
        this.baseline = T().dayBaseline ? T().dayBaseline(all.hours || {}, laneAt, off) : null;
        this.hourCallers = T().callerRows(all.quarters || {}, laneAt, 'hour', off);
        this.start = T().recordStart(store, off);
        this.scaleMax = T().niceMax(this.bins.reduce((m, b) => Math.max(m, b.calls), 0));
        const w = this.lane()?.clientWidth || 600;
        this.marks = T().axisMarks(this.bins, r, w / 24 >= 30 ? 3 : 6);
        if (this.tip && this.tipIndex() < 0) this.closeTip();
        this.drawCounter();
        this.readHeld();
      },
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
        const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        return when(last.from) + ' → ' + when(last.to) + ' · ' + last.calls.toLocaleString() + ' calls · ' + T().fmtBytes(last.bytes);
      },
      unstoredShort() {
        const h = this.held;
        if (!h) return '';
        if (!h.ok) return 'store unavailable';
        const n = h.unstored || 0;
        return n ? n.toLocaleString() + ' unstored' : 'all stored';
      },
      storedSummary() {
        const h = this.held;
        const last = h?.history?.[h.history.length - 1];
        const parts = [last ? 'last ' + window.GH.ago(last.to) : 'never filed'];
        if (h && h.ok) parts.push((h.unstored || 0).toLocaleString() + ' unstored');
        return parts.join(' · ');
      },
      async storeNow() {
        if (this.storing || !window.TrafficLog?.store) return;
        this.storing = true;
        this.storeMsg = '';
        try {
          const r = await window.TrafficLog.store();
          this.storeMsg = r.ok ? 'filed ' + r.path.split('/').pop() : r.why;
          if (r.ok && this.stored?.ok && window.TrafficStore?.files) {
            const name = r.path.split('/').pop();
            const was = this.stored.files.filter(f => f.name !== name).map(f => ({ path: f.name, sha: f.sha, size: f.size }));
            this.stored = { ...this.stored, files: window.TrafficStore.files([{ path: name }, ...was]) };
          }
        } finally {
          this.storing = false;
          await this.readHeld();
          this.cues();
        }
      },
      canRead() { return !!(window.TrafficStore?.decode && window.TrafficLog?.storedList); },
      // Asked for when History opens, and again on its next opening if refused.
      async listStored() {
        if (!this.canRead() || this.stored?.ok) return;
        this.stored = await window.TrafficLog.storedList();
        this.cues();
      },
      storedFilesShown() {
        const f = this.stored?.files || [];
        return this.storedAll ? f : f.slice(0, 6);
      },
      storedListFig() {
        const s = this.stored;
        if (!s) return 'listing';
        if (!s.ok) return 'unavailable: ' + s.why;
        const n = s.files.length;
        if (!n) return 'none yet';
        const b = new Set(s.files.map(f => f.browser)).size;
        return window.plural(n, 'file') + ' · ' + window.plural(b, 'browser');
      },
      async openStoredFile(f) {
        const key = 'file:' + f.name;
        if (this.storedPick?.key === key) return this.closeStored();
        await this.showStored({ key, label: this.spanWhen(f.from, f.to + 60000) }, [f], -Infinity, Infinity);
      },
      async openStoredSpan(b) {
        const list = b && window.TrafficStore ? window.TrafficStore.covering(this.stored?.files, b.t0, b.t1) : [];
        if (!list.length) { if (this.storedPick?.kind === 'span') this.closeStored(); return; }
        await this.showStored({ key: 'span:' + b.key, kind: 'span', label: this.spanWhen(b.t0, b.t1) }, list, b.t0, b.t1);
      },
      async showStored(pick, list, t0, t1) {
        const S = window.TrafficStore;
        const n = ++storedReq;
        this.showFlags = false;
        this.storedPick = pick;
        if (this.split) this.historySub = 'stored';
        this.storedLimit = LIMIT.stored;
        this.minuteLimit = LIMIT.minutes;
        this.storedErr = '';
        this.storedBusy = list.some(f => !decoded.has(f.name));
        try {
          const read = await Promise.all(list.map(async f => {
            if (!decoded.has(f.name)) decoded.set(f.name, await window.TrafficLog.storedFile(f));
            return { f, d: decoded.get(f.name) };
          }));
          if (n !== storedReq) return;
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
          this.cues();
        } catch (e) {
          if (n === storedReq) { this.storedView = null; this.storedErr = String(e?.message || e).slice(0, 200); }
        } finally {
          if (n === storedReq) { this.storedBusy = false; this.cues(); }
        }
      },
      closeStored() {
        storedReq++;
        this.storedPick = null;
        this.storedView = null;
        this.storedErr = '';
        this.storedBusy = false;
        if (this.split && this.historySub === 'stored') this.historySub = 'lane';
        this.cues();
      },
      toggleFlags() {
        if (this.split) {
          this.historySub = this.historySub === 'flags' ? 'lane' : 'flags';
          this.showFlags = this.historySub === 'flags';
          return;
        }
        this.showFlags = !this.showFlags;
        if (this.showFlags) this.closeStored();
      },
      storedMany() { return (this.storedView?.browsers?.length || 0) > 1; },
      storedViewFig() {
        const v = this.storedView;
        if (!v) return '';
        const bytes = v.calls.reduce((s, c) => s + (c.in || 0), 0);
        return [v.browsers.join(', '), v.files > 1 ? v.files + ' files' : '', T().fmtBytes(bytes)].filter(Boolean).join(' · ');
      },
      storedWho(w) {
        if (!w) return '';
        const m = /^(job|view|frame):(.*)$/.exec(w);
        if (!m) return w;
        return m[1] === 'view' ? this.whereLabel(m[2]) : m[1] === 'frame' ? 'frame ' + m[2] : m[2];
      },
      dayTime(t) { return new Date(t).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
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
        return window.plural(n, 'call') + ' · ' + window.plural(this.callers.length, 'caller');
      },
      readFlags() {
        this.flags = (window.TrafficLog?.flags() || []).sort((a, b) => b.t - a.t);
      },
      tripwireRules() { return Object.entries(T()?.TRIPWIRES || {}).map(([kind, w]) => ({ kind, label: w.label })); },
      flagIcon(k) { return { repeat: 'ph-repeat', failing: 'ph-warning-octagon', burst: 'ph-lightning' }[k] || 'ph-flag'; },
      counterRanges() { return T()?.COUNTER_RANGES || []; },
      counterSrc(k) { return T()?.COUNTER_SOURCE?.[k] || ''; },
      drawCounter() {
        if (!T()?.counterStrip || !window.TrafficLog?.counterStore) return;
        const store = window.TrafficLog.counterStore(), now = Date.now();
        this.counter = T().counterStrip(store, now, this.counterRange);
        this.hourCounter = this.counterRange === 'hour' ? this.counter : T().counterStrip(store, now, 'hour');
      },
      counterH(n) { return this.counter?.max ? Math.min(100, n / this.counter.max * 100) : 0; },
      lane() { return this.$root?.querySelector('[data-lane]'); },
      rangeDef() { return T().RANGES.find(r => r.key === this.range) || T().RANGES[0]; },
      setRange(k) {
        if (k === this.range) return;
        this.closeTip();
        this.range = k;
        this.drawLanes();
      },
      views() { return this.rows.free.filter(r => r.where); },

      pick(r) {
        this.selected = this.selected === r.key ? '' : r.key;
        this.callLimit = LIMIT.calls;
        this.pickCalls();
        if (this.split && this.selected) this.liveSub = 'calls';
      },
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
      shownLine() {
        if (!T()) return '';
        if (!this.selected) {
          const t = this.tt;
          const bits = [window.plural(t.calls, 'call'), T().fmtBytes(t.wire), (t.hidden || 'none') + ' hidden'];
          if (t.trimmed) bits.push('newest ' + t.held + ' listed');
          return bits.join(' · ');
        }
        const wire = this.shown.reduce((s, e) => s + (e.wire || 0), 0);
        return this.shown.length + ' · ' + T().fmtBytes(wire);
      },

      bar(r, key, hidden) {
        const max = key === 'wire' ? this.maxWire : this.maxCalls;
        if (!max || !r) return 0;
        const total = r[key] || 0;
        const h = (key === 'wire' ? r.hiddenWire : r.hiddenCalls) || 0;
        return ((hidden ? h : total - h) / max) * 100;
      },
      barTip(r, key) {
        if (!r) return '';
        const fmt = key === 'wire' ? (v) => T().fmtBytes(v) : (v) => window.plural(v, 'call');
        const h = (key === 'wire' ? r.hiddenWire : r.hiddenCalls) || 0;
        const unsized = key === 'wire' && r.unknown ? ', ' + r.unknown + ' without size' : '';
        return fmt(r[key] || 0) + (h ? ', ' + fmt(h) + ' while hidden' : ', all in view') + unsized;
      },
      callBar(e) { return this.callMax && e.wire ? Math.max(4, e.wire / this.callMax * 100) : 0; },
      rangeFig() {
        const n = this.bins.reduce((m, b) => m + b.calls, 0);
        const fig = window.plural(n, 'call');
        if (!this.start || !this.bins.length || this.start <= this.bins[0].t0) return fig;
        const day = this.range === 'day' ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' };
        return fig + ' since ' + new Date(this.start).toLocaleString([], day);
      },
      barH(v) { return this.scaleMax ? v / this.scaleMax * 100 : 0; },
      spanLabel() {
        const m = this.rangeDef().span;
        return m < 60 ? m + 'm' : m === 60 ? 'hour' : (m / 60) + 'h';
      },
      markAt(m) {
        const x = m.i / (this.bins.length || 1) * 100;
        return 'left:' + x + '%;transform:translateX(-' + x + '%)';
      },
      markLabel(m) {
        const as = { hour: { hour: 'numeric' }, weekday: { weekday: 'short' } }[m.label];
        try { return m.label === 'hour' ? new Date(m.t).toLocaleTimeString([], as) : new Date(m.t).toLocaleDateString([], as); } catch (e) { return ''; }
      },

      async tapLane(e) {
        const el = this.lane();
        if (!el || !this.bins.length) return;
        const r = el.getBoundingClientRect();
        const i = Math.max(0, Math.min(this.bins.length - 1, Math.floor((e.clientX - r.left) / r.width * this.bins.length)));
        if (this.tip === this.bins[i].key) return this.closeTip();
        await this.wireTip();
        this.openTip(i);
      },
      // The popup is opened by a tap and holds buttons, so it closes as a panel
      // does, not as a hover does. The page is redrawn each time it opens, so
      // a new element is wired anew.
      async wireTip() {
        const el = this.$refs.barTip;
        if (!el || tipEl === el) return;
        if (!await this.tipKit('a bar of the chart opens no list')) return;
        tipWire?.detach();
        tipEl = el;
        tipWire = window.PanelTip.wire(el, { onClose: () => this.closeTip(), except: ['[data-lane]'], stale: 'geometry' });
      },
      async tipKit(why) {
        try { if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js'); }
        catch (e) { note(e, why); }
        return !!window.PanelTip;
      },
      openTip(i) {
        const lane = this.lane();
        if (!lane || !this.bins[i] || !window.PanelTip) return;
        const r = lane.getBoundingClientRect();
        const x = r.left + (i + 0.5) / this.bins.length * r.width;
        const place = (t) => { this.tipAt = window.PanelTip.place({ left: x, right: x, top: r.top, bottom: r.bottom + 14 }, t, { width: 300, align: 'center', gutter: 8, gap: 6 }).style; };
        this.tip = this.bins[i].key;
        place(null);
        // Placed again once its rows are drawn, by the height they give it.
        this.$nextTick(() => requestAnimationFrame(() => { if (this.tip && this.$refs.barTip) place(this.$refs.barTip); }));
      },
      closeTip() { this.tip = null; },
      tipCovered() {
        const b = this.tipBar();
        return !!(b && window.TrafficStore?.covering && window.TrafficStore.covering(this.stored?.files, b.t0, b.t1).length);
      },
      readTipStored() {
        const b = this.tipBar();
        this.closeTip();
        this.setPage('history');
        this.openStoredSpan(b);
      },

      // ── Routes (navigation history) ─────────────────────────────────────
      readNavHistory() {
        try {
          const raw = localStorage.getItem('wt:navHistory');
          const list = raw ? JSON.parse(raw) : [];
          this.navRows = Array.isArray(list) ? list : [];
        } catch { this.navRows = []; }
        this.cues();
      },
      shortHref(href) {
        const s = String(href || '');
        const i = s.indexOf('?');
        const h = s.indexOf('#');
        if (i >= 0) return s.slice(i);
        if (h >= 0) return s.slice(h);
        return s.replace(/^\/[^/]+\/app\/?/, '') || '/';
      },
      routeCalls(view) { return view ? this.calls.filter(e => e.where === view).length : 0; },
      openRoute(href) {
        if (!href) return;
        if (window.__app?.openNavHref) window.__app.openNavHref(href);
        else location.href = href;
      },
      clearRoutes() {
        if (window.__app?.clearNavHistory) window.__app.clearNavHistory();
        else { try { localStorage.removeItem('wt:navHistory'); } catch {} this.readNavHistory(); }
      },

      // ── Layout & pills ──────────────────────────────────────────────────
      cue(el) { el.toggleAttribute('data-more', el.scrollHeight - el.scrollTop - el.clientHeight > 4); },
      cues() {
        requestAnimationFrame(() => {
          for (const el of this.$el.querySelectorAll('[data-scroll-area]')) {
            // Its parts as well: rows that arrive later make it longer and leave its own box as it was.
            if (ro) for (const part of [el, ...el.children]) if (!part._cueWatched) { part._cueWatched = true; ro.observe(part); }
            this.cue(el);
          }
        });
      },
      // Wide hosts (>= 640px) always lay columns side by side regardless of
      // floor height; narrow hosts stack when tall (>= 480px) or split when short.
      get mode() { return this.narrow ? (this.tall ? 'stack' : 'split') : 'side'; },
      get split() { return this.mode === 'split'; },
      setPage(k) {
        if (k === 'browser') this.$nextTick(() => this.drawBrowser());
        const next = PAGE_ALIAS[k] || k;
        if (!VALID_PAGES.includes(next) || next === this.page) return;
        this.closeTip();
        this.page = next;
        if (next === 'history') this.$nextTick(() => { this.drawLanes(); this.listStored(); });
        if (next === 'routes') this.readNavHistory();
        if (next === 'live') { this.readWeek(); this.readOpenings(); }
      },
      // ── The openings ────────────────────────────────────────────────────
      async readOpenings() {
        if (!window.TrafficOpenings) {
          try { await window.gh?.load?.('kits/traffic-openings.js', { retry: true }); this.openingsErr = ''; }
          catch (e) { note(e, 'The openings of this page are not drawn'); this.openingsErr = 'The openings are not drawn: ' + (window.GH?.why?.(e) || e.message); }
        }
        const O = window.TrafficOpenings;
        if (!O || !T() || this.page !== 'live') return;
        const L = O.ledgers(this.src()), all = O.list(L.lt).slice(0, 20);
        this.openings = all.map(o => ({ key: o.key, cold: o.cold, name: this.placeLabel(o.view), ms: O.secs(o.content ?? o.frame) }));
        const o = all.find(x => x.key === this.openingPick) || all.find(x => x.view !== 'floor: traffic') || all[0];
        if (!o) return;
        opened = { model: O.model(o, L), key: o.key };
        this.openingOn = o.key;
        this.openingSaid = O.said(o, opened.model, this.placeLabel(o.view));
        this.drawOpening();
      },
      drawOpening() {
        if (opened) this.openingDrawn = window.TrafficOpenings.html(opened.model, { limit: this.laneLimit });
        this.cues();
      },
      pickOpening(k) { this.closeLane(); this.openingPick = k; this.laneLimit = LIMIT.lanes; this.readOpenings(); },
      // 'map: tests' and 'floor: new' are a tab of what their first word names.
      placeLabel(v) { const [a, ...tab] = v.split(': '), name = this.whereLabel(a); return name.charAt(0).toUpperCase() + name.slice(1) + (tab.length ? ': ' + tab.join(': ') : ''); },
      // A tap on a lane, or on one bar in it, says what it is in a popup beside it.
      async tapOpening(e) {
        if (e.target.closest('[data-opening-more]')) { this.laneLimit += 12; return this.drawOpening(); }
        const at = e.target.closest('[data-opening-lane]'), key = at?.dataset.openingLane, lane = opened?.model.lanes.find(l => l.key === key);
        if (!lane) return;
        const bar = e.target.closest('[data-opening-bar]')?.dataset.openingBar, pick = key + '|' + (bar ?? '');
        if (this.laneTip?.pick === pick) return this.closeLane();
        if (laneTipEl !== this.$refs.laneTip) {
          if (!await this.tipKit('a lane of the opening opens no list')) return;
          laneTipWire?.detach();
          laneTipEl = this.$refs.laneTip;
          laneTipWire = window.PanelTip.wire(laneTipEl, { onClose: () => this.closeLane(), except: ['[data-opening-lane]'], stale: 'geometry' });
        }
        this.laneTip = { ...window.TrafficOpenings.detail(lane, bar ?? -1, { cause: c => this.cause(c).label, view: v => this.placeLabel(v) }), key, pick };
        const r = at.getBoundingClientRect(), place = (t) => {
          const p = window.PanelTip.place(r, t, { width: 340, align: 'center', gutter: 8, gap: 4 }), off = this.tipOffset();
          this.laneTipAt = `left:${p.left - off.left}px;top:${p.top - off.top}px;width:${p.width}px;max-height:${p.maxHeight}px`;
        };
        place(null);
        this.$nextTick(() => requestAnimationFrame(() => { if (this.laneTip && this.$refs.laneTip) place(this.$refs.laneTip); }));
        this.markLane(at);
      },
      // Where a fixed popup's own corner is: the floor's page is a size container, which a
      // browser may place it by in place of the window.
      tipOffset() {
        const probe = document.createElement('span');
        probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0';
        this.$root.append(probe);
        const { left, top } = probe.getBoundingClientRect();
        probe.remove();
        return { left, top };
      },
      closeLane() { if (!this.laneTip) return; this.laneTip = null; this.markLane(null); },
      markLane(on) { for (const el of this.$root.querySelectorAll('[data-opening-lane]')) el.setAttribute('aria-expanded', String(el === on)); },
      readWeek() { this.week = window.TrafficLog?.week?.() || this.week; },
      // On what visits it was met: a failure none of whose are a refresh may be
      // one a refresh hides.
      visitsOf(x) {
        const says = { first: 'first visit', again: 'a later visit', refresh: 'after a refresh' };
        return x.visit ? says[x.visit] : Object.entries(x.visits || {}).map(([k, n]) => says[k] + (n > 1 ? ' ' + n : '')).join(', ');
      },
      // What an opening waited on: the longest wait of a page load, or how much
      // of a tap's went by with reads under way.
      waitLine(s) {
        if (!s.waits) return (s.outcome === 'content' ? '' : s.outcome + ', ') + (s.reads ? window.plural(s.reads, 'read') + ' under way for ' + this.ms(s.readMs) + ' of it' : 'no read under way');
        return 'longest: ' + s.longest + ' ' + this.ms(s.waits[s.longest]) + (s.on ? ', ' + s.on.file : '')
          + (s.longest === 'library' ? ' (' + (s.library.from === 'unknown' ? 'from the network or the cache, not said' : s.library.from) + ')' : '');
      },
      waitTip(s) {
        return s.waits ? Object.entries(s.waits).map(([k, v]) => k + ' ' + (typeof v === 'number' ? this.ms(v) : v)).join(' · ') : s.view;
      },
      pills() {
        return [
          { key: 'now', label: 'Now', fig: this.nowFig(), tone: this.nowTone(), tip: 'The last hour: account rate budget, counter, callers, and hour flags' },
          { key: 'history', label: 'History', fig: this.historyFig(), tone: this.historyTone(), tip: this.historyTip() },
          { key: 'live', label: 'Live', fig: (this.tt.calls || 0).toLocaleString(), tone: this.notes.length ? 'warn' : '', tip: 'This tab\'s armed timers, failures, jobs, page load, and calls since it loaded' },
          { key: 'routes', label: 'Routes', fig: this.navRows.length ? String(this.navRows.length) : '', tone: '', tip: 'Recent navigation stops in this browser (Alt+H)' },
          { key: 'browser', label: 'Browser', fig: this.browserFig(), tone: this.perf?.verdict?.tone || '', tip: 'Whether this page is making the browser sluggish, and what is doing it: input delay, slow frames and their scripts, elements, heap' },
        ];
      },
      // ── The Browser pill ──────────────────────────────────────────────────
      drawBrowser() {
        perfAt = Date.now();
        const B = window.BrowserPerf;
        this.perf = B ? B.summary(B.state, Date.now()) : null;
        this.heapNow = B ? B.heap() : null;
        // Older hosts can load this component before the matching kit.
        const n = (el) => (el ? el.getElementsByTagName('*').length : 0);
        const counts = B?.elementCounts?.(document);
        const rows = [];
        if (counts?.frames.length) {
          rows.push({ where: counts.unreadable ? 'Partial total' : 'Total with frames', n: counts.total });
          rows.push({ where: 'Host document', n: counts.elements });
          for (const f of counts.frames) {
            rows.push({ where: f.path + ' · ' + f.label + (f.hidden ? ' (hidden)' : ''), n: f.elements });
          }
        } else rows.push({ where: 'Whole page', n: counts?.elements ?? n(document) });
        for (const m of document.querySelectorAll('main')) if (m.offsetParent) rows.push({ where: 'App view', n: n(m) });
        // Floor pages under 100 elements share a row.
        let rest = 0, restN = 0;
        for (const p of document.querySelectorAll('[data-fab-floor-page]')) {
          const c = n(p);
          if (c >= 100) rows.push({ where: 'Floor: ' + p.getAttribute('data-fab-floor-page'), n: c });
          else if (c) { rest += c; restN++; }
        }
        if (restN) rows.push({ where: restN + ' other floor pages', n: rest });
        const fab = document.querySelector('[x-data^="fab"]');
        if (fab) rows.push({ where: 'Launcher, all panels', n: n(fab) });
        this.domRows = rows;
        this.cues();
      },
      browserFig() {
        const p = this.perf;
        if (!window.BrowserPerf) return '';
        if (!p) return '…';
        return p.input.p75 != null ? 'p75 ' + p.input.p75 + ' ms' : p.worstFrame ? p.worstFrame + ' ms' : 'ok';
      },
      domMax() { return this.domRows[0]?.n || 0; },
      heapFig() {
        const h = this.heapNow;
        if (!h || !T()) return '';
        return T().fmtBytes(h.used) + ' used of ' + T().fmtBytes(h.limit) + ' allowed';
      },
      frameWho(f) { return window.BrowserPerf ? window.BrowserPerf.frameLabel(f) : ''; },
      budget() {
        const l = this.hourCounter?.latest;
        // A sample whose window has ended says nothing of the one running now.
        if (!l || !l.limit || l.reset * 1000 <= Date.now()) return null;
        const reset = l.reset * 1000, perMin = this.hourCounter.sampled ? this.hourCounter.spent / 60 : 0;
        const left = Math.max(0, l.limit - l.used), toReset = Math.max(0, reset - Date.now()) / 60000;
        const dryAt = perMin > 0 ? Date.now() + left / perMin * 60000 : null;
        return { used: l.used, limit: l.limit, reset, perHour: Math.round(perMin * 60), dryAt,
                 burning: dryAt != null && dryAt < reset,
                 usedPct: Math.min(100, l.used / l.limit * 100),
                 aheadPct: Math.min(100 - Math.min(100, l.used / l.limit * 100), perMin * toReset / l.limit * 100) };
      },
      budgetFig() {
        const b = this.budget();
        if (!b) return '';
        if (!b.perHour) return 'nothing charged in the last hour';
        return b.perHour.toLocaleString() + '/h · ' + (b.burning ? 'out at ' + this.clockShort(b.dryAt) : 'lasts to reset');
      },
      nowFig() { const b = this.budget(); return b ? b.perHour.toLocaleString() + '/h' : (this.hourCallers.reduce((n, c) => n + c.calls, 0) + ' calls'); },
      nowTone() { return this.budget()?.burning || this.hourFlags().length ? 'warn' : this.budget() ? 'ok' : ''; },
      historyFig() {
        const k = T() ? T().fmtCount(this.dayCalls) : '';
        const d = this.dayDelta();
        return d == null ? k : k + ' ' + (d >= 0 ? '+' : '') + d + '%';
      },
      historyTip() {
        const base = this.baseline
          ? '7-day browser log: last 24h against the mean of the ' + window.plural(this.baseline.days, 'day') + ' before (' + Math.round(this.baseline.mean).toLocaleString() + ' calls)'
          : '7-day browser log: last 24h, callers, tripwires, and stored traffic files';
        const last = this.held?.history?.[this.held.history.length - 1];
        return last ? base + ' · stored ' + window.GH.ago(last.to) : base;
      },
      dayDelta() { return this.baseline?.mean ? Math.round((this.dayCalls / this.baseline.mean - 1) * 100) : null; },
      historyTone() {
        const d = this.dayDelta();
        const h = this.held;
        const staleStore = !!(h && h.ok && h.unstored && h.unstoredFrom && Date.now() - h.unstoredFrom > 24 * 3600000);
        if ((d != null && d >= 50) || this.flags.length || staleStore) return 'warn';
        return (d != null || (h && h.ok)) ? 'ok' : '';
      },
      counterSums() {
        const c = this.counter;
        if (!c?.latest) return 'not sampled yet';
        return (c.sampled ? c.spent.toLocaleString() + ' charged' : 'nothing measured') + ' · ' + c.mine.toLocaleString() + ' sent from this browser';
      },
      hourFlags() { const now = Date.now(); return this.flags.filter(f => now - f.t < 3600000); },
      hourShare(c) { const n = this.hourCallers.reduce((m, x) => m + x.calls, 0); return n ? Math.round(c.calls / n * 100) : 0; },
      clockShort(t) { return T().clock(t); },
      stepTip(d) {
        const i = this.tipIndex() + d;
        if (this.bins[i]) this.tip = this.bins[i].key;
      },
      tipIndex() { return this.bins.findIndex(b => b.key === this.tip); },
      tipBar() { return this.tip ? this.bins[this.tipIndex()] || null : null; },
      tipBand() {
        const i = this.tipIndex(), n = this.bins.length || 1;
        return { left: (i / n * 100) + '%', width: (100 / n) + '%' };
      },
      tipWhen() {
        const b = this.tipBar();
        return b ? this.spanWhen(b.t0, b.t1) : '';
      },
      spanWhen(t0, t1) {
        const b = { t0, t1 };
        const at = (t) => new Date(t).toLocaleTimeString([], new Date(t).getMinutes()
          ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
        const day = (t) => new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        const end = day(b.t1 - 1) === day(b.t0) ? '' : day(b.t1) + ', ';
        return day(b.t0) + ', ' + at(b.t0) + ' to ' + end + at(b.t1);
      },
      tipFig() {
        const b = this.tipBar();
        if (!b) return '';
        if (!b.calls) return 'no calls';
        const seen = b.hidden === 0 ? 'all in view' : b.hidden === b.calls ? 'all hidden'
          : (b.calls - b.hidden) + ' in view · ' + b.hidden + ' hidden';
        const bits = [window.plural(b.calls, 'call'), seen, T().fmtBytes(b.wire)];
        if (b.errors) bits.push(b.errors + ' failed');
        return bits.join(' · ');
      },
      tipOwners() {
        const b = this.tipBar();
        return b ? Object.entries(b.by).map(([who, n]) => ({ who, n })).sort((x, y) => y.n - x.n) : [];
      },
      get loadedAt() {
        let p = performance;
        try { if (from !== window && from.performance) p = from.performance; } catch (e) {}
        return p.timeOrigin || this.now;
      },

      loadEnded() {
        const l = this.load;
        if (!l) return '';
        return window.plural(l.files, 'file') + (l.cached ? ', ' + l.cached + ' cached' : '');
      },
      armedRows() {
        return Object.entries(this.armed).map(([key, a]) => ({ key, ...a })).sort((a, b) => a.at - b.at);
      },
      countdown(a) { return a.at > this.now ? 'in ' + wait(a.at - this.now) : 'due'; },

      cause(c) { return CAUSE[c] || { label: c || 'unstated', icon: 'ph-question' }; },
      jobName(id) { return jobNames.get(id) || 'job ' + id; },
      callOwner(e) {
        if (e.file) return e.kind || 'file';
        if (this.selected && this.selected !== 'failed' && this.selected !== 'notfound') return '';
        return e.job != null ? this.jobName(e.job) : '';
      },
      whereLabel(w) {
        if (!w) return NAMES_ALT ? 'Boot' : 'Page load';
        return window.__app?.routeLabel?.(w) || w;
      },
      size(r) {
        if (!T() || !r || !r.calls) return '';
        return r.unknown === r.calls ? '?' : T().fmtBytes(r.wire);
      },
      isWrite(e) { return T()?.isWrite(e); },
      callLabel(e) {
        if (e.via) return e.via;
        const s = String(e.url || '');
        if (!e.file) {
          const m = s.match(/^https:\/\/api\.github\.com\/(?:repos\/[^/]+\/([^/?#]+)\/)?([^?#]*)/);
          if (m) return (m[1] ? m[1] + ' · ' : '') + (m[2] || '/');
        }
        return T() ? T().label(s) : s;
      },
      clockTime, LIMIT,
      ms(v) { return T() ? T().fmtMs(v) : ''; },
      T,
    };
  });
}
if (window.Alpine && window.Alpine.data) registerTrafficView();
else document.addEventListener('alpine:init', registerTrafficView);
window.__trafficViewRegistered = true;
