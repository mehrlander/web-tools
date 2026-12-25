// floor-matters.js: the floor panel's Matters tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE MATTERS TAB IS THE DOCKET (inquiry matters-gz4meg; the owner,
// 2026-12-18: "a clean list of matters well framed would possibly help
// streamline all of that"): the open matters from the registry's matters/
// in the order the owner approves their held wording, by kits/matter-docket.js,
// which states the order, the grouping and the seam to matter/1 fields.
//
// The first section is the default skill's documents, always shown, each with
// its version and its count of open matters (tap for the list and the document), over the
// matters that touch them; every row there carries its state's mark, ready
// included. A row's category marks are two letters, P or D for prescriptive or
// descriptive with N, C or L for new, correct or clarify (Matters.pairsOf),
// and the title-tip spells them out; the matter's own header uses the words.
//
// Marks, not words (the owner, 2026-12-18: "more mature use of icon flair";
// html-style rules 17, 18 and 20). The head is a row of state marks with
// their counts: ready, blocked (the hourglass), stale, and opened since the
// audit; a tap on one scrolls to the first matter in that state. Sections
// follow in that order, a rule between them; a row that is not ready carries
// its state's mark. Matters whose edits sit in the same hold sit in one
// bordered group headed by the link mark and the number of holds they
// share; its title-tip names the shared documents, and the mark opens a
// panel-tip listing those holds. A group says what is shared, not that its
// matters land together. A row is the matter's place in the
// order, its title and its condition on one line, its age since it was
// opened; under them a document mark with its count, which opens a panel-tip
// listing the documents, each led by its repository's mark (kits/repo-mark.js,
// the repository in the mark's title-tip) and broken only at slashes, an edit mark (the diff glyph; the pencil means
// drafted) with its count, and the words removed and added as coloured
// figures, a zero left blank. The row whose matter the page area shows is
// ringed, as the Finds list rings its open find. A blocked row leads that line with the hourglass, which
// opens a panel-tip on what it waits on. The counts are the Words audit's
// until the holds are read, then live. Every mark has a title-tip
// (kits/title-tip.js); the lists are panel-tips (kits/panel-tip.js), placed
// as kits/fab-finds.js places the Finds and Questions tip (FIND_TIP).
//
// A tap on a row shows the matter over the view (the owner, 2026-12-22: "comes
// up in app as takeover and I can close it and go back to the Activity view
// showing matters"): the matter view (alpineComponents/matter-brief.js) with
// the Approve control, at &floor.matter=<id>, the address a matter's link
// names (kits/matters.js, page). From 1024 px up it covers the view pane
// above the panel and the docket stays in view; below that it fills the
// window. Close, Escape and Back land on the docket with the row ringed and
// in view. The ↗ mark opens the matter's page on its own in a new tab
// (pages/matter.html); the files mark opens the matter's group in the Docs
// view, as before. The page itself does not
// scroll: its head stays put and the list scrolls inside the rest of the
// page at any height (the page box in fab.js is a bounded column; this
// file's root is display: contents).
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page, so its methods run in the
// panel's scope (Alpine merges it), which lends _savedToken, _selfLoad, _age,
// floorLink, floorStays and recentGoPage. Read on showing the tab, at most
// once a minute unless forced. Registered as Alpine.data('floorMattersTab'),
// at once when Alpine is already running (the panel loads this file on
// demand), on alpine:init otherwise; window.__floorParts.matters says it is
// there.
// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  matters: {
    template: 'inline', pattern: 'list',
    departs: 'Its own component file (floor-matters.js, loaded on first show), so the tab keeps its rows and its read apart from the panel; each row opens the matter\'s page, with its group in the Props view beside.',
    loaders: ['loadMatters'],
    parts: [
      { part: 'Item', fields: [
        { field: 'open matters', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'status open (kits/matters.js list)' },
        { field: 'open propositions', kind: 'file', from: 'mehrlander/web-tools-private:propositions/{n}.json', key: 'status open; its other fields as a matter\'s (kits/propositions.js matter)' },
      ] },
      { part: 'Title', fields: [
        { field: 'why', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'why' },
      ] },
      { part: 'Meta', fields: [
        { field: 'animal', kind: 'file', from: 'mehrlander/web-tools-private:propositions/{n}.json', key: 'animal' },
        { field: 'number', kind: 'file', from: 'mehrlander/web-tools-private:propositions/{n}.json', key: 'n; an old matter shows its place in the landing order' },
        { field: 'title', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'title' },
        { field: 'drafted', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'drafted' },
        { field: 'docs and edits', kind: 'derived', from: 'releases[] and their edits[]' },
        { field: 'state and landing order', kind: 'file', from: 'mehrlander/web-tools-private:programs/words/research/2026-12-18-matter-docket.csv', key: 'state, order, blocked_by_or_duplicate_of' },
        { field: 'edits held, word counts', kind: 'file', from: 'mehrlander/web-tools-private:doc-holds/{id}.json', key: 'edits[]' },
        { field: 'category', kind: 'file', from: 'mehrlander/web-tools-private:propositions/{n}.json', key: 'pairs[]' },
        { field: 'category of an old matter', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/materials/matters-gz4meg/matter-pairs-2026-12-23.csv', key: 'primary, pairs; the matter\'s own pairs[] first' },
        { field: 'version of a default skill document', kind: 'file', from: 'mehrlander/web-tools:docs/doc-versions.csv', key: 'version, the document\'s last row' },
        { field: 'age', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'updated' },
      ] },
      { part: 'Links', fields: [
        { field: 'matter page', kind: 'derived', from: 'Matters.page (kits/matters.js)' },
        { field: 'Props view group', kind: 'derived', from: 'Matters.href (kits/matters.js)' },
      ] },
    ],
    models: [
      { row: 'One open matter or proposition: one question of documentation wording and the edits held for it.',
        key: 'the proposition number, or the matter id',
        base: ['mehrlander/web-tools-private:matters/{id}.json', 'mehrlander/web-tools-private:propositions/{n}.json'],
        joined: {
          'mehrlander/web-tools-private:programs/words/research/2026-12-18-matter-docket.csv': 'matter id, or an id the proposition replaced',
          'mehrlander/web-tools-private:doc-holds/{id}.json': 'hold id in the matter\'s releases',
          'mehrlander/web-tools-private:inquiries/materials/matters-gz4meg/matter-pairs-2026-12-23.csv': 'matter id',
        },
        cache: {
          'mehrlander/web-tools-private:matters/{id}.json': 'indexedDB:web-tools-matters/blobs',
          'mehrlander/web-tools-private:propositions/{n}.json': 'indexedDB:web-tools-propositions/blobs',
          'mehrlander/web-tools-private:doc-holds/{id}.json': 'indexedDB:web-tools-doc-releases/blobs',
        },
      },
    ],
    outside: {
      'mehrlander/web-tools:docs/doc-versions.csv': 'the version on each default skill document\'s heading, above its matters',
    },
  },
}; // FLOOR_ANATOMY end

