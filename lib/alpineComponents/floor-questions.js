// floor-questions.js: the Questions list of the floor panel's Prompts tab
// (fab.js, FLOOR_LISTS and FLOOR_PARTS),
// in a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE QUESTIONS TAB: the newest questions the owner asked in sessions
// (web-tools-private lists/questions.json, mined by sessions/tools/
// questions.py there), one row per question however often it was asked
// (floorQuestionRows): the newest asking's words and age, its words linking
// to the turn it was asked in (pages/turn.html), and on the right, on the
// same line at every width, one emoji per session it was asked in with a
// count where it was asked there more than once. A mark opens the shared
// panel-tip (kits/fab-finds.js, FIND_TIP) on that session's askings, a hover on the
// words on all of them. FLOOR_FINDS rows, then as many more per tap of "Show
// more"; the line at the foot says how many of all of them are shown. Read on showing the tab, at most once a minute.
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page box, so its methods run in the
// panel's scope (Alpine merges it), which lends _savedToken, _selfLoad,
// _age, noteRegistry, FLOOR_FINDS, _findSeats, _askedMark, _askedTitles and the
// panel-tip.
// It hands the panel a handle (floorPartHandle): refresh for the ring, busy
// for its spinner, rows for the panel-tip. Registered as
// Alpine.data('floorQuestionsTab'), at once when Alpine is already running
// (the panel loads this file on demand), on alpine:init otherwise;
// window.__floorParts.questions says it is there.
function registerFloorQuestions() {
  Alpine.data('floorQuestionsTab', () => ({
    // The rows shown (loadFloorQuestions), as many as the Finds page shows.
    floorQuestions: [], floorQuestionsLoading: false, floorQuestionsError: '', floorQuestionsAt: 0,
    // How many questions the list holds, and how many "Show more" has added.
    floorQuestionsTotal: 0, floorQuestionsMore: 0,
    init() {
      this.floorPartHandle('questions', { refresh: () => this.loadFloorQuestions(true), busy: () => this.floorQuestionsLoading, rows: () => this.floorQuestions });
      if (this.floorShown === 'questions') this.loadFloorQuestions();
      this.$watch('floorShown', (v) => { if (v === 'questions') this.loadFloorQuestions(); });
    },
    // The questions the owner asked in sessions (Lists.read of
    // lists/questions.json in the registry, which sessions/tools/questions.py
    // there writes from the session archive), read as the Finds page reads
    // its list: on opening the page, at most once a minute, and only with a
    // token, since the registry is private.
    async loadFloorQuestions(force) {
      if (this.floorQuestionsLoading) return;
      if (!force && this.floorQuestionsAt && Date.now() - this.floorQuestionsAt < 60000) return;
      const token = this._savedToken();
      if (!token) { this.floorQuestionsError = 'Save a GitHub token to read the questions: they are in a private repository.'; return; }
      this.floorQuestionsLoading = true; this.floorQuestionsError = '';
      try {
        if (!window.Lists) await this._selfLoad('kits/lists.js', () => !!window.Lists);
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
        // The rows show once the questions are in; the sessions' emoji and names
        // follow with the session index, the last one read standing till then.
        const index = this._findSeats(reg).catch(() => ({}));
        const { items } = await window.Lists.read(reg, 'lists/questions.json');
        let seats = this._seatsKnown();
        const draw = () => { this.floorQuestions = this._floorRenew(this.floorQuestions, this.floorQuestionRows(items, seats)); };
        const titles = () => this._askedTitles(this.floorQuestions.flatMap(q => q.asks.map(a => a.asked)), seats, token)
          .then(found => { if (found && this.floorQuestionsAt === at) draw(); });
        const at = this.floorQuestionsAt = Date.now();
        draw();
        this._floorQuestionsAdd = () => { draw(); if (seats) titles(); };
        seats = await index;
        draw();
        titles();
      } catch (e) {
        this.floorQuestionsError = 'Could not read the questions: ' + (e?.message || e);
      } finally { this.floorQuestionsLoading = false; }
    },
    floorQuestionsAdd() { this.floorQuestionsMore += this.FLOOR_FINDS; this._floorQuestionsAdd?.(); },
    // The newest questions, as many as are shown, as the page draws them, ONE ROW PER
    // QUESTION however often it was asked: the items that share a `repeat`
    // id (questions.py's Repeats, which judges which items ask the same
    // thing) are one row, led by the newest asking's cue and age, its cue
    // linking to the turn it was asked in (its pages/turn.html hit) or else
    // to the session's record. THE FLAIR is one mark per session the
    // question was asked in, newest first: the session's emoji
    // (_askedMark), and beside it how many times it was asked there when
    // more than once. A mark opens the row's panel-tip on that session's
    // askings; the cue's hover opens it on every asking. `seats` is null until
    // the session index is in. Only the rows shown are built.
    floorQuestionRows(items, seats = {}) {
      const SITE = 'https://mehrlander.github.io/web-tools/';
      const groups = new Map();
      (Array.isArray(items) ? items : []).filter(it => it && it.id && String(it.text || '').trim()).forEach(it => {
        const key = String(it.repeat || it.id);
        (groups.get(key) || groups.set(key, []).get(key)).push({ it, at: Date.parse(it.created_at || '') || 0 });
      });
      const askOf = ({ it, at }) => {
        const turn = (Array.isArray(it.hits) ? it.hits : []).find(h => h && h.kind === 'page' && String(h.url || '').startsWith(SITE + 'pages/turn.html'));
        return { id: String(it.id), at, text: String(it.text).trim(), cue: String(it.cue || it.text).trim(),
                 age: at ? this._age(new Date(at).toISOString()) : '', when: this.floorWhen(at), href: turn ? turn.url : '',
                 page: turn ? turn.url.slice(SITE.length) : (it.session ? 'pages/session.html#id=' + encodeURIComponent(String(it.session)) : ''),
                 asked: this._askedMark(window.Lists.askedIn(it), seats) };
      };
      this.floorQuestionsTotal = groups.size;
      return [...groups.entries()]
        .map(([key, asks]) => ({ key, asks: asks.sort((x, y) => y.at - x.at) }))
        .sort((x, y) => y.asks[0].at - x.asks[0].at)
        .slice(0, this.FLOOR_FINDS + this.floorQuestionsMore)
        .map(({ key, asks: all }) => {
          const asks = all.map(askOf), lead = asks[0], by = new Map();
          asks.forEach(q => {
            const k = q.asked ? q.asked.short : '';
            if (!by.has(k)) by.set(k, { kind: k || 'unknown', asked: q.asked, asks: [] });
            by.get(k).asks.push(q);
          });
          const marks = [...by.values()].map(m => ({
            kind: m.kind, count: m.asks.length, asks: m.asks, href: m.asked ? m.asked.href : '',
            emoji: m.asked ? m.asked.emoji : '', pending: !!m.asked && m.asked.pending, icon: m.asked ? m.asked.icon : 'ph-question',
            word: (m.asked ? m.asked.tip : 'Asked in an unnamed session') + (m.asks.length > 1 ? ', ' + m.asks.length + ' times' : '') }));
          return { id: key, cuePlain: lead.cue, text: lead.text, age: lead.age, when: lead.when, page: lead.page,
                   times: asks.length, marks, asks };
        });
    },
    template: `
          <div x-show="floorQuestionsError" class="text-sm text-base-content/60 px-1 py-2" x-text="floorQuestionsError"></div>
          <div x-show="!floorQuestionsError &amp;&amp; floorQuestionsLoading &amp;&amp; !floorQuestions.length" class="text-sm text-base-content/50 px-1 py-2">Reading the questions…</div>
          <div x-show="!floorQuestionsError &amp;&amp; !floorQuestionsLoading &amp;&amp; floorQuestionsAt &amp;&amp; !floorQuestions.length" class="text-sm text-base-content/50 px-1 py-2">No question is logged.</div>
          <ul x-show="floorQuestions.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Questions">
            <template x-for="q in floorQuestions" :key="q.id">
              <li class="flex items-center gap-x-2 min-w-0 px-1 py-1 border-b border-base-300" :data-fab-question="q.id" :data-times="q.times"
                  :class="findTip &amp;&amp; findTip.id === q.id ? 'bg-primary/5' : ''">
                <a :href="recentPageHref(q.page)" @click.prevent="findTipShut(); recentGoPage(q.page)" data-fab-question-link data-fab-find-tipper
                   @mouseenter="findTipHover(q, $el)" @mouseleave="findTipLeave()"
                   class="order-1 min-w-0 flex-1 truncate text-sm text-base-content/80 rounded hover:text-primary cursor-pointer" x-text="q.cuePlain" :aria-label="q.text"></a>
                <span class="order-3 shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="q.age" :data-title-tip="q.when" data-fab-question-age></span>
                <span class="order-2 shrink-0 flex items-center gap-0.5 text-base-content/70" data-fab-question-flair>
                  <template x-for="m in q.marks" :key="m.kind">
                    <button type="button" :data-fab-question-session="m.kind" data-fab-find-tipper
                            @click="findTipToggle(q, $el, m.kind)"
                            @mouseenter="findTipHover(q, $el, m.kind)" @mouseleave="findTipLeave()"
                            class="btn btn-ghost btn-xs h-7 min-h-7 gap-1 px-1.5 font-normal"
                            :aria-label="m.word" :aria-expanded="findTip &amp;&amp; findTip.id === q.id &amp;&amp; findTip.kind === m.kind ? 'true' : 'false'">
                      <span x-show="m.emoji" class="text-[13px] leading-none" :class="m.pending ? 'invisible' : ''" x-text="m.emoji"></span>
                      <i x-show="!m.emoji" class="ph text-[17px]" :class="m.icon"></i>
                      <span x-show="m.count > 1" class="font-mono text-sm tabular-nums" x-text="m.count"></span>
                    </button>
                  </template>
                </span>
              </li>
            </template>
          </ul>
          <div x-show="floorQuestionsTotal > floorQuestions.length" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-questions-foot>
            <span x-text="'Showing ' + floorQuestions.length + ' of ' + floorQuestionsTotal"></span>
            <button type="button" class="btn btn-ghost btn-xs" data-fab-questions-more @click="floorQuestionsAdd()">Show more</button>
          </div>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorQuestions();
else document.addEventListener('alpine:init', registerFloorQuestions);
(window.__floorParts = window.__floorParts || {}).questions = true;
