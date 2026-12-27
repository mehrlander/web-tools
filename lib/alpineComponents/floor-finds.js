// floor-finds.js: the Finds list of the floor panel's Prompts tab
// (fab.js, FLOOR_LISTS and FLOOR_PARTS), in a
// file of its own so a page loads it the first time the tab is shown (Code
// program, 2026-12-16; the owner's go-ahead: "Go ahead").
//
// THE FINDS TAB: the newest finds of the owner's finds log (web-tools-private
// lists/finds.json, read with kits/lists.js), FLOOR_FINDS of them, then as
// many more per tap of "Show more"; the line at the foot says how many of all
// of them are shown. A row keeps what was found
// apart from where it was asked (the owner, 2026-12-15). Its top line is the
// find's index (F<n>, finds.py's n, blank for an entry without one), its cue,
// which pins the find's panel-tip, and its age. Under the cue, the results:
// the hits drawn as the tab's panel draws them (Lists.hitRows: a glyph per
// kind, HIT_CAP rows), a pull request's and an inquiry's state read once the
// row is on screen, then "+N more", which opens the panel-tip on every hit. Last,
// the provenance: a muted "asked in" line naming the session it was asked in,
// with that session's emoji, linking to it. It is a line of its own rather
// than a panel-tip's, since the cue's panel-tip opens only on a hover where
// the pointer is fine, so on a phone it would never show. A hover on the cue
// there opens the find's panel-tip (FIND_TIP): its index, date and origin,
// and the owner's own words. Every link opens through floorLink, so it stays
// in the app where the app has a place for it. The list is read as
// kits/fab-finds.js says (_listRead), its rows at once from this device's last
// copy; the sessions' emoji and names follow with the session index, the last
// one read standing till then.
//
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
// Mounted by the panel inside the tab's page box, so its methods run in the
// panel's scope (Alpine merges it), which lends _listRead, _listHold,
// _listNote, _age, FLOOR_FINDS, _hitGlyph, _askedMark, _askedTitles,
// _findHitStates, floorLink and the shared panel-tip (FIND_TIP). The panel
// keeps _floorFind, the find an address names (&floor.find=), since its
// address reader sets it before the tab mounts. It hands the panel a handle
// (floorPartHandle): refresh for the ring, busy for its spinner, rows for
// the panel-tip, note for the line beside the switch and apply for an address
// read while it is mounted.
// Registered as Alpine.data('floorFindsTab'), at once when Alpine is already
// running (the panel loads this file on demand), on alpine:init otherwise;
// window.__floorParts.finds says it is there.
function registerFloorFinds() {
  Alpine.data('floorFindsTab', () => {
    // The finds as last read, { it, at }, newest first (null before the first
    // reading), and what _listRead keeps.
    let finds = null, list = null;
    // The rows that have been on screen, by id, and what watches for the rest.
    const seen = new Set();
    let watch = null;
    return {
    // The rows shown, how many finds the log holds, and _listRead's state.
    floorFinds: [], floorFindsTotal: 0, floorFindsShown: 0,
    floorFindsLoading: false, floorFindsError: '', floorFindsAt: 0, floorFindsAsOf: 0,
    init() {
      if (window.IntersectionObserver) watch = new window.IntersectionObserver((es) => {
        const now = es.filter(e => e.isIntersecting).map(e => e.target);
        for (const el of now) { watch.unobserve(el); seen.add(el.dataset.fabFind); }
        if (now.length) this._floorFindsMark();
      });
      this.floorPartHandle('finds', { refresh: (auto) => this.loadFloorFinds(true, auto), busy: () => this.floorFindsLoading,
                                      rows: () => this.floorFinds, apply: () => this._floorFindApply(), note: () => this._listNote('Finds') });
      if (this.floorShown === 'finds') this.loadFloorFinds();
      this.$watch('floorShown', (v) => { if (v === 'finds') this.loadFloorFinds(); });
      this.$watch('floorFinds.length', (n) => this._floorReachTo('finds', n));
    },
    destroy() { watch?.disconnect(); },
    async loadFloorFinds(force, auto) {
      list ||= {
        paths: ['lists/finds.json'], has: () => finds, draw: () => this._floorFindsDraw(),
        take: (files) => { for (const [path, text] of files) {
          if (text == null) throw new Error('main holds no ' + path);
          const { items } = JSON.parse(text);
          finds = (Array.isArray(items) ? items : []).filter(it => it && it.id && String(it.text || '').trim())
            .map(it => ({ it, at: Date.parse(it.created_at || '') || 0 })).sort((a, b) => b.at - a.at);
          this._floorFindsDraw();
          this._floorFindApply();
        } },
        titles: async (token) => { if (await this._askedTitles(this.floorFinds.map(f => f.asked), list.seats, token)) this._floorFindsDraw(); },
      };
      return this._listRead('Finds', list, force, auto);
    },
    // A find an address names (&floor.find=) is listed though it is older than
    // the ones shown, at the foot.
    _floorFindsDraw() {
      if (!finds) return;
      const keep = this._floorFind || this.floorFindAt;
      this._listHold('find', this.findTip?.list === 'finds' ? this.findTip.id : '', (last) => {
        this.floorFindsShown = Math.max(this.floorFindsShown, this.FLOOR_FINDS, last && last !== keep ? finds.findIndex(x => String(x.it.id) === last) + 1 : 0);
        this.floorFindsTotal = finds.length;
        const top = finds.slice(0, this.floorFindsShown);
        if (keep && !top.some(x => String(x.it.id) === keep)) top.push(...finds.filter(x => String(x.it.id) === keep));
        this.floorFinds = this._floorRenew(this.floorFinds, this.floorFindRows(top, list.seats));
      });
      this._floorFindsMark();
    },
    floorFindsAdd() {
      this.floorFindsShown += this.FLOOR_FINDS;
      this._floorFindsDraw();
      if (list.seats) list.titles(this._savedToken());
    },
    // The states of what a row's hits link, asked for once the row has been on
    // screen (at once in a browser that cannot say).
    floorFindWatch(el) { if (watch) watch.observe(el); else { seen.add(el.dataset.fabFind); queueMicrotask(() => this._floorFindsMark()); } },
    _floorFindsMark() { this._findHitStates(this.floorFinds.filter(f => seen.has(f.id)).flatMap(f => f.hits)); },
    // The finds shown, as the page draws them: the index (`n`, which finds.py
    // writes once; 0 for an entry without one), the cue (the find's own, its
    // key word in **bold**, else its text), whether it asked for everything on a
    // topic (`kind: dish`) rather than for one thing, the age, the hits Lists.hitRows
    // gives, each with its kind's icon where it has no glyph and without a
    // title that repeats its label (web-tools#1817 titled "web-tools#1817
    // Naming study page…"), every hit for the "+N more" panel, and the session
    // it was asked in (_askedMark). `seats` is null until the session index is
    // in.
    floorFindRows(shown, seats) {
      const L = window.Lists, esc = window.esc;
      return shown
        .map(({ it, at }) => {
          const cue = String(it.cue || '').trim() || String(it.text).trim();
          const { rows, more } = L.hitRows(it);
          const hit = r => ({ ...r, icon: (L.HITS[r.kind] || {}).icon || 'ph-link', glyph: this._hitGlyph(r, seats || {}),
                              after: r.after && r.after.startsWith(r.label) ? r.after.slice(r.label.length).trim() : r.after });
          return {
            id: String(it.id), n: Number.isInteger(it.n) && it.n > 0 ? it.n : 0, more, dish: it.kind === 'dish',
            asked: this._askedMark(L.askedIn(it), seats),
            ask: String(it.ask || '').trim(), backfill: it.backfill === true,
            all: L.hitRows(it, true).rows.map(hit),
            cueHtml: esc(cue).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'), cuePlain: cue.replace(/\*\*/g, ''),
            age: at ? window.GH.agoShort(at) : '',
            when: this.floorWhen(at),
            hits: rows.map(hit),
          };
        });
    },
    // The find an address named (&floor.find=, or a retired Search view
    // Finds address): marked, scrolled into view and its panel-tip pinned,
    // once, when the list holds it.
    floorFindAt: '',
    _floorFindApply() {
      const id = this._floorFind;
      const f = id && this.floorFinds.find(x => x.id === id);
      if (!f) return;
      this._floorFind = '';
      this.floorFindAt = id;
      this.floorReach.finds = Infinity;
      this.$nextTick(() => {
        const row = [...(this.$root?.querySelectorAll('[data-fab-find]') || [])].find(e => e.dataset.fabFind === id);
        try { row?.scrollIntoView?.({ block: 'nearest' }); } catch (e) {}
        const cue = row && row.querySelector('[data-fab-find-link]');
        if (cue) this.findTipToggle(f, cue);
      });
    },
    template: `
          <div data-shown="failed" x-show="floorFindsError &amp;&amp; !floorFinds.length" class="text-sm text-base-content/60 px-1 py-2" x-text="floorFindsError"></div>
          <div x-show="!floorFindsError &amp;&amp; floorFindsLoading &amp;&amp; !floorFinds.length" class="text-sm text-base-content/50 px-1 py-2">Reading the finds…</div>
          <div data-shown="empty" x-show="!floorFindsError &amp;&amp; !floorFindsLoading &amp;&amp; floorFindsAt &amp;&amp; !floorFinds.length" class="text-sm text-base-content/50 px-1 py-2">No find is logged.</div>
          <ul x-show="floorFinds.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Finds">
            <template x-for="f in floorFinds.slice(0, floorReach.finds)" :key="f.id">
              <li class="flex flex-col gap-0.5 min-w-0 py-1.5 border-b border-base-300" :data-fab-find="f.id" x-init="floorFindWatch($el)"
                  :class="(findTip &amp;&amp; findTip.id === f.id ? 'bg-primary/5' : '') + (floorFindAt === f.id ? ' ring-1 ring-inset ring-primary rounded' : '')">
                <div class="flex items-baseline gap-2 min-w-0 px-1">
                  <span class="shrink-0 w-8 font-mono text-xs tabular-nums text-base-content/40" x-text="f.n ? 'F' + f.n : ''" data-fab-find-n></span>
                  <button type="button" @click="findTipToggle(f, $el)" data-fab-find-link data-fab-find-tipper
                     @mouseenter="findTipHover(f, $el)" @mouseleave="findTipLeave()"
                     :aria-expanded="findTip &amp;&amp; findTip.id === f.id &amp;&amp; !findTip.kind ? 'true' : 'false'"
                     class="min-w-0 flex-1 truncate text-left text-sm text-base-content/80 rounded hover:text-primary cursor-pointer [&_strong]:font-semibold [&_strong]:text-base-content"
                     x-html="f.cueHtml" :aria-label="(f.n ? 'F' + f.n + ' ' : '') + f.cuePlain"></button>
                  <span x-show="f.dish" class="shrink-0 self-center flex text-base-content/60" data-fab-find-dish role="img" aria-label="Asked for everything on the topic" data-title-tip="Asked for everything on the topic"><i class="ph ph-bowl-food text-sm" aria-hidden="true"></i></span>
                  <span class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="f.age" :data-title-tip="f.when" data-fab-find-age></span>
                </div>
                <div class="flex flex-col min-w-0 ml-10" role="list" :aria-label="'Found for ' + (f.n ? 'F' + f.n : 'this find')" data-fab-find-hits>
                  <template x-for="(h, i) in f.hits" :key="i">
                    <a :href="h.href" @click="floorLink($event, h.href)" data-fab-find-hit role="listitem" :data-kind="h.kind" :data-fab-stays="floorStays(h.href) ? 'yes' : 'no'"
                       class="flex items-baseline gap-1.5 min-w-0 px-1 text-sm rounded cursor-pointer hover:bg-base-200 hover:text-primary">
                      <span class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="h.glyph" x-text="h.glyph"></span><i x-show="!h.glyph" class="ph text-base-content/50" :class="h.icon"></i></span>
                      <span class="min-w-0 flex-1 truncate"><span :class="h.code ? 'font-mono text-xs' : ''" x-text="h.label"></span><span x-show="h.after" class="text-base-content/60" x-text="' ' + h.after"></span></span>
                      <span x-show="findHitState[h.href] &amp;&amp; findHitState[h.href].label" class="shrink-0 self-center text-xs font-medium" data-fab-find-state
                            :class="findHitState[h.href] ? findHitState[h.href].tone : ''" x-text="findHitState[h.href] ? findHitState[h.href].label : ''"></span>
                      <i x-show="!floorStays(h.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40" data-fab-find-leaves></i>
                    </a>
                  </template>
                  <span x-show="!f.hits.length" class="px-1 text-xs text-base-content/40" data-fab-find-nohits>No hit logged</span>
                  <button type="button" x-show="f.more" data-fab-find-more data-fab-find-tipper
                          @click="findTipToggle(f, $el, 'all')" @mouseenter="findTipHover(f, $el, 'all')" @mouseleave="findTipLeave()"
                          :aria-expanded="findTip &amp;&amp; findTip.id === f.id &amp;&amp; findTip.kind === 'all' ? 'true' : 'false'"
                          class="flex items-baseline gap-1.5 self-start px-1 text-xs text-base-content/50 rounded cursor-pointer hover:text-primary">
                    <span class="shrink-0 w-5" aria-hidden="true"></span><span x-text="'+' + f.more + ' more'"></span>
                  </button>
                </div>
                <a x-show="f.asked" :href="f.asked &amp;&amp; f.asked.href" @click="floorLink($event, f.asked &amp;&amp; f.asked.href)" data-fab-find-asked
                   class="flex items-baseline gap-1 min-w-0 ml-10 px-1 text-xs text-base-content/50 rounded cursor-pointer hover:text-primary">
                  <span class="shrink-0">asked in</span>
                  <span x-show="f.asked &amp;&amp; f.asked.emoji" class="shrink-0" :class="f.asked &amp;&amp; f.asked.pending ? 'invisible' : ''" aria-hidden="true" x-text="f.asked ? f.asked.emoji : ''"></span>
                  <i x-show="f.asked &amp;&amp; !f.asked.emoji" class="ph shrink-0 self-center" :class="f.asked ? f.asked.icon : ''" aria-hidden="true"></i>
                  <span class="min-w-0 truncate" x-text="f.asked ? f.asked.name : ''"></span>
                </a>
              </li>
            </template>
          </ul>
          <div x-show="floorFindsTotal > floorFinds.length" class="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-xs text-base-content/50" data-fab-finds-foot>
            <span x-text="'Showing ' + floorFinds.length + ' of ' + floorFindsTotal"></span>
            <button type="button" class="btn btn-ghost btn-xs" data-fab-finds-more @click="floorFindsAdd()">Show more</button>
          </div>`,
    };
  });
}
if (window.Alpine && window.Alpine.data) registerFloorFinds();
else document.addEventListener('alpine:init', registerFloorFinds);
(window.__floorParts = window.__floorParts || {}).finds = true;
