// floor-prompts.js: the floor panel's Prompts tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown.
// The tab holds Finds and Questions too, as lists behind its switch (fab.js,
// FLOOR_LISTS; inquiry floor-tab-groups-ptuo4j, question 2, option C).
//
// THE PROMPTS TAB: the owner's own prompts, newest first, one row per prompt
// (web-tools-private lists/prompts.json, which sessions/tools/questions.py
// there writes beside lists/questions.json). A row is the session's emoji,
// linking to the session; the prompt's first 200 characters, linking to its
// turn (pages/turn.html#id=<short>&at=<created_at>); its marks; and its age.
// Each mark is an icon and a count, as on the Questions list's rows:
//   - a question mark with a count, for the questions the prompt yielded,
//     joined exactly (the row's `questions` ids, items of
//     lists/questions.json);
//   - a binoculars mark with a count after a tilde, for the finds near the
//     prompt (lists/finds.json): a find attaches to the newest prompt of its
//     session at or before its created_at. Finds filed live have rounded
//     times, so the join is approximate, and the mark says so.
// A mark opens a panel-tip (kits/panel-tip.js) listing what it counts: a
// question links to its turn, a find opens the Finds list at that find. Every
// mark has a title-tip. Read on showing the tab, at most once a minute;
// FLOOR_FINDS rows, then FLOOR_FINDS more per tap of "Show more".
//
// THE THREE LISTS COME THROUGH kits/kept-files.js: the rows show at once from
// this device's last copy, with its age beside the switch, and what GitHub
// holds since is drawn over them in one step. The age stays when that read
// fails, with the reason. With no copy kept, the rows show once the prompts are
// in, and each other list's marks as it arrives.
//
// ONLY THE ROWS SHOWN ARE BUILT. A prompt's own list of question ids counts its
// questions until theirs are read, and its session's emoji and name follow the
// session index. The marks keep their height when empty, so no row moves.
//
// The component runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page box, so its methods run in the
// panel's scope (Alpine merges it), which provides _savedToken, _selfLoad, _age,
// noteRegistry, FLOOR_FINDS, _findSeats, _sessionEmoji, floorLink,
// floorStays, recentPageHref, recentGoPage, _painted and openFloor. The component hands the panel
// a handle (floorPartHandle): refresh for the ring, busy for its spinner, note
// for the line beside the switch.
// Registered as Alpine.data('floorPromptsTab'), at once when Alpine is
// already running (the panel loads this file on demand), on alpine:init
// otherwise; window.__floorParts.prompts says it is there.
// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  prompts: {
    template: 'inline', pattern: 'list',
    departs: 'Three lists behind a switch above the rows: the owner\'s prompts, newest first, with marks for the questions each yielded (exact) and the finds near it (approximate); the finds; and the questions, one row per group of repeats. A mark opens a panel-tip.',
    loaders: ['loadFloorPrompts', '_findSeats', 'loadFloorFinds', '_askedTitles', '_findPrState', '_findInquiryState', 'loadFloorQuestions'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'rows shown and indexed since', kind: 'file', from: 'mehrlander/web-tools-private:lists/prompts.json', key: 'window.oldest, items[] counted' },
      ] },
      { part: 'Item', fields: [
        { field: 'prompts', kind: 'file', from: 'mehrlander/web-tools-private:lists/prompts.json', key: 'items[], newest by created_at' },
        { field: 'finds', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[], newest by created_at' },
        { field: 'questions', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[], grouped by repeat' },
      ] },
      { part: 'Title', fields: [
        { field: 'prompt text', kind: 'file', from: 'mehrlander/web-tools-private:lists/prompts.json', key: 'items[].text' },
        { field: 'finds: cue', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].cue, else text' },
        { field: 'questions: cue', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].cue, else text' },
      ] },
      { part: 'Meta', fields: [
        { field: 'session emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[], matched to items[].session' },
        { field: 'age', kind: 'file', from: 'mehrlander/web-tools-private:lists/prompts.json', key: 'items[].created_at' },
        { field: 'questions yielded', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[] whose id is in the prompt row\'s questions[]' },
        { field: 'finds near', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].{session,created_at}, under the newest prompt of that session at or before it' },
        { field: 'finds: age', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].created_at' },
        { field: 'finds: asked-in session emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[], matched to items[].session' },
        { field: 'finds: standing session emoji', kind: 'file', from: 'mehrlander/web-tools-private:.web-tools.json', key: '{programs,standing}[].{session,emoji,label}' },
        { field: 'finds: session title', kind: 'file', from: 'mehrlander/web-tools-private:state/session-topics.json', key: 'sessions.{short}.title, on the background branch', note: 'where the entry stores none' },
        { field: 'finds: marks per hit kind', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].hits[].kind, counted' },
        { field: 'finds: status word', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].found' },
        { field: 'questions: age', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].created_at' },
        { field: 'questions: session emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[], matched to items[].session' },
        { field: 'questions: standing session emoji', kind: 'file', from: 'mehrlander/web-tools-private:.web-tools.json', key: '{programs,standing}[].{session,emoji,label}' },
        { field: 'questions: session title', kind: 'file', from: 'mehrlander/web-tools-private:state/session-topics.json', key: 'sessions.{short}.title, on the background branch', note: 'where the entry stores none' },
        { field: 'questions: askings per session', kind: 'derived', from: 'the repeat group' },
      ] },
      { part: 'Links', fields: [
        { field: 'turn page', kind: 'derived', from: 'the prompt row\'s session and created_at, as pages/turn.html#id=&at=' },
        { field: 'session page', kind: 'derived', from: 'the prompt row\'s session, as pages/session.html#id=' },
        { field: 'finds: hit rows', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].hits[].{kind,url,title}' },
        { field: 'finds: more hits', kind: 'derived', from: 'the hits beyond HIT_CAP' },
        { field: 'questions: turn page', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].hits[] of kind page' },
      ] },
      { part: 'Detail', fields: [
        { field: 'each question', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].{cue,hits[] of kind page}' },
        { field: 'each find', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].{id,cue,created_at}' },
        { field: 'finds: ask', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].ask' },
        { field: 'finds: pull request state', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}', key: 'merged_at, state, draft' },
        { field: 'finds: inquiry state', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter status' },
        { field: 'questions: each asking', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].{text,created_at}' },
      ] },
    ],
    models: [
      { row: 'One prompt the owner typed in a session.',
        key: 'the short session id and the time it was typed',
        base: ['mehrlander/web-tools-private:lists/prompts.json'],
        joined: {
          'mehrlander/web-tools-private:lists/questions.json': 'question id in the prompt\'s questions list',
          'mehrlander/web-tools-private:lists/finds.json': 'session id, and the newest prompt at or before the find\'s time',
          'mehrlander/web-tools-private:state/sessions.json': 'session id',
          'mehrlander/web-tools-private:.web-tools.json': 'session id',
        },
        cache: {
          'mehrlander/web-tools-private:lists/prompts.json': 'indexedDB:web-tools-kept-files/blobs',
          'mehrlander/web-tools-private:lists/questions.json': 'indexedDB:web-tools-kept-files/blobs',
          'mehrlander/web-tools-private:lists/finds.json': 'indexedDB:web-tools-kept-files/blobs',
        },
      },
      { list: 'finds', label: 'Finds',
        row: 'One find: something the owner asked a session to locate, with what was found.',
        key: 'the find id',
        base: ['mehrlander/web-tools-private:lists/finds.json'],
        joined: {
          'mehrlander/web-tools-private:state/sessions.json': 'session id',
          'mehrlander/web-tools-private:.web-tools.json': 'session id',
          'mehrlander/web-tools-private:state/session-topics.json': 'short session id',
          'GET /repos/{owner}/{repo}/pulls/{number}': 'repository and number of a pull request it links',
          'mehrlander/web-tools-private:inquiries/{id}.md': 'id of an inquiry it links',
        },
      },
      { list: 'questions', label: 'Questions',
        row: 'One question the owner asked, with each time it was asked.',
        key: 'the repeat id that groups its askings, else the question id',
        base: ['mehrlander/web-tools-private:lists/questions.json'],
        joined: {
          'mehrlander/web-tools-private:state/sessions.json': 'session id',
          'mehrlander/web-tools-private:.web-tools.json': 'session id',
          'mehrlander/web-tools-private:state/session-topics.json': 'short session id',
        },
      },
    ],
  },
}; // FLOOR_ANATOMY end

