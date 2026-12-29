// kits/fab-data.js: the sidebar's Data tab, the declared data model of the view or page on screen (window.FabData).
// What the view shows (a list, one record, a count, several sets or a tool),
// what that is built from, by name where the page has said or fetched it, and
// who wrote the description (inquiry view-data-model-7zlexc; kits/view-declarations.js holds the
// declarations and the reads).
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabData = {
  subjectChanged() { if (this.open && this.activeTab === 'data') this.loadFillings(); },
  seats: () => ({ data: `
              <!-- Built only while the sidebar is open on this tab (x-if), so a
                   closed sidebar holds none of it. It redraws when a view
                   declares something (the registry's event), when the pointer
                   enters, and on the shell's view and tab fields (seen, which
                   also reads the program's name, since the Program view with
                   none named lists every program and has a model of its own),
                   on the next tick, once the address is written (the shell is
                   Alpine's merged proxy, whose names Object.keys does not give).
                   There is no timer. A tab a view keeps to itself shows here once the
                   pointer is back over the tab. A page booted from a
                   bundle holds no app view's model: the first redraw asks the
                   registry to read dist/view-models.json, once, and the event
                   redraws. A read that fails is not made again by a redraw: the
                   tab says so and offers Try again, and a tab opened anew tries
                   once more. The page's fetch records are plain arrays read
                   once per redraw, never bound. A source with no matching fetch
                   reads "no fetch recorded": a cache may have served it. -->
              <div x-show="activeTab === 'data'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-fab-data-pane data-fab-pane="data"
                   x-data="{ tick: 0 }" x-init="document.addEventListener('web-tools:views-declared', () => { if (open && activeTab === 'data') tick++; })" @pointerenter="tick++">
                <!-- WHAT THE PAGE IS SHOWING, apart from what the page is, which is the
                     Render tab's (owner, 2026-12-28): on a form page, the saved file on
                     screen, then the others it opens, newest first (owner, 2026-12-27:
                     "make the fab facilitate seeing other examples for page forms like
                     this. From prior fillings"; inquiry form-fillings-rp3e48). -->
                <template x-if="fillingNow || fillings.length || fillingsNote">
                  <div class="flex flex-col gap-3 border-b border-base-300 p-3" data-fab-fillings>
                    <div x-show="fillingNow" data-fab-filling-now>
                      <h3 class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Showing</h3>
                      <p class="text-[14px] font-semibold leading-snug break-words" x-text="fillingNow?.title"></p>
                      <p class="flex min-w-0 gap-2 text-[12px] text-base-content/55">
                        <span class="min-w-0 truncate font-mono" x-text="fillingNow?.name" :data-title-tip="fillingNow?.id"></span>
                        <span class="ml-auto shrink-0" x-text="fillingNow?.added"></span>
                      </p>
                    </div>
                    <p x-show="fillingsNote" data-shown="failed" class="text-[12px] text-error/70" x-text="fillingsNote"></p>
                    <div x-show="fillings.length">
                      <h3 class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold mb-1">Other examples</h3>
                      <ul class="flex flex-col rounded border border-base-300/70 bg-base-200/40 divide-y divide-base-300/60 min-w-0">
                        <template x-for="f in fillingsShown" :key="f.id">
                          <li class="min-w-0">
                            <a :href="f.href" data-fab-filling class="flex min-w-0 flex-col gap-0.5 px-2 py-1.5 hover:bg-base-content/10">
                              <span class="text-[13px] leading-snug break-words" x-text="f.title"></span>
                              <span class="flex min-w-0 gap-2 text-[12px] text-base-content/55">
                                <span class="min-w-0 truncate font-mono" x-text="f.name" :data-title-tip="f.id"></span>
                                <span class="ml-auto shrink-0" x-text="f.added"></span>
                              </span>
                            </a>
                          </li>
                        </template>
                      </ul>
                      <button x-show="fillings.length > fillingsShown.length" type="button" @click="fillingsAll = true" data-fab-fillings-all
                              class="btn btn-ghost btn-xs max-sm:h-11 mt-1" x-text="'Show all ' + fillings.length"></button>
                    </div>
                  </div>
                </template>
                <template x-if="open && activeTab === 'data'">
                  <div data-fab-data data-at="fab-data" class="p-3" x-data="{ id: null, at: '', tabs: [], pick: null, m: null, f: null, wait: false, fresh: true, failed: false,
                      bare: false, load() { if (typeof location === 'undefined') return; const { D, id, own: mine, live } = this.dataSubject();
                        const q = new URLSearchParams(mine ? location.search : ''), at = q.get('tab') || (id === 'program' && !q.get('program') ? 'all' : mine && id === 'map' ? window.__app?.mapTab || '' : '');
                        if (id !== this.id || at !== this.at) { this.id = id; this.at = at; this.pick = null; }
                        this.page = String(id || '').startsWith('page/');
                        this.name = (this.page ? id.slice(5) + '.html' : q.get('view') || id || '') + (at ? ' / ' + at : '');
                        this.tabs = D ? D.model(id) : [];
                        const fresh = this.fresh; this.fresh = false;
                        if (D && !this.tabs.length && !D.modelsLoaded() && !this.wait && (fresh || !D.modelsFailed())) this.read(fresh);
                        this.failed = !!D && !this.tabs.length && D.modelsFailed(); this.bare = !D || !this.tabs.length && D.modelsLoaded();
                        const m = D ? D.modelFor(id, this.pick ?? at) : null;
                        this.m = m; this.f = !m ? null : live ? D.fetched(m, undefined, id) : { sources: m.sources };
                        this.file = D && m ? D.modelFile(id, m.tab) : ''; this.own = D?.record?.(id) || null; this.wired(D, id, mine); },
                      // The drawing of the item on screen, for a model with slots (kits/data-wireframe.js).
                      wire: null, drawn: '', lit: [], dead: false, wired(D, id, mine) {
                        const key = mine && this.m?.slots?.length && !this.pick ? id + ' ' + this.m.tab : '';
                        if (key === this.drawn) { this.wire?.draw(); return; }
                        this.wire?.destroy(); this.wire = null; this.drawn = key;
                        if (key) this.drawWire(this.$refs.wire, D, () => this.m, (at) => { this.lit = at; }).then(w => { if (this.dead || this.drawn !== key) w?.destroy(); else this.wire = w; }); },
                      destroy() { this.dead = true; this.wire?.destroy(); },
                      dot(s) { return this.wire && this.m ? window.DataWireframe.COLORS[this.m.sources.findIndex(x => x.source === s.source) % window.DataWireframe.COLORS.length] : ''; },
                      name: '', page: false, file: '', own: null, files: false,
                      read(retry) { const { D } = this.dataSubject(); this.wait = true; this.failed = false;
                        D.loadModels(null, { retry }).then(() => { this.wait = false; this.failed = D.modelsFailed(); }); },
                      seen(a) { return a && Reflect.ownKeys(a).filter(k => /^(view|programName)$|Tab$/.test(String(k))).map(k => a[k]); },
                      none() { return this.wait ? 'Reading the declared models.' : this.failed ? 'The declared models could not be read.' : !this.tabs.length ? 'No data model declared for this ' + (this.page ? 'page.' : 'view.') : (this.pick ?? this.at) ? 'No data model declared for this tab.' : 'This tab shows no rows.'; },
                      icon(s) { return s.kind === 'endpoint' ? 'ph-plugs-connected' : s.kind === 'browser' ? 'ph-browser' : /[/*]$/.test(s.source) ? 'ph-folder' : 'ph-file'; },
                      label(t) { return t.label || (this.id === 'map' && window.MapTabs?.find(t.tab)?.n) || t.tab || 'list'; },
                      shape() { return this.SHAPES[this.m?.shape] || this.SHAPES.collection; },
                      SHAPES: {
                        collection: { icon: 'ph-list-bullets', says: 'A list. Each row is', base: 'The rows come from', joined: 'Added to each row' },
                        record: { icon: 'ph-article', says: 'One record', base: 'Read from', joined: 'Its parts' },
                        summary: { icon: 'ph-chart-bar', says: 'A count. Each mark is', base: 'Counted from', joined: 'Added to each mark' },
                        mixed: { icon: 'ph-squares-four', says: 'Several sets', base: 'The sets come from', joined: 'Added to them' },
                        tool: { icon: 'ph-wrench', says: 'A tool', base: 'Works on', joined: 'Also reads' },
                      },
                      sets() { const s = (this.f?.sources || []).filter(x => x.state !== 'absent'), h = this.shape();
                        return [['base', h.base], ['joined', h.joined]].map(([k, label]) => ({ k, label, items: s.filter(x => x.role === k) })).filter(g => g.items.length); },
                      absent() { return (this.f?.sources || []).filter(s => s.state === 'absent' && s.role === 'joined').map(s => String(s.on).replace(/^(each file in )?(the |a )?([a-z]+'s )?/, '')); },
                      names(s) { return s.names?.length && (s.said || s.names.length === 1) ? s.names : [this.srcPath(s)]; },
                      of(s) { const r = s.repo || this.srcRepo(s); return /[{]/.test(r) ? '' : r; },
                      kind(s) { return s.kind === 'endpoint' ? 'An endpoint' : s.kind === 'browser' ? 'Held in the browser' : 'A repository file'; },
                      got() { return this.f ? this.f.sources.filter(s => s.state === 'fetched').length : 0; },
                      asked() { return this.f ? this.f.sources.filter(s => ['fetched', 'some', 'none'].includes(s.state)).length : 0; } }"
                      x-effect="(tick, pick, seen(window.__app), viaToss, $nextTick(() => load()))">
                    <div x-show="m || !fillingNow" class="flex items-baseline gap-2 mb-1">
                      <span class="font-mono text-[12px] text-base-content/70 break-all" data-fab-data-view x-text="name"></span>
                    </div>
                    <p x-show="!m && (failed || !fillingNow)" :data-shown="failed ? 'failed' : bare ? 'empty' : null" class="text-[12px] text-base-content/55 py-1 flex items-center gap-2" data-fab-data-none>
                      <span x-text="none()"></span>
                      <button x-show="failed && !wait" type="button" class="btn btn-xs max-sm:h-11 font-normal" data-fab-data-retry @click="read(true)">Try again</button>
                    </p>
                    <div x-show="tabs.length > 1" class="flex gap-1 overflow-x-auto pb-1" data-fab-data-tabs>
                      <template x-for="t in tabs" :key="t.tab">
                        <button type="button" class="btn btn-xs max-sm:h-11 shrink-0 font-normal" :class="m && t.tab === m.tab ? 'btn-neutral' : 'btn-ghost'"
                                @click="pick = t.tab" x-text="label(t)"></button>
                      </template>
                    </div>
                    <div x-ref="wire" x-show="drawn" class="space-y-3 pt-1 pb-3" data-fab-data-wire></div>
                    <template x-if="own">
                      <div class="space-y-2 pb-2" data-fab-data-record>
                        <div>
                          <div class="text-[13px] font-medium flex items-center gap-1.5"><i class="ph ph-article text-base text-base-content/60" aria-hidden="true"></i><span x-text="own.name"></span></div>
                          <div class="text-[12px] text-base-content/55 flex items-baseline gap-1"><i class="ph ph-key" data-title-tip="What identifies it" aria-label="What identifies it"></i><span class="font-mono break-all" x-text="own.id"></span></div>
                        </div>
                          <div x-show="own.parts.length" class="border-t border-base-200 pt-2" data-fab-data-holds>
                            <div class="text-[13px] font-medium">It holds</div>
                            <template x-for="p in own.parts" :key="p.name || p.to || p.of">
                              <div class="flex items-start gap-1.5 py-1 min-w-0">
                                <i class="ph ph-dot-outline text-base shrink-0 mt-0.5 text-base-content/50" aria-hidden="true"></i>
                                <div class="grow min-w-0"><div class="text-[13px]" x-text="p.name || p.to || p.of"></div><div class="text-[12px] text-base-content/55" x-text="p.has"></div></div>
                                <span x-show="p.n != null" class="shrink-0 text-[13px] tabular-nums" x-text="p.n"></span>
                              </div>
                            </template>
                          </div>
                          <div x-show="own.links.filter(l => l.n).length" class="border-t border-base-200 pt-2" data-fab-data-links>
                            <div class="text-[13px] font-medium">It points to</div>
                            <template x-for="p in own.links.filter(l => l.n)" :key="p.name || p.to || p.of">
                              <div class="flex items-start gap-1.5 py-1 min-w-0">
                                <i class="ph ph-arrow-up-right text-base shrink-0 mt-0.5 text-base-content/50" aria-hidden="true"></i>
                                <div class="grow min-w-0"><div class="text-[13px]" x-text="p.name || p.to || p.of"></div><div class="text-[12px] text-base-content/55" x-text="'by ' + p.by + (p.kept === 'text' ? ', found in its text' : '')"></div></div>
                                <span x-show="p.n != null" class="shrink-0 text-[13px] tabular-nums" x-text="p.n"></span>
                              </div>
                            </template>
                          </div>
                          <div x-show="(own.from || []).length" class="border-t border-base-200 pt-2" data-fab-data-from>
                            <div class="text-[13px] font-medium">Points to it</div>
                            <template x-for="p in (own.from || [])" :key="p.name || p.to || p.of">
                              <div class="flex items-start gap-1.5 py-1 min-w-0">
                                <i class="ph ph-arrow-down-left text-base shrink-0 mt-0.5 text-base-content/50" aria-hidden="true"></i>
                                <div class="grow min-w-0"><div class="text-[13px]" x-text="p.name || p.to || p.of"></div></div>
                                <span x-show="p.n != null" class="shrink-0 text-[13px] tabular-nums" x-text="p.n"></span>
                              </div>
                            </template>
                          </div>
                        <button type="button" class="flex w-full cursor-pointer items-center gap-1.5 border-t border-base-200 py-2 max-sm:h-11 text-[13px] font-medium hover:text-primary" :aria-expanded="files" @click="files = !files" data-fab-data-files>
                          <i class="ph text-base" :class="files ? 'ph-caret-down' : 'ph-caret-right'" aria-hidden="true"></i><span>Files this page reads</span>
                        </button>
                      </div>
                    </template>
                    <template x-if="m">
                      <div x-show="!own || files" class="space-y-2" data-shown="content">
                        <div data-fab-data-row :data-shape="m.shape">
                          <div class="text-[13px] font-medium flex items-center gap-1.5"><i class="ph text-base text-base-content/60" :class="shape().icon" aria-hidden="true"></i><span data-fab-data-shape x-text="shape().says"></span></div>
                          <div class="text-[13px] leading-5" x-text="m.row"></div>
                          <div x-show="m.key" class="text-[12px] text-base-content/55 flex items-baseline gap-1">
                            <i class="ph ph-key" data-title-tip="What identifies it" aria-label="What identifies it"></i><span x-text="m.key"></span>
                          </div>
                        </div>
                        <template x-for="g in sets()" :key="g.k">
                          <div data-fab-data-sources :data-group="g.k">
                            <div class="text-[13px] font-medium border-t border-base-200 pt-2" x-text="g.label"></div>
                            <template x-for="s in g.items" :key="s.source">
                              <div class="flex items-start gap-1.5 py-1 min-w-0" data-fab-data-source :data-role="s.role" :data-state="s.state"
                                   :class="lit.includes(s.source) && 'rounded bg-primary/10'" @pointerenter="wire?.mark('', s.source)" @pointerleave="wire?.mark(wire.open)">
                                <i class="ph shrink-0" :class="dot(s) ? 'ph-fill ph-circle mt-1.5 mx-0.5 text-[12px] ' + dot(s) : 'text-base mt-0.5 text-base-content/50 ' + icon(s)" :data-title-tip="kind(s)" :aria-label="kind(s)"></i>
                                <div class="grow min-w-0">
                                  <template x-for="n in names(s)" :key="n"><div class="font-mono text-[13px] break-all" x-text="n"></div></template>
                                  <div class="text-[12px] text-base-content/55 flex flex-wrap gap-x-2">
                                    <span x-show="of(s)" class="font-mono break-all" x-text="of(s)"></span>
                                    <span x-show="s.role === 'joined'" x-text="'matched by ' + (s.on || 'the row key')"></span>
                                    <span x-show="!s.said && (s.names || []).length > 1" class="tabular-nums" x-text="(s.names || []).length + ' files read'"></span>
                                  </div>
                                </div>
                                <div class="shrink-0 max-w-[45%] text-right text-[12px] tabular-nums">
                                  <span x-show="s.state === 'fetched'" class="text-success inline-flex items-center"><i class="ph ph-check-circle text-base" data-title-tip="Fetched by this page" aria-label="Fetched by this page"></i></span>
                                  <span x-show="s.state === 'some'" class="text-base-content/50">some fetched</span>
                                  <span x-show="s.state === 'none'" class="text-base-content/50">no fetch recorded</span>
                                  <span x-show="s.state === 'untold'" class="text-base-content/50"
                                        data-title-tip="The page picks this file as it runs, so the tab cannot tell its fetch from another">varies</span>
                                  <span x-show="s.state === 'browser'" class="text-base-content/50">in the browser</span>
                                  <div x-show="s.cache && s.state === 'none'" class="font-mono text-base-content/50 break-all" x-text="s.cache" data-title-tip="A browser store that can serve this source without a fetch"></div>
                                </div>
                              </div>
                            </template>
                          </div>
                        </template>
                        <div x-show="absent().length" class="text-[12px] text-base-content/55 border-t border-base-200 pt-2" data-fab-data-absent><span class="font-medium">Not in this one:</span> <span x-text="absent().join(', ')"></span></div>
                        <div class="text-[12px] text-base-content/55 border-t border-base-200 pt-2 flex items-baseline gap-1" data-fab-data-from>
                          <i class="ph ph-pen-nib" aria-hidden="true"></i><span>Description written by hand<span x-show="file"> in <a class="font-mono break-all hover:text-primary" target="_blank" rel="noopener" :href="file && window.RepoAddress?.github?.blob?.('mehrlander/web-tools', 'main', file)" x-text="file"></a></span>. <span x-show="asked()" data-fab-data-summary x-text="got() + ' of ' + asked() + ' sources fetched.'"></span></span>
                        </div>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
  ` }),
  members() {
    return {
      // The saved files of a form page: the one on screen, the others, whether all
      // are listed, why they could not be read, and the page and address read for.
      fillingNow: null, fillings: [], fillingsAll: false, fillingsNote: '', _fillingsFor: '',
      // The data model draws itself when the tab opens.
      openData() { return this.loadFillings(); },
      // From the registry's index (python/form-fillings.py). None on a page that opens
      // no registered format, and none without a token, since the index is private.
      async loadFillings() {
        const page = (this.repo || this.HUB) === this.HUB && !this.subjectLocal && /^pages\/.+\.html$/.test(this.path) ? this.path : '';
        let here = '';
        try { const { search, hash } = this._subjectWin().location; here = decodeURIComponent(search + '&' + hash); } catch (e) {}
        const key = page + ' ' + here;
        if (this._fillingsFor === key) return;
        this._fillingsFor = key; this.fillings = []; this.fillingNow = null; this.fillingsAll = false; this.fillingsNote = '';
        if (!page || !this.hasToken || !window.GH) return;
        try {
          const S = await this._need('kits/state-files.js', 'StateFiles');
          const { doc } = await S.read(new window.GH({ token: this._savedToken(), repo: this.noteRegistry(), ref: 'main' }), 'state/form-fillings.json');
          if (this._fillingsFor !== key) return;
          // The page's parameter and value, whole, so record 4 is not found in record 40.
          const shown = (f) => here.split(/[?#&]/).includes(decodeURIComponent(f.open.split(/[?#]/)[1]));
          const row = (f) => ({ id: f.repo + ':' + f.path, title: f.title, name: f.path.split('/').pop(), added: f.added, href: this.SITE + f.open });
          const all = doc?.pages?.[page] || [], now = all.find(shown);
          this.fillingNow = now ? row(now) : null;
          this.fillings = all.filter(f => !shown(f)).map(row);
        } catch (e) {
          if (this._fillingsFor !== key) return;
          this._fillingsFor = '';
          if (e?.status !== 404) this.fillingsNote = 'The other examples could not be read: ' + (e?.why || window.GH.why(e));
        }
      },
      get fillingsShown() { return this.fillingsAll ? this.fillings : this.fillings.slice(0, 5); },
      async drawWire(host, D, model, source) {
        try {
          const W = await this._need('kits/data-wireframe.js', 'DataWireframe');
          await this._need('kits/panel-tip.js', 'PanelTip');
          if (!host?.isConnected) return null;
          return W.mount(host, { model, source, item: () => D.itemOf(), filled: D.filled, aside: () => host.closest('[data-fab-data-pane]'),
            show: () => this.close(), back: () => { this.activeTab = 'data'; this.open = true; } });
        } catch (e) { window.__note?.(e, { where: 'kits/fab-data.js', why: 'The drawing of the page is left out of the Data tab' }); return null; }
      },
      // A file source's repository, and its path without it.
      srcRepo(s) { const i = s.source.indexOf(':'); return s.kind === 'file' && i > 0 ? s.source.slice(0, i) : ''; },
      srcPath(s) { const i = s.source.indexOf(':'); return s.kind === 'file' && i > 0 ? s.source.slice(i + 1) : s.source; },
      // Whose model the tab shows, and which window's fetch record answers for
      // it. In a toss the subject is the page inside the renderer: by its file,
      // or, for a readable frame running the app, its view. A frame this window
      // cannot read shows the model with no fetch state beside a source.
      dataSubject() {
        const here = window.ViewDeclarations;
        if (!this.viaToss) return { D: here, id: here ? here.modelId() : null, own: true, live: true };
        let sub = null;
        try { sub = window.__tossFrame?.contentWindow?.ViewDeclarations || null; } catch (e) {}
        const page = /(^|\/)web-tools$/.test(this.repo || '') && String(this.path || '').match(/^pages\/(?:.*\/)?([\w-]+)\.html$/);
        const D = sub || here;
        return { D, id: page ? 'page/' + page[1] : sub ? sub.modelId() : null, own: false, live: !!sub };
      },
    };
  },
};
