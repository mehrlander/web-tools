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
// What a board holds and what a reader's picks and notes become is
// kits/idea-board-model.js's, which pages/inspection.html reads a board through
// too; this file is the page.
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

  const M = () => window.IdeaBoardModel;
  // The page's own address, read when the host passes no param(): the hash first, then the query.
  const locParam = k => new URLSearchParams(location.hash.slice(1)).get(k) || new URLSearchParams(location.search).get(k);

  const register = () => Alpine.data('ideaBoard', (cfg = null) => ({
    template: TEMPLATE,
    framed: !!cfg?.framed,
    B: null, addr: '', err: '', cur: 0, copied: false, picks: [], notes: {}, strip: null, deck: null,
    call: null, sending: false, notebook: null,
    // Slide 0 is the brief, 1 to n the ideas, and the last the selection.
    get count() { return this.B.ideas.length + 2; },
    get last() { return this.B.ideas.length + 1; },
    at(i) { return this.B.ideas[i - 1]; },
    // Rows carry a thumbnail only when every sketch is an SVG one.
    get thumbs() { return this.B.ideas.every(d => d.src); },
    get key() { return M().key(this.addr, this.B); },
    // What the reader has made of the board, as the kit takes it.
    get mine() { return { picks: this.picks, notes: this.notes }; },

    param(k) { return cfg?.param ? (cfg.param(k) || '') : locParam(k); },
    // The kits the board draws with, each loaded only where the host has not.
    async deps() {
      const g = window.gh;
      if (!window.GzPayload) await g.load('kits/gz-payload.js');   // the #gz= codec
      if (!window.swipeDeck) await g.load('kits/swipe-deck.js');
      if (!window.IdeaBoardModel) await g.load('kits/idea-board-model.js');
      await M().load();
    },

    async init() {
      window.mountTemplate(this);
      try { await window.__job('Idea board', { cause: 'arrival' }, async () => { await this.deps(); this.B = M().read(await this.read()); }); }
      catch (e) { this.err = e.message; return; }
      cfg?.loaded?.(this.B);
      const { picks, notes } = M().start(this.B, this.call?.sent, M().kept(this.key));
      this.picks = picks; this.notes = notes;
      this.notebook = M().noteKeeper({ get: k => this.notes[k], set: (k, v) => { this.notes = { ...this.notes, [k]: v }; } });
      this.$watch('picks', () => this.save()); this.$watch('notes', () => this.save());
      this.$nextTick(() => {
        this.strip = swipeDeck.core(this.count, (i, el) => this.render(i, el), {
          innerClass: 'w-full', keys: this.$refs.detail, behavior: 'instant',
        });
        this.$refs.track.append(this.strip.track);
        this.strip.onSlide(i => this.sync(i, 'strip'));
      });
    },
    destroy() { this.notebook?.stop(); this.strip?.destroy?.(); },
    async read() {
      const gz = this.param('gz'), callSpec = this.param('user-call');
      let spec = this.param('src') || this.param('gh');
      if (callSpec) {
        this.call = await M().openCall(callSpec);
        spec = this.call.board; this.err = this.call.err;
      }
      if (gz) {
        return window.GzPayload.decodeJson(gz);
      }
      if (spec) {
        this.addr = spec;
        return M().readAt(spec);
      }
      const demo = cfg ? cfg.demo : 'demos/idea-board.json';
      const r = demo ? await fetch(demo) : { ok: false };
      if (!r.ok) throw new Error('No board. Address one with #src=owner/repo@ref:path or #gz=…');
      return r.json();
    },

    save() { this.err = M().keep(this.key, this.mine) || this.err; },
    idea(n) { return M().idea(this.B, n); },
    label(i) { return i === 0 ? 'Brief' : i === this.last ? 'Proposed' : this.at(i).title; },
    picked(n) { return this.picks.includes(n); },
    toggle(n) { this.picks = M().toggled(this.picks, n); },
    role(n) { return M().role(this.B, n); },
    mark(kind, size = 16) { return window.CallMarks ? window.CallMarks.svg(kind, { size }) : ''; },

    kindText(kind) { return M().tone(kind)[1]; },
    // An idea's number on its kind's color, in the list, the card header and the selection. In the
    // Selection row (small) the number of the idea in view is ringed, so the idea and its place in the
    // board's selection mark together (html-style rule 16).
    chip(n, small = false) {
      const ring = small && this.cur > 0 && this.cur < this.last && this.at(this.cur).n === n ? 'ring-2 ring-[var(--color-primary)]' : '';
      return M().chipHTML(this.B, n, { small, cls: ring });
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
    // Strip and deck each draw a slide, so a pick or a note repaints its twin.
    paint(n) {
      const on = this.picked(n);
      document.querySelectorAll(`[data-pick="${n}"]`).forEach(b => {
        b.innerHTML = `<i class="ph ${on ? 'ph-fill ph-star text-amber-500' : 'ph-star'}"></i>`;
        b.setAttribute('aria-pressed', on);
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
        <div class="grid gap-3">${M().prose(M().commentary(d))}</div>
        <div class="@4xl:col-start-2 @4xl:row-start-1 @4xl:row-span-2">${M().sketchHTML(d, 'border border-base-300 rounded-box p-2')}</div>
        ${M().noteBox('Note', `<button data-pick="${d.n}" class="btn btn-ghost btn-square text-xl" aria-label="Pick"></button>`)}
      </div></div>`;
      el.querySelector('[data-pick]').onclick = () => { this.toggle(d.n); this.paint(d.n); };
      this.paint(d.n);
      this.notebook.bind(el, d.n);
    },

    // On a tinted panel, so the brief is not taken for a ninth idea.
    renderBrief(el) {
      el.innerHTML = `<div class="rounded-box border border-base-300 bg-base-200 px-5 py-4 grid gap-4">
        ${M().briefHTML(this.B)}
      </div>`;
    },

    renderSelection(el) {
      el.innerHTML = `<div class="@container"><div class="grid gap-5">
        ${M().proposedHTML(this.B)}
        ${M().noteBox('Note on what is proposed')}
      </div></div>`;
      el.querySelectorAll('[data-go]').forEach(b => {
        b.onclick = () => {
          this.sync(this.B.ideas.findIndex(d => d.n === +b.dataset.go) + 1, 'list');
        };
      });
      this.notebook.bind(el, 'selection');
    },

    async copy() { this.copied = await window.copy.text(M().text(this.B, this.addr, this.mine)); if (this.copied) setTimeout(() => this.copied = false, 1500); },

    // ── Sending to a pick call ─────────────────────────────────────────────
    get hasAnswer() { return M().has(this.mine); },
    get copyLabel() { return M().copyLabel(this.mine, this.copied); },
    get toCall() { return M().sendState(this.call, this.B, this.mine, this.sending); },
    get sentNow() { return this.toCall.sent; },
    get canSend() { return this.toCall.can; },
    get sendLabel() { return this.toCall.label; },
    get sendTip() { return this.toCall.tip; },
    async send() {
      if (!this.canSend) return;
      this.sending = true; this.err = '';
      try {
        this.call.sent = await M().send(this.call, this.B, this.mine);
        this.call.answers = [...this.call.answers, this.call.sent];
      } catch (e) { this.err = 'Not sent: ' + (e?.message || e); }
      this.sending = false;
    },
  }));
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
})();
