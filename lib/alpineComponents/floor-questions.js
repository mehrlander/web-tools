// floor-questions.js: the Questions list of the floor panel's Prompts tab
// (fab.js, FLOOR_LISTS and FLOOR_PARTS),
// in a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE QUESTIONS TAB: the newest questions the owner asked in sessions
// (web-tools-private lists/questions.json, mined by sessions/tools/
// questions.py there), one row per question however often it was asked
// (floorQuestionRows): the newest asking and its age, the question linking
// to the turn it was asked in (pages/turn.html), and on the right, on the
// same line at every width, one emoji per session it was asked in with a
// count where it was asked there more than once. A mark opens the shared
// panel-tip (kits/fab-finds.js, FIND_TIP) on that session's askings, a hover on the
// question on all of them. An item with `restated` (one question that reads
// without the conversation) shows that in the row, over three lines at most,
// and in full in the panel-tip above the owner's words; an item without it
// shows its cue on one line. FLOOR_FINDS rows, then as many more per tap of "Show
// more"; the line at the foot says how many of all of them are shown. The list
// is read as kits/fab-finds.js says (_listRead), its rows at once from this
// device's last copy; the sessions' emoji and names follow with the session
// index, the last one read standing till then.
//
// ?questions=<path> reads another list of the same shape instead, one kept
// among an inquiry's materials in the registry (LIST_AT), so a sample can be
// judged in the tab it is meant for. Any other path is ignored.
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page box, so its methods run in the
// panel's scope (Alpine merges it), which lends _listRead, _listHold,
// _listNote, _age, FLOOR_FINDS, _askedMark, _askedTitles and the panel-tip.
// It hands the panel a handle (floorPartHandle): refresh for the ring, busy
// for its spinner, rows for the panel-tip, note for the line beside the
// switch. Registered as Alpine.data('floorQuestionsTab'), at once when Alpine
// is already running (the panel loads this file on demand), on alpine:init
// otherwise; window.__floorParts.questions says it is there.
const LIST_AT = (() => {
  let at = '';
  try { at = new URLSearchParams(location.search).get('questions') || ''; } catch (e) {}
  return /^inquiries\/materials\/(?:[\w-][\w.-]*\/)+[\w-][\w.-]*\.json$/.test(at) ? at : 'lists/questions.json';
})();
function registerFloorQuestions() {
  Alpine.data('floorQuestionsTab', () => {
    // The questions as last read, a group per question, newest first (null
    // before the first reading), and what _listRead keeps.
    let groups = null, list = null;
    return {
    // The rows shown, how many questions the list holds, and _listRead's state.
    floorQuestions: [], floorQuestionsTotal: 0, floorQuestionsShown: 0,
    floorQuestionsLoading: false, floorQuestionsError: '', floorQuestionsAt: 0, floorQuestionsAsOf: 0,
    init() {
      this.floorPartHandle('questions', { refresh: (auto) => this.loadFloorQuestions(true, auto), busy: () => this.floorQuestionsLoading, rows: () => this.floorQuestions,
        note: () => this._listNote('Questions') });
      if (this.floorShown === 'questions') this.loadFloorQuestions();
      this.$watch('floorShown', (v) => { if (v === 'questions') this.loadFloorQuestions(); });
    },
    async loadFloorQuestions(force, auto) {
      list ||= {
        paths: [LIST_AT], has: () => groups, draw: () => this._floorQuestionsDraw(),
        take: (files) => { for (const [path, text] of files) {
          if (text == null) throw new Error('main holds no ' + path);
          groups = this.floorQuestionGroups(JSON.parse(text).items);
          this._floorQuestionsDraw();
        } },
        titles: async (token) => { if (await this._askedTitles(this.floorQuestions.flatMap(q => q.asks.map(a => a.asked)), list.seats, token)) this._floorQuestionsDraw(); },
      };
      return this._listRead('Questions', list, force, auto);
    },
    _floorQuestionsDraw() {
      if (!groups) return;
      this._listHold('question', this.findTip?.list === 'questions' ? this.findTip.id : '', (last) => {
        this.floorQuestionsShown = Math.max(this.floorQuestionsShown, this.FLOOR_FINDS, last ? groups.findIndex(g => g.key === last) + 1 : 0);
        this.floorQuestionsTotal = groups.length;
        this.floorQuestions = this._floorRenew(this.floorQuestions, this.floorQuestionRows(groups.slice(0, this.floorQuestionsShown), list.seats));
      });
    },
    floorQuestionsAdd() {
      this.floorQuestionsShown += this.FLOOR_FINDS;
      this._floorQuestionsDraw();
      if (list.seats) list.titles(this._savedToken());
    },
    // ONE GROUP PER QUESTION however often it was asked: the items that share a
    // `repeat` id (questions.py's Repeats, which judges which items ask the
    // same thing), newest asking first.
    floorQuestionGroups(items) {
      const by = new Map();
      (Array.isArray(items) ? items : []).filter(it => it && it.id && String(it.text || '').trim()).forEach(it => {
        const key = String(it.repeat || it.id);
        (by.get(key) || by.set(key, []).get(key)).push({ it, at: Date.parse(it.created_at || '') || 0 });
      });
      return [...by.entries()].map(([key, asks]) => ({ key, asks: asks.sort((x, y) => y.at - x.at) })).sort((x, y) => y.asks[0].at - x.asks[0].at);
    },
    // The groups shown, as the page draws them: a row is led by the newest
    // asking's `restated`, else its cue, and its age, linking to the turn it was
    // asked in (its pages/turn.html hit) or else to the session's record. THE FLAIR is one
    // mark per session the question was asked in, newest first: the session's
    // emoji (_askedMark), and beside it how many times it was asked there when
    // more than once. A mark opens the row's panel-tip on that session's
    // askings; the cue's hover opens it on every asking. `seats` is null until
    // the session index is in.
    floorQuestionRows(shown, seats) {
      const SITE = 'https://mehrlander.github.io/web-tools/';
      const askOf = ({ it, at }) => {
        const turn = (Array.isArray(it.hits) ? it.hits : []).find(h => h && h.kind === 'page' && String(h.url || '').startsWith(SITE + 'pages/turn.html'));
        return { id: String(it.id), at, text: String(it.text).trim(), cue: String(it.cue || it.text).trim(),
                 restated: typeof it.restated === 'string' ? it.restated.trim() : '',
                 age: at ? this._age(new Date(at).toISOString()) : '', when: this.floorWhen(at), href: turn ? turn.url : '',
                 page: turn ? turn.url.slice(SITE.length) : (it.session ? 'pages/session.html#id=' + encodeURIComponent(String(it.session)) : ''),
                 asked: this._askedMark(window.Lists.askedIn(it), seats) };
      };
      return shown.map(({ key, asks: all }) => {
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
        return { id: key, cuePlain: lead.restated || lead.cue, restated: lead.restated, text: lead.restated || lead.text, age: lead.age, when: lead.when, page: lead.page,
                 times: asks.length, marks, asks };
      });
    },
    template: `
          <div data-shown="failed" x-show="floorQuestionsError &amp;&amp; !floorQuestions.length" class="text-sm text-base-content/60 px-1 py-2" x-text="floorQuestionsError"></div>
          <div x-show="!floorQuestionsError &amp;&amp; floorQuestionsLoading &amp;&amp; !floorQuestions.length" class="text-sm text-base-content/50 px-1 py-2">Reading the questions…</div>
          <div data-shown="empty" x-show="!floorQuestionsError &amp;&amp; !floorQuestionsLoading &amp;&amp; floorQuestionsAt &amp;&amp; !floorQuestions.length" class="text-sm text-base-content/50 px-1 py-2">No question is logged.</div>
          <ul x-show="floorQuestions.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Questions">
            <template x-for="q in floorQuestions" :key="q.id">
              <li class="flex items-center gap-x-2 min-w-0 px-1 py-1 border-b border-base-300" :data-fab-question="q.id" :data-times="q.times"
                  :class="findTip &amp;&amp; findTip.id === q.id ? 'bg-primary/5' : ''">
                <a :href="recentPageHref(q.page)" @click.prevent="findTipShut(); recentGoPage(q.page)" data-fab-question-link data-fab-find-tipper
                   @mouseenter="findTipHover(q, $el)" @mouseleave="findTipLeave()"
                   class="order-1 min-w-0 flex-1 text-sm text-base-content/80 rounded hover:text-primary cursor-pointer" :class="q.restated ? 'line-clamp-3 leading-snug' : 'truncate'" x-text="q.cuePlain" :aria-label="q.text"></a>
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
    };
  });
}
if (window.Alpine && window.Alpine.data) registerFloorQuestions();
else document.addEventListener('alpine:init', registerFloorQuestions);
(window.__floorParts = window.__floorParts || {}).questions = true;
