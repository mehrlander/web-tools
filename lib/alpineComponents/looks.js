// looks.js — the Rendered view of the app's Activity row: each page or app
// view with the merged pull requests that reached it and the walkthroughs
// that open on it, and the stored walkthroughs as a second tab (inquiry
// activity-scope-51a6xp, questions 2 to 5).
//
// By page, the default tab, is a list over a strip (html-style rule 11,
// through kits/linked-swiper.js). A row is a target, a page file or an app
// view, newest first by its latest own change or walkthrough. Its card lists
// the merged pull requests that changed its own files, its newest
// walkthroughs, and, apart from those, the ones that reached it only through shared
// files. lib/kits/page-reach.js decides which files are a target's own from
// docs/components.csv and docs/kits.csv, as the FAB sidebar's Render tab
// does (inquiry page-changes-abbayb), so the two read one mapping. A change
// links its pull request, the target pinned at the merge commit, the
// walkthrough the PR guide names (look=<id>) at that commit, and the session
// the body names. The view reads the last 60 merged, or 200, pull requests and
// each one's files (kits/pulls.js). A change touching only shared files makes
// no row of its own.
//
// Walkthroughs, the second tab, lists every walkthrough stored once and
// opened by a short id. web-tools-private keeps each one as
// looks/<yyyy>/<mm>/<id>.json, written by python/look-link.py save:
// { id, intro, steps, page, session, made }. Its short link is
// <page>#look=<id>, which lib/kits/look.js reads back with the reader's
// token. This view lists that folder and keeps each file's text on the device
// under its blob sha, so a visit reads only the new ones. A row is the intro (else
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
  const DB = 'web-tools-looks', WHERE = 'alpineComponents/looks.js';
  const HUB = 'mehrlander/web-tools';
  const MERGED = [60, 200];  // merged pull requests By page reads: the first, or the wider choice
  const FEW = 5;             // walkthroughs a page's card lists before its link to all of them
  const esc = (s) => window.esc(String(s ?? ''));

  // The site address of a page with one more key in its fragment.
  const pageLink = (page, frag) => {
    const p = String(page || '').replace(/^\//, '');
    return SITE + p + (p.includes('#') ? '&' : '#') + frag;
  };
  const shortLink = (rec) => pageLink(rec.page, 'look=' + encodeURIComponent(rec.id));
  // What a row says: the intro, else the first message, else the id.
  const title = (rec) => String(rec.intro || (rec.steps || []).map((s) => s && s.say).find(Boolean) || rec.id || '').trim();
  // Newest first, by when it was made, then by id, which opens with the day.
  const order = (a, b) => String(b.made || '').localeCompare(String(a.made || '')) || String(b.id).localeCompare(String(a.id));
  // What an address opens, in words with its icon: the document a viewer page
  // shows, the app's view and tab, another app's, or the page's file name.
  function opens(page) {
    const p = String(page || '').replace(/^\//, ''), url = new URL(p, SITE);
    const q = url.searchParams, f = new URLSearchParams(url.hash.slice(1));
    const words = (s) => String(s || '').replace(/^.*\//, '').replace(/[-_]+/g, ' ');
    const shown = f.get('data') || f.get('gh') || q.get('src') || '';
    const path = /^[^:]+:(.+)$/.exec(shown.replace(/[?#].*$/, ''))?.[1];
    if (path) return { icon: /\.html?$/.test(path) ? 'ph-file-html' : 'ph-file-text', name: path.split('/').pop() };
    if (!p.startsWith('app/')) return { icon: 'ph-file-html', name: url.pathname.split('/').pop() + (f.get('pr') ? ' ' + words(f.get('gh')) + '#' + f.get('pr') : '') };
    const say = (...parts) => ({ icon: 'ph-app-window', name: parts.filter(Boolean).join(' › ') });
    if (q.get('app')) return say(q.get('app').replace(/@.*$/, '').split('/').pop(), words(f.get('view')), f.get('tab')?.replace(/-/g, ' '));
    const floor = q.get('floor');
    if (!q.get('view')) return floor ? say(words(floor) + ' panel') : say('Web Tools');
    return say(window.LinkRoute?.viewName(q.get('view')) || q.get('view'), words(q.get('program') || q.get('tab')));
  }
  const row = (rec) => ({
    id: rec.id, title: title(rec), page: rec.page || '', made: rec.made || '',
    day: String(rec.made || '').slice(0, 10), steps: (rec.steps || []).length,
    href: shortLink(rec), session: window.RepoAddress.session(rec.session),
  });

  // A target's id in the address (web-tools:view/map → view/map), its label
  // (the view's name in the app, or the page's file name) and its live address.
  const targetId = (t) => String(t).replace(/^[^:]+:/, '');
  const targetLabel = (t) => { const p = targetId(t); return p.startsWith('view/') ? window.LinkRoute?.viewName(p.slice(5)) || '?view=' + p.slice(5) : p.replace(/^pages\//, ''); };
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
      const g = window.RecentRenders.readGuide(p.body), sha = String(p.merge_commit_sha || '').slice(0, 12);
      return { number: p.number, title: p.title || '', merged: p.merged_at || '', files: p.files || [],
        sentence: g.sentence, look: g.look, sha, session: window.RepoAddress.session(g.session) };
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

  // A card's body: the target's own changes, its newest walkthroughs, then
  // the changes that reached it through shared files.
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
    if (r.changes.length) parts.push(`<section class="flex flex-col gap-1" data-part="own">${head('ph-git-merge', 'Changes to this ' + (r.view ? 'view' : 'page'), r.changes.length, 'own-head')}<ul class="flex flex-col" role="list">${r.changes.map((c) => changeHtml(c, true)).join('')}</ul></section>`);
    if (r.looks.length) parts.push(`<section class="flex flex-col gap-1" data-part="looks">${head('ph-footprints', 'Walkthroughs', r.looks.length, 'looks-head')}<ul class="flex flex-col" role="list">${r.looks.slice(0, FEW).map((l) => `<li class="flex min-w-0 items-center gap-2 border-t border-base-200 py-2 first:border-t-0">
        <a href="${esc(l.href)}" target="_blank" rel="noopener" class="min-w-0 flex-1 text-base hover:text-primary">${esc(l.title)}</a>
        <span class="flex-none font-mono text-xs tabular-nums text-base-content/60">${esc(l.day)}</span>${icon(l.session, 'ph-terminal-window', 'The session that made it')}</li>`).join('')}</ul>${r.looks.length > FEW
        ? `<a href="${SITE}app/?view=rendered&amp;tab=walkthroughs&amp;item=${esc(encodeURIComponent(r.id))}" data-rnd-walks="${esc(r.id)}" class="link link-hover self-start text-base text-primary">All ${r.looks.length} walkthroughs</a>` : ''}</section>`);
    if (r.shared.length) parts.push(`<section class="flex flex-col gap-1" data-part="shared">${head('ph-share-network', 'Changes to shared code', r.shared.length, 'shared-head')}<ul class="flex flex-col" role="list">${r.shared.map((c) => changeHtml(c, false)).join('')}</ul></section>`);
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

  window.Looks = { ROOT, pageLink, shortLink, title, order, row, opens, targetId, targetLabel, targetHref, pinnedHref, pageRows, cardHtml, rowHtml };

  document.addEventListener('alpine:init', () => Alpine.data('looks', () => ({
    description: 'Rendered: each page or app view with the merged pull requests that reached it, its own files apart from shared ones, and the walkthroughs that open on it; the stored walkthroughs as a second tab.',
    loading: true, error: '', rows: [], left: null,
    // Declared, since a name Alpine finds on no scope goes on the app's own.
    _swiper: null, _read: null, gh: null, hub: null, started: null,
    // The wider or narrower reach of By page, and the page Walkthroughs is
    // narrowed to (a target's id, 'other' for an address that is none).
    reaches: MERGED, reach: MERGED[0], only: '',
    pane: 'pages', pagesBusy: false, pagesError: '', pagesLeft: null, pageRows: [], sharedOnly: 0, prCount: 0, sel: '',
    get panes() {
      return [
        { key: 'pages', label: 'By page', icon: 'ph-browsers', note: 'Each page or view with the merged changes that reached it and the walkthroughs that open on it' },
        { key: 'walkthroughs', label: 'Walkthroughs', icon: 'ph-footprints', note: 'Every stored walkthrough, newest first' },
      ];
    },
    get store() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get token() { return window.GH.token(); },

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
          <span x-show="pane === 'pages'" class="flex items-center gap-2 text-sm text-base-content/70">
            <span class="flex items-center gap-1.5" role="group" aria-label="Merged pull requests read" data-at="rendered-reach">
              <i class="ph ph-git-merge text-base"></i>Last
              <span class="join">
                <template x-for="n in reaches" :key="n">
                  <button type="button" @click="setReach(n)" :aria-pressed="String(reach === n)" :disabled="pagesBusy"
                          class="btn btn-xs join-item tabular-nums cursor-pointer" :class="reach === n && 'btn-active'" x-text="n"></button>
                </template>
              </span>merges</span>
            <span x-show="sharedOnly" class="flex items-center gap-1 whitespace-nowrap"><i class="ph ph-share-network text-base"></i><span class="tabular-nums" x-text="sharedOnly + ' shared only'"></span></span>
          </span>
        </div>
        <div x-show="pane === 'pages'" class="flex min-h-0 min-w-0 flex-1 flex-col gap-2" data-at="rendered-pages">
          <div x-show="pagesBusy" class="flex items-center gap-2 py-3 text-base text-base-content/70">
            <span class="loading loading-spinner loading-sm"></span> Reading merged pull requests
          </div>
          <div x-show="pagesError" class="alert alert-error px-3 py-2">
            <i class="ph ph-warning-circle"></i><span x-text="pagesError"></span>
          </div>
          <p x-show="!pagesBusy && !pagesError && (error || left)" class="px-1 text-sm text-error" x-text="error || left?.text" :data-title-tip="left?.tip || null" data-at="rendered-unread"></p>
          <div x-show="pagesLeft" class="px-1 text-sm text-error" x-text="pagesLeft?.text" :data-title-tip="pagesLeft?.tip || null" data-at="rendered-left"></div>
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
        <div x-show="rows.length" class="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Page" data-at="walk-pages">
          <template x-for="p in walkPages" :key="p.id">
            <button type="button" @click="setOnly(p.id)" :aria-pressed="String(only === p.id)"
                    class="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium"
                    :class="only === p.id ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
              <span x-text="p.label"></span><span class="font-mono tabular-nums opacity-70" x-text="p.n"></span></button>
          </template>
        </div>
        <template x-for="d in walkDays" :key="d.day">
        <section class="flex min-w-0 flex-col gap-1">
        <h3 class="flex items-baseline gap-1.5 px-1 pt-2 text-base font-semibold text-base-content/80"><span x-text="d.label"></span><span class="font-mono text-sm font-normal tabular-nums text-base-content/60" x-text="d.rows.length"></span></h3>
        <ul class="flex min-w-0 flex-col rounded-box border border-base-200 bg-base-100" role="list" data-pattern="list" data-part="list">
          <template x-for="r in d.rows" :key="r.id">
            <li class="flex min-w-0 items-center gap-3 border-t border-base-200 px-3 py-2 first:border-t-0" data-part="item" :data-at="'look-' + r.id">
              <a :href="r.href" target="_blank" rel="noopener" class="flex min-w-0 flex-1 flex-col gap-0.5 hover:text-primary" data-part="title">
                <span class="flex min-w-0 items-center gap-1.5 text-sm text-base-content/70" data-part="meta" :data-title-tip="r.page">
                  <i class="ph flex-none" :class="r.opens.icon"></i>
                  <span class="truncate font-medium" x-text="r.opens.name"></span>
                  <span class="flex-none text-base-content/60" x-text="window.plural(r.steps, 'step')"></span>
                </span>
                <span class="line-clamp-2 text-base" x-text="r.title"></span>
              </a>
              <a x-show="r.session" :href="r.session" target="_blank" rel="noopener"
                 class="btn btn-ghost btn-sm btn-square flex-none" data-title-tip="The session that made it" aria-label="The session that made it">
                <i class="ph ph-terminal-window text-lg"></i></a>
            </li>
          </template>
        </ul>
        </section>
        </template>
        <p x-show="left" class="text-sm text-base-content/60" x-text="left?.text" :data-title-tip="left?.tip || null"></p>
        </div>
      </div>`,

    init() {
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the FAB sidebar's Data tab and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.ViewDeclarations?.declare?.('rendered', { model: /* view-model */ {
        tabs: [
          { tab: '',
            shape: 'collection', row: 'One page or app view that a merged pull request changed or a walkthrough opens on.',
            key: 'the target: pages/<name>.html or view/<key>',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/pulls?state=closed', kind: 'endpoint', role: 'base', note: 'mehrlander/web-tools; the last 60 merged, or 200. A pull request that changes a target\'s own file makes its row' },
              { source: 'mehrlander/web-tools-private:looks/{yyyy}/{mm}/{id}.json', kind: 'file', role: 'base', note: 'a walkthrough makes a row for the page it opens on; kept by blob sha', cache: 'indexedDB:web-tools-looks' },
              { source: 'GET /repos/{owner}/{repo}/pulls/{number}/files', kind: 'endpoint', role: 'joined', on: 'pull request number', cache: 'indexedDB:web-tools-kept-files/blobs', note: 'the files that decide which targets a change reaches' },
              { source: 'POST /graphql (MergedFiles)', kind: 'endpoint', role: 'joined', on: 'pull request node id', cache: 'indexedDB:web-tools-kept-files/blobs', note: 'the same files, 25 pull requests to a request, asked first' },
              { source: 'mehrlander/web-tools:docs/components.csv', kind: 'file', role: 'joined', on: 'changed file path', note: 'maps a component to the pages and views it shows in' },
              { source: 'mehrlander/web-tools:docs/kits.csv', kind: 'file', role: 'joined', on: 'changed file path', note: 'maps a kit to the pages and components that load it' },
            ],
          },
          { tab: 'walkthroughs',
            shape: 'collection', row: 'One stored walkthrough.',
            key: 'the walkthrough id',
            sources: [
              { source: 'mehrlander/web-tools-private:looks/{yyyy}/{mm}/{id}.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-looks', note: 'listed whole, then read by blob sha' },
            ],
          },
        ],
      } /* /view-model */ });
      window.mountTemplate(this);
      this.pane = window.__app?.renderedTab === 'walkthroughs' ? 'walkthroughs' : 'pages';
      if (this.pane === 'walkthroughs') this.only = window.__app?.renderedItem || '';
      this.$el.addEventListener('click', (e) => {
        const all = e.target.closest?.('[data-rnd-walks]');
        if (!all || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        this.only = all.dataset.rndWalks;
        this.setPane('walkthroughs');
      });
      this.started = window.GH.job('Rendered: walkthroughs', 'arrival', () => this.start());
      if (this.pane === 'pages') window.GH.job('Rendered: pages', 'arrival', () => this.readPages());
      if (window.__app) {
        // Back and Forward move the tab and the open row through the shell's address.
        this.$watch(() => window.__app.renderedTab, (t) => this.setPane(t === 'walkthroughs' ? 'walkthroughs' : 'pages', true));
        this.$watch(() => window.__app.renderedItem, (id) => {
          if (this.pane === 'walkthroughs') this.only = id || '';
          else if (id && id !== this.sel && this.byId(id)) this._swiper?.pick(id);
        });
      }
    },
    destroy() { this._swiper?.destroy(); },

    setPane(k, fromAddress) {
      this.pane = k;
      if (!fromAddress) window.__app?.setRendered?.({ tab: k === 'walkthroughs' ? 'walkthroughs' : '', item: k === 'pages' ? this.sel : this.only });
      if (k !== 'pages') return;
      if (!this.pageRows.length && !this.pagesBusy) window.GH.job('Rendered: pages', 'gesture', () => this.readPages());
      else this.$nextTick(() => this.mount());
    },
    setOnly(id) {
      this.only = this.only === id ? '' : id;
      window.__app?.setRendered?.({ tab: 'walkthroughs', item: this.only });
    },
    setReach(n) {
      if (n === this.reach) return;
      this.reach = n;
      return window.GH.job('Rendered: pages', 'gesture', () => this.readPages());
    },
    // The pages the stored walkthroughs open on, the most walked first, and
    // the rows of the chosen one by day.
    get walkPages() {
      const by = new Map();
      for (const r of this.rows) by.set(r.target, (by.get(r.target) || 0) + 1);
      return [...by].map(([id, n]) => ({ id, n, label: id === 'other' ? 'Other' : targetLabel(id) }))
        .sort((a, b) => (a.id === 'other') - (b.id === 'other') || b.n - a.n || a.label.localeCompare(b.label));
    },
    get walkDays() {
      const by = new Map(), on = this.only && this.rows.some((r) => r.target === this.only);
      for (const r of this.rows) if (!on || r.target === this.only) by.set(r.day, [...(by.get(r.day) || []), r]);
      return [...by].map(([day, rows]) => ({ day, rows,
        label: new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) }));
    },
    byId(id) { return this.pageRows.find((r) => r.id === id); },

    async start() {
      try {
        if (!this.token) { this.error = 'Sign in with a GitHub token to list the stored walkthroughs.'; return; }
        this.gh = this.gh || new GH({ token: this.token, repo: this.store, ref: 'main' });
        await this.read();
      } catch (e) {
        this.error = ROOT + ': ' + (e?.message || e);
      } finally {
        this.loading = false;
      }
    },

    // The kits that name a page and what an address opens.
    async namers() {
      if (!window.PageReach) await gh.load('kits/page-reach.js');
      if (!window.LinkRoute) await gh.load('kits/link-route.js');
    },
    // The kits the strip draws with, from the pre-build's cache in the app.
    async deps() {
      await this.namers();
      if (!window.RecentRenders) await gh.load('kits/recent-renders.js');
      if (!window.Csv) await gh.load('kits/csv.js');
      if (!window.Pulls) await gh.load('kits/pulls.js');
      if (!window.TitleTip) await gh.load('kits/title-tip.js');
      if (!window.swipeDeck) await gh.load('kits/swipe-deck.js');
      if (!window.dragSplitter) await gh.load('kits/drag-splitter.js');
      if (!window.linkedSwiper) await gh.load('kits/linked-swiper.js');
    },

    // By page: the two registries PageReach reads, the last `reach` merged pull
    // requests, and each one's files (kits/pulls.js).
    async readPages() {
      this.pagesBusy = true; this.pagesError = '';
      try {
        if (!this.token) throw new Error('Sign in with a GitHub token to read merged pull requests.');
        const hub = this.hub = this.hub || new GH({ token: this.token, repo: HUB, ref: 'main' });
        const closedPage = (n) => hub.req('pulls?state=closed&sort=updated&direction=desc&per_page=100' + (n > 1 ? '&page=' + n : ''));
        const [comp, kits, ...closed] = await Promise.all([
          hub.get('docs/components.csv'), hub.get('docs/kits.csv'),
          ...(this.reach > MERGED[0] ? [1, 2, 3] : [1]).map(closedPage), this.deps(),
        ]);
        const index = window.PageReach.index(window.Csv.rows(comp.text), window.Csv.rows(kits.text));
        const merged = [...new Map(closed.flat().filter((p) => p?.merged_at).map((p) => [p.number, p])).values()]
          .sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, this.reach);
        const idOf = (p) => ({ repo: HUB, number: p.number, nodeId: p.node_id });
        const { files, unread } = await window.Pulls.files(merged.map(idOf), { token: this.token });
        if (unread.length && !files.size) throw new Error('What merged pull requests changed could not be read: ' + unread[0].error);
        this.pagesLeft = GH.leftOut(unread, 'pull request');
        const pulls = merged.filter((p) => files.has(window.Pulls.id(idOf(p)))).map((p) => ({ ...p, files: files.get(window.Pulls.id(idOf(p))) }));
        this.prCount = pulls.length;
        this._read = [window.PageReach, index, pulls];
        this.drawPages();
        this.pagesBusy = false;
        await this.started;
        if (this.rows.length) this.drawPages();
      } catch (e) {
        this.pagesError = e?.message || String(e);
      } finally {
        this.pagesBusy = false;
      }
    },
    // The rows from what is read so far: the walkthroughs join when they land.
    drawPages() {
      const out = pageRows(...this._read, this.rows);
      this.sharedOnly = out.sharedOnly;
      this.pageRows = out.rows;
      this.sel = [window.__app?.renderedItem, this.sel, out.rows[0]?.id].find((id) => this.byId(id)) || '';
      this.$nextTick(() => this.mount(true));
    },

    // The list over the strip, drawn once the rows are in and the tab shows,
    // since the kit lays out by the width it measures.
    mount(redraw) {
      if (this.pane !== 'pages' || !this.pageRows.length || !this.$refs.list || !window.linkedSwiper) return;
      if (this._swiper && !redraw) { this._swiper.paint(); return; }
      this.$refs.list.innerHTML = this.pageRows.map(rowHtml).join('');
      if (this._swiper) { this._swiper.mount(); return; }
      this._swiper = linkedSwiper.attach({
        root: this.$refs.root, list: this.$refs.list, detail: this.$refs.card, key: 'rnd',
        ids: () => this.pageRows.map((r) => r.id), sel: () => this.sel,
        noun: 'page', dragSplitter: 'rendered-list', listMax: 'max-h-[38vh]', tightBelow: 0,
        name: (id) => { const r = this.byId(id); return r ? { title: r.label, when: r.day } : {}; },
        body: (id) => { const r = this.byId(id); return r ? cardHtml(r) : ''; },
        empty: '',
        onPick: (id) => { this.sel = id; if (this.pane === 'pages') window.__app?.setRendered?.({ item: id }); },
      });
      const keep = () => linkedSwiper.mark(this.$refs.list, 'rnd', this.sel);
      requestAnimationFrame(() => requestAnimationFrame(keep));
    },

    // The folder's list, then the texts this device has not kept: many of one
    // month in one request, the rest one by one. A folder that is not found
    // is said, since a token without the store reads the same.
    async read() {
      if (!window.UserCalls) await gh.load('kits/user-calls.js');
      await this.namers();
      const g = this.gh, store = window.UserCalls.shaStore(DB);
      const kept = (p) => p.catch((e) => { window.__note?.(e, { where: WHERE, why: 'This device keeps no walkthroughs, so each visit reads them again' }); });
      const tree = await GH.found(g.req('git/trees/main:' + ROOT + '?recursive=1', GH.FRESH));
      if (!tree) { this.error = ROOT + '/ not found in ' + this.store.split('/').pop(); return; }
      const files = (tree?.tree || []).filter((f) => f.type === 'blob' && f.path.endsWith('.json'));
      const texts = await kept(store.getMany(files.map((f) => f.sha))) || new Map(), months = new Map(), fresh = [];
      for (const f of files) if (!texts.has(f.sha)) {
        const m = f.path.slice(0, f.path.lastIndexOf('/'));
        months.set(m, [...(months.get(m) || []), f.sha]);
      }
      const add = (sha, text) => { texts.set(sha, text); fresh.push([sha, text]); };
      await Promise.all([...months].map(async ([m, shas]) => { for (const e of await g.folderTexts(ROOT + '/' + m, shas)) add(...e); }));
      const { got, unread } = await GH.readEach(files, async (f) => {
        if (!texts.has(f.sha)) add(f.sha, new TextDecoder().decode(await g._blobBytes(f.sha)));
        const rec = JSON.parse(texts.get(f.sha));
        return { ...rec, id: rec.id || f.path.split('/').pop().slice(0, -5) };
      }, { where: WHERE, what: 'walkthrough', id: (f) => f.path });
      this.left = GH.leftOut(unread, 'walkthrough');
      this.rows = got.sort(order).map((rec) => ({ ...row(rec), opens: opens(rec.page), target: targetId(window.PageReach.ofPage(rec.page)) || 'other' }));
      if (fresh.length) kept(store.putMany(fresh).then(() => store.keep(new Set(files.map((f) => f.sha)))));
    },
  })));
})();
