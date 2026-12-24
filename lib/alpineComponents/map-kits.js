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
      useRef, KITS_MANIFEST, tally, treeOpener, mapToolbar, segBars, swatch,
    } = window.MapUi;

    const KITS_BUILDER = 'node/build/kits-index.mjs';
    const KITS_README = 'lib/kits/README.md';
    const KITS_DEMOS = 'lib/kits/demos/';

    return {
      init() { this.partOpened('kits', this); },

      tabReads() { return this.loadKitsReg(); },

      tabSources({ add }) {
        add(KITS_MANIFEST); add(KITS_BUILDER, 'Builder'); add(KITS_README, 'Reference');
      },

      template: `
          <!-- ── Kits ───────────────────────────────────────────────────────
               The kit shelf. Every column is derived, so the strip carries
               the warning states as counts rather than leaving them to the
               row tone alone. A kit's page opens in-app, as an app view. -->
          <section x-show="mapTab==='kits'">
            ${mapToolbar(`${tally('kit', 'kitTotals.kits')}
                  <button type="button" x-show="kitRows.length"
                          @click="openKitDeck(kitRows[0])"
                          class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                          :data-title-tip="'Read ' + plural(kitRows.length, 'kit') + ' one at a time'">
                    <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>`, `<template x-for="r in kitFilterCounts" :key="r.key">
                    <button type="button" @click="toggleKitFilter(r.key)" :data-title-tip="r.gloss"
                            class="flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors"
                            :class="kitFilter === r.key ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                      <span class="tabular-nums" :class="r.tone === 'badge-warning' ? 'badge badge-sm badge-warning' : 'text-base-content/60'" x-text="r.n"></span>
                      <span class="text-sm" x-text="r.label"></span>
                    </button>
                  </template>
                  <button type="button" x-show="kitFilter" @click="kitFilter = ''"
                          class="text-sm text-base-content/50 hover:text-primary px-2 py-1">show all</button>`)}
            <div data-at="diagram-map-kits-loaders">${treeOpener('map-kits-loaders', 'kitsLoadersHtml', 'kitsLoadersTap')}</div>
            <div x-show="kitsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="kitsErr" class="text-base text-error font-mono" x-text="kitsErr"></div>
            <template x-if="kitsReg">
              <div class="flex flex-col gap-5">

                <!-- Declared a List with named parts (data/ui-units/codebook.md,
                     "Declaring a pattern in markup"); nothing at runtime reads the
                     attributes. The chip strip above is the frame's filter,
                     not part of the list. -->
                <div class="grid grid-cols-1 @4xl:grid-cols-2 gap-x-8 gap-y-1"
                     data-pattern="list" data-part="list">
                  <template x-for="k in kitRows" :key="k.path">
                    <div class="flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-base-200/60 group" data-part="item">
                      <i class="ph mt-1 shrink-0" data-part="meta"
                         :class="k.boot ? 'ph-lightning text-info' : 'ph-toolbox text-base-content/40'"
                         :data-title-tip="k.boot ? 'loaded on every chain-boot page' : 'loaded by the pages that ask for it'"></i>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <button type="button" class="text-base font-medium hover:text-primary text-left"
                                  :data-title-tip="'Read ' + k.path + ' here'" data-part="title"
                                  @click="openKitDeck(k)" x-text="k.name"></button>
                          <code class="font-mono text-sm" data-part="meta" :class="k.namespace ? 'text-base-content/50' : 'text-warning/70'"
                                :data-title-tip="k.namespace ? 'window.' + k.namespace : 'no window.<name> assignment found: nothing can reach it by name'"
                                x-text="k.namespace ? 'window.' + k.namespace : 'no namespace'"></code>
                          <a x-show="k.demo" :href="kitDemoHref(k)" data-part="links"
                             class="text-success hover:text-primary" :aria-label="'Run ' + k.name"
                             :data-title-tip="'Open ' + kitDemoPath(k) + ' as an app view'">
                            <i class="ph ph-play"></i></a>
                          <!-- Loads and lines as marks: an arrow in for the files that load
                               the kit, a list for the file's length; the tips say each. -->
                          <span class="inline-flex items-center gap-1 text-sm tabular-nums" data-part="meta" :class="k.users ? 'text-base-content/40' : 'text-warning/70'"
                                :data-title-tip="k.users ? k.users + ' file(s) under lib/, pages/ or app/ load it' : 'nothing under lib/, pages/ or app/ loads it'"
                                ><i class="ph ph-arrow-line-down"></i><span x-text="k.users || 0"></span></span>
                          <span x-show="!k.tested" class="text-sm text-warning/70" data-part="meta" data-title-tip="no file under node/test/ names it">untested</span>
                          <span class="inline-flex items-center gap-1 text-sm text-base-content/30 tabular-nums" data-part="meta"
                                :data-title-tip="(+k.lines).toLocaleString() + ' lines'"><i class="ph ph-list"></i><span x-text="(+k.lines).toLocaleString()"></span></span>
                        </div>
                        <p class="text-base" data-part="summary" :class="k.gloss ? 'text-base-content/60' : 'text-warning/70'"
                           x-text="k.gloss || 'gloss unstated: the header comment does not open with a sentence'"></p>
                      </div>
                      <a x-blob="peek(k.path)" data-title-tip="Open on GitHub" data-part="actions"
                         class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0 mt-1">
                        <i class="ph ph-github-logo"></i></a>
                    </div>
                  </template>
                </div>
                <p x-show="!kitRows.length" class="text-sm text-base-content/40">No kit matches the current filter.</p>
              </div>
            </template>
          </section>
      `,

      kitsReg: null,
      kitsLoading: false,
      kitsErr: '',
      kitFilter: '',
      // Kits (map-kits-loaders): a bar per folder that loads kits, as long as
      // the kits a file there loads, from `used_by`; a kit loaded from two
      // folders counts in both. Split by `boot`. The last row is the kits
      // nothing loads.
      kitLoaderOf(path){ const p = String(path).split('/'); return p[0] === 'lib' && p.length > 2 ? p[0] + '/' + p[1] + '/' : p.length > 1 ? p[0] + '/' : p[0]; },
      kitLoaders(k){ return [...new Set(String(k.used_by || '').split(';').filter(Boolean).map(f => this.kitLoaderOf(f)))]; },
      get kitsLoadersHtml(){
        const kits = this.kitsReg?.kits || [];
        if (!kits.length) return '';
        const folders = [...new Set(kits.flatMap(k => this.kitLoaders(k)))];
        const row = (label, key, hit) => ({ label, tip: label, total: hit.length, segs: [true, false].map(b => ({ b, n: hit.filter(k => k.boot === b).length })).filter(g => g.n)
          .map(g => ({ key: key + '|' + (g.b ? 'boot' : 'rest'), n: g.n, tone: g.b ? 'bg-primary' : 'bg-primary/40', aria: g.n + (g.b ? ' boot kits, ' : ' other kits, ') + label })) });
        const rows = folders.map(f => row(f, f, kits.filter(k => this.kitLoaders(k).includes(f)))).sort((a, b) => b.total - a.total);
        const none = kits.filter(k => !k.users);
        if (none.length) rows.push(row('nothing loads it', '', none));
        const boot = this.kitFilterCounts.find(d => d.key === 'boot');
        return segBars({ rows, label: 'Kits by the folder that loads them, split by boot',
          legend: swatch('bg-primary', 'boot', kits.filter(k => k.boot).length, boot?.gloss || '') + swatch('bg-primary/40', 'not boot', kits.filter(k => !k.boot).length)
            + `<span class="text-base-content/60">kits, by the folder that loads them</span>` });
      },
      kitsLoadersTap(e){
        const el = e.target.closest?.('[data-node]'), k = el?.getAttribute('data-node');
        if (k == null) return;
        const [folder, part] = k.split('|'), kits = this.kitsReg?.kits || [];
        const hit = kits.filter(x => (folder ? this.kitLoaders(x).includes(folder) : !x.users) && x.boot === (part === 'boot'));
        this.showNodeTip(el, { key: k, title: folder || 'Nothing loads it', icon: 'ph-package',
          lines: [this.plural(hit.length, 'kit') + (part === 'boot' ? ', loaded at boot' : ', not loaded at boot'), hit.map(x => x.name).join(', ')] });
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
          { key: 'boot', label: 'boot', gloss: 'gh-boot.js loads it on every chain-boot page: part of what a page pays to start', hit: k => k.boot },
          { key: 'demo', label: 'runs on a page', gloss: 'a page under lib/kits/demos/ shows it running', hit: k => k.demo },
          { key: 'unloaded', label: 'nothing loads it', tone: 'badge-warning', gloss: 'no file under lib/, pages/ or app/ names its load path', hit: k => !k.users },
          { key: 'unnamed', label: 'no gloss', tone: 'badge-warning', gloss: 'the header comment does not open with a sentence, so the tab has nothing to say for it', hit: k => !k.gloss },
          { key: 'untested', label: 'untested', tone: 'badge-warning', gloss: 'no file under node/test/ names it', hit: k => !k.tested },
        ];
        return defs.map(d => ({ ...d, n: rows.filter(d.hit).length })).filter(d => d.n);
      },
      kitHit(k){
        const d = this.kitFilterCounts.find(x => x.key === this.kitFilter);
        return !d || d.hit(k);
      },
      get kitRows(){ return (this.kitsReg?.kits || []).filter(k => this.kitHit(k)); },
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
      openKitDeck(k){
        const files = this.kitRows;
        return this.openFileDeck(files, files.findIndex(f => f.path === k.path), {
          icon: 'ph-toolbox', key: 'kits:' + this.kitFilter,
          label: (x) => ({ title: x.name, subtitle: x.gloss || '' }),
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapKits();
else document.addEventListener('alpine:init', registerMapKits);
(window.__mapParts = window.__mapParts || {}).kits = true;
