// session-repos.js — the Sessions pane's Repos tab: the repos the recorded
// sessions worked in, as a list over (or beside) a strip of one card per repo
// (html-style rule 11, through kits/linked-swiper.js), and the swipe deck
// over the same cards.
//
// A row is a repo, led by its mark, with the sessions that worked in it as a
// count and a bar on one scale. The first row is every repo at once. While a
// repo is picked, every other row also says how many of its sessions that
// repo shared: a darker run at the start of its bar and the count before its
// total, so web-tools reads 51/75 beside home, and a row that shared none
// fades. A last row, which opens no card, counts the sessions that name no
// repo. The list is the card's table of exact figures, and pointing at a
// repo in the list or in the drawing lights it in the other.
//
// A card is one drawing of the repo's company, an orbit: the repo's mark at
// the center and every repo it shared a session with around it. A companion
// sits nearer the center the larger the share of this repo's sessions it was
// in, against rings at 25, 50 and 75 percent; its mark and its spoke grow
// with the sessions the two shared; and past the mark stands the count of
// them over the companion's own, as the list writes it (1/1 for a repo whose
// whole life runs through this one). The nearest also says its percent, which
// reads the rings' scale. Companions run
// clockwise from twelve, nearest first, each given a slice of the turn in
// proportion to its size over its distance, so the field turns outward in a
// spiral and no two marks meet. A tap on a companion moves the list to that
// repo. On the All repos card the center is every session and each repo sits
// by the share of all sessions it was in, with its count alone.
//
// Beside the drawing (under it when the card is narrow), the repo's sessions
// by day: a bar per day across the span of every session, this repo's
// sessions over the faint bar of all sessions that day, so a run of work
// reads against what else was going on. A bar opens its day's sessions.
// The design and the seven concepts it was chosen from:
// docs/prototypes/session-repos-ideas.json.
//
// A switch over the list sets what a session counts for. Run in: the repos
// whose checkout was its working directory, which is narrower than every repo
// it touched. Attached: the repos it was given, which Claude's records name
// (`attached`); a record that names none counts by Run in. An owner-qualified
// name and a bare one (mehrlander/home, home) are one repo here, and a name
// that is no repo of the estate, a checkout folder such as wt-docs, is left
// out, or counted under No repo recorded where a session names nothing else.
//
// Mounted by lib/alpineComponents/estate.js as x-data="sessionRepos(cfg)":
//   cfg.rows()          the session rows (RepoSessionsCache summaries)
//   cfg.state()         'reading', 'read', or 'failed', which the view above says
//   cfg.key()           changes when the rows or the repo marks do
//   cfg.known()         the estate's repos by full name; [] while unread
//   cfg.capped()        the days of the stored sessions the rows leave out
//   cfg.mark(repo, o)   a repo's mark, as estate's repoMarkHtml draws it
//   cfg.item()          the repo the shell's address names, '' for All repos
//   cfg.setItem(id, { push })  the reader picked one; the shell stamps it,
//                       adding a history entry only when push is set
//   cfg.openSessions(ids)  lists those sessions on the Sessions tab
//
// A pick by the list, a swipe or a step browses and updates the address in
// place; a companion tapped in the orbit follows a link and adds an entry,
// so Back returns to the repo it was tapped from. Back and Forward open the
// repo the address names.
//
// window.SessionRepos = { model, orbit, span, ALL } for the suite.
(() => {
  const esc = s => window.esc(s);
  const ALL = '*';
  const bare = n => String(n || '').replace(/^[^/]+\//, '');

  // The rows, folded per repo: its sessions, the branches they worked on off
  // the default branch, the sessions it had alone, its sessions per day and
  // the days they span, and the sessions it shared with each other repo.
  const branchOf = (x) => x.branch && !/^(main|master|HEAD)$/.test(x.branch) ? x.branch : '';
  // The repos a session counts for, bare. `o.attached` is the switch's second
  // stop and `o.known` the estate's repos.
  function namesOf(r, { attached = false, known = null } = {}) {
    const from = attached && r.attached?.length ? r.attached : (r.repos || []).map(x => x.name);
    return new Set(from.filter(n => n && (!known || /\//.test(n) || known.has(n))).map(bare));
  }
  function model(rows, o = {}) {
    const by = new Map();
    let total = 0;
    // Sessions naming no repo, by the assistant that ran them.
    const none = {}, noneIds = {};
    const days = [];
    for (const r of rows || []) {
      const names = namesOf(r, o), seen = new Set();
      // As session-brief.js sessionBranches leaves them out: a default branch,
      // or a checkout on none.
      for (const x of r.repos || []) if (branchOf(x)) seen.add(bare(x.name) + '\n' + x.branch);
      if (!names.size) { const who = r.assistant || 'claude'; none[who] = (none[who] || 0) + 1; (noneIds[who] ||= []).push(r.id); continue; }
      total++;
      if (r.day) days.push(r.day);
      const list = [...names];
      for (const n of list) {
        let e = by.get(n);
        if (!e) by.set(n, e = { name: n, sessions: 0, branches: new Set(), alone: 0, with: new Map(), first: '', last: '', days: {} });
        e.sessions++;
        if (r.day) e.days[r.day] = (e.days[r.day] || 0) + 1;
        // One branch worked in two sessions is one branch.
        for (const k of seen) if (k.startsWith(n + '\n')) e.branches.add(k);
        if (list.length === 1) e.alone++;
        if (r.day && (!e.first || r.day < e.first)) e.first = r.day;
        if (r.day && r.day > e.last) e.last = r.day;
        for (const m of list) if (m !== n) e.with.set(m, (e.with.get(m) || 0) + 1);
      }
    }
    days.sort();
    const perDay = {};
    for (const d of days) perDay[d] = (perDay[d] || 0) + 1;
    const repos = [...by.values()].map(e => ({
      ...e, branches: e.branches.size, with: [...e.with].map(([name, n]) => ({ name, n, own: by.get(name).sessions }))
        .sort((x, y) => (y.n - x.n) || x.name.localeCompare(y.name)),
    })).sort((a, b) => (b.sessions - a.sessions) || a.name.localeCompare(b.name));
    const all = { name: ALL, sessions: total, branches: repos.reduce((n, e) => n + e.branches, 0), alone: 0, first: days[0] || '', last: days[days.length - 1] || '',
                  days: perDay, with: repos.map(e => ({ name: e.name, n: e.sessions, own: 0 })) };
    return { all, repos, none, noneIds };
  }

  // Where each companion sits, in units of a 200-wide drawing centered on
  // the hub: distance from the share of the hub's sessions, size from the
  // sessions shared, and a slice of the full turn in proportion to size over
  // distance, so near and large marks get the room they need. The first,
  // the nearest, sits at twelve o'clock and the rest follow clockwise.
  const R0 = 22, R1 = 86;
  function orbit(e) {
    const top = Math.max(1, ...e.with.map(w => w.n));
    const pts = e.with.map(w => {
      const share = e.sessions ? w.n / e.sessions : 0;
      const r = R0 + (1 - share) * (R1 - R0), size = 4.5 + 8.5 * Math.sqrt(w.n / top);
      return { ...w, share, r, size, arc: (size + 4) / r };
    });
    const k = (Math.PI * 2) / (pts.reduce((s, p) => s + p.arc, 0) || 1);
    let a = -Math.PI / 2 - (pts.length ? (pts[0].arc * k) / 2 : 0);
    for (const p of pts) {
      const mid = a + (p.arc * k) / 2;
      a += p.arc * k;
      p.x = Math.cos(mid) * p.r; p.y = Math.sin(mid) * p.r;
    }
    return pts;
  }

  // Every day from the first to the last, inclusive, as YYYY-MM-DD.
  function span(first, last) {
    const out = [];
    if (!first || !last) return out;
    for (let t = Date.parse(first + 'T00:00:00Z'), end = Date.parse(last + 'T00:00:00Z'); t <= end; t += 864e5)
      out.push(new Date(t).toISOString().slice(0, 10));
    return out;
  }

  window.SessionRepos = { model, namesOf, orbit, span, ALL };

  // The selection outlives the component, which is torn down when another
  // tab is picked: coming back to Repos lands on the repo left.
  let kept = '', keptBy = false;
  const f1 = n => n.toFixed(1);
  const pct = x => Math.round(x * 100) + '%';

  document.addEventListener('alpine:init', () => Alpine.data('sessionRepos', (cfg) => ({
    description: 'Repos: the repos the recorded sessions worked in, a list beside a card per repo that draws its company as an orbit (nearer the more of its sessions a repo shared, larger the more sessions, numbered with the sessions shared of its own) and its sessions by day; the list gives each repo\'s sessions shared with the one picked.',
    cfg,
    loading: true, sel: '', rowCount: 0, m: { all: { with: [] }, repos: [], none: {} }, attached: keptBy,
    // Named here, or Alpine puts them on the shell, where they outlive the tab.
    _swiper: null, _deck: null, _lit: '',

    template: `
      <div x-show="loading || (!rowCount && cfg.state() === 'reading')" class="flex items-center gap-2 py-3 text-base text-base-content/70">
        <span class="loading loading-spinner loading-sm"></span> Drawing repos
      </div>
      <p data-shown="empty" x-show="!loading && !m.repos.length && (rowCount || cfg.state() === 'read')" class="text-base text-base-content/60">No session in this store names a repo.</p>
      <div x-show="!loading && m.repos.length" class="flex min-h-0 flex-1 flex-col">
        <!-- What a session counts for, on the list and every card -->
        <div class="mb-2 flex w-fit items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="group" aria-label="Count a session for" data-at="session-repos-by">
          <template x-for="b in [[false, 'Run in', 'The repos whose checkout was the session\\'s working directory'], [true, 'Attached', 'Every repo the session was given; Codex and Gemini records name only the one run in']]" :key="b[1]">
            <button type="button" @click="setAttached(b[0])" :aria-pressed="attached === b[0]" :data-title-tip="b[2]"
                    class="cursor-pointer rounded-md px-2.5 py-1 text-sm font-medium transition-colors"
                    :class="attached === b[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'" x-text="b[1]"></button>
          </template>
        </div>
        <!-- The switch is over the strip's cards, so only the full-screen ones say it -->
        <div x-ref="root" class="[&_[data-sr-how]]:hidden">
          <div x-ref="list" role="listbox" aria-label="Repos the sessions worked in" data-part="list"></div>
          <div x-ref="card"></div>
        </div>
      </div>`,

    init() {
      window.mountTemplate(this);
      this.start();
      this.$watch(() => this.cfg.key(), () => this.rebuild());
      this.$watch(() => this.cfg.item?.(), (id) => {
        const want = id || ALL;
        if (!this._swiper || want === this.sel || !this.ids.includes(want)) return;
        this.sel = kept = want;
        this._swiper.show(want);
        this.paintList();
      });
    },
    destroy() {
      this._swiper?.destroy();
      this._deck?.close?.();
    },

    async start() {
      try {
        for (const kit of ['title-tip', 'swipe-deck', 'drag-splitter', 'linked-swiper']) await gh.load('kits/' + kit + '.js');
      } catch (e) {
        window.__note?.(e, { where: 'the Repos tab', why: 'The repos are not drawn' });
      }
      this.loading = false;
      if (!window.linkedSwiper) return;
      this.rebuild();
    },
    get ids() { return [ALL, ...this.m.repos.map(e => e.name)]; },
    entry(id) { return id === ALL ? this.m.all : this.m.repos.find(e => e.name === id); },
    // Fold the rows and draw, on the first pass and whenever the rows change
    // (a crawl landed) or a repo's mark file arrives. A tab opened by its
    // address mounts before the sessions have loaded, so an empty fold waits
    // for the rows rather than saying no session names a repo, and the
    // first fold that holds repos is the one that mounts.
    rebuild() {
      if (this.loading) return;
      const rows = this.cfg.rows() || [];
      this.rowCount = rows.length;
      this.m = model(rows, this.how());
      const named = this.cfg.item?.() || '';
      if (named && this.ids.includes(named) && !this._swiper) this.sel = named;
      if (!this.ids.includes(this.sel)) this.sel = this.ids.includes(kept) ? kept : ALL;
      if (!this.m.repos.length) return;
      // The tab may have been left by then, with nothing to draw in.
      if (!this._swiper) { this.$nextTick(() => { if (!this._swiper && this.$root.isConnected) this.mount(); }); return; }
      this.$refs.list.innerHTML = this.listHtml();
      this._swiper.mount();
      this.paintList();
    },

    how() {
      const known = this.cfg.known?.() || [];
      return { attached: this.attached, known: known.length ? new Set(known.map(bare)) : null };
    },
    setAttached(on) {
      if (on === this.attached) return;
      this.attached = keptBy = on;
      this.rebuild();
    },

    mount() {
      if (!this.$refs.list) return;   // the tab was left before this tick
      this.$refs.list.innerHTML = this.listHtml();
      this._swiper = linkedSwiper.attach({
        root: this.$refs.root, list: this.$refs.list, detail: this.$refs.card, key: 'repo',
        ids: () => this.ids, sel: () => this.sel,
        noun: 'repo', dragSplitter: 'session-repos-list', listMax: 'max-h-[26dvh]', slim: true, stackBelow: 720,
        slidePad: 'px-3.5 pt-2 pb-3',
        head: ({ i, n, tight }) => this.headHtml(this.ids[i], i, n, tight),
        body: (id, el) => { this.fill(id, el); },
        empty: '',
        onPick: (id, via) => {
          this.sel = kept = id;
          this.cfg.setItem?.(id, { push: via === 'follow' });
          this.paintList();
          if (this._deck && via !== 'deck') this._deck.deck.go(this.ids.indexOf(id), 'instant');
        },
        deck: () => this.openDeck(),
      });
      this.paintList();
      this.$refs.list.addEventListener('click', (ev) => {
        const who = ev.target instanceof Element && ev.target.closest('[data-sr-who]')?.dataset.srWho;
        if (who) this.cfg.openSessions?.(this.m.noneIds[who]);
      });
      // html-style rule 16: a repo pointed at in the list or the drawing is
      // lit in the other.
      const root = this.$refs.root;
      root.addEventListener('pointerover', (ev) => {
        const t = ev.target instanceof Element ? ev.target.closest('[data-repo], [data-repo-go]') : null;
        this.light(t ? (t.dataset.repo || t.dataset.repoGo) : '');
      });
      root.addEventListener('pointerleave', () => this.light(''));
    },
    light(name) {
      if (name === this._lit) return;
      this._lit = name;
      for (const el of this.$refs.root.querySelectorAll('[data-repo], [data-repo-go]')) {
        el.toggleAttribute('data-hot', !!name && (el.dataset.repo || el.dataset.repoGo) === name);
      }
    },

    // ── The list ────────────────────────────────────────────────────────
    listHtml() {
      const top = Math.max(1, this.m.all.sessions);
      const w = (n) => Math.max(4, Math.round(n / top * 100)) + '%';
      const row = (id, lead, name, n) =>
        `<div data-repo="${esc(id)}" tabindex="-1" data-part="item"`
        + ` class="flex min-h-10 cursor-pointer items-center gap-2.5 border-b border-base-200 px-3 transition-opacity hover:bg-base-200/60 data-hot:bg-base-200/80 aria-selected:bg-primary/10 data-none:opacity-40">`
        + `<span class="inline-flex w-6 flex-none justify-center">${lead}</span>`
        + `<span class="min-w-0 flex-1 truncate text-base">${esc(name)}</span>`
        + `<span class="relative h-1.5 w-14 flex-none overflow-hidden rounded-full bg-base-200" aria-hidden="true">`
        + `<span class="absolute inset-y-0 left-0 rounded-full bg-primary/50" data-sr-bar style="width:${w(n)}"></span>`
        + `<span class="absolute inset-y-0 left-0 w-0 rounded-full bg-primary" data-sr-shared></span></span>`
        + `<span class="w-16 flex-none text-right font-mono text-sm tabular-nums text-base-content/60" data-sr-n>${n}</span></div>`;
      return row(ALL, this.allMark('text-xl'), 'All repos', this.m.all.sessions)
        + this.m.repos.map(e => row(e.name, this.mark(e.name, 'text-xl'), e.name, e.sessions)).join('')
        + this.noneHtml(w);
    },
    // The sessions that name no repo, by assistant, so the rows account for
    // every session the chips count. No card stands behind it, so it is not a
    // row the strip can pick.
    noneHtml(w) {
      const by = Object.entries(this.m.none).sort((a, b) => b[1] - a[1]), n = by.reduce((s, [, k]) => s + k, 0);
      if (!n) return '';
      const label = (k) => k[0].toUpperCase() + k.slice(1);
      return `<div data-sr-none class="flex min-h-10 items-center gap-2.5 border-b border-base-200 px-3 text-base-content/60">`
        + `<span class="inline-flex w-6 flex-none justify-center"><i class="ph ph-minus-circle text-xl" aria-hidden="true"></i></span>`
        + `<span class="min-w-0 flex-1"><span class="block truncate text-base">No repo recorded</span>`
        + `<span class="flex flex-wrap items-center gap-x-3 text-sm">${by.map(([k, c]) => `<button type="button" data-sr-who="${esc(k)}" class="inline-flex cursor-pointer items-center gap-1 tabular-nums hover:text-primary"`
          + ` aria-label="List the ${c} ${esc(label(k))} sessions with no repo recorded" data-title-tip="${esc(label(k))}: list them">${window.assistantMark?.svg?.(k, { cls: 'size-3.5 shrink-0' }) || esc(label(k))}<span>${c}</span></button>`).join('')}</span></span>`
        + `<span class="relative h-1.5 w-14 flex-none overflow-hidden rounded-full bg-base-200" aria-hidden="true">`
        + `<span class="absolute inset-y-0 left-0 rounded-full bg-base-content/30" style="width:${w(n)}"></span></span>`
        + `<span class="w-16 flex-none text-right font-mono text-sm tabular-nums">${n}</span></div>`;
    },
    // Each row's share with the repo picked: the darker run of its bar and
    // the count before its total. The All row's share is the picked repo's
    // own sessions; the picked row, and every row while All is picked, shows
    // its total alone.
    paintList() {
      const list = this.$refs.list, sel = this.sel, e = this.entry(sel);
      if (!list || !e) return;
      const top = Math.max(1, this.m.all.sessions);
      const shared = new Map((sel === ALL ? [] : e.with).map(w => [w.name, w.n]));
      for (const row of list.querySelectorAll('[data-repo]')) {
        const id = row.dataset.repo, own = id === ALL ? this.m.all.sessions : this.entry(id)?.sessions || 0;
        const n = sel === ALL || id === sel ? null : id === ALL ? e.sessions : shared.get(id) || 0;
        const bar = row.querySelector('[data-sr-bar]'), part = row.querySelector('[data-sr-shared]'), out = row.querySelector('[data-sr-n]');
        bar.classList.toggle('bg-primary/50', n === null);
        bar.classList.toggle('bg-primary/20', n !== null);
        part.style.width = n ? Math.max(4, Math.round(n / top * 100)) + '%' : '0';
        out.innerHTML = n === null ? String(own)
          : `<span class="${n ? 'text-base-content' : ''}">${n}</span><span class="text-base-content/40">/${own}</span>`;
        row.toggleAttribute('data-none', n === 0);
      }
    },
    mark(repo, size, style = '') {
      const html = this.cfg.mark(repo, { cls: size, pending: 'glyph' });
      return style ? `<span class="inline-flex leading-none" style="${style}">${html}</span>` : html;
    },
    allMark(size) { return `<i class="ph ph-asterisk ${size} text-base-content/70" aria-hidden="true"></i>`; },

    headHtml(id, i, n, tight) {
      return `<span class="mr-2 inline-flex flex-none">${id === ALL ? this.allMark('text-lg') : this.mark(id, 'text-lg')}</span>`
        + linkedSwiper.head({ title: id === ALL ? 'All repos' : id }, i, n, 'repo', { deck: true, tight, slim: true });
    },

    // ── A card ──────────────────────────────────────────────────────────
    // Drawn as markup, for the strip and the deck alike; its taps are heard
    // on the element it fills, so both answer the same way.
    fill(id, el) {
      const e = this.entry(id);
      el.dataset.srCard = id;
      if (!e) { el.innerHTML = ''; return; }
      // Month and day, as a list row dates a session, with the year only
      // where the span crosses one.
      const md = (d) => e.first.slice(0, 4) === e.last.slice(0, 4) ? d.slice(5) : d;
      const span = id !== ALL && e.first && e.last ? (e.first === e.last ? md(e.first) : md(e.first) + ' → ' + md(e.last)) : '';
      const facts = [window.plural(e.sessions, 'session', 'sessions') + (id === ALL ? '' : `<span data-sr-how>${this.attached ? ' attached' : ' run here'}</span>`), e.branches ? window.plural(e.branches, 'branch', 'branches') + ' checked out' : '',
                     id !== ALL && e.alone ? e.alone + ' alone' : '', span].filter(Boolean)
        .map(t => `<span class="whitespace-nowrap">${t}</span>`).join('<span class="text-base-content/30">·</span>');
      el.innerHTML = `<div class="@container">`
        + `<p class="mb-2 flex flex-wrap items-center gap-x-2 text-base text-base-content/70">${facts}</p>`
        + `<div class="grid gap-x-8 gap-y-4 @2xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] @2xl:items-start">`
        + this.orbitHtml(id, e) + this.whenHtml(id, e) + `</div></div>`;
      el.onclick = (ev) => this.tap(ev);
    },

    // The drawing: an SVG for the rings, spokes and share rings, under the
    // marks, which are HTML so every repo is drawn by its own mark. Both
    // scale with the box: SVG units by its viewBox, the marks by container
    // units, 200 units to the box's width.
    orbitHtml(id, e) {
      const pts = orbit(e), hub = id === ALL;
      const top = Math.max(1, ...pts.map(p => p.n));
      const RINGS = [0.75, 0.5, 0.25].map(s => [s, R0 + (1 - s) * (R1 - R0)]);
      const rings = RINGS.map(([, r]) => `<circle r="${f1(r)}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="2 2.5"/>`).join('')
        + `<circle r="${R1}" fill="none" stroke="currentColor" stroke-opacity=".08"/>`;
      const at = (x, y) => `left:${f1(50 + x / 2)}%;top:${f1(50 + y / 2)}%`;
      const word = (x, y, t, cls, data = '') => `<span ${data} class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-xs leading-none tabular-nums ${cls}" style="${at(x, y)}">${t}</span>`;
      const near = pts.reduce((x, p) => !x || p.share > x.share ? p : x, null);
      // The rings' percentages run out along the widest gap between two marks,
      // so no spoke or mark covers one, and clear of the nearest mark, whose
      // own label is the widest.
      const turn = pts.map(p => ({ t: Math.atan2(p.y, p.x), p })).sort((x, y) => x.t - y.t);
      const gaps = turn.map((a, i) => ({ a: a.p, b: (turn[i + 1] || turn[0]).p, from: a.t,
        w: (turn[i + 1] ? turn[i + 1].t : turn[0].t + Math.PI * 2) - a.t })).sort((x, y) => y.w - x.w);
      const clear = gaps.find(g => g.a !== near && g.b !== near) || gaps[0], gap = clear ? [clear.w, clear.from] : [0, Math.PI];
      const lane = gap[1] + gap[0] / 2;
      const ringLabels = pts.length ? RINGS.map(([s, r]) => word(Math.cos(lane) * r, Math.sin(lane) * r, pct(s), 'bg-base-100 px-0.5 text-base-content/50', 'data-sr-ring')).join('') : '';
      const spokes = pts.map(p => `<line x1="0" y1="0" x2="${f1(p.x)}" y2="${f1(p.y)}" stroke="var(--color-primary)"`
        + ` stroke-opacity=".35" stroke-width="${f1(0.5 + 3.5 * p.n / top)}"/>`).join('');
      const bg = pts.map(p => `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(p.size + 1)}" fill="var(--color-base-100)"/>`).join('');
      // Each count sits past its mark, away from the hub: the sessions shared,
      // of the companion's own as the list writes it. The nearest adds its
      // percent, which reads the rings' scale.
      const counts = pts.filter(p => p.n > 1 || p === near).map(p => {
        const r = p.r + p.size + 6;
        return word(Math.cos(Math.atan2(p.y, p.x)) * r, Math.sin(Math.atan2(p.y, p.x)) * r,
          p.n + (hub ? '' : '/' + p.own) + (p === near ? ' · ' + pct(p.share) : ''), 'text-base-content/70', 'data-sr-count');
      }).join('');
      const marks = pts.map(p => {
        const tip = hub ? `${p.n} of ${e.sessions} sessions` : `${p.n} of ${e.sessions} sessions here · ${p.n} of its ${p.own}`;
        return `<button type="button" data-repo-go="${esc(p.name)}" data-title-tip="${esc(tip)}" data-title-tip-lead="${esc(p.name)}"`
          + ` aria-label="${esc(p.name + ', ' + tip)}" class="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full data-hot:outline-2 data-hot:outline-offset-4 data-hot:outline-[var(--color-primary)]"`
          + ` style="${at(p.x, p.y)};width:${f1(p.size)}cqw;height:${f1(p.size)}cqw">`
          + this.mark(p.name, 'text-[1em]', `font-size:${f1(p.size * 0.62)}cqw`) + `</button>`;
      }).join('');
      const center = hub ? this.allMark('text-[1em]') : this.mark(id, 'text-[1em]');
      return `<div class="relative mx-auto aspect-square w-full max-w-[30rem] text-base-content [container-type:inline-size]" data-sr-orbit data-diagram="sessions-repos-orbit">`
        + `<svg class="absolute inset-0 size-full overflow-visible" viewBox="-100 -100 200 200" aria-hidden="true">`
        + rings + spokes + bg
        + `<circle r="13" fill="var(--color-base-200)"/></svg>`
        + `<span class="absolute inline-flex -translate-x-1/2 -translate-y-1/2 leading-none" style="${at(0, 0)};font-size:11cqw">${center}</span>`
        + marks + ringLabels + counts + `</div>`;
    },

    // The repo's sessions by day, over every session's span: its bar on the
    // faint bar of all sessions that day, both on the scale of the busiest
    // day of all, with the repo's own busiest day numbered and dated. A day
    // whose sessions the cache left out is shaded. How many of those named a
    // repo is not known, so the word is partial, with no count. A day with sessions
    // is a button over its bar that opens them on the Sessions tab.
    whenHtml(id, e) {
      const all = this.m.all, days = span(all.first, all.last);
      if (!days.length) return '';
      const top = Math.max(1, ...days.map(d => all.days[d] || 0));
      const n = days.length, hub = id === ALL;
      const bars = days.map((d, i) => {
        const a = all.days[d] || 0, h = e.days[d] || 0;
        return (hub ? '' : `<rect x="${i + 0.12}" y="${f1(100 - a / top * 100)}" width=".76" height="${f1(a / top * 100)}" fill="currentColor" fill-opacity=".1"/>`)
          + (h ? `<rect x="${i + 0.12}" y="${f1(100 - h / top * 100)}" width=".76" height="${f1(h / top * 100)}" fill="var(--color-primary)" fill-opacity=".75"/>` : '');
      }).join('');
      const open = this.cfg.openSessions ? days.map((d, i) => e.days[d] ? `<button type="button" data-sr-day="${d}" data-sr-of="${esc(id)}"`
        + ` class="absolute inset-y-0 cursor-pointer hover:bg-primary/10" style="left:${f1(i / n * 100)}%;width:${f1(100 / n)}%"`
        + ` data-title-tip="${window.plural(e.days[d], 'session')}, tap to list" data-title-tip-lead="${d.slice(5)}" aria-label="${d.slice(5)}: ${e.days[d]} sessions"></button>` : '').join('') : '';
      const busiest = days.reduce((b, d) => (e.days[d] || 0) > (e.days[b] || 0) ? d : b, days[0]);
      const peak = e.days[busiest] || 0;
      const md = (d) => d.slice(5), mid = (i) => (i + 0.5) / n * 100;
      const lead = `<p class="mb-1.5 text-sm font-medium text-base-content/60">By day</p>`;
      // The busiest day's count stands on its bar and its date under it, or
      // over the count where it would run into the date at an end.
      const b = days.indexOf(busiest), at = mid(b);
      const on = (y, t, data) => `<span ${data} class="pointer-events-none absolute whitespace-nowrap ${at <= 90 && at >= 10 ? 'text-center ' : ''}${at > 90 ? '-translate-x-full text-right' : at < 10 ? '' : '-translate-x-1/2'}" style="left:${f1(at)}%;${y}">${t}</span>`;
      const under = at > 14 && at < 86;
      const count = peak ? on(`bottom:${f1((all.days[busiest] || 0) / top * 100)}%`, (under ? '' : esc(md(busiest)) + '<br>') + peak + (hub ? '' : '/' + all.days[busiest]), 'data-sr-peak') : '';
      const when = peak && under ? on('top:0', esc(md(busiest)), 'data-sr-peak-day') : '';
      // One block per run of such days, the word on the widest.
      const cut = new Set(this.cfg.capped?.() || []), runs = [];
      days.forEach((d, i) => { if (cut.has(d)) (cut.has(days[i - 1]) ? runs[runs.length - 1] : (runs.push([i, 0]), runs[runs.length - 1]))[1]++; });
      const wide = runs.reduce((a, r) => !a || r[1] > a[1] ? r : a, null);
      const part = runs.map((r) => `<div class="absolute inset-y-0 bg-base-200/70" data-sr-partial style="left:${f1(r[0] / n * 100)}%;width:${f1(r[1] / n * 100)}%"`
        + ` data-title-tip="${esc(md(days[r[0]]) + ' to ' + md(days[r[0] + r[1] - 1]) + ': some sessions stored for these days are not read here, since the list holds the most recently active')}">`
        + (r === wide ? '<span class="absolute top-0.5 left-1 text-xs text-base-content/60">partial</span>' : '') + `</div>`).join('');
      return `<div class="min-w-0 text-base-content" data-sr-when data-diagram="sessions-repos-by-day">${lead}`
        + `<div class="relative ${under ? 'mt-5' : 'mt-9'} h-28">${part}<svg class="relative block h-28 w-full" viewBox="0 0 ${n} 100" preserveAspectRatio="none" aria-hidden="true">${bars}`
        + `<line x1="0" y1="100" x2="${n}" y2="100" stroke="currentColor" stroke-opacity=".2" stroke-width="1" vector-effect="non-scaling-stroke"/></svg><div class="pointer-events-none absolute inset-0 font-mono text-xs leading-4 tabular-nums text-base-content/70">${count}</div>${open}</div>`
        + `<div class="relative mt-1 flex justify-between font-mono text-xs tabular-nums text-base-content/50"><span>${esc(md(days[0]))}</span>${when}<span>${esc(md(days[n - 1]))}</span></div></div>`;
    },

    tap(ev) {
      const t = ev.target instanceof Element ? ev.target : null;
      const day = t && t.closest('[data-sr-day]');
      if (day) {
        ev.preventDefault();
        const of = day.dataset.srOf, d = day.dataset.srDay, how = this.how();
        const ids = (this.cfg.rows() || []).filter(r => {
          const names = r.day === d && namesOf(r, how);
          return names && (of === ALL ? names.size : names.has(of));
        }).map(r => r.id);
        this._deck?.close?.();
        this.cfg.openSessions(ids);
        return;
      }
      const go = t && t.closest('[data-repo-go]');
      if (!go) return;
      ev.preventDefault();
      this._swiper?.pick(go.dataset.repoGo, 'follow');
    },

    // html-style rule 11: the door in the head row opens the cards full
    // screen at the card in view, and closing returns to the list there.
    openDeck() {
      if (!window.swipeDeck?.open || this._deck) return;
      const ids = this.ids;
      this._deck = swipeDeck.open({
        count: ids.length, start: Math.max(0, ids.indexOf(this.sel)),
        title: 'Repos', icon: 'ph-graph', innerClass: 'w-full',
        index: (i) => ({ title: ids[i] === ALL ? 'All repos' : ids[i] }),
        render: (i, el) => this.fill(ids[i], el),
        onSlide: (i) => { if (ids[i] !== this.sel) this._swiper?.pick(ids[i], 'deck'); },
        onClose: () => { this._deck = null; },
      });
    },
  })));
})();
