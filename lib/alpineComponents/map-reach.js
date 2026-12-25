// map-reach.js: the Map's Routes, Outposts and Distribution tabs (map.js, MAP_PARTS), in a file of their own.
// What the hub sends out and how: the artifacts docs/portable.csv selects, the
// delivery route each takes, and the repositories and outposts they reach.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapReach() {
  Alpine.data('mapReach', function () {
    const {
      useRef, SET_MANIFEST, OUTPOSTS_MANIFEST, ACCOUNT_SKILLS_MANIFEST, OUTPOSTS_DOC, esc, tally,
      mapStickGroup, treeOpener, mapToolbar, segBars, ctxPrivRef, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    // Distribution: the crosswalk from the hub's committed portable manifest
    // (docs/portable.csv) into the inventories that own each artifact. It
    // groups by HOW something travels, identifies WHAT it is, and points back
    // to Skills or Automation for the canonical description. Labelled "The set"
    // until 2026-08-07 and "Portable" until 2026-09-17; addressed as ?tab=set
    // until 2026-10-11, when the address followed the label (the snag
    // retired-address-kept-alive).
    const KIND = {
      skill:  { icon: 'ph-lightning',  label: 'Skill' },
      doc:    { icon: 'ph-book-open',  label: 'Document' },
      dir:    { icon: 'ph-folder',     label: 'Directory' },
      script: { icon: 'ph-file-code',  label: 'Script' },
      agent:  { icon: 'ph-robot',      label: 'Agent' },
    };
    // The Routes tab's two versions under trial, picked by ?reachLayout= or its switch.
    const askedLayout = () => { try { return new URLSearchParams(location.search).get('reachLayout') === 'b' ? 'b' : 'a'; } catch { return 'a'; } };
    // A route: its name, what it carries, and who is recorded as taking it.
    const ROUTE_CARD = `<button type="button" :data-reach-route="rt.use" @click="pickReach(rt.use)" :aria-pressed="reachUse === rt.use ? 'true' : 'false'" data-part="route"
        class="relative flex flex-col gap-1 min-w-0 w-full rounded-box border-2 bg-base-100 px-3 py-2 text-left text-base cursor-pointer hover:border-primary"
        :class="reachUse === rt.use ? 'border-primary bg-primary/10' : 'border-base-300'">
        <span class="font-semibold" x-text="rt.label"></span>
        <span class="flex flex-wrap gap-x-3 gap-y-0.5"><template x-for="k in rt.kinds" :key="k.kind">
          <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="ph text-lg text-base-content/60" :class="k.icon"></i><span x-text="k.text"></span></span></template></span>
        <span :class="!rt.takers && 'text-base-content/60'" x-text="rt.takers ? 'Enabled in ' + rt.takers + ' repositories' : 'Takers not recorded'"></span>
      </button>`;
    const REPO_BOX = `<button type="button" :data-reach-repo="r.repo" data-reach-tip :aria-expanded="reachTipIs('repo', r.repo)"
        @click="toggleReachTip('repo', r.repo, $el)" @mouseenter="hoverReachTip('repo', r.repo, $el)" @mouseleave="leaveReachTip()"
        class="flex items-center gap-2 min-w-0 w-full rounded-box border border-base-300 bg-base-100 px-3 py-1.5 text-left text-base cursor-pointer hover:border-primary">
        <span x-show="repoMark(r.repo)" class="inline-block size-[1.125rem] shrink-0 bg-current text-base-content/70 [mask:var(--mark)_center/contain_no-repeat]" :style="markStyle(repoMark(r.repo))" aria-hidden="true"></span>
        <i x-show="!repoMark(r.repo)" class="ph text-lg text-base-content/70" :class="r.icon || 'ph-git-branch'"></i>
        <span class="truncate font-medium" x-text="r.name"></span>
        <i x-show="r.vis === 'private'" class="ph ph-lock-simple text-base-content/50" aria-label="Private" data-title-tip="Private"></i>
      </button>`;
    const ACCOUNT_OBSERVED = 'environment/account-skills.csv';
    // The locators, in the order the comparison runs: what should be there,
    // what is, the script that compares them, where the answer is kept.
    const OUTPOST_PARTS = [
      ['declared', 'Declared', 'ph-file-text'], ['observed', 'Observed', 'ph-eye'],
      ['check', 'Check compares the two', 'ph-check-circle'], ['record', 'Record', 'ph-notebook'],
    ];
    const OUTPOST_COLS = '@4xl:grid-cols-[14rem_11rem_minmax(0,1fr)_11rem_13rem]';
    const ARRIVES = [[/^by hand/, 'ph-clipboard-text'], [/^by pull/, 'ph-download-simple'], [/^by upload/, 'ph-upload-simple'], [/^by a link/, 'ph-link']];

    return {
      init() { this.partOpened('reach', this); },
      // The account outpost's observation is private, so it waits for the token.
      tokenReads() { if (this.outpostsReg) { this.loadOutpostReadings(); return this.loadAccountObserved(); } },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'outposts':
            P.push(this.loadOutposts()); break;
          case 'reach':
            P.push(this.loadReach()); break;
          case 'distribution':
            P.push(this.loadSkillsReg()); break;   // a skill's row reads its description there
        }
        return Promise.all(P);
      },

      tabSources({ add, config }) {
        switch (this.mapTab) {
          case 'reach':
            add(SET_MANIFEST); add(OUTPOSTS_MANIFEST); config(); break;
          case 'distribution':
            add(SET_MANIFEST); add('docs/CONSTELLATION.md', 'Reference'); add('docs/MARKETPLACE.md', 'Installation'); break;
          case 'outposts':
            add(OUTPOSTS_MANIFEST); add(ACCOUNT_SKILLS_MANIFEST, 'Declarations'); add(OUTPOSTS_DOC, 'Reference'); add(ACCOUNT_OBSERVED, 'Observations', 'Private account observation', this.registry()); break;
        }
      },

      template: `
          <!-- ── Estate › Routes: what the hub sends, and which repository takes it ── -->
          <!-- Drawn from docs/portable.csv, counted by its use column, and the
               alignment record in the crawled config cache, which says which
               repositories enable a hub plugin. No other route has a recorded
               taker, so no other route has a line past its own box. Outposts
               are in the tab of that name. -->
          <section x-show="mapTab==='reach'" x-effect="mapTab === 'reach' && reachUse && reachLayout && reachRepos && $nextTick(() => reachMeasure())">
            ${mapToolbar('', '', `<div class="join" role="radiogroup" aria-label="Version" data-reach-switch>
                <template x-for="k in ['a', 'b']" :key="k">
                  <button type="button" role="radio" :aria-checked="reachLayout === k ? 'true' : 'false'" @click="setReachLayout(k)"
                          class="btn btn-sm join-item" :class="reachLayout === k && 'btn-primary'" x-text="'Version ' + k.toUpperCase()"></button>
                </template>
              </div>`)}
            <div x-show="reachLoading && !reachRepos" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="reachRepos" class="@container" data-at="diagram-map-reach-routes">
              <!-- Version A: hub, routes and repositories as one drawing, the picked route's files beside it. -->
              <div x-show="reachLayout === 'a'" class="grid grid-cols-1 @7xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
                <div x-ref="reach" data-pattern="figure" data-reach data-diagram="map-reach-routes"
                     x-init="window.ResizeObserver && new ResizeObserver(() => reachMeasure()).observe($el)"
                     class="relative grid grid-cols-1 gap-4 @3xl:gap-0 @3xl:items-center @3xl:grid-cols-[auto_minmax(2rem,1fr)_minmax(14rem,19rem)_minmax(3rem,2fr)_minmax(12rem,17rem)]">
                  <svg class="absolute inset-0 w-full h-full overflow-visible pointer-events-none" aria-hidden="true" x-html="reachSvg"></svg>
                  <div class="relative @3xl:col-start-1 justify-self-start">
                    <template x-for="r in reachRepos?.filter(r => r.hub) || []" :key="r.repo">
                      <button type="button" class="flex items-center gap-2 px-3 py-2 rounded-box bg-base-100 border-2 border-base-content/40 cursor-pointer hover:border-primary"
                              data-reach-hub data-reach-tip :aria-expanded="reachTipIs('repo', r.repo)"
                              @click="toggleReachTip('repo', r.repo, $el)" @mouseenter="hoverReachTip('repo', r.repo, $el)" @mouseleave="leaveReachTip()">
                        <i class="ph text-xl text-primary" :class="r.icon || 'ph-git-branch'"></i>
                        <span class="text-lg font-semibold" x-text="r.name"></span>
                      </button>
                    </template>
                  </div>
                  <div class="relative @3xl:col-start-3 flex flex-col gap-3" data-part="list">
                    <template x-for="rt in reachRoutes" :key="rt.use">${ROUTE_CARD}</template>
                  </div>
                  <div class="relative @3xl:col-start-5 flex flex-col gap-4">
                    <template x-for="g in reachTakes" :key="g.k">
                      <div class="flex flex-col gap-1.5">
                        <h3 class="text-base font-semibold" x-text="g.label + ' · ' + g.rows.length"></h3>
                        <template x-for="r in g.rows" :key="r.repo">${REPO_BOX}</template>
                      </div>
                    </template>
                  </div>
                </div>
                <div class="min-w-0 rounded-box border border-primary p-4 scroll-mt-16" data-part="detail" x-html="reachFilesHtml" @click="reachFilesTap($event)"></div>
              </div>
              <!-- Version B: repositories down, routes across, a check where a repository is recorded as taking one. -->
              <div x-show="reachLayout === 'b'">
                <div class="grid grid-cols-1 gap-3 @5xl:grid-cols-[minmax(13rem,1fr)_repeat(var(--routes),minmax(0,1fr))]" :style="'--routes:' + reachRoutes.length">
                  <span class="hidden @5xl:block"></span>
                  <template x-for="rt in reachRoutes" :key="rt.use">${ROUTE_CARD}</template>
                  <div class="@5xl:col-span-2 flex flex-col" data-part="list">
                    <template x-for="r in reachTakes.flatMap(g => g.rows)" :key="r.repo">
                      <div class="grid grid-cols-[minmax(0,1fr)_7rem] @5xl:grid-cols-2 gap-3 items-center border-b border-base-300/70 py-1" data-part="item">
                        ${REPO_BOX}
                        <span class="flex justify-center items-center gap-1.5 text-base"><i class="ph-bold" :class="reachTook(r) ? 'ph-check text-primary text-xl' : r.align ? 'ph-minus text-base-content/40' : 'ph-question text-base-content/40'"></i><span class="@5xl:sr-only" x-text="reachTook(r) ? 'Plugin' : r.align ? 'No plugin' : 'No record'"></span></span>
                      </div>
                    </template>
                  </div>
                  <div class="@5xl:[grid-column:3/-1] self-start min-w-0"><div class="min-w-0 rounded-box border border-primary p-4 scroll-mt-16" data-part="detail" x-html="reachFilesHtml" @click="reachFilesTap($event)"></div></div>
                </div>
              </div>
            </div>
            <!-- z-[60], under the swipe deck's z-[70]: a file opened from the
                 panel covers it, and closing the deck finds it still pinned. -->
            <!-- The node panel-tip: what a node holds, read in place, so the
                 diagram stays in view. Hover opens it where the pointer is
                 fine; a click pins it, and on touch every tap does.
                 kits/panel-tip.js owns the way out. A file row opens the
                 swipe deck at that file; leaving the diagram is the quiet
                 link at the panel's foot, never the default. -->
            <div x-ref="reachTip" x-show="reachTip" role="dialog" :aria-label="reachTipBody?.title || 'Node'"
                 @mouseenter="clearTimeout(_reachTipT)" @mouseleave="leaveReachTip()"
                 class="fixed z-[60] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 max-h-[min(70vh,32rem)] overflow-y-auto"
                 :style="reachTip ? 'left:' + reachTip.x + 'px;top:' + reachTip.y + 'px;width:' + reachTip.w + 'px' + (reachTip.maxH ? ';max-height:' + reachTip.maxH + 'px' : '') : ''">
              <div x-html="reachTipClose"></div>
              <template x-if="reachTipBody">
                <div class="flex flex-col gap-3">
                  <!-- One header for every kind: what it is, then its ways out,
                       at the top rather than in a footer. -->
                  <div class="flex items-center gap-2 min-w-0">
                    <i class="ph text-xl shrink-0" :class="reachTipBody.icon + (reachTipBody.kind === 'repo' ? ' text-primary' : ' text-base-content/60')"></i>
                    <span class="text-base font-semibold truncate" :class="reachTipBody.kind === 'repo' && 'font-mono'" x-text="reachTipBody.title"></span>
                    <span x-show="reachTipBody.badge" class="font-mono text-xs text-base-content/50 shrink-0" x-text="reachTipBody.badge"></span>
                    <div class="grow"></div>
                    <template x-for="l in reachTipBody.links" :key="l.label">
                      <a :href="l.href || null" :target="l.href ? '_blank' : null" rel="noopener" :aria-label="l.label"
                         @click="l.go && ($event.preventDefault(), closeReachTip(), l.go())"
                         class="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md cursor-pointer text-base-content/50 hover:text-primary hover:bg-base-200">
                        <i class="ph text-base" :class="l.icon"></i><span x-show="l.text" class="text-sm" x-text="l.text"></span></a>
                    </template>
                  </div>

                  <!-- A repository: the Repos card's grammar. Its one-line note,
                       the alignment verdict and its checks as chips, and one row
                       of icon counts. -->
                  <template x-if="reachTipBody.kind === 'repo'">
                    <div class="flex flex-col gap-2.5">
                      <p x-show="reachTipBody.note" class="text-base text-base-content/80" x-text="reachTipBody.note"></p>
                      <div x-show="reachTipBody.verdict || reachTipBody.checks.length" class="flex flex-wrap items-center gap-1.5">
                        <span x-show="reachTipBody.verdict" class="badge badge-sm" :class="reachTipBody.verdict === 'aligned' || reachTipBody.verdict === 'source' ? 'badge-success' : 'badge-warning'" x-text="reachTipBody.verdict"></span>
                        <template x-for="c in reachTipBody.checks" :key="c.label">
                          <span class="badge badge-sm gap-1" :class="c.on ? 'badge-outline' : 'badge-ghost text-base-content/40'">
                            <i class="ph text-xs" :class="c.on ? 'ph-check' : 'ph-x'"></i><span x-text="c.label"></span></span>
                        </template>
                      </div>
                      <code x-show="reachTipBody.install" class="self-start font-mono text-xs bg-base-200 rounded px-2 py-1" x-text="reachTipBody.install"></code>
                      <div x-show="reachTipBody.facts.length" class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-base-content/60">
                        <template x-for="f in reachTipBody.facts" :key="f.icon">
                          <span class="inline-flex items-center gap-1.5"><i class="ph text-base" :class="f.icon"></i><span x-text="f.text"></span></span>
                        </template>
                      </div>
                    </div>
                  </template>

                </div>
              </template>
            </div>
            <div x-show="reachErr" class="mt-4 text-base text-error font-mono" x-text="reachErr"></div>
          </section>
          <!-- ── Distribution ────────────────────────────────────────────── -->
          <section x-show="mapTab==='distribution'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass opacity-40"></i>
                <input type="search" class="grow"
                       placeholder="Artifacts by title, path or command"
                       data-find-input x-model="setQ" data-find-noun="artifact" :data-find-count="setTally.shown">
              </label>
              ${tally('artifact', 'setTally.shown', 'setTally.total', true)}
              <button type="button" x-show="setUse || setKind" @click="setUse = setKind = ''" aria-label="Show every artifact"
                      class="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-primary text-primary text-sm">
                <span x-text="setPicked"></span><i class="ph ph-x" aria-hidden="true"></i></button>`)}

            <!-- This is a delivery crosswalk, not a fourth inventory: the
                 owning tabs carry the canonical descriptions and controls. -->

            <div class="flex flex-wrap items-center gap-1.5 mb-2" role="group" aria-label="Artifact type">
              <template x-for="k in setKinds" :key="k.key">
                <button type="button" class="${mapChip}" :class="setKind === k.key ? '${mapChipOn}' : '${mapChipOff}'"
                        :aria-pressed="setKind === k.key" @click="setKind = setKind === k.key ? '' : k.key">
                  <span class="inline-block size-2.5 rounded-sm" :class="SET_KIND_TONE[k.key]" aria-hidden="true"></span>
                  <span x-text="k.label"></span><span class="tabular-nums opacity-70" x-text="k.n"></span></button>
              </template>
            </div>
            <div class="mb-6" data-at="diagram-map-distribution-routes">${treeOpener('map-distribution-routes', 'setRoutesHtml', 'setRoutesTap')}</div>
            <div x-show="setLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>

            <!-- Container widths, not viewport ones: this grid has to answer to
                 the pane it is in, which the dock can make 416px wide while the
                 window stays 1440. See the @container note on <main>. -->
            <!-- Declared a List with named parts (data/ui-units/codebook.md,
                 "Declaring a pattern in markup"); nothing at runtime reads the
                 attributes. Each delivery route's heading is a group; the
                 sentence under it glosses the group, not an item. -->
            <div class="flex flex-col gap-6" data-pattern="list" data-part="list">
              <template x-for="sec in setSections" :key="sec.key">
                <div>
                  <div class="flex items-baseline gap-2 flex-wrap mb-1 pb-1 border-b border-base-300/70 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                    <h3 class="text-base font-semibold" x-text="sec.label"></h3>
                    <span class="text-sm tabular-nums text-base-content/60" data-part="meta" x-text="sec.items.length"></span>
                    <p class="text-sm text-base-content/60 @max-2xl:basis-full" data-part="summary" x-text="sec.gloss"></p>
                  </div>
                  <div class="grid grid-cols-1 gap-x-8 @3xl:grid-cols-2 @5xl:grid-cols-3">
                    <template x-for="it in sec.items" :key="it.path">
                      <div class="flex items-start gap-2.5 px-2 py-1.5 min-w-0 rounded-lg hover:bg-base-200/60" data-part="item">
                        <i class="ph mt-1 text-base-content/60 shrink-0" data-part="meta" :class="kindIcon(it)" role="img"
                           :aria-label="kindLabel(it)" :data-title-tip="kindLabel(it)"></i>
                        <div class="min-w-0 flex-1">
                          <button type="button" class="block max-w-full text-base font-medium hover:text-primary text-left break-words"
                                  @click="openItem(it)" data-part="title" :data-title-tip="[it.command, it.path].filter(Boolean).join(' · ')" x-text="it.title"></button>
                          <p class="text-sm text-base-content/60 line-clamp-2" data-part="summary" x-show="setBlurb(it)" x-text="setBlurb(it)"></p>
                        </div>
                        <!-- Always drawn: a control that appears on hover has
                             no touch equivalent, and the peek behind this one
                             went unnoticed (reported 2026-08-20). -->
                        <a :href="itemGh(it)" :data-peek="it.kind === 'dir' ? null : peek(it.path)"
                           target="_blank" rel="noopener" data-title-tip="Open on GitHub" aria-label="Open on GitHub" data-part="actions"
                           class="shrink-0 mt-0.5 text-base-content/50 hover:text-primary"><i class="ph ph-github-logo"></i></a>
                        <button type="button" @click="openSetOwner(it)" data-part="links" class="shrink-0 mt-0.5 text-base-content/50 hover:text-primary cursor-pointer"
                                :aria-label="'Go to it in ' + setOwner(it).label" :data-title-tip="'Go to it in ' + setOwner(it).label"><i class="ph ph-arrow-right"></i></button>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
            </div>
            <p x-show="manifest && !setTally.shown" class="text-base text-base-content/50 py-6">
              No distribution entries match this search.</p>
            <div x-show="setErr" class="text-base text-error font-mono" x-text="setErr"></div>
          </section>
          <!-- ── Outposts: estate material held where no commit reaches ─────
               One row per row of docs/outposts.csv, in shared columns. The
               account row adds the last observation a session wrote
               (web-tools-private environment/account-skills.csv), grouped so
               what needs a step in the app comes first. The live check is the
               session-start hook; this is only as current as its date. -->
          <section x-show="mapTab==='outposts'">
            ${mapToolbar(``)}

            <div x-show="outpostsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="outpostsErr" class="text-base text-error font-mono" x-text="outpostsErr"></div>
            <template x-if="outpostsReg">
              <!-- Declared a List with named parts (data/ui-units/codebook.md,
                   "Declaring a pattern in markup"); nothing at runtime reads the
                   attributes. One set of columns for every outpost, so each part
                   is compared down the page; a phone stacks them. -->
              <div class="flex flex-col" data-pattern="list" data-part="list">
                <div class="hidden @4xl:grid ${OUTPOST_COLS} gap-x-6 pb-1 text-sm text-base-content/60 border-b border-base-300" aria-hidden="true">
                  <span>Outpost</span><span>Last reading</span><span>Declared, observed and the check</span><span>How files arrive</span><span>When it is behind</span>
                </div>
                <template x-for="o in outpostsReg.outposts" :key="o.id">
                  <div class="py-4 border-b border-base-300 min-w-0" data-part="item">
                    <div class="grid grid-cols-1 ${OUTPOST_COLS} gap-x-6 gap-y-3">
                      <div class="min-w-0">
                        <div class="flex items-center gap-2">
                          <span x-show="outpostMark(o)" class="inline-block size-5 shrink-0 bg-current text-base-content/70 [mask:var(--mark)_center/contain_no-repeat]"
                                :style="markStyle(outpostMark(o))" aria-hidden="true"></span>
                          <i x-show="!outpostMark(o)" class="ph ph-flag-pennant text-lg text-base-content/50"></i>
                          <span class="text-base font-semibold" data-part="title" x-text="o.title"></span>
                          <a x-blob="outpostPart(o.doc).addr" class="ml-auto @4xl:ml-0 text-base-content/50 hover:text-primary" data-part="links"
                             :data-title-tip="'The document that owns this outpost: ' + outpostPart(o.doc).text">
                            <i class="ph ph-book-open"></i></a>
                        </div>
                        <p class="text-sm text-base-content/70 mt-1" data-part="summary" x-text="o.gloss"></p>
                        <template x-for="w in [outpostOwner(o)].filter(Boolean)" :key="w.href">
                          <a :href="w.href" data-part="links" data-outpost-owner :data-title-tip="w.tip"
                             class="inline-flex items-center gap-1.5 mt-1.5 rounded-full border border-base-300 pl-1.5 pr-2.5 py-0.5 text-sm hover:border-primary hover:text-primary">
                            <img x-show="w.img" :src="w.img" alt="" class="block size-4 shrink-0">
                            <i x-show="!w.img" class="ph ph-folder-simple text-base"></i>
                            <span x-text="w.name"></span><i class="ph ph-arrow-right text-xs" aria-hidden="true"></i></a>
                        </template>
                      </div>
                      <div class="min-w-0" data-part="meta">
                        <div class="flex items-start gap-1.5"><i class="text-lg shrink-0" :class="outpostState(o).icon" aria-hidden="true"></i>
                          <span class="text-base" x-text="outpostState(o).words"></span></div>
                        <div class="text-sm text-base-content/70" x-text="outpostState(o).read" :data-title-tip="outpostState(o).on || null"></div>
                        <div class="flex items-start gap-1.5 mt-1 text-sm text-base-content/60">
                          <i class="ph mt-0.5" :class="o.reports === 'outpost' ? 'ph-broadcast' : 'ph-hand'" aria-hidden="true"></i>
                          <span x-text="(o.reports === 'outpost' ? 'reports itself ' : 'you report ') + o.cadence"></span></div>
                      </div>
                      <!-- The relation the Routes tab's outpost panel draws. -->
                      <div class="grid grid-cols-2 gap-1.5 content-start min-w-0" data-part="body">
                        <template x-for="p in outpostParts(o)" :key="p.k">
                          <div class="rounded-lg border border-base-300 px-2.5 py-1.5 min-w-0" :class="p.wide && 'col-span-2 bg-base-200/40'">
                            <div class="flex items-center gap-1 text-xs text-base-content/60"><i class="ph" :class="p.icon" aria-hidden="true"></i><span x-text="p.label"></span></div>
                            <a x-show="p.addr" x-blob="p.addr" class="font-mono text-sm break-words text-primary hover:underline" x-text="p.text"></a>
                            <a x-show="p.href" :href="p.href" target="_blank" rel="noopener"
                               class="font-mono text-sm break-words text-primary hover:underline" x-text="p.text"></a>
                            <span x-show="!p.addr && !p.href" class="text-sm break-words" :class="p.code && 'font-mono'" x-text="p.text"></span>
                          </div>
                        </template>
                      </div>
                      <div class="min-w-0" data-part="meta">
                        <div class="@4xl:hidden text-xs text-base-content/60">How files arrive</div>
                        <div class="flex items-center gap-1.5 text-base"><i class="ph text-lg" :class="outpostArrival(o).icon" aria-hidden="true"></i><span x-text="outpostArrival(o).lead"></span></div>
                        <p class="text-sm text-base-content/70" x-show="outpostArrival(o).rest" x-text="outpostArrival(o).rest"></p>
                      </div>
                      <div class="min-w-0" data-part="actions">
                        <div class="@4xl:hidden text-xs text-base-content/60">When it is behind</div>
                        <a x-show="outpostOwner(o)?.outpost" :href="outpostOwner(o)?.href" class="text-base text-primary hover:underline"><span x-text="o.upkeep"></span> <i class="ph ph-arrow-right" aria-hidden="true"></i></a>
                        <span x-show="!outpostOwner(o)?.outpost" class="text-base" x-text="o.upkeep"></span>
                      </div>
                    </div>
                    <template x-if="o.id === 'account-skills' && accountObs && accountObs.length">
                      <div class="mt-3 flex flex-col gap-2" data-part="body">
                        <template x-for="g in accountGroups" :key="g.key">
                          <div x-data="{ open: g.key === 'attention' }">
                            <button type="button" @click="open = !open" :aria-expanded="open" class="flex items-center gap-1.5 text-base cursor-pointer hover:text-primary">
                              <i :class="g.icon" class="text-lg" aria-hidden="true"></i>
                              <span x-text="g.rows.length + ' ' + g.label"></span><i class="ph" :class="open ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i></button>
                            <template x-if="open">
                              <div class="mt-1 grid grid-cols-1 @4xl:grid-cols-2 gap-x-8">
                                <template x-for="r in g.rows" :key="r.name">
                                  <div class="flex items-baseline gap-x-3 gap-y-0.5 flex-wrap px-2 py-1 rounded-lg hover:bg-base-200/60 min-w-0">
                                    <span class="font-mono text-base break-words" x-text="r.name"></span>
                                    <span class="text-base text-base-content/80" x-text="r.label"></span>
                                    <span class="text-sm text-base-content/60" x-text="[r.detail, r.source, r.note].filter(Boolean).join(' · ')"></span>
                                  </div>
                                </template>
                              </div>
                            </template>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
            </template>
          </section>
      `,

      setQ: '',
      // The route a Reach edge opened Distribution on; '' shows every route.
      setUse: '',
      setKind: '',   // one artifact type, by its pill or a bar's segment
      reachRepos: null, reachLoading: false, reachErr: '',
      reachPaths: [],
      reachLayout: askedLayout(),
      reachUse: 'plugin',      // the route whose files are shown, a use value
      reachTip: null, reachTipClose: '', _reachTipT: null, _reachTipWired: false,
      setHit(it){
        if (this.setUse && it.use !== this.setUse) return false;
        if (this.setKind && it.kind !== this.setKind) return false;
        const q = this.setQ.trim().toLowerCase();
        if (!q) return true;
        return [it.title, it.path, it.command, this.setRole(it)]
          .some(v => String(v || '').toLowerCase().includes(q));
      },
      get setRows(){ return (this.manifest?.items || []).filter(it => this.setHit(it)); },
      get setSections(){
        const items = this.manifest?.items || [];
        const visible = this.setRows;
        return this.setRouteDefs
          .map(d => ({ ...d,
            total: items.filter(i => i.use === d.key).length,
            items: visible.filter(i => i.use === d.key),
          }))
          .filter(s => s.total && (!(this.setQ.trim() || this.setUse || this.setKind) || s.items.length));
      },
      // One label and gloss per use value, read by Distribution's groups and
      // by the Routes panel for a route.
      get setRouteDefs(){
        return [
          { key: 'plugin', label: 'Plugin package',
            gloss: 'Copied with the installed plugin. A skill is typed as /portable:<name>.' },
          { key: 'live', label: 'Fetched live',
            gloss: 'Read from the hub when the convention is needed.' },
          { key: 'adopt', label: 'Adopt once',
            gloss: 'Fetched into the receiving repository, which then owns its copy.' },
          { key: 'reference', label: 'Reference',
            gloss: 'Consulted as shared background rather than copied.' },
          { key: 'on-demand', label: 'On demand',
            gloss: 'Fetched only when a task calls for it.' },
        ];
      },
      get setTally(){
        return { shown: this.setRows.length, total: (this.manifest?.items || []).length };
      },

      // ── Reach: the routes diagram ────────────────────────────────────────
      // A route is a portable.csv use value with its rows counted by kind,
      // largest first. The plugin route alone has recorded takers: the config
      // cache's alignment record says which repositories enable a hub plugin.
      get reachRoutes(){
        const by = {};
        for (const it of this.manifest?.items || []) if (it.use) (by[it.use] ||= []).push(it);
        const took = (this.reachRepos || []).filter(r => this.reachTook(r)).length;
        return Object.entries(by).map(([use, rows]) => ({ use, n: rows.length,
          label: this.setRouteDefs.find(d => d.key === use)?.label || use,
          takers: use === 'plugin' ? took : 0,
          kinds: this.reachKinds(rows).map(g => ({ ...g, text: g.rows.length + ' ' + (g.rows.length === 1 ? g.kind : g.kind === 'directory' ? 'directories' : g.kind + 's') })),
        })).sort((a, b) => b.n - a.n || a.use.localeCompare(b.use));
      },
      reachKinds(rows){
        const by = {};
        for (const it of rows) (by[it.kind] ||= { kind: this.kindLabel(it).toLowerCase(), icon: this.kindIcon(it), rows: [] }).rows.push(it);
        return Object.values(by).sort((a, b) => b.rows.length - a.rows.length);
      },
      reachTook(r){ return !r.hub && !!(r.align?.plugins || []).length; },
      get reachTakes(){
        const set = (this.reachRepos || []).filter(r => !r.hub);
        return [
          { k: 'yes', label: 'Plugin enabled', rows: set.filter(r => this.reachTook(r)) },
          { k: 'no', label: 'Plugin not enabled', rows: set.filter(r => r.align && !this.reachTook(r)) },
          { k: 'none', label: 'No record', rows: set.filter(r => !r.align) },
        ].filter(g => g.rows.length);
      },
      setReachLayout(k){
        this.reachLayout = k;
        const u = new URL(location.href);
        u.searchParams.set('reachLayout', k);
        try { history.replaceState(history.state, '', u); } catch {}
      },
      // The picked route's files are beside the drawing, or under it on one
      // column, where a pick goes to them.
      pickReach(use){
        this.reachUse = use;
        this.$nextTick(() => {
          const d = [...this.$root.querySelectorAll('[data-at="diagram-map-reach-routes"] [data-part="detail"]')].find(e => e.offsetWidth);
          if (d && d.getBoundingClientRect().top > innerHeight * 0.8) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      },
      get reachFilesHtml(){
        const rt = this.reachRoutes.find(x => x.use === this.reachUse), def = this.setRouteDefs.find(d => d.key === this.reachUse);
        if (!rt) return '';
        return `<div class="flex flex-col gap-4 text-base"><div class="flex items-start gap-3"><div class="grow min-w-0"><h3 class="text-xl font-semibold">${esc(rt.label)}</h3><p>${esc(def?.gloss || '')}</p></div>`
          + `<button type="button" class="btn btn-sm shrink-0" data-reach-dist>Open in Distribution</button></div>`
          + rt.kinds.map(g => `<div class="flex flex-col gap-1.5"><div class="flex items-center gap-1.5 font-semibold"><i class="ph text-lg ${g.icon}" aria-hidden="true"></i>${esc(g.text)}</div>`
            + `<div class="flex flex-wrap gap-1.5">${g.rows.map(it => `<button type="button" class="btn btn-sm btn-soft font-normal text-base h-auto py-0.5" data-reach-file="${esc(it.path)}">${esc(it.title || it.path)}</button>`).join('')}</div></div>`).join('') + '</div>';
      },
      reachFilesTap(e){
        if (e.target.closest('[data-reach-dist]')) return this.openRoute(this.reachUse);
        const f = e.target.closest('[data-reach-file]');
        const it = f && (this.manifest?.items || []).find(x => x.use === this.reachUse && x.path === f.dataset.reachFile);
        if (it) this.openReachRow(it);
      },
      // An outpost is joined to the repository its `declared` locator names.
      get reachOutposts(){
        return (this.outpostsReg?.outposts || []).map(o => ({
          id: o.id, title: o.title, from: String(o.declared || '').split(':')[0], declared: o.declared }));
      },
      openRoute(use){
        this.setUse = use;
        this.setKind = '';
        this.setQ = '';
        this.setTab('distribution');
      },
      // Nodes: the hub's own manifest; with a token, every estate repository
      // in the crawled config cache (the source the Data tab reads); and any
      // repository an outpost names that neither supplies, drawn as named but
      // not read. Visibility is GitHub's: the account list with a token, else
      // one anonymous /repos read, which answers only for a public repository.
      async loadReach(){
        if (!this.manifest) this.loadManifest();
        if (this.reachRepos || this.reachLoading) return;
        this.reachLoading = true;
        this.reachErr = '';
        const token = window.TOKEN, hubRepo = this.hub();
        const configs = new Map(), aligns = new Map();
        try {
          try {
            const hub = new window.GH({ token, repo: hubRepo, ref: useRef() });
            configs.set(hubRepo, JSON.parse((await hub.get('.web-tools.json')).text));
          } catch (e) { configs.set(hubRepo, null); this.reachErr = 'Hub declaration unavailable: ' + (e?.message || e); }
          if (this.hasToken()) {
            try {
              const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
              const reg = new window.GH({ token, repo: this.registry(), ref: 'main' });
              const cache = JSON.parse((await reg.get(path)).text);
              for (const [repo, entry] of Object.entries(cache?.repos || {}))
                if (repo !== hubRepo && entry?.config?.estate === true) {
                  configs.set(repo, entry.config);
                  if (entry.align) aligns.set(repo, entry.align);
                }
            } catch (e) { this.reachErr = 'Estate declarations unavailable: ' + (e?.message || e); }
          }
          const repos = [...configs].map(([repo, c]) => ({
            repo, name: repo.split('/')[1], hub: repo === hubRepo, read: !!c,
            icon: /^ph-/.test(c?.icon || '') ? c.icon : '', order: c?.order ?? 999, vis: 'unknown',
            conf: c || null, align: aligns.get(repo) || null, pushed: '' }));
          // loadOutposts returns at once while another call is in flight, so
          // wait for the registry itself rather than for this call.
          await this.loadOutposts();
          for (let i = 0; this.outpostsLoading && i < 100; i++) await new Promise(r => setTimeout(r, 50));
          for (const o of this.reachOutposts)
            if (o.from && !repos.some(r => r.repo === o.from))
              repos.push({ repo: o.from, name: o.from.split('/')[1], hub: false, read: false,
                           icon: '', order: 1000, vis: 'unknown', conf: null, align: null, pushed: '' });
          this.reachRepos = repos.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
          // Drawn first, styled second: a visibility read never holds the diagram.
          this.reachVisibility().catch(() => {});
        } catch (e) {
          this.reachErr = 'Routes load failed: ' + (e?.message || e);
        } finally { this.reachLoading = false; }
        this.$nextTick(() => this.reachMeasure());
      },
      // ── The node panel-tip ───────────────────────────────────────────────
      // Same contract as session-brief's branch panel-tip: hover opens it
      // where the pointer is fine, a click or tap pins it, and
      // kits/panel-tip.js closes it on Escape and a press outside.
      reachTipIs(kind, key){ return !!(this.reachTip && this.reachTip.kind === kind && this.reachTip.key === key); },
      async wireReachTip(){
        if (this._reachTipWired) return;
        this._reachTipWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (!window.PanelTip || !this.$refs.reachTip) return;
        window.PanelTip.wire(this.$refs.reachTip, { onClose: () => this.closeReachTip(), except: ['[data-reach-tip]', '.sd-overlay'], stale: false });
        const gone = () => { if (this.reachTip && !this.reachTip.pinned) this.closeReachTip(); };
        window.addEventListener('scroll', gone, { passive: true });
        window.addEventListener('resize', () => this.reachTip && this.closeReachTip());
      },
      // `under` keeps the panel beneath its anchor, shortened to the room left
      // on screen and scrolling inside, where it would otherwise move above
      // the anchor: the compact figure's panel must not cover the figure.
      showReachTip(kind, key, el, pinned, under = false){
        const r = el.getBoundingClientRect();
        const w = Math.min(innerWidth >= 768 ? 440 : 360, innerWidth - 16);
        this.reachTipClose = window.PanelTip ? window.PanelTip.closeHTML(pinned) : '';
        this.reachTip = { kind, key, pinned, w, x: Math.max(8, Math.min(r.left, innerWidth - w - 8)), y: r.bottom + 6,
                          maxH: under ? Math.max(160, innerHeight - 8 - (r.bottom + 6)) : 0 };
        this.$nextTick(() => {
          const t = this.$refs.reachTip;
          if (!t || !this.reachTip || under) return;
          const h = t.offsetHeight;
          if (r.bottom + 6 + h > innerHeight - 8) this.reachTip.y = Math.max(8, r.top - 6 - h >= 8 ? r.top - 6 - h : innerHeight - 8 - h);
        });
      },
      async toggleReachTip(kind, key, el, under = false){
        clearTimeout(this._reachTipT);
        await this.wireReachTip();
        if (this.reachTipIs(kind, key) && this.reachTip.pinned) return this.closeReachTip();
        this.showReachTip(kind, key, el, true, under);
      },
      hoverReachTip(kind, key, el){
        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.reachTip?.pinned) return;
        clearTimeout(this._reachTipT);
        this._reachTipT = setTimeout(async () => { await this.wireReachTip(); this.showReachTip(kind, key, el, false); }, 160);
      },
      leaveReachTip(){
        clearTimeout(this._reachTipT);
        if (!this.reachTip || this.reachTip.pinned) return;
        this._reachTipT = setTimeout(() => this.closeReachTip(), 240);
      },
      closeReachTip(){ clearTimeout(this._reachTipT); this.reachTip = null; },
      // What a repository's panel shows: its manifest and alignment record.
      get reachTipBody(){
        const t = this.reachTip;
        if (!t) return null;
        const items = this.manifest?.items || [];
        const n = (k, x) => x + ' ' + k + (x === 1 ? '' : 's');
        const r = (this.reachRepos || []).find(x => x.repo === t.key) || {};
        const c = r.conf || {}, a = r.align;
        const projects = (c.projects || []).length;
        const views = (c.pages || []).filter(p => p?.appView).length;
        const outposts = this.reachOutposts.filter(o => o.from === r.repo).length;
        // The Repos card's checks, from the same alignment record. The hub
        // is the source, so it shows its role rather than grading itself.
        const checks = r.hub ? [] : !a ? [] : [
          { label: 'marketplace', on: !!a.marketplace },
          { label: (a.plugins || []).length ? a.plugins.join(', ') : 'plugin', on: !!(a.plugins || []).length },
          { label: 'conventions', on: !!a.conventionsWired },
        ];
        const facts = [
          r.pushed && { icon: 'ph-clock', text: this.agoOf(r.pushed) },
          views && { icon: 'ph-app-window', text: n('view', views) },
          projects && { icon: 'ph-kanban', text: n('project', projects) },
          outposts && { icon: 'ph-flag-pennant', text: n('outpost', outposts) },
          r.hub && items.length && { icon: 'ph-package', text: items.length + ' shipped' },
        ].filter(Boolean);
        return { kind: 'repo', icon: r.icon || 'ph-git-branch', title: r.name || t.key,
                 badge: r.read ? '' : 'not read', note: c.note || '',
                 verdict: r.hub ? 'source' : (a?.verdict || ''), checks,
                 install: r.hub ? '/plugin install portable@web-tools' : '', facts,
                 links: [{ label: 'Open on GitHub', icon: r.vis === 'private' ? 'ph-lock-simple' : 'ph-github-logo', href: window.RepoAddress.github.repo(t.key) }] };
      },
      // A row opens the swipe deck the Distribution tab uses, over the route's
      // files, at the one tapped; the panel stays pinned under it.
      openReachRow(it){
        if (it.kind === 'dir') return this.openItem(it);
        const files = (this.manifest?.items || []).filter(x => x.use === it.use && x.kind !== 'dir');
        return this.openFileDeck(files, files.findIndex(f => f.path === it.path), {
          icon: 'ph-graph', key: 'reach:' + it.use, context: 'Routes',
          label: (it2) => ({ title: it2.title || this.docTitle(it2), subtitle: this.setRole(it2), icon: this.kindIcon(it2) }),
        });
      },
      async reachVisibility(){
        const gh = new window.GH({ token: this.hasToken() ? window.TOKEN : '' });
        const acct = this.hasToken() ? await Promise.resolve().then(() => gh.repos()).catch(() => []) : [];
        const listed = new Map((Array.isArray(acct) ? acct : []).map(r => [r.full_name, r]));
        await Promise.all((this.reachRepos || []).map(async (n) => {
          const r = listed.get(n.repo) || await Promise.resolve().then(() => gh.req('/repos/' + n.repo)).catch(() => null);
          if (r) { n.vis = r.private ? 'private' : 'public'; n.pushed = r.pushed_at || ''; }
        }));
      },
      // Lines between boxes the grid already placed: the hub to each route, and
      // the plugin route to each repository recorded as enabling it. On one
      // column the boxes say it in words and no line is drawn.
      reachMeasure(){
        const root = this.$refs?.reach;
        if (!root || this.mapTab !== 'reach' || !root.offsetWidth) return;
        const b = root.getBoundingClientRect();
        const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
          return { l: r.left - b.left, r: r.right - b.left, cy: (r.top + r.bottom) / 2 - b.top }; };
        const hub = box(root.querySelector('[data-reach-hub]')), paths = [];
        const curve = (a, z) => { const m = (a.r + z.l) / 2; return `M${a.r} ${a.cy}C${m} ${a.cy} ${m} ${z.cy} ${z.l} ${z.cy}`; };
        for (const rt of this.reachRoutes) {
          const lab = box(root.querySelector('[data-reach-route="' + rt.use + '"]'));
          if (!hub || !lab || lab.l < hub.r) continue;
          const w = 1.5 + Math.sqrt(rt.n) * 0.6;
          paths.push({ route: rt.use, w, d: curve(hub, lab) });
          if (rt.takers) for (const r of this.reachRepos.filter(x => this.reachTook(x))) {
            const to = box(root.querySelector('[data-reach-repo="' + r.repo + '"]'));
            if (to) paths.push({ route: rt.use, w: Math.max(2, w * 0.6), d: curve(lab, to) });
          }
        }
        this.reachPaths = paths;
      },
      get reachSvg(){
        return this.reachPaths.map(p => `<path d="${p.d}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="${p.w}" class="${p.route === this.reachUse ? 'text-primary' : 'text-base-content/25'}"/>`).join('');
      },
      kindIcon(it){ return (KIND[it.kind] || KIND.doc).icon; },
      kindLabel(it){ return (KIND[it.kind] || KIND.doc).label; },
      // The manifest leaves a skill's role blank; its own description is read
      // from the skill roster, where the Skills tab reads it.
      setBlurb(it){
        return this.setRole(it) || (it.kind === 'skill' && (this.skillsReg || []).find(s => s.name === it.title)?.description) || '';
      },
      get setPicked(){
        return [this.setRouteDefs.find(d => d.key === this.setUse)?.label, this.setKind && KIND[this.setKind]?.label].filter(Boolean).join(', ');
      },
      // The types on the chosen route, or on all of them, in the order of
      // their counts over every route, so a pick moves no pill.
      get setKinds(){
        const n = {}, all = {};
        for (const i of this.manifest?.items || []) { all[i.kind] = (all[i.kind] || 0) + 1; if (!this.setUse || i.use === this.setUse) n[i.kind] = (n[i.kind] || 0) + 1; }
        if (this.setKind) n[this.setKind] ||= 0;
        return Object.entries(n).map(([key, c]) => ({ key, n: c, label: this.kindLabel({ kind: key }) })).sort((a, b) => all[b.key] - all[a.key]);
      },
      setOwner(it){
        // Which tab holds an item is one rule for the whole app, by path:
        // lib/kits/link-route.js's PLACES, which a dropped link to a document
        // also follows. A script shipped inside a plugin skill belongs to that
        // skill, not to the repository Automation inventory; the skill's
        // folder rides as `query`, so the cross-reference lands on the exact
        // plugin skill rather than merely opening the Skills tab.
        const at = window.LinkRoute?.place?.(it.path) || { tab: 'docs', label: 'Docs' };
        return at.tab === 'skills' ? { tab: 'skills', label: 'Skills', set: 'yours', query: at.value || '' }
          : { tab: at.tab, label: at.label };
      },
      async openSetOwner(it){
        const owner = this.setOwner(it);
        if (owner.tab === 'skills') {
          this.skillSet = owner.set;
          this.skillQ = owner.query;
          return this.setTab('skills');
        }
        if (owner.tab === 'agents') {
          this.agentSet = (this.agentsReg || []).find(a => a.path === it.path)?.team || 'critic';
          this.agentQ = String(it.path || '').split('/').pop().replace(/\.md$/, '');
          return this.setTab('agents');
        }
        if (owner.tab === 'docs') return window.__app?.goMapItem?.('docs', it.kind === 'doc' ? it.path : '');
        // Distributed tools under python/ are real repository automation and
        // land on their canonical Harness layer. Plugin-internal helpers were
        // returned above to the plugin skill that owns them.
        if (it.path.startsWith('python/')) this.harnessDir = 'python';
        this.harnessInvoke = '';
        return this.setTab('harness');
      },
      itemGh(it){
        return window.RepoAddress.github[it.kind === 'dir' ? 'tree' : 'blob'](this.hub(), useRef(), it.path);
      },
      // The distribution's readable rows, flattened in delivery order and
      // narrowed by the query, so the deck pages what is on screen rather than
      // the manifest's own row order. `dir` rows are not files and keep the
      // folder route: there is nothing for a slide to render.
      get setFiles(){
        return this.setSections.flatMap(s => s.items).filter(i => i.kind !== 'dir');
      },
      async openItem(it){
        if (it.kind === 'dir') {
          if (!window.__app) return;
          await window.__app.ensureBrowser(this.hub(), '');
          return window.__app.openFolder(it.path);
        }
        const files = this.setFiles;
        return this.openFileDeck(files, files.findIndex(f => f.path === it.path), {
          icon: 'ph-package', key: ['set', this.setUse, this.setKind, this.setQ.trim().toLowerCase()].join(':'), context: 'Distribution',
          // The manifest names each row and says what it is for, which is a
          // better handle than a filename: half this set is SKILL.md.
          label: (it2) => ({ title: it2.title || this.docTitle(it2), subtitle: this.setRole(it2),
                             icon: this.kindIcon(it2) }),
        });
      },
      // Every outpost wears the hub's drawn mark for its place; who it
      // belongs to is outpostOwner's link, so the two never share an icon.
      outpostMark(o){ return this.mapMark('outpost-' + o.id); },
      outpostProject(o){
        const [repo, file] = String(o.declared || '').split(':');
        return file ? window.__app?.repoProjects?.(repo)?.find(p => file.startsWith(p.path + '/')) || null : null;
      },
      // The owner is read from where the declared file lives: the project that
      // holds it, landing on its Outpost tab when it has one, else the file's
      // repository. An outpost declared in the hub itself gets no owner link.
      // A private repository's projects are known only with a token, so
      // without one the link names the repository.
      outpostOwner(o){
        const repo = String(o.declared || '').split(':')[0];
        const p = this.outpostProject(o);
        if (p) return { name: p.label, img: window.__app?.projectIconSrc?.(repo, p) || '', mark: '',
          outpost: !!p.powershellOutpost,
          href: this.workAppUrl({ repo, path: p.path }, 'project', p.powershellOutpost ? 'outpost' : ''),
          tip: 'The ' + p.label + ' project' + (p.powershellOutpost ? ', at its Outpost tab' : '') };
        if (!repo || repo === window.__app?.DEFAULT_REPO) return null;
        const name = repo.split('/').pop();
        return { name, img: this.repoMark(repo), mark: '', href: this.workAppUrl({ repo }, 'landing'),
          tip: 'The ' + name + ' repository' };
      },
      outpostsReg: null,
      outpostsLoading: false,
      outpostsErr: '',
      accountObs: null,
      outpostRead: {},   // outpost id -> the date of its newest dated record, '' for none
      accountObsErr: '',
      // Distribution (map-distribution-routes): a bar per delivery route, as
      // setRouteDefs labels the `use` values, split by the artifact's `kind`.
      // A route's name filters the list to the route and a segment to that
      // type on that route; tapping the same mark again clears it. What the
      // filter leaves out fades here.
      SET_KIND_TONE: { skill: 'bg-primary', script: 'bg-secondary', agent: 'bg-accent', doc: 'bg-info', dir: 'bg-neutral' },
      get setRoutesHtml(){
        const items = this.manifest?.items || [];
        if (!items.length) return '';
        const count = k => items.filter(i => i.kind === k).length;
        const kinds = [...new Set(items.map(i => i.kind))].sort((a, b) => count(b) - count(a));
        const off = (use, kind) => (this.setUse && use !== this.setUse) || (this.setKind && kind !== this.setKind) ? ' opacity-25' : '';
        const rows = this.setRouteDefs.map(d => { const hit = items.filter(i => i.use === d.key);
          return { key: d.key + '|', label: d.label, tip: d.gloss, total: hit.length,
            segs: kinds.map(k => ({ k, n: hit.filter(i => i.kind === k).length })).filter(g => g.n)
              .map(g => ({ key: d.key + '|' + g.k, n: g.n, tone: (this.SET_KIND_TONE[g.k] || 'bg-base-300') + off(d.key, g.k),
                           aria: d.label + ', ' + this.kindLabel({ kind: g.k }) + ', ' + g.n })) }; }).filter(r => r.total);
        return segBars({ rows, label: 'Artifacts by delivery route, split by type' });
      },
      setRoutesTap(e){
        const k = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (!k) return;
        const [use, kind] = k.split('|'), same = this.setUse === use && this.setKind === kind;
        this.setUse = same ? '' : use; this.setKind = same ? '' : kind;
      },
      // ── Kits ──────────────────────────────────────────────────────────────
      // ── Outposts ──────────────────────────────────────────────────────────
      async loadOutposts(){
        if (this.outpostsReg || this.outpostsLoading) return;
        this.outpostsLoading = true;
        this.outpostsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [o, d] = await Promise.all([gh.get(OUTPOSTS_MANIFEST), gh.get(ACCOUNT_SKILLS_MANIFEST)]);
          const outposts = window.Csv.rows(o.text);
          if (!outposts.length) throw new Error('no outpost rows');
          window.SourcePeek?.seed(this.peek(OUTPOSTS_MANIFEST), o.text);
          window.SourcePeek?.seed(this.peek(ACCOUNT_SKILLS_MANIFEST), d.text);
          this.outpostsReg = { outposts, declared: Object.fromEntries(window.Csv.rows(d.text).map(r => [r.name, r])) };
        } catch (e) {
          this.outpostsErr = 'Outposts registry load failed: ' + (e?.message || e);
        } finally { this.outpostsLoading = false; }
        this.loadAccountObserved();
        this.loadOutpostReadings();
      },
      async loadAccountObserved(){
        if (this.accountObs || !this.hasToken()) return;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: ctxPrivRef() });
          this.accountObs = window.Csv.rows((await reg.get(ACCOUNT_OBSERVED)).text);
        } catch (e) {
          this.accountObs = [];
          this.accountObsErr = ACCOUNT_OBSERVED + ' in ' + this.registry() + ' did not load: ' + (e?.message || e);
        }
      },
      // A part's value is a locator (owner/repo:path), a container path
      // (~/...), or words for an observation that arrives by hand. A folder
      // opens the tree; a file opens through the peek like every other tab.
      outpostPart(v){
        const m = String(v || '').match(/^([\w.-]+\/[\w.-]+):(.+)$/);
        if (!m) return { text: v, code: /^~\//.test(v || '') };
        const [, repo, path] = m;
        if (path.endsWith('/')) return { text: repo.split('/')[1] + ':' + path, href: window.RepoAddress.github.tree(repo, 'main', path) };
        const addr = repo === this.hub() ? this.peek(path) : (window.SourcePeek?.addr(repo, 'main', path) || null);
        return { text: (repo === this.hub() ? '' : repo.split('/')[1] + ':') + path, addr };
      },
      outpostParts(o){
        const same = o.record === o.observed;
        return OUTPOST_PARTS.filter(([k]) => o[k] && !(k === 'record' && same)).map(([k, label, icon]) =>
          ({ k, icon, label: k === 'observed' && same ? 'Observed, and the record' : label, wide: k === 'check' || k === 'record', ...this.outpostPart(o[k]) }));
      },
      // How material gets there: the registry's sentence opens with the way.
      outpostArrival(o){
        const v = String(o.outpost_protocol || ''), m = v.match(/^([^:,]+)[:,]\s*(.*)$/s);
        return { icon: ARRIVES.find(([re]) => re.test(v))?.[1] || 'ph-arrows-left-right', lead: m ? m[1] : v, rest: m ? m[2] : '' };
      },
      // The state mark is the shared one (kits/sync-status.js). Only the
      // account's record says how a comparison came out; for the rest this
      // view knows the date of the last reading, or that none is kept.
      outpostState(o){
        const icon = k => window.SyncStatus?.ICON[k] || 'ph ph-circle-dashed';
        const ago = d => d ? 'read ' + (this.agoOf(d) || d) : '';
        if (o.id === 'account-skills' && this.accountObs?.length) {
          const n = this.accountObs.filter(r => r.attention === 'yes').length, on = this.accountObservedOn;
          return { icon: icon(n ? 'differs' : 'current'), words: n ? n + ' need attention' : 'As declared', read: ago(on), on };
        }
        const none = { icon: icon('unseen'), words: 'Not compared here', on: '' };
        if (!o.record) return { ...none, read: 'no reading is kept' };
        if (!this.hasToken()) return { ...none, read: 'sign in for the last reading' };
        if (o.id === 'account-skills') return { ...none, read: this.accountObsErr };
        const on = this.outpostRead[o.id];
        return { ...none, on: on || '', read: on ? ago(on) : on === '' ? 'no dated reading in its record' : '' };
      },
      // The last reading of an outpost whose record is a folder of dated files.
      async loadOutpostReadings(){
        if (!this.hasToken()) return;
        for (const o of this.outpostsReg?.outposts || []) {
          const m = String(o.record || '').match(/^([\w.-]+\/[\w.-]+):(.+)\/$/);
          if (!m || o.id in this.outpostRead) continue;
          try {
            const files = await new window.GH({ token: window.TOKEN, repo: m[1], ref: 'main' }).req('contents/' + m[2] + '?ref=main');
            const days = files.map(f => f.name.match(/^\d{4}-\d{2}-\d{2}/)?.[0]).filter(Boolean).sort();
            this.outpostRead = { ...this.outpostRead, [o.id]: days.at(-1) || '' };
          } catch (e) { window.__note?.(e, { where: 'map-reach.js', why: 'The last reading of ' + o.id + ' is left out' }); }
        }
      },
      // The account's skills, needing attention first, each with its declared note.
      get accountGroups(){
        const rows = (this.accountObs || []).map(r => ({ ...r, note: this.outpostsReg?.declared?.[r.name]?.note || '' }));
        return [
          { key: 'attention', icon: 'ph-fill ph-warning-circle text-error', label: 'need attention', rows: rows.filter(r => r.attention === 'yes') },
          { key: 'declared', icon: 'ph-fill ph-check-circle text-success', label: 'as declared', rows: rows.filter(r => r.attention !== 'yes') },
        ].filter(g => g.rows.length);
      },
      get accountObservedOn(){ return (this.accountObs || [])[0]?.observed || ''; },
    };
  });
}
if (window.Alpine?.data) registerMapReach();
else document.addEventListener('alpine:init', registerMapReach);
(window.__mapParts = window.__mapParts || {}).reach = true;