const PROMPT_LISTS = ['lists/prompts.json', 'lists/questions.json', 'lists/finds.json'];
const promptList = (path) => path.slice('lists/'.length, -'.json'.length);

function registerFloorPrompts() {
  Alpine.data('floorPromptsTab', () => {
    // What the last readings gave, a list not read yet null: the prompts as
    // { p, id, at }, newest first, the other lists whole, and the seats.
    // `window` is the prompts file's own, the span it covers.
    const got = { prompts: null, questions: null, finds: null, seats: null, window: null };
    let feed = null;
    return {
    // The rows shown, and how many prompts the list holds. floorPromptsAt is
    // when they were last read whole; floorPromptsAsOf, set while they are not
    // known to be current, when they last were; floorPromptsError, what the last
    // read could not do.
    floorPrompts: [], floorPromptsTotal: 0, floorPromptsLoading: false, floorPromptsError: '', floorPromptsAt: 0, floorPromptsAsOf: 0, floorPromptsShown: 0,
    floorPromptsWindow: null, promptsTip: null,
    init() {
      this.floorPartHandle('prompts', { refresh: (auto) => this.loadFloorPrompts(true, auto), busy: () => this.floorPromptsLoading, rows: () => this.floorPrompts,
        note: () => this.floorPrompts.length ? [this.floorPromptsAsOf && this.clockNow && 'as of ' + this._ago(this.floorPromptsAsOf), this.floorPromptsError].filter(Boolean).join('. ') : '' });
      if (this.floorShown === 'prompts') this.loadFloorPrompts();
      this.$watch('floorShown', (v) => { if (v === 'prompts') this.loadFloorPrompts(); else this.promptsTipShut(); });
    },
    // The prompts, questions and finds lists of the registry, read on opening
    // the tab, at most once a minute, and only with a token, since the registry
    // is private. A timed read of rows read since the last one leaves their age
    // to the ring.
    async loadFloorPrompts(force, auto) {
      if (this.floorPromptsLoading) return;
      if (!force && this.floorPromptsAt && Date.now() - this.floorPromptsAt < 60000) return;
      const token = this._savedToken();
      if (!token) { this.floorPromptsError = 'Save a GitHub token to read the prompts: they are in a private repository.'; return; }
      this.floorPromptsLoading = true; this.floorPromptsError = '';
      if (feed && !(auto && Date.now() - feed.at < 2 * this.RECENT_EVERY)) this.floorPromptsAsOf = feed.at;
      try {
        await Promise.all([this._selfLoad('kits/lists.js', () => !!window.Lists), this._selfLoad('kits/kept-files.js', () => !!window.KeptFiles)]);
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
        got.seats ||= this._seatsKnown();
        feed ||= window.KeptFiles.feed(PROMPT_LISTS, (files, how) => this._floorPromptsTake(files, how), { job: 'Floor: prompts' });
        const lists = feed.read(reg, { cause: auto ? 'timer' : force ? 'tap' : 'arrival' });
        // Unread, they leave a row without an emoji rather than with another's.
        const seats = this._findSeats(reg).then(v => { got.seats = v; this._floorPromptsDraw(); })
          .catch(e => window.__note?.(e, { where: 'alpineComponents/floor-prompts.js', why: 'The prompts show no session emoji or name' }));
        await lists;
        this.floorPromptsAsOf = 0;
        this.floorPromptsAt = Date.now();
        await seats;
      } catch (e) {
        const missed = (e?.failed || PROMPT_LISTS).map(promptList), stale = missed.some(k => got[k]);
        const which = missed.length < PROMPT_LISTS.length ? ' the ' + missed.join(' and ') : stale ? '' : ' the prompts';
        this.floorPromptsAsOf = stale ? feed.at : 0;
        this.floorPromptsError = 'Could not ' + (stale ? 'refresh' : 'read') + which + ': ' + (e?.why || e?.message || e);
        this._floorPromptsDraw();
      } finally { this.floorPromptsLoading = false; }
    },
    // The feed's lists (kits/kept-files.js). The kept ones are parsed a task
    // apart, each drawn as it is; those read since are drawn together.
    async _floorPromptsTake(files, { at, kept }) {
      const next = {};
      for (const [path, text] of files) {
        if (text == null && path === PROMPT_LISTS[0]) throw new Error('main holds no ' + path);
        const l = text == null ? {} : JSON.parse(text), items = Array.isArray(l.items) ? l.items : [], key = promptList(path);
        next[key] = key !== 'prompts' ? items : items.filter(p => p && p.session && p.created_at)
          .map(p => ({ p, id: p.session + '@' + p.created_at, at: Date.parse(p.created_at) || 0 }))
          .sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : -1));
        if (key === 'prompts') next.window = l.window || null;
        if (kept) { this.floorPromptsAsOf = at; Object.assign(got, next); this._floorPromptsDraw(); }
        if (files.size > 1) await this._painted();
      }
      if (!kept) { Object.assign(got, next); this._floorPromptsDraw(); }
    },
    // The rows drawn again. A reader who has scrolled, or has a row's panel-tip
    // open, keeps the row in view where it is and every row that was shown.
    _floorPromptsDraw() {
      if (!got.prompts) return;
      const box = this.$root.closest('[data-fab-floor-list]'), rows = [...this.$root.querySelectorAll('[data-fab-prompt]')], tip = this.promptsTip;
      const hold = !box ? null : tip ? rows.find(r => tip.key.endsWith(':' + r.dataset.fabPrompt))
        : box.scrollTop > 0 ? rows.find(r => r.getBoundingClientRect().bottom > box.getBoundingClientRect().top) : null;
      const top = hold?.getBoundingClientRect().top, last = hold && this.floorPrompts.at(-1)?.id;
      this.floorPromptsShown = Math.max(this.floorPromptsShown, this.FLOOR_FINDS, last ? got.prompts.findIndex(x => x.id === last) + 1 : 0);
      this.floorPromptsTotal = got.prompts.length;
      this.floorPromptsWindow = got.window;
      this.floorPrompts = this._floorRenew(this.floorPrompts, this.floorPromptRows());
      const r = tip && this.floorPrompts.find(x => tip.key === tip.kind + ':' + x.id);
      if (r) Object.assign(tip, this.promptsTipRows(tip.kind, r));
      if (hold) this.$nextTick(() => { const by = hold.getBoundingClientRect().top - top; if (by) box.scrollTop += by; });
    },
    floorPromptsMore() { this.floorPromptsShown += this.FLOOR_FINDS; this._floorPromptsDraw(); },
    // The rows shown. A prompt's questions are the question items whose ids its
    // `questions` names. A find goes to the newest prompt of its session whose
    // time is at or before the find's; a find older than every listed prompt of
    // its session, or of a session the list does not hold, is left off.
    floorPromptRows() {
      const SITE = 'https://mehrlander.github.io/web-tools/';
      const { prompts, questions, finds, seats } = got, part = prompts.slice(0, this.floorPromptsShown);
      const idsOf = (p) => (Array.isArray(p.questions) ? p.questions : []).map(String);
      const want = new Set(part.flatMap(({ p }) => idsOf(p)));
      const qById = questions && new Map(questions.filter(q => q && q.id && want.has(String(q.id))).map(q => [String(q.id), q]));
      const nameOf = (short) => {
        const emoji = (seats?.bySession || {})[short];
        const seat = emoji && Object.keys(seats).find(k => seats[k] === emoji);
        return seat ? seat.replace(/^\w/, c => c.toUpperCase()) + ' standing session' : 'session ' + short;
      };
      const rows = part.map(({ p, id, at }) => {
        const short = String(p.session), page = 'pages/turn.html#id=' + encodeURIComponent(short) + '&at=' + encodeURIComponent(p.created_at);
        const qs = idsOf(p).map(q => (qById ? qById.get(q) : { id: q, text: this.floorPromptsError ? 'Could not read the question' : 'Reading the question…' })).filter(Boolean).map(q => {
          const turn = (Array.isArray(q.hits) ? q.hits : []).find(h => h && h.kind === 'page' && String(h.url || '').startsWith(SITE + 'pages/turn.html'));
          return { key: String(q.id), label: String(q.cue || q.text || '').trim(), href: turn ? turn.url : SITE + page };
        });
        return { id, short, at, created: String(p.created_at), text: String(p.text || '').trim(),
                 page, age: at ? this._age(new Date(at).toISOString()) : '', when: this.floorWhen(at),
                 emoji: seats ? (seats.bySession || {})[short] || this._sessionEmoji(short) : '', name: nameOf(short),
                 sessionHref: SITE + 'pages/session.html#id=' + encodeURIComponent(short),
                 questions: qs, finds: [] };
      });
      const byId = new Map(rows.map(r => [r.id, r])), bySession = new Map(rows.map(r => [r.short, []]));
      prompts.forEach(x => bySession.get(String(x.p.session))?.push(x));
      (finds || []).filter(f => f && f.id && f.session && f.created_at && bySession.has(String(f.session))).forEach(f => {
        const t = Date.parse(f.created_at) || 0;
        const near = byId.get(bySession.get(String(f.session)).find(x => x.at <= t)?.id);
        if (near) near.finds.push({ key: String(f.id), label: String(f.cue || f.text || '').replace(/\*\*/g, '').trim(), age: this._age(new Date(t).toISOString()) });
      });
      return rows;
    },
    // ── The panel-tip: the list behind a mark ───────────────────────────
    promptsTipRows(kind, r) {
      if (kind === 'questions') {
        return { head: r.questions.length === 1 ? 'A question this prompt yielded' : r.questions.length + ' questions this prompt yielded',
                 note: '', rows: r.questions.map(q => ({ ...q, find: '' })) };
      }
      return { head: r.finds.length === 1 ? 'A find near this prompt' : r.finds.length + ' finds near this prompt',
               note: 'Approximate: a find is placed under the newest prompt of its session at or before the time it was filed.',
               rows: r.finds.map(f => ({ key: f.key, label: f.label, href: '', find: f.key, sub: f.age })) };
    },
    async promptsTipToggle(kind, r, el) {
      if (this.promptsTip && this.promptsTip.key === kind + ':' + r.id) return this.promptsTipShut();
      if (!window.PanelTip) { try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) { return; } }
      const at = (t) => { const p = window.PanelTip.place(el, t, { width: 380 }); return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight }; };
      this.promptsTip = { key: kind + ':' + r.id, kind, ...this.promptsTipRows(kind, r), ...at(null) };
      this.$nextTick(() => {
        const t = document.querySelector('[data-fab-prompts-tip]');
        if (!t || !this.promptsTip) return;
        Object.assign(this.promptsTip, at(t));
        if (!this._promptsTipWired) {
          this._promptsTipWired = true;
          window.PanelTip.wire(t, { onClose: () => this.promptsTipShut(), except: ['[data-fab-prompts-tipper]'], stale: false, label: 'prompts panel-tip' });
        }
      });
    },
    promptsTipShut() { if (this.promptsTip) this.promptsTip = null; },
    // A find in the panel-tip opens the Finds list at that find (&floor.find=).
    promptsOpenFind(id) {
      this.promptsTipShut();
      this._floorFind = id;
      this.openFloor('finds');
      this.floorParts.finds?.apply?.();
    },
    template: `
          <div x-show="floorPromptsError &amp;&amp; !floorPrompts.length" class="text-sm text-base-content/60 px-1 py-2" x-text="floorPromptsError"></div>
          <div x-show="!floorPromptsError &amp;&amp; floorPromptsLoading &amp;&amp; !floorPrompts.length" class="text-sm text-base-content/50 px-1 py-2">Reading the prompts…</div>
          <div x-show="!floorPromptsError &amp;&amp; !floorPromptsLoading &amp;&amp; floorPromptsAt &amp;&amp; !floorPrompts.length" class="text-sm text-base-content/50 px-1 py-2">No prompt is indexed.</div>
          <ul x-show="floorPrompts.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Prompts">
            <template x-for="p in floorPrompts" :key="p.id">
              <li class="flex items-center gap-x-1.5 min-w-0 px-1 py-1 border-b border-base-300" :data-fab-prompt="p.id"
                  :class="promptsTip &amp;&amp; promptsTip.key.endsWith(':' + p.id) ? 'bg-primary/5' : ''">
                <a :href="p.sessionHref" @click="floorLink($event, p.sessionHref)" data-fab-prompt-session
                   class="shrink-0 w-6 text-center text-[13px] leading-none rounded cursor-pointer" :aria-label="'Typed in ' + p.name" :data-title-tip="'Typed in ' + p.name" x-text="p.emoji"></a>
                <a :href="recentPageHref(p.page)" @click.prevent="promptsTipShut(); recentGoPage(p.page)" data-fab-prompt-link
                   class="min-w-0 flex-1 truncate text-sm text-base-content/80 rounded hover:text-primary cursor-pointer"
                   x-text="p.text || '(no text)'" :aria-label="p.text" :data-title-tip="p.text"></a>
                <span class="shrink-0 flex items-center gap-0.5 min-h-7 text-base-content/70" data-fab-prompt-marks>
                  <button type="button" x-show="p.questions.length" data-fab-prompts-tipper data-fab-prompt-questions
                          @click="promptsTipToggle('questions', p, $el)"
                          class="btn btn-ghost btn-xs h-7 min-h-7 gap-1 px-1.5 font-normal"
                          :aria-label="p.questions.length + (p.questions.length === 1 ? ' question' : ' questions')"
                          :data-title-tip="(p.questions.length === 1 ? 'A question' : p.questions.length + ' questions') + ' this prompt yielded'">
                    <i class="ph ph-seal-question text-[17px]"></i><span class="font-mono text-sm tabular-nums" x-text="p.questions.length"></span>
                  </button>
                  <button type="button" x-show="p.finds.length" data-fab-prompts-tipper data-fab-prompt-finds
                          @click="promptsTipToggle('finds', p, $el)"
                          class="btn btn-ghost btn-xs h-7 min-h-7 gap-1 px-1.5 font-normal text-base-content/50"
                          :aria-label="p.finds.length + (p.finds.length === 1 ? ' find' : ' finds') + ' near, approximate'"
                          :data-title-tip="(p.finds.length === 1 ? 'A find' : p.finds.length + ' finds') + ' near this prompt (approximate: placed by time)'">
                    <i class="ph ph-binoculars text-[17px]"></i><span class="font-mono text-sm tabular-nums" x-text="'~' + p.finds.length"></span>
                  </button>
                </span>
                <span class="shrink-0 w-9 text-right font-mono text-xs tabular-nums text-base-content/50" x-text="p.age" :data-title-tip="p.when" data-fab-prompt-age></span>
              </li>
            </template>
          </ul>
          <div x-show="floorPrompts.length" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-prompts-foot>
            <span x-text="'Showing ' + floorPrompts.length + ' of ' + floorPromptsTotal + (floorPromptsWindow &amp;&amp; floorPromptsWindow.oldest ? ', indexed since ' + new Date(floorPromptsWindow.oldest).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')"></span>
            <button type="button" x-show="floorPromptsTotal > floorPrompts.length" class="btn btn-ghost btn-xs" data-fab-prompts-more
                    @click="floorPromptsMore()">Show more</button>
          </div>
          <template x-teleport="body">
            <div x-show="promptsTip" x-cloak role="dialog" data-fab-prompts-tip :aria-label="promptsTip ? promptsTip.head : ''"
                 class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
                 :style="promptsTip ? 'left:' + promptsTip.x + 'px;top:' + promptsTip.y + 'px;width:' + promptsTip.w + 'px;max-height:' + promptsTip.mh + 'px' : ''">
              <template x-if="promptsTip">
                <div class="flex flex-col gap-1 p-3 text-sm" :data-kind="promptsTip.kind">
                  <div class="text-xs font-medium text-base-content/60" x-text="promptsTip.head"></div>
                  <p x-show="promptsTip.note" class="text-xs leading-snug text-base-content/50" x-text="promptsTip.note"></p>
                  <template x-for="r in promptsTip.rows" :key="r.key">
                    <a :href="r.href || '#'" @click="r.find ? ($event.preventDefault(), promptsOpenFind(r.find)) : floorLink($event, r.href)" data-part="tip-row"
                       class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200 hover:text-primary">
                      <span class="min-w-0 flex-1 break-words leading-snug text-base-content/80" x-text="r.label"></span>
                      <span x-show="r.sub" class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="r.sub"></span>
                      <i x-show="r.href &amp;&amp; !floorStays(r.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40"></i>
                    </a>
                  </template>
                </div>
              </template>
            </div>
          </template>`,
    };
  });
}
if (window.Alpine && window.Alpine.data) registerFloorPrompts();
else document.addEventListener('alpine:init', registerFloorPrompts);
(window.__floorParts = window.__floorParts || {}).prompts = true;
