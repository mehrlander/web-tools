// floor-matters.js: the floor panel's Matters tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE MATTERS TAB (inquiry matters-gz4meg): the open matters from the
// registry's matters/ (kits/matters.js), each its title (the why its held
// documentation edits were made in the title's tip), how many documents and
// edits it covers, and a drafted icon while the owner has not reviewed it.
// The title opens the
// matter's page (pages/matter.html); its files icon opens its group in the
// Docs view. The page itself does not scroll: its head stays put and the
// list scrolls inside the rest of the page at any height (the page box in
// fab.js is a bounded column; this file's root is display: contents).
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page, so its methods run in the
// panel's scope (Alpine merges it), which lends _savedToken, _selfLoad, _age
// and floorLink. Read on showing the tab, at most once a minute unless
// forced. Registered as Alpine.data('floorMattersTab'), at once when Alpine is
// already running (the panel loads this file on demand), on alpine:init
// otherwise; window.__floorParts.matters says it is there.
function registerFloorMatters() {
  Alpine.data('floorMattersTab', () => ({
    mattersRows: [], mattersError: '', mattersLoading: false, mattersAt: 0,
    get mattersDrafted() { return this.mattersRows.filter(m => m.drafted).length; },
    init() {
      if (this.bottom === 'matters') this.loadMatters();
      this.$watch('bottom', (v) => { if (v === 'matters') this.loadMatters(); });
    },
    async loadMatters(force) {
      if (this.mattersLoading || (!force && this.mattersAt && Date.now() - this.mattersAt < 60000)) return;
      const token = this._savedToken();
      if (!token) { this.mattersError = 'Save a GitHub token to read the matters: they are in a private repository.'; return; }
      this.mattersLoading = true; this.mattersError = '';
      try {
        if (!window.Matters) await this._selfLoad('kits/matters.js', () => !!window.Matters);
        const M = window.Matters;
        this.mattersRows = (await M.list({ token, fresh: !!force })).filter(m => m.status === 'open').map(m => ({
          id: m.id, title: m.title, why: m.why, drafted: !!m.drafted, at: m.updated, href: M.href(m),
          page: M.page(m), docs: m.releases.length, edits: m.releases.reduce((n, x) => n + (x.edits ? x.edits.length : 1), 0),
        }));
        this.mattersAt = Date.now();
      } catch (e) {
        this.mattersError = 'Could not read the matters: ' + (e?.message || e);
      } finally { this.mattersLoading = false; }
    },
    template: `
          <div class="shrink-0 flex items-baseline gap-2 px-1 text-xs text-base-content/60" data-fab-matters-head>
            <span class="tabular-nums" x-text="mattersRows.length + (mattersRows.length === 1 ? ' open matter' : ' open matters')"></span>
            <span x-show="mattersDrafted" class="tabular-nums" x-text="mattersDrafted + ' drafted, awaiting review'"></span>
            <button type="button" @click="loadMatters(true)" class="ml-auto cursor-pointer hover:text-base-content" data-fab-matters-reload
                    aria-label="Read the matters again" data-title-tip="Read the matters again"><i class="ph ph-arrow-clockwise text-sm" :class="mattersLoading &amp;&amp; 'animate-spin'"></i></button>
          </div>
          <div x-show="mattersError" class="shrink-0 text-sm text-base-content/60 px-1 py-2" x-text="mattersError"></div>
          <div x-show="!mattersError &amp;&amp; mattersLoading &amp;&amp; !mattersRows.length" class="shrink-0 text-sm text-base-content/50 px-1 py-2">Reading the matters…</div>
          <div x-show="!mattersError &amp;&amp; !mattersLoading &amp;&amp; mattersAt &amp;&amp; !mattersRows.length" class="shrink-0 text-sm text-base-content/50 px-1 py-2">No matter is open.</div>
          <ul x-show="mattersRows.length" class="flex-1 min-h-0 overflow-y-auto overscroll-y-contain grid content-start gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Matters" data-fab-matters-list>
            <template x-for="m in mattersRows" :key="m.id">
              <li class="flex flex-col gap-0.5 min-w-0 px-1 py-1.5 border-b border-base-300" :data-fab-matter="m.id">
                <div class="flex items-baseline gap-1.5 min-w-0">
                  <a :href="m.page" target="_blank" rel="noopener" data-fab-matter-link
                     class="min-w-0 truncate text-sm font-medium hover:text-primary" x-text="m.title" :data-title-tip="m.why" :data-title-tip-lead="m.title"></a>
                  <i x-show="m.drafted" class="ph ph-scribble-loop shrink-0 self-center text-sm text-base-content/50" role="img" aria-label="Drafted" data-fab-matter-drafted
                     data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
                </div>
                <div class="flex items-baseline gap-2 min-w-0 text-xs text-base-content/60">
                  <span class="flex-1"></span>
                  <span class="shrink-0 tabular-nums" x-text="m.docs + (m.docs === 1 ? ' doc, ' : ' docs, ') + m.edits + (m.edits === 1 ? ' edit' : ' edits')"></span>
                  <span x-show="m.at" class="shrink-0 font-mono tabular-nums text-base-content/50" x-text="_age(m.at)" :data-title-tip="'Updated ' + m.at"></span>
                  <a :href="m.href" @click="floorLink($event, m.href)" class="shrink-0 cursor-pointer hover:text-primary" aria-label="Its group in the Docs view"
                     data-title-tip="Its group in the Docs view" data-fab-matter-docs><i class="ph ph-files text-sm"></i></a>
                </div>
              </li>
            </template>
          </ul>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorMatters();
else document.addEventListener('alpine:init', registerFloorMatters);
(window.__floorParts = window.__floorParts || {}).matters = true;
