document.addEventListener('alpine:init', function() {

  // The open record an address names (docs/APP.md, Addresses): `&item=` on
  // the view it names, or the key that view stamped before 2026-12-04, still
  // read on arrival. The shell's recordOf and sessionOf, for the readers
  // here that take the address straight from location. On the Sessions
  // view's Repos tab, `item` is the tab's repo and a session keeps `session`.
  const reposTab = p => (p.get('tab') || p.get('lens')) === 'repos';
  const addressRecord = (view, legacy) => {
    const p = new URLSearchParams(location.search);
    const own = p.get('view') === view && !(view === 'sessions' && reposTab(p));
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
  // The strip is sized to the viewport, and the pane's filter rows above it
  // can push its foot below the fold, so it opens scrolled to its own top
  // (its All row). restoreListPlace puts the page back on close.
  // A sticky row of the pane (the Sessions rail's day mark) would then
  // cover the All row, so the scroll backs off by what covers it.
  const stripInView = (root) => {
    const box = root?.closest('[data-at]');
    if (!box || box.getBoundingClientRect().bottom <= window.innerHeight) return;
    box.scrollIntoView({ block: 'start', behavior: 'instant' });
    const r = box.getBoundingClientRect();
    let e = document.elementFromPoint(r.left + 8, r.top + 4);
    if (!e || box.contains(e)) return;
    while (e.parentElement && !/sticky|fixed/.test(getComputedStyle(e).position)) e = e.parentElement;
    const s = scrollerOf(box);
    if (s) s.scrollTop -= e.getBoundingClientRect().bottom - r.top + 8;
  };
  // The kind's icon at the head of a strip's head row, as Inquiries leads
  // its head with the record's mark.
  const stripIcon = (icon) => `<i class="ph ${icon} mr-2 flex-none text-lg text-base-content/60" aria-hidden="true"></i>`;
  const SESSION_PANES = ['overview', 'turns', 'cost', 'outline', 'log', 'schema', 'raw', 'record', 'calls', 'views', 'files'];

  // Which reply card the transcript host currently holds. Deliberately outside
  // the Alpine component: see mountReplyCard.
  let replyMounted = null;
  // The one-line branch the branch panel-tip is anchored to. A DOM element, so
  // it stays out of Alpine's reactive state, which would wrap it in a proxy.
  let branchTipEl = null;
  // The Gemini tab's health badge, which its panel-tip is anchored to; kept
  // out of Alpine's reactive state for the reason branchTipEl is.
  let geminiTipEl = null;
  // The default skill files' listing at each commit a session row names, file
  // name to blob sha; see sessionDefaultStale. Outside Alpine for the same
  // reason as replyMounted: it is written from inside a render, and the
  // component's _defaultFilesRev is what tells the rows to look again.
  const defaultFiles = new Map();
  // ── The transcript card's own scratch, all of it outside Alpine ──────────
  // Same reason as replyMounted, and the same trap: mountReplyCard runs inside
  // an x-effect, so anything it writes that Alpine tracks re-triggers the
  // effect that wrote it. These three are written from there.
  //   turnMarks — one entry per mounted turn: the element, the exchange number
  //               it belongs to, its clock, and the ask it answers. The scroll
  //               handler reads offsetTop off these to say where the reader is.
  //   cardRow   — the session row the open card was built from, which is what
  //               a tap needs to reach the record. Off the descriptor
  //               deliberately: rowCard is reactive and a row carries the whole
  //               summary.
  let turnMarks = [], cardRow = null, hereFrame = 0;
  // Which mount owns the host: see mountReplyCard's own note.
  let mountSeq = 0;
  // Whether the header's rail is being dragged. Outside Alpine with the rest:
  // it changes on every pointermove and nothing renders from it.
  let railHeld = false;
  // The Activity list's shared rail span, memoised off the reactive object.
  // Every visible row reads it several times a paint, and on the scopes with no
  // designated window it is a scan of the whole visible list, so recomputing it
  // per read is O(rows squared) on a 389-row All. Kept module-level rather than
  // on the component because Alpine's reactivity would treat a cache write as a
  // state change and re-render the list that asked for it.
  let railSpan = null;
  // How many columns the lane's summed strip is divided into: see
  // sessionRailAll for why it is binned at all and what the bin costs.
  //
  // A COLUMN SHOULD BE ABOUT A PIXEL, which is the whole argument for the
  // number. It was 240, and 240 columns across a 1,200px lane is a column every
  // five pixels: on Week that is 42 minutes and on Month three hours, so two
  // turns that far apart drew as two plainly separate marks and then lit
  // together, because sharing a column is what the highlight means. Reported as
  // "two of them seem to be bound together and I'm not sure what that's about",
  // which is the right reaction: nothing on screen said they were one thing.
  //
  // At 1,000 a column is 1.2px on that lane, so two ticks sharing one are
  // already overlapping and lighting together says something true. The DOM
  // bound survives, which is what binning was for: 1,000 marks at worst against
  // the 18,000 a mark-per-turn strip would draw on Month. The cost is a phone,
  // where 1,000 columns across a 350px lane is finer than the screen and the
  // strip can draw more marks than it has pixels; they overlap into the solid
  // bar a dense stretch should be anyway.
  const RAIL_BINS = 1000;
  // The strip's marks, memoised off the reactive object for the reason railSpan
  // gives just below: a getter recomputes on EVERY read, Alpine getters are not
  // cached, and the pointer handlers read this on every pointermove. Measured
  // unmemoised at 44ms a read on a 300-session Month, which is three frames
  // spent per mouse movement before anything is drawn.
  let railAll = null;
  // The timer that clears the flash a lane tap leaves on the row it scrolled
  // to. Module-level with the rest: it is a handle, not state anything renders.
  let flashT = 0;
  // ── THE NOTE OPENS ON A REST, NEVER ON A MOVE ───────────────────────────
  //
  // Opening a note writes text into the panel, and a DOM mutation anywhere in
  // this document forces a FULL layout rather than the incremental one a style
  // change gets. Measured on the Sessions pane at 300 rows: 1,523ms for a
  // mutation plus a rect read, against 0.11ms for a style change plus the same
  // read. Stripping every tick out of the page took it to 1,003ms, so the marks
  // are about a third of it and the 300 session cards are the rest. The pane is
  // simply expensive to lay out, and the strip did not make it so.
  //
  // What follows from that is not a faster tip, it is fewer of them: a hover
  // here is a scrub, and a tip re-rendered at every column the pointer crosses
  // is a full layout per pixel of travel for text nobody has stopped to read.
  // So the highlight tracks the pointer (a style change, 1.2ms) and the tip
  // waits for the pointer to settle.
  //
  // The dwell matches title-tip.js's own OPEN_MS, so a mark and every other title-tip in
  // the app come up on the same beat rather than one feeling deliberate beside
  // the other.
  const NOTE_REST = 140;
  // How much of a turn's opening a mark's tip carries. title-tip.js caps a tip at
  // six lines and warns when one overflows; at its 34ch width that is about 200
  // characters, and the lead line and the out-of-range line each want one. The
  // cache heads a user turn at PROMPT_HEAD (240), which is a card's budget
  // rather than a note's, so this cuts it again through the cache's own head(),
  // which ends on a sentence.
  const RAIL_HEAD = 150;
  // Mark files already asked for (markFor), so a render that wants one asks
  // once. Bookkeeping no view draws, kept off the
  // reactive object for the reason the shell keeps PROJECT_ICONS_ASKED off its.
  const MARKS_ASKED = new Set();
  // satelliteParentOf's memo: the configs object it was built against, and a
  // parent per repo name. Outside Alpine's state, so a lookup during a render
  // records no dependency and writes nothing reactive.
  let SAT_MEMO = null;
  // knownRepoName's set of the account's short repo names, rebuilt when the
  // shell's list is replaced.
  let KNOWN_NAMES = null;
  let noteT = 0;
  // Close first, then schedule. A note that stayed up while the pointer moved
  // on would be describing a mark the reader is no longer pointing at, and
  // closing is a style change, which is the cheap kind.
  function railNoteSoon(el) {
    clearTimeout(noteT);
    window.TitleTip?.close?.();
    if (el) noteT = setTimeout(() => window.TitleTip?.open?.(el), NOTE_REST);
  }
  // ── THE HOT COLUMN: one fixed rule, and an attribute on the few marks ────
  //
  // Hovering either lane lights that column in BOTH: the mark on the strip and
  // every row tick under it. That is the claim the two lanes make about each
  // other, drawn rather than asserted, and it is worth having because the strip
  // is a fold and a fold is exactly the kind of thing a reader has to take on
  // trust until they watch it line up.
  //
  // A :class binding per tick is the obvious way and the wrong one here: Month
  // draws nine thousand row ticks, so a binding reading the hovered column is
  // nine thousand Alpine effects re-running every time the pointer crosses a
  // column, for a background colour.
  //
  // THE FIRST FIX WAS WORSE THAN THE PROBLEM, and the number is the reason this
  // comment is long. Rewriting ONE rule's selector looks like the O(1) move, and
  // it is O(1) in writes: what it is not is O(1) in MATCHING. Editing a
  // stylesheet invalidates style across the document, so the browser re-matches
  // the new selector against every candidate element. Measured on this pane with
  // 9,200 ticks in the DOM: 1,608ms per hover. That is the "half a second or a
  // second" a reader feels, and it gets worse the more sessions are listed.
  //
  // Toggling an attribute on the matched elements instead is 2.53ms on the same
  // page, 640x faster, because querySelectorAll uses the attribute index and
  // only the handful of nodes that changed are invalidated. The rule is written
  // once and never touched again.
  //
  // TWO SELECTORS in it, so it outranks the utility class it overrides without
  // !important: [data-hot] alone ties with .bg-primary/70 and would then turn on
  // which stylesheet the browser saw last, which is not a thing to leave to load
  // order.
  //
  // One consequence to know: a tick Alpine renders AFTER a hover settles does
  // not carry the attribute, so a re-render mid-hover can leave a new tick in
  // the hot column unlit until the pointer moves again. It costs a frame of
  // accuracy on a hover that is already moving, which is cheaper than making
  // every render consult the hover.
  let hotEls = [];
  function railHot(k) {
    if (!document.getElementById('wt-rail-hot')) {
      const st = document.createElement('style');
      st.id = 'wt-rail-hot';
      // Colour AND size, because at two pixels wide colour alone is a change a
      // reader has to look for, and the point of the link is to be caught out
      // of the corner of the eye while the pointer is somewhere else.
      st.textContent = '[data-tick][data-hot]{background-color:var(--color-primary);'
                     + 'transform:scale(1.5,1.35)}';
      document.head.appendChild(st);
    }
    for (const e of hotEls) e.removeAttribute('data-hot');
    hotEls = (k === null || k === undefined) ? []
      : [...document.querySelectorAll('[data-tick="' + k + '"]')];
    for (const e of hotEls) e.setAttribute('data-hot', '');
  }
  // Which open-and-settle run owns the scroll position: see settlePin.
  let settleSeq = 0;
  // Whether a session deck is up over the card: see rowCardOutside.
  let deckOpen = false;
  // The decks the Branches and Sessions lists opened, as the kit's own handles
  // (a handle read back off the component is a reactive proxy, never === the
  // kit's), and listenRowKeys' one document listener: see "The open row".
  const ROW_DECKS = new WeakSet();
  const rowDeck = (h) => { if (h) ROW_DECKS.add(h); return h; };
  let rowKeysOn = false;
  // Gemini's companion per session, read for a topic card: see readTopicCompanion.
  const COMPANIONS = new Map();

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
    // openFindings' memo, in the closure for the same reason: the fold over
    // the notes store, rebuilt only when the store's array is replaced.
    let findingsMemo = null;
    let replyOpened = null;
    // sessionTree's memo and the Activity query's, for the same reason. The
    // tree was rebuilt on every read (8 to 40ms on the live store) and the
    // Sessions pane reads it from a dozen bindings per render; the query's
    // match ran over 889 reactive rows on each of those reads, and Alpine's
    // dependency tracking, not the matching, was most of the cost: a
    // three-letter query took 18s to draw in the test DOM before these.
    let treeMemo = null, hitMemo = null, rowHitMemo = null, nodesMemo = null, shownMemo = null, topicWebMemo = null;
    let parentMemo = null, groupsMemo = null;
    // When each standing session's usage extract was last read, by short id.
    // Outside Alpine, so the read's own bookkeeping does not re-run the effect
    // that starts it.
    const standingRead = new Map();
    let discussionSeq = 0, discussionKey = '', discussionRowsMemo = null;
    // The all-repo estate, a context above any repo with two views of its own,
    // switched from the sidebar (the shell owns the view state):
    //   Repos     — a card per repo that opts in. Membership and every
    //               descriptive field live in each repo's OWN .web-tools.json
    //               (estate:true, group, note, icon, order); the
    //               estate discovers members by enumerating the account's repos
    //               and reading their configs, served through the registry's
    //               config cache (state/configs.json) with a live-scan fallback.
    //               The registry holds no per-repo config. Cards lay out as a
    //               full-width grid grouped by group (like the pages index).
    //   Stage     — the bench, mounted here and owned by stage.js. It had a
    //               second sub-view, Saved, listing the registry's curated
    //               surfaces/*.surface files and loading one onto the bench;
    //               removed 2026-08-27, because a surface is not a saved
    //               stage. The format kept its reader (lib/kits/surface.js)
    //               and its contract (docs/envelopes/surface.md).
    //   Activity  — one header-nav stop for the estate's live layer, three
    //               sub-tabs on a segmented pill (each still its own shell
    //               view key, so ?view= deep links stay per-sub-view):
    //     Open    : the cross-repo live branches (the activity cache).
    //     To-do   : a personal, general checklist (lists/to-do.json in the
    //               registry). Not repo-scoped and not a surface (no items,
    //               kinds, or curation, just text, done, and an urgent flag
    //               that carries a rail and sorts to the top).
    //     Jots    : quick-captured ideas (lists/jot.json in the registry).
    //               The capture sibling of To-do: same file mechanics, no done
    //               state. A jot waits in the pile until it is promoted
    //               somewhere real (an entry, a task, a to-do) or deleted.
    //               The trio reads as a gradient of commitment: a jot is
    //               unshaped intent, a to-do is shaped intent, an open branch
    //               is intent in flight.
    //     Pins    : internal links kept at hand (lists/pin.json in the
    //               registry), rendered above the two lists in the Lists
    //               pane. Off the commitment gradient on purpose: a pin is
    //               not intent but memory, a pointer to something that
    //               already has a home elsewhere.
    // One component renders every estate view; `tab` reads the shell view.
    // Public (no token): the public default card only, no lists.
    // Membership and hiding: docs/manifest.md.
    // Activity's sub-views, each its own shell view key so a ?view= deep link
    // opens the pane it names. Named once because four places read the set (the
    // pill row's x-show, the two composite wrappers, and the `tab` getter), and
    // when there were three the list was written out four times and a fourth
    // pane meant finding all four.
    // State joined on 2026-08-23. It was a nav stop of its own, one row up
    // beside Repos and Stage, which put the estate's own motion in two places:
    // Activity said what the estate DID, State said whether the caches that
    // know it are current, and a reader chasing "is this actually up to date"
    // had to leave the view asking the question to find the answer. They are
    // two readings of one subject, which is what this pill row is for.
    //
    // Routes left on 2026-09-08, and Writes arrived the same day, so the row
    // is the same length by coincidence rather than by trade. Routes was the
    // one pane here keyed to something other than the estate: a hand-authored
    // registry of ONE repo's own destinations, which is what every Map tab is,
    // sitting in a row of cross-repo crawl caches.
    // The Activity view's pills: its pane switch and the filter rows under it.
    // Tighter on a phone, as the Map's chips are (mapChip), so a row of them
    // takes less of a small screen.
    const estatePill = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium';
    // One topic of one session on the Topics tab's lists, where `i` is an
    // item of RepoSessionsCache.topicItems: its kind, its name (opening the
    // session at it), its day, and its area and pull requests as labels.
    const topicItemRow = `
      <div class="flex items-baseline gap-2 min-w-0 py-1">
        <i class="ph text-base-content/50 shrink-0 self-center" :class="topicKindIcon(i.kind)"
           :data-title-tip="(TOPIC_KINDS.find(k => k.key === i.kind) || {}).label || 'No kind'"></i>
        <button @click="openTopicItem(i)" class="min-w-0 truncate text-left cursor-pointer hover:text-primary"
                :data-title-tip="i.title" data-title-tip-lead="Session" x-text="i.topic"></button>
        <span class="ml-auto flex items-baseline gap-2 shrink-0">
          <template x-for="p in i.prs.slice(0, 3)" :key="p">
            <a :href="topicPrHref(p)" target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary cursor-pointer" x-text="p"></a>
          </template>
          <span class="text-xs text-base-content/40 max-sm:hidden" x-text="i.sub || i.area || ''"></span>
          <span class="font-mono text-xs text-base-content/40 tabular-nums" x-text="i.day"></span>
        </span>
      </div>`;
    //
    // Compactions joined on 2026-11-10: the summaries the harness writes when a
    // session's context fills, read from the session store. Another list of
    // records beside Sessions and Chats, so it sits after them; the query does
    // not reach it, so it sits before the set-apart State only in
    // order, and its pane fills the height (listsFill) for its list and strip.
    //
    // Usage joined on 2026-11-13 (named Token usage on 2026-12-14): where
    // token spending goes across the sessions, read from the session store's
    // usage extracts. It follows
    // Compactions, the other pane drawn from that store, and leads the
    // set-apart group with State: a reading taken across the work
    // rather than a list of it, which the query does not reach.
    //
    // Walkthroughs joined on 2026-12-01: the walkthroughs stored once and
    // opened by a short id (#look=), a list of records the sessions made, so
    // it follows Compactions at the end of the pane group. It became Rendered
    // on 2026-12-04 (inquiry activity-scope-51a6xp): each page or app view
    // with the merged changes that reached it, the walkthroughs a tab inside.
    //
    // Inquiries joined on 2026-12-02, at the owner's word of 2026-12-01 that
    // it "should be part of Activity, not its own view": the inquiry records
    // in inquiries/, standing questions sessions take positions on.
    // It moved to the front of the row and became Activity's door on
    // 2026-12-02, at the owner's word that day.
    //
    // Tasks joined on 2026-12-04, beside Inquiries: every tracker task the
    // estate declares, the estate-wide list the inquiry inquiries-tasks-view
    // asked for (questions 2 and 3), with the two record kinds kept apart.
    //
    // On 2026-12-09 (owner) Local work and Compactions left the row: Local
    // work's captured conversations and Compactions became tabs of Sessions,
    // and its checkouts a Map tab. Tasks left the row for its overflow menu
    // (ACTIVITY_MORE) and stays an Activity pane at ?view=tasks.
    // Research joined on 2026-12-09, after Inquiries: the estate's research
    // declarations as a list beside a probe's record (inquiry research-tab).
    const ACTIVITY_TABS = ['inquiries', 'tasks', 'research', 'branches', 'sessions', 'writes', 'chats', 'rendered', 'token-usage', 'state'];
    // The Activity panes the row leaves out, listed in the menu at its end.
    const ACTIVITY_MORE = [
      { key: 'tasks', label: 'Tasks', icon: 'ph-kanban', note: 'Every tracker task the estate declares' },
    ];
    // The Sessions view's tab keys. list and table are the Sessions tab's two
    // layouts; compactions and local arrived on 2026-12-09 from Activity's row.
    const SESSION_TABS = ['list', 'table', 'repos', 'counts', 'gemini', 'compactions', 'local'];
    // The Gemini tab's three orderings (&order=), Latest the default.
    const GEMINI_ORDERS = ['latest', 'area', 'topic'];
    // Work this component starts on a timer, and a view's reads on arrival,
    // run as a job (gh-boot.js, the job ledger) so the floor panel's Traffic
    // page can name it; bare where the ledger is absent. One component backs
    // several views, so a view's job is named for the view it read for.
    const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
    const VIEW_NAMES = { 'token-usage': 'Token usage' };
    const viewName = (v = window.__app?.view) => VIEW_NAMES[v] || (v ? v[0].toUpperCase() + v.slice(1) : 'Repos');
    const viewJob = (v, what, cause, fn) => asJob(viewName(v) + ': ' + what, cause, fn);
    // A method a tap calls bare re-enters itself inside its job with IN_JOB,
    // after its guard, so a tap that reads nothing opens no job.
    const IN_JOB = Symbol('in a job');
    // Which repo the routes belong to: the app's own, and the app lives
    // here. Only branchRoutes reads it now, to refuse the question for any
    // other repo's branch rather than guess at it. The manifest and vocabulary
    // paths went with the pane; the shell holds them beside the join.
    const ROUTES_REPO = 'mehrlander/web-tools';
    // Seed for a brand-new surface: v2, since a reader now exists. Inert until
    // filled, so saving as-is is safe.
    const SURFACE_TEMPLATE = {
      manifest: { name: '', description: '', category: 'showcase',
                  schema: { name: 'surface', version: 2 } },
      items: [],
    };
    // A read that feeds a write must not come out of the browser's 60-second
    // HTTP cache (GH.FRESH); lists-view.js states the reason in full.
    const FRESH = () => (window.GH && window.GH.FRESH) || { cache: 'no-store' };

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
    const agePill = (item, keys, what, fresh, action, tip) => `
      <button @click="${action || `window.__app?.goState('${item}')`}"
              class="flex items-center gap-1.5 text-base px-2 py-1 rounded-lg transition-colors
                     hover:text-primary hover:bg-base-200"
              :class="pillRead(${keys}).failed && !pillRead(${keys}).checking ? 'bg-warning/10 text-base-content/70' : 'text-base-content/50'"
              :data-title-tip="'${what}: ' + pillTip(${keys}, '${tip || 'tap for its State row: what builds it, what it costs, and Refresh'}')
                      + (${fresh || 0} ? '. ' + ${fresh || 0} + ' row(s) re-read since, from a file card opened on them' : '')">
        <i class="ph text-base" :class="pillRead(${keys}).checking ? 'ph-circle-notch animate-spin'
                                      : pillRead(${keys}).failed ? 'ph-warning text-warning'
                                      : '${action ? 'ph-arrow-clockwise' : 'ph-stack-simple'}'"></i>
        <span x-text="pillText(${keys})"></span>
        <span x-show="${fresh || 0}" class="w-1.5 h-1.5 rounded-full bg-success/60 shrink-0"></span>
      </button>`;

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

    // ── One branch, stated in full ──────────────────────────────────────────
    // The body of a branch row, shared by the two places that draw one: the
    // Branches pane, where it is the list, and the Sessions pane, where it
    // nests under the session that made it. One definition, because a second
    // copy would have drifted the moment either gained a control, and because
    // what a reader wants to know about a branch does not change with where
    // the branch is being read.
    //
    // Everything here reads `row` from the surrounding scope, so a caller
    // supplies its own wrapper and binds `row` however it likes: the Branches
    // pane through its x-for, the Sessions pane through an x-data alias on
    // each nested branch.
    //
    // `nested` makes three changes and no more:
    //   the subject rides the identity row instead of taking a line, so one
    //     branch is one row at desktop width and wraps at phone width;
    //   the Claude session mark goes, since the row already sits under the
    //     session it would name;
    //   nothing else, on purpose. The GitHub menu, the files card, the Stage
    //     control, the route chips, the landed verdict and the ahead/behind
    //     pair are the same controls with the same hover cards, because a
    //     branch read here is the same branch.
    const branchRowBody = (opts = {}) => `
                  <div class="flex items-center gap-2 min-w-0" data-part="title">
                    <!-- The repo, as its estate icon plus its short name, and a
                         control rather than a label: it opens the same GitHub
                         menu the sidebar's Repos rows carry, for the repo this
                         branch is in. The icon is the one the repo declares for
                         its estate card, so a row is identifiable by its mark
                         before the name is read, which is the whole point of a
                         repo owning one. Left-aligned panel: this trigger leads
                         its row. -->
                    <button @click.stop="repoChipMenu(row.repo, $event)"
                            @mouseenter="repoChipHover(row.repo, $event)" @mouseleave="repoChipLeave()"
                            :aria-label="'Repo menu: ' + row.repo"
                            class="cursor-pointer flex items-center gap-1.5 shrink-0 font-mono text-base text-base-content/50 hover:text-primary transition-colors">
                      <span class="inline-flex shrink-0" x-html="repoMarkHtml(row.repo)"></span>
                      <span x-text="repoShort(row.repo)"></span></button>
                    <span class="text-base-content/30 shrink-0">/</span>
                    <!-- The branch name opens the branch HERE: the full-viewport
                         detail takeover below, swipeable through this list.
                         Staging the diff, its old action, moved into the GitHub
                         menu as "Stage changed files". -->
                    <!-- The deck swipes through the list this row was opened
                         FROM: the branch list in the Branches pane, and this
                         session's own branches in the Sessions tree, which is
                         what a reader who opened one of them means by "next".
                         The siblings binding exists only in the nested
                         wrapper, so
                         the typeof guard is what keeps one markup body honest
                         in two scopes. -->
                    <!-- On a phone, the SLUG; at sm and up, the whole name.
                         The same call deckChrome makes for the deck header one
                         level up, and for the same reason: every branch here is
                         claude/<slug>, the prefix is seven mono characters that
                         say nothing, and a row at 430px has room for one of the
                         two. Measured after the cluster to the right of this
                         landed: the name was showing four characters of slug,
                         and the prefix is what it was spending the rest on.
                         A hand-named branch has no prefix to drop and shows
                         whole; the full name is in the title either way. -->
                    <button @click="openBranchDetail(row, typeof siblings === 'undefined' ? null : siblings)"
                            class="cursor-pointer font-mono text-base font-semibold truncate hover:text-primary transition-colors text-left min-w-0"
                            :data-title-tip="'Open ' + row.name + ' here; swipe or arrow through the list'">
                      <span class="sm:hidden" x-text="branchShort(row.name)"></span>
                      <span class="hidden sm:inline" x-text="row.name"></span>
                    </button>
                    <!-- PR reference in the GitHub #-number style, plus what
                         became of it. The number alone answered only "is there
                         an open PR", so every merged branch read "no PR" while
                         its work was on main; the word beside it is the state
                         (merged / closed / draft), dropped for a ready open PR
                         since the green rail already says that and the row has
                         better uses for the width. A head with several PRs over
                         its life shows the newest and counts the rest. -->
                    <template x-if="rowPR(row)">
                      <a :href="prUrl(row.repo, rowPR(row).number)" target="_blank"
                         :data-title-tip="(rowPR(row).title || 'Pull request #' + rowPR(row).number)
                                 + ': ' + BRANCH_STATE_NOTE[branchState(row)]
                                 + (rowPR(row).count > 1
                                     ? '\\n' + rowPR(row).count + ' pull requests have been opened for this branch; this is the newest'
                                     : '')"
                         class="flex items-baseline gap-1 shrink-0 font-mono text-base hover:text-primary transition-colors">
                        <span class="font-bold text-base-content/90"
                              x-text="'#' + rowPR(row).number"></span>
                        <span x-show="rowPR(row).count > 1" class="text-xs text-base-content/40"
                              x-text="'+' + (rowPR(row).count - 1)"></span>
                        <!-- The state as a mark, and the word only where there
                             is room for it. The mark is what a phone gets: the
                             row's whole left half is a branch name that already
                             truncates, and spending six characters of it on
                             "merged" costs more than it says once the icon and
                             the tint have said it. Nothing at all for a ready
                             open PR, which is the plain #-number's own meaning
                             and what the green rail carries. -->
                        <template x-if="branchStateMark(row)">
                          <span class="flex items-baseline gap-1" :class="branchStateMark(row).cls">
                            <i class="ph text-sm self-center" :class="branchStateMark(row).icon"></i>
                            <span class="hidden sm:inline text-xs font-medium"
                                  x-text="branchState(row)"></span>
                          </span>
                        </template>
                      </a>
                    </template>
                    <!-- No PR, and the two ways that happens are not the same
                         claim: inside the index's reach it is a fact, past it
                         the index simply cannot see, and saying "no PR" there
                         is how this pane got the merged branches wrong in the
                         first place. -->
                    <span x-show="!rowPR(row) && branchState(row) === 'nopr'"
                          data-title-tip="No pull request has ever been opened for this branch"
                          class="font-mono text-base text-base-content/40 shrink-0">no&nbsp;PR</span>
                    <span x-show="!rowPR(row) && branchState(row) === 'unknown'"
                          :data-title-tip="'The crawl reads the newest pull requests per repo, and this branch is older than that read reaches'
                                  + (row.prReach ? ' (back to ' + row.prReach.slice(0, 10) + ')' : '')
                                  + ', so whether it ever had one is not known here. Open the branch to check.'"
                          class="font-mono text-base text-base-content/20 shrink-0">PR&nbsp;?</span>
                    <div class="grow"></div>
                    <!-- The row's LIFESPAN, not just its last touch: how long
                         ago the branch's first commit landed, then its latest,
                         as "5d → 2h". One element, so the row gains a fact and
                         not a line; the start is dropped when it rounds to the
                         same label as the tip (a same-day branch) or is not
                         knowable (see branchStart). -->
                    ${opts.nested ? '' : `
                    <span x-show="row.date" class="flex items-center gap-1 text-base shrink-0 tabular-nums"
                          :data-title-tip="branchSpanTitle(row)">
                      <template x-if="branchStart(row)">
                        <span class="flex items-center gap-1 text-base-content/30">
                          <span x-text="branchStart(row)"></span>
                          <i class="ph ph-arrow-right text-xs opacity-70"></i>
                        </span>
                      </template>
                      <span class="text-base-content/50" x-text="agoShort(row.date)"></span>
                    </span>
                    `}
                    <!-- ── The row's trailing cluster ─────────────────────────
                         Two controls, and the pair is the whole navigation
                         model this row answers to (2026-08-27): the NAME takes
                         you ACROSS, one branch to the next through the list you
                         tapped in from, and the CARDS button takes you IN, to
                         this branch's files one at a time.

                         The session row carries the same cluster in the same
                         place, and that is the point. The two panes used to
                         implement opposite halves of one model: a branch had
                         the peer swipe and no direct route to its files, a
                         session had the route to its turns and no peer swipe
                         and no in-app brief at all. Neither row could be read
                         by someone who had learned the other.

                         Cards is PRIMARY and it is the only control here now,
                         the one rule branch-brief's own heading row states: one
                         control wears a colour, and it is the one most readers
                         came to use. ph-cards-three is the house glyph for "read
                         these one at a time" on every surface that has one,
                         which is why a second glyph beside ph-files is not
                         the second files icon the density pass rejected: that
                         one would have been a second COUNT. This is a reader.

                         A ⧉ TO pages/branch.html rode beside it from 2026-08-27
                         to 2026-09-04, and it was one destination too many. The
                         page and the takeover are the SAME component with two
                         hosts (branch-brief.js: "Two hosts, one component"), so
                         the row offered branchBrief twice, once under the name
                         and once under an arrow, and offered the files deck
                         once. What the ⧉ carried alone was the hosted ADDRESS,
                         the thing that survives being sent to somebody, and that
                         is minted in a caption rather than tapped out of a list:
                         a reader in the app is already where the link would take
                         them. Deleting it costs a route to the address, never
                         the address. -->
                  </div>
                  <p x-show="branchLine(row)" data-part="summary"
                     class="${opts.panel ? 'break-words' : 'truncate'} mt-0.5"
                     :class="branchLine(row)?.pr
                               ? 'text-base text-base-content/60'
                               : 'font-mono text-sm text-base-content/40'"
                     :data-title-tip="branchLineTitle(row)"
                     x-text="branchLine(row)?.text"></p>
                  <!-- What a tending pass found about this branch or the PR it
                       heads, one line per open finding, each opening it in the
                       Tending view. A line rather than a badge tip, since a
                       phone never shows a tip, and rare enough that the rows
                       without one pay nothing. -->
                  <template x-for="f in rowFindings(row)" :key="f.id">
                    <button @click.stop="openFinding(f)" data-part="links"
                            class="cursor-pointer flex items-start gap-1.5 mt-1 text-base text-left text-base-content/80 hover:text-primary">
                      <i class="ph ph-plant text-base mt-0.5 shrink-0 text-primary"></i>
                      <span x-text="f.title"></span></button>
                  </template>
                  <!-- TWO COLUMNS, not one wrapping line, and that is what keeps
                       the arrows out of trouble. They used to be the last item
                       in a wrapping flex with ml-auto, so the moment anything
                       ahead of them overflowed (the route chips, on the one repo
                       that has them) they dropped to a line of their own and
                       sat there right-aligned against nothing. A reader loses a
                       row's shape when its rightmost fact moves.

                       The left box wraps within itself and the right box never
                       shrinks, so the arrows hold the right edge on the first
                       line at every width. The route chips then do what the
                       reader asked for without being told: they stay inline on
                       a desktop, where there is room to spare, and fall to a
                       second line on a phone, where there is not. One rule, two
                       behaviours, no breakpoint. -->
                  <div class="flex items-start gap-x-3 mt-2 text-base" data-part="actions">
                    <div class="min-w-0 flex-1 flex items-center flex-wrap gap-x-3 sm:gap-x-4 gap-y-1.5">
                    ${opts.nested ? `
                    <!-- NESTED: the lifespan sits on the control line rather
                         than at the end of the identity row. Inside a tile the
                         identity row is ~120px narrower, and the branch NAME is
                         what was paying for it: at phone width it compressed to
                         a letter and an ellipsis while the dates stayed whole.
                         The name is the thing being identified, so it gets the
                         width and the dates move to the line with room. -->
                    <span x-show="row.date" class="flex items-center gap-1 shrink-0 tabular-nums"
                          :data-title-tip="branchSpanTitle(row)">
                      <template x-if="branchStart(row)">
                        <span class="flex items-center gap-1 text-base-content/30">
                          <span x-text="branchStart(row)"></span>
                          <i class="ph ph-arrow-right text-xs opacity-70"></i>
                        </span>
                      </template>
                      <span class="text-base-content/50" x-text="agoShort(row.date)"></span>
                    </span>
                    ` : ''}
                    <!-- One GitHub button instead of the old Tree + Compare
                         pair. Those two were one tap each and this menu is
                         two, which only pays because the menu holds
                         destinations that had no route at all: the PR's files
                         and checks tabs, the branch's commits, and New pull
                         request, the one action a no-PR row could not reach.
                         It also gives the row's action line back the width the
                         pair was spending. Same anchored-panel pattern as the
                         sidebar's repo menu, sharing its geometry
                         (shell.anchorMenu). What stays OUTSIDE it is anything
                         that is not GitHub navigation: the #-number, the Claude
                         session mark, the files route, and the Stage. Every row
                         left inside opens github.com. -->
                    <!-- The mark alone. The word "GitHub" beside a GitHub logo
                         said nothing the logo had not, and it cost about fifty
                         pixels on the row where pixels are scarce. The caret
                         stays, since that is what says "menu" rather than
                         "link", and the title carries the sentence. -->
                    <button @click.stop="openBranchMenu(row, $event)"
                            @mouseenter="hoverBranchMenu(row, $event)" @mouseleave="hoverLeaveBranchMenu()"
                            :aria-label="'GitHub links for ' + row.name"
                            class="cursor-pointer flex items-center gap-0.5 shrink-0 text-base-content/70 hover:text-primary transition-colors">
                      <i class="ph ph-github-logo text-lg"></i><i
                        class="ph ph-caret-down text-xs opacity-50"></i></button>
                    <!-- The row's three local controls, together and to the LEFT
                         of the routes chips. Order is the point: the session
                         mark used to sit AFTER the routes, which are hub-only
                         and variable width, so on the one repo that has them it
                         landed halfway across the row while every other row
                         carried it at the left. A mark a reader scans down a
                         column for cannot move with a neighbour's width. -->
                    <!-- The Claude session that authored the branch: its logomark
                         in brand color, no label. Read from the branch's own
                         Claude-Session commit trailer, so it resolves for a
                         branch with no PR at all (most of this list); the guide
                         PR footer is the fallback. Gating this on row.pr is what
                         used to leave it dark for every PR-less row.
                         No backticks in here: this markup is a JS template
                         literal, and one would end it mid-component. -->
                    <!-- The slot is RESERVED, not collapsed, and that is the
                         point of moving the mark here at all. A row whose
                         branch has no resolvable session (a branch nobody
                         authored from Claude Code) would otherwise pull the
                         files control and the Stage one glyph left, and a route
                         a reader aims at down a column cannot sit at a
                         different x on every row. One glyph of empty space on
                         the rare row buys a straight column on all of them. -->
${opts.nested ? '' : `
                    <!-- w-4 on the MARK, w-6 on the SLOT, and the two sizes
                         are answering different questions. The slot is the
                         column every row aims a glyph at, so it stays a full
                         icon wide whether or not this row has a session. The
                         mark inside it is sized against what a reader compares
                         it to, the text-lg glyphs along the row, whose drawn
                         extent is 14.75 to 16px; at the kit's default w-6 the
                         mark drew 22.75px and read as sitting above the line.
                         Same correction as the Sessions row's counts line. -->
                    <span class="w-6 shrink-0 flex justify-center">
                    <template x-if="branchSessionUrl(row)">
                      <span class="contents" x-html="branchSessionMarks(row)"></span>
                    </template>
                    <!-- A row with no session to open (another assistant's,
                         or Claude's with none resolved) shows its assistant's
                         mark, unlinked. -->
                    <template x-if="!branchSessionUrl(row) && branchAssistantMark(row)">
                      <span class="flex shrink-0 cursor-default" :data-title-tip="branchAssistantTitle(row)"
                            x-html="branchAssistantMark(row)"></span>
                    </template>
                    </span>
                    `}
                    <!-- FILES: the route the row was missing. The branch name
                         opens the detail too, but on the GUIDE where there is
                         one, so "show me what changed" cost a tap, a read and a
                         second tap. This is that destination on its own glyph,
                         the one the detail's file deck already wears, and it is
                         the same control as the scan's verdict rather than a
                         second files icon beside it: one glyph, saying as much
                         as is known about this branch's files.

                         TWO numbers, and the same two on every row: how many
                         files this branch changed, and how many of them are new.
                         Both are free, since the crawl compares every open PR
                         head against its default for the ahead/behind pair and
                         every file in that response carries a status and a line
                         count. A row with stranded content adds one more thing,
                         the missing count in amber, which opens the pane already
                         filtered to those files.

                         Two is the row's budget, so removals, renames and the
                         line totals live in the hover, which is a small table
                         rather than a sentence. Those are the numbers a reader
                         wants once, not the ones they scan a list for.

                         The landed RATIO used to ride here too, so a scanned
                         row read 28/80 landed 11 missing * while an unscanned
                         row read nothing at all: four mono elements on the busy
                         rows, none on the quiet ones, and no column a reader
                         could scan. The ratio is a verdict and this is a route,
                         so the verdict moved to where there is room to state it
                         whole (the hover, and the Files pane's own strip, which
                         names all three classes). What stays on the row is the
                         count every row can carry and the one flag worth
                         raising unasked.

                         The asterisk is the no-merge-base caveat, and it covers
                         both numbers: there the compare fell back to the
                         branch's recent history, so the counts span more than
                         the branch itself. -->
                    <span class="flex items-center gap-3 font-mono tabular-nums shrink-0">
                      <!-- Two pairs, two TRIGGERS. Each opens a card of its own
                           over its own class, which is what a title attribute
                           could never be: one string, in the browser's type, with
                           no links in it. Hovering opens on a fine pointer and
                           tapping opens everywhere, so the card is the row's
                           destination on a phone too; the branch name still opens
                           the detail, and the card carries a second route to it.

                           New files are GREEN, and green now means exactly this
                           everywhere on the row. It used to tint the whole
                           control when the scan found nothing missing, a signal
                           the absent missing count and the Landed chip were
                           already carrying twice over; spending it here is what
                           lets a file-plus glyph read as a different thing from a
                           files glyph at eighteen pixels. The row's palette is
                           one idea: neutral changed, green added, amber
                           stranded. -->
                      <button @click.stop="openRowCard(row, 'changed', $event)"
                              @mouseenter="hoverRowCard(row, 'changed', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'The files this branch changed against ' + row.def"
                              class="cursor-pointer flex items-center gap-1 text-base-content/60 hover:text-primary transition-colors">
                        <i class="ph ph-files text-lg opacity-60"></i>
                        <span x-show="fileParts(row)?.lead" x-text="fileParts(row)?.lead"
                              class="hover:underline underline-offset-2"></span>
                      </button>
                      <template x-if="fileParts(row)?.added">
                        <button @click.stop="openRowCard(row, 'added', $event)"
                                @mouseenter="hoverRowCard(row, 'added', $event)"
                                @mouseleave="hoverLeaveRowCard()"
                                :aria-label="'The files this branch adds that ' + row.def + ' does not have'"
                                class="cursor-pointer flex items-center gap-1 -ml-1 text-success hover:text-primary transition-colors">
                          <i class="ph ph-file-plus text-lg opacity-70"></i><span
                            x-text="fileParts(row).added"
                            class="hover:underline underline-offset-2"></span>
                        </button>
                      </template>
                      <button x-show="row.nMissing" @click.stop="openRowCard(row, 'missing', $event)"
                              @mouseenter="hoverRowCard(row, 'missing', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="verdictTitle(row, 'missing')"
                              class="cursor-pointer text-warning hover:underline underline-offset-2"
                              x-text="row.nMissing + ' missing'"></button>
                      <!-- Words, not an asterisk. It was one amber character
                           whose whole meaning sat in a title, and what it says
                           is that every number beside it measures something
                           WIDER than the branch: the one caveat on this row a
                           reader cannot afford to miss, and the one a phone
                           could never reach. -->
                      <span x-show="row.noBase" class="text-warning"
                            data-title-tip="No shared ancestor with the default branch, so the compare fell back to this branch's recent history and any count here spans more than the branch itself">no merge base</span>
                    </span>
                    <!-- Ahead / behind the default, in COMMITS. A muted ahead of
                         0 flags a branch with nothing to stage (its content
                         already in the default); a dash is unknown (not yet
                         scanned, or the compare failed).
                         Each side is its own trigger now. They carried the word
                         "commits" only in a title attribute, which never appears
                         on a phone, so the pair read as two bare numbers a
                         reader could reasonably take for lines or files. The
                         cards say what they are and list them. -->
                    <!-- ── The row's action, at the end of the line ───────────
                         It used to ride the identity row, right-aligned past
                         the lifespan. It read fine there and cost the one
                         thing that row cannot spare: the NAME, which both
                         identifies the row and opens its brief.

                         Down here it sits among the other icon buttons, where
                         a reader already looks for something to press, and the
                         identity row goes back to being identity. The session
                         row moved its own the same way in the same commit,
                         which is the whole point: one rule, both rows.
                         Measured at 430px, where the session title had been
                         truncating to show-rep… to pay for its cluster.

                         LAST of the row's FIXED items, after the counts and the
                         Stage: facts first, then what acts, the same rule the
                         session row follows. Leading was tried first and
                         rendered; it works and puts the press before the facts,
                         which is not how either row is read. The route chips
                         are the one thing behind it, on the argument their own
                         comment makes below: they are the only item whose width
                         is a branch's data rather than a constant.

                         ONE control, so no cluster to hold together. Two of
                         them travelled in a span, because loose in the wrapping
                         flex they broke apart at 430px and a cluster that
                         splits is not a cluster; the span went with the ⧉,
                         since a span around one button is a wrapper with
                         nothing to wrap.

                         A flex-and-center class pair is what puts the GLYPH on
                         the line rather than merely the button, and no backtick
                         may name it here: this markup is a JS template literal
                         and one would end it mid-component, which is the same
                         trap the Claude-mark comment above records.
                         A bare button is a BLOCK
                         box, so its icon is an inline box baseline-aligned
                         against the button's own strut and sits at the top of
                         it: measured 2026-09-04 at 430px, this glyph's centre
                         was 3px above every other icon on the row while its
                         button box was centred correctly. Every neighbour here
                         is a flex container for the same reason, and the larger
                         font size (text-xl against text-lg) is what made this
                         the one that showed it. -->
                    <!-- Swipe deck is accessed per file class from inside the changed/added dropdown cards -->
                    <!-- WHAT THIS BRANCH IS WORKING ON, as routes. The
                         reciprocal of the Routes pane's per-branch list, off
                         the same data and the same rule, so the two readings
                         cannot disagree: a hit on a narrow file is ON the
                         route, a hit only on a widely shared file is NEAR it
                         and reads ghosted, and the shell never counts.
                         Absent, not empty, for every repo but the hub: routes
                         are one page in one repo and a row from another has no
                         answer here rather than a null one. A tap opens the
                         route, which is the join made useful rather than
                         merely shown.

                         LAST, and it is the only item on this line that earns
                         its position by WIDTH rather than by what it says.
                         Everything ahead of it is a fixed handful of glyphs;
                         this is a chip per route, and a branch touching one
                         widely declared file draws one for each route that
                         declares it (seven, today, for
                         lib/alpineComponents/estate.js, which is the file most
                         of this pane's own work touches). Ahead of the cluster
                         those chips took the rest of the line at 430px and
                         pushed the cards button and the branch-page link down
                         below them, so the row's two controls moved with a
                         neighbour's data. Behind it they wrap under a line
                         whose shape is already settled, and nothing follows
                         them to displace. -->
                    <!-- ── THE PAGES, AS SOMETHING TO OPEN ────────────────
                         Ahead of the routes and behind everything fixed. A frisbee
                         button opens an anchored panel card describing each
                         renderable page with direct toss links, keeping the row
                         compact without spreading horizontal chips. -->
                    <template x-if="branchPages(row).length">
                      <button type="button"
                              @click.stop="openRowCard(row, 'renders', $event)"
                              @mouseenter="hoverRowCard(row, 'renders', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              class="flex items-center gap-1 shrink-0 rounded-full px-1.5 py-0.5 text-sm hover:bg-base-200 transition-colors cursor-pointer"
                              :aria-label="'Renderable pages for ' + row.name">
                        <span class="text-sm select-none leading-none">🥏</span>
                        <span x-show="branchPages(row).length > 1"
                              class="text-xs font-mono text-base-content/60"
                              x-text="branchPages(row).length"></span>
                      </button>
                    </template>
                    <template x-if="branchRoutes(row)">
                      <span class="flex items-center gap-1 flex-wrap min-w-0">
                        <i class="ph ph-signpost text-base text-base-content/40 shrink-0"
                           data-title-tip="Views this branch changes"></i>
                        <!-- An anchor either way. With a ref it is a real link
                             to the view running this branch's bundle; without
                             one (no tip crawled) it keeps the in-shell hop it
                             always had, which is main, and says so in the
                             title. Binding href to url-or-null drops the
                             attribute rather than emitting an empty one, and
                             the click expression short-circuits so a real href
                             navigates normally. -->
                        <template x-for="rt in branchRoutes(row).on" :key="rt.key">
                          <a :href="rt.url || null" target="_blank" rel="noopener"
                             @click.stop="rt.url || openRoute(rt)"
                             :data-title-tip="rt.label + (rt.url ? ', on this branch: ' : ', on main (no tip crawled): ')
                                     + rt.hits.join(', ')"
                             class="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-sm font-medium
                                    bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                             x-text="rt.label"></a>
                        </template>
                        <!-- The near set as ONE chip, not a link, the same slot
                             branch-brief's Look row gives it and off the same
                             fold (routeActivity.nearNote). It was a ghosted
                             link per route here, which is where most of this
                             line's width went: six of the seven chips on a
                             branch touching estate.js were ghosts, and each one
                             offered to open a view the rule says the branch
                             cannot be claimed to change. -->
                        <!-- A NOTE, not a title with cursor-help. The chip's whole
                             meaning is the sentence behind it, and a title reaches
                             no phone and no screenshot while cursor-help is an
                             affordance only a mouse ever sees. kits/title-tip.js opens
                             it on hover, tap and focus alike (html-style mechanics.md, "Notes and
                             cards"). -->
                        <span x-show="branchRoutes(row).near.length"
                              :data-title-tip="nearRoutesNote(row)"
                              class="shrink-0 rounded-full px-2 py-0.5 text-sm
                                     bg-base-200/70 text-base-content/40"
                              x-text="'+' + branchRoutes(row).near.length + ' shared'"></span>
                      </span>
                    </template>
                    </div>
                    <span x-show="row.ahead !== null || row.behind !== null"
                          class="shrink-0 flex items-center gap-2.5 font-mono font-medium tabular-nums">
                      <button @click.stop="openRowCard(row, 'ahead', $event)"
                              @mouseenter="hoverRowCard(row, 'ahead', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'Commits this branch has that ' + row.def + ' does not'"
                              class="cursor-pointer flex items-center gap-0.5 hover:text-primary transition-colors"
                              :class="row.ahead ? 'text-success' : 'text-base-content/70'">
                        <i class="ph ph-arrow-up text-lg"></i><span x-text="row.ahead ?? '–'"></span></button>
                      <button @click.stop="openRowCard(row, 'behind', $event)"
                              @mouseenter="hoverRowCard(row, 'behind', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'Commits ' + row.def + ' has that this branch does not'"
                              class="cursor-pointer flex items-center gap-0.5 text-base-content/70 hover:text-primary transition-colors">
                        <i class="ph ph-arrow-down text-lg"></i><span x-text="row.behind ?? '–'"></span></button>
                    </span>
                  </div>`;
    return {
      description: 'All-repo estate: the membership, activity and notes the estate views share, the Stage\'s bench, and the Activity panes (Branches, Sessions and the rest); the Repos, Lists and Chats views mount their own components',

      template: `
        <div :class="(tab==='lists' || tab==='inquiries' || tab==='research' || sessionsFill) && 'flex-1 min-h-0 flex flex-col'">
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
               The as-of +
               Refresh pair rides the row's right side and belongs to whichever
               pill is lit, since each pane has its own cache and its own crawl.

               To-do and Jot used to be the third and fourth pills here and are
               now the Lists stop. They were a gradient of commitment from a
               captured idea to work in flight, which read well and was still
               wrong: a personal checklist is not the estate's activity, and
               keeping them here cost the two panes that ARE the full column.

               The pill runs at EVERY breakpoint. It used to be the
               narrow-screen form only: on lg+ the set rendered side by side,
               the main column plus a 24rem right rail. That rail held its
               width whether or not it had anything in it, which is a standing
               claim on the page's one scarce axis. One tab at full width, at
               any size, is the same trade the phone was already making. -->
          <!-- The row scrolls sideways inside this holder, and the overflow
               menu sits after it, outside the scroller, so the menu is not
               clipped and the dots stay on screen at every width. -->
          <div x-show="isActivityTab" data-activity-tabs class="flex items-center gap-1 mb-4">
          <div x-effect="tab; $nextTick(() => $el.querySelector('[role=tab][aria-selected=true]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))"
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
                 2026-11-18. The row wrapped until then, and at 390 px the
                 second group took a line of its own above every pane. Every
                 tab draws its icon at every width, and every tab in a group
                 shows the same thing: the panes' names from xl up, the three
                 readings' names from 2xl up, and below that icons alone, open
                 tab included (snag label-only-on-the-selected-option: a tab
                 that spells its name only while open changes width on every
                 tap). That fits the nine on a 390 px line and beside the
                 sidebar at 1280. A wider set scrolls rather than wraps, and
                 the row's x-effect scrolls the open tab into view. -->
            <!-- data-slot names the unit slot an element fills (data/ui-units/
                 codebook.md, "Slots"): this row is the Tabs of every Activity
                 pane, and the query box beside it their Search box. -->
            <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs">
              <!-- Inquiries: the inquiry records in inquiries/
                   (lib/alpineComponents/inquiries.js). First, and Activity's
                   door, since 2026-12-02 (owner): the standing questions are
                   where the work is steered from. It has its own filter box,
                   so the query does not narrow it. -->
              <button role="tab" @click="goSub('inquiries')" :aria-selected="tab === 'inquiries'" data-title-tip="Inquiries" aria-label="Inquiries"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'inquiries' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-seal-question text-lg"></i><span class="hidden xl:inline">Inquiries</span></button>
              <!-- Research: the estate's research declarations, a list beside
                   the open entry's record (lib/alpineComponents/research.js),
                   modeled on Inquiries. It has its own filter box, so the
                   query does not narrow it. -->
              <button role="tab" @click="goSub('research')" :aria-selected="tab === 'research'" data-title-tip="Research" aria-label="Research"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'research' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-flask text-lg"></i><span class="hidden xl:inline">Research</span></button>
              <button role="tab" @click="goSub('sessions')" :aria-selected="tab === 'sessions'" aria-label="Sessions"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'sessions' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-terminal-window text-lg"></i><span class="hidden xl:inline">Sessions</span><span x-show="activityCounts" class="hidden xl:inline font-mono text-sm opacity-60"
                      x-text="activityCounts?.sessions"></span></button>
              <!-- Branches, a pill again since 2026-08-23, and second rather
                   than first. It was demoted to a TAB of Sessions on
                   2026-08-19 on the reading that the pane already nests each
                   session's branches, so the flat list was one tap deeper and
                   nothing was lost. What that missed is that the two panes
                   answer different questions and only one of them is about
                   sessions: the branch scopes (Open, Stranded, Landed,
                   Abandoned) are a cleanup pass over the estate's branches,
                   and a tab inside a session list is the wrong place to run
                   it. Second, not first, because the session is the act and
                   reads as the entry point; the branch is what the act left
                   behind. ?view=branches is its own address. -->
              <button role="tab" @click="goSub('branches')" :aria-selected="tab === 'branches'" aria-label="Branches"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'branches' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-git-branch text-lg"></i><span class="hidden xl:inline">Branches</span><span x-show="activityCounts" class="hidden xl:inline font-mono text-sm opacity-60"
                      x-text="activityCounts?.branches"></span></button>
              <!-- Writes, third: it reads the same commit stream Branches and
                   Sessions do, and asks the one question neither can, which is
                   how much of what lands here is development at all. Beside
                   them rather than after State, because it is a reading of the
                   estate's motion and State is a reading of the caches. -->
              <button role="tab" @click="goSub('writes')" :aria-selected="tab === 'writes'" aria-label="Writes"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'writes' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-pen-nib text-lg"></i><span class="hidden xl:inline">Writes</span><span x-show="activityCounts" class="hidden xl:inline font-mono text-sm opacity-60"
                      x-text="activityCounts?.writes"></span></button>
              <!-- The fourth pane, and the one that is not derived from the
                   repos at all. Branches and Sessions are two readings of git;
                   Chats is a separate VENUE, the conversation half of the work,
                   with no key joining a chat to a branch or a session and no
                   pretence of one. It earns the pill on the same test the other
                   three pass, that it reports where work actually happens, and
                   it is the only one that can say so about thinking done
                   outside a checkout. Its staleness is on the pane rather than
                   hidden, because unlike the others it advances by hand. -->
              <button role="tab" @click="goSub('chats')" :aria-selected="tab === 'chats'" aria-label="Chats"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'chats' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-chats text-lg"></i><span class="hidden xl:inline">Chats</span><span x-show="activityCounts" class="hidden xl:inline font-mono text-sm opacity-60"
                      x-text="activityCounts?.chats"></span></button>
              <!-- Rendered: each page or app view with the merged changes
                   that reached it and the walkthroughs that open on it, the
                   stored walkthroughs a tab inside
                   (lib/alpineComponents/looks.js). The work read from what it
                   produced, so it follows Compactions; the query does not
                   narrow it. -->
              <button role="tab" @click="goSub('rendered')" :aria-selected="tab === 'rendered'" data-title-tip="Rendered" aria-label="Rendered"
                      class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'rendered' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-browsers text-lg"></i><span class="hidden xl:inline">Rendered</span></button>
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
                 filter. With it gone from between them, State sits
                 beside the pane pills. -->
            <div class="contents">
              <!-- The box shows on every Activity pane and narrows all but State,
                   so it is State's Search box only in appearance: the slot is
                   bound off there (data/ui-units/codebook.md, "Slots"), which
                   is also what keeps the find pill off State. -->
              <label class="input input-sm px-2 flex items-center gap-1.5 grow basis-0 min-w-0 max-w-md" :data-slot="tab !== 'state' && tab !== 'rendered' && tab !== 'inquiries' && tab !== 'tasks' && tab !== 'research' && tab !== 'token-usage' && 'frame:search'">
                <i class="ph ph-magnifying-glass text-base-content/40"
                   data-title-tip="Sessions: title, ask, repos, branches, files. Branches: repo, name, PR number and title. Writes: commit message, repo, SHA. Chats: title, tags and summary, in the loaded months."></i>
                <input type="search" x-model.debounce.150ms="activityQuery" data-find-input
                       :placeholder="activityPlaceholder"
                       :data-find-count="tab === 'sessions' && sessionSearchPending ? '' : (activityCounts?.[tab] ?? '')"
                       :data-find-busy="tab === 'sessions' && sessionSearchPending"
                       :data-find-noun="activityNoun" :data-find-also="activityAlso"
                       :data-find-submit="tab === 'sessions' ? 'openSessionResults' : ''"
                       class="grow min-w-0 text-base"
                       aria-label="Search activity">
              </label>
              <!-- State: the caches behind every other pill in this row. It sits
                   here rather than one nav row up because the question it
                   answers ("is what I am looking at current, and when did the
                   estate last move") is asked OF these panes, and a reader had
                   to leave the pane asking it to find the answer. It is not one
                   of them, though: the other four are kinds of work, and this is
                   a reading of the caches they are drawn from. So it sits in a
                   group of its own after the pane pills, and the query does not
                   reach it.

                   Below 2xl every tab here is its icon alone; the pill row's
                   note above says why. -->
              <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs">
                <!-- Token usage: where token spending goes across the sessions,
                     read from the session store's usage extracts
                     (lib/alpineComponents/token-usage.js). It leads this group, so
                     it follows Compactions, the other pane drawn from that
                     store, and it belongs in it: the panes before are lists of
                     the work, and this is a reading taken across them, which
                     the query does not reach. -->
                <button role="tab" @click="goSub('token-usage')" :aria-selected="tab === 'token-usage'" data-title-tip="Token usage" aria-label="Token usage"
                        class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                        :class="tab === 'token-usage' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph ph-gauge text-lg"></i><span class="hidden 2xl:inline">Token usage</span></button>
                <button role="tab" @click="goSub('state')" :aria-selected="tab === 'state'" data-title-tip="State" aria-label="State"
                        class="flex-none flex items-center gap-1.5 px-1 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                        :class="tab === 'state' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph ph-stack-simple text-lg"></i><span class="hidden 2xl:inline">State</span></button>
              </div>
            </div>
            <!-- The AGE PILLS used to sit here, at the end of the pane tabs,
                 where each was a line of its own on a phone reading "as of 1d"
                 above the list it described. They ride their pane's scope chips
                 now, at the end of the row that already asks how far back to
                 look: the age of the reading and the reach of it are one
                 question, and they were being answered a wrapped line apart. -->
          </div>
            <!-- More: the Activity panes the row leaves out (ACTIVITY_MORE),
                 each still at its own ?view= address. While one is open the
                 trigger is lit and shows its icon, since no tab in the row is. -->
            <div class="dropdown dropdown-end flex-none rounded-lg bg-base-200/60 p-0.5" data-activity-more>
              <button type="button" tabindex="0" data-at="activity-more" aria-label="More Activity views" data-title-tip="More Activity views" aria-haspopup="menu"
                      class="flex items-center gap-1.5 px-1.5 sm:px-2 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="activityMoreOpen ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <template x-if="activityMoreOpen"><span class="flex items-center gap-1.5"><i class="ph text-lg" :class="activityMoreOpen.icon"></i><span class="hidden xl:inline" x-text="activityMoreOpen.label"></span></span></template>
                <i class="ph ph-dots-three text-lg"></i></button>
              <ul tabindex="0" role="menu" class="dropdown-content menu menu-sm z-30 mt-1 w-56 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
                <template x-for="m in activityMore" :key="m.key">
                  <li role="none"><button type="button" role="menuitem" @click="goSub(m.key); document.activeElement?.blur?.()" :data-title-tip="m.note"
                          class="text-base" :class="tab === m.key && 'menu-active'">
                    <i class="ph text-lg" :class="m.icon"></i><span x-text="m.label"></span></button></li>
                </template>
              </ul>
            </div>
          </div>

          <!-- ── Activity composite ────────────────────────────────────────
               One container for the pair: the pill row above picks which pane
               is visible ('hidden' class per inactive pane) and the visible one
               takes the full content column. There is no breakpoint in here.
               The panes carried lg:block until 2026-08-03, which overrode the
               'hidden' toggle on lg+ and rendered every one at once; see the
               pill row's note for why that layout went. -->
          <div x-show="isActivityTab"
               class="flex flex-col" :class="(tab==='inquiries' || tab==='research' || sessionsFill) && 'flex-1 min-h-0'">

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
               web-tools-private/sessions/README.md. -->
          <div class="flex-1 min-w-0" :class="tab==='sessions' ? (sessionsFill ? 'min-h-0 flex flex-col' : '') : 'hidden'"
               :style="'--scope-gutter:' + scopeGutter + 'px'"
               x-effect="tab === 'sessions' && authed && loadRouteJoin().catch(() => {})">
            <!-- The sessions crawl is lighter than the branch scan but not
                 instant: a tree read, then up to 120 record blobs six at a
                 time, which is the same tens of seconds on a cold pass. It had
                 a spinner and a word; it draws the same bar as Branches now. -->
            ${crawlBar('sessions', 'sessionsBusy')}
            <p x-show="!authed" class="text-base text-base-content/60">
              Session records live in the private registry. Add a token on Repos to see them.
            </p>

            <!-- ── Tabs ─────────────────────────────────────────────────────
                 The list answers what happened. Repos and Counts answer what
                 SHAPE this is, which no list of rows can: a session holds
                 several branches, a branch holds one session, and that fan is
                 the whole reason the list nests this way round. They read the
                 same two caches the list does, so a tab costs one render and
                 no fetch.

                 ONE LINE, as the pane row above: an icon per tab, with every
                 tab's name from sm up. Repos replaced the Stars tab and the
                 repo graph on 2026-11-18. -->
            <div x-show="authed" class="flex items-center gap-2 flex-wrap" :class="(sessionLayoutTab || sessionTab === 'gemini') ? 'mb-2' : 'mb-3'">
              <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:subtabs">
                <template x-for="l in [
                    { key: 'sessions', label: 'Sessions', icon: 'ph-clock-counter-clockwise', note: 'The standing sessions, then every other session grouped by the standing session that started it, as cards with the branches each left behind nested under it, or as a sortable, queryable table' },
                    { key: 'repos',    label: 'Repos',    icon: 'ph-graph', note: 'Each repo and the repos it is worked with: nearer the more of its sessions they shared' },
                    { key: 'counts',   label: 'Counts',   icon: 'ph-chart-bar-horizontal', note: 'Branches per session, and sessions per branch' },
                    { key: 'gemini',   label: 'Gemini',   icon: 'ph-sparkle', note: 'The session topics Gemini wrote, in one place: the latest summaries, or the same topics by area or by topic, with when Gemini last wrote and how far the session records are ahead of it' },
                    { key: 'compactions', label: 'Compactions', icon: 'ph-arrows-in-line-vertical', note: 'The summaries the harness wrote each time the context of a session filled, newest first' },
                    { key: 'local', label: 'Local', icon: 'ph-laptop', note: 'Codex and Gemini conversations captured on the Lenovo' },
                  ]" :key="l.key">
                  <button role="tab" @click="l.key === 'sessions' ? openSessionsTab() : setSessionTab(l.key)" :data-at="'session-tab-' + l.key" :data-title-tip="l.note" :data-title-tip-lead="l.label"
                          :aria-selected="l.key === 'sessions' ? sessionLayoutTab : sessionTab === l.key" :aria-label="l.label"
                          class="flex flex-none items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="(l.key === 'sessions' ? sessionLayoutTab : sessionTab === l.key) ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph text-lg" :class="l.icon"></i><span class="hidden sm:inline" x-text="l.label"></span></button>
                </template>
              </div>
              <!-- The topic filter, lit, wherever it narrows what is drawn:
                   the table's session and pair grains, which are built off
                   scopedSessions. The cards dropped it on 2026-12-18. The other tabs read every
                   row, so it stays dark there rather than claiming a filter
                   they do not apply. The cross clears it. -->
              <!-- The Open button, which set the topic filter to status:open,
                   was retired on 2026-12-02 on the owner's word that the filter
                   is not useful (inquiry topics-view-b7jhda). An address that
                   carries status:open still narrows the rows, and the lit chip
                   below names and clears it. -->
              <button x-show="sessionTopic && sessionTab === 'table'"
                      x-cloak @click="setSessionTopic('')"
                      :data-title-tip="sessionTopicChip().tip"
                      class="${estatePill} bg-primary/10 text-primary">
                <i class="ph" :class="sessionTopic.startsWith('status:') ? 'ph-hourglass-medium' : 'ph-tag'"></i><span class="font-mono" x-text="sessionTopicChip().label"></span>
                <span class="font-mono opacity-60" x-text="queriedSessions.length"></span>
                <i class="ph ph-x"></i></button>

              <!-- The filter, now set from the header's find bar, also matches
                   the captured prompts and replies whenever a query is set; the
                   count here says what it left, or that the search is running. -->
              <span x-show="sessionDiscussionTab && activityQuery.trim()"
                    class="shrink-0 font-mono text-sm text-base-content/50 tabular-nums"
                    x-text="sessionQueryCount"></span>
              <span x-show="sessionDiscussionTab && discussionError" role="status"
                    class="text-sm text-warning" x-text="discussionError"></span>
              <span x-show="discussionMetadataNote" role="status" data-session-discovery-note
                    class="text-sm text-base-content/60" x-text="discussionMetadataNote"></span>
              <!-- The cache's age, at the end of the tab row. It rode the scope
                   row until 2026-11-16, when the scope group moved beside the
                   timeline and left that row empty. "Crawling…" still replaces
                   the age while a pass runs, which is the one thing this
                   reading has to be able to say about itself. -->
              <div class="ml-auto shrink-0 flex items-center gap-2">
                ${crawlLine('sessions', 'sessionsBusy')}
                ${agePill('sessions', "['sessions','activity']", 'Sessions and branches', 0, 'window.__app?.refreshActivityGroup()', 'tap to check both now')}
              </div>
            </div>

            <!-- ── The tab's own switch, a row under the tabs ──────────────
                 A third level (the Sessions tab's Cards or Table, the Gemini
                 tab's ordering) takes a row of its own under the tab strip,
                 drawn as the Map's second strip (map.js, frame:subtabs), as
                 the owner asked on 2026-12-17: "By area and By topic should
                 appear on a separate row ... As well as Latest? Look for
                 consistent treatment." The Gemini tab's health badge closes
                 the row at its right. -->
            <div x-show="authed && (sessionLayoutTab || sessionTab === 'gemini')" class="flex items-center gap-2 mb-3 min-w-0" data-at="session-switch-row">
              <!-- The Sessions tab's layout switch: Cards (tab=list) or Table
                   (tab=table), over the same filtered rows. -->
              <div x-show="sessionLayoutTab" class="relative flex flex-nowrap min-w-0 max-w-full overflow-x-auto [scrollbar-width:thin] items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 w-fit" role="radiogroup" aria-label="Layout" data-slot="frame:session-layout" data-at="session-layout">
                <template x-for="v in [
                    { key: 'list',  label: 'Cards', icon: 'ph-cards', note: 'Each session as a card, with the branches it left nested under it' },
                    { key: 'table', label: 'Table', icon: 'ph-table', note: 'The same sessions as a sortable table with a filter under every column, one row per session or per session-and-branch pair. Branches have a table of their own on the Branches view' },
                  ]" :key="v.key">
                  <button role="radio" @click="setSessionLayout(v.key)" :data-at="'session-layout-' + v.key" :data-title-tip="v.note" :data-title-tip-lead="v.label"
                          :aria-checked="sessionTab === v.key" :aria-label="v.label"
                          class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                          :class="sessionTab === v.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'">
                    <i class="ph text-base" :class="v.icon"></i><span x-text="v.label"></span></button>
                </template>
              </div>
              <!-- The Gemini tab's ordering switch (&order=): Latest, By area
                   (the Areas list) and By topic (the Topics map), over the
                   same summaries. Areas and Topics were tabs of their own
                   until 2026-12-17 (the owner: "Ok yes can remove them now");
                   their old addresses open these orderings (app/index.html
                   sessionTopicsRedirect). -->
              <div x-show="sessionTab === 'gemini'" class="relative flex flex-nowrap min-w-0 max-w-full overflow-x-auto [scrollbar-width:thin] items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 w-fit" role="radiogroup" aria-label="Order" data-at="gemini-order">
                <template x-for="v in [
                    { key: 'latest', label: 'Latest', icon: 'ph-clock', note: 'The sessions Gemini summarized most recently, each with its latest turn headline' },
                    { key: 'area',   label: 'By area', icon: 'ph-squares-four', note: 'The sessions and topics in each area' },
                    { key: 'topic',  label: 'By topic', icon: 'ph-hash', note: 'Every topic by area and month, with the threads, recurring names and inquiries that join them' },
                  ]" :key="v.key">
                  <button role="radio" @click="setGeminiOrder(v.key)" :data-at="'gemini-order-' + v.key" :data-title-tip="v.note" :data-title-tip-lead="v.label"
                          :aria-checked="geminiOrder === v.key" :aria-label="v.label"
                          class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                          :class="geminiOrder === v.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'">
                    <i class="ph text-base" :class="v.icon"></i><span x-text="v.label"></span></button>
                </template>
              </div>
              <!-- The Gemini tab's health badge: how long ago Gemini last
                   wrote session topics, green while current and amber once
                   session records have waited past the hour the session-start
                   hook allows (WatchFeed.geminiHealth). Its panel-tip holds
                   the times and counts (the owner, 2026-12-17: the health line
                   was explanatory prose). -->
              <button x-show="sessionTab === 'gemini'" type="button" data-at="gemini-health"
                      @click="toggleGeminiTip($el)" @mouseenter="hoverGeminiTip($el)" @mouseleave="leaveGeminiTip($event)"
                      :aria-label="'Gemini topic writes: ' + geminiBadge" :aria-expanded="geminiTip ? 'true' : 'false'"
                      class="ml-auto flex flex-none items-center gap-1.5 rounded-full bg-base-200/60 px-2.5 py-1 text-sm font-medium text-base-content/70 cursor-pointer hover:text-primary">
                <span class="size-2 shrink-0 rounded-full" :class="gemini.health ? (gemini.health.behind ? 'bg-warning' : 'bg-success') : 'bg-base-content/30'"></span>
                <i class="ph ph-sparkle text-base"></i>
                <span class="font-mono tabular-nums" x-text="geminiBadge"></span>
              </button>
            </div>
            <!-- ── The standing sessions, at the head of the Sessions list ──
                 The owner, 2026-12-18: the list "wasn't designed for our
                 standing sessions". Two groups of rows (standingRows): the
                 Programs, one row per program declaring a session, and the
                 Other standing sessions, declared beside them under
                 the key standing. Each row: the mark and name, the status its last
                 closing state gives (and the owner's ask where a workthread or
                 topic carries one), last activity, and the workthreads it
                 took part in as the line under it. The disclosure holds what
                 the retired Programs tab held: context now, compactions, PRs,
                 the workthreads' next steps and the open topics. Everything
                 else follows under Other, grouped by the standing session
                 that started it. Not under an address list (&list=), where the address named
                 the rows to draw. -->
            <div x-show="authed && sessionTab === 'list' && !sessionStrip && activeSessionScope !== 'list' && standingRows.length"
                 class="flex flex-col gap-4 mb-4" data-standing-sessions
                 x-effect="tab === 'sessions' && sessionTab === 'list' && authed && standingRows.length && (loadStandingKits(), loadStandingUsage(), loadStandingThreads())">
              <template x-for="grp in standingGroups" :key="grp.key">
                <section class="flex flex-col min-w-0" data-pattern="list" data-part="list" :data-standing-group="grp.key">
                  <h3 class="px-2 pb-1 text-sm font-semibold uppercase tracking-wide text-base-content/50" x-text="grp.label"></h3>
                  <template x-for="r in grp.rows" :key="r.p.key">
                    <div x-data="{ open: false, topics: false }" class="flex flex-col gap-1 px-2 py-2 border-b border-base-200 min-w-0"
                         data-part="item" data-standing-row :data-standing-program="r.p.name" :data-status="r.status.ask">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <template x-if="standingIconSrc(r.p)"><img :src="standingIconSrc(r.p)" alt="" class="size-7 shrink-0"></template>
                        <span x-show="!standingIconSrc(r.p)" class="w-7 shrink-0 text-center text-xl leading-none" x-text="r.p.emoji || '•'"></span>
                        <button type="button" @click="r.row ? openSessionDetail(r.row) : window.open(r.url, '_blank', 'noopener')"
                                class="shrink-0 max-w-[45%] sm:w-28 truncate text-left text-base font-semibold hover:text-primary" data-part="title"
                                :data-title-tip="r.row ? 'Open the session' : 'No record of this session yet; opens it on claude.ai'" x-text="r.name"></button>
                        <span class="shrink-0 sm:w-36"><span x-show="r.status.mark || r.status.label" class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm"
                              :class="r.status.owner ? 'bg-primary/10 text-primary font-medium' : r.status.ask === 'working' || r.status.ask === 'merge' ? 'bg-base-200 text-base-content/70' : 'text-base-content/50'"
                              :data-title-tip="r.status.note" data-part="meta">
                          <span x-show="r.status.mark" class="leading-none" x-text="r.status.mark"></span><span x-show="r.status.label" x-text="r.status.label"></span></span></span>
                        <!-- The owner's ask, where a workthread or topic waiting
                             on the owner says it: on the title row from sm up. -->
                        <span class="hidden sm:block min-w-0 flex-1 truncate text-sm text-base-content/80" data-standing-ask
                              :data-title-tip="r.status.owner && r.asked || null" x-text="r.status.owner ? r.asked : ''"></span>
                        <span x-show="r.at" class="ml-auto shrink-0 font-mono text-sm text-base-content/50" :data-title-tip="'Last activity ' + r.at" x-text="agoShort(r.at)"></span>
                        <a :href="r.url" target="_blank" rel="noopener" data-title-tip="Open on claude.ai" aria-label="Open on claude.ai"
                           class="shrink-0 inline-flex items-center text-base-content/50 hover:text-primary" :class="r.at ? '' : 'ml-auto'"><i class="ph ph-arrow-square-out text-base"></i></a>
                      </div>
                      <p x-show="r.status.owner && r.asked" class="sm:hidden pl-9.5 text-sm text-base-content/80 line-clamp-2 min-w-0" x-text="r.asked"></p>
                      <!-- The secondary line: the workthreads it took part in, or
                           its open topics where the list names it in none; then
                           the sessions it started and the disclosure. -->
                      <div class="pl-9.5 flex items-center gap-3 text-sm text-base-content/55 min-w-0" data-part="meta">
                        <span x-show="r.threads" class="min-w-0 flex-1 truncate" data-standing-threads
                              x-text="(r.threads || []).map(t => t.title).join(' · ')"></span>
                        <span x-show="!r.threads && r.open.length" class="min-w-0 flex-1 truncate"
                              x-text="r.open.map(t => t.topic).join(' · ')"></span>
                        <span x-show="!r.n" class="min-w-0 flex-1 text-base-content/50">No record of this session yet</span>
                        <span x-show="r.n && !r.threads && !r.open.length" class="flex-1"></span>
                        <button x-show="r.workers" type="button" @click="openStandingGroup(r.p)" data-standing-workers
                                class="shrink-0 inline-flex items-center gap-1 hover:text-primary"
                                :data-title-tip="'Show the sessions ' + r.p.label + ' started, under Other'">
                          <i class="ph ph-tree-structure text-base text-base-content/40"></i><span x-text="r.workers"></span><span class="hidden sm:inline" x-text="r.workers === 1 ? 'session' : 'sessions'"></span></button>
                        <button x-show="r.n && (r.threads || r.open.length || r.prs.length || standingUse(r))" type="button" @click="open = !open" :aria-expanded="String(open)"
                                class="shrink-0 inline-flex items-center gap-1 hover:text-primary" data-standing-disclosure
                                :data-title-tip="r.unlisted ? 'The workthreads list names this session in no open workthread, so its open topics show instead' : 'Workthreads, PRs, context and compactions'">
                          <i class="ph text-base text-base-content/40" :class="r.threads ? 'ph-list-checks' : 'ph-tag'"></i>
                          <span x-text="r.threads ? r.threads.length : r.open.length"></span><span class="hidden sm:inline" x-text="r.threads ? (r.threads.length === 1 ? 'thread' : 'threads') : (r.open.length === 1 ? 'topic' : 'topics')"></span>
                          <template x-if="r.prs.length"><span class="inline-flex items-center gap-1 ml-1.5"><i class="ph ph-git-pull-request text-base text-base-content/40"></i><span x-text="r.prs.length"></span></span></template>
                          <i class="ph text-xs text-base-content/40" :class="open ? 'ph-caret-up' : 'ph-caret-down'"></i></button>
                      </div>
                      <template x-if="open">
                        <div class="pl-9.5 min-w-0 flex flex-col gap-1 text-sm" data-part="links">
                          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-base-content/70">
                            <button x-show="r.row" type="button" @click="openSessionDetail(r.row)" class="font-mono hover:text-primary"
                                    data-title-tip="Open the session" x-text="r.row?.id || ''"></button>
                            <span x-show="r.p.scope" class="text-base-content/50" x-text="r.p.scope"></span>
                            <button x-show="!r.p.other" type="button" @click="window.__app?.goProgram?.(r.p.name)" class="hover:text-primary">Program</button>
                            <template x-if="standingUse(r)">
                              <span class="contents">
                                <span class="inline-flex items-center gap-1" data-standing-context
                                      :data-title-tip="'Context now: ' + standingUse(r).context.toLocaleString() + ' tokens, at the last step ' + agoOf(standingUse(r).at)">
                                  <i class="ph ph-stack text-base text-base-content/40"></i><span x-text="Math.round(standingUse(r).context / 1000) + 'k'"></span></span>
                                <a x-show="standingUse(r).last" :href="'?view=sessions&tab=compactions&item=' + encodeURIComponent(standingUse(r).last?.id || '')" data-standing-compactions
                                   @click="if (!$event.metaKey && !$event.ctrlKey && !$event.shiftKey) { $event.preventDefault(); window.__app?.goCompactions?.({ item: standingUse(r).last.id }) }"
                                   :data-title-tip="'Open the last compaction summary, ' + Math.round((standingUse(r).last?.before || 0) / 1000) + 'k before'"
                                   class="inline-flex items-center gap-1 hover:text-primary">
                                  <i class="ph ph-arrows-in-line-vertical text-base text-base-content/40"></i>
                                  <span x-text="standingCount(standingUse(r).count, 'compaction') + ', last ' + agoShort(standingUse(r).last?.at)"></span></a>
                              </span>
                            </template>
                            <template x-for="w in r.waits" :key="w.w">
                              <span class="inline-flex items-center gap-1" :data-title-tip="w.mark?.tip">
                                <i class="ph text-base" :class="[w.mark?.icon, w.w === 'owner' ? 'text-primary' : 'text-base-content/40']"></i><span x-text="w.n"></span></span>
                            </template>
                          </div>
                          <template x-for="b in r.prs" :key="b.repo + '#' + b.pr.number">
                            <a :href="prHref(b)" target="_blank" rel="noopener" class="flex items-baseline gap-2 min-w-0 hover:text-primary">
                              <i class="ph ph-git-pull-request shrink-0 self-center text-base text-base-content/40"></i>
                              <span class="shrink-0 font-mono text-base-content/50" x-text="b.repo.split('/').pop() + ' #' + b.pr.number"></span>
                              <span class="min-w-0 truncate" x-text="b.pr.title || b.name"></span>
                              <span x-show="b.pr.draft" class="badge badge-sm badge-ghost">draft</span></a>
                          </template>
                          <template x-for="t in (r.threads || [])" :key="t.id">
                            <div class="flex flex-col gap-0.5 min-w-0" data-standing-thread :data-state="t.state || null">
                              <div class="flex items-baseline gap-2 min-w-0">
                                <i class="ph shrink-0 self-center text-base" :class="[threadMark(t)?.icon, t.waitsOn === 'owner' ? 'text-primary' : 'text-base-content/40']"
                                   :aria-label="threadMark(t)?.tip" :data-title-tip="threadMark(t)?.tip + (t.waiting ? ': ' + t.waiting : '')"></i>
                                <a x-show="threadHref(t)" :href="threadHref(t)" target="_blank" rel="noopener" class="min-w-0 font-medium hover:text-primary" x-text="t.title"></a>
                                <span x-show="!threadHref(t)" class="min-w-0 font-medium" x-text="t.title"></span>
                                <span class="badge badge-sm badge-ghost shrink-0" x-text="t.state"></span>
                              </div>
                              <div x-show="t.next" class="flex items-start gap-1.5 pl-6 text-base-content/60 min-w-0">
                                <i class="ph ph-arrow-bend-down-right shrink-0 self-center text-sm" aria-label="Next"></i>
                                <span class="min-w-0 line-clamp-2" x-text="t.next"></span>
                              </div>
                            </div>
                          </template>
                          <button x-show="r.threads && r.open.length" type="button" @click="topics = !topics" :aria-expanded="String(topics)"
                                  class="self-start inline-flex items-center gap-1 text-base-content/60 hover:text-primary" data-standing-topics>
                            <span x-text="standingCount(r.open.length, 'open topic')"></span>
                            <i class="ph text-xs text-base-content/40" :class="topics ? 'ph-caret-up' : 'ph-caret-down'"></i></button>
                          <template x-for="t in ((!r.threads || topics) ? r.open : [])" :key="t.topic">
                            <div class="flex items-baseline gap-2 min-w-0">
                              <i class="ph shrink-0 self-center text-base" :class="[topicMark({ status: t })?.icon, t.waits_on === 'owner' ? 'text-primary' : 'text-base-content/40']"
                                 :aria-label="topicMark({ status: t })?.tip"></i>
                              <span class="min-w-0" x-text="t.topic"
                                    :data-title-tip="topicTip(r.row?.id, t.topic).text" :data-title-tip-lead="topicTip(r.row?.id, t.topic).lead" :data-title-tip-lead-icon="topicTip(r.row?.id, t.topic).icon"></span>
                              <span x-show="t.waiting" class="min-w-0 truncate text-base-content/50" x-text="t.waiting"></span>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>
                  </template>
                </section>
              </template>
            </div>
            <h3 x-show="authed && sessionTab === 'list' && !sessionStrip && activeSessionScope !== 'list' && standingRows.length && sessionNodes.length"
                class="px-2 mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/50" data-standing-other>Other</h3>

            <!-- ── Launched chips ────────────────────────────────────────────
                 Sessions another Claude session started with create_session,
                 rather than the owner: batches of readers and tests, mostly,
                 which crowd a repo's count on the Repos tab. Shown by default
                 and labelled, never left out, since one can be ordinary work;
                 this row shows only them or leaves them out. Every tab follows
                 it, so it is drawn on every tab whose rows are sessions, with
                 counts taken as sessionLaunchedCounts says. The robot is the
                 mark a launched session carries in the list and the table. -->
            <div x-show="showLaunchedChips" x-cloak data-slot="frame:count-chips" data-session-launched
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionLaunched = ''"
                      data-title-tip="Every session, whoever started it"
                      class="${estatePill} transition-colors"
                      :class="!sessionLaunched ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                All<span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.all"></span></button>
              <button @click="sessionLaunched = (sessionLaunched === 'only' ? '' : 'only')" data-launched="only"
                      data-title-tip="Only the sessions another Claude session launched" data-title-tip-lead="Launched"
                      aria-label="Launched by another session"
                      class="${estatePill} transition-colors"
                      :class="sessionLaunched === 'only' ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                <i class="ph ph-robot text-[17px] leading-none" aria-hidden="true"></i>
                <span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.launched"></span></button>
              <button @click="sessionLaunched = (sessionLaunched === 'hide' ? '' : 'hide')" data-launched="hide"
                      data-title-tip="Leave out the sessions another Claude session launched" data-title-tip-lead="Not launched"
                      aria-label="Not launched by another session"
                      class="${estatePill} transition-colors"
                      :class="sessionLaunched === 'hide' ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                <i class="ph ph-user text-[17px] leading-none" aria-hidden="true"></i>
                <span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.rest"></span></button>
            </div>

            <!-- Repo chips, same contract as the Open view's: only repos that
                 actually appear get one, and the row hides below two of them,
                 since a filter with one option is furniture. A session lists a
                 repo when that checkout was its working directory, which is
                 narrower than "worked in" (an absolute-path Read never moves
                 the cwd); the tooltip says so rather than the page carrying a
                 paragraph about it.

                 MARK AND COUNT, no name, like the state chips below: each repo
                 is drawn by its own mark, the one the sidebar and the session
                 cards already use, and the name leads the title-tip. They
                 carried the name in mono until 2026-11-16, and eleven names
                 ran past a phone's width.

                 ONE SIZE OF MARK ACROSS THE TWO ROWS. An emoji's ink fills its
                 em and a Phosphor glyph's about three quarters of it, so at one
                 font size the state chips' emoji drew about half again as tall
                 as these marks (measured 2026-11-16: 17.5px of ink against
                 11.5 to 14.5). The emoji are set at 13px and the marks at
                 17px. An emoji's size varies by platform, so the pair was
                 matched by eye on the owner's desktop (2026-11-17): at 20px
                 and then 18px the marks read larger than the emoji.

                 A REPO THAT DECLARES NO ICON is drawn from its parent, its
                 parent's mark in a dashed ring (repoMarkHtml says how). -->
            <div x-show="authed && (sessionLayoutTab || (sessionDiscussion && sessionRowsTab)) && !sessionsLoading && (sessionRepos.length > 1 || (sessionDiscussion && sessionRepoFilter))" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionRepoFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="!activeSessionRepo ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                All<span class="font-mono opacity-60" x-text="scopedSessions.length"></span></button>
              <template x-for="r in sessionRepos" :key="r.repo">
                <button @click="sessionRepoFilter = (activeSessionRepo === r.repo ? '' : r.repo)"
                        :data-title-tip="'The working directory in ' + r.count + ' of these sessions'" :data-title-tip-lead="r.repo"
                        :aria-label="r.repo + ', ' + r.count" :data-repo="r.repo"
                        class="${estatePill} transition-colors"
                        :class="activeSessionRepo === r.repo ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                  <span class="inline-flex leading-none" x-html="repoMarkHtml(r.repo, { cls: 'text-[17px]' })"></span>
                  <span class="font-mono opacity-60" x-text="r.count"></span></button>
              </template>
            </div>

            <!-- ── State chips ───────────────────────────────────────────────
                 The second narrowing axis, and the one that answers the
                 question a list of sessions is scanned with: which of these
                 still want something. Same contract as the repo row above,
                 including hiding below two options, since a filter with one
                 option is furniture.

                 GLYPH AND COUNT, no label. The glyph is the whole word here:
                 it is the one the reply itself ended with, so a reader who has
                 seen the chat needs no legend, and one who has not gets the
                 sentence in the tooltip. A row of eleven named chips would
                 also not fit a phone, which is the other half of it. -->
            <div x-show="authed && (sessionLayoutTab || (sessionDiscussion && sessionRowsTab)) && !sessionsLoading && (sessionStates.length > 1 || (sessionDiscussion && sessionStateFilter))" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionStateFilter = ''"
                      data-title-tip="Every session in this scope, whatever it closed in, including those that closed in no state at all"
                      class="${estatePill} transition-colors"
                      :class="!activeSessionState ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                All<span class="font-mono opacity-60" x-text="repoScopedSessions.length"></span></button>
              <template x-for="s in sessionStates" :key="s.key">
                <button @click="sessionStateFilter = (activeSessionState === s.key ? '' : s.key)"
                        :data-title-tip="s.note"
                        class="${estatePill} transition-colors"
                        :class="activeSessionState === s.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                  <span class="text-[13px] leading-none" x-text="s.mark"></span>
                  <span class="font-mono opacity-60" x-text="s.count"></span></button>
              </template>
            </div>

            <!-- The backfill, said once by the pane rather than once per row.
                 A row summarised before the state existed draws an empty slot,
                 which is indistinguishable on screen from a session that closed
                 in no state; the tooltip separates them and a reader scanning a
                 column of empties is not hovering each one. Only the rows a
                 crawl would fix are counted, so this line goes away when it is
                 no longer true rather than becoming furniture. -->
            <!-- ── What the list says about itself ──────────────────────────
                 The list is the one scope whose count can exceed what the pane
                 can draw: an id this crawl has not folded in has no record to
                 read, and a search or a chip can hide a listed session. So the
                 line states each figure and never only the one on screen. It
                 also carries the list's two verbs: pass it on, or put it down.
                 Shown under every tab, because the list narrows the Table's
                 session and pair grains too. -->
            <div x-show="authed && !sessionsLoading && activeSessionScope === 'list'"
                 class="flex items-center gap-2 flex-wrap text-sm text-base-content/50 mb-3">
              <span x-text="sessionListIds.length + ' listed in this address'"></span>
              <span x-show="sessionListMissing.length" class="text-warning/80"
                    :data-title-tip="'Not in this crawl: ' + sessionListMissing.join(', ') + '. The list carries short ids and a record is reached by its day, so an id the sessions cache has not folded in cannot be read here. Refresh the cache, or open it on pages/session.html, which resolves an id against the store by suffix.'"
                    x-text="sessionListMissing.length + ' not in this crawl'"></span>
              <span x-show="sessionListHidden.length" class="text-warning/80"
                    :data-title-tip="'Listed but hidden by the search, the topic or a chip: ' + sessionListHidden.join(', ')"
                    x-text="sessionListHidden.length + ' hidden by the search or a chip'"></span>
              <button @click="copySessionListLink()" class="underline underline-offset-2 hover:text-base-content"
                      data-title-tip="Copy an address that reopens this list">Copy the list</button>
              <button @click="clearSessionList()" class="underline underline-offset-2 hover:text-base-content"
                      data-title-tip="Drop the list and return to the default scope">Clear</button>
            </div>

            <!-- ── THE DAY LANE, one copy for every rail below it ────────
                 The rails in the rows share a span AND a left edge, so the days
                 are drawn once here rather than 298 times down the list.

                 THE PADDING IS THE CARD'S OWN, ARITHMETIC INCLUDED (and no
                 backticks in this comment: the markup around it is a JS
                 template literal). A card carries a 4px left accent border and
                 12px of padding either side, so its content starts 16px in and
                 ends 12px short: pr-3 here, and no second inset inside it. The
                 left side has no padding because the scope button sits in it,
                 flush with the cards' edge, and --scope-gutter makes up the
                 difference on each card's rail (scopeGutter says how).
                 The first draft nested px-3 inside pl-4 and put the lane 12px
                 right of every rail it labels, which is visible at a glance and
                 is the whole failure mode of aligning one element to another it
                 does not contain. Change the card's padding and this follows.

                 STICKY, because the lane is the rail's legend and a long scope is
                 hundreds of rows: unpinned it scrolls away in the first flick and leaves
                 every rail below it an extent-less row of marks. It pins to the
                 scrolling pane (the estate pane is the overflow-y-auto), so the
                 chips above it scroll under and the days stay put.

                 The left end is dated and the right end says "now", because the
                 one thing a timeline must never leave to inference is its own
                 extent, and of the two ends only one needs a date. -->
            <div x-show="authed && sessionRowsTab && !sessionsLoading"
                 data-session-lane data-slot="frame:contents-rail"
                 class="sticky top-0 z-10 bg-base-100 pr-3 pt-1 pb-1.5 flex items-center gap-4">
              <!-- ── THE TIME SCOPE, at the head of the line it sizes ──────
                   The window sets the timeline's extent, so its control leads
                   the timeline and pins with it. It was a row of chips two
                   rows above until 2026-11-16.

                   ONE BUTTON, AND IT SHOWS THE WINDOW IN FORCE. A calendar
                   holding 1, 3 or 7, or an asterisk for the whole range: the
                   owner's design, drawn here because Phosphor has no such set.
                   It is as tall as the capsules, the marks and the labels
                   together, with nothing drawn behind it, so it reads as the
                   timeline's own head. Its badge is the count in that window.

                   A TAP OPENS THE OTHER WINDOWS, each with its icon, its
                   length in words and its count, so "1 day 0, 7 days 4" still
                   says where a filter's matches are. Three buttons side by
                   side said the same and cost each card's rail 124px; one
                   costs 48.

                   A FIXED GUTTER KEEPS THE RAILS ALIGNED. The button is one
                   34px slot whatever its count, flush with the cards' left
                   edge, and --scope-gutter on the pane sets each card's rail
                   in by the same distance the timeline starts at. So the
                   timeline and every rail under it still share a left edge, a
                   right edge and a span.

                   SHOWN WITHOUT THE TIMELINE on the Table and Areas tabs and
                   on an empty scope, since the scope applies there too and an
                   empty window needs its way out. -->
              <div class="relative shrink-0" x-data="{ menu: false }" @click.outside="menu = false" @keydown.escape="menu = false"
                   role="group" aria-label="Time scope" data-slot="frame:count-chips">
                <button type="button" @click="menu = !menu" aria-haspopup="menu" :aria-expanded="menu ? 'true' : 'false'"
                        :aria-label="'Time scope: ' + sessionScopeMeta.label"
                        :data-title-tip="menu ? '' : sessionScopeMeta.label + ' · ' + sessionScopeMeta.note" :data-scope="sessionScopeMeta.key"
                        class="relative grid place-items-center justify-items-start h-7 w-[34px] rounded-lg text-primary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  <span class="grid place-items-center" x-html="scopeIcon(sessionScopeMeta)"></span>
                  <span class="absolute -top-0.5 right-0 min-w-[15px] h-3.5 px-[3px] rounded-full ring-[1.5px] ring-base-100 bg-primary text-primary-content
                               font-mono text-[9px] leading-[14px] font-semibold tabular-nums text-center"
                        x-text="scopeCount(sessionScopeMeta.count)"></span>
                </button>
                <template x-if="menu">
                  <ul role="menu" class="menu absolute left-0 top-full z-30 mt-1 w-44 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg">
                    <template x-for="s in sessionScopes" :key="s.key">
                      <!-- The tap re-anchors the rail's right edge with the scope
                           it sets: see railNow for why that is where the clock
                           is read rather than on a timer. -->
                      <li><button type="button" role="menuitemradio" :aria-checked="String(activeSessionScope === s.key)" :data-scope="s.key"
                                  :class="activeSessionScope === s.key && 'text-primary font-semibold'"
                                  @click="sessionScope = s.key; railNow = Date.now(); menu = false">
                        <span class="inline-flex" x-html="scopeIcon(s, 20)"></span>
                        <span class="grow" x-text="s.menu || s.label"></span>
                        <span class="font-mono text-sm tabular-nums opacity-60" x-text="s.count"></span></button></li>
                    </template>
                  </ul>
                </template>
              </div>
             <div class="flex-1 min-w-0">
              <div x-show="sessionTab === 'list' && sessionNodes.length && sessionRailSpan.ms && !sessionStrip">
              <div class="relative h-1">
                <template x-for="d in sessionRailDays" :key="d.k">
                  <div class="absolute inset-y-0 rounded-full"
                       :class="d.k % 2 ? 'bg-base-content/20' : 'bg-base-content/10'"
                       :style="'left:' + d.a + '%;width:calc(' + (d.b - d.a) + '% - 2px)'"></div>
                </template>
              </div>
              <!-- ── EVERY ROW'S TURNS, ON ONE STRIP ──────────────────────
                   The sum of the rails below, drawn where the day capsules
                   already date it. See sessionRailAll for the binning and
                   what it does and does not claim.

                   BETWEEN THE CAPSULES AND THE LABELS, because both are the
                   same object: the capsules say which day a column is and the
                   strip says whether anything happened in it, and a label row
                   between them would separate a reading from its legend.

                   ONE HIT SURFACE, NEAREST MARK TO THE POINTER, which is what
                   the exchange card's rail already does and for the same
                   reason. A mark a hit area of its own was the first draft and
                   it cannot be made to work: the target has to be a thumb wide
                   and the marks are three pixels apart, so the boxes overlap
                   and the neighbour wins AT THE MARK'S OWN CENTRE. Playwright
                   refuses such a click outright, which is how it was caught.
                   Separating the two settles it: the marks stay as fine as the
                   strip is wide, and the pointer is resolved to the nearest one
                   however coarse it is.

                   THE NOTE ANCHORS TO A CURSOR, not to the strip, because
                   Note.place centres the panel on its trigger and a trigger the
                   width of the pane would put every note in the middle. The
                   cursor is a zero-width span parked at the hovered mark, so
                   the panel opens over the mark it describes.

                   A TAP JUMPS, and does not first open a note. On a screen with
                   no hover the scroll IS the answer to which session this is,
                   and title-tip.js gates its own hover path on the same fact.

                   AND THE STRIP ITSELF CARRIES NO data-title-tip, which is not an
                   oversight (and no backticks in this comment: the markup
                   around it is a JS template literal, which is what a stray
                   pair here cost once already). title-tip.js resolves a trigger
                   with closest(), so a
                   note anywhere up this subtree makes the strip one: its own
                   delegated pointerover would then open the summary a beat
                   after the cursor opened the mark, and the note a reader ends
                   up reading is whichever timer fired last. The summary hangs
                   on the label row below instead, which is the strip's legend
                   and never under the pointer that is reading a mark. The
                   keyboard reaches the same facts through aria-label and the
                   arrow keys. -->
              <div class="relative h-3 mt-1" tabindex="0" role="group"
                   :aria-label="sessionRailAllNote"
                   @pointermove="railTrack($event)" @pointerleave="railTrack(null)"
                   @click="railTrack($event); railHover && jumpToSession(railHover.key)"
                   @keydown.arrow-right.prevent="railStep(1)"
                   @keydown.arrow-left.prevent="railStep(-1)"
                   @keydown.enter.prevent="railHover && jumpToSession(railHover.key)">
                <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/10"></div>
                <!-- data-tick is the COLUMN, and it is the only thing that
                     links this mark to the row ticks below it: the hot-column
                     rule matches on it in both lanes at once. The marks are two
                     pixels here and two pixels in the rows, so the strip reads
                     as the same object at a different scale rather than as a
                     heavier relative of it.

                     AND NO TRANSITION ON THE HIGHLIGHT. A hover here is a
                     SCRUB: the pointer crosses columns several times a second,
                     so any fade leaves the last two or three marks part-lit
                     behind the pointer and the reader sees a smear rather than
                     a mark. Snapping is what makes it read as one mark at a
                     time. The 150ms default was in for one commit and it is the
                     second half of what a reader reported as a laggy highlight,
                     the first half being a 1.6s style recalc (see railHot). -->
                <template x-for="m in sessionRailAll" :key="m.k">
                  <div class="absolute inset-y-0 w-[2px] -ml-px rounded-[1px] bg-primary/70
                              pointer-events-none"
                       :data-tick="m.k" :style="'left:' + m.p + '%'"></div>
                </template>
                <span x-ref="railCursor" class="absolute inset-y-0 w-0 pointer-events-none"
                      :data-title-tip="railHover?.note || ''"
                      :data-title-tip-lead="railHover?.when || ''"
                      :style="'left:' + (railHover?.p || 0) + '%'"></span>
              </div>
              <!-- The label row, which also carries the STRIP'S OWN note: what
                   the marks above it are a sum of, and what could not be summed.
                   Here rather than on the strip for the reason given there. -->
              <div class="flex justify-between mt-1 font-mono text-[9px] leading-none text-base-content/30 tabular-nums"
                   :data-title-tip="sessionRailAllNote">
                <span x-text="sessionRailFrom"></span>
                <span>now</span>
              </div>
              </div>
             </div>
            </div>
            <p x-show="authed && sessionTab === 'list' && !sessionsLoading && sessionsBehindState"
               class="text-sm text-base-content/40 mb-3"
               x-text="sessionsBehindState === 1
                 ? '1 row here predates the closing state and draws no marker either way. Refresh to read it.'
                 : sessionsBehindState + ' rows here predate the closing state and draw no marker either way. Refresh to read them.'"></p>

            <div x-show="authed && sessionsLoading" class="flex justify-center py-16">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>

            <div x-show="authed && sessionTab === 'list' && !sessionsLoading && !sessionSearchPending && !discussionError && !sessionNodes.length"
                 class="rounded-xl bg-base-200/40 p-4 text-base text-base-content/60 max-w-lg">
              <span x-text="'Nothing in ' + sessionScopeMeta.label + '.'"></span>
              <!-- Which of the two emptied it, because the reader's next move
                   differs: a cold cache wants Refresh, a query that matched
                   nothing wants a wider scope or the exhaustive pass. -->
              <span x-show="activityQuery.trim() && allSessionRows.length && !activityCounts?.sessions"
                    x-text="' No session matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
              <!-- Matches the scope or a chip hides: say where they are rather
                   than that there are none, with the one tap that shows them. -->
              <span x-show="activityQuery.trim() && activityCounts?.sessions">
                <span x-text="' ' + activityCounts?.sessions + (activityCounts?.sessions === 1 ? ' session matches' : ' sessions match') + ' outside this view.'"></span>
                <button type="button" class="link link-primary" @click="showQueryIn('sessions')">Show all</button></span>
              <span x-show="!allSessionRows.length"> The cache is cold: Refresh to crawl the store now (it also builds on a ~3h throttle).</span>
            </div>

            <!-- One row per session. Left rail by outcome: amber where the
                 session hit tool failures, muted otherwise. Deliberately not
                 green-for-clean, since a session with no failures is the normal
                 case and a page of green rails says nothing. -->
            <!-- data-pattern and data-part declare this a List and name its
                 parts (data/ui-units/codebook.md, "Declaring a pattern in
                 markup"); nothing at runtime reads them. -->
            <div x-show="authed && sessionTab === 'list' && sessionNodes.length && !sessionStrip" class="flex flex-col" :class="sessionGroups ? '' : 'gap-2'"
                 x-ref="sessionCards" data-pattern="list" data-part="list">
              <!-- PAGED, sixty at a time. Unpaged, All drew all 889 sessions
                   at once, about 98,000 elements, and the Activity query's
                   lift put a reader there on a keystroke: the page froze. The
                   rail above still sums every listed session, since it reads
                   sessionNodes and not the page. -->
              <template x-for="n in sessionListItems" :key="n.key">
               <div :data-session-item="n.head ? 'head' : n.more ? 'more' : 'card'"
                    :class="!sessionGroups ? '' : n.head ? 'py-0.5' : 'ml-2 sm:ml-3 pl-2 sm:pl-3 pb-2 border-l border-base-300'">
                <!-- A GROUP'S HEAD: the standing session that started its
                     sessions (or none, for Other sessions), with a count and
                     the newest activity. Shut by default; the cards below it
                     exist only while it is open (sessionListItems). -->
                <template x-if="n.head">
                  <button type="button" @click="toggleSessionGroup(n.head)" :aria-expanded="String(sessionGroupIsOpen(n.head))"
                          :data-session-group="n.head.p ? n.head.p.name : 'other'" :data-title-tip="sessionGroupTip(n.head)"
                          class="flex w-full items-center gap-2 min-w-0 rounded-lg px-2 py-1.5 text-left hover:bg-base-200/60 transition-colors"
                          :class="sessionGroupIsOpen(n.head) ? 'bg-base-200/40' : ''">
                    <i class="ph text-sm text-base-content/40 shrink-0" :class="sessionGroupIsOpen(n.head) ? 'ph-caret-down' : 'ph-caret-right'"></i>
                    <template x-if="n.head.p && standingIconSrc(n.head.p)"><img :src="standingIconSrc(n.head.p)" alt="" class="size-5 shrink-0"></template>
                    <span x-show="n.head.p && !standingIconSrc(n.head.p)" class="w-5 shrink-0 text-center text-base leading-none" x-text="n.head.p?.emoji || ''"></span>
                    <i x-show="!n.head.p" class="ph ph-dots-three-circle w-5 shrink-0 text-center text-lg text-base-content/40"></i>
                    <span class="min-w-0 truncate font-medium" x-text="sessionGroupLabel(n.head)"></span>
                    <span class="shrink-0 text-sm tabular-nums text-base-content/50"><span class="font-mono" x-text="n.head.nodes.length"></span><span x-show="n.head.p" class="hidden sm:inline"> started</span></span>
                    <span x-show="n.head.at" class="ml-auto shrink-0 font-mono text-sm text-base-content/40" :data-title-tip="'Latest activity among these sessions, ' + n.head.at" x-text="agoShort(n.head.at)"></span>
                  </button>
                </template>
                <template x-if="n.more">
                  <button type="button" @click="showMoreInGroup(n.more)"
                          class="self-start btn btn-ghost btn-sm gap-1.5 text-base text-base-content/60">
                    <i class="ph ph-caret-down"></i>
                    <span x-text="'Show ' + Math.min(LIST_PAGE, n.more.nodes.length - n.shown) + ' more · ' + n.shown + ' of ' + n.more.nodes.length"></span></button>
                </template>
                <template x-if="!n.head && !n.more">
                <!-- No title on the card. The rail's legend hung here, so a
                     native tooltip fired over every line inside it, the ask
                     included, and raced the styled card that line opens: two
                     tooltips for one hover, saying different things. It moved
                     to the day, one token right of the rail it explains. -->
                <!-- The row's ANCHOR, which is what a lane tap scrolls to. The
                     x-for key is already this string; it is repeated in the DOM
                     because a keyed element is not addressable from outside
                     Alpine, and the lane has to find this card without holding
                     a reference to it. The flash is the tap's receipt: the
                     scroll lands among near-identical cards and a ring is the
                     cheapest answer to "which one". -->
                <div class="rounded-lg border-l-4 pl-3 py-2 transition-colors hover:brightness-[1.02]"
                     :data-session-node="n.key" data-part="item"
                     :aria-current="sessionIsOpen(n) ? 'true' : null"
                     :class="sessionAccent(n) + (sessionIsOpen(n) ? OPEN_ROW : SHUT_ROW)
                              + (sessionFlash === n.key ? ' ring-2 ring-[var(--color-primary)]/40' : '')">

                <!-- A STUB: a session named by a branch's Claude-Session commit
                     trailer, with no record in the store. It is the reason this
                     list reaches past the recorder's window at all, so it gets
                     a row of its own rather than being dropped, and says out
                     loud that there is nothing to read. -->
                <template x-if="n.kind === 'stub'">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="font-mono text-base text-base-content/50 shrink-0 tabular-nums" data-part="meta" x-text="n.day"></span>
                    <!-- The state slot, empty and reserved, so a stub's id sits
                         in the same column as a record's name rather than a
                         glyph's width to its left. There is nothing to read it
                         from: a stub is a session with no record. -->
                    <span class="shrink-0 w-5"></span>
                    <!-- A title-tip, not a native title: the second sentence is a
                         fact, and a title reaches no phone (house style, rule 10). -->
                    <a :href="n.url" target="_blank" rel="noopener"
                       data-title-tip="Opens this session in Claude Code. No record was published for it, so there is no conversation to read here."
                       class="font-mono text-base font-semibold text-base-content/40 hover:text-primary transition-colors shrink-0"
                       data-part="title" x-text="n.id"></a>
                    <span class="font-mono text-xs text-base-content/30 shrink-0" data-part="meta"
                          data-title-tip="Named by a branch's Claude-Session commit trailer; no record in the sessions store">no&nbsp;record</span>
                  </div>
                </template>

                <!-- A RECORD. Everything below is the row this pane always drew,
                     taking its row from this scope, so the nesting cost the
                     row itself nothing. -->
                <template x-if="n.kind === 'record' && n.row?.light">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0" data-session-light-row>
                    <span class="font-mono text-base text-base-content/50 tabular-nums" x-text="n.day"></span>
                    <button @click="openSessionDetail(n.row)" class="font-mono text-base font-semibold hover:text-primary"
                            :data-title-tip="sessionLabelNote(n.row)" x-text="n.id"></button>
                    <span class="text-sm text-base-content/60">Session details unavailable until opened</span>
                  </div>
                </template>
                <template x-if="n.kind === 'record' && !n.row?.light">
                <!-- A GETTER, not a plain row property, which is what this
                     was and which froze the row at first paint. x-data runs once
                     and x-for reuses a keyed element, so a node rebuilt under
                     the same session id reached the node and never reached the
                     scope reading it: a crawl repainted nothing. It shows up
                     twice. The live session's own record is rewritten on every
                     Stop, so its sha moves constantly and its row was the one
                     guaranteed to be stale; and a summarizer bump heals rows in
                     place, so a new field arrived in the cache and not on the
                     screen. Probed 2026-08-28: a second summarize() of the same
                     id, with a different ask, left the first ask on screen. -->
                <div x-data="{ get row(){ return n.row } }">
                  <div class="flex items-center gap-2 min-w-0">
                    <!-- Day and short id: the record's own filename, which is
                         how search.py --show addresses it, so what is on screen
                         is what you type at a terminal. -->
                    <!-- The day, and on a phone only the part that varies. A
                         list sorted by date repeats the year on every row and
                         spends four mono characters saying it; what a reader
                         is scanning for is which day. The full date returns at
                         sm, and the whole date is in the title either way.

                         Measured at 430px, where the row's name had been
                         truncating to two characters and a third icon in the
                         cluster was about to make that worse. This is where
                         the width came from.

                         It also carries the RAIL'S legend, which used to hang
                         on the whole card and so fired over the ask as well.
                         The day is the token immediately right of the coloured
                         edge, and it is the one thing in the row already
                         asking to be hovered for a longer form. -->
                    <span class="font-mono text-base text-base-content/50 shrink-0 tabular-nums" data-part="meta"
                          :data-title-tip="[row.day, sessionOutcomeNote(n)].filter(Boolean).join(' · ')">
                      <span class="sm:hidden" x-text="(row.day || '').slice(5)"></span>
                      <span class="hidden sm:inline" x-text="row.day"></span>
                    </span>
                    <!-- The closing state, in a slot the day's fixed width
                         lines up into a column down the list. Reserved even
                         when empty: the name beside it would otherwise shift
                         left by a glyph on every row that carries none, and a
                         column that jitters is not one the eye can run down,
                         which was the only reason to draw it. See
                         SESSION_STATE for what it reads and why it is a glyph
                         rather than a fourth use of colour.

                         IT OPENS THE SEQUENCE, and that is the whole reason it
                         became a control after shipping as a span. A session
                         closes at the end of every stretch of work, not once:
                         median 12 states a record over the 183 that carry any,
                         and 180 of them CHANGE state at least once. So the
                         glyph is the last frame of a history, and tapping it
                         opens that history in the prose card the ask line
                         already opens, newest first with the earlier ones a
                         scroll up.

                         Its native title went with the change. A title attribute and a
                         styled card fire on one hover and say different
                         things, which is the exact failure the rail's legend
                         made and the day is now carrying: two tooltips, one
                         gesture. What the note said is in the card.

                         Padded past the glyph with a negative margin, so the
                         target is a finger without the column moving. Two
                         characters is the tap size this row's own comments
                         complain about, and it was the argument for leaving
                         this a span. -->
                    <button class="cursor-pointer shrink-0 w-5 -my-1 py-1 text-center text-base leading-none
                                   hover:opacity-75 transition-opacity" data-part="meta"
                            :class="row.state ? '' : 'text-base-content/30 text-sm'"
                            @click.stop="openSessionCard(row, 'state', $event)"
                            @mouseenter="hoverSessionCard(row, 'state', $event)"
                            @mouseleave="hoverLeaveRowCard()">
                      <span x-show="!sessionStateSpinning(row)" x-text="sessionStateMark(row)"></span>
                      <span x-show="sessionStateSpinning(row)" x-cloak
                            class="loading loading-spinner loading-xs align-middle opacity-60"></span>
                    </button>
                    <!-- What the session is CALLED, and it leads: the title from
                         the export where it names this one, the branch-derived
                         slug otherwise. The fallback is per ROW, never per pane,
                         so a list never goes blank for the records that predate
                         the recorder's session-URL field while showing real
                         titles for the rows beside them. Which of the two is on
                         screen is in the tooltip, not in the styling: a title
                         and a slug read differently enough on their own, and a
                         second visual channel here would compete with the
                         failure rail.

                         It carried the id's weight until 2026-08-28, in second
                         place and at /70, which put the boldest thing on the
                         row on eight hex characters that distinguish sessions
                         from each other and describe none of them. A list is
                         scanned for the one about the submittal labels, so the
                         name reads first and the id follows as the address it
                         is. Both still open the session, which is what made
                         the swap free: the pair is an identifier and a label,
                         and only their order and weight moved. -->
                    <button x-show="sessionLabel(row)" @click="openSessionDetail(row)"
                            class="cursor-pointer text-base font-semibold truncate min-w-0 text-left
                                   hover:text-primary transition-colors" data-part="title"
                            :data-title-tip="sessionLabelNote(row)"
                            x-text="sessionLabel(row)"></button>
                    <!-- The id, which is the record's ADDRESS: day-then-id is
                         the filename in the store, so what is on screen is what
                         search.py --show takes and what the pointer block
                         copies. Demoted to the day's weight, since the two are
                         one string split around the name, and the title says
                         the filename whole so the split costs nothing.

                         It takes the bold back where a row has no name at all:
                         a session that never got a branch has nothing else to
                         be called, and an unemphasised id under a blank would
                         leave the row with no identity in the type.

                         AND IT GOES AWAY ON A PHONE, on the same argument the
                         day makes three lines up: eight fixed mono characters
                         is 85px of a 430px row spent on the token that
                         distinguishes sessions rather than the one that
                         describes them, and it was the name truncating to pay
                         for it. The address stays one tap away either way, on
                         the two controls in the trailing cluster: the arrow
                         opens session.html at this id and the clipboard writes
                         the pointer block that names it.

                         Unless there is no name, which is the row that has
                         nothing else to be: there the id stays at every width,
                         because the alternative is a row of a date and a
                         duration. -->
                    <button @click="openSessionDetail(row)" :data-part="sessionLabel(row) ? 'meta' : 'title'"
                            class="cursor-pointer font-mono text-base hover:text-primary transition-colors text-left shrink-0"
                            :class="sessionLabel(row) ? 'text-base-content/50 hidden sm:inline-block' : 'font-semibold'"
                            :data-title-tip="sessionRecordNote(row)" x-text="row.id"></button>
                    <!-- LAUNCHED: another Claude session started this one, not
                         the owner. The robot, and its title-tip; the chip row
                         above shows only these or leaves them out. -->
                    <span x-show="row.launched" x-cloak role="img" aria-label="Launched by another session"
                          data-session-launched-mark data-part="meta"
                          data-title-tip="Launched by another Claude session"
                          class="shrink-0 inline-flex text-lg leading-none text-base-content/60"><i class="ph ph-robot" aria-hidden="true"></i></span>

                    <!-- The two things the id could not do. Tapping it opens
                         the in-app takeover, which has no address of its own,
                         so a session was the one thing in this pane you could
                         not point at: the branch rows beside it got both a
                         standalone page and a copied link months ago.
                         The arrow is that address, 💬 pages/session.html, which
                         reads the same record through the viewer's token.
                         The clipboard is the pointer: the block that says which
                         session this is to a person AND to another session,
                         which cannot open either of these links and reads the
                         store instead. -->

                    <!-- The branches this session was sitting on. Each opens
                         THAT BRANCH, at 🌿 branch.html, which is the estate's
                         canonical single-branch address and reads its state
                         from the API on every load.
                         It used to switch panes and filter the Branches list by
                         REPO, which is a strange answer to "show me this
                         branch": it leaves the reader in a different pane with
                         the branch still to find, and it loses the session they
                         were reading. A session's branch is also frequently
                         merged and so absent from that list entirely, which the
                         old filter could not express at all. -->
                    <div class="grow"></div>
                    <!-- The session's LIFESPAN, in the branch row's own shape
                         and its own helpers: how long ago it opened, then how
                         long ago it last did anything, as "9h → 1h". The right
                         number is the key the list is sorted on, and it was the
                         one fact the row did not show. Ordering by it while
                         displaying a duration left a list whose order could not
                         be read off it, which is what sent a reader looking for
                         a bug on 2026-09-04: three rows, descending durations,
                         and no way to see that the order was right.

                         It REPLACES the duration rather than joining it. Two
                         durations side by side are not distinguishable at a
                         glance, and the row's width is already spent (the name
                         truncates at 430px, which every comment above is about).
                         The exact minutes stay one hover away in the title, and
                         the span between the two numbers reads as the duration
                         to within its own rounding.

                         Same element, classes and dimming as the branch row
                         below it in the same card, so the two agree. And on the
                         same rule: the start is dropped when it rounds to the
                         same label as the tip, which is a session under an hour
                         and reclaims the width for exactly the rows that have
                         nothing to say with it. -->
                    <span x-show="row.started" class="flex items-center gap-1 text-base shrink-0 tabular-nums" data-part="meta"
                          :data-title-tip="sessionSpanTitle(row)">
                      <template x-if="sessionStartAgo(row)">
                        <span class="flex items-center gap-1 text-base-content/30">
                          <span x-text="sessionStartAgo(row)"></span>
                          <i class="ph ph-arrow-right text-xs opacity-70"></i>
                        </span>
                      </template>
                      <span class="text-base-content/50" x-text="agoShort(sessionLastAt(row))"></span>
                    </span>
                    <!-- ── The row's trailing cluster ─────────────────────────
                         AFTER the grow, not beside the title, and that is what
                         made room for a third glyph. Left-packed, the icons ate
                         the width the title needs, and the title is now a
                         control: it opens the session's brief, so a reader who
                         cannot read it cannot aim at it. Measured at 430px,
                         where the first row's name truncated to two characters.

                         The branch row carries the same cluster in the same
                         place, which is the point. Both rows now read
                         identity, then facts, then the two routes out: the
                         NAME goes across the list, the CARDS button goes in. -->
                  </div>
                  <!-- The opening ask, ONE LINE. It wrapped to two lines on a
                       phone and three on a desktop, and the owner found the
                       pane too cluttered to scan (2026-11-23), so the row keeps
                       the first line and the whole ask is on hover, or a tap
                       where nothing hovers.

                       It opens the ask card, which holds the ask alone. It
                       does not open the transcript: that card is every turn of
                       the conversation, opens at the closing reply, and hangs
                       off the turn count that names it. -->
                  <button x-show="row.ask" data-part="summary"
                          class="cursor-pointer block w-full min-w-0 mt-0.5 truncate text-left text-base text-base-content/60
                                 hover:text-base-content/80 transition-colors"
                          @click.stop="openSessionCard(row, 'ask', $event)"
                          @mouseenter="hoverSessionCard(row, 'ask', $event)"
                          @mouseleave="hoverLeaveRowCard()"
                          x-text="sessionAsk(row)"></button>
                  <!-- Open tending findings that name this session's record,
                       the same lines a branch row carries. -->
                  <template x-for="f in sessionFindings(row)" :key="f.id">
                    <button @click.stop="openFinding(f)" data-part="links"
                            class="cursor-pointer flex items-start gap-1.5 mt-1 text-base text-left text-base-content/80 hover:text-primary">
                      <i class="ph ph-plant text-base mt-0.5 shrink-0 text-primary"></i>
                      <span x-text="f.title"></span></button>
                  </template>
                  <div x-show="sessionDetailErr && openSessionId === row.id"
                       class="text-base text-error font-mono mt-1" x-text="sessionDetailErr"></div>
                  <!-- ── THE SCOPE: which repos this session stood in ────────
                       The record has carried this since schema 1 and the pane
                       never showed it. Scope existed only as the filter chips
                       above the list (which say how many sessions touched a
                       repo, not which repos this one touched) and as the Repos
                       tab, so the row a reader is actually on could not answer
                       "where was this". The act that reads this set, opening
                       a new session in the same place, is on the session detail
                       page rather than here: a set the row never printed cannot
                       be checked before it is acted on.

                       ICONS, NOT TEXT NAMES. A repo declares its mark in its
                       .web-tools.json (read via repoIcon), which is what branch
                       cards below also show. Using icons fits the scope on a
                       single line even on narrow phone viewports where four
                       monospaced names wrapped onto two lines. The repo name
                       and details (branch, lines, or idle status) are carried
                       on data-title-tip so tapping on mobile or hovering on
                       desktop names the repo without navigating.

                       It sits between the ask and the counts because it belongs
                       with the ask: what was asked, and where. The counts are a
                       different question and keep their own line. -->
                  <div x-show="sessionRepoRows(row).length" data-part="meta"
                       class="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1.5 text-base">
                    <template x-for="r in sessionRepoRows(row)" :key="r.name">
                      <span class="inline-flex items-center shrink-0 cursor-default p-0.5"
                            :class="r.idle ? 'text-base-content/25' : 'text-base-content/60'"
                            :data-title-tip="sessionRepoTip(r)"
                            :data-title-tip-lead="r.name"
                            :aria-label="sessionRepoNote(r)">
                        <span class="inline-flex" x-html="repoMarkHtml(r.name, r.idle ? { tint: 'text-base-content/25' } : {})"></span>
                      </span>
                    </template>
                  </div>
                  <div class="flex items-center flex-wrap gap-x-4 gap-y-1.5 mt-2 text-base">
                    <!-- The counts that say how big a session was, each one a
                         different axis: what the user said, and what the session
                         did. Tool failures are reflected inside the tools card
                         and tooltip rather than standing as a front-row button. -->
                    <button @click.stop="openSessionCard(row, 'turns', $event)"
                            @mouseenter="hoverSessionCard(row, 'turns', $event)"
                            @mouseleave="hoverLeaveRowCard()" data-part="meta"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="row.exchanges + ' user turns, ' + row.messages + ' assistant messages'">
                      <i class="ph ph-chats-circle text-lg opacity-60"></i><span x-text="row.exchanges"></span></button>
                    <button @click.stop="openSessionCard(row, 'tools', $event)"
                            @mouseenter="hoverSessionCard(row, 'tools', $event)"
                            @mouseleave="hoverLeaveRowCard()" data-part="meta"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="topToolsLabel(row)">
                      <i class="ph ph-wrench text-lg opacity-60"></i><span x-text="row.calls"></span></button>
                    <!-- The fan-out. Absent rather than zero on a session that
                         dispatched none: "none ran" and "not captured" are
                         different answers and a zero states the wrong one. The
                         count is what ran where schema 8 says so and the tool
                         tally otherwise, a union that answers on 30 of 341
                         records rather than on the 1 the accurate field
                         reaches; the summarizer's agents field says why.
                         Warning-coloured when a dispatch launched and never
                         reported, which needs schema 8 and is the silent drop
                         worth seeing. A refusal is not that: it is visible in
                         the tool result and rides the label. -->
                    <button x-show="row.agents" @click.stop="openSessionCard(row, 'tools', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'tools', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-1 font-mono tabular-nums transition-colors"
                            :class="row.agentsUnaccounted ? 'text-warning hover:underline underline-offset-2'
                                                          : 'text-base-content/60 hover:text-primary'"
                            :aria-label="agentsLabel(row)">
                      <i class="ph ph-tree-structure text-lg opacity-60"></i><span x-text="row.agents"></span></button>
                    <!-- File attention: how many distinct files this session
                         opened, with the busiest few in the tooltip. Absent on
                         a pre-schema-3 record rather than shown as zero, since
                         "not captured" and "opened nothing" are different
                         answers and only one of them is about the session. -->
                    <button x-show="row.filesTotal" @click.stop="openSessionCard(row, 'files', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'files', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="filesLabel(row)">
                      <i class="ph ph-files text-lg opacity-60"></i><span x-text="row.filesTotal"></span></button>
                    <span x-show="!row.filesTotal && row.schema < 3" data-part="meta"
                          class="flex items-center gap-1 text-base-content/30 font-mono tabular-nums"
                          data-title-tip="This record predates file-attention capture (schema 3); its files were never recorded.">
                      <i class="ph ph-files text-lg"></i><span>&mdash;</span></span>
                    <!-- What the person ATTACHED to the opening ask, which is a
                         different fact from the files above: those are what the
                         session opened, this is what it was handed. It is here
                         at all because the ask line no longer says so. The
                         mentions used to BE the ask (three upload paths spent
                         the whole 240-character budget and the question never
                         reached the row), so lifting them out of the text left
                         the row unable to say a document had been attached; the
                         count is where that fact went. Absent rather than zero,
                         like the two counters above it, and the tooltip carries
                         the names, since a filename is the whole of what is
                         worth knowing here. -->
                    <span x-show="(row.attachments || []).length" data-part="meta"
                          class="flex items-center gap-1 text-base-content/60 font-mono tabular-nums"
                          :data-title-tip="attachLabel(row)">
                      <i class="ph ph-paperclip text-lg opacity-60"></i>
                      <span x-text="(row.attachments || []).length"></span></span>
                    <!-- The guide this session wrote, where it wrote one. Read
                         from the record's own file attention rather than
                         through the branch: a branch says only that its head
                         CONTAINS the file, and it stops saying even that when
                         the PR merges, which is precisely when a guide starts
                         mattering. The record names the path and never stops.
                         Absent rather than dimmed when the session simply wrote
                         no guide, since that is the ordinary case and a page of
                         grey books would say nothing; the dimmed twin is for
                         the records that COULD not say, not for the ones with
                         nothing to report. -->
                    <template x-for="g in (row.guides || []).slice(0, 3)" :key="g[0]">
                      <a :href="guideRenderFor(row, g[0])" target="_blank" rel="noopener" data-part="links"
                         :data-title-tip="'Guide written in this session: ' + g[0]"
                         class="flex items-center gap-1 text-primary/80 hover:text-primary transition-colors">
                        <i class="ph ph-book-open-text text-lg"></i></a>
                    </template>
                    <!-- The Claude session itself, when the record could name
                         it, and a dimmed twin saying so when it could not.
                         Vanishing was the wrong absence: it read as the view
                         forgetting to render a link rather than as the record
                         having no id, and a reader cannot tell those apart from
                         a gap. Same treatment as the files icon above, for the
                         same reason, and the two titles separate the two
                         causes: the field did not exist yet, or it existed and
                         nothing filled it.

                         w-4, not the kit's default w-6, and the pair below
                         matches it. The counts beside it are Phosphor glyphs at
                         text-lg, whose drawn extent is 13.5 to 15.75px inside a
                         17 to 19px box; the mark is a stroked path whose rays
                         reach the edge of its own viewBox, so at w-6 it drew
                         23px of ink and sat visibly above the line. w-4 draws
                         15.25px, inside their range rather than beside it, and
                         it is the size branch-brief and session-brief already
                         give the mark on their tab rows.

                         Sized by DRAWN INK, not by the box, and the two differ
                         here in a way that box-matching would have missed: an
                         18px Phosphor box holds ~14.75px of glyph, a 24px mark
                         box holds ~23px of stroke. w-5 was tried first and read
                         a shade heavy still (19px), which is what the box
                         arithmetic alone would have called a match. The one
                         cost of w-4 is stroke weight, which scales with the
                         box: 1.47px against w-6's 2.2px. -->
                    <!-- The "!" on the mark: this session holds an older copy
                         of the default skill files than main's
                         (sessionDefaultChanged). Its tip names the files.
                         BESIDE the link, not inside it: a touch tap on anything
                         inside a link follows the link and opens no title-tip
                         (kits/title-tip.js, "On a control"), so here a tap on the
                         "!" reads what is stale and a tap on the mark opens the
                         session. Set diagonally off the mark's top-right
                         corner, one pixel over it; the padding and matching
                         negative margin widen the target without moving the
                         glyph, and the mr-1.5 keeps it off the count beside. -->
                    <span x-show="row.agent" class="relative flex items-center"
                          :class="sessionDefaultStale(row) ? 'mr-1.5' : ''">
                      <a :href="row.agent" target="_blank" data-part="actions"
                         data-title-tip="Open this session in Claude Code"
                         class="flex items-center gap-0.5 hover:opacity-75 transition-opacity"
                         x-html="window.claudeMark.svg({ cls: 'w-4 h-4 shrink-0' })"></a>
                      <span x-show="sessionDefaultStale(row)" x-cloak data-part="meta" data-default-stale
                            class="absolute left-[calc(100%-1px)] -top-2 p-1 -m-1 text-[14px] leading-none font-black text-error"
                            data-title-tip-lead="Default skill files behind main"
                            :data-title-tip="sessionDefaultNote(row)">!</span>
                    </span>
                    <span x-show="row.assistant" class="text-xs text-base-content/60" x-text="row.assistant + ' · Lenovo'"></span>
                    <span x-show="!row.agent && !row.assistant" class="flex items-center gap-1 text-base-content/30 font-mono" data-part="meta"
                          :data-title-tip="row.schema < 3
                                    ? 'This record predates harness-session capture (schema 3); its Claude session was never named.'
                                    : 'This record names no Claude session. Before 2026-08-07 the id could only be recovered from commit trailers, so a session that did not commit has none.'">
                      <span class="flex shrink-0"
                            x-html="window.claudeMark.svg({ cls: 'w-4 h-4 shrink-0', color: 'currentColor' })"></span><span>&mdash;</span></span>
                    <button x-show="row.tokens" @click.stop="openSessionCard(row, 'tokens', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'tokens', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-2.5 font-mono tabular-nums text-base-content/40 hover:text-primary transition-colors"
                            :aria-label="tokenLabel(row)">
                      <span x-text="tokenShort(row)"></span>
                    </button>
                    <!-- ── The row's actions, at the end of the line ──────────
                         All three used to ride the identity row, right-aligned
                         past the duration. They read fine there and cost the
                         one thing that row cannot spare: the session TITLE,
                         which both identifies the row and opens its brief, and
                         which was truncating to show-rep… at 430px to pay for
                         them.

                         Down here they sit among the other icon buttons, where
                         a reader already looks for something to press, and the
                         identity row goes back to being identity: a day, an id,
                         a name, how long it ran. The branch row moved its own
                         pair the same way in the same commit.

                         FACTS FIRST, then what acts: the counts say how big the
                         session was, the token headline closes them, and these
                         three are what you press. Cards is the primary and sits
                         where the eye lands after reading the numbers; copy is
                         last, being the one nobody reaches for twice.

                         AFTER the token headline, not before it, and the
                         difference is the only reason this line does not break.
                         Tokens carries the ml-auto, so it and these form one
                         right-aligned group: put the actions ahead of it and
                         the auto-margin pushes the tokens onto a line of their
                         own with the three glyphs stranded above. Behind it,
                         the group wraps whole, which reads as a second line of
                         the same thing rather than an orphan.

                         Leading the line was tried first and rendered: it works
                         and it puts the press before the facts, which is not
                         how the row is read. -->
                    <!-- ONE SPAN, so the pair travels together. Loose in the
                         wrapping flex they are two items, and at 430px the line
                         broke between them: cards ended one row and the rest
                         started the next, left-aligned under the counts. A cluster
                         that splits is not a cluster. It held three until the ⧉
                         went (see below), and the span survives the loss because
                         two is still a cluster; the branch row dropped its span
                         at the same time, having been left with one control. -->
                    <!-- THE ONE auto margin on this line, and it moved here from
                         the token headline. Two of them is what put a gap in the
                         middle of the row on a desktop: tokens pushed itself right,
                         then the cluster pushed itself right again, and the figure
                         floated between the counts and the actions with nothing
                         either side. One margin makes the tail a single
                         right-aligned group, tokens included.

                         It also resolves per FLEX LINE, so when the run overflows
                         at 430px the cluster wraps alone and still holds the right
                         rather than falling in under the counts. -->
                    <span class="flex items-center gap-2 shrink-0 ml-auto" data-part="actions">
                      <!-- CARDS: the conversation, one exchange at a time. This
                           is the row's primary action and it is why the id could
                           stop being it. It leads the cluster and wears the
                           colour, the same rule the branch row's cluster follows
                           two hundred lines up and the same rule branch-brief and
                           session-brief follow on their tab rows: one control
                           here is what most readers came for, and it is this. -->
                      <button @click.stop="openSession(row)"
                              :data-title-tip="row.exchanges ? 'Read ' + row.exchanges + ' cards one at a time'
                                                    : 'Read this session as a conversation'"
                              class="cursor-pointer flex items-center text-primary/70 hover:text-primary transition-colors shrink-0">
                        <i class="ph text-xl" :class="sessionDetailLoading && openSessionId === row.id
                                                        ? 'ph-circle-notch animate-spin' : 'ph-cards-three'"></i></button>
                      <!-- A ⧉ TO pages/session.html sat between these two until
                           2026-09-04, and it went for the reason the branch
                           row's did: sessionBrief is ONE component with two
                           hosts (its own header says so), the takeover here and
                           that page, so the row opened the same view twice,
                           once under the name and once under an arrow.

                           It costs even less here than it did there. The branch
                           row's arrow was the only route from a list to the
                           hosted address; this row's copy button writes that
                           address into the pointer block beside everything else
                           a later session needs (RepoSessionsCache.pointerOf,
                           its Read: line). So the address did not lose a
                           route, it lost a duplicate. -->
                      <button @click.stop="copySessionPointer(row)"
                              data-title-tip="Copy a pointer to this session: id, name, opening ask, store path, page link, and the search.py command a later session can run"
                              class="cursor-pointer flex items-center text-base-content/30 hover:text-primary transition-colors shrink-0">
                        <i class="ph ph-copy text-lg"></i></button>
                    </span>
                  </div>

                  <!-- ── WHEN THIS SESSION SPOKE ────────────────────────────
                       One tick a user turn, on the span the whole list shares,
                       under the day lane above it. See sessionRailSpan for what
                       the span is, what it clips, and why the marks carry no
                       second variable.

                       LAST ON THE CARD, below the counts rather than beside
                       them. The counts say how big the session was and this
                       says how it was distributed, which is a reading OF them:
                       put above, it separated the ask from the numbers that
                       describe it. Full width, because the rail's whole value
                       is that its x means the same thing on every row, and an
                       inset one would have to be inset identically forever.

                       data-title-tip, not title: the styled tip the rest of this
                       card uses, and a native tooltip here would race the
                       panel-tip that the counts a few pixels above it open. -->
                  <div x-show="sessionRailSpan.ms && row.started" class="mt-2 -mb-0.5 ml-(--scope-gutter)" data-part="body">
                    <!-- THE RAIL ITSELF CARRIES A NOTE IN ONE CASE ONLY: a row
                         with no turn times, which has no marks to ask about and
                         would otherwise draw a dashed segment with nothing to
                         explain it. Every other row answers per mark, through
                         the cursor at the bottom of this block.

                         It used to carry the row's whole summary, which meant
                         the answer to "what is this mark" was a paragraph about
                         the row. An empty data-title-tip is inert: title-tip.js resolves
                         a trigger with closest() and then reads the text, so an
                         empty one matches and opens nothing, and the underline
                         rule excludes it too. -->
                    <div class="relative h-3" :data-title-tip="railStaleNote(row)"
                         @pointermove="rowRailTrack($event, row)" @pointerleave="railTrack(null)">
                      <!-- The window. Faint, because it is the backdrop the
                           other two are read against, not a thing to look at. -->
                      <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/10"></div>
                      <!-- This session's own extent, clipped to the window. It
                           runs off an edge exactly when the session did. -->
                      <div x-show="sessionRailSeg(row)"
                           class="absolute top-1/2 h-px -translate-y-1/2 bg-base-content/30"
                           :style="sessionRailSeg(row)"></div>
                      <!-- The turns. Same width, same height, same tone, every
                           one of them, so density is the only thing they
                           encode and a cluster is marks overlapping.

                           IN THE ACCENT COLOUR, which is the one thing about
                           them that is not neutral, and the exception earns
                           itself: at base-content/40 a mark is the same tone as
                           the window it sits on and the counts a few pixels
                           above it, so the reader has to look for the rail
                           before reading it. Blue separates the marks from
                           their own backdrop, and it is the colour the lane's
                           summed strip uses for the same marks, which is what
                           says the two are one reading at two scales. It is
                           still ONE tone across every mark: nothing here
                           encodes a second variable in the hue.

                           TWO PIXELS, the strip's width. A one-pixel mark was
                           the row's own scale back when the row was the only
                           place turns were drawn; with the strip above it the
                           two are one reading, and a reader tracing a column
                           down the pane should not have to notice that the
                           thing at the bottom is thinner than the thing at the
                           top. Denser clusters are the cost and they are the
                           right cost: overlap is how these marks have always
                           said "a lot happened here".

                           INSET RATHER THAN CENTRED BY TRANSFORM, which is not
                           cosmetic. The hot-column rule scales a lit mark, and
                           -translate-y-1/2 is itself a transform, so the two
                           would fight and the tick would jump out of the rail
                           the moment it lit up. inset-y puts the same 8px in
                           the middle of a 12px rail with the transform left
                           free for the highlight to use. -->
                      <template x-for="(p, i) in sessionRailTicks(row)" :key="i">
                        <div class="absolute inset-y-[2px] w-[2px] -ml-px bg-primary/70"
                             :data-tick="railBin(p)" :style="'left:' + p + '%'"></div>
                      </template>
                      <!-- THIS ROW'S CURSOR: a zero-width span parked at the
                           hovered mark, so the tip opens over the mark rather
                           than over the middle of the rail. The strip has one
                           for the same reason; this one is per row and written
                           imperatively, since a binding would need hover state
                           on every row in the list and x-ref collides inside an
                           x-for. See rowRailTrack. -->
                      <span data-rail-cursor
                            class="absolute inset-y-0 w-0 pointer-events-none"></span>
                    </div>
                  </div>

                </div>
                </template>

                <!-- ── The branches this session left behind ─────────────────
                     Indented behind a hairline, because the nesting IS the
                     claim: a branch is not a peer of the act that made it.
                     Every fact here is already in the branch cache, so the
                     rows cost nothing beyond the join: state and PR number,
                     the lifespan (first commit → tip), the ahead/behind pair,
                     and the scan's verdict where it ran. -->
                <!-- ── The branches this session left behind ─────────────────
                     ONE LIST, a single bordered surface with a hairline
                     between lines, rather than a tile per branch. A tile per
                     branch made sense while each held a full branch row; once
                     each became one line, a stack of separate boxes read as
                     several things where there is one list (the owner,
                     2026-11-23). The lines share one plain surface, and the
                     PR's state is the mark after its number (branchLineMark),
                     bold and in full colour, rather than a fill: the fill and
                     the mark said the same thing twice. -->
                <!-- data-pattern and data-part declare the nested branches a
                     List of their own (data/ui-units/codebook.md, "Declaring a
                     pattern in markup"), so the parts branchRowBody carries
                     belong to the branch rather than to the session around it;
                     nothing at runtime reads them. -->
                <div x-show="n.children.length"
                     class="mt-2 ml-1 flex flex-col overflow-hidden rounded-lg border border-base-300
                            divide-y divide-base-300"
                     data-pattern="list" data-part="list">
                  <template x-for="b in n.children" :key="b.repo + '/' + b.name">
                    <!-- ONE LINE per branch: the repo's glyph, the PR as
                         repo#number with its state, then what the branch is
                         (the PR's title, else its newest commit's subject).
                         repo#number is how a reply cites a pull request, so
                         the line reads as the citation does. The owner found
                         the full tile too much for a pane of sessions
                         (2026-11-23). The tile itself is not gone: hovering the
                         line, or tapping it, opens the branch panel-tip, which
                         draws branchRowBody whole, so every control and hover
                         card the Branches pane has is one gesture away and
                         still has one definition. The branch NAME leaves the
                         line because a harness-made name repeats across the
                         repos a session touched and describes none of them.

                         A div acting as a button, not a button, because the
                         state mark inside it is a control of its own and a
                         button cannot hold one. The mark opens the GUIDE PEEK,
                         a panel-tip holding the PR's state and its guide: on
                         hover where the pointer can hover, where a click goes
                         on to the branch's Guide pane, and on a tap where it
                         cannot, since a phone has no hover to peek with. The
                         peek's Open guide button follows through either way.
                         The peek carries the state's label, so the mark has no
                         title-tip of its own: one hover, one popup. -->
                    <div role="button" tabindex="0" data-part="item" data-branch-line
                         class="flex items-center gap-2 w-full min-w-0 px-2.5 py-1 text-left cursor-pointer
                                transition-colors hover:brightness-[1.02]"
                         :class="branchLineClass(b)"
                         :aria-current="branchIsOpen(b) ? 'true' : null"
                         :aria-label="'Branch ' + b.repo + '/' + b.name"
                         @click.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @keydown.enter.prevent.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @keydown.space.prevent.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @mouseenter="hoverBranchTip(b, n.children, $event.currentTarget)"
                         @mouseleave="leaveBranchTip($event)">
                      <span class="inline-flex shrink-0" x-html="repoMarkHtml(b.repo)"></span>
                      <span class="shrink-0 font-mono text-sm" data-part="title"><span
                            class="text-base-content/50" x-text="repoShort(b.repo)"></span><span
                            x-show="rowPR(b)" class="font-bold text-base-content/80"
                            x-text="rowPR(b) ? '#' + rowPR(b).number : ''"></span></span>
                      <button type="button" x-show="branchLineMark(b)" data-branch-mark
                              class="cursor-pointer group shrink-0 -ml-1 -my-0.5 flex items-center rounded px-0.5 py-0.5"
                              :aria-label="(branchLineMark(b)?.label || '') + '. Show the PR guide'"
                              @click.stop="tapBranchMark(b, n.children, $el)"
                              @keydown.enter.stop @keydown.space.stop
                              @mouseenter="holdBranchTip(); hoverBranchTip(b, n.children, $el, 'guide')"
                              @mouseleave="leaveBranchMark($event, b, n.children, $el)">
                        <i class="ph-bold text-base group-hover:text-primary transition-colors"
                           :class="branchLineMark(b) ? branchLineMark(b).icon + ' ' + branchLineMark(b).cls : ''"></i>
                      </button>
                      <span class="min-w-0 grow truncate" data-part="summary"
                            :class="branchLine(b)?.pr ? 'text-base text-base-content/70'
                                                      : 'font-mono text-sm text-base-content/50'"
                            x-text="branchLine(b)?.text || branchShort(b.name)"></span>
                    </div>
                  </template>
                </div>

                <p x-show="n.kind === 'record' && !n.row?.light && !n.children.length" data-part="meta"
                   class="text-base text-base-content/30 mt-1"
                   data-title-tip="Either the session committed nothing, or its branches are older than the branch crawl reaches">
                  no branch in the crawl's window</p>
                </div>
                </template>
               </div>
              </template>
              <button x-show="!sessionGroups && sessionNodesShown.length < sessionNodes.length" type="button" @click="sessionShowN += LIST_PAGE"
                      class="self-start btn btn-ghost btn-sm gap-1.5 text-base text-base-content/60">
                <i class="ph ph-caret-down"></i>
                <span x-text="'Show ' + Math.min(LIST_PAGE, sessionNodes.length - sessionNodesShown.length) + ' more · ' + sessionNodesShown.length + ' of ' + sessionNodes.length"></span></button>

              <!-- The branches the tree cannot hold. No commit trailer and no
                   record naming them, so nothing says which act made them.
                   Unattributed, which is not the same claim as sessionless.

                   A COUNT THAT OPENS, not a list that is always open. The fact
                   is worth a line in a pane about sessions; the names are a
                   list nobody scrolls here to read, and the Branches pane is
                   where a branch is worked as a branch. Scoped like everything
                   else now (sessionOrphans), so the number belongs to the
                   window on screen and the rest is stated rather than drawn. -->
              <div x-show="sessionOrphans.length || sessionOrphansOutOfWindow"
                   class="rounded-lg bg-base-200/40 px-3 py-2 mt-1">
                <button type="button" @click="orphansOpen = !orphansOpen"
                        class="flex items-center gap-2 w-full text-left min-w-0
                               hover:text-primary transition-colors">
                  <i class="ph ph-question text-base-content/50 text-lg shrink-0"></i>
                  <span class="text-base font-medium"
                        x-text="sessionOrphans.length
                                  ? 'Unattributed branches (' + sessionOrphans.length + ')'
                                  : 'No unattributed branches in this window'"></span>
                  <!-- The remainder, said rather than drawn. A reader told
                       "six" in a Week view needs to know the estate holds more,
                       or the six read as the whole of it. -->
                  <span x-show="sessionOrphansOutOfWindow" class="text-base text-base-content/40"
                        x-text="'+' + sessionOrphansOutOfWindow + ' outside it'"></span>
                  <span class="grow"></span>
                  <i x-show="sessionOrphans.length" class="ph shrink-0 text-base-content/40"
                     :class="orphansOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                </button>
                <div x-show="orphansOpen && sessionOrphans.length" x-cloak class="flex flex-col gap-1 mt-2">
                  <template x-for="b in sessionOrphans" :key="b.repo + '/' + b.name">
                    <div class="flex items-center gap-2 min-w-0 text-base">
                      <span class="font-mono text-base-content/40 shrink-0 tabular-nums" x-text="b.date.slice(0, 10)"></span>
                      <span class="font-mono text-base-content/40 shrink-0" x-text="repoShort(b.repo)"></span>
                      <a :href="branchPageFor(b.repo, b.name)" target="_blank" rel="noopener"
                         class="font-mono truncate min-w-0 hover:text-primary transition-colors" x-text="b.name"></a>
                    </div>
                  </template>
                  <!-- The hand-off. Pruning happens in the Branches pane, which
                       has the scopes and the per-branch controls for it; this
                       block only says the tree could not place these. -->
                  <button type="button" @click="goSub('branches')"
                          class="self-start mt-1 text-base text-base-content/50 hover:text-primary transition-colors">
                    Work these in Branches
                  </button>
                </div>
              </div>
            </div>

            <!-- ── Strip: one session open beside the list ──────────────────
                 The Branches strip's counterpart: opening a session from List
                 or Table shows a compact list of the rows it was opened from,
                 beside the session at 980px of pane and over it narrower
                 (kits/linked-swiper.js, html-style rule 11). The slide is the
                 takeover's own sessionBrief, mounted by the same render; the
                 head's door opens the takeover as a full view, and the row's
                 cards button still opens the transcript. All sessions, Escape
                 and Back return to the list where it was left. History: a
                 takeover at every width until 2026-12-17. -->
            <div x-show="authed && sessionStrip && sessionLayoutTab" x-cloak class="flex flex-col gap-2 min-w-0"
                 data-at="session-strip" @keydown.escape.window="sessionStrip && !window.swipeDeck?.top?.() && closeStrip('sessions')">
              <div class="flex items-center gap-2">
                <button type="button" @click="closeStrip('sessions')" class="btn btn-ghost btn-sm gap-1.5 text-base"
                        data-at="session-strip-close" data-title-tip="Back to all sessions (Esc)">
                  <i class="ph ph-caret-left"></i><span>All sessions</span></button>
                <span class="font-mono text-sm text-base-content/50 tabular-nums"
                      x-text="sessionStripRows.length + (sessionStripRows.length === 1 ? ' session' : ' sessions')"></span>
              </div>
              <div x-ref="sStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
                <div x-ref="sStripList" role="listbox" aria-label="Sessions" class="max-sm:px-4">
                  <template x-for="r in sessionStripRows" :key="r.id">
                    <div :data-srow="r.id" role="option" tabindex="-1" aria-selected="false"
                         class="cursor-pointer border-l-4 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary"
                         :class="sessionStripAccent[r.id] || 'border-base-300 bg-base-100'" :data-title-tip="sessionLabel(r) || r.id">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="text-sm font-semibold truncate" x-text="sessionLabel(r) || r.id"></span>
                        <span class="ml-auto flex-none font-mono text-xs text-base-content/60 tabular-nums" x-text="agoShort(sessionLastAt(r))"></span>
                      </div>
                      <div class="flex items-center gap-1 min-w-0 font-mono text-xs text-base-content/50">
                        <span x-show="sessionStripRepo(r)" class="inline-flex shrink-0" x-html="repoMarkHtml(sessionStripRepo(r))"></span>
                        <span class="truncate" x-text="repoShort(sessionStripRepo(r)) || r.day"></span>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-ref="sStripCard"></div>
              </div>
            </div>

            <!-- ── Table: the same rows, queryable ────────────────────────────
                 The list reads top to bottom and the drawn tabs read as a
                 shape; neither sorts, and the pane's whole filter surface is
                 three chip rows. On 344 sessions that is a query problem
                 wearing a scrolling problem's clothes.

                 THE GRAIN CONTROL IS THE POINT, not the columns. Sessions and
                 branches are two readings of one join, and the questions that
                 need a table most often cross them. The second grain is that
                 crossing: one row per session-and-branch pair, which is also
                 the one that can mislead, so the count beside it names the
                 unit rather than showing a bare number. Branches alone have
                 their Table on the Branches view since 2026-12-13, under that
                 view's own scopes; this one shares its Tabulator (tableGrain).

                 The chips above narrow this exactly as they narrow the list.
                 Everything else rides the table itself: a filter under every
                 column header, and the column menu for what the opening set
                 leaves out. -->
            <div x-show="authed && sessionTab === 'table' && !sessionStrip" class="flex flex-col min-w-0" data-pattern="grid"
                 x-effect="tab === 'sessions' && sessionTab === 'table' && authed && sessionGrain && sessionScope
                           && $nextTick(() => mountTable())">

              <!-- Grain, query and columns on one row: what a row IS, how to
                   narrow to it, and what it shows. The count rides the end
                   because it is the answer to the three controls before it. -->
              <div class="flex items-center gap-2 mb-2 flex-wrap">
                <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit flex-wrap" role="tablist">
                  <template x-for="g in SESSION_GRAINS" :key="g.key">
                    <button role="tab" @click="setGrain(g.key)" :data-title-tip="g.note"
                            class="px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                            :class="tableGrain === g.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                            x-text="g.label"></button>
                  </template>
                </div>

                <!-- NO QUERY BOX HERE. It moved up beside the tabs on
                     2026-09-10 and now narrows both row tabs from one place;
                     see the note there. What stays is the per-column header
                     filter row, which answers the other kind of question
                     ("failures over ten", "state is merged") and which the box
                     that used to sit here quietly cleared: it called
                     clearFilter(true) whenever it emptied, and that argument
                     takes the header filters with it. -->

                <div class="grow"></div>

                <!-- Columns in a dropdown, not a chip row: the house rule for a
                     browsing surface is that filters go in the header, and a
                     seventeen-chip row would cost more viewport than the columns
                     it turns on. -->
                <div class="dropdown dropdown-end">
                  <button tabindex="0" class="btn btn-ghost btn-sm gap-1.5 text-base">
                    <i class="ph ph-columns"></i><span x-text="tableCols.length"></span></button>
                  <ul tabindex="0" class="dropdown-content z-30 menu menu-sm bg-base-100 rounded-box shadow-lg border border-base-300 w-56 max-h-80 flex-nowrap overflow-y-auto">
                    <template x-for="c in tableColumns" :key="c.field">
                      <li><button @click="toggleCol(c.field)" class="flex items-center gap-2 text-base">
                        <i class="ph shrink-0" :class="tableCols.includes(c.field) ? 'ph-check-square text-primary' : 'ph-square text-base-content/30'"></i>
                        <span x-text="c.title"></span></button></li>
                    </template>
                  </ul>
                </div>

                <span class="font-mono text-sm text-base-content/50 tabular-nums" x-text="tableCount"></span>
              </div>

              <div x-show="tabulatorErr"
                   class="rounded-xl border border-warning/40 bg-warning/10 p-3 mb-2 text-base">
                <i class="ph ph-warning-circle text-warning"></i>
                <span>The table library did not load.</span>
                <span class="font-mono text-sm text-base-content/60" x-text="tabulatorErr"></span>
              </div>

              <!-- A FIXED HEIGHT, and it is what makes the filter row usable:
                   Tabulator scrolls its own body under a sticky header, so the
                   column filters stay on screen at row 300. Sized off the
                   viewport rather than the pane because the pane has no height
                   of its own here, and floored so a phone still shows rows
                   under the chrome above. -->
              <!-- NO HEIGHT CLASS, AND A CLASS COULD NOT WORK HERE. Tabulator
                   writes an inline height style on the element it mounts into, and
                   inline beats a class, so a height set in markup is overwritten
                   the moment the table builds. This carried
                   h-[max(26rem,calc(100dvh-18rem))] against a height:100% option:
                   the percentage had no parent with a definite height to
                   resolve against, so Tabulator fell back to the content height
                   and wrote 1863px inline inside a 743px scroller. The page
                   scrolled and the table did not.
                   The height is therefore the library's to be told, not the
                   stylesheet's: see tableHeight, which reads the scroller's own
                   bottom rather than assuming how much chrome sits above. -->
              <!-- A SECOND EFFECT, AND IT HAS TO BE A SECOND ONE. The
                   container's effect above mounts the table and deliberately
                   does not track the rows; this one tracks the rows and
                   deliberately does not mount. Folding them together would
                   rebuild the table on every cache refresh, dropping the
                   reader's sort and header filters. syncTableData carries the
                   full account. -->
              <div x-ref="tableHost" x-effect="syncTableData('sessions')"
                   x-show="!sessionDiscussionTab || !sessionSearchPending || grainRows.length" class="min-w-0"></div>
            </div>

            <!-- ── Repos: the repos the sessions worked in ──────────────────
                 A list of repos over (or beside) a card per repo, each card
                 one drawing of the repo's company: the repos it shared
                 sessions with, nearer the more of its sessions they were in
                 (lib/alpineComponents/session-repos.js). It replaced the Stars
                 tab and the repo graph on 2026-11-18. The pane fills the view
                 while it is open (sessionsFill), so the list and the card each
                 scroll inside themselves. Mounted only while open, since it
                 folds every row. -->
            <!-- ── Compactions tab ─────────────────────────────────────────
                 The compaction summaries in the session store, a list over a
                 strip (lib/alpineComponents/compactions.js, also the standalone
                 pages/compactions.html). An Activity pane until 2026-12-09.
                 Mounted on the first visit and kept, as Tending is, so
                 returning does not list the store again; the tab fills the
                 view (sessionsFill), since list and strip each scroll inside
                 themselves. compactionsCfg (init) hands it the shell's address
                 and the session titles this component already holds. -->
            <div x-show="authed && sessionTab === 'compactions'" class="flex min-h-0 flex-1 flex-col" data-pattern="linked-swiper">
              <template x-if="compactionsSeen">
                <div x-data="compactions(compactionsCfg)" class="flex-1 min-h-0 flex flex-col"></div>
              </template>
            </div>
            <!-- ── Local tab ────────────────────────────────────────────────
                 The Codex and Gemini conversations the Lenovo companion
                 captured (lib/alpineComponents/local-work.js, its
                 conversations pane). The Local work pane's second half until
                 2026-12-09; its checkouts are the Map's Checkouts tab. Mounted
                 only while open. -->
            <div x-show="authed && sessionTab === 'local'" data-sessions-local>
              <template x-if="authed && sessionTab === 'local'"><div x-data="localWork('conversations')"></div></template>
            </div>
            <div x-show="authed && sessionTab === 'repos'" class="flex min-h-0 flex-1 flex-col" data-pattern="linked-swiper">
              <template x-if="authed && sessionTab === 'repos'">
                <div x-data="sessionRepos(sessionReposCfg)" class="flex min-h-0 flex-1 flex-col"></div>
              </template>
            </div>

            <!-- ── Gemini ───────────────────────────────────────────────────
                 Gemini's session-topic summaries in one place (the owner,
                 2026-12-17: "I think we can call it Gemini for now"), in one of
                 three orderings (geminiOrder): Latest is drawn here, from the newest
                 companions on the registry's background branch (loadGemini);
                 By area and By topic are the Areas and Topics blocks below,
                 shown through sessionPane rather than copied. -->
            <div x-show="authed && sessionTab === 'gemini'" class="flex flex-col gap-3 min-w-0 mb-3" data-pattern="list" data-at="gemini"
                 x-effect="tab === 'sessions' && sessionTab === 'gemini' && authed && loadGemini()">
              <div x-show="geminiOrder === 'latest'" class="flex flex-col min-w-0" data-at="gemini-latest">
                <p x-show="gemini.error" class="text-base text-base-content/60" x-text="gemini.error"></p>
                <p x-show="!gemini.error && gemini.loading && !gemini.rows.length" class="text-base text-base-content/50">Reading the topic summaries…</p>
                <ul class="flex flex-col divide-y divide-[var(--color-base-200)]" role="list" aria-label="Latest summaries">
                  <template x-for="s in gemini.rows" :key="s.short">
                    <li class="min-w-0" data-at="gemini-summary">
                      <a :href="geminiHref(s)" @click="geminiGo($event, s)"
                         class="flex items-start gap-3 py-2 min-w-0 hover:text-primary transition-colors">
                        <span class="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span class="text-base font-semibold line-clamp-1" x-text="s.title || 'Untitled session'"></span>
                          <span x-show="s.headlines.length" class="text-base text-base-content/70 line-clamp-2" x-text="s.headlines[0] ? s.headlines[0].headline : ''"></span>
                          <span x-show="s.waiting.some(w => w.waitsOn === 'owner')" class="flex items-start gap-1.5 text-sm min-w-0">
                            <i class="ph ph-hand-pointing text-base text-warning shrink-0" aria-label="Waits on the owner"></i>
                            <span class="min-w-0 line-clamp-1" x-text="geminiOwnerWait(s)"></span>
                          </span>
                        </span>
                        <span class="font-mono text-sm text-base-content/50 tabular-nums shrink-0" x-text="agoShort(s.at)" :data-title-tip="'Summarized ' + s.at"></span>
                      </a>
                    </li>
                  </template>
                </ul>
              </div>
            </div>

            <!-- ── Counts: the argument as arithmetic ─────────────────────── -->
            <!-- ── Areas (the Gemini tab's By area) ─────────────────────────
                 What the sessions worked on, grouped: each topic carries an
                 area from a closed list (web-tools-private
                 sessions/tools/topic-areas.csv), so topics with unique names
                 still group. Under the scope and query above. A row opens the
                 list narrowed to that area. It counted exact topic names until
                 2026-10-06, which once topics became phrases was one row per
                 topic, each with a count of 1. -->
            <div x-show="authed && sessionPane === 'topics'" class="flex flex-col gap-2" data-pattern="figure">
              <p class="text-base text-base-content/50"
                 x-text="sessionTopicCoverage.have + ' of ' + sessionTopicCoverage.of + ' sessions have areas'"></p>
              <p x-show="!sessionTopicRows.length" class="text-base text-base-content/50">No areas in this scope.</p>
              <div class="flex flex-col divide-y divide-[var(--color-base-200)]">
                <template x-for="a in sessionTopicRows" :key="a.area">
                  <button @click="openSessionTopic(a.area)"
                          class="flex flex-col gap-0.5 py-2 text-left hover:text-primary transition-colors">
                    <span class="flex items-baseline gap-3 min-w-0">
                      <span class="text-base font-semibold truncate" x-text="a.area"
                            :data-title-tip="a.area + ' · ' + areaTip().text" :data-title-tip-lead="areaTip().lead" :data-title-tip-lead-icon="areaTip().icon"></span>
                      <span class="font-mono text-base text-base-content/50 tabular-nums shrink-0"
                            x-text="a.sessions + (a.sessions === 1 ? ' session' : ' sessions')"></span>
                      <span class="ml-auto font-mono text-sm text-base-content/40 tabular-nums shrink-0" x-text="a.last"></span>
                    </span>
                    <span class="text-sm text-base-content/50" x-text="areaKinds(a)"></span>
                  </button>
                </template>
              </div>
            </div>

            <!-- ── Topics (the Gemini tab's By topic) ───────────────────────
                 Every session's topics laid out to compare (inquiry
                 topics-view-b7jhda, question 5). Left: areas by month, the
                 pattern; Budget DRS opens into the draft split user call
                 8873f981-topics-drs-split proposes, marked as a draft until
                 the owner answers it. Right: the picked topics, the threads
                 that join them to other sessions' topics through a shared pull
                 request, the names that recur, and the inquiries their
                 sessions addressed. A row of the grid picks an area; a pill
                 picks a kind. Under the scope and query above, not the topic
                 filter, as Areas is. -->
            <div x-show="authed && sessionPane === 'topic-map'" class="grid gap-6 lg:grid-cols-[minmax(0,38rem)_minmax(0,1fr)]" data-pattern="figure" data-at="topic-map">
              <p x-show="!topicWeb?.items.length" class="text-base text-base-content/50">No topics in this scope.</p>
              <div x-show="topicWeb?.items.length" class="min-w-0 flex flex-col gap-3">
                <div class="flex items-center gap-1.5 overflow-x-auto" role="radiogroup" aria-label="Kind" data-at="topic-kinds">
                  <template x-for="k in topicWebKinds" :key="k.key">
                    <button @click="pickTopicWebKind(k.key)" role="radio" :aria-checked="topicWebKind === k.key"
                            class="${estatePill} cursor-pointer transition-colors"
                            :class="topicWebKind === k.key ? 'bg-primary text-primary-content' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
                      <i class="ph" :class="k.icon"></i><span x-text="k.label"></span>
                      <span class="tabular-nums opacity-70" x-text="k.n"></span></button>
                  </template>
                </div>
                <div class="overflow-x-auto" data-at="topic-grid" data-diagram="sessions-topic-grid">
                  <table class="w-full text-sm">
                    <thead>
                      <tr class="text-xs text-base-content/50">
                        <th class="text-left font-normal pb-1">Area</th>
                        <template x-for="m in topicWeb?.grid.months || []" :key="m">
                          <th class="font-normal pb-1 px-0.5 w-10 text-center" x-text="topicMonthLabel(m)"></th>
                        </template>
                        <th class="text-right font-normal pb-1 pl-2 w-12">All</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template x-for="r in topicWebGridRows" :key="r.area">
                          <tr @click="pickTopicWebArea(r.area)" class="cursor-pointer group"
                              :class="topicWebArea === r.area ? 'text-primary' : (topicRowDim(r) ? 'text-base-content/40' : '')">
                            <td class="py-0.5 pr-2 truncate max-w-0 w-full group-hover:text-primary" :class="r.sub ? 'pl-4 text-base-content/70' : 'font-medium'">
                              <span x-text="r.sub ? r.area.replace(/^DRS /, '') : r.area"
                                    :data-title-tip="r.sub ? 'A draft sub-area of Budget DRS, from user call 8873f981-topics-drs-split, applied here only until the owner answers it' : (r.area + ' · ' + areaTip().text)"
                                    :data-title-tip-lead="r.sub ? 'Draft' : areaTip().lead"></span>
                              <a x-show="r.kin.length && !r.sub" href="https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/8873f981-topics-drs-split.json"
                                 target="_blank" rel="noopener" @click.stop
                                 class="ml-1 text-xs text-warning hover:text-primary cursor-pointer"
                                 data-title-tip="The sub-areas below are a draft split the owner has not ruled on; this opens the call" data-title-tip-lead="Draft split">draft</a>
                            </td>
                            <template x-for="(n, k) in r.cells" :key="k">
                              <td class="p-0.5"><div class="h-6 rounded-sm text-center text-xs leading-6 tabular-nums"
                                   :style="topicCellStyle(n, topicWeb.grid.max, topicRowDim(r))" :class="topicCellInk(n, topicWeb.grid.max, topicRowDim(r))" x-text="n || ''"></div></td>
                            </template>
                            <td class="py-0.5 pl-2 text-right font-mono text-xs tabular-nums text-base-content/60" x-text="r.total"></td>
                          </tr>
                      </template>
                    </tbody>
                  </table>
                </div>
              </div>
              <div x-show="topicWeb?.items.length" class="min-w-0 flex flex-col gap-3" data-at="topic-lists">
                <div class="flex items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="List">
                  <template x-for="m in topicWebModes" :key="m.key">
                    <button @click="pickTopicWebMode(m.key)" role="tab" :aria-selected="topicWebMode === m.key"
                            :data-at="'topic-mode-' + m.key" :data-title-tip="m.note" :data-title-tip-lead="m.label"
                            class="${estatePill} cursor-pointer transition-colors"
                            :class="topicWebMode === m.key ? 'bg-primary text-primary-content' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
                      <i class="ph" :class="m.icon"></i><span x-text="m.label"></span>
                      <span class="tabular-nums opacity-70" x-text="m.n"></span></button>
                  </template>
                  <button x-show="topicWebArea" @click="pickTopicWebArea(topicWebArea)"
                          class="${estatePill} cursor-pointer bg-base-200/60 text-base-content/70 hover:text-primary" aria-label="Clear the area">
                    <span x-text="topicWebArea"></span><i class="ph ph-x"></i></button>
                </div>
                <div x-show="topicWebMode === 'topics'" class="flex flex-col divide-y divide-[var(--color-base-200)] text-base">
                  <template x-for="i in topicWebLists.topics.slice(0, topicWebShown)" :key="i.key">${topicItemRow}</template>
                </div>
                <template x-for="(g, gi) in topicWebMode === 'topics' ? [] : topicWebLists[topicWebMode].slice(0, topicWebShown)" :key="topicWebMode + ':' + g.key">
                  <div class="rounded-box border border-base-300 px-3 py-2 text-base">
                    <div class="flex items-baseline gap-2 min-w-0 pb-1 border-b border-base-200">
                      <template x-if="topicWebMode === 'threads'">
                        <span class="flex items-baseline gap-2 min-w-0 flex-wrap">
                          <span class="font-medium" x-text="g.sessions + ' sessions'"></span>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums" x-text="g.first === g.last ? g.first : g.first + ' → ' + g.last"></span>
                          <template x-for="p in g.prs.slice(0, 8)" :key="p">
                            <a :href="topicPrHref(p)" target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary cursor-pointer" x-text="p"></a>
                          </template>
                          <span x-show="g.prs.length > 8" class="text-xs text-base-content/40" x-text="'+' + (g.prs.length - 8)"></span>
                        </span>
                      </template>
                      <template x-if="topicWebMode === 'names'">
                        <span class="flex items-baseline gap-2 min-w-0">
                          <span class="font-medium truncate" x-text="g.topic"></span>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="g.sessions + ' sessions'"></span>
                        </span>
                      </template>
                      <template x-if="topicWebMode === 'inquiries'">
                        <span class="flex items-baseline gap-2 min-w-0">
                          <a :href="topicInquiryHref(g.id)" target="_blank" rel="noopener" class="font-medium truncate hover:text-primary cursor-pointer">
                            <i class="ph ph-seal-question"></i> <span x-text="g.id"></span></a>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="g.sessions + (g.sessions === 1 ? ' session' : ' sessions')"></span>
                        </span>
                      </template>
                    </div>
                    <div class="flex flex-col">
                      <template x-for="i in g.items.slice(0, 12)" :key="i.key">
                        <div :class="(topicWebArea || topicWebKind) && !topicWebPicked(i) ? 'opacity-50' : ''">${topicItemRow}</div>
                      </template>
                      <span x-show="g.items.length > 12" class="text-xs text-base-content/40 pt-1" x-text="'+' + (g.items.length - 12) + ' more'"></span>
                    </div>
                  </div>
                </template>
                <button x-show="topicWebLists[topicWebMode].length > topicWebShown" @click="topicWebShown += 80"
                        class="self-start text-base text-base-content/60 hover:text-primary cursor-pointer"
                        x-text="'Show more of ' + topicWebLists[topicWebMode].length"></button>
              </div>
            </div>

            <div x-show="authed && sessionTab === 'counts'" class="flex flex-col gap-5" data-pattern="figure" data-diagram="sessions-counts-bars">
              <div>
                <h3 class="text-base font-medium">Branches per session</h3>
                <p class="text-base text-base-content/50 mb-2">
                  From the session records: the repo-branches a session committed to.</p>
                <template x-for="r in countsBranchesPerSession" :key="r.k">
                  <div class="flex items-center gap-2 text-base">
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
                  <div class="flex items-center gap-2 text-base">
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
                       data-title-tip="No closing state: the reply did not end in the convention's shape. Every record before 2026-08 is here, and no refresh will change it.">
                    <span class="w-6 text-right text-base-content/30 leading-none">–</span>
                    <div class="h-4 rounded-sm bg-base-content/20" :style="'width:' + countsClosingStates.none.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="countsClosingStates.none.n"></span>
                  </div>
                  <div x-show="countsClosingStates.behind.n" class="flex items-center gap-2 text-base"
                       data-title-tip="Not read yet: summarised before the field existed. A Refresh crawls the store and reads these.">
                    <span class="w-6 text-right text-base-content/30 leading-none">◌</span>
                    <div class="h-4 rounded-sm bg-warning/40" :style="'width:' + countsClosingStates.behind.pct + '%'"></div>
                    <span class="tabular-nums text-base-content/50" x-text="countsClosingStates.behind.n"></span>
                  </div>
                </div>
                <p class="text-base text-base-content/40 mt-2">
                  <span class="text-base-content/30">–</span> closed in no state ·
                  <span class="text-base-content/30">◌</span> summarised before the field existed,
                  so a Refresh reads them.
                  <span x-text="countsClosingStates.read"></span> of
                  <span x-text="countsClosingStates.total"></span> name a state, taken from the newest
                  reply that carries one rather than the last.</p>
              </div>

              <div class="rounded-lg bg-base-200/50 p-3 text-base">
                <p class="font-medium mb-1">Why the list nests this way</p>
                <p class="text-base-content/70">
                  The first histogram has a long tail and the second does not. A session holds many
                  branches; a branch holds one session, with a single exception in the whole estate.
                  Nesting the many inside the one therefore duplicates nothing except that exception,
                  which appears under both of its sessions and is marked where it does.</p>
                <p class="text-base-content/70 mt-2" x-text="sessionJoinNote"></p>
                <p class="text-base-content/50 mt-2">
                  The zero row of the second histogram is not a claim that no session made those
                  branches. It is the count of branches whose commits carry no trailer.</p>
              </div>
            </div>

            <!-- ── Attention: the cross-session rollup ────────────────────────
                 Which files the estate is actually working, counted by DISTINCT
                 sessions rather than by accesses: one session editing a file
                 forty times says the session was busy, ten sessions opening it
                 says the file is load-bearing. Folded into the cache, so it
                 costs this pane nothing to show.

                 The honesty note is not decoration. The files field counts the four
                 file tools and nothing else, so a file read through a shell
                 command, or a doc injected at session start rather than opened,
                 reads as zero here. The numbers say what was OPENED BY A FILE
                 TOOL, and a reader who takes them for "what gets read" will
                 have them exactly backwards on the most-read docs. -->
            <div x-show="authed && sessionAttention.length && !sessionStrip && !['repos', 'gemini', 'compactions', 'local'].includes(sessionTab)" class="mt-6">
              <button @click="showAttention = !showAttention"
                      class="flex items-center gap-1.5 text-base text-base-content/60 hover:text-base-content mb-2">
                <i class="ph text-sm" :class="showAttention ? 'ph-caret-down' : 'ph-caret-right'"></i>
                <i class="ph ph-chart-bar text-lg opacity-60"></i>
                <span x-text="'File attention across ' + sessionRows.length + ' sessions'"></span>
              </button>
              <template x-if="showAttention">
                <div>
                  <p class="text-sm text-base-content/40 mb-2">
                    Distinct sessions that opened each file, busiest first. Counts Read, Edit,
                    Write and NotebookEdit only: a file opened through a shell command, or a doc
                    injected at session start, does not appear here at all.
                  </p>
                  <div class="flex flex-col gap-0.5">
                    <template x-for="a in sessionAttention.slice(0, 40)" :key="a.path">
                      <div class="flex items-center gap-2 text-base font-mono">
                        <span class="text-base-content/70 truncate flex-1" x-text="a.path"></span>
                        <span class="text-base-content/40 shrink-0 tabular-nums"
                              :data-title-tip="a.count + ' accesses, last ' + (a.last || '').slice(0, 10)"
                              x-text="a.sessions + ' × '"></span>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
            </div>
          </div>

          <!-- ── Branches view (Activity sub-tab) ─────────────────────────
               The estate's live branches in one cross-repo list: every branch
               with recent work ahead of its default, or the head of an open PR,
               freshest first. Repo chips narrow it to one repo. Each row
               highlights by PR state (ready / draft / no-PR), states its
               lifespan (first commit → latest), and carries a caption-style
               link cluster: browse the branch here, the guide PR, the Claude
               Code session that authored it, and a GitHub menu for everything
               that lives over there. Read off the activity cache, no per-visit
               fanout; Refresh re-crawls the estate through the shell. -->
          <!-- The route chips on each row need the manifest and the open PRs'
               file lists, not the per-file dating, so this warms the shared
               HALF of the Routes read (about six calls, against thirty for the
               whole). Failure is silent here on purpose: a missing chip strip
               costs a row nothing, while the pane it decorates is the estate's
               main list and must not carry another pane's error banner. -->
          <div class="flex-1 min-w-0" :class="tab==='branches' ? '' : 'hidden'"
               x-effect="tab === 'branches' && authed && loadRouteJoin().catch(() => {})">
            <!-- No pane header. The pill row above names this pane and holds
                 its as-of + Refresh at every width, so the lg-only header that
                 used to do both here would be a second copy sitting one line
                 below the first. -->
            <!-- The determinate bar: repos finished over repos total, nothing
                 smoothed in between. It is what turns a long wait from "hung"
                 into "two thirds through", and it sits above the list on both
                 layouts (the pill row hides on lg+, this column does not). -->
            ${crawlBar('activity', 'activityBusy')}
            <p x-show="!authed" class="text-base text-base-content/60">
              Open branches live in the private registry. Add a token on Repos to see them.
            </p>

            <!-- ── Scope chips ───────────────────────────────────────────────
                 The list's first axis: which of the scan's groups to show
                 (see BRANCH_SCOPES). A fixed row, unlike the repo chips below
                 it, since an empty scope is still an answer and a stable
                 position is worth more here than a tight row. Each carries its
                 count off the FULL list, so the row doubles as the estate's
                 whole branch list, and its tooltip carries the definition, so no
                 prose sits on the page. -->
            <div x-show="authed" class="flex items-center gap-2 mb-2">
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
              <div x-show="!activityLoading" data-slot="frame:count-chips"
                   class="flex items-center gap-1.5 min-w-0 -mx-1 px-1 pb-0.5 overflow-x-auto">
                <template x-for="s in branchScopes" :key="s.key">
                  <button @click="branchScope = s.key" :data-title-tip="s.note"
                          class="${estatePill} transition-colors"
                          :class="branchScope === s.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                    <i class="ph text-base" :class="s.icon"></i>
                    <span x-text="s.label"></span>
                    <span class="font-mono opacity-60" x-text="s.count"></span></button>
                </template>
              </div>
              <!-- The branch cache's age, at the end of its own reach row. The
                   crawl's determinate bar stays above the list, where the
                   reader watching it is watching the list fill; this is the
                   reading, and the pill spins with the bar. -->
              <div class="ml-auto shrink-0 flex items-center gap-2">
                ${crawlLine('activity', 'activityBusy')}
                ${agePill('activity', "['activity']", 'Branches', 'freshCount')}
              </div>
            </div>

            <!-- ── What this reading does not cover ──────────────────────────
                 Under the chips rather than in a tooltip, because it qualifies
                 every count on the row above and a caveat only a hover reaches
                 is one a phone never reads. Silent when coverage is complete,
                 which is the state to aim at rather than a permanent apology. -->
            <p x-show="authed && !activityLoading && branchReach.any"
               class="text-sm text-base-content/40 mb-2"
               :data-title-tip="'A branch with no row is not a branch with no content: it is one this crawl has not reached. The budget derives ' + (window.__app?.ACTIVITY_SCAN_CAP || 30) + ' verdicts per repo per pass, never-scanned branches first, so coverage grows until this line goes quiet.'"
               x-text="'Not covered here: ' + branchReachNote + '.'"></p>

            <!-- ── The window, on Recent only ────────────────────────────────
                 Recent is the one scope that asks a question about TIME, so it
                 is the one that gets a window. Open is a state (an open PR, or
                 content found nowhere on the default branch), and an open PR
                 from three months ago is still open work, so narrowing it by
                 age would hide the rows it exists to show.

                 This filters rows the crawl already stored; it does not
                 reclassify. Every row carries its date, so narrowing is free
                 and honest, while WIDENING past the crawl's classifier line
                 cannot invent rows it never stored. That is why 14 is the top
                 of the range rather than a longer reach. -->
            <div x-show="authed && branchScope === 'active'" data-slot="frame:filter-switch"
                 class="flex items-center gap-1.5 mb-2 text-sm">
              <span class="text-base-content/40 shrink-0">within</span>
              <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                <template x-for="d in [1/24, 1, 3, 7]" :key="d">
                  <button @click="setBranchWindow(d)"
                          class="px-2 py-0.5 rounded-md font-medium transition-colors"
                          :class="branchWindow === d ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                          x-text="windowLabel(d)"></button>
                </template>
              </div>
              <span class="text-base-content/40 font-mono" x-text="windowCoverage"></span>
            </div>

            <!-- ── Repo filter chips ─────────────────────────────────────────
                 Every row already names its repo, so these buy focus rather
                 than identification: narrow a cross-repo list to the one repo
                 in question. Only repos that HAVE open rows get a chip (the
                 estate is larger than the set with work in flight, and a row
                 of zeroes says nothing), and the row hides entirely below two
                 of them, since a filter with one option is furniture. One
                 insertion serves both breakpoints: the desktop header above is
                 hidden on small screens, so on a phone this lands directly
                 under the Open / To-do / Jots pills. It scrolls sideways
                 rather than wrapping, which is what keeps a second row of
                 controls from pushing the first branch off the screen. -->
            <!-- ── Assistant filter chips ─────────────────────────────────── -->
            <div x-show="authed && !activityLoading && openAssistants.length > 1" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-2 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="openAssistantFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="!activeAssistantFilter ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                All<span class="font-mono opacity-60" x-text="openBranches.length"></span></button>
              <template x-for="a in openAssistants" :key="a.key">
                <button @click="openAssistantFilter = (activeAssistantFilter === a.key ? '' : a.key)" :data-title-tip="a.label"
                        class="${estatePill} transition-colors"
                        :class="activeAssistantFilter === a.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                  <span class="flex shrink-0" x-html="window.assistantMark?.svg(a.key, { cls: 'w-3.5 h-3.5 shrink-0', showHuman: true })"></span>
                  <span x-text="a.label"></span>
                  <span class="font-mono opacity-60" x-text="a.count"></span></button>
              </template>
            </div>
            <div x-show="authed && !activityLoading && openRepos.length > 1" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="openRepoFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="!activeRepoFilter ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                All<span class="font-mono opacity-60" x-text="openBranches.length"></span></button>
              <template x-for="r in openRepos" :key="r.repo">
                <button @click="openRepoFilter = (activeRepoFilter === r.repo ? '' : r.repo)" :data-title-tip="r.repo"
                        class="${estatePill} transition-colors"
                        :class="activeRepoFilter === r.repo ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                  <span class="font-mono" x-text="r.short"></span>
                  <span class="font-mono opacity-60" x-text="r.count"></span></button>
              </template>
            </div>

            <div x-show="authed && activityLoading" class="flex justify-center py-16">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>

            <div x-show="authed && !activityLoading && !openBranches.length"
                 class="rounded-xl bg-base-200/40 p-4 text-base text-base-content/60 max-w-lg">
              <span x-text="'Nothing in ' + scopeMeta.label + '.'"></span>
              <span x-show="!allBranchRows.length"> The cache is cold: Refresh to crawl now (it also builds on a ~12h throttle).</span>
              <span x-show="allBranchRows.length && !activityQuery.trim()" x-text="' ' + scopeMeta.note"></span>
              <span x-show="allBranchRows.length && activityQuery.trim() && !queriedBranchRows.length"
                    x-text="' No branch matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
              <span x-show="activityQuery.trim() && queriedBranchRows.length">
                <span x-text="' ' + queriedBranchRows.length + (queriedBranchRows.length === 1 ? ' branch matches' : ' branches match') + ' outside this view.'"></span>
                <button type="button" class="link link-primary" @click="showQueryIn('branches')">Show all</button></span>
            </div>

            <!-- One row per live branch. A colored left rail plus faint tint
                 carries PR state (like the console's level rail); the branch name
                 is the highlight and opens it here. The link cluster mirrors the
                 surfacing vocabulary: Browse (here) / Tree / Compare / PR / Session,
                 with a per-repo Branches drill-down pinned to the right. -->
            <!-- Full width, no cap. The list carried max-w-3xl while the right
                 rail stood beside it, where a cap cost nothing because the rail
                 held the rest. With the rail gone the same cap would leave the
                 space empty instead, and a branch row is a wide thing anyway:
                 repo, branch, PR, subject, lifespan, and the link cluster all
                 read across. -->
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
              <button x-show="openRowsShown.length < openRows.length" type="button" @click="branchShowN += LIST_PAGE"
                      class="self-start btn btn-ghost btn-sm gap-1.5 text-base text-base-content/60">
                <i class="ph ph-caret-down"></i>
                <span x-text="'Show ' + Math.min(LIST_PAGE, openRows.length - openRowsShown.length) + ' more · ' + openRowsShown.length + ' of ' + openRows.length"></span></button>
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
                 data-at="branch-strip" @keydown.escape.window="branchStrip && !window.swipeDeck?.top?.() && closeStrip('branches')">
              <div class="flex items-center gap-2">
                <button type="button" @click="closeStrip('branches')" class="btn btn-ghost btn-sm gap-1.5 text-base"
                        data-at="branch-strip-close" data-title-tip="Back to all branches (Esc)">
                  <i class="ph ph-caret-left"></i><span>All branches</span></button>
                <span class="font-mono text-sm text-base-content/50 tabular-nums"
                      x-text="branchStripRows.length + (branchStripRows.length === 1 ? ' branch' : ' branches')"></span>
              </div>
              <div x-ref="bStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
                <div x-ref="bStripList" role="listbox" aria-label="Branches" class="max-sm:px-4">
                  <template x-for="r in branchStripRows" :key="r.repo + '/' + r.name">
                    <div :data-brow="r.repo + '@' + r.name" role="option" tabindex="-1" aria-selected="false"
                         class="cursor-pointer border-l-4 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary"
                         :class="branchAccent(r)" :data-title-tip="r.repo + ' / ' + r.name">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="font-mono text-sm font-semibold truncate" x-text="branchShort(r.name)"></span>
                        <span x-show="r.pr?.number" class="ml-auto flex-none font-mono text-xs text-base-content/60" x-text="'#' + r.pr?.number"></span>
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

            <!-- ── Table: the branches, queryable ───────────────────────────
                 The Sessions Table's branch grain, moved here on 2026-12-13
                 (inquiry sessions-list-table-0pgckp) with its columns, sort,
                 per-column filters, column menu and unit count intact. Its
                 rows are this view's own (openRows), so the chips above
                 narrow it as they narrow the cards. One Tabulator serves this
                 and the Sessions Table, since only one view shows at a time
                 (tableGrain); a tap on a row opens the strip above, listing
                 the rows in the table's order. -->
            <div x-show="authed && branchTab === 'table' && !branchStrip" class="flex flex-col min-w-0" data-at="branch-table"
                 x-effect="tab === 'branches' && branchTab === 'table' && authed && $nextTick(() => mountTable())">
              <div class="flex items-center gap-2 mb-2">
                <div class="grow"></div>
                <div class="dropdown dropdown-end">
                  <button tabindex="0" class="btn btn-ghost btn-sm gap-1.5 text-base">
                    <i class="ph ph-columns"></i><span x-text="tableCols.length"></span></button>
                  <ul tabindex="0" class="dropdown-content z-30 menu menu-sm bg-base-100 rounded-box shadow-lg border border-base-300 w-56 max-h-80 flex-nowrap overflow-y-auto">
                    <template x-for="c in tableColumns" :key="c.field">
                      <li><button @click="toggleCol(c.field)" class="flex items-center gap-2 text-base">
                        <i class="ph shrink-0" :class="tableCols.includes(c.field) ? 'ph-check-square text-primary' : 'ph-square text-base-content/30'"></i>
                        <span x-text="c.title"></span></button></li>
                    </template>
                  </ul>
                </div>
                <span class="font-mono text-sm text-base-content/50 tabular-nums" x-text="tableCount"></span>
              </div>
              <div x-show="tabulatorErr"
                   class="rounded-xl border border-warning/40 bg-warning/10 p-3 mb-2 text-base">
                <i class="ph ph-warning-circle text-warning"></i>
                <span>The table library did not load.</span>
                <span class="font-mono text-sm text-base-content/60" x-text="tabulatorErr"></span>
              </div>
              <!-- Sized by tableHeight and fed by syncTableData, as the
                   Sessions Table's host is; see the notes there. -->
              <div x-ref="branchTableHost" x-effect="syncTableData('branches')" class="min-w-0"></div>
            </div>
          </div>
          <!-- ── State view (Activity sub-tab) ─────────────────────────────
               The caches behind every other pill in this row: what the estate
               keeps derived, how old each piece is, and the control that
               refreshes it. In DOM order where it sits in the pill row, so
               reading the panes in the file reads them in the order the row
               offers them.

               Mounted only once its pill is chosen. Its own component
               (lib/alpineComponents/state-view.js) reads two cache files and a
               commit per state file on mount, which is not a cost to pay for
               every visit to Sessions. An x-if rather than a hidden class is
               what makes that true: a hidden pane still mounts. -->
          <div class="flex-1 min-w-0" :class="tab==='state' ? '' : 'hidden'">
            <template x-if="tab === 'state'">
              <div x-data="stateView()"></div>
            </template>
          </div>

          <!-- ── Rendered (Activity sub-tab) ───────────────────────────────
               Each page or app view with the merged changes that reached it,
               a list over a strip, and the stored walkthroughs as a second tab
               (lib/alpineComponents/looks.js). Mounted on the first visit and
               kept, as Compactions is, and fills the height, since list and
               strip each scroll inside themselves. -->
          <div class="flex-1 min-h-0 min-w-0 flex flex-col" :class="tab==='rendered' ? '' : 'hidden'">
            <template x-if="renderedSeen">
              <div x-data="looks()" class="flex-1 min-h-0 flex flex-col"></div>
            </template>
          </div>

          <!-- ── Inquiries (Activity sub-tab) ──────────────────────────────
               The inquiry records in inquiries/, a list beside or over
               the open record (lib/alpineComponents/inquiries.js). Mounted on
               the first visit and kept, as Compactions is; the pane fills the
               height, since the list and the record each scroll inside
               themselves. -->
          <div class="flex-1 min-h-0 min-w-0 flex flex-col" :class="tab==='inquiries' ? '' : 'hidden'">
            <template x-if="inquiriesSeen">
              <div x-data="inquiries()" class="flex-1 min-h-0 flex flex-col"></div>
            </template>
          </div>

          <!-- ── Tasks (Activity sub-tab) ─────────────────────────────────
               Every tracker task the estate declares, grouped by status
               (lib/alpineComponents/tasks.js). Mounted on the first visit and
               kept, so returning does not read every board again. -->
          <div class="flex-1 min-w-0" :class="tab==='tasks' ? '' : 'hidden'">
            <template x-if="tasksSeen">
              <div x-data="tasks()"></div>
            </template>
          </div>

          <!-- ── Research (Activity sub-tab) ───────────────────────────────
               The estate's research declarations, a list beside or over the
               open entry's record (lib/alpineComponents/research.js). Mounted
               on the first visit and kept, as Inquiries is, and filling the
               height for the same reason. -->
          <div class="flex-1 min-h-0 min-w-0 flex flex-col" :class="tab==='research' ? '' : 'hidden'">
            <template x-if="researchSeen">
              <div x-data="research()" class="flex-1 min-h-0 flex flex-col"></div>
            </template>
          </div>

          <!-- ── Token usage (Activity sub-tab) ─────────────────────────────
               Where token spending goes across the sessions: five readings
               of the session store's usage extracts
               (lib/alpineComponents/token-usage.js). Mounted on the first visit and
               kept, as Compactions is, so returning does not read the store
               again unless it has been a while; tokenUsageCfg (init) hands it the
               session titles this component already holds. -->
          <div class="flex-1 min-w-0" :class="tab==='token-usage' ? '' : 'hidden'">
            <template x-if="tokenUsageSeen">
              <div x-data="tokenUsage(tokenUsageCfg)"></div>
            </template>
          </div>

          <!-- ── Chats view (Activity sub-tab) ─────────────────────────────
               Its own component since 2026-12-14 (lib/alpineComponents/
               chats-view.js), which says what the pane reads and why. It is
               mounted on the first visit and kept, as the Lists view is. -->
          <div class="flex-1 min-w-0" :class="tab==='chats' ? '' : 'hidden'"
               x-effect="tab === 'chats' && (chatsSeen = true)">
            <template x-if="chatsSeen">
              <div x-data="chatsView()"></div>
            </template>
          </div>

          <!-- ── Writes ────────────────────────────────────────────────────
               The sixth pane, and the only one that reads the commit stream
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
          <div class="flex-1 min-w-0" data-pane="writes" :class="tab==='writes' ? '' : 'hidden'">
            <p x-show="!authed" class="text-base text-base-content/60">
              The commit stream comes from the private activity cache. Add a token on Repos to read it.
            </p>

            <div x-show="authed">
              <!-- The mix, as the filter: each kind's count rides on the chip
                   that narrows the stream to it, so the numbers ARE the control
                   (html-style rule 1) rather than a line of totals above it. -->
              <div class="flex flex-wrap items-center gap-1.5 mb-3" data-slot="frame:count-chips">
                <button @click="writeKind = ''"
                        class="px-2.5 py-1 rounded-md text-sm transition-colors"
                        :class="writeKind === '' ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                  All <span class="font-mono text-xs" x-text="queriedWriteRows.length"></span>
                </button>
                <template x-for="k in writeKindsWithCount" :key="k.key">
                  <button @click="writeKind = (writeKind === k.key ? '' : k.key)"
                          class="flex items-center gap-1 px-2.5 py-1 rounded-md text-sm transition-colors"
                          :class="writeKind === k.key
                            ? (k.state ? 'bg-primary/10 text-primary' : 'bg-base-200 text-base-content')
                            : (k.state ? 'text-primary/70 hover:text-primary' : 'text-base-content/60 hover:text-base-content')">
                    <i class="ph text-base" :class="k.icon"></i>
                    <span x-text="k.label"></span>
                    <span class="font-mono text-xs" x-text="k.count"></span>
                    <span x-show="!k.sure" class="text-xs opacity-60">?</span>
                  </button>
                </template>
                <div class="grow"></div>
                <!-- The window, stated rather than assumed. The cache keeps the
                     newest 30 commits per repo, so in a repo taking 200 a day
                     that is three hours and in a quiet one it is a month. A
                     share read without this is a share of an unknown span. -->
                <span class="text-xs font-mono text-base-content/50" x-text="writeWindow"></span>
              </div>

              <!-- Deeper: the cache's window is short where the app writes
                   most, which is exactly where this pane is worth reading. One
                   page of commits per repo, on request, merged into the same
                   list. Not automatic: ten calls is what the activity cache
                   exists to avoid paying on every visit. -->
              <div class="flex items-center gap-2 mb-3">
                <button @click="loadDeepWrites()" :disabled="writesDeepBusy"
                        class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm border border-base-300 hover:bg-base-200 transition-colors disabled:opacity-50">
                  <i class="ph text-base" :class="writesDeepBusy ? 'ph-circle-notch animate-spin' : 'ph-clock-counter-clockwise'"></i>
                  <span x-text="writesDeepBusy ? 'Reading…' : 'Read 100 per repo'"></span>
                </button>
                <span x-show="writesDeepErr" class="text-xs text-warning font-mono" x-text="writesDeepErr"></span>
              </div>

              <p x-show="!writeRows.length" class="text-base text-base-content/60">
                No commits cached yet. Refresh the activity cache on Branches.
              </p>
              <p x-show="writeRows.length && !writeList.length && activityQuery.trim()"
                 class="text-base text-base-content/60">
                <span x-show="!queriedWriteRows.length" x-text="'No cached commit matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
                <span x-show="queriedWriteRows.length">
                  <span x-text="queriedWriteRows.length + (queriedWriteRows.length === 1 ? ' commit matches' : ' commits match') + ' under another kind.'"></span>
                  <button type="button" class="link link-primary" @click="showQueryIn('writes')">Show all</button></span></p>

              <!-- The separator is a per-row border keyed on the loop index,
                   not divide-y + divide-base-200, which is how this shipped and
                   what drew BLACK hairlines. daisyUI ships no divide-* family
                   and Tailwind has no base-200 in its own palette, so the
                   colour utility compiled to nothing and was dropped silently;
                   Tailwind v4 then defaults border-color to currentColor, so
                   divide-y alone paints in the TEXT colour. The html-style
                   skill's references/mechanics.md states it at Key Conventions
                   7, and 8 says to take the position from the loop rather than
                   from an adjacency selector inside an x-for.

                   No backticks anywhere in this comment, deliberately: this
                   markup is a JS template literal, so one ends the string. -->
              <!-- data-pattern and data-part declare this a List and name its
                   parts (data/ui-units/codebook.md, "Declaring a pattern in
                   markup"); nothing at runtime reads them. -->
              <div data-pattern="list" data-part="list">
                <template x-for="(w, i) in writeList" :key="w.repo + w.sha">
                  <div class="flex items-baseline gap-2 py-1.5"
                       :class="i && 'border-t border-base-200'" data-part="item">
                    <i class="ph shrink-0 text-base translate-y-0.5" data-part="meta"
                       :class="[w.kind.icon, w.kind.state ? 'text-primary' : 'text-base-content/40']"></i>
                    <a :href="window.RepoAddress.github.commit(w.repo, w.sha)" target="_blank" rel="noopener"
                       class="font-mono text-xs text-base-content/50 hover:text-primary shrink-0" data-part="meta"
                       x-text="w.sha.slice(0, 7)"></a>
                    <span class="text-xs text-base-content/50 shrink-0 hidden sm:inline" data-part="meta" x-text="w.short"></span>
                    <span class="text-base min-w-0 break-words" data-part="title" x-text="w.msg"></span>
                    <div class="grow"></div>
                    <span class="text-xs font-mono text-base-content/40 shrink-0" data-part="meta" x-text="w.when"></span>
                  </div>
                </template>
              </div>
            </div>
          </div>

          </div>

          <!-- ── Lists view ────────────────────────────────────────────────
               Its own component since 2026-12-10 (lib/alpineComponents/
               lists-view.js), mounted on the first visit and kept, as the
               Inquiries and Tasks panes are. -->
          <div :class="tab==='lists' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'">
            <template x-if="listsSeen">
              <div x-data="listsView()" class="flex-1 min-h-0 flex flex-col"></div>
            </template>
          </div>

          <!-- ── The branch menu: GitHub destinations for one Open row ──────
               Mounted here at the template root rather than inside the row,
               so the panel is a sibling of the list instead of a child of a
               row that scrolls. Fixed, positioned from the trigger's rect
               (openBranchMenu over the shell's shared anchorMenu), and built
               to the repo menu's row spec: .wt-menu-row, flat, an out-arrow on
               anything that leaves the app. Opens on hover where the pointer
               can hover, like every other anchored menu here; entering the
               panel cancels the countdown leaving the trigger started. ──── -->
          <div x-show="branchMenuAt" x-cloak @click.outside="branchMenuAt = null" data-branch-menu
               @mouseenter="cancelBranchClose()" @mouseleave="hoverLeaveBranchMenu()"
               class="fixed z-[55] w-56 max-h-[60vh] overflow-y-auto rounded-lg border border-base-300 bg-base-100 shadow-lg"
               :style="branchMenuStyle">
            <div class="flex flex-col p-0.5">
              <template x-for="item in branchMenuItems" :key="item.key">
                <button @click="runBranchMenu(item.key)"
                        class="wt-menu-row w-full flex items-center gap-1.5 rounded px-1.5 text-left transition-colors hover:bg-base-200 active:bg-base-300">
                  <i class="ph shrink-0 text-sm text-base-content/50" :class="item.icon"></i>
                  <span class="min-w-0 flex-1 truncate" x-text="item.label"></span>
                  <i x-show="item.external" class="ph ph-arrow-square-out shrink-0 text-xs text-base-content/30"></i>
                </button>
              </template>
            </div>
          </div>

          <!-- ── The Gemini health panel-tip ───────────────────────────────
               Off the Gemini tab's badge: hover opens it where the pointer
               can hover, a click or tap pins it, and kits/panel-tip.js owns
               the way out (wireGeminiTip). -->
          <div x-ref="geminiTip" x-show="geminiTip" x-cloak data-gemini-tip role="dialog" aria-label="Gemini topic writes"
               @mouseenter="clearTimeout(_geminiTipT)" @mouseleave="leaveGeminiTip($event)"
               class="fixed z-[54] overflow-y-auto rounded-xl border border-base-300 bg-base-100 shadow-lg"
               :style="geminiTip ? 'left:' + geminiTip.x + 'px;top:' + geminiTip.y + 'px;width:' + geminiTip.w + 'px;max-height:' + geminiTip.mh + 'px' : 'left:-9999px;top:-9999px'">
            <template x-if="gemini.health">
              <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                <span class="text-base-content/60">Last topic write</span>
                <span class="tabular-nums" x-text="geminiWhen(gemini.health.last)"></span>
                <span class="text-base-content/60">Record commits since</span>
                <span class="tabular-nums" x-text="gemini.health.waiting"></span>
                <template x-if="gemini.health.waiting">
                  <span class="contents">
                    <span class="text-base-content/60">Oldest waiting</span>
                    <span class="tabular-nums" x-text="geminiWhen(gemini.health.waitingSince)"></span>
                  </span>
                </template>
                <span class="text-base-content/60">Daemon's last commit</span>
                <span class="min-w-0" x-text="gemini.health.alive ? geminiWhen(gemini.health.alive.at) + ' · ' + gemini.health.alive.what : 'none in the commits read'"></span>
                <template x-if="gemini.health.behind">
                  <span class="contents">
                    <span class="flex items-center gap-1.5 text-base-content/60"><span class="size-2 shrink-0 rounded-full bg-warning"></span>Behind</span>
                    <span x-text="gemini.health.stuck ? 'topic reader stuck: the daemon did other work' : 'daemon stopped or the Lenovo asleep'"></span>
                  </span>
                </template>
              </div>
            </template>
            <p x-show="!gemini.health" class="px-3 py-2.5 text-sm text-base-content/60" x-text="gemini.error || 'Reading the topic writes…'"></p>
          </div>

          <!-- ── The branch panel-tip: a session row's branch, whole ────────
               Opened off the one-line branch under a session (hover where the
               pointer can hover, a click or tap pins it) and drawn by
               branchRowBody, the Branches pane's own body, so nothing here
               is a second definition. kits/panel-tip.js owns the way out.
               One layer under the menus and the row card, because both open
               from controls inside it and must land on top. The x-for over a
               one-item list re-creates the x-data scope when the branch
               changes, since x-data evaluates once. -->
          <div x-ref="branchTip" x-show="branchTip" x-cloak data-branch-tip role="dialog"
               :aria-label="branchTip ? 'Branch ' + branchTip.row.repo + '/' + branchTip.row.name : 'Branch'"
               @mouseenter="clearTimeout(_branchTipT)" @mouseleave="leaveBranchTip($event)"
               class="fixed z-[54] overflow-y-auto rounded-xl border border-base-300 bg-base-100 shadow-lg"
               :style="branchTip ? 'left:' + branchTip.x + 'px;top:' + branchTip.y + 'px;width:' + branchTip.w
                                   + 'px;max-height:' + branchTip.mh + 'px' : 'left:-9999px;top:-9999px'">
            <div x-html="branchTipClose"></div>
            <template x-for="bt in (branchTip?.kind === 'tile' ? [branchTip] : [])" :key="bt.key">
              <div x-data="{ row: bt.row, siblings: bt.siblings }" class="px-3 py-2.5">
                ${branchRowBody({ nested: true, panel: true })}
                <!-- The one fact a branch gains from being nested: more than
                     one session claimed it, so it appears under each. -->
                <div x-show="(row.sessions || []).length > 1" class="mt-1.5">
                  <span class="font-mono text-sm text-warning" data-part="meta"
                        x-text="row.sessions.length + ' sessions worked this branch; it appears under each'"></span>
                </div>
              </div>
            </template>
            <!-- The GUIDE PEEK, off a line's state mark: the state, the PR,
                 the way through to the Guide pane, then the guide itself,
                 read on demand (loadBranchGuide). -->
            <template x-for="bt in (branchTip?.kind === 'guide' ? [branchTip] : [])" :key="bt.key">
              <div class="flex flex-col" data-guide-peek>
                <div class="flex items-center gap-2 px-3 pt-2.5 pb-2 border-b border-base-200">
                  <i class="ph-bold text-base shrink-0"
                     :class="branchLineMark(bt.row) ? branchLineMark(bt.row).icon + ' ' + branchLineMark(bt.row).cls : ''"></i>
                  <span class="shrink-0 text-sm font-medium" x-text="branchLineMark(bt.row)?.label || ''"></span>
                  <span class="min-w-0 truncate font-mono text-sm text-base-content/50"
                        x-text="repoShort(bt.row.repo) + (rowPR(bt.row) ? '#' + rowPR(bt.row).number : '')"></span>
                  <span class="grow"></span>
                  <button type="button" class="btn btn-ghost btn-sm shrink-0 gap-1 text-base"
                          @click.stop="openBranchGuide(bt.row, bt.siblings)">
                    Open guide <i class="ph ph-arrow-right"></i></button>
                </div>
                <div x-show="bt.guide.state === 'ready'" class="px-3 py-2.5"
                     :class="guidePeekClass()" x-html="bt.guide.html || ''"></div>
                <p x-show="bt.guide.state !== 'ready'" class="px-3 py-2.5 text-sm text-base-content/50"
                   x-text="bt.guide.state === 'failed' ? 'Could not read the pull request. A GitHub token may be needed.'
                         : bt.guide.state === 'none' ? 'This pull request has no guide.'
                         : 'Reading the pull request…'"></p>
              </div>
            </template>
          </div>

          <!-- ── The file card ────────────────────────────────────────────
               One of the row's two file pairs, opened. Three bands: what it is
               and how many lines, the SHAPE (extensions and top folders, from
               the crawl, so it paints with no call), and the LIST (from the
               compare, fetched on open and shared with the branch takeover
               through the same memo). Each filename opens on GitHub, and the
               footer opens the branch view's Files pane, which is the same
               material with diffs under it.

               Same geometry, hover timings and dismissal as the branch menu
               above, so the two anchored panels in this view behave alike; one
               z-index higher, since opening a card puts the menu away rather
               than the other way round. -->
          <!-- The width is STAMPED, not classed, and it is fit-content rather
               than fixed. Two things wrong with the class it replaces. A prose
               card held a short passage in a box always 35rem wide, so the
               panel was visibly wider than the thing in it; and the number
               lived twice, as a Tailwind arbitrary value here and as
               REPLY_CARD_W in the anchor that places the panel, which is the
               drift the shell's own MENU_W comment was written about after it
               had already happened once.
               Now rowCardStyle stamps both bounds off the one constant, so
               there is nothing to keep in step and nothing that depends on an
               arbitrary class being generated at runtime. -->
          <div x-show="rowCard" x-cloak x-ref="rowCardBox" @click.outside="rowCardOutside()"
               @mouseenter="cancelRowCardClose()" @mouseleave="hoverLeaveRowCard()"
               @scroll.passive="onRowCardScroll()"
               @wheel.passive="stopSettle()" @touchstart.passive="stopSettle()"
               @pointerdown="stopSettle()" @keydown="stopSettle()"
               class="fixed z-[56] w-fit overflow-y-auto
                      rounded-lg border border-base-300 bg-base-100 shadow-lg"
               :style="rowCardStyle">
            <template x-if="rowCard">
              <div class="flex flex-col">
                <!-- z-10 because the transcript below is a stack of positioned
                     turns: chat-render gives every message body a
                     position:relative host, so without a z-index the turns
                     paint over this bar in DOM order. Only visible once the
                     card was long enough to scroll, which it never was before.
                     (No backticks in this comment: it lives inside a template
                     literal, and a code span here is a syntax error.) -->
                <!-- TWO LINES NOW, one sticky block. data-card-head moves to
                     the wrapper because readRowCardHere measures it to find the
                     first line the reader can see, and that is the bottom of
                     the rail, not of the counts. -->
                <div data-card-head
                     class="border-b border-base-200 sticky top-0 z-10 bg-base-100">
                  <div class="flex items-baseline gap-2 px-3 pt-2.5 pb-2">
                  <span x-show="rowCard.kind === 'renders'" class="text-base select-none leading-none shrink-0 self-center">🥏</span>
                  <span x-show="rowCard.cls === 'topic' && rowCard.topicGlyph" class="text-base select-none leading-none shrink-0 self-center" x-text="rowCard.topicGlyph"></span>
                  <i x-show="rowCard.kind !== 'renders' && (rowCard.cls !== 'topic' || !rowCard.topicGlyph)" class="ph text-base self-center"
                     :class="['list', 'prose', 'headlines'].includes(rowCard.kind)
                             ? rowCard.icon + ' text-base-content/50'
                           : rowCard.cls === 'added' ? 'ph-file-plus text-success'
                           : rowCard.cls === 'missing' ? 'ph-warning-circle text-warning'
                           : rowCard.cls === 'ahead' ? 'ph-arrow-up text-success'
                           : rowCard.cls === 'behind' ? 'ph-arrow-down text-base-content/50'
                           : 'ph-files text-base-content/50'"></i>
                  <!-- The prose card counts too, now that it is a transcript
                       rather than one paragraph. It read "closing reply,
                       trimmed", which described the card when the card WAS the
                       closing reply; over a conversation that label named the
                       last turn and appeared to title the whole. The fidelity
                       claim stays where it belongs, on that turn's own header,
                       and this says what every other card here says: a number
                       and what was counted. -->
                  <!-- ── THE BIG NUMBER IS WHERE YOU ARE ────────────────────
                       On a card that scrolls it was the total, which does not
                       change and so did not need the loudest type on the bar;
                       the number that moves was set small and grey on the far
                       right, where it was too quiet to read as the answer to
                       "which one am I on". They swap. The total is still here,
                       one size down and right behind it, because a position
                       without its denominator is not a position.
                       Every other card keeps the count it always showed. -->
                  <span class="shrink-0 font-mono font-semibold tabular-nums"
                        x-text="rowCardHere ? rowCardHere.n : (rowCardSummary?.count ?? rowCard.count ?? '–')"></span>
                  <span x-show="rowCardHere" x-cloak
                        class="shrink-0 font-mono text-sm tabular-nums text-base-content/40 -ml-1"
                        x-text="'/' + (rowCardHere?.total ?? '')"></span>
                  <!-- shrink-0 on the counted half, all the way across: the
                       moving half below is a truncating span, and without a
                       floor here flexbox takes the width out of BOTH, so
                       "10 user turns" wrapped to two lines to make room for a
                       clause that was going to be clipped anyway. Only the
                       ask gives. -->
                  <span class="shrink-0 whitespace-nowrap text-sm text-base-content/70"
                        x-text="rowCard.kind === 'renders'
                                  ? (rowCard.count === 1 ? 'renderable page' : 'renderable pages')
                                : rowCard.kind === 'prose'
                                  ? (rowCard.unit || ['turn', 'turns'])[rowCardSummary?.count === 1 ? 0 : 1]
                                : rowCard.kind === 'list' || rowCard.kind === 'headlines' ? rowCard.label
                                  : rowCard.kind === 'commits'
                                  ? (rowCardSummary?.count === 1 ? 'commit' : 'commits')
                                  : rowCard.cls === 'added' ? 'new'
                                  : rowCard.cls === 'missing' ? 'missing' : 'changed'"></span>
                  <span x-show="rowCard.kind === 'commits'" class="text-sm text-base-content/40"
                        x-text="(rowCard.cls === 'ahead' ? 'ahead of ' : 'behind ') + rowCard.base"></span>
                  <span x-show="rowCard.kind === 'renders'" class="text-sm text-base-content/40">rendered via toss</span>
                  <!-- The topic card's name, given the width the bar has left.
                       Its tip says what it is and who wrote it (topicTip). -->
                  <span x-show="rowCard.topic" class="min-w-0 truncate font-medium text-sm text-base-content/90"
                        x-text="rowCard.topic"
                        :data-title-tip="rowCard.topicTip?.text" :data-title-tip-lead="rowCard.topicTip?.lead" :data-title-tip-lead-icon="rowCard.topicTip?.icon"></span>
                  <!-- The count's OTHER half, where a card has one. The turn
                       card is opened off a number that counts what the user
                       said, and the assistant's share of the same conversation
                       has no other route now that the two-row list is gone. It
                       is set at build time rather than derived here, because
                       what it counts is the session's whole record and not the
                       turns this card was handed. -->
                  <span x-show="rowCard.aside" class="shrink-0 whitespace-nowrap text-sm"
                        :class="rowCard.asideCls || 'text-base-content/40'"
                        x-text="rowCard.aside"
                        :data-title-tip="rowCard.asideTitle || ''"></span>
                  <span class="grow min-w-0"></span>
                  <!-- ── WHERE THE READER IS, on a card that scrolls ────────
                       The static half of this bar counts the whole session;
                       this half moves, and between them the header answers
                       "how much is there" and "where am I" in one line. Read
                       off the scroll rather than from a click, so it is right
                       whether the reader dragged, flicked or opened a turn.

                       THE ASK IS WIDE-ONLY, and that is a real limit rather
                       than a preference: at 560px there is room for a clause,
                       and on a phone the card is the viewport less a margin,
                       where the same clause would push the counts off the end.
                       min-w-0 with truncate, so it gives way first. -->
                  <span x-show="rowCardHere?.asked && rowCard.cls !== 'ask'" x-cloak
                        class="hidden sm:inline truncate max-w-[15rem] shrink text-[11px] text-base-content/40"
                        x-text="rowCardHere?.asked"
                        data-title-tip="the ask this stretch of the transcript answers"></span>
                  <!-- WHEN, in the reader's own zone and their own notation.
                       The row's string is a UTC clock and the card printed it
                       raw, so a turn said at eight in the morning read 15:02.
                       localClock does the conversion off the instant the record
                       carries, and names the date only where the session ran
                       across one. -->
                  <span x-show="rowCardHere?.clock" x-cloak
                        class="shrink-0 font-mono text-[11px] tabular-nums text-base-content/50"
                        x-text="rowCardHere?.clock"
                        data-title-tip="when the turn under this bar was said, in your time zone"></span>
                  <span x-show="rowCardSummary?.lines" class="font-mono text-xs text-base-content/40"
                        x-text="rowCardSummary?.lines"
                        data-title-tip="lines added and removed across these files"></span>
                  <button x-show="rowCard.kind === 'files' && rowCardList.length"
                          @click.stop="openCardFileDeck()"
                          class="shrink-0 p-0.5 -my-1 text-primary/70 hover:text-primary transition-colors cursor-pointer"
                          :data-title-tip="'Read ' + (rowCard.cls === 'added' ? 'new' : rowCard.cls === 'missing' ? 'missing' : 'changed') + ' files in swipe deck'">
                    <i class="ph ph-cards-three text-sm"></i>
                  </button>
                  </div>

                  <!-- ── THE SESSION'S OWN TIMELINE ────────────────────────
                       One tick an exchange, placed by WHEN it happened across
                       the session's span rather than evenly, so the rail draws
                       the shape of the conversation: a burst reads as a
                       cluster, an hour away as a gap, and the long tail of a
                       session that ran overnight reads as one.

                       The vocabulary is the State view's pulse rail, down to
                       the rule sitting at the vertical middle with the ticks
                       straddling it and the resolved mark drawn full strength.
                       Same problem, so the same answer: a dense row of marks
                       needs one of them saying which is being described.

                       A CUT FRONT DRAWS ITSELF. The span is the session's, so
                       the opening ask sits at 0 and the kept turns start
                       wherever they start; the empty stretch between them is
                       the middle the card does not hold, which the note above
                       the first turn states in words.

                       AND IT IS A CONTROL. Tapping the rail scrolls to the
                       nearest exchange, which is the one gesture that crosses
                       sixty turns; that is why the whole strip carries the
                       pointer and the padding, rather than each 1px tick. -->
                  <div x-show="rowCard.kind === 'prose' && (rowCard.ticks || []).length > 1" x-cloak
                       class="flex items-center gap-1.5 px-3 pb-1.5 -mt-1">
                    <span class="shrink-0 font-mono text-[9px] tabular-nums text-base-content/30"
                          x-text="spanLabel('a')"></span>
                    <!-- touch-none, or the drag belongs to the scroller behind
                         it and the rail gets one frame before the page takes
                         over. h-4 rather than the rail's own 12px, so the strip
                         a finger has to find is the row and not the hairline. -->
                    <div class="relative h-4 flex-1 cursor-pointer touch-none"
                         @pointerdown="railDown($event)" @pointermove="railMove($event)"
                         @pointerup="railUp($event)" @pointercancel="railUp($event)"
                         data-title-tip="the session, start to end. Tap or drag to move through it.">
                      <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20"></div>
                      <template x-for="(t, i) in (rowCard.ticks || [])" :key="i">
                        <div class="absolute top-1/2 -translate-y-1/2 w-px h-2 bg-base-content/30"
                             :style="'left:' + t.pct + '%'"></div>
                      </template>
                      <!-- Full strength, wider and taller than a tick, so a
                           cluster still says which mark the header is naming. -->
                      <div x-show="rowCardHere" class="absolute top-1/2 w-[3px] h-3 -translate-y-1/2 -translate-x-px rounded-full bg-primary"
                           :style="'left:' + (rowCardHere?.pct || 0) + '%'"></div>
                    </div>
                    <span class="shrink-0 font-mono text-[9px] tabular-nums text-base-content/30"
                          x-text="spanLabel('b')"></span>
                  </div>
                </div>

                <!-- ── The prose body ────────────────────────────────────
                     The session's opening ask, then what it concluded. The row
                     shows the first and truncates it; this shows both whole,
                     which is the pairing the row was making with a title
                     attribute and could not render: a native tooltip has no
                     type, no scroll, and no way onto a phone.

                     The ask is quiet and the reply is not, because the reply is
                     what the reader opened this for; the ask is context for it
                     and is already on the row above. whitespace-pre-line so a
                     reply written in paragraphs arrives as paragraphs, which is
                     most of what makes this readable rather than a wall. -->
                <template x-if="rowCard.kind === 'prose'">
                  <!-- ── The transcript ─────────────────────────────────────
                       Built by chatRender.message, which is the function the
                       swipe deck renders every turn with. Not a lookalike: the
                       same role chrome (icon, mono label, clock), the same
                       coloured left edge per role, the same markdown with
                       fenced blocks promoted to artifacts, and a user turn in
                       monospace because that is how it was typed.

                       This replaced a hand-built body that approximated the
                       deck and got it awkwardly wrong: a truncated ask on a
                       rule, prose through the guide renderer, and no times at
                       all. The lesson is the one the estate keeps relearning:
                       when a reading surface already exists, mount IT.

                       Imperative rather than templated, because the renderer
                       returns elements. x-effect re-runs it whenever the card
                       changes, which is what an Alpine binding would have done
                       for markup. -->
                  <div class="px-3 py-2.5">
                    <div x-ref="replyBody" class="flex flex-col"
                         x-effect="rowCard.kind === 'prose' && mountReplyCard(rowCard)"></div>
                    <!-- The empty case, and the two prose cards are empty for
                         different reasons, so the card carries its own line
                         and this keeps the reply card's as the default. -->
                    <p x-show="rowCard.pending" class="text-[10px] text-base-content/40 leading-snug mt-2"
                       x-text="rowCard.pendingNote || ('Nothing said on this row yet. The reply arrived with row '
                         + 'version 5 and the turns above it with 6; one crawl pass reads 120 records, so a '
                         + 'store this size heals over two. Press Refresh on this pane again.')"></p>
                  </div>
                </template>

                <!-- ── The list body ──────────────────────────
                     Label and count, biggest first, exactly as the record
                     stored them. No fetch and no loading state: what a title
                     was hiding was never remote, only small. -->
                <template x-if="rowCard.kind === 'list'">
                  <div class="flex flex-col py-1">
                    <template x-for="(r, i) in rowCard.rows" :key="i">
                      <div class="flex items-baseline gap-2 px-3 py-1">
                        <span class="min-w-0 flex-1 truncate text-xs text-base-content/80"
                              :class="r.mono ? 'font-mono' : ''" x-text="r.label" :data-title-tip="r.label"></span>
                        <span class="shrink-0 font-mono tabular-nums text-xs text-base-content/50"
                              x-text="r.n.toLocaleString()"></span>
                      </div>
                    </template>
                    <p x-show="rowCard.note" class="px-3 pt-1.5 pb-1 text-[10px] text-base-content/40"
                       x-text="rowCard.note"></p>
                  </div>
                </template>

                <!-- ── The headlines body: a topic's card ──────────────────
                     Gemini's headline for each turn in the topic, numbered by
                     turn as the session page's Gemini panel numbers them. ONE
                     LINE A TURN, truncating rather than wrapping, at 13px
                     with tight rows: the owner asked for a compact list
                     (2026-10-28), and the width (REPLY_CARD_W) is what keeps
                     the truncation rare. No title-tip on a cut row; the full
                     summaries are one tap away, on the route below. A return
                     to the topic after other work opens with a rule. Below
                     them, how the topic ended and that route: the session at
                     this topic, where the summaries sit beside the turns. -->
                <template x-if="rowCard.kind === 'headlines'">
                  <div class="flex flex-col">
                    <div x-show="rowCard.loading" class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                      <span class="loading loading-spinner loading-xs"></span>reading Gemini's headlines…</div>
                    <ol x-show="(rowCard.rows || []).length" class="flex flex-col py-1.5">
                      <template x-for="t in (rowCard.rows || [])" :key="t.n">
                        <li class="flex items-baseline gap-2 px-3 py-0.5 text-[13px] leading-5"
                            :class="t.gap && 'border-t border-base-200 mt-1 pt-1'">
                          <span class="w-5 shrink-0 text-right font-mono text-xs tabular-nums text-base-content/40" x-text="t.n"></span>
                          <span class="min-w-0 flex-1 truncate"
                                :class="t.text ? 'text-base-content/85' : 'italic text-base-content/50'"
                                x-text="t.text || 'not summarized'"></span>
                        </li>
                      </template>
                    </ol>
                    <p x-show="rowCard.note" class="px-3 py-2 text-xs text-base-content/50" x-text="rowCard.note"></p>
                    <div class="flex flex-col gap-1 px-3 py-2 border-t border-base-200 text-xs">
                      <p x-show="rowCard.state" class="line-clamp-2 leading-snug text-base-content/70" x-text="rowCard.state"></p>
                      <div class="flex items-baseline gap-2">
                        <span class="min-w-0 flex-1 truncate text-base-content/50" x-text="rowCard.meta"></span>
                        <button type="button" @click.stop="openCardTopic()"
                                class="shrink-0 link link-hover text-primary">Open at this topic</button>
                      </div>
                    </div>
                  </div>
                </template>

                <!-- ── The commits body ────────────────────────────────────
                     A list, not a diff: sha, subject, when, who. Every entry
                     opens its commit on GitHub.

                     Neither side costs a call. The branch's own commits are the
                     compare's, which the file cards already fetch; the default
                     branch's are the newest the crawl stores per repo, which it
                     has always fetched for its own moved-or-not gate and never
                     read for anything else. That is the whole reason both arrows
                     could become cards at once rather than one now and one when
                     someone paid for it. -->
                <template x-if="rowCard.kind === 'commits'">
                  <div class="flex flex-col py-1">
                    <div x-show="rowCardMine?.loading && rowCard.cls === 'ahead'"
                         class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                      <span class="loading loading-spinner loading-xs"></span>reading the compare…</div>
                    <div x-show="rowCardCommits === null" class="px-3 py-2 text-xs text-warning">
                      This branch forked before the
                      <span x-text="mainCommits(rowCard.repo).length"></span> newest commits the crawl keeps,
                      so the list is not here. The count is right.
                    </div>
                    <template x-for="c in (rowCardCommits || [])" :key="c.sha">
                      <a :href="commitUrl(rowCard.repo, c.sha)" target="_blank" rel="noopener"
                         class="flex flex-col gap-0.5 px-3 py-1 hover:bg-base-200 transition-colors">
                        <span class="flex items-baseline gap-2">
                          <span class="min-w-0 flex-1 truncate text-xs text-base-content/80"
                                x-text="c.msg" :data-title-tip="c.msg"></span>
                          <span class="shrink-0 font-mono text-[10px] text-base-content/30"
                                x-text="c.sha.slice(0, 7)"></span>
                        </span>
                        <span class="flex items-baseline gap-2 text-[10px] text-base-content/40">
                          <span x-text="agoShort(c.date)"></span>
                          <span x-show="c.author" class="truncate" x-text="c.author"></span>
                        </span>
                      </a>
                    </template>
                    <p x-show="rowCardCommitGap" class="px-3 py-1 text-[10px] text-base-content/40">
                      <span x-text="rowCardCommitGap"></span> more, past what the crawl keeps.
                    </p>
                  </div>
                </template>

                <!-- What the missing class means, said once where it is read. The other
                     two name themselves; this one is a verdict, and a card
                     listing files under a bare word nobody defined is the
                     tooltip problem again in a nicer box. -->
                <p x-show="rowCard.kind === 'files' && rowCard.cls === 'missing'"
                   class="px-3 py-2 border-b border-base-200 text-xs text-base-content/60">
                  On this branch and not on <span class="font-mono" x-text="rowCard.base"></span>,
                  at this path or as these bytes. Deleting the branch loses them.
                </p>

                <!-- The shape, and the one band that needs no network. Absent
                     rather than empty on a cache written before the digest
                     existed, since a row of nothing reads as a failure. -->
                <div x-show="rowCard.kind === 'files' && (rowCardShape.exts.length || rowCardShape.dirs.length)"
                     class="px-3 py-2 flex flex-col gap-1.5 border-b border-base-200 text-xs">
                  <div class="flex flex-wrap gap-x-3 gap-y-1">
                    <template x-for="pair in rowCardShape.exts" :key="'e' + pair[0]">
                      <span class="flex items-baseline gap-1">
                        <span class="font-mono text-base-content/70" x-text="pair[0]"></span>
                        <span class="font-mono tabular-nums text-base-content/30" x-text="pair[1]"></span></span>
                    </template>
                  </div>
                  <div class="flex flex-wrap gap-x-3 gap-y-1">
                    <template x-for="pair in rowCardShape.dirs" :key="'d' + pair[0]">
                      <span class="flex items-center gap-1">
                        <i class="ph ph-folder-simple text-sm text-base-content/20"></i>
                        <span class="text-base-content/70" x-text="pair[0]"></span>
                        <span class="font-mono tabular-nums text-base-content/30" x-text="pair[1]"></span></span>
                    </template>
                  </div>
                </div>

                <div x-show="rowCard.kind === 'files'" class="flex flex-col py-1">
                  <div x-show="rowCardMine?.loading"
                       class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                    <span class="loading loading-spinner loading-xs"></span>reading the diff…</div>
                  <div x-show="rowCardMine && !rowCardMine.loading && rowCardMine.noBase"
                       class="px-3 py-2 text-xs text-warning">
                    No merge base with <span class="font-mono" x-text="rowCard.base"></span>,
                    so there is no diff to list here.</div>
                  <div x-show="rowCardMine?.error" class="px-3 py-2 text-xs text-warning"
                       x-text="rowCardMine?.error"></div>
                  <!-- A row OPENS, rather than only linking out. The compare
                       embeds the unified diff beside the file list, so the card
                       is already holding every patch it can show and expanding
                       one asks nobody for anything. That is the whole reason
                       this can encroach on the branch detail at all: the detail
                       fetches per file, and this fetched them all at once
                       without meaning to.

                       The GitHub link keeps its own small target at the row's
                       end, so opening a diff in place did not cost the route
                       out to the file. -->
                  <template x-for="f in rowCardList" :key="f.path">
                    <div class="flex flex-col">
                      <div class="flex items-baseline gap-2 px-3 py-1 hover:bg-base-200 transition-colors"
                           :class="rowCardOpen === f.path && 'bg-base-200'">
                        <button @click="toggleRowCardPatch(f.path)" :disabled="!f.patch"
                                :data-title-tip="f.patch ? f.path + (f.prev ? ' (was ' + f.prev + ')' : '')
                                                : f.path + ' (no diff in this response)'"
                                class="min-w-0 flex-1 flex items-baseline gap-1 text-left truncate text-xs
                                       disabled:cursor-default">
                          <i class="ph text-xs shrink-0 self-center text-base-content/30"
                             :class="!f.patch ? 'ph-dot' : rowCardOpen === f.path ? 'ph-caret-down' : 'ph-caret-right'"></i>
                          <span class="min-w-0 truncate">
                            <span class="font-mono text-base-content/40" x-text="rowCardDir(f.path)"></span><span
                              class="font-mono text-base-content/80" x-text="rowCardName(f.path)"></span></span>
                        </button>
                        <span x-show="f.additions" class="shrink-0 font-mono text-[11px] tabular-nums text-success"
                              x-text="'+' + f.additions"></span>
                        <span x-show="f.deletions" class="shrink-0 font-mono text-[11px] tabular-nums text-error"
                              x-text="'-' + f.deletions"></span>
                        <a :href="fileBlobUrl(rowCard.repo, rowCard.name, f.path)" target="_blank" rel="noopener"
                           :data-title-tip="'Open ' + f.path + ' on GitHub'"
                           class="shrink-0 self-center text-base-content/20 hover:text-primary transition-colors">
                          <i class="ph ph-arrow-square-out text-xs"></i></a>
                      </div>
                      <template x-if="rowCardOpen === f.path && f.patch">
                        <div class="border-y border-base-200 bg-base-200/40">
                          <pre class="text-[10px] leading-[1.35] font-mono m-0 px-2 py-1 overflow-x-auto
                                      whitespace-pre"><template x-for="(l, i) in patchLines(f.patch)" :key="i"><span
                            class="block px-1 rounded-sm" :class="l.cls" x-text="l.t"></span></template></pre>
                          <p x-show="patchOverflow(f.patch)" class="px-3 py-1 text-[10px] text-base-content/40">
                            <span x-text="patchOverflow(f.patch)"></span> more lines, not shown. Open the file on GitHub for the rest.
                          </p>
                        </div>
                      </template>
                    </div>
                  </template>
                </div>

                <!-- ── The renderable pages ──────────────────────────────── -->
                <div x-show="rowCard.kind === 'renders'" class="flex flex-col py-1">
                  <template x-for="p in (rowCard.pages || [])" :key="p.addr">
                    <a :href="p.url" target="_blank" rel="noopener"
                       :data-title-tip="p.title"
                       class="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-base-200 transition-colors group">
                      <span class="min-w-0 truncate text-xs font-mono">
                        <span x-show="!p.view && rowCardDir(p.path)" class="text-base-content/40" x-text="rowCardDir(p.path)"></span>
                        <span class="text-base-content/80 group-hover:text-primary font-medium" x-text="p.view || rowCardName(p.path) || p.label"></span>
                        <span x-show="p.view" class="text-[11px] text-base-content/40" x-text="' in ' + rowCardName(p.path)"></span>
                      </span>
                      <i class="ph ph-arrow-square-out text-xs text-base-content/30 group-hover:text-primary shrink-0"></i>
                    </a>
                  </template>
                </div>

                <button x-show="rowCard.kind === 'renders'" @click="openFileCardBranch()"
                        class="flex items-center gap-1.5 px-3 py-2 border-t border-base-200 text-xs
                               text-base-content/60 hover:bg-base-200 hover:text-primary transition-colors sticky bottom-0 bg-base-100">
                  <i class="ph ph-cards-three text-sm"></i>Open the branch detail
                </button>

                <div x-show="rowCard.kind === 'files'"
                     class="flex items-center justify-between border-t border-base-200 px-3 py-2 text-xs sticky bottom-0 bg-base-100">
                  <button @click="openCardFileDeck()"
                          class="flex items-center gap-1.5 text-primary hover:underline underline-offset-2 transition-colors cursor-pointer">
                    <i class="ph ph-cards-three text-sm"></i>
                    <span x-text="'Read ' + (rowCard.cls === 'added' ? 'new' : rowCard.cls === 'missing' ? 'missing' : 'changed') + ' files in deck'"></span>
                  </button>
                  <button @click="openFileCardBranch()"
                          :data-title-tip="'Open full branch detail for ' + rowCard.name"
                          class="flex items-center gap-1 text-base-content/40 hover:text-base-content/80 transition-colors cursor-pointer">
                    <span>branch detail</span>
                    <i class="ph ph-arrow-square-out text-xs"></i>
                  </button>
                </div>
                <a x-show="rowCard.kind === 'commits'" target="_blank" rel="noopener"
                   :href="branchCommitsUrl(rowCard.repo, rowCard.cls === 'ahead' ? rowCard.name : rowCard.base)"
                   class="flex items-center gap-1.5 px-3 py-2 border-t border-base-200 text-xs
                          text-base-content/60 hover:bg-base-200 hover:text-primary transition-colors sticky bottom-0 bg-base-100">
                  <i class="ph ph-git-commit text-sm shrink-0"></i><span class="shrink-0">All commits on</span>
                  <span class="min-w-0 truncate font-mono"
                        x-text="rowCard.cls === 'ahead' ? rowCard.name : rowCard.base"></span>
                  <i class="ph ph-arrow-square-out text-xs opacity-40 shrink-0"></i>
                </a>
              </div>
            </template>
          </div>

          <!-- The branch detail is no longer markup. Tapping a branch name
               opens a swipe-deck (kits/swipe-deck.js) whose slides each mount
               the branchBrief component directly, so the reader gets the
               platform's own snap gesture: compositor-threaded, with momentum,
               interruptible mid-fling, and with the neighbouring branches
               really there under the finger rather than a single surface
               translated over a blank panel.

               What that replaced, and why the subtraction is the argument:
               about 540 lines here (a bespoke overlay, a hand-rolled
               touchstart/move/end drag, a two-phase commit animation, an
               instant facts card, a frame reference, a postMessage channel)
               plus 165 in branch-brief.js that existed only to talk across an
               iframe. The iframe was the whole reason for all of it, and it
               was never needed: this shell's own bundle already registers
               branchBrief and fileReview, and every kit the branch view wants
               loads into it with zero network requests, so the frame was a
               second copy of a library already running.

               The file deck now drills from this one (branch-brief.js,
               openFileDeck), which is the same mechanism one level down: same
               chrome, same gesture, different content, and Back returns here.
               See openBranchDetail below. -->
        </div>`,

      loading: true,
      authed: false,
      entries: [],     // [{repo, icon, note, group, order, meta, err, hasLanding, child}]
      adoptRows: {},   // repo -> the portable-align row, read from the config cache
      // The bench: one working set, one stager, in one fixed place at the top
      // of the view. There is no open/closed state left to track, because the
      // bench is always there, and no local copy of which surface it holds:
      // that is store.stageOrigin, which the stager saves through. A second
      // copy here would be a second truth, and the two drifted apart on every
      // path that touched one without the other (clearing was the live case).
      // Activity: read from the private registry's derived cache
      // (state/activity.json, lib/kits/repo-activity-cache.js), the same read that
      // gives the Repos cards their freshness rollups and the Open view its
      // cross-repo branch list. One file read, no per-repo fanout.
      activity: {},           // { "owner/repo": <cache entry> }
      activityGeneratedAt: '',
      activityLoading: false,
      stagingBranch: '',      // "repo branch" key being staged (a compare is in flight)

      // Sessions: the registry's derived sessions cache (state/sessions.json,
      // lib/kits/repo-sessions-cache.js), one file read like the activity cache. The
      // rows are summaries; opening one fetches that session's full record from
      // the store on demand, since a record runs to half a megabyte and 40 of
      // them do not belong in a view.
      sessionRows_: [],
      // Off by default: see shownSessionRows.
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
          labels: () => (self.sessionRows_ || []).length + ':' + (self.sessionTopicsDoc ? 1 : 0),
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
        const self = this, seen = new WeakMap();
        let n = 0;
        // A number per rows array, so a crawl that replaces the rows with as
        // many again still changes the key.
        const rev = (a) => { if (!a) return 0; if (!seen.has(a)) seen.set(a, ++n); return seen.get(a); };
        return {
          rows: () => self.sessionLaunched ? self.allSessionRows.filter(r => self.passesLaunched(r)) : self.allSessionRows,
          key: () => [rev(self.sessionRows_), Object.keys(self.markSvgs).length, (self.entries || []).length,
                      (window.__app?.estateRepos || []).length, self.sessionLaunched].join(':'),
          mark: (repo, o) => self.repoMarkHtml(repo, o),
          item: () => window.__app?.sessionReposItem || '',
          setItem: (id, o) => window.__app?.setSessionReposItem?.(id, o),
        };
      },
      sessionsGeneratedAt: '',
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
      sessionAttention: [],
      showAttention: false,
      // The Topics tab's selection: an area or a draft Budget DRS sub-area,
      // a kind, the list on the right, and how much of that list shows.
      topicWebArea: '', topicWebKind: '', topicWebMode: 'topics', topicWebShown: 40,
      sessionScope: 'day',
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
      sessionTopicsDoc: null,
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
      // ── The two long lists, drawn a page at a time ──────────────────────
      // How many session nodes and branch rows are drawn. Every narrowing
      // resets them (see the watcher in init), so a new question starts at the
      // top of its answer. Only what is DRAWN is paged: every count, chip,
      // rail and swipe deck still reads the whole list. Unpaged, All drew all
      // 889 sessions, about 98,000 elements, and froze the page.
      LIST_PAGE: 60,
      sessionShowN: 60,
      branchShowN: 60,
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
      OPEN_TILE: ' border-2 -m-px shadow-md',
      SHUT_TILE: ' border',
      branchIsOpen(row){
        const d = this.detailRow;
        return !!d && !!row && d.repo === row.repo && d.name === row.name;
      },
      sessionIsOpen(n){
        const d = this.sessionDeckRow;
        return !!d && !!n?.row && n.row.id === d.id;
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
      // The list follows the deck: a step to a row past the list's page grows
      // the page to hold it, and the marked row scrolls into view. Only while
      // docked, so a list behind a full-pane deck is not scrolled unseen.
      followOpenRow(kind){
        if (document.documentElement.dataset.deckPane !== 'dock') return;
        if (kind === 'branch' && this.detailRow){
          const k = this.detailRow.repo + '/' + this.detailRow.name;
          const i = this.openRows.findIndex(r => r.repo + '/' + r.name === k);
          if (i >= this.branchShowN) this.branchShowN = i + 1;
        }
        if (kind === 'session' && this.sessionDeckRow){
          const id = this.sessionDeckRow.id;
          const n = this.sessionNodes.find(n => n.row?.id === id);
          if (n) this.revealSessionNode(n.key);
        }
        // The DOCUMENT, not $root: a row opened from inside a nested x-data
        // (a session's branch tile) runs this with that tile as its root, and
        // the marked row is outside it. One list is on screen at a time.
        this.$nextTick(() => {
          const el = [...document.querySelectorAll('[data-part="item"][aria-current="true"]')]
            .find(e => e.offsetParent);
          el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        });
      },
      get sessionNodesShown(){ return this.sessionNodes.slice(0, this.sessionShowN); },
      get openRowsShown(){ return this.openRows.slice(0, this.branchShowN); },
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
        return { sessions: 'Sessions by ask, branch or file', branches: 'Branches by name, commit or PR',
                 writes: 'Commits by message, repo or SHA', chats: 'Chats by title, summary or tag' }[this.tab]
          || 'Search activity';
      },
      // The find pill's count names the open pane's rows, and its Also row
      // the other panes' matches for the same query: a word typed on
      // Sessions may be a branch name, and the bar says where else it
      // landed and opens that pane in a tap. The counts are activityCounts',
      // at every scope, as the pills carry them.
      get activityNoun(){
        return { sessions: 'session', branches: 'branch|branches', writes: 'commit', chats: 'chat' }[this.tab] || '';
      },
      get activityAlso(){
        const c = this.activityCounts;
        if (!c) return '[]';
        const panes = [['sessions', 'session'], ['branches', 'branch|branches'], ['writes', 'commit'], ['chats', 'chat']];
        return JSON.stringify(panes.filter(([k]) => k !== this.tab)
          .map(([k, noun]) => ({ n: c[k], noun, go: 'showQueryIn', arg: k })));
      },
      get activityCounts(){
        if (!this.activityQuery.trim()) return null;
        return {
          sessions: this.sessionTree.nodes.filter(n => this.nodeMatchesQuery(n)).length,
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
        // what the rows are built from, for the About tab's Data section and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.__shell?.declareView?.('sessions', { model: /* view-model */ {
          default: 'list',
          tabs: [
            { tab: 'list', label: 'Cards',
              row: 'One Claude Code or captured session, with the branches it worked on nested beneath it; a session known only from a branch\'s commit trailer is a row too.',
              key: 'the session record id (day and short id name its file); the claude.ai session URL for a session with no record',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'session URL in the branch\'s commit trailer, else short repository name and branch name', note: 'the nested branches with their pull requests; it also supplies the rows that have no session record and the Unattributed branches list' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: Gemini title, topics, summary, agenda and topic status' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'claude.ai session id for standing sessions; repository name for marks and the hidden list', note: 'which sessions are standing and under which program, each repository\'s mark, and the repositories hidden from the estate' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'the session record\'s file path', note: 'open tending findings that name the record' },
                { source: 'mehrlander/web-tools-private:sessions/usage/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'session day and record id', note: 'standing sessions only: context size now and compactions' },
                { source: 'mehrlander/web-tools-private:sessions/workthreads/current.json', kind: 'file', role: 'joined', on: 'short session id, by a shared prefix of at least eight characters', note: 'read at the background branch, standing sessions only: the workthreads each took part in' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools-private:{icon file named in the program declaration}', kind: 'file', role: 'joined', on: 'program name', note: 'a standing program session\'s icon' },
                { source: 'GET /repos/mehrlander/web-tools/contents/skills/default?ref={commit}', kind: 'endpoint', role: 'joined', on: 'the web-tools commit the session loaded its default skills at', cache: 'localStorage:wt:defaultFilesAt:3', note: 'the mark saying those files have changed on main since; sessions active in the last week' },
                { source: 'GET /repos/mehrlander/web-tools/contents/skills/documentation/SKILL.md?ref={commit}', kind: 'endpoint', role: 'joined', on: 'the web-tools commit the session loaded its default skills at', cache: 'localStorage:wt:defaultFilesAt:3', note: 'one more file for the same mark' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion: which sessions match, plus id-and-date rows for matches the sessions file has dropped' },
                { source: 'mehrlander/web-tools-private:state/search-reach.json', kind: 'file', role: 'also', note: 'which months a discussion search reads' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'read live only when state/configs.json names no estate member' },
                { source: 'mehrlander/web-tools:docs/assistant-branches.csv', kind: 'file', role: 'also', note: 'names the assistant that wrote a branch, shown in the branch popup and used by the Branches view, on no session row' },
                { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'also', note: 'the views a hub branch changes, a chip in the branch popup' },
                { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'also', note: 'read with app-routes.csv for the same chip' },
                { source: 'GET /repos/mehrlander/web-tools/pulls?state=open', kind: 'endpoint', role: 'also', note: 'the open pull requests that chip is matched against' },
                { source: 'GET /repos/mehrlander/web-tools/pulls/{number}/files', kind: 'endpoint', role: 'also', cache: 'localStorage:wt:prFiles:mehrlander/web-tools', note: 'each open pull request\'s files, for the same chip' },
                { source: 'mehrlander/web-tools-private:sessions/tools/topic-areas.csv', kind: 'file', role: 'also', note: 'named in a tip as where the topic areas are listed; not read' },
                { source: 'mehrlander/web-tools-private:state/files.json', kind: 'file', role: 'also', note: 'named by the shared search kit for file-name search; no session row uses it' },
                { source: 'mehrlander/web-tools:docs/house-policies.md', kind: 'file', role: 'also', note: 'named by the shared search kit for the finder\'s Policies section; no session row uses it' },
                { source: 'mehrlander/web-tools-private:state/session-menu.json', kind: 'file', role: 'also', note: 'written by the sessions crawl for the phone; not read for a row' },
                { source: 'mehrlander/web-tools-private:state/reply-prints.json', kind: 'file', role: 'also', note: 'written by the sessions crawl for the phone; not read for a row' },
                { source: 'mehrlander/web-tools-private:sessions/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'also', note: 'the full record, read when a session is opened or a prose card is shown' },
                { source: 'mehrlander/web-tools-private:sessions/topics/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'also', note: 'read at the background branch when a topic\'s hover card opens or a session is opened' },
                { source: 'localStorage:web-tools:sessions-layout', kind: 'browser', role: 'also', note: 'the Cards or Table layout last chosen' },
              ],
            },
            { tab: 'table', label: 'Table',
              row: 'One session, the same filtered set the cards draw less the standing sessions, which only the cards show; at the Pairs grain, one session and repository.',
              key: 'the session record id, or the claude.ai session URL with no record; at the Pairs grain, record id, repository and branch',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'session URL in the branch\'s commit trailer, else short repository name and branch name', note: 'the branch count, each branch\'s landed state and each repository mark\'s pull request state; it also supplies the rows with no session record' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: the title where the record has none, and the topic filter' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name; claude.ai session id for standing sessions', note: 'repository marks and the hidden list, and which standing sessions to leave out' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion: which sessions match, plus id-and-date rows for matches the sessions file has dropped' },
                { source: 'mehrlander/web-tools-private:state/search-reach.json', kind: 'file', role: 'also', note: 'which months a discussion search reads' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'read live only when state/configs.json names no estate member' },
                { source: 'mehrlander/web-tools:docs/assistant-branches.csv', kind: 'file', role: 'also', note: 'names the assistant that wrote a branch, shown in the branch popup and used by the Branches view, on no session row' },
                { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'also', note: 'the views a hub branch changes, a chip in the branch popup' },
                { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'also', note: 'read with app-routes.csv for the same chip' },
                { source: 'GET /repos/mehrlander/web-tools/pulls?state=open', kind: 'endpoint', role: 'also', note: 'the open pull requests that chip is matched against' },
                { source: 'GET /repos/mehrlander/web-tools/pulls/{number}/files', kind: 'endpoint', role: 'also', cache: 'localStorage:wt:prFiles:mehrlander/web-tools', note: 'each open pull request\'s files, for the same chip' },
                { source: 'localStorage:web-tools:sessions-layout', kind: 'browser', role: 'also', note: 'the Cards or Table layout last chosen' },
              ],
            },
            { tab: 'repos', label: 'Repos',
              row: 'One repository that recorded sessions worked in, with its session count; the first row is all repositories together.',
              key: 'the repository name without its owner; * for all repositories',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'grouped by the repositories each session row names' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark each repository declares' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'also', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'joined to the session rows, but this grouping uses only their repositories and day' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'read live only when state/configs.json names no estate member' },
                { source: 'localStorage:session-repos-list', kind: 'browser', role: 'also', note: 'the list width; :h is added for the height when stacked' },
              ],
            },
            { tab: 'counts', label: 'Counts',
              row: 'One bar of a count: how many sessions worked on that many branches, how many branches had that many sessions, or how many sessions closed in that state.',
              key: 'the histogram and its bin: a branch count, a session count or a closing state',
              sources: [
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'branches per session and closing states' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'sessions per branch, a separate histogram' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'the hidden repositories, whose sessions the closing-state bars leave out' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'also', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'joined to the session rows, but no count here uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'read live only when state/configs.json names no estate member' },
              ],
            },
            { tab: 'gemini', label: 'Gemini',
              row: 'One session\'s newest Gemini topic summary, the latest 20. Ordered By area (&order=area) a row is one topic area; By topic (&order=topic) it is one topic of one session.',
              key: 'the short session id; the area name By area; the session record id and topic By topic',
              sources: [
                { source: 'GET /repos/mehrlander/web-tools-private/commits?sha=background&path=sessions/topics', kind: 'endpoint', role: 'base', note: 'Latest: the newest summaries, named in the commit subjects' },
                { source: 'GET /repos/mehrlander/web-tools-private/commits/{sha}', kind: 'endpoint', role: 'base', note: 'Latest: the summaries a commit subject leaves out as "+N more", for up to three such commits' },
                { source: 'mehrlander/web-tools-private:sessions/topics/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'the file name in the commit', note: 'Latest, read at the background branch: title, turn headlines and what waits on the owner' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'By area and By topic: the sessions whose topics are grouped' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'By area and By topic, read at the background branch: the topics, areas, pull requests and inquiries each row is made from' },
                { source: 'GET /repos/mehrlander/web-tools-private/commits?sha=background', kind: 'endpoint', role: 'also', note: 'the Gemini daemon\'s last commit, for the health badge' },
                { source: 'GET /repos/mehrlander/web-tools-private/commits?sha=main&path=sessions/{year}', kind: 'endpoint', role: 'also', note: 'session records waiting for a summary, for the health badge' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'the hidden repositories, left out of By area and By topic' },
                { source: 'mehrlander/web-tools-private:sessions/tools/topic-areas.csv', kind: 'file', role: 'also', note: 'named as where the areas are listed; not read' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'mehrlander/web-tools-private:state/sessions-index/{month}.json', kind: 'file', role: 'joined', on: 'session record id', note: 'read only while the filter searches discussion: which sessions match, plus id-and-date rows for matches the sessions file has dropped' },
                { source: 'mehrlander/web-tools-private:state/search-reach.json', kind: 'file', role: 'also', note: 'which months a discussion search reads' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'read live only when state/configs.json names no estate member' },
              ],
            },
            { tab: 'compactions', label: 'Compactions',
              row: 'One session whose context was compacted; each of its compaction summaries is a card.',
              key: 'the session\'s record name, <day>-<short id>; a card\'s is that plus the compaction\'s UTC time',
              sources: [
                { source: 'mehrlander/web-tools-private:sessions/compactions/{yyyy}/{mm}/', kind: 'file', role: 'base', note: 'a folder listing: the file names give the session and the time' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'short session id', note: 'the session\'s title or opening ask' },
                { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: the title where the session record has none' },
                { source: 'mehrlander/web-tools-private:sessions/compactions/{yyyy}/{mm}/{day}-{id}-{time}.json', kind: 'file', role: 'joined', on: 'the summary\'s file name', note: 'the summary itself, read for the card in view and those beside it' },
                { source: 'mehrlander/web-tools-private:sessions/usage/{yyyy}/{mm}/{day}-{id}.json', kind: 'file', role: 'joined', on: 'the session\'s record name', note: 'the card\'s usage chart, and the session\'s opening ask where it has no title' },
                { source: 'mehrlander/web-tools-private:sessions/usage/{yyyy}/{mm}/', kind: 'file', role: 'also', note: 'a folder listing: which sessions have a usage file to read' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state/session-topics.json?ref=background', kind: 'endpoint', role: 'also', note: 'the rollup\'s blob sha, which keys the browser copy' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'loaded with the estate; no row of this tab uses it' },
                { source: 'localStorage:compactions-list', kind: 'browser', role: 'also', note: 'the list width; :h is added for the height when stacked' },
              ],
            },
            { tab: 'local', label: 'Local',
              row: 'One Codex or Gemini conversation the Lenovo companion captured.',
              key: 'the conversation id in the observation file',
              sources: [
                { source: 'mehrlander/web-tools-private:state/local-work.json', kind: 'file', role: 'base', note: 'read at the background branch; its sessions list' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'also', note: 'loaded for every Sessions tab; no row of this tab uses it' },
                { source: 'GET /repos/mehrlander/web-tools-private/contents/state?ref=main', kind: 'endpoint', role: 'also', note: 'the freshness check: main\'s sha for each cached file, compared with the copy on screen' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'loaded with the estate; no row of this tab uses it' },
              ],
            },
          ],
        } /* /view-model */ });
        window.__shell?.declareView?.('branches', { model: /* view-model */ {
          row: 'One branch of one estate repository, other than its default branch.',
          key: 'repository and branch name',
          sources: [
            { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'rows are each repo\'s scan.branches, plus openPRs whose head the scan did not reach; branchPRs joins inside the same file by head branch' },
            { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'claude.ai session id (row.agent against the branch\'s session URLs)', note: 'names and dates the sessions in a branch\'s session menu' },
            { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session id, onto the session rows', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'a session\'s Gemini title where the record has none; read on the registry\'s background branch, not main' },
            { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'repository and branch name, or pull request number', note: 'open findings under a row' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository', note: 'the repository mark' },
            { source: 'mehrlander/web-tools:docs/assistant-branches.csv', kind: 'file', role: 'joined', on: 'repository and branch name, or branch name alone', note: 'declared authorship, which sets the assistant mark' },
            { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'joined', on: 'file path, through the branch\'s changed files', note: 'route chips, on web-tools branches only' },
            { source: 'GET /repos/{owner}/{repo}/pulls?state=open', kind: 'endpoint', role: 'joined', on: 'repository and branch name', note: 'for the route chips; read for mehrlander/web-tools only' },
            { source: 'GET /repos/{owner}/{repo}/pulls/{number}/files', kind: 'endpoint', role: 'joined', on: 'pull request number and head sha', cache: 'localStorage:wt:prFiles:mehrlander/web-tools', note: 'for the route chips' },
            { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'also', note: 'glosses for the route chips; also read in the opened branch' },
            { source: 'GET /repos/{owner}/{repo}/pulls?state=all&head={owner}:{branch}', kind: 'endpoint', role: 'also', note: 'the opened branch and the hover peek: its pull requests and guide' },
            { source: 'GET /repos/{owner}/{repo}/compare/{base}...{head}', kind: 'endpoint', role: 'also', note: 'on demand: the row\'s files card, the opened branch, and staging a branch\'s files' },
            { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'also', note: 'the scan and per-file landed check in the branch-status kit; the row uses the crawl\'s stored result' },
            { source: 'GET /repos/{owner}/{repo}/commits?sha={branch}', kind: 'endpoint', role: 'also', note: 'the fork point, where a compare has no merge base' },
            { source: '{repo}:data/design/content.csv', kind: 'file', role: 'also', note: 'the opened branch: groups its files by content class' },
            { source: 'mehrlander/web-tools:docs/map-tabs.csv', kind: 'file', role: 'also', note: 'the opened branch: names the Map tab a change reaches' },
            { source: '{owner}/{repo}:.web-tools.json', kind: 'file', role: 'also', note: 'account scan for estate membership, run when the config cache holds no members' },
            { source: 'mehrlander/web-tools-private:sessions/tools/topic-areas.csv', kind: 'file', role: 'also', note: 'named as the source in a tooltip on the Sessions topics; not fetched there' },
          ],
        } /* /view-model */ });
        window.__shell?.declareView?.('writes', { model: /* view-model */ {
          row: 'One commit in an estate repository, with the kind of writer that made it.',
          key: 'repository and commit sha',
          sources: [
            { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'base', note: 'each repository\'s recent commits' },
            { source: 'GET /repos/{owner}/{repo}/commits?per_page=100', kind: 'endpoint', role: 'base', note: 'only after Read 100 per repo is pressed: a hundred commits for each repository in the activity cache, merged with the cached ones' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'loaded with the estate; the repositories shown come from the activity file' },
            { source: 'mehrlander/web-tools:docs/assistant-branches.csv', kind: 'file', role: 'also', note: 'loaded with the estate for branch rows; no commit row uses it' },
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
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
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
        // both lists back to their first page.
        this.$watch(() => [this.activityQuery, this.sessionDiscussion, this.sessionScope, this.sessionRepoFilter,
                           this.sessionStateFilter, this.sessionLaunched, this.sessionTopic, this.branchScope,
                           this.openRepoFilter, this.openAssistantFilter].join('|'),
                    () => { this.sessionShowN = this.LIST_PAGE; this.branchShowN = this.LIST_PAGE; });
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
        // A config save routes through the shell (web-tools:config-saved): it
        // force-rebuilds the registry cache and THEN dispatches configs-refreshed.
        // The estate reloads on configs-refreshed only, so it reads the committed
        // cache. Reloading on config-saved too would race the rebuild and render
        // the pre-save group/order until the next refresh. The shell's Refresh
        // views button and the Repos-view Refresh button both route here as well.
        document.addEventListener('web-tools:configs-refreshed', () => viewJob(undefined, 'repo configs', 'arrival', () => this.load()));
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
        // The activity crawl commits state/activity.json and fires this; re-read
        // just the activity cache (the cards themselves haven't changed).
        // The crawl hands its own document over on this event, so the common
        // case costs no read at all: the file is 370 KB and the shell is
        // holding it. A detail-less event (a background pass, an older shell)
        // still falls back to reading.
        document.addEventListener('web-tools:activity-refreshed', (e) => this.reloadActivity(e?.detail?.cache, e?.detail?.sha));
        // Same contract for the sessions crawl, which commits state/sessions.json:
        // the crawl hands its document along, and a detail-less event (an older
        // shell, or a path that has no document to give) falls back to reading.
        document.addEventListener('web-tools:sessions-refreshed',
          (e) => { this.railNow = Date.now(); this.reloadSessions(e?.detail?.cache, e?.detail?.sha); });
        // A freshness check that had no document to hand over listed state/
        // instead, and names main's blob sha for one cache. See confirmCache.
        document.addEventListener('web-tools:cache-confirm', (e) => this.confirmCache(e?.detail));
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
        // Open the session detail takeover deck (sessionBrief). Mirrored from
        // open-branch-detail, and consumed beside the &session= deep link.
        document.addEventListener('web-tools:open-session-detail', (e) => {
          const { id } = e.detail || {};
          if (!id) return;
          window.__app?.goSessions?.();
          const inList = this.sessionDeckRows.find(r => r.id === id);
          const row = inList || this.allSessionRows.find(r => r.id === id) || { id };
          this.openSessionDetail(row);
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
        // Latch the bench's mount on the first visit to the Stage. A watcher
        // rather than a test inside the `tab` getter: writing reactive state
        // from a getter runs during render and re-triggers the effect that
        // read it.
        this.$watch('tab', v => { if (v === 'stage') this.stageSeen = true; });
        if (this.tab === 'stage') this.stageSeen = true;
        // Arriving at a tab reads what it needs and nothing it already has.
        this.$watch('tab', v => this.loadFor(v));
        // A strip belongs to the layout it was opened from: switching
        // between Cards and Table, or to another Sessions tab, closes it.
        this.$watch(() => this.branchTab, () => { if (this.branchStrip) this.closeDetail(); });
        this.$watch(() => this.sessionTab, () => { if (this.sessionStrip) this.closeSessionDetail(); });
      },

      // Which saved surface the bench holds, and its name for the header. Both
      // read the store, so there is one answer to "where did this set come
      // from" and every path that changes it changes it once.
      // Latches on the first visit to the Stage and never clears; see the
      // mount site for why it is a latch rather than the live tab test.
      stageSeen: false,

      // ── Writes ────────────────────────────────────────────────────────
      // Which kind the list is filtered to ('' = all), the deeper read's own
      // rows, and its two status fields. The classifier is kits/write-kinds.js;
      // nothing here decides what a commit is.
      writeKind: '',
      writesDeep: [],
      writesDeepBusy: false,
      writesDeepErr: '',

      // Every cached commit across the estate, newest first, each carrying its
      // repo and its kind. The activity cache already holds these for the
      // Branches pane, so the default reading costs no request at all.
      get writeRows(){
        const K = window.WriteKinds;
        if (!K) return [];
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
            when: this.agoShort(c.date),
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
        const terms = this.activityQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length) return this.writeRows;
        return this.writeRows.filter(r => {
          const hay = [r.repo, r.sha, r.msg, r.author, r.kind?.label, r.kind?.key]
            .filter(Boolean).join(' ').toLowerCase();
          return terms.every(t => hay.includes(t));
        });
      },
      get writeList(){
        const rows = this.queriedWriteRows;
        return this.writeKind ? rows.filter(r => r.kind.key === this.writeKind) : rows;
      },
      // KINDS order with counts folded in, so the row is stable as the data
      // moves and a kind with nothing in it still reads as present.
      get writeKindsWithCount(){
        const K = window.WriteKinds;
        if (!K) return [];
        const t = K.tally(this.queriedWriteRows);
        return K.KINDS.map(k => ({ ...k, count: t[k.key] }));
      },
      // The span the rows actually cover. A share of an unknown window is not a
      // share, and the cache's window is three hours in the repo the app writes
      // to most and a month in a quiet one.
      get writeWindow(){
        const d = this.writeRows.map(r => r.date).filter(Boolean).sort();
        if (!d.length) return '';
        const day = s => String(s).slice(0, 10);
        return day(d[0]) === day(d.at(-1)) ? day(d[0]) : day(d[0]) + ' … ' + day(d.at(-1));
      },
      // One page of commits per estate repo, on request. The cache keeps thirty
      // per repo, which in web-tools-private is about three hours, so the app's
      // own writes are usually outside it: this is how the pane reaches the
      // thing it exists to show. A repo that fails is skipped rather than
      // taking the batch down, since a partial read is still a longer window.
      async loadDeepWrites(job){
        if (this.writesDeepBusy) return;
        if (job !== IN_JOB) return asJob('Writes: deep scan', 'tap', () => this.loadDeepWrites(IN_JOB));
        this.writesDeepBusy = true;
        this.writesDeepErr = '';
        try {
          const repos = Object.keys(this.activity || {});
          const got = [];
          let failed = 0;
          for (const repo of repos) {
            try {
              const gh = new window.GH({ token: window.TOKEN, repo });
              const rows = await gh.commits(100);
              for (const c of rows) got.push({ ...c, repo });
            } catch { failed++; }
          }
          this.writesDeep = got;
          if (failed) this.writesDeepErr = failed + ' repo(s) could not be read';
        } catch (e) {
          this.writesDeepErr = e?.message || String(e);
        }
        this.writesDeepBusy = false;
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
        return ACTIVITY_TABS.includes(v) ? v : 'repos';
      },
      // Whether any Activity sub-pane is showing. The pill row and both
      // composite wrappers ask this, and they used to ask it by spelling the
      // set out three times, which is three places to miss when a pane is added.
      get isActivityTab(){ return ACTIVITY_TABS.includes(this.tab); },
      // The overflow menu's entries, and the one open now, if any.
      activityMore: ACTIVITY_MORE,
      get activityMoreOpen(){ return ACTIVITY_MORE.find(m => m.key === this.tab) || null; },
      get compactionsSeen(){ return !!window.__app?.compactionsSeen; },
      get tokenUsageSeen(){ return !!window.__app?.tokenUsageSeen; },
      get renderedSeen(){ return !!window.__app?.renderedSeen; },
      get tasksSeen(){ return !!window.__app?.tasksSeen; },
      get inquiriesSeen(){ return !!window.__app?.inquiriesSeen; },
      get researchSeen(){ return !!window.__app?.researchSeen; },
      get listsSeen(){ return !!window.__app?.listsSeen; },
      get stagedCount(){ return (Alpine.store('browser')?.stage || []).length; },
      // Pill taps (Activity's): route through the
      // shell so the header nav, the URL stamp, and history stay on the one
      // navigation path a header tab tap uses.
      //
      // A key with no arm here is a DEAD PILL, and it fails silently: the
      // button renders, `tab` recognizes the key, the pane is written, and the
      // tap does nothing at all. That is what happened to State on 2026-08-23,
      // when it moved from a nav stop of its own into this row and every list
      // that names the set was updated except this one. Adding a pill means
      // adding its arm, and the shell's `go*` is the only thing that stamps
      // the URL.
      // Open a pane with every match of the query in view. The pill counts
      // (activityCounts) are at every scope and under no chip, so a pane
      // reached from a count, the find pill's Also row or an empty pane's
      // Show all, widens its own narrowing to match: scope to All, chips
      // off. Without it a tap on "14 branches" landed on Recent and said
      // nothing matched (owner, 2026-10-21).
      showQueryIn(pane){
        if (pane === 'sessions') { this.sessionScope = 'all'; this.sessionRepoFilter = ''; this.sessionStateFilter = ''; }
        else if (pane === 'branches') { this.branchScope = 'all'; this.openRepoFilter = ''; this.openAssistantFilter = ''; }
        else if (pane === 'writes') this.writeKind = '';
        else if (pane === 'chats') chatsPane?.clearChatChips();
        if (pane !== this.tab) this.goSub(pane);
      },
      goSub(key){
        const s = window.__app;
        if (!s) return;
        if (key === 'branches') s.goBranches();
        else if (key === 'activity') s.goActivity();
        else if (key === 'sessions') s.goSessions();
        else if (key === 'writes') s.goWrites();
        else if (key === 'chats') s.goChats();
        else if (key === 'state') s.goState();
        else if (key === 'token-usage') s.goTokenUsage();
        else if (key === 'rendered') s.goRendered();
        else if (key === 'tasks') s.goTasks();
        else if (key === 'research') s.goResearch();
        else if (key === 'inquiries') s.goInquiries();
        else if (key === 'lists') s.goLists();
        else if (key === 'stage') s.goStage();
      },

      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      // ONE GH for the registry, held for the life of the component, where all
      // thirteen call sites used to mint their own per gesture.
      //
      // gh-store records the sha a successful write returns on the instance
      // (`_shas`). That record is the only copy of the new sha anything here
      // can trust, because GitHub's read path is cached in the browser for a
      // minute and a re-read may not see the write that just landed. A fresh
      // GH per save discarded it every time, so the next write started with no
      // sha and had to rediscover it through exactly the cache that could not
      // answer: one check-off poisoned the next for a minute (2026-08-13, and
      // the account is on GH.FRESH). Holding the instance means the second
      // check-off carries the first one's sha and lands on the first try.
      //
      // Keyed on repo plus token so a shell that swaps either gets a new
      // instance rather than writing with a stale identity. The key is kept
      // separately from the instance because what a GH retains of its config
      // is its own business. One instance per branch: the errands and the
      // daemon's topics are on `background` (kits/errands.js BRANCH), and
      // everything else here is on main.
      regGH(ref = 'main'){
        // The separator is written as an ESCAPE, not as a literal NUL byte.
        // Both produce the same one-character string at runtime, and only one
        // of them leaves this file readable by the tools that audit it: GNU grep
        // declares a file binary at the first NUL and suppresses every match
        // after it while still LISTING the file, so a `grep -rn` sweep over lib/
        // returns some of this file's hits, looks complete, and is not.
        // Measured 2026-08-19: 3 real occurrences of one token, 1 line shown.
        // It is how a 193-occurrence opacity sweep left one behind in here
        // (the snag nul-byte-truncates-grep).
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

      // ── Membership: read each repo's own config, filter estate:true ──────────
      // The estate reads the registry's config cache (state/configs.json, a
      // periodic crawl of every account repo's .web-tools.json) for membership
      // and fields, and falls back to a live account scan when the cache holds
      // no members yet (cold start). The registry stores no per-repo config.
      async readConfigCache(reg){
        try {
          const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
          const read = await reg.get(path);
          this.cacheSha_ = { ...this.cacheSha_, configs: read.sha || '' };
          const cache = JSON.parse(read.text);
          // The crawl's own stamp, off the read the estate was already making.
          // Repos had no as-of at all before the age pill: its Refresh button
          // asked whether to re-crawl without ever saying how old the answer
          // was.
          this.configsGeneratedAt = cache.generatedAt || '';
          // The alignment grades ride the same entries, so the cards get them
          // out of a read the estate was making anyway.
          this.readAdoption(cache);
          const out = {};
          for (const [name, e] of Object.entries(cache.repos || {})) out[name] = e?.config || null;
          return out;
        } catch { return {}; }
      },
      async liveScanConfigs(){
        const gh = new window.GH({ token: window.TOKEN });
        let acct = [];
        try { acct = await gh.repos(); } catch { acct = []; }
        const out = {};
        await Promise.all(acct.map(async (r) => {
          const g = new window.GH({ token: window.TOKEN, repo: r.full_name, ref: r.default_branch || 'main' });
          try {
            const c = JSON.parse((await g.get('.web-tools.json')).text);
            if (c && typeof c === 'object' && !Array.isArray(c)) out[r.full_name] = c;
          } catch {}
        }));
        return out;
      },

      async load(){
        this.authed = this.hasToken();
        if (!this.authed){
          // Public: the shell's public default card only, no activity (all
          // of it lives in the private registry). The Lists view clears its own.
          this.activity = {}; this.activityGeneratedAt = '';
          this.sessionRows_ = []; this.sessionsGeneratedAt = ''; this.sessionAttention = [];
          const def = this.defaultRepo();
          this.entries = [{ repo: def, icon: 'ph-toolbox', note: '', group: '', order: 0,
                            meta: null, err: false, hasLanding: false, child: null, showChild: false }];
          // Unfiled is an account question, so signed out there is no account to
          // ask about: the Repos pane empties it and reads the card's metadata.
          reposPane?.afterLoad(null);
          this.loading = false;
          return;
        }

        const reg = this.regGH();
        // The activity cache, the sessions cache and the notes store are read
        // for the pane on screen (loadFor), and the rest on arrival at a tab
        // that reads them. Every load pass starts them over, since a pass is
        // what a configs-refreshed or an auth flip asks for.
        this._loaded = { activity: false, sessions: false, notes: false };
        this.loadFor();

        let confMap = await this.readConfigCache(reg);
        let members = Object.keys(confMap).filter(n => confMap[n]?.estate === true);
        if (!members.length){
          // Cache cold or pre-migration: scan live, and force a cache rebuild so
          // later loads are cache-served.
          confMap = await this.liveScanConfigs();
          members = Object.keys(confMap).filter(n => confMap[n]?.estate === true);
          window.__app?.refreshConfigCache?.(true);
        }

        this.confMap_ = confMap;
        this.applyMembership(confMap);
        this.loading = false;
        // The Repos pane's card metadata and Unfiled rows, awaited so their
        // reads stay inside the job load runs in. A pane not yet mounted runs
        // the same pass when it mounts (repos-view.js init).
        await reposPane?.afterLoad(confMap);
      },

      // ── What each pane reads ───────────────────────────────────────────────
      // One component backs nine views, and load() used to read every cache
      // for all of them: the Stage and the Lists paid for the 7 MB sessions
      // file, and the Sessions pane paid for the to-do list (measured
      // 2026-09-02: 22 MB of API payload on ?view=stage). Chats and Routes
      // were already behind their tabs; this is the same gate for the rest.
      //   activity: the Repos cards (freshness, abandoned counts), Branches,
      //             and Sessions (the branch tiles under each session).
      //   sessions: Branches (which branch a session reached) and Sessions.
      // State reads its own files, Stage and Chats read none of these, and
      // the Lists view (lists-view.js) reads its own.
      _loaded: { activity: false, sessions: false, notes: false },
      paneNeeds(tab){
        return {
          activity: tab === 'repos' || tab === 'branches' || tab === 'activity' || tab === 'sessions' || tab === 'writes',
          // Token usage names its rows from the sessions index; the Compactions tab
          // of Sessions does too, which Sessions already loads.
          sessions: tab === 'branches' || tab === 'activity' || tab === 'sessions' || tab === 'token-usage',
          // The notes store, for the findings Repos, Branches and Sessions
          // show beside their subjects.
          notes: tab === 'repos' || tab === 'branches' || tab === 'activity' || tab === 'sessions',
        };
      },
      loadFor(tab = this.tab){
        if (!this.authed) return;
        const need = this.paneNeeds(tab), reg = this.regGH();
        if (need.notes && !this._loaded.notes){
          this._loaded.notes = true;
          viewJob(tab, 'notes', 'arrival', () => this.loadNotes(reg));
        }
        if (need.activity && !this._loaded.activity) viewJob(tab, 'branch cache', 'arrival', () => this.loadActivity(reg));
        if (need.sessions && !this._loaded.sessions) viewJob(tab, 'session cache', 'arrival', () => this.loadSessions(reg));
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
          meta: null, err: false, child: null, showChild: false,
        };
      },
      // The one place membership becomes cards. Separated from load() so a hide
      // re-filters the grid from the config map already in hand rather than
      // re-reading the cache and every list beside it.
      applyMembership(confMap){
        const hidden = this.hiddenSet(confMap);
        const members = Object.keys(confMap).filter(n => confMap[n]?.estate === true);
        this.entries = members.filter(n => !hidden.has(n)).map(n => this.entryFor(n, confMap[n]));
        // Every member's mark asked for now, so the Sessions table, whose cells
        // nothing redraws, finds them read when it mounts.
        for (const e of this.entries) this.markFor(e.repo);
        // A hidden name the config cache does not cover still gets a row: it
        // is the only route back, and a list you cannot undo from is a trap.
        this.hiddenEntries = [...hidden].sort().map(n => this.entryFor(n, confMap[n]));
        this.applyNesting();
      },

      // Nesting by convention: owner/foo-private rides inside owner/foo's card
      // when both are on the estate, so the private companion doesn't hold a
      // card of its own. No config field; purely the naming pairing.
      applyNesting(){
        for (const child of this.entries){
          const m = child.repo.match(/^(.*)-private$/);
          if (!m) continue;
          const parent = this.entries.find(e => e.repo === m[1]);
          if (parent && parent !== child && !parent.child){ parent.child = child; child.nested = true; }
        }
      },

      // ── Which copy of each cache is on screen ─────────────────────────────
      // The blob sha of every cache file as it was read or handed over, so the
      // shell's freshness rule can ask whether main still holds the copy shown
      // (app/index.html, "Freshness"). '' means unknown, which a confirm reads
      // as different: one re-read, and the sha is known from then on.
      cacheSha_: { configs: '', activity: '', sessions: '' },
      // One read of a cache file, reconciled against what this page itself
      // last wrote there. A FRESH read seconds after the shell's own commit can
      // still be served the version that commit replaced (lib/kits/last-write.js),
      // and a confirm that re-read through that lag would put the older copy
      // back on screen.
      async readCacheFile(reg, path, opts){
        const r = await reg.get(path, opts);
        const read = { doc: JSON.parse(r.text), sha: r.sha || '' };
        const mine = window.LastWrite?.reconcile?.(this.registry(), path, read) || read;
        return { doc: mine.doc, sha: mine.sha || '' };
      },
      // The shell checked a cache and had no document to hand over (its crawl
      // declined, or the crawl never hands one, as configs does). Re-read only
      // when main's sha is not the one on screen, and only a pane this view has
      // loaded: a cache nobody is drawing has nothing to correct.
      async confirmCache({ key, sha } = {}){
        if (!sha || !this.hasToken() || sha === this.cacheSha_[key]) return;
        if (key === 'configs') return this.load();
        const reg = this.regGH();
        if (key === 'activity' && this._loaded.activity) return this.loadActivity(reg, window.GH.FRESH);
        if (key === 'sessions' && this._loaded.sessions) return this.reloadSessions(undefined, sha, window.GH.FRESH);
      },

      // ── Activity ───────────────────────────────────────────────────────────
      // Read the private registry's activity cache (state/activity.json) once.
      // Feeds both the Repos cards' freshness rollups and the Open view's
      // cross-repo branch list; no per-repo API fanout happens here.
      async loadActivity(reg, opts){
        this._loaded.activity = true;
        this.activityLoading = true;
        try {
          const A = window.RepoActivityCache;
          const path = A?.CACHE_PATH || 'state/activity.json';
          const { doc: cache, sha } = await this.readCacheFile(reg, path, opts);
          this.activity = cache.repos || {};
          this.activityGeneratedAt = cache.generatedAt || '';
          this.cacheSha_ = { ...this.cacheSha_, activity: sha };
          this.publishBranchNames();
        } catch { this.activity = {}; this.activityGeneratedAt = ''; }
        finally {
          this.activityLoading = false;
          // A `&detail=` resolves once the attempt to list branches is OVER,
          // not once it succeeds. On the success path the link lands in the
          // full list and can be swiped; on the failure path it still opens,
          // as a list of one, which is the whole reason openBranchDetail
          // tolerates a row it cannot find. Firing this inside the try meant a
          // deep link did nothing at exactly the moment the estate could not
          // list anything, which is silent and looks like a dead link.
          this.$nextTick(() => this.openDetailFromUrl());
        }
      },
      async reloadActivity(cache, sha){
        if (!this.hasToken()) return;
        // A check over a quiet estate hands back main's copy, restamped: the
        // same sha as the one on screen. Taking it would rebuild the pane every
        // five minutes for nothing, and drop rows a file card re-read in place.
        if (cache && sha && sha === this.cacheSha_.activity && this._loaded.activity) return;
        if (cache) return this.takeActivity(cache, sha);
        const reg = this.regGH();
        await this.loadActivity(reg);
      },
      // The same landing the read does, from a document already in hand.
      takeActivity(cache, sha = ''){
        this._loaded.activity = true;
        this.activity = cache.repos || {};
        this.activityGeneratedAt = cache.generatedAt || '';
        this.cacheSha_ = { ...this.cacheSha_, activity: sha };
        this.publishBranchNames();
        this.$nextTick(() => this.openDetailFromUrl());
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
      // Read the registry's sessions cache (state/sessions.json) once. Same
      // contract as loadActivity: one file read, no fanout, and a cold or
      // missing cache leaves an empty list rather than an error, since the
      // pane's own empty state says how to warm it.
      async loadSessions(reg, opts){
        this._loaded.sessions = true;
        this.sessionsLoading = true;
        try {
          const S = window.RepoSessionsCache;
          const path = S?.CACHE_PATH || 'state/sessions.json';
          const { doc, sha } = await this.readCacheFile(reg, path, opts);
          this.takeSessions(doc, sha);
          viewJob(undefined, 'session topics', 'arrival', () => this.loadSessionTopics());
        } catch {
          this.sessionRows_ = []; this.sessionAttention = []; this.sessionsGeneratedAt = '';
        } finally {
          this.sessionsLoading = false;
          // The list has arrived (or failed to), so a `&session=` opened as a
          // list of one can now be re-seated in its sequence. Fired on BOTH
          // paths, for the reason the branch side states: doing it inside the
          // try meant a deep link did nothing at exactly the moment the estate
          // could not read anything, which is silent and reads as a dead link.
          this.$nextTick(() => this.openSessionFromUrl());
        }
      },
      // The same landing the read does, from a document already in hand. The
      // sibling of takeActivity, and it did not exist until 2026-08-27, which
      // is the whole of the bug below.
      takeSessions(cache, sha = ''){
        this._loaded.sessions = true;
        this.cacheSha_ = { ...this.cacheSha_, sessions: sha };
        this.sessionRows_ = this.joinSessionTopics(cache?.rows || []);
        this.sessionAttention = cache?.attention || [];
        this.sessionsGeneratedAt = cache?.generatedAt || '';
        // Landing a list is landing a list, however it arrived: a `&session=`
        // that opened as a list of one before the cache existed re-seats itself
        // in the full sequence here, exactly as it does on the read path. The
        // guard inside it makes the ordinary refresh a no-op.
        this.$nextTick(() => this.openSessionFromUrl());
      },
      // ── Topics, from the follow-up's rollup ────────────────────────────────
      // A second small read beside the cache, joined onto the rows here rather
      // than folded into the cache (RepoSessionsCache.withTopics says why),
      // from the registry's `background` branch, where the daemon writes it.
      // Best effort: a registry with no rollup, or a read that fails, leaves
      // the rows as the cache drew them and the Areas tab empty. The list
      // holds the rollup's slim copy, kept in IndexedDB by the rollup's blob
      // sha (RepoSessionsCache.readSlimTopics says what it drops and why).
      async loadSessionTopics(){
        const S = window.RepoSessionsCache;
        try {
          const reg = this.regGH(S?.TOPICS_REF || 'background');
          this.sessionTopicsDoc = S?.readSlimTopics
            ? (await S.readSlimTopics(reg)).doc
            : JSON.parse((await reg.get(S?.TOPICS_PATH || 'state/session-topics.json')).text);
        } catch {
          this.sessionTopicsDoc = null;
        }
        this.sessionRows_ = this.joinSessionTopics(this.sessionRows_);
        // A swiper opened by a deep link froze its rows before this read
        // finished, so its header named a session by its branch ("HEAD") where
        // Gemini's title was due (reported 2026-10-22). The rows are replaced
        // IN PLACE: mountSessionDeck holds the array and tells a live deck
        // from a replaced one by its identity.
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
      // ── The Gemini tab ───────────────────────────────────────────────────
      // Its ordering, held by the shell as &order= (Latest is silent).
      setGeminiOrder(k){
        this.geminiOrder = GEMINI_ORDERS.includes(k) ? k : 'latest';
        window.__app?.goSessionOrder?.(this.geminiOrder);
      },
      // Latest and the health badge, from the registry's background branch,
      // where the Gemini daemon commits each session's companion as
      // "topics: <day>-<short> [(+N more)] via Gemini daemon"
      // (kits/watch-feed.js topicNames). The newest GEMINI_ROWS companions,
      // each as WatchFeed.session shapes it, newest summary first. Three
      // commit lists give the health (WatchFeed.geminiHealth): the topic
      // writes, the daemon's commits of any kind, and the session records
      // committed to main since the last topic write. At most once a minute.
      GEMINI_ROWS: 20,
      gemini: { rows: [], loading: false, error: '', at: 0, health: null },
      async loadGemini(force){
        const g = this.gemini;
        if (g.loading || (!force && g.at && Date.now() - g.at < 60000)) return;
        g.loading = true; g.error = '';
        try {
          if (!window.WatchFeed) await window.gh?.load?.('kits/watch-feed.js');
          const W = window.WatchFeed;
          if (!W) throw new Error('kits/watch-feed.js did not load');
          const bg = this.regGH('background'), opts = force ? window.GH.FRESH : {};
          const [topicCommits, daemon] = await Promise.all([
            bg.req('commits?sha=background&path=sessions/topics&per_page=50', opts),
            bg.req('commits?sha=background&per_page=30', opts).catch(() => []),
          ]);
          const { names, partial } = W.topicNames(topicCommits, { cap: this.GEMINI_ROWS });
          // A "+N more" commit names one companion; its file list names the rest.
          const floor = names[names.length - 1]?.at || '';
          await Promise.all(partial.filter(p => p.at >= floor).slice(0, 3).map(async p => {
            try {
              for (const path of W.pathsIn((await bg.req('commits/' + p.sha))?.files)) {
                const name = path.split('/').pop().replace(/\.json$/, '');
                if (!names.some(n => n.name === name)) names.push({ name, short: W.shortOf(name), path, at: p.at });
              }
            } catch {}
          }));
          names.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
          const docs = await Promise.all(names.slice(0, this.GEMINI_ROWS).map(n =>
            bg.get(n.path).then(f => W.session(JSON.parse(f.text), { at: n.at })).catch(() => null)));
          g.rows = docs.filter(Boolean);
          const topics = W.lastTopicWrite(topicCommits);
          const now = Date.now(), years = [...new Set([now, now - 2 * 864e5].map(t => new Date(t).getUTCFullYear()))];
          const since = topics ? '&since=' + encodeURIComponent(topics) : '&since=' + new Date(now - 2 * 864e5).toISOString();
          const main = this.regGH('main');
          const records = (await Promise.all(years.map(y =>
            main.req('commits?sha=main&path=sessions/' + y + '&per_page=100' + since, opts).catch(() => []))))
            .flat().map(c => c?.commit?.committer?.date || '').filter(Boolean);
          g.health = W.geminiHealth({ topics, records, alive: W.daemonCommit(daemon), now });
          g.at = Date.now();
        } catch (e) {
          g.error = 'Could not read the topic summaries: ' + (e?.message || e);
        } finally { g.loading = false; }
      },
      // The badge's label: how long ago Gemini last wrote session topics.
      get geminiBadge(){
        const h = this.gemini.health;
        if (!h) return this.gemini.loading ? '…' : '–';
        return h.last ? this.agoShort(h.last) + ' ago' : 'none';
      },
      // ── The health panel-tip ─────────────────────────────────────────────
      // The house contract, as the branch panel-tip keeps it: hover opens
      // where the pointer is fine, a click pins or unpins, and PanelTip.wire
      // closes it on Escape and a press outside, the badge excepted.
      geminiTip: null, _geminiTipT: 0,
      async wireGeminiTip(){
        if (this._geminiTipWired) return;
        this._geminiTipWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (!window.PanelTip || !this.$refs.geminiTip) return;
        window.PanelTip.wire(this.$refs.geminiTip, { onClose: () => this.closeGeminiTip(),
          except: ['[data-at="gemini-health"]'], label: 'Gemini health' });
      },
      async openGeminiTip(el, pinned){
        await this.wireGeminiTip();
        geminiTipEl = el;
        this.geminiTip = { pinned, x: -9999, y: -9999, w: 0, mh: 0 };
        this.$nextTick(() => {
          const p = window.PanelTip && geminiTipEl?.isConnected
            ? window.PanelTip.place(geminiTipEl, this.$refs.geminiTip || null, { width: 340, gutter: 8, edge: 10, gap: 4 }) : null;
          if (p && this.geminiTip) Object.assign(this.geminiTip, { x: p.left, y: p.top, w: p.width, mh: p.maxHeight });
        });
      },
      toggleGeminiTip(el){
        clearTimeout(this._geminiTipT);
        if (this.geminiTip?.pinned) return this.closeGeminiTip();
        this.openGeminiTip(el, true);
      },
      hoverGeminiTip(el){
        if (!window.__app?.finePointer || this.geminiTip) return;
        clearTimeout(this._geminiTipT);
        this._geminiTipT = setTimeout(() => this.openGeminiTip(el, false), 150);
      },
      leaveGeminiTip(ev){
        clearTimeout(this._geminiTipT);
        if (!this.geminiTip || this.geminiTip.pinned) return;
        if (ev?.relatedTarget?.closest?.('[data-gemini-tip], [data-at="gemini-health"]')) return;
        this._geminiTipT = setTimeout(() => this.closeGeminiTip(), 220);
      },
      closeGeminiTip(){ clearTimeout(this._geminiTipT); this.geminiTip = null; geminiTipEl = null; },
      // A clock time as the hook gives one, the date only when not today's,
      // with how long ago: "1:12pm (2h)".
      geminiWhen(iso){
        const d = iso ? new Date(iso) : null;
        if (!d || isNaN(d)) return 'an unknown time';
        const clock = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
        const day = d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ';
        const ago = this.agoShort(d.toISOString());
        return day + clock + (ago ? ' (' + ago + ')' : '');
      },
      // What an open topic waits on the owner for, or the topic's name where
      // the companion gives no waiting line.
      geminiOwnerWait(s){
        const mine = s.waiting.filter(x => x.waitsOn === 'owner'), w = mine.find(x => x.waiting) || mine[0] || {};
        return w.waiting ? (w.topic ? w.topic + ': ' : '') + w.waiting : w.topic || '';
      },
      // A row opens its session at the latest headline's turn
      // (WatchFeed.turnPage), in the app's page area where the app routes it.
      geminiHref(s){
        const rel = window.WatchFeed?.turnPage(s.short, s.headlines[0]?.turn) || '';
        return rel ? 'https://mehrlander.github.io/web-tools/' + rel : '';
      },
      geminiGo(ev, s){
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        const app = window.__app, href = this.geminiHref(s);
        let route = null;
        try { route = app?.linkRoute?.(href, 'drop') || null; } catch {}
        if (!route || (route.kind === 'app' && !route.here) || typeof app.openLinkRoute !== 'function') return;
        ev.preventDefault();
        app.openLinkRoute(route);
      },
      // The topic filter, held by the shell so it rides the address
      // (`&topic=`), the way the set does. Applied OUTSIDE the chips with the
      // text box, so every chip recounts against what it leaves.
      get sessionTopic(){ return window.__app?.sessionTopicSpec || ''; },
      setSessionTopic(t){ window.__app?.setSessionTopic?.(t || ''); },
      // Open an area from the Areas tab: the list, narrowed to it. The
      // filter takes an area or a topic's name (RepoSessionsCache.carriesTopic).
      // A topic opens the Table narrowed to it, since the Cards list no longer
      // narrows by topic.
      openSessionTopic(t){ this.setSessionTopic(t); this.setSessionTab('table'); },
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
      // A topic's status (RepoSessionsCache.topicStatuses): a row marks an
      // open topic with who moves next, and strikes a dropped one through;
      // the owner reads this, so the owner is "you".
      TOPIC_WAITS: { owner: 'you', session: 'session', external: 'outside' },
      topicMark(t){
        return window.RepoSessionsCache?.statusMark?.(t?.status) || null;
      },
      topicStatusLine(st){
        if (st?.status === 'done') return 'Done';
        return window.RepoSessionsCache?.statusNote?.(st) || '';
      },
      // The lit filter's label and tip: a status spec in words, a topic or an
      // area as it is.
      sessionTopicChip(){
        const want = window.RepoSessionsCache?.statusSpec?.(this.sessionTopic);
        if (!want) return { label: this.sessionTopic, tip: 'Showing only sessions Gemini tagged ' + this.sessionTopic + '. Clear to show all.' };
        const who = want.waits_on ? ', waiting on ' + ({ owner: 'you', session: 'the session', external: 'someone outside' }[want.waits_on]) : '';
        return { label: want.status + (want.waits_on ? ' \u00b7 ' + this.TOPIC_WAITS[want.waits_on] : ''),
                 tip: 'Showing only sessions with a ' + want.status + ' topic' + who + '. Clear to show all.' };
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
      // An area's topics by kind, in the order the kinds are defined.
      areaKinds(a){
        const words = { new: 'new', improve: 'improved', fix: 'fixed', explore: 'explored' };
        const parts = ['new', 'improve', 'fix', 'explore']
          .filter(k => a.kinds[k]).map(k => a.kinds[k] + ' ' + words[k]);
        return a.topics + (a.topics === 1 ? ' topic' : ' topics') + (parts.length ? ': ' + parts.join(', ') : '');
      },
      // A row's topics as its list draws them, which is the session page
      // head's list (session-brief.js gist): each once, in the order reached,
      // with minor asides consolidated into an 'Other' item placed in order of its
      // first appearance, with the state its last stretch ended on. A row with
      // names and no agenda (format 3) lists the names with no state.
      sessionTopicItems(row){
        const raw = window.RepoSessionsCache?.topicList?.(row.topicAgenda || [], row.topicStatus) || [];
        if (!raw.length) {
          return (row.topics || []).map(topic => ({ topic, state: null }));
        }
        const major = raw.filter(t => !t.minor);
        const minor = raw.filter(t => t.minor);
        if (!minor.length) return major;

        const rawSpans = minor.flatMap(m => m.spans || []).sort((a, b) => a[0] - b[0]);
        const mergedSpans = [];
        for (const [s, e] of rawSpans) {
          if (mergedSpans.length && mergedSpans[mergedSpans.length - 1][1] + 1 >= s) {
            mergedSpans[mergedSpans.length - 1][1] = Math.max(mergedSpans[mergedSpans.length - 1][1], e);
          } else {
            mergedSpans.push([s, e]);
          }
        }
        const otherTurns = minor.reduce((acc, m) => acc + (m.turns || 0), 0);
        const firstIndex = Math.min(...minor.map(m => m.first ?? 999));
        const otherItem = {
          topic: 'Other',
          kind: 'explore',
          area: null,
          minor: true,
          first: firstIndex,
          spans: mergedSpans,
          turns: otherTurns,
          state: null,
          asideTopics: minor.map(m => ({ topic: m.topic, turns: m.turns, spans: m.spans }))
        };

        return [...major, otherItem].sort((a, b) => (a.first ?? 0) - (b.first ?? 0));
      },
      // The Areas tab: every area in the current scope and query, ignoring
      // the topic filter itself, which would otherwise leave one row.
      get sessionTopicRows(){
        const count = window.RepoSessionsCache?.areaCounts;
        if (!count) return [];
        const scope = this.activeSessionScope;
        return count(this.textQueriedSessions.filter(r => this.inSessionScope(r, scope)));
      },
      // How far the follow-up reaches, stated on the tab because a topic list
      // over 6 of 500 sessions reads very differently from one over all of them.
      get sessionTopicCoverage(){
        const all = this.allSessionRows;
        return { have: all.filter(r => (r.topicAgenda || []).some(s => s.area)).length, of: all.length };
      },
      // ── The Topics tab ────────────────────────────────────────────────────
      // Every topic of every session in the scope and query (the topic filter
      // aside, as on Areas), one item per topic of a session, from the kit's
      // topicItems. Built once per row set and scope: the threads join runs
      // over every item, so the selection below filters it rather than
      // rebuilding it.
      get topicWeb(){
        const kit = window.RepoSessionsCache;
        if (!kit?.topicItems) return null;
        const scope = this.activeSessionScope, rows = this.textQueriedSessions;
        const key = scope + '|' + (scope === 'list' ? this.sessionListIds.join(',') : '');
        const raw = Alpine.raw(rows);
        if (topicWebMemo && topicWebMemo.rows === raw && topicWebMemo.key === key) return topicWebMemo.v;
        const items = kit.topicItems(rows.filter(r => this.inSessionScope(r, scope)));
        const v = { items, grid: kit.topicAreaMonths(items), threads: kit.topicThreads(items),
                    names: kit.recurringTopics(items), inquiries: kit.topicInquiries(items) };
        topicWebMemo = { rows: raw, key, v };
        return v;
      },
      // The grid's rows: each area, with Budget DRS followed by its draft
      // sub-areas. `parent` names an area's own row for a sub-area, and `kin`
      // the sub-areas of an area, so picking one leaves its family lit.
      get topicWebGridRows(){
        const out = [];
        for (const a of this.topicWeb?.grid.areas || []) {
          const kin = (a.subs || []).map(x => x.area);
          out.push({ ...a, sub: false, parent: a.area, kin });
          for (const x of a.subs || []) out.push({ ...x, sub: true, parent: a.area, kin: [a.area, ...kin] });
        }
        return out;
      },
      // Whether an item is in the picked area (or draft sub-area) and kind.
      topicWebPicked(i){
        const a = this.topicWebArea, k = this.topicWebKind;
        return (!a || i.area === a || i.sub === a || (a === 'No area' && !i.area)) && (!k || i.kind === k);
      },
      // The four kinds as pills, counted within the picked area.
      get topicWebKinds(){
        const w = this.topicWeb, a = this.topicWebArea, n = { '': 0 };
        for (const i of w?.items || []) {
          if (a && i.area !== a && i.sub !== a && !(a === 'No area' && !i.area)) continue;
          n[''] += 1;
          if (i.kind) n[i.kind] = (n[i.kind] || 0) + 1;
        }
        return this.TOPIC_KINDS.map(k => ({ ...k, n: n[k.key] || 0 }));
      },
      TOPIC_KINDS: [
        { key: '',        label: 'All',      icon: 'ph-hash' },
        { key: 'new',     label: 'New',      icon: 'ph-plus-circle' },
        { key: 'improve', label: 'Improved', icon: 'ph-arrow-circle-up' },
        { key: 'fix',     label: 'Fixed',    icon: 'ph-wrench' },
        { key: 'explore', label: 'Explored', icon: 'ph-binoculars' },
      ],
      topicKindIcon(k){ return (this.TOPIC_KINDS.find(x => x.key === k) || this.TOPIC_KINDS[0]).icon; },
      // The right-hand lists, each narrowed to groups that hold a picked
      // item. A thread, a recurring name or an inquiry keeps all its items,
      // so a thread that leaves the picked area still shows where it went.
      get topicWebLists(){
        const w = this.topicWeb;
        if (!w) return { topics: [], threads: [], names: [], inquiries: [] };
        const all = !this.topicWebArea && !this.topicWebKind;
        const keep = (g) => all || g.items.some(i => this.topicWebPicked(i));
        return { topics: all ? w.items : w.items.filter(i => this.topicWebPicked(i)),
                 threads: w.threads.filter(keep), names: w.names.filter(keep), inquiries: w.inquiries.filter(keep) };
      },
      get topicWebModes(){
        const l = this.topicWebLists;
        return [
          { key: 'topics',    label: 'Topics',    icon: 'ph-list-bullets', n: l.topics.length,
            note: 'Each topic of each session, newest first' },
          { key: 'threads',   label: 'Threads',   icon: 'ph-git-pull-request', n: l.threads.length,
            note: 'Topics of different sessions joined by a pull request they share, directly or through another topic' },
          { key: 'names',     label: 'Recurring', icon: 'ph-repeat', n: l.names.length,
            note: 'One topic name, the same but for case, in two or more sessions' },
          { key: 'inquiries', label: 'Inquiries', icon: 'ph-seal-question', n: l.inquiries.length,
            note: 'Each inquiry record and the topics of the sessions that addressed it' },
        ];
      },
      pickTopicWebArea(a){ this.topicWebArea = this.topicWebArea === a ? '' : a; this.topicWebShown = 40; },
      pickTopicWebKind(k){ this.topicWebKind = k; this.topicWebShown = 40; },
      pickTopicWebMode(m){ this.topicWebMode = m; this.topicWebShown = 40; },
      // A heat cell: the share of the largest cell, on a square-root scale so
      // a month of 3 still shows beside a month of 200.
      // A row outside the picked area's family is drawn faint, by its color
      // and not by opacity, which Chromium misdraws over these mixed colors.
      topicCellStyle(n, max, dim){
        if (!n || !max) return '';
        const pct = Math.round((dim ? 6 : 12) + (dim ? 18 : 70) * Math.sqrt(n / max));
        return 'background: color-mix(in oklab, var(--color-primary) ' + pct + '%, transparent)';
      },
      topicCellInk(n, max, dim){ return !dim && max && n / max > 0.3 ? 'text-primary-content' : (dim ? 'text-base-content/40' : 'text-base-content/70'); },
      topicRowDim(r){
        const a = this.topicWebArea;
        return !!a && a !== r.area && a !== r.parent && !r.kin.includes(a);
      },
      topicMonthLabel(m){
        const [y, mm] = String(m).split('-');
        return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+mm - 1] || m;
      },
      // An item opens its session at the topic, as a topic on a list card does.
      openTopicItem(i){
        const row = this.allSessionRows.find(r => r.id === i.sid);
        if (row) this.openSessionAtTopic(row, i.topic);
      },
      topicPrHref(p){
        const [repo, n] = String(p).split('#');
        const full = repo.includes('/') ? repo : 'mehrlander/' + repo;
        return window.RepoAddress?.github.pull(full, n) || '';
      },
      topicInquiryHref(id){ return 'https://mehrlander.github.io/web-tools/pages/inquiry.html#id=' + encodeURIComponent(id); },
      // ── Why this takes a document, and what it was doing before ───────────
      //
      // A refresh on the Branches pane and a refresh on the Sessions pane gave
      // two different answers to "how old is this", off one gesture, and the
      // reason was here. The activity crawl hands its freshly built document to
      // this component (announceActivity, 2026-08-17, to stop eleven re-reads
      // of a 370 KB file); the sessions crawl fired a bare event and this
      // method went back to the API for a file the crawl was still holding.
      //
      // Two things follow from that re-read and both are wrong on screen.
      // A crawl that finds NOTHING CHANGED does not commit, by design, so the
      // file still carries the previous pass's stamp and the pill snaps back to
      // it: press Refresh on a quiet estate and Branches says "now" while
      // Sessions says "1h". And a crawl that DID commit is read moments after
      // its own write, which the contents API is free to serve from the copy
      // before it.
      //
      // Both disappear when the document rides the event, because the built
      // document always carries `generatedAt: nowISO` whether or not the commit
      // was worth making (repo-sessions-cache.js, buildCache). The stamp then
      // says when the store was last CHECKED, which is what a reader pressing
      // Refresh is asking, and the State view is where last-BUILT is answered.
      async reloadSessions(cache, sha, opts){
        if (!this.hasToken()) return;
        // Same as reloadActivity: an unchanged copy is not re-rendered.
        if (sha && sha === this.cacheSha_.sessions && this._loaded.sessions) return;
        const previous = this.cacheSha_.sessions;
        if (cache) this.takeSessions(cache, sha);
        else await this.loadSessions(this.regGH(), opts);
        // A changed cache can name new discussion shards. Both a crawl's
        // document and a freshness confirmation reach here; a quiet check
        // keeps the shared index and its current result in place.
        if (!sha || this.cacheSha_.sessions !== previous) {
          window.EstateSearch?.reset?.();
          this.refreshSessionDiscussion(true);
        }
      },
      refreshSessions(){ window.__app?.refreshSessions?.(); },

      configsGeneratedAt: '',   // state/configs.json's stamp, for the Repos age pill

      // ── Routes, as far as a BRANCH row needs them ────────────────────────
      // The census of the app's own destinations moved to the Map view's Views
      // tab on 2026-09-08; what stays here is the reciprocal, the chip on a
      // branch row saying which destination that branch is working on.
      //
      // The join itself is the shell's (see loadRouteJoin there), because two
      // components read it and one read serves both. These proxy it rather than
      // hold it, so a Views tab already open has warmed the chips here and the
      // reverse, and neither pane fetches a manifest the other has.
      get routeManifest(){ return window.__app?.routeManifest || null; },
      get routeBranchFiles(){ return window.__app?.routeBranchFiles || []; },
      loadRouteJoin(force){ return window.__app?.loadRouteJoin?.(force) ?? Promise.resolve(); },

      // 🌿 for a branch named by owner/repo, the absolute address. It was
      // called branchPageUrl until 2026-08-19, which is also the name of the
      // (row, branch) form 600 lines below, and a duplicate key in one object
      // literal is not an overload: the later definition simply won, so a
      // caller passing a repo string had it read as a session row, found no
      // repos array, and emitted ../branch.html with no address on it at all.
      // Two arities, two names.
      branchPageFor(repo, branch){
        return 'https://mehrlander.github.io/web-tools/pages/branch.html'
             + '#gh=' + repo + '@' + branch;
      },

      // The 🥏 render for a guide a SESSION touched. The record stores a path
      // prefixed by its checkout ("web-tools/pages/guides/x.html"), so the repo
      // is resolved off the row's own `repos` the way branchPageUrl does, and
      // the guide is addressed at the branch the session was on: a guide read
      // at the moment it was written is the version that session produced, not
      // whatever main holds now. Falls back to the default branch when the row
      // names no branch, which is the merged case.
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
      sessionFileUrl(row, path){
        const slash = String(path || '').indexOf('/');
        if (slash < 0) return '';
        const name = path.slice(0, slash), rel = path.slice(slash + 1);
        const full = this.entries.find(e => e.repo.endsWith('/' + name));
        if (!full || !rel) return '';
        const entry = (row.repos || []).find(x => x.name === name);
        const ref = entry && entry.branch ? entry.branch : this.defOf(full.repo);
        return window.RepoAddress.github.blob(full.repo, ref, rel);
      },

      guideRenderFor(row, path){
        const slash = String(path || '').indexOf('/');
        const name = slash < 0 ? '' : path.slice(0, slash);
        const rel = slash < 0 ? path : path.slice(slash + 1);
        const entry = (row.repos || []).find(x => x.name === name);
        const full = this.entries.find(e => e.repo.endsWith('/' + name));
        if (!full) return '';
        const at = entry && entry.branch && entry.branch !== 'main' ? '@' + entry.branch : '';
        return 'https://mehrlander.github.io/web-tools/pages/toss-render.html'
             + '#gh=' + full.repo + at + ':' + rel;
      },

      // ── The scope: which repos a session stood in ────────────────────────
      // A record names the repos it worked in, so the row can say what a
      // session's scope WAS. It is a FACT and nothing else. An act to go with
      // it, starting another session in the same place, was tried here as two
      // marks on 2026-09-06 and came off the same day, then lived on the
      // session detail page as a microphone until 2026-10-22, when it went
      // unused and came off there too.
      //
      // THE SCOPE IS WHERE THE SHELL STOOD, which is narrower than what was
      // attached to the session. repos_from(cwds) in the recorder says so in
      // its own docstring: an absolute-path Read or Edit and `git -C` never
      // move the cwd, so a checkout worked entirely that way leaves no trace.
      // The chips carry that caveat in their title, because a scope read off
      // the narrower field carries the omission with it.
      //
      // Note what does NOT limit this. `branches` drops any repo sitting on the
      // default branch, which is why a branch-keyed reading of a session loses
      // the repos it only read from; `repos` keeps them, so these chips are the
      // fuller list and the branch tiles below are the narrower one.
      // TWO FIELDS, ONE STRIP, and the reader is told which is which. `attached`
      // (record schema 8) is the container's repo list and is the honest scope;
      // `repos` is where the shell actually stood and is the only field an older
      // record has. So the strip is their union, `repos` supplying the branch
      // and the share, and a repo present in one and not the other says
      // something true either way: attached but never entered, or entered on a
      // record too old to have the wider list.
      //
      // An empty `attached` means "this record cannot say", never "nothing was
      // attached": records are never revisited, so every row written before
      // schema 8 stays empty forever and `repos` is all it will ever have.
      sessionRepoRows(row){
        // Folded through sessionRepoName, so a renamed folder and its repo are
        // one mark; the first entry by name keeps its branch and position.
        const worked = new Map();
        for (const x of row?.repos || []) {
          const n = this.sessionRepoName(x);
          const had = worked.get(n);
          worked.set(n, had ? { ...had, lines: (had.lines || 0) + (x.lines || 0) } : x);
        }
        const attached = (row?.attached || []).map((n) => this.sessionRepoName({ name: n }));
        const names = [...new Set([...attached, ...worked.keys()])].sort();
        return names.map((name) => {
          const x = worked.get(name);
          const full = this.entries.find((e) => e.repo.endsWith('/' + name));
          return {
            name,
            branch: x ? (x.branch || '') : '',
            lines: x ? (x.lines || 0) : 0,
            // Only meaningful where the record carries the wider list at all.
            idle: attached.length > 0 && !x,
            slug: full ? full.repo : '',
            // Position against main, where the row carries it (record schema
            // 13, row version 23). sessionRepoPosition phrases it.
            ...(x && 'base' in x ? {
              base: x.base, behind_main: x.behind_main, ahead_base: x.ahead_base,
            } : {}),
          };
        });
      },

      // One repo's line in the scope strip. `lines` is transcript lines seen
      // while that checkout was the working directory, so it is a share of the
      // session rather than a measure of the repo, and it is phrased that way.
      sessionRepoNote(r){
        const bits = [r.name];
        if (r.branch) bits.push('on ' + r.branch);
        if (r.lines) bits.push(r.lines + ' transcript lines ran here');
        const pos = this.sessionRepoPosition(r);
        if (pos) bits.push(pos);
        // The one thing the union can say that neither field could alone.
        if (r.idle) bits.push('attached, but never the working directory');
        if (!r.slug) bits.push('no repository of that name in the estate');
        return bits.join(' · ');
      },

      // Where a checkout sat against main when the record was last written,
      // in git's own words for the two counts: "3 ahead, 5 behind main (base
      // a1b2c3d)". `behind` is measured against main as that checkout last
      // fetched it, and the recorder never fetches, so it is a floor; the
      // phrase reports the counts rather than saying "up to date". A row from
      // a record before schema 13 has no `base` key and gets nothing. A null
      // base is git asked and unable to answer, and says so, so a session that
      // was measured does not read like one that was not.
      sessionRepoPosition(r){
        if (!r || !('base' in r)) return '';
        if (!r.base) return 'no merge base with main found';
        const n = (v) => (Number.isInteger(v) ? v : '?');
        return n(r.ahead_base) + ' ahead, ' + n(r.behind_main) + ' behind main (base ' + r.base + ')';
      },

      // The body of the title-tip when hovering or tapping an icon in the scope
      // strip. data-title-tip-lead supplies the repo name, so this carries the
      // details without repeating the lead.
      sessionRepoTip(r){
        const bits = [];
        if (r.branch) bits.push('on ' + r.branch);
        if (r.lines) bits.push(r.lines + ' transcript lines ran here');
        const pos = this.sessionRepoPosition(r);
        if (pos) bits.push(pos);
        if (r.idle) bits.push('attached, but never the working directory');
        if (!r.slug) bits.push('no repository of that name in the estate');
        return bits.length ? bits.join(' · ') : 'attached checkout';
      },

      // ── Chats ────────────────────────────────────────────────────────────
      // Its own component since 2026-12-14 (chats-view.js). The pane registers
      // itself here on mount, so the pill count and Show all reach its rows.
      chatsSeen: false,
      chatsAttached: false,
      attachChats(pane){ chatsPane = pane; this.chatsAttached = true; },
      attachRepos(pane){ reposPane = pane; },
      // The age pill's fragment (agePill above), for the Repos pane's account
      // bar: one builder for the three panes that draw it.
      agePill(...args){ return agePill(...args); },

      branchRoutes(row){
        const m = this.routeManifest, known = this.routeBranchFiles;
        if (!window.routeActivity || !m || !row) return null;
        if (row.repo !== ROUTES_REPO) return null;
        const entry = known.find(b => b.repo === row.repo && b.name === row.name);
        if (!entry) return null;
        const r = window.routeActivity.routesTouched(m, entry.files);
        if (!r.on.length && !r.near.length) return null;
        // The REF, carried onto the chip. Without it a chip said "this branch is
        // working on Stage" and then walked the page you are already on to
        // Stage, which is main: the branch dropped at the one moment it was the
        // point. A toss of the app at a commit runs the branch's own bundle,
        // so the chip now opens the view on the branch's code.
        //
        // A SHA and not the branch name, for the reason branch-brief's tipRef
        // gives: the toss hands the ref to the app as `use=`, which is
        // interpolated straight into a raw.githubusercontent path, and every
        // branch here has a slash in its name. Where the crawl
        // has no tip, the chip keeps the in-shell navigation it always had
        // rather than minting an address that may not resolve.
        const ref = row.sha || '';
        const aim = (rt) => ({ ...rt, url: ref ? window.routeActivity.viewUrl(rt, ref) : '' });
        return { on: r.on.map(aim), near: r.near.map(aim) };
      },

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

      // The same chips for a SESSION: every page its branches changed, folded
      // into one strip and deduplicated, since two branches of one session
      // working the same framed view resolve to one address.
      //
      // The list pane does not use this and should not: a session card draws
      // its branch tiles, and each tile carries its own chips where the reader
      // can see which branch they belong to. The DETAIL draws no tiles, so this
      // is what the strip there is built from.
      sessionPages(row){
        const out = [], seen = new Set();
        for (const b of this.sessionBranchesById.get(row?.id) || []){
          for (const t of this.branchPages(b)){
            if (seen.has(t.url)) continue;
            seen.add(t.url);
            out.push(t);
          }
        }
        return out;
      },

      // record id -> the branch rows placed under it, off the one join the pane
      // already makes. Rebuilt per read like sessionTree itself, so it is for
      // the deck's per-slide mount rather than for a list row's render.
      get sessionBranchesById(){
        const m = new Map();
        for (const n of this.sessionTree.nodes){
          if (n.kind === 'record') m.set(n.id, n.children);
        }
        return m;
      },

      // What the row's `+N shared` chip says on hover, folded in the kit so this
      // pane and branch-brief's Look row cannot word the same fact differently.
      nearRoutesNote(row){
        return window.routeActivity?.nearNote?.(this.branchRoutes(row)?.near) || '';
      },
      get sessionsBusy(){ return !!(window.__app?.sessionsRefreshing || window.__app?.activityGroupRefreshing); },

      // The scopes. Time-based, because how recently a session ran is the axis a
      // scan opens with. A Snagged scope (sessions with a failing tool call)
      // sat among them until 2026-11-16, when the owner found it no help; the
      // amber failure count on each row is where that reading stays.
      //
      // It read "a session has no state to be in: it ran" until 2026-08-28, and
      // that premise is gone: a session closes in a state and the row now draws
      // it. But the state is a SECOND axis rather than another scope, because
      // the question it answers is "in this window, which of these still want
      // me", and a scope row is single-select. It gets its own chips below,
      // on the repo filter's contract.
      // ── The scope group's icons, and the width they add up to ───────────
      // A calendar holding what the window is: 1, 3 or 7 for that many days, an
      // asterisk for all of them. Drawn on Phosphor's own 256 grid, a little
      // lighter than its regular weight since they are drawn large, in strokes
      // rather than text, so they sit beside Phosphor's icons and do not
      // depend on a font. A listed set keeps its
      // Phosphor bookmark.
      SCOPE_GLYPH: {
        // Each mark is centred on the page, the rectangle, whose middle is
        // y=130. Centred under the binding clips, as they first were, they
        // sat visibly low (the owner, 2026-11-16).
        day: '<path d="M108 108l22-14v74"/>',
        three: '<path d="M104 94h48l-26 30a22 22 0 1 1-22 30"/>',
        week: '<path d="M100 94h56l-34 74"/>',
        all: '<path d="M128 98v64M100 114l56 32M156 114l-56 32" stroke-width="15"/>',
      },
      scopeIcon(s, px = 24){
        const glyph = this.SCOPE_GLYPH[s.key];
        // Phosphor's own icon, sized by a utility: the two sizes are the two
        // this is called with, the button's and the menu row's.
        if (!glyph) return '<i class="ph leading-none ' + (px === 20 ? 'text-xl ' : 'text-2xl ') + s.icon + '"></i>';
        return '<svg viewBox="0 0 256 256" width="' + px + '" height="' + px + '" fill="none" stroke="currentColor" stroke-width="14" '
          + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
          + '<rect x="40" y="44" width="176" height="172" rx="14"/><path d="M176 24v36M80 24v36"/>' + glyph + '</svg>';
      },
      // Where the timeline starts, measured from a card's content edge. The
      // lane has no left padding, so the timeline starts at the 34px slot
      // (24px of icon, 10px for the badge to hang over) plus the row's 16px
      // gap; a card's content starts 16px in (its border and padding), so its
      // rail is set in by the 50 less those 16.
      scopeGutter: 34,
      // The badge holds four characters, so a count past 999 goes to "1.2k".
      scopeCount(n){ return n > 999 ? (n / 1000).toFixed(1) + 'k' : String(n); },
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
          note: 'Every session record the crawl has folded in.' },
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
      get sessionRailSpan(){
        const b = this.railNow || Date.now();
        const s = this.activeSessionScope;
        const days = this.SCOPE_DAYS[s] || 0;
        const nodes = days ? null : this.sessionNodes;
        const key = s + '|' + b + '|' + this.sessionDiscussion + '|' + this.discussionRevision + '|'
                  + (nodes ? nodes.length + '|' + (nodes[0]?.id || '') : '');
        if (railSpan && railSpan.k === key) return railSpan.v;
        let a = b - (days || 1) * 864e5;
        if (!days) {
          let oldest = 0;
          for (const n of nodes) {
            const t = Date.parse(n.row?.started || '');
            if (Number.isFinite(t) && (!oldest || t < oldest)) oldest = t;
          }
          if (oldest && oldest < b) a = oldest;
        }
        const v = { a, b, ms: Math.max(b - a, 1), days };
        railSpan = { k: key, v };
        return v;
      },
      // What the span is, in words, for the note on every rail. The chips say
      // it too; a tooltip that made the reader look back up at them would be
      // half a sentence.
      get sessionRailWord(){
        const s = this.activeSessionScope;
        return s === 'day' ? 'the last 24 hours'
             : s === 'three' ? 'the last 3 days'
             : s === 'week' ? 'the last 7 days'
             : s === 'month' ? 'the last 30 days'
             : 'the listed range';
      },
      // ── The day lane, drawn ONCE above the list ──────────────────────────
      // A rail built from timestamps answers "how much" and never "when": forty
      // marks over a week is a density, and the same forty with the days drawn
      // under them is a Tuesday. It is the State view's day lane, hoisted from
      // beside one rail to above a list of them, which is what makes one copy
      // serve every row: the rails share a span AND a left edge, so a capsule
      // sits under the same hours on all of them.
      //
      // CAPSULES IN THEIR OWN LANE, never a rule inside a rail. A vertical line
      // in one of these boxes is what a tick is, and every attempt at drawing a
      // boundary that way has read as more events.
      get sessionRailDays(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return [];
        const out = [];
        const start = new Date(sp.a); start.setHours(0, 0, 0, 0);
        let t = start.getTime();
        // The bound is a guard, not a policy: All over a year would draw 365
        // hairlines, and a lane that dense is a solid bar saying nothing.
        for (let k = 0; t < sp.b && k < 200; k++) {
          const next = new Date(t); next.setDate(next.getDate() + 1);
          const lo = Math.max(t, sp.a), hi = Math.min(next.getTime(), sp.b);
          if (hi > lo) out.push({ k, a: ((lo - sp.a) / sp.ms) * 100,
                                     b: ((hi - sp.a) / sp.ms) * 100 });
          t = next.getTime();
        }
        return out;
      },
      // The lane's left label. The right end is always now and is labelled as
      // such, since "now" is the one end a reader should never have to date.
      get sessionRailFrom(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return '';
        const d = new Date(sp.a);
        return sp.days === 1 ? d.toLocaleTimeString([], { hour: 'numeric' })
                             : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      },
      // ── One row's marks ──────────────────────────────────────────────────
      // A beat is minutes off the row's own `started` (repo-sessions-cache,
      // beatsOf), so the placement is one multiply and the row carries no
      // timestamps of its own.
      //
      // OUT OF WINDOW IS DROPPED, NOT CLAMPED. Clamping would stack a long
      // session's whole first day on the left edge and draw a burst that never
      // happened, which is the one thing a density rail must not invent.
      // The drawn turns, each carrying WHERE it goes, WHEN it was, and WHICH
      // turn of the session it is. That last field is the one that costs
      // nothing here and cannot be recovered downstream: the rail drops turns
      // that fall before the window, so the third mark on screen is not the
      // third turn of the session, and a note built from the mark's position
      // in the drawn list would number them wrong on exactly the rows where
      // the numbering matters.
      railTurns(row){
        const sp = this.sessionRailSpan;
        const t0 = Date.parse(row?.started || '');
        if (!sp.ms || !Number.isFinite(t0) || !Array.isArray(row?.beats)) return [];
        const out = [];
        row.beats.forEach((m, i) => {
          const at = t0 + m * 60000;
          const p = ((at - sp.a) / sp.ms) * 100;
          if (p >= 0 && p <= 100) out.push({ p, at, i });
        });
        return out;
      },
      // Just the positions, for the markup. One definition of which turns are
      // drawn, so the marks and the notes over them cannot disagree.
      sessionRailTicks(row){ return this.railTurns(row).map(t => t.p); },
      // The session's own extent on the shared hairline, as an inline style.
      // A floor of 0.2% so a twenty-minute session on a thirty-day span is
      // still a visible object rather than a rounding error: the width is
      // there to say WHERE, and a mark too small to see says nothing at all.
      //
      // DASHED WHERE THE ROW IS BEHIND. A row summarised before version 22 has
      // no beats, so its rail would be an empty segment sitting among full
      // ones, which reads as "this session said nothing". The dash says the
      // detail is missing rather than absent, and the note names the fix.
      sessionRailSeg(row){
        const sp = this.sessionRailSpan;
        const a = Date.parse(row?.started || '');
        if (!sp.ms || !Number.isFinite(a)) return '';
        const last = Date.parse(this.sessionLastAt(row) || '');
        const b = Number.isFinite(last) && last > a ? last : a;
        const l = Math.max(0, ((a - sp.a) / sp.ms) * 100);
        const r = Math.min(100, ((b - sp.a) / sp.ms) * 100);
        if (r <= 0 || l >= 100) return '';
        const dash = Array.isArray(row?.beats) ? ''
          : ';background-color:transparent;background-image:'
            + 'repeating-linear-gradient(90deg,currentColor 0 2px,transparent 2px 5px)';
        return 'left:' + l + '%;width:' + Math.max(r - l, 0.2) + '%' + dash;
      },
      // ── WHAT A ROW'S RAIL SAYS, and what it no longer says ──────────────
      //
      // The rail used to carry ONE note for the whole row: how many turns it
      // held and how many fell outside the window. It fired wherever the
      // pointer sat on the rail, so the answer to "what is this mark" was a
      // paragraph about the row, which is a reasonable thing to want and not
      // the thing being pointed at. Reported as "I'm not sure exactly what
      // that tooltip is associated with", which is the right reading: it was
      // associated with the rail, and a reader hovering a mark is asking about
      // the mark.
      //
      // So the note per turn is below, and the only thing left on the rail
      // itself is the case with no turns to ask about.
      railStaleNote(row){
        return Array.isArray(row?.beats) ? ''
          : 'This row was summarised before turn times were carried (row version 22), '
          + 'so its rail shows when the session ran and not when it spoke. '
          + 'Refresh this pane to fill it in.';
      },
      // ONE TURN, and what it SAID. A note that gave the turn's number and then
      // reported that the rest were not shown told a reader nothing they came
      // for: the question a mark raises is what happened here, and an ordinal
      // plus a disclaimer answers neither half of it.
      //
      // So the ordinal and the clock move to the lead line, where they orient
      // without taking the body, the body carries the turn's own opening, and
      // the clipping is one parenthetical instead of a sentence. The number is
      // still the turn's index in the SESSION rather than in what the rail
      // drew, so a clipped row's first mark reads "Turn 34 of 68".
      railTurnNote(row, t){
        const beats = Array.isArray(row?.beats) ? row.beats : [];
        const sp = this.sessionRailSpan;
        const t0 = Date.parse(row?.started || '');
        const clipped = beats.some(m => t0 + m * 60000 < sp.a);
        const said = this.railTurnHead(row, t);
        return {
          when: 'Turn ' + (t.i + 1) + ' of ' + beats.length + ' \u00b7 ' + this.railWhen(t.at),
          note: (said || 'No text for this turn in the row.')
              + (clipped ? '\n(earlier turns out of range)' : ''),
        };
      },
      // The turn's own opening, off what the row already carries. replyTurns is
      // the row's transcript as the exchange card reads it: the opening ask,
      // the scroll back, the closing reply, each already headed by the cache.
      // Nothing new is fetched or stored for this; the marks read the list the
      // card beside them reads.
      //
      // JOINED ON THE CLOCK, NOT ON POSITION, and the row's own shape is why.
      // fullTurns drops the first prompt, which replyTurns puts back as the
      // ask, and it collapses a RUN of attachments into ONE entry: 653
      // image-only prompts across the store fall into 299 runs, 142 of them
      // holding two or more and the longest thirteen. `beats` counts every
      // prompt. So the nth user entry is not the nth beat on any session where
      // somebody dropped two screenshots into one message, and an index join
      // would put another turn's words under this mark on exactly those rows.
      //
      // What both sides carry is a clock. A beat is minutes off `started` and
      // beatOf rounds, so the instant reconstructs to within thirty seconds;
      // every entry carries `ts`, the UTC clock the cache slices off its
      // timestamp. Matching the minute, within one for the rounding, is the
      // join.
      //
      // AND IT DECLINES RATHER THAN GUESSES. An exact minute wins outright; a
      // near miss only counts when it is the only one. Two turns a minute apart
      // resolve to nothing, and so does a row whose turns were never cached. A
      // mark with no text says so in one line, which is worth more than a
      // confident line of somebody else's words.
      railTurnHead(row, t){
        const said = this.replyTurns(row).filter(x => x.role === 'user');
        if (!said.length) return '';
        const d = new Date(t.at);
        const want = d.getUTCHours() * 60 + d.getUTCMinutes();
        const off = (x) => {
          const m = /^(\d\d):(\d\d)/.exec(String(x.ts || ''));
          if (!m) return Infinity;
          const gap = Math.abs((+m[1] * 60 + +m[2]) - want);
          return Math.min(gap, 1440 - gap);
        };
        const exact = said.filter(x => off(x) === 0);
        const hit = exact.length === 1 ? exact[0]
                  : exact.length ? null
                  : (said.filter(x => off(x) <= 1).length === 1
                      ? said.find(x => off(x) <= 1) : null);
        // Flattened before it is headed, so the sentence splitter sees prose.
        // The cache heads the RAW markdown, which is right for a card that
        // renders it and wrong for a note that cannot: unflattened, the opening
        // ask on one row here reads as an asterisk, a bracketed title and a URL.
        const md = this.flattenMd(hit?.md).trim();
        if (!md) return '';
        return window.RepoSessionsCache?.head?.(md, RAIL_HEAD)?.text || md.slice(0, RAIL_HEAD);
      },
      // ── THE LANE'S OWN MARKS: every listed session's turns, summed ────────
      //
      // A row's rail answers "when did THIS session speak". Stacked, the rails
      // already answer "when did anything speak", but only to a reader willing
      // to run an eye down 298 rows and add them up, and the rows below the
      // fold are not on screen to be added. This is that sum drawn once, in the
      // lane the rails are already aligned to, so the top of the pane says
      // where the work fell before a single row is read.
      //
      // THE SPAN AND THE DROP RULE ARE THE ROWS', unchanged. Same window, same
      // left edge, same refusal to clamp a turn that fell before it, so a mark
      // here sits directly above the row marks it is made of. A reader can draw
      // a vertical line down the pane and it means one instant the whole way.
      //
      // BINNED, and the bin is the honest part of it. One div a turn is six to
      // eighteen thousand nodes on Month, and at the lane's own resolution most
      // of them land on a pixel another one already covers: two marks a pixel
      // apart ARE one mark. So the strip is cut into RAIL_BINS columns and an
      // occupied column draws one mark, which is what the overlap would have
      // drawn anyway. What a bin cannot show is how many turns it holds, and
      // nothing here scales a mark to say so, on the rule the row rails keep:
      // the count is in the note, and the exact reading is the row's own rail
      // an inch below. At 240 columns a Day column is six minutes and a Month
      // column is three hours, which is finer than the lane is wide either way.
      //
      // A MARK KNOWS WHOSE TURNS IT IS. That is the whole reason to draw it
      // rather than a histogram: a burst at the far left of Month is visible
      // from the top of the list and eleven flicks away from the row that made
      // it, and the mark carries both the names and the tap that goes there.
      get sessionRailAll(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return [];
        // THE KEY IS BUILT FROM O(1) READS ONLY, which is the point of it. The
        // obvious key is the node list, and reading sessionNodes to build it
        // costs 1.7ms on 300 rows: cheap next to the 44ms fold, and still a
        // tenth of the main thread at pointermove rates. So the key asks the
        // cheap questions instead, every one of which changes when the fold
        // would: the span, how many rows the cache holds, when it was crawled,
        // and each narrowing the pane applies. The RAW filter fields rather
        // than the resolved ones, since those two resolve through folds of
        // their own and a raw field that resolves to the same value only costs
        // a miss, never a wrong answer.
        //
        // What it does not catch is a row healed IN PLACE under an unchanged
        // crawl stamp. railSpan takes the same exposure and for the same
        // reason; a refresh moves the stamp and settles it.
        const key = [sp.a, sp.b, this.allSessionRows.length, this.sessionsGeneratedAt,
                     this.activityQuery, this.sessionDiscussion, this.discussionRevision,
                     this.sessionRepoFilter, this.sessionStateFilter,
                     this.sessionScope, window.__app?.sessionListSpec || '', this.sessionTopic].join('|');
        if (railAll && railAll.k === key) return railAll.v;
        const bins = new Map();
        for (const n of this.sessionNodes){
          const r = n.kind === 'record' ? n.row : null;
          const t0 = Date.parse(r?.started || '');
          // A stub has no record and a row summarised before version 22 has no
          // beats. Neither is drawn and neither is invented; the lane's own
          // note counts the second kind, since a reader comparing the strip to
          // the rows below would otherwise find marks missing with no reason.
          if (!Number.isFinite(t0) || !Array.isArray(r?.beats)) continue;
          for (const m of r.beats){
            const at = t0 + m * 60000;
            const p = ((at - sp.a) / sp.ms) * 100;
            if (p < 0 || p > 100) continue;
            const k = this.railBin(p);
            let b = bins.get(k);
            if (!b){ b = { k, n: 0, at, by: new Map() }; bins.set(k, b); }
            b.n++;
            if (at < b.at) b.at = at;
            b.by.set(n.key, (b.by.get(n.key) || 0) + 1);
          }
        }
        const name = new Map(this.sessionNodes.map(n =>
          [n.key, (n.row ? this.sessionLabel(n.row) : '') || n.id]));
        const v = [...bins.values()].sort((a, b) => a.k - b.k).map(b => {
          // Loudest session first, so the tap goes where most of the mark came
          // from rather than wherever the iteration happened to start.
          const by = [...b.by.entries()].sort((x, y) => y[1] - x[1]);
          const shown = by.slice(0, 3)
            .map(([k, n]) => (name.get(k) || k) + (n > 1 ? ' ×' + n : ''));
          const rest = by.length - shown.length;
          return {
            k: b.k,
            // The bin's centre, not its left edge: the mark is two pixels
            // wide and pulled one pixel left, so centring it on the column
            // keeps a lone turn under the minute it happened at.
            p: ((b.k + 0.5) / RAIL_BINS) * 100,
            n: b.n,
            key: by[0][0],
            when: this.railWhen(b.at, sp),
            note: b.n + (b.n === 1 ? ' user turn' : ' user turns') + ' here, from '
                + shown.join(', ') + (rest ? ' and ' + rest + ' more' : '')
                + '. Tap to scroll to ' + (name.get(by[0][0]) || by[0][0]) + '.',
          };
        });
        railAll = { k: key, v, by: new Map(v.map(m => [m.k, m])) };
        return v;
      },
      // The strip's own note, carried by the label row under it: what the marks
      // are a sum of, and what could not be summed. Kept inside the title-tip kit's
      // six-line box, which it overran on the first draft and which the kit
      // says out loud in the console: a note that has to scroll is a card.
      get sessionRailAllNote(){
        const rows = this.sessionNodes.filter(n => n.kind === 'record' && n.row);
        const behind = rows.filter(n => !Array.isArray(n.row.beats)).length;
        const n = this.sessionRailAll.reduce((a, m) => a + m.n, 0);
        return n + ' user turns from ' + rows.length + ' sessions, across '
             + this.sessionRailWord + '. Tap a mark to reach its session.'
             + (behind ? ' ' + behind + (behind === 1 ? ' row predates turn times and adds'
                                                     : ' rows predate turn times and add')
                       + ' nothing here.' : '');
      },
      // One instant, at the precision the span earns. Day is a clock time,
      // because every mark on it is today and the date would be furniture;
      // anything wider needs the day as well or "3:40 PM" names thirty of them.
      //
      // THE SPAN IS A PARAMETER for the fold's sake. Under All or a
      // set the span has no window, so reading it rescans the whole node list
      // to find the oldest; the fold called this once a mark, about 700 times
      // on All, and spent 6.9s of main thread on 889 sessions (measured
      // 2026-09-24, after the Activity query began lifting to All and froze
      // the page on the first keystroke). A caller holding the span passes it.
      railWhen(at, sp = this.sessionRailSpan){
        const d = new Date(at);
        const clock = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        return sp.days === 1 ? clock
          : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + clock;
      },
      // WHICH COLUMN A PERCENT IS IN, and the only definition of it. Both lanes
      // call this: the strip to fold turns into marks, and every row tick to
      // stamp the column it belongs to. That is what makes the linked highlight
      // true rather than approximately true, and it is the reason this is a
      // method on the component and not a line inside the fold, where the rows
      // could not have reached it and would have grown a second copy.
      railBin(p){
        return Math.min(RAIL_BINS - 1, Math.max(0, Math.floor((p / 100) * RAIL_BINS)));
      },
      // Which mark the pointer is resolved to, or null. Reactive, because two
      // things still read it: the cursor the tip anchors to, and what a tap or
      // an Enter jumps to. The marks themselves no longer do; the highlight is
      // the stylesheet rule above, for the reason given there.
      railHover: null,
      // Pointer to mark. A linear scan over at most RAIL_BINS entries, which is
      // cheaper than the layout read above it, so there is nothing to memoise.
      //
      // The tip is opened by hand rather than left to title-tip.js's delegation,
      // which fires on pointerover and would see one element for the whole
      // strip and open once. Reopened only when the mark CHANGES: open() rebuilds
      // and repositions the panel, and doing that on every pointermove is a
      // layout thrash for a tip that has not changed a character.
      railTrack(ev){
        if (!ev){ this.railHover = null; railHot(null); railNoteSoon(null); return; }
        const marks = this.sessionRailAll;
        const pct = this.railPct(ev);
        if (!marks.length || pct === null) return;
        let best = marks[0];
        for (const m of marks) if (Math.abs(m.p - pct) < Math.abs(best.p - pct)) best = m;
        if (this.railHover?.k === best.k) return;
        this.railAt(best);
      },
      // THE SAME GESTURE ON A ROW'S OWN RAIL, and it lights the strip. Every
      // tick a row draws has a column on the strip by construction: the strip
      // sums THESE rows, under the same window and the same drop rule, so a
      // turn the row placed is a turn the strip counted. Hovering one therefore
      // always has something to light up there, which is the whole point of
      // pointing it out.
      //
      // NO TIP OPENS FROM HERE, deliberately. The pointer is down in a row and
      // the tip it would open is anchored to the strip at the top of the pane,
      // which is a panel appearing somewhere the reader is not looking. The
      // row's rail keeps its own summary tip, which title-tip.js opens from the
      // container as it always has; the identification of ONE turn is the
      // strip's job, where the pointer is next to the answer.
      rowRailTrack(ev, row){
        const turns = this.railTurns(row);
        const pct = this.railPct(ev);
        if (!turns.length || pct === null) return;
        let best = turns[0];
        for (const t of turns) if (Math.abs(t.p - pct) < Math.abs(best.p - pct)) best = t;
        // THE NOTE IS ANCHORED IN THIS ROW, at the mark it describes. The first
        // draft reused the strip's cursor and therefore opened nothing from
        // here, on the argument that a panel at the top of the pane is a panel
        // where the reader is not looking. That argument was right and the
        // conclusion was not: the answer is a cursor per rail, not no note.
        //
        // Set imperatively rather than through a binding, because every row in
        // an x-for would otherwise need its own reactive hover state and the
        // handler already holds the element the pointer is over. x-ref cannot
        // do it either: refs inside x-for collide.
        const cur = ev.currentTarget.querySelector('[data-rail-cursor]');
        if (cur) {
          const { when, note } = this.railTurnNote(row, best);
          if (cur.getAttribute('data-title-tip') !== note || cur.style.left !== best.p + '%') {
            cur.style.left = best.p + '%';
            cur.setAttribute('data-title-tip-lead', when);
            cur.setAttribute('data-title-tip', note);
            railNoteSoon(cur);
          }
        }
        const k = this.railBin(best.p);
        if (this.railHover?.k === k) return;
        const m = this.railMarkAt(k);
        if (m) this.railAt(m, false);
      },
      // The strip's mark for one column. Off the memo's own index rather than a
      // scan, since this runs per pointermove and the strip can hold a thousand
      // marks.
      railMarkAt(k){
        const marks = this.sessionRailAll;
        return railAll?.by?.get(k) || marks.find(m => m.k === k);
      },
      // Pointer x as a percent of whatever it is over. The two lanes share a
      // span and a left edge, so one reading serves both and neither can drift
      // on how a pointer becomes a position.
      railPct(ev){
        const box = ev?.currentTarget?.getBoundingClientRect();
        if (!box?.width) return null;
        return ((ev.clientX - box.left) / box.width) * 100;
      },
      // The same strip by keyboard, which the pointer path cannot serve: the
      // marks are not focusable and must not be, since 240 tab stops across one
      // strip is worse than none. Arrow keys step, Enter jumps, and the note
      // opens the same way, so a keyboard reader gets the identification a
      // hover gets rather than only the jump.
      railStep(d){
        const marks = this.sessionRailAll;
        if (!marks.length) return;
        const i = this.railHover ? marks.findIndex(m => m.k === this.railHover.k) : -1;
        this.railAt(marks[Math.max(0, Math.min(marks.length - 1, i + d))] || marks[0]);
      },
      // Settle on one mark: light its column in both lanes, and open the note
      // over it unless the caller came from a row (see rowRailTrack).
      //
      // The cursor has to take the new text BEFORE the panel opens, or the
      // panel is positioned for the new mark and reads the old one's note;
      // hence the tick. The highlight needs no tick, since it is a stylesheet
      // write rather than a render.
      railAt(m, note = true){
        this.railHover = m;
        railHot(m?.k);
        if (!note) return;
        // The cursor has to take the new text BEFORE the panel opens, or the
        // panel is positioned for the new mark and reads the old one's note.
        // The rest above covers that on its own, since a tick is long settled
        // by 140ms; the nextTick is kept so the ordering does not depend on the
        // dwell being longer than a frame.
        this.$nextTick(() => {
          if (this.railHover?.k === m.k) railNoteSoon(this.$refs.railCursor);
        });
      },
      // Which row a lane tap just landed on, for the flash below. Cleared on a
      // timer rather than on the next tap, so two taps in a row both show.
      sessionFlash: '',
      // Tap a mark, land on the session it is mostly made of. The lane is the
      // one control in this pane that can move a reader two hundred rows in a
      // single gesture, which is what it is for.
      jumpToSession(key){
        // `document`, not `this.$el`, and the difference is the whole bug this
        // line was. Inside an event handler Alpine resolves $el to the element
        // the handler sits on, which here is the strip: the row being looked
        // for is nowhere inside it, so the lookup missed, the guard below took
        // the early return, and a tap did nothing at all with no error to say
        // why. One estate mounts per page, so the document is the right scope.
        // A mark can name a session past the drawn page; draw down to it
        // first, then come back once the row exists.
        if (this.revealSessionNode(key)) return this.$nextTick(() => this.jumpToSession(key));
        const el = document.querySelector('[data-session-node="' + key + '"]');
        const pane = el && el.closest('[data-pane="estate"]');
        if (!pane) return;
        // UNDER the sticky lane, not behind it. scrollIntoView puts the row's
        // top at the container's top, which is exactly where the lane is
        // pinned, so the row the tap asked for would be the one thing the tap
        // hid. The lane's own height is read rather than assumed, since it
        // grows a line whenever the day capsules wrap.
        const lane = pane.querySelector('[data-session-lane]');
        const pad = (lane?.getBoundingClientRect().height || 0) + 8;
        const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top - pad;
        pane.scrollBy({ top, behavior: 'smooth' });
        // A flash, because the scroll lands among a page of near-identical
        // cards and "which one did I ask for" is the question it leaves.
        this.sessionFlash = key;
        clearTimeout(flashT);
        flashT = setTimeout(() => { this.sessionFlash = ''; }, 1800);
      },
      // The mirror of the line above, and the fallback is reversed for the same
      // reason theirs is not: a record missing one end still has the other, and
      // showing that beats showing nothing. Defined here rather than in the
      // cache because nothing else asks for it yet; lastAt lives in the kit so
      // the view and the crawl cannot drift on what "newest" means, and there
      // is no second reader of "oldest" to drift with. Move it there when one
      // appears.
      sessionFirstAt(r){
        return String(r?.started || r?.ended || '');
      },
      // LAST ACTIVE, not started, and the difference is three rows on a normal
      // day here: a session that opened 26 hours ago and was worked ten minutes
      // ago belongs in Day, and reading `started` dropped it out of every scope
      // narrower than the one its first turn fell in.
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
      // Ids the list names that this crawl has no row for, so the pane can say
      // how much of the link it is actually showing.
      get sessionListMissing(){
        if (!this.sessionListActive) return [];
        const have = new Set(this.sessionTree.nodes.map(n => n.id));
        return this.sessionListIds.filter(id => !have.has(id));
      },
      // Ids the list names that the crawl does have but the search, the topic or
      // a repo or state chip leaves off screen. The chips count within the list,
      // so a narrowing is visible there; a search is not, and this says so.
      get sessionListHidden(){
        if (!this.sessionListActive) return [];
        const have = new Set(this.allSessionRows.map(r => r.id));
        const shown = new Set(this.sessionRows.map(r => r.id));
        return this.sessionListIds.filter(id => have.has(id) && !shown.has(id));
      },
      SESSION_LIST_SCOPE: { key: 'list', label: 'Listed', icon: 'ph-bookmarks-simple',
        note: 'The sessions this address lists, in the order it lists them. Every other scope is a query; this one is a list somebody chose.' },
      // Lapses to the default when `list` is lit with no list behind it, on the
      // repo and state chips' contract: a filter the pane can no longer honour
      // never leaves the list empty with nothing lit to explain why.
      get activeSessionScope(){
        const s = this.sessionScope;
        return (s === 'list' && !this.sessionListActive) ? this.SESSION_SCOPES[0].key : s;
      },
      inSessionScope(r, scope){
        if (scope === 'list') return this.sessionListIds.includes(r.id);
        if (scope === 'all') return true;
        const days = this.SCOPE_DAYS[scope] || 30;
        return Date.parse(this.sessionLastAt(r)) >= Date.now() - days * 864e5;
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
      get discussionMetadataNote(){
        if (this.discussionSessionRows === this.allSessionRows) return '';
        return 'Some indexed matches have only an ID and record date. Filters requiring session details can leave them out.';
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
      // ── The launched chips ───────────────────────────────────────────────
      // Counted over the rows the open tab draws BEFORE this filter, so a chip
      // says how many it would leave there. The row tabs count under the
      // query, the topic and the time scope, as the repo chips count under
      // the scope; Repos folds every row and Counts every row the hidden list
      // leaves, so on those two the chips count that.
      get sessionLaunchedCounts(){
        const tab = this.sessionPane;
        let rows = this.allSessionRows;
        if (tab !== 'repos') {
          const hidden = this.hiddenSessionRepos();
          if (hidden.size) rows = rows.filter(r => !this.sessionTouchesHidden(r, hidden));
        }
        if (tab !== 'repos' && tab !== 'counts') {
          const hits = this.sessionQueryHits, scope = this.activeSessionScope;
          const t = (tab === 'topics' || tab === 'topic-map') ? '' : this.sessionTopic, has = window.RepoSessionsCache?.carriesTopic;
          rows = rows.filter(r => (!hits || hits.has('r:' + r.id)) && (!t || !has || has(r, t))
                                  && this.inSessionScope(r, scope));
        }
        let launched = 0;
        for (const r of rows) if (r.launched) launched++;
        return { all: rows.length, launched, rest: rows.length - launched };
      },
      // Drawn on every tab whose rows are sessions, and only where it has two
      // options or is lit: a
      // filter with one option is furniture, and a lit one must stay in reach
      // of the reader who wants it off.
      get showLaunchedChips(){
        if (!this.authed || this.sessionsLoading) return false;
        // The Gemini tab's Latest list is read from the companions, not
        // from the session rows, so no row filter reaches it.
        if (this.sessionPane === 'gemini') return false;
        if (this.sessionLaunched) return true;
        const c = this.sessionLaunchedCounts;
        return c.launched > 0 && c.rest > 0;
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
          this.discussionError = !result.indexed ? 'No discussion index. Session details only.'
            : result.missing?.length ? result.missing.length + ' unindexed month'
              + (result.missing.length === 1 ? '.' : 's.') : '';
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
      // ── The text box, applied ────────────────────────────────────────────
      // OUTSIDE the chips, so every count on every chip row recounts against
      // what the query leaves. That is the reading a reader wants from a box
      // above a chip row: "Day 0, Week 4" then says widen the scope, where
      // counts taken off the unfiltered store would say nothing at all.
      //
      // It matches RepoSessionsCache.searchSegs, which is the cache row and
      // therefore the opening ask, the two names, and the work's vocabulary.
      // The kit owns that list because the kit owns the row shape; adding a
      // field to a row and to what a search reaches is then one edit.
      //
      // A MISSING KIT LEAVES THE LIST WHOLE. The pane can render before
      // gh.load resolves, and a filter that silently matched nothing in that
      // window would read as an empty store rather than as a loading one.
      get queriedSessions(){
        const t = this.sessionTopic, rows = this.textQueriedSessions;
        const has = window.RepoSessionsCache?.carriesTopic;
        return t && has ? rows.filter(r => has(r, t)) : rows;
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
        const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = new Set();
        for (const n of Alpine.raw(tree).nodes){
          const row = n.row && Alpine.raw(n.row);
          if (row && (match(row, q) || said.has(row.id))) { hits.add(n.key); continue; }
          const hay = [n.id || '', ...(n.children || []).flatMap(b => [b.repo || '', b.name || ''])]
            .join(' ').toLowerCase();
          if (terms.every(t => hay.includes(t))) hits.add(n.key);
        }
        hitMemo = { q, tree, hits, revision, discussion };
        return hits;
      },
      // What the query left, against what it searched. The denominator is the
      // WHOLE store rather than the open scope, which is the point: the box runs
      // outside the chips and they recount inside it, so a reader who cannot see
      // that from the chip row can read it here. Blank when nothing is typed.
      get sessionQueryCount(){
        if (!this.activityQuery.trim()) return '';
        if (this.sessionSearchPending) return 'Searching…';
        const total = this.sessionDiscussion && this.discussionQuery === this.activityQuery.trim()
          ? Math.max(this.allSessionRows.length, this.discussionSearched) : this.allSessionRows.length;
        return this.queriedSessions.length + ' of ' + total;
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
        const all = this.queriedSessions;
        const rest = this.SESSION_SCOPES.map(s =>
          ({ ...s, count: all.filter(r => this.inSessionScope(r, s.key)).length }));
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
      // Drop the list and fall back to the default scope, in one move, because
      // leaving `list=` in the address with another scope lit would keep a chip
      // on the row that the reader has finished with.
      clearSessionList(){
        window.__app?.setSessionList?.('');
        this.sessionScope = this.SESSION_SCOPES[0].key;
      },
      // An address that reproduces the list, for passing it on. The list and the
      // scope are both in the address already, so this is the current URL with
      // any single open session dropped: a list is handed over as a list.
      sessionListLink(){
        if (!this.sessionListActive) return '';
        const p = new URLSearchParams(location.search);
        p.set('view', 'sessions');
        p.set('list', this.sessionListIds.join(','));
        p.delete('session'); p.delete('card'); p.delete('pane'); p.delete('find');
        return location.origin + location.pathname + '?' + p.toString();
      },
      async copySessionListLink(){
        const url = this.sessionListLink();
        if (!url) return;
        return this.copyText(url, 'Address of this list copied');
      },
      // Repo chips off the scoped list, busiest first. A record names a repo
      // when that checkout was the session's WORKING DIRECTORY, which is
      // narrower than "worked in"; the chip's tooltip carries that caveat.
      get sessionRepos(){
        const by = new Map();
        if (this.sessionDiscussion) {
          for (const n of this.filterSessionNodes(this.sessionTree, '', '', this.activeSessionScope)) {
            const repos = new Set([...(n.row?.repos || []).map(x => this.sessionRepoName(x)),
              ...n.children.map(b => this.repoShort(b.repo))]);
            for (const repo of repos) by.set(repo, (by.get(repo) || 0) + 1);
          }
          if (this.sessionRepoFilter && !by.has(this.sessionRepoFilter)) by.set(this.sessionRepoFilter, 0);
        } else {
          for (const r of this.scopedSessions)
            for (const name of new Set((r.repos || []).map(x => this.sessionRepoName(x)))) by.set(name, (by.get(name) || 0) + 1);
        }
        return [...by.entries()]
          .map(([repo, count]) => ({ repo, count }))
          .sort((a, b) => (b.count - a.count) || a.repo.localeCompare(b.repo));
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
        const f = this.activeSessionRepo;
        if (this.sessionDiscussion) return this.filterSessionNodes(this.sessionTree, f, '', this.activeSessionScope)
          .filter(n => n.kind === 'record' && n.row).map(n => n.row);
        return f ? this.scopedSessions.filter(r => (r.repos || []).some(x => this.sessionRepoName(x) === f))
                 : this.scopedSessions;
      },
      get sessionRows(){
        const st = this.activeSessionState;
        const rows = this.repoScopedSessions;
        return st ? rows.filter(r => r.state === st) : rows;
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
      // How many rows in this scope predate the field, so the empty slots on
      // screen are explained by the pane rather than by each row's tooltip.
      // Only the rows a REFRESH would fix: a row at the current version that
      // still has no state is a session that did not close in the shape, and
      // no crawl will change that.
      get sessionsBehindState(){
        const V = window.RepoSessionsCache?.ROW_V;
        if (!V) return 0;
        return this.repoScopedSessions.filter(r => r.v && r.v !== V).length;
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
      // What the opening ask arrived with. The count is on the row and the names
      // are here, in the order the prompt carried them.
      attachLabel(row){
        const names = (row?.attachments || []);
        if (!names.length) return '';
        const n = names.length === 1 ? 'One file was' : names.length + ' files were';
        return n + ' attached to the opening ask: ' + names.join(', ');
      },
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
      // WHICH OF THE TWO IS ON SCREEN, and nothing else. Said in the tooltip
      // rather than in the layout: the distinction matters when you are
      // wondering why a name reads like a slug, and never before.
      //
      // It carried the export's date until 2026-08-28 and does not now. A date
      // here was a freshness claim reachable only by hovering one row, which on
      // a phone is not reachable at all, and it aged inside a tooltip with
      // nothing to report it. The column's age, its coverage, its source file
      // and the venue that writes it are one reading, and they are stated
      // together on the State view; this says which name you are looking at and
      // sends the other question there.
      sessionLabelNote(row){
        if (row?.light) return 'Session details are unavailable until this record is opened.';
        if (row?.assistant) return 'The title captured from ' + row.engine + ' on the Lenovo. Conversation coverage: ' + (row.capture?.state || 'unknown') + '.';
        if (row && row.title)
          return 'The session title, joined from a dated export of the Claude sidebar rather than '
               + 'read from the record. How old that export is, and how much of the store it '
               + 'covers, are on the State view.';
        if (row && row.topicTitle)
          return 'A title Gemini wrote from the session\'s prompts (state/session-topics.json in the '
               + 'registry), shown because the sidebar export does not name this session.';
        return 'Derived from the branch name; this session is not in the titles export. '
             + 'A branch slug is the title lowercased, hyphenated, and cut, so it is a prefix rather than the title.';
      },

      // ── What came of a session, as the rail already reads on a branch ────
      //
      // The rail carried ONE thing until 2026-08-27: amber where the session
      // hit a failing tool call, muted otherwise. That is a fact about how the
      // run went, and it was standing on the only 4px of colour the row has
      // while the question a reader scans this list with is what came of the
      // work. The branch tiles nested under each card already answer it, in the
      // estate's own five-state palette; the card above them said nothing.
      //
      // So the rail takes the ROLLUP of its children, in the palette every
      // branch row and every branch tile already uses (branchAccent,
      // branchTileAccent, BRANCH_STATE_MARK). Nothing new to learn: a reader
      // who knows what violet means on a branch knows what it means here, and
      // the tiles inside the card are the legend, one indent down.
      //
      // LIVE WORK OUTRANKS FINISHED WORK, which is the whole precedence. A
      // session that left one PR open and three merged is a session with
      // something still in flight, and that is what a list is scanned for.
      // Merged only after that, since most sessions here are done (329 of 398
      // branch rows on the last count), and a list where the common case is
      // loudest is a list that says nothing.
      //
      // The failure signal did not go: it moved to the FILL, which is the other
      // visual channel this pane already distinguishes ("a container states its
      // branch state on a RAIL, and a nested tile states it as a FILL"). Two
      // axes, two channels, so a snagged session that shipped reads as both at once
      // rather than one of them winning. The amber count on the control line
      // is unchanged and is where the number is.
      SESSION_OUTCOME_NOTE: {
        ready: 'Left an open pull request, ready for review',
        draft: 'Left a draft pull request open',
        merged: 'Its work shipped: every branch it left has merged',
        closed: 'Every branch it left was closed without merging',
        none: 'Left no branch with a pull request behind it',
        stub: 'Named by a branch commit trailer; no record in the sessions store',
      },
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
      sessionOutcomeNote(n){
        const s = this.sessionOutcome(n);
        const base = this.SESSION_OUTCOME_NOTE[s] || '';
        const f = n?.row?.failures;
        return f ? base + '. ' + f + ' tool ' + (f === 1 ? 'call' : 'calls') + ' failed in this session'
                 : base;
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
      // Unless a crawl IS running, in which case something is in flight and a
      // spinner is the true statement rather than the decorative one. It stops
      // when the pass ends, whether or not this row was one of the ones it
      // reached, because the claim is about the crawl and not the row.
      sessionStateSpinning(row){ return this.sessionsBusy && this.sessionRowBehind(row); },
      sessionRowBehind(row){
        const V = window.RepoSessionsCache?.ROW_V;
        return !!(V && row?.v && row.v !== V);
      },
      // Empty for a row whose reply carried no marker, and empty is a claim
      // worth making carefully: it means the session did not close in the
      // convention's shape, which is true of every record before 2026-08 and
      // of a row an older summarizer built. So the note says WHY there is
      // nothing rather than leaving a blank slot to be read as a state.
      // Still the note for the STARS panel, which has no card to open and so
      // keeps a title. The row dropped its title when the glyph became a
      // control: a title attribute and a styled card fire on one hover and say
      // different things, which is the failure the rail's legend already made.
      sessionStateNote(row){
        const s = this.SESSION_STATE[row?.state];
        if (s) return s[1] + '. The session’s own closing state, read from the last reply that carried one.';
        return this.sessionRowBehind(row)
          ? 'No closing state: this row was summarised before the field existed. A refresh reads it.'
          : 'No closing state: this session did not end a reply with one.';
      },
      // The id's tooltip, and it earns its place by putting back what the
      // swap took away: `<day>-<id>` is the record's filename, and with the
      // name now sitting between the two halves they no longer read as one
      // string. So the note says the path whole, which is also the argument
      // for keeping eight hex characters on a phone row at all.
      sessionRecordNote(row){
        const path = window.RepoSessionsCache?.pathOf?.(row) || '';
        return 'Open this session here; swipe or arrow through the list.'
             + (path ? ' Record: ' + path : '');
      },

      // What the reply card calls itself, which is a claim about FIDELITY and
      // not decoration. Two states now that the cap is gone: a schema-1-to-3
      // record never held the assistant's prose, so what comes back is the
      // recorder's 500-character tail of the final turn, and everything else
      // is the closing reply entire.
      replyLabel(row){
        return row?.replyCut === 'tail' ? 'final turn, tail only' : 'closing reply';
      },

      // ── The reply card, as a transcript ────────────────────────────────
      // The card renders through chatRender.message, the deck's own turn
      // renderer, so the two surfaces cannot drift in appearance the way the
      // hand-built version already had. What it is handed is three things in
      // one list: the opening ask, the scroll back the cache kept, and the
      // closing reply, each a {role, md, ts} the renderer already understands.
      //
      // `collapse: 0` turns off chat-render's 460px height clamp. The opening
      // ask and the scroll back are already bounded by the cache (ASK_CHARS,
      // TURN_HEAD), so clamping them would cut a short turn again and offer to
      // expand what is not there. The closing reply is unbounded here and
      // deliberately unclamped: it is the one thing the card is opened for, and
      // the card's own max-h scrolls.
      // ── The states card's turns ──────────────────────────────────────────
      // Every state this session closed a stretch of work in, chronological,
      // so the card opens on the newest and reads back the way the reply card
      // does. Rendered as assistant turns through the deck's own renderer: the
      // passage already opens with its glyph and bold lead, so no label is
      // added, which would name the state twice on every entry.
      //
      // It is NOT a transcript. What sits between two of these is the work,
      // and that is the reply card one control to the right; this is the
      // session's own account of where it kept arriving.
      stateTurns(row){
        const all = (row?.states || []);
        return all.map(([, t, ts, gap, dropped], i) => ({
          role: 'assistant', md: String(t || ''), ts: ts || '', dropped: dropped || 0,
          // What separates this state from the one above it. Absent on the
          // first, which has nothing above it to be separated from.
          gap: i ? (gap || 0) : null,
          // Where this sits in what the card holds, which for states is the
          // whole of the numbering: the header counts the states it was given,
          // so 3 of 12 is exact rather than a claim about the session.
          n: i + 1, nTotal: all.length, at: ['state', i],
        }));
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

      // ── When each turn happened, and where that puts it on the rail ───────
      // The row carries `ts`, the UTC clock with no date on it, which cannot
      // become a local time and cannot be placed on a span. The RECORD carries
      // the instant, and the card always has the record: every row in the store
      // is lean, so opening a card reads it. Where it is somehow absent the
      // turns keep their clock string and the rail spaces them evenly, which is
      // honest about the one thing it then does not know.
      //
      // INDEXED against the same window a tap uses, so a tick and the turn it
      // scrolls to cannot come apart.
      timeTurns(turns, row, rec){
        const S = window.RepoSessionsCache;
        const kept = rec && S ? S.fullTurns(rec) : null;
        const ms = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };
        for (const t of turns) {
          const [kind, i] = t.at || [];
          t.atMs = kind === 'ask' ? ms(rec?.prompts?.[0]?.at || row?.started)
                 : kind === 'reply' ? ms(S?.closingAt(rec) || row?.ended)
                 : kind === 'turn' ? ms(kept?.[i]?.at)
                 // A STATE is matched back to the reply it was parsed out of by
                 // its clock, since closingStates emits the clock and not the
                 // instant, and its tuple is read positionally in three places.
                 // Two replies landing in the same second and both closing with
                 // a state would put the tick a few pixels out, which is the
                 // whole cost of not widening that tuple.
                 : kind === 'state'
                   ? ms((rec?.replies || []).find(x => String(x.at || '').slice(11, 19) === t.ts)?.at)
                 : 0;
        }
        // The SPAN is the session's, not the card's, so the empty stretch after
        // the opening ask is where a cut front was: the rail says the card is
        // missing the middle rather than quietly closing the gap.
        const a = ms(row?.started) || turns[0]?.atMs || 0;
        const b = ms(row?.ended) || turns[turns.length - 1]?.atMs || 0;
        const span = b > a ? b - a : 0;
        turns.forEach((t, i) => {
          t.pct = span && t.atMs
            ? Math.max(0, Math.min(100, ((t.atMs - a) / span) * 100))
            : (turns.length > 1 ? (i / (turns.length - 1)) * 100 : 0);
        });
        return { turns, span: { a, b, ms: span } };
      },
      // One tick per EXCHANGE, which is what the number beside it counts. A
      // tick per turn would draw the assistant's half twice as many marks for a
      // position the header states once, and the mark that says where you are
      // rides on the turn's own time, so it moves between ticks as you read
      // through an answer.
      cardTicks(turns){
        return turns.filter(t => t.role === 'user' || t.gap !== undefined)
          .map(t => ({ pct: t.pct, n: t.n, key: (t.at || []).join(':'), ts: t.atMs }));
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
      // Mounts them. Guards on the card key so the effect that drives it does
      // not rebuild the same transcript on every unrelated reactive read, which
      // would throw away the reader's scroll position mid-scroll.
      //
      // The guard is a MODULE-SCOPE cell, not a field on this component, and
      // that is not a style choice. x-effect re-runs whenever any reactive
      // property it touched changes; a field on the data object is reactive, so
      // writing the guard from inside the effect re-triggers the effect that
      // wrote it, and the test suite hung. Off the object it is invisible to
      // the tracker and the guard does its job.
      async mountReplyCard(card){
        const host = this.$refs.replyBody;
        if (!host || !card) return;
        if (replyMounted === card.key) return;
        replyMounted = card.key;
        // ── Which mount is allowed to draw ──────────────────────────────
        // The key cannot answer that, and it is where a lean row was losing
        // its transcript. A card opens holding the ask alone, the record
        // lands, and fillProse republishes the SAME key carrying the whole
        // conversation: two mounts in flight under one name. They do not
        // finish in order. The first waits on kits/chat-render.js; the second
        // finds it loaded, resumes a microtask later, draws all seventeen
        // turns, and is then overwritten by the first, which draws one. On
        // screen that is a card holding the opening ask and nothing else,
        // which is what a thinned row rendered on a cold page.
        //
        // A sequence number rather than object identity: it holds whatever
        // Alpine does about handing back the same proxy on a re-read, and it
        // says the thing that is true, which is that a newer mount has taken
        // over.
        const seq = ++mountSeq;
        try {
          if (!window.chatRender) await window.gh?.load('kits/chat-render.js');
          await window.chatRender.ready();
        } catch { replyMounted = null; return; }
        // The card may have been closed or swapped while marked was loading.
        if (seq !== mountSeq || this.rowCard?.key !== card.key || !host.isConnected) return;
        host.replaceChildren();
        // Both notes are said BEFORE the first turn, because that is where the
        // reader who scrolled to the top is asking about them.
        //
        // Whether the text on screen is an older summarizer's. See staleProse:
        // this is a question about the PROSE, not about the row's version, and
        // reading `row.v` alone put the warning on all 345 rows on file.
        if (card.staleV) host.append(this._replyFoot(
          'this row was summarised by an older pass (version ' + card.staleV + ' of '
          + window.RepoSessionsCache.ROW_V + '), so its turns are cut shorter than they are now.'
          + ' Press Refresh on this pane.'));
        // Whether the front was dropped: is this the beginning of the session,
        // or the beginning of what fits? The TRANSCRIPT answers "the beginning"
        // and says nothing, since its scroll back is uncapped
        // (repo-sessions-cache.js, priorTurns); the STATES card still caps at
        // STATES_KEPT and supplies its own `priorNote`, which is the only
        // reason this line survives. No fallback text, so a card that sets
        // priorCut without a note is a bug rather than a card quietly
        // borrowing wording written about turns.
        if (card.priorCut && card.priorNote) host.append(this._replyFoot(card.priorNote));
        // The cut note sits under the TURN it is about, not at the foot of the
        // card. At the foot it read as a claim about the whole session, which
        // is the same confusion the header's old "closing reply, trimmed"
        // label caused: a fact about one turn, placed where it titles all of
        // them. And it says HOW MUCH, since an ellipsis alone is the
        // difference between a summary and a teaser.
        // THE RHYTHM IS THE CARD'S, the turn's insides are the renderer's.
        // A uniform gap makes eleven turns read as eleven items; an ask and
        // the reply under it are ONE exchange, and spacing them as one is
        // what lets a reader find the questions by scanning rather than by
        // reading. So a reply sits close under its ask and the next ask opens
        // a gap. `dropped` rides on the turn now: the renderer puts it on the
        // last line of the text, where it is a fact about that sentence,
        // rather than under the turn where it read as a footnote.
        let prev = '';
        turnMarks = [];
        for (const t of card.turns) {
          // The states card separates its turns by what happened between them
          // rather than by a uniform gap; see _stateRule. A zero gap draws no
          // rule, so the pair sits at the card's tightest spacing and reads as
          // one breath. Everything else keeps the exchange rhythm below.
          const isState = t.gap !== null && t.gap !== undefined;
          const rule = isState ? this._stateRule(t.gap) : null;
          if (rule) host.append(rule);
          const msg = this.drawCardTurn(t);
          if (prev && !rule)
            msg.className += (isState || t.role !== 'user') ? ' mt-1.5' : ' mt-3.5';
          prev = t.role;
          turnMarks.push({ el: msg, turn: t });
          host.append(msg);
        }
        // ── Pinned BEFORE the frame paints, then held while it settles ──────
        // The card opens on the closing reply, and this is the line that puts
        // it there.
        settleSeq += 1;
        this.pinRowCard(true);
        this.settlePin(6, settleSeq);
      },
      // Each frame for the next six, put it back on the bottom against the
      // height it has NOW, and stop the moment the reader touches it.
      //
      // Two cheaper versions were measured and both fail. The soft pin
      // (pinRowCard with no force) holds only while the reader is already
      // within 4px of the bottom, and the growth this chases is larger than
      // that, so it read the gap it was meant to close as the reader having
      // scrolled away: the card settled 158px short. Comparing each frame
      // against the value we last WROTE fails for a subtler reason: the header
      // gains its rail one frame after the transcript lands, and the browser's
      // scroll anchoring shifts scrollTop by exactly that height to keep the
      // view still, which is indistinguishable from an 18px flick.
      //
      // So the cancel is a real gesture, not a number: wheel, touch, pointer
      // or key on the panel bumps the sequence and this stops.
      settlePin(frames, mine){
        if (frames <= 0 || mine !== settleSeq) return;
        requestAnimationFrame(() => {
          const el = this.$refs.rowCardBox;
          if (!el || mine !== settleSeq) return;
          el.scrollTop = el.scrollHeight;
          this.readRowCardHere();
          this.settlePin(frames - 1, mine);
        });
      },
      stopSettle(){ settleSeq += 1; },
      // ── One turn on the card, always dense ───────────────────────────────
      // The card holds one size, and the tap goes somewhere else (openTurnDeck)
      // rather than growing this turn in place. A turn that grew was tried and
      // withdrawn on 2026-09-06: it pushed the rest of the card off screen to
      // deliver bigger type, and it made the card two surfaces at once, a scan
      // with a reading view folded into it.
      drawCardTurn(t){
        return window.chatRender.message(t,
          { collapse: 0, dense: true, tap: () => this.openTurnDeck(t) });
      },
      turnKey(t){ return (t.at || []).join(':'); },
      // ── Tap a turn, and the session opens on it ──────────────────────────
      // The card is a SCAN: every turn on it is a 240-character head, and
      // reading one whole is a different act that wants the whole viewport.
      // So the tap hands over to the session's own swipe deck rather than
      // growing a turn in place. What that buys over an expansion is the
      // reason to prefer it: the deck is a reading surface with the exchange
      // laid out as cards, its tool calls in place, an index, read-aloud, and
      // a swipe to the next exchange; an expanded turn had bigger type and
      // nothing else, and pushed the rest of the card off screen to get it.
      //
      // OPENED AT THE TAPPED EXCHANGE, which is the whole point: the deck
      // already takes `start` because the session outline hands over which row
      // was tapped, and this is the same handover from a different surface.
      async openTurnDeck(t){
        if (!cardRow) return;
        // THE CARD STAYS OPEN UNDERNEATH, and the flag is what keeps it there.
        // A takeover is appended to the body, so every click inside it is
        // outside the card, and the click that closes the deck dismissed the
        // card with it: the reader came back to the session list rather than
        // to the sentence they left. The card is their place in the
        // transcript; the deck is a detour from it.
        deckOpen = true;
        const handle = await this.openSession(cardRow, {
          at: t?.atMs || 0,
          // A TICK LATE, deliberately. The deck's own close listener runs
          // before the document's, so clearing this synchronously would let
          // the very click that closed the deck fall through as an outside
          // click and take the card with it.
          onClose: () => setTimeout(() => { deckOpen = false; }, 0),
        });
        if (!handle) deckOpen = false;      // it never opened; nothing to guard
      },
      // The card's incidental dismissals, both suppressed while a deck is up.
      // Its deliberate one (tapping the trigger again) is untouched.
      rowCardOutside(){ if (!deckOpen) this.closeRowCard(); },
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
      // The rail's own move: scroll the card to an exchange without leaving
      // it. Distinct from the tap above on purpose, since the rail is for
      // getting about inside the card and a turn is for reading one whole.
      scrollCardTurn(key){
        const box = this.$refs.rowCardBox;
        const mark = turnMarks.find(m => this.turnKey(m.turn) === key);
        if (!box || !mark?.el?.isConnected) return;
        box.scrollTop = Math.max(0, mark.el.offsetTop - this.rowCardHeadH() - 6);
        this.readRowCardHere();
      },

      // ── Where the reader is, read off the scroll ─────────────────────────
      // The header's open right-hand side, which until now held a lines figure
      // no session card ever sets. What it answers is the question a scrolling
      // transcript asks and nothing on screen could: which exchange am I in,
      // when did it happen, and what was asked.
      //
      // The turns themselves stay unnumbered. A number on every turn is 26
      // numbers to read past on a card whose whole argument is density; one in
      // the header is the same fact, told once, and only while it is moving.
      //
      // THE CLOCK COMES BACK HERE. Dense mode dropped it from the turn on the
      // argument that a column of digits opening every exchange is something
      // the eye has to skip; it survives on the icon's title, which is to say
      // it does not survive on a phone. The header is where it costs nothing.
      rowCardHeadH(){
        return this.$refs.rowCardBox?.querySelector('[data-card-head]')?.offsetHeight || 0;
      },
      readRowCardHere(){
        const box = this.$refs.rowCardBox;
        // The panel is shared with the branch cards, which mount no turns; the
        // marks outlive a card only until the next one opens, so the kind is
        // what says whether they describe what is on screen.
        if (!box || !turnMarks.length || this.rowCard?.kind !== 'prose') {
          this.rowCardHere = null; return;
        }
        // Just under the sticky header, which is the first line the reader can
        // actually see. Measured rather than assumed: the bar wraps to two
        // lines on a narrow card.
        const y = box.scrollTop + this.rowCardHeadH() + 6;
        // The turn the line falls INSIDE, not the last one that started above
        // it. Those differ exactly at a boundary, which is where a card opened
        // at the bottom sits: the closing ask begins a pixel below the line and
        // the header named the answer above it, so the count read one short of
        // the total on a card scrolled all the way down.
        let cur = turnMarks[turnMarks.length - 1];
        for (const m of turnMarks) {
          if (!m.el.isConnected) continue;
          if (m.el.offsetTop + m.el.offsetHeight > y) { cur = m; break; }
        }
        const t = cur.turn;
        this.rowCardHere = { n: t.n || 0, total: t.nTotal || 0, ts: t.ts || '',
                             asked: t.asked || '', atMs: t.atMs || 0,
                             pct: typeof t.pct === 'number' ? t.pct : 0,
                             clock: this.localClock(t.atMs, t.ts) };
      },
      // ── A time a person reads, in the time zone they are standing in ──────
      // The row's own string is a UTC clock, which is the machine's answer and
      // is wrong by seven or eight hours where this is read. With the instant
      // (timeTurns) the browser does the conversion and the zone is the
      // reader's, whatever it is.
      //
      // THE DATE JOINS IT WHEN THE SESSION CROSSED ONE. Sessions here run long:
      // one on file spans 27 hours, and a bare "9:01 AM" on its last turn reads
      // as the same morning as its first. Named only where it changes, so the
      // ordinary session keeps a clean clock.
      localClock(atMs, fallback){
        if (!atMs) return fallback || '';
        const d = new Date(atMs);
        const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const a = this.rowCard?.span?.a;
        const sameDay = !a || new Date(a).toDateString() === d.toDateString();
        return sameDay ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + t;
      },
      // The rail's own extent, said rather than left to inference: a row of
      // marks over an unstated span tells a reader nothing about whether they
      // are reading twenty minutes or two days.
      spanLabel(which){
        const sp = this.rowCard?.span;
        if (!sp?.ms) return '';
        const at = which === 'a' ? sp.a : sp.b;
        const d = new Date(at);
        return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      },
      // Tap the rail, land on that exchange. The rail is the one control on the
      // card that can move the reader a long way in one gesture: scrolling back
      // through sixty turns to reach the third is the thing it replaces.
      jumpToTick(ev){
        const ticks = this.rowCard?.ticks || [];
        const box = ev.currentTarget?.getBoundingClientRect();
        if (!ticks.length || !box?.width) return;
        const pct = ((ev.clientX - box.left) / box.width) * 100;
        let best = ticks[0];
        for (const t of ticks) if (Math.abs(t.pct - pct) < Math.abs(best.pct - pct)) best = t;
        this.scrollCardTurn(best.key);
      },
      // Held down, it scrubs. A tap is the same gesture with no movement in it,
      // so there is one code path and no separate click handler: a click after
      // a drag would jump a second time, to wherever the finger was lifted.
      railDown(ev){
        railHeld = true;
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
        this.jumpToTick(ev);
      },
      railMove(ev){ if (railHeld) this.jumpToTick(ev); },
      railUp(ev){
        railHeld = false;
        ev.currentTarget.releasePointerCapture?.(ev.pointerId);
      },
      // One read a frame. A scroll fires far faster than the layout it is
      // asking about can change, and every read here is a forced reflow.
      onRowCardScroll(){
        if (hereFrame) return;
        hereFrame = requestAnimationFrame(() => { hereFrame = 0; this.readRowCardHere(); });
      },
      // The two notes that are about the CACHE rather than the conversation, in
      // the one voice: what was cut and where the whole of it lives. Built here
      // rather than templated because they sit inside a host this code owns.
      // Both are CARD notes, standing above the first turn and flush with the
      // ask text below, which since the rails came off is the card's left edge.
      // A note about one TURN is no longer one of these: `dropped` rides on the
      // turn and chat-render puts it on the last line of that turn's own text.
      //
      // /60, not /40. At /40 it read as something being hidden rather than
      // something being told, which is the wrong voice for the one line that
      // says what is missing. Multiples of ten only: /45 and /55 compute to
      // transparent against this app's stylesheet, so an off-step renders at
      // FULL strength. npm run opacity-scan is the gate.
      // ── What happened between two states ─────────────────────────────────
      // A labelled hairline carrying the number of user prompts in the
      // interval, which is the one fact that tells two identical pairs of
      // glyphs apart: a session that closed twice inside one turn and a
      // session that closed, was answered, and closed again read the same
      // otherwise.
      //
      // SEPARATION RUNS THE SAME DIRECTION AS THE COUNT, and getting that
      // backwards is what the first version did. It labelled 0 ("same turn")
      // and 2+ and left 1 as a bare rule, on the argument that 73% of the
      // store's 2,411 consecutive pairs sit one prompt apart and a label on
      // three dividers in four says nothing. True about the label and wrong
      // about the reading: an unlabelled rule reads as NOTHING between, when
      // it meant one, and the labelled divider beside it meant zero. The
      // emptier-looking divider was the fuller one, which is the first thing a
      // reader asked about it.
      //
      // So zero draws NO RULE at all, since nothing came between and the two
      // entries were one breath; and every rule that is drawn carries its
      // count, so a rule means the user spoke and the number says how often.
      // Nothing is left to infer from an absence of text.
      _stateRule(n){
        if (!n) return null;                 // one breath: the entries butt together
        const el = document.createElement('div');
        el.className = 'flex items-center gap-2 my-2';
        const line = () => {
          const h = document.createElement('div');
          h.className = 'h-px bg-base-300 grow';
          return h;
        };
        const lab = document.createElement('span');
        lab.className = 'shrink-0 font-mono text-[9.5px] uppercase tracking-widest text-base-content/50';
        lab.textContent = n + (n === 1 ? ' prompt' : ' prompts');
        lab.dataset.titleTip = n === 1 ? 'One user turn between these two.'
                            : n + ' user turns between these two.';
        el.append(line(), lab, line());
        return el;
      },
      _replyFoot(text){
        const el = document.createElement('p');
        el.className = 'text-[10px] text-base-content/60 leading-snug mb-2';
        el.textContent = '… ' + text;
        return el;
      },

      // A session's own address, 💬 pages/session.html, which takes the short id
      // and resolves it against the store by suffix match. The pane's other
      // route into a session (tapping the id) is an in-app takeover with no
      // address, so this is the only form that survives being sent to somebody.
      sessionPageUrl(row){
        return 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + (row?.id || '');
      },
      // The pointer, folded in the kit (RepoSessionsCache.pointerOf) because it
      // is a pure function of the row and belongs where pathOf and nameOf are.
      // The shell supplies the two things the kit deliberately does not decide:
      // which store this estate reads, and how a duration reads.
      copySessionPointer(row){
        const S = window.RepoSessionsCache;
        if (!S?.pointerOf) return;
        return this.copyText(
          S.pointerOf(row, { store: this.registry(), dur: this.durLabel(row.mins) }),
          'Session pointer copied');
      },
      durLabel(mins){
        if (!mins) return '';
        return mins < 60 ? mins + 'm' : Math.floor(mins / 60) + 'h' + (mins % 60 ? (mins % 60) + 'm' : '');
      },
      // The row's lifespan, through the BRANCH row's helpers rather than a
      // second pair of its own. They are generic over (first, tip): the branch
      // passes its first commit and its tip, the session passes its opening
      // turn and its last activity. One rule for when the start is worth
      // drawing, so the two rows in one card cannot round differently.
      sessionStartAgo(row){
        return window.BranchStatus.lifespanStart(row.started, this.sessionLastAt(row),
                                                 iso => this.agoShort(iso));
      },
      // ABSOLUTE, not the branch row's relative title, and it carries the
      // duration the row no longer prints. A relative pair is what is already
      // on screen; what a hover has to add is the clock times and the exact
      // minutes, which is what a reader opens a session record with.
      sessionSpanTitle(row){
        const dur = this.durLabel(row.mins);
        return row.started + ' → ' + row.ended
             + (dur ? ' · ' + dur : '') + ' (as of the last recorded turn)';
      },
      // ── Whether the session holds the current default skill files ─────────
      // A session reads skills/default/ when it loads /portable:default and
      // keeps that copy; the row's defaultAt names the plugin commit it came
      // from (RepoSessionsCache.defaultAtOf). The mark is for a session whose
      // copy main has changed since, and it is expected to clear itself: at
      // the session's next prompt, skills/hooks/default-files-hint.py tells it
      // to load the skill again, and the next crawl carries the new commit.
      //
      // Only within a week of the session's last activity, the window /tend
      // prod uses: an older session has no next prompt for the mark to be
      // about, and every finished session would otherwise wear it.
      //
      // The test is the folder's listing at each commit, with doc-craft's
      // SKILL.md beside it (the third file the skill loads, which the hint
      // also watches), compared with main's by blob sha: two contents reads per
      // distinct commit, kept across loads since a commit's files never change,
      // and two for main per page.
      // Needs a token; without one the mark never shows.
      //
      // The names of the files that differ, or none: what the mark's tip says.
      sessionDefaultChanged(row){
        this._defaultFilesRev;
        const at = row?.defaultAt;
        if (!at || !window.TOKEN) return [];
        if (!(Date.now() - Date.parse(this.sessionLastAt(row)) < 7 * 864e5)) return [];
        const main = this.defaultFilesAt('main'), read = this.defaultFilesAt(at);
        if (!main || !read) return [];
        return [...new Set([...Object.keys(main), ...Object.keys(read)])].sort().filter(n => main[n] !== read[n]);
      },
      sessionDefaultStale(row){
        return this.sessionDefaultChanged(row).length > 0;
      },
      sessionDefaultNote(row){
        const names = this.sessionDefaultChanged(row);
        const list = names.length < 3 ? names.join(' and ')
                   : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
        return list + (names.length === 1 ? ' has' : ' have') + ' changed on main since this session loaded the default skill files at '
             + String(row?.defaultAt || '').slice(0, 7) + '. Its next prompt tells it to load them again.';
      },
      defaultFilesAt(ref){
        // :3 since documentation (renamed from doc-craft) joined the set: a
        // listing kept without it would read as changed.
        const KEY = 'wt:defaultFilesAt:3';
        if (!defaultFiles.size) {
          try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}'))) defaultFiles.set(k, v); } catch {}
        }
        if (defaultFiles.has(ref)) return defaultFiles.get(ref);
        defaultFiles.set(ref, null);
        (async () => {
          try {
            const gh = new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools' });
            const at = '?ref=' + encodeURIComponent(ref);
            const [list, craft] = await Promise.all([gh.req('contents/skills/default' + at),
                                                     gh.req('contents/skills/documentation/SKILL.md' + at).catch(() => null)]);
            if (!Array.isArray(list)) return;
            const files = Object.fromEntries(list.filter(f => f.type === 'file').map(f => [f.name, f.sha]));
            if (craft?.sha) files['documentation/SKILL.md'] = craft.sha;
            defaultFiles.set(ref, files);
            if (ref !== 'main') {
              try {
                const kept = Object.fromEntries([...defaultFiles].filter(([k, v]) => k !== 'main' && v));
                localStorage.setItem(KEY, JSON.stringify(kept));
              } catch {}
            }
            this._defaultFilesRev++;
          } catch {}
        })();
        return null;
      },
      topToolsLabel(row){
        const t = (row.tools || []).map(([n, c]) => n + ' ' + c).join(', ');
        return row.calls + ' tool calls' + (row.failures ? ' (' + row.failures + ' failed)' : '') + (t ? ' · ' + t : '');
      },
      // The fan-out, in a tooltip. Agent spend is named as separate from the
      // session's own, because the row's token figure sits inches away and a
      // reader adding them would be double-counting nothing but would still be
      // wrong about which side did the work.
      agentsLabel(row){
        // "ran" is the claim schema 8 supports and the tally fallback does not,
        // the difference being the refusals: on the one record carrying both,
        // 126 were attempted and 2 were turned away at the concurrency cap. So
        // the refusals are named where they are known, and the verb stays true
        // of a tally row by understating rather than overstating.
        const bits = [row.agents + (row.agents === 1 ? ' subagent ran' : ' subagents ran')];
        if (row.agentsRefused)
          bits.push(row.agentsRefused + ' more refused at the concurrency cap');
        const out = row.agentTokens && row.agentTokens.output;
        if (out) bits.push(out.toLocaleString() + ' output tokens of their own, beside the session\u2019s');
        if (row.agentsUnaccounted)
          bits.push(row.agentsUnaccounted + ' launched and never reported');
        return bits.join('; ');
      },
      // Two fixes in one line, and the second is why the first was needed.
      //
      // The SEPARATOR was '\\n', a literal backslash and an n, so the busiest
      // files ran together on one line with the escape showing between them.
      // That escaping is right INSIDE this component's template literal, where
      // two other titles use it correctly, and wrong out here in a plain
      // method: the double backslash came along when the label moved out.
      //
      // And "opened" is the exact word that is still read as "read", so the
      // label now says what the count cannot: four file tools are counted and
      // a shell read is not, which means the figure can be low for a session
      // that read a great deal. The deck's closing card and session.html's
      // strip carry the same caveat; this row showed the figure without it.
      filesLabel(row){
        const f = (row.files || []).map(([p, n]) => n + '× ' + p).join('\n');
        return row.filesTotal + ' files opened by Read, Edit, Write or NotebookEdit'
          + ' (a file read through a shell command is not counted)'
          + (f ? ':\n' + f : '');
      },
      // Tokens as one compact reading. Cache reads dominate by two orders of
      // magnitude and say nothing about the work, so the headline is output:
      // what the session actually produced.
      tokenShort(row){
        const o = row.tokens?.output || 0;
        return o >= 1000 ? Math.round(o / 1000) + 'k' : String(o);
      },
      tokenLabel(row){
        const t = row.tokens || {};
        return 'output ' + (t.output || 0) + ' · input ' + (t.input || 0)
             + ' · cache read ' + (t.cache_read || 0) + ' · cache write ' + (t.cache_write || 0);
      },

      // Tapping a session opens its CONVERSATION, in one move: fetch the
      // record, then hand it to the deck. There is no intermediate pane.
      //
      // There used to be one, and it was the mistake. The row expanded into a
      // summary (asks, files, failures) and the deck sat behind a second button
      // inside it, so reaching the thing worth reading took two taps through a
      // surface that answered a question nobody had asked. Two detail surfaces
      // for one record is also two places to keep honest. The expansion's one
      // piece of unique content, the file list, is now the deck's closing card,
      // and its footnote is the deck's opening one.
      //
      // The record is cached per id, so re-opening a session it has already
      // read costs nothing. The renderer chain is pulled on first use and
      // deduped by the loader's registry afterwards, so a visit that never
      // opens a session pays for none of it. Order matters: proof.js backs
      // chat-render's sandboxed frames, and each file below reaches the one
      // above it.
      _records: {},
      // One read per session record per page, shared by the detail, the
      // prose cards and anything else that wants the record whole.
      async readRecord(row){
        if (!this._records[row.id]){
          const reg = this.regGH();
          const path = window.RepoSessionsCache.pathOf(row);
          let record = JSON.parse((await reg.get(path)).text);
          // A sharded head assembles from its shards (kits/session-record.js).
          if (record?.format === 'sharded/1') {
            if (!window.SessionRecord) await window.gh.load('kits/session-record.js');
            record = await window.SessionRecord.assemble(record, window.SessionRecord.fromClient(reg));
          }
          if (record && Object.hasOwn(record, 'evidence_encoding')) {
            if (!window.SessionEvidence) await window.gh.load('kits/session-evidence.js');
            record = await window.SessionEvidence.decode(record, {
              load_chunk: window.SessionEvidence.chunkLoader(reg),
            });
          }
          this._records[row.id] = record;
        }
        return this._records[row.id];
      },
      // ── The prose, read on demand ──────────────────────────────────────
      // A cache row carried the scroll back, the closing states and the
      // closing reply until 2026-09-02; the writer strips them now (see
      // repo-sessions-cache.js, PROSE_KEYS), since they were 2.4 MB of a file
      // every Sessions or Branches mount read whole and only a card opened on
      // one row ever drew them. A lean row has none of the keys at all; a row
      // from summarize() or from an older file has them (empty or not), and
      // is complete as it stands.
      needsProse(row){
        return !!row && !('turns' in row) && !('reply' in row) && !('states' in row);
      },
      async ensureProse(row){
        if (!this.needsProse(row) || row._prose) return;
        row._prose = 'loading';
        try {
          const S = window.RepoSessionsCache;
          const full = S.summarize(await this.readRecord(row), row.sha);
          for (const k of S.PROSE_KEYS) row[k] = full[k];
          row._prose = 'ready';
        } catch { row._prose = 'failed'; }
      },
      // A prose card opened on a lean row draws the ask at once, reads the
      // record, then rebuilds its own fields in place; the key guard means a
      // card closed or swapped meanwhile is left alone.
      fillProse(row, cls){
        if (!this.needsProse(row) || row._prose === 'failed') return;
        const key = 'session:' + row.id + ':' + cls;
        this.ensureProse(row).then(() => {
          if (this.rowCard?.key !== key) return;
          // CLEARED BEFORE THE CARD IS PUBLISHED, not after, and the order is
          // the whole of it. x-effect re-runs the moment the property it
          // tracked is written, so an assignment made while the guard still
          // holds the old key runs mountReplyCard, finds replyMounted equal,
          // and returns; clearing it afterwards then leaves nothing to
          // re-trigger, and the card keeps whatever it drew before the record
          // landed. On a lean row that is the opening ask alone, which is
          // every row the writer has thinned since 2026-09-02.
          replyMounted = null;
          this.rowCard = { ...this.rowCard, ...this.proseCardFields(row, cls) };
        });
      },
      // Whether the PROSE this card draws is an older pass's, which is not the
      // same question as whether the ROW is. A row's own version can be
      // several bumps behind while its turns, states and reply are current,
      // and since 2026-09-02 that is every row in the store: leanRow strips
      // the prose on the way into the cache, so a card opens on a lean row,
      // reads the record and re-summarises it with the code running now
      // (ensureProse). Only `v` stays behind, because ensureProse copies
      // PROSE_KEYS and nothing else.
      //
      // Read `row.v` alone, the warning fired on all 345 rows on file and told
      // each reader their turns were "cut shorter than they are now" over
      // turns cut by this build. So the test is whether the row CARRIES prose
      // of its own: a lean row has none, and what it draws was made here.
      // Taken at open, before ensureProse writes the keys that would flip
      // needsProse the other way.
      staleProse(row){
        const S = window.RepoSessionsCache;
        if (this.needsProse(row) || row._prose) return 0;
        return row.v && S && row.v !== S.ROW_V ? row.v : 0;
      },
      // The fields of a prose card that depend on the prose: built at open,
      // and again when the prose lands. `pendingNote` says which of three
      // absences the reader is looking at.
      proseCardFields(row, cls){
        const stale = this.staleProse(row);
        const reading = row._prose === 'failed' ? 'The session record could not be read.'
                      : (row._prose === 'loading' || (this.needsProse(row) && !row._prose))
                        ? 'Reading the session record…' : '';
        // The record, where the pane has already read it. It is what turns a
        // UTC clock string into an instant, so the header can print a local
        // time and the rail can place a tick; absent, both fall back (timeTurns).
        const rec = this._records[row.id] || null;
        if (cls === 'ask') {
          // The record's opening ask where the record has been read, with its
          // attachments lifted off as the row's were; the row's capped ask
          // otherwise.
          const S = window.RepoSessionsCache;
          const whole = rec && S?.askParts ? String(S.askParts(rec.opening_ask).ask || '').trim() : '';
          const ask = whole || String(row.ask || '').trim();
          const one = ask ? [{ role: 'user', md: ask, ts: row.askAt || '', at: ['ask', 0] }] : [];
          const { turns, span } = this.timeTurns(this.numberTurns(one, row.exchanges), row, rec);
          return { turns, span, ticks: [], pending: !ask,
                   pendingNote: 'This record kept no opening ask.' };
        }
        if (cls === 'state') {
          const { turns, span } = this.timeTurns(this.stateTurns(row), row, rec);
          return {
            turns, span, ticks: this.cardTicks(turns),
            priorCut: row.statesCut === 'cut',
            pending: !turns.length,
            pendingNote: reading || (stale
              ? 'This row was summarised before the states were read. Press Refresh on this pane.'
              : 'This session ended no reply with a closing state.'),
          };
        }
        const reply = String(row.reply || '').trim();
        const { turns, span } = this.timeTurns(this.replyTurns(row), row, rec);
        return {
          label: reply ? this.replyLabel(row) : 'opening ask',
          turns, span, ticks: this.cardTicks(turns),
          // No priorCut: the scroll back is the whole conversation now
          // (repo-sessions-cache.js, priorTurns), so there is no front to
          // report as dropped. The states card above still has one.
          pending: !reply,
          pendingNote: reading,
        };
      },
      // `o.at` is an INSTANT rather than a slide number, because the caller
      // that has one (a turn on the transcript card) knows when the turn was
      // said and cannot know which slide holds it until session-render is
      // loaded and the record is read. Both happen here, so the resolution
      // happens here too.
      async openSession(row, o = {}){
        if (this.sessionDetailLoading) return;
        this.sessionDetailLoading = true;
        this.sessionDetailErr = '';
        this.openSessionId = row.id;
        try {
          await this.readRecord(row);
          this.sessionDetail = this._records[row.id];
          if (!window.sessionRender){
            await gh.load('kits/proof.js');
            await gh.load('kits/swipe-deck.js');
            await gh.load('kits/chat-render.js');
            await gh.load('kits/session-render.js');
            // Last, and the dependency runs the other way: the exporter reads
            // session-render, and session-render offers its Export button only
            // when the exporter is already on the page.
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
          this.sessionDetailErr = 'Could not open ' + row.id + ': ' + (e?.message || e);
        } finally { this.sessionDetailLoading = false; }
      },
      // ── The session deck: the pane's own swiper ──────────────────────────
      //
      // The exact counterpart of openBranchDetail 1,400 lines down, and written
      // against it deliberately: one slide per session, each mounting the
      // sessionBrief component directly in this shell's Alpine, swiping through
      // the list the reader tapped in from.
      //
      // What it closes is an asymmetry, not a gap in isolation. The two panes
      // implemented opposite halves of one model. A branch had the peer swipe
      // and reached its files two levels down; a session had its turns on the
      // first tap and no brief in the app at all, so the one surface that
      // answers "what happened in this session" was a separate page reachable
      // only through a new tab. Both rows now read the same way: the name goes
      // ACROSS, the cards button goes IN.
      //
      // This does NOT reinstate the row expansion that openSession's own note
      // calls a mistake. That surface sat BEFORE the conversation, so reading
      // cost two taps through something nobody asked for; this one sits BESIDE
      // it, and the cards button on the row is the direct route the expansion
      // never left in place. The note's second objection, two detail surfaces
      // to keep honest, was already spent: pages/session.html has been the
      // second one since it shipped, and it is now the same component as this,
      // so there is one definition rather than two.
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

      // `door`: the takeover opened from the strip's head as a full view of
      // the same rows, over the strip, which stays open under it.
      async mountSessionDeck(replace, door = false){
        const rows = this.sessionDeck?.rows || [];
        if (!rows.length) return;
        // The chain a session view needs, pulled on first use rather than owed
        // to this shell's boot: a visit that never opens one pays for none of
        // it, and the pre-build's inlined cache serves every one with no
        // network trip. Order runs bottom-up, each reaching the one above it.
        //
        // The COMPONENT is not in this list and does not need to be: the
        // pre-build auto-boots every alpineComponent, so sessionBrief is
        // registered before this shell runs. Its kits are not, which is the
        // same split branch-brief documents, and a slide mounted without
        // window.sessionRender renders a spinner that never resolves.
        try {
          for (const k of ['kits/swipe-deck.js', 'kits/proof.js', 'kits/chat-render.js',
                           'kits/session-render.js', 'kits/session-export.js']) {
            await gh.load(k);
          }
        } catch (e) { console.warn('session deck:', e?.message || e); return; }
        if (!this.sessionDeck || this.sessionDeck.rows !== rows) return; // closed or replaced while loading

        const store = this.registry();
        // Two either side, the same reading-ahead branch-brief does: the next
        // record is already in flight when the reader swipes.
        const near = (i) => [rows[i - 1], rows[i + 1]].filter(Boolean)
          .map(r => ({ id: r.id, day: r.day }));
        const keys = [];
        // Consumed HERE and cleared at once, so a `&pane=` or `&card=` is what
        // one link asked for and not a mode the deck stays in. Same seam, same
        // clearing, as the branch deck's `_openFiles`.
        let openAt = this._openCard; this._openCard = null;
        const openIndex = this.sessionDeck.i;
        // The place the address asked for, held until the slide reports its
        // own (onPlace), so the first stamp keeps &itemtab= and &at=.
        const askedRow = rows[openIndex];
        if (askedRow && (openAt?.pane || openAt?.at))
          this.sessionDeck = { ...this.sessionDeck, places: { ...this.sessionDeck.places,
            [askedRow.id]: { tab: openAt.at && !openAt.pane ? 'turns' : openAt.pane || '', at: openAt.at || '' } } };
        const render = (i, slide, ctx) => {
          const r = rows[i];
          if (!r) return;
          const initial = i === openIndex ? openAt : null;
          if (initial) openAt = null;
          const key = keys[i] = '__sessionSlide_' + (this._sSeq = (this._sSeq || 0) + 1);
          // The options travel through a keyed global rather than being written
          // into the x-data attribute, for the reason cardOpts documents: inside
          // an x-data expression Alpine puts every registered component name in
          // scope, so a bare `repo` would resolve to the repo DATA PROVIDER
          // rather than to a string.
          window[key] = {
            id: r.id, day: r.day, repo: store, framed: true,
            compact: !!this.sessionDeck?.compact,
            // The deck's header for this slide: the brief puts its facts line
            // and its search there (swipe-deck setChrome), as the branch
            // deck's slides put their state and file deck.
            chrome: ctx?.setChrome,
            // A record's file paths are checkout-prefixed and name no owner, so
            // the store cannot link them and this is the only place that can:
            // the estate knows which owner/repo each checkout is, and the row
            // knows which branch the session was on there.
            fileHref: (path) => this.sessionFileUrl(r, path),
            find: this.sessionDeck?.finds?.[r.id] || '',
            // Only the slide the address named opens on a pane it did not
            // choose, the same rule the branch deck applies to its own
            // `_openFiles` seam and for the same reason.
            ...(initial || {}),
            // The whole row, lent so the slide's title and facts strip are
            // right in its first frame rather than after the record lands.
            // Provisional by contract: the record overwrites every one of them.
            facts: { ...r, title: this.sessionLabel(r) },
            // The pages this session's branches changed, lent like the facts
            // and for the same reason: the slide cannot compute them. A record
            // names the checkouts and the branches, and the crawl names what
            // each branch changed, and only the estate holds both.
            pages: this.sessionPages(r),
            warm: near(i),
            onMeta: (m) => this.onSessionSlideMeta(i, m),
            // The tab and turn the reader has on screen, kept per session so
            // a swipe back finds its own, and stamped while the slide is the
            // active one (&itemtab=, &at=).
            onPlace: (place) => {
              if (this.sessionDeck?.rows !== rows) return;
              this.sessionDeck = { ...this.sessionDeck,
                places: { ...this.sessionDeck.places, [r.id]: { tab: place?.tab || '', at: place?.at || '' } } };
              if (this.sessionDeck.i === i) this.stampSession();
            },
            onFind: (find) => {
              // Neighbours mount eagerly. A replaced or inactive slide must
              // never rewrite the active record's address.
              if (this.sessionDeck?.rows !== rows) return;
              find = String(find || '').trim();
              const active = this.sessionDeck.i === i;
              this.sessionDeck = { ...this.sessionDeck,
                ...(active ? { find } : {}), finds: { ...this.sessionDeck.finds, [r.id]: find } };
              if (active) this.stampSession();
            },
          };
          const el = document.createElement('div');
          el.className = 'h-full overflow-y-auto';
          el.setAttribute('x-data', `sessionBrief(window.${key})`);
          slide.append(el);
          window.Alpine.initTree(el);
        };

        if (!door && this.sessionStripHere() && await this.mountSessionStrip(rows, render, keys)) return;

        // The deck pushes the one reader entry. Leave its parent at the list,
        // including on a cold link, then stamp the reading into the new entry.
        if (!replace && !door) window.__app?.setSession?.('');
        this._sDeck = rowDeck(window.swipeDeck.open({
          count: rows.length, start: this.sessionDeck.i, render, replace: !!replace,
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          // Emptying the slide is enough for Alpine to destroy the view, but
          // the options object would outlive it on `window` and keep the row,
          // its warm list and this component's closure reachable.
          release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
          ...this.sessionChrome(this.sessionDeck.i),
          index: (i) => {
            const c = this.sessionChrome(i);
            return { title: c.title || '', subtitle: c.subtitle || '', icon: c.icon };
          },
          actions: [{ icon: 'ph-link', title: 'Copy a link that opens this session here',
                      onClick: () => this.copySessionDeckLink() }],
          onClose: () => {
            this._sDeck = null;
            // The full view leaves the strip on the session it closed on.
            if (door && this._sStrip) {
              const r = this.sessionDeckRow;
              if (r) this._sStrip?.show(r.id);
              this.stampSession();
              return;
            }
            if (this.sessionDeck) { this.sessionDeck = null; this.stampSession(); }
          },
        }));
        this._sDeck.deck.onSlide((i) => this.onSessionDeckSlide(i));
        this.stampSession();
      },
      // The strip head's door: the takeover over the strip, on its session.
      openSessionFull(){
        if (this.sessionDeck && !this._sDeck) this.mountSessionDeck(false, true);
      },

      // ── The session strip ────────────────────────────────────────────────
      // Whether an open shows the strip: the Sessions pane's List or Table.
      // An open over another tab (Programs, Repos, Compactions) or another
      // pane is the takeover.
      sessionStripHere(){ return this.tab === 'sessions' && this.sessionLayoutTab; },
      // The row's repo, for its mark: the checkout with a working branch, else
      // the first, as owner/repo where the estate knows it.
      sessionStripRepo(r){
        const xs = r?.repos || [];
        const x = xs.find(x => x.branch && x.branch !== 'main') || xs[0];
        if (!x) return '';
        const name = this.sessionRepoName(x);
        return this.entries.find(e => e.repo.endsWith('/' + name))?.repo || name;
      },
      // Resolves whether the strip took the open; without its kit the
      // takeover opens instead. mountStrip's twin.
      async mountSessionStrip(rows, render, keys){
        try {
          for (const k of ['kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        } catch (e) { console.warn('session strip:', e?.message || e); }
        if (!window.linkedSwiper) return false;
        if (!this.sessionDeck || this.sessionDeck.rows !== rows) return true;   // closed or replaced while loading
        this.sessionStripAccent = Object.fromEntries(this.sessionNodes.filter(n => n.row).map(n => [n.row.id, this.sessionAccent(n)]));
        this.sessionStripRows = rows;
        this.sessionStrip = true;
        await this.$nextTick();
        const root = this.$refs.sStrip, list = this.$refs.sStripList, card = this.$refs.sStripCard;
        if (!root || !list || !card || !this.sessionDeck || this.sessionDeck.rows !== rows) return true;
        const ids = rows.map(r => r.id);
        const at = id => ids.indexOf(String(id));
        // The head row's titles, read here and not in head(): a slide's
        // setChrome repaints the head from inside the slide's own effect, and
        // a row read there makes the effect depend on it. sessionLabel reads
        // the live row, and the two fed each other until the page hung.
        // A label that is a branch name drops its `claude/` as the Branches
        // head does, so the slug keeps its room beside the facts.
        const titles = rows.map(r => this.branchShort(this.sessionLabel(r) || '') || r.id);
        this._sStripKeys = keys;
        this._sStrip = window.linkedSwiper.attach({
          root, list, detail: card, key: 'srow', noun: 'session',
          dragSplitter: 'web-tools:sessions-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => ids[this.sessionDeck?.i ?? 0],
          head: ({ i, n, tight }) => stripIcon('ph-terminal-window')
            + window.linkedSwiper.head({ title: titles[i] || '' }, i, n, 'session', { tight, deck: true }),
          deck: () => this.openSessionFull(),
          // The takeover's render, as is: the slide is the same sessionBrief,
          // and the strip's setChrome takes its facts line and find.
          body: (id, el, sub, ctx) => { render(at(id), el, ctx); },
          release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
          slideScroll: false, slidePad: 'p-0', innerClass: 'h-full w-full min-w-0',
          onPick: (id) => this.onSessionStripPick(at(id)),
        });
        stripInView(root);
        return true;
      },
      // The strip moved: the record and the address follow, as they follow
      // a swipe in the takeover (onSessionDeckSlide).
      onSessionStripPick(i){
        if (!this.sessionDeck || i < 0 || i === this.sessionDeck.i) return;
        const row = this.sessionDeck.rows[i];
        this.sessionDeck = { ...this.sessionDeck, i, find: this.sessionDeck.finds?.[row?.id] || '' };
        this.stampSession();
      },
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

      onSessionDeckSlide(i){
        if (!this.sessionDeck || i === this.sessionDeck.i) return;
        const row = this.sessionDeck.rows[i];
        this.sessionDeck = { ...this.sessionDeck, i, find: this.sessionDeck.finds?.[row?.id] || '' };
        this.stampSession();                             // the address follows the swipe
        this.followOpenRow('session');                   // and so does the list
        if (row) this._sStrip?.show(row.id);             // and the strip under a full view
        const c = this.sessionChrome(i);
        this._sDeck?.setTitle?.(c.title);
        this._sDeck?.setSubtitle?.(c.subtitle);
        this._sDeck?.setLink?.(c.link || null);
      },

      // What the header says about a row before its record has been read. The
      // name, the day and the id are all on the row; the Claude session link is
      // too, for every record written since 2026-08-07, and onSessionSlideMeta
      // fills it in for the rest.
      sessionChrome(i){
        const r = (this.sessionDeck?.rows || [])[i];
        if (!r) return {};
        return {
          title: this.sessionLabel(r) || r.id,
          subtitle: [r.day, r.id].filter(Boolean).join(' · '),
          icon: 'ph-terminal-window',
          // w-3.5, not the kit's default w-6. This mark REPLACES the header's
          // ph-arrow-square-out inside a btn-sm circle, so what it is read
          // against is that button cluster: text-base glyphs drawing 11 to
          // 12px. At w-6 the mark drew 22.75px, nearly twice its neighbours
          // and the widest thing in the header. w-3.5 draws 13.3px, a shade
          // above them, which is where a brand mark belongs among grey
          // controls. Kept in step with onSessionSlideMeta below, which
          // retargets the same button.
          link: r.agent ? { href: r.agent, title: 'Open this session in Claude Code',
                            svg: window.claudeMark?.svg?.({ cls: 'w-3.5 h-3.5 shrink-0' }) } : null,
        };
      },
      onSessionSlideMeta(i, m){
        if (!this._sDeck || !this.sessionDeck || i !== this.sessionDeck.i || !m) return;
        // The title moves only for a session the LIST could not name. A record
        // has no title of its own, so sessionRender.describe falls back to the
        // opening ask, which is a sentence: in a header it truncates to a
        // clause and reads differently on every slide. The row's own label (the
        // exported title, or the branch-derived slug) is short and stable and
        // is what the reader just tapped, so it holds unless there is none.
        const r = (this.sessionDeck.rows || [])[i];
        if (m.title && !this.sessionLabel(r)) this._sDeck.setTitle(m.title);
        if (m.agent) this._sDeck.setLink({ href: m.agent, icon: 'ph-terminal-window',
                                           title: 'Open this session in Claude Code',
                                           svg: window.claudeMark?.svg?.({ cls: 'w-3.5 h-3.5 shrink-0' }) });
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
      sessionDeckLink(){
        const r = this.sessionDeckRow;
        if (!r) return '';
        const p = new URLSearchParams(location.search);
        p.set('view', 'sessions');
        if (reposTab(p)) p.set('session', r.id);
        else { p.set('item', r.id); p.delete('session'); }
        if (this.sessionDeck.find) p.set('find', this.sessionDeck.find); else p.delete('find');
        // The tab and turn on screen, as the shell stamps them.
        const place = this.sessionDeck.places?.[r.id] || {};
        p.delete('pane'); p.delete('itemtab'); p.delete('at');
        if (place.tab) p.set('itemtab', place.tab);
        if (place.tab === 'turns' && place.at) p.set('at', place.at);
        return location.origin + location.pathname + '?' + p.toString();
      },
      async copySessionDeckLink(){
        const url = this.sessionDeckLink();
        if (!url) return;
        return this.copyText(url, 'Link to this session copied');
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

      // The join to the Branches pane: filter that list to this session's repo
      // and switch panes. It filters by REPO rather than jumping to the branch
      // row, because the branch may have merged and left the Open list while
      // the session that made it stays here forever.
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
      // Items finished over items total. It spanned two passes for a day, while
      // the activity refresh ran quick-then-scan; one pass now, so the plain
      // reading is the honest one again.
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
        findingsMemo = { notes, list };
        return list;
      },
      rowFindings(r){
        if (!window.Findings) return [];
        const prs = [r.pr?.number, r.prLast?.number];
        return this.openFindings.filter(f => window.Findings.touchesBranch(f, r.repo, r.name, prs));
      },
      // A session's record is a file in the registry, and that file's locator
      // is how a finding names the session: sessions/YYYY/MM/<day>-<id>.json.
      sessionFindings(row){
        if (!window.Findings || !row?.id || !row?.day) return [];
        const loc = this.registry() + ':sessions/' + row.day.slice(0, 4) + '/' + row.day.slice(5, 7) + '/' + row.day + '-' + row.id + '.json';
        return this.openFindings.filter(f => f.subjects.includes(loc));
      },
      openFinding(f){ window.__app?.goTending?.({ item: f.id }); },

      // ── The branch list: every branch the crawl knows about ──────────────
      // Unioned by repo+name, freshest first, carrying the scan's `group`
      // ('active' | 'landed' | 'stranded') and its open PR when one matches
      // (pr.head === branch), so the row's link cluster reaches the PR and the
      // authoring session with no extra fetch.
      //
      // This is the WHOLE list, and the crawl already had it: the cache stores
      // every branch it scanned, classified, with the content counts. The view
      // used to hard-filter it down to open work here, in one line, which meant
      // no control in the view could reach the rest and the landed set was
      // invisible everywhere. The filter moved to `branchScope` below, where it
      // is a choice rather than a floor.
      //
      // MEMOISED on the activity document's identity plus a revision that
      // absorbCompare bumps when it patches a row in place. Alpine re-evaluates
      // a getter on every access inside every effect, and this one is read by
      // a dozen others (three bindings per Repos card through abandonedByRepo,
      // the scope chips, the Sessions tabs, the session tree), so a 15-card grid
      // rebuilt and sorted every branch row some 45 times per render.
      _activityRev: 0,
      _defaultFilesRev: 0,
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
                       missingPaths: [], noBase: false, sha: '',
                       stats: p.stats ?? null, nFiles: p.nFiles ?? null, pages: p.pages || [],
                       first: p.firstDate || '',
                       ...this.rowSessions(null, p),
                       assistant: window.assistantMark?.classify?.({ name: p.head, repo, session: p.session, subject: p.title, pr: p }) || 'unknown',
                       ahead: p.aheadBy ?? null, behind: p.behindBy ?? null });
          }
        }
        return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      },

      // ── Scope: which `group`s the list shows ─────────────────────────────
      // The second axis, beside the repo filter. `open` is the default and the
      // old behavior: work in flight, which is not the same as recent, since a
      // branch merged by a merge commit is an ancestor of the default (nothing
      // ahead of it, nothing to stage) while its commit date still reads fresh.
      // So a bare 'active' branch does not qualify on recency alone; it needs
      // an open PR (an auto draft opens on first push, so genuinely-open work
      // almost always has one) or a STRANDED classification, the scan's
      // honest "its content is nowhere on the default branch".
      //
      // The other scopes are the scan's own three groups, plus All. Landed is
      // the one the reconcile pass is about, and until this existed it had no
      // route in the estate at all: the per-repo branch review was the only
      // place a landed branch appeared, one repo at a time.
      BRANCH_SCOPES: [
        // Recent leads and is the default. The pane's question is "what am I
        // working on", and the window control renders under Recent alone, so
        // landing anywhere else opened the pane with its one parameter hidden.
        { key: 'active', label: 'Recent', icon: 'ph-pulse',
          note: 'Committed inside the window below. Date-only, never scanned, so judge nothing from it yet.' },
        { key: 'open', label: 'Open', icon: 'ph-git-pull-request',
          note: 'Work in flight at ANY age: an open PR, or content the scan found nowhere on the default branch. The window does not narrow this, since an open PR from three months ago is still open work.' },
        { key: 'stranded', label: 'Stranded', icon: 'ph-warning-circle',
          note: 'Older branches holding content that exists nowhere on the default branch.' },
        { key: 'landed', label: 'Landed', icon: 'ph-check-circle',
          note: 'Older branches whose content is on the default branch. Likely history, and the set a cleanup pass deletes.' },
        // The one scope that reads the PR index rather than the scan's
        // groups, and the reason it earns a chip of its own: a closed-unmerged
        // branch is abandoned work someone decided against, which the content
        // scan cannot see (its verdict is landed-or-not, and abandoned work
        // is landed nowhere, so it hides among the stranded). Until the index
        // existed there was nothing to key this on; now it is one filter.
        //
        // Appended rather than slotted beside Stranded, which reads better and
        // costs more: the row scrolls sideways on a phone, so inserting a chip
        // mid-row pushes Landed and All off the screen and moves every chip a
        // reader had learned the position of.
        { key: 'abandoned', label: 'Abandoned', icon: 'ph-x-circle',
          note: 'Branches whose pull request was closed without merging: work that was decided against, still sitting in the branch list.' },
        // THE CONTRAST WITH THE SESSIONS PANE, and the one scope that is about
        // the other pane rather than about the branch. A branch here is not
        // sessionless: 126 of the 139 this selects name a session in their
        // commit trailer that the recorder's store no longer holds. The store
        // reaches back a month and the branch scan reaches back eight, so the
        // gap is structural and grows with every crawl.
        //
        // Measured 2026-08-31 over the committed crawl: 139 of 441 branches
        // (31%) have no record behind them, and for 132 of those a PR title is
        // already cached, which is what the row's second line now says.
        { key: 'unrecorded', label: 'Unrecorded', icon: 'ph-clock-counter-clockwise',
          note: 'No session record stands behind these. The Sessions pane can name them and cannot describe them, so this row is the only account of what they are.' },
        // Appended before All for the reason Abandoned was: a chip inserted
        // mid-row moves every chip a reader had learned the place of.
        { key: 'found', label: 'Findings', icon: 'ph-plant',
          note: 'Branches an open tending finding concerns, by the branch or the pull request it heads. Each row says what was found; the Tending view is where it is read and handled.' },
        { key: 'all', label: 'All', icon: 'ph-list-bullets',
          note: 'Every branch the crawl scanned, in every group.' },
      ],
      branchScope: 'active',
      // The Branches view's layout: Cards, or the Table (&tab=table). The
      // shell owns the address (branchesTab), as it does the Sessions tab.
      branchTab: window.__app?.branchesTab === 'table' ? 'table' : 'cards',
      setBranchLayout(k){
        if (this._strip) this.closeDetail();
        this.branchTab = k === 'table' ? 'table' : 'cards';
        window.__app?.goBranchesTab?.(this.branchTab === 'table' ? 'table' : '');
      },

      // The reader's window, off the shell so the URL is the state, rather
      // than a second copy to keep in sync.
      // 0 means NO window. The default lives in the shell, which owns the
      // reader's controls and the URL; without a shell (a unit test against the
      // component alone) there is no reader and so no window, rather than a
      // silent 7 that would narrow rows the test never asked to narrow.
      get branchWindow(){ return window.__app?.branchWindow || 0; },
      setBranchWindow(d){ window.__app?.setBranchWindow?.(d); },
      // Undated rows return -1 so they pass every window. The crawl classified
      // them active on some other basis, and "we could not date it" is not
      // evidence that it is old: excluding it would hide exactly the row a
      // reader most needs to look at.
      daysOf(r){
        const t = Date.parse(r.date || '');
        return Number.isFinite(t) ? (Date.now() - t) / 864e5 : -1;
      },
      inWindow(r){ const w = this.branchWindow; return !w || this.daysOf(r) <= w; },
      // The window unit is days throughout (daysOf is fractional, so a sub-day
      // window filters correctly); only the label speaks in hours.
      windowLabel(d){ return d < 1 ? Math.round(d * 24) + 'h' : d + 'd'; },
      // Shown beside the pill: what the window keeps, over what the crawl
      // classified as recent. The denominator is the honest one, since it is
      // the ceiling this filter can ever reach.
      get windowCoverage(){
        const all = this.allBranchRows.filter(r => r.group === 'active');
        return all.filter(r => this.inWindow(r)).length + ' of ' + all.length;
      },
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
            const k = x.name + ' ' + x.branch;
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
      // The scope chips, each with its live count off the full list. A fixed
      // set, unlike the repo chips: a scope that is empty right now is still
      // worth naming (an empty Stranded is an answer), and a fixed row keeps
      // each scope in the same place from visit to visit.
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
        for (const r of this.allBranchRows) if (r.state === 'unscanned') unscanned++;
        return { pending, horizon, unscanned, byName,
                 any: !!(pending || horizon || byName.length) };
      },
      get branchReachNote(){
        const r = this.branchReach;
        const parts = [];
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
        const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length) return true;
        const pr = (p) => p ? ['#' + p.number, p.title || ''] : [];
        const hay = [r.repo, r.name, r.subject, ...pr(r.pr), ...pr(r.prLast)]
          .filter(Boolean).join(' ').toLowerCase();
        return terms.every(t => hay.includes(t));
      },
      get queriedBranchRows(){
        const q = this.activityQuery.trim();
        if (!q) return this.allBranchRows;
        return this.allBranchRows.filter(r => this.branchMatches(r, q));
      },
      get branchScopes(){
        const all = this.queriedBranchRows, reach = this.sessionReach;
        return this.BRANCH_SCOPES.map(s => ({ ...s, count: all.filter(r => this.inScope(r, s.key, reach)).length }));
      },
      get scopeMeta(){ return this.BRANCH_SCOPES.find(s => s.key === this.branchScope) || this.BRANCH_SCOPES[0]; },

      // What the view shows: the full list narrowed to the chosen scope.
      get openBranches(){
        const reach = this.sessionReach;
        return this.queriedBranchRows.filter(r => this.inScope(r, this.branchScope, reach));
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
      // Rebuilt on every read, like openBranches beside it, rather than
      // memoized: the whole pass is one walk of ~400 branch rows against two
      // maps, and every cheap cache key available here (the caches' stamps,
      // their row counts) can repeat across two genuinely different caches. A
      // list that silently shows the previous crawl is a worse bug than any
      // amount of arithmetic this saves.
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
        // The standing sessions leave these rows for the list's Programs and
        // Other standing sessions groups (standingRows), except under
        // `&list=`, where the address named the rows to draw.
        const standing = scope === 'list' ? new Set() : this.standingKeys;
        const key = [scope, f, st, listIds, this.sessionTab === 'table' ? this.sessionTopic : '', this.sessionLaunched,
                     [...this.hiddenSessionRepos()].join(','), [...standing].join(','),
                     Math.floor(Date.now() / 60000)].join('|');
        if (nodesMemo && nodesMemo.key === key && nodesMemo.tree === tree && nodesMemo.hits === hits) return nodesMemo.v;
        let v = this.filterSessionNodes(tree, f, st, scope);
        if (standing.size) v = v.filter(n => !standing.has(this.nodeSessionKey(n)));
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
      sessionKeyOf(u){ return (/session_([A-Za-z0-9]+)/.exec(String(u || '')) || [])[1] || ''; },
      // A record's key is off its claude.ai link; a stub's node key carries
      // the link it was made from.
      nodeSessionKey(n){ return this.sessionKeyOf(n?.kind === 'record' ? n.row?.agent : n?.key); },
      get standingPrograms(){
        return (window.__app?.sidebarPrograms || []).filter(p => this.sessionKeyOf(p.session));
      },
      // The standing sessions no program owns, declared beside the programs
      // under `standing` (Programs.standing, through the shell's
      // sidebarStanding). Membership is the declaration, never a tag: the
      // sessions' tags disagreed on 2026-12-18 (standing, standing-helper,
      // program-session, or none).
      get standingOthers(){
        return (window.__app?.sidebarStanding || []).filter(p => this.sessionKeyOf(p.session))
          .map(p => ({ ...p, other: true }));
      },
      get standingAll(){ return [...this.standingPrograms, ...this.standingOthers]; },
      get standingKeys(){ return new Set(this.standingAll.map(p => this.sessionKeyOf(p.session))); },
      // One row per program: its session's node in the tree (record or stub),
      // the workthreads it took part in (standingThreads) or, where that list
      // could not be read or names the session in none, its open topics, each
      // counted by who it waits on, and the open PRs on the branches the tree
      // places under it. `threads` is null when the row falls back to topics,
      // and `unlisted` says the list was read but named this session in none.
      get standingRows(){
        const nodes = new Map();
        for (const n of this.sessionTree.nodes) {
          const k = this.nodeSessionKey(n);
          if (k && (!nodes.has(k) || n.kind === 'record')) nodes.set(k, n);
        }
        const all = this.standingThreads, workers = this.sessionGroupCounts;
        return this.standingAll.map(p => {
          const n = nodes.get(this.sessionKeyOf(p.session)) || null, row = n?.row || null;
          const open = (row?.topicStatus || []).filter(t => t.status === 'open');
          // A session the list names in no workthread keeps its topics, as
          // a row does when the list cannot be read: on 2026-12-17 five of
          // the eight standing sessions were in none.
          const mine = all && row?.id ? all.filter(t => this.threadHasSession(t, row.id)) : [];
          const threads = mine.length ? mine : null, unlisted = !!all && !mine.length;
          const by = threads ? threads.map(t => t.waitsOn) : open.map(t => t.waits_on);
          const waits = ['owner', 'session', 'external'].map(w => ({ w, n: by.filter(x => x === w).length,
            mark: window.RepoSessionsCache?.statusMark?.({ status: 'open', waits_on: w }) || null })).filter(x => x.n);
          const prs = (n?.children || []).filter(b => b.pr && (b.pr.state || 'open') === 'open');
          // What the owner is asked, where something says: the first
          // workthread or open topic waiting on the owner, with its text.
          const asked = threads ? threads.find(t => t.waitsOn === 'owner' && t.waiting)?.waiting
                                : open.find(t => t.waits_on === 'owner' && t.waiting)?.waiting;
          return { p, n, row, at: n?.at || row?.ended || '', open, threads, unlisted, waits, prs,
                   // The index's title where it carries one (the sidebar
                   // export), else the declaration's label: never the spawn
                   // title, and never the Gemini title or branch slug the
                   // cards fall back to, since neither names a standing session.
                   name: row?.title || p.label || p.name,
                   status: this.standingStatus(row), asked: asked || '',
                   workers: workers.get(this.sessionKeyOf(p.session)) || 0,
                   url: 'https://claude.ai/code/' + p.session };
        });
      },
      // The standing rows in their two groups, Programs and Other standing
      // sessions, each only when it has a row.
      get standingGroups(){
        const rows = this.standingRows;
        return [{ key: 'programs', label: 'Programs', rows: rows.filter(r => !r.p.other) },
                { key: 'standing', label: 'Other standing sessions', rows: rows.filter(r => r.p.other) }].filter(g => g.rows.length);
      },
      // A program's SVG mark; '' for a standing session declared with an
      // emoji only, which draws the emoji instead.
      standingIconSrc(p){ return p && !p.other ? window.Programs?.iconSrc(p) || '' : ''; },
      // A standing row's session count opens its group under Other and
      // scrolls to the group's head.
      openStandingGroup(p){
        const key = 'g:' + this.sessionKeyOf(p.session);
        this.sessionGroupsOpen = { ...this.sessionGroupsOpen, [key]: true };
        this.$nextTick(() => {
          const g = document.querySelector('[data-session-group="' + p.name + '"]');
          g?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        });
      },
      // A standing session's status from its last closing state, sorted the
      // way the floor's Standing tab sorts it (WatchFeed.ask): waiting on the
      // owner (an answer, or a look), ready to merge, working (the session
      // holds the move), or idle (merged, closed, standing by, or no state).
      // Until kits/watch-feed.js is in (standingKits), the row shows the
      // state's mark alone rather than a guessed label.
      standingStatus(row){
        const key = row?.state || '';
        const s = this.SESSION_STATE[key];
        const ask = this.standingKits && window.WatchFeed ? window.WatchFeed.ask(key, '') : '';
        const label = { answer: 'Waiting on you', look: 'Waiting on you', merge: 'Ready to merge', working: 'Working', quiet: 'Idle' }[ask] || '';
        return { ask, label, owner: ask === 'answer' || ask === 'look', mark: s ? s[0] : '', note: s ? s[1] : 'No closing state recorded' };
      },
      // WatchFeed, which the floor's Standing tab also sorts by; loaded once,
      // on the first showing of the standing rows, where the boot did not.
      standingKits: !!window.WatchFeed,
      async loadStandingKits(){
        if (this.standingKits) return;
        try { if (!window.WatchFeed) await window.gh.load('kits/watch-feed.js'); } catch {}
        this.standingKits = !!window.WatchFeed;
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
            const ck = this.sessionKeyOf(Array.isArray(sp) ? sp[0] : '');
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
        const by = new Map(decl.map(p => [this.sessionKeyOf(p.session), { key: 'g:' + this.sessionKeyOf(p.session), p, nodes: [], at: '' }]));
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
      // How many of the list's sessions each standing session started, for
      // its row's count.
      get sessionGroupCounts(){
        return new Map((this.sessionGroups || []).filter(g => g.p).map(g => [this.sessionKeyOf(g.p.session), g.nodes.length]));
      },
      sessionGroupsOpen: {},
      sessionGroupShow: {},
      // A narrowing the reader set (a query, a repo, a state, the launched
      // split) opens every group, since a shut group would hide the answer.
      get sessionGroupsForced(){
        return !!(this.activityQuery?.trim() || this.activeSessionRepo || this.activeSessionState || this.sessionLaunched);
      },
      sessionGroupIsOpen(g){ return this.sessionGroupsForced || !!this.sessionGroupsOpen[g.key]; },
      toggleSessionGroup(g){ this.sessionGroupsOpen = { ...this.sessionGroupsOpen, [g.key]: !this.sessionGroupIsOpen(g) }; },
      sessionGroupLabel(g){ return g.p ? g.p.label || g.p.name : 'Other sessions'; },
      sessionGroupTip(g){
        return g.p ? 'Sessions ' + this.sessionGroupLabel(g) + ' started, and the sessions those started'
                   : 'Sessions no standing session started';
      },
      // The cards' loop: each group's head, then, when open, its sessions a
      // page at a time with a "more" row. Under `&list=`, the plain page.
      get sessionListItems(){
        const groups = this.sessionGroups;
        if (!groups) return this.sessionNodesShown;
        const out = [];
        for (const g of groups) {
          out.push({ key: g.key, head: g });
          if (!this.sessionGroupIsOpen(g)) continue;
          const show = this.sessionGroupShow[g.key] || this.LIST_PAGE;
          out.push(...g.nodes.slice(0, show));
          if (g.nodes.length > show) out.push({ key: g.key + ':more', more: g, shown: show });
        }
        return out;
      },
      showMoreInGroup(g){ this.sessionGroupShow = { ...this.sessionGroupShow, [g.key]: (this.sessionGroupShow[g.key] || this.LIST_PAGE) + this.LIST_PAGE }; },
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
      // The workthreads list (InquiryRecords.WORKTHREADS on the registry's
      // background branch, read by InquiryRecords.workthreads, as the floor
      // panel's Threads tab reads it), less the landed and the stale ones:
      // a landed workthread met its goal and a stale one has gone idle past
      // the list's window, so neither is work the session is carrying. Null
      // until read, and again when the file is absent or unreadable, which
      // puts the rows back on topics. Read with the usage extracts, at most
      // every five minutes.
      standingThreads: null,
      async loadStandingThreads(){
        if (Date.now() - (standingRead.get('\u0000threads') || 0) < 300000) return;
        standingRead.set('\u0000threads', Date.now());
        try {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          const R = window.InquiryRecords;
          const doc = JSON.parse((await this.regGH('background').get(R.WORKTHREADS)).text);
          const rows = R.workthreads(doc);
          this.standingThreads = Array.isArray(doc?.workthreads)
            ? rows.filter(t => t.state !== 'landed' && t.state !== 'stale') : null;
        } catch { this.standingThreads = null; }
      },
      // A workthread's `sessions` are short ids of either length the session
      // store names records by (8 or 16 characters), so a match is a shared
      // prefix of at least eight.
      threadHasSession(t, id){
        return id.length >= 8 && t.sessions.some(s => s.length >= 8 && (s.startsWith(id) || id.startsWith(s)));
      },
      threadMark(t){
        return window.RepoSessionsCache?.statusMark?.({ status: 'open', waits_on: t.waitsOn }) || null;
      },
      threadHref(t){
        return !t.href ? '' : t.href.startsWith('pages/') ? 'https://mehrlander.github.io/web-tools/' + t.href : t.href;
      },
      // Each standing session's usage extract in the registry
      // (sessions/usage/YYYY/MM/<day>-<short>.json, which the Stop hook
      // rewrites after every turn): context_now and the compactions list. Read
      // when the Sessions list shows the standing rows, and again after five
      // minutes.
      standingUsage: {},
      standingUse(r){ return this.standingUsage[r.row?.id] || null; },
      async loadStandingUsage(){
        const now = Date.now();
        await Promise.all(this.standingRows.map(async (r) => {
          const id = r.row?.id, day = r.row?.day;
          if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(day || '') || now - (standingRead.get(id) || 0) < 300000) return;
          standingRead.set(id, now);
          try {
            const path = 'sessions/usage/' + day.slice(0, 4) + '/' + day.slice(5, 7) + '/' + day + '-' + id + '.json';
            const u = JSON.parse((await this.regGH().get(path)).text);
            const cs = Array.isArray(u.compactions) ? u.compactions : [];
            const c = cs[cs.length - 1];
            // The summary's id is the store's name for it: the record name
            // and the compaction's UTC time, as compactions.js parses it.
            const stamp = c?.at ? c.at.replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '') : '';
            this.standingUsage = { ...this.standingUsage, [id]: {
              context: Number(u.context_now) || 0, at: u.last_step_at || '',
              count: cs.length,
              last: c ? { at: c.at, before: c.context_before || 0, id: day + '-' + id + '-' + stamp } : null } };
          } catch { /* no extract yet: the row shows what it had */ }
        }));
      },
      standingState(r){
        const s = r.row?.state && this.SESSION_STATE[r.row.state];
        return s ? { mark: s[0], note: s[1] } : null;
      },
      prHref(b){ return window.RepoAddress?.github?.pull(b.repo, b.pr.number) || ''; },
      standingCount(n, noun){ return n + ' ' + noun + (n === 1 ? '' : 's'); },
      // The topic narrows the Table only: the Cards list dropped its topic
      // filter on 2026-12-18 (the owner: "relieve the topics"), so a topic
      // left set from the Table is ignored here rather than hiding cards.
      filterSessionNodes(tree, f, st, scope, query = true, topic = this.sessionTab === 'table' ? this.sessionTopic : ''){
        const hidden = this.hiddenSessionRepos();
        const nodes = tree.nodes.filter(n =>
          (!query || this.nodeMatchesQuery(n))
          // A stub has no row, so no repos to test: it stays, like the orphans.
          && !(n.row && this.sessionTouchesHidden(n.row, hidden))
          && this.passesLaunched(n.row)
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
      // The orphans, narrowed by the repo chip only: a scope is about when a
      // SESSION ran, and these have no session to have run.
      get sessionOrphans(){
        const f = this.activeSessionRepo;
        const scope = this.activeSessionScope;
        // SCOPED LIKE EVERY OTHER ROW IN THE PANE. The repo chip was applied
        // here from the start and the time scope was not, so the block answered
        // a different question from the cards above it and grew to 145 rows of
        // April-to-June residue under a Day view showing eight sessions.
        //
        // `list` empties it, by the reasoning nodeInSessionScope gives for a
        // stub: a list names RECORDS, and an orphan is precisely a branch no
        // record claims. Empty is the honest answer rather than the
        // unfiltered one.
        if (scope === 'list') return [];
        return this.sessionTree.orphans.filter(b =>
          (!f || this.repoShort(b.repo) === f)
          && (scope === 'all' || this.withinSessionWindow(b.date, scope)));
      },
      // How many the scope is hiding, which is the count the summary owes a
      // reader who has just been told there are six: without it the block reads
      // as the whole truth about the estate rather than as this window's slice.
      get sessionOrphansOutOfWindow(){
        const f = this.activeSessionRepo;
        const inRepo = this.sessionTree.orphans.filter(b => !f || this.repoShort(b.repo) === f);
        return Math.max(0, inRepo.length - this.sessionOrphans.length);
      },
      // Shut by default, and this is the whole of the change a reader feels.
      // The FACT that branches went unattributed is worth a line; their names
      // are a list nobody scrolls a session pane to read, and the Branches pane
      // is where a branch is worked as a branch.
      orphansOpen: false,
      // What the join reached. It used to be a line beside the Sessions tabs, and
      // the count was never the reader's question: "389 of 409 branches
      // placed" explains the machinery of a join to someone who came to see
      // what they had been working on. The Counts tab is where that number
      // means something, since the histograms it draws ARE the join, so the
      // full sentence stays there and the standing label is gone.
      get sessionJoinNote(){
        const st = this.sessionTree.stats;
        return st.viaAgent + ' branches reach a session record through the record\'s own session URL, '
             + st.viaName + ' through the branch name alone, '
             + st.stub + ' through a commit trailer with no record behind it, and '
             + st.orphan + ' reach no session at all. A branch nothing places is unattributed, not sessionless.';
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
      tabulatorErr: '',

      // ── Loading ──────────────────────────────────────────────────────────
      // GUARDED ON THE GLOBAL, not on a per-component flag: five callers across
      // four components load this library, and the only question that survives
      // all five is whether the page already has it. ViewRegistry.loadAsset is
      // the app's shared asset cache and is preferred where the viewer has
      // booted; the injector below is the fallback for a gh.load page that has
      // not reached viewer.js yet, since this pane must not depend on which
      // OTHER pane a reader opened first.
      //
      // Pinned to the version vendored in node_modules, because the headless
      // shot resolves this CDN path to that copy (node/render/cdn.mjs): a
      // version here that npm does not have would render in production and draw
      // nothing in a screenshot, which is the review channel.
      TABULATOR_JS: 'https://cdn.jsdelivr.net/npm/tabulator-tables@6.5.2/dist/js/tabulator.min.js',
      TABULATOR_CSS: 'https://cdn.jsdelivr.net/npm/tabulator-tables@6.5.2/dist/css/tabulator_simple.min.css',
      async ensureTabulator(){
        if (window.Tabulator) return true;
        const load = window.ViewRegistry?.loadAsset?.bind(window.ViewRegistry) || ((url) => new Promise((ok, no) => {
          const css = url.endsWith('.css');
          const el = document.createElement(css ? 'link' : 'script');
          if (css) Object.assign(el, { rel: 'stylesheet', href: url });
          else Object.assign(el, { src: url, async: true });
          el.onload = ok; el.onerror = () => no(new Error('load failed: ' + url));
          document.head.appendChild(el);
        }));
        try {
          await Promise.all([load(this.TABULATOR_CSS), load(this.TABULATOR_JS)]);
          return !!window.Tabulator;
        } catch (e) { this.tabulatorErr = e?.message || String(e); return false; }
      },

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
      setSessionLayout(k){
        try { localStorage.setItem('web-tools:sessions-layout', k); } catch {}
        this.setSessionTab(k);
      },
      openSessionsTab(){
        if (this.sessionLayoutTab) return;
        let k = '';
        try { k = localStorage.getItem('web-tools:sessions-layout') || ''; } catch {}
        this.setSessionTab(k === 'table' ? 'table' : 'list');
      },
      setGrain(k){ this.sessionGrain = k; window.__app?.goSessionTab?.(undefined, k); },
      // Session or edge. The branch grain left for the Branches view's Table on
      // 2026-12-13 (inquiry sessions-list-table-0pgckp); the shell sends an old
      // `grain=branch` address there, and any other grain reads as the default.
      sessionGrain: window.__app?.sessionGrain === 'edge' ? 'edge' : 'session',
      tableCols_: null,          // per-grain visible-column sets, lazily seeded

      // What a grain is called where the header counts it. Plural is the whole
      // job: "713 pairs" is the sentence that stops 713 being read as sessions.
      GRAINS: [
        { key: 'session', label: 'Sessions', unit: 'session', units: 'sessions',
          note: 'One row per session record. The act: what was asked, how long it ran, what it cost.' },
        { key: 'branch',  label: 'Branches', unit: 'branch', units: 'branches',
          note: 'One row per repo-branch the crawl reached. The artifact: what the work left behind, and whether it landed.' },
        { key: 'edge',    label: 'Pairs',    unit: 'pair', units: 'pairs',
          note: 'One row per session-and-repo-branch pair, so a session that touched three repos is three rows. Counts here count pairs, never sessions.' },
      ],
      // The grains the Sessions Table offers. Branch stays in GRAINS for its
      // unit, which the Branches Table counts in.
      get SESSION_GRAINS(){ return this.GRAINS.filter(g => g.key !== 'branch'); },
      // ONE TABLE AT A TIME, WHICHEVER VIEW SHOWS IT. The Branches view's Table
      // is the branch grain, and the Sessions view's Table is the session or
      // pair grain; only one of the two views is ever on screen, so the two
      // share one Tabulator, its column store and its count, and the grain
      // names which one stands. Remounted when the view changes.
      get tableGrain(){ return this.tab === 'branches' ? 'branch' : this.sessionGrain === 'edge' ? 'edge' : 'session'; },
      tableHostEl(){ return this.tab === 'branches' ? this.$refs?.branchTableHost : this.$refs?.tableHost; },
      get grainMeta(){ return this.GRAINS.find(g => g.key === this.tableGrain) || this.GRAINS[0]; },

      // ── Formatters ───────────────────────────────────────────────────────
      // Cell markup is Tailwind, generated at run time by the browser build's
      // mutation observer exactly as every Alpine-rendered row on this page is.
      // The one thing that cannot be a class is a computed width, so the bar's
      // fill carries an inline style, which is what the Counts tab already
      // does for its histogram.

      // DURATION AT ONE UNIT, the way a file size is shown: minutes, then
      // hours, then days, with a decimal where the number is small enough for
      // one to mean anything. The unit IS the magnitude cue, which is why this
      // column carries no bar. `mins` runs 4 to 35,826 across the store, so a
      // bar had to be logarithmic to show anything at all, and a logarithmic
      // bar drew the median and the ninetieth percentile at nearly the same
      // length: it spent a column of ink to say less than the letter does.
      //
      // Not durLabel, which stays as it is. That one prints 63h13m for a card
      // that wants the exact span; this one prints 2.6d for a column that wants
      // the order of magnitude, and a column of exact spans is what made the
      // reader parse four glyphs per row to compare two rows.
      durUnit(mins){
        const m = Math.max(0, Math.round(Number(mins) || 0));
        if (m < 60) return m + 'm';
        const h = m / 60;
        if (h < 24) return (h < 10 ? h.toFixed(1) : Math.round(h)) + 'h';
        const d = h / 24;
        return (d < 10 ? d.toFixed(1) : Math.round(d)) + 'd';
      },
      // A count that reads at a glance rather than exactly: 1_979 is four
      // glyphs the eye has to parse, 2.0k is one shape. Kept off the sort,
      // which runs on the number.
      shortNum(n){
        const v = Number(n) || 0;
        if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M';
        if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k';
        return String(v);
      },
      // Space-joined names as chips. The CELL is chips and the SORT AND FILTER
      // value is the plain string behind them, which is what lets "web-tools"
      // typed into the header filter match a row showing three repos.
      chipCell(text, cls){
        const parts = String(text || '').split(' ').filter(Boolean);
        if (!parts.length) return '<span class="text-base-content/30">–</span>';
        return '<span class="flex items-center gap-1 overflow-hidden">' + parts.map(p =>
          '<span class="badge badge-xs badge-info font-normal shrink-0 ' + (cls || '') + '">'
          + window.esc(p) + '</span>').join('') + '</span>';
      },

      // Month without a leading zero, day with: `9/08`, the shape the reader
      // asked for. Sliced rather than parsed, because the value is already an
      // ISO date string and `new Date('2026-09-08')` reads it as UTC midnight,
      // which renders as the 7th anywhere west of Greenwich.
      shortDate(iso){
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
        return m ? String(+m[2]) + '/' + m[3] : '';
      },

      // ── Magnitude, quantized to five bands ───────────────────────────────
      //
      // A QUANTIZED BAR, and the quantizing is the whole point. Durations here
      // run 4 minutes to 25 days, four orders of magnitude, but 74% of 344
      // records fall in the single decade from one hour to one day. A linear
      // bar draws that 74% as a hairline; a logarithmic one drew the median
      // (527m) and the ninetieth percentile (2532m) at nearly the same length,
      // which is why the first bar was removed rather than rescaled.
      //
      // SIX BANDS, AND THE SIXTH EDGE IS WHY. Four schemes were measured
      // against the cache. The obvious set, durUnit's own boundaries of 1h, 6h,
      // 24h and 3d, puts 40% of records in one band and leaves the median and
      // the ninetieth percentile ADJACENT, which is the log bar's failure again
      // at coarser resolution. Adding 12h splits that band, moves those two
      // two steps apart, and caps the largest band at 34%. Data-derived
      // quintiles balance better still, at 20% each, and were rejected: their
      // edges move as the estate's rhythm moves, so the same duration would
      // draw a different bar next quarter and the column would stop being
      // comparable against its own past.
      //
      // Every edge is a human time boundary, and the four durUnit crosses are
      // among them, so the bar and the unit can never disagree about which end
      // of the column a row belongs at: nothing reading minutes outranks
      // anything reading days. Re-measure if a band empties out.
      DUR_BANDS: [60, 360, 720, 1440, 4320],
      durBand(mins){
        const m = Number(mins) || 0;
        let b = 1;
        for (const edge of this.DUR_BANDS) if (m >= edge) b++;
        return b;
      },
      // Neutral, not the accent: the accent means "this is a control" on every
      // other surface here, and a fill behind every row of a column would spend
      // it on decoration. The number stays exact and sits over the fill, so the
      // bar answers how this row compares down the column and the number
      // answers how long it ran.
      durCell(mins){
        return '<span class="relative block">'
          + '<span class="absolute inset-y-0 left-0 rounded-sm bg-base-content/20" style="width:'
          + Math.round(this.durBand(mins) * 100 / (this.DUR_BANDS.length + 1)) + '%"></span>'
          + '<span class="relative tabular-nums">' + this.durUnit(mins) + '</span></span>';
      },

      // ── One glyph per repo, in place of the name ─────────────────────────
      //
      // A REPO DECLARES ITS OWN MARK, in the `icon` of its `.web-tools.json`,
      // and repoIcon reads it: this column shows the repo's chosen identity
      // rather than a glyph assigned here, so it stays true when a repo changes
      // its mind. Measured against the cache before it was built: 709 of 713
      // repo-mentions across 344 session records resolve to a declared icon,
      // and 10 of the 11 estate repos declare a distinct one. The two that
      // collide are `wa-bills` and `legal-data`, both `ph-scales`, 5 mentions
      // between them; the four mentions with no declared icon are one-off
      // repos and share the neutral fallback.
      //
      // THE NAME IS ONE TAP AWAY, NOT GONE, which is what makes this safe on a
      // phone where nothing hovers. Each glyph carries `data-title-tip`, and title-tip.js
      // opens on pointerdown as well as hover, so a tap names the repo. The
      // table's rowClick skips a tap that lands on `[data-title-tip]` for exactly
      // this reason: naming a repo must not also navigate away from the row.
      //
      // FOUR, THEN A COUNTER. The 95th percentile is 4 repos and the maximum is
      // 7, so sizing for the maximum would spend 60px on every row to serve
      // 3%. The overflow is stated rather than clipped, because a cell that
      // silently drops repos is a cell that lies about what a session touched.
      // ── What became of the work in that repo ─────────────────────────────
      //
      // DELEGATED, NOT REDERIVED. branchState already answers this for the
      // Branches pane, including the part that is easy to get wrong:
      // prIndexCovers decides whether the PR index can speak for a row at all,
      // so an unmatched head reads `nopr` only when the index actually looked,
      // and `unknown` when the branch is older than prReach. Writing a second
      // classifier here would have meant a second chance to conflate those two.
      // The adapter's whole job is to build the row shape branchState expects
      // from what a session record holds, which is a SHORT repo name and a
      // branch, where the branch pane holds a full name and a scan row.
      //
      // `onmain` is the one state this adds. A session that committed to the
      // default branch has no PR and never will, which branchState would read
      // as `nopr`: true about pull requests and wrong about the work, since
      // work on main has landed by definition. 9% of repo entries are this.
      //
      // Measured across 344 records and 713 repo entries: Day 98% of entries
      // get a determined state, Week 99%, Month 67%, All 62%. The cliff is at
      // each repo's prReach, and only web-tools and home are capped at all.
      repoEntryState(short, branch, at){
        const full = Object.keys(this.activity || {}).find(k => this.repoShort(k) === short);
        const e = full && this.activity[full];
        if (!e || !branch) return 'unknown';
        if (branch === (e.defaultBranch || 'main')) return 'onmain';
        return this.branchState({
          repo: full, date: at, prReach: e.prReach || '',
          pr: (e.openPRs || []).find(p => p.head === branch) || null,
          prLast: (e.branchPRs || []).find(p => p.head === branch) || null,
        });
      },
      // The estate's own vocabulary, borrowed rather than restated: violet for
      // merged because three vocabularies already agree on it (Claude Code's
      // session list, GitHub, and the conventions' 🟣), green for a PR ready,
      // amber for a draft, red for closed unmerged. branchAccent carries the
      // full argument beside the pill version.
      //
      // The last two are where a glyph cannot copy the pill. There a DASHED
      // rail separates `nopr` from `unknown`, and an icon has no rail, so the
      // channel here is weight: both are plain, and unknown is fainter. Keeping
      // them apart matters more than which channel does it, since one says the
      // index looked and found nothing and the other says the index cannot see
      // that far back.
      REPO_STATE_CLASS: {
        merged: 'text-secondary', onmain: 'text-secondary',
        ready: 'text-success', draft: 'text-warning', closed: 'text-error',
        // ON THE RAMP, and it is not a taste call. daisyUI ships theme-colour
        // opacities at 10..90 by tens; /45 and /25 compiled to nothing, so both
        // of these painted at full strength and the two states meant to recede
        // came out the darkest glyphs in the column, indistinguishable from
        // each other. Caught by reading the computed colour rather than the
        // class list. python/dead-opacity.py is the standing check.
        nopr: 'text-base-content/40', unknown: 'text-base-content/20',
      },
      REPO_STATE_NOTE: {
        merged: 'its pull request merged', onmain: 'committed straight to the default branch',
        ready: 'open pull request, ready for review', draft: 'open pull request, still a draft',
        closed: 'its pull request closed without merging', nopr: 'no pull request was ever opened',
        unknown: 'older than the PR index reaches, so this is not known',
      },
      repoIconCell(text, row){
        const parts = String(text || '').split(' ').filter(Boolean);
        if (!parts.length) return '<span class="text-base-content/30">–</span>';
        const shown = parts.slice(0, 4), rest = parts.length - shown.length;
        // A session names one branch per repo, so the state is per glyph. Where
        // the branch lives differs by grain and all three are read here rather
        // than assumed: the pair grain carries `branch` outright, the branch
        // grain IS a branch and carries it as `name`, and the session grain has
        // to go back to the record, because its `repos` field is space-joined
        // for the header filter and has no room for a second value per repo.
        const branchOf = (r) =>
          row?.branch
          || (row?.name && row?.repo === r ? row.name : '')
          || ((row?._row?.repos || []).find(x => x.name === r) || {}).branch
          || ((row?._node?.children || []).find(b => this.repoShort(b.repo) === r) || {}).name
          || '';
        return '<span class="flex items-center gap-1 overflow-hidden">'
          + shown.map(r => {
              const st = this.repoEntryState(r, branchOf(r), row?.at || '');
              // The state is the colour here, so it replaces the repo's tone.
              return '<span class="inline-flex shrink-0" data-title-tip="' + window.esc(r) + ' — '
                + window.esc(this.REPO_STATE_NOTE[st] || st) + '">'
                + this.repoMarkHtml(r, { tint: this.REPO_STATE_CLASS[st] || 'text-base-content/20', pending: 'glyph' }) + '</span>';
            }).join('')
          + (rest ? '<span class="shrink-0 font-mono text-xs text-base-content/40" data-title-tip="'
                  + window.esc(parts.slice(4).join(', ')) + '">+' + rest + '</span>' : '')
          + '</span>';
      },

      // ── The rows, flattened per grain ────────────────────────────────────
      // Tabulator sorts, filters and formats one flat object per row, so the
      // fold happens once here rather than in every column definition. `_row`
      // carries the original through for the deck the row opens; every other
      // field is a scalar or a space-joined string, which is what makes a
      // header filter typed as "web-tools" match a row showing three repos.
      get grainRows(){
        const G = this.tableGrain;
        // THE CARDS' OWN NODES, SO THE TWO LAYOUTS SHOW ONE FILTERED SET
        // (inquiry sessions-list-table-0pgckp; the owner's go-ahead of
        // 2026-12-13 took its answer to Q5). Until then this read
        // scopedSessions and ignored the repo and state chips, which were
        // hidden under the Table; they now show and narrow it as they narrow
        // the cards. sessionNodes also carries the topic, launched and
        // standing rules and the query, so none is restated here. A session
        // known only from a branch's Claude-Session trailer (a stub) is a
        // marked row at the session grain, and a record's Branches count is
        // the node's joined children rather than the record's own list. The
        // pair grain stays one row per repo the RECORD names.
        const nodes = this.sessionNodes;
        const rows = nodes.filter(n => n.kind === 'record' && n.row).map(n => n.row);
        if (G === 'session') return nodes.map(n => n.kind === 'record' && n.row
          ? this.recordGrainRow(n) : this.stubGrainRow(n));

        // The branch grain is the Branches view's Table, so its rows are that
        // view's own: its scope, window, assistant and repo chips and the
        // query, the same set its cards draw. Moved from the Sessions Table on
        // 2026-12-13, where it read the session scope windows instead.
        if (G === 'branch') {
          return this.openRows.map(b => {
            const pr = b.pr || b.prLast || null;
            const st2 = b.stats || {};
            return {
              _row: b,
              repo: this.repoShort(b.repo),
              name: b.name,
              group: b.group || '',
              at: b.date || '',
              first: b.first || '',
              // The branch's own lifespan, which is the branch-side answer to
              // the session grain's Ran and shares its bar.
              days: b.first && b.date
                ? Math.max(0, Math.round((Date.parse(b.date) - Date.parse(b.first)) / 864e5)) : 0,
              pr: pr?.number || 0,
              prState: pr ? (pr.draft ? 'draft' : (pr.state || 'open')) : '',
              ahead: b.ahead ?? 0,
              behind: b.behind ?? 0,
              adds: st2.additions || 0,
              dels: st2.deletions || 0,
              files: st2.n || b.nFiles || 0,
              sessions: (b.sessions || []).length,
              subject: b.subject || '',
            };
          });
        }

        // The pair grain: the session's own account of what it committed where,
        // joined to the branch row for the classification the record cannot
        // know (whether the branch landed). A pair with no branch row is kept
        // and says so, because the record is evidence the work happened and a
        // crawl that has not reached the branch is not evidence it did not.
        const branchAt = new Map();
        for (const b of this.allBranchRows)
          branchAt.set(this.repoShort(b.repo) + ' ' + b.name, b);
        const out = [];
        for (const r of rows) {
          for (const x of r.repos || []) {
            const b = branchAt.get(x.name + ' ' + (x.branch || ''));
            out.push({
              _row: r, _branch: b || null,
              state: r.state || '',
              id: r.id || '',
              title: this.sessionLabel(r) || '',
              repo: x.name,
              branch: x.branch || '',
              group: b?.group || '',
              lines: x.lines || 0,
              at: this.sessionLastAt(r) || '',
              first: this.sessionFirstAt(r) || '',
              mins: r.mins || 0,
              ask: r.ask || '',
            });
          }
        }
        return out;
      },
      // One session node as a flat Table row. A record carries its own
      // fields; see grainRows.
      recordGrainRow(n){
        const r = n.row;
        return {
          _row: r, _node: n, stub: false,
          state: r.state || '',
          id: r.id || '',
          title: this.sessionLabel(r) || '',
          ask: r.ask || '',
          at: this.sessionLastAt(r) || '',
          first: this.sessionFirstAt(r) || '',
          mins: r.mins || 0,
          repos: (r.repos || []).map(x => x.name).join(' '),
          // The node's joined branches: the ones the trailer and name keys
          // place under this session, which is what its card nests.
          branches: n.children.length,
          lines: (r.repos || []).reduce((n, x) => n + (x.lines || 0), 0),
          exchanges: r.exchanges || 0,
          calls: r.calls || 0,
          failures: r.failures || 0,
          files: r.filesTotal || 0,
          // OUTPUT tokens, not the total. cache_read dominates every session
          // here by two orders of magnitude (44M against 171k on a typical
          // row) and measures how much context was re-read, so a total sorts
          // the table by conversation length and calls it cost.
          out: (r.tokens || {}).output || 0,
          tools: (r.tools || []).map(t => t[0]).join(' '),
          skills: (r.skillCalls || []).map(t => t[0]).join(' '),
          agents: r.agents || 0,
          ...(r.light ? { ...Object.fromEntries(['mins', 'lines', 'exchanges', 'calls', 'failures', 'files', 'out', 'agents']
            .map(key => [key, null])), first: '', at: '' } : {}),
        };
      },
      // A stub: a session named by a branch's Claude-Session commit trailer,
      // with no record in the store. Its branches are all it has, so they give
      // its repos, its dates and its count; every other figure is null, which
      // reads as unknown rather than zero (see NUM_FILTER).
      stubGrainRow(n){
        const kids = n.children || [];
        const firsts = kids.map(b => b.first || b.date || '').filter(Boolean).sort();
        return {
          _row: null, _node: n, stub: true,
          state: 'stub', id: n.id || '', title: '', ask: '',
          at: n.at || '', first: firsts[0] || n.at || '',
          repos: [...new Set(kids.map(b => this.repoShort(b.repo)))].join(' '),
          branches: kids.length,
          ...Object.fromEntries(['mins', 'lines', 'exchanges', 'calls', 'failures', 'files', 'out', 'agents']
            .map(key => [key, null])),
          tools: '', skills: '',
        };
      },
      // The node's branches as a deck, from its Branches cell or a stub's row.
      openNodeBranches(d){
        const kids = d?._node?.children || [];
        if (kids.length) this.openBranchDetail(kids[0], kids);
      },

      // ── Columns ──────────────────────────────────────────────────────────
      // EVERY COLUMN CARRIES ITS OWN FILTER, which is the reason this tab is
      // Tabulator rather than the sortable table that shipped first. A global
      // search box answers "where does this word appear"; a filter row answers
      // "state is merged AND repo is web-tools AND failures over ten", which is
      // the question a reader brings to 344 rows and could not previously ask.
      // The filter TYPE is chosen per column: a closed domain gets a select, a
      // count gets a >= so a threshold reads as one, and free text gets a
      // substring match.
      //
      // `dflt` is the opening set. Everything else is one tap away in the
      // column menu rather than off the right edge, which is the difference
      // between a column a reader can reach and one they have to know about.
      // 76, DOWN FROM 92, AND THE FILTER INPUT IS THE FLOOR, not the number.
      // Every value here is short (shortNum caps at four characters, `44M`,
      // `2.0k`), so what the column has to hold is the ≥ box wide enough to
      // tap and type a threshold into. Below about 70 that box stops being
      // usable before the numbers stop fitting.
      // A THRESHOLD HIDES A STUB, by choice. A stub has no record, so its
      // counts are null, and null passes no "≥": a filter is a claim about
      // what the rows are, and a row that cannot answer it does not belong in
      // the answer, the rule the cards' state chip applies to stubs. The count
      // beside the table says how many rows a filter hides. Branches is the
      // exception, being a count a stub does have.
      STUB_CELL: '<span class="text-base-content/30" data-title-tip="No record: nothing to count">–</span>',
      NUM_FILTER: { headerFilter: 'number', headerFilterPlaceholder: '≥',
                    headerFilterFunc: (term, value) => !String(term ?? '').trim()
                      || value != null && value >= Number(term), hozAlign: 'right', width: 76 },
      get tableColumns(){
        const G = this.tableGrain;
        const num = (title, field, extra) => ({
          ...this.NUM_FILTER, title, field, sorter: 'number',
          ...(extra || {}),
          formatter: (c) => c.getRow().getData()._row?.light
            ? '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>'
            : c.getRow().getData().stub && c.getValue() == null ? this.STUB_CELL
            : extra?.formatter ? extra.formatter(c)
              : '<span class="tabular-nums">' + this.shortNum(c.getValue()) + '</span>',
        });
        // The minWidths below all came down with the fixed widths: they are
        // floors on a phone, not preferred sizes, and fitDataFill still hands
        // a wide screen's slack to whichever text column can take it.
        const text = (title, field, minWidth) => ({
          title, field, minWidth, headerFilter: 'input', ...this.narrowCap(),
          formatter: (c) => '<span class="block truncate">' + window.esc(c.getValue() || '') + '</span>',
        });
        // m/dd, and the filter still reads the ISO underneath. Dropping the year
        // takes the column from 100px to 64, which is 36px of a 358px phone.
        // The cost is that two years look alike, and the cache does not yet span
        // one: it runs 2026-07-29 to 2026-09-08. Put the year back here, not in
        // a formatter branch, if it ever does.
        //
        // TYPING WHAT YOU SEE HAS TO WORK. The field holds the full ISO string,
        // so a plain substring filter matches `2026-09` and silently fails on
        // `9/08`, which is the only form now on screen. The filter takes either.
        // TWO DATES, NOT A DURATION, and the pair is what replaced Ran. A span
        // stated as its endpoints says everything the elapsed figure did and one
        // thing it could not: WHEN. `Ran 2.6d` on a row dated the 8th leaves the
        // reader subtracting to learn the work began on the 5th, and gives them
        // nothing at all about a session that opened in July.
        const dateCol = (title, field) => ({
          title, field, width: 64, headerFilter: 'input', headerFilterPlaceholder: 'm/dd',
          headerFilterFunc: (term, value) => {
            const t = String(term || '').trim();
            if (!t) return true;
            const iso = String(value || '');
            return iso.includes(t) || this.shortDate(iso).includes(t);
          },
          formatter: (c) => '<span class="tabular-nums text-base-content/60">'
                          + window.esc(this.shortDate(c.getValue())) + '</span>',
        });

        if (G === 'branch') {
          return [
            { title: 'Repo', field: 'repo', width: 72, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.repoIconCell(c.getValue(), c.getRow().getData()), dflt: true },
            { ...text('Branch', 'name', 180),
              formatter: (c) => '<span class="block truncate font-mono">' + window.esc(c.getValue() || '') + '</span>',
              dflt: true },
            { title: 'State', field: 'group', width: 96, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.chipCell(c.getValue()), dflt: true },
            // The branch side of the same pair: its first commit and its last.
            { ...dateCol('First', 'first'), dflt: true },
            { ...dateCol('Last', 'at'), dflt: true },
            { ...this.NUM_FILTER, title: 'Open', field: 'days', sorter: 'number',
              formatter: (c) => c.getValue()
                ? '<span class="tabular-nums">' + c.getValue() + 'd</span>'
                : '<span class="tabular-nums text-base-content/40">same day</span>', dflt: true },
            { title: 'PR', field: 'pr', width: 88, sorter: 'number', headerFilter: 'input',
              formatter: (c) => {
                const v = c.getValue(), st = c.getRow().getData().prState;
                if (!v) return '<span class="text-base-content/30">–</span>';
                return '<span class="tabular-nums">#' + v + '</span>'
                     + (st ? ' <span class="badge badge-xs badge-ghost font-normal">' + window.esc(st) + '</span>' : '');
              }, dflt: false },
            { title: 'PR state', field: 'prState', width: 96, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.chipCell(c.getValue()), dflt: false },
            num('Ahead', 'ahead', { dflt: false }),
            num('Behind', 'behind', { dflt: false }),
            // Two columns, not one signed number: a branch that adds 400 lines
            // and one that removes 400 are opposite events, and a net of zero
            // is the shape a refactor and an empty branch share.
            num('+', 'adds', { dflt: true, width: 72,
              formatter: (c) => '<span class="tabular-nums text-success">'
                              + (c.getValue() ? '+' + this.shortNum(c.getValue()) : '') + '</span>' }),
            num('−', 'dels', { dflt: true, width: 72,
              formatter: (c) => '<span class="tabular-nums text-error/70">'
                              + (c.getValue() ? '−' + this.shortNum(c.getValue()) : '') + '</span>' }),
            num('Files', 'files', { dflt: false }),
            num('Sessions', 'sessions', { dflt: false }),
            { ...text('Subject', 'subject', 200), dflt: true },
          ];
        }

        if (G === 'edge') {
          return [
            this.stateColumn(),
            { title: 'Repo', field: 'repo', width: 72, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.repoIconCell(c.getValue(), c.getRow().getData()), dflt: true },
            this.idColumn(),
            this.nameColumn(),
            { ...text('Branch', 'branch', 180),
              formatter: (c) => '<span class="block truncate font-mono">' + window.esc(c.getValue() || '') + '</span>',
              dflt: true },
            { title: 'Branch state', field: 'group', width: 104, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.chipCell(c.getValue()), dflt: false },
            num('Lines', 'lines', { dflt: true }),
            { ...dateCol('First', 'first'), dflt: true },
            { ...dateCol('Last', 'at'), dflt: true },
            { ...text('Ask', 'ask', 220), dflt: false },
          ];
        }

        return [
          this.stateColumn(),
          // SECOND, ahead of the name, because which repos a session touched
          // narrows a row faster than its title does: four glyphs against a
          // sentence. The id sits behind them both in the column menu.
          this.reposColumn(),
          this.idColumn(),
          this.nameColumn(),
          // The span, read left to right. First then Last, so the pair runs the
          // way time does and the eye gets the order without a label saying so.
          { ...dateCol('First', 'first'), dflt: true },
          { ...dateCol('Last', 'at'), dflt: true },
          // OFF BY DEFAULT, and the bar goes with it rather than being deleted:
          // the six bands and their measurement still hold, and a reader who
          // wants the span as one figure gets it in one tap from the column
          // menu. Elapsed time is also the weakest of the three counts here,
          // since it counts the night a session was left open; Calls counts
          // what it did.
          { ...this.NUM_FILTER, title: 'Ran', field: 'mins', sorter: 'number', width: 80,
            formatter: (c) => c.getRow().getData()._row?.light
              ? '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>'
              : c.getRow().getData().stub ? this.STUB_CELL
              : this.durCell(c.getValue()), dflt: false },
          // ON BY DEFAULT since 2026-12-13: the one count a stub has, and the
          // node's joined branches rather than the record's list. The cell
          // opens those branches as a deck (openNodeBranches); a row tap
          // elsewhere still opens the session.
          num('Branches', 'branches', { dflt: true, width: 104,
            formatter: (c) => c.getValue()
              ? '<button type="button" data-branch-count class="tabular-nums hover:text-primary hover:underline"'
                + ' data-title-tip="Open these branches">' + c.getValue() + '</button>'
              : '<span class="tabular-nums text-base-content/30">0</span>',
            cellClick: (e, cell) => {
              if (e.target?.closest?.('[data-branch-count]')) this.openNodeBranches(cell.getRow().getData());
            } }),
          num('Lines', 'lines', { dflt: false }),
          num('Turns', 'exchanges', { dflt: false }),
          // The second bar, and it earns one because Ran cannot answer what it
          // looks like it answers: elapsed time counts the night a session was
          // left open, tool calls count what it did. Same scale treatment, same
          // reason, drawn faint so the eye still leads on Ran.
          num('Calls', 'calls', { dflt: true }),
          // 78 for the same reason State is 72: "Failed" needed 65px against 63.
          num('Failed', 'failures', { dflt: true, width: 78,
            formatter: (c) => c.getValue()
              ? '<span class="tabular-nums text-warning">' + c.getValue() + '</span>'
              : '<span class="text-base-content/20 tabular-nums">0</span>' }),
          num('Files', 'files', { dflt: false }),
          num('Out', 'out', { dflt: false }),
          num('Agents', 'agents', { dflt: false }),
          { title: 'Tools', field: 'tools', minWidth: 200, headerFilter: 'input',
            formatter: (c) => this.chipCell(c.getValue()), dflt: false },
          { title: 'Skills', field: 'skills', minWidth: 150, headerFilter: 'input',
            formatter: (c) => this.chipCell(c.getValue()), dflt: false },
          { ...text('Ask', 'ask', 220), dflt: false },
        ];
      },
      // ── Session and Name, the pair that had to move together ─────────────
      //
      // THE ID LEFT THE OPENING SET, which is what makes the Name column carry
      // it. `Session` cost 118px to show a value a reader almost never reads:
      // it identifies a row for a deep link, and the row itself is the link.
      // It stays one tap away in the column menu, which is also where a reader
      // who wants to FILTER by id turns it back on, since the header filters
      // and the global box both read visible columns only.
      //
      // But 9 of 344 records have neither a title nor a branch to derive one
      // from, so labelOf returns empty for them and dropping the id column
      // outright would have left those rows with nothing at all in the two
      // columns that say which session this is. The fallback draws the id in
      // the muted mono the id column used, so it still reads as an identifier
      // rather than as a name.
      // A WIDTH, not a minWidth, and the difference is the whole layout.
      // fitDataFill pours the container's slack into whichever column can grow,
      // so the one flexible column here took 490px and pushed Failed off the
      // right edge on a 1500px screen.
      //
      // 104 IS THE MEASURED FLOOR, not a guess. A glyph boxes at 16px and the
      // gap is 4, so the widest case this column ever draws, four glyphs plus
      // the overflow counter, needs 94px of content against 8px of Tabulator's
      // own cell padding. Anything under 104 clips the counter, which is the
      // one element that must not go: it is what keeps the cell from silently
      // under-reporting what a session touched. It was 300 while this column
      // held name pills, then 128 at a 6px gap.
      reposColumn(){
        return { title: 'Repos', field: 'repos', width: 104, headerFilter: 'input',
          formatter: (c) => this.repoIconCell(c.getValue(), c.getRow().getData()), dflt: true };
      },
      idColumn(){
        return { title: 'Session', field: 'id', width: 104, headerFilter: 'input',
          formatter: (c) => '<span class="font-mono">' + window.esc(c.getValue() || '') + '</span>',
          dflt: false };
      },
      // ── A CEILING ON A PHONE, and the one measurement that reads the window ─
      //
      // fitDataFill sizes a text column to its CONTENT before it fills, and
      // content does not know how wide the screen is. Measured at 390px, where
      // the table body is 358: Name settled at 240, so State and Name alone
      // filled the screen and every number was a horizontal scroll away. The
      // branch grain was worse, its name at 430 and its subject at 610.
      //
      // NARROW ONLY, so a desktop is untouched: capping there would truncate a
      // subject that has room to be read. Read at mount rather than watched,
      // since a phone does not rotate mid-read often and a grain change
      // re-reads this anyway; a rotation that outgrows the cap costs one
      // truncated column until the next switch, which is why the floor stays a
      // minWidth rather than becoming a second fixed width.
      narrowCap(){
        return (window.innerWidth || 1280) < 640 ? { maxWidth: 190 } : {};
      },
      // A launched session (one another Claude session started) carries the
      // robot after its name, the mark the List tab gives it, so the two tabs
      // label the same sessions the same way.
      nameColumn(){
        return { title: 'Name', field: 'title', minWidth: 160, headerFilter: 'input',
          ...this.narrowCap(),
          formatter: (c) => {
            const v = c.getValue(), d = c.getRow().getData();
            const name = v ? '<span class="block truncate">' + window.esc(v) + '</span>'
              : '<span class="block truncate font-mono text-base-content/40">' + window.esc(d.id || '') + '</span>';
            if (d._row?.light) return '<span data-title-tip="Session details unavailable until opened">' + name + '</span>';
            if (d.stub) return '<span class="flex min-w-0 items-center gap-1.5">' + name
                 + '<span class="shrink-0 font-mono text-xs text-base-content/30" data-title-tip="Named by a branch\'s Claude-Session commit trailer; no record in the sessions store">no record</span></span>';
            if (!d._row?.launched) return name;
            return '<span class="flex min-w-0 items-center gap-1.5">' + name
                 + '<span class="inline-flex shrink-0 text-base leading-none text-base-content/60" role="img"'
                 + ' aria-label="Launched by another session" data-session-launched-mark'
                 + ' data-title-tip="Launched by another Claude session"><i class="ph ph-robot" aria-hidden="true"></i></span></span>';
          }, dflt: true };
      },
      // The closing state, drawn as the glyph the reply itself ended with
      // rather than the key behind it, and filtered as a select because the
      // vocabulary is closed. Shared by two grains.
      stateColumn(){
        // 72, and the figure is measured rather than chosen: at 64 the header
        // read "St…" in every screenshot, its title needing 59px against the
        // 55 the cell left it. A truncated header on a one-glyph column is
        // pure loss, since the column has no other label.
        return { title: 'State', field: 'state', width: 72, headerFilter: 'list',
          headerFilterParams: { valuesLookup: true, clearable: true },
          hozAlign: 'center',
          formatter: (c) => {
            const d = c.getRow().getData(), row = d._row;
            if (d.stub) return '<span class="inline-flex text-base leading-none text-base-content/40" role="img" aria-label="No record"'
              + ' data-title-tip="Named by a branch\'s Claude-Session commit trailer; no record in the sessions store">'
              + '<i class="ph ph-file-dashed" aria-hidden="true"></i></span>';
            if (row?.light) return '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>';
            return '<span class="text-base leading-none">' + window.esc(this.sessionStateMark(row)) + '</span>';
          }, dflt: true };
      },

      // The `dflt` set until the reader edits one, then theirs, remembered per
      // grain so switching away and back does not throw away a column set they
      // just built.
      //
      // PURE, and it has to be: this getter is read during render, and seeding
      // the store from inside it would be a write on a reactive field in the
      // middle of the effect that reads it.
      get tableCols(){
        const held = this.tableCols_ && this.tableCols_[this.tableGrain];
        return held || this.tableColumns.filter(c => c.dflt).map(c => c.field);
      },
      toggleCol(field){
        const on = this.tableCols;
        const i = on.indexOf(field);
        // Never down to nothing: a table with no columns is a row count with
        // chrome around it, and the reader has no way back except a reload.
        const next = i < 0 ? [...on, field] : on.length > 1 ? on.filter(k => k !== field) : on;
        this.tableCols_ = { ...(this.tableCols_ || {}), [this.tableGrain]: next };
        const t = this.tabulator;
        if (t) { try { i < 0 ? t.showColumn(field) : on.length > 1 && t.hideColumn(field); } catch {} }
      },

      // ── Height ───────────────────────────────────────────────────────────
      // MEASURED, because the chrome above the table is not a constant: the
      // grain pills, the filter box and the scope chips wrap differently at
      // every width, and the backfill line appears only sometimes. A guess at
      // that height was what the retired h-[calc(100dvh-18rem)] encoded, and it
      // never applied at all: Tabulator writes its height inline, so the class
      // lost to the library rather than to the compiler. Measured 2026-09-08
      // against a bare element, that arbitrary value compiles fine.
      //
      // Against the SCROLLER'S bottom rather than the viewport's, since this
      // pane sits inside `h-full overflow-y-auto` and that container, not the
      // window, is the edge a row must not cross. The floor is what a phone
      // gets when the chrome has already pushed the table below the fold: a
      // short table that scrolls itself beats a long one that cannot.
      tableHeight(){
        const host = this.tableHostEl();
        if (!host) return 420;
        // Walk to the scroll container, accumulating what sits BELOW the table
        // on the way: an ancestor's bottom padding is inside the scroller and
        // pushes the page just as a row does. Missing one pb-8 left 24px of
        // page scroll under a table that otherwise fitted.
        let bottom = window.innerHeight, below = 0;
        for (let e = host; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (e !== host) below += parseFloat(cs.paddingBottom) || 0;
          below += parseFloat(cs.marginBottom) || 0;
          const o = cs.overflowY;
          if (e !== host && (o === 'auto' || o === 'scroll')) {
            bottom = Math.min(bottom, e.getBoundingClientRect().bottom);
            break;
          }
        }
        return Math.max(260, Math.round(bottom - host.getBoundingClientRect().top - below));
      },
      // One watcher for the component's life, not one per mount: mountTable runs
      // on every grain change and destroys the table each time, so attaching
      // here would stack a watcher per switch.
      //
      // A RESIZE LISTENER WAS NOT ENOUGH, and the gap is what the reader saw.
      // The height is measured once at mount, and the chrome above the table is
      // not settled then: the crawl bar arrives, the backfill note appears once
      // the rows are read, a chip row wraps as its counts land. Every one of
      // those moves the host DOWN without changing the window's size, so
      // nothing fired and the table kept a height that no longer fitted.
      // Measured by inserting one line of chrome after the build: the scroll
      // container overflowed by 32px while the document reported none, which is
      // the inner view scrolling and the page looking fine.
      //
      // Watching the ancestors cannot loop. tableHeight is a function of the
      // host's TOP and the scroller's bottom, and the host's own height moves
      // neither, so a refit cannot trigger the condition that caused it.
      // Per host: the Sessions and Branches tables sit under different
      // ancestors, so a move between them re-points the observer.
      watchTableHeight(){
        const host = this.tableHostEl();
        if (!host || this._tableFitHost === host) return;
        if (this._tableFit) window.removeEventListener('resize', this._tableFit);
        try { this._tableRO?.disconnect(); } catch {}
        this._tableFitHost = host;
        const fit = () => {
          if (!this.tabulator) return;
          const want = this.tableHeight();
          // An epsilon, so a sub-pixel settle does not write a height per frame.
          if (Math.abs(want - Math.round(host.getBoundingClientRect().height)) > 2) {
            try { this.tabulator.setHeight(want); } catch {}
          }
        };
        this._tableFit = fit;
        window.addEventListener('resize', fit);
        if (!window.ResizeObserver) return;
        this._tableRO = new ResizeObserver(fit);
        for (let e = host.parentElement, n = 0; e && n < 8; e = e.parentElement, n++) {
          this._tableRO.observe(e);
          const o = getComputedStyle(e).overflowY;
          if (o === 'auto' || o === 'scroll') break;
        }
      },
      _tableFit: null,
      _tableFitHost: null,
      _tableRO: null,

      // ── Mount ────────────────────────────────────────────────────────────
      // Rebuilt on a grain change rather than re-fed, because the column set is
      // the grain: three of the four columns differ, and Tabulator's setColumns
      // keeps sorts and filters pointed at fields the new grain does not have.
      // Rebuilding drops the filter row too, which is the honest behaviour when
      // the thing being filtered has changed shape.
      async mountTable(){
        if (!this.authed) return;
        const host = this.tableHostEl();
        if (!host) return;
        if (!(await this.ensureTabulator())) return;
        if (this.tabulator) { try { this.tabulator.destroy(); } catch {} this.tabulator = null; }
        // Shut the data gate for the duration of the build. syncTableData reads
        // this, so an empty value both stops it feeding the outgoing table its
        // successor's rows and makes the reopening below a signal in its own
        // right. See the comment on syncTableData.
        this._tableGrain = '';
        const cols = this.tableColumns;
        const on = this.tableCols;
        this.tabulator = new window.Tabulator(host, {
          data: this.grainRows,
          // fitDataFill, and the two neighbours are both wrong here.
          // fitColumns overrides every width chosen above; fitDataStretch keeps
          // them but pours all the slack into the LAST visible column, which is
          // a number whenever the reader's column set ends on one, so Failed
          // rendered five inches wide. Fill puts the slack in the row rather
          // than in a column.
          layout: 'fitDataFill',
          // 30, and it is the option that sets this rather than any cell: the
          // tallest thing in a row measures 21px (a line of text at the table's
          // own 14px, or a badge at 20px), and Tabulator's cell padding adds 4
          // top and bottom. 29 is what the content needs, so 44 and then 36
          // were both spending air. No cell's markup forces the row.
          rowHeight: 30,
          // A MEASURED PIXEL HEIGHT, not a percentage: a percentage resolves
          // against a parent that has no height of its own here, so it read as
          // auto and the table grew to its content.
          height: this.tableHeight() + 'px',
          placeholder: this.tableGrain === 'branch' ? 'No branches here.'
            : 'Nothing at this grain in ' + this.sessionScopeMeta.label + '.',
          columnDefaults: { headerFilterLiveFilter: true, resizable: 'header' },
          initialSort: [{ column: 'at', dir: 'desc' }],
          columns: cols.map(c => ({ ...c, visible: on.includes(c.field) })),
        });
        this.tabulator.on('rowClick', (e, row) => {
          // A tap inside the filter row is a filter, not a navigation.
          if (e.target?.closest?.('.tabulator-header-filter')) return;
          // And a tap on a repo glyph is a question about that glyph. title-tip.js
          // opens on pointerdown, so without this the tap would name the repo
          // and navigate away from the row in the same gesture, which is the
          // one thing that would make an icon column unusable on a phone.
          if (e.target?.closest?.('[data-title-tip]')) return;
          if (e.target?.closest?.('[data-branch-count]')) return;
          this.openTableRow(row.getData());
        });
        // BOTH events, because either alone is wrong at one end. dataFiltered
        // fires DURING the build, before rows exist, so an optimistic count set
        // after the constructor is overwritten with zero; tableBuilt fires once
        // and never again as filters narrow.
        const count = () => { this.tableShown = this.tabulator?.getDataCount('active') ?? 0; };
        // Re-measure once the table exists. The height above is read before the
        // build, so anything that settles during it (a chip row wrapping as the
        // count line fills, a font swapping) moves the host after the reading
        // that sized it.
        this.tabulator.on('tableBuilt', () => {
          count();
          try { this.tabulator.setHeight(this.tableHeight()); } catch {}
          // Reopening the gate is the signal, not a step before one: this
          // property is reactive and syncTableData reads it, so the write
          // re-runs that effect and any rows that landed during the build are
          // fed here. Rows arriving mid-build were otherwise lost twice over,
          // since the constructor's read of grainRows predates them and
          // replaceData on a table that has not finished building rejects.
          this._tableGrain = this.tableGrain;
        });
        this.tabulator.on('dataFiltered', count);
        this.watchTableHeight();
      },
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
      syncTableData(where){
        // All three reads run unconditionally, and that is the point: they are
        // what make the rows, the table and the gate dependencies of the effect,
        // and they have to run on the pass where there is no table yet, since
        // that is the pass the fault happens on.
        const rows = this.grainRows;
        const built = this._tableGrain;
        const t = this.tabulator;
        // A grain change fires the mount effect and this one together. The
        // mount rebuilds in $nextTick, so feeding the outgoing table its
        // successor's rows first would paint a frame of blank cells against
        // columns the new rows have no fields for.
        if (!t || built !== this.tableGrain) return;
        if (where && where !== (this.tab === 'branches' ? 'branches' : 'sessions')) return;
        Promise.resolve(t.replaceData(rows))
          .then(() => { this.tableShown = this.tabulator?.getDataCount('active') ?? 0; })
          .catch(() => {});
      },
      // Empty while no table stands, and the grain the standing one was built
      // for otherwise.
      _tableGrain: '',
      tableShown: 0,
      // THE GLOBAL BOX IS NOT HERE ANY MORE. It lived on this row until
      // 2026-09-10 and matched the VISIBLE columns, so turning a column off
      // changed what a search could find, and the List tab beside it had no
      // text search at all. The Activity query (activityQuery) narrows the rows
      // BEFORE they reach `grainRows`, so both tabs answer one query and the
      // fields it matches no longer depend on which columns are showing. The
      // per-column header filters are untouched and are still how a precise
      // question is asked here.
      // Open what the row is. Every grain lands on a real deck rather than a
      // detail of its own: the table is where you FIND the row, and the cards
      // are still where you read it.
      openTableRow(d){
        const G = this.tableGrain;
        // A stub has no session to read, so its row opens its branches.
        if (G === 'session') return d._row ? this.openSessionDetail(d._row, this.tableActiveRows()) : this.openNodeBranches(d);
        // The deck swipes the table's rows in the order the reader sorted and
        // filtered them, as the cards' deck swipes the cards.
        if (G === 'branch') return this.openBranchDetail(d._row, this.tableActiveRows());
        if (d._branch) return this.openBranchDetail(d._branch);
        return this.openSessionDetail(d._row);
      },
      // The one figure the header owes the reader, and the reason it names the
      // unit: under the pair grain these are pairs, and a filtered pair count
      // read as a session count is off by however many repos the sessions
      // touched.
      tableActiveRows(){
        try { return (this.tabulator?.getData('active') || []).map(d => d._row).filter(Boolean); }
        catch { return []; }
      },
      get tableCount(){
        if (this.sessionSearchPending && this.tableGrain !== 'branch') return 'Searching…';
        const total = this.grainRows.length;
        const n = this.tabulator ? this.tableShown : total;
        const g = this.grainMeta;
        return n === total ? n + ' ' + (n === 1 ? g.unit : g.units)
                           : n + ' of ' + total + ' ' + g.units;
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
        return this.tally(this.allSessionRows.filter(r => this.passesLaunched(r)).map(r =>

          (r.repos || []).filter(x => x.branch && x.branch !== 'main').length));
      },
      get countsSessionsPerBranch(){
        return this.tally(this.allBranchRows.map(b => (b.sessions || []).length));
      },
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
      // The declared-authorship table, docs/assistant-branches.csv on the hub,
      // at the ref the selection names for it (else main). Read once at mount and handed to the kit; a branch with no
      // prefix, trailer or session then classifies by its row instead of
      // falling to `unknown`. The rows are rebuilt through the memo's revision
      // counter, since the kit's map is not reactive. Optional by
      // construction: without a token the read may 404 and the view is the
      // same view with fewer declared rows.
      async loadDeclaredAuthors(){
        if (!window.assistantMark?.declare || !window.Csv?.rows) return;
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools' });
          const raw = (await gh.get('docs/assistant-branches.csv')).text;
          const n = window.assistantMark.declare(window.Csv.rows(raw));
          if (n) this._activityRev++;
        } catch {}
      },
      branchAssistantMark(row){
        const a = this.branchAssistant(row);
        return window.assistantMark?.svg?.(a, { cls: 'w-4 h-4 shrink-0' }) || '';
      },
      // The single mark's tooltip; past one session the menu's own count
      // tooltip (kits/session-marks.js) speaks instead.
      branchAssistantTitle(row){
        const a = this.branchAssistant(row);
        const label = window.assistantMark?.label?.(a) || window.assistantMark?.LABEL?.[a] || a;
        if (this.branchSessionUrl(row)) return 'Open the ' + label + ' session that authored this branch'
          + (row?.sessionsExact ? '' : ' (approximate: read from the branch tip)');
        return label + ' branch';
      },
      // A Claude row's sessions as kits/session-marks.js draws them, the same
      // rendering the branch takeover uses: the plain mark for one session, and
      // past one the mark with its count, opening a menu of every session.
      branchSessionMarks(row){
        const urls = row?.sessions?.length ? row.sessions : [this.branchSessionUrl(row)];
        return window.sessionMarks?.html?.(urls, {
          rows: this.sessionRows_, title: this.branchAssistantTitle(row), start: true,
          btn: 'flex items-center gap-0.5 hover:opacity-75 transition-opacity cursor-pointer',
          note: row?.sessionsExact ? '' : '(approximate: read from the branch tip)' }) || '';
      },
      branchSessionUrl(row){
        const a = this.branchAssistant(row);
        // Only Claude currently has public web session URLs; ignore any ancestor session URLs on other assistants
        return a === 'claude' ? (row?.session || '') : '';
      },
      // Five states, not two. "No PR" used to mean "no OPEN PR", which on a
      // list where most rows are branches whose PR already merged said nothing
      // at all and said it confidently. What a reader needs from a branch is
      // what became of it: still open (draft or ready), merged, closed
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
      // What the state means in words, for the pill's tooltip and for anything
      // that needs to name it without re-deriving it.
      BRANCH_STATE_NOTE: {
        ready: 'Open pull request, ready for review',
        draft: 'Open pull request, still a draft',
        merged: 'Its pull request merged: the work shipped and the branch stayed',
        closed: 'Its pull request was closed without merging',
        nopr: 'No pull request has ever been opened for this branch',
        unknown: 'Older than the PR index reaches, so whether it had one is not known here',
      },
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
             : s === 'merged' ? 'border-secondary/40 bg-secondary/10'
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
      // The same vocabulary as branchAccent, at tile strength: the Sessions
      // pane's nested branches are surfaces rather than rows behind a rail, so
      // the state has to arrive as a tint and a hairline instead of as a
      // 4px stripe. Same hues, same meanings, and the same DASHED treatment for
      // `unknown`, which is the one state that is an absence of knowledge
      // rather than an outcome and would otherwise be indistinguishable from
      // `nopr` here exactly as it was in the branch list before the rail
      // carried it.
      //
      // ONLY MULTIPLES OF TEN. Measured 2026-08-19 against this app's own
      // stylesheet: bg-success/10, /15, /25 and /45 all compute to transparent,
      // and text-base-content/40 to full strength, so a step the build does not
      // generate fails by rendering the OPPOSITE of the intent rather than by
      // rendering nothing. The bracket form (/[5%]) does not generate either.
      // That is why these fills are /10 while branchAccent's rail rows still
      // carry a /5 that has never drawn; raising those changes how the Branches
      // pane looks, which is a separate decision from this one.
      //
      // It also settles the level: a container states its branch state on a
      // RAIL, and a nested tile states it as a FILL. Two levels, two channels,
      // so a tinted tile inside a railed card never reads as one surface.
      branchTileAccent(row){
        const s = this.branchState(row);
        // A FILL is for live work. Merged is finished, and a session's tiles
        // are merged four times out of five (329 of 398 branch rows), so
        // filling them violet paints the common case loudest and leaves the
        // open branch competing with it. Merged keeps the hue on its border and
        // its glyph and gives up the fill; closed keeps a fill, because a
        // branch closed unmerged is the one that wants a second look.
        return s === 'ready' ? 'border-success/40 bg-success/10'
             : s === 'draft' ? 'border-warning/40 bg-warning/10'
             : s === 'merged' ? 'border-secondary/30 bg-base-200/50'
             : s === 'closed' ? 'border-error/40 bg-error/10'
             : s === 'unknown' ? 'border-base-300 border-dashed bg-base-200/50'
             : 'border-base-300/60 bg-base-200/50';
      },
      // A branch LINE in a session row's list: a plain surface, since the
      // state is in the line's mark. While the branch deck shows the branch,
      // the line is marked with an inset ring in its state's colour.
      branchLineClass(row){
        if (!this.branchIsOpen(row)) return 'bg-base-100';
        return 'bg-base-100 ring-2 ring-inset ' + this.branchTileAccent(row).split(' ')
          .filter(c => c.startsWith('border-') && c !== 'border-dashed')
          .map(c => c.replace('border-', 'ring-')).join(' ');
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
      // The tooltip, as a METHOD rather than an inline expression. It carries
      // an apostrophe and a blank line, and an x-bind is a JS expression inside
      // an HTML attribute inside a template literal: three quoting layers, and
      // the first version of this parsed as none of them. Alpine reported it,
      // the console-error gate in the suite caught the report, and the lesson
      // is the cheap one: prose belongs in a function.
      branchLineTitle(row){
        const l = this.branchLine(row);
        if (!l) return '';
        return l.pr
          ? l.text + '\n\nThe title of this branch\'s pull request.'
          : l.text + '\n\nThe subject of the branch\'s newest commit. No pull request is '
            + 'known for it, so this is the closest thing to a description the crawl holds.';
      },
      // The mark beside the #-number, or null for a ready open PR, which needs
      // none: the number IS the open PR, and the row's green rail says the
      // rest. GitHub's own vocabulary for the glyphs, so the marks read
      // without a legend.
      BRANCH_STATE_MARK: {
        merged: { icon: 'ph-git-merge', cls: 'text-secondary/70' },
        closed: { icon: 'ph-x-circle', cls: 'text-error/70' },
        draft: { icon: 'ph-git-pull-request', cls: 'text-warning' },
      },
      branchStateMark(row){ return this.BRANCH_STATE_MARK[this.branchState(row)] || null; },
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
          toast?.('stack', 'Staged ' + added + ' file' + (added === 1 ? '' : 's') + ' from ' + name +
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
      treeUrl(repo, name){ return window.RepoAddress.github.tree(repo, name); },
      compareUrl(repo, def, name){ return window.RepoAddress.github.compare(repo, def, name); },
      commitsUrl(repo, name){ return window.RepoAddress.github.commits(repo, name); },
      prUrl(repo, n){ return window.RepoAddress.github.pull(repo, n); },

      // ── The branch menu ──────────────────────────────────────────────────
      // The app is a wrapper over GitHub, not a wall, so every view keeps a
      // route to the GitHub presentation of what it is showing; for an Open row
      // that is a whole small set, not one link, which is what earns a menu.
      // The panel's geometry is the sidebar repo menu's (window.__app.
      // anchorMenu), so the two anchored menus behave identically.
      branchMenuAt: null,        // { x, y } viewport coords, or null when closed
      menuBranch: null,          // the row the open menu speaks for
      BRANCH_MENU_W: 224,        // wider than the repo menu: labels carry a #number
      openBranchMenu(row, ev){
        // Two panels serve this view (this one, and the shell's for the repo
        // chip beside it), so opening either puts the other away rather than
        // leaving a hover to strand one on screen.
        window.__app?.closeRepoMenu?.();
        this.closeRowCard();       // three panels now, and one at a time
        this.menuBranch = row;
        // Left-aligned: this trigger leads its row's action line, so a
        // right-aligned panel would open away from the button. anchorMenu takes
        // the element as readily as the event, which is what the hover path
        // hands it (a spent event has no currentTarget left to read).
        this.branchMenuAt = window.__app?.anchorMenu?.(
          ev, this.branchMenuItems.length, { width: this.BRANCH_MENU_W, align: 'left' }) || null;
      },
      // Hover-to-open, on the shell's timings and its pointer test, so every
      // anchored menu in this app behaves the same way. Touch is unaffected:
      // there is no hover to read, and a tap already opens the menu.
      _brOpenT: null,
      _brCloseT: null,
      hoverBranchMenu(row, ev){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        const el = ev?.currentTarget;
        this.cancelBranchClose();
        if (this.branchMenuAt && this.menuBranch === row) return;
        // The delay applies to a swap too, so a pointer travelling to the open
        // panel does not re-aim it at every trigger it passes on the way.
        this._brOpenT = setTimeout(() => this.openBranchMenu(row, el), shell.HOVER_OPEN_MS);
      },
      hoverLeaveBranchMenu(){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        this.cancelBranchClose();
        this._brCloseT = setTimeout(() => { this.branchMenuAt = null; }, shell.HOVER_CLOSE_MS);
      },
      cancelBranchClose(){ clearTimeout(this._brOpenT); clearTimeout(this._brCloseT); },

      // ── The row's repo chip ──────────────────────────────────────────────
      // The whole repo in one grouped list, filling the shell's one anchored
      // panel (the sidebar's), not a third one of this view's own: same
      // geometry, same hover, so the reader learns the control once. The
      // 'repo' kind rather than 'github' because this is the only route to the
      // repo from here. The sidebar can split the same material across two
      // buttons, since its rows open repos and its list shows the siblings; a
      // row about a BRANCH, in a view with no sidebar on screen, has neither.
      // Left-aligned, since the chip leads its row.
      repoChipMenu(repo, ev){
        window.__app?.toggleRepoMenu?.(repo, ev, 'repo', this.chipOpts(repo));
      },
      repoChipHover(repo, ev){
        this.cancelBranchClose();
        window.__app?.hoverRepoMenu?.(repo, ev, 'repo', this.chipOpts(repo));
      },
      // The one row only this view can offer: narrow the list to this repo, or
      // widen it again. It is the repo chips' action reached from the row you
      // are already reading, which is where the question is asked ("just this
      // one") and one scroll away from where the chips are.
      //
      // It names the repo AND what is being narrowed, since the menu is read
      // after the pointer has left the row it belongs to and sits above a list
      // of rows that all name repos: "Only web-tools" left it to the reader to
      // work out only-what.
      chipOpts(repo){
        const on = this.activeRepoFilter === repo;
        return { align: 'left', extra: [{
          key: 'only',
          label: on ? 'Show all repos' : 'Show ' + this.repoShort(repo) + ' branches only',
          icon: on ? 'ph-list-bullets' : 'ph-funnel',
          run: () => { this.openRepoFilter = on ? '' : repo; },
        }] };
      },
      repoChipLeave(){ window.__app?.hoverLeaveMenu?.(); },
      // The repo's own declared mark (its estate card icon), so a row is
      // identifiable before its name is read. Falls back to the sidebar's copy
      // of the same cache, then to a neutral glyph for a repo that declares
      // none or whose card has not loaded.
      // Matched on the SHORT name as well as the full one: the estate list
      // holds `owner/repo` and a table row holds `repo`, and the Table tab

      // reads this per cell. Falling through to the neutral glyph on a name
      // mismatch would have made every row's icons look declared and be wrong.
      repoIcon(repo){
        return this.repoEntry(repo)?.icon || 'ph-bookmark-simple';
      },
      repoEntry(repo){
        const hit = (list) => (list || []).find(e =>
          e.repo === repo || this.repoShort(e.repo) === repo);
        return hit(this.entries) || hit(window.__app?.estateRepos) || null;
      },
      // The whole mark, drawn by kits/repo-mark.js: the SVG the manifest names,
      // else the hub's drawn mark for the repo, else the glyph, in its tone and
      // weight. Every repo mark this view draws goes through here, so the rows,
      // the cards and the table cannot draw one repository two ways. `o` is
      // RepoMark.html's.
      //
      // A REPO THAT DECLARES NO MARK OF ITS OWN is drawn from its parent where
      // it has one: the parent's mark, smaller, inside a dashed ring (the
      // owner's pick on 2026-11-17, from eleven mocked treatments). Without a
      // parent it is its first letter in the same ring. Either replaces
      // RepoMark's generic bookmark, which drew every such repo alike.
      repoMarkHtml(repo, o = {}){
        const e = this.repoEntry(repo);
        if (!e?.icon && !e?.mark && repo) {
          const parent = this.satelliteParentOf(repo);
          const inner = parent
            ? (window.RepoMark?.html(this.markFor(parent), { ...o, cls: 'text-[0.6em]' }) || '')
            // The letter is drawn by CSS from an attribute, so the mark adds
            // no text to what it sits in: a row's text, a table cell's filter.
            : '<span class="text-[0.55em] font-semibold leading-none after:content-[attr(data-l)]" data-l="' + window.esc(this.repoShort(repo).charAt(0).toUpperCase()) + '"></span>';
          return '<span class="relative inline-grid place-items-center size-[1em] shrink-0 ' + window.esc((o.cls || 'text-base') + ' ' + (o.tint || '')) + '" aria-hidden="true">'
            + '<span class="absolute inset-0 rounded-full border-[1.5px] border-dashed border-current opacity-70"></span>' + inner + '</span>';
        }
        return window.RepoMark?.html(this.markFor(repo), o) || '';
      },
      // The estate member a repo belongs to, as the shell's satellite claims
      // say (a listing in the parent's `satellites`, else the name rule), and
      // failing those the name rule applied to a name the claims never see,
      // such as a folder a session ran in (budget-drs-acfr.partial). Memoised
      // per name for as long as the estate's configs are the same object.
      satelliteParentOf(repo){
        const S = window.__app, confs = S?.estateConfigs;
        if (!SAT_MEMO || SAT_MEMO.confs !== confs) SAT_MEMO = { confs, map: new Map() };
        const memo = SAT_MEMO.map;
        if (memo.has(repo)) return memo.get(repo);
        const owner = (this.registry() || '').split('/')[0];
        const full = repo.includes('/') ? repo : owner + '/' + repo;
        let parent = S?.satelliteParent?.(full)?.host || '';
        if (!parent) {
          const name = this.repoShort(repo);
          parent = Object.keys(confs || {}).filter(n => confs[n]?.estate === true && name.startsWith(this.repoShort(n) + '-'))
            .sort((a, b) => b.length - a.length)[0] || '';
        }
        memo.set(repo, parent);
        return parent;
      },
      // The spec from the entry as it stands, with its file's read result once
      // there is one. Only the read is kept, by file, so a config that changes
      // a glyph or a tone shows on the next render. The read is asked outside
      // the render that wanted it, once per file, so a binding never writes the
      // state it reads (the shell's projectIconSrc does the same).
      markFor(repo){
        const M = window.RepoMark;
        if (!M) return null;
        const e = this.repoEntry(repo);
        const s = M.spec(e, e?.repo || repo);
        if (!s.mark) return s;
        const key = s.mark.repo + '@' + s.mark.ref + ':' + s.mark.path;
        if (!MARKS_ASKED.has(key)) {
          MARKS_ASKED.add(key);
          queueMicrotask(() => M.load(s).then((l) => { this.markSvgs = { ...this.markSvgs, [key]: l.svg }; }));
        }
        return key in this.markSvgs ? { ...s, svg: this.markSvgs[key] } : s;
      },
      markSvgs: {},
      get branchMenuStyle(){
        return window.__app?.menuStyle?.(this.branchMenuAt) || 'left:-9999px;top:-9999px';
      },
      get branchMenuItems(){
        const r = this.menuBranch;
        if (!r) return [];
        // Whichever PR the row is about, not only an open one: a merged PR's
        // files and checks are exactly what a reader wants after asking what
        // became of a branch, and the row's number now reaches it.
        const pr = this.rowPR(r);
        return [
          { key: 'tree', label: 'Files at branch', icon: 'ph-folder-open', external: true },
          { key: 'compare', label: 'Compare to ' + r.def, icon: 'ph-git-diff', external: true },
          { key: 'commits', label: 'Commits', icon: 'ph-git-commit', external: true },
          { key: 'dropFile', label: 'Drop a file here', icon: 'ph-tray-arrow-down', external: true },
          // With a PR, the two tabs worth a direct route (the PR itself is the
          // row's #-number). Without an OPEN one, the action the row could not
          // reach: a merged branch that kept going wants a new PR as much as a
          // never-proposed one does, so this is gated on r.pr and not on pr.
          pr && { key: 'prFiles', label: 'Files changed (#' + pr.number + ')', icon: 'ph-file-magnifying-glass', external: true },
          pr && { key: 'prChecks', label: 'Checks (#' + pr.number + ')', icon: 'ph-check-circle', external: true },
          !r.pr && { key: 'newPr', label: 'New pull request', icon: 'ph-git-pull-request', external: true },
          // The one row here that does not open github.com, and the one that
          // earns the exception: a branch name is long, hyphenated, and typed
          // into git commands and #gh= addresses, with no address bar to lift
          // it from, so it is the ADDRESS of everything the other rows open.
          // Staging left this menu on 2026-08-18 because it is not that: it
          // acts on this app's own Stage. A compare link had a row too and did
          // not earn it, since Compare opens the page the URL names and the
          // browser copies it from there.
          { key: 'copyName', label: 'Copy branch name', icon: 'ph-copy' },
        ].filter(Boolean);
      },
      runBranchMenu(key){
        const r = this.menuBranch;
        this.branchMenuAt = null;
        if (!r) return;
        const cmp = this.compareUrl(r.repo, r.def, r.name);
        const go = u => window.open(u, '_blank', 'noopener');
        if (key === 'tree') return go(this.treeUrl(r.repo, r.name));
        if (key === 'compare') return go(cmp);
        if (key === 'commits') return go(this.commitsUrl(r.repo, r.name));
        if (key === 'dropFile') return go(this.dropFileUrl(r));
        if (key === 'prFiles') return go(this.prUrl(r.repo, this.rowPR(r).number) + '/files');
        if (key === 'prChecks') return go(this.prUrl(r.repo, this.rowPR(r).number) + '/checks');
        if (key === 'newPr') return go(cmp + '?expand=1');
        if (key === 'copyName') return this.copyText(r.name, 'Branch name copied');
      },
      async copyText(text, msg){
        const toast = window.Alpine.store('toast');
        try { await navigator.clipboard.writeText(text); toast?.('check', msg, 'alert-success', 2400); }
        catch { toast?.('warning-circle', 'Could not copy', 'alert-warning', 2800); }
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
      // The two numbers the ROW shows, which are not the same as the two the
      // hover shows. `lead` rides the files glyph and `added` rides a second
      // one; removals, renames and line totals stay in the hover, since the
      // row's budget is two numbers and those are the two a reader scans for.
      // A cache that knows only a total puts it on the lead rather than
      // splitting a number it does not have: one honest number beats two where
      // one of them is a guess.
      fileParts(row){
        const f = this.fileStats(row);
        if (!f) return null;
        return f.split === false ? { lead: f.n, added: 0 }
                                 : { lead: f.changed, added: f.added };
      },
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
          out.push(num(f.n) + (f.n === 1 ? ' file' : ' files') + ' changed against ' + (row.def || 'the default branch'));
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
      // What the chip says on hover: the whole partition in a sentence, and
      // what a tap will do. It no longer pastes paths, because the paths are
      // now a surface rather than a tooltip, and a tooltip that lists twelve of
      // them under a clause about the OTHER class is how this got confusing.
      verdictTitle(row, part){
        const v = this.verdictOf(row);
        if (!v) return '';
        const def = row.def || 'the default branch';
        const parts = [v.nLanded + ' landed on ' + def, v.nDiffers + ' differ', v.nMissing + ' missing'];
        return 'Of ' + v.nUnique + (v.nUnique === 1 ? ' path' : ' paths') + ' this branch touched: '
             + parts.join(', ') + '.'
             + (v.noBase ? ' No shared ancestor, so this spans more than the branch.' : '')
             + (part === 'missing'
                 ? ' Open the ' + v.nMissing + ' files that are on neither this path nor these bytes.'
                 : '');
      },
      // ── The file card ────────────────────────────────────────────────────
      //
      // A styled panel over one of the row's two file pairs, one for new files
      // and one for changed. It replaces the `title` attribute those two carried,
      // and the reason is what a title cannot be: one string, in the browser's
      // own type, at the browser's own delay, with no links in it. What a reader
      // wants from a file count is the FILES, openable.
      //
      // It opens on what the crawl already stored, which is a SHAPE rather than a
      // list: how many of each extension and each top-level folder, complete as
      // counts and costing nothing. The file NAMES need the compare, so that is
      // fetched when the card opens and swapped in underneath. Paint, then
      // enrich, the order the Files pane already uses.
      //
      // The compare is the expensive read on this estate (most of a megabyte on
      // the hub, 88% of it one generated file's patch), so this leans on
      // BranchBrief's own 60-second memo rather than keeping a cache of its own:
      // hovering one row twice is a single call, and opening the branch detail
      // afterwards is none, since the takeover reads through the same memo. That
      // is also why the card does not store paths in the crawl cache. A path list
      // per branch across the estate is hundreds of kilobytes read on every
      // Activity load, to save a call on the rows a reader actually hovers.
      ROW_CARD_W: 384,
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
      branchTip: null, branchTipClose: '', _branchTipT: null, _branchTipWired: false,
      rowCard: null,        // { repo, name, base, cls, count, shape, lines }
      rowCardAt: null,      // { x, y } from the shell's shared anchor geometry
      rowCardRead: null,    // { key, loading, error, noBase, files }
      rowCardHere: null,    // { n, total, ts, asked } — the turn under the header

      rowCardKey(repo, name, base){ return repo + '@' + name + '...' + (base || ''); },
      // ── How tall a row card is allowed to be, stated ONCE ────────────────
      // It was a max-h-[60vh] class on the panel and a separate 60vh passed to
      // anchorMenu, and the two disagreeing is exactly the defect this pane
      // just shipped: the anchor believed a nine-row estimate, put the card at
      // 530 in an 800px viewport, and a fifth of it fell below the fold. Two
      // numbers for one height is the shape of that bug, so there is one now
      // and both readers take it from here.
      //
      // Half the viewport, and never more than 480px. The fraction keeps it a
      // CARD on a phone rather than a takeover; the pixel ceiling is what stops
      // a tall desktop monitor turning 60vh into an 840px wall of prose. What
      // does not fit scrolls, and the deck is a tap away for the whole thing.
      CARD_MAX_VH: 0.5,
      CARD_MAX_PX: 480,
      rowCardMaxH(){
        return Math.min(Math.round(window.innerHeight * this.CARD_MAX_VH), this.CARD_MAX_PX);
      },
      // Position, height and now WIDTH, all inline, all off the constants the
      // anchor is given. `min()` against the viewport keeps the phone clamp the
      // class used to carry; fit-content is what lets a two-line card be a
      // two-line card instead of an empty 35rem box.
      get rowCardStyle(){
        const at = window.__app?.menuStyle?.(this.rowCardAt) || 'left:-9999px;top:-9999px';
        const fit = this.rowCard?.kind === 'prose' || this.rowCard?.kind === 'headlines';
        const w = fit ? this.REPLY_CARD_W : this.ROW_CARD_W;
        return at + ';max-height:' + this.rowCardMaxH() + 'px'
          + ';max-width:min(' + w + 'px, calc(100vw - 1rem))'
          // A floor for the list cards, whose rows are label-then-count and
          // read as a ragged pair without one. Prose has no floor: a short
          // state is meant to make a short card. Nor do headlines: a topic
          // of short ones makes a narrow card.
          + (fit ? '' : ';width:' + w + 'px');
      },
      // A SNAPSHOT, not the row: allBranchRows rebuilds on every refresh, so a
      // held row would go stale under an open card. Everything the head and the
      // shape need is copied in; the list arrives from the read below.
      // The row's card, in two kinds. `files` opens over one of the three file
      // counts; `commits` opens over one of the two arrows, which said only
      // "commits ahead of / behind main" in a title attribute nobody on a phone
      // could reach. One panel, one anchor, one hover rule, two bodies.
      // The branch row's cards answer to the same toggle, and to one identity.
      // The hover guard used to compare the branch NAME and the class, which
      // matches across repos: two repos on one branch name (the ordinary shape
      // here) had one card that would not reopen when you moved between them.
      // The key carries the repo, so both the guard and the toggle are exact.
      branchCardKey(row, cls){ return 'branch:' + row.repo + '/' + row.name + ':' + cls; },
      openRowCard(row, cls, ev){
        if (this.rowCardToggled(this.branchCardKey(row, cls))) return;
        // A branch card mounts no transcript, and it shares the panel with the
        // one that does, so it drops the marks a session card left behind.
        this.resetCardTurns();
        if (cls === 'renders') return this.openRenderCard(row, ev);
        return cls === 'ahead' || cls === 'behind'
          ? this.openCommitCard(row, cls, ev) : this.openFileCard(row, cls, ev);
      },
      openRenderCard(row, ev){
        window.__app?.closeRepoMenu?.();
        this.branchMenuAt = null;
        const pages = this.branchPages(row);
        this.rowCard = {
          kind: 'renders', key: this.branchCardKey(row, 'renders'),
          repo: row.repo, name: row.name, base: row.def || '',
          pages, count: pages.length,
          shape: { exts: [], dirs: [] },
        };
        this.rowCardOpen = '';
        this.rowCardAt = window.__app?.anchorMenu?.(ev, Math.min(pages.length + 2, 9), { width: this.ROW_CARD_W, align: 'left' }) || null;
      },
      openFileCard(row, cls, ev){
        window.__app?.closeRepoMenu?.();
        this.branchMenuAt = null;
        const f = this.fileStats(row) || {};
        // `missing` is the scan's class, not the compare's, so it comes from a
        // different place and arrives complete: the crawl already stored the
        // paths themselves, which is why this card needs no fetch to list its
        // files and only waits on the diff to show what changed inside them.
        const missing = cls === 'missing';
        const paths = missing ? (row.missingPaths || []) : null;
        this.rowCard = {
          kind: 'files', key: this.branchCardKey(row, cls),
          repo: row.repo, name: row.name, base: row.def || '', cls, paths,
          count: missing ? (row.nMissing || 0)
               : cls === 'added' ? (f.added || 0) : (f.changed || 0),
          shape: missing ? this.shapeOfPaths(paths) : (f.shape?.[cls] || { exts: [], dirs: [] }),
          split: f.split !== false,
        };
        this.rowCardOpen = '';
        this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, { width: this.ROW_CARD_W, align: 'left' }) || null;
        this.loadRowCard(row);
      },
      // The arrows, opened. Both sides are free, and that is the finding: the
      // crawl already fetches the default branch's newest commits once per repo
      // (for its own moved-or-not gate) and STORES them, so main's side was
      // sitting in the cache unread the whole time. The branch's own side is the
      // compare's `commits`, which the file cards already fetch.
      //
      // So the card opens with an answer either way and only sharpens when the
      // compare lands: `behind` reads the newest `behind_by` of main's cached
      // commits immediately, which is exact while main is linear, and switches
      // to everything newer than the compare's own `merge_base_commit` once
      // that is in hand, which is exact regardless.
      openCommitCard(row, dir, ev){
        window.__app?.closeRepoMenu?.();
        this.branchMenuAt = null;
        this.rowCard = {
          kind: 'commits', key: this.branchCardKey(row, dir),
          repo: row.repo, name: row.name, base: row.def || '', cls: dir,
          count: (dir === 'ahead' ? row.ahead : row.behind) ?? null,
          // Empty rather than absent. x-show hides the shape band but does not
          // stop Alpine evaluating the x-for inside it, so a card with no
          // `shape` threw on every render of the other kind.
          shape: { exts: [], dirs: [] },
        };
        this.rowCardOpen = '';
        this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, { width: this.ROW_CARD_W, align: 'left' }) || null;
        this.loadRowCard(row);
      },
      // Main's commits as the crawl stored them, newest first.
      mainCommits(repo){ return this.activity?.[repo]?.recentCommits || []; },
      get rowCardCommits(){
        const c = this.rowCard;
        if (!c || c.kind !== 'commits') return [];
        const r = this.rowCardMine;
        if (c.cls === 'ahead') {
          // The compare lists exactly the commits the branch has and the default
          // does not, oldest first, so this is the whole answer reversed. Before
          // it lands there is nothing honest to show but the count.
          return (r?.commits || []).slice().reverse();
        }
        const main = this.mainCommits(c.repo);
        const base = r?.mergeBase;
        if (base) {
          const i = main.findIndex(x => x.sha === base);
          // Not in the window is not zero: the branch forked before the newest
          // commits the crawl keeps, and the card says so rather than showing an
          // empty list under a count of forty.
          return i < 0 ? null : main.slice(0, i);
        }
        return main.slice(0, c.count || 0);
      },
      // How many the card is not showing, which is the count minus what the
      // cache could reach. Zero when they agree.
      // BEHIND only. Ahead's list is the compare's own and is the whole answer,
      // so a difference there means the crawl's count was stale, not that
      // anything is missing; the summary above takes the live number instead.
      get rowCardCommitGap(){
        const c = this.rowCard, list = this.rowCardCommits;
        if (!c || c.kind !== 'commits' || c.cls !== 'behind' || list === null) return 0;
        return Math.max(0, (this.rowCardSummary?.count || 0) - list.length);
      },
      commitUrl(repo, sha){ return window.RepoAddress.github.commit(repo, sha); },
      branchCommitsUrl(repo, ref){
        return window.RepoAddress.github.commits(repo, ref);
      },

      // The same digest the crawl builds, over a path list rather than a compare.
      // Through BranchStatus.fileKind, so the missing card's histogram cannot
      // disagree with the other two about what an extension is.
      shapeOfPaths(paths){
        const K = window.BranchStatus?.fileKind || ((p) => {
          const slash = p.lastIndexOf('/');
          const dot = p.lastIndexOf('.');
          return {
            ext: dot > slash + 1 ? p.slice(dot) : '(none)',
            dir: slash < 0 ? '(root)' : p.slice(0, p.indexOf('/')),
          };
        });
        if (!paths?.length) return { exts: [], dirs: [] };
        const ext = new Map(), dir = new Map();
        for (const path of paths) {
          const k = K(path);
          ext.set(k.ext, (ext.get(k.ext) || 0) + 1);
          dir.set(k.dir, (dir.get(k.dir) || 0) + 1);
        }
        const top = (m) => [...m.entries()]
          .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, 6);
        return { exts: top(ext), dirs: top(dir) };
      },
      // ── The SESSION row's cards ──────────────────────────────────────
      // The same panel, the same anchor, the same hover rule, and a third kind
      // of body. This row is the branch row's twin and had the branch row's old
      // defect: four glyph-and-number pairs whose UNIT lived in a title, with
      // the breakdown behind each number (which tools, which files, the token
      // split, the assistant half of the turn count) having no other route at
      // all. A title never appears on a phone, so on a phone the row was four
      // bare digits.
      //
      // These cost nothing. Where the branch row's cards fetch a compare, every
      // number here is already in the session record the pane is rendering, so
      // the card is complete in its first frame and no kind of read can make it
      // better.
      SESSION_CARD: {
        // THE TRANSCRIPT, and it is the odd one here for the same reason
        // `state` is: prose rather than a count. It hung off the ask line for
        // a while and the count is the better trigger, since what opens is
        // every turn of the conversation and the ask is only the first of
        // them. The list this used to open (user turns, assistant messages)
        // was two numbers one of which was already on the row; the assistant
        // half rides the header now.
        turns:  { icon: 'ph-chats-circle', label: 'user turns' },
        tools:  { icon: 'ph-wrench',       label: 'tool calls' },
        files:  { icon: 'ph-files',        label: 'files opened' },
        tokens: { icon: 'ph-coins',        label: 'output tokens' },
        // The odd one: prose rather than a count, so it renders through the
        // `prose` body below and its header shows no number.
        // The other prose card, and the same machinery: the glyph on the row
        // is the last frame of a sequence, so opening it opens the sequence.
        state:  { icon: 'ph-flag-pennant', label: 'closing states' },
        topic:  { icon: 'ph-chat-circle-text', label: 'topic' },
        // The opening ask, whole, off the one-line ask on the row. A prose
        // card holding one turn.
        ask:    { icon: 'ph-chat-text', label: 'opening ask' },
      },
      // ── A topic's card ─────────────────────────────────────────────────
      // Gemini's headline for each turn in the topic, and how the topic ended.
      // It was the whole transcript with the topic's turns tinted until
      // 2026-10-28: the card the row's turn count already opens, at 560px,
      // for each topic line, which the owner called overkill. A headline is
      // one line per turn that the follow-up already wrote (web-tools-private
      // sessions/topics/, format 5 on), so the card is a list of short rows,
      // one line each (see REPLY_CARD_W for the width).
      //
      // The headlines are in the session's own companion, not in the rollup
      // this pane reads, so the card opens on what the rollup gives and fills
      // when that one file lands. A companion older than format 5 has no
      // turns, and the card says so rather than reaching for the transcript.
      TOPIC_KIND: { new: 'New work', improve: 'Improvement', fix: 'A fix', explore: 'Investigation' },
      // ── Authored labels ────────────────────────────────────────────────
      // A topic name and a topic area are written by the Gemini daemon, the
      // owner or a session. Each shows the tip
      // kits/authored-tip.js composes; an unsettled author reads "not recorded".
      authoredTip(kind, o){ return window.AuthoredTip ? window.AuthoredTip.tip(kind, o) : { lead: '', icon: '', text: '' }; },
      // A session's topic: the Gemini daemon named it in the session's
      // companion on the background branch.
      topicTip(sessionId, name){
        const e = this.sessionTopicsDoc?.sessions?.[sessionId];
        const t = this.authoredTip('topic', { author: 'the Gemini daemon', what: 'name',
          source: (e?.path || 'sessions/topics/') + ' on background', at: e?.analyzed_at, verb: 'summarized' });
        return { ...t, text: (name ? name + ' · ' : '') + t.text };
      },
      // An area heading: the closed list's author is not recorded; the
      // daemon assigns each topic one of its rows.
      areaTip(){
        const t = this.authoredTip('topic-area', { what: 'area', source: 'sessions/tools/topic-areas.csv' });
        return { ...t, text: t.text + ' · assigned to each topic by the Gemini daemon' };
      },
      openSessionTopicCard(row, topicOrItem, ev){
        const topicName = typeof topicOrItem === 'string' ? topicOrItem : topicOrItem?.topic;
        if (!topicName) return;
        const item = typeof topicOrItem === 'object' && topicOrItem?.spans
          ? topicOrItem
          : (this.sessionTopicItems(row).find(t => t.topic.toLowerCase() === topicName.toLowerCase())
             || { topic: topicName, turns: 0, spans: [], state: null });

        const key = 'session:' + row.id + ':topic:' + item.topic;
        if (this.rowCardToggled(key)) return;
        window.__app?.closeRepoMenu?.();
        this.resetCardTurns();
        cardRow = row;

        // "New work · App shell": Gemini's kind and area for the topic, the
        // two the title-tip used to carry. Not "in": one area is named Other.
        // The Other line gathers asides of every kind.
        const kind = item.minor ? 'Asides' : this.TOPIC_KIND[item.kind] || '';
        const meta = [kind, item.area, this.topicStatusLine(item.status)].filter(Boolean).join(' · ');
        this.rowCard = {
          kind: 'headlines', key, cls: 'topic', icon: this.SESSION_CARD.topic.icon,
          topic: item.topic, topicGlyph: item.state?.glyph || '',
          topicTip: this.topicTip(row.id, item.minor ? '' : item.topic),
          count: item.turns || 0, label: item.turns === 1 ? 'turn' : 'turns',
          // The closing line as the record wrote it, bold markers dropped:
          // the card prints text, not markdown.
          state: String(item.state?.line || '').replace(/\*\*/g, ''),
          meta,
          // Other is not a topic the session page can find; its first aside is.
          openTopic: item.minor ? (item.asideTopics?.[0]?.topic || '') : item.topic,
          rows: [], note: '', loading: true,
          shape: { exts: [], dirs: [] },
        };
        this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, { width: this.REPLY_CARD_W, align: 'left' }) || null;
        return this.fillTopicHeadlines(row, item, key);
      },
      async fillTopicHeadlines(row, item, key){
        const entry = this.sessionTopicsDoc?.sessions?.[row.id];
        let turns = null, note = '';
        try {
          const doc = entry?.path ? await this.readTopicCompanion(entry) : null;
          if (Array.isArray(doc?.turns)) turns = doc.turns;
          else note = 'Gemini read this session before it wrote a headline for each turn.';
        } catch {
          note = "Gemini's headlines for this session could not be read.";
        }
        if (this.rowCard?.key !== key) return;
        // Turns are numbered from 0 in the file and the agenda, and from 1 on
        // screen, as the session page numbers them.
        const by = new Map((turns || []).filter(Boolean).map(t => [t.turn, t]));
        const rows = !turns ? [] : (item.spans || []).flatMap(([a, b], s) =>
          Array.from({ length: b - a + 1 }, (_, k) => {
            const t = by.get(a + k);
            return { n: a + k + 1, text: t?.headline || t?.summary || '', gap: s > 0 && k === 0 };
          }));
        this.rowCard = { ...this.rowCard, rows, note, loading: false };
      },
      // One read per companion, kept for the page's life. Keyed by the
      // rollup's analysis time as well as the path, so a Refresh that brings
      // a newer rollup reads the newer file; a failed read is dropped so the
      // next open tries again.
      readTopicCompanion(entry){
        const k = entry.path + '@' + (entry.analyzed_at || '');
        if (!COMPANIONS.has(k)) {
          const ref = window.RepoSessionsCache?.TOPICS_REF || 'background';
          const p = this.regGH(ref).get(entry.path).then(f => JSON.parse(f.text));
          p.catch(() => { if (COMPANIONS.get(k) === p) COMPANIONS.delete(k); });
          COMPANIONS.set(k, p);
        }
        return COMPANIONS.get(k);
      },
      // The card's route onward: the session, opened at this topic in its
      // outline, where each turn carries Gemini's full summary.
      openCardTopic(){
        const row = cardRow, topic = this.rowCard?.openTopic;
        this.closeRowCard();
        if (row) this.openSessionAtTopic(row, topic || '');
      },
      openSessionCard(row, cls, ev){
        const spec = this.SESSION_CARD[cls];
        if (!spec) return;
        if (this.rowCardToggled('session:' + row.id + ':' + cls)) return;
        window.__app?.closeRepoMenu?.();
        // A card opened over another one leaves no scratch behind: the reader
        // moving from one row's turns to another's never goes through
        // closeRowCard, so this is the second place the reset has to happen.
        this.resetCardTurns();
        cardRow = row;
        let count = 0, rows = [], note = '', lines = '', aside = '', asideCls = '', asideTitle = '';
        if (cls === 'tools') {
          count = row.calls || 0;
          rows = (row.tools || []).map(([n, c]) => ({ label: n, n: c }));
          if (row.failures) {
            aside = row.failures + ' failed';
            asideCls = 'text-warning';
            asideTitle = row.failures + ' tool calls failed in this session';
          }
          // Two of the row's pairs open THIS card, each a subset of these calls
          // rather than an axis of its own, so each states its count here.
          // Failures always do, having no line in the list. Agents do only when
          // the top-six cut hid theirs: above the cut the line is already on
          // screen, and a note restating it is the page prose rule 2 forbids.
          // Below it the figure would otherwise open a card that never mentions
          // agents, which is 7 of the 30 records that have any, every one of
          // them a single dispatch.
          //
          // `agentCalls`, not `agents`: this sentence is about the call list,
          // and the row's figure prefers schema 8's count of what actually RAN,
          // which is smaller than the attempts by the refusals.
          const named = rows.some(x => x.label === 'Agent' || x.label === 'Task');
          note = [rows.length ? '' : 'This record kept no per-tool breakdown.',
                  row.failures ? row.failures + ' of these calls failed.' : '',
                  row.agentCalls && !named
                    ? row.agentCalls + ' of these calls dispatched an agent.' : ''
                 ].filter(Boolean).join(' ');
        } else if (cls === 'files') {
          count = row.filesTotal || 0;
          rows = (row.files || []).map(([path, n]) => ({ label: path, n, mono: true }));
          note = rows.length ? 'The busiest files. Opens counted, not edits.'
                             : 'This record kept no per-file breakdown.';
        } else if (cls === 'state') {
          const S = window.RepoSessionsCache;
          replyMounted = null;         // before the write; see fillProse
          this.rowCard = {
            kind: 'prose', key: 'session:' + row.id + ':state',
            cls, icon: spec.icon, unit: ['state', 'states'],
            label: spec.label,
            // Dropped off the FRONT, same claim and same note as the reply
            // card's: a reader who scrolled to the top is asking whether that
            // is the first state or the first one kept.
            priorNote: 'earlier states not kept. The card holds the last '
                     + (S?.STATES_KEPT || 12) + '; the whole sequence is in the session.',
            staleV: this.staleProse(row),
            // The empty case is a claim, not a blank: this session did not
            // close a single stretch of work in the convention's shape, or the
            // row predates the field, or (on a lean row) the record is still
            // being read. The row's slot says the same thing by being empty,
            // and a reader who taps it is asking which.
            ...this.proseCardFields(row, cls),
            shape: { exts: [], dirs: [] },
          };
          this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, {
            width: this.REPLY_CARD_W, align: 'left', height: this.rowCardMaxH(),
          }) || null;
          this.$nextTick(() => this.pinRowCard(true));
          this.fillProse(row, cls);
          return;
        } else if (cls === 'ask') {
          // The row's ask is capped at ASK_CHARS, so a cut one is traded for
          // the record's whole opening ask once the record is read. An ask
          // under the cap is already whole, and no read is made for it.
          const S = window.RepoSessionsCache;
          const key = 'session:' + row.id + ':ask';
          // Placed by its MEASURED height. The transcript passes rowCardMaxH,
          // which is right for a panel that fills it; for a few lines it
          // flipped the card above the row and left it 60vh away from the line
          // that opened it. The panel draws off screen until placed, and is
          // placed again once the markdown and any whole ask have landed.
          const trigger = ev?.nodeType === 1 ? ev : (ev?.currentTarget || ev?.target);
          const place = () => {
            if (this.rowCard?.key !== key) return;
            const box = this.$refs.rowCardBox;
            this.rowCardAt = window.__app?.anchorMenu?.(trigger, 9, {
              width: this.REPLY_CARD_W, align: 'left',
              height: box?.offsetHeight ? box.offsetHeight + 2 : this.rowCardMaxH(),
            }) || null;
          };
          const settle = () => this.$nextTick(() => { place(); setTimeout(place, 80); });
          replyMounted = null;
          this.rowCard = {
            kind: 'prose', key, cls, icon: spec.icon, label: spec.label,
            count: row.exchanges || 0, unit: ['user turn', 'user turns'],
            ...this.proseCardFields(row, cls),
            shape: { exts: [], dirs: [] },
          };
          this.rowCardAt = null;
          this.$nextTick(() => { const box = this.$refs.rowCardBox; if (box) box.scrollTop = 0; });
          settle();
          if (!this._records[row.id] && String(row.ask || '').length >= (S?.ASK_CHARS || 240)) {
            this.readRecord(row).then(() => {
              if (this.rowCard?.key !== key) return;
              replyMounted = null;   // before the write, for the reason fillProse gives
              this.rowCard = { ...this.rowCard, ...this.proseCardFields(row, cls) };
              settle();
            }).catch(() => {});
          }
          return;
        } else if (cls === 'turns') {
          // THE CONVERSATION, off the count that names it. The card holds the
          // ask, the scroll back and the closing reply, so it answers the
          // question the turn count asks and not a narrower one; the two-row
          // list it replaced answered nothing the row did not already show.
          // OPENS ON EVERY ROW, not only where a reply exists, and that is the
          // fix for the way this first shipped. Gated on `row.reply` it did
          // nothing at all on a row whose cache predates the field, which is
          // most of the store until the crawl has run twice: the reader taps
          // and gets silence, with no way to tell a missing feature from a
          // missing field. Now every row opens, the full ask is the floor (the
          // line above truncates it), and the absence of a reply is stated
          // rather than performed.
          replyMounted = null;   // a new card, so the effect must rebuild; and
                                 // before the write, for the reason fillProse gives
          this.rowCard = {
            kind: 'prose', key: 'session:' + row.id + ':turns',
            cls, icon: spec.icon,
            // The glyph's own number and unit, so the header answers the tap.
            count: row.exchanges || 0, unit: ['user turn', 'user turns'],
            // The assistant half of the pair, which was the one fact the list
            // card carried that the row does not: the count beside the glyph
            // is the USER turns. Stated as a number the header renders beside
            // its own, rather than as a row in a list nobody opened twice.
            aside: (row.messages || 0) + ' assistant',
            asideTitle: 'assistant messages across the whole session',
            // The whole card, as turns the deck's renderer understands: the
            // ask, the scroll back, the closing reply (replyTurns), with the
            // label, the cut and the pending flag beside them; on a lean row
            // the record is read and these are rebuilt (fillProse).
            ...this.proseCardFields(row, cls),
            // Whether the text on this card is an older summarizer's, which
            // the card is uniquely placed to state and until now did not. Prose
            // built by an older pass reads differently: shorter turns, a
            // capped reply, a different parse. On screen it is indistinguishable
            // from a current one, so a reader looking at a reply the old cap
            // cut at 600 characters reads it as the whole answer. Three
            // separate reports have come back to this. The crawl heals 120
            // records a pass, so a store this size spends real time half
            // healed and the card should say which half a row is in.
            // staleProse, NOT `row.v`: see its own note. A lean row re-reads
            // its record and is current whatever version stamped the row.
            staleV: this.staleProse(row),
            shape: { exts: [], dirs: [] },
          };
          this.fillProse(row, cls);
          // Its own height, not a row count. This panel is a scrolling
          // transcript, so anchorMenu cannot infer its height the way it does
          // for a list of menu rows; rowCardMaxH is the same number the panel's
          // own max-height is set from.
          this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, {
            width: this.REPLY_CARD_W, align: 'left', height: this.rowCardMaxH(),
          }) || null;
          // Opens at the BOTTOM. The closing reply is what the header names
          // and what the card is opened for, and it sits under the whole
          // conversation. A chat opens on the last message for the same
          // reason; reading back is the deliberate move.
          this.$nextTick(() => this.pinRowCard(true));
          return;
        } else {
          const tk = row.tokens || {};
          count = tk.output || 0;
          rows = [{ label: 'output', n: tk.output || 0 }, { label: 'input', n: tk.input || 0 },
                  { label: 'cache read', n: tk.cache_read || 0 },
                  { label: 'cache write', n: tk.cache_write || 0 }];
          // Output leads because cache reads run two orders of magnitude
          // larger and say nothing about what the session produced.
          note = 'Output leads: cache reads dwarf it and measure the harness, not the work.';
        }
        // An empty `shape`, for the same reason the commits card carries one:
        // x-show hides the shape band but does not stop its x-for evaluating,
        // so a descriptor without the key throws on every render.
        this.rowCard = { kind: 'list', key: 'session:' + row.id + ':' + cls, cls,
                         icon: spec.icon, label: spec.label, count, lines, rows, note,
                         aside, asideCls, asideTitle,
                         shape: { exts: [], dirs: [] } };
        this.rowCardAt = window.__app?.anchorMenu?.(ev, 9, { width: this.ROW_CARD_W, align: 'left' }) || null;
      },
      hoverSessionCard(row, cls, ev){
        const shell = window.__app;
        if (!shell?.finePointer) return;          // touch has a tap, and it opens this
        const el = ev?.currentTarget;
        this.cancelRowCardClose();
        const key = 'session:' + row.id + ':' + cls;
        if (this.rowCard?.key === key) return;
        // Re-checked at FIRE time, not only here: between the two, a click may
        // have opened this very card, and a hover that then called the opener
        // would toggle it shut. The opener clears this timer too; the guard is
        // the second lock on the same door.
        this._fcOpenT = setTimeout(() => {
          if (this.rowCard?.key !== key) this.openSessionCard(row, cls, el);
        }, shell.HOVER_OPEN_MS);
      },
      // Stick to the bottom while the reader is already there, and stop the
      // moment they scroll up. The card grows after it opens, since each turn's
      // markdown lands on its own microtask, so a one-shot scroll would be
      // undone by the next render; and a card that yanked itself back down
      // while someone was reading history would be worse than never pinning.
      pinRowCard(force){
        const el = this.$refs.rowCardBox;
        if (!el) return;
        if (!force && el.scrollHeight - el.scrollTop - el.clientHeight > 4) return;
        el.scrollTop = el.scrollHeight;
      },
      closeRowCard(){
        this.rowCard = null; this.rowCardAt = null; this.cancelRowCardClose();
        this.resetCardTurns();
      },
      // The transcript scratch, dropped whenever the card it describes goes.
      // Every one of these is keyed by a position in ONE card's turn list, so
      // carrying any of it across would open the wrong turn on the next card.
      resetCardTurns(){
        turnMarks = []; cardRow = null; this.rowCardHere = null;
      },
      // ── Tap the trigger again and the card goes ──────────────────────────
      // It arrives on a tap, so it should leave on one. Until now the only
      // ways out were tapping somewhere neutral (click.outside) or, on a fine
      // pointer, moving away; on a phone that means a panel with no visible
      // dismiss, opened from a control still under your finger, and the
      // obvious gesture did nothing. click.outside stays and is now the second
      // way rather than the only one.
      //
      // SAFE AGAINST THE MOBILE DOUBLE-FIRE, and that is the whole reason this
      // can be a plain toggle. A tap on a touch screen also synthesises a
      // mouseenter, which would open the card and let the click close it again
      // in one gesture; the hover openers already bail on a coarse pointer
      // ("touch has a tap, and it opens this"), so on touch the click is the
      // only event and the toggle is unambiguous. On a fine pointer the hover
      // opens and the click closes, and mouseenter cannot fire again without
      // the pointer leaving first, so it stays closed until you come back.
      //
      // KEYED, so the toggle is per card rather than per panel: moving from
      // one row's tool count to another's opens the second rather than closing
      // the first, because they are different cards in the same panel.
      //
      // AND IT CANCELS THE PENDING HOVER, which is the half jsdom cannot see
      // and a browser found on the first try. A click on a fine pointer is
      // preceded by a mouseenter, so the sequence is: hover SCHEDULES an open,
      // the click opens immediately, then the stale timeout fires into a
      // toggle and shuts it again. Measured 2026-08-28 headless: tap 1 left
      // the card closed, tap 2 opened it. The hover guard ran at schedule time
      // and had nothing to compare against yet, so clearing the timer here is
      // what makes the first tap the one that works.
      rowCardToggled(key){
        clearTimeout(this._fcOpenT);
        if (!key || this.rowCard?.key !== key) return false;
        this.closeRowCard();
        return true;
      },
      _fcOpenT: null, _fcCloseT: null,
      hoverRowCard(row, cls, ev){
        const shell = window.__app;
        if (!shell?.finePointer) return;          // touch has a tap, and it opens this
        const el = ev?.currentTarget;
        this.cancelRowCardClose();
        const key = this.branchCardKey(row, cls);
        if (this.rowCard?.key === key) return;
        this._fcOpenT = setTimeout(() => {
          if (this.rowCard?.key !== key) this.openRowCard(row, cls, el);
        }, shell.HOVER_OPEN_MS);
      },
      hoverLeaveRowCard(){
        const shell = window.__app;
        if (!shell?.finePointer || deckOpen) return;   // the pointer left for the deck
        this.cancelRowCardClose();
        this._fcCloseT = setTimeout(() => this.closeRowCard(), shell.HOVER_CLOSE_MS);
      },
      cancelRowCardClose(){ clearTimeout(this._fcOpenT); clearTimeout(this._fcCloseT); },

      // ── The branch panel-tip ───────────────────────────────────────────────
      // The house panel-tip contract on a session row's one-line branch: hover
      // opens it where the pointer is fine, a click or tap pins it, and
      // PanelTip.wire closes it on Escape and a press outside. NEAR is
      // what opens from inside it (the row card, the two menus) and the lines
      // themselves, which own their toggle: none of these counts as outside.
      BRANCH_TIP_NEAR: '[data-branch-tip], [data-branch-line], [x-ref="rowCardBox"], '
                     + '[data-branch-menu], [data-at-open="repo-menu-open"]',
      async wireBranchTip(){
        if (this._branchTipWired) return;
        this._branchTipWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        // Opening the branch deck from inside the panel leaves the panel behind.
        this.$watch('detail', (v) => { if (v) this.closeBranchTip(); });
        // A scroll or a resize slides the line out from under a fixed panel.
        // A scroll inside the panel, or inside a card opened from it, is reading.
        // Wired here rather than by PanelTip's guards, whose pointer guard
        // would close a pinned panel the moment the pointer left it.
        document.addEventListener('scroll', (ev) => {
          if (this.branchTip && !ev.target?.closest?.(this.BRANCH_TIP_NEAR)) this.closeBranchTip();
        }, true);
        window.addEventListener('resize', () => { if (this.branchTip) this.closeBranchTip(); });
        if (!window.PanelTip || !this.$refs.branchTip) return;
        window.PanelTip.wire(this.$refs.branchTip, { onClose: () => this.closeBranchTip(),
          except: [this.BRANCH_TIP_NEAR], stale: false, label: 'branch panel' });
      },
      // Under its anchor where it fits, else on the roomier side, and capped
      // to that room. Placed by its measured height, as the ask card is, and
      // placed again once a guide lands (fitBranchTip).
      // A TILE is RIGHT-ALIGNED where the pointer can hover: left-aligned, it
      // covered the session's next branch line, and the pointer could not
      // move down to it without leaving through the side. A GUIDE PEEK hangs
      // from its mark, near the line's start, so the pointer drops into it.
      showBranchTip(row, siblings, el, pinned, kind = 'tile'){
        const key = kind + ':' + row.repo + '/' + row.name;
        branchTipEl = el;
        this.branchTipClose = window.PanelTip ? window.PanelTip.closeHTML(pinned) : '';
        this.branchTip = { key, kind, row, siblings, pinned, ...this._branchTipAt(null, kind),
                           guide: { state: 'loading', html: '' } };
        this.$nextTick(() => this.fitBranchTip());
        if (kind === 'guide') this.loadBranchGuide(key, row);
      },
      // The kit's placement (PanelTip.place), with the alignment above.
      _branchTipAt(t, kind = this.branchTip?.kind || 'tile'){
        const o = { width: this.REPLY_CARD_W, gutter: 8, edge: 10, gap: 4 };
        if (kind === 'guide') o.shift = -12; else if (window.__app?.finePointer) o.align = 'end';
        const p = window.PanelTip ? window.PanelTip.place(branchTipEl, t, o) : null;
        return p ? { w: p.width, x: p.left, y: p.top, mh: p.maxHeight } : { w: 0, x: -9999, y: -9999, mh: 0 };
      },
      fitBranchTip(){
        if (!this.branchTip || !branchTipEl?.isConnected) return;
        Object.assign(this.branchTip, this._branchTipAt(this.$refs.branchTip || null));
      },
      async toggleBranchTip(row, siblings, el, kind = 'tile'){
        clearTimeout(this._branchTipT);
        await this.wireBranchTip();
        if (this.branchTip?.pinned && branchTipEl === el) return this.closeBranchTip();
        this.showBranchTip(row, siblings, el, true, kind);
      },
      hoverBranchTip(row, siblings, el, kind = 'tile'){
        const shell = window.__app;
        if (!shell?.finePointer || this.branchTip?.pinned) return;   // touch has a tap
        clearTimeout(this._branchTipT);
        if (this.branchTip && branchTipEl === el) return;
        this._branchTipT = setTimeout(async () => {
          await this.wireBranchTip();
          if (!this.branchTip?.pinned) this.showBranchTip(row, siblings, el, false, kind);
        }, shell.HOVER_OPEN_MS);
      },
      // The pointer arriving on the line's state mark: the line's pending
      // tile waits, and the mark schedules its own guide peek instead.
      holdBranchTip(){ clearTimeout(this._branchTipT); },
      // The mark's tap. A click where the pointer hovers has already peeked,
      // so it goes on to the Guide pane; a tap where nothing hovers is the
      // peek, pinned, with Open guide inside it.
      tapBranchMark(row, siblings, el){
        if (window.__app?.finePointer) return this.openBranchGuide(row, siblings);
        return this.toggleBranchTip(row, siblings, el, 'guide');
      },
      // Off the mark: onto the rest of its line, the line's tile is next;
      // anywhere else, the ordinary leave.
      leaveBranchMark(ev, row, siblings, el){
        const line = el.closest('[data-branch-line]'), to = ev?.relatedTarget;
        if (to && line && line.contains(to) && !el.contains(to)) return this.hoverBranchTip(row, siblings, line);
        this.leaveBranchTip(ev);
      },
      // The guide, read through the branch view's own reader so the Guide
      // pane opened next finds it cached (kits/branch-brief.js, readGuide),
      // and rendered by the branch view's renderer. Only the guide section
      // of the PR body, where it is marked; the whole body where it is not.
      async loadBranchGuide(key, row){
        const set = (g) => {
          if (this.branchTip?.key !== key) return;
          this.branchTip.guide = g;
          this.$nextTick(() => this.fitBranchTip());
        };
        const pr = this.rowPR(row);
        if (!pr) return set({ state: 'none', html: '' });
        try {
          await Promise.all([window.gh?.load?.('kits/branch-brief.js'), window.gh?.load?.('kits/guide-render.js')]);
          await window.GuideRender.needMarked();
          const gh = new window.GH({ token: window.TOKEN, repo: row.repo });
          const { pulls } = await window.BranchBrief.readGuide(gh, { repo: row.repo, branch: row.name });
          const pull = (pulls || []).find(p => p.number === pr.number) || (pulls || [])[0];
          const md = this.guideSection(pull?.body);
          if (!md) return set({ state: 'none', html: '' });
          const out = window.GuideRender.render(md, { knownRefs: [row.name, row.def || 'main', 'main'],
                                                      preferRef: row.name });
          set({ state: 'ready', html: this.linksAway(out.html) });
        } catch { set({ state: 'failed', html: '' }); }
      },
      guideSection(body){
        const s = String(body || ''), open = '[//]: # (guide)', shut = '[//]: # (/guide)';
        const a = s.indexOf(open), b = s.indexOf(shut);
        return (a >= 0 && b > a ? s.slice(a + open.length, b) : s).trim();
      },
      // A link in the peek opens in a new tab: the guide re-aims its file
      // links at the app's renderers, and followed in place they would take
      // the reader out of this pane.
      linksAway(html){
        const t = document.createElement('template');
        t.innerHTML = html;
        t.content.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
        return t.innerHTML;
      },
      guidePeekClass(){ return window.GuideRender?.bodyClass?.('drawer') || 'text-sm'; },
      // Leaving the line or the panel. Crossing between the two keeps it open.
      // Leaving into a card or a menu opened from the panel PINS it, so it
      // stays under what came out of it.
      leaveBranchTip(ev){
        clearTimeout(this._branchTipT);
        if (!this.branchTip || this.branchTip.pinned) return;
        const to = ev?.relatedTarget;
        if (to && (to.closest?.('[data-branch-tip]') || branchTipEl?.contains(to))) return;
        if (to?.closest?.(this.BRANCH_TIP_NEAR) && !to.closest('[data-branch-line]')) {
          this.branchTip.pinned = true;
          this.branchTipClose = window.PanelTip ? window.PanelTip.closeHTML(true) : '';
          return;
        }
        this._branchTipT = setTimeout(() => this.closeBranchTip(), window.__app?.HOVER_CLOSE_MS || 220);
      },
      closeBranchTip(){
        clearTimeout(this._branchTipT);
        if (this.branchTip) this.branchTip = null;
        branchTipEl = null;
      },

      // The diff, read once per branch per reading pass and shared with the
      // takeover. A no-merge-base branch has no compare at all, which is an
      // answer rather than a failure, so it is flagged rather than thrown.
      async loadRowCard(row){
        const key = this.rowCardKey(row.repo, row.name, row.def);
        if (this.rowCardRead?.key === key && !this.rowCardRead.error) return;
        this.rowCardRead = { key, loading: true, error: '', noBase: false, files: [] };
        try {
          if (!window.BranchBrief && window.gh?.load) await window.gh.load('kits/branch-brief.js');
          if (!window.BranchBrief) throw new Error('the branch-brief kit did not load');
          const gh = new window.GH({ token: window.TOKEN, repo: row.repo, ref: row.name });
          const { compare, noBase } = await window.BranchBrief.readCompare(gh,
            { repo: row.repo, branch: row.name, base: row.def || '' });
          if (this.rowCardRead?.key !== key) return;   // the reader moved on
          const files = (compare?.files || []).map(f => ({
            path: f.filename, prev: f.previous_filename || '',
            cls: window.BranchStatus.fileClass(f),
            additions: f.additions || 0, deletions: f.deletions || 0,
            // Kept, not dropped. The compare embeds the unified diff with the
            // file list, so a card holding this response is already holding
            // every patch: opening one costs nothing and asks nobody.
            patch: f.patch || '',
          })).sort((a, b) => a.path.localeCompare(b.path));
          this.rowCardRead = {
            key, loading: false, error: '', noBase: !!noBase, files,
            // For the commits card, off the same response: the branch's own
            // commits, and the fork point that says which of main's are behind.
            commits: (compare?.commits || []).map(x => ({
              sha: x.sha, msg: (x.commit?.message || '').split('\n')[0].slice(0, 100),
              date: x.commit?.committer?.date || '', author: x.commit?.author?.name || '',
            })),
            mergeBase: compare?.merge_base_commit?.sha || '',
            // The live pair, which the head prefers over the crawl's the moment
            // it lands. Behind especially: the crawl said 0 on a branch the
            // compare puts 3 back, and a card whose head and list disagree is
            // the gap this whole branch has been closing.
            behindBy: compare?.behind_by ?? null,
          };
          this.absorbCompare(row, compare);
        } catch (e) {
          if (this.rowCardRead?.key === key)
            this.rowCardRead = { key, loading: false, error: e?.message || String(e),
                                  noBase: false, files: [] };
        }
      },
      // What a live read is worth beyond the card that asked for it.
      //
      // The card fetches a compare that is seconds old against a crawl that may
      // be hours old, so its numbers are simply better: a branch has usually
      // gained files and commits since. Writing them back is what stops the list
      // saying 62 changed while the card opened over it says 71. The reader
      // noticed the gap before this existed, which is the whole argument: two
      // readings of one branch, a tap apart, disagreeing.
      //
      // IN MEMORY ONLY, and that is the boundary. The crawl owns
      // state/activity.json, and writing the private registry from a hover would
      // put a commit-shaped cost on a gesture meant to be cheap. This lasts the
      // visit; the next crawl makes it durable.
      //
      // The VERDICT is not touched. landed / differs / missing is a function of
      // two trees, which a compare cannot supply, so refreshing the counts around
      // it and leaving it alone is the honest half-update rather than a stale
      // verdict quietly restamped as fresh.
      absorbCompare(row, compare){
        if (!compare || !window.BranchStatus) return;
        const e = this.activity?.[row.repo];
        if (!e) return;
        const patch = {
          stats: window.BranchStatus.fileStats(compare.files),
          aheadBy: compare.ahead_by ?? null,
          behindBy: compare.behind_by ?? null,
        };
        // Both lists. Which one a row reads from depends on whether it has an
        // open PR, and that precedence is allBranchRows-s business rather than
        // this function-s; writing both means the update lands either way.
        let hit = false;
        for (const pr of (e.openPRs || [])) if (pr.head === row.name) { Object.assign(pr, patch); hit = true; }
        for (const b of (e.scan?.branches || [])) if (b.name === row.name) { Object.assign(b, patch); hit = true; }
        // Named, not just counted: the list's own "as of" stamp claims one age
        // for every row, and a row read since is fresher than the stamp says.
        // Benign as directions go, but the stamp should still say it.
        if (hit) {
          this.freshRows = { ...this.freshRows, [row.repo + '@' + row.name]: true };
          this._activityRev++;   // the patched row has to reach allBranchRows' memo
        }
      },
      freshRows: {},
      get freshCount(){ return Object.keys(this.freshRows).length; },

      // The read belongs to THIS card only when it is the same branch, so a card
      // opened on a second row never shows the first row's files while its own
      // read is in flight.
      get rowCardMine(){
        const c = this.rowCard, r = this.rowCardRead;
        return (c && r && r.key === this.rowCardKey(c.repo, c.name, c.base)) ? r : null;
      },
      // The card's files. Two sources, because `missing` is a verdict about
      // paths and the other two are statuses in a diff: the scan's own list
      // answers immediately and takes its line counts from the diff once that
      // lands, while added and changed come from the diff or wait for it.
      get rowCardList(){
        const c = this.rowCard;
        if (!c) return [];
        const r = this.rowCardMine;
        if (c.cls !== 'missing') return r ? r.files.filter(f => f.cls === c.cls) : [];
        const by = new Map((r?.files || []).map(f => [f.path, f]));
        return (c.paths || []).map(path => by.get(path)
          || { path, prev: '', cls: 'missing', additions: 0, deletions: 0, patch: '' });
      },
      get rowCardShape(){
        const c = this.rowCard;
        if (!c || (c.kind && c.kind !== 'files')) return { exts: [], dirs: [] };
        const r = this.rowCardMine;
        if (r && !r.loading && r.files?.length && c.cls !== 'missing') {
          const paths = r.files.filter(f => f.cls === c.cls).map(f => f.path);
          return this.shapeOfPaths(paths);
        }
        return c.shape || { exts: [], dirs: [] };
      },
      // The head, and it describes THIS CLASS rather than the branch. The crawl
      // answers first, with the count it stored; once the diff lands, both
      // numbers come off the listed files instead, so a card about new files
      // cannot show the branch's deletions in its corner. The first draft did,
      // reporting +431 -88 over a card holding two added files.
      get rowCardSummary(){
        const c = this.rowCard;
        if (!c) return null;
        // A LIST card carries its own answer. It is built from the session
        // record the pane already holds, so there is no read to wait for and
        // nothing that can sharpen later. A PROSE card is the same: it counts
        // the turns it was handed, which is what its header names.
        if (c.kind === 'list' || c.kind === 'headlines') return { count: c.count, lines: c.lines || '' };
        // A prose card counts the turns it was handed, UNLESS it was opened
        // off a number, in which case that number is what the reader tapped and
        // the header has to agree with it. The turn card is the case: its
        // trigger counts user turns and its transcript holds both roles, so
        // deriving here would answer a glyph reading 7 with a header reading
        // 23. Uncapping the scroll back did not change this; the two counts
        // were never the same question.
        if (c.kind === 'prose') return { count: c.count ?? (c.turns || []).length, lines: '' };
        const r = this.rowCardMine, list = this.rowCardList;
        if (c.kind === 'commits') {
          // AHEAD is answered exactly by the compare, so the live list wins the
          // moment it lands, the same rule the file cards follow. BEHIND is
          // answered by a capped cache, so the crawl's count stands and the gap
          // below says what the list could not reach: a shortened list must not
          // shorten the number over it.
          const done = r && !r.loading;
          const live = !done ? null
                     : c.cls === 'ahead' ? (r.commits || []).length : r.behindBy;
          return { count: live ?? c.count, lines: '' };
        }
        if (!r || r.loading || !r.files.length) return { count: c.count, lines: '' };
        const add = list.reduce((n, f) => n + f.additions, 0);
        const del = list.reduce((n, f) => n + f.deletions, 0);
        // Only the half that happened: a card of new files reporting "-0" is a
        // zero nobody asked about, sitting where a real number goes.
        return { count: list.length,
                 lines: [add ? '+' + add : '', del ? '-' + del : ''].filter(Boolean).join(' ') };
      },
      // Which file in the card is open, and its patch, split for rendering. The
      // classes match the ones the file-review card uses for the same job, so a
      // diff reads the same in both places.
      //
      // Capped, because one file in this estate carries a quarter-megabyte
      // hunk: the pre-build's own diff is three lines of a size that would
      // freeze the panel rendering them. Past the cap the card says how much it
      // is not showing and the GitHub link beside the row is the way to the
      // rest.
      PATCH_CAP: 400,
      rowCardOpen: '',
      toggleRowCardPatch(path){ this.rowCardOpen = this.rowCardOpen === path ? '' : path; },
      patchLines(patch){
        const all = String(patch || '').split('\n');
        return all.slice(0, this.PATCH_CAP).map(t => ({
          t,
          cls: t.startsWith('+') ? 'bg-success/10 text-success-content'
             : t.startsWith('-') ? 'bg-error/10 text-error-content'
             : t.startsWith('@@') ? 'bg-info/10' : '',
        }));
      },
      patchOverflow(patch){
        const n = String(patch || '').split('\n').length;
        return n > this.PATCH_CAP ? n - this.PATCH_CAP : 0;
      },
      // Split for rendering, so the folder can be muted and the filename cannot
      // be the half that a truncation eats.
      rowCardDir(path){ const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i + 1); },
      rowCardName(path){ const i = path.lastIndexOf('/'); return i < 0 ? path : path.slice(i + 1); },
      fileBlobUrl(repo, branch, path){
        return window.RepoAddress.github.blob(repo, branch, path);
      },
      // The card's own exit into the branch detail. Looks the row back up rather
      // than holding one, for the reason the snapshot exists.
      openFileCardBranch(){
        const c = this.rowCard;
        if (!c) return;
        const row = this.openRows.find(r => r.repo === c.repo && r.name === c.name);
        this.closeRowCard();
        if (row) this.openBranchFiles(row, '');
      },
      // Open the swipe deck directly from the card for this specific file class.
      async openCardFileDeck(){
        const c = this.rowCard;
        if (!c) return;
        const row = this.openRows.find(r => r.repo === c.repo && r.name === c.name);
        this.closeRowCard();
        if (row) await this.openBranchFileDeck(row, c.cls);
      },

      // ── Straight into a branch's files, from the card or row ─────────────
      deckOpeningFor: '',
      async openBranchFileDeck(row, cls){
        if (this.deckOpeningFor) return;
        const toast = window.Alpine.store('toast');
        this.deckOpeningFor = row.repo + '/' + row.name;
        try {
          await this.loadRowCard(row);
          const read = this.rowCardRead;
          if (read?.error) throw new Error(read.error);
          let files = read?.files || [];
          if (cls && cls !== 'missing') {
            files = files.filter(f => f.cls === cls);
          }
          if (!files.length) {
            const label = cls === 'added' ? 'new files' : cls === 'changed' ? 'changed files' : 'files';
            return toast?.('files', 'No ' + label + ' against ' + (row.def || 'the default branch'),
                           'alert-info', 3000);
          }
          // The same chain branch-brief names, and for the same reasons: the
          // deck needs the track and the subject channel, and the cards inside
          // it are fileReview, which reads cm6-merge. All four ride the
          // pre-build, so this costs no network trip; naming them is what makes
          // the dependency readable in one place.
          for (const k of ['kits/swipe-deck.js', 'kits/subject-channel.js',
                           'kits/file-deck.js', 'kits/cm6-merge.js']) {
            await gh.load(k);
          }
          if (!window.fileDeck) throw new Error('the file deck kit did not load');
          const base = row.def || this.defOf(row.repo);
          // A deck already open becomes the parent, so this drills rather than
          // stacking and Back returns where the reader was. Opened from the
          // list there is none, and the branch's name has to ride the subtitle
          // because no header above it is carrying one.
          const parent = window.swipeDeck?.top?.() || null;
          const sub = (cls === 'added' ? 'new files' : cls === 'changed' ? 'changed files' : '')
            || (parent ? '' : row.name);
          window.fileDeck.open({
            repo: row.repo, ref: row.name, base, baseName: base,
            files, start: 0, subtitle: sub, parent,
          });
        } catch (e) {
          toast?.('warning-circle', 'Could not read ' + row.name + ': ' + (e?.message || e),
                  'alert-error', 5000);
        } finally { this.deckOpeningFor = ''; }
      },

      // The chip's tap. The detail takeover is already the branch's files; all
      // this adds is landing on the right pane with the right filter, so the
      // count a reader tapped and the list they arrive at are the same set.
      openBranchFiles(row, state){
        this._openFiles = { pane: 'files', fileState: state || '' };
        this.openBranchDetail(row);
      },
      // The state mark's tap on a session row's branch line: the branch
      // opened on its Guide pane, the PR's guide. The same seam, and the
      // branch view falls back to Files where the PR has no guide.
      openBranchGuide(row, siblings){
        this._openFiles = { pane: 'guide' };
        this.openBranchDetail(row, siblings);
      },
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

      // `door`: the takeover opened from the strip's head as a full view of
      // the same rows, over the strip, which stays open under it.
      async mountDeck(replace, door = false){
        const rows = this.detail?.rows || [];
        if (!rows.length) return;
        // The chain a branch view needs, pulled on first use rather than owed
        // to this shell's boot: a visit that never opens a branch pays for
        // none of it, and the pre-build's inlined cache serves every one of
        // these with no network trip (measured: zero requests).
        //
        // It is not optional. The shell registers the branchBrief COMPONENT,
        // since the pre-build auto-boots every component, but not the KIT it
        // reads, and a slide mounted without window.BranchBrief renders its own
        // "this page has not finished loading its code" and nothing else. That
        // is what the first browser run of the converted deck showed, and it is
        // the one thing the iframe used to do for free: branch.html named the
        // whole chain, and nobody had to notice it existed.
        //
        // Order matters where branch.html says it does: branch-brief reads
        // compareFields off BranchStatus. cm6-merge is fileReview's, which the
        // Files pane mounts; guide-render and content-registry lazy-load
        // themselves inside the component and are listed for the same reason
        // branch.html lists them, so the chain is readable in one place.
        try {
          for (const k of ['kits/swipe-deck.js', 'kits/subject-channel.js', 'kits/branch-status.js',
                           'kits/guide-render.js', 'kits/content-registry.js',
                           'kits/branch-brief.js', 'kits/cm6-merge.js']) {
            await gh.load(k);
          }
        } catch (e) { console.warn('branch deck:', e?.message || e); return; }
        if (!this.detail) return;                       // closed while loading

        // Each slide is a live branch view. Three exist at a time, since the
        // deck builds the active slide and its neighbours only, so the cost is
        // the three compares the warm already pays for.
        //
        // The options travel through a keyed global rather than being written
        // into the x-data attribute, for the reason cardOpts documents one file
        // over: inside an x-data expression Alpine puts every registered
        // component name in scope, so a bare `repo` would resolve to the repo
        // DATA PROVIDER rather than to a string.
        const near = (i) => [rows[i - 1], rows[i + 1]].filter(Boolean)
          .map(r => ({ repo: r.repo, branch: r.name, base: r.def || '' }));
        // Which global each built slide is holding, so `release` can let it go.
        // Emptying the slide is enough for Alpine to destroy the view, but the
        // options object would outlive it on `window` and keep the whole row,
        // its warm list and this component's closure reachable.
        const keys = [];
        // Consumed HERE and cleared at once, so a filter is what one tap asked
        // for and not a mode the deck stays in. The closure keeps it for the
        // slide that was tapped; every other slide is an ordinary branch view.
        const openFiles = this._openFiles; this._openFiles = null;
        const render = (i, slide, ctx) => {
          const r = rows[i];
          if (!r) return;
          const key = keys[i] = '__branchSlide_' + (this._slideSeq = (this._slideSeq || 0) + 1);
          window[key] = {
            // The base is never left empty: the slide compares against it, and
            // `compare/...branch` is not a comparison. A row from the list
            // carries its repo's default branch; a row nothing built falls back
            // to the cache's, exactly as pages/branch.html resolves it.
            repo: r.repo, branch: r.name, base: r.def || this.defOf(r.repo),
            // The crawled tip, so the slide addresses its tree by SHA rather
            // than percent-encoding a branch name with a slash in it.
            sha: r.sha || '',
            pr: r.pr ? String(r.pr.number) : '',
            framed: true, warm: near(i),
            // What this list already knows, lent to the slide so its head is
            // right before the compare is read. The slide defers that read
            // until the reader opens Files, and without these the ahead,
            // behind, lifespan and state would all sit at "?" on a branch the
            // crawl measured minutes ago. Provisional by contract: the compare
            // overwrites every one of them when it lands.
            facts: { ahead: r.ahead, behind: r.behind, firstDate: r.first || '',
                     lastDate: r.date || '', sessions: r.sessions || [],
                     // The crawl reads a row's sessions off the same compare
                     // this page would run, so the row knows whether they are
                     // exact and the slide should not assume they are not.
                     sessionsExact: !!r.sessionsExact },
            // The content verdict on the same provisional contract as `facts`:
            // the crawl already measured it, so the slide's Files strip is
            // right in its first frame and its missing filter is exact before
            // any tree is read. The slide re-measures and replaces it, which is
            // what keeps a cold pages/branch.html able to show the same thing.
            scan: this.verdictOf(r),
            // The repo's showing declaration, so the slide's own Look row picks
            // the framed address where one is declared. A cold pages/branch.html
            // is lent nothing and keeps the per-page toss it always drew.
            showing: this.showingOf(r.repo),
            pages: r.pages || [],
            stats: r.stats || null,
            autoCompare: i === this.detail?.i,
            // Only the slide the tap named opens on a pane it did not choose.
            // `detail?.i`, because a render can land after closeDetail() has
            // nulled it: close leaves through history and the deck's own
            // teardown is a tick behind. It never threw while `openFiles` was
            // set by the verdict chip alone, since the left side short-circuited
            // on every ordinary open; a deep link sets it too, which made the
            // right side reachable and turned a late render into a dead slide.
            ...(openFiles && i === this.detail?.i ? openFiles : {}),
            onMeta: (m) => this.onSlideMeta(i, m),
            onSubject: (sub) => this.onSlideSubject(i, sub),
            // The slide's facts row goes into this deck's header (swipeDeck.open's
            // setChrome), beside the copy-link action below.
            chrome: ctx?.setChrome,
            // The sessions cache rows, which name the slide's sessions in its
            // session menu (kits/session-marks.js). A getter, so the menu
            // follows the rows when they land after the slide.
            sessionRows: () => this.sessionRows_,
          };
          const el = document.createElement('div');
          el.className = 'h-full';        // the view pins a head and scrolls a pane
          el.setAttribute('x-data', `branchBrief(window.${key})`);
          slide.append(el);
          window.Alpine.initTree(el);
        };

        if (!door && this.stripHere() && await this.mountStrip(rows, render, keys)) return;

        // A takeover leaves the list's entry at the list and stamps the branch
        // into the entry it pushes, so Back leaves it in one step.
        if (!door && !replace) window.__app?.setDetail?.('');
        this._deck = rowDeck(window.swipeDeck.open({
          count: rows.length, start: this.detail.i, render, replace: !!replace,
          // The branch view pins its own head and scrolls its own pane, so the
          // slide hands it the vertical axis rather than wrapping it in a
          // second scroller.
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          release: (i) => {
            if (keys[i]) { delete window[keys[i]]; keys[i] = null; }
            // The report goes with the slide. A stale one would name a document
            // that is no longer built, and returning to that slide re-renders it
            // and reports again. Over the strip, the strip's slide still holds it.
            if (!door) delete this._slideSubject[i];
          },
          ...this.deckChrome(this.detail.i),
          // The contents, off the same chrome every slide already sets: the
          // branch's slug, its repo and PR number, its repo mark. The set here
          // is however many branches the filter left open, which routinely
          // outruns the pager's dots, and the rows are the list the reader
          // tapped in to get here.
          index: (i) => {
            const c = this.deckChrome(i);
            return { title: c.title || '', subtitle: c.subtitle || '', icon: c.icon };
          },
          actions: [{ icon: 'ph-link', title: 'Copy a link that opens this branch here',
                      onClick: () => this.copyDetailLink() }],
          // Fires however the reader left: ✕, Back, Escape, or a parent deck
          // cascading. Guarded so the closeDetail path below, which clears
          // first and asks the deck to close second, does not stamp twice.
          onClose: () => {
            this._deck = null;
            // Puts back whatever the drawer was pointed at before the deck
            // opened, which is this shell's own page.
            this._bChan?.release(); this._bChan = null;
            // The full view leaves the strip on the branch it closed on.
            if (door && this._strip) {
              const r = this.detailRow;
              if (r) this._strip?.show(r.repo + '@' + r.name);
              this.stampDetail();
              this.announceDeckSubject();
              return;
            }
            this._slideSubject = {};
            if (this.detail) { this.detail = null; this.stampDetail(); }
            window.__app?.setDeck?.('');
          },
        }));
        this._deck.deck.onSlide((i) => this.onDeckSlide(i));
        if (!door) this.stampDetail();
      },
      // The strip head's door: the takeover deck over the strip, on the
      // branch the strip shows.
      openBranchFull(){
        if (this.detail && !this._deck) this.mountDeck(false, true);
      },

      // ── The strip ────────────────────────────────────────────────────────
      // Whether an open from here shows the strip: any open on the Branches
      // pane, from Cards or Table, at any width. An open from elsewhere (a
      // session's branch line, the finder over another pane) is the takeover.
      stripHere(){ return this.tab === 'branches'; },
      // Resolves whether the strip took the open; without its kit the
      // takeover opens instead.
      async mountStrip(rows, render, keys){
        try {
          for (const k of ['kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        } catch (e) { console.warn('branch strip:', e?.message || e); }
        if (!window.linkedSwiper) return false;
        if (!this.detail || this.detail.rows !== rows) return true;   // closed or replaced while loading
        this.branchStripRows = rows;
        this.branchStrip = true;
        await this.$nextTick();
        const root = this.$refs.bStrip, list = this.$refs.bStripList, card = this.$refs.bStripCard;
        if (!root || !list || !card || !this.detail || this.detail.rows !== rows) return true;
        const ids = rows.map(r => r.repo + '@' + r.name);
        const at = id => ids.indexOf(String(id));
        // Read here, not in head(), for the reason mountSessionStrip gives.
        const names = rows.map(r => ({ code: this.repoShort(r.repo), title: this.branchShort(r.name) }));
        this._stripKeys = keys;
        this._strip = window.linkedSwiper.attach({
          root, list, detail: card, key: 'brow', noun: 'branch',
          dragSplitter: 'web-tools:branches-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => ids[this.detail?.i ?? 0],
          // The head row Inquiries draws: the kind's icon, then the kit's
          // title, arrows and door.
          head: ({ i, n, tight }) => stripIcon('ph-git-branch')
            + window.linkedSwiper.head(names[i] || {}, i, n, 'branch', { tight, deck: true }),
          deck: () => this.openBranchFull(),
          // The deck's render, as is: the slide is the same branchBrief, and
          // the strip's setChrome takes its facts row.
          body: (id, el, sub, ctx) => { render(at(id), el, ctx); },
          release: (i) => {
            if (keys[i]) { delete window[keys[i]]; keys[i] = null; }
            delete this._slideSubject[i];
          },
          slideScroll: false, slidePad: 'p-0', innerClass: 'h-full w-full min-w-0',
          onPick: (id) => this.onStripPick(at(id)),
        });
        this.announceDeckSubject();
        stripInView(root);
        return true;
      },
      // The strip moved: the address, the subject and the compare follow, as
      // they follow a swipe in the deck (onDeckSlide).
      onStripPick(i){
        if (!this.detail || i < 0 || i === this.detail.i) return;
        this.detail = { ...this.detail, i, pane: '' };
        this.stampDetail();
        this.announceDeckSubject();
        requestAnimationFrame(() => {
          const track = this.$refs.bStripCard?.querySelector('[data-ls="body"]')?.firstElementChild;
          const slideRoot = track?.children?.[i]?.querySelector?.('[x-data*="branchBrief"]');
          const bData = slideRoot && window.Alpine?.$data?.(slideRoot);
          if (bData?.brief?.pending) bData.ensureCompare();
        });
      },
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

      // The reader moved. Everything the shell owns about position follows from
      // here: the record the address is stamped from, and the header, which
      // names a different branch on every slide. Split out of the deck's
      // callback so it is one named thing rather than a closure, and so a test
      // can say "the reader is on slide 2" without also having to make jsdom
      // believe in scrolling.
      onDeckSlide(i){
        if (!this.detail || i === this.detail.i) return;
        // `pane` belongs to the slide being left, so it is dropped here rather
        // than carried: the next slide reports its own on mount, and a pane
        // held across a step would stamp a link claiming a branch opened on a
        // pane it never chose.
        this.detail = { ...this.detail, i, pane: '' };
        this.stampDetail();                            // the address follows the swipe
        this.followOpenRow('branch');                  // and so does the list
        const r = this.detail.rows[i];                 // and the strip under a full view
        if (r) this._strip?.show(r.repo + '@' + r.name);
        this.dressDeck(i);
        this.announceDeckSubject();
        const slideRoot = this._deck?.deck?.track?.children?.[i]?.querySelector?.('[x-data*="branchBrief"]');
        if (slideRoot && window.Alpine?.$data) {
          const bData = window.Alpine.$data(slideRoot);
          if (bData?.brief?.pending) bData.ensureCompare();
        }
      },

      // ── Which document the reader is on ───────────────────────────────────
      //
      // A branch slide presents its readable files in a strip, and which panel
      // of that strip is showing is chosen INSIDE the slide. Nothing out here
      // can derive it, and neither can the sidebar: it builds its layer strip
      // by walking live frames, and a markdown panel is a div in this document
      // rather than a frame, so the walk names app/index.html and stops two
      // levels short of the reader. What it costs is the drawer's compare bar,
      // which is gated on a subject having announced a BASE, while the slide
      // mounts reading cards that each subscribe to the answer that bar
      // publishes on web-tools:compare-ref.
      //
      // pages/branch.html announces for itself, being the only view on its
      // page. Here the slide reports and this announces, for the reason beside
      // _bChan above.
      onSlideSubject(i, sub){
        this._slideSubject[i] = sub || null;
        if (i === this.detail?.i) this.announceDeckSubject();
      },
      // ONLY WHILE THIS DECK IS THE TOP OF THE STACK. Drilling into the file
      // deck puts a deck over this one, and that deck opens its own channel
      // over this one's: announcing underneath would overwrite the file the
      // reader drilled to. The file deck restores this announcement when it
      // closes, so there is nothing to re-say on the way back.
      //
      // ASKED, NOT COMPARED. `swipeDeck.top() === this._deck` reads right and
      // is always false: the handle is held in Alpine state, so `this._deck` is
      // a reactive PROXY of the object the kit put on its stack, and a proxy is
      // never identical to its target. The kit answers the question itself, on
      // the same predicate its own key and Back handlers use. It is a GETTER,
      // so there are no parentheses and `onTop()` throws.
      announceDeckSubject(){
        const stripOn = !!this._strip && !window.swipeDeck?.top?.();
        if (!stripOn && (!this._deck || !this._deck.onTop)) return;
        const sub = this._slideSubject[this.detail?.i];
        if (!sub) {
          // This slide presents nothing readable, so the drawer goes back to
          // the shell rather than keeping the last slide's document.
          this._bChan?.release(); this._bChan = null;
          return;
        }
        if (!this._bChan) {
          if (!window.subjectChannel) return;   // the chain above failed; nothing to do
          // Bridged for the same reason the file deck bridges: inside a toss
          // this shell runs in the FRAME and the fab hearing the announcement
          // is one window up, so the pair it publishes has to come back down to
          // the cards reading it.
          this._bChan = window.subjectChannel.open({ bridge: true });
        }
        this._bChan.announce(sub);
      },

      // What the header says about a row, before its brief has been read. The
      // repo, the branch and any OPEN pull request are all in the cache; a
      // merged one is not, which is what onSlideMeta fills in.
      deckChrome(i){
        const r = (this.detail?.rows || [])[i];
        if (!r) return {};
        const n = r.pr?.number || 0;
        return {
          // The last segment, the way the file deck titles a file by its
          // filename and leaves the directory to the crumb. Every branch here
          // is `claude/<slug>`, and a header at phone width has room for one
          // of the two: the slug is the half that distinguishes. The full name
          // is written once, in full, on the slide's own identity line.
          title: this.branchShort(r.name),
          subtitle: [this.repoShort(r.repo), n ? '#' + n : ''].filter(Boolean).join(' · '),
          icon: this.repoIcon(r.repo) || 'ph-git-branch',
          link: n ? { href: this.prUrl(r.repo, n), icon: 'ph-git-pull-request',
                      title: 'Pull request #' + n } : null,
        };
      },
      dressDeck(i){
        const c = this.deckChrome(i);
        if (!this._deck || !c.title) return;
        this._deck.setTitle(c.title);
        this._deck.setSubtitle(c.subtitle);
        this._deck.setIcon(c.icon);
        this._deck.setLink(c.link);
      },
      // A slide finished reading itself. The one thing worth hearing is the PR
      // number, because the activity crawl asks GitHub for OPEN pull requests
      // only (app/index.html, `g.pulls('open', 30)`), so a branch whose PR
      // merged has none in the cache and the header would otherwise stay blank
      // on exactly the branches whose work is finished. Guarded on the slide,
      // since a neighbour can settle while the reader is elsewhere.
      onSlideMeta(i, m){
        if (!this.detail || i !== this.detail.i || !(this._deck || this._strip)) return;
        const r = this.detail.rows[i];
        if (!r || r.repo !== m?.repo || r.name !== m?.branch) return;
        // Which pane the slide settled on, for detailLink(). Recorded above the
        // PR gate below, because a pane report carries no PR number: only the
        // header dressing needs one, and gating both on it is what would make
        // a copied link forget the pane on every branch without a merged PR.
        this.detail.pane = m.pane || '';
        if (!m.pr || !this._deck) return;
        this._deck.setSubtitle([this.repoShort(r.repo), '#' + m.pr,
                                m.prState && m.prState !== 'open' ? m.prState : '']
          .filter(Boolean).join(' · '));
        this._deck.setLink({ href: this.prUrl(r.repo, m.pr), icon: 'ph-git-pull-request',
                             title: 'Pull request #' + m.pr });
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
      detailLink(){
        const r = this.detailRow;
        if (!r) return '';
        const p = new URLSearchParams(location.search);
        p.set('view', 'branches');   // the branch pane's address; see VIEWS `writes`
        p.set('item', r.repo + '@' + r.name); p.delete('detail');
        // The pane rides too, so a reader who opened Files and copied the link
        // gets a link that opens Files. It comes up from the slide through
        // onSlideMeta rather than being tracked here: which pane is showing is
        // the slide's fact, and a second copy of it here would be a second
        // answer to drift from.
        const pane = this.detail?.pane;
        if (pane === 'files') p.set('pane', 'files'); else p.delete('pane');
        // Never the file: the deck is a level below the address this button
        // names, and a link reopening a deck the reader had closed would be a
        // link to somewhere they left.
        p.delete('file');
        return location.origin + location.pathname + '?' + p.toString();
      },
      async copyDetailLink(){
        const url = this.detailLink();
        if (!url) return;
        const toast = window.Alpine.store('toast');
        try { await navigator.clipboard.writeText(url); toast?.('link', 'Link to this branch copied', 'alert-success', 2400); }
        catch { toast?.('warning-circle', 'Could not copy', 'alert-warning', 2800); }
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

      // GitHub's new-file form, opened ON this branch with the filename
      // prefilled: the drop-a-file convention. The mint (and the same-repo
      // inbox rule that keeps a cross-repo inbox spec out of the filename)
      // lives in BranchStatus.dropFileUrl, shared with the branch page.
      dropFileUrl(r){
        const cfg = window.__app?.estateConfigs?.[r.repo] || {};
        return window.BranchStatus.dropFileUrl(r.repo, r.name, cfg.inbox);
      },

      repoShort(repo){ return (repo || '').split('/')[1] || repo; },
      // Relative time from an ISO date, reusing GH.ago (one throwaway instance).
      agoOf(iso){ return window.GH?.ago?.(iso) || ''; },
      // Compact form for the dense tables: drop " ago", collapse "just now".
      agoShort(iso){ return this.agoOf(iso).replace(' ago', '').replace('just now', 'now'); },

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
      pillAgo(at){ return at ? this.agoShort(new Date(at).toISOString()) : ''; },
      pillText(keys){
        const r = this.pillRead(keys);
        if (r.checking) return 'checking…';
        // Short, because it shares a phone-width row with the scope chips;
        // the title-tip carries the reason and the time.
        if (r.failed) return r.at ? 'failed · ' + this.pillAgo(r.at) : 'check failed';
        // No confirmation yet and nothing running is the moment between the
        // pane drawing and the rule's first check starting, which the shell
        // runs on load and on arrival; it is owed, so it reads as what is due.
        return r.at ? 'checked ' + this.pillAgo(r.at) : 'checking…';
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
        return window.BranchStatus.lifespanStart(row.first, row.date, iso => this.agoShort(iso));
      },
      branchSpanTitle(row){
        return window.BranchStatus.lifespanTitle(row.first, row.date, iso => this.agoOf(iso));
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
        this.noteLoading = true;
        this.noteErr = '';
        try {
          if (!window.Notes && window.gh?.load) await window.gh.load('kits/notes.js');
          this.noteItems = await window.Notes.load(reg);
        } catch (e) {
          this.noteItems = [];
          this.noteErr = 'Load failed: ' + (e?.message || e);
        } finally { this.noteLoading = false; }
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
  });
});
