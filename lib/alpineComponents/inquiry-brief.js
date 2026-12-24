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
//               resolved to sessions, the first of them its holder
//   Questions   one card each, its state (open, positioned, decided,
//               building, landed) from the other sections, and under it what
//               each position answered, the decisions and the pull requests
//               that name it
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
//   pane    'questions' | 'timeline' | 'sessions' | 'record': the tab a phone opens on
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
  // A question card's text: at most BODY_MAX px, a little over nine lines, less
  // where the card and what sticks above it would not fit the scroller, and
  // never under BODY_MIN, four lines. CARD is the card's title row and padding.
  const BODY_MAX = 264, BODY_MIN = 112, CARD = 96;
  // The connected web's backlinks for inquiries (python/connected-web.py).
  const BACKLINKS = 'state/connected-web/backlinks/inquiry.json';
  const SOURCE_ICON = {
    inquiry: 'ph-seal-question', 'user-call': 'ph-scales', note: 'ph-note', find: 'ph-magnifying-glass',
    task: 'ph-check-square', thread: 'ph-spiral', 'file:md': 'ph-file-text', 'file:html': 'ph-browser',
    'file:script': 'ph-file-code', 'file:csv': 'ph-table', 'file:json': 'ph-brackets-curly',
  };

  // The status marks the Inquiries view draws, so a record reads the same in both.
  const STATUS = {
    seed: { icon: 'ph-grains', cls: 'text-success', label: 'Seed' },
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
    pane: opts.pane || 'questions', q: +opts.q || 0, hot: '',
    programs: [],      // [{ name, label, session }], from the registry's .web-tools.json
    metaRev: 0,        // bumped once per card when shared sessions/topics finish loading
    prs: {},           // 'owner/repo#n' -> { state, at: { opened, merged, closed }, title }
    calls: {},         // call id -> { status, open, name, question, kind }
    related: {},       // record id -> { title, status }
    backlinks: null,   // [{ s, k, l, u, f, t, c, n }] from the connected web's index; null until read
    backlinksAt: '',   // the commits the index was built from, for the section's tip
    text: '',          // the record's Markdown, as read; declared so it stays this card's own and is not set on a host's scope
    recordHtml: '', readerOn: false, copied: false,
    stickTop: 0, headH: 0, tabsH: 0, // the sticky head's and tabs' heights, where what sticks under them sticks
    bodyMax: BODY_MAX, // px a question's text may take before it scrolls in its card

    template: `
<div class="@container flex min-h-0 grow flex-col bg-base-100 text-base-content">
  <div x-show="loading" class="flex justify-center py-16"><span class="loading loading-spinner loading-lg text-primary"></span></div>
  <div x-show="err" class="m-4 alert alert-warning" x-text="err"></div>
  <template x-if="rec">
  <div class="flex min-h-0 grow flex-col">
    <!-- HEAD: the record's identity, held at the top of whatever scrolls the
         page (the strip's slide, or the window) while the rest scrolls under
         it; then its Goal, which scrolls away. -->
    <header :style="'top: ' + stickTop + 'px'" class="sticky z-10 border-b border-base-200 bg-base-100 px-4 pt-3 pb-2 @5xl:px-6" data-part="head" x-ref="head">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/70">
        <span class="inline-flex items-center gap-1 font-medium" :class="status().cls"><i class="ph text-base" :class="status().icon"></i><span x-text="status().label"></span>
          <span x-show="rec.front.closed" class="font-normal" x-text="rec.front.closed"></span></span>
        <!-- The program as its mark, its name in the tip: its standing
             session keeps the record. -->
        <a x-show="rec.front.program" class="inline-flex cursor-pointer items-center hover:opacity-75" data-part="program-mark"
           :href="'${SITE}app/?view=program&program=' + encodeURIComponent(programOf(rec.front.program)?.name || rec.front.program)"
           x-html="markHtml(rec.front.program, 'Program: ' + programLabel(rec.front.program) + '; its standing session keeps the record')"></a>
        <span x-show="rec.front.initiative" class="inline-flex items-center gap-1"><i class="ph ph-target"></i><span x-text="rec.front.initiative"></span></span>
        <span class="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums" :data-title-tip="'Opened ' + rec.front.opened + (rec.front.closed ? ', ' + rec.status + ' ' + rec.front.closed : '')">
          <i class="ph ph-calendar-blank text-sm"></i><span x-text="rec.front.opened"></span><span class="text-base-content/50">&rarr;</span><span x-text="age()"></span></span>
        <span x-show="opts.headHtml" class="contents" x-html="opts.headHtml || ''"></span>
        <span class="grow"></span>
        <a :href="'${SITE}app/?view=map&tab=connections&focus=' + encodeURIComponent('web-tools-private:inquiries/' + rec.id + '.md')"
           class="inline-flex items-center gap-1 hover:text-primary" data-title-tip="Explore connections in Map" aria-label="Explore connections in Map"><i class="ph ph-graph text-lg"></i>Connections</a>
        <a x-show="!opts.inView" class="cursor-pointer hover:text-primary" :href="'${SITE}app/?view=inquiries&item=' + encodeURIComponent(rec.id)" data-title-tip="This record in the Inquiries view" aria-label="This record in the Inquiries view"><i class="ph ph-list-magnifying-glass text-lg"></i></a>
        <button x-show="!!opts.reader" type="button" class="cursor-pointer hover:text-primary" @click="setPane('record')" data-part="edit"
                data-title-tip="Edit: the Record, where each heading carries its pencil" aria-label="Edit the record"><i class="ph ph-pencil-simple text-lg"></i></button>
        <button type="button" class="cursor-pointer hover:text-primary" @click="copy()" data-part="copy"
                :data-title-tip="copied ? 'Copied' : 'Copy the Markdown of the record'" aria-label="Copy the Markdown of the record"><i class="ph text-lg" :class="copied ? 'ph-check text-success' : 'ph-copy'"></i></button>
        <a class="cursor-pointer hover:text-primary" :href="githubUrl()" target="_blank" rel="noopener" data-title-tip="The record on GitHub" aria-label="The record on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
      </div>
      <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight @3xl:text-2xl" x-text="rec.title"></h1>
    </header>
    <div class="border-b border-base-300 px-4 pt-2 pb-3 @5xl:px-6">
      <p x-show="rec.goal || rec.intro" class="text-base leading-7 text-base-content/85 [&_a]:link"
         x-html="rec.goal ? '<span class=&quot;block text-sm font-semibold uppercase tracking-wide text-base-content/60&quot; data-part=&quot;goal-label&quot;>Goal</span>' + inl(rec.goal) : inl(rec.intro.split(/\\n\\s*\\n/)[0])"></p>
    </div>

    <!-- NEXT: the step the record waits on and who holds it -->
    <template x-if="rec.next && !['closed', 'dropped'].includes(rec.status)">
      <section data-part="next" class="mx-4 mt-3 flex gap-3 rounded-box border-l-4 px-4 py-3 @5xl:mx-6" :class="nextTone().box">
        <i class="ph-fill ph-arrow-fat-right mt-1 flex-none text-xl max-sm:hidden" :class="nextTone().icon"></i>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="font-semibold uppercase tracking-wide text-base-content/60">Next</span>
            <template x-for="(a, i) in holders()" :key="i">
              <span x-html="chipHtml(a, i ? 'sm' : 'md')"></span>
            </template>
            <span class="grow"></span>
            <span class="font-mono text-xs tabular-nums text-base-content/55" x-text="nextWhen()"></span>
          </div>
          <p class="mt-1 text-base font-medium leading-7 [&_a]:link" x-html="inl(rec.next.next)"></p>
        </div>
      </section>
    </template>
    <template x-if="['closed', 'dropped'].includes(rec.status) && rec.log.length">
      <section data-part="next" class="mx-4 mt-3 flex gap-3 rounded-box border-l-4 border-base-300 bg-base-200/50 px-4 py-3 @5xl:mx-6">
        <i class="ph text-xl mt-1 flex-none" :class="status().icon + ' ' + status().cls"></i>
        <div class="min-w-0 flex-1">
          <div class="text-sm font-semibold uppercase tracking-wide text-base-content/60" x-text="status().label + (rec.front.closed ? ' ' + rec.front.closed : '')"></div>
          <p class="mt-1 text-base leading-7 [&_a]:link" x-html="inl(lastWords())"></p>
        </div>
      </section>
    </template>

    <!-- On a phone the three bodies are tabs; at lg the questions and the
         side column stand together. -->
    <nav class="sticky z-10 mt-2 flex gap-0.5 overflow-x-auto border-b border-base-200 bg-base-100 px-4 py-1 max-sm:px-2.5 @5xl:hidden" role="tablist" data-part="tabs"
         :style="'top: ' + (stickTop + headH) + 'px'">
      <template x-for="t in tabs()" :key="t.key">
        <button type="button" role="tab" class="btn btn-sm h-7 min-h-7 flex-none gap-1 px-2 max-sm:px-1.5" :class="pane === t.key ? 'btn-primary' : 'btn-ghost'"
                :aria-selected="pane === t.key" @click="setPane(t.key)">
          <i class="ph max-sm:hidden" :class="t.icon"></i><span x-text="t.label"></span>
          <span class="font-mono text-xs tabular-nums opacity-70" x-text="t.n"></span></button>
      </template>
    </nav>

    <div class="grid min-h-0 grow grid-cols-1 gap-6 px-4 pt-3 pb-24 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] @5xl:px-6">
      <!-- QUESTIONS, and the record's other parts that answer them -->
      <main class="min-w-0" :class="pane === 'questions' ? '' : '@max-5xl:hidden'" data-part="questions">
        <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/60">
          <span class="font-semibold uppercase tracking-wide">Questions</span>
          <template x-for="s in stateCounts()" :key="s.key">
            <span class="badge badge-sm gap-1 border" :class="s.pill"><span class="font-mono tabular-nums" x-text="s.n"></span><span x-text="s.label"></span></span>
          </template>
        </div>
        <div class="flex flex-col gap-3">
          <template x-for="qu in rec.questions" :key="qu.n">
            <article :id="'q' + qu.n" class="rounded-box border bg-base-100 px-4 py-3" data-part="question" data-at="inquiry-question" :style="'scroll-margin-top: ' + (stickTop + headH + tabsH + 8) + 'px'"
                     :class="q === qu.n ? 'border-primary ring-2 ring-[var(--color-primary)]/30' : 'border-base-300'">
              <div class="flex items-start gap-3">
                <button type="button" class="mt-0.5 flex size-8 flex-none cursor-pointer items-center justify-center rounded-full border-2 font-mono text-sm font-semibold tabular-nums"
                        :class="qstate(qu.n).dot" @click="pick(qu.n)" :aria-label="'Question ' + qu.n + ', ' + qstate(qu.n).label" x-text="qu.n"></button>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-baseline gap-x-2">
                    <h2 class="text-lg font-semibold leading-snug" x-html="inl(qu.title || ('Question ' + qu.n))"></h2>
                    <span class="badge badge-sm border" :class="qstate(qu.n).pill" x-text="qstate(qu.n).label"></span>
                    <span x-show="answersFor(qu.n).length" class="inline-flex items-center gap-1 self-center text-sm tabular-nums text-base-content/60" data-part="answer-count"
                          :data-title-tip="answersFor(qu.n).length === 1 ? '1 answer below the question' : answersFor(qu.n).length + ' answers below the question'"><i class="ph ph-chat-centered-text"></i><span x-text="answersFor(qu.n).length"></span></span>
                  </div>
                  <!-- A height budget (owner, 2026-12-24): the number, title
                       and state stay, and the text, answers and decisions
                       scroll under them, so no question outgrows the window.
                       Nothing is cut (owner, 2026-12-08: each question
                       whole). The budget ends mid-line, which shows there is
                       more where a phone hides the scrollbar. -->
                  <div class="mt-1 overflow-y-auto pr-2 [scrollbar-width:thin]" :style="'max-height: ' + bodyMax + 'px'" data-part="question-body">
                  <div class="text-base leading-7 text-base-content/85 [&_a]:link [&_code]:text-sm" x-html="block(qu.text)"></div>
                  <!-- What each position answered -->
                  <div x-show="answersFor(qu.n).length" class="mt-2 flex flex-col gap-1.5 border-l-2 border-base-300 pl-3">
                    <template x-for="(a, i) in answersFor(qu.n)" :key="i">
                      <div class="text-base leading-7" :class="hotCls(a.chip)">
                        <span x-html="chipHtml(a.chip, 'sm')"></span>
                        <span class="font-mono text-xs tabular-nums text-base-content/50" x-text="shortDate(a.date)"></span>
                        <span x-show="a.also.length" class="text-sm text-base-content/60" data-part="answer-shared">One answer to questions <span x-text="a.also.join(', ')"></span><template x-if="a.under"><button type="button" class="ml-1 cursor-pointer link hover:text-primary" @click="q === a.under ? reveal(a.under) : pick(a.under)" x-text="'under question ' + a.under"></button></template></span>
                        <div x-show="!a.under" class="[&_a]:link" x-html="a.under ? '' : block(a.text)"></div>
                      </div>
                    </template>
                  </div>
                  <template x-for="(d, i) in rec.decisions.filter((d) => d.qs.includes(qu.n))" :key="'d' + i">
                    <div class="mt-2 flex gap-2 rounded bg-amber-50 px-2 py-1 text-base leading-7">
                      <i class="ph ph-gavel mt-1.5 flex-none text-amber-600"></i><span class="min-w-0 [&_a]:link"><span class="font-mono text-xs tabular-nums text-base-content/50" x-text="shortDate(d.date)"></span> <span x-html="rich(undated(d.text))"></span></span>
                    </div>
                  </template>
                  <div x-show="prsFor(qu.n).length" class="mt-2 flex flex-wrap gap-1.5">
                    <template x-for="p in prsFor(qu.n)" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                  </div>
                  </div>
                </div>
              </div>
            </article>
          </template>
        </div>

        <!-- Positions that answer no one question: a review, a plan, a finding -->
        <section x-show="unplaced().length" class="mt-6" data-part="positions-general">
          <h2 class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">On the inquiry as a whole</h2>
          <div class="flex flex-col gap-3">
            <template x-for="(a, i) in unplaced()" :key="i">
              <div class="rounded-box border border-base-300 px-4 py-3" :class="hotCls(a.chip)">
                <span x-html="chipHtml(a.chip, 'sm')"></span>
                <span class="font-mono text-xs tabular-nums text-base-content/50" x-text="shortDate(a.date)"></span>
                <div class="mt-1 overflow-y-auto pr-2 text-base leading-7 [scrollbar-width:thin] [&_a]:link" :style="'max-height: ' + bodyMax + 'px'" x-html="block(a.text)"></div>
              </div>
            </template>
          </div>
        </section>

        <section x-show="rec.decisions.length || callList().length" class="mt-6" data-part="decisions">
          <h2 class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Decisions</h2>
          <div class="flex flex-col gap-2">
            <template x-for="(d, i) in rec.decisions" :key="i">
              <div class="flex gap-2 text-base leading-7">
                <i class="ph ph-gavel mt-1.5 flex-none text-amber-600"></i>
                <div class="min-w-0"><span class="[&_a]:link" x-html="rich(d.text)"></span>
                  <span x-show="d.qs.length" class="ml-1 inline-flex gap-1 align-middle"><template x-for="n in d.qs" :key="n">
                    <button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template></span>
                </div>
              </div>
            </template>
            <template x-for="c in callList()" :key="c.id">
              <a :href="'${CALL_PAGE}' + c.id + '.json'" target="_blank" rel="noopener" data-part="call"
                 class="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-base leading-7 hover:bg-base-200"
                 :class="c.open ? 'border-l-2 border-amber-400 bg-amber-50' : 'text-base-content/60'">
                <i class="mt-1.5 flex-none" :class="c.open ? 'ph-fill ph-scales text-amber-500' : 'ph ph-check-circle text-base-content/40'"></i>
                <span class="min-w-0 flex-1" x-text="c.label"></span>
                <span class="badge badge-ghost badge-sm mt-1 flex-none" x-text="c.open ? 'waiting on the owner' : (c.answer || 'closed')"></span>
              </a>
            </template>
          </div>
        </section>

        <section x-show="rec.landing.length" class="mt-6" data-part="landing">
          <h2 class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Landing</h2>
          <div class="flex flex-col gap-2">
            <template x-for="(l, i) in rec.landing" :key="i">
              <div class="flex flex-col gap-1 text-base leading-7">
                <div class="flex flex-wrap items-center gap-1.5"><template x-for="p in l.prs" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                  <template x-for="n in l.qs" :key="n"><button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template></div>
                <span class="text-base-content/80 [&_a]:link" x-html="inl(landingNote(l))"></span>
              </div>
            </template>
          </div>
        </section>

        <section x-show="rec.related.length" class="mt-6" data-part="related">
          <h2 class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Related</h2>
          <div class="flex flex-col gap-1.5">
            <template x-for="(r, i) in rec.related" :key="i">
              <div class="flex items-start gap-2 text-base leading-7">
                <i class="ph mt-1.5 flex-none" :class="r.id ? relStatus(r.id).icon + ' ' + relStatus(r.id).cls : 'ph-link text-base-content/40'"></i>
                <div class="min-w-0">
                  <a x-show="r.id" class="cursor-pointer font-medium hover:text-primary" :href="'${PAGE}' + r.id" x-text="related[r.id]?.title || r.label"></a>
                  <span x-show="!r.id" class="font-medium [&_a]:link" x-html="inl('[' + r.label + '](' + r.href + ')')"></span>
                  <span class="text-base-content/70 [&_a]:link" x-html="r.note ? ' ' + inl(r.note) : ''"></span>
                </div>
              </div>
            </template>
          </div>
        </section>

        <!-- LINKED FROM: the connected web's backlinks, tier 1 then tier 2 -->
        <section x-show="backlinks?.length" class="mt-6" data-part="backlinks" data-at="backlinks">
          <h2 class="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-base-content/60" :title="backlinksAt">Linked from
            <span class="font-mono text-xs font-normal tabular-nums" x-text="backlinks?.length"></span></h2>
          <template x-for="g in backlinkTiers()" :key="g.t">
            <div class="mb-3">
              <h3 class="mb-1 text-xs font-medium text-base-content/55" x-text="g.label"></h3>
              <div class="flex flex-col gap-1">
                <template x-for="(b, i) in g.items" :key="i">
                  <div class="flex items-start gap-2 text-base leading-7" :data-field="b.f">
                    <i class="ph mt-1.5 flex-none text-base-content/50" :class="sourceIcon(b.k)"></i>
                    <div class="min-w-0 break-words">
                      <a x-show="b.u" class="font-medium hover:text-primary" :href="b.u" x-text="b.l || sourceName(b.s)"></a>
                      <span x-show="!b.u" class="font-medium" x-text="b.l || sourceName(b.s)"></span>
                      <span class="badge badge-ghost badge-sm ml-1 align-middle font-mono" x-text="fieldName(b.f) + (b.n > 1 ? ' ×' + b.n : '')"></span>
                      <span x-show="b.c" class="text-base-content/70 [&_a]:link" x-html="b.c ? ' ' + inl(b.c) : ''"></span>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </template>
        </section>
      </main>

      <!-- THE SIDE: sessions, then the timeline or the record -->
      <aside class="min-w-0" :class="pane === 'questions' ? '@max-5xl:hidden' : ''">
        <section data-part="sessions" class="mb-6" :class="pane === 'sessions' || pane === 'questions' ? '' : '@max-5xl:hidden'">
          <h2 class="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Sessions
            <span class="font-mono text-xs font-normal tabular-nums" x-text="people().length"></span></h2>
          <div class="flex flex-col gap-1">
            <template x-for="p in people()" :key="p.key">
              <div class="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 rounded px-1 py-0.5" :class="hotCls(p)"
                   :data-who="p.key">
                <div class="flex min-w-0 flex-wrap items-center gap-x-1.5">
                  <span class="min-w-0 max-w-full" x-html="chipHtml(p, 'sm')"></span>
                  <span class="text-xs text-base-content/55" x-text="p.roles.join(' · ')"></span>
                  <span x-show="p.first" class="font-mono text-xs tabular-nums text-base-content/45" x-text="p.first === p.last ? shortDate(p.first) : shortDate(p.first) + '→' + shortDate(p.last)"></span>
                </div>
                <div class="relative h-2 rounded-full bg-base-200">
                  <div class="absolute top-0 h-2 min-w-2 rounded-full" :class="p.keeper ? 'bg-primary' : 'bg-base-content/40'" :style="spanStyle(p)"></div>
                </div>
              </div>
            </template>
          </div>
        </section>

        <div x-show="pane !== 'sessions'" class="mb-2 flex items-center gap-1 @max-5xl:hidden">
          <button type="button" class="btn btn-xs" :class="pane !== 'record' ? 'btn-neutral' : 'btn-ghost'" @click="setPane('timeline')">
            <i class="ph ph-clock-counter-clockwise"></i>Timeline<span class="font-mono tabular-nums opacity-70" x-text="events().length"></span></button>
          <button type="button" class="btn btn-xs" :class="pane === 'record' ? 'btn-neutral' : 'btn-ghost'" @click="setPane('record')">
            <i class="ph ph-file-text"></i>Record</button>
        </div>
        <section x-show="pane !== 'record' && pane !== 'sessions'" data-part="timeline">
          <ol class="relative flex flex-col">
            <template x-for="(g, gi) in eventDays()" :key="g.date">
              <li class="flex flex-col">
                <div :style="'top: ' + (stickTop + headH + tabsH) + 'px'" class="sticky z-[1] bg-base-100 py-1 font-mono text-xs font-semibold tabular-nums text-base-content/55" x-text="g.label"></div>
                <ol class="ml-2 flex flex-col border-l border-base-300">
                  <template x-for="(e, i) in g.events" :key="i">
                    <li class="relative pb-2.5 pl-5" :class="e.chip ? hotCls(e.chip) : ''" :data-who="e.chip ? e.chip.key : null">
                      <template x-if="e.kind === 'day'"><span class="font-mono text-xs text-base-content/50">during the day</span></template>
                      <template x-if="e.kind !== 'day'"><div>
                      <span x-show="EVENT[e.kind]" class="absolute -left-[0.6rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-base-100"><i class="ph text-base" :class="EVENT[e.kind] ? EVENT[e.kind].icon + ' ' + EVENT[e.kind].cls : ''"></i></span>
                      <div class="text-base leading-7">
                        <span x-show="e.time" class="mr-1 font-mono text-xs tabular-nums text-base-content/50" x-text="e.time"></span>
                        <span x-show="e.chip" x-html="e.chip ? chipHtml(e.chip, 'sm') : ''"></span>
                        <span class="[&_a]:link" :class="e.dim ? 'text-base-content/70' : ''" x-html="e.html"></span>
                      </div>
                      <div x-show="e.next" class="mt-0.5 text-base leading-7 text-base-content/70 [&_a]:link"><span class="font-medium text-base-content/55">Next</span> <span x-html="e.next ? inl(e.next) : ''"></span></div>
                      </div></template>
                    </li>
                  </template>
                </ol>
              </li>
            </template>
          </ol>
        </section>
        <div x-show="pane === 'record' && !!opts.reader" data-part="record-reader" class="min-w-0"></div>
        <section x-show="pane === 'record' && !opts.reader" data-part="record"
                 class="prose !max-w-none prose-headings:mt-4 prose-headings:mb-2 prose-h1:text-xl prose-h2:text-lg text-base leading-7 [overflow-wrap:anywhere]" x-html="recordHtml"></section>
      </aside>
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
      // The tabs stick under the head, whose height moves as its facts row
      // wraps: measured, not guessed.
      const root = this.$el;
      // A scroller with top padding (the strip's slide) would show the text
      // passing through that band above the head: the head sticks that far up.
      const measure = () => {
        let sc = root.parentElement;
        while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
        this.stickTop = sc ? -(parseFloat(getComputedStyle(sc).paddingTop) || 0) : 0;
        this.headH = root.querySelector('[data-part=head]')?.offsetHeight || 0;
        this.tabsH = root.querySelector('[data-part=tabs]')?.offsetHeight || 0;
        const room = (sc?.clientHeight || window.innerHeight) - this.headH - this.tabsH - CARD;
        this.bodyMax = Math.max(BODY_MIN, Math.min(BODY_MAX, room));
        // The scroller is the strip's slide in the app, whose height the
        // reader drags; the page itself has none but the window.
        if (sc && sc !== watched) { if (watched) this._ro.unobserve(watched); this._ro.observe(watched = sc); }
      };
      let watched = null;
      this._ro = new ResizeObserver(measure);
      this._onResize = measure;
      window.addEventListener('resize', measure);
      this.$watch('rec', () => this.$nextTick(() => {
        for (const k of ['head', 'tabs']) { const el = root.querySelector('[data-part=' + k + ']'); if (el) this._ro.observe(el); }
        measure();
      }));
      this.start();
    },
    destroy() { this._ro?.disconnect(); window.removeEventListener('resize', this._onResize); },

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
      if (this.q) this.$nextTick(() => setTimeout(() => this.reveal(this.q), 50));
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
            answer: shared.closed?.answer || (shared.answers?.length ? 'answered' : '') };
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
            answer: c.closed?.answer || (answered ? 'answered' : '') };
        } catch { /* a call not in the store is not shown */ }
      }));
      if (Object.keys(patch).length) this.calls = { ...this.calls, ...patch };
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
      try {
        if (!window.marked) {
          await new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/marked/lib/marked.umd.js';
            s.onload = res; s.onerror = () => rej(new Error('marked failed to load'));
            document.head.appendChild(s);
          });
        }
        const body = this.text.replace(/^---\n[\s\S]*?\n---\n/, '');
        const box = document.createElement('div');
        box.innerHTML = window.marked.parse(body);
        for (const a of box.querySelectorAll('a[href]')) {
          const h = a.getAttribute('href');
          const sib = /^(?:\.\/)?([\w-]+-[0-9a-z]{6})\.md$/.exec(h);
          if (sib) { a.setAttribute('href', PAGE + sib[1]); continue; }
          if (!/^(?:https?:|mailto:|#)/.test(h)) a.setAttribute('href', this.blobBase() + h.replace(/^\.\//, ''));
          a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
        }
        for (const s of box.querySelectorAll('script,iframe,style')) s.remove();
        this.recordHtml = box.innerHTML;
      } catch (e) { this.recordHtml = '<p>' + esc(e?.message || e) + '</p>'; }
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
    // Block Markdown: lists, tables and code, each lettered option on its line.
    block(s) { return window.InquiryRecords.markdown(s, { page: PAGE, blob: this.blobBase() }); },
    // An entry read in a line of its own marks: one sentence stays in the
    // line, and one with a list or table under it is drawn as blocks.
    rich(s) { return /\n/.test(String(s || '')) ? this.block(s) : this.inl(s); },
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
    stateCounts() {
      const rec = this.rec, prs = this.prs;
      if (!rec) return [];
      const memo = storeOf(this).memo;
      if (memo.stateCounts && memo.scRec === rec && memo.scPrs === prs) return memo.stateCounts;
      const by = {};
      for (const qu of rec.questions) { const s = this.qstate(qu.n); by[s.label] = (by[s.label] || 0) + 1; }
      const out = Object.entries(QSTATE()).filter(([k]) => by[k]).map(([k, v]) => ({ key: k, label: v.label, pill: v.pill, n: by[k] }));
      memo.stateCounts = out; memo.scRec = rec; memo.scPrs = prs;
      return out;
    },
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
      // An answer to several questions is drawn once, under the first of them
      // (`under` is 0 there); the others name it and link to it.
      const known = rec.questions.map((q) => q.n);
      const out = rec.positions.flatMap((p) => p.parts.filter((a) => a.qs.includes(n)).map((a) => {
        const qs = a.qs.filter((x) => known.includes(x)).sort((x, y) => x - y);
        return { chip: this.whoChip(p), date: p.date, text: a.text, also: qs.length > 1 ? qs : [], under: qs[0] === n ? 0 : qs[0] };
      }));
      memo.answersByQ.set(n, out);
      return out;
    },
    unplaced() {
      void this.metaRev;
      const known = (this.rec?.questions || []).map((q) => q.n);
      return (this.rec?.positions || []).filter((p) => p.body && !p.parts.some((a) => a.qs.some((n) => known.includes(n))))
        .map((p) => ({ chip: this.whoChip(p), date: p.date, text: p.body }));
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
        const qs = p.qs.length ? (p.qs.length > 1 ? 'questions ' + p.qs[0] + ' to ' + p.qs.at(-1) : 'question ' + p.qs[0]) : '';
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
    tabs() {
      return [
        { key: 'questions', label: 'Questions', icon: 'ph-question', n: this.rec?.questions.length || '' },
        { key: 'timeline', label: 'Timeline', icon: 'ph-clock-counter-clockwise', n: this.events().length || '' },
        { key: 'sessions', label: 'Sessions', icon: 'ph-users-three', n: this.people().length || '' },
        { key: 'record', label: 'Record', icon: 'ph-file-text', n: '' },
      ];
    },
    setPane(p) {
      this.pane = p;
      if (p === 'record') this.renderRecord();
      this.opts.onState?.({ pane: p === 'questions' ? '' : p });
    },
    pick(n) {
      this.q = this.q === n ? 0 : n;
      if (this.q) { this.pane = 'questions'; this.$nextTick(() => this.reveal(n)); }
      this.opts.onState?.({ q: this.q || '' });
    },
    reveal(n) { document.getElementById('q' + n)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  })));
})();
