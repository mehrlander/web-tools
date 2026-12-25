// map-watch.js: the Map's Triggers, Public and Names tabs (map.js, MAP_PARTS), in a file of their own.
// What a push to a public repository would show: the watch list's triggers and
// the last scan's findings.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapWatch() {
  Alpine.data('mapWatch', function () {
    const {
      useRef, tally, mapToolbar, repoStrip, ctxPrivRef, MACHINES_CSV,
    } = window.MapUi;

    // The Watch tab, read from the registry repo with a token: the trigger
    // paths are authored rows, and Public and Names read the scan that
    // sessions/tools/watch_scan.py writes there. A trigger's machine is a
    // docs/machines.csv key, blank for a path that reaches no one machine.
    const WATCH_TRIGGERS = 'data/design/triggers.csv';
    const WATCH_SCAN = 'state/watch.json';
    const WATCH_BUILDER = 'sessions/tools/watch_scan.py';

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
          <!-- ── Watch: Triggers, one row per path that starts code on a machine ── -->
          <section x-show="mapTab==='watch'">
            ${mapToolbar(`<span x-show="watchTriggers">${tally('path', '(watchTriggers || []).length')}</span>`)}
            <div x-show="watchLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="watchErr" class="text-base text-error font-mono" x-text="watchErr"></p>
            <div x-show="watchTriggers" class="columns-1 xl:columns-2 gap-10" data-part="list">
              <template x-for="g in watchGroups" :key="g.machine || 'any'">
                <div class="break-inside-avoid mb-6">
                  <div class="flex items-baseline gap-2 px-2 pb-1 mb-1.5 border-b border-base-300/70">
                    <h3 class="text-base font-semibold flex items-center gap-1.5" :data-title-tip="g.gloss"><i class="ph" :class="g.icon"></i><span x-text="g.label"></span></h3>
                    <span class="font-mono text-xs text-base-content/40" x-text="g.rows.length"></span>
                  </div>
                  <template x-for="r in g.rows" :key="r.id">
                    <div data-part="item">
                      <button type="button" @click="watchOpen = watchOpen === r.id ? '' : r.id" :aria-expanded="watchOpen === r.id"
                              class="w-full flex items-center gap-2 px-2 py-1 rounded text-left hover:bg-base-200/60"
                              :class="watchOpen === r.id ? 'bg-base-200/60' : ''">
                        <i class="ph ph-caret-right text-base-content/40 transition-transform" :class="watchOpen === r.id && 'rotate-90'"></i>
                        <span class="text-base" data-part="title" x-text="r.path"></span>
                        <span x-show="r.response" class="badge badge-sm badge-soft shrink-0 ml-auto" :class="WATCH_RESPONSE_TONE[r.response] || ''" x-text="r.response" data-part="meta"></span>
                      </button>
                      <div x-show="watchOpen === r.id" class="pl-8 pr-2 pt-1 pb-3">
                        <div class="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                          <template x-for="fl in WATCH_FIELDS" :key="fl[0]">
                            <div class="contents" x-show="r[fl[0]]">
                              <span class="text-base-content/50" x-text="fl[1]"></span>
                              <span class="max-sm:mb-1" x-text="r[fl[0]]"></span>
                            </div>
                          </template>
                          <span x-show="watchSources(r).length" class="text-base-content/50">Sources</span>
                          <span x-show="watchSources(r).length" class="flex flex-col gap-0.5">
                            <template x-for="a in watchSources(r)" :key="a">
                              <a x-blob="a" class="font-mono text-xs hover:text-primary wrap-anywhere" x-text="a.replace('mehrlander/', '')"></a>
                            </template>
                          </span>
                        </div>
                      </div>
                    </div>
                  </template>
                </div>
              </template>
            </div>
          </section>
          <!-- ── Watch: Public, every file of the public repo and its marks ── -->
          <section x-show="mapTab==='public'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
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
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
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
      // Triggers is one row per path by which something other than the owner
      // can make a machine run code, grouped by the machine it reaches. Public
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
      WATCH_FIELDS: [
        ['starts', 'Starts it'], ['direct', 'Who can start it'], ['indirect', 'What else reaches it'],
        ['runs', 'What runs'], ['as', 'Runs as'], ['limits', 'What limits it'], ['worst', 'Worst case'],
        ['response_note', 'Response'], ['checked', 'Checked'],
      ],
      // What was decided about a path's worst case: kept on purpose, to narrow
      // to what the job needs, or narrowed. A row with none has no decision.
      WATCH_RESPONSE_TONE: { accepted: '', 'to narrow': 'badge-warning', narrowed: 'badge-success' },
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
          .map(g => ({ ...g, rows: rows.filter(r => (r.machine || '') === g.machine) }))
          .filter(g => g.rows.length);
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