function registerFloorMatters() {
  // The state marks, one per placement state (MatterDocket.STATES).
  const MARKS = {
    ready: { icon: 'ph-check-circle', tone: 'text-success', tip: 'Ready in the Words audit' },
    blocked: { icon: 'ph-hourglass-medium', tone: 'text-warning', tip: 'Blocked in the Words audit' },
    stale: { icon: 'ph-clock-counter-clockwise', tone: 'text-base-content/50', tip: 'Stale in the Words audit' },
    unplaced: { icon: 'ph-circle-dashed', tone: 'text-base-content/50', tip: 'Opened since the Words audit, so not yet placed' },
  };
  Alpine.data('floorMattersTab', () => ({
    mattersSections: [], mattersError: '', mattersLoading: false, mattersAt: 0, mattersLive: false,
    // When the rows were last known current: mattersAsOf while they may not be.
    mattersAsOf: 0, mattersKnownAt: 0,
    mattersTip: null, mattersOpenId: '', mattersMarks: {},
    // The matters and holds that did not read, [{ id, error }] of each.
    mattersUnread: [], mattersHoldsUnread: [],
    // The matter whose reference was just copied (mattersCopy), for its check.
    mattersCopied: '',
    // Whether matter-brief.js has registered matterBrief, which the overlay
    // mounts; loaded the first time a matter is shown.
    mattersBriefReady: !!window.__matterBriefRegistered,
    // The sections as far as they are drawn (fab.js, floorReach). A matter to
    // scroll to draws the rest at once (_mattersAll).
    get mattersParts() {
      let left = this.floorReach.matters;
      return this.mattersSections.map(s => ({ ...s, groups: s.groups.filter(g => { const on = left > 0; left -= g.items.length; return on; }) }))
        .filter(s => s.docs || s.groups.length);
    },
    _mattersAll() { this.floorReach.matters = Infinity; },
    get mattersItems() { return this.mattersSections.flatMap(s => s.groups.flatMap(g => g.items)); },
    get mattersCounts() {
      const all = this.mattersItems;
      return Object.keys(MARKS).map(k => ({ key: k, n: all.filter(it => it.state === k).length })).filter(c => c.n);
    },
    mattersMark(k) { return MARKS[k] || MARKS.unplaced; },
    // A count of matters: '3+', or '?' for none, while one did not read.
    mattersAtLeast(n) { return window.UserCalls?.atLeast?.(n, !!this.mattersUnread.length) ?? n; },
    // What did not read, once an id: a proposition is a matter and its holds.
    get _mattersUnreadAll() { return [...new Map([...this.mattersUnread, ...this.mattersHoldsUnread].map(u => [u.id, u])).values()]; },
    get mattersLeftOut() {
      const ids = this._mattersUnreadAll.map(u => u.id), n = ids.length;
      return n ? n + (n === 1 ? ' record' : ' records') + ' could not be read: ' + ids.slice(0, 3).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : '') : '';
    },
    get mattersLeftOutTip() { return this._mattersUnreadAll.map(u => u.id + ': ' + u.error).join('\n'); },
    // A group's link mark says what its matters share, not that they land
    // together: each matter's own edits can be approved and landed alone. It
    // names the documents up to three, and counts them past that.
    mattersGroupTip(g) {
      const n = g.items.length, docs = g.docs || [];
      if (!docs.length) return n + ' matters have edits in the same ' + (g.shared.length === 1 ? 'hold' : g.shared.length + ' holds');
      const what = docs.length <= 3 ? docs.join(', ') : docs.length + ' documents';
      return n + ' matters have edits held on the same ' + (docs.length === 1 ? 'document' : 'documents') + ': ' + what;
    },
    init() {
      // The matter the page area shows, from the app's address (appPath and
      // its #id=), so the row stays marked across a reload or Back.
      // The handler is kept on the component so destroy() can take both
      // listeners off: the panel may rebuild a tab's body, and each mount
      // would otherwise leave another pair on the window.
      // &floor.matter= names the matter over the view; an older address
      // names pages/matter.html in the page area. A matter closed stays
      // ringed, its row brought into view.
      this._mattersFromAddress = () => {
        const q = new URLSearchParams(location.search);
        const id = q.get('floor.matter') || (q.get('appPath') === 'pages/matter.html' ? (new URLSearchParams(location.hash.replace(/^#/, '')).get('id') || '') : '');
        if (id) this.mattersOpenId = window.Matters?.canon?.(id) || id;
        else if (this.mattersOpenId) this.mattersReveal(this.mattersOpenId);
      };
      this._mattersFromAddress();
      window.addEventListener('popstate', this._mattersFromAddress);
      window.addEventListener('hashchange', this._mattersFromAddress);
      // The matter's view loads at once, beside the docket rather than after
      // it: a link to one matter reads only that matter (matter-brief.js).
      if (this.floorMatter) { this.mattersOpenId = this.floorMatter; this.mattersBriefLoad(); }
      this.$watch('floorMatter', (v) => { if (v) { this.mattersOpenId = v; this.mattersBriefLoad(); } else if (this.mattersOpenId) this.mattersReveal(this.mattersOpenId); });
      // A link that arrives on a matter rings its row once the docket draws.
      this.$watch('mattersSections', () => { if (this.mattersOpenId) this.mattersReveal(this.mattersOpenId); else this._floorReachTo('matters', this.mattersItems.length); });
      if (this.bottom === 'matters') this.loadMatters();
      this.$watch('bottom', (v) => { if (v === 'matters') this.loadMatters(); else this.mattersTipShut(); });
    },
    destroy() {
      window.removeEventListener('popstate', this._mattersFromAddress);
      window.removeEventListener('hashchange', this._mattersFromAddress);
      this.mattersTipShut();
    },
    async loadMatters(force) {
      if (this.mattersLoading || (!force && this.mattersAt && Date.now() - this.mattersAt < 60000)) return;
      const token = this._savedToken();
      if (!token) { this.mattersError = 'Save a GitHub token to read the matters: they are in a private repository.'; return; }
      this.mattersLoading = true; this.mattersError = '';
      if (this.mattersItems.length) this.mattersAsOf = this.mattersKnownAt;
      // The docket and the holds as last given, this device's copies first (`at`,
      // when those were read). The live counts and holds come with the holds,
      // which a first visit asks for once the docket is drawn.
      let docket = null, rels = null, holds = null, turn = 0;
      const at = {}, first = !this.mattersItems.length, from = Date.now();
      const asOf = (k, t) => { at[k] = t; const ts = Object.values(at).filter(Boolean); this.mattersAsOf = ts.length ? Math.min(...ts) : 0; if (t) this.mattersKnownAt = this.mattersAsOf; };
      const draw = async () => {
        const D = window.MatterDocket, mine = ++turn, { matters, rows, pairs, versions } = docket, held = rels && new Map(rels.map(r => [r.id, r]));
        this.mattersUnread = matters.unread || [];
        this.mattersHoldsUnread = rels?.unread || [];
        // An address may name an old matter by the id it had.
        if (this.mattersOpenId) this.mattersOpenId = window.Matters?.canon?.(this.mattersOpenId) || this.mattersOpenId;
        if (held) await D.count(held);
        if (mine !== turn || !held && this.mattersLive) return;
        // The matters drawn already are kept, so only what changed is drawn again.
        const was = this.mattersItems;
        this.mattersSections = D.build(matters, rows, held, pairs, versions).map(s => ({ ...s, groups: s.groups.map(g => ({ ...g, items: this._floorRenew(was, g.items) })) }));
        this.mattersLive = !!held;
      };
      const readHolds = () => holds ||= (async () => {
        try {
          if (!window.DocReleases) await this._selfLoad('kits/doc-releases.js', () => !!window.DocReleases);
          if (!window.WordCounts) await this._selfLoad('kits/word-counts.js', () => !!window.WordCounts);
          rels = await window.DocReleases.list({ token, fresh: !!force, kept: first ? (r, t) => { rels = r; asOf('holds', t); draw(); } : null });
        } catch (e) { return e; }
      })();
      try {
        if (!window.MatterDocket) await this._selfLoad('kits/matter-docket.js', () => !!window.MatterDocket);
        docket = await window.MatterDocket.read({ token, fresh: !!force, kept: first ? (d, t) => { docket = d; asOf('docket', t); draw(); readHolds(); } : null });
        asOf('docket', 0);
        if (!holds || rels) await draw();
        this.mattersAt = Date.now();
        this.mattersLoading = false;
        const failed = await readHolds();
        if (failed) throw failed;
        asOf('holds', 0);
        await draw();
        this.mattersAsOf = 0; this.mattersKnownAt = from;
      } catch (e) {
        const why = window.KeptFiles?.why(e) || e?.message || e;
        this.mattersError = this.mattersItems.length ? 'Could not refresh the matters: ' + why : 'Could not read the matters: ' + why;
        window.__note?.(e, { where: 'alpineComponents/floor-matters.js', why: this.mattersItems.length ? 'The matters are shown as last read' : 'No matter is shown' });
      } finally { this.mattersLoading = false; }
    },
    mattersCount(it) { return it.live || it.csv || { edits: 0, added: 0, removed: 0 }; },
    mattersPage(it) { return window.Matters?.page?.(it.matter) || ''; },
    mattersDocs(it) { return window.Matters?.href?.(it.matter) || ''; },
    // A plain-text reference to a matter's edits, to paste into a
    // conversation: its title, its page link, then a line per document with
    // its repo and path, the hold's id and its link (the Props view's Held
    // list copies the same shape).
    mattersReference(it) {
      const lines = [(it.n ? 'Proposition ' + it.n + ': ' : '') + it.title, this.mattersPage(it)];
      for (const d of it.documents || [])
        lines.push('- ' + (d.repo ? d.repo + ':' : '') + d.path + (d.new ? ' (new document)' : '') + (d.id ? ' · ' + d.id : '') + (d.href ? ' · ' + d.href : ''));
      return lines.filter(Boolean).join('\n');
    },
    mattersCopy(it) {
      window.copy?.(this.mattersReference(it));
      this.mattersCopied = it.id;
      clearTimeout(this._mattersCopiedT);
      this._mattersCopiedT = setTimeout(() => { if (this.mattersCopied === it.id) this.mattersCopied = ''; }, 1600);
    },
    // ── The matter over the view: &floor.matter= ───────────────────────
    // A row tap shows the matter over the view (the overlay below): over the
    // view pane above the panel from 1024 px up, as the app's takeovers sit
    // (--deck-top, --deck-left), and over the whole window below that, the
    // docket beneath it. In the app it pushes an address of its own, so Back,
    // Close and Escape all land on the docket with the row ringed and in
    // view; a matter shown over another replaces it, so one Back is enough.
    // A link that arrives on a matter gets the docket planted under it
    // (fab.js floorAddress).
    mattersShow(it) { this.mattersTipShut(); this.mattersOpen(it.id); },
    _mattersAddress(u) { return u.pathname + u.search.replace(/%2F/gi, '/') + u.hash; },
    mattersOpen(id) {
      if (!id) return;
      this.mattersOpenId = id;
      if (this.floorMatter === id) return;
      if (window.__app) {
        try {
          const u = new URL(location.href), was = history.state || {};
          u.searchParams.set('floor', 'matters');
          u.searchParams.set('floor.matter', id);
          if (this.floorMatter && was.wtFloorMatter === this.floorMatter) history.replaceState({ ...was, wtFloorMatter: id }, '', this._mattersAddress(u));
          else history.pushState({ ...was, wtFloorMatter: id }, '', this._mattersAddress(u));
        } catch (e) {}
      }
      this.floorMatter = id;
      window.__app?.floorMoved?.();
    },
    mattersClose() {
      const id = this.floorMatter;
      if (!id) return;
      // The entry the overlay pushed: Back is Close, and the app's own read
      // of the address (readFloorParams, floorAddress) takes the matter off.
      if (window.__app && history.state?.wtFloorMatter === id) { history.back(); return; }
      this.floorMatter = '';
      if (window.__app) {
        try {
          const u = new URL(location.href);
          u.searchParams.delete('floor.matter');
          history.replaceState({ ...(history.state || {}), wtFloorMatter: '' }, '', this._mattersAddress(u));
        } catch (e) {}
        window.__app.floorMoved?.();
      }
    },
    // The row of a matter just closed, brought into view in the docket.
    mattersReveal(id) {
      this._mattersAll();
      this.$nextTick(() => setTimeout(() => {
        const el = this.$root?.querySelector?.('[data-fab-matter="' + id + '"]') || document.querySelector('[data-fab-matter="' + id + '"]');
        el?.scrollIntoView?.({ block: 'nearest' });
      }, 0));
    },
    async mattersBriefLoad() {
      if (this.mattersBriefReady) return;
      try {
        await this._selfLoad('alpineComponents/matter-brief.js', () => !!window.__matterBriefRegistered);
        this.mattersBriefReady = !!window.__matterBriefRegistered;
      } catch (e) { this.mattersError = 'Could not load the matter view: ' + (e?.message || e); }
    },
    // Over the panel's height from 1024 px up, so the docket stays in view;
    // over the whole window below that.
    get mattersOverlayBottom() {
      let wide = false;
      try { wide = window.matchMedia('(min-width: 1024px)').matches; } catch (e) {}
      return wide ? this.launchLift : 0;
    },
    mattersStandalone(it) { return window.Matters?.standalone?.(it?.matter || it) || ''; },
    // A head mark: the docket scrolled to the first matter in that state.
    mattersJump(k) {
      this._mattersAll();
      this.$nextTick(() => {
        const el = this.$root?.querySelector?.('[data-fab-matter][data-state="' + k + '"]') || document.querySelector('[data-fab-matter][data-state="' + k + '"]');
        el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    },

    // ── The panel-tip: the list behind a count ─────────────────────────
    // kind 'docs' (a row's documents), 'holds' (a group's shared holds) or
    // 'waits' (what a blocked row waits on). Each line links through
    // floorLink, so it stays in the app where the app has a place for it.
    mattersTipRows(kind, x) {
      if (kind === 'docs') return { head: x.documents.length + (x.documents.length === 1 ? ' document' : ' documents') + ' its edits touch',
        rows: x.documents.map(d => ({ key: d.repo + ':' + d.path, label: d.path, repo: d.repo, href: d.href, mono: true, path: true })) };
      if (kind === 'doc') return { head: x.items.length ? this.mattersAtLeast(x.items.length) + (x.items.length === 1 ? ' open matter has' : ' open matters have') + ' edits on it' : this.mattersUnread.length ? 'No matter that was read has edits on it' : 'No open matter has edits on it',
        rows: [{ key: x.path, label: x.path, repo: x.repo, href: x.href, mono: true, path: true },
               ...x.items.map(it => ({ key: it.id, label: it.title, href: this.mattersPage(it), mono: false }))] };
      if (kind === 'holds') return { head: 'The holds these ' + x.items.length + ' matters have edits in',
        rows: x.shared.map(h => ({ key: h.id, label: h.id, sub: h.doc || '', href: h.href, mono: true })) };
      // What a blocked matter waits on is the audit's text, shown whole. A
      // link is added only for what it names that can be opened: an open
      // matter by its id, and each pull request written owner/repo#n or
      // repo#n (an owner's repository), opening its branch page. Anything
      // else, such as "no wording is held yet", stays text.
      const text = String(x.waits || '');
      const ids = new Set(this.mattersItems.map(it => it.id));
      const first = text.split(/\s/)[0];
      const rows = ids.has(first) ? [{ key: first, label: this.mattersItems.find(it => it.id === first).title, sub: '', href: window.Matters?.page?.({ id: first }) || '', mono: false }] : [];
      for (const [, owner, repo, n] of text.matchAll(/(?:^|[\s(])(?:([\w.-]+)\/)?([\w.-]+)#(\d+)\b/g)) {
        const slug = (owner || 'mehrlander') + '/' + repo, key = slug + '#' + n;
        if (!rows.some(r => r.key === key)) rows.push({ key, label: repo + '#' + n, sub: 'pull request', href: this.recentPageHref('pages/branch.html#gh=' + slug + '&pr=' + n), mono: true });
      }
      return { head: 'Waits on', text, rows };
    },
    async mattersTipToggle(kind, x, el) {
      if (this.mattersTip && this.mattersTip.key === kind + ':' + (x.id || x.key || x.path)) return this.mattersTipShut();
      if (!window.PanelTip) { try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) { return; } }
      const at = (t) => { const p = window.PanelTip.place(el, t, { width: 380 }); return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight }; };
      this.mattersTip = { key: kind + ':' + (x.id || x.key || x.path), kind, ...this.mattersTipRows(kind, x), ...at(null) };
      this.$nextTick(() => {
        const t = document.querySelector('[data-fab-matters-tip]');
        if (!t || !this.mattersTip) return;
        Object.assign(this.mattersTip, at(t));
        if (!this._mattersTipWired) {
          this._mattersTipWired = true;
          window.PanelTip.wire(t, { onClose: () => this.mattersTipShut(), except: ['[data-fab-matters-tipper]'], stale: false, label: 'matters panel-tip' });
        }
      });
    },
    mattersTipShut() { if (this.mattersTip) this.mattersTip = null; },
    // A repository's mark (kits/repo-mark.js), read once per repository; a
    // blank of the mark's width until the read lands.
    mattersRepoMark(repo) {
      const R = window.RepoMark;
      if (!repo || !R) return '';
      if (!(repo in this.mattersMarks)) {
        this.mattersMarks = { ...this.mattersMarks, [repo]: null };
        R.of(repo).then((sp) => { this.mattersMarks = { ...this.mattersMarks, [repo]: sp || R.spec(null, repo) }; }, () => { this.mattersMarks = { ...this.mattersMarks, [repo]: R.spec(null, repo) }; });
      }
      return R.html(this.mattersMarks[repo] || R.spec(null, repo), { color: 'text-base-content/60', pending: 'glyph' });
    },
    // A path that breaks only after a slash, so a narrow tip keeps whole names.
    mattersWrapPath(p) { return String(p || '').split('/').map((x) => window.esc(x)).join('/<wbr>'); },

    template: `
          <div class="shrink-0 flex items-center gap-3 px-1 text-sm" data-fab-matters-head data-at="docket">
            <template x-for="c in mattersCounts" :key="c.key">
              <button type="button" @click="mattersJump(c.key)" class="inline-flex items-center gap-1 tabular-nums cursor-pointer rounded hover:text-primary" :data-fab-matters-count="c.key"
                      :aria-label="mattersMark(c.key).tip + ': ' + mattersAtLeast(c.n)" :data-title-tip="mattersMark(c.key).tip + ': ' + mattersAtLeast(c.n) + '; tap to go to the first'">
                <i class="ph text-base" :class="[mattersMark(c.key).icon, mattersMark(c.key).tone]"></i><span x-text="mattersAtLeast(c.n)"></span>
              </button>
            </template>
            <span x-show="mattersItems.length &amp;&amp; !mattersLive" class="loading loading-spinner loading-xs text-base-content/40" data-fab-matters-live
                  data-title-tip="Counts from the Words audit until the holds are read"></span>
            <span x-show="mattersAsOf" class="ml-auto text-xs text-base-content/50" data-fab-matters-asof x-text="mattersAsOf &amp;&amp; clockNow ? 'as of ' + _ago(mattersAsOf) : ''"></span>
            <button type="button" @click="loadMatters(true)" class="cursor-pointer text-base-content/60 hover:text-primary" data-fab-matters-reload
                    aria-label="Read the matters again" data-title-tip="Read the matters again"><i class="ph ph-arrow-clockwise text-sm" :class="mattersLoading &amp;&amp; 'animate-spin'"></i></button>
          </div>
          <div x-show="mattersError" class="shrink-0 text-sm text-base-content/60 px-1 py-2" x-text="mattersError"></div>
          <div x-show="mattersLeftOut" class="shrink-0 text-sm text-error px-1 py-1 break-words" x-text="mattersLeftOut" :data-title-tip="mattersLeftOutTip || null" data-fab-matters-unread></div>
          <div x-show="!mattersError &amp;&amp; mattersLoading &amp;&amp; !mattersSections.length" class="shrink-0 text-sm text-base-content/50 px-1 py-2">Reading the matters…</div>
          <div x-show="!mattersError &amp;&amp; !mattersLoading &amp;&amp; mattersAt &amp;&amp; !mattersItems.length &amp;&amp; !mattersLeftOut" class="shrink-0 text-sm text-base-content/50 px-1 py-2">No matter is open.</div>
          <div x-show="mattersSections.length" class="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [scrollbar-gutter:stable] flex flex-col gap-2 pb-2" aria-label="Matter docket" data-fab-matters-list>
            <template x-for="(s, si) in mattersParts" :key="s.key">
              <section class="grid content-start gap-x-6 @2xl:grid-cols-2" :class="si ? 'border-t-2 border-base-300 pt-1' : ''" :data-fab-matters-section="s.key" :aria-label="s.docs ? s.label : mattersMark(s.key).tip">
                <template x-if="s.docs">
                  <div class="col-span-full flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 pb-1 text-sm" data-fab-matters-default>
                    <span class="inline-flex items-center gap-1 font-medium"><i class="ph ph-book-open-text text-base text-primary"></i><span x-text="s.label"></span></span>
                    <template x-for="d in s.docs" :key="d.path">
                      <button type="button" data-fab-matters-tipper @click="mattersTipToggle('doc', d, $el)" :data-fab-matters-default-doc="d.path"
                              class="inline-flex items-center gap-1 cursor-pointer rounded font-mono text-xs hover:text-primary" :class="d.items.length ? 'text-base-content/80' : 'text-base-content/50'"
                              :aria-label="d.path + (d.version ? ', version ' + d.version : '') + ': ' + mattersAtLeast(d.items.length) + ' open'" :data-title-tip="d.path + (d.version ? ', version ' + d.version : '') + ': ' + (mattersAtLeast(d.items.length) || 'no') + ' open ' + (d.items.length === 1 ? 'matter' : 'matters')">
                        <span x-text="d.name"></span><span x-show="d.version" class="tabular-nums text-base-content/50" data-fab-matters-version x-text="'v' + d.version"></span><span class="tabular-nums" :class="d.items.length ? 'font-semibold text-primary' : ''" x-text="mattersAtLeast(d.items.length)"></span>
                      </button>
                    </template>
                  </div>
                </template>
                <template x-for="g in s.groups" :key="g.key">
                  <div class="flex min-w-0 flex-col" :class="g.items.length > 1 ? 'col-span-full my-1 rounded-box border border-base-300 border-l-4 border-l-primary/50 pl-1' : ''"
                       :data-fab-matter-group="g.items.length > 1 ? g.key : null">
                    <div x-show="g.items.length > 1" class="flex items-center px-1 pt-1">
                      <button type="button" data-fab-matters-tipper data-fab-matter-holds @click="mattersTipToggle('holds', g, $el)"
                              class="inline-flex items-center gap-1 rounded cursor-pointer text-sm tabular-nums text-base-content/70 hover:text-primary"
                              :aria-label="g.shared.length + (g.shared.length === 1 ? ' shared hold' : ' shared holds')" :data-title-tip="mattersGroupTip(g)">
                        <i class="ph ph-link-simple text-base"></i><span x-text="g.shared.length"></span>
                      </button>
                    </div>
                    <ul class="grid content-start gap-x-6" :class="g.items.length > 1 ? '@2xl:grid-cols-2' : ''" role="list">
                      <template x-for="it in g.items" :key="it.id">
                        <li class="flex flex-col min-w-0 border-b border-base-200 last:border-b-0" :data-fab-matter="it.id" :data-state="it.state"
                            :class="mattersOpenId === it.id ? 'ring-1 ring-inset ring-primary rounded' : ''" :aria-current="mattersOpenId === it.id ? 'true' : null">
                          <div class="flex items-start gap-1.5 min-w-0 px-1 pt-1.5">
                            <!-- A proposition's number; an old matter has none, so its place. -->
                            <span class="w-5 shrink-0 pt-px text-right font-mono text-xs tabular-nums" :class="it.n ? 'font-semibold text-base-content/80' : 'text-base-content/50'" data-fab-matter-number
                                  x-text="it.n || (Number.isFinite(it.order) ? it.order : '·')"
                                  :data-title-tip="(it.n ? 'Proposition ' + it.n + '; ' : '') + (Number.isFinite(it.order) ? 'place ' + it.order + ' in the landing order' : 'no place in the landing order yet')"></span>
                            <button type="button" @click="mattersShow(it)" data-fab-matter-link
                                    class="flex-1 min-w-0 flex flex-col text-left cursor-pointer rounded hover:text-primary" :aria-label="(it.n ? 'Show Proposition ' + it.n + ': ' : 'Show the matter: ') + it.title">
                              <span class="flex items-baseline gap-1.5 min-w-0">
                                <span x-show="it.animal" class="shrink-0 text-sm" aria-hidden="true" x-text="it.animal" data-fab-matter-animal></span>
                                <span class="min-w-0 truncate text-sm font-medium" x-text="it.title"></span>
                                <i x-show="it.drafted" class="ph ph-scribble-loop shrink-0 self-center text-sm text-base-content/50" role="img" aria-label="Drafted" data-fab-matter-drafted
                                   data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
                              </span>
                              <span class="min-w-0 truncate text-sm text-base-content/70" x-text="it.condition" :data-title-tip="it.condition" data-fab-matter-condition></span>
                            </button>
                            <span x-show="it.matter.created" class="shrink-0 pt-px font-mono text-xs tabular-nums text-base-content/50" x-text="_age(it.matter.created)" :data-title-tip="'Opened ' + it.matter.created"></span>
                          </div>
                          <div class="flex items-center gap-2.5 min-w-0 pl-[1.625rem] pr-1 pb-1.5 pt-0.5 text-sm tabular-nums text-base-content/70" data-fab-matter-flair>
                            <button type="button" x-show="it.state === 'blocked'" data-fab-matters-tipper data-fab-matter-waits @click="mattersTipToggle('waits', it, $el)"
                                    class="shrink-0 inline-flex items-center cursor-pointer text-warning hover:text-primary" aria-label="What it waits on"
                                    data-title-tip="Blocked: tap for what it waits on"><i class="ph ph-hourglass-medium text-base"></i></button>
                            <i x-show="it.state !== 'blocked' &amp;&amp; (it.state !== 'ready' || s.docs)" class="ph text-base shrink-0" :class="[mattersMark(it.state).icon, mattersMark(it.state).tone]"
                               role="img" :aria-label="mattersMark(it.state).tip" :data-title-tip="mattersMark(it.state).tip"></i>
                            <button type="button" data-fab-matters-tipper data-fab-matter-docs-list @click="mattersTipToggle('docs', it, $el)"
                                    class="shrink-0 inline-flex items-center gap-0.5 cursor-pointer hover:text-primary" :aria-label="it.documents.length + ' documents'"
                                    :data-title-tip="it.documents.length + (it.documents.length === 1 ? ' document; tap to list it' : ' documents; tap to list them')">
                              <i class="ph ph-file-text text-base"></i><span x-text="it.documents.length"></span>
                            </button>
                            <span class="shrink-0 inline-flex items-center gap-0.5" :class="it.live ? '' : 'opacity-60'" data-fab-matter-count
                                  :data-title-tip="(it.live ? 'Held edits this matter covers' : 'Held edits, from the Words audit') + ': ' + mattersCount(it).edits">
                              <i class="ph ph-git-diff text-base" role="img" aria-label="Edits"></i><span x-text="mattersCount(it).edits"></span>
                            </span>
                            <span class="shrink-0 font-mono text-xs" :class="it.live ? '' : 'opacity-60'" data-title-tip="Words removed and added">
                              <span class="inline-block min-w-[4ch] text-error" :class="mattersCount(it).removed ? '' : 'invisible'" x-text="'−' + mattersCount(it).removed"></span>
                              <span class="inline-block min-w-[4ch] text-success" :class="mattersCount(it).added ? '' : 'invisible'" x-text="'+' + mattersCount(it).added"></span>
                            </span>
                            <span x-show="it.pairs.length" class="shrink-0 inline-flex items-center gap-0.5" data-fab-matter-pairs>
                              <template x-for="p in it.pairs" :key="p.key">
                                <span class="rounded px-0.5 font-mono text-xs" :class="p.axis === 'prescriptive' ? 'bg-primary/15 text-base-content/80' : 'bg-base-200 text-base-content/70'"
                                      role="img" :aria-label="p.label" :data-title-tip-lead="p.label" :data-title-tip="p.tip" x-text="p.mark"></span>
                              </template>
                            </span>
                            <span class="flex-1"></span>
                            <button type="button" @click.stop.prevent="mattersCopy(it)" data-fab-matter-copy
                                    class="relative shrink-0 cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                                    :aria-label="mattersCopied === it.id ? 'Copied' : 'Copy reference to these edits'" :data-title-tip="mattersCopied === it.id ? 'Copied' : 'Copy reference to these edits'">
                              <i class="ph text-base" :class="mattersCopied === it.id ? 'ph-check text-success' : 'ph-copy'"></i></button>
                            <a :href="mattersStandalone(it)" target="_blank" rel="noopener" class="shrink-0 cursor-pointer hover:text-primary" aria-label="Open the matter page in a new tab"
                               data-title-tip="Open the matter page in a new tab" data-fab-matter-page><i class="ph ph-arrow-square-out text-base"></i></a>
                            <a :href="mattersDocs(it)" @click="floorLink($event, mattersDocs(it))" class="shrink-0 cursor-pointer hover:text-primary" aria-label="Its group in the Props view"
                               data-title-tip="Its group in the Props view" data-fab-matter-docs><i class="ph ph-files text-base"></i></a>
                          </div>
                        </li>
                      </template>
                    </ul>
                  </div>
                </template>
              </section>
            </template>
          </div>
          <template x-teleport="body">
            <div x-show="mattersTip" x-cloak role="dialog" data-fab-matters-tip :aria-label="mattersTip ? mattersTip.head : ''"
                 class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
                 :style="mattersTip ? 'left:' + mattersTip.x + 'px;top:' + mattersTip.y + 'px;width:' + mattersTip.w + 'px;max-height:' + mattersTip.mh + 'px' : ''">
              <template x-if="mattersTip">
                <div class="flex flex-col gap-1 p-3 text-sm" :data-kind="mattersTip.kind">
                  <div class="text-xs font-medium text-base-content/60" x-text="mattersTip.head"></div>
                  <p x-show="mattersTip.text" class="leading-snug break-words text-base-content/80" x-text="mattersTip.text"></p>
                  <template x-for="r in mattersTip.rows" :key="r.key">
                    <a :href="r.href" @click="floorLink($event, r.href)" data-part="tip-row"
                       class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200 hover:text-primary">
                      <span x-show="r.repo" class="shrink-0 self-center inline-flex text-base" x-html="mattersRepoMark(r.repo)" role="img" :aria-label="r.repo || null" :data-title-tip="r.repo || null" data-part="repo-mark"></span>
                      <span class="min-w-0 flex-1 break-words"><span :class="r.mono ? 'font-mono text-xs' : ''" x-html="r.path ? mattersWrapPath(r.label) : window.esc(r.label)"></span><span x-show="r.sub" class="ml-1.5 text-xs text-base-content/50" x-text="r.sub"></span></span>
                      <i x-show="!floorStays(r.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40"></i>
                    </a>
                  </template>
                </div>
              </template>
            </div>
          </template>
          <template x-teleport="body">
            <div x-show="floorMatter &amp;&amp; (bottom === 'matters' || floorDocked === 'matters')" x-cloak role="dialog" :aria-label="'The matter ' + floorMatter" data-fab-matter-overlay
                 @keydown.escape.window="floorMatter &amp;&amp; (bottom === 'matters' || floorDocked === 'matters') &amp;&amp; mattersClose()"
                 class="fixed inset-x-0 top-0 z-[2147482870] flex flex-col bg-base-100 text-base-content shadow-xl lg:top-[var(--deck-top,0px)] lg:left-[var(--deck-left,0px)] lg:border-b lg:border-base-300"
                 :style="'bottom:' + mattersOverlayBottom + 'px'">
              <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-fab-matter-overlay-body>
                <template x-if="mattersBriefReady">
                  <div>
                    <template x-for="id in (floorMatter ? [floorMatter] : [])" :key="id">
                      <div x-data="matterBrief({ id, standalone: true, onClose: () => mattersClose() })" :data-fab-matter-brief="id"></div>
                    </template>
                  </div>
                </template>
                <div x-show="!mattersBriefReady" class="flex items-start gap-3 p-4 text-base-content/60">
                  <span class="flex-1">Reading the matter…</span>
                  <button type="button" @click="mattersClose()" class="cursor-pointer hover:text-primary" aria-label="Close the matter" data-title-tip="Close, back to the matters" data-part="close"><i class="ph ph-x text-lg"></i></button>
                </div>
              </div>
            </div>
          </template>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorMatters();
else document.addEventListener('alpine:init', registerFloorMatters);
(window.__floorParts = window.__floorParts || {}).matters = true;
