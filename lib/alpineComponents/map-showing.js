// map-showing.js: the Map's Showing and FAB tabs (map.js, MAP_PARTS), in a file of their own.
// docs/showing-mechanisms.csv and the routes tables, which link shows a change
// and what each address reaches, and docs/fab-signals.csv, what each colour,
// glyph and badge on the FAB says.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapShowing() {
  Alpine.data('mapShowing', function () {
    const {
      useRef, ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES, SHOWING_MECHANISMS, ROUTES_KINDS, SUBJECTS,
      ROUTES_PASTE, selRef, FAB_SIGNALS, mapToolbar, mapChip, mapChipOn, mapChipOff, esc,
    } = window.MapUi;
    const TABLE = 'grid grid-cols-1 gap-x-6 gap-y-1.5 items-start px-2';
    const LINKS_GRID = TABLE + ' @4xl:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_8.5rem_8.5rem]';
    const FILES_GRID = TABLE + ' @4xl:grid-cols-[minmax(0,13rem)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]';
    const PASTE_GRID = TABLE + ' @4xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,1fr)]';
    const HEAD = 'hidden @4xl:grid sticky top-0 z-10 bg-base-100 py-2 border-b border-base-300 text-sm text-base-content/60';
    const ROW = 'border-b border-base-300/70 py-2.5 text-base cursor-pointer hover:bg-base-200/60';
    // On a phone a cell carries its column's label, since the head row is gone.
    const cell = (label, inner) => `<div class="min-w-0"><div class="@4xl:hidden text-sm text-base-content/60">${label}</div>${inner}</div>`;
    const NAME = 'text-left font-semibold cursor-pointer hover:text-primary';
    const LINE = 'underline decoration-base-content/30 underline-offset-4';
    const FORM = 'btn btn-sm btn-soft font-mono font-normal';

    // The Showing tab's prose frame: the argument behind the manifest, listed
    // in the tab's About as its reference.
    const SHOWING_FRAME = 'docs/showing.md';

    return {
      init() { this.partOpened('showing', this); },
      tabAbout() { return { notes: [this.mapTab === 'showing' && this.routes?.showing?.note] }; },

      tabReads(tab) { return tab === 'fab' ? this.loadFab() : this.loadRoutes(); },

      tabSources({ add }) {
        switch (this.mapTab) {
          case 'showing':
            [SHOWING_MECHANISMS, ROUTES_MODES, ROUTES_ROUTES, ROUTES_PASTE, ROUTES_KINDS, ROUTES_MANIFEST].forEach(p => add(p));
            add(this.rendererPath, 'Renderer'); add(SHOWING_FRAME, 'Reference'); break;
          case 'fab':
            add(FAB_SIGNALS); add('docs/fab.md', 'Reference'); break;
        }
      },

      template: `
          <!-- ── Showing: how content moves, renders, and gets looked at ────
               Three questions, one table each: which link to send, over the
               address forms and reader pages it uses; how a file opens; and
               what a paste turns into. A row opens its card in the deck, which
               steps through every row of the six files. -->
          <section x-show="mapTab==='showing'">
            <div x-show="routesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="routesErr" class="text-base text-error font-mono" x-text="routesErr"></div>
            <template x-if="routes">
              <div data-at="show-strip">
                ${mapToolbar('', `<div class="flex items-center gap-1.5" role="radiogroup" aria-label="Question" data-slot="frame:selector">
                    <template x-for="q in showQuestions" :key="q.k">
                      <button type="button" role="radio" :aria-checked="showQ === q.k ? 'true' : 'false'" @click="showQ = q.k"
                              class="${mapChip} text-base" :class="showQ === q.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-lg" :class="q.icon"></i><span x-text="q.n"></span></button>
                    </template>
                  </div>`)}
                <!-- The links compared in one table, each over its address forms. -->
                <div x-show="showQ === 'send'" class="@container" data-part="list">
                  <div class="${LINKS_GRID} ${HEAD}"><span>Link</span><span>Use it when</span><span>Shows</span><span>Can't show</span>
                    <template x-for="o in showOpens" :key="o.value"><span x-text="o.label"></span></template></div>
                  <template x-for="l in showLinks" :key="l.key">
                    <div class="border-b border-base-300/70 py-2.5 cursor-pointer hover:bg-base-200/60" :class="showAt === 'link:' + l.key && 'bg-primary/10'" data-part="item" @click="openShow('link:' + l.key)">
                      <div class="${LINKS_GRID} text-base">
                        <button type="button" class="${NAME} flex gap-2" data-part="title">
                          <span class="w-5 shrink-0 text-center" x-html="showGlyph(l)"></span><span class="${LINE}" x-text="l.label"></span></button>
                        ${cell('Use it when', '<span x-text="l.use"></span>')}
                        ${cell('Shows', '<span x-text="l.reaches"></span>')}
                        ${cell("Can't show", '<span x-text="l.misses"></span>')}
                        <template x-for="o in showOpens" :key="o.value">
                          <span class="flex items-center gap-1.5" x-show="l.opens"><i class="ph-bold" :class="opensHas(l, o.value) ? 'ph-check' : 'ph-minus text-base-content/40'"></i>
                            <span class="@4xl:sr-only" x-text="o.label + (opensHas(l, o.value) ? '' : ': no')"></span></span>
                        </template>
                      </div>
                      <div x-show="l.modes.length" class="@4xl:pl-[13rem] px-2 pt-2" x-html="showFormsHtml(l)" @click="showGo($event)"></div>
                    </div>
                  </template>
                </div>
                <div x-show="showQ === 'open'" class="@container" data-part="list">
                  <div class="${FILES_GRID} ${HEAD}"><span>File</span><span>Links that show it</span><span>Opens as</span><span>A note can point at</span></div>
                  <template x-for="k in routes.kinds" :key="k.kind">
                    <div class="${FILES_GRID} ${ROW}" :class="showAt === 'kind:' + k.kind && 'bg-primary/10'" data-part="item" @click="openShow('kind:' + k.kind)">
                      <button type="button" class="${NAME}" data-part="title"><span class="${LINE}" x-text="k.label"></span></button>
                      ${cell('Links that show it', '<span class="flex flex-wrap gap-x-4 gap-y-1"><template x-for="l in showBy(k)" :key="l.key"><span class="flex gap-1.5"><span x-html="showGlyph(l)"></span><span x-text="l.label"></span></span></template></span>')}
                      <span class="min-w-0" :class="!showOpensAs(k) && '@max-4xl:hidden'"><span class="@4xl:hidden text-sm text-base-content/60 block">Opens as</span><span x-text="showOpensAs(k)"></span></span>
                      <span class="min-w-0" :class="!k.unit && '@max-4xl:hidden'"><span class="@4xl:hidden text-sm text-base-content/60 block">A note can point at</span><span x-text="k.unit"></span></span>
                    </div>
                  </template>
                </div>
                <div x-show="showQ === 'paste'"><div class="@container" data-part="list">
                  <div class="${PASTE_GRID} ${HEAD}"><span>Paste</span><span>Picks up</span><span>Turns into</span></div>
                  <template x-for="g in showPaste" :key="g.label">
                    <div>
                      <h3 x-show="g.label" class="px-2 pt-4 pb-1.5 text-base font-semibold border-b border-base-300/70" x-text="g.label"></h3>
                      <template x-for="p in g.rows" :key="p.surface">
                        <div class="${PASTE_GRID} ${ROW}" :class="showAt === 'paste:' + p.surface && 'bg-primary/10'" data-part="item" @click="openShow('paste:' + p.surface)">
                          <button type="button" class="${NAME}" data-part="title"><span class="${LINE}" x-text="p.name"></span></button>
                          ${cell('Picks up', '<span x-text="p.recognizes"></span>')}
                          ${cell('Turns into', '<span x-text="p.becomes"></span>')}
                        </div>
                      </template>
                    </div>
                  </template>
                </div></div>
              </div>
            </template>
          </section>
          <!-- ── FAB: what the FAB says about the view in front of the reader ──
               docs/fab-signals.csv, a row per tint, glyph and badge, grouped by
               the part of the FAB it changes, with the signals not yet built
               last. A row is the signal drawn on a FAB, and its card says what
               the signal means, when it shows and what a tap does.
               fab-signals.test.mjs holds the live rows to fab.js's markup. -->
          <section x-show="mapTab==='fab'">
            <div x-show="fabLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="fabErr" class="text-base text-error font-mono" x-text="fabErr"></div>
            <div x-show="fabGroups.length" data-fab-root data-pattern="linked-swiper" data-at="fab-strip"
                 x-effect="mapTab === 'fab' && fabIds && (iconSvgs, $nextTick(() => showMount($el)))">
              <div role="listbox" aria-label="FAB signals" data-slot="list" data-part="list">
                <template x-for="g in fabGroups" :key="g.key">
                  <div role="group" :aria-label="g.label">
                    <div class="sticky top-0 z-10 bg-base-200 px-2.5 py-1 flex items-center gap-2.5 text-sm font-semibold text-base-content/70"><h3 x-text="g.label + (g.key === 'glyph' ? ', the first that applies' : '')"></h3>
                      <!-- The glyph the ticked conditions leave showing. -->
                      <span x-show="g.key === 'glyph'" class="ml-auto inline-flex items-center gap-2.5" aria-live="polite" data-fab-try-shows><span class="sr-only" x-text="fabTryRow?.title"></span><span class="contents" x-html="fabTryHtml"></span><span class="size-5 @max-3xl:size-6"></span></span></div>
                    <template x-for="r in g.rows" :key="r.id">
                      <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === fabSel ? 0 : -1" :aria-selected="String(r.id === fabSel)"
                           :data-fab-signal="r.s.key"
                           class="flex cursor-pointer items-center gap-2.5 border-b border-base-200 px-2.5 py-1.5 hover:bg-base-200 aria-selected:bg-primary/10">
                        <span class="contents" x-html="fabPictureHtml(r.s)"></span>
                        <span class="min-w-0 flex-1 truncate text-base" x-text="r.title"></span>
                        <span x-show="fabLive.includes(r.id)" class="badge badge-sm badge-soft badge-primary shrink-0" data-title-tip="The FAB on this screen shows it now" data-fab-now>now</span>
                        <label x-show="FAB_GLYPHS.slice(0, -1).includes(r.id)" @click.stop class="ml-auto -my-1.5 -mr-2.5 flex min-w-11 shrink-0 cursor-pointer items-center justify-end self-stretch pr-2.5">
                          <input type="checkbox" class="checkbox checkbox-sm" :value="r.id" x-model="fabTry" :aria-label="'With ' + r.title"></label>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-part="detail"></div>
            </div>
          </section>
      `,

      routesLoading: false,
      routesErr: '',
      fabSignals: null, fabLoading: false, fabErr: '',
      showQ: 'send', // the question in view, a showQuestions key
      showAt: '', // the row last opened, marked in its table
      fabSel: null, // the FAB tab's row in view, a signal's key
      showRaw: {}, // each Showing file's text, for the row its tip peeks
      routePeek(r){ return window.SourcePeek?.addr(r.repo, r.ref || selRef(r.repo, r.path), r.path) || null; },

      loadRoutes(){
        this.loadPropsReg();
        return this.readOnce('routes', 'routes', 'Routes manifest', async gh => {
          const files = [ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES, SHOWING_MECHANISMS, ROUTES_KINDS, ROUTES_PASTE, SUBJECTS];
          const texts = await this.hubTexts(files, gh), [modes, routes, mechanisms, kinds, paste, subjects] = texts.slice(1).map(window.Csv.rows);
          const parsed = JSON.parse(texts[0]);
          if (!parsed?.grammar) throw new Error('no grammar block');
          this.showRaw = { ...this.showRaw, ...Object.fromEntries(files.map((f, i) => [f, texts[i]])) };
          // Most cells of these tables are blank on purpose: an empty one is
          // "this kind has none", and every x-show tests the string.
          parsed.showing.mechanisms = mechanisms;
          return Object.assign(parsed, { modes, routes, kinds, paste, subjects });
        });
      },
      loadFab(){
        this.loadPropsReg();
        return this.readOnce('fabSignals', 'fab', 'FAB signals', async gh => {
          const [text] = await this.hubTexts([FAB_SIGNALS], gh), rows = window.Csv.rows(text);
          this.showRaw = { ...this.showRaw, [FAB_SIGNALS]: text };
          this.loadIconSvgs(rows.map(r => r.icon).filter(i => i?.endsWith('.svg')));
          return rows;
        });
      },
      // The manifest names its own renderer; the fallback is what the header
      // shows before the fetch lands, and it is the same file either way.
      get rendererPath(){ return this.routes?.renderer || 'pages/toss-render.html'; },
      // ── Showing and FAB: a list over a strip of cards each ───────────────
      // A row is { id, title, glyph, mono, aside, m }, in a group; its card is
      // drawn from the record the row stands for, and the card's first link
      // is that record's line in its file, peeked alone (iconRowAt).
      get showGroups(){
        const r = this.routes;
        if (!r) return [];
        const g = (key, label, rows) => ({ key, label, rows });
        return [
          g('links', 'Links', (r.showing?.mechanisms || []).map(m => ({ id: 'link:' + m.key, title: m.label, glyph: this.ICON_WORDS[m.glyph], m }))),
          g('grammar', 'Grammar', r.grammar ? [{ id: 'grammar:form', title: r.grammar.form, mono: true }] : []),
          g('modes', 'Modes', (r.modes || []).map(m => ({ id: 'mode:' + m.param, title: m.form, mono: true }))),
          g('routes', 'Routes', (r.routes || []).map(x => ({ id: 'route:' + x.key, title: '#' + x.key + '=', mono: true, aside: x.path.split('/').pop() }))),
          g('paste', 'Paste', (r.paste || []).map(p => ({ id: 'paste:' + p.surface, title: p.surface }))),
          g('kinds', 'Kinds', (r.kinds || []).map(k => ({ id: 'kind:' + k.kind, title: k.label, aside: k.view }))),
        ].filter(x => x.rows.length);
      },
      showQuestions: [
        { k: 'send', n: 'Send a link', icon: 'ph-paper-plane-tilt' },
        { k: 'open', n: 'Open a file', icon: 'ph-file' },
        { k: 'paste', n: 'Paste', icon: 'ph-clipboard-text' },
      ],
      // The links, each with the address forms that carry content its way: a
      // link's own format names one form (#gh=, #gz=), and every form with the
      // same `carries` goes with it. Two keys for one form share a line.
      get showLinks(){
        const r = this.routes, modes = r?.modes || [];
        // A mode with no trust of its own (?src=) is a reader page's input, not
        // the toss's, and #url= carries a hosted page's address, not the page.
        const input = x => x.trust === 'n/a', hosted = x => ['url', 'u'].includes(x.param);
        return (r?.showing?.mechanisms || []).map(m => {
          const own = modes.find(x => String(m.form).includes('#' + x.param + '=')), like = own ? modes.filter(x => x.carries === own.carries) : [];
          return { ...m, modes: like.filter(x => !input(x) && !hosted(x)), inputs: like.filter(input), hosted: like.filter(hosted) };
        });
      },
      get showPaste(){
        const by = new Map();
        for (const p of this.routes?.paste || []) {
          const [, head, name] = p.surface.match(/^([^:]+): (.+)$/) || [null, '', p.surface];
          const label = head || 'A place that reads a paste';
          if (!by.has(label)) by.set(label, []);
          by.get(label).push({ ...p, name: this.showCap(name) });
        }
        return [...by].map(([label, rows]) => ({ label, rows }));
      },
      showGlyph(l){ return this.ICON_WORDS[l.glyph] ? esc(this.ICON_WORDS[l.glyph]) : '<i class="ph ph-camera text-lg"></i>'; },
      showBy(k){
        const keys = String(k.shown_by || '').split(';');
        return (this.routes?.showing?.mechanisms || []).filter(m => keys.includes(m.key));
      },
      // The mode a kind opens in, and its reader page where that is not the toss
      // itself, which the row's links already name.
      showOpensAs(k){
        const path = (this.routes?.routes || []).find(x => x.key === k.route)?.path || '';
        return [k.view, path !== this.rendererPath && path.split('/').pop()].filter(Boolean).join(', in ');
      },
      showGo(e){
        const b = e.target.closest('[data-show-go]');
        if (b) { e.stopPropagation(); this.openShow(b.dataset.showGo); return; }
        const c = e.target.closest('[data-show-copy]');
        if (c) this.deckCopy(c.dataset.showCopy, 'Copied');
      },
      showFormsHtml(l){
        const go = (id, t) => `<button type="button" class="${FORM}" data-show-go="${esc(id)}">${esc(t)}</button>`;
        const line = (label, inner) => `<div class="flex flex-wrap items-center gap-1.5"><span class="text-sm text-base-content/60 w-28 shrink-0">${label}</span>${inner}</div>`;
        const routes = l.modes.some(m => m.param === '<route>') ? this.routes.routes : [];
        const key = m => (m.form.startsWith('?') ? '?' : '#') + m.param + '=';
        // Two keys that take the same value are one form: #url= and its alias #u=.
        const formsOf = modes => {
          const same = new Map();
          for (const m of modes) if (m.param !== '<route>') {
            const v = m.form.slice(key(m).length);
            same.set(v, [...(same.get(v) || []), m]);
          }
          return [...same.values()].map(g => go('mode:' + g[0].param, g.map(key).join(' or '))).join('');
        };
        return `<div class="flex flex-col gap-1.5">` + line('Address', formsOf(l.modes) + (l.form.includes('[?top]') ? go('link:' + l.key, '?top') : '')
            + (routes.length && this.routes.grammar ? go('mode:<route>', '#<route>=') + go('grammar:form', this.routes.grammar.form) : ''))
          + (l.hosted.length ? line('A hosted page', formsOf(l.hosted)) : '')
          + (routes.length ? line('Reader pages', routes.map(x => go('route:' + x.key, '#' + x.key + '=')).join('') + formsOf(l.inputs)) : '') + '</div>';
      },
      // Every row of the six files, one card at a time, from the row tapped.
      async openShow(id){
        if (!window.swipeDeck) await gh.load('kits/swipe-deck.js');
        const list = this.showRows;
        const d = window.swipeDeck.open({
          count: list.length, start: Math.max(0, list.findIndex(r => r.id === id)), title: 'Showing', icon: 'ph-paper-plane-tilt',
          innerClass: 'w-full',
          onSlide: i => {
            const id = this.showAt = list[i].id, kind = id.split(':')[0];
            this.showQ = { kind: 'open', paste: 'paste' }[kind] || 'send';
          },
          index: i => ({ title: list[i].title, group: list[i].id.split(':')[0] }),
          render: (i, el) => {
            el.innerHTML = `<h2 class="mb-4 text-xl font-semibold wrap-anywhere" data-show-deck-title>${esc(list[i].title)}</h2>` + this.showCard(list[i].id);
            el.onclick = e => {
              const b = e.target.closest('[data-show-go]');
              if (b) { e.stopPropagation(); d.deck.go(list.findIndex(r => r.id === b.dataset.showGo), 'instant'); }
              else this.showGo(e);
            };
          },
        });
      },
      get showRows(){ return this.showGroups.flatMap(g => g.rows); },
      get showIds(){ return this.showRows.map(r => r.id).join(' '); },
      // The two marks a link carries, labelled by docs/vocabularies.csv
      // once it has loaded and by their keys until then.
      OPENS_ICON: { branch: 'ph-git-branch', tokenless: 'ph-globe-simple' },
      get showOpens(){
        const vocab = (this.propsReg?.vocab || []).filter(x => x.registry === 'showing-mechanisms' && x.property === 'opens');
        const rows = vocab.length ? vocab : Object.keys(this.OPENS_ICON).map(value => ({ value, label: value, gloss: '' }));
        return rows.map(v => ({ value: v.value, label: v.label, gloss: v.gloss, icon: this.OPENS_ICON[v.value] || 'ph-check' }));
      },
      opensHas(m, k){ return String(m?.opens || '').split(';').map(x => x.trim()).includes(k); },
      // What a toss handles: its keys in the row's order, each labelled and
      // glossed by docs/vocabularies.csv, or named by its key until that loads.
      showHandles(m){
        const vocab = (this.propsReg?.vocab || []).filter(x => x.registry === 'showing-mechanisms' && x.property === 'handles');
        return String(m?.handles || '').split(';').map(x => x.trim()).filter(Boolean)
          .map(k => vocab.find(v => v.value === k) || { value: k, label: k, gloss: '' });
      },
      get fabGroups(){
        const part = s => s.status !== 'live' ? 'planned' : s.part === 'tint' || s.part === 'glyph' ? s.part : 'badge';
        const rank = id => { const i = this.FAB_GLYPHS.indexOf(id); return i < 0 ? 99 : i; };
        const rows = (this.fabSignals || []).map(s => ({ id: s.key, title: s.label, s }));
        return this.FAB_PARTS.map(p => ({ key: p.k, label: p.n, rows: rows.filter(r => part(r.s) === p.k) }))
          .map(g => g.key === 'glyph' ? { ...g, rows: [...g.rows].sort((a, b) => rank(a.id) - rank(b.id)) } : g).filter(g => g.rows.length);
      },
      // The glyph the FAB draws is the first of these that applies, the order
      // of the test in fab.js's button; fab-signals.test.mjs holds the two together.
      FAB_GLYPHS: ['glyph-link-drop', 'glyph-pad-aim', 'glyph-highlighter', 'glyph-frisbee', 'glyph-sidebar'],
      // The signals the FAB on this screen is wearing, read from the FAB itself.
      get fabLive(){
        const el = document.querySelector('[x-data="fab()"]'), f = el && window.Alpine?.$data?.(el);
        if (!f) return [];
        const on = [f.linkDrop, f.padAim, f.selOffer, f.offRef, true].findIndex(Boolean);
        return [f.offRef ? 'tint-off-branch' : 'tint-default', this.FAB_GLYPHS[on],
          !f.hasToken && !f.docked && 'badge-no-token', f.newer && !f.docked && 'badge-newer',
          f.pageWalks?.length && !f.docked && !f.tuckNow && !f.padOn && 'badge-walkthrough'].filter(Boolean);
      },
      // The conditions ticked in the Glyph group, and the one glyph they leave:
      // the first that applies, in the FAB's own order. Off-branch also gives a
      // glyph that takes the FAB's colour the off-branch one. Until a box is
      // ticked they are the conditions this screen's FAB is in.
      fabTicked: null,
      get fabTry(){ return this.fabTicked || this.fabLive.filter(id => this.FAB_GLYPHS.slice(0, -1).includes(id)); },
      set fabTry(ids){ this.fabTicked = ids; },
      get fabTryRow(){
        const id = this.FAB_GLYPHS.find(k => this.fabTry.includes(k)) || this.FAB_GLYPHS.at(-1);
        return this.fabRows.find(r => r.id === id) || null;
      },
      get fabTryHtml(){
        const s = this.fabTryRow?.s;
        return s ? this.fabPictureHtml(this.fabTry.includes('glyph-frisbee') ? { ...s, tone: 'warning' } : s) : '';
      },
      get fabRows(){ return this.fabGroups.flatMap(g => g.rows); },
      get fabIds(){ return this.fabRows.map(r => r.id).join(' '); },
      subjectLabel(key){ return (this.routes?.subjects || []).find(s => s.key === key)?.label || key; },
      showSrc(path, key = '', icon = 'ph-file', label = ''){
        const repo = this.hub(), ref = useRef();
        const { line, passage } = key ? this.iconRowAt(this.showRaw[path] || '', key) : { line: 0, passage: '' };
        const addr = window.SourcePeek?.addr(repo, ref, path) || '';
        return { icon, label: label || path.split('/').pop(), plain: !!label, passage,
          href: window.RepoAddress.github.blob(repo, ref, path) + (line ? '?plain=1#L' + line : ''),
          peek: passage ? addr + '#' + key : addr || null };
      },
      showCap(s){ s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); },
      // One card: what leads it, then a heading over each field that has a
      // value, then its links, the row's own source first.
      showArticle(o){
        const esc = window.esc;
        const field = ([label, html]) => html ? '<div class="flex flex-col gap-1"><h3 class="text-sm font-semibold text-base-content/60">'
          + esc(label) + '</h3><div class="wrap-anywhere">' + html + '</div></div>' : '';
        const link = l => '<a href="' + esc(l.href) + '"' + (l.peek ? ' data-peek="' + esc(l.peek) + '"' : '')
          + ' target="_blank" rel="noopener" class="flex w-fit max-w-full items-baseline gap-1.5 text-base-content/70 hover:text-primary">'
          + '<i class="ph ' + esc(l.icon) + ' shrink-0 self-center" aria-hidden="true"></i><span class="truncate'
          + (l.plain ? '' : ' font-mono') + '">' + esc(l.label) + '</span></a>';
        const links = (o.links || []).filter(Boolean);
        for (const l of links) if (l.passage && l.peek) window.SourcePeek?.seed(l.peek, l.passage, 'markdown');
        return '<article class="flex flex-col gap-4 text-base leading-relaxed">' + (o.top || '')
          + (o.lead ? '<p>' + esc(o.lead) + '</p>' : '')
          + (o.when ? '<p>' + esc(o.when) + '</p>' : '')
          + (o.fields || []).map(field).join('')
          + (links.length ? '<div class="flex min-w-0 flex-col gap-1">' + links.map(link).join('') + '</div>' : '')
          + '</article>';
      },
      // An address to copy: one line that scrolls inside itself.
      showCode(text){
        const esc = window.esc;
        return text ? '<div class="flex min-w-0 items-center gap-2"><code class="min-w-0 grow overflow-x-auto whitespace-nowrap rounded-md bg-base-200 px-2 py-1">'
          + esc(text) + '</code><button type="button" class="btn btn-ghost btn-sm btn-square shrink-0" data-show-copy="' + esc(text)
          + '" aria-label="Copy" data-title-tip="Copy"><i class="ph ph-copy text-lg" aria-hidden="true"></i></button></div>' : '';
      },
      showCard(id){
        const esc = window.esc, r = this.routes || {};
        const at = String(id).indexOf(':'), kind = String(id).slice(0, at), key = String(id).slice(at + 1);
        if (kind === 'link') {
          const m = (r.showing?.mechanisms || []).find(x => x.key === key);
          if (!m) return '';
          const marks = '<div class="flex flex-wrap gap-x-4 gap-y-1">' + this.showOpens.map(o => {
            const y = this.opensHas(m, o.value);
            return '<span class="relative inline-flex items-center gap-1' + (y ? '' : ' text-base-content/50') + '"><i class="ph-bold text-lg '
              + (y ? 'ph-check text-success' : 'ph-minus') + '" aria-hidden="true"></i>' + esc(o.label)
              + '<span class="sr-only">' + (y ? ', yes' : ', no') + '</span></span>';
          }).join('') + '</div>';
          const handles = this.showHandles(m).map(h => '<li><span class="font-medium">' + esc(h.label) + '</span>'
            + (h.gloss ? '<span class="text-base-content/70">: ' + esc(h.gloss) + '</span>' : '') + '</li>').join('');
          return this.showArticle({ top: marks, fields: [['Shows', esc(m.reaches)], ['Use it when', esc(m.use)], ['Can\'t show', esc(m.misses)],
            ['Handles', handles ? '<ul class="flex list-disc flex-col gap-1 pl-5">' + handles + '</ul>' : ''],
            ['Link format', this.showCode(m.form)]],
            links: [this.showSrc(SHOWING_MECHANISMS, m.key)] });
        }
        if (kind === 'grammar') {
          const g = r.grammar || {};
          return this.showArticle({ top: this.showCode(g.form), lead: g.role, fields: [['Precedence', esc(r.precedence)]],
            links: [this.showSrc(ROUTES_MANIFEST), ...(g.usedBy || []).map(u => this.showSrc(u.path, '', 'ph-arrow-square-out', u.where))] });
        }
        if (kind === 'mode') {
          const m = (r.modes || []).find(x => x.param === key);
          return m ? this.showArticle({ top: this.showCode(m.form), lead: m.note,
            fields: [['Content', esc(m.carries)], ['Trust', esc(this.showCap(m.trust) + ' · ' + m.sandbox)], ['Who can open it', esc(this.showCap(m.reach))]],
            links: [this.showSrc(ROUTES_MODES, m.param)] }) : '';
        }
        if (kind === 'route') {
          const x = (r.routes || []).find(y => y.key === key);
          return x ? this.showArticle({ lead: x.renders, fields: [['Example', this.showCode(x.example)]],
            links: [this.showSrc(ROUTES_ROUTES, x.key), x.doc && this.showSrc(x.doc, '', 'ph-book-open'),
              { icon: 'ph-github-logo', label: x.path.split('/').pop(), href: this.routeGh(x), peek: this.routePeek(x) }] }) : '';
        }
        if (kind === 'paste') {
          const p = (r.paste || []).find(y => y.surface === key);
          return p ? this.showArticle({ fields: [['Gesture', esc(p.gesture)], ['Picks up', esc(p.recognizes)], ['Turns into', esc(p.becomes)], ['Everything else', esc(p.declines_to)]],
            links: [this.showSrc(ROUTES_PASTE, p.surface), p.path && this.showSrc(p.path, '', 'ph-github-logo'),
              p.gate && this.showSrc(p.gate, '', 'ph-shield-check')] }) : '';
        }
        if (kind === 'kind') {
          const k = (r.kinds || []).find(y => y.kind === key);
          if (!k) return '';
          const by = (k.shown_by || '').split(';').filter(Boolean)
            .map(m => `<button type="button" class="link link-primary" data-show-go="link:${esc(m)}">${esc((r.showing?.mechanisms || []).find(x => x.key === m)?.label || m)}</button>`);
          return this.showArticle({ fields: [['Subject', esc(this.subjectLabel(k.subject))],
            ['Detected by', esc(k.detect + (k.exclusive ? ', ahead of any default mode a host sets' : ''))],
            ['Opens as', esc(k.view)], ['Route', k.route ? `<button type="button" class="link link-primary font-mono" data-show-go="route:${esc(k.route)}">#${esc(k.route)}=</button>` : ''],
            ['Smallest part', esc(this.showCap(k.unit))], ['Part address', this.showCode(k.address)],
            ['Links that show it', by.join(', ')], ['Note target', k.aim ? esc(k.aim_label + ': ' + k.aim_hint) : '']],
            links: [this.showSrc(ROUTES_KINDS, k.kind), k.kit && this.showSrc(k.kit, '', 'ph-puzzle-piece')] });
        }
        return '';
      },
      // The two signals a drag answers with a drop or a release, not a tap.
      FAB_GESTURE: { 'glyph-link-drop': 'Dropping the link', 'glyph-pad-aim': 'Letting go' },
      fabCard(key){
        const s = (this.fabSignals || []).find(x => x.key === key);
        if (!s) return '';
        const esc = window.esc;
        return this.showArticle({ top: this.fabPictureHtml(s, true), lead: s.gloss, when: s.when && 'When ' + s.when,
          fields: [[this.FAB_GESTURE[s.key] || 'Tapping it', esc(this.showCap(s.note))]],
          links: [this.showSrc(FAB_SIGNALS, s.key)] });
      },
      // The FAB tab's list and strip: Peeves' wiring (peeveMount).
      showMount(root){
        return this.strip(root, { sel: 'fabSel', rows: () => this.fabRows, noun: 'signal', splitter: 'map-fab', listMax: 'max-h-[45dvh]',
          name: r => ({ code: this.fabGroups.find(g => g.rows.some(x => x.id === r.id))?.label || '', title: r.title || '' }),
          // Full screen there is no head row, so the card names its row.
          card: (r, el, full) => (full ? '<h2 class="mb-4 text-xl font-semibold" data-show-deck-title>' + window.esc(r.title) + '</h2>' : '') + this.fabCard(r.id),
          deck: { title: 'FAB', icon: 'ph-sidebar-simple' } });
      },
      // How one signal's FAB is drawn. Whole class strings, so the stylesheet
      // can see every one. A glyph whose tone is `tint` takes the FAB's own
      // colour, drawn here as the default branch's; a badge sits on a FAB
      // showing nothing else.
      FAB_TONES: {
        primary: { disc: 'bg-primary/10 border-primary/20', swatch: 'bg-primary/25 border-primary/50', ink: 'text-primary', badge: 'bg-primary text-primary-content' },
        warning: { disc: 'bg-warning/10 border-warning/20', swatch: 'bg-warning/40 border-warning/70', ink: 'text-warning', badge: 'bg-warning text-warning-content' },
        error: { disc: 'bg-error/10 border-error/20', ink: 'text-error', badge: 'bg-error text-error-content' },
        info: { disc: 'bg-info/10 border-info/20', ink: 'text-info', badge: 'bg-info text-info-content' },
        accent: { disc: 'bg-accent/10 border-accent/20', ink: 'text-accent', badge: 'bg-accent text-accent-content' },
        success: { disc: 'bg-success/10 border-success/20', ink: 'text-success', badge: 'bg-success text-success-content' },
      },
      fabTone(r){
        const own = r.part === 'tint' || r.part === 'glyph';
        return this.FAB_TONES[own && r.tone !== 'tint' ? r.tone : 'primary'] || this.FAB_TONES.primary;
      },
      fabBadge(r){ return (this.FAB_TONES[r.tone] || this.FAB_TONES.primary).badge; },
      fabGlyph(r){
        if (r.part === 'tint') return {};
        if (r.part !== 'glyph') return { ph: 'ph-sidebar-simple opacity-40' };
        return String(r.icon || '').endsWith('.svg') ? { mask: this.iconSvgs[r.icon]?.src || '' } : { ph: r.icon };
      },
      // A signal drawn on a FAB, as HTML: the list's row mark, or the card's
      // larger one. Whole class strings, so the stylesheet can see each.
      fabPictureHtml(r, big = false){
        const esc = window.esc, tone = this.fabTone(r), g = this.fabGlyph(r);
        const fill = r.part === 'tint' ? (tone.swatch || tone.disc) : tone.disc;
        const ink = g.ph ? '<i class="ph ' + esc(g.ph) + ' ' + tone.ink + (big ? ' text-3xl' : ' text-base') + '"></i>'
          : g.mask ? '<span class="inline-block bg-current [mask:var(--mark)_center/contain_no-repeat] ' + (big ? 'size-8 ' : 'size-4 ') + tone.ink
            + '" style="--mark:url(&quot;' + esc(g.mask) + '&quot;)"></span>' : '';
        const corner = r.part === 'top-right' ? '-top-1.5 -right-1.5' : r.part === 'bottom-right' ? '-bottom-1.5 -right-1.5' : r.part === 'top-left' ? '-top-1.5 -left-1.5' : '';
        // The newer-commits badge carries its count; 3 stands for one here.
        const count = big && r.key === 'badge-newer' ? '<span class="text-xs font-semibold">3</span>' : '';
        // The ring fab.js draws round the FAB for these two.
        const ring = r.key === 'glyph-link-drop' ? ' ring-[var(--color-info)]' : r.key === 'glyph-highlighter' ? ' ring-[var(--color-primary)]' : '';
        const badge = corner ? '<span class="absolute flex items-center justify-center rounded-full ring-2 ring-[var(--color-base-100)] '
          + (big ? 'h-6 min-w-6 px-1 gap-0.5 ' : 'size-3.5 ') + corner + ' ' + this.fabBadge(r) + '"><i class="ph ' + esc(r.icon) + (big ? ' text-sm' : ' text-[8px]') + '"></i>' + count + '</span>' : '';
        return '<span class="relative flex shrink-0 items-center justify-center border ' + (big ? 'size-14 rounded-2xl ' : 'size-7 rounded-lg ')
          + fill + (ring ? ' ring-2 ring-offset-2 ring-offset-[var(--color-base-100)]' + ring : '') + '" aria-hidden="true">' + ink + badge + '</span>';
      },
      routeGh(r){ return window.RepoAddress.github.blob(r.repo, r.ref || selRef(r.repo, r.path), r.path); },
    };
  });
}
if (window.Alpine?.data) registerMapShowing();
else document.addEventListener('alpine:init', registerMapShowing);
(window.__mapParts = window.__mapParts || {}).showing = true;
