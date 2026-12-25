// THE ESTATE'S PARTS IN FILES OF THEIR OWN. This file is what several views read: the
// caches, the rows made of them, the filters, the addresses, and the frame the panes
// stand in. Each part below is a file that runs when it is first wanted and joins this
// component (window.viewParts in vanilla-bundle.js says how): a pane as it is first
// opened, the rest on a hover or a tap. node/test/estate-parts.test.mjs holds the table
// to the files.
const ESTATE_PARTS = {
  sessions: { path: 'kits/estate-sessions.js', ns: 'EstateSessions', what: 'The Sessions list', needs: ['rail', 'standing'] },
  rail: { path: 'kits/estate-rail.js', ns: 'EstateRail', what: 'The timeline' },
  standing: { path: 'kits/estate-standing.js', ns: 'EstateStanding', what: 'The standing sessions' },
  table: { path: 'kits/estate-table.js', ns: 'EstateTable', what: 'The Table' },
  gemini: { path: 'kits/estate-gemini.js', ns: 'EstateGemini', what: 'The Gemini tab' },
  counts: { path: 'kits/estate-counts.js', ns: 'EstateCounts', what: 'The Counts tab' },
  branches: { path: 'kits/estate-branches.js', ns: 'EstateBranches', what: 'The Branches list', needs: ['row'] },
  row: { path: 'kits/estate-branch-row.js', ns: 'EstateBranchRow', what: 'The branch',
    taps: ['toggleBranchTip', 'hoverBranchTip', 'tapBranchMark'], rests: ['leaveBranchTip', 'leaveBranchMark', 'holdBranchTip', 'closeBranchTip'] },
  writes: { path: 'kits/estate-writes.js', ns: 'EstateWrites', what: 'The Writes pane' },
  card: { path: 'kits/estate-card.js', ns: 'EstateCard', what: 'The card',
    taps: ['openRowCard', 'openSessionCard', 'openSessionTopicCard', 'hoverRowCard', 'hoverSessionCard', 'hoverCard'], rests: ['closeRowCard', 'hoverLeaveRowCard'] },
  decks: { path: 'kits/estate-decks.js', ns: 'EstateDecks', what: 'The open row', ahead: ['kits/swipe-deck.js', 'kits/linked-swiper.js', 'kits/drag-splitter.js'],
    taps: ['mountDeck', 'mountSessionDeck'] },
};
// Where a part's markup goes. A pane opens its part when `when` first holds, and says
// why where its file did not load, with a button that asks again.
const seat = (name) => `<div class="contents" x-html="partSeats.${name} || ''"></div>`;
const partPane = (key, when, name = key) => `<div class="contents" x-effect="${when} && openPart('${key}')">${seat(name)}
              <div x-show="partErr.${key}" x-cloak class="flex flex-wrap items-center gap-2 py-3 text-base text-error" data-estate-part-error>
                <span x-text="partErr.${key} &amp;&amp; '${ESTATE_PARTS[key].what} did not load: ' + partErr.${key}"></span>
                <button type="button" @click="openPart('${key}')" class="btn btn-xs">Try again</button></div></div>`;

