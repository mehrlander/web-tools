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
// Mounted by estate.js as x-data="looks()". Exposes window.Looks for the suite.

(() => {
  const ROOT = 'looks';
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const READS = 6;           // files read at once
  const READ = new Map();    // sha -> record, for the life of the page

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

  window.Looks = { ROOT, pageLink, shortLink, sessionHref, title, order, row };

  document.addEventListener('alpine:init', () => Alpine.data('looks', () => ({
    description: 'Walkthroughs: every walkthrough stored once and opened by a short id (#look=), newest first, each with its intro, its day, its page and the session that made it.',
    loading: true, error: '', rows: [], missed: 0,
    get store() { return window.__shell?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get token() { return window.TOKEN || window.ghAuth?.resolve() || ''; },

    template: `
      <div class="flex min-w-0 flex-col gap-2" data-looks>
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
      </div>`,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.start();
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
