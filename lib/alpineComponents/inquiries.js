// inquiries.js: the Inquiries view (?view=inquiries). The inquiry records in
// mehrlander/web-tools tracker/inquiries/, one Markdown file a record, as a
// list beside, or over, a strip of one card per record (html-style rule 11, through kits/linked-swiper.js).
// A card is the record rendered by the app's shared reader
// (alpineComponents/viewer.js), whose relative links resolve in the hub at the
// revision read; a link to a sibling record opens that record's card here.
//
// The files are read at the selected revision of the hub, the way the Program
// view reads its registries: signed in through the API, signed out from
// raw.githubusercontent, with the folder listed by one contents call either
// way. kits/inquiry-records.js parses each file into a row.
//
// The list runs draft, then open, closed and dropped, and inside a status by
// program. A draft is a record its opener sent to a lead that has not taken it
// up; its heading and its card's badge say "Sent to lead". Two filter rows
// narrow it, by program and by lead, and a box by words in a record's id,
// title or text (data-find-input). A lead is named
// by its session's title from the sessions index (state/sessions.json in the
// registry, read signed in), linked to pages/session.html; a lead the index
// does not hold is named by its session id and linked to the session itself.
//
// The shell (app/index.html) hands nothing in: it holds the open record's id
// as `inquiriesItem` (`&item=`) and takes a pick through setInquiriesItem.
(() => {
  const HUB = 'mehrlander/web-tools';
  const SESSION_PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
  const CALL_PAGE = 'https://mehrlander.github.io/web-tools/pages/user-call.html#src=';
  const esc = (s) => window.esc(String(s ?? ''));
  const useRef = () => {
    try { return window.GH?.refFor?.(HUB) || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  // Text read, by id, outside Alpine: nothing on the page reacts to it.
  const TEXT = new Map();
  const STATUS_MARK = {
    draft: { icon: 'ph-paper-plane-tilt', cls: 'text-info', label: 'Sent to lead' },
    open: { icon: 'ph-circle-dashed', cls: 'text-base-content/50', label: 'Open' },
    closed: { icon: 'ph-check-circle', cls: 'text-success', label: 'Closed' },
    dropped: { icon: 'ph-x-circle', cls: 'text-base-content/40', label: 'Dropped' },
  };
  const NONE = '-';
  const markOf = (st) => STATUS_MARK[st] || { icon: 'ph-circle', cls: 'text-base-content/40', label: st || 'No status' };

  document.addEventListener('alpine:init', () => Alpine.data('inquiries', () => ({
    description: 'Inquiries view: the inquiry records in tracker/inquiries/, drafts sent to a lead first, then open, grouped by program, each row giving its lead, opening date, question count and latest progress, beside the selected record rendered in full.',
    rows: [], loading: true, err: '', ref: 'main', sel: '',
    program: '', lead: '',
    q: '',          // the view's own filter: every word in the id, title or text
    leads: {},   // session id -> { short, topic } from the sessions index and the topics rollup
    standing: {},   // session id -> program label, from the hub's .web-tools.json programs
    seat: {},       // session id -> the name of the program it stands for
    progs: {},      // program name -> window.Programs row, for its icon

    template: `
      <div class="flex h-full min-h-0 flex-col gap-2">
        <div class="flex flex-none items-center gap-2">
          <i class="ph ph-seal-question text-xl text-base-content/70" aria-hidden="true"></i>
          <span class="min-w-[5ch] font-mono text-sm tabular-nums text-base-content/60" x-text="shown.length + (shown.length === rows.length ? '' : '/' + rows.length)"></span>
          <span x-show="ref !== 'main'" class="badge badge-ghost badge-sm font-mono" x-text="'@' + ref"></span>
          <!-- data-find-input: this view's own filter, so a bare keystroke
               and Ctrl+F narrow the records rather than open the finder. -->
          <label class="input input-sm flex min-w-0 grow items-center gap-2 sm:max-w-xs">
            <i class="ph ph-magnifying-glass text-base-content/40" aria-hidden="true"></i>
            <input type="search" x-model.debounce.150ms="q" data-find-input data-find-noun="inquiry" :data-find-count="shown.length"
                   placeholder="Inquiries by word" aria-label="Filter inquiries" class="grow min-w-0 text-base">
          </label>
          <button class="btn btn-ghost btn-sm btn-square" @click="load(true)" :disabled="loading" data-title-tip="Read the records again" aria-label="Read the records again">
            <i class="ph ph-arrows-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          <a class="btn btn-ghost btn-sm gap-1.5" :href="treeUrl()" target="_blank" rel="noopener" data-title-tip="tracker/inquiries on GitHub" aria-label="tracker/inquiries on GitHub">
            <i class="ph ph-github-logo text-lg"></i><span class="hidden sm:inline">GitHub</span></a>
        </div>
        <template x-for="f in filters" :key="f.key">
          <div class="flex flex-none items-center gap-2 overflow-x-auto whitespace-nowrap" data-slot="frame:filters">
            <span class="w-16 flex-none text-sm text-base-content/60" x-text="f.label"></span>
            <button class="badge cursor-pointer gap-1 hover:opacity-75" :class="!$data[f.key] ? 'badge-primary' : 'badge-ghost'" @click="setFilter(f.key, '')">All</button>
            <template x-for="o in f.options" :key="o.value">
              <button class="badge cursor-pointer gap-1 hover:opacity-75" :class="$data[f.key] === o.value ? 'badge-primary' : 'badge-ghost'"
                      :data-title-tip="o.full || null" @click="setFilter(f.key, o.value)"><img x-show="o.img" :src="o.img || ''" alt="" class="size-3.5"><span x-text="o.label"></span><span class="font-mono text-xs tabular-nums opacity-60" x-text="o.n"></span></button>
            </template>
          </div>
        </template>
        <p x-show="err" class="flex-none text-base text-error font-mono" x-text="err"></p>
        <div x-show="loading && !rows.length" class="flex flex-none items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Reading the records</div>
        <div x-show="rows.length" class="flex min-h-0 flex-1 flex-col">
          <!-- On a phone the list and the card run the screen's width, as the
               Calls view's do: the page gutter is padding inside the list's
               scroller, so its scrollbar rides the screen edge. -->
          <div x-ref="root" class="max-sm:-mx-4">
            <div x-ref="list" role="listbox" aria-label="Inquiry records" data-part="list" class="max-sm:px-4"></div>
            <div x-ref="card"></div>
          </div>
        </div>
      </div>`,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.start();
      this.$watch('q', () => this.redraw());
      // An address may land before or after the rows: held either way, and
      // shown once the strip exists.
      this.$watch(() => window.__shell?.inquiriesItem, (id) => {
        if (!id || id === this.sel || (this.rows.length && !this.ids.includes(id))) return;
        this.sel = id;
        this._swiper?.show(id);
        this.reveal();
      });
    },
    destroy() { this._swiper?.destroy(); this._deck?.close?.(); },

    hasToken() { return !!window.__shell?.hasToken?.() || !!window.TOKEN; },
    registry() { return window.__shell?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    treeUrl() { return window.RepoAddress?.github.tree(HUB, this.ref, window.InquiryRecords?.DIR || '') || ''; },

    async start() {
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        if (!window.TitleTip) await window.gh.load('kits/title-tip.js');
        if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js');
        if (!window.dragSplitter) await window.gh.load('kits/drag-splitter.js');
        if (!window.linkedSwiper) await window.gh.load('kits/linked-swiper.js');
      } catch (e) { this.err = 'Could not load the view: ' + (e?.message || e); this.loading = false; return; }
      this.loadLeads();
      await this.load();
    },

    // ── Reading ───────────────────────────────────────────────────────────
    async load(force = false) {
      const R = window.InquiryRecords, authed = this.hasToken(), ref = useRef();
      this.loading = true; this.err = ''; this.ref = ref;
      try {
        const gh = new window.GH({ token: authed ? window.TOKEN : '', repo: HUB, ref });
        const names = (await gh.ls(R.DIR, force ? window.GH.FRESH : undefined))
          .filter((e) => e.type === 'file' && /\.md$/.test(e.name)).map((e) => e.name);
        const read = async (name) => {
          const path = R.DIR + '/' + name;
          if (authed) return (await gh.get(path, force ? window.GH.FRESH : undefined)).text;
          const res = await window.fetch('https://raw.githubusercontent.com/' + HUB + '/' + ref + '/' + path, force ? { cache: 'no-store' } : undefined);
          if (!res.ok) throw new Error(path + ': HTTP ' + res.status);
          return res.text();
        };
        const rows = [];
        await Promise.all(names.map(async (name) => {
          const text = await read(name);
          const row = R.parse(name, text);
          if (row) { TEXT.set(row.id, text); rows.push(row); }
        }));
        this.rows = rows;
        this.loadStanding(gh, authed, ref);
        this.loadCalls();
      } catch (e) {
        this.err = 'Inquiry records unavailable: ' + (e?.message || e);
      } finally { this.loading = false; }
      this.redraw();
    },
    // The sessions index, for each lead's title and short id. Signed out the
    // registry is unreadable, and every lead is named by its session id.
    async loadLeads() {
      if (!this.hasToken()) return;
      try {
        const S = window.RepoSessionsCache;
        const r = await new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }).get('state/sessions.json');
        // A session's topic title, from the follow-up's rollup, where one is
        // written. Not the record's own title, which for many sessions is
        // their opening message.
        let topics = {};
        try {
          const t = await new window.GH({ token: window.TOKEN, repo: this.registry(), ref: S?.TOPICS_REF || 'background' })
            .get(S?.TOPICS_PATH || 'state/session-topics.json');
          topics = JSON.parse(t.text)?.sessions || {};
        } catch { /* leads fall back to short ids */ }
        const leads = {};
        for (const row of JSON.parse(r.text)?.rows || []) {
          const m = /(session_[A-Za-z0-9]+)/.exec(row.agent || '');
          if (m) leads[m[1]] = { short: row.id || '', topic: topics[row.id]?.title || '' };
        }
        this.leads = leads;
        this.redraw();
      } catch { /* the leads stay named by id */ }
    },

    // The user calls the records link, read from the registry signed in: a
    // record linking one whose status is still open has a call waiting for
    // the owner, when the record is a draft or open. Signed out the registry
    // is unreadable, and no row is marked.
    async loadCalls() {
      if (!this.hasToken()) return;
      const gh = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
      const ids = [...new Set(this.rows.flatMap((r) => r.calls || []))];
      const open = new Set();
      await Promise.all(ids.map(async (id) => {
        try { if (JSON.parse((await gh.get('user-calls/' + id + '.json')).text)?.status === 'open') open.add(id); }
        catch { /* a call not in the store is not waiting */ }
      }));
      // A closed or dropped record has nothing left for a call to move.
      for (const r of this.rows) r.waiting = ['draft', 'open'].includes(r.status) ? (r.calls || []).filter((id) => open.has(id)) : [];
      this.redraw();
    },
    callBadge(r, link) {
      const n = r.waiting?.length || 0;
      if (!n) return '';
      const tip = n === 1 ? 'An open user call waits for the owner' : n + ' open user calls wait for the owner';
      const inner = `<i class="ph ph-scales" aria-hidden="true"></i>call waiting${n > 1 ? ' ' + n : ''}`;
      const cls = 'badge badge-ghost badge-sm flex-none gap-1 text-base-content';
      return link
        ? `<a class="${cls} cursor-pointer hover:text-primary" href="${esc(CALL_PAGE + this.registry() + ':user-calls/' + r.waiting[0] + '.json')}" target="_blank" rel="noopener" data-title-tip="${esc(tip)}">${inner}</a>`
        : `<span class="${cls}" data-title-tip="${esc(tip)}">${inner}</span>`;
    },

    // ── The rows ──────────────────────────────────────────────────────────
    // The standing sessions: each declared program names the session that
    // stands for it. Read beside the records, at the same revision.
    async loadStanding(gh, authed, ref) {
      try {
        const text = authed ? (await gh.get('.web-tools.json')).text
          : await (await window.fetch('https://raw.githubusercontent.com/' + HUB + '/' + ref + '/.web-tools.json')).text();
        const config = JSON.parse(text);
        const standing = {}, seat = {};
        for (const p of config?.programs || []) if (p?.session) { standing[p.session] = p.label || p.name; seat[p.session] = p.name; }
        this.standing = standing; this.seat = seat;
        // Each program's row as the Program view reads it, for its icon and
        // the colour the icon is drawn in (window.Programs, program.js).
        const P = window.Programs;
        if (P) {
          this.progs = Object.fromEntries(P.rows([{ repo: HUB, ref, config }]).map((x) => [x.name, x]));
          // The icons arrive after the rows; the list is drawn again when they do.
          this.$watch(() => Object.values(this.progs).map((x) => P.iconSrc(x) ? 1 : 0).join(''), () => this.redraw());
        }
        this.redraw();
      } catch { /* leads keep their titles */ }
    },
    // A lead's label, which names the session without quoting its prompt: a
    // standing session as its program ("Sessions standing", and "Sessions"
    // alone in a row, under a seat mark), else its topic title cut to about
    // 30 characters (the whole of it in `full`), else its short id. `row` is
    // the form a list row shows.
    leadOf(id) {
      if (!id) return null;
      const s = this.leads[id];
      const short = s?.short || id.replace(/^session_/, '').slice(0, 8);
      const href = s?.short ? SESSION_PAGE + encodeURIComponent(s.short) : 'https://claude.ai/code/' + id;
      const prog = this.standing[id];
      if (prog) return { label: prog + ' standing', row: prog, full: prog + ' standing session', icon: 'ph-armchair', href };
      const t = String(s?.topic || '').replace(/\s+/g, ' ').trim();
      const cut = t.length > 30 ? t.slice(0, 29).replace(/\s+\S*$/, '') + '…' : t;
      if (t) return { label: cut, row: cut, full: t, icon: 'ph-user-circle', href };
      return { label: short, row: short, full: 'Session ' + short, icon: 'ph-user-circle', mono: true, href };
    },
    get shown() {
      const hit = this.matcher();
      return this.rows.filter((r) => this.passes(r, 'program') && this.passes(r, 'lead') && hit(r));
    },
    // The text box's test: every word in the record's id, title or text.
    matcher() {
      const words = this.q.toLowerCase().split(/\s+/).filter(Boolean);
      return (r) => !words.length || ((t) => words.every((w) => t.includes(w)))(
        (r.id + '\n' + r.title + '\n' + (TEXT.get(r.id) || '')).toLowerCase());
    },
    // A filter's value is '' for all, NONE for the rows without the field.
    passes(r, key) { const v = this[key]; return !v || (v === NONE ? !r[key] : r[key] === v); },
    get groups() { return window.InquiryRecords?.order(this.shown) || []; },
    get ids() { return this.groups.flatMap((g) => g.programs.flatMap((p) => p.rows.map((r) => r.id))); },
    rowOf(id) { return this.rows.find((r) => r.id === id); },
    // Each filter's options count the rows the other filter leaves.
    get filters() {
      // Counted after the text box too, so a chip says what tapping it would
      // show. The chip in force stays, at 0, when the words leave it empty.
      const hit = this.matcher();
      const count = (key, other) => {
        const by = new Map();
        for (const r of this.rows) {
          if (!this.passes(r, other) || !hit(r)) continue;
          by.set(r[key] || NONE, (by.get(r[key] || NONE) || 0) + 1);
        }
        if (this[key] && !by.has(this[key])) by.set(this[key], 0);
        return by;
      };
      const programs = count('program', 'lead'), leads = count('lead', 'program');
      return [
        { key: 'program', label: 'Program', options: [...programs].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[0].localeCompare(b[0]))
          .map(([v, n]) => ({ value: v, label: v === NONE ? 'none' : (this.progs[v]?.label || v), img: v === NONE ? '' : this.iconOf(v), n })) },
        { key: 'lead', label: 'Lead', options: [...leads].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || b[1] - a[1])
          .map(([v, n]) => ({ value: v, label: v === NONE ? 'none' : this.leadOf(v).label, full: v === NONE ? '' : this.leadOf(v).full, img: this.seat[v] ? this.iconOf(this.seat[v]) : '', n })) },
      ];
    },
    iconOf(name) { const p = this.progs[name]; return p ? window.Programs?.iconSrc(p) || '' : ''; },
    setFilter(key, value) { this[key] = value; this.redraw(); },

    redraw() {
      if (this.loading && !this.rows.length) return;
      const ids = this.ids, named = window.__shell?.inquiriesItem || '';
      this.sel = ids.includes(named) ? named : ids.includes(this.sel) ? this.sel : ids[0] || '';
      this.$nextTick(() => {
        if (!this.$refs.list) return;
        this.$refs.list.innerHTML = this.listHtml();
        if (!this._swiper) this.mount();
        else this._swiper.mount();
        this.reveal();
      });
    },
    // The selected row scrolled into view once the stacked list has its
    // height, which the strip's first mark runs ahead of: an address that
    // names a record far down the list otherwise selects it out of sight.
    reveal() {
      const run = () => { if (this.$refs.list && this.sel) window.linkedSwiper?.mark(this.$refs.list, 'inq', this.sel); };
      requestAnimationFrame(() => requestAnimationFrame(run));
      setTimeout(run, 400);
    },
    // A program's mark: its SVG icon, drawn in its own colour, with its name
    // in a title-tip; a Phosphor glyph where it declares no SVG or the SVG
    // has not arrived; a faint dashed circle for a record with no program.
    // `seat` adds the standing badge, an armchair in the icon's corner.
    programMark(name, size = 'size-5', seat = false) {
      const p = this.progs[name], src = p ? window.Programs?.iconSrc(p) : '';
      const tip = name ? (p?.label || name) + (seat ? ': its standing session leads' : '') : 'No program';
      const glyph = src ? `<img src="${esc(src)}" alt="" class="block ${size}">`
        : name ? `<i class="ph ${p?.icon || 'ph-folders'} text-lg text-base-content/50"></i>`
        : `<i class="ph ph-circle-dashed text-lg text-base-content/25"></i>`;
      const badge = seat ? `<i class="ph-fill ph-armchair absolute -bottom-1 -right-1.5 rounded-full bg-base-100 text-[11px] leading-none text-base-content/70"></i>` : '';
      return `<span class="relative inline-flex ${size} flex-none items-center justify-center" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}">${glyph}${badge}</span>`;
    },
    // The status headings stay; programs are no longer headings, since each
    // row carries its program's mark and the list keeps their order.
    listHtml() {
      return this.groups.map((g) => {
        const m = markOf(g.status), rows = g.programs.flatMap((p) => p.rows);
        return `<div class="sticky top-0 z-[1] flex items-center gap-1.5 border-b border-base-300 bg-base-100 px-3 py-1 text-sm font-medium text-base-content/70">`
          + `<i class="ph ${m.icon} ${m.cls} text-base" aria-hidden="true"></i>${esc(m.label)}<span class="font-mono tabular-nums opacity-60">${rows.length}</span></div>`
          + rows.map((r) => this.rowHtml(r)).join('');
      }).join('');
    },
    // Two lines: the program's mark, the record's short name, its title in
    // the remaining width, and a call-waiting badge; then the lead, the question
    // count and the latest progress entry's date and first words. A lead that
    // is the row's own program's standing session is the badge on the mark,
    // not a word on the meta line.
    rowHtml(r) {
      const lead = this.leadOf(r.lead), own = !!r.lead && this.seat[r.lead] === r.program && !!r.program;
      const other = lead && !own && this.seat[r.lead];
      const who = !lead || own ? ''
        : other ? `<span class="flex-none">${this.programMark(this.seat[r.lead], 'size-4', true)}</span>`
        : `<span class="min-w-0 max-w-[45%] flex-none truncate${lead.mono ? ' font-mono' : ''}" data-title-tip="${esc(lead.full || lead.label)}"><i class="ph ${lead.icon}" aria-hidden="true"></i> ${esc(lead.row)}</span>`;
      // Fixed slots first, so the count and the date stand in columns down
      // the list; the progress words take the rest, and the lead ends the line.
      const meta = `<span class="w-7 flex-none tabular-nums"${r.questions !== null ? ` data-title-tip="${r.questions} questions"><i class="ph ph-question" aria-hidden="true"></i>${r.questions}` : '>'}</span>`
        + `<span class="w-11 flex-none font-mono tabular-nums text-base-content/45">${esc(r.latest?.date?.slice(5) || '')}</span>`
        + `<span class="min-w-0 flex-1 truncate">${esc(r.latest?.line || '')}</span>` + who;
      return `<div data-inq="${esc(r.id)}" tabindex="-1" data-part="item"`
        + ` class="cursor-pointer border-b border-base-200 px-3 py-1.5 hover:bg-base-200/60 aria-selected:bg-primary/10">`
        + `<div class="flex items-center gap-2.5">${this.programMark(r.program, 'size-5', own)}`
        + `<span class="min-w-0 flex-1 truncate text-base" data-title-tip="${esc(r.title)}"><span class="font-medium">${esc(r.name)}</span>`
        + `<span class="ml-2 text-base-content/60">${esc(r.title)}</span></span>${this.callBadge(r, false)}</div>`
        + `<div class="mt-0.5 flex items-center gap-2 pl-[1.875rem] text-sm text-base-content/60">${meta}</div></div>`;
    },

    // ── The cards ─────────────────────────────────────────────────────────
    mount() {
      this._swiper = window.linkedSwiper.attach({
        root: this.$refs.root, list: this.$refs.list, detail: this.$refs.card, key: 'inq',
        ids: () => this.ids, sel: () => this.sel,
        noun: 'inquiry', dragSplitter: 'inquiries-list', listMax: 'max-h-[36dvh]', slim: true,
        wide: 'grid-cols-[minmax(0,400px)_minmax(0,1fr)]',
        slidePad: 'px-3.5 pt-2 pb-3 max-sm:px-1.5 max-sm:pb-[calc(var(--fab-bottom,1.5rem)+4rem)]',
        head: ({ i, n, tight }) => this.headHtml(this.ids[i], i, n, tight),
        body: (id, el) => { this.fill(id, el); },
        release: (i, el) => { el.replaceChildren(); },
        empty: '<p class="py-12 text-center text-base text-base-content/60">No record matches.</p>',
        onPick: (id) => {
          this.sel = id;
          window.__shell?.setInquiriesItem?.(id);
          if (this._deck) this._deck.deck.go(this.ids.indexOf(id), 'instant');
        },
        deck: () => this.openDeck(),
      });
    },
    headHtml(id, i, n, tight) {
      const r = this.rowOf(id), m = markOf(r?.status);
      return `<i class="ph ${m.icon} ${m.cls} mr-2 flex-none text-lg" aria-hidden="true"></i>`
        + window.linkedSwiper.head({ title: r?.title || id }, i, n, 'inquiry', { deck: true, tight, slim: true });
    },
    fill(id, el) {
      const r = this.rowOf(id);
      el.replaceChildren();
      if (!r) return;
      const lead = this.leadOf(r.lead), m = markOf(r.status);
      const facts = [
        this.callBadge(r, true),
        r.status === 'draft' ? `<span class="badge badge-ghost badge-sm gap-1 text-base-content" data-title-tip="Status draft: the lead has not taken the record up"><i class="ph ${m.icon}"></i>${esc(m.label.toLowerCase())}</span>` : '',
        r.closed ? `<span class="${m.cls}">${esc(m.label)} ${esc(r.closed)}</span>` : '',
        r.program ? `<a class="inline-flex cursor-pointer items-center gap-1 hover:text-primary" href="?view=program&program=${encodeURIComponent(r.program)}">${this.programMark(r.program, 'size-4')} ${esc(this.progs[r.program]?.label || r.program)}</a>` : '',
        r.initiative ? `<span data-title-tip="Initiative: ${esc(r.initiative)}"><i class="ph ph-target"></i> ${esc(r.initiative)}</span>` : '',
        lead ? `<a class="min-w-0 cursor-pointer truncate hover:text-primary${lead.mono ? ' font-mono' : ''}" href="${esc(lead.href)}" target="_blank" rel="noopener" data-title-tip="${esc(lead.full || lead.label)}"><i class="ph ${lead.icon}"></i> ${esc(lead.label)}</a>` : '',
        r.opened ? `<span class="font-mono tabular-nums" data-title-tip="Opened"><i class="ph ph-calendar-blank"></i> ${esc(r.opened)}</span>` : '',
        `<a class="cursor-pointer font-mono hover:text-primary" href="${esc(window.RepoAddress?.github.blob(HUB, this.ref, r.file) || '')}" target="_blank" rel="noopener"><i class="ph ph-github-logo"></i> ${esc(r.id)}.md</a>`,
      ].filter(Boolean).join('');
      const top = document.createElement('div');
      top.className = 'mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/70 max-sm:px-[10px]';
      top.innerHTML = facts;
      const view = document.createElement('div');
      // On a phone the record runs the card's width (`flush`, the viewer's
      // 10px Markdown inset) without the viewer's frame, so the facts row and
      // the text both start 16px from the screen edge, as a Calls card's do.
      view.className = 'min-w-0 max-sm:[&>.border]:rounded-none max-sm:[&>.border]:border-0';
      view.setAttribute('x-data', "viewer({ bindStore: false, identify: false, flush: true, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
      el.append(top, view);
      window.Alpine.initTree(view);
      // A link to a sibling record opens its card here, ahead of the reader's
      // own handler, which would open the file in the renderer.
      el.addEventListener('click', (ev) => {
        const a = ev.target instanceof Element ? ev.target.closest('a[href]') : null;
        if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        const R = window.InquiryRecords;
        const raw = a.dataset.repoPath || (/^[\w.-]+\.md$/.test(a.getAttribute('href') || '') ? R.DIR + '/' + a.getAttribute('href') : '');
        const sib = R.siblingId(raw);
        if (!sib || !this.rowOf(sib)) return;
        ev.preventDefault(); ev.stopPropagation();
        if (!this.ids.includes(sib)) { this.program = ''; this.lead = ''; this.sel = sib; this.redraw(); window.__shell?.setInquiriesItem?.(sib); return; }
        this._swiper?.pick(sib, 'follow');
      }, true);
      queueMicrotask(() => {
        if (view.isConnected) view.__viewer?.show(r.file, TEXT.get(id) || '', { repo: HUB, ref: this.ref });
      });
    },
    openDeck() {
      if (!window.swipeDeck?.open || this._deck) return;
      const ids = this.ids;
      this._deck = window.swipeDeck.open({
        count: ids.length, start: Math.max(0, ids.indexOf(this.sel)),
        title: 'Inquiries', icon: 'ph-seal-question', innerClass: 'w-full',
        index: (i) => ({ title: this.rowOf(ids[i])?.title || ids[i] }),
        render: (i, el) => this.fill(ids[i], el),
        release: (i, el) => { el.replaceChildren(); },
        onSlide: (i) => { if (ids[i] !== this.sel) this._swiper?.pick(ids[i], 'deck'); },
        onClose: () => { this._deck = null; },
      });
    },
  })));
})();
