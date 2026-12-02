// looks.js — the Walkthroughs tab of the app's Activity row: every walkthrough
// stored once and opened by a short id, newest first.
//
// web-tools-private keeps each one as looks/<yyyy>/<mm>/<id>.json, written by
// python/look-link.py save: { id, intro, steps, page, session, made }. Its
// short link is <page>#look=<id>, which lib/kits/look.js reads back with the
// reader's token. This view lists that folder, years then months then files,
// and reads each file as a blob by the sha its listing gives, keeping what it
// read for the life of the page, so a second visit reads only the listings.
//
// A row is the intro (else the first step's message, else the id), the day it
// was made, the page it opens on, and a link to the session that made it
// where the record names one. The row itself opens the walkthrough by its
// short link, in a new tab, so the app stays where it was.
//
// A second pane, By page, turns the list around (inquiry activity-scope-51a6xp,
// question 2): one row per page or app view, newest first, with the merged
// pull requests that changed that target's own files and the walkthroughs
// that open on it. lib/kits/page-reach.js decides which files are a target's
// own from docs/components.csv and docs/kits.csv; a change touching only
// shared files is counted once, not listed under every page. It reads the
// last MERGED merged pull requests and each one's files on its first visit.
//
// Mounted by estate.js as x-data="looks()". Exposes window.Looks for the suite.

