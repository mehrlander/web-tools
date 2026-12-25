// kits/fab-floor.js: the floor panel once it is reached for (window.FabFloor).
// Its body, the pages side by side on their track and the one docked beside
// them, its footer of tools, the ring that times the next read, and the drag of
// its header. fab.js keeps what a closed panel shows, the header along the foot
// of the window, and slides the panel up on a tap; the pointer over the header
// loads this file (floorPrebuild), and so does the opening.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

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
      ] },
      { part: 'Item', fields: [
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
window.FabFloor = {
  seats() {
    const { parts: PARTS, kits: KITS, lists: LISTS, tools: TOOLS } = window.FabParts.floor, FAB_SEAT = window.FabParts.seat, BTN = window.FabParts.footBtn();
    // A page's line while what draws it is on the way, or why it is not coming.
    const WAIT = (when, error, mark = 'data-fab-floor-part-loading') => `
                <div x-show="${when}" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" ${mark}>
                  <span x-show="!${error}" class="loading loading-spinner loading-xs"></span>
                  <span x-text="${error} || 'Loading…'"></span>
                </div>`;
    // A tab's page waits for its own turn (floorDrawn), not only for its kit, which
    // another tab can join for its methods.
    const TURN = (tab) => `floorDrawn.${tab} &amp;&amp; `;
    const KIT_WAIT = (tab) => WAIT(`!kitIn.${KITS[tab]} &amp;&amp; (bottom === '${tab}' &amp;&amp; floorDrawn.${tab} || kitError.${KITS[tab]})`, 'kitError.' + KITS[tab]);
    // The page box for a FLOOR_PARTS tab: its slide on the track, a line while
    // its file loads, and the component once it has.
    const PART_BODY = (key) => WAIT(`!floorPartReady.${key} &amp;&amp; (floorShown === '${key}' || floorPartError.${key})`, 'floorPartError.' + key) + `
                <template x-if="floorPartReady.${key}"><div class="contents" x-data="${PARTS[key].data}" data-fab-floor-part="${key}"
                  x-init="floorDocked === '${key}' &amp;&amp; ${PARTS[key].load}(); $watch('floorDocked', v => v === '${key}' &amp;&amp; ${PARTS[key].load}())"><div class="contents" x-html="template"></div></div></template>`;
    const PART_PAGE = (key, cls, attrs) => `
              <div :aria-hidden="bottom === '${key}' ? 'false' : 'true'" data-fab-floor-page="${key}" data-slide
                   class="${cls}" ${attrs}>${PART_BODY(key)}
              </div>`;
    // The Prompts tab's page: the switch, then each LISTS list in a scroller
    // of its own, so a list keeps its place while another shows.
    const LISTS_PAGE = (tails = {}) => `
              <div :aria-hidden="bottom === 'prompts' ? 'false' : 'true'" data-fab-floor-page="prompts" data-slide
                   class="w-full shrink-0 h-full snap-start snap-always overflow-hidden flex flex-col">
                <div class="flex flex-none flex-wrap items-center gap-x-2 px-2 pt-1.5 pb-1">
                  <div class="flex flex-none items-center gap-1" role="tablist" aria-label="Prompts, finds or questions" data-at="floor-lists">${LISTS.map(l => `
                      <button type="button" role="tab" class="btn btn-xs h-7 min-h-7 gap-1 px-2" :class="floorList === '${l.key}' ? 'btn-neutral' : 'btn-ghost'"
                              :aria-selected="floorList === '${l.key}'" @click="openFloor('${l.key}')" data-fab-floor-list-pick="${l.key}"><i class="ph ${l.icon} text-sm"></i>${l.label}</button>`).join('')}
                  </div>
                  <span x-show="floorNote" x-text="floorNote" class="ml-auto min-w-0 px-1 text-xs text-base-content/50" data-fab-floor-note></span>
                </div>${LISTS.map(l => `
                    <div x-show="floorList === '${l.key}'" role="tabpanel" aria-label="${l.label}" data-fab-${l.key} data-fab-floor-list="${l.key}"
                         class="@container min-h-0 grow overflow-y-auto overscroll-y-contain px-2 pb-2">${PART_BODY(l.key)}${tails[l.key] || ''}
                    </div>`).join('')}
              </div>`;
    // A tool on the panel's footer: an icon button with its name as tip and label,
    // marked while its view shows, and a count where `extra` gives one. The footer is
    // light, since the dark header divides the panel from the page, so its tools take
    // the theme's base colors, the one showing tinted in primary. A tool draws 16px
    // tall, 20px on a touch screen, inside a 20px footer (24px), and takes taps across
    // 44px on a touch screen through its ::before.
    const TOOL = ({ key: tab, icon, label, click, extra = '', attrs = '' }) => `
            <button type="button" role="tab" @click="${click}" :aria-selected="bottom === '${tab}' ? 'true' : 'false'" aria-label="${label}" data-title-tip="${label}" ${attrs}
                    class="relative shrink-0 h-4 pointer-coarse:h-5 px-1.5 rounded-full flex items-center gap-1 text-xs font-semibold leading-none cursor-pointer transition-colors before:absolute before:-inset-x-0.5 before:-inset-y-[2px] pointer-coarse:before:-inset-y-3 before:content-['']"
                    :class="bottom === '${tab}' ? 'bg-primary/15 text-primary' : 'text-base-content/60 hover:bg-base-content/10 hover:text-base-content'">
              <i class="ph ${icon} text-sm"></i>${extra}
            </button>`;
    return {
      floorRing: `
              <!-- THE RING IS THE REFRESH: it drains toward the activity
                   cache's next read (RECENT_EVERY), which the clock's tick makes
                   (ticked), and a tap reads that and the page in view again
                   (floorRefresh). -->
              <button type="button" class="relative flex rounded-full cursor-pointer hover:bg-blue-50/15 disabled:cursor-default before:absolute before:-inset-1 pointer-coarse:before:-inset-2.5 before:content-['']"
                      :class="FLOOR_SUBJECTS.includes(bottom) ? '' : 'invisible'" data-fab-recent-ring data-fab-floor-refresh
                      @click="floorRefresh()" :disabled="floorBusy" :aria-label="floorRefreshTip" :data-title-tip="floorRefreshTip">
                <span class="relative flex">
                  <span role="progressbar" aria-label="Time to the next read" :aria-valuenow="recentDue"
                        class="radial-progress text-blue-200 bg-blue-50/15" :class="floorBusy ? 'animate-pulse' : ''"
                        :style="{ '--value': recentDue, '--size': '0.875rem', '--thickness': '2px' }"></span>
                  <!-- THE SECONDS DOT: a bright dot on the ring's track that
                       steps a tenth of a turn on each clock tick, a turn every
                       ten seconds, so the ring visibly moves while the drain
                       toward the next read (under 1% a second) reads as still.
                       It turns forward only: the angle counts seconds since the
                       panel opened (clockSpin). -->
                  <span aria-hidden="true" data-fab-recent-seconds
                        class="absolute inset-0 transition-transform duration-300 ease-out motion-reduce:transition-none"
                        :style="'transform:rotate(' + clockSpin + 'deg)'">
                    <span class="absolute left-1/2 -top-px -ml-[2px] size-1 rounded-full bg-blue-50 shadow-[0_0_3px_var(--color-blue-50,#eff6ff)]"></span>
                  </span>
                </span>
              </button>`,
      floor: `
            <div x-show="bottom !== 'notes'" class="flex-1 min-h-0 flex flex-col" :class="floorDock &amp;&amp; FLOOR_SUBJECTS.includes(bottom) ? 'sm:flex-row' : ''">
              <div x-show="bottom === 'console'" class="flex-1 min-h-0 flex flex-col">
                  <div x-show="consolePanelReady" class="flex-1 min-h-0 flex flex-col">
                    <div x-ref="consoleHost" class="flex-1 min-h-0 flex flex-col"></div>
                  </div>
                  <!-- The lines as captured, until the rich panel is in. x-if,
                       not x-show, which would build a node per captured line,
                       with six bindings each, whether or not Console shows: on
                       an iPhone that build ended the web process. -->
                  <template x-if="!consolePanelReady && consoleOpen">
                  <div id="__fab-console-panel" class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1 flex flex-col gap-0.5">
                    <div x-show="consoleLogs.length === 0" class="text-sm text-base-content/50 italic px-3 py-6 text-center">No console output captured.</div>
                    <template x-for="(entry, idx) in consoleLogs" :key="idx">
                      <div class="flex gap-1.5 items-baseline px-1.5 py-0.5 rounded border-l-2 font-mono text-[13px] text-base-content"
                           :class="entry.level === 'error' ? 'border-error bg-error/10' :
                                   entry.level === 'warn'  ? 'border-warning bg-warning/10' :
                                                             'border-base-300 bg-base-100'">
                        <span class="text-base-content/30 shrink-0 text-[12px]" x-text="fmtTime(entry.time)"></span>
                        <span class="shrink-0 w-8 text-[12px] uppercase font-bold"
                              :class="entry.level === 'error' ? 'text-error' : entry.level === 'warn' ? 'text-warning' : 'text-base-content/40'"
                              x-text="entry.level"></span>
                        <span class="break-all whitespace-pre-wrap" x-text="entry.msg"></span>
                      </div>
                    </template>
                  </div>
                  </template>
              </div>
              <div x-show="bottom === 'peek'" x-ref="peekHost" data-fab-peek-host class="flex-1 min-h-0 flex flex-col"></div>
              ${FAB_SEAT('probeNote')}
              <div x-show="bottom === 'probe'" x-ref="probeHost" data-fab-probe-host class="flex-1 min-h-0 flex flex-col overflow-hidden"></div>
              <!-- THE SUBJECT TRACK: the panel's subjects (FLOOR_SUBJECTS), one
                   page each, side by side in a horizontal scroll-snap track,
                   so a sideways swipe on the body moves from one to the next
                   with the browser's own scrolling, and each page scrolls on
                   its own, up and down (overscroll-y-contain, not
                   overscroll-contain: containing the x axis too would stop a
                   sideways swipe that starts on a page from reaching the
                   track). No gesture code: the track is the swipe-deck idiom
                   (kits/swipe-deck.js), real sibling panes on a native snap
                   track. A settled scroll names the page in view
                   (floorTrackScroll), and a pill or openFloor scrolls the
                   track to its page (_floorTrackTo). -->
              <div x-show="FLOOR_SUBJECTS.includes(bottom)" x-ref="floorTrack" data-fab-floor-track data-no-swipe
                   @scroll.passive="floorTrackScroll()"
                   class="flex-1 basis-0 min-h-0 min-w-0 flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div :aria-hidden="bottom === 'branches' ? 'false' : 'true'" data-fab-floor-page="branches" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-floor-branches>${KIT_WAIT('branches')}
                ${FAB_SEAT('page', TURN('branches'))}
              </div>
              <div :aria-hidden="bottom === 'new' ? 'false' : 'true'" data-fab-floor-page="new" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-pages>${KIT_WAIT('new')}
                ${FAB_SEAT('new', TURN('new'))}
              </div>
              <div :aria-hidden="bottom === 'search' ? 'false' : 'true'" data-fab-floor-page="search" data-slide class="@container w-full shrink-0 h-full snap-start snap-always flex flex-col min-h-0 overflow-hidden" data-fab-search>${KIT_WAIT('search')}
                ${FAB_SEAT('search', TURN('search'))}
              </div>
              <!-- THE THREADS TAB: floor-threads.js (FLOOR_PARTS). -->
              ${PART_PAGE('threads', '@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2', 'data-fab-threads')}
              <!-- THE MATTERS TAB: floor-matters.js (FLOOR_PARTS). The page
                   itself does not scroll: its head stays put and the list
                   scrolls inside the rest of the page at any height. -->
              ${PART_PAGE('matters', '@container w-full shrink-0 h-full snap-start snap-always overflow-hidden flex flex-col gap-1 p-2', 'data-fab-matters')}
              <!-- THE STANDING TAB: floor-standing.js (FLOOR_PARTS). -->
              ${PART_PAGE('standing', '@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2', 'data-fab-standing')}
              <!-- THE PROMPTS TAB: floor-prompts.js, floor-finds.js and
                   floor-questions.js (FLOOR_PARTS), one shown at a time. -->
              ${LISTS_PAGE({ finds: '\n                ' + FAB_SEAT('findTip') })}
              <div :aria-hidden="bottom === 'stage' ? 'false' : 'true'" data-fab-floor-page="stage" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2 pb-20" data-fab-stage>${KIT_WAIT('stage')}
                ${FAB_SEAT('stage', TURN('stage'))}
              </div>
              <!-- THE TRAFFIC PAGE: the Traffic view (alpineComponents/
                   traffic-view.js), this page's calls since it loaded and the
                   work that made them under the browser's lane and the GitHub
                   counter, read from gh-boot's ledgers in memory and this
                   browser's localStorage; it fetches nothing. Mounted by x-if
                   only while the page shows, so a closed page holds no
                   listener and no clock. Off the app the view and its kits
                   load on first opening (_floorTrafficLoad). In a readable
                   toss it reads the tossed page's ledgers
                   (_floorTrafficSource). -->
              <div :aria-hidden="bottom === 'traffic' ? 'false' : 'true'" data-fab-floor-page="traffic" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-floor-traffic>
                ${WAIT("(bottom === 'traffic' || floorDocked === 'traffic') &amp;&amp; floorDrawn.traffic &amp;&amp; !floorTrafficReady", 'floorTrafficError', 'data-fab-floor-traffic-loading')}
                <template x-if="(bottom === 'traffic' || floorDocked === 'traffic') &amp;&amp; floorTrafficReady">
                  <div class="h-full px-1" x-data="trafficView({ embedded: true, source: () => _floorTrafficSource() })" data-fab-floor-traffic-view></div>
                </template>
              </div>
              </div>
              <!-- THE DOCKED PAGE's column (floorDockSet): beside the track
                   from 640px, below it under that, headed by the page's name
                   and an undock. The page itself moves in and out of
                   floorDockHost. -->
              <div x-show="floorDock &amp;&amp; FLOOR_SUBJECTS.includes(bottom)" data-fab-floor-dock
                   class="flex-1 basis-0 min-h-0 min-w-0 flex flex-col border-base-300 max-sm:border-t sm:border-l">
                <div class="shrink-0 flex items-center gap-1 h-5 pointer-coarse:h-6 pl-2 pr-0.5 bg-base-200 text-xs font-semibold text-base-content/70">
                  <i class="ph ph-push-pin text-sm"></i><span class="min-w-0 truncate" x-text="floorDockLabel" data-fab-floor-dock-label></span>
                  <button type="button" @click="floorUndock()" data-fab-floor-undock aria-label="Undock: put this page back on the track" data-title-tip="Undock: put this page back on the track"
                          class="${BTN} ml-auto"><i class="ph ph-push-pin-slash text-sm"></i></button>
                </div>
                <div x-ref="floorDockHost" data-fab-floor-dock-host class="flex-1 min-h-0 flex"></div>
              </div>
            </div>
          <!-- THE DOCK DRAG's cue (floorDragAt): the panel's body outlined as
               the drop zone, solid once the pointer is over it, and a copy of
               the pill under the pointer. -->
          <template x-if="floorDockDrag">
            <div class="absolute inset-0 z-20 pointer-events-none">
              <div class="absolute inset-x-2 bottom-2 top-8 rounded-box border-2 border-dashed grid place-items-center text-sm font-semibold"
                   :class="floorDockDrag.over ? 'border-primary bg-primary/10 text-primary' : 'border-base-content/30 text-base-content/50'" data-fab-floor-dock-zone>
                <span class="flex items-center gap-1"><i class="ph ph-push-pin text-base"></i><span x-text="floorDockDrag.label"></span></span>
              </div>
              <span class="absolute -translate-x-1/2 -translate-y-1/2 h-5 px-2 rounded-full flex items-center bg-blue-900 text-blue-50 text-xs font-semibold shadow-lg"
                    :style="{ left: floorDockDrag.x + 'px', top: floorDockDrag.y + 'px' }" x-text="floorDockDrag.label" data-fab-floor-dock-ghost></span>
            </div>
          </template>
          ${FAB_SEAT('notes')}
          <!-- THE FOOTER: the tools as icon buttons along the panel's bottom
               edge, the one showing marked as a pill is, and on the right the
               verbs of the tool showing. Peek's button starts Peek when none
               runs, and shows it when one does. It sits over the iPhone's home
               indicator, so it pads by the safe area. -->
          <div data-fab-floor-footer role="tablist" aria-label="Floor panel tools"
               class="relative z-10 mt-auto shrink-0 box-content h-5 pointer-coarse:h-6 pb-[env(safe-area-inset-bottom)] flex items-center gap-1 pl-2 pr-0.5 bg-base-200 text-base-content border-t border-base-300 select-none">
            ${TOOLS.map(TOOL).join('')}
            <div class="ml-auto flex items-center gap-0.5 pointer-coarse:gap-2">
            ${FAB_SEAT('probeHold')}
            ${FAB_SEAT('bridge')}
            <button x-show="bottom === 'notes' &amp;&amp; annOn &amp;&amp; annDocked" @click="notesView = notesView === 'card' ? 'compose' : 'card'"
                    class="${BTN}" data-fab-notes-switch
                    :aria-label="notesView === 'card' ? 'Write a single note' : 'Show the annotation set'"
                    :data-title-tip="notesView === 'card' ? 'Write a single note' : 'Show the annotation set'">
              <i class="ph text-sm" :class="notesView === 'card' ? 'ph-note-pencil' : 'ph-stack'"></i>
            </button>
            <button x-show="bottom === 'console' &amp;&amp; consoleLogs.length" @click="clearConsole()"
                    class="${BTN}" data-title-tip="Clear console" aria-label="Clear console">
              <i class="ph ph-trash text-base"></i>
            </button>
            </div>
          </div>`,
    };
  },
  joined() {
    this.floorDragAt(this.$root.querySelector('[data-fab-bottom-head]'));
    this.$watch('floorSettled', (tab) => { if (tab) this._floorNear(tab); });
  },
  // Each second the panel's clock moves: a subject in view is read again once
  // RECENT_EVERY has passed since the last read.
  ticked() {
    if (!this.FLOOR_SUBJECTS.includes(this.bottom) || this.recentLoading) return;
    if (this.clockNow - this._recentBase() < this.RECENT_EVERY) return;
    this._recentTry = this.clockNow;
    this.loadRecent('timer');
    this.floorRefresh(true);
  },
  members() {
    const { parts: PARTS, kits: KITS, views: VIEWS, lists: LISTS } = window.FabParts.floor, { whenPainted, whenIdle } = window.FabParts;
    // The row of the tab or list `floorShown` names.
    const row = (key) => LISTS.find(l => l.key === key) || VIEWS.find(v => v.key === key) || {};
    const reading = new Set();   // the FLOOR_PARTS files on their way
    return {
      // The Traffic page: whether the Traffic view and its kits are loaded
      // (_floorTrafficLoad), and what to say when they could not be.
      floorTrafficReady: false,
      floorTrafficError: '',
      // THE FLOOR TABS IN FILES OF THEIR OWN (FLOOR_PARTS): which have
      // loaded and which could not.
      floorPartReady: {},
      floorPartError: {},
      // THE FLOOR PANEL'S PAGES ARE DRAWN ONE AT A TIME (_floorDraw): the one in
      // view when it shows, a docked one with it, and the two a swipe reveals
      // once the one in view has read what it reads and the browser is idle
      // (_floorNear), or as a swipe toward one starts (_floorReveal). A page
      // drawn stays, so its tab keeps its state.
      floorDrawn: {},
      async _floorPartLoad(key) {
        const p = PARTS[key];
        if (!p || this.floorPartReady[key]) return;
        const ok = () => !!(window.__floorParts && window.__floorParts[key]);
        if (!ok() && window.gh?.load) {
          // Kept out of the launcher's state: an effect that calls this
          // would hear the read end and ask again, without end for a file
          // that cannot be read.
          if (reading.has(key)) return;
          reading.add(key);
          try { await this._selfLoad(p.file, ok); } finally { reading.delete(key); }
        }
        const leans = ok() && await this._kitLoad(p.needs);
        if (leans) { this.floorPartReady[key] = true; this.floorPartError[key] = ''; }
        else this.floorPartError[key] = 'This tab could not be loaded on this page.';
      },
      // THE TRAFFIC PAGE's view and the two kits it reads: traffic.js for the
      // arithmetic and traffic-log.js for the browser's stores. The app's
      // pre-build has all three; elsewhere they load the first time the page
      // opens. Loading traffic-log.js starts nothing (its header).
      _floorTrafficLoad() {
        const ready = () => !!(window.Traffic && window.TrafficLog && window.__trafficViewRegistered);
        if (ready()) { this.floorTrafficReady = true; return; }
        return this._oneRead('the Traffic view', async () => {
          this.floorTrafficError = '';
          if (window.gh?.load) {
            await this._selfLoad('kits/traffic.js', () => !!window.Traffic);
            await this._selfLoad('kits/traffic-log.js', () => !!window.TrafficLog);
            await this._selfLoad('kits/browser-perf.js', () => !!window.BrowserPerf);
            await this._selfLoad('alpineComponents/traffic-view.js', () => !!window.__trafficViewRegistered);
          }
          this.floorTrafficReady = ready();
          if (!this.floorTrafficReady) this.floorTrafficError = 'The Traffic view could not be loaded on this page.';
        });
      },
      // The window the Traffic page reads: in a readable toss the tossed
      // page's, as the sidebar's Traffic tab reads it; else this one.
      _floorTrafficSource() {
        const w = this._subjectWin();
        return w.__traffic ? w : window;
      },
      _subjectsDue: false,
      // What every subject reads beside its own list: the activity cache, whose
      // newest push the header names.
      loadSubjects() { this.loadRecent(); },
      // Leaving the Notes tab is what closing the sidebar was while the
      // composer lived in About: the field gives up the focus, so a touch
      // keyboard goes down, and a passage taken and not yet filed is selected
      // again. Coming back marks it once more.
      _bottomChanged(now, was) {
        // The pill of the view showing comes into reach on the header's
        // sideways strip, wherever the view was opened from, on the next frame
        // so opening does not force a layout mid-update.
        if (now) requestAnimationFrame(() => {
          if (this.bottom !== now) return;
          const pill = this.$root.querySelector('[data-fab-bottom-tabs] [aria-selected="true"]');
          const strip = pill && pill.parentElement;
          if (!strip || !strip.getBoundingClientRect) return;
          const p = pill.getBoundingClientRect(), r = strip.getBoundingClientRect();
          if (p.left < r.left || p.right > r.right - 20) strip.scrollLeft += p.left - r.left - 8;
        });
        if (was === 'notes' && now !== 'notes') {
          const ta = this.$refs.noteTa;
          if (ta && ta.ownerDocument.activeElement === ta) ta.blur();
          this._noteReselect();
        }
        if (now === 'notes' && was !== 'notes' && this.noteTarget) this._noteRepend();
        // LEAVING THE PROBE TAB TURNS THE PROBE OFF, for another tab or for
        // the panel put away, since the tab is now always there to turn it on
        // again. A held trace is being read, so it stays on, in the Probe tab.
        if (was === 'probe' && now !== 'probe' && this.probeArmed && !this.probeHeld) this.probeOff();
        if (now === 'notes') this._annSync();
        if (now === 'console') this.$nextTick(() => this._mountConsolePanel());
        // The panel, its pill and its page's box are painted first, and then a page
        // not drawn yet is drawn into it, so the tap is answered at once. A
        // FLOOR_PARTS tab is little until it has read, so it starts at once.
        if (now && (this.floorDrawn[now] || PARTS[now])) this._floorDraw(now);
        else if (now) whenPainted(() => { if (this.bottom === now) this._floorDraw(now); });
        this._floorRead(now);
        // The subjects share a track, so the neighbours a swipe reveals are
        // read with the one in view; each loader keeps its own guard. Opened
        // on the Page tab, the panel holds that read (New's estate-wide merged
        // search among it) until the reader moves to another subject: the
        // Page tab reads only about its own file. New still reads itself when
        // it comes into view, and the app header reads it at boot.
        if (!now) this._subjectsDue = false;
        else if (this._subjectsDue && now !== 'branches' && this.FLOOR_SUBJECTS.includes(now)) { this._subjectsDue = false; this.loadSubjects(); }
        if (this.FLOOR_SUBJECTS.includes(now)) {
          if (!this.FLOOR_SUBJECTS.includes(was)) {
            if (now === 'branches') this._subjectsDue = true; else this.loadSubjects();
            if (!this.floorDock) { try { this.floorDock = localStorage.getItem(this._floorDockKey) || ''; } catch (e) {} }
            if (!this.FLOOR_SUBJECTS.includes(this.floorDock) || this.floorDock === now) {
              this.floorDock = '';
              try { localStorage.removeItem(this._floorDockKey); } catch (e) {}
            }
            this.$nextTick(() => this._floorDockPlace());
          } else if (now === this.floorDock) this.floorUndock();
          this._floorTrackTo(now, this.FLOOR_SUBJECTS.includes(was));
        }
        if (!!now !== !!was) {
          if (!now) this.pushTip = null;
          this.panelClock(!!now || this.footerOn);
        }
        // Only the Notes page holds the field noteGrow sizes; its forced
        // layout on every other open held the panel's first frame back.
        if (now === 'notes' || was === 'notes') this.noteViewportFit();
        this._floorTell();
      },
      // THE TRACK AND THE BAR KEEP STEP, through the strip driver every
      // drawn strip in the app uses (kits/swipe-deck.js, swipeDeck.strip;
      // strip-one-owner.test.mjs holds that there is one). A swipe that
      // settles on a page names it, as a pill tap would (onSlide), and a
      // pill or openFloor puts the track on its page: travelling between
      // subjects, at once on arrival. The kit loads when the panel first
      // shows a subject.
      _floorStrip: null,
      async _floorDriver() {
        if (this._floorStrip) return this._floorStrip;
        await this._selfLoad('kits/swipe-deck.js', () => !!window.swipeDeck);
        if (!window.swipeDeck?.strip || this._floorStrip) return this._floorStrip;
        this._floorStrip = window.swipeDeck.strip({
          el: () => this.$refs.floorTrack,
          at: () => this._floorKeys().indexOf(this.bottom),
          onSlide: (i) => { const key = this._floorKeys()[i]; if (key && this.FLOOR_SUBJECTS.includes(this.bottom)) this.bottom = key; },
        });
        return this._floorStrip;
      },
      async _floorTrackTo(key, travel) {
        const d = await this._floorDriver();
        const i = this._floorKeys().indexOf(key);
        if (!d || i < 0 || this.bottom !== key) return;
        // A pill tap lands at once: the smooth run across the track took too
        // long. A swipe still scrolls natively.
        this.$nextTick(() => { if (travel) d.go(i, true); else d.jump(i); });
      },
      floorTrackScroll() {
        this._floorReveal();
        if (this._floorStrip) this._floorStrip.scrolled();
      },
      // What a page reads as it comes into view, on the track or in the dock
      // (a FLOOR_PARTS tab's component reads for itself).
      _floorRead(tab) {
        // Read on opening the tab, and again every RECENT_EVERY while it shows
        // (clockTick); loadRecent skips a read made in the last minute.
        if (tab === 'new') this.loadPages();
        if (tab === 'standing') this.loadRecent();
        if (tab === 'search') this.floorSearchShown();
        // The Page tab reads only when it is in view: no pill counts its rows,
        // so another subject opening reads nothing on its behalf.
        if (tab === 'branches') this.loadFloorBranches();
      },
      _floorDraw(tab) {
        if (!this.floorDrawn[tab]) this.floorDrawn[tab] = true;
        if (KITS[tab]) this._kitLoad(KITS[tab]);
        else if (tab === 'traffic') this._floorTrafficLoad();
        else this._floorPartLoad(tab === 'prompts' ? this.floorList : tab);
      },
      // `fn` on the next tick, or, where `tab` is opening and its page is still to
      // be drawn, once it is: for what looks in the page, its field or a row.
      _floorWhenDrawn(tab, fn) {
        if (this.floorDrawn[tab]) this.$nextTick(fn);
        else whenPainted(() => { if (this.bottom === tab) this._floorWhenDrawn(tab, fn); });
      },
      // The subject in view, once its page is drawn and its reads are in.
      get floorSettled() {
        const tab = this.bottom;
        if (!this.FLOOR_SUBJECTS.includes(tab)) return '';
        const drawn = KITS[tab] ? this.floorDrawn[tab] && this.kitIn[KITS[tab]]
          : PARTS[this.floorShown] ? this.floorPartReady[this.floorShown] : this.floorTrafficReady;
        return drawn && !this.floorLoading ? tab : '';
      },
      // The pages beside `at` on the track still to be drawn, the next first.
      _floorUndrawn(...at) {
        const keys = this._floorKeys();
        return at.map(i => keys[i]).filter(k => k && !this.floorDrawn[k]);
      },
      // A page an idle turn, while the tab stays in view with nothing to read.
      _floorNear(tab) {
        const at = this._floorKeys().indexOf(tab);
        if (at < 0 || !this._floorUndrawn(at + 1, at - 1).length) return;
        whenIdle(() => {
          if (this.floorSettled !== tab) return;
          const next = this._floorUndrawn(at + 1, at - 1)[0];
          if (next) { this._floorDraw(next); this._floorNear(tab); }
        });
      },
      // A swipe under way shows part of a page beside the one in view.
      _floorReveal() {
        const at = this._floorKeys().indexOf(this.bottom);
        if (at < 0 || !this._floorStrip || !this._floorUndrawn(at - 1, at + 1).length) return;
        this._floorUndrawn(...this._floorStrip.inView()).forEach(k => this._floorDraw(k));
      },
      // The subjects on the track, in order: every one but a docked page.
      _floorKeys() {
        const t = this.$refs.floorTrack;
        return t ? [...t.querySelectorAll(':scope > [data-fab-floor-page]')].map(k => k.dataset.fabFloorPage) : this.FLOOR_SUBJECTS.slice();
      },
      // THE DOCK, two subjects at once. A pill dragged down into the body (floorDragAt) docks its
      // page: the page's own element moves off the track into the column
      // beside it, below it under 640px, so its rows keep their state and
      // bindings, and the track and its pills go on without it. Docking
      // the page in view puts the track on its neighbour. The column's
      // close, or a tap on the docked page's pill, puts the page back on
      // the track. One page docks at a time, kept in this browser.
      floorDockDrag: null,
      _floorDockKey: 'fab-floor-dock',
      floorDockSet(key) {
        if (!this.FLOOR_SUBJECTS.includes(key)) return;
        if (key === this.bottom) {
          const keys = this._floorKeys().filter(k => k !== key && k !== this.floorDock);
          const at = this.FLOOR_SUBJECTS.indexOf(key);
          const next = keys.find(k => this.FLOOR_SUBJECTS.indexOf(k) > at) || keys[keys.length - 1];
          if (!next) return;
          this.floorDock = key;
          this.bottom = next;
        } else this.floorDock = key;
        try { localStorage.setItem(this._floorDockKey, key); } catch (e) {}
        this._floorDockPlace();
      },
      floorUndock() {
        this.floorDock = '';
        try { localStorage.removeItem(this._floorDockKey); } catch (e) {}
        this._floorDockPlace();
        if (this.FLOOR_SUBJECTS.includes(this.bottom)) this._floorTrackTo(this.bottom, false);
      },
      // Puts each page where floorDock says: the docked one in the column,
      // the rest on the track in FLOOR_SUBJECTS order. Moving an element in
      // one call is a move to Alpine (it skips a node removed and added in
      // the same mutation batch), so the page is not torn down.
      _floorDockPlace() {
        const t = this.$refs.floorTrack, host = this.$refs.floorDockHost;
        if (!t || !host) return;
        const order = this.FLOOR_SUBJECTS;
        for (const el of [...host.querySelectorAll(':scope > [data-fab-floor-page]')]) {
          if (el.dataset.fabFloorPage === this.floorDock) continue;
          const at = order.indexOf(el.dataset.fabFloorPage);
          const after = [...t.querySelectorAll(':scope > [data-fab-floor-page]')].find(k => order.indexOf(k.dataset.fabFloorPage) > at);
          t.insertBefore(el, after || null);
        }
        const page = this.floorDock && t.querySelector(':scope > [data-fab-floor-page="' + this.floorDock + '"]');
        if (page) host.appendChild(page);
        if (this.floorDock) {
          this._floorDraw(this.floorDock);
          this._floorRead(this.floorDock);
          this.$nextTick(() => this._floorDriver().then(d => d && d.jump()));
        }
      },
      get floorDockLabel() { return this.floorDock === 'branches' ? this.pageIdent.full : (VIEWS.find(v => v.key === this.floorDock) || {}).label || ''; },
      // The share of RECENT_EVERY left before the clock's next read, 100 just
      // after one and 0 when it is due, for the ring.
      get recentDue() {
        const left = this.RECENT_EVERY - (this.clockNow - this._recentBase());
        return Math.max(0, Math.min(100, Math.round(100 * left / this.RECENT_EVERY)));
      },
      get recentDueIn() {
        const s = Math.max(0, Math.ceil((this.RECENT_EVERY - (this.clockNow - this._recentBase())) / 1000));
        return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
      },
      // The last read, or the last timed try at one, so a read that fails
      // waits a full RECENT_EVERY before the next try rather than a second.
      _recentTry: 0,
      _recentBase() { return Math.max(this.recentAt, this._recentTry) || this._clockFrom; },
      // The seconds dot's angle: a tenth of a turn for each second since the
      // panel opened, so it only ever turns forward.
      get clockSpin() {
        return Math.max(0, Math.round((this.clockNow - this._clockFrom) / 1000)) * 36;
      },
      // The ring's tap reads the page in view and the activity cache again;
      // the clock's tick calls it with auto set, which leaves the Branches
      // scan (dozens of requests) and the Stage's files to their own taps.
      floorRefresh(auto) {
        if (!auto) this.loadRecent(true);
        for (const key of new Set([this.floorShown, this.floorDocked]))
          if (!auto || row(key).timed) this.floorParts[key]?.refresh(auto);
      },
      get floorLoading() {
        return !!this.floorParts[this.floorShown]?.busy() || false;
      },
      get floorNote() { return this.floorParts[this.floorShown]?.note?.() || ''; },
      get floorBusy() { return this.floorLoading || this.recentLoading; },
      get floorRefreshTip() {
        if (this.floorBusy) return 'Reading again…';
        const { again, timed } = row(this.floorShown);
        return 'Read ' + again + ' again' + (timed && this.recentAt ? '. Next read in ' + this.recentDueIn : '');
      },
      // THE HEADER AS HANDLE. A press on the floor panel's header becomes a
      // drag once the pointer has gone 6px further up or down than sideways;
      // before that it is a tap, so the pills and buttons under it act as
      // ever, and a sideways move is the pills' own scroll (touch-pan-x on
      // the header hands the browser that axis and keeps the other). The
      // height follows the pointer as a share of the viewport layer. On
      // release, a fling down (faster than 0.8px/ms over the last 100ms, and
      // 40px or more from the press) or a height under 15% puts the panel
      // away without keeping the height; any other drag keeps it, one per
      // width class. The click a drag ends with is swallowed, so lifting on
      // a pill does not also switch views. In an iOS sheet a vertical drag
      // is also the sheet's own dismissal, so touchmove is cancelled once the
      // gesture is vertical (docs/ios-sheet-drags.md).
      floorDragging: false,
      floorDragAt(head) {
        if (!head) return;
        const box = () => head.closest('[data-fab-bottom-viewport]')?.getBoundingClientRect() || document.documentElement.getBoundingClientRect();
        const SLOP = 6, FLING = 0.8;
        let g = null, swallowUntil = 0;
        const save = () => { try { localStorage.setItem(this._bottomKey(), String(this.bottomPct)); } catch (e) {} };
        // A subject's pill pulled DOWN is a dock drag, not a resize: a
        // copy of the pill follows the pointer, the body lights as the
        // drop zone, and a release below the header docks that subject
        // (floorDockSet). Pulled up, a pill resizes as the bare ground does.
        const pillKey = (t) => (t && t.closest && t.closest('[data-fab-bottom-tabs] [data-floor-key]')?.dataset.floorKey) || '';
        // Put away, the header is the footer: a drag up pulls the panel
        // open from nothing, on the view it showed last (openPanel), and a
        // drag down there does nothing.
        const down = (e) => {
          if (e.button > 0 || (!this.bottom && !this.footerOn)) return;
          g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, pct0: this.bottomPct, on: false, y: e.clientY, t: e.timeStamp, v: 0, pill: pillKey(e.target), shut: !this.bottom };
        };
        const move = (e) => {
          if (!g || e.pointerId !== g.id) return;
          const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
          if (!g.on) {
            if (Math.abs(dy) < SLOP || Math.abs(dy) <= Math.abs(dx)) return;
            if (g.shut) {
              if (dy > 0) { g = null; return; }
              g.pill = '';
              g.pct0 = (head.getBoundingClientRect().height / (box().height || window.innerHeight || 1)) * 100;
              this.openPanel();
              this.bottomPct = g.pct0;
            }
            g.on = true;
            g.dock = g.pill && dy > 0 && this.FLOOR_SUBJECTS.includes(this.bottom) ? g.pill : '';
            if (!g.dock) this.floorDragging = true;
            try { head.setPointerCapture(e.pointerId); } catch (err) {}
          }
          e.preventDefault();
          if (g.dock) {
            const over = e.clientY > head.getBoundingClientRect().bottom + 8;
            const v = VIEWS.find(f => f.key === g.dock);
            // The panel is transformed, so the copy is placed in its box.
            const r = (head.closest('[data-fab-bottom]') || head).getBoundingClientRect();
            this.floorDockDrag = { key: g.dock, label: v ? v.label : g.dock, x: e.clientX - r.left, y: e.clientY - r.top, over };
            return;
          }
          const h = box().height || window.innerHeight || 1;
          this.bottomPct = Math.max(5, Math.min(85, g.pct0 - (dy / h) * 100));
          const dt = e.timeStamp - g.t;
          if (dt > 0) { g.v = 0.7 * ((e.clientY - g.y) / dt) + 0.3 * g.v; g.y = e.clientY; g.t = e.timeStamp; }
        };
        const up = (e) => {
          if (!g || e.pointerId !== g.id) return;
          const was = g; g = null;
          if (!was.on) return;
          this.floorDragging = false;
          swallowUntil = e.timeStamp + 400;
          if (was.dock) {
            const drop = e.type === 'pointerup' && this.floorDockDrag?.over;
            this.floorDockDrag = null;
            if (drop) this.floorDockSet(was.dock);
            return;
          }
          const fling = e.type === 'pointerup' && e.timeStamp - was.t < 100 && was.v > FLING && e.clientY - was.y0 > 40;
          if (fling || this.bottomPct < 15) { this.closeFloor(); return; }
          this.bottomPct = Math.round(this.bottomPct);
          save();
        };
        head.addEventListener('pointerdown', down);
        if (this._floorHeld) down(this._floorHeld);
        head.addEventListener('pointermove', move);
        head.addEventListener('pointerup', up);
        head.addEventListener('pointercancel', up);
        head.addEventListener('click', (e) => {
          if (e.timeStamp < swallowUntil) { e.preventDefault(); e.stopPropagation(); swallowUntil = 0; }
        }, true);
        head.addEventListener('touchstart', (e) => {
          const t = e.touches[0]; if (t) head._t0 = { x: t.clientX, y: t.clientY };
        }, { passive: true });
        head.addEventListener('touchmove', (e) => {
          const t = e.touches[0], o = head._t0;
          if (this.floorDragging || (t && o && Math.abs(t.clientY - o.y) > Math.abs(t.clientX - o.x))) e.preventDefault();
        }, { passive: false });
      },
      // The grip's keys: up and down by 2 points, Page keys by 10, Home and
      // End to the limits. Each step is kept.
      floorKey(e) {
        const step = { ArrowUp: 2, ArrowDown: -2, PageUp: 10, PageDown: -10 }[e.key];
        const to = e.key === 'Home' ? 85 : e.key === 'End' ? 15 : step != null ? this.bottomPct + step : null;
        if (to == null) return;
        e.preventDefault();
        this.bottomPct = Math.max(15, Math.min(85, Math.round(to)));
        try { localStorage.setItem(this._bottomKey(), String(this.bottomPct)); } catch (err) {}
      },
      // THE PANEL FROM AN ADDRESS. The app calls this with what
      // ?floor=<view>&floor.session=<id> names (its readFloorParams): the
      // filter first, so the Pages list opens already narrowed, then the view,
      // New when only a filter was named. A filter that changed while New
      // shows reads the list again at once.
      floorAddress({ tab = '', session = '', at = '', find = '', matter = '', search = null, files = null } = {}) {
        const changed = this._pagesFilter(session);
        tab = this.FLOOR_ALIAS[tab] || tab || (this.pagesSession ? 'new' : '');
        if (!tab) return;
        // &floor.matter=: the matter over the view. A link that lands on it
        // with no entry of the panel's own beneath (a cold link, or one
        // pasted) gets the docket's address planted under it, so Back and
        // Close land on the docket rather than off the app.
        if (tab === 'matters') {
          if (matter && history.state?.wtFloorMatter !== matter) {
            try {
              const u = new URL(location.href), was = history.state || {};
              u.searchParams.delete('floor.matter');
              history.replaceState({ ...was, wtFloorMatter: '' }, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
              u.searchParams.set('floor.matter', matter);
              history.pushState({ ...was, wtFloorMatter: matter }, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
            } catch (e) {}
          }
          this.floorMatter = matter;
        } else this.floorMatter = '';
        // &floor.q= and its keys: the page on that query, group and scope,
        // the named file ringed (floorSearchOpen runs it). The retired Files
        // page's keys (an older app's `files`) are the same scope.
        if (tab === 'search' && (search || files)) {
          search = search || { q: '', group: 'files', ...files };
          if (this.bottom !== 'search' || !this._kitJoin('search') || !this.floorSearchIs?.(search)) { this.floorSearchOpen(search); return; }
        }
        // &floor.find=: the find an address names (a retired Search view
        // Finds address lands here), rung, scrolled to and its panel-tip
        // pinned once the list holds it.
        if (tab === 'finds') { this._floorFind = find || ''; this.floorParts.finds?.apply(); }
        // &floor.at=: the row a reload left from (_floorCarry), rung and
        // scrolled to once the list holds it (_floorAtApply).
        this._floorAt = at || '';
        this._floorAtApply();
        if (this.bottom === tab && changed && tab === 'new') this.loadPages();
        else this.openFloor(tab);
      },
      consolePanelReady: false,

      fmtTime(ts) { return new Date(ts).toTimeString().slice(0, 8); },

      // The rich console panel, two more files and an element or more for every
      // line kept, so it waits for Console to be opened.
      async _mountConsolePanel() {
        if (this.consolePanelReady) return;
        try {
          if (window.gh) {
            if (!window.consoleKit) await this._selfLoad('kits/console.js', () => !!window.consoleKit);
            if (!window.__debugConsoleRegistered) await this._selfLoad('alpineComponents/console.js', () => !!window.__debugConsoleRegistered);
          }
          if (!window.__debugConsoleRegistered || !window.Alpine) return;
          await this.$nextTick();
          const host = this.$refs.consoleHost;
          if (!host || host.getAttribute('x-data')) return;
          host.setAttribute('x-data', 'debugConsole');
          window.Alpine.initTree(host);
          this.consolePanelReady = true;
        } catch (e) {}
      },

      clearConsole() {
        if (window.consoleKit) console.clear();
        else this.consoleLogs = [];
      },

      scrollConsole() {
        if (!this.consoleOpen || this.consolePanelReady) return;
        this.$nextTick(() => {
          const p = document.getElementById('__fab-console-panel');
          if (p) p.scrollTop = p.scrollHeight;
        });
      }
    };
  },
};
