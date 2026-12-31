// map-harness.js: the Map's Automation, Triggers and Scheduled tabs (map.js, MAP_PARTS), in a file of their own.
// What runs on and around a session: the executables of docs/harness.csv, and
// the events and schedules that start them. They share the trigger row, the
// roles and routes, and the hook registrations.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapHarness() {
  Alpine.data('mapHarness', function () {
    const {
      useRef, TOOLS_MANIFEST, esc, tally, mapStickGroup, treeOpener, mapToolbar, mapChip, mapChipOn,
      mapChipOff, ctxPrivRef, CTX_HOOKS, SCHED_TASKS, readSchedTasks, schedCron, schedNext, schedPrev, schedWords,
      schedLocal, schedWhen, schedDay, schedStamp, SCHED_DAYS, tipPanel, memo,
    } = window.MapUi;
    // What runs when, and one open panel's answer, each read by many bindings.
    const kindsOf = memo(), tipRowOf = memo();

    // The Scheduled tab: the scheduled tasks registry, which lives in the
    // registry repo beside the runner's state, so it is read with a token.
    const SCHED_STAGES = 'data/design/scheduled-task-stages.csv';
    const SCHED_STATE = 'state/scheduled-tasks.json';
    // The Lenovo daemon's own run state: per row, the firing it last ran for,
    // and the failure count and error while a row is failing.
    const SCHED_DAEMON = 'state/scheduled-daemon.json', SCHED_DAEMON_REF = 'background';
    // The rules the commit hook runs, one row each. The harness registry has
    // one row for the hook; this is what that row opens to.
    const HOOK_RULES = 'docs/commit-rules.csv';
    const HOOK_PATH = '.githooks/pre-commit';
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
    // The Automation tab's trigger row: what starts a thing running. All files,
    // On demand and No route filter the file inventory and carry its counts.
    // Event and Schedule open views of their own, ?tab=events and
    // ?tab=scheduled (WITHIN, map.js), which list other things, so they stand
    // after a rule with a go-to arrow and no count. A file counts under its own
    // route's trigger and under every trigger of what runs it
    // (docs/harness.csv's callers), so a helper the commit hook runs counts as
    // running on an event, and a file can count under more than one.
    const AUTOMATION_TRIGGERS = [
      { k: 'all', n: 'All files', i: 'ph-files' },
      { k: 'hand', n: 'On demand', i: 'ph-hand-pointing', routes: ['npm', 'argv', 'driver'],
        gloss: 'someone runs it: a package.json script, a file with a shebang, a screenshot scenario, a command a document gives, or something run that way calls it' },
      { k: 'none', n: 'No route', i: 'ph-warning',
        gloss: 'nothing the derivation can see runs it: no event, no command, no caller; the warning state' },
      { k: 'events', n: 'Event', i: 'ph-lightning', tab: 'events', routes: ['env', 'session', 'hook', 'git', 'ci'],
        gloss: 'runs when an event happens, itself or through what runs it: the environment build, a Claude Code event, a git event, or a GitHub Actions event' },
      { k: 'scheduled', n: 'Schedule', i: 'ph-clock-clockwise', tab: 'scheduled',
        gloss: 'a task the scheduled-tasks registry times, run by a workflow or a Claude scheduled task' },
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
    // An event's registrations under the matcher each is on, those with none
    // first.
    const groupsOf = (hooks) => {
      const by = new Map([['', []]]);
      for (const h of hooks) { const m = /^(\.\*|\*)$/.test(h.matcher) ? '' : h.matcher; by.set(m, [...(by.get(m) || []), h]); }
      return [...by].map(([matcher, list]) => ({ matcher, hooks: list })).filter(g => g.hooks.length);
    };

    // An event's row on the Events view, whatever its kind: the event and
    // what it means, then what runs on it, a matcher where Claude Code takes
    // one, the files the dispatcher runs, and the commit hook's rules, listed
    // open under pre-commit. A Claude Code event also links to its section of
    // the hooks reference and names the release that added it. Its sentence, its
    // files and the rules' sentences all wrap to the pane, so none is read by
    // dragging a tall block sideways. Files stand under the matcher they are
    // registered on. An event whose sentence only says its name again keeps it
    // in the name's tip, as every event does its release.
    const eventRows = (list) => `<template x-for="e in ${list}" :key="e.event">
                      <div class="py-2.5 border-b border-base-200 min-w-0" data-part="item" :data-hook-event="e.event">
                       <div>
                        <div :class="e.hooks.length ? '' : 'text-base-content/45'">
                          <template x-if="e.version">
                            <a :href="'https://code.claude.com/docs/en/hooks#' + e.event.toLowerCase()" target="_blank" rel="noopener"
                               class="font-medium hover:text-primary hover:underline" data-hook-release
                               :data-title-tip="e.summary + '. Added in Claude Code ' + e.version + ', published ' + e.released + (e.basis === 'package' ? '; no changelog line names it, so this is the first package whose code does' : ', per its changelog')" data-part="title"><span x-text="e.event"></span><i class="ph ph-arrow-square-out ml-1 text-sm text-base-content/45" aria-hidden="true"></i></a>
                          </template>
                          <template x-if="!e.version"><span class="font-medium" data-part="title" x-text="e.event"></span></template>
                          <span x-show="e.self_named !== 'yes'" :class="e.hooks.length ? 'text-base-content/60' : ''" data-part="summary" x-text="' · ' + e.summary"></span>
                          <span x-show="e.version && hookOrder === 'new'" class="text-sm tabular-nums text-base-content/60 whitespace-nowrap" data-part="meta" x-text="' · ' + e.version"></span>
                        </div>
                        <div x-show="e.hooks.length" class="flex flex-col gap-1 mt-1.5" data-part="body">
                          <template x-for="g in e.groups" :key="g.matcher">
                          <div class="flex flex-col gap-1 min-w-0" :class="g.matcher && 'mt-1 first:mt-0'" :data-hook-matcher="g.matcher">
                          <span x-show="g.matcher" class="font-mono text-xs text-base-content/60 break-all" x-text="g.matcher.replaceAll('|', ' · ')"></span>
                          <template x-for="h in g.hooks" :key="h.key">
                            <div class="min-w-0 pl-3 border-l-2 border-primary/60" :data-hook-script="h.name">
                              <div class="flex items-baseline gap-x-2 flex-wrap">
                                <button type="button" data-hook-tip-trigger :data-hook-file="h.path || h.name"
                                        @click="tipToggle('hookTip', { path: h.path || h.name }, $el)"
                                        @mouseenter="hookLit = h.path || h.name" @mouseleave="hookLit = ''" :class="(hookLit || hookTip?.path) === (h.path || h.name) && 'bg-primary/15 rounded-sm'"
                                        aria-haspopup="dialog" aria-controls="map-hook-tip" :aria-expanded="hookTip?.path === (h.path || h.name)"
                                        class="text-primary hover:underline text-left break-all" x-text="h.name"></button>
                                <span x-show="h.parts > 1" class="text-sm text-base-content/60 whitespace-nowrap" x-text="'in ' + h.parts + ' parts'"></span>
                              </div>
                              <template x-for="c in h.calls" :key="c.word">
                                <div class="flex items-baseline gap-x-2 text-sm text-base-content/60">
                                  <span class="whitespace-nowrap" x-text="c.word"></span>
                                  <span class="flex items-baseline gap-x-2 flex-wrap min-w-0">
                                  <template x-for="r in c.files" :key="r.path">
                                    <button type="button" data-hook-tip-trigger :data-hook-file="r.path"
                                            @click="tipToggle('hookTip', { path: r.path }, $el)"
                                            @mouseenter="hookLit = r.path" @mouseleave="hookLit = ''" :class="(hookLit || hookTip?.path) === (r.path) && 'bg-primary/15 rounded-sm'"
                                        aria-haspopup="dialog" aria-controls="map-hook-tip" :aria-expanded="hookTip?.path === r.path"
                                            class="text-primary hover:underline text-left break-all" x-text="r.path.split('/').pop()"></button>
                                  </template>
                                  </span>
                                </div>
                              </template>
                              <p x-show="h.path === HOOK_PATH && hookRulesErr" class="text-sm text-error" x-text="hookRulesErr"></p>
                              <template x-if="h.rules.length">
                                <ol class="mt-1.5 @4xl:columns-2 gap-x-8 text-sm" data-hook-rules>
                                  <template x-for="r in h.rules" :key="r.rule">
                                    <li class="flex gap-2 min-w-0 break-inside-avoid mb-1.5">
                                      <span class="w-5 shrink-0 text-right tabular-nums text-base-content/50" x-text="r.order"></span>
                                      <span class="min-w-0">
                                        <span class="font-medium" :data-title-tip="r.kind + ' rule; ' + (r.written === 'main' ? 'runs on main after each push' : r.sources.length ? 'runs when ' + r.sources.join(', ') + ' changes' : 'runs on every commit') + '; runs ' + r.command + (r.outputs.length ? '; writes ' + r.outputs.join(', ') : '')" x-text="r.rule"></span>
                                        <span x-show="r.kind === 'check'" class="badge badge-xs badge-ghost" data-title-tip="prints a warning and writes nothing">check</span>
                                        <span x-show="r.written === 'main'" class="badge badge-xs badge-ghost" data-title-tip="refresh-derived.yml writes it on main; a commit runs it only when it changes the script itself">main only</span>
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
                          </template>
                        </div>
                       </div>
                      </div>
                    </template>`;

    // A hook file's panel, opened by a tap on its name in an event row: its
    // folder over its name, what it does, and the chain of what runs it and
    // what it runs. At z-82: over the FAB, under the peek.
    const hookInspector = `<div id="map-hook-tip" ${tipPanel('hookTip', 'hookTipPanel')} data-hook-tip-panel :aria-label="hookTipRow ? hookTipRow.name : 'Hook file'"
                 class="fixed z-[82] rounded-xl border border-base-300 bg-base-100 shadow-lg p-4 overflow-y-auto overscroll-contain">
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
                  <template x-for="line in hookTipRow.chains" :key="line.key">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm min-w-0" data-hook-chain>
                    <template x-for="(stage, i) in line.stages" :key="i">
                      <div class="flex items-center gap-x-2 min-w-0">
                        <span x-show="i && !(line.uses && i === line.stages.length - 1)" class="text-base-content/40" role="img" aria-label="runs">→</span>
                        <span x-show="i && line.uses && i === line.stages.length - 1" class="text-base-content/60">uses</span>
                        <div class="flex flex-col gap-0.5 min-w-0">
                          <template x-for="x in stage" :key="x.key">
                            <div class="min-w-0">
                              <template x-if="x.path && x.path !== hookTipRow.path">
                                <button type="button" data-hook-tip-trigger @click="tipShow('hookTip', { path: x.path }, tipAnchor('hookTip'))" class="text-primary hover:underline text-left break-all" x-text="x.text"></button>
                              </template>
                              <template x-if="x.path === hookTipRow.path"><span class="font-semibold break-all" x-text="x.text"></span></template>
                              <template x-if="!x.path"><span class="text-base-content/60" x-text="x.text"></span></template>
                            </div>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                  </template>
                </div>
              </template>
            </div>`;

    // The toolbar Automation's three addresses share: the file inventory
    // (?tab=harness), the events (?tab=events) and the schedule
    // (?tab=scheduled). Its filter row is what starts a thing running; the
    // inventory's folder rail stays the structure under it.
    const automationToolbar = mapToolbar({ show: "mapTab !== 'scheduled'", html: `<button type="button" x-show="mapTab === 'harness' && toolsReg && (toolTotals.blank || harnessBlank)" @click="toggleHarnessBlank()" :aria-pressed="harnessBlank" data-harness-blank
                            class="${mapChip}" :class="harnessBlank ? '${mapChipOn}' : '${mapChipOff}'"><i class="ph ph-note-blank text-base" aria-hidden="true"></i><span>Undescribed</span><span class="text-sm tabular-nums" x-text="toolTotals.blank"></span></button>
                  <span x-show="mapTab === 'harness' && toolsReg && !harnessInvoke && triggerOverlap" class="text-sm text-base-content/60 tabular-nums" x-text="triggerOverlap + ' run both on demand and on an event'"></span>
                  <span x-show="(mapTab === 'events' && eventKinds) || (mapTab === 'harness' && harnessInvoke === 'events')" class="join" role="group" aria-label="Which event files" data-event-reach>
                    <button type="button" @click="mapTab === 'events' || setTab('events')" :aria-pressed="mapTab === 'events'" class="btn btn-sm join-item" :class="mapTab === 'events' && 'btn-active'">Registered <span class="tabular-nums font-normal" x-show="eventListedCount" x-text="eventListedCount"></span></button>
                    <button type="button" @click="mapTab === 'harness' || eventFilesByFolder()" :aria-pressed="mapTab === 'harness'" data-event-all-files class="btn btn-sm join-item" :class="mapTab === 'harness' && 'btn-active'">With what they call <span class="tabular-nums font-normal" x-text="eventFileCount"></span></button></span>` },
      `<span class="sr-only">What starts a file running</span>
                  <template x-for="t in automationTriggers" :key="t.k">
                    <span class="contents"><span x-show="t.k === 'events'" class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                    <button type="button" @click="pickTrigger(t)" :aria-pressed="triggerOn(t)" :data-automation-trigger="t.k"
                            x-effect="triggerOn(t) && $nextTick(() => revealTab($el))"
                            :data-title-tip="t.gloss || null"
                            class="${mapChip}" :class="triggerOn(t) ? '${mapChipOn}' : '${mapChipOff}'">
                      <i class="ph text-base" :class="t.i" aria-hidden="true"></i>
                      <span x-text="t.n"></span>
                      <i x-show="t.tab && !triggerOn(t)" class="ph ph-arrow-right" aria-hidden="true"></i>
                      <span x-show="!t.tab && t.count !== null && mapTab === 'harness'" class="text-sm tabular-nums"
                            :class="t.k === 'none' && t.count ? 'badge badge-sm badge-warning' : (triggerOn(t) ? 'text-primary/70' : 'text-base-content/60')" x-text="t.count"></span>
                    </button></span>
                  </template>`);
    // harnessTriggers walks the whole caller graph, and the Harness tab asks it
    // once per file (harnessHit), so it is kept per tools array. load replaces
    // toolsReg whole, which starts a new entry.
    const HARNESS_REACH = new WeakMap();

    return {
      // Scheduled reads the private registry, and Triggers may have been refused
      // a public read without a token.
      tokenReads() { if (['scheduled', 'events'].includes(this.mapTab)) return this.tabReads(this.mapTab); },
      tabLeft() { this.tipClose('hookTip'); },
      tabAbout() {
        if (this.mapTab === 'scheduled') return { notes: ["Each task's timing is set in the registry's schedule column, except a Claude scheduled task's, which the account sets and the column copies. scheduled-tasks.yml runs hourly and starts each GitHub Actions task within the hour its schedule names; the Lenovo starts its own. The registry's times are UTC; this tab's are local."] };
      },

      // A tab's lists are drawn from its first opening, not while another is read.
      autoSeen: {},
      tabReads(tab) {
        this.autoSeen[tab] = true;
        const P = [];
        switch (tab) {
          case 'scheduled':
            P.push(this.loadScheduled(), this.loadToolsReg()); break;
          case 'events':
            P.push(this.loadMapKit()); P.push(this.loadHookEvents()); P.push(this.loadToolsReg()); break;
          case 'harness':
            P.push(this.loadToolsReg()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add, config, rows }) {
        switch (this.mapTab) {
          case 'scheduled':
            this.SCHED_FILES.forEach(p => add(p, 'Private registry', 'Requires a token', this.registry(), ctxPrivRef()));
            add(SCHED_STATE, 'Run state', 'Requires a token', this.registry(), ctxPrivRef());
            add(SCHED_DAEMON, 'Lenovo run state', 'Requires a token', this.registry(), SCHED_DAEMON_REF);
            add('.github/workflows/scheduled-tasks.yml', 'Workflow'); add('python/scheduled-tasks.py', 'Runner'); break;
          case 'harness':
            add(TOOLS_MANIFEST); add(TOOLS_BUILDER, 'Builder'); add(HOOK_RULES, 'Commit rules'); break;
          case 'events':
            add(HOOK_EVENTS); add(CTX_HOOKS, 'Hook registrations'); add(TOOLS_MANIFEST, 'Roles and routes'); add(HOOK_RULES, 'Commit rules'); break;
        }
      },

      template: `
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
            <div x-show="hookErr || toolsErr" class="text-base text-error font-mono" x-text="[hookErr, toolsErr].filter(Boolean).join(' ')"></div>
            <div data-at="diagram-map-events-chain" x-init="figMeasure('events', $el)">${treeOpener('map-events-chain', 'eventsChainSvg', 'eventsChainTap')}</div>
            ${hookInspector}
            <template x-if="autoSeen.events && eventKinds">
              <div class="flex flex-col gap-10" data-pattern="list" data-part="list" data-event-board>
                <template x-for="kind in eventKinds" :key="kind.key">
                  <div class="min-w-0" :data-event-kind="kind.key">
                    <div class="flex items-baseline gap-2 border-b border-base-300 pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                      <i class="ph text-base-content/60 self-center" :class="kind.icon" aria-hidden="true"></i>
                      <h3 class="text-base font-semibold" x-text="kind.label"></h3>
                      <span x-show="kind.phases" class="join ml-auto" role="group" aria-label="Order of the events">
                        <button type="button" @click="hookOrder = 'phase'" :aria-pressed="hookOrder === 'phase'" class="btn btn-sm join-item" :class="hookOrder === 'phase' && 'btn-active'">By phase</button>
                        <button type="button" @click="hookOrder = 'new'" :aria-pressed="hookOrder === 'new'" class="btn btn-sm join-item" :class="hookOrder === 'new' && 'btn-active'">Newest first</button></span>
                    </div>
                    <template x-if="kind.phases">
                      <div class="grid grid-cols-1 @2xl:grid-cols-2 @6xl:grid-cols-4 gap-x-8 gap-y-6 items-start mt-3" data-hook-board>
                        <template x-for="ph in hookOrder === 'new' ? kind.months : kind.phases" :key="ph.key">
                          <div class="min-w-0" :data-hook-phase="ph.key">
                            <div class="flex items-baseline gap-2 pb-1 border-b border-base-200" data-part="group">
                              <h4 class="text-sm font-semibold text-base-content/70" x-text="ph.label"></h4>
                              <span class="text-sm text-base-content/60 tabular-nums" data-part="meta" x-text="ph.used + ' of ' + plural(ph.events.length, 'event')"></span>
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
          <section x-show="mapTab==='scheduled'">
            ${automationToolbar}

            <div x-show="schedLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="schedErr" class="text-sm text-base-content/60 border border-dashed border-base-300 rounded-lg p-3 mb-4" x-text="schedErr"></p>
            <p x-show="schedLeftOut" class="text-sm text-warning mb-4" :data-title-tip="schedLeftOut?.tip" x-text="schedLeftOut?.text"></p>
            <div x-show="schedTasks" class="flex flex-wrap items-center gap-2 mb-2" data-sched-day>
              <div class="join">
                <button type="button" class="btn btn-sm join-item" @click="schedDate = ''" :aria-pressed="!schedDate" :class="!schedDate && 'btn-active'">All days</button>
                <button type="button" class="btn btn-sm join-item" @click="schedDate = schedToday()" :aria-pressed="schedDate === schedToday()" :class="schedDate === schedToday() && 'btn-active'">Today</button>
                <button type="button" class="btn btn-sm join-item btn-square" @click="schedStep(-1)" aria-label="The day before"><i class="ph ph-caret-left" aria-hidden="true"></i></button>
                <button type="button" class="btn btn-sm join-item btn-square" @click="schedStep(1)" aria-label="The day after"><i class="ph ph-caret-right" aria-hidden="true"></i></button>
              </div>
              <input type="date" x-model="schedDate" class="input input-sm w-auto" aria-label="Show one day">
              <span x-show="schedDate" class="text-sm text-base-content/70" x-text="schedDate && new Date(schedDate + 'T12:00').toLocaleDateString([], { weekday: 'long' }) + ', ' + plural(schedShown.length, 'task')"></span>
            </div>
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
                    <div class="flex flex-col">
                      <template x-for="t in g.rows" :key="t.id">
                        <div class="border-b border-base-300/70 px-1 py-2.5 min-w-0 hover:bg-base-200/40" data-part="item" :data-sched-task="t.id" x-data="{ open: false }"
                             @mouseenter="schedMark(t.id)" @mouseleave="schedMark('')">
                         <!-- One set of columns for every task: what it is,
                              when it starts, what it keeps, its last run. -->
                         <div class="grid grid-cols-1 @4xl:grid-cols-[16rem_13rem_minmax(0,1fr)_15rem] gap-x-5 gap-y-1 items-start">
                          <div class="min-w-0">
                            <div class="flex items-baseline gap-x-2 gap-y-1 flex-wrap">
                              <span class="size-2.5 rounded-full shrink-0" :style="'background:' + SCHED_TONES[schedTone(t)]" aria-hidden="true"></span>
                              <span class="text-base font-semibold break-all" data-part="title" x-text="t.id"></span>
                              <span x-show="schedOnMain(t)" class="text-sm text-base-content/70 whitespace-nowrap">main after a merge</span>
                              <span x-show="t.status !== 'on'" class="badge badge-sm" :class="SCHED_STATUS[t.status]?.cls || 'badge-ghost'"
                                    :data-title-tip="SCHED_STATUS[t.status]?.gloss || null" x-text="t.status"></span>
                              <span x-show="['late', 'failing'].includes(schedTone(t))" class="badge badge-sm" :class="schedFailing(t) ? 'badge-error' : 'badge-warning'" x-text="schedTone(t)"></span>
                              <span class="badge badge-sm badge-ghost" :data-title-tip="SCHED_AUTHORITY[t.authority] || null" x-text="t.authority"></span>
                            </div>
                            <a x-show="schedEntryUrl(t)" :href="schedEntryUrl(t)" target="_blank" rel="noopener"
                               class="text-sm text-base-content/60 hover:text-primary hover:underline break-all" x-text="schedEntryPath(t).split('/').pop()"></a>
                          </div>
                          <div class="min-w-0" data-part="meta">
                            <span class="text-base" :class="schedWhen(t).warn && 'text-warning'" x-text="schedWhen(t).words"></span>
                            <button x-show="t.runner === 'hosted' && hasToken() && schedEdit?.id !== t.id" @click="schedEditOpen(t)"
                                    class="btn btn-ghost btn-xs btn-square align-baseline hover:text-primary" data-title-tip="Change its schedule or status"
                                    aria-label="Change its schedule or status"><i class="ph ph-pencil-simple"></i></button>
                            <div x-show="schedWhen(t).next" class="text-sm text-base-content/60" x-text="schedWhen(t).next"></div>
                            <template x-for="line in schedAlso(t)" :key="line.text">
                              <p x-show="open || !line.more" class="text-sm" :class="line.warn ? 'text-warning' : 'text-base-content/60'" x-text="line.text"></p>
                            </template>
                          </div>
                          <div class="min-w-0">
                            <button type="button" @click="open = !open" :aria-expanded="open" class="cursor-pointer w-full text-left hover:text-primary">
                              <span class="text-base" :class="open ? '' : 'line-clamp-2'" data-part="summary" x-text="t.keeps"></span></button>
                            <button type="button" x-show="(schedStages[t.id] || []).length" @click="open = !open" :aria-expanded="open"
                                    class="cursor-pointer text-left text-sm text-base-content/70 hover:text-primary" data-sched-stages>
                              <template x-for="(st, i) in schedStages[t.id] || []" :key="st.order"><span><span x-show="i" aria-hidden="true"> → </span><span x-text="st.stage"></span><span x-show="schedReached(t, st) !== null" class="tabular-nums text-base-content/60" x-text="' ' + schedReached(t, st)"></span></span></template>
                              <i class="ph" :class="open ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i></button>
                          </div>
                          <p class="text-sm break-words" :class="[schedFailing(t) ? 'text-error' : 'text-base-content/70', open ? '' : 'line-clamp-3']" data-part="last-run" x-text="schedLastRun(t)"></p>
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
                          <template x-if="open && (schedStages[t.id] || []).length">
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
          <section x-show="mapTab==='harness'" x-effect="toolPick; toolsReg; revealTool()">
            ${automationToolbar}
            <div x-show="toolsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="toolsErr" class="text-base text-error font-mono" x-text="toolsErr"></div>
            <template x-if="autoSeen.harness && toolsReg">
              <div class="flex flex-col gap-4">

                <div class="flex flex-col @3xl:flex-row gap-4">
                  <!-- The folder rail: the tree as it exists on disk under a
                       row for all of it, counts rolled up to ancestors. The
                       bar is the share of a folder's files with an authored
                       role, its warning part the files with none. -->
                  <nav class="@3xl:w-80 shrink-0" aria-label="harness folders" data-slot="frame:rail-filter" data-harness-rail>
                    <div class="flex items-center gap-2 px-2 pr-9 pb-1 text-xs text-base-content/60"><span class="grow">Folder</span><span>files</span><span class="w-14 text-right">described</span></div>
                    <div class="flex flex-col gap-0.5">
                      <template x-for="f in harnessFolders" :key="f.dir">
                        <div class="flex items-center gap-1" :style="'padding-left:' + f.depth + 'rem'">
                          <!-- node/test/ answers to the Tests tab's registry. -->
                          <button type="button" x-show="f.tests" @click="setTab('tests')" data-harness-tests class="cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-lg flex-1 min-w-0 text-left hover:bg-base-200">
                            <i class="ph ph-test-tube shrink-0" aria-hidden="true"></i><span class="text-base font-medium" x-text="f.name"></span><span class="ml-auto text-sm text-primary">Tests <i class="ph ph-arrow-right" aria-hidden="true"></i></span></button>
                          <button type="button" x-show="!f.tests" @click="pickHarnessDir(f.dir)" :aria-pressed="harnessDir === f.dir" :data-harness-folder="f.dir"
                                  class="cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-lg flex-1 min-w-0 text-left transition-colors"
                                  :class="harnessDir === f.dir ? 'bg-primary/10 text-primary' : (f.n ? 'hover:bg-base-200' : 'opacity-40 hover:bg-base-200')">
                            <i class="ph shrink-0" :class="harnessDir === f.dir ? 'ph-folder-open' : 'ph-folder'"></i>
                            <span class="text-base font-medium truncate" x-text="f.name"></span>
                            <span class="ml-auto text-sm tabular-nums shrink-0"
                                  :class="harnessDir === f.dir ? 'text-primary/80' : 'text-base-content/60'"
                                  x-text="f.n"></span>
                            <span class="w-14 shrink-0 flex h-1.5 rounded-full overflow-hidden" :class="f.n && 'bg-warning'" :data-title-tip="f.n ? (f.n - f.blank) + ' of ' + f.n + ' described' : null">
                              <span class="h-full bg-base-content/45" :style="'width:' + (f.n ? 100 * (f.n - f.blank) / f.n : 0) + '%'"></span></span>
                          </button>
                          <a x-show="!f.tests" :href="folderGh(f.dir)" target="_blank" rel="noopener"
                             :data-title-tip="'Open ' + (f.dir || f.name) + ' on GitHub'"
                             class="text-base-content/45 hover:text-primary shrink-0 px-1">
                            <i class="ph ph-github-logo"></i></a>
                        </div>
                      </template>
                    </div>
                  </nav>

                  <!-- The files the picked folder's number counts: its own,
                       then each subfolder's under its name. -->
                  <div class="min-w-0 flex-1 scroll-mt-4" data-harness-files>
                    <div class="flex items-center gap-2 flex-wrap mb-1">
                      <h3 class="text-base font-semibold" x-text="harnessDir ? harnessDir + '/' : 'All folders'"></h3>
                      <span class="text-sm text-base-content/60 tabular-nums" x-text="harnessDirFiles.length"></span>
                      <!-- The folder's files, as a deck. -->
                      <button type="button" x-show="harnessDirFiles.length"
                              @click="openHarnessDeck(harnessDirFiles[0])"
                              class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                              :data-title-tip="'Read ' + plural(harnessDirFiles.length, 'file') + ' one at a time'">
                        <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>
                      <button type="button" @click="openerReveal('[data-harness-rail]')" class="@3xl:hidden ml-auto min-h-11 cursor-pointer text-sm text-primary hover:underline">Folders ↑</button>
                    </div>
                    <template x-for="g in harnessDirGroups" :key="g.dir">
                    <div class="min-w-0">
                    <button type="button" x-show="g.dir !== harnessDir" @click="pickHarnessDir(g.dir)" data-part="group"
                            class="cursor-pointer w-full text-left mt-4 mb-1 pb-1 border-b border-base-300 text-sm font-semibold hover:text-primary"><span x-text="g.dir + '/'"></span> <span class="font-normal text-base-content/60 tabular-nums" x-text="g.files.length"></span></button>
                    <!-- Declared a List with named parts (data/ui-units/codebook.md,
                         "Declaring a pattern in markup"); nothing at runtime
                         reads the attributes. The invocation chips and the
                         folder rail are the frame's filters, not part of the
                         list. -->
                    <div class="grid grid-cols-1 @4xl:grid-cols-2 gap-x-8 gap-y-1"
                         data-pattern="list" data-part="list">
                      <template x-for="t in g.files" :key="t.path">
                        <div class="flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-base-200/60 group [content-visibility:auto] [contain-intrinsic-size:auto_9rem]" data-part="item"
                             :data-map-item="t.path" :aria-current="t.path === toolPick ? 'true' : null"
                             :class="t.path === toolPick && 'ring-1 ring-primary'">
<!-- Only a file that writes carries a mark. -->
                          <i class="ph mt-1 w-4 text-base-content/60 shrink-0" data-part="meta" :class="t.emits && 'ph-pen-nib'"
                             :data-title-tip="t.emits ? (t.layer === '.github/workflows' ? 'emits: its run pushes a commit' : 'emits: writes a file') : null"></i>
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2 flex-wrap">
                              <button type="button" class="text-base font-medium hover:text-primary text-left"
                                      :data-title-tip="'Read ' + t.path + ' here'" data-part="title"
                                      @click="openHarnessDeck(t)" x-text="toolTitle(t)"></button>
                              <!-- Wraps rather than clips: a workflow with four
                                   triggers (activity-cache.yml) ran its badge
                                   off a phone's edge at a fixed badge height. -->
                              <span class="badge badge-sm badge-outline h-auto max-w-full whitespace-normal break-words"
                                    data-part="meta" :class="invokeTone(t.invocation)"><i x-show="invokeIcon(t)" class="ph" :class="invokeIcon(t)" :role="invokeWords(t) ? null : 'img'" :aria-label="invokeWords(t) ? null : 'run by its own path'" :data-title-tip="invokeWords(t) ? null : 'run by its own path'"></i><span x-show="invokeWords(t)" x-text="invokeWords(t)"></span></span>
                              <!-- Under a picked trigger the file reaches through
                                   what runs it, the caller it reaches it by. -->
                              <span x-show="harnessVia(t) && t.invocation !== 'imported'" class="text-sm text-base-content/60" data-part="meta"
                                    x-text="'via ' + harnessVia(t)"></span>
                              <span x-show="t.named" role="img" aria-label="a Markdown file names this file" data-part="meta"
                                    class="text-base text-base-content/60 leading-none" data-title-tip="a Markdown file names this file"><i class="ph ph-book-open-text" aria-hidden="true"></i></span>
                              <span x-show="!t.tested && t.invocation !== 'driver'" class="text-sm text-base-content/60" data-part="meta"
                                    data-title-tip="no file under node/test/ names it">no test</span>
                              <!-- A workflow whose run lands a commit, which is
                                   the fact the ci badge beside it cannot say:
                                   it names when the file runs, not what the run
                                   leaves behind. -->
                              <span x-show="t.emits && t.layer === '.github/workflows'" data-part="meta"
                                    class="text-sm text-base-content/60"
                                    data-title-tip="its run pushes a commit to this repository">commits</span>
                            </div>
                            <p x-show="t.role" class="text-base text-base-content/70" data-part="summary" x-text="t.role"></p>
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
                             class="text-base-content/30 hover:text-primary transition-colors shrink-0 mt-1">
                            <i class="ph ph-github-logo"></i></a>
                        </div>
                      </template>
                    </div>
                    </div>
                    </template>
                  </div>
                </div>

              </div>
            </template>
          </section>
      `,

      HOOK_PATH,
      // Events (map-events-chain): the kinds of event in the order a change
      // meets them, as eventKinds lists them; under each, the events that
      // have something on them and how many files.
      get eventsChainSvg(){
        const kinds = this.eventKinds, D = this.mapKit && window.Diagram, w = Math.round(this.figW.events || 0);
        if (!kinds || !D || !w) return '';
        const nodes = kinds.map(k => {
          const events = (k.phases ? k.phases.flatMap(p => p.events) : k.events).filter(e => e.hooks.length);
          return { key: k.key, title: k.label, sub: this.plural(k.files, 'file'), tone: 'plain', lines: events.map(e => e.event + ' · ' + new Set(e.hooks.map(h => h.path || h.name)).size), lineKeys: events.map(e => e.event) };
        });
        const f = D.chain(nodes, { width: w, min: 150, then: 'then' });
        return `<svg viewBox="0 0 ${f.w} ${f.h}" width="${f.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="What runs when: the kinds of event in order, each with the events that run something">${f.svg}</svg>`;
      },
      // A tap on an event's line goes to its row, one on the rest of a box to
      // the kind's section. The phases stand under each other on a phone, so
      // the section's head can be screens above the event.
      eventsChainTap(e){
        const k = window.Diagram?.keyAt(e), line = k && window.Diagram.lineAt(e);
        const kind = '[data-event-kind="' + CSS.escape(k || '') + '"]', row = line && kind + ' [data-hook-event="' + CSS.escape(line) + '"]';
        if (k) this.openerReveal(row && this.$root.querySelector(row) ? row : kind);
      },
      // Scheduled (map-scheduled-day): a day, in the reader's own time as the
      // schedule pickers speak it, with a lane for each thing that runs
      // tasks (schedGroups). A task that starts once in the day is a dot at
      // its minute, filled where it runs every day and a ring where its cron
      // names days of the week, of the month or months; one that starts up
      // to 48 times is a tick at each start, beside its name; one that starts
      // more often is a bar over its hours carrying its name and the minutes
      // between starts, outlined under the same rule as the ring. With a day
      // picked, only what starts on that day is drawn, all of it filled. A
      // task a session start runs stands under the clock. Colour is the
      // task's status, or the warning colour when its last due start left no
      // run (schedLate), or the error colour while a Lenovo job is failing. A
      // mark opens the node tip.
      SCHED_TONES: { on: 'var(--color-primary)', dry: 'var(--color-accent)', off: 'color-mix(in oklab, var(--color-base-content) 35%, var(--color-base-100))',
        late: 'var(--color-warning)', failing: 'var(--color-error)' },
      schedTone(t){ return this.schedFailing(t) ? 'failing' : this.schedLate(t) ? 'late' : t.status in this.SCHED_TONES ? t.status : 'off'; },
      get schedDayHtml(){
        const tasks = this.schedShown, w = Math.round(this.figW.scheduled || 0);
        if (!this.schedTasks || !w) return '';
        // A repeated task's name stands left of its ticks where the pane has
        // room, else over them.
        const side = w >= 640, esc = window.esc, off = -new Date().getTimezoneOffset() / 60, L = side ? 116 : 14, R = 6;
        const X = h => L + (((h + off) % 24 + 24) % 24) / 24 * (w - L - R);
        const named = this.schedGroups.filter(g => g.key !== 'session-start'), clockless = this.schedGroups.filter(g => g.key === 'session-start');
        let y = 0, body = '';
        for (const g of named) {
          const rows = g.rows.map(t => ({ t, at: this.schedStarts(t) }));
          body += `<text x="0" y="${y + 12}" font-size="12" font-weight="600" fill="currentColor">${esc(g.label)}<tspan dx="6" font-weight="400" fill-opacity="0.6">${rows.length}</tspan>`
            + (g.key === 'hosted' ? `<tspan dx="8" font-weight="400" fill-opacity="0.7">due times, each started within the hour</tspan>` : '') + '</text>';
          y += 18;
          const dots = [], runs = [], bare = [];
          for (const { t, at } of rows) {
            if (!at) { bare.push(t); continue; }
            const c = this.schedCron(t.schedule), some = !this.schedDate && c.p.slice(2).some(f => f !== '*');
            if (at.length === 1) dots.push({ t, x: X(at[0][0] + at[0][1] / 60), some });
            else runs.push({ t, at, hs: [...new Set(at.map(a => a[0]))], some, band: at.length > 48, gap: Math.round(60 / c.sets[0].size) });
          }
          const open = t => `<g data-node="${esc('task:' + t.id)}" role="button" tabindex="0" aria-label="${esc(t.id)}" class="cursor-pointer outline-none data-lit:text-[var(--color-base-content)]" color="${this.SCHED_TONES[this.schedTone(t)]}">`;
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
          // A task that starts more than 48 times a day has a bar of its own,
          // one rectangle per unbroken run of local hours. Its name and the
          // minutes between its starts stand in the bar where they fit, else
          // before it.
          const hourW = (w - L - R) / 24;
          for (const r of runs.filter(r => r.band)) {
            const at = r.hs.map(h => Math.round((X(h) - L) / hourW * 100) / 100).sort((a, b) => a - b), spans = [];
            for (const h of at) spans.at(-1)?.[1] === h ? spans.at(-1)[1] = h + 1 : spans.push([h, h + 1]);
            const words = r.t.id + ' · ' + r.gap + ' min', long = spans.reduce((a, b) => b[1] - b[0] > a[1] - a[0] ? b : a), room = words.length * 6 + 10, inside = (long[1] - long[0]) * hourW > room;
            const x0 = L + long[0] * hourW, before = x0 >= room;
            body += open(r.t) + `<rect x="${L}" y="${y}" width="${w - L - R}" height="16" fill="transparent"/>`
              + spans.map(([a, b]) => `<rect x="${(L + a * hourW).toFixed(1)}" y="${y + 1}" width="${((b - a) * hourW).toFixed(1)}" height="14" ${r.some ? 'fill="var(--color-base-100)" stroke="currentColor" stroke-width="1.5"' : 'fill="currentColor"'}/>`).join('')
              + `<text x="${(inside ? x0 + 5 : before ? x0 - 5 : L + long[1] * hourW + 5).toFixed(1)}" y="${y + 11.8}" font-size="11" font-weight="600" ${inside || !before ? '' : 'text-anchor="end" '}fill="${inside && !r.some ? 'var(--color-base-100)' : 'var(--color-base-content)'}">${esc(words)}</text></g>`;
            y += 18;
          }
          for (const r of runs.filter(r => !r.band)) {
            const top = side ? 0 : 12, h = 13 + top;
            const marks = r.at.map(([h, m]) => { const x = X(h + m / 60).toFixed(1); return `<path d="M${x} ${y + top + 1}V${y + top + 11}" stroke="currentColor" stroke-width="1.5"/>`; }).join('');
            body += open(r.t) + `<rect x="0" y="${y}" width="${w - R}" height="${h - 1}" fill="transparent"/><text x="${side ? L - 8 : L}" y="${y + 10}" font-size="11" ${side ? 'text-anchor="end" ' : ''}fill="var(--color-base-content)">${esc(r.t.id)}</text>${marks}</g>`;
            y += h;
          }
          bare.forEach((t, i) => { body += open(t) + `<rect x="0" y="${y + i * 15}" width="${w}" height="15" fill="transparent"/><rect x="1" y="${y + i * 15 + 3}" width="8" height="8" rx="1.5" fill="currentColor"/>`
            + `<text x="14" y="${y + i * 15 + 11}" font-size="12" fill="var(--color-base-content)">${esc(t.id + ' · no schedule')}</text></g>`; });
          y += bare.length * 15;
          y += 10;
        }
        const grid = [0, 6, 12, 18].map(h => { const x = (L + h / 24 * (w - L - R)).toFixed(1);
          return `<path d="M${x} 0V${y}" stroke="currentColor" stroke-opacity="0.12"/><text x="${+x + 3}" y="${y + 11}" font-size="11" fill="currentColor" fill-opacity="0.6">${esc(this.schedHourLabel(h))}</text>`; }).join('');
        const sw = tone => `<span class="inline-block size-2.5 rounded-full shrink-0" style="background:${tone}"></span>`;
        const tones = tasks.map(t => this.schedTone(t)), n = k => tones.filter(x => x === k).length;
        const flag = (k, tip) => n(k) ? `<span class="inline-flex items-center gap-1.5" data-title-tip="${esc(tip)}">${sw(this.SCHED_TONES[k])}<span>${k}</span><span class="tabular-nums text-base-content/60">${n(k)}</span></span>` : '';
        const key = Object.keys(this.SCHED_STATUS).filter(n).map(k =>
          `<span class="inline-flex items-center gap-1.5" data-title-tip="${esc(this.SCHED_STATUS[k].gloss)}">${sw(this.SCHED_TONES[k])}<span>${esc(k)}</span><span class="tabular-nums text-base-content/60">${n(k)}</span></span>`).join('')
          + flag('late', 'The last due start, more than two hours ago, left no run') + flag('failing', 'The last try ended in an error')
          + (this.schedDate ? '' : `<span class="inline-flex items-center gap-1.5 text-base-content/70"><span class="inline-block size-2.5 rounded-full shrink-0 bg-current"></span>every day</span>`
          + `<span class="inline-flex items-center gap-1.5 text-base-content/70"><span class="inline-block size-2.5 rounded-full shrink-0 border-2 border-current"></span>some days</span>`);
        // What a session start runs has no place on the clock, so it stands
        // under it with the hook's mark.
        const under = clockless.map(g => `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs"><span class="font-semibold">${esc(g.label)}<span class="ml-1.5 font-normal text-base-content/60">${g.rows.length}</span></span>`
          + g.rows.map(t => `<button type="button" data-node="${esc('task:' + t.id)}" class="inline-flex items-center gap-1 cursor-pointer hover:text-primary"><i class="ph ${g.icon} text-sm" style="color:${this.SCHED_TONES[this.schedTone(t)]}" aria-hidden="true"></i>${esc(t.id)}</button>`).join('') + '</div>').join('');
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${key}</div>`
          + `<svg viewBox="0 0 ${w} ${y + 14}" width="${w}" class="block max-w-full h-auto text-base-content" font-family="inherit" role="group" aria-label="When each scheduled task starts across a day, in a lane for what runs it">${grid}${body}</svg>${under}`;
      },
      schedDayTap(e){
        const el = e.target.closest?.('[data-node]');
        // Dots stand closer than a fingertip, so a press on one takes the
        // nearest, and its card lists the others within reach of the press.
        const near = el?.querySelector('circle') && e.clientX ? [...el.ownerSVGElement.querySelectorAll('[data-node]')].filter(n => n.querySelector('circle')).map(n => {
          const b = n.querySelector('circle').getBoundingClientRect();
          return { n, d: Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) };
        }).filter(x => x.d <= 22).sort((a, b) => a.d - b.d).map(x => x.n) : [];
        this.schedTip(near[0] || el, near.length ? near : [el]);
      },
      schedTip(el, near){
        const of = n => (this.schedTasks || []).find(x => 'task:' + x.id === n?.getAttribute('data-node')), t = of(el), k = 'task:' + t?.id;
        if (!t) return;
        const box = el.closest('[data-diagram]');
        if (box) this.$nextTick(() => this.litMark(box, el));
        const runner = this.schedGroups.find(g => g.rows.includes(t))?.label || t.runner;
        this.showNodeTip(el, { key: k, title: t.id, icon: 'ph-clock', go: 'Show in the list',
          near: near.filter(n => n !== el).map(n => ({ title: of(n).id, words: this.schedWhen(of(n)).words, run: () => this.schedTip(n, near) })), run: () => this.openerReveal('[data-sched-task="' + CSS.escape(t.id) + '"]'),
          lines: [this.schedWhen(t).words, this.schedLastRun(t), [runner, t.status && (t.status + ': ' + (this.SCHED_STATUS[t.status]?.gloss || ''))].filter(Boolean).join(' · ')].filter(Boolean) });
      },
      // A row under the pointer marks its task in the chart.
      schedMark(id){
        const box = this.$root.querySelector('[data-diagram="map-scheduled-day"]');
        if (box) this.litHover(box, id && box.querySelector('[data-node="' + CSS.escape('task:' + id) + '"]'));
      },
      // A registry folder on GitHub.
      folderGh(dir){ return window.RepoAddress.github.tree(this.hub(), useRef(), dir); },

      _toolShown: '',
      get toolPick(){ return String(window.__app?.mapCtx?.tool || ''); },
      // The script &tool= names, once: its folder opens and the list scrolls
      // to its row. Run by Automation's x-effect, as the rows may come later.
      revealTool(){
        const key = (this.mapTab === 'harness' && this.toolsReg && this.toolPick) || '';
        if (!key || this._toolShown === key) return;
        this._toolShown = key;
        const row = (this.toolsReg.tools || []).find(t => t.path === key);
        this.harnessInvoke = '';
        if (row) this.harnessDir = row.layer;
        this.$nextTick(() => requestAnimationFrame(() => {
          const el = this.$root.querySelector('[data-map-item="' + CSS.escape(key) + '"]');
          // At once: rows out of view are not laid out until they are near, so a
          // smooth scroll past them stops short.
          el?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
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
      schedRuns: null,
      schedRunsLoading: false,
      schedRunsErr: '',
      schedUnread: [],
      get schedLeftOut(){ return window.GH.leftOut(this.schedUnread, 'run record'); },
      schedEdit: null,
      SCHED_DAYS,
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
        dry: { cls: 'badge-accent', gloss: 'Runs every stage and writes nothing' },
        off: { cls: 'badge-ghost', gloss: 'Stops at the gate' },
      },
      SCHED_AUTHORITY: { observe: 'Reports only', refresh: 'May replace derived copies', ingest: 'May add data' },
      async loadScheduled(){
        if (!this.hasToken()) {
          this.schedErr = 'The scheduled tasks registry lives in ' + this.registry() + ', which only a token reads.';
          return;
        }
        await this.readOnce('schedTasks', 'sched', 'The scheduled tasks registry', () => this.readScheduled());
        if (this.schedTasks) await this.readOnce('schedRuns', 'schedRuns', 'The workflow runs', () => this.readSchedRuns());
      },
      // The registry's rows, with the stages and what each runner last wrote
      // set beside them. A runner that has written nothing is a 404.
      async readScheduled(){
        const at = ref => new window.GH({ token: window.TOKEN, repo: this.registry(), ref });
        const reg = at(ctxPrivRef()), by = {}, run = { schedState: null, schedDaemon: null };
        const [tasks, stages, { unread }] = await Promise.all([readSchedTasks(this.registry()), reg.get(SCHED_STAGES),
          window.GH.readEach([['schedState', reg, SCHED_STATE], ['schedDaemon', at(SCHED_DAEMON_REF), SCHED_DAEMON]], async ([into, gh, path]) => {
            run[into] = JSON.parse((await window.GH.found(gh.get(path)))?.text || 'null');
          }, { where: 'Map: Scheduled', what: 'run record', id: x => x[2] })]);
        for (const st of window.Csv.rows(stages.text)) (by[st.task] ||= []).push(st);
        for (const k in by) by[k].sort((a, b) => +a.order - +b.order);
        Object.assign(this, run, { schedStages: by, schedUnread: unread });
        return tasks;
      },
      // Every task or, with a day picked, those that start on it: the chart,
      // its key and the list all read these.
      get schedShown(){ return (this.schedTasks || []).filter(t => this.schedStarts(t)?.length !== 0); },
      get schedGroups(){
        const rows = this.schedShown;
        const known = this.SCHED_RUNNERS.map(r => r.key);
        const at = new Map(rows.map(t => [t, this.schedOrder(t)]));
        const groups = this.SCHED_RUNNERS.map(r => ({ ...r, rows: rows.filter(t => t.runner === r.key).sort((a, b) => at.get(a) - at.get(b)) }));
        const other = rows.filter(t => !known.includes(t.runner));
        if (other.length) groups.push({ key: 'other', label: 'Other runners', icon: 'ph-question', gloss: '', rows: other });
        return groups.filter(g => g.rows.length);
      },
      // A group's tasks run down the day as the chart runs across it: those
      // that start once, by local time, then those that repeat, then those
      // with no set time.
      schedOrder(t){
        const c = this.schedCron(t.schedule);
        if (!c) return 1e6;
        const [ms, hs] = c.sets, first = Math.min(...hs) * 60 + Math.min(...ms) - new Date().getTimezoneOffset();
        return ms.size * hs.size === 1 ? (first + 1440) % 1440 : 1440 + ms.size * hs.size;
      },
      // A dispatched workflow's own file and newest run: the file says which
      // events start it besides the scheduled-tasks workflow, and whether it
      // still carries a cron of its own; the run is its last of any kind, which
      // is what that workflow reads to decide whether the task is due.
      async readSchedRuns(){
        const out = {};
        const { unread } = await window.GH.readEach(this.schedTasks.filter(t => t.runner === 'hosted' && !this.schedRunsInside(t)), async t => {
          const a = window.RepoAddress.parse(t.entry);
          if (!a?.ref) return;
          const gh = new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref });
          const [runs, file] = await Promise.all([
            window.GH.found(gh.req('actions/workflows/' + a.path.split('/').pop() + '/runs?per_page=1')), window.GH.found(gh.get(a.path))]);
          const block = (file?.text || '').match(/^on:\s*\n((?:[ \t#].*\n|\s*\n)*)/m)?.[1] || '';
          out[t.id] = {
            run: runs?.workflow_runs?.[0] || null,
            events: [...block.matchAll(/^  ([a-z_]+):/gm)].map(x => x[1]),
            branches: block.match(/push:[\s\S]*?branches:\s*\[([^\]]*)\]/)?.[1]?.trim() || '',
          };
        }, { where: 'Map: Scheduled', what: 'run record', id: t => t.id });
        this.schedUnread = [...this.schedUnread, ...unread];
        return out;
      },
      schedRunsInside(t){ return /:\.github\/workflows\/scheduled-tasks\.yml$/.test(t.entry || ''); },
      // The schedule's words and next start, from kits/map-ui.js.
      schedCron, schedNext, schedPrev, schedWords, schedLocal, schedWhen,
      // The lines under the schedule: what else starts the task, what the
      // scheduled-tasks workflow passes it, and a workflow that still keeps a cron of its own.
      schedAlso(t){
        const r = this.schedRuns?.[t.id], lines = [];
        const EVENTS = { push: 'each push', repository_dispatch: 'a dispatch from another repo',
                         pull_request: 'each pull request', workflow_run: 'another workflow finishing' };
        const ev = (r?.events || []).filter(e => e !== 'workflow_dispatch' && e !== 'schedule')
          .map(e => e === 'push' && r.branches ? 'each push to ' + r.branches : (EVENTS[e] || e));
        if (ev.length) lines.push({ text: 'Also starts on ' + (ev.length > 1 ? ev.slice(0, -1).join(', ') + ' and ' + ev.at(-1) : ev[0]) + '.' });
        const pairs = (t.with || '').split(';').map(x => x.trim()).filter(Boolean)
          .filter(x => x.split('=')[1]);   // a blank one takes the workflow's default
        if (pairs.length && t.runner === 'hosted') lines.push({ text: 'Inputs: ' + pairs.join(', '), more: true });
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
          else if (shape && shape !== 'hourly' && n.getMinutes() === 0 && (shape !== 'monthly' || n.getDate() <= 28)) Object.assign(e, { freq: shape, read: { freq: shape, at: n }, hour: n.getHours(), dow: n.getDay(), dom: n.getDate() });
        }
        this.schedEdit = e;
      },
      // The cron the pickers name: a local hour on a local day, read back in UTC
      // on the next date they name, since the offset moves with the clocks. A
      // row whose pickers still name the firing it opened on uses that firing.
      schedEditCron(){
        const e = this.schedEdit;
        if (!e) return '';
        if (e.freq === 'cron') return String(e.cron || '').trim().replace(/\s+/g, ' ');
        if (e.freq === 'hourly') return '0 * * * *';
        const fits = (d) => d.getHours() === e.hour
          && (e.freq === 'weekly' ? d.getDay() === e.dow : e.freq !== 'monthly' || d.getDate() === e.dom);
        const now = new Date();
        let d = e.read?.freq === e.freq && fits(e.read.at) ? e.read.at : null;
        for (let i = 0; !d && i < 400; i++) {
          const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, e.hour, 0);
          if (x > now && fits(x)) d = x;
        }
        if (!d) return '';
        const mh = d.getUTCMinutes() + ' ' + d.getUTCHours();
        return e.freq === 'daily' ? mh + ' * * *' : e.freq === 'weekly' ? mh + ' * * ' + d.getUTCDay() : mh + ' ' + d.getUTCDate() + ' * *';
      },
      schedEditPreview(){
        const cron = this.schedEditCron(), c = this.schedCron(cron), n = c && this.schedNext(c);
        if (!c || !n) return { text: 'Not a five-field cron expression that fires.', warn: true };
        // A cron day is a UTC day, and only days 1 to 28 are in every month.
        const day = this.schedEdit.freq === 'monthly' ? +c.p[2] : 1;
        if (day > 28 || Math.abs(day - this.schedEdit.dom) > 1 && this.schedEdit.freq === 'monthly')
          return { text: 'That time is in UTC on day ' + day + ', which moves from month to month. Pick another day or hour.', warn: true };
        return { text: this.schedWords(c) + ' (' + cron + '); next ' + schedStamp(n) + ', ' + this.schedEdit.status + '.', warn: false };
      },
      async schedSave(t){
        const e = this.schedEdit, cron = this.schedEditCron(), c = this.schedCron(cron);
        if (!e || !c) return;
        e.busy = true; e.err = '';
        try {
          await this.tapJob('save a schedule', () => this.schedWrite(t, cron, e.status));
          t.schedule = cron; t.status = e.status;
          this.schedEdit = null;
          window.Alpine?.store?.('toast')?.('check', t.id + ': ' + this.schedWords(c) + ', ' + t.status, 'alert-success', 2500);
        } catch (err) {
          let why = err?.message || String(err);
          if (err?.moved || err?.status === 409) {
            why = 'the row changed since this tab read it';
            try { this.schedTasks = await readSchedTasks(this.registry(), window.GH.FRESH); why += ' and has been read again; check it, then save'; }
            catch (x) { why += ', and it could not be read again: ' + window.GH.why(x); }
          }
          e.err = 'Not saved: ' + why;
        } finally { e.busy = false; }
      },
      // The one row's two cells, in the file as it stands now; a row that has
      // moved since the tab read it is refused.
      async schedWrite(t, cron, status){
        const gh = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
        const cur = await gh.get(SCHED_TASKS, window.GH.FRESH);
        const lines = cur.text.split('\n'), head = window.Csv.parseLine(lines[0]);
        const ci = head.indexOf('schedule'), si = head.indexOf('status');
        const at = lines.findIndex((l, i) => i > 0 && window.Csv.parseLine(l)[0] === t.id);
        if (ci < 0 || si < 0 || at < 0) throw new Error('the registry has no ' + t.id + ' row with schedule and status cells');
        const cells = window.Csv.parseLine(lines[at]);
        if (cells[ci] !== (t.schedule || '') || cells[si] !== (t.status || '')) throw Object.assign(new Error('moved'), { moved: true });
        cells[ci] = cron; cells[si] = status;
        lines[at] = window.Csv.line(cells);
        await gh.req('contents/' + SCHED_TASKS, { method: 'PUT', body: JSON.stringify({
          message: 'Schedule ' + t.id + ': ' + this.schedWords(this.schedCron(cron)) + ', ' + status + ' via Web Tools',
          content: this.b64(lines.join('\n')), sha: cur.sha, branch: ctxPrivRef() }) });
      },
      // A check the Lenovo runs on main's head, not on a pull request: `main=`
      // in its row's options (sessions/tools/pr_checks.py).
      schedOnMain(t){ return /(^|;)main=/.test(t.with || ''); },
      // The day the chart and the list are narrowed to, as YYYY-MM-DD in the reader's own
      // time; blank draws every task.
      schedDate: '',
      schedToday(d = new Date()){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
      schedStep(n){ const d = new Date((this.schedDate || this.schedToday()) + 'T12:00'); d.setDate(d.getDate() + n); this.schedDate = this.schedToday(d); },
      // A task's starts as [hour, minute] in UTC, all it ever has or, with a
      // day picked, those that fall on it. A cron's days are UTC days, so each
      // start is tested on its own. A task with no cron starts on any day.
      schedStarts(t){
        const c = t.schedule && this.schedCron(t.schedule);
        if (!c) return t.runner === 'session-start' ? [[0, 0]] : null;
        const all = [...c.sets[1]].flatMap(h => [...c.sets[0]].map(m => [h, m]));
        if (!this.schedDate) return all;
        const [Y, M, D] = this.schedDate.split('-').map(Number);
        return all.filter(([h, m]) => [-1, 0, 1].some(i => { const at = new Date(Date.UTC(Y, M - 1, D + i, h, m)); return this.schedToday(at) === this.schedDate && schedDay(c, at); }));
      },
      schedEntryPath(t){ return window.RepoAddress.parse(t.entry)?.path || t.entry || ''; },
      schedEntryUrl(t){
        const a = window.RepoAddress.parse(t.entry);
        return a?.ref ? window.RepoAddress.github.blob(a.repo, a.ref, a.path) : null;
      },
      // A Lenovo row keeps its failure count only until a run succeeds.
      schedFailing(t){ return t.runner === 'daemon' && !!this.schedDaemon?.[t.id]?.failures; },
      // The newest start each runner's record holds, and whether the task owes
      // one: on, and with nothing recorded since a start that came due more
      // than two hours ago, which allows for the hourly runner and for the
      // record's own push. No record, no claim.
      schedStarted(t){
        const d = t.runner === 'daemon' && this.schedDaemon?.[t.id];
        return Date.parse((d ? d.fired : this.schedState?.tasks?.[t.id]?.last_run || this.schedRuns?.[t.id]?.run?.created_at) || '') || 0;
      },
      schedLate(t, now = Date.now()){
        const c = t.status === 'on' && this.schedCron(t.schedule), last = c && this.schedStarted(t);
        const due = last && this.schedPrev(c, new Date(now - 72e5));
        return !!due && last < due.getTime();
      },
      schedLastRun(t){
        const d = t.runner === 'daemon' && this.schedDaemon?.[t.id];
        if (d) {
          if (this.schedFailing(t)) return 'Failing' + (d.failures > 1 ? ', ' + d.failures + ' tries' : '') + (d.tried ? ', last tried ' + schedStamp(d.tried) : '')
            + (d.fired ? '; last completed start ' + schedStamp(d.fired) : '') + (d.error ? '. ' + d.error : '.');
          return d.fired ? 'Last completed start: ' + schedStamp(d.fired) + '.' : '';
        }
        const s = this.schedState?.tasks?.[t.id];
        if (s) return 'Last run ' + schedStamp(s.last_run) + ': ' + s.outcome + (s.failures ? ', failed ' + s.failures + ' in a row' : '') + '.';
        const run = this.schedRuns?.[t.id]?.run;
        if (!run) return '';
        const BY = { workflow_dispatch: 'a dispatch', schedule: 'its own cron', push: 'a push', repository_dispatch: 'another repo' };
        return 'Last run ' + schedStamp(run.created_at) + ', started by ' + (BY[run.event] || run.event)
          + (run.conclusion && run.conclusion !== 'success' ? ': ' + run.conclusion : '') + '.';
      },
      schedReached(t, st){
        const r = this.schedState?.tasks?.[t.id]?.reached;
        return r && st.stage in r ? r[st.stage] : null;
      },

      toolsLoading: false,
      toolsErr: '',
      hookRules: null,      // docs/commit-rules.csv rows, read beside the harness registry
      hookRulesLoading: false,
      hookRulesErr: '',
      hookEvents: null,
      hookLit: '',
      hookOrder: 'phase',   // the Claude Code events by phase, or by the month each was added
      hookTip: null, hookTipPosition: '',
      TIPS: { hookTip: { ref: 'hookTipPanel', tabs: ['events'], except: '[data-hook-tip-trigger]', label: 'Hook file', width: 384, cap: () => 480,
        same: (open, tip) => open.path === tip.path } },
      hookLoading: false,
      hookErr: '',
      loadToolsReg(){
        return Promise.all([
          this.readOnce('toolsReg', 'tools', 'Harness registry', async gh => {
            const raw = (await gh.get(TOOLS_MANIFEST)).text;
            const tools = window.Csv.rows(raw).map(t => ({
              ...t, lines: +t.lines || 0, callers: window.Csv.list(t.callers || ''), loadedBy: window.Csv.list(t.loaded_by || ''),
              emits: t.emits === 'yes', named: t.named === 'yes', tested: t.tested === 'yes',
            }));
            if (!tools.length) throw new Error('no tools block');
            window.SourcePeek?.seed(this.peek(TOOLS_MANIFEST), raw);
            return Object.freeze({ tools });   // so Alpine reads its hundreds of rows as they are
          }),
          this.readOnce('hookRules', 'hookRules', 'Commit rules', async gh => {
            const raw = (await gh.get(HOOK_RULES)).text;
            window.SourcePeek?.seed(this.peek(HOOK_RULES), raw);
            return window.Csv.rows(raw).map(r => ({ ...r, sources: window.Csv.list(r.sources), outputs: window.Csv.list(r.outputs) }));
          }),
        ]);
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
        const hits = (this.toolsReg?.tools || []).filter(t => this.harnessHit(t));
        if (agg.has('node')) agg.set('node/test', { n: 0, blank: 0, tests: true });
        return [{ dir: '', n: hits.length, blank: hits.filter(t => !t.role).length, name: 'All folders', depth: 0 },
          ...[...agg.entries()].sort(([a], [b]) => a.localeCompare(b))
            .map(([dir, a]) => ({ dir, ...a, name: dir.slice(dir.lastIndexOf('/') + 1), depth: dir.split('/').length - 1 }))];
      },
      // A trigger folds its routes: the prefixed families (npm:showing,
      // git:pre-commit, ci:pull_request) match on the family, the bare routes
      // exactly.
      harnessHit(t){
        if (this.harnessBlank && t.role) return false;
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
        const own = inv => AUTOMATION_TRIGGERS.find(x => x.routes && x.routes.some(r => routeMatch(inv, r)))?.k || '';
        const reach = new Map(tools.map(t => [t.path, Object.fromEntries([own(t.invocation)].filter(Boolean).map(k => [k, '']))]));
        const of = c => c === 'node/test/' ? { events: '', hand: '' } : c.endsWith('.md') ? { hand: '' } : reach.get(c) || {};
        // Each pass hands every caller's triggers one step on, until none is new.
        for (let found = [0]; found.length;) {
          found = tools.flatMap(t => t.callers.flatMap(c => Object.keys(of(c)).filter(k => !(k in reach.get(t.path))).map(k => [t.path, k, c])));
          for (const [path, k, c] of found) reach.get(path)[k] ??= c;
        }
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
        for (const t of this.toolsReg?.tools || []) for (const c of t.callers) (out.get(c) || out.set(c, []).get(c)).push(t);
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
        if (t.tab) return this.mapTab === t.tab || (this.mapTab === 'harness' && this.harnessInvoke === t.k);
        return this.mapTab === 'harness' && (t.k === 'all' ? !this.harnessInvoke : this.harnessInvoke === t.k);
      },
      // The deepest folder that holds every file the filter leaves, or '' for
      // all of them when no one folder does.
      harnessHome(){
        const dirs = (this.toolsReg?.tools || []).filter(t => this.harnessHit(t)).map(t => t.layer.split('/'));
        const at = dirs.length ? dirs[0].findIndex((_, i) => dirs.some(d => d.slice(0, i + 1).join('/') !== dirs[0].slice(0, i + 1).join('/'))) : 0;
        return dirs.length ? (at < 0 ? dirs[0] : dirs[0].slice(0, at)).join('/') : '';
      },
      // A folder's files stand under the rail on a phone, so the pick brings
      // them into view there.
      pickHarnessDir(dir){
        this.harnessDir = dir;
        this.$nextTick(() => {
          const el = this.$root.querySelector('[data-harness-files]'), rail = this.$root.querySelector('[data-harness-rail]');
          if (el && rail && el.offsetTop >= rail.offsetTop + rail.offsetHeight) this.openerReveal('[data-harness-files]');
        });
      },
      // A view trigger opens its address; a file trigger filters the inventory
      // (a second tap clears it). No route's few files are shown together;
      // another filter moves the rail only when the open folder holds none.
      pickTrigger(t){
        if (t.tab) return this.setTab(t.tab);
        if (this.mapTab !== 'harness') this.setTab('harness');
        this.harnessInvoke = t.k === 'all' || this.harnessInvoke === t.k ? '' : t.k;
        if (this.harnessInvoke === 'none' || !this.harnessDirFiles.length) this.harnessDir = this.harnessHome();
      },
      loadHookEvents(){
        return Promise.all([this.loadPropsReg(), this.readOnce('hookEvents', 'hook', 'Hook events', async gh => {
          const [events, hooks] = await Promise.all([gh.get(HOOK_EVENTS), gh.get(CTX_HOOKS)]);
          window.SourcePeek?.seed(this.peek(HOOK_EVENTS), events.text);
          return { events: window.Csv.rows(events.text), hooks: JSON.parse(hooks.text).hooks || {} };
        })]);
      },
      // The board: phases in the order the registry first names them, each
      // event with the registrations on it. A registration names the script
      // its command runs; the dispatcher's own row lists the session-*.sh
      // files it runs, which docs/harness.csv routes as session:SessionStart.
      // What a file calls: the files it starts, and those it only loads for
      // their functions (docs/harness.csv, loaded_by).
      callsOf(path, files, word){
        const row = t => ({ path: t.path, role: t.role }), loads = t => t.loadedBy.includes(path);
        const runs = files.filter(t => !loads(t)).map(row), uses = files.filter(loads).map(row);
        return { runs, uses, calls: [{ word: word || 'runs', files: runs }, { word: 'uses', files: uses }].filter(c => c.files.length) };
      },
      get hookBoard(){
        if (!this.hookEvents) return null;
        const tools = this.toolsReg?.tools || [];
        const role = path => tools.find(t => t.path === path)?.role || '';
        const regs = [];
        for (const [event, entries] of Object.entries(this.hookEvents.hooks)) {
          for (const entry of entries) for (const h of entry.hooks || []) {
            const m = String(h.command || '').match(/\/hooks\/([\w.-]+)/);
            const path = m ? 'skills/hooks/' + m[1] : '';
            // Registrations that differ only in the command's flags are one row
            // that runs in parts.
            const twin = regs.find(r => r.key === event + '|' + (entry.matcher || '') + '|' + (path || h.command));
            if (twin) { twin.parts++; continue; }
            regs.push({ parts: 1, key: event + '|' + (entry.matcher || '') + '|' + (path || h.command), event, matcher: entry.matcher || '',
              path, name: m ? m[1] : String(h.command || h.type || ''), role: role(path), rules: [],
              ...this.callsOf(path, m?.[1] === 'session-dispatch.sh' ? tools.filter(t => routeMatch(t.invocation, 'session')) : tools.filter(t => (t.callers || []).includes(path)),
                m?.[1] === 'session-dispatch.sh' && 'runs, in web-tools') });
          }
        }
        const phases = [], months = [];
        for (const e of this.hookEvents.events) {
          let ph = phases.find(p => p.key === e.phase);
          if (!ph) phases.push(ph = { key: e.phase, label: this.vocabOf('hook-events', 'phase', e.phase, 'label'), events: [], used: 0 });
          const hooks = regs.filter(r => r.event === e.event);
          // The release month, as Mar '26: the apostrophe keeps the year from
          // reading as a day. The registry keeps the whole date.
          const month = e.released ? new Date(e.released + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + " '" + e.released.slice(2, 4) : '';
          const row = { ...e, hooks, month, groups: groupsOf(hooks) };
          ph.events.push(row);
          if (hooks.length) ph.used++;
          const at = String(e.released || '').slice(0, 7);
          let mo = months.find(p => p.key === at);
          if (!mo) months.push(mo = { key: at, label: month || 'No release', events: [], used: 0 });
          mo.events.push(row);
          if (hooks.length) mo.used++;
        }
        months.sort((a, b) => b.key.localeCompare(a.key));
        for (const mo of months) mo.events.sort((a, b) => String(b.released).localeCompare(String(a.released)));
        return { phases, months, total: this.hookEvents.events.length, used: phases.reduce((n, p) => n + p.used, 0) };
      },
      // The kinds of event, in the order a change meets them. Claude Code's is
      // the board above; the others group docs/harness.csv's event-fired files
      // by the event their route names, in EVENT_WORDS's order.
      get eventKinds(){ return this.toolsReg && kindsOf([this.toolsReg, this.hookEvents, this.hookRules, this.propsReg], () => this.kindsNow()); },
      kindsNow(){
        const tools = this.toolsReg.tools;
        // A git hook's filename is its event, so a file under an env or git
        // event is named by its path rather than repeating the event.
        // What a file runs is listed under it, except the commit hook's, whose
        // rules already say it.
        const callees = this.harnessCallees;
        const item = t => ({ key: t.path, path: t.path, name: /^(env|git):/.test(t.invocation) ? t.path : t.path.split('/').pop(), role: t.role, matcher: '',
          ...this.callsOf(t.path, t.path === HOOK_PATH ? [] : callees.get(t.path) || []), rules: t.path === HOOK_PATH ? (this.hookRules || []) : [] });
        const filesOn = evs => new Set(evs.flatMap(e => e.hooks.map(h => h.path || h.name))).size;
        const kind = (key, label, icon, split) => {
          const words = EVENT_WORDS[key], by = new Map();
          for (const t of tools) if (routeMatch(t.invocation, key))
            for (const ev of split(t.invocation.slice(key.length + 1))) by.set(ev, [...(by.get(ev) || []), item(t)]);
          const order = Object.keys(words);
          const rank = ev => order.includes(ev) ? order.indexOf(ev) : order.length;
          const events = [...by.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
            .map(ev => ({ event: ev, summary: words[ev] || '', hooks: by.get(ev), groups: groupsOf(by.get(ev)) }));
          return { key, label, icon, events, files: filesOn(events) };
        };
        const board = this.hookBoard;
        return [
          kind('env', 'Environment build', 'ph-package', s => [s]),
          board && { key: 'claude', label: 'Claude Code', icon: 'ph-lightning', phases: board.phases, months: board.months,
            files: filesOn(board.phases.flatMap(p => p.events)) },
          kind('git', 'Git', 'ph-git-commit', s => [s]),
          kind('ci', 'GitHub Actions', 'ph-github-logo', s => s.split('+')),
        ].filter(Boolean);
      },
      // The files registered on an event, each once, as the kinds' boxes count
      // them. eventFileCount follows the callers all the way, so it also
      // counts what those files run in turn.
      get eventListedCount(){
        return new Set((this.eventKinds || []).flatMap(k => k.phases ? k.phases.flatMap(p => p.events) : k.events)
          .flatMap(e => e.hooks.map(h => h.path || h.name)).filter(Boolean)).size;
      },
      eventFilesByFolder(){
        this.setTab('harness');
        this.harnessInvoke = 'events';
        this.harnessDir = this.harnessHome();
      },
      get eventFileCount(){
        const reach = this.harnessTriggers;
        return (this.toolsReg?.tools || []).filter(t => 'events' in (reach.get(t.path) || {})).length;
      },
      // ── A hook file's panel ──────────────────────────────────────────────
      // Keyed by path; a registration whose command names no file is keyed by
      // its command and shows only where it runs.
      // The panel's content as chains rather than as labelled rows: what
      // starts the file, the file, and what it starts, joined by arrows that
      // say "runs" so no label has to. A file others run has a line for each
      // of them, after that caller.
      get hookTipRow(){ const path = this.hookTip?.path; return path ? tipRowOf([path, this.eventKinds], () => this.hookTipOf(path)) : null; },
      hookTipOf(path){
        const t = (this.toolsReg?.tools || []).find(x => x.path === path);
        const base = p => p.split('/').pop();
        const regs = [];
        for (const k of this.eventKinds || []) for (const e of k.phases ? k.phases.flatMap(p => p.events) : k.events)
          for (const h of e.hooks) regs.push({ event: e.event, matcher: h.matcher, h });
        const when = r => r.event + (r.matcher && !/^(\.\*|\*)$/.test(r.matcher) ? ' (' + r.matcher.split('|').join(', ') + ')' : '');
        const eventsOf = p => [...new Set(regs.filter(r => (r.h.path || r.h.name) === p).map(when))]
          .map(text => ({ key: text, text, path: '' }));
        const callers = [...new Map(regs.filter(r => [...r.h.runs, ...r.h.uses].some(x => x.path === path))
          .map(r => [r.h.path, { key: r.h.path, text: base(r.h.path), path: r.h.path, uses: r.h.uses.some(x => x.path === path) }])).values()];
        const called = k => [...new Map(regs.filter(r => (r.h.path || r.h.name) === path).flatMap(r => r.h[k])
          .map(x => [x.path, { key: x.path, text: base(x.path), path: x.path }])).values()];
        const runs = called('runs'), uses = called('uses');
        const self = [{ key: path, text: base(path), path }];
        // One line for the file's own events, then one per file that runs it,
        // each with that caller's events and no others.
        const own = eventsOf(path);
        const chains = [
          ...(own.length || runs.length || !callers.length ? [{ key: path, stages: [own, self, runs].filter(st => st.length) }] : []),
          ...(uses.length ? [{ key: path + ' uses', uses: true, stages: [self, uses] }] : []),
          ...callers.map(c => ({ key: c.key, uses: c.uses, stages: [eventsOf(c.path), [c], self].filter(st => st.length) })),
        ];
        return {
          path, name: base(path), file: path.includes('/'), chains,
          folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1).replaceAll('/', '/\u200b') : '',
          role: (t?.role || '').replace(/^./, c => c.toUpperCase()).replace(/([^.])$/, '$1.'),
        };
      },
      readHookTip(){
        const path = this.hookTip?.path;
        this.tipClose('hookTip');
        if (path) this.openHookDeck({ path });
      },
      openHookDeck(h){
        const seen = new Map();
        for (const k of this.eventKinds || []) for (const e of k.phases ? k.phases.flatMap(p => p.events) : k.events)
          for (const x of e.hooks) for (const f of [x, ...x.runs, ...x.uses]) if (f.path && !seen.has(f.path)) seen.set(f.path, { path: f.path, role: f.role });
        const files = [...seen.values()];
        return this.openFileDeck(files, Math.max(0, files.findIndex(f => f.path === h.path)), {
          icon: 'ph-lightning', key: 'events', context: 'Events',
          label: x => ({ title: x.path.split('/').pop(), subtitle: x.role || '' }),
        });
      },
      get harnessDirFiles(){
        return (this.toolsReg?.tools || []).filter(t =>
          this.harnessHit(t) && (!this.harnessDir || (t.layer + '/').startsWith(this.harnessDir + '/')));
      },
      // The picked folder's own files, then its subfolders' in the rail's order.
      get harnessDirGroups(){
        const by = new Map();
        for (const t of this.harnessDirFiles) by.set(t.layer, [...(by.get(t.layer) || []), t]);
        return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([dir, files]) => ({ dir, files }));
      },
      get toolTotals(){
        const rows = (this.toolsReg?.tools || []).filter(t => this.harnessHit(t));
        return { files: rows.length, blank: rows.filter(t => !t.role).length };
      },
      // The files no role describes, alone.
      harnessBlank: false,
      toggleHarnessBlank(){
        this.harnessBlank = !this.harnessBlank;
        if (!this.harnessDirFiles.length) this.harnessDir = this.harnessHome();
      },
      // A file can count under On demand and under Event both; how many do.
      get triggerOverlap(){
        const reach = this.toolsReg && this.harnessTriggers;
        return reach ? [...reach.values()].filter(k => 'hand' in k && 'events' in k).length : 0;
      },
      // The Harness Automation subview's door: a folder rail, a selected folder,
      // and its direct files as filtered.
      openHarnessDeck(t){
        const files = this.harnessDirGroups.flatMap(g => g.files);
        return this.openFileDeck(files, files.findIndex(f => f.path === t.path), {
          icon: 'ph-wrench', key: 'harness:' + this.harnessDir,
          label: (x) => ({ title: this.toolTitle(x), subtitle: x.role || '' }),
        });
      },
      // Its path from its folder: a skill's scripts are one folder, so theirs name the skill.
      toolTitle(t){ return t.path.slice(t.layer.length + 1); },
      // A route wears the mark of the trigger it counts under; a file with no
      // route of its own names what calls it.
      invokeIcon(t){ return AUTOMATION_TRIGGERS.find(x => x.routes?.some(r => routeMatch(t.invocation, r)))?.i || (t.invocation === 'none found' ? 'ph-warning' : ''); },
      invokeWords(t){
        if (t.invocation === 'argv') return '';   // the hand alone: run by its own path
        if (t.invocation !== 'imported' || !t.callers.length) return t.invocation.replaceAll('+', '+\u200b');
        const via = this.harnessVia(t) || (t.callers[0] === 'node/test/' ? 'the test suite' : t.callers[0].match(/[^/]+\/?$/)?.[0]);
        return 'used by ' + via + (t.callers.length > 1 ? ' and ' + (t.callers.length - 1) + ' more' : '');
      },
      invokeTone(inv){ const fam = PREFIXED_INVOKE.find(p => inv.startsWith(p + ':')); return INVOKE_TONE[fam || inv] || 'badge-ghost'; },
    };
  });
}
if (window.Alpine?.data) registerMapHarness();
else document.addEventListener('alpine:init', registerMapHarness);
(window.__mapParts = window.__mapParts || {}).harness = true;
