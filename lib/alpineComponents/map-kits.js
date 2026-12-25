// map-kits.js: the Map's Kits tab (map.js, MAP_PARTS), in a file of its own.
// docs/kits.csv, one row per file in lib/kits/: the namespace it registers,
// what loads it, and its demo.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapKits() {
  Alpine.data('mapKits', function () {
    const {
      useRef, KITS_MANIFEST, esc, tally, treeOpener, mapToolbar, mapChip, mapChipOn, mapChipOff, segBars, swatch,
    } = window.MapUi;

    const KITS_BUILDER = 'node/build/kits-index.mjs';
    const KITS_README = 'lib/kits/README.md';
    const KITS_DEMOS = 'lib/kits/demos/';
    const KIT_SWIPER = new WeakMap();

    return {
      init() { this.partOpened('kits', this); },

      tabReads() { return this.loadKitsReg(); },

      tabSources({ add }) {
        add(KITS_MANIFEST); add(KITS_BUILDER, 'Builder'); add(KITS_README, 'Reference');
      },

      template: `
          <!-- ── Kits ───────────────────────────────────────────────────────
               The kit shelf as a list beside the picked kit's card. Every
               column is derived, so the strip carries the warning states as
               counts. A kit's demo opens in-app, as an app view. -->
          <section x-show="mapTab==='kits'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow min-w-0 text-base" placeholder="Kits by name, namespace or text"
                           data-find-input x-model="kitQ" data-find-noun="kit" :data-find-count="kitRows.length">
                  </label>
                  ${tally('kit', 'kitRows.length', 'kitTotals.kits')}
                  <button type="button" x-show="kitRows.length"
                          @click="openKitDeck(kitRows[0])"
                          class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                          :data-title-tip="'Read ' + plural(kitRows.length, 'kit') + ' one at a time'">
                    <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>`, `<template x-for="r in kitFilterCounts" :key="r.key">
                    <button type="button" @click="toggleKitFilter(r.key)" :data-title-tip="r.gloss" :aria-pressed="String(kitFilter === r.key)" :data-kit-filter="r.key"
                            class="${mapChip}" :class="kitFilter === r.key ? '${mapChipOn}' : '${mapChipOff}'">
                      <span x-text="r.label"></span>
                      <span class="tabular-nums" :class="r.tone ? 'badge badge-xs badge-warning' : 'opacity-60'" x-text="r.n"></span>
                    </button>
                  </template>
                  <button type="button" x-show="kitLoader" @click="kitLoader = ''" class="${mapChip} ${mapChipOn}" :aria-label="'Stop showing only ' + kitLoaderWords">
                    <span x-text="kitLoaderWords"></span><i class="ph ph-x" aria-hidden="true"></i></button>`)}
            <div data-at="diagram-map-kits-loaders">${treeOpener('map-kits-loaders', 'kitsLoadersHtml', 'kitsLoadersTap')}</div>
            <div x-show="kitsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="kitsErr" class="text-base text-error font-mono" x-text="kitsErr"></div>
            <div class="xl:[--ls-list:42rem]"><div x-show="kitsReg && kitRows.length" data-kits-root data-pattern="linked-swiper" data-at="kit-strip"
                 x-effect="mapTab === 'kits' && kitIds && $nextTick(() => kitMount($el))">
              <div data-kits-list role="listbox" aria-label="Kits" data-slot="list" data-part="list">
                <template x-for="k in kitRows" :key="k.path">
                  <div :data-row="k.path" data-part="item" role="option" :tabindex="k.path === kitSel ? 0 : -1" :aria-selected="String(k.path === kitSel)"
                       class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                    <i class="ph shrink-0" data-part="meta" :class="k.boot ? 'ph-lightning text-info' : 'ph-toolbox text-base-content/40'"
                       :data-title-tip="k.boot ? 'Loaded on every page' : 'Loaded on request'" aria-hidden="true"></i>
                    <span class="min-w-0 flex-1 truncate text-base" data-part="title"><span class="font-medium" x-text="k.name"></span>
                      <span class="text-base-content/60 max-sm:hidden" x-text="k.gloss"></span></span>
                    <span x-show="!k.tested" class="badge badge-sm badge-warning shrink-0" data-part="meta">untested</span>
                    <a :class="!k.demo && 'invisible'" :href="k.demo ? kitDemoHref(k) : null" @click.stop :aria-label="'Run the ' + k.name + ' demo'" data-title-tip="Run the demo"
                       class="shrink-0 cursor-pointer text-base-content/50 hover:text-primary" data-part="links"><i class="ph ph-play"></i></a>
                    <span class="w-11 shrink-0 inline-flex items-center justify-end gap-1 text-sm tabular-nums" data-part="meta" :class="k.users ? 'text-base-content/60' : 'text-warning'"
                          :data-title-tip="k.users ? 'Loaded by ' + plural(k.users, 'file') : 'Nothing loads it'"><i class="ph ph-arrow-line-down" aria-hidden="true"></i><span x-text="k.users"></span></span>
                    <span class="w-20 shrink-0 text-right text-sm tabular-nums text-base-content/60 max-sm:hidden" data-part="meta" x-text="k.lines.toLocaleString() + ' lines'"></span>
                  </div>
                </template>
              </div>
              <div data-kits-card data-part="detail"></div>
            </div></div>
            <p x-show="kitsReg && !kitRows.length" class="text-base text-base-content/50 py-4">No kit matches.</p>
          </section>
      `,

      kitsLoading: false,
      kitsErr: '',
      kitFilter: '',
      kitQ: '',
      kitSel: '',
      kitLoader: '',          // a pressed bar: `<folder>|boot` or `<folder>|rest`, folder '' for none
      // Kits (map-kits-loaders): a bar per folder that loads kits, as long as
      // the kits a file there loads, from `used_by`; a kit loaded from two
      // folders counts in both. Split by `boot`. The last row is the kits
      // nothing loads. It draws the kits the search and the pill leave, and a
      // pressed segment narrows the list to its kits.
      kitLoaderOf(path){ const p = String(path).split('/'); return p[0] === 'lib' && p.length > 2 ? p[0] + '/' + p[1] + '/' : p.length > 1 ? p[0] + '/' : p[0]; },
      kitLoaders(k){ return [...new Set(String(k.used_by || '').split(';').filter(Boolean).map(f => this.kitLoaderOf(f)))]; },
      kitFolderName(f){ return ({ 'lib/alpineComponents/': 'Components', 'lib/kits/': 'Other kits', 'pages/': 'Pages', 'app/': 'App shell', 'lib/': 'Loader' })[f] || f; },
      kitInPart(k, part){
        const [folder, kind] = part.split('|');
        return (folder ? this.kitLoaders(k).includes(folder) : !k.users) && k.boot === (kind === 'boot');
      },
      get kitLoaderWords(){
        const [folder, kind] = this.kitLoader.split('|');
        return (folder ? 'Loaded by ' + this.kitFolderName(folder) : 'Nothing loads it') + ', ' + (kind === 'boot' ? 'on every page' : 'on request');
      },
      get kitsLoadersHtml(){
        const kits = this.kitFound;
        if (!kits.length) return '';
        const folders = [...new Set(kits.flatMap(k => this.kitLoaders(k)))];
        const row = (label, folder, hit) => ({ label, tip: folder, total: hit.length, segs: [true, false].map(b => ({ key: folder + '|' + (b ? 'boot' : 'rest'), b, n: hit.filter(k => k.boot === b).length })).filter(g => g.n)
          .map(g => ({ key: g.key, n: g.n, tone: (g.b ? 'bg-primary' : 'bg-primary/40') + (g.key === this.kitLoader ? ' ring-2 ring-[var(--color-primary)] ring-offset-1' : ''), aria: this.plural(g.n, 'kit') + ' loaded ' + (g.b ? 'on every page, ' : 'on request, ') + label })) });
        const rows = folders.map(f => row(this.kitFolderName(f), f, kits.filter(k => this.kitLoaders(k).includes(f)))).sort((a, b) => b.total - a.total);
        const none = kits.filter(k => !k.users);
        if (none.length) rows.push(row('Nothing', '', none));
        return segBars({ rows, label: 'Kits by what loads them, split by when',
          legend: '<span class="font-medium">Kits loaded by</span>' + swatch('bg-primary', 'On every page', kits.filter(k => k.boot).length) + swatch('bg-primary/40', 'On request', kits.filter(k => !k.boot).length) });
      },
      kitsLoadersTap(e){
        const k = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (k != null) this.kitLoader = this.kitLoader === k ? '' : k;
      },
      async loadKitsReg(){
        if (this.kitsReg || this.kitsLoading) return;
        this.kitsLoading = true;
        this.kitsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(KITS_MANIFEST)).text;
          const kits = window.Csv.rows(raw).map(k => ({
            ...k, lines: +k.lines || 0, users: +k.users || 0,
            boot: k.boot === 'yes', demo: k.demo === 'yes', tested: k.tested === 'yes',
            name: k.path.split('/').pop().replace(/\.js$/, ''),
          }));
          if (!kits.length) throw new Error('no kit rows');
          window.SourcePeek?.seed(this.peek(KITS_MANIFEST), raw);
          this.kitsReg = { kits };
        } catch (e) {
          this.kitsErr = 'Kits registry load failed: ' + (e?.message || e);
        } finally { this.kitsLoading = false; }
      },
      // The filter strip. The first two are facts a reader browses by; the
      // last three are the warning states, counted here so the figure the tab
      // exists to show is on the strip and not only in the row tone, and the
      // only pills that carry a tone.
      get kitFilterCounts(){
        const rows = this.kitsReg?.kits || [];
        const defs = [
          { key: 'boot', label: 'on every page', gloss: 'gh-boot.js loads it on every chain-boot page: part of what a page pays to start', hit: k => k.boot },
          { key: 'demo', label: 'demo', gloss: 'a page under lib/kits/demos/ shows it running', hit: k => k.demo },
          { key: 'unloaded', label: 'nothing loads it', tone: 'badge-warning', gloss: 'no file under lib/, pages/ or app/ loads it', hit: k => !k.users },
          { key: 'unnamed', label: 'no gloss', tone: 'badge-warning', gloss: 'the header comment does not open with a sentence, so the tab has nothing to say for it', hit: k => !k.gloss },
          { key: 'untested', label: 'untested', tone: 'badge-warning', gloss: 'no file under node/test/ names it', hit: k => !k.tested },
        ];
        return defs.map(d => ({ ...d, n: rows.filter(d.hit).length })).filter(d => d.n);
      },
      kitHit(k){
        const d = this.kitFilterCounts.find(x => x.key === this.kitFilter);
        return !d || d.hit(k);
      },
      // The kits the search and the pill leave, which the chart draws; the list
      // takes a pressed segment as well.
      get kitFound(){
        const q = this.kitQ.trim().toLowerCase();
        return (this.kitsReg?.kits || []).filter(k => this.kitHit(k) && (!q || [k.name, k.namespace, k.gloss].some(v => String(v || '').toLowerCase().includes(q))));
      },
      get kitRows(){ return this.kitFound.filter(k => !this.kitLoader || this.kitInPart(k, this.kitLoader)); },
      get kitIds(){ return this.kitRows.map(k => k.path).join(' '); },
      get kitTotals(){
        const rows = this.kitsReg?.kits || [];
        return {
          kits: rows.length,
          demos: rows.filter(k => k.demo).length,
          boot: rows.filter(k => k.boot).length,
          lines: rows.reduce((n, k) => n + k.lines, 0),
        };
      },
      toggleKitFilter(key){ this.kitFilter = this.kitFilter === key ? '' : key; },
      kitDemoPath(k){ return KITS_DEMOS + k.name + '.html'; },
      // The demo opens as an APP VIEW of this app rather than as a bare page:
      // the frame stack then reads app over renderer over page in the FAB's
      // layer strip, and every take the drawer offers aims at the demo. The
      // same door a promoted page gets; a kit demo is one this repo promotes.
      kitDemoHref(k){
        const p = new URLSearchParams({ view: 'app', appRepo: this.hub(), appPath: this.kitDemoPath(k), appLabel: k.name });
        const ref = useRef();
        if (ref && ref !== 'main') p.set('appRef', ref);
        return '?' + p.toString();
      },
      // One kit: what it is, what it answers to, its demo and source, and the
      // files that load it, by folder.
      kitCard(k){
        const file = path => '<a class="link link-hover break-all" target="_blank" rel="noopener" href="' + esc(window.RepoAddress.github.blob(this.hub(), useRef() || 'main', path)) + '" data-peek="' + esc(this.peek(path) || '') + '">' + esc(path.split('/').pop()) + '</a>';
        const by = {};
        for (const f of String(k.used_by || '').split(';').filter(Boolean)) (by[this.kitLoaderOf(f)] ||= []).push(f);
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-kit-card="' + esc(k.path) + '">'
          + '<p' + (k.gloss ? '' : ' class="text-warning"') + '>' + esc(k.gloss || 'Its header comment does not open with a sentence.') + '</p>'
          + '<div class="flex flex-wrap items-center gap-2">'
          + (k.demo ? '<a class="btn btn-sm btn-primary btn-soft" href="' + esc(this.kitDemoHref(k)) + '"><i class="ph ph-play" aria-hidden="true"></i>Run the demo</a>' : '')
          + '<button type="button" class="btn btn-sm" data-kit-source="' + esc(k.path) + '"><i class="ph ph-code" aria-hidden="true"></i>Read the source</button>'
          + '<a class="btn btn-sm btn-ghost" target="_blank" rel="noopener" href="' + esc(window.RepoAddress.github.blob(this.hub(), useRef() || 'main', k.path)) + '"><i class="ph ph-github-logo" aria-hidden="true"></i>GitHub</a></div>'
          + '<dl class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2"><dt class="text-base-content/60">Namespace</dt><dd class="' + (k.namespace ? 'font-mono' : 'text-warning') + ' break-all">' + esc(k.namespace ? 'window.' + k.namespace : 'none') + '</dd>'
          + '<dt class="text-base-content/60">Loaded</dt><dd>' + (k.boot ? 'on every page' : 'on request') + '</dd>'
          + '<dt class="text-base-content/60">Length</dt><dd class="tabular-nums">' + k.lines.toLocaleString() + ' lines</dd>'
          + (Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([f, files]) => '<dt class="text-base-content/60">' + esc(this.kitFolderName(f)) + ' <span class="tabular-nums">' + files.length + '</span></dt><dd class="flex flex-wrap gap-x-3 gap-y-1">' + files.map(file).join('') + '</dd>').join('')
            || '<dt class="text-base-content/60">Loaded by</dt><dd class="text-warning">nothing</dd>')
          + '</dl></article>';
      },
      async kitMount(root){
        const rows = this.kitRows;
        if (!root || !rows.length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        if (!rows.some(k => k.path === this.kitSel)) this.kitSel = rows[0].path;
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = KIT_SWIPER.get(root);
        if (had) return void had.mount();
        const byId = id => this.kitRows.find(k => k.path === id);
        KIT_SWIPER.set(root, window.linkedSwiper.attach({
          root, list: root.querySelector('[data-kits-list]'), detail: root.querySelector('[data-kits-card]'),
          key: 'row', noun: 'kit', dragSplitter: 'map-kits', listMax: 'max-h-[min(30dvh,14rem)]',
          ids: () => this.kitRows.map(k => k.path), sel: () => this.kitSel,
          name: id => ({ title: byId(id)?.name || '' }), body: id => byId(id) ? this.kitCard(byId(id)) : '',
          drawn: el => { for (const b of el.querySelectorAll('[data-kit-source]')) b.onclick = () => this.openKitDeck(byId(b.dataset.kitSource)); },
          onPick: id => { this.kitSel = id; }, deck: () => this.openKitDeck(byId(this.kitSel)),
        }));
        window.addEventListener('resize', () => { if (this.mapTab === 'kits') this.paneFit(root, 320); });
      },
      openKitDeck(k){
        const files = this.kitRows;
        return this.openFileDeck(files, files.findIndex(f => f.path === k.path), {
          icon: 'ph-toolbox', key: 'kits:' + [this.kitFilter, this.kitLoader, this.kitQ].join('|'),
          label: (x) => ({ title: x.name, subtitle: x.gloss || '' }),
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapKits();
else document.addEventListener('alpine:init', registerMapKits);
(window.__mapParts = window.__mapParts || {}).kits = true;
