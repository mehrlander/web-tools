// kits/pdf.js: a PDF shown and searched in the browser (window.pdf).
//
//   window.pdf = {
//     firstLook, lookAt, flow, zoomControl, find, doc, glyphBoxes,
//     loadLibs, loadPdfjs, loadPdfLib, CDN, open, pick
//   }
//
// Show a document through `firstLook(src)`, or `lookAt(pdfjsDoc)` for one already
// open, and `flow()` for a scrolling column, with `zoomControl` beside it. `find`
// searches text items and is pure. `doc` slices and saves a file's pages:
// slice(src, start, end), download(bytes, name).
//
// TAKING A DOCUMENT APART IS ANOTHER FILE, kits/pdf-tables.js: its text items, the
// rules drawn on its pages, and the tables both give, with the projection an overlay
// is drawn through (`geom`, `stream`, `lattice`, `view`, `config`, `PdfDocument`).
// It joins this namespace. `open` and `pick` stand here until it is in, and load it
// at the first call, so a page that calls either has the rest once it answers; a
// page that uses a layer with no document of its own loads the file itself. A viewer
// should not call `open()`: it parses every page's text and operator list up front,
// which suits extraction and wastes a first page.
//
// COORDINATES. Everything is PDF user space: origin bottom-left, y increases
// UPWARD. Boxes are `{x1, y1, x2, y2}` with y1 the bottom edge and y2 the top,
// so `y1 < y2` always. Nothing here flips to screen space; do that at the
// render boundary.
//
// TWO LOADERS. pdf.js reads and pdf-lib writes, so they load apart:
// `loadPdfjs()` for reading, `loadPdfLib()` for everything under `doc`,
// `loadLibs()` for both.

