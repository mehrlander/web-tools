// kits/fab-data.js: the sidebar's Data tab, the declared data model of the view or page on screen (window.FabData).
// What one row is, what the rows are built from, and what the page fetched of
// it (inquiry view-data-model-7zlexc; kits/view-declarations.js holds the
// declarations and the reads).
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabData = {
  seats: () => ({ data: `
              <!-- Built only while the sidebar is open on this tab (x-if), so a
                   closed sidebar holds none of it. It redraws when a view
                   declares something (the registry's event), when the pointer
                   enters, and on the shell's view and tab fields (seen, which
                   also reads the program's name, since the Program view with
                   none named lists every program and has a model of its own),
                   on the next tick, once the address is written. There is no
                   timer. A tab a view keeps to itself (Sessions) shows here
                   once the pointer is back over the tab. A page booted from a
                   bundle holds no app view's model: the first redraw asks the
                   registry to read dist/view-models.json, once, and the event
                   redraws. A read that fails is not made again by a redraw: the
                   tab says so and offers Try again, and a tab opened anew tries
                   once more. The page's fetch records are plain arrays read
                   once per redraw, never bound. A source with no matching fetch
                   reads "no fetch recorded": a cache may have served it. -->
              <div x-show="activeTab === 'data'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-fab-data-pane
                   x-data="{ tick: 0 }" x-init="document.addEventListener('web-tools:views-declared', () => { if (open && activeTab === 'data') tick++; })" @pointerenter="tick++">
                <template x-if="open && activeTab === 'data'">
                  <div data-fab-data data-at="fab-data" class="p-3" x-data="{ id: null, at: '', tabs: [], pick: null, m: null, f: null, wait: false, fresh: true, failed: false,
                      load() { if (typeof location === 'undefined') return; const { D, id, own, live } = this.dataSubject();
                        const q = new URLSearchParams(own ? location.search : ''), at = q.get('tab') || (id === 'program' && !q.get('program') ? 'all' : '');
                        if (id !== this.id || at !== this.at) { this.id = id; this.at = at; this.pick = null; }
                        this.page = String(id || '').startsWith('page/');
                        this.name = (this.page ? id.slice(5) + '.html' : q.get('view') || id || '') + (at ? ' / ' + at : '');
                        this.tabs = D ? D.model(id) : [];
                        const fresh = this.fresh; this.fresh = false;
                        if (D && !this.tabs.length && !D.modelsLoaded() && !this.wait && (fresh || !D.modelsFailed())) this.read(fresh);
                        this.failed = !!D && !this.tabs.length && D.modelsFailed();
                        const m = D ? D.modelFor(id, this.pick ?? at) : null;
                        this.m = m; this.f = !m ? null : live ? D.fetched(m) : { sources: m.sources }; },
                      name: '', page: false,
                      read(retry) { const { D } = this.dataSubject(); this.wait = true; this.failed = false;
                        D.loadModels(null, { retry }).then(() => { this.wait = false; this.failed = D.modelsFailed(); }); },
                      seen(a) { return a && [a.view, a.landingTab, a.mapTab, a.projectTab, a.listsTab, a.programTab, a.programName, a.waitingTab, a.docsTab, a.hereTab, a.stageTab]; },
                      none() { return this.wait ? 'Reading the declared models.' : this.failed ? 'The declared models could not be read.' : !this.tabs.length ? 'No data model declared for this ' + (this.page ? 'page.' : 'view.') : (this.pick ?? this.at) ? 'No data model declared for this tab.' : 'This tab shows no rows.'; },
                      icon(s) { return s.kind === 'endpoint' ? 'ph-plugs-connected' : s.kind === 'browser' ? 'ph-browser' : /[/*]$/.test(s.source) ? 'ph-folder' : 'ph-file'; },
                      kind(s) { return s.kind === 'endpoint' ? 'An endpoint' : s.kind === 'browser' ? 'Held in the browser' : 'A repository file'; },
                      got() { return this.f ? this.f.sources.filter(s => s.state === 'fetched').length : 0; },
                      asked() { return this.f ? this.f.sources.filter(s => s.state === 'fetched' || s.state === 'none').length : 0; } }"
                      x-effect="(tick, pick, seen(window.__app), viaToss, $nextTick(() => load()))">
                    <div class="flex items-baseline gap-2 mb-1">
                      <span class="font-mono text-[12px] text-base-content/70 break-all" data-fab-data-view x-text="name"></span>
                    </div>
                    <p x-show="!m" class="text-[12px] text-base-content/55 py-1 flex items-center gap-2" data-fab-data-none>
                      <span x-text="none()"></span>
                      <button x-show="failed && !wait" type="button" class="btn btn-xs max-sm:h-11 font-normal" data-fab-data-retry @click="read(true)">Try again</button>
                    </p>
                    <div x-show="tabs.length > 1" class="flex gap-1 overflow-x-auto pb-1" data-fab-data-tabs>
                      <template x-for="t in tabs" :key="t.tab">
                        <button type="button" class="btn btn-xs max-sm:h-11 shrink-0 font-normal" :class="m && t.tab === m.tab ? 'btn-neutral' : 'btn-ghost'"
                                @click="pick = t.tab" x-text="t.label || t.tab || 'list'"></button>
                      </template>
                    </div>
                    <template x-if="m">
                      <div class="space-y-2">
                        <div data-fab-data-row>
                          <div class="text-[12px] text-base-content/55">One row is</div>
                          <div class="text-[13px] leading-5" x-text="m.row"></div>
                          <div x-show="m.key" class="text-[12px] text-base-content/55 flex items-baseline gap-1">
                            <i class="ph ph-key" data-title-tip="What identifies a row" aria-label="What identifies a row"></i><span x-text="m.key"></span>
                          </div>
                        </div>
                        <div data-fab-data-sources>
                          <div class="text-[12px] text-base-content/55 flex items-center gap-2">
                            <span>Built from</span>
                            <span x-show="asked()" class="tabular-nums" data-fab-data-summary x-text="got() + ' of ' + asked() + ' fetched'"></span>
                          </div>
                          <template x-for="s in f.sources" :key="s.source">
                            <div class="flex items-start gap-1.5 py-1 min-w-0" data-fab-data-source :data-role="s.role" :data-state="s.state">
                              <i class="ph text-base shrink-0 mt-0.5 text-base-content/50" :class="icon(s)" :data-title-tip="kind(s)" :aria-label="kind(s)"></i>
                              <div class="grow min-w-0">
                                <div class="font-mono text-[13px] break-all" :class="s.role === 'base' && 'font-semibold'" x-text="srcPath(s)"></div>
                                <div class="text-[12px] text-base-content/55 flex flex-wrap gap-x-2">
                                  <span x-show="srcRepo(s)" class="font-mono break-all" x-text="srcRepo(s)"></span>
                                  <span x-show="s.role === 'base'">supplies the rows</span>
                                  <span x-show="s.role === 'joined'" x-text="'joined on ' + (s.on || 'the row key')"></span>
                                </div>
                              </div>
                              <div class="shrink-0 max-w-[45%] text-right text-[12px] tabular-nums">
                                <span x-show="s.state === 'fetched'" class="text-success inline-flex items-center gap-1">
                                  <i class="ph ph-check-circle" aria-hidden="true"></i><span>fetched</span></span>
                                <span x-show="s.state === 'none'" class="text-base-content/50">no fetch recorded</span>
                                <span x-show="s.state === 'untold'" class="text-base-content/50"
                                      data-title-tip="Its path is set at run time, so the fetch record cannot tell it from another file">path set at run time</span>
                                <span x-show="s.state === 'browser'" class="text-base-content/50">in the browser</span>
                                <div x-show="s.cache && s.state === 'none'" class="font-mono text-base-content/50 break-all" x-text="s.cache" data-title-tip="A browser store that can serve this source without a fetch"></div>
                              </div>
                            </div>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
  ` }),
  members() {
    return {
      // The tab draws itself when it opens; the door is here so that opening
      // it loads this file.
      openData() {},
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
