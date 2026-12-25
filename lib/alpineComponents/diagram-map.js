// diagram-map.js: one declared diagram as the body of a Map tab. The Lenovo
// tab (alpineComponents/lenovo-map.js) draws `gemini` with it, and the Session
// processing tab (alpineComponents/map.js) draws `session-flow`.
//
//   <div x-data="diagramMap('session-flow')"></div>
//   <div x-data="diagramMap('gemini', { heading: true })"></div>   its label over it
//
// The diagrams are the `diagrams` field of web-tools-private's .web-tools.json
// (docs/manifest-fields.csv): each names a nodes CSV, an edges CSV and a
// `layout`, 'lanes' or 'stages', that kits/figure-lanes.js draws. All of them
// are read with a token on main, once per page load, since a link chip needs
// the other diagram's rows.
//
// A diagram may name a `series`, a JSON file of drawn diagrams
// (kits/diagram-series.js), or a list of them, [{ label, file }], which a picker
// beside the title names and whose first is the diagram's own. Its tab then opens on the series: its steps, over a
// panel of the selected step's diagram, whose part is held in the sub-address.
// A control beside the title opens the form below, as an address that names one
// of its boxes does.
//
// `?data=<branch>` reads the registry at that branch instead of main, to look
// at a change to a diagram's files before it merges.
//
// Top to bottom: the compact form, one screen tall; a strip of cards, one per
// box, that swipes and opens full screen (kits/linked-swiper.js over
// kits/swipe-deck.js); the full drawing. A wider pane stands the strip beside
// the compact form, and the widest beside both drawings, where it stays in
// view. The picked box is marked in both drawings and
// held in the Map's sub-address (`&job=`, `&lane=`; MAP_ITEM_KEY in
// app/index.html), which a pick replaces in place. A link chip opens the
// other diagram's tab with the job they share picked.
document.addEventListener('alpine:init', () => {
  const MANIFEST = '.web-tools.json', FIELD = 'diagrams';
  // The Map tab that draws each diagram, and the address key its pick takes.
  // `rest` names the box that runs rows of a longer registry, which rows of it
  // count, and the tab that lists them all.
  const TABS = { gemini: { tab: 'lenovo', item: 'job', rest: { id: 'schedule-runner', file: 'data/design/scheduled-tasks.csv', counts: r => r.runner === 'daemon' && r.status === 'on', tab: 'scheduled', noun: 'scheduled jobs' } }, 'session-flow': { tab: 'session-processing', item: 'lane' } };
  const LAYOUTS = ['lanes', 'stages'];
  const registry = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
  const dataRef = () => { const r = new URLSearchParams(location.search).get('data') || ''; return /^[\w][\w./-]*$/.test(r) ? r : 'main'; };
  const hasToken = () => !!window.__app?.hasToken?.();
  const kitReady = () => !!(window.Programs && window.FigureLanes);
  const icon = v => /^ph-[a-z0-9-]+$/.test(v || '') ? v : 'ph-flow-arrow';
  // Read once per page: a remount on the tab's return reads these.
  let SET = null, LOADING = null;
  // The diagram a link chip opened, until its tab has mounted.
  let FOLLOWED = '';

  const shape = d => ({ key: d.key, label: d.label || d.key, icon: icon(d.icon), caption: d.caption || '', nodes: d.nodes, edges: d.edges, series: Array.isArray(d.series) ? d.series.filter(x => x?.file) : d.series ? [{ label: d.label || d.key, file: d.series }] : [],
    layout: LAYOUTS.includes(d.layout) ? d.layout : '', decl: d.layout === 'lanes' ? d.lanes : d.layout === 'stages' ? d.stages : null,
    bands: typeof d.bands?.by === 'string' && Array.isArray(d.bands.rows) ? d.bands : null });
  async function read() {
    if (!window.Csv) await window.gh.load('kits/csv.js');
    const gh = new window.GH({ token: window.TOKEN, repo: registry(), ref: dataRef() });
    const manifest = JSON.parse((await gh.get(MANIFEST)).text);
    if (!Array.isArray(manifest[FIELD])) throw new Error(registry() + ':' + MANIFEST + ' has no `' + FIELD + '` field');
    const rowsOf = async p => window.Csv.rows((await gh.get(p)).text);
    // A diagram whose rows do not load carries its own error, so the others draw.
    const diagrams = await Promise.all(manifest[FIELD].filter(d => d?.key).map(async d => {
      const s = shape(d);
      try {
        if (!s.layout) throw new Error('its `layout` is not one of ' + LAYOUTS.join(', '));
        const [nodeRows, edgeRows] = await Promise.all([s.nodes, s.edges].map(rowsOf));
        // A series that does not load leaves the lanes, and says why.
        const drawns = [], errs = [];
        if (s.series.length && !window.DiagramSeries) await window.gh.load('kits/diagram-series.js').catch(() => {});
        await Promise.all(s.series.map(async (x, i) => {
          try {
            const got = JSON.parse((await gh.get(x.file)).text);
            if (!window.DiagramSeries.usable(got)) throw new Error('it is not in the shape kits/diagram-series.js draws');
            drawns[i] = { label: x.label || got.overview.title, s: got };
          } catch (e) { errs.push(x.file + ' did not load: ' + (e?.message || e)); }
        }));
        const all = drawns.filter(Boolean), drawn = all[0]?.s || null, seriesErr = errs.join('; ');
        return { ...s, nodeRows, edgeRows, all, drawn, seriesErr };
      } catch (e) { return { ...s, err: s.label + ' did not load: ' + (e?.message || e) }; }
    }));
    return { diagrams, labels: Object.fromEntries((manifest.programs || []).map(p => [p.name, p.label || p.name])) };
  }

  Alpine.data('diagramMap', (key, { heading = false } = {}) => {
    // The strip and the open deck, DOM objects kept out of the reactive state.
    let strip = null, deck = null, series = null, refit = null, seriesEl = null, shownAt = 0;
    const at = TABS[key] || {};
    return {
      // `kit` starts true only when every kit the getters read is already
      // loaded. They read window.Programs and window.FigureLanes, which are
      // not reactive, so `kit` turning true in loadKit is what draws them
      // again; a tab reached while either is absent must therefore start
      // false.
      set: SET, err: '', authed: hasToken(), pick: '', lanes: false, lane: '', kit: kitReady(),

      init() {
        this.$el.innerHTML = `
          <div class="flex flex-col gap-2 min-w-0" data-diagram-map="${window.esc(key)}">
            ${heading ? '<h3 class="font-semibold text-base flex items-center gap-1.5"><i class="ph text-lg text-primary" :class="d?.icon || \'ph-flow-arrow\'" aria-hidden="true"></i><span x-text="d?.label"></span></h3>' : ''}
            <p x-show="!authed" class="text-base-content/60" x-text="'The diagram reads ' + registry + ', which only a token reads.'"></p>
            <div x-show="authed && !ready && !error" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
            <div x-show="error" class="text-error font-mono text-sm break-words" role="alert" x-text="error"></div>
            <div x-show="ready && d?.seriesErr" class="text-error font-mono text-sm break-words" role="alert" x-text="d?.seriesErr"></div>
            <template x-if="ready && d.drawn">
              <div class="flex flex-col gap-3 min-w-0">
                <template x-if="!lanes"><div data-part="series" data-at="${at.tab}-overview" x-init="mountSeries($el)"></div></template>
                <button x-show="lanes" type="button" class="btn btn-ghost btn-sm max-sm:h-11 self-start gap-1.5 px-2 font-normal text-base-content/70" data-at="${at.tab}-lanes" @click="toggleLanes()">
                  <i class="ph ph-arrow-left text-lg" aria-hidden="true"></i><span x-text="d.drawn.overview.title"></span></button>
              </div>
            </template>
            <template x-if="ready && (lanes || !d.drawn)">
              <div class="flex flex-col gap-2 min-w-0">
                <p x-show="d.caption" class="text-sm text-base-content/60" data-part="caption" x-text="d.caption"></p>
                <div class="grid grid-cols-1 @3xl:grid-cols-[auto_minmax(0,1fr)] @5xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-4 items-start min-w-0" data-figure-swiper data-part="columns"
                     @click="choose($event)" @keydown.enter="chooseKey($event)" @keydown.space="chooseKey($event)">
                  <div class="min-w-0 overflow-x-auto p-1.5 -m-1.5" data-part="compact" x-html="compact"></div>
                  <aside class="min-w-0 h-72 @5xl:h-[min(36rem,70dvh)] @5xl:sticky @5xl:top-2 @5xl:col-start-2 @5xl:row-start-1 @5xl:row-span-2" data-part="detail" data-at="${at.tab}-detail" x-init="mountStrip($el)"></aside>
                  <div class="min-w-0 @3xl:col-span-2 @5xl:col-span-1 @5xl:col-start-1" data-part="figure" x-html="drawing"></div>
                </div>
                <a class="text-xs text-base-content/50 hover:text-primary inline-flex items-center gap-1 self-start" :href="blob('', d.nodes)" target="_blank" rel="noopener">
                  <i class="ph ph-file-csv" aria-hidden="true"></i><span x-text="registry + ':' + d.nodes"></span></a>
              </div>
            </template>
          </div>`;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.load();
        // The address's pick, when Back, Forward or a link changes it. Read again
        // here: a second pick made before this runs has already moved it on.
        this.$watch(() => this.asked, () => { const id = this.asked; if (this.land(id)) return; const to = id || this.items[0]?.id; if (to && to !== this.pick) this.show(to); });
      },
      destroy() { strip?.destroy?.(); strip = null; this.dropSeries(); },

      async load() {
        if (SET) { this.set = SET; await this.loadKit(); return void this.land(this.asked); }
        if (!this.authed) return;
        try {
          SET = await (LOADING ||= read());
          this.set = SET;
          await this.loadKit();
          this.land(this.asked);
        } catch (e) {
          LOADING = null;
          this.err = 'The diagram did not load: ' + (e?.message || e);
        }
      },
      async loadKit() {
        if (!window.Programs && window.gh?.load) await window.gh.load('alpineComponents/program.js').catch(() => {});
        if (!window.FigureLanes && window.gh?.load) await window.gh.load('kits/figure-lanes.js').catch(() => {});
        this.kit = kitReady();
        if (!this.kit && this.d) this.err = 'The diagram did not load: its drawing code did not arrive';
        if (this.kit && at.rest && !this.rest) this.loadRest(at.rest);
      },
      // The diagram stands without this count, so a failed read leaves it out.
      async loadRest({ id, file, counts, tab, noun }) {
        try {
          const rows = window.Csv.rows((await new window.GH({ token: window.TOKEN, repo: registry(), ref: 'main' }).get(file)).text);
          this.rest = { id, tab, noun, total: rows.filter(counts).length };
        } catch {}
      },
      rest: null,

      get registry() { return registry(); },
      get d() { return (this.set?.diagrams || []).find(x => x.key === key) || null; },
      get ready() { return this.usable(this.d); },
      get error() {
        if (this.err || !this.set) return this.err;
        if (!this.d) return registry() + ':' + MANIFEST + ' declares no `' + key + '` in `' + FIELD + '`';
        return this.d.err || (this.kit && !this.ready ? this.d.nodes + ' lacks the columns its layout reads' : '');
      },
      usable(d) { return !!(this.kit && d && !d.err && window.FigureLanes?.usable(d.layout, d.nodeRows)); },
      get asked() { return String(window.__app?.mapCtx?.[at.item] || ''); },
      // The boxes in reading order, one card each.
      get items() {
        const d = this.d;
        return this.ready ? window.FigureLanes.order(d.layout, d.nodeRows, d.edgeRows, d.decl)
          .map(x => ({ id: x.id, title: (x.letter ? x.letter + '. ' : '') + x.label,
            // A stage's name is too long for the head row, where a lane's letter already places it.
            group: d.layout === 'lanes' ? x.group : '' })) : [];
      },
      get links() {
        const L = window.FigureLanes, d = this.d, out = new Map();
        const side = x => ({ key: x.key, label: x.label, layout: x.layout, rows: x.nodeRows });
        for (const g of this.set?.diagrams || []) if (g.key !== key && TABS[g.key] && this.usable(g))
          for (const [k, v] of L.crossLinks(side(d), side(g))) if (!out.has(k)) out.set(k, v);
        return out;
      },
      get model() {
        const L = window.FigureLanes, d = this.d;
        return !this.ready ? null : d.layout === 'lanes' ? L.jobs(d.nodeRows, d.edgeRows, d.decl) : L.flow(d.nodeRows, d.edgeRows, d.decl);
      },
      get compact() {
        const L = window.FigureLanes, m = this.model, o = { sel: this.pick, lane: this.lane, rest: this.rest };
        return !m ? '' : this.d.layout === 'lanes' ? L.compactHtml(m, o) : L.flowCompactHtml(m, o);
      },
      get drawing() {
        const L = window.FigureLanes, m = this.model, o = { sel: this.pick, rest: this.rest, links: this.links, linkLabel: 'also in ' + [...new Set([...this.links.values()].map(l => l.label))].join(', ') };
        return !m ? '' : this.d.layout === 'lanes' ? L.jobsHtml(m, o) : L.flowHtml(m, o);
      },

      // ── The series ─────────────────────────────────────────────────────
      // Where an address lands: a part of the series, or one of the lanes. True
      // when nothing is left for the lanes' strip to show.
      land(id) {
        if (!this.ready || !this.d.drawn) return false;
        const at = this.d.all.findIndex(x => window.DiagramSeries.find(x.s, id));
        if (at >= 0) {
          if (this.lanes) { strip?.destroy?.(); strip = null; this.lanes = false; }
          if (series && at !== shownAt) this.among(at, id); else series?.show(id);
          return true;
        }
        if (id && this.items.some(x => x.id === id)) { this.dropSeries(); this.lanes = true; }
        return !this.lanes || !strip;
      },
      async mountSeries(el) {
        for (const [has, f] of [['swipeDeck', 'swipe-deck'], ['linkedSwiper', 'linked-swiper']]) if (!window[has] && window.gh?.load) await window.gh.load('kits/' + f + '.js').catch(() => {});
        if (!window.linkedSwiper || !el.isConnected || this.lanes) return;
        // The Map's pane sets the height, so the list and the panel share one screen.
        // On a phone the panel ends above the launcher.
        const size = () => {
          el.style.marginBottom = el.clientWidth >= 900 ? '' : '3.5rem';
          // A long list of steps on a phone leaves the panel under it a full card's room.
          this.paneFit?.(el, el.clientWidth < 900 && (this.d.all[shownAt]?.s.decks.length || 0) > 5 ? 780 : 560);
        };
        seriesEl = el; refit = size;
        this.among(Math.max(0, this.d.all.findIndex(x => window.DiagramSeries.find(x.s, this.asked))), this.asked);
        window.addEventListener('resize', refit);
        // Again once the loading mark, which stood under it, has gone.
        requestAnimationFrame(() => requestAnimationFrame(() => refit === size && size()));
      },
      // Draws one of the diagram's series. The lanes hold the first one's jobs.
      among(i, sel) {
        const all = this.d.all;
        series?.destroy(); shownAt = i; refit?.();
        series = window.DiagramSeries.attach(seriesEl, all[i].s, {
          sel, onPick: id => this.picked(id),
          ...(i ? {} : { action: { icon: 'ph-code', title: 'Every job, with its scripts', onClick: () => this.toggleLanes() } }),
          // A part goes on to the part under the same heading.
          ...(all.length > 1 ? { among: { labels: all.map(x => x.label), on: i, onPick: (to, zone) => {
            const deck = all[to].s.decks[0], id = (zone && deck.cards.find(c => c.zone === zone) || deck.cards[0]).id;
            this.among(to, id); this.picked(id);
            seriesEl.querySelector('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
          } } } : {}),
        });
      },
      dropSeries() {
        if (refit) window.removeEventListener('resize', refit);
        series?.destroy(); series = refit = null;
      },
      toggleLanes() {
        strip?.destroy?.(); strip = null;
        this.dropSeries();
        this.lanes = !this.lanes;
        if (!this.lanes) this.picked('');
      },

      // ── The cards ──────────────────────────────────────────────────────
      detailOf(id) {
        const d = this.d;
        if (d.layout === 'stages') return window.FigureLanes.flowDetail(id, d.nodeRows, d.edgeRows, d.decl);
        return window.Programs.detailOf(d.nodeRows.find(r => r.id === id), d.nodeRows, d.edgeRows, this.set.labels, d.bands);
      },
      card(id) {
        const esc = window.esc, file = l => {
          const peek = window.SourcePeek?.addr(l.repo || registry(), 'main', l.path);
          return `<a href="${esc(this.blob(l.repo, l.path))}"${peek ? ` data-peek="${esc(peek)}"` : ''} target="_blank" rel="noopener" class="font-mono text-xs link link-hover break-all">${esc(l.v)}</a>`;
        };
        const value = r => r.path ? file(r) : r.links ? `<div class="flex flex-wrap gap-x-3 gap-y-0.5">${r.links.map(l => l.path ? file(l) : `<span>${esc(l.v)}</span>`).join('')}</div>` : `<span>${esc(r.v)}</span>`;
        return `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">${(this.detailOf(id)?.rows || []).map(r =>
          `<div class="contents"><dt class="text-base-content/50 whitespace-nowrap">${esc(r.k)}</dt><dd class="min-w-0 break-words">${value(r)}</dd></div>`).join('')}</dl>`;
      },
      async mountStrip(el) {
        const ids = this.items.map(x => x.id);
        this.pick = ids.includes(this.asked) ? this.asked : ids[0] || '';
        if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js').catch(() => {});
        if (!window.linkedSwiper && window.gh?.load) await window.gh.load('kits/linked-swiper.js').catch(() => {});
        if (!window.linkedSwiper || !el.isConnected) return;
        const grid = el.parentElement;
        strip = window.linkedSwiper.attach({
          detail: el, noun: this.d.layout === 'lanes' ? 'job' : 'lane', width: () => grid.clientWidth,
          ids: () => this.items.map(x => x.id), sel: () => this.pick,
          name: id => { const x = this.items.find(i => i.id === id); return { title: x?.title || id }; },
          // The group goes on its own line, so the head row keeps the name whole.
          body: id => { const g = this.items.find(i => i.id === id)?.group; return (g ? `<p class="pb-2 text-sm text-base-content/60">${window.esc(g)}</p>` : '') + this.card(id); },
          onPick: (id, via) => this.picked(id, via),
          deck: () => this.openDeck(this.pick),
        });
        strip.mount();
        if (FOLLOWED !== key) return;
        FOLLOWED = '';
        // The tab opened from down the other's page starts at its top.
        const pane = this.$root.closest('[data-pane="map"], [data-map-pane]');
        if (pane) pane.scrollTop = 0;
      },
      // Every card full screen; the strip and the drawings follow its slide.
      openDeck(id) {
        const all = this.items, d = this.d;
        if (!window.swipeDeck || !all.length) return;
        deck = window.swipeDeck.open({
          count: all.length, start: Math.max(0, all.findIndex(x => x.id === id)), title: d.label, icon: d.icon,
          index: i => ({ title: all[i].title, subtitle: all[i].group }),
          render: (i, el) => {
            const x = all[i];
            el.innerHTML = `<h3 class="font-semibold text-xl leading-tight">${window.esc(x.title)}</h3>${x.group ? `<p class="text-sm text-base-content/60">${window.esc(x.group)}</p>` : ''}<div class="pt-3">${this.card(x.id)}</div>`;
          },
          onSlide: i => { if (all[i].id !== this.pick) strip?.pick(all[i].id, 'deck'); },
          onClose: () => { deck = null; },
        });
      },
      // The one place a pick lands, whoever made it.
      picked(id, via = '') {
        this.pick = id; this.lane = '';
        window.__app?.setMapCtx?.({ [at.item]: id });
        if (via === 'swipe' || via === 'step') this.$nextTick(() => this.reveal());
      },
      show(id) { this.pick = id; this.lane = ''; strip?.show(id); },
      // Wide, a card stepped to brings its box into view when neither drawing
      // shows it; narrow, the page stays where the strip is being swiped.
      reveal() {
        const root = this.$root, wide = getComputedStyle(root.querySelector('[data-part="detail"]')).position === 'sticky';
        const boxes = [...root.querySelectorAll('[data-node]')].filter(n => n.getAttribute('data-node') === this.pick);
        const seen = n => { const b = n.getBoundingClientRect(); return b.bottom > 0 && b.top < window.innerHeight; };
        if (wide && boxes.length && !boxes.some(seen)) boxes.at(-1).scrollIntoView({ block: 'nearest' });
      },
      choose(e) {
        const hit = sel => e.target?.closest?.(sel);
        if (hit('[data-part="detail"]')) return;
        const link = hit('[data-fig-link]');
        if (link) { e.preventDefault(); return this.follow(link.dataset.figLink, link.dataset.figItem || ''); }
        // A stage's number in the compact form names the stage in its caption.
        const ln = hit('[data-lane-pick]')?.getAttribute('data-lane-pick');
        if (ln) { this.lane = this.lane === ln ? '' : ln; return; }
        const tab = hit('[data-fig-tab]')?.dataset.figTab;
        if (tab) return void window.__app?.goMap?.(tab);
        const id = hit('[data-node]')?.getAttribute('data-node');
        if (!id) return;
        const el = this.$root.querySelector('[data-part="detail"]').getBoundingClientRect();
        if (strip) strip.pick(id, 'list'); else this.picked(id);
        // The strip may be scrolled away above the full drawing, or below the
        // fold on a phone: with less than half of it showing, the card opens
        // full screen, so a tap always shows what it picked.
        if (Math.min(el.bottom, window.innerHeight) - Math.max(el.top, 0) < el.height / 2) this.openDeck(id);
      },
      chooseKey(e) {
        if (!e.target?.closest?.('[data-node], [data-lane-pick], [data-fig-link], [data-fig-tab]') || e.target.closest('[data-part="detail"]')) return;
        e.preventDefault();
        this.choose(e);
      },
      follow(to, id) {
        const tab = TABS[to]?.tab;
        if (!tab || !window.__app?.goMapItem) return;
        FOLLOWED = to;
        window.__app.goMapItem(tab, id);
      },
      blob(repo, path) { return window.RepoAddress?.github.blob(repo || registry(), 'main', path) || ''; },
    };
  });
});
