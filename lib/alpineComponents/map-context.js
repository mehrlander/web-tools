// map-context.js: the Map's Context tab (map.js, MAP_PARTS), in a file of its own.
// docs/context-sources.csv: every source that shapes a session, the questions
// each bears on, and the paths by which one arrives.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapContext() {
  Alpine.data('mapContext', function () {
    const {
      useRef, CTX_MANIFEST, CTX_TOPICS, mapPillStrip, mapToolbar, ctxPrivRef, CTX_HOOKS, mapQuestionGrid,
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
      { key: 'account', label: 'claude.ai account', priv: true },
      { key: 'environment', label: 'Cloud environment', priv: true },
      { key: 'user', label: 'User scope', priv: true },
      { key: 'plugin', label: 'Portable plugin', priv: false },
      { key: 'repo', label: 'Checked-out repos', priv: false },
      { key: 'session', label: 'The session', priv: false },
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
    const ctxInspector = `<div id="map-ctx-tip" x-ref="ctxTipPanel" x-show="ctxTip" x-cloak data-context-tip-panel
                 role="dialog" :aria-label="ctxTipRow ? ctxTipRow.title : 'Context source'" tabindex="-1"
                 @mouseenter="clearTimeout(_ctxTipTimer)" @mouseleave="leaveCtxTip()"
                 @keydown.escape.stop.prevent="closeCtxTip(true)"
                 class="fixed z-[100] rounded-xl border border-base-300 bg-base-100 shadow-lg p-4 overflow-y-auto overscroll-contain"
                 :style="ctxTipPosition">
              <div x-html="ctxTipClose"></div>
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
                        <button type="button" @click="showCtxTip(edge.from.id, _ctxTipAnchor, true)" :aria-pressed="ctxTipRow.id === edge.from.id" class="text-left hover:underline" :class="ctxTipRow.id === edge.from.id ? 'font-semibold' : 'text-primary'" x-text="edge.from.item"></button>
                        <span class="text-xs text-base-content/60" :data-title-tip="edge.gloss"><span x-text="edge.kind"></span> →</span>
                        <button type="button" @click="showCtxTip(edge.to.id, _ctxTipAnchor, true)" :aria-pressed="ctxTipRow.id === edge.to.id" class="text-left hover:underline" :class="ctxTipRow.id === edge.to.id ? 'font-semibold' : 'text-primary'" x-text="edge.to.item"></button>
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
      init() {
        this.$watch('ctxTopic', () => this.syncCtxAddress());
        this.partOpened('context', this);
      },
      // A Context link, or Back and Forward to one.
      addressed({ ctxtopic, ctxsource }) {
        this.ctxSort = ctxSortFromAddress();
        this.ctxTopic = ctxtopic || '';
        // Drop the open panel without closeCtxTip, which would write the
        // address back while the browser is restoring it.
        clearTimeout(this._ctxTipTimer); this._ctxTipRun++; this.ctxTip = null;
        this.ctxSpectraSelected = ctxsource || '';
        this.ctxSpectraEnv = 'all';
        this.openCtxTipFromAddress();
      },
      destroy() {
        this.closeCtxTip();
        this._ctxTipWire?.detach();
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
            ${mapToolbar(`<span x-show="ctxSpectraEnvironments.length === 1" x-text="'What reaches a ' + ctxSpectraAssistantLabel(ctxSpectraEnvironments[0]) + ' session, by when'"></span>
                  <div x-show="ctxSpectraEnvironments.length > 1" class="${mapPillStrip} items-center gap-1">
                    <button type="button" @click="setCtxAssistant('all')" class="badge badge-sm cursor-pointer" :class="ctxSpectraEnv === 'all' ? 'badge-primary' : 'badge-ghost'">All assistants</button>
                    <template x-for="env in ctxSpectraEnvironments" :key="env">
                      <button type="button" @click="setCtxAssistant(env)" class="badge badge-sm cursor-pointer" :class="ctxSpectraEnv === env ? 'badge-primary' : 'badge-ghost'" x-text="ctxSpectraAssistantLabel(env)"></button>
                    </template>
                  </div>
                  <span x-show="!hasToken()">Public sources · private sources need a token</span>`)}
            <div data-at="diagram-map-context-moments">${treeOpener('map-context-moments', 'ctxMomentsHtml', 'ctxMomentsTap')}</div>
            <div x-show="ctxLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="ctxErr" class="text-base text-error font-mono" x-text="ctxErr"></div>
            <p x-show="ctxPrivateErr" class="text-sm text-error/80 border border-dashed border-base-300 rounded-lg p-3 mb-4" x-text="ctxPrivateErr"></p>

            <template x-if="ctxReg">
              <div class="flex flex-col gap-3 min-w-0" data-context-workspace>

                <p x-show="!ctxSpectraVisible.length" class="text-base text-base-content/60">No sources for this assistant.</p>

                <div class="flex flex-col gap-6 min-w-0" data-context-questions>
                    <div class="min-w-0 scroll-mt-4" tabindex="-1" data-context-question-index aria-label="Context questions">
                      <div class="${mapQuestionGrid}">
                        <template x-for="q in ctxQuestions" :key="q.topic">
                          <button type="button" @click="openCtxDeliveryTopic(q.topic); ctxTopic && jumpCtx('question')" :data-context-question="q.topic" :aria-pressed="ctxQuestion?.topic === q.topic"
                                  class="${mapQuestionRow} cursor-pointer flex items-baseline gap-2"
                                  :class="ctxQuestion?.topic === q.topic ? '${mapQuestionOn}' : '${mapQuestionOff}'"><span class="grow min-w-0" x-text="q.label"></span><span class="badge badge-sm shrink-0" :class="ctxVerdict(q.verdict).tone" :data-title-tip="ctxVerdict(q.verdict).gloss" x-text="q.verdict"></span></button>
                        </template>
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
                                <button type="button" data-context-tip-trigger :data-context-path-source="p.from.id"
                                        @click="toggleCtxTip(p.from.id, $el)" @mouseenter="hoverCtxTip(p.from.id, $el)" @mouseleave="leaveCtxTip()"
                                        @focus="if ($el.matches(':focus-visible')) hoverCtxTip(p.from.id, $el, true)" @blur="leaveCtxTip()"
                                        aria-haspopup="dialog" aria-controls="map-ctx-tip" :aria-expanded="ctxTip?.id === p.from.id"
                                        class="flex-1 min-w-0 flex flex-col items-start text-left rounded-md border px-3 py-2" :class="ctxTip?.id === p.from.id ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-200/30 hover:border-primary/50'">
                                  <span class="block text-xs text-base-content/60 mb-1" x-text="ctxRoleLabel(p.from.role)"></span>
                                  <span class="text-base break-words" x-text="p.from.item"></span>
                                </button>
                                <span class="flex sm:flex-col items-center justify-center gap-1 text-sm text-base-content/60 px-2 sm:w-20 sm:shrink-0"><span x-text="p.kind"></span><span aria-hidden="true" class="sm:hidden">↓</span><span aria-hidden="true" class="hidden sm:inline">→</span></span>
                                <div class="flex-1 min-w-0 flex flex-col gap-2">
                                  <template x-for="r in p.targets" :key="r.id">
                                    <button type="button" data-context-tip-trigger :data-context-path-source="r.id"
                                            @click="toggleCtxTip(r.id, $el)" @mouseenter="hoverCtxTip(r.id, $el)" @mouseleave="leaveCtxTip()"
                                            @focus="if ($el.matches(':focus-visible')) hoverCtxTip(r.id, $el, true)" @blur="leaveCtxTip()"
                                            aria-haspopup="dialog" aria-controls="map-ctx-tip" :aria-expanded="ctxTip?.id === r.id"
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
                    <label class="ml-auto inline-flex items-center gap-2 text-sm text-base-content/60">Sort by
                      <select class="select select-sm text-sm w-auto" aria-label="Sort context sources" :value="ctxSort" @change="setCtxSort($event.target.value)">
                        <option value="when">When</option>
                        <option value="name">Source name</option>
                        <option value="usage">Recorded sessions</option>
                      </select>
                    </label>
                  </div>
                  <table class="w-full table-fixed border-collapse text-base" data-context-table :aria-label="ctxQuestion ? 'Sources for ' + ctxQuestion.label : 'All context sources'">
                    <thead><tr class="text-left text-sm text-base-content/60 border-b border-base-300">
                      <th scope="col" class="font-normal py-2 pr-3 w-[66%] @xl:w-[40%] @3xl:w-[23%]" :aria-sort="ctxSort === 'name' ? 'ascending' : 'none'">Source</th>
                      <th scope="col" class="font-normal py-2 px-3 hidden @3xl:table-cell w-[36%]">Purpose</th>
                      <th scope="col" class="font-normal py-2 px-3 hidden @xl:table-cell @xl:w-[20%] @3xl:w-[14%]">Where</th>
                      <th scope="col" class="font-normal py-2 px-3 hidden @xl:table-cell @xl:w-[20%] @3xl:w-[13%]" :aria-sort="ctxSort === 'when' ? 'ascending' : 'none'">When</th>
                      <th scope="col" class="font-normal py-2 pl-3 w-[34%] @xl:w-[20%] @3xl:w-[14%]" :aria-sort="ctxSort === 'usage' ? 'descending' : 'none'">Recorded sessions</th>
                    </tr></thead>
                    <template x-for="m in ctxGroupedSources" :key="m.id">
                      <tbody>
                        <tr class="border-b border-base-200 align-top" :data-context-source-row="m.id" :class="ctxTip?.id === m.id ? 'bg-primary/10' : ''">
                          <td class="py-3 pr-3">
                            <button type="button" data-context-tip-trigger :data-context-source="m.id"
                                    @click="toggleCtxTip(m.id, $el)" @mouseenter="hoverCtxTip(m.id, $el)" @mouseleave="leaveCtxTip()"
                                    @focus="if ($el.matches(':focus-visible')) hoverCtxTip(m.id, $el, true)" @blur="leaveCtxTip()"
                                    aria-haspopup="dialog" aria-controls="map-ctx-tip" :aria-expanded="ctxTip?.id === m.id"
                                    class="text-left text-primary hover:underline break-words" x-text="m.title"></button>
                            <div class="text-xs text-base-content/60 mt-1" x-text="ctxRoleLabel(m.source.role) + (m.source.status === 'current' ? '' : ' · ' + m.source.status)"></div>
                            <div class="@3xl:hidden line-clamp-2 text-base text-base-content/70 mt-1" x-text="m.gloss"></div>
                            <div class="sm:hidden text-sm text-base-content/60 mt-1" x-text="ctxCircleLabel(m.source.circle) + ' · ' + ctxWhenLabel(m.source.when)"></div>
                          </td>
                          <td class="py-3 px-3 hidden @3xl:table-cell text-base-content/70"><div class="line-clamp-2" x-text="m.gloss"></div></td>
                          <td class="py-3 px-3 hidden @xl:table-cell" x-text="ctxCircleLabel(m.source.circle)"></td>
                          <td class="py-3 px-3 hidden @xl:table-cell" x-text="ctxWhenLabel(m.source.when)"></td>
                          <td class="py-3 pl-3">
                            <span class="block tabular-nums" :class="m.usage.sessions === null ? 'text-base-content/50' : ''" x-text="ctxUsageLabel(m.usage)"></span>
                            <span class="block text-xs text-base-content/60 mt-1" x-text="m.usage.basis"></span>
                          </td>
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
      ctxPrivate: null,    // private rows, or [] when the token read failed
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
        if (this.ctxReg || this.ctxLoading) return;
        this.ctxLoading = true;
        this.ctxErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [src, top, connections] = await Promise.all([
            gh.get(CTX_MANIFEST), gh.get(CTX_TOPICS),
            Promise.allSettled([gh.get(CTX_LINKS), gh.get(CTX_HOOKS)])
          ]);
          const rows = window.Csv.rows(src.text).map(r => this.ctxRow(r, this.hub()));
          const topics = window.Csv.rows(top.text);
          if (!rows.length) throw new Error('no context rows');
          window.SourcePeek?.seed(this.peek(CTX_MANIFEST), src.text);
          let links = [], hooks = {};
          this.ctxConnectionsErr = '';
          try {
            if (connections.some(r => r.status === 'rejected')) throw new Error('unavailable');
            links = window.Csv.rows(connections[0].value.text);
            hooks = JSON.parse(connections[1].value.text).hooks || {};
          } catch (e) {
            links = []; hooks = {};
            this.ctxConnectionsErr = 'Connections unavailable for this revision.';
          }
          this.ctxReg = { rows, topics, links, hooks };
        } catch (e) {
          this.ctxErr = 'Context registry load failed: ' + (e?.message || e);
        } finally { this.ctxLoading = false; }
        this.loadContextPrivate();
        this.loadDocReads();
        this.loadSkillsReg();
        this.loadPropsReg();
        this.openCtxTipFromAddress();
      },
      async loadContextPrivate(){
        if (this.ctxPrivate || !this.hasToken()) return;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const raw = (await reg.get(CTX_PRIVATE)).text;
          this.ctxPrivate = window.Csv.rows(raw).map(r => this.ctxRow(r, this.registry(), true));
        } catch (e) {
          this.ctxPrivate = [];
          this.ctxPrivateErr = 'The private half did not load (' + CTX_PRIVATE + ' in ' + this.registry() + '): ' + (e?.message || e);
        }
      },
      // One shape for both halves. topics splits once here; the source link
      // resolves against the row's own repo, since a private row can name a
      // file in home or the registry and the peek has to fetch it there.
      ctxRow(r, fromRepo, priv = false){
        return { ...r, priv, topicList: String(r.topics || '').split(';').map(s => s.trim()).filter(Boolean) };
      },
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
      openCtxTopic(key){ this.openCtxDeliveryTopic(key); },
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
      // The tally tail on a row, from the session store: presence for an
      // instruction file, invocations for a skill. Blank when the row has no
      // tally key or the cache is absent, so "not measured" never reads as zero.
      ctxUsage(r){
        const k = String(r.tally || '');
        const kind = k.startsWith('startup:') ? 'startup' : k.startsWith('skill:') ? 'skill' : '';
        const cache = kind === 'startup' ? this.docStartup : kind === 'skill' ? this.skillUses : null;
        const record = cache?.[k.slice(kind.length + 1)];
        return { kind, sessions: cache ? record?.sessions ?? 0 : null,
          basis: kind === 'startup' ? 'At session start' : kind === 'skill' ? 'Skill invoked' : '' };
      },
      ctxTally(r){
        const u = this.ctxUsage(r);
        if (u.sessions === null) return '';
        return u.kind === 'skill' ? (u.sessions ? 'invoked in ' + u.sessions + ' sessions' : 'never invoked')
          : u.sessions ? u.sessions + ' sessions' : 'in no recorded session';
      },
      ctxUsageLabel(u){
        return u.sessions === null ? (u.kind ? 'Not loaded' : '')
          : u.sessions + (u.sessions === 1 ? ' session' : ' sessions');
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

      // Both groupings project ctxAll.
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
        if (!value) return none;
        return (this.propsReg?.vocab || []).find(x => x.registry === 'context-sources'
          && x.property === property && x.value === value)?.label || value;
      },
      ctxSpectraAssistantLabel(env){ return { claude: 'Claude Code', gemini: 'Gemini', chatgpt: 'ChatGPT', codex: 'Codex', all: 'All assistants' }[env] || env; },
      ctxMeasurement(r){
        return this.ctxTally(r) || (r.tally ? 'Measurements not loaded' : 'No joined tally');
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
        const TONE = { content: 'bg-primary/20 border-primary/40', automation: 'bg-accent/25 border-accent/60', configuration: 'bg-base-200 border-base-content/30' };
        const roles = Object.keys(TONE), seen = this.ctxSpectraVisible.map(m => m.source), other = 'bg-base-100 border-dashed border-base-content/35';
        const at = r => { const i = roles.indexOf(r.role); return i < 0 ? roles.length : i; };
        const inQ = r => !this.ctxQuestion || r.topicList.includes(this.ctxQuestion.topic);
        const rows = CTX_ORDER.map(k => ({ label: this.ctxWhenLabel(k), follows: ['build', 'start', 'turn'].includes(k), tip: this.ctxVocab('when', k)?.gloss || '',
          items: seen.filter(r => r.when === k).sort((a, b) => at(a) - at(b) || a.item.localeCompare(b.item)).map(r => ({
            key: r.id, icon: this.ctxRoleIcon(r.role), tone: (TONE[r.role] || other) + (inQ(r) ? '' : ' opacity-25'), on: !!this.ctxQuestion && inQ(r),
            aria: r.item + ', ' + this.ctxRoleLabel(r.role), attrs: 'data-title-tip="' + window.esc(r.item) + '" ' + 'data-context-tip-trigger aria-haspopup="dialog" aria-controls="map-ctx-tip"' })) })).filter(r => r.items.length);
        return squareRows({ rows, spine: rows.filter(r => r.follows).length, label: 'Sources by the moment each arrives in a session',
          legend: roles.map(k => { const n = seen.filter(r => r.role === k).length;
            return n ? `<span class="inline-flex items-center gap-1.5"><span class="size-5 inline-flex items-center justify-center rounded border ${TONE[k]}"><i class="ph ${CTX_ROLE_ICONS[k]}" aria-hidden="true"></i></span>${window.esc(this.ctxRoleLabel(k))}<span class="tabular-nums text-base-content/60">${n}</span></span>` : ''; }).join('') });
      },
      ctxMomentsTap(e){
        const el = e.target.closest?.('[data-node]');
        if (!el) return;
        el.closest('[data-diagram]').setAttribute('data-lit-held', '');
        this.toggleCtxTip(el.getAttribute('data-node'), el);
      },
      get ctxGroupedSources(){
        return this.ctxQuestion ? this.ctxSourceTable.filter(m => m.topics.includes(this.ctxQuestion.topic))
          : this.ctxSourceTable;
      },
      get ctxQuestions(){
        const rows = this.ctxSpectraVisible.map(m => m.source);
        return (this.ctxReg?.topics || []).map(t => ({ ...t, rows: rows.filter(r => r.topicList.includes(t.topic)) })).filter(t => t.rows.length)
          .sort((a, b) => this.ctxVerdict(a.verdict).order - this.ctxVerdict(b.verdict).order);
      },
      get ctxQuestion(){
        const questions = this.ctxQuestions;
        return this.ctxTopic ? questions.find(q => q.topic === this.ctxTopic) || null : null;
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
      // The Tests tab's contract (showTestTip): hover opens after 140 ms on a
      // fine pointer, a click or a tap pins, kits/panel-tip.js closes it. A
      // pinned panel is the source the address names (?ctxsource=).
      get ctxTipRow(){
        const m = this.ctxTip && this.ctxSpectraMechanisms.find(x => x.id === this.ctxTip.id);
        return m ? { ...m, usage: this.ctxUsage(m.source) } : null;
      },
      ctxRoleIcon(role){ return CTX_ROLE_ICONS[role] || 'ph-circle-dashed'; },
      ctxVocab(property, value){
        return (this.propsReg?.vocab || []).find(x => x.registry === 'context-sources'
          && x.property === property && x.value === value) || null;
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
      async showCtxTip(id, anchor, pinned){
        const run = ++this._ctxTipRun;
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (run !== this._ctxTipRun || !anchor?.isConnected || this.mapTab !== 'context') return;
        const panel = this.$refs.ctxTipPanel;
        if (!panel) return;
        if (!this._ctxTipWire && window.PanelTip) this._ctxTipWire = window.PanelTip.wire(panel, {
          onClose: () => this.closeCtxTip(), except: ['[data-context-tip-trigger]'], label: 'Context source'
        });
        this._ctxTipAnchor = anchor;
        // Placed by the kit against the anchor: under it where it fits, else on
        // the roomier side, capped to that room (PanelTip.place).
        const vh = document.documentElement.clientHeight;
        const place = (t) => window.PanelTip ? window.PanelTip.place(anchor, t, { width: 720, maxHeight: Math.min(vh - 24, Math.round(vh * 0.8), 720), gutter: 12, edge: 12, gap: 6 }).style : '';
        this.ctxTipPosition = place(null);
        this.ctxTipClose = window.PanelTip?.closeHTML(pinned) || '';
        this.ctxTip = { id, pinned };
        if (pinned) { this.selectCtxSource(id); }
        this.$nextTick(() => {
          if (run !== this._ctxTipRun || !this.ctxTip) return;
          panel.scrollTop = 0;
          this.ctxTipPosition = place(panel);
          if (pinned) panel.focus({ preventScroll: true });
        });
      },
      toggleCtxTip(id, anchor){
        clearTimeout(this._ctxTipTimer);
        if (this.ctxTip?.id === id && this.ctxTip.pinned) return this.closeCtxTip(true);
        return this.showCtxTip(id, anchor, true);
      },
      hoverCtxTip(id, anchor, focus = false){
        if (this._ctxTipReturning || this.ctxTip?.pinned) return;
        if (!focus && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        clearTimeout(this._ctxTipTimer);
        this._ctxTipTimer = setTimeout(() => this.showCtxTip(id, anchor, false), 140);
      },
      leaveCtxTip(){
        clearTimeout(this._ctxTipTimer);
        if (!this.ctxTip) { this._ctxTipRun++; return; }
        if (!this.ctxTip.pinned) this._ctxTipTimer = setTimeout(() => this.closeCtxTip(), 220);
      },
      closeCtxTip(focus = false){
        const opener = this.$root?.querySelector?.('[data-diagram="map-context-moments"]');
        if (opener) { opener.removeAttribute('data-lit-held'); this.litMark(opener); }
        clearTimeout(this._ctxTipTimer);
        this._ctxTipRun++;
        if (!this.ctxTip) return;
        const pinned = this.ctxTip.pinned;
        this.ctxTip = null;
        if (pinned && this.ctxSpectraSelected) { this.ctxSpectraSelected = ''; this.syncCtxAddress(); }
        if (focus && this._ctxTipAnchor?.isConnected) {
          this._ctxTipReturning = true;
          this._ctxTipAnchor.focus({ preventScroll: true });
          this._ctxTipReturning = false;
        }
      },
      // A ?ctxsource= address opens that source's panel pinned at its row
      // once the table has drawn it.
      openCtxTipFromAddress(){
        const id = this.ctxSpectraSelected;
        if (!id || this.ctxTip) return;
        this.$nextTick(() => {
          const el = this.$root?.querySelector('[data-context-source="' + (window.CSS?.escape ? CSS.escape(id) : id) + '"]');
          if (el) this.showCtxTip(id, el, true);
        });
      },
      openCtxConnectionBasis(edge){
        if (!edge.basis) return;
        return this.openFileDeck([{ path: edge.basis }], 0, {
          icon: 'ph-git-branch', key: 'context:connection', context: 'Connection basis'
        });
      },
      ctxTip: null, ctxTipClose: '', ctxTipPosition: '',
      _ctxTipTimer: null, _ctxTipRun: 0, _ctxTipWire: null,
      _ctxTipAnchor: null, _ctxTipReturning: false,
    };
  });
}
if (window.Alpine?.data) registerMapContext();
else document.addEventListener('alpine:init', registerMapContext);
(window.__mapParts = window.__mapParts || {}).context = true;
