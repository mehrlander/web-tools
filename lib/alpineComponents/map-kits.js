// map-kits.js: the Map's Kits tab (map.js, MAP_PARTS), in a file of its own.
// docs/kits.csv, one row per file in lib/kits/: the namespace it registers,
// what loads it, and its demo.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapKits() {
  Alpine.data('mapKits', function () {
    const {
      KITS_MANIFEST, esc, tally, treeOpener, mapToolbar, mapChip, mapChipOn, mapChipOff, segBars, swatch,
    } = window.MapUi;

    const KITS_BUILDER = 'node/build/kits-index.mjs';
    const KITS_README = 'lib/kits/README.md';
    const KITS_DEMOS = 'lib/kits/demos/';

    return {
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
                  ${tally('kit', 'kitRows.length', 'kitsReg?.kits.length')}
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
                    <i class="ph shrink-0" data-part="meta" :class="k.boot ? 'ph-lightning text-info' : k.when === 'app' ? 'ph-lightning text-base-content/40' : 'ph-toolbox text-base-content/40'"
                       :data-title-tip="'Loaded ' + KIT_WHEN[k.when].words" aria-hidden="true"></i>
                    <span class="min-w-0 flex-1 truncate text-base" data-part="title"><span class="font-medium" x-text="k.name"></span>
                      <span class="text-base-content/60 max-sm:hidden" x-text="k.gloss"></span></span>
                    <span x-show="!k.tested" class="badge badge-sm badge-warning shrink-0" data-part="meta">untested</span>
                    <a :class="!k.demo && 'invisible'" :href="k.demo ? kitDemoHref(k) : null" @click.stop :aria-label="'Run the ' + k.name + ' demo'" data-title-tip="Run the demo"
                       class="shrink-0 cursor-pointer text-base-content/50 hover:text-primary" data-part="links"><i class="ph ph-play"></i></a>
                    <span class="w-24 shrink-0 inline-flex items-center justify-end gap-1 text-sm tabular-nums" data-part="meta" :class="k.users ? 'text-base-content/60' : 'text-warning'"
                          :data-title-tip="k.users ? 'Loaded by ' + plural(k.users, 'file') : 'Nothing loads it'"><span x-text="'loaded by ' + k.users"></span></span>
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
      kitLoader: '',          // a pressed bar: `<folder>|<boot>`, folder '' for none, boot '' for the whole row
      kitBars: false,         // on a phone, whether the bars stand under their legend
      // When a kit loads (`boot`): on every chain-boot page, each time the app
      // opens, or when something asks for it.
      KIT_WHEN: {
        yes: { words: 'on every page', name: 'On every page', tone: 'bg-primary' },
        app: { words: 'when the app opens', name: 'When the app opens', tone: 'bg-primary/65' },
        no: { words: 'on request', name: 'On request', tone: 'bg-primary/30' },
      },
      // Kits (map-kits-loaders): a bar per folder that loads kits, as long as
      // the kits a file there loads, from `used_by`; a kit loaded from two
      // folders counts in both. A kit's demo page is left out: the play mark
      // shows it, and it says nothing of who needs the kit. Split by `boot`. The last row is the kits
      // nothing loads. It draws the kits the search and the pill leave, and a
      // pressed segment narrows the list to its kits, a pressed label to its
      // folder's. A phone shows the legend, and its first words draw the bars.
      kitLoaderOf(path){ const p = String(path).split('/'); return p[0] === 'lib' && p.length > 2 ? p[0] + '/' + p[1] + '/' : p.length > 1 ? p[0] + '/' : p[0]; },
      kitLoaders(k){ return [...new Set(k.loaders.map(f => this.kitLoaderOf(f)))]; },
      kitFolderName(f){ return ({ 'lib/alpineComponents/': 'Components', 'lib/kits/': 'Other kits', 'pages/': 'Pages', 'app/': 'App shell', 'lib/': 'Loader', 'docs/': 'Prototypes' })[f] || f; },
      kitInPart(k, part){
        const [folder, kind] = part.split('|');
        return (folder ? this.kitLoaders(k).includes(folder) : !k.users) && (!kind || k.when === kind);
      },
      get kitLoaderWords(){
        const [folder, kind] = this.kitLoader.split('|');
        return (folder ? 'Loaded by ' + this.kitFolderName(folder) : 'Nothing loads it') + (kind ? ', ' + this.KIT_WHEN[kind].words : '');
      },
      get kitsLoadersHtml(){
        const kits = this.kitFound;
        if (!kits.length) return '';
        const folders = [...new Set(kits.flatMap(k => this.kitLoaders(k)))];
        const row = (label, folder, hit) => ({ key: folder + '|', on: this.kitLoader === folder + '|', label, tip: folder, total: hit.length, segs: Object.entries(this.KIT_WHEN).map(([b, w]) => ({ key: folder + '|' + b, w, n: hit.filter(k => k.when === b).length })).filter(g => g.n)
          .map(g => ({ key: g.key, n: g.n, tone: g.w.tone + (g.key === this.kitLoader ? ' ring-2 ring-[var(--color-primary)] ring-offset-1' : ''), aria: this.plural(g.n, 'kit') + ' loaded ' + g.w.words + ', ' + label })) });
        const rows = folders.map(f => row(this.kitFolderName(f), f, kits.filter(k => this.kitLoaders(k).includes(f)))).sort((a, b) => b.total - a.total);
        const none = kits.filter(k => !k.users);
        if (none.length) rows.push(row('Nothing', '', none));
        return segBars({ rows, label: 'Kits by what loads them, split by when', shut: !this.kitBars,
          legend: '<button type="button" data-kit-bars aria-expanded="' + this.kitBars + '" class="sm:hidden inline-flex min-h-9 items-center gap-1 font-medium cursor-pointer hover:text-primary"><i class="ph ' + (this.kitBars ? 'ph-caret-down' : 'ph-caret-right') + '" aria-hidden="true"></i>Kits loaded by</button><span class="max-sm:hidden font-medium">Kits loaded by</span>' + Object.entries(this.KIT_WHEN).map(([b, w]) => [w, kits.filter(k => k.when === b).length]).filter(([, n]) => n).map(([w, n]) => swatch(w.tone, w.name, n)).join('') });
      },
      kitsLoadersTap(e){
        if (e.target.closest?.('[data-kit-bars]')) { this.kitBars = !this.kitBars; return void this.$nextTick(() => this._stripFit?.()); }
        const k = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (k != null) this.kitLoader = this.kitLoader === k ? '' : k;
      },
      loadKitsReg(){
        return this.readOnce('kitsReg', 'kits', 'Kits registry', async gh => {
          const { text } = await gh.get(KITS_MANIFEST);
          const kits = window.Csv.rows(text).map(k => {
            const loaders = window.Csv.list(k.used_by).filter(f => !f.startsWith(KITS_DEMOS));
            return {
            ...k, lines: +k.lines || 0, loaders, users: loaders.length,
            when: k.boot in this.KIT_WHEN ? k.boot : 'no', boot: k.boot === 'yes', demo: k.demo === 'yes', tested: k.tested === 'yes',
            name: k.path.split('/').pop().replace(/\.js$/, ''),
          }; });
          if (!kits.length) throw new Error('no kit rows');
          window.SourcePeek?.seed(this.peek(KITS_MANIFEST), text);
          return { kits };
        });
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
          { key: 'unloaded', label: 'nothing loads it', tone: 'badge-warning', gloss: 'no file under lib/, pages/, app/ or docs/prototypes/ loads it, its demo aside', hit: k => !k.users },
          { key: 'unnamed', label: 'no gloss', tone: 'badge-warning', gloss: 'the header comment does not open with a sentence, so the tab has nothing to say for it', hit: k => !k.gloss },
          { key: 'untested', label: 'untested', tone: 'badge-warning', gloss: 'no file under node/test/ names it', hit: k => !k.tested },
        ];
        return defs.map(d => ({ ...d, n: rows.filter(d.hit).length })).filter(d => d.n);
      },
      // The kits the search and the pill leave, which the chart draws; the list
      // takes a pressed segment as well.
      get kitFound(){
        const hit = window.hasWords(this.kitQ), pill = this.kitFilter && this.kitFilterCounts.find(x => x.key === this.kitFilter);
        return (this.kitsReg?.kits || []).filter(k => (!pill || pill.hit(k)) && hit(k.name, k.namespace, k.gloss));
      },
      get kitRows(){ return this.kitFound.filter(k => !this.kitLoader || this.kitInPart(k, this.kitLoader)); },
      get kitIds(){ return this.kitRows.map(k => k.path).join(' '); },
      toggleKitFilter(key){ this.kitFilter = this.kitFilter === key ? '' : key; },
      kitDemoHref(k){ return this.hubAppHref(KITS_DEMOS + k.name + '.html', k.name); },
      // One kit: what it is, what it answers to, its demo and source, and the
      // files that load it, by folder.
      kitCard(k, full){
        const file = path => '<a class="link link-hover break-all" target="_blank" rel="noopener" href="' + esc(this.hubUrl(path)) + '" data-peek="' + esc(this.peek(path) || '') + '">' + esc(path.split('/').pop()) + '</a>';
        const by = {};
        for (const f of k.loaders) (by[this.kitLoaderOf(f)] ||= []).push(f);
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-kit-card="' + esc(k.path) + '">' + (full ? '<h2 class="text-xl font-semibold" data-show-deck-title>' + esc(k.name) + '</h2>' : '')
          + '<p' + (k.gloss ? '' : ' class="text-warning"') + '>' + esc(k.gloss || 'Its header comment does not open with a sentence.') + '</p>'
          + '<div class="flex flex-wrap items-center gap-2">'
          + (k.demo ? '<a class="btn btn-sm btn-primary btn-soft" href="' + esc(this.kitDemoHref(k)) + '"><i class="ph ph-play" aria-hidden="true"></i>Run the demo</a>' : '')
          + '<button type="button" class="btn btn-sm" data-kit-source="' + esc(k.path) + '"><i class="ph ph-code" aria-hidden="true"></i>Read the source</button>'
          + '<a class="btn btn-sm btn-ghost" target="_blank" rel="noopener" href="' + esc(this.hubUrl(k.path)) + '"><i class="ph ph-github-logo" aria-hidden="true"></i>GitHub</a></div>'
          + '<dl class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2"><dt class="text-base-content/60">Namespace</dt><dd class="' + (k.namespace ? 'font-mono' : 'text-warning') + ' break-all">' + esc(k.namespace ? 'window.' + k.namespace : 'none') + '</dd>'
          + '<dt class="text-base-content/60">Loaded</dt><dd>' + this.KIT_WHEN[k.when].words + '</dd>'
          + '<dt class="text-base-content/60">Length</dt><dd class="tabular-nums">' + k.lines.toLocaleString() + ' lines</dd>'
          + (Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([f, files]) => '<dt class="text-base-content/60">' + esc(this.kitFolderName(f)) + ' <span class="tabular-nums">' + files.length + '</span></dt><dd class="flex flex-wrap gap-x-3 gap-y-1">' + files.map(file).join('') + '</dd>').join('')
            || '<dt class="text-base-content/60">Loaded by</dt><dd class="text-warning">nothing</dd>')
          + '</dl></article>';
      },
      kitMount(root){
        return this.strip(root, { sel: 'kitSel', rows: () => this.kitRows, id: k => k.path, name: k => ({ title: k.name }), card: (k, el, full) => this.kitCard(k, full),
          drawn: el => { for (const b of el.querySelectorAll('[data-kit-source]')) b.onclick = () => this.openKitDeck({ path: b.dataset.kitSource }); },
          noun: 'kit', splitter: 'map-kits', listMax: 'max-h-[min(30dvh,14rem)]', floor: 480, deck: { title: 'Kits', icon: 'ph-toolbox' } });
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
