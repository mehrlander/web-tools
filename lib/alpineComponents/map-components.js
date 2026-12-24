// map-components.js: the Map's Components tab (map.js, MAP_PARTS), in a file of its own.
// docs/components.csv, one row per Alpine component file: what mounts it,
// what it mounts, what it loads, and the component running in a frame.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapComponents() {
  Alpine.data('mapComponents', function () {
    const {
      useRef, COMPONENTS_MANIFEST, esc, mapPillStrip, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    const COMPONENTS_BUILDER = 'node/build/components-index.mjs';
    const CODE_LAYERS = 'docs/code-layers.md';
    const COMP_SWIPER = new WeakMap(), COMP_DECK = new WeakMap();

    return {
      init() { this.partOpened('components', this); },

      tabReads() { return Promise.all([this.loadComponentsReg(), this.loadPatterns()]); },

      tabSources({ add }) {
        add(COMPONENTS_MANIFEST); add(COMPONENTS_BUILDER, 'Builder'); add(CODE_LAYERS, 'Reference');
      },

      template: `
          <!-- ── Components ─────────────────────────────────────────────────
               The component folder, on the Kits tab's plan: every column is
               derived (docs/components.csv), and the strip counts the states
               a reader browses by. Largest first, since size is what sets
               these files apart: a row's bar is its length against the
               longest, so a 16,000-line view and a 14-line counter read as
               different kinds of thing before either is opened. -->
          <section x-show="mapTab==='components'" :aria-busy="mapTab === 'components' && componentsLoading ? 'true' : 'false'"
                   x-effect="mapTab === 'components' && (componentPickKey, componentsReg, revealComponent())">
            <!-- TWO LABELLED ROWS OF CHIPS, on the Pages tab's plan: a short
                 label, then the row's chips in line, scrolling sideways where
                 they outrun the width. Kind is what the row icon shows, and
                 every component is one or the other, so each kind chip wears
                 its icon and All carries the count. Filter is what else is
                 true of a file, counted within the kind picked. No count row
                 above them: All is the count, and the card's head carries
                 the door to the deck. -->
            <div x-show="componentsReg" class="flex flex-col gap-1 mb-3 max-sm:mb-2 text-sm">
              <div class="${mapPillStrip} items-center gap-1" data-slot="frame:count-chips" data-at="component-kinds">
                <span class="w-11 shrink-0 text-base-content/60">Kind</span>
                <button type="button" @click="componentKind = ''" :aria-pressed="!componentKind"
                        class="${mapChip}" :class="!componentKind ? '${mapChipOn}' : '${mapChipOff}'">
                  <span>All</span><span class="opacity-60 tabular-nums" x-text="(componentsReg || []).length"></span></button>
                <template x-for="r in componentKindCounts" :key="r.key">
                  <button type="button" @click="componentKind = componentKind === r.key ? '' : r.key" :aria-pressed="componentKind === r.key" :data-title-tip="r.gloss"
                          class="${mapChip}" :class="componentKind === r.key ? '${mapChipOn}' : '${mapChipOff}'">
                    <i class="ph text-base" :class="r.icon"></i>
                    <span x-text="r.label"></span><span class="opacity-60 tabular-nums" x-text="r.n"></span></button>
                </template>
              </div>
              <div x-show="componentFilterCounts.length" class="${mapPillStrip} items-center gap-1" data-slot="frame:filter-switch">
                <span class="w-11 shrink-0 text-base-content/60">Filter</span>
                <template x-for="r in componentFilterCounts" :key="r.key">
                  <button type="button" @click="componentFilter = componentFilter === r.key ? '' : r.key" :aria-pressed="componentFilter === r.key" :data-title-tip="r.gloss"
                          class="${mapChip}" :class="componentFilter === r.key ? '${mapChipOn}' : '${mapChipOff}'">
                    <span x-text="r.label"></span>
                    <span class="tabular-nums" :class="r.tone ? 'badge badge-xs badge-warning' : 'opacity-60'" x-text="r.n"></span></button>
                </template>
              </div>
            </div>
            <div x-show="componentsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="componentsErr" class="text-base text-error font-mono" x-text="componentsErr"></div>
            <!-- The list and the strip: linkedSwiper (kits/linked-swiper.js),
                 as on Themes. A row is one component file; its card has panes
                 its head row switches between (componentTabs): a summary, a
                 diagram, a running demo, and the pages that show it as their
                 unit shots. The strip takes what the Map pane has left
                 (paneFit), so list and card scroll inside themselves. -->
            <div x-show="componentsReg && componentRows.length" data-components-root data-pattern="linked-swiper" data-at="component-strip"
                 x-effect="mapTab === 'components' && componentRows.length && (patThumbs, patBlobs, patMarks, patReg, componentShots, componentKind, componentFilter, componentPane, componentDemoAt, $nextTick(() => componentMount($el)))">
              <div data-components-list role="listbox" aria-label="Components" data-slot="list" data-part="list">
                <template x-for="c in componentRows" :key="c.path">
                  <div :data-row="c.path" data-part="item" role="option" :tabindex="c.path === componentSel ? 0 : -1" :aria-selected="String(c.path === componentSel)"
                       class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1.5 max-sm:py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                    <span class="shrink-0 inline-flex items-center" :data-title-tip="componentKindTip(c)" :aria-label="componentKindTip(c)">
                      <i class="ph text-base" :class="componentKindIcon(c)" aria-hidden="true"></i></span>
                    <span class="min-w-0 flex-1 truncate text-base" x-text="c.name"></span>
                    <span x-show="!c.tested" class="flex-none text-sm text-warning/70">untested</span>
                    <button type="button" x-show="componentPageCount(c)" :data-comp-pages="c.path"
                            :data-at="c.path === componentSel ? 'component-row-pages' : null"
                            @click.stop="componentPages($el, c)" :aria-label="componentPagesLabel(c)"
                            class="flex-none inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-sm tabular-nums text-base-content/55 hover:bg-base-300/60 hover:text-primary transition-colors">
                      <i class="ph ph-browsers text-base" aria-hidden="true"></i>
                      <span x-text="componentPageCount(c)"></span></button>
                    <span class="flex-none inline-flex items-center gap-1.5">
                      <span class="w-10 h-1.5 rounded-full bg-base-content/10 overflow-hidden">
                        <span class="block h-full rounded-full bg-base-content/40" :style="'width:' + Math.max(4, 100 * c.lines / componentMaxLines) + '%'"></span></span>
                      <span class="w-12 text-right text-sm text-base-content/50 tabular-nums" x-text="c.lines.toLocaleString()"></span>
                    </span>
                  </div>
                </template>
              </div>
              <div data-components-card data-part="detail"></div>
            </div>
            <p x-show="componentsReg && !componentRows.length" class="text-sm text-base-content/40">No component matches the current filter.</p>
          </section>
      `,

      componentFilter: '',
      componentKind: '',
      componentPane: 'summary',
      componentDemoAt: {},
      componentSel: '',
      // WHAT A TAB DRAWS OVER A SHOT, as absolutely placed boxes for a
      // relative wrapper that is exactly the image's size. `page` draws the
      // unit's own slots: a solid amber box on each frame control and a
      // dashed blue one on the body, the unit shots' colours since they
      // began. `comp` (a set of mount names) draws those components' boxes
      // in green. `labels` names each slot on its box's top edge, for an
      // image shown large; a card's thumbnail takes the outlines alone.
      // A box given as fractions of its image, as the position of an overlay.
      boxStyle(b){ return 'left:' + (b[0] * 100) + '%;top:' + (b[1] * 100) + '%;width:' + (b[2] * 100) + '%;height:' + (b[3] * 100) + '%'; },
      // TWO ROWS OF PILLS, because they answer two different questions. The
      // first is what KIND of component a file is, the fact its row icon
      // shows: every file is one kind or another. The second is what else
      // is true of it, and those overlap freely. They were one strip at
      // first (2026-11-11), with icons on two pills out of five, and read as
      // one list whose first two entries were oddly decorated.
      COMPONENT_KINDS: [
        { key: 'view', label: 'app views', icon: 'ph-app-window text-info', gloss: 'draws an app view whole: leads a route in docs/app-routes.csv', hit: c => c.leads.length > 0 },
        { key: 'part', label: 'library pieces', icon: 'ph-puzzle-piece text-emerald-600', gloss: 'a reusable library component under lib/alpineComponents/ mounted inside views or pages', hit: c => c.source === 'library' && !c.leads.length },
        { key: 'inline', label: 'on-page', icon: 'ph-file-code text-base-content/50', gloss: 'an Alpine component defined inline in app/index.html or a standalone page in pages/', hit: c => c.source !== 'library' && !c.leads.length },
      ],
      componentKindIcon(c){
        if (c.leads.length) return 'ph-app-window text-info';
        if (c.source === 'library') return 'ph-puzzle-piece text-emerald-600';
        return 'ph-file-code text-base-content/50';
      },
      componentKindTip(c){
        if (c.leads.length) {
          const n = this.componentPageCount(c);
          return 'Draws ' + this.plural(c.leads.length, 'app view') + ' whole (' + c.leads.join(', ') + ')' + (n > 1 ? ' · holds ' + this.plural(n, 'page') : '');
        }
        if (c.source === 'library') return 'Library piece' + (c.mounts ? ' · mounted by ' + this.plural(c.mounts, 'file') : ' · not mounted by name');
        if (c.source === 'shell') return 'Shell-inline component in app/index.html';
        return 'Page-inline component in ' + c.path;
      },
      componentPageUnit(id){
        const u = (this.patReg?.rows || []).find(r => r.unit === id);
        if (u) return u;
        const short = id.replace(/^web-tools:(?:view\/)?/, '');
        const address = id.startsWith('web-tools:view/') ? '?view=' + id.slice('web-tools:view/'.length)
          : id.startsWith('web-tools:map/') ? '?view=map&tab=' + id.slice('web-tools:map/'.length)
          : id.startsWith('web-tools:pages/') ? id.slice('web-tools:'.length) : '';
        return { unit: id, label: short, address, kind: id.startsWith('web-tools:pages/') ? 'page' : 'view', view: id.startsWith('web-tools:map/') ? 'map' : '' };
      },
      componentPageHref(u){
        const addr = this.patAddr(u);
        if (!addr) return '#';
        if (/^(?:\?|https?:|\/|\.\.\/)/.test(addr)) return addr;
        return '../' + addr;
      },
      componentPageSplit(c){
        if (!c) return { held: [], holding: [], total: 0 };
        const heldIds = [], holdingIds = [];
        if (c.leads.length > 0 || c.source === 'page') {
          heldIds.push(...c.pages);
          for (const m of c.mountedBy) {
            if (/^pages\/.+\.html$/.test(m)) {
              const id = 'web-tools:' + m;
              if (!heldIds.includes(id) && !holdingIds.includes(id)) holdingIds.push(id);
            }
          }
        } else {
          holdingIds.push(...c.pages);
        }
        const held = heldIds.map(id => this.componentPageUnit(id));
        const holding = holdingIds.map(id => this.componentPageUnit(id));
        return { held, holding, total: held.length + holding.length };
      },
      componentPageCount(c){ return this.componentPageSplit(c).total; },
      componentPagesLabel(c){
        const s = this.componentPageSplit(c);
        const parts = [];
        if (s.held.length) parts.push('holds ' + this.plural(s.held.length, 'page'));
        if (s.holding.length) parts.push('held by ' + this.plural(s.holding.length, 'page'));
        return parts.join(', ') || 'No pages';
      },
      get componentKindCounts(){
        const rows = this.componentsReg || [];
        return this.COMPONENT_KINDS.map(d => ({ ...d, n: rows.filter(d.hit).length }));
      },
      get componentOfKind(){
        const k = this.COMPONENT_KINDS.find(x => x.key === this.componentKind);
        return (this.componentsReg || []).filter(c => !k || k.hit(c));
      },
      // The first two are facts a reader browses by; the last three are the
      // warning states, the only pills that carry a tone.
      get componentFilterCounts(){
        const rows = this.componentOfKind;
        const defs = [
          { key: 'shared', label: 'shared', gloss: 'two or more other files mount it by name in x-data', hit: c => c.mounts > 1 },
          { key: 'setup', label: 'with a setup', gloss: 'a setup is written for it, so its Live pane runs it on the component stage', hit: c => c.setups > 0 },
          { key: 'patterns', label: 'with patterns', gloss: 'its own markup writes data-pattern: it draws a list, a card grid or another declared arrangement itself', hit: c => c.patterns > 0 },
          { key: 'unused', label: 'nothing loads it', tone: 'badge-warning', gloss: 'no file under lib/, pages/ or app/ names its load path or mounts it', hit: c => !c.loads && !c.mounts },
          { key: 'unnamed', label: 'no gloss', tone: 'badge-warning', gloss: 'no description property, and no sentence opens the file', hit: c => !c.gloss },
          { key: 'untested', label: 'untested', tone: 'badge-warning', gloss: 'no file under node/test/ names it', hit: c => !c.tested },
        ];
        return defs.map(d => ({ ...d, n: rows.filter(d.hit).length })).filter(d => d.n);
      },
      get componentRows(){
        const d = this.componentFilterCounts.find(x => x.key === this.componentFilter);
        return this.componentOfKind.filter(c => !d || d.hit(c));
      },
      get componentMaxLines(){ return Math.max(1, ...(this.componentsReg || []).map(c => c.lines)); },
      // ── The component strip ───────────────────────────────────────────────
      // One card per component, in panes the head row switches between:
      // Summary (what the file is), Diagram (the component as a box, with
      // what goes in and what comes out), Demo (the real thing, running) and
      // Gallery (the pages that show it). The card was one scroll at first
      // (2026-11-11: overview, then every page shot under it), which showed
      // where a component appears and never the component; the panes put it
      // first and keep each reading to one screen.
      //
      // A pane is offered only where it has something to show. Demo needs a
      // setup or a named place the app shows it (both in
      // lib/alpineComponents/demos/<file>.html), or a view the component
      // leads, which is then the demo. Gallery is for a piece
      // inside a view, which pages show among other things; a component that
      // leads a view IS the page, so its demo covers what a shot of it would.
      COMPONENT_PANES: [
        { key: 'summary', label: 'Summary', icon: 'ph-flow-arrow', gloss: 'what the file is, then the component as a box: what mounts it, what it takes and hears, what it draws, what it sends and loads' },
        { key: 'demo', label: 'Live', icon: 'ph-play', gloss: 'the real thing, running: a written setup on the component stage, the place the app shows it, or the app view it leads' },
        { key: 'gallery', label: 'Gallery', icon: 'ph-images', gloss: 'the pages that show it, as their shots, with its own element outlined' },
      ],
      componentPanes(c){
        return this.COMPONENT_PANES.filter(p => p.key === 'demo' ? (c.setups || c.seenAt || c.leads.length || c.source === 'page')
          : p.key === 'gallery' ? (!c.leads.length && c.pages.length) : true);
      },
      // The pane a card shows: the one chosen, where this component has it.
      componentPaneOf(c){ return this.componentPanes(c).some(p => p.key === this.componentPane) ? this.componentPane : 'summary'; },
      // The tabs, in the card's head row, so they hold one place while the
      // card under them scrolls or swipes. Every tab shows the same thing:
      // icon and word where the head has room, the icon alone where it is
      // tight (a phone). A first version kept the word on the open tab only,
      // so the strip changed width on every tap and the tabs not chosen had
      // no name (snag label-only-on-the-selected-option).
      componentTabs(c, tight){
        const at = this.componentPaneOf(c);
        // Gallery counts the shots that show the component, not the pages
        // that mount it: what the pane has to look at.
        const count = p => p.key === 'gallery' ? this.componentSeenCount(c) : p.key === 'demo' && c.setups > 1 ? c.setups : 0;
        return '<div role="tablist" aria-label="Views of this component" class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">'
          + this.componentPanes(c).map(p => {
            const on = p.key === at, bare = !!tight;
            return '<button type="button" role="tab" data-comp-pane="' + p.key + '" aria-selected="' + on + '"'
              + ' data-title-tip="' + esc(p.gloss) + '"' + (bare ? ' data-title-tip-lead="' + p.label + '" aria-label="' + p.label + '"' : '')
              + ' class="flex items-center gap-1.5 rounded-md ' + (tight === 'dense' ? 'px-1.5 py-1' : bare ? 'px-2.5 py-1' : 'px-2 py-0.5') + ' text-sm font-medium transition-colors ' + (on ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content') + '">'
              + '<i class="ph ' + p.icon + (bare ? ' text-lg' : ' text-base') + '"></i>' + (bare ? '' : '<span>' + p.label + '</span>')
              + (count(p) && !bare ? '<span class="font-normal tabular-nums text-base-content/50">' + count(p) + '</span>' : '') + '</button>';
          }).join('') + '</div>';
      },
      componentHead(c, i, n, tight){
        const base = window.linkedSwiper.head({ title: c.name }, i, n, 'component', { deck: true, tight });
        const cut = base.indexOf('</h2>') + 5;
        // WHOLE VIEW or not, said beside the name: the two kinds are different
        // things to look at, a page against a piece of one. A tight head (a
        // phone) leaves it to the row's icon in the list above, which says
        // the same, and gives the room to the name.
        const kind = tight ? '' : c.leads.length
          ? '<span class="badge badge-sm badge-outline border-sky-600 text-sky-700 gap-1 shrink-0" data-title-tip="draws ' + esc(this.plural(c.leads.length, 'app view')) + ' whole: ' + esc(c.leads.join(', ')) + '"><i class="ph ph-app-window"></i>whole view</span>'
          : c.source !== 'library'
            ? '<span class="badge badge-sm badge-ghost gap-1 shrink-0" data-title-tip="defined inline in ' + esc(c.path.split('#')[0]) + '"><i class="ph ph-file-code"></i>on-page</span>'
            : '<span class="badge badge-sm badge-ghost gap-1 shrink-0" data-title-tip="a piece inside a page: a control, a reader, or a view component"><i class="ph ph-puzzle-piece"></i>in a view</span>';
        return '<div class="flex min-w-0 flex-1 items-center gap-2">' + base.slice(0, cut).replace('min-w-0 flex-1 truncate', 'min-w-0 truncate')
          + kind + '</div>' + this.componentTabs(c, tight) + base.slice(cut);
      },
      componentCard(c){
        const pane = this.componentPaneOf(c);
        return '<div data-comp-card="' + esc(c.path) + '">'
          + (pane === 'demo' ? this.componentDemo(c)
            : pane === 'gallery' ? this.componentGallery(c) : this.componentOverview(c)) + '</div>';
      },
      // THE DIAGRAM: the component as one box, with what reaches it above
      // and to the left and what leaves it to the right and below. Every
      // block is a column of the registry row, so the figure is as current
      // as the last commit; a block with nothing in it is left out with its
      // arrow. Beside each other where the card is wide, down the card where
      // it is not (a container query, since the card's width is for the
      // list's drag-splitter to set, not the window's).
      componentDiagram(c){
        const reg = this.componentsReg || [];
        const names = new Map(reg.map(x => [x.path, x.name]));
        const kids = reg.filter(x => x.mountedBy.includes(c.path)).map(x => x.path);
        // A CHIP IS THE REGISTRIES TAB'S COLUMN CHIP (owner, 2026-11-13, after
        // square tints and then solid round pills): a soft fill, dark text
        // and a small icon whose colour says the kind. Two things are added
        // to that model at the owner's word: a hairline edge, since the fill
        // alone was hard to see, and a tint of the kind's colour in the fill
        // and edge. Sky is an app view, emerald a component (the box's own
        // colour), violet a pattern, amber an event, grey a file, a key, a part
        // or a kit. A pattern, a part or an event opens its panel on hover
        // (componentDef); every other chip has a short tip.
        // No fixed height and no line-height override: the chip is its text
        // and its padding, as the Registries chip is. ALL OF THE VERTICAL
        // PADDING IS BENEATH THE TEXT. Segoe UI, which the owner's Windows
        // browser resolves to, puts 15 px of a 14 px font's box above the
        // baseline and 4 below, so small letters sit low in an evenly padded
        // box: measured in Edge on the laptop (Gemini errand
        // daemon-2026-11-13-ping-f59190), "map" in a 20 px pill had 7.5 px
        // above the "m" and 5.5 below. Padding beneath only is the fix that
        // errand verified there, which centres the small letters and leaves
        // a tall letter a little high.
        const tag = 'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 pt-0 pb-1 text-sm ';
        const chip = tag + 'border-base-300 bg-base-200/70 text-base-content/80';
        const kitTag = chip;
        const TONE = { view: tag + 'border-sky-600/30 bg-sky-500/10 text-base-content hover:bg-sky-500/20',
          comp: tag + 'border-emerald-600/30 bg-emerald-500/10 text-base-content hover:bg-emerald-500/20',
          pattern: tag + 'border-violet-600/30 bg-violet-500/10 text-base-content' };
        const ICON = { view: '<i class="ph ph-app-window text-sky-600"></i>', comp: '<i class="ph ph-puzzle-piece text-emerald-600"></i>',
          pattern: '<i class="ph ph-squares-four text-violet-600"></i>', kit: '<i class="ph ph-toolbox text-base-content/50"></i>',
          file: '<i class="ph ph-file text-base-content/50"></i>' };
        // A file or a kit is a link to the file, with the house peek card
        // (kits/source-peek.js) on hover.
        const fileChip = (f, icon, label, extra) => {
          const clean = String(f || '').split('#')[0];
          return '<a class="' + chip + extra + ' hover:bg-base-300" target="_blank" rel="noopener" href="'
            + esc(window.RepoAddress.github.blob(this.hub(), useRef() || 'main', clean)) + '" data-peek="' + esc(this.peek(clean) || '') + '">' + icon + esc(label) + '</a>';
        };
        const some = (items, f, cap = 14) => items.slice(0, cap).map(f).join('')
          + (items.length > cap ? '<span class="' + tag + 'bg-base-200 text-base-content/60" data-title-tip="' + esc(items.slice(cap).map(x => Array.isArray(x) ? x[0] : x).join(', ')) + '">+' + (items.length - cap) + '</span>' : '');
        const comp = f => names.has(f)
          ? '<button type="button" class="' + TONE.comp + '" data-comp-go="' + esc(f) + '" data-title-tip="Go to this component">' + ICON.comp + esc(names.get(f)) + '</button>'
          : fileChip(f, ICON.file, /\/index\.html$/.test(f) ? f.split('/').slice(-2).join('/') : f.split('/').pop(), ' font-mono');
        const code = t => '<code class="' + chip + ' font-mono" data-title-tip="An option its host passes">' + esc(t) + '</code>';
        const block = (label, tip, inner) => '<div class="min-w-0 rounded-lg border border-base-300 bg-base-100 px-2.5 py-1.5">'
          + '<div class="text-sm font-semibold text-base-content/60" data-title-tip="' + esc(tip) + '">' + esc(label) + '</div>'
          + '<div class="mt-1 flex flex-wrap gap-1">' + inner + '</div></div>';
        const down = '<i class="ph ph-arrow-down self-center text-xl text-base-content/40" aria-hidden="true"></i>';
        // An arrow between two blocks that sit side by side in a wide card
        // and stack in a narrow one: both glyphs ship, one shows.
        const across = '<i class="ph ph-arrow-down justify-self-center text-xl text-base-content/40 @2xl:hidden" aria-hidden="true"></i>'
          + '<i class="ph ph-arrow-right hidden self-center text-xl text-base-content/40 @2xl:block" aria-hidden="true"></i>';
        const gap = '<div class="hidden @2xl:block"></div>';
        const line = (label, tip, inner) => inner ? '<div class="mt-1.5 flex min-w-0 items-baseline gap-2">'
          + '<span class="w-14 shrink-0 text-sm font-semibold text-base-content/60" data-title-tip="' + esc(tip) + '">' + esc(label) + '</span>'
          + '<div class="flex min-w-0 flex-wrap gap-1">' + inner + '</div></div>' : '';

        const above = [
          c.leads.length ? block('Draws the view', 'It is the whole of these app views',
            c.leads.map(v => '<a class="' + TONE.view + '" href="?view=' + encodeURIComponent(v) + '" data-title-tip="Open this view">' + ICON.view + esc(v) + '</a>').join('')) : '',
          // A piece a route names without leading it: the views it is in.
          !c.leads.length && c.views.length ? block('Inside views', 'It is a piece of these app views',
            c.views.map(v => '<a class="' + TONE.view + '" href="?view=' + encodeURIComponent(v) + '" data-title-tip="Open this view">' + ICON.view + esc(v) + '</a>').join('')) : '',
          c.mountedBy.length ? block('Mounted by', 'Files that place it on a page', some(c.mountedBy, comp))
            : !c.loads ? block('Mounted by', 'Files that place it on a page', '<span class="text-sm text-warning/70">nothing loads or mounts it</span>') : '',
        ].filter(Boolean);
        // An event name runs to thirty characters and a side block is a
        // fifth of the card, so events are lines that may break, not chips.
        // An event chip may break inside its name, for the same reason.
        const event = t => {
          return '<button type="button" data-comp-def="event:' + esc(t) + '" class="' + tag.replace('shrink-0 ', 'min-w-0 ') + 'border-amber-600/30 bg-amber-500/10 text-left text-base-content font-mono wrap-anywhere hover:bg-amber-500/20">'
            + '<i class="ph ph-lightning shrink-0 text-amber-600"></i>' + esc(t) + '</button>';
        };
        const hears = c.hears.length ? block('Listens for', 'Events it handles', some(c.hears, event)) : '';
        const sends = c.events.length ? block('Dispatches', 'Events it sends', some(c.events, event)) : '';
        const box = '<div class="min-w-0 rounded-xl border-2 border-emerald-600 bg-base-100 px-3 py-2">'
          + '<div class="flex flex-wrap items-baseline gap-x-3">'
          + c.names.split(';').filter(Boolean).map(n => '<code class="font-mono text-base font-bold">' + esc(n) + '()</code>').join('')
          + '<span class="inline-flex items-center gap-1 text-sm tabular-nums text-base-content/60" data-title-tip="' + esc(c.lines.toLocaleString()) + ' lines"><i class="ph ph-list"></i>' + esc(c.lines.toLocaleString()) + '</span>'
          + (c.tested ? '' : '<span class="text-sm text-warning/70" data-title-tip="no file under node/test/ names it">untested</span>')
          + '<a href="' + esc(window.RepoAddress.github.blob(this.hub(), useRef() || 'main', c.path.split('#')[0])) + '" target="_blank" rel="noopener" class="ml-auto self-center text-base-content/40 hover:text-primary" aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ph-github-logo"></i></a></div>'
          + line('Takes', 'Options its host passes', some(c.options, code))
          + line('Patterns', 'Layout patterns its markup declares',
              some(c.codes, ([k, n]) => '<button type="button" data-comp-def="pattern:' + esc(k) + '" class="' + TONE.pattern + ' hover:bg-violet-500/20">' + ICON.pattern + esc(k) + (n > 1 ? '<span class="tabular-nums text-base-content/60">×' + n + '</span>' : '') + '</button>'))
          + line('Parts', 'Regions its markup names', some(c.parts, t => '<button type="button" data-comp-def="part:' + esc(t) + '" class="' + chip + ' hover:bg-base-300">' + esc(t) + '</button>'))
          + line('Mounts', 'Components it places inside itself', some(kids, comp))
          + '</div>';
        return '<div class="@container" data-diagram="map-component-mounts"><div class="flex flex-col gap-1.5">'
          + (above.length ? '<div class="flex flex-col gap-1.5 @2xl:flex-row @2xl:flex-wrap @2xl:justify-center @2xl:gap-2">' + above.join('') + '</div>' + down : '')
          + '<div class="grid grid-cols-1 gap-1.5 @2xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.5fr)_auto_minmax(0,1fr)] @2xl:items-center">'
          + (hears ? hears + across : gap + gap) + box + (sends ? across + sends : gap + gap) + '</div>'
          + (c.kits.length ? down + '<div class="flex flex-col @2xl:flex-row @2xl:justify-center">' + block('Kits loaded', 'Shared modules it loads',
              some(c.kits, k => fileChip('lib/kits/' + k + '.js', ICON.kit, k, ''), 24)) + '</div>' : '')
          + '</div></div>';
      },
      // THE DEMO: the real thing in a frame. A component with a setup runs
      // on the component stage (lib/alpineComponents/demos/index.html), a
      // page of its own, since a component registers with Alpine only while
      // Alpine starts (docs/loader.md, invariant 2) and this app's Alpine
      // started long ago. A component that leads a view has the view itself:
      // the app, framed at that view. At a ref the frame goes through the
      // toss renderer, as every page this tab opens at a ref does.
      // THE DEMOS A COMPONENT HAS, in the order they are offered. On the
      // stage: its written setups, isolated. In place: the address its demos
      // file names as where the app shows it for real (the registry's
      // seen_at), framed with a look link that rings it there
      // (kits/look.js, component:). A view: the app at a view it leads. A
      // piece may have the first two; a component that leads views has those.
      componentDemos(c){
        const out = [];
        if (c.setups) out.push({ key: 'stage', label: 'On the stage', tip: 'its written setups, mounted on the component stage',
          path: 'lib/alpineComponents/demos/index.html', query: 'c=' + encodeURIComponent(c.name), frag: '' });
        if (c.seenAt) {
          const [, path, query = '', frag = ''] = c.seenAt.match(/^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/) || [];
          out.push({ key: 'place', label: 'In place', tip: c.seenAs || 'where the app shows it for real', path, query,
            frag: (frag ? frag + '&' : '') + 'show=component:' + c.names.split(';')[0] });
        }
        if (!c.setups && !c.seenAt) for (const v of c.leads) out.push({ key: 'view:' + v, label: v, tip: 'the app at ?view=' + v,
          path: 'app/index.html', query: 'view=' + encodeURIComponent(v), frag: '' });
        if (!out.length && c.source === 'page') out.push({ key: 'page', label: 'Page', tip: c.path, path: c.path, query: '', frag: '' });
        return out;
      },
      componentDemoPick(c){
        const all = this.componentDemos(c);
        return all.find(d => d.key === this.componentDemoAt[c.path]) || all[0];
      },
      componentDemo(c){
        const all = this.componentDemos(c), at = this.componentDemoPick(c), url = this.componentDemoUrl(at);
        const chip = on => 'badge badge-sm gap-1 shrink-0 ' + (on ? 'badge-neutral' : 'badge-outline hover:border-primary hover:text-primary');
        // THE DEMO IS THE WHOLE PANE: the frame runs to the card's edges and
        // to its foot (componentFrames sizes it), since it is the one thing
        // the pane shows. It was a bordered box inset in the card's padding
        // under a row holding a lone "Open on its own" link (2026-11-12),
        // which read as a nested thing with no name and a control with no
        // row to belong to. The card's head, with Demo marked, is its label.
        // A row above it exists only where there is a choice to make: stage
        // or in place, or which of the views a component leads; there the
        // way out sits at the row's end, except on the stage, whose own
        // header has one.
        // The frame is filled for the card in view only: the strip keeps two
        // cards either side built, and five running pages for one reader is
        // four too many.
        const views = all.every(d => d.key.startsWith('view:'));
        return '<div data-comp-demo class="flex flex-col overflow-hidden">'
          + (all.length > 1 ? '<div class="flex min-w-0 shrink-0 items-center gap-2 border-b border-base-200 px-3.5 py-1.5">'
            + '<span class="shrink-0 text-sm font-semibold text-base-content/60">' + (views ? 'View' : 'Live') + '</span>'
            + '<div class="flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap py-0.5 [scrollbar-width:thin]">'
            + all.map(d => '<button type="button" class="' + chip(d.key === at.key) + '" data-comp-view="' + esc(d.key) + '" data-comp-for="' + esc(c.path) + '" data-title-tip="' + esc(d.tip) + '"' + (d.key === at.key ? ' aria-current="true"' : '') + '>' + esc(d.label) + '</button>').join('') + '</div>'
            + (at.key === 'stage' ? '' : '<a class="flex shrink-0 items-center text-lg text-base-content/50 hover:text-primary" href="' + esc(url) + '" target="_blank" rel="noopener" aria-label="Open this on its own" data-title-tip="Open this on its own"><i class="ph ph-arrow-square-out"></i></a>')
            + '</div>' : '')
          + '<div data-comp-frame="' + esc(url) + '" class="relative min-h-0 flex-1 bg-base-100"></div></div>';
      },
      componentFrames(){
        // With the full-screen deck open, its card is the one in view; the
        // strip's copy under it would run the same page a second time.
        const boxes = [...document.querySelectorAll('[data-comp-frame]')];
        const deck = boxes.some(b => !b.closest('[data-components-root]'));
        for (const box of boxes) {
          const live = box.closest('[data-comp-card]')?.dataset.compCard === this.componentSel
            && (!deck || !box.closest('[data-components-root]'));
          const f = box.querySelector('iframe');
          // The pane is laid over its card's whole body: out to the edges the
          // body's padding holds content back from, and exactly as tall, so
          // the page in the frame scrolls and the card around it does not.
          // Measured, not classed: the padding is the strip's in the card and
          // the deck's in the takeover, and they differ.
          const pane = box.closest('[data-comp-demo]');
          let sc = pane && pane.parentElement;
          while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
          if (pane && sc && sc.clientHeight) {
            pane.style.margin = '0';
            pane.style.height = sc.clientHeight + 'px';
            const a = pane.getBoundingClientRect(), b = sc.getBoundingClientRect();
            const left = a.left - (b.left + sc.clientLeft), top = a.top - (b.top + sc.clientTop) + sc.scrollTop;
            const right = b.left + sc.clientLeft + sc.clientWidth - a.right;
            pane.style.margin = (-top) + 'px ' + (-right) + 'px 0 ' + (-left) + 'px';
            pane.style.marginBottom = -Math.max(0, sc.scrollHeight - sc.clientHeight) + 'px';
          }
          if (live && !f) box.innerHTML = '<iframe src="' + esc(box.dataset.compFrame) + '" title="The component, running" class="absolute inset-0 h-full w-full border-0 bg-base-100"></iframe>';
          else if (!live && f) box.innerHTML = '';
        }
      },
      // After the strip settles: a swipe draws and drops cards as it goes.
      queueComponentFrames(){
        clearTimeout(this._compFrames);
        this._compFrames = setTimeout(() => this.componentFrames(), 250);
      },
      // THE SUMMARY: what the file says it is, then the diagram. It was two
      // panes, and the first repeated the second: its Hosts, Kits and Events
      // rows were the diagram's Mounted by, Loads and Sends blocks without
      // their arrows, and its line of name and length was the diagram's box
      // heading. The sentence, the untested mark and the GitHub link were
      // the only things it alone held; the sentence leads here and the other
      // two sit in the box's heading (owner, 2026-11-13).
      componentOverview(c){
        return '<p class="mb-3 text-base ' + (c.gloss ? '' : 'text-warning/70') + '">'
          + esc(c.gloss || 'gloss unstated: no description property, and no sentence opens the file') + '</p>'
          + this.componentDiagram(c);
      },
      // ── The gallery ──────────────────────────────────────────────────────
      // WHAT A SHOT SAYS ABOUT THE COMPONENT, read off the overlay the shot
      // script writes beside the images (patMarks): the boxes of the
      // elements that mount it, as fractions of the kept image. A sliver is
      // not a sighting: the next card of a strip, its edge just inside.
      componentSeenCount(c){
        const units = new Map((this.patReg?.rows || []).map(u => [u.unit, u]));
        const kind = this.patShot === 'phone' ? 'phone' : 'desk';
        return c.pages.map(id => units.get(id)).filter(u => u && this.patThumb(u, kind) && this.componentBoxes(c, u, kind).length).length
          + (this.componentSight(c, kind) ? 1 : 0);
      },
      // The component photographed where the app shows it, at this width:
      // its image and its box there, or nothing where no such shot holds it.
      componentSight(c, kind){
        const s = this.componentShots?.[c.name]?.[kind === 'phone' ? 'phone' : 'desk'];
        return s && s.file && s.box ? s : null;
      },
      componentBoxes(c, u, kind){
        const mine = c.names.split(';');
        return (this.patMarks?.[u?.unit]?.[kind === 'phone' ? 'phone' : 'desk']?.comps || [])
          .filter(x => mine.includes(x.n) && x.box[2] > 0.05 && x.box[3] > 0.05).map(x => x.box);
      },
      // WHY A PAGE'S SHOT DOES NOT HOLD THE COMPONENT, which is one of three
      // different things (measured on the live pages, 2026-11-12) and reads
      // very differently: the component is on the page and outside what the
      // shot keeps; it is mounted and draws nothing; or it was not on the
      // page when the shot was taken. The shot script says which of the
      // first two (the overlay's `unseen`, node/build/ui-shots.mjs); a name
      // in neither list, with no box, is the third. An overlay written
      // before the script recorded this has no `unseen`, and says only that
      // the component is not in the shot.
      COMPONENT_UNSEEN: [
        { key: 'outside', label: 'Outside the shot', tip: 'on the page, outside the part the shot keeps: a shot is cropped to its view’s pane, and this sits in the app’s header or sidebar around it' },
        { key: 'hidden', label: 'Drawing nothing', tip: 'mounted, with nothing on screen when the shot was taken: a closed menu, or a reader with nothing open' },
        { key: 'absent', label: 'Not mounted', tip: 'not on the page as the shot found it: it opens on a tap, or the page needs an address before it mounts' },
        { key: 'unknown', label: 'Not in the shot', tip: 'the page has a shot and the component is not in it; this shot predates the record of why' },
      ],
      componentWhy(c, u, kind){
        const o = this.patMarks?.[u?.unit]?.[kind === 'phone' ? 'phone' : 'desk'];
        if (!o || !Array.isArray(o.unseen)) return 'unknown';
        const mine = c.names.split(';');
        const hit = o.unseen.find(x => mine.includes(x.n));
        if (hit) return hit.why;
        // A box too thin to count as a sighting: the rest of it is outside.
        return (o.comps || []).some(x => mine.includes(x.n)) ? 'outside' : 'absent';
      },
      // The fact a gallery states under each page's name: how much of the
      // shot the component covers and where in it. Computed, so it is the
      // same sentence for every page and says what the outline shows.
      componentPlace(boxes){
        const x0 = Math.min(...boxes.map(b => b[0])), y0 = Math.min(...boxes.map(b => b[1]));
        const x1 = Math.max(...boxes.map(b => b[0] + b[2])), y1 = Math.max(...boxes.map(b => b[1] + b[3]));
        const w = x1 - x0, h = y1 - y0, cx = x0 + w / 2, cy = y0 + h / 2;
        const share = Math.min(1, boxes.reduce((n, b) => n + b[2] * b[3], 0));
        const pct = share >= 0.995 ? 100 : Math.max(1, Math.round(share * 100));
        const band = h >= 0.9 ? '' : cy < 0.34 ? 'top' : cy < 0.67 ? 'middle' : 'bottom';
        const side = w >= 0.9 ? '' : cx < 0.4 ? 'left' : cx > 0.6 ? 'right' : 'centre';
        const where = !band && !side ? 'all of it' : band && side ? band + ' ' + side : band ? 'across the ' + band : 'down the ' + side;
        return { pct, where, n: boxes.length };
      },
      // THE SHOTS THAT SHOW IT, each with the component outlined and its
      // share of the shot stated; then, by name only, the pages whose shot
      // does not hold it, grouped by why (componentWhy), and the pages with
      // no shot. A shot without the component in it says nothing about the
      // component, and most do not hold it: of the 70 shots these galleries
      // listed on 2026-11-12, five did. The gallery showed all 70 under a
      // heading, "Pages that show it", which was true of the pages and not
      // of the pictures.
      componentGallery(c){
        this.patShotsWanted();
        const units = new Map((this.patReg?.rows || []).map(u => [u.unit, u]));
        const all = c.pages.map(id => units.get(id)).filter(Boolean);
        if (!all.length) return '<p class="text-base text-base-content/50">reading the pages…</p>';
        const kind = this.patShot === 'phone' ? 'phone' : 'desk';
        const shot = all.filter(u => this.patThumb(u, kind)), bare = all.filter(u => !this.patThumb(u, kind));
        const seen = shot.filter(u => this.componentBoxes(c, u, kind).length), unseen = shot.filter(u => !this.componentBoxes(c, u, kind).length);
        const link = u => '<a class="min-w-0 truncate font-medium hover:text-primary" href="' + esc(this.patAddr(u)) + '">' + esc(u.label || u.unit) + '</a>';
        const sight = this.componentSight(c, kind);
        const fact = u => factOf(this.componentBoxes(c, u, kind));
        const factOf = boxes => {
          const f = this.componentPlace(boxes);
          return '<span class="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-base-content/60" data-title-tip="its own element covers ' + f.pct + '% of this shot'
            + (f.n > 1 ? ', in ' + f.n + ' places' : '') + ': ' + f.where + '"><span class="h-3 w-4 rounded-sm border-2 border-emerald-600"></span>'
            + '<span class="tabular-nums">' + f.pct + '%</span><span>' + esc(f.where) + '</span></span>';
        };
        // A group of pages by name: one short label and its chips.
        const named = (label, tip, list) => list.length
          ? '<div class="mt-3 first:mt-0"><div class="mb-1.5 text-sm font-semibold text-base-content/60" data-title-tip="' + esc(tip) + '">' + esc(label)
            + ' <span class="font-normal tabular-nums">' + list.length + '</span></div><div class="flex flex-wrap gap-1.5">'
            + list.map(u => '<a class="badge badge-outline hover:border-primary hover:text-primary" href="' + esc(this.patAddr(u)) + '">' + esc(u.label || u.unit) + '</a>').join('') + '</div></div>' : '';
        // ONE PAGE AT A TIME, down the card. Each page's name is a sticky
        // caption over its own shot, so the name of the page in view holds
        // at the top of the card while its shot scrolls under it. The
        // caption runs the card's full width (the negative margin undoes the
        // body's padding) and sticks at -top-3 for the same padding above,
        // or a strip of the shot shows over it.
        // FIRST, THE COMPONENT WHERE THE APP SHOWS IT: a picture taken at the
        // address its demos file names, the whole window kept and whatever
        // hides it opened first (node/build/component-shots.mjs), so a piece
        // of the shell or a menu has one picture that holds it. Then the
        // page shots that happen to hold it.
        const place = this.componentDemos(c).find(d => d.key === 'place');
        const b = sight && sight.box;
        const figs = (sight ? [{
            name: '<a class="min-w-0 truncate font-medium hover:text-primary" href="' + esc(place ? this.componentDemoUrl(place) : '#') + '" target="_blank" rel="noopener">' + esc(c.seenAs || 'Where the app shows it') + '</a>',
            fact: factOf([b]),
            img: this.patBlobs['component|' + sight.file] || '',
            marks: '<span class="pointer-events-none absolute rounded-sm border-2 border-emerald-600" style="' + this.boxStyle(b) + '"></span>',
          }] : []).concat(seen.map(u => ({ name: link(u), fact: fact(u), img: this.patThumb(u, kind), marks: this.shotMarks(u, kind, { comp: new Set(c.names.split(';')) }) })));
        return (figs.length ? '<div class="flex flex-col gap-4">' + figs.map((f, i) =>
              '<figure class="m-0 flex min-w-0 flex-col">'
              + '<figcaption class="sticky -top-3 z-10 -mx-3.5 flex min-w-0 items-center gap-2 border-b border-base-200 bg-base-100 px-3.5 py-0.5 text-base">'
              + (figs.length > 1 ? '<span class="shrink-0 font-mono text-sm tabular-nums text-base-content/50">' + (i + 1) + '/' + figs.length + '</span>' : '') + f.name + f.fact + '</figcaption>'
              + '<div class="relative mt-2 ' + (kind === 'phone' ? 'sm:max-w-sm' : '') + '">'
              + '<img src="' + esc(f.img) + '" alt="" loading="lazy" class="block w-full rounded-lg border border-base-300">'
              + f.marks + '</div></figure>').join('') + '</div>' : '')
          + '<div class="' + (figs.length ? 'mt-4' : '') + '">'
          + this.COMPONENT_UNSEEN.map(g => named(g.label, g.tip, unseen.filter(u => this.componentWhy(c, u, kind) === g.key))).join('')
          + named('No shot', 'no shot of the page has been taken at this width', bare) + '</div>';
      },
      // WHAT A PATTERN, A PART OR AN EVENT IS, where the reader asked: a panel
      // beside the chip, built from the row that defines it. A pattern is a
      // row of data/ui-units/codes.csv and a part a row of parts.csv; neither
      // has a page of its own, and the Patterns tab cannot be opened at one
      // row, so the row itself is what there is to show, with a way on to
      // the tab and to the file. An event's panel lists the components at
      // its other end, each a way to that component's card.
      componentDefBody(kind, key, c){
        const reg = this.componentsReg || [], codes = (this.patReg?.codes || []).filter(x => x.axis === 'body');
        const parts = new Map((this.patReg?.parts || []).map(x => [x.part, x]));
        const tag = 'inline-flex items-center gap-1 rounded border px-1.5 pt-0 pb-1 text-sm ';
        const grey = tag + 'border-base-300 bg-base-200/70 text-base-content/80';
        const file = f => '<a class="inline-flex items-center gap-1 text-base-content/60 hover:text-primary" target="_blank" rel="noopener" href="'
          + esc(window.RepoAddress.github.blob(this.hub(), useRef() || 'main', f)) + '" data-peek="' + esc(this.peek(f) || '') + '"><i class="ph ph-table"></i>' + esc(f.split('/').pop()) + '</a>';
        const head = (icon, name, code) => '<div class="flex items-baseline gap-2"><i class="ph ' + icon + ' self-center text-lg"></i><span class="text-base font-semibold">' + esc(name)
          + '</span>' + (code && code !== name ? '<code class="font-mono text-sm text-base-content/50">' + esc(code) + '</code>' : '') + '</div>';
        const foot = inner => '<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-base-200 pt-2 text-sm">' + inner + '</div>';
        if (kind === 'pattern') {
          const d = codes.find(x => x.code === key);
          if (!d) return head('ph-squares-four text-violet-600', key) + '<p class="mt-1 text-warning/80">No row in codes.csv defines this pattern.</p>' + foot(file('data/ui-units/codes.csv'));
          const own = String(d.parts || '').split(';').filter(Boolean).map(x => x.replace(/\?$/, ''));
          const pages = (this.patReg?.rows || []).filter(u => u.body === key).length;
          return head((d.icon || 'ph-squares-four') + ' text-violet-600', d.name, d.code)
            + '<p class="mt-1">' + esc(d.gloss) + '</p>'
            + (d.test ? '<p class="mt-1 text-base-content/70">' + esc(d.test) + '</p>' : '')
            + (d.not_to_confuse ? '<p class="mt-1 text-base-content/70">Not ' + esc(d.not_to_confuse) + '</p>' : '')
            + (own.length ? '<div class="mt-2 flex flex-wrap gap-1">' + own.map(t => '<button type="button" data-comp-def="part:' + esc(t) + '" class="' + grey + ' hover:bg-base-300">' + esc(parts.get(t)?.name || t) + '</button>').join('') + '</div>' : '')
            + foot('<a class="inline-flex items-center gap-1 text-primary" href="?view=map&tab=patterns"><i class="ph ph-arrow-right"></i>' + esc(this.plural(pages, 'page')) + ' in Patterns</a>' + file('data/ui-units/codes.csv'));
        }
        if (kind === 'part') {
          const d = parts.get(key);
          const inPat = codes.filter(x => String(x.parts || '').split(';').map(t => t.replace(/\?$/, '')).includes(key));
          return head('ph-bounding-box text-base-content/60', d?.name || key, key)
            + (d ? '<p class="mt-1">' + esc(d.gloss) + '</p>' : '<p class="mt-1 text-warning/80">No row in parts.csv defines this part.</p>')
            + (inPat.length ? '<div class="mt-2 flex flex-wrap gap-1">' + inPat.map(x => '<button type="button" data-comp-def="pattern:' + esc(x.code) + '" class="' + tag
              + 'border-violet-600/30 bg-violet-500/10 hover:bg-violet-500/20"><i class="ph ph-squares-four text-violet-600"></i>' + esc(x.name) + '</button>').join('') + '</div>' : '')
            + foot(file('data/ui-units/parts.csv'));
        }
        const go = x => '<button type="button" data-comp-go="' + esc(x.path) + '" class="' + tag + 'border-emerald-600/30 bg-emerald-500/10 hover:bg-emerald-500/20"><i class="ph ph-puzzle-piece text-emerald-600"></i>' + esc(x.name) + '</button>';
        const side = (label, list) => '<div class="mt-2 flex items-baseline gap-2"><span class="w-16 shrink-0 text-sm font-semibold text-base-content/60">' + label + '</span><div class="flex flex-wrap gap-1">'
          + (list.length ? list.map(go).join('') : '<span class="text-base-content/50">no component</span>') + '</div></div>';
        return head('ph-lightning text-amber-600', key)
          + side('Sent by', reg.filter(x => x.events.includes(key))) + side('Heard by', reg.filter(x => x.hears.includes(key)));
      },
      async componentDef(anchor, root){
        // A second tap on the chip that opened it puts it away; a hover open
        // (no root) is left for the tap to keep.
        if (root && this._compDef?.anchor === anchor && this._compDef.tapped) return this.componentDefClose();
        const [kind, ...rest] = anchor.dataset.compDef.split(':'), key = rest.join(':');
        if (!window.PanelTip) await gh.load('kits/panel-tip.js');
        // Measured before the open panel goes: the anchor may be a chip in it.
        const prior = this._compDef?.el.contains(anchor) ? this._compDef.el.getBoundingClientRect() : null;
        const r = prior ? { left: prior.left, top: prior.top - 6, bottom: prior.top - 6 } : anchor.getBoundingClientRect();
        this.componentDefClose();
        const el = document.createElement('div');
        const w = Math.min(380, innerWidth - 16);
        el.dataset.compDefPanel = '';
        el.className = 'fixed z-[90] overflow-y-auto rounded-lg border border-base-300 bg-base-100 p-3 text-sm shadow-xl';
        el.style.cssText = 'width:' + w + 'px;left:' + Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px;top:' + (r.bottom + 6) + 'px;max-height:' + Math.min(innerHeight - 16, 420) + 'px';
        // Opened by hover where there is one, and leaving closes it. A touch
        // screen has no leave: a press outside, Escape or a second tap does.
        el.innerHTML = '<div class="relative">' + this.componentDefBody(kind, key) + '</div>';
        document.body.appendChild(el);
        const h = el.offsetHeight;
        if (r.bottom + 6 + h > innerHeight - 8) el.style.top = Math.max(8, r.top - 6 - h >= 8 ? r.top - 6 - h : innerHeight - 8 - h) + 'px';
        // A chip inside the panel opens the next definition in its place, and
        // a component named there goes to that component's card.
        el.addEventListener('click', e => {
          const next = e.target.closest('[data-comp-def]'), to = e.target.closest('[data-comp-go]');
          if (next) { e.stopPropagation(); this.componentDef(next, root); }
          else if (to) { this.componentDefClose(); COMP_SWIPER.get(document.querySelector('[data-components-root]'))?.pick(to.dataset.compGo); }
        });
        this._compDef = { el, anchor, tapped: !!root, wire: window.PanelTip.wire(el, { onClose: () => this.componentDefClose(), except: ['[data-comp-def]', '[data-comp-pages]'], label: 'component-def' }) };
      },
      componentPagesBody(c){
        const { held, holding } = this.componentPageSplit(c);
        const link = u => '<a href="' + esc(this.componentPageHref(u)) + '" class="badge badge-outline hover:border-primary hover:text-primary">'
          + esc(u.label || u.unit) + '</a>';
        const section = (heading, sub, list, groupFn) => {
          if (!list.length) return '';
          let inner = '';
          if (list.length > 12 && groupFn) {
            const groups = new Map();
            for (const u of list) {
              const g = groupFn(u);
              if (!groups.has(g)) groups.set(g, []);
              groups.get(g).push(u);
            }
            inner = [...groups.entries()].map(([g, items]) => '<div class="mt-1.5">'
              + '<div class="mb-1 text-xs uppercase tracking-wide text-base-content/50">' + esc(g) + ' <span class="tabular-nums">(' + items.length + ')</span></div>'
              + '<div class="flex flex-wrap gap-1">' + items.map(link).join('') + '</div></div>').join('');
          } else {
            inner = '<div class="mt-1.5 flex flex-wrap gap-1">' + list.map(link).join('') + '</div>';
          }
          return '<div class="mt-2.5 first:mt-0">'
            + '<div class="flex items-baseline gap-1.5"><i class="ph ph-browsers text-base-content/60 self-center"></i>'
            + '<span class="font-semibold">' + esc(heading) + '</span>'
            + '<span class="text-xs tabular-nums text-base-content/50">' + list.length + '</span></div>'
            + '<p class="text-xs text-base-content/55">' + esc(sub) + '</p>'
            + inner + '</div>';
        };
        return section('Pages held by ' + c.name, 'Draws these pages', held,
          u => (u.view ? u.view[0].toUpperCase() + u.view.slice(1) : 'Pages'))
          + section('Pages holding ' + c.name, 'Mounted inside these pages', holding,
            u => u.kind === 'page' ? 'Standalone pages' : 'App views');
      },
      async componentPages(anchor, c){
        const comp = c || (this.componentsReg || []).find(x => x.path === anchor?.dataset?.compPages);
        if (!comp) return;
        if (c && this._compDef?.anchor === anchor && this._compDef.tapped) return this.componentDefClose();
        if (!window.PanelTip) await gh.load('kits/panel-tip.js');
        const r = anchor.getBoundingClientRect();
        this.componentDefClose();
        const el = document.createElement('div');
        const w = Math.min(400, innerWidth - 16);
        el.dataset.compDefPanel = '';
        el.className = 'fixed z-[90] overflow-y-auto rounded-lg border border-base-300 bg-base-100 p-3 text-sm shadow-xl';
        el.style.cssText = 'width:' + w + 'px;left:' + Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px;top:' + (r.bottom + 6) + 'px;max-height:' + Math.min(innerHeight - 16, 420) + 'px';
        el.innerHTML = '<div class="relative">' + this.componentPagesBody(comp) + '</div>';
        document.body.appendChild(el);
        const h = el.offsetHeight;
        if (r.bottom + 6 + h > innerHeight - 8) el.style.top = Math.max(8, r.top - 6 - h >= 8 ? r.top - 6 - h : innerHeight - 8 - h) + 'px';
        el.addEventListener('click', e => { if (e.target.closest('a')) this.componentDefClose(); });
        this._compDef = { el, anchor, tapped: !!c, wire: window.PanelTip.wire(el, { onClose: () => this.componentDefClose(), except: ['[data-comp-def]', '[data-comp-pages]'], label: 'component-pages' }) };
      },
      // HOVER OPENS IT, as a tooltip would, and it stays while the pointer is
      // on the chip or in the panel, so its chips and links can be reached.
      // One listener for the document: the chips are in the docked card, in
      // the full-screen deck's cards and in the panel itself.
      componentDefHover(){
        if (this._compDefHover || !matchMedia('(hover: hover)').matches) return;
        this._compDefHover = true;
        let opening = null, closing = null;
        document.addEventListener('mouseover', e => {
          const chip = e.target.closest?.('[data-comp-def]');
          const pages = e.target.closest?.('[data-comp-pages]');
          const hit = chip || pages;
          const inPanel = e.target.closest?.('[data-comp-def-panel]');
          if (hit || inPanel) { clearTimeout(closing); closing = null; }
          clearTimeout(opening); opening = null;
          if (chip && chip !== this._compDef?.anchor) opening = setTimeout(() => this.componentDef(chip), 220);
          else if (pages && pages !== this._compDef?.anchor) opening = setTimeout(() => this.componentPages(pages), 220);
          else if (!hit && !inPanel && this._compDef && !closing) closing = setTimeout(() => { closing = null; this.componentDefClose(); }, 260);
        });
      },
      componentDefClose(){
        const d = this._compDef;
        if (!d) return;
        this._compDef = null;
        d.wire?.detach?.();
        d.el.remove();
      },
      componentClick(e, root){
        const def = e.target.closest?.('[data-comp-def]');
        if (def) { this.componentDef(def, root); return; }
        const pane = e.target.closest?.('[data-comp-pane]');
        if (pane) { this.componentPane = pane.dataset.compPane; COMP_DECK.get(root)?.redraw?.(); return; }
        const view = e.target.closest?.('[data-comp-view]');
        if (view) {
          this.componentDemoAt = { ...this.componentDemoAt, [view.dataset.compFor]: view.dataset.compView };
          for (const r of document.querySelectorAll('[data-components-root]')) COMP_DECK.get(r)?.redraw?.();
          return;
        }
        const go = e.target.closest?.('[data-comp-go]');
        if (go) COMP_SWIPER.get(root)?.pick(go.dataset.compGo);
      },
      get componentPick(){ return String(window.__app?.mapCtx?.component || ''); },
      get componentPickKey(){
        const want = this.componentPick;
        const reg = this.componentsReg;
        if (!want || !reg?.length) return '';
        const hit = reg.find(c => c.path === want || c.name === want || c.names.split(';').includes(want));
        return hit ? hit.path : '';
      },
      revealComponent(){
        if (this.mapTab !== 'components') return;
        const key = this.componentPickKey;
        if (!key || this._compShown === key) return;
        this._compShown = key;
        if (!this.componentRows.some(c => c.path === key)) {
          this.componentKind = '';
          this.componentFilter = '';
        }
        this.componentSel = key;
        this.$nextTick(() => requestAnimationFrame(() => {
          const root = this.$root.querySelector('[data-components-root]');
          const sw = root && COMP_SWIPER.get(root);
          if (sw) { sw.mount(); sw.show(key); }
        }));
      },
      async componentMount(root){
        if (!root || !root.getClientRects().length || !this.componentRows.length) return;
        this.componentDefHover();
        const pick = this.componentPickKey;
        if (pick && this._compShown !== pick && this.componentRows.some(c => c.path === pick)) {
          this._compShown = pick;
          this.componentSel = pick;
        } else if (!this.componentRows.some(c => c.path === this.componentSel)) {
          this.componentSel = this.componentRows[0].path;
        }
        this.paneFit(root, 360);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = COMP_SWIPER.get(root);
        if (had) { had.mount(); this.queueComponentFrames(); return; }
        const byId = id => this.componentRows.find(c => c.path === id) || (this.componentsReg || []).find(c => c.path === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-components-list]'), detail: root.querySelector('[data-components-card]'),
          key: 'row', noun: 'component', dragSplitter: 'map-components', listMax: 'max-h-[24vh]',
          ids: () => this.componentRows.map(c => c.path), sel: () => this.componentSel,
          head: ({ i, n, tight }) => { const c = this.componentRows[i]; return c ? this.componentHead(c, i, n, tight) : ''; },
          body: (id, el) => { const c = byId(id); if (c) el.innerHTML = this.componentCard(c); },
          drawn: () => this.queueComponentFrames(),
          onPick: (id, via) => {
            this.componentSel = id;
            if (via === 'list' || via === 'deck') {
              this._compShown = id;
              window.__app?.setMapCtx?.({ component: byId(id)?.name || '' });
            }
            this.queueComponentFrames();
            const d = COMP_DECK.get(root);
            if (d && via !== 'deck') d.deck.go(this.componentRows.findIndex(c => c.path === id), 'instant');
          },
          deck: () => {
            const rows = this.componentRows;
            const start = Math.max(0, rows.findIndex(c => c.path === this.componentSel));
            // The deck's header is the card's head: it is titled with the
            // component in view and carries that component's pane tabs as
            // its actions, icon alone, as the docked card's head does on a
            // phone. The tabs were a subheader row of worded buttons under a
            // header titled "Components", which spent a row on what the
            // header had room for and named the set, not the card (owner,
            // 2026-11-13).
            const tabs = i => {
              const el = document.createElement('div');
              el.className = 'flex flex-none items-center';
              // Dense, since the deck's header also holds its close button,
              // its mark and its count: at the docked head's spacing a phone
              // had room for two letters of the name.
              el.innerHTML = this.componentTabs(rows[i], 'dense');
              el.onclick = e => { const b = e.target.closest('[data-comp-pane]'); if (b) { this.componentPane = b.dataset.compPane; h?.redraw(); } };
              return el;
            };
            // Declared ahead of the call: open() draws its first cards and
            // reports its first slide before it returns the handle.
            let h = null;
            h = window.swipeDeck.open({
              count: rows.length, start, title: rows[start].name, icon: 'ph-puzzle-piece',
              index: i => ({ title: rows[i].name }),
              actions: [tabs(start)],
              render: (i, el) => { el.innerHTML = this.componentCard(rows[i]); el.onclick = e => this.componentClick(e, el); this.queueComponentFrames(); },
              onSlide: i => { sw.pick(rows[i].path); h?.setTitle(rows[i].name); h?.setActions([tabs(i)]); },
              onClose: () => { COMP_DECK.delete(root); this.queueComponentFrames(); },
            });
            // A pane or a view changed under the open deck: its cards are
            // drawn once and kept, so the ones near the reader are redrawn.
            h.redraw = () => {
              const at = h.deck.active();
              h.setActions([tabs(at)]);
              for (let j = at - 2; j <= at + 2; j++) h.deck.drop(j);
              for (let j = at - 1; j <= at + 1; j++) h.deck.build(j);
              this.queueComponentFrames();
            };
            COMP_DECK.set(root, h);
          },
        });
        COMP_SWIPER.set(root, sw);
        root.addEventListener('click', e => this.componentClick(e, root));
        window.addEventListener('resize', () => { if (this.mapTab === 'components') this.paneFit(root, 360); });
      },
    };
  });
}
if (window.Alpine?.data) registerMapComponents();
else document.addEventListener('alpine:init', registerMapComponents);
(window.__mapParts = window.__mapParts || {}).components = true;
