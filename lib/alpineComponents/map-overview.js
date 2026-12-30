// map-overview.js: the Map's Structure, Contents and Diagrams tabs (map.js, MAP_PARTS), in a file of their own.
// The app and the Map described by their own registries: the app as an org chart
// (docs/app-routes.csv, drawn by kits/diagram.js), every Map address with its
// sentence (docs/map-tabs.csv), and every diagram the app draws
// (docs/figures.csv) with a picture of each.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapOverview() {
  Alpine.data('mapOverview', function () {
    const {
      useRef, tally, mapStickGroup, treeOpener, mapToolbar, FAB_SIGNALS, TAB_LEDES, figureFrame,
    } = window.MapUi;

    // The Structure chart's views: the app's own route registry.
    const STRUCTURE_ROUTES = 'docs/app-routes.csv';
    // The Diagrams tab: every diagram and chart the app draws, one row each.
    const FIGURES_MANIFEST = 'docs/figures.csv';
    // A picture of each registered diagram and diagram-shots.json, which says
    // for each id its picture or why it has none (node/build/diagram-shots.mjs).
    const DIAGRAM_SHOTS = 'thumbs/mehrlander/web-tools/diagrams/';
    // A layout's glyph on a tile and a card, by docs/figures.csv's layout.
    const DIAGRAM_ICON = { tree: 'ph-tree-structure', flow: 'ph-flow-arrow', swimlane: 'ph-rows', 'banded grid': 'ph-rows',
      scatter: 'ph-chart-scatter', bars: 'ph-chart-bar', line: 'ph-chart-line', timeline: 'ph-chart-line', matrix: 'ph-grid-nine',
      radial: 'ph-circles-three', force: 'ph-graph', venn: 'ph-intersect', treemap: 'ph-squares-four', 'nested treemap': 'ph-squares-four',
      'overlay-edges': 'ph-bezier-curve', other: 'ph-shapes' };
    // The Structure detail: where the node sits, what its row says, then each
    // section the join found (structureDetail). An item with a key selects
    // that node; one with an address opens it; a peek opens its file.
    const STRUCTURE_DETAIL = `
            <template x-if="structureDetail">
              <div class="flex flex-col gap-3 min-w-0">
                <div x-show="structureDetail.crumbs.length" class="flex flex-wrap items-center gap-1 text-sm text-base-content/60">
                  <template x-for="(c, i) in structureDetail.crumbs" :key="c.key">
                    <span class="flex items-center gap-1"><i class="ph ph-caret-right text-xs" :class="i ? '' : 'hidden'"></i><button type="button" class="cursor-pointer hover:text-primary" @click="figPick('structure', c.key)" x-text="c.title"></button></span>
                  </template>
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                  <code x-show="structureDetail.sub" class="font-mono text-sm text-base-content/60 break-all" x-text="structureDetail.sub"></code>
                  <span x-show="structureDetail.kind" class="badge badge-sm badge-ghost" x-text="structureDetail.kind"></span>
                  <button x-show="structureDetail.addr" type="button" class="btn btn-primary btn-sm ml-auto cursor-pointer" @click="goAddr(structureDetail.addr)" data-at="structure-open"><i class="ph ph-arrow-square-out text-base"></i>Open</button>
                </div>
                <template x-for="s in structureDetail.sections" :key="s.name">
                  <div class="flex flex-col gap-1" :data-structure-section="s.name">
                    <div class="flex items-center gap-1.5 text-sm font-semibold text-base-content/70"><i class="ph" :class="s.icon"></i><span x-text="s.name"></span>
                      <span class="font-normal tabular-nums text-base-content/50" x-text="s.items.filter(i => !i.head).length"></span></div>
                    <div :class="s.chips ? 'flex flex-wrap gap-1.5' : 'flex flex-col'">
                      <template x-for="(it, i) in s.items" :key="i">
                        <div :class="s.chips ? '' : 'flex items-start gap-2 py-1 border-b border-base-200 last:border-b-0'">
                          <span x-show="it.head" class="pt-1 font-mono text-sm text-base-content/60 break-all" x-text="it.head"></span>
                          <template x-if="s.chips">
                            <button type="button" class="badge badge-ghost gap-1" :class="it.addr || it.key ? 'cursor-pointer hover:text-primary' : 'cursor-default'"
                                    @click="it.key ? figPick('structure', it.key) : goAddr(it.addr)"><i x-show="it.icon" class="ph" :class="it.icon"></i><span x-text="it.title"></span></button>
                          </template>
                          <template x-if="!s.chips && !it.head">
                            <div class="flex items-start gap-2 min-w-0 flex-1">
                              <i x-show="it.icon" class="ph mt-1 text-base-content/50" :class="it.icon"></i>
                              <div class="min-w-0 flex-1">
                                <button type="button" class="text-base font-medium text-left break-words" :class="it.addr || it.key ? 'cursor-pointer hover:text-primary' : 'cursor-default'"
                                        @click="it.key ? figPick('structure', it.key) : goAddr(it.addr)" x-text="it.title"></button>
                                <p x-show="it.sub" class="text-sm text-base-content/60 break-words" x-text="it.sub"></p>
                              </div>
                              <span x-show="it.meta" class="text-sm text-base-content/50 tabular-nums whitespace-nowrap" x-text="it.meta"></span>
                              <a x-show="it.peek" x-blob="it.peek ? peek(it.peek) : ''" class="mt-0.5 text-base-content/40 hover:text-primary cursor-pointer" aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ph-github-logo"></i></a>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
                <!-- The registry's own sentence, after what the join found, so
                     a long one does not push the code and units out of reach;
                     its code spans drawn as code (structureWhat). -->
                <div x-show="structureDetail.what" class="flex flex-col gap-1" data-structure-section="About">
                  <div class="flex items-center gap-1.5 text-sm font-semibold text-base-content/70"><i class="ph ph-info"></i><span>About</span></div>
                  <p class="text-base break-words" x-html="structureWhat(structureDetail.what)"></p>
                </div>
              </div>
            </template>`;

    return {
      // A tab's list is drawn from its first opening, not while another is read.
      overSeen: {},
      tabReads(tab) {
        this.overSeen[tab] = true;
        if (tab === 'overview') return this.loadMapKit();
        if (tab === 'structure') return Promise.all([this.loadStructure(), this.loadWorkDeclarations(), this.loadPatterns(), this.loadComponentsReg(), this.loadFiguresReg(), this.loadPropsReg()]);
        return Promise.all([this.loadMapKit(), this.loadDiagramShots(), this.openDiagramAt()]);
      },
      addressed({ diagram }) { if (this.mapTab === 'diagrams' && this.figuresReg) return this.openDiagramAt(diagram || ''); },
      destroy() {
        this._diagramNear?.disconnect();
        for (const url of Object.values(this.diagramBlobs)) if (url) URL.revokeObjectURL(url);
      },

      tabSources({ add, config }) {
        switch (this.mapTab) {
          case 'overview':
            add(TAB_LEDES); add('lib/alpineComponents/map.js', 'Tab groups', 'TABS and SUBVIEWS: which tab holds each address, in strip order'); break;
          case 'diagrams':
            add(FIGURES_MANIFEST); add('lib/kits/diagram.js', 'Kit', 'The shared SVG kit new diagrams are drawn with'); break;
          case 'structure':
            add(STRUCTURE_ROUTES, 'Views'); add(FAB_SIGNALS, 'FAB ring');
            add('lib/alpineComponents/fab.js', 'FAB parts', 'FAB_SIDEBAR_TABS, FLOOR_VIEWS and FLOOR_TOOLS, read through window.FabParts');
            add('lib/kits/diagram.js', 'Kit', 'The shared SVG kit the chart is drawn with'); config(); break;
        }
      },

      template: `
          <!-- ── Structure ─────────────────────────────────────────────────
               The app as an org chart (inquiry app-structure-089kht): its
               views by group (shell, repo, estate) and by nav stop, each
               view's tabs, the FAB's parts, and the projects and research
               accounts a project view narrows to. Drawn by kits/diagram.js
               from docs/app-routes.csv, docs/fab-signals.csv, fab.js's
               window.FabParts and the shell's DOCKS. In figureFrame: where
               the pane is wide, the chart with the selected box's detail
               beside it; where it is narrow, the same tree as a list, and a
               tap opens the detail with a Back control. -->
          <section x-show="mapTab==='structure'" data-map-structure x-effect="structureDraw()">
            <div x-show="structureLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="structureErr" class="text-base text-error font-mono" x-text="structureErr"></div>
            <template x-if="structureTree">
              ${figureFrame({ id: 'structure', rows: 'structureRows', title: "structureDetail?.title || ''", detail: STRUCTURE_DETAIL,
                figures: '<div data-structure="wide" data-diagram="map-structure-org" x-html="structureFig?.wide" x-effect="structureOpen()"></div>' })}
            </template>
          </section>
          <!-- ── Overview ──────────────────────────────────────────────────
               The front door: every address the strip leads to, under its
               tab, with the one sentence docs/map-tabs.csv holds for what its
               rows are. A tab's own screen leads with its controls, so this is
               where a reader arriving cold meets the sets before the rows. The
               finder also reads the files each address names, so it answers
               "which tab shows this file" as well as "where is Tests". -->
          <section x-show="mapTab==='overview'" data-map-overview
                   @mouseover="overviewLink($el, $event.target)" @mouseleave="overviewLink($el)">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="overviewQ" data-find-noun="tab" :data-find-count="overviewHits" placeholder="Tabs by name, or a file they read" class="grow min-w-0"></label>
              ${tally('address', 'overviewHits', '', true)}`)}
            <div data-at="diagram-map-contents-tree">${treeOpener('map-contents-tree', 'overviewTreeHtml')}</div>
            <div class="@3xl:columns-2 @3xl:gap-12" data-pattern="list" data-part="list">
              <template x-for="g in overSeen.overview ? overviewGroups : []" :key="g.k">
                <div class="break-inside-avoid mb-8 min-w-0">
                  <h3 class="flex items-center gap-2 font-semibold pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                    <span x-show="mapMark(g.m || g.k)" class="inline-block size-[1.125rem] shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                          :style="markStyle(mapMark(g.m || g.k))" aria-hidden="true"></span>
                    <i x-show="!mapMark(g.m || g.k)" class="ph text-lg" :class="g.i" aria-hidden="true"></i><span x-text="g.n"></span></h3>
                  <ul class="pl-7">
                    <template x-for="r in g.rows" :key="r.k">
                      <li data-part="item" :data-map-row="r.k" class="rounded-lg data-lit:bg-base-200" :class="r.within && 'pl-5'">
                        <template x-if="r.here"><div aria-current="page" :data-at="'map-' + r.k"
                             class="grid grid-cols-[1.25rem_minmax(0,1fr)] @xl:grid-cols-[1.25rem_8rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 items-baseline px-2 -mx-2 py-2 text-primary">
                          <i class="ph-fill ph-map-pin text-lg" aria-hidden="true"></i>
                          <span class="font-medium" data-part="title" x-text="r.n"></span>
                          <span class="col-start-2 @xl:col-start-3 @xl:row-start-1 text-base-content/60" data-part="summary" x-text="r.gloss"></span>
                        </div></template>
                        <template x-if="!r.here"><button type="button" @click="setTab(r.k)" :data-at="'map-' + r.k"
                                class="w-full text-left grid grid-cols-[1.25rem_minmax(0,1fr)] @xl:grid-cols-[1.25rem_8rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 items-baseline px-2 -mx-2 py-2 rounded-lg hover:bg-base-200 focus-visible:bg-base-200 group/row">
                          <span x-show="r.m && mapMark(r.m)" class="inline-block size-[1.125rem] shrink-0 translate-y-[0.2em] bg-current text-base-content/50 group-hover/row:text-primary [mask:var(--mark)_center/contain_no-repeat]"
                                :style="markStyle(r.m && mapMark(r.m))" aria-hidden="true"></span>
                          <i x-show="!(r.m && mapMark(r.m))" class="ph text-lg text-base-content/50 group-hover/row:text-primary" :class="r.i" aria-hidden="true"></i>
                          <span class="font-medium group-hover/row:text-primary" data-part="title" x-text="r.n"></span>
                          <span class="col-start-2 @xl:col-start-3 @xl:row-start-1 text-base-content/60" data-part="summary" x-text="r.gloss"></span>
                          <template x-if="r.files.length">
                            <span class="col-start-2 @xl:col-start-3 flex flex-wrap gap-x-3 font-mono text-sm text-base-content/60 break-all">
                              <template x-for="f in r.files" :key="f"><span x-text="f"></span></template>
                            </span>
                          </template>
                        </button></template>
                      </li>
                    </template>
                  </ul>
                </div>
              </template>
            </div>
          </section>
          <!-- ── Diagrams ───────────────────────────────────────────────────
               Every diagram and chart the app draws (docs/figures.csv) as a
               gallery: a tile per diagram with its picture, two across on a
               phone, grouped by the view that draws it (diagramGroups). The
               pictures are web-tools-private's (DIAGRAM_SHOTS), read with the
               reader's token; a diagram with none shows its layout's glyph. A
               tile opens the diagram's card in a Swipe Deck takeover
               (openDiagramDeck): the picture large, or why there is none, the
               gloss, what it reads, and one control that opens the live
               diagram. &diagram= holds the card. -->
          <section x-show="mapTab==='diagrams'" data-at="map-diagrams">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="diagramQ" data-find-noun="diagram" :data-find-count="diagramHits" placeholder="Diagrams by name, gloss or place" class="grow min-w-0"></label>
              ${tally('diagram', 'diagramDrawn', "figuresReg?.rows.filter(f => f.drawn !== 'no').length", true)}
              <button x-show="diagramHits > diagramDrawn" type="button" data-diagrams-unused @click="diagramsShow(diagramGroups.flatMap(g => g.idle))"
                      class="inline-flex items-center gap-1 text-sm tabular-nums cursor-pointer hover:text-primary" data-title-tip="registered, but no view draws these">
                <i class="ph ph-eye-slash text-warning" aria-hidden="true"></i><span x-text="(diagramHits - diagramDrawn) + ' unused'"></span></button>`)}
            <div x-show="figuresLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="figuresErr" class="text-base text-error font-mono" x-text="figuresErr"></div>
            <div data-at="diagram-map-diagrams-tree" x-init="figMeasure('diagrams', $el)">${treeOpener('map-diagrams-tree', 'diagramsTreeHtml', 'diagramsTreeTap')}</div>
            <p x-show="diagramShotsErr" class="text-sm text-error" x-text="diagramShotsErr"></p>
            <template x-if="overSeen.diagrams && figuresReg">
              <div class="flex flex-col gap-6" data-pattern="card-grid" data-map-figures>
                <template x-for="g in diagramGroups" :key="g.key">
                  <section class="min-w-0" :data-diagram-group="g.key">
                    <h3 class="flex items-baseline gap-2 pb-2">
                      <span class="text-base font-semibold" x-text="g.label"></span>
                      <span class="text-sm text-base-content/50 tabular-nums" x-text="g.rows.length"></span>
                    </h3>
                    <div x-show="g.drawn.length" class="grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5 gap-3" data-part="list">
                      <template x-for="f in g.drawn" :key="f.id">
                        <button type="button" data-part="item" :data-figure="f.id" x-init="diagramWhenNear($el)" @click="openDiagramDeck(f.id)"
                                class="card bg-base-100 border border-base-300 shadow-sm overflow-hidden text-left min-w-0 cursor-pointer transition-colors hover:border-primary/60 data-lit:outline-2 data-lit:outline-offset-2 data-lit:outline-[var(--color-primary)]">
                          <div class="relative w-full aspect-[4/3] overflow-hidden bg-base-200/40 border-b border-base-300">
                            <img x-show="diagramBlobs[f.id]" :src="diagramBlobs[f.id] || ''" alt="" class="block w-full h-full" :class="diagramFit(f)">
                            <div x-show="!diagramBlobs[f.id]" class="w-full h-full grid place-items-center text-base-content/25" data-diagram-none>
                              <span x-show="diagramWaits(f)" class="loading loading-dots loading-md"></span>
                              <span x-show="!diagramWaits(f)" class="grid justify-items-center gap-1 px-3 text-center text-sm text-base-content/60">
                                <i class="ph text-5xl text-base-content/25" :class="diagramIcon(f)" aria-hidden="true"></i>
                                <span class="line-clamp-2" x-text="diagramWhy(f)"></span></span>
                            </div>
                          </div>
                          <div class="flex items-center gap-1.5 px-2.5 py-1.5 min-w-0">
                            <i class="ph shrink-0 text-base-content/50" :class="diagramIcon(f)" :data-title-tip="f.layout" aria-hidden="true"></i>
                            <span class="truncate text-base" data-part="title" x-text="diagramName(f)"></span>
                            <span x-show="diagramShotOn(f)" class="ml-auto shrink-0 text-sm tabular-nums text-base-content/50 @max-2xl:hidden" data-title-tip="the day the picture was taken" x-text="diagramShotOn(f)"></span>
                          </div>
                        </button>
                      </template>
                    </div>
                    <div x-show="g.idle.length" class="flex flex-wrap items-center gap-1.5" :class="g.drawn.length && 'mt-3'" data-part="idle">
                      <span class="inline-flex items-center gap-1 text-sm tabular-nums" data-title-tip="no view draws these">
                        <i class="ph ph-eye-slash text-warning" aria-hidden="true"></i><span x-text="g.idle.length"></span></span>
                      <template x-for="f in g.idle" :key="f.id">
                        <button type="button" data-part="item" :data-figure="f.id" @click="openDiagramDeck(f.id)"
                                class="inline-flex items-center gap-1.5 rounded-full border border-dashed border-base-content/30 bg-base-100 px-2.5 py-1 text-base cursor-pointer transition-colors hover:border-primary/60 max-w-full data-lit:outline-2 data-lit:outline-offset-2 data-lit:outline-[var(--color-primary)]">
                          <i class="ph shrink-0 text-base-content/50" :class="diagramIcon(f)" aria-hidden="true"></i><span class="truncate" x-text="diagramName(f)"></span>
                        </button>
                      </template>
                    </div>
                  </section>
                </template>
              </div>
            </template>
          </section>
      `,

      // The Contents rows: every address under the tab that holds it, in strip
      // order, the list itself pinned as where the reader stands.
      // Without a query each row carries its name, icon and sentence. A query
      // keeps a row whose name, tab or sentence contains it, or one of whose
      // files does, and then lists those files.
      overviewQ: '',
      get overviewGroups(){
        const q = this.overviewQ.trim(), hit = window.hasWords(q);
        return this.TABS.map(t => ({
          k: t.k, n: t.n, i: t.i, m: t.m,
          // Contents lists itself too, pinned as where the reader stands.
          rows: (this.SUBVIEWS[t.k] || []).flatMap(v => [v, ...this.WITHIN.filter(w => w.host === v.k)]).map(v => {
            const row = this.tabLedes?.[v.k] || {};
            const here = v.k === 'overview';
            const files = q && !here ? this.overviewFiles(row).filter(f => hit(f)) : [];
            if (q && !files.length && !hit(t.n, v.n, row.gloss)) return null;
            return { k: v.k, n: v.n, i: v.i, m: v.m, gloss: row.gloss || '', files, here, within: !!v.host };
          }).filter(Boolean),
        })).filter(g => g.rows.length);
      },
      get overviewHits(){ return this.overviewGroups.reduce((n, g) => n + g.rows.length, 0); },
      mapTree(docs){
        // Each tile wears the mark the strip draws for its tab. The Map's Code
        // tab is the one that opens another view (setTab).
        const leaf = v => ({ key: v.k, title: v.n, icon: v.i, mask: (v.m && this.mapMark(v.m)) || '', tip: this.tabLedes?.[v.k]?.gloss || '',
          within: !!v.host, leaves: v.k === 'code' });
        const groups = this.TABS.map(t => ({ key: t.k, title: t.n, icon: t.i, mask: this.mapMark(t.m || t.k),
          children: (this.SUBVIEWS[t.k] || []).flatMap(v => [v, ...this.WITHIN.filter(w => w.host === v.k)]).map(leaf) }));
        if (docs) groups.push({ key: 'docs', title: 'Context', icon: 'ph-files', children: this.DOCS.map(leaf) });
        return { title: 'Map', icon: 'ph-map-trifold', children: groups };
      },
      get overviewTreeHtml(){
        if (!this.mapKit) return '';
        const tree = this.mapTree(false);
        // A search fades every tile the list below has left out.
        if (this.overviewQ.trim()) {
          const hit = new Set(this.overviewGroups.flatMap(g => g.rows.map(r => r.k)));
          for (const g of tree.children) { for (const l of g.children) l.dim = !hit.has(l.key); g.dim = g.children.every(l => l.dim); }
        }
        return window.Diagram.tiles(tree, { sel: 'overview', label: 'The Map as a tree: each tab and the addresses under it' });
      },
      // A tab is in the chart and in the list; pointing at either marks both.
      overviewLink(box, at){
        const el = at?.closest?.('[data-node], [data-map-row]'), key = el && (el.getAttribute('data-node') || el.getAttribute('data-map-row'));
        box.querySelectorAll('[data-node], [data-map-row]').forEach(n =>
          n.toggleAttribute('data-lit', !!key && (n.getAttribute('data-node') || n.getAttribute('data-map-row')) === key));
      },
      // How a tab meets a diagram, from the two registries.
      DIAGRAM_STATES: [
        { k: 'opens', n: 'first', tone: 'primary' },
        { k: 'holds', n: 'further in', tone: 'accent' },
        { k: 'none', n: 'none', tone: 'ghost' },
        { k: 'view', n: 'other view', tone: 'plain' },
      ],
      // The diagrams a tab draws: the gallery's cards at its address, and its
      // opener where that is registered at another.
      diagramsAt(tab){
        // A view the Map's tree does not draw (diagramsTree): all of its diagrams.
        if (tab.startsWith('view:')) return (this.figuresReg?.rows || []).filter(f => f.drawn !== 'no' && 'view:' + this.diagramPlace(f).key === tab);
        // The Map's Code tab opens a view of its own (setTab).
        const at = tab === 'code' ? '?view=code' : '?view=map&tab=' + tab, opener = this.tabLedes?.[tab]?.opener;
        return (this.figuresReg?.rows || []).filter(f => f.drawn !== 'no' && (f.id === opener || f.view === at || f.view.startsWith(at + '&')));
      },
      // The diagram a tab starts with: its opener, or the chart a wide pane
      // draws where a phone lists (Structure's figureFrame, from 48rem).
      diagramFirst(tab){
        return this.tabLedes?.[tab]?.opener || (tab === 'structure' && this.figW.diagrams >= 768 ? 'map-structure-org' : '');
      },
      diagramState(tab){
        if (this.diagramFirst(tab)) return 'opens';
        return this.diagramsAt(tab).length ? 'holds' : 'none';
      },
      get diagramsTree(){
        const tree = this.mapTree(true), tone = Object.fromEntries(this.DIAGRAM_STATES.map(s => [s.k, s.tone]));
        const counts = { opens: 0, holds: 0, none: 0, view: 0 };
        for (const g of tree.children) {
          g.key = 'group:' + g.key;
          for (const l of g.children) { const st = this.diagramState(l.key); counts[st]++; l.tone = tone[st]; l.count = this.diagramsAt(l.key).length || ''; }
        }
        // The views outside the Map, so the tiles' numbers add to the gallery's count.
        const views = new Map(), drawn = new Set(tree.children.flatMap(g => g.children).flatMap(l => this.diagramsAt(l.key)));
        for (const f of this.figuresReg.rows) if (f.drawn !== 'no' && !drawn.has(f)) {
          const p = this.diagramPlace(f), key = 'view:' + p.key;
          if (!views.has(key)) views.set(key, { key, title: p.label, tone: tone.view, icon: { page: 'ph-file-html', file: 'ph-file-text' }[p.key] || window.__app?.viewIconOf?.(p.key) || 'ph-app-window', count: this.diagramsAt(key).length });
        }
        counts.view = views.size;
        if (views.size) tree.title = 'Map and other views';
        if (views.size) tree.children.push({ title: 'Other views', icon: 'ph-app-window', children: [...views.values()] });
        return { tree, counts };
      },
      // Each tile carries the number of diagrams its tab draws. On a phone the
      // named tiles wrap, as Contents' do.
      get diagramsTreeHtml(){
        if (!this.mapKit || !this.tabLedes || !this.figuresReg) return '';
        const { tree, counts } = this.diagramsTree;
        return this.treeLegend(this.DIAGRAM_STATES, counts, 'Diagram on the tab:', 'Diagram:')
          + window.Diagram.tiles(tree, { sel: 'diagrams', words: true, label: 'The Map, the Context sections and the other views with a diagram as a tree, each tab toned by whether it opens with one' });
      },
      diagramsTreeTap(e){
        const el = e.target.closest?.('[data-node]'), k = el?.getAttribute('data-node');
        if (!k) return;
        // A head sits a row from its tiles, so under a finger it opens the tip
        // they open, and a slip leaves nothing.
        if (k.startsWith('group:')) {
          const run = () => this.setTab(k.slice(6)), g = this.diagramsTree.tree.children.find(x => x.key === k);
          if (!window.matchMedia?.('(hover: none)').matches) return run();
          return this.showNodeTip(el, { key: k, title: g?.title || '', icon: g?.icon || '', lines: [g?.tip].filter(Boolean), go: 'Open ' + (g?.title || ''), run });
        }
        const leaf = this.diagramsTree.tree.children.flatMap(g => g.children).find(l => l.key === k);
        const figs = this.figuresReg?.rows || [], name = f => f.name || f.id, at = this.diagramsAt(k);
        if (k.startsWith('view:')) return this.showNodeTip(el, { key: k, title: leaf?.title || '', icon: leaf?.icon || '', lines: [at.map(name).join(', ')],
          go: at.length === 1 ? 'Its card' : 'Its ' + at.length + ' cards', run: () => this.diagramsShow(at) });
        const st = this.diagramState(k), first = this.diagramFirst(k), own = figs.find(f => f.id === first);
        const held = at.map(name);
        const line = st === 'opens' ? 'Opens with the diagram ' + (own ? name(own) : first)
          : st === 'holds' ? 'Holds ' + (held.length > 1 ? 'the diagrams ' : 'the diagram ') + held.join(', ') + ', further in' : 'No diagram';
        this.showNodeTip(el, { key: 'tab:' + k, title: leaf?.title || k, icon: leaf?.icon || '', lines: [line, leaf?.tip].filter(Boolean),
          go: 'Open ' + (leaf?.title || k), run: () => this.setTab(k),
          more: at.length ? 'Its ' + (at.length === 1 ? 'card' : at.length + ' cards') : '', runMore: () => this.diagramsShow(at) });
      },
      // Ring a tab's cards in the gallery and bring the first into view.
      diagramsShow(figs){
        const ids = new Set(figs.map(f => f.id));
        let first = null;
        this.$root.querySelectorAll('[data-map-figures] [data-figure]').forEach(n => {
          const on = ids.has(n.getAttribute('data-figure'));
          n.toggleAttribute('data-lit', on);
          if (on) first ||= n;
        });
        first?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      },
      // ── Openers drawn from a tab's own rows (kits/diagram.js) ──────────────
      // Each is a tab's `opener` in docs/map-tabs.csv and reads what the
      // tab's list reads, so the picture and the list cannot differ. A tap
      // lands on the tapped thing's row or card below, or opens it. Phone
      // behaviour: the tiles wrap (tiles), the chain breaks into rows (chain).
      // The legend of a toned tree: a lead, then a sample tile per state with its count.
      treeLegend(states, counts, lead, short = lead){
        const D = window.Diagram;
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend"><span class="text-base-content/60"><span class="max-sm:hidden">${window.esc(lead)}</span><span class="sm:hidden">${window.esc(short)}</span></span>` + states.map(s =>
          `<span class="${s.k === 'view' ? 'max-sm:hidden ' : ''}inline-flex items-center gap-1.5">${D.tile({ title: '', tone: s.tone }, {}, '!size-4 !px-0 shrink-0')}<span>${window.esc(s.n)}</span><span class="tabular-nums text-base-content/60" data-state="${window.esc(s.k)}">${counts[s.k] || 0}</span></span>`).join('') + '</div>';
      },
      // The files an address names: the paths its sentence links, then any
      // path its narrative cites. Read from the row, never listed by hand.
      overviewFiles(row){
        const refs = window.Csv.list(row.refs || '').map(p => p.slice(p.indexOf('=') + 1));
        const cited = (row.narrative || '').match(/\.web-tools\.json|(?:[\w.-]+\/)+[\w.*-]*\w|\b[\w-]+\.(?:csv|jsonl?|md|mjs|js|py|ya?ml|sh)\b/g) || [];
        const all = [...new Set([...refs, ...cited])];
        // A bare name the narrative repeats after giving its path is the same file.
        return all.filter(p => p.includes('/') || !all.some(o => o.endsWith('/' + p)));
      },
      structureReg: null,
      structureLoading: false,
      structureErr: '',
      figuresReg: null,
      figuresLoading: false,
      figuresErr: '',
      loadStructure(){
        return this.readOnce('structureReg', 'structure', 'Structure', async () => {
          if (!window.Diagram) await window.gh.load('kits/diagram.js');
          const [routes, signals] = await this.hubRows(STRUCTURE_ROUTES, FAB_SIGNALS);
          // The FAB registers its parts when it loads, which can trail the
          // Map; wait a moment for it, then draw without it.
          for (let i = 0; i < 20 && !window.FabParts; i++) await new Promise(r => setTimeout(r, 150));
          return { routes, signals };
        });
      },
      // The tree and the picked node's detail. The section's x-effect makes them
      // again when anything they read changes, so all that is on the page shares
      // one of each. Frozen, so Alpine reads them as they are.
      structureTree: null, structureDetail: null,
      structureDraw(){
        const tree = this.structureEvery(), detail = this.structureSays(tree);
        this.structureTree = tree && Object.freeze(tree);
        this.structureDetail = detail && Object.freeze(detail);
      },
      // The chart's tree. Views come from docs/app-routes.csv: a column per
      // group, and within the estate a box per nav stop that gathers several
      // views. The Map's tabs are its strip's top-level tabs (TABS), not
      // its flat address list. Projects nest under the Project view, which
      // is the repo views narrowed to a folder: each declaring repository,
      // its projects, and the research accounts each holds, attached by
      // longest path as the Projects tab attaches them. Every node has a key
      // (a route's own key, or kind:name), which the chart, the phone's list
      // and the address (&node=) all select by; each carries what its detail
      // reads (route, group, stop, fab, work).
      structureEvery(){
        const reg = this.structureReg;
        if (!reg) return null;
        const { list } = window.Csv;
        const TONE = { shell: 'neutral', repo: 'primary', estate: 'secondary' };
        // An address shows where the title does not give it: ?view=branches is
        // the Branches box again.
        const view = r => {
          const at = r.address.split(' | ')[0].replace(/\[.*$/, '').replace(/<[^>]+>/g, '…');
          return { key: r.key, route: r, title: r.label, sub: at === '?view=' + r.label.toLowerCase().replace(/ /g, '-') ? '' : at, tone: TONE[r.group],
            lines: r.key === 'map' ? [this.TABS.map(t => t.n).join(' · ')] : list(r.tabs).length ? [list(r.tabs).map(t => this.tabLabel(r.key, t)).join(' · ')] : [] };
        };
        const rows = reg.routes.filter(r => r.key !== 'shell');
        const shellRow = reg.routes.find(r => r.key === 'shell');
        const group = g => rows.filter(r => r.group === g);
        // The stops run as the app's header does. One that gathers several
        // views is a box of its own.
        const NAV = (window.__app?.estateNav || []).map(n => n.label);
        const byStop = g => {
          const out = [], n = r => { const i = NAV.indexOf(r.stop); return i < 0 ? NAV.length : i; };
          for (const r of group(g).sort((a, b) => n(a) - n(b))) {
            if (group(g).filter(x => x.stop === r.stop).length < 2) { out.push(view(r)); continue; }
            let box = out.find(b => b.stop === r.stop);
            if (!box) out.push(box = { key: 'stop:' + r.stop, stop: r.stop, title: r.stop, tone: TONE[g], children: [] });
            box.children.push(view(r));
          }
          return out;
        };
        // Projects and research, from the declarations the Projects tab reads.
        const accounts = this.researchAccounts;
        const sources = (this.shownWorkSources || []).map(s => {
          const projects = this.workProjects(s);
          const own = accounts.filter(a => a.repo === s.repo), loose = own.filter(a => !a.project);
          return { s, projects, loose, all: own.length };
        }).filter(x => x.projects.length || x.loose.length);
        const workspaces = sources.length ? sources.map(({ s, projects, loose, all }) => ({
          key: 'repo:' + s.repo, work: { repo: s.repo, research: loose, projects }, title: s.repo.split('/').pop(), tone: 'ghost',
          lines: all ? [this.plural(all, 'research account') + (loose.length && loose.length < all ? ', ' + loose.length + ' at its root' : '')] : [],
          children: projects.map(p => {
            const held = accounts.filter(a => a.repo === s.repo && a.project?.path === p.path);
            return { key: 'project:' + s.repo + ':' + p.path, work: { repo: s.repo, project: p, research: held }, title: p.label, tone: 'ghost',
              lines: held.length ? [this.plural(held.length, 'research account')] : [] };
          }),
        })) : [{ key: 'projects', title: 'Declared projects', tone: 'ghost',
          lines: [this.workSources ? 'None read: the estate declarations need a token' : "Reading each repository's .web-tools.json"] }];
        const repoViews = byStop('repo').map(b => b.route?.key === 'project' ? { ...b, children: workspaces } : b);
        const fab = window.FabParts, docks = Object.values(window.__app?.DOCKS || {}).map(d => d.title).filter(Boolean);
        const sig = reg.signals.filter(r => r.status === 'live');
        const parts = this.FAB_PARTS.filter(p => p.k !== 'planned')
          .map(p => p.n + ': ' + sig.filter(r => (p.k === 'badge' ? !['tint', 'glyph'].includes(r.part) : r.part === p.k)).map(r => r.label).join(' · '));
        const absent = ['Not loaded on this page'];
        const head = g => ({ key: 'group:' + g, group: g, title: this.vocabOf('app-routes', 'group', g, 'label'), tone: TONE[g], tip: this.vocabOf('app-routes', 'group', g, 'gloss') });
        return {
          key: 'app', route: shellRow, title: 'Web Tools app', tone: 'root', tip: shellRow?.what,
          children: [
            { ...head('shell'), children: byStop('shell') },
            { ...head('repo'), children: repoViews },
            { ...head('estate'), span: 2, cols: 2, children: byStop('estate') },
            { key: 'fab', fab: 'fab', title: 'FAB', tone: 'accent', children: [
              { key: 'fab:ring', fab: 'ring', title: 'Ring', from: 'docs/fab-signals.csv', tone: 'accent', lines: parts },
              { key: 'fab:sidebar', fab: 'sidebar', title: 'Sidebar', tone: 'accent', lines: fab ? [fab.sidebar.map(t => t.label).join(' · ')] : absent },
              { key: 'fab:floor', fab: 'floor', title: 'Floor panel', tone: 'accent', lines: fab ? [fab.floorViews.map(t => t.label).join(' · '), 'Tools: ' + fab.floorTools.map(t => t.label).join(' · ')] : absent },
              { key: 'fab:dock', fab: 'dock', title: 'Dock', tone: 'accent', lines: docks.length ? [docks.join(' · ')] : absent },
            ] },
          ],
        };
      },
      // Beside the chart, the detail opens on the view the reader is in: the
      // Map. Once, in place of the entry, and only where the two fit side by
      // side (figW is the chart's column, 0 while the list stands in for it).
      _structureOpened: false,
      structureOpen(){
        if (this._structureOpened || this.mapTab !== 'structure' || !this.structureTree || !this.figW.structure) return;
        this._structureOpened = true;
        if (!this.figSel('structure')) this.$nextTick(() => window.__app?.setMapCtx?.({ node: 'map' }, { push: false }));
      },
      get structureFig(){
        const tree = this.structureTree, D = window.Diagram;
        if (!tree || !D) return null;
        const sel = this.figSel('structure');
        const svg = (f, label) => `<svg viewBox="0 0 ${f.w} ${f.h}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="${D.esc(label)}">${f.svg}</svg>`;
        const label = 'The Web Tools app: its views by group and nav stop, their tabs, and the FAB';
        // Drawn at the width its column has, so a box's type stays at its
        // size whether or not the detail takes part of the pane (figW).
        const w = Math.max(760, Math.round(this.figW.structure || 1200));
        return { wide: svg(D.org(tree, { width: w, sel }), label) };
      },
      // A row's mark in the phone's list: a view's is the one the app's header
      // or finder draws for it (viewIconOf); the FAB parts' are literals here.
      STRUCTURE_FAB_ICONS: { 'fab:ring': 'ph-circle-notch', 'fab:sidebar': 'ph-sidebar-simple', 'fab:floor': 'ph-square-half-bottom', 'fab:dock': 'ph-anchor-simple' },
      structureIcon(n){
        return n.route && n.key !== 'app' ? window.__app?.viewIconOf?.(n.route.key) || 'ph-app-window' : this.STRUCTURE_FAB_ICONS[n.key] || '';
      },
      // The phone's list: the chart's nodes in reading order, each indented by
      // its depth, so the list and the chart are one tree (Diagram.rows).
      get structureRows(){
        return (window.Diagram?.rows(this.structureTree) || []).map(r => ({ key: r.key, depth: r.depth, title: r.node.title,
          sub: r.node.sub || '', tone: r.node.tone || 'neutral', icon: this.structureIcon(r.node),
          kids: (r.node.children || []).length }));
      },
      // A view's sub-tab in the words its coded unit has for it ("Sessions: List").
      tabLabel(view, tab){
        const u = (this.patReg?.rows || []).find(x => x.unit === 'web-tools:view/' + view + '/' + tab);
        return u?.label.split(': ').pop() || tab.charAt(0).toUpperCase() + tab.slice(1).replace(/-/g, ' ');
      },
      // What the repo already holds about the selected node, joined by key:
      // a view's row in docs/app-routes.csv, its component files in
      // docs/components.csv, its units and their codes in data/ui-units, its
      // figures in docs/figures.csv. Nothing here is written per view. Each
      // section is a list of items; an item with a key selects that node, one
      // with an address opens it, one with a peek opens the file.
      structureSays(tree){
        const D = window.Diagram;
        const hit = D && tree && D.find(tree, this.figSel('structure'));
        if (!hit) return null;
        const n = hit.node, { list } = window.Csv;
        const kids = (name, icon) => n.children?.length ? [{ name, icon, items: n.children.map(c => ({ key: c.key, title: c.title, sub: c.sub || '' })) }] : [];
        // Its files under the folder each is in, the folder with most first.
        const files = paths => {
          const by = new Map();
          for (const p of paths) { const d = p.slice(0, p.lastIndexOf('/') + 1); by.set(d, [...(by.get(d) || []), p]); }
          return paths.length ? [{ name: 'Files', icon: 'ph-files', items: [...by].sort((a, b) => b[1].length - a[1].length).flatMap(([d, ps]) => [...(d ? [{ head: d }] : []), ...ps.map(p => {
            const c = (this.componentsReg || []).find(x => x.path === p);
            return { title: p.slice(d.length), sub: c?.gloss || '', meta: c ? c.lines.toLocaleString() + ' lines' : '', peek: p };
          })]) }] : [];
        };
        const units = test => {
          const rows = (this.patReg?.rows || []).filter(u => u.repo === 'web-tools' && test(u));
          const name = (axis, u) => this.patCodesOf(u, axis).map(k => this.patCodeName(axis, k)).join(', ');
          return rows.length ? [{ name: 'Coded as', icon: 'ph-shapes', items: rows.map(u => ({ title: u.label,
            sub: [['Body', 'body'], ['Phone', 'phone'], ['Frame', 'frame']].map(([l, a]) => name(a, u) && l + ': ' + name(a, u)).filter(Boolean).join(' · ') })) }] : [];
        };
        const figures = addr => {
          const base = String(addr || '').split(' | ')[0].replace(/\[.*$/, '');
          const rows = base.startsWith('?view=') ? (this.figuresReg?.rows || []).filter(f => f.view === base || f.view.startsWith(base + '&')) : [];
          return rows.length ? [{ name: 'Diagrams', icon: 'ph-chart-pie-slice', items: rows.map(f => ({ title: f.id, sub: f.gloss, addr: f.view })) }] : [];
        };
        const out = { key: n.key, title: n.title, tone: n.tone || 'neutral', crumbs: hit.path.map(p => ({ key: p.key, title: p.title })), sub: '', addr: '', what: '', sections: [] };
        if (n.route && n.key !== 'app') {
          const r = n.route, base = r.address.split(' | ')[0];
          const tabs = r.key === 'map' ? this.TABS.map(t => ({ title: t.n, icon: t.i, addr: '?view=map&tab=' + t.k }))
            : list(r.tabs).map(t => ({ title: this.tabLabel(r.key, t), addr: this.addrOpens(base) ? base + '&tab=' + t : '' }));
          Object.assign(out, { sub: base, addr: this.addrOpens(base) ? base : '', what: r.what, kind: r.stop && r.stop !== r.label ? r.stop : '' });
          out.sections = [
            ...(tabs.length ? [{ name: 'Tabs', icon: 'ph-tabs', chips: true, items: tabs }] : []),
            ...files(list(r.files)),
            ...units(u => u.view === r.key),
            ...figures(base),
            ...(list(r.reads).length ? [{ name: 'Reads', icon: 'ph-database', chips: true, items: list(r.reads).map(x => ({ title: x })) }] : []),
            ...kids('Projects', 'ph-folders'),
            { name: 'Activity', icon: 'ph-clock-counter-clockwise', items: [{ title: 'Last change and open work', sub: 'Map › Browser › Views', addr: '?view=map&tab=views' }] },
          ];
        } else if (n.key === 'app') {
          Object.assign(out, { sub: 'app/index.html', what: n.route?.what || '' });
          out.sections = [...kids('Groups', 'ph-columns'), ...files(['app/index.html']), ...units(u => u.view === 'shell')];
        } else if (n.group) {
          Object.assign(out, { what: n.tip });
          out.sections = kids('Views', 'ph-app-window');
        } else if (n.stop) {
          out.sections = kids('Views', 'ph-app-window');
        } else if (n.fab) {
          const fab = window.FabParts, sig = (this.structureReg?.signals || []).filter(r => r.status === 'live');
          out.sub = n.from || '';
          if (n.fab === 'fab') out.sections = [...kids('Parts', 'ph-puzzle-piece'), ...files(['lib/alpineComponents/fab.js']), ...units(u => u.view === 'fab')];
          if (n.fab === 'ring') { out.addr = '?view=map&tab=fab';
            out.sections = this.FAB_PARTS.filter(p => p.k !== 'planned').map(p => ({ name: p.n, icon: 'ph-circle-half', items: sig
              .filter(r => (p.k === 'badge' ? !['tint', 'glyph'].includes(r.part) : r.part === p.k)).map(r => ({ title: r.label, sub: r.when, icon: /^ph-/.test(r.icon || '') ? r.icon : '' })) })); }
          if (n.fab === 'sidebar' && fab) out.sections = [{ name: 'Tabs', icon: 'ph-sidebar-simple', items: fab.sidebar.map(t => ({ title: t.label, icon: t.icon })) }];
          if (n.fab === 'floor' && fab) out.sections = [{ name: 'Views', icon: 'ph-rows', items: fab.floorViews.map(t => ({ title: t.label })) },
            { name: 'Tools', icon: 'ph-wrench', items: fab.floorTools.map(t => ({ title: t.label, icon: t.icon })) }];
          if (n.fab === 'dock') out.sections = [{ name: 'Docks', icon: 'ph-square-split-horizontal', items: Object.values(window.__app?.DOCKS || {})
            .filter(d => d.title).map(d => ({ title: d.title, icon: d.icon || '' })) }, ...units(u => u.unit === 'web-tools:shell/dock')];
        } else if (n.work) {
          const w = n.work;
          Object.assign(out, { sub: w.project ? w.repo + ':' + w.project.path : w.repo, addr: '?view=map&tab=projects' });
          out.sections = [...kids('Projects', 'ph-folders'),
            ...(w.research.length ? [{ name: w.project ? 'Research' : 'Research at its root', icon: 'ph-magnifying-glass',
              items: w.research.map(a => ({ title: a.label, sub: a.path, addr: '?view=map&tab=' + (a.kind === 'exploration' ? 'exploration' : 'research') })) }] : [])];
        } else out.sections = kids('Holds', 'ph-list');
        return out;
      },
      // A registry sentence as markup: escaped, with its backtick spans as code.
      structureWhat(t){
        return window.markdownHtml.line(t, { code: 'font-mono text-sm' });
      },
      loadFiguresReg(){
        return this.readOnce('figuresReg', 'figures', 'Diagrams registry', async () => {
          const [rows] = await this.hubRows(FIGURES_MANIFEST);
          if (!rows.length) throw new Error('no figure rows');
          return { rows };
        });
      },
      // ── The Diagrams gallery ─────────────────────────────────────────────
      // diagramShots is diagram-shots.json, { id: { file, w, h } | { file: '',
      // why } }, null until read or without a token. diagramBlobs holds each
      // picture read so far as an object URL, and '' for one that did not read,
      // which the next card to show it asks for again.
      diagramQ: '', diagramShots: null, diagramShotsLoading: false, diagramShotsErr: '', diagramBlobs: {},
      _diagramReads: new Map(), _diagramNear: null, _diagramGo: null, _diagramShown: '',
      async loadDiagramShots(){
        if (this.hasToken()) await this.readOnce('diagramShots', 'diagramShots', 'Diagram pictures', async () =>
          JSON.parse((await new window.GH({ token: window.TOKEN, repo: this.registry() }).get(DIAGRAM_SHOTS + 'diagram-shots.json')).text));
      },
      // A tile's picture is read as the tile comes near the screen.
      diagramWhenNear(el){
        if (!window.IntersectionObserver) return;
        this._diagramNear ||= new IntersectionObserver(seen => {
          const near = seen.filter(e => e.isIntersecting).map(e => e.target);
          near.forEach(e => this._diagramNear.unobserve(e));
          if (near.length) this.tapJob('diagram pictures', () => Promise.all(near.map(e => this.diagramRead(e.dataset.figure))));
        }, { rootMargin: '300px' });
        this._diagramNear.observe(el);
      },
      // One picture, read once: its object URL, or '' where there is none.
      // `phone` reads the diagram's phone-width picture, kept under `<id>.phone`
      // and read only when a card shows it.
      async diagramRead(id, phone = false){
        const key = phone ? id + '.phone' : id;
        if (this.diagramBlobs[key] === '') delete this.diagramBlobs[key];
        await this.loadDiagramShots();
        const shot = this.diagramShots?.[id], file = phone ? shot?.phone?.file : shot?.file;
        if (!file) return '';
        try {
          return await window.GH.once(this._diagramReads, key, async () => {
            const { bytes } = await new window.GH({ token: window.TOKEN, repo: this.registry() }).bytes(DIAGRAM_SHOTS + file);
            return this.diagramBlobs[key] = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
          });
        } catch (e) { this.noteOf(e, 'The picture of ' + id + ' is left out'); return this.diagramBlobs[key] = ''; }
      },
      // Where a diagram lives, from its address: a Map tab under the strip
      // stop that holds it, a Docs section under Docs, any other view under
      // its own name, the file viewer for ?file=, and Pages for a page of its own.
      diagramPage(f){ return /^pages\/[\w-]+\.html#[^<>]+$/.test(f.view || ''); },
      diagramPlace(f){
        if (this.diagramPage(f)) return { key: 'page', label: 'Pages' };
        const p = new URLSearchParams(f.view || ''), view = p.get('view') || '', tab = p.get('tab') || '';
        const title = k => k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, ' ');
        if (!view) return { key: 'file', label: 'File viewer' };
        if (this.DOCS.some(d => d.k === tab) && (view === 'map' || view === 'docs')) return { key: 'docs', label: 'Context' };
        if (view !== 'map') return { key: view, label: title(view) };
        const top = this.SUBVIEW_PARENT[tab] || this.WITHIN.find(w => w.k === tab)?.host || tab;
        return { key: 'map-' + top, label: 'Map › ' + (this.TABS.find(t => t.k === top)?.n || title(top)) };
      },
      // The registry's rows, under the place each lives in, the places in the
      // tree's order and then those the tree does not draw; a
      // find keeps the rows whose name, gloss, place, sources or address hold it.
      get diagramDrawn(){ return this.diagramGroups.reduce((n, g) => n + g.drawn.length, 0); },
      get diagramHits(){ return this.diagramGroups.reduce((n, g) => n + g.rows.length, 0); },
      get diagramGroups(){
        const groups = new Map();
        const hit = window.hasWords(this.diagramQ);
        for (const f of this.figuresReg?.rows || []) {
          const at = this.diagramPlace(f);
          if (!hit(f.name, f.gloss, at.label, f.source, f.view, f.id)) continue;
          if (!groups.has(at.key)) groups.set(at.key, { ...at, drawn: [], idle: [] });
          groups.get(at.key)[f.drawn === 'no' ? 'idle' : 'drawn'].push(f);
        }
        // Pictures first: a group's rows no view draws follow its drawn ones.
        const order = [...this.TABS.map(t => 'map-' + t.k), 'docs'], at = g => (order.indexOf(g.key) + 1) || order.length + 1;
        return [...groups.values()].sort((a, b) => at(a) - at(b)).map(g => ({ ...g, rows: [...g.drawn, ...g.idle] }));
      },
      // A tile's few words: the row's `name`, which the registry takes from
      // words the app shows where it draws the diagram.
      diagramName(f){ return f.name || f.id; },
      // A picture is dated, since the diagram it shows can change after it.
      diagramShotOn(f){
        const at = this.diagramShots?.[f.id]?.shot_at;
        return at ? new Date(at + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
      },
      diagramIcon(f){ return DIAGRAM_ICON[f.layout] || DIAGRAM_ICON.other; },
      // A picture taller than the tile shows its top at full width; a shorter
      // one is shown whole.
      diagramFit(f){
        const o = this.diagramShots?.[f.id];
        return o?.w && o.h / o.w > 0.75 ? 'object-cover object-top' : 'object-contain object-center';
      },
      // Still being read: the list of pictures, or this one.
      diagramWaits(f){ return f.drawn !== 'no' && this.hasToken() && !this.diagramShotsErr && (!this.diagramShots || (!!this.diagramShots[f.id]?.file && this.diagramBlobs[f.id] === undefined)); },
      // Why a diagram has no picture, in the words the shot script recorded.
      diagramWhy(f){
        if (f.drawn === 'no') return 'No view draws it: its function has no caller in the app.';
        if (!this.hasToken()) return 'The pictures are kept in the private registry, which only a token reads.';
        if (this.diagramShotsErr) return 'The list of pictures could not be read.';
        if (!this.diagramShots) return 'Reading its picture.';
        if (this.diagramShots[f.id]?.file) return 'Its picture did not load.';
        return this.diagramShots[f.id]?.why || 'No picture has been taken of it yet.';
      },
      diagramCard(f){
        const esc = window.esc, shot = this.diagramShots?.[f.id], src = this.diagramBlobs[f.id] || '';
        const opens = f.drawn !== 'no' && (this.addrOpens(f.view) || this.diagramPage(f));
        const link = (repo, path) => '<a href="' + esc(window.RepoAddress?.github.blob(repo, repo === this.hub() ? useRef() : 'main', path) || '#')
          + '" target="_blank" class="link link-hover font-mono text-sm wrap-anywhere">' + esc(path) + '</a>';
        const reads = window.Csv.list(f.source).map(x => {
          const m = /^([\w-]+):(.+)$/.exec(x);
          if (m) return link(this.wholeRepo(m[1]), m[2]);
          return /^(docs|data|lib|skills)\/[^*]+\.\w+$/.test(x) ? link(this.hub(), x) : '<span class="font-mono text-sm wrap-anywhere">' + esc(x) + '</span>';
        }).join('<span class="text-base-content/30"> · </span>');
        const fact = (label, html) => '<dt class="text-sm font-semibold text-base-content/60 pt-0.5">' + label + '</dt><dd class="min-w-0">' + html + '</dd>';
        const img = (o, u, mark) => '<img ' + mark + ' src="' + esc(u) + '" alt="" width="' + o.w + '" height="' + o.h + '" class="block max-w-full h-auto rounded-box border border-base-300 bg-base-100">';
        // A diagram drawn differently in a narrow pane shows both pictures,
        // each under the icon of the screen it was shot on: side by side on a
        // wide screen, the phone's first on a narrow one.
        const both = o => '<div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 min-w-0" data-diagram-forms>'
          + '<figure class="flex flex-col gap-1.5 min-w-0"><i class="ph ph-monitor text-lg text-base-content/60" data-title-tip="on a wide screen" aria-label="on a wide screen"></i>' + img(o, src, 'data-diagram-shot') + '</figure>'
          + '<figure class="flex flex-col gap-1.5 min-w-0 max-lg:order-first"><i class="ph ph-device-mobile text-lg text-base-content/60" data-title-tip="on a phone" aria-label="on a phone"></i>' + img(o.phone, this.diagramBlobs[f.id + '.phone'] || '', 'data-diagram-shot-phone') + '</figure></div>';
        const picture = shot?.file && this.diagramBlobs[f.id] !== ''
          ? (shot.phone?.file ? both(shot) : img(shot, src, 'data-diagram-shot'))
          : '<div class="flex items-start gap-3 rounded-box border border-dashed border-base-content/30 bg-base-200/40 p-4" data-diagram-none>'
            + '<i class="ph ' + this.diagramIcon(f) + ' text-4xl text-base-content/30 shrink-0" aria-hidden="true"></i><p class="min-w-0">' + esc(this.diagramWhy(f)) + '</p></div>';
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-diagram-card="' + esc(f.id) + '">'
          + '<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">'
          + '<button type="button" data-diagram-open class="btn btn-primary btn-sm cursor-pointer"' + (opens ? '' : ' disabled') + '>'
          + '<i class="ph ph-arrow-right text-lg" aria-hidden="true"></i>Open the diagram</button>'
          + '<h2 class="font-semibold">' + esc(this.diagramName(f)) + '</h2>'
          + '<span class="text-sm text-base-content/60">' + esc(this.diagramPlace(f).label) + '</span>'
          + (this.diagramShotOn(f) ? '<span class="inline-flex items-center gap-1 text-sm text-base-content/60"><i class="ph ph-camera" aria-hidden="true"></i>' + esc(this.diagramShotOn(f)) + '</span>' : '')
          + (f.interactive === 'yes' ? '<i class="ph ph-hand-pointing text-info" data-title-tip="its marks lead somewhere" aria-label="its marks lead somewhere"></i>' : '')
          + '</div>' + picture
          + '<p>' + esc(f.gloss) + '</p>'
          + '<dl class="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] max-sm:grid-cols-1 gap-x-4 gap-y-2 max-sm:gap-y-0 max-sm:[&>dd]:mb-2">'
          + fact('Reads', reads)
          + fact('Drawn by', link(this.hub(), f.file) + ' <span class="font-mono text-sm text-base-content/60">' + esc(f.function) + '</span>')
          + '</dl></article>';
      },
      // The diagram the address names (&diagram=), once the registry is in. The
      // name moves to the deck's own history entry, so Back lands on the gallery.
      async openDiagramAt(id = window.__app?.mapCtx?.diagram){
        await this.loadFiguresReg();
        if (this.mapTab !== 'diagrams' || id === this._diagramShown) return;
        if (!id) return this.deckAt('diagram')?.drop();
        if (!this.figuresReg?.rows.some(r => r.id === id)) return;
        window.__app?.setMapCtx?.({ diagram: '' });
        return this.openDiagramDeck(id);
      },
      async openDiagramDeck(id){
        const rows = this.diagramGroups.flatMap(g => g.rows), start = Math.max(0, rows.findIndex(r => r.id === id));
        if (!rows.length) return;
        // The deck reports slide 0 as it is built, before it has its own
        // history entry, and a slide again as it is torn down. Either would
        // stamp &diagram= on the gallery's entry, so only an open deck's
        // reports are kept.
        let live = false;
        const mark = k => { this._diagramShown = k; window.__app?.setMapCtx?.({ diagram: k }); };
        const deck = await this.openDeck('diagram', {
          count: rows.length, start, title: 'Diagrams', icon: 'ph-chart-pie-slice',
          innerClass: 'w-full',
          index: i => ({ title: this.diagramName(rows[i]), subtitle: this.diagramPlace(rows[i]).label, icon: 'ph ' + this.diagramIcon(rows[i]), group: this.diagramPlace(rows[i]).key }),
          render: (i, el) => {
            const f = rows[i], read = Promise.all([this.diagramRead(f.id), this.diagramRead(f.id, true)]);
            const draw = () => { el.innerHTML = this.diagramCard(f); };
            draw();
            read.then(() => { if (el.querySelector('[data-diagram-card]')?.dataset.diagramCard === f.id) draw(); });
            el.onclick = e => { if (e.target.closest('[data-diagram-open]:not([disabled])')) this.openDiagramLive(f); };
          },
          onSlide: i => live && mark(rows[i].id),
          onClose: () => {
            live = false;
            const go = this._diagramGo;
            this._diagramGo = null;
            // After the shell has answered the same Back, which restores the
            // keys of the entry it lands on.
            setTimeout(() => { mark(''); if (go) this.diagramGo(go); }, 0);
          },
        });
        if (!deck) return;
        live = true;
        mark(rows[start].id);
      },
      // The live diagram at its address. The deck closes by going back in
      // history, which lands after this call, so the move waits for the deck's
      // onClose; made sooner, the deck's own Back would undo it. A Map address
      // that names more than a tab goes through the shell's router, which
      // sets those keys.
      openDiagramLive(f){
        const deck = this.deckAt('diagram');
        if (!deck) return this.diagramGo(f);
        this._diagramGo = f;
        deck.close();
      },
      diagramGo(f){
        if (this.diagramPage(f)) return void location.assign('../' + f.view);
        const p = Object.fromEntries(new URLSearchParams(f.view));
        if (Object.keys(p).some(k => k !== 'view' && k !== 'tab')) window.__app?.routeFromUrl?.(p);
        else this.goAddr(f.view);
        // A view may read a key of its address only as it mounts (the Code
        // view's form=), and the router then leaves it out. Where the address
        // reached is not the row's, the row's is loaded outright.
        setTimeout(() => {
          const at = new URLSearchParams(location.search);
          if (Object.entries(p).every(([k, v]) => at.get(k) === v)) return;
          const to = new URLSearchParams(p);
          if (at.get('use')) to.set('use', at.get('use'));
          location.assign(location.pathname + '?' + to);
        }, 600);
      },
    };
  });
}
if (window.Alpine?.data) registerMapOverview();
else document.addEventListener('alpine:init', registerMapOverview);
(window.__mapParts = window.__mapParts || {}).overview = true;
