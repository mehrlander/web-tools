// map-model.js: the Map's Model tab (map.js, MAP_PARTS), in a file of its own.
// The UI taxonomy as nested boxes and the kinds an object and a collection come
// in, with a wireframe of each body pattern.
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
        key: 'the key of the term in MODEL_TERMS, such as body:list, dim:frame, part:item or family:object; Shell, Page and Overlay have none',
        sources: [
          { source: 'memory:MODEL_TERMS', kind: 'browser', role: 'base', note: 'the terms, written in the code, with where each is drawn and what Object and Collection mean' },
          { source: 'mehrlander/web-tools:data/ui-units/codes.csv', kind: 'file', role: 'joined', on: 'code, on the rows whose axis is body', note: 'name, meaning and test of a body pattern; a term with no row cannot be picked and is not in the phone\'s list; on a picked term\'s card, also the codes under it' },
          { source: 'mehrlander/web-tools:data/ui-units/dimensions.csv', kind: 'file', role: 'joined', on: 'dimension', note: 'name, meaning and test of Frame and Body' },
          { source: 'mehrlander/web-tools:data/ui-units/parts.csv', kind: 'file', role: 'joined', on: 'part', note: 'name and meaning of Item; on a picked pattern\'s card, the meaning of each part it names' },
          { source: 'mehrlander/web-tools:data/ui-units/coded.csv', kind: 'file', role: 'joined', on: 'the code, in the column named for its axis', note: 'on a picked term\'s card only: the pages coded with it, or the count on each code' },
          { source: 'mehrlander/web-tools:data/ui-units/units.csv', kind: 'file', role: 'joined', on: 'unit, through coded.csv', note: 'on a picked term\'s card only: the label of each page' },
          { source: 'mehrlander/home:data/ui-units/coded.csv', kind: 'file', role: 'joined', on: 'the code, in the column named for its axis', note: 'as the hub\'s coded.csv, for private pages; read only with a token' },
          { source: 'mehrlander/home:data/ui-units/units.csv', kind: 'file', role: 'joined', on: 'unit, through coded.csv', note: 'as the hub\'s units.csv, for private pages; read only with a token' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapModel', function () {
    const {
      esc, UI_CODEBOOK, mapChip, mapChipOff, C, figureFrame,
    } = window.MapUi;

    // ── The Model tab's two figures ─────────────────────────────────────────
    // The taxonomy as nested boxes, then the kinds an object and a collection
    // come in, drawn when the tab renders in the theme's classes. The
    // Pages (route key units) and Patterns tabs hold the counts.
    // The marks of the Model tab's figures that a registry row defines, keyed
    // by mark: `key` is a body code of codes.csv (body:<code>), a dimension of
    // dimensions.csv (dim:<name>) or a part of parts.csv (part:<name>). The
    // mark draws the row's name; `label` is the name drawn before the rows
    // load. `aka` is the figure's older name, led into the tip. Object and
    // Collection have no row of their own; each stands for a group of body
    // codes (family:<name>, MODEL_FAMILIES). A mark no row defines (Shell,
    // Page, Overlay) stays plain: no tip, no tap.
    const MODEL_TERMS = {
      frame: { key: 'dim:frame', label: 'Frame', aka: 'chrome' }, body: { key: 'dim:body', label: 'Body', aka: 'content' },
      item: { key: 'part:item', label: 'Item' },
      figure: { key: 'body:figure', label: 'Figure' }, document: { key: 'body:document', label: 'Document' },
      record: { key: 'body:fields', label: 'Fields' }, tool: { key: 'body:tool', label: 'Tool' },
      list: { key: 'body:list', label: 'List' }, 'card-grid': { key: 'body:card-grid', label: 'Card grid' },
      table: { key: 'body:grid', label: 'Grid' }, deck: { key: 'body:deck-page', label: 'Deck page' },
      object: { key: 'family:object', label: 'Object' }, collection: { key: 'family:collection', label: 'Collection' },
      arrangement: { key: 'family:arrangement', label: 'Arrangement' },
      'list-detail': { key: 'body:list-detail', label: 'List and detail' },
      'header-swiper': { key: 'body:header-swiper', label: 'Header over swiper' },
      'linked-swiper': { key: 'body:linked-swiper', label: 'Linked list and swiper' },
      'source-beside': { key: 'body:source-beside', label: 'Source beside claim' },
      'list-stack': { key: 'body:list-stack', label: 'Stacked lists' },
      'app-split': { key: 'body:app-split', label: 'App split' }, host: { key: 'body:host', label: 'Host' },
    };
    // The figure's three groups of body codes: the patterns that draw one
    // object whole, those that draw a run of items, and those that arrange
    // either, or hold whole views. The codes are rows of codes.csv; the
    // grouping is the figure's own.
    const MODEL_FAMILIES = {
      object: { name: 'Object', gloss: 'one object, drawn whole; the Body patterns that draw one', codes: ['figure', 'document', 'fields', 'tool'] },
      collection: { name: 'Collection', gloss: 'a run of items; the Body patterns that draw one', codes: ['list', 'card-grid', 'grid', 'deck-page'] },
      arrangement: { name: 'Arrangement', gloss: 'objects and collections side by side, or whole views held; the Body patterns that draw one',
        codes: ['list-detail', 'header-swiper', 'linked-swiper', 'source-beside', 'list-stack', 'app-split', 'host'] },
    };
    // A mark's drawn name: the row's, once loaded, else the figure's own.
    const modelName = (def, id) => def?.(id)?.name || MODEL_TERMS[id]?.label || id;
    // Wraps a mark's SVG in a group that answers a hover with the row's
    // definition and a tap or Enter with the detail below the figures
    // (figTap, through the frame's data-node). `def(id)` is the component's modelDef; with no
    // definition loaded yet, the mark is drawn as it was.
    const modelMark = (def, id, inner) => {
      const d = def?.(id);
      if (!d) return inner;
      const aka = MODEL_TERMS[id]?.aka, tip = aka ? `Also called ${aka}: ${d.gloss}` : d.gloss;
      return `<g data-model-term="${d.key}" data-node="${d.key}" data-title-tip="${esc(tip)}" data-title-tip-lead="${esc(d.name)}" tabindex="0" role="button"`
        + ` aria-label="${esc(d.name)}" aria-pressed="${d.on}" class="cursor-pointer outline-none hover:opacity-70 focus-visible:opacity-70${d.on ? ' [&_rect]:stroke-[3]' : ''}">${inner}</g>`;
    };
    // ── The Model tab's tree: the UI taxonomy from the shell down, drawn by
    // the diagram kit's org layout (lib/kits/diagram.js) as one indented
    // stack, with Body's three families side by side (cols: 3). A node a
    // registry row defines (MODEL_TERMS) takes the row's name and key, so a
    // tap selects it through the frame (figTap) and the picked one is drawn
    // in the primary stroke; a caret marks each such box. Shell, Page and
    // Overlay have no row, so they stay white and take no caret. The second line of each box is the
    // figure's own gloss, and the row's definition is the box's tooltip.
    // Phone: below 48rem the frame shows the marks as a list (modelRows) in
    // place of the figure; the stack itself reads at any width.
    const modelTreeSvg = (def, sel) => {
      const D = window.Diagram;
      if (!D) return '';
      const mark = (id, sub, tone, children) => {
        const d = def?.(id), aka = MODEL_TERMS[id]?.aka;
        return { key: d?.key, title: modelName(def, id), sub, tone, children, more: !!d,
                 tip: d ? (aka ? `Also called ${aka}: ${d.gloss}` : d.gloss) : undefined };
      };
      const tree = { title: 'Shell', sub: 'bars and buttons around every page', tone: 'plain', children: [
        { title: 'Page', tone: 'plain', children: [
          mark('frame', 'tabs, lede, search, chips', 'accent'),
          { ...mark('body', 'what the page shows, one of:', 'info'), cols: 3, children: [
            mark('object', 'one object', 'secondary', [
              { ...mark('collection', 'inside some objects', 'primary'), dash: true },
            ]),
            { dash: true, ...mark('collection', 'a run of items', 'primary', [
              mark('item', 'an object', 'secondary'),
            ]) },
            mark('arrangement', 'parts side by side', 'plain'),
          ] },
        ] },
        { title: 'Overlay', sub: 'opens over a page', tone: 'plain' },
      ] };
      const f = D.org(tree, { width: 440, columns: false, splitMin: 240, sel });
      return `<svg viewBox="0 0 ${f.w} ${f.h}" class="block w-full max-w-[30rem] h-auto mx-auto" font-family="inherit" role="img" aria-label="A page and what it holds">${f.svg}</svg>`;
    };
    // Each kind's sketch, keyed by mark: the desktop's second figure lays them
    // out, and the phone's list puts each at the head of its row (modelPic).
    // Blue with a dashed edge is a collection, violet an object, grey neither.
    const modelSketches = () => {
      const g = (x, y, parts) => `<g transform="translate(${x},${y})">${parts}</g>`;
      const r = (x, y, w, h, cls, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 2}" stroke-width="${o.sw || 1}" class="${cls}"${o.dash ? ' stroke-dasharray="3 2"' : ''}/>`;
      const bar = (x, y, w, h, cls) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="${cls}"/>`;
      const UG = {
        figure: [8, 14, 10, 18].map((h, j) => bar(7 + j * 7, 24 - h, 5, h, 'fill-violet-600')).join(''),
        document: [0, 1, 2, 3].map(j => bar(6, 6 + j * 5, 28 - (j % 2) * 6, 2.5, 'fill-base-content/40')).join(''),
        record: [0, 1, 2].map(j => bar(6, 6 + j * 7, 10, 3, 'fill-violet-600') + bar(19, 6 + j * 7, 15, 3, 'fill-base-content/40')).join(''),
        tool: r(5, 5, 30, 8, 'fill-base-100 stroke-base-content/40') + bar(5, 18, 30, 7, 'fill-base-content/40'),
      };
      const CG = {
        list: [0, 1, 2].map(j => r(4, 4 + j * 8, 32, 6, 'fill-base-100 stroke-violet-600')).join(''),
        'card-grid': [0, 1, 2, 3].map(j => r(4 + (j % 2) * 17, 4 + (j >> 1) * 12, 15, 10, 'fill-base-100 stroke-violet-600')).join(''),
        table: [0, 1, 2, 3].map(j => bar(4, 5 + j * 6, 32, 1.5, 'fill-blue-600')).join('') + [0, 1].map(j => bar(16 + j * 10, 4, 1.5, 22, 'fill-blue-600')).join(''),
        deck: r(5, 3, 30, 24, 'fill-base-100 stroke-violet-600', { sw: 1.2 }),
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
    const modelKindsSvg = (def) => {
      const S = modelSketches(), g = S.g;
      // The caret after a name says the mark opens something to read.
      const label = (x, y, s) => `<text x="${x}" y="${y}" font-size="14" class="fill-base-content">${esc(s)}<tspan dx="5" class="fill-base-content/60" aria-hidden="true">›</tspan></text>`;
      const head = (x, cls) => (k, n) => `<text x="${x}" y="20" font-size="16" font-weight="700" text-anchor="middle" class="${cls}">${esc(n)}<tspan dx="5" aria-hidden="true">›</tspan></text>`;
      const extra = [];
      [['object', head(80, C.unitInk)], ['collection', head(240, C.collInk)]]
        .forEach(([k, h]) => extra.push(modelMark(def, k, h(k, modelName(def, k)))));
      Object.entries(S.object).forEach(([k, p], j) => extra.push(modelMark(def, k, g(12, 34 + j * 40, p) + label(62, 54 + j * 40, modelName(def, k)))));
      Object.entries(S.collection).forEach(([k, p], j) => extra.push(modelMark(def, k, g(172, 34 + j * 40, p) + label(222, 54 + j * 40, modelName(def, k)))));
      extra.push('<path d="M160,8 L160,190" class="stroke-base-content/15" stroke-width="1.5"/>');
      const rows = (o, at) => Object.entries(o).forEach(([k, p], i) => { const y = at + i * 39; extra.push(modelMark(def, k, g(12, y, p) + label(108, y + 20, modelName(def, k)))); });
      extra.push(modelMark(def, 'arrangement', '<text x="10" y="214" font-size="16" class="fill-base-content" font-weight="700">Arrangements<tspan dx="5" aria-hidden="true">›</tspan></text>'));
      rows(S.joins, 226);
      extra.push('<text x="10" y="440" font-size="14" class="fill-base-content/70" font-weight="700">Holding whole views</text>');
      rows(S.holds, 450);
      return `<svg viewBox="0 0 320 528" class="block w-full max-w-[30rem] h-auto mx-auto" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="The kinds of object and collection, and the arrangements that join them">${extra.join('')}</svg>`;
    };
    // A mark's drawing at the head of its row in the phone's list: its sketch,
    // or for a part of the tree a swatch in its box's own colours.
    const MODEL_SWATCH = { frame: 'bg-accent/10 border-accent/60', body: 'bg-info/10 border-info/60', object: 'bg-secondary/10 border-secondary/60',
      collection: 'bg-primary/10 border-primary/60', item: 'bg-secondary/10 border-secondary/60', arrangement: 'bg-base-100 border-base-content/40' };
    const modelPic = id => {
      if (MODEL_SWATCH[id]) return `<span class="block h-6 w-8 rounded-md border ${MODEL_SWATCH[id]}" aria-hidden="true"></span>`;
      const S = modelSketches(), one = S.object[id] || S.collection[id], wide = !one;
      return `<svg viewBox="-1 -1 ${wide ? 86 : 42} 34" class="block h-6 ${wide ? 'w-16' : 'w-8'}" aria-hidden="true">${one || S.joins[id] || S.holds[id] || ''}</svg>`;
    };
    // ── A body pattern drawn with its regions named, for the Model tab's
    // detail when a pattern is picked. The grey frame is the body. The colours
    // are the figure's own: blue with a dashed edge is a collection, violet an
    // object, grey neither. A label in mono is a part the code's `parts` cell
    // names, which a page writes into its HTML as data-part.
    // BODY_SKETCH, the Patterns tab's thumbnails, has no room for a word.
    const MODEL_PATTERNS = {
      figure: d => { d.r(8, 8, 138, 100, 'chart'); [[22, 46], [46, 28], [70, 60], [94, 38], [118, 20]].forEach(([x, h]) => d.ink(x, 100 - h, 16, h)); d.r(152, 8, 60, 100, 'legend'); },
      document: d => { d.r(8, 8, 204, 100, 'prose'); [34, 48, 62, 76, 90].forEach((y, i) => d.bar(18, y, i === 4 ? 110 : 184)); },
      fields: d => [8, 42, 76].forEach((y, i) => { d.r(8, y, 62, 28, i ? '' : 'label'); d.r(74, y, 138, 28, i ? '' : 'value'); }),
      tool: d => { d.r(8, 8, 204, 34, 'input'); d.r(8, 48, 204, 60, 'output'); },
      list: d => { d.p(8, 8, 204, 100, 'list'); [30, 55, 80].forEach(y => d.p(16, y, 188, 21, 'item', true)); },
      'card-grid': d => { d.p(8, 8, 204, 100, 'list'); [0, 1, 2, 3, 4, 5].forEach(i => d.p(16 + (i % 3) * 64, 28 + Math.floor(i / 3) * 38, 60, 34, 'item', true)); },
      grid: d => { d.r(8, 8, 204, 24, 'column headers'); [36, 61, 86].forEach((y, i) => d.r(8, y, 204, 21, i ? '' : 'row')); },
      'deck-page': d => { d.r(8, 8, 204, 84, 'card'); [0, 1, 2, 3].forEach(i => d.dot(98 + i * 9, 101, i === 1)); },
      'list-detail': d => { d.p(8, 8, 86, 100, 'list'); [30, 55, 80].forEach(y => d.p(14, y, 74, 21, 'item', true)); d.p(100, 8, 112, 100, 'detail', true); },
      'linked-swiper': d => { d.c(8, 8, 60, 100, 'list'); [32, 50, 68, 86].forEach(y => d.bar(15, y, 46)); d.c(74, 8, 138, 100, 'strip'); d.u(81, 30, 86, 70, 'card'); d.u(173, 30, 33, 70, ''); },
      'header-swiper': d => { d.u(8, 8, 204, 34, 'fixed region'); d.c(8, 48, 204, 60, 'strip'); d.u(60, 54, 92, 48, 'card'); d.u(158, 54, 48, 48, ''); },
      'source-beside': d => { d.r(8, 8, 94, 100, 'reader'); [34, 48, 62, 76].forEach(y => d.bar(16, y, 78)); d.rule(109); d.r(116, 8, 96, 100, 'material'); },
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
        p: (x, y, w, h, name, inner) => { const c = name === 'list'; rect(x, y, w, h, c ? C.coll + ' ' + DASH : inner ? 'fill-base-100 stroke-violet-600' : C.unit);
          text(x + 6, y + 16, name, c ? C.collInk : C.unitInk, true); },
        // A collection and an object the gloss names and no part stands for.
        c: (x, y, w, h, name) => { rect(x, y, w, h, C.coll + ' ' + DASH); text(x + 6, y + 16, name, C.collInk); },
        u: (x, y, w, h, name) => { rect(x, y, w, h, 'fill-base-100 stroke-violet-600'); if (name) text(x + 6, y + 16, name, C.unitInk); },
        // A region the gloss names; an empty name is a repeat of the one before.
        r: (x, y, w, h, name, inner) => { rect(x, y, w, h, inner ? 'fill-base-100 stroke-base-content/40' : 'fill-base-200 stroke-base-content/40'); if (name) text(x + 6, y + 16, name, 'fill-base-content/70'); },
        bar: (x, y, w) => rect(x, y, w, 5, 'fill-base-content/20 stroke-transparent', 2),
        ink: (x, y, w, h) => rect(x, y, w, h, 'fill-blue-300 stroke-transparent', 2),
        dot: (x, y, on) => out.push(`<circle cx="${x}" cy="${y}" r="2.5" class="${on ? 'fill-blue-600' : 'fill-base-content/30'}"/>`),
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
          <!-- ── UI / Model: the taxonomy as nested boxes, and the kinds an
               object and a collection come in (modelTreeSvg, modelKindsSvg),
               in figureFrame: a tapped mark's row (modelTerm) beside the
               figures, or on a phone the marks as a list (modelRows) and the
               row as a detail with Back. -->
          <section x-show="mapTab==='model'" data-pattern="figure">
            <p x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></p>
            ${figureFrame({ id: 'model', rows: 'modelRows', title: "modelTerm?.name || ''", detail: `
              <template x-if="modelTerm">
                <div class="flex flex-col gap-2">
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <span class="badge badge-sm badge-ghost" x-text="modelTerm.kind"></span>
                  </div>
                  <p class="text-base" x-text="modelTerm.gloss"></p>
                  <p x-show="modelTerm.test" class="text-sm text-base-content/60"><span class="font-medium">Test:</span> <span x-text="modelTerm.test"></span></p>
                  <!-- A body pattern's regions drawn and named (modelPatternSvg),
                       beside the parts its row names, read from parts.csv. -->
                  <div x-show="modelTerm.sketch || modelTerm.parts?.length" class="flex flex-col @xl:flex-row gap-4 @xl:items-start">
                    <div x-show="modelTerm.sketch" class="flex flex-col gap-1.5 shrink-0" data-diagram="map-model-pattern" x-html="modelTerm.sketch"></div>
                    <ul x-show="modelTerm.parts?.length" class="flex flex-col gap-1 min-w-0" data-part="list">
                      <template x-for="p in (modelTerm.parts || [])" :key="p.part">
                        <li class="text-base" data-part="item"><code class="font-mono" x-text="p.part"></code>
                          <span x-text="p.gloss"></span><span x-show="p.optional" class="text-sm text-base-content/50"> (optional)</span></li>
                      </template>
                    </ul>
                  </div>
                  <div x-show="modelTerm.codes.length" class="flex flex-wrap gap-1.5">
                    <template x-for="c in modelTerm.codes" :key="c.key">
                      <button type="button" class="${mapChip} ${mapChipOff}" @click="modelSel = c.key" :data-at="'model-code-' + c.key">
                        <span x-text="c.name"></span><span class="tabular-nums text-base-content/50" x-text="c.n"></span></button>
                    </template>
                  </div>
                  <div x-show="modelTerm.axis" class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-2">
                      <span class="text-sm text-base-content/60" x-text="window.plural(modelTerm.units.length, 'page or tab coded with it', 'pages and tabs coded with it')"></span>
                      <button x-show="modelTerm.units.length && (modelTerm.axis in patPick)" type="button" class="btn btn-ghost btn-xs" @click="modelShowUnits()">Show on the Pages tab <i class="ph ph-arrow-right"></i></button>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      <template x-for="u in modelTerm.units.slice(0, 24)" :key="u.unit">
                        <span class="badge badge-ghost" x-text="u.label"></span>
                      </template>
                      <span x-show="modelTerm.units.length > 24" class="text-sm text-base-content/50" x-text="'and ' + (modelTerm.units.length - 24) + ' more'"></span>
                    </div>
                  </div>
                </div>
              </template>`,
              figures: '<div class="grid gap-8 @5xl:grid-cols-2 items-start"><div data-diagram="map-model-tree" x-html="modelTree"></div><div data-diagram="map-model-kinds" x-html="modelKinds"></div></div>',
              phone: '<div data-diagram="map-model-tree" data-at="diagram-map-model-tree-phone" x-html="modelTree"></div>' })}
          </section>
      `,

      get modelTree(){ return this.mapKit, modelTreeSvg((l) => this.modelDef(l), this.modelSel); },
      get modelKinds(){ return modelKindsSvg((l) => this.modelDef(l)); },
      // The Model tab's picked mark, a MODEL_TERMS key ('' for none), held in
      // the address as &term= (figSel). Assigning it moves the detail.
      get modelSel(){ return this.figSel('model'); },
      set modelSel(v){ this.figPick('model', v || ''); },
      // The phone's list for the Model: the figures' marks in their reading
      // order, grouped as the two figures group them. A group heading has no
      // key of its own, so it selects its family.
      get modelRows(){
        const def = id => this.modelDef(id), row = (id, depth) => { const d = def(id);
          return d && { key: d.key, depth, title: d.name, sub: '', pic: modelPic(id), kids: 0 }; };
        return [
          ...['frame', 'body'].map(id => row(id, 0)),
          row('object', 0), ...['figure', 'document', 'record', 'tool'].map(id => row(id, 1)),
          row('collection', 0), ...['list', 'card-grid', 'table', 'deck', 'item'].map(id => row(id, 1)),
          row('arrangement', 0), ...MODEL_FAMILIES.arrangement.codes.map(id => row(id, 1)),
        ].filter(Boolean).filter((r, i, a) => a.findIndex(x => x.key === r.key) === i);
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
      modelDef(id){
        const t = this.modelLookup(MODEL_TERMS[id]?.key);
        return t && { ...t, on: t.key === this.modelSel };
      },
      // The picked term with what the coding holds for it: for a code, the
      // units coded with it; for a dimension or a family of the figure's, its
      // codes with their counts; for a part, the patterns that name it.
      get modelTerm(){
        const t = this.modelLookup(this.modelSel);
        if (!t) return null;
        const R = this.patReg, rows = R.rows || [];
        const codesOf = (u, axis) => window.Csv.list(u[axis]).map(x => x.split(':')[0]);
        if (t.family) return { ...t, units: [], codes: MODEL_FAMILIES[t.family].codes.map(k => (R.codes || []).find(c => c.axis === 'body' && c.code === k)).filter(Boolean)
          .map(c => ({ key: 'body:' + c.code, name: c.name, n: rows.filter(u => codesOf(u, 'body').includes(c.code)).length })) };
        if (t.dim) return { ...t, units: [], codes: (R.codes || []).filter(c => c.axis === t.dim)
          .map(c => ({ key: t.dim + ':' + c.code, name: c.name, n: rows.filter(u => codesOf(u, t.dim).includes(c.code)).length })) };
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
      // Opens the Pages tab filtered to the picked code.
      modelShowUnits(){
        const t = this.modelTerm;
        if (!t?.axis || !(t.axis in this.patPick)) return;
        this.patClear();
        this.patPickSet(t.axis, t.code);
        this.setTab('units');
      },
    };
  });
}
if (window.Alpine?.data) registerMapModel();
else document.addEventListener('alpine:init', registerMapModel);
(window.__mapParts = window.__mapParts || {}).model = true;
