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
  Alpine.data('mapSet', function () {
    const {
      useRef, PROPS_VOCAB, mapToolbar, MACHINES_CSV,
    } = window.MapUi;

    // The Set tab: one row per writer, and the paths written to main directly,
    // both public, so read like any docs CSV.
    const WRITERS_CSV = 'docs/writers.csv';
    const INTENTS_CSV = 'docs/intents.csv';
    const DIRECT_TO_MAIN = 'docs/direct-to-main.csv';
    const CREDENTIALS_CSV = 'docs/credentials.csv';
    // The two versions under trial, picked by ?setLayout= or the tab's switch.
    const askedLayout = () => { try { return new URLSearchParams(location.search).get('setLayout') === 'b' ? 'b' : 'a'; } catch { return 'a'; } };
    const CAVEAT = key => `<p x-show="writersCaveat(${key})" class="flex items-start gap-1.5 text-base font-medium"><i class="ph ph-warning-circle mt-1 shrink-0"></i><span x-text="writersCaveat(${key})"></span></p>`;
    // A machine's other work is drawn on other tabs: one of its own, and its scheduled tasks.
    const MACHINE_LINKS = `<span class="ml-auto flex gap-3 text-sm font-normal"><template x-for="t in writersMachineTabs(g.machine)" :key="t.tab"><a :href="'?view=map&tab=' + t.tab" :data-set-tab="t.tab" @click.prevent="goAddr('?view=map&tab=' + t.tab)" class="link link-primary" x-text="t.name"></a></template></span>`;
    const ROWS = 'grid grid-cols-1 @3xl:grid-cols-[4rem_4.5rem_4rem_minmax(0,1fr)_7rem_9.5rem_4rem]';
    // The picked writer, in the column beside either version.
    const writersCard = `
              <template x-if="writersPicked">
                <div class="rounded-box border border-primary p-4 flex flex-col gap-3 scroll-mt-28" data-part="detail">
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <h3 class="text-lg font-semibold" x-text="writersPicked.name"></h3>
                    <span class="badge badge-sm badge-ghost" x-text="writersVocab('kind', writersPicked.kind, 'label')"
                          :data-title-tip="writersVocab('kind', writersPicked.kind, 'gloss')"></span>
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
                            <span><button type="button" class="link link-primary cursor-pointer" @click="writersPick = o.writer" x-text="o.name"></button><span x-text="i < f.writers.length - 1 ? ', ' : ''"></span></span>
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
      // A link to one of Set's questions, or Back and Forward to one.
      addressed({ setintent }) { this.writersIntent = setintent || ''; },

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
            ${mapToolbar(`<span x-show="setLayout === 'b'" class="hidden sm:flex items-center gap-4 text-base">
                <span class="flex items-center gap-1.5"><svg width="28" height="6" aria-hidden="true"><path d="M2 3H26" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 4"/></svg>starts another</span>
                <span class="flex items-center gap-1.5"><svg width="28" height="6" aria-hidden="true"><path d="M2 3H26" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 4"/></svg>leaves work another polls for</span></span>`, '', `<div class="join" role="radiogroup" aria-label="Version" data-set-switch>
                <template x-for="k in ['a', 'b']" :key="k">
                  <button type="button" role="radio" :aria-checked="setLayout === k ? 'true' : 'false'" @click="setSetLayout(k)"
                          class="btn btn-sm join-item" :class="setLayout === k && 'btn-primary'" x-text="'Version ' + k.toUpperCase()"></button>
                </template>
              </div>`)}
            <div x-show="writersLoading && !writersReg" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="writersErr" class="text-base text-error font-mono" x-text="writersErr"></p>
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
            <div class="min-w-0" data-at="diagram-map-set-writers">
            <!-- Version A: a row per writer, what starts it at the left and where its changes go at the right. -->
            <div x-show="setLayout === 'a'" class="@container min-w-0" data-part="list">
              <div class="hidden @3xl:grid ${ROWS} sticky top-0 z-10 bg-base-100 border-b border-base-300 py-1.5 items-end text-base">
                <span class="col-span-3 px-1 text-sm text-base-content/60">What starts it</span><span class="px-2 text-sm text-base-content/60">What changes a repository, by the machine it runs on</span><span class="col-span-3 px-1 text-sm text-base-content/60">Where its changes go</span>
                <template x-for="k in WRITERS_ENDS" :key="k">
                  <button type="button" @click="writersTap(k)" :aria-pressed="writersPick === k ? 'true' : 'false'" :data-title-tip="writersEnd(k).gloss"
                          class="flex flex-col items-center gap-0.5 rounded-lg px-1 py-1 cursor-pointer hover:text-primary" :class="[writersLit(k) && 'bg-primary/10 text-primary', k === 'dest:local' && 'col-start-5']">
                    <i class="ph text-xl" :class="writersEnd(k).icon"></i><span x-text="writersEnd(k).label"></span></button>
                </template>
              </div>
              <template x-for="g in writersByMachine" :key="g.machine || 'browser'">
                <div :class="!g.writers.some(r => writersLit(r.writer)) && writersIntent && '@max-3xl:hidden'">
                  <h3 class="flex items-center gap-2 px-1 pt-4 pb-1 text-base font-semibold border-b border-base-300/70"><i class="ph text-xl text-base-content/60" :class="g.icon"></i><span x-text="writersVocab('machine', g.machine, 'label')"></span>${MACHINE_LINKS}</h3>
                  <template x-for="r in g.writers" :key="r.writer">
                    <div class="${ROWS} items-center border-b border-base-300/70 py-2 @3xl:py-1.5 px-1 @3xl:px-0 text-base cursor-pointer hover:bg-base-200/60" data-part="item" :data-writer-row="r.writer"
                         @click="writersTap(r.writer)" :class="[writersPick === r.writer ? 'bg-primary/10' : '', writersDim(r.writer) && 'opacity-35 @max-3xl:hidden']">
                      <template x-for="k in WRITERS_ENDS.slice(0, 3)" :key="k"><span class="hidden @3xl:flex justify-center">
                        <i x-show="writersHas(r, k)" class="ph text-xl" :class="[writersEnd(k).icon, writersOn(r, k) ? 'text-primary' : writersIntent ? 'text-base-content/30' : 'text-base-content/70']" :aria-label="writersEnd(k).label"></i></span></template>
                      <div class="min-w-0 @3xl:px-2">
                        <button type="button" class="flex items-center gap-2 text-left font-medium cursor-pointer" :aria-pressed="writersPick === r.writer ? 'true' : 'false'" data-part="title">
                          <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[r.kind]" :data-title-tip="writersVocab('kind', r.kind, 'label')"></i>
                          <span :class="writersPick && writersPick !== r.writer && !writersPick.includes(':') && writersLit(r.writer) && 'text-primary'" x-text="r.name"></span><span x-show="r.model" class="badge badge-ghost" x-text="writersVocab('model', r.model, 'label')"></span></button>
                        <div x-show="r.started_by_writer.length" class="hidden @3xl:block pl-6.5" :class="writersIntent && writersLit(r.writer) && r.started_by_writer.some(id => writersLit(id)) ? 'text-primary' : 'text-base-content/60'" x-text="writersAfter(r)"></div>
                        <div class="@3xl:hidden flex flex-wrap items-center gap-x-1.5 pl-6.5 text-base-content/70">
                          <span x-text="[...r.starts.map(x => writersVocab('starts', x, 'label')), ...r.started_by_writer.map(x => writersName(x))].join(', ')"></span>
                          <i class="ph ph-arrow-right text-primary" aria-hidden="true"></i>
                          <span x-text="r.sets_on.map(x => writersEnd('dest:' + x).label).join(', ')"></span></div>
                        ${CAVEAT('r.writer')}
                        <template x-for="k in WRITERS_ENDS" :key="k"><div x-show="writersIntent && writersOn(r, k)">${CAVEAT('k')}</div></template>
                      </div>
                      <template x-for="k in WRITERS_ENDS.slice(3)" :key="k"><span class="hidden @3xl:flex justify-center">
                        <i x-show="writersHas(r, k)" class="ph text-xl" :class="[writersEnd(k).icon, writersOn(r, k) ? 'text-primary' : writersIntent ? 'text-base-content/30' : 'text-base-content/70']" :aria-label="writersEnd(k).label"></i></span></template>
                      <template x-if="writersPick === r.writer"><div class="@5xl/set:hidden col-span-full pt-2 cursor-auto" @click.stop>${writersCard}</div></template>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            <!-- Version B: the same writers as boxes, with a line for each start and each place their changes go. -->
            <div x-show="setLayout === 'b'" class="@container min-w-0">
            <div x-ref="writers" data-diagram="map-set-writers" data-pattern="figure"
                 x-init="window.ResizeObserver && new ResizeObserver(() => writersMeasure()).observe($el)"
                 class="relative grid grid-cols-1 gap-y-6 @3xl:gap-y-0 @3xl:grid-cols-[minmax(6rem,auto)_minmax(3rem,1fr)_minmax(17rem,auto)_minmax(3rem,1fr)_minmax(9rem,auto)]">
              <!-- Markup, not x-for: a <template> inside <svg> is an SVG element. -->
              <svg class="absolute inset-0 w-full h-full overflow-visible pointer-events-none" aria-hidden="true" x-html="writersSvg"></svg>
              <!-- What starts a writer -->
              <div class="relative @3xl:col-start-1 self-start flex flex-col gap-2">
                <h3 class="text-base font-semibold">What starts it</h3>
                <div class="flex flex-row flex-wrap gap-2 @3xl:flex-col">
                  <template x-for="s in WRITERS_STARTS" :key="s">
                    <div class="contents">
                    <button type="button" :data-set-start="s" @click="writersTap('start:' + s)"
                            @mouseenter="writersHot = 'start:' + s" @mouseleave="writersHot = ''"
                            :aria-pressed="writersPick === 'start:' + s" :data-title-tip="writersVocab('starts', s, 'gloss')"
                            class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left cursor-pointer transition-colors"
                            :class="[writersLit('start:' + s) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim('start:' + s) && 'opacity-40 @max-3xl:hidden']">
                      <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[s]"></i>
                      <span class="text-base" x-text="writersVocab('starts', s, 'label')"></span>
                    </button>
                    <p x-show="writersCaveat('start:' + s)" class="flex items-start gap-1.5 px-3 text-base font-medium w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat('start:' + s)"></span></p>
                    </div>
                  </template>
                </div>
              </div>
              <!-- The writers, grouped by the machine they run on -->
              <div class="relative @3xl:col-start-3 flex flex-col gap-3">
                <h3 class="text-base font-semibold">What changes a repository, by the machine it runs on</h3>
                <template x-for="g in writersByMachine" :key="g.machine || 'browser'">
                  <div class="rounded-box border border-base-300 bg-base-200/40 p-2 flex flex-col gap-1.5" data-part="item" :class="writersIntent && !g.writers.some(r => writersLit(r.writer)) && '@max-3xl:hidden'">
                    <div class="flex items-center gap-1.5 px-1 text-sm text-base-content/60" :data-title-tip="writersVocab('machine', g.machine, 'gloss')">
                      <i class="ph" :class="g.icon"></i><span x-text="writersVocab('machine', g.machine, 'label')"></span>${MACHINE_LINKS}
                    </div>
                    <template x-for="r in g.writers" :key="r.writer">
                      <div class="contents">
                      <button type="button" :data-writer="r.writer" @click="writersTap(r.writer)"
                              @mouseenter="writersHot = r.writer" @mouseleave="writersHot = ''" :aria-pressed="writersPick === r.writer"
                              class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left cursor-pointer transition-colors"
                              :class="[writersPick === r.writer ? 'border-primary bg-primary/10' : writersLit(r.writer) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim(r.writer) && 'opacity-40 @max-3xl:hidden']">
                        <i class="ph text-base text-base-content/50" :class="WRITERS_ICON[r.kind]"
                           :data-title-tip="writersVocab('kind', r.kind, 'label')"></i>
                        <span class="text-base" x-text="r.name"></span>
                        <span x-show="r.model" class="badge badge-sm badge-ghost ml-auto" x-text="writersVocab('model', r.model, 'label')"></span>
                      </button>
                      <p x-show="writersCaveat(r.writer)" class="flex items-start gap-1.5 px-3 text-base font-medium w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat(r.writer)"></span></p>
                      <template x-if="writersPick === r.writer"><div class="@5xl/set:hidden col-span-full pt-2 cursor-auto" @click.stop>${writersCard}</div></template>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <!-- Where what they set lands -->
              <div class="relative @3xl:col-start-5 self-start flex flex-col gap-2">
                <h3 class="text-base font-semibold">Where its changes go</h3>
                <div class="flex flex-row flex-wrap items-center gap-2 @3xl:flex-col @3xl:items-stretch">
                  <template x-for="d in WRITERS_DESTS" :key="d">
                    <div class="contents">
                      <button type="button" :data-set-dest="d" @click="writersTap('dest:' + d)"
                              @mouseenter="writersHot = 'dest:' + d" @mouseleave="writersHot = ''"
                              :aria-pressed="writersPick === 'dest:' + d" :data-title-tip="writersVocab('sets_on', d, 'gloss')"
                              class="flex items-center gap-2 px-3 py-1.5 rounded-box bg-base-100 border-2 text-left cursor-pointer transition-colors"
                              :class="[writersLit('dest:' + d) ? 'border-primary' : 'border-base-300 hover:border-primary/60', writersDim('dest:' + d) && 'opacity-40 @max-3xl:hidden']">
                        <i class="ph text-lg text-base-content/60" :class="WRITERS_ICON[d]"></i>
                        <span class="text-base" :class="d === 'main' && 'font-mono'" x-text="writersVocab('sets_on', d, 'label')"></span>
                      </button>
                      <span x-show="d === 'branch'" class="flex items-center gap-1 px-2 text-sm text-base-content/60">
                        <i class="ph ph-arrow-down"></i>merged by a pull request</span>
                      <p x-show="writersCaveat('dest:' + d)" class="flex items-start gap-1.5 px-3 text-base font-medium w-0 min-w-full"><i class="ph ph-warning-circle mt-0.5 shrink-0"></i><span x-text="writersCaveat('dest:' + d)"></span></p>
                    </div>
                  </template>
                </div>
              </div>
            </div>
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
      writersErr: '',
      writersHot: '',
      writersPick: '',
      writersPaths: [],
      writersIntents: [],
      // A question without the words the list's heading already says.
      writersAsk(i){ return i.label.replace(/^How do I /, ''); },
      // The picked question rides in the address as ?setintent= while Set is
      // open (syncSetAddress), so a link or a reload opens on it.
      writersIntent: (q => q.get('view') === 'map' && q.get('tab') === 'set' && q.get('setintent') || '')(new URLSearchParams(location.search)),
      setLayout: askedLayout(),
      WRITERS_ENDS: ['start:you', 'start:event', 'start:time', 'dest:local', 'dest:branch', 'dest:main'],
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
          // Where the card is beside the list, one writer is picked from the start.
          if (innerWidth >= 1280 && !this.writersIntent && !this.writersPick) this.writersPick = rows[0].writer || '';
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
      writersMachineTabs(key){
        const m = this.writersMachines.find(v => v.machine === key);
        return [this.tabLedes?.[key] && { tab: key, name: 'Its own tab' }, m?.runners?.length && { tab: 'scheduled', name: 'Scheduled tasks' }].filter(Boolean);
      },
      get writersPicked(){ return (this.writersReg || []).find(r => r.writer === this.writersPick) || null; },
      writersTap(key){
        this.writersIntent = '';
        this.writersPick = this.writersPick === key ? '' : key;
        // Beside the list, the card may start below the ten questions.
        this.$nextTick(() => this.$root.querySelector('[data-set-side] [data-part="detail"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      },
      setSetLayout(k){
        this.setLayout = k;
        const u = new URL(location.href);
        u.searchParams.set('setLayout', k);
        try { history.replaceState(history.state, '', u); } catch {}
        this.$nextTick(() => this.writersMeasure());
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
      writersAfter(r){ return 'Started by ' + r.started_by_writer.map(id => this.writersName(id)).join(', ') + (r.polls ? ', found by polling' : ''); },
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
      writersDim(key){ return !this.writersHot && (!!this.writersWanted || this.writersPick.includes(':')) && !this.writersLit(key); },
      // Shown while the question is chosen, hover or not, so the boxes do not
      // move under the pointer.
      writersCaveat(key){ const w = this.writersWanted; return w && w.caveat_at === key ? w.caveat : ''; },
      // Lit: the key itself, or anything one line away from what is hot. A
      // start lights its writers, a writer its starts, the writers it starts
      // and where it sets.
      writersLit(key){
        const want = !this.writersHot && this.writersWanted;
        if (want) return want.steps.includes(key);
        const hot = this.writersHot || this.writersPick;
        if (!hot) return false;
        if (hot === key) return true;
        return (this.writersReg || []).some(r => {
          const near = [...r.starts.map(s => 'start:' + s), ...r.started_by_writer, ...r.sets_on.map(d => 'dest:' + d)];
          return (r.writer === hot && near.includes(key)) || (r.writer === key && near.includes(hot));
        });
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
        facts.push({ k: 'Changes go to', text: r.sets_on.map(w => v('sets_on', w)).join(', ') });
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
        if (!aWriter || !aStart || aWriter.l < aStart.r + 8) { this.writersPaths = []; return; }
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
