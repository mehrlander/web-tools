// map-units.js: the Map's Units, Dimensions, Patterns, Forms and Model tabs (map.js, MAP_PARTS), in a file of their own.
// How the estate's pages are built, as coded in data/ui-units/: each unit and
// its codes, the dimensions they fall under, the body patterns, the forms of
// docs/forms/, and the model that names the regions of a page.
//
// Mounted by the Map the first time one of these tabs is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapUnits() {
  Alpine.data('mapUnits', function () {
    const {
      useRef, SUBJECTS, esc, sheetMarked, tally, UI_CODES, UI_UNITS, UI_CODED, UI_PARTS, UI_DIMS,
      UI_INSTANCES, UI_PRIVATE, UI_THUMBS, UI_THUMBS_PRIVATE, selRef, mapPillStrip, mapStickGroup,
      mapToolbar, mapChip, mapChipOn, mapChipOff, mapChipNone, sk, C, figureFrame,
    } = window.MapUi;

    // The list of the estate's forms by job and by answer, which the Forms
    // subview reads for the README's own rows.
    const FORMS_DOC = 'docs/forms/README.md';
    // The search a body code owes, from codes.csv's `search` cell (inquiry
    // view-search-9l12tr, question 1): a list-like body owes a filter when it
    // can run longer than one screen, a document owes find in page, and the
    // rest owe none. Read on the Patterns tab's meta line.
    const PAT_SEARCH = { filter: 'owes a filter when long', find: 'owes find in page', none: 'owes no search' };
    const UI_CODEBOOK = 'data/ui-units/codebook.md';
    const UI_UNITS_TOOL = 'node/ui-units.mjs';
    const BODY_SKETCH = {
      list: () => sk.col(sk.n(5, () => sk.bar('h-[5px]')), 'w-full'),
      grid: () => sk.col(sk.bar('h-[5px] bg-base-content/45')
        + sk.n(4, () => `<span class="grid grid-cols-3 gap-[2px]">${sk.n(3, () => sk.bar('h-[5px]'))}</span>`), 'w-full'),
      'card-grid': () => `<span class="grid grid-cols-3 gap-[3px] w-full">${sk.n(6, () => sk.box('h-[17px]'))}</span>`,
      'list-detail': () => sk.row(sk.col(sk.n(5, (i) => i === 1 ? sk.ink('h-[5px]') : sk.bar('h-[5px]')), 'w-[38%]')
        + sk.box('flex-1'), 'w-full h-full'),
      'linked-swiper': () => sk.row(sk.col(sk.n(4, (i) => i === 0 ? sk.ink('h-[5px]') : sk.bar('h-[5px]')), 'w-[30%]')
        + sk.row(sk.ink('w-[60%] shrink-0') + sk.box('w-[60%] shrink-0'), 'flex-1 overflow-hidden'), 'w-full h-full'),
      'header-swiper': () => sk.col(sk.box('h-[14px] bg-base-content/25')
        + sk.row(sk.n(3, () => sk.box('w-[42%] shrink-0')), 'flex-1 overflow-hidden'), 'w-full h-full'),
      'source-beside': () => sk.row(sk.col(sk.n(5, (i) => sk.bar('h-[4px]' + (i % 2 ? ' w-4/5' : ''))), 'flex-1')
        + '<span class="w-px bg-base-content/35"></span>' + sk.col(sk.ink('h-[5px] w-3/4') + sk.box('flex-1'), 'flex-1'), 'w-full h-full'),
      figure: () => `<span class="flex items-end gap-[3px] w-full h-full">${[40, 70, 55, 90, 30, 65].map(h => sk.ink(`flex-1 h-[${h}%]`)).join('')}</span>`,
      fields: () => sk.col(sk.n(4, () => sk.row(sk.bar('h-[5px] w-[32%] bg-base-content/45') + sk.bar('h-[5px] flex-1'))), 'w-full'),
      document: () => sk.col(sk.bar('h-[6px] w-3/5 bg-base-content/45') + sk.n(4, (i) => sk.bar('h-[4px]' + (i === 3 ? ' w-2/3' : ''))), 'w-full'),
      tool: () => sk.col('<span class="block h-[11px] rounded-[3px] border border-base-content/45"></span>'
        + sk.ink('h-[5px] w-1/3') + sk.box('flex-1'), 'w-full h-full'),
      'app-split': () => sk.row(sk.n(2, () => sk.col(sk.bar('h-[5px] bg-base-content/45') + sk.box('flex-1'), 'flex-1')), 'w-full h-full'),
      host: () => `<span class="block w-full h-full rounded-[3px] border border-base-content/35 p-[3px]">${sk.box('w-full h-full')}</span>`,
      'list-stack': () => sk.col(sk.n(3, () => sk.bar('h-[4px]')) + '<span class="h-px bg-base-content/35"></span>'
        + sk.n(3, () => sk.bar('h-[4px]')), 'w-full'),
      'deck-page': () => sk.col(sk.ink('flex-1') + `<span class="flex justify-center gap-[3px]">${sk.n(4, (i) =>
        `<span class="size-[4px] rounded-full ${i === 1 ? 'bg-primary/60' : 'bg-base-content/25'}"></span>`)}</span>`, 'w-full h-full'),
    };
    const PHONE_SKETCH = {
      same: () => sk.bar('h-[6px] bg-base-content/45') + sk.n(6, () => sk.bar('h-[5px]')),
      stack: () => sk.box('h-[38%]') + sk.box('flex-1'),
      hide: () => sk.bar('h-[6px] bg-base-content/45') + sk.n(4, () => sk.bar('h-[5px]'))
        + '<span class="block flex-1 rounded-[3px] border border-dashed border-base-content/30"></span>',
      switch: () => `<span class="flex gap-[2px] p-[2px] rounded-full bg-base-content/10">${sk.ink('h-[5px] flex-1 rounded-full')}<span class="block h-[5px] flex-1"></span></span>`
        + sk.box('flex-1'),
      takeover: () => `<span class="flex-1 rounded-[4px] bg-primary/25 p-[3px] flex flex-col gap-[3px]"><span class="block size-[5px] rounded-full bg-base-content/40"></span>${sk.n(3, () => sk.bar('h-[4px]'))}</span>`,
      'wrap-cost': () => sk.n(4, () => sk.row(sk.n(3, () => sk.bar('h-[5px] flex-1')))) + sk.box('h-[18%] mt-auto'),
      squeeze: () => sk.row(sk.box('w-[64%]') + sk.col(sk.n(7, () => sk.bar('h-[3px]')), 'flex-1'), 'flex-1'),
    };
    // A body sketch in its frame, a phone sketch in a phone.
    const bodySketch = (code, icon) => `<span class="w-[5.5rem] h-[3.75rem] shrink-0 rounded-md border border-base-300 bg-base-200/60 p-[5px] flex items-start">${
      BODY_SKETCH[code] ? BODY_SKETCH[code]() : `<i class="ph ${icon || 'ph-square'} text-2xl text-base-content/40 m-auto"></i>`}</span>`;
    const phoneSketch = (code, icon) => `<span class="w-[4.25rem] h-[7.5rem] shrink-0 rounded-[11px] border-2 border-base-content/30 bg-base-100 p-[5px] flex flex-col gap-[3px]">${
      PHONE_SKETCH[code] ? PHONE_SKETCH[code]() : `<i class="ph ${icon || 'ph-device-mobile'} text-2xl text-base-content/40 m-auto"></i>`}</span>`;
    // The UI model, drawn: what the Browser tab's other tabs are about and how
    // the parts relate. Each box is a concept and each line a relationship,
    // named by its verb, with how many sit at each end (N many, 1 one, 0..1 at
    // most one); the dashed lines are the markers the HTML carries. A box with
    // a tab of its own (data-go) opens it. Counts come from the loaded tables
    // where the Map has them, and are left out where it does not.
    // ── The Model tab's two figures ─────────────────────────────────────────
    // The taxonomy as nested boxes, then the kinds an object and a collection
    // come in, drawn when the tab renders in the theme's classes. The
    // Pages (route key units) and Patterns tabs hold the counts.
    const svgKit = () => {
      const out = [];
      const t = (x, y, s, cls = 'fill-base-content/60', o = {}) => out.push(`<text x="${x}" y="${y}" font-size="${o.size || 14}" class="${cls}"`
        + (o.bold ? ' font-weight="700"' : '') + (o.anchor ? ` text-anchor="${o.anchor}"` : '')
        + (o.mono ? ' font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"' : '') + `>${esc(s)}</text>`);
      const box = (x, y, w, h, cls, o = {}) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 8}" stroke-width="${o.sw || 1.5}" class="${cls}"`
        + (o.dash ? ' stroke-dasharray="5 3"' : '') + '/>');
      const svg = (w, h, label) => `<svg viewBox="0 0 ${w} ${h}" class="block w-full max-w-[30rem] h-auto mx-auto" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="${label}">${out.join('')}</svg>`;
      return { t, box, svg, raw: (s) => out.push(s), body: () => out.join('') };
    };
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
      fields: { key: 'body:fields', label: 'Fields' }, item: { key: 'part:item', label: 'Item' },
      figure: { key: 'body:figure', label: 'Figure' }, document: { key: 'body:document', label: 'Document' },
      record: { key: 'body:fields', label: 'Fields' }, tool: { key: 'body:tool', label: 'Tool' },
      list: { key: 'body:list', label: 'List' }, 'card-grid': { key: 'body:card-grid', label: 'Card grid' },
      table: { key: 'body:grid', label: 'Grid' }, deck: { key: 'body:deck-page', label: 'Deck page' },
      object: { key: 'family:object', label: 'Object' }, collection: { key: 'family:collection', label: 'Collection' },
      'list-detail': { key: 'body:list-detail', label: 'List and detail' },
      'header-swiper': { key: 'body:header-swiper', label: 'Header over swiper' },
      'linked-swiper': { key: 'body:linked-swiper', label: 'Linked list and swiper' },
    };
    // A mark's dot in the phone's list, in the figure's own colours.
    const MODEL_TONE = { frame: 'chrome', body: 'coll', collection: 'coll', list: 'coll', 'card-grid': 'coll', table: 'coll', deck: 'coll' };
    // The figure's two groups of body codes: the patterns that draw one
    // object whole, and those that draw a run of items. The codes are rows of
    // codes.csv; the grouping is the figure's own.
    const MODEL_FAMILIES = {
      object: { name: 'Object', gloss: 'one object, drawn whole; the Body patterns that draw one', codes: ['figure', 'document', 'fields', 'tool'] },
      collection: { name: 'Collection', gloss: 'a run of items; the Body patterns that draw one', codes: ['list', 'card-grid', 'grid', 'deck-page'] },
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
      return `<g data-model-term="${d.key}" data-node="${d.key}" data-title-tip=""${esc(tip)}" data-title-tip-lead="${esc(d.name)}" tabindex="0" role="button"`
        + ` aria-label="${esc(d.name)}" aria-pressed="${d.on}" class="cursor-pointer outline-none hover:opacity-70 focus-visible:opacity-70${d.on ? ' [&_rect]:stroke-[3]' : ''}">${inner}</g>`;
    };
    // ── The Model tab's tree: the UI taxonomy from the shell down, drawn by
    // the diagram kit's org layout (lib/kits/diagram.js) as one indented
    // stack, with Body's two families side by side (cols: 2). A node a
    // registry row defines (MODEL_TERMS) takes the row's name and key, so a
    // tap selects it through the frame (figTap) and the picked one is drawn
    // in the primary stroke; Shell, Page, Overlay and the note under Object
    // have no row and stay plain. The second line of each box is the
    // figure's own gloss, and the row's definition is the box's tooltip.
    // Phone: below 48rem the frame shows the marks as a list (modelRows) in
    // place of the figure; the stack itself reads at any width.
    const modelTreeSvg = (def, sel) => {
      const D = window.Diagram;
      if (!D) return '';
      const mark = (id, sub, tone, children) => {
        const d = def?.(id), aka = MODEL_TERMS[id]?.aka;
        return { key: d?.key, title: modelName(def, id), sub, tone, children,
                 tip: d ? (aka ? `Also called ${aka}: ${d.gloss}` : d.gloss) : undefined };
      };
      const tree = { title: 'Shell', sub: 'bars and buttons around every page', tone: 'neutral', children: [
        { title: 'Page', sub: 'everything inside the shell', tone: 'plain', children: [
          mark('frame', 'tabs, search, chips, caption', 'accent'),
          { ...mark('body', 'what the page shows', 'info'), cols: 2, children: [
            mark('object', 'one object', 'secondary', [
              mark('fields', '', 'plain'),
              { title: 'can hold a collection', tone: 'ghost' },
            ]),
            mark('collection', 'a run of items', 'primary', [
              mark('item', 'an object', 'secondary'),
            ]),
          ] },
        ] },
        { title: 'Overlay', sub: 'opens over a page', tone: 'ghost' },
      ] };
      const f = D.org(tree, { width: 360, columns: false, splitMin: 240, sel });
      return `<svg viewBox="0 0 ${f.w} ${f.h}" class="block w-full max-w-[30rem] h-auto mx-auto" font-family="inherit" role="img" aria-label="A page and what it holds">${f.svg}</svg>`;
    };
    const modelKindsSvg = (def) => {
      const { t, svg } = svgKit();
      const g = (x, y, parts) => `<g transform="translate(${x},${y})">${parts}</g>`;
      const r = (x, y, w, h, cls, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 2}" stroke-width="${o.sw || 1}" class="${cls}"${o.dash ? ' stroke-dasharray="3 2"' : ''}/>`;
      const bar = (x, y, w, h, cls) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="${cls}"/>`;
      const label = (x, y, s, cls = 'fill-base-content') => `<text x="${x}" y="${y}" font-size="14" class="${cls}">${esc(s)}</text>`;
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
      const head = (x, cls, sub) => (k, n) => `<text x="${x}" y="20" font-size="16" font-weight="700" text-anchor="middle" class="${cls}">${esc(n)}</text>`
        + `<text x="${x}" y="38" font-size="14" text-anchor="middle" class="fill-base-content/60">${sub}</text>`;
      const extra = [];
      [['object', head(80, C.unitInk, 'one object')], ['collection', head(240, C.collInk, 'a run of items')]]
        .forEach(([k, h]) => extra.push(modelMark(def, k, h(k, modelName(def, k)))));
      Object.entries(UG).forEach(([k, p], j) => extra.push(modelMark(def, k, g(12, 52 + j * 42, r(0, 0, 40, 30, C.unit, { r: 4, sw: 1.5 }) + p) + label(62, 72 + j * 42, modelName(def, k)))));
      Object.entries(CG).forEach(([k, p], j) => extra.push(modelMark(def, k, g(172, 52 + j * 42, r(0, 0, 40, 30, C.coll, { r: 4, sw: 1.5, dash: true }) + p) + label(222, 72 + j * 42, modelName(def, k)))));
      extra.push('<path d="M160,8 L160,220" class="stroke-base-content/15" stroke-width="1.5"/>');
      t(10, 248, 'Arrangements put them together', 'fill-base-content', { bold: true });
      // The three body patterns that join an object and a collection, or two
      // collections; the two swipers draw their strip of cards.
      [['list-detail', [r(0, 0, 40, 30, C.coll, { r: 3, sw: 1.5, dash: true }), r(44, 0, 40, 30, C.unit, { r: 3, sw: 1.5 })]],
       ['header-swiper', [r(0, 0, 84, 10, C.unit, { r: 3, sw: 1.5 }), r(0, 13, 84, 19, C.coll, { r: 3, sw: 1.5, dash: true }), strip(4, 16, 76, 13)]],
       ['linked-swiper', [r(0, 0, 30, 30, C.coll, { r: 3, sw: 1.5, dash: true }), r(34, 0, 50, 30, C.coll, { r: 3, sw: 1.5, dash: true }), strip(37, 4, 44, 22)]]]
        .forEach(([id, parts], i) => { const y = 262 + i * 42; extra.push(modelMark(def, id, g(12, y, parts.join('')) + label(108, y + 20, modelName(def, id)))); });
      return svg(320, 392, 'The kinds of object and collection, and the arrangements that join them').replace('</svg>', extra.join('') + '</svg>');
    };
    // ── A body pattern drawn with its regions named, for the Model tab's
    // detail when a pattern is picked. The dashed blue box is the body. A
    // region is drawn one of two ways:
    //
    //   part    violet, its label in mono: a part the code's `parts` cell
    //           names, which a page writes into its HTML as data-part.
    //   named   grey: a region the code's gloss names and no part stands for.
    //
    // Brought back from web-tools#1267's second figure. Drawn here rather
    // than with BODY_SKETCH, the Patterns tab's thumbnails, which are 88
    // pixels wide and have no room for a word.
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
      'linked-swiper': d => { d.r(8, 8, 60, 100, 'list'); [32, 50, 68, 86].forEach(y => d.bar(15, y, 46)); d.r(74, 8, 138, 100, 'strip'); d.r(81, 30, 86, 70, 'card', true); d.r(173, 30, 33, 70, '', true); },
      'header-swiper': d => { d.r(8, 8, 204, 34, 'fixed region'); d.r(8, 48, 204, 60, 'strip'); d.r(60, 54, 92, 48, '', true); d.r(158, 54, 48, 48, '', true); },
      'source-beside': d => { d.r(8, 8, 94, 100, 'reader'); [34, 48, 62, 76].forEach(y => d.bar(16, y, 78)); d.rule(109); d.r(116, 8, 96, 100, 'material'); },
      'list-stack': d => [8, 43, 78].forEach(y => { d.r(8, y, 204, 30, 'list'); d.bar(60, y + 13, 140); }),
      'app-split': d => { d.r(8, 8, 99, 100, 'view'); d.r(113, 8, 99, 100, 'view'); },
      host: d => d.r(8, 8, 204, 100, 'held page'),
    };
    const modelPatternSvg = (code) => {
      const draw = MODEL_PATTERNS[code];
      if (!draw) return '';
      const out = [];
      const text = (x, y, s, cls, mono) => out.push(`<text x="${x}" y="${y}" font-size="${mono ? 13 : 14}" class="${cls}"`
        + (mono ? ' font-family="ui-monospace, SFMono-Regular, Menlo, monospace"' : '') + `>${esc(s)}</text>`);
      const rect = (x, y, w, h, cls, r = 5) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke-width="1.2" class="${cls}"/>`);
      draw({
        // A part; `inner` is a part drawn inside another, on white so the two tell apart.
        p: (x, y, w, h, name, inner) => { rect(x, y, w, h, inner ? 'fill-base-100 stroke-violet-600' : 'fill-violet-100 stroke-violet-600'); text(x + 6, y + 16, name, 'fill-violet-700', true); },
        // A region the gloss names; an empty name is a repeat of the one before.
        r: (x, y, w, h, name, inner) => { rect(x, y, w, h, inner ? 'fill-base-100 stroke-base-content/40' : 'fill-base-200 stroke-base-content/40'); if (name) text(x + 6, y + 16, name, 'fill-base-content/70'); },
        bar: (x, y, w) => rect(x, y, w, 5, 'fill-base-content/20 stroke-transparent', 2),
        ink: (x, y, w, h) => rect(x, y, w, h, 'fill-blue-300 stroke-transparent', 2),
        dot: (x, y, on) => out.push(`<circle cx="${x}" cy="${y}" r="2.5" class="${on ? 'fill-blue-600' : 'fill-base-content/30'}"/>`),
        rule: (x) => rect(x - 1, 8, 2, 100, 'fill-base-content/40 stroke-transparent', 0),
      });
      return `<svg viewBox="0 0 220 116" class="block w-full h-auto max-w-[17rem]" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="The pattern's regions">`
        + '<rect x="1" y="1" width="218" height="114" rx="8" stroke-width="1.5" stroke-dasharray="5 3" class="fill-blue-50 stroke-blue-600"/>' + out.join('') + '</svg>';
    };
    // The forms README's two tables, cell by cell as written and keyed by
    // their first column, and its paragraph on the forms that record no
    // answer. A table is the run of pipe rows under the header row whose first
    // cell is `first`; a cell holds no pipe, which the README's rows bear out.
    const mdTableRows = (md, first) => {
      const lines = String(md || '').split('\n');
      const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const at = lines.findIndex(l => l.trim().startsWith('|') && cells(l)[0] === first);
      const rows = [];
      if (at >= 0) for (let i = at + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(cells(lines[i]));
      return rows;
    };
    const mdPara = (md, start) => (String(md || '').split(/\n\s*\n/).find(p => p.trim().startsWith(start)) || '').replace(/\s+/g, ' ').trim();
    // Inline Markdown as HTML, for a cell or a sentence written as Markdown:
    // links open in a new tab and wear the link style, and `resolve` turns a
    // relative href into one that means something here.
    const inlineMd = (s, resolve) => {
      if (!s) return '';
      const d = document.createElement('div');
      d.innerHTML = window.marked?.parseInline ? window.marked.parseInline(s) : window.esc(s);
      for (const a of d.querySelectorAll('a[href]')) {
        const h = a.getAttribute('href');
        if (!/^(https?:|#)/.test(h) && resolve) a.setAttribute('href', resolve(h) || h);
        a.setAttribute('target', '_blank');
        a.className = 'link link-primary';
      }
      for (const c of d.querySelectorAll('code')) c.className = 'font-mono';
      return d.innerHTML;
    };
    const formsReadme = md => ({
      jobs: Object.fromEntries(mdTableRows(md, 'Job').map(([k, reader, forms]) => [k, { reader, forms }])),
      answers: Object.fromEntries(mdTableRows(md, 'Answer').map(([k, reader, form, lands]) => [k, { reader, form, lands }])),
      unanswered: mdPara(md, 'An answer counts only'),
      inbox: mdPara(md, 'An **inbox**'),
    });
    const FORM_SWIPER = new WeakMap(), FORM_DECK = new WeakMap();

    return {
      init() {
        // Back and Forward to a form link select its form.
        this._formPop = () => {
          const query = new URLSearchParams(location.search);
          if (query.get('view') !== 'map' || query.get('tab') !== 'forms' || !query.get('form')) return;
          this.formSel = query.get('form');
          FORM_SWIPER.get(document.querySelector('[data-form-root]'))?.pick?.(this.formSel);
        };
        window.addEventListener('popstate', this._formPop);
        this.partOpened('units', this);
      },
      destroy() { window.removeEventListener('popstate', this._formPop); },

      tabReads(tab) {
        const P = [];
        switch (tab) {
          case 'model':
            P.push(this.loadPatterns());
            // modelKit is the diagram's reactive signal that the kit is there.
            // Set it whether this tab loads the kit or another tab already has:
            // the diagram's first evaluation, at mount, returns before it reads
            // anything else, so nothing but this flag draws it again.
            P.push(Promise.resolve(window.Diagram || window.gh?.load?.('kits/diagram.js')).then(() => { this.modelKit = true; }).catch(() => {}));
            break;
          case 'units': case 'patterns': case 'dimensions':
            P.push(this.loadPatterns()); break;
          case 'forms':
            P.push(this.loadForms()); break;
        }
        return Promise.all(P);
      },

      tabSources({ add }) {
        switch (this.mapTab) {
          case 'model':
            add(UI_CODEBOOK, 'Reference'); break;
          case 'units':
          case 'patterns':
          case 'dimensions':
            [UI_DIMS, UI_CODES, UI_PARTS].forEach(p => add(p, 'Definitions'));
            if (this.patScope !== 'bd') [UI_UNITS, UI_CODED, UI_INSTANCES].forEach(p => add(p, 'Measurement'));
            if (this.hasToken() && this.patScope !== 'wt') [UI_UNITS, UI_CODED, UI_INSTANCES].forEach(p => add(p, 'Private measurement', '', UI_PRIVATE));
            if (this.mapTab === 'units') {
              if (this.hasToken() && this.patScope !== 'bd') add(UI_THUMBS + 'thumbs.csv', 'Screenshots', '', this.registry());
              if (this.hasToken() && this.patScope !== 'wt') add(UI_THUMBS_PRIVATE + 'thumbs.csv', 'Private screenshots', '', this.registry());
            }
            add(UI_CODEBOOK, 'Reference'); add(UI_UNITS_TOOL, 'Builder'); break;
          case 'forms':
            add(FORMS_DOC, 'Definitions', 'What a form is, the jobs and the respond forms'); add(SUBJECTS, 'Definitions', 'The object types');
            add(UI_CODES, 'Definitions', 'The job and answer codes');
            [UI_UNITS, UI_CODED].forEach(p => add(p, 'Measurement'));
            if (this.hasToken()) [UI_UNITS, UI_CODED].forEach(p => add(p, 'Private measurement', '', UI_PRIVATE));
            if (this.hasToken()) add(UI_THUMBS + 'thumbs.csv', 'Screenshots', '', this.registry());
            add(UI_CODEBOOK, 'Reference'); break;
        }
      },

      template: `
          <!-- ── UI / Model: the taxonomy as nested boxes, and the kinds an
               object and a collection come in (modelTreeSvg, modelKindsSvg),
               in figureFrame: a tapped mark's row (modelTerm) beside the
               figures, or on a phone the marks as a list (modelRows) and the
               row as a detail with Back. -->
          <section x-show="mapTab==='model'" data-pattern="figure">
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
                        <li class="text-base" data-part="item"><code class="font-mono text-violet-700" x-text="p.part"></code>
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
                      <span class="text-sm text-base-content/60" x-text="plural(modelTerm.units.length, 'page') + ' coded with it'"></span>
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
          <!-- ── UI / Patterns: the arrangements a unit's main region takes ──
               One item per body code of data/ui-units/codes.csv, most used
               first: its sketch (BODY_SKETCH), its name and definition (gloss),
               a line counting its units, how many the markup check loaded that
               declare it, the kit that draws it and whether it names parts,
               and its units, which open as a deck of their cards at the one
               tapped. Reads what loadPatterns() reads (patLedger). -->
          <section x-show="mapTab==='patterns'">
            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patReg">
              <div class="flex flex-col gap-3">
                <p x-show="patNote" class="text-sm text-warning/80" x-text="patNote"></p>
                <!-- Declared a List with named parts: each pattern an item. -->
                <div class="grid" data-pattern="list">
                  <div class="grid border-t border-base-200" data-part="list">
                    <template x-for="r in patLedger" :key="'pl-' + r.code">
                      <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 py-3 border-b border-base-200" data-part="item">
                        <span class="row-span-4" x-html="patSketch(r.code, r.icon)"></span>
                        <span class="text-lg font-semibold leading-tight" :class="r.coded ? '' : 'text-base-content/50'" x-text="r.name" data-part="title"></span>
                        <span x-text="r.gloss" data-part="summary"></span>
                        <span class="text-sm text-base-content/60" data-part="meta"
                              x-text="[r.coded ? (r.checked ? r.declared + ' of ' + r.checked + ' checked declare it' : 'none checked') : 'no pages',
                                       r.kits ? 'drawn by ' + r.kits : 'no kit draws it', r.parts ? 'names its parts' : 'no parts', r.search].filter(Boolean).join(' · ')"></span>
                        <details x-show="r.units.length" class="min-w-0" data-part="links">
                          <summary class="text-sm text-primary cursor-pointer select-none" x-text="r.units.length + (r.units.length === 1 ? ' page' : ' pages')"></summary>
                          <div class="flex flex-wrap gap-1.5 pt-2">
                            <template x-for="(u, i) in r.units" :key="'plu-' + u.unit">
                              <button type="button" class="px-2 py-0.5 rounded-md text-sm bg-base-200 hover:bg-base-300 text-left"
                                      @click="openPatternDeck(r.units, i, r.name)" x-text="u.label"></button>
                            </template>
                          </div>
                        </details>
                      </div>
                    </template>
                  </div>
                </div>
              </div>
            </template>
          </section>
          <!-- ── Browser / Forms: the estate's forms as one set ────────────────
               One list over a strip of cards (html-style rule 11, the
               linked-swiper kit), grouped as docs/forms/README.md divides a
               form: respond forms, one per answer code, then object forms, one
               per subject, then the object types the coding marks ? that are
               not subjects yet. A row's book says whether the README names it
               and its number is the coded pages that carry it; its card quotes
               the README's row and draws those pages' shots side by side, the
               look a form is recognized by. The job chips narrow the pages. -->
          <section x-show="mapTab==='forms'">
            ${mapToolbar(`<div x-show="formRows.length" class="flex items-center gap-3 min-w-0 w-full">
                    <span class="inline-flex items-baseline gap-1.5 min-w-0 truncate">${tally('form', 'formTally.forms')}<span class="text-sm text-base-content/50 tabular-nums truncate"
                          x-text="'· ' + (formTally.cands ? formTally.cands + ' other types · ' : '') + formTally.pages + (formTally.pages === 1 ? ' page' : ' pages')"></span></span>
                    <div class="join shrink-0 ml-auto">
                      <template x-for="k in [{ k: 'desk', n: 'Desktop shots, 1280 wide', i: 'ph-desktop' }, { k: 'phone', n: 'Phone shots, 390 wide', i: 'ph-device-mobile' }]" :key="'fs-' + k.k">
                        <button type="button" class="btn btn-sm btn-square join-item max-sm:h-11 max-sm:w-11"
                                :class="patShot === k.k ? 'btn-neutral' : 'btn-ghost'"
                                :aria-pressed="patShot === k.k" :aria-label="k.n" :data-title-tip="k.n" @click="patShot = k.k">
                          <i class="ph text-lg" :class="k.i"></i></button>
                      </template>
                    </div>
                  </div>`)}

            <div x-show="formRows.length" class="${mapPillStrip} items-center gap-2 mb-3 text-sm" data-slot="frame:count-chips" data-at="form-jobs">
                  <button type="button" @click="formJob = ''" :aria-pressed="!formJob"
                          class="${mapChip}" :class="!formJob ? '${mapChipOn}' : '${mapChipOff}'"><span>Every job</span></button>
                  <template x-for="j in formJobs" :key="'fj-' + j.code">
                    <button type="button" @click="formJob = formJob === j.code ? '' : j.code" :aria-pressed="formJob === j.code" :data-title-tip="j.tip"
                            class="${mapChip}" :class="formJob === j.code ? '${mapChipOn}' : '${mapChipOff}'">
                      <span x-text="j.name"></span><span class="opacity-60 tabular-nums" x-text="j.n"></span></button>
                  </template>
            </div>

            <div x-show="formsLoading || patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="formsErr || patErr" class="text-base text-error font-mono" x-text="formsErr || patErr"></div>
            <p x-show="patNote && formRows.length" class="text-sm text-warning/80 mb-2" x-text="patNote"></p>
            <div x-show="formRows.length" data-form-root data-pattern="linked-swiper" data-at="form-strip"
                 x-effect="mapTab === 'forms' && formIds && (patThumbs, patShot, patBlobs, patMarks, $nextTick(() => formsMount($el)))">
              <div data-form-list role="listbox" aria-label="Forms" data-slot="list" data-part="list">
                <template x-for="g in formGroups" :key="g.key">
                  <div role="group" :aria-label="g.label">
                    <h3 class="sticky top-0 z-10 flex items-center gap-2 bg-base-200 px-2.5 py-1 text-sm font-semibold text-base-content/70">
                      <span class="min-w-0 flex-1" x-text="g.label"></span>
                      <i class="ph ph-book-open w-6 shrink-0 text-center text-base" data-title-tip="Named in docs/forms/README.md" aria-label="Named in the README"></i>
                      <i class="ph ph-squares-four w-8 shrink-0 text-right text-base" data-title-tip="Coded pages that carry the form" aria-label="Pages"></i>
                    </h3>
                    <template x-for="r in g.rows" :key="r.id">
                      <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === formSel ? 0 : -1" :aria-selected="String(r.id === formSel)"
                           class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10"
                           :class="r.units.length ? '' : 'text-base-content/50'">
                        <i class="ph w-5 shrink-0 text-center text-base text-base-content/60" :class="r.icon" aria-hidden="true"></i>
                        <span class="min-w-0 flex-1 truncate text-base" x-text="r.name"></span>
                        <i class="ph-bold w-6 shrink-0 text-center" role="img"
                           :class="r.named ? 'ph-check text-success' : 'ph-minus text-base-content/40'"
                           :aria-label="r.named ? 'named in the README' : 'not named in the README'"></i>
                        <span class="w-8 shrink-0 font-mono text-sm text-right tabular-nums" :class="r.units.length ? 'text-base-content/70' : 'text-base-content/40'" x-text="r.units.length"></span>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-form-card data-part="detail"></div>
            </div>
          </section>
          <!-- ── UI / Dimensions: what the units are coded on ─────────────────
               The layer above the Gallery. Each dimension is a row of
               data/ui-units/dimensions.csv and its codes are codes.csv's rows
               whose axis names it, so a code renamed there is renamed here.
               By dimension, a block per dimension: what it holds, whether a
               unit takes one code or any number, and one row per code with
               its share of the units in scope, opening to its gloss and its
               units. As a table, the same values one row per unit; a sort by a
               dimension orders the rows as that dimension's codes run, and a
               rule marks where each code's units start. -->
          <section x-show="mapTab==='dimensions'">
            ${mapToolbar(`<div class="${mapPillStrip} items-center gap-2" data-slot="frame:count-chips">
                    <template x-for="r in patScopes" :key="'dim-' + r.key">
                      <button type="button" @click="patScope = patScope === r.key ? '' : r.key" :aria-pressed="patScope === r.key"
                              :data-title-tip="r.gloss"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patScope === r.key ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="r.tone" x-text="patScopeCount(r, false)"></span>
                        <span class="text-base" x-text="r.label"></span>
                      </button>
                    </template>
                    <span class="w-px self-stretch my-1 bg-base-300 shrink-0" aria-hidden="true"></span>
                    <template x-for="k in patOnlyDefs.filter(x => x.k === 'hand')" :key="'dim-only-' + k.k">
                      <button type="button" @click="patOnly = { ...patOnly, [k.k]: !patOnly[k.k] }" :aria-pressed="patOnly[k.k]"
                              :data-title-tip="k.tip"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patOnly[k.k] ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="k.tone" x-text="patOnlyCount(k.k, false)"></span>
                        <span class="text-base" x-text="k.label"></span>
                      </button>
                    </template>
                  </div>
                  <div class="join ${mapPillStrip}">
                    <template x-for="v in [{ k: 'dims', n: 'By dimension', i: 'ph-rows' }, { k: 'table', n: 'Table', i: 'ph-table' }]" :key="v.k">
                      <button type="button" class="btn btn-sm join-item gap-1.5"
                              :class="dimView === v.k ? 'btn-neutral' : 'btn-ghost'"
                              :aria-pressed="dimView === v.k" @click="dimView = v.k">
                        <i class="ph text-base" :class="v.i"></i><span x-text="v.n"></span></button>
                    </template>
                  </div>
                  <div class="grow"></div>
                  <span class="inline-flex items-baseline gap-1.5">${tally('page', 'patRows.length')}<span class="text-sm text-base-content/50 tabular-nums" x-text="patLineRest"></span></span>`)}

            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patReg">
              <div class="flex flex-col gap-6">

                <p x-show="patNote" class="text-sm text-warning/80" x-text="patNote"></p>

                <!-- Declared a List (data/ui-units/codebook.md, "Declaring a
                     pattern in markup"): each dimension's header is an item
                     group and each code row an item, opening in place. -->
                <div x-show="dimView === 'dims'" class="grid gap-x-12 gap-y-10 @5xl:grid-cols-2 items-start"
                     data-pattern="list" data-part="list">
                  <template x-for="d in dimBlocks" :key="d.dimension">
                    <section class="flex flex-col gap-2 min-w-0">
                      <!-- Held at the top of the pane while the block's code
                           rows pass under it, in the Gallery header's row: the
                           name, a badge of its codes in use, and a caption
                           after a rule saying how it is decided (its basis in
                           dimensions.csv) and how many a unit takes. -->
                      <div class="sticky top-0 z-10 bg-base-100 py-1.5 border-b border-base-200 flex items-center gap-2.5 min-w-0 whitespace-nowrap ${mapStickGroup}"
                           data-part="group" data-map-sticky="group">
                        <span class="text-lg font-semibold shrink-0" x-text="d.name"></span>
                        <span class="badge badge-sm badge-ghost tabular-nums shrink-0" data-part="meta"
                              x-text="(d.used < d.defined ? d.used + ' of ' + d.defined : d.used) + ' codes'"></span>
                        <span class="min-w-0 flex-1 truncate border-l border-base-300 pl-2.5 text-sm text-base-content/60" data-part="meta"
                              :data-title-tip="dimBasis(d).tip"
                              x-text="dimBasis(d).label + ' · ' + (d.per_unit === 'one' ? 'one code per page' : 'any number of codes per page')"></span>
                        <button type="button" x-show="dimGallery(d.dimension)" @click="dimToGallery(d.dimension)" data-part="links"
                                class="btn btn-sm btn-ghost gap-1.5 max-sm:h-11 -my-1 max-sm:-my-2.5 shrink-0 hover:text-primary"
                                :data-title-tip="d.dimension in patOnly ? 'Shots of the units, ' + patOnlyDefs.find(k => k.k === d.dimension).label + ' only' : 'Shots of the units, in sections by ' + d.name">
                          <i class="ph ph-squares-four text-base"></i><span class="max-sm:sr-only">Units</span></button>
                      </div>
                      <p class="text-base text-base-content/70" data-part="summary">
                        <span x-text="d.holds.charAt(0).toUpperCase() + d.holds.slice(1) + '.'"></span>
                        <span class="text-base-content/50" x-text="'Test: ' + d.test + '.'"></span></p>
                      <ul class="flex flex-col mt-1">
                        <template x-for="g in d.groups" :key="d.dimension + '|' + g.code">
                          <li class="border-b border-base-200 last:border-b-0" data-part="item">
                            <button type="button" @click="dimToggle(d.dimension + '|' + g.code)"
                                    :aria-expanded="!!dimOpen[d.dimension + '|' + g.code]"
                                    class="w-full grid grid-cols-[minmax(0,1fr)_5rem_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_2.5rem] items-center gap-3 py-1.5 max-sm:py-2.5 text-left rounded hover:bg-base-200/60"
                                    :class="!g.units.length && 'text-base-content/40'">
                              <span class="flex items-baseline gap-2 min-w-0">
                                <i class="ph ph-caret-right text-sm text-base-content/40 transition-transform self-center"
                                   :class="dimOpen[d.dimension + '|' + g.code] && 'rotate-90'"></i>
                                <span class="text-base truncate" :class="g.empty && 'italic text-base-content/50'" x-text="g.name" data-part="title"></span>
                              </span>
                              <!-- A progress at 0 draws as indeterminate, so an unused
                                   code gets an empty track of the same size. -->
                              <progress x-show="g.units.length" class="progress h-2" :class="g.empty ? 'progress-neutral opacity-40' : 'progress-primary'"
                                        :value="g.units.length" :max="patRows.length" data-part="meta"></progress>
                              <span x-show="!g.units.length" class="h-2 rounded-full bg-base-200"></span>
                              <span class="text-base tabular-nums text-right" x-text="g.units.length" data-part="meta"></span>
                            </button>
                            <div x-show="dimOpen[d.dimension + '|' + g.code]" class="pl-6 pb-3 pt-1 flex flex-col gap-2" data-part="body">
                              <p x-show="g.gloss" class="text-base text-base-content/70" x-text="g.gloss"></p>
                              <dl x-show="g.codeLabel || g.test || g.not_to_confuse || g.kits" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm">
                                <template x-if="g.codeLabel"><dt class="text-base-content/40">Code</dt></template>
                                <template x-if="g.codeLabel"><dd class="font-mono text-base-content/60" x-text="g.codeLabel"></dd></template>
                                <template x-if="g.test"><dt class="text-base-content/40">Test</dt></template>
                                <template x-if="g.test"><dd class="text-base-content/60" x-text="g.test"></dd></template>
                                <template x-if="g.not_to_confuse"><dt class="text-base-content/40">Not</dt></template>
                                <template x-if="g.not_to_confuse"><dd class="text-base-content/60" x-text="g.not_to_confuse"></dd></template>
                                <template x-if="g.kits"><dt class="text-base-content/40">Kit</dt></template>
                                <template x-if="g.kits"><dd class="text-base-content/60"
                                    x-text="g.kits + (g.units.length ? ', called by ' + g.drawn + ' of these ' + g.units.length : '')"></dd></template>
                              </dl>
                              <div x-show="g.units.length" class="flex flex-wrap gap-1.5" data-part="links">
                                <template x-for="(u, i) in g.units" :key="d.dimension + '|' + g.code + '|' + u.unit">
                                  <button type="button" @click="openPatternDeck(g.units, i, d.name + ': ' + g.name)"
                                          class="inline-flex items-baseline gap-1.5 px-2 py-0.5 max-sm:py-1.5 rounded-md bg-base-200 hover:bg-primary/10 hover:text-primary text-sm text-left">
                                    <span class="font-mono text-xs text-base-content/40" x-text="u.app_ring"></span>
                                    <span x-text="u.label"></span></button>
                                </template>
                              </div>
                              <button type="button" x-show="g.units.length && dimGallery(d.dimension) && !(d.dimension in patOnly)" @click="dimToGallery(d.dimension, g.code)" data-part="links"
                                      class="self-start inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary">
                                <i class="ph ph-squares-four"></i><span x-text="'Their shots, in Units'"></span></button>
                            </div>
                          </li>
                        </template>
                      </ul>
                    </section>
                  </template>
                </div>

                <div x-show="dimView === 'table'" class="overflow-x-auto rounded-lg border border-base-300">
                  <table class="table table-sm">
                    <thead>
                      <tr>
                        <th class="sticky left-0 z-10 bg-base-100">
                          <button type="button" @click="dimSort = 'unit'" class="inline-flex items-center gap-1 hover:text-primary"
                                  :class="dimSort === 'unit' && 'text-primary'">Unit
                            <i x-show="dimSort === 'unit'" class="ph ph-sort-ascending"></i></button></th>
                        <template x-for="d in patDims" :key="'th-' + d.dimension">
                          <th :class="dimSort === d.dimension && 'bg-base-200/60'">
                            <button type="button" @click="dimSort = d.dimension" class="inline-flex items-center gap-1 hover:text-primary"
                                    :class="dimSort === d.dimension && 'text-primary'"
                                    :data-title-tip="'Order the units as the ' + d.name + ' codes run'">
                              <span x-text="d.name"></span>
                              <i x-show="dimSort === d.dimension" class="ph ph-sort-ascending"></i></button></th>
                        </template>
                      </tr>
                    </thead>
                    <template x-for="g in dimTable" :key="'tg-' + g.code">
                      <tbody>
                        <tr x-show="g.name" class="bg-base-200/70">
                          <td :colspan="patDims.length + 1" class="py-1.5">
                            <span class="sticky left-3 inline-flex items-baseline gap-2">
                              <span class="text-base font-semibold" :class="g.empty && 'italic font-normal'" x-text="g.name"></span>
                              <span class="text-sm tabular-nums text-base-content/50" x-text="g.units.length"></span></span></td>
                        </tr>
                        <template x-for="(r, i) in g.rows" :key="g.code + '|' + r.u.unit">
                          <tr class="cursor-pointer hover:bg-base-200/40"
                              @click="openPatternDeck(g.units, i, g.name || 'All units')">
                            <td class="sticky left-0 z-10 bg-base-100 align-top min-w-40 max-w-56">
                              <div class="text-base truncate" x-text="r.u.label"></div>
                              <div class="text-sm text-base-content/40 truncate" x-text="r.u.host || r.u.repo"></div></td>
                            <template x-for="(cell, j) in r.cells" :key="g.code + '|' + r.u.unit + '|' + j">
                              <td class="align-top text-sm min-w-28 max-w-56" :class="patDims[j]?.dimension === dimSort && 'bg-base-200/60'"
                                  x-text="cell"></td>
                            </template>
                          </tr>
                        </template>
                      </tbody>
                    </template>
                  </table>
                </div>
              </div>
            </template>
          </section>
          <!-- ── UI / Gallery: every coded unit's shots, filtered ───────────────
               A gallery, not a list: the UI units (data/ui-units/) coded
               against its codebook, narrowed by the filter rows under the
               toolbar, in one section per code of the row whose label was
               picked (Job until another is), each unit a card with its shot,
               and a last section for the units that take none of its codes.
               Sectioning changes only how the cards are arranged, so it is the
               row's label rather than a control of its own. A grid
               is for scanning and a deck for reading (kits/record-deck.js), so
               the page scrolls and a card opens that section's units as a deck,
               one unit a slide. The warning edge means one thing: the unit's
               own code does a job a shared kit already does (hand_evidence).
               budget-drs units and their shots live in home and
               web-tools-private, read under a token. -->
          <section x-show="mapTab==='units'" x-init="patTrack($el.closest('[data-pane]'))">
            ${mapToolbar(`<div class="${mapPillStrip} items-center gap-2" data-slot="frame:count-chips" data-at="gallery-top">
                    <template x-for="r in patScopes" :key="r.key">
                      <button type="button" @click="patScope = patScope === r.key ? '' : r.key" :aria-pressed="patScope === r.key"
                              :data-title-tip="r.gloss"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patScope === r.key ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="r.tone" x-text="patScopeCount(r, true)"></span>
                        <span class="text-base" x-text="r.label"></span>
                      </button>
                    </template>
                    <!-- The rule parts the one-at-a-time repositories from the
                         yes-or-no chips, each of which narrows on its own. -->
                    <span class="w-px self-stretch my-1 bg-base-300 shrink-0" aria-hidden="true"></span>
                    <template x-for="k in patOnlyDefs" :key="'only-' + k.k">
                      <button type="button" @click="patOnly = { ...patOnly, [k.k]: !patOnly[k.k] }" :aria-pressed="patOnly[k.k]"
                              :data-title-tip="k.tip"
                              class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors"
                              :class="patOnly[k.k] ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                        <span class="badge badge-sm" :class="k.tone" x-text="patOnlyCount(k.k)"></span>
                        <span class="text-base" x-text="k.label"></span>
                      </button>
                    </template>
                  </div>
                  <!-- Which shot the cards show, and the count, held together
                       so a phone keeps them on one line under the scope
                       chips. The count drops the hand-built figure there,
                       since the hand-built chip carries it. -->
                  <div class="flex items-center gap-3 min-w-0 sm:ml-auto">
                    <div class="join shrink-0">
                      <template x-for="k in [{ k: 'desk', n: 'Desktop shots, 1280 wide', i: 'ph-desktop' }, { k: 'phone', n: 'Phone shots, 390 wide', i: 'ph-device-mobile' }]" :key="k.k">
                        <button type="button" class="btn btn-sm btn-square join-item max-sm:h-11 max-sm:w-11"
                                :class="patShot === k.k ? 'btn-neutral' : 'btn-ghost'"
                                :aria-pressed="patShot === k.k" :aria-label="k.n" :data-title-tip="k.n" @click="patShot = k.k">
                          <i class="ph text-lg" :class="k.i"></i></button>
                      </template>
                    </div>
                    <span class="inline-flex items-baseline gap-1.5 min-w-0 truncate">${tally('page', 'patShown.length', 'patRows.length')}<span class="text-sm text-base-content/50 tabular-nums">coded · <span x-text="patCodesIn(patShown)"></span> codes in use<span class="max-sm:hidden"> · <span x-text="patHandIn(patShown)"></span> hand-built</span></span></span>
                  </div>`)}

            <!-- The filters: a row of count chips for each dimension a page is
                 found by (patRowAxes: Job, Body, Frame), and under Job, while
                 Respond is picked, a row for its answers, each a respond form
                 (docs/forms/README.md). A chip narrows the
                 cards; its count is what it would show under the other rows'
                 picks. A row's label puts the cards in sections by that
                 dimension. Body and Frame's labels wear the outline each draws
                 on the shots (a colour in dimensions.csv: the body dashed,
                 each frame slot solid, labelled with its code's name), which
                 is the shots' legend. Ring stays in Dimensions: it is the
                 census's coverage scope, not something a reader browses by. -->
            <div x-show="patReg" class="flex flex-col gap-1.5 mb-3 text-sm">
              <template x-for="axis in patRowsDrawn" :key="'row-' + axis">
                <div class="${mapPillStrip} items-center gap-1" :class="axis === 'answer' ? 'pl-3' : ''" data-slot="frame:count-chips" :data-at="'row-' + axis">
                  <i x-show="axis === 'answer'" class="ph ph-arrow-elbow-down-right text-base text-base-content/40 shrink-0" aria-hidden="true"></i>
                  <button type="button" @click="patAxis = axis" :aria-pressed="patAxis === axis"
                          :data-title-tip="(patAxis === axis ? 'The cards are in sections by ' : 'Put the cards in sections by ') + patDimName(axis)"
                          class="shrink-0 mr-1 inline-flex items-center gap-1.5 rounded-md py-1 transition-colors"
                          :class="patAxis === axis ? 'text-primary font-medium' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-rows text-base" :class="patAxis === axis ? '' : 'opacity-40'"></i>
                    <span x-show="patDimColor(axis)" class="w-4 h-2.5 rounded-sm shrink-0" aria-hidden="true"
                          :style="{ border: '2px ' + (axis === 'body' ? 'dashed ' : 'solid ') + patDimColor(axis) }"></span>
                    <span x-text="patDimName(axis)"></span></button>
                  <button type="button" @click="patPickSet(axis, '')" :aria-pressed="!patPick[axis]"
                          class="${mapChip}" :class="!patPick[axis] ? '${mapChipOn}' : '${mapChipOff}'">
                    <span>All</span><span class="opacity-60 tabular-nums" x-text="patFacet(axis).all"></span></button>
                  <template x-for="o in patFacet(axis).items" :key="axis + '|' + o.code">
                    <button type="button" @click="patPickSet(axis, patPick[axis] === o.code ? '' : o.code)" :aria-pressed="patPick[axis] === o.code" :data-at="'chip-' + axis + '-' + o.code"
                            :data-title-tip="o.tip"
                            class="${mapChip}" :class="patPick[axis] === o.code ? '${mapChipOn}' : o.n ? '${mapChipOff}' : '${mapChipNone}'">
                      <span x-text="o.name"></span><span class="opacity-60 tabular-nums" x-text="o.n"></span></button>
                  </template>
                </div>
              </template>
            </div>

            <div x-show="patLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="patErr" class="text-base text-error font-mono" x-text="patErr"></div>
            <template x-if="patReg">
              <div class="flex flex-col gap-4">

                <p x-show="patNote" class="text-sm text-warning/80" x-text="patNote"></p>
                <p x-show="!patShown.length" class="text-base text-base-content/50 py-6">No page matches these filters. <button type="button" class="link link-hover text-primary" @click="patClear()">Clear them</button></p>

                <!-- No row of jumps to the sections: it repeated the sectioning
                     row's names and counts under it, and a chip there reaches
                     a section's units directly. A held header still names the
                     section in view. -->

                <!-- The current card, under the held section header: the card
                     the header's "n / m" counts, named with its kind, its app,
                     its address and, where the width allows, its codes on the
                     other dimensions, with its check seal and the hand-built
                     mark at the end. The anchor is sticky and zero-height, so
                     the strip overlays the cards rather than taking a row of
                     its own, and nothing below it moves when it appears; the
                     negative margin returns the gap the column puts after it.
                     It shows only while a section is held, and only where the
                     pane is narrower than @2xl, a phone or a pane beside a
                     docked deck: there the cards run one to a row, so one card
                     is the current one, where a wider grid has a row of them and each
                     card's footer says the same things. Section headers sit
                     above it (z-20, or z-10 and later in the DOM on the
                     pinned phone stack), so an arriving header passes over it. -->
                <div data-pat-strip class="sticky z-10 h-0 -mb-4 @2xl:hidden" :style="{ top: 'calc(var(--map-stack-h, 0px) + ' + patHeadH + 'px)' }">
                  <template x-if="patCur">
                    <div data-pat-cardbar
                         class="absolute inset-x-0 top-0 flex items-center gap-2 min-w-0 whitespace-nowrap px-2.5 py-1 rounded-b-lg border border-t-0 border-base-300 bg-base-200/95 shadow-sm text-sm">
                      <i class="ph text-base text-base-content/50 shrink-0" :class="patKindIcon(patCur.u)"
                         :data-title-tip="patCur.u.kind + (patCur.u.app_ring !== '' ? ', ring ' + patCur.u.app_ring : '')"></i>
                      <button type="button" class="font-medium truncate max-w-[50%] shrink-0 hover:text-primary"
                              @click="openPatternDeck(patCur.g.units, patCur.i, patCur.g.name)"
                              x-text="patCur.u.label"></button>
                      <span class="badge badge-xs badge-ghost shrink-0 max-sm:hidden" x-text="patApp(patCur.u)"></span>
                      <code class="font-mono text-xs text-base-content/50 truncate min-w-0" x-text="patAddr(patCur.u)"></code>
                      <span class="text-xs text-base-content/40 truncate min-w-0 flex-1 max-md:hidden"
                            x-text="patOthers(patCur.u, patAxis)"></span>
                      <span class="ml-auto flex items-center gap-1.5 shrink-0">
                        <template x-if="patDeclared(patCur.u)">
                          <i class="ph text-base"
                             :class="{ holds: 'ph-seal-check text-success', fails: 'ph-seal-warning text-warning',
                                       unchecked: 'ph-seal-question text-base-content/40', declared: 'ph-seal text-info',
                                       contains: 'ph-seal text-base-content/40' }[patDeclared(patCur.u).state]"
                             :data-title-tip="patDeclared(patCur.u).tip"></i>
                        </template>
                        <i x-show="patCur.u.hand_evidence" class="ph ph-hand text-base text-warning"
                           data-title-tip="its own code does a job a shared kit already does"></i>
                        <a x-show="/^[?]/.test(patAddr(patCur.u))" :href="patAddr(patCur.u)"
                           class="text-base text-base-content/40 hover:text-primary" data-title-tip="Open this view">
                          <i class="ph ph-arrow-square-out"></i></a>
                      </span>
                    </div>
                  </template>
                </div>

                <!-- Declared a Card grid (data/ui-units/codebook.md, "Declaring
                     a pattern in markup"): each section's held header is an
                     item group, each card an item, its shot the item's body. -->
                <div class="flex flex-col gap-4" data-pattern="card-grid" data-part="list">
                <template x-for="g in patSections" :key="g.code">
                  <section :id="'pat-' + g.code" class="pt-4 flex flex-col gap-2">
                    <!-- The section's header row, one line at every width and
                         no taller than its name: the deck button's phone-sized
                         hit area overhangs the row (negative margin) rather
                         than setting its height. Held at the top of the Map
                         pane (the pane is the scroller) while the section's
                         cards pass under it, and the next section's header
                         takes its place as it arrives.

                         The badge is the section's size in flow and the
                         reader's place while held, "n / m", n being the first
                         card not under the header (patTrack); it darkens only
                         while held, the one state its colour marks. The gloss
                         is a caption after a rule, in sentence case, cut short
                         where the line runs out. The code, its test and the
                         whole gloss are the name's tip; Dimensions has the
                         rest. -->
                    <div data-pat-head data-part="group" data-map-sticky="group" class="sticky top-0 z-20 bg-base-100 py-1.5 border-b border-base-200 flex items-center gap-2.5 min-w-0 whitespace-nowrap ${mapStickGroup}">
                      <span class="text-lg font-semibold truncate max-w-[55%] min-w-0"
                            :data-title-tip="patTip(g)" x-text="g.name"></span>
                      <span class="badge badge-sm tabular-nums shrink-0" data-part="meta"
                            :class="patAt.code === g.code ? 'badge-neutral' : 'badge-ghost'"
                            x-text="patAt.code === g.code ? patAt.n + ' / ' + g.units.length : plural(g.units.length, 'unit')"></span>
                      <span x-show="g.gloss" class="min-w-0 flex-1 truncate border-l border-base-300 pl-2.5 text-sm text-base-content/60" data-part="summary"
                            x-text="String(g.gloss || '').charAt(0).toUpperCase() + String(g.gloss || '').slice(1)"></span>
                      <!-- The deck door wears exactly swipeDeck.entry.cls()
                           (deck-entry-parity.test.mjs holds it), so its place
                           in the strip rides on this wrapper. -->
                      <span class="ml-auto shrink-0 flex -my-1 max-sm:-my-2.5" data-part="actions">
                        <button type="button" x-show="g.units.length > 1"
                                @click="openPatternDeck(g.units, 0, g.name)"
                                class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                                :data-title-tip="'Read ' + plural(g.units.length, 'unit') + ' one at a time'">
                          <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button></span>
                    </div>
                    <!-- What draws a Body code, the dimension whose codes name
                         kits, and what its declarations showed. The
                         kit is defined, in codes.csv's kits cell; the counts are
                         observed, from each unit's built_on and instances.csv. -->
                    <div x-show="patAxis === 'body' && !g.empty"
                         class="flex items-center gap-x-5 gap-y-1 flex-wrap text-sm text-base-content/60">
                      <span class="inline-flex items-center gap-1.5"
                            :data-title-tip="g.kits ? 'codes.csv names the kits that draw this code; a unit counts when its built_on calls one of them' : 'codes.csv names no kit for this code, so each unit coded with it draws its own'">
                        <i class="ph ph-toolbox text-base"></i>
                        <span x-text="g.kits ? 'Drawn by ' + g.kits + ' in ' + g.drawn + ' of ' + g.units.length : 'No shared kit draws it'"></span></span>
                      <span x-show="g.declared" class="inline-flex items-center gap-1.5"
                            data-title-tip="units whose markup carries data-pattern with this code (instances.csv), and how many kept the code's promise when the page was driven headless">
                        <i class="ph ph-seal-check text-base"></i>
                        <span x-text="g.declared + ' declare it in markup, ' + g.holds + ' hold'"></span></span>
                    </div>
                    <!-- The Pages gallery's card, at the Pages gallery's size: a
                         frame holding the shot and, inside it, a tinted footer,
                         so the card's name reads as part of the card rather
                         than as text under it. The footer says what the
                         current-card strip says on a phone: the unit's kind,
                         name, check seal and hand-built mark, then its address
                         and app. The shot is cut from the top, a phone one to a
                         square and a desktop one to 16:10, each already
                         starting where the unit's own content does
                         (node/build/ui-shots.mjs, THE FOCUS); it keeps its
                         full width, so a short unit ends early rather than
                         being trimmed at both edges. -->
                    <!-- Columns follow the PANE, not the window (container
                         queries on the app's <main>): a deck docked beside the
                         Gallery pads <main>, and a pane narrowed to a phone's
                         width gets a phone's single column and its strip. -->
                    <div class="grid gap-4 mt-1"
                         :class="patShot === 'phone' ? 'grid-cols-1 @2xl:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4' : 'grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3'">
                      <template x-for="(u, i) in g.units" :key="g.code + '|' + u.unit">
                        <button type="button" data-pat-card data-part="item" :data-unit="u.unit" @click="openPatternDeck(g.units, i, g.name)"
                                class="group card bg-base-100 border shadow-sm overflow-hidden text-left min-w-0 transition-colors"
                                :class="[u.hand_evidence ? 'border-warning/70 hover:border-warning' : 'border-base-300 hover:border-primary/60',
                                         patDeckUnit === u.unit ? 'ring-2 ring-[var(--color-primary)] ring-offset-2 ring-offset-base-100' : '']">
                          <div class="relative w-full overflow-hidden bg-base-200/40 border-b border-base-300" data-part="body"
                               :class="patShot === 'phone' ? 'aspect-square' : 'aspect-[16/10]'">
                            <!-- The image and, over it, the unit's slots: the wrapper
                                 is the image's own size, so a mark's place is
                                 a share of the image whatever the card crops. -->
                            <div x-show="patThumb(u, patShot)" class="relative">
                              <img :src="patThumb(u, patShot)" alt="" loading="lazy" class="block w-full h-auto">
                              <div x-html="shotMarks(u, patShot, { page: true })"></div>
                            </div>
                            <div x-show="!patThumb(u, patShot)" class="w-full h-full grid place-items-center text-base-content/25">
                              <i class="ph ph-image-broken text-3xl"></i></div>
                          </div>
                          <div class="px-3 py-2 bg-base-200/60 flex flex-col gap-0.5 min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph text-base text-base-content/50 shrink-0" :class="patKindIcon(u)" data-part="meta"
                                 :data-title-tip="u.kind + (u.app_ring !== '' ? ', ring ' + u.app_ring : '')"></i>
                              <span class="font-semibold truncate group-hover:text-primary" data-part="title"
                                    :class="patAt.code === g.code && patAt.n === i + 1 && '@max-2xl:text-primary'" x-text="u.label"></span>
                              <span class="grow"></span>
                              <i x-show="u.hand_evidence" class="ph ph-hand text-base text-warning shrink-0"
                                 data-title-tip="its own code does a job a shared kit already does"></i>
                              <template x-if="patDeclared(u)">
                                <i class="ph text-base shrink-0"
                                   :class="{ holds: 'ph-seal-check text-success', fails: 'ph-seal-warning text-warning',
                                             unchecked: 'ph-seal-question text-base-content/40', declared: 'ph-seal text-info',
                                             contains: 'ph-seal text-base-content/40' }[patDeclared(u).state]"
                                   :data-title-tip="patDeclared(u).tip"></i>
                              </template>
                            </div>
                            <div class="flex items-center gap-2 min-w-0" data-part="meta">
                              <code class="font-mono text-xs text-base-content/50 truncate min-w-0" x-text="patAddr(u)"></code>
                              <span class="grow"></span>
                              <span class="badge badge-xs badge-ghost shrink-0" x-text="patApp(u)"></span>
                            </div>
                          </div>
                        </button>
                      </template>
                    </div>
                  </section>
                </template>
                </div>
                <p x-show="patEmptyCodes.length" class="text-sm text-base-content/40 pt-4 border-t border-base-200"
                   x-text="'No page is coded ' + patEmptyCodes.join(', ') + '.'"></p>
                <p x-show="!patRows.length" class="text-sm text-base-content/40">No coded page matches the current filter.</p>
              </div>
            </template>
          </section>
      `,

      // The dimensions the Gallery filters by, each a row of chips, and the
      // one whose label sorts the cards into sections. Job first, since a page
      // is built by finding the job it does and reusing a form that serves it
      // (docs/forms/README.md); Body and Frame are the two the markup
      // declares and the shots outline. Answer is Respond's finer tag there,
      // so its row shows only while Respond is picked (patRowsDrawn). patPick
      // holds each row's chosen code, '' for All and '(none)' for the units
      // with no code on it.
      patRowAxes: ['job', 'body', 'frame'],
      patAxis: 'job',
      patPick: { job: '', answer: '', body: '', frame: '' },
      // Two yes-or-no chips beside the repositories: hand-built, which is no
      // dimension and so narrows Dimensions too (patRows), and whether a unit
      // has a layout of its own below 640 pixels (anything but Same).
      patOnly: { hand: false, phone: false },
      patOnlyDefs: [
        { k: 'hand', label: 'hand-built', tone: 'badge-warning',
          tip: 'units whose own code does a job a shared kit already does' },
        { k: 'phone', label: 'own phone layout', tone: 'badge-ghost',
          tip: 'something besides the width changes below 640 pixels: a region stacks, hides, switches or takes over' },
      ],
      patScope: '',
      // Dimensions: drawn one block per dimension ('dims') or as one table of
      // units by dimensions ('table'); which category rows are open, by
      // 'dimension|code'; and the column the table is sorted by.
      dimView: 'dims',
      dimOpen: {},
      dimSort: 'job',
      // The Gallery section whose header is held at the top of the pane, and
      // the 1-based index of its first card not under that header.
      patAt: { code: '', n: 0 },
      // The held header's height, where the current-card strip pins under it.
      patHeadH: 41,
      // The unit the open deck shows, ringed among the Gallery's cards.
      patDeckUnit: '',
      _patDeck: null,
      // ── Browser / Forms ────────────────────────────────────────────────
      // The estate's forms as one set (docs/forms/README.md defines a form):
      // a respond form per answer code in codes.csv, an object form per
      // subject in docs/subjects.csv, the inbox the README names, and the
      // object types the coding marks with ? that are not subjects yet. A
      // form's pages are the coded units that carry it, read through
      // loadPatterns, so the list is what the coding finds; the book column
      // says which the README names, and a card quotes the README's own row.
      formsReg: null,
      formsLoading: false,
      formsErr: '',
      formSel: (() => { try { const q = new URLSearchParams(location.search); return q.get('tab') === 'forms' ? q.get('form') : null; } catch { return null; } })(),
      // The job the pages are narrowed to, '' for every job.
      formJob: '',
      async loadForms(){
        this.loadPatterns();
        if (this.formsReg || this.formsLoading) return;
        this.formsLoading = true;
        this.formsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [md, subjects] = await Promise.all([FORMS_DOC, SUBJECTS].map(p => gh.get(p).then(r => r.text)));
          await sheetMarked().catch(() => {});
          this.formsReg = { readme: formsReadme(md), subjects: window.Csv.rows(subjects) };
        } catch (e) {
          this.formsErr = 'Forms load failed: ' + (e?.message || e);
        } finally { this.formsLoading = false; }
      },
      formSplit(v){ return String(v || '').split(';').map(x => x.trim()).filter(Boolean); },
      // The README's words without their markup, for matching a name in them.
      formPlain(s){ return String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, ''); },
      // A README cell as written, its links resolved from docs/forms/ to the
      // file on GitHub, since the cell's relative paths mean nothing here.
      formMd(s){
        return inlineMd(s, h => window.RepoAddress?.github.blob(this.hub(), useRef(),
          new URL(h, 'https://hub/' + FORMS_DOC).pathname.slice(1)));
      },
      get formGroups(){
        const reg = this.formsReg, pat = this.patReg;
        if (!reg || !pat) return [];
        const split = v => this.formSplit(v), rows = pat.rows, readme = reg.readme;
        const named = Object.values(readme.jobs).map(j => this.formPlain(j.forms)).join(' ; ');
        const row = (o, units) => ({ ...o, all: units, units: this.formJob ? units.filter(u => split(u.job).includes(this.formJob)) : units });
        const respond = [
          ...pat.codes.filter(c => c.axis === 'answer').map(c => row({
            id: 'answer:' + c.code, group: 'Respond', name: c.name, icon: c.icon || 'ph-chat-circle',
            gloss: c.gloss, test: c.test, foil: c.not_to_confuse, readme: readme.answers[c.code] || null,
            named: !!readme.answers[c.code], source: UI_CODES,
          }, rows.filter(u => split(u.answer).includes(c.code)))),
          row({ id: 'answer:', group: 'Respond', name: 'No answer recorded', icon: 'ph-prohibit',
                note: readme.unanswered, named: !!readme.unanswered, source: UI_CODED },
              rows.filter(u => split(u.job).includes('respond') && !split(u.answer).length)),
        ];
        const object = [
          ...reg.subjects.map(s => row({
            id: 'subject:' + s.key, group: 'Object', name: s.label, icon: s.icon || 'ph-square',
            gloss: s.gloss, carrier: s.carrier, detect: s.detect, needs: s.needs,
            named: new RegExp('\\b' + s.key + '\\b', 'i').test(named), source: SUBJECTS,
          }, rows.filter(u => u.form === s.key))),
          row({ id: 'inbox', group: 'Object', name: 'Inbox', icon: 'ph-tray', note: readme.inbox,
                named: /\binbox\b/i.test(named), source: FORMS_DOC },
              rows.filter(u => split(u.job).includes('respond') && split(u.job).includes('follow'))),
        ];
        // Any type the coding names that is not a subject, marked ? or not
        // (codebook.md: the form column). On pages that all do the respond
        // job the name is a payload's, such as approval? or image-board?, so
        // those sit apart from the object types still waiting to be subjects.
        const keys = new Set(reg.subjects.map(s => s.key));
        const candidate = [...new Set(rows.map(u => u.form).filter(f => f && !keys.has(f)))]
          .map(f => {
            const units = rows.filter(u => u.form === f), name = f.replace(/\?$/, '');
            const respondOnly = units.every(u => split(u.job).includes('respond'));
            return row({ id: 'cand:' + name, group: respondOnly ? 'Payload type' : 'Candidate', name, icon: 'ph-question', respondOnly,
                         coded: f, named: false, source: UI_CODED }, units);
          }).sort((a, b) => b.all.length - a.all.length || a.name.localeCompare(b.name));
        return [
          { key: 'respond', label: 'Respond forms', rows: respond },
          { key: 'object', label: 'Object forms', rows: object },
          { key: 'payload', label: 'Types coded on respond pages', rows: candidate.filter(r => r.respondOnly) },
          { key: 'candidate', label: 'Candidate object types', rows: candidate.filter(r => !r.respondOnly) },
        ].filter(g => g.rows.length);
      },
      get formRows(){ return this.formGroups.flatMap(g => g.rows); },
      get formIds(){ return this.formRows.map(r => r.id + ':' + r.units.length).join(' '); },
      // The named forms, the candidates apart, and the pages the coding
      // gives a form, under the job filter.
      get formTally(){
        const rows = this.formRows, forms = rows.filter(r => r.group === 'Respond' || r.group === 'Object').filter(r => r.id !== 'answer:');
        const pages = new Set(forms.flatMap(r => r.units.map(u => u.unit)));
        return { forms: forms.length, cands: rows.filter(r => r.id.startsWith('cand:')).length, pages: pages.size };
      },
      // The job chips: every job code, with the pages coded with it.
      get formJobs(){
        const rows = this.patReg?.rows || [];
        return (this.patReg?.codes || []).filter(c => c.axis === 'job').map(c => ({
          code: c.code, name: c.name, tip: c.gloss, n: rows.filter(u => this.formSplit(u.job).includes(c.code)).length }));
      },
      formJobsLine(units){
        const n = {};
        for (const u of units) for (const j of this.formSplit(u.job)) n[j] = (n[j] || 0) + 1;
        const names = Object.fromEntries((this.patReg?.codes || []).filter(c => c.axis === 'job').map(c => [c.code, c.name]));
        return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => (names[k] || k) + ' ' + v).join(' · ');
      },
      formCard(r){
        const esc = window.esc;
        // The look first, since a form is what a reader recognizes before
        // reading: the pages' shots side by side, then the facts as one list,
        // labels in a column of their own beside the values.
        const kind = this.patShot === 'phone' ? 'phone' : 'desk';
        const shots = r.units.map((u, i) => {
          const src = this.patThumb(u, kind);
          return '<button type="button" data-form-unit="' + i + '" class="card bg-base-100 border border-base-300 hover:border-primary/60 shadow-sm overflow-hidden text-left min-w-0 transition-colors">'
            + '<div class="relative w-full overflow-hidden bg-base-200/40 border-b border-base-300 ' + (kind === 'phone' ? 'aspect-square' : 'aspect-[16/10]') + '">'
            + (src ? '<div class="relative"><img src="' + esc(src) + '" alt="" loading="lazy" class="block w-full h-auto">' + this.shotMarks(u, kind, { page: true }) + '</div>'
                   : '<div class="w-full h-full grid place-items-center text-base-content/25"><i class="ph ph-image-broken text-3xl"></i></div>')
            + '</div><div class="px-3 py-1.5 text-sm truncate">' + esc(u.label) + '</div></button>';
        }).join('');
        const pages = r.units.length ? '<div class="grid gap-3 grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-4">' + shots + '</div>' : '';
        const count = '<span class="tabular-nums">' + r.units.length + (r.units.length !== r.all.length ? ' of ' + r.all.length : '') + '</span>';
        const fact = (label, html) => html ? '<dt class="text-sm font-semibold text-base-content/60 pt-0.5">' + label + '</dt><dd class="min-w-0 wrap-anywhere">' + html + '</dd>' : '';
        const src = (path, label) => '<a href="' + esc(window.RepoAddress?.github.blob(this.hub(), useRef(), path) || '#')
          + '" target="_blank" class="link link-hover font-mono text-sm">' + esc(label || path) + '</a>';
        const readme = r.readme || {};
        return '<article class="flex flex-col gap-4 text-base leading-relaxed" data-form-detail="' + esc(r.id) + '">'
          + (r.gloss ? '<p>' + esc(r.gloss) + '</p>' : '')
          + pages
          + '<dl class="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] max-sm:grid-cols-1 gap-x-4 gap-y-2 max-sm:gap-y-0 max-sm:[&>dd]:mb-2">'
          + fact('The reader', this.formMd(readme.reader))
          + fact(r.group === 'Respond' ? 'In the README' : 'The README\'s forms', this.formMd(readme.form))
          + fact('Lands in', this.formMd(readme.lands))
          + fact('In the README', this.formMd(r.note))
          + fact('Test', esc(r.test || '')) + fact('Not to confuse with', esc(r.foil || ''))
          + fact('Drawn by', esc(r.carrier || '')) + fact('Recognized by', esc(r.detect || ''))
          + fact('Coded form', esc(r.coded || ''))
          + fact('Pages', count) + fact('Jobs', esc(this.formJobsLine(r.all)))
          + '</dl>'
          + '<p class="text-sm text-base-content/50">' + [r.named ? src(FORMS_DOC, 'Named in docs/forms/README.md') : 'Not named in ' + src(FORMS_DOC),
                                                           r.source !== FORMS_DOC && src(r.source)].filter(Boolean).join(' · ') + '</p>'
          + '</article>';
      },
      formDrawn(el){
        const r = this.formRows.find(x => x.id === el.querySelector('[data-form-detail]')?.dataset.formDetail);
        if (!r) return;
        for (const b of el.querySelectorAll('[data-form-unit]'))
          b.addEventListener('click', () => this.openPatternDeck(r.units, Number(b.dataset.formUnit), r.name));
      },
      // Stamped on a pick only, so a bare ?tab=forms is not rewritten with the
      // first row the mount selects.
      syncFormAddress(){
        if (this.mapTab === 'forms') window.__app?.setMapCtx?.({ form: this.formSel || '' });
      },
      async formsMount(root){
        const rows = this.formRows;
        if (!root || !rows.length) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length) return;
        if (!rows.some(r => r.id === this.formSel)) this.formSel = rows[0].id;
        this.paneFit(root, 320);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = FORM_SWIPER.get(root);
        if (had) { had.mount(); this.queueComponentFrames(); return; }
        const byId = id => this.formRows.find(r => r.id === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-form-list]'), detail: root.querySelector('[data-form-card]'),
          key: 'row', noun: 'form', dragSplitter: 'map-forms', listMax: 'max-h-[min(30dvh,13rem)]',
          ids: () => this.formRows.map(r => r.id), sel: () => this.formSel,
          name: id => ({ code: byId(id)?.group || '', title: byId(id)?.name || '' }),
          body: id => byId(id) ? this.formCard(byId(id)) : '', drawn: el => this.formDrawn(el),
          onPick: (id, via) => {
            this.formSel = id;
            this.syncFormAddress();
            const d = FORM_DECK.get(root);
            if (d && via !== 'deck') d.deck.go(this.formRows.findIndex(r => r.id === id), 'instant');
          },
          deck: () => {
            const list = this.formRows;
            FORM_DECK.set(root, window.swipeDeck.open({
              count: list.length, start: Math.max(0, list.findIndex(r => r.id === this.formSel)), title: 'Forms', icon: 'ph-identification-card',
              index: i => ({ title: list[i].name }),
              render: (i, el) => { el.innerHTML = this.formCard(list[i]); this.formDrawn(el); },
              onSlide: i => sw.pick(list[i].id), onClose: () => FORM_DECK.delete(root),
            }));
          },
        });
        FORM_SWIPER.set(root, sw);
        window.addEventListener('resize', () => { if (this.mapTab === 'forms') this.paneFit(root, 320); });
      },
      // The sections the Gallery draws: the chosen dimension's codes that have
      // units, then the units that take none of its codes, as Dimensions lists
      // them, so no unit leaves the Gallery for want of a code (the shell and
      // the frames that host a page do no job of their own). Codes with no
      // units are named in one line.
      get patSections(){
        const rows = this.patShown;
        return this.dimGroupsOf(this.patAxis, this.patGroupsOf(this.patAxis, rows), rows).filter(g => g.units.length);
      },
      get patEmptyCodes(){ return this.patGroups.filter(g => !g.units.length).map(g => g.name); },
      // The card the held header counts, with its section and index; null while
      // no section is held.
      get patCur(){
        const g = this.patSections.find(s => s.code === this.patAt.code);
        const u = g?.units[this.patAt.n - 1];
        return u ? { g, u, i: this.patAt.n - 1 } : null;
      },
      patKindIcon(u){
        return { tab: 'ph-tabs', view: 'ph-app-window', page: 'ph-file-html',
                 'framed page': 'ph-frame-corners', shell: 'ph-browser' }[u.kind] || 'ph-square';
      },
      patApp(u){ return u.host ? u.host.replace(/ app$/, '') : u.repo; },
      // A unit's codes on the dimensions the Gallery filters by, and its
      // answer, other than the one its sections are by, as "Body List · Frame
      // Tabs, Lede". The deck's slide carries every dimension.
      patOthers(u, axis){
        return this.patDims.filter(d => d.dimension !== axis && [...this.patRowAxes, 'answer'].includes(d.dimension)).map(d => {
          const names = this.patCodesOf(u, d.dimension).map(c => this.patCodeName(d.dimension, c));
          return names.length ? d.name + ' ' + names.join(', ') : '';
        }).filter(Boolean).join(' · ');
      },
      // A section header's tip: its code, its test and its whole gloss, which
      // the one-line header cuts short.
      patTip(g){
        return [g.codeLabel, g.gloss, g.test ? 'Test: ' + g.test : ''].filter(Boolean).join(' · ');
      },
      // Keeps patAt current as the Map pane scrolls, once per frame: the
      // section whose top has passed the header stack is the held one, and n is
      // its first card whose bottom clears the held header. A regrouping
      // starts it over.
      patTrack(pane){
        if (!pane || this._patTrack) return;
        let frame = 0;
        const read = () => {
          frame = 0;
          if (this.mapTab !== 'units') return;
          const headEl = pane.querySelector('[data-pat-head]');
          const top = pane.getBoundingClientRect().top + (headEl ? parseFloat(getComputedStyle(headEl).top) || 0 : 0);
          const bar = pane.querySelector('[data-pat-cardbar]');
          const barH = bar ? bar.getBoundingClientRect().height : 0;
          let at = { code: '', n: 0 };
          for (const sec of pane.querySelectorAll('section[id^="pat-"]')) {
            const r = sec.getBoundingClientRect();
            if (r.top > top + 1 || r.bottom <= top) continue;
            const head = sec.querySelector('[data-pat-head]')?.getBoundingClientRect();
            const cards = [...sec.querySelectorAll('[data-pat-card]')];
            if (head && Math.round(head.height) !== this.patHeadH) this.patHeadH = Math.round(head.height);
            const line = (head ? head.bottom : top) + barH;
            const i = cards.findIndex(c => c.getBoundingClientRect().bottom > line + 8);
            at = { code: sec.id.slice(4), n: i < 0 ? cards.length : i + 1 };
            break;
          }
          if (at.code !== this.patAt.code || at.n !== this.patAt.n) this.patAt = at;
        };
        pane.addEventListener('scroll', () => { frame ||= requestAnimationFrame(read); }, { passive: true });
        const restart = () => { this.patAt = { code: '', n: 0 }; this.$nextTick(read); };
        this.$watch('patAxis', restart);
        this.$watch('patPick', restart);
        this.$watch('patOnly', restart);
        this._patTrack = read;
      },
      patJump(code){ document.getElementById('pat-' + code)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      // The two apps, one at a time.
      get patScopes(){
        const rows = this.patReg?.rows || [];
        const defs = [
          { key: 'wt', label: 'web-tools', tone: 'badge-ghost', hit: u => u.repo === 'web-tools',
            gloss: 'the Web Tools app: its own views, and the pages promoted into it' },
          { key: 'bd', label: 'budget-drs', tone: 'badge-ghost', hit: u => u.repo !== 'web-tools',
            gloss: "home's units: the budget-drs app's views and tabs, the pages it frames, and home's own app" },
        ];
        return defs.map(d => ({ ...d, n: rows.filter(d.hit).length })).filter(d => d.n);
      },
      // A repository chip's count: its units under the hand-built chip and,
      // in the Gallery, under every other filter as well.
      patScopeCount(r, gallery){
        return (this.patReg?.rows || []).filter(u => r.hit(u) && (!this.patOnly.hand || u.hand_evidence)
          && (!gallery || this.patMatch(u))).length;
      },
      get patRows(){
        const d = this.patScopes.find(x => x.key === this.patScope);
        return (this.patReg?.rows || []).filter(u => (!d || d.hit(u)) && (!this.patOnly.hand || u.hand_evidence));
      },
      // ── UI / Patterns ─────────────────────────────────────────────────────
      // One row per body code, most used first: the units coded with it (in
      // the Gallery's order), how many of those the markup check loaded and
      // how many declare it, the kit that draws it, and whether it names parts.
      get patLedger(){
        const R = this.patReg;
        if (!R) return [];
        const rows = R.rows || [];
        const order = (a, b) => (+a.app_ring - +b.app_ring) || a.label.localeCompare(b.label);
        return (R.codes || []).filter(c => c.axis === 'body').map(c => {
          const units = rows.filter(u => u.body === c.code).sort(order), checked = units.filter(u => u.inst);
          return { code: c.code, name: c.name, gloss: c.gloss, icon: c.icon, units, coded: units.length, checked: checked.length,
                   declared: checked.filter(u => u.inst.declared === c.code).length, kits: c.kits || '', parts: !!c.parts,
                   search: PAT_SEARCH[c.search] || '' };
        }).sort((a, b) => b.coded - a.coded || a.name.localeCompare(b.name));
      },
      // A pattern's wireframe, the one the unit cards draw (bodySketch).
      patSketch(code, icon){ return bodySketch(code, icon); },
      get modelTree(){ return this.modelKit, modelTreeSvg((l) => this.modelDef(l), this.modelSel); },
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
          return d && { key: d.key, depth, title: d.name, sub: d.kind, tone: MODEL_TONE[id] || 'unit', kids: 0 }; };
        return [
          ...['frame', 'body'].map(id => row(id, 0)),
          row('object', 0), ...['figure', 'document', 'record', 'tool'].map(id => row(id, 1)),
          row('collection', 0), ...['list', 'card-grid', 'table', 'deck', 'item'].map(id => row(id, 1)),
          ...['list-detail', 'header-swiper', 'linked-swiper'].map(id => row(id, 0)),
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
        const codesOf = (u, axis) => String(u[axis] || '').split(';').map(x => x.trim().split(':')[0]).filter(Boolean);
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
      get patDims(){ return this.patReg?.dims || []; },
      // One row per code of a dimension, with the units in scope that take it:
      // the Gallery's sections and the Dimensions subview's category rows are
      // the same rows. A reader's new:<code> proposal joins as a row of its own,
      // unnamed, until synthesis settles it. Ring is ordinal, so its rows keep
      // their order; every other dimension's run most used first.
      //
      // Where a code names the kits that draw it, `drawn` counts the units
      // whose built_on calls one of them. The two spell a kit differently
      // (swipe-deck (core) in codes.csv, swipeDeck.core in a reader's
      // built_on), so both are compared as bare lowercase letters, and a call
      // counts when it starts with the kit's name.
      patGroupsOf(axis, rows = this.patRows){
        const order = (a, b) => (+a.app_ring - +b.app_ring) || a.label.localeCompare(b.label);
        const bare = (x) => String(x).toLowerCase().replace(/[^a-z]/g, '');
        const defs = (this.patReg?.codes || []).filter(c => c.axis === axis);
        const known = new Set(defs.map(c => c.code));
        const extra = [...new Set(rows.flatMap(u => this.patCodesOf(u, axis)))]
          .filter(c => !known.has(c))
          .map(c => ({ axis, code: c, name: c, gloss: 'proposed by a reader, not yet a row of codes.csv', kits: '', proposed: true }));
        const groups = [...defs, ...extra].map(c => {
          const units = rows.filter(u => this.patCodesOf(u, axis).includes(c.code)).sort(order);
          const kits = String(c.kits || '').split(';').filter(Boolean);
          const drawn = units.filter(u => String(u.built_on || '').split(';')
            .some(b => kits.some(k => bare(b).startsWith(bare(k))))).length;
          const declared = units.filter(u => u.inst?.declared === c.code);
          return { ...c, units, kits: kits.join(', '), drawn,
                   codeLabel: axis === 'ring' ? 'ring ' + c.code : c.code,
                   declared: declared.length,
                   holds: declared.filter(u => this.patDeclared(u)?.state === 'holds').length };
        });
        return axis === 'ring' ? groups : groups.sort((a, b) => b.units.length - a.units.length);
      },
      get patGroups(){ return this.patGroupsOf(this.patAxis); },
      // Dimensions, by dimension: each with its code rows, how many of its
      // codes are defined and in use, and a last row for the units in scope
      // that take none of its codes. On a dimension of any number that row is
      // a finding (a unit with no frame code chooses nothing); on a dimension
      // of one it is a gap in the coding.
      get dimBlocks(){
        return this.patDims.map(d => {
          const groups = this.patGroupsOf(d.dimension);
          return { ...d, groups: this.dimGroupsOf(d.dimension, groups),
                   defined: groups.filter(g => !g.proposed).length,
                   used: groups.filter(g => g.units.length).length };
        });
      },
      // A dimension's code rows and, where any unit in scope takes none of
      // its codes, that last row: the rows Dimensions lists and the Gallery's
      // sections.
      dimGroupsOf(axis, groups = this.patGroupsOf(axis), rows = this.patRows){
        const d = this.patDims.find(x => x.dimension === axis) || { name: axis };
        const none = rows.filter(u => !this.patCodesOf(u, axis).length);
        if (!none.length) return groups;
        const any = d.per_unit !== 'one';
        return [...groups, { code: '(none)', name: any ? 'None' : 'Not coded', codeLabel: '', units: none, empty: true,
                             gloss: any ? 'Units that take none of the ' + d.name + ' codes.'
                                        : 'Units a reader left without a ' + d.name + ' code.' }];
      },
      dimToggle(key){ this.dimOpen = { ...this.dimOpen, [key]: !this.dimOpen[key] }; },
      // How a dimension is decided, from its basis in dimensions.csv
      // (data/ui-units/codebook.md, "Fields"), so a reader's judgment is
      // labelled as one.
      dimBasis(d){
        return {
          judged: { label: "A reader's judgment", tip: "A reader codes it against each code's test, and nothing checks the code against the page." },
          checked: { label: 'Checked against the markup', tip: 'A reader codes it, and node/build/ui-instances.mjs compares the code with what the markup declares: data-pattern for Body, data-slot for Frame.' },
          computed: { label: 'Computed', tip: "node/ui-units.mjs derives it from the app's declarations; no reader codes it." },
        }[d.basis] || { label: d.basis || 'Basis not stated', tip: '' };
      },
      // A dimension's codes in the Gallery: one of its filter rows put in
      // sections, landing on a code when named (Answer's under Respond), or
      // Phone's yes-or-no chip turned on. Ring has no place there.
      dimGallery(axis){ return this.patRowAxes.includes(axis) || axis === 'answer' || axis in this.patOnly; },
      dimToGallery(axis, code){
        if (axis in this.patOnly) this.patOnly = { ...this.patOnly, [axis]: true };
        else {
          if (axis === 'answer') this.patPickSet('job', 'respond');
          this.patAxis = axis; this.patPickSet(axis, '');
        }
        this.setTab('units');
        if (code && !(axis in this.patOnly)) this.$nextTick(() => requestAnimationFrame(() => this.patJump(code)));
      },
      // Dimensions as a table: one row per unit, one column per dimension,
      // grouped by the dimension it is sorted by into the same groups, in the
      // same order, as that dimension's code rows and the Gallery's sections.
      // A unit with two codes of a dimension of any number is under both, as
      // in the Gallery. Sorted by unit, it is one group with no heading.
      get dimTable(){
        const k = this.dimSort;
        const cells = (u) => this.patDims.map(d =>
          this.patCodesOf(u, d.dimension).map(c => this.patCodeName(d.dimension, c)).join(', '));
        const groups = k === 'unit'
          ? [{ code: '', name: '', units: [...this.patRows].sort((a, b) => a.label.localeCompare(b.label)) }]
          : (this.dimBlocks.find(d => d.dimension === k)?.groups || []).filter(g => g.units.length);
        return groups.map(g => ({ code: g.code, name: g.name, empty: !!g.empty, units: g.units,
                                  rows: g.units.map(u => ({ u, cells: cells(u) })) }));
      },
      // A code's parts in codes.csv's order, each with its name, gloss and color
      // from parts.csv; empty for a code no markup can declare yet.
      patPartsOf(code){
        const def = (this.patReg?.codes || []).find(c => c.axis === 'body' && c.code === code);
        const by = new Map((this.patReg?.parts || []).map(p => [p.part, p]));
        return String(def?.parts || '').split(';').filter(Boolean).map(s => {
          const part = s.replace(/\?$/, ''), p = by.get(part) || {};
          return { part, name: p.name || part, gloss: p.gloss || '', optional: s.endsWith('?') };
        });
      },
      // What a unit's markup declares and how the check came out, for a card's
      // mark: holds, fails (a broken promise, a missing part, or a code the
      // reader did not give), unchecked (hidden or empty at its address), or
      // contains (a declared pattern that is not the unit's body); null where
      // the unit declares nothing.
      patDeclared(u){
        const i = u.inst;
        if (!i?.declared) return null;
        const c = i.contract || '';
        // A pattern other than the coded body is a mismatch only where the body
        // could itself be declared; otherwise the unit contains it (Stage, a
        // tool, shows a list of errands).
        const contains = i.declared !== u.body && !this.patPartsOf(u.body).length;
        // A code with no parts promises no behaviour (a Figure, a Tool), so its
        // declaration states the body and nothing is checked against it.
        const state = contains ? 'contains'
          : /fails|not read/.test(c) || i.missing || i.stray || i.declared !== u.body ? 'fails'
          : /^unchecked|; unchecked/.test(c) ? 'unchecked'
          : /^no promise/.test(c) ? 'declared' : 'holds';
        return { state, tip: (contains ? 'Contains a declared ' + i.declared + '; its body is coded ' + u.body
            : 'Declares data-pattern="' + i.declared + '"' + (i.declared !== u.body ? ', where a reader coded ' + (u.body || 'nothing') : ''))
          + '. ' + c };
      },
      // What follows the units' tally on Dimensions and Gallery.
      patCodesIn(rows){
        return new Set(rows.flatMap(u => [u.body, ...u.frameList]).filter(Boolean)).size;
      },
      patHandIn(rows){ return rows.filter(u => u.hand_evidence).length; },
      get patLineRest(){
        return 'coded · ' + this.patCodesIn(this.patRows) + ' codes in use · ' + this.patHandIn(this.patRows) + ' hand-built';
      },
      // ── The Gallery's filters ─────────────────────────────────────────
      patDimName(axis){ return this.patDims.find(d => d.dimension === axis)?.name || axis; },
      patDimColor(axis){ return this.patDims.find(d => d.dimension === axis)?.color || ''; },
      patOwnPhone(u){ return !!u.phoneCode && u.phoneCode !== 'same'; },
      // Whether a unit passes every filter but `skip`'s, so a row's counts
      // say what each of its chips would show under the other rows' picks.
      patMatch(u, skip = ''){
        for (const [k, p] of Object.entries(this.patPick)) {
          if (!p || k === skip) continue;
          const cs = this.patCodesOf(u, k);
          if (p === '(none)' ? cs.length : !cs.includes(p)) return false;
        }
        if (skip !== 'phone' && this.patOnly.phone && !this.patOwnPhone(u)) return false;
        return true;
      },
      get patShown(){ return this.patRows.filter(u => this.patMatch(u)); },
      get patRowsDrawn(){ return this.patPick.job === 'respond' ? ['job', 'answer', 'body', 'frame'] : this.patRowAxes; },
      // A row's chips: every code a unit in scope takes, in the order of how
      // many units in scope take it, so the chips stay put as the counts
      // move, then None where some unit takes no code on it.
      patFacet(axis){
        const rows = this.patRows, base = rows.filter(u => this.patMatch(u, axis));
        const scopeN = new Map(), n = new Map();
        for (const u of rows) for (const c of this.patCodesOf(u, axis)) scopeN.set(c, (scopeN.get(c) || 0) + 1);
        for (const u of base) for (const c of this.patCodesOf(u, axis)) n.set(c, (n.get(c) || 0) + 1);
        const codes = this.patReg?.codes || [];
        const items = [...scopeN.keys()]
          .sort((a, b) => scopeN.get(b) - scopeN.get(a) || this.patCodeName(axis, a).localeCompare(this.patCodeName(axis, b)))
          .map(c => {
            const def = codes.find(x => x.axis === axis && x.code === c);
            return { code: c, name: this.patCodeName(axis, c), n: n.get(c) || 0,
                     tip: def ? [def.gloss, def.test && 'Test: ' + def.test].filter(Boolean).join(' · ') : 'proposed by a reader, not yet a row of codes.csv' };
          });
        if (rows.some(u => !this.patCodesOf(u, axis).length))
          items.push({ code: '(none)', name: 'None', n: base.filter(u => !this.patCodesOf(u, axis).length).length,
                       tip: 'units that take none of the ' + this.patDimName(axis) + ' codes' });
        return { all: base.length, items };
      },
      // A yes-or-no chip's count: the units in scope it would keep, in the
      // Gallery under every other filter as well.
      patOnlyCount(k, gallery = true){
        const keep = k === 'hand' ? (u => !!u.hand_evidence) : (u => this.patOwnPhone(u));
        return this.patRows.filter(u => keep(u) && (!gallery || this.patMatch(u, k))).length;
      },
      // Leaving Respond drops its answer pick, and the sections by Answer.
      patPickSet(axis, code){
        const pick = { ...this.patPick, [axis]: code };
        if (axis === 'job' && code !== 'respond') {
          pick.answer = '';
          if (this.patAxis === 'answer') this.patAxis = 'job';
        }
        this.patPick = pick;
      },
      patClear(){
        this.patPick = Object.fromEntries(Object.keys(this.patPick).map(k => [k, '']));
        if (this.patAxis === 'answer') this.patAxis = 'job';
        this.patOnly = { hand: false, phone: false };
      },
      // A codes.csv row by axis and code, the code read up to a colon
      // (hide:<region>); a code no row holds reads as itself.
      patCode(axis, code){
        const k = String(code || '').split(':')[0];
        return (this.patReg?.codes || []).find(c => c.axis === axis && c.code === k)
          || { axis, code: k, name: k, gloss: '', icon: '' };
      },
      // The units around this one in its app: the other tabs of its view, or
      // for a view or a page the other units of its kind and ring in its app.
      patSiblings(u){
        const rows = this.patReg?.rows || [];
        const same = u.kind === 'tab'
          ? (r) => r.kind === 'tab' && r.host === u.host && r.view === u.view
          : (r) => r.kind === u.kind && r.host === u.host && String(r.app_ring) === String(u.app_ring);
        return rows.filter(same).sort((a, b) => a.label.localeCompare(b.label));
      },
      patSiblingsTitle(u){
        if (u.kind === 'tab') return 'The tabs of ' + String(u.label).split(': ')[0];
        const of = { view: 'The views of ', page: 'The pages of ', 'framed page': 'The pages framed in ' }[u.kind];
        return of ? of + (u.host ? 'the ' + u.host : u.repo) : 'Beside it';
      },
      // The units a slide's counts open: those coded the same body, calling the
      // same function or kit, or listing the same file. Each is a connection no
      // column states, read across every coded row, the private ones included.
      patRelated(by, key){
        const rows = this.patReg?.rows || [];
        const list = (s) => String(s || '').split(';').map(x => x.trim()).filter(Boolean);
        const test = { body: (r) => r.body === key, call: (r) => list(r.built_on).includes(key),
                       file: (r) => list(r.files).includes(key) }[by];
        if (!test) return { list: [], title: '' };
        return { list: rows.filter(test).sort((a, b) => a.label.localeCompare(b.label)),
                 title: by === 'body' ? this.patCode('body', key).name
                   : by === 'call' ? 'Calls ' + key : String(key).split('/').pop() };
      },
      // One unit as a deck slide, drawn from what a unit is: a screen whose
      // frame chooses what its body shows, changed by a phone. The slide draws that
      // composition rather than listing its fields:
      //
      //   where it lives   a path from its app down to it, its ring as a place
      //                    on the five-ring scale, and its address
      //   the shots        desktop and phone, the evidence
      //   its anatomy      a schematic: the frame's controls as a band over the
      //                    body, the body as a sketch beside its name, and the
      //                    phone as a sketch of what the narrow width does;
      //                    under the body, the type
      //                    one region is written for, and what its markup
      //                    declares and how the check came out
      //   the reader       the coder's note, citations linked at the commit read
      //   what draws it    its calls and files, each with the number of coded
      //                    units sharing it, the kit its body code names, and
      //                    any file:line where its own code does a kit's job
      //   around it        the units beside it, each marked with its body's
      //                    icon, so a view's mix of arrangements reads at a
      //                    glance
      //
      // Every count opens the units it counts as a deck (data-pat-rel, read
      // by patRelated), and every unit named opens at itself (data-pat-open).
      // Every code shows its name and icon, its gloss as the tip. blob() links
      // a file or file:line at the commit the unit was read at.
      patSlide(u, blob){
        const tip = (t) => t ? ' data-title-tip="' + esc(t) + '"' : '';
        const label = (t) => '<span class="shrink-0 whitespace-nowrap text-xs uppercase tracking-wide text-base-content/50">' + esc(t) + '</span>';
        const head = (t) => '<h3 class="text-sm uppercase tracking-wide text-base-content/50">' + esc(t) + '</h3>';
        const icon = (c, cls = 'text-base-content/60') => '<i class="ph ' + esc(c.icon || 'ph-dot-outline') + ' ' + cls + '"></i>';
        const list = (s) => String(s || '').split(';').map(x => x.trim()).filter(Boolean);
        // A frame code is a slot: drawn in the frame's colour, with whether
        // the page declares it (instances.csv): found, hidden at this
        // address, or not found, the last drawn dashed.
        const color = Object.fromEntries((this.patReg?.dims || []).map(d => [d.dimension, d.color || '']));
        const slotList = (v) => String(v || '').split(';').map(x => x.trim()).filter(Boolean);
        const shownSlots = slotList(u.inst?.slots).filter(x => !x.endsWith('(hidden)'));
        const hiddenSlots = slotList(u.inst?.slots).filter(x => x.endsWith('(hidden)')).map(x => x.replace(/ \(hidden\)$/, ''));
        const slotState = (code) => !u.inst || !('slots' in u.inst) ? '' : shownSlots.includes(code) ? 'found'
          : hiddenSlots.includes(code) ? 'hidden' : 'missing';
        const SLOT_TIP = { found: 'declared in the markup and shown here', hidden: 'declared in the markup, hidden at this address',
                           missing: 'not found in the markup at this address' };
        const chip = (axis, code) => { const c = this.patCode(axis, code), st = axis === 'frame' ? slotState(code) : '';
          return '<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-base-100 border-2 text-sm"'
            + ' style="border-color:' + esc(color.frame || '') + (st === 'missing' ? ';border-style:dashed' : '') + '"'
            + tip(c.gloss + (st ? '. Slot ' + SLOT_TIP[st] : '')) + '>'
            + icon(c) + esc(c.name)
            + (st === 'found' ? '<i class="ph ph-check text-xs text-base-content/50"></i>'
              : st === 'hidden' ? '<i class="ph ph-eye-slash text-xs text-base-content/40"></i>' : '') + '</span>'; };
        // A count that opens the units it counts; one alone is no connection.
        const shared = (by, key, n, cls = '') => n > 1
          ? '<button type="button" data-pat-rel="' + by + '" data-pat-key="' + esc(key) + '"'
            + tip(n + ' coded units share this; open them as a deck')
            + ' class="badge badge-sm badge-ghost tabular-nums hover:badge-primary ' + cls + '">' + n + '</button>' : '';
        const files = list(u.files);
        const addr = this.patAddr(u);

        // Where it lives: app, then the view a tab belongs to, then the unit.
        const [parent, ...rest] = String(u.label).split(': ');
        // A Map subview's label names its tab too ("Browser › Gallery"), each a crumb.
        const crumbs = [u.host || u.repo, ...(u.kind === 'tab' && rest.length ? [parent, ...rest.join(': ').split(' › ')] : [u.label])];
        const kind = { tab: 'a tab', view: 'a view', page: 'a page', 'framed page': 'a page the app frames', shell: 'the shell' }[u.kind] || u.kind;
        const ring = this.patCode('ring', u.app_ring);
        const rings = (this.patReg?.codes || []).filter(c => c.axis === 'ring');
        const scale = '<span class="inline-flex items-center gap-2"' + tip('Ring ' + u.app_ring + ', ' + ring.name + ': ' + ring.gloss) + '>'
          + '<span class="flex gap-0.5">' + rings.map(c => '<span class="block w-3 h-1.5 rounded-full '
            + (c.code === String(u.app_ring) ? 'bg-primary' : 'bg-base-300') + '"></span>').join('') + '</span>'
          + '<span class="text-sm text-base-content/70">' + esc(ring.name) + '</span></span>';
        const place = '<div class="flex flex-wrap items-center gap-x-4 gap-y-2">'
          + '<nav class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-base">'
          + '<i class="ph ' + this.patKindIcon(u) + ' text-lg text-base-content/50"' + tip(u.label + ' is ' + kind) + '></i>'
          + crumbs.map((c, i) => i === crumbs.length - 1
              ? '<span class="font-semibold">' + esc(c) + '</span>'
              : '<span class="text-base-content/60">' + esc(c) + '</span><i class="ph ph-caret-right text-xs text-base-content/30"></i>').join('')
          + '</nav>' + scale
          + '<span class="grow"></span>'
          + (addr ? '<span class="inline-flex items-center gap-1 min-w-0"><code class="font-mono text-sm text-base-content/60 truncate min-w-0">' + esc(addr) + '</code>'
            + (/^[?]/.test(addr) ? '<a class="btn btn-xs btn-ghost gap-1" href="' + esc(addr) + '"><i class="ph ph-arrow-square-out"></i>Open</a>' : '')
            + '</span>' : '')
          + '</div>';

        // The body: its sketch, name and gloss, how many share it, the type a
        // region is written for, and what the markup declares of it.
        const body = this.patCode('body', u.body);
        const same = this.patRelated('body', u.body).list;
        const wt = same.filter(r => r.repo === 'web-tools').length;
        const decl = this.patDeclared(u);
        const SEAL = { holds: 'ph-seal-check text-success', fails: 'ph-seal-warning text-warning',
                       unchecked: 'ph-seal-question text-base-content/40', contains: 'ph-seal text-base-content/40',
                       declared: 'ph-seal text-info' };
        const VERDICT = { holds: '<span class="text-success">holds</span>', fails: '<span class="text-warning">fails</span>',
                          declared: 'has no behaviour to check',
                          unchecked: 'is unchecked' };
        const partsBy = new Map((this.patReg?.parts || []).map(p => [p.part, p]));
        // The checker's evidence, its verdict word dropped since the seal and
        // the sentence carry it.
        const evidence = [decl?.state === 'declared' ? '' : String(u.inst?.contract || '').replace(/^(holds|fails|unchecked):\s*/, ''),
          u.inst?.missing ? 'missing ' + u.inst.missing : '', u.inst?.stray ? 'stray ' + u.inst.stray : ''].filter(Boolean).join('; ');
        const declared = decl ? '<div class="flex flex-col gap-1 mt-1.5">'
            + '<div class="flex items-start gap-1.5 text-sm"' + tip(decl.tip) + '><i class="ph ' + SEAL[decl.state] + ' text-base mt-0.5 shrink-0"></i>'
            + '<span>' + (decl.state === 'contains'
                ? 'Contains a declared ' + esc(this.patCode('body', u.inst.declared).name)
                : 'Declared in its markup, and ' + VERDICT[decl.state])
            + (evidence ? '<span class="text-base-content/50">: ' + esc(evidence) + '</span>' : '') + '</span></div>'
            + '<div class="flex flex-wrap gap-x-3 gap-y-0.5 pl-6 text-xs text-base-content/70">'
            + String(u.inst.parts || '').split(';').map(x => x.trim().split(/\s+/)).filter(x => x[0])
                .map(([part, n]) => { const p = partsBy.get(part) || {};
                  return '<span' + tip(p.gloss) + '>' + esc(p.name || part) + ' <span class="tabular-nums text-base-content/40">' + esc(n || '') + '</span></span>'; }).join('')
            + '</div></div>'
          : (this.patPartsOf(u.body).length ? '<div class="text-sm text-base-content/40 mt-1.5">Not declared in its markup</div>' : '');
        const form = String(u.form || '').trim();
        const formLine = form ? '<span class="inline-flex items-center gap-1.5 text-sm mt-1"' + tip(form.endsWith('?') ? 'A candidate type, not yet a subject' : 'A subject in docs/subjects.csv') + '>'
          + '<i class="ph ph-cube text-base-content/50"></i>A region is written for one <span class="font-medium">' + esc(form.replace(/\?$/, '')) + '</span>'
          + (form.endsWith('?') ? '<span class="text-base-content/40">(a candidate type)</span>' : '') + '</span>' : '';
        const bodyCell = '<div class="p-3 flex gap-3 min-w-0">' + bodySketch(body.code, body.icon)
          + '<div class="min-w-0 flex flex-col gap-0.5">' + label('Body')
          + '<span class="text-lg font-semibold leading-tight"' + tip(body.test ? 'Test: ' + body.test : '') + '>' + esc(body.name) + '</span>'
          + '<span class="text-sm text-base-content/60">' + esc(body.gloss) + '</span>'
          + (same.length > 1 ? '<span class="text-xs leading-5 text-base-content/50">' + shared('body', u.body, same.length, 'mr-1.5 align-middle')
              + 'coded ' + esc(body.name) + ', ' + (wt && wt < same.length ? wt + ' in Web Tools and ' + (same.length - wt) + ' in budget-drs'
                : 'all in ' + (wt ? 'Web Tools' : 'budget-drs')) + '</span>' : '')
          + formLine + declared + '</div></div>';

        const frame = u.frameList.length ? u.frameList.map(f => chip('frame', f)).join('')
          : '<span class="text-sm text-base-content/40">nothing chooses what it shows</span>';
        const screen = '<figure class="rounded-xl border-2 border-base-300 overflow-hidden bg-base-100 min-w-0">'
          + '<div class="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-base-200/70 border-b border-base-300">' + label('Frame') + frame + '</div>'
          + '<div class="m-1.5 rounded-lg border-2 border-dashed min-w-0" style="border-color:' + esc(color.body || '') + '">' + bodyCell + '</div></figure>';

        // The phone beside the screen where there is room, a row under it where not.
        const ph = this.patCode('phone', u.phone);
        const hidden = String(u.phone || '').split(':')[1];
        const phone = '<figure class="flex @xl:flex-col items-center gap-3 @xl:gap-1.5 @xl:text-center">' + phoneSketch(ph.code, ph.icon)
          + '<figcaption class="flex flex-col @xl:items-center">' + label('On a phone')
          + '<span class="inline-flex items-center gap-1 text-sm font-medium"' + tip(ph.gloss) + '>' + icon(ph) + esc(ph.name || 'not coded') + '</span>'
          + (hidden ? '<span class="text-xs text-base-content/60">drops the ' + esc(hidden) + '</span>'
            : '<span class="text-xs text-base-content/50 @xl:max-w-[8rem]">' + esc(ph.gloss) + '</span>')
          + '</figcaption></figure>';

        const anatomy = '<section class="flex flex-col gap-2">' + head('How it is put together')
          + '<div class="grid gap-4 items-start @xl:grid-cols-[minmax(0,1fr)_auto]">' + screen + phone + '</div></section>';

        // The reader's note, its file:line citations linked and shown by file
        // name, since a note citing one long path ten times reads as the path.
        // A bare file name resolves against the unit's own files.
        const linked = esc(u.notes || '').replace(/([\w./-]+\.(?:js|mjs|html|css|py|md|csv|json))(?::(\d+))?/g, (m, f, line) => {
          const path = f.includes('/') ? f : files.find(x => x.endsWith('/' + f) || x === f);
          return path ? blob(u, path + (line ? ':' + line : ''), esc(f.split('/').pop() + (line ? ':' + line : '')), 'break-words') : m;
        });
        const note = u.notes ? '<section class="flex flex-col gap-2">' + head("The reader's note")
          + '<p class="text-base leading-7">' + linked + '</p>'
          + '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/50">'
          + '<span>coded by ' + esc(u.coder || 'a reader') + (u.confidence ? ', ' + esc(u.confidence) + ' confidence' : '') + '</span>'
          + (u.style === 'own' ? '<span>· its own CSS, not the house look</span>' : '')
          + '</div></section>' : '';

        // What draws it: the calls, the kit question, the hand-built evidence,
        // then the files. A call or file shared with other units carries the
        // count of them, and the count opens them.
        const rel = (by, key) => this.patRelated(by, key).list.length;
        const calls = list(u.built_on);
        const kits = String(body.kits || '').split(';').filter(Boolean);
        const bare = (x) => String(x).toLowerCase().replace(/[^a-z]/g, '');
        const usesKit = kits.length && calls.some(b => kits.some(k => bare(b).startsWith(bare(k))));
        const kitLine = kits.length
          ? 'A ' + esc(body.name) + ' has a shared kit, ' + esc(kits.join(', ')) + (usesKit ? ', and this unit calls it.' : ', and this unit does not call it.')
          : 'No shared kit draws a ' + esc(body.name) + ', so each unit draws its own.';
        const ev = String(u.hand_evidence || '').split(/[;,]\s*/).filter(Boolean);
        // The call that is the body's kit is marked, tying the chip to the
        // sentence under it.
        const isKit = (c) => kits.some(k => bare(c).startsWith(bare(k)));
        const drawn = '<section class="flex flex-col gap-2.5">' + head('What draws it')
          + (calls.length ? '<div class="flex flex-wrap gap-1.5">' + calls.map(c => c === 'hand'
              ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning/10 text-sm"><i class="ph ph-hand text-warning"></i>its own code</span>'
              : '<span class="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-md ' + (isKit(c) ? 'bg-primary/10' : 'bg-base-200') + '"'
                + tip(isKit(c) ? 'The shared kit for a ' + body.name : '') + '>'
                + (isKit(c) ? '<i class="ph ph-package text-primary"></i>' : '') + '<code class="font-mono text-sm">' + esc(c) + '</code>'
                + (shared('call', c, rel('call', c)) || '<span class="w-1"></span>') + '</span>').join('') + '</div>' : '')
          + '<p class="text-base text-base-content/70">' + kitLine + '</p>'
          + (ev.length ? '<div class="rounded-lg border border-warning/40 bg-warning/5 p-3 flex flex-col gap-1">'
              + '<span class="inline-flex items-center gap-1.5 text-sm font-medium"><i class="ph ph-hand text-warning"></i>Where its own code does a job a shared kit does</span>'
              + ev.map(p => blob(u, p)).join('') + '</div>' : '')
          + (files.length ? '<div class="flex flex-col gap-1 pt-1">' + label('Its files')
              + files.map(f => '<span class="flex items-center gap-2 min-w-0">' + blob(u, f) + shared('file', f, rel('file', f), 'shrink-0') + '</span>').join('')
              + '</div>' : '')
          + '</section>';

        const sibs = this.patSiblings(u);
        const around = sibs.length > 1 ? '<section class="flex flex-col gap-2">' + head(this.patSiblingsTitle(u))
          + '<div class="flex flex-wrap gap-1.5">' + sibs.map(r => {
              const c = this.patCode('body', r.body), me = r.unit === u.unit;
              const name = r.kind === 'tab' ? String(r.label).split(': ').slice(1).join(': ') || r.label : r.label;
              return '<button type="button" data-pat-open="' + esc(r.unit) + '"' + tip(c.name)
                + ' class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-sm border '
                + (me ? 'border-primary bg-primary/10 text-primary' : 'border-base-300 hover:border-primary/60 hover:text-primary') + '">'
                + icon(c, me ? 'text-primary' : 'text-base-content/50') + esc(name) + '</button>'; }).join('')
          + '</div></section>' : '';

        return '<div class="@container flex flex-col gap-7 pb-8">' + place + '%SHOTS%' + anatomy + note + drawn + around + '</div>';
      },
      // A deck of units, one per slide, each drawn by patSlide. Evidence and
      // files link to GitHub at the commit the unit was read at.
      async openPatternDeck(units, start, context){
        if (!units?.length) return;
        if (!window.swipeDeck && window.gh?.load) {
          try { await window.gh.load('kits/swipe-deck.js'); } catch { /* fall through */ }
        }
        if (!window.swipeDeck) return;
        this._patDeck?.close?.();
        const at = (i) => units[Math.max(0, Math.min(i, units.length - 1))];
        const repoOf = (u) => u.repo === 'web-tools' ? this.hub() : 'mehrlander/' + u.repo;
        const blob = (u, path, text, wrap = '') => {
          const [file, line] = String(path).split(/:(?=\d+$)/);
          // The commit the unit was read at (coded.csv's at), so a reader's
          // file:line lands where it was cited; the ref in view where a row has none.
          const ref = u.at || (u.repo === 'web-tools' ? useRef() : selRef(repoOf(u), file));
          // Without a text, the directory is dimmed so the file name leads,
          // and a narrow column breaks the directory rather than the name.
          const cut = file.lastIndexOf('/') + 1;
          const shown = text || '<span class="text-base-content/45 break-all">' + esc(file.slice(0, cut)) + '</span>'
            + '<span class="whitespace-nowrap">' + esc(file.slice(cut)) + (line ? ':' + esc(line) : '') + '</span>';
          return '<a class="link link-hover font-mono text-sm ' + wrap + '" target="_blank" rel="noopener" href="'
            + esc(window.RepoAddress.github.blob(repoOf(u), ref, file, line)) + '">' + shown + '</a>';
        };
        // Both shots on a slide, side by side where the deck is wide and one
        // over the other where it is not, the one the gallery is showing first.
        const shots = (u) => {
          const d = this.patThumb(u, 'desk'), ph = this.patThumb(u, 'phone');
          if (!d && !ph) return '';
          // Each image in a wrapper of its own size, with the unit's slots
          // named over it: on a slide the shot is large enough for the words.
          const wrap = (src, kind, cls) => '<div class="relative min-w-0 ' + cls + '"><img alt="" class="block w-full rounded-lg border border-base-300" src="' + esc(src) + '">'
            + this.shotMarks(u, kind, { page: true, labels: true }) + '</div>';
          const desk = d ? wrap(d, 'desk', 'w-full @lg:w-auto @lg:flex-[4]') : '';
          const phone = ph ? wrap(ph, 'phone', 'w-full max-w-[390px] @lg:w-auto @lg:flex-1') : '';
          return '<div class="flex flex-col @lg:flex-row items-start gap-3">'
            + (this.patShot === 'phone' ? phone + desk : desk + phone) + '</div>';
        };
        const render = (i, slide) => {
          const u = at(i);
          slide.innerHTML = this.patSlide(u, blob).replace('%SHOTS%', shots(u));
          // A unit beside this one opens its group as a deck, at that unit; a
          // count opens the units it counts, at this one where it is among them.
          slide.onclick = (e) => {
            const b = e.target.closest('[data-pat-open], [data-pat-rel]');
            if (!b) return;
            const { list, title } = b.dataset.patRel ? this.patRelated(b.dataset.patRel, b.dataset.patKey)
              : { list: this.patSiblings(u), title: this.patSiblingsTitle(u) };
            const k = list.findIndex(r => r.unit === (b.dataset.patOpen || u.unit));
            if (list.length) this.openPatternDeck(list, Math.max(0, k), title);
          };
        };
        const sub = (u) => [context, 'ring ' + u.app_ring, u.repo].filter(Boolean).join(' · ');
        let handle = null;
        handle = window.swipeDeck.open({
          count: units.length,
          start: Math.max(0, Math.min(start, units.length - 1)),
          title: at(start).label,
          subtitle: sub(at(start)),
          icon: 'ph-squares-four',
          // The kit's default inner is a reading column; a slide that leads
          // with a desktop shot takes the deck's width instead.
          innerClass: 'w-full',
          index: (i) => ({ title: at(i).label, subtitle: this.patCodeName('body', at(i).body) }),
          render,
          onSlide: (i) => {
            handle?.setTitle(at(i).label); handle?.setSubtitle(sub(at(i)));
            this.patDeckUnit = at(i).unit;
            // Docked, the cards stay beside the deck, so the one it shows is
            // brought to the top, under the held header and the strip, which
            // is where patTrack counts from: the header's n / m and the deck's
            // own count then name the same card.
            const pane = document.querySelector('[data-pane="map"]');
            const card = pane?.querySelector('[data-pat-card][data-unit="' + CSS.escape(at(i).unit) + '"]');
            if (card && document.documentElement.dataset.deckPane === 'dock') {
              const strip = pane.querySelector('[data-pat-strip]');
              const stripH = strip && getComputedStyle(strip).display !== 'none'
                ? (strip.querySelector('[data-pat-cardbar]')?.offsetHeight || 30) : 0;
              const head = card.closest('section')?.querySelector('[data-pat-head]');
              const stackH = head ? parseFloat(getComputedStyle(head).top) || 0 : 0;
              pane.scrollBy({ top: card.getBoundingClientRect().top - pane.getBoundingClientRect().top - stackH - this.patHeadH - stripH - 6,
                              behavior: 'smooth' });
            }
          },
          onClose: () => { if (this._patDeck === handle) { this._patDeck = null; this.patDeckUnit = ''; } },
        });
        this._patDeck = handle;
      },
      // Set once kits/diagram.js has loaded, so the Model tree (modelTree) redraws.
      modelKit: false,
    };
  });
}
if (window.Alpine?.data) registerMapUnits();
else document.addEventListener('alpine:init', registerMapUnits);
(window.__mapParts = window.__mapParts || {}).units = true;
