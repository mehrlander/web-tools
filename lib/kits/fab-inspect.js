// kits/fab-inspect.js: the sidebar's Inspect tab, the components and scripts a page loaded (window.FabInspect).
// detect() reads the page's components, here and in a readable frame, with what
// each contributes: its actions, its toggles and its account of itself
// (pageAbout), which the Render tab and the notes read.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// The component the page's account was last read from, kept until the next task.
const ABOUT_SRC_CACHE = new WeakMap();

window.FabInspect = {
  joined() {
    this._elById = new Map();
    this._instanceCounter = 0;
    this._ensureHighlightStyle();
    const scripts = () => window.__loadedScripts ? window.__loadedScripts.map(s => ({ ...s })) : [];
    this.loadedScripts = scripts();
    this._scriptsListener = () => { this.loadedScripts = scripts(); };
    window.addEventListener('loadedscripts', this._scriptsListener);
    // Per-file bytes for those same rows (gh-boot wraps get() to fill
    // window.__ghFiles). A separate event because a cached load fires this
    // and not 'loadedscripts', and vice versa for a deduped one.
    this.ghFiles = window.__ghFiles ? { ...window.__ghFiles } : {};
    this._filesListener = () => { this.ghFiles = window.__ghFiles ? { ...window.__ghFiles } : {}; };
    window.addEventListener('ghfiles', this._filesListener);
  },
  left() {
    window.removeEventListener('loadedscripts', this._scriptsListener);
    window.removeEventListener('ghfiles', this._filesListener);
  },
  seats: () => ({ inspect: `
              <!-- Inspect: the page's loaded scripts (top) and Alpine components
                   (below), merged into one scroll. Skips the repo/version/links
                   context block the Render tab carries. In a #gh= toss the
                   subject's same-origin frame is scanned too (subjectInspect),
                   with the subject listed first and this shell's rows badged
                   "shell"; when the frame isn't readable (a #gz= payload toss),
                   the caveat line says the lists cover only the shell. -->
              <div x-init="_crumbD('d:inspect')" x-show="activeTab === 'inspect'" class="min-h-0 flex-1 flex flex-col">
                <div x-show="viaToss && !subjectInspect" class="px-2.5 pt-2 flex items-center gap-1 text-[12px] text-base-content/50 shrink-0">
                  <i class="ph ph-disc shrink-0"></i>
                  <span>These describe the toss-render shell, not the tossed page.</span>
                </div>

                <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold shrink-0">Scripts</div>
                <div x-show="inspectScripts.length === 0" class="text-sm text-base-content/50 italic px-3 py-3 text-center shrink-0">
                  No scripts tracked. gh-boot.js installs the registry; older cached gh-api.js won't populate it.
                </div>
                <div x-show="inspectScripts.length > 0" class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pt-1 space-y-1">
                  <template x-for="(s, idx) in inspectScripts" :key="idx">
                    <div class="rounded bg-base-200/40 border border-base-300/60 overflow-hidden">
                      <div class="flex items-center gap-2 px-2 py-1.5">
                        <i class="ph shrink-0 text-base"
                           :class="s.status === 'ok' ? 'ph-check-circle text-success' :
                                   s.status === 'error' ? 'ph-x-circle text-error' :
                                   'ph-circle-notch animate-spin text-warning'"></i>
                        <a :href="scriptUrl(s)" target="_blank" :data-title-tip="s.path"
                           class="flex-1 min-w-[7rem] font-mono text-[13px] truncate link link-hover" x-text="s.path"></a>
                        <span x-show="s.side === 'shell'" class="text-[11px] font-sans font-semibold uppercase tracking-wide text-base-content/40 shrink-0">shell</span>
                        <!-- "auto" means the requester was gh-boot.js, which is
                             exactly what the by: line then says again. Showing
                             both cost the row the width its PATH needed, and the
                             path is the one column nobody can read the row
                             without: it was truncating to "alpin…". -->
                        <span x-show="s.auto && !(s.by && s.by.size > 0)" class="text-[12px] text-base-content/50 shrink-0">auto</span>
                        <span x-show="s.by && s.by.size > 0" class="text-[12px] text-base-content/60 shrink truncate max-w-[6.5rem]"
                              :data-title-tip="Array.from(s.by || []).join(', ')">
                          <span class="opacity-50">by:</span> <span x-text="Array.from(s.by || []).join(', ')"></span>
                        </span>
                        <!-- What the row cost, and the word this list could not
                             say before: under the pre-build almost every module
                             is served from an inlined cache and spends no
                             network at all. Reporting those identically to a
                             real fetch is what made a size column on this list
                             wrong; borrowing the byte only where a byte was
                             spent is what makes it right. -->
                        <span x-show="scriptSizeText(s)" class="font-mono text-[12px] shrink-0"
                              :class="scriptInlined(s) ? 'text-base-content/30 italic' : 'text-base-content/60'"
                              :data-title-tip="scriptSizeTitle(s)" x-text="scriptSizeText(s)"></span>
                        <span class="font-mono text-[12px] text-base-content/40 shrink-0" x-text="fmtElapsed(s)"></span>
                      </div>
                      <div x-show="s.error" class="px-2 pb-1.5 font-mono text-[12px] text-error break-all" x-text="s.error"></div>
                    </div>
                  </template>
                </div>

                <div class="flex items-center justify-between px-2.5 pt-2 pb-0.5 border-t border-base-300/60 shrink-0">
                  <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Components</div>
                  <button @click="clearHighlight()" x-show="highlighted" class="text-[12px] font-normal link link-hover">clear</button>
                </div>
                <div x-show="groups.length > 0" class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pt-1 space-y-2">
                  <template x-for="g in groups" :key="g.key">
                    <div class="bg-base-200/40 rounded-lg overflow-hidden border border-base-300/60" data-fab-comp-card>
                      <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-base-200/80">
                        <div class="flex items-center gap-1.5 min-w-0">
                          <i class="ph text-sm shrink-0" :class="compKind(g).icon" :data-title-tip="compKind(g).tip" aria-hidden="true"></i>
                          <span class="font-mono text-base font-semibold truncate" x-text="g.name"></span>
                          <span class="text-[12px] font-mono text-base-content/50 shrink-0">&times;<span x-text="g.instances.length"></span></span>
                          <span x-show="subjectInspect && g.shell" class="text-[11px] font-sans font-semibold uppercase tracking-wide text-base-content/40 shrink-0">shell</span>
                        </div>
                        <div class="flex gap-0.5 shrink-0">
                          <a x-show="compMapHref(g)" :href="compMapHref(g)" target="_blank" rel="noopener"
                             @click="openCompInMap(g, $event)"
                             data-fab-comp-map data-title-tip="Open in Map > Components" aria-label="Open in Map > Components"
                             class="size-6 flex items-center justify-center bg-base-100 hover:bg-base-300 rounded">
                            <i class="ph ph-map-trifold text-sm" aria-hidden="true"></i>
                          </a>
                          <template x-for="link in componentLinks(g)" :key="link.l">
                            <a :href="link.u" target="_blank" :data-title-tip="link.l"
                               class="size-6 flex items-center justify-center bg-base-100 hover:bg-base-300 rounded">
                              <i class="ph text-sm" :class="link.i"></i>
                            </a>
                          </template>
                        </div>
                      </div>
                      <div x-show="compMeta(g)" class="px-2.5 py-1 border-t border-base-300/40 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-base-content/60">
                        <span x-show="compPagesInfo(g)" class="inline-flex items-center gap-1 font-mono"
                              :data-title-tip="compPagesInfo(g)?.tip || ''">
                          <i class="ph ph-browsers text-xs" aria-hidden="true"></i>
                          <span x-text="compPagesInfo(g)?.total"></span>
                        </span>
                        <span x-show="compMeta(g)?.lines" class="font-mono"
                              :data-title-tip="(compMeta(g)?.lines || '') + ' lines of source'"
                              x-text="(compMeta(g)?.lines || '') + 'L'"></span>
                        <span x-show="compMeta(g) && compMeta(g).source === 'library' && !compMeta(g).tested"
                              class="badge badge-sm badge-warning"
                              data-title-tip="No matching unit test file detected">untested</span>
                        <button x-show="compDetails(g)" type="button" @click="toggleCompOpen(g.key)"
                                :aria-expanded="!!compOpen[g.key]"
                                data-title-tip="Show component metadata"
                                class="ml-auto inline-flex items-center gap-1 hover:text-base-content">
                          <i class="ph text-xs" :class="compOpen[g.key] ? 'ph-caret-down' : 'ph-caret-right'" aria-hidden="true"></i>
                          <span x-text="compOpen[g.key] ? 'Less' : 'Details'"></span>
                        </button>
                      </div>
                      <div x-show="compOpen[g.key] && compDetails(g)" class="px-2.5 py-1.5 border-t border-base-300/40 bg-base-100/50 text-[12px] space-y-1">
                        <template x-for="row in (compDetails(g) || [])" :key="row.label">
                          <div class="flex gap-1.5">
                            <span class="text-base-content/50 shrink-0 w-14" x-text="row.label"></span>
                            <span class="font-mono text-base-content/80 break-all" x-text="row.value"></span>
                          </div>
                        </template>
                      </div>
                      <div x-show="g.description" class="text-[13px] text-base-content/70 px-2.5 py-1 border-t border-base-300/40" x-text="g.description"></div>
                      <div class="flex flex-col">
                        <!-- A row is two acts on one instance: point at it on
                             the page (the crosshair, drawn by the look kit where
                             its window has one), and copy a link that points at
                             it for someone else (kits/look.js, component:). -->
                        <template x-for="(inst, idx) in g.instances" :key="inst.id">
                          <div class="flex items-stretch border-t border-base-300/40 transition-colors"
                               :class="highlighted === inst.id ? 'bg-primary/10 text-primary' : 'hover:bg-base-300/40'">
                            <button @click="highlight(inst.id)" class="min-w-0 flex-1 text-left px-2.5 py-1.5 text-sm flex items-center gap-2">
                              <i class="ph shrink-0" :class="highlighted === inst.id ? 'ph-crosshair-simple text-sm' : 'ph-crosshair text-sm opacity-50'"></i>
                              <span class="font-mono opacity-60 shrink-0" x-text="'#' + (idx + 1)"></span>
                              <span class="truncate" x-text="inst.label"></span>
                            </button>
                            <button @click="copyComponentLink(inst.id)" class="shrink-0 px-2.5 flex items-center text-base-content/40 hover:text-primary"
                                    aria-label="Copy a link that points at this component" data-title-tip="Copy a link that points at this component">
                              <i class="ph text-sm" :class="linkCopied === inst.id ? 'ph-check text-success' : 'ph-link-simple'"></i>
                            </button>
                          </div>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-show="groups.length === 0" class="text-sm text-base-content/50 italic px-3 py-3 text-center shrink-0">
                  No Alpine components detected on this page.
                </div>
              </div>` }),
  members() {
    return {
      groups: [],
      compIndex: null,
      compIndexLoading: false,
      compOpen: {},
      _modeTick: 0,   // forces pageToggles to repaint after a set (see pageToggles)
      loadedScripts: [],
      highlighted: null,
      linkCopied: null,       // the Inspect row whose link was just copied
      // path -> { bytes, inlined } from gh-boot's get() wrapper, for the size
      // chip on the Scripts rows. Kept per side, like the registries.
      ghFiles: {}, subjectFiles: {},
      // Subject-scoped Inspect: true when the toss subject's frame was
      // readable (same-origin #gh= renders), so Inspect lists the tossed
      // page's components/scripts, not only this shell's. _subjectGh carries
      // the subject window's lib coordinates for its script/component links.
      subjectInspect: false, subjectScripts: [], _subjectGh: null,

      detect() {
        if (this.$root) ABOUT_SRC_CACHE.delete(this.$root);
        this.clearHighlight();
        this._elById = new Map();
        this._instanceCounter = 0;

        // One scan per document. `shell` marks this hosting page's own
        // components (vs the toss subject's). Actions are collected from BOTH
        // sides: a subject's closures do belong to its window, but that governs
        // how they are INVOKED (see runAction), not whether they can be reached.
        // Collecting shell-side only meant the drawer named the subject in its
        // header and then offered the renderer's buttons underneath it, unmarked.
        // `shell` rides out on each group so pageActions can attribute them.
        const surface = this._subjectSurface();
        const scan = (doc, A, shell) => {
          const groups = {};
          const nodes = [...(doc.matches?.('[x-data]') ? [doc] : []), ...doc.querySelectorAll('[x-data]')];
          nodes.forEach(el => {
            if (shell && this.$root.contains(el)) return;
            if (shell && surface?.inline && surface.root.contains(el)) return;

            const attr = el.getAttribute('x-data') || '';
            const m = attr.trim().match(/^([a-zA-Z_$][\w$]*)/);
            if (!m) return;
            const name = m[1];
            const key = (shell ? 'shell:' : 'page:') + name;

            if (!groups[key]) groups[key] = { key, name, shell, description: '', actions: [], modeSrc: null, aboutSrcs: [], instances: [] };

            const id = '__fab_' + (this._instanceCounter++);
            const label = this._labelFor(el);
            groups[key].instances.push({ id, name, label });
            this._elById.set(id, el);

            // Read the page's opt-in contract off the live component data: a
            // one-line `description` (shown under the name), an `actions`
            // array ({ label, icon, run }) the FAB surfaces as page buttons,
            // and a `toggles` array of on/off controls for the Render tab.
            //
            // `actions` is copied out, `toggles` is not: an action is a verb, so
            // a snapshot of closures is the whole of it, while a toggle is STATE
            // and its `value` has to be read at paint time or the bar would
            // show whichever segment was lit when the drawer was last opened.
            // So the component's own data object is held (modeSrc) and its
            // getter re-read through pageToggles.
            //
            // READ FROM THE ELEMENT'S OWN SCOPE, not $data(el). Alpine's $data
            // returns the merged data STACK, so every component nested inside
            // another one answers for its host's properties too: on the app
            // that meant fourteen components each reporting the shell's
            // contract as their own. It showed up the day `toggles` arrived (one
            // bar per nested component, all wired to the same state) and was
            // already there, quietly, for `description` and `actions`, which
            // only escaped notice because the values were empty in the cases
            // anyone looked at. `_x_dataStack[0]` is the scope this element's
            // own x-data created; $data stays as the fallback, so a build that
            // stops exposing the stack degrades to the old behavior rather
            // than to nothing.
            let data = null;
            try { data = el._x_dataStack?.[0] || A.$data(el); } catch (err) {}
            if (data && (!groups[key].description || !groups[key].actions.length || !groups[key].modeSrc || !groups[key].aboutSrcs.length)) {
              try {
                if (typeof data.description === 'string' && !groups[key].description) groups[key].description = data.description;
                if (Array.isArray(data.actions) && data.actions.length) groups[key].actions = data.actions;
                if (!groups[key].modeSrc && Array.isArray(data.toggles) && data.toggles.length) groups[key].modeSrc = data;
              } catch (err) {}
            }
            // `about` is held, not copied, for the reason `toggles` is: it is
            // the page's live state (which Map tab is open), read at paint time
            // through pageAbout. Every instance is held with its element, since
            // a swipe deck renders its neighbouring slides beside the one in
            // view and pageAbout reads the one on screen.
            try { if (data && 'about' in data) groups[key].aboutSrcs.push({ data, el }); } catch (err) {}
          });
          return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
        };

        const shellGroups = scan(document, Alpine, true);

        // Inspect scans the selected surface, excluding the FAB and shell components.
        this.subjectInspect = false;
        this.subjectScripts = [];
        this.subjectFiles = {};
        this.subjectReads = [];
        this.subjectReached = false;
        this._subjectGh = null;
        let subjectGroups = [];
        if (surface) {
          try {
            const { win, doc } = surface;
            if (win && doc) {
              // Reaching the frame and finding Alpine in it are two questions.
              // A page can boot lib without Alpine, or carry no chain at all, and
              // its registries are still worth reading: the take menu needs them
              // even when there is no component tree to scan.
              this.subjectReached = true;
              this.subjectScripts = win.__loadedScripts ? win.__loadedScripts.map(s => ({ ...s })) : [];
              this.subjectFiles = win.__ghFiles ? { ...win.__ghFiles } : {};
              this.subjectReads = win.__reads ? win.__reads.map(r => ({ path: r.path, value: r.value })) : [];
              const gh = surface.gh || win.gh;
              this._subjectGh = { repo: gh?.repo || 'mehrlander/web-tools',
                                  ref: gh?.ref || 'main',
                                  base: gh?.loadBase || '' };
              if (win.Alpine) {
                this._ensureHighlightStyle(doc);
                subjectGroups = scan(surface.inline ? surface.root : doc, win.Alpine, false);
                this.subjectInspect = true;
              }
            }
          } catch (e) {}
        }

        this.groups = subjectGroups.concat(shellGroups);
      },

      _labelFor(el) {
        if (el.id) return '#' + el.id;
        const marker = el.getAttribute('data-marker');
        if (marker) return '[' + marker + ']';
        const tag = el.tagName.toLowerCase();
        const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean)[0];
        return cls ? tag + '.' + cls : tag;
      },
      // An instance's look anchor: component:<name>, and #n where its document
      // mounts the name more than once, n counted as the look kit counts it
      // (every x-data element whose value opens with the name, in page order).
      _componentAt(el) {
        const name = ((el.getAttribute('x-data') || '').trim().match(/^([a-zA-Z_$][\w$]*)/) || [])[1];
        if (!name) return '';
        const opens = new RegExp('^\\s*' + name.replace(/[$]/g, '\\$&') + '(?![\\w$])');
        const all = [...el.ownerDocument.querySelectorAll('[x-data]')]
          .filter(e => !e.closest('[data-look]') && opens.test(e.getAttribute('x-data') || ''));
        return 'component:' + name + (all.length > 1 ? '#' + (all.indexOf(el) + 1) : '');
      },
      // A link that points at the instance, for someone else: the page's own
      // address with the look kit's keys, nested in this shell's address
      // where the instance is in the page a toss frames.
      async copyComponentLink(id) {
        const el = this._elById.get(id);
        const at = el && this._componentAt(el);
        const surface = this._subjectSurface();
        const direct = at && surface?.inline && surface.root.contains(el);
        const look = at && await this._lookIn(window);
        const url = direct && window.__tossDataLink ? window.__tossDataLink({ show: at })
          : look ? look.linkTo(at, '', el.ownerDocument !== document) : '';
        if (!url) return;
        try { await navigator.clipboard.writeText(url); } catch (e) { return; }
        this.linkCopied = id;
        setTimeout(() => { if (this.linkCopied === id) this.linkCopied = null; }, 1500);
      },

      async highlight(id) {
        if (this.highlighted === id) { this.clearHighlight(); return; }
        this.clearHighlight();
        const el = this._elById.get(id);
        if (!el) return;

        // THROUGH THE LOOK KIT'S OVERLAY where the instance's window has the
        // kit: the ring is drawn over the page rather than as a class on the
        // element, which a scrolling box around the element could clip, and a
        // component with no box of its own is ringed by what it draws. The
        // card names what is ringed and ends it; the outline below remains
        // for a window the kit cannot be loaded into.
        const win = el.ownerDocument.defaultView || window;
        const at = this._componentAt(el);
        const look = at && await this._lookIn(win);
        if (look && look.find(at)) {
          this.highlighted = id;
          this._highlightLook = look;
          win.addEventListener('look:stop', () => {
            if (this.highlighted === id) { this.highlighted = null; this._highlightLook = null; }
          }, { once: true });
          look.start([{ at, say: at.slice('component:'.length) }], { wait: 0 });
          return;
        }

        const rect = el.getBoundingClientRect();
        const tagged = [];
        if (rect.width > 0 && rect.height > 0) {
          el.classList.add('__fab-highlight');
          tagged.push({ el, cls: '__fab-highlight' });
        } else {
          const kids = Array.from(el.children);
          if (kids.length === 1) {
            kids[0].classList.add('__fab-highlight');
            tagged.push({ el: kids[0], cls: '__fab-highlight' });
          } else {
            kids.forEach(k => {
              k.classList.add('__fab-highlight-multi');
              tagged.push({ el: k, cls: '__fab-highlight-multi' });
            });
          }
        }

        this.highlighted = id;
        this._highlightEls = tagged;
        if (tagged.length) tagged[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },

      clearHighlight() {
        if (!this.highlighted) return;
        if (this._highlightLook) {
          const look = this._highlightLook;
          this._highlightLook = null;
          this.highlighted = null;
          look.stop();
          return;
        }
        if (this._highlightEls) {
          this._highlightEls.forEach(({ el, cls }) => el.classList.remove(cls));
          this._highlightEls = null;
        }
        this.highlighted = null;
      },

      _ensureHighlightStyle(doc) {
        doc = doc || document;
        if (doc.getElementById('__fab-highlight-style')) return;
        const style = doc.createElement('style');
        style.id = '__fab-highlight-style';
        style.textContent =
          '.__fab-highlight {' +
          '  outline: 3px dashed var(--color-primary, #f59e0b) !important;' +
          '  background-color: color-mix(in srgb, var(--color-primary, #f59e0b) 18%, transparent) !important;' +
          '  box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--color-primary, #f59e0b) 65%, transparent) !important;' +
          '}' +
          '.__fab-highlight-multi {' +
          '  outline: 3px dashed var(--color-warning, #f59e0b) !important;' +
          '  background-color: color-mix(in srgb, var(--color-warning, #f59e0b) 18%, transparent) !important;' +
          '  box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--color-warning, #f59e0b) 65%, transparent) !important;' +
          '}';
        doc.head.appendChild(style);
      },

      linksFor(filePath, repo, ref) {
        const r = repo || this.repo;
        if (!r) return [];
        ref = ref || this.ref;
        const p = filePath;
        const params = new URLSearchParams({ repo: r, ref });
        if (p) params.set('file', p);
        return [
          { l: 'Source', i: 'ph-github-logo',
            u: window.RepoAddress.github.blob(r, ref, p) },
          { l: 'Web Tools', i: 'ph-tree-structure',
            u: this.appBase + '?' + params.toString() },
          { l: 'github.dev', i: 'ph-pencil-simple',
            u: 'https://github.dev/' + r + '/blob/' + ref + (p ? '/' + p : '') }
        ];
      },

      get pageLinks() { return this.linksFor(this.path); },

      // Read the first visible component's About declaration, subject side
      // first. Reading it live also follows the selected record for notes.
      // docs/APP.md owns the component contract.
      _elemHidden(el) {
        for (let p = el; p; p = p.parentElement) {
          if (p.hidden || p.style?.display === 'none' || p.classList?.contains('hidden')) return true;
        }
        return false;
      },
      get pageAbout() {
        const tick = this._modeTick;
        const key = this.$root;
        const hit = key && ABOUT_SRC_CACHE.get(key);
        if (hit && hit.tick === tick) {
          if (!hit.src) return null;
          try { return hit.src.data.about || null; } catch (err) { return null; }
        }
        let found = null;
        for (const g of this.groups) {
          // The rendered instance in view, else the first rendered one.
          const shown = g.aboutSrcs.filter(s => !s.el || (!this._elemHidden(s.el) && s.el.getClientRects().length));
          const src = shown.length > 1 ? (shown.find(s => this._inView(s.el)) || shown[0]) : shown[0];
          if (!src) continue;
          try {
            const a = src.data.about;
            if (a) { found = src; break; }
          } catch (err) {}
        }
        if (key) {
          ABOUT_SRC_CACHE.set(key, { tick, src: found });
          queueMicrotask(() => ABOUT_SRC_CACHE.delete(key));
        }
        if (!found) return null;
        try { return found.data.about || null; } catch (err) { return null; }
      },
      _inView(el) {
        if (!el) return true;
        const r = el.getBoundingClientRect(), w = el.ownerDocument?.defaultView || window;
        return r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight;
      },
      get totalInstances() { return this.groups.reduce((s, g) => s + g.instances.length, 0); },

      openInspect() {
        this.detect();
        this.loadCompIndex();
      },

      async loadCompIndex() {
        if (this.compIndex || this.compIndexLoading || !window.GH) return;
        this.compIndexLoading = true;
        try {
          if (!window.Csv && window.gh?.load) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          if (!window.Csv) return;
          const ref = this.shellRef || 'main';
          const hub = new window.GH({ repo: 'mehrlander/web-tools', ref, token: this._savedToken() });
          const res = await this._scanRead('reg|mehrlander/web-tools|' + ref + '|docs/components.csv', () => hub.get('docs/components.csv'));
          const rows = window.Csv.rows(res?.text || '');
          const list = s => window.Csv.list(s || '');
          const byName = Object.create(null), byFile = Object.create(null);
          for (const r of rows) {
            if (!r.path) continue;
            const entry = {
              file: r.path, source: r.source || 'library', names: list(r.names),
              lines: Number(r.lines) || 0, kits: list(r.kits), emits: list(r.events),
              listens: list(r.hears), options: list(r.options), pages: list(r.pages),
              leads: list(r.leads), mountedBy: list(r.mounted_by), tested: r.tested === 'yes',
            };
            byFile[entry.file] = entry;
            for (const n of entry.names) {
              if (!byName[n]) byName[n] = [];
              byName[n].push(entry);
            }
          }
          this.compIndex = { byName, byFile };
        } catch (e) { /* offline or private rate-limit keeps graceful fallback */ }
        finally { this.compIndexLoading = false; }
      },

      compMeta(g) {
        if (!g || !this.compIndex) return null;
        if (g.shell === false && this._subjectGh && this._subjectGh.repo !== 'mehrlander/web-tools') return null;
        const rows = this.compIndex.byName[g.name] || [];
        if (!rows.length) return null;
        const targetPath = (g.shell && this.viaToss) ? this.shellPath : this.path;
        if (targetPath) {
          const exact = rows.find(r => r.file.split('#')[0] === targetPath);
          if (exact) return exact;
        }
        if (g.shell && (!targetPath || targetPath === 'app/index.html')) {
          const sh = rows.find(r => r.source === 'shell');
          if (sh) return sh;
        }
        const lib = rows.find(r => r.source === 'library');
        if (lib) return lib;
        return rows.length === 1 && !targetPath ? rows[0] : null;
      },

      compKind(g) {
        const m = this.compMeta(g);
        if (m?.source === 'shell') return { kind: 'shell', label: 'App shell', icon: 'ph-layout text-base-content/60', tip: 'Shell-inline component in app/index.html' };
        if (m?.source === 'page') return { kind: 'page', label: 'On-page', icon: 'ph-file-code text-base-content/50', tip: 'On-page component in ' + (m.file.split('#')[0] || 'its HTML page') };
        if (m && m.leads.length) return { kind: 'view', label: 'App view', icon: 'ph-app-window text-info', tip: 'App view component (leads ' + m.leads.join(', ') + ')' };
        if (m) return { kind: 'piece', label: 'Library piece', icon: 'ph-puzzle-piece text-emerald-600', tip: 'Reusable library component' };
        if (g?.shell && this.viaToss) return { kind: 'shell', label: 'Shell', icon: 'ph-layout text-base-content/60', tip: 'Hosting shell component' };
        if (this.compIndex) return { kind: 'inline', label: 'On-page', icon: 'ph-file-code text-base-content/50', tip: 'On-page inline component' };
        return { kind: 'unknown', label: '', icon: 'ph-cube text-base-content/50', tip: 'Alpine component' };
      },

      compPagesInfo(g) {
        const m = this.compMeta(g);
        if (!m) return null;
        const held = [], holding = [];
        if (m.leads.length > 0 || m.source === 'page') {
          held.push(...m.pages);
          for (const f of m.mountedBy) {
            if (/^pages\/.+\.html$/.test(f)) {
              const id = 'web-tools:' + f;
              if (!held.includes(id) && !holding.includes(id)) holding.push(id);
            }
          }
        } else {
          holding.push(...m.pages);
        }
        const total = held.length + holding.length;
        if (!total) return null;
        const parts = [];
        if (held.length) parts.push('Holds ' + held.length + ' ' + (held.length === 1 ? 'page' : 'pages'));
        if (holding.length) parts.push('Held by ' + holding.length + ' ' + (holding.length === 1 ? 'page' : 'pages'));
        return { total, held: held.length, holding: holding.length, tip: parts.join(' · ') };
      },

      compMapHref(g) {
        const m = this.compMeta(g);
        return m ? this.appBase + '?view=map&tab=components&component=' + encodeURIComponent(m.file) : '';
      },

      openCompInMap(g, ev) {
        const m = this.compMeta(g);
        if (!m || !window.__app?.goMapItem || this.viaToss || ev?.metaKey || ev?.ctrlKey || ev?.shiftKey || ev?.altKey) return;
        ev.preventDefault();
        this.close();
        window.__app.goMapItem('components', m.file);
      },

      compDetails(g) {
        const m = this.compMeta(g);
        if (!m) return null;
        const out = [{ label: 'Source', value: m.file }];
        if (m.kits.length) out.push({ label: 'Kits', value: m.kits.join(', ') });
        if (m.emits.length) out.push({ label: 'Events', value: m.emits.join(', ') });
        if (m.listens.length) out.push({ label: 'Hears', value: m.listens.join(', ') });
        if (m.options.length) out.push({ label: 'Options', value: m.options.join(', ') });
        if (m.mountedBy.length) out.push({ label: 'Mounted', value: m.mountedBy.join(', ') });
        return out;
      },

      toggleCompOpen(key) {
        this.compOpen = { ...this.compOpen, [key]: !this.compOpen[key] };
      },

      get aboutComponentGroups() {
        const vis = g => (g.instances || []).some(inst => {
          const el = this._elById?.get(inst.id);
          return el && el.getClientRects?.().length > 0 && this._inView(el);
        });
        return this.groups.filter(g => g.description).sort((a, b) => {
          const va = vis(a) ? 0 : 1, vb = vis(b) ? 0 : 1;
          if (va !== vb) return va - vb;
          const sa = a.shell ? 1 : 0, sb = b.shell ? 1 : 0;
          if (sa !== sb) return sa - sb;
          return a.name.localeCompare(b.name);
        });
      },

      // Per-group source links. Before docs/components.csv loads, components
      // fall back to loadBase + 'alpineComponents/<name>.js'. Once loaded,
      // compMeta(g) resolves aliased library names, shell components, and
      // page-inline components to their real repository file path.
      componentLinks(g) {
        const subject = g.shell === false && this._subjectGh;
        const repo = subject ? this._subjectGh.repo : this.shellRepo;
        const ref = subject ? this._subjectGh.ref : this.shellRef;
        const m = this.compMeta(g);
        if (m) return this.linksFor(m.file.split('#')[0], repo, ref);
        if (this.compIndex) {
          const targetPath = (g.shell && this.viaToss) ? this.shellPath : this.path;
          if (targetPath) return this.linksFor(targetPath, repo, ref);
        }
        const p = 'alpineComponents/' + g.name + '.js';
        const base = subject ? this._subjectGh.base : ((window.gh && window.gh.loadBase) || '');
        return this.linksFor(base + p, repo, ref);
      },

      // A shared document has one script registry; readable frames contribute their own.
      get inspectScripts() {
        if (!this.subjectInspect) return this.loadedScripts;
        if (this._subjectSurface()?.inline) return this.loadedScripts;
        return this.subjectScripts.map(s => ({ ...s, side: 'page' }))
          .concat(this.loadedScripts.map(s => ({ ...s, side: 'shell' })));
      },

      scriptUrl(s) {
        const path = typeof s === 'string' ? s : (s && s.path);
        if (!path || /^https?:/.test(path)) return path || '#';
        // Registry paths are the loadBase-relative names gh.load() was called
        // with (e.g. 'kits/console.js'); prepend loadBase so the blob link
        // points at the real file under lib/. Subject-side rows key on the
        // subject window's lib coordinates, shell rows on this document's.
        if (typeof s === 'object' && s.side === 'page' && this._subjectGh) {
          return window.RepoAddress.github.blob(this._subjectGh.repo, this._subjectGh.ref, this._subjectGh.base + path);
        }
        if (!this.shellRepo) return '#';
        const base = (window.gh && window.gh.loadBase) || '';
        return window.RepoAddress.github.blob(this.shellRepo, this.shellRef, base + path);
      },

      fmtElapsed(s) {
        if (s.status === 'pending') return '…';
        if (typeof s.endT === 'number' && typeof s.t === 'number') return (s.endT - s.t) + 'ms';
        return '';
      },

      // Join a Scripts row to what gh-boot's get() wrapper recorded for it.
      // Registry paths are the loadBase-relative names gh.load() was called
      // with; __ghFiles keys are the full paths get() received, so the join
      // prepends the loadBase of whichever window the row belongs to.
      _scriptFile(s) {
        const path = typeof s === 'string' ? s : (s && s.path);
        if (!path) return null;
        const subject = typeof s === 'object' && s.side === 'page';
        const files = subject ? this.subjectFiles : this.ghFiles;
        const base = subject
          ? ((this._subjectGh && this._subjectGh.base) || '')
          : ((window.gh && window.gh.loadBase) || '');
        return (files && (files[base + path] || files[path])) || null;
      },
      scriptInlined(s) { const f = this._scriptFile(s); return !!(f && f.inlined); },
      scriptSizeText(s) {
        const f = this._scriptFile(s);
        if (!f) return '';
        return f.inlined ? 'inlined' : this.fmtB(f.bytes);
      },
      scriptSizeTitle(s) {
        const f = this._scriptFile(s);
        if (!f) return '';
        return f.inlined
          ? 'Served from the inlined cache in the pre-build: ' + this.fmtB(f.bytes) + ' of source, no network'
          : this.fmtB(f.bytes) + ' fetched from the repo';
      },
    };
  },
};