(() => {
  const ROOT = 'looks';
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const READS = 6;           // files read at once
  const READ = new Map();    // sha -> record, for the life of the page
  const HUB = 'mehrlander/web-tools';
  const MERGED = 60;         // merged pull requests the By page pane reads
  const FILES = new Map();   // pull request number -> its changed files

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

  // A target's label and address: web-tools:view/map → ?view=map, a page → its path.
  const targetLabel = (t) => String(t).replace(/^[^:]+:/, '').replace(/^view\//, '?view=');
  const targetHref = (t) => { const p = String(t).replace(/^[^:]+:/, ''); return SITE + (p.startsWith('view/') ? 'app/?view=' + p.slice(5) : p); };
  const prHref = (n) => 'https://github.com/' + HUB + '/pull/' + n;

  window.Looks = { ROOT, pageLink, shortLink, sessionHref, title, order, row, targetLabel, targetHref };

  document.addEventListener('alpine:init', () => Alpine.data('looks', () => ({
    description: 'Walkthroughs: every walkthrough stored once and opened by a short id (#look=), newest first, each with its intro, its day, its page and the session that made it.',
    loading: true, error: '', rows: [], missed: 0,
    pane: 'list', pagesBusy: false, pagesError: '', pageRows: [], sharedOnly: 0, prCount: 0, open: '',
    get panes() {
      return [
        { key: 'list', label: 'Walkthroughs', icon: 'ph-footprints', note: 'Every stored walkthrough, newest first' },
        { key: 'pages', label: 'By page', icon: 'ph-browsers', note: 'Each page or view with the merged changes to its own files and the walkthroughs that open on it' },
      ];
    },
    setPane(k) { this.pane = k; if (k === 'pages' && !this.pageRows.length && !this.pagesBusy) this.readPages(); },
    get store() { return window.__shell?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get token() { return window.TOKEN || window.ghAuth?.resolve() || ''; },

    template: `
      <div class="flex min-w-0 flex-col gap-2" data-looks>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs" data-at="looks-panes">
            <template x-for="p in panes" :key="p.key">
              <button role="tab" @click="setPane(p.key)" :aria-selected="pane === p.key" :aria-label="p.label" :data-title-tip="p.note" :data-title-tip-lead="p.label"
                      class="flex flex-none items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="pane === p.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph text-lg" :class="p.icon"></i><span x-text="p.label"></span></button>
            </template>
          </div>
          <span x-show="pane === 'pages' && prCount" class="text-sm text-base-content/60"
                x-text="'Last ' + prCount + ' merged; ' + sharedOnly + ' changed shared files only'"
                data-title-tip="A change to a file several pages load, such as the FAB, is counted here once rather than listed under each page."></span>
        </div>
        <div x-show="pane === 'list'" class="flex min-w-0 flex-col gap-2">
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
                <span class="flex min-w-0 items-center gap-2 text-sm text-base-content/60" data-part="meta">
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
        <div x-show="pane === 'pages'" class="flex min-w-0 flex-col gap-2" data-at="looks-pages">
          <div x-show="pagesBusy" class="flex items-center gap-2 py-3 text-base text-base-content/70">
            <span class="loading loading-spinner loading-sm"></span> Reading merged pull requests
          </div>
          <div x-show="pagesError" class="alert alert-error px-3 py-2">
            <i class="ph ph-warning-circle"></i><span x-text="pagesError"></span>
          </div>
          <ul x-show="pageRows.length" class="flex min-w-0 flex-col rounded-box border border-base-200 bg-base-100" role="list" data-pattern="list" data-part="list">
            <template x-for="r in pageRows" :key="r.target">
              <li class="flex min-w-0 flex-col border-t border-base-200 first:border-t-0" data-part="item" :data-at="'page-' + r.label">
                <div class="flex min-w-0 items-center gap-3 px-3 py-2">
                  <button class="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left hover:text-primary" @click="open = open === r.target ? '' : r.target" :aria-expanded="open === r.target" data-part="title">
                    <span class="truncate font-mono text-base font-medium" x-text="r.label"></span>
                    <span class="flex min-w-0 items-center gap-2 text-sm text-base-content/60" data-part="meta">
                      <span class="font-mono tabular-nums" x-text="r.latest.slice(0, 10)"></span>
                      <span x-show="r.changes.length" class="flex items-center gap-1"><i class="ph ph-git-merge"></i><span x-text="r.changes.length"></span></span>
                      <span x-show="r.looks.length" class="flex items-center gap-1"><i class="ph ph-footprints"></i><span x-text="r.looks.length"></span></span>
                    </span>
                  </button>
                  <a :href="r.href" target="_blank" rel="noopener" class="btn btn-ghost btn-sm btn-square flex-none" data-title-tip="Open it" aria-label="Open it">
                    <i class="ph ph-arrow-square-out text-lg"></i></a>
                </div>
                <ul x-show="open === r.target" class="flex min-w-0 flex-col gap-1 px-3 pb-2 pl-6" role="list">
                  <template x-for="l in r.looks" :key="'l' + l.id">
                    <li class="flex min-w-0 items-center gap-2 text-sm">
                      <i class="ph ph-footprints flex-none text-base-content/60"></i>
                      <a :href="l.href" target="_blank" rel="noopener" class="truncate hover:text-primary" x-text="l.title"></a>
                      <span class="ml-auto flex-none font-mono tabular-nums text-base-content/60" x-text="l.day"></span>
                    </li>
                  </template>
                  <template x-for="c in r.changes" :key="'c' + c.number">
                    <li class="flex min-w-0 items-center gap-2 text-sm">
                      <i class="ph ph-git-merge flex-none text-base-content/60"></i>
                      <a :href="c.href" target="_blank" rel="noopener" class="truncate hover:text-primary" x-text="'#' + c.number + ' ' + c.title" :data-title-tip="c.files.join(', ')"></a>
                      <span class="ml-auto flex-none font-mono tabular-nums text-base-content/60" x-text="c.merged.slice(0, 10)"></span>
                    </li>
                  </template>
                </ul>
              </li>
            </template>
          </ul>
        </div>
      </div>`,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.started = this.start();
    },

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

    // Years, then months, then each month's files. A folder that is not there
    // yet is an empty store, not a failure.
    // The By page pane: the two registries PageReach reads, the last MERGED
    // merged pull requests, and each one's files, read six at a time and kept.
    async readPages() {
      this.pagesBusy = true; this.pagesError = '';
      try {
        if (!this.token) throw new Error('Sign in with a GitHub token to read merged pull requests.');
        await this.started;
        if (!window.PageReach) await window.gh.load('kits/page-reach.js');
        const R = window.PageReach;
        const hub = this.hub = this.hub || new GH({ token: this.token, repo: HUB, ref: 'main' });
        const [comp, kits, closed] = await Promise.all([
          hub.get('docs/components.csv'), hub.get('docs/kits.csv'),
          hub.req('pulls?state=closed&sort=updated&direction=desc&per_page=100'),
        ]);
        const index = R.index(R.csv(comp.text), R.csv(kits.text));
        const merged = (closed || []).filter((p) => p.merged_at)
          .sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, MERGED);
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
        const prs = merged.filter((p) => FILES.has(p.number))
          .map((p) => ({ number: p.number, title: p.title || '', merged: p.merged_at, files: FILES.get(p.number) }));
        const out = R.targets(index, prs, this.rows.map((r) => ({ ...r, page: r.page })));
        this.prCount = prs.length;
        this.sharedOnly = out.sharedOnly;
        this.pageRows = out.rows.map((r) => ({
          ...r, label: targetLabel(r.target), href: targetHref(r.target),
          changes: r.changes.map((c) => ({ ...c, href: prHref(c.number) })),
        }));
      } catch (e) {
        this.pagesError = e?.message || String(e);
      } finally {
        this.pagesBusy = false;
      }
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