document.addEventListener('alpine:init', function() {

  // The open record an address names (docs/APP.md, Addresses): `&item=` on
  // the view it names, or the key that view stamped before 2026-12-04, still
  // read on arrival. The shell's recordOf and sessionOf, for the readers
  // here that take the address straight from location. On the Sessions
  // view's Repos and Compactions tabs (the shell's SESSION_TAB_ITEM), `item`
  // is the tab's own and a session keeps `session`.
  const addressRecord = (view, legacy) => {
    const p = new URLSearchParams(location.search);
    const own = p.get('view') === view && !(view === 'sessions' && ['repos', 'compactions'].includes(p.get('tab') || p.get('lens')));
    return (own && p.get('item')) || p.get(legacy) || '';
  };
  // The list a strip covers keeps its place: the scroller it sat in and how
  // far down, read as the strip opens and put back as it closes. Outside
  // Alpine, since it holds an element.
  let listPlace = null;
  const scrollerOf = (el) => {
    for (let e = el?.parentElement; e && e !== document.body; e = e.parentElement) {
      const y = getComputedStyle(e).overflowY;
      if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight) return e;
    }
    return document.scrollingElement;
  };
  const keepListPlace = (el) => {
    const s = el && scrollerOf(el);
    listPlace = s ? { s, top: s.scrollTop } : null;
  };
  const restoreListPlace = (cmp) => {
    const p = listPlace; listPlace = null;
    if (p) cmp.$nextTick(() => requestAnimationFrame(() => { p.s.scrollTop = p.top; }));
  };
  const SESSION_PANES = ['overview', 'turns', 'cost', 'outline', 'log', 'schema', 'raw', 'record', 'calls', 'views', 'files'];

  // A number per rows array, so a pane keyed on it redraws when a crawl
  // replaces the rows with as many again.
  const ROWS_REV = new WeakMap();
  let rowsSeen = 0;
  const rowsRev = (a) => { if (!a) return 0; if (!ROWS_REV.has(a)) ROWS_REV.set(a, ++rowsSeen); return ROWS_REV.get(a); };
  // A time on this reader's clock, with the day where `day` says it is needed.
  const clockAt = (at, day) => new Date(at).toLocaleString([], { ...(day ? { month: 'short', day: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' });
  const otherDay = (a, b) => new Date(a).toDateString() !== new Date(b).toDateString();
  // knownRepoName's set of the account's short repo names, rebuilt when the
  // shell's list is replaced.
  let KNOWN_NAMES = null;
  // The decks the Branches and Sessions lists opened, as the kit's own handles
  // (a handle read back off the component is a reactive proxy, never === the
  // kit's), and listenRowKeys' one document listener: see "The open row".
  const ROW_DECKS = new WeakSet();
  let rowKeysOn = false;
  // What each open slide's record or branch said of itself: see onSessionSlideMeta.
  const SLIDE_META = new Map();

  Alpine.data('estate', function() {
    // The Chats pane (chats-view.js), once it has mounted and called
    // attachChats. Held here rather than on the reactive object so the estate's
    // state never holds a second component; chatsAttached is the reactive flag.
    let chatsPane = null;
    // The Repos pane (repos-view.js), once it has mounted and called
    // attachRepos, for the same reason. A load pass and a hide hand it their
    // share of the work: card metadata and the Unfiled rows.
    let reposPane = null;
    // allBranchRows' memo. In the closure rather than on the component because
    // a write to reactive state from inside a getter re-triggers the effect
    // that read it (the `tab` watcher below states the same rule).
    let branchRowsMemo = null;
    // What ends each cache's watch (drawCache), by its key.
    const caches = {};
    // openFindings' memo, in the closure for the same reason: the fold over
    // the notes store, rebuilt only when the store's array is replaced.
    let findingsMemo = null;
    // sessionTree's memo and the Activity query's, for the same reason. The
    // tree was rebuilt on every read (8 to 40ms on the live store) and the
    // Sessions pane reads it from a dozen bindings per render; the query's
    // match ran over 889 reactive rows on each of those reads, and Alpine's
    // dependency tracking, not the matching, was most of the cost: a
    // three-letter query took 18s to draw in the test DOM before these.
    let treeMemo = null, hitMemo = null, rowHitMemo = null, nodesMemo = null, scopeMemo = null, reposMemo = null, shownMemo = null;
    let parentMemo = null, groupsMemo = null;
    // A getter's last answer, kept while each of its inputs is the same value
    // or the same object. The inputs are read on every call, so Alpine still
    // knows what the getter depends on.
    const FIRST_ROWS = 12;   // a phone's screenful and more (growRows)
    const MEMO = new Map();
    const memo = (name, inputs, make) => {
      const had = MEMO.get(name);
      if (had && had.inputs.every((x, i) => Object.is(x, inputs[i]))) return had.v;
      const v = make();
      MEMO.set(name, { inputs, v });
      return v;
    };
    let discussionSeq = 0, discussionKey = '', discussionRowsMemo = null;
    // The estate's caches and the views drawn from them: Sessions, Branches
    // and Writes, each a part (ESTATE_PARTS), beside the panes that are
    // components of their own and are mounted here (PANES, less those
    // three, and Lists and Stage). `tab` reads the shell's view, so a ?view=
    // link opens the pane it names. The Map's Repos subview draws from the
    // same scope (repos-view.js). With no token there is the public default
    // card and no lists. Membership and hiding: docs/manifest.md.
    // The Activity view's pills: its pane switch and the filter rows under it.
    // Tighter on a phone, as the Map's chips are (mapChip), so a row of them
    // takes less of a small screen.
    const estatePill = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium';
    // A chip of a filter row: lit while `on`, muted otherwise.
    const chipLit = (on) => `${on} ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'`;
    // Activity's panes, in the order of their tabs, each its own shell view key.
    //   go, args  the shell method its tab calls, which stamps the address
    //   n         a count its tab always carries
    //   noun      a row of it, where the Activity query narrows the pane
    //   hint      the query box's words while it is open
    //   needs     the caches it draws from (loadFor)
    //   fill      it fills the view and scrolls inside itself
    //   mount     the component that draws it, kept from its first visit (seen);
    //             the panes without one are parts (ESTATE_PARTS)
    //   apart     a reading taken across the work rather than a list of it
    const TALL = 'class="flex-1 min-h-0 flex flex-col"';
    const PANES = [
      { key: 'inquiries', label: 'Inquiries', icon: 'ph-seal-question', go: 'goInquiries', fill: true, seen: 'window.__app?.inquiriesSeen', mount: `x-data="inquiries()" ${TALL}` },
      { key: 'props', label: 'Props', icon: 'ph-target', go: 'goProps', n: 'window.__app?.propsCount', fill: true, seen: 'window.__app?.propsSeen', mount: `x-data="waiting({ mode: 'props' })" class="flex-1 min-h-0"` },
      { key: 'calls', label: 'Calls', icon: 'ph-tray', go: 'goWaiting', args: [undefined, undefined, ''], n: 'window.__app?.waitingCount', fill: true, seen: 'window.__app?.waitingSeen', mount: 'x-data="waiting()" class="flex-1 min-h-0"' },
      { key: 'research', label: 'Research', icon: 'ph-flask', go: 'goResearch', fill: true, seen: 'window.__app?.researchSeen', mount: `x-data="research()" ${TALL}` },
      { key: 'sessions', label: 'Sessions', icon: 'ph-terminal-window', go: 'goSessions', noun: 'session', hint: 'Sessions by ask, branch or file', needs: ['activity', 'sessions', 'notes'] },
      { key: 'branches', label: 'Branches', icon: 'ph-git-branch', go: 'goBranches', noun: 'branch|branches', hint: 'Branches by name, commit or PR', needs: ['activity', 'sessions', 'notes'] },
      { key: 'writes', label: 'Writes', icon: 'ph-pen-nib', go: 'goWrites', noun: 'commit', hint: 'Commits by message, repo or SHA', needs: ['activity'] },
      { key: 'chats', label: 'Chats', icon: 'ph-chats', go: 'goChats', noun: 'chat', hint: 'Chats by title, summary or tag', seen: 'openedPanes.chats', mount: 'x-data="chatsView()"' },
      { key: 'rendered', label: 'Rendered', icon: 'ph-browsers', go: 'goRendered', seen: 'window.__app?.renderedSeen', mount: `x-data="looks()" ${TALL}` },
      // It names its rows from the sessions index.
      { key: 'token-usage', label: 'Token usage', icon: 'ph-gauge', go: 'goTokenUsage', apart: true, needs: ['sessions'], seen: 'window.__app?.tokenUsageSeen', mount: 'x-data="tokenUsage(tokenUsageCfg)"' },
    ];
    const paneOf = (key) => PANES.find(p => p.key === key);
    const paneTab = (p) => `
              <button role="tab" @click="goSub('${p.key}')" :aria-selected="tab === '${p.key}'" aria-label="${p.label}"
                      class="flex-none flex items-center gap-1.5 px-2 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === '${p.key}' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ${p.icon} text-lg"></i><span>${p.label}</span>${p.n
                  ? `<span x-show="${p.n}" class="font-mono text-sm opacity-60 tabular-nums" x-text="${p.n}"></span>` : p.noun
                  ? `<span x-show="activityCounts" class="font-mono text-sm opacity-60" x-text="activityCounts?.${p.key}"></span>` : ''}</button>`;
    const paneMount = (p) => `
          <div class="${p.mount.includes('min-h-0') ? 'flex-1 min-h-0 min-w-0 flex flex-col' : 'flex-1 min-w-0'}" :class="tab==='${p.key}' ? '' : 'hidden'">
            <template x-if="${p.seen}"><div ${p.mount}></div></template>
          </div>`;
    // The Sessions view's tab keys. list and table are the Sessions tab's two
    // layouts; compactions and local arrived on 2026-12-09 from Activity's row.
    const SESSION_TABS = ['list', 'table', 'repos', 'counts', 'gemini', 'compactions', 'local'];
    // The Gemini tab's three orderings (&order=), Latest the default.
    const GEMINI_ORDERS = ['latest', 'area', 'topic'];
    // One component backs several views, so a view's job is named for the view
    // it read for.
    const VIEW_NAMES = { 'token-usage': 'Token usage' };
    const viewName = (v = window.__app?.view) => VIEW_NAMES[v] || (v ? v[0].toUpperCase() + v.slice(1) : 'Repos');
    const viewJob = (v, what, cause, fn) => window.GH.job(viewName(v) + ': ' + what, cause, fn);
    // A method a tap calls bare re-enters itself inside its job with IN_JOB,
    // after its guard, so a tap that reads nothing opens no job.
    const IN_JOB = Symbol('in a job');
    const WHERE = 'alpineComponents/estate.js';
    const SITE = 'https://mehrlander.github.io/web-tools/';
    // The panel-tip kit, read on the first tip. Without it no tip opens: one
    // with no placement and no way out would sit off screen and hold the rest shut.
    const panelTip = async () => {
      try { if (!window.PanelTip) await window.gh.load('kits/panel-tip.js'); }
      catch (e) { window.__note?.(e, { where: WHERE, why: 'No panel opens on this view' }); }
      return window.PanelTip || null;
    };
    // The registry's caches (readCache): the method that takes each one's
    // document, the flag that says there is nothing to draw yet, and the address
    // that waits for its list.
    const CACHES = {
      configs:  { path: 'state/configs.json', take: 'takeConfigs' },
      activity: { path: 'state/activity.json', take: 'takeActivity', busy: 'activityLoading', open: 'openDetailFromUrl' },
      sessions: { path: 'state/sessions.json', take: 'takeSessions', busy: 'sessionsLoading', open: 'openSessionFromUrl' },
    };

    // THE AGE PILL, in place of the four Refresh buttons this view used to
    // carry (one on Repos, one on each of Activity's three panes).
    //
    // Each of those sat beside an as-of reading that was `hidden sm:inline`, so
    // a phone kept the control and dropped the fact, which is backwards: the
    // reading is what tells you whether to press. The pill is the reading, at
    // every width, and it is the control: it opens the State view, where every
    // derived thing is listed with its age, its throttle, what it costs, and
    // its own Refresh. One tap to the control instead of zero, and the estate
    // chrome loses four buttons.
    //
    // `item` is the State row the pill aims at, carried as `?view=state&item=`
    // so the link lands on the cache it came from rather than on a list of six.
    // Without it the pill answers a narrower question than it asks.
    //
    // WHAT IT READS is the shell's freshness record (app/index.html,
    // "Freshness"), never the file's own stamp. The rule there keeps three
    // readings possible and no fourth: "checked N" with N at most five
    // minutes, "checking…" while a check runs (the background ones included,
    // which this pill used to hide), and "check failed" with the age of the
    // copy still on screen. It said "as of" until 2026-10-05, and the phrase
    // meant two things: when the store was last checked, right after a crawl
    // in this tab, and when the file was last written, after a reload. A
    // write time keeps aging over a quiet store, so the pill read a day old
    // over data that was current, and nothing acted on the reading either.
    // The State view keeps the write time, as "written", beside "checked".
    //
    // `keys` names the caches the pill speaks for, as a JS array literal: the
    // Sessions pill reads two, because that pane draws a branch tile under
    // every session row, and it reports the OLDER of the two.
    //
    // A crawl started from State reports here, unchanged: the busy flags are
    // the shell's, not any one view's.
    // `fresh` names a signal that only the branches pill has: opening a file
    // card re-reads that branch live and writes the answer back, so some rows
    // are newer than the one age this pill states. Marked with a dot and named
    // in the title-tip rather than restating the age, since "checked 1m,
    // except four rows" is not a time.
    //
    // `door` draws the pill as the link to State that it is: the unscanned
    // count before the reading, and go-to's arrow after it in place of the
    // stack.
    const agePill = (item, keys, what, fresh, action, tip, door) => `
      <button @click="${action || `window.__app?.goState('${item}')`}"
              class="flex items-center gap-1.5 text-base px-2 py-1 rounded-lg transition-colors
                     hover:text-primary hover:bg-base-200"
              :class="pillRead(${keys}).failed && !pillRead(${keys}).checking ? 'bg-warning/10 text-base-content/70' : 'text-base-content/50'"
              :data-title-tip="'${what}: ' + pillTip(${keys}, '${tip || 'tap for its State row: what builds it, what it costs, and Refresh'}')
                      + (${fresh || 0} ? '. ' + ${fresh || 0} + ' row(s) re-read since, from a file card opened on them' : '')${door ? ` + (branchReach.any ? '. ' + branchReachNote : '')"
              :aria-label="pillText(${keys}) + (branchReach.any ? ', ' + branchReachNote : '') + '. Open State'"` : '"'}>${door ? `
        <span x-show="branchReach.unscanned" class="tabular-nums pr-1" data-at="branch-unscanned" x-text="branchReach.unscanned + ' unscanned'"></span>` : ''}
        <i class="ph text-base"${door ? ` x-show="pillRead(${keys}).checking || pillRead(${keys}).failed"` : ''} :class="pillRead(${keys}).checking ? 'ph-circle-notch animate-spin'
                                      : pillRead(${keys}).failed ? 'ph-warning text-warning'
                                      : '${action ? 'ph-arrow-clockwise' : 'ph-stack-simple'}'"></i>
        <span x-text="pillText(${keys})"></span>
        <span x-show="${fresh || 0}" class="w-1.5 h-1.5 rounded-full bg-success/60 shrink-0"></span>${door ? `
        <i class="ph ph-arrow-right text-base"></i>` : ''}
      </button>`;

    // What a pane says with no token, and the button that opens the token dialog.
    const signedOut = (line) => `
            <p x-show="!authed" class="text-base text-base-content/60">${line}
              <button type="button" @click="document.getElementById('repo')?.__repo?.openDialog(null, { estate: true })"
                      class="link link-primary">Add a token</button></p>`;
    // How long a branch or a session ran: its start, where that says more than
    // its last activity, then the last activity.
    const lifespan = (start, last, title, when, more = '') => `
                    <span x-show="${when}" class="flex items-center gap-1 text-base shrink-0 tabular-nums"${more}
                          :data-title-tip="${title}">
                      <template x-if="${start}">
                        <span class="flex items-center gap-1 text-base-content/30">
                          <span x-text="${start}"></span>
                          <i class="ph ph-arrow-right text-xs opacity-70"></i>
                        </span>
                      </template>
                      <span class="text-base-content/50" x-text="window.GH.agoShort(${last})"></span>
                    </span>`;
    // What a tending pass found about a row, a line per open finding, each
    // opening it in the Tending view.
    const findingLines = (list) => `
                  <template x-for="f in ${list}" :key="f.id">
                    <button @click.stop="openFinding(f)" data-part="links"
                            class="cursor-pointer flex items-start gap-1.5 mt-1 text-base text-left text-base-content/80 hover:text-primary">
                      <i class="ph ph-plant text-base mt-0.5 shrink-0 text-primary"></i>
                      <span x-text="f.title"></span></button>
                  </template>`;


    // The next page of a long list: how many are drawn, how many there are.
    const moreButton = (shown, total, act, when = '') => `
              <button x-show="${when}${shown} < ${total}" type="button" @click="${act}"
                      class="self-start btn btn-ghost btn-sm gap-1.5 text-base text-base-content/60">
                <i class="ph ph-caret-down"></i>
                <span x-text="'Show ' + Math.min(LIST_PAGE, ${total} - ${shown}) + ' more · ' + ${shown} + ' of ' + ${total}"></span></button>`;

    // A cache that could not be read, which is not an empty one: the pane's
    // empty state gives way to this, which stands until a read succeeds.
    const readFailure = (key, what) => `
            <div x-show="authed && ${key}ReadError" x-cloak role="alert"
                 class="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-4 mb-3">
              <i class="ph ph-warning-circle text-lg text-warning shrink-0 mt-0.5"></i>
              <p class="text-base min-w-0 break-words" x-text="cacheFailure('${key}', '${what}')"></p>
            </div>`;
    // ── The crawl in flight: a line beside the pane's pill, a bar over its
    // list ──────────────────────────────────────────────────────────────────
    // Both read the shell's progress channel, a slot per cache key, so the two
    // crawls that report here (activity and sessions) draw one piece of markup
    // rather than one each, and the State view's rows draw the same slots. The
    // verb and the unit ride in the slot, since only the crawl knows whether it
    // is on the quick pass or the scan, or counting repos rather than session
    // records. A crawl started from State fills the slot the same way, which is
    // what makes a press over there report over here.
    const crawlLine = (key, busy) => `
      <span x-show="${busy}" class="hidden sm:inline text-base text-base-content/60"
            x-text="crawlLabel('${key}')"></span>`;

    // A styled div, not <progress>: a progress element with no value (or a
    // value some Alpine/daisyUI pairing drops) falls back to the INDETERMINATE
    // sweep, which is exactly the churn this replaces, and it does it at 0 of N,
    // the moment the reading matters most. An explicit width cannot fall back.
    const crawlBar = (key, busy) => `
      <div x-show="${busy}" class="mb-3">
        <div class="h-1 w-full rounded-full bg-base-300 overflow-hidden" role="progressbar"
             :aria-valuenow="crawlPct('${key}')" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full bg-primary rounded-full transition-[width] duration-300"
               :style="'width:' + crawlPct('${key}') + '%'"></div>
        </div>
        <!-- Narrow screens: the pill row's slot is hidden below sm, so the bar
             carries its own caption. -->
        <div class="sm:hidden mt-1 text-sm text-base-content/50 truncate"
             x-text="crawlLabel('${key}') + (crawlActive('${key}') ? ' · ' + crawlActive('${key}') : '')"></div>
      </div>`;

    const own = {
      description: 'All-repo estate: the membership, activity and notes the estate views share, the Stage\'s bench, and the Activity panes (Branches, Sessions and the rest); the Repos, Lists and Chats views mount their own components',

      template: `
        <div :class="(tab==='lists' || paneFill) && 'flex-1 min-h-0 flex flex-col'">
          <!-- The Repos grid (lib/alpineComponents/repos-view.js) left this
               template on 2026-12-16 for the Map's Estate › Repos subview,
               which reads this component through Alpine.store('estate'). -->

          <!-- ── Stage view ─────────────────────────────────────────────
               The bench, and nothing else. It had a second sub-view, Saved,
               which listed the registry's .surface files and could load one
               back onto the bench. That went on 2026-08-27 with the bench's
               own Save-as-surface, because a surface is not a saved stage: the
               envelope carries several profiles and the one page that reads a
               surface today is pages/branch.html, through branch-review/1.
               docs/envelopes/surface.md holds the format.

               Mounted on first visit and then kept: x-if rather than a bare
               x-data so the stager does not boot, and rebuild a seeded bundle,
               while the Repos grid is what is showing. Same lazy-mount idiom
               as the estate. -->
          <div x-show="tab==='stage'">
            <template x-if="stageSeen">
              <div x-data="stager()"></div>
            </template>
          </div>

          <!-- ── Activity pill row ─────────────────────────────────────────
               Branches / Sessions are the two readings of one fact: what the
               estate is working on, and the work that made it. A branch is
               the artifact and a session is the act, they cross-reference
               each other, and neither is complete alone. This segmented pill
               (the shared internal-tab style) switches between them, each
               carrying its live count. Switching routes through the shell's
               go* methods, so the URL keeps stamping the specific sub-view.

               One tab at full width, at every size. -->
          <div x-show="isActivityTab" data-activity-tabs class="flex items-center gap-1 mb-4">
          <div x-effect="tab; requestAnimationFrame(() => $el.querySelector('[role=tab][aria-selected=true]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))"
               class="flex min-w-0 items-center gap-2 -mx-1 px-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <!-- No STANDING counts on these pills. The Branches badge read
                 openBranches.length, which is the SCOPED list, so it moved with
                 the scope chip and reported "98" for Recent while the estate
                 held 222 branches. A number in a tab is read as that tab's
                 total, and that one never was. A count appears only while the
                 Activity query stands, and then it is the one number a tab can
                 honestly carry: how many of this pane's rows match, at any
                 scope. It is what tells a reader which pane holds the thing
                 before they tap through. -->
            <!-- ONE LINE, SCROLLING SIDEWAYS (html-style rule 4), since
                 2026-11-18. Every tab draws its icon and its name at every
                 width (owner, 2026-12-24: they "don't compress to icons as
                 they do now, keep their names"). A set wider than the line
                 scrolls, and the row's x-effect scrolls the open tab into
                 view. -->
            <!-- data-slot names the unit slot an element fills (data/ui-units/
                 codebook.md, "Slots"): this row is the Tabs of every Activity
                 pane, and the query box beside it their Search box. -->
            <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs">
              ${PANES.filter(p => !p.apart).map(paneTab).join('')}
            </div>
            <!-- ── The Activity query ──────────────────────────────────────
                 ONE BOX FOR EVERY PANE, in this row rather than inside any one
                 pane. Sessions and Chats each carried a box of their own until
                 2026-09-24 and Branches and Writes carried none, so a branch
                 name typed on Sessions found the sessions that left it and
                 never the branch. The four panes describe one body of work
                 seen four ways, and a word a reader remembers belongs to that
                 body, not to whichever pane happened to be open. It stays put
                 across a tab switch, each pane applies it to its own rows, and
                 each pill counts what it matched. Each pane's deeper pass
                 (every stored reply, every archive month) stays in that pane.

                 THE TIME SCOPE STAYS WHERE THE READER LEFT IT. A query narrows
                 inside the lit window, and the chips recount under it, so
                 "Day 2 · Week 5 · All 14" says where the rest of the matches
                 are and one tap reaches them. The pill counts are at every
                 scope, which is what tells a reader there is more before they
                 look.

                 OPENED FROM THE HEADER SINCE 2026-10-21. It shipped on a line of
                 its own above the pills, then sat in this row between the pills
                 and State, which on a phone cost a second line. The box stays
                 here as the target of the header's find pill, hidden by the
                 pane's data-find-hoist class, and the header's magnifier opens
                 it as a bar over the view, the same on every view with a
                 filter. With it gone from between them, the set-apart group
                 sits beside the pane pills. -->
            <div class="contents">
              <!-- The box shows on every Activity pane but narrows only some,
                   so on the others it is a Search box only in appearance: the
                   slot is bound off there (data/ui-units/codebook.md, "Slots"),
                   which is also what keeps the find pill off them. -->
              <label class="input input-sm px-2 flex items-center gap-1.5 grow basis-0 min-w-0 max-w-md" :data-slot="!!activityNoun && 'frame:search'">
                <i class="ph ph-magnifying-glass text-base-content/40"></i>
                <input type="search" x-model.debounce.150ms="activityQuery" data-find-input
                       :placeholder="activityPlaceholder"
                       :data-find-count="tab === 'sessions' && sessionSearchPending ? '' : (activityCounts?.[tab] ?? '')"
                       :data-find-busy="tab === 'sessions' && sessionSearchPending"
                       :data-find-noun="activityNoun" :data-find-also="activityAlso"
                       :data-find-submit="tab === 'sessions' ? 'openSessionResults' : ''"
                       class="grow min-w-0 text-base"
                       aria-label="Search activity">
              </label>
              <!-- The set-apart group: readings taken across the work rather
                   than lists of it, which the query does not reach. State sat
                   here until 2026-12-24 and is now a tab of This browser. -->
              <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs" data-at="activity-apart">
                ${PANES.filter(p => p.apart).map(paneTab).join('')}
              </div>
            </div>
          </div>
          </div>

          <!-- ── Activity composite ────────────────────────────────────────
               One container for the pair: the pill row above picks which pane
               is visible ('hidden' class per inactive pane) and the visible one
               takes the full content column, at every width. -->
          <div x-show="isActivityTab" x-ref="panes"
               class="flex flex-col" :class="paneFill && 'flex-1 min-h-0'">

          <!-- ── Sessions view (Activity sub-tab) ──────────────────────────
               Every recorded Claude Code session, newest first, read off the
               registry's sessions cache. A session is the ACT and a branch is
               the artifact, so this pane answers what Branches cannot: what a
               stretch of work was about, how long it ran, what it fought, and
               which files it actually opened.

               Records are captured by the Stop hook while a session runs and
               published to the private registry; the cache folds each into a
               ~350-byte row so this list costs one file read, and the full
               record is fetched only when a row is opened. Source and limits:
               web-tools-private/sessions/README.md.

               Sessions, Branches and Writes are each mounted on the first
               visit and kept (openedPanes), as the panes below them are:
               each draws a list off caches the other views load too. -->
          <template x-if="openedPanes.sessions">
          <div class="flex-1 min-w-0" :class="tab==='sessions' ? (sessionsFill ? 'min-h-0 flex flex-col' : '') : 'hidden'"
               :style="'--scope-gutter:' + scopeGutter + 'px'"
               x-effect="tab === 'sessions' && authed && loadRouteJoin()">
            ${partPane('sessions', "tab === 'sessions'")}
          </div>
          </template>

          <!-- ── Branches view (Activity sub-tab) ─────────────────────────
               The estate's live branches in one cross-repo list: every branch
               with recent work ahead of its default, or the head of an open PR,
               freshest first. Repo chips narrow it to one repo. Each row
               highlights by PR state (ready / draft / no-PR), states its
               lifespan (first commit → latest), and carries a caption-style
               link cluster: browse the branch here, the guide PR, the Claude
               Code session that authored it, and a GitHub menu for everything
               that lives over there. Read off the activity cache, no per-visit
               fanout. -->
          <!-- The route chips on each row need the manifest and the open PRs'
               file lists, not the per-file dating, so this warms the shared
               HALF of the Routes read (about six calls, against thirty for the
               whole). Failure is silent here on purpose: a missing chip strip
               costs a row nothing, while the pane it decorates is the estate's
               main list and must not carry another pane's error banner. -->
          <template x-if="openedPanes.branches">
          <div class="flex-1 min-w-0" :class="tab==='branches' ? '' : 'hidden'"
               x-effect="tab === 'branches' && authed && loadRouteJoin()">
            ${partPane('branches', "tab === 'branches'")}
          </div>
          </template>
          <!-- The panes that are components of their own, each mounted on its
               first visit and kept, so returning reads nothing again. -->
          ${PANES.filter(p => p.mount).map(paneMount).join('')}

          <!-- ── Writes ────────────────────────────────────────────────────
               The one pane that reads the commit stream
               for WHO WROTE IT rather than what changed. Branches, Sessions
               and Chats all ask "who was working"; the unit there is a piece
               of work and every answer is development. This asks a question
               those cannot: how much of what lands in these repos is
               development at all.

               It exists because the answer surprised us. Three writers share
               one GitHub identity (the app, the phone through Log-Repo, and a
               merge), so the author name settles almost nothing and a reader of
               the log cannot tell a session's work from the app refreshing a
               cache on a tab-arrival kick. The classifier is
               kits/write-kinds.js, which reads the subject conventions this
               estate writes on purpose.

               ONE ACCENT, and it marks the split rather than the category:
               primary means application state, the app or the phone using a
               repo as its store. Kinds inside each half are told apart by icon
               and label, because seven colours would mean none of them did. -->
          <template x-if="openedPanes.writes">
          <div class="flex-1 min-w-0" data-pane="writes" :class="tab==='writes' ? '' : 'hidden'">
            ${partPane('writes', "tab === 'writes'")}
          </div>
          </template>

          </div>

          <!-- ── Lists view ────────────────────────────────────────────────
               Its own component since 2026-12-10 (lib/alpineComponents/
               lists-view.js), mounted on the first visit and kept, as the
               Inquiries pane is. -->
          <div :class="tab==='lists' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'">
            <template x-if="listsSeen">
              <div x-data="listsView()" class="flex-1 min-h-0 flex flex-col"></div>
            </template>
          </div>

          ${seat('branchMenu')}

          ${seat('geminiTip')}

          ${seat('branchTip')}

          ${seat('rowCard')}

        </div>`,

      loading: true,
      authed: false,
      entries: [],     // [{repo, icon, note, group, order, meta, err, hasLanding, child}]
      adoptRows: {},   // repo -> the portable-align row, read from the config cache
      configsReadError: '',    // why the last read of state/configs.json failed, or ''
      // Activity: the registry's derived cache (state/activity.json,
      // lib/kits/repo-activity-cache.js), which gives the Repos cards their
      // freshness rollups and the Branches view its cross-repo list.
      activity: {},           // { "owner/repo": <cache entry> }
      activityLoading: false,
      activityReadError: '',   // why the last read of state/activity.json failed, or ''
      stagingBranch: '',      // "repo branch" key being staged (a compare is in flight)

      // Sessions: the registry's derived sessions cache (state/sessions.json,
      // lib/kits/repo-sessions-cache.js), one file read like the activity cache. The
      // rows are summaries; opening one fetches that session's full record from
      // the store on demand, since a record runs to half a megabyte and 40 of
      // them do not belong in a view.
      sessionRows_: [],
      // What the Compactions pane (lib/alpineComponents/compactions.js) takes
      // from here: the shell's address for its open summary, and each
      // session's title, or its opening ask, from the sessions index this
      // component already holds. Nothing is read for it: a session the index
      // does not hold yet shows its short id until the index lands. Built in
      // init over a captured self (html-style mechanics, x-data scope).
      compactionsCfg: null,
      compactionsConfig(){
        const self = this;
        let memo = null, by = null;
        const rowOf = (short) => {
          const rows = self.sessionRows_;
          if (memo !== rows) { memo = rows; by = new Map((rows || []).map(r => [r.id, r])); }
          return by.get(short);
        };
        return {
          item: () => window.__app?.compactionsItem || '',
          setItem: (id) => window.__app?.setCompactionsItem?.(id),
          labels: () => rowsRev(self.sessionRows_),
          label: (short) => {
            const r = rowOf(short);
            return r ? (r.title || r.topicTitle || self.sessionAsk(r) || '') : '';
          },
          sessionHref: (short) => '?view=sessions&item=' + encodeURIComponent(short),
          openSession: (short, e) => {
            const r = rowOf(short);
            if (!r || e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            self.openSession(r);
          },
        };
      },
      // What the Token usage pane (lib/alpineComponents/token-usage.js) takes from here:
      // each session's title, through the Compactions pane's own lookup, the
      // addresses its rows open, and whether it is the pane on screen, which
      // is when it reads the store again. Built in init, after compactionsCfg.
      tokenUsageCfg: null,
      tokenUsageConfig(){
        const names = this.compactionsCfg;
        return {
          label: (short) => names.label(short),
          sessionHref: (short) => names.sessionHref(short),
          compactionHref: (name) => '?view=sessions&tab=compactions&item=' + encodeURIComponent(name),
          openCompaction: (name) => window.__app?.goCompactions?.({ item: name }),
          shown: () => window.__app?.view === 'token-usage',
        };
      },
      // What the Repos tab (lib/alpineComponents/session-repos.js) takes from
      // here: the rows, every repo mark as this view draws it, and the repo the
      // shell's address names (`item`, `setItem`). `key` changes when the rows
      // are replaced or a mark's file or manifest lands, which is when the tab
      // refolds and redraws. Built in init.
      sessionReposCfg: null,
      sessionReposConfig(){
        const self = this;
        return {
          rows: () => self.sessionLaunched ? self.allSessionRows.filter(r => self.passesLaunched(r)) : self.allSessionRows,
          state: () => self.sessionsLoading ? 'reading' : self.sessionsReadError && !self.sessionRows_.length ? 'failed' : 'read',
          key: () => [rowsRev(self.sessionRows_), Object.keys(self.markSvgs).length, (self.entries || []).length,
                      (window.__app?.estateRepos || []).length, self.sessionLaunched].join(':'),
          mark: (repo, o) => self.repoMarkHtml(repo, o),
          item: () => window.__app?.sessionReposItem || '',
          setItem: (id, o) => window.__app?.setSessionReposItem?.(id, o),
          // A day's sessions, as the Cards list narrowed to them.
          openSessions: (ids) => { window.__app?.setSessionList?.(ids.join(',')); self.sessionRepoFilter = ''; self.sessionStateFilter = ''; self.sessionScope = 'list'; self.setSessionTab('list'); },
        };
      },
      // The titles export's own date USED TO BE HELD HERE, as a second age
      // beside this one: the crawl can be minutes old while the titles it
      // carries are a week old. That reading is real and it is not this pane's.
      // It was shown as a line, which read "0 of N named" on the default Day
      // scope and looked like a broken join (removed 2026-08-27, PR #532), and
      // then as a date inside one row's tooltip, where it was a freshness claim
      // no phone reader could reach. It is a fact about the whole title column,
      // so it belongs with the other things the estate derives and cannot
      // refresh: the State view's Session titles row, one tap away on the
      // pill this pane already carries.
      sessionsLoading: false,
      sessionsReadError: '',   // why the last read of state/sessions.json failed, or ''
      sessionAttention: [],
      sessionScope: 'day',
      timeMenu: false,      // the time-scope menu beside the timeline
      sessionRepoFilter: '',
      sessionStateFilter: '',
      // The launched filter: '' shows every session, 'only' the sessions
      // another Claude session started (a row's `launched`), 'hide' leaves
      // them out. It narrows the rows every tab is drawn from (shownSessionRows,
      // filterSessionNodes, and the Repos and Counts inputs), and the address
      // keeps it as `alaunched`.
      sessionLaunched: '',
      // The follow-up's rollup (web-tools-private state/session-topics.json),
      // kept so a crawl that lands new rows can re-join it. Null until read,
      // and null for good where the registry has none.
      sessionTopicsDoc: null, _topicsSha: '',
      _topicSizeMode: '',
      // ── The Activity query: one box, read by every pane ──────────────────
      // Query and session filters replace the current address so refresh and
      // Back recover the collection without adding history per keystroke.
      //
      // IT DOES NOT MOVE THE TIME SCOPE. The first build lifted Day, Week and
      // Month to All on the first keystroke, on the reading that a lookup
      // should not stop at 24 hours. The owner reversed that on 2026-09-24:
      // the lit window gives a quick first answer, and the pill counts and the
      // chip counts under the query already say how much more there is and
      // where it sits, so widening is one tap the reader chooses. The lift was
      // also what put a reader on an unpaged All, which froze the page.
      activityQuery: '',
      // Any query also searches the captured prompts and replies; with none
      // set, the pane reads its rows as before. discussionReach exists so a
      // test can hold the row-text-only path; nothing on the page turns it off.
      discussionReach: true,
      get sessionDiscussion(){ return this.discussionReach && !!this.activityQuery.trim(); },
      discussionBusy: false,
      discussionError: '',
      discussionQuery: '',
      discussionHits: [],
      discussionRows_: [],
      discussionSearched: 0,
      discussionRevision: 0,
      // ── The long lists, drawn a page at a time ──────────────────────────
      // How many session nodes, branch rows and commits are drawn. Every narrowing
      // resets them (see the watcher in init), so a new question starts at the
      // top of its answer. Only what is DRAWN is paged: every count, chip,
      // rail and swipe deck still reads the whole list. Unpaged, All drew all
      // 889 sessions, about 98,000 elements, and froze the page.
      LIST_PAGE: 60,
      sessionShowN: 60,
      branchShowN: FIRST_ROWS,
      writeShowN: FIRST_ROWS,
      // ── The open row ──────────────────────────────────────────────────────
      // A deck docked beside its list makes the pair a list and detail, and
      // that pattern's promise (data/ui-units/codebook.md, "The selected
      // item") is that the list marks the item the detail shows. The mark is
      // aria-current, since neither list is a listbox. It is set whenever a
      // deck is open and seen only where the deck is docked: a deck that fills
      // the pane covers the list.
      //
      // DRAWN IN THE ROW'S OWN COLOUR. A row says its state with a rail down
      // its left edge and a tint, so the open row carries that rail the whole
      // way round and lifts on a shadow. A primary ring read as a second
      // vocabulary laid over the first: blue round a violet row. The border
      // colour class already applies to every side, so widening the other
      // three needs no colour of its own, and the negative margin and the
      // narrower padding give back the two pixels, so nothing in the list
      // moves when the mark does.
      OPEN_ROW: ' border-y-2 border-r-2 -my-0.5 pr-2.5 shadow-md',
      SHUT_ROW: ' pr-3',
      branchIsOpen(row){
        const d = this.detailRow;
        return !!d && !!row && d.repo === row.repo && d.name === row.name;
      },
      // UP AND DOWN STEP THE DOCKED DECK, as left and right do: beside a list,
      // the list's own axis is the one a reader reaches for. Only when the deck
      // on top is one these lists opened (a deck a session slide stacks on its
      // own is not stepped by the list behind it), and not while the keys
      // belong to something else: a field, a listbox or menu, or the deck
      // itself, whose slide scrolls on them.
      listenRowKeys(){
        if (rowKeysOn) return;
        rowKeysOn = true;
        document.addEventListener('keydown', (e) => {
          const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
          if (!d || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          if (document.documentElement.dataset.deckPane !== 'dock') return;
          const h = window.swipeDeck?.top?.();
          if (!h || !ROW_DECKS.has(h)) return;
          if (!document.querySelector('[data-part="item"][aria-current="true"]')) return;
          const t = e.target;
          if (h.el?.contains(t)
              || t?.closest?.('input, textarea, select, [contenteditable], [role="listbox"], [role="menu"]')) return;
          e.preventDefault();
          h.deck.go(h.deck.active() + d);
        });
      },
      growRows(n){
        requestAnimationFrame(() => setTimeout(() => {
          if (this[n] >= this.LIST_PAGE) return;
          this[n] += FIRST_ROWS;
          this.growRows(n);
        }));
      },
      // What each pill shows while a query stands: how many of that pane's
      // rows match at ANY scope, so the number does not move with a chip.
      // Null with no query, which is what hides the counts. Sessions counts
      // tree nodes, stubs included, since a stub is what a branch name alone
      // finds; Chats counts the loaded months, the only rows the pane holds.
      // The box's placeholder names what the query reaches on the open pane,
      // in the form every hoisted box uses, "<rows> by <fields>": the fields a
      // reader remembers from each pane's matcher (searchSegs in
      // kits/repo-sessions-cache.js, branchMatches, queriedWriteRows,
      // chatArchive.matches), so a word is typed knowing what it is matched
      // against. Short enough for the header's find pill at 375px; the
      // magnifier's tip carries the full lists.
      get activityPlaceholder(){
        return paneOf(this.tab)?.hint || 'Search activity';
      },
      // The find pill's count names the open pane's rows, and its Also row
      // the other panes' matches for the same query: a word typed on
      // Sessions may be a branch name, and the bar says where else it
      // landed and opens that pane in a tap. The counts are activityCounts',
      // at every scope, as the pills carry them.
      get activityNoun(){
        return paneOf(this.tab)?.noun || '';
      },
      get activityAlso(){
        const c = this.activityCounts;
        if (!c) return '[]';
        return JSON.stringify(PANES.filter(p => p.noun && p.key !== this.tab)
          .map(({ key, noun }) => ({ n: c[key], noun, go: 'showQueryIn', arg: key })));
      },
      get activityCounts(){
        if (!this.activityQuery.trim()) return null;
        const hidden = this.hiddenSessionRepos();
        return {
          sessions: this.sessionTree.nodes.filter(n => this.nodeMatchesQuery(n) && !this.sessionTouchesHidden(n.row, hidden)).length,
          branches: this.queriedBranchRows.length,
          writes: this.queriedWriteRows.length,
          chats: this.chatsAttached && chatsPane ? chatsPane.queriedChatRows.length : 0,
        };
      },
      openSessionId: '',
      sessionDetail: null,
      sessionDetailLoading: false,
      sessionDetailErr: '',

      // The notes store (kits/notes.js), for the findings Repos, Branches and
      // Sessions show beside their subjects. The Lists view reads its own copy.
      noteItems: [],
      noteLoading: false,
      notesRead: false,
      noteErr: '',

      // The registry clients, one per branch, and the repo+token they were
      // built for; see regGH().
      _regGH: null,
      _regKey: '',
      destroy(){
        discussionSeq++;
        if (Alpine.store('estate')?.scope === this) Alpine.store('estate').scope = null;
        window.removeEventListener('notes:changed', this.onNotes);
        document.removeEventListener('web-tools:session-search-seed', this.onSessionSearchSeed);
      },
      init(){
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('sessions', { model: /* view-model */ {
          default: 'list',
          tabs: [
            { tab: 'list', label: 'Cards',
              shape: 'collection', row: 'One session, with its branches nested beneath it.',
              key: 'the session record id (day and short id name its file); the claude.ai session URL for a session with no record',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'session URL in the branch\'s commit trailer, else short repository name and branch name', note: 'the nested branches with their pull requests; it also supplies the rows that have no session record and the Unattributed branches list' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: Gemini title, topics, summary, agenda and topic status' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'claude.ai session id for standing sessions; repository name for marks and the hidden list', note: 'supplies the standing sessions\' rows, one per declared session even with no record, and their program; also each repository\'s mark, and the repositories hidden from the estate' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'the session record\'s file path', note: 'open tending findings that name the record' },
                { source: 'mehrlander/web-tools-private:sessions/usage/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'session day and record id', note: 'standing sessions only: context size now and compactions' },
                { source: 'mehrlander/web-tools-private:sessions/workthreads/current.json', kind: 'file', role: 'joined', on: 'short session id, by a shared prefix of at least eight characters', note: 'read at the background branch, standing sessions only: the workthreads each took part in' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn for a repository whose config names none; lib/favicon.svg for web-tools itself' },
                { source: 'mehrlander/web-tools-private:{icon file named in the program declaration}', kind: 'file', role: 'joined', on: 'program name', note: 'a standing program session\'s icon' },
                { source: 'GET /repos/mehrlander/web-tools/contents/skills/default?ref={commit}', kind: 'endpoint', role: 'joined', on: 'the web-tools commit the session loaded its default skills at', cache: 'localStorage:wt:defaultFilesAt:4', note: 'the mark saying those files have changed on main since; sessions active in the last week' },
                { source: 'GET /repos/mehrlander/web-tools/contents/skills/documentation/SKILL.md?ref={commit}', kind: 'endpoint', role: 'joined', on: 'the web-tools commit the session loaded its default skills at', cache: 'localStorage:wt:defaultFilesAt:4', note: 'one more file for the same mark' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion: which sessions match, plus id-and-date rows for matches the sessions file has dropped' },
                { source: 'GET /repos/mehrlander/session-histories/git/trees/main?recursive=1', kind: 'endpoint', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion and a match is not in the sessions file: the id and date of an archived session' },
              ],
            },
            { tab: 'table', label: 'Table',
              shape: 'collection', row: 'One session; at the Pairs grain, one session and repository.',
              key: 'the session record id, or the claude.ai session URL with no record; at the Pairs grain, record id, repository and branch',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'session URL in the branch\'s commit trailer, else short repository name and branch name', note: 'the branch count, each branch\'s landed state and each repository mark\'s pull request state; it also supplies the rows with no session record' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: the title where the record has none, and the topic filter' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name; claude.ai session id for standing sessions', note: 'repository marks and the hidden list, and which standing sessions to leave out' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn for a repository whose config names none; lib/favicon.svg for web-tools itself' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion: which sessions match, plus id-and-date rows for matches the sessions file has dropped' },
                { source: 'GET /repos/mehrlander/session-histories/git/trees/main?recursive=1', kind: 'endpoint', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion and a match is not in the sessions file: the id and date of an archived session' },
              ],
            },
            { tab: 'repos', label: 'Repos',
              shape: 'collection', row: 'One repository that recorded sessions worked in.',
              key: 'the repository name without its owner; * for all repositories',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'grouped by the repositories each session row names' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark each repository declares' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn for a repository whose config names none; lib/favicon.svg for web-tools itself' },
              ],
            },
            { tab: 'counts', label: 'Counts',
              shape: 'summary', row: 'One bar of a count of sessions or branches.',
              key: 'the histogram and its bin: a branch count, a session count or a closing state',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'branches per session and closing states' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'sessions per branch, a separate histogram' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name', note: 'closing states only: leaves out sessions that touched a repository hidden from the estate' },
              ],
            },
            { tab: 'gemini', label: 'Gemini',
              shape: 'mixed', row: 'One session\'s newest Gemini topic summary; By area, one area; By topic, one topic of one session, or in its other lists one thread of topics, one recurring topic name or one inquiry.',
              key: 'the short session id; the area name By area; By topic, the session record id and topic, or in its other lists the thread\'s first such pair, the lowercased topic name or the inquiry id',
              sources: [
                { source: 'GET /repos/mehrlander/web-tools-private/commits?sha=background&path=sessions/topics', kind: 'endpoint', role: 'base', note: 'Latest: the newest summaries, named in the commit subjects' },
                { source: 'GET /repos/mehrlander/web-tools-private/commits/{sha}', kind: 'endpoint', role: 'base', note: 'Latest: the summaries a commit subject leaves out as "+N more", for up to three such commits' },
                { source: 'mehrlander/web-tools-private:sessions/topics/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'the file name in the commit', note: 'Latest, read at the background branch: title, turn headlines and what waits on the owner' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'By area and By topic: the sessions whose topics are grouped' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'By area and By topic, read at the background branch: the topics, areas, pull requests and inquiries each row is made from' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'By area and By topic, read only while the filter searches discussion: which sessions match' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name', note: 'By area and By topic: leaves out sessions that touched a repository hidden from the estate' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'session URL in the branch\'s commit trailer, else short repository name and branch name', note: 'By area and By topic, read against a typed filter: a session also matches by its branches\' names' },
              ],
            },
            { tab: 'compactions', label: 'Compactions',
              shape: 'collection', row: 'One session whose context was compacted.',
              key: 'the session\'s record name, <day>-<short id>; a card\'s is that plus the compaction\'s UTC time',
              sources: [
                { source: 'mehrlander/web-tools-private:sessions/compactions/{yyyy}/{mm}/', kind: 'file', role: 'base', note: 'a folder listing: the file names give the session and the time' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'short session id', note: 'the session\'s title or opening ask' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: the title where the session record has none' },
                { source: 'mehrlander/web-tools-private:sessions/compactions/{yyyy}/{mm}/{day}-{id}-{time}.json', kind: 'file', role: 'joined', on: 'the summary\'s file name', note: 'the summary itself, read for the card in view and those beside it' },
                { source: 'mehrlander/web-tools-private:sessions/usage/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'the session\'s record name', note: 'the card\'s usage chart, and the session\'s opening ask where it has no title' },
              ],
            },
            { tab: 'local', label: 'Local',
              shape: 'collection', row: 'One Codex or Gemini conversation the Lenovo companion captured.',
              key: 'the conversation id in the observation file',
              sources: [
                { source: 'mehrlander/web-tools-private:state/local-work.json', kind: 'file', role: 'base', note: 'read at the background branch; its sessions list' },
              ],
            },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('branches', { model: /* view-model */ {
          shape: 'collection', row: 'One branch of one estate repository, other than its default branch.',
          key: 'repository and branch name',
          sources: [
            { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'rows are each repo\'s scan.branches, plus openPRs whose head the scan did not reach; branchPRs joins inside the same file by head branch' },
            { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'claude.ai session id (row.agent against the branch\'s session URLs); for the Unrecorded scope, else short repository name and branch name', note: 'names and dates the sessions in a branch\'s session menu, and decides which branches the Unrecorded scope shows' },
            { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session id, onto the session rows', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'a session\'s Gemini title where the record has none; read on the registry\'s background branch, not main' },
            { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'repository and branch name, or pull request number', note: 'open findings under a row' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository', note: 'the repository mark, and how the row\'s page links are built' },
            { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
            { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn for a repository whose config names none; lib/favicon.svg for web-tools itself' },
            { source: 'mehrlander/web-tools:docs/assistant-branches.csv', kind: 'file', role: 'joined', on: 'repository and branch name, or branch name alone', note: 'declared authorship, which sets the assistant mark' },
            { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'joined', on: 'file path, through the branch\'s changed files', note: 'route chips, on web-tools branches only' },
            { source: 'GET /repos/{owner}/{repo}/pulls?state=open', kind: 'endpoint', role: 'joined', on: 'repository and branch name', note: 'for the route chips; read for mehrlander/web-tools only' },
            { source: 'GET /repos/{owner}/{repo}/pulls/{number}/files', kind: 'endpoint', role: 'joined', on: 'pull request number and head sha', cache: 'localStorage:wt:prFiles:mehrlander/web-tools', note: 'for the route chips' },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('writes', { model: /* view-model */ {
          shape: 'collection', row: 'One commit in an estate repository, with the kind of writer that made it.',
          key: 'repository and commit sha',
          sources: [
            { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'each repository\'s recent commits' },
            { source: 'GET /repos/{owner}/{repo}/commits?per_page=100', kind: 'endpoint', role: 'base', note: 'only after Read 100 per repo is pressed: a hundred commits for each repository in the activity cache, merged with the cached ones' },
          ],
        } /* /view-model */ });
        // The Map's Estate › Repos subview (repos-view.js) is not inside this
        // component, so it reads the membership list, the activity cache and
        // the rest through this store. Registered here, when the estate
        // mounts, rather than at alpine:init or in gh-boot.js's BOOT list, so
        // no page that never mounts the estate holds it (inquiry
        // estate-split-qo2am1, questions 1 and 2). Registered empty and then
        // assigned: Alpine walks a store's initial value for interceptors,
        // which would walk the whole estate.
        if (!Alpine.store('estate')) Alpine.store('estate', { scope: null });
        Alpine.store('estate').scope = this;
        this.applySessionSearchSeed(window.__app?.sessionSearchSeed);
        this.compactionsCfg = this.compactionsConfig();
        this.tokenUsageCfg = this.tokenUsageConfig();
        this.sessionReposCfg = this.sessionReposConfig();
        // Back and Forward restore the shell's tab and grain from the
        // address; the pane follows them.
        this.$watch(() => window.__app?.sessionTab, (l) => {
          const v = SESSION_TABS.includes(l) ? l : 'list';
          if (v !== this.sessionTab) this.sessionTab = v;
        });
        this.$watch(() => window.__app?.sessionOrder, (o) => {
          const v = GEMINI_ORDERS.includes(o) ? o : 'latest';
          if (v !== this.geminiOrder) this.geminiOrder = v;
        });
        this.$watch(() => window.__app?.branchesTab, (t) => {
          const v = t === 'table' ? 'table' : 'cards';
          if (v !== this.branchTab) this.branchTab = v;
        });
        this.$watch(() => window.__app?.sessionGrain, (g) => {
          const v = g === 'edge' ? 'edge' : 'session';
          if (v !== this.sessionGrain) this.sessionGrain = v;
        });
        window.mountTemplate(this);
        // The title-tip kit, for the shared-routes chip. Fire and forget: the kit is
        // delegated and watches for elements written later, so arriving after
        // the rows are drawn costs nothing.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        // notes:changed (kits/notes.js) keeps this copy current.
        this.onNotes = (e) => { if (e.detail?.repo === this.registry()) this.noteItems = e.detail.notes; };
        window.addEventListener('notes:changed', this.onNotes);
        viewJob(undefined, 'assistant marks', 'arrival', () => this.loadDeclaredAuthors());
        viewJob(undefined, 'repo configs', 'arrival', () => this.load());
        // The rail's right edge, anchored once here and re-anchored below on
        // the two events that mean the reader is looking again: the sessions
        // crawl landing, and a scope chip being tapped. See railNow.
        this.railNow = Date.now();
        // A new question starts at the top of its answer: any narrowing puts
        // the lists back to their first page.
        this.$watch(() => [this.activityQuery, this.sessionDiscussion, this.sessionScope, this.sessionRepoFilter,
                           this.sessionStateFilter, this.sessionLaunched, this.sessionTopic, this.branchScope,
                           this.openRepoFilter, this.openAssistantFilter, this.writeKind].join('|'),
                    () => { this.sessionShowN = this.branchShowN = this.writeShowN = this.LIST_PAGE; });
        // The first page is drawn a screenful at a time, once its pane has rows.
        this.$watch(() => this.tab === 'branches' && this.openRows.length > 0, (on) => on && this.growRows('branchShowN'));
        this.$watch(() => this.tab === 'writes' && this.writeList.length > 0, (on) => on && this.growRows('writeShowN'));
        this.$watch(() => [this.activityQuery, this.sessionDiscussion, this.sessionScope,
                           this.sessionRepoFilter, this.sessionStateFilter, this.sessionLaunched].join('|'),
                    () => this.stampSessionSearch());
        this.$watch(() => [this.activityQuery.trim(), this.sessionDiscussion, this.activeSessionScope, this.registry(),
                           window.__app?._authState].join('|'),
                    () => this.refreshSessionDiscussion());
        this.onSessionSearchSeed = e => this.applySessionSearchSeed(e.detail);
        document.addEventListener('web-tools:session-search-seed', this.onSessionSearchSeed);
        this.refreshSessionDiscussion();
        // The token that load ran with: the auth watcher below reloads only
        // when a token ARRIVED, since a stored one is all the read needs and
        // the flip to 'auth' used to run the whole pass a second time (the 7 MB
        // sessions file included) a second after the first.
        this._loadedToken = this.hasToken() ? window.TOKEN : '';
        // A `&detail=` opens at MOUNT, not after the branch list lands. The
        // list is behind the private registry and therefore behind a token, so
        // hanging the address off it made the link work only for a signed-in
        // viewer, and do nothing at all otherwise: the takeover it names reads
        // one branch, which needs no list. It opens as a list of one and
        // upgrades to the full sequence when the list arrives.
        this.$nextTick(() => this.openDetailFromUrl());
        // And the same for `&session=`, which needs no list either: the
        // brief reads ONE record and resolves its own path from the id, so a
        // link opens as a list of one and upgrades to the full sequence
        // when the sessions cache lands.
        this.$nextTick(() => this.openSessionFromUrl());
        // Auth resolves after boot; reload when it lands. Any config save (a
        // repo's own config, or the registry) can change membership or a card,
        // so reload broadly.
        this.$watch(() => window.__app && window.__app._authState, (s) => {
          if (s !== 'auth' || this._loadedToken === window.TOKEN) return;
          this._loadedToken = window.TOKEN;
          viewJob(undefined, 'repo configs', 'arrival', () => this.load());
        });
        // A hide toggle writes the registry's own config, which the cache will
        // agree with only after the next crawl. The shell announces the change
        // instead, and the grid re-filters from the config map it already
        // holds: one pass over an object, no reads.
        document.addEventListener('web-tools:hidden-changed', () => {
          if (!this.confMap_) return;
          this.applyMembership(this.confMap_);
          reposPane?.loadUnfiled(this.confMap_);
          reposPane?.enrichMeta();
        });
        // The shell's anchored panel opened (a Repos row, or an Open row's repo
        // chip), so put this view's branch panel away: two menus up at once is
        // never intended, and the pointer has clearly moved on.
        document.addEventListener('web-tools:repo-menu-open', () => {
          this.cancelBranchClose(); this.branchMenuAt = null;
        });
        // The sidebar's finder resolved a #PR or @branch hit. Same contract as
        // a &detail= deep link: switch to the Open list and open the takeover,
        // through the UNFILTERED lookup (branchRowFor) so a hit outside the
        // current scope still arrives carrying its row, and tolerating a row
        // the cache does not carry at all (a list of one), so a fresh push the
        // crawl has not seen still opens.
        document.addEventListener('web-tools:open-branch-detail', (e) => {
          const { repo, name } = e.detail || {};
          if (!repo || !name) return;
          window.__app?.goActivity?.();
          this.openBranchDetail(this.branchRowFor(repo, name) || { repo, name });
        });
        // The finder's session-search hit. Same shape as the branch event:
        // switch to the pane, open the record's reader. A row the cache knows
        // is preferred; {id, day} alone still resolves, since pathOf derives
        // the store path from exactly those two fields.
        document.addEventListener('web-tools:open-session', (e) => {
          const { id, day, find, replace, pane, at } = e.detail || {};
          if (!id) return;
          const shell = window.__app;
          const moved = !!replace || (!!shell?.view && shell.view !== 'sessions');
          shell?.goSessions?.();
          const row = (this.sessionRows_ || []).find(r => r.id === id) || { id, day };
          this._openCard = { find: String(find || '').trim(), ...(SESSION_PANES.includes(pane) ? { pane } : {}), ...(at ? { at } : {}) };
          this.openSessionDetail(row, undefined, { replace: moved });
        });
        document.addEventListener('web-tools:restore-session', (e) => this.restoreSession(e.detail || {}));
        // A routed address naming a branch or a deck (Back, a dropped link):
        // lift the once-per-load guards so the open reads the new address.
        // Back to the list closes the strip; Back or Forward to a branch the
        // strip holds moves it there.
        document.addEventListener('web-tools:restore-branches', () => this.$nextTick(() => {
          const spec = addressRecord('branches', 'detail');
          const set = !!new URLSearchParams(location.search).get('branches');
          if (this.detail && !set) {
            // A takeover closes itself on Back; the strip is closed here.
            if (!spec) { if (this.branchStrip) this.closeDetail(); return; }
            const i = this.detail.rows.findIndex(r => r.repo + '@' + r.name === spec);
            if (i >= 0) {
              if (i !== this.detail.i && this._strip && !this._deck) this._strip.pick(spec, 'restore');
              return;
            }
          }
          if (!spec && !set) return;
          this._deckFromUrl = this._detailFromUrl = false;
          this.openDetailFromUrl();
        }));
        // Latch each pane's mount on its first visit, the bench's among them.
        // A watcher rather than a test inside the `tab` getter: writing
        // reactive state from a getter runs during render and re-triggers the
        // effect that read it.
        const seen = (v) => {
          if (v === 'stage') this.stageSeen = true;
          else if (v in this.openedPanes) this.openedPanes[v] = true;
        };
        this.$watch('tab', seen);
        seen(this.tab);
        // Arriving at a tab reads what it needs and nothing it already has.
        this.$watch('tab', v => this.loadFor(v));
        // A strip belongs to the layout it was opened from: switching
        // between Cards and Table, or to another Sessions tab, closes it.
        this.$watch(() => this.branchTab, () => { if (this.branchStrip) this.closeDetail(); });
        this.$watch(() => this.sessionTab, () => { if (this.sessionStrip) this.closeSessionDetail(); });
      },

      // Latches on the first visit to the Stage and never clears; see the
      // mount site for why it is a latch rather than the live tab test.
      stageSeen: false,
      // The list panes this visit has opened, each drawn from then on.
      openedPanes: { sessions: false, branches: false, writes: false, chats: false },

      // ── Writes ────────────────────────────────────────────────────────
      // Which kind the list is filtered to ('' = all), the deeper read's own
      // rows, and its two status fields. The classifier is kits/write-kinds.js;
      // nothing here decides what a commit is.
      writeKind: '',
      writesDeep: [],

      // Every cached commit across the estate, newest first, each carrying its
      // repo and its kind. The activity cache already holds these for the
      // Branches pane, so the default reading costs no request at all.
      get writeRows(){
        const K = window.WriteKinds;
        if (!K) return [];
        return memo('writeRows', [Alpine.raw(this.activity), Alpine.raw(this.writesDeep), Math.floor(Date.now() / 60000)], () => this.buildWriteRows(K));
      },
      buildWriteRows(K){
        const repos = this.activity || {};
        const seen = new Set(), out = [];
        const take = (c, repo) => {
          const key = repo + c.sha;
          if (seen.has(key)) return;
          seen.add(key);
          out.push({
            ...c, repo,
            kind: K.classify(c),
            short: repo.split('/').pop(),
            msg: String(c.msg || '').split('\n')[0],
            when: window.GH.agoShort(c.date),
          });
        };
        // The deeper read first, so where it and the cache hold the same commit
        // the deduplication keeps one row rather than two.
        for (const r of this.writesDeep) take(r, r.repo);
        for (const [repo, e] of Object.entries(repos)) for (const c of e.recentCommits || []) take(c, repo);
        return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      },
      // The Activity query over the commit stream: the subject line, the
      // repo, the SHA, the author where the cache kept one, and the kind the
      // classifier gave it, AND across terms as everywhere else.
      get queriedWriteRows(){
        if (!this.activityQuery.trim()) return this.writeRows;
        const hit = window.hasWords(this.activityQuery);
        return this.writeRows.filter(r => hit(r.repo, r.sha, r.msg, r.author, r.kind?.label, r.kind?.key));
      },
      get writeList(){
        const rows = this.queriedWriteRows;
        return this.writeKind ? rows.filter(r => r.kind.key === this.writeKind) : rows;
      },

      // Which estate view is showing, from the shell (Stage | Lists |
      // Activity | Sessions). Activity's four keep their own keys, since the
      // pill still switches between four panes. Any other view, the Map
      // included, reads as 'repos', whose paneNeeds load the activity cache
      // and the notes that the Map's Estate › Repos grid draws from here.
      get tab(){
        const v = window.__app?.view;
        if (v === 'stage') return 'stage';
        if (v === 'lists') return 'lists';
        if (v === 'activity') return 'branches';
        return paneOf(v) ? v : 'repos';
      },
      // The panes that fill the view and scroll inside themselves.
      get paneFill(){ return !!paneOf(this.tab)?.fill || this.sessionsFill; },
      get isActivityTab(){ return !!paneOf(this.tab); },
      get listsSeen(){ return !!window.__app?.listsSeen; },
      get stagedCount(){ return (Alpine.store('browser')?.stage || []).length; },
      // Open a pane with every match of the query in view. The pill counts
      // (activityCounts) are at every scope and under no chip, so a pane
      // reached from a count, the find pill's Also row or an empty pane's
      // Show all, widens its own narrowing to match: scope to All, chips
      // off. Without it a tap on "14 branches" landed on Recent and said
      // nothing matched (owner, 2026-10-21).
      showQueryIn(pane){
        if (pane === 'sessions') { this.sessionScope = 'all'; this.sessionRepoFilter = ''; this.sessionStateFilter = ''; this.sessionLaunched = ''; this.sessionTopic = ''; }
        else if (pane === 'branches') { this.branchScope = 'all'; this.openRepoFilter = ''; this.openAssistantFilter = ''; }
        else if (pane === 'writes') this.writeKind = '';
        else if (pane === 'chats') chatsPane?.clearChatChips();
        if (pane !== this.tab) this.goSub(pane);
      },
      goSub(key){
        const s = window.__app, p = paneOf(key);
        if (s && p) s[p.go](...(p.args || []));
      },

      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      // One GH for the registry per branch and token, held for the life of the
      // component: gh-store records the sha a write returned on the instance,
      // and that is the only sha the next write can trust, since a read may
      // still be served the copy the write replaced. One instance per branch: the errands and the
      // daemon's topics are on `background` (kits/errands.js BRANCH), and
      // everything else here is on main.
      regGH(ref = 'main'){
        // Written as an escape: a literal NUL makes grep read this file as binary.
        const key = this.registry() + '\u0000' + (window.TOKEN || '');
        if (this._regKey !== key) {
          this._regKey = key;
          this._regGH = {};
        }
        if (!this._regGH[ref]) this._regGH[ref] = new window.GH({ token: window.TOKEN, repo: this.registry(), ref });
        return this._regGH[ref];
      },
      defaultRepo(){ return window.__app?.DEFAULT_REPO || 'mehrlander/web-tools'; },
      hasToken(){ return !!window.__app?.hasToken?.(); },

      // ── Membership ─────────────────────────────────────────────────────────
      // Which repos are on the estate and how each card reads comes from every
      // repo's own .web-tools.json, through the registry's config cache. With
      // no member in the cache (a cold start) the account is read live and the
      // cache is asked to rebuild.
      takeConfigs(cache){
        // The alignment grades ride the same entries.
        this.readAdoption(cache);
        this.applyMembership(this.confMap_ = Object.fromEntries(
          Object.entries(cache.repos || {}).map(([name, e]) => [name, e?.config || null])));
        if (this.members(this.confMap_).length) this.showCards();
      },
      // The cards are up, and the Repos pane reads their metadata and its
      // Unfiled rows. One not yet mounted does as it mounts (repos-view.js init).
      showCards(){
        this.loading = false;
        reposPane?.afterLoad(this.confMap_);
      },
      async liveScanConfigs(){
        const GH = window.GH, at = (r) => new GH({ token: window.TOKEN, repo: r.full_name, ref: r.default_branch || 'main' });
        const repos = await new GH({ token: window.TOKEN }).repos();
        const { got, unread } = await GH.readEach(repos, async (r) => {
          const file = await GH.found(at(r).get('.web-tools.json'));
          const c = file && JSON.parse(file.text);
          return c && typeof c === 'object' && !Array.isArray(c) ? [r.full_name, c] : null;
        }, { where: WHERE, what: 'config of', id: (r) => r.full_name });
        if (unread.length) this.configsReadError = unread.length + ' of ' + repos.length + ' repos, the first ' + unread[0].id + ': ' + unread[0].error;
        return Object.fromEntries(got);
      },

      async load(){
        this.authed = this.hasToken();
        if (!this.authed){
          // Public: the shell's public default card only, no activity (all
          // of it lives in the private registry). The Lists view clears its own.
          this.activity = {};
          this.sessionRows_ = []; this.sessionAttention = [];
          const def = this.defaultRepo();
          this.entries = [{ repo: def, icon: 'ph-toolbox', note: '', group: '', order: 0,
                            meta: null, err: false, hasLanding: false, child: null }];
          // Unfiled is an account question, so signed out there is no account to
          // ask about: the Repos pane empties it and reads the card's metadata.
          reposPane?.afterLoad(null);
          this.loading = false;
          return;
        }
        // The other caches are read for the pane on screen (loadFor), and again
        // on arrival at a tab that reads them. A pass starts them over, since a
        // new token is what asks for one.
        this._loaded = { activity: false, sessions: false, notes: false };
        this.loadFor();
        return this.loadConfigs();
      },
      async loadConfigs(){
        const failed = await this.readCache('configs');
        // Any other failure is the reader's to see, not a cold start: a scan
        // and a crawl would spend what is left of the hour's requests.
        if (!this.members(this.confMap_).length && (!failed || failed.status === 404)){
          this.configsReadError = '';
          try {
            this.applyMembership(this.confMap_ = await this.liveScanConfigs());
            window.__app?.refreshConfigCache?.(true);
          } catch (e) { this.configsReadError = window.GH.why(e); }
        }
        if (this.loading) this.showCards();
        if (this.configsReadError) return { error: this.configsReadError };
      },

      // ── What each pane reads ───────────────────────────────────────────────
      // One component backs nine views, and each reads only the caches it
      // draws, on arrival: together they are 7 MB.
      _loaded: { activity: false, sessions: false, notes: false },
      // The Repos cards on the Map draw from the activity cache and the notes.
      paneNeeds(tab){
        const needs = tab === 'repos' ? ['activity', 'notes'] : paneOf(tab)?.needs || [];
        return { activity: needs.includes('activity'), sessions: needs.includes('sessions'), notes: needs.includes('notes') };
      },
      loadFor(tab = this.tab){
        if (!this.authed) return;
        const need = this.paneNeeds(tab), reg = this.regGH();
        if (need.notes && !this._loaded.notes){
          this._loaded.notes = true;
          viewJob(tab, 'notes', 'arrival', () => this.loadNotes(reg));
        }
        if (need.activity && !this._loaded.activity) viewJob(tab, 'branch cache', 'arrival', () => this.readCache('activity'));
        if (need.sessions && !this._loaded.sessions) viewJob(tab, 'session cache', 'arrival', () => this.readCache('sessions'));
      },

      // ── Hidden: on the estate, off the dashboard ──────────────────────────
      // Membership is a repo property and hiding is not: it says the viewer
      // would rather not look at this one, so it lives in the private
      // registry's own config (`hidden`, a list of owner/repo) and the SHELL
      // owns it, since the sidebar has to honour the same list. A hidden repo
      // keeps estate:true and every field it declared, and it comes back
      // unchanged; nothing is written to the repo itself.
      hiddenEntries: [],
      confMap_: null,       // the last config map, so a hide re-filters without a reload
      // Prefer the shell's resolved list: it carries the optimistic override a
      // just-written toggle leaves behind, so a hide takes effect on this view
      // at the same moment it takes effect on the sidebar. The cache is the
      // fallback for a render that beats the shell's first read.
      hiddenSet(confMap){
        const S = window.__app;
        if (S?.estateHiddenReady) return new Set(S.estateHidden || []);
        const cfg = confMap?.[this.registry()];
        return new Set(Array.isArray(cfg?.hidden) ? cfg.hidden : []);
      },
      entryFor(name, cfg){
        cfg = cfg || {};
        return {
          repo: name,
          icon: cfg.icon || 'ph-bookmark-simple',
          // The rest of the mark (kits/repo-mark.js), which repoMarkHtml reads.
          mark: cfg.mark || '', tone: cfg.tone || '', weight: cfg.weight || '',
          note: cfg.note || '',
          group: cfg.group || '',
          order: Number.isFinite(cfg.order) ? cfg.order : 0,
          // pins and projects are deliberately absent: the card stopped
          // rendering either on 2026-07-31, and the sidebar lists read the
          // shell's repoProjects() directly rather than this entry, so
          // carrying them here would be a field nothing reads.
          hasLanding: !!cfg.landing,
          meta: null, err: false, child: null,
        };
      },
      members(confMap){ return Object.keys(confMap || {}).filter(n => confMap[n]?.estate === true); },
      // The one place membership becomes cards. Separated from load() so a hide
      // re-filters the grid from the config map already in hand rather than
      // re-reading the cache and every list beside it.
      applyMembership(confMap){
        const hidden = this.hiddenSet(confMap);
        this.entries = this.members(confMap).filter(n => !hidden.has(n)).map(n => this.entryFor(n, confMap[n]));
        // Every member's mark asked for now, so the Sessions table, whose cells
        // nothing redraws, finds them read when it mounts.
        for (const e of this.entries) this.markFor(e.repo);
        // A hidden name the config cache does not cover still gets a row: it
        // is the only route back, and a list you cannot undo from is a trap.
        this.hiddenEntries = [...hidden].sort().map(n => this.entryFor(n, confMap[n]));
        this.applyNesting();
      },

      // Nesting by convention: owner/foo-private follows owner/foo's card
      // in its group when both are on the estate. No config field; purely the naming pairing.
      applyNesting(){
        for (const child of this.entries){
          const m = child.repo.match(/^(.*)-private$/);
          if (!m) continue;
          const parent = this.entries.find(e => e.repo === m[1]);
          if (parent && parent !== child && !parent.child){ parent.child = child; child.nested = true; }
        }
      },

      // ── The three caches ───────────────────────────────────────────────────
      // configs, activity and sessions are one file each in the registry
      // (CACHES). The page holds one copy of each (kits/state-files.js), which
      // this view draws from the first pane that needs it on: at once as this
      // device last read it, and again whenever another copy comes, whichever
      // reader or crawl of the page brought it.
      cacheAt: { configs: 0, activity: 0, sessions: 0 },   // when what is drawn was last current
      drawCache(key){
        const { path, take, busy } = CACHES[key];
        caches[key]?.();
        caches[key] = window.StateFiles.watch(this.regGH(), path, (doc) => {
          if (busy) this[busy] = false;
          this[take](doc || {});
          this.cacheSettled(key);
        }, ({ at, why }) => {
          this[key + 'ReadError'] = why;
          this.cacheAt = { ...this.cacheAt, [key]: at };
        });
      },
      // An address naming a record (`&detail=`, `&session=`) opens as a list of
      // one and takes its place in the full list here. It is tried when the
      // read is over, not when it succeeds: a link that did nothing at the
      // moment nothing could be read would look dead.
      cacheSettled(key){
        const open = CACHES[key].open;
        if (open) this.$nextTick(() => this[open]());
      },
      // Gives { error } where the read failed, so its job ends failed.
      async readCache(key, opts){
        const { path, busy } = CACHES[key];
        this._loaded[key] = true;
        if (busy) this[busy] = true;
        try {
          if (!window.StateFiles) await window.gh.load('kits/state-files.js');
          // The shell's programs and hidden repositories decide which rows a list
          // has, so one drawn ahead of them would be drawn twice.
          if (key !== 'configs') await window.__app?.appViewsReady;
          this.drawCache(key);
          await window.StateFiles.read(this.regGH(), path, opts);
        } catch (e) {
          this.cacheSettled(key);
          return { error: this[key + 'ReadError'] = window.GH.why(e), status: e?.status };
        } finally { if (busy) this[busy] = false; }
      },
      // What a pane says of a cache that did not read: over rows it goes on
      // showing, how old they are, and with none, that it has none.
      cacheFailure(key, what){
        const why = this[key + 'ReadError'], at = this.cacheAt[key];
        return !why ? '' : (at ? `Could not refresh the ${what} cache, shown as of ${window.GH.ago(at)}: ` : `Could not read the ${what} cache: `) + why;
      },

      takeActivity(cache){
        this.activity = cache.repos || {};
        this.publishBranchNames();
      },
      // Every branch name the cache knows per repo (the default, the scanned
      // branches, and the heads of its PRs), handed to the shell for the link
      // resolver, which splits a GitHub URL's ref at a known name.
      publishBranchNames(){
        if (!window.__app) return;
        window.__app.branchNames = Object.fromEntries(Object.entries(this.activity || {}).map(([repo, e]) => [repo,
          [...new Set([e.defaultBranch, ...(e.scan?.branches || []).map(b => b.name),
            ...(e.openPRs || []).map(p => p.head), ...(e.branchPRs || []).map(p => p.head)].filter(Boolean))]]));
      },
      // Force the crawl (the Activity view's Refresh button). The shell owns the
      // crawl + throttle and fires web-tools:activity-refreshed when it commits.
      refreshActivity(){ window.__app?.refreshActivity?.(); },

      // ── Sessions ───────────────────────────────────────────────────────────
      takeSessions(cache){
        const again = this.sessionRows_.length;
        // Rows of its own, since a card opened on one fills it in (ensureProse).
        this.sessionRows_ = this.joinSessionTopics((cache.rows || []).map(r => ({ ...r })));
        this.sessionAttention = cache.attention || [];
        this.railNow = Date.now();
        viewJob(undefined, 'session topics', 'arrival', () => this.loadSessionTopics());
        // Another copy can name new discussion shards.
        if (again) this.refreshSessionDiscussion(true);
      },
      // ── Topics, from the follow-up's rollup ────────────────────────────────
      // A second small read beside the cache, joined onto the rows here rather
      // than folded into the cache (RepoSessionsCache.withTopics says why),
      // from the registry's `background` branch, where the daemon writes it.
      // The list holds the rollup's slim copy, kept in IndexedDB by the
      // rollup's blob sha (RepoSessionsCache.readSlimTopics says what it drops
      // and why). A registry with no rollup leaves the rows as the cache drew
      // them; a read that fails keeps the topics held and says so where the
      // Gemini tab groups by them.
      sessionTopicsErr: '',
      async loadSessionTopics(){
        const S = window.RepoSessionsCache, held = this.sessionTopicsDoc;
        try {
          const read = await window.GH.found(S.readSlimTopics(this.regGH(S.TOPICS_REF)));
          this.sessionTopicsErr = '';
          if (held && read?.sha && read.sha === this._topicsSha) return;
          this._topicsSha = read?.sha || '';
          this.sessionTopicsDoc = read?.doc || null;
        } catch (e) {
          return { error: this.sessionTopicsErr = 'Could not read the session topics: ' + window.GH.why(e) };
        }
        if (!held && !this.sessionTopicsDoc) return;
        this.sessionRows_ = this.joinSessionTopics(this.sessionRows_);
        // A swiper opened by a deep link froze its rows before this read
        // finished, so its header would name a session by its branch where
        // Gemini's title is due. The rows are replaced IN PLACE:
        // mountSessionDeck holds the array and tells a live deck from a
        // replaced one by its identity.
        const deck = this.sessionDeck;
        if (deck && Array.isArray(deck.rows)) {
          const by = new Map(this.sessionRows_.map(r => [r.id, r]));
          deck.rows.forEach((r, k) => { const next = by.get(r?.id); if (next) deck.rows[k] = next; });
          this._sDeck?.setTitle?.(this.sessionChrome(deck.i).title);
        }
      },
      joinSessionTopics(rows){
        const join = window.RepoSessionsCache?.withTopics;
        return join ? join(rows, this.sessionTopicsDoc) : rows;
      },
      // ── The health panel-tip ─────────────────────────────────────────────
      // The house contract, as the branch panel-tip keeps it: hover opens
      // where the pointer is fine, a click pins or unpins, and PanelTip.wire
      // closes it on Escape, a scroll and a press outside, the badge excepted.
      geminiTip: null, _geminiTipT: 0, _geminiWire: null,
      // A time on this reader's clock, the day named when it is not today, and
      // how long ago: "1:12 PM (2h)".
      whenAgo(iso){
        const at = Date.parse(iso || '');
        if (!Number.isFinite(at)) return 'an unknown time';
        const ago = window.GH.agoShort(iso);
        return clockAt(at, otherDay(at, Date.now())) + (ago ? ' (' + ago + ')' : '');
      },
      // The topic filter, held by the shell so it rides the address
      // (`&topic=`), the way the set does. Applied OUTSIDE the chips with the
      // text box, so every chip recounts against what it leaves.
      get sessionTopic(){ return window.__app?.sessionTopicSpec || ''; },
      setSessionTopic(t){ window.__app?.setSessionTopic?.(t || ''); },
      // A row's topic, tapped: its card, anchored to the topic line. Without an
      // event (the card's own route onward) it opens the session at the topic.
      openSessionAtTopic(row, topic, ev){
        if (ev) return this.openSessionTopicCard(row, topic, ev);
        this._openCard = { pane: 'outline', find: '', topic };
        this.openSessionDetail(row);
      },
      // The same delay and the same fire-time guard as hoverSessionCard, for
      // the reason it states: a click between the two would otherwise be
      // toggled shut by the hover arriving late. It opened at once until
      // 2026-10-28, so sweeping the pointer down the list opened every card.
      hoverSessionTopicCard(row, t, ev){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        const el = ev?.currentTarget;
        this.cancelRowCardClose();
        const key = 'session:' + row.id + ':topic:' + t.topic;
        if (this.rowCard?.key === key) return;
        this._fcOpenT = setTimeout(() => {
          if (this.rowCard?.key !== key) this.openSessionTopicCard(row, t, el);
        }, shell.HOVER_OPEN_MS);
      },
      topicBadge(t){
        return (t && t.turns) ? String(t.turns) : '';
      },
      get topicSizeMode(){
        // The default is the short per-topic rail at each row's right end. The
        // full-width bars (chrono-bar) plot a topic's turns within its own
        // session, first to last, and drawn under the dated timeline they read
        // as sharing its axis; the owner chose the short rail on 2026-11-16.
        // ?topicSize= still selects any mode.
        return this._topicSizeMode || new URLSearchParams(location.search).get('topicSize') || window.__topicSizeMode || 'chrono-rail';
      },
      sessionTotalTurns(row){
        if (typeof row?.turn_count === 'number' && row.turn_count > 0) return row.turn_count;
        if (typeof row?.topicTurnCount === 'number' && row.topicTurnCount > 0) return row.topicTurnCount;
        const agenda = row?.topicAgenda || [];
        let maxTurn = 0;
        for (const seg of agenda) {
          if (typeof seg.end === 'number') maxTurn = Math.max(maxTurn, seg.end);
        }
        if (maxTurn > 0) return maxTurn + 1;
        const items = this.sessionTopicItems?.(row) || [];
        const sumTurns = items.reduce((acc, it) => acc + (it.turns || 0), 0);
        return Math.max(1, sumTurns);
      },
      topicTicksPath(n){
        const count = Math.min(8, n || 0);
        const path = [];
        for (let i = 0; i < count; i++) {
          path.push(`M ${i * 4 + 1} 1 L ${i * 4 + 1} 9`);
        }
        return path.join(' ');
      },
      sessionTopicDataBarStyle(row, t){
        if (!t || !t.turns || (this.topicSizeMode !== 'databar' && this.topicSizeMode !== 'databar-num')) return 'display: none;';
        const items = this.sessionTopicItems(row);
        const maxTurns = Math.max(1, ...items.map(x => x.turns || 0));
        const pct = Math.max(12, Math.min(85, Math.round((t.turns / maxTurns) * 75)));
        return `left: 22px; width: calc(${pct}% - 22px);`;
      },
      sessionTopicChronoPath(row, t){
        const spans = t.spans || [];
        const N = this.sessionTotalTurns(row);
        if (!spans.length) {
          if (!t.turns) return '';
          const pct = Math.min(100, Math.max(1, (t.turns / N) * 100));
          const r = Math.min(2, pct / 2);
          const rw = pct - 2 * r;
          return `M ${r} 2 h ${rw} a ${r} ${r} 0 0 1 ${r} ${r} v ${16 - 2 * r} a ${r} ${r} 0 0 1 -${r} ${r} h -${rw} a ${r} ${r} 0 0 1 -${r} -${r} v -${16 - 2 * r} a ${r} ${r} 0 0 1 ${r} -${r} Z`;
        }
        return spans.map(([start, end]) => {
          const x = (start / N) * 100;
          const w = ((end - start + 1) / N) * 100;
          const r = Math.min(2, w / 2);
          const rw = w - 2 * r;
          return `M ${x + r} 2 h ${rw} a ${r} ${r} 0 0 1 ${r} ${r} v ${16 - 2 * r} a ${r} ${r} 0 0 1 -${r} ${r} h -${rw} a ${r} ${r} 0 0 1 -${r} -${r} v -${16 - 2 * r} a ${r} ${r} 0 0 1 ${r} -${r} Z`;
        }).join(' ');
      },
      sessionTopicChronoTicksPath(row, t){
        const spans = t.spans || [];
        if (!spans.length) return '';
        const N = this.sessionTotalTurns(row);
        const paths = [];
        for (const [start, end] of spans) {
          for (let turn = start; turn <= end; turn++) {
            const x = Math.max(0.5, Math.min(99.5, ((turn + 0.5) / N) * 100));
            paths.push(`M ${x} 2.5 L ${x} 17.5`);
          }
        }
        return paths.join(' ');
      },
      sessionTopicLabel(t){
        if (!t) return '';
        if (t.minor) {
          const turns = t.turns || 1;
          const unit = turns === 1 ? '1 turn aside' : turns + ' turns aside';
          return `Other · ${unit}`;
        }
        return t.topic;
      },
      // Topic hop paths: curved arcs hopping from the outer edge of an emoji
      // out into the margin to trace return visits to earlier topics.
      sessionTopicHopPaths(row){
        const items = this.sessionTopicItems(row);
        if (!items || items.length <= 1) return '';
        const agenda = row.topicAgenda || [];
        if (!agenda.length) return '';

        const H = 24;
        const xEdge = 0; // left edge of the w-4 emoji (0..16)
        const topicMap = new Map();
        items.forEach((item, idx) => {
          topicMap.set(item.topic.toLowerCase(), idx);
        });

        const visits = [];
        for (const s of agenda) {
          if (s.minor) continue;
          const idx = topicMap.get((s.topic || '').toLowerCase());
          if (idx !== undefined && (visits.length === 0 || visits[visits.length - 1] !== idx)) {
            visits.push(idx);
          }
        }

        if (visits.length <= 1) return '';

        const hops = [];
        for (let k = 1; k < visits.length; k++) {
          const from = visits[k - 1];
          const to = visits[k];
          if (to < from) {
            const yFrom = from * H + 12;
            const yTo = to * H + 12;
            const dist = Math.abs(from - to);
            const bow = Math.min(10, 6 + dist * 1.0);
            const xCtrl = xEdge - bow;
            hops.push(`M ${xEdge} ${yFrom} C ${xCtrl} ${yFrom - 4}, ${xCtrl} ${yTo + 4}, ${xEdge} ${yTo}`);
          }
        }
        return hops.join(' ');
      },
      refreshSessions(){ window.__app?.refreshSessions?.(); },

      loadRouteJoin(){
        const shell = window.__app;
        if (!shell?.loadRouteJoin || (shell.routeJoinTried && shell.routeJoinRef === shell.routesRef)) return;
        return viewJob(undefined, 'branch routes', 'arrival', () => shell.loadRouteJoin().then(() => {}, (e) => {
          window.__note?.(e, { where: WHERE, why: 'Branches show no route chips' });
          return { error: window.GH.why(e) };
        }));
      },


      // A GitHub blob URL for a path the record captured. The record stores
      // "<checkout>/<rest>" and names the checkout's branch in `repos`; the
      // estate supplies the owner. Read at the branch the session was ON, since
      // a file opened during a session is the version that session saw, not
      // whatever main holds now; the default branch is the fallback, which is
      // the merged case.
      //
      // Empty where the checkout resolves to no estate repo, and empty is the
      // right answer: the Files pane renders a row with no link rather than one
      // that 404s.
      // The estate repo a short name is, as owner/repo, or ''.
      estateRepoFor(name){ return this.entries.find(e => e.repo.endsWith('/' + name))?.repo || ''; },
      // A checkout folder of a session's row: its repo, and the branch the
      // session was on there.
      rowCheckout(row, name){
        const own = this.sessionRepoName({ name });
        return { repo: this.estateRepoFor(own), branch: (row.repos || []).find(x => this.sessionRepoName(x) === own)?.branch || '' };
      },






      // ── Chats ────────────────────────────────────────────────────────────
      // Its own component since 2026-12-14 (chats-view.js). The pane registers
      // itself here on mount, so the pill count and Show all reach its rows.
      chatsAttached: false,
      attachChats(pane){ chatsPane = pane; this.chatsAttached = true; },
      attachRepos(pane){ reposPane = pane; },
      // The age pill's fragment (agePill above), for the Repos pane's account
      // bar: one builder for the three panes that draw it.
      agePill(...args){ return agePill(...args); },


      // A repo's own showing declaration, out of the config cache the estate
      // already reads (state/configs.json holds every member's
      // .web-tools.json). It is what says whether a changed page is addressable
      // on its own or is framed by an app, which is the one rule the link table
      // cannot derive from a path.
      showingOf(repo){
        return (this.confMap_ && this.confMap_[repo] && this.confMap_[repo].showing) || null;
      },

      // The pages a branch changed, as chips that open them. The crawl stores
      // the paths (kits/branch-status.js renderablePages) and the link table
      // picks each address (kits/guide-render.js pageTargets), so this joins
      // two things that already exist and decides neither.
      //
      // Empty is the ordinary answer twice over, and the row draws nothing for
      // either: a branch that changed no page, and a branch the crawl has not
      // scanned yet. The second is a real gap and it is the smaller one it
      // looks: every branch in the `active` group is scanned (507 of 1,218 rows
      // on 2026-09-14, and all 169 active ones), which is the set a session's
      // work is on.
      branchPages(row){
        if (!window.GuideRender?.pageTargets || !row || !(row.pages || []).length) return [];
        return window.GuideRender.pageTargets(row.repo, row.name, row.pages, this.showingOf(row.repo));
      },

      // What a ROW draws, which is not the whole answer: see the note in the
      // markup for the measurement behind the three, and branchPages above for
      // the set itself. The detail surfaces draw every chip, having the room.
      PAGE_CHIPS_SHOWN: 3,
      branchPageStrip(row){
        const all = this.branchPages(row);
        return { chips: all.slice(0, this.PAGE_CHIPS_SHOWN),
                 more: Math.max(0, all.length - this.PAGE_CHIPS_SHOWN) };
      },




      // Where the timeline starts, measured from a card's content edge. The
      // lane has no left padding, so the timeline starts at the 34px slot
      // (24px of icon, 10px for the badge to hang over) plus the row's 16px
      // gap; a card's content starts 16px in (its border and padding), so its
      // rail is set in by the 50 less those 16.
      scopeGutter: 34,
      // How long each window is, in one place: the list, the tree, the rail
      // and the branch grain all read it, so they cannot disagree on a scope.
      SCOPE_DAYS: { day: 1, three: 3, week: 7, month: 30 },
      SESSION_SCOPES: [
        // Day leads and is the default: with several sessions most days, the
        // question a visit usually asks is "what ran since I last looked", and
        // Week buried today's handful in dozens of rows.
        { key: 'day', label: 'Day', menu: '1 day', icon: 'ph-sun',
          note: 'Sessions last active in the last 24 hours.' },
        // Three days, added 2026-11-16 with the one-button scope: Day was
        // often too few and Week dozens, and a menu has room for a step
        // between them where a row of buttons did not.
        { key: 'three', label: '3 days', menu: '3 days', icon: 'ph-calendar-dots',
          note: 'Sessions last active in the last 3 days.' },
        { key: 'week', label: 'Week', menu: '7 days', icon: 'ph-clock-counter-clockwise',
          note: 'Sessions last active in the last 7 days.' },
        // No Month. The cache keeps the newest ROW_CAP (400) rows, which at
        // the pace measured 2026-11-16 (about 22 sessions a day) reach back 18
        // days, so a 30-day window held every row and its count only repeated
        // All's. The window arithmetic below still knows `month`, since the
        // rail and the branch grain take any span.
        { key: 'all', label: 'All', icon: 'ph-list-bullets',
          note: 'The newest sessions, as many as the cache keeps.' },
      ],
      // The row's last activity, through the cache's own definition so the
      // view and the cache cannot drift on what "newest" means. The fallback
      // is for a page that somehow reads a row before the kit loads; it keeps
      // the OLD key rather than none, which is a stale order rather than an
      // empty pane.
      sessionLastAt(r){
        return window.RepoSessionsCache?.lastAt?.(r) ?? String(r?.ended || r?.started || '');
      },

      // ── THE LIST'S RAIL: one tick a turn, on a span the whole list shares ──
      // The session card has drawn a rail since it could: one tick an exchange,
      // placed by when it happened across THAT session's own span. This is the
      // same reading with one variable changed, and the change is the whole
      // point. A card rail stretches every session to the full width, so two of
      // them never share a scale and cannot be compared; these are drawn
      // against one span, so a burst at nine last night sits under the same x
      // on every row and a quiet week reads as a quiet week.
      //
      // THE SPAN IS THE SCOPE'S, ending now. Day is the last 24 hours and Week
      // the last 7 days, which is exactly what the scope group above
      // the list already says, so the rail needs no control of its own and the
      // reader never has two extents to keep straight. All and a list
      // have no designated window, so their span runs from the oldest listed
      // session's start to now: the extent of what is listed, which is the same
      // rule stated for a filter that is not about time.
      //
      // WHAT THAT COSTS, said out loud. A session's last active moment is what
      // puts it in scope, so a long one can have started before the window: on
      // the 7 rows in Day on 2026-09-13, 5 had, the median session running 35
      // hours. Those rows draw as a segment running off the left edge with
      // their early turns dropped, and the note on the rail counts how many.
      // The alternative, a span running back to the oldest listed START, never
      // clips and quietly turns Day into a three-day rail, which is worse: it
      // breaks the one promise the chip makes.
      //
      // THREE CHANNELS, none of them a second variable on the marks. The window
      // is a full-width hairline. The SESSION is a segment on that hairline,
      // which is the row's own duration, already stated in text beside it and
      // here only so the reader can see where the ticks belong and when a
      // session runs off the edge. The TURNS are the marks, every one the same
      // width, the same height and the same tone, exactly as the card rail and
      // the State view's pulse draw them: a cluster reads as a cluster because
      // the marks overlap, never because anything was scaled.
      //
      // NOW IS READ AT THE MOMENTS THE READER ACTS, NOT ON A TIMER. The rail
      // ends at now, so a pane left open drifts; a minute-interval tick is the
      // obvious fix and the wrong one here. This pane already shows ages that
      // do not tick (every row's "9h → 1h" is as old as the last read), so a
      // ticking rail beside a frozen age would make the card disagree with
      // itself, and an interval on a component with no teardown is a timer
      // outliving the element that started it. The State view ticks because
      // its whole subject is freshness and it has a destroy() to match.
      //
      // So the clock is read at mount, when the sessions crawl lands, and when
      // a scope chip is tapped, which is every moment the reader has just asked
      // for this list. Drift between those is uniform across the rails, so the
      // comparison the shared span exists for survives it; what drifts is the
      // rails' offset against the day lane, and the lane's own left label is
      // read from the same anchor, so the two never disagree with each other.
      railNow: 0,
      // ── A list: the address for sessions no query selects ───────────────
      //
      // Every other narrowing on this pane is a QUERY: a time window, a repo, a
      // closing state. A query cannot express "these seven, because somebody
      // read them and picked them", which is what a reply hands over once it
      // has done the reading. `&list=` carries those ids, and it is a SCOPE
      // rather than a fourth filter because it answers the scope row's own
      // question, which of these sessions am I looking at, by a different kind
      // of rule: membership instead of a predicate.
      //
      // SHORT IDS, so the link survives being tapped out of a chat message. The
      // cost is real and stated on the pane: `RepoSessionsCache.pathOf` needs a
      // record's DAY to reach its file, and the list carries none, so an id
      // this crawl has not folded in cannot be read here at all. Those ids are
      // counted and named rather than dropped, since a list of seven that
      // quietly shows six is the one failure a hand-made list cannot recover
      // from.
      //
      // GIVEN ORDER, and that is the only thing a list carries which a filter
      // cannot: whoever wrote it ordered it for a reason. A reader who wants it
      // by date has the Table tab, where re-sorting is what the surface is for.
      get sessionListIds(){
        const seen = new Set();
        for (const raw of String(window.__app?.sessionListSpec || '').split(',')) {
          const id = raw.trim();
          if (id) seen.add(id);
        }
        return [...seen];
      },
      get sessionListActive(){ return this.sessionListIds.length > 0; },
      SESSION_LIST_SCOPE: { key: 'list', label: 'Listed', icon: 'ph-bookmarks-simple',
        note: 'The sessions this address lists, in the order it lists them. Every other scope is a query; this one is a list somebody chose.' },
      // Lapses to the default when `list` is lit with no list behind it, on the
      // repo and state chips' contract: a filter the pane can no longer honour
      // never leaves the list empty with nothing lit to explain why.
      get activeSessionScope(){
        const s = this.sessionScope;
        return (s === 'list' && !this.sessionListActive) ? this.SESSION_SCOPES[0].key : s;
      },
      // By last activity and not by start: a session opened 26 hours ago and
      // worked ten minutes ago belongs in Day.
      inSessionScope(r, scope){
        if (scope === 'list') return this.sessionListIds.includes(r.id);
        if (scope === 'all') return true;
        return this.withinSessionWindow(this.sessionLastAt(r), scope);
      },
      get allSessionRows(){ return this.sessionRows_; },
      // Query-only identities never enter the cache, Counts, Areas or Repos.
      // Rich rows win when a crawl catches up while the query is still open.
      get discussionSessionRows(){
        const base = this.allSessionRows, extra = this.discussionRows_;
        if (!this.sessionDiscussion || !['list', 'table'].includes(this.sessionTab)
            || !this.sessionDiscussionTab || this.discussionQuery !== this.activityQuery.trim()
            || !this.activityQuery.trim() || !extra.length) return base;
        const raw = Alpine.raw(base), additions = Alpine.raw(extra), topics = Alpine.raw(this.sessionTopicsDoc);
        if (discussionRowsMemo?.base === raw && discussionRowsMemo.extra === additions && discussionRowsMemo.topics === topics)
          return discussionRowsMemo.rows;
        const have = new Set(base.map(r => r.id));
        const missing = extra.filter(r => !have.has(r.id));
        const rows = missing.length ? base.concat(this.joinSessionTopics(missing)) : base;
        discussionRowsMemo = { base: raw, extra: additions, topics, rows };
        return rows;
      },
      // The registry's hidden list reaches the Sessions view: a session whose
      // shell worked in a hidden repo stays out of the rows, the tree, the
      // counts and the tabs, and nothing on the pane brings it back; showing
      // the repo again on the Repos view does. "Worked in"
      // is the row's `repos`, not `attached`, which lists every checkout the
      // container held whether or not the session touched it. Opening a session
      // by its id still works, as opening a hidden repo by address does.
      // The repo a session row names, as a short name. Most rows record
      // `web-tools`; records captured on the Lenovo record `mehrlander/web-tools`,
      // and the two counted as separate repos (measured 2026-11-16: three repos
      // split this way). The chips, the repo filter, the hidden list and a
      // card's repo marks all compare through this.
      sessionRepoName(x){ return this.knownRepoName(this.repoShort(x && x.name)); },
      // A name the account has no repo by, whose part before its first dot is
      // one, is read as that repo. Records written before record.py named a
      // checkout by its origin (2026-11-17) list a renamed folder by the
      // folder's name: budget-drs-acfr.partial is budget-drs-acfr, sparse
      // cloned and renamed so a suite would skip a check.
      knownRepoName(name){
        if (!name || !name.includes('.')) return name;
        const names = window.__app?.accountRepoNames || [];
        if (KNOWN_NAMES?.of !== names) KNOWN_NAMES = { of: names, set: new Set(names.map(n => this.repoShort(n))) };
        if (KNOWN_NAMES.set.has(name)) return name;
        const stem = name.split('.')[0];
        return KNOWN_NAMES.set.has(stem) ? stem : name;
      },
      hiddenSessionRepos(){
        const names = new Set([...this.hiddenSet(this.confMap_)].map(n => this.repoShort(n)));
        return window.RepoSessionsCache?.unhide ? window.RepoSessionsCache.unhide(names) : names;
      },
      sessionTouchesHidden(r, hidden = this.hiddenSessionRepos()){
        return hidden.size > 0 && (r?.repos || []).some(x => hidden.has(this.sessionRepoName(x)));
      },
      // Whether a row passes the launched filter. A stub has no record to say
      // who started it, so it stays when launched sessions are left out and
      // goes when only they are shown: the state filter's rule for a row that
      // cannot answer the claim a filter makes.
      passesLaunched(r, f = this.sessionLaunched){
        if (f === 'only') return !!r?.launched;
        if (f === 'hide') return !r?.launched;
        return true;
      },
      // The hidden list and the launched filter, both, so every count, chip
      // and tab downstream follows the second as it follows the first.
      get shownSessionRows(){
        const rows = this.discussionSessionRows;
        const hidden = this.hiddenSessionRepos();
        const launched = this.sessionLaunched;
        if (!hidden.size && !launched) return rows;
        const raw = Alpine.raw(rows), key = [...hidden].sort().join(',') + '|' + launched;
        if (shownMemo && shownMemo.rows === raw && shownMemo.key === key) return shownMemo.v;
        const v = rows.filter(r => !this.sessionTouchesHidden(r, hidden) && this.passesLaunched(r, launched));
        shownMemo = { rows: raw, key, v };
        return v;
      },
      applySessionSearchSeed(seed){
        if (!seed) return;
        this.activityQuery = String(seed.q || '');
        const scopes = [...this.SESSION_SCOPES.map(s => s.key), 'list'];
        // An address saved under the retired Month scope opens All, which is
        // what Month showed.
        this.sessionScope = scopes.includes(seed.scope) ? seed.scope : seed.scope === 'month' ? 'all' : 'day';
        this.sessionRepoFilter = String(seed.repo || '');
        this.sessionStateFilter = seed.state === 'all' ? '' : String(seed.state || '');
        this.sessionLaunched = ['only', 'hide'].includes(seed.launched) ? seed.launched : '';
      },
      stampSessionSearch(){
        window.__app?.setSessionSearch?.({
          q: this.activityQuery.trim(),
          scope: this.activeSessionScope, repo: this.sessionRepoFilter, state: this.sessionStateFilter,
          launched: this.sessionLaunched,
        });
      },
      get sessionSearchPending(){
        return !!(this.sessionDiscussion && this.activityQuery.trim()
          && (this.discussionBusy || this.discussionQuery !== this.activityQuery.trim()));
      },
      async refreshSessionDiscussion(force = false){
        const q = this.activityQuery.trim(), registry = this.registry(), token = window.TOKEN || '';
        const older = this.activeSessionScope === 'all' || this.activeSessionScope === 'list';
        const key = this.sessionDiscussion && q ? [registry, token, q, older].join('\u0000') : '';
        if (!force && key === discussionKey) return;
        discussionKey = key;
        const seq = ++discussionSeq;
        this.discussionHits = [];
        this.discussionRows_ = [];
        this.discussionSearched = 0;
        this.discussionQuery = '';
        this.discussionError = '';
        this.discussionBusy = !!key;
        this.discussionRevision++;
        if (!key) return;
        const current = () => seq === discussionSeq && this.sessionDiscussion
          && this.activityQuery.trim() === q && this.registry() === registry && (window.TOKEN || '') === token
          && (this.activeSessionScope === 'all' || this.activeSessionScope === 'list') === older;
        try {
          // Signed out, the filter matches row text alone, without a notice.
          if (!token) return;
          for (const kit of ['kits/estate-search.js', 'kits/session-index.js']) {
            const ready = kit.includes('estate-search') ? window.EstateSearch : window.SessionIndex;
            if (!ready) await window.gh?.load(kit);
          }
          if (!current()) return;
          if (!window.EstateSearch?.sessions) throw new Error('Discussion search is unavailable.');
          // The pane owns its rollup join. The shared index can also return
          // identity-only rows for matches beyond the summary-row cap.
          const result = await window.EstateSearch.sessions({ q, registry, token, summaries: false, older });
          if (!current()) return;
          // Preserve rich metadata and keep missing identities query-local.
          this.discussionHits = result.hits.map(h => h.id);
          this.discussionRows_ = result.lightRows || [];
          this.discussionSearched = result.searched || 0;
          this.discussionError = result.note;
        } catch (e) {
          if (!current()) return;
          this.discussionError = (e?.message || 'Discussion search failed.') + ' Session details only.';
        } finally {
          if (current()) {
            this.discussionQuery = q;
            this.discussionBusy = false;
            this.discussionRevision++;
          }
        }
      },
      get textQueriedSessions(){
        const q = this.activityQuery.trim();
        const rows = this.shownSessionRows;
        const hits = this.sessionQueryHits;
        if (!hits) return rows;
        const raw = Alpine.raw(rows);
        if (rowHitMemo && rowHitMemo.hits === hits && rowHitMemo.rows === raw) return rowHitMemo.v;
        const v = rows.filter(r => hits.has('r:' + r.id));
        rowHitMemo = { q, rows: raw, hits, v };
        return v;
      },
      // The same question asked of a TREE NODE, which is what the List tab
      // draws. Two kinds answer it differently: a record node has a row and is
      // matched on it, while a stub has no record at all (it is a session named
      // only by a branch's commit trailer), so the only text it carries is its
      // truncated id and the repo-branches hanging off it. Matching those keeps
      // a stub findable by the branch name a reader actually remembers instead
      // of dropping every stub the moment a query is typed.
      nodeMatchesQuery(n){
        const hits = this.sessionQueryHits;
        return !hits || hits.has(n.key);
      },
      // The keys of every node the query matches, once per query and tree,
      // over the RAW rows so the match records no dependencies. Null with no
      // query, or before the kit loads (a missing kit leaves the list whole).
      get sessionQueryHits(){
        const q = this.activityQuery.trim();
        const match = window.RepoSessionsCache?.matches;
        if (!q || !match) return null;
        const tree = this.sessionTree;
        const revision = this.discussionRevision, discussion = this.sessionDiscussion;
        if (hitMemo && hitMemo.q === q && hitMemo.tree === tree
            && hitMemo.revision === revision && hitMemo.discussion === discussion) return hitMemo.hits;
        const said = new Set(discussion && this.discussionQuery === q ? this.discussionHits : []);
        const hits = new Set(), held = window.hasWords(q);
        for (const n of Alpine.raw(tree).nodes){
          const row = n.row && Alpine.raw(n.row);
          if ([row, ...(n.reviews || [])].some(r => r && (match(r, q) || said.has(r.id)))) { hits.add(n.key); continue; }
          if (held(n.id, (n.children || []).flatMap(b => [b.repo, b.name]))) hits.add(n.key);
        }
        hitMemo = { q, tree, hits, revision, discussion };
        return hits;
      },
      // ── Enter, on the Sessions pane: the floor panel's Sessions group ────
      // The filter narrows in place, inside the lit scope, on what a row
      // says. Enter reads the same word in the floor panel's Sessions group,
      // on each row AND its conversation, with where each matched, within
      // the sessions this pane shows: a held scope (time, repo, state, topic
      // or list) goes as sessionIds, the rows it holds, and sessionScope, the
      // chips that made it, which the floor names in a marker over its list
      // ("Only these N sessions") whose button widens to every session; with
      // no scope held both are null and the floor asks every session. One
      // route with a filter replaced a second
      // button, "Inspect matches", that opened the same page scoped (#1327,
      // folded 2026-11-21). The header's find pill calls this through the
      // box's data-find-submit, with the term as typed, since the box's model
      // is debounced and Enter can beat it.
      //
      // The rows this pane matched on what only it joins (a branch's name from
      // the branch crawl) are gathered as `extra`, capped, and go as
      // sessionExtraIds: the floor's Sessions group lists them beside the
      // index's answer for this query, and keeps them when it widens.
      openSessionResults(typed){
        const q = String(typed ?? this.activityQuery).trim();
        if (!q) return;
        if (this.activityQuery.trim() !== q) this.activityQuery = q;
        const match = window.RepoSessionsCache?.matches;
        const said = new Set(this.sessionDiscussion && this.discussionQuery === q ? this.discussionHits : []);
        const extra = match
          ? this.textQueriedSessions.filter(r => !match(r, q) && !said.has(r.id)).map(r => r.id).slice(0, 60)
          : [];
        const scope = this.activeSessionScope, repo = this.activeSessionRepo,
          state = this.activeSessionState, topic = this.sessionTopic;
        const held = scope !== 'all' || !!repo || !!state || !!topic;
        // Stamped before handing over, rather than left to the watcher that
        // makes the address follow the query, so the pane's address names the
        // term when the floor panel opens.
        this.stampSessionSearch();
        window.__app?.goSearch?.({ q, mode: 'sessions', origin: 'activity', sessionExtraIds: extra,
          sessionIds: held ? this.sessionScopeIds() : null,
          sessionScope: held ? { scope, repo, state, topic, list: this.sessionListIds.join(',') } : null });
      },
      // Every record the pane's scope holds, matched or not, handed to
      // goSearch as sessionIds; the floor's Sessions group keeps its answer
      // to them, in this order (see openSessionResults).
      sessionScopeIds(){
        return this.filterSessionNodes(this.sessionTree, this.activeSessionRepo,
          this.activeSessionState, this.activeSessionScope, false)
          .filter(n => n.kind === 'record' && n.row).map(n => n.id);
      },
      // The list leads the row when there is one, since a reader who arrived by
      // a list address came for it. Its count is the LIST's size rather than how
      // many rows matched, so the chip says what the address claimed and the line
      // below says what this crawl can show. A chip reporting 6 for a list of 7 would
      // hide the gap in the one place a reader would take for a total.
      get sessionScopes(){
        const rest = this.SESSION_SCOPES.map(s => ({ ...s, count: this.scopedNodes(s.key).length }));
        return this.sessionListActive
          ? [{ ...this.SESSION_LIST_SCOPE, count: this.sessionListIds.length }, ...rest]
          : rest;
      },
      get sessionScopeMeta(){
        return this.sessionScopes.find(s => s.key === this.activeSessionScope) || this.SESSION_SCOPES[0];
      },
      get scopedSessions(){
        return this.queriedSessions.filter(r => this.inSessionScope(r, this.activeSessionScope));
      },
      // The address of a view here holding one thing, for a Copy link button:
      // that thing and nothing of what else is on screen, beside the settings
      // an address carries on every view.
      viewLink(view, keys){
        const here = new URLSearchParams(location.search), p = new URLSearchParams({ view });
        for (const [k, v] of Object.entries(keys)) if (v) p.set(k, v);
        for (const k of ['use', 'header', 'footer', 'sidebar']) if (here.has(k)) p.set(k, here.get(k));
        return location.origin + location.pathname + '?' + p;
      },
      // Repo chips off the scoped nodes, busiest first, each counting what
      // pressing it leaves (nodeInRepo): a session whose working directory was
      // that checkout, or one that left a branch there.
      get sessionRepos(){
        const nodes = this.scopedNodes();
        if (reposMemo && reposMemo.nodes === nodes && reposMemo.f === this.sessionRepoFilter) return reposMemo.v;
        const by = new Map();
        for (const n of nodes) {
          const repos = new Set([...(n.row?.repos || []).map(x => this.sessionRepoName(x)),
            ...n.children.map(b => this.repoShort(b.repo))]);
          for (const repo of repos) by.set(repo, (by.get(repo) || 0) + 1);
        }
        if (this.sessionDiscussion && this.sessionRepoFilter && !by.has(this.sessionRepoFilter)) by.set(this.sessionRepoFilter, 0);
        const v = [...by.entries()]
          .map(([repo, count]) => ({ repo, count }))
          .sort((a, b) => (b.count - a.count) || a.repo.localeCompare(b.repo));
        reposMemo = { nodes, f: this.sessionRepoFilter, v };
        return v;
      },
      // Lapses back to All when the filtered repo has nothing in the current
      // scope, so the pane never sits empty with no chip lit to explain it.
      get activeSessionRepo(){
        const f = this.sessionRepoFilter;
        if (this.sessionDiscussion) return f;
        return f && this.sessionRepos.some(r => r.repo === f) ? f : '';
      },
      // Scope, then repo. Every count on the STATE row is taken off this, so a
      // chip says how many it would leave rather than how many exist somewhere
      // else: the row narrows what is already on screen, exactly as the repo
      // chips narrow the scope above them.
      get repoScopedSessions(){
        return this.repoScopedNodes.filter(n => n.kind === 'record' && n.row).map(n => n.row);
      },
      get repoScopedNodes(){
        const f = this.activeSessionRepo, nodes = this.scopedNodes();
        return f ? nodes.filter(n => this.nodeInRepo(n, f)) : nodes;
      },

      // ── The state axis ───────────────────────────────────────────────────
      // Chips for the closing states actually present, on the repo filter's
      // contract: only what appears gets one, and the filter LAPSES when the
      // scope no longer holds it, so the pane never sits empty with nothing
      // lit to explain why.
      //
      // ORDERED BY THE VOCABULARY, not by count. CONVERSATION.md's list runs from
      // the states that want something to the states that are finished, and
      // that ordering is the only thing on the row that says a glyph column is
      // a scale rather than a palette. Sorting by frequency would put 🟣 first
      // on almost every scope and bury the handful the reader came for.
      //
      // NO CHIP FOR THE ROWS WITH NO STATE. They are not a state, they are an
      // absence of one, and two different absences at that: a session that did
      // not close in the convention's shape, and a row an older summarizer
      // built. The backfill line below says how many of the second kind there
      // are, which is the only one a refresh can fix.
      SESSION_STATE_ORDER: ['ready', 'assess', 'pending', 'direction', 'choice', 'needs', 'look', 'take', 'signoff',
                            'attention', 'standby', 'merged', 'closed', 'clean', 'short'],
      get sessionStates(){
        const by = new Map();
        for (const r of this.repoScopedSessions)
          if (r.state) by.set(r.state, (by.get(r.state) || 0) + 1);
        if (this.sessionDiscussion && this.sessionStateFilter && !by.has(this.sessionStateFilter))
          by.set(this.sessionStateFilter, 0);
        return this.SESSION_STATE_ORDER
          .filter(k => by.has(k))
          .map(k => ({ key: k, count: by.get(k),
                       mark: (this.SESSION_STATE[k] || [])[0] || '',
                       note: (this.SESSION_STATE[k] || [])[1] || '' }));
      },
      get activeSessionState(){
        const f = this.sessionStateFilter;
        if (this.sessionDiscussion) return f;
        return f && this.sessionStates.some(s => s.key === f) ? f : '';
      },

      // ── The ask, as a PREVIEW ────────────────────────────────────────────
      // The row draws two clamped lines of the opening ask, and an ask that was
      // pasted as markdown spent them on syntax: one row in the store opens
      // with a bullet list of links, so what a reader saw was an asterisk, a
      // bracketed title and a 50-character URL before the first word of the
      // second entry.
      //
      // STRIP MARKUP, KEEP CONTENT, which is the whole rule and the reason a
      // bare URL survives: `[label](url)` is markup wrapping a label, so the
      // label is the content and the rest is punctuation the reader did not
      // type for this surface; a URL typed on its own IS what was said. Same
      // for emphasis, headings, list bullets and code fences, which carry
      // nothing once the line is two lines of plain text.
      //
      // A DISPLAY TRANSFORM, not a cache one, and the measurement is why: 2 of
      // the 238 asks on file carry markdown links and 14 carry any markdown at
      // all. Stripping in `summarize` would buy those two rows a longer
      // preview (both are cut at ASK_CHARS either way, so not even that) and
      // would cost every consumer of `ask` the ability to search for a URL.
      // The record stays as typed and the row reads it.
      SESSION_ASK_MD: [
        [/```[\s\S]*?```/g, ' '],                    // fenced blocks
        [/!\[([^\]]*)\]\([^)]*\)/g, '$1'],            // images, to their alt
        [/\[([^\]]+)\]\([^)]*\)/g, '$1'],             // links, to their label
        [/^\s{0,3}#{1,6}\s+/gm, ''],                 // heading marks
        [/^\s{0,3}>\s?/gm, ''],                      // block quotes
        [/(\*\*|__)(.*?)\1/g, '$2'],                  // bold
        [/`([^`]+)`/g, '$1'],                        // code spans
      ],
      // A list item, which is the one line shape the join has to know about.
      SESSION_ASK_LI: /^\s{0,3}[-*+]\s+/,
      sessionAsk(row){ return this.flattenMd(row?.ask); },
      // The same flattening, off the row, because a rail mark's note wants it
      // for a turn rather than for the opening ask and a second copy of these
      // rules would drift from this one. Split out when the marks needed it;
      // everything below was written for the ask and still reads that way,
      // which is fair since the ask is the case that taught it.
      flattenMd(md){
        let t = String(md || '');
        for (const [re, to] of this.SESSION_ASK_MD) t = t.replace(re, to);
        // Line by line, because the row is a CLAMP and not a block: everything
        // has to run onto one line, and running it on with plain spaces is how
        // this first shipped. That turned three link labels into one unbroken
        // run ("Budget Instructions Budget Development Manual ABS User Guide"),
        // which is the same information and none of the structure. A list item
        // keeps its boundary as a middle dot, which is the separator the
        // bullet was; anything else joins with a space, since two sentences of
        // prose were already one thought.
        const lines = t.split('\n').map(x => x.trim()).filter(Boolean);
        let out = '';
        let prevLi = false;
        for (const raw of lines) {
          const li = this.SESSION_ASK_LI.test(raw);
          const line = raw.replace(this.SESSION_ASK_LI, '');
          if (!line) continue;
          if (out) out += (li || prevLi) ? ' · ' : ' ';
          out += line;
          prevLi = li;
        }
        return out.replace(/[ \t]+/g, ' ').trim();
      },

      // ── What a session is called ──────────────────────────────────────────
      // One precedence, stated once and shared with the terminal: the exported
      // title if the join reached this session, the branch-derived slug
      // otherwise, and nothing at all for a session that never got a branch.
      // The fold owns it (RepoSessionsCache.labelOf) so this pane, the search
      // corpus, and search.py --name cannot drift into three answers.
      sessionLabel(row){ return window.RepoSessionsCache?.labelOf?.(row) || ''; },

      sessionOutcome(n){
        if (!n || n.kind === 'stub') return 'stub';
        const states = (n.children || []).map(b => this.branchState(b));
        // First match wins, and the order IS the precedence argued above.
        for (const s of ['ready', 'draft', 'merged', 'closed'])
          if (states.includes(s)) return s;
        return 'none';
      },
      sessionAccent(n){
        const s = this.sessionOutcome(n);
        const rail = s === 'ready' ? 'border-success'
                   : s === 'draft' ? 'border-warning'
                   : s === 'merged' ? 'border-secondary/50'
                   : s === 'closed' ? 'border-error/50'
                   // A stub is an absence of knowledge rather than an outcome,
                   // so it takes the DASHED treatment branchAccent gives
                   // `unknown` for exactly the same reason: a broken line reads
                   // as "nothing established here" without spending a hue.
                   : s === 'stub' ? 'border-base-300 border-dashed'
                   : 'border-base-300';
        // ONLY MULTIPLES OF TEN in the fill. Measured 2026-08-19 against this
        // app's own stylesheet: /5, /15, /25 and /45 all compute to transparent,
        // so a step the build does not generate fails by rendering the OPPOSITE
        // of the intent. See branchTileAccent's note.
        return rail + (n?.row?.failures ? ' bg-warning/10' : ' bg-base-100');
      },

      // ── What the session SAID it left, beside what became of its branches ─
      //
      // The rail above is a rollup of GitHub: what happened to the branches.
      // This is the session's own closing state, the marker the conventions
      // end a reply with (CONVERSATION.md, "Closing state"), read off the record
      // by RepoSessionsCache.closingState and carried on the row as a key.
      //
      // The two disagree usefully and that is the whole reason it is here. A
      // session whose branch merged can still close 🟢 with work named for the
      // next go, and a finished session that opened no PR at all closes ⚫,
      // every workstream trivially merged or closed, under a rail that has
      // nothing to say. The rail answers "what shipped"; this answers
      // "does this still want me", which is the question a list of sessions is
      // actually scanned with.
      //
      // A GLYPH, not a colour, and that is deliberate on a row that already
      // spends its colour twice (the rail on outcome, the fill on failures).
      // It is a third channel rather than a third hue, and it is the SAME
      // glyph the reply itself ended with, so the legend is the chat the
      // reader already saw rather than anything to learn here.
      //
      // READ FROM kits/closing-state.js, NOT KEPT HERE. This table was the
      // glyph-and-gloss half of a vocabulary whose other half (the pattern and
      // the glyph-to-key map) lived in repo-sessions-cache; the kit exists to
      // end that, so keeping a byte-copy here would be the split with an extra
      // step. Held by closing-state.test.mjs, which reads this file.
      //
      // A getter and not a field: the kit loads on the same chain this
      // component does, so a field would be evaluated before it is there. The
      // cache is per component instance and the kit's tables never change
      // after load; with the kit absent every consumer already falls back
      // through `|| []`.
      get SESSION_STATE(){
        const CS = window.ClosingState;
        if (!CS) return {};
        if (!this._sessionState) {
          this._sessionState = Object.fromEntries(
            Object.keys(CS.GLYPH).map(k => [k, [CS.GLYPH[k], CS.GLOSS[k]]]));
        }
        return this._sessionState;
      },
      _sessionState: null,
      // The glyph, or the ABSENCE, which the row draws too and which the slot
      // could not say when it was a span. Two absences and they are different
      // claims: a session that closed no stretch of work in the convention's
      // shape, and a row the crawl has not re-read since the field landed. The
      // Counts histogram already draws them as – and ?, so the row borrows
      // that vocabulary rather than inventing a second one, and the pane's
      // backfill line names the ? in prose.
      //
      // Faint, and that is the point of drawing them at all: the column stays
      // a column of states, the empty slots stop being a live target with
      // nothing in it, and the two reasons a slot is empty stop being one.
      sessionStateMark(row){
        const m = (this.SESSION_STATE[row?.state] || [])[0];
        if (m) return m;
        // ◌ RATHER THAN ?, and the glyph is the argument: every state in the
        // vocabulary is a filled circle, so an EMPTY circle reads as one that
        // has not been filled in yet, in the same family and at a glance. A
        // question mark reads as a loading spinner that never resolves, which
        // is how it was read the first time it shipped, and it is the wrong
        // shape for the claim: nothing is in flight, the row simply has not
        // been re-read since the field landed.
        return this.sessionRowBehind(row) ? '◌' : '–';
      },
      sessionRowBehind(row){
        const V = window.RepoSessionsCache?.ROW_V;
        return !!(V && row?.v && row.v !== V);
      },

      // What the reply card calls itself, which is a claim about FIDELITY and
      // not decoration. Two states now that the cap is gone: a schema-1-to-3
      // record never held the assistant's prose, so what comes back is the
      // recorder's 500-character tail of the final turn, and everything else
      // is the closing reply entire.
      replyLabel(row){
        return row?.replyCut === 'tail' ? 'final turn, tail only' : 'closing reply';
      },

      // ── Numbering the transcript, backwards ─────────────────────────────
      // Every turn carries the EXCHANGE it belongs to, so an assistant turn
      // reads as "still inside 7" rather than getting a number of its own; the
      // header's count is user turns and the two have to agree.
      //
      // COUNTED FROM THE END, and it stays that way now that the card holds
      // the whole conversation. It was written for a card that held the last
      // TURNS_KEPT turns and so was missing the MIDDLE, where forward
      // numbering ran 1, 2, 3 across a gap and landed every later turn short.
      // With nothing dropped the two directions agree, and backwards is still
      // the one that cannot drift: `total` comes off the ROW (`exchanges`),
      // counted by the recorder, and the last user turn is `total` by
      // construction however that count and this list disagree. Forward
      // numbering would put any disagreement at the END, on the closing
      // exchange, which is the one a reader is looking at.
      //
      // `total` is floored at what the card is holding: a row summarised
      // before the field existed reports 0, and a numbering that ran past its
      // own total would be the one arithmetic a reader can check at a glance.
      numberTurns(turns, count){
        const users = turns.filter(t => t.role === 'user').length;
        const total = Math.max(count || 0, users);
        let seen = 0;
        for (let i = turns.length - 1; i >= 0; i--) {
          if (turns[i].role === 'user') seen++;
          turns[i].n = Math.max(1, total - seen + (turns[i].role === 'user' ? 1 : 0));
          turns[i].nTotal = total;
        }
        if (turns[0]) turns[0].n = 1;
        // The ask each turn answers, carried on the turn so the header can
        // name it without walking the list on every scroll frame. A user turn
        // is its own, which is what makes the header stable through an
        // exchange rather than blanking on the reply.
        let ask = '';
        for (const t of turns) {
          if (t.role === 'user') ask = String(t.md || '').replace(/\s+/g, ' ').trim();
          t.asked = ask;
        }
        return turns;
      },

      replyTurns(row){
        const out = [];
        const ask = String(row?.ask || '').trim();
        // `at` is the address of this turn in the RECORD, which is what a tap
        // trades for the whole text: the ask is the record's opening_ask, a
        // scroll-back turn is index i of the kept window, and the reply is
        // already whole so it has none.
        if (ask) out.push({ role: 'user', md: ask, ts: row.askAt || '', at: ['ask', 0] });
        (row?.turns || []).forEach(([k, t, ts, dropped], i) => {
          out.push({ role: k === 'u' ? 'user' : 'assistant', md: String(t || ''),
                     ts: ts || '', dropped: dropped || 0, at: ['turn', i] });
        });
        const reply = String(row?.reply || '').trim();
        if (reply) {
          out.push({
            role: 'assistant', md: reply, ts: row.replyAt || '', at: ['reply', 0],
            // The one place the card says something the deck would not: which
            // fidelity this text is. A 500-character recorder tail and a whole
            // closing reply are not the same claim, and the label is what says
            // so where the prose cannot. The role is NOT in it: dense mode
            // keeps the icon beside the label and the indent under it, so a
            // "Assistant · closing reply" lead would name the role twice on
            // the one turn that already has the most to say for itself.
            label: this.replyLabel(row),
          });
        }
        return this.numberTurns(out, row?.exchanges);
      },
      // Which slide holds the moment the reader tapped. Pure, and taking the
      // groups rather than the record, because the grouping rule is
      // session-render's (a slide starts at a user turn) and deriving it a
      // second time here is how a tick and the slide it opens come apart.
      //
      // The LAST group that began at or before the instant, so a tapped
      // assistant turn lands on the exchange it belongs to rather than the one
      // after it. No instant, no answer: the deck opens where it would anyway.
      deckSlideAt(groups, atMs){
        if (!atMs || !groups?.length) return undefined;
        let start = 0;
        groups.forEach((g, i) => {
          const first = Date.parse(g.find(x => x.at)?.at || '') || 0;
          if (first && first <= atMs) start = i;
        });
        return start;
      },



      _records: {},
      // One read per session record per page, shared by the detail, the
      // prose cards and anything else that wants the record whole.
      async readRecord(row){
        if (!window.SessionRecord) await gh.load('kits/session-record.js');
        return this._records[row.id] ||= await window.SessionRecord.read(this.registry(),
          window.RepoSessionsCache.pathOf(row), { archive: true });
      },
      // `o.at` is an INSTANT rather than a slide number, because the caller
      // that has one (a turn on the transcript card) knows when the turn was
      // said and cannot know which slide holds it until session-render is
      // loaded and the record is read. Both happen here, so the resolution
      // happens here too.
      //
      // Tapping a session's cards opens its conversation in one move: read the
      // record, then hand it to the deck. The renderer's kits load on first use,
      // each reaching the one above it.
      async openSession(row, o = {}){
        if (this.sessionDetailLoading) return;
        this.sessionDetailLoading = true;
        this.sessionDetailErr = '';
        this.openSessionId = row.id;
        try {
          await this.readRecord(row);
          this.sessionDetail = this._records[row.id];
          if (!window.sessionRender){
            await gh.load('kits/swipe-deck.js');
            await gh.load('kits/chat-render.js');
            await gh.load('kits/session-render.js');
            // Last: the exporter reads session-render.
            await gh.load('kits/session-export.js');
          }
          const SR = window.sessionRender;
          const start = o.at && SR.turns && SR.groups
            ? this.deckSlideAt(SR.groups(SR.turns(this.sessionDetail)), o.at)
            : o.start;
          // RETURNED, so a caller can tell an open from a failure: openTurnDeck
          // suppresses the card's dismissal while the deck is up and has to
          // know when there is no deck to suppress it for.
          return await SR.open(this.sessionDetail,
            { ...(Number.isInteger(start) ? { start } : {}),
              ...(this.sessionDiscussion ? { find: this.activityQuery.trim() } : {}),
              ...(o.onClose ? { onClose: o.onClose } : {}) });
        } catch(e){
          this.sessionDetailErr = 'Could not open ' + row.id + ': ' + window.GH.why(e);
        } finally { this.sessionDetailLoading = false; }
      },
      // ── The session deck: the pane's own swiper ──────────────────────────
      //
      // The counterpart of openBranchDetail: one slide per session, each
      // mounting the sessionBrief component in this shell's Alpine, swiping
      // through the list the reader tapped in from.
      sessionDeck: null,   // { rows, i }: the list as tapped, frozen, and the position
      _sDeck: null,
      // The strip (kits/linked-swiper.js) that shows the open session beside
      // or under its list on the List and Table tabs, in place of _sDeck, as
      // the Branches pane's strip does; sessionStrip shows its markup.
      sessionStrip: false,
      _sStrip: null,
      _sStripKeys: null,
      // Each strip row's rail, read off the list's nodes as the strip opens.
      sessionStripAccent: {},
      // The strip's rows, set once as it opens: the slides rewrite
      // sessionDeck as they settle, and a list bound to it redrew each time.
      sessionStripRows: [],

      // The sequence to swipe through: the records the visible list is showing,
      // in the order it shows them. Stubs are excluded rather than rendered as
      // empty slides, since a stub is a session with no record and there is
      // nothing for a brief to read.
      get sessionDeckRows(){
        return this.sessionNodes.filter(n => n.kind === 'record' && n.row).map(n => n.row);
      },
      get sessionDeckRow(){
        return this.sessionDeck ? this.sessionDeck.rows[this.sessionDeck.i] : null;
      },

      // `replace`: the open names no new place, so it takes no history entry.
      // From the list, the strip's open pushes one and Back closes it.
      openSessionDetail(row, siblings, { replace = false } = {}){
        if (!row) return;
        const wasOpen = !!this.sessionDeck;
        if (!wasOpen && this.sessionStripHere()) keepListPlace(this.$refs?.sessionCards);
        this.dropSessionStrip();
        // Opening REPLACES an open deck rather than stacking a second one, for
        // the reason openBranchDetail states at length: two decks of the same
        // kind is not a level, it is the same level twice, and the reader would
        // have to Back through one they never asked for. drop() tears it down
        // without touching history and the replacement reuses its entry.
        const replacing = !!this._sDeck;
        if (this._sDeck) { const old = this._sDeck; this._sDeck = null; old.drop(); }
        const rows = [...(siblings && siblings.length ? siblings : this.sessionDeckRows)];
        const i = rows.findIndex(r => r.id === row.id);
        // A row the visible list does not hold (a deep link into a scope the
        // filter hides) still opens, as a list of one. A link that resolves to
        // nothing is worse than a link with nowhere to swipe.
        const compact = !this._openCard?.pane && !this._openCard?.at && !Number.isInteger(this._openCard?.start)
          && this.sessionDiscussion && !!this.activityQuery.trim();
        const find = String(this._openCard?.find ?? (compact ? this.activityQuery : '')).trim();
        const deckRows = i >= 0 ? rows : [row];
        const finds = compact ? { ...Object.fromEntries(deckRows.map(r => [r.id, this.activityQuery.trim()])), [row.id]: find }
          : find ? { [row.id]: find } : {};
        this.sessionDeck = { rows: deckRows, i: Math.max(i, 0), find, finds, compact };
        this.listenRowKeys();
        if (this.sessionStripHere()) this.stampSession({ push: !replace && !wasOpen && !replacing });
        this.mountSessionDeck(replacing || replace);
      },


      // ── The session strip ────────────────────────────────────────────────
      // Whether an open shows the strip: the Sessions pane's List or Table.
      // An open over another tab (Programs, Repos, Compactions) or another
      // pane is the takeover.
      sessionStripHere(){ return this.tab === 'sessions' && this.sessionLayoutTab; },
      // Tears the strip down and empties its card, which lets Alpine destroy
      // the session views in it, and drops the globals its slides held.
      dropSessionStrip(){
        const s = this._sStrip;
        if (!s && !this.sessionStrip) return;
        this._sStrip = null;
        this.sessionStrip = false;
        this.sessionStripRows = [];
        if (s) s.destroy();
        this.$refs?.sStripCard?.replaceChildren();
        for (const k of this._sStripKeys || []) if (k) delete window[k];
        this._sStripKeys = null;
        if (this.sessionTab === 'table') this.$nextTick(() => { try { this.tabulator?.redraw?.(); } catch {} });
      },


      // What the header says about a row: its own name, day, id and Claude
      // session link, and what the slide has read where the row has none.
      sessionChrome(i){
        const r = (this.sessionDeck?.rows || [])[i];
        if (!r) return {};
        const m = SLIDE_META.get(r.id), agent = r.agent || m?.agent;
        return {
          // A record has no title of its own, so its report names it by the
          // opening ask, a sentence; the row's own label holds unless there is
          // none.
          title: this.sessionLabel(r) || m?.title || r.id,
          subtitle: [r.day, r.id].filter(Boolean).join(' · '),
          icon: 'ph-terminal-window',
          // w-3.5, not the kit's default w-6: the mark stands among the
          // header's text-base glyphs, which draw 11 to 12px.
          link: agent ? { href: agent, title: 'Open this session in Claude Code', icon: 'ph-terminal-window',
                          svg: window.claudeMark?.svg?.({ cls: 'w-3.5 h-3.5 shrink-0' }) } : null,
        };
      },

      closeSessionDetail(){
        const d = this._sDeck;
        const strip = this.sessionStrip;
        this.dropSessionStrip();
        if (d) d.close();
        else { this.sessionDeck = null; this.stampSession(); }
        if (strip) {
          // A strip closed in place leaves no mark on the list's entry.
          try { if (window.history.state?.wtStrip) window.history.replaceState(null, '', location.href); } catch {}
          restoreListPlace(this);
        }
      },

      restoreSession({ id = '', find = '', pane, at, card } = {}){
        find = String(find || '').trim();
        // Back from an exchange leaves the parent brief in place. Forward
        // from the list reconstructs the brief without pushing another entry.
        // Back from a strip closes it, as All sessions does.
        if (!id) {
          if (this._sDeck) this._sDeck.drop();
          if (this.sessionStrip) { this.dropSessionStrip(); restoreListPlace(this); }
          this.sessionDeck = null; this._openCard = null;
          return;
        }
        if (this.sessionDeckRow?.id === id && this.sessionDeck?.find === find) return;
        // A session the strip holds: the strip moves there.
        const held = this.sessionStrip && !this._sDeck ? (this.sessionDeck?.rows || []).findIndex(r => r.id === id) : -1;
        if (held >= 0) { this._sStrip?.pick(id, 'restore'); return; }
        const start = parseInt(card, 10);
        this._openCard = { find,
          ...(SESSION_PANES.includes(pane) ? { pane } : {}),
          ...(at ? { at } : {}),
          ...(Number.isInteger(start) ? { start } : {}) };
        const row = this.sessionDeckRows.find(r => r.id === id)
          || this.allSessionRows.find(r => r.id === id) || { id };
        this.openSessionDetail(row, undefined, { replace: true });
      },

      // ── The session swiper's address ─────────────────────────────────────
      // `&session=<id>` while it is open, dropped when it closes, so Back
      // leaves the deck rather than the view. The id alone is the whole spec:
      // it is the record's filename stem and every surface that resolves a
      // session takes it, pages/session.html's #id= included.
      stampSession(o){
        const id = this.sessionDeckRow?.id || '';
        window.__app?.setSession?.(id, this.sessionDeck?.find || '', this.sessionDeck?.places?.[id], ...(o ? [o] : []));
      },
      // Consume a `&session=` on the first load that has rows to match against.
      // Same two-lookup shape openDetailFromUrl uses and for the same reason:
      // the upgrade guard asks whether the VISIBLE list now holds this session,
      // since a sequence to swipe through is exactly what the visible list is,
      // and the open asks for the best row anyone has. Collapsing them would
      // re-open the deck on every stamp of its own address.
      _sessionFromUrl: false,
      _openCard: null,
      // Take a `&list=` once, and light its scope.
      //
      // It runs from inside openSessionFromUrl because both keys are read off
      // one address and the ORDER matters: the deck's sequence is the visible
      // list, so a `&session=` opened before the list became the scope would
      // swipe whatever Day happened to hold. Once only, so a reader who steps
      // to another scope is not dragged back by the next stamp of the address.
      //
      // A list alone lands on the LIST rather than opening the first record.
      // The list is its own presentation, and it answers the questions a
      // reader has on arrival, how many and which, that a takeover opened over
      // the top of nothing cannot. Adding `&session=` to the link is how an
      // author asks for the deck instead, and that key already means exactly
      // this on every other session address.
      _listFromUrl: false,
      takeSessionListFromUrl(){
        if (this._listFromUrl || !this.sessionListActive) return;
        this._listFromUrl = true;
        this.sessionScope = 'list';
      },
      openSessionFromUrl(){
        this.takeSessionListFromUrl();
        const id = addressRecord('sessions', 'session');
        if (!id) return;
        const inList = this.sessionDeckRows.find(r => r.id === id);
        if (this._sessionFromUrl) {
          if (!this.sessionDeck || this.sessionDeck.rows.length > 1 || !inList) return;
          if (this.sessionDeckRow?.id !== id) return;
        }
        this._sessionFromUrl = true;
        // The two keys pages/session.html would take, so one address opens the
        // session here or there. `&card=` is the session's answer to the branch
        // side's `&file=`: it makes ONE exchange addressable, which is what a
        // caption pointing at the moment a decision was made needs.
        const p2 = new URLSearchParams(location.search);
        // `&itemtab=` and `&at=` are the app's own keys for the panel's tab
        // and turn (docs/APP.md); `&pane=` still lands, as the page's key.
        const pane = p2.get('itemtab') || p2.get('pane'), card = parseInt(p2.get('card'), 10);
        const at = (p2.get('at') || '').trim();
        const find = (p2.get('find') || '').trim();
        if (SESSION_PANES.includes(pane) || at || Number.isInteger(card) || find) {
          this._openCard = { ...(SESSION_PANES.includes(pane) ? { pane } : {}),
                             ...(at ? { at } : {}),
                             ...(Number.isInteger(card) ? { start: card } : {}),
                             ...(find ? { find } : {}) };
        }
        const row = inList || this.allSessionRows.find(r => r.id === id) || { id };
        this.openSessionDetail(row, undefined, { replace: true });
      },

      get activityBusy(){ return !!window.__app?.activityRefreshing; },

      // ── Crawl progress, for whichever pane is watching ───────────────────
      // A crawl runs for tens of seconds across every estate repo, or every
      // stale session record, so the bare spinner these replaced said only
      // "something is happening". They read the shell's progress channel, a
      // slot per cache key, and answer the two questions worth answering: how
      // far along, and what is it looking at.
      //
      // The verb and the unit ride with the numbers, since only the crawl knows
      // whether it is on the quick pass or the scan true-up, or counting
      // repos rather than session records. So these take a key and decode
      // nothing; the same three feed the State view's rows.
      //
      // Items finished over items total is the WHOLE measure. No fraction is
      // estimated for the ones in flight: per-item cost varies by an order of
      // magnitude (a repo with 30 scanable branches against one with two), so
      // a smoothed bar would be a guess dressed as a reading.
      crawl(key){ return window.__app?.crawlProgress?.[key] || null; },
      // Before the member list resolves there is no denominator, and saying so
      // beats showing "0 of 0".
      crawlLabel(key){
        let p = this.crawl(key);
        if (!p && key === 'sessions' && window.__app?.activityGroupRefreshing) {
          p = this.crawl('activity');
        }
        if (!p) return '';
        return p.verb + (p.total ? ` · ${p.done} of ${p.total} ${p.unit}` : '');
      },
      // Everything in flight, short-named. The pools run several at once, so
      // this is a list, not a subject: naming one would misdescribe the crawl.
      // Empty for a crawl that fans out unpooled, where naming every repo at
      // once is not a reading.
      crawlActive(key){
        return (this.crawl(key)?.active || []).map(r => r.split('/').pop().replace(/\.json$/, '')).join(', ');
      },
      // Items finished over items total.
      crawlPct(key){
        const p = this.crawl(key);
        return p?.total ? Math.round(p.done / p.total * 100) : 0;
      },

      // ── Findings beside their subjects ──────────────────────────────────
      // Read through kits/findings.js: a line under the row and a count on the
      // card, each routing to the Tending view, where a finding is handled.
      get openFindings(){
        const notes = this.noteItems;
        if (findingsMemo && findingsMemo.notes === notes) return findingsMemo.list;
        const list = window.Findings ? window.Findings.fold(notes).filter(f => f.open) : [];
        findingsMemo = { notes, list, onBranch: window.Findings?.onBranch(list) };
        return list;
      },
      rowFindings(r){
        return this.openFindings.length ? findingsMemo.onBranch(r.repo, r.name, [r.pr?.number, r.prLast?.number]) : [];
      },
      openFinding(f){ window.__app?.goTending?.({ item: f.id }); },

      // ── The branch list: every branch the crawl knows about ──────────────
      // Unioned by repo+name, freshest first, carrying the scan's `group`
      // ('active' | 'landed' | 'stranded') and its open PR when one matches
      // (pr.head === branch), so the row's link cluster reaches the PR and the
      // authoring session with no extra fetch.
      //
      // The whole list, landed branches included; `branchScope` narrows it.
      //
      // MEMOISED on the activity entries' identity plus a revision that a change
      // of the declared authors bumps. Alpine re-evaluates
      // a getter on every access inside every effect, and this one is read by
      // a dozen others (three bindings per Repos card through abandonedByRepo,
      // the scope chips, the Sessions tabs, the session tree), so a 15-card grid
      // rebuilt and sorted every branch row some 45 times per render.
      _activityRev: 0,
      get allBranchRows(){
        const act = this.activity, rev = this._activityRev;
        if (branchRowsMemo && branchRowsMemo.act === act && branchRowsMemo.rev === rev) return branchRowsMemo.rows;
        const rows = this.buildBranchRows();
        branchRowsMemo = { act, rev, rows };
        return rows;
      },
      buildBranchRows(){
        const out = [];
        for (const [repo, e] of Object.entries(this.activity)){
          const def = e.defaultBranch || 'main';
          const prByHead = new Map((e.openPRs || []).filter(p => p.head).map(p => [p.head, p]));
          // The any-state index beside the open one. Two maps rather than one
          // merged shape because they answer different questions and only one
          // of them is "open work": `pr` stays the OPEN PR (the scope filter,
          // the guide body, and the ahead/behind compare all mean that one),
          // and `prLast` is what became of the branch.
          const lastByHead = new Map((e.branchPRs || []).filter(p => p.head).map(p => [p.head, p]));
          const reach = e.prReach || '';
          const seen = new Set();
          for (const b of (e.scan?.branches || [])){
            if (b.name === def) continue;
            const pr = prByHead.get(b.name) || null;
            seen.add(b.name);
            // `first` (the branch's oldest unique commit) comes from whichever
            // compare the crawl ran: the PR head's when there is a PR, the
            // scan's otherwise. A recent branch is not scanned, so a row
            // that is here on its PR alone takes the PR's.
            out.push({ repo, def, name: b.name, date: b.date || '', subject: b.subject || '', pr,
                       prLast: lastByHead.get(b.name) || null, prReach: reach,
                       group: b.group || '',
                       // The scan's own evidence, carried through from the
                       // cache: of the paths this branch uniquely touched, how
                       // many hold bytes that exist on the default branch now.
                       // It is what makes a Landed row actionable rather than
                       // a claim, and the crawl already stored it.
                       // All THREE counts, since landed plus differs plus
                       // missing is the touched total and a chip showing two of
                       // them invited a subtraction that was never claimed.
                       nUnique: b.nUnique || 0, nLanded: b.nLanded || 0,
                       nMissing: b.nMissing || 0, nDiffers: b.nDiffers || 0,
                       missingPaths: b.missingPaths || [],
                       noBase: !!b.noBase,
                       // The crawled tip, lent to the branch view so it can
                       // address this branch's tree by SHA.
                       sha: b.sha || '',
                       // What the branch changed and in what way, off whichever
                       // compare the crawl already ran: the PR's, or the
                       // scan's own. Both carry a status and a line count per
                       // file, so the split costs nothing to keep.
                       stats: pr?.stats ?? b.stats ?? null, nFiles: pr?.nFiles ?? null,
                       // The pages, from whichever compare the crawl ran. The
                       // PR's is preferred for the same reason its stats are:
                       // a branch with an open PR is compared on every crawl
                       // that sees it move, while the scan reaches older
                       // branches on a budget.
                       pages: pr?.pages ?? b.pages ?? [],
                       first: pr?.firstDate || b.firstDate || '',
                       // Sessions the branch was worked across, newest first.
                       // The crawl resolves them exactly from the compare it
                       // already runs; `session` is the one the icon opens.
                       ...this.rowSessions(b, pr),
                       assistant: window.assistantMark?.classify?.({ name: b.name, repo, session: b.session || pr?.session, subject: b.subject || pr?.title, pr }) || 'unknown',
                       ahead: pr?.aheadBy ?? b.aheadBy ?? null, behind: pr?.behindBy ?? b.behindBy ?? null });
          }
          // An open PR whose branch was not in the scan (a fresh push, or one
          // beyond the scan cap) is still open work, so surface it directly.
          for (const p of (e.openPRs || [])){
            if (!p.head || p.head === def || seen.has(p.head)) continue;
            // The crawl classifies what its scan reached, so a branch missing
            // from it is one the scan never got to: a fresh push, or one past
            // the cap. With an open PR against it, `active` is the honest read.
            out.push({ repo, def, name: p.head, date: p.updatedAt || '', subject: p.title || '', pr: p,
                       prLast: lastByHead.get(p.head) || null, prReach: reach,
                       group: 'active',
                       // Same shape as a scanned row, all zero: the scan
                       // never reached this branch, and nUnique 0 is what hides
                       // the verdict chip rather than showing a measured zero.
                       nUnique: 0, nLanded: 0, nMissing: 0, nDiffers: 0,
                       missingPaths: [], noBase: false, sha: p.headSha || '',
                       stats: p.stats ?? null, nFiles: p.nFiles ?? null, pages: p.pages || [],
                       first: p.firstDate || '',
                       ...this.rowSessions(null, p),
                       assistant: window.assistantMark?.classify?.({ name: p.head, repo, session: p.session, subject: p.title, pr: p }) || 'unknown',
                       ahead: p.aheadBy ?? null, behind: p.behindBy ?? null });
          }
        }
        return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      },

      branchScope: 'active',
      // The Branches view's layout: Cards, or the Table (&tab=table). The
      // shell owns the address (branchesTab), as it does the Sessions tab.
      branchTab: window.__app?.branchesTab === 'table' ? 'table' : 'cards',

      // The reader's window, off the shell so the URL is the state, rather
      // than a second copy to keep in sync.
      // 0 means NO window. The default lives in the shell, which owns the
      // reader's controls and the URL; without a shell (a unit test against the
      // component alone) there is no reader and so no window, rather than a
      // silent 7 that would narrow rows the test never asked to narrow.
      get branchWindow(){ return window.__app?.branchWindow || 0; },
      // Undated rows return -1 so they pass every window. The crawl classified
      // them active on some other basis, and "we could not date it" is not
      // evidence that it is old: excluding it would hide exactly the row a
      // reader most needs to look at.
      daysOf(r){
        const t = Date.parse(r.date || '');
        return Number.isFinite(t) ? (Date.now() - t) / 864e5 : -1;
      },
      inWindow(r){ const w = this.branchWindow; return !w || this.daysOf(r) <= w; },
      // ── What the session side can actually say ────────────────────────
      // Built ONCE per pass and handed to `inScope`, not rebuilt inside it:
      // the chips call that predicate 441 rows times seven scopes, and a Set of
      // 270 session URLs per call is 833,000 inserts to answer a question that
      // does not change between them.
      //
      // Maps rather than Sets because sessionTree wants the record and this
      // wants only whether there is one. Two readers, one derivation, which is
      // the whole point: a scope that disagreed with the tree about which
      // branches have a record would be a second answer to one question.
      get sessionReach(){
        const agents = new Map(), branches = new Map();
        for (const r of this.allSessionRows){
          if (r.agent) agents.set(r.agent, r);
          for (const x of r.repos || []){
            const k = this.sessionRepoName(x) + ' ' + x.branch;
            if (x.branch && x.branch !== 'main' && !branches.has(k)) branches.set(k, r);
          }
        }
        return { agents, branches };
      },
      // Whether a session RECORD stands behind this branch. A branch whose
      // commit trailer names a session the store never kept is not sessionless:
      // it had one, and the recorder's window has passed over it. The Sessions
      // pane draws that as a stub, an eight-character id with no ask, no reply
      // and no closing state, so everything readable about the branch comes
      // from the branch row itself.
      branchHasRecord(r, reach){
        const R = reach || this.sessionReach;
        for (const u of r.sessions || []) if (R.agents.has(u)) return true;
        return R.branches.has(this.repoShort(r.repo) + ' ' + r.name);
      },
      inScope(r, scope, reach){
        if (scope === 'all') return true;
        // THE SET THE SESSIONS PANE CANNOT DESCRIBE, which is this pane's own
        // answer to why it exists. Not a scan group and not a PR state: a fact
        // about the OTHER pane's reach.
        if (scope === 'unrecorded') return !this.branchHasRecord(r, reach);
        if (scope === 'open') return !!r.pr || r.group === 'stranded';
        // PR state, not a scan group, and at any age: a branch abandoned in
        // May is exactly as abandoned as one abandoned yesterday, so the window
        // does not narrow this any more than it narrows Open.
        if (scope === 'abandoned') return this.branchState(r) === 'closed';
        if (scope === 'found') return this.rowFindings(r).length > 0;
        // Recent alone is narrowed by the window: it is the scope that asks
        // about time, and the only one a date filter does not distort.
        if (scope === 'active') return r.group === 'active' && this.inWindow(r);
        return r.group === scope;
      },
      // ── WHAT THE BRANCH READING DOES NOT COVER ───────────────────────────
      //
      // The crawl has stored `scanned`, `older` and `truncated` since the cache
      // existed, and nothing on this page has ever read them. So every count on
      // the row above described a WINDOW while reading as a census, which is
      // exactly the failure the row's own "wider than the branch" caveat exists
      // to prevent one level down.
      //
      // Three limits, and they are different in kind, so the line names each
      // rather than summing them:
      //
      //   pending    the budget ran out before deriving these. Falls to zero
      //              over quiet crawls, so it is progress, not a ceiling.
      //   horizon    `keep` cut these, so they have no row at all. A setting.
      //   by name    the branch WALK hit its own cap and cut ALPHABETICALLY,
      //              which is the one that makes the other two meaningless:
      //              a sample chosen by name is not a recency window, so
      //              "the freshest N" would be a false sentence about it.
      //
      // Silent when every repo is fully covered, which is the ordinary case for
      // a small repo and the state the whole estate should reach.
      get branchReach(){
        let pending = 0, horizon = 0, unscanned = 0;
        const byName = [];
        for (const [repo, a] of Object.entries(this.activity || {})){
          const sc = a?.scan;
          if (!sc) continue;
          pending += sc.pending || 0;
          horizon += sc.beyondHorizon || 0;
          // `listOrdered === false` is a walk that cut by name; null is a cache
          // written before the field existed, and says nothing either way.
          if (sc.listCapped && sc.listOrdered === false) byName.push(this.repoShort(repo));
        }
        for (const r of this.allBranchRows) if (!r.group) unscanned++;
        return { pending, horizon, unscanned, byName,
                 any: !!(unscanned || pending || horizon || byName.length) };
      },
      get branchReachNote(){
        const r = this.branchReach;
        const parts = [];
        if (r.unscanned) parts.push(r.unscanned + ' without a verdict');
        if (r.pending) parts.push(r.pending + ' waiting on the next crawl');
        if (r.horizon) parts.push(r.horizon + ' past the stored horizon');
        if (r.byName.length) parts.push('and in ' + r.byName.join(', ')
          + ' the branch list itself was cut alphabetically, not by date');
        return parts.join(', ');
      },
      // The Activity query over the branch list: repo, branch name, the tip's
      // subject, and the PR's number and title, open or last. The one field a
      // reader most often has in hand is the name off a session link, which is
      // why this pane needed a query at all. Outermost, like the other panes,
      // so the chips below recount against what it leaves.
      branchMatches(r, q){
        const pr = (p) => p ? ['#' + p.number, p.title] : [];
        return window.hasWords(q)(r.repo, r.name, r.subject, pr(r.pr), pr(r.prLast));
      },
      get queriedBranchRows(){
        const q = this.activityQuery.trim();
        if (!q) return this.allBranchRows;
        return this.allBranchRows.filter(r => this.branchMatches(r, q));
      },

      // What the view shows: the full list narrowed to the chosen scope.
      // Kept while its inputs stand, and for a minute, since a window ends now.
      get openBranches(){
        const scope = this.branchScope, unrecorded = scope === 'unrecorded';
        return memo('openBranches', [Alpine.raw(this.allBranchRows), this.activityQuery.trim(), scope, this.branchWindow,
          unrecorded && Alpine.raw(this.sessionRows_), scope === 'found' && Alpine.raw(this.openFindings), Math.floor(Date.now() / 60000)], () => {
          const reach = unrecorded ? this.sessionReach : null;
          return this.queriedBranchRows.filter(r => this.inScope(r, scope, reach));
        });
      },

      // One branch row by identity, looked up past the scope, the window and
      // the repo filter. A LINK that names a branch is not a claim about what
      // the reader is currently looking at, so resolving it through `openRows`
      // answered the wrong question: the default scope is Recent inside a
      // one-day window, and an open PR from last month sits outside it. The
      // takeover then fell back to a bare {repo, name}, which carries no
      // default branch (so its compare asked for `compare/...branch` and
      // 404'd) and no sessions (so the Claude mark had nothing to render).
      // Measured on web-tools #293, whose cached PR row held the session all
      // along. A row genuinely absent from the cache still returns null, and
      // the callers keep their bare fallback for it.
      branchRowFor(repo, name){
        return this.allBranchRows.find(r => r.repo === repo && r.name === name) || null;
      },
      // The default branch a row is measured against. `def` rides every row
      // allBranchRows builds; this is for the rows nothing built.
      defOf(repo){ return this.activity?.[repo]?.defaultBranch || 'main'; },

      // ── Assistant filter ──────────────────────────────────────────────────
      // Parallel to openRepoFilter: narrows openRows to a single assistant or human.
      openAssistantFilter: '',
      get openAssistants(){
        const by = new Map();
        for (const r of this.openBranches) {
          const a = this.branchAssistant(r);
          by.set(a, (by.get(a) || 0) + 1);
        }
        return [...by.entries()]
          .map(([key, count]) => ({
            key,
            count,
            label: window.assistantMark?.label?.(key) || window.assistantMark?.LABEL?.[key] || (key.charAt(0).toUpperCase() + key.slice(1))
          }))
          .sort((a, b) => (b.count - a.count) || a.label.localeCompare(b.label));
      },
      get activeAssistantFilter(){
        const f = this.openAssistantFilter;
        return f && this.openAssistants.some(a => a.key === f) ? f : '';
      },

      // ── Repo filter ──────────────────────────────────────────────────────
      // `openBranches` is the scoped list, so the tab badge and the empty state
      // count the scope; `openRows` narrows it further to one repo.
      openRepoFilter: '',
      // The chips: repos that actually have open rows, busiest first, ties by
      // name. Derived from the list rather than from estate membership, so a
      // repo with nothing in flight never shows a zero.
      get openRepos(){
        const by = new Map();
        for (const r of this.openBranches) by.set(r.repo, (by.get(r.repo) || 0) + 1);
        return [...by.entries()]
          .map(([repo, count]) => ({ repo, count, short: this.repoShort(repo) }))
          .sort((a, b) => (b.count - a.count) || a.repo.localeCompare(b.repo));
      },
      // The filter, but only while it still names a repo with rows. A refresh
      // can land a cache where the filtered repo has nothing open left; without
      // this the view would sit on an empty list with no chip lit to explain
      // it, so the filter lapses back to All on its own.
      get activeRepoFilter(){
        const f = this.openRepoFilter;
        return f && this.openRepos.some(r => r.repo === f) ? f : '';
      },
      get openRows(){
        let rows = this.openBranches;
        const rf = this.activeRepoFilter;
        if (rf) rows = rows.filter(r => r.repo === rf);
        const af = this.activeAssistantFilter;
        if (af) rows = rows.filter(r => this.branchAssistant(r) === af);
        return rows;
      },

      // ── The Sessions pane's tree: one act, the branches it left behind ───
      // Two caches, one tree, and the join runs on TWO keys because neither
      // reaches everything. A record carries the harness session URL (`agent`)
      // only since 2026-08-07, so 44 of 142 records can be reached from a
      // branch by nothing but the branch NAME, and 75 branch rows are placed by
      // that fallback alone.
      //
      // A branch nobody can place under a record still places under a STUB: its
      // Claude-Session commit trailer names a session whether or not a record
      // exists, so this list reaches every branch the trailers cover rather
      // than only the weeks the recorder has been running. What is left over is
      // genuinely unattributed, and the pane says so rather than dropping it.
      //
      // Keyed on the identity of its two inputs, both replaced wholesale when
      // they change: sessionRows_ by every load, allBranchRows by its own memo.
      // Reading both here keeps the dependency a render needs.
      get sessionTree(){
        const rows = this.discussionSessionRows, branches = this.allBranchRows;
        const k1 = Alpine.raw(rows), k2 = Alpine.raw(branches);
        if (treeMemo && treeMemo.rows === k1 && treeMemo.branches === k2) return treeMemo.v;
        const v = this.buildSessionTree(rows);
        treeMemo = { rows: k1, branches: k2, v };
        return v;
      },
      buildSessionTree(rows = this.allSessionRows){
        const { agents: byAgent, branches: byBranch } = this.sessionReach;

        const nodes = new Map(), orphans = [];
        const stats = { rows: 0, viaAgent: 0, viaName: 0, stub: 0, orphan: 0, placed: 0 };
        for (const r of rows){
          nodes.set('r:' + r.id, { kind: 'record', key: 'r:' + r.id, id: r.id,
                                   day: r.day || (r.started || '').slice(0, 10),
                                   // `day` is what the row DISPLAYS and `at` is
                                   // what it sorts and scopes by. They are not
                                   // the same fact: `day` is the day the
                                   // session began, and 154 of 304 rows are
                                   // still going on a later one.
                                   at: this.sessionLastAt(r),
                                   url: r.agent || '', row: r, children: [] });
        }
        for (const b of this.allBranchRows){
          stats.rows++;
          const short = this.repoShort(b.repo);
          let key = '';
          for (const u of b.sessions || []){
            if (byAgent.has(u)){ key = 'r:' + byAgent.get(u).id; stats.viaAgent++; break; }
          }
          if (!key){
            const hit = byBranch.get(short + ' ' + b.name);
            if (hit){ key = 'r:' + hit.id; stats.viaName++; }
          }
          if (!key && (b.sessions || []).length){
            const u = b.sessions[0];
            key = 's:' + u;
            stats.stub++;
            if (!nodes.has(key)) nodes.set(key, {
              kind: 'stub', key, id: u.split('session_').pop().slice(0, 8),
              // A stub has no record, so its branches ARE its clock: the newest
              // commit under it is the only evidence of when the session was
              // working. Both fields move together as more branches land on it.
              day: (b.date || '').slice(0, 10), at: b.date || '',
              url: u, row: null, children: [],
            });
          }
          if (!key){ orphans.push(b); stats.orphan++; continue; }
          const n = nodes.get(key);
          n.children.push(b);
          stats.placed++;
          if (n.kind === 'stub' && (b.date || '') > (n.at || '')) {
            n.at = b.date || '';
            n.day = n.at.slice(0, 10);
          }
        }

        // A Guardian review is Codex checking a command one of its sessions
        // asked to run. Its record names that session, whose node holds it, so
        // no list counts it as a session of its own. One whose session is not
        // among the rows keeps its own node.
        for (const [key, n] of [...nodes]) {
          const parent = n.row?.kind === 'guardian_review' && nodes.get('r:' + (n.row.parent?.short || ''));
          if (!parent || parent === n || n.children.length) continue;
          (parent.reviews || (parent.reviews = [])).push(n.row);
          nodes.delete(key);
        }

        const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
        // Children group by branch NAME, newest name first, repos alphabetical
        // inside it. A session working one name across four repos is the
        // ordinary shape here, and date order alone interleaved those repos
        // with whatever else the session touched, so one name appeared three
        // times down the stack with strangers in between. Grouping is as far as
        // this goes: each repo-branch keeps its own row, because each has its
        // own PR, its own state and its own diff, and collapsing them would
        // hide exactly the differences worth seeing.
        const groupByName = (rows) => {
          const newest = new Map();
          for (const b of rows) {
            if ((b.date || '') > (newest.get(b.name) || '')) newest.set(b.name, b.date || '');
          }
          return [...rows].sort((a, b) =>
            (newest.get(b.name) || '').localeCompare(newest.get(a.name) || '')
            || a.name.localeCompare(b.name)
            || a.repo.localeCompare(b.repo));
        };
        for (const n of nodes.values()) n.children = groupByName(n.children);
        orphans.sort(byDate);
        return {
          // BY LAST ACTIVITY, at full precision, which is the question a list
          // like this is opened with: what has been running most recently.
          // It sorted on `day` until 2026-09-04, and two things were wrong with
          // that. Day precision left every row of a day tied, so their order
          // fell to Map insertion order, which put all records ahead of every
          // stub of the same day whatever the clock said. And `day` is the
          // start day, so a session that began yesterday and was worked ten
          // minutes ago sorted under yesterday.
          //
          // `key` breaks a genuine tie, so the order is total and two reads of
          // one cache draw the same list.
          nodes: [...nodes.values()].sort((a, b) =>
            (b.at || '').localeCompare(a.at || '') || a.key.localeCompare(b.key)),
          orphans, stats,
        };
      },
      // The pane's own scope and repo chips, applied to nodes rather than to
      // records. A stub has no record to date, so the time scopes read its
      // newest branch instead.
      nodeInSessionScope(n, scope){
        // Matched on the node's id, which for a record is the record's own and
        // for a stub is a truncated agent-session id. A list names records, so a
        // stub never matches, which is the right answer: there is no record for
        // a brief to read.
        if (scope === 'list') return n.kind === 'record' && this.sessionListIds.includes(n.id);
        if (scope === 'all') return true;
        // `n.at` already IS the last-activity key for both kinds: the record's
        // last turn, or a stub's newest commit. It replaced a pair that read
        // the record's START and the stub's DAY, so the two kinds of row were
        // being measured against different clocks at different precisions.
        return this.withinSessionWindow(n.at, scope);
      },
      // The pane's time window, as a predicate on one timestamp. Lifted out of
      // nodeInSessionScope on 2026-09-14 because the orphan block needed the
      // same rule and had been drawing everything: on a Day view with none of
      // the 145 unattributed branches inside the window, all 145 were listed
      // under eight session cards that were correctly scoped. A second copy of
      // "what does Week mean" is how those two come to disagree again.
      withinSessionWindow(at, scope){
        const days = this.SCOPE_DAYS[scope] || 30;
        const t = Date.parse(at || '');
        return Number.isFinite(t) && t >= Date.now() - days * 864e5;
      },
      // A node belongs to a repo when the record worked there OR when one of
      // its branches lives there. The second half is what the flat list could
      // not say: a session whose checkout was elsewhere still left the branch.
      nodeInRepo(n, repo){
        return (n.row?.repos || []).some(x => this.sessionRepoName(x) === repo)
            || n.children.some(b => this.repoShort(b.repo) === repo);
      },
      // Memoised on every input it reads, plus the minute, since the time
      // scopes are windows ending now: a row crossing the 24-hour line drops
      // out within a minute rather than at the next unrelated change. The
      // rail's span reads this once per row tick under a scope with no window,
      // which is what made it worth keeping.
      get sessionNodes(){
        const f = this.activeSessionRepo;
        const st = this.activeSessionState;
        const scope = this.activeSessionScope;
        const tree = this.sessionTree, hits = this.sessionQueryHits;
        const listIds = scope === 'list' ? this.sessionListIds.join(',') : '';
        const standing = this.standingApart;
        const key = [scope, f, st, listIds, this.sessionTab === 'table' ? this.sessionTopic : '', this.sessionLaunched,
                     [...this.hiddenSessionRepos()].join(','), [...standing].join(','),
                     Math.floor(Date.now() / 60000)].join('|');
        if (nodesMemo && nodesMemo.key === key && nodesMemo.tree === tree && nodesMemo.hits === hits) return nodesMemo.v;
        const v = this.nodesBelowStanding(this.filterSessionNodes(tree, f, st, scope));
        nodesMemo = { key, tree, hits, v };
        return v;
      },

      // ── The programs' standing sessions ──────────────────────────────────
      // A standing session is the one whose claude.ai id a program declaration
      // in a repo's .web-tools.json names as its `session`. That is the test
      // skills/hooks/session-detail-caption.py's standing() applies, matching
      // by the id after `session_`; the declarations arrive through the
      // shell's sidebarPrograms (lib/alpineComponents/program.js,
      // Programs.rows), which the sidebar's Programs list already reads.
      // A record's key is off its claude.ai link; a stub's node key carries
      // the link it was made from.
      nodeSessionKey(n){ return window.RepoAddress.sessionId(n?.kind === 'record' ? n.row?.agent : n?.key); },
      get standingPrograms(){
        return (window.__app?.sidebarPrograms || []).filter(p => window.RepoAddress.sessionId(p.session));
      },
      // The standing sessions no program owns, declared beside the programs
      // under `standing` (Programs.standing, through the shell's
      // sidebarStanding). Membership is the declaration, never a tag: the
      // sessions' tags disagreed on 2026-12-18 (standing, standing-helper,
      // program-session, or none).
      get standingOthers(){
        return (window.__app?.sidebarStanding || []).filter(p => window.RepoAddress.sessionId(p.session))
          .map(p => ({ ...p, other: true }));
      },
      get standingAll(){ return [...this.standingPrograms, ...this.standingOthers]; },
      get standingKeys(){ return new Set(this.standingAll.map(p => window.RepoAddress.sessionId(p.session))); },
      // The standing sessions the open tab draws apart from its rows: Cards
      // gives them the Programs and Other standing sessions groups
      // (standingRows). The Table draws them as rows like any other, and so
      // does `&list=`, where the address named the rows to draw. Every count
      // over the rows leaves out the same ones (nodesBelowStanding).
      get standingApart(){
        return this.sessionTab === 'list' && this.activeSessionScope !== 'list' ? this.standingKeys : new Set();
      },
      nodesBelowStanding(nodes){
        const apart = this.standingApart;
        return apart.size ? nodes.filter(n => !apart.has(this.nodeSessionKey(n))) : nodes;
      },
      // The nodes one scope holds before the repo and state chips, which is
      // what every count on the chips and the scope menu is taken over, so a
      // count is the number of rows its press leaves. Memoised as sessionNodes
      // is, one entry per scope and launched value.
      scopedNodes(scope = this.activeSessionScope, launched = this.sessionLaunched){
        const tree = this.sessionTree, hits = this.sessionQueryHits;
        const sig = [this.sessionTab === 'table' ? this.sessionTopic : '', [...this.hiddenSessionRepos()].join(','),
                     [...this.standingApart].join(','), this.sessionListIds.join(','), Math.floor(Date.now() / 60000)].join('|');
        if (!scopeMemo || scopeMemo.sig !== sig || scopeMemo.tree !== tree || scopeMemo.hits !== hits)
          scopeMemo = { sig, tree, hits, by: new Map() };
        const key = scope + '|' + launched;
        if (!scopeMemo.by.has(key)) scopeMemo.by.set(key, this.nodesBelowStanding(
          this.filterSessionNodes(tree, '', '', scope, true, undefined, launched)));
        return scopeMemo.by.get(key);
      },
      // Which standing session started a session, walking up the `spawned`
      // lists in the index (a parent row names each session it started with
      // create_session) to the nearest standing ancestor, so a worker's own
      // worker files under the standing session too. Keyed by the id after
      // `session_`, as standingKeys is; memoised on the tree.
      get sessionStandingParent(){
        const tree = this.sessionTree, keys = this.standingKeys, sig = [...keys].join(',');
        if (parentMemo && parentMemo.tree === tree && parentMemo.sig === sig) return parentMemo.v;
        const up = new Map();
        for (const n of tree.nodes) {
          const pk = this.nodeSessionKey(n);
          if (!pk) continue;
          for (const sp of n.row?.spawned || []) {
            const ck = window.RepoAddress.sessionId(Array.isArray(sp) ? sp[0] : '');
            if (ck && ck !== pk && !up.has(ck)) up.set(ck, pk);
          }
        }
        const v = new Map();
        for (const ck of up.keys()) {
          let k = up.get(ck);
          for (let hop = 0; k && !keys.has(k) && hop < 8; hop++) k = up.get(k);
          if (k && keys.has(k)) v.set(ck, k);
        }
        parentMemo = { tree, sig, v };
        return v;
      },
      // ── The Sessions list's groups ───────────────────────────────────────
      // Every session the list draws that is not standing, in one group per
      // standing session that started it (in declaration order: the programs,
      // then the other standing sessions), and one for the rest. Null under
      // `&list=`, where the address named the rows and their order, and with
      // no standing session declared. Each group is shut until opened, and
      // draws nothing while shut (x-if).
      get sessionGroups(){
        // With no standing session declared there is nothing to group by,
        // so the list stays flat, as it is signed out.
        if (this.activeSessionScope === 'list' || !this.standingAll.length) return null;
        const nodes = this.sessionNodes, decl = this.standingAll, parent = this.sessionStandingParent;
        if (groupsMemo && groupsMemo.nodes === nodes && groupsMemo.decl === decl.length && groupsMemo.parent === parent) return groupsMemo.v;
        const by = new Map(decl.map(p => [window.RepoAddress.sessionId(p.session), { key: 'g:' + window.RepoAddress.sessionId(p.session), p, nodes: [], at: '' }]));
        const rest = { key: 'g:other', p: null, nodes: [], at: '' };
        for (const n of nodes) {
          const g = by.get(parent.get(this.nodeSessionKey(n))) || rest;
          g.nodes.push(n);
          if ((n.at || '') > g.at) g.at = n.at || '';
        }
        const v = [...by.values(), rest].filter(g => g.nodes.length);
        groupsMemo = { nodes, decl: decl.length, parent, v };
        return v;
      },
      sessionGroupsOpen: {},
      sessionGroupShow: {},
      // A narrowing the reader set (a query, a repo, a state, the launched
      // split) opens every group, since a shut group would hide the answer.
      get sessionGroupsForced(){
        return !!(this.activityQuery?.trim() || this.activeSessionRepo || this.activeSessionState || this.sessionLaunched);
      },
      sessionGroupIsOpen(g){ return this.sessionGroupsForced || !!this.sessionGroupsOpen[g.key]; },
      // Opens the group holding a session and pages down to it, so a jump
      // from the rail or the deck lands on a drawn card. True when it had to
      // change something, so the caller waits a tick.
      revealSessionNode(key){
        const groups = this.sessionGroups;
        if (!groups) {
          const i = this.sessionNodes.findIndex(n => n.key === key);
          if (i >= this.sessionShowN) { this.sessionShowN = i + 1; return true; }
          return false;
        }
        for (const g of groups) {
          const i = g.nodes.findIndex(n => n.key === key);
          if (i < 0) continue;
          let changed = false;
          if (!this.sessionGroupIsOpen(g)) { this.sessionGroupsOpen = { ...this.sessionGroupsOpen, [g.key]: true }; changed = true; }
          if (i >= (this.sessionGroupShow[g.key] || this.LIST_PAGE)) { this.sessionGroupShow = { ...this.sessionGroupShow, [g.key]: i + 1 }; changed = true; }
          return changed;
        }
        return false;
      },
      // The topic narrows the Table only: the Cards list dropped its topic
      // filter on 2026-12-18 (the owner: "relieve the topics"), so a topic
      // left set from the Table is ignored here rather than hiding cards.
      filterSessionNodes(tree, f, st, scope, query = true, topic = this.sessionTab === 'table' ? this.sessionTopic : '', launched = this.sessionLaunched){
        const hidden = this.hiddenSessionRepos();
        const nodes = tree.nodes.filter(n =>
          (!query || this.nodeMatchesQuery(n))
          // A stub has no row, so no repos to test: it stays, like the orphans.
          && !(n.row && this.sessionTouchesHidden(n.row, hidden))
          && this.passesLaunched(n.row, launched)
          && this.nodeInSessionScope(n, scope)
          && (!f || this.nodeInRepo(n, f))
          // A stub has no record, so it has no state to match. It drops out
          // under a state filter rather than riding along unfiltered: the
          // filter is a claim about what these rows are, and a row that cannot
          // answer it does not belong in the answer.
          && (!st || n.row?.state === st)
          // Same rule for a topic: a stub has none to match.
          && (!topic || !window.RepoSessionsCache?.carriesTopic
              || window.RepoSessionsCache.carriesTopic(n.row, topic)));
        if (scope !== 'list') return nodes;
        // The list's own order, restored after the tree's newest-first sort. It
        // is the deck's sequence too, since the deck has always swiped the
        // visible list, which is the whole reason a list needed no second
        // mechanism to become a swipe.
        const at = new Map(this.sessionListIds.map((id, i) => [id, i]));
        return [...nodes].sort((a, b) =>
          (at.has(a.id) ? at.get(a.id) : nodes.length) - (at.has(b.id) ? at.get(b.id) : nodes.length));
      },

      // ── The drawn tabs: the same relation, as a picture ──────────────────
      // The list answers "what happened". These three answer "what shape is
      // this", which no row can: that the relation is a FAN (a session holds
      // several branches; a branch holds one session), which is the whole
      // reason the list nests this way round rather than the other.
      //
      // Deterministic arithmetic, not a force simulation, so the same data
      // always draws the same picture and two readings a week apart are
      // comparable. Built as markup strings rather than with x-for, because an
      // Alpine <template> nested inside <svg> loses its loop scope in the HTML
      // parser and fails as "j is not defined", which is not a hint about SVG.
      // Seeded from the shell, which read it off the URL, so &tab=table opens
      // the table rather than the list a reader then has to find (an address
      // from before 2026-11-20 says &lens=table, and the shell reads that too).
      // Same contract as mapTab: the shell owns the address and this is the
      // render's copy. A tab the pane does not have (an old &tab=stars, a
      // typo) opens the list rather than an empty pane.
      sessionTab: SESSION_TABS.includes(window.__app?.sessionTab) ? window.__app.sessionTab : 'list',
      geminiOrder: GEMINI_ORDERS.includes(window.__app?.sessionOrder) ? window.__app.sessionOrder : 'latest',
      // ── The Table tab: the same rows, queryable ──────────────────────────
      // The list answers "what happened" and reads top to bottom; the three
      // drawn tabs answer "what shape is this". None of them answers "find me
      // the one where X", which on 344 session rows and 434 branch rows is not
      // a scrolling problem but a query one: the pane's whole filter surface is
      // three chip rows, and nothing on it sorts.
      //
      // THE GRAIN IS THE CONTROL, and it is why this is one tab rather than a
      // table bolted onto each pane. Sessions and Branches are two grains over
      // one join sessionTree already builds, and the question that needs a
      // table most often crosses them ("which sessions on this repo left
      // branches that never landed"). The edge grain is that crossing made
      // addressable: one row per session-to-repo-branch pair, 713 of them
      // against 344 sessions, which is also the trap it has to state, since a
      // row count under a filter counts EDGES and a reader will read sessions.
      // The header says which unit it is counting, on every grain.
      //
      // TABULATOR, not hand-rolled, and the deciding column is the filter row.
      // A hand-rolled table shipped first and got sorting and one global query;
      // what it could not give without rebuilding them is a filter PER COLUMN,
      // which is the whole ask on a table over rows this heterogeneous ("state
      // is merged, repo is web-tools, failures over ten"). The library is
      // already this app's table: the viewer opens CSVs and workbooks with it,
      // the stage's transform bench runs it, and the console and chat-render
      // reach for it, so this adds a caller rather than a dependency.
      tabulator: null,


      // The two tabs that render ROWS, and so the two the scope, repo and
      // state chips narrow. The drawn three take the same filtered set but have
      // no row for a chip to act on, and a chip row above a picture it does not
      // change is a control that lies.
      // Topics too: its counts are taken under the scope and the query, so the
      // chips that set them have to be on screen with it.
      get sessionRowsTab(){ return ['list', 'table', 'topics', 'topic-map'].includes(this.sessionPane); },
      // The body drawn: the Gemini tab draws the Areas or the Topics body
      // for its By area and By topic orderings (tabs of their own until
      // 2026-12-17), so every rule keyed to those bodies (the chips, the
      // topic filter left aside) reads this rather than sessionTab.
      get sessionPane(){
        if (this.sessionTab !== 'gemini') return this.sessionTab;
        return { area: 'topics', topic: 'topic-map' }[this.geminiOrder] || 'gemini';
      },
      // The Repos tab fills the view, as Compactions does: its list and its
      // card each scroll inside themselves. The shell's listsFill says the
      // same for the view's own scroller.
      get sessionsFill(){ return this.tab === 'sessions' && ['repos', 'compactions'].includes(this.sessionTab) && this.authed; },
      get sessionDiscussionTab(){ return this.sessionRowsTab; },
      // Both halves, every time: the field the render reads and the shell field
      // the URL is stamped from. Setting only the first is what left the tab
      // unlinkable while looking, from inside the pane, as though it worked.
      setSessionTab(k){ this.sessionTab = k; window.__app?.goSessionTab?.(k, undefined); },
      // ONE SESSIONS TAB, TWO LAYOUTS (inquiry sessions-list-table-0pgckp,
      // 2026-12-08). The List and Table tabs became the Cards and Table
      // layouts of one Sessions tab. Their keys stay the tab keys, so
      // `tab=list` (or none) opens Cards and `tab=table` opens Table, and
      // every address written before the merge lands where it pointed.
      // The tab button reopens the layout this viewer last chose.
      get sessionLayoutTab(){ return this.sessionTab === 'list' || this.sessionTab === 'table'; },
      // Session or edge. The branch grain left for the Branches view's Table on
      // 2026-12-13 (inquiry sessions-list-table-0pgckp); the shell sends an old
      // `grain=branch` address there, and any other grain reads as the default.
      sessionGrain: window.__app?.sessionGrain === 'edge' ? 'edge' : 'session',


      // ── Formatters ───────────────────────────────────────────────────────
      // Cell markup is Tailwind, generated at run time by the browser build's
      // mutation observer exactly as every Alpine-rendered row on this page is.
      // The one thing that cannot be a class is a computed width, so the bar's
      // fill carries an inline style, which is what the Counts tab already
      // does for its histogram.

      // A count that reads at a glance. Kept off the sort, which runs on the number.
      shortNum(n){ return window.Traffic.fmtCount(Number(n) || 0); },





      // The Guardian reviews a session's node holds (buildSessionTree), opened
      // as a deck of their own.
      reviewsTip(n){ return window.plural(n, 'Guardian review') + ': commands Codex checked before running them'; },
      openReviews(n){ if (n?.reviews?.length) this.openSessionDetail(n.reviews[0], n.reviews); },
      // A state's own words, as the reply writes them: "Ready to continue".
      stateWords(key){ return ((this.SESSION_STATE[key] || [])[1] || '').split(':')[0] || key; },



      // ── Late rows reach a table that is already built ────────────────────
      //
      // THE MOUNT EFFECT TRACKS THE TAB, THE GRAIN AND THE SCOPE, AND NOT THE
      // ROWS, and it cannot track them: mountTable runs inside $nextTick, so
      // every read it makes happens after Alpine has stopped recording and none
      // of them is a dependency. In the app the address supplies the tab and
      // the grain at boot while the caches are still a fetch away, so the first
      // mount is regularly against an empty list and nothing afterwards re-fed
      // it. The pane opened reading `0 of 40 sessions` under the empty-state
      // line while the scope chips beside it counted 40, and filled only when
      // the reader switched grain and switched back, which rebuilt it.
      // Reproduced by node/render/scenarios/session-table.mjs under LATE=1,
      // which seeds the rows after the mount instead of before it; the default
      // path seeds them first, which is why every screenshot showed a full
      // table while the app showed none.
      //
      // REPLACE, DO NOT REBUILD. replaceData keeps the sort, the header filters
      // and the scroll position, so a crawl finishing mid-read does not throw
      // the reader back to the top of an unfiltered table. Rebuilding is the
      // right answer when the COLUMNS change, which is what a grain change is,
      // and the wrong one when only the rows do.
      // `where` names the host whose effect calls it, so the hidden view's
      // effect never feeds the standing table.
      get tableOpen(){ return (this.tab === 'branches' ? this.branchTab : this.sessionTab) === 'table'; },
      // A row's sessions, newest first, with `session` the one the icon opens.
      // Precedence: the branch's own (exact, from the crawl's compare), then the
      // PR's. A cache written before per-branch sessions carries only the old
      // `session` string, so that is read too rather than upgrading the file.
      rowSessions(b, pr){
        const list = (b?.sessions?.length && b.sessions)
          || (pr?.sessions?.length && pr.sessions)
          || [b?.session || pr?.session].filter(Boolean);
        return { sessions: list, session: list[0] || '',
                 sessionsExact: !!(b?.sessionsExact || pr?.sessionsExact) };
      },
      // Author and assistant attribution helpers for branch rows.
      branchAssistant(row){
        return row?.assistant || window.assistantMark?.classify?.(row) || 'unknown';
      },
      // The declared-authorship table, docs/assistant-branches.csv on the hub's
      // main. Read once at mount and handed to the kit; a branch with no
      // prefix, trailer or session then classifies by its row instead of
      // falling to `unknown`. The rows are rebuilt through the memo's revision
      // counter, since the kit's map is not reactive.
      async loadDeclaredAuthors(){
        if (!window.assistantMark?.declare || !window.Csv?.rows) return;
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools' });
          const raw = (await gh.get('docs/assistant-branches.csv')).text;
          const n = window.assistantMark.declare(window.Csv.rows(raw));
          if (n) this._activityRev++;
        } catch (e) { window.__note?.(e, { where: WHERE, why: 'A branch known only by the declared table shows no assistant' }); }
      },
      // What became of the branch: still open (draft or ready), merged, closed
      // unmerged (the zombie), or genuinely never proposed.
      //
      // `unknown` is the sixth and the honest one: the crawl's PR index reaches
      // back only so far (prReach), so a branch older than that has an
      // unmatched head for two indistinguishable reasons, and this refuses to
      // pick one. A cache written before the index existed carries no reach and
      // no rows, and every row on it reads unknown rather than lying either way.
      branchState(row){
        if (row.pr) return row.pr.draft ? 'draft' : 'ready';
        const p = row.prLast;
        if (p) return p.state === 'open' ? (p.draft ? 'draft' : 'ready') : (p.state || 'closed');
        return this.prIndexCovers(row) ? 'nopr' : 'unknown';
      },
      // Whether the PR index can speak for this row. It can when the read was
      // not capped (reach '' with rows present: every PR the repo has is in
      // hand), and otherwise only for a branch touched since the oldest PR the
      // read reached. An undated branch gets the benefit of the doubt, the same
      // way daysOf does: "we could not date it" is not evidence.
      prIndexCovers(row){
        if (!(this.activity[row.repo]?.branchPRs || []).length) return false;
        const reach = row.prReach || '';
        if (!reach) return true;
        return !row.date || row.date >= reach;
      },
      // The state mark on a branch LINE, which carries the state alone now
      // that the line has no fill: every PR state has one, ready included,
      // and each is in full colour. BRANCH_STATE_MARK stays as it is for the
      // tile, whose fill and border still carry the state beside its mark.
      BRANCH_LINE_MARK: {
        // `label` is the mark's title-tip, short because on a control a
        // title-tip is a hover label; BRANCH_STATE_NOTE keeps the long form.
        ready:  { icon: 'ph-git-pull-request', cls: 'text-success',   label: 'Open, ready for review' },
        // Not text-warning: the theme's warning is a pale amber that all but
        // vanished on the plain surface, and amber-600 read a touch dark
        // (the owner, 2026-11-23). Measured on the pane.
        draft:  { icon: 'ph-git-pull-request', cls: 'text-amber-500', label: 'Open, draft' },
        merged: { icon: 'ph-git-merge',        cls: 'text-secondary', label: 'Merged' },
        closed: { icon: 'ph-x-circle',         cls: 'text-error',     label: 'Closed without merging' },
      },
      branchLineMark(row){ return this.BRANCH_LINE_MARK[this.branchState(row)] || null; },
      // The row's PR, whichever one it has: the open PR when there is one, the
      // last one the index saw otherwise. One accessor so the pill, the title,
      // and the menu cannot disagree about which PR a row is about.
      rowPR(row){ return row.pr || row.prLast || null; },
      // ── What the branch is FOR, in one line ──────────────────────────────
      // The PR's title where the branch has a PR, and the tip commit's subject
      // where it does not. The tip alone is what this line used to be, and it
      // answers a different question: what happened LAST here, which on a
      // branch ending in a merge or a regenerated artifact is close to the
      // least representative sentence available.
      //
      // Measured 2026-08-31 over the committed crawl (441 branches, 10 repos):
      // a PR is known for 355, its title is stored for all 355, and the two
      // strings differ on 291 of them (81%). 105 tips (23%) are merge commits,
      // which name no work at all. The title costs no read: the crawl already
      // caches it per branch and the row already renders it into the PR link's
      // title attribute, where a phone never sees it.
      //
      // THE FALLBACK IS QUIETER, not marked with a glyph. Two provenances in
      // one slot was already the state (a branch reaching the pane through an
      // open PR the scan missed took `subject` from the PR title), rendered
      // identically, so a merge commit read as a description of the branch. A
      // commit subject set as a commit line teaches the difference by being
      // consistent, and costs no element.
      branchLine(row){
        const t = String(this.rowPR(row)?.title || '').trim();
        if (t) return { text: t, pr: true };
        const s = String(row.subject || '').trim();
        return s ? { text: s, pr: false } : null;
      },
      // The half of a branch name that distinguishes it. One definition, shared
      // by the row and by deckChrome's header, so a reader who learns the short
      // form in one place reads the same string in the other.
      // The assistant prefix is kits/assistant-mark.js's to strip; the last
      // path segment is this row's own choice.
      branchShort(name){
        const s = String(name || '');
        const unPrefixed = window.AssistantMark.shortBranch(s);
        return unPrefixed.split('/').pop() || unPrefixed;
      },
      // The row's primary action: stage the files this branch changed against
      // its default (compare def...branch), then jump to the Stage. Navigating a
      // whole branch tree is rarely the point; its diff is. One compare call per
      // click (not per visit); removed paths are skipped (no branch content to
      // stage), and the set is appended and deduped onto any working stage the
      // same way a drop or paste adds refs, so it never clobbers one. Staged at
      // ref=branch, so opening an item reads the branch's version and the Stage's
      // own Diff tab compares it back to the default.
      branchKey(repo, name){ return repo + '\0' + name; },
      async stageBranchDiff(repo, name, def){
        if (!window.__app || !window.StageLink) return;
        const toast = window.Alpine.store('toast');
        this.stagingBranch = this.branchKey(repo, name);
        try {
          const gh = new window.GH({ token: window.TOKEN, repo });
          const paths = await this.changedPaths(gh, def, name);
          if (!paths.length){
            // No unique files versus the default: the branch's content is already
            // in main (merged), so there is nothing to stage.
            toast?.('git-merge', name + ' is already in ' + (def || 'main') + ' (nothing to stage)', 'alert-info', 3200);
            return;
          }
          const s = window.Alpine.store('browser');
          const existing = s.stage || [];
          const seen = new Set(existing.map(it => window.StageLink.fmtItem({ repo: it.repo, ref: it.ref || '', path: it.path })));
          const fresh = paths.map(p => ({ repo, ref: name, path: p }))
                             .filter(r => !seen.has(window.StageLink.fmtItem(r)));
          s.stage = [...existing, ...fresh];
          window.__app.goStage();
          const added = fresh.length, dup = paths.length - added;
          toast?.('stack', 'Staged ' + window.plural(added, 'file') + ' from ' + name +
                  (dup ? ' (' + dup + ' already staged)' : ''), 'alert-success', 3000);
        } catch(e){
          toast?.('warning-circle', 'Compare failed: ' + (e?.message || e), 'alert-warning', 3800);
        } finally { this.stagingBranch = ''; }
      },
      isStaging(repo, name){ return this.stagingBranch === this.branchKey(repo, name); },
      // The paths a branch changed against its default. Mirrors the branch
      // scan's read (lib/kits/branch-status.js scanBranchLive): a plain compare,
      // falling back on a 404 (no common ancestor, e.g. after a history rewrite)
      // to a diff from the branch's fork point. Removed paths are dropped (no
      // branch content to stage).
      async changedPaths(gh, def, name){
        const pick = d => (d.files || []).filter(f => f.status !== 'removed').map(f => f.filename);
        try {
          return pick(await gh.compare(def || 'main', name));
        } catch(e){
          if (e?.status !== 404) throw e;
          const commits = await gh.req('commits?sha=' + encodeURIComponent(name) + '&per_page=50');
          const from = commits[commits.length - 1]?.parents?.[0]?.sha;
          return from ? pick(await gh.compare(from, name)) : [];
        }
      },
      commitsUrl(repo, name){ return window.RepoAddress.github.commits(repo, name); },
      prUrl(repo, n){ return window.RepoAddress.github.pull(repo, n); },

      // ── The branch menu ──────────────────────────────────────────────────
      // The app is a wrapper over GitHub, not a wall, so every view keeps a
      // route to the GitHub presentation of what it is showing; for an Open row
      // that is a whole small set, not one link, which is what earns a menu.
      // The panel's geometry is the sidebar repo menu's (window.__app.
      // anchorMenu), so the two anchored menus behave identically.
      branchMenuAt: null,        // { x, y } viewport coords, or null when closed
      // Hover-to-open, on the shell's timings and its pointer test, so every
      // anchored menu in this app behaves the same way. Touch is unaffected:
      // there is no hover to read, and a tap already opens the menu.
      _brOpenT: null,
      _brCloseT: null,
      cancelBranchClose(){ clearTimeout(this._brOpenT); clearTimeout(this._brCloseT); },

      // The repo's own declared mark (its estate card icon), so a row is
      // identifiable before its name is read. Falls back to the sidebar's copy
      // of the same cache, then to a neutral glyph for a repo that declares
      // none or whose card has not loaded.
      // Matched on the SHORT name as well as the full one: the estate list
      // holds `owner/repo` and a table row holds `repo`, and the Table tab

      repoEntry(repo){
        const hit = (list) => (list || []).find(e =>
          e.repo === repo || this.repoShort(e.repo) === repo);
        return hit(this.entries) || hit(window.__app?.estateRepos) || null;
      },
      // repoMarkHtml, the mark every row, card and table cell draws, is
      // RepoMark.estateMarks's, over repoEntry above.
      ...window.RepoMark.estateMarks(),
      async copyText(text, msg){
        const ok = await window.copy.text(text), toast = window.Alpine.store('toast');
        if (ok) toast?.('check', msg, 'alert-success', 2400); else toast?.('warning-circle', 'Could not copy', 'alert-warning', 2800);
      },
      // ── The branch deck ──────────────────────────────────────────────────
      //
      // Tapping a branch name opens the list as a swipe-deck, one slide per
      // row, each slide mounting the branchBrief component directly in this
      // shell's Alpine. The reader gets the platform's own snap gesture, and
      // the file deck drills from this one with the same chrome one level
      // down, which is the whole point: two levels, one mechanism.
      //
      // `detail` survives as the record of WHICH list and WHERE in it, because
      // the address (&detail=owner/repo@branch) is stamped from it and a deep
      // link is resolved into it. The deck owns the position; this follows.
      // The strip (kits/linked-swiper.js) that shows the open branch beside
      // or under its list on the Branches pane, in place of _deck; branchStrip
      // shows its markup. The window keys its slides hold, for teardown.
      branchStrip: false,
      branchStripRows: [],   // the strip's rows, set once as it opens
      _strip: null,
      _stripKeys: null,
      detail: null,   // { rows, i }: the list as tapped (frozen so a cache refresh mid-read does not yank the sequence) and the position
      _deck: null,
      // THE DECK OWNS ONE SUBJECT CHANNEL, and each slide only reports what it
      // is showing (branch-brief's `onSubject`). Three slides are alive at a
      // time, so three announcers would race, and worse, a channel restores its
      // snapshot on release: a slide being left could put its snapshot back
      // over the slide being arrived at. One owner has neither problem, which
      // is the arrangement kits/file-deck.js has always used.
      _bChan: null,
      _slideSubject: {},   // index -> what that slide last reported, or null

      // What the branch did to its files, when something already knows, and
      // null when nothing does. Three cache generations answer, newest first:
      // the per-status breakdown, the bare count that preceded it, and the
      // scan's touched-path set, which is the same count read another way.
      // Null rather than a zeroed object where none of them does, since the
      // scan's own rule holds here too: "not measured" and "measured zero"
      // are different answers, and the glyph alone is an honest "open the
      // files" while a 0 would be a claim.
      //
      // None of it costs a call. The crawl compares every open PR head against
      // its default for the ahead/behind pair, and that response carries a
      // status and a line count for every file. GitHub caps that list at 300
      // and reports no total, so a sweeping branch reports a floor.
      //
      // A no-merge-base row keeps its numbers rather than blanking: there the
      // compare fell back to the branch's recent history, so they span more
      // than the branch, and the row's asterisk says exactly that about every
      // number on it. Blanking made the one row that most needs a route into
      // its files the one row whose glyph stood bare.
      fileStats(row){
        if (!row) return null;
        if (row.stats?.n) return row.stats;
        const n = row.nFiles ?? (row.nUnique || 0);
        // An older cache knows the total and nothing else. Reported as a total
        // with an unknown split rather than as a split that happens to be zero.
        return n ? { n, added: 0, changed: 0, removed: 0, renamed: 0,
                     additions: 0, deletions: 0, split: false } : null;
      },
      fileCount(row){ return this.fileStats(row)?.n ?? null; },
      // The files control's hover, and where everything the row has no room for
      // goes: the split it does show, the removals and renames it does not, the
      // line totals, and the scan's three-way verdict where there is one.
      // Written as lines rather than a sentence, since it is a small table and
      // a title attribute honours a newline.
      filesTitle(row){
        const f = this.fileStats(row);
        const out = [];
        if (f) {
          const num = (v) => v.toLocaleString();
          out.push(window.plural(f.n, 'file') + ' changed against ' + (row.def || 'the default branch'));
          if (f.split !== false) {
            const parts = [];
            if (f.changed) parts.push(num(f.changed) + ' changed'
              + (f.renamed ? ' (' + num(f.renamed) + ' renamed)' : ''));
            if (f.added) parts.push(num(f.added) + ' new');
            if (f.removed) parts.push(num(f.removed) + ' removed');
            if (parts.length) out.push('  ' + parts.join(', '));
            if (f.additions || f.deletions) out.push('  +' + num(f.additions) + ' -' + num(f.deletions) + ' lines');
          }
        }
        if (row?.nUnique) out.push(this.verdictTitle(row));
        else out.push('Open the files on this branch.');
        return out.join('\n');
      },
      // The row's content verdict with all three counts, which is what makes
      // it readable: landed plus differs plus missing is the touched total, and
      // a chip showing two of the three invited the reader to subtract and get
      // a number that was never claimed. `nDiffers` has been stored since
      // 2026-08-18; a cache written before that carries the other three and the
      // arithmetic is exact, so an older row reads right rather than showing a
      // gap until the next crawl.
      verdictOf(row){
        if (!row?.nUnique) return null;
        const nLanded = row.nLanded || 0, nMissing = row.nMissing || 0;
        return { nUnique: row.nUnique, nLanded, nMissing,
                 nDiffers: row.nDiffers ?? (row.nUnique - nLanded - nMissing),
                 missingPaths: row.missingPaths || [], noBase: !!row.noBase };
      },
      // The reply card is WIDER than the other four, and it is the only one
      // that should be. They are lists of short rows (a tool name and a count)
      // where 384 is generous; this one is a conversation rendered at the
      // deck's own scale, and prose in a 384px column broke a sentence every
      // six or seven words. Bounded by the panel's own
      // max-w-[calc(100vw-1rem)], so a phone is unaffected.
      // A topic's card takes the same bound, for its headlines: one line a
      // turn at 13px, and Gemini writes them up to 80 characters. Measured
      // 2026-10-28 over 1,291 of them, 99% fit whole at 560 and 21% at 384.
      REPLY_CARD_W: 560,
      // The branch panel-tip on a session row: { key, row, siblings, el,
      // pinned, x, y, w, mh }. See toggleBranchTip.
      branchTip: null, _branchTipT: null, _branchTipWired: false,


      // ── Authored labels ────────────────────────────────────────────────
      // A topic name and a topic area are written by the Gemini daemon, the
      // owner or a session. Each shows the tip
      // kits/authored-tip.js composes; an unsettled author reads "not recorded".
      // A session's topic: the Gemini daemon named it in the session's
      // companion on the background branch.
      topicTip(sessionId, name){
        const e = this.sessionTopicsDoc?.sessions?.[sessionId];
        const t = window.AuthoredTip.tip('topic', { author: 'the Gemini daemon', what: 'name',
          source: (e?.path || 'sessions/topics/') + ' on background', at: e?.analyzed_at, verb: 'summarized' });
        return { ...t, text: (name ? name + ' · ' : '') + t.text };
      },


      freshRows: {},



      _openFiles: null,

      // `replace`: the open names no new place, so it takes no history entry
      // (a link, Back or Forward). Otherwise opening the strip from the list
      // pushes one, and Back closes the strip as All branches does.
      openBranchDetail(row, siblings, keepDeck = false, { replace = false } = {}){
        // Any open but the `&branches=` link's own swipes the list, so the
        // link's set leaves the address.
        if (!keepDeck) window.__app?.setDeck?.('');
        // Opening REPLACES an open takeover rather than stacking a second one
        // on it. Two branch decks is not a level, it is the same level twice,
        // and the reader would have to Back through a deck they never asked
        // for. It happens for real: the finder's open-branch event and a
        // `&detail=` deep link can both fire while one is already open.
        //
        // The old one is DROPPED rather than closed, which is the difference
        // between a swap and a navigation. close() leaves through history, and
        // a history round trip cannot land while a newer deck sits on top of
        // it: the old deck's popstate handler defers to the top of the stack,
        // so it would never clean up and would leak, still mounted, forever.
        // drop() tears it down at once and touches no history; the deck that
        // takes its place then reuses its entry (`replace`), so Back still
        // costs one press.
        const replacing = !!this._deck;
        if (this._deck) { const old = this._deck; this._deck = null; old.drop(); }
        const wasOpen = !!this.detail;
        if (!wasOpen && this.stripHere()) keepListPlace(this.$refs?.branchCards);
        this.dropStrip();
        // Keyed lookup, not identity: the row getters rebuild their objects on
        // every access, so the tapped row may not be the array's instance.
        const rows = [...(siblings && siblings.length ? siblings : this.openRows)];
        const key = row.repo + '/' + row.name;
        const i = rows.findIndex(r => r.repo + '/' + r.name === key);
        // A row that is not in the current list (a deep link to a branch the
        // filter hides, or one that has since landed) still opens, as a list of
        // one. A link that resolves to nothing would be worse than a link with
        // nowhere to swipe.
        this.detail = i >= 0 ? { rows, i } : { rows: [row], i: 0 };
        this.listenRowKeys();
        // The strip's entry is the open's own; a takeover pushes its entry
        // itself, and is stamped once it has (mountDeck).
        if (this.stripHere()) this.stampDetail({ push: !replace && !wasOpen });
        this.mountDeck(replacing);
      },


      // ── The strip ────────────────────────────────────────────────────────
      // Whether an open from here shows the strip: any open on the Branches
      // pane, from Cards or Table, at any width. An open from elsewhere (a
      // session's branch line, the finder over another pane) is the takeover.
      stripHere(){ return this.tab === 'branches'; },
      // Tears the strip down and empties its card, which lets Alpine destroy
      // the branch views in it, and drops the globals its slides held.
      dropStrip(){
        const s = this._strip;
        if (!s && !this.branchStrip) return;
        this._strip = null;
        this.branchStrip = false;
        this.branchStripRows = [];
        // The Table stood hidden under the strip, and Tabulator draws only
        // the rows it could see.
        if (this.branchTab === 'table') this.$nextTick(() => { try { this.tabulator?.redraw?.(); } catch {} });
        if (s) s.destroy();
        this.$refs?.bStripCard?.replaceChildren();
        for (const k of this._stripKeys || []) if (k) delete window[k];
        this._stripKeys = null;
        this._bChan?.release(); this._bChan = null;
        this._slideSubject = {};
      },




      // Closing is synchronous HERE and asynchronous in the DOM: the deck
      // leaves through history, which lands a tick later, and a caller that
      // closes and immediately opens something else must not see the old
      // takeover still standing in the shell's own state.
      closeDetail(){
        const d = this._deck;
        const strip = this.branchStrip;
        this._deck = null;
        this.dropStrip();
        this.detail = null;
        this.stampDetail();
        window.__app?.setDeck?.('');
        if (d) d.close();
        if (strip) {
          // A strip closed in place leaves no mark on the list's entry.
          try { if (window.history.state?.wtStrip) window.history.replaceState(null, '', location.href); } catch {}
          restoreListPlace(this);
        }
      },
      // The strip's close (All branches, All sessions, Escape). Where the
      // open pushed the entry it is on, the close is Back, so the entry does
      // not outlive the strip; the restore that Back runs closes it. A strip
      // a link opened has no entry of its own and closes in place.
      // Escape closes the strip on screen, and only when nothing is open over
      // it: a deck, a pinned tip or the time menu takes the key first. Heard on
      // the way down, before any of those has closed itself.
      escapeStrip(kind){
        const open = this.tab === kind && (kind === 'branches' ? this.branchStrip : this.sessionStrip);
        if (open && !window.swipeDeck?.top?.() && !this.branchTip && !this.geminiTip && !this.timeMenu) this.closeStrip(kind);
      },
      closeStrip(kind){
        if (window.history.state?.wtStrip === kind) { window.history.back(); return; }
        if (kind === 'branches') this.closeDetail(); else this.closeSessionDetail();
      },

      // ── The takeover's own address ───────────────────────────────────────
      // Being inside the swiper is a state worth linking to, and it was the one
      // state here with no address: the list had `?view=branches` and the branch
      // had its standalone page, and the thing in between, the branch open in
      // the reader you swipe through, could only be reached by tapping. The
      // shell stamps `&detail=owner/repo@branch` while it is open and drops it
      // when it closes, so Back leaves the takeover rather than the view.
      stampDetail(o){
        const r = this.detailRow;
        window.__app?.setDetail?.(r ? r.repo + '@' + r.name : '', o);
      },
      // Consume a `&detail=` on the first load that has rows to match against.
      // Runs from the same place the pane learns it has data, so it needs no
      // timer and fires once.
      openDetailFromUrl(){
        if (this.openDeckFromUrl()) return;
        const spec = addressRecord('branches', 'detail');
        if (!spec) return;
        const m = String(spec).match(/^([^/\s]+\/[^/@\s]+)@(.+)$/);
        if (!m) { this._detailFromUrl = true; return; }
        const [, repo, name] = m;
        // TWO lookups, deliberately, because they answer different questions.
        // The upgrade guard below asks whether the VISIBLE list now holds this
        // branch, since a sequence to swipe through is exactly what the
        // visible list is; the open asks for the best row anyone has, filtered
        // or not. Collapsing them into one would re-open the takeover on every
        // stamp of its own address: an out-of-scope row would satisfy the
        // guard and then re-seat the same list of one, without end.
        const inList = this.openRows.find(r => r.repo === repo && r.name === name);
        if (this._detailFromUrl) {
          // Opened already. The only reason to act again is an UPGRADE: the
          // first pass ran before the branch list existed and opened a list of
          // one, and the list has since arrived carrying this branch, so the
          // sequence can be re-seated and the swipe starts working. A takeover
          // the reader closed stays closed.
          if (!this.detail || this.detail.rows.length > 1 || !inList) return;
          if (this.detailRow?.name !== name) return;
        }
        this._detailFromUrl = true;
        // The same two keys pages/branch.html reads, so one address form opens
        // the branch here or there. They ride `_openFiles`, the seam the
        // verdict chip already uses to land a tap on the right pane: a deep
        // link is the same request arriving from outside.
        const p2 = new URLSearchParams(location.search);
        const pane = p2.get('pane'), file = p2.get('file');
        if (pane === 'files' || pane === 'guide' || file)
          this._openFiles = { ...(this._openFiles || {}),
                              pane: pane === 'guide' ? 'guide' : 'files',
                              ...(file ? { file } : {}) };
        this.openBranchDetail(inList || this.branchRowFor(repo, name) || { repo, name }, undefined, false, { replace: true });
      },
      // `&branches=` names the deck's whole set, comma-separated
      // owner/repo@branch specs, and `&detail=` the one it opens on. Each spec
      // resolves through branchRowFor and falls back to a bare row, so a
      // branch the crawl has not seen yet still gets its slide. Opens once:
      // a deck the reader closed stays closed, and closing drops the key.
      openDeckFromUrl(){
        const p = new URLSearchParams(location.search);
        const specs = String(p.get('branches') || '').split(',').map(x => x.trim())
          .map(x => x.match(/^([^/\s]+\/[^/@\s]+)@(.+)$/)).filter(Boolean);
        if (!specs.length) return false;
        if (this._deckFromUrl) return true;
        this._deckFromUrl = this._detailFromUrl = true;
        const rows = specs.map(([, repo, name]) => this.branchRowFor(repo, name) || { repo, name });
        const at = addressRecord('branches', 'detail');
        const i = Math.max(0, rows.findIndex(r => r.repo + '@' + r.name === at));
        this.openBranchDetail(rows[i], rows, true, { replace: true });
        return true;
      },
      get detailRow(){ return this.detail ? this.detail.rows[this.detail.i] : null; },
      // The number the header shows, for tests and for anything else asking.
      // The row's own PR is instant; a merged one arrives with the slide's meta.
      get detailPrNumber(){ return this.detailRow?.pr?.number || 0; },


      repoShort(repo){ return (repo || '').split('/')[1] || repo; },
      // Relative time from an ISO date, reusing GH.ago (one throwaway instance).
      // Compact form for the dense tables: drop " ago", collapse "just now".

      // ── The age pill's reading (see agePill) ─────────────────────────────
      // One cache or several, read off the shell: checking if any is being
      // checked (by the freshness rule or a Refresh press), failed if any last
      // check failed, and otherwise checked at the OLDER confirmation, since a
      // pill speaking for two caches is only as current as the staler one.
      // `clock` is read so the age advances a minute at a time between checks.
      pillRead(keys){
        const s = window.__app || {};
        void s.clock;
        const busy = { configs: s.configRefreshing,
                       activity: s.activityRefreshing || s.activityGroupRefreshing,
                       sessions: s.sessionsRefreshing || s.activityGroupRefreshing };
        const checks = keys.map(k => s.cacheCheck?.[k] || {});
        const ats = checks.map(c => c.at || 0);
        return {
          checking: keys.some(k => busy[k] || s.crawlChecking?.[k]),
          failed: checks.map(c => c.failed).find(Boolean) || '',
          at: ats.includes(0) ? 0 : Math.min(...ats),
        };
      },
      pillText(keys){
        const r = this.pillRead(keys);
        if (r.checking) return 'checking…';
        // Short, because it shares a phone-width row with the scope chips;
        // the title-tip carries the reason and the time.
        if (r.failed) return r.at ? 'failed · ' + window.GH.agoShort(r.at) : 'check failed';
        // No confirmation yet and nothing running is the moment between the
        // pane drawing and the rule's first check starting, which the shell
        // runs on load and on arrival; it is owed, so it reads as what is due.
        return r.at ? 'checked ' + window.GH.agoShort(r.at) : 'checking…';
      },
      pillTip(keys, tail){
        const r = this.pillRead(keys);
        if (r.checking) return 'checking the source now';
        const when = r.at ? new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
        if (r.failed) return 'the last check failed (' + r.failed + ')'
          + (when ? ', so this shows what was checked at ' + when : '') + '; ' + tail;
        return (when ? 'checked against the source at ' + when + '; ' : '') + tail;
      },
      // The leading half of an Open row's lifespan. The collapse rules live in
      // BranchStatus.lifespanStart, shared with the per-repo branch review so
      // the two surfaces cannot drift; this passes in the formatting.
      branchStart(row){
        return window.BranchStatus.lifespanStart(row.first, row.date, window.GH.agoShort);
      },
      branchSpanTitle(row){
        return window.BranchStatus.lifespanTitle(row.first, row.date, window.GH.ago);
      },

      // An edit box that wraps one sentence, grown to its text.
      grow(el){
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      },
      // The notes store, read for the findings beside each subject. Appended
      // through kits/notes.js; notes:changed keeps this copy current.
      async loadNotes(reg){
        try {
          if (!window.Notes) await window.gh.load('kits/notes.js');
          this.noteItems = await window.Notes.load(reg);
          this.notesRead = true;
        } catch (e) {
          // The findings held stay, and the next arrival at a pane asks again.
          this._loaded.notes = false;
          window.__note?.(e, { where: WHERE, why: 'Rows may show no findings' });
          return { error: window.GH.why(e) };
        }
      },

      // The grade is read, never probed. It rides the config cache the estate
      // already loads (lib/kits/repo-config-cache.js, state/configs.json), computed
      // by the crawl that is standing in front of each repo anyway. This card
      // used to fan out three live reads per member on every estate load, which
      // is the cost that comes with moving a Map tab onto a dashboard: a tab is
      // opened sometimes, a dashboard is the front door.
      //
      // So a grade is as fresh as the last crawl, not as fresh as this render,
      // and that is the right trade: adoption changes when someone edits a
      // settings file, on the order of weeks, and the crawl runs on its own
      // throttle. The State view's config row re-crawls when the answer matters
      // now.
      readAdoption(cache){
        const rows = {};
        for (const [repo, e] of Object.entries(cache?.repos || {}))
          if (e && e.align) rows[repo] = e.align;
        this.adoptRows = rows;
      },

    };
    return window.viewParts(own, WHERE, ESTATE_PARTS, { GEMINI_ORDERS, IN_JOB, ROW_DECKS, SITE, SLIDE_META, WHERE, agePill, chipLit, clockAt, crawlBar, crawlLine,
      estatePill, findingLines, lifespan, memo, moreButton, otherDay, panelTip, partPane, readFailure, scrollerOf, seat, signedOut, viewJob });
  });
});
