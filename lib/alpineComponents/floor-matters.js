// floor-matters.js: the floor panel's Matters tab (fab.js, FLOOR_PARTS), in
// a file of its own so a page loads it the first time the tab is shown
// (Code program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE MATTERS TAB IS THE DOCKET (inquiry matters-gz4meg; the owner,
// 2026-12-18: "a clean list of matters well framed would possibly help
// streamline all of that"): the open matters from the registry's matters/
// in the order the owner approves their held wording, by kits/matter-docket.js,
// which states the order, the grouping and the seam to matter/1 fields.
// Sections Ready, Blocked and Stale; matters that share a held release sit
// in one bordered group, its shared holds in the link icon's tip. A row is
// the matter's place in the order, its title opening its page
// (pages/matter.html, which has the Approve control), its condition on one
// line, the documents its edits touch, and its edit count with words removed
// and added. The counts are the audit's until the held releases are read,
// then live. A blocked row names what it waits on.
//
// The cards icon on a row opens the matter in place: the Swipe Deck
// takeover (kits/swipe-deck.js), one card a matter in docket order, each
// card the matter view pages/matter.html mounts (alpineComponents/
// matter-brief.js), so the owner can step through the docket and approve
// from the card. The floor panel goes away while the deck is open and comes
// back on the last matter viewed. The files icon opens the matter's group in the Docs view.
// The page itself does not scroll: its head stays put and the list scrolls
// inside the rest of the page at any height (the page box in fab.js is a
// bounded column; this file's root is display: contents).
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
    mattersSections: [], mattersError: '', mattersLoading: false, mattersAt: 0, mattersLive: false,
    get mattersItems() { return this.mattersSections.flatMap(s => s.groups.flatMap(g => g.items)); },
    get mattersCounts() { const all = this.mattersItems; return (window.MatterDocket?.STATES || []).map(s => ({ key: s.key, label: s.label, n: all.filter(it => it.state === s.key).length })).filter(c => c.n); },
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
        if (!window.MatterDocket) await this._selfLoad('kits/matter-docket.js', () => !!window.MatterDocket);
        const D = window.MatterDocket;
        const { matters, rows } = await D.read({ token, fresh: !!force });
        if (!this.mattersLive || force) { this.mattersSections = D.build(matters, rows); this.mattersLive = false; }
        this.mattersAt = Date.now();
        this.mattersLoading = false;
        // The live counts and holds, once the held releases are read.
        if (!window.DocReleases) await this._selfLoad('kits/doc-releases.js', () => !!window.DocReleases);
        if (!window.WordCounts) await this._selfLoad('kits/word-counts.js', () => !!window.WordCounts);
        const rels = await window.DocReleases.list({ token, fresh: !!force });
        this.mattersSections = D.build(matters, rows, new Map(rels.map(r => [r.id, r])));
        this.mattersLive = true;
      } catch (e) {
        this.mattersError = 'Could not read the matters: ' + (e?.message || e);
      } finally { this.mattersLoading = false; }
    },
    mattersCount(it) {
      const c = it.live || it.csv;
      if (!c) return null;
      return { edits: c.edits + (c.edits === 1 ? ' edit' : ' edits'), removed: '−' + c.removed, added: '+' + c.added, live: !!it.live };
    },
    mattersPage(it) { return window.Matters?.page?.(it.matter) || ''; },
    mattersDocs(it) { return window.Matters?.href?.(it.matter) || ''; },
    // The docket's matters as a Swipe Deck takeover, from the one tapped.
    async mattersOpen(id) {
      if (!window.swipeDeck) await this._selfLoad('kits/swipe-deck.js', () => !!window.swipeDeck);
      if (!window.__matterBriefRegistered) await this._selfLoad('alpineComponents/matter-brief.js', () => !!window.__matterBriefRegistered);
      const items = this.mattersItems, start = Math.max(0, items.findIndex(it => it.id === id));
      const stateOf = (it) => this.mattersSections.find(s => s.groups.some(g => g.items.includes(it)))?.label || '';
      // The floor panel would cover the deck's lower part and its footer, so
      // it goes away while the deck is open and comes back on the docket,
      // scrolled to the last matter viewed.
      let last = start;
      this.closeFloor?.();
      window.swipeDeck.open({
        count: items.length, start, title: 'Matter docket', icon: 'ph-target',
        onSlide: (i) => { last = i; },
        onClose: () => {
          this.openFloor?.('matters');
          setTimeout(() => document.querySelector('[data-fab-matter="' + items[last]?.id + '"]')?.scrollIntoView({ block: 'center' }), 350);
        },
        index: (i) => ({ title: (Number.isFinite(items[i].order) ? items[i].order + '. ' : '') + items[i].title, group: stateOf(items[i]) }),
        render: (i, slide, { setChrome } = {}) => {
          const it = items[i];
          setChrome?.({ sub: stateOf(it) + (Number.isFinite(it.order) ? ' · ' + it.order + ' of ' + items.length : ''),
            actions: [{ icon: 'ph-arrow-square-out', title: 'Open the matter page', onClick: () => window.open(this.mattersPage(it), '_blank', 'noopener') }] });
          if (slide.firstElementChild?.dataset.matterCard === it.id) return;
          const el = document.createElement('div');
          el.dataset.matterCard = it.id;
          el.__matterOpts = { id: it.id };
          el.setAttribute('x-data', 'matterBrief($el.__matterOpts)');
          slide.replaceChildren(el);
          Alpine.initTree(el);
        },
        release: (i, slide) => { const el = slide.firstElementChild; if (el) Alpine.destroyTree(el); },
      });
    },
    template: `
          <div class="shrink-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1 text-xs text-base-content/60" data-fab-matters-head>
            <span class="tabular-nums" x-text="mattersItems.length + (mattersItems.length === 1 ? ' open matter' : ' open matters')"></span>
            <template x-for="c in mattersCounts" :key="c.key">
              <span class="tabular-nums" :data-fab-matters-count="c.key"><span class="font-semibold" x-text="c.n"></span> <span x-text="c.label.toLowerCase()"></span></span>
            </template>
            <span x-show="mattersItems.length &amp;&amp; !mattersLive" class="inline-flex items-center gap-1" data-fab-matters-live
                  data-title-tip="Counts from the Words audit until the held releases are read"><span class="loading loading-spinner loading-xs"></span>counts</span>
            <button type="button" @click="loadMatters(true)" class="ml-auto cursor-pointer hover:text-primary" data-fab-matters-reload
                    aria-label="Read the matters again" data-title-tip="Read the matters again"><i class="ph ph-arrow-clockwise text-sm" :class="mattersLoading &amp;&amp; 'animate-spin'"></i></button>
          </div>
          <div x-show="mattersError" class="shrink-0 text-sm text-base-content/60 px-1 py-2" x-text="mattersError"></div>
          <div x-show="!mattersError &amp;&amp; mattersLoading &amp;&amp; !mattersSections.length" class="shrink-0 text-sm text-base-content/50 px-1 py-2">Reading the matters…</div>
          <div x-show="!mattersError &amp;&amp; !mattersLoading &amp;&amp; mattersAt &amp;&amp; !mattersSections.length" class="shrink-0 text-sm text-base-content/50 px-1 py-2">No matter is open.</div>
          <div x-show="mattersSections.length" class="flex-1 min-h-0 overflow-y-auto overscroll-y-contain flex flex-col gap-3 pb-2" aria-label="Matter docket" data-fab-matters-list>
            <template x-for="s in mattersSections" :key="s.key">
              <section class="grid content-start gap-x-6 gap-y-1.5 @2xl:grid-cols-2" :data-fab-matters-section="s.key">
                <div class="col-span-full sticky top-0 z-[1] flex items-baseline gap-2 bg-base-100 px-1 pt-1 text-xs font-semibold uppercase tracking-wide"
                     :class="s.key === 'ready' ? 'text-success' : s.key === 'blocked' ? 'text-warning' : 'text-base-content/50'">
                  <span x-text="s.label"></span>
                  <span class="tabular-nums font-normal" x-text="s.groups.reduce((n, g) => n + g.items.filter(it => it.state === s.key).length, 0)"></span>
                </div>
                <template x-for="g in s.groups" :key="g.key">
                  <div class="flex min-w-0 flex-col" :class="g.items.length > 1 ? 'col-span-full rounded-box border border-base-300 border-l-4 border-l-primary/50 px-1' : ''"
                       :data-fab-matter-group="g.items.length > 1 ? g.key : null">
                    <div x-show="g.items.length > 1" class="flex items-center gap-1 px-1 pt-1 text-xs text-base-content/60">
                      <i class="ph ph-link-simple text-sm" role="img" aria-label="Shares held releases"
                         :data-title-tip-lead="g.items.length + ' matters land together'" :data-title-tip="'Shared holds: ' + g.shared.join(', ')"></i>
                      <span class="font-mono truncate min-w-0" x-text="g.shared.length + (g.shared.length === 1 ? ' shared hold' : ' shared holds')"></span>
                    </div>
                    <ul class="grid content-start gap-x-6" :class="g.items.length > 1 ? '@2xl:grid-cols-2' : ''" role="list">
                      <template x-for="it in g.items" :key="it.id">
                        <li class="flex flex-col gap-0.5 min-w-0 px-1 py-1.5 border-b border-base-200 last:border-b-0" :data-fab-matter="it.id" :data-state="it.state">
                          <div class="flex items-baseline gap-1.5 min-w-0">
                            <span class="w-5 shrink-0 text-right font-mono text-xs tabular-nums text-base-content/50" x-text="Number.isFinite(it.order) ? it.order : '·'"></span>
                            <a :href="mattersPage(it)" target="_blank" rel="noopener" data-fab-matter-link
                               class="min-w-0 truncate text-sm font-medium cursor-pointer hover:text-primary" x-text="it.title" :data-title-tip="it.why" :data-title-tip-lead="it.title"></a>
                            <i x-show="it.drafted" class="ph ph-note-pencil shrink-0 self-center text-sm text-base-content/50" role="img" aria-label="Drafted" data-fab-matter-drafted
                               data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review"></i>
                            <span x-show="it.state !== s.key" class="badge badge-xs badge-soft shrink-0" :class="it.state === 'blocked' ? 'badge-warning' : 'badge-ghost'" x-text="it.state"></span>
                            <span class="flex-1"></span>
                            <button type="button" @click="mattersOpen(it.id)" class="shrink-0 self-center cursor-pointer hover:text-primary text-base-content/60" data-fab-matter-open
                                    aria-label="Show the matter here" data-title-tip="Show the matter here, then step through the docket"><i class="ph ph-cards-three text-base"></i></button>
                          </div>
                          <div class="pl-[1.625rem] min-w-0 truncate text-sm text-base-content/80" x-text="it.condition" :data-title-tip="it.condition" data-fab-matter-condition></div>
                          <div x-show="it.state === 'blocked' &amp;&amp; it.waits" class="pl-[1.625rem] flex items-baseline gap-1 min-w-0 text-xs text-base-content/70" data-fab-matter-waits>
                            <i class="ph ph-hourglass-medium self-center shrink-0 text-warning" role="img" aria-label="Waits on"></i>
                            <span class="truncate min-w-0" x-text="it.waits" :data-title-tip="it.waits" data-title-tip-lead="Waits on"></span>
                          </div>
                          <div class="pl-[1.625rem] flex items-baseline gap-2 min-w-0 text-xs text-base-content/60">
                            <span class="min-w-0 flex-1 truncate font-mono" x-text="it.documents.join(', ')" :data-title-tip="it.documents.join('\\n')" data-title-tip-lead="Documents" data-fab-matter-docs-list></span>
                            <template x-if="mattersCount(it)">
                              <span class="shrink-0 font-mono tabular-nums" :class="mattersCount(it).live ? '' : 'opacity-60'" data-fab-matter-count
                                    :data-title-tip="mattersCount(it).live ? 'Live: the held edits this matter covers, words removed and added' : 'From the Words audit; live counts follow'">
                                <span x-text="mattersCount(it).edits"></span>
                                <span class="text-error" x-text="mattersCount(it).removed"></span>
                                <span class="text-success" x-text="mattersCount(it).added"></span>
                              </span>
                            </template>
                            <a :href="mattersDocs(it)" @click="floorLink($event, mattersDocs(it))" class="shrink-0 cursor-pointer hover:text-primary" aria-label="Its group in the Docs view"
                               data-title-tip="Its group in the Docs view" data-fab-matter-docs><i class="ph ph-files text-sm"></i></a>
                          </div>
                        </li>
                      </template>
                    </ul>
                  </div>
                </template>
              </section>
            </template>
          </div>`,
  }));
}
if (window.Alpine && window.Alpine.data) registerFloorMatters();
else document.addEventListener('alpine:init', registerFloorMatters);
(window.__floorParts = window.__floorParts || {}).matters = true;
