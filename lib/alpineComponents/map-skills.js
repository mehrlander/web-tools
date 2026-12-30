// map-skills.js: the Map's Skills and Agents tabs (map.js, MAP_PARTS), in a file of their own.
// The skills and agents a session can use, in sets by where each comes from, with
// a card for the one picked. They share the strip, its cards and the usage counts.
//
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapSkills() {
  Alpine.data('mapSkills', function () {
    const {
      useRef, SET_MANIFEST, AGENTS_MANIFEST, SKILLS_MANIFEST, SKILL_ARCHIVE, esc, renderDoc, tally,
      mapPillStrip, treeOpener, mapToolbar, PAGES_CATALOG, mapChip, mapChipOn, mapChipOff, mapChipNone,
      squareRows, swatch, weekOf, weekRange, weekParts, weekLabel, memo,
    } = window.MapUi;
    const rowsOf = memo(), itemsOf = memo(), windowOf = memo();

    // Skills written elsewhere that the estate follows, the reverse of an
    // outpost (docs/outposts.md). The Outside set renders it, and a copied
    // skill's Plugin or Library row carries its origin by joining `ours`.
    const UPSTREAM_SKILLS = 'docs/upstream-skills.csv';
    // The subject filter's key for a skill with no subject declared (the estate's, today).
    const NO_GROUP = '_none';

    // The Skills and Agents strips' list rows (harnessMount): a group's
    // heading, sticky as the list scrolls, and an item.
    const harnessGroupRow = 'sticky top-0 z-10 flex items-center gap-1.5 bg-base-200 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-base-content/60';
    const harnessItemRow = 'flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-2 hover:bg-base-200 aria-selected:bg-primary/10';
    // A daisyUI join filled by x-for: the first button takes the group's
    // left corners (daisyUI's --radius-field, as the last one has), which
    // :first-child misses behind the <template>. The `!` is needed: daisyUI's
    // sheet is unlayered, so it beats any utility without one (snag
    // an-unlayered-rule-beats-every-layer).
    const mapJoin = '[&>.join-item:first-of-type]:rounded-s-[var(--radius-field)]!';

    // ── Lens switch: the same rows shown another way ──────────────────────
    // A row that regroups what a tab lists rather than narrowing it (Peeves'
    // axes) is a segmented switch at the toolbar's right: "show these as", not
    // "go elsewhere", so it is drawn as neither a tab nor a chip. Every segment
    // keeps its name at every width; showing only the chosen one's below lg
    // read as an accordion. `items` is an expression for [{ k, n, i }]; `at`
    // names it for a look link. The x-for's <template> is the group's first
    // child, so daisyUI's :first-child rounding never reaches the first
    // button; mapJoin gives it the group's corners (owner, 2026-10-24).
    const lensSwitch = (items, current, pick, label, at, slot = 'subtabs') => `
      <div class="join ${mapJoin} shrink-0" role="radiogroup" aria-label="${label}" data-at="${at}" data-slot="frame:${slot}">
        <template x-for="l in ${items}" :key="l.k">
          <button type="button" role="radio" :aria-checked="String((${current}) === l.k)" @click="${pick}"
                  class="join-item btn btn-sm max-sm:h-11 gap-1.5 px-2.5 border-base-300 text-sm font-normal shadow-none"
                  :class="(${current}) === l.k ? 'bg-primary/10 text-primary' : 'bg-base-100 text-base-content/60 hover:text-base-content'">
            <i class="ph text-lg" :class="l.i" aria-hidden="true"></i><span x-text="l.n"></span></button>
        </template>
      </div>`;
    // Each skill's folder listing, by address, and its output bundles, by name.
    const HARNESS_FILES = new Map(), SKILL_OUTPUTS = new Map();
    // A skill's process as a flow/1 file (data/skill-flows/, written from the
    // skills' Process sections by node/build/skill-flows.mjs): the index of
    // the skills drawn, and each flow read, kept per address.
    const SKILL_FLOWS = 'data/skill-flows/index.json', SKILL_FLOW = new Map();
    // A flow artifact's kind as its glyph, the kinds pages/flow.html names.
    const FLOW_KIND = { script: 'ph-code', skill: 'ph-book-open-text', agent: 'ph-robot', data: 'ph-table', doc: 'ph-file-text', record: 'ph-archive', page: 'ph-browser' };

    // The weeks drawn, kept while the cache's rows they came from are.
    let weeks = null, weeksOf = null;

    return {
      weekLabel,
      // The page's own listeners (harnessClicks), ended with the part.
      _harnessEnd: null, _harnessFrames: 0, _itemShown: '',
      destroy() { this._harnessEnd?.abort(); clearTimeout(this._harnessFrames); },
      // The declarations changed: the estate's skills and agents are asked for
      // again, now where one of the two tabs is open.
      declarationsChanged() {
        this.readAgain('estateSkills', 'estateSkills'); this.readAgain('estateAgents', 'estateAgents');
        if (this.mapTab === 'skills') return this.loadEstateSkills();
        if (this.mapTab === 'agents') return this.loadEstateAgents();
      },
      tabAbout() {
        return this.mapTab === 'skills' ? { notes: [this.skillSetGloss(this.skillSet)] } : null;
      },

      tabReads(tab) {
        return Promise.all(tab === 'agents' ? [this.loadAgentsReg(), this.loadEstateAgents(), this.loadWorkDeclarations()]
          : [this.loadSkillsReg(), this.loadAgentsReg(), this.loadEstateSkills(), this.loadUpstreams(), this.loadSkillExtras(), this.loadManifest(), this.loadDocReads()]);
      },

      tabSources({ add, config, rows }) {
        switch (this.mapTab) {
          case 'skills':
            if (this.showSkillSet('yours')) {
              add(SKILLS_MANIFEST, 'Skill roster'); add(SET_MANIFEST, 'Plugin roster');
              add(SKILL_ARCHIVE, 'Retired skills'); add(PAGES_CATALOG, 'Skill pages', 'Its skill-demos rows'); add(AGENTS_MANIFEST, 'Agents', 'The skills each preloads');
            }
            if (this.showSkillSet('outside')) add(UPSTREAM_SKILLS, 'Outside skills');
            if (this.showSkillSet('estate')) config(false);
            break;
          case 'agents':
            if (this.agentSet === 'estate') config(false);
            else { add(AGENTS_MANIFEST); if (this.agentSet === 'panel') add('skills/review-panel/SKILL.md', 'Reference'); }
            break;
        }
      },

      template: `
          <!-- ── Skills: every set a skill can reach a session from ──────────
               Three sources over one list: the hub's own, which the portable
               plugin installs; what another repository commits under its
               .claude/skills/; and skills written elsewhere. The search matches
               the name and the trigger text, inside the source picked. -->
          <section x-show="mapTab==='skills'" x-effect="skillPickKey; revealMapItem('skills')">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Skills by name or trigger text"
                           data-find-input x-model="skillQ" data-find-noun="skill" :data-find-count="skillTally.shown">
                  </label>
                  ${tally('skill', 'skillTally.shown', 'skillTally.total')}`, '',
              lensSwitch("[{ k: 'cards', n: 'Cards', i: 'ph-cards' }, { k: 'weeks', n: 'By week', i: 'ph-grid-four' }]", 'skillLens', 'setSkillLens(l.k)', 'Show skills as', 'skill-lens'))}
            <div data-at="diagram-map-skills-use">${treeOpener('map-skills-use', 'skillsUseHtml', 'skillsUseTap')}</div>

            <div x-show="skillsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="skillsErr" class="text-base text-error font-mono" x-text="skillsErr"></div>

            <template x-if="skillsReg">
              <!-- Declared a Card grid with named parts (data/ui-units/codebook.md,
                   "Declaring a pattern in markup"); nothing at runtime reads the
                   attributes. One card shape for every skill, whatever set it
                   comes from; the set and the subject are two filters over the
                   same rows, and the search, tally and both strips at its head
                   are the frame's, so the declaration starts below them. -->
              <div class="">

                <div>
                <!-- The set control: where a skill comes from, which decides
                     how it reaches a session. The subjects are the strip's row
                     labels above. Each button's title is its set's rule. -->
                <div class="${mapPillStrip} items-center gap-1.5 mb-2" role="group" aria-label="Source" data-at="skill-source" data-slot="frame:count-chips">
                  <template x-for="c in skillSetCounts" :key="c.key">
                    <button @click="skillSet = c.key"
                            class="${mapChip}"
                            :class="skillSet === c.key ? '${mapChipOn}' : (c.n ? '${mapChipOff}' : '${mapChipNone}')"
                            :data-title-tip="c.gloss">
                      <span x-text="c.label"></span>
                      <span class="opacity-60 tabular-nums" x-text="c.n"></span></button>
                  </template>
                </div>

                </div>
                <p x-show="skillsLeft" class="text-sm text-error mb-3" x-text="skillsLeft" data-skills-left></p>

                <!-- The estate is two different absences, and saying nothing
                     says neither: no token, or no repo declaring skills yet. -->
                <p x-show="showSkillSet('estate') && !hasToken()" class="text-sm text-base-content/40 mb-3">
                  Sign in to include the estate: the skills other repos commit, read from the private
                  registry's crawl.</p>
                <p x-show="skillSet === 'estate' && hasToken() && estateSkills && !estateSkills.length"
                   class="text-sm text-base-content/40 mb-3">
                  No repo declares a <code>skills</code> key in its .web-tools.json yet, so the crawl
                  has nothing to collect.</p>

                <!-- One empty state, over whatever the two filters leave. -->
                <div x-show="skillLens === 'cards' && !skillTally.shown && !retiredRows.length" class="text-base text-base-content/40 py-6">
                  Nothing matches<span x-show="skillSet !== 'all'" x-text="' in ' + skillSetLabel(skillSet)"></span>.
                </div>

                <!-- By week: one row per skill in view, one column per week,
                     each cell the sessions recorded that week that invoked the
                     skill, shaded by their share of that week's sessions, since
                     a busy week would otherwise read as a popular one. The
                     filters above narrow the rows; retired skills keep their
                     rows, since when one stopped is the point of keeping them. -->
                <div x-show="skillLens === 'weeks'" data-map-skill-weeks>
                  <p x-show="!skillWeekly" class="text-base text-base-content/50 py-4"
                     x-text="docReadsErr || hasToken() && 'Loading the sessions cache…' || 'Sign in to see when each skill was invoked, from the sessions cache in web-tools-private.'"></p>
                  <template x-if="skillWeekly">
                    <div>
                      <div class="${mapPillStrip} items-center gap-1.5 mb-3" role="radiogroup" aria-label="Order">
                        <span class="shrink-0 w-16 text-sm text-base-content/60">Order</span>
                        <template x-for="o in [{ k: 'total', n: 'Most sessions' }, { k: 'first', n: 'First invoked' }, { k: 'last', n: 'Last invoked' }]" :key="o.k">
                          <button type="button" role="radio" :aria-checked="String(skillWeekSort === o.k)" @click="skillWeekSort = o.k"
                                  class="${mapChip}" :class="skillWeekSort === o.k ? '${mapChipOn}' : '${mapChipOff}'" x-text="o.n"></button>
                        </template>
                      </div>
                      <!-- The shade's key: a cell's share of its week's sessions. -->
                      <div class="flex items-center gap-1 mb-3 text-xs text-base-content/50 tabular-nums" aria-hidden="true">
                        <span class="mr-1">share of the week's sessions</span>
                        <template x-for="k in [[0.01, '1%'], [0.06, '6%'], [0.15, '15%'], [0.3, '30%'], [0.6, '60%']]" :key="k[1]">
                          <span class="h-5 w-9 rounded-sm grid place-items-center" :class="skillCellTone(k[0], 1)" x-text="k[1]"></span>
                        </template>
                      </div>
                      <div class="overflow-x-auto pb-1" x-effect="skillLens === 'weeks' && requestAnimationFrame(() => requestAnimationFrame(() => $el.scrollLeft = $el.scrollWidth))">
                        <div class="grid gap-0.5"
                             :style="'grid-template-columns:minmax(9rem,14rem) repeat(' + skillWeekly.weeks.length + ',minmax(1.75rem,1fr)) 2.75rem'">
                          <span class="sticky left-0 z-10 bg-base-100 text-xs text-base-content/40 self-stretch flex items-end leading-4">week</span>
                          <template x-for="w in skillWeekly.weeks" :key="'h' + w.week">
                            <span class="text-xs text-center tabular-nums self-end leading-4" :class="w.partial ? 'text-base-content/30' : 'text-base-content/60'"><span class="block" x-text="w.parts.mon"></span><span class="block" x-text="w.parts.day"></span></span>
                          </template>
                          <span class="text-xs text-right text-base-content/40 self-end">total</span>
                          <span class="sticky left-0 z-10 bg-base-100 text-xs text-base-content/40 pb-1">sessions</span>
                          <template x-for="w in skillWeekly.weeks" :key="'n' + w.week">
                            <span class="text-xs text-center tabular-nums text-base-content/40 pb-1" x-text="w.n"></span>
                          </template>
                          <span class="text-xs text-right tabular-nums text-base-content/40 pb-1" x-text="skillWeekly.sessions"></span>
                          <template x-for="r in skillWeekRows.used" :key="r.name">
                            <div class="contents">
                              <span class="sticky left-0 z-10 bg-base-100 font-mono text-sm min-w-0 pr-2 self-stretch flex items-center"
                                    :class="r.retired ? 'italic text-base-content/50' : ''" :data-title-tip="r.retired ? 'Retired ' + r.retired : null"><span class="truncate" x-text="r.name"></span></span>
                              <template x-for="(x, i) in r.cells" :key="x.week">
                                <span class="h-7 rounded-sm text-xs tabular-nums grid place-items-center"
                                      :class="[skillCellTone(x.c, x.n), skillWeekly.weeks[i].partial ? 'opacity-50' : '']"
                                      :data-title-tip="x.c ? r.name + ': ' + x.c + ' of ' + x.n + ' sessions in the week of ' + weekLabel(x.week) : null"
                                      x-text="x.c || ''"></span>
                              </template>
                              <span class="text-xs tabular-nums text-right self-center" x-text="r.total"></span>
                            </div>
                          </template>
                        </div>
                      </div>
                      <div x-show="skillWeekRows.unused.length" class="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span class="text-sm font-semibold uppercase tracking-wide text-base-content/50"
                              x-text="'Not in the latest ' + docReadsSessions + ' sessions'"></span>
                        <span class="text-sm text-base-content/30" x-text="skillWeekRows.unused.length"></span>
                        <template x-for="r in skillWeekRows.unused" :key="r.name">
                          <span class="font-mono text-sm text-base-content/50" :class="r.retired && 'italic'" x-text="r.name"></span>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>

                <!-- The list and the strip: linkedSwiper (kits/linked-swiper.js)
                     through the harness helper (harnessMount), shared with the
                     Agents tab. The list is the rows the two filters and the
                     search leave, under their subject's heading, Retired last;
                     the card renders the pick's SKILL.md, then its page where
                     one runs (skills/<name>/demo.html), then the files beside
                     it. The head's GitHub icon is the one link out. -->
                <div x-show="skillLens === 'cards' && skillItems.length" data-harness-root="skills" data-pattern="linked-swiper" data-at="skill-strip"
                     x-effect="mapTab === 'skills' && skillLens === 'cards' && [skillItems] && $nextTick(() => harnessMount($el, 'skills'))">
                  <div data-harness-list role="listbox" aria-label="Skills" data-slot="list" data-part="list">
                    <template x-for="it in skillItems" :key="it.id">
                      <div :data-row="it.label ? null : it.id" :data-map-item="it.label ? null : it.id" :data-part="it.label ? 'group' : 'item'"
                           :role="it.label ? null : 'option'" :tabindex="it.label ? null : (it.id === skillSel ? 0 : -1)"
                           :aria-selected="it.label ? null : String(it.id === skillSel)" :data-title-tip="it.label ? it.gloss : null"
                           :class="it.label ? '${harnessGroupRow}' : '${harnessItemRow}'">
                        <span x-show="it.label" class="min-w-0 truncate" x-text="it.label"></span>
                        <span x-show="it.label" class="text-base-content/40 tabular-nums" x-text="it.n"></span>
                        <span x-show="!it.label && it.band" class="size-3.5 flex-none rounded-sm border" :class="it.band?.tone" aria-hidden="true"></span>
                        <div x-show="!it.label" class="min-w-0 flex-1">
                          <div class="flex items-center gap-1.5">
                            <span class="min-w-0 truncate font-mono text-base font-medium" :class="it.faded && 'text-base-content/60'" x-text="it.name"></span>
                            <i x-show="it.demo" class="ph ph-browser flex-none text-base-content/40" data-title-tip="Has a page" aria-label="has a page"></i>
                            <i x-show="it.hasOutputs" class="ph ph-stack flex-none text-base-content/40" data-title-tip="Has private skill outputs" aria-label="has private skill outputs"></i>
                          </div>
                          <div x-show="it.sub || it.badges?.length" class="truncate text-sm text-base-content/50"
                               x-text="it.sub || (it.badges || []).map(b => b.label).join(' · ')"></div>
                        </div>
                        <span x-show="it.uses" class="flex-none font-mono text-sm tabular-nums text-base-content/50" x-text="it.uses"></span>
                      </div>
                    </template>
                  </div>
                  <div data-harness-detail data-part="detail"></div>
                </div>
              </div>
            </template>
          </section>
          <section x-show="mapTab==='agents'" x-effect="agentPickAt; revealMapItem('agents')">
            <!-- The one control, so the row goes with it where the app draws
                 the search in its header (data-find-hoist hides the label). -->
            <label class="input input-sm text-base input-bordered flex items-center gap-2 w-full max-w-md mb-3" data-slot="frame:search">
              <i class="ph ph-magnifying-glass opacity-40"></i>
              <input type="search" class="grow" placeholder="Agents by name, role or model"
                     data-find-input x-model="agentQ">
            </label>

            <div x-show="agentsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="agentsErr" class="text-base text-error font-mono" x-text="agentsErr"></div>

            <template x-if="agentsReg">
              <!-- One set at a time, picked by the tab row: critics, the
                   review panel's seats, the readers written inside skills,
                   and other repos' own agents. Sets differ in where an
                   agent's prompt lives, which is where it can be changed, so
                   they are one-at-a-time chips rather than headings down one
                   long column. The search narrows the open set, and a set
                   with nothing matching dims, so a query shows where its
                   matches are without a count on every chip. -->
              <div>

                <div class="${mapPillStrip} items-center gap-1.5 mb-3" role="radiogroup" aria-label="Agent set" data-at="agent-sets" data-slot="frame:count-chips">
                  <template x-for="c in agentSetCounts" :key="c.key">
                    <button type="button" role="radio" :aria-checked="String(agentSet === c.key)" @click="agentSet = c.key"
                            class="${mapChip}"
                            :class="agentSet === c.key ? '${mapChipOn}' : (c.n ? '${mapChipOff}' : '${mapChipNone}')">
                      <i class="ph" :class="c.icon"></i>
                      <span x-text="c.label"></span></button>
                  </template>
                </div>

                <a x-show="agentSet === 'panel'" x-blob="peek('skills/review-panel/SKILL.md')"
                   class="inline-flex items-center gap-1.5 text-sm font-mono text-base-content/60 hover:text-primary mb-3">
                  <i class="ph ph-sparkle"></i><span>review-panel</span></a>
                <template x-if="agentSet === 'estate'">
                  <div>
                    <p x-show="!hasToken()" class="text-base text-base-content/50">Sign in to read other repos' own agents.</p>
                    <p x-show="hasToken() && estateAgents && !estateAgents.length" class="text-base text-base-content/50">No repo declares an <code>agents</code> key yet.</p>
                    <p x-show="estateAgentsErr" class="text-base text-error" x-text="estateAgentsErr"></p>
                  </div>
                </template>

                <!-- The list and the strip, through the harness helper
                     (harnessMount) the Skills tab shares. Critics, panel seats
                     and helpers are definition files; a reader inside a skill
                     is grouped under that skill, whose text is its prompt, and
                     its card opens that text at the reader's paragraph; the
                     estate's agents are grouped by repo. The card renders the
                     agent's file under its program chip, each preloaded skill
                     linking to its card in the Skills tab. -->
                <div x-show="agentItems.length" data-harness-root="agents" data-pattern="linked-swiper" data-at="agent-strip"
                     x-effect="mapTab === 'agents' && [agentItems, programRows.length] && $nextTick(() => harnessMount($el, 'agents'))">
                  <div data-harness-list role="listbox" aria-label="Agents" data-slot="list" data-part="list">
                    <template x-for="it in agentItems" :key="it.id">
                      <div :data-row="it.label ? null : it.id" :data-map-item="it.label ? null : it.id" :data-part="it.label ? 'group' : 'item'"
                           :role="it.label ? null : 'option'" :tabindex="it.label ? null : (it.id === agentSel ? 0 : -1)"
                           :aria-selected="it.label ? null : String(it.id === agentSel)"
                           :class="[it.label ? '${harnessGroupRow}' : '${harnessItemRow}', agentTwin(it) ? 'bg-primary/5 ring-1 ring-inset ring-primary/40' : '']">
                        <span x-show="it.label" class="min-w-0 truncate font-mono normal-case" x-text="it.label"></span>
                        <span x-show="it.label" class="text-base-content/40 tabular-nums" x-text="it.n"></span>
                        <img x-show="agentIcon(it)" :src="agentIcon(it)" alt="" class="size-7 flex-none">
                        <div x-show="!it.label" class="min-w-0 flex-1">
                          <div class="flex items-baseline gap-2">
                            <span class="min-w-0 truncate font-mono text-base font-medium" x-text="it.name"></span>
                            <span x-show="it.model" class="flex-none text-sm text-base-content/50" x-text="it.model"></span>
                          </div>
                          <div x-show="it.sub" class="[[data-ls-stacked]_&]:line-clamp-2 text-sm text-base-content/60" x-text="it.sub"></div>
                        </div>
                      </div>
                    </template>
                  </div>
                  <div data-harness-detail data-part="detail"></div>
                </div>

                <p x-show="agentQ.trim() && !agentShownN" class="text-base text-base-content/50 py-4">Nothing in this tab matches.</p>
              </div>
            </template>
          </section>
      `,

      // The programs an agent's file is matched to, by their watched paths.
      get programRows(){ return window.Programs?.rows(this.shownWorkSources) || []; },
      // ── Skills by week ───────────────────────────────────────────────────
      // Per Monday week, the recorded sessions that started in it and, per
      // skill, how many of them invoked it, counted from the sessions cache.
      // The cache keeps its newest rows by last activity, so the weeks up to the
      // newest record it left out are partly covered; so is the week running.
      skillLens: 'cards',
      // The weeks stand under the squares, past a phone's first screen.
      setSkillLens(k){
        this.skillLens = k;
        if (k === 'weeks') this.$nextTick(() => { if (this.$root.querySelector('[data-map-skill-weeks]')?.getBoundingClientRect().top > window.innerHeight / 2) this.openerReveal('[data-map-skill-weeks]'); });
      },
      skillWeekSort: 'total',
      get skillWeekly(){
        const from = this.docReads;
        if (from !== weeksOf) { weeksOf = from; weeks = from && this.foldSkillWeeks(from); }
        return weeks;
      },
      foldSkillWeeks({ rows, capped }){
        const n = {}, by = {}, days = [];
        for (const r of rows) {
          const day = String(r?.day || '').slice(0, 10);
          if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
          const wk = weekOf(day);
          days.push(day);
          n[wk] = (n[wk] || 0) + 1;
          for (const k of new Set((r.skillCalls || []).map(x => String(Array.isArray(x) ? x[0] : x).split(':').pop())))
            (by[k] ||= {})[wk] = (by[k][wk] || 0) + 1;
        }
        if (!days.length) return null;
        days.sort();
        // The newest day among the records left out, read off their paths
        // (sessions/YYYY/MM/<day>-<short>.json).
        const cut = capped.map(k => (/(\d{4}-\d\d-\d\d)-[^/]*$/.exec(k) || [])[1] || '').sort().pop() || '';
        const keys = weekRange(weekOf(days[0]), weekOf(days.at(-1))), now = weekOf(new Date().toISOString());
        return { by, sessions: rows.length, weeks: keys.map((wk, i) => ({ week: wk, n: n[wk] || 0,
          parts: weekParts(wk, keys[i - 1]), partial: (!!cut && wk <= weekOf(cut)) || wk === now })) };
      },
      get skillWeekRows(){
        const W = this.skillWeekly;
        if (!W) return { used: [], unused: [] };
        const seen = new Set(), used = [], unused = [];
        for (const r of [...this.skillShown.map(s => ({ name: s.name, retired: '' })),
                         ...this.retiredRows.map(x => ({ name: x.name, retired: x.retired }))]) {
          if (seen.has(r.name)) continue;
          seen.add(r.name);
          const by = W.by[r.name] || {};
          const cells = W.weeks.map(w => ({ week: w.week, c: by[w.week] || 0, n: w.n }));
          const total = cells.reduce((a, x) => a + x.c, 0);
          if (!total) { unused.push(r); continue; }
          const at = cells.map((x, i) => x.c ? i : -1).filter(i => i >= 0);
          used.push({ ...r, cells, total, first: at[0], last: at[at.length - 1] });
        }
        const o = this.skillWeekSort;
        used.sort((a, b) => (o === 'first' ? a.first - b.first : o === 'last' ? b.last - a.last : 0)
          || b.total - a.total || a.name.localeCompare(b.name));
        return { used, unused };
      },
      // A sequential scale on the one accent: the share of the week's
      // sessions that invoked the skill.
      skillCellTone(c, n){
        if (!c || !n) return 'bg-base-200/40';
        const s = c / n;
        return s >= 0.6 ? 'bg-primary text-primary-content' : s >= 0.3 ? 'bg-primary/70 text-primary-content'
          : s >= 0.15 ? 'bg-primary/40' : s >= 0.06 ? 'bg-primary/20' : 'bg-primary/10';
      },
      // The sessions the use counts are taken over: every one the cache keeps,
      // or its latest 100 or 200, a switch at the head of the squares' key.
      // `by` is skillUses' shape. The cache leaves older sessions out, so a
      // skill missing from it may have been invoked earlier.
      skillLatest: 0,
      get skillWindow(){
        return windowOf([this.docReads, this.skillUses, this.docReadsSessions, this.skillLatest], () => {
          if (!this.skillLatest || !this.docReads) return { by: this.skillUses, n: this.docReadsSessions };
          const rows = this.docReads.rows.slice().sort((a, b) => String(b.ended || b.day || '').localeCompare(String(a.ended || a.day || ''))).slice(0, this.skillLatest), by = {};
          for (const r of rows) {
            const seen = new Set();
            for (const x of r.skillCalls || []) {
              const [name, count = 1] = Array.isArray(x) ? x : [x], k = String(name).split(':').pop(), u = (by[k] ||= { sessions: 0, count: 0, last: '' });
              u.count += +count || 1;
              if (!seen.has(k)) { seen.add(k); u.sessions++; }
              const at = String(r.started || r.day || '');
              if (at > u.last) u.last = at;
            }
          }
          return { by, n: rows.length };
        });
      },
      skillUse(name){ return this.skillWindow.by?.[String(name || '').split(':').pop()] || null; },
      // The use beside a skill's square on its card; the key's switch and the
      // hint name the sessions counted. Blank when the cache is unread.
      skillUseLabel(name){
        if (!this.skillUses) return '';
        return this.plural(this.skillUse(name)?.sessions || 0, 'session');
      },
      // The agents that preload a skill (docs/agents.csv).
      skillPreloaders(name){
        return (this.agentsReg || []).filter(a => String(a.preloads || '').split(';').some(p => p.trim().split(':').pop() === name)).map(a => a.id.split(':').pop());
      },
      // What reads a skill that no session invoked, in words.
      skillReadBy(name){
        return [this.skillExtras?.carried?.has(name) && 'read with the default skill',
          this.skillPreloaders(name).length && 'preloaded by ' + this.skillPreloaders(name).join(', ')].filter(Boolean).join('; ');
      },
      skillUseHint(name){
        if (!this.skillUses) return '';
        const u = this.skillUse(name);
        const by = this.skillReadBy(name);
        if (!u) return 'No call in the latest ' + this.skillWindow.n
          + ' recorded sessions' + (by && '; ' + by) + '. Counts the Skill tool call, so a skill whose file was '
          + 'merely opened does not appear here and one that fired does.';
        return 'Invoked in ' + u.sessions + ' of the latest ' + this.skillWindow.n
          + ' recorded sessions (' + window.plural(u.count, 'call')
          + '), last ' + (u.last || '').slice(0, 10)
          + '. Counts the Skill tool call, not a read of the file: a skill is loaded by the '
          + 'harness on invocation and never passes through a file tool. A plugin skill and '
          + 'its local twin (portable:tend, tend) count as one.';
      },
      // ── Outside skills ────────────────────────────────────────────────────
      // Public, so it renders without a token. Matching runs on the id and the
      // rationale, the words a reader would search with.
      upstreams: null, upstreamsLoading: false, upstreamsErr: '',
      loadUpstreams(){
        return this.readOnce('upstreams', 'upstreams', 'Outside skills', async gh => {
          const { text } = await gh.get(UPSTREAM_SKILLS);
          window.SourcePeek?.seed(this.peek(UPSTREAM_SKILLS), text);
          return window.Csv.rows(text);
        });
      },
      // What the list is short of, said under the Source chips.
      get skillsLeft(){
        return [this.agentsErr && 'Which skills an agent preloads is not marked: ' + this.agentsErr, this.showSkillSet('outside') && this.upstreamsErr, this.showSkillSet('estate') && this.estateSkillsErr,
          window.GH.leftOut?.(this.skillExtras?.unread)?.text].filter(Boolean).join(' ');
      },
      // A vendored or adapted copy ships in skills/, so it is one of Yours and
      // carries its origin there as a link (`adapted from`); counting it here too would
      // be the double count the Yours set exists to end.
      shippedHere(r){ return r.status === 'adapted' || r.status === 'vendored'; },
      upstreamVocab(value, field){ return this.vocabOf('upstream-skills', 'status', value, field); },
      // An upstream's address: a GitHub folder at its pinned commit, or the
      // page it was found on when it lives elsewhere.
      upstreamHref(r){
        const m = String(r?.upstream || '').match(/^([\w.-]+\/[\w.-]+):(.+)$/);
        return m ? window.RepoAddress.github.tree(m[1], r.pinned || 'HEAD', m[2]) : (r?.upstream || '');
      },
      // The row a copied skill came from, joined on the registry's `ours`, so
      // the origin is stated once and a Plugin or Library row only points at it.
      upstreamOf(name){
        return (this.upstreams || []).find(r => r.ours === 'skills/' + name) || null;
      },
      agentsLoading: false,
      agentsErr: '',
      // An agent's drawn mark, read by the shell with the hub's other marks.
      agentIcon(it){ return it.agent?.icon ? window.__app?.hubMarkSrc?.(it.agent.icon) || '' : ''; },
      estateAgents: null, estateAgentsLoading: false, estateAgentsErr: '',
      AGENT_SETS: [
        { key: 'critic', label: 'Critics', icon: 'ph-scales' },
        { key: 'panel', label: 'Panel', icon: 'ph-users-three' },
        { key: 'helper', label: 'Helpers', icon: 'ph-binoculars' },
        { key: 'inline', label: 'In skills', icon: 'ph-sparkle' },
        { key: 'estate', label: 'Estate', icon: 'ph-globe-hemisphere-west' },
      ],
      // ── The agent roster ──────────────────────────────────────────────────
      // Four sets on one tab row: the critics and the review panel's seats the
      // plugin ships, the readers hub skills spawn, and every other repo's own
      // agents from the crawl. A reader is grouped under the skill that spawns
      // it, since that skill's text is its prompt.
      loadAgentsReg(){
        return this.readOnce('agentsReg', 'agents', 'Agents', async gh => {
          const { text } = await gh.get(AGENTS_MANIFEST), rows = window.Csv.rows(text);
          if (!rows.length) throw new Error('no agent roster');
          window.SourcePeek?.seed(this.peek(AGENTS_MANIFEST), text);
          return rows;
        });
      },
      // Read with a token only; the roster is public and renders without one.
      async loadEstateAgents(){
        if (!this.hasToken() || this.estateAgents) return;
        await this.readOnce('estateAgents', 'estateAgents', 'The estate\'s agents', async () =>
          (await this.estateDeclares(e => e?.config?.agents, (a, repo) => ({ name: a.name, repo, about: '', model: '' }))).map(({ rows, ...g }) => ({ ...g, agents: rows })));
        // What each does and its model are in its own file's header, which
        // the crawl does not carry. A row shows its name until they arrive.
        await Promise.all((this.estateAgents || []).flatMap(g => g.agents).map(async a => {
          const out = await window.SourcePeek?.read(this.estateAgentAddr(a));
          for (const f of out?.text ? window.SourcePeek.splitFrontmatter(out.text).fields : []) {
            if (f.key === 'description') a.about = f.value;
            if (f.key === 'model') a.model = f.value;
          }
        }));
      },
      // An agent's program is the program whose `watches` covers the agent's
      // file in the hub, wherever the program is declared: its definition, or
      // for an inline reader the skill that spawns it. Derived, not recorded,
      // since a file is listed by one program.
      agentProgram(a){
        return this.programRows.find(p => window.RepoAddress.watching(p.watches, this.hub(), a.path)) || null;
      },
      agentHit(...vals){
        return window.hasWords(this.agentQ)(vals);
      },
      agentDefsOf(team){
        return (this.agentsReg || []).filter(a => a.kind === 'definition' && a.team === team
          && this.agentHit(a.id, a.role, a.model, a.preloads));
      },
      get agentDefs(){ return this.agentDefsOf(this.agentSet); },
      get agentInlineGroups(){
        const by = new Map();
        for (const a of (this.agentsReg || []).filter(a => a.kind === 'inline')) {
          if (!this.agentHit(a.id, a.role, a.model)) continue;
          const [skill, name] = a.id.split(':');
          if (!by.has(skill)) by.set(skill, []);
          by.get(skill).push({ ...a, name });
        }
        return [...by].map(([skill, rows]) => ({ skill, rows }))
          .sort((a, b) => a.skill.localeCompare(b.skill));
      },
      estateAgentAddr(a){ return window.SourcePeek?.addr(a.repo, '', '.claude/agents/' + a.name + '.md') || ''; },
      // An agent another repository also declares: the rows are marked
      // together when either is picked, and each card names the other.
      agentTwins(it){
        return !it.repo ? [] : (this.estateAgents || []).flatMap(g => g.agents).filter(a => a.name === it.name && a.repo !== it.repo);
      },
      agentTwin(it){
        if (!it.repo || it.id === this.agentSel) return false;
        return this.agentSel.startsWith('estate:') && this.agentSel.split(':').pop() === it.name;
      },
      get estateAgentGroups(){
        return (this.estateAgents || [])
          .map(g => ({ ...g, agents: g.agents.filter(a => this.agentHit(a.name, g.short, a.about, a.model)) }))
          .filter(g => g.agents.length);
      },
      agentCount(key){
        if (key === 'inline') return this.agentInlineGroups.reduce((t, g) => t + g.rows.length, 0);
        if (key === 'estate') return this.estateAgentGroups.reduce((t, g) => t + g.agents.length, 0);
        return this.agentDefsOf(key).length;
      },
      get agentSetCounts(){ return this.AGENT_SETS.map(c => ({ ...c, n: this.agentCount(c.key) })); },
      get agentShownN(){ return this.agentCount(this.agentSet); },

      // ── One skill or agent, marked ────────────────────────────────────────
      // The shell's goMapItem names one (&skill=, &agent=, held in mapCtx, the
      // finder's Skills and Agents rows being the main caller). The tab keeps
      // every card and scrolls to the named one, marked, rather than filtering
      // to it: the neighbours are the comparison (house style, rule 14).
      // A skill name resolves to Yours, then Retired, then a third party, then
      // the first estate repo declaring it; `owner/repo:name` names an estate
      // skill exactly. An agent name resolves to a definition, by its roster
      // id or the part after the colon, then a reader inside a skill, then
      // `owner/repo:name` in the estate set. A name nothing holds marks nothing.
      get skillPick(){ return String(window.__app?.mapCtx?.skill || ''); },
      get agentPick(){ return String(window.__app?.mapCtx?.agent || ''); },
      get skillPickKey(){
        const want = this.skillPick;
        if (!want) return '';
        const est = want.match(/^([\w.-]+\/[\w.-]+):(.+)$/);
        if (est) return 'estate:' + est[1] + ':' + est[2];
        const rows = this.skillRowsAll;
        const of = (set) => rows.find(r => r.set === set && r.name === want);
        if (of('yours')) return of('yours').key;
        if ((this.skillExtras?.retired || []).some(r => r.name === want)) return 'retired:' + want;
        return (of('outside') || of('estate'))?.key || '';
      },
      // The roster row an agent name resolves to, as { set, key }.
      get agentPickAt(){
        const want = this.agentPick;
        if (!want) return null;
        const est = want.match(/^([\w.-]+\/[\w.-]+):(.+)$/);
        if (est) {
          const g = (this.estateAgents || []).find(g => g.repo === est[1]);
          return g?.agents.some(a => a.name === est[2]) ? { set: 'estate', key: 'estate:' + est[1] + ':' + est[2] } : null;
        }
        const reg = this.agentsReg || [];
        const tail = (a) => a.id.split(':').pop();
        const a = reg.find(a => a.kind === 'definition' && (a.id === want || tail(a) === want))
               || reg.find(a => a.kind === 'inline' && (a.id === want || tail(a) === want));
        return a ? { set: a.kind === 'inline' ? 'inline' : a.team, key: a.id } : null;
      },
      // Put the tab on the named item once per name: clear what would hide the
      // card, then scroll to it. Run by the tab's x-effect, so it waits for
      // the rows to arrive and leaves the reader's later filters alone.
      revealMapItem(tab){
        if (this.mapTab !== tab) return;
        const key = tab === 'skills' ? this.skillPickKey : this.agentPickAt?.key || '';
        if (!key || this._itemShown === tab + '|' + key) return;
        this._itemShown = tab + '|' + key;
        if (tab === 'skills') {
          this.skillQ = ''; this.skillGroup = ''; this.skillLens = 'cards';
          const set = key.split(':')[0];
          if (this.skillSet !== 'all' && this.skillSet !== (set === 'retired' ? 'yours' : set)) this.skillSet = 'all';
        } else {
          this.agentQ = ''; this.agentSet = this.agentPickAt.set;
        }
        // The strip's card shows the named item; the list keeps its selected
        // row in view itself.
        this[tab === 'skills' ? 'skillSel' : 'agentSel'] = key;
        this.$nextTick(() => requestAnimationFrame(() => {
          const root = this.$root.querySelector('[data-harness-root="' + tab + '"]');
          const sw = root && this.stripAt(root);
          if (sw) { sw.mount(); sw.show(key); }
        }));
      },

      // ── The estate's own skills ───────────────────────────────────────────
      // Every other repository's committed .claude/skills/, from the crawl of
      // their manifests, so the tab answers "is there a skill for this?" across
      // the estate. Read with a token only.
      estateSkills: null, estateSkillsLoading: false, estateSkillsErr: '',
      async loadEstateSkills(){
        if (this.hasToken()) await this.readOnce('estateSkills', 'estateSkills', 'The estate\'s skills', async () =>
          (await this.estateDeclares(e => e?.align?.skills || e?.config?.skills,
            (s, repo) => ({ name: s.name, origin: s.origin === 'forked' ? 'forked' : 'local', repo }))).map(({ rows, ...g }) => ({ ...g, skills: rows })));
      },
      // ── One row per skill, from three sources ─────────────────────────────
      // One card for all, with the differences as badges. A skill no session
      // loads (retired, or a third party only watched, held or declined) has a
      // greyed name and a dashed square. Yours joins skills/manifest.csv (name,
      // subject, trigger text) to docs/portable.csv (the command a session types).
      get yoursAll(){
        const plug = {};
        for (const i of this.manifest?.items || []) {
          if (i.kind !== 'skill') continue;
          plug[String(i.path || '').match(/^skills\/([^/]+)\//)?.[1] || i.title] = i;
        }
        return (this.skillsReg || []).map(r => ({ ...r, plugin: plug[r.name] || null }));
      },
      skillCommand(r){ return r.plugin?.command || '/portable:' + r.name; },
      // The plugin's one-line role, or nothing. The trigger text is not a
      // fallback: it is the SKILL.md frontmatter, which the card's peek shows.
      skillRole(r){ return (r.plugin && this.setRole(r.plugin)) || ''; },
      // A third party's SKILL.md: our held copy when we keep one, else the
      // upstream folder at its pin, when the upstream is a GitHub folder.
      upstreamSkillAddr(r){
        if (r.held) return this.peek(r.held + '/SKILL.md');
        const m = String(r.upstream || '').match(/^([\w.-]+\/[\w.-]+):(.+)$/);
        return m ? (window.SourcePeek?.addr(m[1], r.pinned || '', m[2] + '/SKILL.md') || null) : null;
      },
      // Every skill, and the strip's items: built once for each change in what
      // they read, since the strip asks for its items at every step.
      get skillRowsAll(){
        return rowsOf([this.manifest, this.harnessRoles, this.agentRoles, this.skillsReg, this.estateSkills, this.upstreams, this.propsReg], () => this.skillsNow());
      },
      skillsNow(){
        const rows = this.yoursAll.map(r => ({
          set: 'yours', key: 'yours:' + r.name, name: r.name, group: r.group || '',
          summary: this.skillRole(r), peek: this.peek('skills/' + r.name + '/SKILL.md'),
          command: this.skillCommand(r), loaded: true, badges: [],
          source: this.upstreamOf(r.name),
          text: [r.name, r.description, r.plugin?.command, this.skillRole(r)].join(' '),
        }));
        for (const g of this.estateSkills || []) for (const e of g.skills) rows.push({
          set: 'estate', key: 'estate:' + e.repo + ':' + e.name, name: e.name, group: '',
          summary: '', loaded: true,
          peek: window.SourcePeek?.addr(e.repo, '', '.claude/skills/' + e.name + '/SKILL.md') || null,
          badges: [{ label: g.short, tone: 'badge-ghost',
                     tip: 'Committed under ' + e.repo + '/.claude/skills/, and fires in that repo' },
                   ...(e.origin === 'forked' ? [{ label: 'forked', tone: 'badge-warning',
                     tip: 'A copy of a hub skill, so it fires instead of the current version and ages against it.' }] : [])],
          text: [e.name, e.repo].join(' '),
        });
        for (const r of (this.upstreams || []).filter(u => !this.shippedHere(u))) rows.push({
          set: 'outside', key: 'outside:' + r.id, name: r.id, group: r.group || '',
          summary: r.rationale || '', by: r.author, loaded: r.status === 'referenced',
          peek: this.upstreamSkillAddr(r), href: this.upstreamHref(r),
          badges: [{ label: this.upstreamVocab(r.status, 'label'),
                     tone: ['vendored', 'referenced'].includes(r.status) ? 'badge-primary badge-outline' : 'badge-ghost',
                     tip: this.upstreamVocab(r.status, 'gloss') }],
          text: [r.id, r.author, r.rationale].join(' '),
        });
        return rows;
      },
      skillHit(r, { set = this.skillSet, group = this.skillGroup } = {}){
        return (set === 'all' || r.set === set)
            && (!group || this.skillGroupOf(r) === group)
            && window.hasWords(this.skillQ)(r.text);
      },
      get skillShown(){ return this.skillRowsAll.filter(r => this.skillHit(r)); },
      // ── Retired skills, and the demos ─────────────────────────────────────
      // Four small reads the list draws without: the archive, the pages
      // catalog's skill pages, the default skill, whose links are the skills it
      // carries, and with a token the private outputs' folders. One that failed
      // is in `unread`, and all four are asked for again on the next visit.
      skillExtras: null,
      async loadSkillExtras(){
        if (this.skillExtras && !this.skillExtras.unread.length) return;
        const load = window.gh?.load?.('kits/skill-outputs.js').catch(e => this.noteOf(e, 'Skill outputs are left out'));
        const gh = this.hubGh(), LOADER = 'skills/default/SKILL.md', OUTPUTS = 'skill-outputs';
        const { got, unread } = await window.GH.readEach([SKILL_ARCHIVE, PAGES_CATALOG, LOADER, ...(this.hasToken() ? [OUTPUTS] : [])], async p =>
          [p, p === OUTPUTS ? await window.GH.found(new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }).req('contents/' + p), []) : (await gh.get(p)).text],
          { where: 'Map: skills' });
        await load;
        const { [SKILL_ARCHIVE]: archive = '', [PAGES_CATALOG]: pages = '', [LOADER]: loader = '', [OUTPUTS]: dirs = [] } = Object.fromEntries(got);
        if (archive) window.SourcePeek?.seed(this.peek(SKILL_ARCHIVE), archive);
        this.skillExtras = { unread, retired: window.Csv.rows(archive),
          demos: Object.fromEntries(window.Csv.rows(pages).filter(r => r.top === 'skill-demos').map(r => [r.label, r.title])),
          outputSkills: new Set(dirs.filter(e => e.type === 'dir' && !e.name.startsWith('.')).map(e => e.name)),
          carried: new Set([...loader.matchAll(/\.\.\/([\w-]+)\/SKILL\.md/g)].map(m => m[1])) };
      },
      // A retired skill has no subject and belongs to Yours, so a subject chip
      // or another set leaves the group out rather than pretending it matched.
      get retiredRows(){
        if (this.skillGroup || !this.showSkillSet('yours')) return [];
        const hit = window.hasWords(this.skillQ);
        return (this.skillExtras?.retired || []).filter(r => hit(r.name, r.reason));
      },
      skillDemo(name){ return this.skillExtras?.demos?.[name] || ''; },
      skillHasOutputs(name){ return Boolean(this.skillExtras?.outputSkills?.has(name)); },
      skillDemoPath(name){ return 'skills/' + name + '/demo.html'; },

      // ── Skills and Agents as list and detail ─────────────────────────────
      // One helper serves both tabs: the list beside, or over, a strip of one
      // card per item (kits/linked-swiper.js), as Docs > Comments does. An item
      // is { id, name, sub, addr, ctx }: addr is the source peek address of the
      // file the card renders, ctx the name the address bar carries
      // (&skill= or &agent=). A row with `label` heads a group; it has no
      // data-row, so the kit passes over it. The one GitHub link is the card
      // head's icon; the rows carry none.
      skillSel: '',
      agentSel: '',
      skillItem(s){
        const demo = s.set === 'yours' && this.skillDemo(s.name);
        return { id: s.key, name: s.name, sub: s.summary || '', addr: s.peek || '', href: s.href || '',
                 badges: s.badges || [], command: s.command || '', faded: !s.loaded, by: s.by || '',
                 source: s.source ? { label: s.source.status + ' from ' + s.source.author, href: this.upstreamHref(s.source) } : null,
                 band: this.skillBand(s), uses: this.skillUse(s.name)?.sessions || 0,
                 use: s.set === 'yours' && this.skillUseLabel(s.name)
                   ? { label: this.skillUseLabel(s.name), hint: this.skillUseHint(s.name) } : null,
                 demo: demo ? { title: demo, url: this.componentDemoUrl({ path: this.skillDemoPath(s.name) }), app: this.hubAppHref(this.skillDemoPath(s.name), s.name) } : null,
                 // One of this repo's own skills may have its process drawn (skillProcessFill).
                 process: s.set === 'yours',
                 hasOutputs: s.set === 'yours' && this.skillHasOutputs(s.name),
                 // The default skill's parts, hooks and copies, as one bundle in
                 // the Docs view's Default tab (alpineComponents/default-bundle.js).
                 bundle: s.set === 'yours' && s.name === 'default' ? '?view=docs&tab=default' : '',
                 ctx: s.set === 'estate' ? s.key.slice('estate:'.length) : s.name };
      },
      // The tab's opening diagram: a row per subject, a square per skill in
      // view, toned by the recorded sessions that invoked it, most used first.
      // The rows are skillSections, the list's own, so the Source filter and the
      // search narrow both. A row's label is its subject's filter: the rows not
      // picked stay, dimmed. With no token the use is unread and every square is
      // blank, which the legend says. Phone behaviour: a row's squares wrap.
      // The part tones are mixed with the page, not transparent, so a dimmed row
      // fades them evenly.
      SKILL_USE: [
        { k: 'often', min: 10, n: '10 or more', tone: 'bg-primary border-primary' },
        { k: 'some', min: 2, n: '2 to 9', tone: 'bg-[color-mix(in_oklab,var(--color-primary)_50%,var(--color-base-100))] border-transparent' },
        { k: 'once', min: 1, n: '1', tone: 'bg-[color-mix(in_oklab,var(--color-primary)_20%,var(--color-base-100))] border-transparent' },
        { k: 'never', min: 0, n: 'none', tone: 'bg-base-100 border-base-content/30' },
        // Not a count of calls: read by the default skill or preloaded by an
        // agent, and no session loads it.
        { k: 'carried', n: 'read with default or an agent', tone: 'bg-[color-mix(in_oklab,var(--color-accent)_40%,var(--color-base-100))] border-accent' },
        { k: 'off', n: 'not loadable', tone: 'bg-base-100 border-dashed border-base-content/40' },
      ],
      skillBand(s){
        const of = k => this.SKILL_USE.find(b => b.k === k), n = this.skillUse(s.name)?.sessions || 0;
        if (!s.loaded) return of('off');
        if (!this.skillUses) return null;
        if (!n && s.set === 'yours' && this.skillReadBy(s.name)) return of('carried');
        return this.SKILL_USE.find(b => n >= b.min);
      },
      get skillsUseHtml(){
        if (!this.skillsReg) return '';
        const known = !!this.skillUses, of = s => this.skillUse(s.name)?.sessions || 0, counts = {}, pick = this.skillGroup;
        const rows = this.skillSectionsOf(this.skillRowsAll.filter(r => this.skillHit(r, { group: '' }))).map(g => ({ label: g.label, tip: g.gloss,
          pick: g.key, on: pick === g.key, dim: !!pick && pick !== g.key,
          items: g.rows.map(s => {
            const b = this.skillBand(s);
            if (b && (!pick || pick === g.key)) counts[b.k] = (counts[b.k] || 0) + 1;
            return { key: s.key, tone: b ? b.tone : 'bg-base-200 border-base-300', on: s.key === this.skillSel,
                     aria: s.name + (known ? ', ' + this.plural(of(s), 'recorded session') : '') };
          }) }));
        if (!rows.length) return '';
        return squareRows({ rows, fold: true, label: 'Skills by subject, each toned by the recorded sessions that invoked it',
          legend: known ? '<span class="inline-flex items-center gap-1 text-base-content/60" role="radiogroup" aria-label="Sessions counted" data-at="skill-latest">Latest'
              + [100, 200].filter(n => n < this.docReadsSessions).concat(this.docReadsSessions).map(n => {
                const v = n === this.docReadsSessions ? 0 : n, on = this.skillLatest === v;
                return '<button type="button" role="radio" aria-checked="' + on + '" data-skill-latest="' + v + '" class="' + mapChip + ' ' + (on ? mapChipOn : mapChipOff) + '">' + n + '</button>'; }).join('') + 'sessions</span>'
              + this.SKILL_USE.filter(b => counts[b.k] || b.min != null).map(b => swatch('border ' + b.tone, b.n, counts[b.k] || 0)).join('')
            : '<span class="text-base-content/60">' + (!this.hasToken() ? 'use needs a token' : esc(this.docReadsErr) || 'reading the sessions that invoked each') + '</span>' });
      },
      skillsUseTap(e){
        const latest = e.target.closest?.('[data-skill-latest]')?.getAttribute('data-skill-latest');
        if (latest != null) { this.skillLatest = +latest;
          this.$nextTick(() => this.$root.querySelector('[data-skill-latest="' + latest + '"]')?.focus({ preventScroll: true })); return; }
        const row = e.target.closest?.('[data-pick]')?.getAttribute('data-pick');
        if (row) { this.skillGroup = this.skillGroup === row ? '' : row; return; }
        const el = e.target.closest?.('[data-node]'), s = this.skillRowsAll.find(r => r.key === el?.getAttribute('data-node'));
        if (!s) return;
        const u = this.skillUse(s.name);
        this.showNodeTip(el, { key: 'skill:' + s.key, title: s.name, icon: 'ph-lightning', go: 'Show its card',
          lines: [!this.skillUses ? '' : u ? 'Invoked in ' + u.sessions + ' of the latest ' + this.skillWindow.n + ' sessions, last ' + (u.last || '').slice(0, 10)
            : this.skillBand(s)?.k === 'carried' ? this.skillReadBy(s.name).replace(/^./, c => c.toUpperCase()) : 'Not invoked in the latest ' + this.skillWindow.n + ' sessions', s.summary || ''].filter(Boolean),
          run: () => { this.skillLens = 'cards';
            // A subject picked hides the rest of the rows. The strip is then drawn again, on the skill named here.
            if (!this.skillItems.some(it => it.id === s.key)) {
              this.skillGroup = ''; this.skillSel = s.key; this._itemShown = 'skills|' + s.key;
              window.__app?.setMapCtx?.({ skill: this.skillItems.find(it => it.id === s.key)?.ctx || '', step: '' });
            }
            this.$nextTick(() => { const root = this.$root.querySelector('[data-harness-root="skills"]');
              root.querySelector('[data-row="' + CSS.escape(s.key) + '"]')?.click(); root.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); } });
      },
      get skillItems(){
        return itemsOf([this.skillRowsAll, this.skillSet, this.skillGroup, this.skillQ, this.skillWindow, this.agentsReg, this.skillExtras, this.propsReg], () => this.skillItemsNow());
      },
      skillItemsNow(){
        const out = [];
        for (const sec of this.skillSections) {
          out.push({ id: 'g:' + sec.key, label: sec.label, n: sec.rows.length, gloss: sec.gloss });
          for (const s of sec.rows) out.push(this.skillItem(s));
        }
        const retired = this.retiredRows;
        if (retired.length) {
          out.push({ id: 'g:retired', label: 'Retired', n: retired.length, gloss: 'kept under archive/skills/ as a record; no session loads these' });
          for (const r of retired) out.push({ id: 'retired:' + r.name, name: r.name, faded: true, retired: true, band: this.skillBand({ name: r.name, loaded: false }),
            sub: r.reason || '', addr: this.peek('archive/skills/' + r.name + '/SKILL.md') || '',
            badges: [{ label: 'retired ' + r.retired, tone: 'badge-ghost' }], successor: r.successor || '', ctx: r.name });
        }
        return out;
      },
      agentItem(a){
        return { id: a.id, name: a.name || a.id.split(':').pop(), sub: a.role || '', model: a.model || '',
                 addr: this.peek(a.path) || '', ctx: a.id, agent: a };
      },
      get agentItems(){
        const set = this.agentSet, out = [];
        if (set === 'inline') {
          for (const g of this.agentInlineGroups) {
            out.push({ id: 'g:' + g.skill, label: g.skill, n: g.rows.length });
            for (const a of g.rows) out.push({ ...this.agentItem(a), skill: g.skill, anchor: a.anchor || '' });
          }
        } else if (set === 'estate') {
          for (const g of this.estateAgentGroups) {
            out.push({ id: 'g:' + g.repo, label: g.short, n: g.agents.length });
            for (const a of g.agents) out.push({ id: 'estate:' + a.repo + ':' + a.name, name: a.name, sub: a.about, model: a.model, repo: a.repo,
              addr: this.estateAgentAddr(a), ctx: a.repo + ':' + a.name });
          }
        } else for (const a of this.agentDefs) out.push(this.agentItem(a));
        return out;
      },
      harnessBlob(addr){ return window.SourcePeek?.blobUrl?.(window.RepoAddress?.parse(addr)) || ''; },
      // The counter counts what the headline counts: the retired skills, last in
      // the list, are numbered as a set of their own.
      harnessPlace(it, i, n, noun){
        const gone = noun === 'skill' ? this.retiredRows.length : 0;
        return it.retired ? { i: i - (n - gone), n: gone } : { i, n: n - gone };
      },
      // The head row: the kit's own, with the GitHub icon after the name (the
      // source peek's convention, as the Comments strip has it).
      harnessHead(it, i, n, noun, tight){
        if (!it) return '';
        const url = it.addr ? this.harnessBlob(it.addr) : it.href, icon = it.addr ? 'ph-github-logo' : 'ph-arrow-square-out';
        return window.linkedSwiper.head({ title: it.name, count: this.harnessPlace(it, i, n, noun) }, i, n, noun, { deck: true, tight, after:
          url ? `<a href="${esc(url)}" target="_blank" rel="noopener"${it.addr ? ` data-peek="${esc(it.addr)}"` : ''} class="shrink-0 text-base-content/40 hover:text-primary" aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ${icon} text-lg"></i></a>` : '' });
      },
      // A group heading inside a card, in the tab's group-label style.
      harnessLabel(text){ return `<h3 class="text-sm font-semibold uppercase tracking-wide text-base-content/50">${esc(text)}</h3>`; },
      // A link to a skill's own card in the Skills tab.
      harnessSkillLink(name, cls = ''){
        const p = new URLSearchParams({ view: 'map', tab: 'skills', skill: name });
        return `<a href="?${esc(p.toString())}" data-harness-skill="${esc(name)}" class="inline-flex items-center gap-1 font-mono text-primary hover:underline ${cls}"><i class="ph ph-sparkle" aria-hidden="true"></i>${esc(name)}</a>`;
      },
      harnessProgramChip(p){
        if (!p) return '';
        // The card is drawn once, often before the program's own icon is read, so the picture is bound,
        // and to the kit itself, since a card full screen stands outside this part.
        const at = JSON.stringify({ repo: p.repo, ref: p.ref, iconFile: p.iconFile, label: p.label }), img = `window.Programs.iconSrc(${esc(at)})`;
        return `<button type="button" data-harness-program="${esc(p.name)}" aria-label="${esc('Open the ' + p.label + ' program')}" class="inline-flex items-center gap-1 text-sm text-base-content/60 hover:text-primary">`
          + `<img x-show="${img}" :src="${img}" alt="" class="size-4"><i x-show="!${img}" class="ph ${esc(p.icon || 'ph-gauge')}" aria-hidden="true"></i>`
          + `<span>${esc(p.label)}</span></button>`;
      },
      skillCardHtml(it){
        const succ = it.successor ? this.peek(it.successor) || '' : '';
        const meta = [
          it.command ? `<code class="text-sm text-base-content/70">${esc(it.command)}</code>` : '',
          ...it.badges.map(b => `<span class="badge badge-sm ${esc(b.tone || '')}"${b.tip ? ` data-title-tip="${esc(b.tip)}"` : ''}>${esc(b.label)}</span>`),
          it.use ? `<span class="inline-flex items-center gap-1.5 text-sm text-base-content/70"${it.use.hint ? ` data-title-tip="${esc(it.use.hint)}"` : ''}><span class="size-3.5 rounded-sm border ${it.band?.tone || ''}" aria-hidden="true"></span>${esc(it.use.label)}</span>` : '',
          it.source ? `<a href="${esc(it.source.href)}" target="_blank" rel="noopener" class="text-sm text-base-content/50 hover:text-primary">${esc(it.source.label)}</a>` : '',
          it.by ? `<span class="text-sm text-base-content/50">${esc(it.by)}</span>` : '',
          it.bundle ? `<a href="${esc(it.bundle)}" class="flex cursor-pointer items-center gap-1 text-sm text-base-content/50 hover:text-primary" data-skill-bundle data-title-tip="Its parts, copies and hooks in the Docs view's Default tab"><i class="ph ph-package"></i>Bundle</a>` : '',
          it.successor ? `<span class="text-sm text-base-content/50">succeeded by <a data-peek="${esc(succ)}" href="${esc(this.harnessBlob(succ))}" target="_blank" rel="noopener" class="font-mono hover:text-primary">${esc(it.successor)}</a></span>` : '',
        ].filter(Boolean).join('');
        return `<div data-harness-card="${esc(it.id)}" class="flex min-w-0 flex-col gap-5">`
          + (meta || it.sub ? `<div class="flex flex-col gap-1">${meta ? `<div class="flex flex-wrap items-center gap-2">${meta}</div>` : ''}${it.sub ? `<p class="text-base text-base-content/70">${esc(it.sub)}</p>` : ''}</div>` : '')
          + (it.process && it.addr ? `<section data-skill-process="${esc(it.name)}" data-diagram="map-skill-process" data-at="skill-process" class="hidden min-w-0 flex-col gap-1.5"></section>` : '')
          + this.harnessDocHtml(it, 'SKILL.md')
          + (it.addr ? '<section data-harness-scripts class="hidden min-w-0 flex-col gap-1.5"></section>' : '')
          + (it.demo ? `<section class="flex flex-col gap-1.5"><div class="flex items-center gap-2">${this.harnessLabel('Page')}`
              + `<span class="min-w-0 truncate text-sm text-base-content/60">${esc(it.demo.title)}</span><span class="grow"></span>`
              + `<a href="${esc(it.demo.app)}" class="flex shrink-0 items-center text-lg text-base-content/50 hover:text-primary" aria-label="Open the page as an app view" data-title-tip="Open the page as an app view"><i class="ph ph-arrow-square-out"></i></a></div>`
              + `<div data-harness-frame="${esc(it.demo.url)}" class="relative h-[32rem] overflow-hidden rounded-lg border border-base-300 bg-base-100"></div></section>` : '')
          + (it.hasOutputs ? `<section class="flex flex-col gap-1.5">${this.harnessLabel('Outputs')}<div data-harness-outputs="${esc(it.name)}" class="flex flex-col gap-1.5"><span class="loading loading-dots loading-sm opacity-30"></span></div></section>` : '')
          + (it.addr ? `<section class="flex flex-col gap-1.5">${this.harnessLabel('Files')}<div data-harness-files class="flex flex-col gap-0.5"><span class="loading loading-dots loading-sm opacity-30"></span></div></section>` : '')
          + '</div>';
      },
      agentCardHtml(it){
        const a = it.agent, p = a ? this.agentProgram(a) : null;
        const pre = (a?.preloads || '').split(';').filter(Boolean);
        const fact = (k, v, cls = '') => `<span class="${cls}"><span class="text-base-content/50">${esc(k)} </span>${v}</span>`;
        // What the list prints whole beside the card is left off the card there.
        const beside = '[[data-harness-root]:not([data-ls-stacked])_&]:hidden';
        const skills = v => v.map(s => this.harnessSkillLink(s.split(':').pop(), 'mr-2')).join('');
        const by = (a?.called_by || '').split(';').filter(Boolean);
        // The three reading tools are the usual limit, so they go by one word;
        // a definition that names none has them all.
        const tools = (a?.tools || '').split(';').filter(Boolean), more = tools.filter(t => !['Read', 'Grep', 'Glob'].includes(t));
        const toolsSaid = !tools.length ? (a?.kind === 'definition' ? 'all' : '') : more.length ? 'read, ' + more.join(', ') : 'read only';
        const facts = [
          it.skill ? fact('in', this.harnessSkillLink(it.skill)) : '',
          pre.length ? fact('preloads', skills(pre)) : '',
          by.length ? fact('called by', skills(by)) : '',
          it.model ? fact('model', `<span class="font-mono">${esc(it.model)}</span>`, beside) : '',
          a?.memory ? fact('memory', `<span class="font-mono">${esc(a.memory)}</span>`) : '',
          toolsSaid ? fact('tools', `<span data-title-tip="${esc(tools.join(', ') || 'No limit in its file')}">${esc(toolsSaid)}</span>`) : '',
          ...this.agentTwins(it).map(t => fact('also in', `<a href="?${esc(new URLSearchParams({ view: 'map', tab: 'agents', agent: t.repo + ':' + t.name }).toString())}" data-harness-agent="${esc(t.repo + ':' + t.name)}" class="inline-flex items-center gap-1 text-primary hover:underline"><i class="ph ph-robot" aria-hidden="true"></i>${esc(t.repo.split('/').pop())}</a>`)),
        ].filter(Boolean).join('');
        return `<div data-harness-card="${esc(it.id)}" data-harness-agent-card class="flex min-w-0 flex-col gap-4">`
          + `<div class="flex flex-col gap-1.5">${p ? `<div>${this.harnessProgramChip(p)}</div>` : ''}`
          + (it.sub ? `<p class="text-base text-base-content/70 ${beside}">${esc(it.sub)}</p>` : '')
          + (facts ? `<div class="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">${facts}</div>` : '') + '</div>'
          + this.harnessDocHtml(it, 'the agent file')
          + '</div>';
      },
      harnessDocHtml(it, what){
        if (it.addr) return '<div data-harness-doc class="min-w-0"><span class="loading loading-dots loading-sm opacity-30"></span></div>';
        return `<p class="text-base text-base-content/50">The app cannot read ${esc(what)} for this one`
          + (it.href ? `; <a href="${esc(it.href)}" target="_blank" rel="noopener" class="link link-primary">open it where it was found</a>` : '') + '.</p>';
      },
      // ── A skill's process ─────────────────────────────────────────────────
      // The skill's Process section as a chain of its named steps, drawn from
      // the flow/1 file node/build/skill-flows.mjs writes for it, so every
      // word is the skill's. A skill with no file (its Process section names
      // no steps, or it has none) shows no section. A tap on a step opens its
      // gloss under the chain and holds the pick in the address (&step=); the
      // head's arrow opens the whole process on the Flow page.
      // PHONE: Diagram.chain wraps the steps into rows that fit the card's
      // width, so the chain shows whole with no sideways scroll at any width.
      skillFlow(file){
        return window.GH.once(SKILL_FLOW, this.hub() + '@' + useRef() + ':' + file, async () => JSON.parse((await this.hubGh().get(file)).text));
      },
      skillFlowHref(file){
        const ref = useRef(), branch = ref && ref !== 'main';
        return '../pages/flow.html' + (branch ? '?use=' + encodeURIComponent(ref) : '') + '#src=' + this.hub() + (branch ? '@' + ref : '') + ':' + file;
      },
      get skillStep(){ return String(window.__app?.mapCtx?.step || ''); },
      skillProcessSvg(flow, width, sel){
        const files = n => window.plural(n, 'file') + ' linked from this step';
        const nodes = flow.steps.map((st, i) => ({ key: st.id, title: (i + 1) + ' ' + st.label, tone: 'plain', tip: st.gloss || st.label,
          mark: st.artifacts?.length ? { n: st.artifacts.length, tip: files(st.artifacts.length) } : null }));
        const c = window.Diagram.chain(nodes, { width, sel });
        return `<svg viewBox="0 0 ${c.w} ${c.h}" class="block w-full h-auto" font-family="inherit" role="group" aria-label="${esc(flow.title + ': the ' + nodes.length + ' steps of its process, in order')}">${c.svg}</svg>`;
      },
      // Text from a flow with its code spans drawn; nothing in it is markup.
      flowText(text){
        return String(text || '').split(/(`[^`]+`)/).map(part => /^`[^`]+`$/.test(part)
          ? `<code class="font-mono text-[0.9em] bg-base-200 rounded px-1 break-words">${esc(part.slice(1, -1))}</code>` : esc(part)).join('');
      },
      skillStepHtml(flow, st){
        const n = flow.steps.indexOf(st) + 1, lines = String(st.more || '').split('\n').filter(Boolean);
        const bullets = lines.filter(l => l.startsWith('- ')), prose = lines.filter(l => !l.startsWith('- '));
        const files = (st.artifacts || []).map(a => {
          const addr = window.SourcePeek?.addr(a.repo || flow.repo || this.hub(), a.repo ? 'main' : useRef(), a.path) || '';
          return `<a href="${esc(addr ? this.harnessBlob(addr) : '#')}" data-peek="${esc(addr)}" target="_blank" rel="noopener" class="flex min-w-0 items-center gap-1.5 text-sm hover:text-primary" data-title-tip="${esc(a.path)}"><i class="ph ${FLOW_KIND[a.kind] || 'ph-file'} text-base-content/50" aria-hidden="true"></i><span class="min-w-0 truncate">${esc(a.label)}</span></a>`;
        }).join('');
        return `<div data-part="detail" data-at="skill-step" class="flex min-w-0 flex-col gap-2 rounded-box border border-base-300 bg-base-100 p-3">`
          + `<div class="flex items-center gap-2"><span class="min-w-0 flex-1 font-semibold">${esc(n + ' ' + st.label)}</span>`
          + `<button type="button" data-skill-step-close class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" aria-label="Close the step" data-title-tip="Close"><i class="ph ph-x text-base"></i></button></div>`
          + (st.gloss ? `<p class="text-base">${this.flowText(st.gloss)}</p>` : '')
          + prose.map(l => `<p class="text-base text-base-content/70">${this.flowText(l)}</p>`).join('')
          + (bullets.length ? `<ul class="list-disc pl-5 text-base text-base-content/70">${bullets.map(l => `<li>${this.flowText(l.slice(2))}</li>`).join('')}</ul>` : '')
          + (files ? `<div class="flex flex-wrap gap-x-4 gap-y-1">${files}</div>` : '')
          + '</div>';
      },
      // Fill, or redraw after a pick, one card's process section.
      async skillProcessFill(host){
        const name = host?.getAttribute('data-skill-process');
        if (!name) return;
        try {
          const row = ((await this.skillFlow(SKILL_FLOWS)).drawn || []).find(d => d.skill === name);
          if (!row) return;
          const flow = await this.skillFlow(row.path);
          if (!window.Diagram) await gh.load('kits/diagram.js');
          if (!host.isConnected) return;
          host.classList.replace('hidden', 'flex');
          const st = flow.steps.find(x => x.id === this.skillStep);
          const width = Math.max(240, Math.floor(host.clientWidth || 340));
          host.innerHTML = `<div class="flex items-center gap-2">${this.harnessLabel('Process')}`
            + `<span class="text-sm text-base-content/50">${flow.steps.length} steps</span><span class="grow"></span>`
            + `<a href="${esc(this.skillFlowHref(row.path))}" class="flex shrink-0 items-center text-lg text-base-content/50 hover:text-primary" aria-label="Open the full process on the Flow page" data-title-tip="Open the full process on the Flow page"><i class="ph ph-arrow-square-out"></i></a></div>`
            + this.skillProcessSvg(flow, width, st?.id || '')
            + (st ? this.skillStepHtml(flow, st) : '');
        } catch (e) {
          if (host.isConnected) { host.classList.replace('hidden', 'flex'); host.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not read the process: ' + window.GH.why(e))}</span>`; }
        }
      },
      // A tap or a key on a step, in the strip's card or the deck's: the pick
      // goes to the address, and every copy of the card redraws from it.
      skillStepPick(id){
        window.__app?.setMapCtx?.({ step: id === this.skillStep ? '' : id });
        for (const host of document.querySelectorAll('[data-skill-process]')) if (!host.classList.contains('hidden')) this.skillProcessFill(host);
      },
      harnessCard(el, it, tab){
        el.innerHTML = tab === 'skills' ? this.skillCardHtml(it) : this.agentCardHtml(it);
        this.tapJob(it.name + ' card', () => this.harnessFill(el, it));
      },
      async harnessFill(el, it){
        const steps = this.skillProcessFill(el.querySelector('[data-skill-process]'));
        const doc = el.querySelector('[data-harness-doc]');
        const a = it.addr ? window.RepoAddress?.parse(it.addr) : null;
        if (doc && a) {
          try {
            const out = await window.SourcePeek.read(it.addr);
            if (out.err) throw new Error(out.err);
            const scratch = document.createElement('div');
            const agent = !!doc.closest('[data-harness-agent-card]'), head = !it.anchor ? window.SourcePeek.splitFrontmatter(out.text) : null;
            const moved = head?.fields.length > 0;
            // Blank lines stand in for the header moved, so a copied line
            // reference still points at the file's own line.
            const text = moved ? '\n'.repeat(out.text.slice(0, out.text.length - head.body.length).split('\n').length - 1) + head.body : out.text;
            await renderDoc(scratch, a.path, text, { repo: a.repo, ref: a.ref || 'main', path: a.path, url: this.harnessBlob(it.addr) });
            this.tapJob(it.name + ' scripts', () => this.scriptGuidesFill(el.querySelector('[data-harness-scripts]'), a, out.text));
            if (doc.isConnected) {
              doc.replaceChildren(...scratch.childNodes);
              if (moved) {
                const body = doc.querySelector('.prose') || doc;
                // A skill opens on its trigger text whole, and its header keeps
                // what neither that nor the card's title has said.
                const about = head.fields.find(f => f.key === 'description')?.value || '';
                const rest = agent ? head.fields : head.fields.filter(f => f.key !== 'description' && !(f.key === 'name' && f.value === it.name));
                body.insertAdjacentHTML('afterbegin', agent ? this.harnessSummonHtml(head.fields, it.sub) : about ? `<p>${esc(about)}</p>` : '');
                if (rest.length) body.insertAdjacentHTML('beforeend', '<h4>File header</h4>' + window.SourcePeek.metaHtml(rest));
              }
              if (it.anchor) this.harnessAnchor(doc, it.anchor);
            }
          } catch (e) {
            if (doc.isConnected) doc.innerHTML = `<span class="text-base text-error font-mono">${esc('Could not read ' + a.path + ': ' + window.GH.why(e))}</span>`;
          }
        }
        const outputs = el.querySelector('[data-harness-outputs]');
        if (outputs) {
          const skillName = outputs.getAttribute('data-harness-outputs');
          try {
            const bundles = await this.harnessSkillOutputs(skillName);
            if (outputs.isConnected) outputs.innerHTML = bundles.length
              ? bundles.map(b => this.harnessOutputRowHtml(b)).join('')
              : '<span class="text-sm text-base-content/50">No output bundles found.</span>';
          } catch (e) {
            if (outputs.isConnected) outputs.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not list outputs: ' + window.GH.why(e))}</span>`;
          }
        }
        const files = el.querySelector('[data-harness-files]');
        if (files && a) {
          try {
            const paths = await this.harnessFiles(a);
            const dir = a.path.replace(/[^/]+$/, '');
            if (files.isConnected) files.innerHTML = paths.length
              ? paths.map(p => {
                  const addr = window.SourcePeek.addr(a.repo, a.ref, p);
                  return `<a href="${esc(this.harnessBlob(addr))}" data-peek="${esc(addr)}" target="_blank" rel="noopener" class="flex items-center gap-2 font-mono text-sm hover:text-primary"><i class="ph ph-file text-base-content/40" aria-hidden="true"></i><span class="min-w-0 truncate">${esc(p.slice(dir.length))}</span></a>`;
                }).join('')
              : '<span class="text-sm text-base-content/50">Nothing beside SKILL.md.</span>';
          } catch (e) {
            if (files.isConnected) files.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not list the folder: ' + window.GH.why(e))}</span>`;
          }
        }
        await steps;
      },
      harnessOutputRowHtml(b){
        const reg = this.registry();
        const href = window.SkillOutputs?.outputHref(b, { registry: reg, hub: this.hub(), ref: useRef() }) || '';
        const entryAddr = b.entryPath ? (window.SourcePeek?.addr(reg, 'main', b.entryPath) || '') : '';
        const entryBlob = entryAddr ? this.harnessBlob(entryAddr) : '';
        const titleHtml = href
          ? `<a href="${esc(href)}" class="min-w-0 truncate font-medium text-sm hover:text-primary">${esc(b.title)}</a>`
          : (entryBlob ? `<a href="${esc(entryBlob)}" data-peek="${esc(entryAddr)}" target="_blank" rel="noopener" class="min-w-0 truncate font-medium text-sm hover:text-primary">${esc(b.title)}</a>` : `<span class="min-w-0 truncate font-medium text-sm">${esc(b.title)}</span>`);
        const badge = b.status && b.status !== 'active' ? `<span class="badge badge-xs badge-ghost shrink-0">${esc(b.status)}</span>` : '';
        const siblings = (b.artifacts || []).filter(a => a.path !== b.entry).slice(0, 4).map(a => {
          const addr = window.SourcePeek?.addr(reg, 'main', a.fullPath) || '';
          const url = addr ? this.harnessBlob(addr) : '';
          return url ? `<a href="${esc(url)}" data-peek="${esc(addr)}" target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary">${esc(a.path)}</a>` : '';
        }).filter(Boolean).join('');
        const folderUrl = window.RepoAddress.github.tree(reg, 'main', b.dir);
        return `<div class="flex flex-col gap-0.5 rounded-md border border-base-300/70 px-2.5 py-1.5">`
          + `<div class="flex items-center gap-2 min-w-0">${titleHtml}${badge}<span class="grow"></span>`
          + `<a href="${esc(folderUrl)}" target="_blank" rel="noopener" class="shrink-0 text-base-content/40 hover:text-primary" data-title-tip="Open folder on GitHub" aria-label="Open folder on GitHub"><i class="ph ph-folder-open text-base"></i></a></div>`
          + `<div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-base-content/50"><span class="font-mono">${esc(b.folder)}</span>${b.error ? `<span class="text-error">${esc('Not read: ' + b.error)}</span>` : ''}${siblings}</div>`
          + `</div>`;
      },
      // The scripts a skill's document links, wherever they live, each with its
      // guide: the <name>-guide.csv beside it, which its --help prints
      // (skills/hooks/script_guide.py). A script with no guide is left out.
      async scriptGuidesFill(host, a, text){
        if (!host) return;
        const dir = a.path.replace(/\/[^/]+$/, ''), at = new Map();
        for (const [, to] of text.matchAll(/\]\(([^)\s#]+\.(?:py|mjs|js|sh))\)/g)) {
          const web = to.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+)$/);
          if (!web && /^[a-z]+:/i.test(to)) continue;
          const repo = web ? web[1] : a.repo, path = web ? web[3] : new URL(to, 'https://x/' + dir + '/').pathname.slice(1);
          at.set(repo + ':' + path, { repo, path, ref: repo === a.repo ? a.ref : web[2] });
        }
        const { got } = await window.GH.readEach([...at.values()], async s => {
          const guide = await window.GH.found(new window.GH({ token: window.TOKEN, repo: s.repo, ref: s.ref || undefined }).get(s.path.replace(/\.\w+$/, '-guide.csv')));
          return guide && { ...s, rows: window.Csv.rows(guide.text) };
        }, { where: 'Map: skills', what: 'script guide' });
        const found = got.filter(Boolean);
        if (!host.isConnected || !found.length) return;
        host.innerHTML = this.harnessLabel('Scripts') + found.map(s => this.scriptGuideHtml(s)).join('');
        host.classList.replace('hidden', 'flex');
      },
      scriptGuideHtml(s){
        const does = s.rows.filter(r => r.name === 'does' && !r.required), commands = does.filter(r => r.command !== '*'), facts = { run: 'Run it', prints: 'Prints', changes: 'Changes', refuses: 'Refuses' };
        const part = (command) => {
          const mine = s.rows.filter(r => r.command === command), args = mine.filter(r => r.required);
          return `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-base">`
            + args.map(r => `<dt class="font-mono text-sm leading-6 ${r.required === 'yes' ? 'font-semibold' : 'text-base-content/60'}">${esc(r.name)}${r.required === 'yes' ? '<span class="text-error" data-title-tip="Required" aria-label="required">*</span>' : ''}</dt><dd>${esc(r.text)}</dd>`).join('')
            + mine.filter(r => facts[r.name] && !r.required).map(r => `<dt class="text-sm leading-6 text-base-content/50">${facts[r.name]}</dt><dd>${esc(r.text)}</dd>`).join('') + '</dl>';
        };
        const addr = s.repo + (s.ref ? '@' + s.ref : '') + ':' + s.path;
        return `<div data-script-guide="${esc(s.path)}" class="flex min-w-0 flex-col gap-2 rounded-lg border border-base-300 p-3">`
          + `<a href="${esc(this.harnessBlob(addr))}" target="_blank" rel="noopener" data-peek="${esc(addr)}" class="self-start font-mono text-primary hover:underline">${esc(s.path.split('/').pop())}</a>`
          + `<p class="text-base">${esc(does.find(r => r.command === '*')?.text || '')}</p>` + part('*')
          + (commands.length ? `<div class="flex flex-col divide-y divide-base-200 border-t border-base-200">` + commands.map(r =>
            `<details data-script-command="${esc(r.command)}" class="group py-1.5"><summary class="flex cursor-pointer list-none items-baseline gap-2"><i class="ph ph-caret-right mt-1 shrink-0 self-start text-base-content/40 group-open:rotate-90" aria-hidden="true"></i><span class="shrink-0 font-mono text-sm font-semibold">${esc(r.command)}</span><span class="min-w-0 text-base text-base-content/70 truncate group-open:whitespace-normal">${esc(r.text)}</span></summary><div class="py-2 pl-6">${part(r.command)}</div></details>`).join('') + '</div>' : '') + '</div>';
      },
      // Private skill-output bundles in web-tools-private/skill-outputs/<skill>/,
      // newest first (capped to 10 folders), cached per skill name.
      harnessSkillOutputs(skill){
        const reg = this.registry();
        return window.GH.once(SKILL_OUTPUTS, reg + ':' + skill, async () => {
          await window.gh?.load?.('kits/skill-outputs.js');
          const SO = window.SkillOutputs;
          if (!SO) return [];
          const gh = new window.GH({ token: window.TOKEN, repo: reg });
          const listed = await gh.req('contents/' + SO.ROOT + '/' + encodeURIComponent(skill));
          const dirs = SO.sortRunDirs((Array.isArray(listed) ? listed : []).filter(e => e.type === 'dir').map(e => e.name)).slice(0, 10);
          const { got, unread } = await window.GH.readEach(dirs, async folder => {
            const base = SO.ROOT + '/' + skill + '/' + folder;
            // A run with no manifest is named by its files.
            const manifest = await window.GH.found(gh.get(base + '/' + SO.MANIFEST));
            if (manifest) return SO.normalizeManifest(manifest.text, { skill, folder });
            const files = (await gh.req('contents/' + base)).filter(e => e.type === 'file').map(e => e.name);
            return SO.normalizeManifest(null, { skill, folder, files });
          }, { where: 'Map: skills', what: 'run' });
          // A run that did not read stands under its folder's name, with why.
          const runs = dirs.map(folder => got.find(b => b.folder === folder) || { ...SO.normalizeManifest(null, { skill, folder }), error: unread.find(u => u.id === folder).error });
          return Object.assign(runs, { unread });
        });
      },
      // The files in a skill's folder beside SKILL.md, two folders deep, read
      // once per address through the contents API.
      harnessFiles(a){
        const dir = a.path.replace(/\/[^/]+$/, ''), key = a.repo + '@' + a.ref + ':' + dir;
        return window.GH.once(HARNESS_FILES, key, async () => {
          const gh = new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref || undefined });
          const q = a.ref ? '?ref=' + encodeURIComponent(a.ref) : '';
          const walk = async (d, depth) => {
            const got = await gh.req('contents/' + d + q);
            const out = [];
            for (const f of Array.isArray(got) ? got : []) {
              if (f.type === 'file') out.push(f.path);
              else if (f.type === 'dir' && depth < 2) out.push(...await walk(f.path, depth + 1));
            }
            return out;
          };
          return (await walk(dir, 0)).filter(p => p !== a.path).sort();
        });
      },
      // An agent file's header repeats the facts line above it, all but when
      // to summon the agent: those sentences of its description lead, unless the
      // card already prints the whole description, and the header closes the text.
      harnessSummonHtml(fields, shown){
        const about = fields.find(f => f.key === 'description')?.value || '';
        const when = about === shown ? '' : about.split(/(?<=\.)\s+/).filter(x => /^(Summon|Use)\b/.test(x)).join(' ');
        // The opening word is the label; a sentence that starts another way ("Summon also") stays whole.
        const said = when.replace(/^(Summon|Use(?: it)?) (?=(when|on|after|before|for|as|to|while)\b)/, '');
        return when ? `<p class="not-prose flex items-baseline gap-2 border-l-2 border-primary/40 pl-3"><span class="text-base-content/50 shrink-0">${said === when ? 'when to call' : 'summon'}</span><span>${esc(said)}</span></p>` : '';
      },
      // An inline reader's place in its skill's text: the block its roster
      // anchor names, tinted and scrolled to the top of the card. The anchor
      // quotes the Markdown, so its marks go; a block that opens with the
      // phrase is preferred to one that holds it.
      harnessAnchor(doc, anchor){
        const flat = t => t.replace(/\s+/g, ' ').trim().toLowerCase();
        const want = flat(anchor.replace(/^#+\s+/, '').replace(/\*\*/g, '').replace(/[.:]$/, ''));
        if (!want) return;
        const blocks = [...doc.querySelectorAll('p, li, h2, h3, h4')];
        const hit = blocks.find(n => flat(n.textContent).startsWith(want)) || blocks.findLast(n => flat(n.textContent).includes(want));
        if (!hit) return;
        hit.classList.add('rounded-sm', 'bg-primary/10');
        let sc = hit.parentElement;
        while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
        if (sc) requestAnimationFrame(() => { sc.scrollTop += hit.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12; });
      },
      // A skill's page runs in the card in view only, as the Components
      // card's Live pane does: the strip keeps neighbours built, and a page
      // per neighbour is too many. With the deck open, its copy is the one.
      harnessFrames(){
        const boxes = [...document.querySelectorAll('[data-harness-frame]')];
        const deck = boxes.some(b => !b.closest('[data-harness-root]'));
        for (const box of boxes) {
          const live = box.closest('[data-harness-card]')?.dataset.harnessCard === this.skillSel
            && (!deck || !box.closest('[data-harness-root]'));
          const f = box.querySelector('iframe');
          if (live && !f) box.innerHTML = `<iframe src="${esc(box.dataset.harnessFrame)}" title="The skill's page, running" class="absolute inset-0 h-full w-full border-0 bg-base-100"></iframe>`;
          else if (!live && f) box.innerHTML = '';
        }
      },
      queueHarnessFrames(){
        clearTimeout(this._harnessFrames);
        this._harnessFrames = setTimeout(() => this.harnessFrames(), 250);
      },
      async harnessMount(root, tab){
        const skills = tab === 'skills', sel = skills ? 'skillSel' : 'agentSel', noun = skills ? 'skill' : 'agent';
        const rows = () => (skills ? this.skillItems : this.agentItems).filter(it => !it.label);
        this.harnessClicks();
        let was = this[sel];
        await this.strip(root, { sel, rows, floor: 360, name: it => ({ title: it.name }),
          head: ({ i, n, tight }) => this.harnessHead(rows()[i], i, n, noun, tight),
          card: (it, el) => this.harnessCard(el, it, tab), decked: () => this.queueHarnessFrames(),
          picked: id => {
            // The address names the pick, so a reload or a shared link opens
            // on it. Marked as shown first, so revealMapItem does not clear
            // the reader's filters for a pick made inside them.
            const it = rows().find(x => x.id === id), moved = was !== id;
            was = id;
            if (it) { this._itemShown = tab + '|' + id; window.__app?.setMapCtx?.({ [noun]: it.ctx, ...(skills && moved ? { step: '' } : {}) }); }
            this.queueHarnessFrames();
          },
          noun, splitter: 'map-' + tab, listMax: skills ? 'max-h-[min(30dvh,14rem)] max-sm:max-h-[min(20dvh,10.5rem)]' : 'max-h-[min(30dvh,14rem)]', deck: { title: skills ? 'Skills' : 'Agents', icon: skills ? 'ph-sparkle' : 'ph-robot' } });
        this.queueHarnessFrames();
      },
      // The cards are drawn as HTML, in the strip and in the deck, so their
      // in-app links are caught once, on the document: a preloaded skill opens
      // that skill's card in the Skills tab, a program chip its program, and an
      // agent another repository also holds that agent's row.
      harnessClicks(){
        if (this._harnessEnd) return;
        this._harnessEnd = new AbortController();
        const { signal } = this._harnessEnd;
        const stepAt = e => {
          const host = e.target.closest?.('[data-skill-process]');
          if (!host) return null;
          if (e.target.closest('[data-skill-step-close]')) return this.skillStep;
          return window.Diagram?.keyAt(e) || null;
        };
        document.addEventListener('keydown', e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          const id = e.target.closest?.('[data-skill-process]') && window.Diagram?.keyAt(e);
          if (id) { e.preventDefault(); this.skillStepPick(id); }
        }, { signal });
        document.addEventListener('click', e => {
          const step = stepAt(e);
          if (step) return this.skillStepPick(step);
          const sk = e.target.closest?.('[data-harness-skill]');
          const pg = !sk && e.target.closest?.('[data-harness-program]');
          const bu = !sk && !pg && e.target.closest?.('[data-skill-bundle]');
          const ag = !sk && !pg && !bu && e.target.closest?.('[data-harness-agent]');
          if (!sk && !pg && !bu && !ag) return;
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          if (bu && !window.__app?.goDocs) return;
          e.preventDefault();
          for (const root of document.querySelectorAll('[data-harness-root]')) this.stripAt(root)?.closeDeck();
          if (bu) return window.__app.goDocs('default');
          if (ag) return window.__app?.goMapItem?.('agents', ag.dataset.harnessAgent);
          if (sk) return window.__app?.goMapItem?.('skills', sk.dataset.harnessSkill);
          const p = this.programRows.find(r => r.name === pg.dataset.harnessProgram);
          if (p) this.openProgram(p);
        }, { signal });
      },

      // ── The two axes ──────────────────────────────────────────────────────
      // Set and subject filter the same rows, and each counts under the other
      // and the search box, so either strip says where the matches are before
      // the reader opens one. A value at nought dims rather than disappearing:
      // a strip that reflows is a moving target to tap at.
      //
      // `group` is the authored subject axis: skills/manifest.csv for Yours,
      // docs/upstream-skills.csv for third parties. The estate declares none
      // yet, so its skills sit under Unsorted until a repo declares them.
      skillGroup: '',
      // The subjects, their order, labels and glosses are docs/vocabularies.csv's
      // rows. The order is a reading order: what a skill acts on, from the text
      // to the file to the page, then the two platforms, then the session. A
      // skill whose subject has no row stands under Unsorted.
      get skillGroupOrder(){ return (this.propsReg?.vocab || []).filter(x => x.registry === 'skills' && x.property === 'group').map(x => x.value); },
      skillGroupOf(r, order = this.skillGroupOrder){ return order.includes(r.group) ? r.group : NO_GROUP; },
      skillGroupVocab(value, field){
        if (value === NO_GROUP) return field === 'label' ? 'Unsorted' : 'no subject declared yet; a repo declares its own';
        return this.vocabOf('skills', 'group', value, field);
      },
      get skillSetOrder(){ return ['all', 'yours', 'estate', 'outside']; },
      showSkillSet(key){ return this.skillSet === 'all' || this.skillSet === key; },
      skillSetLabel(key){
        return { all: 'All', yours: 'Yours', estate: 'Estate', outside: 'Third-party' }[key] || key;
      },
      // One line per set, carrying the rule rather than the history: what
      // installs it, and what that costs.
      skillSetGloss(key){
        return {
          all: 'Every skill the estate holds or follows: yours, the ones other repos commit, and third parties. A greyed name is one no session loads.',
          yours: 'Created or adapted here, one folder each under skills/. The portable plugin installs every one in every session as /portable:<name>; a session without the plugin fetches one with /load-skill.',
          estate: 'What a repo committed under its own .claude/skills/, declared in its own manifest and collected by the crawl. The hub aggregates; it does not go reading trees.',
          outside: 'Written elsewhere. A referenced skill is supplied by the host and linked at a pinned commit; portable installs none of these.',
        }[key] || '';
      },
      get skillSetCounts(){
        return this.skillSetOrder.map(key => ({
          key, label: this.skillSetLabel(key), gloss: this.skillSetGloss(key),
          n: this.skillRowsAll.filter(r => this.skillHit(r, { set: key })).length,
        }));
      },
      // The headline: what the search and both axes found, over what the
      // selected set holds. Retired skills are not counted: they are a record,
      // and their group carries its own number.
      get skillTally(){
        return { shown: this.skillShown.length,
                 total: this.skillRowsAll.filter(r => this.skillSet === 'all' || r.set === this.skillSet).length };
      },
      // Sections by subject, in the reading order, then Unsorted; within one,
      // the skills most sessions invoked first, then those the default skill
      // reads, then by name, and last those no session loads.
      get skillSections(){ return this.skillSectionsOf(this.skillShown); },
      skillSectionsOf(shown){
        const at = s => { const k = this.skillBand(s)?.k; return k === 'off' ? 2 : k === 'never' ? 1 : 0; };
        const n = s => this.skillUse(s.name)?.sessions || 0;
        const rows = shown.slice().sort((a, b) => at(a) - at(b) || n(b) - n(a) || a.name.localeCompare(b.name));
        const order = this.skillGroupOrder, by = new Map([...order, NO_GROUP].map(g => [g, []]));
        for (const r of rows) by.get(this.skillGroupOf(r, order)).push(r);
        return [...by]
          .filter(([, rows]) => rows.length)
          .map(([g, rows]) => ({ key: g, label: this.skillGroupVocab(g, 'label'), gloss: this.skillGroupVocab(g, 'gloss'), rows }));
      },
    };
  });
}
if (window.Alpine?.data) registerMapSkills();
else document.addEventListener('alpine:init', registerMapSkills);
(window.__mapParts = window.__mapParts || {}).skills = true;
