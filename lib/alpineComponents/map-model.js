// map-model.js: the Map's Model tab (map.js, MAP_PARTS), in a file of its own.
// What a page is made of, a pattern of parts that hold objects, as a tree: each
// term a row, beside or over a strip of cards, one a term. Two more figures draw
// the same terms: a pattern picked and drawn as a page that works (modelPageHtml),
// and the parts against the patterns (modelGridHtml).
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapModel() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'model',
        shape: 'collection',
        row: 'One term of the page model: a pattern, a part, an object, or the level that one of them belongs to.',
        key: 'the key of the term in MODEL_TREE, such as body:list, pattern:single, part:list, dim:frame or level:object; Shell and Page have none',
        sources: [
          { source: 'memory:MODEL_TREE', kind: 'browser', role: 'base', note: 'the terms, written in the code, with where each stands in the tree; MODEL_LEVELS says what Pattern, Part, Object, Simple and Collection mean, MODEL_PARTS what each part holds, and MODEL_SETUPS the parts of each pattern and how they are arranged' },
          { source: 'mehrlander/web-tools:data/ui-units/codes.csv', kind: 'file', role: 'joined', on: 'code, on the rows whose axis is body', note: 'name, meaning and test of an object and of a pattern of two or more parts; one with no row is left out of the tree; on Frame\'s card, its controls' },
          { source: 'mehrlander/web-tools:data/ui-units/dimensions.csv', kind: 'file', role: 'joined', on: 'dimension', note: 'name, meaning and test of Frame' },
          { source: 'mehrlander/web-tools:data/ui-units/parts.csv', kind: 'file', role: 'joined', on: 'part', note: 'name and meaning of the parts List and Detail' },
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

    // ── The page model: a page has one pattern, a pattern is parts and their
    // arrangement, a part is objects and their arrangement, and an object is
    // simple or a collection, whose items are objects. An arrangement has no
    // row: a pattern's or a part's card gives it as up to three relations,
    // position, link and order.
    //
    // A term's key: level:<name> (MODEL_LEVELS), body:<code> for a row of
    // codes.csv, pattern:single, part:<name> (MODEL_PARTS) or dim:frame, which
    // stands for the frame's eleven controls. A name the catalog's registries
    // do not hold is marked `proposed`, and its card says so.
    const SIMPLE = ['figure', 'document', 'fields', 'tool'], COLLECTION = ['list', 'card-grid', 'grid', 'deck-page'];
    const MODEL_LEVELS = {
      pattern: { name: 'Pattern', gloss: 'the setup of a whole page: its parts and their arrangement; each page has one. A part marked ? is optional', arrange: {
        position: 'where each part stands: beside, over, or filling the page', link: 'what a pick, a swipe or a scroll in one part does in another', order: 'which part comes first' } },
      part: { name: 'Part', gloss: 'a named region of a page: its objects and their arrangement. An object marked ? is optional' },
      object: { name: 'Object', gloss: 'what a part shows: one simple object, or a collection of objects; it stands in place, or is shown over the page' },
      simple: { name: 'Simple', gloss: 'one object, not made of items' },
      collection: { name: 'Collection', gloss: 'a run of items, each an object', holds: [['level:object', 'each item']] },
    };
    // A part's `holds`: the objects it is made of, each a term and a word on
    // it. A term ending in ? is optional, as in the parts cell of codes.csv.
    const MODEL_PARTS = {
      list: { holds: [['level:collection', 'the items to pick from']] },
      detail: { holds: [['level:object', 'one item of the list, in full']] },
      main: { name: 'Main region', proposed: true, gloss: 'the one region of a page that shows a single object', holds: [['level:object', 'one, of any kind']] },
      header: { name: 'Header', proposed: true, gloss: 'a fixed region about a set of materials: a judgment, a guide or a question',
        holds: [['body:document', 'the guide or the question'], ['body:tool?', 'where the reader answers']],
        arrange: { position: 'Document over Tool', order: 'Document, Tool' } },
      strip: { name: 'Strip', proposed: true, gloss: 'the materials, a card each, swiped sideways', holds: [['level:collection', 'the cards']] },
      reader: { name: 'Reader', proposed: true, gloss: 'the document that is cited', holds: [['body:document', 'the source']] },
      material: { name: 'Material', proposed: true, gloss: 'what cites the document', holds: [['level:object', 'one, of any kind']] },
      pane: { name: 'Pane', proposed: true, gloss: 'a region that holds another page whole', holds: [['level:pattern', 'the held page has its own']] },
    };
    // A pattern's parts, marked ? where optional, and how they are arranged.
    const MODEL_SETUPS = {
      'pattern:single': { parts: ['part:main', 'dim:frame?'], arrange: { position: 'Frame over Main region, or beside it', link: 'a control in Frame changes what Main region holds', order: 'Frame, Main region' } },
      'body:list-detail': { parts: ['part:list', 'part:detail', 'dim:frame?'], arrange: { position: 'List beside Detail, or over it', link: 'a pick in List redraws Detail', order: 'List, Detail' } },
      'body:linked-swiper': { parts: ['part:list', 'part:detail', 'dim:frame?'], arrange: { position: 'List beside Detail, or over it', link: 'a pick in List moves Detail, and a swipe of Detail moves the pick', order: 'List, Detail' } },
      'body:header-swiper': { parts: ['part:header', 'part:strip', 'dim:frame?'], arrange: { position: 'Header over Strip', link: 'none', order: 'Header, Strip' } },
      'body:source-beside': { parts: ['part:reader', 'part:material', 'dim:frame?'], arrange: { position: 'Reader beside Material, with a drag-splitter between them', link: 'a cited item in Material opens its place in Reader', order: 'Reader, Material' } },
      'body:list-stack': { parts: ['part:list', 'dim:frame?'], many: 'part:list', arrange: { position: 'each List over the next, in fixed shares of the page', link: 'none: each scrolls on its own' } },
      'body:app-split': { parts: ['part:pane', 'dim:frame?'], many: 'part:pane', arrange: { position: 'two Panes side by side', link: 'none: each has its own address' } },
      'body:host': { parts: ['part:pane', 'dim:frame?'], arrange: { position: 'Pane fills the page' } },
    };
    const bare = k => k.replace(/\?$/, '');
    const kids = keys => keys.map(key => ({ key, leaf: true }));
    const MODEL_TREE = { title: 'Shell', sub: 'bars and buttons around a page', kids: [
      { title: 'Page', sub: 'has one pattern', kids: [
        { key: 'level:pattern', sub: 'parts, arranged', kids: [...kids(Object.keys(MODEL_SETUPS)),
          { key: 'level:part', sub: 'objects, arranged', kids: [{ key: 'dim:frame', leaf: true, sub: 'eleven controls' }, ...kids(Object.keys(MODEL_PARTS).map(k => 'part:' + k)),
            { key: 'level:object', sub: 'in or over the page', tone: 'secondary', kids: [
              { key: 'level:simple', kind: true, tone: 'secondary', kids: kids(SIMPLE.map(c => 'body:' + c)) },
              { key: 'level:collection', kind: true, sub: 'of objects', tone: 'primary', kids: kids(COLLECTION.map(c => 'body:' + c)) }] }] }] },
      ] },
    ] };
    // Terms of the tree before 2026-12-29, in links made then.
    const MODEL_WAS = { 'dim:body': 'level:pattern', 'family:arrangement': 'level:pattern', 'family:object': 'level:simple', 'family:collection': 'level:collection', 'part:item': 'level:collection' };
    // Every node in reading order, each with its depth and `more`: whether
    // the rail it stands on goes on below it, after the same of each box it
    // stands in, outermost first. A rail joins a level to the level it holds. A
    // named term (`leaf`) and a kind of object (`kind`) are on no rail.
    const MODEL_NODES = (function walk(n, more) {
      const down = i => n.kids.slice(i + 1).some(k => !k.leaf && !k.kind);
      return [{ ...n, depth: more.length, more }, ...(n.kids || []).flatMap((k, i) => walk(k, [...more, down(i)]))];
    })(MODEL_TREE, []);
    const MODEL_TONE = { secondary: 'bg-secondary/10 border-secondary/60', primary: 'bg-primary/10 border-primary/60 border-dashed' };
    // The tree as rows, a box for each level, joined by a rail to the level that
    // holds it, and a named term with its sketch. The rows are the list the strip of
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
        const box = !d ? 'cursor-default border-transparent' : n.leaf ? 'border-transparent' : MODEL_TONE[n.tone] || 'bg-base-100 border-base-content/30';
        return `<div role="treeitem" aria-level="${n.depth + 1}" data-part="item"${d ? ` data-row="${esc(n.key)}" tabindex="-1" aria-selected="false"` : ' aria-disabled="true"'} class="group flex items-center${d ? ' cursor-pointer' : ''}">`
          + n.more.map((on, i) => rail(on, i === n.depth - 1 && !n.leaf && !n.kind)).join('')
          + `<span class="my-0.5 flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-base ${box}${d ? ' group-hover:border-primary group-data-lit:border-primary group-aria-selected:border-solid group-aria-selected:border-primary group-aria-selected:ring-2 group-aria-selected:ring-primary' : ''}">`
          + `<span class="shrink-0${n.leaf ? '' : d ? ' font-semibold' : ' text-base-content/70'}" data-part="title">${esc(d ? d.name : n.title)}</span>`
          + (n.sub ? `<span class="min-w-0 flex-1 truncate text-base-content/70" data-part="summary">${esc(n.sub)}</span>` : '')
          + (n.leaf ? `<span class="ml-auto shrink-0">${modelPic(S, n.key)}</span>` : '')
          + '</span></div>';
      }).join('');
    };
    // Each named term's sketch, keyed by the term, at the end of its row (modelPic).
    // Blue with a dashed edge is a collection, violet an object, grey neither.
    const modelSketches = () => {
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
        grid: bar(4, 4, 32, 3, 'fill-blue-600') + [0, 1, 2].map(j => r(4, 9 + j * 6, 32, 5, 'fill-base-100 stroke-violet-600')).join('') + [0, 1].map(j => bar(14 + j * 11, 4, 1.5, 22, 'fill-blue-600')).join(''),
        'deck-page': r(5, 3, 30, 24, 'fill-base-100 stroke-violet-600', { sw: 1.2 }),
      };
      // A strip of cards, one in full between two cut off: the swiper patterns' lower region.
      const strip = (x, y, w, h) => r(x, y + 3, 6, h - 6, 'fill-base-100 stroke-violet-600') + r(x + 9, y, w - 18, h, 'fill-base-100 stroke-violet-600') + r(x + w - 6, y + 3, 6, h - 6, 'fill-base-100 stroke-violet-600');
      const U = o => r(0, 0, 40, 30, C.unit, { r: 4, sw: 1.5, ...o }), L = (x, y, w, h) => r(x, y, w, h, C.coll, { r: 3, sw: 1.5, dash: true });
      const V = (x, y, w, h) => r(x, y, w, h, C.unit, { r: 3, sw: 1.5 }), N = (x, y, w, h) => r(x, y, w, h, 'fill-base-200 stroke-base-content/40', { r: 3, sw: 1.5 });
      const lines = (x, y, w, n) => Array.from({ length: n }, (_, j) => bar(x, y + j * 6, w, 2.5, 'fill-base-content/40')).join('');
      const keyed = (rows, base) => Object.fromEntries(Object.entries(rows).map(([k, p]) => ['body:' + k, base + p]));
      return {
        one: { ...keyed(UG, U()), ...keyed(CG, L(0, 0, 40, 30)),
          'part:list': L(0, 0, 40, 30) + lines(6, 7, 28, 3), 'part:detail': V(0, 0, 40, 30), 'part:main': V(0, 0, 40, 30),
          'part:header': V(0, 0, 40, 12), 'part:strip': L(0, 0, 40, 30) + strip(4, 5, 32, 20), 'part:reader': V(0, 0, 40, 30) + lines(6, 7, 28, 3), 'part:material': V(0, 0, 40, 30),
          'part:pane': N(0, 0, 40, 30) + r(5, 5, 30, 20, 'fill-base-100 stroke-base-content/40'),
          'dim:frame': [0, 14, 28].map(x => N(x, 9, 12, 12)).join('') },
        wide: {
          'pattern:single': V(0, 0, 84, 30),
          'body:list-detail': L(0, 0, 40, 30) + V(44, 0, 40, 30),
          'body:header-swiper': V(0, 0, 84, 10) + L(0, 13, 84, 19) + strip(4, 16, 76, 13),
          'body:linked-swiper': L(0, 0, 30, 30) + strip(34, 0, 50, 30),
          'body:source-beside': V(0, 0, 40, 30) + lines(6, 7, 28, 3) + V(44, 0, 40, 30),
          'body:list-stack': L(0, 0, 84, 9) + L(0, 11, 84, 9) + L(0, 22, 84, 9),
          'body:app-split': N(0, 0, 40, 30) + N(44, 0, 40, 30),
          'body:host': N(0, 0, 84, 30) + r(6, 5, 72, 20, 'fill-base-100 stroke-base-content/40'),
        } };
    };
    const modelPic = (S, key) => {
      const one = S.one[key];
      return `<svg viewBox="-1 -1 ${one ? 42 : 86} 34" class="block h-6 ${one ? 'w-8' : 'w-16'}" aria-hidden="true">${one || S.wide[key] || ''}</svg>`;
    };
    // ── An object or a pattern drawn with its regions named, for its card.
    // The grey frame is the page. The colours are the tree's own: blue with a
    // dashed edge is a collection, violet an object, grey a page held whole.
    // `p` draws a part, named as its row is, and a tap on it goes to that row.
    // BODY_SKETCH, the Patterns tab's thumbnails, has no room for a word.
    const MODEL_DRAWN = {
      'body:figure': d => { d.u(8, 8, 138, 100, 'chart'); [[22, 46], [46, 28], [70, 60], [94, 38], [118, 20]].forEach(([x, h]) => d.ink(x, 100 - h, 16, h)); d.u(152, 8, 60, 100, 'legend'); },
      'body:document': d => { d.u(8, 8, 204, 100, 'prose'); [34, 48, 62, 76, 90].forEach((y, i) => d.bar(18, y, i === 4 ? 110 : 184)); },
      'body:fields': d => [8, 42, 76].forEach((y, i) => { d.u(8, y, 62, 28, i ? '' : 'label'); d.u(74, y, 138, 28, i ? '' : 'value'); }),
      'body:tool': d => { d.u(8, 8, 204, 34, 'input'); d.u(8, 48, 204, 60, 'output'); },
      'body:list': d => { d.c(8, 8, 204, 100, ''); [16, 46, 76].forEach(y => d.u(16, y, 188, 25, 'item')); },
      'body:card-grid': d => { d.c(8, 8, 204, 100, ''); [0, 1, 2, 3, 4, 5].forEach(i => d.u(16 + (i % 3) * 64, 16 + Math.floor(i / 3) * 44, 60, 38, 'item')); },
      'body:grid': d => { d.c(8, 8, 204, 24, 'column headers'); [36, 61, 86].forEach(y => d.u(8, y, 204, 21, 'item')); },
      'body:deck-page': d => { d.c(8, 8, 204, 100, ''); d.u(16, 16, 188, 74, 'item'); [0, 1, 2, 3].forEach(i => d.dot(98 + i * 9, 99, i === 1)); },
      'pattern:single': d => d.p(8, 8, 204, 100, 'main'),
      'body:list-detail': d => { d.p(8, 8, 86, 100, 'list', true); [32, 50, 68, 86].forEach(y => d.bar(15, y, 72)); d.p(100, 8, 112, 100, 'detail'); },
      'body:linked-swiper': d => { d.p(8, 8, 60, 100, 'list', true); [32, 50, 68, 86].forEach(y => d.bar(15, y, 46)); d.p(81, 8, 92, 100, 'detail'); d.u(179, 8, 33, 100, ''); },
      'body:header-swiper': d => { d.p(8, 8, 204, 34, 'header'); d.p(8, 48, 204, 60, 'strip', true); d.u(60, 54, 92, 48, ''); d.u(158, 54, 48, 48, ''); },
      'body:source-beside': d => { d.p(8, 8, 94, 100, 'reader'); [34, 48, 62, 76].forEach(y => d.bar(16, y, 78)); d.rule(109); d.p(116, 8, 96, 100, 'material'); },
      'body:list-stack': d => [8, 43, 78].forEach(y => { d.p(8, y, 204, 30, 'list', true); d.bar(60, y + 13, 140); }),
      'body:app-split': d => { d.p(8, 8, 99, 100, 'pane'); d.p(113, 8, 99, 100, 'pane'); },
      'body:host': d => d.p(8, 8, 204, 100, 'pane'),
    };
    const modelPatternSvg = (key, nameOf) => {
      const draw = MODEL_DRAWN[key];
      if (!draw) return '';
      const out = [], DASH = '[stroke-dasharray:5_3]';
      const text = (x, y, s, cls) => out.push(`<text x="${x}" y="${y}" font-size="14" class="${cls}">${esc(s)}</text>`);
      const rect = (x, y, w, h, cls, r = 5) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke-width="1.2" class="${cls}"/>`);
      draw({
        // A part, in the colour of what it holds.
        p: (x, y, w, h, part, coll) => { const key = 'part:' + part, pane = part === 'pane';
          out.push(`<g data-model-go="${key}" class="cursor-pointer data-lit:[&_rect]:stroke-[3]">`);
          rect(x, y, w, h, coll ? C.coll + ' ' + DASH : pane ? 'fill-base-200 stroke-base-content/40' : 'fill-base-100 stroke-violet-600');
          text(x + 6, y + 16, nameOf(key), coll ? C.collInk : pane ? 'fill-base-content/70' : C.unitInk); out.push('</g>'); },
        // A collection and an object that are no part of their own.
        c: (x, y, w, h, name) => { rect(x, y, w, h, C.coll + ' ' + DASH); if (name) text(x + 6, y + 16, name, C.collInk); },
        u: (x, y, w, h, name) => { rect(x, y, w, h, 'fill-base-100 stroke-violet-600'); if (name) text(x + 6, y + 16, name, C.unitInk); },
        bar: (x, y, w) => rect(x, y, w, 5, 'fill-base-content/20 stroke-transparent', 2),
        ink: (x, y, w, h) => rect(x, y, w, h, 'fill-violet-600 stroke-transparent', 2),
        dot: (x, y, on) => out.push(`<circle cx="${x}" cy="${y}" r="2.5" class="${on ? 'fill-violet-600' : 'fill-base-content/30'}"/>`),
        rule: (x) => rect(x - 1, 8, 2, 100, 'fill-base-content/40 stroke-transparent', 0),
      });
      return `<svg viewBox="0 0 220 116" class="block w-full h-auto max-w-[17rem]" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="Its regions">`
        + '<rect x="1" y="1" width="218" height="114" rx="8" stroke-width="1.5" class="fill-base-100 stroke-base-content/30"/>' + out.join('') + '</svg>';
    };

    // ── The two figures beside the tree. Both hold one pick, a pattern (modelSel)
    // and a part of it or a control of its frame (modelPart), which one panel
    // under either reads (modelPartHtml).
    const FIGS = [['tree', 'Tree', 'ph-tree-structure'], ['page', 'Page', 'ph-layout'], ['grid', 'Grid', 'ph-grid-nine']];
    const PATTERNS = Object.keys(MODEL_SETUPS), SINGLES = [...SIMPLE, ...COLLECTION];
    const ROWS = ['dim:frame', ...Object.keys(MODEL_PARTS).map(k => 'part:' + k)];
    // A pattern's part as its setup lists it: optional, several, or null for none.
    const member = (pattern, key) => { const S = MODEL_SETUPS[pattern], k = S?.parts.find(x => bare(x) === key);
      return k ? { optional: k.endsWith('?'), many: S.many === key } : null; };
    // Each part's box on the working page, in the colours of the tree's sketches.
    const BOX = { coll: 'border-dashed border-blue-600 bg-blue-600/5', unit: 'border-violet-600 bg-violet-600/5', none: 'border-base-content/40 bg-base-200/60' };
    const INK = { coll: 'text-blue-700', unit: 'text-violet-700', none: 'text-base-content/70' };
    const KIND = { 'part:list': 'coll', 'part:strip': 'coll', 'part:pane': 'none', 'dim:frame': 'none' };
    const prose = n => `<span class="flex flex-col gap-1.5" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<span class="h-1.5 rounded bg-base-content/20 ${i % 2 ? 'w-3/4' : 'w-full'}"></span>`).join('')}</span>`;
    // The inside of each pattern's parts, `at` being the item picked in each
    // region: a button with data-model-do sets one, so a pick here does what
    // the pattern's Link says it does on a page.
    const pickBtn = (slot, i, on, label) => `<button type="button" data-model-do="${slot}:${i}" aria-pressed="${on}" class="w-full cursor-pointer truncate rounded border px-2 py-1 text-left ${on ? 'border-primary bg-primary/10 font-semibold' : 'border-base-content/20 bg-base-100 hover:border-primary'}">${label}</button>`;
    const step = (slot, i, n, d) => `<button type="button" data-model-do="${slot}:${(i + d + n) % n}" class="btn btn-ghost btn-sm btn-square" aria-label="${d < 0 ? 'Previous' : 'Next'}"><i class="ph ${d < 0 ? 'ph-caret-left' : 'ph-caret-right'}" aria-hidden="true"></i></button>`;
    const listOf = (slot, at, n = 4) => `<span class="flex flex-col gap-1">${Array.from({ length: n }, (_, i) => pickBtn(slot, i, at === i, 'Item ' + (i + 1))).join('')}</span>`;
    const itemOf = (i, n = 5) => `<span class="flex flex-col gap-2"><span class="font-semibold">Item ${i + 1}</span>${prose(n)}</span>`;
    const deckOf = (slot, i, n, word) => `<span class="flex items-center gap-1">${step(slot, i, n, -1)}<span class="flex min-h-24 min-w-0 flex-1 flex-col gap-2 rounded border border-violet-600 bg-base-100 p-2"><span class="font-semibold">${word} ${i + 1}</span>${prose(3)}</span>${step(slot, i, n, 1)}</span>`;
    const MODEL_WORKS = {
      'body:list-detail': (at, box) => `<div class="grid grid-cols-[2fr_3fr] gap-2">${box('part:list', listOf('a', at.a))}${box('part:detail', itemOf(at.a))}</div>`,
      'body:linked-swiper': (at, box) => `<div class="grid grid-cols-[2fr_3fr] gap-2">${box('part:list', listOf('a', at.a))}${box('part:detail', deckOf('a', at.a, 4, 'Item'))}</div>`,
      'body:header-swiper': (at, box) => `<div class="flex flex-col gap-2">${box('part:header', `<span class="flex flex-wrap items-center gap-2"><span class="mr-auto">Which of these?</span>${[0, 1].map(i => `<button type="button" data-model-do="b:${i}" aria-pressed="${at.b === i}" class="btn btn-sm ${at.b === i ? 'btn-primary' : ''}">Answer ${i + 1}</button>`).join('')}</span>`)}${box('part:strip', deckOf('a', at.a, 4, 'Card'))}</div>`,
      'body:source-beside': (at, box) => `<div class="grid grid-cols-2 gap-2">${box('part:reader', `<span class="flex flex-col gap-1">${[0, 1, 2, 3].map(i => `<span class="rounded px-1 ${i === at.a ? 'bg-warning/40 font-semibold' : ''}">Passage ${i + 1}</span>`).join('')}</span>`)}${box('part:material', `<span class="flex flex-col gap-1">${[2, 0, 3].map(i => pickBtn('a', i, at.a === i, 'Cites passage ' + (i + 1))).join('')}</span>`)}</div>`,
      'body:list-stack': (at, box) => `<div class="flex flex-col gap-2">${['a', 'b', 'c'].map(k => box('part:list', `<span class="flex gap-1 *:min-w-0">${[0, 1, 2].map(i => pickBtn(k, i, at[k] === i, 'Item ' + (i + 1))).join('')}</span>`)).join('')}</div>`,
      'body:app-split': (at, box) => `<div class="grid grid-cols-2 gap-2">${['a', 'b'].map(k => box('part:pane', `<span class="flex flex-col gap-2">${[0, 1].map(i => pickBtn(k, i, at[k] === i, 'Page ' + 'AB'[i])).join('')}${prose(3)}</span>`)).join('')}</div>`,
      'body:host': (at, box) => box('part:pane', `<span class="flex flex-col gap-2"><span class="font-semibold">Another page, whole</span>${prose(5)}</span>`),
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
            <div x-show="modelRows.length" role="group" aria-label="Figure" class="join mb-3">
              ${FIGS.map(([k, n, icon]) => `<button type="button" class="btn btn-sm join-item text-base" data-at="model-fig-${k}" @click="modelFigSet('${k}')" :aria-pressed="modelFig === '${k}'" :class="modelFig === '${k}' && 'btn-active'"><i class="ph ${icon}" aria-hidden="true"></i>${n}</button>`).join('')}
            </div>
            <template x-if="modelFig !== 'tree' && modelRows.length">
              <div class="@container text-base" data-model-figure @click="modelTap($event)">
                <!-- The panel stands beside the grid where there is room, else under
                     it, with the pick named at the foot of the screen till then. -->
                <div class="grid gap-5" :class="modelFig === 'grid' && '@5xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'">
                  <div class="min-w-0"><div x-html="modelFigure"></div>
                    <button type="button" x-show="modelFig === 'grid'" data-at="model-pick" @click.stop="$root.querySelector('[data-model-panel]')?.scrollIntoView({ block: 'start', behavior: 'smooth' })"
                            class="sticky bottom-2 z-10 mt-3 flex w-full cursor-pointer items-center gap-2 rounded-md border border-primary bg-base-100 px-3 py-2 text-left shadow @5xl:hidden">
                      <span class="min-w-0 flex-1" x-text="modelSays"></span><i class="ph ph-arrow-down" aria-hidden="true"></i></button></div>
                  <div class="min-w-0" x-html="modelPanel" data-at="model-panel"></div>
                </div>
              </div>
            </template>
            <div x-show="modelFig === 'tree' && modelRows.length" data-model-root data-at="model-strip"
                 x-effect="mapTab === 'model' && modelFig === 'tree' && modelRows.length && $nextTick(() => modelMount($el))">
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
      // The figure shown, held as &modelfig= unless it is the tree; the part of
      // the pattern picked, or frame:<code>, held as &modelpart=; and the item
      // picked in each region of the working page.
      modelFig: 'tree',
      modelPart: '',
      modelDo: { a: 0, b: 0, c: 0 },
      init(){ const q = new URLSearchParams(location.search); if (q.get('tab') === 'model') this.modelOpen({ term: q.get('term'), modelfig: q.get('modelfig'), modelpart: q.get('modelpart') }); },
      modelOpen({ term, modelfig, modelpart }){
        this.modelFig = FIGS.some(([k]) => k === modelfig) ? modelfig : 'tree';
        this.modelPart = modelpart || '';
        this.modelGo(term);
      },
      modelStamp(){ window.__app?.setMapCtx?.({ term: this.modelSel, modelfig: this.modelFig === 'tree' ? '' : this.modelFig, modelpart: this.modelFig === 'tree' ? '' : this.modelPart }); },
      // The pattern the two figures read: the one picked, else List and detail.
      get modelPattern(){ return MODEL_SETUPS[this.modelSel] ? this.modelSel : 'body:list-detail'; },
      modelFigSet(fig){
        // A part picked in the tree opens in the first pattern that has it.
        if (this.modelFig === 'tree' && fig !== 'tree') {
          const from = this.modelSel, has = PATTERNS.find(p => member(p, from));
          this.modelPart = has ? from : '';
          this.modelSel = MODEL_SETUPS[from] ? from : has || 'body:list-detail';
        }
        this.modelFig = fig;
        this.modelStamp();
      },
      modelPick(pattern, part = ''){
        if (pattern !== this.modelPattern) this.modelDo = { a: 0, b: 0, c: 0 };
        this.modelSel = pattern;
        this.modelPart = part;
        this.modelStamp();
      },
      // A tap in either figure or the panel: an item on the working page, a
      // pattern, a part, a cell (both), or a way to the pages.
      modelTap(e){
        const el = e.target.closest('[data-model-do], [data-model-cell], [data-model-pages], [data-model-fig]');
        if (!el) return;
        const d = el.dataset;
        if (d.modelDo) { const [slot, i] = d.modelDo.split(':'); this.modelDo = { ...this.modelDo, [slot]: +i }; }
        else if (d.modelFig) this.modelFigSet(d.modelFig);
        else if (d.modelPages != null) this.modelShowUnits(this.modelPattern, this.modelPart);
        else { const [pattern, part] = d.modelCell.split('|');
          // A row's own name keeps the pattern where it has the part.
          this.modelPick(pattern || (member(this.modelPattern, part.replace(/^frame:.*/, 'dim:frame')) ? this.modelPattern : PATTERNS.find(p => member(p, part))), part); }
      },
      // The pages of a pattern, and of those the ones with a frame control.
      modelPagesOf(pattern, control = ''){
        const codes = pattern === 'pattern:single' ? SINGLES : [pattern.slice(5)];
        const rows = [...new Set(codes.flatMap(c => this.modelUnits('body', c)))];
        return control ? rows.filter(u => u.frameList.some(x => x.split(':')[0] === control)) : rows;
      },
      // The pick in one line: a part or a control, its pattern and its pages.
      get modelSays(){
        if (!this.patReg) return '';
        const P = this.modelPattern, key = this.modelPart, c = key.startsWith('frame:') ? key.slice(6) : '';
        return (key ? this.modelLookup(key)?.name + ' in ' : '') + this.modelLookup(P)?.name + ': ' + (c ? this.modelPagesOf(P, c).length + ' of ' : '') + window.plural(this.modelPagesOf(P).length, 'page or tab', 'pages and tabs');
      },
      get modelControls(){ return (this.patReg?.codes || []).filter(c => c.axis === 'frame'); },
      get modelFigure(){ return !this.patReg ? '' : this.modelFig === 'page' ? this.modelPageHtml() : this.modelGridHtml(); },
      // The patterns to pick from, and the picked one as a page that works.
      modelPageHtml(){
        const S = modelSketches(), P = this.modelPattern, at = this.modelDo, name = k => this.modelLookup(k)?.name || '';
        const list = PATTERNS.map(k => `<button type="button" data-model-cell="${k}|" data-at="model-pattern-${k}" aria-pressed="${k === P}" class="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md border px-2 py-1 text-left ${k === P ? 'border-primary bg-primary/10 font-semibold' : 'border-base-content/20 hover:border-primary'}">`
          + `<span class="shrink-0 [&>svg]:h-auto [&>svg]:w-9 @2xl:[&>svg]:w-16">${modelPic(S, k)}</span><span class="min-w-0 flex-1 leading-tight">${esc(name(k))}</span><span class="tabular-nums font-normal text-base-content/60" aria-label="${this.modelPagesOf(k).length} pages and tabs">${this.modelPagesOf(k).length}</span></button>`).join('');
        const box = (key, inner) => { const kind = KIND[key] || 'unit', on = key === this.modelPart || (key === 'dim:frame' && this.modelPart.startsWith('frame:'));
          return `<div data-model-cell="${P}|${key}" data-model-region="${key}" class="flex min-w-0 cursor-pointer flex-col gap-2 rounded-md border-2 p-2 ${BOX[kind]} ${on ? 'ring-2 ring-primary' : ''}">`
            + `<button type="button" class="cursor-pointer self-start font-semibold ${INK[kind]}" aria-pressed="${on}">${esc(name(key))}${member(P, key)?.optional ? '?' : ''}</button>${inner}</div>`; };
        const total = this.modelPagesOf(P).length;
        const controls = this.modelControls.map(c => [c, this.modelPagesOf(P, c.code).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
        const frame = box('dim:frame', controls.length ? `<span class="flex flex-wrap gap-1">${controls.slice(0, 5).map(([c, n]) => `<button type="button" data-model-cell="${P}|frame:${c.code}" aria-pressed="${this.modelPart === 'frame:' + c.code}" class="flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 ${this.modelPart === 'frame:' + c.code ? 'border-primary bg-primary/10' : 'border-base-content/20 bg-base-100 hover:border-primary'}"><i class="ph ${esc(c.icon)}" aria-hidden="true"></i>${esc(c.name)}<span class="tabular-nums text-base-content/60">${n}/${total}</span></button>`).join('')}</span>` : '');
        const body = P === 'pattern:single'
          ? box('part:main', `<span class="flex flex-wrap gap-1">${SINGLES.map((c, i) => `<button type="button" data-model-do="a:${i}" aria-pressed="${at.a === i}" class="cursor-pointer rounded border px-2 py-0.5 ${at.a === i ? 'border-primary bg-primary/10 font-semibold' : 'border-base-content/20 bg-base-100 hover:border-primary'}">${esc(name('body:' + c))} <span class="tabular-nums font-normal text-base-content/60">${this.modelUnits('body', c).length}</span></button>`).join('')}</span><span class="block max-w-[17rem]">${modelPatternSvg('body:' + SINGLES[at.a], name)}</span>`)
          : MODEL_WORKS[P](at, box);
        return '<div class="grid gap-4 @2xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">'
          + `<div class="grid grid-cols-2 content-start gap-1.5 @2xl:grid-cols-1" role="group" aria-label="Pattern">${list}</div>`
          + `<div class="flex min-w-0 flex-col gap-3"><div class="flex flex-col gap-2 rounded-xl border-2 border-base-content/30 bg-base-100 p-2" data-diagram="map-model-page" data-at="model-page">${frame}${body}</div>${this.modelArranged(P)}</div></div>`;
      },
      modelArranged(P){
        return `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">${Object.entries(MODEL_SETUPS[P].arrange).map(([k, v]) => `<dt class="font-semibold">${esc(k[0].toUpperCase() + k.slice(1))}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
      },
      // The parts against the patterns: a filled dot is a part the pattern
      // needs, an open one a part it may have, two dots several of it. Under
      // them each control of the frame, with the pages of the pattern that have it.
      modelGridHtml(){
        const S = modelSketches(), P = this.modelPattern, sel = this.modelPart, name = k => this.modelLookup(k)?.name || '';
        const col = k => k === P ? ' bg-primary/10' : '';
        const cell = (k, key, inner, label) => `<td class="p-0 text-center${col(k)}">` + (inner ? `<button type="button" data-model-cell="${k}|${key}" aria-label="${esc(label)}" aria-pressed="${k === P && key === sel}" class="grid h-9 w-full cursor-pointer place-items-center rounded tabular-nums hover:bg-primary/20 ${k === P && key === sel ? 'ring-2 ring-inset ring-primary' : ''}">${inner}</button>` : '') + '</td>';
        const row = (key, label, cells) => `<tr class="border-t border-base-200"><th scope="row" class="p-0 text-left font-normal"><button type="button" data-model-cell="|${key}" class="min-h-9 w-full cursor-pointer pr-1 text-left leading-tight hover:text-primary ${key === sel ? 'font-semibold text-primary' : ''}">${esc(label)}</button></th>${cells}</tr>`;
        const dot = m => { const d = `<span class="size-3 rounded-full border-2 border-violet-600 ${m.optional ? '' : 'bg-violet-600'}"></span>`; return `<span class="flex gap-0.5">${d}${m.many ? d : ''}</span>`; };
        const head = (label, cells) => `<tr class="border-t-2 border-base-content/30"><th scope="row" class="pt-2 pb-1 text-left font-semibold">${label}</th>${cells}</tr>`;
        return `<div data-diagram="map-model-grid" data-at="model-grid"><table class="mt-1 w-full table-fixed border-collapse"><colgroup><col class="w-28 @2xl:w-48">${PATTERNS.map(() => '<col>').join('')}</colgroup><thead><tr><td></td>`
          + PATTERNS.map(k => `<th scope="col" class="p-0 align-bottom font-normal${col(k)}"><button type="button" data-model-cell="${k}|" aria-pressed="${k === P && !sel}" class="flex w-full cursor-pointer flex-col items-center justify-end gap-1 pt-1.5 pb-1 leading-tight hover:text-primary ${k === P ? 'font-semibold text-primary' : ''}">`
            + `<span class="rotate-180 [writing-mode:vertical-rl]">${esc(name(k))}</span><span class="[&>svg]:h-auto [&>svg]:w-7 @2xl:[&>svg]:w-14">${modelPic(S, k)}</span></button></th>`).join('') + '</tr></thead><tbody>'
          + ROWS.map(key => row(key, name(key), PATTERNS.map(k => { const m = member(k, key);
              return cell(k, key, m && dot(m), m && `${name(key)} in ${name(k)}: ${m.optional ? 'optional' : m.many ? 'two or more' : 'one'}`); }).join(''))).join('')
          + head('Pages and tabs', PATTERNS.map(k => `<td class="pt-2 pb-1 text-center font-semibold tabular-nums${col(k)}">${this.modelPagesOf(k).length}</td>`).join(''))
          + this.modelControls.map(c => row('frame:' + c.code, c.name, PATTERNS.map(k => { const n = this.modelPagesOf(k, c.code).length;
              return cell(k, 'frame:' + c.code, n && String(n), `${n} of ${this.modelPagesOf(k).length} ${name(k)} pages and tabs have ${c.name}`); }).join(''))).join('')
          + '</tbody></table>'
          + '<div class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-base-content/70">' + [[{}, 'one'], [{ many: true }, 'two or more'], [{ optional: true }, 'optional']].map(([m, w]) => `<span class="flex items-center gap-1.5">${dot(m)}${w}</span>`).join('') + '</div></div>';
      },
      // What is picked, in the pattern it is picked in: the part, what it holds
      // and the other patterns that have it; and the pages it stands on.
      get modelPanel(){
        if (!this.patReg || this.modelFig === 'tree') return '';
        const P = this.modelPattern, key = this.modelPart, name = k => this.modelLookup(k)?.name || '', soft = 'text-base-content/70';
        const control = key.startsWith('frame:') ? key.slice(6) : '';
        const t = this.modelLookup(control ? key : member(P, key) ? key : P), all = this.modelPagesOf(P), pages = this.modelPagesOf(P, control);
        const chip = (cell, label, on) => `<button type="button" class="${mapChip} ${mapChipOff} cursor-pointer !text-base !text-base-content${on ? ' ring-1 ring-primary' : ''}" data-model-cell="${esc(cell)}">${esc(label)}</button>`;
        const line = (head, body) => `<div class="flex flex-wrap items-center gap-1.5"><span class="${soft} mr-1">${head}</span>${body}</div>`;
        const others = control ? PATTERNS.filter(k => this.modelPagesOf(k, control).length) : t.key === P ? [] : PATTERNS.filter(k => member(k, key));
        const holds = (t.holds || []).map(([k, says]) => `<span><span class="font-semibold">${esc(name(bare(k)))}${k.endsWith('?') ? '?' : ''}</span> ${esc(says)}</span>`).join('<span aria-hidden="true">·</span>');
        const href = u => { const a = this.patAddr(u); return a.startsWith('?') ? a : u.repo === 'web-tools' && /^[\w./-]+\.html$/.test(a) ? '../' + a : ''; };
        const link = (u, inner, cls) => { const h = href(u); return h ? `<a href="${esc(h)}" class="${cls} hover:text-primary">${inner}</a>` : `<span class="${cls}">${inner}</span>`; };
        // Four pages with a shot first, those a link opens before the rest; the shot carries boxes on its frame and body.
        const kind = this.patShot === 'phone' ? 'phone' : 'desk', shot = pages.filter(u => this.patShotFile(u, kind)).sort((a, b) => !href(a) - !href(b)).slice(0, 4), rest = pages.filter(u => !shot.includes(u));
        return `<section class="flex scroll-mt-16 flex-col gap-3 border-t border-base-content/20 pt-4${this.modelFig === 'grid' ? ' @5xl:border-t-0 @5xl:pt-0' : ''}" data-model-panel="${esc(t.key)}">`
          + `<div class="flex flex-wrap items-center gap-2"><h2 class="text-lg font-semibold">${esc(t.name)}</h2>${t.key === P ? '' : `<span class="${soft}">in ${esc(name(P))}</span>`}${t.proposed ? '<span class="badge badge-outline badge-sm">proposed name</span>' : ''}`
          + (this.modelFig === 'grid' ? '<button type="button" class="btn btn-sm ml-auto text-base" data-model-fig="page"><i class="ph ph-layout" aria-hidden="true"></i>Draw the page</button>' : '') + '</div>'
          + `<p>${esc(t.gloss)}</p>` + (holds ? line('Holds', holds) : '')
          + (t.key === P ? line('Parts', MODEL_SETUPS[P].parts.map(k => chip(P + '|' + bare(k), name(bare(k)) + (k.endsWith('?') ? '?' : ''))).join('')) + (this.modelFig === 'grid' ? this.modelArranged(P) : '') : '')
          + (others.length ? line('In', others.map(k => chip(k + '|' + key, name(k), k === P)).join('')) : '')
          + `<div class="flex flex-wrap items-center gap-2"><h3 class="font-semibold">${control ? `${pages.length} of ${all.length} pages and tabs` : window.plural(all.length, 'page or tab', 'pages and tabs')}</h3>`
          + (pages.length && P !== 'pattern:single' ? '<button type="button" class="btn btn-ghost btn-sm text-base" data-model-pages>Show on the Pages tab<i class="ph ph-arrow-right" aria-hidden="true"></i></button>' : '') + '</div>'
          + (shot.length ? `<div class="grid grid-cols-2 gap-3${this.modelFig === 'grid' ? '' : ' @2xl:grid-cols-4'}">${shot.map(u => link(u, `<span class="relative block overflow-hidden rounded-md border border-base-content/20">${this.patImg(this.patShotFile(u, kind), 'block h-auto w-full')}${this.shotMarks(u, kind, { page: true })}</span><span class="mt-1 block leading-tight">${esc(u.label)}</span>`, 'block min-w-0')).join('')}</div>` : '')
          + (rest.length ? `<div class="flex flex-wrap gap-x-5 gap-y-1">${rest.slice(0, 24).map(u => link(u, esc(u.label), '')).join('')}${rest.length > 24 ? `<span class="${soft}">and ${rest.length - 24} more</span>` : ''}</div>` : '')
          + '</section>';
      },
      modelGo(term){
        const frame = /^frame:/.test(term || '');
        this.modelAt = frame ? term : '';
        this.modelSel = frame ? 'dim:frame' : MODEL_WAS[term] || term || '';
      },
      addressed(asked) {
        this.modelOpen(asked);
        if (this.modelFig === 'tree') this.$nextTick(() => this.modelMount(this.$root.querySelector('[data-model-root]')));
      },
      // The tree's terms in reading order, one card each.
      get modelRows(){
        if (!this.patReg) return [];
        return MODEL_NODES.map(n => n.key).filter(Boolean).map(k => this.modelLookup(k)).filter(Boolean);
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
      // The mouse on a term, in the tree, a card or a drawing, marks each other
      // place that term stands.
      modelLight(e){
        if (e && e.pointerType !== 'mouse') return;
        const key = el => el.dataset.row || el.dataset.modelGo, on = e?.target.closest?.('[data-row], [data-model-go]');
        for (const el of this.$root.querySelectorAll('[data-model-root] :is([data-row], [data-model-go])')) el.toggleAttribute('data-lit', !!on && key(el) === key(on));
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
        if (!full && this.modelAt) this.$nextTick(() => el.querySelector('[data-model-at]')?.scrollIntoView({ block: 'center' }));
      },
      // A term by key: a registry row's own name and meaning where it has one,
      // else the model's. Null until loadPatterns has the rows, or when no row
      // holds the key. A frame control, frame:<code>, is a term with no card.
      modelLookup(key){
        const R = this.patReg;
        if (!R || !key) return null;
        const [src, id] = key.split(':');
        if (src === 'level') return MODEL_LEVELS[id] ? { ...MODEL_LEVELS[id], key, kind: '', test: '' } : null;
        if (key === 'pattern:single') return { key, kind: 'Pattern', name: 'Single object', proposed: true, gloss: 'one object is the whole of the page, under its controls', test: '' };
        if (src === 'part') {
          const p = MODEL_PARTS[id] && { ...MODEL_PARTS[id], ...(MODEL_PARTS[id].proposed ? {} : (R.parts || []).find(r => r.part === id)) };
          return p?.name ? { ...p, key, kind: 'Part', test: '' } : null;
        }
        if (key === 'dim:frame') {
          const d = (R.dims || []).find(r => r.dimension === id);
          return d ? { key, kind: 'Eleven parts', name: d.name, gloss: d.holds, test: d.test } : null;
        }
        const c = (R.codes || []).find(r => r.axis === src && r.code === id);
        return c ? { key, kind: src !== 'body' ? '' : MODEL_SETUPS[key] ? 'Pattern' : COLLECTION.includes(id) ? 'Collection' : 'Simple object',
          name: c.name, gloss: c.gloss, test: c.test, icon: c.icon, axis: src, code: id } : null;
      },
      // The units coded with a code, by label.
      modelUnits(axis, code){
        return (this.patReg.rows || []).filter(u => window.Csv.list(u[axis]).some(x => x.split(':')[0] === code)).sort((a, b) => a.label.localeCompare(b.label));
      },
      // How many units a pattern or an object is the body of: Single object has
      // those of the eight objects, and Simple and Collection those of theirs.
      modelCount(key){
        const of = { 'pattern:single': [...SIMPLE, ...COLLECTION], 'level:simple': SIMPLE, 'level:collection': COLLECTION }[key] || [key.slice(5)];
        return of.reduce((n, c) => n + this.modelUnits('body', c).length, 0);
      },
      modelCard(t, full){
        const id = t.key.split(':')[1], find = k => this.modelLookup(k), soft = 'text-base-content/70';
        const pages = (c, n, label) => `<button type="button" class="btn btn-ghost btn-sm !text-[length:inherit] shrink-0 cursor-pointer tabular-nums hover:text-primary" data-model-units="${esc(c)}" aria-label="${esc(label)}">${n}<i class="ph ph-arrow-right" aria-hidden="true"></i></button>`;
        const chip = (key, n) => { const x = find(key); return x ? `<button type="button" class="${mapChip} ${mapChipOff} cursor-pointer !text-base-content !text-[length:inherit] data-lit:border-primary" data-model-go="${esc(key)}" data-at="model-code-${esc(key)}"><span>${esc(x.name)}</span>${n == null ? '' : `<span class="tabular-nums text-base-content/60">${n}</span>`}</button>` : ''; };
        const block = (head, body) => `<div class="flex min-w-0 flex-col gap-1.5"><h3 class="${soft}">${head}</h3>${body}</div>`;
        const chips = (head, keys, count) => block(head, `<div class="flex flex-wrap gap-1.5">${keys.map(k => chip(k, count ? this.modelCount(k) : null)).join('')}</div>`);
        // The members of a pattern or a part, an optional one with a ? after it.
        const members = (head, rows) => block(head, `<ul class="flex flex-col gap-1">${rows.map(([k, says]) => { const x = find(bare(k));
          return x ? `<li><button type="button" class="cursor-pointer rounded font-semibold hover:text-primary data-lit:text-primary" data-model-go="${esc(x.key)}">${esc(x.name)}${k.endsWith('?') ? '?' : ''}</button> ${esc(says ?? x.gloss)}</li>` : ''; }).join('')}</ul>`);
        const arranged = a => block('Arrangement', `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">${Object.entries(a).map(([k, v]) => `<dt class="font-semibold">${esc(k[0].toUpperCase() + k.slice(1))}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`);

        const setup = MODEL_SETUPS[t.key], drawn = modelPatternSvg(t.key, k => find(k)?.name || ''), about = [];
        if (setup) about.push(members('Parts', setup.parts.map(k => [k, (k === setup.many ? 'two or more; ' : '') + find(bare(k))?.gloss])));
        if (t.holds) about.push(members(t.key.startsWith('part:') ? 'Objects' : 'Items', t.holds));
        if (setup || t.arrange) about.push(arranged((setup || t).arrange));
        if (t.key === 'level:pattern') about.push(chips('Patterns, by pages and tabs coded', Object.keys(MODEL_SETUPS), true));
        if (t.key === 'level:part') about.push(chips('Parts', ['dim:frame', ...Object.keys(MODEL_PARTS).map(k => 'part:' + k)]));
        if (t.key === 'level:object') about.push(chips('Objects, by pages and tabs that hold one alone', ['level:simple', 'level:collection'], true));
        if (['level:simple', 'level:collection', 'pattern:single'].includes(t.key)) about.push(chips('Objects, by pages and tabs that hold one alone',
          (id === 'simple' ? SIMPLE : id === 'collection' ? COLLECTION : [...SIMPLE, ...COLLECTION]).map(c => 'body:' + c), true));
        if (t.kind.startsWith('Part')) about.push(chips('In these patterns', Object.keys(MODEL_SETUPS).filter(k => MODEL_SETUPS[k].parts.some(x => bare(x) === t.key))));
        // The frame's controls have no row in the tree, so its card says each in full.
        if (t.key === 'dim:frame') about.unshift(`<div><div class="flex justify-between ${soft}"><h3>Controls</h3><span>pages and tabs with it</span></div><ul class="flex flex-col">`
          + (this.patReg.codes || []).filter(c => c.axis === 'frame').map(c => { const key = 'frame:' + c.code, n = this.modelUnits('frame', c.code).length;
            return `<li class="flex items-start gap-3 border-t border-base-200 py-2${key === this.modelAt ? ' bg-primary/10" data-model-at="' : ''}" data-at="model-code-${esc(key)}">`
              + `<i class="ph ${esc(c.icon)} mt-1 text-lg text-base-content/60" aria-hidden="true"></i><div class="min-w-0 flex-1"><span class="font-semibold">${esc(c.name)}</span> ${esc(c.gloss)}${c.test ? `<div class="${soft}"><span class="font-medium">Test:</span> ${esc(c.test)}</div>` : ''}</div>`
              + (n ? pages(key, n, `Show ${window.plural(n, 'page')} with ${c.name} on the Pages tab`) : '<span class="btn btn-ghost btn-sm !text-[length:inherit] pointer-events-none shrink-0 tabular-nums">0<i class="ph ph-arrow-right invisible" aria-hidden="true"></i></span>') + '</li>'; }).join('') + '</ul></div>');
        const units = t.axis === 'body' ? this.modelUnits('body', t.code) : [], more = units.length - 24;
        return `<article class="@container flex flex-col gap-4 ${full ? 'text-xl leading-8' : 'text-base'}" data-model-card="${esc(t.key)}">`
          + (full ? `<h2 class="font-semibold" data-show-deck-title>${esc(t.name)}</h2>` : '')
          + (t.kind ? `<div class="flex flex-wrap items-center gap-2"><span class="badge badge-sm badge-ghost">${esc(t.kind)}</span>${t.proposed ? '<span class="badge badge-sm badge-outline">proposed name</span>' : ''}</div>` : '')
          + `<div><p>${esc(t.gloss)}</p>` + (t.test ? `<p class="mt-1 ${soft}"><span class="font-medium">Test:</span> ${esc(t.test)}</p>` : '') + '</div>'
          + (drawn ? '<div class="flex flex-col gap-4 @xl:flex-row @xl:items-start">' + `<div class="w-full max-w-[17rem] shrink-0" data-diagram="map-model-pattern">${drawn}</div>`
            + `<div class="flex min-w-0 flex-1 flex-col gap-4">${about.join('')}</div></div>` : about.join(''))
          + (t.axis ? `<div class="flex flex-col gap-1.5"><div class="flex flex-wrap items-center gap-2"><span class="${soft}">${esc(setup ? window.plural(units.length, 'page or tab coded with it', 'pages and tabs coded with it') : window.plural(units.length, 'page or tab holds this object alone', 'pages and tabs hold this object alone'))}</span>`
            + (units.length ? `<button type="button" class="btn btn-ghost btn-sm !text-[length:inherit] cursor-pointer hover:text-primary" data-model-units="${esc(t.key)}">Show on the Pages tab<i class="ph ph-arrow-right" aria-hidden="true"></i></button>` : '') + '</div>'
            + `<div class="flex flex-wrap gap-x-5 gap-y-1">${units.slice(0, 24).map(u => `<span>${esc(u.label)}</span>`).join('')}${more > 0 ? `<span class="text-base-content/60">and ${more} more</span>` : ''}</div></div>` : '')
          + '</article>';
      },
      // Opens the Pages tab filtered to a code, named <axis>:<code>.
      // A second key narrows it further, where its axis is one the tab filters by.
      modelShowUnits(...keys){
        const picks = keys.map(k => k.split(':')).filter(([axis]) => axis in this.patPick);
        if (!picks.length) return;
        this.patClear();
        for (const [axis, code] of picks) this.patPickSet(axis, code);
        this.setTab('units');
      },
    };
  });
}
if (window.Alpine?.data) registerMapModel();
else document.addEventListener('alpine:init', registerMapModel);
(window.__mapParts = window.__mapParts || {}).model = true;
