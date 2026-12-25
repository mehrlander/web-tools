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
// One scrolling view, in the order a reader approving the matter needs:
// the matter, its edits by document with words removed, added and net
// (kits/word-counts.js, doc-hold.py stats's rule), what landing needs with
// the approve control, where it came from, and its history.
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
// branch a covered edit needs, and the linked inquiry's Decisions. The kits
// it reads through load on first mount where the host has not loaded them.
// Registered at once when Alpine is already running (the floor panel loads
// this file on demand), on alpine:init otherwise.
(() => {
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const STORE = 'mehrlander/web-tools-private';
  const esc = (s) => window.esc(String(s ?? ''));
  const token = () => window.TOKEN || window.ghAuth?.resolve() || '', WHERE = 'alpineComponents/matter-brief.js';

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
  };

  const register = () => Alpine.data('matterBrief', (opts = {}) => ({
    description: 'Matter view: one documentation matter from matters/, its edits by document with words removed, added and net, what landing needs with the approve control, where it came from, and its history.',
    SITE, opts, id: String(opts.id || '').replace(/\.json$/, ''), err: '', loading: false,
    asOf: 0,   // when what is drawn was last known current, while it may not be
    m: null, all: [], rels: new Map(), unread: new Map(), held: [], needs: [], code: [], extra: [], history: [],
    links: [], quotes: [], quotesRead: false, quotesErr: '',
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
    shortDate(s) { return String(s || '').slice(0, 10); },
    statusTone() {
      return { open: { pill: 'badge-info badge-soft text-base-content' }, released: { pill: 'badge-success badge-soft' }, dropped: { pill: 'badge-ghost' } }[this.m?.status] || { pill: 'badge-ghost' };
    },

    template: `
<div class="flex flex-col bg-base-100 text-base-content" data-part="matter-view">
  <div x-show="!!opts.onClose &amp;&amp; !m" class="flex justify-end px-4 pt-3 text-base-content/60">
    <button type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
            aria-label="Close the matter" data-title-tip="Close, back to the matters" data-part="close"><i class="ph ph-x text-lg"></i></button>
  </div>
  <div x-show="err" class="m-4 alert alert-warning" x-text="err"></div>
  <p x-show="left" class="mx-4 mt-3 text-sm text-error break-words" x-text="left?.text" :data-title-tip="left?.tip || null" data-matter-unread></p>
  <div x-show="loading &amp;&amp; !m" class="m-4 text-base-content/60">Reading the matter…</div>
    <template x-if="m">
      <div class="pb-24" data-part="matter-page">
  
        <!-- 1. THE MATTER -->
        <header class="border-b border-base-300 px-4 pt-3 pb-3 lg:px-6" data-part="matter" data-at="matter">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
            <i x-show="!m.proposition?.animal" class="ph ph-target text-base"></i>
            <span x-show="m.proposition?.animal" class="text-base text-base-content" aria-hidden="true" x-text="m.proposition?.animal" data-part="animal"></span>
            <span class="font-semibold uppercase tracking-wide" x-text="n ? 'Proposition ' + n : 'Matter'" data-part="kind"></span>
            <span class="badge badge-sm border" :class="statusTone().pill" x-text="m.status" data-part="status"></span>
            <i x-show="m.drafted" class="ph ph-scribble-loop text-base" role="img" aria-label="Drafted" data-part="drafted"
               data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
            <template x-for="p in pairs" :key="p.key">
              <span class="badge badge-sm border" :class="p.axis === 'prescriptive' ? 'badge-primary badge-soft text-base-content' : 'badge-ghost'"
                    :data-title-tip="p.tip" x-text="p.label" data-part="pair" data-at="matter-category"></span>
            </template>
            <span class="grow"></span>
            <span x-show="asOf" class="text-xs text-base-content/50" x-text="asOf ? 'as of ' + window.GH.ago(asOf) : ''" data-part="asof"></span>
            <span class="font-mono text-xs tabular-nums" x-text="shortDate(m.updated)" :data-title-tip="'Updated ' + m.updated"></span>
            <a x-show="opts.appLink" :href="appHref" class="cursor-pointer hover:text-primary" aria-label="Open this matter in the app"
               data-title-tip="Open this matter in the app" data-part="app-link"><i class="ph ph-app-window text-lg"></i></a>
            <a :href="docsHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Its group in the Props view"
               data-title-tip="Its group in the Props view"><i class="ph ph-files text-lg"></i></a>
            <a :href="fileHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="The matter file on GitHub"
               data-title-tip="The matter file on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
            <a x-show="!!opts.standalone" :href="standaloneHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="Open the matter page in a new tab"
               data-title-tip="Open the matter page in a new tab" data-part="standalone"><i class="ph ph-arrow-square-out text-lg"></i></a>
            <button x-show="!!opts.onClose" type="button" @click="opts.onClose()" class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                    aria-label="Close the matter" data-title-tip="Close, back to the matters" data-part="close"><i class="ph ph-x text-lg"></i></button>
          </div>
          <h1 x-show="!opts.titled" class="mt-1 text-xl font-semibold leading-tight lg:text-2xl" x-text="m.title"></h1>
          <p class="mt-1 text-base leading-7 text-base-content/85" x-text="m.why" data-part="why"></p>
        </header>
  
        <div class="grid grid-cols-1 gap-6 px-4 pt-4 lg:px-6">
  
          <!-- 2. THE EDITS, BY DOCUMENT -->
          <section data-part="edits" data-at="edits">
            <div class="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-base-content/60">
              <span class="font-semibold uppercase tracking-wide">Edits</span>
              <span class="inline-flex items-center gap-0.5 tabular-nums" data-part="docs-count" :data-title-tip="held.length + (held.length === 1 ? ' document' : ' documents')">
                <i class="ph ph-file-text text-base" role="img" aria-label="Documents"></i><span x-text="held.length"></span></span>
              <span class="inline-flex items-center gap-0.5 tabular-nums" data-part="edits-count" :data-title-tip="totals.n + (totals.n === 1 ? ' held edit' : ' held edits') + ' in this matter'">
                <i class="ph ph-git-diff text-base" role="img" aria-label="Edits"></i><span x-text="totals.n"></span></span>
              <span class="font-mono text-sm font-semibold tabular-nums" data-part="totals" data-title-tip="Words removed, added and net across the matter's edits">
                <span class="text-error" x-text="'−' + totals.removed"></span>
                <span class="text-success" x-text="'+' + totals.added"></span>
                <span class="text-base-content" x-text="signed(totals.net)"></span>
              </span>
            </div>
            <div x-show="!held.length" class="text-base-content/60">No hold carries <span x-text="'this ' + noun"></span>'s edits.</div>
            <div class="flex flex-col gap-3">
              <template x-for="d in held" :key="d.r.id">
                <article class="rounded-box border border-base-300 px-4 py-3" data-part="doc" :data-release="d.r.id">
                  <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span class="shrink-0 self-center inline-flex text-base" x-html="repoMark(d.repo)" role="img" :aria-label="d.repo" :data-title-tip="d.repo" data-part="repo-mark"></span>
                    <a :href="d.href" target="_blank" rel="noopener" class="min-w-0 break-words font-mono text-sm font-medium hover:text-primary cursor-pointer"
                       x-html="wrapPath(d.path)" data-title-tip="Open the hold in the Props view"></a>
                    <span x-show="d.r.new" class="badge badge-ghost badge-sm">new document</span>
                    <span class="grow"></span>
                    <i class="ph ph-file-text self-center text-base-content/60" role="img" aria-label="Hold" :data-title-tip="d.r.id" data-title-tip-lead="Hold"></i>
                    <span class="font-mono text-sm font-semibold tabular-nums" data-title-tip="Words removed, added and net in this document's edits">
                      <span class="text-error" x-text="'−' + d.removed"></span>
                      <span class="text-success" x-text="'+' + d.added"></span>
                      <span x-text="signed(d.net)"></span>
                    </span>
                  </div>
                  <div x-show="d.others" class="text-xs text-base-content/50 break-words" x-text="d.others + ' more ' + (d.others === 1 ? 'edit' : 'edits') + ' of this release under other matters'"></div>
                  <ol class="mt-2 flex flex-col gap-2">
                    <template x-for="e in d.edits" :key="e.edit">
                      <li class="border-l-2 border-base-300 pl-3" data-part="edit">
                        <div class="flex items-baseline gap-2 font-mono text-xs tabular-nums text-base-content/60" data-title-tip="The edit's words removed, added and net">
                          <span class="font-semibold text-base-content/80" x-text="'E' + e.edit"></span>
                          <span class="text-error" x-text="'−' + e.removed"></span>
                          <span class="text-success" x-text="'+' + e.added"></span>
                          <span class="text-base-content/80" x-text="signed(e.net)"></span>
                          <span x-show="e.state" class="badge badge-sm border" :class="e.state === 'confirmed' ? 'badge-success badge-soft' : 'badge-ghost'" x-text="e.state"></span>
                        </div>
                        <div class="mt-0.5 min-w-0 text-base leading-7 break-words" data-part="edit-text" x-init="drawEdit($el, d, e)"></div>
                      </li>
                    </template>
                  </ol>
                </article>
              </template>
            </div>
          </section>
  
          <!-- 3. WHAT LANDING NEEDS, AND THE APPROVE CONTROL -->
          <section data-part="landing">
            <div class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Landing</div>
            <ul class="flex flex-col gap-1.5" role="list">
              <template x-for="n in needs" :key="'m' + n.id">
                <li class="flex flex-wrap items-baseline gap-2" data-part="need">
                  <i class="ph self-center" :class="n.done ? 'ph-check-circle text-success' : 'ph-circle-dashed text-warning'"></i>
                  <a :href="n.href" class="min-w-0 hover:text-primary cursor-pointer" x-text="n.title"></a>
                  <span class="badge badge-sm border" :class="n.done ? 'badge-success badge-soft' : 'badge-warning badge-soft'" x-text="n.status"></span>
                </li>
              </template>
              <template x-for="c in code" :key="'c' + c.code + c.path">
                <li class="flex flex-wrap items-baseline gap-2" data-part="code">
                  <i class="ph self-center" :class="c.state === 'on main' ? 'ph-check-circle text-success' : c.state ? 'ph-circle-dashed text-warning' : 'ph-circle-notch animate-spin text-base-content/50'"></i>
                  <a :href="c.href" target="_blank" rel="noopener" class="font-mono text-sm hover:text-primary cursor-pointer" x-text="c.code"></a>
                  <span x-show="c.path" class="min-w-0 break-all font-mono text-xs text-base-content/60" x-text="c.path"></span>
                  <span class="badge badge-sm border" :class="c.state === 'on main' ? 'badge-success badge-soft' : c.state ? 'badge-warning badge-soft' : 'badge-ghost'" x-text="c.state || 'checking'"></span>
                  <span class="text-sm text-base-content/60" x-text="c.via"></span>
                </li>
              </template>
              <template x-for="x in extra" :key="'x' + x.rid + x.edit">
                <li class="flex flex-wrap items-baseline gap-2" data-part="extra-edit">
                  <i class="ph ph-link self-center text-base-content/60"></i>
                  <span class="font-mono text-sm" x-text="'E' + x.edit"></span>
                  <span class="min-w-0 break-words font-mono text-xs text-base-content/60" x-text="x.rid"></span>
                  <span class="text-sm text-base-content/60" x-text="'needed by ' + x.via"></span>
                </li>
              </template>
              <li x-show="!needs.length && !code.length && !extra.length" class="text-base-content/60">Nothing else: no other <span x-text="noun"></span>, edit or code.</li>
            </ul>
            <div class="mt-3 flex flex-wrap items-center gap-2" data-part="approve" data-at="approve">
              <template x-if="approvable.length">
                <button type="button" class="btn btn-sm" :class="armed ? 'btn-warning' : 'btn-primary'" :disabled="busy || !token" @click="approve()" data-matter-approve>
                  <i class="ph" :class="busy ? 'ph-circle-notch animate-spin' : armed ? 'ph-warning' : 'ph-check'"></i>
                  <span x-text="busy ? 'Approving ' + (at + 1) + '/' + approvable.length : armed ? 'Confirm' : 'Approve ' + approvable.reduce((n, d) => n + pending(d).length, 0) + (approvable.reduce((n, d) => n + pending(d).length, 0) === 1 ? ' edit' : ' edits')"></span>
                </button>
              </template>
              <span x-show="approvable.length && !token" class="text-sm text-base-content/60">Save a GitHub token to approve.</span>
              <span x-show="!approvable.length && held.length && m.status === 'open'" class="text-sm text-base-content/60">Every edit of this <span x-text="noun"></span> already has a recorded decision.</span>
              <span x-show="sent" class="text-sm text-success" x-text="sent"></span>
              <span x-show="sendErr" class="text-sm text-error" x-text="sendErr"></span>
            </div>
          </section>
  
          <!-- 4. WHERE IT CAME FROM -->
          <section data-part="origin" data-at="origin">
            <div class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">Origin</div>
            <div class="flex flex-wrap items-center gap-2">
              <template x-for="s in m.sessions || []" :key="s">
                <a :href="SITE + 'pages/session.html#id=' + s" target="_blank" rel="noopener" class="badge badge-outline gap-1 font-mono cursor-pointer hover:text-primary"
                   data-part="session" data-title-tip="The session that held these edits"><span>💬</span><span x-text="s"></span></a>
              </template>
              <template x-for="l in links" :key="l.key">
                <a :href="l.href" target="_blank" rel="noopener" class="badge badge-outline gap-1 cursor-pointer hover:text-primary" :data-part="l.key">
                  <span x-text="l.glyph"></span><span class="font-mono" x-text="l.id"></span></a>
              </template>
            </div>
            <template x-for="(qt, i) in quotes" :key="i">
              <blockquote class="mt-2 border-l-4 border-primary/40 pl-3 text-base leading-7" data-part="quote">
                <span class="font-mono text-xs tabular-nums text-base-content/50" x-text="qt.where"></span>
                <span x-text="qt.text"></span>
              </blockquote>
            </template>
            <div x-show="!!quotesErr" class="mt-1 text-sm text-error" x-text="quotesErr" data-part="quotes-unread"></div>
            <div x-show="quotesRead && !quotes.length" class="mt-1 text-sm text-base-content/60">No recorded owner quote names this <span x-text="noun"></span> or its holds.</div>
          </section>
  
          <!-- 5. HISTORY -->
          <section data-part="history" data-at="history">
            <div class="mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/60">History</div>
            <ol class="flex flex-col gap-1.5">
              <template x-for="(h, i) in history" :key="i">
                <li class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5" data-part="event">
                  <span class="w-20 shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="shortDate(h.at)"></span>
                  <i class="ph self-center" :class="h.icon"></i>
                  <span class="min-w-0 break-words font-mono text-sm" x-text="h.id"></span>
                  <span class="text-sm text-base-content/70" x-text="h.text"></span>
                </li>
              </template>
            </ol>
          </section>
        </div>
      </div>
    </template>
</div>`,

    async init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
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
      if (this.m) await Promise.all([this.checkCode(), this.readQuotes()]);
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
        L.inquiry && { key: 'inquiry', glyph: '🎫', id: L.inquiry, href: SITE + 'pages/inquiry.html#id=' + encodeURIComponent(L.inquiry) },
        L.user_call && { key: 'user_call', glyph: '⚖️', id: L.user_call, href: SITE + 'pages/user-call.html#src=' + STORE + ':user-calls/' + L.user_call + '.json' },
        L.workthread && { key: 'workthread', glyph: '🧵', id: L.workthread, href: SITE + 'app/?view=threads&thread=' + encodeURIComponent(L.workthread) },
      ].filter(Boolean);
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
                      href: pr ? window.RepoAddress.github.pull(pr[1], pr[2]) : br ? SITE + 'pages/branch.html#gh=' + br[1] + '@' + br[2] : '' });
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
          if (merged && c.path && !await window.GH.found(g.req('contents/' + c.path.split('/').map(encodeURIComponent).join('/') + '?ref=main'))) state = 'merged, path not on main';
        } catch (e) {
          state = e?.status === 404 ? 'not found' : 'unread';
          if (state === 'unread') window.__note?.(e, { where: WHERE, why: 'Whether ' + c.code + ' is on main is not known' });
        }
        if (this.code === list) list[i] = { ...c, state };   // not a matter built again meanwhile
      }));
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
        this.sent = 'Approved in ' + done.length + (this.n ? (done.length === 1 ? ' document' : ' documents') : done.length === 1 ? ' release' : ' releases');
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
