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
      ROUTES_PASTE, selRef, FAB_SIGNALS,
    } = window.MapUi;

    // The Showing tab's prose frame: the argument behind the manifest, listed
    // in the tab's About as its reference.
    const SHOWING_FRAME = 'docs/showing.md';
    const SHOW_SWIPER = new WeakMap(), SHOW_DECK = new WeakMap();

    return {
      init() { this.partOpened('showing', this); },
      tabAbout() { return { notes: [this.mapTab === 'showing' && this.routes?.showing?.note] }; },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'showing': case 'fab':
            P.push(this.loadRoutes()); break;
        }
        return Promise.all(P);
      },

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
               One list over a strip of cards (html-style rule 11, the
               linked-swiper kit). The list runs the links that show a change
               (docs/showing-mechanisms.csv), then the address grammar,
               toss-render's delivery modes and toss routes, the surfaces that
               read a paste, and the file kinds a renderer recognizes. A row is
               one line; its card holds the rest and names the row's source. -->
          <section x-show="mapTab==='showing'">
            <div x-show="routesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="routesErr" class="text-base text-error font-mono" x-text="routesErr"></div>
            <div x-show="showGroups.length" data-show-root data-pattern="linked-swiper" data-at="show-strip"
                 x-effect="mapTab === 'showing' && showIds && (propsReg, $nextTick(() => showMount($el, 'show')))">
              <div data-show-list role="listbox" aria-label="Showing" data-slot="list" data-part="list">
                <template x-for="g in showGroups" :key="g.key">
                  <div role="group" :aria-label="g.label">
                    <h3 class="sticky top-0 z-10 flex items-center gap-2 bg-base-200 px-2.5 py-1 text-sm font-semibold text-base-content/70">
                      <span class="min-w-0 flex-1" x-text="g.label"></span>
                      <template x-for="o in (g.key === 'links' ? showOpens : [])" :key="o.value">
                        <i class="ph w-6 shrink-0 text-center text-base" :class="o.icon" :data-title-tip="o.label + ': ' + o.gloss" :aria-label="o.label"></i>
                      </template>
                    </h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === showSel ? 0 : -1" :aria-selected="String(r.id === showSel)"
                           class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                        <span x-show="r.glyph" class="w-5 shrink-0 text-center" aria-hidden="true" x-text="r.glyph"></span>
                        <span class="min-w-0 flex-1 truncate text-base" :class="r.mono && 'font-mono'" x-text="r.title"></span>
                        <template x-for="o in (r.m ? showOpens : [])" :key="o.value">
                          <i class="ph-bold w-6 shrink-0 text-center" role="img"
                             :class="opensHas(r.m, o.value) ? 'ph-check text-success' : 'ph-minus text-base-content/40'"
                             :aria-label="o.label + (opensHas(r.m, o.value) ? ', yes' : ', no')"></i>
                        </template>
                        <span x-show="r.aside" class="shrink-0 font-mono text-sm text-base-content/60" x-text="r.aside"></span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-show-card data-part="detail"></div>
            </div>
          </section>
          <!-- ── FAB: what the FAB says about the view in front of the reader ──
               docs/fab-signals.csv, a row per tint, glyph and badge, grouped by
               the part of the FAB it changes, with the signals not yet built
               last. A row is the signal drawn on a FAB, and its card says what
               the signal means, when it shows and what a tap does.
               fab-signals.test.mjs holds the live rows to fab.js's markup. -->
          <section x-show="mapTab==='fab'">
            <div x-show="routesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="routesErr" class="text-base text-error font-mono" x-text="routesErr"></div>
            <div x-show="fabGroups.length" data-fab-root data-pattern="linked-swiper" data-at="fab-strip"
                 x-effect="mapTab === 'fab' && fabIds && (iconSvgs, $nextTick(() => showMount($el, 'fab')))">
              <div data-show-list role="listbox" aria-label="FAB signals" data-slot="list" data-part="list">
                <template x-for="g in fabGroups" :key="g.key">
                  <div role="group" :aria-label="g.label">
                    <h3 class="sticky top-0 z-10 bg-base-200 px-2.5 py-1 text-sm font-semibold text-base-content/70" x-text="g.label"></h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === fabSel ? 0 : -1" :aria-selected="String(r.id === fabSel)"
                           :data-fab-signal="r.s.key"
                           class="flex cursor-pointer items-center gap-2.5 border-b border-base-200 px-2.5 py-1.5 hover:bg-base-200 aria-selected:bg-primary/10">
                        <span class="contents" x-html="fabPictureHtml(r.s)"></span>
                        <span class="min-w-0 flex-1 truncate text-base" x-text="r.title"></span>
                        <span x-show="fabLive.includes(r.id)" class="badge badge-sm badge-soft badge-primary shrink-0" data-title-tip="The FAB on this screen shows it now" data-fab-now>now</span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-show-card data-part="detail"></div>
            </div>
          </section>
      `,

      routesLoading: false,
      routesErr: '',
      showSel: null, // the Showing row in view, as `group:key`
      fabSel: null, // the FAB tab's row in view, a signal's key
      showRaw: {}, // each Showing file's text, for the row its tip peeks
      routePeek(r){ return window.SourcePeek?.addr(r.repo, r.ref || selRef(r.repo, r.path), r.path) || null; },

      async loadRoutes(){
        if (this.routes || this.routesLoading) return;
        this.routesLoading = true;
        this.routesErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          this.loadPropsReg();
          const [raw, modes, routes, mechanisms, kinds, paste, subjects, fab] = await Promise.all(
            [ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES, SHOWING_MECHANISMS,
             ROUTES_KINDS, ROUTES_PASTE, SUBJECTS, FAB_SIGNALS]
              .map(p => gh.get(p).then(r => r.text)));
          const parsed = JSON.parse(raw);
          if (!parsed || !parsed.grammar) throw new Error('no grammar block');
          window.SourcePeek?.seed(this.peek(ROUTES_MANIFEST), raw);
          this.showRaw = { [SHOWING_MECHANISMS]: mechanisms, [FAB_SIGNALS]: fab, [ROUTES_KINDS]: kinds,
            [ROUTES_MODES]: modes, [ROUTES_ROUTES]: routes, [ROUTES_PASTE]: paste };
          parsed.modes = window.Csv.rows(modes);
          parsed.routes = window.Csv.rows(routes);
          // `handles` is the toss's alone, so a blank cell is a link with no
          // cases of its own rather than a gap; the card tests the string.
          parsed.showing.mechanisms = window.Csv.rows(mechanisms);
          parsed.subjects = window.Csv.rows(subjects);
          // Most cells here are blank on most rows, deliberately: aim is
          // carried by one kind of eleven and kit by three, so an empty cell
          // is "this kind has none" rather than a gap. Every x-show below tests
          // the string, so the blanks render as absence.
          parsed.kinds = window.Csv.rows(kinds);
          // `path` is blank on the form-field row, which names a browser
          // behavior rather than a file of ours; the template tests the string,
          // so the row renders without a link rather than with a broken one.
          parsed.paste = window.Csv.rows(paste);
          // A drawn mark is read into iconSvgs, the store the Icons subview
          // paints from, so a mark either view has read is not read twice.
          parsed.fab = window.Csv.rows(fab);
          parsed.fab.filter(r => String(r.icon || '').endsWith('.svg') && !this.iconSvgs[r.icon]).forEach(r =>
            gh.get(r.icon).then(j => { this.iconSvgs = { ...this.iconSvgs,
              [r.icon]: { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(j.text), mask: /currentColor/.test(j.text) } }; })
              .catch(() => {}));
          this.routes = parsed;
        } catch (e) {
          this.routesErr = 'Routes manifest load failed: ' + (e?.message || e);
        } finally { this.routesLoading = false; }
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
        const rows = (this.routes?.fab || []).map(s => ({ id: s.key, title: s.label, s }));
        return this.FAB_PARTS.map(p => ({ key: p.k, label: p.n, rows: rows.filter(r => part(r.s) === p.k) }))
          .map(g => g.key === 'glyph' ? { ...g, label: 'Glyph, the first that applies', rows: [...g.rows].sort((a, b) => rank(a.id) - rank(b.id)) } : g).filter(g => g.rows.length);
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
            ['Link format', this.showCode(m.form)], ['Full notes', esc(m.narrative)]],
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
            .map(m => (r.showing?.mechanisms || []).find(x => x.key === m)?.label || m);
          return this.showArticle({ fields: [['Subject', esc(this.subjectLabel(k.subject))],
            ['Detected by', esc(k.detect + (k.exclusive ? ', ahead of any default mode a host sets' : ''))],
            ['Opens as', esc(k.view)], ['Route', k.route ? '<code>#' + esc(k.route) + '=</code>' : ''],
            ['Smallest part', esc(this.showCap(k.unit))], ['Part address', this.showCode(k.address)],
            ['Links that show it', esc(by.join(', '))], ['Note target', k.aim ? esc(k.aim_label + ': ' + k.aim_hint) : '']],
            links: [this.showSrc(ROUTES_KINDS, k.kind), k.kit && this.showSrc(k.kit, '', 'ph-puzzle-piece')] });
        }
        return '';
      },
      // The two signals a drag answers with a drop or a release, not a tap.
      FAB_GESTURE: { 'glyph-link-drop': 'Dropping the link', 'glyph-pad-aim': 'Letting go' },
      fabCard(key){
        const s = (this.routes?.fab || []).find(x => x.key === key);
        if (!s) return '';
        const esc = window.esc;
        return this.showArticle({ top: this.fabPictureHtml(s, true), lead: s.gloss,
          fields: [['Appears when', esc(this.showCap(s.when))], [this.FAB_GESTURE[s.key] || 'Tapping it', esc(this.showCap(s.note))]],
          links: [this.showSrc(FAB_SIGNALS, s.key)] });
      },
      // One list and one strip, for either tab: Peeves' wiring (peeveMount),
      // with the rows, the selection and the card the tab's own.
      async showMount(root, which){
        const fab = which === 'fab', selKey = fab ? 'fabSel' : 'showSel';
        const rows = () => fab ? this.fabRows : this.showRows;
        if (!root || !rows().length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        if (!rows().some(r => r.id === this[selKey])) this[selKey] = rows()[0].id;
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = SHOW_SWIPER.get(root);
        if (had) { had.mount(); this.queueComponentFrames(); return; }
        const card = id => fab ? this.fabCard(id) : this.showCard(id);
        const group = id => (fab ? this.fabGroups : this.showGroups).find(g => g.rows.some(r => r.id === id));
        const drawn = el => { for (const b of el.querySelectorAll('[data-show-copy]')) b.addEventListener('click', () => this.deckCopy(b.dataset.showCopy, 'Copied')); };
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-show-list]'), detail: root.querySelector('[data-show-card]'),
          key: 'row', noun: fab ? 'signal' : 'row', dragSplitter: fab ? 'map-fab' : 'map-showing', listMax: fab ? 'max-h-[45dvh]' : 'max-h-[min(30dvh,13rem)]',
          ids: () => rows().map(r => r.id), sel: () => this[selKey],
          name: id => ({ code: group(id)?.label || '', title: rows().find(r => r.id === id)?.title || '' }),
          body: id => card(id), drawn,
          onPick: (id, via) => {
            this[selKey] = id;
            const d = SHOW_DECK.get(root);
            if (d && via !== 'deck') d.deck.go(rows().findIndex(r => r.id === id), 'instant');
          },
          deck: () => {
            const list = rows();
            SHOW_DECK.set(root, window.swipeDeck.open({
              count: list.length, start: Math.max(0, list.findIndex(r => r.id === this[selKey])),
              title: fab ? 'FAB' : 'Showing', icon: fab ? 'ph-sidebar-simple' : 'ph-paper-plane-tilt',
              index: i => ({ title: list[i].title }),
              // Full screen there is no head row, so the card names its row.
              render: (i, el) => { el.innerHTML = '<h2 class="mb-4 text-xl font-semibold" data-show-deck-title>' + window.esc(list[i].title) + '</h2>' + card(list[i].id); drawn(el); },
              onSlide: i => sw.pick(list[i].id), onClose: () => SHOW_DECK.delete(root),
            }));
          },
        });
        SHOW_SWIPER.set(root, sw);
        window.addEventListener('resize', () => { if (this.mapTab === (fab ? 'fab' : 'showing')) this.paneFit(root, 320); });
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
