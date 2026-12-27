// alpineComponents/idea-board.js — one idea board from the design-sprint
// skill's phase 2 (a Crazy 8s round), read from JSON. The address grammar, the
// board's fields and the rules a sketch follows are in docs/idea-board.md.
//
// One component, two hosts:
//
//   pages/idea-board.html    x-data="ideaBoard()"      its own window; the
//                            address is the page's (#src= or #gh=, #gz=, #user-call=),
//                            and with none it draws pages/demos/idea-board.json
//   the app's Program view   x-data="ideaBoard(cfg)"   in a takeover over the
//                            content program, cfg from program.js:
//     cfg.param(k)   the address's src, gh, gz or user-call value, or ''
//     cfg.framed     true: the takeover's header names the board, so the
//                    board's own header keeps only its controls
//     cfg.demo       the sample to draw with no address, or null for none
//     cfg.loaded(B)  the board, once read, for the takeover's title
//
// The body is a linked swiper (data/ui-units codes.csv): the list on top, a
// strip of cards below, and the full-screen deck the strip expands into, all
// three moved by sync(). The brief opens the strip as a card of its own, as the
// selection closes it; the header's Brief button selects it, so the list holds
// only the ideas and the selection (named Proposed on screen, since the
// reader's own choice is what the stars pick), and no dialog hides the brief (html-style
// rule 12). An SVG sketch renders as an image, so it cannot run script and its
// marker ids cannot collide; an HTML sketch renders inline, cleaned first.
// Picks and notes stay in this browser, keyed by the board's address without
// its ref. They leave as text through Copy, and through Send when the board is
// opened on a pick call (user-call); docs/idea-board.md (Returning picks)
// states what Send writes.
//
// Each idea is one card: its commentary, a short and qualified discussion of
// what the option brings, then its sketch, then the reader's star and note. The
// strip's header and the deck's subtitle name the card in view, so the card
// spends no room on its own title. docs/idea-board.md (Cards) states the rest.
//
// Registers at once where Alpine is already running, as user-call-form.js
// does, since the app loads this file when a board is first opened.
// window.IdeaBoard marks the file as run, so a host that loads it again does
// not register the component twice.
(() => {
  if (window.IdeaBoard) return;
  window.IdeaBoard = { loaded: true };
  const TEMPLATE = `<div class="@container h-full min-h-0 flex flex-col">

  <header class="bg-base-100 border-b border-base-300 px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
    <i x-show="!framed" class="ph ph-squares-four text-xl text-primary"></i>
    <!-- Narrower than 32rem the name takes a line of its own, above the controls. -->
    <div x-show="!framed" class="min-w-0 flex-1 @max-lg:basis-[calc(100%-2.5rem)]">
      <h1 class="font-semibold text-lg truncate" x-text="B ? B.title : 'Idea board'"></h1>
      <div class="text-xs truncate" x-text="B?.subject"></div>
    </div>
    <template x-if="B">
      <div class="ml-auto flex items-center gap-1">
        <!-- The brief is the strip's first card; this button selects it, pressed while it is in view. -->
        <button class="btn btn-sm gap-1" :class="cur === 0 ? 'btn-active' : 'btn-ghost'" @click="sync(0, 'header')" :aria-pressed="cur === 0" aria-label="Brief" data-title-tip="Background and method">
          <span class="text-sky-700" x-html="mark('background', 18)"></span><span>Brief</span>
        </button>
        <button class="btn btn-ghost btn-sm gap-1 tabular-nums min-w-36 justify-start" @click="copy()" :disabled="!hasAnswer" aria-label="Copy picks and notes" data-title-tip="Copy picks and notes">
          <i class="ph text-lg" :class="copied ? 'ph-check' : 'ph-copy'"></i><span x-text="copyLabel"></span>
        </button>
        <!-- The call form's answer button: ghost, tinted with the primary colour, as the image board's is.
             Shown where a call is there to answer; on any other board Copy is the one way out. -->
        <button x-show="call" @click="send()" :disabled="!canSend" :aria-label="sendTip" :data-title-tip="sendTip"
                class="btn btn-sm btn-ghost gap-1 min-w-28 justify-start border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15 disabled:opacity-40">
          <i class="ph text-lg" :class="sending ? 'ph-spinner animate-spin' : sentNow ? 'ph-check' : 'ph-paper-plane-tilt'"></i><span x-text="sendLabel"></span>
        </button>
      </div>
    </template>
  </header>

  <div x-show="err" class="px-4 py-3 text-error" x-text="err"></div>

  <!-- The list on top, kept in step with the strip below and with the deck the strip expands into -->
  <template x-if="B">
    <main data-pattern="linked-swiper" class="flex-1 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] min-h-0 min-w-0">
      <!-- The row in view is the list's one tab stop (roving tabindex), and listKey moves through the grid the
           list lays out. The brief is not a row: the header's Brief button selects it.
           The height is a whole number of 65px rows and half of one more, so a list that goes on is cut
           through a row and never ends on an edge. -->
      <ol x-ref="list" role="listbox" aria-label="Concepts" data-part="list" @keydown="listKey($event)"
          class="max-h-[calc(round(down,38dvh,65px)+2rem)] overflow-y-auto [scrollbar-gutter:stable] border-b border-base-300 grid grid-cols-[minmax(0,1fr)] @lg:grid-cols-2 @4xl:grid-cols-3 content-start">
        <template x-for="(d, i) in B.ideas" :key="d.n">
          <li role="option" data-part="item" :aria-selected="cur === i + 1 ? 'true' : 'false'" :tabindex="tab(i + 1)" @click="sync(i + 1, 'list'); $el.focus({ preventScroll: true })"
              class="cursor-pointer grid gap-x-3 items-center px-3 py-2 border-b border-base-200"
              :class="[row(i + 1), thumbs ? 'grid-cols-[4rem_minmax(0,1fr)_auto] @4xl:grid-cols-[10rem_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]']">
            <template x-if="thumbs"><span class="h-12 @4xl:h-24 grid place-items-center overflow-hidden"><img :src="d.src" alt="" class="max-h-12 @4xl:max-h-24 w-auto bg-white"></span></template>
            <span class="grid min-w-0 gap-0.5">
              <span class="font-semibold truncate flex items-center gap-2"><span x-html="chip(d.n)"></span><span class="truncate" x-text="d.title"></span></span>
              <span class="text-xs truncate flex items-center gap-1.5">
                <span :class="kindText(d.kind)" x-text="d.kind"></span>
                <template x-if="role(d.n)"><span class="flex items-center gap-0.5 text-emerald-600"><i class="ph" :class="role(d.n) === 'base' ? 'ph-anchor-simple' : 'ph-plus'"></i><span x-text="role(d.n) === 'base' ? 'base' : 'graft'"></span></span></template>
              </span>
            </span>
            <!-- Out of the tab order: the row is the list's one tab stop, and its card carries the same star. -->
            <button type="button" tabindex="-1" @click.stop="toggle(d.n); paint(d.n)" class="btn btn-ghost btn-square btn-sm @max-lg:size-11" :aria-pressed="picked(d.n)" :aria-label="'Pick ' + d.title">
              <i class="ph text-xl" :class="picked(d.n) ? 'ph-fill ph-star text-amber-500' : 'ph-star'"></i></button>
          </li>
        </template>
        <li role="option" data-part="item" :aria-selected="cur === last ? 'true' : 'false'" :tabindex="tab(last)" @click="sync(last, 'list'); $el.focus({ preventScroll: true })"
            class="cursor-pointer grid gap-x-3 items-center px-3 py-2 border-b border-base-200"
            :class="[row(last), thumbs ? 'grid-cols-[4rem_minmax(0,1fr)] @4xl:grid-cols-[10rem_minmax(0,1fr)]' : 'grid-cols-[auto_minmax(0,1fr)]']">
          <span class="justify-self-center text-emerald-600" x-html="mark('conclusion', 26)"></span>
          <span class="grid min-w-0 gap-0.5">
            <span class="font-semibold">Proposed</span>
            <span class="flex items-center gap-1 text-xs" x-html="B.selection.pick.concat(B.selection.grafts.map(([n]) => n)).map(n => chip(n, true)).join('<i class=&quot;ph ph-plus&quot;></i>')"></span>
          </span>
        </li>
      </ol>

      <section x-ref="detail" data-part="detail" class="grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] min-h-0 min-w-0">
        <div class="flex items-center gap-1 pl-4 pr-3 py-1.5 border-b border-base-200">
          <span class="min-w-0 flex-1 flex items-center gap-2">
            <span x-show="cur === 0" class="shrink-0 text-sky-700" x-html="mark('background', 18)"></span>
            <span x-show="cur === last" class="shrink-0 text-emerald-600" x-html="mark('conclusion', 18)"></span>
            <span x-show="cur > 0 && cur < last" class="shrink-0" x-html="cur > 0 && cur < last ? chip(at(cur).n) : ''"></span>
            <span class="font-semibold truncate" x-text="label(cur)"></span>
          </span>
          <button class="btn btn-ghost btn-sm btn-square" @click="sync(Math.max(0, cur - 1), 'list')" aria-label="Previous"><i class="ph ph-caret-left text-lg"></i></button>
          <button class="btn btn-ghost btn-sm btn-square" @click="sync(Math.min(count - 1, cur + 1), 'list')" aria-label="Next"><i class="ph ph-caret-right text-lg"></i></button>
          <button class="btn btn-ghost btn-sm btn-square" @click="expand()" aria-label="Swipe through these, full screen" data-title-tip="Swipe through these, full screen"><i class="ph ph-cards-three text-lg"></i></button>
        </div>
        <div x-ref="track" class="min-h-0 min-w-0 h-full"></div>
      </section>
    </main>
  </template>
</div>`;

  const img = s => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(/xmlns=/.test(s) ? s : String(s).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
  // An HTML sketch is drawn inline, so it can use the page's Tailwind and
  // Phosphor; whatever could run, or send what is typed elsewhere, goes first.
  const clean = html => window.DOMPurify.sanitize(html, { FORBID_TAGS: ['form', 'style'] });
  // An idea's number goes into markup and selectors, so a board whose numbers
  // are not numbers is not drawn.
  const board = B => {
    const num = n => { if (!Number.isInteger(+n) || n === '') throw new Error('An idea of this board is numbered ' + JSON.stringify(n)); return +n; };
    return { ...B, ideas: B.ideas.map(d => ({ ...d, n: num(d.n) })),
      selection: { ...B.selection, pick: B.selection.pick.map(num), grafts: B.selection.grafts.map(([n, w]) => [num(n), w]) } };
  };
  // A commentary's formatting: paragraphs at blank lines, line breaks kept,
  // the marks markdownHtml.line reads, everything else escaped.
  const prose = t => String(t || '').trim().split(/\n\s*\n/).map(p => '<p>' + window.markdownHtml.line(p, { code: 'rounded bg-base-200 px-1 font-mono text-[0.9em]' })
    .replace(/\n/g, '<br>') + '</p>').join('');
  const tokenNow = () => window.GH.token();
  // The page's own address, read when the host passes no param(): the hash first, then the query.
  const locParam = k => new URLSearchParams(location.hash.slice(1)).get(k) || new URLSearchParams(location.search).get(k);
  // Each of the four principal differences the design-sprint skill names keeps one color, on an idea's
  // number wherever the number shows (html-style rule 9); any other kind stays neutral. Green is kept for
  // the board's own selection and amber for the reader's stars, so no kind takes either.
  const KIND_TONE = {
    'information structure': ['bg-sky-100', 'text-sky-800'],
    'explanatory mechanism': ['bg-violet-100', 'text-violet-800'],
    'metaphor': ['bg-rose-100', 'text-rose-800'],
    'borrowed form': ['bg-orange-100', 'text-orange-800'],
  };
  const tone = kind => KIND_TONE[String(kind || '').toLowerCase()] || ['bg-base-200', 'text-base-content'];
  // A note box: a plain textarea with a microphone at its right, as a
  // dictation control sits at the end of the field it fills, and `lead` (an
  // idea card's star) at its left. The microphone always shows, crossed out
  // where the browser has no speech recognizer, so its absence is never
  // mistaken for a page that has not updated. note() wires both.
  const NO_SR = 'This browser has no speech recognizer. On a phone, the keyboard\'s microphone dictates into the box.';
  const noteBox = (ph, lead = '') => `<div class="grid ${lead ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'} gap-x-2 items-start">
      ${lead ? `<div class="flex flex-col">${lead}</div>` : ''}
      <textarea data-note class="textarea w-full text-base" rows="3" placeholder="${ph}"></textarea>
      <button type="button" data-mic class="btn btn-ghost btn-square text-xl"></button>
      <p data-heard class="hidden ${lead ? 'col-start-2' : 'col-start-1'} mt-1 text-sm text-sky-700 italic" aria-live="polite"></p>
    </div>`;

  const register = () => Alpine.data('ideaBoard', (cfg = null) => ({
    template: TEMPLATE,
    framed: !!cfg?.framed,
    B: null, addr: '', err: '', cur: 0, copied: false, picks: [], notes: {}, strip: null, deck: null,
    call: null, callAt: null, answers: [], sent: null, sending: false,
    // Slide 0 is the brief, 1 to n the ideas, and the last the selection.
    get count() { return this.B.ideas.length + 2; },
    get last() { return this.B.ideas.length + 1; },
    at(i) { return this.B.ideas[i - 1]; },
    // Rows carry a thumbnail only when every sketch is an SVG one.
    get thumbs() { return this.B.ideas.every(d => d.src); },
    // Keyed by the board, not the call, so picks made on the board's own link
    // are still there when it is opened on a call.
    get key() { return 'idea-board:' + (this.addr.replace(/@[^:]*/, '') || this.B.title); },

    param(k) { return cfg?.param ? (cfg.param(k) || '') : locParam(k); },
    // The kits the board draws with, each loaded only where the host has not.
    async deps() {
      const g = window.gh;
      if (!window.GzPayload) await g.load('kits/gz-payload.js');   // the #gz= codec
      if (!window.swipeDeck) await g.load('kits/swipe-deck.js');
      if (!window.GuideRender) await g.load('kits/guide-render.js');
      await window.GuideRender.needMarked();   // DOMPurify, for an HTML sketch
      if (!window.UserCalls) await g.load('kits/user-calls.js');
      if (!window.CallMarks) await g.load('kits/call-marks.js');   // book, bulb, speech bubble, stamp
      if (!window.Dictate) await g.load('kits/dictate.js');        // the note box's microphone
      if (!window.CallAnswer) await g.load('kits/call-answer.js');   // postAnswer and prOf, for a pick call
    },

    async init() {
      window.mountTemplate(this);
      try { await window.__job('Idea board', { cause: 'arrival' }, async () => { await this.deps(); this.B = board(await this.read()); }); }
      catch (e) { this.err = e.message; return; }
      cfg?.loaded?.(this.B);
      for (const d of this.B.ideas) {
        const svg = /^\s*<svg/i.test(d.sketch);
        d.src = svg ? img(d.sketch) : '';
        d.html = svg ? '' : clean(d.sketch);
      }
      // The reader starts from the latest answer sent to the call, or from what
      // this browser kept where that is newer: picks changed and not sent.
      let kept = null;
      try { kept = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { /* what cannot be read starts again */ }
      if (this.sent && !(kept?.at > this.sent.at)) {
        this.picks = (this.sent.picks || []).map(x => x.n);
        this.notes = Object.fromEntries((this.sent.notes || []).map(x => [x.n ?? 'selection', x.note]));
      } else if (kept) { this.picks = kept.picks || []; this.notes = kept.notes || {}; }
      this.picks = this.picks.filter(n => this.idea(n));
      this.$watch('picks', () => this.save()); this.$watch('notes', () => this.save());
      this.$nextTick(() => {
        this.strip = swipeDeck.core(this.count, (i, el) => this.render(i, el), {
          innerClass: 'w-full', keys: this.$refs.detail, behavior: 'instant',
        });
        this.$refs.track.append(this.strip.track);
        this.strip.onSlide(i => this.sync(i, 'strip'));
      });
    },
    destroy() { this.dict?.h.stop(); this.strip?.destroy?.(); },
    async read() {
      const gz = this.param('gz'), callSpec = this.param('user-call');
      let spec = this.param('src') || this.param('gh');
      if (callSpec) {
        const c = window.RepoAddress.parse(callSpec);
        if (!c) throw new Error('#user-call= reads owner/repo[@ref]:path, and this is not one: ' + callSpec);
        const g = new GH({ token: tokenNow(), repo: c.repo, ...(c.ref ? { ref: c.ref } : {}) });
        // A closed call has moved to user-calls/closed/, and its board still opens.
        let path = c.path;
        try { const f = await window.UserCalls.readAt(g, c.path, GH.FRESH); this.call = JSON.parse(f.text); path = f.path; }
        catch (e) { throw new Error(`Could not read the call ${callSpec}${tokenNow() ? '' : ' without a stored GitHub token'}: ${window.GH.why(e)}`); }
        this.callAt = { ...c, path, answers: window.CallAnswer.logPath(this.call, path) };
        spec = this.call.board?.ideas;
        if (!spec) throw new Error('The call ' + callSpec + ' names no idea board (board.ideas)');
        try { this.answers = await window.UserCalls.answersAt(g, path, GH.FRESH); this.sent = this.answers.at(-1) || null; }
        catch (e) { this.err = 'Could not read the answers: ' + window.GH.why(e); }
      }
      if (gz) {
        return window.GzPayload.decodeJson(gz);
      }
      if (spec) {
        const a = window.RepoAddress.parse(spec);
        if (!a) throw new Error('#src= reads owner/repo[@ref]:path, and this is not one: ' + spec);
        this.addr = spec;
        try { return JSON.parse((await new GH({ token: tokenNow(), repo: a.repo, ...(a.ref ? { ref: a.ref } : {}) }).get(a.path)).text); }
        catch (e) { throw new Error(`Could not read ${spec}${tokenNow() ? '' : ' without a stored GitHub token'}: ${window.GH.why(e)}`); }
      }
      const demo = cfg ? cfg.demo : 'demos/idea-board.json';
      const r = demo ? await fetch(demo) : { ok: false };
      if (!r.ok) throw new Error('No board. Address one with #src=owner/repo@ref:path or #gz=…');
      return r.json();
    },

    save() {
      try { localStorage.setItem(this.key, JSON.stringify({ picks: this.picks, notes: this.notes, at: new Date().toISOString() })); }
      catch (e) { this.err = 'Your picks and notes are not kept in this browser: copy or send them before you leave.'; }
    },
    idea(n) { return this.B.ideas.find(d => d.n === n); },
    label(i) { return i === 0 ? 'Brief' : i === this.last ? 'Proposed' : this.at(i).title; },
    picked(n) { return this.picks.includes(n); },
    toggle(n) { this.picks = this.picked(n) ? this.picks.filter(x => x !== n) : [...this.picks, n].sort((a, b) => a - b); },
    // What the board's own selection made of idea n: 'base', the graft's text, or ''.
    role(n) {
      const S = this.B.selection;
      if (S.pick.includes(n)) return 'base';
      return (S.grafts.find(([g]) => g === n) || [])[1] || '';
    },

    // A board whose ideas have encounter and helps in place of commentary
    // (docs/prototypes/md-edit-ideas.json, a write-once record) is read with
    // the two joined as its commentary.
    commentary(d) { return d.commentary != null ? d.commentary : [d.encounter, d.helps].filter(Boolean).join('\n\n'); },
    // [label, text] pairs: the brief's Background and Methodology. A brief of
    // result and musts[] (docs/prototypes/md-edit-ideas.json again) is one
    // unlabelled paragraph: the result, then what a concept must show.
    get briefParts() {
      const b = this.B.brief || {};
      if (b.background || b.methodology) return [['Background', b.background], ['Methodology', b.methodology]].filter(([, t]) => t);
      const musts = (b.musts || []).map(m => /^.[a-z]/.test(m) ? m.charAt(0).toLowerCase() + m.slice(1) : m);
      return [[null, [b.result, musts.length ? 'A concept must show ' + musts.join('; ') + '.' : ''].filter(Boolean).join(' ')]];
    },
    mark(kind, size = 16) { return window.CallMarks ? window.CallMarks.svg(kind, { size }) : ''; },

    kindText(kind) { return tone(kind)[1]; },
    // An idea's number on its kind's color, in the list, the card header and the selection. In the
    // Selection row (small) the number of the idea in view is ringed, so the idea and its place in the
    // board's selection mark together (html-style rule 16).
    chip(n, small = false) {
      const ring = small && this.cur > 0 && this.cur < this.last && this.at(this.cur).n === n ? ' ring-2 ring-[var(--color-primary)]' : '';
      return `<span class="inline-grid place-items-center ${small ? 'min-w-5 h-5' : 'min-w-6 h-6'} px-1 rounded-md text-xs font-semibold tabular-nums ${tone(this.idea(n)?.kind).join(' ')}${ring}">${n}</span>`;
    },

    // The deck's subtitle names the card in view, as the strip's header does.
    deckSub() { const i = this.cur; return i > 0 && i < this.last ? i + ' ' + this.at(i).title : this.label(i); },

    // One move, from the list, the strip or the expanded deck, reaches the other two.
    // Left and Right step one item; Up and Down step one row of the grid the list lays out (one column on a
    // phone, up to three on a wide screen); Home and End go to the ends. The list holds slides 1 to last, so
    // from the brief any key lands on the first idea. Focus follows the selection.
    listKey(e) {
      const list = this.$refs.list;
      const cols = Math.max(1, getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length);
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      const to = e.key === 'Home' ? 1 : e.key === 'End' ? this.last : step === undefined ? null : this.cur === 0 ? 1 : this.cur + step;
      if (to === null) return;
      e.preventDefault();
      const n = Math.max(1, Math.min(this.last, to));
      this.sync(n, 'list');
      this.$nextTick(() => list.querySelectorAll('[data-part="item"]')[n - 1]?.focus({ preventScroll: true }));
    },
    // The row in view is tinted and barred at its left edge. Focus moves with it, so the bar stands in for
    // the browser's focus ring. The list's one tab stop is that row, or the first idea while the brief is in view.
    row(k) { return this.cur === k ? 'bg-base-200 shadow-[inset_3px_0_0_var(--color-primary)] outline-none' : 'hover:bg-base-200'; },
    tab(k) { return this.cur === k || (this.cur === 0 && k === 1) ? 0 : -1; },
    sync(i, from) {
      this.cur = i;
      if (this.deck) this.deck.setSubtitle(this.deckSub());
      if (from !== 'strip' && this.strip.active() !== i) this.strip.go(i, 'instant');
      if (from !== 'deck' && this.deck && this.deck.deck.active() !== i) this.deck.deck.go(i, 'instant');
      this.$nextTick(() => this.$refs.list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
    },
    // THE DECK REPORTS SLIDE 0 ONCE AS IT MOUNTS, before it scrolls to its
    // start, and taken as the reader's move that report pulled the strip back
    // to the brief, which then pulled the deck back with it (measured
    // 2026-11-01: every expand landed on the brief). So the deck is heard only
    // once it has reached its start, or after a beat if it never reports it.
    expand() {
      const start = this.cur;
      let settled = start === 0;
      setTimeout(() => { settled = true; }, 600);
      // Inside another deck (the app's takeover) the expanded cards drill from it, so closing them returns there.
      const parent = swipeDeck.top?.() || null, o = {
        count: this.count, start, render: (k, el) => this.render(k, el),
        title: this.B.title, subtitle: this.deckSub(), icon: 'ph-squares-four',
        index: k => ({ title: this.label(k), subtitle: this.at(k)?.kind || '' }),
        onSlide: k => { if (!settled) { if (k !== start) return; settled = true; } this.sync(k, 'deck'); },
        onClose: () => { this.deck = null; },
      };
      this.deck = parent ? swipeDeck.drill(parent, o) : swipeDeck.open(o);
    },
    sketch(d, cls) {
      return d.src ? `<img src="${d.src}" alt="Sketch ${d.n}: ${esc(d.title)}" class="block mx-auto w-auto max-w-full max-h-[55dvh] bg-white ${cls}">` : `<div class="${cls}">${d.html}</div>`;
    },
    // Strip and deck each draw a slide, so a pick or a note repaints its twin.
    paint(n) {
      const on = this.picked(n);
      document.querySelectorAll(`[data-pick="${n}"]`).forEach(b => {
        b.innerHTML = `<i class="ph ${on ? 'ph-fill ph-star text-amber-500' : 'ph-star'}"></i>`;
        b.setAttribute('aria-pressed', on);
      });
    },

    // A note box bound to notes[k], for an idea's number or 'selection'. The
    // strip and the deck each draw one, so every write goes to both.
    note(el, k) {
      const box = el.querySelector('[data-note]'), mic = el.querySelector('[data-mic]');
      box.value = this.notes[k] || '';
      box.dataset.note = k;
      box.oninput = () => this.setNote(k, box.value, box);
      mic.dataset.mic = k;
      el.querySelector('[data-heard]').dataset.heard = k;
      mic.onclick = () => this.dictate(k);
      this.paintMic(k);
    },
    setNote(k, v, from) {
      this.notes = { ...this.notes, [k]: v };
      document.querySelectorAll(`[data-note="${k}"]`).forEach(b => { if (b !== from) { b.value = v; b.scrollTop = b.scrollHeight; } });
    },

    // ── Dictation ───────────────────────────────────────────────────────────
    // The browser's own recognizer through kits/dictate.js, which keeps the
    // microphone open across pauses and ends a sentence where the speaker
    // pauses. One note at a time. What is heard is added after the note's
    // text; the words still being heard show under the box, and the box is
    // read-only until the microphone stops, so typing and speech never write
    // the note at once. Stopping keeps the words still being heard. The kit
    // leaves capitals to the engine, which not every engine gives, so a
    // sentence the note or the kit's pause period has just closed is armed
    // for one.
    dict: null,
    dictate(k) {
      if (!window.Dictate?.available()) return this.paintMic(k, '', NO_SR);
      const was = this.dict;
      if (was) { this.setNote(was.k, was.base + was.h.flush()); was.h.stop(); this.dict = null; this.paintMic(was.k); }
      if (was?.k === k) return;
      const base = (this.notes[k] || '').replace(/\s*$/, s => (this.notes[k] || '').trim() ? ' ' : '');
      const h = window.Dictate.create({
        onText: t => { this.setNote(k, base + t); if (/[.!?]$/.test(t)) h.armCapital(true); },
        onInterim: t => this.paintMic(k, t),
        onState: () => { if (!h.listening && this.dict?.h === h) this.dict = null; this.paintMic(k); },
        onError: m => this.paintMic(k, '', 'Dictation stopped: ' + m),
      });
      this.dict = { k, h, base };
      if (!base.trim() || /[.!?]\s*$/.test(base)) h.armCapital(true);
      h.start();
      this.paintMic(k);
    },
    paintMic(k, heard = '', err = '') {
      const on = this.dict?.k === k, can = !!window.Dictate?.available();
      document.querySelectorAll(`[data-mic="${k}"]`).forEach(b => {
        b.innerHTML = `<i class="ph ${on ? 'ph-fill ph-microphone text-error animate-pulse' : can ? 'ph-microphone' : 'ph-microphone-slash text-base-content/40'}"></i>`;
        b.setAttribute('aria-pressed', on);
        b.setAttribute('aria-label', on ? 'Stop dictating' : can ? 'Dictate' : NO_SR);
        b.dataset.titleTip = on ? 'Stop dictating' : can ? 'Dictate' : 'No dictation in this browser';
      });
      document.querySelectorAll(`[data-note="${k}"]`).forEach(b => { b.readOnly = on; });
      document.querySelectorAll(`[data-heard="${k}"]`).forEach(p => {
        p.textContent = err || heard || (on ? 'Listening…' : '');
        p.classList.toggle('hidden', !p.textContent);
        p.classList.toggle('text-error', !!err);
      });
    },

    render(i, el) {
      if (i === 0) return this.renderBrief(el);
      if (i === this.last) return this.renderSelection(el);
      const d = this.at(i);
      // One card: the commentary first, then the sketch, then the reader's star
      // and note. Where the card is 56rem wide or more (a container query, so the
      // strip in a docked takeover counts its own width) the sketch takes the
      // right-hand column beside both.
      el.innerHTML = `<div class="@container"><div class="grid gap-4 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @4xl:grid-rows-[auto_minmax(0,1fr)] @4xl:items-start">
        <div class="grid gap-3">${prose(this.commentary(d))}</div>
        <div class="@4xl:col-start-2 @4xl:row-start-1 @4xl:row-span-2">${this.sketch(d, 'border border-base-300 rounded-box p-2')}</div>
        ${noteBox('Note', `<button data-pick="${d.n}" class="btn btn-ghost btn-square text-xl" aria-label="Pick"></button>`)}
      </div></div>`;
      el.querySelector('[data-pick]').onclick = () => { this.toggle(d.n); this.paint(d.n); };
      this.paint(d.n);
      this.note(el, d.n);
    },

    // The brief is its Background and its Methodology, a paragraph each under
    // its label, on a tinted panel so it is not taken for a ninth idea, with the
    // board's date beneath.
    renderBrief(el) {
      el.innerHTML = `<div class="rounded-box border border-base-300 bg-base-200 px-5 py-4 grid gap-4">
        ${this.briefParts.map(([label, text]) => `<section class="grid gap-1">${label ? `<h3 class="text-sm font-semibold text-sky-700">${label}</h3>` : ''}<div class="grid gap-3">${prose(text)}</div></section>`).join('')}
        <p class="text-sm flex items-center gap-1"><i class="ph ph-calendar-blank"></i>${esc(this.B.made)}</p>
      </div>`;
    },

    // The selection carries no labels (html-style rule 17): each concept it
    // uses is its sketch and its name, the base marked base and a graft
    // followed by what it lends; then the rationale as prose, and the open
    // questions it rests on, a question mark leading each.
    renderSelection(el) {
      const S = this.B.selection;
      const item = (n, icon, lends) => `<button data-go="${n}" class="group grid grid-cols-[7rem_minmax(0,1fr)] @lg:grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-2 content-start text-left">
          ${this.sketch(this.idea(n), 'border border-base-300 rounded-box p-1 overflow-hidden max-h-48')}
          <span class="grid gap-1 content-start">
            <span class="font-semibold group-hover:underline flex items-center gap-2"><i class="ph ${icon} text-emerald-600"></i>${this.chip(n)}<span>${esc(this.idea(n).title)}</span></span>
            ${lends ? `<span>${esc(lends)}</span>` : ''}
          </span>
        </button>`;
      el.innerHTML = `<div class="@container"><div class="grid gap-5">
        <div class="grid gap-4 @lg:grid-cols-3">${S.pick.map(n => item(n, 'ph-anchor-simple')).join('')}${S.grafts.map(([n, w]) => item(n, 'ph-plus', w)).join('')}</div>
        <div class="grid gap-3">${prose(S.rationale)}</div>
        <ul class="grid gap-2">${S.assumptions.map(a => `<li class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2"><i class="ph ph-question text-sky-700 mt-1"></i><span>${esc(a)}</span></li>`).join('')}</ul>
        ${noteBox('Note on what is proposed')}
      </div></div>`;
      el.querySelectorAll('[data-go]').forEach(b => {
        b.onclick = () => {
          this.sync(this.B.ideas.findIndex(d => d.n === +b.dataset.go) + 1, 'list');
        };
      });
      this.note(el, 'selection');
    },

    text() {
      const L = ['Idea board: ' + this.B.title, 'Board: ' + (this.addr || 'the sample (pages/demos/idea-board.json)')];
      L.push('Picked: ' + (this.picks.length ? this.picks.map(n => n + ' ' + this.idea(n).title).join(', ') : 'none'));
      for (const d of this.B.ideas) if ((this.notes[d.n] || '').trim()) L.push(d.n + ' ' + d.title + ': ' + this.notes[d.n].trim());
      if ((this.notes.selection || '').trim()) L.push('Selection: ' + this.notes.selection.trim());
      return L.join('\n');
    },
    async copy() { this.copied = await window.copy.text(this.text()); if (this.copied) setTimeout(() => this.copied = false, 1500); },

    // ── Sending to a pick call ─────────────────────────────────────────────
    // A pick's id names the card the way user-call.py's `answers` prints it;
    // `n` brings the picks back as the starting state when the call reopens.
    answerOf() {
      const id = n => 'idea ' + n + ' ' + this.idea(n).title;
      const notes = this.B.ideas.filter(d => (this.notes[d.n] || '').trim()).map(d => ({ on: id(d.n), n: d.n, note: this.notes[d.n].trim() }));
      if ((this.notes.selection || '').trim()) notes.push({ on: 'selection', note: this.notes.selection.trim() });
      return { answer: 'Picked', picks: this.picks.map(n => ({ id: id(n), href: '', n })), ...(notes.length ? { notes } : {}) };
    },
    get hasAnswer() { return this.picks.length > 0 || Object.values(this.notes).some(v => (v || '').trim()); },
    get copyLabel() { return this.copied ? 'Copied' : this.picks.length ? 'Copy ' + this.picks.length + ' picked' : this.hasAnswer ? 'Copy notes' : 'Copy'; },
    get closed() { return !!this.call && (this.call.status === 'closed' || !!this.call.closed); },
    get sentNow() {
      if (!this.sent) return false;
      const a = this.answerOf(), same = (x, y) => JSON.stringify(x || []) === JSON.stringify(y || []);
      return same(this.sent.picks?.map(x => x.n), a.picks.map(x => x.n)) && same(this.sent.notes?.map(x => x.note), a.notes?.map(x => x.note));
    },
    get canSend() { return !!this.call && !!tokenNow() && !this.sending && !this.sentNow && !this.closed && (this.picks.length || this.answerOf().notes); },
    get sendLabel() { return this.closed ? 'Closed' : this.sending ? 'Sending' : this.sentNow ? 'Sent' : !tokenNow() ? 'No token' : this.sent ? 'Send again' : 'Send'; },
    get sendTip() {
      const pr = window.CallAnswer.prOf(this.call?.pr);
      return this.closed ? 'This call is closed'
        : !tokenNow() ? 'Sending needs a stored GitHub token' : 'Send to the call' + (pr ? ' and ' + pr.label : '');
    },
    async send() {
      if (!this.canSend) return;
      this.sending = true; this.err = '';
      try {
        const entry = { ...this.answerOf(), board: this.call.board.ideas, at: new Date().toISOString() };
        const pr = window.CallAnswer.prOf(this.call.pr);
        const id = this.call.id || this.callAt.path.split('/').pop().replace(/\.json$/, '');
        const comment = pr ? `**User call: ${this.call.question}**\n\nAnswer: **Picked**, ${entry.picks.length}\n\n`
          + entry.picks.map(x => '- ' + x.id).join('\n')
          + (entry.notes ? '\n\n' + entry.notes.map(x => '> **' + (x.n ? 'Idea ' + x.n : 'Selection') + ':** ' + x.note).join('\n>\n') : '')
          + `\n\n_${id}, sent from the idea board._` : '';
        this.sent = await window.CallAnswer.postAnswer({ repo: this.callAt.repo, ref: this.callAt.ref || 'main',
          path: this.callAt.answers, entry, seen: this.answers.length, pr, comment, token: tokenNow() });
        this.answers = [...this.answers, this.sent];
      } catch (e) { this.err = 'Not sent: ' + (e?.message || e); }
      this.sending = false;
    },
  }));
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
})();
