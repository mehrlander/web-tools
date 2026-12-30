// map-glossary.js: Glossary, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// docs/glossary/: the terms of art in the estate's prose, their senses and
// how often each is used.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapGlossary() {
  Alpine.data('mapGlossary', function () {
    const {
      tally, selRef, treeOpener, mapToolbar, mapChip, mapChipOn, mapChipOff, mapChipNone,
    } = window.MapUi;

    const GLOSSARY = { terms: 'docs/glossary/terms.csv', senses: 'docs/glossary/senses.csv',
                       stats: 'docs/glossary/stats.csv', format: 'docs/glossary/README.md' };

    return {
      tabReads() { return this.loadGlossary(); },

      tabSources({ add }) {
        add(GLOSSARY.terms, 'Terms'); add(GLOSSARY.senses, 'Senses');
        add(GLOSSARY.stats, 'Measurement'); add('python/glossary-stats.py', 'Builder');
        add(GLOSSARY.format, 'Format');
      },

      template: `
          <section x-show="mapTab==='glossary'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Terms by word or meaning" data-find-input x-model="glossQ" data-find-noun="term" :data-find-count="glossRows.length">
                  </label>
                  <select class="select select-sm select-bordered w-auto" x-model="glossSort" aria-label="Order terms by">
                    <option value="term">A to Z</option>
                    <option value="importance">Importance</option>
                    <option value="uses">Uses</option>
                    <option value="areas">Spread</option>
                  </select>
                  <span x-show="glossary">${tally('term', 'glossLive(glossRows).length', 'glossLive(glossary?.terms).length')}</span>`,
              { show: 'glossary', html: `
                  <template x-for="g in ['yes', 'qualify', 'no']" :key="g">
                    <button type="button" @click="glossGeneral = glossGeneral === g ? '' : g" :aria-pressed="glossGeneral === g" :data-gloss-general="g" class="${mapChip}"
                            :class="glossGeneral === g ? '${mapChipOn}' : glossCount(g) ? '${mapChipOff}' : '${mapChipNone}'">
                      <span class="inline-block size-2.5 rounded-sm" :class="glossTone(g)"></span><span x-text="glossGeneralLabel(g)"></span><span class="tabular-nums opacity-60" x-text="glossCount(g)"></span></button>
                  </template>` })}
            <div data-at="diagram-map-glossary-beside">${treeOpener('map-glossary-beside', 'glossBesideHtml', 'glossBesideTap')}</div>
            <!-- On a phone a tap in the boxes leaves the list with that box's terms,
                 so the reader stays by the boxes and not screens below them. -->
            <button x-show="glossSetOn" type="button" @click="glossSet = null; glossOpen = ''" data-gloss-set class="${mapChip} ${mapChipOn} mt-2 min-h-9">
              <span x-text="glossSet?.join(' · ')"></span><i class="ph ph-x" aria-label="Show every term"></i></button>
            <div x-show="glossLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="glossErr" class="text-base text-error font-mono" x-text="glossErr"></p>
            <!-- A row is a term, toned as in the sets above, with a line for each
                 of its senses. A retired word is struck and points to the
                 word that replaced it. -->
            <div x-show="glossary" class="flex flex-col" data-pattern="list" data-part="list" data-at="glossary-list">
              <template x-for="t in glossRows" :key="t.term">
                <div data-part="item" :data-gloss-term="t.term" class="grid grid-cols-1 gap-x-4 gap-y-1 border-b border-base-200 px-2 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]"
                     :class="glossOpen === t.term && 'bg-primary/10'">
                  <div class="flex min-w-0 flex-col items-start gap-1">
                    <div class="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span class="rounded px-1.5 py-0.5 text-base font-medium" :class="[glossTone(t.general), glossRetired(t) && 'line-through opacity-60']" data-part="title" x-text="t.term"
                            :data-title-tip-lead="glossGeneralLabel(t.general)" :data-title-tip="glossUseTip(t)"></span>
                      <span x-show="glossSort !== 'term' && t.stats" class="font-mono text-xs tabular-nums text-base-content/60" data-part="meta" x-text="glossSortValue(t)"></span>
                    </div>
                    <div x-show="t.beside.length" class="flex flex-wrap items-center gap-x-2 text-sm" aria-label="Read beside" role="group">
                      <i class="ph ph-arrows-left-right text-base-content/50" aria-hidden="true"></i>
                      <template x-for="c in t.beside" :key="c">
                        <button type="button" class="cursor-pointer text-base-content/70 hover:text-primary" @click="glossShow(c)" x-text="c"></button>
                      </template>
                    </div>
                  </div>
                  <div class="flex min-w-0 flex-col gap-1" data-part="body">
                    <template x-for="s in t.senses" :key="s.sense">
                      <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-[7rem_minmax(0,1fr)]">
                        <span class="text-sm leading-6 text-base-content/60" x-text="s.domain"></span>
                        <span class="text-base"><span :class="s.status === 'retired' && 'text-base-content/50 line-through'" x-text="s.gloss"></span>
                          <span x-show="s.status === 'retired'" class="whitespace-nowrap font-medium" x-text="'→ ' + s.replaced_by"></span>
                          <a x-show="s.home" :href="s.home ? glossHome(s.home) : null" target="_blank" rel="noopener" class="inline-block max-w-full cursor-pointer wrap-anywhere font-mono text-xs text-base-content/50 hover:text-primary" x-text="s.home"></a></span>
                      </div>
                    </template>
                    <p x-show="t.note" class="text-base text-base-content/70 sm:pl-32" x-text="t.note"></p>
                  </div>
                </div>
              </template>
            </div>
          </section>
      `,

      // Glossary: docs/glossary/ read whole on first visit.
      glossary: null,
      glossLoading: false,
      glossErr: '',
      glossQ: '',
      glossSort: 'term',
      glossGeneral: '',
      glossOpen: '',

      // ── Glossary ──────────────────────────────────────────────────────────
      // Three files joined by term: terms.csv and senses.csv are authored,
      // stats.csv is python/glossary-stats.py's measurement of them.
      loadGlossary(){
        return this.readOnce('glossary', 'gloss', 'Glossary', async () => {
          const [terms, senses, stats] = await this.hubRows(GLOSSARY.terms, GLOSSARY.senses, GLOSSARY.stats);
          const byTerm = Object.fromEntries(stats.map(r => [r.term, {
            uses: +r.uses, files: +r.files, areas: +r.areas, marked: +r.marked, importance: +r.importance }]));
          // A pointer reads both ways: "beside" is a term's own `cf` and the
          // terms whose `cf` names it.
          const cf = Object.fromEntries(terms.map(t => [t.term, window.Csv.list(t.cf)]));
          return { terms: terms.map(t => ({
            beside: [...new Set([...cf[t.term], ...terms.filter(o => cf[o.term].includes(t.term)).map(o => o.term)])].sort(),
            term: t.term, general: t.general, note: t.note || '',
            variants: window.Csv.list(t.variants), cf: cf[t.term],
            senses: senses.filter(s => s.term === t.term), stats: byTerm[t.term] || null })) };
        });
      },
      get glossRows(){
        if (!this.glossary) return [];
        if (this.glossSetOn) return this.glossSet.map(k => this.glossary.terms.find(t => t.term === k)).filter(Boolean);
        const key = this.glossSort;
        return this.glossFound
          .filter(t => !this.glossGeneral || (t.general === this.glossGeneral && !this.glossRetired(t)))
          .sort((a, b) => key === 'term' ? a.term.localeCompare(b.term)
            : (b.stats?.[key] ?? -1) - (a.stats?.[key] ?? -1) || a.term.localeCompare(b.term));
      },
      get glossFound(){
        const hit = window.hasWords(this.glossQ);
        return (this.glossary?.terms || []).filter(t => hit(t.term, t.variants, t.senses.flatMap(s => [s.gloss, s.domain])));
      },
      // The terms still in use. A term with only retired senses stays in the
      // whole list, struck, and is counted nowhere.
      glossLive(terms){ return (terms || []).filter(t => !this.glossRetired(t)); },
      glossCount(g){ return this.glossLive(this.glossFound).filter(t => t.general === g).length; },
      glossTone(g){ return this.GLOSS_GENERAL_TONE[g] || 'bg-base-200'; },
      glossRetired(t){ return t.senses.length > 0 && t.senses.every(s => s.status === 'retired'); },
      glossSortValue(t){
        if (!t.stats || this.glossSort === 'term') return '';
        const v = t.stats[this.glossSort];
        return this.glossSort === 'importance' ? v.toFixed(1) : this.plural(v, this.glossSort === 'uses' ? 'use' : 'folder');
      },
      glossUseTip(t){
        const s = t.stats;
        return s ? `${this.plural(s.uses, 'use')} of the word in ${this.plural(s.files, 'file')} and ${this.plural(s.areas, 'top-level folder')}, in any sense; ${Math.round(s.marked * 100)}% in a defining form` : 'Not measured';
      },
      // The terms of the box a phone tapped, until a search, a filter, a link or
      // the chip above the list ends it.
      glossSet: null,
      get glossSetOn(){ return !!this.glossSet && !this.glossQ && !this.glossGeneral; },
      glossShow(k){
        this.glossSet = null; this.glossQ = ''; this.glossGeneral = ''; this.glossOpen = k;
        this.$nextTick(() => this.openerReveal('[data-gloss-term="' + CSS.escape(k) + '"]'));
      },
      glossGeneralLabel(g){ return { yes: 'plain sense safe', qualify: 'qualify', no: 'estate sense only' }[g] || g; },
      glossHome(path){ return window.RepoAddress.github.blob(this.hub(), selRef(this.hub(), path), path); },
      // Glossary (map-glossary-beside): the terms each term says to read
      // beside it (`cf`), one box per term with the terms it is read beside; a
      // term is toned by `general`, whether its plain sense is
      // safe. A tap opens the term in the list.
      GLOSS_GENERAL_TONE: { yes: 'bg-success/35', qualify: 'bg-warning/35', no: 'bg-base-300' },
      get glossBesideHtml(){
        const terms = this.glossary?.terms || [];
        if (!terms.length) return '';
        const esc = window.esc, by = new Map(terms.map(t => [t.term, t]));
        // Each pointer is drawn once, in the box of the term with the most
        // pointers not yet drawn.
        const left = new Map(terms.map(t => [t.term, new Set(t.beside.filter(c => by.has(c)))])), sets = [];
        for (;;) {
          const [head, to] = [...left].reduce((a, b) => b[1].size > a[1].size ? b : a);
          if (!to.size) break;
          sets.push([head, [...to]]);
          for (const c of to) left.get(c).delete(head);
          left.set(head, new Set());
        }
        if (!sets.length) return '';
        const chip = k => `<button type="button" data-node="${esc(k)}" class="rounded px-1.5 py-0.5 text-sm cursor-pointer hover:opacity-75 ${this.glossTone(by.get(k).general)}${this.glossOpen === k ? ' ring-2 ring-[var(--color-primary)]' : ''}">${esc(k)}</button>`;
        return `<div class="flex flex-wrap gap-1.5" role="group" aria-label="Terms to read beside one another">`
          + sets.map(([head, to]) => `<div class="flex flex-wrap items-center gap-1 rounded-lg border border-base-300 p-1">${chip(head)}<i class="ph ph-arrows-left-right text-base-content/50" role="img" aria-label="beside"></i>${to.map(chip).join('')}</div>`).join('') + `</div>`;
      },
      glossBesideTap(e){
        const chip = e.target.closest?.('[data-node]'), k = chip?.getAttribute('data-node');
        if (!k) return;
        if (window.innerWidth >= 640) return this.glossShow(k);
        this.glossQ = ''; this.glossGeneral = ''; this.glossOpen = k;
        this.glossSet = [k, ...[...chip.parentElement.querySelectorAll('[data-node]')].map(n => n.getAttribute('data-node')).filter(x => x !== k)];
        // Up only where the terms would start below the screen's middle, and
        // then only to there, so the boxes stay in view over them.
        this.$nextTick(() => {
          const set = this.$root.querySelector('[data-gloss-set]'), by = (set?.getBoundingClientRect().top || 0) - window.innerHeight / 2;
          if (by <= 0) return;
          let box = set.parentElement;
          while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
          (box || window).scrollBy({ top: by, behavior: 'smooth' });
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapGlossary();
else document.addEventListener('alpine:init', registerMapGlossary);
(window.__mapParts = window.__mapParts || {}).glossary = true;
