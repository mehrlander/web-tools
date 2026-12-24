// map-harness.js: the Map's Automation, Skills, Agents, Events, Scheduled and Tools tabs (map.js, MAP_PARTS), in a file of their own.
// What runs on and around a session: the executables of docs/harness.csv, the
// skills and agents a session can use, the events and schedules that start
// things, and the assistant harnesses' own tools. They share the file deck's
// rows, the usage counts and the skill and agent cards.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapHarness() {
  Alpine.data('mapHarness', function () {
    const {
      useRef, SET_MANIFEST, AGENTS_MANIFEST, TOOLS_MANIFEST, SKILLS_MANIFEST, SKILL_ARCHIVE, esc, renderDoc,
      tally, PROPS_VOCAB, mapPillStrip, mapStickGroup, treeOpener, mapToolbar, PAGES_CATALOG, mapChip,
      mapChipOn, mapChipOff, mapChipNone, ctxPrivRef, CTX_HOOKS, squareRows, swatch,
    } = window.MapUi;

    // The Scheduled tab: the scheduled tasks registry, which lives in the
    // registry repo beside the runner's state, so it is read with a token.
    const SCHED_TASKS = 'data/design/scheduled-tasks.csv';
    const SCHED_STAGES = 'data/design/scheduled-task-stages.csv';
    const SCHED_STATE = 'state/scheduled-tasks.json';
    // The Lenovo daemon's own run state: per row, the firing it last ran for,
    // and the failure count and error while a row is failing.
    const SCHED_DAEMON = 'state/scheduled-daemon.json', SCHED_DAEMON_REF = 'background';
    // The rules the commit hook runs, one row each. The harness registry has
    // one row for the hook; this is what that row opens to.
    const HOOK_RULES = 'docs/commit-rules.csv';
    const HOOK_PATH = '.githooks/pre-commit';
    // Skills written elsewhere that the estate follows, the reverse of an
    // outpost (docs/outposts.md). The Outside set renders it, and a copied
    // skill's Plugin or Library row carries its origin by joining `ours`.
    const UPSTREAM_SKILLS = 'docs/upstream-skills.csv';
    // The subject filter's key for a skill with no subject declared (the estate's, today).
    const NO_GROUP = '_none';
    const TOOLS_BUILDER = 'node/build/tools-index.mjs';
    // How a harness file gets run. The axis decides whether "nothing names
    // it" matters: a driver is passed by path to npm run shot --script, so no
    // other route will ever name one, while "none found" is a file with no
    // visible way to run at all, which is the warning state.
    const INVOKE_TONE = {
      npm: 'badge-success', driver: 'badge-info', imported: 'badge-secondary',
      argv: 'badge-primary', env: 'badge-accent', git: 'badge-accent', session: 'badge-accent',
      hook: 'badge-accent', ci: 'badge-accent', 'none found': 'badge-warning',
    };
    // The invocation families whose values carry a payload after the colon,
    // folded to one pill each on the Harness strip.
    const PREFIXED_INVOKE = ['npm', 'env', 'git', 'session', 'hook', 'ci'];
    const routeMatch = (inv, r) => PREFIXED_INVOKE.includes(r) ? String(inv).startsWith(r + ':') : inv === r;
    // The Automation tab's trigger row: what starts a thing running, from the
    // most automatic to none. Event and Schedule open views of their own,
    // ?tab=events and ?tab=scheduled (WITHIN, map.js); On demand and No route
    // filter the file inventory. A file counts under its own route's trigger
    // and under every trigger of what runs it (docs/harness.csv's callers), so
    // a helper the commit hook runs counts as running on an event, and a file
    // can count under more than one.
    const AUTOMATION_TRIGGERS = [
      { k: 'all', n: 'All files', i: 'ph-files' },
      { k: 'events', n: 'Event', i: 'ph-lightning', tab: 'events', routes: ['env', 'session', 'hook', 'git', 'ci'],
        gloss: 'runs when an event happens, itself or through what runs it: the environment build, a Claude Code event, a git event, or a GitHub Actions event' },
      { k: 'scheduled', n: 'Schedule', i: 'ph-clock-clockwise', tab: 'scheduled',
        gloss: 'a task the scheduled-tasks registry times, run by a workflow or a Claude scheduled task' },
      { k: 'hand', n: 'On demand', i: 'ph-hand-pointing', routes: ['npm', 'argv', 'driver'],
        gloss: 'someone runs it: a package.json script, a file with a shebang, a screenshot scenario, a command a document gives, or something run that way calls it' },
      { k: 'none', n: 'No route', i: 'ph-warning',
        gloss: 'nothing the derivation can see runs it: no event, no command, no caller; the warning state' },
    ];
    // The events outside Claude Code, in the order each kind meets them, with
    // what each means. docs/harness.csv derives which file runs on which:
    // env:build, git:<hook>, and ci:<events> from a workflow's on: block.
    const EVENT_WORDS = {
      env: { build: 'When the cloud environment is built, before any session starts' },
      git: {
        'pre-commit': 'Before a commit is recorded',
        'commit-msg': 'After the commit message is written, before the commit is recorded',
        'pre-merge-commit': 'Before a merge commit is recorded',
      },
      ci: {
        push: 'A push to the repository',
        pull_request: 'A pull request opens or gets a new commit',
        schedule: "A time in the workflow's cron arrives",
        repository_dispatch: 'An API call sends the repository a named event',
        workflow_dispatch: 'Someone starts the workflow by hand or through the API',
      },
    };
    const HOOK_EVENTS = 'docs/hook-events.csv';
    // The Tools tab: what each assistant harness lets the model call, and the
    // limits observed in its environment, each dated with how the date was
    // found. The harnesses in the order the tab lays them out; the families'
    // labels and icons are docs/vocabularies.csv's.
    const HARNESS_TOOLS = 'docs/harness-tools.csv';
    const HARNESS_LIMITS = 'docs/harness-limits.csv';
    const HARNESSES = [
      { k: 'claude-code', n: 'Claude Code', i: 'ph-cloud' },
      { k: 'codex', n: 'Codex', i: 'ph-code' },
      { k: 'gemini-cli', n: 'Gemini CLI', i: 'ph-terminal-window' },
      { k: 'antigravity', n: 'Antigravity', i: 'ph-planet' },
    ];
    // How far a date can be trusted, as a mark before it: = the day it
    // shipped, ≤ an upper bound (a later mention, or our first call), ~ an
    // inferred release.
    const BASIS_MARK = { changelog: '', 'release-notes': '', 'changelog-mention': '≤', 'first-use': '≤', 'repo-history': '~', observed: '', documented: '' };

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

    // An event's row on the Events view, whatever its kind: the event and
    // what it means, then what runs on it, a matcher where Claude Code takes
    // one, the files the dispatcher runs, and the commit hook's rules, listed
    // open under pre-commit. A Claude Code event also links to its section of
    // the hooks reference and names the release that added it. In a pane under
    // 42rem (@max-2xl: a phone, or the docked deck's narrow pane) each row is
    // one line per item and scrolls sideways as a unit, as the pill strips do,
    // so the board keeps its shape instead of wrapping.
    const eventRows = (list) => `<template x-for="e in ${list}" :key="e.event">
                      <div class="py-2.5 border-b border-base-200 min-w-0 @max-2xl:overflow-x-auto @max-2xl:[scrollbar-width:thin]" data-part="item" :data-hook-event="e.event">
                       <div class="@max-2xl:w-max @max-2xl:min-w-full">
                        <div class="@max-2xl:whitespace-nowrap" :class="e.hooks.length ? '' : 'text-base-content/45'">
                          <template x-if="e.version">
                            <a :href="'https://code.claude.com/docs/en/hooks#' + e.event.toLowerCase()" target="_blank" rel="noopener"
                               class="font-medium hover:text-primary hover:underline" data-title-tip="Open this event in Claude Code's hooks reference" data-part="title" x-text="e.event"></a>
                          </template>
                          <template x-if="!e.version"><span class="font-medium" data-part="title" x-text="e.event"></span></template>
                          <span :class="e.hooks.length ? 'text-base-content/60' : ''" data-part="summary" x-text="' · ' + e.summary"></span>
                          <template x-if="e.version">
                            <span class="text-sm tabular-nums text-base-content/50 whitespace-nowrap" data-hook-release
                                  :data-title-tip="'Added in Claude Code ' + e.version + ', published ' + e.released + (e.basis === 'package' ? '; no changelog line names it, so this is the first package whose code does' : ', per its changelog')"
                                  x-text="' · ' + e.version + ', ' + e.month"></span>
                          </template>
                        </div>
                        <div x-show="e.hooks.length" class="flex flex-col gap-1 mt-1.5" data-part="body">
                          <template x-for="h in e.hooks" :key="h.key">
                            <div class="min-w-0 pl-3 border-l-2 border-primary/60" :data-hook-script="h.name">
                              <div class="flex items-baseline gap-x-2 flex-wrap @max-2xl:flex-nowrap @max-2xl:whitespace-nowrap">
                                <button type="button" data-hook-tip-trigger :data-hook-file="h.path || h.name"
                                        @click="toggleHookTip(h.path || h.name, $el)"
                                        aria-haspopup="dialog" aria-controls="map-hook-tip" :aria-expanded="hookTip?.path === (h.path || h.name)"
                                        class="text-primary hover:underline text-left break-all" x-text="h.name"></button>
                                <span x-show="h.matcher" class="font-mono text-xs text-base-content/60 break-all" x-text="h.matcher.replaceAll('|', ' · ')"></span>
                              </div>
                              <template x-if="h.runs.length">
                                <div class="flex items-baseline gap-x-2 flex-wrap @max-2xl:flex-nowrap @max-2xl:whitespace-nowrap text-sm text-base-content/60">
                                  <span>runs</span>
                                  <template x-for="r in h.runs" :key="r.path">
                                    <button type="button" data-hook-tip-trigger :data-hook-file="r.path"
                                            @click="toggleHookTip(r.path, $el)"
                                            aria-haspopup="dialog" aria-controls="map-hook-tip" :aria-expanded="hookTip?.path === r.path"
                                            class="text-primary hover:underline text-left break-all" x-text="r.path"></button>
                                  </template>
                                </div>
                              </template>
                              <template x-if="h.rules.length">
                                <ol class="mt-1.5 @4xl:columns-2 gap-x-8 text-sm" data-hook-rules>
                                  <template x-for="r in h.rules" :key="r.rule">
                                    <li class="flex gap-2 min-w-0 break-inside-avoid mb-1.5 @max-2xl:whitespace-nowrap">
                                      <span class="w-5 shrink-0 text-right tabular-nums text-base-content/50" x-text="r.order"></span>
                                      <span class="min-w-0">
                                        <span class="font-medium" :data-title-tip="r.kind + ' rule; ' + (r.sources.length ? 'runs when ' + r.sources.join(', ') + ' changes' : 'runs on every commit') + '; runs ' + r.command + (r.outputs.length ? '; writes ' + r.outputs.join(', ') : '')" x-text="r.rule"></span>
                                        <span x-show="r.kind === 'check'" class="badge badge-xs badge-ghost" data-title-tip="prints a warning and writes nothing">check</span>
                                        <span x-show="r.repair === 'no'" class="badge badge-xs badge-warning badge-outline" data-title-tip="npm run artifacts:refresh skips this rule, so the repair on main does not run it">not in repair</span>
                                        <span class="text-base-content/60" x-text="' · ' + r.description"></span>
                                      </span>
                                    </li>
                                  </template>
                                </ol>
                              </template>
                            </div>
                          </template>
                        </div>
                       </div>
                      </div>
                    </template>`;

    // A hook file's panel-tip, opened by a tap on its name in an event row,
    // as the Growth tab's file panel-tip is: its folder over its name, the
    // GitHub mark after the name (its peek reads the file in place) and the
    // file deck's icon at the top right; what the file does; and the chain of
    // what runs it and what it runs. kits/panel-tip.js closes it on a press
    // outside and on Escape, and the name again closes it; it draws no ✕, as
    // the Growth tab's does not (owner, 2026-10-24). At z-82: over the FAB,
    // under the peek.
    const hookInspector = `<div id="map-hook-tip" x-ref="hookTipPanel" x-show="hookTip" x-cloak data-hook-tip-panel
                 role="dialog" :aria-label="hookTipRow ? hookTipRow.name : 'Hook file'" tabindex="-1"
                 @keydown.escape.stop.prevent="closeHookTip(true)"
                 class="fixed z-[82] rounded-xl border border-base-300 bg-base-100 shadow-lg p-4 overflow-y-auto overscroll-contain"
                 :style="hookTipPosition">
              <template x-if="hookTipRow">
                <div class="flex flex-col gap-2.5 min-w-0" data-hook-inspector>
                  <!-- The deck icon floats, so only the line beside it gives
                       way and a long folder or name runs on under it. -->
                  <div class="flow-root min-w-0">
                    <button x-show="hookTipRow.file" type="button" @click="readHookTip()" data-title-tip="Read it in the file deck" aria-label="Read it in the file deck"
                            class="float-right ml-2 inline-flex items-center px-1.5 py-0.5 rounded-md text-base-content/50 hover:text-primary hover:bg-base-200">
                      <i class="ph ph-cards-three text-lg"></i></button>
                    <div x-show="hookTipRow.folder" class="text-sm text-base-content/50 break-words" x-text="hookTipRow.folder"></div>
                    <div class="text-base break-words"><span class="font-semibold" x-text="hookTipRow.name"></span><a x-show="hookTipRow.file" x-blob="hookTipRow.file ? peek(hookTipRow.path) : ''" data-title-tip="Open on GitHub" aria-label="Open on GitHub"
                       class="ml-1.5 text-base-content/30 hover:text-primary"><i class="ph ph-github-logo"></i></a></div>
                  </div>
                  <span x-show="hookTipRow.role" class="text-sm" x-text="hookTipRow.role"></span>
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm min-w-0" data-hook-chain>
                    <template x-for="(stage, i) in hookTipRow.chain" :key="i">
                      <div class="flex items-center gap-x-2 min-w-0">
                        <span x-show="i" class="text-base-content/40" aria-hidden="true">→</span>
                        <span x-show="i" class="sr-only">runs</span>
                        <div class="flex flex-col gap-0.5 min-w-0">
                          <template x-for="x in stage" :key="x.key">
                            <div class="min-w-0">
                              <template x-if="x.path && x.path !== hookTipRow.path">
                                <button type="button" data-hook-tip-trigger @click="showHookTip(x.path, _hookTipAnchor)" class="text-primary hover:underline text-left break-all" x-text="x.text"></button>
                              </template>
                              <template x-if="x.path === hookTipRow.path"><span class="font-semibold break-all" x-text="x.text"></span></template>
                              <template x-if="!x.path"><span class="text-base-content/60" x-text="x.text"></span></template>
                            </div>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
            </div>`;

    // The toolbar Automation's three addresses share: the file inventory
    // (?tab=harness), the events (?tab=events) and the schedule
    // (?tab=scheduled). Its filter row is what starts a thing running; the
    // inventory's folder rail stays the structure under it.
    const automationToolbar = mapToolbar(`<span x-show="mapTab === 'harness'" class="inline-flex items-baseline gap-1.5">${tally('file', 'toolTotals.files')}
                    <span x-show="toolTotals.blank" class="text-sm text-base-content/60 tabular-nums" x-text="'· ' + toolTotals.blank + ' roles unstated'"></span></span>
                  <span x-show="mapTab === 'events' && eventKinds" class="inline-flex items-baseline gap-1.5">${tally('file', 'eventFileCount')}
                    <span class="text-sm text-base-content/60">run on an event</span></span>`,
      `<span class="sr-only">What starts a file running</span>
                  <template x-for="t in automationTriggers" :key="t.k">
                    <button type="button" @click="pickTrigger(t)" :aria-pressed="triggerOn(t)" :data-automation-trigger="t.k"
                            :data-title-tip="t.gloss || null"
                            class="${mapChip}" :class="triggerOn(t) ? '${mapChipOn}' : '${mapChipOff}'">
                      <i class="ph text-base" :class="t.i" aria-hidden="true"></i>
                      <span x-text="t.n"></span>
                      <span x-show="t.count !== null" class="text-sm tabular-nums"
                            :class="t.k === 'none' && t.count ? 'badge badge-sm badge-warning' : (triggerOn(t) ? 'text-primary/70' : 'text-base-content/60')" x-text="t.count"></span>
                    </button>
                  </template>`);
    // Skills and Agents: one list and detail strip each, drawn by the shared
    // harness helper (harnessMount). The folder listings are kept per address.
    const HARNESS_SWIPER = new WeakMap(), HARNESS_DECK = new WeakMap(), HARNESS_FILES = new Map(), SKILL_OUTPUTS = new Map();
    // A skill's process as a flow/1 file (data/skill-flows/, written from the
    // skills' Process sections by node/build/skill-flows.mjs): the index of
    // the skills drawn, and each flow read, kept per address.
    const SKILL_FLOWS = 'data/skill-flows/index.json', SKILL_FLOW = new Map();
    // A flow artifact's kind as its glyph, the kinds pages/flow.html names.
    const FLOW_KIND = { script: 'ph-code', skill: 'ph-book-open-text', agent: 'ph-robot', data: 'ph-table', doc: 'ph-file-text', record: 'ph-archive', page: 'ph-browser' };
    // harnessTriggers walks the whole caller graph, and the Harness tab asks it
    // once per file (harnessHit), so it is kept per tools array. load replaces
    // toolsReg whole, which starts a new entry.
    const HARNESS_REACH = new WeakMap();

    return {
      init() { this.partOpened('harness', this); },
      // Scheduled reads the private registry, and Triggers may have been refused
      // a public read without a token.
      tokenReads() { if (['scheduled', 'events'].includes(this.mapTab)) return this.tabReads(this.mapTab); },
      tabAbout() {
        if (this.mapTab === 'skills') return { notes: [this.skillSetGloss(this.skillSet)] };
        if (this.mapTab === 'scheduled') return { notes: ["Each task's timing is set in the registry's schedule column, except a Claude scheduled task's, which the account sets and the column copies. scheduled-tasks.yml runs hourly and starts each GitHub Actions task within the hour its schedule names; the Lenovo starts its own. The registry's times are UTC; this tab's are local."] };
      },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'agents':
            P.push(this.loadAgentsReg()); P.push(this.loadEstateAgents()); P.push(this.loadWorkDeclarations()); break;
          case 'scheduled':
            P.push(this.loadScheduled()); P.push(this.loadToolsReg()); P.push(this.loadHookEvents()); break;
          case 'events':
            P.push(this.loadMapKit()); P.push(this.loadHookEvents()); P.push(this.loadToolsReg()); break;
          case 'tools':
            P.push(this.loadHarnessTools()); break;
          case 'harness':
            P.push(this.loadToolsReg()); P.push(this.loadHookEvents()); break;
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
          case 'scheduled':
            this.SCHED_FILES.forEach(p => add(p, 'Private registry', 'Requires a token', this.registry(), ctxPrivRef()));
            add(SCHED_STATE, 'Run state', 'Requires a token', this.registry(), ctxPrivRef());
            add(SCHED_DAEMON, 'Lenovo run state', 'Requires a token', this.registry(), SCHED_DAEMON_REF);
            add('.github/workflows/scheduled-tasks.yml', 'Workflow'); add('python/scheduled-tasks.py', 'Runner'); break;
          case 'harness':
            add(TOOLS_MANIFEST); add(TOOLS_BUILDER, 'Builder'); add(HOOK_RULES, 'Commit rules'); break;
          case 'tools':
            add(HARNESS_TOOLS); add(HARNESS_LIMITS, 'Limits'); add(PROPS_VOCAB, 'Vocabulary'); add('docs/environment/README.md', 'Reference'); break;
          case 'events':
            add(HOOK_EVENTS); add(CTX_HOOKS, 'Hook registrations'); add(TOOLS_MANIFEST, 'Roles and routes'); add(HOOK_RULES, 'Commit rules'); break;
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
            ${mapToolbar(`<label class="input input-sm input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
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
                     how it reaches a session. It and the subjects are both
                     chip rows, each led by its name, so the coarser cut reads
                     first rather than as a tab. Each button's title is its
                     set's rule. -->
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

                <!-- The subjects: what a skill is FOR, authored on the roster and
                     on the upstream registry. Unsorted appears while any skill in
                     view has no subject, which is the estate's today. -->
                <div class="${mapPillStrip} items-center gap-1.5 mb-4" data-slot="frame:count-chips">
                  <span class="shrink-0 w-16 text-sm text-base-content/60">Subject</span>
                  <button @click="skillGroup = ''"
                          class="${mapChip}" :class="!skillGroup ? '${mapChipOn}' : '${mapChipOff}'">
                    All <span class="opacity-60 tabular-nums" x-text="skillGroupAll"></span></button>
                  <template x-for="g in skillGroupCounts" :key="g.key">
                    <button @click="skillGroup = (skillGroup === g.key ? '' : g.key)"
                            class="${mapChip}"
                            :class="skillGroup === g.key ? '${mapChipOn}' : (g.n ? '${mapChipOff}' : '${mapChipNone}')"
                            :data-title-tip="g.gloss">
                      <span x-text="g.label"></span>
                      <span class="opacity-60 tabular-nums" x-text="g.n"></span></button>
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
                  The trigger text is what a session reads, so a miss here is a real gap rather
                  than a naming problem.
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
                              x-text="'Not invoked since ' + weekLabel(skillWeekly.weeks[0]?.week || '')"></span>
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
                        <div x-show="!it.label" class="min-w-0 flex-1">
                          <div class="flex items-center gap-1.5">
                            <span class="min-w-0 truncate font-mono text-base font-medium" :class="it.faded && 'text-base-content/60'" x-text="it.name"></span>
                            <i x-show="it.demo" class="ph ph-play-circle flex-none text-base-content/40" data-title-tip="Has a page" aria-label="has a page"></i>
                            <i x-show="it.hasOutputs" class="ph ph-stack flex-none text-base-content/40" data-title-tip="Has private skill outputs" aria-label="has private skill outputs"></i>
                          </div>
                          <div x-show="it.sub || it.badges?.length" class="truncate text-sm text-base-content/50"
                               x-text="it.sub || (it.badges || []).map(b => b.label).join(' · ')"></div>
                        </div>
                      </div>
                    </template>
                  </div>
                  <div data-harness-detail data-part="detail"></div>
                </div>
              </div>
            </template>
          </section>
          <section x-show="mapTab==='agents'" x-effect="agentPickAt; revealMapItem('agents')">
            ${mapToolbar(`<label class="input input-sm input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Agents by name, role or model"
                           data-find-input x-model="agentQ">
                  </label>`)}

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
                           :class="it.label ? '${harnessGroupRow}' : '${harnessItemRow}'">
                        <span x-show="it.label" class="min-w-0 truncate font-mono normal-case" x-text="it.label"></span>
                        <span x-show="it.label" class="text-base-content/40 tabular-nums" x-text="it.n"></span>
                        <img x-show="!it.label && agentIcons[it.id]" :src="agentIcons[it.id] || ''" alt="" class="size-7 flex-none">
                        <div x-show="!it.label" class="min-w-0 flex-1">
                          <div class="flex items-baseline gap-2">
                            <span class="min-w-0 truncate font-mono text-base font-medium" x-text="it.name"></span>
                            <span x-show="it.model" class="flex-none text-sm text-base-content/50" x-text="it.model"></span>
                          </div>
                          <div x-show="it.sub" class="truncate text-sm text-base-content/50" x-text="it.sub"></div>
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
          <!-- ── Events: what runs when something happens ─────────────────
               One section per kind of event, in the order a change meets them:
               the environment build, the Claude Code session, git, then GitHub
               Actions. Claude Code's section lists every event it accepts a hook
               on (docs/hook-events.csv) in columns by phase, with the plugin's
               registrations (skills/hooks/hooks.json) under their event and an
               event with no hook dimmed, so it answers what else could run as
               well as what does. The other kinds list the events docs/harness.csv
               finds a file for. -->
          <section x-show="mapTab==='events'">
            ${automationToolbar}
            <div x-show="hookLoading || toolsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="hookErr" class="text-base text-error font-mono" x-text="hookErr"></div>
            <div data-at="diagram-map-events-chain" x-init="figMeasure('events', $el)">${treeOpener('map-events-chain', 'eventsChainSvg', 'eventsChainTap')}</div>
            ${hookInspector}
            <template x-if="eventKinds">
              <div class="flex flex-col gap-10" data-pattern="list" data-part="list" data-event-board>
                <template x-for="kind in eventKinds" :key="kind.key">
                  <div class="min-w-0" :data-event-kind="kind.key">
                    <div class="flex items-baseline gap-2 border-b border-base-300 pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                      <i class="ph text-base-content/60 self-center" :class="kind.icon" aria-hidden="true"></i>
                      <h3 class="text-base font-semibold" x-text="kind.label"></h3>
                      <span class="text-sm text-base-content/60 tabular-nums" data-part="meta" x-text="kind.count"></span>
                    </div>
                    <template x-if="kind.phases">
                      <div class="grid grid-cols-1 @2xl:grid-cols-2 @6xl:grid-cols-4 gap-x-8 gap-y-6 items-start mt-3" data-hook-board>
                        <template x-for="ph in kind.phases" :key="ph.key">
                          <div class="min-w-0" :data-hook-phase="ph.key">
                            <div class="flex items-baseline gap-2 pb-1 border-b border-base-200" data-part="group">
                              <h4 class="text-sm font-semibold text-base-content/70" x-text="ph.label"></h4>
                              <span class="text-sm text-base-content/60 tabular-nums" data-part="meta" x-text="ph.used + ' of ' + ph.events.length"></span>
                            </div>
                            ${eventRows('ph.events')}
                          </div>
                        </template>
                      </div>
                    </template>
                    <template x-if="kind.events">
                      <div class="min-w-0">${eventRows('kind.events')}</div>
                    </template>
                  </div>
                </template>
              </div>
            </template>
          </section>
          <!-- ── Scheduled: the scheduled tasks registry, grouped by runner ──
               A card per task. A task this registry schedules shows its
               stages as an ordered ladder (progressive action): what each
               does, its cost, the condition to go on, the outcome when it
               stops, and, once the runner has written state, how many targets
               reached it on the last run. -->
          <!-- ── Tools: what each harness lets the model call, and its limits ──
               One group per harness (docs/harness-tools.csv), newest arrival
               first, each date marked by how far it can be trusted and linked
               to its evidence; Limits swaps in docs/harness-limits.csv, a
               retired limit dimmed and kept. -->
          <section x-show="mapTab==='tools'">
            ${mapToolbar(`<label class="input input-sm input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow min-w-0" :placeholder="htoolKind === 'limits' ? 'Limits by name or text' : 'Tools by name or text'"
                           data-find-input x-model="htoolQ" :data-find-noun="htoolKind === 'limits' ? 'limit' : 'tool'" :data-find-count="htoolShown">
                  </label>
                  <span x-show="htoolKind === 'tools'" class="contents">${tally('tool', 'htoolShown', 'htoolTotal')}</span>
                  <span x-show="htoolKind === 'limits'" class="contents">${tally('limit', 'htoolShown', 'htoolTotal')}</span>`,
              `<div class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Kind">
                    <template x-for="k in htoolKinds" :key="k.k">
                      <button type="button" role="radio" :aria-checked="String(htoolKind === k.k)" @click="htoolKind = k.k; htoolFamily = ''" :data-htool-kind="k.k"
                              class="${mapChip}" :class="htoolKind === k.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="k.i" aria-hidden="true"></i><span x-text="k.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolKind === k.k ? 'text-primary/70' : 'text-base-content/60'" x-text="k.count"></span>
                      </button>
                    </template>
                  </div>
                  <span class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                  <div class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Harness">
                    <template x-for="h in htoolHarnesses" :key="h.k">
                      <button type="button" role="radio" :aria-checked="String(htoolHarness === h.k)" @click="htoolHarness = htoolHarness === h.k ? '' : h.k" :data-htool-harness="h.k"
                              class="${mapChip}" :class="htoolHarness === h.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="h.i" aria-hidden="true"></i><span x-text="h.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolHarness === h.k ? 'text-primary/70' : 'text-base-content/60'" x-text="h.count"></span>
                      </button>
                    </template>
                  </div>
                  <span x-show="htoolKind === 'tools'" class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                  <div x-show="htoolKind === 'tools'" class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Family">
                    <template x-for="f in htoolFamilies" :key="f.k">
                      <button type="button" role="radio" :aria-checked="String(htoolFamily === f.k)" @click="htoolFamily = htoolFamily === f.k ? '' : f.k" :data-htool-family="f.k"
                              :data-title-tip="f.gloss || null"
                              class="${mapChip}" :class="htoolFamily === f.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="f.i" aria-hidden="true"></i><span x-text="f.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolFamily === f.k ? 'text-primary/70' : 'text-base-content/60'" x-text="f.count"></span>
                      </button>
                    </template>
                  </div>`)}

            <div data-at="diagram-map-tools-arrivals" x-init="figMeasure('tools', $el)">${treeOpener('map-tools-arrivals', 'toolsArrivalsSvg', 'toolsArrivalsTap')}</div>
            <div x-show="htoolsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="htoolsErr" class="text-base text-error font-mono" x-text="htoolsErr"></div>

            <div x-show="htools" class="columns-1 xl:columns-2 gap-10" data-pattern="list" data-part="list">
              <template x-for="g in htoolGroups" :key="g.k">
                <div class="break-inside-avoid mb-6" :data-htool-group="g.k">
                  <div class="flex items-baseline gap-2 px-2 pb-1 mb-1 border-b border-base-300/70" data-part="group">
                    <h3 class="text-base font-semibold flex items-center gap-1.5"><i class="ph" :class="g.i" aria-hidden="true"></i><span x-text="g.n"></span></h3>
                    <span class="font-mono text-xs text-base-content/40 tabular-nums" data-part="meta" x-text="g.rows.length"></span>
                  </div>
                  <template x-if="htoolKind === 'tools'">
                    <div>
                      <template x-for="r in g.rows" :key="r.name">
                        <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] max-sm:grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 px-2 py-1 border-b border-base-200/70 hover:bg-base-200/40" data-part="item" :data-htool="r.harness + '+' + r.name"
                             :aria-current="htoolPick === r.harness + '+' + r.name ? 'true' : null" :class="htoolPick === r.harness + '+' + r.name && 'ring-1 ring-primary rounded'">
                          <i class="ph text-base text-base-content/40 mt-1 shrink-0" :class="htoolVocab('harness-tools', 'family', r.family, 'icon') || 'ph-circle'"
                             :data-title-tip="htoolVocab('harness-tools', 'family', r.family, 'label')" aria-hidden="true"></i>
                          <p class="min-w-0 text-base break-words" data-part="title">
                            <button type="button" class="text-left hover:text-primary cursor-pointer" @click="openHtoolDeck(r)" :data-title-tip="'Read ' + r.name + ' here'" :data-htool-open="r.harness + '+' + r.name"><span class="text-base-content/45 whitespace-nowrap" x-text="htoolName(r)[0]"></span><wbr><span class="font-medium" x-text="htoolName(r)[1]"></span></button>
                            <span class="text-base-content/60" x-text="r.summary"></span>
                          </p>
                          <span class="flex items-center gap-2 font-mono text-xs tabular-nums mt-1 max-sm:col-start-2 max-sm:mt-0" data-part="meta">
                            <a x-show="htoolSession(r) && r.basis !== 'first-use'" :href="htoolSession(r)" target="_blank" rel="noopener" :aria-label="'First called ' + r.first_use"
                               :data-title-tip="'First called ' + r.first_use + ' in session ' + r.first_use_session"
                               class="cursor-pointer text-base-content/40 hover:text-primary"><i class="ph ph-phone-outgoing text-sm"></i></a>
                            <a x-show="r.arrived" :href="htoolHref(r.evidence)" target="_blank" rel="noopener" :data-title-tip="htoolBasisTip(r, 'harness-tools')"
                               class="sm:w-[5.75rem] sm:text-right cursor-pointer hover:text-primary" :class="htoolDate(r) !== r.arrived ? 'text-base-content/50' : 'text-base-content/80'" x-text="htoolDate(r)"></a>
                            <span x-show="!r.arrived" class="sm:w-[5.75rem] sm:text-right text-base-content/30" :data-title-tip="htoolBasisTip(r, 'harness-tools')">undated</span>
                          </span>
                        </div>
                      </template>
                    </div>
                  </template>
                  <template x-if="htoolKind === 'limits'">
                    <div>
                      <template x-for="r in g.rows" :key="r.name">
                        <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] max-sm:grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 px-2 py-1.5 border-b border-base-200/70 hover:bg-base-200/40" data-part="item" :data-htool="r.harness + '+' + r.name"
                             :aria-current="htoolPick === r.harness + '+' + r.name ? 'true' : null"
                             :class="[r.retired && 'opacity-50', htoolPick === r.harness + '+' + r.name && 'ring-1 ring-primary rounded']">
                          <span class="badge badge-sm badge-ghost shrink-0 mt-0.5 font-mono" x-text="r.subject"></span>
                          <p class="min-w-0 text-base break-words" data-part="title">
                            <button type="button" class="text-left hover:text-primary cursor-pointer" @click="openHtoolDeck(r)" :data-title-tip="'Read ' + r.name + ' here'" :data-htool-open="r.harness + '+' + r.name" x-text="r.summary"></button>
                            <a x-show="r.prose" :href="htoolHref(r.prose)" target="_blank" rel="noopener" :aria-label="'Reasoning: ' + r.prose" :data-title-tip="r.prose"
                               class="cursor-pointer text-base-content/40 hover:text-primary"><i class="ph ph-file-text"></i></a>
                          </p>
                          <span class="flex flex-col items-end max-sm:flex-row max-sm:gap-2 max-sm:col-start-2 font-mono text-xs tabular-nums mt-1 max-sm:mt-0" data-part="meta">
                            <a x-show="r.arrived" :href="htoolHref(r.evidence)" target="_blank" rel="noopener" :data-title-tip="htoolBasisTip(r, 'harness-limits')"
                               class="cursor-pointer text-base-content/80 hover:text-primary" x-text="r.arrived"></a>
                            <span x-show="!r.arrived" class="text-base-content/30">undated</span>
                            <span x-show="r.checked && r.checked !== r.arrived && !r.retired" class="text-base-content/50" data-title-tip="Last checked" x-text="'✓ ' + r.checked"></span>
                            <span x-show="r.retired" class="text-warning" data-title-tip="No longer observed" x-text="'✕ ' + r.retired"></span>
                          </span>
                        </div>
                      </template>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            <p x-show="htools && !htoolShown" class="text-base text-base-content/50 py-4">Nothing in this tab matches.</p>
          </section>
          <section x-show="mapTab==='scheduled'">
            ${automationToolbar}

            <div x-show="schedLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="schedErr" class="text-sm text-base-content/60 border border-dashed border-base-300 rounded-lg p-3 mb-4" x-text="schedErr"></p>
            <div data-at="diagram-map-scheduled-day" x-init="figMeasure('scheduled', $el)">${treeOpener('map-scheduled-day', 'schedDayHtml', 'schedDayTap')}</div>
            <template x-if="schedTasks">
              <div class="flex flex-col gap-8" data-part="list">
                <template x-for="g in schedGroups" :key="g.key">
                  <div>
                    <div class="flex items-baseline gap-2 flex-wrap px-1 pb-1 mb-2 border-b border-base-300/70 ${mapStickGroup}" data-map-sticky="group">
                      <i class="ph text-base-content/40" :class="g.icon"></i>
                      <h3 class="text-base font-semibold" :data-title-tip="g.gloss || null" x-text="g.label"></h3>
                      <span class="font-mono text-xs text-base-content/40 tabular-nums" data-part="meta" x-text="g.rows.length"></span>
                    </div>
                    <div class="flex flex-col gap-3">
                      <template x-for="t in g.rows" :key="t.id">
                        <div class="rounded-lg border border-base-300 p-3 min-w-0" data-part="item" :data-sched-task="t.id">
                          <div class="flex items-baseline gap-2 flex-wrap">
                            <span class="font-mono text-sm font-semibold" data-part="title" x-text="t.id"></span>
                            <span x-show="t.status !== 'on'" class="badge badge-sm" :class="SCHED_STATUS[t.status]?.cls || 'badge-ghost'"
                                  :data-title-tip="SCHED_STATUS[t.status]?.gloss || null" x-text="t.status"></span>
                            <span class="badge badge-sm badge-ghost" :data-title-tip="SCHED_AUTHORITY[t.authority] || null" x-text="t.authority"></span>
                            <a x-show="schedEntryUrl(t)" :href="schedEntryUrl(t)" target="_blank" rel="noopener"
                               class="sm:ml-auto font-mono text-xs text-base-content/50 hover:text-primary break-all" x-text="schedEntryPath(t)"></a>
                            <button x-show="t.runner === 'hosted' && hasToken() && schedEdit?.id !== t.id" @click="schedEditOpen(t)"
                                    class="btn btn-ghost btn-xs btn-square" data-title-tip="Change its schedule or status"
                                    aria-label="Change its schedule or status"><i class="ph ph-pencil-simple"></i></button>
                          </div>
                          <div class="mt-1 flex items-baseline gap-x-2 gap-y-0.5 flex-wrap text-sm" data-part="meta">
                            <i class="ph ph-clock self-center" :class="schedWhen(t).warn ? 'text-warning' : 'text-base-content/40'"></i>
                            <span class="font-medium" :class="schedWhen(t).warn && 'text-warning'" x-text="schedWhen(t).words"></span>
                            <span x-show="schedWhen(t).next" class="text-base-content/60" x-text="schedWhen(t).next"></span>
                          </div>
                          <template x-if="schedEdit?.id === t.id">
                            <div class="mt-2 rounded-lg border border-base-300 bg-base-200/40 p-3 flex flex-col gap-2 text-sm">
                              <div class="flex flex-wrap items-center gap-2">
                                <div class="join">
                                  <template x-for="v in ['on', 'dry', 'off']" :key="v">
                                    <button class="btn btn-xs join-item" :class="schedEdit.status === v && 'btn-active'"
                                            @click="schedEdit.status = v" :data-title-tip="SCHED_STATUS[v].gloss" x-text="v"></button>
                                  </template>
                                </div>
                                <select class="select select-xs w-auto" x-model="schedEdit.freq" aria-label="How often">
                                  <option value="hourly">Hourly</option><option value="daily">Daily</option>
                                  <option value="weekly">Weekly</option><option value="monthly">Monthly</option>
                                  <option value="cron">Cron (UTC)</option>
                                </select>
                                <select x-show="schedEdit.freq === 'weekly'" class="select select-xs w-auto" x-model.number="schedEdit.dow" aria-label="Day of the week">
                                  <template x-for="(d, i) in SCHED_DAYS" :key="i"><option :value="i" x-text="'on ' + d" :selected="i === schedEdit.dow"></option></template>
                                </select>
                                <select x-show="schedEdit.freq === 'monthly'" class="select select-xs w-auto" x-model.number="schedEdit.dom" aria-label="Day of the month">
                                  <template x-for="d in 28" :key="d"><option :value="d" x-text="'on day ' + d" :selected="d === schedEdit.dom"></option></template>
                                </select>
                                <select x-show="['daily', 'weekly', 'monthly'].includes(schedEdit.freq)" class="select select-xs w-auto" x-model.number="schedEdit.hour" aria-label="Hour, local time">
                                  <template x-for="h in 24" :key="h"><option :value="h - 1" x-text="'at ' + schedHourLabel(h - 1)" :selected="h - 1 === schedEdit.hour"></option></template>
                                </select>
                                <input x-show="schedEdit.freq === 'cron'" x-model="schedEdit.cron" class="input input-xs font-mono w-40" aria-label="Cron expression, UTC">
                              </div>
                              <p class="text-xs" :class="schedEditPreview().warn && 'text-warning'" x-text="schedEditPreview().text"></p>
                              <p class="text-xs text-base-content/50">Hours are local; the registry stores UTC, so the local hour moves by one when daylight saving starts or ends. The scheduled-tasks workflow picks the change up at its next hourly run.</p>
                              <div class="flex items-center gap-2 flex-wrap">
                                <button class="btn btn-xs btn-primary" :disabled="!!(schedEdit.busy || schedEditPreview().warn)" @click="schedSave(t)">
                                  <span x-show="schedEdit.busy" class="loading loading-spinner loading-xs"></span>Save</button>
                                <button class="btn btn-xs btn-ghost" @click="schedEdit = null">Cancel</button>
                                <span x-show="schedEdit.err" class="text-xs text-error" x-text="schedEdit.err"></span>
                              </div>
                            </div>
                          </template>
                          <template x-for="line in schedAlso(t)" :key="line.text">
                            <p class="text-xs mt-0.5" :class="line.warn ? 'text-warning' : 'text-base-content/60'" x-text="line.text"></p>
                          </template>
                          <p class="text-sm mt-1" data-part="summary" x-text="t.keeps"></p>
                          <p x-show="schedLastRun(t)" class="text-xs mt-1 break-words" :class="schedFailing(t) ? 'text-error' : 'text-base-content/60'" data-part="last-run" x-text="schedLastRun(t)"></p>
                          <template x-if="(schedStages[t.id] || []).length">
                            <ol class="mt-3 grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-4">
                              <template x-for="st in schedStages[t.id]" :key="st.order">
                                <li class="rounded-md bg-base-200/50 p-2 text-sm min-w-0">
                                  <div class="flex items-baseline gap-2">
                                    <span class="font-mono text-xs text-base-content/40" x-text="st.order"></span>
                                    <span class="font-semibold" x-text="st.stage"></span>
                                    <span class="text-xs text-base-content/50" x-text="st.cost"></span>
                                    <span x-show="schedReached(t, st) !== null" class="ml-auto font-mono text-xs"
                                          data-title-tip="Targets that reached this stage on the last run" x-text="schedReached(t, st)"></span>
                                  </div>
                                  <p class="mt-0.5" x-text="st.does"></p>
                                  <p class="text-xs text-base-content/60 mt-1">
                                    <span x-show="st.continue_when">goes on when <span x-text="st.continue_when"></span>; else records <span class="font-mono" x-text="st.otherwise"></span></span>
                                    <span x-show="!st.continue_when">records <span class="font-mono" x-text="st.otherwise"></span></span>
                                  </p>
                                </li>
                              </template>
                            </ol>
                          </template>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
              </div>
            </template>
          </section>
          <!-- ── Harness ────────────────────────────────────────────────────
               The harness registry. Same shape as Tests one tab over: role is
               the authored judgment, the counts are derived, and a blank role
               renders in the warning tone rather than being hidden, because
               the ledger of unaccounted files is the number this tab exists
               to show. -->
          <section x-show="mapTab==='harness'" x-effect="toolPick; toolsReg; revealMapItem('harness')">
            ${automationToolbar}
            <div x-show="toolsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="toolsErr" class="text-base text-error font-mono" x-text="toolsErr"></div>
            <template x-if="toolsReg">
              <div class="flex flex-col gap-4">

                <!-- The trigger pills are a FILTER layer, not the structure:
                     the structure is the folder rail below, which is the tree
                     as it exists on disk. Picking a pill re-weights the rail counts, so "where do the drivers
                     live" is one tap. -->

                <div class="flex flex-col @3xl:flex-row gap-4">
                  <!-- The folder rail: the tree as it exists on disk, python/
                       and node/ as the two roots, counts rolled up to
                       ancestors. The amber number is the folder's unstated
                       roles, the registry's one warning figure. -->
                  <nav class="@3xl:w-80 shrink-0" aria-label="harness folders" data-slot="frame:rail-filter">
                    <div class="flex flex-col gap-0.5">
                      <template x-for="f in harnessFolders" :key="f.dir">
                        <div class="flex items-center gap-1" :style="'margin-left:' + f.depth + 'rem'">
                          <button type="button" @click="harnessDir = f.dir"
                                  class="flex items-center gap-2 px-2 py-1.5 rounded-lg flex-1 min-w-0 text-left transition-colors"
                                  :class="harnessDir === f.dir ? 'bg-primary/10 text-primary' : (f.n ? 'hover:bg-base-200' : 'opacity-40 hover:bg-base-200')">
                            <i class="ph shrink-0" :class="harnessDir === f.dir ? 'ph-folder-open' : 'ph-folder'"></i>
                            <span class="text-base font-medium truncate" x-text="f.name"></span>
                            <span class="ml-auto text-sm tabular-nums shrink-0"
                                  :class="harnessDir === f.dir ? 'text-primary/70' : 'text-base-content/40'"
                                  x-text="f.n"></span>
                            <span class="text-sm text-warning/70 tabular-nums shrink-0 w-6 text-right"
                                  :data-title-tip="f.blank + ' file(s) at or below this folder with no authored role'"
                                  x-text="f.blank || ''"></span>
                          </button>
                          <a :href="folderGh(f.dir)" target="_blank" rel="noopener"
                             :data-title-tip="'Open ' + f.dir + ' on GitHub'"
                             class="text-base-content/30 hover:text-primary shrink-0 px-1">
                            <i class="ph ph-github-logo"></i></a>
                        </div>
                      </template>
                    </div>
                  </nav>

                  <!-- The selected folder: its own direct files; subfolders
                       are one tap away in the rail. -->
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap mb-1">
                      <h3 class="text-sm font-semibold uppercase tracking-wide text-base-content/40" x-text="harnessDir + '/'"></h3>
                      <a :href="folderGh(harnessDir)" target="_blank" rel="noopener"
                         :data-title-tip="'Open ' + harnessDir + ' on GitHub'"
                         class="text-base-content/30 hover:text-primary"><i class="ph ph-github-logo"></i></a>
                      <!-- The selected folder's direct files, as a deck. -->
                      <button type="button" x-show="harnessDirFiles.length"
                              @click="openHarnessDeck(harnessDirFiles[0])"
                              class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                              :data-title-tip="'Read ' + plural(harnessDirFiles.length, 'file') + ' one at a time'">
                        <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>
                    </div>
                    <!-- Declared a List with named parts (data/ui-units/codebook.md,
                         "Declaring a pattern in markup"); nothing at runtime
                         reads the attributes. The invocation chips and the
                         folder rail are the frame's filters, not part of the
                         list. -->
                    <div class="grid grid-cols-1 @4xl:grid-cols-2 gap-x-8 gap-y-1"
                         data-pattern="list" data-part="list">
                      <template x-for="t in harnessDirFiles" :key="t.path">
                        <div class="flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-base-200/60 group" data-part="item"
                             :data-map-item="t.path" :aria-current="t.path === toolPick ? 'true' : null"
                             :class="t.path === toolPick && 'ring-1 ring-primary'">
                          <i class="ph ph-terminal mt-1 text-base-content/40 shrink-0" data-part="meta"
                             :data-title-tip="t.emits ? (t.layer === '.github/workflows' ? 'emits: its run pushes a commit' : 'emits: writes a file') : 'reads only'"></i>
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2 flex-wrap">
                              <button type="button" class="text-base font-medium hover:text-primary text-left"
                                      :data-title-tip="'Read ' + t.path + ' here'" data-part="title"
                                      @click="openHarnessDeck(t)" x-text="toolTitle(t)"></button>
                              <!-- Wraps rather than clips: a workflow with four
                                   triggers (activity-cache.yml) ran its badge
                                   off a phone's edge at a fixed badge height. -->
                              <span class="badge badge-sm badge-outline h-auto max-w-full whitespace-normal break-words"
                                    data-part="meta" :class="invokeTone(t.invocation)"
                                    x-text="t.invocation.replaceAll('+', '+\u200b')"></span>
                              <!-- Under a picked trigger the file reaches through
                                   what runs it, the caller it reaches it by. -->
                              <span x-show="harnessVia(t)" class="text-sm text-base-content/60" data-part="meta"
                                    x-text="'via ' + harnessVia(t)"></span>
                              <span x-show="!t.named && t.invocation !== 'driver'" data-part="meta"
                                    class="text-sm text-warning/70" data-title-tip="no prose names this file">unnamed</span>
                              <span x-show="t.tested" class="text-sm text-base-content/40" data-part="meta"
                                    data-title-tip="a file under node/test/ exercises it">tested</span>
                              <!-- A workflow whose run lands a commit, which is
                                   the fact the ci badge beside it cannot say:
                                   it names when the file runs, not what the run
                                   leaves behind. -->
                              <span x-show="t.emits && t.layer === '.github/workflows'" data-part="meta"
                                    class="text-sm text-base-content/60"
                                    data-title-tip="its run pushes a commit to this repository">commits</span>
                            </div>
                            <p class="text-base" data-part="summary" :class="t.role ? 'text-base-content/60' : 'text-warning/70'"
                               x-text="t.role || 'role unstated'"></p>
                            <!-- The hook runs the rules in docs/commit-rules.csv.
                                 They are listed open under pre-commit on the
                                 Events view, so this row says how many and
                                 links there; the repair count says how many
                                 refresh-derived.yml runs on main. -->
                            <template x-if="t.path === HOOK_PATH && hookRules">
                              <div class="mt-1 flex items-baseline gap-x-2 flex-wrap text-sm" data-part="detail" data-hook-rules-link>
                                <button type="button" @click="setTab('events')" class="text-primary hover:underline text-left"
                                        x-text="hookRules.length + ' rules, listed under Events › Git'"></button>
                                <span class="text-base-content/60"
                                      x-text="'· ' + hookRules.filter(r => r.repair === 'yes').length + ' run in the repair on main'"></span>
                              </div>
                            </template>
                          </div>
                          <a x-blob="peek(t.path)" data-title-tip="Open on GitHub" data-part="actions"
                             class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0 mt-1">
                            <i class="ph ph-github-logo"></i></a>
                        </div>
                      </template>
                    </div>
                    <p x-show="!harnessDirFiles.length" class="text-sm text-base-content/40">
                      No direct files here under the current filter; the counts on the rail include subfolders.
                    </p>
                  </div>
                </div>

              </div>
            </template>
          </section>
      `,

      HOOK_PATH,
      // Events (map-events-chain): the kinds of event in the order a change
      // meets them, as eventKinds lists them; under each, the events that
      // have something on them and how many registrations or files.
      get eventsChainSvg(){
        const kinds = this.eventKinds, D = this.mapKit && window.Diagram, w = Math.round(this.figW.events || 0);
        if (!kinds || !D || !w) return '';
        const nodes = kinds.map(k => {
          const events = (k.phases ? k.phases.flatMap(p => p.events) : k.events).filter(e => e.hooks.length);
          return { key: k.key, title: k.label, sub: k.count, tone: 'plain', lines: events.map(e => e.event + ' · ' + e.hooks.length) };
        });
        const f = D.chain(nodes, { width: w, min: 150, then: 'then' });
        return `<svg viewBox="0 0 ${f.w} ${f.h}" width="${f.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="What runs when: the kinds of event in order, each with the events that run something">${f.svg}</svg>`;
      },
      eventsChainTap(e){
        const k = window.Diagram?.keyAt(e);
        if (k) this.openerReveal('[data-event-kind="' + CSS.escape(k) + '"]');
      },
      // Scheduled (map-scheduled-day): a day, in the reader's own time as the
      // schedule pickers speak it, with a lane for each thing that runs
      // tasks (schedGroups). A task that starts once in the day is a dot at
      // its minute, filled where it runs every day and a ring where its cron
      // names days of the week, of the month or months; one that starts up
      // to 48 times is a tick at each start; one that starts more often is a
      // band over its hours. A task with no schedule is a square before the
      // axis. Colour is the task's status, or the error
      // colour while a Lenovo job is failing. A mark opens the node tip.
      SCHED_TONES: { on: 'var(--color-primary)', dry: 'var(--color-accent)', off: 'color-mix(in oklab, var(--color-base-content) 35%, var(--color-base-100))' },
      get schedDayHtml(){
        const tasks = this.schedTasks, w = Math.round(this.figW.scheduled || 0);
        if (!tasks || !w) return '';
        const esc = window.esc, off = -new Date().getTimezoneOffset() / 60, L = 14, R = 6;
        const X = h => L + (((h + off) % 24 + 24) % 24) / 24 * (w - L - R);
        const counts = {};
        let y = 0, body = '';
        for (const g of this.schedGroups) {
          body += `<text x="0" y="${y + 12}" font-size="12" font-weight="600" fill="currentColor">${esc(g.label)}<tspan dx="6" font-weight="400" fill-opacity="0.6">${g.rows.length}</tspan></text>`;
          y += 18;
          const dots = [], runs = [], bare = [];
          for (const t of g.rows) {
            counts[t.status] = (counts[t.status] || 0) + 1;
            const c = t.schedule && this.schedCron(t.schedule);
            if (!c) { bare.push(t); continue; }
            const ms = [...c.sets[0]], hs = [...c.sets[1]];
            if (ms.length * hs.length === 1) dots.push({ t, x: X(hs[0] + ms[0] / 60), some: c.p.slice(2).some(f => f !== '*') });
            else runs.push({ t, ms, hs, band: ms.length * hs.length > 48 });
          }
          const open = t => `<g data-node="${esc('task:' + t.id)}" role="button" tabindex="0" aria-label="${esc(t.id)}" class="cursor-pointer outline-none" color="${this.schedFailing(t) ? 'var(--color-error)' : this.SCHED_TONES[t.status] || this.SCHED_TONES.off}">`;
          // Dots that would touch take the next row down.
          const ends = [];
          for (const d of dots.sort((a, b) => a.x - b.x)) {
            let r = ends.findIndex(e => e + 13 <= d.x);
            if (r < 0) r = ends.push(0) - 1;
            ends[r] = d.x;
            body += open(d.t) + `<circle cx="${d.x.toFixed(1)}" cy="${y + r * 14 + 7}" r="10" fill="transparent"/>`
              + `<circle cx="${d.x.toFixed(1)}" cy="${y + r * 14 + 7}" r="${d.some ? 4 : 5}" fill="${d.some ? 'var(--color-base-100)' : 'currentColor'}" stroke="currentColor" stroke-width="${d.some ? 2 : 0}"/></g>`;
          }
          y += ends.length * 14 + (ends.length ? 2 : 0);
          // Tasks that start more than 48 times a day over the same hours
          // share one band, which carries their count.
          const bands = new Map();
          for (const r of runs.filter(r => r.band)) { const k = r.hs.join(','); bands.set(k, [...(bands.get(k) || []), r]); }
          for (const g of bands.values()) {
            const ids = g.map(r => r.t.id), t0 = (g.find(r => this.schedFailing(r.t)) || g[0]).t, x0 = Math.min(...g[0].hs.map(h => X(h)));
            body += (g.length > 1 ? open(t0).replace(esc('task:' + t0.id), esc('tasks:' + ids.join('|'))).replace(`aria-label="${esc(t0.id)}"`, `aria-label="${esc(ids.join(', '))}"`) : open(t0))
              + `<rect x="${L}" y="${y}" width="${w - L - R}" height="14" fill="transparent"/>`
              + g[0].hs.map(h => `<rect x="${X(h).toFixed(1)}" y="${y + 1}" width="${((w - L - R) / 24 + 0.5).toFixed(1)}" height="12" fill="currentColor"/>`).join('')
              + (g.length > 1 ? `<text x="${(x0 + 5).toFixed(1)}" y="${y + 10.5}" font-size="10" font-weight="600" fill="var(--color-primary-content)">${g.length} tasks</text>` : '') + '</g>';
            y += 16;
          }
          for (const r of runs.filter(r => !r.band)) {
            const marks = r.hs.flatMap(h => r.ms.map(m => { const x = X(h + m / 60).toFixed(1); return `<path d="M${x} ${y + 1}V${y + 11}" stroke="currentColor" stroke-width="1.5"/>`; })).join('');
            body += open(r.t) + `<rect x="${L}" y="${y}" width="${w - L - R}" height="12" fill="transparent"/>${marks}</g>`;
            y += 13;
          }
          bare.forEach((t, i) => { body += open(t) + `<rect x="0" y="${y + i * 13}" width="14" height="13" fill="transparent"/><rect x="1" y="${y + i * 13 + 2}" width="8" height="8" rx="1.5" fill="currentColor"/></g>`; });
          y += bare.length * 13;
          y += 10;
        }
        const grid = [0, 6, 12, 18].map(h => { const x = (L + h / 24 * (w - L - R)).toFixed(1);
          return `<path d="M${x} 0V${y}" stroke="currentColor" stroke-opacity="0.12"/><text x="${+x + 3}" y="${y + 11}" font-size="11" fill="currentColor" fill-opacity="0.6">${esc(this.schedHourLabel(h))}</text>`; }).join('');
        const sw = tone => `<span class="inline-block size-2.5 rounded-full shrink-0" style="background:${tone}"></span>`;
        const failing = tasks.filter(t => this.schedFailing(t)).length;
        const key = Object.keys(this.SCHED_STATUS).filter(k => counts[k]).map(k =>
          `<span class="inline-flex items-center gap-1.5" data-title-tip="${esc(this.SCHED_STATUS[k].gloss)}">${sw(this.SCHED_TONES[k])}<span>${esc(k)}</span><span class="tabular-nums text-base-content/60">${counts[k]}</span></span>`).join('')
          + (failing ? `<span class="inline-flex items-center gap-1.5">${sw('var(--color-error)')}<span>failing</span><span class="tabular-nums text-base-content/60">${failing}</span></span>` : '')
          + `<span class="inline-flex items-center gap-1.5 text-base-content/70"><span class="inline-block size-2.5 rounded-full shrink-0 bg-current"></span>every day</span>`
          + `<span class="inline-flex items-center gap-1.5 text-base-content/70"><span class="inline-block size-2.5 rounded-full shrink-0 border-2 border-current"></span>some days</span>`
          + `<span class="inline-flex items-center gap-1.5 text-base-content/70"><span class="inline-block w-4 h-1.5 shrink-0 bg-current"></span>through the day</span>`;
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${key}</div>`
          + `<svg viewBox="0 0 ${w} ${y + 14}" width="${w}" class="block max-w-full h-auto text-base-content" font-family="inherit" role="group" aria-label="When each scheduled task starts across a day, in a lane for what runs it">${grid}${body}</svg>`;
      },
      schedDayTap(e){
        const el = e.target.closest?.('[data-node]'), k = el?.getAttribute('data-node') || '';
        const ids = k.startsWith('tasks:') ? k.slice(6).split('|') : k.startsWith('task:') ? [k.slice(5)] : [];
        const ts = ids.map(id => (this.schedTasks || []).find(x => x.id === id)).filter(Boolean);
        if (!ts.length) return;
        const t = ts[0], runner = this.schedGroups.find(g => g.rows.includes(t))?.label || t.runner;
        const reveal = () => this.openerReveal('[data-sched-task="' + CSS.escape(t.id) + '"]');
        if (ts.length > 1) return this.showNodeTip(el, { key: k, title: ts.length + ' tasks through the day', icon: 'ph-clock', go: 'Show the first in the list', run: reveal,
          lines: [runner, ...ts.map(x => x.id + ' · ' + this.schedWhen(x).words)] });
        this.showNodeTip(el, { key: k, title: t.id, icon: 'ph-clock', go: 'Show in the list', run: reveal,
          lines: [this.schedWhen(t).words, this.schedLastRun(t), [runner, t.status && (t.status + ': ' + (this.SCHED_STATUS[t.status]?.gloss || ''))].filter(Boolean).join(' · ')].filter(Boolean) });
      },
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
      // skill, how many of them invoked it, folded from the cache's rows. The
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
      // The tail on a skill row. Silent when the fold is absent, and explicit
      // when it is present and the skill is not in it: those are "not measured"
      // and "never fired", and a blank for both would collapse the one number
      // this tab exists to show. A skill nobody invokes is the finding.
      skillUseLabel(name){
        if (!this.skillUses) return '';
        const u = this.skillUse(name);
        return u ? u.sessions + (u.sessions === 1 ? ' session' : ' sessions') : 'never fired';
      },
      skillUseHint(name){
        if (!this.skillUses) return '';
        const u = this.skillUse(name);
        if (!u) return 'Never invoked in any of the ' + this.docReadsSessions
          + ' recorded sessions. Counts the Skill tool call, so a skill whose file was '
          + 'merely opened does not appear here and one that fired does.';
        return 'Invoked in ' + u.sessions + ' of ' + this.docReadsSessions
          + ' recorded sessions (' + u.count + (u.count === 1 ? ' call' : ' calls')
          + '), last ' + (u.last || '').slice(0, 10)
          + '. Counts the Skill tool call, not a read of the file: a skill is loaded by the '
          + 'harness on invocation and never passes through a file tool. A plugin skill and '
          + 'its local twin (portable:tasks, tasks) count as one.';
      },
      // A registry folder on GitHub.
      folderGh(dir){ return window.RepoAddress.github.tree(this.hub(), useRef(), dir); },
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
              .map(a => ({ name: String(a.name), repo }))
              .sort((a, b) => a.name.localeCompare(b.name));
            if (agents.length) groups.push({ repo, short: repo.split('/').pop(), agents });
          }
          groups.sort((a, b) => a.short.localeCompare(b.short));
          this.estateAgents = groups;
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
      get estateAgentGroups(){
        return (this.estateAgents || [])
          .map(g => ({ ...g, agents: g.agents.filter(a => this.agentHit(a.name, g.short)) }))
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
      get toolPick(){ return String(window.__app?.mapCtx?.tool || ''); },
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
        const key = tab === 'skills' ? this.skillPickKey
          : tab === 'harness' ? (this.toolsReg && this.toolPick) || '' : this.agentPickAt?.key || '';
        if (!key || this._itemShown === tab + '|' + key) return;
        this._itemShown = tab + '|' + key;
        if (tab === 'skills') {
          this.skillQ = ''; this.skillGroup = ''; this.skillLens = 'cards';
          const set = key.split(':')[0];
          if (this.skillSet !== 'all' && this.skillSet !== (set === 'retired' ? 'yours' : set)) this.skillSet = 'all';
        } else if (tab === 'harness') {
          const row = (this.toolsReg.tools || []).find(t => t.path === key);
          this.harnessInvoke = '';
          if (row) this.harnessDir = row.layer;
        } else {
          this.agentQ = ''; this.agentSet = this.agentPickAt.set;
        }
        // Skills and Agents show the named item in their strip's card; the
        // list keeps its selected row in view itself.
        if (tab === 'skills' || tab === 'agents') {
          this[tab === 'skills' ? 'skillSel' : 'agentSel'] = key;
          return this.$nextTick(() => requestAnimationFrame(() => {
            const root = this.$root.querySelector('[data-harness-root="' + tab + '"]');
            const sw = root && HARNESS_SWIPER.get(root);
            if (sw) { sw.mount(); sw.show(key); }
          }));
        }
        this.$nextTick(() => requestAnimationFrame(() => {
          const el = this.$root.querySelector('[data-map-item="' + CSS.escape(key) + '"]');
          el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        }));
      },
      // ── Scheduled: the estate's scheduled tasks ─────────────────────────────
      // One row per task in the registry repo's data/design/scheduled-tasks.csv,
      // grouped by the machine that runs it. A task the registry schedules
      // itself carries its stages (scheduled-task-stages.csv) as a ladder,
      // cheapest first, each with the condition to go on and the outcome when
      // it stops: progressive action. Once the runner has written its state,
      // each stage shows how many targets reached it on the last run. Read
      // at main unless ?regref= names another ref, as the Context tab's
      // private half is.
      schedTasks: null,
      schedStages: {},
      schedState: null,
      schedDaemon: null,
      schedRuns: {},
      schedEdit: null,
      SCHED_DAYS: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      schedLoading: false,
      schedErr: '',
      SCHED_FILES: [SCHED_TASKS, SCHED_STAGES],
      SCHED_RUNNERS: [
        { key: 'hosted', label: 'GitHub Actions', icon: 'ph-github-logo', gloss: 'A workflow on a GitHub-hosted runner' },
        { key: 'daemon', label: 'Lenovo', icon: 'ph-laptop', gloss: 'The background program (daemon) on the laptop' },
        { key: 'session-start', label: 'Claude Code SessionStart hook', icon: 'ph-lightning', gloss: 'Runs each time a Claude Code session starts or resumes' },
        { key: 'cloud-session', label: 'Claude scheduled task', icon: 'ph-calendar-check', gloss: 'Starts a cloud session from a stored prompt' },
      ],
      SCHED_STATUS: {
        on: { cls: 'badge-success badge-soft', gloss: 'Runs and writes its state and findings' },
        dry: { cls: 'badge-warning badge-soft', gloss: 'Runs every stage and writes nothing' },
        off: { cls: 'badge-ghost', gloss: 'Stops at the gate' },
      },
      SCHED_AUTHORITY: { observe: 'Reports only', refresh: 'May replace derived copies', ingest: 'May add data' },
      async loadScheduled(){
        if (this.schedTasks || this.schedLoading) return;
        if (!this.hasToken()) {
          this.schedErr = 'The scheduled tasks registry lives in ' + this.registry() + ', which only a token reads.';
          return;
        }
        this.schedLoading = true;
        this.schedErr = '';
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const bg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: SCHED_DAEMON_REF });
          const [tasks, stages, state, daemon] = await Promise.all([
            reg.get(SCHED_TASKS), reg.get(SCHED_STAGES), reg.get(SCHED_STATE).catch(() => null), bg.get(SCHED_DAEMON).catch(() => null)]);
          const by = {};
          for (const st of window.Csv.rows(stages.text)) (by[st.task] ||= []).push(st);
          for (const k in by) by[k].sort((a, b) => +a.order - +b.order);
          this.schedStages = by;
          try { this.schedState = state ? JSON.parse(state.text) : null; } catch { this.schedState = null; }
          try { this.schedDaemon = daemon ? JSON.parse(daemon.text) : null; } catch { this.schedDaemon = null; }
          this.schedTasks = window.Csv.rows(tasks.text);
          this.loadSchedRuns();
        } catch (e) {
          this.schedErr = 'The scheduled tasks registry did not load (' + SCHED_TASKS + ' in ' + this.registry() + '): ' + (e?.message || e);
        } finally { this.schedLoading = false; }
      },
      get schedGroups(){
        const rows = this.schedTasks || [];
        const known = this.SCHED_RUNNERS.map(r => r.key);
        const groups = this.SCHED_RUNNERS.map(r => ({ ...r, rows: rows.filter(t => t.runner === r.key) }));
        const other = rows.filter(t => !known.includes(t.runner));
        if (other.length) groups.push({ key: 'other', label: 'Other runners', icon: 'ph-question', gloss: '', rows: other });
        return groups.filter(g => g.rows.length);
      },
      // A dispatched workflow's own file and newest run, read beside the
      // registry and non-fatally: the file says which events start it besides
      // the scheduled-tasks workflow, and whether it still carries a cron of its own (the one
      // thing the registry cannot see); the run is its last run of any kind,
      // the same reading the scheduled-tasks workflow makes to decide whether it is due.
      async loadSchedRuns(){
        const out = {};
        await Promise.all((this.schedTasks || []).filter(t => t.runner === 'hosted' && !this.schedRunsInside(t)).map(async t => {
          const a = window.RepoAddress.parse(t.entry);
          if (!a?.ref) return;
          const gh = new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref });
          const name = a.path.split('/').pop();
          const [runs, file] = await Promise.all([
            gh.req('actions/workflows/' + name + '/runs?per_page=1').catch(() => null),
            gh.get(a.path).catch(() => null)]);
          const block = (file?.text || '').match(/^on:\s*\n((?:[ \t#].*\n|\s*\n)*)/m)?.[1] || '';
          out[t.id] = {
            run: runs?.workflow_runs?.[0] || null,
            events: [...block.matchAll(/^  ([a-z_]+):/gm)].map(x => x[1]),
            branches: block.match(/push:[\s\S]*?branches:\s*\[([^\]]*)\]/)?.[1]?.trim() || '',
          };
        }));
        this.schedRuns = out;
      },
      schedRunsInside(t){ return /:\.github\/workflows\/scheduled-tasks\.yml$/.test(t.entry || ''); },
      // The registry's `schedule` is cron in UTC (web-tools-private README,
      // "Scheduled tasks"). Parsed here as python/scheduled-tasks.py parses it, read into
      // words for the shapes the registry uses, and stepped forward for the
      // next firing, which is shown in the reader's own time.
      schedCron(expr){
        const p = String(expr || '').trim().split(/\s+/);
        if (p.length !== 5) return null;
        const B = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
        const sets = p.map((f, i) => {
          const out = new Set();
          for (const part of f.split(',')) {
            const m = part.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
            if (!m) return null;
            const a = m[1] === '*' ? B[i][0] : +m[1];
            const b = m[2] ? +m[2] : (m[1] === '*' || m[3] ? B[i][1] : a);
            for (let v = a; v <= b; v += +(m[3] || 1)) out.add(i === 4 ? v % 7 : v);
          }
          return out;
        });
        return sets.includes(null) ? null : { p, sets, anyDay: p[2] === '*', anyDow: p[4] === '*' };
      },
      schedNext(c, from = new Date()){
        const t = new Date(from);
        t.setUTCSeconds(0, 0); t.setUTCMinutes(t.getUTCMinutes() + 1);
        const day = (d) => c.sets[3].has(d.getUTCMonth() + 1) && ((c.anyDay || c.anyDow)
          ? c.sets[2].has(d.getUTCDate()) && c.sets[4].has(d.getUTCDay())
          : c.sets[2].has(d.getUTCDate()) || c.sets[4].has(d.getUTCDay()));
        for (let i = 0; i < 4000; i++) {
          if (!day(t)) { t.setUTCHours(24, 0, 0, 0); continue; }
          if (!c.sets[1].has(t.getUTCHours())) { t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0); continue; }
          const ms = [...c.sets[0]].filter(x => x >= t.getUTCMinutes());
          if (ms.length) { t.setUTCMinutes(Math.min(...ms)); return t; }
          t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0);
        }
        return null;
      },
      schedWords(c){
        const [m, h, dom, mon, dow] = c.p;
        const num = (x) => /^\d+$/.test(x), pad = (x) => String(x).padStart(2, '0');
        const raw = 'cron ' + c.p.join(' ') + ' (UTC)';
        if (mon !== '*' || !num(m)) return raw;
        if (h === '*' && dom === '*' && dow === '*') return +m ? 'Hourly, at :' + pad(m) : 'Hourly';
        const step = h.match(/^\*\/(\d+)$/);
        if (step && dom === '*' && dow === '*') return 'Every ' + step[1] + ' hours';
        if (!num(h)) return raw;
        const at = ' at ' + pad(h) + ':' + pad(m) + ' UTC';
        if (dom === '*' && dow === '*') return 'Daily' + at;
        if (dom === '*' && /^\d(,\d)*$/.test(dow)) {
          const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
          const ds = dow.split(',').map(d => DAYS[+d % 7]);
          return 'Weekly, ' + (ds.length > 1 ? ds.slice(0, -1).join(', ') + ' and ' + ds.at(-1) : ds[0]) + at;
        }
        if (dow === '*' && num(dom)) {
          const n = +dom, suf = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
          return 'Monthly, on the ' + n + suf + at;
        }
        return raw;
      },
      // The same schedule in the reader's own time, which the day chart also
      // draws in. A shape it does not name keeps schedWords' UTC reading.
      schedLocal(c){
        const n = this.schedNext(c);
        if (!n) return this.schedWords(c);
        const [ms, hs, dom, mon, dow] = c.sets.map(x => [...x].sort((a, b) => a - b));
        const hour = (h) => { const d = new Date(n); d.setUTCHours(h, 0, 0, 0); return d.toLocaleTimeString([], { hour: 'numeric' }); };
        // A cron day is a UTC day; the local one can be the day before or after.
        const at = new Date(n); if (hs.length > 1) at.setUTCHours(hs[0]);
        const shift = (at.getDay() - at.getUTCDay() + 7) % 7;
        const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
        const ld = c.anyDow ? [] : dow.map(d => (d + shift) % 7).sort((a, b) => a - b);
        const days = ld.length > 6 ? '' : ld.join() === '1,2,3,4,5' ? 'weekdays' : ld.map(d => DAYS[d]).join(', ');
        const M = (m) => new Date(2000, m - 1, 1).toLocaleString([], { month: 'short' });
        // The months as one span, which may run over the new year.
        const first = mon.filter(m => !mon.includes(m === 1 ? 12 : m - 1)), last = mon.filter(m => !mon.includes(m === 12 ? 1 : m + 1));
        const months = mon.length === 12 ? '' : first.length === 1 ? (first[0] === last[0] ? M(first[0]) : M(first[0]) + ' to ' + M(last[0])) : mon.map(M).join(', ');
        const tail = months ? ', ' + months : '';
        if (ms.length * hs.length === 1) {
          const time = ' at ' + n.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
          if (!c.anyDay) return dom.length === 1 && c.anyDow && !shift ? this.schedWords({ ...c, p: ['0', '0', c.p[2], '*', '*'] }).replace(/ at .*/, '') + time + tail : this.schedWords(c);
          return (days ? days[0].toUpperCase() + days.slice(1) : 'Daily') + time + tail;
        }
        if (!c.anyDay) return this.schedWords(c);
        const gap = ms.length > 1 ? ms[1] - ms[0] : 60, even = ms.every((m, i) => m === ms[0] + i * gap) && 60 % gap === 0 && ms.length === 60 / gap;
        const run = hs.length === 24 || hs.every((h, i) => h === hs[0] + i);
        if (!even || !run) return this.schedWords(c);
        const every = gap === 60 ? 'Hourly' + (ms[0] ? ' at :' + String(n.getMinutes()).padStart(2, '0') : '') : 'Every ' + gap + ' minutes';
        return every + (hs.length < 24 ? ', ' + hour(hs[0]) + ' to ' + hour((hs.at(-1) + 1) % 24) : '') + (days ? ', ' + days : '') + tail;
      },
      schedWhen(t){
        if (!t.schedule) return t.runner === 'session-start'
          ? { words: 'When a Claude Code session starts, if due', next: '', warn: false }
          : { words: 'No schedule, so nothing starts it', next: '', warn: true };
        const c = this.schedCron(t.schedule);
        if (!c) return { words: 'Unreadable schedule: ' + t.schedule, next: '', warn: true };
        // A task that starts every day says its next start in its schedule.
        const n = t.status !== 'off' && c.p.slice(2).some(f => f !== '*') && c.sets[0].size * c.sets[1].size === 1 ? this.schedNext(c) : null;
        return { words: this.schedLocal(c), warn: false,
                 next: n ? 'next ' + n.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '' };
      },
      // The lines under the schedule: what else starts the task, what the
      // scheduled-tasks workflow passes it, and a workflow that still keeps a cron of its own.
      schedAlso(t){
        const r = this.schedRuns[t.id], lines = [];
        const EVENTS = { push: 'each push', repository_dispatch: 'a dispatch from another repo',
                         pull_request: 'each pull request', workflow_run: 'another workflow finishing' };
        const ev = (r?.events || []).filter(e => e !== 'workflow_dispatch' && e !== 'schedule')
          .map(e => e === 'push' && r.branches ? 'each push to ' + r.branches : (EVENTS[e] || e));
        if (ev.length) lines.push({ text: 'Also starts on ' + (ev.length > 1 ? ev.slice(0, -1).join(', ') + ' and ' + ev.at(-1) : ev[0]) + '.' });
        const pairs = (t.with || '').split(';').map(x => x.trim()).filter(Boolean)
          .map(x => { const [k, v] = x.split('='); return v ? k + '=' + v : k + ' blank'; });
        if (pairs.length && t.runner === 'hosted') lines.push({ text: 'Inputs: ' + pairs.join(', ') });
        if (r?.events?.includes('schedule'))
          lines.push({ text: 'Its workflow still carries a cron of its own, a second schedule the registry does not see.', warn: true });
        if (t.runner === 'cloud-session')
          lines.push({ text: 'Timing is set on the Claude account.' });
        return lines;
      },
      // ── Changing a schedule ─────────────────────────────────────────────
      // The pickers speak local time and write UTC cron, which is what the
      // registry holds. A cron the pickers cannot express opens as Cron, so
      // nothing is rewritten by being opened. Save rewrites the one row's
      // `schedule` and `status` cells in the file as the tab read it, guarded
      // by the blob sha: a row or a file that moved since is refused, never
      // overwritten.
      schedHourLabel(h){ return new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }); },
      schedEditOpen(t){
        const e = { id: t.id, status: t.status || 'dry', freq: 'cron', cron: t.schedule || '', dow: 1, dom: 1, hour: 9, busy: false, err: '' };
        const c = this.schedCron(t.schedule), n = c && this.schedNext(c);
        if (c && n && /^\d+$/.test(c.p[0]) && c.p[3] === '*') {
          const [, h, dom, , dow] = c.p;
          const shape = h === '*' && dom === '*' && dow === '*' ? 'hourly'
            : !/^\d+$/.test(h) ? '' : dom === '*' && dow === '*' ? 'daily'
            : dom === '*' && /^\d$/.test(dow) ? 'weekly' : dow === '*' && /^\d+$/.test(dom) && +dom <= 28 ? 'monthly' : '';
          if (shape === 'hourly' && c.p[0] === '0') e.freq = 'hourly';
          else if (shape && shape !== 'hourly' && n.getMinutes() === 0) Object.assign(e, { freq: shape, hour: n.getHours(), dow: n.getDay(), dom: n.getDate() });
        }
        this.schedEdit = e;
      },
      // The cron the pickers name: a local hour on a local day, read back in UTC.
      schedEditCron(){
        const e = this.schedEdit;
        if (!e) return '';
        if (e.freq === 'cron') return String(e.cron || '').trim().replace(/\s+/g, ' ');
        if (e.freq === 'hourly') return '0 * * * *';
        const now = new Date(), d = new Date(now.getFullYear(), now.getMonth(), 1, e.hour, 0);
        if (e.freq === 'monthly') d.setDate(e.dom);
        if (e.freq === 'weekly') d.setDate(1 + ((e.dow - d.getDay() + 7) % 7));
        const mh = d.getUTCMinutes() + ' ' + d.getUTCHours();
        return e.freq === 'daily' ? mh + ' * * *' : e.freq === 'weekly' ? mh + ' * * ' + d.getUTCDay() : mh + ' ' + d.getUTCDate() + ' * *';
      },
      schedEditPreview(){
        const cron = this.schedEditCron(), c = this.schedCron(cron), n = c && this.schedNext(c);
        if (!c || !n) return { text: 'Not a five-field cron expression that fires.', warn: true };
        return { text: this.schedWords(c) + ' (' + cron + '); next ' + n.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ', ' + this.schedEdit.status + '.', warn: false };
      },
      async schedSave(t){
        const e = this.schedEdit, cron = this.schedEditCron(), c = this.schedCron(cron);
        if (!e || !c) return;
        e.busy = true; e.err = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const cur = await gh.get(SCHED_TASKS, window.GH.FRESH);
          const lines = cur.text.split('\n'), head = window.Csv.parseLine(lines[0]);
          const ci = head.indexOf('schedule'), si = head.indexOf('status');
          const at = lines.findIndex((l, i) => i > 0 && window.Csv.parseLine(l)[0] === t.id);
          if (ci < 0 || si < 0 || at < 0) throw new Error('the registry has no ' + t.id + ' row with schedule and status cells');
          const cells = window.Csv.parseLine(lines[at]);
          if (cells[ci] !== (t.schedule || '') || cells[si] !== (t.status || ''))
            throw new Error('the row changed since this tab read it; reopen the tab and try again');
          cells[ci] = cron; cells[si] = e.status;
          lines[at] = cells.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',');
          await gh.req('contents/' + SCHED_TASKS, { method: 'PUT', body: JSON.stringify({
            message: 'Schedule ' + t.id + ': ' + this.schedWords(c) + ', ' + e.status + ' via Web Tools',
            content: this.b64(lines.join('\n')), sha: cur.sha, branch: ctxPrivRef() }) });
          t.schedule = cron; t.status = e.status;
          this.schedEdit = null;
          window.Alpine?.store?.('toast')?.('check', t.id + ': ' + this.schedWords(c) + ', ' + t.status, 'alert-success', 2500);
        } catch (err) {
          e.err = 'Not saved: ' + (err?.status === 409 ? 'the file changed since this tab read it; reopen the tab and try again' : (err?.message || err));
        } finally { e.busy = false; }
      },
      schedEntryPath(t){ return window.RepoAddress.parse(t.entry)?.path || t.entry || ''; },
      schedEntryUrl(t){
        const a = window.RepoAddress.parse(t.entry);
        return a?.ref ? window.RepoAddress.github.blob(a.repo, a.ref, a.path) : null;
      },
      // A Lenovo row keeps its failure count only until a run succeeds.
      schedFailing(t){ return t.runner === 'daemon' && !!this.schedDaemon?.[t.id]?.failures; },
      schedLastRun(t){
        const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        const d = t.runner === 'daemon' && this.schedDaemon?.[t.id];
        if (d) {
          if (this.schedFailing(t)) return 'Failing' + (d.failures > 1 ? ', ' + d.failures + ' tries' : '') + (d.tried ? ', last tried ' + when(d.tried) : '')
            + (d.fired ? '; last completed start ' + when(d.fired) : '') + (d.error ? '. ' + d.error : '.');
          return d.fired ? 'Last completed start: ' + when(d.fired) + '.' : '';
        }
        const s = this.schedState?.tasks?.[t.id];
        if (s) return 'Last run ' + when(s.last_run) + ': ' + s.outcome + (s.failures ? ', failed ' + s.failures + ' in a row' : '') + '.';
        const run = this.schedRuns[t.id]?.run;
        if (!run) return '';
        const BY = { workflow_dispatch: 'a dispatch', schedule: 'its own cron', push: 'a push', repository_dispatch: 'another repo' };
        return 'Last run ' + when(run.created_at) + ', started by ' + (BY[run.event] || run.event)
          + (run.conclusion && run.conclusion !== 'success' ? ': ' + run.conclusion : '') + '.';
      },
      schedReached(t, st){
        const r = this.schedState?.tasks?.[t.id]?.reached;
        return r && st.stage in r ? r[st.stage] : null;
      },

      // ── Tools: each harness's own tools, and its limits ────────────────────
      htools: null,
      htoolsLoading: false,
      htoolsErr: '',
      htoolKind: 'tools',
      htoolHarness: '',
      htoolFamily: '',
      htoolQ: '',
      htoolPick: '',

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
      // card, and the differences ride on it as badges. A dashed card is one no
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
        const [archive, pages, outputSkills] = await Promise.all([read(SKILL_ARCHIVE), read(PAGES_CATALOG), listOutputSkills()]);
        if (archive) window.SourcePeek?.seed(this.peek(SKILL_ARCHIVE), archive);
        const demos = {};
        for (const r of pages ? window.Csv.rows(pages) : [])
          if (r.top === 'skill-demos') demos[r.label] = r.title;
        this.skillExtras = { retired: archive ? window.Csv.rows(archive) : [], demos, outputSkills };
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
                 use: s.set === 'yours' && this.skillUseLabel(s.name)
                   ? { label: this.skillUseLabel(s.name), hint: this.skillUseHint(s.name), none: !this.skillUse(s.name) } : null,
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
      // The rows are skillSections, the list's own, so the two filters and the
      // search narrow both. With no token the use is unread and every square is
      // blank, which the legend says. Phone behaviour: a row's squares wrap.
      SKILL_USE: [
        { k: 'often', min: 10, n: '10 or more', tone: 'bg-primary border-primary' },
        { k: 'some', min: 2, n: '2 to 9', tone: 'bg-primary/50 border-primary/50' },
        { k: 'once', min: 1, n: '1', tone: 'bg-primary/20 border-primary/40' },
        { k: 'never', min: 0, n: 'none', tone: 'bg-base-100 border-dashed border-base-content/35' },
      ],
      get skillsUseHtml(){
        if (!this.skillsReg) return '';
        const known = !!this.skillUses, of = s => this.skillUse(s.name)?.sessions || 0, counts = {};
        const band = s => this.SKILL_USE.find(b => of(s) >= b.min);
        const rows = this.skillSections.map(g => ({ label: g.label, tip: g.gloss,
          items: g.rows.slice().sort((a, b) => of(b) - of(a) || a.name.localeCompare(b.name)).map(s => {
            const b = known ? band(s) : null;
            if (b) counts[b.k] = (counts[b.k] || 0) + 1;
            return { key: s.key, tone: b ? b.tone : 'bg-base-200 border-base-300', on: s.key === this.skillSel,
                     aria: s.name + (known ? ', ' + this.plural(of(s), 'recorded session') : '') };
          }) }));
        if (!rows.length) return '';
        return squareRows({ rows, label: 'Skills by subject, each toned by the recorded sessions that invoked it',
          legend: known ? '<span class="text-base-content/60">sessions that invoked it</span>'
              + this.SKILL_USE.map(b => swatch('border ' + b.tone, b.n, counts[b.k] || 0)).join('')
            : '<span class="text-base-content/60">a square is a skill; its use is read from the sessions cache, which needs a token</span>' });
      },
      skillsUseTap(e){
        const el = e.target.closest?.('[data-node]'), s = this.skillRowsAll.find(r => r.key === el?.getAttribute('data-node'));
        if (!s) return;
        const u = this.skillUse(s.name);
        this.showNodeTip(el, { key: 'skill:' + s.key, title: s.name, icon: 'ph-lightning', go: 'Show its card',
          lines: [!this.skillUses ? '' : u ? 'Invoked in ' + u.sessions + ' of ' + this.docReadsSessions + ' recorded sessions, last ' + (u.last || '').slice(0, 10)
            : 'Not invoked in the ' + this.docReadsSessions + ' recorded sessions', s.summary || ''].filter(Boolean),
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
          for (const r of retired) out.push({ id: 'retired:' + r.name, name: r.name, faded: true,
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
            for (const a of g.agents) out.push({ id: 'estate:' + a.repo + ':' + a.name, name: a.name, sub: g.repo,
              addr: window.SourcePeek?.addr(a.repo, '', '.claude/agents/' + a.name + '.md') || '', ctx: a.repo + ':' + a.name });
          }
        } else for (const a of this.agentDefs) out.push(this.agentItem(a));
        return out;
      },
      harnessBlob(addr){ return window.SourcePeek?.blobUrl?.(window.RepoAddress?.parse(addr)) || ''; },
      // The head row: the kit's own, with the GitHub icon after the name (the
      // source peek's convention, as the Comments strip has it).
      harnessHead(it, i, n, noun, tight){
        if (!it) return '';
        const base = window.linkedSwiper.head({ title: it.name }, i, n, noun, { deck: true, tight });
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
        return `<a href="?${esc(p.toString())}" data-harness-skill="${esc(name)}" class="font-mono hover:text-primary ${cls}">${esc(name)}</a>`;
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
          it.command ? `<code class="text-sm text-primary/80">${esc(it.command)}</code>` : '',
          ...it.badges.map(b => `<span class="badge badge-sm ${esc(b.tone || '')}"${b.tip ? ` data-title-tip="${esc(b.tip)}"` : ''}>${esc(b.label)}</span>`),
          it.use ? `<span class="text-sm ${it.use.none ? 'text-warning/70' : 'text-base-content/40'}"${it.use.hint ? ` data-title-tip="${esc(it.use.hint)}"` : ''}>${esc(it.use.label)}</span>` : '',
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
        ].filter(Boolean).join('');
        return `<div data-harness-card="${esc(it.id)}" class="flex min-w-0 flex-col gap-4">`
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
            await renderDoc(scratch, a.path, out.text, { repo: a.repo, ref: a.ref || 'main', path: a.path, url: this.harnessBlob(it.addr) });
            if (doc.isConnected) {
              doc.replaceChildren(...scratch.childNodes);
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
      // An inline reader's place in its skill's text: the paragraph its
      // roster anchor names, tinted and scrolled to the top of the card.
      harnessAnchor(doc, anchor){
        const want = anchor.replace(/\*\*/g, '').replace(/[.:]$/, '').trim().toLowerCase();
        if (!want) return;
        const hit = [...doc.querySelectorAll('p, li, h2, h3, h4')].find(n => n.textContent.trim().toLowerCase().startsWith(want));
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
      // two in-app links are caught once, on the document: a preloaded skill
      // opens that skill's card in the Skills tab, a program chip its program.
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
          if (!sk && !pg && !bu) return;
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          if (bu && !window.__app?.goDocs) return;
          e.preventDefault();
          for (const root of document.querySelectorAll('[data-harness-root]')) HARNESS_DECK.get(root)?.close?.();
          if (bu) return window.__app.goDocs('default');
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
      get skillGroupCounts(){
        const rows = this.skillRowsAll.filter(r => this.skillHit(r, { group: '' }));
        const keys = [...this.skillGroupOrder, ...(rows.some(r => !r.group) ? [NO_GROUP] : [])];
        return keys.map(g => ({ key: g, label: this.skillGroupVocab(g, 'label'), gloss: this.skillGroupVocab(g, 'gloss'),
                                n: rows.filter(r => g === NO_GROUP ? !r.group : r.group === g).length }));
      },
      get skillGroupAll(){ return this.skillRowsAll.filter(r => this.skillHit(r, { group: '' })).length; },
      get skillSetOrder(){ return ['all', 'yours', 'estate', 'outside']; },
      showSkillSet(key){ return this.skillSet === 'all' || this.skillSet === key; },
      skillSetLabel(key){
        return { all: 'All', yours: 'Yours', estate: 'Estate', outside: 'Third-party' }[key] || key;
      },
      // One line per set, carrying the rule rather than the history: what
      // installs it, and what that costs.
      skillSetGloss(key){
        return {
          all: 'Every skill the estate holds or follows: yours, the ones other repos commit, and third parties. A dashed card is one no session loads.',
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
      // Yours first, then the estate, then third parties, each in source order.
      get skillSections(){
        const rows = this.skillShown;
        return [...this.skillGroupOrder, NO_GROUP]
          .map(g => ({ key: g, label: this.skillGroupVocab(g, 'label'),
                       gloss: this.skillGroupVocab(g, 'gloss'),
                       rows: rows.filter(r => g === NO_GROUP ? !r.group : r.group === g) }))
          .filter(s => s.rows.length);
      },
      toolsLoading: false,
      toolsErr: '',
      hookRules: null,      // docs/commit-rules.csv rows, read beside the harness registry
      hookEvents: null,
      hookTip: null, hookTipPosition: '',
      _hookTipRun: 0, _hookTipWire: null, _hookTipAnchor: null,
      hookLoading: false,
      hookErr: '',
      // Tools (map-tools-arrivals): a lane per harness over the months the
      // registry dates an arrival in; a bar is as tall as the tools that
      // arrived that month, against the fullest month of any lane. Undated
      // tools are counted in the lane's label, not drawn.
      toolsMonth(m){ const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleString([], { month: 'short', year: 'numeric' }); },
      get toolsArrivalsSvg(){
        const tools = this.htools?.tools || [], w = Math.round(this.figW.tools || 0);
        const dated = tools.filter(t => /^\d{4}-\d{2}/.test(t.arrived || ''));
        if (!dated.length || !w) return '';
        const esc = window.esc, ym = t => t.arrived.slice(0, 7), idx = m => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo - 1; };
        const lo = Math.min(...dated.map(t => idx(ym(t)))), hi = Math.max(...dated.map(t => idx(ym(t)))), n = hi - lo + 1;
        const lanes = HARNESSES.map(h => ({ ...h, rows: tools.filter(t => t.harness === h.k) })).filter(l => l.rows.length);
        const cell = (l, i) => l.rows.filter(t => /^\d{4}-\d{2}/.test(t.arrived || '') && idx(ym(t)) === i);
        const max = Math.max(1, ...lanes.flatMap(l => Array.from({ length: n }, (_, j) => cell(l, lo + j).length)));
        const LH = 46, BH = 26, step = w / n, bw = Math.max(2, step - 2), H = lanes.length * LH + 16;
        let g = '';
        for (let j = 0; j < n; j++) { const i = lo + j; if (i % 12 === 0 || j === 0) {
          const x = (j * step).toFixed(1);
          g += `<line x1="${x}" y1="0" x2="${x}" y2="${H - 16}" stroke="currentColor" stroke-opacity=".12"/>`
            + `<text x="${(+x + 3).toFixed(1)}" y="${H - 3}" font-size="12" fill="currentColor" fill-opacity=".6">${i % 12 === 0 ? Math.floor(i / 12) : this.toolsMonth(Math.floor(i / 12) + '-' + (i % 12 + 1))}</text>`; } }
        lanes.forEach((l, k) => { const y = k * LH, undated = l.rows.filter(t => !/^\d{4}-\d{2}/.test(t.arrived || '')).length;
          g += `<text x="${w}" y="${y + 13}" text-anchor="end" font-size="13" fill="currentColor"><tspan font-weight="600">${esc(l.n)}</tspan><tspan fill-opacity=".6"> ${l.rows.length}${undated ? ' · ' + undated + ' undated' : ''}</tspan></text>`
            + `<line x1="0" y1="${y + LH - 2}" x2="${w}" y2="${y + LH - 2}" stroke="currentColor" stroke-opacity=".12"/>`;
          for (let j = 0; j < n; j++) { const hit = cell(l, lo + j); if (!hit.length) continue;
            const m = Math.floor((lo + j) / 12) + '-' + String((lo + j) % 12 + 1).padStart(2, '0'), h = Math.max(2, hit.length / max * BH), x = j * step + 1;
            g += `<g data-node="${esc(l.k + '|' + m)}" role="button" tabindex="0" class="cursor-pointer" aria-label="${esc(l.n + ', ' + this.toolsMonth(m) + ': ' + this.plural(hit.length, 'tool'))}">`
              + `<rect x="${(j * step).toFixed(1)}" y="${y + LH - 2 - BH}" width="${step.toFixed(1)}" height="${BH}" fill="transparent"/>`
              + `<rect x="${x.toFixed(1)}" y="${(y + LH - 2 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="var(--color-primary)" fill-opacity=".75"/></g>`; } });
        return `<svg viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" class="block max-w-full" role="group" aria-label="Tools by the month each arrived, a lane for each harness">${g}</svg>`;
      },
      toolsArrivalsTap(e){
        const el = e.target.closest?.('[data-node]'), k = el?.getAttribute('data-node') || '';
        const [harness, m] = k.split('|'), h = HARNESSES.find(x => x.k === harness);
        if (!h || !m) return;
        const hit = (this.htools?.tools || []).filter(t => t.harness === harness && (t.arrived || '').startsWith(m)).sort((a, b) => a.arrived.localeCompare(b.arrived) || a.name.localeCompare(b.name));
        this.showNodeTip(el, { key: k, title: h.n + ' · ' + this.toolsMonth(m), icon: h.i, go: 'Show ' + h.n + ' in the list',
          run: () => { this.htoolKind = 'tools'; this.htoolFamily = ''; this.htoolHarness = harness; },
          lines: [this.plural(hit.length, 'tool') + ' arrived', hit.map(t => t.name).join(', ')] });
      },
      async loadToolsReg(){
        if (this.toolsReg || this.toolsLoading) return;
        this.toolsLoading = true;
        this.toolsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(TOOLS_MANIFEST)).text;
          const parsed = { tools: window.Csv.rows(raw).map(t => ({
            ...t, lines: +t.lines || 0, callers: window.Csv.list(t.callers || ''),
            emits: t.emits === 'yes', named: t.named === 'yes', tested: t.tested === 'yes',
          })) };
          if (!parsed.tools.length) throw new Error('no tools block');
          window.SourcePeek?.seed(this.peek(TOOLS_MANIFEST), raw);
          this.toolsReg = parsed;
          // Non-fatal on its own: the rules open one row, and a missing file
          // costs that row its list.
          try {
            const rulesRaw = (await gh.get(HOOK_RULES)).text;
            window.SourcePeek?.seed(this.peek(HOOK_RULES), rulesRaw);
            this.hookRules = window.Csv.rows(rulesRaw).map(r => ({
              ...r, sources: window.Csv.list(r.sources), outputs: window.Csv.list(r.outputs),
            }));
          } catch { this.hookRules = null; }
        } catch (e) {
          this.toolsErr = 'Harness registry load failed: ' + (e?.message || e);
        } finally { this.toolsLoading = false; }
      },
      // The rail: every folder that holds a registry row, counts rolled up to
      // ancestors, with the blank-role count as the second figure. The
      // invocation filter re-weights it.
      get harnessFolders(){
        const agg = new Map();
        for (const t of (this.toolsReg?.tools || [])) {
          const hit = this.harnessHit(t);
          let dir = t.layer;
          while (dir) {
            if (!agg.has(dir)) agg.set(dir, { n: 0, blank: 0 });
            if (hit) { const a = agg.get(dir); a.n++; if (!t.role) a.blank++; }
            dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
          }
        }
        return [...agg.entries()].sort(([a], [b]) => a.localeCompare(b))
          .map(([dir, a]) => ({
            dir, ...a,
            name: dir.slice(dir.lastIndexOf('/') + 1),
            depth: dir.split('/').length - 1,
          }));
      },
      // A trigger folds its routes: the prefixed families (npm:showing,
      // git:pre-commit, ci:pull_request) match on the family, the bare routes
      // exactly.
      harnessHit(t){
        if (!this.harnessInvoke) return true;
        const reach = this.harnessTriggers.get(t.path) || {};
        return this.harnessInvoke === 'none' ? !Object.keys(reach).length : this.harnessInvoke in reach;
      },
      // path -> { events?, hand? }: each trigger a file reaches, valued '' for
      // its own route or the caller it reaches the trigger through. The suite
      // (node/test/) runs by npm test and in test.yml, so it carries both; a
      // document stands for a reader running the command it gives.
      get harnessTriggers(){
        const tools = this.toolsReg?.tools || [];
        if (HARNESS_REACH.has(tools)) return HARNESS_REACH.get(tools);
        const by = new Map(tools.map(t => [t.path, t]));
        const own = inv => AUTOMATION_TRIGGERS.find(x => x.routes && x.routes.some(r => routeMatch(inv, r)))?.k || '';
        const memo = new Map();
        const visit = (p, trail) => {
          if (memo.has(p)) return memo.get(p);
          if (trail.has(p)) return {};
          trail.add(p);
          const t = by.get(p), out = {};
          const k = t ? own(t.invocation) : '';
          if (k) out[k] = '';
          for (const c of t?.callers || []) {
            const up = c === 'node/test/' ? { events: '', hand: '' } : c.endsWith('.md') ? { hand: '' } : visit(c, trail);
            for (const key of Object.keys(up)) if (!(key in out)) out[key] = c;
          }
          trail.delete(p);
          memo.set(p, out);
          return out;
        };
        const reach = new Map(tools.map(t => [t.path, visit(t.path, new Set())]));
        HARNESS_REACH.set(tools, reach);
        return reach;
      },
      // The caller a file reaches the picked trigger through, named for the
      // file list; blank when the file's own route is the trigger.
      harnessVia(t){
        const via = (this.harnessTriggers.get(t.path) || {})[this.harnessInvoke];
        return !via ? '' : via === 'node/test/' ? 'the test suite' : via.split('/').pop();
      },
      // caller -> the files it runs, for the Events view.
      get harnessCallees(){
        const out = new Map();
        for (const t of this.toolsReg?.tools || []) for (const c of t.callers) out.set(c, [...(out.get(c) || []), t]);
        return out;
      },
      get automationTriggers(){
        const rows = this.toolsReg?.tools;
        const reach = rows ? this.harnessTriggers : null;
        return AUTOMATION_TRIGGERS.map(t => ({ ...t,
          count: t.k === 'all' ? (rows ? rows.length : null)
            : t.k === 'scheduled' ? (this.schedTasks ? this.schedTasks.length : null)
            : !rows ? null
            : t.k === 'none' ? rows.filter(f => !Object.keys(reach.get(f.path) || {}).length).length
            : rows.filter(f => t.k in (reach.get(f.path) || {})).length,
        })).filter(t => t.count !== 0);
      },
      triggerOn(t){
        if (t.tab) return this.mapTab === t.tab;
        return this.mapTab === 'harness' && (t.k === 'all' ? !this.harnessInvoke : this.harnessInvoke === t.k);
      },
      // A view trigger opens its address; a file trigger filters the inventory
      // (a second tap clears it) and moves the rail to the folder holding most
      // of its files when the open folder holds none.
      pickTrigger(t){
        if (t.tab) return this.setTab(t.tab);
        if (this.mapTab !== 'harness') this.setTab('harness');
        this.harnessInvoke = t.k === 'all' || this.harnessInvoke === t.k ? '' : t.k;
        if (this.harnessDirFiles.length) return;
        const by = new Map();
        for (const f of this.toolsReg?.tools || []) if (this.harnessHit(f)) by.set(f.layer, (by.get(f.layer) || 0) + 1);
        const best = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
        if (best) this.harnessDir = best[0];
      },
      async loadHarnessTools(){
        if (this.htools || this.htoolsLoading) return;
        this.htoolsLoading = true;
        this.htoolsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [tools, limits] = await Promise.all([gh.get(HARNESS_TOOLS), gh.get(HARNESS_LIMITS)]);
          window.SourcePeek?.seed(this.peek(HARNESS_TOOLS), tools.text);
          window.SourcePeek?.seed(this.peek(HARNESS_LIMITS), limits.text);
          this.htools = { tools: window.Csv.rows(tools.text), limits: window.Csv.rows(limits.text) };
        } catch (e) {
          this.htoolsErr = 'Harness tools load failed: ' + (e?.message || e);
        } finally { this.htoolsLoading = false; }
        this.loadPropsReg();
      },
      htoolVocab(reg, property, value, field){
        const row = (this.propsReg?.vocab || []).find(x => x.registry === reg && x.property === property && x.value === value);
        return row?.[field] || (field === 'label' ? value : '');
      },
      // The rows the kind, the search and the family pick, before the harness
      // pick, so the harness chips count what a pick would show.
      htoolBase(kind){
        const q = this.htoolQ.trim().toLowerCase();
        const rows = kind === 'limits' ? this.htools?.limits || [] : (this.htools?.tools || [])
          .filter(t => !this.htoolFamily || t.family === this.htoolFamily);
        return rows.filter(r => !q || [r.name, r.summary, r.subject].some(v => String(v || '').toLowerCase().includes(q)));
      },
      get htoolKinds(){
        return [{ k: 'tools', n: 'Tools', i: 'ph-hammer', count: this.htoolBase('tools').length },
                { k: 'limits', n: 'Limits', i: 'ph-gauge', count: this.htoolBase('limits').length }];
      },
      get htoolHarnesses(){
        const base = this.htoolBase(this.htoolKind);
        return HARNESSES.map(h => ({ ...h, count: base.filter(r => r.harness === h.k).length }))
          .filter(h => h.count || this.htoolHarness === h.k);
      },
      get htoolFamilies(){
        const tools = (this.htools?.tools || []).filter(t => !this.htoolHarness || t.harness === this.htoolHarness);
        const order = (this.propsReg?.vocab || []).filter(v => v.registry === 'harness-tools' && v.property === 'family').map(v => v.value);
        return (order.length ? order : [...new Set(tools.map(t => t.family))]).map(f => ({
          k: f, n: this.htoolVocab('harness-tools', 'family', f, 'label'), i: this.htoolVocab('harness-tools', 'family', f, 'icon') || 'ph-circle',
          gloss: this.htoolVocab('harness-tools', 'family', f, 'gloss'), count: tools.filter(t => t.family === f).length,
        })).filter(f => f.count);
      },
      // One group per harness, newest arrival first and the undated last, so
      // a group reads as what came when.
      get htoolGroups(){
        const rows = this.htoolBase(this.htoolKind).filter(r => !this.htoolHarness || r.harness === this.htoolHarness);
        const by = (a, b) => (b.arrived || '').localeCompare(a.arrived || '') || a.name.localeCompare(b.name);
        return HARNESSES.map(h => ({ ...h, rows: rows.filter(r => r.harness === h.k).sort(by) })).filter(g => g.rows.length);
      },
      get htoolShown(){ return this.htoolGroups.reduce((n, g) => n + g.rows.length, 0); },
      get htoolTotal(){ return (this.htoolKind === 'limits' ? this.htools?.limits : this.htools?.tools)?.length || 0; },
      // A tool's name split at its server, `claude-code-remote:add_repo`.
      htoolName(r){ const i = r.name.lastIndexOf(':'); return i < 0 ? ['', r.name] : [r.name.slice(0, i + 1), r.name.slice(i + 1)]; },
      htoolDate(r){ return r.arrived ? (BASIS_MARK[r.basis] || '') + r.arrived : ''; },
      htoolBasisTip(r, reg){
        if (!r.basis) return 'No source gives a date';
        const gloss = this.htoolVocab(reg, 'basis', r.basis, 'gloss');
        return this.htoolVocab(reg, 'basis', r.basis, 'label') + (r.version ? ' ' + r.version : '') + (gloss ? ': ' + gloss : '');
      },
      htoolHref(v){ return !v ? null : /^https?:/.test(v) ? v : window.RepoAddress.github.blob(this.hub(), 'main', v.split('#')[0]) + (v.includes('#') ? '#' + v.split('#')[1] : ''); },
      htoolSession(r){ return r.first_use_session ? 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + r.first_use_session : null; },
      // A pick opens the rows in view as a deck, one row per slide: its
      // fields, its date's basis and the evidence behind it, as Harness >
      // Automation opens its files. Docked, the list stays tappable, so a
      // second pick in the same kind re-aims the open deck rather than
      // stacking another.
      async openHtoolDeck(r){
        const kind = this.htoolKind, reg = kind === 'limits' ? 'harness-limits' : 'harness-tools';
        const list = this.htoolGroups.flatMap(g => g.rows);
        const key = r2 => r2.harness + '+' + r2.name;
        const start = Math.max(0, list.findIndex(x => key(x) === key(r)));
        this.htoolPick = key(r);
        if (this._htoolDeck && this._htoolDeckKind === kind && this._htoolDeckList === list.map(key).join('|')) {
          return this._htoolDeck.deck.go(start);
        }
        this._htoolDeck?.close?.();
        if (!window.swipeDeck && window.gh?.load) {
          try { await window.gh.load('kits/swipe-deck.js'); } catch { /* fall through */ }
        }
        if (!window.swipeDeck) return;
        const esc = window.esc;
        const hn = h => HARNESSES.find(x => x.k === h)?.n || h;
        const title = x => kind === 'limits' ? x.name : this.htoolName(x)[1];
        const sub = x => [hn(x.harness), kind === 'limits' ? x.subject : this.htoolName(x)[0].replace(/:$/, '')].filter(Boolean).join(' · ');
        const src = kind === 'limits' ? HARNESS_LIMITS : HARNESS_TOOLS;
        const link = { href: this.htoolHref(src), icon: 'ph-github-logo', title: 'Open ' + src + ' on GitHub' };
        const a = (href, text) => href ? '<a class="link link-primary break-words" target="_blank" rel="noopener" href="' + esc(href) + '">' + esc(String(text).replace(/^https?:\/\//, '')) + '</a>' : esc(text);
        const row = (label, val) => val ? '<dt class="text-sm text-base-content/60 pt-0.5">' + esc(label) + '</dt><dd class="min-w-0 text-base break-words">' + val + '</dd>' : '';
        const basis = x => x.basis ? esc(this.htoolVocab(reg, 'basis', x.basis, 'label'))
          + (this.htoolVocab(reg, 'basis', x.basis, 'gloss') ? '<span class="block text-sm text-base-content/60">' + esc(this.htoolVocab(reg, 'basis', x.basis, 'gloss')) + '</span>' : '') : '';
        const render = (i, slide) => {
          const x = list[i];
          const famIcon = this.htoolVocab(reg, 'family', x.family, 'icon') || 'ph-circle';
          const famGloss = this.htoolVocab(reg, 'family', x.family, 'gloss');
          const fields = kind === 'limits'
            ? row('Constrains', '<span class="badge badge-sm badge-ghost font-mono">' + esc(x.subject) + '</span>')
              + row('Recorded', esc(x.arrived || 'undated'))
              + row('Checked', esc(x.checked))
              + row('Retired', x.retired ? '<span class="text-warning">' + esc(x.retired) + ', no longer observed</span>' : '')
              + row('Basis', basis(x))
              + row('Evidence', x.evidence ? a(this.htoolHref(x.evidence), x.evidence) : '<span class="text-base-content/50">none recorded</span>')
              + row('Reasoning', x.prose ? a(this.htoolHref(x.prose), x.prose) : '')
            : row('Family', '<span class="inline-flex items-center gap-1.5"><i class="ph ' + esc(famIcon) + '" aria-hidden="true"></i>' + esc(this.htoolVocab(reg, 'family', x.family, 'label')) + '</span>'
                + (famGloss ? '<span class="block text-sm text-base-content/60">' + esc(famGloss) + '</span>' : ''))
              + row('Arrived', x.arrived ? esc(this.htoolDate(x)) : '<span class="text-base-content/50">undated</span>')
              + row('Version', x.version ? '<span class="font-mono">' + esc(x.version) + '</span>' : '')
              + row('Basis', basis(x) || '<span class="text-base-content/50">No source gives a date</span>')
              + row('Evidence', x.evidence ? a(this.htoolHref(x.evidence), x.evidence) : '<span class="text-base-content/50">none recorded</span>')
              + row('First called', x.first_use ? (this.htoolSession(x) ? a(this.htoolSession(x), x.first_use + ' in session ' + x.first_use_session) : esc(x.first_use)) : '');
          slide.innerHTML = '<div class="flex flex-col gap-5 pb-8" data-htool-slide="' + esc(key(x)) + '">'
            + '<p class="text-lg">' + esc(x.summary || '') + '</p>'
            + '<dl class="grid grid-cols-[7.5rem_minmax(0,1fr)] max-sm:grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-3">' + fields + '</dl>'
            + '</div>';
        };
        // Alpine proxies an assigned handle, so a generation, not identity,
        // says whether the deck closing is still the current one.
        const token = this._htoolDeckToken = (this._htoolDeckToken || 0) + 1;
        let handle = null;
        handle = window.swipeDeck.open({
          count: list.length, start,
          title: title(list[start]), subtitle: sub(list[start]),
          icon: kind === 'limits' ? 'ph-gauge' : 'ph-hammer', link,
          index: i => ({ title: title(list[i]), subtitle: list[i].summary || '' }),
          render,
          onSlide: i => { handle?.setTitle(title(list[i])); handle?.setSubtitle(sub(list[i])); this.htoolPick = key(list[i]); },
          onClose: () => { if (this._htoolDeckToken === token) { this._htoolDeck = null; this.htoolPick = ''; } },
        });
        this._htoolDeck = handle;
        this._htoolDeckKind = kind;
        this._htoolDeckList = list.map(key).join('|');
        return handle;
      },
      async loadHookEvents(){
        if (this.hookEvents || this.hookLoading) return;
        this.hookLoading = true;
        this.hookErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [events, hooks] = await Promise.all([gh.get(HOOK_EVENTS), gh.get(CTX_HOOKS)]);
          window.SourcePeek?.seed(this.peek(HOOK_EVENTS), events.text);
          this.hookEvents = { events: window.Csv.rows(events.text), hooks: JSON.parse(hooks.text).hooks || {} };
        } catch (e) {
          this.hookErr = 'Hook events load failed: ' + (e?.message || e);
        } finally { this.hookLoading = false; }
        this.loadPropsReg();
      },
      // The board: phases in the order the registry first names them, each
      // event with the registrations on it. A registration names the script
      // its command runs; the dispatcher's own row lists the session-*.sh
      // files it runs, which docs/harness.csv routes as session:SessionStart.
      get hookBoard(){
        if (!this.hookEvents) return null;
        const tools = this.toolsReg?.tools || [];
        const role = path => tools.find(t => t.path === path)?.role || '';
        const regs = [];
        for (const [event, entries] of Object.entries(this.hookEvents.hooks)) {
          for (const entry of entries) for (const h of entry.hooks || []) {
            const m = String(h.command || '').match(/\/hooks\/([\w.-]+)/);
            const path = m ? 'skills/hooks/' + m[1] : '';
            regs.push({ key: event + '|' + (entry.matcher || '') + '|' + (path || h.command), event, matcher: entry.matcher || '',
              path, name: m ? m[1] : String(h.command || h.type || ''), role: role(path), rules: [],
              runs: m?.[1] === 'session-dispatch.sh' ? tools.filter(t => routeMatch(t.invocation, 'session')).map(t => ({ path: t.path, role: t.role }))
                : tools.filter(t => (t.callers || []).includes(path)).map(t => ({ path: t.path, role: t.role })) });
          }
        }
        const label = key => (this.propsReg?.vocab || []).find(v => v.registry === 'hook-events' && v.property === 'phase' && v.value === key)?.label || key;
        const phases = [];
        for (const e of this.hookEvents.events) {
          let ph = phases.find(p => p.key === e.phase);
          if (!ph) phases.push(ph = { key: e.phase, label: label(e.phase), events: [], used: 0 });
          const hooks = regs.filter(r => r.event === e.event);
          // The release month, as Mar '26: the apostrophe keeps the year from
          // reading as a day. The registry keeps the whole date.
          const month = e.released ? new Date(e.released + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + " '" + e.released.slice(2, 4) : '';
          ph.events.push({ ...e, hooks, month });
          if (hooks.length) ph.used++;
        }
        return { phases, total: this.hookEvents.events.length, used: phases.reduce((n, p) => n + p.used, 0), registrations: regs.length };
      },
      // The kinds of event, in the order a change meets them. Claude Code's is
      // the board above; the others group docs/harness.csv's event-fired files
      // by the event their route names, in EVENT_WORDS's order.
      get eventKinds(){
        const tools = this.toolsReg?.tools;
        if (!tools) return null;
        // A git hook's filename is its event, so a file under an env or git
        // event is named by its path rather than repeating the event.
        // What a file runs is listed under it, except the commit hook's, whose
        // rules already say it.
        const runsOf = p => p === HOOK_PATH ? [] : (this.harnessCallees.get(p) || []).map(x => ({ path: x.path, role: x.role }));
        const item = t => ({ key: t.path, path: t.path, name: /^(env|git):/.test(t.invocation) ? t.path : t.path.split('/').pop(), role: t.role, matcher: '',
          runs: runsOf(t.path), rules: t.path === HOOK_PATH ? (this.hookRules || []) : [] });
        const kind = (key, label, icon, split) => {
          const words = EVENT_WORDS[key], by = new Map();
          for (const t of tools) if (routeMatch(t.invocation, key))
            for (const ev of split(t.invocation.slice(key.length + 1))) by.set(ev, [...(by.get(ev) || []), item(t)]);
          const order = Object.keys(words);
          const rank = ev => order.includes(ev) ? order.indexOf(ev) : order.length;
          const events = [...by.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
            .map(ev => ({ event: ev, summary: words[ev] || '', hooks: by.get(ev) }));
          const files = new Set(events.flatMap(e => e.hooks.map(h => h.path))).size;
          return { key, label, icon, events, count: this.plural(files, 'file') + ' on ' + this.plural(events.length, 'event') };
        };
        const board = this.hookBoard;
        return [
          kind('env', 'Environment build', 'ph-package', s => [s]),
          board && { key: 'claude', label: 'Claude Code', icon: 'ph-lightning', phases: board.phases,
            count: board.used + ' of ' + board.total + ' events have a hook' },
          kind('git', 'Git', 'ph-git-commit', s => [s]),
          kind('ci', 'GitHub Actions', 'ph-github-logo', s => s.split('+')),
        ].filter(Boolean);
      },
      get eventFileCount(){
        const reach = this.harnessTriggers;
        return (this.toolsReg?.tools || []).filter(t => 'events' in (reach.get(t.path) || {})).length;
      },
      // ── A hook file's panel-tip ──────────────────────────────────────────
      // The Context tab's contract (showCtxTip): hover opens after 140 ms on a
      // fine pointer, a click or a tap pins, kits/panel-tip.js closes it. Keyed
      // by path; a registration whose command names no file is keyed by its
      // command and shows only where it runs.
      // The panel's content as a chain rather than as labelled rows: what
      // starts the file, the file, and what it starts, joined by arrows that
      // say "runs" so no label has to. A file a dispatcher runs takes its
      // place after the dispatcher.
      get hookTipRow(){
        const path = this.hookTip?.path;
        if (!path) return null;
        const t = (this.toolsReg?.tools || []).find(x => x.path === path);
        const base = p => p.split('/').pop();
        const regs = [];
        for (const k of this.eventKinds || []) for (const e of k.phases ? k.phases.flatMap(p => p.events) : k.events)
          for (const h of e.hooks) regs.push({ event: e.event, matcher: h.matcher, h });
        const when = r => r.event + (r.matcher && !/^(\.\*|\*)$/.test(r.matcher) ? ' (' + r.matcher.split('|').join(', ') + ')' : '');
        const eventsOf = p => [...new Set(regs.filter(r => (r.h.path || r.h.name) === p).map(when))]
          .map(text => ({ key: text, text, path: '' }));
        const callers = [...new Map(regs.filter(r => r.h.runs.some(x => x.path === path))
          .map(r => [r.h.path, { key: r.h.path, text: base(r.h.path), path: r.h.path }])).values()];
        const runs = [...new Map(regs.filter(r => (r.h.path || r.h.name) === path).flatMap(r => r.h.runs)
          .map(x => [x.path, { key: x.path, text: base(x.path), path: x.path }])).values()];
        const self = [{ key: path, text: base(path), path }];
        const chain = callers.length
          ? [eventsOf(callers[0].path), callers, self]
          : [eventsOf(path), self, runs].filter(st => st.length);
        return {
          path, name: base(path), file: path.includes('/'), chain,
          folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1).replaceAll('/', '/\u200b') : '',
          role: (t?.role || '').replace(/^./, c => c.toUpperCase()).replace(/([^.])$/, '$1.'),
        };
      },
      async showHookTip(path, anchor){
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        const panel = this.$refs.hookTipPanel;
        if (!panel || !anchor?.isConnected || this.mapTab !== 'events') return;
        if (!this._hookTipWire && window.PanelTip) this._hookTipWire = window.PanelTip.wire(panel, {
          onClose: () => this.closeHookTip(), except: ['[data-hook-tip-trigger]'], label: 'Hook file'
        });
        this._hookTipAnchor = anchor;
        // Placed by the kit against the anchor: under it where it fits, else on
        // the roomier side, capped to that room (PanelTip.place).
        const vh = document.documentElement.clientHeight;
        const place = (t) => window.PanelTip ? window.PanelTip.place(anchor, t, { width: 384, maxHeight: Math.min(vh - 24, 480), gutter: 12, edge: 12, gap: 6 }).style : '';
        this.hookTipPosition = place(null);
        const run = ++this._hookTipRun;
        this.hookTip = { path };
        this.$nextTick(() => {
          if (run !== this._hookTipRun || !this.hookTip) return;
          this.hookTipPosition = place(panel);
          panel.focus({ preventScroll: true });
        });
      },
      // A file's name: its panel-tip opens; the same name again closes it.
      toggleHookTip(path, anchor){
        if (this.hookTip?.path === path) return this.closeHookTip(true);
        return this.showHookTip(path, anchor);
      },
      closeHookTip(focus = false){
        if (!this.hookTip) return;
        this.hookTip = null;
        if (focus && this._hookTipAnchor?.isConnected) this._hookTipAnchor.focus({ preventScroll: true });
      },
      readHookTip(){
        const path = this.hookTip?.path;
        this.closeHookTip();
        if (path) this.openHookDeck({ path });
      },
      openHookDeck(h){
        const seen = new Map();
        for (const k of this.eventKinds || []) for (const e of k.phases ? k.phases.flatMap(p => p.events) : k.events)
          for (const x of e.hooks) for (const f of [x, ...x.runs]) if (f.path && !seen.has(f.path)) seen.set(f.path, { path: f.path, role: f.role });
        const files = [...seen.values()];
        return this.openFileDeck(files, Math.max(0, files.findIndex(f => f.path === h.path)), {
          icon: 'ph-lightning', key: 'events', context: 'Events',
          label: x => ({ title: x.path.split('/').pop(), subtitle: x.role || '' }),
        });
      },
      get harnessDirFiles(){
        return (this.toolsReg?.tools || []).filter(t =>
          this.harnessHit(t) && t.layer === this.harnessDir);
      },
      get toolTotals(){
        const rows = this.toolsReg?.tools || [];
        return {
          files: rows.length,
          named: rows.filter(t => t.named).length,
          tested: rows.filter(t => t.tested).length,
          blank: rows.filter(t => !t.role).length,
        };
      },
      // The Harness Automation subview's door: a folder rail, a selected folder,
      // and its direct files as filtered.
      openHarnessDeck(t){
        const files = this.harnessDirFiles;
        return this.openFileDeck(files, files.findIndex(f => f.path === t.path), {
          icon: 'ph-wrench', key: 'harness:' + this.harnessDir,
          label: (x) => ({ title: this.toolTitle(x), subtitle: x.role || '' }),
        });
      },
      toolTitle(t){ return t.path.split('/').pop(); },
      invokeTone(inv){ const fam = PREFIXED_INVOKE.find(p => inv.startsWith(p + ':')); return INVOKE_TONE[fam || inv] || 'badge-ghost'; },
    };
  });
}
if (window.Alpine?.data) registerMapHarness();
else document.addEventListener('alpine:init', registerMapHarness);
(window.__mapParts = window.__mapParts || {}).harness = true;