(() => {

  const CDN = {
    pdfjs: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.4.120/build/pdf.min.js',
    worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.4.120/build/pdf.worker.min.js',
    pdfLib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  };

  const sum = a => a.reduce((s, v) => s + v, 0);

  // ==========================================================================
  // 1. find: text search over a page's items. Pure.
  // ==========================================================================
  //
  // "Ctrl+F for a PDF drawn to a canvas." The reading column rasterises each
  // page, so there is no DOM text for the browser's own find to reach; the
  // text is in the `items` this kit already extracts. This layer is the search
  // half: given items and a query it returns hits, each a page and the
  // rectangles (in PDF user space) the match occupies, so a host can lay a
  // highlight over the canvas exactly where `flow` draws the mark below.
  //
  // It is the general form of the appendix locator that budget-drs carries:
  // that one searches a fixed set of checklist lines and this one searches
  // whatever a reader types, but both fold typographic marks to ASCII, join
  // pdf.js's split text items with a single space, and merge the covered boxes
  // into one rectangle per printed line. The normalizations are layout, not
  // language: they change how a line is SET, never a word in it.

  // The marks pdf.js and a transcriber spell differently but a reader reads the
  // same. Case is folded too, since find is case-insensitive by default.
  const FIND_FOLD = { '’': "'", '‘': "'", '“': '"', '”': '"',
                      '–': '-', '—': '-', '−': '-', ' ': ' ' };
  const foldChar = (c) => FIND_FOLD[c] || c;

  // Normalize a query: fold marks, collapse whitespace, drop the ends, and
  // lower-case unless the caller asked to keep it. No position tracking, since
  // a needle has no page to point back to.
  const normalizeQuery = (text, caseSensitive) => {
    let out = '', prevSpace = true;
    for (const raw of String(text)) {
      const c = foldChar(raw);
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        if (!prevSpace) { out += ' '; prevSpace = true; }
      } else { out += caseSensitive ? c : c.toLowerCase(); prevSpace = false; }
    }
    return out.replace(/ $/, '');
  };

  // Flatten one page's items into a single searchable string, carrying a map
  // from every output character back to the item and glyph it came from. The
  // map is what turns a string offset into a place on the page: without it a
  // match is an index into text that has no coordinates. A space is inserted
  // between two items so words pdf.js split across items still read as words;
  // the narrow cost is a word pdf.js split mid-token, which then carries a
  // space the reader does not see and a search for the joined form misses.
  const flattenItems = (items, caseSensitive) => {
    let s = '', prevSpace = true;
    const map = [];
    const push = (c, item, glyph) => {
      if (c === ' ') { if (prevSpace) return; prevSpace = true; }
      else prevSpace = false;
      s += c;
      for (let k = 0; k < c.length; k++) map.push({ item, glyph });   // one per string offset
    };
    items.forEach((it, ii) => {
      const str = it.str || '';
      const glyphs = it.glyphs && it.glyphs.length === [...str].length ? it.glyphs : null;
      let gi = 0;
      for (const raw of str) {
        const f = foldChar(raw);
        const c = (f === '\t' || f === '\n' || f === '\r') ? ' '
                : caseSensitive ? f : f.toLowerCase();
        push(c, ii, glyphs ? gi : -1);
        gi++;
      }
      // A space between items, except where the run ends on a hyphen: that is a
      // word carrying onto the next line, and a space there would break it.
      if (ii < items.length - 1 && s.slice(-1) !== '-') push(' ', ii, -1);
    });
    return { text: s, map };
  };

  // The x-extent of one matched character, from its glyph box when the item
  // carries per-glyph positions, and otherwise the whole item.
  const glyphSpan = (it, glyphIndex) => {
    if (glyphIndex >= 0 && it.glyphs && it.glyphs[glyphIndex]) {
      const g = it.glyphs[glyphIndex];
      return { x1: g.x1, x2: g.x2 };
    }
    return { x1: it.x1, x2: it.x2 };
  };

  // Merge the boxes a match covers into one rectangle per printed line. Items
  // sharing a baseline (within tol) are one line; a wrapped continuation is
  // another. Boxes are PDF user space: x/y is the lower-left, y up.
  const mergeBoxesByLine = (boxes, tol = 2) => {
    const lines = [];
    boxes.forEach((b) => {
      const hit = lines.find((l) => Math.abs(l.y - b.y) <= tol);
      if (!hit) { lines.push({ x: b.x, y: b.y, w: b.w, h: b.h }); return; }
      const right = Math.max(hit.x + hit.w, b.x + b.w);
      hit.x = Math.min(hit.x, b.x);
      hit.w = right - hit.x;
      hit.h = Math.max(hit.h, b.h);
    });
    return lines.sort((a, b) => b.y - a.y);
  };

  // The rectangles one match [from, to) occupies, keyed by the covering items.
  // A character contributes its glyph span in x and its item's band in y; the
  // per-item spans are unioned, then merged per line.
  const rectsForRange = (items, map, from, to) => {
    const perItem = new Map();
    for (let i = from; i < to; i++) {
      const m = map[i];
      if (!m || m.item == null) continue;
      const it = items[m.item];
      if (!it) continue;
      const span = glyphSpan(it, m.glyph);
      const cur = perItem.get(m.item);
      if (!cur) perItem.set(m.item, { x1: span.x1, x2: span.x2, y1: it.y1, y2: it.y2 });
      else { cur.x1 = Math.min(cur.x1, span.x1); cur.x2 = Math.max(cur.x2, span.x2); }
    }
    const boxes = [...perItem.values()].map((b) => ({ x: b.x1, y: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1 }));
    return mergeBoxesByLine(boxes);
  };

  // Search a run of items (any number of pages) for a query. Returns every
  // occurrence in reading order: page first, then top-to-bottom, left-to-right.
  // Each hit carries the page, its ordinal among all hits, the merged
  // rectangles, and a short snippet for a results list. `limit` caps a runaway
  // query (a single letter across a long document) rather than hanging, and
  // `capped` says it did.
  const search = (items, query, opts = {}) => {
    const caseSensitive = !!opts.caseSensitive;
    const limit = opts.limit ?? 2000;
    const needle = normalizeQuery(query, caseSensitive);
    if (!needle) return { query: '', count: 0, hits: [] };
    const byPage = new Map();
    for (const it of items) {
      const p = it.page ?? 1;
      if (!byPage.has(p)) byPage.set(p, []);
      byPage.get(p).push(it);
    }
    const hits = [];
    for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
      const pageItems = byPage.get(page);
      const flat = flattenItems(pageItems, caseSensitive);
      let at = flat.text.indexOf(needle);
      while (at >= 0) {
        const rects = rectsForRange(pageItems, flat.map, at, at + needle.length);
        if (rects.length) {
          const s = Math.max(0, at - 12), e = Math.min(flat.text.length, at + needle.length + 12);
          hits.push({ page, rects, snippet: flat.text.slice(s, e).trim() });
        }
        if (hits.length >= limit) return { ...finish(hits, needle), capped: true };
        at = flat.text.indexOf(needle, at + needle.length);
      }
    }
    return finish(hits, needle);
  };
  const finish = (hits, needle) => {
    // Ordinals run low page to high (the grouping above sorted them), then in
    // the order the matches were found, which is the items' document order and
    // so the reading order for ordinary text.
    hits.forEach((h, i) => { h.ordinal = i; });
    return { query: needle, count: hits.length, hits };
  };

  const find = { search, normalizeQuery, flattenItems, rectsForRange, foldChar };

  // ==========================================================================
  // 2. The libraries, and what both files take from them.
  // ==========================================================================

  // TWO LOADERS, because the two libraries answer to different callers and one
  // of them is much the larger. pdf.js READS a document (parse, text, operator
  // lists, render); pdf-lib WRITES one (slice, merge), and nothing under `doc`
  // is reachable without asking for it by name. A viewer showing page 1 of a
  // report was paying for the editor anyway, roughly a megabyte it would never
  // call, on a phone, before the first pixel. So `loadPdfjs` is the reading
  // half and `loadPdfLib` the writing half; `loadLibs` still means both and is
  // still what a caller reaches for when unsure.
  // A load that fails is forgotten, so the next document asks again.
  const kept = (load) => {
    let ready = null;
    return () => ready ??= load().catch(e => { ready = null; throw e; });
  };
  const loadPdfjs = kept(async () => {
    if (!window.pdfjsLib) await window.loadAsset(CDN.pdfjs);
    // Only claim the worker if nobody else has. A page that brought its own
    // pdf.js has already pointed this at a matching worker, and overwriting it
    // with this kit's pinned URL mixes two builds: the failure surfaces as
    // "Setting up fake worker failed", which names neither cause.
    const opts = window.pdfjsLib.GlobalWorkerOptions;
    if (!opts.workerSrc) opts.workerSrc = CDN.worker;
  });

  const loadPdfLib = kept(async () => {
    if (!window.PDFLib) await window.loadAsset(CDN.pdfLib);
  });

  const loadLibs = async () => { await Promise.all([loadPdfjs(), loadPdfLib()]); };

  // Distribute an item's known total width across its characters.
  //
  // 'uniform' divides evenly. It is wrong for any proportional font (an "i"
  // gets the width of a "W").
  //
  // 'canvas' measures each character with the browser's own text engine using
  // the item's resolved fontFamily, then scales the whole run so the advances
  // still sum to the width pdf.js reported. Font substitution therefore shifts
  // the proportions a little but cannot shift the total, which is the error
  // that actually moved glyph boxes off their ink.
  const advances = (str, width, fontFamily, mode) => {
    const chars = [...str];
    if (!chars.length) return [];
    if (mode !== 'canvas' || typeof document === 'undefined') {
      return chars.map(() => width / chars.length);
    }
    const ctx = (advances._ctx ??= document.createElement('canvas').getContext('2d'));
    ctx.font = `10px ${fontFamily || 'sans-serif'}`;
    const raw = chars.map(c => ctx.measureText(c).width);
    const total = sum(raw);
    return total > 0 ? raw.map(w => (w / total) * width) : chars.map(() => width / chars.length);
  };

  // A run's characters as boxes along the line, from its start and full width.
  const glyphBoxes = (str, x, width, fontFamily, mode) => {
    const widths = advances(str, width, fontFamily, mode);
    let run = x;
    return [...str].map((char, i) => ({ char, x1: run, x2: run += widths[i] }));
  };

  // ==========================================================================
  // 3. firstLook: draw a page, and nothing else. pdf.js only.
  // ==========================================================================

  // The READING half, for a surface that wants to show a document rather than
  // take one apart. `open()` is the wrong entry point for that: it parses every
  // page's text content and operator list up front, which is exactly right
  // before a table read and wasted before a first page.
  //
  // It exists as a kit function because three surfaces now want the same
  // fifteen lines: the viewer's pdf mode, the file-review card's presentation
  // pane, and anything that follows. The device-pixel oversample and the 2x
  // ceiling are part of the answer rather than each caller's business, since
  // getting either wrong is invisible until someone reads 9pt type on a phone.
  // Wrap a pdf.js document that is ALREADY OPEN. `firstLook` is the common
  // case, bytes in and a reader out, but a host that already holds a document
  // (because it also searches the text, or locates a paragraph on a page) must
  // not be made to open a second copy of it: a pdf.js document is a worker plus
  // the bytes, and a second one of a 98-page manual is a real cost paid for
  // nothing. Both entry points return the same reader, so `flow` and every
  // other caller cannot tell which was used.
  const lookAt = (doc) => {
    // Text is pulled per page only when something asks (find, below), and kept,
    // so a 200-page document costs nothing to open and is parsed once even if
    // the reader searches it twice. This is the whole reason find rides on
    // `lookAt` rather than on `open`: the reading column never wanted the text.
    const textCache = new Map();
    return {
      pages: doc.numPages,
      async size(n) {
        const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
        return { width: vp.width, height: vp.height, ratio: vp.height / vp.width };
      },
      // The viewport at a display scale, so a caller converting a PDF-space box
      // to canvas pixels carries the page's own rotation instead of assuming
      // none. `flow` uses it to place a find highlight.
      async viewport(n, scale = 1) {
        return (await doc.getPage(n)).getViewport({ scale });
      },
      // One page's text as the search layer's item shape: a box in PDF user
      // space (lower-left origin, y up) plus per-glyph x. The glyph widths come
      // from `advances`, the same canvas measurement `open()` uses, so a match
      // in the middle of a run is boxed tight to its own characters rather than
      // to an even slice of the run. This is exact for ordinary text and the
      // reason a body-line match lands on the word; it is approximate where a
      // run's pen advance carries spacing its characters do not (a heading whose
      // separators are drawn as separate items, say), since getTextContent hands
      // over the characters and the run width but not pdf.js's own glyph
      // positions, so the interior distribution is reconstructed rather than read.
      async items(n) {
        if (textCache.has(n)) return textCache.get(n);
        const content = await (await doc.getPage(n)).getTextContent();
        const styles = content.styles || {};
        const items = content.items.filter(it => it.str !== undefined).map((it) => {
          const x1 = it.transform[4], base = it.transform[5], w = it.width, h = it.height;
          const glyphs = glyphBoxes(it.str, x1, w, styles[it.fontName]?.fontFamily, 'canvas');
          return { page: n, str: it.str, x1, x2: x1 + w, y1: base, y2: base + h, base, w, h, glyphs };
        });
        textCache.set(n, items);
        return items;
      },
      // Search the whole document, parsing text lazily. Async because the text
      // may not be in hand yet; the result is the pure `find.search` shape.
      async find(query, o) {
        const all = [];
        for (let n = 1; n <= doc.numPages; n++) all.push(...await this.items(n));
        return find.search(all, query, o);
      },
      async draw(n, canvas, { width, max = 2 } = {}) {
        const pg = await doc.getPage(n);
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        const unit = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: Math.min(max, Math.max(1, width) / unit.width) * dpr });
        canvas.width = vp.width;
        canvas.height = vp.height;
        const css = Math.round(vp.width / dpr);
        canvas.style.width = css + 'px';
        await pg.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        return css;
      },
      destroy() {
        textCache.clear();
        return doc && typeof doc.destroy === 'function' ? doc.destroy() : undefined;
      },
    };
  };

  const firstLook = async (src) => {
    await loadPdfjs();
    const bytes = asBytes(src) ?? src;
    // slice(): pdf.js transfers the buffer to its worker, and a caller that
    // holds these bytes for anything else would find them detached.
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    return lookAt(doc);
  };

  // ==========================================================================
  // 3b. flow: a PDF as a CONTINUOUS COLUMN, which is the reading model itself.
  // ==========================================================================
  //
  // Pages run down the screen the way any long document does, with zoom, a
  // lazy render window, and reserved page-shaped holes so the scrollbar never
  // lies. It lives here rather than inside one component because it is not
  // chrome: it is the answer to "what does a gesture mean over a PDF", and the
  // estate now has more than one surface asking. `firstLook.draw` was moved
  // here for exactly this reason once a third caller appeared, and the reading
  // model is the larger version of the same argument.
  //
  // What it deliberately does NOT own: the pager pill, the page-jump list, and
  // any link out to another tool. Those are chrome, they differ per surface,
  // and they are driven from the outside through `onPage`. A host that wants
  // none of them passes none.
  //
  //   const mount = await pdf.flow(look, hostEl, {
  //     start,                 // 0-based page to open on
  //     alive: () => …,        // false once the host has moved on; every await checks it
  //     onPage: (i) => …,      // the reader is now on page i (0-based)
  //     onScroll: () => …,     // any scroll, for chrome that fades
  //     onPaint: (n, slot, g) => …,   // page n landed in `slot`; g.scale converts points to CSS px
  //     onZoom: (z, s) => …,   // 1 is fit-to-width; s is { fit, percent }
  //   });
  //
  // The handle: { count, scroller, active(), go(n), built(), relayout(),
  // zoom(), setZoom(z, ax, ay), percent(), setPercent(p, ax, ay), fit(),
  // fitted(), repaint(n), find(hits, active), findGo(k), findClear(),
  // findCount(), activeFind(), destroy() }. `pdf.zoomControl(handle)` is the matching chrome.
  const flow = async (look, host, opts = {}) => {
    const pages = look.pages;
    const alive = opts.alive || (() => true);
    // Inverted rather than passed through, because every call site inside is
    // asking "has the host moved on while I was awaiting something", and a
    // negative reads better at the point of use than a negated positive.
    const dead = () => !alive();
    const announce = opts.onPage || (() => {});
    const wake = opts.onScroll || (() => {});
    const onPaint = opts.onPaint || (() => {});
    const onZoom = opts.onZoom || (() => {});
    // Every page's SHAPE, which is not its rendering. The continuous flow
    // has to reserve a page's height before drawing it, or the scrollbar
    // grows under the reader's thumb as pages resolve. Page 1 is asked
    // for up front and its ratio is assumed for the rest, then the real
    // answers arrive in the background and correct any page that differs.
    // The assumption is right far more often than not, because a PDF
    // usually inherits one MediaBox for the whole document: all eight
    // documents of the DRS 2019-21 R1 submittal that this was built
    // against are internally uniform, and none is landscape.
    // The oversample ceiling `firstLook.draw` applies, named here because
    // the reservation has to agree with it. `draw` fits a page to the
    // width it is given but never magnifies past `max` times the page's
    // own point size, so a small page on a wide bench comes back
    // NARROWER than its pane. Reserving the pane's width for it would
    // leave every slot a couple of hundred pixels too tall, which is the
    // scrollbar lying in the other direction.
    const MAX_SCALE = 2;
    const first = await look.size(1);
    if (dead()) return;
    const ratios = new Array(pages).fill(first.ratio);
    const units = new Array(pages).fill(first.width);

    // What is mounted right now, and where the reader is in it. `at`
    // outlives a flow swap: switching how you read a document must not
    // move you to a different page of it.
    let mount = null, at = 0;

    // ── the continuous flow ────────────────────────────────────────────
    const buildScroll = (start) => {
      const box = document.createElement('div');
      // `overscroll-y-contain` for the reason the deck's track carries
      // its x twin: this scroller sits inside the page's own scrolling
      // context and must not hand the gesture upward at its ends.
      // `overflow-x-hidden` is the honest half of the whole change: this
      // element does not scroll sideways, so a sideways gesture over it
      // belongs to whatever encloses it.
      // NO `scroll-smooth` on the box. `scroll-behavior: smooth` applies
      // to a plain `scrollTop =` too, not only to `scrollTo`, so the
      // class would animate the two places that must land instantly:
      // the opening seek, and the re-anchor after a relayout. `go()`
      // asks for smooth by argument, where it is wanted.
      box.className = 'viewer-pdf-flow absolute inset-0 overflow-y-auto overflow-x-hidden '
                    + 'overscroll-y-contain';
      // Both single-finger pans stay native (the y to this scroller, the
      // x to the deck behind it, since this element does not scroll
      // sideways at fit width), and the browser's OWN pinch is switched
      // off so a two-finger gesture reaches the pointer handlers below.
      // Without this the pinch zooms the whole page instead of the
      // document, which is the browser doing exactly what it is for and
      // not at all what a reader means by zooming a PDF.
      box.style.touchAction = 'pan-x pan-y';
      const slots = [], offsets = new Array(pages).fill(0);
      for (let i = 0; i < pages; i++) {
        const slot = document.createElement('div');
        // A slot is a PAGE-SHAPED HOLE whether or not anything has been
        // drawn into it. `bg-base-100` so an unrendered page reads as
        // blank paper rather than as a gap, `overflow-hidden` so a
        // canvas rounded a pixel wider than its reservation cannot push
        // the column sideways.
        // No `mx-auto`. An auto margin centers a box that FITS and clips
      // the left edge of one that does not, so the moment a zoomed page
      // is wider than the pane its first inch becomes unreachable. The
      // margins are computed below instead, where the widths already are.
      slot.className = 'viewer-pdf-slot relative overflow-hidden bg-base-100 shadow-sm';
        slot.dataset.page = String(i + 1);
        slots.push(slot);
        box.append(slot);
      }
      host.append(box);

      const gap = 8;
      let pane = 0;
      // ZOOM, where 1 is fit-to-width and the whole column is a pure
      // scale of it. The floor is below 1 because a tall page on a phone
      // runs off the bottom at fit width and seeing the whole of it is a
      // real thing to want. The ceiling is 4 because the raster is
      // `pane * z * devicePixelRatio` on a side: at a 1200px pane and a
      // 2x display that is 9,600 by roughly 12,400, which Chromium draws,
      // and doubling it again is where a canvas starts failing silently.
      let z = 1;
      const MINZ = 0.5, MAXZ = 4;
      // TWO MODES, because a zoom level means one of two things to a reader.
      // FIT (`fixed === null`) is responsive: z stays 1 and the page tracks
      // the pane as it resizes. A SET PERCENT is of the page's actual size, in
      // PDF points at 96/72 CSS px each, which is what a browser's PDF viewer
      // means by 100%; it stays put when the pane resizes, so z is derived
      // from it. Any pinch or wheel zoom lands in the second mode. The percent
      // is measured on the page the reader is on, since pages can differ in
      // width.
      const PT = 96 / 72;
      let fixed = null;
      const pctAt = (zz, i) => 100 * zz * baseW(i) / ((units[i] || 1) * PT);
      // The bounds stay 0.5 and 4 times fit, widened just enough that 50%
      // and 200% of actual size are always reachable: a wide pane fits a
      // page at up to 150%, and a phone at under 50%. 200% of a letter page
      // is a raster no larger than 4 times fit on a 408px pane already is.
      const lo = () => Math.min(MINZ, 50 / pctAt(1, at));
      const hi = () => Math.max(MAXZ, 200 / pctAt(1, at));
      const zFor = (p) => Math.max(lo(), Math.min(hi(), p / pctAt(1, at)));
      // Whether the horizontal axis belongs to this document or to the
      // deck behind it, which is the one thing zoom changes about what a
      // gesture MEANS. At fit width it belongs to the deck, and that is
      // the whole reason the flow declares `overflow-x-hidden`. Zoomed
      // in, a sideways drag is panning the page and must not slide to the
      // next document, so the axis is taken here and contained.
      //
      // It is also taken for the duration of a pinch, whatever the zoom.
      // Two fingers landing at fit width would otherwise put a horizontal
      // component of the gesture straight through to the deck, and the
      // reader would arrive at the next document holding a pinch.
      let pinching = false;
      const ownX = () => {
        const wide = z > 1 || pinching;
        box.classList.toggle('overflow-x-hidden', !wide);
        box.classList.toggle('overflow-x-auto', wide);
        box.classList.toggle('overscroll-x-contain', wide);
      };
      // What page `i` is at fit width, which is the pane until the
      // oversample ceiling bites, and what it is actually DRAWN at, which
      // is that times the zoom. Both the slot and the `draw` call read
      // the second one, so the hole and the page that lands in it are the
      // same size by construction rather than by coincidence.
      const baseW = (i) => Math.min(pane, units[i] * MAX_SCALE);
      const drawnW = (i) => Math.round(z * baseW(i));
      // Writes first, then reads: setting every height and then asking
      // every offsetTop costs one reflow, where interleaving them costs
      // `pages` of them. The offsets are READ rather than accumulated
      // because a measured position cannot drift away from the layout
      // the way a running total can.
      const layout = () => {
        pane = Math.max(160, box.clientWidth);
        // The GAP SCALES TOO, and that is not a cosmetic choice. It is
        // what makes every offset exactly `z` times its fit-width value,
        // which is the only reason the zoom anchor below is arithmetic
        // rather than an approximation: a fixed gap would leave the
        // column a little shorter than `z` times its own height, and the
        // point under the fingers would creep further away on every page.
        const pad = Math.round(gap * z);
        for (let i = 0; i < pages; i++) {
          const w = drawnW(i);
          const side = Math.max(0, Math.round((pane - w) / 2));
          slots[i].style.width = w + 'px';
          slots[i].style.height = Math.round(w * ratios[i]) + 'px';
          slots[i].style.marginLeft = side + 'px';
          slots[i].style.marginRight = side + 'px';
          slots[i].style.marginBottom = (i === pages - 1 ? 0 : pad) + 'px';
        }
        for (let i = 0; i < pages; i++) offsets[i] = slots[i].offsetTop;
      };

      // Which page the reader is ON, in a flow where two of them can be
      // on screen at once. A third of the way down the pane, so a page
      // claims the pager once it holds most of what is being looked at
      // rather than the instant its top edge appears.
      const activeAt = () => {
        const y = box.scrollTop + box.clientHeight * 0.35;
        let n = 0;
        for (let i = 0; i < pages; i++) { if (offsets[i] <= y) n = i; else break; }
        return n;
      };

      // One token per slot. A relayout invalidates every in-flight
      // render, because a canvas that resolves at the old width would
      // paint a page the wrong size into a slot already resized for the
      // new one.
      const token = new Array(pages).fill(0), failures = new Array(pages).fill(0);
      const paint = (i) => {
        const slot = slots[i];
        // Keyed on the DRAWN width rather than the pane, because the pane
        // no longer determines it: at 200% the pane is unchanged and every
        // canvas on screen is wrong.
        const w = drawnW(i);
        if (slot.firstChild && slot.dataset.at === String(w)) return;
        const mine = ++token[i];
        slot.dataset.at = String(w);
        const canvas = document.createElement('canvas');
        canvas.className = 'viewer-pdf-page block';
        canvas.dataset.page = String(i + 1);
        slot.replaceChildren(canvas);
        (async () => {
          try {
            if (dead() || !canvas.isConnected || token[i] !== mine) return;
            // `width` is already the final answer, so `max` only has to
            // stay out of its way: raising the ceiling with the zoom is
            // what lets a small page actually get bigger instead of
            // stopping at twice its own point size.
            const css = await look.draw(i + 1, canvas, { width: w, max: MAX_SCALE * z });
            if (dead() || !canvas.isConnected || token[i] !== mine) return;
            // THE OVERLAY HOOK, and the reason this belongs in the kit rather than
            // in one component. A host that knows something about a page (a search
            // hit, a crosswalk row, a paragraph to highlight) can only draw it once
            // the page has landed, and only if it is told the page's SCALE: every
            // coordinate a PDF carries is in points and everything on screen is in
            // CSS pixels. `scale` is that conversion. The slot is already
            // positioned, so a host appends absolutely-positioned marks to it and
            // nothing else about the column has to know they exist.
            onPaint(i + 1, slot, { css: css || w, unit: units[i], scale: (css || w) / units[i], zoom: z });
            // The find marks are the flow's own overlay, so it redraws them
            // here rather than leaning on the host's onPaint the way a
            // crosswalk highlight does.
            if (findHits.length) drawFind(i);
          } catch (e) {
            // One page failing is not the document failing. The next scroll
            // tries it once more, and then the page says so.
            if (dead() || token[i] !== mine) return;
            window.__note?.(e, { where: 'kits/pdf.js', why: `Page ${i + 1} did not draw` });
            if (++failures[i] < 2) return drop(i);
            canvas.className = '';
            canvas.replaceWith(`Page ${i + 1} did not draw.`);
          }
        })();
      };
      const drop = (i) => {
        if (!slots[i].firstChild) return;
        token[i]++;
        delete slots[i].dataset.at;
        slots[i].replaceChildren();
      };

      // ── find highlights ────────────────────────────────────────────────
      //
      // Search is not the flow's job (the pure `find` layer above, or a host
      // that already holds the document, produces the hits); placing them is,
      // because only the flow knows a page's slot, its scale, and when it lands.
      // A host hands hits in through `find()` and the marks track paint, zoom
      // and relayout without the host recomputing anything. This is the payoff
      // the `repaint` note foretold: a highlight the reader can move through
      // without the column re-rasterising to carry it.
      let findHits = [], findActive = -1;
      const scaleOf = (i) => drawnW(i) / (units[i] || 1);
      // THE PALETTE IS kits/land.js's, copied, and node/test/land-parity.test.mjs
      // holds the copy to the original in both directions: this kit loads no
      // other. color-mix against --color-warning follows the theme, dark mode
      // included.
      const HL = 'position:absolute;pointer-events:none;border-radius:2px;mix-blend-mode:multiply;';
      const tint = (pct) => `color-mix(in oklab, var(--color-warning) ${pct}%, transparent)`;
      const drawFind = async (i) => {
        const slot = slots[i];
        if (!slot) return;
        slot.querySelectorAll('.viewer-pdf-find').forEach(el => el.remove());
        // Only over a page that has actually drawn: an unpainted hole gets its
        // marks when `paint` lands it and calls back here. So no hits, or a
        // blank slot, is nothing to do.
        if (!findHits.length || !slot.firstChild) return;
        const onPage = findHits.filter(h => h.page === i + 1);
        if (!onPage.length) return;
        const scale = scaleOf(i);
        let vp;
        try { vp = await look.viewport(i + 1, scale); } catch { return; }
        // The slot may have been dropped or re-scaled while the viewport was in
        // flight; a mark drawn now would sit at the wrong size on the wrong page.
        if (dead() || !slot.isConnected || Math.abs(scaleOf(i) - scale) > 0.001) return;
        slot.querySelectorAll('.viewer-pdf-find').forEach(el => el.remove());
        for (const hit of onPage) {
          const active = hit.ordinal === findActive;
          for (const r of hit.rects) {
            const a = vp.convertToViewportPoint(r.x, r.y);
            const b = vp.convertToViewportPoint(r.x + r.w, r.y + r.h);
            const mark = document.createElement('div');
            mark.className = 'viewer-pdf-find';
            // The ring stays on the current hit and does the work the hue used
            // to: at the size of a word on a page, an outline separates "this
            // one" from "one of these" more reliably than a stronger fill.
            mark.style.cssText = HL + (active
              ? `background:${tint(45)};box-shadow:0 0 0 1px ${tint(80)};`
              : `background:${tint(25)};`);
            // The box runs from the baseline up, so a descender falls below it;
            // the vertical pad covers it the way the appendix mark does, and the
            // horizontal pad stays tight so the highlight reads as the word.
            mark.style.left = (Math.min(a[0], b[0]) - 1) + 'px';
            mark.style.top = (Math.min(a[1], b[1]) - 1) + 'px';
            mark.style.width = (Math.abs(b[0] - a[0]) + 2) + 'px';
            mark.style.height = (Math.abs(b[1] - a[1]) + 5) + 'px';
            if (active) mark.dataset.findActive = '1';
            slot.appendChild(mark);
          }
        }
      };
      const redrawFind = () => { for (let i = 0; i < pages; i++) if (slots[i].firstChild) drawFind(i); };

      // The lazy window, in PIXELS rather than in a count of pages, and
      // that is deliberate. `keep: 2` is the right shape for a deck whose
      // slides are each exactly one pane tall; here a page can be half
      // the pane on a phone or twice it on a wide bench, so how many
      // pages are worth holding is a question about geometry. Rasterizing
      // a 200-page submittal is what this exists to avoid.
      const ensure = () => {
        // A hidden tab gives every slot offset and height zero. Treating
        // that as a one-pixel viewport paints the entire document at once.
        const h = box.clientHeight;
        if (!h || !box.clientWidth) { last = 0; return; }
        // On the way to a page, the window is the page's own: drawing each one
        // the scroll passes is the cost the window exists to avoid. Nothing is
        // dropped until it arrives, so what is leaving the screen stays drawn.
        const top = seek === null ? box.scrollTop : seekTo;
        const near = [top - h * 0.5, top + h * 1.5];
        const far = [top - h * 2, top + h * 3];
        for (let i = 0; i < pages; i++) {
          const a = offsets[i], b = a + slots[i].offsetHeight;
          if (b >= near[0] && a <= near[1]) paint(i);
          else if (seek === null && (b < far[0] || a > far[1])) drop(i);
        }
      };

      // A SEEK IN FLIGHT OWNS THE PAGE NUMBER. `go()` scrolls smoothly,
      // which takes frames, and every one of those frames is a scroll
      // event passing over the pages in between. Letting the listener
      // read position on them walks the pager backwards from the page
      // the reader just asked for, all the way down to wherever they
      // were, before arriving. So the target is pinned until the scroll
      // lands on it, and the frames along the way only paint.
      //
      // Three ways out, because a smooth scroll has no completion event:
      // it arrives (within a few pixels of rounding), the reader takes
      // over with a thumb or a wheel, or it is simply taking too long and
      // reading the real position is better than pinning a stale one.
      let seek = null, seekAt = 0, seekTo = 0;
      const arrive = () => { seek = null; };
      const setOff = (i, y = offsets[i]) => {
        pending = null;
        seek = i; seekAt = performance.now();
        const most = box.scrollHeight - box.clientHeight;
        seekTo = Math.max(0, most > 0 ? Math.min(y, most) : y);
        box.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        ensure();
      };
      // THE REQUESTED OPENING PAGE, held until the column can be trusted about
      // where it is. The mount-time scroll is taken against page 1's shape
      // assumed for every page, and against whatever width the host had at
      // that instant; the background size pass and the ResizeObserver both
      // correct the column afterwards, and each re-anchors on `at`. But `at`
      // was READ off the provisional layout, so re-anchoring on it preserves
      // the drift rather than the request: measured in mehrlander/home on a
      // 98-page manual whose chapter 9 sets its tables on wider pages, `start:
      // 52` landed on page 35 and stayed there through every correction, the
      // column's height having grown from about 69,000 to 105,538 pixels after
      // the scroll had been taken. So the request is kept as a page NUMBER,
      // which no relayout can move, and every re-anchor reads it first. It is
      // released by the one thing that makes `at` the better answer: the
      // reader taking the column (a wheel, a touch, a pointer, a `go`, a
      // scroll the host issued). NOT by the size pass finishing: a host that
      // mounts the column before its pane has any geometry (a tab not yet
      // shown) gets every offset as 0 and `at` as the LAST page, and a pass
      // that ran to its end inside that window would have released the
      // request to a number the layout never produced. Measured: `start: 52`
      // in a hidden host arrived on page 97. Until the reader moves, the
      // request and the reader's page are the same number, so holding it
      // costs nothing.
      let pending = start;
      const takeOver = () => { const going = seek !== null; arrive(); pending = null; if (going) ensure(); };
      // The last position this kit wrote, so a scroll it did not write can
      // be told from its own. A host that lands on a mark by setting
      // `scrollTop` has chosen a place the way a wheel does, and the request
      // gives way to it the same way.
      let wrote = 0;
      const place = (y) => { wrote = y; box.scrollTop = y; };
      let queued = false;
      const onScroll = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          if (dead() || !box.isConnected) return;
          // Clear first, then read, in the SAME pass. Clearing and
          // returning would throw away the position of the very event
          // that ended the seek, so a scroll that arrives (or gives up)
          // leaves the pager on the old page until something else moves.
          if (seek !== null && (Math.abs(box.scrollTop - seekTo) <= 4
                                || performance.now() - seekAt > 1200)) arrive();
          if (seek === null && pending !== null && Math.abs(box.scrollTop - wrote) > 4) pending = null;
          if (seek === null) {
            const a = activeAt();
            if (a !== at) { at = a; announce(at); }
          }
          // Every frame, not only the ones that change the page: the pill
          // is a "you are scrolling" indicator as much as a position, and
          // a long page would otherwise let it fade mid-scroll.
          wake();
          ensure();
        });
      };
      box.addEventListener('scroll', onScroll, { passive: true });
      for (const ev of ['wheel', 'touchstart', 'pointerdown']) {
        box.addEventListener(ev, takeOver, { passive: true });
      }

      // ── zoom ─────────────────────────────────────────────────────────
      // The host's callback, and an event on the scroller for chrome that
      // was not the host's to wire (`pdf.zoomControl` listens for it).
      const showZoom = () => {
        const s = { fit: fixed === null, percent: Math.round(pctAt(z, at)) };
        onZoom(z, s);
        box.dispatchEvent(new CustomEvent('pdfzoom', { detail: { z, ...s } }));
      };

      // Zoom about a point, so whatever is under the fingers stays under
      // them. The vertical half is exact, because the column is a pure
      // scale of its fit-width layout (see `layout`). The horizontal half
      // is exact only while already zoomed in: at fit width and below,
      // the column is centered by margins rather than by scroll position,
      // so crossing 100% shifts sideways by however far off-center the
      // anchor was. That is the crossing nobody is aiming through, and
      // buying it back would mean a second coordinate system for a case
      // that lasts one frame.
      const applyZoom = (nz, ax, ay, fit = false) => {
        const want = Math.max(lo(), Math.min(hi(), nz));
        fixed = fit ? null : pctAt(want, at);
        if (!(want > 0) || Math.abs(want - z) < 0.001) { showZoom(); return; }
        const r = box.getBoundingClientRect();
        const px = ax == null ? r.width / 2 : ax - r.left;
        const py = ay == null ? r.height / 2 : ay - r.top;
        const cx = (box.scrollLeft + px) / z, cy = (box.scrollTop + py) / z;
        arrive();
        z = want;
        ownX();
        // Every canvas on screen is now the wrong size. Dropping them all
        // and letting `ensure` repaint the window is cheaper than it
        // looks and, more to the point, is the same path a relayout
        // already takes; a half-updated column would be the novel state.
        for (let i = 0; i < pages; i++) drop(i);
        layout();
        box.scrollLeft = Math.max(0, cx * z - px);
        place(Math.max(0, cy * z - py));
        at = activeAt();
        announce(at);
        showZoom();
        ensure();
      };

      // Desktop: ctrl or cmd plus the wheel, which is the in-app zoom
      // convention and NOT shift, which every scroller means as sideways.
      // It is also how macOS delivers a trackpad pinch, so the one
      // handler answers a gesture and a chord at once. `deltaMode` is
      // normalized because a mouse wheel reports lines where a trackpad
      // reports pixels, and treating three lines as three pixels makes a
      // real mouse feel broken.
      const onWheel = (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const dy = e.deltaMode === 1 ? e.deltaY * 16
                 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        applyZoom(z * Math.exp(-dy * 0.01), e.clientX, e.clientY);
      };
      box.addEventListener('wheel', onWheel, { passive: false });

      // Touch: two pointers, and the zoom follows the ratio of the
      // distance between them to what it was when the second one landed.
      // Anchored on their midpoint, so a pinch and a spread both leave
      // the reader looking at what they were pinching around.
      //
      // The browser keeps panning during this, because `touch-action`
      // permits it and there is no way to withdraw that mid-gesture. It
      // reads as pinch-and-pan rather than as a fight, and the anchor
      // arithmetic reads the live scroll position on every frame, so a
      // pan underneath it corrects itself rather than accumulating.
      const pts = new Map();
      let pinch = null;
      const spread = () => {
        const [a, b] = [...pts.values()];
        return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
                 x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
      };
      const onDown = (e) => {
        if (e.pointerType !== 'touch') return;
        pts.set(e.pointerId, e);
        if (pts.size !== 2) return;
        pinching = true;
        ownX();
        pinch = { d: spread().d, z };
      };
      const onMove = (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, e);
        if (pts.size !== 2 || !pinch) return;
        const s = spread();
        applyZoom(pinch.z * (s.d / pinch.d), s.x, s.y);
      };
      const onUp = (e) => {
        if (!pts.delete(e.pointerId)) return;
        if (pts.size >= 2) return;
        pinch = null;
        pinching = false;
        ownX();
      };
      box.addEventListener('pointerdown', onDown);
      box.addEventListener('pointermove', onMove);
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
        box.addEventListener(ev, onUp);
      }

      // The pane's width moves under this flow (docking, the splitter, a
      // rotation), and every reserved height is a function of it. The
      // deck never needed this because its slides are sized in
      // percentages; here a stale width means every page below the
      // reader sits at the wrong offset. Re-anchoring on the page the
      // reader is on is the point: a relayout that silently moves them
      // somewhere else is worse than the wrong height.
      // A set percent survives a new pane width or a corrected page shape:
      // z is re-derived from it after the layout that measured the change.
      const hold = () => {
        if (fixed === null) return;
        const nz = zFor(fixed);
        if (Math.abs(nz - z) < 0.001) return;
        z = nz;
        ownX();
        for (let i = 0; i < pages; i++) drop(i);
        layout();
      };
      let last = 0;
      const ro = new ResizeObserver(() => {
        if (dead() || !box.isConnected) return;
        // Force a fresh layout on reveal, even at the previous width or
        // below the 160px minimum. Hidden offsets cannot anchor a page.
        if (!box.clientHeight || !box.clientWidth) { last = 0; return; }
        const w = Math.max(160, box.clientWidth);
        if (w === last) return;
        last = w;
        const keep = pending ?? at;
        arrive();
        for (let i = 0; i < pages; i++) drop(i);
        layout();
        hold();
        place(offsets[keep]);
        ensure();
        showZoom();
      });

      layout();
      showZoom();
      last = pane;
      // `scrollTop` before the observer is connected, so the initial
      // observation does not read this as a resize and re-anchor.
      place(offsets[Math.max(0, Math.min(start, pages - 1))]);
      at = activeAt();
      ensure();
      ro.observe(box);

      return {
        count: pages,
        scroller: box,
        active: () => at,
        go: (n) => {
          const i = Math.max(0, Math.min(n, pages - 1));
          // The pager moves NOW, not when the scroll arrives: an arrow
          // that looks dead for a third of a second gets tapped twice.
          at = i; announce(at);
          setOff(i);
        },
        built: () => slots.filter(s => s.firstChild).length,
        // Force page `i` to be drawn again. A host whose OVERLAY changed (a
        // different paragraph highlighted, a search that moved on) has no
        // other way to make `onPaint` fire for a page already on screen, and
        // relayouting the whole column to move one mark would blank what the
        // reader is looking at.
        repaint: (i) => { if (i >= 0 && i < pages) { drop(i); ensure(); } },
        // ── find, driven from outside ──────────────────────────────────────
        // Hand in hits (from `pdf.find.search` or `lookAt().find`), and the
        // column highlights them and moves between them. `hits` is the array
        // inside a search result; `active` is which one to mark current.
        find: (hits, active = 0) => {
          findHits = Array.isArray(hits) ? hits : [];
          findActive = findHits.length ? Math.max(0, Math.min(active, findHits.length - 1)) : -1;
          redrawFind();
          return findActive;
        },
        // Make hit `k` current and land it, wrapping past either end.
        //
        // A little over a quarter down, not the middle: centred, half a screen of
        // what came before the hit sits above it and is read first. 0.28 is
        // kits/land.js's constant, so a find hit and a Markdown bullet arrive at
        // the same height.
        findGo: (k) => {
          if (!findHits.length) return null;
          const n = findHits.length;
          findActive = ((k % n) + n) % n;
          const hit = findHits[findActive];
          const pi = hit.page - 1;
          at = pi; announce(at);
          pending = null;
          seek = pi; seekAt = performance.now(); seekTo = offsets[pi];
          (async () => {
            let topWithin = 0;
            try {
              const vp = await look.viewport(pi + 1, scaleOf(pi));
              const r = hit.rects[0];
              topWithin = vp.convertToViewportPoint(r.x, r.y + r.h)[1];
            } catch { /* fall back to the page top */ }
            if (dead() || !box.isConnected) return;
            setOff(pi, offsets[pi] + topWithin - box.clientHeight * 0.28);
            wake(); redrawFind();
          })();
          return hit;
        },
        findClear: () => {
          findHits = []; findActive = -1;
          for (let i = 0; i < pages; i++) slots[i].querySelectorAll('.viewer-pdf-find').forEach(el => el.remove());
        },
        findCount: () => findHits.length,
        activeFind: () => findActive,
        zoom: () => z,
        setZoom: (n, ax, ay) => applyZoom(n, ax, ay),
        // Percent of actual size, as the readout shows it.
        percent: () => Math.round(pctAt(z, at)),
        setPercent: (p, ax, ay) => applyZoom(zFor(+p), ax, ay),
        fit: () => applyZoom(1, null, null, true),
        fitted: () => fixed === null,
        // A relayout is how a corrected page shape reaches the screen. It
        // re-anchors on the requested page while one is still pending, and
        // on the page the reader is on once there is not.
        relayout: () => {
          const keep = pending ?? at;
          arrive();
          layout();
          hold();
          place(offsets[keep]);
          ensure();
          showZoom();
        },
        destroy: () => {
          ro.disconnect();
          box.remove();
        },
      };
    };
    mount = buildScroll(Math.max(0, Math.min(opts.start | 0, pages - 1)));
    announce(at);

    // The shapes of the remaining pages, after the reader already has one on
    // screen. Only a page that disagrees with the assumption costs anything, so
    // a uniform document relayouts zero times. Deliberately not awaited: the
    // column is usable before this finishes and correcting it later is the
    // whole design, where blocking the first page on 200 `getPage` calls would
    // not be.
    if (pages > 1) {
      (async () => {
        let moved = false;
        for (let i = 2; i <= pages; i++) {
          let s;
          try { s = await look.size(i); } catch { continue; }
          if (dead()) return;
          if (Math.abs(s.ratio - ratios[i - 1]) < 0.001
              && Math.abs(s.width - units[i - 1]) < 0.5) continue;
          ratios[i - 1] = s.ratio;
          units[i - 1] = s.width;
          moved = true;
        }
        if (moved && !dead() && mount) mount.relayout();
      })();
    }

    return mount;
  };

  // The zoom chrome for a `flow` handle: a readout that opens a menu of Fit,
  // preset percents and a typed one. Returned unattached; the host appends it
  // to the element it mounted the flow in, which is already positioned
  // because the flow's scroller is `absolute inset-0` inside it. It keeps
  // itself current from the scroller's `pdfzoom` event, so a pinch or a
  // resize updates the readout without the host forwarding anything.
  //
  //   host.append(pdf.zoomControl(mount, { presets: [50, 100, 200] }));
  const zoomControl = (mount, o = {}) => {
    const presets = o.presets || [50, 75, 100, 125, 150, 200];
    const wrap = document.createElement('div');
    wrap.className = o.class || 'absolute bottom-3 left-3 z-20';
    const item = (k, text) => `<li><button type="button" data-pct="${k}" class="justify-between font-mono tabular-nums">${text}</button></li>`;
    wrap.innerHTML = `
      <details class="dropdown dropdown-top">
        <summary aria-label="Zoom" data-title-tip="Zoom: Fit follows the pane, a percent is of the page's actual size"
                 class="btn btn-xs gap-1 rounded-full border-base-300 bg-base-100/90 font-mono tabular-nums shadow-lg backdrop-blur">
          <i class="ph ph-magnifying-glass"></i><span data-zoom="label"></span>
        </summary>
        <ul class="dropdown-content menu menu-sm z-30 mb-1 w-44 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
          ${item('fit', 'Fit <span class="opacity-60" data-zoom="fitpct"></span>')}
          ${presets.map(p => item(p, p + '%')).join('')}
          <li class="pt-1"><label class="input input-xs w-full font-mono tabular-nums">
            <input data-zoom="input" class="w-24" type="number" inputmode="numeric" min="10" max="800" step="5" placeholder="Other" aria-label="Zoom percent">%
          </label></li>
        </ul>
      </details>`;
    const menu = wrap.firstElementChild;
    const q = (k) => wrap.querySelector(`[data-zoom="${k}"]`);
    const label = q('label'), fitPct = q('fitpct'), input = q('input');
    const show = (fit, pct) => {
      label.textContent = fit ? `Fit ${pct}%` : `${pct}%`;
      fitPct.textContent = fit ? pct + '%' : '';
      for (const b of wrap.querySelectorAll('[data-pct]')) {
        b.classList.toggle('menu-active', fit ? b.dataset.pct === 'fit' : +b.dataset.pct === pct);
      }
    };
    const close = () => menu.removeAttribute('open');
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pct]');
      if (!b) return;
      if (b.dataset.pct === 'fit') mount.fit(); else mount.setPercent(+b.dataset.pct);
      close();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const p = +input.value;
      if (p > 0) { mount.setPercent(p); input.value = ''; close(); }
    });
    mount.scroller.addEventListener('pdfzoom', (e) => show(e.detail.fit, e.detail.percent));
    // Touching the page closes the menu, the way a click outside would.
    mount.scroller.addEventListener('pointerdown', close, { passive: true });
    show(mount.fitted(), mount.percent());
    return wrap;
  };

  // ==========================================================================
  // 4. doc: pdf-lib. Bytes in, bytes out; no geometry.
  // ==========================================================================

  const asBytes = src =>
    src instanceof Uint8Array ? src :
    src instanceof ArrayBuffer ? new Uint8Array(src) :
    src?.bytes instanceof Uint8Array ? src.bytes : null;

  const docOps = {
    // Pull a page range into a new document. 1-based and inclusive, matching
    // how a reader counts pages rather than how an array indexes.
    async slice(src, start = 1, end = start) {
      await loadPdfLib();
      const bytes = asBytes(src);
      const from = await window.PDFLib.PDFDocument.load(bytes);
      const out = await window.PDFLib.PDFDocument.create();
      const idx = Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i)
        .filter(i => i >= 0 && i < from.getPageCount());
      for (const p of await out.copyPages(from, idx)) out.addPage(p);
      return out.save();
    },

    download(bytes, name = 'output.pdf') {
      window.saveFile(bytes, name, 'application/pdf');
    },
  };

  // ==========================================================================

  // Until kits/pdf-tables.js puts its own in their place.
  const apart = (name) => async (...args) => {
    await window.gh.load('kits/pdf-tables.js', { retry: true });
    return window.pdf[name](...args);
  };

  window.pdf = { open: apart('open'), pick: apart('pick'), firstLook, lookAt, flow, zoomControl, find, doc: docOps, glyphBoxes, CDN,
                 loadLibs, loadPdfjs, loadPdfLib };

})();
