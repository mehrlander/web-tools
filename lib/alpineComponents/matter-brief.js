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
// A list over, or beside, a strip of cards (kits/linked-swiper.js), one card a
// row, a swipe or a tap moving both. The rows, in groups:
//   Documents   each held document, its edits on the card with words removed,
//               added and net (kits/word-counts.js, doc-hold.py stats's rule)
//   Needs       what must be on main first: propositions, pull requests,
//               branches and other holds' edits, each with where it stands
//   Related     propositions that wait on this one, inquiries, user calls, work
//               threads, pull requests and the sessions that wrote it
//   Same documents  other propositions holding or having landed wording in one
//               of its documents; one that edits the same passage says so
//   Record      its history and the owner's words
// The foot says whether anything it needs is outstanding, and holds Approve.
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
  const diffHtml = (from, to) => window.WordCounts.ops(from, to).map((o) => {
    if (o.op === 'equal') {
      const w = o.a;
      return esc(w.length > 20 ? [...w.slice(0, 8), '…', ...w.slice(-8)].join(' ') : w.join(' '));
    }
    const del = o.a.length ? '<del class="rounded-sm bg-error/10 text-error">' + esc(o.a.join(' ')) + '</del>' : '';
    const ins = o.b.length ? '<ins class="rounded-sm bg-success/15 no-underline">' + esc(o.b.join(' ')) + '</ins>' : '';
    return [del, ins].filter(Boolean).join(' ');
  }).join(' ');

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
    clash: { icon: 'ph-warning', cls: 'text-amber-600' },
    off: { icon: 'ph-minus-circle', cls: 'text-base-content/40' },
  };
  // A document by the name a reader knows it by: a skill by its folder, any
  // other file by its own name, a README with its folder.
  const docName = (path) => {
    const at = String(path || '').split('/'), file = at.pop(), folder = at.at(-1) || '';
    if (file === 'SKILL.md' && folder) return { title: folder, dir: at.slice(0, -1).concat('').join('/') + 'SKILL.md' };
    if (file === 'README.md' && folder) return { title: at.pop() + '/README.md', dir: at.join('/') };
    return { title: file, dir: at.join('/') };
  };
  const inquiryState = (s) => (/^(closed|landed)$/.test(s) ? 'done' : s === 'dropped' ? 'off' : s ? 'pending' : '');
  const cut = (t, n = 700) => { const x = String(t || '').trim(); return x.length > n ? x.slice(0, n).replace(/\s+\S*$/, '') + '…' : x; };

  const register = () => Alpine.data('matterBrief', (opts = {}) => ({
    description: 'Matter view: one documentation matter from matters/, a list of its documents, what it needs and the records related to it, each opening on a card beside or under the list, and the approve control at the foot.',
    opts, id: String(opts.id || '').replace(/\.json$/, ''), err: '', loading: false,
    asOf: 0,   // when what is drawn was last known current, while it may not be
    m: null, all: [], rels: new Map(), unread: new Map(), held: [], needs: [], code: [], extra: [], history: [],
    links: [], items: [], sel: '', _sw: null, _root: null, _html: '', _order: '', near: { back: [], threads: [], titles: {}, records: {}, pulls: {} }, quotes: [], quotesRead: false, quotesErr: '',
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
      } catch (err) { el.innerHTML = e.diff; }
    },
    wrapPath(p) { return String(p || '').split('/').map((x) => esc(x)).join('/<wbr>'); },
    monthDay(s) { const d = new Date(String(s || '')); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
    // Its categories as the words its caption in a reply carries (doc-hold's
    // propositions.py, tags).
    get tags() {
      const has = (f) => this.pairs.find(f);
      return [['rule', has((p) => p.axis === 'prescriptive')], ['new', has((p) => /-new$/.test(p.key))], ['fix', has((p) => /-correct$/.test(p.key))]]
        .filter(([, p]) => p).map(([word, p]) => ({ word, tip: p.tip }));
    },
    // What it needs that is not on main, or an open proposition editing the
    // same passage, in the foot's words.
    get standing() {
      const need = this.items.filter((x) => x.group === 'Needs'), out = need.filter((x) => x.state !== 'done');
      if (out.some((x) => !x.state)) return { icon: 'ph-circle-notch animate-spin', cls: 'text-base-content/60', text: 'Checking what it needs' };
      if (out.length) return { icon: STATE.pending.icon, cls: 'text-amber-700', go: out[0].id, text: 'Waits on ' + window.plural(out.length, 'other change') };
      const clash = this.items.filter((x) => x.state === 'clash');
      if (clash.length) return { icon: STATE.clash.icon, cls: 'text-amber-700', go: clash[0].id, text: 'Overlaps ' + window.plural(clash.length, 'open proposition') };
      return { icon: STATE.done.icon, cls: 'text-base-content/70', text: need.length ? 'What it needs is on main' : 'Waits on nothing' };
    },
    shortDate(s) { return String(s || '').slice(0, 10); },
    statusTone() {
      return { open: { pill: 'badge-info badge-soft text-base-content' }, released: { pill: 'badge-success badge-soft' }, dropped: { pill: 'badge-ghost' } }[this.m?.status] || { pill: 'badge-ghost' };
    },

    template: `
<div class="flex h-full min-h-0 grow flex-col bg-base-100 text-base-content" data-part="matter-view">
  <div x-show="!!opts.onClose &amp;&amp; !m" class="flex justify-end px-4 pt-3 text-base-content/60">
    <button type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
            aria-label="Close the matter" data-title-tip="Close, back to the matters" data-part="close"><i class="ph ph-x text-lg"></i></button>
  </div>
  <div x-show="err" class="m-4 alert alert-warning" x-text="err"></div>
  <p x-show="left" class="mx-4 mt-3 text-sm text-error break-words" x-text="left?.text" :data-title-tip="left?.tip || null" data-matter-unread></p>
  <div x-show="loading &amp;&amp; !m" class="m-4 text-base-content/60">Reading the matter…</div>
    <template x-if="m">
      <div class="flex min-h-0 grow flex-col" data-part="matter-page">
  
        <!-- 1. THE MATTER: one line of facts at any width, then its title and why -->
        <header class="shrink-0 border-b border-base-300 px-4 pt-2.5 pb-2.5 lg:px-6" data-part="matter" data-at="matter">
          <div class="flex items-center gap-x-2 text-sm text-base-content/60">
            <i x-show="!m.proposition?.animal" class="ph ph-target text-base"></i>
            <span x-show="m.proposition?.animal" class="text-lg leading-none text-base-content" aria-hidden="true" x-text="m.proposition?.animal" data-part="animal"></span>
            <span class="shrink-0 font-semibold tabular-nums" data-part="kind"><span class="max-sm:sr-only" x-text="n ? 'Proposition' : 'Matter'"></span> <span x-text="n || ''"></span></span>
            <span class="badge badge-sm border shrink-0" :class="statusTone().pill" x-text="m.status" data-part="status"></span>
            <template x-for="t in tags" :key="t.word">
              <span class="badge badge-sm badge-ghost border shrink-0" :data-title-tip="t.tip" x-text="t.word" data-part="pair" data-at="matter-category"></span>
            </template>
            <i x-show="m.drafted" class="ph ph-scribble-loop text-base" role="img" aria-label="Drafted" data-part="drafted"
               data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
            <span class="grow"></span>
            <span class="shrink-0 font-mono text-xs tabular-nums" x-text="monthDay(m.updated)" :data-title-tip="'Updated ' + shortDate(m.updated)"></span>
            <a x-show="opts.appLink" :href="appHref" class="cursor-pointer hover:text-primary" aria-label="Open this matter in the app"
               data-title-tip="Open this matter in the app" data-part="app-link"><i class="ph ph-app-window text-lg"></i></a>
            <a :href="docsHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Its group in the Props view"
               data-title-tip="Its group in the Props view"><i class="ph ph-list-magnifying-glass text-lg"></i></a>
            <a :href="fileHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="The matter file on GitHub"
               data-title-tip="The matter file on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
            <a x-show="!!opts.standalone" :href="standaloneHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Open the matter page in a new tab"
               data-title-tip="Open the matter page in a new tab" data-part="standalone"><i class="ph ph-arrow-square-out text-lg"></i></a>
            <button x-show="!!opts.onClose" type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                    aria-label="Close the matter" data-title-tip="Close, back to the matters" data-part="close"><i class="ph ph-x text-lg"></i></button>
          </div>
          <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight lg:text-2xl" x-text="m.title"></h1>
          <p class="mt-0.5 text-base leading-6 text-base-content/75" x-text="m.why" data-part="why"></p>
        </header>

        <!-- 2. THE LIST AND ITS CARDS (syncList) -->
        <div data-part="list-detail" x-init="$nextTick(() => syncList())">
          <div data-part="rows" role="listbox" aria-label="Documents, needs and related records"></div>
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
          <button type="button" x-show="held.length && !sent" @click="standing.go && _sw?.pick(standing.go)" :disabled="!standing.go" class="inline-flex min-w-0 items-center gap-1.5 text-sm" :class="standing.cls + (standing.go ? ' cursor-pointer hover:underline' : '')" data-part="standing"><i class="ph text-base" :class="standing.icon"></i><span x-text="standing.text"></span></button>
          <span x-show="sent" class="text-sm text-success" x-text="sent"></span>
          <span x-show="sendErr" class="text-sm text-error" x-text="sendErr"></span>
        </footer>
      </div>
    </template>
</div>`,

    async init() {
      window.mountTemplate(this);
      this.loading = true;
      try { await need(); } catch (e) { this.err = 'Could not load the matter view: ' + (e?.message || e); this.loading = false; return; }
      if (this.id) await this.open();
    },

    // Drawn first as this device last read it (kits/kept-files.js), and else
    // from the matter's own file and its own releases (Matters.one,
    // DocReleases.some), a few requests in all. The whole store, read at the
    // same time (a cold read is some 200 blobs), then redraws it with what
    // reaches past the matter: the titles of the matters it needs and the
    // releases its edits' needs lead to.
    open(fresh = false) { return window.__job('Matter', { cause: fresh ? 'refresh' : 'arrival' }, () => this.read(fresh)); },
    async read(fresh) {
      window.Matters.readPairs?.({ token: token() }).then((read) => { this.pairRead = read; if (this.m) this.pairs = window.Matters.pairsOf(this.m, read); });
      this.err = ''; this.loading = true; this.quotes = []; this.quotesRead = false; this.quotesErr = ''; this.asOf = 0;
      if (!fresh) this.m = null;
      let was = null;
      const take = (all, rels) => {
        this.all = all; this.rels = new Map(rels.map((r) => [r.id, r]));
        this.unread = new Map((rels.unread || []).map((u) => [u.id, u.error]));
      };
      const full = Promise.all([window.Matters.list({ token: token(), fresh }), window.DocReleases.list({ token: token(), fresh })]);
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
          const early = (p) => p.catch((e) => window.__note?.(e, { where: WHERE, why: 'The matter waits for the whole store' }));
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
        if (bad) throw new Error('The matter ' + this.id + ' could not be read: ' + bad.error);
        if (!m) throw new Error('No matter ' + this.id + ' in ' + STORE + ' matters/.');
        if (!this.m) opts.onMeta?.(m);
        if (was !== all.rev + rels.rev || rels.unread) {
          take(all, rels);
          this.build(m);
          this.m = m;
        }
        this.asOf = 0;
      } catch (e) {
        window.__note?.(e, { where: WHERE, why: this.m ? 'The matter is not known to be current' : 'No matter is shown' });
        if (this.m) this.err = 'Could not refresh: ' + window.GH.why(e);
        else this.err = (e?.message || String(e)) + (token() ? '' : ' Save a GitHub token: the matters are in a private repository.');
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
        if (!r) { history.push({ at: '', id: x.id, icon: 'ph-question text-base-content/50', text: this.unread.has(x.id) ? 'could not be read: ' + this.unread.get(x.id) : 'not in doc-holds/ or doc-releases/' }); continue; }
        const which = M.edits(m, r.id);
        const rows = W.edits(r), covered = which ? rows.filter((e) => which.includes(e.edit)) : rows;
        const last = (r.decisions || []).at(-1);
        const state = (k) => (last?.decisions || []).find((d) => d.edit === k)?.decision || '';
        for (const d of r.decisions || [])
          history.push({ at: d.at, id: r.id, icon: 'ph-gavel text-primary', text: [d.answer || d.decision, d.note].filter(Boolean).join(': ') });
        if (r.closed) history.push({ at: r.closed.at, id: r.id, icon: /replaced/i.test(r.closed.decision) ? 'ph-swap text-base-content/60' : 'ph-check-circle text-success',
                                     text: String(r.closed.note || '').toLowerCase().startsWith(String(r.closed.decision || '').toLowerCase()) ? r.closed.note : [r.closed.decision, r.closed.note].filter(Boolean).join(': ') });
        history.push({ at: r.created, id: r.id, icon: 'ph-pencil-simple-line text-base-content/60', text: 'held by ' + r.session });
        if (r.status !== 'held') continue;
        const a = window.RepoAddress.parse(String(r.file || '')) || {};
        const edits = covered.map((e) => ({ ...e, state: state(e.edit), diff: diffHtml(e.from, e.to) }));
        const sum = (k) => edits.reduce((n, e) => n + e[k], 0);
        held.push({ r, repo: a.repo || '', path: a.path || r.file, href: window.DocReleases.href(r), edits, others: rows.length - covered.length,
                    removed: sum('removed'), added: sum('added'), net: sum('net') });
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
        const x = by.get(id) || { id, at: '', open: false, same: [], paths: [], edits: [] };
        x.open ||= r.status === 'held'; x.at = [x.at, r.closed?.at || r.created || ''].sort().at(-1);
        x.paths.push(a.path);
        const froms = (r.edits || []).map((e) => e.from).filter((t) => typeof t === 'string' && t.length > 20);
        if (r.status === 'held') {
          if (d.edits.some((e) => typeof e.from === 'string' && e.from.length > 20 && froms.some((t) => t.includes(e.from) || e.from.includes(t)))) x.same.push(a.path);
          x.edits.push({ path: a.path, r, edits: window.WordCounts.edits(r).map((e) => ({ ...e, diff: diffHtml(e.from, e.to) })) });
        }
        by.set(id, x);
      }
      const all = [...by.values()].sort((a, b) => !!b.same.length - !!a.same.length || b.open - a.open || b.at.localeCompare(a.at));
      return [...all.filter((x) => x.open), ...all.filter((x) => !x.open).slice(0, 4)];
    },
    // Every row, in order: { id, group, icon | glyph, title, sub, state, tip,
    // href, draw(el) }.
    rows(m) {
      const out = [], had = new Set();
      const add = (group, x) => { if (!had.has(x.id)) { had.add(x.id); out.push({ group, ...x }); } };
      const prop = (id) => this.all.find((x) => x.id === id);
      const propRow = (id, o = {}) => {
        const p = prop(id);
        return { id: 'prop:' + id, glyph: p?.proposition?.animal || '', icon: 'ph-target', title: p?.title || 'Proposition ' + id, kind: 'Proposition ' + id,
                 href: window.Matters.page({ id }), lines: [['Why', p?.why], ...(o.lines || [])], state: p?.status === 'released' ? 'done' : p?.status === 'dropped' ? 'off' : 'pending',
                 tip: { released: 'Landed', dropped: 'Dropped', open: 'Open' }[p?.status] || '', ...o.put };
      };
      for (const d of this.held) add('Documents', { id: 'doc:' + d.r.id, doc: d, ...docName(d.path), href: window.RepoAddress.github.blob(d.repo, 'main', d.path) });

      for (const x of this.needs) add('Needs', propRow(x.id));
      const prRow = (repo, no, o = {}) => {
        const p = this.near.pulls[repo + '#' + no];
        return { id: 'pr:' + repo + '#' + no, icon: 'ph-git-pull-request', title: p?.title || repo.split('/').pop() + '#' + no, kind: repo.split('/').pop() + '#' + no,
                 href: window.RepoAddress.github.pull(repo, no),
                 state: !p ? '' : p.state === 'merged' ? 'done' : p.state === 'closed' ? 'off' : 'pending', tip: p?.state || '', lines: [], ...o };
      };
      for (const c of this.code) {
        const o = { state: c.state === 'on main' ? 'done' : c.state ? 'pending' : '', tip: c.state || 'Checking', lines: [['State', c.state], ['File', c.path], ['Why', c.via]] };
        if (c.pr) add('Needs', prRow(c.pr[1], c.pr[2], o));
        else add('Needs', { id: 'code:' + c.code + c.path, icon: 'ph-git-branch', title: c.br?.[2] || c.code, kind: 'Branch', href: c.href, ...o });
      }
      for (const x of this.extra) add('Needs', { id: 'edit:' + x.rid + '#' + x.edit, icon: 'ph-git-diff', title: 'Edit ' + x.edit + ' of ' + x.rid, kind: 'Edit', state: 'pending', lines: [['Why', 'needed by ' + x.via]] });

      for (const o of this.all) if ((o.needs || []).includes(m.id) && o.status === 'open') add('Related', propRow(o.id, { lines: [['Waits', 'on this proposition']], put: { tip: 'Waits on this one' } }));
      const L = m.links || {}, seen = this.near.back;
      const inquiries = [...new Set([L.inquiry, ...seen.filter((b) => b.k === 'inquiry').map((b) => b.s.split('/').pop().replace(/\.md$/, ''))].filter(Boolean))];
      for (const id of inquiries) {
        const r = this.near.records[id], b = seen.find((x) => x.s.endsWith('/' + id + '.md'));
        add('Related', { id: 'inq:' + id, icon: 'ph-seal-question', title: r?.title || b?.l || id, kind: 'Inquiry', state: inquiryState(r?.status || ''), tip: r?.status || '',
          href: window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(id)), lines: [['Goal', r?.goal], ['Next', r?.next], ['Named in', b?.c]] });
      }
      const call = (id, title, src) => add('Related', { id: 'call:' + id, icon: 'ph-scales', title: title || id, kind: 'User call', state: /closed\//.test(src) ? 'done' : 'pending', tip: /closed\//.test(src) ? 'Closed' : 'Open',
        href: window.RepoAddress.page('user-call.html', '#src=' + STORE + ':' + src), lines: [] });
      for (const b of seen) if (b.k === 'user-call') call(b.s.split('/').pop().replace(/\.json$/, ''), b.l, b.s.replace(/^[\w.-]+:/, ''));
      if (L.user_call) call(L.user_call, '', 'user-calls/' + L.user_call + '.json');
      for (const t of this.near.threads) add('Related', { id: 'thr:' + t.id, icon: 'ph-git-commit', title: t.title, kind: 'Work thread', state: /^(done|closed|landed)$/.test(t.state) ? 'done' : 'pending', tip: t.state,
        href: window.RepoAddress.app({ view: 'threads', thread: t.id }), lines: [['Goal', t.goal], ['Next', t.next], ['Waits on', [t.waits_on !== 'none' && t.waits_on, t.waiting].filter(Boolean).join(': ')]] });
      for (const ref of this.pullRefs(m)) add('Related', prRow(...ref));
      for (const b of seen) if (!['inquiry', 'user-call'].includes(b.k)) add('Related', { id: 'ref:' + b.s, icon: 'ph-file-text', title: b.l || b.s.replace(/^[\w.-]+:/, ''), kind: 'Mentioned in', href: b.u, lines: [['File', b.s], ['Says', b.c]] });
      for (const s of m.sessions || []) add('Related', { id: 'ses:' + s, icon: 'ph-chat-circle', title: this.near.titles[s] || s, kind: 'Session', href: window.RepoAddress.session(s), lines: [['Part', 'held these edits']] });
      for (const x of this.neighbors(m)) add('Same documents', propRow(x.id, { lines: [['Same passage', x.same.join(', ')], ['Same document', [...new Set(x.paths)].filter((p) => !x.same.includes(p)).join(', ')]],
        put: { edits: x.edits.sort((a, b) => x.same.includes(b.path) - x.same.includes(a.path)), ...(x.same.length ? { state: 'clash', tip: 'Edits the same passage: whichever lands second will need its text moved' } : {}) } }));

      if (this.history.length) add('Record', { id: 'history', icon: 'ph-clock-counter-clockwise', title: 'History', count: this.history.length + this.quotes.length, kind: 'Record', history: true });
      return out;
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
      if (!this.items.some((x) => x.id === this.sel)) this.sel = this.items[0]?.id || '';
      this.$nextTick?.(() => this.syncList());
    },
    syncList() {
      const root = this.$root?.querySelector?.('[data-part=list-detail]');
      if (!root || !window.linkedSwiper) return;
      const list = root.querySelector('[data-part=rows]'), detail = root.querySelector('[data-part=cards]');
      const item = (id) => this.items.find((x) => x.id === id);
      const html = this.listHtml();
      if (this._root === root && html === this._html) { this.redraw(); return; }
      const order = this.items.map((x) => x.id).join('\n'), moved = this._root !== root || order !== this._order;
      this._html = html; this._order = order; list.innerHTML = html;
      if (this._root !== root) {
        this._sw?.destroy(); this._root = root;
        this._sw = window.linkedSwiper.attach({
          root, list, detail, key: 'item', noun: 'item', dragSplitter: 'matter:list', listMax: 'max-h-[34vh]', keepDrawn: true,
          ids: () => this.items.map((x) => x.id), sel: () => this.sel,
          name: (id) => { const x = item(id); return x && { code: x.doc ? x.dir : x.kind, title: x.title }; },
          body: (id, el, sub, h) => { const x = item(id); this.card(x, el); if (x) h?.setChrome?.({ actions: this.cardLinks(x) }); },
          onPick: (id) => { this.sel = id; },
        });
        this._sw.mount();
      } else if (moved) this._sw.mount();
      else { this._sw.show(this.sel); this.redraw(); }
    },
    // A card already drawn whose facts have come in since is drawn again.
    redraw() {
      for (const el of this._root?.querySelectorAll('[data-card]') || []) {
        const x = this.items.find((i) => i.id === el.dataset.card);
        if (x && !x.doc && el.dataset.rev !== this.rev(x)) this.card(x, el.parentElement);
      }
    },
    rev(x) { return JSON.stringify([x.title, x.state, x.tip, x.lines, x.count]); },
    listHtml() {
      let group = '', out = '';
      const words = (d) => '<span class="shrink-0 font-mono text-xs tabular-nums" aria-label="Words removed and added"><span class="text-error">−' + d.removed + '</span> <span class="text-success">+' + d.added + '</span></span>';
      for (const x of this.items) {
        if (x.group !== group) {
          group = x.group;
          out += '<div class="sticky top-0 z-10 border-b border-base-200 bg-base-200 px-3 py-0.5 text-xs font-medium text-base-content/60">' + esc(group) + '</div>';
        }
        const s = STATE[x.state], decided = x.doc && !this.pending(x.doc).length;
        out += '<div data-item="' + esc(x.id) + '" data-part="' + (x.doc ? 'doc' : 'row') + '" role="option" tabindex="-1" class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-3 py-1.5 last:border-0 hover:bg-base-200/60 aria-selected:bg-primary/10">'
          + (x.doc ? '<span class="inline-flex shrink-0 text-base" role="img" aria-label="' + esc(x.doc.repo) + '">' + this.repoMark(x.doc.repo) + '</span>'
            : x.glyph ? '<span class="w-4 shrink-0 text-center text-base leading-none" role="img" aria-label="' + esc(x.kind) + '">' + esc(x.glyph) + '</span>'
            : '<i class="ph ' + x.icon + ' shrink-0 text-base text-base-content/60" role="img" aria-label="' + esc(x.kind) + '"></i>')
          + '<span class="flex min-w-0 flex-1 items-baseline gap-2"><span class="min-w-0 truncate text-base">' + esc(x.title) + '</span>'
          + (x.dir ? '<span class="min-w-0 shrink-[3] truncate text-sm text-base-content/50">' + esc(x.dir) + '</span>' : '') + '</span>'
          + (x.doc ? (x.doc.r.new ? '<span class="badge badge-ghost badge-sm shrink-0">new</span>' : '') + (decided ? '<i class="ph ph-gavel shrink-0 text-base text-success" role="img" aria-label="Decided"></i>' : '') + words(x.doc) : '')
          + (x.count ? '<span class="shrink-0 font-mono text-xs tabular-nums text-base-content/60">' + x.count + '</span>' : '')
          + (s ? '<i class="ph ' + s.icon + ' ' + s.cls + ' shrink-0 text-base" role="img" aria-label="' + esc(x.tip) + '" data-title-tip="' + esc(x.tip) + '"></i>' : '')
          + '</div>';
      }
      return out;
    },
    card(x, el) {
      if (!x) { el.innerHTML = ''; return; }
      if (x.doc) { this.docCard(x, el); return; }
      const box = document.createElement('div'), later = [];
      box.dataset.card = x.id; box.dataset.rev = this.rev(x);
      if (x.history) {
        box.innerHTML = this.quotes.map((q) => '<blockquote class="mb-3 border-l-4 border-primary/40 pl-3 text-base leading-7" data-part="quote">' + esc(q.text) + '</blockquote>').join('')
          + (this.quotesErr ? '<p class="mb-3 text-sm text-error" data-part="quotes-unread">' + esc(this.quotesErr) + '</p>' : '')
          + '<ol class="flex flex-col gap-2">' + this.history.map((h) => '<li class="flex items-baseline gap-2" data-part="event"><span class="w-12 shrink-0 font-mono text-xs tabular-nums text-base-content/50">' + esc(this.monthDay(h.at)) + '</span>'
            + '<i class="ph shrink-0 self-center ' + h.icon + '"></i><span class="min-w-0 break-words"><span class="font-mono text-sm">' + esc(h.id) + '</span> <span class="text-base-content/70">' + esc(h.text) + '</span></span></li>').join('') + '</ol>';
      } else {
        const s = STATE[x.state];
        box.innerHTML = (s ? '<p class="mb-2 inline-flex items-center gap-1.5 text-base ' + s.cls + '"><i class="ph ' + s.icon + ' text-lg"></i>' + esc(x.tip) + '</p>' : '')
          + '<dl class="grid gap-x-4 text-base leading-7 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-2">'
          + (x.lines || []).filter(([, v]) => v).map(([k, v]) => '<dt class="text-sm leading-7 text-base-content/50">' + esc(k) + '</dt><dd class="min-w-0 break-words max-sm:mb-2">' + esc(cut(v)) + '</dd>').join('') + '</dl>';
        // Its own wording for the documents both hold, to read against this one's.
        for (const d of x.edits || []) {
          const part = document.createElement('section');
          part.className = 'mt-4 border-t border-base-200 pt-2'; part.dataset.part = 'their-edits';
          part.innerHTML = '<h3 class="font-mono text-sm text-base-content/60">' + this.wrapPath(d.path) + '</h3>';
          for (const e of d.edits) {
            const el = document.createElement('div');
            el.className = 'mt-1 min-w-0 text-base leading-7 break-words';
            part.append(el); later.push(() => this.drawEdit(el, d, e));
          }
          box.append(part);
        }
      }
      el.replaceChildren(box);
      for (const f of later) f();
    },
    cardLinks(x) {
      const links = x.doc ? [[x.doc.href, 'ph-list-checks', 'Decide edit by edit in the Props view'], [x.href, 'ph-github-logo', 'The document on GitHub']] : x.href ? [[x.href, 'ph-arrow-square-out', 'Open the ' + x.kind.toLowerCase()]] : [];
      return links.map(([href, icon, tip]) => {
        const a = document.createElement('a');
        a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.className = 'btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary';
        a.setAttribute('aria-label', tip); a.dataset.titleTip = tip; a.innerHTML = '<i class="ph ' + icon + ' text-lg"></i>';
        return a;
      });
    },
    // A document's edits, each as the Props view reads it (drawEdit).
    docCard(x, el) {
      const d = x.doc, box = document.createElement('div');
      box.dataset.card = x.id;
      box.innerHTML = ''
        + (d.others ? '<p class="mb-2 text-sm text-base-content/60">' + esc(window.plural(d.others, 'more edit') + ' of this release under other matters') + '</p>' : '')
        + '<ol class="flex flex-col gap-4" data-part="edits" data-at="edits"></ol>';
      const ol = box.querySelector('ol');
      for (const e of d.edits) {
        const li = document.createElement('li');
        li.dataset.part = 'edit'; li.className = 'min-w-0';
        li.innerHTML = (d.edits.length > 1 || e.state ? '<div class="flex items-baseline gap-2 font-mono text-xs tabular-nums text-base-content/60"><span class="font-semibold">' + e.edit + '</span><span class="text-error">−' + e.removed + '</span><span class="text-success">+' + e.added + '</span>'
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
      const ids = [m.links?.inquiry, ...near.back.filter((b) => b.k === 'inquiry').map((b) => b.s.split('/').pop().replace(/\.md$/, ''))].filter(Boolean);
      await Promise.all([
        part('Related inquiries show no status', async () => {
          const R = await records();
          const { got } = await window.GH.readEach([...new Set(ids)].slice(0, 10), async (id) => {
            const text = (await R.get(at('main'), id)).text, f = R.front(text) || {};
            const next = [...text.matchAll(/\bNext:\s*([^\n]+)/g)].at(-1);
            return [id, { title: f.title || id, status: f.status || '', goal: R.plain(text.match(/^Goal:\s*(.+)$/m)?.[1] || ''), next: R.plain(next?.[1] || '') }];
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
        const text = (await g.get('inquiries/' + iq + '.md')).text || '';
        const dec = (text.split(/^## Decisions\s*$/m)[1] || '').split(/^## /m)[0];
        const was = this.m.proposition?.was || {};
        const keys = this.n ? [...(was.matters || []), ...(was.holds || [])] : [this.m.id, ...this.m.releases.map((x) => x.id)];
        this.quotes = dec.split(/\n(?=- )/).map((b) => b.replace(/^- /, '').trim())
          .filter((b) => b && (keys.some((k) => b.includes(k)) || (this.n && new RegExp('\\bproposition ' + this.n + '\\b', 'i').test(b))) && /[“"]/.test(b))
          .map((b) => ({ where: iq, text: b }));
        this.quotesRead = true;
        this.relist();
      } catch (e) {
        this.quotesErr = 'The owner\'s words could not be read: ' + window.GH.why(e);
        window.__note?.(e, { where: WHERE, why: 'A matter is shown without the owner\'s words' });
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
          await window.CallAnswer.releaseCall(d.r, { token: token(), from: 'the matter page',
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
