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
//   Questions   a question to a row: its number ringed in its state's color,
//               its title, its own words, and a line saying what it waits on
//               or how it was settled, and which sessions have answered. Each
//               has a card, and the cards follow the list in a strip beside
//               it, or under it on a phone (kits/linked-swiper.js); the
//               strip's door opens them full screen (kits/swipe-deck.js). A
//               question's card shows its options with the sessions that
//               recommend each, the decisions and pull requests that name it,
//               and what each position answered, side by side where the card
//               has room, each scrolling by itself. A phone opens on the list
//               alone, and the strip stands under it once a row is tapped.
//   the record's other parts, an icon each in one row over the questions, each
//               opening a panel-tip titled with the part's name: Prior
//               discussion, General, Decisions, Landing, and the three below.
//               The Goal opens from its line in the head, and a whole position
//               from the answer that is part of it. A record with no questions
//               shows its parts by name, and one of them whole.
//   Related     sibling records with their status and title, each opening its
//               own inquiry page
//   Research    the probes and studies whose files the record links, each by its
//               declared name with its question, opening its own page, and
//               under it the study's other files the record links
//   Linked from the records and files that link to this one, from the
//               connected web's derived index (python/connected-web.py, written
//               to the registry's state/connected-web/backlinks/inquiry.json):
//               tier 1, links that state a reason or a typed relation, then
//               tier 2, hand-written links, each with its field and clause
//   Next        two lines at the foot: the last Progress log entry's Next, with
//               the actors it names resolved to sessions, and the open user
//               calls the record links, each a link to the page that takes the
//               answer
//   The rest are tabs in the head, beside Questions, each filling the page
//   between the head and Next:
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
//   Record      a Markdown record's text, rendered: the source, one tap away
//
// Options (all optional but one of id, text, path):
//   id      the record's id; read from `repo` (default the registry) at `ref`
//           (default main), as inquiries/<id>.json, or .md where it is Markdown
//   path    a path in `repo` instead of the id's
//   text    the record's text, already read (a #gz= address)
//   q       a question number to land on
//           (without it a phone opens on the list, and a wide frame on the first that waits)
//   pane    'questions' | 'compare' | 'timeline' | 'sessions' | 'record': the panel it opens on
//   onState (patch) called when the reader moves `q` or `pane`, for the address
//   reader  (el, text) renders the record into the Record panel in place of the
//           built-in Markdown
//   headHtml extra items for the head's facts row, from the host, and
//   tailHtml the same at its right end, after the record's other doors
//   acted    the date of the latest action, as the host's list gives it
//   mark    (programName, tip) -> the host's program mark HTML, for the head
//   onMeta  ({ title, id, status }) called once the record is read
//   shared  { textOf(id), callOf(id) }: records' texts and user calls the host has read
//   inView  the host is the Inquiries view, so the head leaves out its link there
//   titled  the host already shows the title (a strip card's header), so the head leaves out its h1
//
// Reads, signed in: the record, the registry's .web-tools.json for the programs'
// standing sessions, the registry's sessions index and topics rollup for
// session names, the linked user calls, the related records' front matter,
// each linked study's write-up once Research is open,
// the connected web's backlinks, and each pull request the record names. Signed out the registry is
// unreadable and the view says so; a #gz= record still renders, with public
// pull requests read anonymously.
(() => {
  const REGISTRY = 'mehrlander/web-tools-private';
  const WHERE = 'alpineComponents/inquiry-brief.js';
  const esc = (s) => window.esc(String(s ?? ''));
  const DAY = 86400000;
  const PART_WIDE = 360, PART_HIGH = 440, PART_LOW = 200;   // a part's panel: its width, its most height, and the least it opens in
  const WIDE = 768, MIN_FIT = 240, SHORT = 480;   // @3xl, the least height a frame can work in, and the height under
  // which (a strip card) what stands above the questions gives way to them
  // The least width a question's card needs before its answers stand beside it: two columns of 22rem.
  const BESIDE = 704;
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

  // A question's state, as a colour that carries it (html-style rule 9):
  // open and positioned stay neutral, a decision is indigo, a build under way
  // blue, a landing green. Amber is kept for what waits on the owner.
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
    log: { icon: 'ph-scroll', cls: 'text-base-content/60' },
    position: { icon: 'ph-chat-centered-text', cls: 'text-sky-700' },
    decision: { icon: 'ph-gavel', cls: 'text-indigo-600' },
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

  const token = () => window.GH.token();
  const hasToken = () => !!token();
  const shortDate = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d || ''); return m ? +m[1] + '/' + m[2] : ''; };

  const isDone = (status) => ['closed', 'dropped'].includes(status);
  // A question's number as a button that opens it, for `x`, a part of the record
  // that names questions.
  const qBadges = (x) => `<template x-for="n in qRefs(${x}.qs)" :key="n"><button type="button" class="badge badge-sm cursor-pointer border font-mono" :class="qstate(n).pill" @click="pick(n)" x-text="'Q' + n"></button></template>`;
  // When the record opened and when it last moved.
  const datesHtml = (cls, attrs = '') => `<span class="${cls} items-center gap-1.5 font-mono text-xs tabular-nums"${attrs} :data-title-tip="'Opened ' + rec.front.opened + (rec.front.closed ? ', ' + rec.status + ' ' + rec.front.closed : lastDay() ? ', latest action ' + lastDay() : '')">
  <i class="ph ph-calendar-blank text-sm"></i><span data-prop="opened" x-text="shortDate(rec.front.opened)"></span><span x-show="lastDay() && lastDay() !== rec.front.opened" class="text-base-content/50">&rarr;</span><span x-show="lastDay() && lastDay() !== rec.front.opened" data-prop="latest" x-text="shortDate(lastDay())"></span></span>`;
  // A part of a record with no questions, a named button to each.
  const PARTS = `
            <template x-for="p in parts()" :key="p.key">
              <button type="button" :data-row="p.key" @click="open({ key: p.key })" :aria-current="at().key === p.key"
                      class="inline-flex h-7 flex-none cursor-pointer items-center gap-1 rounded-field px-2 text-sm hover:bg-base-200 @max-3xl:h-11"
                      :class="at().key === p.key ? 'bg-base-200 font-semibold' : 'text-base-content/70'">
                <i class="ph" :class="p.icon"></i><span x-text="p.label"></span>
                <span x-show="p.n" class="font-mono text-xs tabular-nums text-base-content/60" x-text="p.n"></span></button>
            </template>`;
  // The parts beside the questions, an icon to each: the panel names it.
  const PART_ICONS = `
            <template x-for="p in iconParts()" :key="p.key">
              <button type="button" :data-row="p.key" :data-prop="p.prop" @click="part === p.key ? closePart() : openPart(p.key, $el)" :aria-label="p.label" :aria-expanded="part === p.key" :data-title-tip="part ? null : p.label"
                      class="inline-flex h-8 flex-none cursor-pointer items-center gap-1 rounded-field px-2 hover:text-primary @max-3xl:h-11 @max-3xl:px-2.5"
                      :class="part === p.key ? 'bg-primary/10 text-primary' : 'text-base-content/70'">
                <i class="ph text-xl" :class="p.icon"></i>
                <span x-show="p.n" class="font-mono text-xs tabular-nums" x-text="p.n"></span></button>
            </template>`;
  // One question's or part's card, for the strip, for the full-screen deck, and
  // for a record with no questions, which shows one alone. `key` is the row's;
  // `full` says the deck draws it. The card measures itself, since the strip and
  // the deck give it different widths.
  const cardHtml = (key, full = false) => `
        <div class="@container flex h-full min-h-0 min-w-0 flex-col bg-base-100 text-base-content" data-part="card" data-key="${key}"
             x-data="{ cardKey: '${key}', cardFull: ${full}, cardW: 0, card() { return this.cardOf(this.cardKey); } }" x-init="sizeCard($el, (w) => { cardW = w; })">
          <div class="min-h-0 grow ${full ? 'text-xl leading-8' : 'text-base leading-7'} [&_a]:link [overflow-wrap:anywhere]" :class="columns(card(), cardW) ? 'overflow-x-auto overflow-y-hidden overscroll-x-contain' : 'overflow-y-auto px-4 pt-3 pb-6 @5xl:px-6'" data-part="detail-body">
            <template x-if="card().qu">
              <!-- With the room, the question and each answer stand side by
                   side, each scrolling by itself; else one column scrolls. -->
              <div :class="columns(card(), cardW) ? 'grid h-full auto-cols-[minmax(18rem,1fr)] grid-flow-col grid-rows-[minmax(0,1fr)] divide-x divide-[var(--color-base-300)]' : ''" data-part="columns">
              <div :class="columns(card(), cardW) ? 'overflow-y-auto px-4 pt-3 pb-6 [scrollbar-width:thin] @5xl:pl-6' : ''" data-part="question-body">
                <div x-show="card().qu.route" class="mb-2 flex items-start gap-2 text-base-content/80" data-part="route">
                  <i class="ph mt-1.5 flex-none" :class="card().qu.route?.kind === 'owner' ? 'ph-user text-amber-600' : 'ph-signpost text-base-content/50'"></i>
                  <span class="min-w-0"><span class="text-base-content/60">Route</span> <span x-html="inl(card().qu.route?.text)"></span></span></div>
                <div x-show="card().qu.stem" data-prop="open-text" x-html="md(card().qu.stem)"></div>

                <!-- A settled question leads with its decision, a waiting one with its options -->
                <div class="flex flex-col">
                <div :class="waits(card().qu) ? 'order-last' : ''">
                <template x-for="(d, i) in rec.decisions.filter((d) => d.qs.includes(card().qu.n)).sort((a, b) => a.pending - b.pending)" :key="'d' + i">
                  <div class="mt-3 flex gap-2 rounded px-3 py-2" :class="d.pending ? 'bg-amber-50' : 'bg-indigo-50'">
                    <i class="mt-1.5 flex-none" :class="d.pending ? 'ph-fill ph-scales text-amber-600' : 'ph ph-gavel text-indigo-600'"></i><div class="min-w-0"><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(d.date)"></span> <span x-html="rich(undated(d.text))"></span></div>
                  </div>
                </template>
                </div>
                <div>
                <!-- The options, each with the sessions that recommend it -->
                <div x-show="card().qu.options.length" class="mt-3 flex flex-col overflow-hidden rounded-box border border-base-300" data-part="options">
                  <template x-for="(o, i) in card().qu.options" :key="o.key">
                    <div data-prop-each="options" class="flex items-start gap-3 px-3 py-2.5" :class="(i ? 'border-t border-base-200 ' : '') + (ballot(card().qu).by[o.key].length ? 'bg-sky-50' : '')">
                      <span class="mt-0.5 flex size-6 flex-none items-center justify-center rounded border font-mono text-sm font-semibold"
                            :class="ballot(card().qu).by[o.key].length ? 'border-sky-600 bg-sky-600 text-white' : 'border-base-300 text-base-content/60'" x-text="o.key"></span>
                      <div class="min-w-0 flex-1">
                        <div data-prop="option" x-html="rich(o.text)"></div>
                        <div x-show="ballot(card().qu).by[o.key].length" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1" data-part="recommended">
                          <span class="text-base-content/60">Recommended by</span>
                          <template x-for="(a, k) in ballot(card().qu).by[o.key]" :key="k"><span class="inline-flex items-center gap-1" :class="hotCls(a.chip)"><span class="min-w-0 max-w-full" x-html="chipHtml(a.chip)"></span><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span></span></template>
                        </div>
                      </div>
                    </div>
                  </template>
                  <template x-for="(a, k) in ballot(card().qu).none" :key="'n' + k">
                    <div class="flex flex-wrap items-center gap-x-2 border-t border-base-200 px-3 py-2" :class="hotCls(a.chip)" data-part="no-option">
                      <span class="min-w-0 max-w-full" x-html="chipHtml(a.chip)"></span><span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span><span class="text-base-content/80" x-text="opening(a.text)"></span></div>
                  </template>
                </div>
                <div x-show="card().qu.after" class="mt-3" x-html="md(card().qu.after)"></div>
                </div>
                </div>

                <div x-show="prsFor(card().qu.n).length" class="mt-3 flex flex-wrap gap-1.5">
                  <template x-for="p in prsFor(card().qu.n)" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                </div>

                <!-- An answer to several questions is written out under the first of them -->
                <template x-for="(a, i) in answersFor(card().qu.n).filter((x) => x.under !== null)" :key="card().qu.n + 's' + i">
                  <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-base-200 pt-2" data-part="answer-shared" :class="hotCls(a.chip)">
                    <span class="min-w-0 max-w-full" x-html="chipHtml(a.chip)"></span>
                    <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.date)"></span>
                    <span class="text-base-content/70"><span x-text="'One answer to ' + qsText(a.qs)"></span> <button type="button" class="cursor-pointer link hover:text-primary" @click="pick(a.under)" x-text="'under question ' + a.under"></button></span>
                  </div>
                </template>
              </div>

                <!-- What each position answered, newest first -->
                <template x-for="(a, i) in drawn(card().qu.n)" :key="card().qu.n + ':' + i">
                  <section :class="[columns(card(), cardW) ? 'overflow-y-auto px-4 pb-6 [scrollbar-width:thin]' : 'mt-4 border-t border-base-300 pt-2', hotCls(a.chip)]" data-part="position" data-prop-each="positions">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1" :class="columns(card(), cardW) ? 'sticky top-0 border-b border-base-200 bg-base-100 pt-3 pb-1.5' : ''">
                      <span class="min-w-0 max-w-full" data-prop="position-author" x-html="chipHtml(a.chip)"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" data-prop="position-date" x-text="shortDate(a.date) + (a.time ? ' ' + a.time + 'Z' : '')"></span>
                      <span x-show="isNew(a)" class="text-xs font-semibold text-primary">new</span>
                      <template x-for="k in a.picks" :key="k"><span class="flex size-5 items-center justify-center rounded bg-sky-600 font-mono text-xs font-semibold text-white" x-text="k"></span></template>
                      <span class="grow"></span>
                      <button type="button" class="inline-flex cursor-pointer items-center gap-1 text-sm text-base-content/60 hover:text-primary" @click="whole(a.i, $el)"><i class="ph ph-chat-centered-text"></i>Whole position</button>
                      <span x-show="a.qs.length > 1" class="w-full text-base-content/70" x-text="'One answer to ' + qsText(a.qs)"></span>
                    </div>
                    <div class="mt-1" data-prop="position-text" x-html="md(a.text)"></div>
                  </section>
                </template>
              </div>
            </template>

            <template x-if="card().key === 'goal'">
              <div data-part="goal">
                <div x-show="rec.goal" x-html="md(rec.goal)"></div>
                <div x-show="rec.intro" class="mt-3" x-html="md(rec.intro)"></div>
                <div x-show="rec.standing" class="mt-5"><h3 class="mb-1 font-semibold" x-html="inl(rec.standing?.heading)"></h3><div x-html="md(rec.standing?.body)"></div></div>
              </div>
            </template>

            <template x-if="card().key === 'prior'"><div data-part="prior" x-html="md(rec.prior)"></div></template>

            <template x-if="card().key === 'other'">
              <div data-part="other" class="space-y-5"><template x-for="(x, i) in rec.other" :key="i"><div><h3 class="mb-1 font-semibold" x-html="inl(x.heading)"></h3><div x-html="md(x.body)"></div></div></template></div>
            </template>

            <template x-if="card().key === 'positions'">
              <div>
                <template x-for="(p, i) in allPositions()" :key="p.i">
                  <section class="pb-5" :class="[i ? 'border-t border-base-300 pt-3' : '', hotCls(p.chip)]" :data-position="p.i">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span class="min-w-0 max-w-full" x-html="chipHtml(p.chip)"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(p.date) + (p.time ? ' ' + p.time + 'Z' : '')"></span>
                      <span x-show="isNew(p)" class="text-xs font-semibold text-primary">new</span>
                      ${qBadges('p')}
                    </div>
                    <div x-show="p.note && !/^on questions? [\\d, and]+$/i.test(p.note)" class="mt-1 text-base-content/70" x-html="inl(p.note)"></div>
                    <div class="mt-1" x-html="md(p.body)"></div>
                  </section>
                </template>
              </div>
            </template>

            <!-- Positions that answer no one question: a review, a plan, a finding -->
            <template x-if="card().key === 'whole'">
              <div data-part="positions-general">
                <template x-for="(p, i) in unplaced()" :key="p.i">
                  <section class="pb-5" :class="[i ? 'border-t border-base-300 pt-3' : '', hotCls(p.chip)]">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span class="min-w-0 max-w-full" x-html="chipHtml(p.chip)"></span>
                      <span class="font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(p.date) + (p.time ? ' ' + p.time + 'Z' : '')"></span>
                      <span x-show="isNew(p)" class="text-xs font-semibold text-primary">new</span>
                    </div>
                    <div class="mt-1" x-html="md(p.body)"></div>
                  </section>
                </template>
              </div>
            </template>

            <template x-if="card().key === 'decisions'">
              <div class="flex flex-col gap-3" data-part="decisions">
                <template x-for="c in callList()" :key="c.id">
                  <a :href="c.href" target="_blank" rel="noopener" data-part="call"
                     class="flex cursor-pointer items-start gap-2 rounded px-2 py-1 no-underline! hover:bg-base-200"
                     :class="c.open ? 'border-l-2 border-amber-400 bg-amber-50' : 'text-base-content/60'">
                    <i class="mt-1.5 flex-none" :class="c.open ? 'ph-fill ph-scales text-amber-500' : 'ph ph-check-circle text-base-content/40'"></i>
                    <span class="min-w-0 flex-1" x-text="c.label"></span>
                    <span class="badge badge-ghost badge-sm mt-1 flex-none" x-text="c.unread ? 'could not be read' : c.open ? 'waiting on the owner' : (c.answer || 'closed')"></span>
                  </a>
                </template>
                <template x-for="(d, i) in rec.decisions" :key="i">
                  <div class="flex gap-2">
                    <i class="mt-1.5 flex-none" :class="d.pending ? 'ph-fill ph-scales text-amber-600' : 'ph ph-gavel text-indigo-600'"></i>
                    <div class="min-w-0"><div x-html="md(d.text)"></div>
                      <span x-show="qRefs(d.qs).length" class="inline-flex gap-1 align-middle">${qBadges('d')}</span>
                    </div>
                  </div>
                </template>
              </div>
            </template>

            <template x-if="card().key === 'landing'">
              <div class="flex flex-col gap-3" data-part="landing">
                <template x-for="(l, i) in rec.landing" :key="i">
                  <div class="flex flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-1.5"><template x-for="p in l.prs" :key="p.repo + p.n"><span x-html="prHtml(p)"></span></template>
                      ${qBadges('l')}</div>
                    <div class="text-base-content/80" x-html="rich(landingNote(l))"></div>
                  </div>
                </template>
              </div>
            </template>

            <template x-if="card().key === 'related'">
              <div class="flex flex-col gap-2" data-part="related">
                <template x-for="(r, i) in rec.related" :key="i">
                  <div class="flex items-start gap-2">
                    <i class="ph mt-1.5 flex-none" :class="r.id ? relStatus(r.id).icon + ' ' + relStatus(r.id).cls : 'ph-file-text text-base-content/40'"></i>
                    <div class="min-w-0">
                      <a x-show="r.id" class="cursor-pointer font-medium hover:text-primary" :href="pageHref(r.id)" x-text="related[r.id]?.title || r.label"></a>
                      <span x-show="!r.id" class="font-medium" x-html="inl('[' + r.label + '](' + r.href + ')')"></span>
                      <span class="text-base-content/70" x-html="r.note ? ' ' + inl(r.note) : ''"></span>
                    </div>
                  </div>
                </template>
              </div>
            </template>

            <!-- RESEARCH: the studies whose files the record links -->
            <template x-if="card().key === 'research'">
              <div class="flex flex-col gap-4" data-part="research">
                <template x-for="s in studies()" :key="s.key">
                  <div class="flex items-start gap-2" :data-study="s.path">
                    <i class="ph mt-1.5 flex-none text-base-content/50" :class="studyKind(s)?.icon || 'ph-folder'" :aria-label="studyKind(s)?.label || 'not declared'" :data-title-tip="studyKind(s)?.label || 'Not declared as research in its repository'"></i>
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-baseline gap-x-2">
                        <a class="min-w-0 cursor-pointer font-medium hover:text-primary" :href="studyHref(s)" x-text="studyTitle(s)"></a>
                        <span x-show="s.decl?.lifecycle" class="badge badge-ghost badge-sm" x-text="s.decl?.lifecycle"></span>
                        <span class="ml-auto font-mono text-xs text-base-content/60 tabular-nums" x-text="studyDate(s)"></span>
                      </div>
                      <div x-show="writeups[s.key]?.question" class="line-clamp-2 text-base-content/70" x-text="writeups[s.key]?.question"></div>
                      <div x-show="s.files.length" class="flex flex-wrap gap-x-3">
                        <template x-for="f in s.files" :key="f">
                          <a class="inline-flex min-w-0 cursor-pointer items-center gap-1 text-base-content/70 hover:text-primary" :href="studyFileHref(s, f)" target="_blank" rel="noopener">
                            <i class="ph ph-arrow-square-out"></i><span class="truncate font-mono" x-text="f.slice(s.path.lastIndexOf('/') + 1)"></span></a>
                        </template>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </template>

            <!-- LINKED FROM: the connected web's backlinks, tier 1 then tier 2 -->
            <template x-if="card().key === 'backlinks'">
              <div data-part="backlinks" data-at="backlinks">
                <p x-show="backlinksErr" class="text-error" x-text="backlinksErr"></p>
                <template x-for="g in backlinkTiers()" :key="g.t">
                  <div class="mb-4">
                    <h3 class="mb-1 font-medium text-base-content/60" x-text="g.label"></h3>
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
          <!-- On a phone, where the owner answers: in the strip, only an open user call -->
          <template x-if="card().qu && waits(card().qu) && (cardFull || callsFor(card().qu.n).length)">
            <div class="flex flex-none flex-wrap items-center gap-2 border-t border-base-300 bg-base-100 px-4 py-2 @3xl:hidden" data-part="footer">
              <template x-for="c in callsFor(card().qu.n)" :key="c.id">
                <span class="contents" x-html="callHtml(c)"></span>
              </template>
              <span x-show="!callsFor(card().qu.n).length" class="flex min-w-0 flex-wrap items-center gap-x-2 text-base text-base-content/70"><span class="whitespace-nowrap">No open user call<span x-show="keeper()?.claude">, reply in</span></span><span x-show="keeper()?.claude" class="contents" x-html="talkHtml()"></span></span>
            </div>
          </template>
        </div>`;
  // Markdown's emphasis marks around words, which leaves an asterisk the text itself holds.
  const EMPH = /(?<![*\w/])(\*{1,3})(?=\S)(.+?)(?<=\S)\1/g;
  // Text cut at a word.
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);

  // What several cards read once: the programs, the backlinks and the related
  // records' titles (GH.once), let go when the Inquiries view reads again.
  const SHARED = new Map();
  const once = (key, read) => window.GH.once(SHARED, key, read);
  window.__inquiryBriefClearCache = () => SHARED.clear();

  document.addEventListener('alpine:init', () => Alpine.data('inquiryBrief', (opts = {}) => {
   // This card's own, outside Alpine: the sessions as read (metaRev says when),
   // what measures its frame, and what destroy() undoes.
   let meta = { index: {}, titles: {}, addressed: {} }, frame = 0, seenTimer = 0;
   // The strip of cards, the row it is on and the rows it was built for, the
   // full-screen deck while it is open, and the component's own element: inside a
   // card, $root is the card. And the open panel's ways out.
   let strip = null, shown = '', built = '', deck = null, host = null, follow = null, tip = null, from = null;
   const off = [];
   return {
    description: 'Inquiry page: one inquiry record from inquiries/, its Goal, status, program and next step, its questions each with the positions, decisions and pull requests that name it, a merged timeline of its log, positions, decisions and pull request events, the sessions that took part, the probes and studies it links, and the records and files that link to it.',
    opts,
    rec: null, err: '', loading: true,
    repo: opts.repo || REGISTRY, ref: opts.ref || 'main', file: '',
    partBox: '',       // the open part's panel: its place, as an inline style
    across: 0,         // the frame's width: a change of it moves the head's buttons
    pane: opts.pane || 'questions', q: /^\d+$/.test(opts.q ?? '') ? +opts.q : null, hot: '',
    part: '',          // the list's row that is open where it is not a question: goal, positions, decisions, landing, related, research, backlinks
    wide: false,       // the list and the open row stand side by side
    short: false,      // the frame is a strip card's height
    fit: 0,            // the frame's height: what holds the page, less what stands around it
    seen: '',          // when this browser last opened the record, before this visit
    programs: [],      // the registry's declared programs (Programs.rows)
    seats: [],         // those and the standing sessions no program owns (Programs.standing)
    metaRev: 0,        // raised when the sessions' names are in
    prs: {},           // 'owner/repo#n' -> { state, at: { opened, merged, closed }, title }
    prsUnread: 0,      // how many pull requests the record names did not read
    calls: {},         // call id -> { id, open, unread, href, label, answer, qs }
    related: {},       // record id -> { title, status }
    declared: {},      // repo -> its manifest's `research` entries
    writeups: {},      // 'repo:path' -> { title, question } read from a study's write-up
    backlinks: null,   // [{ s, k, l, u, f, t, c, n }] from the connected web's index; null until read
    backlinksErr: '',  // why they did not read
    backlinksAt: '',   // the commits the index was built from, for the section's tip
    text: '',          // the record's Markdown, as read; declared so it stays this card's own and is not set on a host's scope
    recordHtml: '', copied: false,
    more: false,       // the phone's menu of ways out of the record

    template: `
<div class="@container flex min-h-0 grow flex-col bg-base-100 text-base-content">
  <div x-show="loading" class="flex justify-center py-16"><span class="loading loading-spinner loading-lg text-primary"></span></div>
  <div x-show="err" data-shown="failed" class="m-4 alert alert-warning" x-text="err"></div>
  <template x-if="rec">
  <!-- THE FRAME fits what holds it; each part scrolls inside it. On a phone an
       open row stands under the list or takes the whole frame, and a record
       with no questions scrolls as one, head to Next. -->
  <div class="relative flex min-h-0 flex-col overflow-hidden" :class="solo() ? '@max-3xl:overflow-y-auto' : ''" :style="fit ? 'height:' + fit + 'px' : ''" data-part="frame">
    <header class="flex-none border-b border-base-300 bg-base-100 px-4 pt-3 pb-2 @5xl:px-6" :class="fills() ? '@max-3xl:hidden' : ''" data-part="head">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/70 @max-md:gap-x-1">
        <!-- In the Inquiries view the mark before the title says an open record's
             status, so only a closed one says it here, beside the dates. -->
        <span x-show="!opts.inView || rec.front.closed" class="inline-flex items-center gap-1 font-medium" :class="status().cls"><i class="ph text-base" :class="status().icon"></i><span x-text="status().label"></span></span>
        <!-- The program as its mark, its name in the tip: its standing
             session keeps the record. -->
        <a x-show="rec.front.program" class="inline-flex cursor-pointer items-center hover:opacity-75" data-part="program-mark" data-prop="program"
           :href="appHref({ view: 'program', program: programOf(rec.front.program)?.name || rec.front.program })" @click="follow($event)"
           x-html="markHtml(rec.front.program, 'Program: ' + programLabel(rec.front.program) + '; its standing session keeps the record')"></a>
        <span x-show="rec.front.initiative" data-prop="initiative" class="inline-flex items-center gap-1 @max-md:hidden"><i class="ph ph-target"></i><span x-text="rec.front.initiative"></span></span>
        ${datesHtml('inline-flex', ` data-part="dates" :class="solo() && '@max-3xl:hidden'"`)}
        <span x-show="opts.headHtml" class="contents" x-html="opts.headHtml || ''"></span>
        <span class="grow"></span>
        <!-- The tabs. On a phone they take a row of their own, and the ways out
             of the record stand behind the dots at its end. -->
        <div class="relative flex items-center gap-x-3 @max-3xl:-mx-1.5 @max-3xl:basis-full" data-part="tools">
        <div role="tablist" aria-label="The record" class="scroll-strip flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg bg-base-200/60 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <template x-for="f in flairs()" :key="f.key">
          <button type="button" role="tab" class="inline-flex h-8 flex-none cursor-pointer items-center gap-1 rounded-md px-2 font-medium transition-colors @3xl:px-3 @max-3xl:h-9" :class="pane === f.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'" @click.stop="setPane(f.key)"
                  :data-flair="f.key" :data-title-tip="f.tip || null" :aria-label="f.label" :aria-selected="pane === f.key">
            <i class="ph text-lg @max-3xl:hidden" :class="f.icon"></i><span class="text-sm" x-text="f.label"></span><span x-show="f.n" class="font-mono text-xs tabular-nums" x-text="f.n"></span><span x-show="f.fresh" class="size-1.5 rounded-full bg-primary" aria-label="New since your last visit"></span></button>
        </template>
        </div>
        <span class="grow @3xl:hidden"></span>
        <button type="button" class="inline-flex size-10 flex-none cursor-pointer items-center justify-center hover:text-primary @3xl:hidden" @click.stop="more = !more" :aria-expanded="more" aria-label="More" data-part="more"><i class="ph ph-dots-three text-xl"></i></button>
        <div class="@3xl:contents @max-3xl:absolute @max-3xl:top-full @max-3xl:right-0 @max-3xl:z-30 @max-3xl:grid-cols-2 @max-3xl:rounded-box @max-3xl:border @max-3xl:border-base-300 @max-3xl:bg-base-100 @max-3xl:p-1 @max-3xl:shadow-lg"
             :class="more ? '@max-3xl:grid' : '@max-3xl:hidden'" @click.outside="more = false" data-part="exits">
        <a :href="appHref({ view: 'map', tab: 'connections', focus: 'web-tools-private:' + file })" @click="follow($event)"
           class="inline-flex cursor-pointer items-center gap-1 hover:text-primary @max-3xl:h-10 @max-3xl:px-2" data-title-tip="Explore connections in Map" aria-label="Explore connections in Map"><i class="ph ph-graph text-lg"></i><span class="text-sm @3xl:hidden @5xl:inline">Connections</span></a>
        <a x-show="!opts.inView" class="inline-flex cursor-pointer items-center gap-1 hover:text-primary @max-3xl:h-10 @max-3xl:px-2" :href="appHref({ view: 'inquiries', item: rec.id })" @click="follow($event)" data-title-tip="This record in the Inquiries view" aria-label="This record in the Inquiries view"><i class="ph ph-list-magnifying-glass text-lg"></i><span class="text-sm @3xl:hidden @5xl:inline">Inquiries</span></a>
        <button type="button" x-show="!rec.isData" class="inline-flex cursor-pointer items-center gap-1 hover:text-primary @max-3xl:h-10 @max-3xl:px-2" @click="copy()" data-part="copy"
                :data-title-tip="copied ? 'Copied' : 'Copy the Markdown of the record'" aria-label="Copy the Markdown of the record"><i class="ph text-lg" :class="copied ? 'ph-check text-success' : 'ph-copy'"></i><span class="text-sm @3xl:hidden @5xl:inline">Copy</span></button>
        <a x-show="!rec.isData" class="inline-flex cursor-pointer items-center gap-1 hover:text-primary @max-3xl:h-10 @max-3xl:px-2" :href="githubUrl()" target="_blank" rel="noopener" data-title-tip="The record on GitHub" aria-label="The record on GitHub"><i class="ph ph-github-logo text-lg"></i><span class="text-sm @3xl:hidden @5xl:inline">GitHub</span></a>
        <span x-show="opts.tailHtml" class="contents" x-html="opts.tailHtml || ''"></span>
        </div>
        </div>
      </div>
      <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight @3xl:text-2xl" x-text="rec.title"></h1>
      <p x-show="rec.goal && pane === 'questions'" data-part="goal-line" data-prop="goal" @click="$event.target.closest('a') || solo() || (part === 'goal' ? closePart() : openPart('goal', $el))" :class="(solo() ? '' : 'cursor-pointer ') + (short ? 'line-clamp-1' : 'line-clamp-2')" class="mt-1 text-base leading-6 text-base-content/70 [&_a]:link" x-html="(solo() ? '<span class=&quot;font-semibold text-base-content&quot;>Goal:</span> ' : '<button type=&quot;button&quot; class=&quot;cursor-pointer font-semibold text-base-content hover:text-primary&quot;>Goal:</button> ') + inl(rec.goal)"></p>
    </header>

    <div class="relative flex min-h-0 grow flex-col" :class="solo() && pane === 'questions' ? '@max-3xl:shrink-0' : ''">
      <!-- THE LIST AND ITS CARDS, laid out by kits/linked-swiper.js: a question to
           a row, in the record's order, under the record's other parts. A phone
           with a card open keeps the titles alone, since the card says the rest. -->
      <template x-if="!solo()">
        <div x-init="mountCards($el)" data-part="list-detail"
             :class="listOnly() || fills() ? 'grid-rows-[minmax(0,1fr)]! [&>.drag-splitter]:hidden!' : ''" :style="'--list-high:' + Math.round(fit * 0.31) + 'px'">
          <main class="min-w-0 px-2.5 pt-1.5 [scrollbar-width:thin] @5xl:px-4" :class="fills() ? 'hidden' : listOnly() ? 'max-h-none!' : ''" data-part="questions">
            <div x-show="iconParts().length" class="sticky top-0 z-[5] -mt-1.5 flex flex-wrap items-center gap-1 border-b border-base-200 bg-base-100 py-0.5" data-part="parts">${PART_ICONS}
            </div>
            <div data-part="lines" class="pt-1 divide-y divide-base-200">
            <template x-for="qu in rec.questions" :key="qu.n">
              <button type="button" :id="'q' + qu.n" :data-row="'q' + qu.n" data-part="question" data-prop-each="questions" @click="pick(qu.n)" :aria-current="at().key === 'q' + qu.n"
                      class="flex min-h-8 w-full scroll-mt-14 scroll-mb-3 cursor-pointer items-start gap-2.5 px-1.5 py-2 text-left hover:bg-base-200 @max-3xl:min-h-11"
                      :class="at().key === 'q' + qu.n ? 'bg-base-200' : ''">
                <span class="flex size-6 flex-none items-center justify-center rounded-full border-2 font-mono text-xs font-semibold tabular-nums" :class="qstate(qu.n).dot" data-prop="question-number" x-text="qu.n"></span>
                <span class="flex min-w-0 flex-1 flex-col gap-0.5 text-base leading-5">
                  <span class="line-clamp-2 pt-0.5 font-semibold" data-part="question-title" data-prop="question-title" x-html="plainTitle(qu)"></span>
                  <span x-show="(wide || !opened()) && wordsOf(qu)" class="line-clamp-2 text-base-content/80" data-part="question-ask" data-prop="question-text" x-text="wordsOf(qu)"></span>
                  <span x-show="wide || !opened()" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-base-content/70" data-part="question-stands">
                    <template x-for="w in [needOf(qu)].filter(Boolean)" :key="w.text"><span class="inline-flex flex-none items-center gap-1" :class="w.cls" data-prop="question-stands" :data-part="w.waits ? 'waits' : null"><i class="ph" :class="w.icon"></i><span x-text="w.text"></span></span></template>
                    <span x-show="answerers(qu.n).length || !settled(qu)" class="inline-flex min-w-0 items-center gap-1"><i class="ph ph-chat-centered-text flex-none"></i><span class="truncate" data-prop="question-answered-by"><template x-for="(c, i) in answerers(qu.n)" :key="c.key"><span><span x-show="i">, </span><span class="rounded-sm" :class="hotCls(c)" :data-who="c.key" x-text="c.label.replace(/ standing$/, '')"></span></span></template><span x-show="!answerers(qu.n).length">No position yet</span></span></span>
                    <span x-show="newOn(qu.n)" class="flex-none text-xs font-semibold text-primary">new</span>
                  </span>
                </span>
              </button>
            </template>
            </div>
          </main>
          <article class="min-w-0" :class="listOnly() ? 'hidden!' : ''" @click="$event.target.closest('[data-part=panel-close]') && back()" data-part="detail" data-at="inquiry-question" data-props="part" data-props-name="Open question"></article>
        </div>
      </template>
      <!-- A RECORD WITH NO QUESTIONS has the parts alone, over the text of one. It
           leaves its text little of a phone, so there the parts keep one line
           that scrolls, the dates at its end, and the frame scrolls as one. -->
      <template x-if="solo()">
        <div class="flex min-h-0 grow flex-col @max-3xl:shrink-0">
          <main class="flex-none border-b border-base-200 px-2.5 @5xl:px-4" data-part="questions">
            <div class="scroll-strip flex flex-wrap gap-1 py-1.5 [scrollbar-width:none] @max-3xl:flex-nowrap @max-3xl:overflow-x-auto" data-part="parts">${PARTS}
              ${datesHtml('ml-auto flex flex-none px-2 text-base-content/70 @3xl:hidden')}
            </div>
          </main>
          <article class="min-h-0 min-w-0 grow" data-part="detail" data-at="inquiry-question">
            <template x-for="k in [at().key].filter(Boolean)" :key="k"><div class="h-full" x-html="cardHtml(k)"></div></template>
          </article>
        </div>
      </template>
      <!-- WHAT A TAB SHOWS, over the list, which keeps its place beneath. -->
      <template x-if="pane !== 'questions'">
        <section class="absolute inset-0 z-10 flex flex-col bg-base-100" role="tabpanel" :aria-label="flairs().find((f) => f.key === pane)?.label" data-part="panel">
          <div class="min-h-0 overflow-auto px-4 pt-1 pb-4 [overflow-wrap:anywhere] [scrollbar-width:thin]" data-part="panel-body">
        <!-- COMPARE: a row a question and a column a session, on a wide frame -->
        <template x-if="pane === 'compare'">
          <div class="min-w-0" data-part="compare">
            <table class="w-full table-fixed border-separate border-spacing-0 text-base leading-6" :style="'min-width: ' + (20 + 16 * table().authors.length) + 'rem'">
              <thead><tr>
                <th class="sticky top-0 left-0 z-[2] w-80 border-b border-base-300 bg-base-100"><span class="sr-only">Question</span></th>
                <template x-for="a in table().authors" :key="a.chip.key">
                  <th class="sticky top-0 z-[1] border-b border-base-300 bg-base-100 px-2 py-2 text-left font-normal"><span :class="hotCls(a.chip)" class="flex min-w-0 items-center gap-1.5"><span class="min-w-0" x-html="chipHtml(a.chip)"></span><span class="flex-none font-mono text-xs tabular-nums text-base-content/60" x-text="shortDate(a.last)"></span></span></th>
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

            <section x-show="pane === 'timeline'" data-part="timeline">
              <p x-show="prsUnread" class="pt-2 text-base text-error" x-text="window.plural(prsUnread, 'pull request') + ' could not be read, so what happened to ' + (prsUnread === 1 ? 'it' : 'them') + ' is not here'"></p>
              <div x-show="moved().items.length || seen" class="flex flex-wrap items-center gap-x-3 pt-2 text-base text-base-content/80" data-part="moved" x-html="movedHtml()"></div>
              <ol class="relative flex flex-col">
                <template x-for="(g, gi) in eventDays()" :key="g.date">
                  <li class="flex flex-col">
                    <div class="sticky top-0 z-[1] bg-base-100 py-1.5 font-mono text-xs font-semibold tabular-nums text-base-content/60" x-text="g.label"></div>
                    <ol class="ml-2 flex flex-col border-l border-base-300">
                      <template x-for="(e, i) in g.events" :key="i">
                        <li class="relative scroll-mt-8 pb-2.5 pl-5" :class="e.chip ? hotCls(e.chip) : ''" :data-who="e.chip ? e.chip.key : null" :data-last-log="e.last ? '' : null" :data-next-entry="e.live ? '' : null">
                          <template x-if="e.kind === 'day'"><span class="font-mono text-xs text-base-content/60">during the day</span></template>
                          <template x-if="e.kind !== 'day'"><div>
                          <span x-show="EVENT[e.kind]" class="absolute -left-[0.6rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-base-100"><i class="ph text-base" :class="EVENT[e.kind] ? EVENT[e.kind].icon + ' ' + EVENT[e.kind].cls : ''"></i></span>
                          <div class="text-base leading-7">
                            <span x-show="e.time" class="mr-1 font-mono text-xs tabular-nums text-base-content/60" x-text="e.time + 'Z'"></span>
                            <span x-show="isNew(e)" class="mr-1 text-xs font-semibold text-primary">new</span>
                            <span x-show="e.chip" x-html="e.chip ? chipHtml(e.chip) : ''"></span>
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
                    <span class="min-w-0 max-w-full" x-html="chipHtml(p)"></span>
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
        </section>
      </template>
    </div>

    <!-- NEXT: the step the record waits on, who holds it and where the owner
         answers, over the step itself. The way to answer stands beside the
         holders, clear of the page's launcher at the right. A closed
         record's last words take two lines on a phone, whole in the Timeline. -->
    <!-- A record with no questions scrolls as one on a phone, so its Next is at
         the end: one line of it, the holder and the first words, stays at the
         frame's foot and a tap goes to the whole. The band covers the line
         once it is reached. -->
    <template x-if="solo() && !done() && rec.next">
      <div class="sticky bottom-0 z-10 -mb-10 flex h-10 flex-none cursor-pointer items-center gap-1.5 border-t border-l-4 px-3 @3xl:hidden" :class="nextTone()" data-part="next-line"
           @click="$event.target.closest('a') || toNext()">
        <span class="flex-none text-sm font-semibold uppercase tracking-wide text-base-content/60">Next</span>
        <span class="max-w-[45%] flex-none truncate" x-html="holders()[0] ? chipHtml(holders()[0]) : ''"></span>
        <button type="button" class="min-w-0 flex-1 cursor-pointer truncate text-left text-base" x-text="nextPlain()"></button>
        <i class="ph ph-arrow-down flex-none text-base-content/60" aria-hidden="true"></i>
      </div>
    </template>
    <section x-show="done() ? rec.log.length : rec.next" data-part="next"
             class="relative z-20 flex flex-none flex-col gap-1 border-t border-l-4 px-3 py-1.5 @5xl:px-5"
             :class="(done() ? 'border-base-300 bg-base-200/50' : nextTone()) + (opened() ? ' @max-3xl:hidden' : '')">
      <div class="flex flex-wrap items-center gap-1.5" data-part="next-who">
        <span x-show="done()" class="mr-1 text-sm font-semibold uppercase tracking-wide text-base-content/60" x-text="status().label"></span>
        <button x-show="!done()" type="button" @click.stop="openNext()" class="mr-1 cursor-pointer text-sm font-semibold uppercase tracking-wide text-base-content/60 hover:text-primary" aria-label="Next: open its Progress log entry" data-part="next-entry">Next<span x-show="nextOld()" class="ml-1 font-mono text-xs font-normal normal-case" x-text="nextOld()"></span></button>
        <template x-for="(a, i) in done() ? [] : holders()" :key="i">
          <span class="inline-flex min-w-0 items-center gap-1.5"><span x-show="i && a.then" role="img" aria-label="then">→</span><span class="min-w-0" :class="hotCls(a)" data-prop="next-who" x-html="chipHtml(a)"></span></span>
        </template>
      <div x-show="openCalls().length || (ownerNext() && keeper()?.claude)" class="flex min-w-0 flex-wrap items-center gap-1.5" data-part="answer">
        <template x-for="c in openCalls()" :key="c.id">
          <span class="inline-flex min-w-0" data-prop="next-calls" x-html="callHtml(c, true)"></span>
        </template>
        <span x-show="!openCalls().length" class="contents" x-html="talkHtml('Reply')"></span>
      </div>
      <button type="button" x-show="done() && !wide && pane !== 'timeline'" @click.stop="wholeNote()" class="ml-auto inline-flex h-8 cursor-pointer items-center gap-1 px-1 text-sm hover:text-primary" data-part="whole-note"><i class="ph ph-clock-counter-clockwise text-lg"></i>Whole note</button>
      </div>
      <div data-prop="next" class="min-w-0 text-base leading-6 [scrollbar-width:thin] [&_a]:link" :class="done() && !wide ? 'line-clamp-2' : 'max-h-60 overflow-y-auto'" :data-title-tip="nextWhen()" x-html="done() ? inl(lastWords()) : nextHtml()"></div>
    </section>

    <!-- THE PANEL a part opens, a panel-tip of its icon that names the part first. -->
      <template x-if="part && !solo()">
        <aside class="absolute z-40 flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg" :style="partBox" x-init="wirePart($el)" x-effect="placePart()" :aria-label="cardTitle(part)" data-part="part-panel">
          <div class="flex flex-none items-center gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5" data-part="part-title"><i class="ph flex-none text-lg text-base-content/70" :class="partOf(part)?.icon"></i><span class="font-semibold" x-text="cardTitle(part)"></span><span x-show="partOf(part)?.n" class="font-mono text-xs tabular-nums text-base-content/60" x-text="partOf(part)?.n"></span></div>
          <template x-for="k in [part].filter(Boolean)" :key="k"><div class="min-h-0 overflow-auto [scrollbar-width:thin]" x-html="cardHtml(k)"></div></template>
        </aside>
      </template>
  </div>
  </template>
</div>`,

    EVENT, shortDate, cardHtml,

    init() {
      window.mountTemplate(this);
      host = this.$el;
      this.markSessions(host);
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
        const w = this.across = root.clientWidth;
        this.wide = w >= WIDE;
        if (w && !this.wide && this.pane === 'compare') this.pane = 'questions';
      };
      const again = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
      const on = (name, fn) => { addEventListener(name, fn); off.push(() => removeEventListener(name, fn)); };
      // The FAB sets the footer's reserve as a style on the body, after this mounts.
      const sized = new ResizeObserver(again), styled = new MutationObserver(again);
      sized.observe(root); sized.observe(document.body);
      // What stands above it takes from its room: the Calls panel over a card.
      for (let above = root.previousElementSibling; above; above = above.previousElementSibling) sized.observe(above);
      styled.observe(document.body, { attributes: true, attributeFilter: ['style'] });
      off.push(() => { sized.disconnect(); styled.disconnect(); cancelAnimationFrame(frame); clearTimeout(seenTimer); });
      on('resize', again);
      this.$watch('rec', () => this.$nextTick(measure));
      this.$watch('part', (p) => { if (!p) { tip?.detach(); tip = null; } if (p === 'research') this.loadWriteups(); });
      // The deck answers its own Back.
      on('popstate', () => { if (!deck && !this.wide && (this.q !== null || this.part)) this.shut(); });
      on('keydown', (e) => {
        if (deck || e.defaultPrevented || this.opts.inView || e.altKey || e.ctrlKey || e.metaKey || !this.rec) return;
        if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]')) return;
        if (!this.at().key) return;
        else if (e.key === 'ArrowRight') this.step(1); else if (e.key === 'ArrowLeft') this.step(-1);
        else if (e.key === 'Escape' && !this.wide) this.back();
      });
      // A page opened signed out reads its record once the reader signs in.
      on('web-tools:token-changed', () => { if (!this.rec && !this.loading) this.start(); });
      this.start();
    },
    destroy() { deck?.drop(); this.dropCards(); tip?.detach(); for (const undo of off.splice(0)) undo(); },
    markSessions(el) {
      // One session marks together wherever it appears (html-style rule 16). A
      // tap also sends pointerover, ahead of its click, which marks it below.
      el.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        const w = e.target instanceof Element ? e.target.closest('[data-who]') : null;
        const k = w?.dataset.who || '';
        if (k !== this.hot) this.hot = k;
      });
      // On a touch screen there is no hover: a tap on a session's row or
      // entry, outside a link, marks it the same way, and a second tap clears it.
      el.addEventListener('click', (e) => {
        if (!(e.target instanceof Element) || e.target.closest('a,button')) return;
        const w = e.target.closest('[data-who]');
        if (w) this.hot = this.hot === w.dataset.who ? '' : w.dataset.who;
      });
    },

    // ── Reading ───────────────────────────────────────────────────────────
    gh(repo = this.repo, ref = this.ref) { return new window.GH({ token: token(), repo, ref }); },
    start() { return window.__job('Inquiry record', { cause: 'arrival' }, () => this.read()); },
    async read() {
      this.loading = true; this.err = '';
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        if (!window.TitleTip) await window.gh.load('kits/title-tip.js');
        for (const [name, kit] of [['PanelTip', 'panel-tip'], ['swipeDeck', 'swipe-deck'], ['dragSplitter', 'drag-splitter'], ['linkedSwiper', 'linked-swiper']])
          if (!window[name]) await window.gh.load('kits/' + kit + '.js');
      } catch (e) { this.err = 'Could not load the page: ' + (e?.message || e); this.loading = false; return; }
      const R = window.InquiryRecords;
      this.file = this.opts.path || (R.DIR + '/' + this.opts.id + '.json');
      try {
        const programs = this.loadPrograms();
        let text = this.opts.text;
        if (text == null) {
          if (!hasToken() && this.repo === REGISTRY) {
            throw new Error('Sign in with a GitHub token to read inquiry records from ' + REGISTRY + '.');
          }
          if (this.opts.path && !R.siblingId(this.opts.path)) text = (await this.gh().get(this.file)).text;
          else ({ path: this.file, text } = await R.get(this.gh(), this.opts.path || this.opts.id));
        }
        await programs;
        const rec = R.read(text, { programs: this.programs.map((p) => p.label) });
        if (!rec.id) throw new Error('This file is not an inquiry record: it has no id in its front matter.');
        this.text = text;
        if (!this.opts.path) this.file = this.file.replace(/[^/]+(\.\w+)$/, rec.id + '$1');
        this.rec = rec;
        this.opts.onMeta?.({ title: rec.title, id: rec.id, status: rec.status });
      } catch (e) {
        const none = e?.status === 404 || /404|Not Found/.test(String(e?.message || e));
        this.err = none ? 'No inquiry record at ' + this.repo + ':' + this.file + '.' : (e?.message || String(e));
        if (!none && (hasToken() || this.repo !== REGISTRY)) window.__note?.(e, { where: WHERE, why: 'The inquiry record is not shown' });
        return;
      } finally { this.loading = false; }
      this.look();
      if (this.pane === 'record') this.renderRecord();
      // The rest arrives as it is read; each paints what it holds.
      this.sayModel();
      await Promise.all([this.loadSessions(), this.loadPrs(), this.loadCalls(), this.loadRelated(), this.loadBacklinks()]);
      this.sayModel();
    },
    // What an inquiry is, counted for this one, for the FAB's Data tab. On this
    // page only: in the app the tab describes the view the record is shown in.
    async sayModel() {
      const D = window.ViewDeclarations;
      if (D?.modelId?.() !== 'page/inquiry') return;
      if (!window.RecordModels) await window.gh.load('kits/record-models.js');
      D.showRecord?.('page/inquiry', window.RecordModels.of('inquiry', this.rec, this.backlinks));
    },
    // The record as it was read again, in place: the question and the panel open
    // stay. A Record panel being edited is left as it is; its save says what
    // moved (kits/md-edit.js).
    take(text) {
      this.opts.text = text;
      if (!this.rec || text === this.text) return;
      const rec = window.InquiryRecords.read(text, { programs: this.programs.map((p) => p.label) });
      if (!rec.id) return;
      this.rec = rec; this.text = text;
      const box = host.querySelector('[data-part=record-reader]');
      if (!box?.querySelector('textarea, .cm-editor')) {
        this.recordHtml = ''; box?.replaceChildren();
        if (this.pane === 'record') this.renderRecord();
      }
      this.loadPrs(); this.loadCalls(); this.loadRelated();
      if (this.at().key === 'research') this.loadWriteups();
    },
    // The programs and the standing sessions no program owns, as the registry
    // declares them (kits/programs.js).
    async loadPrograms() {
      if (!hasToken()) return;
      try {
        if (!window.Programs) await window.gh.load('kits/programs.js');
        const from = await once('programs', async () => {
          const got = await window.GH.found(this.gh(REGISTRY, 'main').get('.web-tools.json'));
          return [{ repo: REGISTRY, ref: 'main', config: got ? JSON.parse(got.text) : {} }];
        });
        this.programs = window.Programs.rows(from);
        this.declared = { [REGISTRY]: from[0].config.research || [] };
        this.seats = [...this.programs, ...window.Programs.standing(from)];
      } catch (e) { window.__note?.(e, { where: WHERE, why: 'Programs have no mark, and standing sessions no name' }); }
    },
    async loadSessions() {
      if (!hasToken()) return;
      try { meta = await window.InquiryRecords.sessions(REGISTRY); this.metaRev++; }
      catch (e) { window.__note?.(e, { where: WHERE, why: 'Sessions have no name' }); }
    },
    async loadPrs() {
      const prs = this.rec.prs;
      if (!prs.length) return;
      if (!window.Pulls) await window.gh.load('kits/pulls.js');
      const key = (p) => p.repo + '#' + p.n;
      const { got, unread } = await window.GH.readEach(prs, async (p) => [key(p), await window.Pulls.state(p.repo, p.n, token())], { where: WHERE, what: 'pull request', id: key });
      this.prs = { ...this.prs, ...Object.fromEntries(got) };
      this.prsUnread = unread.length;
    },
    async loadCalls() {
      if (!hasToken() || !this.rec.calls.length) return;
      if (!window.UserCalls) await window.gh.load('kits/user-calls.js');
      const g = this.gh(REGISTRY, 'main');
      const { got, unread } = await window.GH.readEach(this.rec.calls, async (id) => {
        const c = this.opts.shared?.callOf?.(id) || await window.GH.found(window.UserCalls.readCall(g, 'user-calls/' + id + '.json'));
        // A call not in the store is not shown.
        return c && [id, { id, open: !!c.open, unread: false, href: window.UserCalls.href(c), label: c.name || c.question || id,
          answer: c.closed?.answer || (c.answers?.length ? 'answered' : ''), qs: this.callQs(c) }];
      }, { where: WHERE, what: 'user call' });
      const lost = unread.map(({ id }) => [id, { id, open: false, unread: true, href: window.UserCalls.href({ _repo: REGISTRY, _path: 'user-calls/' + id + '.json' }), label: id, answer: '', qs: [] }]);
      this.calls = { ...this.calls, ...Object.fromEntries([...got, ...lost]) };
    },
    // The questions of this record a call names in `inquiry_record`, written
    // '<id>#1,4' (docs/envelopes/user-call.md).
    callQs(c) {
      const m = /^(?:[^#]*\/)?([\w-]+)#([\d,\s]+)$/.exec(String(c?.inquiry_record || ''));
      return m && m[1] === this.rec.id ? (m[2].match(/\d+/g) || []).map(Number) : [];
    },
    // Each linked study's title and question, from its write-up
    // (ProbeRecord.parse); one that does not read keeps its declared name.
    async loadWriteups() {
      if (!hasToken()) return;
      if (!window.ProbeRecord) await window.gh.load('alpineComponents/probe-record.js');
      // The other repositories' declarations; the registry's came with the programs.
      const others = [...new Set(this.rec.research.map((r) => r.repo))].filter((r) => !this.declared[r]);
      const { got: declared } = await window.GH.readEach(others, async (r) => [r, await once('research ' + r, async () => {
        const m = await window.GH.found(this.gh(r, 'main').get('.web-tools.json'));
        return (m && JSON.parse(m.text).research) || [];
      })], { where: WHERE, what: 'research declaration' });
      this.declared = { ...this.declared, ...Object.fromEntries(declared) };
      const { got } = await window.GH.readEach(this.studies(), async (s) => [s.key, await once('study ' + s.key, async () => {
        const doc = window.ProbeRecord.parse((await this.gh(s.repo, 'main').get(s.path)).text);
        const asked = doc.sections.find((x) => /^(?:the )?question$/i.test(x.name))?.body || doc.lead;
        return { title: doc.title, question: window.InquiryRecords.plain(asked.split(/\n\s*\n/)[0].replace(/\s+/g, ' ')) };
      })], { where: WHERE, what: 'research write-up', id: (s) => s.key });
      this.writeups = { ...this.writeups, ...Object.fromEntries(got) };
    },
    // A related record's title and status; one that does not read keeps the name
    // its link gives it.
    async loadRelated() {
      const ids = this.rec.related.map((r) => r.id).filter(Boolean);
      if (!ids.length || (!hasToken() && this.repo === REGISTRY)) return;
      const R = window.InquiryRecords;
      const { got } = await window.GH.readEach(ids, async (id) => [id, await once('related ' + id, async () => {
        const text = this.opts.shared?.textOf?.(id) ?? (await R.get(this.gh(REGISTRY, 'main'), id)).text;
        const k = R.front(text) || {};
        return { title: k.title || id, status: k.status || '' };
      })], { where: WHERE, what: 'related record' });
      this.related = { ...this.related, ...Object.fromEntries(got) };
    },
    // The connected web's index is derived and private: read whole, once,
    // and keep this record's entries. A missing index leaves the section out.
    async loadBacklinks() {
      if (!hasToken()) return;
      try {
        const data = await once('backlinks', async () => {
          const got = await window.GH.found(this.gh(REGISTRY, 'main').get(BACKLINKS)), j = got ? JSON.parse(got.text) : {};
          return { at: 'Built from ' + Object.entries(j.refs || {}).map(([r, c]) => r + '@' + c).join(', '), targets: j.targets || {} };
        });
        this.backlinksAt = data.at;
        this.backlinks = data.targets[this.rec.id] || [];
      } catch (e) {
        this.backlinksErr = 'What links to this record could not be read: ' + window.GH.why(e);
        window.__note?.(e, { where: WHERE, why: 'What links to the record is not shown' });
      }
    },
    backlinkTiers() {
      const all = this.backlinks || [];
      return [
        { t: 1, label: 'Tier 1 · a stated reason or a typed relation', items: all.filter((b) => b.t === 1) },
        { t: 2, label: 'Tier 2 · hand-written links', items: all.filter((b) => b.t === 2) },
      ].filter((g) => g.items.length);
    },
    studies() { return window.InquiryRecords.studies(this.rec.research, this.declared); },
    studyKind(s) { return s.decl && (window.ProbeRecord?.KIND[s.decl.kind] || { icon: 'ph-flask', label: s.decl.kind }); },
    studyTitle(s) { return s.decl?.label || this.writeups[s.key]?.title || s.path.replace(/^research\/|(?:\/README)?\.md$/g, ''); },
    studyDate(s) { return /(\d{4}-\d{2}-\d{2})/.exec(s.path)?.[1] || ''; },
    // A folder no entry declares and whose README did not read opens on GitHub.
    studyHref(s) {
      return s.decl || this.writeups[s.key] ? window.RepoAddress.page('probe.html', '#src=' + s.repo + ':' + s.path)
        : this.studyFileHref(s, s.path.replace(/\/README\.md$/, ''));
    },
    studyFileHref(s, f) { return window.RepoAddress.github[/\.\w+$/.test(f) ? 'blob' : 'tree'](s.repo, 'main', f); },
    sourceIcon(k) { return SOURCE_ICON[k] || (String(k).startsWith('file:') ? 'ph-file' : 'ph-arrow-elbow-down-left'); },
    sourceName(s) { return String(s).replace(/^[\w.-]+:/, ''); },
    fieldName(f) { return String(f).replace(/^(inquiry|user-call|note|find) /, '').replace(/^## /, ''); },
    async renderRecord() {
      // A host with its own reader (the Inquiries view's viewer, with its
      // per-heading pencil and copy) renders the record itself, once.
      if (this.opts.reader) {
        if (!this.text) return;
        this.$nextTick(() => {
          const box = host.querySelector('[data-part=record-reader]');
          if (box && !box.childElementCount) this.opts.reader(box, this.text);
        });
        return;
      }
      if (this.recordHtml || !this.text) return;
      this.recordHtml = this.md(this.text.replace(/^---\n[\s\S]*?\n---\n/, ''));
    },

    async copy() {
      if (!this.text) return;
      this.copied = await window.copy.text(this.text);
      setTimeout(() => { this.copied = false; }, 1500);
    },

    // ── Deriving ──────────────────────────────────────────────────────────
    status() { return window.InquiryRecords.markOf(this.rec?.status); },
    done() { return isDone(this.rec.status); },
    // A place in the app, opened there where there is one (kits/link-route.js).
    appHref(query) { return window.RepoAddress.app(query); },
    follow(e) { return window.LinkRoute?.follow(e); },
    pageHref(id = '') { return window.RepoAddress.page('inquiry.html', '#id=' + id); },
    programLabel(name) { return this.programs.find((p) => p.name === name)?.label || name; },
    blobBase() { return window.RepoAddress.github.blob(this.repo, this.ref, this.file.replace(/[^/]*$/, '')).replace(/\/?$/, '/'); },
    githubUrl() { return window.RepoAddress.github.blob(this.repo, this.ref, this.file); },
    prUrl(p) { return window.RepoAddress.github.pull(p.repo, p.n); },
    inl(s) { return window.InquiryRecords.inline(s, { page: this.pageHref(), blob: this.blobBase() }); },
    // Block Markdown: tables, lists, paragraphs and code.
    md(s) { return window.InquiryRecords.markdown(s, { page: this.pageHref(), blob: this.blobBase() }); },
    // A log entry, decision or landing note: a line, or Markdown where it has blocks.
    rich(s) { return /\n/.test(s || '') ? this.md(s) : this.inl(s); },
    // The end of the record's run: the day it closed, else its latest action, as
    // the list's row dates it.
    lastDay() { return this.rec.front.closed || this.opts.acted || this.rec.log.at(-1)?.date || ''; },
    // The step as the record words it. Where it points back ("those two
    // points"), what it is about stands before it, in the record's words too:
    // what its own entry said to pick up, else that entry's last sentences. The
    // two are set apart, since the record does not run them together.
    nextWords() { return [this.nextLead(), this.rec.next?.next].filter(Boolean).join(' … '); },
    nextHtml() {
      const lead = this.nextLead();
      return (lead ? `<div class="mb-1 border-l-2 border-base-300 pl-2 text-base-content/70" data-part="next-lead">${this.inl(lead)}</div>` : '') + this.inl(this.rec.next?.next || '');
    },
    nextLead() {
      const n = this.rec.next;
      if (!n || !/\b(?:those|these|above)\b/i.test(n.next)) return '';
      return n.lead || (/\n/.test(n.text) ? '' : n.text.split(/(?<=[.!?]["')]*)\s+(?=[A-Z])/).slice(-2).join(' '));
    },
    // The step as words alone, for a line that a tap opens whole.
    nextPlain() { return this.plain(this.nextWords()); },
    plain(s) {
      const el = document.createElement('div');
      el.innerHTML = this.inl(s);
      return el.textContent.trim();
    },
    toNext() { const f = host.querySelector('[data-part=frame]'); f?.scrollTo({ top: f.scrollHeight, behavior: 'smooth' }); },
    // The step's own date, where the log has moved on without one.
    nextOld() {
      const n = this.rec?.next;
      return n && n.at < this.rec.log.length - 1 && !this.rec.log.at(-1).same ? shortDate(n.date) : '';
    },
    nextWhen() {
      const n = this.rec.next;
      if (!n) return '';
      return 'logged ' + shortDate(n.date) + (n.time ? ' ' + n.time + 'Z' : '') + (n.last && n.last !== n.date ? ', unchanged ' + shortDate(n.last) : '');
    },
    lastWords() { const l = this.rec.log.at(-1); return l ? l.text + (l.next ? ' ' + l.next : '') : ''; },
    // The owner's steps are amber (they wait on a person, rule 9); a session's are blue.
    nextTone() {
      return this.holders()[0]?.kind === 'owner' ? 'border-amber-400 bg-amber-50' : 'border-primary bg-[color-mix(in_oklab,var(--color-base-200)_70%,var(--color-base-100))]';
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
      void this.metaRev;
      const { index, titles } = meta;
      const full = /^session_/.test(ref) ? ref : index[ref]?.full || '';
      const row = index[ref] || (full && index[full]) || null;
      const short = row?.short || (/^[0-9a-f]{8}$/.test(ref) ? ref : '');
      const prog = full && this.seats.find((p) => p.session === full);
      const topic = short ? titles[short] : '';
      const label = prog ? prog.label + ' standing' : (topic ? clip(topic, 34) : fallback || short || ref.replace(/^session_/, '').slice(0, 8));
      return { key: full || short || ref, label, full: prog ? prog.label + ' standing session' : topic || label,
               href: window.RepoAddress.session(short || full),
               claude: window.RepoAddress.session(full), kind: 'session', standing: !!prog || / standing$/.test(fallback), mono: !prog && !topic && !fallback };
    },
    programChip(label) {
      const k = String(label).toLowerCase(), p = this.seats.find((x) => x.label.toLowerCase() === k || x.name === k);
      if (p?.session) return { ...this.sessionChip(p.session), label: p.label + ' standing', full: p.label + ' standing session', standing: true, mono: false };
      return { key: 'program:' + k, label: label + ' standing', full: label + ' standing session', href: '', kind: 'session', standing: true };
    },
    programOf(v) {
      const k = String(v || '').toLowerCase();
      return this.programs.find((p) => p.name === k || p.label.toLowerCase() === k) || null;
    },
    // A program's mark: the host's (the Inquiries view draws it from the
    // Program view's rows), else its own icon (Programs.iconSrc, a data URL once
    // read), a glyph until then.
    markHtml(v, tip) {
      const p = this.programOf(v);
      const host = this.opts.mark?.(p?.name || v, tip);
      if (host) return host;
      const src = p ? window.Programs?.iconSrc(p) : '';
      const glyph = src ? `<img src="${esc(src)}" alt="" class="block size-5">`
        : `<i class="ph ${esc(p?.icon || 'ph-folders')} text-lg text-base-content/60"></i>`;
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
    // Who the step waits on, each marked `then` where it puts their part after the one before.
    holders() {
      const n = this.rec?.next;
      if (!n) return [];
      const chip = (a) => {
        if (a.kind === 'owner') return { key: 'owner', label: 'Owner', full: 'The owner', kind: 'owner', href: '' };
        if (a.kind === 'program') return this.programChip(a.label);
        if (a.kind === 'session') return this.sessionChip(a.key);
        if (a.kind === 'other') return null;   // names no one this page can resolve; the text says it
        return { key: 'worker', label: a.label, full: a.label, kind: 'worker', href: '' };
      };
      return n.actors.map((a) => { const c = chip(a); return c && { ...c, then: a.then }; }).filter(Boolean);
    },
    chipHtml(c) {
      if (!c) return '';
      const icon = c.kind === 'owner' ? 'ph-user' : c.kind === 'worker' ? 'ph-hammer' : c.standing ? 'ph-armchair' : c.kind === 'other' ? 'ph-chat-circle' : 'ph-terminal-window';
      const tone = c.kind === 'owner' ? 'border-amber-300 bg-amber-100 text-amber-900'
        : c.kind === 'worker' || c.kind === 'other' ? 'border-base-300 bg-base-200/60 text-base-content/80'
        : 'border-sky-200 bg-sky-50 text-sky-900';
      const cls = `inline-flex max-w-full items-center gap-1 rounded-full border align-middle ${tone} px-2 py-px text-sm`;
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
      const rec = this.rec;
      void this.metaRev;
      if (!rec) return [];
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
      for (const a of meta.addressed[rec.id] || []) {
        add(this.sessionChip(a.short), a.how === 'named' ? 'named it' : 'addressed', a.first.slice(0, 10));
        if (a.last) add(this.sessionChip(a.short), '', a.last.slice(0, 10));
      }
      for (const p of rec.positions) add(this.whoChip(p), 'position', p.date);
      for (const d of rec.decisions) for (const s of d.sessions) add(this.sessionChip(s), 'decision', d.date);
      for (const l of rec.log) {
        for (const s of l.sessions) add(this.sessionChip(s), 'log', l.date);
        if (l.by) add(this.programChip(l.by), 'log', l.date);
        for (const a of l.actors) {
          if (a.kind === 'program') add(this.programChip(a.label), 'next', l.date);
        }
      }
      for (const s of rec.sessions) if (![...by.values()].some((p) => p.key === this.sessionChip(s).key)) add(this.sessionChip(s), 'linked', '');
      return [...by.values()].sort((a, b) => b.keeper - a.keeper || (a.first || '9').localeCompare(b.first || '9') || b.n - a.n);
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
      const rec = this.rec;
      if (!rec) return [];
      const keys = rec.questions.find((x) => x.n === n)?.options.map((o) => o.key) || [];
      // An answer to several questions is drawn once, under the first of them
      // (`under` is null there); the others name it and link to it.
      const known = rec.questions.map((q) => q.n);
      return rec.positions.flatMap((p, i) => p.parts.filter((a) => a.qs.includes(n)).map((a) => {
        const qs = a.qs.filter((x) => known.includes(x)).sort((x, y) => x - y);
        return { i, chip: this.whoChip(p), date: p.date, time: p.time, note: p.note, qs, text: a.text, under: qs[0] === n ? null : qs[0],
          // A part on several questions can recommend a letter for each, and
          // does not say which: only a part on this question alone is read.
          picks: qs.length === 1 && keys.length ? window.InquiryRecords.picks(a.text, keys) : [] };
      })).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.i - a.i);
    },
    drawn(n) { return this.answersFor(n).filter((a) => a.under === null); },
    // The open question's answers stand beside it: there is room, and one to show.
    columns(c, w) { return !!c.qu && w >= BESIDE && this.drawn(c.qu.n).length > 0; },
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
      const rec = this.rec;
      if (!rec) return { authors: [], rows: [] };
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
      return { authors: [...by.values()].sort((a, b) => a.first.localeCompare(b.first)), rows };
    },
    // A cell: the options its newest answer names, or a speech glyph, then the
    // answer's first words, less the letter its mark shows.
    cellHtml(as) {
      const a = as[0], n = as.length;
      const mark = a.picks.length ? a.picks.map((k) => `<span class="flex size-6 flex-none items-center justify-center rounded bg-sky-600 font-mono text-sm font-semibold text-white">${esc(k)}</span>`).join('')
        : `<i class="ph ${a.under !== null ? 'ph-arrow-bend-left-up' : 'ph-chat-centered-text'} w-6 flex-none text-center text-lg leading-6 text-base-content/50"></i>`;
      const line = window.InquiryRecords.plain(a.text.split('\n').find((l) => l.trim()) || '').replace(/^(?:[-*]|\d+\.|#+|\|)\s+/, '').replace(EMPH, '$2').replace(a.picks.length ? /^\([A-J]\)[\s:,.;]*/ : /^$/, '').trim();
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
    // An answer's first words as written, to the end of a clause, with a mark
    // where more follows.
    opening(text) {
      const all = window.InquiryRecords.plain(text).replace(EMPH, '$2').trim(), t = all.split('\n')[0];
      const s = (/^.*?[.:;](?=\s|$)/.exec(t) || [t])[0], cut = clip(s, 110);
      return cut === s && s.length < all.length ? s + ' …' : cut;
    },
    // ── What waits on the owner ───────────────────────────────────────────
    ownerNext() { return !this.done() && this.rec.next?.actors[0]?.kind === 'owner'; },
    // One that did not read may be open, so it is offered with them.
    openCalls() { return this.callList().filter((c) => c.open || c.unread); },
    callHtml(c, foot = false) {
      return `<a href="${esc(c.href)}" target="_blank" rel="noopener"${foot ? ' data-part="call"' : ''} class="inline-flex min-w-0 ${foot ? 'max-w-full px-2.5' : 'max-w-96 px-3'} cursor-pointer items-center gap-2 rounded-field border border-amber-500 bg-amber-300 py-1 text-base font-medium text-amber-950 no-underline! hover:bg-amber-200">`
        + `<i class="ph-fill ph-scales flex-none"></i><span class="min-w-0 truncate">${esc(c.unread ? c.label + ' could not be read' : c.label)}</span><i class="ph ph-arrow-square-out flex-none"></i></a>`;
    },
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
    settled(qu) { return ['decided', 'landed'].includes(window.InquiryRecords.questionState(this.rec, qu.n, (p) => this.merged(p))); },
    // What a row says under its title: the question in its own words, what it
    // waits on or how it was settled, and who has answered it.
    wordsOf(qu) { return this.plain(qu.stem || '').trim(); },
    needOf(qu) {
      if (this.waits(qu)) return { icon: 'ph-user', text: 'Needs you', cls: 'font-medium text-amber-700', waits: true };
      const st = this.qstate(qu.n), word = window.InquiryRecords.stateWord(st);
      if (word) return { icon: { landed: 'ph-check-circle', decided: 'ph-gavel', building: 'ph-hammer' }[word] || 'ph-circle', text: word[0].toUpperCase() + word.slice(1), cls: '' };
      return { evidence: { icon: 'ph-binoculars', text: 'Needs evidence' }, step: { icon: 'ph-footprints', text: 'Needs a step' } }[this.done() ? '' : qu.route?.kind] || null;
    },
    answerers(n) { return [...new Map(this.answersFor(n).map((a) => [a.chip.key, a.chip])).values()]; },
    waits(qu) {
      if (this.done()) return false;
      if (this.openCalls().some((c) => c.qs.includes(qu.n))) return true;
      if (this.ownerNext() && window.InquiryRecords.questionRefs(this.rec.next.next).includes(qu.n)) return true;
      const st = window.InquiryRecords.questionState(this.rec, qu.n, (p) => this.merged(p));
      return qu.route?.kind === 'owner' && !['decided', 'landed'].includes(st);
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
      clearTimeout(seenTimer);
      seenTimer = setTimeout(() => {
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
      const leaf = window.RepoAddress.branch(p.repo, '', p.n);
      return `<span class="inline-flex items-center gap-1 rounded-full border border-base-300 px-2 py-px text-sm" data-pr="${esc(p.repo + '#' + p.n)}">`
        + `<a href="${esc(this.prUrl(p))}" target="_blank" rel="noopener" class="inline-flex cursor-pointer items-center gap-1 hover:text-primary" data-title-tip="${esc(tip)}">`
        + `<i class="ph ${st.icon} ${st.cls}"></i><span class="font-mono">${esc(name)}</span>${st.label ? `<span class="text-xs ${st.cls}">${st.label}</span>` : ''}</a>`
        + `<a href="${esc(leaf)}" target="_blank" rel="noopener" class="cursor-pointer text-base-content/50 hover:text-primary" data-title-tip="The branch page" aria-label="The branch page"><i class="ph ph-leaf"></i></a></span>`;
    },
    callList() { return this.rec.calls.map((id) => this.calls[id]).filter(Boolean).sort((a, b) => b.open - a.open); },
    relStatus(id) { return this.related[id] ? window.InquiryRecords.markOf(this.related[id].status) : { icon: 'ph-seal-question', cls: 'text-base-content/40' }; },

    // ── The timeline ──────────────────────────────────────────────────────
    events() {
      const rec = this.rec, prs = this.prs;
      void this.metaRev;
      if (!rec) return [];
      const out = [];
      if (rec.front.opened) out.push({ date: rec.front.opened, time: '', kind: 'opened', html: 'Opened', dim: true, ord: 0 });
      // The Next the band above shows is not repeated on its own entry.
      const live = isDone(rec.status) ? -1 : rec.next?.at;
      rec.log.forEach((l, i) => out.push({ date: l.date, time: l.time, kind: 'log', last: i === rec.log.length - 1, html: this.rich(l.text), next: l.same || i === live ? '' : l.next, live: i === live, ord: 3 + i / 1000 }));
      for (const p of rec.positions) {
        const qs = p.qs.length ? this.qsText(p.qs) : '';
        out.push({ date: p.date, time: p.time, kind: 'position', chip: this.whoChip(p), html: 'took a position' + (qs ? ' on ' + qs : ''), ord: 2 });
      }
      // Each taking-part session's start, with the ask that opened it, from
      // the sessions index: the turns the record's own log does not carry. A
      // session that started before the record opened (a standing session)
      // has no start inside the inquiry's life and adds nothing.
      for (const p of this.people()) {
        const row = meta.index[p.key];
        const at = String(row?.started || '');
        if (!row || !at || at.slice(0, 10) < rec.front.opened) continue;
        const ask = this.askOf(row.ask);
        out.push({ date: at.slice(0, 10), time: at.slice(11, 16), kind: 'session', chip: p, dim: true,
                   html: 'started' + (ask ? ': <span class="text-base-content/70">' + esc(clip(ask, 140)) + '</span>' : ''), ord: 0.5 });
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
      if (rec.front.closed && isDone(rec.status)) out.push({ date: rec.front.closed, time: '', kind: 'closed', html: this.status().label, ord: 9 });
      return out.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || b.ord - a.ord);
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
      const days = [];
      for (const e of this.events()) {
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
      return days;
    },

    // ── The reader's moves ────────────────────────────────────────────────
    // The tabs in the head.
    flairs() {
      return [
        this.solo() ? { key: 'questions', label: 'Overview', icon: 'ph-article', n: '' } : { key: 'questions', label: 'Questions', icon: 'ph-seal-question', n: this.rec.questions.length },
        ...(this.wide && this.table().authors.length > 1 ? [{ key: 'compare', label: 'Compare answers', icon: 'ph-table', n: '' }] : []),
        { key: 'timeline', label: 'Timeline', icon: 'ph-clock-counter-clockwise', n: this.events().length || '', fresh: !!this.seen && this.moved().items.length > 0 },
        { key: 'sessions', label: 'Sessions', icon: 'ph-users-three', n: this.people().length || '' },
        // A record kept as data has no text of its own: the other tabs hold all of it.
        ...(this.rec.isData ? [] : [{ key: 'record', label: 'Record', tip: this.opts.reader ? 'The record, to read or edit' : '', icon: 'ph-file-text', n: '' }]),
      ];
    },
    setPane(p) {
      this.pane = p;
      if (!this.solo()) this.part = '';
      if (p === 'record') this.$nextTick(() => this.renderRecord());
      this.opts.onState?.({ pane: p === 'questions' ? '' : p });
    },
    // A part's panel is a panel-tip of what opened it (kits/panel-tip.js), which
    // gives its place and its ways out. It stands inside the frame, so the kit's
    // guards against a scroll are off, and its place on the screen is written as
    // one in the frame. It is placed again when the frame's size changes.
    openPart(key, el) { from = el; this.pane = 'questions'; this.part = key; },
    closePart() { this.part = ''; },
    placePart() {
      const { part, fit, across } = this;
      this.$nextTick(() => {
        const frame = host.querySelector('[data-part=frame]');
        const el = from?.isConnected && frame?.contains(from) ? from : frame?.querySelector('[data-row="' + part + '"], [data-part=parts]');
        if (!el || !across) return;
        const f = frame.getBoundingClientRect(), a = el.getBoundingClientRect(), under = f.top + fit - a.bottom - 12;
        // An opener too near the foot gives the panel the room above it.
        const over = under < PART_LOW && a.top - f.top > under;
        const high = Math.min(PART_HIGH, over ? a.top - f.top - 12 : under);
        const at = window.PanelTip.place(el, null, { gutter: 8, width: Math.min(PART_WIDE, f.width - 16), maxHeight: high });
        this.partBox = `left:${at.left - f.left}px;width:${at.width}px;max-height:${high}px;` + (over ? `bottom:${f.bottom - a.top + 4}px` : `top:${a.bottom - f.top + frame.scrollTop + 4}px`);
      });
    },
    wirePart(el) {
      tip?.detach();
      tip = window.PanelTip.wire(el, { onClose: () => this.closePart(), except: ['[data-part=parts] [data-row]', '[data-part=goal-line]'], stale: false, label: 'inquiry part' });
    },
    // An entry whole, at its place in the Timeline: the one that gives the
    // step, or the record's last words.
    openNext() { this.timelineAt('[data-next-entry]'); },
    wholeNote() { this.timelineAt('[data-last-log]'); },
    timelineAt(sel) {
      this.setPane('timeline');
      this.$nextTick(() => requestAnimationFrame(() => host.querySelector(sel)?.scrollIntoView({ block: 'start' })));
    },
    plainTitle(qu) { return this.inl(qu.title || 'Question ' + qu.n); },
    movedHtml() {
      const m = this.moved();
      return `<span class="font-medium">${esc(m.label)}</span>` + (m.items.map((x) => `<span class="inline-flex items-center gap-1"><i class="ph ${x.icon} ${x.cls}"></i><span class="tabular-nums">${x.n}</span> ${esc(x.word)}</span>`).join('') || '<span class="text-base-content/60">nothing new</span>');
    },
    // The session that keeps the record, as a link to its conversation.
    talkHtml(label = '') {
      const k = this.keeper();
      return k?.claude ? `<a href="${esc(k.claude)}" target="_blank" rel="noopener" data-title-tip="${esc('Reply in ' + k.label)}" class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-field border border-base-300 bg-base-100 px-2.5 py-1 text-base text-base-content no-underline! hover:border-primary hover:text-primary"><i class="ph ph-armchair flex-none"></i><span class="truncate">${esc(label || k.label)}</span><i class="ph ph-arrow-square-out flex-none"></i></a>` : '';
    },
    // The list's rows, in the order they stand: the questions, then the
    // record's other parts that hold anything.
    parts() {
      const r = this.rec, calls = this.callList().length;
      return [
        { key: 'goal', label: 'Goal', icon: 'ph-target', n: '', on: r.goal || r.intro || r.standing },
        { key: 'prior', prop: 'prior', label: 'Prior discussion', icon: 'ph-quotes', n: '', on: r.prior },
        { key: 'other', prop: 'background', label: 'More background', icon: 'ph-article', n: r.other?.length, on: r.other?.length },
        { key: 'positions', label: 'Positions', icon: 'ph-chat-centered-text', n: r.positions.length, on: r.positions.length },
        { key: 'whole', prop: 'general', label: 'General', icon: 'ph-chats', n: this.unplaced().length, on: this.unplaced().length },
        { key: 'decisions', prop: 'decisions', label: 'Decisions', icon: 'ph-gavel', n: r.decisions.length + calls, on: r.decisions.length + calls },
        { key: 'landing', prop: 'landing', label: 'Landing', icon: 'ph-git-merge', n: r.landing.length, on: r.landing.length },
        { key: 'related', prop: 'related', label: 'Related', icon: 'ph-files', n: r.related.length, on: r.related.length },
        { key: 'research', prop: 'research', label: 'Research', icon: 'ph-flask', n: this.studies().length, on: this.studies().length },
        { key: 'backlinks', prop: 'backlinks', label: 'Linked from', icon: 'ph-arrow-elbow-down-left', n: this.backlinks?.length || 0, on: this.backlinks?.length || this.backlinksErr },
      ].filter((p) => p.on);
    },
    partOf(key) { return this.parts().find((p) => p.key === key); },
    // The Goal stands in the head, and each question's row and card name the
    // sessions that answered it.
    iconParts() { return this.parts().filter((p) => p.key !== 'goal' && p.key !== 'positions'); },
    // What is open: { key, qu }. A wide page always has a row open, the first
    // question that waits on the owner, else the first not yet decided. A
    // record with no questions has a part open at every width.
    at() {
      if (this.part && this.solo()) return { key: this.part, qu: null };
      const qs = this.rec?.questions || [], hit = qs.find((x) => x.n === this.q);
      if (hit) return { key: 'q' + hit.n, qu: hit };
      if (this.solo()) {
        const has = this.parts().map((p) => p.key);
        return { key: ['positions', 'prior', 'goal'].find((k) => has.includes(k)) || has[0] || '', qu: null };
      }
      if (!this.wide) return { key: '', qu: null };
      const qu = qs.find((x) => this.waits(x)) || qs.find((x) => !this.settled(x)) || qs[0];
      return qu ? { key: 'q' + qu.n, qu } : { key: '', qu: null };
    },
    // A record with no questions: a seed, or one that only gathers positions.
    solo() { return !!this.rec && !this.rec.questions.length; },
    // One row's card: a question's number, or a part's name.
    cardOf(key) {
      const n = /^q(\d+)$/.exec(key), qu = n ? this.rec?.questions.find((x) => x.n === +n[1]) || null : null;
      return { key: n && !qu ? '' : key, qu };
    },
    // A row of a record with questions is open.
    opened() { return !!this.at().key && !this.solo(); },
    listOnly() { return !this.opened(); },
    // On a phone, a frame too low to hold the list and a card (a strip card's)
    // gives the open card the whole of it.
    fills() { return this.opened() && this.short && !this.wide; },
    rows() { return this.solo() ? this.parts().map((p) => ({ key: p.key })) : this.rec.questions.map((x) => ({ key: 'q' + x.n, n: x.n })); },
    step(d) { const r = this.rows(), to = r[r.findIndex((x) => x.key === this.at().key) + d]; if (to) this.open(to); },
    // `n` is a question's number, which can be 0.
    // On a phone, opening a row and opening it out are each a step the phone's
    // Back undoes; the Inquiries view keeps its own history.
    open({ n = null, key = '' }) {
      const first = !this.wide && !this.solo() && this.q === null;
      if (first) this.stepTo({ inquiryRow: true });
      this.q = n; this.part = n !== null ? '' : key; this.pane = 'questions';
      this.opts.onState?.({ q: String(n ?? ''), pane: '' });
    },
    // The open row, kept in view in the list where the list shows.
    rowInView() {
      const at = this.at().key;
      if (at && !this.fills()) host.querySelector('[data-row="' + at + '"]')?.scrollIntoView?.({ block: 'nearest' });
    },
    stepTo(step) { if (!this.opts.inView && /^https?:$/.test(location.protocol)) history.pushState({ ...(history.state || {}), ...step }, '', location.href); },
    shut() { this.q = null; this.part = ''; this.opts.onState?.({ q: '' }); },
    back() { if (history.state?.inquiryRow) history.back(); else this.shut(); },

    // ── The cards ─────────────────────────────────────────────────────────
    keys() { return this.rows().map((x) => x.key); },
    openKey(key) { const n = this.cardOf(key).qu?.n; this.open(n === undefined ? { key } : { n }); },
    drawCard(key, el, full = false) {
      el.innerHTML = cardHtml(key, full);
      window.Alpine.addScopeToNode(el, {}, host);
      window.Alpine.initTree(el);
    },
    sizeCard(el, say) {
      const read = () => say(el.clientWidth);
      new ResizeObserver(read).observe(el);
      read();
    },
    // The strip beside the list. The component keeps the selection: a tap sets
    // it and the strip follows, and a swipe sets it through onPick.
    mountCards(root) {
      this.dropCards();
      shown = this.at().key; built = this.keys().join();
      strip = window.linkedSwiper.attach({
        root, list: root.querySelector('[data-part=questions]'), detail: root.querySelector('[data-part=detail]'),
        ids: () => this.keys(), sel: () => this.at().key, noun: 'section',
        dragSplitter: 'inquiry-list', stackBelow: WIDE, listMax: 'max-h-[min(var(--list-high),22rem)]',
        slideScroll: false, keepDrawn: true,
        head: ({ i, n, tight, id }) => this.cardHead(id, i, n, tight),
        body: (key, el) => { this.drawCard(key, el); },
        release: (i, el) => { el.replaceChildren(); },
        onPick: (key, via) => { if (via !== 'swipe' && via !== 'step') return; shown = key; this.openKey(key); },
        deck: () => this.openDeck(),
      });
      follow = window.Alpine.effect(() => {
        const key = this.at().key, keys = this.keys();
        if (!strip || !this.rec || this.solo()) return;
        if (keys.join() !== built) { built = keys.join(); shown = key; strip.mount(); }
        else if (key && key !== shown) { shown = key; strip.show(key); }
        else strip.paint();
        const i = keys.indexOf(key);
        if (deck && i >= 0 && deck.deck.active() !== i) deck.deck.go(i, 'instant');
        this.$nextTick(() => this.rowInView());
      });
    },
    dropCards() {
      if (follow) window.Alpine.release(follow);
      strip?.destroy();
      strip = follow = null;
    },
    cardTitle(key) {
      const qu = this.cardOf(key).qu;
      return qu ? this.plain(qu.title || 'Question ' + qu.n) : this.parts().find((p) => p.key === key)?.label || '';
    },
    // The strip's standard head, counted among all the cards as the deck and the
    // arrows count, with the question's state and, on a phone, Close.
    cardHead(key, i, n, tight) {
      if (!key) return '';
      const qu = this.cardOf(key).qu, st = qu && this.qstate(qu.n);
      return window.linkedSwiper.head({ title: this.cardTitle(key) }, i, n, 'section', { prop: 'question-title',
        deck: true, tight, wrap: true,
        after: window.InquiryRecords.stateBadge(st),
        beside: qu && !tight && this.waits(qu) ? this.callsFor(qu.n).map((c) => this.callHtml(c)).join('') : '',
      }) + (this.wide ? '' : '<button type="button" class="btn btn-ghost btn-sm btn-square flex-none" aria-label="Close" data-part="panel-close"><i class="ph ph-x text-lg"></i></button>');
    },
    // The same cards full screen. Where the deck is left, the list and the strip are.
    openDeck() {
      const keys = this.keys(), start = Math.max(0, keys.indexOf(this.at().key));
      const mark = (i) => {
        const qu = this.cardOf(keys[i]).qu;
        return { title: this.cardTitle(keys[i]), subtitle: qu ? window.InquiryRecords.stateWord(this.qstate(qu.n)) : '', icon: qu ? 'ph-seal-question' : this.parts().find((p) => p.key === keys[i])?.icon };
      };
      const name = (i) => { const m = mark(i); deck.setTitle(m.title); deck.setSubtitle([m.subtitle, this.rec.title].filter(Boolean).join(' · ')); deck.setIcon(m.icon); };
      deck = window.swipeDeck.open({
        count: keys.length, start, ...mark(start), subtitle: '', slideScroll: false, innerClass: 'w-full',
        index: (i) => ({ ...mark(i), }),
        render: (i, slide) => { this.drawCard(keys[i], slide, true); },
        onSlide: (i) => { if (!deck) return; name(i); if (this.at().key !== keys[i]) this.openKey(keys[i]); },
        // The entry gone back to may name the question the deck opened on.
        onClose: () => { deck = null; this.opts.onState?.({ q: String(this.q ?? '') }); },
      });
      name(start);
      this.markSessions(deck.el);
    },
    pick(n) { this.open({ n }); },
    whole(i, el = null) {
      if (this.solo()) this.open({ key: 'positions' });
      else { if (deck) { el = null; deck.close(); } this.openPart('positions', el); }
      let tries = 20;
      const find = () => {
        const el = host.querySelector('[data-position="' + i + '"]');
        if (el) el.scrollIntoView({ block: 'start' }); else if (tries--) setTimeout(find, 30);
      };
      this.$nextTick(find);
    },
    // "question 4", "questions 1 to 5", "questions 2, 4 and 7"
    qsText(qs) {
      if (qs.length === 1) return 'question ' + qs[0];
      const run = qs.length > 2 && qs.every((n, i) => !i || n === qs[i - 1] + 1);
      return 'questions ' + (run ? qs[0] + ' to ' + qs.at(-1) : qs.slice(0, -1).join(', ') + ' and ' + qs.at(-1));
    },
    qRefs(qs) { return qs.filter((n) => this.rec.questions.some((x) => x.n === n)); },
    allPositions() { return this.rec.positions.map((p, i) => ({ ...p, i, chip: this.whoChip(p) })).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.i - a.i); },
   };
  }));
})();
