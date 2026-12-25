// map-peeves.js: the Map's Peeves tab (map.js, MAP_PARTS), in a file of its own.
// skills/peeves/peeves.csv: the owner's recurring annoyances, by area and by
// how many sessions each came up in, with the private excerpts behind them.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapPeeves() {
  Alpine.data('mapPeeves', function () {
    const {
      useRef, tally, treeOpener, mapToolbar, PEEVES_LIST, segBars,
    } = window.MapUi;

    const PEEVES_SOURCE = 'lists/peeves.json';
    const PEEVES_EVIDENCE = 'sessions/peeves/evidence.csv';
    const PEEVE_SWIPER = new WeakMap(), PEEVE_DECK = new WeakMap();

    return {
      init() {
        this.partOpened('peeves', this);
      },
      // A peeve link, or Back and Forward to one; none named is the first.
      addressed({ peeve }) {
        this.peeveSel = peeve || null;
        this.peeveMount(this.$root.querySelector('[data-peeve-root]'));
      },
      tabAbout() {
        const p = this.peeveRows.find(p => p.id === this.peeveSel);
        return p && { selection: { about: this.hub() + ':' + PEEVES_LIST + '#' + p.id, label: p.id + ' · ' + p.name,
          aliases: this.peeveSources(p).map(s => this.hub() + ':' + PEEVES_LIST + '#' + s.id) } };
      },

      tabReads() { return Promise.all([this.loadPeeves(), this.loadPropsReg()]); },

      tabSources({ add }) {
        add(PEEVES_SOURCE); add('node/build/peeves-csv.mjs', 'Builder', 'Writes peeves.csv, which this tab reads');
        add(PEEVES_EVIDENCE, 'Evidence', 'Private session excerpts', this.registry());
      },

      template: `
          <section x-show="mapTab==='peeves'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Peeves by name or text"
                           data-find-input x-model="peeveQ" data-find-noun="peeve" :data-find-count="peeveRows.length">
                  </label>
                  ${tally('peeve', 'peeveRows.length')}`)}

            <div data-at="diagram-map-peeves-areas">${treeOpener('map-peeves-areas', 'peevesAreasHtml', 'peevesAreasTap')}</div>
            <div x-show="peevesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="peevesErr" class="text-base text-error font-mono" x-text="peevesErr"></div>

            <div x-show="peeveRows.length" data-peeve-root data-pattern="linked-swiper" data-at="peeve-strip"
                 x-effect="mapTab === 'peeves' && peeveIds && (propsReg, peeveQuotes, $nextTick(() => peeveMount($el)))">
              <div data-peeve-list role="listbox" aria-label="Peeves" data-slot="list" data-part="list">
                <template x-for="g in peeveGroups" :key="g.area">
                  <div role="group" :aria-label="peeveVocab('area', g.area, 'label')">
                    <h3 class="px-2.5 pt-3 pb-1 text-sm font-semibold text-base-content/60 border-b border-base-300" data-part="group" x-text="peeveVocab('area', g.area, 'label')"></h3>
                    <template x-for="p in g.rows" :key="p.id">
                      <div :data-row="p.id" data-part="item" role="option" :tabindex="p.id === peeveSel ? 0 : -1" :aria-selected="String(p.id === peeveSel)"
                           class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                        <span class="h-1.5 w-8 shrink-0 rounded-full bg-base-200 overflow-hidden" data-part="meta">
                          <span class="block h-full rounded-full bg-primary/60" :style="'width:' + (100 * p.n / peeveMax) + '%'"></span></span>
                        <span class="min-w-0 flex-1 truncate text-base" data-part="title" x-text="p.name"></span>
                        <a x-show="peeveReference(p)" :href="peeveReference(p)?.href" :data-peek="peeveReference(p)?.peek"
                           @click.prevent.stop="peeveOpenReference(p)" :data-title-tip="peeveReference(p)?.label" :aria-label="peeveReference(p)?.label"
                           class="shrink-0 cursor-pointer text-base-content/50 hover:text-primary"><i class="ph ph-file-text"></i></a>
                        <span class="shrink-0 min-w-[6.5rem] text-sm tabular-nums text-base-content/60 text-right" data-part="meta" x-text="peeveCount(p)"></span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-peeve-card data-part="detail"></div>
            </div>
            <p x-show="peevesReg && !peeveRows.length" class="text-base text-base-content/50 py-4">No peeve matches.</p>
          </section>
      `,

      peevesReg: null,
      peevesLoading: false,
      peevesErr: '',
      peeveQ: '',
      // A link names one entry as &peeve=<id>, as a policy link does with &h=;
      // peeveMount falls back to the first row.
      peeveSel: (() => { try { const q = new URLSearchParams(location.search); return q.get('tab') === 'peeves' ? q.get('peeve') : null; } catch { return null; } })(),
      peeveQuotes: null,
      async loadPeeves(){
        if (this.peevesReg || this.peevesLoading) return;
        this.peevesLoading = true;
        this.peevesErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(PEEVES_LIST)).text;
          const rows = window.Csv.rows(raw).map(r => ({ ...r, n: +r.sessions || 0 }));
          for (const p of rows.filter(r => !r.merged_into))
            p.n = Math.max(p.n, ...rows.filter(r => r.merged_into === p.id).map(r => +r.sessions || 0));
          if (!rows.length) throw new Error('no peeves');
          window.SourcePeek?.seed(this.peek(PEEVES_LIST), raw);
          this.peevesReg = rows;
        } catch (e) {
          this.peevesErr = 'Peeves load failed: ' + (e?.message || e);
        } finally { this.peevesLoading = false; }
        this.loadPeeveQuotes();
      },
      async loadPeeveQuotes(){
        if (this.peeveQuotes || !this.hasToken()) return;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const by = {};
          for (const q of window.Csv.rows((await reg.get(PEEVES_EVIDENCE)).text))
            (by[q.peeve] ||= []).push({ ...q, short: q.session.split('-').pop() });
          this.peeveQuotes = by;
        } catch { this.peeveQuotes = null; }
      },
      peeveVocab(property, value, field){
        const row = (this.propsReg?.vocab || []).find(
          x => x.registry === 'peeves' && x.property === property && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
      },
      get peeveMax(){ return Math.max(1, ...(this.peevesReg || []).map(p => p.n)); },
      peeveSources(p){
        const rows = (this.peevesReg || []).filter(r => r.id === p.id || r.merged_into === p.id);
        return rows.length ? rows : [p];
      },
      peeveOwners(p){
        return [...new Set(this.peeveSources(p).map(r => r.owner).filter(Boolean))].join('; ');
      },
      get peeveRows(){
        const q = this.peeveQ.trim().toLowerCase();
        return (this.peevesReg || []).filter(p => !p.merged_into && p.status === 'active'
          && (!q || this.peeveSources(p).some(r => [r.id, r.name, r.area, r.peeve, r.look_for, r.owner]
            .some(v => String(v || '').toLowerCase().includes(q)))))
          .sort((a, b) => this.peeveAreas.indexOf(a.area) - this.peeveAreas.indexOf(b.area) || b.n - a.n || a.name.localeCompare(b.name));
      },
      // The areas in the chart's order, the most sessions first, over the whole
      // list: a search narrows an area's rows and leaves the order alone.
      get peeveAreas(){
        const by = {};
        for (const p of this.peevesReg || []) if (!p.merged_into && p.status === 'active') by[p.area] = (by[p.area] || 0) + p.n;
        return Object.keys(by).sort((a, b) => by[b] - by[a]);
      },
      get peeveGroups(){ return this.peeveAreas.map(area => ({ area, rows: this.peeveRows.filter(p => p.area === area) })).filter(g => g.rows.length); },
      // The registry's session counts are orders of magnitude (docs/properties.csv).
      peeveCount(p){ return '~' + this.plural(p.n, 'session'); },
      get peeveIds(){ return this.peeveRows.map(p => p.id).join(' '); },
      peeveOwnerParts(s){
        return String(s || '').split(/((?:(?:web-tools|home|chat-histories)\s+)?(?:[\w.-]+\/)*[\w.-]+\.(?:md|csv|py|sh|mjs|js))/)
          .filter(Boolean).map(t => {
            const m = t.match(/^(?:(web-tools|home|chat-histories)\s+)?((?:[\w.-]+\/)*[\w.-]+\.(?:md|csv|py|sh|mjs|js))$/);
            if (!m) return { t };
            const repo = m[1] ? 'mehrlander/' + m[1] : this.hub(), path = m[2];
            const ref = repo === this.hub() ? useRef() : 'main';
            const name = path.endsWith('/SKILL.md') ? path.split('/').at(-2) : path.split('/').pop().replace(/\.[^.]+$/, '');
            const label = name === 'CLAUDE' ? repo.split('/').pop() + ' instructions' : name.replace(/[-_]/g, ' ').toLowerCase();
            return { t, path, repo, ref, label, href: window.RepoAddress.github.blob(repo, ref, path),
              peek: window.SourcePeek?.addr(repo, ref, path) || null };
          });
      },
      peeveReference(p){
        const refs = this.peeveOwnerParts(this.peeveOwners(p)).filter(part => part.path);
        return refs.find(part => part.path.endsWith('.md')) || refs[0] || null;
      },
      async peeveOpenReference(p){
        const source = this.peeveReference(p);
        if (!source || !window.__app) return;
        await window.__app.ensureBrowser(source.repo, source.ref);
        await window.__app.openFile(source.path);
      },
      peeveCard(p){
        const esc = window.esc;
        const sources = this.peeveSources(p);
        const field = (label, html) => html ? '<div class="flex flex-col gap-1"><h3 class="text-sm font-semibold text-base-content/60">'
          + label + '</h3><div class="wrap-anywhere">' + html + '</div></div>' : '';
        const linked = new Set();
        const refs = this.peeveOwnerParts(this.peeveOwners(p)).filter(part => {
          if (!part.path) return false;
          const key = part.repo + ':' + part.path;
          if (linked.has(key)) return false;
          linked.add(key); return true;
        }).map(part => '<a href="' + esc(part.href) + '" data-peek="' + esc(part.peek || '')
            + '" data-peeve-ref="' + esc(part.path) + '" data-peeve-repo="' + esc(part.repo)
            + '" data-peeve-version="' + esc(part.ref) + '" class="link link-primary">' + esc(part.label) + '</a>').join(' · ');
        const seen = new Set();
        const quotes = sources.flatMap(r => (this.peeveQuotes?.[r.id] || []).map(q => ({ ...q, source: r.id })))
          .filter(q => { const key = q.session + '\n' + q.quote; if (seen.has(key)) return false; seen.add(key); return true; })
          .map(q => '<a href="' + esc(this.peeveQuoteHref(q))
          + '" data-peeve-source="' + esc(q.source) + '" class="block hover:text-primary"><blockquote>' + esc(q.quote)
          + '</blockquote><span class="text-xs text-base-content/50">' + esc(q.session.slice(0, 10)) + '</span></a>').join('');
        const examples = [...new Set(sources.map(r => r.id === p.id ? p.look_for : r.look_for).filter(Boolean))].join('; ');
        // A reader checks nearly all of them, so only another check is named.
        const checks = [...new Set(sources.map(r => r.detector))];
        const detectors = checks.every(d => d === 'reader') ? '' : checks.map(d => this.peeveVocab('detector', d, 'label')).join('; ');
        const merged = sources.filter(r => r.id !== p.id).map(r => '<span class="font-mono text-xs text-base-content/60">'
          + esc(r.id) + '</span> ' + esc(r.name)).join('; ');
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-peeve-detail="' + esc(p.id) + '">'
          + '<p>' + esc(p.peeve) + '</p>'
          + field('References', refs) + field('Looks like', esc(examples)) + field('Combined entries', merged)
          + field('Checked by', esc(detectors))
          + field('Source quotes', quotes) + '</article>';
      },
      peeveDrawn(el){
        for (const a of el.querySelectorAll('[data-peeve-ref]')) a.addEventListener('click', async e => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !window.__app) return;
          e.preventDefault();
          await window.__app.ensureBrowser(a.dataset.peeveRepo, a.dataset.peeveVersion);
          await window.__app.openFile(a.dataset.peeveRef);
        });
      },
      // Stamped on a pick only, so a bare ?tab=peeves is not rewritten with the
      // first row the mount selects.
      syncPeeveAddress(){
        if (this.mapTab === 'peeves') window.__app?.setMapCtx?.({ peeve: this.peeveSel || '' });
      },
      async peeveMount(root){
        const rows = this.peeveRows;
        if (!root || !rows.length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        // A merged id has no row, so its link lands on the entry it joined.
        if (!rows.some(p => p.id === this.peeveSel)) {
          const into = (this.peevesReg || []).find(r => r.id === this.peeveSel)?.merged_into;
          this.peeveSel = rows.some(p => p.id === into) ? into : rows[0].id;
        }
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = PEEVE_SWIPER.get(root);
        if (had) { had.mount(); this.queueComponentFrames(); return; }
        const byId = id => this.peeveRows.find(p => p.id === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-peeve-list]'), detail: root.querySelector('[data-peeve-card]'),
          key: 'row', noun: 'peeve', dragSplitter: 'map-peeves', listMax: 'max-h-[min(26dvh,11rem)]',
          ids: () => this.peeveRows.map(p => p.id), sel: () => this.peeveSel,
          name: id => ({ code: id, title: byId(id)?.name || '' }),
          body: id => byId(id) ? this.peeveCard(byId(id)) : '', drawn: el => this.peeveDrawn(el),
          onPick: (id, via) => {
            this.peeveSel = id;
            this.syncPeeveAddress();
            const d = PEEVE_DECK.get(root);
            if (d && via !== 'deck') d.deck.go(this.peeveRows.findIndex(p => p.id === id), 'instant');
          },
          deck: () => {
            const list = this.peeveRows;
            PEEVE_DECK.set(root, window.swipeDeck.open({
              count: list.length, start: Math.max(0, list.findIndex(p => p.id === this.peeveSel)), title: 'Peeves', icon: 'ph-cat',
              index: i => ({ title: list[i].name }),
              render: (i, el) => { el.innerHTML = this.peeveCard(list[i]); this.peeveDrawn(el); },
              onSlide: i => sw.pick(list[i].id), onClose: () => PEEVE_DECK.delete(root),
            }));
          },
        });
        PEEVE_SWIPER.set(root, sw);
        window.addEventListener('resize', () => { if (this.mapTab === 'peeves') this.paneFit(root, 320); });
      },
      peeveQuoteHref(q){
        // The find lands the deck on the exchange, so it takes the opening
        // words only as far as they are plain: a curly quote or a dash in the
        // record would not match a straightened copy.
        const words = [];
        for (const w of q.quote.split(/\s+/)) {
          const c = w.replace(/[.,;:!?)]+$/, '');
          if (!/^[\w'-]+$/.test(c)) break;
          words.push(c);
          if (c !== w || words.length >= 6) break;
        }
        return '?view=sessions&item=' + encodeURIComponent(q.short)
          + (words.length >= 2 ? '&find=' + encodeURIComponent(words.join(' ')) : '');
      },
      // Peeves (map-peeves-areas): a bar per `area`, a segment per peeve in
      // the list, as wide as the sessions the registry counts for it. The
      // registry calls that count an order of magnitude, so the picture is
      // for which areas draw the most correction, not for close comparison.
      // The list below runs in the same order, so a segment is its row.
      get peevesAreasHtml(){
        const all = (this.peevesReg || []).filter(p => !p.merged_into && p.status === 'active');
        if (!all.length) return '';
        const rows = this.peeveAreas.map(a => { const hit = all.filter(p => p.area === a).sort((x, y) => y.n - x.n || x.name.localeCompare(y.name));
          return { label: this.peeveVocab('area', a, 'label'), tip: this.peeveVocab('area', a, 'gloss'), total: hit.reduce((n, p) => n + p.n, 0), count: '',
            segs: hit.map(p => ({ key: p.id, n: Math.max(p.n, 1), tone: p.id === this.peeveSel ? 'bg-primary' : 'bg-primary/45', aria: p.name + ', ' + this.peeveCount(p) })) }; });
        return segBars({ rows, label: 'Peeves by area, each as wide as its sessions' });
      },
      peevesAreasTap(e){
        const id = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (!id) return;
        if (!this.peeveRows.some(p => p.id === id)) this.peeveQ = '';
        this.$nextTick(() => this.$root.querySelector('[data-peeve-list] [data-row="' + CSS.escape(id) + '"]')?.click());
      },
    };
  });
}
if (window.Alpine?.data) registerMapPeeves();
else document.addEventListener('alpine:init', registerMapPeeves);
(window.__mapParts = window.__mapParts || {}).peeves = true;
