// map-set.js: the Map's Writers tab (map.js, MAP_PARTS; ?tab=set), in a file of its own.
// docs/writers.csv: what sets state in the estate, by the machine it runs on,
// with the credentials and the question each writer answers.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapSet() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'set',
        shape: 'mixed',
        row: 'One writer, a program or person that commits or moves a branch in an estate repository; beside the list, one How do I question; on the picked writer\'s card, one process that changes main directly.',
        key: 'writer for a writer; intent for a question; process for a direct change to main',
        sources: [
          { source: 'mehrlander/web-tools:docs/writers.csv', kind: 'file', role: 'base', note: 'the writers' },
          { source: 'mehrlander/web-tools:docs/intents.csv', kind: 'file', role: 'base', note: 'the questions; a picked one lights the writers its path column names' },
          { source: 'mehrlander/web-tools:docs/direct-to-main.csv', kind: 'file', role: 'base', note: 'the processes that change main directly, each under the writers its writer column names; on the picked writer\'s card only' },
          { source: 'mehrlander/web-tools:docs/machines.csv', kind: 'file', role: 'joined', on: 'machine', note: 'groups and orders the writers; a writer with no machine goes under Browser or unspecified' },
          { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'the property and its value, such as kind', note: 'the labels of kind, model, starts, sets_on and mode' },
          { source: 'mehrlander/web-tools:docs/credentials.csv', kind: 'file', role: 'joined', on: 'credential', note: 'on the picked writer\'s card only' },
          { source: 'mehrlander/web-tools:docs/map-tabs.csv', kind: 'file', role: 'joined', on: 'the machine\'s name', note: 'only the link to a machine\'s own tab, on its group heading' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapSet', function () {
    const {
      PROPS_VOCAB, mapToolbar, MACHINES_CSV, mapPillStrip, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    // The Writers tab: one row per writer, and the paths written to main directly,
    // then joined to authorized deployment records by key.
    const WRITERS_CSV = 'docs/writers.csv';
    const INTENTS_CSV = 'docs/intents.csv';
    const DIRECT_TO_MAIN = 'docs/direct-to-main.csv';
    const CREDENTIALS_CSV = 'docs/credentials.csv';
    const CAVEAT = key => `<p x-show="writersCaveat(${key})" class="flex items-start gap-1.5 text-base font-medium"><i class="ph ph-warning-circle mt-1 shrink-0"></i><span x-text="writersCaveat(${key})"></span></p>`;
    // A machine's other work is drawn on other tabs: one of its own, and its scheduled tasks.
    const MACHINE_LINKS = `<span class="ml-auto flex gap-3 text-sm font-normal"><template x-for="t in writersMachineTabs(g.machine)" :key="t.tab"><a :href="'?view=map&tab=' + t.tab" :data-set-tab="t.tab" @click.prevent="goAddr('?view=map&tab=' + t.tab)" class="link link-primary" x-text="t.name"></a></template></span>`;
    const ROWS = 'grid grid-cols-1 @3xl:grid-cols-[4rem_4.5rem_4rem_minmax(0,1fr)_7rem_9.5rem_4rem]';
    // The picked writer, in the column beside the list, or under its row where there is no column.
    const writersCard = `
              <template x-if="writersPicked">
                <div class="rounded-box border border-primary p-4 flex flex-col gap-3 scroll-mt-28" data-part="detail">
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <h3 class="text-lg font-semibold" x-text="writersPicked.name"></h3>
                    <span class="badge badge-sm badge-ghost" x-text="writersVocab('kind', writersPicked.kind, 'label')"
                          :data-title-tip="writersVocab('kind', writersPicked.kind, 'gloss')"></span>
                    <span x-show="writersPicked.model" class="badge badge-sm badge-ghost" x-text="writersVocab('model', writersPicked.model, 'label')"></span>
                    <a :href="writersDefinedUrl(writersPicked)" target="_blank" rel="noopener"
                       class="sm:ml-auto font-mono text-xs text-base-content/50 hover:text-primary break-all" x-text="writersPicked.defined_in"></a>
                  </div>
                  <p class="text-base" x-text="writersPicked.gloss"></p>
                  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-base">
                    <template x-for="f in writersFacts(writersPicked)" :key="f.k">
                      <div class="contents">
                        <dt class="text-base-content/60" x-text="f.k"></dt>
                        <dd :class="f.warn && 'text-warning'">
                          <span x-text="f.text"></span>
                          <template x-for="(o, i) in f.writers || []" :key="o.writer">
                            <!-- Stopped here, not only at the card: the pick takes the card away
                                 mid-press, its own stop with it, and the row under it would pick again. -->
                            <span class="@max-5xl/set:block"><button type="button" class="link link-primary cursor-pointer text-left @max-5xl/set:py-1" @click.stop="writersGo(o.writer)" x-text="o.name"></button><span class="@max-5xl/set:hidden" x-text="i < f.writers.length - 1 ? ', ' : ''"></span></span>
                          </template>
                          <span x-show="f.after" class="text-base-content/60" x-text="f.after"></span>
                        </dd>
                      </div>
                    </template>
                  </dl>
                  <div x-show="writersMainPaths(writersPicked).length" class="text-base">
                    <div class="text-base-content/60 mb-1">Changes on main directly <a x-blob="peek(DIRECT_TO_MAIN)" class="font-mono text-xs hover:text-primary" x-text="'(' + DIRECT_TO_MAIN + ')'"></a></div>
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
        this.$watch('writersIntent', () => this.syncSetAddress());
        this.partOpened('set', this);
      },
      readerChanged(){
        this.readAgain('writersReg', 'writers');
        this.writersMain = this.writersMachines = this.writersCredentials = this.writersIntents = [];
        this.writersPick = this.writersIntent = '';
        if (this.mapTab === 'set') this.loadWriters();
      },
      // A link to one of Set's questions, or Back and Forward to one.
      addressed({ setintent }) { this.writersIntent = setintent || ''; },

      tabReads() { return Promise.all([this.loadWriters(), this.loadPropsReg()]); },

      tabSources({ add }) {
        for (const p of [WRITERS_CSV, INTENTS_CSV, DIRECT_TO_MAIN, MACHINES_CSV, CREDENTIALS_CSV]) this.deploymentSource(add, p);
        add(WRITERS_CSV); add(INTENTS_CSV, 'How-to questions'); add(DIRECT_TO_MAIN, 'Paths set on main'); add(MACHINES_CSV, 'Machines'); add(CREDENTIALS_CSV, 'Credentials'); add(PROPS_VOCAB, 'Vocabulary'); add('docs/machines.md', 'Reference');
      },

      template: `
          <!-- ── Writers: what can set state in the estate, and where ─────
               docs/writers.csv, a row per writer under the machine it runs on,
               with a mark for each thing that starts it at the left and each
               place its changes go at the right. -->
          <section x-show="mapTab==='set'" data-at="writer-list">
            ${mapToolbar('')}
            <div x-show="writersLoading && !writersReg" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="writersErr" class="text-base text-error font-mono" x-text="writersErr"></p>
            <p x-show="writersReg" class="text-sm text-base-content/70 mb-2" x-text="writersPublic ? 'Public definitions only' : 'Includes private deployment records'"></p>
            <!-- The programs and people that change a repository, once, beside
                 the how-to questions (docs/intents.csv). A question lights its
                 path from start to landing, with its caveat at the step it
                 concerns; on one column the rows off that path are not drawn,
                 so the answer is on screen with the question. -->
            <div x-show="writersReg" class="@container/set"><div class="grid grid-cols-1 @5xl/set:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)] gap-x-8 gap-y-4 items-start">
            <label class="@5xl/set:hidden flex items-center gap-2" x-show="writersIntents.length">
              <i class="ph ph-question text-xl text-primary" aria-hidden="true"></i>
              <select class="select w-full min-w-0 flex-1 text-base truncate pr-9" aria-label="How do I" @change="writersWant($event.target.value)">
                <option value="" :selected="!writersIntent">How do I…</option>
                <template x-for="i in writersIntents" :key="i.intent"><option :value="i.intent" :selected="writersIntent === i.intent" x-text="writersAsk(i)"></option></template>
              </select>
            </label>
            <div class="min-w-0" data-at="set-writers">
            <div class="@container min-w-0" data-part="list">
              <div class="hidden @3xl:grid ${ROWS} sticky top-0 z-10 bg-base-100 border-b border-base-300 py-1.5 items-end text-base">
                <span class="col-span-3 px-1 text-sm text-base-content/60">Started by</span><span class="px-2 text-sm text-base-content/60">Changes a repository</span><span class="col-span-3 px-1 text-sm text-base-content/60">Lands on</span>
                <template x-for="k in WRITERS_ENDS" :key="k">
                  <button type="button" @click="writersTap(k)" :aria-pressed="writersPick === k ? 'true' : 'false'" :data-title-tip="writersEnd(k).gloss"
                          class="flex flex-col items-center gap-0.5 rounded-lg px-1 py-1 cursor-pointer hover:text-primary" :class="[writersLit(k) && 'bg-primary/10 text-primary', k === 'dest:local' && 'col-start-5']">
                    <i class="ph text-xl" :class="writersEnd(k).icon"></i><span x-text="writersEnd(k).label"></span></button>
                </template>
              </div>
              <!-- The columns' heads, where the rows have no columns. -->
              <div class="@3xl:hidden ${mapPillStrip} items-center gap-1.5" data-at="set-ends">
                <template x-for="k in WRITERS_ENDS" :key="k">
                  <button type="button" @click="writersTap(k)" :aria-pressed="writersPick === k ? 'true' : 'false'"
                          class="${mapChip} max-sm:min-h-9 cursor-pointer" :class="writersPick === k ? '${mapChipOn}' : '${mapChipOff}'">
                    <i class="ph text-base" :class="writersEnd(k).icon" aria-hidden="true"></i><span x-text="writersEnd(k).label"></span></button>
                </template>
              </div>
              <template x-for="g in writersByMachine" :key="g.machine || 'browser'">
                <div :class="!g.writers.some(r => writersLit(r.writer)) && (writersIntent || writersPick.includes(':')) && '@max-3xl:hidden'">
                  <h3 class="flex items-center gap-2 px-1 pt-4 pb-1 text-base font-semibold border-b border-base-300/70"><i class="ph text-xl text-base-content/60" :class="g.icon"></i><a x-show="writersMachineTab(g.machine)" :href="writersMachineTab(g.machine)" :data-set-tab="g.machine" @click.prevent="goAddr(writersMachineTab(g.machine))" class="inline-flex items-center gap-1 cursor-pointer hover:text-primary"><span x-text="writersVocab('machine', g.machine, 'label')"></span> <i class="ph ph-arrow-right text-sm" aria-hidden="true"></i></a><span x-show="!writersMachineTab(g.machine)" x-text="writersVocab('machine', g.machine, 'label')"></span>${MACHINE_LINKS}</h3>
                  <template x-for="r in g.writers" :key="r.writer">
                    <div class="${ROWS} items-center border-b border-base-300/70 py-2 @3xl:py-1.5 px-1 @3xl:px-0 text-base cursor-pointer hover:bg-base-200/60" data-part="item" :data-writer-row="r.writer"
                         @click="writersTap(r.writer)" :class="[writersPick === r.writer ? 'bg-primary/10' : '', writersDim(r.writer) && 'opacity-35 @max-3xl:hidden']">
                      <template x-for="k in WRITERS_ENDS.slice(0, 3)" :key="k"><span class="hidden @3xl:flex justify-center">
                        <i x-show="writersHas(r, k)" class="ph text-xl" :class="[writersEnd(k).icon, writersOn(r, k) ? 'text-primary' : writersIntent ? 'text-base-content/30' : 'text-base-content/70']" :aria-label="writersEnd(k).label"></i></span></template>
                      <div class="min-w-0 @3xl:px-2" :class="r.under && '@3xl:relative @3xl:pl-10'">
                        <span x-show="r.under" class="hidden @3xl:block absolute left-4 -top-1.5 h-5 w-4 rounded-bl border-l border-b border-base-content/30" aria-hidden="true"></span>
                        <button type="button" class="flex items-center gap-2 text-left font-medium cursor-pointer" :aria-pressed="writersPick === r.writer ? 'true' : 'false'" data-part="title">
                          <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[r.kind]" :data-title-tip="writersVocab('kind', r.kind, 'label')"></i>
                          <span :class="writersPick && writersPick !== r.writer && !writersPick.includes(':') && writersLit(r.writer) && 'text-primary'" x-text="r.name"></span><span x-show="r.model" class="badge badge-ghost" x-text="writersVocab('model', r.model, 'label')"></span></button>
                        <div x-show="writersAfter(r)" class="hidden @3xl:block pl-6.5" :class="writersIntent && writersLit(r.writer) && r.started_by_writer.some(id => writersLit(id)) ? 'text-primary' : 'text-base-content/60'" x-text="writersAfter(r)"></div>
                        <div class="@3xl:hidden flex flex-wrap items-center gap-x-1.5 pl-6.5 text-base-content/70">
                          <span x-text="[...r.starts.map(x => writersVocab('starts', x, 'label')), ...r.started_by_writer.map(x => writersName(x))].join(', ')"></span>
                          <i class="ph ph-arrow-right text-primary" aria-hidden="true"></i>
                          <span x-text="r.sets_on.map(x => x === 'branch' && r.branch.length ? r.branch.join(' and ') + (r.branch.length > 1 ? ' branches' : ' branch') : writersEnd('dest:' + x).label).join(', ')"></span></div>
                        ${CAVEAT('r.writer')}
                        <template x-for="k in WRITERS_ENDS" :key="k"><div x-show="writersIntent && writersOn(r, k)">${CAVEAT('k')}</div></template>
                      </div>
                      <template x-for="k in WRITERS_ENDS.slice(3)" :key="k"><span class="hidden @3xl:flex justify-center items-center gap-1">
                        <i x-show="writersHas(r, k)" class="ph text-xl" :class="[writersEnd(k).icon, writersOn(r, k) ? 'text-primary' : writersIntent ? 'text-base-content/30' : 'text-base-content/70']" :aria-label="writersEnd(k).label"></i><span x-show="r.branch.length && k === 'dest:branch'" class="text-sm leading-tight text-base-content/70" x-text="r.branch.join(', ')"></span></span></template>
                      <template x-if="writersPick === r.writer"><div class="@5xl/set:hidden col-span-full pt-2 cursor-auto" @click.stop>${writersCard}</div></template>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            </div>
            <div class="hidden @5xl/set:flex flex-col gap-6 min-w-0 sticky top-28 max-h-[calc(100dvh-10rem)] overflow-y-auto" data-set-side>
              <div x-show="writersIntents.length" class="flex flex-col gap-0.5" data-at="set-intents">
                <h3 class="px-3 pb-1 text-base font-semibold">How do I…</h3>
                <template x-for="i in writersIntents" :key="i.intent">
                  <button type="button" @click="writersWant(i.intent)" :data-intent="i.intent" :aria-pressed="writersIntent === i.intent"
                          class="rounded-lg px-3 py-1.5 text-left text-base cursor-pointer" :class="writersIntent === i.intent ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-base-200'" x-text="writersAsk(i)"></button>
                </template>
              </div>
              ${writersCard}
            </div>
            </div></div>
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
      writersPublic: true,
      writersErr: '',
      writersPick: '',
      writersIntents: [],
      // A question without the words the list's heading already says.
      writersAsk(i){ return i.label.replace(/^How do I /, ''); },
      // The picked question rides in the address as ?setintent= while Set is
      // open (syncSetAddress), so a link or a reload opens on it.
      writersIntent: (q => q.get('view') === 'map' && q.get('tab') === 'set' && q.get('setintent') || '')(new URLSearchParams(location.search)),
      WRITERS_ENDS: ['start:you', 'start:event', 'start:time', 'dest:local', 'dest:branch', 'dest:main'],
      DIRECT_TO_MAIN,
      writersMain: [],
      // The machine boxes, in order, with their labels, icons and glosses: docs/machines.csv.
      writersMachines: [],
      writersCredentials: [],
      WRITERS_ICON: {
        you: 'ph-user', event: 'ph-lightning', time: 'ph-clock',
        local: 'ph-hard-drives', branch: 'ph-git-branch', main: 'ph-git-commit',
        agent: 'ph-chat-circle-dots', process: 'ph-gear-six', person: 'ph-user',
      },
      loadWriters(){
        return this.readOnce('writersReg', 'writers', 'Writers', async (gh, current) => {
          // An older ref lacks the last three files; any other failure is said.
          const [[f, dtm], more] = await Promise.all([this.hubTexts([WRITERS_CSV, DIRECT_TO_MAIN], gh),
            this.readEach([INTENTS_CSV, MACHINES_CSV, CREDENTIALS_CSV], async p => { const t = await window.GH.found(this.hubTexts([p], gh)); return t && [p, window.Csv.rows(t[0])]; })]);
          const got = Object.fromEntries(more.got);
          let publicOnly = !this.hasToken();
          const [writers, paths, machines, credentials, intents] = await this.deploymentRows([
            [WRITERS_CSV, 'writer', window.Csv.rows(f)], [DIRECT_TO_MAIN, 'process', window.Csv.rows(dtm)],
            [MACHINES_CSV, 'machine', got[MACHINES_CSV] || []], [CREDENTIALS_CSV, 'credential', got[CREDENTIALS_CSV] || []],
            [INTENTS_CSV, 'intent', got[INTENTS_CSV] || []],
          ], () => { publicOnly = true; });
          if (!current()) return;
          this.writersPublic = publicOnly;
          const rows = writers.map(r => ({
            ...r,
            starts: window.Csv.list(r.starts),
            started_by_writer: window.Csv.list(r.started_by_writer),
            sets_on: window.Csv.list(r.sets_on),
            branch: window.Csv.list(r.branch),
            mode: window.Csv.list(r.mode),
            write_kind: window.Csv.list(r.write_kind),
            polls: r.polls === 'yes',
          }));
          if (!rows.length) throw new Error('no writers');
          this.writersMain = paths
            .map(d => ({ ...d, writers: window.Csv.list(d.writer) }));
          // Without the machines registry the figure still draws, one bare box per machine.
          this.writersMachines = machines.length ? machines : [...new Set(rows.map(r => r.machine).filter(Boolean))].map(machine => ({ machine }));
          // What each writer commits with, for its card.
          this.writersCredentials = credentials;
          // The intents are a lens on the diagram, so the diagram draws without them.
          this.writersIntents = intents.map(r => ({ ...r, steps: window.Csv.list(r.path) }));
          // Where the card is beside the list, one writer is picked from the start.
          if (innerWidth >= 1280 && !this.writersIntent && !this.writersPick) this.writersPick = rows[0].writer || '';
          return rows;
        });
      },
      writersVocab(property, value, field){
        // A machine's label and gloss are docs/machines.csv's. A page names no
        // machine: it runs in whatever browser opens it.
        if (property === 'machine') {
          if (!value) return field === 'label' ? 'Browser or unspecified' : field === 'gloss' ? 'A browser action or a writer without an assigned machine.' : '';
          const v = this.writersMachines.find(x => x.machine === value);
          return v?.[field] || (field === 'label' ? value : '');
        }
        const row = (this.propsReg?.vocab || []).find(
          x => x.registry === 'writers' && x.property === property && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
      },
      // One box per machine in the registry's order, then one for the pages,
      // which run in whatever browser opens them. A writer that another writer
      // in its box starts stands under that one (writersNested).
      get writersByMachine(){
        const rows = this.writersReg || [];
        return [...this.writersMachines.map(v => ({ machine: v.machine, icon: v.icon, writers: rows.filter(r => r.machine === v.machine) })),
                { machine: '', icon: 'ph-browser', writers: rows.filter(r => !r.machine) }]
          .filter(g => g.writers.length).map(g => ({ ...g, writers: this.writersNested(g.writers) }));
      },
      writersNested(rows){
        const has = new Set(rows.map(r => r.writer));
        const over = r => r.started_by_writer.find(id => has.has(id)) || '';
        const walk = (r, under, seen) => seen.has(r.writer) ? [] : (seen.add(r.writer),
          [{ ...r, under }, ...rows.filter(k => over(k) === r.writer).flatMap(k => walk(k, r.writer, seen))]);
        const seen = new Set();
        return [...rows.filter(r => !over(r)), ...rows].flatMap(r => walk(r, '', seen));
      },
      writersMachineTabs(key){
        const m = this.writersMachines.find(v => v.machine === key);
        return [m?.runners?.length && { tab: 'scheduled', name: 'Scheduled tasks' }].filter(Boolean);
      },
      writersMachineTab(key){ return this.tabLedes?.[key] ? '?view=map&tab=' + key : ''; },
      get writersPicked(){ return (this.writersReg || []).find(r => r.writer === this.writersPick) || null; },
      writersTap(key){
        this.writersIntent = '';
        this.writersPick = this.writersPick === key ? '' : key;
        // Beside the list, the card may start below the ten questions.
        this.$nextTick(() => this.$root.querySelector('[data-set-side] [data-part="detail"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
        if (this.writersPick && !key.includes(':')) this.writersShow(key);
      },
      // A writer named in another's card. On one column the card opens under
      // the writer's own row, so the pane goes to that row.
      writersGo(key){ this.writersPick = key; this.writersShow(key); },
      writersShow(key){
        if (this.$root.querySelector('[data-set-side]')?.offsetWidth) return;
        this.tapReveal(root => root.querySelector('[data-writer-row="' + CSS.escape(key) + '"]'));
      },
      // One start or one landing place: its words, short enough for a column head.
      writersEnd(key){
        const [side, v] = key.split(':'), p = side === 'start' ? 'starts' : 'sets_on';
        const label = this.writersVocab(p, v, 'label').replace(/^An? /, '');
        return { icon: this.WRITERS_ICON[v], gloss: this.writersVocab(p, v, 'gloss'), label: v === 'main' ? label : label.charAt(0).toUpperCase() + label.slice(1) };
      },
      writersHas(r, key){ const [side, v] = key.split(':'); return (side === 'start' ? r.starts : r.sets_on).includes(v); },
      // A mark is on where the picked question passes through it, or where it or its row is picked.
      writersOn(r, key){
        const w = this.writersWanted;
        if (w) { const i = w.steps.indexOf(r.writer); return i >= 0 && (w.steps[i - 1] === key || w.steps[i + 1] === key); }
        return this.writersHas(r, key) && (this.writersPick === r.writer || this.writersPick === key);
      },
      // The starters the row does not stand under, each with its machine.
      writersAfter(r){
        const rest = r.started_by_writer.filter(id => id !== r.under).map(id => {
          const at = (this.writersReg || []).find(w => w.writer === id)?.machine;
          return this.writersName(id) + (at && at !== r.machine ? ' (' + this.writersVocab('machine', at, 'label') + ')' : '');
        });
        return rest.length ? (r.under ? 'also ' : 'Started by ') + rest.join(', ') : '';
      },
      // An intent lights one path through the diagram, from what starts it to
      // where it lands, as a picked box lights what it touches; choosing either
      // clears the other. Off the path, boxes fade, so the path reads at a glance.
      writersWant(id){
        this.writersPick = '';
        this.writersIntent = this.writersIntent === id ? '' : id;
      },
      // The shell owns the address (app/index.html, setMapCtx) and stamps
      // setintent only while Set is open.
      syncSetAddress(){
        if (this.mapTab === 'set') window.__app?.setMapCtx?.({ setintent: this.writersIntent });
      },
      get writersWanted(){ return this.writersIntents.find(r => r.intent === this.writersIntent) || null; },
      writersDim(key){ return (!!this.writersWanted || this.writersPick.includes(':')) && !this.writersLit(key); },
      // Shown while the question is chosen, hover or not, so the boxes do not
      // move under the pointer.
      writersCaveat(key){ const w = this.writersWanted; return w && w.caveat_at === key ? w.caveat : ''; },
      // Lit: the key itself, or anything one line away from what is hot. A
      // start lights its writers, a writer its starts, the writers it starts
      // and where it sets.
      writersLit(key){
        const want = this.writersWanted;
        if (want) return want.steps.includes(key);
        const hot = this.writersPick;
        if (!hot) return false;
        if (hot === key) return true;
        return (this.writersReg || []).some(r => {
          const near = [...r.starts.map(s => 'start:' + s), ...r.started_by_writer, ...r.sets_on.map(d => 'dest:' + d)];
          return (r.writer === hot && near.includes(key)) || (r.writer === key && near.includes(hot));
        });
      },
      writersName(id){ return (this.writersReg || []).find(r => r.writer === id)?.name || id; },
      // The card's rows: what the writer's own row does not show.
      writersFacts(r){
        const v = (p, x) => this.writersVocab(p, x, 'label');
        const by = r.started_by_writer.map(id => ({ writer: id, name: this.writersName(id) }));
        const starts = (this.writersReg || []).filter(o => o.started_by_writer.includes(r.writer))
          .map(o => ({ writer: o.writer, name: o.name }));
        const facts = [];
        const cred = this.writersCredentials.find(c => c.credential === r.credential);
        if (cred) facts.push({ k: 'Writes with', text: cred.label + ', committing as ' + cred.commits_as });
        if (by.length) facts.push({ k: 'Started by', text: '', writers: by,
                                    after: r.polls ? '(found by polling)' : '' });
        if (starts.length) facts.push({ k: 'Starts', text: '', writers: starts });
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
    };
  });
}
if (window.Alpine?.data) registerMapSet();
else document.addEventListener('alpine:init', registerMapSet);
(window.__mapParts = window.__mapParts || {}).set = true;
