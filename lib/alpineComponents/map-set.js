// map-set.js: the Map's Set tab (map.js, MAP_PARTS), in a file of its own.
// docs/writers.csv: what sets state in the estate, by the machine it runs on,
// with the credentials and the question each writer answers.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapSet() {
  Alpine.data('mapSet', function () {
    const {
      useRef, esc, mapToolbar, PROPS_VOCAB, MAP_PANE, MACHINES_CSV, mapQuestionGrid, mapQuestionRow,
      mapQuestionOn, mapQuestionOff,
    } = window.MapUi;

    // The Set tab: one row per writer, and the paths written to main directly,
    // both public, so read like any docs CSV.
    const WRITERS_CSV = 'docs/writers.csv';
    const INTENTS_CSV = 'docs/intents.csv';
    const DIRECT_TO_MAIN = 'docs/direct-to-main.csv';
    const CREDENTIALS_CSV = 'docs/credentials.csv';
    // The Set tab's card for the picked writer. It is written once and placed
    // twice: under the compact figure when the pick was made there, and under
    // the grouped drawing otherwise.
    const writersCard = `
              <template x-if="writersPicked">
                <div class="rounded-box border border-base-300 p-4 flex flex-col gap-3">
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <h3 class="text-lg font-semibold" x-text="writersPicked.name"></h3>
                    <span class="badge badge-sm badge-ghost" x-text="writersVocab('kind', writersPicked.kind, 'label')"
                          :data-title-tip="writersVocab('kind', writersPicked.kind, 'gloss')"></span>
                    <a :href="writersDefinedUrl(writersPicked)" target="_blank" rel="noopener"
                       class="sm:ml-auto font-mono text-xs text-base-content/50 hover:text-primary break-all" x-text="writersPicked.defined_in"></a>
                  </div>
                  <p class="text-base" x-text="writersPicked.gloss"></p>
                  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <template x-for="f in writersFacts(writersPicked)" :key="f.k">
                      <div class="contents">
                        <dt class="text-base-content/50" x-text="f.k"></dt>
                        <dd :class="f.warn && 'text-warning'">
                          <span x-text="f.text"></span>
                          <template x-for="(o, i) in f.writers || []" :key="o.writer">
                            <span><button type="button" class="link link-hover" @click="writersTap(o.writer)" x-text="o.name"></button><span x-text="i < f.writers.length - 1 ? ', ' : ''"></span></span>
                          </template>
                          <span x-show="f.after" class="text-base-content/60" x-text="f.after"></span>
                        </dd>
                      </div>
                    </template>
                  </dl>
                  <div x-show="writersMainPaths(writersPicked).length" class="text-sm">
                    <div class="text-base-content/50 mb-1">Sets on main directly <a x-blob="peek(DIRECT_TO_MAIN)" class="font-mono text-xs hover:text-primary" x-text="'(' + DIRECT_TO_MAIN + ')'"></a></div>
                    <template x-for="d in writersMainPaths(writersPicked)" :key="d.process">
                      <div class="flex items-baseline gap-2 flex-wrap min-w-0">
                        <span class="font-medium" x-text="d.process"></span>
                        <span class="font-mono text-xs text-base-content/60 break-all" x-text="d.path_pattern"></span>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
`;

    return {
      init() {
        this.$watch('writersIntent', () => { if (!this._setPopping) this.syncSetAddress(); });
        // Back and Forward re-read Set's question from an address that opens
        // Set, without writing the address back while the browser restores it.
        this._setPop = () => {
          const query = new URLSearchParams(location.search);
          if (query.get('view') !== 'map' || query.get('tab') !== 'set') return;
          this._setPopping = true;
          this.writersIntent = query.get('setintent') || '';
          this.$nextTick(() => { this._setPopping = false; });
        };
        window.addEventListener('popstate', this._setPop);
        this.partOpened('set', this);
      },
      destroy() { window.removeEventListener('popstate', this._setPop); },

      tabReads() { return Promise.all([this.loadWriters(), this.loadPropsReg()]); },

      tabSources({ add }) {
        add(WRITERS_CSV); add(INTENTS_CSV, 'How-to questions'); add(DIRECT_TO_MAIN, 'Paths set on main'); add(MACHINES_CSV, 'Machines'); add(CREDENTIALS_CSV, 'Credentials'); add(PROPS_VOCAB, 'Vocabulary'); add('docs/machines.md', 'Reference');
      },

      template: `
          <!-- ── Set: what can set state in the estate, and where ─────────
               docs/writers.csv, one row per writer, drawn in three columns:
               what starts a writer, the writers grouped by the machine they run
               on, and where what they set lands. The lines are measured between
               the boxes the grid placed (writersMeasure), as the Routes
               diagram's are. Stacked on a phone the lines are left out, and a
               picked writer's card says the same thing in words. -->
          <section x-show="mapTab==='set'" x-effect="writersIntent; mapTab === 'set' && writersReg && propsReg && $nextTick(() => writersMeasure())">
            ${mapToolbar(`<span class="flex items-center gap-1.5"><svg width="24" height="6" aria-hidden="true" class="text-base-content/40"><path d="M2 3H22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>starts it, or receives what it sets</span>
              <span class="flex items-center gap-1.5"><svg width="24" height="6" aria-hidden="true" class="text-base-content/40"><path d="M2 3H22" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 4"/></svg>one writer starts another</span>
              <span class="flex items-center gap-1.5"><svg width="24" height="6" aria-hidden="true" class="text-base-content/40"><path d="M2 3H22" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 4"/></svg>found by polling</span>`)}

            <div x-show="writersLoading && !writersReg" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="writersErr" class="text-base text-error font-mono" x-text="writersErr"></p>
            <!-- The diagram opens the tab (docs/map-tabs.csv, opener); under it,
                 how-to questions: docs/intents.csv, listed as the Context tab lists
                 its questions. Picking one lights its path through the diagram,
                 start to landing, and its caveat appears under the step it
                 concerns, so the answer is the diagram itself. -->
            <!-- Stacked, as on a phone, the diagram and the questions are two
                 panes in one box the height of the screen under the pinned
                 tabs, each scrolling on its own, so a question and its path are
                 on screen together. Side by side the box is not drawn. -->
            <!-- The writers on one screen: a lane per machine, a tile per
                 writer, an arrow where one writer starts another. A tapped tile
                 is named in the caption and opens its card beneath. -->
            <div x-show="writersReg" class="min-w-0 mb-6 flex flex-col gap-3" data-pattern="figure" data-at="diagram-map-set-machines"
                 @click="writersCompactClick($event)">
              <div class="min-w-0 overflow-x-auto" x-html="writersCompactHtml"></div>
              <div x-show="writersFrom === 'compact'">${writersCard}</div>
            </div>
            <div x-ref="writersFit" class="min-w-0" data-pattern="figure" :class="writersStacked && 'flex flex-col'"
                 :style="writersStacked && writersFitH ? 'height:' + writersFitH + 'px' : ''">
            <div x-ref="writersBody" class="min-w-0" data-at="diagram-map-set-writers" :class="writersStacked && 'flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4'">
            <div x-ref="writers" x-show="writersReg" data-part="list" data-diagram="map-set-writers" @click.capture="writersFrom = ''"
                 x-init="window.ResizeObserver && new ResizeObserver(() => writersMeasure()).observe($el)"
                 class="relative grid grid-cols-1 gap-y-6 @3xl:gap-y-0 @3xl:grid-cols-[minmax(8rem,auto)_minmax(4rem,1fr)_minmax(17rem,auto)_minmax(4rem,1fr)_minmax(10rem,auto)]">
              <!-- Markup, not x-for: a <template> inside <svg> is an SVG element. -->
              <svg class="absolute inset-0 w-full h-full overflow-visible pointer-events-none" aria-hidden="true" x-html="writersSvg"></svg>
              <!-- What starts a writer -->
              <div class="relative @3xl:col-start-1 @3xl:self-center flex flex-col gap-2">
                <h3 class="text-sm font-semibold text-base-content/50">What starts it</h3>
                <div class="flex flex-row flex-wrap gap-2 @3xl:flex-col">
                  <template x-for="s in WRITERS_STARTS" :key="s">
                    <div class="contents">
                    <button type="button" :data-set-start="s" @click="writersTap('start:' + s)"
                            @mouseenter="writersHot = 'start:' + s" @mouseleave="writersHot = ''"
                            :aria-pressed="writersPick === 'start:' + s" :data-title-tip="writersVocab('starts', s, 'gloss')"
                            class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left transition-colors"
                            :class="[writersLit('start:' + s) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim('start:' + s) && 'opacity-40']">
                      <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[s]"></i>
                      <span class="text-base" x-text="writersVocab('starts', s, 'label')"></span>
                    </button>
                    <p x-show="writersCaveat('start:' + s)" class="flex items-start gap-1.5 px-3 text-sm text-primary w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat('start:' + s)"></span></p>
                    </div>
                  </template>
                </div>
              </div>
              <!-- The writers, grouped by the machine they run on -->
              <div class="relative @3xl:col-start-3 flex flex-col gap-3">
                <h3 class="text-sm font-semibold text-base-content/50">What sets, by the machine it runs on</h3>
                <template x-for="g in writersByMachine" :key="g.machine || 'browser'">
                  <div class="rounded-box border border-base-300 bg-base-200/40 p-2 flex flex-col gap-1.5" data-part="item">
                    <div class="flex items-center gap-1.5 px-1 text-sm text-base-content/60" :data-title-tip="writersVocab('machine', g.machine, 'gloss')">
                      <i class="ph" :class="g.icon"></i><span x-text="writersVocab('machine', g.machine, 'label')"></span>
                    </div>
                    <template x-for="r in g.writers" :key="r.writer">
                      <div class="contents">
                      <button type="button" :data-writer="r.writer" @click="writersTap(r.writer)"
                              @mouseenter="writersHot = r.writer" @mouseleave="writersHot = ''" :aria-pressed="writersPick === r.writer"
                              class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left transition-colors"
                              :class="[writersPick === r.writer ? 'border-primary bg-primary/10' : writersLit(r.writer) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim(r.writer) && 'opacity-40']">
                        <i class="ph text-base text-base-content/50" :class="WRITERS_ICON[r.kind]"
                           :data-title-tip="writersVocab('kind', r.kind, 'label')"></i>
                        <span class="text-base" x-text="r.name"></span>
                        <span x-show="r.model" class="badge badge-sm badge-ghost ml-auto" x-text="writersVocab('model', r.model, 'label')"></span>
                      </button>
                      <p x-show="writersCaveat(r.writer)" class="flex items-start gap-1.5 px-3 text-sm text-primary w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat(r.writer)"></span></p>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <!-- Where what they set lands -->
              <div class="relative @3xl:col-start-5 @3xl:self-center flex flex-col gap-2">
                <h3 class="text-sm font-semibold text-base-content/50">Where it sets</h3>
                <div class="flex flex-row flex-wrap items-center gap-2 @3xl:flex-col @3xl:items-stretch">
                  <template x-for="d in WRITERS_DESTS" :key="d">
                    <div class="contents">
                      <button type="button" :data-set-dest="d" @click="writersTap('dest:' + d)"
                              @mouseenter="writersHot = 'dest:' + d" @mouseleave="writersHot = ''"
                              :aria-pressed="writersPick === 'dest:' + d" :data-title-tip="writersVocab('sets_on', d, 'gloss')"
                              class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left transition-colors"
                              :class="[writersLit('dest:' + d) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim('dest:' + d) && 'opacity-40']">
                        <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[d]"></i>
                        <span class="text-base" :class="d === 'main' && 'font-mono'" x-text="writersVocab('sets_on', d, 'label')"></span>
                      </button>
                      <span x-show="d === 'branch'" class="flex items-center gap-1 px-2 text-xs text-base-content/50">
                        <i class="ph ph-arrow-down"></i>merged by a pull request</span>
                      <p x-show="writersCaveat('dest:' + d)" class="flex items-start gap-1.5 px-3 text-sm text-primary w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat('dest:' + d)"></span></p>
                    </div>
                  </template>
                </div>
              </div>
            </div>
            <!-- The picked writer in words: what the lines say, and what they
                 cannot: how it sets, which files it sets on main directly, and
                 how its commits read in the Writes view. -->
            <div x-show="writersReg" class="mt-6">
              <p x-show="!writersPicked" class="text-sm text-base-content/50">Pick one to see what starts it, what it starts, and where it sets.</p>
              <div x-show="writersFrom !== 'compact'">${writersCard}</div>
            </div>
            </div>
            <div x-show="writersReg && writersIntents.length" class="min-w-0" data-at="set-intents"
                 :class="writersStacked ? 'shrink-0 max-h-[40%] overflow-y-auto overscroll-contain border-t border-base-300 pt-1' : 'mt-8'">
              <div class="${mapQuestionGrid}">
                <template x-for="i in writersIntents" :key="i.intent">
                  <button type="button" @click="writersWant(i.intent)" :data-intent="i.intent" :aria-pressed="writersIntent === i.intent"
                          class="${mapQuestionRow}" :class="writersIntent === i.intent ? '${mapQuestionOn}' : '${mapQuestionOff}'" x-text="i.label"></button>
                </template>
              </div>
            </div>
            </div>
          </section>
      `,

      // ── Set: what can set state in the estate, and where ─────────────────
      // One row per writer in docs/writers.csv: a program that makes a commit or
      // moves a branch in an estate repository, with what starts it, the machine
      // it runs on, and where and how it sets.
      // docs/direct-to-main.csv names the paths each one sets on main directly,
      // joined by its `writer` column. Labels and glosses for the closed
      // columns are docs/vocabularies.csv's, read through loadPropsReg as the
      // Skills tab's groups are; the Writes view kind is write-kinds.js's own
      // label. The icons are this tab's alone.
      writersReg: null,
      writersLoading: false,
      writersErr: '',
      writersHot: '',
      writersPick: '',
      writersPaths: [],
      writersIntents: [],
      // The picked question rides in the address as ?setintent= while Set is
      // open (syncSetAddress), so a link or a reload opens on it.
      writersIntent: (q => q.get('view') === 'map' && q.get('tab') === 'set' && q.get('setintent') || '')(new URLSearchParams(location.search)),
      writersStacked: false,
      writersFitH: 0,
      DIRECT_TO_MAIN,
      writersMain: [],
      // The machine boxes, in order, with their labels, icons and glosses: docs/machines.csv.
      writersMachines: [],
      writersCredentials: [],
      WRITERS_STARTS: ['you', 'event', 'time'],
      WRITERS_DESTS: ['local', 'branch', 'main'],
      WRITERS_ICON: {
        you: 'ph-user', event: 'ph-lightning', time: 'ph-clock',
        local: 'ph-hard-drives', branch: 'ph-git-branch', main: 'ph-git-commit',
        agent: 'ph-chat-circle-dots', process: 'ph-gear-six', person: 'ph-user',
      },
      async loadWriters(){
        if (this.writersReg || this.writersLoading) return;
        this.writersLoading = true;
        this.writersErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [f, dtm, wants, ven, cred] = await Promise.all([gh.get(WRITERS_CSV), gh.get(DIRECT_TO_MAIN),
                                                                gh.get(INTENTS_CSV).catch(() => null), gh.get(MACHINES_CSV).catch(() => null),
                                                                gh.get(CREDENTIALS_CSV).catch(() => null)]);
          const rows = window.Csv.rows(f.text).map(r => ({
            ...r,
            starts: window.Csv.list(r.starts),
            started_by_writer: window.Csv.list(r.started_by_writer),
            sets_on: window.Csv.list(r.sets_on),
            mode: window.Csv.list(r.mode),
            write_kind: window.Csv.list(r.write_kind),
            polls: r.polls === 'yes',
          }));
          if (!rows.length) throw new Error('no writers');
          this.writersMain = window.Csv.rows(dtm.text.replace(/^\uFEFF/, ''))
            .map(d => ({ ...d, writers: window.Csv.list(d.writer) }));
          window.SourcePeek?.seed(this.peek(DIRECT_TO_MAIN), dtm.text);
          window.SourcePeek?.seed(this.peek(WRITERS_CSV), f.text);
          // A ref older than the machines registry still draws, one bare box per machine.
          this.writersMachines = ven ? window.Csv.rows(ven.text) : [...new Set(rows.map(r => r.machine).filter(Boolean))].map(machine => ({ machine }));
          if (ven) window.SourcePeek?.seed(this.peek(MACHINES_CSV), ven.text);
          // What each writer commits with, for its card; a ref older than the registry has none.
          this.writersCredentials = cred ? window.Csv.rows(cred.text) : [];
          if (cred) window.SourcePeek?.seed(this.peek(CREDENTIALS_CSV), cred.text);
          // The intents are a lens on the diagram, so the diagram draws without them.
          this.writersIntents = wants ? window.Csv.rows(wants.text).map(r => ({ ...r, steps: window.Csv.list(r.path) })) : [];
          if (wants) window.SourcePeek?.seed(this.peek(INTENTS_CSV), wants.text);
          this.writersReg = rows;
        } catch (e) {
          this.writersErr = 'Writers load failed: ' + (e?.message || e);
        } finally { this.writersLoading = false; }
      },
      writersVocab(property, value, field){
        // A machine's label and gloss are docs/machines.csv's. A page names no
        // machine: it runs in whatever browser opens it.
        if (property === 'machine') {
          if (!value) return field === 'label' ? 'In a browser' : field === 'gloss' ? 'A page, which runs in whatever browser opens it.' : '';
          const v = this.writersMachines.find(x => x.machine === value);
          return v?.[field] || (field === 'label' ? value : '');
        }
        const row = (this.propsReg?.vocab || []).find(
          x => x.registry === 'writers' && x.property === property && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
      },
      // One box per machine in the registry's order, then one for the pages,
      // which run in whatever browser opens them.
      get writersByMachine(){
        const rows = this.writersReg || [];
        return [...this.writersMachines.map(v => ({ machine: v.machine, icon: v.icon, writers: rows.filter(r => r.machine === v.machine) })),
                { machine: '', icon: 'ph-browser', writers: rows.filter(r => !r.machine) }]
          .filter(g => g.writers.length);
      },
      get writersPicked(){ return (this.writersReg || []).find(r => r.writer === this.writersPick) || null; },
      writersTap(key){ this.writersIntent = ''; this.writersPick = this.writersPick === key ? '' : key; },
      // ── The writers by machine, on one screen ─────────────────────────────
      // The compact form of the Lenovo jobs figure (kits/figure-lanes.js,
      // compactHtml), on this tab's model: a lane per row of docs/machines.csv
      // in the registry's order, one more for the pages, and a 36 px tile with
      // no words per writer. A tile's icon is the writer's kind (WRITERS_ICON);
      // a mark at a corner is what starts it, one corner each for you, an
      // event and time, and a writer only another writer starts has none,
      // since its arrow says so. The key above the lanes holds the six icons,
      // and a tapped one is named in the caption. A lane with no writer is
      // drawn empty. An arrow
      // runs from a writer to one it starts, dotted, or dashed where the
      // started writer finds its start by polling, as the tab's legend draws
      // them. Every coordinate is computed here, so nothing is measured.
      // Limits: a line between two lanes runs straight through the lanes
      // between them and would cross a tile there (today the one lane crossed,
      // OpenAI's cloud, is empty); two writers in one lane
      // that each start a writer two or more tiles away share the lane's bus.
      writersFrom: '',
      writersLane: null,
      get writersCompact(){
        const rows = this.writersReg;
        if (!rows) return null;
        const T = { tile: 36, gap: 18, pad: 4, icon: 28, top: 10, foot: 6, lane: 6 };
        const page = rows.some(r => !r.machine);
        const lanes = [...this.writersMachines.map(v => ({ key: v.machine, label: v.label || v.machine, icon: v.icon || 'ph-desktop', note: v.gloss || '', runners: window.Csv.list(v.runners || '') })),
          ...(page ? [{ key: '', label: this.writersVocab('machine', '', 'label'), icon: 'ph-browser', note: this.writersVocab('machine', '', 'gloss') }] : [])];
        const startsOf = id => rows.filter(o => o.started_by_writer.includes(id)).map(o => o.writer);
        const at = new Map();
        lanes.forEach((l, li) => {
          const mine = rows.filter(r => (r.machine || '') === l.key), taken = new Set();
          const place = (r, c) => { taken.add(c); at.set(r.writer, { li, col: c }); };
          const free = () => { let c = 0; while (taken.has(c)) c++; return c; };
          // A writer joined to one in a lane already placed takes that one's
          // column, so the line between them is straight.
          const rest = [];
          for (const r of mine) {
            const c = [...r.started_by_writer, ...startsOf(r.writer)].map(id => at.get(id)).find(p => p && p.li !== li)?.col;
            if (c != null && !taken.has(c)) place(r, c); else rest.push(r);
          }
          // Then a writer that starts another in its lane, ahead of the others.
          const leads = r => startsOf(r.writer).some(id => mine.some(m => m.writer === id));
          for (const r of [...rest.filter(leads), ...rest.filter(r => !leads(r))]) place(r, free());
          l.n = mine.length;
        });
        const cols = Math.max(1, ...[...at.values()].map(p => p.col + 1));
        const x0 = T.pad + T.icon + T.pad, w = x0 + cols * T.tile + (cols - 1) * T.gap + T.pad, laneH = T.top + T.tile + T.foot;
        lanes.forEach((l, i) => Object.assign(l, { x: 0, y: i * (laneH + T.lane), w, h: laneH }));
        const tiles = rows.map(r => { const p = at.get(r.writer), l = lanes[p.li];
          return { id: r.writer, row: r, li: p.li, col: p.col, x: x0 + p.col * (T.tile + T.gap), y: l.y + T.top, size: T.tile }; });
        const byId = new Map(tiles.map(t => [t.id, t]));
        const arrows = [];
        for (const b of tiles) for (const id of b.row.started_by_writer) {
          const a = byId.get(id);
          if (!a) continue;
          const A = { cx: a.x + T.tile / 2, cy: a.y + T.tile / 2, r: a.x + T.tile, b: a.y + T.tile }, B = { cx: b.x + T.tile / 2, cy: b.y + T.tile / 2, r: b.x + T.tile, b: b.y + T.tile };
          const s = Math.sign(b.col - a.col), bl = lanes[b.li];
          let d;
          if (a.li === b.li) d = Math.abs(b.col - a.col) === 1
            ? `M${s > 0 ? A.r + 1 : a.x - 1} ${A.cy}H${s > 0 ? b.x - 3 : B.r + 3}`
            : `M${A.cx + s * 8} ${a.y - 1}V${bl.y + 3}H${B.cx - s * 8}V${b.y - 3}`;
          else if (a.li < b.li) d = a.col === b.col ? `M${A.cx} ${A.b + 1}V${b.y - 3}` : `M${A.cx} ${A.b + 1}V${bl.y - 3}H${B.cx}V${b.y - 3}`;
          else d = a.col === b.col ? `M${A.cx} ${a.y - 1}V${B.b + 3}` : `M${A.cx} ${a.y - 1}V${bl.y + bl.h + 3}H${B.cx}V${B.b + 3}`;
          arrows.push({ from: a.id, to: b.id, style: b.row.polls ? 'poll' : 'starts', d });
        }
        return { w, h: lanes.length * (laneH + T.lane) - T.lane, lanes, tiles, arrows, T };
      },
      get writersCompactHtml(){
        const c = this.writersCompact;
        if (!c) return '';
        const lane = this.writersLane, sel = lane == null && this.writersFrom === 'compact' ? this.writersPick : '';
        const ic = (name, cls, fill) => `<i class="${fill ? 'ph-fill' : 'ph'} ${name} ${cls}" aria-hidden="true"></i>`;
        const v = (p, x) => this.writersVocab(p, x, 'label');
        // What starts a writer, one corner each, as the Lenovo figure marks a condition and a schedule.
        const MARKS = { you: ['-top-1.5 -right-1.5', 'text-base-content/70', false], event: ['-top-1.5 -left-1.5', 'text-warning', true], time: ['-bottom-1.5 -right-1.5', 'text-info', true] };
        const face = (k, cls) => ic(this.WRITERS_ICON[k] || 'ph-circle', cls);
        const marks = r => r.starts.filter(k => MARKS[k]).map(k => `<span class="absolute ${MARKS[k][0]} inline-flex rounded-full bg-base-100" data-part="start" data-start="${k}">`
          + ic(this.WRITERS_ICON[k] || 'ph-circle', 'text-sm ' + MARKS[k][1], MARKS[k][2]) + '</span>').join('');
        const glyphs = r => face(r.kind, 'text-xl text-base-content/80') + marks(r);
        const tile = t => `<button type="button" data-node="${esc(t.id)}" data-part="tile" aria-pressed="${sel === t.id}" aria-label="${esc(t.row.name)}" data-title-tip="${esc(t.row.name)}"`
          + ` class="absolute inline-flex items-center justify-center rounded-lg border border-base-300 bg-base-100 cursor-pointer transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-[var(--color-primary)]"`
          + ` style="left:${t.x}px;top:${t.y}px;width:${t.size}px;height:${t.size}px">${glyphs(t.row)}</button>`;
        const laneHtml = l => `<div class="absolute rounded-box bg-base-200/70" data-part="lane" data-lane="${esc(l.key)}" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;height:${l.h}px"></div>`
          + `<button type="button" data-lane-pick="${esc(l.key)}" aria-pressed="${lane === l.key}" data-title-tip="${esc(l.label)}" aria-label="${esc(l.label)}"`
          + ` class="absolute inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-pressed:bg-primary/15 aria-pressed:ring-2 aria-pressed:ring-[var(--color-primary)]"`
          + ` style="left:${l.x + c.T.pad}px;top:${l.y + c.T.top}px;width:${c.T.icon}px;height:${c.T.tile}px">${ic(l.icon, 'text-xl ' + (l.n ? 'text-primary' : 'text-base-content/40'))}</button>`;
        const arrow = a => { const on = sel && (a.from === sel || a.to === sel);
          return `<path d="${a.d}" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.5}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${a.style === 'poll' ? '7 4' : '2 4'}"`
            + ` class="${on ? 'text-primary' : 'text-base-content/60'}" marker-end="url(#set-machines-arrow)"/>`; };
        const two = (icon, first, second, more = '') => icon + `<span class="min-w-0 flex flex-col"><span class="font-semibold [overflow-wrap:anywhere]">${esc(first)}</span>`
          + (second ? `<span class="[overflow-wrap:anywhere]">${esc(second)}</span>` : '') + more + '</span>';
        const keyPick = String(lane || '').startsWith('key:') ? lane.slice(4).split(':') : null;
        const r = sel && c.tiles.find(t => t.id === sel)?.row, ln = lane != null && !keyPick && c.lanes.find(l => l.key === lane);
        const by = r && [...r.starts.map(s => v('starts', s)), ...r.started_by_writer.map(id => this.writersName(id))].join(', ');
        // A machine's other work is drawn on other tabs: its scheduled tasks
        // where docs/machines.csv names a runner there, and a tab of its own
        // where one carries the machine's key. The counts would need the
        // registry repo, which this tab does not read.
        const tabs = ln ? [...(this.tabLedes?.[ln.key] ? [[ln.key, 'Its own tab']] : []), ...(ln.runners?.length ? [['scheduled', 'Scheduled tasks']] : [])] : [];
        const links = tabs.map(([tab, text]) => `<a href="?view=map&tab=${esc(tab)}" data-set-tab="${esc(tab)}" class="link link-primary">${esc(text)}</a>`).join(' · ');
        // The key: the three kinds a tile's icon shows, then the three marks.
        const keyIcon = (p, k) => p === 'kind' ? face(k, 'text-xl text-base-content/80') : ic(this.WRITERS_ICON[k] || 'ph-circle', 'text-base ' + MARKS[k][1], MARKS[k][2]);
        const chip = (p, k) => `<button type="button" data-lane-pick="key:${p}:${k}" aria-pressed="${lane === 'key:' + p + ':' + k}" aria-label="${esc(v(p, k))}" data-title-tip="${esc(v(p, k))}"`
          + ` class="inline-flex items-center justify-center h-8 w-8 rounded-lg cursor-pointer transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-pressed:bg-primary/15 aria-pressed:ring-2 aria-pressed:ring-[var(--color-primary)]">${keyIcon(p, k)}</button>`;
        const key = `<div class="flex items-center gap-1 text-sm text-base-content/60" data-part="key" style="width:${c.w}px"><span class="mr-1">Key</span>`
          + ['agent', 'process', 'person'].map(k => chip('kind', k)).join('') + '<span class="mx-1 h-5 border-l border-base-300"></span>' + this.WRITERS_STARTS.map(k => chip('starts', k)).join('') + '</div>';
        const caption = keyPick ? two(`<span class="shrink-0 inline-flex items-center h-6">${keyIcon(...keyPick)}</span>`, (keyPick[0] === 'kind' ? 'A tile\'s icon: ' : 'A mark at a tile\'s corner: started by ') + v(...keyPick), this.writersVocab(...keyPick, 'gloss'))
          : ln ? two(ic(ln.icon, 'shrink-0 text-xl text-primary'), ln.label + (ln.n ? '' : ': no writer runs here'), ln.note, links ? `<span>${links}</span>` : '')
          : r ? two(`<span class="shrink-0 inline-flex items-center h-6">${face(r.kind, 'text-xl text-base-content/80')}</span>`, r.name,
              (by ? 'Started by ' + by + (r.polls ? ', found by polling' : '') + ' · ' : '') + 'sets on ' + r.sets_on.map(w => v('sets_on', w)).map(x => x.charAt(0).toLowerCase() + x.slice(1)).join(', '))
          : ic('ph-hand-tap', 'shrink-0 text-xl text-primary') + '<span>Tap a tile for the writer, or a lane\'s icon for the machine</span>';
        return `<div class="flex flex-col gap-1 min-w-0" data-diagram="map-set-machines">` + key
          + `<div class="relative shrink-0" style="width:${c.w}px;height:${c.h}px">` + c.lanes.map(laneHtml).join('')
          + `<svg class="absolute inset-0 pointer-events-none" width="${c.w}" height="${c.h}" viewBox="0 0 ${c.w} ${c.h}" aria-hidden="true">`
          + '<defs><marker id="set-machines-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerUnits="userSpaceOnUse" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="context-stroke"/></marker></defs>'
          + c.arrows.map(arrow).join('') + '</svg>' + c.tiles.map(tile).join('') + '</div>'
          + `<div class="flex items-start gap-1.5 min-h-12 min-w-0 text-base leading-6" data-part="compact-caption" aria-live="polite">${caption}</div></div>`;
      },
      writersCompactClick(e){
        const tab = e.target.closest?.('[data-set-tab]');
        if (tab) { e.preventDefault(); this.goAddr('?view=map&tab=' + tab.getAttribute('data-set-tab')); return; }
        const lane = e.target.closest?.('[data-lane-pick]'), tile = e.target.closest?.('[data-node]');
        if (lane) { const k = lane.getAttribute('data-lane-pick'); this.writersLane = this.writersLane === k ? null : k; return; }
        if (!tile) return;
        this.writersLane = null;
        const id = tile.getAttribute('data-node'), same = this.writersFrom === 'compact' && this.writersPick === id;
        this.writersIntent = '';
        this.writersPick = same ? '' : id;
        this.writersFrom = same ? '' : 'compact';
      },
      // An intent lights one path through the diagram, from what starts it to
      // where it lands, as a picked box lights what it touches; choosing either
      // clears the other. Off the path, boxes fade, so the path reads at a glance.
      writersWant(id){
        this.writersPick = '';
        this.writersIntent = this.writersIntent === id ? '' : id;
        if (this.writersStacked && this.writersIntent) this.$nextTick(() => this.writersShowPath());
      },
      // The shell owns the address (app/index.html, setMapCtx) and stamps
      // setintent only while Set is open.
      syncSetAddress(){
        if (this.mapTab === 'set') window.__app?.setMapCtx?.({ setintent: this.writersIntent });
      },
      // The stacked box is the map pane's visible height under the pinned tabs.
      writersFit(){
        const fit = this.$refs?.writersFit, pane = fit?.closest(MAP_PANE);
        if (!fit || !pane || !this.writersStacked) { this.writersFitH = 0; return; }
        const layout = fit.closest('[data-map-layout]');
        const stack = parseFloat(layout && getComputedStyle(layout).getPropertyValue('--map-stack-h')) || 0;
        this.writersFitH = Math.max(320, Math.floor(pane.clientHeight - stack - 8));
      },
      // On a phone a pick brings the box under the tabs and the diagram pane
      // to the path's first writer, so the lit path is in view.
      writersShowPath(){
        const fit = this.$refs.writersFit, body = this.$refs.writersBody, w = this.writersWanted;
        if (!fit || !body || !w) return;
        fit.scrollIntoView({ block: 'start', behavior: 'smooth' });
        const first = w.steps.map(k => body.querySelector('[data-writer="' + k + '"]')).find(Boolean);
        if (first) body.scrollTo({ top: body.scrollTop + first.getBoundingClientRect().top - body.getBoundingClientRect().top - 64, behavior: 'smooth' });
      },
      get writersWanted(){ return this.writersIntents.find(r => r.intent === this.writersIntent) || null; },
      writersDim(key){ return !!this.writersWanted && !this.writersHot && !this.writersLit(key); },
      // Shown while the question is chosen, hover or not, so the boxes do not
      // move under the pointer.
      writersCaveat(key){ const w = this.writersWanted; return w && w.caveat_at === key ? w.caveat : ''; },
      // Lit: the key itself, or anything one line away from what is hot. A
      // start lights its writers, a writer its starts, the writers it starts
      // and where it sets. Stacked there are no lines, so only the key itself is.
      writersLit(key){
        const want = !this.writersHot && this.writersWanted;
        if (want) return want.steps.includes(key);
        const hot = this.writersHot || this.writersPick;
        if (!hot) return false;
        if (hot === key) return true;
        const ends = (p) => [p.writer, p.end, p.from];
        return this.writersPaths.some(p => ends(p).includes(hot) && ends(p).includes(key));
      },
      writersName(id){ return (this.writersReg || []).find(r => r.writer === id)?.name || id; },
      // The card's rows, which say in words what the lines draw.
      writersFacts(r){
        const v = (p, x) => this.writersVocab(p, x, 'label');
        const by = r.started_by_writer.map(id => ({ writer: id, name: this.writersName(id) }));
        const starts = (this.writersReg || []).filter(o => o.started_by_writer.includes(r.writer))
          .map(o => ({ writer: o.writer, name: o.name }));
        const facts = [{ k: 'Runs on', text: v('machine', r.machine) }];
        const cred = this.writersCredentials.find(c => c.credential === r.credential);
        if (cred) facts.push({ k: 'Writes with', text: cred.label + ', committing as ' + cred.commits_as });
        if (r.model) facts.push({ k: 'Model', text: v('model', r.model) });
        if (r.starts.length) facts.push({ k: 'Started by', text: r.starts.map(s => v('starts', s)).join(', ') });
        if (by.length) facts.push({ k: r.starts.length ? 'Also started by' : 'Started by', text: '', writers: by,
                                    after: r.polls ? '(found by polling)' : '' });
        if (starts.length) facts.push({ k: 'Starts', text: '', writers: starts });
        facts.push({ k: 'Sets on', text: r.sets_on.map(w => v('sets_on', w)).join(', ') });
        facts.push({ k: 'How', text: r.mode.map(m => v('mode', m)).join(', ') });
        // A program a person works through reads as authored by design; anything
        // else reading as authored is the residual, flagged.
        const kinds = r.write_kind.map(k => k !== 'authored' ? (window.WriteKinds?.BY_KEY?.[k]?.label || k)
          : r.kind === 'person' ? 'Authored, a person committing directly'
          : 'Authored, the residual: nothing in its commits marks this writer yet, so they read as a person committing directly');
        facts.push({ k: 'In the Writes view', warn: r.kind !== 'person' && r.write_kind.includes('authored'),
                     text: kinds.length ? kinds.join('; ') : 'not yet measured' });
        return facts;
      },
      // The paths a writer sets on main directly, by docs/direct-to-main.csv's
      // `writer` column.
      writersMainPaths(r){
        return r ? this.writersMain.filter(d => d.writers.includes(r.writer)) : [];
      },
      writersDefinedUrl(r){
        const a = window.RepoAddress.parse(r.defined_in);
        return a?.ref ? window.RepoAddress.github.blob(a.repo, a.ref, a.path)
          : window.RepoAddress.github.blob(this.hub(), 'main', r.defined_in);
      },
      // Lines between the boxes the grid placed, side by side only. A start
      // runs to its writer, a writer to each place it sets, and one writer to a
      // writer it starts by a loop out to the left of the column, so the loop
      // never crosses a box. A writer that finds its start by polling is dashed.
      writersMeasure(){
        const root = this.$refs?.writers;
        if (!root || this.mapTab !== 'set' || !root.offsetWidth || !this.writersReg) return;
        const b = root.getBoundingClientRect();
        const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
          return { l: r.left - b.left, r: r.right - b.left, cy: (r.top + r.bottom) / 2 - b.top }; };
        const q = (attr, v) => box(root.querySelector('[' + attr + '="' + v + '"]'));
        const aWriter = box(root.querySelector('[data-writer]'));
        const aStart = box(root.querySelector('[data-set-start]'));
        this.writersStacked = !!(aWriter && aStart && aWriter.l < aStart.r + 8);
        this.writersFit();
        if (!aWriter || !aStart || this.writersStacked) { this.writersPaths = []; return; }
        const curve = (x1, y1, x2, y2) => 'M' + x1 + ' ' + y1 + ' C' + (x1 + x2) / 2 + ' ' + y1 + ' '
          + (x1 + x2) / 2 + ' ' + y2 + ' ' + x2 + ' ' + y2;
        const paths = [];
        for (const r of this.writersReg) {
          const at = q('data-writer', r.writer);
          if (!at) continue;
          for (const s of r.starts) {
            const from = q('data-set-start', s);
            if (from) paths.push({ writer: r.writer, end: 'start:' + s, style: 'solid', d: curve(from.r, from.cy, at.l, at.cy) });
          }
          for (const id of r.started_by_writer) {
            const from = q('data-writer', id);
            if (!from) continue;
            const x = Math.min(from.l, at.l) - Math.min(14 + Math.abs(at.cy - from.cy) * 0.12, aWriter.l - aStart.r - 12);
            paths.push({ writer: r.writer, from: id, style: r.polls ? 'poll' : 'starts',
                         d: 'M' + from.l + ' ' + from.cy + ' C' + x + ' ' + from.cy + ' ' + x + ' ' + at.cy + ' ' + at.l + ' ' + at.cy });
          }
          for (const w of r.sets_on) {
            const to = q('data-set-dest', w);
            if (to) paths.push({ writer: r.writer, end: 'dest:' + w, style: 'solid', d: curve(at.r, at.cy, to.l, to.cy) });
          }
        }
        this.writersPaths = paths;
      },
      get writersSvg(){
        const hot = this.writersHot || this.writersPick;
        const want = !this.writersHot && this.writersWanted;
        // An intent lights the lines between consecutive steps of its path only.
        const pairs = want && new Set(want.steps.slice(1).map((step, i) => want.steps[i] + '>' + step));
        const lit = pairs
          ? (p) => pairs.has(p.from ? p.from + '>' + p.writer : p.end.startsWith('start:') ? p.end + '>' + p.writer : p.writer + '>' + p.end)
          : (p) => !!hot && [p.writer, p.end, p.from].includes(hot);
        const dim = !!(pairs || hot);
        return [...this.writersPaths].sort((a, b) => lit(a) - lit(b)).map(p => {
          const on = lit(p);
          const dash = p.style === 'poll' ? ' stroke-dasharray="7 4"' : p.style === 'starts' ? ' stroke-dasharray="2 4"' : '';
          return '<path d="' + p.d + '" fill="none" stroke-linecap="round" stroke-width="' + (on ? 2.5 : 1.5) + '"' + dash
            + ' class="stroke-current ' + (on ? 'text-primary' : dim ? 'text-base-content/10' : 'text-base-content/25') + '"></path>';
        }).join('');
      },
    };
  });
}
if (window.Alpine?.data) registerMapSet();
else document.addEventListener('alpine:init', registerMapSet);
(window.__mapParts = window.__mapParts || {}).set = true;
