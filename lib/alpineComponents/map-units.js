// map-units.js: the Map's Units, Dimensions, Patterns and Forms tabs (map.js, MAP_PARTS), in a file of their own.
// How the estate's pages are built, as coded in data/ui-units/: each unit and
// its codes, the dimensions they fall under, the body patterns, and the forms of
// docs/forms/. They share the units' deck and its sketches.
//
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapUnits() {
  Alpine.data('mapUnits', function () {
    const {
      useRef, SUBJECTS, esc, sheetMarked, inlineMd, tally, UI_CODES, UI_UNITS, UI_CODED, UI_PARTS, UI_DIMS,
      UI_INSTANCES, UI_CODEBOOK, UI_PRIVATE, UI_THUMBS, UI_THUMBS_PRIVATE, selRef, mapPillStrip,
      mapStickGroup, mapToolbar, mapChip, mapChipOn, mapChipOff, mapChipNone, sk, openDetail, closeDetail, memo,
    } = window.MapUi;
    const patRowsOf = memo();

    // The list of the estate's forms by job and by answer, which the Forms
    // subview reads for the README's own rows.
    const FORMS_DOC = 'docs/forms/README.md';
    const UI_UNITS_TOOL = 'node/ui-units.mjs';
    const BODY_SKETCH = {
      list: () => sk.col(sk.n(5, () => sk.bar('h-[5px]')), 'w-full'),
      grid: () => sk.col(sk.bar('h-[5px] bg-base-content/45')
        + sk.n(4, () => `<span class="grid grid-cols-3 gap-[2px]">${sk.n(3, () => sk.bar('h-[5px]'))}</span>`), 'w-full'),
      'card-grid': () => `<span class="grid grid-cols-3 gap-[3px] w-full">${sk.n(6, () => sk.box('h-[17px]'))}</span>`,
      'list-detail': () => sk.row(sk.col(sk.n(5, (i) => i === 1 ? sk.ink('h-[5px]') : sk.bar('h-[5px]')), 'w-[38%]')
        + sk.box('flex-1'), 'w-full h-full'),
      'linked-swiper': () => sk.row(sk.col(sk.n(4, (i) => i === 0 ? sk.ink('h-[5px]') : sk.bar('h-[5px]')), 'w-[30%]')
        + sk.row(sk.ink('w-[60%] shrink-0') + sk.box('w-[60%] shrink-0'), 'flex-1 overflow-hidden'), 'w-full h-full'),
      'header-swiper': () => sk.col(sk.box('h-[14px] bg-base-content/25')
        + sk.row(sk.n(3, () => sk.box('w-[42%] shrink-0')), 'flex-1 overflow-hidden'), 'w-full h-full'),
      'source-beside': () => sk.row(sk.col(sk.n(5, (i) => sk.bar('h-[4px]' + (i % 2 ? ' w-4/5' : ''))), 'flex-1')
        + '<span class="w-px bg-base-content/35"></span>' + sk.col(sk.ink('h-[5px] w-3/4') + sk.box('flex-1'), 'flex-1'), 'w-full h-full'),
      figure: () => `<span class="flex items-end gap-[3px] w-full h-full">${[40, 70, 55, 90, 30, 65].map(h => sk.ink(`flex-1 h-[${h}%]`)).join('')}</span>`,
      fields: () => sk.col(sk.n(4, () => sk.row(sk.bar('h-[5px] w-[32%] bg-base-content/45') + sk.bar('h-[5px] flex-1'))), 'w-full'),
      document: () => sk.col(sk.bar('h-[6px] w-3/5 bg-base-content/45') + sk.n(4, (i) => sk.bar('h-[4px]' + (i === 3 ? ' w-2/3' : ''))), 'w-full'),
      tool: () => sk.col('<span class="block h-[11px] rounded-[3px] border border-base-content/45"></span>'
        + sk.ink('h-[5px] w-1/3') + sk.box('flex-1'), 'w-full h-full'),
      'app-split': () => sk.row(sk.n(2, () => sk.col(sk.bar('h-[5px] bg-base-content/45') + sk.box('flex-1'), 'flex-1')), 'w-full h-full'),
      host: () => `<span class="block w-full h-full rounded-[3px] border border-base-content/35 p-[3px]">${sk.box('w-full h-full')}</span>`,
      'list-stack': () => sk.col(sk.n(3, () => sk.bar('h-[4px]')) + '<span class="h-px bg-base-content/35"></span>'
        + sk.n(3, () => sk.bar('h-[4px]')), 'w-full'),
      'deck-page': () => sk.col(sk.ink('flex-1') + `<span class="flex justify-center gap-[3px]">${sk.n(4, (i) =>
        `<span class="size-[4px] rounded-full ${i === 1 ? 'bg-primary/60' : 'bg-base-content/25'}"></span>`)}</span>`, 'w-full h-full'),
    };
    const PHONE_SKETCH = {
      same: () => sk.bar('h-[6px] bg-base-content/45') + sk.n(6, () => sk.bar('h-[5px]')),
      stack: () => sk.box('h-[38%]') + sk.box('flex-1'),
      hide: () => sk.bar('h-[6px] bg-base-content/45') + sk.n(4, () => sk.bar('h-[5px]'))
        + '<span class="block flex-1 rounded-[3px] border border-dashed border-base-content/30"></span>',
      switch: () => `<span class="flex gap-[2px] p-[2px] rounded-full bg-base-content/10">${sk.ink('h-[5px] flex-1 rounded-full')}<span class="block h-[5px] flex-1"></span></span>`
        + sk.box('flex-1'),
      takeover: () => `<span class="flex-1 rounded-[4px] bg-primary/25 p-[3px] flex flex-col gap-[3px]"><span class="block size-[5px] rounded-full bg-base-content/40"></span>${sk.n(3, () => sk.bar('h-[4px]'))}</span>`,
      'wrap-cost': () => sk.n(4, () => sk.row(sk.n(3, () => sk.bar('h-[5px] flex-1')))) + sk.box('h-[18%] mt-auto'),
      squeeze: () => sk.row(sk.box('w-[64%]') + sk.col(sk.n(7, () => sk.bar('h-[3px]')), 'flex-1'), 'flex-1'),
    };
    // A body sketch in its frame, a phone sketch in a phone.
    const bodySketch = (code, icon) => `<span class="w-[5.5rem] h-[3.75rem] shrink-0 rounded-md border border-base-300 bg-base-200/60 p-[5px] flex items-start">${
      BODY_SKETCH[code] ? BODY_SKETCH[code]() : `<i class="ph ${icon || 'ph-square'} text-2xl text-base-content/40 m-auto"></i>`}</span>`;
    const phoneSketch = (code, icon) => `<span class="w-[4.25rem] h-[7.5rem] shrink-0 rounded-[11px] border-2 border-base-content/30 bg-base-100 p-[5px] flex flex-col gap-[3px]">${
      PHONE_SKETCH[code] ? PHONE_SKETCH[code]() : `<i class="ph ${icon || 'ph-device-mobile'} text-2xl text-base-content/40 m-auto"></i>`}</span>`;
    // The forms README's two tables, cell by cell as written and keyed by
    // their first column, and its paragraph on the forms that record no
    // answer. A table is the run of pipe rows under the header row whose first
    // cell is `first`; a cell holds no pipe, which the README's rows bear out.
    const mdTableRows = (md, first) => {
      const lines = String(md || '').split('\n');
      const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const at = lines.findIndex(l => l.trim().startsWith('|') && cells(l)[0] === first);
      const rows = [];
      if (at >= 0) for (let i = at + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(cells(lines[i]));
      return rows;
    };
    const mdPara = (md, start) => (String(md || '').split(/\n\s*\n/).find(p => p.trim().startsWith(start)) || '').replace(/\s+/g, ' ').trim();
    const formsReadme = md => ({
      jobs: Object.fromEntries(mdTableRows(md, 'Job').map(([k, reader, forms]) => [k, { reader, forms }])),
      answers: Object.fromEntries(mdTableRows(md, 'Answer').map(([k, reader, form, lands]) => [k, { reader, form, lands }])),
      inbox: mdPara(md, 'An **inbox**'),
    });
    const list = v => window.Csv.list(v || '');
    // A declaration's five states (instances.csv), as its seal.
    const SEAL = { holds: 'ph-seal-check text-success', fails: 'ph-seal-warning text-warning', unchecked: 'ph-seal-question text-base-content/40',
                   contains: 'ph-seal text-base-content/40', declared: 'ph-seal text-info' };
    const HAND_TIP = 'its own code does a job a shared kit already does';
    // A coded unit by its kind (units.csv), in the order a count lists them. A
    // page framed in a view is a page.
    const KIND_WORDS = [['tab', 'tab', 'tabs'], ['view', 'view', 'views'], ['page', 'page', 'pages'],
                        ['overlay', 'overlay', 'overlays'], ['shell', 'shell', 'shells']];
    const kindOf = u => u.kind === 'framed page' ? 'page' : u.kind || 'page';
    // What the markup check found of a unit: 0 its files declare the thing
    // asked about, 1 it was loaded and they do not, 2 it was not read, as a
    // page in another repository's frame is not read for slots.
    const CHECKED = ['declared', 'not declared', 'not checked'];
    const checkOf = { body: u => !u.inst ? 2 : u.inst.declared === u.body ? 0 : /^not read/.test(u.inst.contract) ? 2 : 1,
                      frame: u => !u.inst || u.kind === 'framed page' || /^not read/.test(u.inst.contract) ? 2 : u.inst.slots ? 0 : 1 };
    // The files a README cell links, as paths from the repository's root.
    const linked = cell => [...String(cell || '').matchAll(/\]\(([^)\s]+)\)/g)].map(m => new URL(m[1], 'https://hub/' + FORMS_DOC).pathname.slice(1));
    // Does a unit's call reach one of a body code's kits? The two spell a kit
    // differently (swipe-deck (core) in codes.csv, swipeDeck.core in a reader's
    // built_on), so both are compared as bare lowercase letters, and a call
    // counts when it starts with the kit's name.
    const bare = x => String(x).toLowerCase().replace(/[^a-z]/g, '');
    const callsKit = (call, kits) => kits.some(k => bare(call).startsWith(bare(k)));
    // The desktop or phone switch, and the row that narrows to a repository or
    // to a yes-or-no chip: the Gallery's and Dimensions', whose counts differ.
    const shotSwitch = `<div class="join shrink-0">
                      <template x-for="k in [{ k: 'desk', n: 'Desktop shots, 1280 wide', i: 'ph-desktop' }, { k: 'phone', n: 'Phone shots, 390 wide', i: 'ph-device-mobile' }]" :key="k.k">
                        <button type="button" class="btn btn-sm btn-square join-item max-sm:h-11 max-sm:w-11"
                                :class="patShot === k.k ? 'btn-neutral' : 'btn-ghost'"
                                :aria-pressed="patShot === k.k" :aria-label="k.n" :data-title-tip="k.n" @click="patShot = k.k">
                          <i class="ph text-lg" :class="k.i"></i></button>
                      </template>
                    </div>`;
    const scopeChips = (gallery, at = '') => `<div class="${mapPillStrip} items-center gap-2" data-slot="frame:count-chips"${at && ` data-at="${at}"`}>
                    <template x-for="r in patScopes" :key="r.key">
                      <button type="button" @click="patScope = patScope === r.key ? '' : r.key" :aria-pressed="patScope === r.key"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patScope === r.key ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="r.tone" x-text="patScopeCount(r, ${gallery})"></span>
                        <span class="text-base" x-text="r.label"></span>
                        <span x-show="r.overlays" class="text-base-content/60 tabular-nums" x-text="'incl. ' + plural(r.overlays, 'overlay')"></span>
                      </button>
                    </template>
                    <span class="w-px self-stretch my-1 bg-base-300 shrink-0" aria-hidden="true"></span>
                    <template x-for="k in ${gallery ? 'patOnlyDefs' : "patOnlyDefs.filter(x => x.k === 'hand')"}" :key="'only-' + k.k">
                      <button type="button" @click="patOnly = { ...patOnly, [k.k]: !patOnly[k.k] }" :aria-pressed="patOnly[k.k]"
                              :data-title-tip="k.tip"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patOnly[k.k] ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="k.tone" x-text="patOnlyCount(k.k, ${gallery})"></span>
                        <span class="text-base" x-text="k.label"></span>
                      </button>
                    </template>
                  </div>`;

    return {
      // A form link, or Back and Forward to one; none named is the first.
      addressed({ form }) {
        if (this.mapTab !== 'forms') return;
        this.formSel = form || null;
        this.formsMount(this.$root.querySelector('[data-form-root]'));
      },

      // A tab's lists are drawn from its first opening, not while another is read.
      patSeen: {},
      tabReads(tab) {
        this.patSeen[tab] = true;
        const P = [];
        switch (tab) {
          case 'patterns':
            P.push(this.loadCheckDates()); break;
          case 'units': case 'dimensions':
            P.push(this.loadPatterns()); break;
          case 'forms':
            P.push(this.loadForms()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add }) {
        switch (this.mapTab) {
          case 'units':
          case 'patterns':
          case 'dimensions':
            [UI_DIMS, UI_CODES, UI_PARTS].forEach(p => add(p, 'Definitions'));
            if (!this.patScope || this.patScope === 'web-tools') [UI_UNITS, UI_CODED, UI_INSTANCES].forEach(p => add(p, 'Measurement'));
            if (this.hasToken() && this.patScope !== 'web-tools') [UI_UNITS, UI_CODED, UI_INSTANCES].forEach(p => add(p, 'Private measurement', '', UI_PRIVATE));
            if (this.mapTab === 'units') {
              if (this.hasToken() && (!this.patScope || this.patScope === 'web-tools')) add(UI_THUMBS + 'thumbs.csv', 'Screenshots', '', this.registry());
              if (this.hasToken() && this.patScope !== 'web-tools') add(UI_THUMBS_PRIVATE + 'thumbs.csv', 'Private screenshots', '', this.registry());
            }
            add(UI_CODEBOOK, 'Reference'); add(UI_UNITS_TOOL, 'Builder'); break;
          case 'forms':
            add(FORMS_DOC, 'Definitions', 'What a form is, the jobs and the call forms'); add(SUBJECTS, 'Definitions', 'The object types');
            add(UI_CODES, 'Definitions', 'The job and answer codes');
            [UI_UNITS, UI_CODED].forEach(p => add(p, 'Measurement'));
            if (this.hasToken()) [UI_UNITS, UI_CODED].forEach(p => add(p, 'Private measurement', '', UI_PRIVATE));
            if (this.hasToken()) add(UI_THUMBS + 'thumbs.csv', 'Screenshots', '', this.registry());
            add(UI_CODEBOOK, 'Reference'); break;
        }
      },

      template: `
          <!-- ── UI / Patterns: the arrangements a unit's main region takes ──
               One row per body code of data/ui-units/codes.csv, most used
               first: its sketch (BODY_SKETCH), its name and definition (gloss),
               and a square per page coded with it, all on one scale, so the
               row's length is its count. A code whose parts can be declared in
               markup colors the squares the markup check loaded, by whether
               they declare it. A square opens the deck of the pattern's page
               cards at its page, and the rest of the row at the first. Reads
               what loadPatterns() reads (patLedger). -->
          <section x-show="mapTab==='patterns'">
            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patSeen.patterns && patReg">
              <div class="flex flex-col gap-3">
                <p x-show="patNote" class="flex items-baseline gap-1.5 text-sm"><i class="ph ph-warning text-warning"></i><span x-text="patNote"></span></p>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-base-content/70">
                  <template x-for="(k, i) in patKeyCounts" :key="k.label">
                    <button type="button" @click="patCheck = patCheck === i ? -1 : i" :aria-pressed="String(patCheck === i)" :data-at="'pat-key-' + i"
                            class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                            :class="patCheck === i ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                      <i class="size-3 rounded-[2px]" :class="k.tone"></i><span x-text="k.label"></span><span class="tabular-nums opacity-60" x-text="k.n"></span></button>
                  </template>
                  <span x-show="patCheckedOn" class="flex items-center gap-1.5 tabular-nums"><i class="ph ph-seal-check text-base" aria-hidden="true"></i><span x-text="'checked ' + patCheckedOn + (patUndated ? ' · no date for ' + patUndated : '')"></span></span>
                  <span class="tabular-nums" x-text="patKindLine(patReg.rows)"></span>
                </div>
                <!-- Declared a List with named parts: each pattern an item. -->
                <div class="grid" data-pattern="list">
                  <div class="grid border-t border-base-200" data-part="list">
                    <template x-for="r in patLedger" :key="'pl-' + r.code">
                      <button type="button" data-part="item" :disabled="!r.coded" @click="openPatternDeck(r.units, patPageAt($event), r.name)"
                              class="grid grid-cols-[auto_minmax(0,1fr)] @4xl:grid-cols-[auto_minmax(0,24rem)_minmax(0,1fr)] gap-x-4 gap-y-1 items-center py-1 border-b border-base-200 text-left"
                              :class="r.coded ? 'cursor-pointer hover:bg-base-200/50' : 'opacity-50'">
                        <span class="[zoom:0.7]" x-html="patSketch(r.code, r.icon)"></span>
                        <span class="min-w-0">
                          <span class="block font-semibold leading-tight" x-text="r.name" data-part="title"></span>
                          <span class="block text-sm text-base-content/70" x-text="r.gloss" data-part="summary"></span>
                        </span>
                        <span x-show="r.coded" class="@max-4xl:col-span-2 grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 items-center" data-part="meta">
                          <span class="text-right tabular-nums" x-text="r.coded"></span>
                          <span class="flex flex-wrap gap-[3px]" data-pat-pages>
                            <template x-for="(u, i) in r.units" :key="'plu-' + u.unit">
                              <i class="size-3 rounded-[2px] hover:outline-2 hover:outline-offset-1 outline-primary" :class="patTone(r, u)" :data-pat-page="i" :data-title-tip="u.label"></i>
                            </template>
                          </span>
                        </span>
                      </button>
                    </template>
                  </div>
                </div>
              </div>
            </template>
          </section>
          <!-- ── Browser / Forms: the estate's forms as one set ────────────────
               One list over a strip of cards (html-style rule 11, the
               linked-swiper kit), grouped as docs/forms/README.md divides a
               form: call forms, one per answer the codes or the README name, then
               object forms, one per subject. A row's book says whether the README names it
               and its number is the coded pages that carry it; its card quotes
               the README's row and draws those pages' shots side by side, the
               look a form is recognized by. A job chip leaves the forms that have a
               page doing that job, and counts those pages. -->
          <section x-show="mapTab==='forms'">
            ${mapToolbar(`<div x-show="formRows.length" class="flex items-center gap-3 min-w-0 w-full">
                    <span class="inline-flex items-baseline gap-1.5 min-w-0 truncate">${tally('form', 'formTally.forms', 'formRowsAll.filter(r => r.all.length).length').replace('max-sm:sr-only', '')}<span x-show="!formJob && formRows.length > formTally.forms" class="text-sm text-base-content/60 tabular-nums" x-text="'· ' + (formRows.length - formTally.forms) + ' with no page coded'"></span></span>
                    <div class="ml-auto">${shotSwitch}
                    </div>
                  </div>`)}

            <div x-show="formsReg && patReg" class="${mapPillStrip} items-center gap-2 mb-3 text-sm" data-slot="frame:count-chips" data-at="form-jobs">
                  <button type="button" @click="formJob = ''" :aria-pressed="!formJob"
                          class="${mapChip}" :class="!formJob ? '${mapChipOn}' : '${mapChipOff}'"><i class="ph ph-squares-four" aria-hidden="true"></i><span>Every job</span><span class="opacity-60 tabular-nums" x-text="formPages.length"></span></button>
                  <template x-for="j in patSeen.forms ? formJobs : []" :key="'fj-' + j.code">
                    <button type="button" :disabled="!j.n" @click="formJob = formJob === j.code ? '' : j.code" :aria-pressed="formJob === j.code" :data-title-tip="j.tip"
                            class="${mapChip}" :class="formJob === j.code ? '${mapChipOn}' : '${mapChipOff}'">
                      <span x-text="j.name"></span><span class="opacity-60 tabular-nums" x-text="j.n"></span></button>
                  </template>
            </div>

            <div x-show="formsLoading || patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="formsErr || patErr" class="text-base text-error font-mono" x-text="formsErr || patErr"></div>
            <p x-show="patNote" class="text-sm text-warning/80 mb-2" x-text="patNote"></p>
            <div x-show="formRows.length" data-form-root data-pattern="linked-swiper" data-at="form-strip"
                 x-effect="mapTab === 'forms' && patSeen.forms && formIds && (patThumbs, patShot, patMarks, $nextTick(() => formsMount($el)))">
              <div data-form-list role="listbox" aria-label="Forms" data-slot="list" data-part="list">
                <template x-for="g in patSeen.forms ? formGroups : []" :key="g.key">
                  <div role="group" :aria-label="g.label">
                    <h3 class="sticky top-0 z-10 flex items-center gap-2 bg-base-200 px-2.5 py-1 text-sm font-semibold text-base-content/70">
                      <span class="min-w-0 flex-1" x-text="g.label"></span>
                      <i class="ph ph-book-open w-6 shrink-0 text-center text-base" data-title-tip="Named in docs/forms/README.md" aria-label="Named in the README"></i>
                      <i class="ph ph-squares-four w-8 shrink-0 text-right text-base" data-title-tip="Coded tabs, views and pages that carry the form" aria-label="Tabs, views and pages"></i>
                    </h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === formSel ? 0 : -1" :aria-selected="String(r.id === formSel)"
                           class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10"
                           :class="r.units.length ? '' : 'text-base-content/50'">
                        <i class="ph w-5 shrink-0 text-center text-base text-base-content/60" :class="r.icon" aria-hidden="true"></i>
                        <span class="min-w-0 flex-1 truncate text-base" x-text="r.name"></span>
                        <i class="ph-bold w-6 shrink-0 text-center" role="img"
                           :class="r.named ? 'ph-check text-success' : 'ph-minus text-base-content/40'"
                           :aria-label="r.named ? 'named in the README' : 'not named in the README'"></i>
                        <span class="min-w-8 shrink-0 text-sm text-right tabular-nums" :class="r.units.length ? 'font-mono text-base-content/70' : 'text-base-content/40'"
                              x-text="!r.all.length && r.carrier ? 'not coded' : r.units.length"></span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-form-card data-part="detail"></div>
            </div>
          </section>
          <!-- ── UI / Dimensions: what the units are coded on ─────────────────
               The layer above the Gallery. Each dimension is a row of
               data/ui-units/dimensions.csv and its codes are codes.csv's rows
               whose axis names it, so a code renamed there is renamed here.
               By dimension, a block per dimension: what it holds, whether a
               unit takes one code or any number, and one row per code with
               its share of the units in scope, opening to its gloss and its
               units. As a table, the same values one row per unit; a sort by a
               dimension orders the rows as that dimension's codes run, and a
               rule marks where each code's units start. -->
          <section x-show="mapTab==='dimensions'">
            ${mapToolbar(`${scopeChips(false)}
                  <div class="join ${mapPillStrip}">
                    <template x-for="v in [{ k: 'dims', n: 'By dimension', i: 'ph-rows' }, { k: 'table', n: 'Table', i: 'ph-table' }]" :key="v.k">
                      <button type="button" class="btn btn-sm join-item gap-1.5"
                              :class="dimView === v.k ? 'btn-neutral' : 'btn-ghost'"
                              :aria-pressed="dimView === v.k" @click="dimView = v.k">
                        <i class="ph text-base" :class="v.i"></i><span x-text="v.n"></span></button>
                    </template>
                  </div>
                  <div class="grow"></div>
                  <span class="text-sm text-base-content/60 tabular-nums" x-text="patKindLine(patRows)"></span>`)}

            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patSeen.dimensions && patReg">
              <div class="flex flex-col gap-6">

                <p x-show="patNote" class="text-sm text-warning/80" x-text="patNote"></p>

                <!-- Declared a List (data/ui-units/codebook.md, "Declaring
                     a pattern in markup"): each dimension's header is an item
                     group and each code row an item. The picked code's
                     definition and pages stand beside the bars, so all the
                     dimensions stay in view; a narrower pane shows them in
                     the bars' place, with Back. -->
                <div x-show="dimView === 'dims'" class="grid gap-x-10 items-start @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @6xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <div class="grid gap-x-10 gap-y-8 @6xl:grid-cols-2 items-start min-w-0" :class="dimPick && '@max-4xl:hidden'" data-pattern="list" data-part="list">
                  <template x-for="(d, at) in dimBlocks" :key="d.dimension">
                    <section class="flex flex-col gap-2 min-w-0">
                      <!-- Held at the top of the pane while the block's code
                           rows pass under it, in the Gallery header's row: the
                           name, and what sets it apart from the rest: one code
                           a page, or derived rather than coded. How it is
                           decided is the detail's Basis line. -->
                      <div class="sticky top-0 z-10 bg-base-100 py-1.5 border-b border-base-200 flex items-center gap-2.5 min-w-0 whitespace-nowrap ${mapStickGroup}"
                           data-part="group" data-map-sticky="group">
                        <span class="text-lg font-semibold shrink-0" x-text="d.name" :data-title-tip="dimHolds(d)"></span>
                        <span class="min-w-0 flex-1 truncate text-sm text-base-content/60" data-part="meta"
                              x-text="[d.per_unit === 'one' && 'one a page', d.basis === 'computed' && 'computed'].filter(Boolean).join(' · ')"></span>
                        <button type="button" x-show="dimGallery(d.dimension)" @click="dimToGallery(d.dimension)" data-part="links"
                                class="btn btn-sm btn-ghost gap-1.5 max-sm:h-11 -my-1 max-sm:-my-2.5 shrink-0 hover:text-primary"
                                :data-title-tip="d.dimension in patOnly ? 'Shots of the pages, ' + patOnlyDefs.find(k => k.k === d.dimension).label + ' only' : 'Shots of the pages, in sections by ' + d.name">
                          <i class="ph ph-squares-four text-base"></i><span class="max-sm:sr-only" x-text="d.dimension in patOnly ? patOnlyDefs.find(k => k.k === d.dimension).label : 'Pages'"></span></button>
                      </div>
                      <!-- Which pages the markup check read, and what it
                           found: a part picked recounts the block over it. -->
                      <div x-show="d.checks" class="flex flex-wrap gap-1.5 text-sm">
                        <template x-for="(k, n) in d.checks || []" :key="d.dimension + '-check-' + n">
                          <button type="button" @click="dimCheck = { ...dimCheck, [d.dimension]: dimCheck[d.dimension] === n ? -1 : n }"
                                  :aria-pressed="String(dimCheck[d.dimension] === n)" :data-at="'dim-check-' + d.dimension + '-' + n"
                                  class="${mapChip}" :class="dimCheck[d.dimension] === n ? '${mapChipOn}' : '${mapChipOff}'">
                            <span x-text="k.label"></span><span class="opacity-60 tabular-nums" x-text="k.n"></span></button>
                        </template>
                      </div>
                      <ul class="flex flex-col mt-1">
                        <template x-for="(g, i) in d.groups" :key="d.dimension + '|' + g.code">
                          <li class="border-b border-base-200 last:border-b-0" data-part="item">
                            <button type="button" @click="dimPick = d.dimension + '|' + g.code; openDetail($el)"
                                    :aria-pressed="String(dimIs(d, g, !at && !i))" :data-at="'dim-' + d.dimension + '-' + g.code"
                                    class="w-full grid grid-cols-[minmax(0,1fr)_5rem_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_2.5rem] items-center gap-3 py-1.5 pr-1.5 max-sm:py-2.5 text-left rounded hover:bg-base-200/60"
                                    :class="[!g.units.length && 'text-base-content/40', dimIs(d, g, !at && !i) && '@4xl:bg-primary/10']">
                              <span class="flex items-baseline gap-2 min-w-0 pl-1.5">
                                <span class="text-base truncate" :class="g.empty && 'italic text-base-content/50'" x-text="g.name" data-part="title"></span>
                              </span>
                              <!-- A progress at 0 draws as indeterminate, so an unused
                                   code gets an empty track of the same size. -->
                              <progress x-show="g.units.length" class="progress h-2" :class="g.empty ? 'progress-neutral opacity-40' : 'progress-primary'"
                                        :value="g.units.length" :max="d.of" data-part="meta"></progress>
                              <span x-show="!g.units.length" class="h-2 rounded-full bg-base-200"></span>
                              <span class="text-base tabular-nums text-right" x-text="g.units.length" data-part="meta"></span>
                            </button>
                          </li>
                        </template>
                      </ul>
                    </section>
                  </template>
                </div>
                <template x-for="p in (dimPicked ? [dimPicked] : [])" :key="p.key">
                  <div class="flex flex-col gap-3 min-w-0 @4xl:sticky @4xl:top-2 @4xl:max-h-[calc(100dvh-12rem)] @4xl:overflow-y-auto @4xl:border-l @4xl:border-base-300 @4xl:pl-6"
                       :class="!dimPick && '@max-4xl:hidden'" data-part="detail" data-at="dim-detail">
                    <div class="flex max-sm:flex-wrap items-center gap-2 min-w-0 border-b border-base-300 pb-1.5">
                      <button type="button" class="btn btn-ghost btn-sm @4xl:hidden" @click="dimPick = ''; closeDetail($el)"><i class="ph ph-arrow-left text-base" aria-hidden="true"></i>Back</button>
                      <span class="min-w-0 max-sm:flex-1 truncate text-lg font-semibold"><span class="font-normal text-base-content/60" x-text="p.d.name + ': '"></span><span x-text="p.g.name"></span></span>
                      <span class="ml-auto max-sm:ml-0 max-sm:basis-full shrink-0 text-sm tabular-nums text-base-content/60" x-text="patKindLine(p.g.units)"></span>
                    </div>
                    <p x-show="p.g.gloss" class="text-base text-base-content/80 first-letter:uppercase" x-text="p.g.gloss"></p>
                    <div x-show="p.g.units.length" class="flex flex-col gap-2" data-part="links">
                      <template x-for="s in dimChips(p.g.units)" :key="p.key + '|' + s.head">
                        <div class="flex flex-wrap items-baseline gap-1.5">
                          <span x-show="s.head" class="w-full text-sm font-semibold text-base-content/60" x-text="s.head"></span>
                          <template x-for="c in s.chips" :key="p.key + '|' + c.u.unit">
                            <button type="button" @click="openPatternDeck(p.g.units, c.i, p.d.name + ': ' + p.g.name)" :aria-label="c.u.label"
                                    class="px-2 py-0.5 max-sm:py-1.5 rounded-md bg-base-200 hover:bg-primary/10 hover:text-primary text-sm text-left" x-text="c.name"></button>
                          </template>
                        </div>
                      </template>
                    </div>
                    <button type="button" x-show="p.g.units.length && dimGallery(p.d.dimension) && !(p.d.dimension in patOnly)" @click="dimToGallery(p.d.dimension, p.g.code)" data-part="links"
                            class="self-start inline-flex items-center gap-1.5 text-sm text-primary">
                      <i class="ph ph-squares-four"></i><span>Their shots, in Pages</span></button>
                    <!-- How the code is given: what a coder reads, after what
                         a reader of the results came for. -->
                    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm border-t border-base-200 pt-2">
                      <template x-for="x in dimFacts(p)" :key="x.k">
                        <div class="contents"><dt class="text-base-content/50" x-text="x.k"></dt><dd class="text-base-content/70" x-text="x.v"></dd></div>
                      </template>
                    </dl>
                  </div>
                </template>
                </div>

                <div x-show="dimView === 'table'" class="overflow-x-auto rounded-lg border border-base-300">
                  <table class="table table-sm">
                    <thead>
                      <tr>
                        <th class="sticky left-0 z-10 bg-base-100">
                          <button type="button" @click="dimSort = 'unit'" class="inline-flex items-center gap-1 hover:text-primary"
                                  :class="dimSort === 'unit' && 'text-primary'">Page
                            <i x-show="dimSort === 'unit'" class="ph ph-sort-ascending"></i></button></th>
                        <template x-for="d in patDims" :key="'th-' + d.dimension">
                          <th :class="dimSort === d.dimension && 'bg-base-200/60'">
                            <button type="button" @click="dimSort = d.dimension" class="inline-flex items-center gap-1 hover:text-primary"
                                    :class="dimSort === d.dimension && 'text-primary'"
                                    :data-title-tip="'Order the pages as the ' + d.name + ' codes run'">
                              <span x-text="d.name"></span>
                              <i x-show="dimSort === d.dimension" class="ph ph-sort-ascending"></i></button></th>
                        </template>
                      </tr>
                    </thead>
                    <template x-for="g in dimView === 'table' ? dimTable : []" :key="'tg-' + g.code">
                      <tbody>
                        <tr x-show="g.name" class="bg-base-200/70">
                          <td :colspan="patDims.length + 1" class="py-1.5">
                            <span class="sticky left-3 inline-flex items-baseline gap-2">
                              <span class="text-base font-semibold" :class="g.empty && 'italic font-normal'" x-text="g.name"></span>
                              <span class="text-sm tabular-nums text-base-content/50" x-text="g.units.length"></span></span></td>
                        </tr>
                        <template x-for="(r, i) in g.rows" :key="g.code + '|' + r.u.unit">
                          <tr class="cursor-pointer hover:bg-base-200/40"
                              @click="openPatternDeck(g.units, i, g.name || 'All pages')">
                            <td class="sticky left-0 z-10 bg-base-100 align-top min-w-40 max-w-56">
                              <div class="text-base truncate" x-text="r.u.label"></div>
                              <div class="text-sm text-base-content/40 truncate" x-text="r.u.host || r.u.repo"></div></td>
                            <template x-for="(cell, j) in r.cells" :key="g.code + '|' + r.u.unit + '|' + j">
                              <td class="align-top text-sm min-w-28 max-w-56" :class="patDims[j]?.dimension === dimSort && 'bg-base-200/60'"
                                  x-text="cell"></td>
                            </template>
                          </tr>
                        </template>
                      </tbody>
                    </template>
                  </table>
                </div>
              </div>
            </template>
          </section>
          <!-- ── UI / Gallery: every coded unit's shots, filtered ───────────────
               A gallery, not a list: the UI units (data/ui-units/) coded
               against its codebook, narrowed by the filter rows under the
               toolbar, in one section per code of the row whose label was
               picked (Job until another is), each unit a card with its shot,
               and a last section for the units that take none of its codes.
               Sectioning changes only how the cards are arranged, so it is the
               row's label rather than a control of its own. A grid
               is for scanning and a deck for reading (kits/swipe-deck.js), so
               the page scrolls and a card opens that section's units as a deck,
               one unit a slide. The warning edge means one thing: the unit's
               own code does a job a shared kit already does (hand_evidence).
               budget-drs units and their shots live in home and
               web-tools-private, read under a token. -->
          <section x-show="mapTab==='units'" x-init="patTrack($el.closest('[data-pane]'))">
            ${mapToolbar(`${scopeChips(true, 'gallery-top')}
                  <!-- What the All chips count by kind, the units the census
                       lists that no reader has coded, and which shot the cards
                       show, on one line under a phone's scope chips. -->
                  <div class="flex items-center gap-3 min-w-0 sm:ml-auto max-sm:w-full max-sm:justify-between">
                    <span class="text-sm tabular-nums max-sm:hidden" x-text="patKindLine(patShown)"></span>
                    <button type="button" x-show="patUncoded.length" @click="patUncodedOpen = !patUncodedOpen" :aria-pressed="String(patUncodedOpen)" data-at="uncoded"
                            class="${mapChip}" :class="patUncodedOpen ? '${mapChipOn}' : '${mapChipOff}'"><span class="tabular-nums" x-text="patUncoded.length + ' not coded'"></span></button>
                    ${shotSwitch}
                  </div>`)}

            <div x-show="patUncodedOpen" class="flex flex-col gap-2 mb-3 text-sm" data-at="uncoded-list">
              <template x-for="s in patUncodedOpen ? patUncodedBy : []" :key="'un-' + s.head">
                <div class="flex flex-wrap items-baseline gap-1.5">
                  <span x-show="s.head" class="w-full font-semibold text-base-content/60" x-text="s.head"></span>
                  <template x-for="c in s.units" :key="'un-' + c.u.unit">
                    <a :href="patUnitHref(c.u)" target="_blank" :aria-label="c.u.label + (c.at ? ', ' + c.at : '')" class="px-2 py-0.5 max-sm:py-1.5 rounded-md bg-base-200 hover:bg-primary/10 hover:text-primary"><span x-text="c.u.label"></span><span x-show="c.at" class="ml-1.5 font-mono text-base-content/60 break-all" x-text="c.at"></span></a>
                  </template>
                </div>
              </template>
            </div>

            <!-- The filters: a row of count chips for each dimension a page is
                 found by (patRowAxes: Job, Body, Frame), and under Job, while
                 Respond is picked, a row for its answers, each a respond form
                 (docs/forms/README.md). A chip narrows the
                 cards; its count is what it would show under the other rows'
                 picks. A row's label puts the cards in sections by that
                 dimension. Body and Frame's labels wear the outline each draws
                 on the shots (a colour in dimensions.csv: the body dashed,
                 each frame slot solid, labelled with its code's name), which
                 is the shots' legend. Ring stays in Dimensions: it is the
                 census's coverage scope, not something a reader browses by. -->
            <div x-show="patReg" class="flex flex-col gap-1.5 mb-3 text-sm">
              <template x-for="axis in patSeen.units ? patRowsDrawn : []" :key="'row-' + axis">
                <div class="${mapPillStrip} items-center gap-1" :class="axis === 'answer' ? 'pl-3' : ''" data-slot="frame:count-chips" :data-at="'row-' + axis">
                  <i x-show="axis === 'answer'" class="ph ph-arrow-elbow-down-right text-base text-base-content/40 shrink-0" aria-hidden="true"></i>
                  <button type="button" @click="patAxis = axis" :aria-pressed="patAxis === axis"
                          :data-title-tip="(patAxis === axis ? 'The cards are in sections by ' : 'Put the cards in sections by ') + patDimName(axis)"
                          class="shrink-0 mr-1 inline-flex items-center gap-1.5 rounded-md py-1 transition-colors"
                          :class="patAxis === axis ? 'text-primary font-medium' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-rows text-base" :class="patAxis === axis ? '' : 'opacity-40'"></i>
                    <span x-show="patDimColor(axis)" class="w-4 h-2.5 rounded-sm shrink-0" aria-hidden="true"
                          :style="{ border: '2px ' + (axis === 'body' ? 'dashed ' : 'solid ') + patDimColor(axis) }"></span>
                    <span x-text="patDimName(axis)"></span></button>
                  <button type="button" @click="patPickSet(axis, '')" :aria-pressed="!patPick[axis]"
                          class="${mapChip}" :class="!patPick[axis] ? '${mapChipOn}' : '${mapChipOff}'">
                    <span>All</span><span class="opacity-60 tabular-nums" x-text="patFacet(axis).all"></span></button>
                  <template x-for="o in patFacet(axis).items" :key="axis + '|' + o.code">
                    <button type="button" @click="patPickSet(axis, patPick[axis] === o.code ? '' : o.code)" :aria-pressed="patPick[axis] === o.code" :data-at="'chip-' + axis + '-' + o.code"
                            :data-title-tip="o.tip"
                            class="${mapChip}" :class="patPick[axis] === o.code ? '${mapChipOn}' : o.n ? '${mapChipOff}' : '${mapChipNone}'">
                      <span x-text="o.name"></span><span class="opacity-60 tabular-nums" x-text="o.n"></span></button>
                  </template>
                </div>
              </template>
            </div>

            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patSeen.units && patReg">
              <div class="flex flex-col gap-4">

                <p x-show="patNote" class="text-sm text-warning/80" x-text="patNote"></p>
                <p x-show="!patShown.length" class="text-base text-base-content/50 py-6">No page matches these filters. <button type="button" class="link link-hover text-primary" @click="patClear()">Clear them</button></p>

                <!-- No row of jumps to the sections: it repeated the sectioning
                     row's names and counts under it, and a chip there reaches
                     a section's units directly. A held header still names the
                     section in view. -->

                <!-- The current card, under the held section header: the card
                     the header's "n / m" counts, named with its kind, its app,
                     its address and, where the width allows, its codes on the
                     other dimensions, with any failed check and the
                     repeated-kit mark at the end. The anchor is sticky and zero-height, so
                     the strip overlays the cards rather than taking a row of
                     its own, and nothing below it moves when it appears; the
                     negative margin returns the gap the column puts after it.
                     It shows only while a section is held, and only where the
                     pane is narrower than @2xl, a phone or a pane beside a
                     docked deck: there the cards run one to a row, so one card
                     is the current one, where a wider grid has a row of them and each
                     card's footer says the same things. Section headers sit
                     above it (z-20, or z-10 and later in the DOM on the
                     pinned phone stack), so an arriving header passes over it. -->
                <div data-pat-strip class="sticky z-10 h-0 -mb-4 @2xl:hidden" :style="{ top: 'calc(var(--map-stack-h, 0px) + ' + patHeadH + 'px)' }">
                  <template x-if="patCur">
                    <div data-pat-cardbar
                         class="absolute inset-x-0 top-0 flex items-center gap-2 min-w-0 whitespace-nowrap px-2.5 py-1 rounded-b-lg border border-t-0 border-base-300 bg-base-200/95 shadow-sm text-sm">
                      <i class="ph text-base text-base-content/50 shrink-0" :class="patKindIcon(patCur.u)"
                         :data-title-tip="patCur.u.kind + (patCur.u.app_ring !== '' ? ', ring ' + patCur.u.app_ring : '')"></i>
                      <button type="button" class="font-medium truncate max-w-[50%] shrink-0 hover:text-primary"
                              @click="openPatternDeck(patCur.g.units, patCur.i, patCur.g.name)"
                              x-text="patCur.u.label"></button>
                      <span class="badge badge-xs badge-ghost shrink-0 max-sm:hidden" x-text="patApp(patCur.u)"></span>
                      <code class="font-mono text-xs text-base-content/50 truncate min-w-0" x-text="patAddr(patCur.u)"></code>
                      <span class="text-xs text-base-content/40 truncate min-w-0 flex-1 max-md:hidden"
                            x-text="patOthers(patCur.u, patAxis)"></span>
                      <span class="ml-auto flex items-center gap-1.5 shrink-0">
                        <i x-show="patDeclared(patCur.u)?.state === 'fails'" class="ph ph-seal-warning text-base text-warning"
                           :data-title-tip="patDeclared(patCur.u)?.tip"></i>
                        <i x-show="patCur.u.hand_evidence" class="ph ph-hand text-base text-warning"
                           data-title-tip="${HAND_TIP}"></i>
                        <a x-show="/^[?]/.test(patAddr(patCur.u))" :href="patAddr(patCur.u)"
                           class="text-base text-base-content/40 hover:text-primary" data-title-tip="Open this view">
                          <i class="ph ph-arrow-square-out"></i></a>
                      </span>
                    </div>
                  </template>
                </div>

                <!-- Declared a Card grid (data/ui-units/codebook.md, "Declaring
                     a pattern in markup"): each section's held header is an
                     item group, each card an item, its shot the item's body. -->
                <div class="flex flex-col gap-4" data-pattern="card-grid" data-part="list">
                <template x-for="g in patSections" :key="g.code">
                  <section :id="'pat-' + g.code" class="pt-4 flex flex-col gap-2">
                    <!-- The section's header row, one line where the
                         kinds fit beside the name and two on a phone, each
                         no taller than its name: the deck button's phone-sized
                         hit area overhangs the row (negative margin) rather
                         than setting its height. Held at the top of the Map
                         pane (the pane is the scroller) while the section's
                         cards pass under it, and the next section's header
                         takes its place as it arrives.

                         The badge is the section's size in flow and the
                         reader's place while held, "n / m", n being the first
                         card not under the header (patTrack); it darkens only
                         while held, the one state its colour marks. The kinds
                         it counts follow. The code, its test and its gloss are
                         the name's tip; Dimensions has the rest. -->
                    <div data-pat-head data-part="group" data-map-sticky="group" class="sticky top-0 z-20 bg-base-100 py-1.5 border-b border-base-200 flex max-sm:flex-wrap items-center gap-2.5 max-sm:gap-y-0.5 min-w-0 whitespace-nowrap ${mapStickGroup}">
                      <span class="text-lg font-semibold truncate max-w-[55%] min-w-0"
                            :data-title-tip="patTip(g)" x-text="g.name"></span>
                      <span class="badge badge-sm tabular-nums shrink-0" data-part="meta"
                            :class="patAt.code === g.code ? 'badge-neutral' : 'badge-ghost'"
                            x-text="patAt.code === g.code ? patAt.n + ' / ' + g.units.length : g.units.length"></span>
                      <span class="min-w-0 flex-1 truncate max-sm:order-last max-sm:basis-full max-sm:whitespace-normal text-sm text-base-content/60 tabular-nums" data-part="summary" x-text="patKindLine(g.units)"></span>
                      <!-- The deck door wears exactly swipeDeck.entry.cls()
                           (deck-entry-parity.test.mjs holds it), so its place
                           in the strip rides on this wrapper. -->
                      <span class="ml-auto shrink-0 flex -my-1 max-sm:-my-2.5" data-part="actions">
                        <button type="button" x-show="g.units.length > 1"
                                @click="openPatternDeck(g.units, 0, g.name)"
                                class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                                :data-title-tip="'Read ' + plural(g.units.length, 'page') + ' one at a time'">
                          <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button></span>
                    </div>
                    <!-- What draws a Body code, the dimension whose codes name
                         kits, and what its declarations showed. The
                         kit is defined, in codes.csv's kits cell; the counts are
                         observed, from each unit's built_on and instances.csv. -->
                    <div x-show="patAxis === 'body' && !g.empty"
                         class="flex items-center gap-x-5 gap-y-1 flex-wrap text-sm text-base-content/60">
                      <span class="inline-flex items-center gap-1.5"
                            :data-title-tip="g.kits ? 'codes.csv names the kits that draw this code; a page counts when its built_on calls one of them' : 'codes.csv names no kit for this code, so each page coded with it draws its own'">
                        <i class="ph ph-toolbox text-base"></i>
                        <span x-text="g.kits ? 'Drawn by ' + g.kits + ' in ' + g.drawn + ' of ' + g.units.length : 'No shared kit draws it'"></span></span>
                      <span x-show="g.declared" class="inline-flex items-center gap-1.5"
                            data-title-tip="pages whose markup carries data-pattern with this code (instances.csv), and how many kept the code's promise when the page was driven headless">
                        <i class="ph ph-seal-check text-base"></i>
                        <span x-text="g.declared + ' declare it in markup, ' + g.holds + ' hold'"></span></span>
                    </div>
                    <!-- The Pages gallery's card, at the Pages gallery's size: a
                         frame holding the shot and, inside it, a tinted footer,
                         so the card's name reads as part of the card rather
                         than as text under it. The footer says what the
                         current-card strip says on a phone: the unit's kind,
                         name, any failed check and its repeated-kit mark, then its address
                         and app. The shot is cut from the top, a phone one to a
                         square and a desktop one to 16:10, each already
                         starting where the unit's own content does
                         (node/build/ui-shots.mjs, THE FOCUS); it keeps its
                         full width, so a short unit ends early rather than
                         being trimmed at both edges. -->
                    <!-- Columns follow the PANE, not the window (container
                         queries on the app's <main>): a deck docked beside the
                         Gallery pads <main>, and a pane narrowed to a phone's
                         width gets a phone's single column and its strip. -->
                    <div class="grid gap-4 mt-1"
                         :class="patShot === 'phone' ? 'grid-cols-1 @2xl:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4' : 'grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3'">
                      <template x-for="(u, i) in g.units" :key="g.code + '|' + u.unit">
                        <button type="button" data-pat-card data-part="item" :data-unit="u.unit" @click="openPatternDeck(g.units, i, g.name)"
                                class="group card bg-base-100 border shadow-sm overflow-hidden text-left min-w-0 transition-colors"
                                :class="[u.hand_evidence ? 'border-warning/70 hover:border-warning' : 'border-base-300 hover:border-primary/60',
                                         patDeckUnit === u.unit ? 'ring-2 ring-[var(--color-primary)] ring-offset-2 ring-offset-base-100' : '']">
                          <div class="relative w-full overflow-hidden bg-base-200/40 border-b border-base-300" data-part="body"
                               :class="patShot === 'phone' ? 'aspect-square' : 'aspect-[16/10]'">
                            <!-- The image and, over it, the unit's slots: the wrapper
                                 is the image's own size, so a mark's place is
                                 a share of the image whatever the card crops. -->
                            <div x-show="patThumb(u, patShot)" class="relative">
                              <img :src="patThumb(u, patShot)" alt="" loading="lazy" class="block w-full h-auto">
                              <div x-html="shotMarks(u, patShot, { page: true })"></div>
                            </div>
                            <div x-show="!patThumb(u, patShot)" class="w-full h-full grid place-items-center text-base-content/25">
                              <i class="ph ph-image-broken text-3xl"></i></div>
                          </div>
                          <div class="px-3 py-2 bg-base-200/60 flex flex-col gap-0.5 min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph text-base text-base-content/50 shrink-0" :class="patKindIcon(u)" data-part="meta"
                                 :data-title-tip="u.kind + (u.app_ring !== '' ? ', ring ' + u.app_ring : '')"></i>
                              <span class="font-semibold truncate group-hover:text-primary" data-part="title"
                                    :class="patAt.code === g.code && patAt.n === i + 1 && '@max-2xl:text-primary'" x-text="u.label"></span>
                              <span class="grow"></span>
                              <i x-show="u.hand_evidence" class="ph ph-hand text-base text-warning shrink-0"
                                 data-title-tip="${HAND_TIP}"></i>
                              <i x-show="patDeclared(u)?.state === 'fails'" class="ph ph-seal-warning text-base text-warning shrink-0"
                                 :data-title-tip="patDeclared(u)?.tip"></i>
                            </div>
                            <div class="flex items-center gap-2 min-w-0" data-part="meta">
                              <code class="font-mono text-xs text-base-content/50 truncate min-w-0" x-text="patAddr(u)"></code>
                              <span class="grow"></span>
                              <span x-show="patApp(u) !== 'Web Tools'" class="badge badge-xs badge-ghost shrink-0" x-text="patApp(u)"></span>
                            </div>
                          </div>
                        </button>
                      </template>
                    </div>
                  </section>
                </template>
                </div>
                <p x-show="patEmptyCodes.length" class="text-sm text-base-content/40 pt-4 border-t border-base-200"
                   x-text="'No page is coded ' + patEmptyCodes.join(', ') + '.'"></p>
                <p x-show="!patRows.length" class="text-sm text-base-content/40">No coded page matches the current filter.</p>
              </div>
            </template>
          </section>
      `,

      // The dimensions the Gallery filters by, each a row of chips, and the
      // one whose label sorts the cards into sections. Job first, since a page
      // is built by finding the job it does and reusing a form that serves it
      // (docs/forms/README.md); Body and Frame are the two the markup
      // declares and the shots outline. Answer is Respond's finer tag there,
      // so its row shows only while Respond is picked (patRowsDrawn). The
      // codes picked are patPick (kits/map-patterns.js).
      patRowAxes: ['job', 'body', 'frame'],
      patOnlyDefs: [
        { k: 'hand', label: 'redo a kit\'s job', tone: 'badge-warning',
          tip: 'pages whose own code does a job a shared kit already does' },
        { k: 'phone', label: 'own phone layout', tone: 'badge-ghost',
          tip: 'something besides the width changes below 640 pixels: a region stacks, hides, switches or takes over. Pages coded Wrap cost or Squeeze, where the width breaks the layout, are left out' },
      ],
      patScope: '',
      // Dimensions: drawn one block per dimension ('dims') or as one table of
      // units by dimensions ('table'); the code picked, as 'dimension|code',
      // blank until one is; and the column the table is sorted by.
      dimView: 'dims',
      dimPick: '',
      openDetail, closeDetail,
      dimSort: 'job',
      // The Gallery section whose header is held at the top of the pane, and
      // the 1-based index of its first card not under that header.
      patAt: { code: '', n: 0 },
      // The held header's height, where the current-card strip pins under it.
      patHeadH: 41,
      // The unit the open deck shows, ringed among the Gallery's cards.
      patDeckUnit: '',
      _patTrack: null,
      // ── Browser / Forms ────────────────────────────────────────────────
      // The estate's forms as one set (docs/forms/README.md defines a form):
      // a call form per answer in codes.csv or in the README's table, an
      // object form per subject in docs/subjects.csv, and the inbox the
      // README names. A form's pages are the coded units that carry it, read
      // through loadPatterns; a type the coding names that is none of these is
      // not a form yet, so it is left to the coding. The book column
      // says which the README names, and a card quotes the README's own row.
      formsReg: null,
      formsLoading: false,
      formsErr: '',
      formSel: (() => { try { const q = new URLSearchParams(location.search); return q.get('tab') === 'forms' ? q.get('form') : null; } catch { return null; } })(),
      // The job the pages are narrowed to, '' for every job.
      formJob: '',
      loadForms(){
        return Promise.all([this.loadPatterns(), this.readOnce('formsReg', 'forms', 'Forms', async gh => {
          const [[md, subjects]] = await Promise.all([Promise.all([FORMS_DOC, SUBJECTS].map(async p => (await gh.get(p)).text)),
            // Without it a cell shows its Markdown as written.
            sheetMarked().catch(e => this.noteOf(e, 'The README\'s words show as written'))]);
          return { readme: formsReadme(md), subjects: window.Csv.rows(subjects) };
        })]);
      },
      // The README's words without their markup, for matching a name in them.
      formPlain(s){ return String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, ''); },
      // A README cell as written, its links resolved from docs/forms/ to the
      // file on GitHub, since the cell's relative paths mean nothing here.
      formMd(s){
        return inlineMd(s, h => window.RepoAddress?.github.blob(this.hub(), useRef(),
          new URL(h, 'https://hub/' + FORMS_DOC).pathname.slice(1)));
      },
      get formGroupsAll(){
        const reg = this.formsReg, pat = this.patReg;
        if (!reg || !pat) return [];
        const split = list, rows = pat.rows, readme = reg.readme;
        // An article before the name, so "the Approve page" names no page form.
        const named = this.formPlain([...Object.values(readme.jobs).map(j => j.forms), ...Object.values(readme.answers).map(a => a.form)].join(' ; '));
        const names = key => new RegExp('\\b(a|an|the) ' + key.replace(/-/g, '[- ]') + '\\b', 'i').test(named);
        const inJob = u => !this.formJob || split(u.job).includes(this.formJob);
        const row = (o, units) => ({ ...o, all: units, units: units.filter(inJob) });
        // The coding marks a type it is unsure of with ?, on the same key.
        const typed = key => rows.filter(u => String(u.form || '').replace(/\?$/, '') === key);
        const codes = pat.codes.filter(c => c.axis === 'answer');
        const call = [
          ...codes.map(c => row({
            id: 'answer:' + c.code, group: 'Call', name: c.name, icon: c.icon || 'ph-chat-circle',
            gloss: c.gloss, test: c.test, foil: c.not_to_confuse, readme: readme.answers[c.code] || null,
            named: !!readme.answers[c.code], source: UI_CODES,
          }, rows.filter(u => split(u.answer).includes(c.code)))),
          // An answer the README names and codes.csv has no row for: its pages
          // are the ones typed with its name and those its row there links.
          ...Object.entries(readme.answers).filter(([k]) => !codes.some(c => c.code === k)).map(([k, a]) => row({
            id: 'answer:' + k, group: 'Call', name: k[0].toUpperCase() + k.slice(1), icon: 'ph-chat-circle',
            gloss: a.reader, readme: a, named: true, source: FORMS_DOC,
          }, rows.filter(u => typed(k).includes(u) || linked(a.form).some(p => u.repo === 'web-tools' && list(u.files).includes(p) && /^pages\//.test(p))))),
        ];
        const object = [
          ...reg.subjects.map(s => row({
            id: 'subject:' + s.key, group: 'Object', name: s.label, icon: s.icon || 'ph-square',
            gloss: s.gloss, carrier: s.carrier, detect: s.detect, needs: s.needs,
            named: names(s.key), source: SUBJECTS,
          }, typed(s.key))),
          row({ id: 'inbox', group: 'Object', name: 'Inbox', icon: 'ph-tray', note: readme.inbox,
                named: names('inbox'), source: FORMS_DOC },
              rows.filter(u => split(u.job).includes('respond') && split(u.job).includes('follow'))),
        ];
        const made = rows => rows.filter(r => r.all.length), all = [...call, ...object];
        return [
          { key: 'call', label: 'Call forms', rows: made(call) },
          { key: 'object', label: 'Object forms', rows: made(object) },
          { key: 'none', label: 'No page coded', rows: all.filter(r => !r.all.length) },
        ].filter(g => g.rows.length);
      },
      // A job leaves the forms that have a page doing it.
      get formGroups(){
        return this.formGroupsAll.map(g => ({ ...g, rows: g.rows.filter(r => !this.formJob || r.units.length) })).filter(g => g.rows.length);
      },
      get formRowsAll(){ return this.formGroupsAll.flatMap(g => g.rows); },
      get formRows(){ return this.formGroups.flatMap(g => g.rows); },
      get formIds(){ return this.formRows.map(r => r.id + ':' + r.units.length).join(' '); },
      // The forms listed and the pages that carry them, under the job filter.
      get formTally(){
        const rows = this.formRows.filter(r => r.units.length);
        return { forms: rows.length, pages: new Set(rows.flatMap(r => r.units.map(u => u.unit))).size };
      },
      // The job chips: every job code, with the pages of these forms that do
      // it, which is what the chip leaves.
      get formPages(){ return [...new Map(this.formRowsAll.flatMap(r => r.all.map(u => [u.unit, u]))).values()]; },
      get formJobs(){
        const pages = this.formPages;
        return (this.patReg?.codes || []).filter(c => c.axis === 'job').map(c => ({
          code: c.code, name: c.name, tip: c.gloss, n: pages.filter(u => list(u.job).includes(c.code)).length }));
      },
      // The jobs every page of a form does; a page's caption adds its others.
      formJobsShared(units){
        return units.length ? list(units[0].job).filter(j => units.every(u => list(u.job).includes(j))) : [];
      },
      // A foil as its parts: a button for each that names another answer's
      // form, and as written where it names none.
      formFoils(r){
        const parts = String(r.foil || '').split(/;\s*/).filter(Boolean);
        return parts.map(p => {
          const f = this.formRowsAll.find(x => x.id === 'answer:' + p.split(',')[0].trim());
          return f ? '<button type="button" data-form-to="' + esc(f.id) + '" class="btn btn-sm btn-outline gap-1.5 font-normal"><i class="ph ' + esc(f.icon) + ' text-base" aria-hidden="true"></i>' + esc(f.name) + '</button>'
            : '<span>' + esc(p) + '</span>';
        }).join(' ');
      },
      formCard(r){
        const esc = window.esc;
        // The look first, since a form is what a reader recognizes before
        // reading: the pages' shots side by side, then the facts as one list,
        // labels in a column of their own beside the values.
        const kind = this.patShot === 'phone' ? 'phone' : 'desk';
        const shared = this.formJobsShared(r.all), jobs = js => js.map(j => this.patCodeName('job', j)).join(', ');
        const shots = r.units.map((u, i) => {
          const file = this.patShotFile(u, kind), more = jobs(list(u.job).filter(j => !shared.includes(j)));
          return '<button type="button" data-form-unit="' + i + '" class="card bg-base-100 border border-base-300 hover:border-primary/60 shadow-sm overflow-hidden text-left min-w-0 transition-colors">'
            + '<div class="relative w-full overflow-hidden bg-base-200/40 border-b border-base-300 ' + (kind === 'phone' ? 'aspect-square' : 'aspect-[16/10]') + '">'
            + (file ? '<div class="relative">' + this.patImg(file, 'block w-full h-auto') + this.shotMarks(u, kind, { page: true }) + '</div>'
                   : '<div class="w-full h-full grid place-items-center text-base-content/25"><i class="ph ph-image-broken text-3xl"></i></div>')
            + '</div><div class="px-3 py-1.5 text-sm flex gap-2 min-w-0"><span class="truncate">' + esc(u.label) + '</span>'
            + (more ? '<span class="ml-auto shrink-0 text-base-content/60">' + esc(more) + '</span>' : '') + '</div></button>';
        }).join('');
        const pages = r.units.length ? '<div class="grid gap-3 grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-4">' + shots + '</div>' : '';
        const count = '<span class="tabular-nums">' + r.units.length + ' of ' + r.all.length + '</span>';
        const fact = (label, html) => html ? '<dt class="text-sm font-semibold text-base-content/60 pt-0.5">' + label + '</dt><dd class="min-w-0 wrap-anywhere">' + html + '</dd>' : '';
        const at = (path, frag = '') => esc((window.RepoAddress?.github.blob(this.hub(), useRef(), path) || '#') + frag);
        // The list's open book where the README names the form, and the row's own file.
        const src = (path, icon) => ' <a href="' + at(path) + '" target="_blank" aria-label="' + esc(path) + '" data-title-tip="' + esc(path)
          + '" class="inline-block align-middle text-base-content/50 hover:text-primary"><i class="ph ' + icon + ' text-lg" aria-hidden="true"></i></a>';
        const srcs = (r.named ? src(FORMS_DOC, 'ph-book-open') : '') + (r.source !== FORMS_DOC ? src(r.source, 'ph-file-csv') : '');
        const readme = r.readme || {};
        const formLabel = '<a href="' + at(FORMS_DOC, r.readme ? '#call-forms' : '#jobs') + '" target="_blank" class="link link-hover">Form</a>';
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-form-detail="' + esc(r.id) + '">'
          + (r.gloss ? '<p>' + this.formMd(r.gloss) + srcs + '</p>' : '')
          + pages
          + '<dl class="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] max-sm:grid-cols-1 gap-x-4 gap-y-2 max-sm:gap-y-0 max-sm:[&>dd]:mb-2">'
          + fact(formLabel, this.formMd(readme.form))
          + fact('Lands in', this.formMd(readme.lands))
          + fact(formLabel, r.note ? this.formMd(r.note) + (r.gloss ? '' : srcs) : '')
          + fact('Test', esc(r.test || '')) + fact('Not to confuse with', this.formFoils(r))
          + fact('Drawn by', esc(r.carrier || '')) + fact('Recognized by', esc(r.detect || ''))
          + fact('Shown', r.units.length !== r.all.length ? count : '') + fact('Job', r.group === 'Object' ? esc(jobs(shared)) : '')
          + '</dl></article>';
      },
      formDrawn(el){
        const r = this.formRows.find(x => x.id === el.querySelector('[data-form-detail]')?.dataset.formDetail);
        if (!r) return;
        for (const b of el.querySelectorAll('[data-form-unit]'))
          b.addEventListener('click', () => this.openPatternDeck(r.units, Number(b.dataset.formUnit), r.name));
        // A form the picked job leaves out comes back with every job.
        for (const b of el.querySelectorAll('[data-form-to]'))
          b.addEventListener('click', () => {
            if (!this.formRows.some(x => x.id === b.dataset.formTo)) this.formJob = '';
            this.addressed({ form: b.dataset.formTo });
            this.syncFormAddress();
          });
      },
      // Stamped on a pick only, so a bare ?tab=forms is not rewritten with the
      // first row the mount selects.
      syncFormAddress(){
        if (this.mapTab === 'forms') window.__app?.setMapCtx?.({ form: this.formSel || '' });
      },
      formsMount(root){
        return this.strip(root, { sel: 'formSel', rows: () => this.formRows, name: r => ({ title: r.name }),
          card: r => this.formCard(r), drawn: el => this.formDrawn(el), picked: () => this.syncFormAddress(),
          noun: 'form', splitter: 'map-forms', listMax: 'max-h-[min(30dvh,13rem)]', deck: { title: 'Forms', icon: 'ph-identification-card' } });
      },
      // The sections the Gallery draws: the chosen dimension's codes that have
      // units, then the units that take none of its codes, as Dimensions lists
      // them, so no unit leaves the Gallery for want of a code (the shell and
      // the frames that host a page do no job of their own). Codes with no
      // units are named in one line.
      get patSections(){
        const rows = this.patShown;
        return this.dimGroupsOf(this.patAxis, this.patGroupsOf(this.patAxis, rows), rows).filter(g => g.units.length);
      },
      get patEmptyCodes(){ return this.patGroups.filter(g => !g.units.length).map(g => g.name); },
      // The card the held header counts, with its section and index; null while
      // no section is held.
      get patCur(){
        const g = this.patSections.find(s => s.code === this.patAt.code);
        const u = g?.units[this.patAt.n - 1];
        return u ? { g, u, i: this.patAt.n - 1 } : null;
      },
      patKindIcon(u){
        return { tab: 'ph-tabs', view: 'ph-app-window', page: 'ph-file-html',
                 'framed page': 'ph-frame-corners', shell: 'ph-browser' }[u.kind] || 'ph-square';
      },
      patApp(u){ return u.host ? u.host.replace(/ app$/, '') : u.repo; },
      // A unit's codes on the dimensions the Gallery filters by, and its
      // answer, other than the one its sections are by, as "Body List · Frame
      // Tabs, Lede". The deck's slide carries every dimension.
      patOthers(u, axis){
        return this.patDims.filter(d => d.dimension !== axis && [...this.patRowAxes, 'answer'].includes(d.dimension)).map(d => {
          const names = this.patCodesOf(u, d.dimension).map(c => this.patCodeName(d.dimension, c));
          return names.length ? d.name + ' ' + names.join(', ') : '';
        }).filter(Boolean).join(' · ');
      },
      // A section header's tip: its code, its test and its whole gloss, which
      // the one-line header cuts short.
      patTip(g){
        return [g.codeLabel, g.gloss, g.test ? 'Test: ' + g.test : ''].filter(Boolean).join(' · ');
      },
      // Keeps patAt current as the Map pane scrolls, once per frame: the
      // section whose top has passed the header stack is the held one, and n is
      // its first card whose bottom clears the held header. A regrouping
      // starts it over.
      patTrack(pane){
        if (!pane || this._patTrack) return;
        let frame = 0;
        const read = () => {
          frame = 0;
          if (this.mapTab !== 'units') return;
          const headEl = pane.querySelector('[data-pat-head]');
          const top = pane.getBoundingClientRect().top + (headEl ? parseFloat(getComputedStyle(headEl).top) || 0 : 0);
          const bar = pane.querySelector('[data-pat-cardbar]');
          const barH = bar ? bar.getBoundingClientRect().height : 0;
          let at = { code: '', n: 0 };
          for (const sec of pane.querySelectorAll('section[id^="pat-"]')) {
            const r = sec.getBoundingClientRect();
            if (r.top > top + 1 || r.bottom <= top) continue;
            const head = sec.querySelector('[data-pat-head]')?.getBoundingClientRect();
            const cards = [...sec.querySelectorAll('[data-pat-card]')];
            if (head && Math.round(head.height) !== this.patHeadH) this.patHeadH = Math.round(head.height);
            const line = (head ? head.bottom : top) + barH;
            const i = cards.findIndex(c => c.getBoundingClientRect().bottom > line + 8);
            at = { code: sec.id.slice(4), n: i < 0 ? cards.length : i + 1 };
            break;
          }
          if (at.code !== this.patAt.code || at.n !== this.patAt.n) this.patAt = at;
        };
        pane.addEventListener('scroll', () => { frame ||= requestAnimationFrame(read); }, { passive: true });
        const restart = () => { this.patAt = { code: '', n: 0 }; this.$nextTick(read); };
        this.$watch('patAxis', restart);
        this.$watch('patPick', restart);
        this.$watch('patOnly', restart);
        this._patTrack = read;
      },
      patJump(code){ document.getElementById('pat-' + code)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      // The repositories the pages belong to, one at a time, most pages first.
      get patScopes(){
        const n = new Map(), over = {};
        for (const u of this.patReg?.rows || []) {
          n.set(u.repo, (n.get(u.repo) || 0) + 1);
          if (u.kind === 'overlay') over[u.repo] = (over[u.repo] || 0) + 1;
        }
        return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([repo, n]) => ({ key: repo, label: repo, tone: 'badge-ghost', hit: u => u.repo === repo, n, overlays: over[repo] || 0 }));
      },
      // Units counted by kind: "84 tabs · 24 views · 38 pages".
      patKindLine(units){
        const n = {};
        for (const u of units || []) n[kindOf(u)] = (n[kindOf(u)] || 0) + 1;
        return KIND_WORDS.filter(([k]) => n[k]).map(([k, one, many]) => n[k] + ' ' + (n[k] === 1 ? one : many)).join(' · ');
      },
      // The units the census lists that no reader has coded, in the scope picked.
      patUncodedOpen: false,
      get patUncoded(){ return (this.patReg?.uncoded || []).filter(u => !this.patScope || u.repo === this.patScope); },
      // Those units under their repositories. A name two of them share carries
      // the end of its path, as much of it as tells them apart.
      get patUncodedBy(){
        const all = this.patUncoded, repos = [...new Set(all.map(u => u.repo))];
        const tail = (u, n) => String(u.address || u.unit).split('/').slice(-n).join('/');
        return repos.map(repo => {
          const mine = all.filter(u => u.repo === repo);
          return { head: repos.length > 1 ? repo : '', units: mine.map(u => {
            const twins = mine.filter(x => x !== u && x.label === u.label);
            let n = 1;
            while (n < 9 && twins.some(x => tail(x, n) === tail(u, n))) n++;
            return { u, at: twins.length ? tail(u, n) : '' };
          }) };
        });
      },
      patUnitHref(u){
        const a = this.patAddr(u);
        if (/^[?]/.test(a)) return a;
        const repo = this.hub().split('/')[0] + '/' + u.repo;
        return window.RepoAddress?.github.blob(repo, repo === this.hub() ? useRef() : 'main', String(u.files || '').split(';')[0] || a) || '#';
      },
      // Units under the opening words their names share ("Map: Browser"), each
      // with its place in the list the deck opens; a name that shares none
      // comes first, whole.
      dimChips(units){
        const cut = u => /^(.*?) › (.+)$/.exec(u.label) || /^(.*?): (.+)$/.exec(u.label) || [, '', u.label];
        const n = {};
        for (const u of units) { const [, h] = cut(u); if (h) n[h] = (n[h] || 0) + 1; }
        const by = new Map([['', []]]);
        units.forEach((u, i) => {
          const [, h, rest] = cut(u), head = n[h] > 1 ? h : '';
          if (!by.has(head)) by.set(head, []);
          by.get(head).push({ u, i, name: head ? rest : u.label });
        });
        return [...by].filter(([, chips]) => chips.length).map(([head, chips]) => ({ head, chips }));
      },
      // A repository chip's count: its pages under the repeats-a-kit chip and,
      // in the Gallery, under every other filter as well.
      patScopeCount(r, gallery){
        return (this.patReg?.rows || []).filter(u => r.hit(u) && (!this.patOnly.hand || u.hand_evidence)
          && (!gallery || this.patMatch(u))).length;
      },
      get patRows(){
        const reg = this.patReg, scope = this.patScope, { hand } = this.patOnly;
        return patRowsOf([reg, scope, hand], () => {
          const d = this.patScopes.find(x => x.key === scope);
          return (reg?.rows || []).filter(u => (!d || d.hit(u)) && (!hand || u.hand_evidence));
        });
      },
      // ── UI / Patterns ─────────────────────────────────────────────────────
      // One row per body code, most used first, with the units coded with it.
      // Where the code's parts can be declared, the units the markup check
      // loaded come first, those that declare it ahead of those that do not;
      // the rest keep the Gallery's order.
      get patLedger(){
        const R = this.patReg;
        if (!R) return [];
        const order = (a, b) => (+a.app_ring - +b.app_ring) || a.label.localeCompare(b.label);
        return (R.codes || []).filter(c => c.axis === 'body').map(c => {
          const r = { code: c.code, name: c.name, gloss: c.gloss, icon: c.icon, parts: !!c.parts };
          r.units = (R.rows || []).filter(u => u.body === c.code).sort((a, b) => this.patState(r, a) - this.patState(r, b) || order(a, b));
          const all = r.units.length;
          if (this.patCheck >= 0) r.units = r.units.filter(u => this.patState(r, u) === this.patCheck);
          return { ...r, all, coded: r.units.length };
        }).sort((a, b) => b.all - a.all || a.name.localeCompare(b.name));
      },
      // What the markup check found of a unit on its pattern's row: 0 declares
      // the pattern, 1 loaded and does not, 2 not loaded.
      patState(r, u){ return checkOf.body(u); },
      patTone(r, u){ return this.patKey[this.patState(r, u)].tone; },
      // The key's three states, each a switch that leaves its squares.
      patCheck: -1,
      patKey: [
        { label: 'declares it in markup', tone: 'bg-primary' },
        { label: 'does not', tone: 'bg-warning' },
        { label: 'not checked', tone: 'bg-base-content/25' },
      ],
      get patKeyCounts(){
        const rows = (this.patReg?.rows || []).filter(u => (this.patReg.codes || []).some(c => c.axis === 'body' && c.code === u.body));
        return this.patKey.map((k, i) => ({ ...k, n: rows.filter(u => this.patState({ code: u.body }, u) === i).length }));
      },
      // When the check read the pages: the dates of the commits instances.csv
      // names, first to last, read once Patterns opens. patUndated counts the
      // units whose commit gave no date, which the range leaves out.
      patCheckedOn: '',
      patUndated: 0,
      async loadCheckDates(){
        await this.loadPatterns();
        if ((this.patCheckedOn && !this.patUndated) || !this.patReg) return;
        const at = new Map();
        for (const u of this.patReg.rows) if (u.inst?.read_at) at.set(u.inst.read_at, u.repo);
        const owner = this.hub().split('/')[0];
        const dates = Object.fromEntries(await Promise.all([...at].map(([sha, repo]) =>
          new window.GH({ token: window.TOKEN, repo: owner + '/' + repo }).commit(sha)
            .then(c => String(c?.commit?.committer?.date || '').slice(0, 10), (e) => { window.__note?.(e, { where: 'alpineComponents/map-units.js', why: 'The check\'s dates leave out commit ' + sha.slice(0, 7) }); return ''; }).then(d => [sha, d]))));
        const days = Object.values(dates).filter(Boolean).sort();
        this.patUndated = this.patReg.rows.filter(u => u.inst?.read_at && !dates[u.inst.read_at]).length;
        if (days.length) this.patCheckedOn = [...new Set([days[0], days.at(-1)])].join(' → ');
      },
      // A pattern's wireframe, the one the unit cards draw (bodySketch).
      patSketch(code, icon){ return bodySketch(code, icon); },
      get patDims(){ return this.patReg?.dims || []; },
      // One row per code of a dimension, with the units in scope that take it:
      // the Gallery's sections and the Dimensions subview's category rows are
      // the same rows. A reader's new:<code> proposal joins as a row of its own,
      // unnamed, until synthesis settles it. Ring is ordinal, so its rows keep
      // their order; every other dimension's run most used first.
      //
      // Where a code names the kits that draw it, `drawn` counts the units
      // whose built_on calls one of them (callsKit).
      patGroupsOf(axis, rows = this.patRows){
        const order = (a, b) => (+a.app_ring - +b.app_ring) || a.label.localeCompare(b.label);
        const defs = (this.patReg?.codes || []).filter(c => c.axis === axis);
        const known = new Set(defs.map(c => c.code));
        const codes = new Map(rows.map(u => [u, this.patCodesOf(u, axis)]));
        const extra = [...new Set([...codes.values()].flat())]
          .filter(c => !known.has(c))
          .map(c => ({ axis, code: c, name: c, gloss: 'proposed by a reader, not yet a row of codes.csv', kits: '', proposed: true }));
        const groups = [...defs, ...extra].map(c => {
          const units = rows.filter(u => codes.get(u).includes(c.code)).sort(order);
          const kits = list(c.kits);
          const drawn = units.filter(u => list(u.built_on).some(b => callsKit(b, kits))).length;
          const declared = units.filter(u => u.inst?.declared === c.code);
          return { ...c, units, kits: kits.join(', '), drawn,
                   codeLabel: axis === 'ring' ? 'ring ' + c.code : c.code,
                   declared: declared.length,
                   holds: declared.filter(u => this.patDeclared(u)?.state === 'holds').length };
        });
        return axis === 'ring' ? groups : groups.sort((a, b) => b.units.length - a.units.length);
      },
      get patGroups(){ return this.patGroupsOf(this.patAxis); },
      // Dimensions, by dimension: each with its code rows, how many of its
      // codes are defined and in use, and a last row for the units in scope
      // that take none of its codes. On a dimension of any number that row is
      // a finding (a unit with no frame code chooses nothing); on a dimension
      // of one it is a gap in the coding.
      get dimBlocks(){
        return this.patDims.map(d => {
          const check = d.basis === 'checked' && checkOf[d.dimension], at = this.dimCheck[d.dimension] ?? -1;
          const rows = check && at >= 0 ? this.patRows.filter(u => check(u) === at) : this.patRows;
          return { ...d, of: rows.length, groups: this.dimGroupsOf(d.dimension, this.patGroupsOf(d.dimension, rows), rows),
                   checks: check ? CHECKED.map((label, i) => ({ label, n: this.patRows.filter(u => check(u) === i).length })) : null };
        });
      },
      // Per checked dimension, the state its block is counted over; -1 is all.
      dimCheck: { body: -1, frame: -1 },
      // A dimension's code rows and, where any unit in scope takes none of
      // its codes, that last row: the rows Dimensions lists and the Gallery's
      // sections.
      dimGroupsOf(axis, groups = this.patGroupsOf(axis), rows = this.patRows){
        const d = this.patDims.find(x => x.dimension === axis) || { name: axis };
        const none = rows.filter(u => !this.patCodesOf(u, axis).length);
        if (!none.length) return groups;
        const any = d.per_unit !== 'one';
        // A Respond page with no answer on record is a page to finish coding
        // or a request the page answers only in chat; the rest ask for none.
        const open = axis === 'answer' ? none.filter(u => list(u.job).includes('respond')) : [];
        const last = (code, name, units, gloss) => ({ code, name, codeLabel: '', units, empty: true, gloss });
        if (open.length) return [...groups, last('(open)', 'Respond, unrecorded', open, 'Pages coded Respond that take none of the Answer codes.'),
          ...(none.length > open.length ? [last('(none)', 'None asked', none.filter(u => !open.includes(u)), 'Pages that ask for no answer.')] : [])];
        return [...groups, { code: '(none)', name: any ? 'None' : 'Not coded', codeLabel: '', units: none, empty: true,
                             gloss: any ? 'Pages that take none of the ' + d.name + ' codes.'
                                        : 'Pages a reader left without a ' + d.name + ' code.' }];
      },
      // The picked code with its dimension: the first code until one is picked,
      // which a wide pane shows beside the bars and a narrow one does not.
      get dimPicked(){
        const [dim, code] = this.dimPick ? this.dimPick.split('|') : [];
        const d = this.dimBlocks.find(x => !dim || x.dimension === dim), g = d?.groups.find(x => !dim || x.code === code);
        return g ? { d, g, key: d.dimension + '|' + g.code } : null;
      },
      // Whether a row is the picked one, told from its key, so a row does not
      // build every block to ask.
      dimIs(d, g, first){ return this.dimPick ? this.dimPick === d.dimension + '|' + g.code : first; },
      dimHolds(d){ return d.holds.charAt(0).toUpperCase() + d.holds.slice(1) + '.'; },
      dimFacts({ d, g }){
        return [['Code', g.codeLabel], ['Test', g.test], ['Not', g.not_to_confuse],
          ['Kit', g.kits && g.kits + (g.units.length ? ', called by ' + g.drawn + ' of these ' + g.units.length : '')],
          [d.name, this.dimHolds(d)], [d.name + ' test', d.test], ['Basis', this.dimBasis(d).tip]]
          .filter(x => x[1]).map(([k, v]) => ({ k, v }));
      },
      // How a dimension is decided, from its basis in dimensions.csv
      // (data/ui-units/codebook.md, "Fields"), so a reader's judgment is
      // labelled as one.
      dimBasis(d){
        return {
          judged: { tip: "A reader codes it against each code's test, and nothing checks the code against the page." },
          checked: { tip: 'A reader codes it, and node/build/ui-instances.mjs compares the code with what the markup declares: data-pattern for Body, data-slot for Frame.' },
          computed: { tip: "node/ui-units.mjs derives it from the app's declarations; no reader codes it." },
        }[d.basis] || { tip: d.basis || '' };
      },
      // A dimension's codes in the Gallery: one of its filter rows put in
      // sections, landing on a code when named (Answer's under Respond), or
      // Phone's yes-or-no chip turned on. Ring has no place there.
      dimGallery(axis){ return this.patRowAxes.includes(axis) || axis === 'answer' || axis in this.patOnly; },
      dimToGallery(axis, code){
        if (axis in this.patOnly) this.patOnly = { ...this.patOnly, [axis]: true };
        else {
          if (axis === 'answer') this.patPickSet('job', 'respond');
          this.patAxis = axis; this.patPickSet(axis, '');
        }
        this.setTab('units');
        if (code && !(axis in this.patOnly)) this.$nextTick(() => requestAnimationFrame(() => this.patJump(code)));
      },
      // Dimensions as a table: one row per unit, one column per dimension,
      // grouped by the dimension it is sorted by into the same groups, in the
      // same order, as that dimension's code rows and the Gallery's sections.
      // A unit with two codes of a dimension of any number is under both, as
      // in the Gallery. Sorted by unit, it is one group with no heading.
      get dimTable(){
        const k = this.dimSort;
        const cells = (u) => this.patDims.map(d =>
          this.patCodesOf(u, d.dimension).map(c => this.patCodeName(d.dimension, c)).join(', '));
        const groups = k === 'unit'
          ? [{ code: '', name: '', units: [...this.patRows].sort((a, b) => a.label.localeCompare(b.label)) }]
          : this.dimGroupsOf(k).filter(g => g.units.length);
        return groups.map(g => ({ code: g.code, name: g.name, empty: !!g.empty, units: g.units,
                                  rows: g.units.map(u => ({ u, cells: cells(u) })) }));
      },
      // A code's parts in codes.csv's order, each with its name, gloss and color
      // from parts.csv; empty for a code no markup can declare yet.
      patPartsOf(code){
        const def = (this.patReg?.codes || []).find(c => c.axis === 'body' && c.code === code);
        const by = new Map((this.patReg?.parts || []).map(p => [p.part, p]));
        return list(def?.parts).map(s => {
          const part = s.replace(/\?$/, ''), p = by.get(part) || {};
          return { part, name: p.name || part, gloss: p.gloss || '', optional: s.endsWith('?') };
        });
      },
      // The parts a check found that the code does not name. The checker also
      // writes here that a code names no parts, which is no fault of the page.
      patStray(i){
        return list(i?.stray).filter(x => !/is not a code with parts$/.test(x)).join('; ');
      },
      // What a unit's markup declares and how the check came out, for its
      // record; a card marks only a failure: holds, fails (a broken promise, a missing part, or a code the
      // reader did not give), unchecked (hidden or empty at its address), or
      // contains (a declared pattern that is not the unit's body); null where
      // the unit declares nothing.
      patDeclared(u){
        const i = u.inst;
        if (!i?.declared) return null;
        const c = i.contract || '';
        // A pattern other than the coded body is a mismatch only where the body
        // could itself be declared; otherwise the unit contains it (Stage, a
        // tool, shows a list of errands).
        const contains = i.declared !== u.body && !this.patPartsOf(u.body).length;
        // A code with no parts promises no behaviour (a Figure, a Tool), so its
        // declaration states the body and nothing is checked against it.
        const state = contains ? 'contains'
          : /fails|not read/.test(c) || i.missing || this.patStray(i) || i.declared !== u.body ? 'fails'
          : /^unchecked|; unchecked/.test(c) ? 'unchecked'
          : /^no promise/.test(c) ? 'declared' : 'holds';
        return { state, tip: (contains ? 'Contains a declared ' + i.declared + '; its body is coded ' + u.body
            : 'Declares data-pattern="' + i.declared + '"' + (i.declared !== u.body ? ', where a reader coded ' + (u.body || 'nothing') : ''))
          + '. ' + c };
      },
      // ── The Gallery's filters ─────────────────────────────────────────
      patDimName(axis){ return this.patDims.find(d => d.dimension === axis)?.name || axis; },
      patDimColor(axis){ return this.patDims.find(d => d.dimension === axis)?.color || ''; },
      // Wrap cost and Squeeze are what a page without a phone layout does.
      patOwnPhone(u){ return !!u.phoneCode && !['same', 'wrap-cost', 'squeeze'].includes(u.phoneCode); },
      // Whether a unit passes every filter but `skip`'s, so a row's counts
      // say what each of its chips would show under the other rows' picks.
      patMatch(u, skip = ''){
        for (const [k, p] of Object.entries(this.patPick)) {
          if (!p || k === skip) continue;
          const cs = this.patCodesOf(u, k);
          if (p === '(none)' ? cs.length : !cs.includes(p)) return false;
        }
        if (skip !== 'phone' && this.patOnly.phone && !this.patOwnPhone(u)) return false;
        return true;
      },
      get patShown(){ return this.patRows.filter(u => this.patMatch(u)); },
      get patRowsDrawn(){ return this.patPick.job === 'respond' ? ['job', 'answer', 'body', 'frame'] : this.patRowAxes; },
      // A row's chips: every code a unit in scope takes, in the order of how
      // many units in scope take it, so the chips stay put as the counts
      // move, then None where some unit takes no code on it.
      patFacet(axis){
        const rows = this.patRows, base = rows.filter(u => this.patMatch(u, axis));
        const scopeN = new Map(), n = new Map();
        for (const u of rows) for (const c of this.patCodesOf(u, axis)) scopeN.set(c, (scopeN.get(c) || 0) + 1);
        for (const u of base) for (const c of this.patCodesOf(u, axis)) n.set(c, (n.get(c) || 0) + 1);
        const codes = this.patReg?.codes || [];
        const items = [...scopeN.keys()]
          .sort((a, b) => scopeN.get(b) - scopeN.get(a) || this.patCodeName(axis, a).localeCompare(this.patCodeName(axis, b)))
          .map(c => {
            const def = codes.find(x => x.axis === axis && x.code === c);
            return { code: c, name: this.patCodeName(axis, c), n: n.get(c) || 0,
                     tip: def ? [def.gloss, def.test && 'Test: ' + def.test].filter(Boolean).join(' · ') : 'proposed by a reader, not yet a row of codes.csv' };
          });
        if (rows.some(u => !this.patCodesOf(u, axis).length))
          items.push({ code: '(none)', name: 'None', n: base.filter(u => !this.patCodesOf(u, axis).length).length,
                       tip: 'pages that take none of the ' + this.patDimName(axis) + ' codes' });
        return { all: base.length, items };
      },
      // A yes-or-no chip's count: the units in scope it would keep, in the
      // Gallery under every other filter as well.
      patOnlyCount(k, gallery = true){
        const keep = k === 'hand' ? (u => !!u.hand_evidence) : (u => this.patOwnPhone(u));
        return this.patRows.filter(u => keep(u) && (!gallery || this.patMatch(u, k))).length;
      },
      // A codes.csv row by axis and code, the code read up to a colon
      // (hide:<region>); a code no row holds reads as itself.
      patCode(axis, code){
        const k = String(code || '').split(':')[0];
        return (this.patReg?.codes || []).find(c => c.axis === axis && c.code === k)
          || { axis, code: k, name: k, gloss: '', icon: '' };
      },
      // The units around this one in its app: the other tabs of its view, or
      // for a view or a page the other units of its kind and ring in its app.
      patSiblings(u){
        const rows = this.patReg?.rows || [];
        const same = u.kind === 'tab'
          ? (r) => r.kind === 'tab' && r.host === u.host && r.view === u.view
          : (r) => r.kind === u.kind && r.host === u.host && String(r.app_ring) === String(u.app_ring);
        return rows.filter(same).sort((a, b) => a.label.localeCompare(b.label));
      },
      patSiblingsTitle(u){
        if (u.kind === 'tab') return 'The tabs of ' + String(u.label).split(': ')[0];
        const of = { view: 'The views of ', page: 'The pages of ', 'framed page': 'The pages framed in ' }[u.kind];
        return of ? of + (u.host ? 'the ' + u.host : u.repo) : 'Beside it';
      },
      // The units a slide's counts open: those coded the same body, calling the
      // same function or kit, or listing the same file. Each is a connection no
      // column states, read across every coded row, the private ones included.
      patRelated(by, key){
        const rows = this.patReg?.rows || [];
        const test = { body: (r) => r.body === key, call: (r) => list(r.built_on).includes(key),
                       file: (r) => list(r.files).includes(key) }[by];
        if (!test) return { list: [], title: '' };
        return { list: rows.filter(test).sort((a, b) => a.label.localeCompare(b.label)),
                 title: by === 'body' ? this.patCode('body', key).name
                   : by === 'call' ? 'Calls ' + key : String(key).split('/').pop() };
      },
      // One unit as a deck slide, drawn from what a unit is: a screen whose
      // frame chooses what its body shows, changed by a phone. The slide draws that
      // composition rather than listing its fields:
      //
      //   where it lives   a path from its app down to it, its ring as a place
      //                    on the five-ring scale, and its address
      //   the shots        desktop and phone, the evidence
      //   its anatomy      a schematic: the frame's controls as a band over the
      //                    body, the body as a sketch beside its name, and the
      //                    phone as a sketch of what the narrow width does;
      //                    under the body, the type
      //                    one region is written for, and what its markup
      //                    declares and how the check came out
      //   the reader       the coder's note, citations linked at the commit read
      //   what draws it    its calls and files, each with the number of coded
      //                    units sharing it, the kit its body code names, and
      //                    any file:line where its own code does a kit's job
      //   around it        the units beside it, each marked with its body's
      //                    icon, so a view's mix of arrangements reads at a
      //                    glance
      //
      // Every count opens the units it counts as a deck (data-pat-rel, read
      // by patRelated), and every unit named opens at itself (data-pat-open).
      // Every code shows its name and icon, its gloss as the tip. blob() links
      // a file or file:line at the commit the unit was read at.
      patSlide(u, blob){
        const tip = (t) => t ? ' data-title-tip="' + esc(t) + '"' : '';
        const label = (t) => '<span class="shrink-0 whitespace-nowrap text-xs uppercase tracking-wide text-base-content/50">' + esc(t) + '</span>';
        const head = (t) => '<h3 class="text-sm uppercase tracking-wide text-base-content/50">' + esc(t) + '</h3>';
        const icon = (c, cls = 'text-base-content/60') => '<i class="ph ' + esc(c.icon || 'ph-dot-outline') + ' ' + cls + '"></i>';
        // A frame code is a slot: drawn in the frame's colour, with whether
        // the page declares it (instances.csv): found, hidden at this
        // address, or not found, the last drawn dashed.
        const color = Object.fromEntries((this.patReg?.dims || []).map(d => [d.dimension, d.color || '']));
        const shownSlots = list(u.inst?.slots).filter(x => !x.endsWith('(hidden)'));
        const hiddenSlots = list(u.inst?.slots).filter(x => x.endsWith('(hidden)')).map(x => x.replace(/ \(hidden\)$/, ''));
        const slotState = (code) => !u.inst || !('slots' in u.inst) ? '' : shownSlots.includes(code) ? 'found'
          : hiddenSlots.includes(code) ? 'hidden' : 'missing';
        const SLOT_TIP = { found: 'declared in the markup and shown here', hidden: 'declared in the markup, hidden at this address',
                           missing: 'not found in the markup at this address' };
        const chip = (axis, code) => { const c = this.patCode(axis, code), st = axis === 'frame' ? slotState(code) : '';
          return '<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-base-100 border-2 text-sm"'
            + ' style="border-color:' + esc(color.frame || '') + (st === 'missing' ? ';border-style:dashed' : '') + '"'
            + tip(c.gloss + (st ? '. Slot ' + SLOT_TIP[st] : '')) + '>'
            + icon(c) + esc(c.name)
            + (st === 'found' ? '<i class="ph ph-check text-xs text-base-content/50"></i>'
              : st === 'hidden' ? '<i class="ph ph-eye-slash text-xs text-base-content/40"></i>' : '') + '</span>'; };
        // A count that opens the units it counts; one alone is no connection.
        const shared = (by, key, n, cls = '') => n > 1
          ? '<button type="button" data-pat-rel="' + by + '" data-pat-key="' + esc(key) + '"'
            + tip(n + ' coded units share this; open them as a deck')
            + ' class="badge badge-sm badge-ghost tabular-nums hover:badge-primary ' + cls + '">' + n + '</button>' : '';
        const files = list(u.files);
        const addr = this.patAddr(u);

        // Where it lives: app, then the view a tab belongs to, then the unit.
        const [parent, ...rest] = String(u.label).split(': ');
        // A Map subview's label names its tab too ("Browser › Gallery"), each a crumb.
        const crumbs = [u.host || u.repo, ...(u.kind === 'tab' && rest.length ? [parent, ...rest.join(': ').split(' › ')] : [u.label])];
        const kind = { tab: 'a tab', view: 'a view', page: 'a page', 'framed page': 'a page the app frames', shell: 'the shell' }[u.kind] || u.kind;
        const ring = this.patCode('ring', u.app_ring);
        const rings = (this.patReg?.codes || []).filter(c => c.axis === 'ring');
        const scale = '<span class="inline-flex items-center gap-2"' + tip('Ring ' + u.app_ring + ', ' + ring.name + ': ' + ring.gloss) + '>'
          + '<span class="flex gap-0.5">' + rings.map(c => '<span class="block w-3 h-1.5 rounded-full '
            + (c.code === String(u.app_ring) ? 'bg-primary' : 'bg-base-300') + '"></span>').join('') + '</span>'
          + '<span class="text-sm text-base-content/70">' + esc(ring.name) + '</span></span>';
        const place = '<div class="flex flex-wrap items-center gap-x-4 gap-y-2">'
          + '<nav class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-base">'
          + '<i class="ph ' + this.patKindIcon(u) + ' text-lg text-base-content/50"' + tip(u.label + ' is ' + kind) + '></i>'
          + crumbs.map((c, i) => i === crumbs.length - 1
              ? '<span class="font-semibold">' + esc(c) + '</span>'
              : '<span class="text-base-content/60">' + esc(c) + '</span><i class="ph ph-caret-right text-xs text-base-content/30"></i>').join('')
          + '</nav>' + scale
          + '<span class="grow"></span>'
          + (addr ? '<span class="inline-flex items-center gap-1 min-w-0"><code class="font-mono text-sm text-base-content/60 truncate min-w-0">' + esc(addr) + '</code>'
            + (/^[?]/.test(addr) ? '<a class="btn btn-xs btn-ghost gap-1" href="' + esc(addr) + '"><i class="ph ph-arrow-square-out"></i>Open</a>' : '')
            + '</span>' : '')
          + '</div>';

        // The body: its sketch, name and gloss, how many share it, the type a
        // region is written for, and what the markup declares of it.
        const body = this.patCode('body', u.body);
        const same = this.patRelated('body', u.body).list;
        const wt = same.filter(r => r.repo === 'web-tools').length;
        const decl = this.patDeclared(u);
        const VERDICT = { holds: '<span class="text-success">holds</span>', fails: '<span class="text-warning">fails</span>',
                          declared: 'has no behaviour to check',
                          unchecked: 'is unchecked' };
        const partsBy = new Map((this.patReg?.parts || []).map(p => [p.part, p]));
        // The checker's evidence, its verdict word dropped since the seal and
        // the sentence carry it.
        const evidence = [decl?.state === 'declared' ? '' : String(u.inst?.contract || '').replace(/^(holds|fails|unchecked):\s*/, ''),
          u.inst?.missing ? 'missing ' + u.inst.missing : '', this.patStray(u.inst) ? 'stray ' + this.patStray(u.inst) : ''].filter(Boolean).join('; ');
        const declared = decl ? '<div class="flex flex-col gap-1 mt-1.5">'
            + '<div class="flex items-start gap-1.5 text-sm"' + tip(decl.tip) + '><i class="ph ' + SEAL[decl.state] + ' text-base mt-0.5 shrink-0"></i>'
            + '<span>' + (decl.state === 'contains'
                ? 'Contains a declared ' + esc(this.patCode('body', u.inst.declared).name)
                : 'Declared in its markup, and ' + VERDICT[decl.state])
            + (evidence ? '<span class="text-base-content/50">: ' + esc(evidence) + '</span>' : '') + '</span></div>'
            + '<div class="flex flex-wrap gap-x-3 gap-y-0.5 pl-6 text-xs text-base-content/70">'
            + list(u.inst.parts).map(x => x.split(/\s+/))
                .map(([part, n]) => { const p = partsBy.get(part) || {};
                  return '<span' + tip(p.gloss) + '>' + esc(p.name || part) + ' <span class="tabular-nums text-base-content/40">' + esc(n || '') + '</span></span>'; }).join('')
            + '</div></div>'
          : (this.patPartsOf(u.body).length ? '<div class="text-sm text-base-content/40 mt-1.5">Not declared in its markup</div>' : '');
        const form = String(u.form || '').trim();
        const formLine = form ? '<span class="inline-flex items-center gap-1.5 text-sm mt-1"' + tip(form.endsWith('?') ? 'A candidate type, not yet a subject' : 'A subject in docs/subjects.csv') + '>'
          + '<i class="ph ph-cube text-base-content/50"></i>A region is written for one <span class="font-medium">' + esc(form.replace(/\?$/, '')) + '</span>'
          + (form.endsWith('?') ? '<span class="text-base-content/40">(a candidate type)</span>' : '') + '</span>' : '';
        const bodyCell = '<div class="p-3 flex gap-3 min-w-0">' + bodySketch(body.code, body.icon)
          + '<div class="min-w-0 flex flex-col gap-0.5">' + label('Body')
          + '<span class="text-lg font-semibold leading-tight"' + tip(body.test ? 'Test: ' + body.test : '') + '>' + esc(body.name) + '</span>'
          + '<span class="text-sm text-base-content/60">' + esc(body.gloss) + '</span>'
          + (same.length > 1 ? '<span class="text-xs leading-5 text-base-content/50">' + shared('body', u.body, same.length, 'mr-1.5 align-middle')
              + 'coded ' + esc(body.name) + ', ' + (wt && wt < same.length ? wt + ' in Web Tools and ' + (same.length - wt) + ' in budget-drs'
                : 'all in ' + (wt ? 'Web Tools' : 'budget-drs')) + '</span>' : '')
          + formLine + declared + '</div></div>';

        const frame = u.frameList.length ? u.frameList.map(f => chip('frame', f)).join('')
          : '<span class="text-sm text-base-content/40">nothing chooses what it shows</span>';
        const screen = '<figure class="rounded-xl border-2 border-base-300 overflow-hidden bg-base-100 min-w-0">'
          + '<div class="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-base-200/70 border-b border-base-300">' + label('Frame') + frame + '</div>'
          + '<div class="m-1.5 rounded-lg border-2 border-dashed min-w-0" style="border-color:' + esc(color.body || '') + '">' + bodyCell + '</div></figure>';

        // The phone beside the screen where there is room, a row under it where not.
        const ph = this.patCode('phone', u.phone);
        const hidden = String(u.phone || '').split(':')[1];
        const phone = '<figure class="flex @xl:flex-col items-center gap-3 @xl:gap-1.5 @xl:text-center">' + phoneSketch(ph.code, ph.icon)
          + '<figcaption class="flex flex-col @xl:items-center">' + label('On a phone')
          + '<span class="inline-flex items-center gap-1 text-sm font-medium"' + tip(ph.gloss) + '>' + icon(ph) + esc(ph.name || 'not coded') + '</span>'
          + (hidden ? '<span class="text-xs text-base-content/60">drops the ' + esc(hidden) + '</span>'
            : '<span class="text-xs text-base-content/50 @xl:max-w-[8rem]">' + esc(ph.gloss) + '</span>')
          + '</figcaption></figure>';

        const anatomy = '<section class="flex flex-col gap-2">' + head('How it is put together')
          + '<div class="grid gap-4 items-start @xl:grid-cols-[minmax(0,1fr)_auto]">' + screen + phone + '</div></section>';

        // The reader's note, its file:line citations linked and shown by file
        // name, since a note citing one long path ten times reads as the path.
        // A bare file name resolves against the unit's own files.
        const linked = esc(u.notes || '').replace(/([\w./-]+\.(?:js|mjs|html|css|py|md|csv|json))(?::(\d+))?/g, (m, f, line) => {
          const path = f.includes('/') ? f : files.find(x => x.endsWith('/' + f) || x === f);
          return path ? blob(u, path + (line ? ':' + line : ''), esc(f.split('/').pop() + (line ? ':' + line : '')), 'break-words') : m;
        });
        const note = u.notes ? '<section class="flex flex-col gap-2">' + head("The reader's note")
          + '<p class="text-base leading-7">' + linked + '</p>'
          + '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/50">'
          + '<span>coded by ' + esc(u.coder || 'a reader') + (u.confidence ? ', ' + esc(u.confidence) + ' confidence' : '') + '</span>'
          + (u.style === 'own' ? '<span>· its own CSS, not the house look</span>' : '')
          + '</div></section>' : '';

        // What draws it: the calls, the kit question, the hand-built evidence,
        // then the files. A call or file shared with other units carries the
        // count of them, and the count opens them.
        const rel = (by, key) => this.patRelated(by, key).list.length;
        const calls = list(u.built_on);
        const kits = list(body.kits), isKit = c => callsKit(c, kits), usesKit = calls.some(isKit);
        const kitLine = kits.length
          ? 'A ' + esc(body.name) + ' has a shared kit, ' + esc(kits.join(', ')) + (usesKit ? ', and this unit calls it.' : ', and this unit does not call it.')
          : 'No shared kit draws a ' + esc(body.name) + ', so each unit draws its own.';
        const ev = String(u.hand_evidence || '').split(/[;,]\s*/).filter(Boolean);
        // The call that is the body's kit is marked, tying the chip to the
        // sentence under it.
        const drawn = '<section class="flex flex-col gap-2.5">' + head('What draws it')
          + (calls.length ? '<div class="flex flex-wrap gap-1.5">' + calls.map(c => c === 'hand'
              ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning/10 text-sm"><i class="ph ph-hand text-warning"></i>its own code</span>'
              : '<span class="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-md ' + (isKit(c) ? 'bg-primary/10' : 'bg-base-200') + '"'
                + tip(isKit(c) ? 'The shared kit for a ' + body.name : '') + '>'
                + (isKit(c) ? '<i class="ph ph-package text-primary"></i>' : '') + '<code class="font-mono text-sm">' + esc(c) + '</code>'
                + (shared('call', c, rel('call', c)) || '<span class="w-1"></span>') + '</span>').join('') + '</div>' : '')
          + '<p class="text-base text-base-content/70">' + kitLine + '</p>'
          + (ev.length ? '<div class="rounded-lg border border-warning/40 bg-warning/5 p-3 flex flex-col gap-1">'
              + '<span class="inline-flex items-center gap-1.5 text-sm font-medium"><i class="ph ph-hand text-warning"></i>Where its own code does a job a shared kit does</span>'
              + ev.map(p => blob(u, p)).join('') + '</div>' : '')
          + (files.length ? '<div class="flex flex-col gap-1 pt-1">' + label('Its files')
              + files.map(f => '<span class="flex items-center gap-2 min-w-0">' + blob(u, f) + shared('file', f, rel('file', f), 'shrink-0') + '</span>').join('')
              + '</div>' : '')
          + '</section>';

        const sibs = this.patSiblings(u);
        const around = sibs.length > 1 ? '<section class="flex flex-col gap-2">' + head(this.patSiblingsTitle(u))
          + '<div class="flex flex-wrap gap-1.5">' + sibs.map(r => {
              const c = this.patCode('body', r.body), me = r.unit === u.unit;
              const name = r.kind === 'tab' ? String(r.label).split(': ').slice(1).join(': ') || r.label : r.label;
              return '<button type="button" data-pat-open="' + esc(r.unit) + '"' + tip(c.name)
                + ' class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-sm border '
                + (me ? 'border-primary bg-primary/10 text-primary' : 'border-base-300 hover:border-primary/60 hover:text-primary') + '">'
                + icon(c, me ? 'text-primary' : 'text-base-content/50') + esc(name) + '</button>'; }).join('')
          + '</div></section>' : '';

        return '<div class="@container flex flex-col gap-7 pb-8">' + place + '%SHOTS%' + anatomy + note + drawn + around + '</div>';
      },
      // A deck of units, one per slide, each drawn by patSlide. Evidence and
      // files link to GitHub at the commit the unit was read at.
      // The page a press on a pattern's squares names: the square under it, or
      // the nearest one, since the squares are smaller than a fingertip. A press
      // on the rest of the row opens at the first page.
      patPageAt(e){
        if (e.target.dataset?.patPage) return +e.target.dataset.patPage;
        const marks = e.target.closest?.('[data-pat-pages]')?.querySelectorAll('[data-pat-page]') || [];
        let at = 0, best = Infinity;
        for (const m of marks) {
          const b = m.getBoundingClientRect(), d = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
          if (d < best) { best = d; at = +m.dataset.patPage; }
        }
        return at;
      },
      async openPatternDeck(units, start, context){
        if (!units?.length) return;
        const at = (i) => units[Math.max(0, Math.min(i, units.length - 1))];
        const repoOf = (u) => this.wholeRepo(u.repo);
        const blob = (u, path, text, wrap = '') => {
          const [file, line] = String(path).split(/:(?=\d+$)/);
          // The commit the unit was read at (coded.csv's at), so a reader's
          // file:line lands where it was cited; the ref in view where a row has none.
          const ref = u.at || (u.repo === 'web-tools' ? useRef() : selRef(repoOf(u), file));
          // Without a text, the directory is dimmed so the file name leads,
          // and a narrow column breaks the directory rather than the name.
          const cut = file.lastIndexOf('/') + 1;
          const shown = text || '<span class="text-base-content/45 break-all">' + esc(file.slice(0, cut)) + '</span>'
            + '<span class="whitespace-nowrap">' + esc(file.slice(cut)) + (line ? ':' + esc(line) : '') + '</span>';
          return '<a class="link link-hover font-mono text-sm ' + wrap + '" target="_blank" rel="noopener" href="'
            + esc(window.RepoAddress.github.blob(repoOf(u), ref, file, line)) + '">' + shown + '</a>';
        };
        // Both shots on a slide, side by side where the deck is wide and one
        // over the other where it is not, the one the gallery is showing first.
        const shots = (u) => {
          const d = this.patShotFile(u, 'desk'), ph = this.patShotFile(u, 'phone');
          if (!d && !ph) return '';
          // Each image in a wrapper of its own size, with the unit's slots
          // named over it: on a slide the shot is large enough for the words.
          const wrap = (file, kind, cls) => '<div class="relative min-w-0 ' + cls + '">' + this.patImg(file, 'block w-full rounded-lg border border-base-300')
            + this.shotMarks(u, kind, { page: true, labels: true }) + '</div>';
          const desk = d ? wrap(d, 'desk', 'w-full @lg:w-auto @lg:flex-[4]') : '';
          const phone = ph ? wrap(ph, 'phone', 'w-full max-w-[390px] @lg:w-auto @lg:flex-1') : '';
          return '<div class="flex flex-col @lg:flex-row items-start gap-3">'
            + (this.patShot === 'phone' ? phone + desk : desk + phone) + '</div>';
        };
        const render = (i, slide) => {
          const u = at(i);
          slide.innerHTML = this.patSlide(u, blob).replace('%SHOTS%', shots(u));
          // A unit beside this one opens its group as a deck, at that unit; a
          // count opens the units it counts, at this one where it is among them.
          slide.onclick = (e) => {
            const b = e.target.closest('[data-pat-open], [data-pat-rel]');
            if (!b) return;
            const { list, title } = b.dataset.patRel ? this.patRelated(b.dataset.patRel, b.dataset.patKey)
              : { list: this.patSiblings(u), title: this.patSiblingsTitle(u) };
            const k = list.findIndex(r => r.unit === (b.dataset.patOpen || u.unit));
            if (list.length) this.openPatternDeck(list, Math.max(0, k), title);
          };
        };
        const sub = (u) => [context, 'ring ' + u.app_ring, u.repo].filter(Boolean).join(' · ');
        // The handle is not back yet when the deck reports its first slide.
        let handle = null;
        handle = await this.openDeck('units', {
          count: units.length,
          start: Math.max(0, Math.min(start, units.length - 1)),
          title: at(start).label,
          subtitle: sub(at(start)),
          icon: 'ph-squares-four',
          // The kit's default inner is a reading column; a slide that leads
          // with a desktop shot takes the deck's width instead.
          innerClass: 'w-full',
          index: (i) => ({ title: at(i).label, subtitle: this.patCodeName('body', at(i).body) }),
          render,
          onSlide: (i) => {
            handle?.setTitle(at(i).label); handle?.setSubtitle(sub(at(i)));
            this.patDeckUnit = at(i).unit;
            // Docked, the cards stay beside the deck, so the one it shows is
            // brought to the top, under the held header and the strip, which
            // is where patTrack counts from: the header's n / m and the deck's
            // own count then name the same card.
            const pane = document.querySelector('[data-pane="map"]');
            const card = pane?.querySelector('[data-pat-card][data-unit="' + CSS.escape(at(i).unit) + '"]');
            if (card && document.documentElement.dataset.deckPane === 'dock') {
              const strip = pane.querySelector('[data-pat-strip]');
              const stripH = strip && getComputedStyle(strip).display !== 'none'
                ? (strip.querySelector('[data-pat-cardbar]')?.offsetHeight || 30) : 0;
              const head = card.closest('section')?.querySelector('[data-pat-head]');
              const stackH = head ? parseFloat(getComputedStyle(head).top) || 0 : 0;
              pane.scrollBy({ top: card.getBoundingClientRect().top - pane.getBoundingClientRect().top - stackH - this.patHeadH - stripH - 6,
                              behavior: 'smooth' });
            }
          },
          onClose: () => { this.patDeckUnit = ''; },
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapUnits();
else document.addEventListener('alpine:init', registerMapUnits);
(window.__mapParts = window.__mapParts || {}).units = true;
