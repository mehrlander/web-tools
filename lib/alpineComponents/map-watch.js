// map-watch.js: the Map's Ways in, Public and Names tabs (map.js, MAP_PARTS), in a file of their own.
// The ways someone else's code reaches a machine, and the last scan's findings.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapWatch() {
  Alpine.data('mapWatch', function () {
    const {
      useRef, tally, mapToolbar, repoStrip, ctxPrivRef, MACHINES_CSV, esc, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    // The Watch tab, read from the registry repo with a token: the trigger
    // paths are authored rows, and Public and Names read the scan that
    // sessions/tools/watch_scan.py writes there. A trigger's machine is a
    // docs/machines.csv key, blank for a path that reaches no one machine.
    const WATCH_TRIGGERS = 'data/design/triggers.csv';
    const WATCH_SCAN = 'state/watch.json';
    const WATCH_BUILDER = 'sessions/tools/watch_scan.py';
    // Version A's columns: who, arrow, way in, arrow, worst case, response.
    const WATCH_GRID = 'grid grid-cols-1 gap-y-2 @4xl:grid-cols-[minmax(0,2fr)_1rem_minmax(0,0.9fr)_1rem_minmax(0,1.2fr)_minmax(0,0.9fr)_1.5rem] gap-x-4 items-start';
    // The two versions under trial share a session's pick through the address.
    const askedLayout = () => { try { return new URLSearchParams(location.search).get('watchLayout') === 'b' ? 'b' : 'a'; } catch { return 'a'; } };

    return {
      init() { this.partOpened('watch', this); },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'watch': case 'public': case 'names':
            P.push(this.loadWatch()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add }) {
        switch (this.mapTab) {
          case 'watch':
            add(WATCH_TRIGGERS, 'Private registry', 'Requires a token', this.registry(), ctxPrivRef()); add(MACHINES_CSV, 'Machines'); break;
          case 'public':
          case 'names':
            add(WATCH_SCAN, 'Private scan', 'Requires a token', this.registry(), ctxPrivRef());
            add(WATCH_BUILDER, 'Builder', 'Requires a token', this.registry(), ctxPrivRef()); break;
        }
      },

      template: `
          <!-- ── Watch: Ways in, one row per path by which someone else's code reaches a machine ── -->
          <section x-show="mapTab==='watch'">
            ${mapToolbar('', { show: "watchTriggers && watchLayout === 'a'", html: `<div class="flex items-center gap-1.5" role="radiogroup" aria-label="Response" data-slot="frame:selector">
                    <template x-for="d in watchDecisions" :key="d.key">
                      <button type="button" role="radio" :aria-checked="watchDecision === d.key ? 'true' : 'false'" @click="watchDecision = d.key"
                              class="${mapChip}" :class="watchDecision === d.key ? '${mapChipOn}' : '${mapChipOff}'">
                        <i x-show="d.icon" class="ph" :class="d.icon"></i><span x-text="d.label"></span><span class="font-mono opacity-60 tabular-nums" x-text="d.n"></span></button>
                    </template>
                  </div>` },
              `<div class="join" role="radiogroup" aria-label="Version" data-watch-switch>
                <template x-for="k in ['a', 'b']" :key="k">
                  <button type="button" role="radio" :aria-checked="watchLayout === k ? 'true' : 'false'" @click="setWatchLayout(k)"
                          class="btn btn-sm join-item" :class="watchLayout === k && 'btn-primary'" x-text="'Version ' + k.toUpperCase()"></button>
                </template>
              </div>`)}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <!-- Version A: every way in as a route across one table. -->
            <template x-if="watchTriggers && watchLayout === 'a'">
              <div class="@container" data-part="list">
                <div class="${WATCH_GRID} hidden @4xl:grid sticky top-0 z-10 bg-base-100 px-2 py-2 border-b border-base-300 text-sm text-base-content/60">
                  <span>Who can start it</span><span></span><span>Way in</span><span></span><span>Worst case</span><span>Response</span>
                </div>
                <template x-for="g in watchGroups" :key="g.machine || 'any'">
                  <div class="mb-6">
                    <h3 class="px-2 pt-3 pb-1.5 text-base font-semibold flex items-center gap-1.5" :data-title-tip="g.gloss"><i class="ph text-lg" :class="g.icon"></i><span x-text="g.label"></span></h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <button type="button" @click="openWatch(r.id, undefined, watchShow)" data-part="item" :data-watch-row="r.id"
                              class="${WATCH_GRID} w-full px-2 py-2.5 border-t border-base-300/70 text-left text-base cursor-pointer hover:bg-base-200/60">
                        <span class="order-3 @4xl:order-none flex flex-col gap-1 min-w-0">
                          <span class="flex gap-2"><i class="ph ph-user mt-1 shrink-0 text-base-content/50"></i><span x-text="r.direct"></span></span>
                          <span x-show="r.indirect" class="flex gap-2 text-base-content/70"><i class="ph ph-quotes mt-1 shrink-0 text-base-content/50" data-title-tip="Text that reaches it"></i><span x-text="r.indirect"></span></span>
                        </span>
                        <i class="ph ph-arrow-right mt-1 hidden @4xl:block text-base-content/40"></i>
                        <span class="order-1 @4xl:order-none font-semibold" data-part="title" x-text="r.path"></span>
                        <i class="ph ph-arrow-right mt-1 hidden @4xl:block text-base-content/40"></i>
                        <span class="order-2 @4xl:order-none flex gap-2"><i class="ph ph-warning mt-1 shrink-0 text-base-content/60"></i><span x-text="r.worst"></span></span>
                        <span class="order-4 @4xl:order-none flex flex-col items-start gap-1" data-part="meta">
                          <span x-html="watchBadge(r)"></span>
                          <span x-show="r.response_note" class="text-base-content/70" x-text="r.response_note"></span>
                        </span>
                        <i class="ph ph-cards-three mt-1 hidden @4xl:block text-lg text-base-content/40"></i>
                      </button>
                    </template>
                  </div>
                </template>
              </div>
            </template>
            <!-- Version B: the ways in by response, beside one drawn as a route. -->
            <template x-if="watchTriggers && watchLayout === 'b'">
              <div data-watch-root x-effect="watchMount($el, mapTab)">
                <div data-watch-list>
                  <template x-for="g in watchByDecision" :key="g.key">
                    <div class="mb-3">
                      <h3 class="sticky top-0 z-10 bg-base-100 flex items-center gap-1.5 px-3 py-1.5 text-base font-semibold border-b border-base-300/70">
                        <i class="ph" :class="g.icon"></i><span x-text="g.label"></span><span class="font-mono text-xs font-normal text-base-content/50" x-text="g.rows.length"></span></h3>
                      <template x-for="r in g.rows" :key="r.id">
                        <div role="option" tabindex="-1" :data-watchrow="r.id" class="flex gap-2 px-3 py-2 text-base cursor-pointer hover:bg-base-200/60 aria-selected:bg-primary/10">
                          <i class="ph mt-1 shrink-0 text-base-content/60" :class="watchMachine(r).icon" :data-title-tip="watchMachine(r).label"></i>
                          <span x-text="r.path"></span>
                        </div>
                      </template>
                    </div>
                  </template>
                </div>
                <div data-watch-detail></div>
              </div>
            </template>
          </section>
          <!-- ── Watch: Public, every file of the public repo and its marks ── -->
          <section x-show="mapTab==='public'">
            ${mapToolbar(`<label class="input input-sm input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Files by path or marked text" data-find-input x-model="watchQ" data-find-noun="file" :data-find-count="watchFiles.length">
                  </label>
                  <span x-show="watchScan">${tally('file', 'watchFiles.length')}</span>
                  <span x-show="watchScan" class="font-mono text-xs" x-text="watchScan?.public?.repo + '@' + String(watchScan?.sources?.['web-tools'] || '').slice(0, 7) + ' · ' + String(watchScan?.built || '').slice(0, 10)"></span>`,
              `<template x-for="m in watchModes" :key="m.key">
                <button type="button" @click="watchMode = m.key; watchOpen = ''; watchDir = ''" :aria-pressed="watchMode === m.key"
                        class="flex items-center gap-1.5 px-3 py-1 rounded-md text-base transition-colors"
                        :class="watchMode === m.key ? 'bg-base-200 text-primary' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph" :class="m.icon"></i><span x-text="m.label"></span><span class="font-mono text-xs opacity-60" x-text="m.n"></span>
                </button>
              </template>`)}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <div x-show="watchScan && watchMode === 'images'" class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3" data-pattern="list" data-part="list">
              <template x-for="f in watchMode === 'images' ? watchFiles : []" :key="f.path">
                <a x-blob="watchScan.public.repo + '@' + watchRef + ':' + f.path" class="flex flex-col gap-1 min-w-0 group" data-part="item">
                  <img :src="watchRaw(f)" loading="lazy" alt="" class="h-28 w-full object-contain bg-base-200/60 rounded border border-base-300 group-hover:border-primary">
                  <span class="text-xs truncate" data-part="title" x-text="f.path"></span>
                  <span class="font-mono text-xs text-base-content/40" data-part="meta" x-text="String(f.date || '').slice(0, 10)"></span>
                </a>
              </template>
            </div>
            <div x-show="watchScan && watchMode !== 'images'" class="flex flex-col gap-4" data-pattern="list" data-part="list">
              <template x-for="g in watchMode === 'images' ? [] : watchFolders" :key="watchMode + g.folder">
                <div>
                  <button type="button" @click="watchDir = watchDir === g.folder ? '' : g.folder"
                          :aria-expanded="watchMode !== 'all' || watchDir === g.folder"
                          class="w-full flex items-baseline gap-2 px-2 pb-1 mb-1.5 border-b border-base-300/70 text-left" data-part="group">
                    <h3 class="text-base font-semibold font-mono" x-text="g.folder + '/'"></h3>
                    <span class="font-mono text-xs text-base-content/40" data-part="meta" x-text="g.files.length"></span>
                    <span class="ml-auto font-mono text-xs text-base-content/40" data-part="meta" x-text="g.newest.slice(0, 10)"></span>
                  </button>
                  <template x-for="f in (watchMode !== 'all' || watchDir === g.folder) ? g.files : []" :key="f.path">
                    <div data-part="item">
                      <button type="button" @click="f.marks && (watchOpen = watchOpen === f.path ? '' : f.path)" :aria-expanded="watchOpen === f.path"
                              class="w-full grid grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1 rounded text-left"
                              :class="[f.marks ? 'hover:bg-base-200/60' : 'cursor-default', watchOpen === f.path ? 'bg-base-200/60' : '']">
                        <span class="font-mono text-xs text-base-content/50" data-part="meta" x-text="String(f.date || '').slice(0, 10)"></span>
                        <span class="text-base truncate" data-part="title" x-text="f.path"></span>
                        <span class="flex items-center gap-2 max-sm:col-start-2 font-mono text-xs text-base-content/50" data-part="meta">
                          <template x-for="(m, k) in (f.marks || {})" :key="k">
                            <span class="flex items-center gap-0.5" :data-title-tip="watchMarkLabel(k)"><i class="ph" :class="WATCH_MARK_ICON[k]"></i><span x-text="m.n"></span></span>
                          </template>
                        </span>
                      </button>
                      <div x-show="watchOpen === f.path" data-part="body" class="pl-2 sm:pl-[6.5rem] pr-2 pt-1 pb-3 flex flex-col gap-2">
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
                      </div>
                    </div>
                  </template>
                </div>
              </template>
              <p x-show="watchScan && !watchFolders.length" class="text-base text-base-content/50 py-4">No file matches.</p>
            </div>
          </section>
          <!-- ── Watch: Names, email addresses in every checkout, by domain ── -->
          <section x-show="mapTab==='names'">
            ${mapToolbar(`<label class="input input-sm input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Addresses by text or file" data-find-input x-model="namesQ" data-find-noun="address|addresses" :data-find-count="namesDomains.reduce((n, g) => n + g.hits.length, 0)">
                  </label>
                  <span x-show="watchScan">${tally('email', 'namesDomains.reduce((n, g) => n + g.hits.length, 0)')}</span>`,
              repoStrip('namesRepos', 'namesRepo', "namesRepo = r.key; namesOpen = ''"))}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <div x-show="watchScan" class="columns-1 lg:columns-2 2xl:columns-3 gap-10" data-pattern="list" data-part="list">
              <template x-for="d in namesDomains" :key="d.domain">
                <div class="break-inside-avoid" data-part="item">
                  <button type="button" @click="namesOpen = namesOpen === d.domain ? '' : d.domain" :aria-expanded="namesOpen === d.domain"
                          class="w-full grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1 rounded text-left hover:bg-base-200/60"
                          :class="namesOpen === d.domain ? 'bg-base-200/60' : ''">
                    <span class="font-mono text-xs text-base-content/50 text-right" data-part="meta" x-text="d.hits.length"></span>
                    <span class="text-base truncate font-mono" data-part="title" x-text="d.domain"></span>
                    <span class="font-mono text-xs text-base-content/40" data-part="meta" x-text="d.repos.join(' · ')"></span>
                  </button>
                  <div x-show="namesOpen === d.domain" data-part="body" class="pl-2 sm:pl-[3.5rem] pr-2 pt-1 pb-3 flex flex-col gap-0.5">
                    <template x-for="(h, i) in (namesOpen === d.domain ? d.hits : [])" :key="i">
                      <a :href="watchLine('mehrlander/' + h.repo, namesRef(h.repo), h.path, h.line)" :data-peek="'mehrlander/' + h.repo + ':' + h.path"
                         target="_blank" rel="noopener" class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-sm hover:text-primary">
                        <span class="font-mono text-xs wrap-anywhere" x-text="h.text"></span>
                        <span class="font-mono text-xs text-base-content/40 truncate max-w-[16rem]" x-text="h.repo + ':' + h.path + ':' + h.line"></span>
                      </a>
                    </template>
                  </div>
                </div>
              </template>
            </div>
            <p x-show="watchScan && !namesDomains.length" class="text-base text-base-content/50 py-4">No address matches.</p>
          </section>
      `,

      // ── Watch: what to keep an eye on ───────────────────────────────────────
      // Ways in is one row per path by which something other than the owner
      // can make a machine run code: version A compares them in a table by the
      // machine each reaches, version B lists them by response beside one card. Public
      // is every file of the public repo with the marks the scan found in it;
      // Names is the email addresses in every checkout, grouped by domain. All
      // of it is read from the registry repo, at main unless ?regref= names
      // another ref.
      watchTriggers: null,
      watchMachines: [],
      watchScan: null,
      watchLoading: false,
      watchErr: '',
      watchOpen: '',
      watchDir: '',
      watchQ: '',
      watchMode: 'marked',
      namesQ: '',
      namesRepo: '',
      namesOpen: '',
      watchLayout: askedLayout(),
      watchDecision: 'all',
      watchSel: '',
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
        'chat-link': 'ph-chat-circle', email: 'ph-at' },
      async loadWatch(){
        if ((this.watchTriggers && this.watchScan) || this.watchLoading) return;
        if (!this.hasToken()) {
          this.watchErr = 'Watch reads ' + this.registry() + ', which only a token reads.';
          return;
        }
        this.watchLoading = true;
        this.watchErr = '';
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          const hub = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [rows, scan, ven] = await Promise.all([reg.get(WATCH_TRIGGERS), reg.get(WATCH_SCAN), hub.get(MACHINES_CSV).catch(() => null)]);
          this.watchMachines = ven ? window.Csv.rows(ven.text) : [];
          this.watchTriggers = window.Csv.rows(rows.text);
          this.watchScan = JSON.parse(scan.text);
        } catch (e) {
          this.watchErr = 'Watch did not load (' + this.registry() + '): ' + (e?.message || e);
        } finally { this.watchLoading = false; }
      },
      // One group per machine, in docs/machines.csv's order and under its
      // label; then any value the registry lacks, under its own text, so a
      // stray spelling shows; then the paths that reach no one machine.
      get watchGroups(){
        const rows = this.watchTriggers || [], known = this.watchMachines;
        const keys = new Set(known.map(v => v.machine));
        const stray = [...new Set(rows.map(r => r.machine).filter(m => m && !keys.has(m)))];
        return [...known.map(v => ({ machine: v.machine, label: v.label || v.machine, icon: v.icon, gloss: v.gloss })),
                ...stray.map(m => ({ machine: m, label: m, icon: 'ph-question', gloss: 'Not a docs/machines.csv key.' })),
                { machine: '', label: 'Any machine', icon: 'ph-devices', gloss: 'A path that runs wherever its program runs.' }]
          .map(g => ({ ...g, rows: rows.filter(r => (r.machine || '') === g.machine
            && (this.watchDecision === 'all' || (r.response || '') === this.watchDecision)) }))
          .filter(g => g.rows.length);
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
      setWatchLayout(k){
        this.watchLayout = k;
        const u = new URL(location.href);
        u.searchParams.set('watchLayout', k);
        try { history.replaceState(history.state, '', u); } catch {}
      },
      // One way in as a route: the worst case first, then who can start it,
      // what stands between, and what runs where. Both versions read it.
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
      async watchKits(){
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
      },
      // The cards one at a time, over the pane, in the order the list shows.
      async openWatch(id, rows = this.watchGroups.flatMap(g => g.rows), onSlide){
        await this.watchKits();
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
      async watchMount(root, tab){
        const rows = this.watchByDecision.flatMap(d => d.rows);
        if (tab !== 'watch' || !rows.length) return;
        await this.watchKits();
        if (!root.isConnected || !root.getClientRects().length) return;
        if (!rows.some(r => r.id === this.watchSel)) this.watchSel = rows[0].id;
        // A phone's pane is too short for a list over a card, so the pair runs past it.
        this.paneFit(root, innerWidth < 1024 ? 640 : 360);
        if (this._watchRoot === root) return;
        this._watchRoot = root;
        const byId = id => rows.find(r => r.id === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-watch-list]'), detail: root.querySelector('[data-watch-detail]'),
          key: 'watchrow', noun: 'way in', dragSplitter: 'map-watch', listMax: 'max-h-[11rem]',
          ids: () => rows.map(r => r.id), sel: () => this.watchSel,
          name: id => ({ title: byId(id)?.path || '' }),
          body: id => this.watchCard(byId(id)),
          onPick: id => { this.watchSel = id; },
          deck: () => this.openWatch(this.watchSel, rows, i => sw.pick(rows[i].id, 'deck')),
        });
      },
      watchSources(r){ return String(r.sources || '').split(';').map(x => x.trim()).filter(Boolean); },
      watchLine(repo, ref, path, n){ return window.RepoAddress.github.blob(repo, ref, path, n); },
      get watchPublic(){ return this.watchScan?.public?.files || []; },
      get watchRef(){ return String(this.watchScan?.public?.ref || 'main').replace(/^origin\//, ''); },
      get watchModes(){
        const files = this.watchPublic, since = new Date(Date.now() - 30 * 864e5).toISOString();
        const marked = files.filter(f => f.marks);
        const modes = [{ key: 'marked', label: 'Marked', icon: 'ph-flag', n: marked.length }];
        for (const m of this.watchScan?.marks || [])
          modes.push({ key: m.key, label: m.label, icon: this.WATCH_MARK_ICON[m.key] || 'ph-dot',
            n: files.filter(f => f.marks?.[m.key]).length, mark: true });
        modes.push({ key: 'recent', label: 'Last 30 days', icon: 'ph-clock', n: files.filter(f => (f.date || '') >= since).length });
        modes.push({ key: 'images', label: 'Images', icon: 'ph-image', n: files.filter(f => f.kind === 'image').length });
        modes.push({ key: 'all', label: 'All', icon: 'ph-folders', n: files.length });
        return modes.filter(m => m.n || m.key === 'marked');
      },
      get watchFiles(){
        const q = this.watchQ.trim().toLowerCase(), mode = this.watchMode;
        const since = new Date(Date.now() - 30 * 864e5).toISOString();
        return this.watchPublic.filter(f =>
          (mode === 'all' ? true : mode === 'marked' ? !!f.marks : mode === 'recent' ? (f.date || '') >= since
            : mode === 'images' ? f.kind === 'image' : !!f.marks?.[mode]) &&
          (!q || f.path.toLowerCase().includes(q) ||
            Object.values(f.marks || {}).some(m => m.hits.some(h => String(h[1]).toLowerCase().includes(q)))))
          .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.path.localeCompare(b.path));
      },
      get watchFolders(){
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
      get namesRepos(){
        const names = this.watchScan?.names || {};
        return [{ key: '', label: 'All', n: Object.values(names).reduce((t, v) => t + v.length, 0) },
          ...Object.keys(names).sort().map(k => ({ key: k, label: k, n: names[k].length }))];
      },
      get namesDomains(){
        const names = this.watchScan?.names || {}, q = this.namesQ.trim().toLowerCase();
        const by = new Map();
        for (const [repo, rows] of Object.entries(names)) {
          if (this.namesRepo && repo !== this.namesRepo) continue;
          for (const r of rows) {
            if (q && !r.text.toLowerCase().includes(q) && !r.path.toLowerCase().includes(q)) continue;
            if (!by.has(r.domain)) by.set(r.domain, []);
            by.get(r.domain).push({ ...r, repo });
          }
        }
        return [...by].map(([domain, hits]) => ({ domain, hits, repos: [...new Set(hits.map(h => h.repo))] }))
          .sort((a, b) => b.hits.length - a.hits.length || a.domain.localeCompare(b.domain));
      },
      namesRef(repo){ return String(this.watchScan?.sources?.[repo] || 'main').slice(0, 12); },
    };
  });
}
if (window.Alpine?.data) registerMapWatch();
else document.addEventListener('alpine:init', registerMapWatch);
(window.__mapParts = window.__mapParts || {}).watch = true;
