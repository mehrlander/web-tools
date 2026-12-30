// alpineComponents/standing-role.js: one standing role (Bach, Content), held by one session
// after another, on a page of its own with three tabs:
//
//   Work       the work threads the role's sessions took part in, those where one of
//              them had the latest turn first, each with the inquiries it touched
//   Inquiries  the open inquiries whose next step names the role
//   Sessions   the sessions that have held the role, and the ones they started
//
// Each tab is a list beside, or over, a strip of cards (kits/linked-swiper.js).
// pages/standing.html mounts it over its own list and owns the address:
//
//   standingRole({ role, programs, rows, tab, item, onPlace, onBack })
//     role      a row of WatchFeed.standing: name, icon, program, holders, persona,
//               programPage
//     programs  every such row, for the marks of the other roles
//     rows      state/sessions.json's rows
//     tab, item what the address names; onPlace({ tab, item }) as the reader moves
//     onBack    the way back to the list
//
// It reads the work threads and Gemini's session summaries at the background branch and
// the inquiry records at main. No user call is listed: each is linked from the turn of
// the session that filed it (session-brief.js, turnCallsHtml).
document.addEventListener('alpine:init', () => {
  const WHERE = 'alpineComponents/standing-role.js', STORE = 'mehrlander/web-tools-private', DAY_MS = 86400000;
  const TABS = [['work', 'Work', 'ph-path', 'work thread'], ['inquiries', 'Inquiries', 'ph-seal-question', 'inquiry'],
                ['sessions', 'Sessions', 'ph-chat-circle', 'session']].map(([k, n, i, noun]) => ({ k, n, i, noun }));
  const esc = (s) => window.esc(s), md = (s) => window.markdownHtml.line(String(s || ''));
  const upper = (s) => { const t = String(s || '').trim(); return t && t[0].toUpperCase() + t.slice(1); };
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // A title's words, cut to their stems, so "Diagram kit" meets "One SVG diagram kit".
  const SMALL = new Set('with that from this what which when each their where into than web tools session sessions page pages view'.split(' '));
  const words = (t) => new Set((String(t).toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !SMALL.has(w)).map((w) => w.replace(/(?:ing|ed|es|s)$/, '')));

  Alpine.data('standingRole', (o) => {
    let swiper = null;
    return {
      o, TABS, tab: TABS.some((t) => t.k === o.tab) ? o.tab : 'work', picked: { [o.tab || 'work']: o.item || '' },
      threads: null, records: null, topics: {}, unread: [], busy: false, _rows: {},

      template: `
        <section class="flex h-full min-h-0 flex-col" data-at="standing-role" :data-role="role.program">
          <header class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 sm:px-4">
            <div class="flex min-w-0 grow items-center gap-2 sm:grow-0">
              <button type="button" @click="o.onBack()" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" aria-label="All standing sessions" data-title-tip="All standing sessions"><i class="ph ph-arrow-left text-lg"></i></button>
              <span class="text-2xl leading-none" x-text="role.icon"></span>
              <h1 class="truncate text-xl font-semibold" x-text="role.name"></h1>
              <span class="ml-auto flex items-center sm:ml-1">
                <a x-show="aboutHref" :href="aboutHref || null" class="btn btn-ghost btn-sm btn-square hover:text-primary" :aria-label="aboutTip" :data-title-tip="aboutTip" data-role-about><i class="ph text-lg" :class="role.persona ? 'ph-identification-card' : 'ph-compass'"></i></a>
                <a :href="window.RepoAddress.session(role.id)" class="btn btn-ghost btn-sm btn-square hover:opacity-75" aria-label="Open its session in Claude" data-title-tip="Open its session in Claude" data-role-claude x-html="window.claudeMark?.svg?.({ cls: 'size-4.5' }) || ''"></a>
                <button type="button" @click="load(true)" :disabled="busy" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" aria-label="Read again" data-title-tip="Read again"><i class="ph ph-arrows-clockwise text-lg" :class="busy && 'animate-spin'"></i></button>
              </span>
            </div>
            <div class="scroll-strip inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-base-200/60 p-0.5 [scrollbar-width:none]" role="tablist" :aria-label="role.name" data-slot="frame:tabs">
              <template x-for="t in TABS" :key="t.k">
                <button type="button" role="tab" @click="show(t.k)" :aria-selected="tab === t.k" :data-role-tab="t.k"
                        class="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium"
                        :class="tab === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"><i class="ph text-base" :class="t.i"></i><span x-text="t.n"></span></button>
              </template>
            </div>
          </header>
          <p x-show="left" class="shrink-0 px-4 pb-2 text-base text-error break-words" x-text="left?.text" :data-title-tip="left?.tip"></p>
          <p x-show="note" class="px-4 pt-3 text-base text-base-content/60" x-text="note"></p>
          <div x-ref="root" x-show="!note" class="min-h-0 grow border-t border-base-300">
            <div x-ref="list" role="listbox" :aria-label="noun"></div>
            <div x-ref="card"></div>
          </div>
        </section>`,

      init() { window.mountTemplate(this); this.load(); },
      destroy() { swiper?.destroy(); swiper = null; },

      get role() { return this.o.role; },
      get noun() { return TABS.find((t) => t.k === this.tab).noun; },
      get left() { return window.GH.leftOut(this.unread); },
      // What the role is: its persona's page, or its program's.
      get aboutHref() { const r = this.role; return r.persona ? window.RepoAddress.app({ view: 'personas', persona: r.persona }) : r.programPage ? window.RepoAddress.app({ view: 'program', program: r.program }) : ''; },
      get aboutTip() { return this.role.persona ? 'Its persona' : 'Its program'; },
      get source() { return { work: this.threads, inquiries: this.records, sessions: this.o.rows }[this.tab]; },
      // The line in place of an empty list.
      get note() {
        if (!this.source) return this.busy ? 'Loading…' : this.left ? '' : 'Nothing read yet.';
        return this.items().length ? '' : { work: 'No open work thread names one of its sessions.', inquiries: 'No open inquiry waits on it.', sessions: 'No session of its own is recorded.' }[this.tab];
      },

      load(fresh = false) { return window.GH.job('Standing role: read', fresh ? 'tap' : 'arrival', () => this.read(fresh)); },
      async read(fresh) {
        this.busy = true;
        const at = (ref) => new window.GH({ token: window.GH.token(), repo: STORE, ref }), I = window.InquiryRecords;
        const reads = {
          'the work threads': async () => { this.threads = I.workthreads(JSON.parse((await at('background').get(I.WORKTHREADS, fresh ? window.GH.FRESH : {})).text)); },
          'the inquiries': async () => {
            const got = await I.readAll(at('main'), { fresh });
            this.records = got.records.map((r) => ({ text: r.text, ...I.parse(r.name, r.text) })).filter((r) => r.id);
            return got.unread;
          },
          'the session summaries': async () => { this.topics = (await window.RepoSessionsCache.readSlimTopics(at(window.RepoSessionsCache.TOPICS_REF))).doc?.sessions || {}; },
        };
        const { got, unread } = await window.GH.readEach(Object.keys(reads), async (k) => { const left = await reads[k](); this.draw(); return left || []; }, { where: WHERE });
        this.unread = [...unread, ...got.flat()];
        this.busy = false;
      },

      // ── What each tab lists ──
      // The role's sessions by short id, the one that holds it now first.
      get shorts() { return this.role.holders.map((h) => h.short).filter(Boolean); },
      mine(id) { return this.shorts.some((s) => s.startsWith(id) || id.startsWith(s)); },
      // The standing role a session holds, from either form of its id.
      roleOf(id) { return this.o.programs.find((p) => p.holders.some((h) => h.id === id || h.short && h.short === String(id).slice(0, 8))) || null; },
      sessionName(short) { return this.topics[short]?.title || this.o.rows.find((r) => r.id === short)?.ask || short; },

      items() {
        return this._rows[this.tab] || (this._rows[this.tab] = { work: () => this.work(), inquiries: () => this.next(), sessions: () => this.sessions() }[this.tab]());
      },
      // The threads still open, as the Sessions view and the floor panel count them. The
      // list names each thread's sessions, the one with the latest turn first.
      work() {
        const mine = (this.threads || []).filter((t) => !['landed', 'stale'].includes(t.state) && t.sessions.some((s) => this.mine(s)));
        const last = (t) => this.mine(t.sessions[0]);
        return [...mine.filter(last).map((t) => ({ ...t, group: this.role.name + ' had the latest turn', icon: this.role.icon })),
                ...mine.filter((t) => !last(t)).map((t) => ({ ...t, group: 'Another session had the latest turn', icon: '' }))];
      },
      // The inquiries a thread touched: those whose title shares most words with its own
      // first, then the open ones, since the list names them in no order.
      inquiriesOf(t) {
        const by = new Map((this.records || []).map((r) => [r.id, r])), own = words(t.title);
        return t.inquiries.map((id) => by.get(id)).filter(Boolean)
          .map((r) => { const w = [...words(r.title)]; return { r, n: w.filter((x) => own.has(x)).length / Math.sqrt(w.length || 1), open: r.status === 'open' }; })
          .sort((a, b) => b.n - a.n || b.open - a.open || a.r.title.localeCompare(b.r.title)).map((x) => x.r);
      },
      // Open inquiries whose next step names the role: first where it moves first.
      next() {
        const names = [this.role.name, this.role.program].map((s) => String(s).toLowerCase()), I = window.InquiryRecords;
        const is = (a) => names.includes(String(a.label || '').toLowerCase()) || a.kind === 'session' && this.mine(String(a.key || ''));
        return (this.records || []).filter((r) => r.status === 'open').map((r) => {
          const rec = I.read(r.text, { programs: this.o.programs.map((p) => p.name) }), actors = rec.next?.actors || [], k = actors.findIndex(is);
          return k < 0 ? null : { id: r.id, title: r.title, at: rec.next.date || I.acted(r), goal: rec.goal, next: rec.next.next, actors, questions: rec.questions,
                                  k: k ? 1 : 0, group: k ? 'Another moves first' : this.role.name + ' moves next', icon: k ? '' : this.role.icon };
        }).filter(Boolean).sort((a, b) => a.k - b.k || b.at.localeCompare(a.at));
      },
      sessions() {
        const held = this.role.holders.map((h, i) => ({ id: h.id, short: h.short, row: h.row, at: h.row?.ended || h.to || h.since || '', title: this.topics[h.short]?.title || this.role.name, since: h.since, to: h.to, held: true,
          group: i ? 'Held the role before' : 'Holds the role', icon: this.role.icon }));
        const started = this.role.holders.flatMap((h) => h.workers).map((w) => ({ id: w.id, short: w.row?.id || '', row: w.row, at: w.row?.ended || w.at, since: w.at, title: this.roleOf(w.id)?.name || w.label, role: this.roleOf(w.id), group: 'Started by it', icon: '' }))
          .sort((a, b) => b.at.localeCompare(a.at));
        return [...held, ...started];
      },

      // ── Drawing ──
      sel() { const ids = this.items().map((x) => x.id), k = this.picked[this.tab]; return ids.includes(k) ? k : ids[0] || ''; },
      show(k) { if (this.tab === k) return; this.tab = k; this.redraw(); this.place(); },
      place() { this.o.onPlace?.({ tab: this.tab, item: this.picked[this.tab] || '' }); },
      draw() { this._rows = {}; this.redraw(); },
      redraw() {
        this.$nextTick(async () => {
          const { root, list, card } = this.$refs;
          if (!list?.isConnected || this.note) return;
          list.innerHTML = this.listHtml();
          if (swiper) return swiper.mount();
          swiper = window.linkedSwiper.attach({
            root, list, detail: card, key: 'role-row', noun: 'item', dragSplitter: 'standing-role-list', slim: true,
            listMax: 'max-h-[min(42dvh,26rem)]', innerClass: 'h-full w-full min-w-0', slidePad: 'p-0', slideScroll: true,
            ids: () => this.items().map((x) => x.id), sel: () => this.sel(),
            head: ({ i, n, tight }) => { const x = this.items()[i]; return !x ? '' : this.markHtml(x, 'mr-2') + window.linkedSwiper.head({ title: x.title }, i, n, this.noun, { tight, slim: true, beside: this.openHtml(x) }); },
            body: (id) => { const x = this.items().find((y) => y.id === id); return !x ? '' : '<div class="@container px-4 pt-2 pb-8 text-base" data-role-card="' + esc(id) + '">' + this[this.tab + 'Card'](x) + '</div>'; },
            onPick: (id) => { this.picked[this.tab] = id; this.place(); },
          });
        });
      },
      // The way to an inquiry's or a session's own page, in its card's head. A narrow head
      // cuts the title, so the card below it gives the whole one.
      openHtml(x) {
        if (this.tab === 'work') return '';
        const [href, tip] = this.tab === 'inquiries' ? [window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(x.id)), 'Open the inquiry'] : [window.RepoAddress.session(x.short || x.id), 'Open the session'];
        return `<a href="${esc(href)}" class="btn btn-ghost btn-sm btn-square -my-1 flex-none hover:text-primary" aria-label="${tip}" data-title-tip="${tip}" data-role-open><i class="ph ph-arrow-right text-lg"></i></a>`;
      },
      titleHtml(text) { return `<p class="text-lg font-medium leading-7 @3xl:hidden">${esc(text)}</p>`; },
      // What kind of thing a row or a card is: its tab's glyph, a standing role's own mark,
      // or a hammer for a session started for one job.
      markHtml(x, more = '') {
        if (this.tab === 'sessions' && (x.held || x.role)) return `<span class="${more} w-6 flex-none text-center text-lg leading-none" role="img" aria-label="Standing session">${esc((x.role || this.role).icon)}</span>`;
        const [icon, word] = this.tab === 'sessions' ? ['ph-hammer', 'Worker session'] : [TABS.find((t) => t.k === this.tab).i, upper(this.noun)];
        return `<i class="ph ${icon} ${more} w-6 flex-none text-center text-lg text-base-content/50" role="img" aria-label="${word}"></i>`;
      },
      listHtml() {
        let group = '';
        const items = this.items();
        return items.map((x) => {
          const head = x.group === group ? '' : `<div class="sticky top-0 z-10 flex items-center gap-2 bg-base-200 px-3.5 py-1 text-sm font-medium text-base-content/70" data-role-group>
            <span class="min-w-0 truncate">${esc(x.group)}</span><span class="tabular-nums text-base-content/50">${items.filter((y) => y.group === x.group).length}</span></div>`;
          group = x.group;
          const end = this.tab === 'work' ? this.waitsHtml(x) : this.tab === 'sessions' ? `<span class="flex-none">${esc(this.stateOf(x))}</span>` : '';
          return head + `<div role="option" data-role-row="${esc(x.id)}" class="flex cursor-pointer items-center gap-2.5 border-b border-base-200 px-3.5 py-2 hover:bg-base-200/60 aria-selected:bg-primary/10">
            ${this.markHtml(x)}<span class="line-clamp-2 min-w-0 grow text-base leading-snug">${esc(x.title)}</span>${end}
            <span class="w-10 flex-none text-right text-xs tabular-nums text-base-content/60">${esc(x.at ? window.GH.agoShort(x.at) : '')}</span></div>`;
        }).join('');
      },
      waitsHtml(t) {
        const m = window.RepoSessionsCache.statusMark({ status: 'open', waits_on: t.waitsOn });
        return `<i class="ph ${m.icon} flex-none text-lg ${t.waitsOn === 'owner' ? 'text-amber-600' : 'text-base-content/50'}" role="img" aria-label="${esc(m.tip)}" data-title-tip="${esc(m.tip)}"></i>`;
      },
      stateOf(x) { return window.ClosingState?.GLYPH?.[x.row?.state] || ''; },
      stepHtml(mark, text) { return !text ? '' : `<div class="mt-4 flex gap-2.5 rounded-lg bg-base-200/70 px-3 py-2.5 first:mt-0 @3xl:mt-2" data-role-step><span class="flex h-6 flex-none items-center gap-1">${mark}</span><span class="min-w-0 break-words">${text}</span></div>`; },
      linkHtml(href, mark, text, end = '') {
        return `<a href="${esc(href)}" class="flex min-w-0 items-start gap-2.5 border-b border-base-200 py-2 hover:text-primary"><span class="flex h-6 w-6 flex-none items-center justify-center">${mark}</span><span class="min-w-0 grow break-words">${esc(text)}</span>${end}</a>`;
      },

      workCard(t) {
        const marks = { open: '', closed: '<i class="ph ph-check mt-1 flex-none text-base-content/50" role="img" aria-label="Closed"></i>' };
        const inquiries = this.inquiriesOf(t).map((r) => this.linkHtml(window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(r.id)),
          '<i class="ph ph-seal-question text-lg text-base-content/50" role="img" aria-label="Inquiry"></i>', r.title, marks[r.status] ?? `<span class="flex-none text-sm text-base-content/60">${esc(r.status)}</span>`)).join('');
        const sessions = t.sessions.map((s) => { const p = this.roleOf(s);
          return this.linkHtml(window.RepoAddress.session(s), p ? `<span class="text-lg leading-none" role="img" aria-label="Standing session">${esc(p.icon)}</span>` : '<i class="ph ph-chat-circle text-lg text-base-content/50" role="img" aria-label="Session"></i>', p ? p.name : this.sessionName(s)); }).join('');
        return `<p class="text-lg leading-7">${md(upper(t.goal))}</p>${this.stepHtml(this.waitsHtml(t), md(upper(t.next || t.waiting)))}
          <div class="mt-4 grid gap-x-8 gap-y-4 @3xl:grid-cols-2"><div class="min-w-0" data-role-thread-inquiries>${inquiries}</div><div class="min-w-0" data-role-thread-sessions>${sessions}</div></div>`;
      },
      inquiriesCard(x) {
        const mark = (a) => { const p = this.o.programs.find((q) => [q.name, q.program].some((s) => String(s).toLowerCase() === String(a.label).toLowerCase()));
          const word = a.kind === 'owner' ? 'You' : p?.name || a.label;
          return p ? `<span class="text-lg leading-none" role="img" aria-label="${esc(word)}" data-title-tip="${esc(word)}">${esc(p.icon)}</span>`
            : `<i class="ph ${a.kind === 'owner' ? 'ph-user-circle' : a.kind === 'worker' ? 'ph-hammer' : 'ph-chat-circle'} text-lg" role="img" aria-label="${esc(word)}" data-title-tip="${esc(word)}"></i>`; };
        return `${this.titleHtml(x.title)}
          ${this.stepHtml(x.actors.map(mark).join(''), md(upper(x.next)))}
          <p class="mt-4">${md(upper(x.goal))}</p>
          <ol class="mt-3">${x.questions.map((q) => `<li class="flex gap-2.5 border-b border-base-200 py-2"><span class="w-5 flex-none text-right tabular-nums text-base-content/50">${q.n}</span><span class="min-w-0 break-words">${md(q.title || q.text)}</span></li>`).join('')}</ol>`;
      },
      sessionsCard(x) {
        const t = this.topics[x.short] || {}, open = window.RepoSessionsCache.topicStatuses(t.topic_status).filter((s) => s.status === 'open');
        const from = x.since || x.row?.started, to = x.to || x.row?.ended, spans = from && to && Date.parse(to) - Date.parse(from) > DAY_MS && day(from) !== day(to);
        const topics = open.map((s) => { const m = window.RepoSessionsCache.statusMark(s);
          return `<li class="flex gap-2.5 border-b border-base-200 py-2"><i class="ph ${m.icon} mt-0.5 flex-none text-lg ${s.waits_on === 'owner' ? 'text-amber-600' : 'text-base-content/50'}" role="img" aria-label="${esc(m.tip)}" data-title-tip="${esc(m.tip)}"></i>
            <span class="min-w-0 break-words">${esc(s.topic)}${s.waiting ? ` <span class="text-base-content/60">${md(s.waiting)}</span>` : ''}</span></li>`; }).join('');
        return `${this.titleHtml(x.title)}
          <p class="text-sm tabular-nums text-base-content/60">${esc([from ? day(from) + (spans ? ' → ' + day(to) : '') : '', x.row?.exchanges ? window.plural(x.row.exchanges, 'turn') : x.row ? '' : 'no record'].filter(Boolean).join(' · '))}</p>
          ${t.summary || x.row?.ask ? `<p class="mt-3">${md(t.summary || x.row.ask)}</p>` : ''}${topics ? `<ul class="mt-3">${topics}</ul>` : ''}`;
      },
    };
  });
});
