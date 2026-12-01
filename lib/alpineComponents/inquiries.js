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
// The list runs open, then closed, then dropped, and inside a status by
// program. Two filter rows narrow it, by program and by lead. A lead is named
// by its session's title from the sessions index (state/sessions.json in the
// registry, read signed in), linked to pages/session.html; a lead the index
// does not hold is named by its session id and linked to the session itself.
//
// The shell (app/index.html) hands nothing in: it holds the open record's id
// as `inquiriesItem` (`&item=`) and takes a pick through setInquiriesItem.
(() => {
  const HUB = 'mehrlander/web-tools';
  const SESSION_PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
  const esc = (s) => window.esc(String(s ?? ''));
  const useRef = () => {
    try { return window.GH?.refFor?.(HUB) || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  // Text read, by id, outside Alpine: nothing on the page reacts to it.
  const TEXT = new Map();
  const STATUS_MARK = {
    open: { icon: 'ph-circle-dashed', cls: 'text-base-content/50', label: 'Open' },
    closed: { icon: 'ph-check-circle', cls: 'text-success', label: 'Closed' },
    dropped: { icon: 'ph-x-circle', cls: 'text-base-content/40', label: 'Dropped' },
  };
  const NONE = '-';
  // Where the strip stacks under the list (linked-swiper's own default), and
  // where the list and the record start taking turns.
  const STACK_BELOW = 980;
  const markOf = (st) => STATUS_MARK[st] || { icon: 'ph-circle', cls: 'text-base-content/40', label: st || 'No status' };

  document.addEventListener('alpine:init', () => Alpine.data('inquiries', () => ({
    description: 'Inquiries view: the inquiry records in tracker/inquiries/, open first and grouped by program, each row giving its lead, opening date, question count and latest progress, beside the selected record rendered in full.',
    rows: [], loading: true, err: '', ref: 'main', sel: '',
    program: '', lead: '',
    leads: {},   // session id -> { short, title } from the sessions index
    standing: {},   // session id -> program label, from the hub's .web-tools.json programs
    // Under the strip's stacking width the list and the record take turns:
    // the list fills the pane, a tap opens the record in its place, and Back
    // returns to the list where it was scrolled.
    narrow: false, open: false,

    template: `
      <div class="flex h-full min-h-0 flex-col gap-2">
        <div class="flex flex-none items-center gap-2">
          <i class="ph ph-seal-question text-xl text-base-content/70" aria-hidden="true"></i>
          <span class="min-w-[5ch] font-mono text-sm tabular-nums text-base-content/60" x-text="shown.length + (shown.length === rows.length ? '' : '/' + rows.length)"></span>
          <span x-show="ref !== 'main'" class="badge badge-ghost badge-sm font-mono" x-text="'@' + ref"></span>
          <div class="grow"></div>
          <button class="btn btn-ghost btn-sm btn-square" @click="load(true)" :disabled="loading" data-title-tip="Read the records again" aria-label="Read the records again">
            <i class="ph ph-arrows-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          <a class="btn btn-ghost btn-sm gap-1.5" :href="treeUrl()" target="_blank" rel="noopener" data-title-tip="tracker/inquiries on GitHub" aria-label="tracker/inquiries on GitHub">
            <i class="ph ph-github-logo text-lg"></i><span class="hidden sm:inline">GitHub</span></a>
        </div>
        <button x-show="narrow && open" @click="closeRecord()" class="btn btn-ghost btn-sm flex-none gap-1.5 self-start" aria-label="Back to the list">
          <i class="ph ph-caret-left text-lg"></i>Inquiries</button>
        <template x-for="f in (narrow && open ? [] : filters)" :key="f.key">
          <div class="flex flex-none items-center gap-2 overflow-x-auto whitespace-nowrap" data-slot="frame:filters">
            <span class="w-16 flex-none text-sm text-base-content/60" x-text="f.label"></span>
            <button class="badge cursor-pointer gap-1 hover:opacity-75" :class="!$data[f.key] ? 'badge-primary' : 'badge-ghost'" @click="setFilter(f.key, '')">All</button>
            <template x-for="o in f.options" :key="o.value">
              <button class="badge cursor-pointer gap-1 hover:opacity-75" :class="$data[f.key] === o.value ? 'badge-primary' : 'badge-ghost'"
                      :data-title-tip="o.full || null" @click="setFilter(f.key, o.value)"><span x-text="o.label"></span><span class="font-mono text-xs tabular-nums opacity-60" x-text="o.n"></span></button>
            </template>
          </div>
        </template>
        <p x-show="err" class="flex-none text-base text-error font-mono" x-text="err"></p>
        <div x-show="loading && !rows.length" class="flex flex-none items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Reading the records</div>
        <div x-show="rows.length" class="flex min-h-0 flex-1 flex-col">
          <div x-ref="root" :class="narrow && '!grid-rows-[minmax(0,1fr)] [&>[data-ls=drag-splitter]]:!hidden'">
            <div x-ref="list" role="listbox" aria-label="Inquiry records" data-part="list"
                 :class="narrow && (open ? '!hidden' : '!max-h-none')"></div>
            <div x-ref="card" :class="narrow && !open && '!hidden'"></div>
          </div>
        </div>
      </div>`,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.start();
      const fit = () => { this.narrow = (this.$el.clientWidth || 0) < STACK_BELOW; };
      fit();
      this._fit = window.ResizeObserver ? new ResizeObserver(fit) : null;
      this._fit?.observe(this.$el);
      // An address may land before or after the rows: held either way, and
      // shown once the strip exists.
      this.$watch(() => window.__shell?.inquiriesItem, (id) => {
        if (!id || id === this.sel || (this.rows.length && !this.ids.includes(id))) return;
        this.sel = id;
        this._swiper?.show(id);
        if (this.narrow) this.openRecord();
      });
    },
    destroy() { this._swiper?.destroy(); this._deck?.close?.(); this._fit?.disconnect(); },

    // Opening the record keeps the list's scroll, which a hidden list loses.
    openRecord() {
      if (this.open) return;
      this._listTop = this.$refs.list?.scrollTop || 0;
      this.open = true;
      this.$nextTick(() => this._swiper?.mount());
    },
    closeRecord() {
      this.open = false;
      window.__shell?.setInquiriesItem?.('');
      this.$nextTick(() => { if (this.$refs.list) this.$refs.list.scrollTop = this._listTop || 0; });
    },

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
        if (this.narrow && this.ids.includes(window.__shell?.inquiriesItem)) this.open = true;
        this.loadStanding(gh, authed, ref);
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
        const r = await new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }).get('state/sessions.json');
        const leads = {};
        for (const row of JSON.parse(r.text)?.rows || []) {
          const m = /(session_[A-Za-z0-9]+)/.exec(row.agent || '');
          if (m) leads[m[1]] = { short: row.id || '', title: row.title || row.ask || '' };
        }
        this.leads = leads;
        this.redraw();
      } catch { /* the leads stay named by id */ }
    },

    // ── The rows ──────────────────────────────────────────────────────────
    // The standing sessions: each declared program names the session that
    // stands for it. Read beside the records, at the same revision.
    async loadStanding(gh, authed, ref) {
      try {
        const text = authed ? (await gh.get('.web-tools.json')).text
          : await (await window.fetch('https://raw.githubusercontent.com/' + HUB + '/' + ref + '/.web-tools.json')).text();
        const standing = {};
        for (const p of JSON.parse(text)?.programs || []) if (p?.session) standing[p.session] = p.label || p.name;
        this.standing = standing;
        this.redraw();
      } catch { /* leads keep their titles */ }
    },
    // A lead's label, kept short: a standing session as its program's name and
    // "standing", else the session's title cut to about 40 characters (the
    // whole of it in `full`), else the start of its id.
    leadOf(id) {
      if (!id) return null;
      const s = this.leads[id];
      const href = s?.short ? SESSION_PAGE + encodeURIComponent(s.short) : 'https://claude.ai/code/' + id;
      if (this.standing[id]) return { label: this.standing[id] + ' standing', full: s?.title || '', href };
      const t = String(s?.title || '').replace(/\s+/g, ' ').trim();
      if (t) return { label: t.length > 40 ? t.slice(0, 39).replace(/\s+\S*$/, '') + '…' : t, full: t.length > 40 ? t : '', href };
      return { label: s?.short || id.replace(/^session_/, '').slice(0, 12) + '…', full: '', href };
    },
    get shown() {
      return this.rows.filter((r) => this.passes(r, 'program') && this.passes(r, 'lead'));
    },
    // A filter's value is '' for all, NONE for the rows without the field.
    passes(r, key) { const v = this[key]; return !v || (v === NONE ? !r[key] : r[key] === v); },
    get groups() { return window.InquiryRecords?.order(this.shown) || []; },
    get ids() { return this.groups.flatMap((g) => g.programs.flatMap((p) => p.rows.map((r) => r.id))); },
    rowOf(id) { return this.rows.find((r) => r.id === id); },
    // Each filter's options count the rows the other filter leaves.
    get filters() {
      const count = (key, other) => {
        const by = new Map();
        for (const r of this.rows) {
          if (!this.passes(r, other)) continue;
          by.set(r[key] || NONE, (by.get(r[key] || NONE) || 0) + 1);
        }
        return by;
      };
      const programs = count('program', 'lead'), leads = count('lead', 'program');
      return [
        { key: 'program', label: 'Program', options: [...programs].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[0].localeCompare(b[0]))
          .map(([v, n]) => ({ value: v, label: v === NONE ? 'none' : v, n })) },
        { key: 'lead', label: 'Lead', options: [...leads].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || b[1] - a[1])
          .map(([v, n]) => ({ value: v, label: v === NONE ? 'none' : this.leadOf(v).label, full: v === NONE ? '' : this.leadOf(v).full, n })) },
      ];
    },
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
      });
    },
    listHtml() {
      const head = (cls, html) => `<div class="${cls}">${html}</div>`;
      return this.groups.map((g) => {
        const m = markOf(g.status), n = g.programs.reduce((t, p) => t + p.rows.length, 0);
        return head('sticky top-0 z-[1] flex items-center gap-1.5 border-b border-base-300 bg-base-100 px-3 py-1.5 text-sm font-medium text-base-content/70',
          `<i class="ph ${m.icon} ${m.cls} text-base" aria-hidden="true"></i>${esc(m.label)}<span class="font-mono tabular-nums opacity-60">${n}</span>`)
          + g.programs.map((p) => head('flex items-center gap-1.5 px-3 pt-2 pb-0.5 text-sm text-base-content/55',
            `<i class="ph ph-folders text-base" aria-hidden="true"></i>${esc(p.program || 'No program')}`)
            + p.rows.map((r) => this.rowHtml(r)).join('')).join('');
      }).join('');
    },
    rowHtml(r) {
      const m = markOf(r.status), lead = this.leadOf(r.lead);
      const meta = [
        lead ? `<span class="min-w-0 truncate"${` data-title-tip="${esc(lead.full || lead.label)}"`}><i class="ph ph-user-circle" aria-hidden="true"></i> ${esc(lead.label)}</span>` : '',
        r.opened ? `<span class="flex-none font-mono tabular-nums">${esc(r.opened.slice(5))}</span>` : '',
        r.questions !== null ? `<span class="flex-none tabular-nums"><i class="ph ph-question" aria-hidden="true"></i>${r.questions}</span>` : '',
        r.initiative ? `<span class="min-w-0 shrink-[4] truncate" data-title-tip="Initiative: ${esc(r.initiative)}"><i class="ph ph-target" aria-hidden="true"></i> ${esc(r.initiative)}</span>` : '',
      ].filter(Boolean).join('');
      const latest = r.latest ? `<div class="mt-0.5 line-clamp-2 text-base text-base-content/70">`
        + (r.latest.date ? `<span class="font-mono text-sm tabular-nums text-base-content/50">${esc(r.latest.date.slice(5))}</span> ` : '')
        + `${esc(r.latest.line)}</div>` : '';
      return `<div data-inq="${esc(r.id)}" tabindex="-1" data-part="item"`
        + ` class="cursor-pointer border-b border-base-200 px-3 py-2 hover:bg-base-200/60 aria-selected:bg-primary/10">`
        + `<div class="flex items-start gap-2"><i class="ph ${m.icon} ${m.cls} mt-1 flex-none text-base" aria-hidden="true"></i>`
        + `<div class="min-w-0 flex-1"><div class="text-base leading-snug">${esc(r.title)}</div>`
        + `<div class="mt-0.5 flex items-center gap-3 text-sm text-base-content/60">${meta}</div>${latest}</div></div></div>`;
    },

    // ── The cards ─────────────────────────────────────────────────────────
    mount() {
      this._swiper = window.linkedSwiper.attach({
        root: this.$refs.root, list: this.$refs.list, detail: this.$refs.card, key: 'inq',
        ids: () => this.ids, sel: () => this.sel,
        noun: 'inquiry', dragSplitter: 'inquiries-list', listMax: 'max-h-[34dvh]', slim: true, stackBelow: STACK_BELOW,
        wide: 'grid-cols-[minmax(0,400px)_minmax(0,1fr)]',
        slidePad: 'px-3.5 pt-2 pb-3 max-sm:pb-[calc(var(--fab-bottom,1.5rem)+4rem)]',
        head: ({ i, n, tight }) => this.headHtml(this.ids[i], i, n, tight),
        body: (id, el) => { this.fill(id, el); },
        release: (i, el) => { el.replaceChildren(); },
        empty: '<p class="py-12 text-center text-base text-base-content/60">No record matches.</p>',
        onPick: (id, via) => {
          this.sel = id;
          if (this.narrow && via === 'list') this.openRecord();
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
        r.closed ? `<span class="${m.cls}">${esc(m.label)} ${esc(r.closed)}</span>` : '',
        r.program ? `<a class="link link-hover" href="?view=program&program=${encodeURIComponent(r.program)}">${esc(r.program)}</a>` : '',
        r.initiative ? `<span data-title-tip="Initiative"><i class="ph ph-target"></i> ${esc(r.initiative)}</span>` : '',
        lead ? `<a class="link link-hover min-w-0 truncate" href="${esc(lead.href)}" target="_blank" rel="noopener"${` data-title-tip="${esc(lead.full || lead.label)}"`}>${esc(lead.label)}</a>` : '',
        r.opened ? `<span class="font-mono tabular-nums">${esc(r.opened)}</span>` : '',
        `<a class="link link-hover font-mono" href="${esc(window.RepoAddress?.github.blob(HUB, this.ref, r.file) || '')}" target="_blank" rel="noopener"><i class="ph ph-github-logo"></i> ${esc(r.id)}.md</a>`,
      ].filter(Boolean).join('');
      const top = document.createElement('div');
      top.className = 'mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/70';
      top.innerHTML = facts;
      const view = document.createElement('div');
      view.className = 'min-w-0';
      view.setAttribute('x-data', "viewer({ bindStore: false, identify: false, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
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
