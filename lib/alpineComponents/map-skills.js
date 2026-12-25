// map-skills.js: the Map's Skills and Agents tabs (map.js, MAP_PARTS), in a file of their own.
// The skills and agents a session can use, in sets by where each comes from, with
// a card for the one picked. They share the strip, its cards and the usage counts.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapSkills() {
  Alpine.data('mapSkills', function () {
    const {
      useRef, SET_MANIFEST, AGENTS_MANIFEST, SKILLS_MANIFEST, SKILL_ARCHIVE, esc, renderDoc, tally,
      mapPillStrip, treeOpener, mapToolbar, PAGES_CATALOG, mapChip, mapChipOn, mapChipOff, mapChipNone,
      squareRows, swatch, sk,
    } = window.MapUi;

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
    // Skills and Agents: one list and detail strip each, drawn by the shared
    // harness helper (harnessMount). The folder listings are kept per address.
    const HARNESS_SWIPER = new WeakMap(), HARNESS_DECK = new WeakMap(), HARNESS_FILES = new Map(), SKILL_OUTPUTS = new Map();
    // A skill's process as a flow/1 file (data/skill-flows/, written from the
    // skills' Process sections by node/build/skill-flows.mjs): the index of
    // the skills drawn, and each flow read, kept per address.
    const SKILL_FLOWS = 'data/skill-flows/index.json', SKILL_FLOW = new Map();
    // A flow artifact's kind as its glyph, the kinds pages/flow.html names.
    const FLOW_KIND = { script: 'ph-code', skill: 'ph-book-open-text', agent: 'ph-robot', data: 'ph-table', doc: 'ph-file-text', record: 'ph-archive', page: 'ph-browser' };

    return {
      init() { this.partOpened('skills', this); },
      tabAbout() {
        return this.mapTab === 'skills' ? { notes: [this.skillSetGloss(this.skillSet)] } : null;
      },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'agents':
            P.push(this.loadAgentsReg()); P.push(this.loadEstateAgents()); P.push(this.loadWorkDeclarations()); break;
          // The plugin set reads Distribution's manifest. load() fetches it on
          // mount, so this is the cold-deep-link case, and loadManifest has no guard
          // of its own.
          case 'skills':
            P.push(this.loadSkillsReg()); P.push(this.loadEstateSkills()); P.push(this.loadUpstreams()); P.push(this.loadSkillExtras());
            if (!this.manifest) P.push(this.loadManifest());
            // Invocation counts ride the sessions cache the Context tab's usage
            // reads (map.js, Readership), so both share its one fetch.
            P.push(this.loadDocReads()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add, config, rows }) {
        switch (this.mapTab) {
          case 'skills':
            if (this.showSkillSet('yours')) {
              add(SKILLS_MANIFEST, 'Skill roster'); add(SET_MANIFEST, 'Plugin roster');
              add(SKILL_ARCHIVE, 'Retired skills'); add(PAGES_CATALOG, 'Skill pages', 'Its skill-demos rows');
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
               The one registry whose absence was mistaken for coverage: the
               plugin's 16 and a DISJOINT library of 35, so "the plugin section
               covers skills" was true of a set it does not contain.

               THREE SETS ON ONE AXIS since 2026-08-28, where the tab used to be
               the library, then the estate stacked under it, then a paragraph
               saying a third set lived on another tab. The sets differ in how a
               skill arrives (installed and auto-firing, loaded on request, or
               one repo's own), which decides what having one costs, so it is a
               control carrying a gloss rather than prose describing a layout.
               The search runs across all three whatever is selected, because a
               reader asking "is there a skill for X" does not care which set
               answers. Matching is on the name and the trigger description, the
               words of the task rather than the slug. -->
          <section x-show="mapTab==='skills'" x-effect="skillPickKey; revealMapItem('skills')">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Skills by name or trigger text"
                           data-find-input x-model="skillQ" data-find-noun="skill" :data-find-count="skillTally.shown">
                  </label>
                  ${tally('skill', 'skillTally.shown', 'skillTally.total')}`, '',
              lensSwitch("[{ k: 'cards', n: 'Cards', i: 'ph-cards' }, { k: 'weeks', n: 'By week', i: 'ph-grid-four' }]", 'skillLens', 'skillLens = l.k', 'Show skills as', 'skill-lens'))}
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
                <div class="${mapPillStrip} items-center gap-1.5 mb-2" data-at="skill-source" data-slot="frame:count-chips">
                  <span class="shrink-0 w-16 text-sm text-base-content/60">Source</span>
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
                     x-text="hasToken() ? 'Loading the sessions cache…' : 'Sign in to see when each skill was invoked, from the sessions cache in web-tools-private.'"></p>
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
                        <img x-show="!it.label && agentIcons[it.id]" :src="agentIcons[it.id] || ''" alt="" class="size-7 flex-none">
                        <div x-show="!it.label" class="min-w-0 flex-1">
                          <div class="flex items-baseline gap-2">
                            <span class="min-w-0 truncate font-mono text-base font-medium" x-text="it.name"></span>
                            <span x-show="it.model" class="flex-none text-sm text-base-content/50" x-text="it.model"></span>
                          </div>
                          <div x-show="it.sub" class="line-clamp-2 text-sm text-base-content/60" x-text="it.sub"></div>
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

      // A week's label carries its month only where the month changes, so a
      // run of narrow columns reads "Sep 7  14  21  28  Oct 5".
      weekLabel(week, prev){
        const d = new Date(week + 'T00:00:00Z');
        const day = d.getUTCDate(), mon = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        return !prev || prev.slice(5, 7) !== week.slice(5, 7) ? mon + ' ' + day : String(day);
      },
      // The Agents tab still matches agents to programs through their watched paths.
      get programRows(){ return window.Programs?.rows(this.shownWorkSources) || []; },
      // A program's icon, read at the revision its declaration came from, so a
      // branch that adds or moves a mark shows it; the shell's project icons
      // read at the browsed revision, which a render of a branch leaves at main.
      programImg(p){ return window.Programs?.iconSrc(p) || ''; },
      // ── Skills by week ───────────────────────────────────────────────────
      // Per Monday week, the recorded sessions that started in it and, per
      // skill, how many of them invoked it, moved from the cache's rows. The
      // cache keeps its newest rows by last activity, so the weeks up to the
      // newest record it left out are partly covered; so is the week running.
      skillLens: 'cards',
      skillWeekSort: 'total',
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
      skillUse(name){ return this.skillUses?.[String(name || '').split(':').pop()] || null; },
      // The use beside a skill's square on its card, with what it was counted
      // over: the cache keeps its newest sessions, so a skill missing from it
      // may have been invoked earlier. Blank when the cache is unread.
      skillUseLabel(name){
        if (!this.skillUses) return '';
        return (this.skillUse(name)?.sessions || 0) + ' of the latest ' + this.docReadsSessions + ' sessions';
      },
      skillUseHint(name){
        if (!this.skillUses) return '';
        const u = this.skillUse(name);
        if (!u) return 'No call in the latest ' + this.docReadsSessions
          + ' recorded sessions. Counts the Skill tool call, so a skill whose file was '
          + 'merely opened does not appear here and one that fired does.';
        return 'Invoked in ' + u.sessions + ' of the latest ' + this.docReadsSessions
          + ' recorded sessions (' + u.count + (u.count === 1 ? ' call' : ' calls')
          + '), last ' + (u.last || '').slice(0, 10)
          + '. Counts the Skill tool call, not a read of the file: a skill is loaded by the '
          + 'harness on invocation and never passes through a file tool. A plugin skill and '
          + 'its local twin (portable:tend, tend) count as one.';
      },
      // ── Outside skills ────────────────────────────────────────────────────
      // Public, so it renders without a token. Matching runs on the id and the
      // rationale, the words a reader would search with.
      upstreams: null,
      async loadUpstreams(){
        if (this.upstreams) return;
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(UPSTREAM_SKILLS)).text;
          window.SourcePeek?.seed(this.peek(UPSTREAM_SKILLS), raw);
          this.upstreams = window.Csv.rows(raw);
        } catch (e) { this.upstreams = []; }
      },
      // A vendored or adapted copy ships in skills/, so it is one of Yours and
      // carries its origin there as a Source link; counting it here too would
      // be the double count the Yours set exists to end.
      shippedHere(r){ return r.status === 'adapted' || r.status === 'vendored'; },
      upstreamVocab(value, field){
        const row = (this.propsReg?.vocab || []).find(
          x => x.registry === 'upstream-skills' && x.property === 'status' && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
      },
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
      agentIcons: {},
      estateAgents: null,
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
      async loadAgentsReg(){
        if (this.agentsReg || this.agentsLoading) return;
        this.agentsLoading = true;
        this.agentsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(AGENTS_MANIFEST)).text;
          const rows = window.Csv.rows(raw);
          if (!rows.length) throw new Error('no agent roster');
          window.SourcePeek?.seed(this.peek(AGENTS_MANIFEST), raw);
          this.agentsReg = rows;
          // Icons arrive after the cards, the way the shell's project icons
          // do: a glyph stands in until each SVG is read, and a failed read
          // leaves the glyph rather than holding the roster back.
          rows.filter(a => a.icon).forEach(a => gh.get(a.icon)
            .then(j => { this.agentIcons = { ...this.agentIcons,
              [a.id]: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(j.text) }; })
            .catch(() => {}));
        } catch (e) {
          this.agentsErr = 'Agents load failed: ' + (e?.message || e);
        } finally { this.agentsLoading = false; }
      },
      // Token-gated and silent on failure, as the estate skills are: the
      // roster is public and renders without a token, minus this set.
      async loadEstateAgents(){
        if (this.estateAgents || !this.hasToken()) return;
        try {
          const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const cache = JSON.parse((await reg.get(path)).text);
          const groups = [];
          for (const [repo, e] of Object.entries(cache?.repos || {})) {
            if (repo === this.hub()) continue;   // the hub's own are the roster
            const raw = e?.config?.agents || [];
            if (!Array.isArray(raw) || !raw.length) continue;
            const agents = raw
              .map(a => (typeof a === 'string' ? { name: a } : a))
              .filter(a => a && a.name)
              .map(a => ({ name: String(a.name), repo, about: '', model: '' }))
              .sort((a, b) => a.name.localeCompare(b.name));
            if (agents.length) groups.push({ repo, short: repo.split('/').pop(), agents });
          }
          groups.sort((a, b) => a.short.localeCompare(b.short));
          this.estateAgents = groups;
          // What each does and its model are in its own file's header, which
          // the crawl does not carry. A row shows its name until they arrive.
          await Promise.all(this.estateAgents.flatMap(g => g.agents).map(async a => {
            const out = await window.SourcePeek?.read(this.estateAgentAddr(a)).catch(() => null);
            for (const f of out?.text ? window.SourcePeek.splitFrontmatter(out.text).fields : []) {
              if (f.key === 'description') a.about = f.value;
              if (f.key === 'model') a.model = f.value;
            }
          }));
        } catch { this.estateAgents = null; }
      },
      // An agent's program is the program whose `watches` covers the agent's
      // file in the hub, wherever the program is declared: its definition, or
      // for an inline reader the skill that spawns it. Derived, not recorded,
      // since a file is listed by one program.
      agentProgram(a){
        return this.programRows.find(p => window.RepoAddress.watching(p.watches, this.hub(), a.path)) || null;
      },
      agentHit(...vals){
        const q = this.agentQ.trim().toLowerCase();
        return !q || vals.some(v => String(v || '').toLowerCase().includes(q));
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
          const sw = root && HARNESS_SWIPER.get(root);
          if (sw) { sw.mount(); sw.show(key); }
        }));
      },

      // ── The estate's own skills ───────────────────────────────────────────
      // The library above is the hub's. This is every OTHER repo's committed
      // .claude/skills/, read from the same crawled config cache the Repos
      // cards use, so the tab answers "is there a skill for this?" across the
      // estate rather than across one folder. Fifteen of them existed with no
      // surface anywhere until 2026-08-20, home's ten among them.
      //
      // Token-gated and silent on failure, like the readership (map.js): the
      // library is public and must render for a reader with no token, minus
      // this section. A repo that declares nothing contributes no group, which
      // is the ordinary case rather than a gap.
      estateSkills: null,
      async loadEstateSkills(){
        if (this.estateSkills || !this.hasToken()) return;
        try {
          const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const cache = JSON.parse((await reg.get(path)).text);
          const groups = [];
          for (const [repo, e] of Object.entries(cache?.repos || {})) {
            if (repo === this.hub()) continue;   // the hub's own set IS the plugin
            const raw = e?.align?.skills || e?.config?.skills || [];
            if (!Array.isArray(raw) || !raw.length) continue;
            const skills = raw
              .map(s => (typeof s === 'string' ? { name: s } : s))
              .filter(s => s && s.name)
              .map(s => ({ name: String(s.name),
                           origin: s.origin === 'forked' ? 'forked' : 'local', repo }))
              .sort((a, b) => a.name.localeCompare(b.name));
            if (skills.length) groups.push({ repo, short: repo.split('/').pop(), skills });
          }
          groups.sort((a, b) => a.short.localeCompare(b.short));
          this.estateSkills = groups;
        } catch { this.estateSkills = null; }
      },
      // ── One row per skill, from three sources ─────────────────────────────
      // Until 2026-10-13 each set rendered its own way because each source
      // carries different fields: Yours as cards, the estate as name chips
      // under their repo, third parties as status cards. They now share one
      // card, and the differences ride on it as badges. A dashed square is one no
      // session loads (a retired skill, or a third party only watched, held or
      // declined); a solid one is a skill some session can reach.
      //
      // Yours joins skills/manifest.csv (name, subject, trigger text) to
      // docs/portable.csv (the command a session types).
      // Until 2026-10-12 those were two sets, Your plugin and Your skills, of
      // the same 55 skills, counted twice under All.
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
      get skillRowsAll(){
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
          where: r.pinned ? '@' + r.pinned : '',
          badges: [{ label: this.upstreamVocab(r.status, 'label'),
                     tone: ['vendored', 'referenced'].includes(r.status) ? 'badge-primary badge-outline' : 'badge-ghost',
                     tip: this.upstreamVocab(r.status, 'gloss') }],
          text: [r.id, r.author, r.rationale].join(' '),
        });
        return rows;
      },
      skillHit(r, { set = this.skillSet, group = this.skillGroup } = {}){
        const q = this.skillQ.trim().toLowerCase();
        return (set === 'all' || r.set === set)
            && (!group || (group === NO_GROUP ? !r.group : r.group === group))
            && (!q || r.text.toLowerCase().includes(q));
      },
      get skillShown(){ return this.skillRowsAll.filter(r => this.skillHit(r)); },
      // ── Retired skills, and the demos ─────────────────────────────────────
      // Two small reads, each optional: a failed fetch leaves the Retired group
      // and the demo badges off rather than taking the tab down with it.
      skillExtras: null,
      async loadSkillExtras(){
        if (this.skillExtras) return;
        await window.gh?.load?.('kits/skill-outputs.js').catch(() => {});
        const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
        const read = p => gh.get(p).then(r => r.text).catch(() => '');
        const listOutputSkills = async () => {
          if (!this.hasToken()) return new Set();
          try {
            const pgh = new window.GH({ token: window.TOKEN, repo: this.registry() });
            const root = window.SkillOutputs?.ROOT || 'skill-outputs';
            const entries = await pgh.req('contents/' + root);
            const names = (Array.isArray(entries) ? entries : [])
              .filter(e => e.type === 'dir' && e.name && !e.name.startsWith('.'))
              .map(e => e.name);
            return new Set(names);
          } catch {
            return new Set();
          }
        };
        const [archive, pages, outputSkills, loader] = await Promise.all([read(SKILL_ARCHIVE), read(PAGES_CATALOG), listOutputSkills(), read('skills/default/SKILL.md')]);
        if (archive) window.SourcePeek?.seed(this.peek(SKILL_ARCHIVE), archive);
        const demos = {};
        for (const r of pages ? window.Csv.rows(pages) : [])
          if (r.top === 'skill-demos') demos[r.label] = r.title;
        this.skillExtras = { retired: archive ? window.Csv.rows(archive) : [], demos, outputSkills,
          // The skills whose files the default skill reads beside its own.
          carried: new Set([...loader.matchAll(/\.\.\/([\w-]+)\/SKILL\.md/g)].map(m => m[1])) };
      },
      // A retired skill has no subject and belongs to Yours, so a subject chip
      // or another set leaves the group out rather than pretending it matched.
      get retiredRows(){
        if (this.skillGroup || !this.showSkillSet('yours')) return [];
        const q = this.skillQ.trim().toLowerCase();
        const rows = this.skillExtras?.retired || [];
        return q ? rows.filter(r => (r.name + ' ' + r.reason).toLowerCase().includes(q)) : rows;
      },
      skillDemo(name){ return this.skillExtras?.demos?.[name] || ''; },
      skillHasOutputs(name){ return Boolean(this.skillExtras?.outputSkills?.has(name)); },
      skillDemoPath(name){ return 'skills/' + name + '/demo.html'; },
      // An app view, the same door a kit demo opens through (kitDemoHref).
      skillDemoHref(name){
        const p = new URLSearchParams({ view: 'app', appRepo: this.hub(), appPath: this.skillDemoPath(name), appLabel: name });
        const ref = useRef();
        if (ref && ref !== 'main') p.set('appRef', ref);
        return '?' + p.toString();
      },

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
                 source: s.source ? { label: 'Source: ' + s.source.author, href: this.upstreamHref(s.source) } : null,
                 band: this.skillBand(s), uses: this.skillUse(s.name)?.sessions || 0,
                 use: s.set === 'yours' && this.skillUseLabel(s.name)
                   ? { label: this.skillUseLabel(s.name), hint: this.skillUseHint(s.name) } : null,
                 demo: demo ? { title: demo, url: this.componentDemoUrl({ path: this.skillDemoPath(s.name) }), app: this.skillDemoHref(s.name) } : null,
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
        // Not a count of calls: read by the default skill, and no session loads it.
        { k: 'carried', n: 'read with default', tone: 'bg-[color-mix(in_oklab,var(--color-accent)_40%,var(--color-base-100))] border-accent' },
        { k: 'off', n: 'not loadable', tone: 'bg-base-100 border-dashed border-base-content/40' },
      ],
      skillBand(s){
        const of = k => this.SKILL_USE.find(b => b.k === k), n = this.skillUse(s.name)?.sessions || 0;
        if (!s.loaded) return of('off');
        if (!this.skillUses) return null;
        if (!n && s.set === 'yours' && this.skillExtras?.carried?.has(s.name)) return of('carried');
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
        return squareRows({ rows, label: 'Skills by subject, each toned by the recorded sessions that invoked it',
          legend: known ? '<span class="text-base-content/60">sessions that invoked it, of the latest ' + this.docReadsSessions + '</span>'
              + this.SKILL_USE.filter(b => counts[b.k] || b.min != null).map(b => swatch('border ' + b.tone, b.n, counts[b.k] || 0)).join('')
            : '<span class="text-base-content/60">use needs a token</span>' });
      },
      skillsUseTap(e){
        const row = e.target.closest?.('[data-pick]')?.getAttribute('data-pick');
        if (row) { this.skillGroup = this.skillGroup === row ? '' : row; return; }
        const el = e.target.closest?.('[data-node]'), s = this.skillRowsAll.find(r => r.key === el?.getAttribute('data-node'));
        if (!s) return;
        const u = this.skillUse(s.name);
        this.showNodeTip(el, { key: 'skill:' + s.key, title: s.name, icon: 'ph-lightning', go: 'Show its card',
          lines: [!this.skillUses ? '' : u ? 'Invoked in ' + u.sessions + ' of the latest ' + this.docReadsSessions + ' sessions, last ' + (u.last || '').slice(0, 10)
            : this.skillBand(s)?.k === 'carried' ? 'Read with the default skill' : 'Not invoked in the latest ' + this.docReadsSessions + ' sessions', s.summary || ''].filter(Boolean),
          run: () => { this.skillLens = 'cards';
            this.$nextTick(() => { const row = this.$root.querySelector('[data-harness-root="skills"] [data-row="' + CSS.escape(s.key) + '"]');
              row?.click(); row?.closest('[data-harness-root]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); } });
      },
      get skillItems(){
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
        const base = window.linkedSwiper.head({ title: it.name, count: this.harnessPlace(it, i, n, noun) }, i, n, noun, { deck: true, tight });
        const cut = base.indexOf('</h2>') + 5, url = it.addr ? this.harnessBlob(it.addr) : it.href;
        const icon = it.addr ? 'ph-github-logo' : 'ph-arrow-square-out';
        return '<div class="flex min-w-0 flex-1 items-center gap-2">' + base.slice(0, cut).replace('min-w-0 flex-1 truncate', 'min-w-0 truncate')
          + (url ? `<a href="${esc(url)}" target="_blank" rel="noopener"${it.addr ? ` data-peek="${esc(it.addr)}"` : ''} class="shrink-0 text-base-content/40 hover:text-primary" aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ${icon} text-lg"></i></a>` : '')
          + '</div>' + base.slice(cut);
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
        const img = this.programImg(p);
        return `<button type="button" data-harness-program="${esc(p.name)}" aria-label="${esc('Open the ' + p.label + ' program')}" class="inline-flex items-center gap-1 text-sm text-base-content/60 hover:text-primary">`
          + (img ? `<img src="${esc(img)}" alt="" class="size-4">` : `<i class="ph ${esc(p.icon || 'ph-gauge')}" aria-hidden="true"></i>`)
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
        const fact = (k, v) => `<span><span class="text-base-content/50">${esc(k)} </span>${v}</span>`;
        const facts = [
          it.skill ? fact('in', this.harnessSkillLink(it.skill)) : '',
          pre.length ? fact('preloads', pre.map(s => this.harnessSkillLink(s.split(':').pop(), 'mr-2')).join('')) : '',
          it.model ? fact('model', `<span class="font-mono">${esc(it.model)}</span>`) : '',
          a?.memory ? fact('memory', `<span class="font-mono">${esc(a.memory)}</span>`) : '',
          a?.tools ? fact('tools', `<span class="font-mono">${esc(a.tools.split(';').join(', '))}</span>`) : '',
          ...this.agentTwins(it).map(t => fact('also in', `<a href="?${esc(new URLSearchParams({ view: 'map', tab: 'agents', agent: t.repo + ':' + t.name }).toString())}" data-harness-agent="${esc(t.repo + ':' + t.name)}" class="inline-flex items-center gap-1 text-primary hover:underline"><i class="ph ph-robot" aria-hidden="true"></i>${esc(t.repo.split('/').pop())}</a>`)),
        ].filter(Boolean).join('');
        return `<div data-harness-card="${esc(it.id)}" data-harness-agent-card class="flex min-w-0 flex-col gap-4">`
          + `<div class="flex flex-col gap-1.5">${p ? `<div>${this.harnessProgramChip(p)}</div>` : ''}`
          + (it.sub ? `<p class="text-base text-base-content/70">${esc(it.sub)}</p>` : '')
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
        const ref = useRef(), key = this.hub() + '@' + ref + ':' + file;
        if (!SKILL_FLOW.has(key)) SKILL_FLOW.set(key, new window.GH({ token: window.TOKEN, repo: this.hub(), ref }).get(file)
          .then(r => JSON.parse(r.text)).catch(e => { SKILL_FLOW.delete(key); throw e; }));
        return SKILL_FLOW.get(key);
      },
      skillFlowHref(file){
        const ref = useRef(), branch = ref && ref !== 'main';
        return '../pages/flow.html' + (branch ? '?use=' + encodeURIComponent(ref) : '') + '#src=' + this.hub() + (branch ? '@' + ref : '') + ':' + file;
      },
      get skillStep(){ return String(window.__app?.mapCtx?.step || ''); },
      skillProcessSvg(flow, width, sel){
        const files = n => n + (n === 1 ? ' file' : ' files') + ' linked from this step';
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
          if (host.isConnected) { host.classList.replace('hidden', 'flex'); host.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not read the process: ' + (e?.message || e))}</span>`; }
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
        this.harnessFill(el, it);
      },
      async harnessFill(el, it){
        this.skillProcessFill(el.querySelector('[data-skill-process]'));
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
            if (doc.isConnected) doc.innerHTML = `<span class="text-base text-error font-mono">${esc('Could not read ' + a.path + ': ' + (e?.message || e))}</span>`;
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
            if (outputs.isConnected) outputs.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not list outputs: ' + (e?.message || e))}</span>`;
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
            if (files.isConnected) files.innerHTML = `<span class="text-sm text-error font-mono">${esc('Could not list the folder: ' + (e?.message || e))}</span>`;
          }
        }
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
          + `<div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-base-content/50"><span class="font-mono">${esc(b.folder)}</span>${siblings}</div>`
          + `</div>`;
      },
      // Private skill-output bundles in web-tools-private/skill-outputs/<skill>/,
      // newest first (capped to 10 folders), cached per skill name.
      harnessSkillOutputs(skill){
        const reg = this.registry(), key = reg + ':' + skill;
        if (!SKILL_OUTPUTS.has(key)) SKILL_OUTPUTS.set(key, (async () => {
          await window.gh?.load?.('kits/skill-outputs.js');
          const SO = window.SkillOutputs;
          if (!SO) return [];
          const gh = new window.GH({ token: window.TOKEN, repo: reg });
          const listed = await gh.req('contents/' + SO.ROOT + '/' + encodeURIComponent(skill));
          const dirs = SO.sortRunDirs((Array.isArray(listed) ? listed : []).filter(e => e.type === 'dir').map(e => e.name)).slice(0, 10);
          return Promise.all(dirs.map(async folder => {
            const base = SO.ROOT + '/' + skill + '/' + folder;
            try {
              const raw = await gh.get(base + '/' + SO.MANIFEST).then(r => r.text);
              return SO.normalizeManifest(raw, { skill, folder });
            } catch {
              const entries = await gh.req('contents/' + base).catch(() => []);
              const files = (Array.isArray(entries) ? entries : []).filter(e => e.type === 'file').map(e => e.name);
              return SO.normalizeManifest(null, { skill, folder, files });
            }
          }));
        })().catch(e => { SKILL_OUTPUTS.delete(key); throw e; }));
        return SKILL_OUTPUTS.get(key);
      },
      // The files in a skill's folder beside SKILL.md, two folders deep, read
      // once per address through the contents API.
      harnessFiles(a){
        const dir = a.path.replace(/\/[^/]+$/, ''), key = a.repo + '@' + a.ref + ':' + dir;
        if (!HARNESS_FILES.has(key)) HARNESS_FILES.set(key, (async () => {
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
        })().catch(e => { HARNESS_FILES.delete(key); throw e; }));
        return HARNESS_FILES.get(key);
      },
      // An agent file's header repeats the facts line above it, all but when
      // to summon the agent: those sentences of its description lead, unless the
      // card already prints the whole description, and the header closes the text.
      harnessSummonHtml(fields, shown){
        const about = fields.find(f => f.key === 'description')?.value || '';
        const when = about === shown ? '' : about.split(/(?<=\.)\s+/).filter(x => /^(Summon|Use)\b/.test(x)).join(' ');
        return when ? `<p>${esc(when)}</p>` : '';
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
      // Called with the strip's root by its own x-effect, as cmtMount is.
      async harnessMount(root, tab){
        if (!root || !root.getClientRects().length) return;
        const skills = tab === 'skills', selKey = skills ? 'skillSel' : 'agentSel', noun = skills ? 'skill' : 'agent';
        const rows = () => (skills ? this.skillItems : this.agentItems).filter(it => !it.label);
        if (!rows().length) return;
        if (!rows().some(it => it.id === this[selKey])) this[selKey] = rows()[0].id;
        this.paneFit(root, 360);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        this.harnessClicks();
        const had = HARNESS_SWIPER.get(root);
        if (had) { had.mount(); this.queueHarnessFrames(); return; }
        const byId = id => rows().find(it => it.id === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-harness-list]'), detail: root.querySelector('[data-harness-detail]'),
          key: 'row', noun, dragSplitter: 'map-' + tab, listMax: 'max-h-[min(30dvh,14rem)]',
          ids: () => rows().map(it => it.id), sel: () => this[selKey],
          name: id => ({ title: byId(id)?.name || '' }),
          head: ({ i, n, tight }) => this.harnessHead(rows()[i], i, n, noun, tight),
          body: (id, el) => { const it = byId(id); if (it) this.harnessCard(el, it, tab); },
          onPick: (id, via) => {
            const moved = this[selKey] !== id;
            this[selKey] = id;
            const it = byId(id);
            // The address names the pick, so a reload or a shared link opens
            // on it. Marked as shown first, so revealMapItem does not clear
            // the reader's filters for a pick made inside them.
            if (it) { this._itemShown = tab + '|' + id; window.__app?.setMapCtx?.({ [skills ? 'skill' : 'agent']: it.ctx, ...(skills && moved ? { step: '' } : {}) }); }
            const dk = HARNESS_DECK.get(root);
            if (dk && via !== 'deck') dk.deck.go(rows().findIndex(r => r.id === id), 'instant');
            this.queueHarnessFrames();
          },
          deck: () => {
            const list = rows();
            HARNESS_DECK.set(root, window.swipeDeck.open({
              count: list.length, start: Math.max(0, list.findIndex(r => r.id === this[selKey])),
              title: skills ? 'Skills' : 'Agents', icon: skills ? 'ph-sparkle' : 'ph-robot',
              index: i => ({ title: list[i].name }),
              render: (i, el) => this.harnessCard(el, list[i], tab),
              onSlide: i => sw.pick(list[i].id, 'deck'),
              onClose: () => { HARNESS_DECK.delete(root); this.queueHarnessFrames(); },
            }));
            this.queueHarnessFrames();
          },
        });
        HARNESS_SWIPER.set(root, sw);
        window.addEventListener('resize', () => { if (this.mapTab === tab) this.paneFit(root, 360); });
        this.queueHarnessFrames();
      },
      // The cards are drawn as HTML, in the strip and in the deck, so their
      // in-app links are caught once, on the document: a preloaded skill opens
      // that skill's card in the Skills tab, a program chip its program, and an
      // agent another repository also holds that agent's row.
      harnessClicks(){
        if (this._harnessClicks) return;
        this._harnessClicks = true;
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
        });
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
          for (const root of document.querySelectorAll('[data-harness-root]')) HARNESS_DECK.get(root)?.close?.();
          if (bu) return window.__app.goDocs('default');
          if (ag) return window.__app?.goMapItem?.('agents', ag.dataset.harnessAgent);
          if (sk) return window.__app?.goMapItem?.('skills', sk.dataset.harnessSkill);
          const p = this.programRows.find(r => r.name === pg.dataset.harnessProgram);
          if (p) this.openProgram(p);
        });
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
      // Order is a reading order, not a count order: what the skill acts ON,
      // widening from the text to the file to the page, then the two platform
      // constraints, then the session itself.
      get skillGroupOrder(){ return ['prose','documents','web','device','windows','session']; },
      // docs/vocabularies.csv owns every label and gloss below. Reading it here
      // rather than inlining the six keeps the tab from carrying a second copy
      // of a table the Registries tab already renders; loadSkillsReg pulls the
      // pair in, idempotently.
      skillGroupVocab(value, field){
        if (value === NO_GROUP) return field === 'label' ? 'Unsorted' : 'no subject declared yet; a repo declares its own';
        const row = (this.propsReg?.vocab || []).find(
          x => x.registry === 'skills' && x.property === 'group' && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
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
          all: 'Every skill the estate holds or follows: yours, the ones other repos commit, and third parties. A dashed square is one no session loads.',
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
        return [...this.skillGroupOrder, NO_GROUP]
          .map(g => ({ key: g, label: this.skillGroupVocab(g, 'label'),
                       gloss: this.skillGroupVocab(g, 'gloss'),
                       rows: rows.filter(r => g === NO_GROUP ? !r.group : r.group === g) }))
          .filter(s => s.rows.length);
      },
    };
  });
}
if (window.Alpine?.data) registerMapSkills();
else document.addEventListener('alpine:init', registerMapSkills);
(window.__mapParts = window.__mapParts || {}).skills = true;
