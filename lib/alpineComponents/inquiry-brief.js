// inquiry-brief.js: one inquiry record as a page (Alpine.data 'inquiryBrief'),
// mounted by pages/inquiry.html the way session-brief.js is mounted by
// pages/session.html and branch-brief.js by pages/branch.html: the page owns
// the address and this component owns the view, so another host (a deck
// slide in the Inquiries view) can mount the same thing.
//
// An inquiry is a record in web-tools-private inquiries/
// (skills/inquiries/SKILL.md): one question several sessions take
// positions on, over days. Read whole by kits/inquiry-records.js
// (InquiryRecords.read), which splits each section the contract names; the
// page then reads it as a session across sessions:
//
//   head        status, title, program, opened and age, and the Goal
//   Next        the last Progress log entry's Next, with the actors it names
//               resolved to sessions, the first of them its holder; under it
//               the open user calls the record links, each a link to the page
//               that takes the answer, and what moved since this browser last
//               opened the record
//   Questions   a list and one question at a time beside it. A row shows the
//               question's state and, where it has lettered options, how many
//               sessions recommend each; those that wait on the owner come
//               first. The question shows its options with the sessions that
//               recommend each, the decisions and pull requests that name it,
//               and what each position answered, side by side where there is
//               room, each scrolling by itself. On a phone the open question
//               fills the frame, under the numbers of all of them. The
//               record's other parts (Goal, All positions, On the inquiry as
//               a whole, Decisions, Landing, Related, Linked from) are rows of
//               the same list and open in the same place.
//   Compare     on a wide frame, where two sessions or more took positions: a
//               row a question, a column a session, each cell the options its
//               newest answer names and its first words
//   Timeline    the Progress log, the positions and decisions by date, and
//               each pull request's opening, merge or close read live, newest
//               first: the "super-session" reading of question 4
//   Sessions    the standing session of the record's program, which keeps
//               it, then every session Gemini's session-level reading found
//               addressing it (the topics rollup's `inquiries` field) and
//               every session the record names, by link or as a program's
//               standing session, each a chip to its session page, with a
//               bar for when in the inquiry's life it took part
//   Related     sibling records with their status and title, each opening its
//               own inquiry page
//   Linked from the records and files that link to this one, from the
//               connected web's derived index (python/connected-web.py, written
//               to the registry's state/connected-web/backlinks/inquiry.json):
//               tier 1, links that state a reason or a typed relation, then
//               tier 2, hand-written links, each with its field and clause
//   Record      the Markdown itself, rendered: the source, one tap away
//
// Options (all optional but one of id, text, path):
//   id      the record's id; read from `repo` (default the registry) at `ref`
//           (default main), as inquiries/<id>.md
//   path    a path in `repo` instead of the id's
//   text    the record's text, already read (a #gz= address)
//   q       a question number to land on
//           (without it a phone opens on the list, and a wide frame on the first that waits)
//   pane    'questions' | 'compare' | 'timeline' | 'sessions' | 'record': the tab it opens on
//   onState (patch) called when the reader moves `q` or `pane`, for the address
//   reader  (el, text) renders the record into the Record pane in place of the
//           built-in Markdown, and adds a pencil to the head that opens it
//   headHtml extra items for the head's facts row, from the host
//   mark    (programName, seat, tip) -> the host's program mark HTML, for the head
//   inView  the host is the Inquiries view, so the head leaves out its link there
//   titled  the host already shows the title (a strip card's header), so the head leaves out its h1
//
// Reads, signed in: the record, the registry's .web-tools.json for the programs'
// standing sessions, the registry's sessions index and topics rollup for
// session names, the linked user calls, the related records' front matter,
// the connected web's backlinks, and each pull request the record names. Signed out the registry is
// unreadable and the view says so; a #gz= record still renders, with public
// pull requests read anonymously.
(() => {
  const HUB = 'mehrlander/web-tools';
  const REGISTRY = 'mehrlander/web-tools-private';
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const PAGE = SITE + 'pages/inquiry.html#id=';
  const SESSION_PAGE = SITE + 'pages/session.html#id=';
  const CALL_PAGE = SITE + 'pages/user-call.html#src=' + REGISTRY + ':user-calls/';
  const esc = (s) => window.esc(String(s ?? ''));
  const DAY = 86400000;
  const WIDE = 768, FULL = 1600, MIN_FIT = 240, SHORT = 480;   // @3xl, @[100rem], the least height a frame can work in, and the height under
  // which (a strip card) what stands above the questions gives way to them
  // The list's width, the side column's, and the least width the open question
  // needs before its answers stand beside it: two columns of 22rem.
  const LIST = 304, SIDE = 384, BESIDE = 704;
  // When this browser last opened each record: { id: { at, prev } }. A visit
  // within half an hour of the last is the same visit.
  const SEEN = 'web-tools-inquiry-seen', VISIT = 1800000;
  // The connected web's backlinks for inquiries (python/connected-web.py).
  const BACKLINKS = 'state/connected-web/backlinks/inquiry.json';
  const SOURCE_ICON = {
    inquiry: 'ph-seal-question', 'user-call': 'ph-scales', note: 'ph-note', find: 'ph-magnifying-glass',
    task: 'ph-check-square', thread: 'ph-spiral', 'file:md': 'ph-file-text', 'file:html': 'ph-browser',
    'file:script': 'ph-file-code', 'file:csv': 'ph-table', 'file:json': 'ph-brackets-curly',
  };

  // The status marks the Inquiries view draws, so a record reads the same in both.
  const STATUS = {
    draft: { icon: 'ph-paper-plane-tilt', cls: 'text-info', label: 'Draft' },
    open: { icon: 'ph-circle-dashed', cls: 'text-base-content/60', label: 'Open' },
    closed: { icon: 'ph-check-circle', cls: 'text-success', label: 'Closed' },
    dropped: { icon: 'ph-x-circle', cls: 'text-base-content/40', label: 'Dropped' },
  };
  // A question's state, as a colour that carries it (html-style rule 9):
  // open and positioned stay neutral, a decision is the owner's amber, a
  // build under way blue, a landing green.
  // The colours live in kits/inquiry-records.js (InquiryRecords.QSTATE), shared
  // with the Inquiries list's question panel; read when used, since this file
  // can load before the kit.
  const QSTATE = () => window.InquiryRecords?.QSTATE || {};

  const PR = {
    open: { icon: 'ph-git-pull-request', cls: 'text-emerald-600', label: 'open' },
    draft: { icon: 'ph-git-pull-request', cls: 'text-base-content/50', label: 'draft' },
    merged: { icon: 'ph-git-merge', cls: 'text-violet-600', label: 'merged' },
    closed: { icon: 'ph-git-pull-request', cls: 'text-rose-600', label: 'closed' },
    unknown: { icon: 'ph-git-pull-request', cls: 'text-base-content/40', label: '' },
  };
  const EVENT = {
    opened: { icon: 'ph-seal-question', cls: 'text-base-content/60' },
    log: { icon: 'ph-note-pencil', cls: 'text-base-content/60' },
    position: { icon: 'ph-chat-centered-text', cls: 'text-sky-700' },
    decision: { icon: 'ph-gavel', cls: 'text-amber-600' },
    pr: { icon: 'ph-git-pull-request', cls: 'text-emerald-600' },
    merged: { icon: 'ph-git-merge', cls: 'text-violet-600' },
    prclosed: { icon: 'ph-git-pull-request', cls: 'text-rose-600' },
    closed: { icon: 'ph-check-circle', cls: 'text-success' },
    session: { icon: 'ph-play-circle', cls: 'text-sky-700' },
  };

  // What counts as the record moving, in the order the summary names it.
  const MOVED = {
    decision: ['decision', 'decisions'], position: ['position', 'positions'], log: ['log entry', 'log entries'],
    merged: ['merge', 'merges'], pr: ['pull request opened', 'pull requests opened'], prclosed: ['pull request closed', 'pull requests closed'], closed: ['closed', 'closed'],
  };

  const keyOf = (u) => (/(session_[A-Za-z0-9]+)/.exec(String(u || '')) || [])[1] || '';
  const md = (s, o) => window.InquiryRecords.inline(s, o);
  // The token as every component gets it: the shell's global, else ghAuth's
  // reading of the saved one (docs/loader.md, invariant 6).
  const token = () => { try { return window.TOKEN || window.ghAuth?.resolve?.() || ''; } catch { return window.TOKEN || ''; } };
  const hasToken = () => !!token();
  const shortDate = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d || ''); return m ? +m[1] + '/' + m[2] : ''; };

  // Module-level non-reactive caches shared across cards so opening or
  // stepping through Inquiries does not re-fetch or re-parse multi-megabyte
  // sessions, topics, or backlinks payloads per card.
  const SHARED_PROGRAMS = new Map();
  const SHARED_SESSIONS = new Map();
  const SHARED_BACKLINKS = new Map();
  const SHARED_PRS = new Map();
  const SHARED_RELATED = new Map();
  const EMPTY_META = { index: {}, topics: {}, addressed: {} };
  const BRIEF_STORE = new WeakMap();
  const rawSelf = (self) => (window.Alpine?.raw ? window.Alpine.raw(self) : self);
  const storeOf = (self) => {
    const key = rawSelf(self);
    let st = BRIEF_STORE.get(key);
    if (!st) { st = { index: {}, topics: {}, addressed: {}, memo: {} }; BRIEF_STORE.set(key, st); }
    return st;
  };
  if (typeof window !== 'undefined') {
    window.__inquiryBriefClearCache = () => {
      SHARED_PROGRAMS.clear(); SHARED_SESSIONS.clear(); SHARED_BACKLINKS.clear();
      SHARED_PRS.clear(); SHARED_RELATED.clear();
    };
  }

  document.addEventListener('alpine:init', () => Alpine.data('inquiryBrief', (opts = {}) => ({
    description: 'Inquiry page: one inquiry record from inquiries/, its Goal, status, program and next step, its questions each with the positions, decisions and pull requests that name it, a merged timeline of its log, positions, decisions and pull request events, the sessions that took part, and the records and files that link to it.',
    opts,
    rec: null, err: '', loading: true,
    repo: opts.repo || REGISTRY, ref: opts.ref || 'main', file: '',
    pane: opts.pane || 'questions', q: /^\d+$/.test(opts.q ?? '') ? +opts.q : null, hot: '',
    part: '',          // the list's row that is open where it is not a question: goal, positions, decisions, landing, related, backlinks
    wide: false,       // the list and the open row stand side by side
    full: false,       // the side column stands beside them
    roomy: false,      // the open question has room for its answers' columns
    short: false,      // the frame is a strip card's height
    gridMin: 0,        // px the list and the open row keep on a wide frame, however short
    fit: 0,            // the frame's height: what holds the page, less what stands around it
    seen: '',          // when this browser last opened the record, before this visit
    programs: [],      // [{ name, label, session }], from the registry's .web-tools.json
    metaRev: 0,        // bumped once per card when shared sessions/topics finish loading
    prs: {},           // 'owner/repo#n' -> { state, at: { opened, merged, closed }, title }
    calls: {},         // call id -> { status, open, name, question, kind }
    related: {},       // record id -> { title, status }
    backlinks: null,   // [{ s, k, l, u, f, t, c, n }] from the connected web's index; null until read
    backlinksAt: '',   // the commits the index was built from, for the section's tip
    text: '',          // the record's Markdown, as read; declared so it stays this card's own and is not set on a host's scope
    recordHtml: '', readerOn: false, copied: false,
    tabsH: 0,          // the tabs' height, where a day's label sticks under them

    template: `
<div class="@container flex min-h-0 grow flex-col bg-base-100 text-base-content">
  <div x-show="loading" class="flex justify-center py-16"><span class="loading loading-spinner loading-lg text-primary"></span></div>
  <div x-show="err" class="m-4 alert alert-warning" x-text="err"></div>
  <template x-if="rec">
  <!-- THE FRAME fits what holds it; each part scrolls inside it. On a phone an
       open row takes the whole frame. -->
  <div class="flex min-h-0 flex-col overflow-hidden" :style="fit ? 'height:' + fit + 'px' : ''" data-part="frame">
    <header class="flex-none border-b border-base-300 bg-base-100 px-4 pt-3 pb-2 @5xl:px-6" :class="at().key && pane === 'questions' ? '@max-3xl:hidden' : ''" data-part="head">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/70 @max-md:gap-x-2">
        <span class="inline-flex items-center gap-1 font-medium" :class="status().cls"><i class="ph text-base" :class="status().icon"></i><span x-text="status().label"></span>
          <span x-show="rec.front.closed" class="font-normal" x-text="rec.front.closed"></span></span>
        <!-- The program as its mark, its name in the tip: its standing
             session keeps the record. -->
        <a x-show="rec.front.program" class="inline-flex cursor-pointer items-center hover:opacity-75" data-part="program-mark"
           :href="'${SITE}app/?view=program&program=' + encodeURIComponent(programOf(rec.front.program)?.name || rec.front.program)"
           x-html="markHtml(rec.front.program, 'Program: ' + programLabel(rec.front.program) + '; its standing session keeps the record')"></a>
        <span x-show="rec.front.initiative" class="inline-flex items-center gap-1 @max-md:hidden"><i class="ph ph-target"></i><span x-text="rec.front.initiative"></span></span>
        <span class="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums" :data-title-tip="'Opened ' + rec.front.opened + (rec.front.closed ? ', ' + rec.status + ' ' + rec.front.closed : '')">
          <i class="ph ph-calendar-blank text-sm"></i><span x-text="rec.front.opened"></span><span class="text-base-content/50">&rarr;</span><span x-text="age()"></span></span>
        <span x-show="opts.headHtml" class="contents" x-html="opts.headHtml || ''"></span>
        <span class="grow"></span>
        <a :href="'${SITE}app/?view=map&tab=connections&focus=' + encodeURIComponent('web-tools-private:inquiries/' + rec.id + '.md')"
           class="inline-flex cursor-pointer items-center gap-1 hover:text-primary" data-title-tip="Explore connections in Map" aria-label="Explore connections in Map"><i class="ph ph-graph text-lg"></i><span class="@max-2xl:hidden">Connections</span></a>
        <a x-show="!opts.inView" class="cursor-pointer hover:text-primary" :href="'${SITE}app/?view=inquiries&item=' + encodeURIComponent(rec.id)" data-title-tip="This record in the Inquiries view" aria-label="This record in the Inquiries view"><i class="ph ph-list-magnifying-glass text-lg"></i></a>
        <button x-show="!!opts.reader" type="button" class="cursor-pointer hover:text-primary" @click="setPane('record')" data-part="edit"
                data-title-tip="Edit: the Record, where each heading carries its pencil" aria-label="Edit the record"><i class="ph ph-pencil-simple text-lg"></i></button>
        <button type="button" class="cursor-pointer hover:text-primary" @click="copy()" data-part="copy"
                :data-title-tip="copied ? 'Copied' : 'Copy the Markdown of the record'" aria-label="Copy the Markdown of the record"><i class="ph text-lg" :class="copied ? 'ph-check text-success' : 'ph-copy'"></i></button>
        <a class="cursor-pointer hover:text-primary" :href="githubUrl()" target="_blank" rel="noopener" data-title-tip="The record on GitHub" aria-label="The record on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
      </div>
      <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight @3xl:text-2xl" x-text="rec.title"></h1>
      <p x-show="rec.goal && !short" class="mt-1 line-clamp-2 text-base leading-6 text-base-content/70 @max-3xl:hidden [&_a]:link" x-html="'<span class=&quot;font-semibold text-base-content&quot;>Goal:</span> ' + inl(rec.goal)"></p>
    </header>

    <!-- On a phone everything under the head scrolls as one; on a wide frame
         the columns scroll by themselves, and where it is short, as in a strip
         card, Next scrolls away over them. -->
    <div class="flex min-h-0 grow flex-col overflow-y-auto" :class="at().key && pane === 'questions' ? '@max-3xl:overflow-hidden' : ''">

      <!-- NEXT: the step the record waits on, who holds it, and where the
           owner answers -->
      <section x-show="['closed', 'dropped'].includes(rec.status) ? rec.log.length : rec.next" data-part="next"
               class="mx-4 mt-3 flex-none rounded-box border-l-4 px-4 py-2.5 @3xl:flex @3xl:items-end @3xl:gap-6 @5xl:mx-6"
               :class="(['closed', 'dropped'].includes(rec.status) ? 'border-base-300 bg-base-200/50' : nextTone().box) + (at().key && pane === 'questions' ? ' @max-3xl:hidden' : '')">
        <div class="min-w-0 @3xl:flex-1">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-semibold uppercase tracking-wide text-base-content/60" x-text="['closed', 'dropped'].includes(rec.status) ? status().label + (rec.front.closed ? ' ' + rec.front.closed : '') : 'Next'"></span>
          <template x-for="(a, i) in ['closed', 'dropped'].includes(rec.status) ? [] : holders()" :key="i">
            <span class="min-w-0" x-html="chipHtml(a, i ? 'sm' : 'md')"></span>
          </template>
          <span x-show="!['closed', 'dropped'].includes(rec.status)" class="font-mono text-xs tabular-nums text-base-content/60" x-text="nextWhen()"></span>
        </div>
        <div class="mt-1 text-base leading-7 overflow-y-auto [scrollbar-width:thin] [&_a]:link" :class="[['closed', 'dropped'].includes(rec.status) ? '' : 'font-medium', short ? 'max-h-11' : 'max-h-38 @3xl:max-h-18']"
             x-html="inl(['closed', 'dropped'].includes(rec.status) ? lastWords() : rec.next?.next)"></div>
        </div>
        <div x-show="openCalls().length || ownerNext()" class="mt-1.5 flex flex-wrap items-center gap-2 @3xl:mt-0 @3xl:max-w-[45%] @3xl:flex-none @3xl:justify-end" data-part="answer">
          <template x-for="c in openCalls()" :key="c.id">
            <a :href="'${CALL_PAGE}' + c.id + '.json'" target="_blank" rel="noopener" data-part="call"
               class="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-field border border-amber-500 bg-amber-300 px-3 py-1.5 text-base font-medium text-amber-950 hover:bg-amber-200">
              <i class="ph-fill ph-scales flex-none"></i><span class="min-w-0 truncate" x-text="c.label"></span><i class="ph ph-arrow-square-out flex-none"></i></a>
          </template>
          <span x-show="!openCalls().length" :class="short ? '@max-3xl:hidden' : ''" class="inline-flex flex-wrap items-center gap-2 text-sm text-base-content/70"><i class="ph ph-scales"></i><span x-text="keeper()?.claude ? 'No open user call, reply in' : 'No open user call'"></span>
            <span x-show="keeper()?.claude" class="contents" x-html="talkHtml()"></span></span>
        </div>
      </section>

      <button type="button" x-show="!short && (moved().items.length || seen)" @click="setPane('timeline')" data-part="moved"
              class="mx-4 mt-2 flex flex-none cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 px-1 py-1 text-left text-sm text-base-content/80 hover:text-primary @3xl:hidden"
              :class="at().key && pane === 'questions' ? '@max-3xl:hidden' : ''" x-html="movedHtml()"></button>

      <nav class="sticky top-0 z-20 mt-1 flex flex-none items-center gap-0.5 overflow-x-auto border-b border-base-200 bg-base-100 px-2.5 py-1 @3xl:mt-2 @3xl:border-base-300 @3xl:px-4" role="tablist" data-part="tabs"
           :class="at().key && pane === 'questions' ? '@max-3xl:hidden' : ''">
        <template x-for="t in tabs()" :key="t.key">
          <button type="button" role="tab" class="btn btn-sm h-8 min-h-8 flex-none gap-1 px-2" :class="(tabOn(t.key) ? 'btn-primary' : 'btn-ghost') + (t.side ? ' @[100rem]:hidden' : '')"
                  :aria-selected="tabOn(t.key)" @click="setPane(t.key)">
            <i class="ph @max-md:hidden" :class="t.icon"></i><span x-text="t.label"></span>
            <span class="font-mono text-xs tabular-nums opacity-70" x-text="t.n"></span></button>
        </template>
        <!-- On one line: what does not fit wraps out of sight, last kind first -->
        <button type="button" x-show="moved().items.length || seen" @click="setPane('timeline')"
                class="flex h-5 min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-end gap-x-3 overflow-hidden px-2 text-sm whitespace-nowrap text-base-content/80 hover:text-primary @max-3xl:hidden" x-html="movedHtml()"></button>
      </nav>

      <div class="grid min-h-0 grow grid-cols-[minmax(0,1fr)]" :style="gridMin ? 'min-height:' + gridMin + 'px' : ''"
           :class="(pane === 'questions' ? '@3xl:grid-cols-[19rem_minmax(0,1fr)] ' : '') + '@3xl:grid-rows-[minmax(0,1fr)] ' + (pane === 'compare' ? '@[100rem]:grid-cols-[minmax(0,1fr)_23rem]' : '@[100rem]:grid-cols-[20rem_minmax(0,1fr)_23rem]') + (at().key && pane === 'questions' ? ' @max-3xl:grid-rows-[minmax(0,1fr)]' : '')">

        <!-- THE LIST: the questions, then the record's other parts -->
        <main class="min-h-0 min-w-0 px-2.5 pt-2 pb-6 @3xl:overflow-y-auto @3xl:border-r @3xl:border-base-300 @5xl:px-4" data-part="questions"
              :class="pane === 'compare' ? 'hidden' : pane !== 'questions' ? '@max-[100rem]:hidden' : at().key ? '@max-3xl:hidden' : ''">
          <template x-for="g in groups()" :key="g.key">
            <div class="mb-2">
              <h2 x-show="g.label" class="flex items-center gap-1.5 px-2 pt-1 pb-1 text-sm font-semibold" :class="g.key === 'owner' ? 'text-amber-800' : 'text-base-content/60'">
                <i x-show="g.key === 'owner'" class="ph-fill ph-user"></i><span x-text="g.label"></span></h2>
              <template x-for="qu in g.items" :key="qu.n">
                <button type="button" :id="'q' + qu.n" :data-row="'q' + qu.n" data-part="question" @click="pick(qu.n)" :aria-current="at().key === 'q' + qu.n"
                        class="flex w-full cursor-pointer items-start gap-3 rounded-box border-l-4 px-2 py-2 text-left hover:bg-base-200"
                        :class="at().key === 'q' + qu.n ? 'border-primary bg-base-200' : 'border-transparent'">
                  <span class="flex size-7 flex-none items-center justify-center rounded-full border-2 font-mono text-sm font-semibold tabular-nums" :class="qstate(qu.n).dot" x-text="qu.n"></span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-base font-medium leading-6" x-html="plainTitle(qu)"></span>
                    <span class="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-base-content/60" x-html="rowFacts(qu)"></span>
                  </span>
                  <i class="ph ph-caret-right mt-1.5 flex-none text-base-content/40 @3xl:hidden"></i>
                </button>
              </template>
            </div>
          </template>
          <div class="mt-1 border-t border-base-200 pt-2">
            <template x-for="p in parts()" :key="p.key">
              <button type="button" :data-row="p.key" @click="open({ key: p.key })" :aria-current="at().key === p.key"
                      class="flex w-full cursor-pointer items-center gap-3 rounded-box border-l-4 px-2 py-2 text-left text-base hover:bg-base-200 @3xl:py-1.5"
                      :class="at().key === p.key ? 'border-primary bg-base-200' : 'border-transparent'">
                <i class="ph w-7 flex-none text-center text-lg text-base-content/60" :class="p.icon"></i><span class="flex-1" x-text="p.label"></span>
                <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="p.n"></span>
                <i class="ph ph-caret-right flex-none text-base-content/40 @3xl:hidden"></i></button>
            </template>
          </div>
        </main>

        <!-- COMPARE: a row a question and a column a session, on a wide frame -->
        <template x-if="pane === 'compare'">
          <div class="min-h-0 min-w-0 overflow-auto [scrollbar-width:thin]" data-part="compare">
            <table class="w-full table-fixed border-separate border-spacing-0 text-base leading-6" :style="'min-width: ' + (20 + 16 * table().authors.length) + 'rem'">
              <thead><tr>
                <th class="sticky top-0 left-0 z-[2] w-80 border-b border-base-300 bg-base-100"><span class="sr-only">Question</span></th>
                <template x-for="a in table().authors" :key="a.chip.key">
                  <th class="sticky top-0 z-[1] border-b border-base-300 bg-base-100 px-2 py-2 text-left font-normal"><span class="flex min-w-0 items-center gap-1.5"><span class="min-w-0" x-html="chipHtml(a.chip, 'sm')"></span><span class="flex-none font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.last)"></span></span></th>
                </template>
              </tr></thead>
              <tbody>
                <template x-for="r in table().rows" :key="r.qu.n">
                  <tr data-part="compare-row">
                    <th class="sticky left-0 border-b border-base-200 bg-base-100 p-0 text-left align-top font-medium">
                      <button type="button" class="flex w-full cursor-pointer items-start gap-3 py-2 pr-2 pl-4 text-left hover:text-primary @5xl:pl-6" @click="pick(r.qu.n)">
                        <span class="flex size-7 flex-none items-center justify-center rounded-full border-2 font-mono text-sm font-semibold tabular-nums" :class="qstate(r.qu.n).dot" x-text="r.qu.n"></span>
                        <span class="min-w-0 flex-1 pt-0.5" x-html="plainTitle(r.qu)"></span>
                        <i x-show="r.verdict" class="ph-bold mt-1.5 flex-none text-base-content/70" :class="r.verdict === 'same' ? 'ph-equals' : 'ph-not-equals'" role="img" :aria-label="r.verdict === 'same' ? 'Same pick' : 'Different picks'" :data-title-tip="r.verdict === 'same' ? 'Same pick' : 'Different picks'"></i>
                      </button></th>
                    <template x-for="a in table().authors" :key="a.chip.key">
                      <td class="border-b border-base-200 p-0 align-top" :class="hotCls(a.chip)">
                        <template x-if="r.cells[a.chip.key]">
                          <button type="button" class="flex w-full cursor-pointer items-start gap-2 px-2 py-2.5 text-left hover:text-primary" @click="pick(r.cells[a.chip.key][0].under ?? r.qu.n)" x-html="cellHtml(r.cells[a.chip.key])"></button>
                        </template></td>
                    </template>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </template>

        <!-- THE OPEN ROW -->
        <article class="flex min-h-0 min-w-0 flex-col" :class="pane === 'compare' ? 'hidden' : pane !== 'questions' ? '@max-[100rem]:hidden' : at().key ? '' : '@max-3xl:hidden'" data-part="detail" data-at="inquiry-question">
          <!-- On a phone the list stays in view as its numbers -->
          <div class="flex flex-none items-center gap-1 border-b border-base-200 px-2 py-1.5 @3xl:hidden" data-part="numbers">
            <button type="button" class="btn btn-ghost btn-sm btn-square flex-none" @click="back()" aria-label="Back to the questions"><i class="ph ph-arrow-left text-xl"></i></button>
            <div class="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
              <template x-for="x in rec.questions" :key="x.n">
                <button type="button" class="flex size-8 flex-none cursor-pointer items-center justify-center rounded-full border-2 font-mono text-sm font-semibold tabular-nums" @click="pick(x.n)" :data-n="x.n"
                        :class="qstate(x.n).dot + (at().key === 'q' + x.n ? ' ring-2 ring-[var(--color-primary)] ring-offset-1' : '')" :aria-label="'Question ' + x.n" :aria-current="at().key === 'q' + x.n" x-text="x.n"></button>
              </template>
            </div>
          </div>
          <div class="flex flex-none items-start gap-2 border-b border-base-200 px-4 py-2.5 @5xl:px-6">
            <template x-if="at().qu"><span class="flex size-8 flex-none @max-3xl:hidden items-center justify-center rounded-full border-2 font-mono text-sm font-semibold tabular-nums" :class="qstate(at().qu.n).dot" x-text="at().qu.n"></span></template>
            <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
              <h2 class="text-lg font-semibold leading-snug" x-html="at().qu ? plainTitle(at().qu) : (parts().find((p) => p.key === at().key)?.label || '')"></h2>
              <template x-if="at().qu"><span class="badge badge-sm border" :class="qstate(at().qu.n).pill" x-text="qstate(at().qu.n).label"></span></template>
            </div>
            <template x-if="at().qu && waits(at().qu) && callsFor(at().qu.n).length"><div class="flex min-w-0 items-center gap-2 @max-3xl:hidden">
              <template x-for="c in callsFor(at().qu.n)" :key="c.id">
                <a :href="'${CALL_PAGE}' + c.id + '.json'" target="_blank" rel="noopener"
                   class="inline-flex min-w-0 max-w-96 cursor-pointer items-center gap-2 rounded-field border border-amber-500 bg-amber-300 px-3 py-1 text-base font-medium text-amber-950 hover:bg-amber-200">
                  <i class="ph-fill ph-scales flex-none"></i><span class="min-w-0 truncate" x-text="c.label"></span><i class="ph ph-arrow-square-out flex-none"></i></a>
              </template>
            </div></template>
          </div>

          <div class="min-h-0 grow text-base leading-7 [&_a]:link [overflow-wrap:anywhere]" :class="columns() ? 'overflow-x-auto overflow-y-hidden' : 'overflow-y-auto px-4 pt-3 pb-6 @5xl:px-6'" data-part="detail-body">
            <template x-if="at().qu">
              <!-- With the room, the question and each answer stand side by
                   side, each scrolling by itself; else one column scrolls. -->
              <div :class="columns() ? 'grid h-full auto-cols-[minmax(18rem,1fr)] grid-flow-col grid-rows-[minmax(0,1fr)] divide-x divide-[var(--color-base-300)]' : ''" data-part="columns">
              <div :class="columns() ? 'overflow-y-auto px-4 pt-3 pb-6 [scrollbar-width:thin] @5xl:pl-6' : ''" data-part="question-body">
                <div x-show="at().qu.route" class="mb-2 flex items-start gap-2 text-base-content/80" data-part="route">
                  <i class="ph mt-1.5 flex-none" :class="at().qu.route?.kind === 'owner' ? 'ph-user text-amber-600' : 'ph-signpost text-base-content/50'"></i>
                  <span class="min-w-0"><span class="text-base-content/60">Route</span> <span x-html="inl(at().qu.route?.text)"></span></span></div>
                <div x-show="at().qu.stem" x-html="md(at().qu.stem)"></div>

                <!-- A settled question leads with its decision, a waiting one with its options -->
                <div class="flex flex-col">
                <div :class="waits(at().qu) ? 'order-last' : ''">
                <template x-for="(d, i) in rec.decisions.filter((d) => d.qs.includes(at().qu.n)).sort((a, b) => a.pending - b.pending)" :key="'d' + i">
                  <div class="mt-3 flex gap-2 rounded bg-amber-50 px-3 py-2">
                    <i class="mt-1.5 flex-none text-amber-600" :class="d.pending ? 'ph-fill ph-scales' : 'ph ph-gavel'"></i><div class="min-w-0"><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(d.date)"></span> <span x-html="rich(undated(d.text))"></span></div>
                  </div>
                </template>
                </div>
                <div>
                <!-- The options, each with the sessions that recommend it -->
                <div x-show="at().qu.options.length" class="mt-3 flex flex-col overflow-hidden rounded-box border border-base-300" data-part="options">
                  <template x-for="(o, i) in at().qu.options" :key="o.key">
                    <div class="flex items-start gap-3 px-3 py-2.5" :class="(i ? 'border-t border-base-200 ' : '') + (ballot(at().qu).by[o.key].length ? 'bg-sky-50' : '')">
                      <span class="mt-0.5 flex size-6 flex-none items-center justify-center rounded border font-mono text-sm font-semibold"
                            :class="ballot(at().qu).by[o.key].length ? 'border-sky-600 bg-sky-600 text-white' : 'border-base-300 text-base-content/60'" x-text="o.key"></span>
                      <div class="min-w-0 flex-1">
                        <div x-html="rich(o.text)"></div>
                        <div x-show="ballot(at().qu).by[o.key].length" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1" data-part="recommended">
                          <span class="text-sm text-base-content/60">Recommended by</span>
                          <template x-for="(a, k) in ballot(at().qu).by[o.key]" :key="k"><span class="inline-flex items-center gap-1" :class="hotCls(a.chip)"><span x-html="chipHtml(a.chip, 'sm')"></span><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span></span></template>
                        </div>
                      </div>
                    </div>
                  </template>
                  <template x-for="(a, k) in ballot(at().qu).none" :key="'n' + k">
                    <div class="flex flex-wrap items-center gap-x-2 border-t border-base-200 px-3 py-2" data-part="no-option">
                      <span x-html="chipHtml(a.chip, 'sm')"></span><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span><span class="text-base-content/80" x-text="opening(a.text)"></span></div>
                  </template>
                </div>
                <div x-show="at().qu.after" class="mt-3" x-html="md(at().qu.after)"></div>
                </div>
                </div>

                <div x-show="prsFor(at().qu.n).length" class="mt-3 flex flex-wrap gap-1.5">
                  <template x-for="p in prsFor(at().qu.n)" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                </div>

                <!-- An answer to several questions is written out under the first of them -->
                <template x-for="(a, i) in answersFor(at().qu.n).filter((x) => x.under !== null)" :key="at().qu.n + 's' + i">
                  <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-base-200 pt-2" data-part="answer-shared" :class="hotCls(a.chip)">
                    <span x-html="chipHtml(a.chip, 'sm')"></span>
                    <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span>
                    <span class="text-sm text-base-content/70"><span x-text="'One answer to ' + qsText(a.qs)"></span> <button type="button" class="cursor-pointer link hover:text-primary" @click="pick(a.under)" x-text="'under question ' + a.under"></button></span>
                  </div>
                </template>
              </div>

                <!-- What each position answered, newest first -->
                <template x-for="(a, i) in drawn(at().qu.n)" :key="at().qu.n + ':' + i">
                  <section :class="[columns() ? 'overflow-y-auto px-4 pb-6 [scrollbar-width:thin]' : 'mt-4 border-t border-base-300 pt-2', hotCls(a.chip)]" data-part="position">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1" :class="columns() ? 'sticky top-0 border-b border-base-200 bg-base-100 pt-3 pb-1.5' : ''">
                      <span x-html="chipHtml(a.chip, 'sm')"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date) + (a.time ? ' ' + a.time + 'Z' : '')"></span>
                      <span x-show="isNew(a)" class="text-xs font-semibold text-primary">new</span>
                      <template x-for="k in a.picks" :key="k"><span class="flex size-5 items-center justify-center rounded bg-sky-600 font-mono text-xs font-semibold text-white" x-text="k"></span></template>
                      <span class="grow"></span>
                      <button type="button" class="inline-flex cursor-pointer items-center gap-1 text-sm text-base-content/60 hover:text-primary" @click="whole(a.i)"><i class="ph ph-chat-centered-text"></i>Whole position</button>
                      <span x-show="a.qs.length > 1" class="w-full text-sm text-base-content/60" x-text="'One answer to ' + qsText(a.qs)"></span>
                    </div>
                    <div class="mt-1" x-html="md(a.text)"></div>
                  </section>
                </template>
              </div>
            </template>

            <template x-if="at().key === 'goal'">
              <div data-part="goal">
                <div x-show="rec.goal" class="text-lg leading-8" x-html="md(rec.goal)"></div>
                <div x-show="rec.intro" class="mt-3" x-html="md(rec.intro)"></div>
                <div x-show="rec.standing" class="mt-5"><h3 class="mb-1 font-semibold" x-html="inl(rec.standing?.heading)"></h3><div x-html="md(rec.standing?.body)"></div></div>
              </div>
            </template>

            <template x-if="at().key === 'positions'">
              <div>
                <template x-for="(p, i) in allPositions()" :key="p.i">
                  <section class="pb-5" :class="i ? 'border-t border-base-300 pt-3' : ''" :data-position="p.i">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span x-html="chipHtml(p.chip, 'sm')"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(p.date) + (p.time ? ' ' + p.time + 'Z' : '')"></span>
                      <span x-show="isNew(p)" class="text-xs font-semibold text-primary">new</span>
                      <template x-for="n in qRefs(p.qs)" :key="n"><button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template>
                    </div>
                    <div x-show="p.note" class="mt-1 text-sm text-base-content/60" x-html="inl(p.note)"></div>
                    <div class="mt-1" x-html="md(p.body)"></div>
                  </section>
                </template>
              </div>
            </template>

            <!-- Positions that answer no one question: a review, a plan, a finding -->
            <template x-if="at().key === 'whole'">
              <div data-part="positions-general">
                <template x-for="(p, i) in unplaced()" :key="p.i">
                  <section class="pb-5" :class="[i ? 'border-t border-base-300 pt-3' : '', hotCls(p.chip)]">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span x-html="chipHtml(p.chip, 'sm')"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(p.date) + (p.time ? ' ' + p.time + 'Z' : '')"></span>
                      <span x-show="isNew(p)" class="text-xs font-semibold text-primary">new</span>
                    </div>
                    <div class="mt-1" x-html="md(p.body)"></div>
                  </section>
                </template>
              </div>
            </template>

            <template x-if="at().key === 'decisions'">
              <div class="flex flex-col gap-3" data-part="decisions">
                <template x-for="c in callList()" :key="c.id">
                  <a :href="'${CALL_PAGE}' + c.id + '.json'" target="_blank" rel="noopener" data-part="call"
                     class="flex cursor-pointer items-start gap-2 rounded px-2 py-1 no-underline! hover:bg-base-200"
                     :class="c.open ? 'border-l-2 border-amber-400 bg-amber-50' : 'text-base-content/60'">
                    <i class="mt-1.5 flex-none" :class="c.open ? 'ph-fill ph-scales text-amber-500' : 'ph ph-check-circle text-base-content/40'"></i>
                    <span class="min-w-0 flex-1" x-text="c.label"></span>
                    <span class="badge badge-ghost badge-sm mt-1 flex-none" x-text="c.open ? 'waiting on the owner' : (c.answer || 'closed')"></span>
                  </a>
                </template>
                <template x-for="(d, i) in rec.decisions" :key="i">
                  <div class="flex gap-2">
                    <i class="mt-1.5 flex-none text-amber-600" :class="d.pending ? 'ph-fill ph-scales' : 'ph ph-gavel'"></i>
                    <div class="min-w-0"><div x-html="md(d.text)"></div>
                      <span x-show="qRefs(d.qs).length" class="inline-flex gap-1 align-middle"><template x-for="n in qRefs(d.qs)" :key="n">
                        <button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template></span>
                    </div>
                  </div>
                </template>
              </div>
            </template>

            <template x-if="at().key === 'landing'">
              <div class="flex flex-col gap-3" data-part="landing">
                <template x-for="(l, i) in rec.landing" :key="i">
                  <div class="flex flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-1.5"><template x-for="p in l.prs" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                      <template x-for="n in qRefs(l.qs)" :key="n"><button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template></div>
                    <div class="text-base-content/80" x-html="rich(landingNote(l))"></div>
                  </div>
                </template>
              </div>
            </template>

            <template x-if="at().key === 'related'">
              <div class="flex flex-col gap-2" data-part="related">
                <template x-for="(r, i) in rec.related" :key="i">
                  <div class="flex items-start gap-2">
                    <i class="ph mt-1.5 flex-none" :class="r.id ? relStatus(r.id).icon + ' ' + relStatus(r.id).cls : 'ph-link text-base-content/40'"></i>
                    <div class="min-w-0">
                      <a x-show="r.id" class="cursor-pointer font-medium hover:text-primary" :href="'${PAGE}' + r.id" x-text="related[r.id]?.title || r.label"></a>
                      <span x-show="!r.id" class="font-medium" x-html="inl('[' + r.label + '](' + r.href + ')')"></span>
                      <span class="text-base-content/70" x-html="r.note ? ' ' + inl(r.note) : ''"></span>
                    </div>
                  </div>
                </template>
              </div>
            </template>

            <!-- LINKED FROM: the connected web's backlinks, tier 1 then tier 2 -->
            <template x-if="at().key === 'backlinks'">
              <div data-part="backlinks" data-at="backlinks">
                <template x-for="g in backlinkTiers()" :key="g.t">
                  <div class="mb-4">
                    <h3 class="mb-1 text-sm font-medium text-base-content/60" x-text="g.label"></h3>
                    <div class="flex flex-col gap-1">
                      <template x-for="(b, i) in g.items" :key="i">
                        <div class="flex items-start gap-2" :data-field="b.f">
                          <i class="ph mt-1.5 flex-none text-base-content/50" :class="sourceIcon(b.k)"></i>
                          <div class="min-w-0 break-words">
                            <a x-show="b.u" class="font-medium hover:text-primary" :href="b.u" x-text="b.l || sourceName(b.s)"></a>
                            <span x-show="!b.u" class="font-medium" x-text="b.l || sourceName(b.s)"></span>
                            <span class="badge badge-ghost badge-sm ml-1 align-middle font-mono" x-text="fieldName(b.f) + (b.n > 1 ? ' ×' + b.n : '')"></span>
                            <span x-show="b.c" class="text-base-content/70" x-html="b.c ? ' ' + inl(b.c) : ''"></span>
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
                <div class="font-mono text-xs text-base-content/60" x-text="backlinksAt"></div>
              </div>
            </template>
          </div>

          <!-- On a phone, where the owner answers, clear of the FAB -->
          <template x-if="at().qu && waits(at().qu) && !short">
            <div class="flex flex-none flex-wrap items-center gap-2 border-t border-base-300 bg-base-100 py-2 pr-20 pl-4 @3xl:hidden" data-part="footer">
              <template x-for="c in callsFor(at().qu.n)" :key="c.id">
                <a :href="'${CALL_PAGE}' + c.id + '.json'" target="_blank" rel="noopener"
                   class="inline-flex min-w-0 max-w-96 cursor-pointer items-center gap-2 rounded-field border border-amber-500 bg-amber-300 px-3 py-1 text-base font-medium text-amber-950 hover:bg-amber-200">
                  <i class="ph-fill ph-scales flex-none"></i><span class="min-w-0 truncate" x-text="c.label"></span><i class="ph ph-arrow-square-out flex-none"></i></a>
              </template>
              <span x-show="!callsFor(at().qu.n).length" class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-base-content/70"><span class="whitespace-nowrap">No open user call<span x-show="keeper()?.claude">, reply in</span></span><span x-show="keeper()?.claude" class="contents" x-html="talkHtml()"></span></span>
            </div>
          </template>
        </article>

        <!-- THE SIDE: the timeline, the sessions or the record -->
        <aside class="flex min-h-0 min-w-0 flex-col @[100rem]:border-l @[100rem]:border-base-300" :class="['questions', 'compare'].includes(pane) ? '@max-[100rem]:hidden' : ''">
          <div class="flex flex-none items-center gap-1 border-b border-base-200 px-3 py-2 @max-[100rem]:hidden">
            <template x-for="t in tabs().filter((t) => t.side)" :key="t.key">
              <button type="button" class="btn btn-sm h-8 min-h-8 gap-1 px-2.5" :class="t.key === (['questions', 'compare'].includes(pane) ? 'timeline' : pane) ? 'btn-neutral' : 'btn-ghost'" @click="setPane(t.key)">
                <span x-text="t.label"></span><span class="font-mono text-xs tabular-nums opacity-70" x-text="t.n"></span></button>
            </template>
          </div>
          <div class="min-h-0 grow px-4 pb-6 @3xl:overflow-y-auto [overflow-wrap:anywhere]" data-part="side-body">
            <section x-show="['questions', 'compare', 'timeline'].includes(pane)" data-part="timeline">
              <ol class="relative flex flex-col">
                <template x-for="(g, gi) in eventDays()" :key="g.date">
                  <li class="flex flex-col">
                    <div :style="'top: ' + tabsH + 'px'" class="sticky z-[1] bg-base-100 py-1.5 font-mono text-xs font-semibold tabular-nums text-base-content/60" x-text="g.label"></div>
                    <ol class="ml-2 flex flex-col border-l border-base-300">
                      <template x-for="(e, i) in g.events" :key="i">
                        <li class="relative pb-2.5 pl-5" :class="e.chip ? hotCls(e.chip) : ''" :data-who="e.chip ? e.chip.key : null">
                          <template x-if="e.kind === 'day'"><span class="font-mono text-xs text-base-content/60">during the day</span></template>
                          <template x-if="e.kind !== 'day'"><div>
                          <span x-show="EVENT[e.kind]" class="absolute -left-[0.6rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-base-100"><i class="ph text-base" :class="EVENT[e.kind] ? EVENT[e.kind].icon + ' ' + EVENT[e.kind].cls : ''"></i></span>
                          <div class="text-base leading-7">
                            <span x-show="e.time" class="mr-1 font-mono text-xs tabular-nums text-base-content/60" x-text="e.time"></span>
                            <span x-show="isNew(e)" class="mr-1 text-xs font-semibold text-primary">new</span>
                            <span x-show="e.chip" x-html="e.chip ? chipHtml(e.chip, 'sm') : ''"></span>
                            <span class="[&_a]:link" :class="e.dim ? 'text-base-content/70' : ''" x-html="e.html"></span>
                          </div>
                          <div x-show="e.next" class="mt-0.5 text-base leading-7 text-base-content/70 [&_a]:link"><span class="font-medium text-base-content/60">Next</span> <span x-html="e.next ? inl(e.next) : ''"></span></div>
                          </div></template>
                        </li>
                      </template>
                    </ol>
                  </li>
                </template>
              </ol>
            </section>
            <section x-show="pane === 'sessions'" data-part="sessions" class="flex flex-col gap-1.5 pt-3">
              <template x-for="p in people()" :key="p.key">
                <div class="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 rounded px-1 py-0.5" :class="hotCls(p)"
                     :data-who="p.key">
                  <div class="flex min-w-0 flex-wrap items-center gap-x-1.5">
                    <span class="min-w-0 max-w-full" x-html="chipHtml(p, 'sm')"></span>
                    <span class="text-xs text-base-content/60" x-text="p.roles.join(' · ')"></span>
                    <span x-show="p.first" class="font-mono text-xs tabular-nums text-base-content/60" x-text="p.first === p.last ? shortDate(p.first) : shortDate(p.first) + '→' + shortDate(p.last)"></span>
                  </div>
                  <div class="relative h-2 rounded-full bg-base-200">
                    <div class="absolute top-0 h-2 min-w-2 rounded-full" :class="p.keeper ? 'bg-primary' : 'bg-base-content/40'" :style="spanStyle(p)"></div>
                  </div>
                </div>
              </template>
            </section>
            <div x-show="pane === 'record' && !!opts.reader" data-part="record-reader" class="min-w-0"></div>
            <section x-show="pane === 'record' && !opts.reader" data-part="record" class="pt-2 text-base leading-7 [&_a]:link" x-html="recordHtml"></section>
          </div>
        </aside>
      </div>
    </div>
  </div>
  </template>
</div>`,

    EVENT, shortDate,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      // One session marks together wherever it appears (html-style rule 16).
      this.$el.addEventListener('mouseover', (e) => {
        const w = e.target instanceof Element ? e.target.closest('[data-who]') : null;
        const k = w?.dataset.who || '';
        if (k !== this.hot) this.hot = k;
      });
      // On a touch screen there is no hover: a tap on a session's row or
      // entry, outside a link, marks it the same way, and a second tap clears it.
      this.$el.addEventListener('click', (e) => {
        if (!(e.target instanceof Element) || e.target.closest('a,button')) return;
        const w = e.target.closest('[data-who]');
        if (w) this.hot = this.hot === w.dataset.who ? '' : w.dataset.who;
      });
      // The frame fills what holds it: the window less the footer's reserve on
      // its own page, the strip's slide in the Inquiries view. Each part then
      // scrolls inside it. Measured, since neither height is known here.
      const root = this.$el;
      const measure = () => {
        let sc = root.parentElement;
        while (sc && sc !== document.body && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
        const px = (el, k) => parseFloat(getComputedStyle(el)[k]) || 0;
        const own = !sc || sc === document.body || sc === document.documentElement;
        const at = root.getBoundingClientRect().top;
        const room = own ? innerHeight - px(document.body, 'paddingBottom') - (at + scrollY)
          : sc.clientHeight - px(sc, 'paddingBottom') - Math.max(0, at - sc.getBoundingClientRect().top + sc.scrollTop);
        this.fit = Math.max(MIN_FIT, Math.floor(room));
        this.short = this.fit < SHORT;
        const w = root.clientWidth;
        this.wide = w >= WIDE; this.full = w >= FULL;
        this.roomy = this.wide && w - LIST - (this.full ? SIDE : 0) >= BESIDE;
        if (w && !this.wide && this.pane === 'compare') this.pane = 'questions';
        const h = (k) => root.querySelector('[data-part=' + k + ']')?.offsetHeight || 0;
        this.tabsH = this.wide ? 0 : h('tabs');
        this.gridMin = this.wide ? Math.min(320, this.fit - h('head') - h('tabs')) : 0;
      };
      this._measure = () => { cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(measure); };
      this._ro = new ResizeObserver(this._measure);
      this._ro.observe(root); this._ro.observe(document.body);
      addEventListener('resize', this._measure);
      // The FAB sets the footer's reserve as a style on the body, after this mounts.
      this._mo = new MutationObserver(this._measure);
      this._mo.observe(document.body, { attributes: true, attributeFilter: ['style'] });
      this.$watch('rec', () => this.$nextTick(measure));
      this._pop = () => { if (!this.wide && (this.q !== null || this.part)) this.shut(); };
      this._keys = (e) => {
        if (this.opts.inView || e.altKey || e.ctrlKey || e.metaKey || !this.rec || !this.at().key) return;
        if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]')) return;
        if (e.key === 'ArrowRight') this.step(1); else if (e.key === 'ArrowLeft') this.step(-1);
        else if (e.key === 'Escape' && !this.wide) this.back();
      };
      addEventListener('popstate', this._pop);
      addEventListener('keydown', this._keys);
      this.start();
    },
    destroy() {
      this._ro?.disconnect(); this._mo?.disconnect(); clearTimeout(this._look);
      removeEventListener('resize', this._measure); removeEventListener('popstate', this._pop); removeEventListener('keydown', this._keys);
    },

    // ── Reading ───────────────────────────────────────────────────────────
    gh(repo = this.repo, ref = this.ref) { return new window.GH({ token: token(), repo, ref }); },
    async start() {
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        if (!window.TitleTip) await window.gh.load('kits/title-tip.js');
      } catch (e) { this.err = 'Could not load the page: ' + (e?.message || e); this.loading = false; return; }
      await this.loadPrograms();
      try {
        const R = window.InquiryRecords;
        let text = this.opts.text;
        this.file = this.opts.path || (R.DIR + '/' + this.opts.id + '.md');
        if (text == null) {
          if (!hasToken() && this.repo === REGISTRY) {
            throw new Error('Sign in with a GitHub token to read inquiry records from ' + REGISTRY + '.');
          }
          if (this.opts.path) text = (await this.gh().get(this.file)).text;
          else ({ path: this.file, text } = await R.get(this.gh(), this.opts.id));
        }
        this.rec = R.read(text, { programs: this.programs.map((p) => p.label) });
        if (!this.rec.id) throw new Error('This file is not an inquiry record: it has no id in its front matter.');
        this.text = text;
        if (!this.opts.path) this.file = this.file.replace(/[^/]+\.md$/, this.rec.id + '.md');
        this.$dispatch?.('inquiry-meta', { title: this.rec.title, id: this.rec.id });
        this.opts.onMeta?.({ title: this.rec.title, id: this.rec.id, status: this.rec.status });
      } catch (e) {
        this.err = /404|Not Found/.test(String(e?.message || e)) ? 'No inquiry record at ' + this.repo + ':' + this.file + '.' : (e?.message || String(e));
        this.loading = false;
        return;
      }
      this.loading = false;
      this.look();
      if (this.pane === 'record') this.renderRecord();
      // The rest arrives as it is read; each paints what it holds.
      this.loadSessions();
      this.loadPrs();
      this.loadCalls();
      this.loadRelated();
      this.loadBacklinks();
    },
    async loadPrograms() {
      const authed = hasToken();
      const cacheKey = `${REGISTRY}@main:${authed ? '1' : '0'}`;
      let pending = SHARED_PROGRAMS.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const readCfg = async (repo, r) => {
            try { return JSON.parse((await this.gh(repo, r).get('.web-tools.json')).text)?.programs || []; } catch { return []; }
          };
          const privProgs = authed ? await readCfg(REGISTRY, 'main') : [];
          const seen = new Map();
          for (const [repo, r, list] of [[REGISTRY, 'main', privProgs]]) {
            for (const p of list) {
              if (p?.name && !seen.has(p.name)) seen.set(p.name, { name: p.name, label: p.label || p.name, session: keyOf(p.session), icon: p.icon || '', repo, ref: r });
            }
          }
          return [...seen.values()];
        })().catch(() => []);
        SHARED_PROGRAMS.set(cacheKey, pending);
      }
      try { this.programs = await pending; } catch { this.programs = []; }
    },
    meta() {
      void this.metaRev;
      return BRIEF_STORE.get(rawSelf(this)) || EMPTY_META;
    },
    async loadSessions() {
      if (!hasToken()) return;
      const cacheKey = `${REGISTRY}:sessions:1`;
      let pending = SHARED_SESSIONS.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          let index = {}, topics = {}, addressed = {};
          try {
            const rows = JSON.parse((await this.gh(REGISTRY, 'main').get('state/sessions.json')).text)?.rows || [];
            for (const r of rows) {
              const full = keyOf(r.agent);
              const v = { short: r.id || '', full, day: r.day || '', started: r.started || '', ended: r.ended || '', ask: r.ask || '' };
              if (full) index[full] = v;
              if (r.id) index[r.id] = v;
            }
          } catch { /* sessions stay named by id */ }
          try {
            const S = window.RepoSessionsCache;
            const t = await this.gh(REGISTRY, S?.TOPICS_REF || 'background').get(S?.TOPICS_PATH || 'state/session-topics.json');
            const all = JSON.parse(t.text)?.sessions || {};
            topics = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v?.title || '']));
            addressed = window.InquiryRecords?.addressed ? window.InquiryRecords.addressed(all) : {};
          } catch { /* no topic titles */ }
          return { index, topics, addressed };
        })();
        SHARED_SESSIONS.set(cacheKey, pending);
      }
      try {
        const res = await pending;
        const st = storeOf(this);
        st.index = res.index;
        st.topics = res.topics;
        st.addressed = res.addressed;
        st.memo = {};
        this.metaRev++;
      } catch { SHARED_SESSIONS.delete(cacheKey); }
    },
    async loadPrs() {
      if (!this.rec.prs.length) return;
      const patch = {};
      await Promise.all(this.rec.prs.map(async (p) => {
        const key = p.repo + '#' + p.n;
        if (SHARED_PRS.has(key)) { const cached = SHARED_PRS.get(key); if (cached) patch[key] = cached; return; }
        try {
          const g = new window.GH({ token: token(), repo: p.repo, ref: 'main' });
          const r = await g.req('pulls/' + p.n);
          const j = r && typeof r.json === 'function' ? await r.json() : r;
          if (!j || !j.number) return;
          const state = j.merged_at ? 'merged' : j.state === 'closed' ? 'closed' : j.draft ? 'draft' : 'open';
          const entry = { state, title: j.title || '', at: { opened: j.created_at || '', merged: j.merged_at || '', closed: j.closed_at || '' } };
          SHARED_PRS.set(key, entry);
          patch[key] = entry;
        } catch { /* the chip stays without a live state */ }
      }));
      if (Object.keys(patch).length) this.prs = { ...this.prs, ...patch };
    },
    async loadCalls() {
      if (!hasToken() || !this.rec.calls.length) return;
      const g = this.gh(REGISTRY, 'main');
      const patch = {};
      const missing = [];
      for (const id of this.rec.calls) {
        const shared = this.opts.shared?.callOf?.(id);
        if (shared) {
          patch[id] = { id, kind: shared.kind || '', open: !!shared.open, label: shared.name || shared.question || id,
            answer: shared.closed?.answer || (shared.answers?.length ? 'answered' : ''), qs: this.callQs(shared) };
        } else missing.push(id);
      }
      await Promise.all(missing.map(async (id) => {
        try {
          // A closed call has moved to user-calls/closed/: a 404 looks there.
          const p = 'user-calls/' + id + '.json';
          const text = await g.get(p).catch((e) => {
            if (e?.status !== 404) throw e;
            return g.get(p.replace(/^user-calls\//, 'user-calls/closed/'));
          }).then((x) => x.text);
          const c = JSON.parse(text);
          let answered = false;
          if (c?.status === 'open') {
            try { answered = !!(await g.get('user-calls/' + id + '.answers.jsonl')).text.trim(); } catch { /* none yet */ }
          }
          patch[id] = { id, kind: c.kind || '', open: c.status !== 'closed' && !answered,
            label: c.name || c.question || id,
            answer: c.closed?.answer || (answered ? 'answered' : ''), qs: this.callQs(c) };
        } catch { /* a call not in the store is not shown */ }
      }));
      if (Object.keys(patch).length) this.calls = { ...this.calls, ...patch };
    },
    // The questions of this record a call names in `inquiry_record`, written
    // '<id>#1,4' (docs/envelopes/user-call.md).
    callQs(c) {
      const m = /^(?:[^#]*\/)?([\w-]+)#([\d,\s]+)$/.exec(String(c?.inquiry_record || ''));
      return m && m[1] === this.rec.id ? (m[2].match(/\d+/g) || []).map(Number) : [];
    },
    async loadRelated() {
      const ids = this.rec.related.map((r) => r.id).filter(Boolean);
      if (!ids.length || (!hasToken() && this.repo === REGISTRY)) return;
      const R = window.InquiryRecords;
      const patch = {};
      const missing = [];
      for (const id of ids) {
        const ck = REGISTRY + ':' + id;
        if (SHARED_RELATED.has(ck)) { patch[id] = SHARED_RELATED.get(ck); continue; }
        const text = this.opts.shared?.textOf?.(id);
        if (typeof text === 'string') {
          const k = R.front(text) || {};
          const entry = { title: k.title || id, status: k.status || '' };
          SHARED_RELATED.set(ck, entry);
          patch[id] = entry;
        } else missing.push(id);
      }
      await Promise.all(missing.map(async (id) => {
        try {
          const k = R.front((await R.get(this.gh(REGISTRY, 'main'), id)).text) || {};
          const entry = { title: k.title || id, status: k.status || '' };
          SHARED_RELATED.set(REGISTRY + ':' + id, entry);
          patch[id] = entry;
        } catch { /* named by its link text */ }
      }));
      if (Object.keys(patch).length) this.related = { ...this.related, ...patch };
    },
    // The connected web's index is derived and private: read whole, once,
    // and keep this record's entries. A missing index leaves the section out.
    async loadBacklinks() {
      if (!hasToken() || !this.rec?.id) return;
      const cacheKey = `${REGISTRY}:backlinks:1`;
      let pending = SHARED_BACKLINKS.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const j = JSON.parse((await this.gh(REGISTRY, 'main').get(BACKLINKS)).text);
          return {
            at: 'Built from ' + Object.entries(j.refs || {}).map(([r, c]) => r + '@' + c).join(', '),
            targets: j.targets || {},
          };
        })();
        SHARED_BACKLINKS.set(cacheKey, pending);
      }
      try {
        const data = await pending;
        this.backlinksAt = data.at;
        this.backlinks = data.targets[this.rec.id] || [];
      } catch {
        SHARED_BACKLINKS.delete(cacheKey);
        this.backlinks = [];
      }
    },
    backlinkTiers() {
      const all = this.backlinks || [];
      return [
        { t: 1, label: 'Tier 1 · a stated reason or a typed relation', items: all.filter((b) => b.t === 1) },
        { t: 2, label: 'Tier 2 · hand-written links', items: all.filter((b) => b.t === 2) },
      ].filter((g) => g.items.length);
    },
    sourceIcon(k) { return SOURCE_ICON[k] || (String(k).startsWith('file:') ? 'ph-file' : 'ph-link'); },
    sourceName(s) { return String(s).replace(/^[\w.-]+:/, ''); },
    fieldName(f) { return String(f).replace(/^(inquiry|user-call|note|find) /, '').replace(/^## /, ''); },
    async renderRecord() {
      // A host with its own reader (the Inquiries view's viewer, with its
      // per-heading pencil and copy) renders the record itself, once.
      if (this.opts.reader) {
        if (this.readerOn || !this.text) return;
        this.readerOn = true;
        this.$nextTick(() => {
          const box = this.$root.querySelector('[data-part=record-reader]');
          if (box) this.opts.reader(box, this.text);
        });
        return;
      }
      if (this.recordHtml || !this.text) return;
      this.recordHtml = this.md(this.text.replace(/^---\n[\s\S]*?\n---\n/, ''));
    },

    async copy() {
      if (!this.text) return;
      try {
        if (window.io?.copy) await window.io.copy(this.text);
        else await navigator.clipboard.writeText(this.text);
        this.copied = true;
        setTimeout(() => { this.copied = false; }, 1500);
      } catch { /* the clipboard refused; the icon stays as it was */ }
    },

    // ── Deriving ──────────────────────────────────────────────────────────
    status() { return STATUS[this.rec?.status] || { icon: 'ph-circle', cls: 'text-base-content/50', label: this.rec?.status || 'No status' }; },
    programLabel(name) { return this.programs.find((p) => p.name === name)?.label || name; },
    blobBase() { return window.RepoAddress.github.blob(this.repo, this.ref, this.file.replace(/[^/]*$/, '')).replace(/\/?$/, '/'); },
    githubUrl() { return window.RepoAddress.github.blob(this.repo, this.ref, this.file); },
    prUrl(p) { return window.RepoAddress.github.pull(p.repo, p.n); },
    inl(s) { return md(s, { page: PAGE, blob: this.blobBase() }); },
    // Block Markdown: tables, lists, paragraphs and code.
    md(s) { return window.InquiryRecords.markdown(s, { page: PAGE, blob: this.blobBase() }); },
    // A log entry, decision or landing note: a line, or Markdown where it has blocks.
    rich(s) { return /\n/.test(s || '') ? this.md(s) : this.inl(s); },
    age() {
      const a = Date.parse(this.rec.front.opened), b = this.rec.front.closed ? Date.parse(this.rec.front.closed) : Date.now();
      if (!a) return '';
      const d = Math.floor((b - a) / DAY);
      return d < 1 ? '<1d' : d + 'd';
    },
    nextWhen() {
      const n = this.rec.next;
      if (!n) return '';
      return 'logged ' + shortDate(n.date) + (n.time ? ' ' + n.time + 'Z' : '') + (n.last && n.last !== n.date ? ', unchanged ' + shortDate(n.last) : '');
    },
    lastWords() { const l = this.rec.log.at(-1); return l ? l.text + (l.next ? ' ' + l.next : '') : ''; },
    // The owner's steps are amber (they wait on a person, rule 9); a session's are blue.
    nextTone() {
      const first = this.holders()[0];
      return first?.kind === 'owner' ? { box: 'border-amber-400 bg-amber-50', icon: 'text-amber-500' }
        : { box: 'border-primary bg-base-200/70', icon: 'text-primary' };
    },
    // A decision's text less the date and time it opens on, which the
    // timeline and the question card already place.
    undated(t) { return String(t || '').replace(/^\d{4}-\d{2}-\d{2}(?:[ ,]+\d{1,2}:\d{2}Z)?[,:.]?\s*/, ''); },
    landingNote(l) { return l.text.replace(/^\[[^\]]*\]\([^)]*\)\s*(?:from `[^`]*`)?\s*,?\s*(?:questions? [\d, and]+)?\s*:?\s*/, ''); },

    // ── Sessions: who a name, a link or a role points to ───────────────────
    // A chip: { key, label, href, claude, kind, standing, mono }. `key` is the
    // full session id where it is known, so every place one session appears
    // marks together (rule 16).
    sessionChip(ref, fallback = '') {
      const { index, topics } = this.meta();
      const full = /^session_/.test(ref) ? ref : index[ref]?.full || '';
      const row = index[ref] || (full && index[full]) || null;
      const short = row?.short || (/^[0-9a-f]{8}$/.test(ref) ? ref : '');
      const prog = full && this.programs.find((p) => p.session === full);
      const topic = short ? topics[short] : '';
      const label = prog ? prog.label + ' standing' : (topic ? (topic.length > 34 ? topic.slice(0, 33).replace(/\s+\S*$/, '') + '…' : topic) : fallback || short || ref.replace(/^session_/, '').slice(0, 8));
      return { key: full || short || ref, label, full: prog ? prog.label + ' standing session' : topic || label,
               href: short ? SESSION_PAGE + encodeURIComponent(short) : full ? 'https://claude.ai/code/' + full : '',
               claude: full ? 'https://claude.ai/code/' + full : '', kind: 'session', standing: !!prog || / standing$/.test(fallback), mono: !prog && !topic && !fallback };
    },
    // A standing session the hub declares no program for (Search, Domain) is
    // still known by the session a position of the record links for it.
    learned() {
      const rec = this.rec;
      const memo = storeOf(this).memo;
      if (memo.learned && memo.learnedRec === rec) return memo.learned;
      const out = {};
      for (const p of rec?.positions || []) {
        const m = /^([A-Z][A-Za-z]+) standing session/.exec(p.who);
        if (m && p.by.length && !out[m[1].toLowerCase()]) out[m[1].toLowerCase()] = p.by[0];
      }
      memo.learnedRec = rec; memo.learned = out;
      return out;
    },
    programChip(label) {
      const p = this.programs.find((x) => x.label.toLowerCase() === String(label).toLowerCase() || x.name === String(label).toLowerCase());
      const known = !p?.session && this.learned()[String(label).toLowerCase()];
      if (known) return { ...this.sessionChip(known, label + ' standing'), standing: true, mono: false };
      if (p?.session) return { ...this.sessionChip(p.session), label: p.label + ' standing', full: p.label + ' standing session', standing: true, mono: false };
      return { key: 'program:' + String(label).toLowerCase(), label: label + ' standing', full: label + ' standing session', href: '', kind: 'session', standing: true };
    },
    programOf(v) {
      const k = String(v || '').toLowerCase();
      return this.programs.find((p) => p.name === k || p.label.toLowerCase() === k) || null;
    },
    // A program's mark: the host's (the Inquiries view draws it from the
    // Program view's rows), else the icon .web-tools.json names, read from
    // the repository that declares the program (window.Programs.iconSrc, a
    // data URL once read) or, for the hub's, served from the site; a glyph
    // until then, or where neither can reach it.
    markHtml(v, tip) {
      const p = this.programOf(v);
      const host = this.opts.mark?.(p?.name || v, tip);
      if (host) return host;
      const svg = p?.icon && /\.svg$/.test(p.icon);
      const src = !svg ? '' : window.Programs?.iconSrc ? window.Programs.iconSrc({ repo: p.repo || HUB, ref: p.ref || 'main', iconFile: p.icon })
        : (p.repo || HUB) === HUB ? SITE + p.icon : '';
      const glyph = src ? `<img src="${esc(src)}" alt="" class="block size-5">`
        : `<i class="ph ${esc(svg ? 'ph-folders' : p?.icon || 'ph-folders')} text-lg text-base-content/60"></i>`;
      return `<span class="relative inline-flex size-5 flex-none items-center justify-center" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}">${glyph}</span>`;
    },
    // A position's author: its linked session, else the program it names,
    // else its words.
    whoChip(p) {
      if (p.by.length) return this.sessionChip(p.by[0], p.who.replace(/ session$/, ''));
      const m = /^([A-Z][A-Za-z]+) standing session/.exec(p.who);
      if (m) return this.programChip(m[1]);
      return { key: 'who:' + p.who, label: p.who, full: p.who, href: '', kind: 'other' };
    },
    holders() {
      const n = this.rec?.next;
      if (!n) return [];
      return n.actors.map((a) => {
        if (a.kind === 'owner') return { key: 'owner', label: 'Owner', full: 'The owner', kind: 'owner', href: '' };
        if (a.kind === 'program') return this.programChip(a.label);
        if (a.kind === 'session') return this.sessionChip(a.key);
        if (a.kind === 'other') return null;   // names no one this page can resolve; the text says it
        return { key: 'worker', label: a.label, full: a.label, kind: 'worker', href: '' };
      }).filter(Boolean);
    },
    chipHtml(c, size = 'sm') {
      if (!c) return '';
      const icon = c.kind === 'owner' ? 'ph-user' : c.kind === 'worker' ? 'ph-hammer' : c.standing ? 'ph-armchair' : c.kind === 'other' ? 'ph-chat-circle' : 'ph-terminal-window';
      const tone = c.kind === 'owner' ? 'border-amber-300 bg-amber-100 text-amber-900'
        : c.kind === 'worker' || c.kind === 'other' ? 'border-base-300 bg-base-200/60 text-base-content/80'
        : 'border-sky-200 bg-sky-50 text-sky-900';
      const big = size === 'md' ? 'px-2.5 py-0.5 text-base font-medium' : 'px-2 py-px text-sm';
      const cls = `inline-flex max-w-full items-center gap-1 rounded-full border align-middle ${tone} ${big}`;
      const inner = `<i class="ph ${icon} flex-none"></i><span class="truncate${c.mono ? ' font-mono' : ''}">${esc(c.label)}</span>`;
      const attrs = `data-who="${esc(c.key)}" data-title-tip="${esc(c.full || c.label)}"`;
      return c.href
        ? `<a href="${esc(c.href)}" target="_blank" rel="noopener" class="${cls} cursor-pointer hover:opacity-80" ${attrs}>${inner}</a>`
        : `<span class="${cls}" ${attrs}>${inner}</span>`;
    },
    hotCls(c) { return c && this.hot && c.key === this.hot ? 'bg-primary/10 rounded' : ''; },

    // The program's standing session first, as the record's keeper; then the
    // sessions Gemini found addressing it and those the record names, by
    // first mention.
    people() {
      const rec = this.rec, progs = this.programs;
      const { addressed } = this.meta();
      if (!rec) return [];
      const memo = storeOf(this).memo;
      if (memo.people && memo.peopleRec === rec && memo.peopleRev === this.metaRev && memo.peopleProgs === progs) return memo.people;
      const by = new Map();
      const add = (chip, role, date) => {
        if (!chip || chip.kind !== 'session') return;
        const p = by.get(chip.key) || { ...chip, roles: [], first: '', last: '', keeper: false, n: 0 };
        if (role && !p.roles.includes(role)) p.roles.push(role);
        if (role === 'keeper') p.keeper = true;
        if (date) { if (!p.first || date < p.first) p.first = date; if (!p.last || date > p.last) p.last = date; }
        p.n++;
        by.set(chip.key, p);
      };
      if (rec.front.program) add(this.programChip(this.programLabel(rec.front.program)), 'keeper', rec.front.opened);
      for (const a of addressed[rec.id] || []) {
        add(this.sessionChip(a.short), a.how === 'named' ? 'named it' : 'addressed', a.first.slice(0, 10));
        if (a.last) add(this.sessionChip(a.short), '', a.last.slice(0, 10));
      }
      for (const p of rec.positions) add(this.whoChip(p), 'position', p.date);
      for (const d of rec.decisions) for (const s of d.sessions) add(this.sessionChip(s), 'decision', d.date);
      for (const l of rec.log) {
        for (const s of l.sessions) add(this.sessionChip(s), 'log', l.date);
        for (const a of l.actors) {
          if (a.kind === 'program') add(this.programChip(a.label), 'next', l.date);
        }
      }
      for (const s of rec.sessions) if (![...by.values()].some((p) => p.key === this.sessionChip(s).key)) add(this.sessionChip(s), 'linked', '');
      const list = [...by.values()].sort((a, b) => b.keeper - a.keeper || (a.first || '9').localeCompare(b.first || '9') || b.n - a.n);
      memo.people = list; memo.peopleRec = rec; memo.peopleRev = this.metaRev; memo.peopleProgs = progs;
      return list;
    },
    // Where a session's first and last mention sit in the record's life.
    spanStyle(p) {
      const a = Date.parse(this.rec.front.opened), z = Math.max(Date.parse(this.rec.front.closed || '') || 0, Date.parse(this.rec.log.at(-1)?.date || '') || 0, a + DAY);
      const f = Date.parse(p.first || this.rec.front.opened), l = Date.parse(p.last || p.first || this.rec.front.opened);
      if (!a || !f) return 'left:0;width:100%;opacity:.25';
      const x = (v) => Math.max(0, Math.min(1, (v - a) / (z + DAY - a)));
      return `left:${(x(f) * 100).toFixed(1)}%;width:${Math.max(4, (x(l + DAY) - x(f)) * 100).toFixed(1)}%`;
    },

    // ── Questions ─────────────────────────────────────────────────────────
    merged(p) { const s = this.prs[p.repo + '#' + p.n]?.state; return s ? s === 'merged' : undefined; },
    qstate(n) { const Q = QSTATE(); return Q[window.InquiryRecords.questionState(this.rec, n, (p) => this.merged(p))] || Q.open; },
    answersFor(n) {
      const rec = this.rec, progs = this.programs;
      void this.metaRev;
      if (!rec) return [];
      const memo = storeOf(this).memo;
      if (!memo.answersByQ || memo.ansRec !== rec || memo.ansRev !== this.metaRev || memo.ansProgs !== progs) {
        memo.answersByQ = new Map();
        memo.ansRec = rec; memo.ansRev = this.metaRev; memo.ansProgs = progs;
      }
      if (memo.answersByQ.has(n)) return memo.answersByQ.get(n);
      const keys = rec.questions.find((x) => x.n === n)?.options.map((o) => o.key) || [];
      // An answer to several questions is drawn once, under the first of them
      // (`under` is null there); the others name it and link to it.
      const known = rec.questions.map((q) => q.n);
      const out = rec.positions.flatMap((p, i) => p.parts.filter((a) => a.qs.includes(n)).map((a) => {
        const qs = a.qs.filter((x) => known.includes(x)).sort((x, y) => x - y);
        return { i, chip: this.whoChip(p), date: p.date, time: p.time, note: p.note, qs, text: a.text, under: qs[0] === n ? null : qs[0],
          // A part on several questions can recommend a letter for each, and
          // does not say which: only a part on this question alone is read.
          picks: qs.length === 1 && keys.length ? window.InquiryRecords.picks(a.text, keys) : [] };
      })).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.i - a.i);
      memo.answersByQ.set(n, out);
      return out;
    },
    drawn(n) { return this.answersFor(n).filter((a) => a.under === null); },
    // The open question's answers stand beside it: there is room, and one to show.
    columns() { const qu = this.at().qu; return this.roomy && !!qu && this.drawn(qu.n).length > 0; },
    // Positions that answer no one question: a review, a plan, a finding.
    unplaced() {
      const known = (this.rec?.questions || []).map((q) => q.n);
      return this.allPositions().filter((p) => p.body && !p.parts.some((a) => a.qs.some((n) => known.includes(n))));
    },
    // The record as a table: { authors: [{ chip, first, last }], rows: [{ qu,
    // cells: { author key: [answers, newest first] }, verdict }] }, the
    // authors by first answer. `verdict` compares what those who name an
    // option of a question name now: 'same', 'differ', '' where fewer than two do.
    table() {
      const rec = this.rec, progs = this.programs, rev = this.metaRev;
      if (!rec) return { authors: [], rows: [] };
      const memo = storeOf(this).memo;
      if (memo.table && memo.tabRec === rec && memo.tabRev === rev && memo.tabProgs === progs) return memo.table;
      const by = new Map();
      const rows = rec.questions.map((qu) => {
        const cells = {};
        for (const a of this.answersFor(qu.n)) {
          (cells[a.chip.key] ||= []).push(a);
          const w = by.get(a.chip.key) || { chip: a.chip, first: a.date, last: a.date };
          if (a.date < w.first) w.first = a.date;
          if (a.date > w.last) w.last = a.date;
          by.set(a.chip.key, w);
        }
        const votes = {};
        for (const [k, as] of Object.entries(qu.options.length ? this.ballot(qu).by : {})) for (const a of as) votes[a.chip.key] = (votes[a.chip.key] || '') + k;
        const v = Object.values(votes);
        return { qu, cells, verdict: v.length < 2 ? '' : new Set(v).size === 1 ? 'same' : 'differ' };
      });
      memo.table = { authors: [...by.values()].sort((a, b) => a.first.localeCompare(b.first)), rows };
      memo.tabRec = rec; memo.tabRev = rev; memo.tabProgs = progs;
      return memo.table;
    },
    // A cell: the options its newest answer names, or a speech glyph, then the
    // answer's first words, less the letter its mark shows.
    cellHtml(as) {
      const a = as[0], n = as.length;
      const mark = a.picks.length ? a.picks.map((k) => `<span class="flex size-6 flex-none items-center justify-center rounded bg-sky-600 font-mono text-sm font-semibold text-white">${esc(k)}</span>`).join('')
        : `<i class="ph ${a.under !== null ? 'ph-arrow-bend-left-up' : 'ph-chat-centered-text'} w-6 flex-none text-center text-lg leading-6 text-base-content/50"></i>`;
      const line = window.InquiryRecords.plain(a.text.split('\n').find((l) => l.trim()) || '').replace(/^(?:[-*]|\d+\.|#+|\|)\s+/, '').replace(/\*+/g, '').replace(a.picks.length ? /^\([A-J]\)[\s:,.;]*/ : /^$/, '').trim();
      return mark + `<span class="line-clamp-2 min-w-0 flex-1${a.under !== null ? ' text-base-content/60' : ''}">${esc(a.under !== null ? 'under question ' + a.under : line.slice(0, 220))}</span>`
        + (n > 1 ? `<span class="flex-none font-mono text-xs leading-6 text-base-content/60" aria-label="${n} answers">×${n}</span>` : '');
    },
    // What each session recommends on a lettered question: { by: { A: [a] },
    // none: [a] }, each session once, from its newest answer to this question
    // alone. `none` holds those whose answer names no one option.
    ballot(qu) {
      const by = Object.fromEntries(qu.options.map((o) => [o.key, []])), none = [], done = new Set();
      for (const a of this.answersFor(qu.n)) {
        if (a.qs.length > 1 || done.has(a.chip.key)) continue;
        done.add(a.chip.key);
        if (!a.picks.length) none.push(a);
        for (const k of a.picks) by[k].push(a);
      }
      return { by, none };
    },
    opening(text) {
      const t = window.InquiryRecords.plain(text).replace(/\*/g, '').split('\n')[0];
      const s = (/^.*?[.:;](?=\s|$)/.exec(t) || [t])[0].replace(/[:;.]$/, '');
      return s.length > 110 ? s.slice(0, 109).replace(/\s+\S*$/, '') + '…' : s;
    },
    // ── What waits on the owner ───────────────────────────────────────────
    ownerNext() { return !['closed', 'dropped'].includes(this.rec.status) && this.rec.next?.actors[0]?.kind === 'owner'; },
    openCalls() { return this.callList().filter((c) => c.open); },
    // The calls that ask about a question: those naming it, by the call's own
    // `inquiry_record` or by the Decision that lists it; with none, those that
    // name no question of the record at all.
    callsFor(n) {
      const open = this.openCalls();
      const on = (c) => (c.qs.length ? c.qs : this.rec.decisions.filter((d) => d.calls.length === 1 && d.calls[0] === c.id).flatMap((d) => d.qs));
      const own = open.filter((c) => on(c).includes(n));
      return own.length ? own : open.filter((c) => !on(c).length);
    },
    // A question waits on the owner where an open call names it, where a Next
    // the owner holds names it, or where its route is the owner's and nothing
    // has decided it. A record that says none of these marks no question.
    waits(qu) {
      if (['closed', 'dropped'].includes(this.rec.status)) return false;
      if (this.openCalls().some((c) => c.qs.includes(qu.n))) return true;
      if (this.ownerNext() && window.InquiryRecords.questionRefs(this.rec.next.next).includes(qu.n)) return true;
      const st = window.InquiryRecords.questionState(this.rec, qu.n, (p) => this.merged(p));
      return qu.route?.kind === 'owner' && !['decided', 'landed'].includes(st);
    },
    groups() {
      const qs = this.rec.questions, mine = qs.filter((x) => this.waits(x)), rest = qs.filter((x) => !mine.includes(x));
      return mine.length ? [{ key: 'owner', label: 'Waiting on the owner', items: mine }, ...(rest.length ? [{ key: 'rest', label: 'Other questions', items: rest }] : [])]
        : [{ key: 'all', label: '', items: rest }];
    },
    keeper() { return this.rec.front.program ? this.programChip(this.programLabel(this.rec.front.program)) : null; },

    // ── What moved ────────────────────────────────────────────────────────
    // The last visit is read before this one is written, and this one is
    // written once the record has been on screen for three seconds, since a
    // strip draws the cards beside the one the reader is on.
    look() {
      const read = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '{}') || {}; } catch { return {}; } };
      const was = read()[this.rec.id], now = Date.now();
      const same = was && now - Date.parse(was.at) < VISIT;
      this.seen = (same ? was.prev : was?.at) || '';
      this._look = setTimeout(() => {
        const r = this.$root?.getBoundingClientRect();
        if (!r?.width || r.right <= 0 || r.left >= innerWidth) return;
        try { localStorage.setItem(SEEN, JSON.stringify({ ...read(), [this.rec.id]: { at: new Date(now).toISOString(), prev: this.seen } })); } catch { /* storage refused: every visit is a first */ }
      }, 3000);
    },
    // An entry the record dates but does not time counts as new on the day of
    // the last visit: the record cannot say which side of it the entry falls.
    isNew(e) {
      if (!this.seen || !e.date || e.kind === 'day') return false;
      const day = this.seen.slice(0, 10);
      return e.date > day || (e.date === day && (!e.time || e.time.padStart(5, '0') > this.seen.slice(11, 16)));
    },
    newOn(n) { return this.answersFor(n).some((a) => this.isNew(a)) || this.rec.decisions.some((d) => d.qs.includes(n) && this.isNew(d)); },
    // { label, items: [{ icon, cls, n, word }] }: since the last visit, or on
    // the record's latest day where this browser has not opened it before.
    moved() {
      const ev = this.events().filter((e) => MOVED[e.kind]);
      const day = ev[0]?.date || '';
      const hit = ev.filter((e) => (this.seen ? this.isNew(e) : e.date === day));
      const items = Object.entries(MOVED).map(([k, [one, many]]) => {
        const n = hit.filter((e) => e.kind === k).length;
        return { key: k, n, word: n === 1 ? one : many, ...EVENT[k] };
      }).filter((x) => x.n);
      return { label: this.seen ? 'Since ' + shortDate(this.seen) : 'Last moved ' + shortDate(day), items };
    },
    prsFor(n) {
      const seen = new Set();
      return this.rec.landing.filter((l) => l.qs.includes(n)).flatMap((l) => l.prs)
        .filter((p) => !seen.has(p.repo + p.n) && seen.add(p.repo + p.n));
    },
    prHtml(p) {
      const live = this.prs[p.repo + '#' + p.n], st = PR[live?.state || 'unknown'];
      const name = p.repo.split('/')[1] + '#' + p.n;
      const tip = (live?.title ? live.title + ', ' : '') + (st.label || 'state not read');
      const leaf = SITE + 'pages/branch.html#gh=' + p.repo + '&pr=' + p.n;
      return `<span class="inline-flex items-center gap-1 rounded-full border border-base-300 px-2 py-px text-sm" data-pr="${esc(p.repo + '#' + p.n)}">`
        + `<a href="${esc(this.prUrl(p))}" target="_blank" rel="noopener" class="inline-flex cursor-pointer items-center gap-1 hover:text-primary" data-title-tip="${esc(tip)}">`
        + `<i class="ph ${st.icon} ${st.cls}"></i><span class="font-mono">${esc(name)}</span>${st.label ? `<span class="text-xs ${st.cls}">${st.label}</span>` : ''}</a>`
        + `<a href="${esc(leaf)}" target="_blank" rel="noopener" class="cursor-pointer text-base-content/50 hover:text-primary" data-title-tip="The branch page" aria-label="The branch page"><i class="ph ph-leaf"></i></a></span>`;
    },
    callList() { return this.rec.calls.map((id) => this.calls[id]).filter(Boolean).sort((a, b) => b.open - a.open); },
    relStatus(id) { return STATUS[this.related[id]?.status] || { icon: 'ph-seal-question', cls: 'text-base-content/40' }; },

    // ── The timeline ──────────────────────────────────────────────────────
    events() {
      const rec = this.rec, progs = this.programs, prs = this.prs;
      const { index } = this.meta();
      if (!rec) return [];
      const memo = storeOf(this).memo;
      if (memo.events && memo.evRec === rec && memo.evRev === this.metaRev && memo.evProgs === progs && memo.evPrs === prs) return memo.events;
      const out = [];
      if (rec.front.opened) out.push({ date: rec.front.opened, time: '', kind: 'opened', html: 'Opened', dim: true, ord: 0 });
      // The Next the band above shows is not repeated on its own entry.
      const live = !['closed', 'dropped'].includes(rec.status) ? rec.next?.at : -1;
      rec.log.forEach((l, i) => out.push({ date: l.date, time: l.time, kind: 'log', html: this.rich(l.text), next: l.same || i === live ? '' : l.next, ord: 3 + i / 1000 }));
      for (const p of rec.positions) {
        const qs = p.qs.length ? this.qsText(p.qs) : '';
        out.push({ date: p.date, time: p.time, kind: 'position', chip: this.whoChip(p), html: 'took a position' + (qs ? ' on ' + qs : ''), ord: 2 });
      }
      // Each taking-part session's start, with the ask that opened it, from
      // the sessions index: the turns the record's own log does not carry. A
      // session that started before the record opened (a standing session)
      // has no start inside the inquiry's life and adds nothing.
      for (const p of this.people()) {
        const row = index[p.key];
        const at = String(row?.started || '');
        if (!row || !at || at.slice(0, 10) < rec.front.opened) continue;
        const ask = this.askOf(row.ask);
        out.push({ date: at.slice(0, 10), time: at.slice(11, 16), kind: 'session', chip: p, dim: true,
                   html: 'started' + (ask ? ': <span class="text-base-content/70">' + esc(ask.length > 140 ? ask.slice(0, 139).replace(/\s+\S*$/, '') + '…' : ask) + '</span>' : ''), ord: 0.5 });
      }
      for (const d of rec.decisions) out.push({ date: d.date, time: d.time, kind: 'decision', html: this.rich(this.undated(d.text)), ord: 2.5 });
      for (const p of rec.prs) {
        const livePr = prs[p.repo + '#' + p.n];
        if (!livePr) continue;
        const name = `<a class="font-mono" href="${esc(this.prUrl(p))}" target="_blank" rel="noopener">${esc(p.repo.split('/')[1] + '#' + p.n)}</a>`;
        const title = livePr.title ? ' <span class="text-base-content/60">' + esc(livePr.title) + '</span>' : '';
        const day = (iso) => String(iso).slice(0, 10), hm = (iso) => String(iso).slice(11, 16);
        if (livePr.at.opened) out.push({ date: day(livePr.at.opened), time: hm(livePr.at.opened), kind: 'pr', html: name + ' opened' + title, ord: 1 });
        if (livePr.at.merged) out.push({ date: day(livePr.at.merged), time: hm(livePr.at.merged), kind: 'merged', html: name + ' merged', ord: 1 });
        else if (livePr.at.closed) out.push({ date: day(livePr.at.closed), time: hm(livePr.at.closed), kind: 'prclosed', html: name + ' closed unmerged', ord: 1 });
      }
      if (rec.front.closed && ['closed', 'dropped'].includes(rec.status)) out.push({ date: rec.front.closed, time: '', kind: 'closed', html: STATUS[rec.status].label, ord: 9 });
      const sorted = out.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || b.ord - a.ord);
      memo.events = sorted; memo.evRec = rec; memo.evRev = this.metaRev; memo.evProgs = progs; memo.evPrs = prs;
      return sorted;
    },
    // A session's opening ask, less a brief's preamble ("You are a worker
    // session started by…"): its Goal line where the ask carries one, else
    // the sentences after the ones that tell the session who it is.
    askOf(ask) {
      const t = String(ask || '').replace(/\s+/g, ' ').trim();
      const goal = /\bGoal:\s*(.+)$/.exec(t);
      if (goal) return goal[1];
      const parts = t.split(/(?<=[.!?])\s+/);
      const n = parts.length;
      while (parts.length && /^(?:You are|You do|You report|Your |This session|Ground rules)/i.test(parts[0])) parts.shift();
      // The index keeps 240 characters of an ask, so what follows a long
      // preamble is often a cut fragment; then the start stands alone.
      const rest = parts.join(' ');
      return parts.length < n && rest.length < 60 ? '' : rest;
    },
    eventDays() {
      const ev = this.events();
      const memo = storeOf(this).memo;
      if (memo.eventDays && memo.edEv === ev) return memo.eventDays;
      const days = [];
      for (const e of ev) {
        if (days.at(-1)?.date !== e.date) {
          const d = new Date(e.date + 'T12:00:00Z');
          days.push({ date: e.date, label: isNaN(d) ? e.date : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }), events: [] });
        }
        days.at(-1).events.push(e);
      }
      // An entry the record dates but does not time sits under "during the
      // day", after the day's timed events, in the log's own order: placing
      // it among them would claim an hour the record never gave.
      for (const d of days) {
        const timed = d.events.filter((e) => e.time), loose = d.events.filter((e) => !e.time);
        if (timed.length && loose.length) d.events = [...timed, { kind: 'day', date: d.date }, ...loose];
      }
      memo.eventDays = days; memo.edEv = ev;
      return days;
    },

    // ── The reader's moves ────────────────────────────────────────────────
    // `side` marks what the side column holds where there is room for one.
    tabs() {
      return [
        { key: 'questions', label: 'Questions', icon: 'ph-question', n: this.rec?.questions.length || '' },
        ...(this.wide && this.table().authors.length > 1 ? [{ key: 'compare', label: 'Compare', icon: 'ph-table', n: '' }] : []),
        { key: 'timeline', side: true, label: 'Timeline', icon: 'ph-clock-counter-clockwise', n: this.events().length || '' },
        { key: 'sessions', side: true, label: 'Sessions', icon: 'ph-users-three', n: this.people().length || '' },
        { key: 'record', side: true, label: 'Record', icon: 'ph-file-text', n: '' },
      ];
    },
    tabOn(k) { return this.pane === k || (k === 'questions' && this.full && this.pane !== 'compare'); },
    setPane(p) {
      this.pane = p;
      if (p === 'record') this.renderRecord();
      this.opts.onState?.({ pane: p === 'questions' ? '' : p });
    },
    plainTitle(qu) { return this.inl(qu.title || 'Question ' + qu.n); },
    // A row's facts: each option's letter, filled where a session recommends
    // it and with how many do, the positions taken, its state, and what is new.
    rowFacts(qu) {
      const b = qu.options.length ? this.ballot(qu).by : {}, n = this.answersFor(qu.n).length;
      const letters = qu.options.map((o) => {
        const k = b[o.key].length;
        return `<span class="inline-flex h-5 min-w-5 items-center justify-center gap-0.5 rounded border px-1 font-mono text-xs ${k ? 'border-sky-600 bg-sky-600 font-semibold text-white' : 'border-base-300 text-base-content/60'}" aria-label="${esc('Option ' + o.key + (k ? ', recommended by ' + k : ''))}">${o.key}${k > 1 ? '<span class="font-normal">×' + k + '</span>' : ''}</span>`;
      }).join('');
      return (letters ? `<span class="inline-flex gap-1">${letters}</span>` : '')
        + (n ? `<span class="inline-flex items-center gap-1" aria-label="${n} answers"><i class="ph ph-chat-centered-text"></i><span class="font-mono text-xs tabular-nums">${n}</span></span>` : '')
        + `<span>${esc(this.qstate(qu.n).label)}</span>`
        + (this.newOn(qu.n) ? '<span class="font-semibold text-primary">new</span>' : '');
    },
    movedHtml() {
      const m = this.moved();
      return `<span class="font-medium">${esc(m.label)}</span>` + (m.items.map((x) => `<span class="inline-flex items-center gap-1"><i class="ph ${x.icon} ${x.cls}"></i><span class="tabular-nums">${x.n}</span> ${esc(x.word)}</span>`).join('') || '<span class="text-base-content/60">nothing new</span>');
    },
    // The session that keeps the record, as a link to its conversation.
    talkHtml() {
      const k = this.keeper();
      return k?.claude ? `<a href="${esc(k.claude)}" target="_blank" rel="noopener" class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-field border border-base-300 bg-base-100 px-2.5 py-1 text-base text-base-content no-underline! hover:border-primary hover:text-primary"><i class="ph ph-armchair flex-none"></i><span class="truncate">${esc(k.label)}</span><i class="ph ph-arrow-square-out flex-none"></i></a>` : '';
    },
    // The list's rows, in the order they stand: the questions, then the
    // record's other parts that hold anything.
    parts() {
      const r = this.rec, calls = this.callList().length;
      return [
        { key: 'goal', label: 'Goal', icon: 'ph-target', n: '', on: r.goal || r.intro || r.standing },
        { key: 'positions', label: 'All positions', icon: 'ph-chat-centered-text', n: r.positions.length, on: r.positions.length },
        { key: 'whole', label: 'On the inquiry as a whole', icon: 'ph-chats', n: this.unplaced().length, on: this.unplaced().length },
        { key: 'decisions', label: 'Decisions', icon: 'ph-gavel', n: r.decisions.length + calls, on: r.decisions.length + calls },
        { key: 'landing', label: 'Landing', icon: 'ph-git-merge', n: r.landing.length, on: r.landing.length },
        { key: 'related', label: 'Related', icon: 'ph-seal-question', n: r.related.length, on: r.related.length },
        { key: 'backlinks', label: 'Linked from', icon: 'ph-link', n: this.backlinks?.length || 0, on: this.backlinks?.length },
      ].filter((p) => p.on);
    },
    // What is open: { key, qu }. A wide page always has a row open, the first
    // question that waits on the owner, else the first not yet decided.
    at() {
      if (this.part) return { key: this.part, qu: null };
      const qs = this.rec?.questions || [], hit = qs.find((x) => x.n === this.q);
      if (hit) return { key: 'q' + hit.n, qu: hit };
      if (!this.wide) return { key: '', qu: null };
      const settled = (x) => ['decided', 'landed'].includes(window.InquiryRecords.questionState(this.rec, x.n, (p) => this.merged(p)));
      const qu = qs.find((x) => this.waits(x)) || qs.find((x) => !settled(x)) || qs[0];
      return qu ? { key: 'q' + qu.n, qu } : { key: this.rec?.positions.length ? 'positions' : 'goal', qu: null };
    },
    rows() { return [...this.groups().flatMap((g) => g.items.map((x) => ({ key: 'q' + x.n, n: x.n }))), ...this.parts().map((p) => ({ key: p.key }))]; },
    place() { const r = this.rows(), i = r.findIndex((x) => x.key === this.at().key); return { i, n: r.length }; },
    step(d) { const r = this.rows(), to = r[this.place().i + d]; if (to) this.open(to); },
    // `n` is a question's number, which can be 0.
    // On a phone an open row fills the frame, so opening one is a step the
    // phone's Back undoes; the Inquiries view keeps its own history.
    open({ n = null, key = '' }) {
      const first = !this.wide && this.q === null && !this.part;
      if (first && !this.opts.inView && /^https?:$/.test(location.protocol)) history.pushState({ ...(history.state || {}), inquiryRow: true }, '', location.href);
      this.q = n; this.part = n !== null ? '' : key; this.pane = 'questions';
      this.opts.onState?.({ q: String(n ?? ''), pane: '' });
      this.$nextTick(() => {
        this.$root.querySelector('[data-part=detail-body]')?.scrollTo(0, 0);
        if (this.wide) this.$root.querySelector('[data-row="' + (n !== null ? 'q' + n : key) + '"]')?.scrollIntoView({ block: 'nearest' });
      });
    },
    shut() { this.q = null; this.part = ''; this.opts.onState?.({ q: '' }); },
    back() { if (history.state?.inquiryRow) history.back(); else this.shut(); },
    pick(n) { this.open({ n }); },
    whole(i) {
      this.open({ key: 'positions' });
      this.$nextTick(() => setTimeout(() => this.$root.querySelector('[data-position="' + i + '"]')?.scrollIntoView({ block: 'start' }), 30));
    },
    // "question 4", "questions 1 to 5", "questions 2, 4 and 7"
    qsText(qs) {
      if (qs.length === 1) return 'question ' + qs[0];
      const run = qs.length > 2 && qs.every((n, i) => !i || n === qs[i - 1] + 1);
      return 'questions ' + (run ? qs[0] + ' to ' + qs.at(-1) : qs.slice(0, -1).join(', ') + ' and ' + qs.at(-1));
    },
    qRefs(qs) { return qs.filter((n) => this.rec.questions.some((x) => x.n === n)); },
    allPositions() { return this.rec.positions.map((p, i) => ({ ...p, i, chip: this.whoChip(p) })).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.i - a.i); },
  })));
})();
