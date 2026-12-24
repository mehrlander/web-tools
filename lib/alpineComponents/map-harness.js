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
      mapChipOff, ctxPrivRef, CTX_HOOKS,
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
        if (this.mapTab === 'scheduled') return { notes: ["Each task's timing is set in the registry's schedule column, except a Claude scheduled task's, which the account sets and the column copies. scheduled-tasks.yml runs hourly and starts each GitHub Actions task within the hour its schedule names; the Lenovo starts its own. The registry's times are UTC; this tab's are local."] };
      },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'scheduled':
            P.push(this.loadScheduled()); P.push(this.loadToolsReg()); P.push(this.loadHookEvents()); break;
          case 'events':
            P.push(this.loadMapKit()); P.push(this.loadHookEvents()); P.push(this.loadToolsReg()); break;
          case 'harness':
            P.push(this.loadToolsReg()); P.push(this.loadHookEvents()); break;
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
          <section x-show="mapTab==='harness'" x-effect="toolPick; toolsReg; revealTool()">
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
      // A registry folder on GitHub.
      folderGh(dir){ return window.RepoAddress.github.tree(this.hub(), useRef(), dir); },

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

      toolsLoading: false,
      toolsErr: '',
      hookRules: null,      // docs/commit-rules.csv rows, read beside the harness registry
      hookEvents: null,
      hookTip: null, hookTipPosition: '',
      _hookTipRun: 0, _hookTipWire: null, _hookTipAnchor: null,
      hookLoading: false,
      hookErr: '',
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
