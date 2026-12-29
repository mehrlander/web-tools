// kits/fab-drawer.js: the sidebar a tap on the launcher opens (window.FabDrawer).
// Its strip of layers, its tabs, and the links along its foot. The tabs draw
// themselves: Render in fab-refs.js and fab-guide.js, Inspect in fab-inspect.js,
// Data in fab-data.js, Traffic in fab-traffic.js and Text in fab-text.js.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// ── The typed subject ────────────────────────────────────────────────────
//
// Everything this drawer describes is an OBJECT: a thing with a type,
// properties and verbs. The announcement record (repo, ref, path, route,
// label, type) is its properties; the page's `actions`, `toggles` and
// `menu` contracts are its verbs; the tabs are lenses on it; and the drawer
// is the object's inspector. docs/subjects.csv is the list of object types,
// and a type's page (a renderer for a file, a form for a branch or a
// session, the app for the estate) is where its verbs are declared.
//
// The layer strip's ROLE says where a row sits in the frame stack (app,
// renderer, page). Its TYPE says what the row IS, in the terms of
// docs/subjects.csv: the estate, a repo, a project, a branch, a session, a
// page, a file, data, a fileset. The two are different readings of one walk,
// and captioning a lone unframed layer "page" was the stack word standing in
// for the type word: on the deployed Web Tools app it read as one more file
// being rendered. The registry owns the detect rules and these glyphs;
// routes-manifest.test.mjs holds this literal to its icon column, the way
// ViewRegistry.KIND_VIEW is held to routes-kinds.
const SUBJECT_ICON = {
  estate: 'ph-toolbox', repo: 'ph-git-fork', project: 'ph-folder-notch', branch: 'ph-git-branch',
  session: 'ph-chats', page: 'ph-file-html', file: 'ph-file', data: 'ph-table', fileset: 'ph-files',
  topic: 'ph-hash', 'topic-area': 'ph-squares-four', turn: 'ph-chat-text', inquiry: 'ph-seal-question',
  'user-call': 'ph-scales', probe: 'ph-flask', program: 'ph-compass', 'program-area': 'ph-grid-four',
  list: 'ph-list-bullets', 'pin-group': 'ph-push-pin', jot: 'ph-note-pencil', 'repo-group': 'ph-stack',
};

// The links along the foot. The Userscripts launcher keeps the same six by hand
// (userscripts/lib/launcher.js).
const DOCK_CLS = 'inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0';
const DOCK_LINK = ({ key, label, href }) => `
                <a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${label}" data-title-tip="Open ${label}" class="${DOCK_CLS}">
                  <span class="contents" x-html="dockMark('${key}')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">${label}</span>
                </a>`;
const DOCK_AI = [
  { key: 'claude', label: 'Claude Code', href: 'https://claude.ai/code' },
  { key: 'codex', label: 'Codex', href: 'https://chatgpt.com/codex' },
  { key: 'gemini', label: 'Gemini', href: 'https://gemini.google.com' },
];

