// matter-brief.js: one documentation matter as a view (Alpine.data
// 'matterBrief'), mounted by pages/matter.html the way inquiry-brief.js is
// mounted by pages/inquiry.html: the page owns the address and this
// component owns the view, so another host can mount the same thing. The
// floor panel's Matters tab mounts it over the view (floor-matters.js, the
// overlay; &floor.matter=), and pages/matter.html mounts it on its own.
//
// A matter is why a set of held documentation edits was made; web-tools-
// private matters/<id>.json (kits/matters.js) holds it, doc-holds/ and
// doc-releases/ the edits (kits/doc-releases.js).
//
// The documents are the page: a list over, or beside, a strip of cards
// (kits/linked-swiper.js), one card a document, a swipe or a tap moving both.
// One document alone fills the page without a list. A card shows the
// whole document with the proposition's edits marked where they fall
// (drawWhole), and its passages alone where the document cannot be placed
// (kits/word-counts.js counts the edits, by doc-hold.py stats's rule). Another proposition's edit to the same passage is not a conflict and is
// not marked: doc-hold.py refuses a hold that changes a line an open one
// changes (touching), and moves the rest onto the landed text (refit).
//
// The rest are flairs in the head, an icon and a count each, opening a panel
// of the records behind it (owner, 2026-12-26: "make use of the icon flare
// more"): what it needs, other propositions on the same documents, inquiries,
// user calls, work threads, pull requests, mentions, pages, sessions and history.
//
// The foot holds Approve, and names what is outstanding.
//
// WHAT IS RELATED comes from the record's own links, the store, the connected
// web's index of what links to a proposition (python/connected-web.py,
// state/connected-web/backlinks/proposition.json, refreshed on a schedule) and
// the work threads on the registry's background branch.
//
// Approve writes through the Props view's own path, CallAnswer.releaseCall,
// once per hold: the matter's edits confirmed, the release's other
// edits left open.
//
// Options:
//   id      the matter's id (required)
//   titled  the host already shows the title, so the head leaves out its h1
//   onMeta  (matter) called once the matter is read, for the host's title
//   appLink the host is the page on its own (pages/matter.html), so the head
//           carries a link to the same matter in the app (Matters.page)
//   standalone  the head links to the matter's page on its own
//           (Matters.standalone) in a new tab; the Matters tab's overlay
//           sets it
//   onClose () the host takes the view away: the head ends with Close, and
//           Close shows while the matter is still being read
//
// Reads, signed in: the matter store, the doc holds, each pull request or
// branch a covered edit needs, the linked inquiry's Decisions, and the related
// records above. The kits
// it reads through load on first mount where the host has not loaded them.
// Registered at once when Alpine is already running (the floor panel loads
// this file on demand), on alpine:init otherwise.
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const esc = (s) => window.esc(String(s ?? ''));
  const token = () => window.GH.token(), WHERE = 'alpineComponents/matter-brief.js';

  // An edit's words inline: removed struck, added marked, long unchanged
  // runs cut to their ends.
  const diffHtml = (from, to) => window.WordCounts.html(from, to, { cut: true });

  // The kits the view reads through, where the host has not loaded them.
  const need = async () => {
    if (window.__depsReady) await window.__depsReady;
    if (!window.Matters) await window.gh.load('kits/matters.js');
    if (!window.DocReleases) await window.gh.load('kits/doc-releases.js');
    if (!window.WordCounts) await window.gh.load('kits/word-counts.js');
    for (const [name, kit] of [['swipeDeck', 'swipe-deck'], ['dragSplitter', 'drag-splitter'], ['linkedSwiper', 'linked-swiper']])
      if (!window[name] && window.gh?.load) await window.gh.load('kits/' + kit + '.js');
  };

  const BACKLINKS = 'state/connected-web/backlinks/proposition.json';
  // Where a related thing stands, as its row draws it.
  const STATE = {
    done: { icon: 'ph-check-circle', cls: 'text-emerald-600' },
    pending: { icon: 'ph-circle-dashed', cls: 'text-amber-600' },
    off: { icon: 'ph-minus-circle', cls: 'text-base-content/40' },
  };
  const FLAIRS = [
    { key: 'needs', icon: 'ph-hourglass-medium', label: 'Needs first' },
    { key: 'props', icon: 'ph-files', label: 'Other propositions on these documents' },
    { key: 'inquiry', icon: 'ph-seal-question', label: 'Inquiries' },
    { key: 'call', icon: 'ph-scales', label: 'User calls' },
    { key: 'thread', icon: 'ph-git-commit', label: 'Work threads' },
    { key: 'pr', icon: 'ph-git-pull-request', label: 'Pull requests' },
    { key: 'ref', icon: 'ph-quotes', label: 'Mentioned in' },
    { key: 'page', icon: 'ph-browser', label: 'Pages' },
    { key: 'session', icon: 'ph-chat-circle', label: 'Sessions' },
    { key: 'history', icon: 'ph-clock-counter-clockwise', label: 'History' },
  ];
  // Pages that draw the record their address names (pageRefs).
  const RECORD_PAGES = new Set(['branch', 'data-view', 'inquiry', 'matter', 'session', 'toss-render', 'turn', 'user-call']);
  // A document by the name a reader knows it by: a skill by its folder, any
  // other file by its own name, a README with its folder.
  const docName = (path) => {
    const at = String(path || '').split('/'), file = at.pop(), folder = at.at(-1) || '';
    if (file === 'SKILL.md' && folder) return { title: folder, dir: at.slice(0, -1).concat('').join('/') + 'SKILL.md' };
    if (file === 'README.md' && folder) return { title: at.pop() + '/README.md', dir: at.join('/') };
    return { title: file, dir: at.join('/') };
  };
  const inquiryState = (s) => (/^(closed|landed)$/.test(s) ? 'done' : s === 'dropped' ? 'off' : s ? 'pending' : '');

  const register = () => Alpine.data('matterBrief', (opts = {}) => ({
    description: 'Matter view: one documentation matter from matters/, its documents as a list over swipeable cards, the records related to it behind icons in the head, and the approve control at the foot.',
    opts, id: String(opts.id || '').replace(/\.json$/, ''), err: '', loading: false,
    asOf: 0,   // when what is drawn was last known current, while it may not be
    m: null, all: [], rels: new Map(), unread: new Map(), held: [], needs: [], code: [], extra: [], history: [],
    links: [], items: [], sel: '', pane: '', _texts: null, _sw: null, _root: null, _html: '', _alone: null, near: { back: [], threads: [], titles: {}, records: {}, pulls: {} }, quotes: [], quotesRead: false, quotesErr: '',
    // The matter's categories (Matters.pairsOf), in words in the header.
    pairs: [], pairRead: null,
    armed: false, busy: false, at: 0, sent: '', sendErr: '', _armT: 0,
    get token() { return token(); },
    get totals() {
      const t = { n: 0, removed: 0, added: 0, net: 0 };
      for (const d of this.held) { t.n += d.edits.length; t.removed += d.removed; t.added += d.added; }
      t.net = t.added - t.removed;
      return t;
    },
    // A hold in which some of this matter's edits are still
    // undecided (DocReleases' `undecided`; a new document counts as edit 1):
    // a release another matter has already approved stays approvable for
    // this one's edits (web-tools#2346).
    pending(d) { const u = d.r.undecided || (d.r.open ? d.edits.map((e) => e.edit) : []); return d.edits.filter((e) => u.includes(e.edit)); },
    get approvable() { return this.m?.status === 'open' ? this.held.filter((d) => d.r.status === 'held' && this.pending(d).length) : []; },
    get docsHref() { return window.Matters?.href(this.m) || ''; },
    get appHref() { return window.Matters?.page?.(this.m) || ''; },
    get standaloneHref() { return window.Matters?.standalone?.(this.m) || ''; },
    // A proposition's number (kits/propositions.js), 0 for an old matter, and
    // the word the view calls the record by.
    get n() { return this.m?.proposition?.n || 0; },
    get noun() { return this.n ? 'proposition' : 'matter'; },
    get fileHref() { return window.RepoAddress.github.blob(STORE, 'main', this.n ? 'propositions/' + this.n + '.json' : 'matters/' + this.id + '.json'); },
    signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); },
    // A repository's mark (kits/repo-mark.js), read once per repository,
    // and a path that breaks only after a slash, as the Matters tab draws
    // them.
    marks: {},
    repoMark(repo) {
      const R = window.RepoMark;
      if (!repo || !R) return '';
      if (!(repo in this.marks)) {
        this.marks = { ...this.marks, [repo]: null };
        R.of(repo).then((sp) => { this.marks = { ...this.marks, [repo]: sp || R.spec(null, repo) }; }, () => { this.marks = { ...this.marks, [repo]: R.spec(null, repo) }; });
      }
      return R.html(this.marks[repo] || R.spec(null, repo), { color: 'text-base-content/60', pending: 'glyph' });
    },
    // An edit as the Props view reads it (kits/md-diff.js): a new document
    // rendered whole, front matter set apart from the body, as the Docs
    // view's page area draws an unchanged document; an edit to a document
    // that exists rendered with its words removed and added marked, line
    // breaks, headings and tables kept. Until md-diff loads, or if it
    // cannot, the edit's words inline (diffHtml).
    async drawEdit(el, d, e) {
      el.innerHTML = e.diff;
      try {
        if (!window.mdDiff) await window.gh.load('kits/md-diff.js');
        if (!el.isConnected || !window.mdDiff) return;
        if (d.r.new) {
          const box = document.createElement('div');
          await window.mdDiff.render(box, e.to, e.to, { strip: false });
          el.replaceChildren(box);
        } else el.replaceChildren(await window.mdDiff.inline(e.from, e.to));
        el.dataset.drawn = 'md';
        this.linkHeld(el, d);
      } catch (err) { el.innerHTML = e.diff; }
    },
    // A relative link in held wording names a file beside the document, in the
    // document's repository. Left to the browser it resolves under this page's
    // address and lands on a 404 (kits/md-doc.js's linkInRepo says why).
    async linkHeld(el, d) {
      if (!d.repo || !d.path || !el.querySelector('a[href]')) return;
      try {
        if (!window.mdDoc) { await window.gh.load('kits/src-doc.js'); await window.gh.load('kits/md-doc.js'); }
        if (el.isConnected) await window.mdDoc?.linkInRepo?.(el, { repo: d.repo, ref: d.r.base || 'main', path: d.path });
      } catch (err) { window.__note?.(err, { where: 'alpineComponents/matter-brief.js', why: 'Links in held wording stay as written' }); }
    },
    wrapPath(p) { return String(p || '').split('/').map((x) => esc(x)).join('/<wbr>'); },
    monthDay(s) { const d = new Date(String(s || '')); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
    // Its categories as the words its caption in a reply carries (doc-hold's
    // propositions.py, tags), each with the half of the category it stands for.
    get tags() {
      const has = (f) => this.pairs.find(f);
      return [['rule', 'axis', has((p) => p.axis === 'prescriptive')], ['new', 'action', has((p) => p.action === 'new')], ['fix', 'action', has((p) => p.action === 'correct')]]
        .filter(([, , p]) => p).map(([word, half, p]) => ({ word, tip: p.says[half][0].toUpperCase() + p.says[half].slice(1) }));
    },
    // The tool its size makes it (WordCounts.tool), while it is held.
    get tool() { const t = this.totals; return this.held.length && this.m?.status === 'open' ? window.WordCounts?.tool({ removed: t.removed, added: t.added, isNew: this.held.some((d) => d.r.new) }) : null; },
    // What is outstanding, in the foot's words and naming it: what it needs
    // that is not on main. Nothing outstanding says nothing.
    get standing() {
      const of = (list, one, many) => (list.length === 1 ? one(list[0]) : window.plural(list.length, many));
      const out = this.items.filter((x) => x.kindKey === 'needs' && x.state !== 'done' && x.state);
      if (out.length) return { icon: STATE.pending.icon, text: 'Waits on ' + of(out, (x) => x.ref || x.title, 'change'), go: () => { this.pane = 'needs'; } };
      return { icon: '', text: '' };
    },
    // Its close: the day, and the commit its closing note names. Eight digits
    // are a session's short id in these notes, so they are read as a commit only
    // after "main as" or "main in".
    get landing() {
      if (!this.m || this.m.status === 'open') return null;
      const closes = this.held.map((d) => ({ d, c: d.r.closed })).filter((x) => x.c).sort((a, b) => String(b.c.at).localeCompare(String(a.c.at)));
      if (!closes.length) return null;
      const [{ d, c }] = closes, note = String(c.note || '');
      const sha = (note.match(/\bmain (?:as|in) ([0-9a-f]{7,40})\b/)?.[1]) || note.match(/\b(?=[a-f]*\d)(?![0-9a-f]{8}\b)[0-9a-f]{7,40}\b/)?.[0] || '';
      return { at: c.at, sha: sha.slice(0, 7), href: sha && this.m.status === 'released' && d.repo ? window.RepoAddress.github.commit(d.repo, sha) : '' };
    },
    get docs() { return this.items.filter((x) => x.doc); },
    get flairs() {
      return FLAIRS.map((f) => {
        const list = this.items.filter((x) => x.kindKey === f.key);
        return { ...f, list, n: f.key === 'history' ? this.history.length + this.quotes.length : list.length,
                 warn: f.key === 'needs' && this.m?.status === 'open' && list.some((x) => x.state === 'pending') };
      }).filter((f) => f.n);
    },
    get panel() { return this.flairs.find((f) => f.key === this.pane); },
    shortDate(s) { return String(s || '').slice(0, 10); },
    statusTone() {
      return { open: { pill: 'badge-info badge-soft text-base-content', tip: 'Not yet landed or dropped' }, released: { pill: 'badge-success badge-soft text-base-content', tip: 'Landed in its documents' }, dropped: { pill: 'badge-ghost', tip: 'Closed without landing' } }[this.m?.status] || { pill: 'badge-ghost' };
    },

    template: `
<div class="flex h-full min-h-0 grow flex-col bg-base-100 text-base-content" data-part="matter-view">
  <div x-show="!!opts.onClose &amp;&amp; !m" class="flex justify-end px-4 pt-3 text-base-content/60">
    <button type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
            aria-label="Close the proposition" data-title-tip="Close, back to the propositions" data-part="close"><i class="ph ph-x text-lg"></i></button>
  </div>
  <div x-show="err" data-shown="failed" class="m-4 alert alert-warning" x-text="err"></div>
  <p x-show="left" class="mx-4 mt-3 text-sm text-error break-words" x-text="left?.text" :data-title-tip="left?.tip || null" data-matter-unread></p>
  <div x-show="loading &amp;&amp; !m" class="m-4 text-base-content/60">Reading the proposition…</div>
    <template x-if="m">
      <div class="flex min-h-0 grow flex-col" data-part="matter-page">
  
        <!-- 1. THE MATTER: one line of facts at any width, then its title and why -->
        <header class="shrink-0 border-b border-base-300 px-4 pt-2.5 pb-2.5 lg:px-6" data-part="matter" data-at="matter">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
            <i x-show="!m.proposition?.animal" class="ph ph-target text-base"></i>
            <span x-show="m.proposition?.animal" class="text-lg leading-none text-base-content" aria-hidden="true" x-text="m.proposition?.animal" data-part="animal"></span>
            <span x-show="m.proposition?.animal_name" class="shrink-0 text-xs text-base-content/55" x-text="m.proposition?.animal_name" data-part="animal-name"></span>
            <span class="shrink-0 font-semibold tabular-nums" data-part="kind"><span class="max-sm:sr-only" x-text="n ? 'Proposition' : 'Proposition'"></span> <span x-text="n || ''"></span></span>
            <span class="badge badge-sm border shrink-0" :class="statusTone().pill" :data-title-tip="statusTone().tip || null" x-text="m.status" data-part="status"></span>
            <span x-show="landing" class="shrink-0 tabular-nums" x-text="monthDay(landing?.at)" data-part="landed"></span>
            <a x-show="!!landing?.href" :href="landing?.href || null" target="_blank" rel="noopener" class="inline-flex shrink-0 cursor-pointer items-center gap-1 font-mono text-xs hover:text-primary" data-part="landing-commit">
              <i class="ph ph-git-commit text-base"></i><span x-text="landing?.sha"></span></a>
            <span x-show="tool" class="shrink-0 text-base leading-none" role="img" :aria-label="tool?.key" :data-title-tip="tool?.tip" x-text="tool?.glyph" data-part="tool"></span>
            <template x-for="t in tags" :key="t.word">
              <span class="badge badge-sm badge-ghost border shrink-0" :data-title-tip="t.tip" x-text="t.word" data-part="pair" data-at="matter-category"></span>
            </template>
            <i x-show="m.drafted" class="ph ph-scribble-loop text-base" role="img" aria-label="Drafted" data-part="drafted"
               data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
            <span class="grow"></span>
            <span x-show="!landing" class="shrink-0 text-xs tabular-nums" :data-title-tip="'Updated ' + shortDate(m.updated)"><span class="max-sm:sr-only">updated</span> <span x-text="monthDay(m.updated)"></span></span>
            <a x-show="opts.appLink" :href="appHref" class="cursor-pointer hover:text-primary" aria-label="Open this proposition in the app"
               data-title-tip="Open this proposition in the app" data-part="app-link"><i class="ph ph-app-window text-lg"></i></a>
            <a :href="docsHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Its group in the Props view"
               data-title-tip="Its group in the Props view"><i class="ph ph-list-magnifying-glass text-lg"></i></a>
            <a :href="fileHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="The proposition file on GitHub"
               data-title-tip="The proposition file on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
            <a x-show="!!opts.standalone" :href="standaloneHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Open the proposition page in a new tab"
               data-title-tip="Open the proposition page in a new tab" data-part="standalone"><i class="ph ph-arrow-square-out text-lg"></i></a>
            <button x-show="!!opts.onClose" type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                    aria-label="Close the proposition" data-title-tip="Close, back to the propositions" data-part="close"><i class="ph ph-x text-lg"></i></button>
          </div>
          <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight lg:text-2xl" x-text="m.title"></h1>
          <p x-show="m.summary &amp;&amp; m.summary !== m.title" class="mt-0.5 text-base font-medium leading-6 text-base-content/85" x-text="m.summary" data-part="summary"></p>
          <p class="mt-0.5 text-base leading-6 text-base-content/75" x-text="m.why" data-part="why"></p>
          <div x-show="flairs.length" class="-mx-1 mt-1 flex items-center gap-1 overflow-x-auto text-base-content/70 [scrollbar-width:none]" data-part="flairs">
            <template x-for="f in flairs" :key="f.key">
              <button type="button" @click.stop="pane = pane === f.key ? '' : f.key" class="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-field px-2 hover:text-primary"
                      :class="[pane === f.key ? 'bg-base-200 text-primary' : '', f.warn ? 'text-amber-700' : '']" :data-flair="f.key" :data-title-tip="f.label" :aria-label="f.label + ': ' + f.n" :aria-expanded="pane === f.key">
                <i class="ph text-lg" :class="f.icon"></i><span class="font-mono text-sm tabular-nums" x-text="f.n"></span></button>
            </template>
          </div>
        </header>

        <!-- The panel a flair opens, over the documents -->
        <div class="relative z-20" @keydown.escape.window="pane = ''">
          <template x-if="pane && panel">
            <aside x-menu="$root.querySelector('[data-flair=&quot;' + pane + '&quot;]')" class="fixed z-20 flex max-h-[60dvh] w-[34rem] max-w-[calc(100vw-1rem)] flex-col rounded-box border border-base-300 bg-base-100 shadow-lg" data-part="panel"
                   @click.outside="if ($event.target.isConnected && !$event.target.closest('[data-flair], [data-part=standing]')) pane = ''">
              <div class="shrink-0 border-b border-base-200 px-4 py-2 font-semibold" x-text="panel.label"></div>
              <div class="min-h-0 overflow-y-auto overscroll-contain" data-part="panel-body" x-html="panelHtml(panel)"></div>
            </aside>
          </template>
        </div>

        <!-- 2. THE DOCUMENTS (syncList) -->
        <div data-part="list-detail" x-init="$nextTick(() => syncList())">
          <div data-part="rows" role="listbox" aria-label="Documents"></div>
          <div data-part="cards"></div>
        </div>

        <!-- 3. WHERE LANDING STANDS, AND APPROVE -->
        <footer x-show="m.status === 'open' || sent || sendErr" class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-base-300 bg-base-200/50 px-4 py-2 pr-24 lg:pl-6" data-part="approve" data-at="approve">
          <template x-if="approvable.length">
            <button type="button" class="btn btn-sm" :class="armed ? 'btn-warning' : 'btn-primary'" :disabled="busy || !token" @click="approve()" data-matter-approve>
              <i class="ph" :class="busy ? 'ph-circle-notch animate-spin' : armed ? 'ph-warning' : 'ph-check'"></i>
              <span x-text="busy ? 'Approving ' + (at + 1) + '/' + approvable.length : armed ? 'Confirm' : 'Approve ' + window.plural(approvable.reduce((n, d) => n + pending(d).length, 0), 'edit')"></span>
            </button>
          </template>
          <span x-show="approvable.length && !token" class="text-sm text-base-content/60">Save a GitHub token to approve.</span>
          <span x-show="!approvable.length && held.length && m.status === 'open'" class="text-sm text-base-content/60">Every edit already has a recorded decision.</span>
          <button type="button" x-show="held.length && !sent && standing.text" @click="standing.go?.()" class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 text-sm text-amber-700 hover:underline" data-part="standing"><i class="ph text-base" :class="standing.icon"></i><span x-text="standing.text"></span></button>
          <span x-show="sent" class="text-sm text-success" x-text="sent"></span>
          <span x-show="sendErr" class="text-sm text-error" x-text="sendErr"></span>
        </footer>
      </div>
    </template>
</div>`,

    async init() {
      window.mountTemplate(this);
      this.loading = true;
      try { await need(); } catch (e) { this.err = 'Could not load the proposition view: ' + (e?.message || e); this.loading = false; return; }
      if (this.id) await this.open();
    },

    // Drawn first as this device last read it (kits/kept-files.js), and else
    // from the matter's own file and its own releases (Matters.one,
    // DocReleases.some), a few requests in all. The whole store, read at the
    // same time (a cold read is some 200 blobs), then redraws it with what
    // reaches past the matter: the titles of the matters it needs and the
    // releases its edits' needs lead to.
    open(fresh = false) { return window.__job('Proposition', { cause: fresh ? 'refresh' : 'arrival' }, () => this.read(fresh)); },
    async read(fresh) {
      window.Matters.readPairs?.({ token: token() }).then((read) => { this.pairRead = read; if (this.m) this.pairs = window.Matters.pairsOf(this.m, read); });
      this.err = ''; this.loading = true; this.quotes = []; this.quotesRead = false; this.quotesErr = ''; this.asOf = 0;
      if (!fresh) this.m = null;
      let was = null;
      const take = (all, rels) => {
        this.all = all; this.rels = new Map(rels.map((r) => [r.id, r]));
        this.unread = new Map((rels.unread || []).map((u) => [u.id, u.error]));
      };
      const full = window.__job('Propositions: the whole store', { cause: 'read-ahead' }, () => Promise.all([window.Matters.list({ token: token(), fresh }), window.DocReleases.list({ token: token(), fresh })]));
      full.catch(() => {});
      try {
        if (!fresh && window.Matters.kept && window.DocReleases.kept) {
          const [all, rels] = await Promise.all([window.Matters.kept({ token: token() }), window.DocReleases.kept({ token: token() })])
            .catch((e) => { window.__note?.(e, { where: WHERE, why: 'The kept copy is not drawn' }); return []; });
          const id = window.Matters.canon?.(this.id) ?? this.id, m = rels && all?.[0].find((x) => x.id === id);
          if (m) {
            this.id = id; was = all[0].rev + rels[0].rev;
            take(all[0], rels[0]);
            opts.onMeta?.(m);
            this.build(m);
            this.m = m; this.asOf = Math.min(all[1], rels[1]);
            this.loading = false;
          }
        }
        if (!fresh && !was && window.Matters.one && window.DocReleases.some) {
          // Either failing is said by the whole read, which is under way.
          const early = (p) => p.catch((e) => window.__note?.(e, { where: WHERE, why: 'The proposition waits for the whole store' }));
          const m0 = await early(window.Matters.one(this.id, { token: token() }));
          if (m0) {
            this.id = m0.id;   // an old id reads as the proposition's number
            const r0 = await early(window.DocReleases.some((m0.releases || []).map((x) => x.id), { token: token() }));
            if (r0 && !this.m) {
              take([m0], r0);
              opts.onMeta?.(m0);
              this.build(m0);
              this.m = m0;
              this.loading = false;
            }
          }
        }
        const [all, rels] = await full;
        this.id = window.Matters.canon?.(this.id) ?? this.id;
        const m = all.find((x) => x.id === this.id);
        const bad = !m && (all.unread || []).find((u) => u.id === this.id);
        if (bad) throw new Error('The proposition ' + this.id + ' could not be read: ' + bad.error);
        // A page left open answers from the list it read on arrival, which lacks
        // a proposition filed since: read the store again before calling one missing.
        if (!m && !fresh) return await this.read(true);
        if (!m) throw new Error('No proposition ' + this.id + ' in ' + STORE + '.');
        if (!this.m) opts.onMeta?.(m);
        if (was !== all.rev + rels.rev || rels.unread) {
          take(all, rels);
          this.build(m);
          this.m = m;
        }
        this.asOf = 0;
      } catch (e) {
        window.__note?.(e, { where: WHERE, why: this.m ? 'The proposition is not known to be current' : 'No proposition is shown' });
        if (this.m) this.err = 'Could not refresh: ' + window.GH.why(e);
        else this.err = (e?.message || String(e)) + (token() ? '' : ' Save a GitHub token: the propositions are in a private repository.');
      } finally { this.loading = false; }
      if (this.m) await Promise.all([this.checkCode(), this.readQuotes(), this.readNear()]);
    },

    // What of this matter did not read: its category, a matter it needs or one
    // of its holds.
    get left() {
      const own = new Set([...(this.m?.needs || []), ...(this.m?.releases || []).map((x) => x.id)]), of = (us) => [...(us || [])].filter((u) => own.has(u.id));
      return window.GH.leftOut([...(this.pairRead?.unread || []), ...of(this.all.unread), ...of([...this.unread].map(([id, error]) => ({ id, error })))], 'record');
    },
    // Sections 2, 3 and 5 from the matter and its releases.
    build(m) {
      const W = window.WordCounts, M = window.Matters;
      const held = [], history = [], extra = [], code = new Map();
      // The holds a proposition was made from: those still in the old store
      // are closed, and are its history; the rest are its documents.
      const was = (m.proposition?.was?.holds || []).filter((id) => this.rels.has(id)).map((id) => ({ id }));
      for (const x of [...m.releases, ...was]) {
        const r = this.rels.get(x.id);
        if (!r) { history.push({ at: '', id: x.id, icon: 'ph-question text-base-content/50', text: this.unread.has(x.id) ? 'could not be read: ' + this.unread.get(x.id) : 'wording not found' }); continue; }
        const which = M.edits(m, r.id);
        const rows = W.edits(r), covered = which ? rows.filter((e) => which.includes(e.edit)) : rows;
        const last = (r.decisions || []).at(-1);
        const state = (k) => (last?.decisions || []).find((d) => d.edit === k)?.decision || '';
        for (const d of r.decisions || [])
          history.push({ at: d.at, id: r.id, icon: 'ph-gavel text-primary', text: [d.answer || d.decision, d.note].filter(Boolean).join(': ') });
        if (r.closed) history.push({ at: r.closed.at, id: r.id, icon: /replaced/i.test(r.closed.decision) ? 'ph-swap text-base-content/60' : 'ph-check-circle text-success',
                                     text: String(r.closed.note || '').toLowerCase().startsWith(String(r.closed.decision || '').toLowerCase()) ? r.closed.note : [r.closed.decision, r.closed.note].filter(Boolean).join(': ') });
        history.push({ at: r.created, id: r.id, icon: 'ph-pencil-simple-line text-base-content/60', text: 'held by ' + r.session });
        // A closed proposition's documents are those it closed with; a hold
        // another replaced on the way is its history alone.
        const landed = /^released/i.test(r.closed?.decision || ''), over = m.status === 'released' ? landed : m.status === 'dropped' && !!r.proposition;
        if (r.status !== 'held' && !over) continue;
        const a = window.RepoAddress.parse(String(r.file || '')) || {};
        const edits = covered.map((e) => ({ ...e, state: state(e.edit), diff: diffHtml(e.from, e.to) }));
        const sum = (k) => edits.reduce((n, e) => n + e[k], 0);
        held.push({ r, repo: a.repo || '', path: a.path || r.file, href: window.DocReleases.href(r), edits, others: rows.length - covered.length,
                    removed: sum('removed'), added: sum('added'), net: sum('net') });
        if (r.status !== 'held') continue;   // what it needed is on main, or no longer matters
        if (r.pr) this.addCode(code, r.pr, '', 'the release\'s pull request');
        this.closure(r, covered.map((e) => e.edit), code, extra);
      }
      for (const pr of m.proposition?.pulls || []) this.addCode(code, pr, '', 'needed by the proposition');
      this.pairs = M.pairsOf?.(m, this.pairRead) || [];
      this.held = held;
      this.code = [...code.values()];
      this.extra = extra;
      this.history = history.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      this.needs = (m.needs || []).map((id) => {
        const o = this.all.find((x) => x.id === id);
        return { id, title: o?.title || id, status: o?.status || 'unknown', done: o?.status === 'released', href: window.Matters.page({ id }) };
      });
      const L = m.links || {};
      this.links = [
        L.inquiry && { key: 'inquiry', glyph: '🎫', id: L.inquiry, href: window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(L.inquiry)) },
        L.user_call && { key: 'user_call', glyph: '⚖️', id: L.user_call, href: window.RepoAddress.page('user-call.html', '#src=' + STORE + ':user-calls/' + L.user_call + '.json') },
        L.workthread && { key: 'workthread', glyph: '🧵', id: L.workthread, href: window.RepoAddress.app({ view: 'threads', thread: L.workthread }) },
      ].filter(Boolean);
      this.relist(m);
    },

    // ── The list ──────────────────────────────────────────────────────────
    // Other propositions with wording for one of this one's documents: the
    // open ones, then the last few landed. `same`: a passage both rewrite, so
    // the second to land will not find its text.
    neighbors(m) {
      const mine = new Map(this.held.map((d) => [d.repo + ':' + d.path, d])), by = new Map();
      for (const r of this.rels.values()) {
        const id = r.proposition && String(r.proposition.n);
        if (!id || id === m.id) continue;
        const a = window.RepoAddress.parse(String(r.file || '')) || {}, d = mine.get(a.repo + ':' + a.path);
        const landed = r.status !== 'held' && /^released/i.test(r.closed?.decision || '');
        if (!d || !(r.status === 'held' || landed)) continue;
        const x = by.get(id) || { id, at: '', open: false, paths: [] };
        x.open ||= r.status === 'held'; x.at = [x.at, r.closed?.at || r.created || ''].sort().at(-1);
        x.paths.push(a.path);
        by.set(id, x);
      }
      const all = [...by.values()].sort((a, b) => b.open - a.open || b.at.localeCompare(a.at));
      return [...all.filter((x) => x.open), ...all.filter((x) => !x.open).slice(0, 4)];
    },
    // Its documents, then every record the flairs open: { id, kindKey, title,
    // kind, state, tip, href, sub }, `sub` the line under a record's title.
    rows(m) {
      const out = [], had = new Set();
      const add = (kindKey, x) => { if (!had.has(x.id)) { had.add(x.id); out.push({ kindKey, ...x }); } };
      const prop = (id) => this.all.find((x) => x.id === id);
      const propRow = (id, o = {}) => {
        const p = prop(id);
        return { id: 'prop:' + id, glyph: p?.proposition?.animal || '', icon: 'ph-target', title: p?.title || 'Proposition ' + id, kind: 'Proposition ' + id,
                 href: window.Matters.page({ id }), sub: p?.summary || p?.why || '', state: p?.status === 'released' ? 'done' : p?.status === 'dropped' ? 'off' : 'pending',
                 tip: { released: 'Landed', dropped: 'Dropped', open: 'Open' }[p?.status] || '', ...o.put };
      };
      for (const d of this.held) add('doc', { id: 'doc:' + d.r.id, doc: d, ...docName(d.path), href: window.RepoAddress.github.blob(d.repo, 'main', d.path) });

      for (const x of this.needs) add('needs', propRow(x.id));
      const prRow = (repo, no, o = {}) => {
        const p = this.near.pulls[repo + '#' + no];
        return { id: 'pr:' + repo + '#' + no, icon: 'ph-git-pull-request', title: p?.title || repo.split('/').pop() + '#' + no, kind: repo.split('/').pop() + '#' + no,
                 ref: repo.split('/').pop() + '#' + no, sub: repo.split('/').pop() + '#' + no, href: window.RepoAddress.github.pull(repo, no),
                 state: !p ? '' : p.state === 'merged' ? 'done' : p.state === 'closed' ? 'off' : 'pending', tip: p?.state || '', ...o };
      };
      for (const c of this.code) {
        const o = { state: c.state === 'on main' ? 'done' : c.state ? 'pending' : '', tip: c.state || 'Checking', sub: [c.pr && c.pr[1].split('/').pop() + '#' + c.pr[2], c.path, c.via].filter(Boolean).join(' · ') };
        if (c.pr) add('needs', prRow(c.pr[1], c.pr[2], o));
        else add('needs', { id: 'code:' + c.code + c.path, icon: 'ph-git-branch', title: c.br?.[2] || c.code, kind: 'Branch', href: c.href, ...o });
      }
      for (const x of this.extra) add('needs', { id: 'edit:' + x.rid + '#' + x.edit, icon: 'ph-git-diff', title: 'Edit ' + x.edit + ' of ' + x.rid, kind: 'Edit', state: 'pending', sub: 'Needed by ' + x.via });

      for (const o of this.all) if ((o.needs || []).includes(m.id) && o.status === 'open') add('props', propRow(o.id, { put: { sub: 'Waits on this one' } }));
      const L = m.links || {}, seen = this.near.back;
      const inquiries = [...new Set([L.inquiry, ...seen.filter((b) => b.k === 'inquiry').map((b) => b.s.split('/').pop().replace(/\.(?:md|json)$/, ''))].filter(Boolean))];
      for (const id of inquiries) {
        const r = this.near.records[id], b = seen.find((x) => x.k === 'inquiry' && x.s.split('/').pop().replace(/\.(?:md|json)$/, '') === id);
        add('inquiry', { id: 'inq:' + id, icon: 'ph-seal-question', title: r?.title || b?.l || id, kind: 'Inquiry', state: inquiryState(r?.status || ''), tip: r?.status || '',
          href: window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(id)), sub: r?.next ? 'Next: ' + r.next : r?.goal || b?.c || '' });
      }
      const call = (id, title, src) => add('call', { id: 'call:' + id, icon: 'ph-scales', title: title || id, kind: 'User call', state: /closed\//.test(src) ? 'done' : 'pending', tip: /closed\//.test(src) ? 'Closed' : 'Open',
        href: window.RepoAddress.page('user-call.html', '#src=' + STORE + ':' + src) });
      for (const b of seen) if (b.k === 'user-call') call(b.s.split('/').pop().replace(/\.json$/, ''), b.l, b.s.replace(/^[\w.-]+:/, ''));
      if (L.user_call) call(L.user_call, '', 'user-calls/' + L.user_call + '.json');
      for (const t of this.near.threads) add('thread', { id: 'thr:' + t.id, icon: 'ph-git-commit', title: t.title, kind: 'Work thread', state: /^(done|closed|landed)$/.test(t.state) ? 'done' : 'pending', tip: t.state,
        href: window.RepoAddress.app({ view: 'threads', thread: t.id }), sub: t.next ? 'Next: ' + t.next : t.goal || '' });
      for (const ref of this.pullRefs(m)) add('pr', prRow(...ref));
      for (const b of seen) if (!['inquiry', 'user-call'].includes(b.k)) add('ref', { id: 'ref:' + b.s, icon: 'ph-file-text', title: b.l || b.s.replace(/^[\w.-]+:/, ''), kind: 'Mentioned in', href: b.u, sub: b.c || b.s });
      for (const p of this.pageRefs()) add('page', { id: 'page:' + p.href, icon: 'ph-browser', kind: 'Page', ...p });
      for (const s of m.sessions || []) add('session', { id: 'ses:' + s, icon: 'ph-chat-circle', title: this.near.titles[s] || s, kind: 'Session', href: window.RepoAddress.session(s) });
      for (const x of this.neighbors(m)) add('props', propRow(x.id, { put: { sub: [...new Set(x.paths)].map((p) => docName(p).title).join(', ') } }));

      return out;
    },
    // The hub's pages a reader can open to see what the change is about: each
    // page and app view its wording names, and the program whose charter it
    // edits. A page that draws whichever record its address names is a link to
    // that record, not a subject, and is left out.
    pageRefs() {
      const got = new Map(), named = (s) => s[0].toUpperCase() + s.slice(1).replace(/-/g, ' ');
      const put = (href, title, sub) => { if (!got.has(href)) got.set(href, { href, title, sub }); };
      const program = (name, sub) => put(window.RepoAddress.app({ view: 'program', program: name }), named(name) + ' program', sub);
      for (const d of this.held) {
        const own = d.repo === 'mehrlander/web-tools', by = 'Named in ' + docName(d.path).title;
        const charter = d.path.match(/^programs\/([\w-]+)\/README\.md$/);
        if (charter && d.repo === STORE) program(charter[1], 'Its charter is ' + d.path);
        const text = [d.r.content, ...d.edits.map((e) => e.to)].filter(Boolean).join('\n');
        for (const x of text.matchAll(/([\w.:/-]*?)(?:pages\/([\w-]+)\.html|app\/\?view=([\w-]+)((?:&[\w-]+=[\w-]+)*))/g)) {
          if (/:\/\//.test(x[1]) ? !/\/web-tools\//.test(x[1]) : !own) continue;
          const q = new URLSearchParams(x[4] || '');
          if (x[2]) { if (!RECORD_PAGES.has(x[2])) put(window.RepoAddress.page(x[2] + '.html'), named(x[2]), by); }
          else if (x[3] === 'program') { if (q.get('program')) program(q.get('program'), by); }
          else put(window.RepoAddress.app({ view: x[3], ...(q.get('tab') ? { tab: q.get('tab') } : {}) }), named(x[3]) + ' view' + (q.get('tab') ? ', ' + named(q.get('tab')) + ' tab' : ''), by);
        }
      }
      return [...got.values()].slice(0, 8);
    },
    // Pull requests its reason or its edits' reasons name, past those it needs.
    pullRefs(m) {
      const got = new Map(), text = [m.why, ...this.held.map((d) => [d.r.why, d.r.about, d.r.pr].flat().join(' '))].join(' ');
      for (const x of text.matchAll(/(?:([\w.-]+)\/)?\b([a-z][\w.-]*)#(\d+)\b/g)) got.set(x[2] + '#' + x[3], [(x[1] || STORE.split('/')[0]) + '/' + x[2], x[3]]);
      return [...got.values()].slice(0, 6);
    },
    relist(m = this.m) {
      if (!m) return;
      this.items = this.rows(m);
      if (!this.docs.some((x) => x.id === this.sel)) this.sel = this.docs[0]?.id || '';
      this.$nextTick?.(() => this.syncList());
    },
    syncList() {
      const root = this.$root?.querySelector?.('[data-part=list-detail]');
      if (!root || !window.linkedSwiper) return;
      const list = root.querySelector('[data-part=rows]'), detail = root.querySelector('[data-part=cards]');
      const item = (id) => this.items.find((x) => x.id === id), html = this.listHtml();
      if (this._root === root && html === this._html) return;
      this._html = html;
      list.innerHTML = html;
      // One document needs no list: its card is the page.
      const alone = this.docs.length < 2;
      if (this._root === root && this._alone === alone) { this._sw.mount(); return; }
      this._sw?.destroy(); this._root = root; this._alone = alone;
      list.hidden = alone;
      this._sw = window.linkedSwiper.attach({
        root, list: alone ? null : list, detail, key: 'item', noun: 'document', ...(alone ? { wide: 'grid-cols-1' } : { dragSplitter: 'matter:list' }), listMax: 'max-h-[34vh]',
        ids: () => this.docs.map((x) => x.id), sel: () => this.sel,
        name: (id) => { const x = item(id); return x && { code: x.dir, title: x.title }; },
        body: (id, el, sub, h) => { const x = item(id); if (!x) return ''; h?.setChrome?.({ actions: this.cardLinks(x) }); this.docCard(x, el, h); },
        onPick: (id) => { this.sel = id; },
      });
      if (alone) detail.classList.remove('rounded-lg', 'border', 'border-base-300');
      this._sw.mount();
    },
    listHtml() {
      return this.docs.map((x) => {
        const d = x.doc, decided = d.r.status === 'held' && !this.pending(d).length;
        return '<div data-item="' + esc(x.id) + '" data-part="doc" role="option" tabindex="-1" class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-4 py-2 last:border-0 hover:bg-base-200/60 aria-selected:bg-primary/10">'
          + '<span class="inline-flex shrink-0 text-base" role="img" aria-label="' + esc(d.repo) + '">' + this.repoMark(d.repo) + '</span>'
          + '<span class="flex min-w-0 flex-1 items-baseline gap-2"><span class="min-w-0 truncate text-base">' + esc(x.title) + '</span>'
          + (x.dir ? '<span class="min-w-0 shrink-[3] truncate text-sm text-base-content/50">' + esc(x.dir) + '</span>' : '') + '</span>'
          + (d.r.new ? '<span class="badge badge-ghost badge-sm shrink-0">new</span>' : '')
          + (decided ? '<i class="ph ph-gavel shrink-0 text-base text-emerald-600" role="img" aria-label="Decided" data-title-tip="Decided"></i>' : '')
          + '<span class="shrink-0 font-mono text-xs tabular-nums" ><span class="text-error">−' + d.removed + '</span> <span class="text-success">+' + d.added + '</span> words</span></div>';
      }).join('');
    },
    // The records behind a flair, each a link with where it stands and one
    // line about it; history as dated lines, after the owner's words.
    panelHtml(f) {
      if (f.key === 'history') return '<div class="px-4 py-3">' + this.quotes.map((q) => '<blockquote class="mb-3 border-l-4 border-primary/40 pl-3 text-base leading-7" data-part="quote">' + esc(q.text) + '</blockquote>').join('')
        + (this.quotesErr ? '<p class="mb-3 text-sm text-error" data-part="quotes-unread">' + esc(this.quotesErr) + '</p>' : '')
        + '<ol class="flex flex-col gap-2">' + this.history.map((h) => '<li class="flex items-baseline gap-2" data-part="event">' + (this.history.some((x) => x.at) ? '<span class="w-12 shrink-0 font-mono text-xs tabular-nums text-base-content/60">' + esc(this.monthDay(h.at)) + '</span>' : '')
          + '<i class="ph shrink-0 self-center ' + h.icon + '"></i><span class="min-w-0 break-words"><span class="font-mono text-sm">' + esc(h.id) + '</span> <span class="text-base-content/70">' + esc(h.text) + '</span></span></li>').join('') + '</ol></div>';
      return f.list.map((x) => {
        const s = STATE[x.state], tag = x.href ? 'a' : 'div';
        return '<' + tag + (x.href ? ' href="' + esc(x.href) + '" target="_blank" rel="noopener"' : '') + ' data-item="' + esc(x.id) + '" data-part="record" class="block border-b border-base-200 px-4 py-2.5 last:border-0' + (x.href ? ' cursor-pointer hover:bg-base-200/60' : '') + '">'
          + '<span class="flex items-start gap-2 text-base leading-6">' + (x.glyph ? '<span class="shrink-0" aria-hidden="true">' + esc(x.glyph) + '</span>' : '') + '<span class="min-w-0 flex-1 break-words">' + esc(x.title) + '</span>'
          + (s ? '<span class="inline-flex shrink-0 items-center gap-1 text-sm leading-6 ' + s.cls + '"><i class="ph ' + s.icon + ' text-base"></i>' + esc(String(x.tip).toLowerCase()) + '</span>' : '') + '</span>'
          + (x.sub ? '<span class="mt-0.5 line-clamp-2 break-words text-sm leading-5 text-base-content/60">' + esc(x.sub) + '</span>' : '') + '</' + tag + '>';
      }).join('');
    },
    cardLinks(x) {
      return [...(this.m?.status === 'open' ? [[x.doc.href, 'ph-list-checks', 'Decide edit by edit in the Props view']] : []), [x.href, 'ph-github-logo', 'The document on GitHub']].map(([href, icon, tip]) => {
        const a = document.createElement('a');
        a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.className = 'btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary';
        a.setAttribute('aria-label', tip); a.dataset.titleTip = tip; a.innerHTML = '<i class="ph ' + icon + ' text-lg"></i>';
        return a;
      });
    },
    // A document's card: the document with its edits marked in place, or, for a
    // new document, one no reader can place and a file that is not Markdown,
    // the edits alone. A CSV file reads as the cells its edits change.
    docCard(x, el, h) {
      const d = x.doc, csv = /\.csv$/i.test(d.path);
      if (d.r.new || !(csv || /\.md$/i.test(d.path)) || !d.repo || !window.gh?.load) return this.editsCard(x, el);
      el.innerHTML = '<p class="text-sm text-base-content/60" data-part="reading">Reading the document…</p>';
      (csv ? this.drawCells(x, el) : this.drawWhole(x, el, h)).catch((e) => {
        window.__note?.(e, { where: WHERE, why: 'The edits are shown without their document' });
        if (el.isConnected) this.editsCard(x, el, 'Only the edited passages: ' + (e?.unplaced ? e.message : 'the document did not read, ' + window.GH.why(e)) + '.');
      });
    },
    // The document's text without and with this proposition's edits, { was, now }.
    // An open hold is placed on main as it reads today, else on the version it
    // was written against. A closed one is placed on that version, else its
    // edits are taken back out of main, which holds them once it has landed.
    texts(d) {
      const kept = this._texts ||= new Map(), key = d.r.id + ':' + (d.r.base_blob_sha || '');
      if (!kept.has(key)) {
        const p = (async () => {
          if (!window.CallAnswer) await window.gh.load('kits/call-answer.js');
          const gh = new window.GH({ token: token(), repo: d.repo, ref: 'main' }), sha = d.r.base_blob_sha;
          const main = async () => (await gh.get(d.path)).text;
          const blob = async () => gh.decode((await gh.req('/repos/' + d.repo + '/git/blobs/' + sha)).content);
          const held = d.r.status === 'held', back = d.edits.map((e) => ({ from: e.to, to: e.from }));
          for (const [read, undo] of [...(held ? [[main]] : []), ...(sha ? [[blob]] : []), ...(held ? [] : [[main, true]])]) {
            const text = await window.GH.found(read());
            if (text == null) continue;
            const { text: other, status } = window.CallAnswer.stage(text, undo ? back : d.edits);
            if (status.every((s) => s === 'staged')) return undo ? { was: other, now: text } : { was: text, now: other };
          }
          throw Object.assign(new Error('the document no longer holds the text they replace'), { unplaced: true });
        })();
        kept.set(key, p);
        p.catch(() => kept.delete(key));
      }
      return kept.get(key);
    },
    // The whole document, opened at its first change (mdDiff.redline). The head
    // row steps between the changes.
    async drawWhole(x, el, h) {
      const d = x.doc, { was, now } = await this.texts(d);
      if (!window.mdDiff) await window.gh.load('kits/md-diff.js');
      if (!window.GuideRender) await window.gh.load('kits/guide-render.js');
      const cut = (t) => { const f = t.match(/^---\r?\n[\s\S]*?\n---\r?\n/)?.[0] || ''; return [f, t.slice(f.length)]; };
      const [frontWas, bodyWas] = cut(was), [frontNow, bodyNow] = cut(now);
      const box = document.createElement('div'), body = document.createElement('div');
      box.dataset.card = x.id; box.dataset.part = 'whole'; box.dataset.at = 'edits';
      body.className = window.GuideRender.bodyClass() + ' min-w-0 px-4';
      const said = this.saidLine(d);
      if (said) {
        const p = document.createElement('p');
        p.className = 'mb-3 px-4 text-sm text-base-content/60'; p.dataset.part = 'said'; p.textContent = said;
        box.append(p);
      }
      let front = null;
      if (frontWas !== frontNow) {
        front = await window.mdDiff.inline(frontWas, frontNow);
        front.dataset.part = 'front';
        front.classList.add('mb-4', 'border-b', 'border-base-200', 'px-4', 'pb-4');
        box.append(front);
      }
      box.append(body);
      if (!el.isConnected) return;
      el.replaceChildren(box);
      const r = await window.mdDiff.redline(body, bodyWas, bodyNow);
      this.linkHeld(body, d);
      await this.markStories(body, d, r.marks, front).catch((e) => window.__note?.(e, { where: WHERE, why: 'The edits show no backstory' }));
      // Scrolled by the card's own body: scrollIntoView would also carry the
      // strip across to a card that is not the one shown.
      const pane = el.closest('.overflow-y-auto');
      const to = (i) => {
        r.set(i);
        const m = r.marks[i];
        if (pane && m) pane.scrollTop += m.getBoundingClientRect().top - pane.getBoundingClientRect().top - Math.max(24, (pane.clientHeight - m.offsetHeight) / 3);
      };
      if (r.count && frontWas === frontNow) to(0);
      const n = r.count;
      if (n > 1) h?.setChrome?.({ actions: [this.stepper(n, () => r.at, to), ...this.cardLinks(x)] });
    },
    // The cells a CSV's edits change (kits/csv-edits.js). Each edit's reason is
    // printed where there are several; one edit's is the head's.
    async drawCells(x, el) {
      const d = x.doc, { was } = await this.texts(d).catch(async (err) => {
        // Main has moved past the edits: their own rows under main's headings.
        const got = await window.GH.found(new window.GH({ token: token(), repo: d.repo, ref: 'main' }).get(d.path));
        if (!got) throw err;
        return { was: got.text };
      });
      for (const [name, kit] of [['Csv', 'csv'], ['CsvEdits', 'csv-edits'], ['HeldEdits', 'held-edits']]) if (!window[name]) await window.gh.load('kits/' + kit + '.js');
      const rows = window.CsvEdits.rows(was, d.edits);
      if (!el.isConnected) return;
      if (!rows.length) return this.editsCard(x, el);
      const said = this.saidLine(d), box = document.createElement('div'), list = document.createElement('div');
      box.dataset.card = x.id; box.dataset.part = 'cells'; box.dataset.at = 'edits';
      if (said) {
        const p = document.createElement('p');
        p.className = 'pb-3 text-sm text-base-content/60'; p.dataset.part = 'said'; p.textContent = said;
        box.append(p);
      }
      list.className = 'divide-y divide-base-200';
      box.append(list);
      window.CsvEdits.draw(list, rows, { reason: (i) => (d.edits.length > 1 ? d.r.edits?.[d.edits[i].edit - 1]?.why : ''),
        story: (b, i) => window.HeldEdits.story(b, this.storyOf(d), d.edits[i].edit - 1) });
      el.replaceChildren(box);
    },
    // What kits/held-edits.js's backstory reads of a document: its hold, less
    // the proposition, whose page this is.
    storyOf(d) { return { edits: d.r.edits, question: d.r.question || d.r.summary, why: d.r.why, session: d.r.session, created: d.r.created }; },
    // A backstory button ahead of the first change each edit makes. An edit's
    // change is the first changed block whose text, on the side the block
    // shows, lies in the edit's or holds it. An edit with no such block is the
    // front matter's, drawn above the document.
    async markStories(body, d, marks, front) {
      if (!window.HeldEdits) await window.gh.load('kits/held-edits.js');
      const BLOCKS = 'li,tr,p,h1,h2,h3,h4,h5,h6,pre,blockquote', flat = (t) => String(t || '').replace(/\s+/g, '');
      const text = (md) => { const t = document.createElement('template'); t.innerHTML = window.GuideRender.render(String(md || ''), {}).html; return flat(t.content.textContent); };
      // A block's own words, less those of the blocks inside it.
      const own = (el, tag) => {
        const c = el.cloneNode(true);
        for (const n of c.querySelectorAll(tag + ',' + BLOCKS + ',ul,ol')) if (n.matches(tag) || (!el.matches('tr') && !n.matches('p'))) n.remove();
        return flat(c.textContent);
      };
      const changed = [...new Set(marks.flatMap((m) => {
        const all = [m.closest(BLOCKS), ...m.querySelectorAll(BLOCKS)].filter(Boolean);
        return all.filter((el) => !el.querySelector('p') && (el.closest('[data-md-redline=added],[data-md-redline=removed],[data-md-redline-row=added],[data-md-redline-row=removed]') || el.querySelector('ins,del')));
      }))].map((el) => { const gone = !!el.closest('[data-md-redline=removed],[data-md-redline-row=removed]');
        return { el, gone, now: gone ? '' : own(el, 'del'), was: own(el, 'ins') }; }).filter((x) => x.now || x.was);
      const has = (a, b) => !!a && !!b && (a.includes(b) || b.includes(a)), story = this.storyOf(d), taken = new Set();
      const button = (e, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.act = 'story'; b.setAttribute('aria-label', 'Backstory of edit ' + (i + 1));
        b.className = 'mr-1 inline-flex cursor-pointer align-[-0.15em] text-lg text-base-content/50 hover:text-primary aria-expanded:text-primary';
        b.innerHTML = '<i class="ph ph-clock-counter-clockwise"></i>';
        window.HeldEdits.story(b, story, e.edit - 1, { into: body.parentElement });
        return b;
      };
      d.edits.forEach((e, i) => {
        const raw = d.r.edits?.[e.edit - 1] || e, to = text(raw.to), from = text(raw.from);
        const fits = changed.filter((x) => (x.now && has(to, x.now)) || (x.was && has(from, x.was)));
        const at = fits.find((x) => !taken.has(x.el)) || fits[0];
        if (!at) { (front?.querySelector(BLOCKS) || front)?.prepend(button(e, i)); return; }
        taken.add(at.el);
        (at.el.matches('tr') ? at.el.querySelector('td,th') || at.el : at.el).prepend(button(e, i));
      });
    },
    // The edits already decided, and the count this proposition does not cover.
    saidLine(d) {
      return [...d.edits.filter((e) => e.state && e.state !== 'open').map((e) => 'Edit ' + e.edit + ' ' + e.state), ...(d.others ? [this.othersLine(d)] : [])]
        .map((t) => t + '. ').join('').trim();
    },
    othersLine(d) { return window.plural(d.others, 'more edit') + ' of this release under other propositions'; },
    // "2 of 5" between a previous and a next button.
    stepper(n, at, to) {
      const box = document.createElement('span'), where = document.createElement('span');
      box.className = 'inline-flex flex-none items-center'; box.dataset.part = 'changes'; box.dataset.at = 'changes';
      where.className = 'text-center font-mono text-xs tabular-nums text-base-content/60'; where.style.minWidth = String(n).length * 2 + 4 + 'ch';
      const say = () => { where.textContent = at() + 1 + ' of ' + n; };
      const button = (d, icon, tip) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary';
        b.setAttribute('aria-label', tip); b.dataset.titleTip = tip; b.innerHTML = '<i class="ph ' + icon + ' text-lg"></i>';
        b.addEventListener('click', () => { to((Math.max(at(), d < 0 ? 0 : -1) + d + n) % n); say(); });
        return b;
      };
      say();
      box.append(button(-1, 'ph-caret-up', 'Previous change'), where, button(1, 'ph-caret-down', 'Next change'));
      return box;
    },
    // A document's edits alone, each as the Props view reads it (drawEdit),
    // under a line saying why where the document was wanted.
    editsCard(x, el, why = '') {
      const d = x.doc, box = document.createElement('div');
      box.dataset.card = x.id;
      box.innerHTML = (why ? '<p class="mb-2 text-sm text-base-content/60" data-part="passages-only">' + esc(why) + '</p>' : '')
        + (d.others ? '<p class="mb-2 text-sm text-base-content/60">' + esc(this.othersLine(d)) + '</p>' : '')
        + '<ol class="flex flex-col gap-4" data-part="edits" data-at="edits"></ol>';
      const ol = box.querySelector('ol');
      for (const e of d.edits) {
        const li = document.createElement('li');
        li.dataset.part = 'edit'; li.className = 'min-w-0';
        li.innerHTML = (d.edits.length > 1 || e.state ? '<div class="flex items-baseline gap-2 font-mono text-xs tabular-nums text-base-content/60"><span class="font-semibold">' + e.edit + '</span><span class="text-error">−' + e.removed + '</span><span class="text-success">+' + e.added + '</span><span>words</span>'
          + (e.state ? '<span class="badge badge-sm border ' + (e.state === 'confirmed' ? 'badge-success badge-soft' : 'badge-ghost') + '">' + esc(e.state) + '</span>' : '') + '</div>' : '')
          + '<div class="mt-0.5 min-w-0 text-base leading-7 break-words" data-part="edit-text"></div>';
        ol.append(li);
      }
      el.replaceChildren(box);
      [...ol.children].forEach((li, i) => this.drawEdit(li.querySelector('[data-part=edit-text]'), d, d.edits[i]));
    },
    // The records past the store. Each part that does not read is left out and
    // noted; the page stands without it.
    async readNear() {
      const m = this.m;
      if (!m || !token() || !window.gh?.load) return;
      const at = (ref) => new window.GH({ token: token(), repo: STORE, ref });
      const part = async (why, f) => { try { await f(); } catch (e) { window.__note?.(e, { where: WHERE, why }); } if (this.m?.id === m.id) this.relist(); };
      const near = this.near = { back: [], threads: [], titles: {}, records: {}, pulls: {} };
      const records = async () => {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        return window.InquiryRecords;
      };
      await part('What links to the proposition is not shown', async () => {
        const got = this.n && await window.GH.found(at('main').get(BACKLINKS));
        // A record that names many propositions is a list of them, not about this one.
        const all = got ? JSON.parse(got.text).targets || {} : {}, many = {};
        for (const list of Object.values(all)) for (const k of new Set(list.map((b) => b.s))) many[k] = (many[k] || 0) + 1;
        near.back = (all[this.n] || []).filter((b) => many[b.s] <= 12);
      });
      const ids = [m.links?.inquiry, ...near.back.filter((b) => b.k === 'inquiry').map((b) => b.s.split('/').pop().replace(/\.(?:md|json)$/, ''))].filter(Boolean);
      await Promise.all([
        part('Related inquiries show no status', async () => {
          const R = await records();
          const { got } = await window.GH.readEach([...new Set(ids)].slice(0, 10), async (id) => {
            const r = R.read((await R.get(at('main'), id)).text);
            return [id, { title: r.title || id, status: r.status || '', goal: R.plain(r.goal || ''), next: R.plain(r.next?.next || '') }];
          }, { where: WHERE, what: 'related inquiry' });
          near.records = Object.fromEntries(got);
        }),
        part('Work threads are not shown', async () => {
          const R = await records();
          const got = await window.GH.found(at('background').get(R.WORKTHREADS)), list = got ? JSON.parse(got.text).workthreads || [] : [];
          const prs = new Set([...this.code.map((c) => c.code), ...this.pullRefs(m).map(([r, n]) => r + '#' + n)]);
          const says = this.n && new RegExp('\\bproposition ' + this.n + '\\b(?!-)', 'i');
          near.threads = list.filter((t) => t && t.id && t.title && (t.id === m.links?.workthread || (m.links?.inquiry && (t.inquiries || []).includes(m.links.inquiry))
            || (t.prs || []).some((p) => prs.has(p.ref)) || (says && says.test(JSON.stringify(t))))).slice(0, 6);
        }),
        part('Sessions have no name', async () => { near.titles = (await (await records()).sessions(STORE)).titles || {}; }),
        part('Pull requests show no title', async () => {
          if (!window.Pulls) await window.gh.load('kits/pulls.js');
          const refs = [...this.code.filter((c) => c.pr).map((c) => [c.pr[1], c.pr[2]]), ...this.pullRefs(m)];
          const { got } = await window.GH.readEach(refs, async ([r, n]) => [r + '#' + n, await window.Pulls.state(r, n, token())], { where: WHERE, what: 'pull request', id: ([r, n]) => r + '#' + n });
          near.pulls = Object.fromEntries(got);
        }),
      ]);
    },

    // doc-hold.py closure's walk: each covered edit's needs, followed into
    // other edits and releases; code collected, edits outside the matter
    // listed.
    closure(r, ks, code, extra) {
      const seen = new Set(ks.map((k) => r.id + '#' + k)), queue = ks.map((k) => [r, k]);
      while (queue.length) {
        const [src, k] = queue.shift();
        for (const n of src?.edits?.[k - 1]?.needs || []) {
          const name = 'E' + k + (src.id === r.id ? '' : ' of ' + src.id);
          if (n.code) { this.addCode(code, n.code, n.path || '', 'needed by ' + name); continue; }
          const o = n.call ? this.rels.get(n.call) : src, key = (o?.id || n.call) + '#' + n.edit;
          if (seen.has(key)) continue;
          seen.add(key);
          extra.push({ rid: o?.id || n.call, edit: n.edit, via: name });
          if (o) queue.push([o, n.edit]);
        }
      }
    },
    addCode(code, ref, path, via) {
      const key = ref + ' ' + path;
      if (code.has(key)) { const c = code.get(key); if (!c.via.includes(via)) c.via += ', ' + via; return; }
      const pr = String(ref).match(/^([\w.-]+\/[\w.-]+)#(\d+)$/), br = String(ref).match(/^([\w.-]+\/[\w.-]+)@(.+)$/);
      code.set(key, { code: ref, path, via, state: '', pr, br,
                      href: pr ? window.RepoAddress.github.pull(pr[1], pr[2]) : br ? window.RepoAddress.branch(br[1], br[2]) : '' });
    },
    // On main: a pull request merged, a branch with nothing ahead of main,
    // and the named path present on main.
    async checkCode() {
      const list = this.code;
      await Promise.all(list.map(async (c, i) => {
        let state = 'unknown';
        try {
          const repo = (c.pr || c.br)?.[1];
          const g = new window.GH({ token: token(), repo, ref: 'main' });
          let merged = false;
          if (c.pr) { const p = await g.req('pulls/' + c.pr[2]); merged = !!p.merged_at; state = merged ? 'on main' : p.state === 'closed' ? 'closed unmerged' : p.draft ? 'draft, not on main' : 'open, not on main'; }
          else if (c.br) { const cmp = await g.req('compare/main...' + encodeURIComponent(c.br[2])); merged = !cmp.ahead_by; state = merged ? 'on main' : cmp.ahead_by + ' ahead, not on main'; }
          if (merged && c.path && !await window.GH.found(g.req('contents/' + window.GH.path(c.path) + '?ref=main'))) state = 'merged, path not on main';
        } catch (e) {
          state = e?.status === 404 ? 'not found' : 'unread';
          if (state === 'unread') window.__note?.(e, { where: WHERE, why: 'Whether ' + c.code + ' is on main is not known' });
        }
        if (this.code === list) list[i] = { ...c, state };   // not a matter built again meanwhile
      }));
      this.relist();
    },

    // Owner words that name this matter or one of its releases, from the
    // Decisions of the inquiry it links.
    async readQuotes() {
      const iq = this.m?.links?.inquiry;
      if (!iq) { this.quotesRead = true; return; }
      try {
        const g = new window.GH({ token: token(), repo: STORE, ref: 'main' });
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        const { decisions } = window.InquiryRecords.read((await window.InquiryRecords.get(g, iq)).text);
        const was = this.m.proposition?.was || {};
        const keys = this.n ? [...(was.matters || []), ...(was.holds || [])] : [this.m.id, ...this.m.releases.map((x) => x.id)];
        this.quotes = decisions.map((d) => d.text.trim())
          .filter((b) => b && (keys.some((k) => b.includes(k)) || (this.n && new RegExp('\\bproposition ' + this.n + '\\b', 'i').test(b))) && /[“"]/.test(b))
          .map((b) => ({ where: iq, text: b }));
        this.quotesRead = true;
        this.relist();
      } catch (e) {
        this.quotesErr = 'The owner\'s words could not be read: ' + window.GH.why(e);
        window.__note?.(e, { where: WHERE, why: 'A proposition is shown without the owner\'s words' });
      }
    },

    // The Props view's write path, CallAnswer.releaseCall, once per open
    // hold: this matter's edits confirmed, the others left open.
    async approve() {
      if (!this.armed) { this.armed = true; clearTimeout(this._armT); this._armT = setTimeout(() => { this.armed = false; }, 4000); return; }
      this.armed = false; this.busy = true; this.sent = ''; this.sendErr = '';
      const done = [];
      try {
        if (!window.CallAnswer) await window.gh.load('kits/call-answer.js');
        const list = this.approvable;
        for (this.at = 0; this.at < list.length; this.at++) {
          // This matter's undecided edits confirmed; every other edit left
          // as it stands, which releaseCall carries from the log's last line.
          const d = list[this.at], mine = new Set(this.pending(d).map((e) => e.edit));
          const decisions = d.r.new ? null : (d.r.edits || []).map((_, i) => (mine.has(i + 1) ? 'confirmed' : 'open'));
          await window.CallAnswer.releaseCall(d.r, { token: token(), from: 'the proposition page',
            ...(decisions ? { decisions } : {}), note: 'Approved ' + this.noun + ' ' + this.m.id });
          done.push(d.r.id);
        }
        this.sent = 'Approved in ' + window.plural(done.length, this.n ? 'document' : 'release');
      } catch (e) {
        this.sendErr = 'Not approved' + (done.length ? ' past ' + done.join(', ') : '') + ': ' + (e?.message || e);
      }
      // What was approved is decided now, whether or not the rest was, so the
      // next Approve starts at the first that is not.
      if (done.length) {
        window.UserCalls?.clear?.(); window.DocReleases?.clear?.(); window.Matters?.clear?.();
        await this.open(true);
      }
      this.busy = false;
    },
  }));

  if (window.Alpine?.data) register();
  else document.addEventListener('alpine:init', register);
  window.__matterBriefRegistered = true;
})();
