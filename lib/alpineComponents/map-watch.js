// map-watch.js: the Map's Ways in, Concerns, Public and Emails tabs (map.js, MAP_PARTS), in a file of their own.
// The ways someone else's code reaches a machine, and the last scan's findings.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapWatch() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'watch',
        shape: 'collection',
        row: 'One path by which code can run on a machine.',
        key: 'trigger id',
        sources: [
          { source: 'mehrlander/web-tools-private:data/design/triggers.csv', kind: 'file', role: 'base', note: 'the paths and responses' },
          { source: 'mehrlander/web-tools:docs/machines.csv', kind: 'file', role: 'joined', on: 'machine', note: 'the default machine labels and order' },
          { source: 'mehrlander/web-tools-private:data/design/machines.csv', kind: 'file', role: 'joined', on: 'machine', note: 'the deployment labels when available' },
        ],
      },
      {
        tab: 'concerns',
        shape: 'collection',
        row: 'One capability with its concerns, a failure scenario and possible responses.',
        key: 'capability id',
        sources: [
          { source: 'mehrlander/web-tools-private:data/design/concerns.json', kind: 'file', role: 'base', note: 'the assessment and its concern filters' },
          { source: 'mehrlander/web-tools-private:data/design/triggers.csv', kind: 'file', role: 'joined', on: 'paths to trigger id', note: 'checked when opening the related entries in Ways in' },
        ],
      },
      {
        tab: 'public',
        shape: 'collection',
        row: 'One public file with the patterns the scan marked for review.',
        key: 'file path',
        sources: [
          { source: 'mehrlander/web-tools-private:state/watch.json', kind: 'file', role: 'base', note: 'public files and matches in the most recent scan' },
        ],
      },
      {
        tab: 'names',
        shape: 'collection',
        row: 'One domain with the email addresses found under it.',
        key: 'domain name',
        sources: [
          { source: 'mehrlander/web-tools-private:state/watch.json', kind: 'file', role: 'base', note: 'email addresses grouped by domain with the files where they appear' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapWatch', function () {
    const {
      esc, tally, mapToolbar, repoStrip, ctxPrivRef, MACHINES_CSV, mapChip, mapChipOn, mapChipOff, mapStickGroup, memo,
    } = window.MapUi;

    // The Watch tab, read from the registry repo with a token: the trigger
    // paths are authored rows, and Public and Names read the scan that
    // sessions/tools/watch_scan.py writes there. A trigger's machine is a
    // docs/machines.csv key, blank for a path that reaches no one machine.
    const WATCH_TRIGGERS = 'data/design/triggers.csv';
    const WATCH_CONCERNS = 'data/design/concerns.json';
    const WATCH_SCAN = 'state/watch.json';
    const WATCH_BUILDER = 'sessions/tools/watch_scan.py';
    // The table's columns: who, whose text, arrow, way in, arrow, worst case, response.
    const WATCH_GRID = 'grid grid-cols-1 gap-y-2 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_1rem_minmax(0,0.9fr)_1rem_minmax(0,1.1fr)_minmax(0,0.9fr)_1.5rem] gap-x-4 items-start';

    const modesOf = memo(), filesOf = memo(), foldersOf = memo(), domainsOf = memo();

    return {
      init() { this.partOpened('watch', this); },
      readerChanged(){
        this.readAgain('concernData', 'concern');
        this.readAgain('watchScan', 'watch');
        this.watchMachines = [];
        this.watchTriggers = null;
        this.concernPick = this.concernMissing = '';
        if (['watch', 'names', 'public', 'concerns'].includes(this.mapTab)) this.tabReads();
      },

      // A tab's list is drawn from its first opening, not while another is read.
      watchSeen: {},
      tabReads() { this.watchSeen[this.mapTab] = true; return this.mapTab === 'concerns' ? this.loadConcerns() : this.loadWatch(); },

      tabSources({ add }) {
        switch (this.mapTab) {
          case 'concerns':
            add(WATCH_CONCERNS, 'Private assessment', 'Requires a token', this.registry(), ctxPrivRef()); break;
          case 'watch':
            add(WATCH_TRIGGERS, 'Private registry', 'Requires a token', this.registry(), ctxPrivRef()); add(MACHINES_CSV, 'Machines'); this.deploymentSource(add, MACHINES_CSV); break;
          case 'public':
          case 'names':
            add(WATCH_SCAN, 'Private scan', 'Requires a token', this.registry(), ctxPrivRef());
            add(WATCH_BUILDER, 'Builder', 'Requires a token', this.registry(), ctxPrivRef()); break;
        }
      },

      template: `
          <section x-show="mapTab==='concerns'" data-at="concerns">
            <div class="pb-12">
              <p x-show="concernLoading" role="status">Reading the assessment…</p>
              <div x-show="concernErr" role="alert">
                <p x-text="concernErr"></p>
                <button type="button" class="btn btn-sm mt-2" x-show="hasToken()" @click="loadConcerns()">Retry</button>
              </div>
              <template x-if="concernData && mapTab==='concerns'">
                <div data-shown="content">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <label class="flex gap-2 items-center">
                      <span class="text-sm font-medium">Concern</span>
                      <select class="select select-sm w-auto" x-model="concernPick">
                        <option value="">All concerns</option>
                        <template x-for="c in concernData.concerns" :key="c.id">
                          <option :value="c.id" x-text="c.name"></option>
                        </template>
                      </select>
                    </label>
                    <span class="text-sm text-base-content/70" x-text="'Draft · ' + concernData.date"></span>
                  </div>
                  <p class="my-3" x-text="concernQuestion"></p>
                  <h3 class="font-semibold flex items-center gap-2">
                    <i class="ph ph-tree-structure text-primary"></i>Capabilities
                    <span class="font-mono text-sm text-base-content/60" x-text="concernBranches.length"></span>
                  </h3>
                  <div class="ml-2">
                    <template x-for="b in concernBranches" :key="b.id">
                      <details class="relative border-l border-base-300 pl-5 group last:border-transparent" :data-capability="b.id">
                        <summary class="list-none cursor-pointer py-2.5 flex items-start gap-2">
                          <span class="absolute -left-px top-0 w-4 h-6 border-l border-b rounded-bl-lg border-base-300"></span>
                          <span class="flex-1 min-w-0">
                            <span class="block font-semibold text-primary" x-text="b.name"></span>
                            <span class="block text-sm text-base-content/80" x-text="b.scenario"></span>
                          </span>
                          <i class="ph ph-caret-down group-open:rotate-180 mt-1"></i>
                        </summary>
                        <div class="pb-4 text-sm">
                          <div class="flex flex-wrap gap-1.5 mb-2">
                            <template x-for="c in concernData.concerns.filter(c => b.concerns.includes(c.id))" :key="c.id">
                              <span class="badge badge-soft badge-sm" x-text="c.name"></span>
                            </template>
                          </div>
                          <dl class="space-y-2.5 leading-relaxed">
                            <template x-for="f in concernFields" :key="f[0]">
                              <div>
                                <dt class="font-semibold" x-text="f[1]"></dt>
                                <dd x-text="b[f[0]]"></dd>
                              </div>
                            </template>
                          </dl>
                          <button type="button" class="btn btn-sm btn-ghost mt-2" x-show="b.paths?.length" @click="concernPaths(b)">
                            <i class="ph ph-door-open"></i>Related ways in
                          </button>
                          <p role="alert" x-show="concernMissing===b.id">Some paths are unavailable. Check Ways in for the current list.</p>
                        </div>
                      </details>
                    </template>
                  </div>
                </div>
              </template>
            </div>
          </section>
          <!-- ── Watch: Ways in, one row per path by which someone else's code reaches a machine ── -->
          <section x-show="mapTab==='watch'">
            ${mapToolbar('', { show: "watchTriggers", html: `<div class="flex items-center gap-1.5" role="radiogroup" aria-label="Response" data-slot="frame:selector">
                    <template x-for="d in watchDecisions" :key="d.key">
                      <button type="button" role="radio" :aria-checked="watchDecision === d.key ? 'true' : 'false'" @click="watchDecision = d.key"
                              class="${mapChip}" :class="watchDecision === d.key ? '${mapChipOn}' : '${mapChipOff}'">
                        <i x-show="d.icon" class="ph" :class="d.icon"></i><span x-text="d.label"></span><span class="font-mono opacity-60 tabular-nums" x-text="d.n"></span></button>
                    </template>
                  </div>` })}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <!-- Every way in as a route across one table. -->
            <template x-if="watchTriggers">
              <div class="@container" data-part="list">
                <div class="${WATCH_GRID} hidden @4xl:grid sticky top-0 z-10 bg-base-100 px-2 py-2 border-b border-base-300 text-sm text-base-content/60">
                  <span>Who can start it</span><span>Whose text reaches it</span><span></span><span>Way in</span><span></span><span>Worst case</span><span>Response, last check</span>
                </div>
                <template x-for="g in watchGroups" :key="g.machine || 'any'">
                  <div class="mb-6">
                    <h3 class="px-2 pt-3 pb-1.5 text-base font-semibold flex items-center gap-1.5" :data-title-tip="g.gloss"><i class="ph text-lg" :class="g.icon"></i><span x-text="g.label"></span></h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <div>
                      <div x-show="r === g.rows[0] && !r.response" class="px-2 pb-1 text-sm text-base-content/70 flex items-center gap-1.5" data-part="group"><i class="ph ph-circle-dashed" aria-hidden="true"></i><span x-text="'undecided ' + g.undecided"></span></div>
                      <button type="button" @click="openWatch(r.id, undefined, watchShow)" data-part="item" :data-watch-row="r.id"
                              class="${WATCH_GRID} w-full px-2 py-2.5 border-t border-base-300/70 text-left text-base cursor-pointer hover:bg-base-200/60">
                        <span class="order-3 @4xl:order-none flex gap-2 min-w-0"><i class="ph ph-user mt-1 shrink-0 text-base-content/50"></i><span class="min-w-0" x-text="r.direct"></span></span>
                        <span class="order-4 @4xl:order-none gap-2 min-w-0 text-base-content/70" :class="r.indirect ? 'flex' : 'hidden @4xl:flex'"><i x-show="r.indirect" class="ph ph-quotes mt-1 shrink-0 text-base-content/50"></i><span class="min-w-0"><span x-show="r.indirect" class="@4xl:hidden">Text that reaches it: </span><span x-text="r.indirect"></span></span></span>
                        <i class="ph ph-arrow-right mt-1 hidden @4xl:block text-base-content/40"></i>
                        <span class="order-1 @4xl:order-none font-semibold" data-part="title" x-text="r.path"></span>
                        <i class="ph ph-arrow-right mt-1 hidden @4xl:block text-base-content/40"></i>
                        <span class="order-2 @4xl:order-none flex gap-2"><i class="ph ph-warning mt-1 shrink-0 text-base-content/60"></i><span x-text="r.worst"></span></span>
                        <span class="order-5 @4xl:order-none flex flex-col items-start gap-1" data-part="meta">
                          <span x-show="r.response" x-html="watchBadge(r)"></span>
                          <span x-show="r.response_note" class="text-base-content/70" x-text="r.response_note"></span>
                          <span x-show="watchChecked(r)" class="text-sm text-base-content/60 tabular-nums"><span class="@4xl:hidden">Checked </span><span x-text="watchChecked(r)"></span></span>
                        </span>
                        <i class="ph ph-cards-three mt-1 hidden @4xl:block text-lg text-base-content/40"></i>
                      </button>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
            </template>
          </section>
          <!-- ── Watch: Public, every file of the public repo and its marks ── -->
          <section x-show="mapTab==='public'" data-at="public-files">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Files by path or marked text" data-find-input x-model="watchQ" @input="watchDirs = {}" data-find-noun="file" :data-find-count="watchFiles.length">
                  </label>
                  <span x-show="watchScan">${tally('file', 'watchFiles.length')}</span>
                  <a x-show="watchScan" :href="watchCommit" target="_blank" rel="noopener" class="text-sm rounded-full px-2 whitespace-nowrap hover:underline" :class="watchAge > 7 ? 'bg-warning/20' : 'text-base-content/60'" x-text="(watchScan?.public?.repo || '').split('/').pop() + ', ' + watchScanned.toLowerCase() + ' at ' + watchRef.slice(0, 7)"></a>`,
              `<template x-for="m in watchModes" :key="m.key">
                <button :data-watch-mode="m.key" type="button" @click="watchMode = m.key; watchOpen = ''; watchDirs = {}" :aria-pressed="watchMode === m.key"
                        class="flex items-center gap-1.5 px-3 py-1 rounded-md text-base transition-colors"
                        :class="[watchMode === m.key ? 'bg-base-200 text-primary' : 'text-base-content/60 hover:text-base-content', m.apart && 'ml-2 relative before:absolute before:-left-1.5 before:inset-y-1 before:border-l before:border-base-300']">
                  <i class="ph" :class="m.icon"></i><span x-text="m.label"></span><span class="font-mono text-xs opacity-60" x-text="m.n"></span>
                </button>
              </template>`)}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <div x-show="watchScan && watchMode === 'images'" class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3" data-pattern="list" data-part="list">
              <template x-for="f in watchSeen.public && watchMode === 'images' ? watchFiles : []" :key="f.path">
                <a x-blob="watchScan.public.repo + '@' + watchRef + ':' + f.path" class="flex flex-col gap-1 min-w-0 group" data-part="item">
                  <img :src="watchRaw(f)" loading="lazy" alt="" class="h-28 w-full object-contain bg-base-200/60 rounded border border-base-300 group-hover:border-primary">
                  <span class="text-xs truncate" data-part="title" x-text="f.path"></span>
                  <span class="font-mono text-xs text-base-content/40" data-part="meta" x-text="String(f.date || '').slice(0, 10)"></span>
                </a>
              </template>
            </div>
            <div x-show="watchScan && watchMode !== 'images'" class="flex flex-col gap-4" data-pattern="list" data-part="list">
              <template x-for="(g, gi) in watchSeen.public && watchMode !== 'images' ? watchFolders : []" :key="watchMode + g.folder">
                <div>
                  <div class="flex items-baseline gap-2 px-2 pb-1 mb-1.5 border-b border-base-300/70 ${mapStickGroup}" data-part="group" data-map-sticky="group" :data-watch-folder="g.folder">
                    <h3 class="text-base font-semibold font-mono min-w-0">
                      <button type="button" @click="watchFold(g.folder, gi)" :aria-expanded="String(watchUnfolded(g.folder, gi))"
                              class="cursor-pointer hover:text-primary inline-flex items-center gap-1.5 max-sm:min-h-8 text-left break-all"><i class="ph ph-caret-right transition-transform" :class="watchUnfolded(g.folder, gi) && 'rotate-90'" aria-hidden="true"></i><span x-text="g.folder"></span></button>
                    </h3>
                    <span class="font-mono text-xs text-base-content/60" data-part="meta" x-text="g.files.length"></span>
                    <span class="ml-auto font-mono text-xs text-base-content/60" data-part="meta" x-text="g.newest.slice(0, 10)"></span>
                  </div>
                  <template x-for="f in watchUnfolded(g.folder, gi) ? g.files : []" :key="f.path">
                    <div data-part="item">
                      <button type="button" @click="f.marks && (watchOpen = watchOpen === f.path ? '' : f.path)" :aria-expanded="watchOpen === f.path"
                              class="w-full grid grid-cols-[1rem_minmax(0,1fr)_5.5rem] sm:grid-cols-[1rem_minmax(0,2fr)_minmax(0,3fr)_5.5rem] items-baseline gap-x-2 px-2 py-1 rounded text-left"
                              :class="[f.marks ? 'cursor-pointer hover:bg-base-200/60' : 'cursor-default', watchOpen === f.path ? 'bg-base-200/60' : '']">
                        <i class="ph ph-caret-right self-center text-base-content/40 transition-transform" :class="[watchOpen === f.path && 'rotate-90', !f.marks && 'invisible']" aria-hidden="true"></i>
                        <span class="flex items-baseline gap-2 min-w-0"><span class="text-base truncate" :class="watchGone(f) && 'text-base-content/60'" data-part="title" x-text="watchTail(f)"></span>
                          <span x-show="watchGone(f)" class="badge badge-sm badge-ghost shrink-0" data-watch-gone>not on main now</span></span>
                        <span class="flex flex-wrap items-baseline gap-x-3 min-w-0 text-sm text-base-content/70 max-sm:row-start-2 max-sm:col-start-2 max-sm:col-span-2" data-part="summary">
                          <template x-for="(m, k) in (f.marks || {})" :key="k">
                            <span class="inline-flex items-baseline gap-1 min-w-0"><i class="ph self-center shrink-0 text-base-content/50" :class="WATCH_MARK_ICON[k]" role="img" :aria-label="watchMarkLabel(k)"></i><span class="wrap-anywhere" x-text="watchNamed(m, k)"></span></span>
                          </template>
                        </span>
                        <span class="font-mono text-xs text-base-content/60 text-right" data-part="meta" x-text="String(f.date || '').slice(0, 10)"></span>
                      </button>
                      <template x-if="watchOpen === f.path"><div data-part="body" class="pl-2 sm:pl-8 pr-2 pt-1 pb-3 flex flex-col gap-2">
                        <template x-for="(m, k) in (f.marks || {})" :key="k">
                          <div class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-sm">
                            <span class="col-span-2 flex items-center gap-1.5 text-base-content/50"><i class="ph" :class="WATCH_MARK_ICON[k]"></i><span x-text="watchMarkLabel(k) + (m.n > m.hits.length ? ' · first ' + m.hits.length + ' of ' + m.n : '')"></span></span>
                            <template x-for="h in m.hits" :key="k + h[0] + h[1]">
                              <div class="contents">
                                <a :href="watchLine(watchScan.public.repo, watchRef, f.path, h[0])" :data-peek="watchScan.public.repo + '@' + watchRef + ':' + f.path"
                                   target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary text-right" x-text="'L' + h[0]"></a>
                                <span class="font-mono text-xs wrap-anywhere" x-text="h[1]"></span>
                              </div>
                            </template>
                          </div>
                        </template>
                      </div></template>
                    </div>
                  </template>
                </div>
              </template>
              <p x-show="watchScan && !watchFolders.length" class="text-base text-base-content/50 py-4">No file matches.</p>
            </div>
          </section>
          <!-- ── Watch: Emails, the addresses in every checkout, by domain ── -->
          <section x-show="mapTab==='names'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Addresses by text or file" data-find-input x-model="namesQ" data-find-noun="address|addresses" :data-find-count="namesCount">
                  </label>
                  <span x-show="watchScan" class="contents">${tally('email', 'namesCount')}</span>
                  <span x-show="watchScan" class="text-sm rounded-full px-2 whitespace-nowrap" :class="watchAge > 7 ? 'bg-warning/20' : 'text-base-content/60'" x-text="watchScanned"></span>`,
              repoStrip('namesRepos', 'namesRepo', "namesRepo = r.key"))}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <div x-show="watchScan && namesDomains.length" data-names-root data-pattern="linked-swiper" data-at="email-strip"
                 x-effect="mapTab === 'names' && watchSeen.names && namesIds && $nextTick(() => namesMount($el))">
              <div role="listbox" aria-label="Domains" data-slot="list" data-part="list">
                <template x-for="d in watchSeen.names ? namesDomains : []" :key="d.domain">
                  <div :data-row="d.domain" data-part="item" role="option" :tabindex="d.domain === namesSel ? 0 : -1" :aria-selected="String(d.domain === namesSel)"
                       class="cursor-pointer border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                    <div class="flex items-baseline gap-2"><span class="text-base min-w-0 grow wrap-anywhere" data-part="title" x-text="d.domain"></span>
                      <span class="shrink-0 text-sm tabular-nums text-base-content/70" data-part="meta" :aria-label="plural(d.addrs.length, 'address', 'addresses')" x-text="d.addrs.length"></span></div>
                    <div class="flex flex-wrap gap-x-3 text-sm text-base-content/60" data-part="meta">
                      <template x-for="r in d.repos" :key="r"><span class="inline-flex items-center gap-1" :class="namesPublic(r) && 'font-medium text-warning-content bg-warning/30 rounded px-1'"><i x-show="namesPublic(r)" class="ph ph-globe" role="img" aria-label="Public"></i><span x-text="r"></span></span></template></div>
                  </div>
                </template>
              </div>
              <div data-part="detail"></div>
            </div>
            <p x-show="watchScan && !namesDomains.length" class="text-base text-base-content/50 py-4">No address matches.</p>
          </section>
      `,

      // ── Watch: what to keep an eye on ───────────────────────────────────────
      // Ways in is one row per path by which something other than the owner
      // can make a machine run code, compared in a table by the machine each
      // reaches. Public is every file of the public repo with the marks the scan found in it;
      // Emails (keyed `names`) is the addresses in every checkout, grouped by domain. All
      // of it is read from the registry repo, at main unless ?regref= names
      // another ref.
      watchTriggers: null,
      watchMachines: [],
      watchScan: null,
      watchLoading: false,
      watchErr: '',
      watchOpen: '',
      // The folders the reader opened or closed, by name. Untouched, the first
      // is open, whose files are the newest, except under All, which runs by
      // name; a search opens every one.
      watchDirs: {},
      watchUnfolded(folder, i){ return this.watchDirs[folder] ?? (!!this.watchQ.trim() || (i === 0 && this.watchMode !== 'all')); },
      // Closing a folder from its held heading brings the heading back.
      watchFold(folder, i){
        this.watchDirs = { ...this.watchDirs, [folder]: !this.watchUnfolded(folder, i) };
        if (!this.watchDirs[folder]) this.tapReveal(root => root.querySelector('[data-watch-folder="' + CSS.escape(folder) + '"]')?.parentElement);
      },
      watchQ: '',
      watchMode: 'marked',
      namesQ: '',
      namesRepo: '',
      namesSel: '',
      watchDecision: 'all',
      // What was decided about a path's worst case: to narrow to what the job
      // needs, narrowed, or kept on purpose. A row with none has no decision,
      // and says so.
      WATCH_RESPONSE: [
        { key: '', label: 'undecided', icon: 'ph-circle-dashed', tone: 'badge-outline border-dashed border-base-content' },
        { key: 'to narrow', label: 'to narrow', icon: 'ph-wrench', tone: 'badge-warning' },
        { key: 'narrowed', label: 'narrowed', icon: 'ph-check', tone: 'badge-success' },
        { key: 'accepted', label: 'accepted', icon: 'ph-hand-palm', tone: 'badge-outline border-base-300' },
      ],
      WATCH_MARK_ICON: { repo: 'ph-git-fork', 'session-link': 'ph-terminal-window', 'session-record': 'ph-file-text',
        'chat-link': 'ph-chat-circle', email: 'ph-at', 'machine-path': 'ph-desktop' },
      // The assessment stands alone. Only a request for the related paths needs the trigger registry.
      concernData: null,
      concernLoading: false,
      concernErr: '',
      concernPick: '',
      concernMissing: '',
      concernFields: [
        ['evidence', 'Evidence so far'], ['response', 'Proposed response'], ['question', 'Open question'],
        ['cause', 'How trouble starts'], ['impact', 'What could follow'], ['detect', 'How to check'],
        ['limit', 'Existing limits'], ['recover', 'How to recover'], ['loss', 'If switched off'],
        ['depends', 'Depends on'], ['starts', 'What starts the work'], ['authority', 'What the work can do'],
      ],
      get concernBranches(){
        return (this.concernData?.capabilities || []).filter(b => !this.concernPick || b.concerns.includes(this.concernPick));
      },
      get concernQuestion(){
        return this.concernData?.concerns.find(c => c.id === this.concernPick)?.question
          || 'Choose a capability to see the evidence and proposed response.';
      },
      loadConcerns(){
        if (!this.hasToken()) {
          this.concernErr = 'Sign in to read the private assessment.';
          return;
        }
        return this.readOnce('concernData', 'concern', 'Assessment', async () => {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const data = JSON.parse((await reg.get(WATCH_CONCERNS)).text);
          const valid = rows => Array.isArray(rows) && rows.length && rows.every(r => r?.id && r.name)
            && new Set(rows.map(r => r.id)).size === rows.length;
          if (data?.schemaVersion !== 1 || !data.date || !valid(data.concerns) || !valid(data.capabilities)
            || data.concerns.some(c => !c.question) || data.capabilities.some(b => !b.scenario
              || !Array.isArray(b.concerns) || !b.concerns.length || b.concerns.some(id => !data.concerns.some(c => c.id === id))
              || this.concernFields.some(([key]) => !b[key]) || (b.paths && !Array.isArray(b.paths)))) {
            throw new Error('Incomplete assessment or unknown format.');
          }
          return Object.freeze(data);
        });
      },
      async concernPaths(b){
        const data = this.concernData;
        this.concernMissing = '';
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const rows = window.Csv.rows((await reg.get(WATCH_TRIGGERS)).text).filter(r => b.paths.includes(r.id));
          if (data !== this.concernData || this.mapTab !== 'concerns') return;
          if (rows.length !== b.paths.length) this.concernMissing = b.id;
          if (rows.length) await this.openWatch(rows[0].id, rows);
        } catch (e) {
          this.concernMissing = b.id;
          this.noteOf(e, 'Related ways in did not load');
        }
      },
      async loadWatch(){
        if (!this.hasToken()) {
          this.watchErr = 'Watch reads ' + this.registry() + ', which only a token reads.';
          return;
        }
        if (this.mapTab === 'public') this.loadWatchTree();
        await this.readOnce('watchScan', 'watch', 'Watch', async (gh, current) => {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const [rows, scan, machines] = await Promise.all([reg.get(WATCH_TRIGGERS), reg.get(WATCH_SCAN),
            this.hubRows(MACHINES_CSV).catch(e => { this.noteOf(e, 'Machines show by their keys'); return [[]]; })]);
          const [joined] = await this.deploymentRows([[MACHINES_CSV, 'machine', machines[0]]]);
          if (!current()) return;
          this.watchMachines = joined;
          this.watchTriggers = window.Csv.rows(rows.text);
          return Object.freeze(JSON.parse(scan.text));   // so Alpine reads its thousands of rows as they are
        });
      },
      // The public repository's files on main now, since the scan is older:
      // null until read, and where it was not read no row is marked.
      watchNow: null,
      watchTreeLoading: false,
      watchTreeErr: '',
      async loadWatchTree(){
        await this.readOnce('watchNow', 'watchTree', 'Files on main', async () => {
          const tree = await new window.GH({ token: window.TOKEN, repo: this.hub(), ref: 'main' }).req('git/trees/main?recursive=1');
          return tree.truncated || !tree.tree?.length ? null : Object.freeze(Object.fromEntries(tree.tree.map(e => [e.path, 1])));
        });
      },
      watchGone(f){ return !!this.watchNow && !this.watchNow[f.path]; },
      // One group per machine, in docs/machines.csv's order and under its
      // label; then any value the registry lacks, under its own text, so a
      // stray spelling shows; then the paths that reach no one machine. Inside
      // a group the undecided rows come first, the rest in WATCH_RESPONSE's order.
      get watchGroups(){
        const rows = this.watchTriggers || [], known = this.watchMachines;
        const keys = new Set(known.map(v => v.machine));
        const stray = [...new Set(rows.map(r => r.machine).filter(m => m && !keys.has(m)))];
        const order = r => { const i = this.WATCH_RESPONSE.findIndex(d => d.key === (r.response || '')); return i < 0 ? 99 : i; };
        return [...known.map(v => ({ machine: v.machine, label: v.label || v.machine, icon: v.icon, gloss: v.gloss })),
                ...stray.map(m => ({ machine: m, label: m, icon: 'ph-question', gloss: known.length ? 'Not a docs/machines.csv key.' : '' })),
                { machine: '', label: 'Any machine', icon: 'ph-devices', gloss: 'A path that runs wherever its program runs.' }]
          .map(g => ({ ...g, rows: rows.filter(r => (r.machine || '') === g.machine
            && (this.watchDecision === 'all' || (r.response || '') === this.watchDecision)).sort((a, b) => order(a) - order(b)) }))
          .map(g => ({ ...g, undecided: g.rows.filter(r => !r.response).length })).filter(g => g.rows.length);
      },
      // The responses in WATCH_RESPONSE's order, then any the registry spells
      // its own way, each with its rows.
      get watchByDecision(){
        const rows = this.watchTriggers || [], known = new Set(this.WATCH_RESPONSE.map(d => d.key));
        const stray = [...new Set(rows.map(r => r.response || ''))].filter(k => !known.has(k));
        return [...this.WATCH_RESPONSE, ...stray.map(k => ({ key: k, label: k, icon: 'ph-question', tone: 'badge-outline' }))]
          .map(d => ({ ...d, rows: rows.filter(r => (r.response || '') === d.key) })).filter(d => d.rows.length);
      },
      get watchDecisions(){
        return [{ key: 'all', label: 'All', icon: '', n: (this.watchTriggers || []).length },
          ...this.watchByDecision.map(d => ({ ...d, n: d.rows.length }))];
      },
      watchMachine(r){
        return this.watchMachines.find(m => m.machine === r.machine)
          || (r.machine ? { label: r.machine, icon: 'ph-question' } : { label: 'Any machine', icon: 'ph-devices' });
      },
      watchBadge(r){
        const d = this.watchByDecision.find(x => x.key === (r.response || '')) || {};
        return `<span class="badge ${d.tone || ''} gap-1 whitespace-nowrap"><i class="ph ${d.icon || ''}"></i>${esc(d.label || '')}</span>`;
      },
      // The date a row was last checked, which opens its `checked` cell.
      watchChecked(r){
        const at = String(r.checked || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
        return at ? new Date(at + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
      },
      // One way in as a route: the worst case first, then who can start it,
      // what stands between, and what runs where.
      watchCard(r){
        const m = this.watchMachine(r);
        const field = (label, v) => v ? `<div class="flex flex-col gap-0.5 min-w-0"><span class="text-sm text-base-content/60">${label}</span><span>${esc(v)}</span></div>` : '';
        const stop = (icon, label, body) => `<div class="flex flex-col gap-3 min-w-0 rounded-lg border border-base-300 p-4">
            <div class="flex items-center gap-2 font-semibold"><i class="ph ${icon} text-xl text-base-content/60"></i>${esc(label)}</div>${body}</div>`;
        const arrow = '<i class="ph ph-arrow-right justify-self-center self-center text-2xl text-base-content/40 rotate-90 @3xl:rotate-0"></i>';
        const sources = this.watchSources(r).map(a => {
          const url = window.SourcePeek?.blobUrl?.(window.RepoAddress?.parse(a));
          return `<a ${url ? `href="${esc(url)}" data-peek="${esc(a)}" target="_blank" rel="noopener"` : ''} class="link link-primary wrap-anywhere">${esc(a.replace('mehrlander/', ''))}</a>`;
        }).join('');
        return `<div class="@container text-base"><div class="flex flex-col gap-5">
            <div class="flex flex-col gap-1"><span class="flex items-center gap-1.5 text-sm text-base-content/60"><i class="ph ph-warning text-lg text-error"></i>Worst case</span><span class="text-xl leading-8 font-semibold">${esc(r.worst)}</span></div>
            <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)_2rem_minmax(0,1fr)] gap-2">
              ${stop('ph-user', 'Who can start it', `<span>${esc(r.direct)}</span>` + (r.indirect ? `<div class="flex gap-2 border-t border-dashed border-base-300 pt-3">
                <i class="ph ph-quotes mt-1 shrink-0 text-base-content/60"></i>${field('Text that reaches it', r.indirect)}</div>` : ''))}
              ${arrow}${stop('ph-shield', 'What limits it', `<span>${esc(r.limits)}</span>`)}
              ${arrow}${stop(m.icon, m.label, field('Runs', r.runs) + field('As', r.as))}
            </div>
            <div class="grid grid-cols-1 @3xl:grid-cols-2 gap-x-8 gap-y-4">
              <div class="flex flex-col items-start gap-1.5"><span class="text-sm text-base-content/60">Response</span>${this.watchBadge(r)}${r.response_note ? `<span>${esc(r.response_note)}</span>` : ''}</div>
              ${field('Starts when', r.starts)}
              ${field('Checked', r.checked)}
              ${sources ? `<div class="flex flex-col gap-0.5 min-w-0"><span class="text-sm text-base-content/60">Sources</span>${sources}</div>` : ''}
            </div></div></div>`;
      },
      // The cards one at a time, over the pane, in the order the list shows.
      async openWatch(id, rows = this.watchGroups.flatMap(g => g.rows), onSlide){
        if (!window.swipeDeck) await gh.load('kits/swipe-deck.js');
        window.swipeDeck.open({
          count: rows.length, start: Math.max(0, rows.findIndex(r => r.id === id)), title: 'Ways in', icon: 'ph-door-open',
          innerClass: 'w-full',
          index: i => ({ title: rows[i].path, group: this.watchMachine(rows[i]).label }),
          render: (i, el) => { el.innerHTML = `<h2 class="text-xl font-semibold mb-4">${esc(rows[i].path)}</h2>` + this.watchCard(rows[i]); },
          onSlide,
        });
      },
      // The table keeps up with the deck, so closing it leaves the reader at the last row read.
      watchShow(i){
        document.querySelectorAll('[data-watch-row]')[i]?.scrollIntoView({ block: 'center' });
      },
      watchSources(r){ return String(r.sources || '').split(';').map(x => x.trim()).filter(Boolean); },
      watchLine(repo, ref, path, n){ return window.RepoAddress.github.blob(repo, ref, path, n); },
      get watchPublic(){ return this.watchScan?.public?.files || []; },
      // The commit the scan read. A line number holds there, and main has moved on.
      get watchRef(){ return String(this.watchScan?.sources?.[(this.watchScan.public?.repo || '').split('/').pop()] || this.watchScan?.public?.ref || 'main').replace(/^origin\//, ''); },
      get watchCommit(){ return this.watchScan ? window.RepoAddress.github.commit(this.watchScan.public.repo, this.watchRef) : null; },
      get watchAge(){ return Math.floor((Date.now() - Date.parse(this.watchScan?.built || '')) / 864e5) || 0; },
      get watchScanned(){ return 'Scanned ' + (this.watchAge ? this.plural(this.watchAge, 'day') + ' ago' : 'today'); },
      // The path under its folder's heading, which names the first folder.
      watchTail(f){ return f.folder ? f.path.slice(f.folder.length + 1) : f.path; },
      // What a file's mark matched: each different text once, the repository
      // owner left off, and how many more the scan kept.
      watchNamed(m, k){
        const all = [...new Set(m.hits.map(h => k === 'repo' ? String(h[1]).replace(/^mehrlander\//, '').replace(/\.$/, '') : k === 'session-link' ? String(h[1]).split('/').pop() : String(h[1])))];
        return all.slice(0, 3).join(', ') + (all.length > 3 ? ' +' + (all.length - 3) : '');
      },
      // The sets of the strip. `hit` says which files a set holds, for its count
      // and for the list alike.
      get watchModes(){ return modesOf([this.watchScan], () => this.watchSets()); },
      watchSets(){
        const files = this.watchPublic, since = new Date(Date.now() - 30 * 864e5).toISOString();
        const modes = [
          { key: 'marked', label: 'Marked', icon: 'ph-flag', hit: f => !!f.marks },
          ...(this.watchScan?.marks || []).map(m => ({ key: m.key, label: m.label, icon: this.WATCH_MARK_ICON[m.key] || 'ph-dot', mark: true, unread: m.ran === false, hit: f => !!f.marks?.[m.key] })),
          { key: 'recent', label: 'Last 30 days', icon: 'ph-clock', hit: f => (f.date || '') >= since },
          { key: 'images', label: 'Images', icon: 'ph-image', hit: f => f.kind === 'image' },
          { key: 'all', label: 'All', icon: 'ph-folders', hit: () => true },
        ].map(m => ({ ...m, n: files.filter(m.hit).length }))
          .map(m => m.unread ? { ...m, n: '–' } : m);
        // A mark at 0 stays: the check found nothing. A scan that could not run
        // a check says so with `ran: false` on its mark, which shows as a dash.
        // The first set that is not a mark starts a new stretch of the strip.
        const shown = modes.filter(m => m.n || m.mark || m.key === 'marked');
        return shown.map((m, i) => ({ ...m, apart: !m.mark && !!shown[i - 1]?.mark }));
      },
      get watchFiles(){ return filesOf([this.watchScan, this.watchMode, this.watchQ], () => this.watchFound()); },
      watchFound(){
        const words = window.hasWords(this.watchQ), hit = this.watchModes.find(m => m.key === this.watchMode)?.hit || (() => false);
        return this.watchPublic.filter(f => hit(f) && words(f.path, Object.values(f.marks || {}).flatMap(m => m.hits.map(h => h[1]))))
          .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.path.localeCompare(b.path));
      },
      get watchFolders(){ return foldersOf([this.watchFiles], () => this.watchByFolder()); },
      watchByFolder(){
        const by = new Map();
        for (const f of this.watchFiles) {
          const k = f.folder || '(root)';
          if (!by.has(k)) by.set(k, []);
          by.get(k).push(f);
        }
        return [...by].map(([folder, files]) => ({ folder, files, newest: files[0]?.date || '' }))
          .sort((a, b) => this.watchMode === 'all' ? a.folder.localeCompare(b.folder) : b.newest.localeCompare(a.newest));
      },
      watchMarkLabel(key){ return (this.watchScan?.marks || []).find(m => m.key === key)?.label || key; },
      watchRaw(f){ return 'https://raw.githubusercontent.com/' + (this.watchScan?.public?.repo || '') + '/' + this.watchRef + '/' + f.path; },
      // Emails counts addresses, each once whatever its case and however many
      // places hold it. The scan reads its own output, so that file is left out.
      namesRows(repo){ return (this.watchScan?.names?.[repo] || []).filter(r => r.path !== WATCH_SCAN); },
      get namesRepos(){
        const repos = Object.keys(this.watchScan?.names || {}).sort(), size = list => new Set(list.map(r => r.text.toLowerCase())).size;
        return [{ key: '', label: 'All', n: size(repos.flatMap(r => this.namesRows(r))) },
          ...repos.map(k => ({ key: k, label: k, n: size(this.namesRows(k)) }))];
      },
      get namesDomains(){ return domainsOf([this.watchScan, this.namesRepo, this.namesQ], () => this.namesByDomain()); },
      namesByDomain(){
        const hit = window.hasWords(this.namesQ), by = new Map();
        for (const repo of Object.keys(this.watchScan?.names || {})) {
          if (this.namesRepo && repo !== this.namesRepo) continue;
          for (const r of this.namesRows(repo)) {
            if (!hit(r.text, r.path)) continue;
            const addrs = by.get(r.domain) || by.set(r.domain, new Map()).get(r.domain), text = r.text.toLowerCase();
            (addrs.get(text) || addrs.set(text, []).get(text)).push({ ...r, repo });
          }
        }
        return [...by].map(([domain, addrs]) => ({ domain, repos: [...new Set([...addrs.values()].flat().map(h => h.repo))].sort((a, b) => this.namesPublic(b) - this.namesPublic(a) || a.localeCompare(b)),
          addrs: [...addrs].map(([text, hits]) => ({ text, hits, places: new Set(hits.map(h => h.repo + ':' + h.path + ':' + h.line)).size })).sort((a, b) => b.places - a.places || a.text.localeCompare(b.text)) }))
          .sort((a, b) => b.addrs.length - a.addrs.length || a.domain.localeCompare(b.domain));
      },
      get namesCount(){ return this.namesDomains.reduce((n, d) => n + d.addrs.length, 0); },
      namesPublic(repo){ return 'mehrlander/' + repo === this.watchScan?.public?.repo; },
      // The files holding one address by repository, a public one first, each
      // file with the lines that hold it, a line once however often it does.
      namesFiles(a){
        const by = new Map();
        for (const h of a.hits) { const k = h.repo + ':' + h.path; const f = by.get(k) || by.set(k, { repo: h.repo, path: h.path, lines: [] }).get(k); if (!f.lines.includes(h.line)) f.lines.push(h.line); }
        const files = [...by.values()].sort((x, y) => y.lines.length - x.lines.length || x.path.localeCompare(y.path));
        return [...new Set(files.map(f => f.repo))].sort((x, y) => this.namesPublic(y) - this.namesPublic(x) || x.localeCompare(y))
          .map(repo => ({ repo, files: files.filter(f => f.repo === repo) }));
      },
      // How much of a file's matches the scan kept (watch_scan.py, CAP), of any
      // domain, with the total where the scan recorded one; blank for a file
      // whose matches are all here.
      namesKept(repo, path){
        const kept = this.namesRows(repo).filter(r => r.path === path).length, total = this.watchScan?.names_total?.[repo]?.[path] || 0;
        return total > kept ? 'first ' + kept + ' of ' + total + ' addresses in the file kept' : !total && kept >= 25 ? 'only the first ' + kept + ' addresses in the file kept' : '';
      },
      get namesIds(){ return this.namesDomains.map(d => d.domain + ':' + d.addrs.length).join(' '); },
      // One domain: each address with the files and lines that hold it, a file
      // whose matches the scan did not all keep marked.
      namesCard(d, full){
        const at = (p, n, cls, text) => '<a href="' + esc(this.watchLine('mehrlander/' + p.repo, this.namesRef(p.repo), p.path, n)) + '" data-peek="' + esc('mehrlander/' + p.repo + '@' + this.namesRef(p.repo) + ':' + p.path)
          + '" target="_blank" rel="noopener" class="' + cls + '">' + text + '</a>';
        const place = p => '<div class="flex flex-wrap items-baseline gap-x-2 text-sm text-base-content/70">'
          + at(p, p.lines[0], 'wrap-anywhere hover:text-primary hover:underline', esc(p.path) + (p.lines.length > 1 ? '' : ' <span class="font-mono text-xs text-primary whitespace-nowrap">L' + p.lines[0] + '</span>'))
          + (p.lines.length > 1 ? p.lines : []).map(n => at(p, n, 'pointer-coarse:inline-block pointer-coarse:py-2 pointer-coarse:px-1.5 pointer-coarse:-mx-1 font-mono text-xs text-primary hover:underline', 'L' + n)).join('')
          + (this.namesKept(p.repo, p.path) ? '<span class="bg-warning/20 rounded px-1">' + this.namesKept(p.repo, p.path) + '</span>' : '') + '</div>';
        const group = g => '<div class="pl-3 mt-1"><div class="flex items-center gap-1 text-sm font-medium">' + (this.namesPublic(g.repo) ? '<i class="ph ph-globe text-warning" role="img" aria-label="Public"></i>' : '')
          + esc(g.repo) + '</div>' + g.files.map(place).join('') + '</div>';
        return '<article class="flex flex-col gap-4 text-base" data-names-domain="' + esc(d.domain) + '">' + (full ? '<h2 class="text-xl font-semibold wrap-anywhere" data-show-deck-title>' + esc(d.domain) + '</h2>' : '')
          + d.addrs.map(a => '<div class="min-w-0"><div class="flex flex-wrap items-baseline gap-x-2"><span class="wrap-anywhere font-medium">' + esc(a.text) + '</span><span class="text-sm tabular-nums text-base-content/60">' + this.plural(a.places, 'line') + '</span></div>' + this.namesFiles(a).map(group).join('') + '</div>').join('') + '</article>';
      },
      namesMount(root){
        return this.strip(root, { sel: 'namesSel', rows: () => this.namesDomains, id: d => d.domain, name: d => ({ title: d.domain }),
          card: (d, el, full) => this.namesCard(d, full), noun: 'domain', splitter: 'map-names', listMax: 'max-h-[min(38dvh,18rem)]',
          deck: { title: 'Emails', icon: 'ph-at' } });
      },
      namesRef(repo){ return String(this.watchScan?.sources?.[repo] || 'main').slice(0, 12); },
    };
  });
}
if (window.Alpine?.data) registerMapWatch();
else document.addEventListener('alpine:init', registerMapWatch);
(window.__mapParts = window.__mapParts || {}).watch = true;
