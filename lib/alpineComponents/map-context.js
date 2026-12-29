// map-context.js: the Map's Context tab (map.js, MAP_PARTS), in a file of its own.
// docs/context-sources.csv: every source that shapes a session, the questions
// each bears on, and the paths by which one arrives.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapContext() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'context',
        shape: 'mixed', row: 'One source that shapes a session; above the table, one question that several sources bear on; under Session records, one instruction file in context at session start, or one skill invoked, with its count of recorded sessions.',
        key: 'id for a source; topic for a question; path for an instruction file or a skill (a skill\'s path is its name)',
        sources: [
          { source: 'mehrlander/web-tools:docs/context-sources.csv', kind: 'file', role: 'base', note: 'the public sources' },
          { source: 'mehrlander/web-tools-private:environment/context-sources.csv', kind: 'file', role: 'base', note: 'the private sources; read only with a token' },
          { source: 'mehrlander/web-tools:docs/context-topics.csv', kind: 'file', role: 'base', note: 'the questions; a source belongs to each one its topics column names' },
          { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'base', note: 'the instruction files and skills under Session records; also a source\'s recorded sessions, matched by its tally (startup:path or skill:name); read only with a token' },
          { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'the property and its value, such as role', note: 'the role label on a source, and the labels and meanings in its panel' },
          { source: 'mehrlander/web-tools:docs/properties.csv', kind: 'file', role: 'joined', on: 'the property name', note: 'in a source\'s panel only: the values each scale lists, in order' },
          { source: 'mehrlander/web-tools:docs/context-links.csv', kind: 'file', role: 'joined', on: 'source id, in from and to', note: 'only on a picked question\'s declared paths and in a source\'s panel' },
          { source: 'mehrlander/web-tools:skills/hooks/hooks.json', kind: 'file', role: 'joined', on: 'the hook script\'s file name, against a source\'s path under skills/hooks/', note: 'only the trigger on a picked question\'s declared paths and the connections in a source\'s panel' },
          { source: 'mehrlander/web-tools:skills/manifest.csv', kind: 'file', role: 'joined', on: 'skill name', note: 'marks an invoked skill that is not in the plugin' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapContext', function () {
    const {
      useRef, CTX_MANIFEST, CTX_TOPICS, mapPillStrip, mapToolbar, ctxPrivRef, CTX_HOOKS, tipOn, tipPanel, mapQuestionGrid,
      mapQuestionRow, mapQuestionOn, mapQuestionOff, treeOpener, squareRows,
    } = window.MapUi;

    const CTX_LINKS = 'docs/context-links.csv';
    const CTX_PRIVATE = 'environment/context-sources.csv';
    // One table, filtered by a question when one is picked. The retired
    // ?ctxlens= groupings need no alias: with no ?ctxtopic= an address lands
    // on every source, which is where ctxlens=sources used to go.
    const ctxSortFromAddress = () => {
      const query = new URLSearchParams(location.search);
      return query.get('ctxsort') === 'usage' || query.get('ctxlens') === 'measured' ? 'usage' : query.get('ctxsort') === 'name' ? 'name' : 'when';
    };
    // Outermost first.
    const CTX_CIRCLES = [
      { key: 'account', label: 'claude.ai account' },
      { key: 'environment', label: 'Cloud environment' },
      { key: 'user', label: 'User scope' },
      { key: 'plugin', label: 'Portable plugin' },
      { key: 'repo', label: 'Checked-out repos' },
      { key: 'session', label: 'The session' },
    ];
    // A source's panel draws each classified property as the whole scale of
    // its values, in docs/properties.csv's order, with the source's own value
    // lit, so a value is read among its alternatives instead of as a bare
    // word. Labels and meanings are docs/vocabularies.csv's. `note` names the
    // property whose meaning is spelled out under the scale: `arrives` has
    // ten values, too many to draw, so it rides as the note on `when`.
    const CTX_SCALES = [
      { key: 'circle', label: 'Defined in', sep: '›', note: 'circle' },
      { key: 'when', label: 'Arrives', sep: '·', note: 'arrives' },
      { key: 'reach', label: 'Reaches', sep: '·' },
      { key: 'discretion', label: 'Initiated', sep: '·', note: 'discretion' },
      { key: 'read', label: 'Readable', sep: '·' },
      { key: 'change', label: 'Changed by', sep: '·' },
      { key: 'evidence', label: 'Evidence', sep: '·', note: 'evidence' },
    ];
    const CTX_ROLE_ICONS = { content: 'ph-article', automation: 'ph-gear-six', configuration: 'ph-sliders-horizontal' };
    // Timing labels shared by the source table and inspector.
    const CTX_MOMENTS = [
      { key: 'build', label: 'Environment build' },
      { key: 'start', label: 'Session start' },
      { key: 'invoke', label: 'When invoked' },
      { key: 'turn', label: 'Every turn' },
      { key: 'event', label: 'On an event' },
    ];
    // A source's square, toned by its role: in the opening diagram and before
    // its name in the table.
    const CTX_TONE = { content: 'bg-primary/20 border-primary/40', automation: 'bg-accent/25 border-accent/60', configuration: 'bg-base-200 border-base-content/30' };
    const CTX_TONE_NONE = 'bg-base-100 border-dashed border-base-content/35';
    // The order the opening diagram draws them in: the three that follow one
    // another, then the two that can come at any time.
    const CTX_ORDER = ['build', 'start', 'turn', 'event', 'invoke'];
    const CTX_VERDICTS = {
      conflicting: { tone: 'badge-error', order: 0, gloss: 'two sources disagree, and either may win' },
      transitional: { tone: 'badge-warning', order: 1, gloss: 'an old and a new source both run until a replacement lands' },
      redundant: { tone: 'badge-warning', order: 2, gloss: 'the same thing is stated in more than one place' },
      layered: { tone: 'badge-info', order: 3, gloss: 'several sources on purpose, each a backstop for another' },
    };

    // A source's panel-tip (kits/panel-tip.js owns the way out): hovering a
    // source opens it, a click pins it. It replaces an expander row, so the
    // table keeps its height and a reader can run down the sources one
    // hover at a time. The profile is the panel's body: every classified
    // property as its whole scale (CTX_SCALES), the same rows at the same
    // spot for every source, so two sources compare by eye.
    const ctxTrigger = id => `data-context-tip-trigger ${tipOn('ctxTip', '{ id: ' + id + ' }')} aria-controls="map-ctx-tip" :aria-expanded="ctxTip?.id === ${id}"`;
    const ctxInspector = `<div id="map-ctx-tip" ${tipPanel('ctxTip', 'ctxTipPanel')} data-context-tip-panel :aria-label="ctxTipRow ? ctxTipRow.title : 'Context source'"
                 class="fixed z-[100] rounded-xl border border-base-300 bg-base-100 shadow-lg p-4 overflow-y-auto overscroll-contain">
              <template x-if="ctxTipRow">
                <div class="flex flex-col gap-4 min-w-0" data-context-inspector>
                  <div class="flex flex-col gap-1 min-w-0">
                    <div class="flex items-center gap-2 min-w-0">
                      <i class="ph text-xl shrink-0 text-base-content/60" :class="ctxRoleIcon(ctxTipRow.source.role)" aria-hidden="true"></i>
                      <h3 class="text-lg font-semibold break-words min-w-0" tabindex="-1" data-context-source-heading x-text="ctxTipRow.title"></h3>
                      <span x-show="ctxTipRow.source.status !== 'current'" class="badge badge-sm badge-warning shrink-0" x-text="ctxTipRow.source.status"></span>
                    </div>
                    <div class="flex flex-wrap gap-x-2 text-xs text-base-content/60 min-w-0">
                      <span x-text="ctxRoleLabel(ctxTipRow.source.role)"></span>
                      <span x-show="ctxTipRow.source.repo || ctxTipRow.file" class="font-mono break-all" x-text="[ctxTipRow.source.repo, ctxTipRow.file].filter(Boolean).join(' · ')"></span>
                    </div>
                  </div>
                  <p class="text-base" x-text="ctxTipRow.gloss"></p>
                  <div class="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 sm:gap-y-3 items-baseline border-t border-base-300 pt-3" data-context-profile>
                    <template x-for="s in ctxProfile(ctxTipRow.source)" :key="s.key">
                      <div class="contents" :data-context-scale="s.key">
                        <span class="text-xs text-base-content/60 whitespace-nowrap max-sm:mt-2" x-text="s.label"></span>
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-baseline gap-x-1 gap-y-1 text-sm">
                            <template x-for="(v, i) in s.values" :key="v.value">
                              <span class="inline-flex items-baseline gap-1">
                                <span class="rounded px-1.5 py-px" :class="v.on ? 'bg-primary text-primary-content font-medium' : 'text-base-content/45'"
                                      :aria-current="v.on ? 'true' : null" x-text="v.label"></span>
                                <span x-show="i < s.values.length - 1" class="text-base-content/30" aria-hidden="true" x-text="s.sep"></span>
                              </span>
                            </template>
                          </div>
                          <p x-show="s.note" class="text-sm text-base-content/70 mt-1" x-text="s.note"></p>
                        </div>
                      </div>
                    </template>
                    <template x-if="ctxTipRow.source.tally">
                      <div class="contents" data-context-scale="sessions">
                        <span class="text-xs text-base-content/60 whitespace-nowrap max-sm:mt-2">Sessions</span>
                        <div class="min-w-0 text-sm">
                          <template x-if="ctxTipRow.usage.sessions !== null && docReadsSessions">
                            <div class="flex items-center gap-3 min-w-0">
                              <span class="h-1.5 grow max-w-56 rounded-full bg-base-200 overflow-hidden" aria-hidden="true">
                                <span class="block h-full bg-primary" :style="'width:' + Math.min(100, 100 * ctxTipRow.usage.sessions / docReadsSessions) + '%'"></span>
                              </span>
                              <span class="tabular-nums whitespace-nowrap" x-text="ctxTipRow.usage.sessions + ' of ' + docReadsSessions + ' recorded'"></span>
                            </div>
                          </template>
                          <span x-show="ctxTipRow.usage.sessions === null || !docReadsSessions" class="text-base-content/60" x-text="ctxMeasurement(ctxTipRow.source)"></span>
                        </div>
                      </div>
                    </template>
                  </div>
                  <p x-show="ctxConnectionsErr" class="text-sm text-base-content/60" x-text="ctxConnectionsErr"></p>
                  <div x-show="ctxTipConnections.length" class="flex flex-col gap-2 border-t border-base-300 pt-3" data-context-connections>
                    <template x-for="edge in ctxTipConnections" :key="edge.key">
                      <div class="flex items-center gap-2 flex-wrap text-sm" :data-context-connection="edge.key">
                        <button type="button" @click="showCtxTip(edge.from.id, tipAnchor('ctxTip'))" :aria-pressed="ctxTipRow.id === edge.from.id" class="text-left hover:underline" :class="ctxTipRow.id === edge.from.id ? 'font-semibold' : 'text-primary'" x-text="edge.from.item"></button>
                        <span class="text-xs text-base-content/60" :data-title-tip="edge.gloss"><span x-text="edge.kind"></span> →</span>
                        <button type="button" @click="showCtxTip(edge.to.id, tipAnchor('ctxTip'))" :aria-pressed="ctxTipRow.id === edge.to.id" class="text-left hover:underline" :class="ctxTipRow.id === edge.to.id ? 'font-semibold' : 'text-primary'" x-text="edge.to.item"></button>
                        <button type="button" @click="openCtxConnectionBasis(edge)" class="text-xs text-base-content/60 hover:text-primary hover:underline" :aria-label="'Read basis: ' + edge.from.item + ' ' + edge.kind + ' ' + edge.to.item">basis ↗</button>
                      </div>
                    </template>
                  </div>
                  <div class="flex items-center gap-x-4 gap-y-2 flex-wrap border-t border-base-300 pt-3 text-sm">
                    <template x-for="t in ctxTipRow.topics" :key="t">
                      <button type="button" @click="closeCtxTip(); openCtxDeliveryTopic(t, true); jumpCtx('question')" class="text-left text-primary hover:underline" :aria-pressed="ctxTopic === t" x-text="ctxTopicLabel(t)"></button>
                    </template>
                    <span class="grow"></span>
                    <button type="button" x-show="ctxFile(ctxTipRow.source)" @click="openCtxDeck(ctxTipRow.source)" class="text-primary hover:underline">Read source</button>
                    <a x-show="ctxTipRow.source.link" :href="ctxTipRow.source.link" target="_blank" rel="noopener" class="text-primary hover:underline">Settings ↗</a>
                  </div>
                </div>
              </template>
            </div>`;

    return {
      init() { this.$watch('ctxTopic', () => this.syncCtxAddress()); },
      // A Context link, or Back and Forward to one.
      addressed({ ctxtopic, ctxsource }) {
        this.ctxSort = ctxSortFromAddress();
        this.ctxTopic = ctxtopic || '';
        // The selection first, so that closing the open panel leaves the
        // address the browser is restoring as it is.
        this.ctxSpectraSelected = '';
        this.closeCtxTip();
        this.ctxSpectraSelected = ctxsource || '';
        this.ctxSpectraEnv = 'all';
        this.openCtxTipFromAddress();
      },
      destroy() {
        this.closeCtxTip();
      },
      tabLeft() { this.closeCtxTip(); },

      tabReads() { return this.loadContextReg(); },

      tabSources({ add, sessions }) {
        add(CTX_MANIFEST); add(CTX_TOPICS, 'Questions'); add('docs/context-links.csv', 'Connections'); add('skills/hooks/hooks.json', 'Hook registrations');
        add(CTX_PRIVATE, 'Private sources', 'Requires a token', this.registry(), ctxPrivRef()); sessions();
      },

      template: `
          <!-- Context: one source inventory, filtered by a question when one
               is picked. Declared paths and authored relationships belong to
               the question; usage is a property of a source, never a sum
               across a question. A source's details open in its panel-tip. -->
          <section x-show="mapTab==='context'">
            <div x-show="ctxSpectraEnvironments.length > 1 || !hasToken()">${mapToolbar(`<div x-show="ctxSpectraEnvironments.length > 1" class="${mapPillStrip} items-center gap-1">
                    <button type="button" @click="setCtxAssistant('all')" class="badge badge-sm cursor-pointer" :class="ctxSpectraEnv === 'all' ? 'badge-primary' : 'badge-ghost'">All assistants</button>
                    <template x-for="env in ctxSpectraEnvironments" :key="env">
                      <button type="button" @click="setCtxAssistant(env)" class="badge badge-sm cursor-pointer" :class="ctxSpectraEnv === env ? 'badge-primary' : 'badge-ghost'" x-text="ctxSpectraAssistantLabel(env)"></button>
                    </template>
                  </div>
                  <span x-show="!hasToken()">Public sources · private sources need a token</span>`)}</div>
            <div data-at="diagram-map-context-moments">${treeOpener('map-context-moments', 'ctxMomentsHtml', 'ctxMomentsTap')}</div>
            <div x-show="ctxLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="ctxErr" class="text-base text-error font-mono" x-text="ctxErr"></div>
            <p x-show="ctxPrivateErr" class="text-sm text-error/80 border border-dashed border-base-300 rounded-lg p-3 mb-4" x-text="ctxPrivateErr"></p>

            <template x-if="ctxReg">
              <div class="flex flex-col gap-3 min-w-0" data-shown="content" data-context-workspace>

                <p x-show="!ctxSpectraVisible.length" class="text-base text-base-content/60">No sources for this assistant.</p>

                <div class="flex flex-col gap-6 min-w-0" data-context-questions>
                    <div class="min-w-0 scroll-mt-4" tabindex="-1" data-context-question-index aria-label="Context questions">
                      <div class="flex flex-col gap-4">
                      <template x-for="g in ctxVerdictGroups" :key="g.verdict"><div class="min-w-0" data-part="group">
                      <h3 class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-1.5 text-sm"><span class="badge badge-sm" :class="ctxVerdict(g.verdict).tone" x-text="g.verdict"></span><span class="text-base-content/70" x-text="ctxVerdict(g.verdict).gloss"></span></h3>
                      <div class="${mapQuestionGrid}">
                        <template x-for="q in g.questions" :key="q.topic">
                          <button type="button" @click="openCtxDeliveryTopic(q.topic); ctxTopic && jumpCtx('question')" :data-context-question="q.topic" :aria-pressed="ctxQuestion?.topic === q.topic"
                                  class="${mapQuestionRow} cursor-pointer flex items-baseline gap-2"
                                  :class="ctxQuestion?.topic === q.topic ? '${mapQuestionOn}' : '${mapQuestionOff}'"><span class="grow min-w-0" x-text="q.label"></span></button>
                        </template>
                      </div>
                      </div></template>
                      </div>
                    </div>
                    <template x-if="ctxQuestion">
                    <div class="flex flex-col gap-4 min-w-0 scroll-mt-4" data-context-question-detail>
                      <div>
                        <div class="flex items-baseline gap-3 flex-wrap">
                          <h3 class="text-lg font-semibold scroll-mt-4" tabindex="-1" data-context-question-heading x-text="ctxQuestion.label"></h3>
                          <button type="button" @click="jumpCtx('questions')" class="ml-auto text-sm text-primary hover:underline">All questions ↑</button>
                        </div>
                        <div class="flex items-center gap-2 text-sm mt-2">
                          <span class="badge badge-sm" :class="ctxVerdict(ctxQuestion.verdict).tone" :data-title-tip="ctxVerdict(ctxQuestion.verdict).gloss" x-text="ctxQuestion.verdict"></span>
                        </div>
                        <div x-show="ctxQuestion.sides.length" class="grid grid-cols-1 sm:grid-flow-col sm:auto-cols-fr gap-2 mt-3" data-context-sides>
                          <template x-for="(x, i) in ctxQuestion.sides" :key="x.row.id">
                            <div class="flex max-sm:flex-col items-stretch gap-2 min-w-0">
                              <span x-show="i" class="self-center shrink-0 text-error" aria-label="disagrees with"><i class="ph ph-arrows-left-right text-lg" aria-hidden="true"></i></span>
                              <button type="button" ${ctxTrigger('x.row.id')} class="flex-1 min-w-0 flex flex-col items-start text-left rounded-md border border-error/40 px-3 py-2 cursor-pointer hover:border-error">
                                <span class="font-semibold" x-text="x.row.item"></span><span class="text-base" x-text="x.says"></span></button>
                            </div>
                          </template>
                        </div>
                        <p class="text-base text-base-content/70 mt-2" x-text="ctxQuestion.gloss"></p>
                      </div>
                      <p x-show="ctxConnectionsErr" class="text-sm text-base-content/60" x-text="ctxConnectionsErr"></p>
                        <div x-show="ctxQuestionPaths.length" class="flex flex-col gap-5" data-context-paths data-pattern="figure" data-diagram="map-context-paths">
                          <div class="text-xs text-base-content/60">Declared paths</div>
                          <template x-for="p in ctxQuestionPaths" :key="p.key">
                            <div class="min-w-0" :data-context-path="p.key">
                              <div class="flex flex-col sm:flex-row sm:items-stretch gap-2 min-w-0">
                                <template x-if="p.triggers.length">
                                  <div class="flex flex-col sm:flex-row gap-2 sm:w-52 sm:shrink-0 min-w-0">
                                    <button type="button" @click="openCtxConnectionBasis(p.triggers[0])" class="flex-1 min-w-0 rounded-md bg-base-200/50 px-3 py-2 text-left hover:bg-base-200" aria-label="Read the hook registration">
                                      <span class="block text-xs text-base-content/60 mb-1">Trigger</span>
                                      <template x-for="t in p.triggers" :key="t.event + ':' + t.matcher">
                                        <span class="block"><span class="text-sm" x-text="ctxEventLabel(t.event)"></span><span class="block text-xs text-base-content/60 break-words" x-text="t.matcher.replaceAll('|', ' · ')"></span></span>
                                      </template>
                                    </button>
                                    <span class="self-center text-base-content/50" aria-hidden="true"><span class="sm:hidden">↓</span><span class="hidden sm:inline">→</span></span>
                                  </div>
                                </template>
                                <button type="button" :data-context-path-source="p.from.id"
                                        ${ctxTrigger('p.from.id')}
                                        class="flex-1 min-w-0 flex flex-col items-start text-left rounded-md border px-3 py-2" :class="ctxTip?.id === p.from.id ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-200/30 hover:border-primary/50'">
                                  <span class="block text-xs text-base-content/60 mb-1" x-text="ctxRoleLabel(p.from.role)"></span>
                                  <span class="text-base break-words" x-text="p.from.item"></span>
                                </button>
                                <span class="flex sm:flex-col items-center justify-center gap-1 text-sm text-base-content/60 px-2 sm:w-20 sm:shrink-0"><span x-text="p.kind"></span><span aria-hidden="true" class="sm:hidden">↓</span><span aria-hidden="true" class="hidden sm:inline">→</span></span>
                                <div class="flex-1 min-w-0 flex flex-col gap-2">
                                  <template x-for="r in p.targets" :key="r.id">
                                    <button type="button" :data-context-path-source="r.id"
                                            ${ctxTrigger('r.id')}
                                            class="flex-1 min-w-0 flex flex-col items-start text-left rounded-md border px-3 py-2" :class="ctxTip?.id === r.id ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-200/30 hover:border-primary/50'">
                                      <span class="block text-xs text-base-content/60 mb-1" x-text="ctxRoleLabel(r.role)"></span>
                                      <span class="text-base break-words" x-text="r.item"></span>
                                    </button>
                                  </template>
                                </div>
                              </div>
                              <div class="flex items-baseline flex-wrap gap-x-2 gap-y-1 mt-2 text-sm">
                                <span class="text-base-content/60" x-text="p.gloss"></span>
                                <button type="button" @click="openCtxConnectionBasis(p)" class="text-primary hover:underline">Read basis ↗</button>
                              </div>
                            </div>
                          </template>
                        </div>
                    </div>
                    </template>
                </div>

                <div class="min-w-0" data-context-sources>
                  <div class="flex items-center gap-3 flex-wrap mb-2">
                    <h3 class="font-semibold text-base" x-text="ctxQuestion ? 'Sources for this question' : 'All sources'"></h3>
                    <span class="text-sm text-base-content/60 tabular-nums" x-text="ctxQuestion ? ctxGroupedSources.length + ' of ' + ctxSourceTable.length : ctxGroupedSources.length"></span>
                    <button type="button" x-show="ctxQuestion" @click="openCtxDeliveryTopic('')" class="text-sm text-primary hover:underline" data-context-show-all>Show all</button>
                    <label class="ml-auto inline-flex items-center gap-2 text-sm text-base-content/60"><i class="ph ph-sort-ascending text-lg" aria-hidden="true"></i>
                      <select class="select select-sm text-sm w-auto" aria-label="Sort context sources" :value="ctxSort" @change="setCtxSort($event.target.value)">
                        <option value="when">By when</option>
                        <option value="name">By name</option>
                        <option value="usage">By recorded sessions</option>
                      </select>
                    </label>
                  </div>
                  <table class="w-full table-fixed border-collapse text-base" data-context-table :aria-label="ctxQuestion ? 'Sources for ' + ctxQuestion.label : 'All context sources'">
                    <thead><tr class="text-left text-sm text-base-content/60 border-b border-base-300">
                      <th scope="col" class="font-normal py-2 pr-3 @xl:w-[45%] @3xl:w-[28%]" :aria-sort="ctxSort === 'name' ? 'ascending' : 'none'">Source</th>
                      <th scope="col" class="font-normal py-2 px-3 hidden @3xl:table-cell">Purpose</th>
                      <th scope="col" class="font-normal py-2 px-3 hidden @xl:table-cell @3xl:w-[16%]">Where</th>
                      <th scope="col" class="font-normal py-2 pl-3 hidden @3xl:w-[14%]" :class="ctxSort === 'when' ? '' : '@xl:table-cell'" aria-sort="none">When</th>
                    </tr></thead>
                    <template x-for="m in ctxGroupedSources" :key="m.id">
                      <tbody>
                        <!-- One cell to a column, hidden as the column is: a colspan
                             would hold the hidden columns open. -->
                        <tr x-show="m.head" :data-ctx-moment="m.head ? m.source.when : null" class="border-b border-base-300"><th scope="rowgroup" class="pt-5 pb-1.5 text-left font-semibold whitespace-nowrap"><span x-text="m.head"></span><span class="ml-2 font-normal text-sm tabular-nums text-base-content/60" x-text="m.headN"></span></th><td class="hidden @3xl:table-cell"></td><td class="hidden @xl:table-cell"></td></tr>
                        <tr class="border-b border-base-200 align-top" :data-context-source-row="m.id" :class="ctxTip?.id === m.id ? 'bg-primary/10' : ''">
                          <td class="py-3 pr-3">
                            <div class="flex items-start gap-2">
                              <span role="img" :aria-label="ctxRoleLabel(m.source.role)" class="mt-0.5 size-[22px] shrink-0 inline-flex items-center justify-center rounded border text-sm" :class="ctxRoleTone(m.source.role)"><i class="ph" :class="ctxRoleIcon(m.source.role)" aria-hidden="true"></i></span>
                              <button type="button" data-context-tip-trigger :data-context-source="m.id"
                                    ${ctxTrigger('m.id')}
                                    class="text-left text-primary hover:underline break-words min-w-0" x-text="m.title"></button>
                            </div>
                            <div x-show="m.source.status !== 'current'" class="text-sm mt-1" x-text="m.source.status"></div>
                            <div x-show="m.usage.sessions !== null" class="text-sm text-base-content/70 tabular-nums mt-1" data-part="usage" x-text="ctxUsageLabel(m.usage) + (m.usage.basis ? ', ' + m.usage.basis.toLowerCase() : '')"></div>
                            <div class="@3xl:hidden text-base text-base-content/70 mt-1" x-text="m.gloss"></div>
                            <div class="sm:hidden text-sm text-base-content/60 mt-1" x-text="ctxCircleLabel(m.source.circle) + (ctxSort === 'when' ? '' : ' · ' + ctxWhenLabel(m.source.when))"></div>
                          </td>
                          <td class="py-3 px-3 hidden @3xl:table-cell text-base-content/70"><div class="line-clamp-2" x-text="m.gloss"></div></td>
                          <td class="py-3 px-3 hidden @xl:table-cell" x-text="ctxCircleLabel(m.source.circle)"></td>
                          <td class="py-3 pl-3 hidden" :class="ctxSort === 'when' ? '' : '@xl:table-cell'" x-text="ctxWhenLabel(m.source.when)"></td>
                        </tr>
                      </tbody>
                    </template>
                  </table>
                </div>
                ${ctxInspector}

                <div class="border-t border-base-300 pt-3" data-context-session-records>
                  <h3 class="font-semibold text-base mb-3">Session records<span class="font-normal text-sm text-base-content/60" x-show="docReadsSessions" x-text="' · ' + docReadsSessions + ' sessions'"></span></h3>
                  <template x-if="docStartup || skillUses">
                    <div class="flex flex-col gap-4">
                      <div x-show="ctxMeasuredStartup.length">
                        <div class="flex items-baseline gap-2 flex-wrap mb-2">
                          <span class="text-sm font-semibold uppercase tracking-wide text-base-content/60">Instruction files at session start</span>
                          <span class="text-sm text-base-content/40 grow"
                                x-text="docReadsSessions + ' recorded sessions'"></span>
                        </div>
                        <div class="flex flex-col divide-y divide-[var(--color-base-200)] border border-base-300 rounded-lg bg-base-100">
                          <template x-for="m in ctxMeasuredStartup" :key="m.path">
                            <div class="flex gap-3 px-3 py-2" :class="m.stale ? 'opacity-50' : ''">
                              <span class="font-mono text-sm tabular-nums w-10 text-right shrink-0" x-text="m.sessions"></span>
                              <div class="min-w-0">
                                <div class="flex items-baseline gap-2 flex-wrap">
                                  <span class="font-mono text-sm break-all" x-text="m.path"></span>
                                  <span x-show="!m.row && !m.stale" class="badge badge-sm badge-soft badge-warning"
                                        data-title-tip="No registry row claims this file">not in the registry</span>
                                </div>
                                <div class="text-sm text-base-content/50"
                                     x-text="(m.row ? m.row.item + ' · ' : '') + (m.receipt ? m.receipt + ' receipt · ' : '') + (m.reconstructed ? m.reconstructed + ' reconstructed · ' : '') + (m.stale ? 'not seen since ' : 'last ') + ctxDate(m.last)"></div>
                              </div>
                            </div>
                          </template>
                        </div>
                      </div>
                      <div x-show="ctxMeasuredSkills.length">
                        <div class="text-sm font-semibold text-base-content/60 mb-2">Skills invoked</div>
                        <div class="flex flex-col divide-y divide-[var(--color-base-200)] border border-base-300 rounded-lg bg-base-100">
                          <template x-for="s in ctxMeasuredSkills" :key="s.path">
                            <div class="flex items-baseline flex-wrap gap-3 px-3 py-2">
                              <span class="font-mono text-sm tabular-nums w-10 text-right shrink-0" x-text="s.sessions"></span>
                              <span class="font-mono text-sm break-all min-w-0" x-text="s.path"></span>
                              <span x-show="!s.plugin" class="badge badge-sm badge-ghost" data-title-tip="An account upload, a repo's own skill, or one since retired">not in the plugin</span>
                              <span class="grow"></span>
                              <span class="text-sm text-base-content/50 shrink-0" x-text="ctxDate(s.last)"></span>
                            </div>
                          </template>
                        </div>
                      </div>
                    </div>
                  </template>
                  <p x-show="!docStartup && !skillUses" class="text-sm text-base-content/60" x-text="hasToken() ? 'No session measurements available.' : 'Session measurements need a token.'"></p>
                </div>
              </div>
            </template>
          </section>
      `,

      ctxReg: null,        // { rows, topics } from the public half
      ctxPrivate: null,    // private rows, null until they are read
      ctxPrivateLoading: false,
      ctxPrivateErr: '',
      ctxLoading: false,
      ctxErr: '',
      ctxConnectionsErr: '',
      ctxSort: ctxSortFromAddress(), // when it arrives, as the moments above | source name | recorded sessions, unknowns last
      ctxSpectraEnv: 'all',
      ctxSpectraSelected: new URLSearchParams(location.search).get('ctxsource') || '',
      ctxTopic: new URLSearchParams(location.search).get('ctxtopic') || '',

      // ── Context ──────────────────────────────────────────────────────
      // The public half renders for anyone; the private half and the session
      // tally need a token. Both reads are separate and non-fatal, so a
      // missing private file or cache shows as a line saying so rather than
      // hiding the public circles.
      async loadContextReg(){
        await Promise.all([this.loadContextPrivate(), this.loadDocReads(), this.loadSkillsReg(), this.loadPropsReg(), this.readOnce('ctxReg', 'ctx', 'Context registry', async gh => {
          const text = async p => (await gh.get(p)).text;
          const connections = async () => {
            this.ctxConnectionsErr = '';
            try { return { links: window.Csv.rows(await text(CTX_LINKS)), hooks: JSON.parse(await text(CTX_HOOKS)).hooks || {} }; }
            catch (e) {
              this.ctxConnectionsErr = e?.status === 404 ? 'Connections unavailable for this revision.' : 'Connections unavailable: ' + window.GH.why(e);
              this.noteOf(e, 'The sources\' connections are left out');
              return { links: [], hooks: {} };
            }
          };
          const [src, top, linked] = await Promise.all([text(CTX_MANIFEST), text(CTX_TOPICS), connections()]);
          const rows = window.Csv.rows(src).map(r => this.ctxRow(r));
          if (!rows.length) throw new Error('no context rows');
          window.SourcePeek?.seed(this.peek(CTX_MANIFEST), src);
          return { rows, topics: window.Csv.rows(top), ...linked };
        })]);
        this.openCtxTipFromAddress();
      },
      async loadContextPrivate(){
        if (this.hasToken()) await this.readOnce('ctxPrivate', 'ctxPrivate', 'The private half (' + CTX_PRIVATE + ' in ' + this.registry() + ')', async () =>
          window.Csv.rows((await new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() }).get(CTX_PRIVATE)).text).map(r => this.ctxRow(r)));
      },
      // One shape for both halves, with its topics as a list.
      ctxRow(r){ return { ...r, topicList: window.Csv.list(r.topics) }; },
      // The deck key for the file a row names, or '' for a folder or a source
      // that is no file. A path may carry #section, which the deck lands on.
      ctxFile(r){
        if (!r.repo || !r.path) return '';
        const file = r.path.split('#')[0];
        if (!/\.\w+$/.test(file.split('/').pop())) return '';
        return r.repo === this.hub() ? file : r.repo + '@main:' + file;
      },
      // One deck over every file the registry names, so a reader swipes from
      // one source to the next. A file several rows share (account.md, the
      // setup script) is one slide, titled by its name rather than one row's.
      openCtxDeck(r){
        const files = [], at = new Map();
        for (const x of this.ctxAll) {
          const k = this.ctxFile(x);
          if (!k) continue;
          if (at.has(k)) { at.get(k).shared = true; continue; }
          const f = { path: k, item: x.item, repo: x.repo, file: x.path.split('#')[0], shared: false };
          at.set(k, f); files.push(f);
        }
        return this.openFileDeck(files, files.findIndex(f => f.path === this.ctxFile(r)), {
          icon: 'ph-circles-three', key: 'context', context: 'Context',
          label: f => ({ title: f.shared ? f.file.split('/').pop() : f.item, subtitle: f.repo + ' · ' + f.file }),
          hash: r.path.split('#')[1] || '',
        });
      },
      get ctxAll(){ return [...(this.ctxReg?.rows || []), ...(this.ctxPrivate || [])]; },
      ctxTopicOf(key){ return (this.ctxReg?.topics || []).find(t => t.topic === key) || null; },
      ctxTopicLabel(key){ return this.ctxTopicOf(key)?.label || key; },
      ctxVerdict(v){ return CTX_VERDICTS[v] || { tone: 'badge-ghost', order: 9, gloss: '' }; },
      ctxCircleLabel(key){ return CTX_CIRCLES.find(c => c.key === key)?.label || key; },
      setCtxSort(sort){
        this.ctxSort = ['usage', 'name'].includes(sort) ? sort : 'when';
        this.syncCtxAddress();
      },
      // The source a pinned panel-tip shows. A source outside the question
      // drops the filter rather than switching questions, so the table
      // always holds the row its panel describes.
      selectCtxSource(id){
        this.ctxSpectraSelected = id;
        const row = this.ctxAll.find(r => r.id === id);
        if (this.ctxQuestion && row && !row.topicList.includes(this.ctxQuestion.topic)) this.ctxTopic = '';
        this.syncCtxAddress();
      },
      // The shell owns the address (app/index.html, setMapCtx) and stamps
      // these four only while Context is open, so they never ride onto
      // another tab or view.
      syncCtxAddress(){
        if (this.mapTab !== 'context') return;
        window.__app?.setMapCtx?.({ ctxlens: '',
          ctxsort: this.ctxSort === 'when' ? '' : this.ctxSort, ctxtopic: this.ctxTopic, ctxsource: this.ctxSpectraSelected });
      },
      // A question is a filter on the one table: picking the picked question
      // again, or Show all, clears it. `select` keeps a pick from toggling.
      openCtxDeliveryTopic(key, select = false){
        this.ctxTopic = !select && key === this.ctxTopic ? '' : key;
        this.ctxSpectraEnv = 'all';
        if (this.ctxTopic && !this.ctxSpectraMechanisms.some(m => m.id === this.ctxSpectraSelected && m.topics.includes(this.ctxTopic))) {
          this.ctxSpectraSelected = '';
          this.closeCtxTip();
        }
        this.syncCtxAddress();
      },
      jumpCtx(part){
        const root = this.$root;
        const selector = { questions: '[data-context-question-index]', question: '[data-context-question-heading]' }[part];
        this.$nextTick(() => {
          if (!root?.isConnected || !selector) return;
          const el = root.querySelector(selector);
          const frame = part === 'question' ? el?.closest('[data-context-question-detail]') : el;
          frame?.scrollIntoView?.({ block: part === 'questions' || window.innerWidth < 640 ? 'start' : 'nearest' });
          el?.focus({ preventScroll: true });
        });
      },
      // How many recorded sessions had a row's file at their start, or invoked
      // its skill; null when the row has no tally key or the cache is absent,
      // so "not measured" never reads as zero.
      ctxUsage(r){
        const k = String(r.tally || '');
        const kind = k.startsWith('startup:') ? 'startup' : k.startsWith('skill:') ? 'skill' : '';
        const cache = kind === 'startup' ? this.docStartup : kind === 'skill' ? this.skillUses : null;
        const record = cache?.[k.slice(kind.length + 1)];
        return { kind, sessions: cache ? record?.sessions ?? 0 : null,
          basis: kind === 'startup' ? 'At session start' : kind === 'skill' ? 'Skill invoked' : '' };
      },
      ctxUsageLabel(u){
        return u.sessions === null ? (u.kind ? 'Not loaded' : '')
          : window.plural(u.sessions, 'session');
      },
      // Session records stay available below the shared table, including
      // records with no registered source. A path in the tally that no
      // row claims is the finding: a source nobody has accounted for.
      // A file not seen in the week before the newest record is history, not
      // a gap: the retired injector's documents stay in the tally with their
      // old counts, and flagging them "not in the registry" would read as a
      // current hole. They dim and say when they were last seen instead.
      get ctxMeasuredStartup(){
        const by = this.docStartup || {};
        const claimed = new Map(this.ctxAll.filter(r => r.tally).map(r => [r.tally, r]));
        const newest = Math.max(0, ...Object.values(by).map(a => Date.parse(a.last) || 0));
        return Object.values(by)
          .map(a => ({ ...a, row: claimed.get('startup:' + a.path) || null,
                       stale: newest - (Date.parse(a.last) || 0) > 7 * 864e5 }))
          .sort((x, y) => (x.stale - y.stale) || (y.sessions - x.sessions));
      },
      // Plugin skills are marked against the skills manifest, which lists
      // exactly what the plugin carries; anything else fired from an account
      // upload or a repo's own .claude/skills/.
      get ctxMeasuredSkills(){
        const plugin = new Set((this.skillsReg || []).map(s => s.name));
        return Object.values(this.skillUses || {})
          .map(u => ({ ...u, plugin: plugin.has(u.path) }))
          .sort((x, y) => y.sessions - x.sessions || x.path.localeCompare(y.path));
      },
      ctxDate(iso){ return String(iso || '').slice(0, 10).replace(/-/g, '\u2011'); },

      get ctxSpectraMechanisms(){
        return this.ctxAll.map(r => ({
          id: r.id, source: r, title: r.item, env: r.assistant || 'claude',
          file: r.path || r.defined_in, gloss: r.gloss, topics: r.topicList,
        }));
      },
      get ctxSpectraEnvironments(){ return [...new Set(this.ctxSpectraMechanisms.map(m => m.env))].filter(e => e !== 'all'); },
      get ctxSpectraVisible(){
        return this.ctxSpectraMechanisms.filter(m =>
          this.ctxSpectraEnv === 'all' || m.env === 'all' || m.env === this.ctxSpectraEnv);
      },
      get ctxSpectraActive(){
        // A selection belongs to a visible row: a source outside the
        // question's filter must not look like part of its path.
        const row = this.ctxSpectraVisible.find(m => m.id === this.ctxSpectraSelected);
        return row && (!this.ctxQuestion || row.topics.includes(this.ctxQuestion.topic)) ? row : null;
      },
      setCtxAssistant(value){
        this.ctxSpectraEnv = value;
        this.ctxSpectraSelected = this.ctxSpectraActive?.id || '';
        this.syncCtxAddress();
      },
      // Role and discretion labels are docs/vocabularies.csv's, read through
      // loadPropsReg as the Skills tab's groups are. Older private rows leave
      // both blank, which reads as unclassified rather than a guessed value.
      ctxVocabLabel(property, value, none){
        return value ? this.vocabOf('context-sources', property, value, 'label') : none;
      },
      ctxSpectraAssistantLabel(env){ return { claude: 'Claude Code', gemini: 'Gemini', chatgpt: 'ChatGPT', codex: 'Codex', all: 'All assistants' }[env] || env; },
      ctxMeasurement(r){
        return !r.tally ? 'No joined tally' : this.docReadsErr || 'Measurements not loaded';
      },
      ctxRoleLabel(role){ return this.ctxVocabLabel('role', role, 'Role not classified'); },
      ctxWhenLabel(when){ return CTX_MOMENTS.find(m => m.key === when)?.label || when || 'Not declared'; },
      ctxEventLabel(event){ return { SessionStart: 'Session start', PreToolUse: 'Before a tool call', PostToolUse: 'After a tool call', PostToolUseFailure: 'After a failed tool call', Stop: 'At session stop' }[event] || event; },
      get ctxSourceTable(){
        return this.ctxSpectraVisible.map(m => ({ ...m, usage: this.ctxUsage(m.source) }))
          .sort((a, b) => (this.ctxSort === 'usage' ? (b.usage.sessions ?? -1) - (a.usage.sessions ?? -1)
              : this.ctxSort === 'when' ? CTX_ORDER.indexOf(a.source.when) - CTX_ORDER.indexOf(b.source.when) : 0)
            || a.title.localeCompare(b.title));
      },
      // The tab's opening diagram: a row per moment a source arrives, in the
      // order a session meets them, and a square per source, toned and marked
      // by its role. It draws the assistant's sources the table lists, and a
      // square opens the source's own panel. Phone behaviour: squares wrap.
      get ctxMomentsHtml(){
        if (!this.ctxReg || !this.ctxSpectraVisible.length) return '';
        const TONE = CTX_TONE, other = CTX_TONE_NONE, roles = Object.keys(TONE), seen = this.ctxSpectraVisible.map(m => m.source);
        const at = r => { const i = roles.indexOf(r.role); return i < 0 ? roles.length : i; };
        const q = this.ctxQuestion, inQ = r => !q || r.topicList.includes(q.topic);
        const rows = CTX_ORDER.map(k => ({ go: k, label: this.ctxWhenLabel(k), follows: ['build', 'start', 'turn'].includes(k), tip: this.ctxVocab('when', k)?.gloss || '',
          items: seen.filter(r => r.when === k).sort((a, b) => at(a) - at(b) || a.item.localeCompare(b.item)).map(r => ({
            key: r.id, icon: this.ctxRoleIcon(r.role), tone: (TONE[r.role] || other) + (inQ(r) ? '' : ' opacity-25'), on: !!q && inQ(r),
            aria: r.item + ', ' + this.ctxRoleLabel(r.role), attrs: 'data-title-tip="' + window.esc(r.item) + '" ' + 'data-context-tip-trigger aria-haspopup="dialog" aria-controls="map-ctx-tip"' })) })).filter(r => r.items.length);
        return squareRows({ rows, spine: rows.filter(r => r.follows).length, label: 'Sources by the moment each arrives in a session',
          legend: roles.map(k => { const n = seen.filter(r => r.role === k).length;
            return n ? `<span class="inline-flex items-center gap-1.5"><span class="size-5 inline-flex items-center justify-center rounded border ${TONE[k]}"><i class="ph ${CTX_ROLE_ICONS[k]}" aria-hidden="true"></i></span>${window.esc(this.ctxRoleLabel(k))}<span class="tabular-nums text-base-content/60">${n}</span></span>` : ''; }).join('') });
      },
      // A moment's name goes to its group in the list below, which has groups
      // only in the order By when.
      ctxMomentsTap(e){
        const when = e.target.closest?.('[data-go]')?.getAttribute('data-go');
        if (when) {
          if (this.ctxSort !== 'when') this.setCtxSort('when');
          if (this.ctxQuestion && !this.ctxGroupedSources.some(m => m.source.when === when)) this.openCtxDeliveryTopic('');
          return void this.$nextTick(() => this.openerReveal('[data-ctx-moment="' + CSS.escape(when) + '"]'));
        }
        const el = e.target.closest?.('[data-node]');
        if (!el) return;
        el.closest('[data-diagram]').setAttribute('data-lit-held', '');
        this.tipToggle('ctxTip', { id: el.getAttribute('data-node') }, el);
      },
      get ctxGroupedSources(){
        const q = this.ctxQuestion, rows = q ? this.ctxSourceTable.filter(m => m.topics.includes(q.topic)) : this.ctxSourceTable;
        if (this.ctxSort !== 'when') return rows;
        // Sorted by when, the first row of each moment carries its heading.
        return rows.map((m, i) => rows[i - 1]?.source.when === m.source.when ? m
          : { ...m, head: this.ctxWhenLabel(m.source.when), headN: rows.filter(x => x.source.when === m.source.when).length });
      },
      get ctxQuestions(){
        const rows = this.ctxSpectraVisible.map(m => m.source);
        return (this.ctxReg?.topics || []).map(t => ({ ...t, sides: this.ctxSides(t), rows: rows.filter(r => r.topicList.includes(t.topic)) })).filter(t => t.rows.length)
          .sort((a, b) => this.ctxVerdict(a.verdict).order - this.ctxVerdict(b.verdict).order);
      },
      // The questions under their verdicts, in the verdicts' order.
      get ctxVerdictGroups(){
        const by = new Map();
        for (const q of this.ctxQuestions) by.set(q.verdict, [...(by.get(q.verdict) || []), q]);
        return [...by].map(([verdict, questions]) => ({ verdict, questions }));
      },
      // The sources that disagree on a topic and what each says (its `sides`
      // cell, `id: text` by semicolon); one not on the page is left out.
      ctxSides(t){
        return window.Csv.list(t.sides).map(x => { const at = x.indexOf(': '); return { row: this.ctxAll.find(r => r.id === x.slice(0, at)), says: x.slice(at + 2) }; }).filter(x => x.row);
      },
      get ctxQuestion(){
        return this.ctxTopic ? this.ctxQuestions.find(q => q.topic === this.ctxTopic) || null : null;
      },
      get ctxQuestionPaths(){
        const members = new Set((this.ctxQuestion?.rows || []).map(r => r.id));
        // Topic membership is association. Only declared delivery links draw
        // arrows; plugin registration supplies a trigger, never a fan of spokes.
        const edges = this.ctxConnections.filter(e => e.kind !== 'registers' && members.has(e.from.id) && members.has(e.to.id));
        const groups = new Map();
        for (const edge of edges) {
          const key = edge.from.id + ':' + edge.kind;
          if (!groups.has(key)) groups.set(key, { ...edge, key, targets: [], conditions: new Set(),
            triggers: this.ctxHookRegistrations.filter(t => t.to === edge.from.id) });
          const group = groups.get(key);
          group.targets.push(edge.to); group.conditions.add(edge.gloss);
        }
        const depth = (id, trail = []) => trail.includes(id) ? 0 : Math.max(0,
          ...edges.filter(e => e.to.id === id).map(e => 1 + depth(e.from.id, [...trail, id])));
        return [...groups.values()].map(g => ({ ...g, gloss: [...g.conditions].join(' ') }))
          .sort((a, b) => depth(a.from.id) - depth(b.from.id));
      },
      get ctxHookRegistrations(){
        const byPath = new Map(this.ctxAll.filter(r => r.repo === this.hub()).map(r => [r.path, r.id]));
        const registrations = [];
        for (const [event, entries] of Object.entries(this.ctxReg?.hooks || {})) {
          for (const entry of entries) for (const hook of entry.hooks || []) {
            const match = String(hook.command || '').match(/\/hooks\/([\w.-]+)/);
            const to = match && byPath.get('skills/hooks/' + match[1]);
            if (to) registrations.push({ from: 'plugin-package', to, kind: 'registers', basis: CTX_HOOKS,
              event, matcher: entry.matcher || '', gloss: event + (entry.matcher ? ': ' + entry.matcher : '') });
          }
        }
        return registrations;
      },
      get ctxConnections(){
        const sources = new Map(this.ctxSpectraVisible.map(m => [m.id, m.source]));
        const links = (this.ctxReg?.links || []).map(r => ({ ...r, basis: this.ctxFile(sources.get(r.from) || {}) }));
        // Registration is declared by the plugin itself, not copied into the
        // curated connection table. A registered hook is not a run receipt.
        links.push(...this.ctxHookRegistrations);
        const joined = new Map();
        for (const e of links.filter(e => sources.has(e.from) && sources.has(e.to))) {
          const key = [e.from, e.kind, e.to].join(':');
          if (joined.has(key)) joined.get(key).gloss += '; ' + e.gloss;
          else joined.set(key, { ...e, key, from: sources.get(e.from), to: sources.get(e.to) });
        }
        return [...joined.values()];
      },
      get ctxTipConnections(){
        const id = this.ctxTipRow?.id;
        return id ? this.ctxConnections.filter(e => e.from.id === id || e.to.id === id) : [];
      },
      // ── The source panel-tip ─────────────────────────────────────────────
      // A pinned panel is the source the address names (?ctxsource=).
      get ctxTipRow(){
        const m = this.ctxTip && this.ctxSpectraMechanisms.find(x => x.id === this.ctxTip.id);
        return m ? { ...m, usage: this.ctxUsage(m.source) } : null;
      },
      ctxRoleTone(role){ return CTX_TONE[role] || CTX_TONE_NONE; },
      ctxRoleIcon(role){ return CTX_ROLE_ICONS[role] || 'ph-circle-dashed'; },
      ctxVocab(property, value){
        return this.vocabOf('context-sources', property, value);
      },
      // Each scale in the registry's own order. A value the registry has not
      // declared still shows, lit, after the declared ones; a source with no
      // value for a property draws the scale with nothing lit.
      ctxProfile(r){
        return CTX_SCALES.map(sc => {
          const declared = (this.propsReg?.properties || []).find(p => p.registry === 'context-sources' && p.property === sc.key)?.values || [];
          const own = r[sc.key] || '';
          const keys = [...declared, ...(own && !declared.includes(own) ? [own] : [])];
          const word = (prop, v) => prop === 'circle' ? this.ctxCircleLabel(v) : prop === 'when' ? this.ctxWhenLabel(v)
            : this.ctxVocab(prop, v)?.label || v;
          const noteOf = sc.note && (sc.note === 'arrives'
            ? (r.arrives && this.ctxVocab('arrives', r.arrives) ? 'As ' + this.ctxVocab('arrives', r.arrives).label.toLowerCase() + ': '
              + this.ctxVocab('arrives', r.arrives).gloss.replace(/^./, c => c.toLowerCase()) : '')
            : this.ctxVocab(sc.note, r[sc.note])?.gloss || '');
          return { ...sc, values: keys.map(v => ({ value: v, label: word(sc.key, v), on: v === own })), note: noteOf || '' };
        });
      },
      TIPS: { ctxTip: { ref: 'ctxTipPanel', tabs: ['context'], except: '[data-context-tip-trigger]', label: 'Context source', width: 720,
        cap: vh => Math.min(Math.round(vh * 0.8), 720), same: (a, b) => a.id === b.id,
        opened: (part, tip) => { if (tip.pinned) part.selectCtxSource(tip.id); },
        closed: (part, tip) => {
          const opener = part.$root?.querySelector?.('[data-diagram="map-context-moments"]');
          if (opener) { opener.removeAttribute('data-lit-held'); part.litMark(opener); }
          if (tip.pinned && part.ctxSpectraSelected) { part.ctxSpectraSelected = ''; part.syncCtxAddress(); }
        } } },
      showCtxTip(id, anchor){ return this.tipShow('ctxTip', { id }, anchor); },
      closeCtxTip(){ this.tipClose('ctxTip'); },
      // A ?ctxsource= address opens that source's panel pinned at its row
      // once the table has drawn it.
      openCtxTipFromAddress(){
        const id = this.ctxSpectraSelected;
        if (!id || this.ctxTip) return;
        this.$nextTick(() => {
          const el = this.$root?.querySelector('[data-context-source="' + (window.CSS?.escape ? CSS.escape(id) : id) + '"]');
          if (el) this.showCtxTip(id, el);
        });
      },
      openCtxConnectionBasis(edge){
        if (!edge.basis) return;
        return this.openFileDeck([{ path: edge.basis }], 0, {
          icon: 'ph-git-branch', key: 'context:connection', context: 'Connection basis'
        });
      },
      ctxTip: null, ctxTipPosition: '',
    };
  });
}
if (window.Alpine?.data) registerMapContext();
else document.addEventListener('alpine:init', registerMapContext);
(window.__mapParts = window.__mapParts || {}).context = true;
