// map-watch.js: the Map's Triggers, Public and Emails tabs (map.js, MAP_PARTS), in a file of their own.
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
      useRef, esc, tally, mapToolbar, repoStrip, ctxPrivRef, MACHINES_CSV,
    } = window.MapUi;

    // The Watch tab, read from the registry repo with a token: the trigger
    // paths are authored rows, and Public and Names read the scan that
    // sessions/tools/watch_scan.py writes there. A trigger's machine is a
    // docs/machines.csv key, blank for a path that reaches no one machine.
    const WATCH_TRIGGERS = 'data/design/triggers.csv';
    const WATCH_SCAN = 'state/watch.json';
    const WATCH_BUILDER = 'sessions/tools/watch_scan.py';

    const NAMES_SWIPER = new WeakMap();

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
          <section x-show="mapTab==='public'" data-at="public-files">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Files by path or marked text" data-find-input x-model="watchQ" data-find-noun="file" :data-find-count="watchFiles.length">
                  </label>
                  <span x-show="watchScan">${tally('file', 'watchFiles.length')}</span>
                  <a x-show="watchScan" :href="watchCommit" target="_blank" rel="noopener" class="text-sm rounded-full px-2 whitespace-nowrap hover:underline" :class="watchAge > 7 ? 'bg-warning/20' : 'text-base-content/60'" x-text="(watchScan?.public?.repo || '').split('/').pop() + ', ' + watchScanned.toLowerCase() + ' at ' + watchRef.slice(0, 7)"></a>`,
              `<template x-for="m in watchModes" :key="m.key">
                <button :data-watch-mode="m.key" type="button" @click="watchMode = m.key; watchOpen = ''; watchDir = ''" :aria-pressed="watchMode === m.key"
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
                  <div class="flex items-baseline gap-2 px-2 pb-1 mb-1.5 border-b border-base-300/70" data-part="group">
                    <h3 class="text-base font-semibold font-mono min-w-0">
                      <span x-show="watchMode !== 'all'" x-text="g.folder"></span>
                      <button type="button" x-show="watchMode === 'all'" @click="watchDir = watchDir === g.folder ? '' : g.folder" :aria-expanded="String(watchDir === g.folder)"
                              class="cursor-pointer hover:text-primary inline-flex items-center gap-1.5"><i class="ph ph-caret-right transition-transform" :class="watchDir === g.folder && 'rotate-90'" aria-hidden="true"></i><span x-text="g.folder"></span></button>
                    </h3>
                    <span class="font-mono text-xs text-base-content/60" data-part="meta" x-text="g.files.length"></span>
                    <span class="ml-auto font-mono text-xs text-base-content/60" data-part="meta" x-text="g.newest.slice(0, 10)"></span>
                  </div>
                  <template x-for="f in (watchMode !== 'all' || watchDir === g.folder) ? g.files : []" :key="f.path">
                    <div data-part="item">
                      <button type="button" @click="f.marks && (watchOpen = watchOpen === f.path ? '' : f.path)" :aria-expanded="watchOpen === f.path"
                              class="w-full grid grid-cols-[1rem_minmax(0,1fr)_5.5rem] sm:grid-cols-[1rem_minmax(0,2fr)_minmax(0,3fr)_5.5rem] items-baseline gap-x-2 px-2 py-1 rounded text-left"
                              :class="[f.marks ? 'cursor-pointer hover:bg-base-200/60' : 'cursor-default', watchOpen === f.path ? 'bg-base-200/60' : '']">
                        <i class="ph ph-caret-right self-center text-base-content/40 transition-transform" :class="[watchOpen === f.path && 'rotate-90', !f.marks && 'invisible']" aria-hidden="true"></i>
                        <span class="text-base truncate" data-part="title" x-text="watchTail(f)"></span>
                        <span class="flex flex-wrap items-baseline gap-x-3 min-w-0 text-sm text-base-content/70 max-sm:row-start-2 max-sm:col-start-2 max-sm:col-span-2" data-part="summary">
                          <template x-for="(m, k) in (f.marks || {})" :key="k">
                            <span class="inline-flex items-baseline gap-1 min-w-0"><i class="ph self-center shrink-0 text-base-content/50" :class="WATCH_MARK_ICON[k]" role="img" :aria-label="watchMarkLabel(k)"></i><span class="wrap-anywhere" x-text="watchNamed(m, k)"></span></span>
                          </template>
                        </span>
                        <span class="font-mono text-xs text-base-content/60 text-right" data-part="meta" x-text="String(f.date || '').slice(0, 10)"></span>
                      </button>
                      <div x-show="watchOpen === f.path" data-part="body" class="pl-2 sm:pl-8 pr-2 pt-1 pb-3 flex flex-col gap-2">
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
                 x-effect="mapTab === 'names' && namesIds && $nextTick(() => namesMount($el))">
              <div data-names-list role="listbox" aria-label="Domains" data-slot="list" data-part="list">
                <template x-for="d in namesDomains" :key="d.domain">
                  <div :data-row="d.domain" data-part="item" role="option" :tabindex="d.domain === namesSel ? 0 : -1" :aria-selected="String(d.domain === namesSel)"
                       class="cursor-pointer border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                    <div class="flex items-baseline gap-2"><span class="text-base min-w-0 grow wrap-anywhere" data-part="title" x-text="d.domain"></span>
                      <span class="shrink-0 text-sm tabular-nums text-base-content/70" data-part="meta" x-text="plural(d.addrs.length, 'address', 'addresses')"></span></div>
                    <div class="flex flex-wrap gap-x-3 text-sm text-base-content/60" data-part="meta">
                      <template x-for="r in d.repos" :key="r"><span class="inline-flex items-center gap-1" :class="namesPublic(r) && 'font-medium text-warning-content bg-warning/30 rounded px-1'"><i x-show="namesPublic(r)" class="ph ph-globe" aria-hidden="true"></i><span x-text="namesPublic(r) ? r + ', public' : r"></span></span></template></div>
                  </div>
                </template>
              </div>
              <div data-names-card data-part="detail"></div>
            </div>
            <p x-show="watchScan && !namesDomains.length" class="text-base text-base-content/50 py-4">No address matches.</p>
          </section>
      `,

      // ── Watch: what to keep an eye on ───────────────────────────────────────
      // Triggers is one row per path by which something other than the owner
      // can make a machine run code, grouped by the machine it reaches. Public
      // is every file of the public repo with the marks the scan found in it;
      // Emails (keyed `names`) is the addresses in every checkout, grouped by domain. All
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
      namesSel: '',
      WATCH_FIELDS: [
        ['starts', 'Starts it'], ['direct', 'Who can start it'], ['indirect', 'What else reaches it'],
        ['runs', 'What runs'], ['as', 'Runs as'], ['limits', 'What limits it'], ['worst', 'Worst case'],
        ['response_note', 'Response'], ['checked', 'Checked'],
      ],
      // What was decided about a path's worst case: kept on purpose, to narrow
      // to what the job needs, or narrowed. A row with none has no decision.
      WATCH_RESPONSE_TONE: { accepted: '', 'to narrow': 'badge-warning', narrowed: 'badge-success' },
      WATCH_MARK_ICON: { repo: 'ph-git-fork', 'session-link': 'ph-terminal-window', 'session-record': 'ph-file-text',
        'chat-link': 'ph-chat-circle', email: 'ph-at', 'machine-path': 'ph-desktop' },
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
        // A mark at 0 stays: it says the check ran and found nothing.
        // The first set that is not a mark starts a new stretch of the strip.
        const shown = modes.filter(m => m.n || m.mark || m.key === 'marked');
        return shown.map((m, i) => ({ ...m, apart: !m.mark && !!shown[i - 1]?.mark }));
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
      // Emails counts addresses, each once whatever its case and however many
      // places hold it. The scan reads its own output, so that file is left out.
      namesRows(repo){ return (this.watchScan?.names?.[repo] || []).filter(r => r.path !== WATCH_SCAN); },
      get namesRepos(){
        const repos = Object.keys(this.watchScan?.names || {}).sort(), size = list => new Set(list.map(r => r.text.toLowerCase())).size;
        return [{ key: '', label: 'All', n: size(repos.flatMap(r => this.namesRows(r))) },
          ...repos.map(k => ({ key: k, label: k, n: size(this.namesRows(k)) }))];
      },
      get namesDomains(){
        const q = this.namesQ.trim().toLowerCase(), by = new Map();
        for (const repo of Object.keys(this.watchScan?.names || {})) {
          if (this.namesRepo && repo !== this.namesRepo) continue;
          for (const r of this.namesRows(repo)) {
            if (q && !r.text.toLowerCase().includes(q) && !r.path.toLowerCase().includes(q)) continue;
            const addrs = by.get(r.domain) || by.set(r.domain, new Map()).get(r.domain), text = r.text.toLowerCase();
            (addrs.get(text) || addrs.set(text, []).get(text)).push({ ...r, repo });
          }
        }
        return [...by].map(([domain, addrs]) => ({ domain, repos: [...new Set([...addrs.values()].flat().map(h => h.repo))].sort((a, b) => this.namesPublic(b) - this.namesPublic(a) || a.localeCompare(b)),
          addrs: [...addrs].map(([text, hits]) => ({ text, hits })).sort((a, b) => b.hits.length - a.hits.length || a.text.localeCompare(b.text)) }))
          .sort((a, b) => b.addrs.length - a.addrs.length || a.domain.localeCompare(b.domain));
      },
      get namesCount(){ return this.namesDomains.reduce((n, d) => n + d.addrs.length, 0); },
      namesPublic(repo){ return 'mehrlander/' + repo === this.watchScan?.public?.repo; },
      // The files holding one address, a public repository's first, each with its lines.
      namesFiles(a){
        const by = new Map();
        for (const h of a.hits) { const k = h.repo + ':' + h.path; (by.get(k) || by.set(k, { repo: h.repo, path: h.path, lines: [] }).get(k)).lines.push(h.line); }
        return [...by.values()].sort((x, y) => this.namesPublic(y.repo) - this.namesPublic(x.repo) || y.lines.length - x.lines.length || x.path.localeCompare(y.path));
      },
      // A domain's files the scan stopped partway through (watch_scan.py, CAP),
      // with the total where the scan kept one: more addresses may be there.
      namesCut(d){
        const files = new Map(d.addrs.flatMap(a => a.hits).map(h => [h.repo + ':' + h.path, h]));
        return [...files.values()].map(({ repo, path }) => ({ repo, path, kept: this.namesRows(repo).filter(r => r.path === path).length, total: this.watchScan?.names_total?.[repo]?.[path] || 0 }))
          .filter(f => f.total ? f.total > f.kept : f.kept >= 25);
      },
      get namesIds(){ return this.namesDomains.map(d => d.domain + ':' + d.addrs.length).join(' '); },
      // One domain: the files the scan left unfinished, then each address with
      // the files and lines that hold it.
      namesCard(d){
        const place = p => '<div class="flex flex-wrap items-baseline gap-x-2 text-sm text-base-content/70">'
          + (this.namesPublic(p.repo) ? '<i class="ph ph-globe self-center text-warning" role="img" aria-label="Public"></i>' : '') + '<span class="wrap-anywhere">' + esc(p.repo + ':' + p.path) + '</span>'
          + p.lines.map(n => '<a href="' + esc(this.watchLine('mehrlander/' + p.repo, this.namesRef(p.repo), p.path, n)) + '" data-peek="' + esc('mehrlander/' + p.repo + '@' + this.namesRef(p.repo) + ':' + p.path)
            + '" target="_blank" rel="noopener" class="font-mono text-xs text-primary hover:underline">L' + n + '</a>').join('') + '</div>';
        return '<article class="flex flex-col gap-4 text-base" data-names-domain="' + esc(d.domain) + '">'
          + this.namesCut(d).map(c => '<p class="flex flex-wrap items-baseline gap-x-2 text-sm"><span class="bg-warning/20 rounded px-1">Only the first ' + c.kept + (c.total ? ' of ' + c.total : '') + ' matches scanned</span><span class="wrap-anywhere text-base-content/70">' + esc(c.repo + ':' + c.path) + '</span></p>').join('')
          + d.addrs.map(a => '<div class="min-w-0"><div class="flex flex-wrap items-baseline gap-x-2"><span class="wrap-anywhere font-medium">' + esc(a.text) + '</span><span class="text-sm tabular-nums text-base-content/60">' + this.plural(a.hits.length, 'place') + '</span></div>' + this.namesFiles(a).map(place).join('') + '</div>').join('') + '</article>';
      },
      async namesMount(root){
        const list = () => this.namesDomains, byId = id => list().find(d => d.domain === id);
        if (!root || !list().length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        if (!byId(this.namesSel)) this.namesSel = list()[0].domain;
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await window.gh.load(k);
        const had = NAMES_SWIPER.get(root);
        if (had) return void had.mount();
        NAMES_SWIPER.set(root, window.linkedSwiper.attach({
          root, list: root.querySelector('[data-names-list]'), detail: root.querySelector('[data-names-card]'),
          key: 'row', noun: 'domain', dragSplitter: 'map-names', listMax: 'max-h-[min(38dvh,18rem)]',
          ids: () => list().map(d => d.domain), sel: () => this.namesSel, name: id => ({ title: id }),
          body: id => byId(id) ? this.namesCard(byId(id)) : '', onPick: id => { this.namesSel = id; },
        }));
        window.addEventListener('resize', () => { if (this.mapTab === 'names') this.paneFit(root, 320); });
      },
      namesRef(repo){ return String(this.watchScan?.sources?.[repo] || 'main').slice(0, 12); },
    };
  });
}
if (window.Alpine?.data) registerMapWatch();
else document.addEventListener('alpine:init', registerMapWatch);
(window.__mapParts = window.__mapParts || {}).watch = true;
