// looks.js — the Rendered view of the app's Activity row: each page or app
// view with the merged pull requests that reached it and the walkthroughs
// that open on it, and the stored walkthroughs as a second tab (inquiry
// activity-scope-51a6xp, questions 2 to 5).
//
// By page, the default tab, is a list over a strip (html-style rule 11,
// through kits/linked-swiper.js). A row is a target, a page file or an app
// view, newest first by its latest own change or walkthrough. Its card lists
// the target's walkthroughs, the merged pull requests that changed its own
// files, and, apart from those, the ones that reached it only through shared
// files. lib/kits/page-reach.js decides which files are a target's own from
// docs/components.csv and docs/kits.csv, as the FAB sidebar's Render tab
// does (inquiry page-changes-abbayb), so the two read one mapping. A change
// links its pull request, the target pinned at the merge commit, the
// walkthrough the PR guide names (look=<id>) at that commit, and the session
// the body names. The view reads the last MERGED merged pull requests and
// each one's files on its first visit, and keeps them for the life of the
// page. A change touching only shared files makes no row of its own.
//
// Walkthroughs, the second tab, lists every walkthrough stored once and
// opened by a short id. web-tools-private keeps each one as
// looks/<yyyy>/<mm>/<id>.json, written by python/look-link.py save:
// { id, intro, steps, page, session, made }. Its short link is
// <page>#look=<id>, which lib/kits/look.js reads back with the reader's
// token. This view lists that folder, years then months then files, and reads
// each file as a blob by the sha its listing gives. A row is the intro (else
// the first step's message, else the id), the day it was made, the page it
// opens on, and a link to the session that made it; the row opens the
// walkthrough by its short link, in a new tab.
//
// The shell's address: `&tab=walkthroughs` for the second tab, and `&item=`
// the open row's target on By page (pages/<name>.html or view/<key>), through
// window.__app.renderedTab, renderedItem and setRendered. ?view=looks, the
// view's key until 2026-12-04, opens the Walkthroughs tab.
//
// Mounted by estate.js as x-data="looks()". Exposes window.Looks for the suite.

