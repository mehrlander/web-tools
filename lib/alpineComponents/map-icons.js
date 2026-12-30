// map-icons.js: the Map's Icons tab (map.js, MAP_PARTS), in a file of its own.
// docs/icon-families.csv: each family of icons the estate uses, its members read
// from the files that define them.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapIcons() {
  Alpine.data('mapIcons', function () {
    const {
      useRef, CONV_DOC, tally, PROPS_VOCAB, mapStickGroup, mapToolbar, tipOn, tipPanel, memo,
    } = window.MapUi;

    // The Icons subview: one row per family of icons, naming the file that
    // declares its members.
    const ICON_FAMILIES = 'docs/icon-families.csv';
    // Each top-level bullet's bold lead-in from the first `## ` heading on,
    // with the glyph that ends it drawn apart where one does.
    const conversationRules = (md) =>
      [...((s) => { const i = s.indexOf('\n## '); return i < 0 ? '' : s.slice(i); })(String(md || '')).matchAll(/^\* \*\*(.+?)\*\*/gm)].map(([, lead]) => {
        const name = lead.replace(/[:.]\s*$/, '').trim();
        // A glyph may be several pictographs joined by U+200D, as 👁️‍🗨️ is.
        const g = name.match(/\s(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)$/u);
        const title = g ? name.slice(0, g.index).trim() : name;
        return { key: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), lead, title, glyph: g ? g[1] : '' };
      });

    // The folders whose alternatives are listed.
    const iconDirs = new Set();
    const foundOf = memo();

    return {
      // The marks a manifest declares land with the declarations.
      init() { this.$watch('workSources', () => this.iconsReg && this.loadIconAlts([])); },
      tabLeft() { this.closeIconTip(); },

      readerChanged(){
        this.iconOutposts = [];
        if (this.mapTab === 'icons') this.loadIcons();
      },
      tabReads() { return this.loadIcons(); },

      tabSources({ add, config }) {
        add(ICON_FAMILIES); add(PROPS_VOCAB, 'Group names'); config();
        add('docs/favicons/README.md', 'Reference', 'The drawn marks and the rules they are drawn to');
      },

      template: `
          <!-- ── Icons ─────────────────────────────────────────────────────
               Where the estate has settled on a symbol, and for what: one row
               per family in docs/icon-families.csv, its members read from the
               file the row names and drawn the way the app draws them. A
               member's badges say that other members use its glyph, or that a
               drawn mark has alternatives beside it; its tip names them. -->
          <section x-show="mapTab==='icons'" x-effect="iconAll = iconEvery()" data-map-icons aria-busy="true" :aria-busy="mapTab === 'icons' && (iconsLoading || workLoading) ? 'true' : 'false'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                <i class="ph ph-magnifying-glass"></i><input type="search" data-find-input x-model="iconQ" data-find-noun="icon" :data-find-count="iconHits" placeholder="Icons by name or glyph" class="grow min-w-0"></label>
              ${tally('icon', 'iconDistinct', '', true)}
              <span class="text-sm text-base-content/60 tabular-nums" x-text="plural(iconHits, 'use')"></span>`)}
            <p x-show="iconsLoading" class="text-base-content/60">Loading icons…</p>
            <p x-show="iconsErr" x-text="iconsErr" class="text-error text-sm mb-3" role="status"></p>
            <p x-show="workError" x-text="workError" class="text-error text-sm mb-3" role="status"></p>
            <div data-pattern="list" data-part="list">
              <div x-show="iconShared.length" class="mb-8 min-w-0" data-at="icons-shared">
                <h3 class="font-semibold pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group" x-text="plural(iconShared.length, 'icon') + ' with more than one use'"></h3>
                <div class="grid grid-cols-1 @3xl:grid-cols-2 @6xl:grid-cols-3 gap-x-8">
                  <template x-for="s in iconShared" :key="s.glyph">
                    <div class="flex items-start gap-3 py-2 border-b border-base-200 min-w-0" data-icon-shared>
                      <span class="w-8 shrink-0 text-center"><i x-show="s.users[0].m.ph" class="ph text-2xl" :class="s.users[0].m.ph" aria-hidden="true"></i><span x-show="s.users[0].m.emoji" class="text-xl" x-text="s.users[0].m.emoji"></span></span>
                      <!-- A family's name once, after its members: two before
                           one name share the icon inside that family. -->
                      <span class="flex flex-wrap gap-x-5 gap-y-1 max-sm:gap-y-0 min-w-0 pt-0.5 max-sm:pt-0">
                        <template x-for="c in s.families" :key="c.f.family">
                          <span class="inline-flex flex-wrap items-baseline gap-x-2 min-w-0">
                            <template x-for="(u, i) in c.users" :key="u.m.key">
                              <span><button type="button" data-icon-tip-trigger aria-controls="map-icon-tip" :aria-expanded="iconTip?.m.key === u.m.key ? 'true' : 'false'"
                                      ${tipOn('iconTip', '{ m: u.m, f: u.f }', '')}
                                      class="text-left cursor-pointer hover:text-primary break-words rounded max-sm:py-1" :class="[iconTip?.m.key === u.m.key && 'bg-primary/10 ring-1 ring-primary/40', c.users.length > 1 && 'font-medium']" x-text="u.m.name"></button><span x-show="i < c.users.length - 1" class="text-base-content/60">,</span></span>
                            </template>
                            <span class="text-sm text-base-content/60" x-text="c.f.label"></span></span>
                        </template></span>
                    </div>
                  </template>
                </div>
              </div>
              <template x-for="g in iconGroups" :key="g.k">
                <div class="mb-8 min-w-0">
                  <h3 class="font-semibold pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group" x-text="g.n"></h3>
                  <template x-for="f in g.families" :key="f.family">
                    <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] gap-x-6 gap-y-2 py-3 border-b border-base-200" :data-at="'icons-' + f.family">
                      <!-- The family, the file that declares its icons, and the
                           passage that discusses them behind the book. -->
                      <div class="flex flex-col gap-0.5 min-w-0">
                        <div class="flex items-baseline gap-2" data-part="group">
                          <span class="font-medium" x-text="f.label"></span>
                          <span class="font-mono text-sm text-base-content/50 tabular-nums" data-part="meta" x-text="f.pending ? '…' : f.members.some(m => m.gap) ? f.members.filter(m => !m.gap).length + ' of ' + f.members.length : f.members.length"></span>
                        </div>
                        <div class="flex items-center gap-2 text-sm text-base-content/60 min-w-0" data-part="links">
                          <a :href="iconSource(f).href" :data-peek="iconSource(f).peek" target="_blank" rel="noopener" class="break-all hover:text-primary" data-icon-family-source x-text="iconSource(f).label"></a>
                          <a x-show="f.doc" :href="iconDoc(f).href" :data-peek="iconDoc(f).peek" :aria-label="'About these icons: ' + iconDoc(f).label" target="_blank" rel="noopener"
                             class="shrink-0 text-base hover:text-primary" data-icon-doc><i class="ph ph-book-open-text" aria-hidden="true"></i></a></div>
                        <p x-show="f.unread" class="text-sm text-base-content/50">Not read.</p>
                      </div>
                      <div class="flex flex-col gap-2 min-w-0">
                      <template x-for="p in iconParts(f)" :key="f.family + '|' + p.label">
                      <div class="flex flex-wrap content-start gap-1.5 min-w-0">
                        <span x-show="p.label" class="w-full inline-flex items-center gap-1.5 text-sm font-medium text-base-content/60">
                          <img x-show="p.mark?.img" :src="p.mark?.img" alt="" class="block size-5 shrink-0">
                          <span x-show="p.mark?.mask" class="inline-block size-5 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]" :style="markStyle(p.mark?.mask || '')" aria-hidden="true"></span>
                          <i x-show="p.mark?.ph" class="ph text-lg" :class="p.mark?.ph" aria-hidden="true"></i><span x-text="p.label"></span></span>
                        <template x-for="m in p.members" :key="m.key">
                          <span class="inline-flex items-stretch min-w-0 rounded-md bg-base-200/60" :class="m.gap && 'border border-dashed border-base-300 bg-transparent'">
                          <button type="button" data-part="item" x-show="!m.gap" data-icon-tip-trigger aria-controls="map-icon-tip"
                                  :aria-expanded="iconTip?.m.key === m.key ? 'true' : 'false'"
                                  ${tipOn('iconTip', '{ m: m, f: f }', '')}
                                  class="inline-flex items-center gap-1.5 rounded-md px-2 py-1 min-w-0 text-left cursor-pointer"
                                  :class="iconTip?.m.key === m.key ? 'bg-primary/10 ring-1 ring-primary/40' : 'hover:bg-base-300'">
                              <template x-if="m.html"><span class="contents" x-html="m.html"></span></template>
                              <img x-show="m.img" :src="m.img" alt="" class="block size-5 shrink-0">
                              <span x-show="m.img === ''" class="size-5 shrink-0 rounded bg-base-300" aria-hidden="true"></span>
                              <span x-show="m.mask" class="inline-block size-5 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                                    :style="markStyle(m.mask)" aria-hidden="true"></span>
                              <i x-show="m.ph" class="ph text-xl shrink-0" :class="m.ph" aria-hidden="true"></i>
                              <span x-show="m.emoji" class="text-lg leading-none shrink-0" x-text="m.emoji"></span>
                              <span class="break-words" data-part="title" x-text="m.name"></span>
                              <span x-show="m.sub && !p.label" class="text-sm text-base-content/50" x-text="m.sub"></span>
                              <span x-show="m.uses > 1" class="text-sm text-base-content/60 shrink-0 tabular-nums" data-icon-badge="shared"
                                    x-text="'+' + plural(m.uses - 1, 'other')"></span>
                              <span x-show="m.alts.length" class="inline-flex items-center gap-1 pl-1.5 border-l border-base-300 text-base-content/50 shrink-0" data-icon-badge="alternatives"
                                    :aria-label="plural(m.alts.length, 'alternative')">
                                <template x-for="a in m.alts" :key="a.path"><span class="contents"><span x-show="iconSvgs[a.path]?.mask" class="inline-block size-4 bg-current [mask:var(--mark)_center/contain_no-repeat]" :style="markStyle(iconSvgs[a.path]?.src || '')"></span>
                                  <img x-show="iconSvgs[a.path] && !iconSvgs[a.path].mask" :src="iconSvgs[a.path]?.src || ''" alt="" class="block size-4"></span></template></span>
                          </button>
                          <span x-show="m.gap" role="img" :aria-label="m.name + ', no drawn mark'" class="inline-flex items-center gap-1.5 px-2 py-1 text-base-content/60">
                            <span class="size-5 shrink-0 rounded border border-dashed border-base-content/40" aria-hidden="true"></span><span x-text="m.name"></span></span>
                          <template x-if="m.pair">
                            <button type="button" data-icon-tip-trigger aria-controls="map-icon-tip" :aria-label="m.name + ' glyph'" :aria-expanded="iconTip?.m.key === m.pair.key ? 'true' : 'false'"
                                    ${tipOn('iconTip', '{ m: m.pair, f: m.pair.f }', '')}
                                    class="inline-flex items-center px-2 border-l border-base-300 rounded-r-md cursor-pointer" :class="iconTip?.m.key === m.pair.key ? 'bg-primary/10 ring-1 ring-primary/40' : 'hover:bg-base-300'"><i class="ph text-xl" :class="m.pair.ph" aria-hidden="true"></i></button>
                          </template>
                          </span>
                        </template>
                      </div>
                      </template>
                      </div>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            <!-- One icon's panel-tip: hover or focus opens it, a tap pins it.
                 It names the icon as its source does (the Phosphor class, the
                 SVG file, the emoji's code points) and where it is declared,
                 lists the members of any family that use the same glyph and a
                 drawn mark's alternatives, each with its own <desc>, and
                 hands the glyph to the floor panel's Search (Files group),
                 which finds it in the indexed text files. At z-82 on the ladder source-peek.js states: over
                 the FAB at 80, under the peek its links open at 85. -->
            <div id="map-icon-tip" ${tipPanel('iconTip', 'iconTipPanel')} data-icon-tip-panel :aria-label="iconTip ? iconTip.m.name : 'Icon'"
                 class="fixed z-[82] rounded-xl border border-base-300 bg-base-100 shadow-lg p-4 overflow-y-auto overscroll-contain">
              <template x-if="iconTip">
                <div class="flex flex-col gap-3 min-w-0">
                  <div class="flex items-center gap-3 min-w-0">
                    <template x-if="iconTip.m.html"><span class="contents [&>svg]:size-10" x-html="iconTip.m.html"></span></template>
                    <img x-show="iconTip.m.img" :src="iconTip.m.img" alt="" class="block size-10 shrink-0">
                    <span x-show="iconTip.m.mask" class="inline-block size-10 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                          :style="markStyle(iconTip.m.mask)" aria-hidden="true"></span>
                    <i x-show="iconTip.m.ph" class="ph text-4xl shrink-0" :class="iconTip.m.ph" aria-hidden="true"></i>
                    <span x-show="iconTip.m.emoji" class="text-4xl leading-none shrink-0" x-text="iconTip.m.emoji"></span>
                    <div class="flex flex-col min-w-0">
                      <span x-show="iconTip.m.name" class="font-semibold break-words" x-text="iconTip.m.full || iconTip.m.name"></span>
                      <span class="flex flex-wrap items-baseline gap-x-1.5 text-sm text-base-content/60">
                        <span x-text="[iconTip.f.label, iconTip.m.sub].filter(Boolean).join(' · ')"></span>
                        <span x-show="iconTip.m.ph?.startsWith('ph-') || iconTip.m.emoji" aria-hidden="true">·</span>
                        <template x-if="iconTip.m.ph?.startsWith('ph-')">
                          <a :href="'https://phosphoricons.com/?q=' + encodeURIComponent(iconTip.m.ph.slice(3))" target="_blank" rel="noopener"
                             class="font-mono text-primary hover:underline" x-text="iconTip.m.ph"></a>
                        </template>
                        <span x-show="iconTip.m.emoji" class="font-mono" x-text="iconCodepoints(iconTip.m.emoji || '')"></span>
                      </span>
                    </div>
                  </div>
                  <p x-show="iconTip.m.note" class="text-sm text-base-content/70" x-text="iconTip.m.note"></p>
                  <template x-if="iconTipSource">
                    <a :href="iconTipSource.href" :data-peek="iconTipSource.peek" target="_blank" rel="noopener"
                       class="flex items-baseline gap-1.5 w-fit max-w-full text-sm text-base-content/70 hover:text-primary" data-icon-source>
                      <i class="ph ph-file shrink-0 self-center" aria-hidden="true"></i><span class="font-mono truncate" x-text="iconTipSource.label"></span></a>
                  </template>
                  <template x-if="iconTip.m.rows?.length">
                    <div class="flex flex-col gap-1 min-w-0">
                      <span class="text-sm text-base-content/50">Used for</span>
                      <template x-for="r in iconTip.m.rows" :key="r"><span x-text="r"></span></template>
                    </div>
                  </template>
                  <template x-if="iconTipShared.length">
                    <div class="flex flex-col gap-1 min-w-0">
                      <span class="text-sm text-base-content/50">Also used by</span>
                      <template x-for="o in iconTipShared" :key="o.key">
                        <span><span class="text-base-content/50" x-text="o.family + ':'"></span> <span x-text="o.name"></span></span>
                      </template>
                    </div>
                  </template>
                  <template x-if="iconTipAlts.length">
                    <div class="flex flex-col gap-2 min-w-0" data-icon-alts>
                      <span class="text-sm text-base-content/50">Alternatives</span>
                      <template x-for="a in iconTipAlts" :key="a.path">
                        <a :href="a.href" :data-peek="a.peek" target="_blank" rel="noopener"
                           class="flex items-start gap-3 min-w-0 rounded-md -mx-1 px-1 py-0.5 hover:bg-base-200" data-icon-alt>
                          <span x-show="a.mask" class="inline-block size-10 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                                :style="markStyle(a.mask)" aria-hidden="true"></span>
                          <img x-show="a.img" :src="a.img" alt="" class="block size-10 shrink-0">
                          <span class="flex flex-col min-w-0">
                            <span class="font-medium" x-text="a.option"></span>
                            <span x-show="a.desc" class="text-sm text-base-content/60" x-text="a.desc"></span>
                          </span></a>
                      </template>
                    </div>
                  </template>
                  <template x-if="iconTipSearch">
                    <button type="button" @click="searchIcon(iconTipSearch)" class="btn btn-sm btn-ghost justify-start gap-2 px-2 -mx-2 font-normal">
                      <i class="ph ph-file-magnifying-glass text-lg" aria-hidden="true"></i><span>Find in code</span></button>
                  </template>
                </div>
              </template>
            </div>
          </section>
      `,

      // ── Icons ──────────────────────────────────────────────────────────
      // Each row of docs/icon-families.csv is a family and the file declaring
      // its members. A CSV names its icon and name columns in the row, a
      // folder's members are its SVG files, one SVG is one member, and every
      // other family has a reader below that reads what the Map already holds.
      iconsReg: null,
      iconsLoading: false,
      iconsErr: '',
      iconQ: '',
      iconRead: {}, // family -> [{ name, icon }] read from its file; null when the read failed
      iconAlts: {}, // a drawn mark's path -> [{ path, option }] from alternatives/ beside it
      iconJson(o){ return '```json\n' + JSON.stringify(o ?? null, null, 2) + '\n```'; },
      iconCode(s){ return '```js\n' + s + '\n```'; },
      ICON_READERS: {
        // A manifest member is declared by its entry in that repository's
        // .web-tools.json, which its tip peeks as written.
        projects(){
          return this.shownWorkSources.flatMap(s => this.workProjects(s).filter(p => p.icon).map(p => ({
            name: p.label, sub: s.repo.split('/').pop(), icon: p.icon, repo: s.repo,
            from: { repo: s.repo, ref: s.ref, path: '.web-tools.json', key: 'projects:' + p.path,
                    passage: this.iconJson((s.config.projects || []).find(e => (typeof e === 'string' ? e : e?.path) === p.path)) } })));
        },
        programs(){
          return this.shownWorkSources.filter(s => s.repo === window.Programs?.HOME)
            .flatMap(s => (Array.isArray(s.config.programs) ? s.config.programs : [])
            .filter(p => typeof p?.icon === 'string' && p.icon).map(p => ({
              name: p.label || p.name, sub: '', icon: p.icon, repo: s.repo,
              from: { repo: s.repo, ref: s.ref, path: '.web-tools.json', key: 'programs:' + p.name, passage: this.iconJson(p) } })));
        },
        'repository-glyphs'(){
          return this.shownWorkSources.filter(s => typeof s.config.icon === 'string' && s.config.icon.startsWith('ph-'))
            .map(s => ({ name: s.repo.split('/').pop(), icon: s.config.icon,
              from: { repo: s.repo, ref: s.ref, path: '.web-tools.json', key: 'icon', passage: this.iconJson({ icon: s.config.icon }) } }));
        },
        assistants(){
          const A = window.AssistantMark;
          return A ? Object.keys(A.LABEL).map(k => ({ name: A.label(k), icon: k, html: A.svg(k, { cls: 'size-5 shrink-0' }) }))
            .filter(m => m.html) : [];
        },
        // The top tabs wear the Map's drawn marks; the glyphs are the subviews'.
        // Each is declared by its literal in SUBVIEWS or WITHIN, quoted here
        // from the array the strip is drawn from.
        'map-addresses'(){
          const at = (where, v) => ({ name: v.n, icon: v.i, from: { path: 'lib/alpineComponents/map.js', key: where + '.' + v.k,
            passage: this.iconCode(where + ": { k: '" + v.k + "', n: '" + v.n + "', i: '" + v.i + "' }") } });
          return [...Object.entries(this.SUBVIEWS).flatMap(([g, list]) => list.map(v => at('SUBVIEWS.' + g, v))),
                  ...this.DOCS.map(v => at('DOCS', v)),
                  ...this.WITHIN.map(v => at('WITHIN', v))];
        },
        'call-parts'(){
          const M = window.CallMarks;
          return M ? M.KINDS.map(k => ({ name: M.LABEL[k], icon: k, html: M.svg(k, { size: 20, cls: 'shrink-0' }),
            from: { path: 'lib/kits/call-marks.js', key: 'LABEL.' + k,
                    passage: this.iconCode('LABEL.' + k + " = '" + M.LABEL[k] + "'\nGLOSS." + k + ' = ' + JSON.stringify(M.GLOSS[k])) } })) : [];
        },
        // The glyphs that end a rule's lead-in in CONVERSATION.md; null until
        // loadConvRules lands.
        conversation(){
          return this.convRules ? this.convRules.filter(p => p.glyph).map(p => ({ name: p.title, icon: p.glyph,
            from: { path: CONV_DOC, key: p.key, passage: '* **' + p.lead + '**' } })) : null;
        },
        'closing-states'(){
          const C = window.ClosingState;
          return C ? Object.entries(C.GLYPH).map(([k, g]) => ({ name: String(C.GLOSS[k] || k).split(':')[0], icon: g,
            from: { path: 'lib/kits/closing-state.js', key: 'GLYPH.' + k,
                    passage: this.iconCode('GLYPH.' + k + " = '" + g + "'\nGLOSS." + k + ' = ' + JSON.stringify(C.GLOSS[k] || '')) } })) : [];
        },
      },
      loadIcons(){ return Promise.all([this.loadPropsReg(), this.loadWorkDeclarations(), this.loadConvRules(), this.loadIconFamilies()]); },
      // The families, then what each row names: its members, the passage that
      // discusses it and the marks its members draw. What did not read is
      // asked for again on the next visit.
      async loadIconFamilies(){
        await this.readOnce('iconsReg', 'icons', 'Icons', async gh => {
          const { text } = await gh.get(ICON_FAMILIES), rows = window.Csv.rows(text);
          if (!rows.length) throw new Error('no icon families');
          window.SourcePeek?.seed(this.peek(ICON_FAMILIES), text);
          return rows;
        });
        if (!this.iconsReg) return;
        const gh = this.hubGh(), rows = this.iconsReg;
        const csv = async p => window.Csv.rows((await gh.get(p)).text);
        const docs = this.readEach([...new Set(rows.map(f => f.doc).filter(d => d?.includes('#') && !this.iconDocs[d]))], d => this.loadIconDoc(gh, d), { what: 'passage' });
        const wanted = rows.filter(f => !this.ICON_READERS[f.family] && !this.iconRead[f.family]);
        // A member named by a page path takes the page's own title and note
        // from pages/pages.csv, which owns both, as the Tools view joins them.
        const previous = this.iconOutposts;
        const named = this.readEach(['pages/pages.csv', 'docs/outposts.csv'].filter(() => !this.iconOutposts.length), async p => [p, await csv(p)]);
        const { got } = await this.readEach(wanted, async f => [f.family, await this.iconMembers(gh, f, Object.fromEntries((await named).got)['pages/pages.csv'] || [])],
          { what: 'icon family', id: f => f.source });
        const base = Object.fromEntries((await named).got)['docs/outposts.csv'];
        if (base) {
          const [items] = await this.deploymentRows([['docs/outposts.csv', 'id', base]]);
          if (previous === this.iconOutposts) this.iconOutposts = items;
        }
        this.iconRead = { ...this.iconRead, ...Object.fromEntries(wanted.map(f => [f.family, null])), ...Object.fromEntries(got) };
        const marks = Object.values(this.iconRead).flat().filter(m => m?.icon?.endsWith('.svg') && !m.repo);
        await Promise.all([docs, this.loadIconSvgs(marks.map(m => m.icon)), this.loadIconAlts(marks)]);
      },
      async iconMembers(gh, f, pages){
        if (f.source.endsWith('/')) {
          const dir = await gh.req('contents/' + f.source.slice(0, -1) + '?ref=' + encodeURIComponent(useRef()));
          const list = dir.filter(d => d.type === 'file' && d.name.endsWith('.svg')).map(d => ({ name: d.name.slice(0, -4), icon: d.path }));
          // The hub's own repository mark is the hex nut, kept as the
          // app's favicon rather than in this folder, and painted in the
          // text colour like the rest (the shell's repoMarkSrc).
          if (f.family === 'repositories') list.unshift({ name: this.hub().split('/').pop(), icon: 'lib/favicon.svg', paint: 'mask' });
          return list;
        }
        if (f.source.endsWith('.svg')) return [{ name: f.label, icon: f.source }];
        const { text } = await gh.get(f.source), pg = new Map(pages.filter(p => p.href).map(p => ['pages/' + p.href, p]));
        const rows = window.Csv.rows(text), lead = Math.max(0, Object.keys(rows[0] || {}).indexOf(f.name_column));
        const list = rows.map(r => {
          const v = r[f.icon_column] || '', at = this.iconRowAt(text, Object.values(r));
          const name = r[f.name_column] || '', page = pg.get(name);
          return { name: page?.title || name, note: page?.note || '', page: page ? name : '', word: v,
                   icon: v in this.ICON_WORDS ? this.ICON_WORDS[v] : v,
                   lead: Object.values(r).slice(0, lead).join('.'),
                   from: { path: f.source, key: at.key, line: at.line, passage: at.passage } };
        }).filter(m => m.icon);
        // A name two members share, such as id in two vocabularies,
        // takes the columns before it as a subtitle.
        const twice = list.filter((m, i) => list.findIndex(o => o.name === m.name) !== i).map(m => m.name);
        return list.map(({ lead: l, ...m }) => twice.includes(m.name) && l ? { ...m, sub: l } : m);
      },
      // ALTERNATIVES: a drawn mark <dir>/<name>.svg keeps the options
      // considered for it as <dir>/alternatives/<name>.<option>.svg, drawn
      // to the same rules (docs/favicons/README.md). One listing per folder
      // that holds a hub mark, a manifest's marks among them; the options
      // themselves are read when a mark's tip opens.
      async loadIconAlts(marks){
        const declared = ['projects', 'programs'].flatMap(k => this.ICON_READERS[k].call(this)).filter(m => m.repo === this.hub() && m.icon.endsWith('.svg'));
        const dirs = [...new Set([...marks, ...declared].map(m => m.icon.slice(0, m.icon.lastIndexOf('/') + 1)))].filter(d => !iconDirs.has(d));
        const gh = this.hubGh();
        const { got } = await this.readEach(dirs, async dir => [dir, await window.GH.found(gh.req('contents/' + dir + 'alternatives?ref=' + encodeURIComponent(useRef())), [])],
          { what: 'folder of alternatives' });
        const alts = {};
        for (const [dir, files] of got) {
          iconDirs.add(dir);
          for (const d of files.filter(d => d.type === 'file' && /^[^.]+\.[^.]+\.svg$/.test(d.name))) {
            const [name, option] = d.name.split('.');
            (alts[dir + name + '.svg'] ||= []).push({ path: d.path, option });
          }
        }
        this.iconAlts = { ...this.iconAlts, ...alts };
      },
      // How a member is drawn, the way the app draws it: a project's or a
      // program's SVG through the shell, as their own rows draw it; any other
      // SVG as a mask in the text colour when it is filled with currentColor,
      // else as a picture; a ph- class (or a glyph the app draws as a mask) in
      // an <i>; anything else as text. An SVG not yet read draws a blank tile.
      iconDraw(m){
        const v = String(m.icon || '');
        if (m.html) return {};
        if (v.endsWith('.svg')) {
          const s = m.repo ? { src: window.__app?.projectIconSrc?.(m.repo, { icon: v }) || '' } : (this.iconSvgs[v] || {});
          return s.mask || m.paint === 'mask' ? { mask: s.src || '' } : { img: s.src || '' };
        }
        return /^ph-|\[mask:/.test(v) ? { ph: v } : { emoji: v };
      },
      // Every family with its members as drawn. The section's x-effect makes it
      // again when anything iconEvery reads changes, so the page's many readers
      // share one. Frozen, so Alpine reads it as it is.
      iconAll: [],
      iconEvery(){
        const all = (this.iconsReg || []).map(f => {
          const reader = this.ICON_READERS[f.family];
          const read = reader ? reader.call(this) : this.iconRead[f.family];
          // Until a family's read is in, its count is pending, not zero.
          const pending = f.source === '.web-tools.json' ? this.workLoading || !this.workSources : f.family === 'conversation' ? this.convRulesLoading : !reader && read === undefined;
          return { ...f, unread: read === null && !pending, pending,
            members: this.iconByValue(f, read || []).map((m, i) => ({ ...m, ...this.iconCalled(f, m), key: f.family + ':' + i, ...this.iconDraw(m),
              alts: (!m.repo || m.repo === this.hub()) && this.iconAlts[m.icon] || [] })) };
        });
        // How many members use each glyph, for the badge on each of them.
        const uses = new Map();
        for (const f of all) for (const m of f.members) if (this.iconGlyph(m)) uses.set(this.iconGlyph(m), (uses.get(this.iconGlyph(m)) || 0) + 1);
        for (const f of all) for (const m of f.members) m.uses = uses.get(this.iconGlyph(m)) || 0;
        return Object.freeze(all);
      },
      // What the reader knows a member by, where its source holds a file name
      // or a prefix every member shares: a Map mark by the tab that wears it,
      // an outpost's by the outpost, an agent without its plugin.
      iconOutposts: [],
      iconCalled(f, m){
        if (f.family === 'agents' && m.name.startsWith('portable:')) return { name: m.name.slice(9), full: m.name };
        if (f.family !== 'map') return {};
        const tab = [...this.TABS, ...Object.values(this.SUBVIEWS).flat()].find(t => (t.m || t.k) === m.name);
        const outpost = this.iconOutposts.find(o => 'outpost-' + o.id === m.name)?.title;
        const name = tab?.n || outpost || m.name.charAt(0).toUpperCase() + m.name.slice(1);
        return { name, file: m.name, sub: outpost ? 'Outposts' : tab ? 'Tabs' : '' };
      },
      // A family drawn in parts under small heads: a project by its
      // repository, under that repository's own mark, and a Map mark by
      // whether a tab or an outpost wears it.
      iconParts(f){
        if (!['projects', 'map'].includes(f.family)) return [{ label: '', members: f.members }];
        const marks = this.iconAll.filter(x => ['repositories', 'repository-glyphs'].includes(x.family)).flatMap(x => x.members);
        return [...new Set(f.members.map(m => m.sub))].map(label => ({ label, members: f.members.filter(m => m.sub === label),
          mark: f.family === 'projects' ? marks.find(m => m.name === label) : null }));
      },
      // A repository has a drawn mark, a glyph in its manifest, or both: one
      // entry a repository, the two side by side, so a missing mark is a gap.
      iconJoined(fams){
        const drawn = fams.find(f => f.family === 'repositories'), glyphs = fams.find(f => f.family === 'repository-glyphs');
        if (!drawn || !glyphs) return fams;
        const pair = name => { const g = glyphs.members.find(m => m.name === name); return g && { ...g, f: glyphs }; };
        const members = [...drawn.members.map(m => ({ ...m, pair: pair(m.name) })),
          ...(drawn.unread || !drawn.members.length ? [] : glyphs.members.filter(g => !drawn.members.some(m => m.name === g.name)).map(g => ({ key: 'gap:' + g.key, name: g.name, gap: true, alts: [], uses: 0, pair: pair(g.name) })))];
        return fams.filter(f => f !== glyphs || !drawn.members.length).map(f => f === drawn ? { ...f, members } : f);
      },
      // Each glyph two or more members use, those one family uses twice first,
      // then the most used, its users by family.
      get iconShared(){
        const by = new Map();
        for (const f of this.iconFamilies) for (const m of f.members) { const g = this.iconGlyph(m); if (g && m.uses > 1) (by.get(g) || by.set(g, []).get(g)).push({ m, f }); }
        const twice = s => s.families.some(c => c.users.length > 1);
        return [...by].map(([glyph, users]) => ({ glyph, users, families: [...new Set(users.map(u => u.f))].map(f => ({ f, users: users.filter(u => u.f === f) })) }))
          .sort((a, b) => twice(b) - twice(a) || b.users.length - a.users.length || a.glyph.localeCompare(b.glyph));
      },
      get iconDistinct(){ return new Set(this.iconFamilies.flatMap(f => f.members.map(m => this.iconGlyph(m) || m.icon))).size; },
      iconSource(f){
        const path = String(f.source || ''), folder = path.endsWith('/');
        return { href: this.hubUrl(folder ? path.slice(0, -1) : path), peek: folder ? null : this.peek(path), label: folder ? path.split('/').slice(-2).join('/') : path.split('/').pop() };
      },
      // A CSV family whose icon column has declared values in
      // docs/vocabularies.csv shows one member per value, named by its label
      // and glossed by its gloss, with the rows that use it: the toss and the
      // packed link in docs/showing-mechanisms.csv are one 🥏, not two. A family with
      // no declared values shows each row.
      iconByValue(f, rows){
        const reg = this.propsReg?.registries?.find(r => r.path === f.source)?.id;
        const vocab = reg && f.icon_column ? (this.propsReg.vocab || []).filter(x => x.registry === reg && x.property === f.icon_column) : [];
        if (!vocab.length) return rows;
        return vocab.map(v => ({ v, rows: rows.filter(m => m.word === v.value) })).filter(g => g.rows.length && g.rows[0].icon)
          .map(({ v, rows: used }) => ({ name: v.label, note: v.gloss, icon: used[0].icon, rows: used.map(m => m.name),
            from: { path: f.source } }));
      },
      // The glyph two members share: a Phosphor class or an emoji, compared
      // without its variation selector. A drawn mark is a file of its own and
      // is never shared.
      iconGlyph(m){ return m.ph || (m.emoji || '').replace(/\uFE0F/g, ''); },
      // A query keeps a member whose name, repository, page path, glyph, family
      // or one of the rows it stands for holds it.
      get iconFamilies(){
        const q = this.iconQ.trim(), all = this.iconAll;
        return foundOf([q, all], () => this.iconFound(q, all));
      },
      iconFound(q, all){
        const hit = window.hasWords(q);
        return all.map(f => ({ ...f, members: f.members.filter(m => hit(m.name, m.full, m.file, m.sub, m.page, m.icon, f.label, m.rows || [])) }))
          .filter(f => !q || f.members.length);
      },
      // The families under the groups docs/vocabularies.csv names, in its order.
      get iconGroups(){
        const vocab = (this.propsReg?.vocab || []).filter(x => x.registry === 'icon-families' && x.property === 'group');
        const fams = this.iconJoined(this.iconFamilies), keys = [...new Set([...vocab.map(v => v.value), ...fams.map(f => f.group)])];
        return keys.map(k => ({ k, n: vocab.find(v => v.value === k)?.label || k, families: fams.filter(f => f.group === k) }))
          .filter(g => g.families.length);
      },
      get iconHits(){ return this.iconFamilies.reduce((n, f) => n + f.members.length, 0); },
      // A family's doc names a passage: a Markdown section by its heading's
      // anchor, a CSV row by its key, or a whole file. The peek is seeded with
      // that passage alone, so it shows the part that discusses the family;
      // the link opens the same place on GitHub. Until the read is back the
      // link opens the file, with no peek. The label is the file's own name
      // (a README's with its folder), short enough not to wrap; the anchor
      // shows in the peek's header.
      iconDocs: {}, // doc -> { href, peek, label }
      iconDocLabel(path){
        const parts = path.split('/'), name = parts.pop();
        return /^readme\.md$/i.test(name) && parts.length ? parts.pop() + '/' + name : name;
      },
      iconSlug(s){ return String(s).trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'); },
      iconDoc(f){
        const [path, frag] = String(f.doc || '').split('#');
        return this.iconDocs[f.doc] || { href: this.hubUrl(path), peek: frag ? null : this.peek(path), label: this.iconDocLabel(path) };
      },
      async loadIconDoc(gh, doc){
        const [path, frag] = doc.split('#'), text = (await gh.get(path)).text, lines = text.split('\n');
        let passage = '', href = this.hubUrl(path);
        if (/\.md$/.test(path)) {
          const heads = lines.map((l, i) => ({ i, m: l.match(/^(#+)\s+(.*)$/) })).filter(h => h.m);
          const h = heads.find(h => this.iconSlug(h.m[2]) === frag);
          if (!h) return;
          const next = heads.find(n => n.i > h.i && n.m[1].length <= h.m[1].length);
          passage = lines.slice(h.i, next ? next.i : undefined).join('\n');
          href += '#' + frag;
        } else {
          const at = this.iconRowAt(text, frag);
          if (!at.line) return;
          passage = at.passage;
          href += '?plain=1#L' + at.line;
        }
        const key = this.peek(doc);
        window.SourcePeek?.seed(key, passage, 'markdown');
        this.iconDocs = { ...this.iconDocs, [doc]: { href, peek: key, label: this.iconDocLabel(path) } };
      },
      // ── The icon's panel-tip ────────────────────────────────────────
      iconTip: null, // { m, f, pinned }
      iconTipPosition: '',
      TIPS: { iconTip: { ref: 'iconTipPanel', tabs: ['icons'], except: '[data-icon-tip-trigger]', label: 'Icon', width: 384, cap: () => 560,
        same: (a, b) => a.m.key === b.m.key,
        opened: (part, { m }) => {
          const src = part.iconTipSource;
          if (src?.passage && src.peek) window.SourcePeek?.seed(src.peek, src.passage, 'markdown');
          if (m.alts?.length) part.loadIconSvgs(m.alts.map(a => a.path));
        } } },
      closeIconTip(){ this.tipClose('iconTip'); },
      // Where an icon comes from, as one link: the CSV row, manifest entry or
      // code literal that declares it, peeked as that passage alone, or, for
      // an icon declared by its own file, that SVG or the kit that draws it.
      // The label is the file's short name; the passage is the peek's.
      get iconTipSource(){
        const m = this.iconTip?.m;
        if (!m) return null;
        const fr = m.from || (String(m.icon || '').endsWith('.svg') ? { repo: m.repo, path: m.icon }
          : m.html ? { path: this.iconTip.f.source } : null);
        if (!fr) return null;
        const repo = fr.repo || this.hub(), ref = fr.ref || (repo === this.hub() ? useRef() : 'main');
        const addr = window.SourcePeek?.addr(repo, ref, fr.path) || '';
        const href = window.RepoAddress.github.blob(repo, ref, fr.path) + (fr.line ? '?plain=1#L' + fr.line : '');
        return { href, passage: fr.passage, peek: fr.passage ? addr + '#' + fr.key : addr || null, label: fr.path.split('/').pop() };
      },
      get iconTipShared(){
        const m = this.iconTip?.m, k = m && this.iconGlyph(m);
        if (!k) return [];
        return this.iconAll.flatMap(f => f.members.filter(o => o.key !== m.key && this.iconGlyph(o) === k)
          .map(o => ({ key: o.key, family: f.label, name: o.name })));
      },
      // A drawn mark's alternatives, each drawn as the mark is and captioned
      // by its own <desc>, linked to its file with a peek.
      get iconTipAlts(){
        const repo = this.hub(), ref = useRef();
        return (this.iconTip?.m.alts || []).map(a => ({ ...a, ...this.iconDraw({ icon: a.path }),
          desc: this.iconSvgs[a.path]?.desc || '',
          href: window.RepoAddress.github.blob(repo, ref, a.path), peek: window.SourcePeek?.addr(repo, ref, a.path) || null }));
      },
      get iconTipSearch(){
        const m = this.iconTip?.m;
        return m?.ph?.startsWith('ph-') ? m.ph : (m?.emoji || '');
      },
      iconCodepoints(e){ return [...String(e)].map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' '); },
      // The floor panel's Files group looks the glyph up in the word index, which
      // keeps a class like ph-flask whole (the quotes are dropped there).
      searchIcon(v){ this.closeIconTip(); window.__app?.goSearch?.({ q: '"' + v + '"', mode: 'contents' }); },
      // The rules CONVERSATION.md states, for the conversation family.
      convRules: null, convRulesLoading: false, convRulesErr: '',
      loadConvRules(){
        return this.readOnce('convRules', 'convRules', 'Conversation rules', async gh => conversationRules((await gh.get(CONV_DOC)).text));
      },
    };
  });
}
if (window.Alpine?.data) registerMapIcons();
else document.addEventListener('alpine:init', registerMapIcons);
(window.__mapParts = window.__mapParts || {}).icons = true;
