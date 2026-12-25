// map-glossary.js: Glossary, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// docs/glossary/: the terms of art in the estate's prose, their senses and
// how often each is used.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapGlossary() {
  Alpine.data('mapGlossary', function () {
    const {
      useRef, tally, selRef, treeOpener, mapToolbar, swatch,
    } = window.MapUi;

    const GLOSSARY = { terms: 'docs/glossary/terms.csv', senses: 'docs/glossary/senses.csv',
                       stats: 'docs/glossary/stats.csv', format: 'docs/glossary/README.md' };

    return {
      init() { this.partOpened('glossary', this); },

      tabReads() { return this.loadGlossary(); },

      tabSources({ add }) {
        add(GLOSSARY.terms, 'Terms'); add(GLOSSARY.senses, 'Senses');
        add(GLOSSARY.stats, 'Measurement'); add('python/glossary-stats.py', 'Builder');
        add(GLOSSARY.format, 'Format');
      },

      template: `
          <!-- ── Comments: the comment blocks and docstrings in code ──────────
               A row is a code file and its card is the file read through its
               comments, the code folded between them. Typed words narrow the
               files to those whose comments hold them; a document path narrows
               them to those whose comments name it. -->
          <section x-show="mapTab==='glossary'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Terms by word or meaning" data-find-input x-model="glossQ" data-find-noun="term" :data-find-count="glossRows.length">
                  </label>
                  <select class="select select-sm select-bordered w-auto" x-model="glossSort" aria-label="Order terms by">
                    <option value="importance">Importance</option>
                    <option value="uses">Uses</option>
                    <option value="areas">Spread</option>
                    <option value="term">A to Z</option>
                  </select>
                  <select class="select select-sm select-bordered w-auto" x-model="glossGeneral" aria-label="Plain use">
                    <option value="">Any plain use</option>
                    <option value="yes">Plain sense safe</option>
                    <option value="qualify">Qualify</option>
                    <option value="no">Estate sense only</option>
                  </select>
                  <span x-show="glossary">${tally('term', 'glossRows.length', 'glossary?.terms.length')}</span>`)}
            <div data-at="diagram-map-glossary-beside">${treeOpener('map-glossary-beside', 'glossBesideHtml', 'glossBesideTap')}</div>
            <div x-show="glossLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="glossErr" class="text-base text-error font-mono" x-text="glossErr"></p>
            <div x-show="glossary" class="flex flex-col" data-pattern="list" data-part="list" data-at="glossary-list">
              <template x-for="t in glossRows" :key="t.term">
                <div data-part="item" :data-gloss-term="t.term">
                  <button type="button" @click="glossOpen = glossOpen === t.term ? '' : t.term" :aria-expanded="glossOpen === t.term"
                          class="w-full grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 rounded text-left hover:bg-base-200/60"
                          :class="glossOpen === t.term ? 'bg-base-200/60' : ''">
                    <span class="font-mono text-xs text-base-content/50 text-right tabular-nums" data-part="meta" x-text="t.stats ? t.stats.importance.toFixed(1) : ''"></span>
                    <span class="flex items-center gap-2 min-w-0">
                      <span class="text-base truncate" data-part="title" x-text="t.term"></span>
                      <span class="badge badge-sm" :class="{ 'badge-success badge-soft': t.general === 'yes', 'badge-warning badge-soft': t.general === 'qualify', 'badge-ghost': t.general === 'no' }"
                            x-text="glossGeneralLabel(t.general)"></span>
                    </span>
                    <span class="font-mono text-xs text-base-content/40 tabular-nums" data-part="meta"
                          x-text="t.stats ? t.stats.uses + ' uses · ' + t.stats.areas + ' areas' : ''"></span>
                  </button>
                  <div x-show="glossOpen === t.term" data-part="body" class="pl-2 sm:pl-[4rem] pr-2 pt-1 pb-4 flex flex-col gap-2">
                    <p x-show="t.note" class="text-sm text-base-content/70" x-text="t.note"></p>
                    <template x-for="s in t.senses" :key="s.sense">
                      <div class="flex flex-col gap-0.5" :class="s.status === 'retired' ? 'opacity-60' : ''">
                        <div class="flex flex-wrap items-center gap-2 text-sm">
                          <span class="badge badge-sm badge-outline" x-text="s.domain"></span>
                          <span x-show="s.status === 'retired'" class="badge badge-sm badge-ghost" x-text="'retired for ' + s.replaced_by"></span>
                          <a x-show="s.home" :href="glossHome(s.home)" target="_blank" rel="noopener" class="link link-hover font-mono text-xs text-base-content/50" x-text="s.home"></a>
                        </div>
                        <p class="text-base" x-text="s.gloss"></p>
                      </div>
                    </template>
                    <p x-show="t.stats" class="font-mono text-xs text-base-content/50"
                       x-text="t.stats && (t.stats.files + ' files, ' + t.stats.areas + ' top-level folders, ' + Math.round(t.stats.marked * 100) + '% of uses in a defining form')"></p>
                    <div x-show="t.cf.length" class="flex flex-wrap items-center gap-1 text-sm">
                      <span class="text-base-content/50">See also</span>
                      <template x-for="c in t.cf" :key="c">
                        <button type="button" class="btn btn-xs btn-ghost" @click="glossOpen = c" x-text="c"></button>
                      </template>
                    </div>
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
      glossSort: 'importance',
      glossGeneral: '',
      glossOpen: '',

      // ── Glossary ──────────────────────────────────────────────────────────
      // Three files joined by term: terms.csv and senses.csv are authored,
      // stats.csv is python/glossary-stats.py's measurement of them.
      async loadGlossary(){
        if (this.glossary || this.glossLoading) return;
        this.glossLoading = true;
        this.glossErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [terms, senses, stats] = await Promise.all(['terms', 'senses', 'stats']
            .map(f => gh.get(GLOSSARY[f]).then(r => window.Csv.rows(r.text))));
          const byTerm = Object.fromEntries(stats.map(r => [r.term, {
            uses: +r.uses, files: +r.files, areas: +r.areas, marked: +r.marked, importance: +r.importance }]));
          this.glossary = { terms: terms.map(t => ({
            term: t.term, general: t.general, note: t.note || '',
            variants: window.Csv.list(t.variants), cf: window.Csv.list(t.cf),
            senses: senses.filter(s => s.term === t.term), stats: byTerm[t.term] || null })) };
        } catch (e) {
          this.glossErr = 'Glossary load failed: ' + (e?.message || e);
        } finally { this.glossLoading = false; }
      },
      get glossRows(){
        if (!this.glossary) return [];
        const q = this.glossQ.trim().toLowerCase();
        const key = this.glossSort;
        return this.glossary.terms
          .filter(t => !this.glossGeneral || t.general === this.glossGeneral)
          .filter(t => !q || [t.term, ...t.variants, ...t.senses.map(s => s.gloss + ' ' + s.domain)]
            .some(x => x.toLowerCase().includes(q)))
          .sort((a, b) => key === 'term' ? a.term.localeCompare(b.term)
            : (b.stats?.[key] ?? -1) - (a.stats?.[key] ?? -1) || a.term.localeCompare(b.term));
      },
      glossGeneralLabel(g){ return { yes: 'plain sense safe', qualify: 'qualify', no: 'estate sense only' }[g] || g; },
      glossHome(path){ return window.RepoAddress.github.blob(this.hub(), selRef(this.hub(), path), path); },
      // Glossary (map-glossary-beside): the terms each term says to read
      // beside it (`cf`), drawn as the sets those pointers close into, one box
      // per set; a term is toned by `general`, whether its plain sense is
      // safe. A tap opens the term in the list.
      GLOSS_GENERAL_TONE: { yes: 'bg-success/35', qualify: 'bg-warning/35', no: 'bg-base-300' },
      get glossBesideHtml(){
        const terms = this.glossary?.terms || [];
        if (!terms.length) return '';
        const esc = window.esc, by = new Map(terms.map(t => [t.term, t])), set = new Map(terms.map(t => [t.term, t.term]));
        const find = x => { while (set.get(x) !== x) x = set.get(x); return x; };
        for (const t of terms) for (const c of t.cf) if (by.has(c)) set.set(find(t.term), find(c));
        const groups = new Map();
        for (const t of terms) { const r = find(t.term); groups.set(r, [...(groups.get(r) || []), t]); }
        const sets = [...groups.values()].filter(g => g.length > 1).sort((a, b) => b.length - a.length || a[0].term.localeCompare(b[0].term));
        if (!sets.length) return '';
        const alone = terms.length - sets.reduce((n, g) => n + g.length, 0);
        const tone = g => this.GLOSS_GENERAL_TONE[g] || 'bg-base-200';
        const chip = t => `<button type="button" data-node="${esc(t.term)}" class="rounded px-1.5 py-0.5 text-sm cursor-pointer hover:opacity-75 ${tone(t.general)}${this.glossOpen === t.term ? ' ring-2 ring-[var(--color-primary)]' : ''}">${esc(t.term)}</button>`;
        const legend = ['yes', 'qualify', 'no'].filter(g => terms.some(t => t.general === g))
          .map(g => swatch(tone(g), this.glossGeneralLabel(g), terms.filter(t => t.general === g).length)).join('');
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${legend}</div>`
          + `<div class="flex flex-wrap gap-1.5" role="group" aria-label="Terms to read beside one another">`
          + sets.map(g => `<div class="flex flex-wrap gap-1 rounded-lg border border-base-300 p-1">${g.map(chip).join('')}</div>`).join('') + `</div>`
          + (alone ? `<p class="mt-1.5 text-sm text-base-content/60">${this.plural(alone, 'term')} named beside no other</p>` : '');
      },
      glossBesideTap(e){
        const k = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (!k) return;
        this.glossQ = ''; this.glossGeneral = ''; this.glossOpen = k;
        this.$nextTick(() => this.openerReveal('[data-gloss-term="' + CSS.escape(k) + '"]'));
      },
    };
  });
}
if (window.Alpine?.data) registerMapGlossary();
else document.addEventListener('alpine:init', registerMapGlossary);
(window.__mapParts = window.__mapParts || {}).glossary = true;
