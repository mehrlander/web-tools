// map-model.js: the Map's Model tab (map.js, MAP_PARTS), in a file of its own.
// The UI taxonomy as a tree, each term a row, beside or over a strip of cards,
// one a term, with a wireframe of each body pattern.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapModel() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'model',
        shape: 'collection',
        row: 'One term of the page model: a part of a page, a kind of object or collection, or an arrangement that joins them.',
        key: 'the key of the term in MODEL_TREE, such as body:list, dim:frame, part:item or family:object; Shell, Page and Overlay have none',
        sources: [
          { source: 'memory:MODEL_TREE', kind: 'browser', role: 'base', note: 'the terms, written in the code, with where each stands in the tree; MODEL_FAMILIES says what Object, Collection and Arrangement mean' },
          { source: 'mehrlander/web-tools:data/ui-units/codes.csv', kind: 'file', role: 'joined', on: 'code, on the rows whose axis is body', note: 'name, meaning and test of a body pattern; a pattern with no row is left out of the tree; on a term\'s card, also the codes under it' },
          { source: 'mehrlander/web-tools:data/ui-units/dimensions.csv', kind: 'file', role: 'joined', on: 'dimension', note: 'name, meaning and test of Frame and Body' },
          { source: 'mehrlander/web-tools:data/ui-units/parts.csv', kind: 'file', role: 'joined', on: 'part', note: 'name and meaning of Item; on a pattern\'s card, the meaning of each part it names' },
          { source: 'mehrlander/web-tools:data/ui-units/coded.csv', kind: 'file', role: 'joined', on: 'the code, in the column named for its axis', note: 'on a term\'s card only: the pages coded with it, or the count on each code' },
          { source: 'mehrlander/web-tools:data/ui-units/units.csv', kind: 'file', role: 'joined', on: 'unit, through coded.csv', note: 'on a term\'s card only: the label of each page' },
          { source: 'mehrlander/home:data/ui-units/coded.csv', kind: 'file', role: 'joined', on: 'the code, in the column named for its axis', note: 'as the hub\'s coded.csv, for private pages; read only with a token' },
          { source: 'mehrlander/home:data/ui-units/units.csv', kind: 'file', role: 'joined', on: 'unit, through coded.csv', note: 'as the hub\'s units.csv, for private pages; read only with a token' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapModel', function () {
    const {
      esc, UI_CODEBOOK, mapChip, mapChipOff, C,
    } = window.MapUi;

    // The tree's three groups of body codes: the patterns that draw one
    // object whole, those that draw a run of items, and those that arrange
    // either, or hold whole views. The codes are rows of codes.csv; the
    // grouping is the tree's own.
    const MODEL_FAMILIES = {
      object: { name: 'Object', gloss: 'one object, drawn whole; the Body patterns that draw one', codes: ['figure', 'document', 'fields', 'tool'] },
      collection: { name: 'Collection', gloss: 'a run of items; the Body patterns that draw one', codes: ['list', 'card-grid', 'grid', 'deck-page'] },
      arrangement: { name: 'Arrangement', gloss: 'objects and collections together, or whole views held; the Body patterns that draw one',
        codes: ['list-detail', 'header-swiper', 'linked-swiper', 'source-beside', 'list-stack', 'app-split', 'host'] },
    };
    // ── The Model tab's tree: the UI taxonomy from the shell down. A node with a
    // `key` is a term: a body code of codes.csv (body:<code>), a dimension of
    // dimensions.csv (dim:<name>), a part of parts.csv (part:<name>) or a group
    // of body codes, which has no row of its own (family:<name>,
    // MODEL_FAMILIES). A term takes its row's name and has a card. Shell, Page
    // and Overlay have no row, so no card, and a tap does nothing on them.
    // `aka` is a term's older name, given on its card.
    const patterns = f => MODEL_FAMILIES[f].codes.map(c => ({ key: 'body:' + c, pattern: true }));
    const MODEL_TREE = { title: 'Shell', sub: 'bars and buttons around a page', kids: [
      { title: 'Page', kids: [
        { key: 'dim:frame', sub: 'tabs, lede, search, chips', tone: 'accent', aka: 'chrome' },
        { key: 'dim:body', sub: 'what the page shows, one of:', tone: 'info', aka: 'content', kids: [
          { key: 'family:object', sub: 'one object', tone: 'secondary', kids: [
            ...patterns('object'), { key: 'family:collection', sub: 'inside some objects', tone: 'primary' }] },
          { key: 'family:collection', sub: 'a run of items', tone: 'primary', kids: [
            ...patterns('collection'), { key: 'part:item', sub: 'an object', tone: 'secondary' }] },
          { key: 'family:arrangement', sub: 'parts put together', kids: patterns('arrangement') },
        ] },
      ] },
      { title: 'Overlay', sub: 'opens over a page' },
    ] };
    // Every node in reading order, each with its depth and `more`: whether a
    // sibling follows it, then the same of each box it stands in, outermost first.
    const MODEL_NODES = (function walk(n, more) {
      return [{ ...n, depth: more.length, more }, ...(n.kids || []).flatMap((k, i) => walk(k, [...more, i < n.kids.length - 1]))];
    })(MODEL_TREE, []);
    const MODEL_TONE = { accent: 'bg-accent/10 border-accent/60', info: 'bg-info/10 border-info/60',
      secondary: 'bg-secondary/10 border-secondary/60', primary: 'bg-primary/10 border-primary/60 border-dashed' };
    // The tree as rows, a box a term and a pattern with its sketch, each joined
    // to a rail down its parent's left side. The rows are the list the strip of
    // cards follows (kits/linked-swiper.js), which marks the picked one, so the
    // markup does not change with the pick. A node whose row `def(key)` does
    // not find is left out. One with no term is a label, with no box.
    // Phone: unchanged but for its height, which scrolls.
    const modelTreeHtml = (def) => {
      const S = modelSketches();
      const rail = (on, last) => '<span class="relative w-4 shrink-0 self-stretch" aria-hidden="true">'
        + (on ? '<span class="absolute inset-y-0 left-2 border-l border-base-content/35"></span>' : '')
        + (last ? '<span class="absolute top-0 left-2 h-1/2 w-2 border-b border-l border-base-content/35"></span>' : '') + '</span>';
      return MODEL_NODES.map(n => {
        const d = n.key && def(n.key);
        if (n.key && !d) return '';
        const box = !d ? 'cursor-default border-transparent' : n.pattern ? 'border-transparent' : MODEL_TONE[n.tone] || 'bg-base-100 border-base-content/30';
        return `<div role="treeitem" aria-level="${n.depth + 1}" data-part="item"${d ? ` data-row="${esc(n.key)}" tabindex="-1" aria-selected="false"` : ' aria-disabled="true"'} class="group flex items-center${d ? ' cursor-pointer' : ''}">`
          + n.more.map((on, i) => rail(on, i === n.depth - 1)).join('')
          + `<span class="my-0.5 flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-base ${box}${d ? ' group-hover:border-primary group-data-lit:border-primary group-aria-selected:border-solid group-aria-selected:border-primary group-aria-selected:ring-2 group-aria-selected:ring-primary' : ''}">`
          + `<span class="shrink-0${n.pattern ? '' : d ? ' font-semibold' : ' text-base-content/70'}" data-part="title">${esc(d ? d.name : n.title)}</span>`
          + (n.sub ? `<span class="min-w-0 flex-1 truncate text-base-content/70" data-part="summary">${esc(n.sub)}</span>` : '')
          + (n.pattern ? `<span class="ml-auto shrink-0">${modelPic(S, n.key.slice(5))}</span>` : '')
          + '</span></div>';
      }).join('');
    };
    // Each pattern's sketch, keyed by body code, at the end of its row (modelPic).
    // Blue with a dashed edge is a collection, violet an object, grey neither.
    const modelSketches = () => {
      const g = (x, y, parts) => `<g transform="translate(${x},${y})">${parts}</g>`;
      const r = (x, y, w, h, cls, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 2}" stroke-width="${o.sw || 1}" class="${cls}"${o.dash ? ' stroke-dasharray="3 2"' : ''}/>`;
      const bar = (x, y, w, h, cls) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="${cls}"/>`;
      const UG = {
        figure: [8, 14, 10, 18].map((h, j) => bar(7 + j * 7, 24 - h, 5, h, 'fill-violet-600')).join(''),
        document: [0, 1, 2, 3].map(j => bar(6, 6 + j * 5, 28 - (j % 2) * 6, 2.5, 'fill-base-content/40')).join(''),
        fields: [0, 1, 2].map(j => bar(6, 6 + j * 7, 10, 3, 'fill-violet-600') + bar(19, 6 + j * 7, 15, 3, 'fill-base-content/40')).join(''),
        tool: r(5, 5, 30, 8, 'fill-base-100 stroke-base-content/40') + bar(5, 18, 30, 7, 'fill-base-content/40'),
      };
      const CG = {
        list: [0, 1, 2].map(j => r(4, 4 + j * 8, 32, 6, 'fill-base-100 stroke-violet-600')).join(''),
        'card-grid': [0, 1, 2, 3].map(j => r(4 + (j % 2) * 17, 4 + (j >> 1) * 12, 15, 10, 'fill-base-100 stroke-violet-600')).join(''),
        grid: [0, 1, 2, 3].map(j => bar(4, 5 + j * 6, 32, 1.5, 'fill-blue-600')).join('') + [0, 1].map(j => bar(16 + j * 10, 4, 1.5, 22, 'fill-blue-600')).join(''),
        'deck-page': r(5, 3, 30, 24, 'fill-base-100 stroke-violet-600', { sw: 1.2 }),
      };
      // A strip of cards, one in full between two cut off: the swiper patterns' lower region.
      const strip = (x, y, w, h) => r(x, y + 3, 6, h - 6, 'fill-base-100 stroke-violet-600') + r(x + 9, y, w - 18, h, 'fill-base-100 stroke-violet-600') + r(x + w - 6, y + 3, 6, h - 6, 'fill-base-100 stroke-violet-600');
      const U = o => r(0, 0, 40, 30, C.unit, { r: 4, sw: 1.5, ...o }), L = (x, y, w, h) => r(x, y, w, h, C.coll, { r: 3, sw: 1.5, dash: true });
      const V = (x, y, w, h) => r(x, y, w, h, C.unit, { r: 3, sw: 1.5 }), N = (x, y, w, h) => r(x, y, w, h, 'fill-base-200 stroke-base-content/40', { r: 3, sw: 1.5 });
      const lines = (x, y, w, n) => Array.from({ length: n }, (_, j) => bar(x, y + j * 6, w, 2.5, 'fill-base-content/40')).join('');
      return { r, g,
        object: Object.fromEntries(Object.entries(UG).map(([k, p]) => [k, U() + p])),
        collection: Object.fromEntries(Object.entries(CG).map(([k, p]) => [k, L(0, 0, 40, 30) + p])),
        // The body patterns that join the two.
        joins: {
          'list-detail': L(0, 0, 40, 30) + V(44, 0, 40, 30),
          'header-swiper': V(0, 0, 84, 10) + L(0, 13, 84, 19) + strip(4, 16, 76, 13),
          'linked-swiper': L(0, 0, 30, 30) + L(34, 0, 50, 30) + strip(37, 4, 44, 22),
          'source-beside': V(0, 0, 40, 30) + lines(6, 7, 28, 3) + V(44, 0, 40, 30),
          'list-stack': L(0, 0, 84, 9) + L(0, 11, 84, 9) + L(0, 22, 84, 9),
        },
        // Those that hold whole views.
        holds: {
          'app-split': N(0, 0, 40, 30) + N(44, 0, 40, 30),
          host: N(0, 0, 84, 30) + r(6, 5, 72, 20, 'fill-base-100 stroke-base-content/40'),
        } };
    };
    const modelPic = (S, code) => {
      const one = S.object[code] || S.collection[code];
      return `<svg viewBox="-1 -1 ${one ? 42 : 86} 34" class="block h-6 ${one ? 'w-8' : 'w-16'}" aria-hidden="true">${one || S.joins[code] || S.holds[code] || ''}</svg>`;
    };
    // ── A body pattern drawn with its regions named, for the Model tab's
    // card of that pattern. The grey frame is the body. The colours
    // are the tree's own: blue with a dashed edge is a collection, violet an
    // object, grey neither. A label in mono is a part the code's `parts` cell
    // names, which a page writes into its HTML as data-part.
    // BODY_SKETCH, the Patterns tab's thumbnails, has no room for a word.
    const MODEL_PATTERNS = {
      figure: d => { d.u(8, 8, 138, 100, 'chart'); [[22, 46], [46, 28], [70, 60], [94, 38], [118, 20]].forEach(([x, h]) => d.ink(x, 100 - h, 16, h)); d.u(152, 8, 60, 100, 'legend'); },
      document: d => { d.u(8, 8, 204, 100, 'prose'); [34, 48, 62, 76, 90].forEach((y, i) => d.bar(18, y, i === 4 ? 110 : 184)); },
      fields: d => [8, 42, 76].forEach((y, i) => { d.u(8, y, 62, 28, i ? '' : 'label'); d.u(74, y, 138, 28, i ? '' : 'value'); }),
      tool: d => { d.u(8, 8, 204, 34, 'input'); d.u(8, 48, 204, 60, 'output'); },
      list: d => { d.p(8, 8, 204, 100, 'list'); [30, 55, 80].forEach(y => d.p(16, y, 188, 21, 'item', true)); },
      'card-grid': d => { d.p(8, 8, 204, 100, 'list'); [0, 1, 2, 3, 4, 5].forEach(i => d.p(16 + (i % 3) * 64, 28 + Math.floor(i / 3) * 38, 60, 34, 'item', true)); },
      grid: d => { d.c(8, 8, 204, 24, 'column headers'); [36, 61, 86].forEach((y, i) => d.c(8, y, 204, 21, i ? '' : 'row')); },
      'deck-page': d => { d.u(8, 8, 204, 84, 'card'); [0, 1, 2, 3].forEach(i => d.dot(98 + i * 9, 101, i === 1)); },
      'list-detail': d => { d.p(8, 8, 86, 100, 'list'); [30, 55, 80].forEach(y => d.p(14, y, 74, 21, 'item', true)); d.p(100, 8, 112, 100, 'detail', true); },
      'linked-swiper': d => { d.c(8, 8, 60, 100, 'list'); [32, 50, 68, 86].forEach(y => d.bar(15, y, 46)); d.c(74, 8, 138, 100, 'strip'); d.u(81, 30, 86, 70, 'card'); d.u(173, 30, 33, 70, ''); },
      'header-swiper': d => { d.u(8, 8, 204, 34, 'fixed region'); d.c(8, 48, 204, 60, 'strip'); d.u(60, 54, 92, 48, 'card'); d.u(158, 54, 48, 48, ''); },
      'source-beside': d => { d.u(8, 8, 94, 100, 'reader'); [34, 48, 62, 76].forEach(y => d.bar(16, y, 78)); d.rule(109); d.u(116, 8, 96, 100, 'material'); },
      'list-stack': d => [8, 43, 78].forEach(y => { d.c(8, y, 204, 30, 'list'); d.bar(60, y + 13, 140); }),
      'app-split': d => { d.r(8, 8, 99, 100, 'view'); d.r(113, 8, 99, 100, 'view'); },
      host: d => d.r(8, 8, 204, 100, 'held page'),
    };
    const modelPatternSvg = (code) => {
      const draw = MODEL_PATTERNS[code];
      if (!draw) return '';
      const out = [], DASH = '[stroke-dasharray:5_3]';
      const text = (x, y, s, cls, mono) => out.push(`<text x="${x}" y="${y}" font-size="${mono ? 13 : 14}" class="${cls}"`
        + (mono ? ' font-family="ui-monospace, SFMono-Regular, Menlo, monospace"' : '') + `>${esc(s)}</text>`);
      const rect = (x, y, w, h, cls, r = 5) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke-width="1.2" class="${cls}"/>`);
      draw({
        // A part; `inner` is a part drawn inside another, on white so the two tell apart.
        // The part named list is the collection; its items and the detail are objects.
        p: (x, y, w, h, name, inner) => { const c = name === 'list'; out.push(`<g data-model-part="${name}" class="data-lit:[&_rect]:stroke-[3]">`); rect(x, y, w, h, c ? C.coll + ' ' + DASH : inner ? 'fill-base-100 stroke-violet-600' : C.unit);
          text(x + 6, y + 16, name, c ? C.collInk : C.unitInk, true); out.push('</g>'); },
        // A collection and an object the gloss names and no part stands for; an
        // empty name is a repeat of the one before.
        c: (x, y, w, h, name) => { rect(x, y, w, h, C.coll + ' ' + DASH); if (name) text(x + 6, y + 16, name, C.collInk); },
        u: (x, y, w, h, name) => { rect(x, y, w, h, 'fill-base-100 stroke-violet-600'); if (name) text(x + 6, y + 16, name, C.unitInk); },
        // A region of a view held whole.
        r: (x, y, w, h, name, inner) => { rect(x, y, w, h, inner ? 'fill-base-100 stroke-base-content/40' : 'fill-base-200 stroke-base-content/40'); if (name) text(x + 6, y + 16, name, 'fill-base-content/70'); },
        bar: (x, y, w) => rect(x, y, w, 5, 'fill-base-content/20 stroke-transparent', 2),
        ink: (x, y, w, h) => rect(x, y, w, h, 'fill-violet-600 stroke-transparent', 2),
        dot: (x, y, on) => out.push(`<circle cx="${x}" cy="${y}" r="2.5" class="${on ? 'fill-violet-600' : 'fill-base-content/30'}"/>`),
        rule: (x) => rect(x - 1, 8, 2, 100, 'fill-base-content/40 stroke-transparent', 0),
      });
      return `<svg viewBox="0 0 220 116" class="block w-full h-auto max-w-[17rem]" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="The pattern's regions">`
        + '<rect x="1" y="1" width="218" height="114" rx="8" stroke-width="1.5" class="fill-base-100 stroke-base-content/30"/>' + out.join('') + '</svg>';
    };

    return {
      tabReads() { return Promise.all([this.loadPatterns(), this.loadMapKit()]); },

      tabSources({ add }) {
        add(UI_CODEBOOK, 'Reference');
      },

      template: `
          <!-- ── UI / Model: the taxonomy as a tree (modelTreeHtml) whose terms
               are the rows of a list, over a strip of their cards (modelCard)
               or beside it. -->
          <section x-show="mapTab==='model'" data-pattern="linked-swiper" @pointerover="modelLight($event)" @pointerleave="modelLight(null)">
            <p x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></p>
            <div x-show="modelRows.length" data-model-root data-at="model-strip"
                 x-effect="mapTab === 'model' && modelRows.length && $nextTick(() => modelMount($el))">
              <div role="tree" aria-label="A page and what it holds" data-part="list" data-diagram="map-model-tree" class="px-1 py-0.5"><div role="presentation" x-html="modelTree"></div></div>
              <div data-part="detail" data-at="model-detail"></div>
            </div>
          </section>
      `,

      get modelTree(){ return this.patReg ? modelTreeHtml(k => this.modelLookup(k)) : ''; },
      // The picked term's key, held in the address as &term=. A link may name a
      // control of the frame (frame:<code>), which has no row of its own: it
      // opens Frame's card at that control, `modelAt`.
      modelSel: '',
      modelAt: '',
      init(){ const q = new URLSearchParams(location.search); if (q.get('tab') === 'model') this.modelGo(q.get('term')); },
      modelGo(term){
        const frame = /^frame:/.test(term || '');
        this.modelAt = frame ? term : '';
        this.modelSel = frame ? 'dim:frame' : term || '';
      },
      addressed({ term }) {
        this.modelGo(term);
        this.$nextTick(() => this.modelMount(this.$root.querySelector('[data-model-root]')));
      },
      // The tree's terms in reading order, one card each: Collection stands in
      // the tree twice.
      get modelRows(){
        if (!this.patReg) return [];
        return [...new Set(MODEL_NODES.map(n => n.key).filter(Boolean))].map(k => this.modelLookup(k)).filter(Boolean);
      },
      modelMount(root){
        return this.strip(root, { sel: 'modelSel', rows: () => this.modelRows, id: t => t.key, name: t => ({ title: t.name }),
          card: (t, el, full) => this.modelCard(t, full), drawn: (el, full) => this.modelDrawn(el, full, root),
          picked: (key, via) => {
            this._modelLast = via === 'deck' ? key : '';
            if (this.mapTab === 'model') window.__app?.setMapCtx?.({ term: key });
          },
          // The full screen cards close by going Back, to the address they were
          // opened at: once the shell has answered, on to the last card read.
          decked: () => setTimeout(() => {
            const go = this._modelNext, last = this._modelLast;
            this._modelNext = null; this._modelLast = '';
            if (go) go();
            else if (last && last !== this.modelSel) this.stripAt(root)?.pick(last);
          }, 0),
          noun: 'term', splitter: 'map-model', listMax: 'max-h-[min(36dvh,24rem)]', deck: { title: 'Model', icon: 'ph-intersect-three' } });
      },
      _modelNext: null,
      _modelLast: '',
      // The mouse on a term's row or chip, or on a part's name or box, marks
      // each other place that term or part stands.
      modelLight(e){
        if (e && e.pointerType !== 'mouse') return;
        const on = e?.target.closest?.('[data-row], [data-model-go], [data-model-part]')?.dataset, term = on?.row || on?.modelGo;
        for (const el of this.$root.querySelectorAll('[data-model-root] :is([data-row], [data-model-part])'))
          el.toggleAttribute('data-lit', el.dataset.row ? el.dataset.row === term : el.dataset.modelPart === on?.modelPart);
      },
      // A card's own controls: a term it names moves the strip, and a count of
      // pages opens the Pages tab, once the full screen cards have closed.
      modelDrawn(el, full, root){
        for (const b of el.querySelectorAll('[data-model-go]')) b.onclick = () => this.stripAt(root)?.pick(b.dataset.modelGo);
        for (const b of el.querySelectorAll('[data-model-units]')) b.onclick = () => {
          const go = () => this.modelShowUnits(b.dataset.modelUnits);
          if (!full) return go();
          this._modelNext = go;
          this.stripAt(root)?.closeDeck();
        };
        if (!full && this.modelAt) this.$nextTick(() => el.querySelector('[data-model-at]')?.scrollIntoView({ block: 'nearest' }));
      },
      // A registry row as a term, by key: body:<code> (any codes.csv axis),
      // dim:<dimension> or part:<part>. Null until loadPatterns has the rows,
      // or when no row holds the key.
      modelLookup(key){
        const R = this.patReg;
        if (!R || !key) return null;
        const [src, id] = key.split(':');
        if (src === 'family') {
          const f = MODEL_FAMILIES[id];
          return f && { key, kind: 'Body patterns', name: f.name, gloss: f.gloss, test: '', family: id };
        }
        if (src === 'dim') {
          const d = (R.dims || []).find(r => r.dimension === id);
          return d && { key, kind: 'Dimension', name: d.name, gloss: d.holds, test: d.test, dim: id };
        }
        if (src === 'part') {
          const p = (R.parts || []).find(r => r.part === id);
          return p && { key, kind: 'Part', name: p.name, gloss: p.gloss, test: '', part: id };
        }
        const c = (R.codes || []).find(r => r.axis === src && r.code === id);
        return c && { key, kind: (R.dims || []).find(d => d.dimension === src)?.name || src, name: c.name, gloss: c.gloss, test: c.test, axis: src, code: id };
      },
      // A term with what the coding holds for it: for a code, the units coded
      // with it; for a dimension or a family of the tree's, its codes with
      // their counts; for a part, the patterns that name it.
      modelTerm(t){
        const R = this.patReg, rows = R.rows || [];
        const codesOf = (u, axis) => window.Csv.list(u[axis]).map(x => x.split(':')[0]);
        if (t.family) return { ...t, units: [], codes: MODEL_FAMILIES[t.family].codes.map(k => (R.codes || []).find(c => c.axis === 'body' && c.code === k)).filter(Boolean)
          .map(c => ({ key: 'body:' + c.code, name: c.name, n: rows.filter(u => codesOf(u, 'body').includes(c.code)).length })) };
        if (t.dim) return { ...t, units: [], codes: (R.codes || []).filter(c => c.axis === t.dim)
          .map(c => ({ ...c, key: t.dim + ':' + c.code, n: rows.filter(u => codesOf(u, t.dim).includes(c.code)).length })) };
        if (t.part) return { ...t, units: [], codes: (R.codes || []).filter(c => window.Csv.list(c.parts).some(p => p.replace(/\?$/, '') === t.part))
          .map(c => ({ key: c.axis + ':' + c.code, name: c.name, n: rows.filter(u => codesOf(u, c.axis).includes(c.code)).length })) };
        const units = rows.filter(u => codesOf(u, t.axis).includes(t.code)).sort((a, b) => a.label.localeCompare(b.label));
        // A body pattern's drawing, and the parts its row names, each with
        // its definition from parts.csv; a part marked ? is optional.
        const row = (R.codes || []).find(c => c.axis === t.axis && c.code === t.code);
        const parts = window.Csv.list(row?.parts).map(p => { const k = p.replace(/\?$/, ''), r = (R.parts || []).find(x => x.part === k);
          return { part: k, gloss: r?.gloss || '', optional: p.endsWith('?') }; });
        return { ...t, units, codes: [], sketch: t.axis === 'body' ? modelPatternSvg(t.code) : '', parts };
      },
      modelCard(row, full){
        const t = this.modelTerm(row), aka = MODEL_NODES.find(n => n.key === t.key)?.aka;
        const units = (c, n, label) => `<button type="button" class="btn btn-ghost btn-sm shrink-0 cursor-pointer tabular-nums hover:text-primary" data-model-units="${esc(c)}" aria-label="${esc(label)}">${n}<i class="ph ph-arrow-right" aria-hidden="true"></i></button>`;
        const more = t.units.length - 24;
        const parts = list => `<ul class="flex flex-col gap-1">${list.map(p => `<li class="rounded data-lit:bg-primary/10" data-model-part="${esc(p.part)}"><code class="font-mono">${esc(p.part)}</code> ${esc(p.gloss)}</li>`).join('')}</ul>`;
        return `<article class="@container flex flex-col gap-3 ${full ? 'text-xl leading-8' : 'text-base'}" data-model-card="${esc(t.key)}">`
          + (full ? `<h2 class="font-semibold" data-show-deck-title>${esc(t.name)}</h2>` : '')
          + `<div class="flex flex-wrap items-center gap-2"><span class="badge badge-sm badge-ghost">${esc(t.kind)}</span>${aka ? `<span class="text-base-content/70">also called ${esc(aka)}</span>` : ''}</div>`
          + `<p>${esc(t.gloss)}</p>`
          + (t.test ? `<p class="text-base-content/70"><span class="font-medium">Test:</span> ${esc(t.test)}</p>` : '')
          // A body pattern's regions drawn and named, beside the parts its row names.
          + (t.sketch || t.parts?.length ? '<div class="flex flex-col gap-4 @xl:flex-row @xl:items-start">'
            + (t.sketch ? `<div class="w-full max-w-[17rem] shrink-0" data-diagram="map-model-pattern">${t.sketch}</div>` : '')
            + (t.parts?.length ? `<div class="min-w-0">${parts(t.parts.filter(p => !p.optional))}${t.parts.some(p => p.optional) ? '<div class="pt-2 text-base-content/70">Optional</div>' + parts(t.parts.filter(p => p.optional)) : ''}</div>` : '') + '</div>' : '')
          // The frame's controls have no row in the tree, so its card says each in full.
          + (t.dim === 'frame' ? `<ul class="flex flex-col">${t.codes.map(c => `<li class="flex items-start gap-3 border-t border-base-200 py-2${c.key === this.modelAt ? ' bg-primary/10" data-model-at="' : ''}" data-at="model-code-${esc(c.key)}">`
              + `<i class="ph ${esc(c.icon)} mt-1 text-lg text-base-content/60" aria-hidden="true"></i><div class="min-w-0 flex-1"><span class="font-semibold">${esc(c.name)}</span> ${esc(c.gloss)}${c.test ? `<div class="text-base-content/70"><span class="font-medium">Test:</span> ${esc(c.test)}</div>` : ''}</div>`
              + (c.n ? units(c.key, c.n, `Show ${window.plural(c.n, 'page')} with ${c.name} on the Pages tab`) : '<span class="btn btn-ghost btn-sm pointer-events-none shrink-0 tabular-nums">0<i class="ph ph-arrow-right invisible" aria-hidden="true"></i></span>') + '</li>').join('')}</ul>`
            : t.codes.length ? `<div class="flex flex-wrap gap-1.5">${t.codes.map(c => `<button type="button" class="${mapChip} ${mapChipOff}" data-model-go="${esc(c.key)}" data-at="model-code-${esc(c.key)}"><span>${esc(c.name)}</span><span class="tabular-nums text-base-content/60">${c.n}</span></button>`).join('')}</div>` : '')
          + (t.axis ? `<div class="flex flex-col gap-1.5"><div class="flex flex-wrap items-center gap-2"><span class="text-base-content/70">${esc(window.plural(t.units.length, 'page or tab coded with it', 'pages and tabs coded with it'))}</span>`
            + (t.units.length && t.axis in this.patPick ? `<button type="button" class="btn btn-ghost btn-sm cursor-pointer hover:text-primary" data-model-units="${esc(t.key)}">Show on the Pages tab<i class="ph ph-arrow-right" aria-hidden="true"></i></button>` : '') + '</div>'
            + `<div class="flex flex-wrap gap-x-5 gap-y-1">${t.units.slice(0, 24).map(u => `<span>${esc(u.label)}</span>`).join('')}${more > 0 ? `<span class="text-base-content/60">and ${more} more</span>` : ''}</div></div>` : '')
          + '</article>';
      },
      // Opens the Pages tab filtered to a code, named <axis>:<code>.
      modelShowUnits(key){
        const [axis, code] = key.split(':');
        if (!(axis in this.patPick)) return;
        this.patClear();
        this.patPickSet(axis, code);
        this.setTab('units');
      },
    };
  });
}
if (window.Alpine?.data) registerMapModel();
else document.addEventListener('alpine:init', registerMapModel);
(window.__mapParts = window.__mapParts || {}).model = true;