(() => {
  const ROOT = 'looks';
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const READS = 6;           // files read at once
  const READ = new Map();    // sha -> record, for the life of the page
  const HUB = 'mehrlander/web-tools';
  const MERGED = 60;         // merged pull requests By page reads
  const FILES = new Map();   // pull request number -> its changed files
  // A MERGED pull request's files never change, so they are kept in this
  // browser by number and merge commit, the last KEPT_PRS of them. Without
  // this every visit re-read all MERGED lists (60 requests, ~4 MB, on every
  // app load: measured 2026-12-12); with it a visit reads only the PRs merged
  // since the last. The merge sha in the key means a list never outlives the
  // merge it describes. Storage that cannot be read or written costs the reads.
  const KEPT = 'wt:mergedPrFiles:1', KEPT_PRS = 150;
  const keptFiles = () => { try { return JSON.parse(localStorage.getItem(KEPT) || '{}') || {}; } catch { return {}; } };
  const keepFiles = (merged) => {
    try {
      const out = {};
      for (const p of merged.slice(0, KEPT_PRS)) if (FILES.has(p.number)) out[p.number + '@' + p.merge_commit_sha] = FILES.get(p.number);
      localStorage.setItem(KEPT, JSON.stringify(out));
    } catch { /* full or blocked: the next visit reads again */ }
  };
  const esc = (s) => window.esc ? window.esc(String(s ?? '')) : String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // The site address of a page with one more key in its fragment.
  const pageLink = (page, frag) => {
    const p = String(page || '').replace(/^\//, '');
    return SITE + p + (p.includes('#') ? '&' : '#') + frag;
  };
  const shortLink = (rec) => pageLink(rec.page, 'look=' + encodeURIComponent(rec.id));
  const sessionHref = (session) => session
    ? SITE + 'pages/session.html#id=' + encodeURIComponent(String(session).replace(/^session_/, '').slice(0, 8)) : '';
  // What a row says: the intro, else the first message, else the id.
  const title = (rec) => String(rec.intro || (rec.steps || []).map((s) => s && s.say).find(Boolean) || rec.id || '').trim();
  // Newest first, by when it was made, then by id, which opens with the day.
  const order = (a, b) => String(b.made || '').localeCompare(String(a.made || '')) || String(b.id).localeCompare(String(a.id));
  const row = (rec) => ({
    id: rec.id, title: title(rec), page: rec.page || '', made: rec.made || '',
    day: String(rec.made || '').slice(0, 10), steps: (rec.steps || []).length,
    href: shortLink(rec), session: sessionHref(rec.session),
  });

  // A target's id in the address (web-tools:view/map → view/map), its label
  // (?view=map, or the page's file name) and its live address.
  const targetId = (t) => String(t).replace(/^[^:]+:/, '');
  const targetLabel = (t) => { const p = targetId(t); return p.startsWith('view/') ? '?view=' + p.slice(5) : p.replace(/^pages\//, ''); };
  const targetHref = (t) => { const p = targetId(t); return SITE + (p.startsWith('view/') ? 'app/?view=' + p.slice(5) : p); };
  // The target as it stood at a merge commit, through toss-render pinned to
  // it, as the FAB's Render tab opens a change; with a walkthrough's id, that
  // walkthrough runs there.
  const pinnedHref = (t, sha, look) => {
    if (!sha) return '';
    const p = targetId(t), view = p.startsWith('view/') ? p.slice(5) : '';
    return SITE + 'pages/toss-render.html?top&gh=' + HUB + '@main@' + sha + ':'
      + (view ? 'app/index.html&view=' + encodeURIComponent(view) : p)
      + (look ? '#look=' + encodeURIComponent(look) : '');
  };
  const prHref = (n) => window.RepoAddress.github.pull(HUB, n);

  // By page's rows from what was read: the index PageReach built, the merged
  // pull requests as the API lists them (each with `files`), and the
  // walkthrough rows. Each change carries its guide's sentence, its links and
  // its session.
  function pageRows(R, index, pulls, looks) {
    const prs = (pulls || []).map((p) => {
      const g = R.guideEntry(p.body), sha = String(p.merge_commit_sha || '').slice(0, 12);
      return { number: p.number, title: p.title || '', merged: p.merged_at || '', files: p.files || [],
        sentence: g.sentence, look: g.look, sha, session: sessionHref(g.session) };
    });
    const out = R.targets(index, prs, looks);
    const shape = (t) => (c) => ({ ...c, day: String(c.merged).slice(0, 10), href: prHref(c.number),
      pinned: pinnedHref(t, c.sha), walk: c.look ? pinnedHref(t, c.sha, c.look) : '' });
    return {
      sharedOnly: out.sharedOnly,
      rows: out.rows.map((r) => ({
        ...r, id: targetId(r.target), label: targetLabel(r.target), href: targetHref(r.target),
        view: targetId(r.target).startsWith('view/'), day: r.latest.slice(0, 10),
        changes: r.changes.map(shape(r.target)), shared: r.shared.map(shape(r.target)),
      })),
    };
  }

  // A card's body: the target's walkthroughs, its own changes, then the
  // changes that reached it through shared files.
  const icon = (href, ph, tip) => href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener" class="btn btn-ghost btn-xs btn-square flex-none cursor-pointer hover:text-primary" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}"><i class="ph ${ph} text-base"></i></a>` : '<span class="w-6 flex-none"></span>';
  const files = (list) => `<span class="min-w-0 flex-1 font-mono [overflow-wrap:anywhere]">${esc(list.join(' · '))}</span>`;
  const head = (ph, label, n, part) => `<h3 class="flex items-center gap-1.5 text-xs font-medium text-base-content/60" data-part="${part}"><i class="ph ${ph} text-sm"></i>${esc(label)}<span class="font-mono tabular-nums">${n}</span></h3>`;
  const changeHtml = (c, own) => `<li class="flex min-w-0 flex-col gap-0.5 border-t border-base-200 py-2 first:border-t-0" data-at="change-${c.number}">
      <a href="${esc(c.href)}" target="_blank" rel="noopener" class="min-w-0 text-base hover:text-primary"><span class="font-mono text-base-content/60">#${c.number}</span> ${esc(c.title)}</a>
      ${own && c.sentence ? `<p class="text-base text-base-content/80">${esc(c.sentence)}</p>` : ''}
      <div class="flex min-w-0 items-center gap-2 text-xs text-base-content/60">
        <span class="flex-none font-mono tabular-nums">${esc(c.day)}</span>
        ${files(own ? c.files : c.sharedFiles)}
        ${own && c.sharedFiles.length ? `<span class="flex flex-none items-center gap-0.5" data-title-tip="${esc('Also shared: ' + c.sharedFiles.join(', '))}"><i class="ph ph-share-network"></i><span class="font-mono tabular-nums">${c.sharedFiles.length}</span></span>` : ''}
        <span class="flex flex-none items-center">${icon(c.walk, 'ph-footprints', 'Its walkthrough, at the merge')}${icon(c.pinned, 'ph-push-pin', 'At the merge, ' + c.sha.slice(0, 7))}${icon(c.session, 'ph-terminal-window', 'The session behind it')}</span>
      </div></li>`;
  function cardHtml(r) {
    const parts = [`<a href="${esc(r.href)}" target="_blank" rel="noopener" class="flex min-w-0 items-center gap-1.5 font-mono text-xs text-base-content/70 hover:text-primary"><i class="ph ph-arrow-square-out flex-none"></i><span class="truncate">${esc(r.href.replace(SITE, ''))}</span></a>`];
    if (r.looks.length) parts.push(`<section class="flex flex-col gap-1" data-part="looks">${head('ph-footprints', 'Walkthroughs', r.looks.length, 'looks-head')}<ul class="flex flex-col" role="list">${r.looks.map((l) => `<li class="flex min-w-0 items-center gap-2 border-t border-base-200 py-2 first:border-t-0">
        <a href="${esc(l.href)}" target="_blank" rel="noopener" class="min-w-0 flex-1 text-base hover:text-primary">${esc(l.title)}</a>
        <span class="flex-none font-mono text-xs tabular-nums text-base-content/60">${esc(l.day)}</span>${icon(l.session, 'ph-terminal-window', 'The session that made it')}</li>`).join('')}</ul></section>`);
    if (r.changes.length) parts.push(`<section class="flex flex-col gap-1" data-part="own">${head('ph-git-merge', 'Own files', r.changes.length, 'own-head')}<ul class="flex flex-col" role="list">${r.changes.map((c) => changeHtml(c, true)).join('')}</ul></section>`);
    if (r.shared.length) parts.push(`<section class="flex flex-col gap-1" data-part="shared">${head('ph-share-network', 'Shared files', r.shared.length, 'shared-head')}<ul class="flex flex-col" role="list">${r.shared.map((c) => changeHtml(c, false)).join('')}</ul></section>`);
    return `<div class="flex min-w-0 flex-col gap-4">${parts.join('')}</div>`;
  }
  // A fixed slot per mark, empty where the count is zero, so each count
  // keeps its column down the list.
  const mark = (ph, n, tip) => `<span class="flex w-7 flex-none items-center gap-0.5">${n ? `<i class="ph ${ph}" data-title-tip="${esc(tip)}"></i><span class="font-mono tabular-nums">${n}</span>` : ''}</span>`;
  const rowHtml = (r) => `<div data-rnd="${esc(r.id)}" tabindex="-1" data-part="item" class="flex min-h-9 items-center gap-2.5 border-b border-base-200 px-3 cursor-pointer hover:bg-base-200/60 aria-selected:bg-primary/10">
      <span class="w-10 flex-none font-mono text-xs tabular-nums text-base-content/60" data-title-tip="${esc(r.day)}">${esc(r.day.slice(5))}</span>
      <i class="ph ${r.view ? 'ph-app-window' : 'ph-file-html'} flex-none text-base-content/60" data-title-tip="${r.view ? 'App view' : 'Page'}"></i>
      <span class="min-w-0 flex-1 truncate font-mono text-base">${esc(r.label)}</span>
      <span class="flex flex-none items-center gap-1 text-xs text-base-content/60">${mark('ph-footprints', r.looks.length, 'Walkthroughs')}${mark('ph-git-merge', r.changes.length, 'Changes to its own files')}${mark('ph-share-network', r.shared.length, 'Changes to shared files it loads')}</span>
    </div>`;

  window.Looks = { ROOT, pageLink, shortLink, sessionHref, title, order, row, targetId, targetLabel, targetHref, pinnedHref, pageRows, cardHtml, rowHtml };

  // The view's reads on arrival run as jobs (gh-boot.js, the job
  // ledger), so the Traffic page can say which calls they made and why.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  document.addEventListener('alpine:init', () => Alpine.data('looks', () => ({
    description: 'Rendered: each page or app view with the merged pull requests that reached it, its own files apart from shared ones, and the walkthroughs that open on it; the stored walkthroughs as a second tab.',
    loading: true, error: '', rows: [], missed: 0,
    pane: 'pages', pagesBusy: false, pagesError: '', pageRows: [], sharedOnly: 0, prCount: 0, sel: '',
    get panes() {
      return [
        { key: 'pages', label: 'By page', icon: 'ph-browsers', note: 'Each page or view with the merged changes that reached it and the walkthroughs that open on it' },
        { key: 'walkthroughs', label: 'Walkthroughs', icon: 'ph-footprints', note: 'Every stored walkthrough, newest first' },
      ];
    },
    get store() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get token() { return window.TOKEN || window.ghAuth?.resolve() || ''; },

    template: `
      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2" data-looks>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs" data-at="rendered-panes">
            <template x-for="p in panes" :key="p.key">
              <button role="tab" @click="setPane(p.key)" :aria-selected="pane === p.key" :aria-label="p.label" :data-title-tip="p.note" :data-title-tip-lead="p.label"
                      class="flex flex-none items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-base font-medium transition-colors cursor-pointer"
                      :class="pane === p.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph text-lg" :class="p.icon"></i><span x-text="p.label"></span></button>
            </template>
          </div>
          <span x-show="pane === 'pages' && prCount" class="flex items-center gap-2 text-xs text-base-content/60">
            <span class="flex items-center gap-1" data-title-tip="Merged pull requests read"><i class="ph ph-git-merge"></i><span class="font-mono tabular-nums" x-text="prCount"></span></span>
            <span class="flex items-center gap-1" data-title-tip="Of those, changed shared files only"><i class="ph ph-share-network"></i><span class="font-mono tabular-nums" x-text="sharedOnly"></span></span>
          </span>
        </div>
        <div x-show="pane === 'pages'" class="flex min-h-0 min-w-0 flex-1 flex-col gap-2" data-at="rendered-pages">
          <div x-show="pagesBusy" class="flex items-center gap-2 py-3 text-base text-base-content/70">
            <span class="loading loading-spinner loading-sm"></span> Reading merged pull requests
          </div>
          <div x-show="pagesError" class="alert alert-error px-3 py-2">
            <i class="ph ph-warning-circle"></i><span x-text="pagesError"></span>
          </div>
          <div x-show="pageRows.length" class="flex min-h-0 flex-1 flex-col">
            <div x-ref="root">
              <div x-ref="list" role="listbox" aria-label="Pages and views" data-pattern="list" data-part="list"></div>
              <div x-ref="card"></div>
            </div>
          </div>
        </div>
        <div x-show="pane === 'walkthroughs'" class="flex min-w-0 flex-col gap-2" data-at="rendered-walkthroughs">
        <div x-show="loading" class="flex items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Listing walkthroughs
        </div>
        <div x-show="error" class="alert alert-error px-3 py-2">
          <i class="ph ph-warning-circle"></i><span x-text="error"></span>
        </div>
        <p x-show="!loading && !error && !rows.length" class="py-3 text-base text-base-content/60">No walkthrough is stored yet.</p>
        <ul x-show="rows.length" class="flex min-w-0 flex-col rounded-box border border-base-200 bg-base-100" role="list" data-pattern="list" data-part="list">
          <template x-for="r in rows" :key="r.id">
            <li class="flex min-w-0 items-center gap-3 border-t border-base-200 px-3 py-2 first:border-t-0" data-part="item" :data-at="'look-' + r.id">
              <a :href="r.href" target="_blank" rel="noopener" class="flex min-w-0 flex-1 flex-col gap-0.5 hover:text-primary" data-part="title">
                <span class="truncate text-base font-medium" x-text="r.title"></span>
                <span class="flex min-w-0 items-center gap-2 text-xs text-base-content/60" data-part="meta">
                  <span class="font-mono tabular-nums" x-text="r.day"></span>
                  <span class="truncate font-mono" x-text="r.page"></span>
                  <span class="flex-none" x-text="r.steps + (r.steps === 1 ? ' step' : ' steps')"></span>
                </span>
              </a>
              <a x-show="r.session" :href="r.session" target="_blank" rel="noopener"
                 class="btn btn-ghost btn-sm btn-square flex-none" data-title-tip="The session that made it" aria-label="The session that made it">
                <i class="ph ph-terminal-window text-lg"></i></a>
            </li>
          </template>
        </ul>
        <p x-show="missed" class="text-sm text-base-content/60" x-text="missed + (missed === 1 ? ' file' : ' files') + ' could not be read.'"></p>
        </div>
      </div>`,

    init() {
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the About tab's Data section and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.__shell?.declareView?.('rendered', { model: /* view-model */ {
        tabs: [
          { tab: '',
            row: 'One page or app view that a recent merged pull request changed or a stored walkthrough opens on.',
            key: 'the target: pages/<name>.html or view/<key>',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/pulls?state=closed', kind: 'endpoint', role: 'base', note: 'mehrlander/web-tools; the last 60 merged. A pull request that changes a target\'s own file makes its row' },
              { source: 'mehrlander/web-tools-private:looks/{yyyy}/{mm}/{id}.json', kind: 'file', role: 'base', note: 'a walkthrough makes a row for the page it opens on; kept in memory by blob sha' },
              { source: 'GET /repos/{owner}/{repo}/pulls/{number}/files', kind: 'endpoint', role: 'joined', on: 'pull request number and merge commit', cache: 'localStorage:wt:mergedPrFiles:1', note: 'the files that decide which targets a change reaches' },
              { source: 'mehrlander/web-tools:docs/components.csv', kind: 'file', role: 'joined', on: 'changed file path', note: 'maps a component to the pages and views it shows in' },
              { source: 'mehrlander/web-tools:docs/kits.csv', kind: 'file', role: 'joined', on: 'changed file path', note: 'maps a kit to the pages and components that load it' },
              { source: 'mehrlander/web-tools-private:state/session-menu.json', kind: 'file', role: 'also', note: 'the walkthrough player\'s source line; not used by this list' },
              { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'also', note: 'the walkthrough player\'s source line; not used by this list' },
            ],
          },
          { tab: 'walkthroughs',
            row: 'One stored walkthrough.',
            key: 'the walkthrough id',
            sources: [
              { source: 'mehrlander/web-tools-private:looks/{yyyy}/{mm}/{id}.json', kind: 'file', role: 'base', note: 'listed by folder, then read as blobs; kept in memory by blob sha' },
            ],
          },
        ],
      } /* /view-model */ });
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.pane = window.__app?.renderedTab === 'walkthroughs' ? 'walkthroughs' : 'pages';
      this.started = asJob('Rendered: walkthroughs', 'arrival', () => this.start());
      if (this.pane === 'pages') asJob('Rendered: pages', 'arrival', () => this.readPages());
      if (window.__app) {
        // Back and Forward move the tab and the open row through the shell's address.
        this.$watch(() => window.__app.renderedTab, (t) => this.setPane(t === 'walkthroughs' ? 'walkthroughs' : 'pages', true));
        this.$watch(() => window.__app.renderedItem, (id) => {
          if (id && id !== this.sel && this.byId(id)) this._swiper?.pick(id);
        });
      }
    },
    destroy() { this._swiper?.destroy(); },

    setPane(k, fromAddress) {
      this.pane = k;
      if (!fromAddress) window.__app?.setRendered?.({ tab: k === 'walkthroughs' ? 'walkthroughs' : '', item: k === 'pages' ? this.sel : '' });
      if (k !== 'pages') return;
      if (!this.pageRows.length && !this.pagesBusy) this.readPages();
      else this.$nextTick(() => this.mount());
    },
    byId(id) { return this.pageRows.find((r) => r.id === id); },

    async start() {
      try {
        if (!this.token) { this.error = 'Sign in with a GitHub token to list the stored walkthroughs.'; return; }
        this.gh = this.gh || new GH({ token: this.token, repo: this.store, ref: 'main' });
        await this.read();
      } catch (e) {
        this.error = ROOT + ': ' + (e?.status === 404 ? 'no walkthrough is stored yet' : (e?.message || e));
      } finally {
        this.loading = false;
      }
    },

    // The kits the strip draws with, from the pre-build's cache in the app.
    async deps() {
      if (!window.PageReach) await gh.load('kits/page-reach.js');
      if (!window.TitleTip) await gh.load('kits/title-tip.js');
      if (!window.swipeDeck) await gh.load('kits/swipe-deck.js');
      if (!window.dragSplitter) await gh.load('kits/drag-splitter.js');
      if (!window.linkedSwiper) await gh.load('kits/linked-swiper.js');
    },

    // By page: the two registries PageReach reads, the last MERGED merged pull
    // requests, and each one's files, read six at a time and kept.
    async readPages() {
      this.pagesBusy = true; this.pagesError = '';
      try {
        if (!this.token) throw new Error('Sign in with a GitHub token to read merged pull requests.');
        await Promise.all([this.started, this.deps()]);
        const R = window.PageReach;
        const hub = this.hub = this.hub || new GH({ token: this.token, repo: HUB, ref: 'main' });
        const [comp, kits, closed] = await Promise.all([
          hub.get('docs/components.csv'), hub.get('docs/kits.csv'),
          hub.req('pulls?state=closed&sort=updated&direction=desc&per_page=100'),
        ]);
        const index = R.index(R.csv(comp.text), R.csv(kits.text));
        const merged = (closed || []).filter((p) => p.merged_at)
          .sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, MERGED);
        const kept = keptFiles();
        for (const p of merged) {
          const k = kept[p.number + '@' + p.merge_commit_sha];
          if (!FILES.has(p.number) && Array.isArray(k)) FILES.set(p.number, k);
        }
        const want = merged.filter((p) => !FILES.has(p.number));
        let next = 0;
        const worker = async () => {
          while (next < want.length) {
            const p = want[next++];
            try { FILES.set(p.number, ((await hub.req('pulls/' + p.number + '/files?per_page=100')) || []).map((f) => f.filename)); }
            catch (e) { if (e?.status === 401 || e?.status === 403) throw e; }
          }
        };
        await Promise.all(Array.from({ length: Math.min(READS, want.length) }, worker));
        if (want.length) keepFiles(merged);
        const pulls = merged.filter((p) => FILES.has(p.number)).map((p) => ({ ...p, files: FILES.get(p.number) }));
        const out = pageRows(R, index, pulls, this.rows);
        this.prCount = pulls.length;
        this.sharedOnly = out.sharedOnly;
        this.pageRows = out.rows;
        const at = window.__app?.renderedItem;
        this.sel = this.byId(at) ? at : (out.rows[0]?.id || '');
        this.$nextTick(() => this.mount());
      } catch (e) {
        this.pagesError = e?.message || String(e);
      } finally {
        this.pagesBusy = false;
      }
    },

    // The list over the strip, drawn once the rows are in and the tab shows,
    // since the kit lays out by the width it measures.
    mount() {
      if (this.pane !== 'pages' || !this.pageRows.length || !this.$refs.list || !window.linkedSwiper) return;
      if (this._swiper) { this._swiper.paint?.(); return; }
      this.$refs.list.innerHTML = this.pageRows.map(rowHtml).join('');
      this._swiper = linkedSwiper.attach({
        root: this.$refs.root, list: this.$refs.list, detail: this.$refs.card, key: 'rnd',
        ids: () => this.pageRows.map((r) => r.id), sel: () => this.sel,
        noun: 'page', dragSplitter: 'rendered-list', listMax: 'max-h-[38vh]', tightBelow: 0,
        name: (id) => { const r = this.byId(id); return r ? { title: r.label, when: r.day } : {}; },
        body: (id) => { const r = this.byId(id); return r ? cardHtml(r) : ''; },
        empty: '',
        onPick: (id) => { this.sel = id; window.__app?.setRendered?.({ item: id }); },
      });
      const keep = () => linkedSwiper.mark(this.$refs.list, 'rnd', this.sel);
      requestAnimationFrame(() => requestAnimationFrame(keep));
    },

    async list() {
      const dirs = (xs) => xs.filter((x) => x.type === 'dir' && /^\d+$/.test(x.name)).map((x) => x.path);
      let top;
      try { top = await this.gh.ls(ROOT); } catch (e) { if (e?.status === 404) return []; throw e; }
      const years = dirs(top);
      const months = (await Promise.all(years.map((y) => this.gh.ls(y)))).flatMap(dirs);
      const files = (await Promise.all(months.map((m) => this.gh.ls(m)))).flat();
      return files.filter((f) => f.type === 'file' && f.name.endsWith('.json') && f.sha);
    },

    // Years, then months, then each month's files. A folder that is not there
    // yet is an empty store, not a failure.
    async read() {
      const files = await this.list();
      const want = files.filter((f) => !READ.has(f.sha));
      let next = 0, missed = 0;
      const worker = async () => {
        while (next < want.length) {
          const f = want[next++];
          try {
            const b = await this.gh.req('git/blobs/' + f.sha);
            const rec = JSON.parse(window.GH.decode(b.content));
            READ.set(f.sha, { ...rec, id: rec.id || f.name.slice(0, -5) });
          } catch (e) {
            if (e?.status === 401 || e?.status === 403) throw e;
            missed++;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(READS, want.length) }, worker));
      this.missed = missed;
      this.rows = files.map((f) => READ.get(f.sha)).filter(Boolean).sort(order).map(row);
    },
  })));
})();
