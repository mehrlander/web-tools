// map-registries.js: the Map's Tables and Registries tabs (map.js, MAP_PARTS), in a file of their own.
// The estate's committed CSVs and the columns they declare (docs/registries.csv,
// docs/properties.csv and the census).
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapRegistries() {
  Alpine.data('mapRegistries', function () {
    const {
      REGISTRY_GLYPH, useRef, DOCS_MANIFEST, tally, readConfigsCache, selRef, PROPS_VOCAB, mapPillStrip,
      mapStickGroup, mapToolbar, PEEVES_LIST, PROPS_MANIFEST, PROPS_DECLS, PAGES_CATALOG, mapChip, mapChipOn,
      mapChipOff, mapChipNone, repoStrip,
    } = window.MapUi;

    // The Tools view's curated gallery, read here only for the Data tab's
    // figure, as the registry that inherits from pages.csv.
    const TOOLS_GALLERY = 'docs/tools.csv';
    const PROPS_DOC = 'docs/registries.md';
    // The span column's own document: what the hub knows about the rest of the
    // estate, the three shapes a governed area takes, and the measurement. It
    // hangs here rather than in CLAUDE.md because the tab is where a reader
    // meets the column, and because CLAUDE.md is at its word ceiling and the
    // fix for that is extraction rather than shaving.
    const SPAN_DOC = 'docs/estate-span.md';

    // Every declared column, rebuilt only when the registry pair or the
    // estate's column registries are read again, and every table, rebuilt
    // only when those or a census are: a getter rebuilding two thousand
    // columns would do it on every read in a render. Kept outside the
    // component so filling them is not a reactive write.
    const primMemo = { r: undefined, e: undefined, all: [], index: new Map() };
    const tableMemo = { census: undefined, r: undefined, e: undefined, all: [] };

    // A column primitive's drawn mark (docs/favicons/primitives/), painted in
    // the primitive's colour. `p` is an Alpine expression; `size` a Tailwind
    // size class.
    const primMarkEl = (p, size) => `<span x-show="primMark(${p})" class="inline-block ${size} shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
      :class="primTone(${p})" :style="markStyle(primMark(${p}))" aria-hidden="true"></span>`;
    // What opens the Data tab's panel-tip: hover or focus on a fine pointer,
    // a tap anywhere. `t` and `c` are expressions for a table and a column.
    const tableTipOn = (t, c) => `data-table-tip-trigger @click="toggleTableTip(${t}, ${c}, $el)"
      @mouseenter="hoverTableTip(${t}, ${c}, $el)" @mouseleave="leaveTableTip()"
      @focus="if ($el.matches(':focus-visible')) hoverTableTip(${t}, ${c}, $el, true)" @blur="leaveTableTip()"
      aria-haspopup="dialog" aria-controls="map-table-tip" :aria-expanded="String(tableTipIs(${t}, ${c}))"`;
    // A numbered part of the Data tab's anatomy card: a tap pins the part and
    // opens its definition (regPick), the pointer or focus lights it and its
    // legend line. `n` is an expression for the part's number.
    const regMarkEl = (n) => `<button type="button" data-table-tip-trigger aria-controls="map-table-tip" @click="regPick(${n}, $el)"
      @pointerenter="regHot = ${n}" @pointerleave="regHot = 0" @focusin="regHot = ${n}" @focusout="regHot = 0"
      :aria-label="'Part ' + (${n})" x-text="${n}"
      class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors"
      :class="regLit(${n}) ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/70 hover:text-base-content'"></button>`;

    return {
      init() { this.partOpened('registries', this); },
      destroy() {
        this.closeTableTip();
        this._tableTipWire?.detach();
        this._dataRun++;
      },
      tabLeft() { this.closeTableTip(); },
      declarationsChanged() { this.refreshDataCensus(); this.refreshEstateColumns(); },
      tabAbout() {
        if (this.mapTab !== 'registries' || !this.registryRows.length) return;
        const t = this.registryTotals;
        const note = [`${t.registries} registries: ${t.computed} computed, ${t.curated} curated`,
          t.inheriting && `${t.inheriting} inheriting`, `${t.gated} gated`,
          `${t.estate} of ${t.registries} span the estate`,
          `${t.decls} properties, ${t.closed} with a closed domain`,
          t.unrendered && `${t.unrendered} with no app surface`].filter(Boolean).join(' · ');
        // Committed data with a gate behind every line, which is why the
        // legend is rows and not a paragraph: what a registry row and a
        // property chip record, each value of a closed domain with its gloss.
        const rows = (legend) => legend.map(d => ({ term: d.property, tags: [d.mode, d.required].filter(Boolean),
          gloss: d.gloss, values: d.domain.map(v => ({ v: v.label, gloss: v.gloss })) }));
        return { notes: [note], sections: [
          { label: 'What a registry row records', file: PROPS_MANIFEST, rows: rows(this.registryLegend) },
          { label: 'What a property chip records', file: PROPS_DECLS, rows: rows(this.propertyLegend) },
        ] };
      },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'data': case 'registries':
            P.push(this.loadDataCensus()); P.push(this.loadPropsReg()); P.push(this.loadEstateColumns()); P.push(this.loadRegFig()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add, config, rows }) {
        switch (this.mapTab) {
          case 'data':
          case 'registries':
            if (this.mapTab === 'data') {
              for (const s of this.dataSources || []) add(s.path, 'CSV census', s.state === 'unavailable' ? 'Unavailable' : '', s.repo, s.ref || (s.repo === this.hub() ? useRef() : 'main'));
              if (!rows.length) add('data/csv-census.csv', 'CSV census');
            }
            [PROPS_MANIFEST, PROPS_DECLS, PROPS_VOCAB].forEach(p => add(p));
            [DOCS_MANIFEST, PEEVES_LIST, PAGES_CATALOG, TOOLS_GALLERY].forEach(p => add(p, 'Figure', 'Example rows'));
            if (this.mapTab === 'data') for (const c of this.estateColumns || []) add(c.decl.path, 'Column registry', '', c.repo, c.ref);
            add('docs/column-primitives.md', 'Reference'); add(PROPS_DOC, 'Reference');
            if (this.mapTab === 'data') { add('docs/csv-census.md', 'Reference'); config(); }
            else add(SPAN_DOC, 'Measurement method');
            break;
        }
      },

      template: `
          <section x-show="mapTab==='data' || mapTab==='registries'" class="min-w-0" data-map-tables>
            ${mapToolbar(`<label class="input input-bordered input-sm text-base flex items-center gap-2 min-w-0 w-full shrink-0 sm:w-auto sm:shrink sm:flex-1 sm:max-w-sm" data-slot="frame:search">
                <i class="ph ph-magnifying-glass text-base-content/40"></i>
                <input type="search" data-find-input class="min-w-0 grow" placeholder="Tables by path, column or definition"
                       aria-label="Search tables" x-model="dataQ" data-find-noun="table" :data-find-count="tableShown.length">
              </label>
              <span x-show="tableAll.length">${tally('table', 'tableShown.length', 'tableAll.length')}</span>
              <button type="button" role="switch" :aria-checked="String(mapTab === 'registries')" data-at="registries-only"
                      @click="setTab(mapTab === 'registries' ? 'data' : 'registries')"
                      class="${mapChip}" :class="mapTab === 'registries' ? '${mapChipOn}' : '${mapChipOff}'">
                <i class="${REGISTRY_GLYPH}" aria-hidden="true"></i><span>Registries</span>
                <span class="font-mono opacity-60" x-text="registryRows.length"></span></button>
              <template x-for="g in regGaps" :key="g.k">
                <button type="button" :aria-pressed="String(regGap === g.k)" @click="regGap = regGap === g.k ? '' : g.k" :data-reg-gap="g.k"
                        class="${mapChip}" :class="regGap === g.k ? '${mapChipOn}' : '${mapChipOff}'">
                  <i class="ph" :class="g.i" aria-hidden="true"></i><span x-text="g.n"></span>
                  <span class="font-mono opacity-60" x-text="g.count"></span></button>
              </template>
              <button type="button" x-show="regCard" :aria-expanded="String(regOpen)" @click="regOpen = !regOpen" data-at="registry-figure-toggle"
                      class="${mapChip}" :class="regOpen ? '${mapChipOn}' : '${mapChipOff}'">
                <i class="ph ph-list-numbers" aria-hidden="true"></i><span>Parts of a registry</span></button>
              <button type="button" class="btn btn-ghost btn-sm" @click="loadDataCensus(true); loadEstateColumns(true)"
                      :disabled="dataLoading" x-text="dataNeedsRetry ? 'Retry' : 'Refresh'"></button>`,
              repoStrip('dataRepoItems', 'dataScope', 'dataScope = r.key'))}

            <!-- What a registry is, drawn from the toolbar's Parts of a registry: the list's
                 own table object for docs/docs.csv, drawn with the list's marks
                 and opening its definition panel, with numbered parts named
                 in a legend, then the model's two other rules as tabs.
                 regCard, regLegend and regOwner hold the rows. On a wide
                 pane the three panels share one grid cell and only the
                 shown one is visible, so the card keeps the tallest panel's
                 height and the list below does not move with the tab. On a
                 phone the hidden panels leave the layout, so the card is as
                 tall as the shown one. -->
            <div x-show="regCard && regOpen" class="mb-4 rounded-box border border-base-300 bg-base-100 p-3 min-w-0" data-pattern="figure" data-at="registry-figure" data-diagram="map-registry-card">
              <div class="${mapPillStrip} items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 mb-3 w-fit" role="tablist" aria-label="What a registry is">
                <template x-for="v in [{ k: 'anatomy', n: 'Anatomy', i: 'ph-list-numbers' }, { k: 'owner', n: 'Owner', i: 'ph-crown-simple' }, { k: 'stream', n: 'Stream', i: 'ph-clock-counter-clockwise' }]" :key="v.k">
                  <button type="button" role="tab" :aria-selected="String(regTab === v.k)" @click="regTab = v.k" :data-at="'registry-figure-' + v.k"
                          class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                          :class="regTab === v.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph text-base" :class="v.i" aria-hidden="true"></i><span x-text="v.n"></span></button>
                </template>
              </div>

              <div class="grid min-w-0">
              <!-- Anatomy: the row's header line and chips as the list draws
                   them, its gate and surface, and real rows: three where the
                   pane is wide, one on a phone so the legend follows the
                   marks within a screen. -->
              <template x-for="a in (regCard ? [regCard] : [])" :key="a.t.key">
                <div class="[grid-area:1/1] grid content-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] min-w-0" role="tabpanel"
                     :class="regTab !== 'anatomy' && 'invisible @max-3xl:hidden'" :aria-hidden="String(regTab !== 'anatomy')">
                  <div class="flex flex-col gap-2 min-w-0">
                    <div class="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0">
                      ${regMarkEl(1)}
                      <button type="button" ${tableTipOn('a.t', 'null')} class="inline-flex items-baseline gap-1.5 rounded px-0.5 font-medium text-left break-all hover:text-primary transition-colors"
                         :class="regLit(1) ? 'bg-primary/10 text-primary' : 'text-base-content/80'">
                        <i class="${REGISTRY_GLYPH} text-base-content/40 shrink-0" aria-hidden="true"></i><span x-text="a.t.name"></span></button>
                      <span class="text-sm text-base-content/50" x-text="a.t.reg.title"></span>
                      <span x-show="a.t.rows != null" class="text-sm tabular-nums text-base-content/40" x-text="a.t.rows != null ? rowCount(a.t.rows) : ''"></span>
                      <span x-show="!hasGate(a.t.reg)" class="badge badge-warning badge-sm">no gate</span>
                      <span x-show="!(a.t.reg.renders_in || []).length" class="badge badge-warning badge-sm">no app surface</span>
                      <button type="button" @click="regShowInList()" class="ml-auto btn btn-ghost btn-sm" data-at="registry-figure-show">
                        <i class="ph ph-arrow-down" aria-hidden="true"></i>Show in list</button>
                    </div>
                    <div class="flex flex-wrap gap-1 min-w-0">
                      <template x-for="c in a.t.cols" :key="c.i">
                        <button type="button" ${tableTipOn('a.t', 'c')} :data-col="c.name"
                                @pointerenter="regCol = c.name" @pointerleave="regCol = ''" @focusin="regCol = c.name" @focusout="regCol = ''"
                                class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-sm transition-opacity"
                                :class="[primTint(c.primitive), c.key ? 'font-semibold text-base-content' : 'text-base-content/75',
                                         c.missing ? 'outline-1 outline-dashed outline-warning' : '',
                                         tableTipIs(a.t, c) || regColLit(c.name) ? 'ring-2 ring-primary/60' : '']">
                          ${primMarkEl('c.primitive', 'size-3.5')}
                          <span x-text="c.name"></span></button>
                      </template>
                    </div>
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/60 min-w-0">
                      <span class="inline-flex items-center gap-1.5 rounded px-0.5 min-w-0 transition-colors" :class="regLit(7) && 'bg-primary/10'">
                        ${regMarkEl(7)}
                        <a x-show="hasGate(a.t.reg)" x-blob="hasGate(a.t.reg) ? peek(a.t.reg.gate) : ''" class="inline-flex items-center gap-1 break-all hover:text-primary">
                          <i class="ph ph-shield-check" aria-hidden="true"></i><span x-text="String(a.t.reg.gate).split('/').pop()"></span></a>
                        <span x-show="!hasGate(a.t.reg)" class="badge badge-warning badge-sm">no gate</span></span>
                      <span class="inline-flex flex-wrap items-center gap-1.5 rounded px-0.5 min-w-0 transition-colors" :class="regLit(8) && 'bg-primary/10'">
                        ${regMarkEl(8)}
                        <i class="ph ph-app-window" aria-hidden="true"></i>
                        <template x-for="f in (a.t.reg.renders_in || [])" :key="f">
                          <a x-blob="peek(f)" class="font-mono hover:text-primary" x-text="f.split('/').pop()"></a>
                        </template>
                        <span x-show="!(a.t.reg.renders_in || []).length" class="badge badge-warning badge-sm">no app surface</span></span>
                    </div>
                    <!-- The excerpt: a key, a recorded and a computed column,
                         numbered 3 to 5 in that order. A header or a cell
                         lights its chip, and a chip its column. A grid rather
                         than a table, so a narrow pane gives the key its own
                         line above the other two instead of three slivers. -->
                    <div class="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] @xl:grid-cols-[1.75rem_minmax(0,2fr)_minmax(0,3fr)_auto] text-sm min-w-0"
                         role="table" aria-label="The first rows of the file" data-at="registry-figure-rows">
                      <span></span>
                      <template x-for="(c, ci) in a.cols" :key="'h' + c.i">
                        <span class="flex items-center gap-1 px-2 py-1 min-w-0 transition-colors" role="columnheader"
                              :class="[ci === 0 ? 'col-span-2 @xl:col-span-1' : ci === 1 ? 'col-start-2 @xl:col-start-auto' : '', regColLit(c.name) && 'bg-primary/10']">
                          ${regMarkEl('ci + 3')}
                          <button type="button" ${tableTipOn('a.t', 'c')}
                                  @pointerenter="regCol = c.name" @pointerleave="regCol = ''" @focusin="regCol = c.name" @focusout="regCol = ''"
                                  class="font-mono font-semibold truncate hover:text-primary" x-text="c.name"></button></span>
                      </template>
                      <template x-for="{ r, ri, c, ci } in a.cells" :key="ri + ':' + ci">
                          <span class="py-1 min-w-0 [overflow-wrap:anywhere] transition-colors" role="cell"
                                @pointerenter="c && (regCol = c.name)" @pointerleave="regCol = ''"
                                :class="[ri && '@max-xl:hidden', !c ? 'border-t border-base-200' : ci === 1 ? 'px-2 col-span-2 @xl:col-span-1 border-t border-base-200'
                                           : ci === 2 ? 'px-2 col-start-2 @xl:col-start-auto @xl:border-t @xl:border-base-200' : 'px-2 @xl:border-t @xl:border-base-200',
                                         c && regColLit(c.name) || regLit(2) ? 'bg-primary/10' : '']">
                            <span x-show="!c && !ri" class="inline-flex">${regMarkEl(2)}</span>
                            <a x-show="c?.key" x-blob="c?.key ? peek(r[c.name]) : ''" class="font-mono font-semibold hover:text-primary" x-text="c ? r[c.name] : ''"></a>
                            <span x-show="c && !c.key" :class="c?.decl?.mode === 'computed' ? 'font-mono text-base-content/75' : 'text-base-content/80'" x-text="c ? r[c.name] : ''"></span>
                            <span x-show="c && !ri && c.name === a.part[6]" class="ml-1 inline-flex align-middle">${regMarkEl(6)}</span>
                          </span>
                      </template>
                    </div>
                  </div>
                  <!-- Two columns of names alone on a phone, so the card ends within its
                       first screen: each value is beside its number above, or in the
                       panel a tap opens. -->
                  <ol class="grid grid-cols-2 gap-0.5 min-w-0 @3xl:flex @3xl:flex-col" aria-label="Parts of a registry" data-at="registry-figure-legend">
                    <template x-for="l in regLegend" :key="l.n">
                      <li class="min-w-0">
                        <button type="button" data-table-tip-trigger aria-controls="map-table-tip" @click="regPick(l.n, $el)"
                                @pointerenter="regHot = l.n" @pointerleave="regHot = 0" @focusin="regHot = l.n" @focusout="regHot = 0"
                                :data-title-tip="l.tip || null" :data-reg-part="l.n"
                                class="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm transition-colors min-w-0"
                                :class="regLit(l.n) ? 'bg-primary/10' : 'hover:bg-base-200/60'">
                          <span class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors"
                                :class="regLit(l.n) ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/70'" x-text="l.n"></span>
                          <span class="min-w-0 [overflow-wrap:anywhere]"><span class="font-semibold" x-text="l.label"></span>
                            <span x-show="l.text" class="hidden @3xl:inline text-base-content/70" x-text="'· ' + l.text"></span>
                            <span x-show="l.badge" class="badge badge-warning badge-sm" x-text="l.badge"></span></span>
                        </button>
                      </li>
                    </template>
                  </ol>
                </div>
              </template>

              <!-- One owner per fact: docs/registries.md's worked example. The
                   heir's title is joined from the owner at render (dashed),
                   and the two stored alternatives are struck through. -->
              <template x-for="o in (regOwner ? [regOwner] : [])" :key="o.target">
                <div class="[grid-area:1/1] flex flex-col gap-3 min-w-0" role="tabpanel" x-data="{ hot: false }"
                     :class="regTab !== 'owner' && 'invisible @max-3xl:hidden'" :aria-hidden="String(regTab !== 'owner')">
                  <a x-blob="peek(o.target)" class="inline-flex items-center gap-1.5 font-mono font-semibold break-all hover:text-primary w-fit"
                     data-title-tip="The target both rows describe">
                    <i class="ph ph-crosshair text-base-content/50" aria-hidden="true"></i><span x-text="o.target"></span></a>
                  <div class="grid gap-3 @3xl:grid-cols-2 min-w-0">
                    <template x-for="side in [o.owner, o.heir]" :key="side.path">
                      <div class="flex flex-col gap-2 rounded-box border border-base-300 p-2 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap min-w-0">
                          <a x-blob="peek(side.path)" class="inline-flex items-baseline gap-1.5 font-medium break-all text-base-content/80 hover:text-primary">
                            <i class="${REGISTRY_GLYPH} text-base-content/40 shrink-0" aria-hidden="true"></i><span x-text="side.path.split('/').pop()"></span></a>
                          <span x-show="side === o.owner" class="badge badge-sm badge-primary badge-soft" x-text="'owns ' + o.prop"></span>
                          <span x-show="side === o.heir" class="badge badge-sm badge-ghost" x-text="'inherits ' + o.inherits"></span>
                        </div>
                        <table class="w-full text-sm">
                          <thead><tr>
                            <template x-for="c in side.cols" :key="c.name">
                              <th class="px-2 py-1 text-left font-mono font-semibold truncate" :class="c.name === o.prop && hot && 'bg-primary/10'"
                                  @pointerenter="hot = c.name === o.prop" @pointerleave="hot = false" x-text="c.name"></th>
                            </template>
                          </tr></thead>
                          <tbody><tr class="border-t border-base-200">
                            <template x-for="c in side.cols" :key="c.name">
                              <td class="px-2 py-1 align-top [overflow-wrap:anywhere]" @pointerenter="hot = c.name === o.prop" @pointerleave="hot = false">
                                <span class="block rounded px-1 transition-colors"
                                      :class="[c.key ? 'font-mono font-semibold' : c.joined ? 'border border-dashed border-primary/60 text-base-content/60' : 'text-base-content/80',
                                               c.own && 'bg-primary/10', c.name === o.prop && hot && 'ring-2 ring-primary/60']" x-text="c.val"></span>
                              </td>
                            </template>
                          </tr></tbody>
                        </table>
                        <div x-show="side === o.heir" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm min-w-0">
                          <span class="inline-flex items-center gap-1.5 text-base-content/60">
                            <span class="inline-block h-3 w-5 rounded-sm border border-dashed border-primary/60" aria-hidden="true"></span>joined at render</span>
                          <template x-for="x in o.rejects" :key="x.name">
                            <span class="inline-flex items-center gap-1.5"><i class="ph ph-x text-error" aria-hidden="true"></i>
                              <span class="font-mono text-error line-through" x-text="x.name"></span>
                              <span class="text-base-content/50" x-text="x.why"></span></span>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                </div>
              </template>

              <!-- Registry or stream: rows edited in place against entries
                   that only append (docs/registries.md, "Registries and
                   streams"). The registry side is docs/docs.csv's first keys. -->
              <template x-if="regFig">
                <div class="[grid-area:1/1] grid grid-cols-2 content-start gap-4 min-w-0" role="tabpanel"
                     :class="regTab !== 'stream' && 'invisible @max-3xl:hidden'" :aria-hidden="String(regTab !== 'stream')">
                  <div class="flex flex-col gap-1 min-w-0">
                    <span class="inline-flex items-center gap-1.5 font-semibold"><i class="${REGISTRY_GLYPH} text-base-content/50" aria-hidden="true"></i>Registry</span>
                    <span class="text-sm text-base-content/60 mb-1">target, by key</span>
                    <template x-for="(r, i) in regFig.docs.slice(0, 3)" :key="i">
                      <a x-blob="peek(r.path)" class="flex items-center gap-2 rounded px-1.5 py-1 min-w-0 hover:text-primary"
                         :class="i === 1 ? 'bg-primary/10' : 'bg-base-200/60'">
                        <span class="font-mono text-sm font-semibold break-all min-w-0" x-text="r.path"></span>
                        <i x-show="i === 1" class="ph ph-pencil-simple ml-auto shrink-0 text-primary" aria-hidden="true"></i></a>
                    </template>
                    <span class="inline-flex items-center gap-1.5 text-sm text-primary mt-1"><i class="ph ph-pencil-simple" aria-hidden="true"></i>edited in place</span>
                  </div>
                  <div class="flex flex-col gap-1 min-w-0">
                    <span class="inline-flex items-center gap-1.5 font-semibold"><i class="ph ph-clock-counter-clockwise text-base-content/50" aria-hidden="true"></i>Stream</span>
                    <span class="text-sm text-base-content/60 mb-1">event, by time</span>
                    <template x-for="i in [1, 2, 3, 4]" :key="i">
                      <div class="flex items-center gap-2 rounded px-1.5 py-1 min-w-0"
                           :class="i === 4 ? 'border border-dashed border-secondary/60 text-secondary' : 'bg-base-200/60 text-base-content/60'">
                        <span class="font-mono text-sm tabular-nums" x-text="(i === 4 ? '+ t' : 't') + i"></span>
                        <span class="h-1 flex-1 rounded-full" :class="i === 4 ? 'bg-secondary/40' : 'bg-base-content/20'" aria-hidden="true"></span></div>
                    </template>
                    <span class="inline-flex items-center gap-1.5 text-sm text-secondary mt-1"><i class="ph ph-plus" aria-hidden="true"></i>appended only</span>
                  </div>
                </div>
              </template>
              </div>
            </div>

            <div x-show="(propsLoading || dataLoading) && !tableAll.length" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="propsErr" class="text-base text-error font-mono" x-text="propsErr"></div>
            <template x-for="e in dataErrors" :key="e">
              <p class="text-sm text-warning mb-3 break-words" x-text="e"></p>
            </template>

            <!-- Declared a List with named parts (data/ui-units/codebook.md,
                 "Declaring a pattern in markup"); nothing at runtime reads the
                 attributes. The primitive chips narrow the list to tables
                 holding that primitive and fade every other column. -->
            <div x-show="tableAll.length" class="min-w-0">
              <div class="${mapPillStrip} items-center gap-1.5 mb-3" role="radiogroup" aria-label="Column primitive" data-at="prim-pick" data-slot="frame:count-chips">
                <template x-for="c in primCounts" :key="c.k">
                  <button type="button" role="radio" :aria-checked="String(primPick === c.k)" @click="primPick = c.k"
                          class="${mapChip}" :data-prim-chip="c.k" :data-title-tip="c.gloss || null"
                          :class="primPick === c.k ? '${mapChipOn}' : (c.n ? '${mapChipOff}' : '${mapChipNone}')">
                    ${primMarkEl('c.k', 'size-4')}
                    <span x-text="c.label"></span><span class="font-mono opacity-60" x-text="c.n.toLocaleString()"></span></button>
                </template>
              </div>
              <div data-pattern="list" data-part="list">
                <template x-for="g in tableGroups" :key="g.key">
                  <div class="mb-4 min-w-0" :data-table-group="g.key">
                    <div class="flex items-center gap-2 text-sm font-medium border-b border-base-300 pb-1 mb-1 min-w-0 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                      ${primMarkEl('g.mark', 'size-4')}
                      <i x-show="!g.mark" class="ph ph-folder text-base-content/50 shrink-0" aria-hidden="true"></i>
                      <span class="truncate" :data-title-tip="g.gloss || null" x-text="g.label"></span>
                      <span class="ml-auto shrink-0 tabular-nums text-base-content/60" data-part="meta" x-text="plural(g.tables.length, 'table')"></span>
                    </div>
                    <template x-for="t in g.tables" :key="t.key">
                      <div class="py-1.5 border-b border-base-200 min-w-0" data-part="item" :data-table="t.path" :data-at="'table:' + t.path">
                        <!-- Beside the name, what holds the table and what draws it, in
                             two places every row keeps, so a gap shows going down. -->
                        <div class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 min-w-0">
                          <div class="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap min-w-0">
                            <button type="button" ${tableTipOn('t', 'null')} data-part="title"
                                    class="inline-flex items-baseline gap-1.5 font-medium text-left break-all hover:text-primary"
                                    :class="tableTipIs(t, null) ? 'text-primary' : 'text-base-content/80'">
                              <i x-show="t.reg" class="${REGISTRY_GLYPH} text-base-content/40 shrink-0" aria-hidden="true"></i>
                              <i x-show="!t.reg" class="ph ph-file-csv text-base-content/40 shrink-0" aria-hidden="true"></i>
                              <span><span x-show="mapTab === 'registries' && t.twin" class="font-normal text-base-content/50" x-text="t.folder + '/'"></span><span x-text="t.name"></span></span></button>
                            <span x-show="t.reg" class="text-sm text-base-content/60" data-part="summary" x-text="t.reg?.title"></span>
                            <span class="text-sm tabular-nums text-base-content/50" data-part="meta" x-text="t.rows != null ? rowCount(t.rows) : tableUncounted(t) ? 'not in a census' : ''"></span>
                          </div>
                          <div x-show="t.reg" class="flex items-center gap-3 @3xl:grid @3xl:grid-cols-[17rem_8rem] text-sm text-base-content/60" data-part="meta" data-at="table-marks">
                            <a x-show="hasGate(t.reg || {})" x-blob="hasGate(t.reg || {}) ? peek(t.reg.gate) : ''" class="inline-flex items-center gap-1 min-w-0 hover:text-primary"
                               :aria-label="'Gated by ' + t.reg?.gate" :data-title-tip="'Gated by ' + t.reg?.gate">
                              <i class="ph ph-shield-check text-base shrink-0" aria-hidden="true"></i><span class="hidden @3xl:inline truncate" x-text="String(t.reg?.gate || '').split('/').pop()"></span></a>
                            <span x-show="!hasGate(t.reg || {})" class="badge badge-warning badge-sm">no gate</span>
                            <span x-show="(t.reg?.renders_in || []).length" class="inline-flex items-center gap-1 tabular-nums" :data-title-tip="'Read by ' + (t.reg?.renders_in || []).join(', ')">
                              <i class="ph ph-app-window text-base shrink-0" aria-hidden="true"></i><span x-text="(t.reg?.renders_in || []).length"></span><span class="hidden @3xl:inline" x-text="(t.reg?.renders_in || []).length === 1 ? 'file' : 'files'"></span></span>
                            <span x-show="!(t.reg?.renders_in || []).length" class="badge badge-warning badge-sm whitespace-nowrap">no app surface</span>
                          </div>
                          <span x-show="!t.reg" class="text-sm text-base-content/50 @3xl:w-[25.75rem]" data-part="meta">not a registry</span>
                        </div>
                        <div class="flex flex-wrap gap-1 mt-1 min-w-0" data-part="body">
                          <template x-for="c in t.cols" :key="c.i">
                            <button type="button" ${tableTipOn('t', 'c')} :data-col="c.name"
                                    class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-sm transition-opacity"
                                    :class="[primTint(c.primitive), c.key ? 'font-semibold text-base-content' : 'text-base-content/75',
                                             c.missing ? 'outline-1 outline-dashed outline-warning' : '',
                                             primPick && !primIs(c, primPick) && c.joint?.primitive !== primPick ? 'opacity-30' : '',
                                             tableTipIs(t, c) ? 'ring-2 ring-primary/60' : '']">
                              ${primMarkEl('c.primitive', 'size-3.5')}
                              <span x-text="c.name"></span></button>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <p x-show="!tableShown.length" class="text-base text-base-content/50 py-5">No matching tables.</p>
              <button type="button" x-show="tableShown.length > dataLimit" @click="dataLimit += 200"
                      class="btn btn-ghost btn-sm mb-4" x-text="'Show 200 more of ' + tableShown.length"></button>
            </div>

            <!-- One panel for a table or one of its columns, so the list keeps
                 its geometry while a definition is read. kits/panel-tip.js
                 owns the way out. -->
            <div id="map-table-tip" x-ref="tableTipPanel" x-show="tableTip" x-cloak data-table-tip-panel
                 role="dialog" :aria-label="tableTipTitle" tabindex="-1"
                 @mouseenter="clearTimeout(_tableTipTimer)" @mouseleave="leaveTableTip()"
                 @keydown.escape.stop.prevent="closeTableTip(true)"
                 class="fixed z-[100] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 overflow-y-auto overscroll-contain"
                 :style="tableTipPosition">
              <div x-html="tableTipClose"></div>
              <template x-for="c in (tableTip?.c ? [tableTip.c] : [])" :key="'c:' + c.i">
                <div class="flex flex-col gap-2 min-w-0" data-table-tip-column>
                  <div class="flex items-center gap-2 flex-wrap min-w-0">
                    ${primMarkEl('c.primitive', 'size-6')}
                    <h3 class="font-mono text-base font-semibold break-all" x-text="c.name"></h3>
                    <span x-show="c.key" class="badge badge-sm badge-ghost">key</span>
                    <span x-show="c.decl?.mode === 'computed'" class="badge badge-sm badge-success"
                          x-text="'computed' + (c.decl?.deriver ? ' by ' + c.decl.deriver : '')"></span>
                    <span x-show="c.decl?.origin" class="badge badge-sm badge-outline" x-text="c.decl?.origin"></span>
                  </div>
                  <p class="text-base-content/50 break-all" x-text="tableTip.t.path"></p>
                  <p x-show="c.decl?.gloss" class="text-base text-base-content/75 first-letter:uppercase" x-text="c.decl?.gloss"></p>
                  <p x-show="c.decl?.values" class="font-mono text-primary/70 break-words" x-text="(c.decl?.values || []).join(' | ')"></p>
                  <p x-show="c.primitive" class="text-base-content/60">
                    <span class="font-semibold" :class="primTone(c.primitive)" x-text="c.primitive"></span>
                    <span x-text="primGloss(c.primitive)"></span></p>
                  <p x-show="c.joint" class="text-base-content/60 first-letter:uppercase" x-text="c.joint?.gloss"></p>
                  <p x-show="!c.decl && !c.joint" class="text-base-content/60">No registry declares this column, so it has no primitive.</p>
                  <p x-show="c.missing" class="text-warning">Declared for this table and absent from the header its census read.</p>
                  <a x-show="c.decl" x-blob="primDeclPeek(c.decl)" @click="closeTableTip()" class="inline-flex items-center gap-1.5 text-primary">
                    <i class="ph ph-arrow-square-out" aria-hidden="true"></i><span x-text="'Declared in ' + (c.decl?.declared || '')"></span></a>
                </div>
              </template>
              <template x-for="t in (tableTip && !tableTip.c ? [tableTip.t] : [])" :key="'t:' + t.key">
                <div class="flex flex-col gap-2 min-w-0" data-table-tip-table>
                  <h3 class="text-base font-semibold break-all" x-text="t.path"></h3>
                  <p class="text-base-content/60 tabular-nums" x-text="tableFacts(t)"></p>
                  <template x-for="reg in (t.reg ? [t.reg] : [])" :key="reg.id">
                    <div class="flex flex-col gap-2 min-w-0 border-l-2 border-base-300 pl-3">
                      <div class="flex items-baseline gap-2 flex-wrap">
                        <i class="${REGISTRY_GLYPH} text-base-content/50" aria-hidden="true"></i>
                        <span class="font-semibold" x-text="reg.title"></span>
                        <span class="badge badge-sm" :class="reg.membership === 'computed' ? 'badge-success' : 'badge-info'" x-text="reg.membership"></span>
                        <span x-show="reg.inherits" class="badge badge-sm badge-ghost" x-text="'inherits ' + reg.inherits"></span>
                        <span x-show="reg.span === 'estate'" class="badge badge-sm badge-accent">estate</span>
                      </div>
                      <p class="text-base-content/75" x-text="reg.gloss"></p>
                      <p class="text-base-content/60"><span class="font-semibold">Keyed by</span>
                        <span class="font-mono" x-text="reg.key"></span>,
                        <span x-text="reg.identity ? 'in ' + reg.identity : 'opaque, comparable to nothing'"></span>
                        <span x-show="reg.fields !== 'governed'" class="badge badge-warning badge-sm" x-text="reg.fields"></span></p>
                      <p class="text-base-content/60"><span class="font-semibold">Asserts about</span> <span x-text="reg.target"></span></p>
                      <p class="text-base-content/60" x-text="reg.scope"></p>
                      <p class="text-base-content/60 tabular-nums" x-text="registryFacts(reg)"></p>
                      <div x-show="(reg.renders_in || []).length" class="flex items-baseline gap-1.5 flex-wrap">
                        <span class="font-semibold text-base-content/60">Renders in</span>
                        <template x-for="f in (reg.renders_in || [])" :key="f">
                          <a x-blob="peek(f)" @click="closeTableTip()" class="badge badge-ghost badge-sm font-mono hover:badge-primary transition-colors" x-text="f.split('/').pop()"></a>
                        </template>
                      </div>
                      <p x-show="!(reg.renders_in || []).length" class="text-warning">No file under lib/, pages/ or app/ names this registry's file, so nothing in the app reads it.</p>
                      <a x-show="hasGate(reg)" x-blob="peek(reg.gate)" @click="closeTableTip()" class="inline-flex items-center gap-1.5 text-base-content/60 hover:text-primary">
                        <i class="ph ph-shield-check" aria-hidden="true"></i><span x-text="'Gated by ' + reg.gate"></span></a>
                      <p x-show="!hasGate(reg)" class="text-warning">No gate: nothing fails when this registry and the repository disagree.</p>
                    </div>
                  </template>
                  <div class="flex items-center gap-4 flex-wrap">
                    <button type="button" @click="closeTableTip(); openDataFile(t)" class="inline-flex items-center gap-1.5 text-primary">
                      <i class="ph ph-table" aria-hidden="true"></i>Open in Files</button>
                    <a x-blob="tablePeek(t)" @click="closeTableTip()" class="inline-flex items-center gap-1.5 text-base-content/60 hover:text-primary">
                      <i class="ph ph-github-logo" aria-hidden="true"></i>Source</a>
                  </div>
                </div>
              </template>
            </div>
          </section>
      `,

      regFig: null,
      regFigLoading: false,
      // The anatomy card's state: its tab, the part a tap pinned, the part
      // or column under the pointer (regLit, regColLit).
      regOpen: false, regTab: 'anatomy', regPart: 0, regHot: 0, regCol: '',

      // The Registries tab's two gaps, each a chip that narrows the list to
      // the registries with it.
      regGap: '',
      regGapIs(reg, k){ return k === 'gate' ? !this.hasGate(reg) : !(reg.renders_in || []).length; },
      get regGaps(){
        if (this.mapTab !== 'registries') return [];
        return [{ k: 'gate', n: 'no gate', i: 'ph-shield-slash' }, { k: 'surface', n: 'no app surface', i: 'ph-app-window' }]
          .map(g => ({ ...g, count: this.registryRows.filter(r => this.regGapIs(r, g.k)).length })).filter(g => g.count);
      },

      // ── Data, federated ───────────────────────────────────────────────────
      // One inventory per declaration. Refresh follows the config crawl; the
      // request number keeps an older read from restoring obsolete sources.
      dataCensus: null,
      dataLoading: false,
      dataErr: '',
      dataScope: '',
      dataQ: '',
      dataLimit: 200,
      _dataRun: 0,
      get dataNeedsRetry(){
        return !!this.dataErr || (this.dataCensus || []).some(s => s.state === 'unavailable');
      },
      refreshDataCensus(){
        this._dataRun++;
        this.dataCensus = null;
        this.dataLoading = false;
        this.dataErr = '';
        this.dataLimit = 200;
        if (['data', 'registries'].includes(this.mapTab)) return this.loadDataCensus();
      },
      async loadDataCensus(force = false){
        if (!force && (this.dataLoading || (this.dataCensus && !this.dataNeedsRetry))) return;
        const run = ++this._dataRun;
        const token = window.TOKEN, hubRepo = this.hub(), ref = useRef();
        const authed = this.hasToken();
        // This loader already caches successful results. An actual read must
        // bypass both GH's memo and HTTP caching, especially after Refresh.
        // The config cache is the exception that proves it: its fresh read is
        // shared with the other loaders for a minute (readConfigsCache).
        const fresh = window.GH.FRESH;
        this.dataLoading = true;
        this.dataErr = '';
        const configs = new Map(), errors = [];
        try {
          try {
            const hub = new window.GH({ token, repo: hubRepo, ref });
            configs.set(hubRepo, { config: JSON.parse((await hub.get('.web-tools.json', fresh)).text), ref });
          } catch (e) { errors.push('Hub declaration unavailable: ' + (e?.message || e)); }
          if (authed) {
            try {
              const cache = await readConfigsCache(this.registry(), token, force);
              // Each census file is only displayed, so it follows the selection.
              for (const [repo, entry] of Object.entries(cache?.repos || {})) {
                if (repo !== hubRepo && entry?.config?.estate === true)
                  configs.set(repo, { config: entry.config, ref: selRef(repo, entry.config?.data?.census) });
              }
            } catch (e) { errors.push('Estate declarations unavailable: ' + (e?.message || e)); }
          }
          if (run !== this._dataRun) return;
          const sources = [...configs].map(([repo, entry]) => {
            const path = entry.config?.data?.census;
            return { repo, ref: entry.ref, path,
                     state: path === undefined ? 'undeclared' : 'loading', files: [] };
          }).sort((a, b) => (a.repo === hubRepo ? -1 : b.repo === hubRepo ? 1 : 0)
                             || a.repo.localeCompare(b.repo));
          await Promise.all(sources.filter(s => s.state === 'loading').map(async s => {
            try {
              if (!this.validDataPath(s.path)) throw new Error('Invalid census path');
              const gh = new window.GH({ token, repo: s.repo, ref: s.ref });
              const raw = (await gh.get(s.path, fresh)).text;
              // Census fields are single-line: the generator JSON-encodes
              // headers, including embedded newlines. Csv.rows trims values,
              // which would change a valid filename beginning with a space.
              const lines = raw.split(/\r?\n/).filter(line => line !== '');
              const heading = window.Csv.parseLine(lines.shift() || '');
              if (heading.length !== 5 || heading.join(',') !== 'path,rows,columns,bytes,headers')
                throw new Error('Unexpected census columns');
              const seen = new Set();
              s.files = lines.map(line => {
                const cells = window.Csv.parseLine(line);
                const [path, rows, columns, bytes, json] = cells;
                if (cells.length !== 5 || !this.validDataPath(path) || seen.has(path))
                  throw new Error('Invalid or duplicate CSV path');
                seen.add(path);
                const headers = JSON.parse(json);
                const measurements = [rows, columns, bytes];
                const numbers = measurements.map(Number);
                if (!Array.isArray(headers) || !headers.every(h => typeof h === 'string') ||
                    measurements.some(n => !/^\d+$/.test(n)) ||
                    numbers.some(n => !Number.isSafeInteger(n)) || headers.length !== numbers[1])
                  throw new Error('Invalid CSV measurements');
                return { repo: s.repo, ref: s.ref, path, rows: numbers[0],
                         columns: numbers[1], bytes: numbers[2], headers };
              });
              if (!seen.has(s.path)) throw new Error('Census does not include itself');
              s.state = s.files.length === 1 ? 'empty' : 'declared';
            } catch (e) { s.state = 'unavailable'; s.error = e?.message || String(e); s.files = []; }
          }));
          if (run !== this._dataRun) return;
          this.dataCensus = sources;
          this.dataErr = errors.join(' · ');
          if (this.dataScope && !sources.some(s => s.repo === this.dataScope)) this.dataScope = '';
        } finally {
          if (run === this._dataRun) this.dataLoading = false;
        }
      },
      validDataPath(path){
        return typeof path === 'string' && /\.csv$/i.test(path) &&
          !/^[a-z]:/i.test(path) && !/[\\\r\n]/.test(path) &&
          path.split('/').every(part => part && part !== '.' && part !== '..');
      },
      get dataSources(){
        return (this.dataCensus || []).filter(s => !this.dataScope || s.repo === this.dataScope);
      },
      // A repository's scope reads its tables; Registries is the hub's alone,
      // so it draws no repository strip.
      get dataRepoItems(){
        if (this.mapTab === 'registries') return [];
        const all = this.tableAll, repos = [...new Set(all.map(t => t.repo))];
        const state = repo => { const s = (this.dataCensus || []).find(x => x.repo === repo); return s ? repo + ' · ' + this.dataStateLabel(s) : repo; };
        return [{ key: '', label: 'All', n: all.length },
          ...repos.map(repo => ({ key: repo, label: repo.split('/').pop(), n: all.filter(t => t.repo === repo).length, title: state(repo) }))];
      },
      // What failed, once each: both loaders read the config cache, so a
      // failed read would otherwise say so twice.
      get dataErrors(){
        return [...new Set([...[this.dataErr, this.estateColumnsErr].flatMap(e => e ? e.split(' · ') : []),
          ...this.dataSources.filter(s => s.error).map(s => s.repo + ': ' + s.error)])];
      },
      dataStateLabel(s){
        if (s.state === 'undeclared') return 'No census declared';
        if (s.state === 'unavailable') return 'Census unavailable';
        if (s.state === 'empty') return 'Census lists no other CSVs';
        return 'Census lists ' + (s.files.length - 1) + ' other CSVs';
      },
      dataSize(n){ return window.Traffic.fmtBytes(n, ''); },
      async openDataFile(f){
        const shell = window.__app;
        if (!shell) return;
        await shell.ensureBrowser(f.repo, f.ref);
        const browser = Alpine.store('browser');
        if (browser.repo !== f.repo || browser.ref !== f.ref) {
          window.Alpine?.store?.('toast')?.('warning',
            'Could not open ' + f.repo + '@' + f.ref + ' in Files', 'alert-warning', 4000);
          return;
        }
        await shell.openFile(f.path);
      },
      // ── Columns ───────────────────────────────────────────────────────────
      // Every declared column under the primitive it holds, in
      // docs/column-primitives.md's four. The hub's columns come from its own
      // registry pair: each property's column_primitive, and each registry's
      // key under key_primitive unless the key is also declared as a property.
      // Another repository's come from the column registries it declares under
      // data.columns, read through the config cache with a token the way
      // loadDataCensus reads data.census. The marks and definitions are
      // docs/vocabularies.csv's rows for column_primitive; the colours are
      // PRIM_TONE's, one daisyUI colour per primitive, painted on the mark
      // alone. A chip tinted in the same colour read too strong beside its
      // mark (owner, 2026-10-24), so every declared chip is one grey.
      PRIM_ORDER: ['id', 'label', 'locator', 'value'],
      PRIM_TONE: { id: 'text-info', label: 'text-secondary', locator: 'text-accent', value: 'text-base-content/60' },
      primPick: '',
      estateColumns: null,
      estateColumnsLoading: false,
      estateColumnsErr: '',
      _colRun: 0,
      primVocab(p){
        return (this.propsReg?.vocab || []).find(x => x.registry === 'properties' && x.property === 'column_primitive' && x.value === p) || {};
      },
      primMark(p){
        const v = this.primVocab(p).icon || '';
        return v.endsWith('.svg') ? window.__app?.hubMarkSrc?.(v) || '' : '';
      },
      primTone(p){ return this.PRIM_TONE[p] || ''; },
      // An undeclared column's chip is a fainter grey, and has no mark.
      primTint(p){ return this.PRIM_TONE[p] ? 'bg-base-200/70' : 'bg-base-200/30'; },
      primIs(c, p){ return p === 'none' ? !this.PRIM_ORDER.includes(c.primitive) : c.primitive === p; },
      primGloss(p){ return this.primVocab(p).gloss || ''; },
      primDeclPeek(c){ return c?.declared ? (window.SourcePeek?.addr(c.repo, c.ref, c.declared) || null) : null; },
      refreshEstateColumns(){
        this._colRun++;
        this.estateColumns = null;
        this.estateColumnsLoading = false;
        this.estateColumnsErr = '';
        if (['data', 'registries'].includes(this.mapTab)) return this.loadEstateColumns();
      },
      async loadEstateColumns(force = false){
        if (!force && (this.estateColumnsLoading || this.estateColumns)) return;
        if (!this.hasToken()) { this.estateColumns = []; return; }
        const run = ++this._colRun, token = window.TOKEN, fresh = window.GH.FRESH, hubRepo = this.hub();
        this.estateColumnsLoading = true;
        this.estateColumnsErr = '';
        const errors = [], sources = [];
        try {
          try {
            const cache = await readConfigsCache(this.registry(), token, force);
            for (const [repo, entry] of Object.entries(cache?.repos || {})) {
              const decl = entry?.config?.data?.columns;
              if (repo === hubRepo || entry?.config?.estate !== true || !Array.isArray(decl)) continue;
              for (const d of decl) sources.push({ repo, ref: selRef(repo, d?.path), decl: d || {}, rows: [] });
            }
          } catch (e) { errors.push('Estate declarations unavailable: ' + (e?.message || e)); }
          if (run !== this._colRun) return;
          await Promise.all(sources.map(async s => {
            try {
              const { path, table, column } = s.decl, base = s.decl.base ? String(s.decl.base).replace(/\/+$/, '') + '/' : '';
              if (!this.validDataPath(path) || !table || !column) throw new Error('a data.columns entry needs a CSV path, a table column and a column column');
              const raw = (await new window.GH({ token, repo: s.repo, ref: s.ref }).get(path, fresh)).text;
              const rows = window.Csv.rows(raw);
              const missing = ['column_primitive', table, column, s.decl.origin, s.decl.gloss].filter(k => k && rows.length && !(k in rows[0]));
              if (missing.length) throw new Error(path + ' has no ' + missing.join(', ') + ' column');
              s.rows = rows.filter(r => r[table] && r[column]).map(r => ({
                repo: s.repo, ref: s.ref, table: r[table], file: base + r[table], title: r[table].split('/').pop(),
                column: r[column], primitive: r.column_primitive || '', key: false, declared: path,
                origin: s.decl.origin ? r[s.decl.origin] || '' : '', gloss: s.decl.gloss ? r[s.decl.gloss] || '' : '' }));
            } catch (e) { errors.push(s.repo + ': ' + (e?.message || e)); s.rows = []; }
          }));
          if (run !== this._colRun) return;
          this.estateColumns = sources;
          this.estateColumnsErr = errors.join(' · ');
        } finally {
          if (run === this._colRun) this.estateColumnsLoading = false;
        }
      },
      get primAll(){
        const r = this.propsReg, e = this.estateColumns;
        if (!r) return [];
        if (primMemo.r === r && primMemo.e === e) return primMemo.all;
        const hub = this.hub(), ref = useRef(), out = [];
        for (const reg of r.registries) {
          const decls = r.properties.filter(d => d.registry === reg.id);
          const base = { repo: hub, ref, table: reg.id, title: reg.title, file: reg.file };
          // A compound key (task+tag) is no one column: it is listed as the
          // registry declares it, and the Tables list draws its parts.
          const parts = reg.key.split('+');
          if (!decls.some(d => d.property === reg.key))
            out.push({ ...base, column: reg.key, primitive: reg.key_primitive, key: true, mode: 'recorded', declared: PROPS_MANIFEST,
              ...(parts.length > 1 ? { parts } : {}),
              gloss: 'the registry\'s key' + (parts.length > 1 ? ', the ' + parts.join(', ') + ' columns together' : '')
                + (reg.identity ? ', in the ' + reg.identity + ' identity space' : ', comparable to no other registry\'s') });
          for (const d of decls)
            out.push({ ...base, column: d.property, primitive: d.column_primitive, key: parts.includes(d.property), declared: PROPS_DECLS,
              mode: d.mode, deriver: d.deriver, values: d.values, gloss: d.gloss });
        }
        for (const s of e || []) out.push(...s.rows);
        const all = out.map(c => ({ ...c, uid: c.repo + ':' + c.file + '#' + c.column }));
        Object.assign(primMemo, { r, e, all, index: new Map(all.map(c => [c.uid, c])) });
        return all;
      },
      get primIndex(){ this.primAll; return primMemo.index; },
      // ── Tables ────────────────────────────────────────────────────────────
      // One line per table: each CSV a census lists, joined by repository and
      // path to the columns its registries declare, then each declared table
      // no census lists. A header no registry declares is a grey chip; a
      // declared column the header lacks follows the header, outlined.
      get tableAll(){
        const census = this.dataCensus, r = this.propsReg, e = this.estateColumns;
        if (tableMemo.census === census && tableMemo.r === r && tableMemo.e === e) return tableMemo.all;
        const hub = this.hub(), declared = new Map(), regs = new Map(this.registryRows.map(g => [g.file, g]));
        for (const c of this.primAll) {
          const k = c.repo + ':' + c.file;
          if (!declared.has(k)) declared.set(k, []);
          declared.get(k).push(c);
        }
        // `joint` is the compound key a column is one part of: the parts are
        // drawn as keys, and the joined name, which no header holds, is not.
        const col = (name, decl, missing = false, joint = null) =>
          ({ name, decl: decl || null, primitive: decl?.primitive || '', key: !!decl?.key || !!joint, missing, joint });
        const table = (repo, ref, path, f) => {
          const decl = declared.get(repo + ':' + path) || [];
          declared.delete(repo + ':' + path);
          const named = new Map(decl.map(c => [c.column, c])), joined = decl.find(c => c.parts), has = h => joined?.parts.includes(h) ? joined : null;
          const cols = f
            ? [...f.headers.map(h => col(h, named.get(h), false, has(h))),
               ...decl.filter(c => !c.parts && !f.headers.includes(c.column)).map(c => col(c.column, c, true))]
            : [...(joined?.parts || []).filter(h => !named.has(h)).map(h => col(h, null, false, joined)),
               ...decl.filter(c => !c.parts).sort((a, b) => b.key - a.key).map(c => col(c.column, c, false, has(c.column)))];
          // A header can repeat a name, so a column is told apart by place.
          cols.forEach((c, i) => { c.i = i; });
          return { key: repo + ':' + path, repo, ref, path, name: path.split('/').pop(),
                   folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '/',
                   rows: f ? f.rows : null, bytes: f ? f.bytes : null, inCensus: !!f,
                   reg: repo === hub ? regs.get(path) || null : null, cols };
        };
        const all = [];
        for (const s of census || []) for (const f of s.files) all.push(table(s.repo, s.ref, f.path, f));
        for (const list of [...declared.values()]) all.push(table(list[0].repo, list[0].ref, list[0].file, null));
        // A folder holding a declared column leads its repository, so the
        // first screen under All shows marks rather than the grey of tables
        // nothing declares (owner, 2026-10-24).
        const declaredIn = new Set(all.filter(t => t.cols.some(c => c.primitive)).map(t => t.repo + ':' + t.folder));
        const lead = t => declaredIn.has(t.repo + ':' + t.folder) ? 0 : 1;
        all.sort((a, b) => (a.repo === hub ? -1 : 0) - (b.repo === hub ? -1 : 0) || a.repo.localeCompare(b.repo)
          || lead(a) - lead(b) || a.path.localeCompare(b.path));
        // Registries whose file name another registry's repeats.
        const names = all.filter(t => t.reg).map(t => t.name);
        for (const t of all) t.twin = !!t.reg && names.indexOf(t.name) !== names.lastIndexOf(t.name);
        Object.assign(tableMemo, { census, r, e, all });
        return all;
      },
      // Narrowed by the Registries chip, the repository and the query, not by
      // the picked primitive, so the primitive chips count what a query found.
      get tableScoped(){
        const q = this.dataQ.trim().toLowerCase(), reg = this.mapTab === 'registries';
        const has = v => String(v || '').toLowerCase().includes(q);
        return this.tableAll.filter(t => (reg ? t.reg && (!this.regGap || this.regGapIs(t.reg, this.regGap)) : !this.dataScope || t.repo === this.dataScope)
          && (!q || has(t.repo) || has(t.path) || has(t.reg?.title) || has(t.reg?.gloss)
              || t.cols.some(c => has(c.name) || has(c.decl?.gloss) || has(c.decl?.origin))));
      },
      get tableShown(){ return this.primPick ? this.tableScoped.filter(t => t.cols.some(c => this.primIs(c, this.primPick) || c.joint?.primitive === this.primPick)) : this.tableScoped; },
      get primCounts(){
        const cols = this.tableScoped.flatMap(t => t.cols);
        const none = cols.filter(c => !this.PRIM_ORDER.includes(c.primitive)).length;
        return [{ k: '', label: 'All columns', n: cols.length },
          ...this.PRIM_ORDER.map(p => ({ k: p, label: p, gloss: this.primGloss(p), n: cols.filter(c => c.primitive === p).length })),
          ...(none ? [{ k: 'none', label: 'undeclared', gloss: 'no registry declares the column', n: none }] : [])];
      },
      // Folders, each under its repository; Registries groups by what a key
      // is, under docs/vocabularies.csv's rows for key_primitive, locators
      // first, since a reader looking for a file's registry starts there.
      get tableGroups(){
        const shown = this.tableShown.slice(0, this.dataLimit);
        if (this.mapTab === 'registries') {
          const vocab = (this.propsReg?.vocab || []).filter(x => x.registry === 'registries' && x.property === 'key_primitive');
          const order = new Map(this.registryRows.map((g, i) => [g.id, i]));
          return ['locator', 'id'].map(k => {
            const v = vocab.find(x => x.value === k) || {};
            return { key: k, mark: k, label: v.label || k, gloss: v.gloss || '',
                     tables: shown.filter(t => t.reg.key_primitive === k).sort((a, b) => order.get(a.reg.id) - order.get(b.reg.id)) };
          }).filter(g => g.tables.length);
        }
        const groups = new Map(), named = !this.dataScope && new Set(shown.map(t => t.repo)).size > 1;
        for (const t of shown) {
          const key = t.repo + ':' + t.folder;
          if (!groups.has(key)) groups.set(key, { key, mark: '', label: (named ? t.repo.split('/').pop() + ' / ' : '') + t.folder, gloss: '', tables: [] });
          groups.get(key).tables.push(t);
        }
        return [...groups.values()];
      },
      // A table its repository's census was read and does not list. A census
      // that failed to load says nothing of its tables.
      tableUncounted(t){
        const s = this.dataCensus;
        return !!s && !this.dataLoading && !t.inCensus && !s.some(x => x.repo === t.repo && x.state === 'unavailable');
      },
      tableFacts(t){
        return [t.repo, t.rows != null && this.rowCount(t.rows), this.plural(t.cols.length, 'column'),
          t.bytes != null && this.dataSize(t.bytes), !t.inCensus && 'listed by no census'].filter(Boolean).join(' · ');
      },
      registryFacts(reg){
        const n = reg.decls.length;
        return [n + (n === 1 ? ' property' : ' properties'),
          reg.nValue && reg.nValue + ' required', reg.nCounted && reg.nCounted + ' counted',
          reg.nClosed && reg.nClosed + ' closed domain', reg.nComputed && reg.nComputed + ' computed'].filter(Boolean).join(' · ');
      },
      rowCount(n){ return n.toLocaleString() + (n === 1 ? ' row' : ' rows'); },
      tablePeek(t){ return window.SourcePeek?.addr(t.repo, t.ref, t.path) || null; },

      // ── The Data tab's panel-tip ──────────────────────────────────────────
      // One panel for a table or one of its columns, the same contract as the
      // Tests view's: hover opens it on a fine pointer, a tap pins it, and
      // PanelTip owns the ways out.
      tableTip: null, tableTipClose: '', tableTipPosition: '',
      _tableTipTimer: null, _tableTipRun: 0, _tableTipWire: null, _tableTipAnchor: null, _tableTipReturning: false,
      tableTipIs(t, c){ return this.tableTip?.t.key === t.key && (this.tableTip.c?.i ?? null) === (c?.i ?? null); },
      get tableTipTitle(){ return this.tableTip ? (this.tableTip.c?.name || this.tableTip.t.path) : ''; },
      async showTableTip(t, c, anchor, pinned){
        const run = ++this._tableTipRun;
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (run !== this._tableTipRun || !anchor.isConnected || !['data', 'registries'].includes(this.mapTab)) return;
        const panel = this.$refs.tableTipPanel;
        if (!panel) return;
        if (!this._tableTipWire && window.PanelTip) this._tableTipWire = window.PanelTip.wire(panel, {
          onClose: () => this.closeTableTip(), except: ['[data-table-tip-trigger]'], label: 'Table details'
        });
        this._tableTipAnchor = anchor;
        // Placed by the kit against the anchor: under it where it fits, else on
        // the roomier side, capped to that room (PanelTip.place).
        const vh = document.documentElement.clientHeight;
        const place = (t) => window.PanelTip ? window.PanelTip.place(anchor, t, { width: 440, maxHeight: Math.min(vh - 24, Math.round(vh * 0.7), 560), gutter: 12, edge: 12, gap: 6 }).style : '';
        this.tableTipPosition = place(null);
        this.tableTipClose = window.PanelTip?.closeHTML(pinned) || '';
        this.tableTip = { t, c, pinned };
        this.$nextTick(() => {
          if (run !== this._tableTipRun || !this.tableTip) return;
          panel.scrollTop = 0;
          this.tableTipPosition = place(panel);
          // Focus once the panel stands where it will stay.
          if (pinned) requestAnimationFrame(() => panel.focus({ preventScroll: true }));
        });
      },
      toggleTableTip(t, c, anchor){
        clearTimeout(this._tableTipTimer);
        if (this.tableTipIs(t, c) && this.tableTip.pinned) return this.closeTableTip(true);
        return this.showTableTip(t, c, anchor, true);
      },
      hoverTableTip(t, c, anchor, focus = false){
        if (this._tableTipReturning || this.tableTip?.pinned) return;
        if (!focus && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        clearTimeout(this._tableTipTimer);
        this._tableTipTimer = setTimeout(() => this.showTableTip(t, c, anchor, false), 140);
      },
      leaveTableTip(){
        clearTimeout(this._tableTipTimer);
        if (!this.tableTip) { this._tableTipRun++; return; }
        if (!this.tableTip.pinned) this._tableTipTimer = setTimeout(() => this.closeTableTip(), 220);
      },
      closeTableTip(focus = false){
        clearTimeout(this._tableTipTimer);
        this._tableTipRun++;
        this.tableTip = null;
        this.regPart = 0;
        if (focus && this._tableTipAnchor?.isConnected) {
          this._tableTipReturning = true;
          this._tableTipAnchor.focus({ preventScroll: true });
          this._tableTipReturning = false;
        }
      },

      // The anatomy card's example rows: docs/docs.csv for the excerpt and
      // the registry side of the stream tab, and the pages and tools rows of
      // docs/registries.md's own ownership example. A failed read leaves the
      // card out and the tables below as they were.
      async loadRegFig(){
        if (this.regFig || this.regFigLoading) return;
        this.regFigLoading = true;
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [docs, pages, tools] = await Promise.all([DOCS_MANIFEST, PAGES_CATALOG, TOOLS_GALLERY]
            .map(f => gh.get(f).then(r => window.Csv.rows(r.text))));
          this.regFig = { docs, pages, tools };
        } catch { /* no card */ } finally { this.regFigLoading = false; }
      },
      // The anatomy card: the list's own table object for docs/docs.csv, so
      // the card's header line and chips cannot drift from its row below,
      // with the three columns its excerpt shows and the column each
      // numbered part names. Null until both reads are in.
      get regCard(){
        const f = this.regFig;
        if (!f || !this.propsReg) return null;
        const t = this.tableAll.find(x => x.repo === this.hub() && x.path === DOCS_MANIFEST);
        if (!t?.reg) return null;
        const key = t.cols.find(c => c.key), rec = t.cols.find(c => !c.key && c.decl?.mode === 'recorded');
        const comp = t.cols.find(c => c.decl?.mode === 'computed' && c.decl.values) || t.cols.find(c => c.decl?.mode === 'computed');
        const vocab = [comp, ...t.cols].find(c => c?.decl?.values);
        if (!key || !rec || !comp) return null;
        const cols = [key, rec, comp], rows = f.docs.slice(0, 3);
        // The excerpt's cells in grid order, a gutter (for part 2) leading each row.
        const cells = rows.flatMap((r, ri) => [null, ...cols].map((c, ci) => ({ r, ri, c, ci })));
        return { t, cols, rows, cells,
                 part: { 3: key.name, 4: rec.name, 5: comp.name, 6: vocab?.name || '' } };
      },
      // One line per numbered part: a label and this registry's own value,
      // read from its rows so a renamed deriver or a new value reads
      // through. What the part means in general rides in `tip`, a
      // title-tip, and in the panel a tap opens. `badge` is the list's mark
      // for a missing gate or surface, shown in place of a value.
      get regLegend(){
        const a = this.regCard;
        if (!a) return [];
        const { t } = a, reg = t.reg, col = n => t.cols.find(c => c.name === a.part[n]);
        const comp = col(5), vocab = col(6), base = p => String(p || '').split('/').pop();
        const surface = reg.renders_in || [], gated = this.hasGate(reg);
        return [
          { n: 1, label: 'Registry', text: '', tip: 'One committed CSV, declared by its row in docs/registries.csv' },
          { n: 2, label: 'Target', text: reg.target.split(/[:;]/)[0].trim(), tip: 'What one row is about' },
          { n: 3, label: 'Key', text: a.part[3], tip: 'Finds the row, which is edited in place' },
          { n: 4, label: 'Recorded', text: a.part[4], tip: 'Written by a person, declared in docs/properties.csv' },
          { n: 5, label: 'Computed', text: a.part[5] + ', by ' + base(comp?.decl?.deriver), tip: 'Written by the deriver script docs/properties.csv names' },
          ...(vocab ? [{ n: 6, label: 'Vocabulary', text: vocab.decl.values.join(', '), tip: 'The closed values of ' + a.part[6] + ', in docs/vocabularies.csv' }] : []),
          { n: 7, label: 'Gate', text: gated ? base(reg.gate) : '', badge: gated ? '' : 'no gate',
            tip: 'The test that fails when the registry and the repository disagree; without one the list reads no gate' },
          { n: 8, label: 'App surface', text: surface.map(base).join(', '), badge: surface.length ? '' : 'no app surface',
            tip: 'Code under lib/, pages/ or app/ that reads the file; without any the list reads no app surface' },
        ];
      },
      // A part is lit by the pointer first (a part, or a column standing for
      // one), then by the part a tap pinned.
      regLit(n){
        const a = this.regCard;
        if (!a) return false;
        if (this.regHot) return this.regHot === n;
        if (this.regCol) return !!a.part[n] && a.part[n] === this.regCol;
        return this.regTipped(a, n);
      },
      // While the panel is open on the card's table, its column (opened
      // from the card or from the list's own row) lights every counterpart.
      regTipped(a, n){
        const tip = this.tableTip;
        if (!tip || tip.t.key !== a.t.key) return false;
        return tip.c ? a.part[n] === tip.c.name : this.regPart === n;
      },
      regColLit(name){
        const a = this.regCard;
        if (!a) return false;
        if (this.regHot) return a.part[this.regHot] === name;
        if (this.regCol) return this.regCol === name;
        const tip = this.tableTip;
        return !!tip && tip.t.key === a.t.key && (tip.c ? tip.c.name === name : a.part[this.regPart] === name);
      },
      // A tap on a number or a legend line pins its part and opens the list's
      // definition panel: the column's for a column part, the registry's for
      // the rest, since that panel names the target, the gate and the
      // surface. A second tap lets both go.
      regPick(n, el){
        const a = this.regCard;
        if (!a) return;
        const c = a.part[n] ? a.t.cols.find(x => x.name === a.part[n]) : null;
        if (this.regPart === n && this.tableTipIs(a.t, c)) { this.regPart = 0; return this.closeTableTip(); }
        this.regPart = n;
        clearTimeout(this._tableTipTimer);
        this.showTableTip(a.t, c, el, true);
      },
      // To the registry's row in the list, clearing the query, the primitive
      // and a foreign scope first when they hide it; kits/land.js marks it.
      async regShowInList(){
        if (!window.Land) await window.gh?.load?.('kits/land.js').catch(() => {});
        const find = () => [...document.querySelectorAll('[data-map-tables] [data-table="' + DOCS_MANIFEST + '"]')].find(el => el.offsetParent);
        const land = el => window.Land ? window.Land.mark(el) : el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (!find()) {
          this.dataQ = ''; this.primPick = ''; this.regGap = '';
          if (this.mapTab === 'data' && this.dataScope && this.dataScope !== this.hub()) this.dataScope = '';
          await this.$nextTick();
        }
        const el = find();
        if (el) land(el);
      },
      // The ownership tab's rows, docs/registries.md's own example: the tools
      // row for pages/toss-render.html, which inherits title from the pages
      // row it joins, and the two ways of storing it the model refuses.
      get regOwner(){
        const f = this.regFig, p = this.propsReg;
        if (!f || !p) return null;
        try {
          const reg = id => p.registries.find(r => r.id === id);
          const heirReg = reg('tools'), ownerReg = reg(heirReg.inherits);
          const heirRow = f.tools.find(r => r[heirReg.key] === 'pages/toss-render.html') || f.tools[0];
          const prefix = ownerReg.identity.startsWith('path:') ? ownerReg.identity.slice(5) : '';
          const target = heirRow[heirReg.key];
          const ownerRow = f.pages.find(r => prefix + r[ownerReg.key] === target);
          const prop = 'title';
          return { target, prop, inherits: heirReg.inherits,
                   owner: { path: ownerReg.path, cols: [{ name: ownerReg.key, val: ownerRow[ownerReg.key], key: true }, { name: prop, val: ownerRow[prop], own: true }] },
                   heir: { path: heirReg.path, cols: [{ name: heirReg.key, val: target, key: true },
                             ...Object.keys(heirRow).filter(k => k !== heirReg.key).map(k => ({ name: k, val: heirRow[k] })),
                             { name: prop, val: ownerRow[prop], joined: true }] },
                   rejects: [{ name: prop, why: 'copied' }, { name: heirReg.id.replace(/s$/, '') + '_' + prop, why: 'renamed' }] };
        } catch { return null; }
      },

      // Property definitions grouped under the registry they govern, so the page reads
      // the way the model does: a registry, then what it asserts. The counts
      // beside each grade are the enforcement story, which is the thing worth
      // seeing at a glance and the thing that was wrong twice this month.
      get registryRows(){
        const r = this.propsReg;
        if (!r) return [];
        const byReg = new Map();
        for (const d of r.properties) {
          if (!byReg.has(d.registry)) byReg.set(d.registry, []);
          byReg.get(d.registry).push(d);
        }
        return r.registries.map(reg => {
          const decls = byReg.get(reg.id) || [];
          const kinds = this.propsReg?.kinds;
          return {
            ...reg,
            decls: decls.map(d => ({ ...d, textKind: kinds?.get(d.property)?.kind || '' })),
            nClosed: decls.filter(d => Array.isArray(d.values)).length,
            nValue: decls.filter(d => d.required === 'value').length,
            nCounted: decls.filter(d => d.required === 'counted').length,
            nComputed: decls.filter(d => d.mode === 'computed').length,
          };
        });
      },
      // The tab's own columns, defined from the registry pair rather than from
      // a paragraph. Two legends, because the cards show two grains: a registry
      // row (what registries.csv records about a registry) and a property chip
      // (what properties.csv records about one of its columns).
      //
      // This getter is the argument of the 2026-08-19 pass in one place.
      // registries.md carried a fifteen-row Vocabulary table, and eight of its
      // rows glossed a column whose gloss was already committed in
      // properties.csv; the prose copy is the one that goes stale, and it did.
      // A definition that is data should be rendered, not restated. What could
      // not be derived, the model and the reasons, stayed in the document.
      legendFor(registryId){
        const r = this.propsReg;
        if (!r) return [];
        const vocab = r.vocab || [];
        return r.properties.filter(p => p.registry === registryId).map(p => ({
          ...p,
          // A domain's values carry their own glosses where one is worth
          // writing; where none is, the bare value is the whole definition and
          // rendering it alone is honest rather than thin.
          domain: (p.values || []).map(v => {
            const row = vocab.find(x => x.registry === registryId && x.property === p.property && x.value === v);
            return { value: v, label: row?.label || v, gloss: row?.gloss || '' };
          }),
        }));
      },
      get registryLegend(){ return this.legendFor('registries'); },
      get propertyLegend(){ return this.legendFor('properties'); },

      // One reading of the gate column, so the badge and the ledger figure
      // cannot disagree about what its none token means.
      hasGate(r){ return !!r.gate && r.gate !== 'none'; },
      get registryTotals(){
        const rows = this.registryRows;
        return {
          registries: rows.length,
          // Two independent facts, and they used to be one `kind` column whose
          // three values answered two questions: `crosswalk` had to be unioned
          // back into `catalog` here to count correctly, and then counted again
          // on its own. Split 2026-08-18 into `membership`, which says whether
          // the row set can be recomputed, and `inherits`, which names the
          // registry whose descriptions this one borrows.
          computed: rows.filter(r => r.membership === 'computed').length,
          curated: rows.filter(r => r.membership === 'curated').length,
          inheriting: rows.filter(r => r.inherits).length,
          decls: rows.reduce((n, r) => n + r.decls.length, 0),
          closed: rows.reduce((n, r) => n + r.nClosed, 0),
          // `none` is the token for "nothing holds this"; a blank cell in CSV
          // could only mean not asserted, so the two readings need two spellings.
          gated: rows.filter(r => this.hasGate(r)).length,
          // `span` is the typed sibling of `scope`, added 2026-08-20. The
          // distinction lived inside twenty-two prose sentences, so nothing
          // could group or count it, and the question "what does the hub know
          // about the rest of the estate" had no answer a surface could show.
          estate: rows.filter(r => r.span === 'estate').length,
          // Registries nothing in the app reads.
          unrendered: rows.filter(r => !(r.renders_in || []).length).length,
        };
      },

    };
  });
}
if (window.Alpine?.data) registerMapRegistries();
else document.addEventListener('alpine:init', registerMapRegistries);
(window.__mapParts = window.__mapParts || {}).registries = true;