window.FabDrawer = {
  seats() {
    const FAB_SEAT = window.FabParts.seat;
    return { sidebar: `
          <!-- CRUMBS ALONG THE WALK. The drawer's construction is where an
               iPhone loses the web process (measured 2026-09-08: every stage of
               toggle() finished inside ten milliseconds, then the tab died
               before $nextTick could fire, which puts the death inside this
               x-if's build). Alpine walks the tree in document order and runs
               x-init as it reaches each node, so these turn the walk itself
               into a trail: the last one written names the section the build
               did not get past. They cost one function call each. -->
          <div x-init="_crumbD('d:body')"
               class="flex-1 min-h-0 bg-base-100 border-l border-primary/35 shadow-2xl flex flex-col pointer-events-auto overscroll-contain">
            <!-- WHICH LAYER, above the tabs rather than inside one of them.

                 A page reaches the screen through a stack of frames: a toss is
                 the renderer over the page, the app view is the app over both,
                 a nested toss is four. Every tab below is a LENS on one of
                 them, so the layer is the drawer's subject and the tabs are
                 readings of it. It shipped inside the Render tab first, which
                 read as though the layer were a Render setting and left Inspect
                 and Traffic with no statement of what they were inspecting.

                 THE PLACEMENT DECIDES THE ONE-ROW CASE, which is why it moved
                 rather than being copied. Inside a tab this was a control, so a
                 single row was a chooser that could not choose and was hidden.
                 Up here it is the subject line, so one row is a LABEL and is
                 always shown: a header that disappears on the ordinary case
                 makes the drawer jump between two shapes, and the tabs that are
                 not Render would lose the only thing naming their subject.

                 Short form on purpose. This band carries a filename and a role;
                 the Render tab's identity block below carries the repo and the
                 full path. Three bands above a phone's tab body is the budget,
                 so the label form is one line rather than a row of buttons.

                 SELECTION AND SEALED MUST NOT SHARE THE OPACITY CHANNEL.
                 The unselected rows were dimmed with a hover that restored
                 them, which is fine with a mouse and wrong on the device this
                 drawer is mostly read on: with no hover, every row you are not
                 on sits permanently at 60% and reads as disabled, which is the
                 same thing the genuinely sealed row says. Selection is carried
                 by the raised background and the ring; dimming is left to mean
                 one thing, that a row cannot be tapped.

                 :disabled TAKES !! AND THAT IS NOT DEFENSIVE STYLE. Alpine's
                 x-bind coerces an undefined result to '' whenever the
                 expression contains a dot, and '' is not one of the three
                 values bind() treats as absent, so a boolean attribute gets
                 SET. readLayers stamps a sealed flag only on a sealed row, so
                 L.sealed on every other row was undefined, became '', and
                 disabled the button: every row in the strip, the selected one
                 included, was unclickable from the day it shipped. The unit
                 tests call selectLayer on the component and so never touched a
                 button; fab-layer-strip.mjs drives the real one.

                 Each row keeps its own off-ref mark. The launcher is one glyph
                 and follows the selected layer, so without a mark per row a
                 layer sitting on branch code could hide behind a neutral button
                 two levels up. That mark still WINS the glyph slot, and what it
                 wins it from is now an identity rather than a placeholder: a
                 row at its default ref used to spend the slot on a 25%-opacity
                 circle carrying nothing, which left two rows reading app and
                 app.html with no way to tell which one was the app you are
                 standing in. See layerIcon. -->
            <div x-show="layers.length" class="shrink-0 border-b border-base-300 bg-base-200/50 px-1.5 py-1">
              <template x-if="layers.length > 1">
                <div class="flex items-stretch gap-0.5">
                  <template x-for="(L, i) in layers" :key="i">
                    <button @click="selectLayer(i)" :disabled="!!L.sealed" :data-title-tip="layerTitle(L)"
                            class="min-w-0 flex-1 rounded px-1.5 py-0.5 text-left transition-colors"
                            :class="[i === layerIndex ? 'bg-base-100 shadow-sm ring-1 ring-[var(--color-primary)]/40'
                                                      : 'hover:bg-base-content/10',
                                     L.sealed ? 'opacity-50 cursor-not-allowed' : '']">
                      <span class="flex items-center gap-1">
                        <i class="ph shrink-0 text-[11px]" :class="layerIcon(L)"></i>
                        <span class="min-w-0 truncate font-mono text-[11px] font-semibold"
                              x-text="layerLabel(L)"></span>
                      </span>
                      <span class="block truncate text-[9px] uppercase tracking-wide text-base-content/40"
                            x-text="layerCaption(L)"></span>
                    </button>
                  </template>
                </div>
              </template>
              <!-- One layer: a line, not a control. Same three facts in the
                   same order, so the eye lands in the same place either way. -->
              <template x-if="layers.length === 1">
                <div class="flex items-center gap-1.5 px-1 py-0.5">
                  <i class="ph shrink-0 text-[11px]" :class="layerIcon(layers[0])"></i>
                  <span class="min-w-0 truncate font-mono text-[11px] font-semibold"
                        x-text="layerLabel(layers[0])"></span>
                  <span class="shrink-0 text-[9px] uppercase tracking-wide text-base-content/40"
                        x-text="layerCaption(layers[0])"></span>
                </div>
              </template>
              <!-- What the named page is for, from its own account (kits/fab-guide.js,
                   loadPageLog): the selected layer's, whichever tab is open. -->
              <p x-show="logged && pageLog" data-page-log-job class="px-1 pb-0.5 text-[13px] leading-snug" x-text="pageLog?.job"></p>
            </div>

            <header class="px-2 py-1.5 border-b border-base-300 flex items-center justify-between gap-2 shrink-0">
              <!-- ONE LABEL, IN A FIXED SLOT, so the icons hold their places
                   whichever tab is open. Five icons with labels do not fit the
                   drawer on a phone. The slot is as wide as the longest label
                   and is no control. -->
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="shrink-0 text-[13px] font-semibold text-primary truncate"
                      style="width: 3.9rem" x-text="tabLabel"></span>
                <div class="flex items-center gap-0.5 min-w-0 overflow-x-auto" role="tablist">
                  <template x-for="t in TABS" :key="t.key">
                    <button @click="setTab(t.key)" :data-title-tip="t.label" :aria-label="t.label"
                            :aria-selected="activeTab === t.key" role="tab"
                            class="flex items-center px-1.5 py-1 rounded transition-colors shrink-0"
                            :class="activeTab === t.key ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-base" :class="t.icon"></i>
                    </button>
                  </template>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button x-show="activeTab === 'render' && path && !subjectLocal" @click="guideRefresh()" :disabled="guideReading" class="btn btn-ghost btn-xs btn-square" data-guide-refresh
                        data-title-tip="Read this tab's pull requests, history and changes again" aria-label="Read pull requests, history and changes again">
                  <i class="ph ph-arrows-clockwise" :class="guideReading && 'animate-spin'"></i>
                </button>
                <button x-show="activeTab === 'inspect'" @click="detect()" class="btn btn-ghost btn-xs btn-square" data-title-tip="Rescan page" aria-label="Rescan">
                  <i class="ph ph-arrows-clockwise"></i>
                </button>
                <button x-show="activeTab === 'traffic'" @click="refreshTraffic()" class="btn btn-ghost btn-xs btn-square" data-title-tip="Re-read the meters" aria-label="Re-read">
                  <i class="ph ph-arrows-clockwise"></i>
                </button>
                <span data-fab-drawer-slot class="size-9 shrink-0 rounded-xl pointer-events-none" aria-hidden="true"></span>
              </div>
            </header>

            <!-- A Web Tools version was asked for and the loader booted another.
                 Says so plainly: the silent version of this sends you hunting
                 for branch behavior in default-branch code. Outside a toss the
                 ask is ?use= in the address bar; inside one it is what the
                 renderer resolved for the framed page (see frameLib), and the
                 same check marks the layer in the strip above. -->
            <div x-show="ignoredUse" class="shrink-0 flex items-start gap-2 px-2.5 py-1.5 bg-error/10 border-b border-error/30 text-[13px]">
              <i class="ph ph-warning-octagon text-error shrink-0 mt-0.5"></i>
              <span class="min-w-0">
                <span class="font-semibold"><span x-text="viaToss ? 'Web Tools ' : '?use='"></span><span class="font-mono" x-text="ignoredUse"></span><span x-text="viaToss ? ' expected.' : ' ignored.'"></span></span>
                <span x-text="viaToss ? 'The loader in the framed page booted' : 'The boot block of this page pins the ref itself, so you are running'"></span>
                <span class="font-mono font-semibold" x-text="loaderRef"></span>.
              </span>
            </div>

            ${FAB_SEAT('trafficLine')}

            <div class="flex-1 min-h-0 flex flex-col overflow-hidden">
              ${FAB_SEAT('refs')}

              ${FAB_SEAT('inspect')}

              <!-- Data, Traffic and Text come in files of their own, read when
                   their tab is first opened. -->
              <div x-show="(activeTab === 'data' || activeTab === 'traffic' || activeTab === 'text') &amp;&amp; !partIn[activeTab]" class="p-3 text-sm text-base-content/50"
                   x-text="partErr[activeTab] || 'Loading…'" data-fab-pane-wait></div>
              ${FAB_SEAT('data')}

              ${FAB_SEAT('traffic')}

              ${FAB_SEAT('text')}

              ${FAB_SEAT('guide')}
              </div>

            <!-- Compact borderless quick-links dock matching the off-site Userscripts
                 launcher: Tools, Bridge, and Antigravity primary links on the
                 left, labeled AI tools beside them. -->
            <div data-fab-allowances data-native="1" :hidden="!allowanceVisible" class="shrink-0 border-t border-base-300 bg-base-100"
                 x-effect="$el.toggleAttribute('data-active', open); $dispatch('wt:allowance-drawer')">
              <div x-show="allowanceOpen &amp;&amp; allowanceState === 'ready'" x-cloak
                   class="max-h-[35dvh] overflow-auto overscroll-contain px-3 py-2.5 border-b border-base-300 text-xs leading-snug"
                   role="region" aria-label="Allowance details" data-fab-allowance-panel>
                <div class="flex items-center justify-between gap-2 mb-1.5">
                  <span class="font-semibold text-[13px]" x-text="allowanceTitle(allowanceOpen) + ' allowance'"></span>
                  <button type="button" @click="allowanceOpen = ''" class="btn btn-ghost btn-xs btn-square" aria-label="Close allowance details">
                    <i class="ph ph-x"></i>
                  </button>
                </div>
                <template x-for="row in allowanceRows(allowanceOpen)" :key="row.id">
                  <div class="mb-2 last:mb-0">
                    <div class="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span class="font-semibold" x-text="row.labelText"></span>
                      <span x-text="row.expired ? 'Reset passed' : row.usedText"></span>
                      <span class="ml-auto text-[11px] text-base-content/55" x-text="row.resetText"></span>
                    </div>
                    <div class="relative h-1.5 rounded-full bg-base-200 mt-1 overflow-visible">
                      <span x-show="!row.expired" class="block h-1.5 rounded-full"
                            :style="row.barStyle"></span>
                      <span x-show="row.tick !== null &amp;&amp; !row.expired &amp;&amp; row.used > row.tick &amp;&amp; row.used < 90"
                            class="absolute top-0 h-1.5 rounded-r-full bg-warning"
                            :style="row.extraStyle"></span>
                      <span x-show="row.tick !== null" class="absolute -top-0.5 h-2.5 w-[1.5px] rounded-full bg-base-content"
                            :style="row.tickStyle"></span>
                    </div>
                    <div x-show="row.tick !== null" class="text-[11px] text-base-content/55 mt-0.5"
                         x-text="Math.round(row.tick) + '% of the period has elapsed.'"></div>
                  </div>
                </template>
                <div x-show="!allowanceRows(allowanceOpen).length" class="text-[11px] text-base-content/60"
                     x-text="allowanceNotice(allowanceOpen) || 'No usage reading available.'"></div>
                <div x-show="allowanceAge(allowanceOpen)" class="text-[11px] text-base-content/55 mt-1.5"
                     x-text="allowanceAge(allowanceOpen)"></div>
              </div>
              <div x-show="allowanceState === 'ready'" class="grid grid-cols-3 divide-x divide-base-300"
                   role="group" aria-label="Subscription allowances used" data-fab-allowance-meters>
                <template x-for="p in allowanceSummaries" :key="p.key">
                  <button type="button" @click="allowanceOpen = allowanceOpen === p.key ? '' : p.key"
                          :aria-expanded="allowanceOpen === p.key"
                          :aria-label="p.ariaLabel"
                          class="min-w-0 flex flex-col justify-center gap-1 h-8 px-2 text-left transition-colors hover:bg-base-200/70"
                          :class="allowanceOpen === p.key ? 'bg-base-200' : ''">
                    <span class="flex items-baseline gap-1 text-[11px] leading-none whitespace-nowrap">
                      <b class="font-semibold" x-text="p.title"></b>
                      <small class="text-[9.5px] text-base-content/55" x-text="p.period"></small>
                      <strong class="ml-auto font-bold tabular-nums" x-text="p.value"></strong>
                    </span>
                    <span class="relative block h-1 rounded-full bg-base-200 w-full" aria-hidden="true">
                      <span x-show="!p.empty &amp;&amp; !p.expired" class="block h-1 rounded-full"
                            :style="p.barStyle"></span>
                      <span x-show="p.tick !== null &amp;&amp; !p.expired &amp;&amp; p.used > p.tick &amp;&amp; p.used < 90"
                            class="absolute top-0 h-1 rounded-r-full bg-warning"
                            :style="p.extraStyle"></span>
                      <span x-show="p.tick !== null" class="absolute -top-0.5 h-2 w-[1.5px] rounded-full bg-base-content"
                            :style="p.tickStyle"></span>
                    </span>
                  </button>
                </template>
              </div>
              <button type="button" x-show="allowanceState === 'error' || allowanceState === 'missing'"
                      @click="loadAllowances(true)"
                      class="w-full h-8 text-[11px] text-base-content/60 hover:bg-base-200/70 text-center"
                      x-text="allowanceState === 'missing' ? 'Account usage not published yet · Retry' : 'Usage unavailable · Retry'"></button>
            </div>
            <nav data-fab-dock aria-label="Favorite links"
                 class="shrink-0 flex items-center justify-between gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-t border-base-300 bg-base-100 px-2 pt-1 pb-[max(0.32rem,env(safe-area-inset-bottom,0px))]">
              <div class="inline-flex items-center gap-0.5 shrink-0">
                <a :href="homeUrl" @click.prevent="goHome()" aria-label="Web Tools" data-title-tip="Open Web Tools" data-fab-dock-home
                   class="${DOCK_CLS}">
                  <svg viewBox="4.5 4.5 23 23" fill="#2563eb" class="size-5 shrink-0 block" aria-hidden="true"><path d="M10.5 6.474 H14.6 V11.723 A4.5 4.5 0 0 0 14.6 20.277 V25.526 H10.5 L5 16 Z M17.4 6.474 H21.5 L27 16 L21.5 25.526 H17.4 V20.277 A4.5 4.5 0 0 0 17.4 11.723 Z"/></svg>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Tools</span>
                </a>
                <a x-show="dockBridgeUrl" style="display: none" :href="dockBridgeUrl || null" target="_blank" rel="noopener noreferrer"
                   aria-label="Bridge" data-title-tip="Open Bridge" data-fab-dock-bridge
                   class="${DOCK_CLS}">
                  <span class="contents" x-html="dockMark('bridge')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Bridge</span>
                </a>
                ${DOCK_LINK({ key: 'antigravity', label: 'Antigravity', href: 'https://antigravity.google.com/' })}
              </div>
              <span class="w-px h-6 bg-base-300 shrink-0" aria-hidden="true"></span>
              <div class="inline-flex items-center gap-0.5 shrink-0" role="group" aria-label="AI tools">
                ${DOCK_AI.map(DOCK_LINK).join('')}
              </div>
            </nav>

            <!-- THE LAST NODE OF THE WALK, and the crumb that separates two
                 answers the trail could not tell apart. Every mark above is a
                 node in the tree, so a trail ending at one of them says the
                 walk stopped there OR that the walk finished and something
                 after it died: the dom: mark is written from a $nextTick, which is not
                 synchronous, so the gap between the last mark and it contains
                 the browser's own layout and paint. d:end fires while the walk
                 is still running, so a trail that reaches it puts the death
                 past the DOM build entirely. -->
            <div x-init="_crumbD('d:end')" class="hidden"></div>
            </div>` };
  },
  joined() {
    this._typeLayers(this.layers, window);
    if (this.open) {
      this._syncDrawerSlot?.(true);
      this.loadAllowances?.();
    }
  },
  tokenChanged() {
    this._allowanceAt = 0;
    if (window.TOKEN) { if (this.open) this.loadAllowances?.(true); }
    else { this.allowanceState = 'signed-out'; this.allowanceProviders = []; this.allowanceOpen = ''; }
  },
  members() {
    // The ?view= keys whose subject is one repo rather than the estate: the rows
    // docs/app-routes.csv files under group=repo, held to that column by
    // node/test/routes-manifest.test.mjs. Read only where the shell itself is not on
    // the window to ask.
    const REPO_VIEWS = ['landing', 'pages', 'atlas', 'config', 'files', 'project'];
    return {
      // THE TYPE IS THE SECOND READING OF THE SAME WALK. A carrier (the
      // renderer, or the app framing a promoted page) has no type of its own,
      // which is what leaves the innermost row as the one the reader chose.
      // Applies docs/subjects.csv's detect column to each row's address;
      // nothing here is remembered from an announcement.
      _typeLayers(out, top) {
        let search = '', topHash = '';
        try { search = String(top.location.search || ''); topHash = String(top.location.hash || ''); } catch (e) {}
        let q; try { q = new URLSearchParams(search); } catch (e) { q = new URLSearchParams(''); }
        let shell = null; try { shell = top.__app || null; } catch (e) {}
        out.forEach((L, i) => {
          L.type = ''; L.typeLabel = '';
          if (L.sealed || L.role === 'renderer') return;
          const path = L.path || '';
          const hash = i === 0 ? topHash : (L.hash || '');
          if (/(^|\/)branch\.html$/.test(path)) {
            L.type = 'branch'; L.typeLabel = this._briefLabel(hash, 'branch'); return;
          }
          if (/(^|\/)session\.html$/.test(path)) {
            L.type = 'session'; L.typeLabel = this._briefLabel(hash, 'session'); return;
          }
          const isShell = i === 0 && (!!shell || /(^|\/)app\/index\.html$/.test(path));
          if (isShell) {
            // Framing a promoted page, the app is the carrier and the page
            // below it is the subject; the row keeps its role and no type.
            if (q.has('app') || q.get('view') === 'app') return;
            const view = q.get('view') || (q.has('repo') ? 'landing' : '');
            const stop = this._viewStop(shell, view);
            if (view === 'project' || q.has('project')) {
              const proj = (q.get('project') || '').split('/').filter(Boolean).pop() || '';
              L.type = 'project';
              L.typeLabel = [q.get('repo') || L.repo, proj].filter(Boolean).join(' / ') + (stop ? ' › ' + stop : '');
              return;
            }
            const repoScoped = view === 'public'
              || (q.has('repo') && (shell ? !shell.estateCtx : REPO_VIEWS.includes(view)));
            if (repoScoped) {
              L.type = 'repo';
              L.typeLabel = (q.get('repo') || L.repo || '') + (stop && stop !== 'Overview' ? ' › ' + stop : '');
              return;
            }
            L.type = 'estate'; L.typeLabel = stop; return;
          }
          // Content: the coarse split by extension. routes-kinds refines it one
          // level down, in the viewer that opens the file.
          const ext = (path.split('.').pop() || '').toLowerCase();
          if (L.route === 'chat-results') L.type = 'fileset';
          else if (ext === 'html') L.type = 'page';
          else if (ext === 'json' || ext === 'csv' || ext === 'tsv') L.type = 'data';
          else L.type = 'file';
        });
      },

      // What the brief is about, read off its own address: the branch a
      // branch.html carries (#gh=owner/repo@branch, or &pr=N), the id a
      // session.html carries (#id=, or the store path under #gh=).
      _briefLabel(hash, kind) {
        let h; try { h = new URLSearchParams(String(hash || '').replace(/^#/, '')); } catch (e) { return ''; }
        if (kind === 'branch') {
          if (h.get('pr')) return 'PR #' + h.get('pr');
          const gh = h.get('gh') || '';
          return gh.includes('@') ? gh.slice(gh.indexOf('@') + 1) : '';
        }
        if (h.get('id')) return h.get('id');
        const gh = h.get('gh') || '';
        return gh.split(':').pop().split('/').pop() || '';
      },

      // The view's reader-facing name. The shell's own nav knows it (Activity
      // for sessions, Files for search); a page with no shell on the window
      // falls back to the key, which is what a test sees.
      _viewStop(shell, view) {
        if (!view) return '';
        const pretty = k => k === 'landing' ? 'Overview' : k.charAt(0).toUpperCase() + k.slice(1);
        let nav = null;
        try { nav = (shell?.estateNav || []).find(n => n.view === view || (n.views || []).includes(view)) || null; } catch (e) {}
        if (!nav) return pretty(view);
        return nav.view === view ? nav.label : nav.label + ' › ' + pretty(view);
      },
      allowanceOpen: '',
      allowanceState: 'idle',
      allowanceProviders: [],
      allowanceObservedAt: '',
      _allowanceAt: 0,
      _allowanceBusy: false,
      get allowanceVisible() {
        return !!(window.TOKEN && (this.allowanceState === 'ready' || this.allowanceState === 'error' || this.allowanceState === 'missing'));
      },
      allowanceTitle(key) {
        return { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' }[key] || key;
      },
      _allowanceColor(key) {
        return { claude: '#e57944', codex: '#079b78', gemini: '#4184ed' }[key] || '#64748b';
      },
      _allowancePeriod(m) {
        if (m === 10080) return 'Week';
        if (!m) return 'Quota';
        const DAY = 1440, HOUR = 60;
        if (m % DAY === 0) return (m / DAY) + 'd';
        if (m % HOUR === 0) return (m / HOUR) + 'h';
        return m + 'm';
      },
      _allowanceClock(t) {
        try { return new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }); }
        catch { return ''; }
      },
      _allowanceReading(key) {
        const now = Date.now();
        const p = (this.allowanceProviders || []).find(x => x?.provider === key) || null;
        const at = Date.parse(p?.observedAt || this.allowanceObservedAt || '');
        const old = !p || p.status !== 'available' || !Number.isFinite(at) || now - at > 35 * 60000 || at > now + 60000;
        const rows = [];
        for (const w of Array.isArray(p?.windows) ? p.windows.slice(0, 20) : []) {
          const used = w?.usedPercent;
          const reset = Date.parse(w?.resetsAt);
          if (!Number.isFinite(used) || used < 0 || used > 100 || !Number.isFinite(reset)) continue;
          const m = Number.isFinite(w.durationMinutes) && w.durationMinutes > 0 ? w.durationMinutes : null;
          const expired = reset <= now;
          const start = m ? reset - m * 60000 : NaN;
          const tick = old || expired || !m || !Number.isFinite(at) || at < start ? null : Math.max(0, Math.min(100, (now - start) * 100 / (reset - start)));
          const label = typeof w.label === 'string' ? w.label.slice(0, 100) : '';
          const account = !label || [key, 'all models'].includes(label.toLowerCase());
          const per = this._allowancePeriod(m);
          const barColor = old ? '#a2aec0' : used >= 90 ? '#dc4658' : this._allowanceColor(key);
          rows.push({
            id: w.id || (key + '-' + rows.length),
            m, used, reset, expired, account, tick, old, label,
            period: per,
            labelText: per + (account ? '' : ' · ' + label),
            usedText: +used.toFixed(1) + '% used',
            resetText: expired ? 'Awaiting reading' : 'Resets ' + this._allowanceClock(reset),
            barColor,
            barStyle: `width:${used}%;background:${barColor}`,
            extraStyle: tick !== null ? `left:${tick}%;width:${Math.max(0, used - tick)}%` : '',
            tickStyle: tick !== null ? `left:calc(${tick}% - 0.75px)` : '',
          });
        }
        rows.sort((a, b) => a.expired - b.expired || (b.m === 10080) - (a.m === 10080)
          || (a.m || Infinity) - (b.m || Infinity) || b.account - a.account || b.used - a.used);
        return { rows, at, old, notice: typeof p?.notice === 'string' ? p.notice : '' };
      },
      get allowanceSummaries() {
        return ['claude', 'codex', 'gemini'].map(key => {
          const title = this.allowanceTitle(key);
          const { rows, old } = this._allowanceReading(key);
          const first = rows[0] || null;
          const value = !first || first.expired ? '–' : Math.round(first.used) + '%' + (old ? '*' : '');
          const period = first?.expired ? 'Reset' : (first?.period === 'Week' ? '7d' : first?.period || 'N/A');
          const used = first?.used || 0;
          const tick = first?.tick ?? null;
          const barColor = first?.barColor || '#a2aec0';
          return {
            key, title, period, value,
            empty: !first,
            expired: !!first?.expired,
            used,
            tick,
            barColor,
            barStyle: `width:${used}%;background:${barColor}`,
            extraStyle: tick !== null ? `left:${tick}%;width:${Math.max(0, used - tick)}%` : '',
            tickStyle: tick !== null ? `left:calc(${tick}% - 0.75px)` : '',
            ariaLabel: title + ', ' + (!first ? 'Usage unavailable' : first.expired
              ? 'Waiting for a new reading' : first.period + ', ' + value + ' used' + (old ? ', last reading' : '')),
          };
        });
      },
      allowanceRows(key) { return this._allowanceReading(key).rows; },
      allowanceNotice(key) { return this._allowanceReading(key).notice; },
      allowanceAge(key) {
        const { rows, at, old } = this._allowanceReading(key);
        if (!old || !rows.length) return '';
        return Number.isFinite(at) ? '* Last reading · ' + this._allowanceClock(at) : '* Reading time unknown';
      },
      async loadAllowances(force = false) {
        if (!window.TOKEN || !window.GH) {
          this.allowanceState = 'signed-out';
          return;
        }
        const now = Date.now();
        if (this._allowanceBusy) return;
        if (!force && this.allowanceState === 'ready' && now - this._allowanceAt < 60000) return;
        this._allowanceBusy = true;
        if (this.allowanceState === 'idle') this.allowanceState = 'loading';
        try {
          const read = () => new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools-private', ref: 'background' })
            .get('state/account-usage.json', window.GH.FRESH);
          const res = window.GH.job
            ? await window.GH.job('Account usage: latest snapshot', force ? 'tap' : 'drawer', read)
            : await read();
          const data = JSON.parse(res.text);
          if (!data || !Array.isArray(data.providers)) throw new Error('unexpected account-usage shape');
          this.allowanceProviders = data.providers;
          this.allowanceObservedAt = data.observedAt || '';
          this.allowanceState = 'ready';
          this._allowanceAt = Date.now();
        } catch (e) {
          if (e?.status === 404 && !this.allowanceProviders.length) this.allowanceState = 'missing';
          else if (!this.allowanceProviders.length) this.allowanceState = 'error';
          this._allowanceAt = Date.now();
        } finally {
          this._allowanceBusy = false;
        }
      },
      dockMark(key) {
        if (key === 'bridge') {
          return '<svg viewBox="0 0 24 24" fill="#0f766e" class="size-5 shrink-0 block" aria-hidden="true"><path d="M5 3.5 H19 A2.5 2.5 0 0 1 21.5 6 V19.5 A1 1 0 0 1 20.5 20.5 H17 V13.5 A5 5 0 0 0 7 13.5 V20.5 H3.5 A1 1 0 0 1 2.5 19.5 V6 A2.5 2.5 0 0 1 5 3.5 Z"/></svg>';
        }
        if (key === 'antigravity') {
          return '<svg viewBox="0 0 24 24" class="size-5 shrink-0 block" aria-hidden="true"><defs><clipPath id="fab-ag-clip"><path d="M12 2.2C14.5 2.2 15.9 5.3 17.1 10.6C18.1 15.1 19.6 18.2 21.2 20.0C21.9 20.8 21.3 21.8 20.2 21.8C18.6 21.8 17.1 20.3 15.7 17.7C14.6 15.6 13.5 13.8 12 13.8C10.5 13.8 9.4 15.6 8.3 17.7C6.9 20.3 5.4 21.8 3.8 21.8C2.7 21.8 2.1 20.8 2.8 20.0C4.4 18.2 5.9 15.1 6.9 10.6C8.1 5.3 9.5 2.2 12 2.2Z"/></clipPath><linearGradient id="fab-ag-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#1d75ff"/></linearGradient><radialGradient id="fab-ag-green" cx="28%" cy="34%" r="45%"><stop offset="0%" stop-color="#57c84d"/><stop offset="55%" stop-color="#34a853" stop-opacity=".85"/><stop offset="100%" stop-color="#34a853" stop-opacity="0"/></radialGradient><radialGradient id="fab-ag-red" cx="70%" cy="30%" r="44%"><stop offset="0%" stop-color="#ee4b3f"/><stop offset="55%" stop-color="#ea4335" stop-opacity=".85"/><stop offset="100%" stop-color="#ea4335" stop-opacity="0"/></radialGradient><radialGradient id="fab-ag-gold" cx="47%" cy="13%" r="32%"><stop offset="0%" stop-color="#ffbe0b"/><stop offset="55%" stop-color="#f59e0b" stop-opacity=".85"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#fab-ag-clip)"><rect width="24" height="24" fill="url(#fab-ag-blue)"/><rect width="24" height="24" fill="url(#fab-ag-green)"/><rect width="24" height="24" fill="url(#fab-ag-red)"/><rect width="24" height="24" fill="url(#fab-ag-gold)"/></g></svg>';
        }
        return window.assistantMark?.svg?.(key, { cls: 'size-5 shrink-0 block' }) || '';
      },

      // THE PICKER IS THE FAB'S OWN DEPENDENCY, so the fab loads it rather than
      // trusting each host to. gh-boot pairs them in FAB_BOOT and every page
      // that hand-loads the fab restates that pair from memory; ten of the
      // eleven that do dropped this half. Loading it here means the pairing is
      // stated where the need is, and a host that already has it pays a load()
      // the registry dedupes to nothing.
      //
      // Not waited for: the drawer opens on the tap that asked for it and the
      // picker appears when it is here. A page with no loader has it already.
      ensurePicker() {
        if (this.pickerReady || !window.gh?.load) { this.pickerReady = true; return; }
        this._oneRead('path-picker.js', () => window.gh.load('alpineComponents/path-picker.js', { by: 'alpineComponents/fab.js', retry: true }))
          .then(() => { this.pickerReady = true; })
          .catch((e) => window.__note?.(e, { where: 'kits/fab-drawer.js', why: 'The Render tab has no file picker' }));
      },
      layerLibWrong(L) {
        return !!(L && !L.sealed && L.lib && L.lib.got !== L.lib.want);
      },

      // The caption a row wears: its type where it has one, else its place in
      // the stack. One rule for the strip's rows and its one-line label, so a
      // reader meets the same word in every context.
      layerCaption(L) {
        if (!L) return '';
        return L.type || L.role || '';
      },
      // The name slot: what the subject is called, else the file. A typed
      // shell row says which view it is on; a brief says which branch.
      layerLabel(L) {
        if (!L) return '';
        if (L.sealed) return 'sealed';
        if (L.typeLabel && (L.type === 'estate' || L.type === 'repo' || L.type === 'project')) return L.typeLabel;
        const name = this.layerName(L);
        return L.typeLabel ? name + ' · ' + L.typeLabel : name;
      },
      // Selecting a layer re-points the whole drawer, not part of it: one pane
      // following the pick while another does not is worse than either fixed
      // choice would have been.
      selectLayer(i) {
        const L = this.layers[i];
        if (!L || L.sealed || i === this.layerIndex) return;
        const was = { repo: this.repo, ref: this.ref, path: this.path };
        this._pointAt(i);
        this._layerPick = { repo: L.repo || '', path: L.path || '' };
        this._afterIdentityChange(was);
      },

      // AN INDEX FILE IS NAMED BY ITS FOLDER, the way the web addresses it.
      // The strip has room for one word per row, and `index.html` is the one
      // filename in the tree that identifies nothing: the app, the page list
      // and every demo folder would all render it. `/web-tools/app/` is the
      // app, so the row says app. The full path is a tap away in layerTitle
      // and spelled out in the Render tab's identity block.
      layerName(L) {
        if (!L) return '';
        if (L.sealed) return 'sealed';
        if (L.label) return L.label;
        const segs = (L.path || '').split('/').filter(Boolean);
        const last = segs.pop() || '';
        if (/^index\.[a-z0-9]+$/i.test(last) && segs.length) return segs.pop();
        return last || L.repo || 'unknown';
      },
      layerTitle(L) {
        if (!L) return '';
        if (L.sealed) return 'This layer renders under an opaque origin, so it cannot be read from here.';
        const at = (L.repo || 'no repo') + '@' + (L.ref || 'main') + (L.path ? ':' + L.path : '');
        if (!L.lib) return at;
        return at + ' · Web Tools ' + L.lib.got +
          (this.layerLibWrong(L) ? ', but this layer should run ' + L.lib.want : '');
      },
      // A per-row mark, so a layer sitting on branch code cannot hide behind a
      // neutral launcher. It compares against 'main' rather than each layer's
      // real default branch, which would cost one API call per layer; the
      // SELECTED layer's ref bar still uses the real answer.
      layerOffRef(L) {
        return !!L && !L.sealed && !!L.ref && L.ref !== 'main';
      },

      // ONE GLYPH SLOT, FOUR THINGS IT CAN SAY, in falling order of urgency.
      // Sealed first, since a row that cannot be read is the only one whose
      // mark also explains why it will not respond. Then a layer that booted
      // another Web Tools version than it should have (layerLibWrong), since
      // that preview looks right and is not. Then the off-ref disc,
      // which stays exactly as urgent as it was: a layer sitting on branch
      // code is the thing a viewer cannot see any other way, so it takes the
      // slot from anything below it.
      //
      // Last, and this is what the slot used to waste, the layer's own
      // identity. A row at its default ref spent the slot on a 25%-opacity
      // circle, which is a placeholder holding a column open and nothing else.
      // In the app view that left the strip reading `app`, `toss-render.html`,
      // `app.html`: two rows named for an app, from two different repos, and
      // no mark to say which one is the Web Tools app the reader is standing
      // in. Reported from a phone, and the ambiguity is the report.
      //
      // BY ROLE, NOT BY REPO, and the app row costs nothing for it. The estate
      // declares a mark per repo and the app caches them, so a row could wear
      // its repo's icon; that reads better only where the cache exists, and it
      // reaches for the app's internals from a component that mounts on any
      // page. The role is already derived here and is the same answer
      // everywhere, which is what a spatial control wants.
      //
      // The app row is where the two readings COINCIDE, so it takes the repo
      // mark without doing a repo lookup: the layer that frames a renderer is
      // the Web Tools app, and ph-toolbox is what web-tools declares for itself
      // in .web-tools.json, which is the mark on its card in the app's own
      // sidebar. A reader already knows that glyph as Web Tools. ph-frame-
      // corners is the estate's render mark, and the page row is the generic
      // file. Change one, change all three, so the strip keeps saying the same
      // words in every context.
      layerIcon(L) {
        if (!L) return 'ph-circle opacity-25';
        if (L.sealed) return 'ph-lock-simple opacity-60';
        if (this.layerLibWrong(L)) return 'ph-warning text-error';
        if (this.layerOffRef(L)) return 'ph-disc text-warning';
        if (L.type && SUBJECT_ICON[L.type]) return SUBJECT_ICON[L.type] + ' opacity-50';
        if (L.role === 'app') return 'ph-toolbox opacity-50';
        if (L.role === 'renderer') return 'ph-frame-corners opacity-50';
        return 'ph-file-html opacity-50';
      },
    };
  },
};
