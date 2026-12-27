// kits/annotate.js — notes pinned to pieces of a page: select text (or pick an
// element, or drag a rectangle), write a note, and carry the set out as
// markdown for a chat model, as JSON, or as a jot in the estate registry.
//
// The unit is the ANNOTATION SET, not the single note: the point of the kit is
// making several small notes against one document and shipping them together,
// which is what neither a screenshot nor a copied quote does. Five targeting
// modes, one note shape:
//
//   text     the primary case. A selection is anchored as a text quote
//            (exact + prefix/suffix context, the W3C Web Annotation idea),
//            not as node offsets, so the anchor survives re-render and can be
//            re-found in ANOTHER copy of the document (an agent session
//            holding the same file re-finds it by grep).
//   element  a picked node: hover outlines, tap selects. Anchored by a
//            css path and its text excerpt.
//   region   a dragged rectangle in document coordinates, carrying the text
//            of the blocks it covers. The loosest anchor, for "this area".
//   page     no anchor at all: the note is about the page. The serialization
//            already names the document and the address it was read at, so a
//            complaint dictated here arrives knowing where it was taken,
//            which is the whole reason it exists (the alternative was opening
//            another window and typing the address out by hand).
//   section  a part of a rendered markdown document, carrying that section's
//            SOURCE and its line span in the file. The only mode whose body is
//            markdown rather than rendered text. Two ways in, one target
//            builder: kits/md-doc.js's per-heading menu calls noteSection(),
//            and the card's own Section chip runs the pick engine aimed at
//            sections, outlining the whole run a section covers.
//
//            IT IS PICKED, NEVER INFERRED FROM SCROLL, and the Section chip is
//            the only conditional one on the bar, shown where the document
//            holds a declared render. Both decisions were measured; the notes
//            are at startPick and at the chip.
//
// AND THE ADDRESS FOLLOWS THE SOURCE WHERE THERE IS ONE. On a page rendered
// through kits/md-doc.js, every mode's `Path:` line reads
// `docs/APP.md § Mechanism (lines 16-28)` instead of a css path, because the
// render declared what it is a rendering OF. That is the difference between a
// note a model can act on and a note it has to go looking for: a css path
// addresses a DOM that only exists while the page is open, and the file the
// reader wants changed is on disk. Read at the moment the target is built,
// since a deck slide is dropped when the reader swipes two cards away.
//
// A selection is STAGED the moment it ends, and two controls spend that stage:
// the chip that floats beside the text, and the card's own selection bar, which
// carries the words it is about. The bar exists because the chip is where a
// phone puts its own callout, so the one offer was routinely covered or gone.
// Both belong to a card that is already up. With the annotator OFF, the fab
// (alpineComponents/fab.js) makes the same offer above its launcher, since
// 2026-09-08, and takes it by turning this kit on and handing the Range to
// noteSelection(), which reads a passage itself when nothing is staged.
//
// THE STITCH, the repair a dictated note needs most, is a key of its own in
// the composer's bottom row, as on pages/dictate.html: two taps, the first
// arming it with a marker in the seam and the second committing, with a
// step-back key beside it.
//
// The set is read three ways in the card: a list, and either serialization
// exactly as Copy hands it over.
//
// IN PLACE they are drawn on the page instead: every one outlined where it is
// pinned with its words beside it, the card folded back to its header strip.
// A list and the passages it describes cannot both be in one screenshot
// (showInPlace).
//
// Highlights paint through the CSS Custom Highlight API when the target
// window has it, so the document's DOM is never rewritten: no wrapper spans,
// nothing for a reactive page (Alpine re-renders) to trip over. Where the API
// is absent the notes still collect and serialize; only the paint is skipped.
//
// The kit operates on a TARGET DOCUMENT handed to enable(), defaulting to its
// own. That is what lets the FAB aim it at a toss subject frame (same-origin
// #gh= renders): the kit runs in the shell realm and annotates the subject's
// document, mounting its UI there too. A #gz= sandbox is opaque and cannot be
// annotated, the same boundary Inspect already has.
//
// The composer is the SMALL room for a draft, and kits/dictate-handoff.js is
// the way to the large one (pages/dictate.html). Which room the expand opens
// depends on how much of one there is: past 1024px the far end docks in a
// panel on the right edge and the annotated page stays where it is, below that
// it navigates, because a phone has one screenful and the page it would keep
// would be a strip. See dockDictate.
//
// The composer's voice half is kits/dictate.js, loaded before this file (the
// page's gh.load chain, the FAB's _loadAnnotate). Without it the composer is
// a plain text field.
//
// Load-time side effect is registration only (window.Annotate); nothing
// touches a DOM until enable(). The pure helpers are exposed with a leading
// underscore for the node test (node/test/annotate.test.mjs).
//
// window.Annotate:
//   enable({ doc?, subject? }) / disable()   mount on a target document, or unmount
//   add(target, note), remove(id), update(id, note, target?), clear(), select(id)
//   toMarkdown() / toJSON()                  the set, serialized
//   copy('md' | 'json')                      serialize + clipboard (async)
//   copyNote(id, btn?)                       one note's words, bare (async)
//   saveJot()                                the set as one jot (async)
//   saveNotes()                              each worded note via kits/notes.js (async)
//   startPick(o?), startRegion()             element and region modes
//   notePage(opts?), noteSection(headEl), noteSelection(opts?)
//   editNote(id), showInPlace(on), setReading('notes' | 'md' | 'json')
//   goDictate(btn, note), handoffText(note), declaredKind()
//   items, enabled, inPlace, reading, staged, selected   read-only getters
//   subject                                  {title, url} serialization override
(() => {
  if (window.Annotate) return;

  const UI_ATTR = 'data-annotate-ui';
  const CTX = 32;                 // prefix/suffix context chars around a quote
  const HL_NAME = 'annotate-notes';

  // ── Text indexing: one flat string per root, with a node map ──────────────
  // Quote anchors live in "the document's text" rather than in nodes, so both
  // directions (range → quote, quote → range) go through the same index.
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

  const textIndex = (root) => {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, {
      acceptNode: (n) => {
        for (let el = n.parentElement; el && el !== root; el = el.parentElement) {
          if (SKIP.has(el.tagName) || el.hasAttribute(UI_ATTR)) return 2 /* REJECT */;
        }
        return 1 /* ACCEPT */;
      },
    });
    const nodes = [];
    let text = '', n;
    while ((n = walker.nextNode())) {
      nodes.push({ node: n, start: text.length, end: text.length + n.data.length });
      text += n.data;
    }
    return { text, nodes };
  };

  // A boundary point (container, offset) → global text offset. Text-node
  // containers map directly; an element container means "before its Nth
  // child", so the offset is the end of the last text node preceding it.
  const pointOffset = (idx, container, offset) => {
    if (container.nodeType === 3) {
      const row = idx.nodes.find(r => r.node === container);
      return row ? row.start + offset : null;
    }
    const mark = offset < container.childNodes.length ? container.childNodes[offset] : null;
    if (!mark) {
      // past the last child: end of the last indexed text node inside container
      for (let i = idx.nodes.length - 1; i >= 0; i--) {
        if (container.contains(idx.nodes[i].node)) return idx.nodes[i].end;
      }
      return null;
    }
    const pos = mark.compareDocumentPosition
      ? (node) => mark.compareDocumentPosition(node) & 2 /* PRECEDING */
      : () => false;
    let last = null;
    for (const r of idx.nodes) { if (r.node === mark) return r.start; if (pos(r.node)) last = r; }
    return last ? last.end : 0;
  };

  // A global text offset → a boundary point (container, offset). The inverse of
  // pointOffset, and the tie at a node BOUNDARY is the whole of it: an offset
  // that ends one text node also begins the next, so two rows match and the
  // choice between them is not arbitrary.
  //
  // A START point wants the node holding the character AT `off`; an END point
  // wants the node holding the character before it. Taking the first match for
  // both put every start on the trailing edge of whatever came before, which
  // between two blocks is the inter-element whitespace: a quote resolved into
  // the `"\n"` text node ahead of its paragraph, whose parent is the container
  // div. Visually identical, since a boundary is a boundary, and wrong for
  // anything that asks which ELEMENT the range is in. kits/annotate.js's DOM
  // reading asks exactly that (elementOf → blockOf), so a note on one sentence
  // reported the whole document container: 3892px tall, 18 children. Measured
  // 2026-09-07 on docs/APP.md.
  //
  // The fallbacks are the ends of the text: `off === 0` has no character before
  // it, and `off === text.length` has none at it.
  const offsetPoint = (idx, off, atEnd) => {
    for (const r of idx.nodes) {
      const holds = atEnd ? (off > r.start && off <= r.end) : (off >= r.start && off < r.end);
      if (holds) return { node: r.node, offset: off - r.start };
    }
    for (const r of idx.nodes) {
      if (off >= r.start && off <= r.end) return { node: r.node, offset: off - r.start };
    }
    return null;
  };

  // ── Quote anchors ─────────────────────────────────────────────────────────
  const quoteFor = (root, range) => {
    const idx = textIndex(root);
    let s = pointOffset(idx, range.startContainer, range.startOffset);
    let e = pointOffset(idx, range.endContainer, range.endOffset);
    if (s == null || e == null || e <= s) return null;
    // A selection routinely grabs the DOM's inter-element whitespace at its
    // edges (measured: a two-bullet selection opened with two blank quoted
    // lines). Shrink to the visible text; a tighter exact also anchors better.
    while (s < e && /\s/.test(idx.text[s])) s++;
    while (e > s && /\s/.test(idx.text[e - 1])) e--;
    if (e <= s) return null;
    return {
      exact: idx.text.slice(s, e),
      prefix: idx.text.slice(Math.max(0, s - CTX), s),
      suffix: idx.text.slice(e, e + CTX),
    };
  };

  // The DISPLAY rendering of a selection, block-aware where the anchor cannot
  // be: `exact` must match the text index byte-for-byte to re-find, so it has
  // no bullet markers or block breaks in it. cloneContents keeps the partial
  // element chain, so list items and paragraphs can be re-marked for the
  // serialized quote. Display only; never used for anchoring.
  const displayFor = (range) => {
    const out = [];
    const walk = (node) => {
      if (node.nodeType === 3) { out.push(node.data); return; }
      if (node.nodeType !== 1) return;
      if (SKIP.has(node.tagName) || (node.hasAttribute && node.hasAttribute(UI_ATTR))) return;
      const tag = node.tagName;
      if (tag === 'BR') { out.push('\n'); return; }
      if (tag === 'LI') out.push('\n- ');
      else if (/^(P|DIV|SECTION|ARTICLE|BLOCKQUOTE|PRE|TR|H[1-6]|DT|DD|FIGCAPTION|UL|OL|TABLE)$/.test(tag)) out.push('\n');
      node.childNodes.forEach(walk);
      if (/^(P|H[1-6]|PRE|BLOCKQUOTE)$/.test(tag)) out.push('\n');
    };
    try { range.cloneContents().childNodes.forEach(walk); } catch { return ''; }
    return out.join('');
  };

  // Re-find a quote in the root and hand back a live Range, or null. When the
  // exact string occurs more than once, prefix/suffix context scores the
  // candidates; the best match wins even if the context has drifted a little.
  // `idx` is textIndex(root), for a caller that resolves several.
  const resolveQuote = (root, q, idx = q?.exact && textIndex(root)) => {
    if (!q || !q.exact) return null;
    const hits = [];
    for (let at = idx.text.indexOf(q.exact); at !== -1; at = idx.text.indexOf(q.exact, at + 1)) {
      hits.push(at);
    }
    if (!hits.length) return null;
    const overlap = (a, b) => {
      let n = 0;
      const m = Math.min(a.length, b.length);
      while (n < m && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
      return n;
    };
    let best = hits[0], score = -1;
    for (const at of hits) {
      const pre = idx.text.slice(Math.max(0, at - CTX), at);
      const suf = idx.text.slice(at + q.exact.length, at + q.exact.length + CTX);
      let sc = overlap(pre, q.prefix || '');
      let m = 0;
      const sl = Math.min(suf.length, (q.suffix || '').length);
      while (m < sl && suf[m] === q.suffix[m]) m++;
      sc += m;
      if (sc > score) { score = sc; best = at; }
    }
    const sp = offsetPoint(idx, best);
    const ep = offsetPoint(idx, best + q.exact.length, true);
    if (!sp || !ep) return null;
    const r = root.ownerDocument.createRange();
    r.setStart(sp.node, sp.offset);
    r.setEnd(ep.node, ep.offset);
    return r;
  };

  // ── Structural context: css path and heading trail ────────────────────────
  const cssPath = (el, stop) => {
    if (el === stop) return el.tagName.toLowerCase();
    const parts = [];
    for (let e = el; e && e !== stop && e.nodeType === 1; e = e.parentElement) {
      if (e.id) { parts.unshift(/^[A-Za-z_][\w-]*$/.test(e.id) ? '#' + e.id : '[id="' + e.id.replace(/["\\]/g, '\\$&') + '"]'); break; }
      let i = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) {
        if (s.tagName === e.tagName) i++;
      }
      parts.unshift(e.tagName.toLowerCase() + (i > 1 ? `:nth-of-type(${i})` : ''));
    }
    // The chain alone may name a deeper element first; from the body down it cannot.
    const path = parts.join(' > ');
    return el.ownerDocument.querySelector(path) === el ? path : 'body > ' + path;
  };

  // The nearest heading before the element, plus the nearest one above it in
  // rank: "Title › Section". Reads the way a person would cite the location.
  const headingTrail = (el) => {
    const doc = el.ownerDocument;
    const heads = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter(h => !h.hasAttribute(UI_ATTR) && (h === el || h.compareDocumentPosition(el) & 4 /* FOLLOWING */));
    if (!heads.length) return '';
    const near = heads[heads.length - 1];
    const rank = +near.tagName[1];
    for (let i = heads.length - 2; i >= 0; i--) {
      if (+heads[i].tagName[1] < rank) {
        return heads[i].textContent.trim() + ' › ' + near.textContent.trim();
      }
    }
    return near.textContent.trim();
  };

  // The ADDRESS of a target: a css path to the block it lands in, plus the
  // character span inside that block's own text.
  //
  //   article > p:nth-of-type(3) [42-57]
  //
  // The quote anchor re-finds a passage by CONTENT, which is what survives a
  // re-render; the address says WHERE, which is what content cannot answer
  // when the same phrase appears three times on the page. Both ship, because
  // they fail in opposite directions: the path breaks when the markup moves,
  // the quote goes ambiguous when the text repeats.
  //
  // Offsets are into the block's own text, not the document's, so they stay
  // small enough to check by eye and survive edits elsewhere on the page. A
  // selection crossing block boundaries gets the path alone: an end offset
  // measured against a block the selection leaves would be a wrong number
  // rather than a missing one.
  //
  // AND A THIRD READING, where the page can supply one. A document rendered
  // through kits/md-doc.js knows it is a rendering of markdown at a repo
  // address, so it can answer for any node inside it in the SOURCE's terms:
  // `docs/APP.md § Mechanism (lines 16-28)`. That is the reading a model can
  // act on. It is read here, at the moment the target is built, rather than at
  // serialization time, because the node is in hand now and may not be later:
  // a deck slide is dropped when the reader swipes two cards away, and the note
  // has to survive that.
  //
  // A page that renders markdown some other way, or is not markdown at all,
  // simply has no mdDoc box to find, and the css path is still the answer. The
  // whole integration is one optional read of a global.
  const sourceFor = (block, range) => {
    try {
      const st = window.srcDoc && window.srcDoc.stateOf && window.srcDoc.stateOf(block);
      if (!st) return '';
      // DISPATCH ON THE DECLARED KIND, which is the whole reason a kind is on
      // the declaration. Each kit answers in its own units: md-doc names a
      // section and its line span, code-doc names a line or a range. The
      // fallback is the path alone, which is what a declared render with no
      // kit loaded can still honestly say.
      const k = st.kind && st.kind.kind;
      if (k === 'code' && window.codeDoc) return window.codeDoc.sourceRef(range || block) || '';
      if (window.mdDoc && window.mdDoc.sourceRef) return window.mdDoc.sourceRef(block) || '';
      return (st.addr && st.addr.path) || '';
    } catch { return ''; }
  };

  // The file those bytes are, as a note names its subject: owner/repo:path.
  const fileOf = (block) => {
    try { const a = window.srcDoc.stateOf(block).addr; return a.repo && a.path ? { file: a.repo + ':' + a.path } : {}; } catch { return {}; }
  };

  const addressFor = (block, range) => {
    if (!block) return { selector: '', span: null };
    const selector = cssPath(block, S.doc.body);
    // The RANGE goes in, not just the block. A markdown section is found from
    // any node inside it, but a code line span is a property of where the
    // selection actually starts and ends, so a block-only call would answer
    // with the file and no line at all.
    const source = sourceFor(block, range);
    if (!range || !block.contains(range.startContainer) || !block.contains(range.endContainer)) {
      return { selector, span: null, source };
    }
    try {
      const idx = textIndex(block);
      let s = pointOffset(idx, range.startContainer, range.startOffset);
      let e = pointOffset(idx, range.endContainer, range.endOffset);
      if (s == null || e == null) return { selector, span: null, source };
      // Same edge trim quoteFor applies, so the span matches `exact` rather
      // than the raw drag.
      while (s < e && /\s/.test(idx.text[s])) s++;
      while (e > s && /\s/.test(idx.text[e - 1])) e--;
      return { selector, span: e > s ? { start: s, end: e } : null, source };
    } catch { return { selector, span: null, source }; }
  };

  // The source reading WINS where there is one, and it replaces the css path
  // rather than joining it. Both name the same passage, one of them in terms
  // the recipient can open and edit, and printing both would ask the reader of
  // the paste to decide which is authoritative. The css path stays in the JSON,
  // where nothing has to be chosen.
  const addressText = (t) => {
    if (!t) return '';
    if (t.source) return t.source;
    if (!t.selector) return '';
    return t.selector + (t.span ? ` [${t.span.start}-${t.span.end}]` : '');
  };

  const blockOf = (node) => {
    const BLOCK = /^(P|LI|UL|OL|TD|TH|PRE|BLOCKQUOTE|H[1-6]|DD|DT|FIGCAPTION|DIV|SECTION|ARTICLE)$/;
    for (let e = node.nodeType === 1 ? node : node.parentElement; e; e = e.parentElement) {
      if (BLOCK.test(e.tagName)) return e;
    }
    return node.nodeType === 1 ? node : node.parentElement;
  };

  const clip = (s, n = 90) => {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };

  // WHAT A TARGET IS, in one line a reader scans. Its sibling `addressText`
  // says where the target IS; this says what it is, and the two are the pair
  // every surface showing a note needs.
  //
  // ONE FUNCTION FOR THE TWO UI REGISTERS, which were the same five branches
  // written twice: the note list at 70 characters and the composer's caption
  // at 60. Adding a sixth kind of target meant remembering both existed, and
  // the two had already drifted, since only one of them guarded a note with no
  // quote on it. The guard is kept here, so the safer of the two wins.
  //
  // THE MARKDOWN HEAD IS NOT THIS FUNCTION, and that is deliberate rather than
  // an omission. `itemMarkdown` writes a heading for a document a model will
  // read: straight quotes rather than curly, no glyphs, the selector spelled
  // out rather than an excerpt, and "the page" rather than "this page". Those
  // are not a third length of the same string, they are a different register,
  // and folding them in would buy one call site at the cost of a parameter
  // that changes five branches.
  const AIM_MARK = { section: '§', element: '⌖', region: '▭' };
  const describe = (t, n = 70) => {
    if (!t) return '';
    // A section names itself and an element cannot: a heading IS the answer,
    // where a css path is noise beside the words the note is about.
    if (t.type === 'text') return '“' + clip(t.quote && t.quote.exact, n) + '”';
    if (t.type === 'section') return AIM_MARK.section + ' ' + clip(t.title || t.excerpt, n);
    if (t.type === 'element') return AIM_MARK.element + ' ' + clip(t.excerpt || t.selector, n);
    // A page note pins to nothing, on purpose, so the label says so.
    if (t.type === 'page') return '▤ this page';
    return AIM_MARK.region + ' ' + clip(t.excerpt, n);
  };

  // A quote body → markdown blockquote lines: trailing space stripped, blank
  // edges dropped, blank runs collapsed to one quoted separator, and the
  // common indent removed (so a <pre> quote keeps its relative indent while a
  // bullet list does not arrive indented by its source markup).
  const quoteLines = (body) => {
    if (!body) return [];
    let lines = body.split('\n').map(l => l.replace(/\s+$/, ''));
    const solid = lines.filter(l => l.trim());
    if (!solid.length) return [];
    const indent = Math.min(...solid.map(l => l.match(/^\s*/)[0].length));
    lines = lines.map(l => l.slice(indent));
    const out = [];
    for (const l of lines) {
      if (!l.trim()) { if (out.length && out[out.length - 1] !== '>') out.push('>'); }
      else out.push('> ' + l);
    }
    while (out.length && out[out.length - 1] === '>') out.pop();
    return out;
  };

  // ── State ─────────────────────────────────────────────────────────────────
  // The punctuation pad's painter, assigned when the UI mounts and read by
  // the shift toggle and by paintDraft. Declared here because both callers
  // predate the assignment in source order; it is a no-op until mount.
  let paintPunct = () => {};

  const S = {
    doc: null, items: [], seq: 0, selId: null,
    // WHERE THE CARD IS DRAWN, which need not be the document it annotates.
    // `host` is an element handed to enable() (the launcher's note dock, in its floor panel);
    // `uiDoc` is the document that owns it, which in a toss is the shell's
    // while `doc` is the subject frame's. Null host: the card floats in `doc`.
    host: null, uiDoc: null,
    // A passage another composer is writing about (the launcher's Note tab),
    // painted like a draft's until that composer files or drops it.
    pending: null,
    ui: null, panel: null, listEl: null,
    mode: null, cleanupMode: null, listeners: [], boxes: [],
    // Reading the set ON THE PAGE rather than in the card: every note's
    // outline plus its words, with the list folded away. A screenshot's mode.
    inPlace: false,
    // WHICH READING FILLS THE CARD: the list, or either serialization exactly
    // as Copy hands it over. ALL THREE ARE OF THE SET, and that is the whole
    // rule now.
    //
    // The card is for writing notes and reading the set back. Anything about
    // one note's target in depth wants a surface with room for it, not this
    // panel floating over the page it describes.
    reading: 'notes',
    // WHICH INPUT IS IN USE, learned rather than declared. `precise` means the
    // last thing that touched this card was a mouse or a physical keyboard;
    // false means a finger. It is not a device fact and deliberately not a
    // media query: `(pointer: fine)` is true of an iPad with a keyboard case
    // while the reader is still touching the screen, and that reader would
    // lose the touch affordances they are actively using. The event is the
    // evidence, which is the same rule that let typing work with no detection
    // at all, and it follows a reader who switches hands mid-note.
    precise: false,
    // The passage the reader has selected, staged as a target the moment the
    // selection ends. Two controls offer it (the floating chip by the text, the
    // card's own selection bar) and both spend this rather than re-reading a
    // live selection, which a tap on either of them may already have collapsed.
    sel: null,
    // The docked reader, where there was room to open one beside the page
    // rather than navigating to it: the deck handle, the frame inside it, and
    // the values frameDock overwrote to make room. See dockDictate.
    dockHandle: null,
    dockFrame: null,
    dockPrev: null,
    // Whether the reader is covering the page, so the card was put away for it.
    panelHidden: false,
    // A sentence break the reader has ARMED the stitch on and not yet
    // committed. Painted as a marker in the seam (kits/dictate.js `mend`) and
    // spent, or dropped, by the next tap: see the stitch key.
    compMend: false,
  };
  const win = () => S.doc ? S.doc.defaultView : null;
  // The card's own document and window: the host's when it is docked, the
  // annotated page's when it floats. Geometry about the CARD reads these;
  // geometry about the PAGE (anchors, boxes, covers) reads win().
  const uiDoc = () => S.uiDoc || S.doc;
  const uiWin = () => { const d = uiDoc(); return d ? d.defaultView : null; };

  const on = (t, type, fn, opts) => { t.addEventListener(type, fn, opts); S.listeners.push([t, type, fn, opts]); };

  // ── Holding a drag against an iOS sheet ───────────────────────────────────
  // `touch-action: none` is NECESSARY AND NOT SUFFICIENT. A page opened from an
  // app on a phone is presented in a sheet the user dismisses by dragging down,
  // and the host decides that from the web view's SCROLL rather than from
  // touches; a handle carrying only touch-action still let the sheet go.
  // Measured on device across five variants, and the negative result is the one
  // worth keeping: touch-action alone dismissed, touch-action plus a cancelled
  // touchmove held, and cancelling touchstart as well also took the text
  // selection and the long-press callout with it. See docs/ios-sheet-drags.md.
  //
  // `{ passive: false }` is not optional: a passive listener cannot cancel
  // anything, and browsers default both events to passive. Nothing is lost by
  // cancelling them, because preventDefault on a TOUCH event suppresses the
  // compatibility MOUSE events rather than the pointer ones, so a pointerdown
  // drag runs exactly as before.
  //
  // It does suppress the compatibility CLICK, though, which is why `skip` is a
  // selector for the clickable children a drag surface may contain: the card's
  // header holds the capture chips, the region cover holds its "+ note".
  // `skip` is a selector for the clickable children, or a PREDICATE where the
  // surface is only sometimes a drag surface: the region cover holds the page
  // still while a rectangle is being drawn and must let it go afterwards, and a
  // listener that cancels every touchmove would keep the freeze this is meant
  // to lift.
  const holdTouch = (node, skip) => {
    if (!node || !node.addEventListener) return;
    const stop = (e) => {
      if (typeof skip === 'function') { if (skip(e)) return; }
      else if (skip && e.target && e.target.closest && e.target.closest(skip)) return;
      e.preventDefault();
    };
    node.addEventListener('touchstart', stop, { passive: false });
    node.addEventListener('touchmove', stop, { passive: false });
  };

  // ── Highlight painting (non-destructive) ──────────────────────────────────
  // One stylesheet for the highlights AND for the card's selection lock, and
  // the lock is here rather than inline for a reason worth stating: the two
  // properties it needs are not equals. `-webkit-touch-callout` is absent from
  // the CSSOM's property list, so it survives only as authored attribute text,
  // and ANY later `.style.foo = ` on that element re-serializes the attribute
  // from the parsed declarations and drops it. That is not hypothetical: the
  // frame's own layout writes `gridColumn` on the text cell every repaint, and
  // it silently took the lock off (caught by the test, 2026-08-12). A rule in
  // a stylesheet is parsed once and cannot be clobbered by an inline write.
  // Into the annotated page (the highlights, and the covers and chips a mode
  // draws there) and into the card's document when the card is docked
  // elsewhere, since the UI rules have to reach the card wherever it is.
  const ensureStyle = () => { styleInto(S.doc); if (uiDoc() !== S.doc) styleInto(uiDoc()); };
  const styleInto = (d) => {
    if (!d || d.getElementById('annotate-style')) return;
    const st = d.createElement('style');
    st.id = 'annotate-style';
    st.setAttribute(UI_ATTR, '');
    st.textContent = `
      ::highlight(${HL_NAME}) { background: rgba(250, 204, 21, .40); }
      ::highlight(${HL_NAME}-active) { background: rgba(249, 115, 22, .55); }
      ::highlight(${HL_NAME}-draft) { background: rgba(249, 115, 22, .30); }
      [${UI_ATTR}], [${UI_ATTR}] * {
        -webkit-touch-callout: none; -webkit-user-select: none; user-select: none;
      }
      [${UI_ATTR}] textarea, [${UI_ATTR}] input {
        -webkit-touch-callout: default; -webkit-user-select: text; user-select: text;
      }
      /* A PIN IS FURNITURE WHILE THE PAD IS DRIVING IT. The pad aims at the
         armed pin, and a pin's hit box is 32px wide, so the browser's
         caret-from-point kept answering with the pin rather than with the word
         under it. The lookup then returned nothing and the edge did not move
         until the aim point had cleared the pin's own box, which is why the
         edge advanced two characters at a time instead of one. Measured
         2026-08-13: a 120px sweep across the text reported a 32px dead band at
         each pin, and the drag stepped 13, 15, 17. Taps still arm a pin; only
         the length of a pad drag is it transparent. */
      [data-annotate-pad] [data-edge] { pointer-events: none; }
      /* NO DOUBLE-TAP ZOOM ANYWHERE ON THE CARD. touch-action is not
         inherited, so the painted spans, the pins and the hint all computed
         auto inside a scroll box set to pan-y, and a phone reads a double tap
         on auto as a request to zoom to the tapped block. That is now the
         gesture that opens the keyboard, so the reader got both. This is a
         stylesheet rule and every deliberate value on the card is inline
         (none on the root, the drag handle and the pad; pan-y on the scrolling
         panes), so inline specificity keeps all of them and only the unset
         elements change. Cannot be verified here: headless honors touch-action
         but has no double-tap zoom to suppress. */
      [${UI_ATTR}], [${UI_ATTR}] * { touch-action: manipulation; }`;
    d.head.appendChild(st);
  };

  // Paints from S.selId rather than an argument: the selected note is STATE,
  // not a 1.6-second flash, so every repaint agrees about which one is current
  // without the caller having to remember.
  const paint = () => {
    // The overlay first, and outside the capability gate. Element and region
    // outlines are ordinary positioned divs and owe the Highlight API nothing;
    // they were behind its early return, so a browser without it lost the boxes
    // as well as the highlights, which is the half that did not have to go.
    paintBoxes();
    const w = win();
    if (!w || !w.Highlight || !w.CSS || !w.CSS.highlights) return;   // collect-only fallback
    ensureStyle();
    const ranges = [], active = [], idx = textIndex(S.doc.body);
    for (const it of S.items) {
      if (it.target.type !== 'text') continue;
      const r = resolveQuote(S.doc.body, it.target.quote, idx);
      if (r) (it.id === S.selId ? active : ranges).push(r);
    }
    putHighlight(w, HL_NAME, ranges);
    putHighlight(w, HL_NAME + '-active', active);
    // A TEXT DRAFT IS PAINTED TOO, in the orange the element and region
    // drafts are outlined in: opening one clears the page's selection, so
    // nothing else marks the passage.
    const draft = [];
    for (const t of [S.draft && S.draft.target, S.pending]) {
      if (!t || t.type !== 'text') continue;
      const r = resolveQuote(S.doc.body, t.quote, idx);
      if (r) draft.push(r);
    }
    putHighlight(w, HL_NAME + '-draft', draft);
  };

  // ONE NAMED HIGHLIGHT REPLACED, AND THE OLD ONE MADE TO LEAVE THE SCREEN.
  // Replacing a registry entry, and then deleting it, both left the draft's
  // orange painted on an iPhone after the Note tab handed the passage back
  // (reported twice, 2026-10-20); Chromium repaints either way, which is why
  // no headless run showed it. The likeliest reading is that WebKit repaints
  // a Highlight's ranges when that Highlight is cleared, and not when the
  // registry lets go of it. So the old one is cleared first, the entry is
  // deleted rather than emptied, and where a mark goes away entirely the
  // block it sat on is nudged to repaint, for an engine that keeps the paint
  // even so. Not reproduced here: there is no WebKit in this sandbox.
  const putHighlight = (w, name, ranges) => {
    const reg = w.CSS.highlights;
    const old = reg.get ? reg.get(name) : null;
    let gone = [];
    try { if (old && old.size && !ranges.length) gone = [...old]; } catch { }
    try { if (old && old.clear) old.clear(); } catch { }
    if (ranges.length) reg.set(name, new w.Highlight(...ranges));
    else reg.delete(name);
    for (const r of gone) nudgeRepaint(r);
  };
  const nudgeRepaint = (r) => {
    const n = r && r.commonAncestorContainer;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el || !el.style) return;
    const prev = el.style.opacity;
    el.style.opacity = '0.999';
    const w = el.ownerDocument.defaultView;
    const later = (w && w.requestAnimationFrame) ? (f) => w.requestAnimationFrame(() => w.requestAnimationFrame(f)) : (f) => setTimeout(f, 32);
    later(() => { el.style.opacity = prev; });
  };

  // The document-coordinate box a note occupies, or null where it has none. A
  // text note answers with the union of its quote's client rects, which only
  // the in-place reading draws: while the card holds the list, the highlight
  // already says where the passage is and a second outline over it is noise.
  // A SECTION IS A RUN OF SIBLINGS, not one node, so it outlines as the union
  // of what it covers: the heading plus everything after it until the next
  // heading of equal or higher rank. That is the same cut kits/md-doc.js makes
  // in the source, applied to the DOM, and it is what makes the in-place
  // reading honest: an outline around the heading alone would claim the note is
  // about a title.
  const sectionEls = (head) => {
    if (!head || !/^H[1-6]$/.test(head.tagName)) return head ? [head] : [];
    const rank = +head.tagName[1];
    const run = [head];
    for (let n = head.nextElementSibling; n; n = n.nextElementSibling) {
      if (/^H[1-6]$/.test(n.tagName) && +n.tagName[1] <= rank) break;
      run.push(n);
    }
    return run;
  };

  const unionRect = (els, w) => {
    const rs = els.map(e => e.getBoundingClientRect()).filter(r => r.width || r.height);
    if (!rs.length) return null;
    const l = Math.min(...rs.map(r => r.left)), t0 = Math.min(...rs.map(r => r.top));
    const rt = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
    return { x: l + w.scrollX, y: t0 + w.scrollY, w: rt - l, h: b - t0 };
  };

  // A target's rectangles on the page as it stands, in document pixels: a
  // passage has one per line, a section one per element of its run.
  const rectsFor = (t, idx) => {
    const w = win();
    if (!w || !t) return [];
    if (t.type === 'region') return t.rect ? [t.rect] : [];
    const e = t.type === 'section' || t.type === 'element' ? findElement(t.selector) : null;
    const r = t.type === 'text' && resolveQuote(S.doc.body, t.quote, idx);
    const rects = t.type === 'text' ? r && r.getClientRects ? [...r.getClientRects()] : []
      : !e ? [] : (t.type === 'section' ? sectionEls(e) : [e]).map((x) => x.getBoundingClientRect());
    return rects.map((q) => ({ x: q.left + w.scrollX, y: q.top + w.scrollY, w: q.width, h: q.height }));
  };
  const rectFor = (t) => {
    const rs = rectsFor(t).filter((r) => t.type === 'element' || r.w || r.h);
    if (!rs.length) return null;
    const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
    return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
  };
  const rounded = (r) => r && { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };

  // The note itself, drawn on the page beside what it is pinned to. Furniture
  // only: pointer-events off, so it never stands between a tap and a highlight.
  const calloutFor = (i, it, on) => {
    const c = el('div', 'box-sizing:border-box;pointer-events:none;'
      + `background:#fff;border:1px solid ${on ? '#f97316' : '#eab308'};border-left-width:4px;`
      + 'border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.16);padding:5px 9px;'
      + 'max-width:min(260px,66vw);font:12px/1.45 ui-sans-serif,system-ui;color:#27272a;'
      + 'white-space:pre-wrap;word-break:break-word;');
    c.appendChild(el('span', `font-weight:700;color:${on ? '#c2410c' : '#a16207'};`, (i + 1) + '. '));
    c.appendChild(el('span', it.note ? '' : 'color:#a1a1aa;font-style:italic;', it.note || '(no note)'));
    return c;
  };

  // Element and region notes get absolutely positioned outline boxes in an
  // overlay layer (document coordinates, so they ride ordinary scrolling).
  //
  // IN PLACE, the set is drawn ON THE PAGE rather than read in the card: every
  // note gets its outline, text notes included, and its words beside it. That
  // is the reading a screenshot wants, and the one the card could not give:
  // the list and the passage it describes cannot both be in frame when the
  // list is a scrolling pane in a 360px box.
  const paintBoxes = () => {
    const activeId = S.selId;
    for (const b of S.boxes) b.remove();
    S.boxes = [];
    if (!S.doc || !S.ui) return;
    let stack = null;
    S.items.forEach((it, i) => {
      const on = it.id === activeId;
      // A text note's outline belongs to the in-place reading alone.
      const rect = (it.target.type === 'text' && !S.inPlace) ? null : rectFor(it.target);
      if (rect) {
        const d = el('div', `position:absolute;left:${rect.x}px;top:${rect.y}px;`
          + `width:${rect.w}px;height:${rect.h}px;`
          + `pointer-events:none;z-index:2147482000;border:2px dashed ${on ? '#f97316' : 'rgba(250,204,21,.9)'};`
          + `background:rgba(250,204,21,${on ? '.18' : '.08'});border-radius:4px;`);
        S.doc.body.appendChild(d);
        S.boxes.push(d);
      }
      if (!S.inPlace) return;
      const c = calloutFor(i, it, on);
      if (rect) {
        c.style.position = 'absolute';
        c.style.zIndex = String(Z - 50);
        S.doc.body.appendChild(c);
        // THE MARGIN FIRST, and the space under the outline only when there is
        // no margin to use. A note dropped below its own box lands on the next
        // paragraph, which is the text a reader is most likely to want in the
        // same picture; a page laid out in a column has empty inches either
        // side of it doing nothing. Measured after the append, since both the
        // choice and the clamp need the callout's real width.
        const docW = (S.doc.documentElement && S.doc.documentElement.scrollWidth) || 0;
        const right = rect.x + rect.w;
        const gapR = docW - right - 12, gapL = rect.x - 12;
        // NARROW ENOUGH TO FIT beats a fixed width that misses by a pixel: a
        // page laid out in a column leaves a margin that is whatever it is, and
        // 140px of it still holds a legible line. Under that it is not a margin.
        if (gapR >= 140) {
          c.style.maxWidth = Math.min(260, gapR) + 'px';
          c.style.left = (right + 8) + 'px';
          c.style.top = rect.y + 'px';
        } else if (gapL >= 140) {
          c.style.maxWidth = Math.min(260, gapL) + 'px';
          c.style.left = Math.max(4, rect.x - (c.offsetWidth || 0) - 8) + 'px';
          c.style.top = rect.y + 'px';
        } else {
          const cw = c.offsetWidth || 0;
          c.style.left = Math.max(4, Math.min(Math.max(4, docW - cw - 8), rect.x)) + 'px';
          c.style.top = (rect.y + rect.h + 4) + 'px';
        }
        S.boxes.push(c);
        return;
      }
      // A page note is pinned to nothing, so it has nowhere on the page to sit.
      // The column at the top-right corner is where it goes, stacked in order,
      // fixed rather than absolute: a note about the whole page belongs in
      // whatever part of it the screenshot happens to catch.
      if (!stack) {
        stack = el('div', `position:fixed;right:12px;top:12px;z-index:${Z - 50};pointer-events:none;`
          + 'display:flex;flex-direction:column;gap:6px;align-items:flex-end;');
        S.doc.body.appendChild(stack);
        S.boxes.push(stack);
      }
      stack.appendChild(c);
    });
  };

  const findElement = (selector) => {
    try { return S.doc.querySelector(selector); } catch { return null; }
  };

  // A target back to the element it names.
  //
  // A region resolves to the element at its top-left corner, which is already
  // what its `label` and `source` were built from. That corner is a weak
  // anchor and the region rework owns fixing it; what matters here is that the
  // weakness is in one function rather than two.
  // What a region is about: what lies whole inside it, else what it touches,
  // COVERS at most.
  const COVERS = 40;
  const coveredBy = (rect) => {
    if (!window.Peek) return [];
    const whole = window.Peek.covers(rect, { doc: S.doc, mode: 'contain', max: COVERS });
    return whole.length ? whole : window.Peek.covers(rect, { doc: S.doc, mode: 'touch', max: COVERS });
  };
  const elementOf = (t) => {
    if (!t) return null;
    if (t.type === 'text') {
      const r = resolveQuote(S.doc.body, t.quote);
      return r ? blockOf(r.startContainer) : null;
    }
    if (t.type === 'element' || t.type === 'section') return findElement(t.selector);
    if (t.type === 'region' && t.rect) {
      // The first element the rectangle covers, which is the anchor the target
      // was built from. The corner read below is the fallback it always was,
      // and it is why a region note used to describe a page-wide wrapper.
      if (window.Peek) {
        const g2 = coveredBy(t.rect);
        if (g2.length) return g2[0];
      }
      const w = win();
      try { return S.doc.elementFromPoint(t.rect.x - w.scrollX + 4, t.rect.y - w.scrollY + 4); }
      catch { return null; }
    }
    if (t.type === 'page') return S.doc.body;
    return null;
  };

  // ── The note shape ────────────────────────────────────────────────────────
  // THE PAGE IS THE DEFAULT, and it belongs here rather than in a control. A
  // note that pins to nothing is still a note about the page it was written
  // on: `mdHead` and `jsonFor` put the title and address at the head of every
  // serialization, so page association was never what the `page` target
  // supplied. What it supplies is the ABSENCE of an anchor, which is exactly
  // what an unaimed note has. So an omitted target resolves to it, and the
  // card's job shrinks to offering the four aims that are not the default.
  const PAGE_TARGET = () => ({ type: 'page' });
  const makeItem = (target, note) => ({
    id: 'a' + Date.now().toString(36) + (S.seq++).toString(36),
    at: new Date().toISOString(),
    note: String(note || '').trim(),
    target: target || PAGE_TARGET(),
    page: here(),
  });
  // Where the reader is, kept with each note: the set outlives a move to
  // another document, and is handed over from there.
  const here = () => { const { title, url, view } = docMeta(); return { title, url, view }; };
  const elsewhere = (it, now) => !!it.page && (it.page.url !== now.url || it.page.view !== now.view);

  // Announce on this window AND on the top one when they differ.
  //
  // Said on the top window too: a page rendered through toss-render runs in a
  // frame, and the launcher on screen is the shell's.
  //
  // Cross-origin access throws and a #gz= sandbox is opaque, so both are caught
  // and the local dispatch stands alone. Returns whether any listener claimed
  // the event, which only a cancelable one can report.
  const announce = (name, cancelable) => {
    let claimed = false;
    const fire = (w) => {
      try { claimed = !w.dispatchEvent(new CustomEvent(name, { cancelable: !!cancelable })) || claimed; }
      catch { }
    };
    fire(window);
    try { if (window.top && window.top !== window) fire(window.top); } catch { }
    return claimed;
  };

  const emit = () => announce('annotate:change');

  // What the FAB still does is START the annotator: the take grid's Annotate
  // entry and the launcher's long-press "Take a note", both of which call
  // enable() and then get out of the way. Turning it on is a launcher's job;
  // reading the set is this card's.

  // ── Reading the set in place ──────────────────────────────────────────────
  const syncPlace = () => {
    const b = S.placeBtn;
    if (!b) return;
    litKey(b, S.inPlace);
    // Hidden, not removed, while there is no note to place: the readings beside
    // it keep their spot when the first note arrives.
    b.style.visibility = (S.inPlace || S.items.length) ? 'visible' : 'hidden';
    b.dataset.titleTip = S.inPlace
      ? 'Back to the list: take the notes off the page'
      : 'Show every note on the page, beside what it is pinned to';
  };

  const showInPlace = (on) => {
    S.inPlace = !!on;
    // The list folds away rather than the card: the header is the way back, and
    // a mode with no exit visible is the defect the capture chips already fixed
    // once. What is left is one 30px strip, which a screenshot can live with.
    // The readings strip and the window fold away with it, for the same reason
    // and by the same rule: everything below the header is a list, and a list
    // is what this reading exists to replace.
    syncBody();
    syncPlace();
    paint();
    emit();
    return S.inPlace;
  };

  // ── Out of the card and onto the page ─────────────────────────────────────
  // The composer and pages/dictate.html are the same voice buffer at two sizes,
  // and this is the way from the small one to the large one.
  //
  // WHY THERE HAS TO BE A WAY. The card floats over the thing being described,
  // which is exactly where a reader wants to be while SAYING something and
  // exactly where they cannot be while deciding what to do with it. A 360px
  // card has no room for a destination, a repository list, or the words at a
  // length worth reading back, and finding room would mean growing a second
  // copy of controls the dictation page already has. So the card keeps the
  // capture and hands over for the aiming.
  //
  // WHAT RIDES IS TEXT, ALREADY ASSEMBLED. The dictation page is a text buffer
  // and must stay one: teaching it this kit's target model would be a second
  // implementation of something owned here. So the address is resolved into a
  // line HERE, where the aim actually lives, and the far end receives a string
  // it can edit like any other. That editability is the point rather than a
  // side effect: the reason to change rooms is to see the words, and a context
  // line the reader could not delete would be furniture inside their own draft.
  //
  // THE ADDRESS LEADS. A prompt aimed at a coding session wants to open with
  // where to look, and the reader reads the top of the buffer first. Where the
  // page declares a source (kits/md-doc.js, kits/code-doc.js) that is a
  // repo-qualified path; otherwise it is a css selector, which is still the one
  // thing nobody would type by hand.
  //
  // A FIXED ADDRESS, not a relative one, for the reason the launcher's Home row
  // is fixed: this card runs over pages at every depth, inside a toss, and
  // under a ?use= pin, so the only reliable way out is one that does not depend
  // on where it is. ?to=send opens the far end painted on the destination this
  // gesture is for.
  const DICTATE_URL = 'https://mehrlander.github.io/web-tools/pages/dictate.html?to=send';


  // ── Warming the far end ───────────────────────────────────────────────────
  // The expand is fast on the second try and slow on the first, which is a
  // cold cache saying so rather than anything being wrong. The reader spends
  // seconds dictating before they tap it, and that time is free: fetching the
  // far end then means the tap lands on a warm cache instead of starting the
  // download.
  //
  // TWO FILES, AND ONLY TWO, because the rest is already warm. A page carrying
  // this kit loads the same daisyUI and Phosphor tags the far end does, from
  // the same CDN URLs, so the browser has them. What it has never seen is that
  // page's own document and the pre-build it imports (dist/dictate.js, 103k
  // over the wire), which between them are nearly the whole cold cost after
  // that page adopted its build.
  //
  // Once per page load. A failed fetch costs nothing, since the real load
  // follows.
  let warmed = false;
  const warmDictate = () => {
    if (warmed) return;
    warmed = true;
    let build = '';
    try { build = new URL('../dist/dictate.js', DICTATE_URL).href; } catch {}
    for (const u of [DICTATE_URL, build]) {
      if (!u) continue;
      // `low` is a hint Chromium honours and Safari ignores, which is the right
      // shape for both: this must never compete with the words being spoken.
      try { fetch(u, { priority: 'low' }).catch(() => {}); } catch {}
    }
  };

  // `note` names WHICH note is being expanded. Without one it is the draft, the
  // words currently in the composer, which is what the header's single expand
  // always carried; with one it is that note, wherever it sits in the list.
  const handoffText = (note) => {
    const words = String(note ? (note.note || '') : (draftText() || '')).trim();
    const head = [];
    const { url, view } = docMeta();
    if (url || view) head.push('On ' + (url || view));
    try {
      // WHAT THE CARD IS ABOUT: the note handed over, else the open draft,
      // else the selected note, else the newest.
      const target = note ? note.target
        : S.draft ? S.draft.target : (S.items.find(i => i.id === S.selId) || S.items[S.items.length - 1])?.target;
      const el2 = target && elementOf(target);
      if (el2 && el2.nodeType === 1) {
        const addr = addressText(addressFor(el2));
        if (addr) head.push('  ' + addr);
      }
    } catch { /* an aim that will not resolve costs the line, not the handoff */ }
    return head.length ? head.join('\n') + '\n\n' + words : words;
  };

  // ── The dock: the far end BESIDE the page, where there is room for both ───
  // The expand navigates, and on a phone that is the only honest answer: the
  // dictation page is a full surface and a phone has one screenful. On a wide
  // viewport the navigation costs more than it buys, because what it leaves
  // behind is the thing being annotated. So past DOCK_MIN the far end opens in
  // the house reader instead, and the page, the card and the notes all stay.
  //
  // THE CONTAINER IS kits/swipe-deck.js, the house reader, as a deck of one:
  // its header and close key, a history entry so Back and Escape dismiss, the
  // frame that keeps an app's own chrome clear, and the pane toggle where a
  // host claims one.
  //
  // WHAT IT COSTS is the deck's dependencies: it styles itself in Tailwind and
  // daisyUI and marks itself in Phosphor, which every consumer of it already
  // loads and which this kit otherwise refuses to assume (it injects its own
  // icon font and styles itself inline, because it mounts into arbitrary
  // documents). A page carrying neither gets an unstyled reader rather than a
  // broken one, and a page where the kit will not load at all falls back to
  // the navigation, which is what every page did before this.
  //
  // 1024 is the deck's own breakpoint, taken rather than re-derived.
  const DOCK_MIN = 1024;
  // The reader's column. The app clamps the LIST column and gives the deck the
  // rest; here the deck IS the reader and the page is the rest, so the clamp
  // is on this side. Floor first: 20rem is where the far end's four
  // destinations stop wrapping.
  const DOCK_COL = 'clamp(20rem, 32vw, 27rem)';

  // WHOSE PANE IT IS. A host that can dock says so by installing __deckPane
  // (kits/swipe-deck.js, "The host's dock hook"), and that host owns the frame,
  // the reflow and the toggle: the app measures its own header and sidebar
  // into --deck-top / --deck-left and reflows `main` out from under the deck.
  // Where one is installed this kit touches none of it and simply opens.
  //
  // Where there is NO host, the kit stands in for one, which is the whole
  // difference between a reader beside the page and a takeover over it. It
  // names the column, expresses `dock` so the deck leaves page scroll alone,
  // and gives the width back on the body so the prose reflows out from under
  // the reader rather than running beneath it. That last part is the one the
  // app's own CSS warns about, and it matters more here than anywhere: the
  // text half-covered by the panel is the text being annotated.
  //
  // Best effort, and the failure is graceful: a page laid out in fixed or
  // absolutely positioned pieces does not reflow, and gets exactly the overlay
  // it would have had. Every value is recorded and put back on close.
  const dockHosted = () => typeof window.__deckPane === 'function';

  // THE DOCUMENT IS THE DECK'S, NOT THE ANNOTATOR'S TARGET. They are the same
  // on any page that loaded this kit itself, and they diverge inside a toss:
  // the kit runs in the shell realm and marks the subject FRAME's document,
  // while kits/swipe-deck.js is document-bound and builds in the shell. The
  // frame has to describe the document the reader is actually in, or the
  // column would be reserved in one document and taken in another.

  const frameDock = () => {
    if (dockHosted() || S.dockPrev) return;
    const root = document.documentElement, body = document.body;
    S.dockPrev = {
      pane: root.dataset.deckPane || '',
      col: root.style.getPropertyValue('--wt-dock-col'),
      left: root.style.getPropertyValue('--deck-left'),
      pad: body.style.paddingRight,
    };
    // ONE NUMBER, TWO CONSUMERS: the deck's left edge and the width the page
    // gives back are the same column, so restating it is how the two drift.
    root.style.setProperty('--wt-dock-col', DOCK_COL);
    root.style.setProperty('--deck-left', 'calc(100vw - var(--wt-dock-col))');
    root.dataset.deckPane = 'dock';
    body.style.paddingRight = 'var(--wt-dock-col)';
  };

  const showPanelAgain = () => {
    if (!S.panelHidden) return;
    S.panelHidden = false;
    if (S.panel && S.ui) S.panel.style.display = 'flex';
  };

  const unframeDock = () => {
    showPanelAgain();
    const was = S.dockPrev;
    S.dockPrev = null;
    if (!was) return;
    const root = document.documentElement, body = document.body;
    if (!root || !body) return;
    if (was.pane) root.dataset.deckPane = was.pane; else delete root.dataset.deckPane;
    if (was.col) root.style.setProperty('--wt-dock-col', was.col); else root.style.removeProperty('--wt-dock-col');
    if (was.left) root.style.setProperty('--deck-left', was.left); else root.style.removeProperty('--deck-left');
    body.style.paddingRight = was.pad || '';
  };

  // TWO WAYS TO END A READER, and the deck draws the line, not this kit:
  // close() unwinds the history entry the deck pushed and is what a reader
  // leaving one wants; drop() tears down and touches no history, which is what
  // a caller SWAPPING one deck for another at the same level uses, together
  // with `replace` on the deck that follows.
  //
  // Using close() for a swap is a race rather than a style choice, and it was
  // measured: close() unwinds through history, which lands on a later turn,
  // and the replacement pushes its own entry before that happens. The pop then
  // finds a deck that is no longer on top, whose cleanup therefore never runs,
  // and the reader is left with two panels stacked. Caught by the suite.
  const dropDock = () => {
    const h = S.dockHandle;
    S.dockHandle = S.dockFrame = null;
    if (h) { try { h.drop(); } catch {} }      // onClose unframes
    unframeDock();                             // idempotent: a no-op if it did
  };

  const closeDock = () => {
    const h = S.dockHandle;
    S.dockHandle = S.dockFrame = null;
    if (h) { try { h.close(); } catch { try { h.drop(); } catch {} } }
    unframeDock();
  };

  // ONCE THE FAR END HAS THE WORDS, THIS CARD LETS GO OF THEM. The navigation
  // never had to answer this: it took the page with it. Docked, the same draft
  // would sit in two rooms at once, and editing either one silently forks it.
  //
  // The take is what is waited for, not the frame's load: kits/dictate-handoff
  // is one-shot, so the key's DISAPPEARANCE is the far end reporting that it
  // read the draft, which is the only event that means the words are safe to
  // drop here. A handoff that never lands leaves the card holding them, which
  // is the failure worth having.
  //
  // IT DROPS THE DRAFT IT CARRIED, not whatever is open when it lands: the
  // wait outlives the gesture by up to six seconds, and the reader may have
  // filed that note and begun another.
  const dropOnceTaken = () => {
    const KEY = window.dictateHandoff && window.dictateHandoff.KEY;
    if (!KEY) return;
    const carried = S.draft;
    if (!carried) return;
    let tries = 0;
    const tick = () => {
      let raw;
      try { raw = localStorage.getItem(KEY); } catch { return; }
      if (raw == null) { if (S.ui && S.draft === carried) cancelDraft(); return; }
      if (++tries < 40) setTimeout(tick, 150);
    };
    setTimeout(tick, 150);
  };

  const dockDictate = async (note) => {
    const w = win() || window;
    if (!(w.innerWidth >= DOCK_MIN)) return false;
    try { await need('kits/swipe-deck.js', 'swipeDeck'); } catch { return false; }   // the navigation is the fallback
    // A SECOND EXPAND REBUILDS THE FRAME rather than re-pointing it. The far
    // end takes the handoff at boot and only at boot, so a reader already
    // standing would never see the new draft; a fresh load does, and joins it
    // to whatever is already on that page (pages/dictate.html holds the join).
    // It is a SWAP at one level, so the old reader is dropped and the new one
    // reuses its history entry: see dropDock, and `replace` below.
    const swapping = !!S.dockHandle;
    if (swapping) dropDock();
    const frame = el('iframe', 'width:100%;height:100%;border:0;display:block;');
    // The microphone, spelled out for the same reason toss-render spells it
    // out: same-origin frames are granted it implicitly (Permissions Policy
    // defaults `microphone` to `self`), Safari is the stricter of the two
    // engines about capture inside a frame, and a page whose whole job is
    // hearing you fails silently without it. `clipboard-write` rides along
    // because the far end's destinations copy.
    frame.setAttribute('allow', 'microphone; clipboard-write');
    frame.setAttribute('title', 'Dictation');
    frame.src = DICTATE_URL;
    frameDock();
    // `slideScroll: false` hands the vertical axis to the slide's content,
    // which here is a whole page with its own scrolling pane and its own
    // pinned rows: a scroller inside a scroller would give the reader two
    // places to drag. It drops the slide's padding with it, so the frame is
    // full-bleed, and `innerClass` replaces the centred prose measure the
    // default assumes.
    S.dockHandle = window.swipeDeck.open({
      count: 1,
      slideScroll: false,
      innerClass: 'h-full w-full',
      title: 'Dictation',
      icon: 'ph-microphone',
      render: (i, slide) => {
        // WHAT THE READER SEES WHILE THE FRAME ARRIVES. An empty panel for a
        // second or two reads as a reader that opened onto nothing, which is
        // the same complaint as a slow open wearing different clothes.
        //
        // Removed on load: it lies above the frame, being positioned.
        const wait = el('div', 'position:absolute;inset:0;display:flex;'
          + 'align-items:center;justify-content:center;gap:8px;background:#fff;'
          + 'color:#a1a1aa;font:italic 13px ui-sans-serif,system-ui;');
        wait.textContent = 'Opening the dictation page…';
        const gone = () => wait.remove();
        frame.addEventListener('load', gone, { once: true });
        // A frame that errored, or a load event missed because the page was
        // already in cache, must not leave the note standing over it.
        setTimeout(gone, 8000);
        slide.style.position = 'relative';
        slide.append(frame, wait);
      },
      replace: swapping,
      onClose: () => { S.dockHandle = S.dockFrame = null; unframeDock(); },
    });
    S.dockFrame = frame;
    // ONE SURFACE AT A TIME WHERE THE READER COVERS THE PAGE. On a bare page
    // the reader takes a column and the card keeps its corner, which is the
    // whole point of docking: the page, the card and the notes all stay. On a
    // HOST the pane is the host's to decide, and the app answers 'inset' or
    // 'full', meaning the reader has the content area; a card floating above it
    // then sits on the far end's own words, which is what it did (seen on the
    // app, 2026-09-08). The pane is exactly the fact that separates beside from
    // over, so it is what this reads. The card comes back when the reader goes,
    // and the notes were never the card's to lose.
    const pane = document.documentElement.dataset.deckPane || 'full';
    if (pane !== 'dock' && S.panel) {
      S.panelHidden = true;
      S.panel.style.display = 'none';
    }
    if (!note) dropOnceTaken();   // a filed note's words were carried, not the draft's
    return true;
  };

  // Load-on-press rather than at kit load: kits/dictate-handoff.js is 2K and this button is
  // pressed once in a session at most, where the annotator itself is loaded on
  // every page that turns notes on. The await is spent in front of a navigation
  // that is slower than it is.
  const goDictate = async (btn, note) => {
    // The words alone: handoffText always adds the page's address.
    if (!String(note ? (note.note || '') : (draftText() || '')).trim()) return flashCopy(btn, false);
    const text = handoffText(note);
    try {
      if (!window.dictateHandoff && window.gh?.load) await window.gh.load('kits/dictate-handoff.js');
    } catch { /* fall through to the check below */ }
    // Refusing on the button rather than navigating to a page that will open
    // blank. The words are still in this card either way, and a reader who
    // watched them not arrive has no way to tell a failed carry from a page
    // that simply did not read it. flashCopy is the kit's own way of saying so
    // on the control that was pressed.
    let path = '';
    try { path = win()?.location?.pathname || ''; } catch { path = ''; }
    if (!window.dictateHandoff?.put?.(text, path)) return flashCopy(btn, false);
    // The handoff is written either way; only the room differs.
    if (await dockDictate(note)) return;
    try { (win() || window).location.href = DICTATE_URL; } catch { window.location.href = DICTATE_URL; }
  };

  // ── The card's height ─────────────────────────────────────────────────────
  // IT GROWS UP. The card is anchored bottom-left and a header drag re-anchors
  // it to the top, so a taller panel would grow DOWNWARD after a drag, off the
  // bottom of the screen. Pinning the bottom edge where it currently sits makes
  // the direction the same either way.
  //
  // Called on every size, and a no-op wherever the bottom edge has not moved.
  const anchorBottom = () => {
    const root = S.ui;
    if (!root || S.host) return;          // docked: the host places the card
    const w = win() || window;
    const vh = (w.innerHeight || 0);
    const r = root.getBoundingClientRect();
    // A card that is not laid out (no layout at all, in a headless run) reports
    // zeros, and a bottom computed from those would jump it to the top of the
    // screen. The 12px it mounts at is the honest fallback.
    const bottom = (r.width || r.height) ? Math.max(0, vh - r.bottom) : 12;
    root.style.top = 'auto';
    root.style.bottom = Math.round(bottom) + 'px';
  };

  // ONE HEIGHT FOR THE THREE READINGS, so a tap on the strip does not move
  // the card. What does not fit scrolls inside it.
  //
  // The height is COMPUTED rather than declared, and it has to be: a card
  // dragged halfway up the screen has only the space above its own bottom edge
  // to grow into, and a vh-based figure would run off the top. PANEL_MAX is the
  // declared fallback, and the in-place reading is the only thing left that
  // uses it.
  //
  // THERE IS ONE CARD STATE, AND THE FAB OWNS THE OTHER ONE.
  //
  // Until 2026-09-06 the card had two: collapsed (header, composer, a
  // content-sized list) and expanded (header, readings strip, a fixed window,
  // the set actions). Collapsed was the writing surface and expanded the
  // reading surface, and the reader carried a toggle between them on a header
  // that had no room for it.
  //
  // It was the wrong axis. The real question is whether the card is THERE, and
  // that question already had an owner: the launcher menu turns the annotator
  // on, and until now nothing anywhere turned it off, so a card raised by a
  // long press could not be put down by one. Collapsing it was the nearest
  // thing to putting it away and it was not that: the card stayed, smaller,
  // still over the page. So the state goes and the launcher gains the off key
  // it was always missing. On or gone, decided in one place.
  //
  // What it costs: writing a note now happens over a windowed card rather than
  // a content-sized one, so the height comes down 15% to pay for it (below).
  const PANEL_MAX = 'min(408px,60vh)';
  // The window applies whenever the card is up, empty or not, so the first
  // note does not move it. In place is the one reading that is not windowed,
  // since it exists to leave a single strip of card behind.
  const windowed = () => !S.inPlace;
  const sizeExpanded = () => {
    const p = S.panel;
    if (!p) return;
    if (!windowed()) { p.style.height = ''; p.style.maxHeight = PANEL_MAX; return; }
    // DOCKED, the same window over the same figures, read from the window the
    // card is drawn in, and with no bottom edge of its own to subtract: the
    // dock sits on the drawer's floor, and the drawer's body takes what the
    // card leaves.
    if (S.host) {
      const uw = uiWin() || window;
      const uvh = (uw.visualViewport && uw.visualViewport.height) || uw.innerHeight || 0;
      const hh = Math.max(204, Math.min(374, Math.round(uvh * 0.47)));
      p.style.height = hh + 'px';
      p.style.maxHeight = hh + 'px';
      return;
    }
    anchorBottom();
    const w = win() || window;
    const vh = (w.visualViewport && w.visualViewport.height) || w.innerHeight || 0;
    const bottom = parseFloat(S.ui && S.ui.style.bottom) || 0;
    // A WINDOW OVER THE DOCUMENT, not a takeover of it, and the figure has come
    // down three times. It began as whatever room sat above the card's bottom
    // edge, which on a 720px screen was 696 of it: the page the notes are about
    // went off screen behind the thing describing it. Two thirds read as still
    // too much, then just over half.
    const h = Math.max(204, Math.min(374, Math.round(vh * 0.47), vh - bottom - 12));
    // Both, and they are not the same statement: `height` is what makes the
    // three readings agree, `maxHeight` is what keeps the composer opening
    // inside the window rather than pushing it taller.
    p.style.height = h + 'px';
    p.style.maxHeight = h + 'px';
  };

  // WHAT IS SHOWING BELOW THE HEADER, decided in one place. Three states share
  // the same strip of card and each hides the other two, so working them out
  // at three call sites is how one of them ends up showing two at once.
  const syncBody = () => {
    const set = !S.inPlace;
    // An EMPTY set shows neither a list nor a serialization: an empty markdown
    // document under a lit Markdown chip reads as something broken, where one
    // line saying where notes come from reads as an invitation. The readings
    // strip stays, since seeing the three on offer is most of what arriving at
    // an empty set is for, and the window stays too, so filing the first note
    // does not resize the card under the reader.
    const bare = set && !S.items.length;
    const list = set && !bare && S.reading === 'notes';
    const serial = set && !bare && S.reading !== 'notes';
    if (S.listEl) S.listEl.style.display = list ? 'flex' : 'none';
    if (S.readBar) S.readBar.style.display = set ? 'flex' : 'none';
    if (S.empty) S.empty.style.display = bare ? 'flex' : 'none';
    syncPlace();
    if (S.serial) S.serial.style.display = serial ? 'flex' : 'none';
    // The actions are the set's, so they arrive with it and go with an empty
    // one: Copy, Save and Clear over nothing are three offers that cannot be
    // taken up.
    if (S.setActs) S.setActs.style.display = (set && S.items.length) ? 'flex' : 'none';
    // The list takes the leftover height only inside the window, where there IS
    // leftover height. Collapsed it must stay content-sized: a stretched list
    // under a composer with two notes in it is a band of white, which is the
    // defect the list's own bottom padding was tuned around.
    // Longhands, not the `flex` shorthand: they say the same thing to a browser
    // and, unlike the shorthand, they survive a CSSStyleDeclaration that does
    // not implement it, which is what the node test reads the card through.
    if (S.listEl) {
      const w = windowed();
      S.listEl.style.flexGrow = w ? '1' : '';
      S.listEl.style.flexShrink = w ? '1' : '';
      S.listEl.style.flexBasis = w ? '0' : '';
      S.listEl.style.minHeight = w ? '0' : '';
    }
    sizeExpanded();
    syncReadBar();
    // Unconditionally: Copy rides the format row now, so leaving a
    // serialization has to take it off. Skipping this when the pane was hidden
    // left the key sitting beside the Notes chip with nothing to act on.
    syncCopyKey();
    if (serial) renderSerial();
  };


  // Markdown and JSON are of THE SET, and Copy hands over everything; the DOM
  // reading is of one node (above). Nothing else here has a scope to resolve.
  const renderSerial = () => {
    if (!S.serialPre) return;
    const text = S.reading === 'json' ? JSON.stringify(toJSON(), null, 2) : toMarkdown();
    S.serialPre.textContent = text;
    syncCopyKey();
    return text;
  };

  // The count rides the list reading, which is the key it is about. Empty
  // until there is a note.
  const syncCount = () => {
    if (S.countEl) S.countEl.textContent = S.items.length ? String(S.items.length) : '';
  };

  const syncReadBar = () => {
    if (!S.readChips) return;
    for (const [key, b] of Object.entries(S.readChips)) litKey(b, S.reading === key);
  };

  // The card has one state, so this only picks which reading fills it. It used
  // to open the set as well, for a caller that reached the strip with the card
  // collapsed; there is no collapsed any more and nothing to open.
  const setReading = (key) => {
    S.reading = key;
    syncBody();
    return S.reading;
  };

  // THE COPY KEY, which rides the format row and follows the chip beside it.
  // It appears only where it means something: a serialization, the one reading
  // whose bytes are what a reader came here to take away.
  const syncCopyKey = () => {
    const b = S.serialCopy;
    if (!b) return;
    const serial = !S.inPlace && S.reading !== 'notes' && !!S.items.length;
    // IT LEAVES THE ROW, and the two things that wants are exclusive, so this
    // is a choice rather than a fix. Reserving its place keeps the reading keys
    // from shifting when a reading changes; letting it go keeps them CENTRED,
    // since the gap a reader sees runs to the nearest control they can actually
    // see. Held, the Notes reading measured 7px of gap on the left and 40 on
    // the right and read as visibly off-centre; released, all three readings
    // measure 7 and 7 and the group steps about 16px as Copy comes and goes.
    // A persistent asymmetry is on screen the whole time a set is open; the
    // step happens only on a tap the reader just made, and lands on the state
    // they asked for. Centring wins.
    b.style.display = serial ? 'flex' : 'none';
    b.style.visibility = '';
    b.dataset.titleTip = 'Copy this ' + (S.reading === 'json' ? 'JSON' : 'markdown')
      + ', exactly as shown';
  };

  // THE COPY REPORTS ON ITSELF: the key wears a check for the copy that took
  // and a warning for one that did not, then goes back, as
  // kits/chat-render.js does on its own. Inline styles, since this card
  // mounts into documents with no stylesheet it can count on.
  //
  // The timer lives ON the element rather than in one slot on the state. Rows
  // are rebuilt whenever the list repaints, so a single shared timer would
  // either fire against a detached node or cancel a neighbour's report
  // mid-flash. The idle icon and colour are captured on first use, so a key
  // tinted for its row (#a1a1aa) goes back to its own grey rather than the
  // header key's.
  const flashCopy = (b, ok) => {
    if (!b) return;
    b._idleIcon ??= (b._icon && b._icon.className.replace('ph ph-', '')) || 'copy';
    b._idleColor ??= b.style.color;
    clearTimeout(b._flashTimer);
    setIcon(b, ok ? 'check' : 'warning');
    b.style.color = ok ? '#15803d' : '#b91c1c';
    b._flashTimer = setTimeout(() => {
      setIcon(b, b._idleIcon);
      b.style.color = b._idleColor;
    }, 1300);
  };

  // Copies what is shown, which is the whole set. A single note's own words
  // copy from its row.
  const copyShown = async () => {
    // The drawn pane is a description, not bytes, so Copy takes the text form
    // rather than whatever innerText the layout happens to produce.
    const text = S.serialPre ? S.serialPre.textContent : '';
    if (!text) return false;
    const ok = await writeClip(text);
    flashCopy(S.serialCopy, ok);
    return ok;
  };

  // ── The staged selection ──────────────────────────────────────────────────
  // The card SAYS what it has. A selection used to be offered only by a chip
  // floating beside the text, which on a phone is where the platform puts its
  // own callout, so the one control was routinely under it or gone with the
  // selection. The bar is in the card, it carries the words it is about, and it
  // outlives the selection that made it: staging happens when the selection
  // ends, so whatever the next tap does to the selection, the offer stands.
  const setSelection = (target) => {
    S.sel = target || null;
    syncSelBar();
  };

  const syncSelBar = () => {
    if (!S.selBar) return;
    const t = S.sel;
    S.selBar.style.display = t ? 'flex' : 'none';
    if (t) S.selQuote.textContent = '“' + clip(t.quote.exact, 80) + '”';
  };

  // WITH NOTHING STAGED IT READS THE SELECTION ITSELF, from the range a
  // caller hands in or from the live one. The stage exists for the card's own
  // controls, which spend it after the tap that reached them may have
  // collapsed the selection; a caller that turned the annotator on BECAUSE of
  // a selection (the fab's offer, since 2026-09-08) has no stage yet, and the
  // passage it is about is the one thing it can carry across the load.
  // A TARGET AND A MARK FOR A COMPOSER THAT IS NOT THIS CARD. The launcher's
  // Note tab (alpineComponents/fab.js) writes into this set with add(), and
  // these two let it quote a passage and keep it highlighted while the reader
  // writes, without staging a draft here. targetFor refuses what noteSelection
  // refuses: a range outside the page, or inside the kit's own UI.
  const targetFor = (r) => {
    const anc = r && r.commonAncestorContainer;
    const ancEl = anc && (anc.nodeType === 1 ? anc : anc.parentElement);
    if (!S.doc || !ancEl || !S.doc.body.contains(ancEl) || ancEl.closest(`[${UI_ATTR}]`)) return null;
    return targetForRange(r);
  };
  const pend = (target) => {
    S.pending = target && target.type === 'text' ? target : null;
    if (S.doc) paint();
  };

  const noteSelection = (opts = {}) => {
    let t = S.sel;
    if (!t && S.doc) {
      let r = opts.range || null;
      if (!r) {
        const s0 = win() && win().getSelection();
        if (s0 && s0.rangeCount && !s0.isCollapsed) r = s0.getRangeAt(0);
      }
      const anc = r && r.commonAncestorContainer;
      const ancEl = anc && (anc.nodeType === 1 ? anc : anc.parentElement);
      if (ancEl && S.doc.body.contains(ancEl) && !ancEl.closest(`[${UI_ATTR}]`)) t = targetForRange(r);
    }
    if (!t) return false;
    hideSelBtn();
    setSelection(null);
    endMode();
    // `listen: false` and `type: true` are the launcher's (alpineComponents/
    // fab.js): a lit launcher tapped may be a reader who wanted the drawer,
    // so its draft must not switch the microphone on, and on a desktop the
    // keyboard is the way in. Every other caller keeps the voice-first default.
    beginDraft(t, t.quote.exact, undefined, { listen: opts.listen });
    if (opts.type) openEditor();
    const s = win() && win().getSelection();
    if (s) s.removeAllRanges();
    return true;
  };

  // A note about the PAGE, pinned to nothing in it. The three other targets
  // all answer "which part", and the case they leave out is the one that sends
  // a reader to another window: the page is wrong, or missing something, and
  // there is no passage to point at. Opening a draft outright, with no gesture
  // to make first, is the whole feature; the address rides the serialization,
  // so the note says where it was taken without anyone typing it out.
  const notePage = (opts = {}) => {
    if (!S.ui) return false;
    endMode();
    const { title, url, view } = docMeta();
    beginDraft(PAGE_TARGET(), 'This page: ' + (title || view || url || 'untitled'), null, opts);
    return true;
  };

  // A note about a SECTION of a rendered markdown document, which is the one
  // target the other four cannot express. A text quote pins to a phrase, an
  // element to a node, a region to a rectangle, and the page to the whole
  // thing; none of them is "this part of this document", which is the unit a
  // document is actually revised in.
  //
  // What makes it possible is kits/md-doc.js's declaration: the heading knows
  // which section it opens, and the section knows its own SOURCE and its line
  // span in the file. So the note carries the markdown, not the rendering, and
  // a model handed the set can return a replacement for lines 16 to 28.
  //
  // Called from md-doc's own section menu, which is the only surface that has
  // a heading in hand. Returns false rather than throwing where the page is
  // not a declared render, so the menu can report an honest failure.
  // ONE BUILDER, two ways in: the menu md-doc puts on every heading, and the
  // Section pick mode below. They differ in how the heading is found and in
  // nothing else, so the target is built once.
  const sectionTarget = (headEl) => {
    const loc = window.mdDoc && window.mdDoc.locate ? window.mdDoc.locate(headEl) : null;
    const sec = loc && loc.section;
    if (!sec) return null;
    return {
      type: 'section',
      selector: cssPath(loc.head || headEl, S.doc.body),
      label: headingTrail(loc.head || headEl),
      source: window.mdDoc.sourceRef(loc), ...fileOf(loc.head || headEl),
      title: sec.title,
      lines: { start: sec.startLine, end: sec.endLine },
      // The section's own markdown, clipped: a set is pasted into a chat and a
      // long section would crowd out the notes it is there to carry. The line
      // span above is what a recipient uses to read the rest.
      excerpt: clip(sec.raw, 1200),
    };
  };

  const noteSection = (headEl) => {
    if (!S.ui || !headEl) return false;
    const target = sectionTarget(headEl);
    if (!target) return false;
    endMode();
    beginDraft(target, target.excerpt);
    return true;
  };

  const add = (target, note) => {
    const it = makeItem(target, note);
    S.items.push(it);
    if (S.ui) { paint(); renderList(); }
    emit();
    return it;
  };

  const remove = (id) => {
    S.items = S.items.filter(i => i.id !== id);
    if (S.selId === id) S.selId = null;
    if (S.ui) { paint(); renderList(); }
    emit();
  };

  const clear = () => {
    S.items = []; S.selId = null;
    if (S.ui) { paint(); renderList(); }
    emit();
  };

  // Update an existing note in place. The target is not touched: a note is
  // edited, a passage is re-selected, and conflating the two would silently
  // move an anchor the reader believed was pinned.
  // `target` is optional and only written when it names something: an ordinary
  // edit hands back the note's own target, which is the same object it already
  // had, and a re-aim hands back the new one. Guarded on `type` because
  // editNote falls back to `{}` for a note that somehow has none, and writing
  // that would turn "no target" into "a target of no kind".
  const update = (id, note, target) => {
    const it = S.items.find(i => i.id === id);
    if (!it) return null;
    it.note = String(note || '').trim();
    if (target && target.type) it.target = target;
    it.editedAt = new Date().toISOString();
    if (S.ui) { paint(); renderList(); }
    emit();
    return it;
  };

  // ── Selection: one current note, chosen from either side ──────────────────
  // The list and the document are two views of the same set, so selecting in
  // one selects in the other. Passing null clears it.
  const select = (id, opts = {}) => {
    S.selId = S.items.some(i => i.id === id) ? id : null;
    if (S.ui) { paint(); renderList(); }
    emit();
    const it = S.items.find(i => i.id === S.selId);
    if (it && opts.scroll !== false) scrollToTarget(it);
  };

  const scrollToTarget = (it) => {
    const t = it.target;
    // A region scrolls by its own rect rather than by the element under its
    // corner: the corner element can be a wrapper spanning the whole page, and
    // scrolling that into view goes somewhere the reader did not draw.
    if (t.type === 'region' && t.rect) {
      win().scrollTo({ top: Math.max(0, t.rect.y - 80), behavior: 'smooth' });
      return;
    }
    if (t.type === 'page') return;
    const e = elementOf(t);
    if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Which note, if any, sits under a click. Client coordinates. The SMALLEST
  // matching rect wins, so a text quote inside a picked element beats the
  // element that contains it rather than being unreachable behind it.
  const hitTest = (x, y) => {
    let best = null, bestArea = Infinity;
    const w = win(), idx = textIndex(S.doc.body), px = x + w.scrollX, py = y + w.scrollY;
    for (const it of S.items) for (const r of rectsFor(it.target, idx)) {
      if (px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
      const area = Math.max(1, r.w) * Math.max(1, r.h);
      if (area < bestArea) { bestArea = area; best = it.id; }
    }
    return best;
  };

  // ── Serialization ─────────────────────────────────────────────────────────
  // The subject override wins; the document is the fallback, and it may be
  // absent. After disable() S.doc is null and this falls back to the realm's
  // own document, which a kit running in a bare window (a test's stub, a
  // worker-like host) does not have. Guarding costs one `||` and is the
  // difference between a late 'annotate:change' listener reporting an empty
  // title and one throwing inside someone else's event dispatch.
  // Where the reader is actually LOOKING, which is not always where the file
  // lives. Under a toss the subject is a frame, so its own location addresses
  // a blob the reader cannot re-open; the top window's address is the toss,
  // which names the ref and the page and opens again in one tap. That is the
  // half a note about the page as a whole depends on: "this page, here, now".
  const viewUrl = () => {
    const w = (S.doc && S.doc.defaultView) || window;
    try { if (w.top && w.top !== w && w.top.location.href) return w.top.location.href; } catch { }
    try { return w.location.href || ''; } catch { return ''; }
  };

  const docMeta = () => {
    const d = S.doc || window.document || null;
    const w = d && d.defaultView;
    const url = (window.Annotate.subject && window.Annotate.subject.url) || (w ? w.location.href : '');
    const view = viewUrl();
    return {
      title: (window.Annotate.subject && window.Annotate.subject.title) || (d && d.title) || '',
      url,
      // Only when it says something the source URL does not.
      view: (/^https?:/.test(view) && view !== url) ? view : '',
    };
  };

  // THE PREAMBLE: which document, read where, and what the block below is a
  // reading of. `lead` is the one line that differs between the set and a
  // single note, and it is the only place the two are allowed to differ.
  const mdHead = (lead) => {
    const { title, url, view } = docMeta();
    const L = [`# Notes — ${title || 'untitled page'}`, ''];
    if (url) L.push(url);
    // The live address, on its own line and labeled, so a set pasted into a
    // session says which page it is about without the reader restating it.
    if (view) L.push(`Viewed at: ${view}`);
    if (url || view) L.push('');
    L.push(lead, '');
    return L;
  };

  // ONE note's block, numbered by its place in the set. Shared by both
  // serializations rather than written twice: the card's single-note reading
  // and the set the footer copies have to be the same shape, and two builders
  // would drift apart on the first change either one needed.
  const itemMarkdown = (it, n) => {
    const L = [];
    const t = it.target;
    // NOT `describe`, and see the note there for why: this is a heading in a
    // document a model will read, so it spells the selector out, uses straight
    // quotes, and carries no glyphs.
    const head = t.type === 'text' ? `"${clip(t.quote.exact, 70)}"`
      // A section names itself. The head is the one line a reader scans, and
      // for a section the title IS the answer, where a css path would be the
      // same noise it is for an element.
      : t.type === 'section' ? `§ ${t.title || 'section'}`
      : t.type === 'element' ? `element ${t.selector || ''}`
      // A page note pins to nothing, on purpose: the head says so, and the
      // header above already carries which page is meant.
      : t.type === 'page' ? 'the page'
      : 'region';
    L.push(`## ${n}. ${head}`);
    if (elsewhere(it, docMeta())) L.push(`On: ${[it.page.title, it.page.url || it.page.view].filter(Boolean).join(' · ')}`);
    if (t.label) L.push(`Context: ${t.label}`);
    // A REGION SAYS ITS GEOMETRY, which the markdown never carried: the rect
    // rode only in the JSON, so the reading a model is handed described a
    // rectangle without saying where or how big. The width it was drawn at goes
    // with it, since document coordinates survive scrolling and not reflow and
    // the numbers mean nothing without it.
    if (t.type === 'region' && t.rect) {
      L.push(`Region: ${t.rect.w}\u00d7${t.rect.h} at ${t.rect.x},${t.rect.y}`
        + (t.viewport ? ` \u00b7 drawn at ${t.viewport.w}px wide` : '')
        + (t.covers ? ` \u00b7 covering ${t.covers}${t.covers >= COVERS ? ' or more' : ''} element${t.covers === 1 ? '' : 's'}` : ''));
    }
    // The address rides the paste: a model asked to change this passage can
    // act on the path, where the quote alone leaves it guessing which of
    // three identical phrases was meant.
    const addr = addressText(t);
    if (addr) L.push('Path: `' + addr + '`');
    L.push('');
    const body = t.type === 'text' ? (t.display || t.quote.exact) : (t.excerpt || '');
    // A section's body is MARKDOWN, so the blockquote carries `##` and pipes
    // and fences intact. That is the point of the target: what travels is the
    // thing that can be revised and put back.
    const lines = quoteLines(body);
    if (lines.length) {
      L.push(...lines);
      L.push('');
    }
    // The label is what separates the reader's OWN words from anything the
    // paste's recipient adds around them: without it, a note typed on the
    // page and commentary typed after pasting are indistinguishable
    // (field-tested 2026-08-08, and they were).
    L.push(it.note ? '**Note:** ' + it.note : '**Note:** (none)', '');
    return L;
  };

  const today = () => new Date().toLocaleDateString('en-CA');   // the reader's day, as 2026-12-25

  const toMarkdown = () => {
    const L = mdHead(`${window.plural(S.items.length, 'note')} · ${today()}`);
    S.items.forEach((it, i) => L.push(...itemMarkdown(it, i + 1)));
    return L.join('\n');
  };

  const jsonFor = (items) => {
    const now = docMeta(), { title, url } = now;
    return {
      schema: 'annotate/1',
      title, url,
      at: new Date().toISOString(),
      notes: items.map(it => ({ id: it.id, at: it.at, note: it.note, ...(elsewhere(it, now) ? { page: it.page } : {}), ...it.target })),
    };
  };

  const toJSON = () => jsonFor(S.items);

  // ── Outputs: copy, jot ────────────────────────────────────────────────────
  const fallbackCopy = (text) => {
    const d = S.doc || window.document;
    const ta = d.createElement('textarea');
    ta.setAttribute(UI_ATTR, '');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    d.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = d.execCommand('copy'); } catch { }
    ta.remove();
    return ok;
  };

  // Whether the clipboard took it.
  const writeClip = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return fallbackCopy(text); }
  };

  const copy = async (kind = 'md') => {
    const text = kind === 'json' ? JSON.stringify(toJSON(), null, 2) : toMarkdown();
    if (!await writeClip(text)) throw new Error('copy failed');
    return text;
  };

  // One note's WORDS, and nothing else. The set copies as markdown with each
  // note's quote, address and target above it, which is the right shape for
  // handing the review over and the wrong one for the commonest small errand:
  // taking the sentence you just dictated somewhere else. So this copies
  // `note` bare, with no heading, no quote and no address, and says so in its
  // title rather than leaving the reader to find out by pasting.
  // `btn` is the key that asked, so the answer lands where the finger was. It
  // is optional: the API exports this, and a caller with no button still copies.
  const copyNote = async (id, btn) => {
    const it = S.items.find(i => i.id === id);
    if (!it) return false;
    const text = it.note || '';
    // An empty note is a FAILURE to report, not a silence. Nothing reaches the
    // clipboard, and without a mark the reader pastes the last thing they
    // copied and blames the paste.
    const ok = !!text && await writeClip(text);
    flashCopy(btn, ok);
    return ok;
  };

  // Save the whole set as ONE jot (the markdown serialization), appended
  // through kits/lists.js: a fresh read, the append, then the save, so a
  // concurrent jot from another tab is never clobbered and the file's other
  // keys ride along.
  const JOT_PATH = 'lists/jot.json';
  const registry = () => (window.__app && window.__app.REGISTRY_REPO) || 'mehrlander/web-tools-private';

  // A kit this file asks for when it is needed: what it puts on `window`, or an
  // error that names the file.
  const need = async (path, name) => {
    if (!window[name] && window.gh?.load) await window.gh.load(path, { retry: true });
    if (!window[name]) throw new Error(path + ' did not load');
    return window[name];
  };
  // The registry, signed in.
  const client = (what) => {
    const token = window.GH.token();
    if (!token || !window.GH) throw new Error('no token: ' + what + ' need a signed-in shell');
    return new window.GH({ token, repo: registry(), ref: 'main' });
  };
  const asJob = (name, run) => window.GH.job(name, 'tap', run);

  const saveJot = () => asJob('Annotate: save a jot', async () => {
    if (!S.items.length) throw new Error('no notes to save');
    const reg = client('jots');
    if (typeof reg.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js', { retry: true });
    if (typeof reg.save !== 'function') throw new Error('gh-store.js unavailable');
    const L = await need('kits/lists.js', 'Lists'), { title } = docMeta();
    const item = {
      id: 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text: toMarkdown(),
      created_at: new Date().toISOString(),
    };
    await L.append(reg, JOT_PATH, item, `Jot "Notes — ${clip(title, 50)} (${S.items.length})" via annotate`);
    return item;
  });

  // Save each annotation that has words as its own note about this page's
  // file. The page must have a repo address (a blob URL or a toss); a quoted
  // passage rides as the note's anchor.
  const saveNotes = () => asJob('Annotate: save notes', async () => {
    const items = S.items.filter(it => !it.noteId && (it.note || '').trim());
    if (!items.length) throw new Error('no unsaved annotation has words to save');
    const reg = client('notes');
    await need('kits/repo-address.js', 'RepoAddress');
    const N = await need('kits/notes.js', 'Notes');
    // The file the note is about: the one its words were rendered from where the
    // page says so, else the page it was written on.
    const aboutOf = (it) => it.target.file || [it.page?.url, it.page?.view, viewUrl()].map(u => N.fromUrl(u)).find(Boolean);
    if (!items.every(aboutOf)) throw new Error('this page has no repo address to note against');
    const author = await N.author(reg);
    // Only a passage can be an anchor, so any other target leads the words.
    const saved = items.map(it => {
      const t = it.target, at = t.type === 'text' || t.type === 'page' ? '' : [describe(t, 90), addressText(t)].filter(Boolean).join(' · ') + '\n\n';
      return N.make({ about: aboutOf(it), text: at + it.note, author, anchor: t.type === 'text' ? t.quote : null });
    });
    await N.append(reg, saved);
    items.forEach((it, i) => { it.noteId = saved[i].id; });
    return saved;
  });

  // ── UI ────────────────────────────────────────────────────────────────────
  // Light chrome throughout (a field decision, 2026-08-08: no dark fills).
  // Contrast comes from borders and shadow; the highlight yellow is the accent.
  const Z = 2147482600;
  // The read surface's ceiling, in px. Named because two surfaces answer to it:
  // the box itself, and the editor that replaces it, which has to scroll at the
  // same place or a typed note and a dictated one behave differently for no
  // reason a reader could name.
  const VIEW_MAX = 172;
  const BTN = 'border:1px solid #d4d4d8;border-radius:6px;padding:3px 8px;font:600 11px/1.6 ui-sans-serif,system-ui;'
    + 'background:#f4f4f5;color:#27272a;cursor:pointer;';
  // Named because two places set it: the key at rest, and the flash putting it
  // back. A literal in both is a colour that drifts on the next edit to either.
  const COPY_IDLE = '#52525b';

  // ── One key shape for the whole header row ────────────────────────────────
  //
  // One look for every control in the row: a bare glyph on transparent
  // ground, with the spacing to tell the groups apart.
  //
  // WHAT CARRIES STATE INSTEAD IS THE FILL, which every one of them already
  // used and which the readings strip has used alone all along: yellow ground
  // and near-black ink when a control is on, nothing when it is off. That is
  // one signal doing one job, where an outline plus a fill was two saying the
  // same thing, and the lit key now reads as the only marked thing on the row
  // rather than as the darkest of five boxes.
  //
  // `background-color`, not the `background` shorthand: jsdom's cssstyle drops
  // a preceding `background` when a `border` shorthand is parsed later in the
  // same declaration, so a fill declared that way is invisible to the node
  // tests and only a browser ever sees it. The longhand survives, and says the
  // narrower true thing anyway. (The same note sat on the copy key, which is
  // where this shape came from.)
  const HEAD_KEY = 'box-sizing:border-box;min-height:30px;min-width:30px;'
    + 'display:flex;align-items:center;justify-content:center;gap:4px;padding:0 7px;'
    + 'background-color:transparent;border:0;border-radius:7px;cursor:pointer;'
    + 'color:' + COPY_IDLE + ';';
  // Lit is a fill and an ink, and that pair is the whole of it. Anything with
  // an on state on this row goes through here, so a sixth key cannot arrive
  // with a sixth reading of "on".
  const litKey = (b, on) => {
    if (!b) return;
    b.style.backgroundColor = on ? '#facc15' : 'transparent';
    b.style.color = on ? '#18181b' : COPY_IDLE;
  };

  // WHY AN ACT FAILED, on a line of the card until the next press on it. What
  // worked shows on the key or in the list.
  const say = (msg, e) => {
    if (S.saidEl) { S.saidEl.textContent = msg; S.saidEl.style.display = msg ? 'block' : 'none'; }
    if (msg) window.__note?.(e || new Error(msg), { where: 'kits/annotate.js', why: msg });
  };

  const el = (tag, css, text) => {
    const e = uiDoc().createElement(tag);
    e.setAttribute(UI_ATTR, '');
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  };

  // Phosphor, the house icon set. The kit mounts into ARBITRARY documents (a
  // tossed page, any page the FAB rides), so it cannot assume the host loaded
  // an icon font: an unloaded one renders as empty boxes, which is why this
  // first shipped with text glyphs. Injecting the stylesheet is the better
  // answer than avoiding the convention, and it is skipped where the host
  // already has it.
  const ICONS = 'https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/regular/style.css';
  const ensureIcons = () => { iconsInto(S.doc); if (uiDoc() !== S.doc) iconsInto(uiDoc()); };
  const iconsInto = (d) => {
    if (!d || d.querySelector('link[data-annotate-icons], link[href*="phosphor"]')) return;
    const l = d.createElement('link');
    l.rel = 'stylesheet';
    l.href = ICONS;
    l.setAttribute('data-annotate-icons', '');
    l.setAttribute(UI_ATTR, '');
    d.head.appendChild(l);
  };
  // A button whose face is a Phosphor glyph. The name is kept on the element
  // so a mode change can swap it without rebuilding the button.
  const icon = (name, css, title) => {
    const b = el('button', css);
    const i = el('i', 'font-size:16px;line-height:1;');
    i.className = 'ph ph-' + name;
    b.appendChild(i);
    b._icon = i;
    if (title) b.dataset.titleTip = title;
    return b;
  };
  const setIcon = (btn, name) => { if (btn && btn._icon) btn._icon.className = 'ph ph-' + name; };

  const mountUI = () => {
    const d = uiDoc();
    // ONE surface: dismissing the card turns the annotator off. Two locks on
    // the whole card, both of them about a phone.
    //
    // NO NATIVE SELECTION ANYWHERE IN IT. Everything here is furniture: the
    // caption, the note rows, the chips, the painted buffer. A long press over
    // furniture means "select this word" to the browser, which is how a card
    // that runs a selection mechanism of its own ended up handing out the
    // platform's instead (field report, 2026-08-12). The read surface carried
    // this already; the card did not, and the card is what a thumb lands on.
    // The textarea opts back in below, since a keyboard needs a real caret.
    //
    // NO TOUCH GESTURES either, except where a child asks for one. A drag
    // starting inside the card must never reach the page under it: it scrolls
    // the document, and inside an in-app browser presented as a sheet, a
    // document that scrolls at its top edge is the gesture that dismisses the
    // sheet. The two scrolling boxes take `pan-y` back, with the chain
    // contained so reaching their end does not hand the rest to the page.
    //
    // DOCKED, the card is a band of its host rather than a thing over the page:
    // in flow, the host's width, no drag and no shadow. The launcher's bottom
    // panel is the host (alpineComponents/fab.js, the note dock), so a page
    // with a launcher writes notes in a band along the window's foot, the
    // page above it at its full width.
    const root = S.host
      ? el('div', 'position:relative;width:100%;font:13px/1.45 ui-sans-serif,system-ui;touch-action:none;')
      : el('div', `position:fixed;left:12px;bottom:12px;z-index:${Z};font:13px/1.45 ui-sans-serif,system-ui;`
        + 'touch-action:none;');
    // The selection lock is a RULE, in ensureStyle above, keyed on the same
    // attribute every piece of this card carries. Inline it did not survive:
    // the callout half is attribute-only, and the frame rewrites inline styles
    // on the text cell as it lays out.
    ensureStyle();

    // Panel: header / capture / list / footer, each its own band so the card
    // reads as a designed thing rather than a pile of buttons.
    const p = S.host
      ? el('div', 'display:none;flex-direction:column;width:100%;background:#fff;color:#27272a;overflow:hidden;')
      : el('div', 'display:none;flex-direction:column;'
        + 'width:min(360px,90vw);max-height:min(480px,70vh);background:#fff;color:#27272a;'
        + 'border:1px solid #e4e4e7;border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.16);overflow:hidden;');
    S.panel = p;

    // The header is the drag handle. A capture mode covers the page, so the
    // card has to be movable rather than dismissable: what it is in the way of
    // is exactly what you are trying to select.
    // 8px at the top so the gap above the title matches the 8px down either
    // side. The card's own 1px border counts on all four edges, so equal
    // padding is equal whitespace.
    const head = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 8px 6px;'
      + (S.host ? '' : 'cursor:move;') + 'touch-action:none;user-select:none;-webkit-user-select:none;');
    holdTouch(head, 'button');
    head.addEventListener('pointerdown', (e) => {
      if (S.host) return;                          // docked: nothing to move
      if (e.target.closest('button')) return;      // a chip is not a handle
      const r = root.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      // Switch off the bottom anchor once, so the two do not fight.
      root.style.bottom = 'auto';
      root.style.top = r.top + 'px';
      root.style.left = r.left + 'px';
      const move = (ev) => {
        const w = uiWin() || window;
        const maxX = Math.max(0, (w.innerWidth || 800) - r.width);
        const maxY = Math.max(0, (w.innerHeight || 600) - 44);
        root.style.left = Math.max(0, Math.min(maxX, ev.clientX - ox)) + 'px';
        root.style.top = Math.max(0, Math.min(maxY, ev.clientY - oy)) + 'px';
      };
      const up = () => {
        d.removeEventListener('pointermove', move);
        d.removeEventListener('pointerup', up);
        d.removeEventListener('pointercancel', up);
      };
      d.addEventListener('pointermove', move);
      d.addEventListener('pointerup', up);
      d.addEventListener('pointercancel', up);
      e.preventDefault();
    });

    // ON THE PAGE, the other reading of the same set. The card is where a note
    // is written and read; it is the wrong place to LOOK at a set, because the
    // list and the passages it is about cannot both be in frame. This folds the
    // list away and draws every note where it is pinned, which is the picture
    // worth screenshotting and the one the reader had to describe in words.
    S.placeBtn = icon('map-pin', HEAD_KEY);
    S.placeBtn.appendChild(el('span', 'font:600 11px ui-sans-serif,system-ui;white-space:nowrap;', 'On page'));
    S.placeBtn.addEventListener('click', () => showInPlace(!S.inPlace));
    head.appendChild(S.placeBtn);
    syncPlace();

    // THE EXPAND IS NOT HERE ANY MORE (2026-09-08). It sat on this row, where a
    // control means "the panel", and it never carried the panel: goDictate
    // assembles ONE note, the draft in the composer, and refuses outright when
    // there is none. Its behaviour was per-note and its position said per-card,
    // and a reader reading the position was reading it wrong.
    //
    // It is on each note's row now, beside that note's pencil, and on the
    // draft's caption, beside the words it would carry. What follows is the
    // comment that used to justify its place here, kept for its second half:
    //
    // OUT OF THE CARD. See goDictate: the card is where a note is spoken, the
    // dictation page is where it is read back and aimed, and this is the way
    // across.
    //
    // `arrows-out` rather than a chevron, and the reason outlived the chevron
    // it was written against. A caret on this row now means one thing, that the
    // key opens a menu in place (see aimCaret), so a second one meaning
    // open-elsewhere would spend the row's one unambiguous mark twice.
    //
    // HEAD_KEY, like every other key here. It was written with its own border
    // and white ground, which read as a button among keys that have neither,
    // and it is the wider of the two shapes.
    //
    // It costs the row nothing: the readings strip beside it flexes, so the
    // row stays one line from 320px up (measured 2026-09-08).

    // ONE CONTROL, NOT A ROW OF THEM. The aims were a segmented group of four
    // riding the title row, which is four permanent buttons for a choice made
    // once per note and left alone, and it is what pushed the row to the edge
    // of wrapping. A menu says the same thing in the width of one: the button
    // carries the aim in force, the list carries the alternatives, and the
    // alternatives cost nothing until asked for.
    //
    // It also answers the question a row of toggles could not. Arming Element
    // and then changing your mind meant knowing to tap the lit chip again, an
    // exit with nothing on screen naming it. `Page` is the resting position
    // here, so backing out is picking the top item rather than recalling a
    // gesture.
    //
    // THE FACE IS THE GLYPH, NOT THE WORD: with the word the row wraps at
    // 390px (measured 2026-09-06).
    //
    // The glyph carries the same state, now that the menu behind it teaches the
    // four marks, and it is not silent: the title and the aria-label say the
    // aim in full, and syncChips writes both.
    //
    // 40px BUYS BACK HALF A ROW, NOT A ROW. This button goes 83 to 43;
    // collapsing `Notes 3 ⌄` to its count and chevron is another 48, taking the
    // row's unshrinkable width from 380 to 292. One line at 390 (333 of room)
    // and at 360 (306). At 320 (270) it still wraps, which is the honest
    // answer: the readings strip alone is 126px of fixed keys, and no
    // relabelling fits five controls into that.
    S.aimBtn = el('button', HEAD_KEY + 'margin-left:auto;gap:2px;'
      + 'font:600 11px ui-sans-serif,system-ui;white-space:nowrap;');
    S.aimGlyph = el('i', 'font-size:15px;line-height:1;');
    S.aimGlyph.className = 'ph ' + AIM_ICON.page;
    S.aimBtn.appendChild(S.aimGlyph);
    // THE CARET IS WHAT MAKES A GLYPH A MENU. It is the one mark on the row
    // saying this key opens something rather than doing something, which is
    // work the outline never did: an outline said "control", and every key here
    // is a control. Muted by opacity so it follows the key into the lit state
    // rather than staying pale on a yellow ground.
    const aimCaret = el('i', 'font-size:11px;line-height:1;opacity:.55;');
    aimCaret.className = 'ph ph-caret-down';
    S.aimBtn.appendChild(aimCaret);
    S.aimBtn.dataset.titleTip = 'What the next note is about: Page';
    S.aimBtn.setAttribute('aria-label', S.aimBtn.dataset.titleTip);
    S.aimBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleAim(); });
    head.appendChild(S.aimBtn);

    // The menu hangs off the CARD, not the body, and is positioned inside it.
    // The panel clips (it needs overflow:hidden for its corners), so the list
    // cannot live in the header; `root` is the card's outer fixed box and has
    // no overflow, so a child of it escapes the panel and still travels with
    // the card. Absolute-in-root rather than fixed-with-coordinates is the
    // whole point: see placeAim.
    S.aimMenu = el('div', 'display:none;position:absolute;z-index:' + (Z + 2) + ';'
      + 'min-width:196px;background-color:#fff;border:1px solid #e4e4e7;border-radius:10px;'
      + 'box-shadow:0 10px 26px rgba(0,0,0,.14);overflow:hidden;padding:3px;');
    // EACH ROW WEARS THE GLYPH THE LAUNCHER MENU PUTS ON THE SAME AIM. The two
    // controls start the same four modes and looked nothing alike: the fab's
    // row is four glyphs and no words, this one was four words and no glyph, so
    // a reader who learned the aims in one place recognised none of them in the
    // other. The glyph is now the constant and the words are the elaboration.
    //
    // The icon column is fixed at 18px so the labels line up whatever glyph
    // sits beside them, and it aligns to the LABEL's line rather than to the
    // centre of the two-line stack, which would float it between the two.
    const aimItem = (label, hint, glyph, title, fn) => {
      const b = el('button', 'display:flex;align-items:flex-start;gap:8px;'
        + 'width:100%;box-sizing:border-box;text-align:left;background-color:transparent;border:0;'
        + 'border-radius:7px;padding:6px 9px;cursor:pointer;color:#3f3f46;');
      b._glyph = el('i', 'flex:0 0 18px;font-size:16px;line-height:16px;'
        + 'margin-top:1px;text-align:center;color:#71717a;');
      b._glyph.className = 'ph ' + glyph;
      const text = el('div', 'display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0;');
      b._label = el('span', 'font:600 12px ui-sans-serif,system-ui;', label);
      b._hint = el('span', 'font:400 10.5px ui-sans-serif,system-ui;color:#a1a1aa;', hint);
      text.appendChild(b._label);
      text.appendChild(b._hint);
      b.appendChild(b._glyph);
      b.appendChild(text);
      b.dataset.titleTip = title;
      b.addEventListener('click', (e) => { e.stopPropagation(); closeAim(); fn(); });
      S.aimMenu.appendChild(b);
      return b;
    };
    // PAGE LEADS, and it is the only item that starts a note rather than
    // arming a gesture: there is nothing to aim at, so the draft opens on the
    // tap. It is also the way OUT of any mode, which is the whole reason the
    // resting position is named rather than implied.
    S.pageChip = aimItem('Page', 'no part: this page as a whole', AIM_ICON.page,
      'Note this page as a whole: no selection, the address rides the note',
      () => { endMode(); notePage(); });
    S.modeChips = {
      pick: aimItem('Element', 'tap an element, then + note', AIM_ICON.pick,
        'Tap to select an element, then + note (pick Page to back out)',
        () => S.mode === 'pick' ? endMode() : startPick()),
      // CONDITIONAL, and it is the only item that is. The others work on any
      // page; this one needs a kits/md-doc.js render to aim at, and an item
      // that offers to aim at prose it cannot resolve is the dead control the
      // section menu already refuses to be.
      //
      // Its label, hint AND glyph are placeholders here: syncChips overwrites
      // all three from the declared kind, which is the only thing that knows
      // whether the render is markdown or whatever declares next.
      section: aimItem('Section', 'tap a section, then + note', AIM_ICON.section,
        'Tap a section of the document, then + note (pick Page to back out)',
        () => S.mode === 'section' ? endMode() : startPick({ aim: 'section' })),
      region: aimItem('Region', 'drag a rectangle, then + note', AIM_ICON.region,
        'Drag a rectangle, then + note (pick Page to back out)',
        () => S.mode === 'region' ? endMode() : startRegion()),
    };
    root.appendChild(S.aimMenu);
    p.appendChild(head);

    // THE SELECTION BAR: what the card has recognized, and the one tap that
    // turns it into a note. Hidden until a selection has been staged.
    S.selBar = el('div', 'display:none;align-items:center;gap:6px;margin:0 8px 8px;'
      + 'background:#fefce8;border:1px solid #fde68a;border-radius:9px;padding:5px 6px 5px 9px;');
    S.selQuote = el('div', 'flex:1;min-width:0;color:#854d0e;font:italic 11.5px/1.35 ui-sans-serif,system-ui;'
      + 'overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;');
    S.selBar.appendChild(S.selQuote);
    const selGo = el('button', 'flex:0 0 auto;border:1px solid #eab308;border-radius:7px;'
      + 'background:#facc15;color:#18181b;padding:4px 9px;cursor:pointer;'
      + 'font:700 11px ui-sans-serif,system-ui;white-space:nowrap;', '+ note');
    selGo.dataset.titleTip = 'Note the text you selected';
    // pointerdown is where a tap outside the selection collapses it, so the
    // default is refused here exactly as it is on the floating chip. The staged
    // target would survive either way; the selection the reader can still see
    // should survive too, since a control that clears what it is pointing at
    // reads as having missed.
    selGo.addEventListener('pointerdown', (e) => e.preventDefault());
    selGo.addEventListener('click', () => noteSelection());
    S.selBar.appendChild(selGo);
    const selX = icon('x', 'flex:0 0 auto;border:0;background:none;color:#a16207;cursor:pointer;'
      + 'padding:2px;display:flex;align-items:center;', 'Forget this selection');
    selX.addEventListener('pointerdown', (e) => e.preventDefault());
    selX.addEventListener('click', () => {
      setSelection(null);
      const s = win() && win().getSelection();
      if (s) s.removeAllRanges();
    });
    S.selBar.appendChild(selX);
    p.appendChild(S.selBar);

    // Compose: the panel IS the input surface, and by default it is a DISPLAY
    // rather than an input. Speaking fills it; the keyboard opens only if the
    // double tap asks for it. Appears only while a draft is staged.
    S.compose = el('div', 'display:none;flex-direction:column;gap:5px;padding:0 8px 8px;');
    S.compCap = el('div', 'color:#a16207;font-size:11px;font-style:italic;');

    // The read surface: committed text, then the interim in muted italic. Not
    // an input, so tapping it summons nothing.
    // Radius only on the bottom corners, and no top border: the punctuation
    // bar sits directly on top of it with the seam shared, so the two read as
    // one control rather than a strip of buttons floating above a box.
    // The height is WHOLE LINES, not a fraction of the viewport. 22vh landed
    // wherever it landed, which on a phone was five and a half lines: the box
    // ended mid-glyph and the newest line, the one being spoken, was the half.
    // Six lines of 26px, plus the 7px padding and the 1px border on each side,
    // which is why box-sizing is stated rather than inherited: under the
    // border-box every host page sets, the padding comes OUT of the height and
    // 170px was 5.92 lines. Measured by the scenario, not reasoned about.
    S.compView = el('div', 'flex:1;min-width:0;box-sizing:border-box;'
      + `min-height:68px;max-height:${VIEW_MAX}px;overflow-y:auto;background:#fff;`
      // Scrolls, so it takes vertical panning back from the card's lock, and
      // keeps the overscroll to itself.
      + 'touch-action:pan-y;overscroll-behavior:contain;'
      + 'border:0;padding:7px 9px;'
      // Bigger than the card's other type: this is the surface being dictated
      // INTO, read at arm's length while speaking rather than leaned over.
      + 'font:17px/26px ui-sans-serif,system-ui;color:#18181b;white-space:pre-wrap;word-break:break-word;');
    // The read surface is PAINTED by the kit (Dictate.paint), not written to
    // directly, so the buffer, the hypothesis, the caret and the selection all
    // render here exactly as they do in the stage's bar. What this file owns
    // is the gestures over it.
    S.compHint = el('span', 'color:#a1a1aa;', 'Listening. Double-tap or hold to type.');
    S.compBody = el('span', '');
    S.compView.appendChild(S.compBody);
    S.compView.appendChild(S.compHint);
    // No native selection anywhere in the card, which is what buys the right to
    // run a selection of our own. The rule is in ensureStyle; this element only
    // adds the context menu, which no stylesheet can refuse.
    S.compView.addEventListener('contextmenu', (e) => e.preventDefault());
    // The handles are measured against the layer, so scrolling the text under
    // them leaves them behind. Repaint on scroll rather than trying to offset:
    // one source of position beats two that must agree.
    S.compView.addEventListener('scroll', () => { if (S.dict && S.dict.range) paintDraft(); });

    // The editor, focused on open, which is the one moment the keyboard is
    // wanted. openEditor pins it to the frame's measured height, so the card
    // holds still through the switch and back. It is the one child that opts
    // out of the card's locks: a keyboard needs a real caret, a real
    // selection, and a scroll of its own. box-sizing is stated, since the
    // pinned height is the frame's own.
    S.compTa = el('textarea', 'display:none;box-sizing:border-box;min-height:68px;'
      + 'background:#fff;color:#18181b;border:0;padding:8px 10px;'
      + 'font:17px/1.5 ui-sans-serif,system-ui;resize:none;overflow-y:auto;'
      + 'touch-action:pan-y;overscroll-behavior:contain;');
    S.compTa.placeholder = 'Note…';
    S.compTa.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEditor(); });
    // PUTTING THE KEYBOARD AWAY IS LEAVING EDIT MODE. On a phone the
    // keyboard's own key is a blur and nothing else, so the blur is the way
    // out and the row needs no button for it.
    //
    // Nothing is lost on the way: closeEditor writes the textarea back to the
    // buffer, so a blur from switching apps, tapping the page, or reaching for
    // a chip on the card all keep the words and simply end the typing.
    S.compTa.addEventListener('blur', () => { if (S.editing) closeEditor(); });
    S.compTa.addEventListener('input', () => sizeEditor());

    // The punctuation PAD, a column down the right-hand side of the text
    // rather than a strip across the top of it. Three reasons, all about a
    // thumb rather than about layout. A right-edge column is where a thumb
    // already rests on a phone, so a mark is reachable without crossing the
    // screen. Vertically stacked keys can be tall AND wide, where six across
    // a narrow card could only be narrow. And three of them, rather than six,
    // means each is big enough to hit without looking.
    //
    // The other three ride a SHIFT. `.` `,` `?` carry ordinary prose; `;` `!`
    // `¶` are the ones reached for deliberately, and a deliberate mark can
    // afford a deliberate second tap. The toggle is momentary in feel but
    // sticky in fact: it stays until tapped back, since a reader inserting a
    // paragraph break often wants another.
    const PRIMARY = [{ m: '.' }, { m: ',' }, { m: '?' }];
    const SHIFTED = [{ m: ';' }, { m: '!' }, { m: '¶', icon: 'paragraph', title: 'New paragraph' }];
    // With a selection live the pad has a better job than inserting marks:
    // fixing the casing the recognizer got wrong, which is the correction a
    // selection is most often made FOR. Same three keys, same thumb, no new
    // control anywhere on the card.
    const CASING = [{ c: 'upper', label: 'AB', title: 'Upper case' },
                    { c: 'lower', label: 'ab', title: 'Lower case' },
                    { c: 'title', label: 'Ab', title: 'Capitalise' }];
    const padSet = () => (S.dict && S.dict.hasSelection) ? CASING
      : S.compShift ? SHIFTED
      : PRIMARY;
    S.compShift = false;
    // The punctuation column is one grid cell holding four stacked keys, with
    // hairlines of its own by the same means.
    S.compPunct = el('div', 'display:grid;grid-template-rows:repeat(4,1fr);gap:1px;background:#e4e4e7;');

    // Every control is a CELL in one grid now, so no key carries a border or a
    // radius of its own: the frame owns both, and the hairlines between cells
    // are the grid's own background showing through a 1px gap. That is the
    // whole trick behind "continuous", and it beats per-cell borders, which
    // double up wherever two cells meet and have to be unset edge by edge.
    const key = (bg) => 'border:0;background:' + (bg || '#fafafa') + ';color:#3f3f46;'
      + 'cursor:pointer;display:flex;align-items:center;justify-content:center;'
      // overflow:hidden per cell, because a cell that outgrows its column
      // paints over its neighbour rather than pushing it.
      + 'font:600 19px/1 ui-sans-serif,system-ui;padding:0;min-height:38px;overflow:hidden;';
    // The BOTTOM ROW is shorter than the mark keys. The marks are aimed at by
    // a thumb over and over inside one note; the five actions along the bottom
    // are hit once each, so they can give their height back to the words. All
    // five have to carry it, including the delete key, which is why this is a
    // constant and not a suffix on four of them: the grid row takes the
    // tallest cell, so one key still at 38 held the whole row there.
    const CROW = 'min-height:30px;';
    const keys = [];
    for (let i = 0; i < 3; i++) {
      const b = el('button', key());
      // pointerdown, not click: a tap must not blur or scroll before the mark
      // registers, and the engine restart is already async.
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const spec = padSet()[i];
        if (!S.dict) return;
        if (spec.c) { S.dict.recase(spec.c); paintDraft(); return; }
        S.dict.punct(spec.m);
        // A shifted mark drops the shift, the way a phone keyboard does: the
        // sticky case is the one the reader asked for by tapping again.
        if (S.compShift) { S.compShift = false; paintPunct(); }
      });
      keys.push(b);
      S.compPunct.appendChild(b);
    }
    S.compShiftBtn = el('button', key('#f4f4f5') + 'font-size:13px;letter-spacing:.04em;');
    S.compShiftBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // While a selection is live this key drops it, which is the way back to
      // the marks: the pad and the selection are one state, so one key ends
      // both rather than leaving a mode with no exit.
      if (S.dict && S.dict.hasSelection) { S.dict.clearRange(); S.compArmed = null; paintDraft(); return; }
      S.compShift = !S.compShift; paintPunct();
    });
    S.compPunct.appendChild(S.compShiftBtn);

    // Backspace takes the BOTTOM-RIGHT CORNER, under the punctuation column and
    // beside the save key. It sat inside that column, which put the one
    // destructive key in the middle of the inserting ones; the corner is the
    // furthest cell from a mark, still under the same thumb, and the frame's
    // two most consequential keys now sit together where the eye ends up. Red
    // on a tinted cell, because a slip should be recognizable as a slip.
    S.compBack = icon('backspace', key('#fef2f2') + CROW + 'color:#dc2626;',
      'Delete the last word (dictation keeps running)');
    S.compBack._icon.style.fontSize = '18px';
    S.compBack.addEventListener('pointerdown', (e) => { e.preventDefault(); S.dict && S.dict.backWord(); });

    // One painter for the pad, so the shift state has exactly one reading.
    paintPunct = () => {
      const sel = !!(S.dict && S.dict.hasSelection);
      const set = padSet();
      keys.forEach((b, i) => {
        const spec = set[i];
        b.textContent = '';
        // THE GLYPH IS BUILT HERE, not swapped. These keys are plain buttons
        // rather than icon() buttons, since most faces are a character; so
        // there was no `_icon` for setIcon to reach and the one key that
        // wanted a glyph, `¶`, painted EMPTY (measured 2026-08-15, jsdom, the
        // shifted set's third cell). Clearing the text above removes any
        // previous glyph with it, so building the element is also the only way
        // that survives a swap back.
        b._icon = null;
        if (spec.icon) {
          const ic = el('i', 'font-size:19px;line-height:1;');
          ic.className = 'ph ph-' + spec.icon;
          b.appendChild(ic);
          b._icon = ic;
          b.style.fontSize = '';
        } else { b.textContent = spec.label || spec.m; b.style.fontSize = spec.c ? '15px' : '19px'; }
        b.dataset.titleTip = spec.title || ('Insert ' + spec.m);
        b.style.background = sel ? '#eff6ff' : '#fafafa';
      });
      S.compShiftBtn.textContent = sel ? '✕' : (S.compShift ? 'abc' : '·!¶');
      S.compShiftBtn.dataset.titleTip = sel ? 'Drop the selection' : 'The other three marks';
      S.compShiftBtn.style.background = sel ? '#eff6ff' : (S.compShift ? '#fef9c3' : '#f4f4f5');
    };
    paintPunct();

    // The bottom row of the frame. It was a free-standing strip under a boxed
    // text area with gaps all round, which is three floating groups where the
    // reader sees one instrument: the marks down the right, the actions along
    // the bottom, and the words in the middle. They are one grid now, hairline
    // to hairline, and the text area is the hole in the middle of it.
    const CBTN = key() + CROW;
    const grow = (b) => { if (b._icon) b._icon.style.fontSize = '18px'; return b; };
    if (hasDictation()) {
      S.compMic = grow(icon('microphone', CBTN, 'Dictate (tap again to stop)'));
      S.compMic.addEventListener('click', () => S.dict && S.dict.toggle());
    }
    // What it makes room for is the one thing a voice buffer could not do. A
    // recognizer mishears a whole phrase, and the delete key takes words one at
    // a time; undo takes the mutation, which is the unit the mistake arrived
    // in. The stack is kits/dictate.js's (whole snapshots, caret included), so
    // both surfaces that drive that buffer get it, not just this card.
    S.compUndo = grow(icon('arrow-counter-clockwise', CBTN, 'Undo the last change'));
    S.compUndo.addEventListener('click', () => { if (S.dict && S.dict.undo()) paintDraft(); });
    S.compRedo = grow(icon('arrow-clockwise', CBTN, 'Redo'));
    S.compRedo.addEventListener('click', () => { if (S.dict && S.dict.redo()) paintDraft(); });
    // THE STITCH AND ITS STEP-BACK, as on pages/dictate.html: a pause
    // mid-sentence writes a full stop and the engine capitalizes after it,
    // and kits/dictate.js `stitch()` closes that break as one edit. Which
    // break cannot be guessed, so it is two taps. The first arms it and
    // paints a marker in the seam it would close (the caret's break where the
    // caret is on one, the newest otherwise); the second commits. Step back
    // moves the marker to the break before, and changes nothing. Any touch on
    // the words, a tap on the marker, or a change in the text puts the arm
    // down.
    //
    // The caret the arm places is on LOAN (kits/dictate.js jumpBack): the
    // commit hands it back to the end, so the next thing said lands where
    // the reader is speaking. The cursor pad still moves it while armed, and
    // the marker follows, since it is read off the caret at every paint rather
    // than stored.
    S.compJump = grow(icon('caret-double-left', CBTN,
      'Step the caret back to the previous sentence break, without changing anything'));
    S.compJump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (S.dict && S.dict.jumpBack()) paintDraft();
    });
    S.compStitch = grow(icon('arrows-in-line-horizontal', CBTN, ''));
    S.compStitch.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!S.dict) return;
      if (S.compMend) { S.dict.stitch(); S.compMend = false; paintDraft(); return; }
      if (!S.dict.canStitch) return;
      // Arming with no caret placed walks one back rather than only lighting
      // the marker where the reader is: with the caret resting at the end,
      // step back would otherwise land on the very seam already marked, a tap
      // that changed nothing. A caret the reader placed arms in place.
      if (S.dict.stitchAim === 'back') S.dict.jumpBack();
      S.compMend = true;
      paintDraft();
    });
    // THE CURSOR PAD. Press it and drag: the button does not move, the CARET
    // does. On a phone the only way to place a caret was to touch the text at
    // the place you were aiming at, which puts a thumb over the two words
    // either side of it, and a second tap there takes the word instead of
    // moving anything. So the one gesture for "put it between these two" hid
    // its own target and had a homonym. Here the finger is somewhere else
    // entirely and the eye stays on the text, which is the whole trick: what
    // travels is a virtual point that starts wherever the caret already is.
    // touch-action:none is what makes the drag WORK on a phone rather than
    // scrolling the page under it, the same reason the region cover carries
    // it: without it the browser claims the gesture before the second move.
    S.compPad = grow(icon('crosshair', CBTN + 'touch-action:none;',
      'Press and drag to move the cursor, or an armed selection edge'));
    bindCursorPad(S.compPad);
    S.compSave = grow(icon('check', CBTN + 'background:#facc15;color:#18181b;', 'Save note'));
    S.compSave.addEventListener('click', saveDraft);

    // ── The frame ────────────────────────────────────────────────────────
    // One grid, and the text area is the hole in the middle of it:
    //
    //     ┌────┬────┬────┬────┬────┬────┬────┬────┐
    //     │                                  │ .  │
    //     │             the words            │ ,  │
    //     │                                  │ ?  │
    //     │                                  │·!¶ │
    //     ├────┼────┼────┼────┼────┼────┼────┼────┤
    //     │mic │ ↶  │ ↷  │ ⇤  │ ⟷  │ ⌫  │ ✓  │ ⌖  │
    //     └────┴────┴────┴────┴────┴────┴────┴────┘
    //
    // Flexible columns plus a fixed one, so the right column and the
    // corner under it are the same width and the border never jogs. The
    // hairlines are the grid's own background through a 1px gap, which is why
    // no cell carries a border: two adjacent borders would double, and every
    // seam would have to be unset by hand.
    //
    // THE PAD TAKES THE CORNER, and it is the cell that most wants one: it is
    // the only control here that is held and dragged rather than tapped, and a
    // corner is where a thumb rests without covering anything. Undo and redo
    // sit inboard of the microphone, in the order every platform writes them,
    // and delete stays beside save. Every cell in the row is placed EXPLICITLY
    // rather than left to flow, so a missing microphone (a browser with no
    // recognizer) cannot slide the whole row one column left.
    //
    // SEVEN flexible columns: at the card's 351px on a phone that is a 40px
    // key, the floor the full page accepts at 320.
    const GRID_LINE = '#e4e4e7';
    // minmax(0,1fr), not 1fr: a plain 1fr floors at the cell's min-content
    // and shoves the rest of the row sideways.
    const frame = el('div', 'display:grid;grid-template-columns:repeat(7,minmax(0,1fr)) 46px;gap:1px;'
      + `background:${GRID_LINE};border:1px solid #d4d4d8;border-radius:10px;overflow:hidden;`);
    S.compFrame = frame;
    S.compView.style.gridColumn = '1 / 8';
    S.compTa.style.gridColumn = '1 / 9';
    frame.appendChild(S.compView);
    frame.appendChild(S.compTa);
    frame.appendChild(S.compPunct);
    const place = (node, col) => { node.style.gridColumn = String(col); frame.appendChild(node); };
    // An absent mic still holds its column, and the blank that holds it is kept
    // on S: edit mode hides the row cell by cell, and a filler nobody could
    // reach would have stayed behind as one grey stripe under the textarea.
    S.compFill = S.compMic ? null : el('div', key() + 'cursor:default;');
    place(S.compMic || S.compFill, 1);
    place(S.compUndo, 2);
    place(S.compRedo, 3);
    place(S.compJump, 4);
    place(S.compStitch, 5);
    place(S.compBack, 6);
    place(S.compSave, 7);
    place(S.compPad, 8);

    // The frame sits inside a bare positioned wrapper, and the WRAPPER is the
    // handles' layer. It has to be a second element: the frame clips its own
    // overflow to keep the corners round, and a selection pin routinely hangs
    // above the first line or below the last, where clipping would cut it in
    // half. The wrapper neither clips nor scrolls, so a ball may sit in the
    // white space beside the card. Listeners are delegated, since the painter
    // rebuilds the handles on every repaint.
    const stack = el('div', 'position:relative;');
    S.compStack = stack;
    stack.addEventListener('pointerdown', (e) => {
      const t = e.target;
      // THE WAY OUT OF THE ARMED STITCH is the marker itself. A confirm step
      // with no cancel is a trap: the stitch key commits on its second tap, so
      // it cannot also be the escape. Tapping the bar changes nothing.
      if (t && t.closest && t.closest('[data-mend]')) {
        e.preventDefault(); e.stopPropagation();
        S.compMend = false;
        paintDraft();
        return;
      }
      // Arming a pin and nothing else. The arrows and their confirm key used to
      // be handled here; the pad moves the armed edge now, and tapping the
      // pinhead again is still how it is put down.
      const edge = t && t.closest && t.closest('[data-edge]');
      if (edge) {
        e.preventDefault(); e.stopPropagation();
        const which = edge.getAttribute('data-edge');
        S.compArmed = (S.compArmed === which) ? null : which;
        paintDraft();
      }
    });
    stack.appendChild(frame);
    // Bound here rather than beside the view, because the pointerup listener
    // needs the stack: a tap on a handle has to reach the same tap counter as
    // a tap on a word, and a handle is not inside the scrolling box.
    bindComposeGestures(S.compView, S.compBody, stack);
    // THE CAPTION IS A ROW, so the draft's own expand can sit on it. The
    // caption names what these words are about, which makes it the one place
    // in the composer where a control means "this note" rather than "this
    // card": the same reason the expand left the header.
    const capRow = el('div', 'display:flex;align-items:center;gap:6px;');
    S.compCap.style.flex = '1';
    S.compCap.style.minWidth = '0';
    capRow.appendChild(S.compCap);
    S.outBtn = icon('arrows-out', 'border:0;background:none;cursor:pointer;padding:2px;'
      + 'display:flex;align-items:center;color:#a16207;',
      'Open these words on the dictation page, where they can be read back and sent'
      + ' (beside this page where there is room for both, otherwise by leaving for it)');
    S.outBtn._icon.style.fontSize = '14px';
    S.outBtn.addEventListener('pointerdown', warmDictate);
    S.outBtn.addEventListener('click', () => goDictate(S.outBtn));
    capRow.appendChild(S.outBtn);
    S.compose.appendChild(capRow);
    S.compose.appendChild(stack);
    p.appendChild(S.compose);

    // ── The set
    // ─────────────────────────────────────────────────────────────
    // Its controls ride the header, so the card has one row of them. Built
    // here, beside the readings they belong to, and inserted into the header
    // above.
    S.readBar = el('div', 'display:none;flex:1;justify-content:center;gap:2px;align-items:center;');

    // THREE SMALL KEYS, not a control bar. The readings were a full-width
    // segmented group, first with words in it and then with glyphs, and both
    // spent most of a 360px row on a choice that is made in one tap and
    // remembered: a slab of button across the card for three states, one of
    // them lit. Once the cells were glyphs the frame was the only thing left
    // claiming that much room, so the frame goes. What is left is three keys
    // the size of the Copy key beside them, and the lit one says which reading
    // is showing.
    //
    // The tap target is the honest cost: about 30px square rather than the
    // 110px cell a stretched group gave, which is under the 44px a platform
    // guideline asks for. Taken deliberately, since the row was carrying more
    // weight than the decision on it, and the keys sit apart from every other
    // control with nothing crowding them.
    S.readGroup = el('div', 'display:flex;gap:2px;align-items:stretch;');
    // HEAD_KEY, like everything else on this row. These three were already the
    // bare shape and the outlined controls have come to meet them; what changes
    // here is only the height, 26 to 30, so five keys line up rather than three
    // sitting slightly short beside two. It also grows the tap target, which
    // the note below concedes is the honest cost of a small key.
    const readChip = (key, glyph, title) => {
      const b = icon(glyph, HEAD_KEY);
      b._icon.style.fontSize = '15px';
      b.dataset.titleTip = title;
      b.addEventListener('click', () => setReading(key));
      S.readGroup.appendChild(b);
      return b;
    };
    S.readChips = {
      notes: readChip('notes', 'list-bullets', 'The notes as a working list'),
      md: readChip('md', 'markdown-logo', 'The set as markdown, exactly as Copy hands it over'),
      json: readChip('json', 'brackets-curly', 'The set as annotate/1 JSON, exactly as Copy hands it over'),
    };
    // How many, on the reading that shows them. Inside the key, after the
    // glyph, so it lights with it.
    S.countEl = el('span', 'font:400 11px ui-sans-serif,system-ui;opacity:.7;', '');
    S.readChips.notes.appendChild(S.countEl);

    S.readBar.appendChild(S.readGroup);
    head.insertBefore(S.readBar, S.aimBtn);

    // WHERE NOTES COME FROM, on the card of an empty set: the one gesture no
    // control can carry, selecting text on the page, and a key for each aim the
    // header's menu holds. A press runs the menu row's own act, and syncChips
    // keeps both faces the same.
    S.empty = el('div', 'display:none;margin:0 8px 10px;padding:4px 8px;gap:10px;flex-direction:column;'
      + 'align-items:stretch;justify-content:center;flex-grow:1;flex-shrink:1;flex-basis:0;min-height:0;'
      + 'color:#52525b;font:14px/1.4 ui-sans-serif,system-ui;text-align:center;',
      'Select text on the page, or note:');
    const aims = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:6px;');
    S.emptyAims = [S.pageChip, S.modeChips.section, S.modeChips.pick, S.modeChips.region].map((item) => {
      const b = el('button', 'display:flex;align-items:center;gap:8px;min-height:40px;padding:4px 10px;'
        + 'border:1px solid #d4d4d8;border-radius:8px;background-color:#fff;color:#27272a;cursor:pointer;'
        + 'font:600 14px/1.2 ui-sans-serif,system-ui;text-align:left;');
      b._item = item;
      b._glyph = el('i', 'font-size:18px;line-height:1;color:#71717a;');
      b._label = el('span', '');
      b.appendChild(b._glyph);
      b.appendChild(b._label);
      b.addEventListener('click', (e) => { e.stopPropagation(); item.click(); });
      aims.appendChild(b);
      return b;
    });
    S.empty.appendChild(aims);
    p.appendChild(S.empty);

    S.listEl = el('div', 'overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;'
      + 'display:flex;flex-direction:column;gap:5px;min-height:0;padding:0 8px 8px;');
    p.appendChild(S.listEl);

    // A serialization is SHOWN, since a reader about to paste a set wants to
    // see what will land there. The copy key copies what is shown; its title
    // says which format. It stands outside the readings' group, past a gap of
    // its own, since it performs an errand where they choose a reading.
    S.serialCopy = icon('copy', HEAD_KEY + 'display:none;');
    S.serialCopy._icon.style.fontSize = '15px';
    S.serialCopy.addEventListener('click', () => copyShown());
    // OUTSIDE the readings group, and that is what centring costs. The three
    // keys sit in a span that takes the header's leftover width and centres
    // them in it, so anything sharing that span moves them when it comes and
    // goes: Copy is absent on the Notes reading, and inside the group its
    // absence would slide all three sideways on every switch into a
    // serialization. It rides between the group and the aim button instead.
    head.insertBefore(S.serialCopy, S.aimBtn);

    // The pane is now nothing but the bytes: its bar went up into the header.
    S.serial = el('div', 'display:none;flex-direction:column;padding:0 8px 8px;'
      + 'flex-grow:1;flex-shrink:1;flex-basis:0;min-height:0;');
    // NOT selectable, like everything else here. The card runs a selection
    // mechanism over the page, so a long press that hands out the platform's
    // own selection inside the card is the confusion the lock exists to
    // prevent; the copy key beside it is the errand a reader would have been
    // dragging across this text to do.
    S.serialPre = el('pre', 'flex:1;min-height:0;margin:0;overflow:auto;touch-action:pan-y;'
      + 'overscroll-behavior:contain;background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;'
      + 'padding:7px 9px;white-space:pre-wrap;word-break:break-word;color:#3f3f46;'
      + 'font:11.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;');
    S.serial.appendChild(S.serialPre);
    p.appendChild(S.serial);

    // What is left of the set's actions: the verbs that are neither a reading
    // nor a format.
    S.saidEl = el('div', 'display:none;padding:4px 10px;color:#b91c1c;font:12px/1.4 ui-sans-serif,system-ui;');
    S.saidEl.setAttribute('role', 'status');
    p.appendChild(S.saidEl);
    p.addEventListener('pointerdown', () => say(''));
    S.setActs = el('div', 'display:none;flex-wrap:wrap;align-items:center;gap:5px;'
      + 'padding:6px 8px;border-top:1px solid #f4f4f5;');
    const setAct = (label, title, fn, css) => {
      const b = el('button', BTN + (css || ''), label);
      b.dataset.titleTip = title;
      b.addEventListener('click', fn);
      S.setActs.appendChild(b);
      return b;
    };
    // THE ONE ACTION THAT REPORTS, and it reports on itself. Saving a jot is a
    // network write against a registry that can refuse it (no token, no
    // signed-in shell), and a silent refusal is the one failure here a reader
    // has no other way to notice: a copy that failed shows up on the paste, a
    // clear that failed leaves the notes on screen. The label carries it for
    // two seconds and goes back, so nothing is left claiming a stale success.
    const reportAct = (label, title, run) => {
      const b = setAct(label, title, async () => {
        if (b.disabled) return;
        b.disabled = true;
        clearTimeout(b._timer);
        b.textContent = 'Saving…';
        b.style.color = '#71717a';
        try {
          await run();
          b.textContent = 'Saved';
          b.style.color = '#15803d';
        } catch (e) {
          say(label + ' failed: ' + ((e && e.message) || e), e);
          b.textContent = 'Failed';
          b.style.color = '#b91c1c';
        } finally { b.disabled = false; }
        b._timer = setTimeout(() => { b.textContent = label; b.style.color = ''; }, 2000);
      });
      return b;
    };
    reportAct('Save jot', 'Save the set as one jot in the estate registry', saveJot);
    // Each annotation with words becomes a note about this page's file, a
    // quoted passage kept as the note's anchor (kits/notes.js).
    reportAct('Save notes', 'Save each annotation as a note about this file', saveNotes);
    // Tinted for what it does, and a single tap, which is the rule the row's
    // own trash key already follows: a destructive verb behind a confirmation
    // buys one safe tap at the cost of two on everything else.
    setAct('Clear', 'Remove every note in this set', () => clear(),
      'margin-left:auto;background:#fef2f2;border-color:#fecaca;color:#b91c1c;');
    p.appendChild(S.setActs);

    root.appendChild(p);
    (S.host || d.body).appendChild(root);
    S.ui = root;
    renderList();
  };


  const renderList = () => {
    if (!S.listEl) return;
    // The number alone, since the title beside it reads Notes.
    syncCount();
    S.listEl.textContent = '';
    // AN EMPTY LIST IS NOT A BAND. Its bottom padding separates the last note
    // from the card's edge; with no notes there is nothing to separate, and
    // the 8px stacked under the composer's own 8px and read as the card
    // being bottom-heavy. Measured with a draft open and nothing filed: 17px
    // below the frame against 9 down either side.
    S.listEl.style.paddingBottom = S.items.length ? '8px' : '0';
    // A NOTE BEING EDITED IS NOT ALSO A ROW: the composer is the note while
    // it is open, and the row comes back when the edit is saved.
    //
    // The number does not move with it. The note still exists, and a count
    // that dropped to 0 while its one note sat in the composer would be
    // reporting a deletion nobody asked for.
    const editing = S.draft && S.draft.editId;
    S.items.forEach((it, i) => {
      if (it.id === editing) return;
      const on = it.id === S.selId;
      const row = el('div', 'position:relative;display:flex;gap:8px;align-items:flex-start;'
        + `background:${on ? '#fffbeb' : '#fff'};border:1px solid ${on ? '#eab308' : '#ececee'};`
        + 'border-radius:10px;padding:7px 10px;cursor:pointer;');
      const body = el('div', 'flex:1;min-width:0;');
      const t = it.target;
      // The caption alone reserves room for the floating keys, so the quote
      // wraps clear of them while the note and the address below run the full
      // width. Reserving it on the ROW would indent every line of every note
      // for controls that are used once.
      //
      // Four keys at 27px each, plus the cluster's padding. The number has to
      // move with the count, or the newest key sits over the caption.
      body.appendChild(el('div', 'color:#a16207;font-size:11px;font-style:italic;'
        + 'margin-bottom:2px;padding-right:112px;',
        (i + 1) + '. ' + describe(t, 70)));
      body.appendChild(el('div', 'font-size:12.5px;color:#3f3f46;white-space:pre-wrap;', it.note || '(no note)'));
      // The address is shown, not just stored: seeing which paragraph a note
      // landed in is half of trusting that it landed on the right one.
      const addr = addressText(t);
      if (addr) {
        body.appendChild(el('div', 'margin-top:3px;color:#a1a1aa;word-break:break-all;'
          + 'font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;', addr));
      }
      // Each verb is its own key over the row, since a menu cannot be placed
      // inside a list that scrolls.
      //
      // They FLOAT rather than taking a column. A column would push the quote
      // in on every row forever to hold room for controls used once; floating
      // them costs the right end of one clipped line, which the quote is
      // already ellipsing, and buys the note its full width. That is the trade
      // the reader asked for in those words: obscure a little, block nothing.
      // The wash behind them is the row's own colour, so the cluster reads as
      // sitting on the note rather than punched through it.
      //
      // Remove is a single tap now, and it is tinted for it. A destructive
      // verb behind a menu was the older reasoning and it bought a second tap
      // at the cost of two on every edit and every copy; the honest exchange
      // is to make the key look like what it does, which is the same rule the
      // pad's backspace follows. It sits at the far end, furthest from the
      // pencil a reader is actually aiming at.
      const acts = el('div', 'position:absolute;top:4px;right:5px;display:flex;gap:1px;'
        + `background:${on ? 'rgba(255,251,235,.82)' : 'rgba(255,255,255,.82)'};`
        + 'border-radius:8px;padding:1px;');
      const act = (glyph, title, tint, fn) => {
        const b = icon(glyph, 'border:0;background:none;cursor:pointer;border-radius:7px;'
          + 'width:27px;height:24px;display:flex;align-items:center;justify-content:center;'
          + 'padding:0;color:' + tint + ';', title);
        b._icon.style.fontSize = '14px';
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
        return b;
      };
      acts.appendChild(act('pencil-simple', 'Edit this note', '#a1a1aa', () => editNote(it.id)));
      // THE EXPAND, on the note it expands. See the note where it used to sit,
      // in the header: it always carried one note and only its position said
      // otherwise.
      acts.appendChild(act('arrows-out', 'Open this note on the dictation page,'
        + ' where it can be read back and sent', '#a1a1aa', (b) => goDictate(b, it)));
      acts.appendChild(act('copy', 'Copy this note’s text', '#a1a1aa', (b) => copyNote(it.id, b)));
      acts.appendChild(act('trash', 'Remove this note', '#dc2626', () => remove(it.id)));
      row.appendChild(body);
      row.appendChild(acts);

      // Tapping a row toggles selection. Tapping the selected one again lets
      // go, which is the only way to clear it without hunting for blank page.
      row.addEventListener('click', () => select(on ? null : it.id));
      if (on) S.selRow = row;
      S.listEl.appendChild(row);
    });
    if (S.selRow && S.selId) {
      try { S.selRow.scrollIntoView({ block: 'nearest' }); } catch { }
      S.selRow = null;
    }
    // Every path that changes the set lands here, so this is the one place the
    // expanded readings have to be brought along: a note added while the JSON
    // is showing repaints the JSON, and the last note removed takes the whole
    // set band with it.
    syncBody();
  };

  // ── The draft: compose in the panel, not on the page ──────────────────────
  // Phone feedback (2026-08-08): the floating bubble was one surface too
  // many. A staged selection becomes a DRAFT: the panel flips to compose mode
  // (caption of what was selected, the input, dictation where the browser has
  // it) and returns to the list on save or cancel. While composing, an
  // element or region draft keeps its outline painted so what you selected
  // stays visible on the page.
  // The draft's text lives in the dictation buffer, which the editor edits and
  // speech appends to. One owner, so the two paths cannot disagree.
  const draftText = () => (S.editing && S.compTa ? S.compTa.value : (S.dict ? S.dict.text : ''));

  const paintDraft = () => {
    if (!S.compBody) return;
    const text = S.dict ? S.dict.text : '';
    if (window.Dictate && window.Dictate.paint) {
      window.Dictate.paint(S.compBody, {
        text, interim: S.compInterim || '',
        range: S.dict ? S.dict.range : null, armed: S.compArmed,
        // The armed stitch's seam, read fresh rather than stored: the caret
        // may have moved under the arm (step back, the pad), and the marker
        // has to follow. Null sweeps the bar the previous paint drew.
        mend: S.compMend && S.dict ? S.dict.stitchSeam : null,
        overlay: S.compStack,      // outside the scroll box, so nothing clips
        // A caret at the very end is a null range, so without this the one
        // place the pad can always reach is the one place it shows nothing.
        endCaret: true,
        // No arrow cluster: the pad drags an armed pin the same way it drags
        // the caret, so a pair of arrows chasing the pin around is furniture
        // for a job already done. The stage keeps them, having no pad.
        arrows: false,
        // And no pins once a mouse or a keyboard is in play: drag, shift-click
        // and shift-arrow do the extending, so the handles are furniture for a
        // job the platform's own gestures already do. The selection stays
        // painted; only the thing you would have tapped goes.
        handles: !S.precise,
      });
    } else { S.compBody.textContent = text; }
    S.compHint.style.display = (text || S.compInterim) ? 'none' : 'inline';
    // THE HINT IS WHERE THE GESTURE IS TAUGHT: a double tap or a press is the
    // way to the keyboard, and one nobody names is one nobody finds. It says
    // what the engine is doing, never that it listens when it does not. The
    // hint shows only while the buffer is empty, so every point on the
    // surface is canvas and a press anywhere opens the keyboard.
    S.compHint.textContent = !S.dict ? 'Double-tap or hold to type.'
      : S.dict.listening ? 'Listening. Double-tap or hold to type.'
      : S.compMic ? 'Tap the microphone to dictate, or double-tap here to type.' : 'Double-tap or hold to type.';
    // The pad belongs to dictation mode, not to the moment of speaking: the
    // keyboard carries its own punctuation, so typing mode hides it, and a
    // browser with no recognizer never shows it. The text box is a closed box
    // either way now that the pad sits beside it rather than on top of it, so
    // there is no shared seam to open and close.
    // THE MARKS COLUMN ANSWERS ITSELF. It already swaps to the casing keys when
    // a selection is live, and those are the one thing here a keyboard cannot
    // do: there is no key for "capitalise this". So the column goes on a
    // precise device only while there is nothing selected, which is exactly
    // when it is the marks, and every mark on it is a keystroke away.
    const marks = !S.editing && !!S.dict && (!S.precise || S.dict.hasSelection);
    S.compPunct.style.display = marks ? 'grid' : 'none';
    // With the marks away, the text spans the column they held: an empty cell
    // would show as a grey panel, since the grid's background is the
    // hairline. These two numbers move with the template.
    S.compView.style.gridColumn = marks ? '1 / 8' : '1 / 9';
    paintPunct();     // the pad's face follows the selection, so it repaints with the text
    // THE WHOLE CONTROL ROW BELONGS TO THE READ SURFACE. In edit mode it goes,
    // and this is the third answer to one question. First the row's cells were
    // hidden one at a time, which collapsed the row and slid the pencil into
    // the microphone's slot, so a green button in the mic's place read as a
    // live recorder. Then they were dimmed instead, on the rule that a grid
    // cell which disappears takes its column with it and the frame's border
    // must never jog. Both were arguments about which controls to keep, and the
    // honest answer is none: the keyboard brings its own delete, its own caret
    // and its own punctuation, so every key here is either a duplicate or a
    // control for the mode you are not in. Hiding the ROW cannot jog a border,
    // since there is nothing left beside it to line up with; the frame becomes
    // what it looks like, a plain box you are typing in.
    //
    // What that leaves out is Save, and deliberately: the way out of the
    // keyboard is the keyboard's own dismiss, which blurs the textarea and
    // returns the read surface with its own ✓ standing where it always is.
    const row = [S.compMic, S.compFill, S.compUndo, S.compRedo, S.compJump, S.compStitch, S.compBack, S.compSave];
    for (const b of row) { if (b) b.style.display = S.editing ? 'none' : 'flex'; }
    // THE PAD IS THE ONE CONTROL A POINTER MAKES POINTLESS. It exists because
    // touching the text to place a caret puts a thumb over the two words
    // either side of the target; a click has no such problem and lands on the
    // character. Undo, redo, delete and save stay on every device, since none
    // of them has a keyboard route here (the modifiers are left to the
    // platform), and the microphone is not an input-kind question at all.
    if (S.compPad) S.compPad.style.display = (S.editing || S.precise) ? 'none' : 'flex';
    // Save takes the corner the pad gave up. A hidden cell does not close its
    // column: the grid's own background IS the hairline, so an empty 46px cell
    // reads as a grey stripe in the bottom corner, which is the same defect the
    // marks column had when the row grew to five and the text span did not.
    if (S.compSave) S.compSave.style.gridColumn = S.precise ? '7 / 9' : '7';
    // Undo and redo say whether there is anything to undo. A key that is
    // always lit is a key you tap to find out, and finding out costs a
    // mutation on a buffer someone is dictating into.
    const step = (b, live) => {
      if (!b) return;
      b.disabled = !live;
      b.style.opacity = live ? '' : '.3';
      b.style.cursor = live ? 'pointer' : 'default';
    };
    step(S.compUndo, !!(S.dict && S.dict.canUndo));
    step(S.compRedo, !!(S.dict && S.dict.canRedo));
    step(S.compJump, !!(S.dict && S.dict.canJumpBack));
    if (S.compStitch) {
      const aim = S.dict ? S.dict.stitchAim : '';
      // Dimmed rather than gone where there is no break to close, so the keys
      // beside it stay where a thumb learned they are. It looks like the other
      // keys until it is ARMED: the amber is worth something only for the
      // state where it means "this tap commits".
      step(S.compStitch, !!aim || S.compMend);
      S.compStitch.style.background = S.compMend ? '#fef9c3' : '#fafafa';
      S.compStitch.style.color = S.compMend ? '#854d0e' : '#3f3f46';
      S.compStitch.dataset.titleTip = S.compMend
        ? 'Tap again to close the marked break: the full stop goes and the capital comes down. Tap the marker, or the words, to back out.'
        : aim === 'caret' ? 'Close the break your caret is on: the full stop goes and the capital comes down'
        : aim === 'back' ? 'Close the most recent sentence break: the first tap shows where, the second does it'
        : 'No sentence break to close. A full stop at the very end is the backspace\u2019s job.';
    }
    const listening = !!(S.dict && S.dict.listening);
    if (S.compMic) {
      // Red means live, the one convention every recorder shares. The glyph
      // stays a microphone: the state is the thing worth knowing.
      S.compMic.style.background = listening ? '#fef2f2' : '#f4f4f5';
      S.compMic.style.borderColor = listening ? '#dc2626' : '#d4d4d8';
      S.compMic.style.color = listening ? '#dc2626' : '#27272a';
      S.compMic.dataset.titleTip = listening ? 'Recording. Tap to stop.' : 'Dictate (tap again to stop)';
    }
  };

  // ── The keyboard, on a device that has one ────────────────────────────────
  // A DRAFT IS OPEN AND SOMEONE IS TYPING: the keys belong to the note. The
  // read surface is a display rather than an input, so it takes no keystrokes
  // of its own, and until now a desktop reader had to ask for a textarea
  // before a keyboard did anything. Nothing about a physical keyboard needs
  // asking: the fact that a printable key arrived IS the device saying it has
  // one, which is a better test than any media query, and it covers a keyboard
  // paired to a phone for free.
  //
  // What this does NOT do is retire edit mode. The textarea is what summons a
  // soft keyboard, and on a phone that is the whole point of it; this only
  // means the mode is unnecessary where a keyboard is already present.
  const EDITABLE = 'input,textarea,select,[contenteditable=""],[contenteditable="true"]';

  // ── The selection's anchor ────────────────────────────────────────────────
  // Extending a selection needs to know which END is being moved, and the
  // buffer holds {start, end} without saying. That is right: which end has the
  // focus is a fact about the gesture in progress, not about the text, so it
  // lives here and dies the moment anything else happens. Defaults read the
  // buffer, so a selection made by drag or long press extends from its far end
  // the first time shift is used on it, which is what every text box does.
  const dropAnchor = () => { S.selAnchor = S.selFocus = null; };
  const anchorOf = (d) => (S.selAnchor != null ? S.selAnchor
    : d.range ? d.range.start : d.text.length);
  const focusOf = (d) => (S.selFocus != null ? S.selFocus
    : d.range ? d.range.end : d.text.length);
  const extendTo = (d, to) => {
    const i = Math.max(0, Math.min(d.text.length, to));
    const a = anchorOf(d);
    S.selAnchor = a;
    S.selFocus = i;
    if (i === a) d.caretAt(a); else d.select(a, i);
  };

  const onKey = (e) => {
    // No draft, no target: the annotator is not a text editor at rest, and a
    // reader picking an element or reading the list is not writing.
    if (!S.draft || S.editing || !S.dict) return;
    // A key that reaches this handler is a physical keyboard, since the soft
    // one only exists inside the textarea, which returns above.
    const t = e.target, on = (sel) => !!(t && t.closest && t.closest(sel));
    if (on(EDITABLE)) return;   // the host's own field wins
    if (/^(Enter| )$/.test(e.key) && !e.ctrlKey && !e.metaKey && on('button,a[href],summary')) return;   // so does a key or a link
    S.precise = true;
    const d = S.dict;
    // THE THREE SHORTCUTS THIS CARD CLAIMS, and the only ones. Undo, redo and
    // word-delete were reachable on a phone (they are keys on the row) and by
    // no keystroke at all, which left a keyboard reader tapping a button for
    // the one operation every editor binds. Claiming them costs the platform
    // nothing here: with a draft staged there is no native editable focused,
    // so the browser's own undo has nothing to undo and its own word-delete
    // has nothing to delete.
    //
    // Both spellings of each, because the platforms disagree and the card does
    // not know which one it is on: cmd or ctrl for undo, alt or ctrl for the
    // word. Redo takes shift-Z and ctrl-Y, which covers the same split.
    const mod = e.ctrlKey || e.metaKey;
    const low = (e.key || '').toLowerCase();
    // Escape puts down a draft nothing was written in; one with words is saved
    // or left standing.
    if (e.key === 'Escape') {
      const it = S.items.find(i => i.id === S.draft.editId);
      if (draftText().trim() === (it ? it.note : '')) { e.preventDefault(); cancelDraft(); }
      return;
    }
    if (mod && e.key === 'Enter') { e.preventDefault(); saveDraft(); return; }
    if (mod && low === 'z') { if (e.shiftKey) d.redo(); else d.undo(); }
    else if (mod && low === 'y') d.redo();
    else if ((e.altKey || e.ctrlKey) && e.key === 'Backspace') d.backWord();
    else if (e.ctrlKey || e.metaKey || e.altKey) return;   // every other shortcut is the platform's
    else {
      onPlainKey(e, d);
      return;
    }
    // The three above share their tail: an edit invalidates the extension, and
    // undo restores a range of its own that the anchor would fight.
    dropAnchor();
    e.preventDefault();
    S.compArmed = null;
    paintDraft();
  };

  const onPlainKey = (e, d) => {
    const at = () => (d.range ? d.range.start : d.text.length);
    const end = () => (d.range ? d.range.end : d.text.length);
    // SHIFT EXTENDS, on the same four keys. A letter typed with shift is just
    // a capital, which is why the modifier guard above lets it through.
    const sh = !!e.shiftKey;
    const plain = (fn) => { dropAnchor(); fn(); };
    if (e.key && e.key.length === 1) plain(() => d.type(e.key));
    else if (e.key === 'Enter') plain(() => d.type('\n'));
    else if (e.key === 'Backspace') plain(() => d.erase());
    else if (e.key === 'ArrowLeft') {
      if (sh) extendTo(d, focusOf(d) - 1);
      else plain(() => d.caretAt(d.hasSelection ? at() : at() - 1));
    } else if (e.key === 'ArrowRight') {
      if (sh) extendTo(d, focusOf(d) + 1);
      else plain(() => d.caretAt(d.hasSelection ? end() : end() + 1));
    } else if (e.key === 'Home') {
      if (sh) extendTo(d, 0); else plain(() => d.caretAt(0));
    } else if (e.key === 'End') {
      if (sh) extendTo(d, d.text.length); else plain(() => d.caretAt(d.text.length));
    } else return;                                       // everything else is the page's
    e.preventDefault();
    S.compArmed = null;
    paintDraft();
  };

  // ── Gestures over the painted buffer ──────────────────────────────────────
  // Four, and no drag among them. A LONG PRESS selects the word under the
  // finger, or OPENS THE KEYBOARD where there is no word under it. A DOUBLE
  // TAP opens the keyboard with the caret where it landed. Tapping a HANDLE
  // arms it. The next tap in the text places the armed edge there.
  //
  // The press has two readings because the surface has two regions. Over
  // words, it takes the word. Off them it opens the keyboard, the double
  // tap's second door.
  //
  // Tap-to-arm rather than drag-to-extend is the point. Dragging a handle puts
  // the finger over the words being aimed at, which is the problem every
  // platform then patches with a floating magnifier; not dragging means
  // nothing to magnify. Two taps also survive a scroll, a mis-hit, and a
  // change of mind, none of which a drag does.
  //
  // The tap that lands with nothing armed COLLAPSES the selection to a caret
  // where it landed, so placing an insertion point costs the same gesture as
  // dismissing a selection and there is no third thing to learn.
  const LONG_MS = 450, SLOP = 10, DBL_MS = 300;

  const offsetFromPoint = (host, x, y) => {
    const d = host.ownerDocument, w = d.defaultView;
    let node = null, off = 0;
    if (d.caretRangeFromPoint) { const r = d.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
    else if (d.caretPositionFromPoint) { const p = d.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
    if (!node || !w || !window.Dictate) return null;
    // A point in the box's padding can resolve to a node OUTSIDE the painted
    // span (the box itself, the placeholder). offsetAt would walk its children
    // and answer with the buffer's length, which reads as a real position and
    // is not one. Every tap path already gates on hitsText, so this only ever
    // fires for the cursor pad, which aims at points nobody tapped.
    if (host.contains && node !== host && !host.contains(node)) return null;
    return window.Dictate.offsetAt(host, node, off);
  };

  // `surface` is the SCROLL BOX and `host` the painted span inside it. They
  // have to be two things: a span shrink-wraps to its text, so the blank
  // canvas below the last line belongs to the box, and listeners bound to the
  // span never saw a tap there at all. That was the whole of the bug, and it
  // is invisible from the code, since every tap that lands on words works.
  // Offsets still resolve against the span, which is what the painter built.
  //
  // `layer` is where the pointerUP is heard, and it has to be the wider one.
  // A pin sits OUTSIDE the scroll box, in the unclipped overlay, so a tap that
  // lands on one is invisible to a listener bound to the box: the tap after a
  // long press, which is exactly the tap that moves the armed edge, was being
  // eaten by furniture the selection had just painted. Found in a real
  // browser, which is the only place it can be found, since the pin has to
  // have a position for the finger to reach.
  function bindComposeGestures(surface, host, layer) {
    let timer = null, downX = 0, downY = 0, longFired = false, lastTap = 0, taps = 0;
    // A MOUSE DRAG SELECTS, the way it does in every text box ever shipped.
    // The tap-to-arm pins exist because a finger dragging a handle covers the
    // words it is aiming at; a pointer does not, and asking a desktop reader to
    // tap twice for what one drag has always done is the gesture model leaking
    // out of the case it was designed for. `anchor` is the offset the press
    // began on, and it is only ever set for a mouse: on touch the same drag
    // scrolls the box, which is the one thing that must not change.
    let anchor = null, dragging = false;
    const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
    S.pressEnd = clear;   // a card put away takes the press on it along
    // A tap on the canvas is a request to go back to the end and start
    // appending: it drops the selection, disarms, and puts the caret past the
    // last character, which in this buffer is the same state as having no
    // range at all. It is the one-tap way out of selection mode, and it reads
    // the way tapping past the text reads in any editor.
    //
    // WITH A PIN ARMED it means the opposite, and the two readings do not
    // compete. A tap in the text puts the armed pin where it landed; the blank
    // canvas past the last character is a place, not an absence, and the place
    // it names is the end. So "arm the end pin, tap past the text" is select-
    // to-end, which is the one extent with no other gesture: the last word is
    // often the shortest and the hardest to hit, and dropping the whole
    // selection was the reading a reader gets exactly once before distrusting
    // the canvas. The pin's LABEL is left alone, the same as an in-text tap
    // that crosses the other edge: one rule, which is that the armed pin goes
    // where you tapped.
    const toEnd = () => {
      if (S.compArmed && S.dict.hasSelection) {
        S.dict.moveEdge(S.compArmed, S.dict.text.length);
        paintDraft();
        return;
      }
      S.dict.caretAt(S.dict.text.length);
      S.compArmed = null;
      paintDraft();
    };

    on(surface, 'pointerdown', (e) => {
      if (S.editing || !S.dict || S.padDrag) return;   // the pad owns the pointer
      // ANY TOUCH ON THE WORDS ENDS A PENDING STITCH: the reader is looking
      // somewhere else.
      if (S.compMend) { S.compMend = false; paintDraft(); }
      downX = e.clientX; downY = e.clientY; longFired = false;
      dragging = false;
      if (e.pointerType === 'mouse') S.precise = true;
      else if (e.pointerType === 'touch') S.precise = false;   // a finger takes it back
      anchor = e.pointerType === 'mouse' ? offsetFromPoint(host, e.clientX, e.clientY) : null;
      // SHIFT-CLICK EXTENDS rather than places, and the drag that may follow
      // keeps the same fixed end. The click's own offset becomes the focus, so
      // shift-click then drag reads as one continuous adjustment, which is how
      // it behaves in a text box and how a reader corrects a selection whose
      // far end is off screen.
      if (anchor != null && e.shiftKey) {
        const fixed = anchorOf(S.dict);
        extendTo(S.dict, anchor);
        anchor = fixed;
        dragging = true;
        S.compArmed = null;
        paintDraft();
        return;                       // no long-press timer under a modifier
      }
      dropAnchor();
      clear();
      timer = setTimeout(() => {
        timer = null; longFired = true;
        // OFF THE TEXT, the press is a request for the keyboard, since the
        // canvas is a region of its own. Nothing is collapsed on the way.
        if (!window.Dictate.hitsText(host, downX, downY)) { openEditor(); return; }
        const i = offsetFromPoint(host, downX, downY);
        if (i == null) return;
        S.dict.selectWordAt(i);
        S.compArmed = null;
        paintDraft();
      }, LONG_MS);
    });

    on(surface, 'pointermove', (e) => {
      const far = Math.abs(e.clientX - downX) > SLOP || Math.abs(e.clientY - downY) > SLOP;
      if (timer && far) clear();
      // Past the slop with the button down, the drag is a selection. Under the
      // slop it is a click that wobbled, and turning that into a one-character
      // selection is how a text box feels twitchy.
      if (anchor == null || !e.buttons || !(far || dragging)) return;
      const i = offsetFromPoint(host, e.clientX, e.clientY);
      if (i == null) return;
      dragging = true;
      S.compArmed = null;
      // Collapsing back onto the anchor is a caret, not an empty selection.
      // Recorded as the anchor and focus too, so a shift-arrow after a drag
      // carries on from where the drag stopped rather than from the buffer's
      // idea of which end came first.
      S.selAnchor = anchor;
      S.selFocus = i;
      if (i === anchor) S.dict.caretAt(i); else S.dict.select(anchor, i);
      paintDraft();
    });

    on(surface, 'pointercancel', () => { clear(); anchor = null; dragging = false; });

    on(layer || surface, 'pointerup', (e) => {
      clear();
      // A drag ENDS here and claims the release: the tap logic below would
      // read it as a click and put a caret where the selection just finished.
      if (dragging) { dragging = false; anchor = null; taps = 0; return; }
      anchor = null;
      if (S.editing || !S.dict || longFired || S.padDrag) return;
      // Three kinds of target, and only two of them are part of a tap run: the
      // text surface, and the furniture the selection painted (a pin, an
      // arrow, the confirm key). Everything else in the layer, the pad and the
      // bottom row, ends the run and is handled by its own listener.
      const t = e.target;
      const pin = t && t.closest && t.closest('[data-edge]');
      if (!pin && !(surface.contains && surface.contains(t))) { taps = 0; return; }
      // Taps in a run, counted. A DOUBLE OPENS THE KEYBOARD, with the caret
      // where it landed; the long press takes the word, and select-all is the
      // editor's own gesture. ARMING ENDS A RUN: counting the tap on a pin as
      // well would make "tap a pin, then tap the text" a double.
      if (pin) { taps = 0; return; }
      const now = Date.now();
      taps = (now - lastTap) < DBL_MS ? taps + 1 : 1;
      lastTap = now;
      // Text or canvas is settled once, here, and both answers are a place:
      // the blank space past the last character is the END, which is what a
      // tap there has always meant. A caret-from-point that answers nothing on
      // a point hitsText called text is an anomaly rather than a gesture, and
      // reads as the same place.
      const onText = window.Dictate.hitsText(host, e.clientX, e.clientY);
      const i = onText ? offsetFromPoint(host, e.clientX, e.clientY) : null;
      // The double opens the keyboard from the canvas too. ONE RULE for
      // where: wherever the taps left the caret. On text that is the offset
      // under the finger; on the canvas the first tap already sent the caret
      // to the end.
      if (taps === 2) { taps = 0; openEditor(i == null ? undefined : i); return; }
      if (i == null) { toEnd(); return; }
      // A SINGLE TAP PLACES THE CARET, always: that is where the next spoken
      // words land.
      if (S.compArmed) S.dict.moveEdge(S.compArmed, i);
      else { S.dict.caretAt(i); S.compArmed = null; }
      paintDraft();
    });
  }

  // ── The cursor pad ────────────────────────────────────────────────────────
  // A relative pointer, not a scrubber: the drag moves a VIRTUAL POINT that
  // starts at the caret's own position on screen, and each move asks the
  // browser what offset sits under that point. Two things fall out for free
  // that arithmetic over the buffer would have had to reinvent: wrapped lines
  // (the point crosses them the way a finger would) and proportional type
  // (a narrow letter is a short step, a wide one a long step).
  //
  // The gain is under 1, so the thumb travels further than the caret. That is
  // the precision the pad exists for; at 1:1 it is a slower way to do what
  // touching the text already does.
  // BALLISTICS, the thing every pointing device does and no touch surface
  // offers: the gain depends on how fast the finger is moving. Creep and the
  // caret creeps, at well under 1:1, which is the precision the pad exists for;
  // flick and it runs ahead of the thumb, which is how a short button reaches a
  // long buffer. The pair is what makes the edges usable rather than a wall:
  // overshoot on a flick, then crawl back a character at a time, both without
  // lifting.
  //
  // Speed is measured per move event in px/ms and mapped onto the gain by a
  // straight ramp between two anchors. A curve would be defensible and is not
  // obviously better; a ramp is legible, and these three numbers are the whole
  // feel of the control, so they are worth being able to read.
  const PAD_SLOW = 0.45;   // gain at a crawl: 100px of thumb, 45px of travel
  const PAD_FAST = 2.4;    // gain at a flick: the run-ahead
  const PAD_V0 = 0.12;     // px/ms at or under which the crawl gain applies
  const PAD_V1 = 1.5;      // px/ms at or over which the flick gain applies
  const PAD_LINE = 1;      // lines moved per line-height of accumulated travel
  const PAD_EDGE = 6;      // px of scroll per move while pinned at an edge
  // No selection anywhere while a drag is live. The gesture is a press held
  // over a PAGE whose text the browser is perfectly willing to select under it,
  // which on a phone is what a long press MEANS: field-tested, and what came
  // back was a page full of blue. (The card's own lock is a rule in
  // ensureStyle; this one is applied to the host document for the length of a
  // drag and taken off again.)

  // WHAT THE PAD IS AIMING, in client coordinates: the armed pin if a pin is
  // armed, and the caret otherwise. One gesture, two subjects, and which one is
  // a state the reader set by tapping a pinhead. That is what let the arrow
  // cluster go: an armed edge is dragged exactly the way the caret is, so the
  // pad is the only control that moves anything, and there is no second thing
  // to learn or to look at.
  const padPoint = () => {
    const host = S.compBody;
    if (!host || !host.getBoundingClientRect) return null;
    if (S.compArmed && S.compStack) {
      const h = S.compStack.querySelector('[data-edge="' + S.compArmed + '"]');
      const hr = h && h.getBoundingClientRect ? h.getBoundingClientRect() : null;
      // The handle's box is a 32px target around a hairline bar; the bar is its
      // middle, and that is the pixel the offset is read from.
      if (hr && (hr.width || hr.height)) return { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 };
    }
    const c = host.querySelector('[data-d="caret"]');
    const r = c && c.getBoundingClientRect ? c.getBoundingClientRect() : null;
    if (r && (r.width || r.height)) return { x: r.left, y: r.top + r.height / 2 };
    const b = host.getBoundingClientRect();
    return b ? { x: b.right, y: b.bottom - 8 } : null;
  };

  // Drag mode says so, and says it OUTSIDE the card: everything but the note
  // dims, so the one surface that is still doing anything is the one lit. The
  // alternative was tinting the pad and nothing else, which is a 40px signal
  // for a gesture whose whole point is that the eye is somewhere else.
  const padScrim = (on) => {
    if (S.padScrim) { S.padScrim.remove(); S.padScrim = null; }
    if (!on || !uiDoc()) return;
    S.padScrim = el('div', `position:fixed;inset:0;z-index:${Z - 2};pointer-events:none;`
      + 'background:rgba(24,24,27,.38);');
    uiDoc().body.appendChild(S.padScrim);
  };

  function bindCursorPad(btn) {
    let from = null, d = null;   // d: the document this press was made in
    const noSelect = (e) => { e.preventDefault(); };
    const lit = (on) => {
      btn.style.background = on ? '#eff6ff' : '#f4f4f5';
      btn.style.borderColor = on ? '#bfdbfe' : '#d4d4d8';
      btn.style.color = on ? '#2563eb' : '';
      // The text box picks up the same blue: it is the thing being aimed at,
      // and the ring survives the dimming that everything else gets.
      // The ring goes on the FRAME: the text cell has no border of its own to
      // tint any more, and the thing being aimed is the instrument, not one
      // pane of it.
      if (S.compFrame) {
        S.compFrame.style.boxShadow = on ? '0 0 0 2px #2563eb' : '';
        S.compFrame.style.borderColor = on ? '#2563eb' : '#d4d4d8';
      }
      // The pins stand down for the length of the drag; see the rule in
      // ensureStyle. An ATTRIBUTE on the stack rather than a style on each
      // pin, because the painter rebuilds every pin on every repaint and a
      // repaint happens on every move of the drag.
      if (S.compStack) {
        ensureStyle();
        if (on) S.compStack.setAttribute('data-annotate-pad', '');
        else S.compStack.removeAttribute('data-annotate-pad');
      }
      padScrim(on);
    };
    const move = (e) => {
      if (!from || !S.dict || !S.compView) return;
      e.preventDefault();
      const box = S.compView.getBoundingClientRect();
      // The virtual point ACCUMULATES, one move at a time, each step scaled by
      // how fast that move was. An absolute mapping cannot accelerate: the
      // gain would have to be a property of the whole drag rather than of the
      // moment, and "flick then creep" is two moments.
      const t = (typeof e.timeStamp === 'number' && e.timeStamp) || Date.now();
      const dx = e.clientX - from.lx, dy = e.clientY - from.ly;
      const dt = Math.max(8, t - from.lt);
      const v = Math.hypot(dx, dy) / dt;
      const k = Math.min(1, Math.max(0, (v - PAD_V0) / (PAD_V1 - PAD_V0)));
      const gain = PAD_SLOW + (PAD_FAST - PAD_SLOW) * k;
      from.lx = e.clientX; from.ly = e.clientY; from.lt = t;
      // Clamped as it accumulates, not only where it is read. An unclamped
      // accumulator drifts far outside the box on a flick, and the drag back
      // then spends its first inch returning from somewhere the reader cannot
      // see, which reads as a dead control.
      from.x = Math.min(box.right - PAD_EDGE, Math.max(box.left + PAD_EDGE, from.x + dx * gain));
      from.y = Math.min(box.bottom - PAD_EDGE, Math.max(box.top + PAD_EDGE, from.y + dy * gain));
      // Vertical still lands on LINES rather than between them: the accumulated
      // travel is quantized to line-heights off the starting row, so a slow
      // drag steps one line at a time and a flick crosses several, both landing
      // on a line either way.
      const rows = Math.round((from.y - from.y0) / from.line) * PAD_LINE;
      const vy = from.y0 + rows * from.line;
      // Held against the edge, SCROLL rather than stop. The box shows six
      // lines and a dictated note runs longer than that, so a pad that could
      // only reach what happens to be visible would send the reader back to
      // touching the text for exactly the notes where that is worst.
      const el2 = S.compView;
      if (from.y >= box.bottom - PAD_EDGE && el2.scrollTop + el2.clientHeight < el2.scrollHeight) {
        el2.scrollTop += PAD_EDGE;
      } else if (from.y <= box.top + PAD_EDGE && el2.scrollTop > 0) {
        el2.scrollTop -= PAD_EDGE;
      }
      const cy = Math.min(box.bottom - PAD_EDGE, Math.max(box.top + PAD_EDGE, vy));
      const i = offsetFromPoint(S.compBody, from.x, cy);
      if (i == null) return;
      // An armed pin is what moves, if one is armed. Otherwise the caret, and
      // any selection collapses: a reader dragging the thing that places carets
      // has said which of the two they meant.
      if (S.compArmed) S.dict.moveEdge(S.compArmed, i);
      else S.dict.caretAt(i);
      paintDraft();
    };
    const up = (e) => {
      if (!from) return;
      from = null;
      S.padDrag = false;
      lit(false);
      S.padUp = null;
      d.removeEventListener('pointermove', move, true);
      d.removeEventListener('pointerup', up, true);
      d.removeEventListener('pointercancel', up, true);
      d.removeEventListener('selectstart', noSelect, true);
      d.body.style.userSelect = S.padPrevSelect || '';
      d.body.style.webkitUserSelect = S.padPrevSelect || '';
      d.body.style.touchAction = S.padPrevTouch || '';
      try { if (e) btn.releasePointerCapture(e.pointerId); } catch { }
    };
    holdTouch(btn);
    btn.addEventListener('pointerdown', (e) => {
      if (S.editing || !S.dict) return;      // the keyboard brings its own caret
      const at = padPoint();
      if (!at) return;
      e.preventDefault();
      const w = uiWin();
      const cs = w && w.getComputedStyle ? w.getComputedStyle(S.compView) : null;
      from = { x: at.x, y: at.y, y0: at.y, lx: e.clientX, ly: e.clientY,
               lt: (typeof e.timeStamp === 'number' && e.timeStamp) || Date.now(),
               line: (cs && parseFloat(cs.lineHeight)) || 26 };
      // The flag the rest of the composer reads: while a drag is live, the
      // text box's own tap handling stands down. It has to, and not only for
      // tidiness: a capture can be lost mid-gesture (a browser deciding the
      // touch was a scroll), and the box would then read the tail of a drag as
      // a tap and place the caret a second time, somewhere else.
      S.padDrag = true;
      lit(true);
      // Listeners on the DOCUMENT rather than on the button, the same pattern
      // the card's own drag uses. Pointer capture is best-effort and a lost
      // one must not strand the drag with the scrim up and the page locked.
      // The CARD'S document, which is where the pad and its pointer are.
      d = uiDoc();
      S.padUp = up;
      S.padPrevSelect = d.body.style.userSelect || '';
      S.padPrevTouch = d.body.style.touchAction || '';
      d.body.style.userSelect = 'none';
      d.body.style.webkitUserSelect = 'none';
      // And the document holds still. A pad drag is not a scroll, but the page
      // under it will happily take one, and a page that scrolls at its top
      // edge inside a sheet-presented in-app browser is the gesture that
      // dismisses the sheet. The lock is the length of the drag exactly.
      d.body.style.touchAction = 'none';
      d.addEventListener('pointermove', move, true);
      d.addEventListener('pointerup', up, true);
      d.addEventListener('pointercancel', up, true);
      d.addEventListener('selectstart', noSelect, true);
      try { btn.setPointerCapture(e.pointerId); } catch { }
    });
  }

  // `at` is an offset into the buffer to put the caret on, which the double
  // tap supplies: the reader has already pointed at the place they mean, and
  // opening the keyboard with the caret at the end would make them point again
  // through a textarea their thumb is now half covering.
  const openEditor = (at) => {
    if (!S.compose) return;
    // Flush BEFORE stopping. The phrase still on screen is part of what is
    // being edited, and stop() runs the engine's end handler, which clears the
    // interim: the other order opened the keyboard on a draft missing the
    // sentence the reader was looking at when they reached for the keyboard.
    // Same defect the stage's pencil had, found there and fixed in both.
    if (S.dict) S.dict.flush();
    // Remember whether the engine was running, so closing resumes what was
    // interrupted and starts nothing more.
    S.dictWasOn = !!(S.dict && S.dict.listening);
    stopDictation();
    // THE CARD HOLDS STILL THROUGH THE SWITCH. Measured before anything
    // moves: the editor takes the frame's current height and keeps it.
    const frameH = S.compFrame ? Math.round(S.compFrame.getBoundingClientRect().height) : 0;
    const viewH = S.compView ? Math.round(S.compView.getBoundingClientRect().height) : 0;
    S.editing = true;
    S.compTa.value = S.dict ? S.dict.text : '';
    S.compView.style.display = 'none';
    S.compTa.style.display = 'block';
    // 2px for the frame's own border, which the textarea sits inside. Below a
    // sane floor the measurement is not one (a card that is not laid out yet,
    // a headless run with no layout at all), so the static min-height stands.
    //
    // AND A CEILING, so the editor grows with its text the way the read surface
    // does. The floor is the card as it stands; the ceiling is the card the
    // SAME text would make in dictation, which is the floor plus whatever the
    // read surface had left before its own cap. Without it a typed note began
    // scrolling at whatever height the card happened to be when the keyboard
    // opened, while a dictated one ran on to VIEW_MAX: one buffer, two
    // behaviours, and no reason a reader could name for either.
    S.compTaBase = frameH > 40 ? frameH - 2 : 0;
    S.compTaMax = S.compTaBase ? S.compTaBase + Math.max(0, VIEW_MAX - viewH) : 0;
    S.compTa.style.height = S.compTaBase ? S.compTaBase + 'px' : '';
    sizeEditor();
    // Nothing to repaint on any control: paintDraft takes the whole row away,
    // so there is no button left wearing a face that has to be put back.
    paintDraft();
    S.compTa.focus();
    // THE CARET IS ONE CARET, in both directions. `at` wins when the double
    // tap supplies it, being the fresher placement. A live selection carries
    // across whole, so the keyboard's first character replaces what the red
    // one covered.
    //
    // A null range is the buffer's way of saying "the very end" (dictate.js
    // normalizes a caret there), which is also what an unplaced caret reads as,
    // and the two want the same answer.
    const r = S.dict ? S.dict.range : null;
    const end = S.compTa.value.length;
    const from = typeof at === 'number' ? { start: at, end: at } : (r || { start: end, end: end });
    const lo = Math.max(0, Math.min(end, from.start));
    const hi = Math.max(lo, Math.min(end, from.end));
    try { S.compTa.setSelectionRange(lo, hi); } catch { }
  };
  // Grow to the content, between the floor and the ceiling openEditor measured.
  // Measured from the floor each time rather than from the current height, or
  // the box would ratchet up and never come back down when text is deleted.
  const sizeEditor = () => {
    const ta = S.compTa;
    if (!S.editing || !ta || !S.compTaBase) return;
    ta.style.height = S.compTaBase + 'px';
    const want = ta.scrollHeight || 0;
    ta.style.height = Math.max(S.compTaBase, Math.min(S.compTaMax, want)) + 'px';
  };

  const closeEditor = () => {
    if (!S.editing || !S.dict) return;   // without kits/dictate.js the field is the only editor
    // The edit is the truth on the way out, so dictation resumes from it, AND
    // so does the caret. Read before the assignment, because setting the buffer
    // drops the range by design (the caller has taken the text over, so the old
    // offsets describe something else), and restored after, which is the whole
    // of "the red caret is where you left the keyboard". Without it, leaving
    // edit mode sent the caret to the end and the next spoken words landed
    // there rather than where the reader had been working.
    const s = S.compTa.selectionStart, e = S.compTa.selectionEnd;
    if (S.dict) {
      S.dict.text = S.compTa.value;
      if (typeof s === 'number') {
        if (s === e) S.dict.caretAt(s); else S.dict.select(s, e);
      }
    }
    S.editing = false;
    S.compTa.style.display = 'none';
    S.compTa.style.height = '';
    S.compTaBase = S.compTaMax = 0;
    S.compView.style.display = 'block';
    // The keyboard may still be up: a blur brought us here, but Escape and the
    // Escape does not, and a textarea that is hidden while focused leaves the
    // keyboard over a card that has moved on.
    try { S.compTa.blur(); } catch { }
    paintDraft();
    // Resume only if the keyboard interrupted a live engine. Coming back to
    // where you were is worth not charging for; being switched on is not.
    if (S.dictWasOn && S.dict && S.dict.available()) S.dict.start();
    S.dictWasOn = false;
  };

  const cancelDraft = () => {
    stopDictation();
    S.pressEnd?.();
    // Whether a row was folded away for an edit, read before the draft goes.
    // Every way out of an edit passes through here, and only one of them
    // (saveDraft) re-renders the list on its own, so putting the row back is
    // this function's job rather than each caller's.
    const wasEditing = !!(S.draft && S.draft.editId);
    const hadText = !!(S.draft && S.draft.target.type === 'text');
    S.draft = null;
    S.compMend = false;
    S.dictWasOn = false;
    if (S.draftBox) { S.draftBox.remove(); S.draftBox = null; }
    if (hadText && S.doc) paint();
    if (S.compose) {
      S.compose.style.display = 'none';
      S.editing = false;
      S.compTa.style.display = 'none';
      S.compTa.style.height = '';
      S.compTaBase = S.compTaMax = 0;
      S.compTa.value = '';
      S.compView.style.display = 'block';
      S.compPunct.style.display = 'none';
      // The row comes back with the draft, since S.editing is false by the
      // time anything reads it.
      for (const b of [S.compMic, S.compFill, S.compUndo, S.compRedo, S.compJump, S.compStitch, S.compBack, S.compSave, S.compPad]) {
        if (b) b.style.display = 'flex';
      }
      if (S.dict) S.dict.text = '';
      S.compInterim = '';
    }
    if (wasEditing) renderList();
  };

  // A draft is a new note OR an edit of one, and `S.draft.editId` is which.
  // Only the composer is shared: an edit never re-aims the
  // anchor, since a note is edited and a passage is re-selected, and conflating
  // the two would move a pin the reader believed was placed.
  // AN AIM TAKEN WHILE EDITING RE-AIMS THAT NOTE, and does not start another.
  // Until 2026-09-08 a note's aim was fixed at the moment it was created: every
  // path here ran cancelDraft first, so tapping Element while editing a note
  // discarded the edit and began a new note on the picked element, and a note
  // pointed at the wrong thing had to be deleted and retaken. The aim is a
  // property of the note, so it is editable like the words are.
  //
  // ONE FUNNEL, because every way of aiming already comes through here: a
  // selection, the page, a section, a picked element, a dragged region. The
  // rule is stated once and the six callers stay as they were.
  //
  // `fresh` is the one exception and belongs to exactly one caller: editNote
  // opens a DIFFERENT note, so carrying the edit in progress into it would put
  // one note's words on another's. Nothing else may pass it: a caller wanting
  // a blank draft simply has no edit open.
  const beginDraft = (target, caption, rectDoc, opts = {}) => {
    const carry = (!opts.fresh && S.draft && S.draft.editId)
      ? { editId: S.draft.editId, text: draftText() } : null;
    cancelDraft();
    S.draft = { target };
    if (carry) {
      S.draft.editId = carry.editId;
      if (S.dict) { S.dict.text = carry.text; S.dict.clearRange(); }
      caption = 'Editing: ' + caption;
    }
    if (rectDoc) {
      S.draftBox = el('div', `position:absolute;left:${rectDoc.x}px;top:${rectDoc.y}px;`
        + `width:${rectDoc.w}px;height:${rectDoc.h}px;pointer-events:none;z-index:${Z - 100};`
        + 'border:2px solid #f97316;background:rgba(249,115,22,.10);border-radius:4px;');
      S.doc.body.appendChild(S.draftBox);
    }
    paint();
    S.compCap.textContent = clip(caption, 110);
    S.compose.style.display = 'flex';
    S.panel.style.display = 'flex';
    // Docked, the card is only as visible as its host: the launcher's drawer
    // opens on this, since a pick or a region ends in a draft with the drawer
    // stepped aside for the page.
    if (S.host) announce('annotate:draft');
    // Deliberately NOT focusing anything: a focused input is a keyboard, and
    // the point of the voice-first compose surface is that half the viewport
    // stays the page you are annotating. Without kits/dictate.js the field is
    // all there is to write in.
    paintDraft();
    if (!S.dict) { openEditor(); S.compTa.value = carry?.text || ''; }
    if (carry) renderList();   // its row leaves the list again, now that it is the draft
    // Dictation is the DEFAULT mode, so "+ note" starts listening rather than
    // waiting to be asked twice. The tap that opened the draft is the user
    // gesture the recognizer needs, which is why this can start here at all
    // and could not from a timer or a mount.
    //
    // `listen: false` is the exception, and it belongs to exactly one caller:
    // a draft the reader did not ask for by aiming at something. Opening the
    // annotator from the launcher stages a page draft as the standing offer,
    // and an offer that switches the microphone on is a recorder nobody
    // started. Idle, the same draft is a question rather than a claim: dictate
    // it, type it, or ignore it and select a passage instead.
    if (!S.editing && opts.listen !== false && S.dict && S.dict.available()) S.dict.start();
  };

  const saveDraft = () => {
    if (!S.draft) return;
    const { target, editId } = S.draft;
    // Take the interim with it. Tapping save while the last phrase is still
    // grey is not a request to discard that phrase; it is a reader accepting
    // what is on screen.
    if (!S.editing && S.dict) S.dict.flush();
    const note = draftText();
    cancelDraft();
    // A note cleared while its words were edited is filed anew.
    const it = (editId && update(editId, note, target)) || add(target, note);
    select(it.id, { scroll: false });
  };

  // Reopen a saved note in the composer, its text loaded and the microphone
  // OFF. Idle for the same reason the launcher's staged draft is: an edit is a
  // correction, and a recorder that starts itself over words already written
  // is the one thing a reader cannot undo by not speaking. The mic is a tap
  // away and appends, which is what "say a bit more" should cost.
  const editNote = (id) => {
    const it = S.items.find(i => i.id === id);
    if (!it || !S.compose) return false;
    // The words of a new note are filed before this one opens. An edit left
    // open changes nothing.
    if (S.draft && !S.draft.editId && draftText().trim()) saveDraft();
    endMode();
    const t = it.target || {};
    // THE SAME WORDS THE LIST USES, shorter. They were two implementations and
    // differed for no reason a reader could name: the list marked a page note
    // with ▤ and this one did not, so one target read two ways depending on
    // which surface named it.
    const head = describe(t, 60);
    // An anchored note keeps its outline painted while it is edited, the same
    // as a fresh draft: what the note is ABOUT has to stay visible.
    const rect = t.type === 'text' ? null : rounded(rectFor(t));
    beginDraft(t, 'Editing: ' + head, rect, { listen: false, fresh: true });
    S.draft.editId = id;
    // After beginDraft, which clears the buffer through cancelDraft.
    if (S.dict) { S.dict.text = it.note || ''; S.dict.clearRange(); } else S.compTa.value = it.note || '';
    paintDraft();
    select(id, { scroll: false });
    return true;
  };

  // ── Dictation ─────────────────────────────────────────────────────────────
  // The engine is kits/dictate.js: a text buffer fed by speech, carrying the
  // four composition rules the prototype at dump/2026-08-08-paste.html
  // established (spoken punctuation is text, a tapped mark rides a
  // stop-restart cycle, a comma lowers the next capital, and the running
  // hypothesis is committable). It lived here until 2026-08-09 and moved out
  // unchanged; what the annotator keeps is the wiring, which is this file's
  // business and not the engine's.
  //
  // The kit is a hard dependency of dictation, not of the annotator: a page
  // that loads annotate.js without it still selects, notes, and serializes,
  // and simply never shows a microphone. So this reads window.Dictate at the
  // point of use rather than assuming the load chain ordered it.
  const hasDictation = () => !!window.Dictate && window.Dictate.available(win() || {});
  const stopDictation = () => { if (S.dict) S.dict.stop(); };

  // ── Selecting from the document side ──────────────────────────────────────
  // A highlight is the note, seen from the page, so tapping one selects it in
  // the list. A tap on bare page clears the selection, which is the gesture
  // people already expect from every list they have used.
  //
  // A CSS Custom Highlight paints without existing in the DOM, so there is
  // nothing to attach a listener to and no e.target to read: the hit has to
  // be computed from the click point against each note's live rects. That is
  // the cost of never rewriting the page's markup, and it is the right trade.
  const onDocClick = (e) => {
    if (S.mode || S.padDrag || !S.items.length) return;   // a mode or the pad owns the pointer
    const t = e.target;
    if (t && t.nodeType === 1 && t.closest && t.closest(`[${UI_ATTR}]`)) return;
    // A click that ends a drag-selection is not a tap on a highlight.
    const sel = win() && win().getSelection();
    if (sel && !sel.isCollapsed) return;
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) select(hit, { scroll: false });
    else if (S.selId) select(null);
  };

  // ── Mode: text selection (always armed while enabled) ─────────────────────
  let selBtn = null;
  const hideSelBtn = () => { if (selBtn) { selBtn.remove(); selBtn = null; } };

  // A live range → the text target a note would be pinned to, or null when the
  // selection has nothing anchorable in it. Computed at selection END rather
  // than when a button is tapped: the range is good now, and the tap that
  // reaches either button is the tap most likely to have ended the selection.
  const targetForRange = (range) => {
    const q = quoteFor(S.doc.body, range);
    if (!q) return null;
    // A drag that starts in inter-element whitespace has an ELEMENT for
    // startContainer; the block (and so the heading trail) should come from the
    // first selected node, not the container.
    const sc = range.startContainer;
    const startNode = sc.nodeType === 3 ? sc : (sc.childNodes[range.startOffset] || sc);
    const block = blockOf(startNode);
    const addr = addressFor(block, range);
    return { type: 'text', quote: q, display: displayFor(range),
             selector: addr.selector, span: addr.span, source: addr.source,
             label: block ? headingTrail(block) : '', ...fileOf(block) };
  };

  // THE CHIP IS REBUILT ONLY WHEN THE PASSAGE CHANGED.
  //
  // iOS collapses a selection as the default action of a tap, after this
  // timer, and the chip refuses pointerdown so that tapping it does not kill
  // the passage it offers to note. Rebuilt on every pointerup, the chip would
  // come back under the tap meant to dismiss it.
  const onSelectionEnd = () => {
    setTimeout(() => {
      if (S.mode || S.padDrag) return;          // a mode or the pad owns the pointer
      const d = S.doc, sel = win() && win().getSelection();
      if (!d) return;
      const nothing = () => { hideSelBtn(); };
      if (!sel || sel.isCollapsed || !sel.rangeCount) return nothing();
      const range = sel.getRangeAt(0);
      // Ignore selections inside our own UI.
      const anc = range.commonAncestorContainer;
      const ancEl = anc.nodeType === 1 ? anc : anc.parentElement;
      if (!ancEl || ancEl.closest(`[${UI_ATTR}]`)) return nothing();
      if (!d.body.contains(ancEl)) return nothing();
      const rect = range.getBoundingClientRect();
      if (!rect || (!rect.width && !rect.height)) return nothing();
      const target = targetForRange(range);
      if (!target) return nothing();

      // UNCHANGED AND ALREADY OFFERED: leave the chip standing rather than
      // replacing it with its own twin. Rebuilding it is what let the tap meant
      // to dismiss it rebuild it instead, on a chip that refuses pointerdown.
      //
      // Compared through targetForRange on both sides, since `exact` is cut
      // from the annotator's own text index, which carries no block breaks as
      // `String(sel)` does. `prefix` rides along so two identical passages in
      // different places are two passages.
      const was = S.sel && S.sel.quote;
      if (selBtn && was && was.exact === target.quote.exact && was.prefix === target.quote.prefix) return;
      hideSelBtn();
      setSelection(target);
      // DOCKED, the card's bar is the only offer: the launcher lights for a
      // selection and the drawer the card lives in is a tap away, so a chip at
      // the words would be the control the owner retired from the launcher
      // (2026-10-20), back again under another owner.
      if (S.host) return;
      // And the chip beside the text, which is the desktop's shorter path: the
      // pointer is already there. It spends the same staged target as the bar.
      const bx = Math.min(rect.right + 4, (win().innerWidth || 800) - 92);   // the pair is wider than the button was
      const by = Math.max(6, rect.top - 30);
      // The same pair the two aims carry. This chip already vanished when the
      // browser dropped the highlight, while the card's bar kept the staged
      // passage: one stage answering a tap two ways. The ✕ here is the half
      // that was missing, and it drops both at once.
      selBtn = offer('+ note', 'Note the text you selected', () => {
        setSelection(null);
        hideSelBtn();
        const s2 = win() && win().getSelection();
        if (s2) s2.removeAllRanges();
      });
      Object.assign(selBtn.style, { left: bx + 'px', top: by + 'px' });
      // The click reaches here by bubbling off the note button; the ✕ stops
      // before it. pointerdown is refused inside offer() for both, which is
      // what keeps a tap on either from collapsing the selection first.
      selBtn.addEventListener('click', () => noteSelection());
      d.body.appendChild(selBtn);
    }, 10);
  };

  // ── Mode: element pick ────────────────────────────────────────────────────
  // Is there a markdown render on the page at all? One query, run only when the
  // chips are being synced, which is a mode change or a declaration and never a
  // loop.
  // A DECLARED RENDER WITH SECTIONS IN IT, which is not the same test.
  // kits/md-doc.js stamps the attribute whether or not the source had any
  // headings, and a heading-less markdown file splits to nothing: the chip was
  // offered, every pick resolved to null, and nothing on the page lit up. An
  // aim that cannot hit anything is worse than an absent one, which is the
  // rule the chip was conditional for in the first place.
  //
  // THE QUERY LIVES IN kits/src-doc.js, the kit every kind declares
  // through; this reads it. Its two conditions are the kind declaring an aim
  // and the render having units for that aim to hit, so source code (which
  // declares and offers no aim, a line range being what a selection already
  // spans) correctly lights nothing here.
  //
  // IT ANSWERS WITH THE ROW, not a boolean. The chip's own strings said
  // "Section" on every page, which is the aim's implementation name and not
  // what the aim is about: a rendered document has a DOM structure and a
  // markdown structure over it at once, and only one of them has sections in
  // the sense meant here. The declaration carries its kind's vocabulary
  // (kits/md-doc.js, KIND), so the row labels itself and the next kind to
  // declare labels itself too, without this file learning a second set of
  // strings. docs/routes-kinds.csv is the owner of both.
  const declaredKind = () => {
    const sd = window.srcDoc;
    if (!sd || !sd.declaredIn) return null;
    const d = sd.declaredIn(S.doc);
    return d ? d.kind || null : null;
  };

  // What the button says, which is the aim in force. Null mode is `Page`, the
  // resting position, so the control always names something rather than going
  // blank between modes.
  //
  // The word is the TITLE now rather than the face: see the trigger below. It
  // is still the thing a hover and a screen reader get, and `Section` here is
  // the fallback only, since syncChips replaces it with the declared kind's own
  // label (`Markdown section`) whenever one is on the page. The two disagreed
  // in plain sight while the word was visible: the menu row read `Markdown
  // section` and the button beside it read `Section`.
  const AIM_LABEL = { pick: 'Element', region: 'Region', section: 'Section' };

  // And what it SHOWS. Three of these are the annotator's own, since Page,
  // Element and Region are aims no kind declares and no kind can take away.
  // `section` is a fallback for the window before a declaration is read;
  // docs/routes-kinds.csv owns the real one, carried on the kind as `aimIcon`.
  // They match alpineComponents/fab.js's launcher row glyph for glyph, which is
  // the whole point: one aim, one mark, wherever it is started from.
  const AIM_ICON = { page: 'ph-file', pick: 'ph-crosshair-simple',
                     section: 'ph-file-md', region: 'ph-frame-corners' };

  const syncChips = () => {
    for (const [k, b] of Object.entries(S.modeChips || {})) {
      const on = S.mode === k;
      b.style.backgroundColor = on ? '#facc15' : 'transparent';
      b.style.color = on ? '#18181b' : '#3f3f46';
      // The Section item is offered only where it has something to aim at.
      // Kept while its own mode runs, so a render that disappears mid-pick
      // cannot pull the exit out from under the reader.
      if (k === 'section') {
        const kind = declaredKind();
        b.style.display = (on || kind) ? 'flex' : 'none';
        if (kind) {
          if (b._label && kind.aimLabel) b._label.textContent = kind.aimLabel;
          if (b._hint && kind.aimHint) b._hint.textContent = kind.aimHint;
          if (b._glyph && kind.aimIcon) b._glyph.className = 'ph ' + kind.aimIcon;
          if (kind.label) b.dataset.titleTip = 'Note a ' + kind.unit + ' of this ' + kind.label.toLowerCase()
            + ' (pick Page to back out)';
        }
      }
    }
    for (const b of S.emptyAims || []) {
      const it = b._item;
      b._glyph.className = it._glyph.className;
      b._label.textContent = it._label.textContent;
      b.style.display = it.style.display === 'none' ? 'none' : 'flex';
      b.style.backgroundColor = S.mode && S.modeChips[S.mode] === it ? '#facc15' : '#fff';
    }
    const b = S.aimBtn;
    if (!b) return;
    const on = !!S.mode;
    // The declared kind gets the last word on both, for the same reason the
    // menu row takes it: on a markdown page the aim in force is a markdown
    // section, and neither `Section` nor a generic glyph is what it is.
    const kind = S.mode === 'section' ? declaredKind() : null;
    if (S.aimGlyph) {
      S.aimGlyph.className = 'ph '
        + ((kind && kind.aimIcon) || AIM_ICON[S.mode] || AIM_ICON.page);
    }
    b.dataset.titleTip = 'What the next note is about: '
      + ((kind && kind.aimLabel) || AIM_LABEL[S.mode] || 'Page');
    b.setAttribute('aria-label', b.dataset.titleTip);
    litKey(b, on);
  };

  // ── The aim menu ──────────────────────────────────────────────────────────
  // PLACED INSIDE THE CARD, from a DIFFERENCE OF TWO RECTS. It was placed on
  // the body at fixed coordinates read off the button, and on a phone that is
  // wrong the moment the reader pinch-zooms: the card's own position is
  // declarative (`position:fixed; bottom:12px`, which the browser keeps
  // consistent as the visual viewport moves under the layout one) while the
  // menu's was a number computed once and frozen. Whatever gap opens between
  // the space a rect is reported in and the space a fixed `top`/`left`
  // resolves into becomes a visible offset, and nothing corrects it, since the
  // menu is placed on open and never again. Reported from a device
  // 2026-08-27, with the list floating most of a screen from its button.
  //
  // Subtracting the card's rect from the button's cancels the question. Both
  // are read in the same space, whatever that space is, so the difference is
  // the button's offset INSIDE the card and nothing else, and an absolutely
  // positioned child of the card is laid out in exactly that space. Zoom, pan
  // and a dragged card all move the two together.
  const placeAim = () => {
    const b = S.aimBtn, m = S.aimMenu, root = S.ui;
    if (!b || !m || !root) return;
    const r = b.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const mw = m.offsetWidth || 196;
    const mh = m.offsetHeight || 0;
    // Right-aligned to the button, which sits at the row's right end, so the
    // menu grows inward across the card rather than off its edge.
    m.style.left = ((r.right - rr.left) - mw) + 'px';
    // Below the button by default, above it where the card is low enough that
    // below would leave the screen. The VISUAL viewport is what a zoomed
    // reader can actually see, and it is the one API that reports it; without
    // it the layout viewport is the honest fallback.
    const w = uiWin();
    const vv = w && w.visualViewport;
    const seenBottom = vv ? vv.offsetTop + vv.height : ((w && w.innerHeight) || 640);
    const below = r.bottom + 4;
    const flip = mh && (below + mh > seenBottom - 6);
    m.style.top = (flip ? (r.top - mh - 4) : below) - rr.top + 'px';
  };

  const closeAim = () => {
    if (!S.aimMenu || S.aimMenu.style.display === 'none') return;
    S.aimMenu.style.display = 'none';
    const d = uiDoc() || document;
    if (S.aimAway) { d.removeEventListener('pointerdown', S.aimAway, true); S.aimAway = null; }
    if (S.aimKey) { d.removeEventListener('keydown', S.aimKey, true); S.aimKey = null; }
  };

  const openAim = () => {
    const m = S.aimMenu;
    if (!m) return;
    syncChips();
    m.style.display = 'block';
    placeAim();
    const d = uiDoc() || document;
    // Capture phase, so a tap that lands on the page's own content closes this
    // before that content sees it. The menu's own nodes are excluded by
    // containment rather than by a flag, which survives a re-render.
    S.aimAway = (e) => { if (!m.contains(e.target) && e.target !== S.aimBtn && !S.aimBtn.contains(e.target)) closeAim(); };
    S.aimKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeAim(); } };
    d.addEventListener('pointerdown', S.aimAway, true);
    d.addEventListener('keydown', S.aimKey, true);
  };

  const toggleAim = () => {
    if (S.aimMenu && S.aimMenu.style.display !== 'none') return closeAim();
    openAim();
  };

  const endMode = () => {
    if (S.cleanupMode) S.cleanupMode();
    S.cleanupMode = null;
    S.mode = null;
    closeAim();
    syncChips();
  };

  // The "+ note" confirm chip the staged modes share with the text flow: the
  // gesture SELECTS, the chip is the moment the note begins. Nothing opens an
  // input uninvited.
  const NOTE_BTN = `position:fixed;z-index:${Z + 1};` + BTN
    + 'background:#facc15;border-color:#eab308;color:#18181b;box-shadow:0 3px 10px rgba(0,0,0,.25);';

  // THE OFFER IS A PAIR: take the note, or let the stage go.
  //
  // Three modes stage something, and each has a tap that drops it: a phone
  // has no Escape key.
  //
  // NOT ON ANY TAP OUTSIDE: on iOS almost any tap collapses a selection, so a
  // stage that went with it would evaporate under a thumb brushing the
  // screen. A stage is spent by taking a note, replaced by staging something
  // else, or dropped on purpose.
  const offer = (label, title, onDrop) => {
    const d = S.doc;
    const wrap = d.createElement('div');
    wrap.setAttribute(UI_ATTR, '');
    // Addressable, because three modes build one of these and a scenario or a
    // reader needs to find "the offer" without matching on inline styles the
    // card happens to share.
    wrap.setAttribute('data-annotate-offer', '');
    wrap.style.cssText = `position:fixed;z-index:${Z + 1};display:flex;align-items:stretch;gap:3px;`
      + 'pointer-events:auto;';
    const note = d.createElement('button');
    note.setAttribute(UI_ATTR, '');
    note.textContent = label;
    note.dataset.titleTip = title;
    note.style.cssText = NOTE_BTN + 'position:static;pointer-events:auto;';
    const drop = d.createElement('button');
    drop.setAttribute(UI_ATTR, '');
    drop.textContent = '\u2715';
    drop.dataset.titleTip = 'Forget this';
    // Quieter than the offer beside it, and narrower. It is the way out, not
    // the thing being offered, and a second yellow button would read as a
    // choice between two actions rather than as an action and its undo.
    drop.style.cssText = NOTE_BTN + 'position:static;pointer-events:auto;'
      + 'background:#fff;border-color:#e4e4e7;color:#71717a;padding-left:7px;padding-right:7px;'
      + 'box-shadow:0 2px 6px rgba(0,0,0,.16);';
    // pointerdown is refused on both, the same way the selection bar's controls
    // refuse it: a tap that reaches the page underneath would restage or
    // collapse the very thing the button is about.
    for (const b of [note, drop]) b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
    });
    // The caller's own handler stays on the WRAPPER, which a click on the note
    // button reaches by bubbling. The ✕ stops there, so a caller that knows
    // nothing about this pair keeps working unchanged.
    drop.addEventListener('click', (ev) => { ev.stopPropagation(); onDrop(); });
    wrap.append(note, drop);
    return wrap;
  };

  // WHERE A "+ NOTE" OFFER GOES, clear of the card, which lies over the page.
  //
  // Two candidate tops, tried in the caller's order of preference, then a
  // fallback clear of the card's top edge. One helper because there are two
  // offers and they were about to grow two copies of this.
  // The card is dodged in VIEWPORT terms, because that is where the card is;
  // the result is written in DOCUMENT terms, because the offer belongs to the
  // thing it is about. Scroll the element away and its "+ note" goes with it,
  // rather than hovering over whatever arrived underneath.
  const placeOffer = (btn, { left, tops }) => {
    const w = win();
    const vpW = w.innerWidth || 800, vpH = w.innerHeight || 600;
    const card = S.panel && S.panel.style.display !== 'none'
      ? S.panel.getBoundingClientRect() : null;
    const hits = (t) => !!card && card.height > 0 && t + 30 > card.top && t < card.bottom;
    let top = tops.find(t => t >= 6 && !hits(t));
    if (top == null) top = Math.max(6, (card ? card.top : vpH) - 36);
    btn.style.position = 'absolute';
    btn.style.left = (Math.max(6, Math.min(left, vpW - 92)) + w.scrollX) + 'px';
    btn.style.top = (Math.min(top, vpH - 36) + w.scrollY) + 'px';
  };

  // ONE PICK ENGINE, two aims. Element picks the node under the finger; Section
  // picks the SECTION that node belongs to, outlined as the whole run of
  // siblings it covers. Everything between the two is identical and hard-won:
  // the cover, the pointer bookkeeping that tells a tap from a scroll on a
  // phone, the staged outline, the "+ note" confirm. A second copy of that
  // would be a second place for the 2026-08-14 field report to come back.
  //
  // A SECTION IS PICKED, NEVER INFERRED FROM SCROLL. Several declared renders
  // can be mounted at once with one on screen, and the nearest heading above
  // may be three screens up (measured 2026-08-26). A tap answers both.
  const startPick = (o = {}) => {
    const section = o.aim === 'section';
    endMode();
    S.mode = section ? 'section' : 'pick';
    syncChips();
    // The card stays through a capture mode, on top, since it holds the chip
    // that ends the mode. It moves by its header.
    const d = S.doc;
    // A COVER, the same shape region already uses, and for a reason a mouse
    // never shows: the mode ran on `mousemove` for the hover and on a captured
    // document `click` for the stage, and a phone sends neither reliably. There
    // is no mousemove before a tap, so `cur` was still null when the click
    // arrived and the handler returned having done nothing; and iOS withholds
    // click entirely from a document-level listener when the tapped element is
    // not itself clickable. Both are invisible from the code, since every mouse
    // path works. Field report, 2026-08-14: "I tap and I don't get the outline."
    //
    // Pointer events on a full-screen cover answer both at once, and take the
    // page's own links out of the gesture as a side effect. touch-action stays
    // AUTO, unlike region's: picking an element means finding it first, so a
    // drag has to keep scrolling the page. That is what separates a tap from a
    // scroll here, rather than a swallowed gesture.
    const cover = d.createElement('div');
    cover.setAttribute(UI_ATTR, '');
    cover.style.cssText = `position:fixed;inset:0;z-index:${Z - 1};cursor:crosshair;`
      + 'background:rgba(24,24,27,.04);';
    d.body.appendChild(cover);
    // ── THE OUTLINE BELONGS TO THE PAGE, NOT THE SCREEN ───────────────────
    // In document coordinates, so a scroll carries it along with its element.
    //
    // Absolute in document coordinates rather than fixed with a scroll
    // listener, which is what kits/peek.js does: a listener repaints AFTER the
    // scroll and lags it, where a document-positioned box never moves relative
    // to the thing it is drawn around and costs nothing to keep. The filed
    // notes' outlines were already drawn this way, so this makes the live ones
    // agree with them.
    const mkBox = (css) => {
      const b = d.createElement('div');
      b.setAttribute(UI_ATTR, '');
      b.style.cssText = `position:absolute;pointer-events:none;z-index:${Z - 1};border-radius:4px;display:none;` + css;
      d.body.appendChild(b);
      return b;
    };
    const hover = mkBox('border:2px dashed rgba(250,204,21,.8);');
    const staged = mkBox('border:2px solid #facc15;background:rgba(250,204,21,.12);');

    // ── The structure, drawn for the length of a section aim ─────────────────
    //
    // WHAT IS MARKDOWN, AND WHERE ITS SECTIONS ARE. This aim resolves only
    // inside a declared render, so a tap anywhere else does nothing. The
    // marks say where it can.
    //
    // ONE MARK AND NO WORDS, because a mode a reader is already inside cannot
    // stop to explain itself. Each section gets a rule down the left of its
    // run, indented by RANK rather than by DOM depth, so the rules nest the way
    // the prose does: the outer section is the longest and leftmost one, and a
    // second tap in the same spot grows the outline to exactly it. That is the
    // gesture made visible rather than described.
    //
    // Under the outlines (Z - 2), since this is the ground the aim moves over.
    const marks = [];
    const clearMarks = () => { for (const m of marks.splice(0)) m.remove(); };
    const mark = (css) => {
      const b = d.createElement('div');
      b.setAttribute(UI_ATTR, '');
      b.style.cssText = `position:absolute;pointer-events:none;z-index:${Z - 2};` + css;
      d.body.appendChild(b);
      marks.push(b);
      return b;
    };
    // Document coordinates throughout, since a mark is up for the whole mode.
    // Reflow is the case it cannot survive, so a resize repaints.
    //
    // EVERY DECLARED RENDER, not the first one. `declaredIn` answers with one
    // box, which is the right answer to whether this document declares an aim
    // and the wrong one to where its markdown is. A page carrying two renders
    // drew rules down one of them and nothing down the other, while the other
    // stayed perfectly pickable: the mark said "the markdown is here" about
    // half the markdown. Measured 2026-09-06 on two md-doc renders in one
    // document, two rules and both inside the first box.
    //
    // Nothing else changes, and that is the shape of the fix: the per-section
    // rule was already drawn from a box and a section list, so the loop it was
    // missing is the outer one.
    const paintStructure = () => {
      clearMarks();
      if (!section || !window.srcDoc || !window.mdDoc) return;
      const w = win();
      for (const found of window.srcDoc.declaredAll(d)) {
        if (!found.box) continue;
        for (const sec of found.sections || []) {
          const head = window.mdDoc.headOf(found.box, sec.index);
          if (!head) continue;
          const sr = unionRect(sectionEls(head), w);
          if (!sr) continue;
          // Rank 1 sits furthest out; each level steps 5px in. Clamped, since a
          // render flush against the viewport's left edge has no margin to draw
          // in and a negative left would put the rule off the page.
          const indent = (Math.max(1, sec.depth) - 1) * 5;
          Object.assign(mark('background:rgba(250,204,21,.6);border-radius:2px;').style, {
            left: Math.max(2, sr.x - 12 + indent) + 'px', top: sr.y + 'px',
            width: '2px', height: Math.max(sr.h, 2) + 'px',
          });
        }
      }
    };
    const repaint = () => paintStructure();
    let cur = null, sel = null, btn = null;
    // What is under a point, with our own furniture stepped over. The cover is
    // the topmost thing everywhere, so elementFromPoint alone would answer with
    // it every time; elementsFromPoint gives the stack and the first row that is
    // not ours is the page. A point over the CARD still answers nothing, which
    // is the old reading kept: an element hidden behind the panel is not what a
    // tap on the panel meant.
    const under = (x, y) => {
      const list = d.elementsFromPoint ? d.elementsFromPoint(x, y) : [d.elementFromPoint(x, y)];
      for (const e of list) {
        if (!e || e === cover) continue;
        if (e.closest && e.closest(`[${UI_ATTR}]`)) return null;
        return e;
      }
      return null;
    };
    // `r` is a viewport rect (viewRect's, and every caller's); the boxes are
    // document-positioned. One conversion, here, so no caller has to remember.
    const placeAt = (box, r) => {
      const w = win();
      box.style.display = 'block';
      Object.assign(box.style, {
        left: (r.left + w.scrollX) + 'px', top: (r.top + w.scrollY) + 'px',
        width: r.width + 'px', height: r.height + 'px',
      });
    };
    const removeBtn = () => { if (btn) { btn.remove(); btn = null; } };
    // What the point RESOLVES to, which is the only thing the two aims disagree
    // about. In section mode a point inside a declared render answers with the
    // heading that opens its section, and a point anywhere else answers with
    // nothing, so prose outside a markdown render simply does not light up.
    const resolve = (el2) => {
      if (!section) return el2;
      const loc = el2 && window.mdDoc && window.mdDoc.locate ? window.mdDoc.locate(el2) : null;
      return (loc && loc.head) || null;
    };
    // And what it OUTLINES: an element is its own rect, a section is the union
    // of the run it covers.
    const rectOf = (el2) => (section ? unionRect(sectionEls(el2), win()) : null)
      || el2.getBoundingClientRect();
    const viewRect = (el2) => {
      const r = rectOf(el2);
      const w = win();
      // unionRect answers in DOCUMENT coordinates (it is shared with the
      // in-place reading, which paints on the page); the outline boxes here are
      // position:fixed. Converting once, here, keeps that difference in one
      // place instead of in every caller.
      //
      // A WHOLE RECT, right and bottom included. This returned four keys and
      // callers treat it as a DOMRect: `r.right - 60` for the offer's left edge
      // came back NaN, the browser dropped the invalid `left`, and every
      // section's "+ note" pinned itself to x=0 against the viewport edge.
      // Measured 2026-08-30; it predates placeOffer, which inherited the
      // expression unchanged.
      if (!section) return r;
      const left = r.x - w.scrollX, top = r.y - w.scrollY;
      return { left, top, width: r.w, height: r.h,
               right: left + r.w, bottom: top + r.h, x: left, y: top };
    };
    const aim = (x, y) => {
      const el2 = resolve(under(x, y));
      if (!el2) { hover.style.display = 'none'; cur = null; return; }
      cur = el2;
      if (cur !== sel) placeAt(hover, viewRect(cur));
      else hover.style.display = 'none';
    };
    // A tap stages; poking around just moves the stage. Only "+ note" commits.
    //
    // AND A SECOND TAP IN THE SAME SPOT STEPS UP, which is the fix for the
    // complaint this mode has always invited: a tap lands on the smallest node
    // under the finger, so aiming at a paragraph gets the <span> inside it and
    // there was no way to say "the one above that". A phone has no Alt and no
    // hover, so the step is a proximity test against the last tap, the same
    // gesture and the same STEP_SLOP as kits/peek.js.
    //
    // SECTION MODE STEPS TOO, OUTWARD: `### Form` to `## Marker` to `#
    // Status`. That is the only way to aim at an outer section, since a point
    // inside a nested one resolves to the nested one.
    const STEP_SLOP = 14;
    let lastPt = null, chain = [], at = 0;
    const stepUp = () => {
      if (!chain.length) return false;
      at = (at + 1) % chain.length;
      return true;
    };

    // WHICH HIERARCHY THE STEP WALKS. In element mode it is the DOM's, stopping
    // at <body>, since a note pinned to <html> names the document rather than
    // anything in it and the page aim is what that is for.
    //
    // In SECTION mode it is markdown's, which is a different tree over the same
    // render: `### Form` sits inside `## Marker` inside `# Status`, and no DOM
    // ancestry says so, since all three are siblings in one flat article. A
    // reader stepping up from a passage means the passage that contains it, not
    // the div that happens to wrap them both.
    const buildChain = (from) => {
      if (section && window.mdDoc) {
        const loc = window.mdDoc.locate(from);
        if (loc && loc.section) {
          return window.mdDoc.chain(loc.sections, loc.section.index)
            .map(sec => window.mdDoc.headOf(loc.box, sec.index))
            .filter(Boolean);
        }
        return from ? [from] : [];
      }
      const out = [];
      for (let n = from; n && n.tagName && n !== d.documentElement; n = n.parentElement) out.push(n);
      return out;
    };
    // Let the aim go without leaving the mode: the reader is still picking, they
    // just do not want this one. Ending the mode here would make the ✕ a second
    // exit and leave no way to simply change your mind.
    const dropStage = () => {
      sel = cur = null; chain = []; at = 0; lastPt = null;
      hover.style.display = 'none';
      staged.style.display = 'none';
      removeBtn();
    };

    const stage = (x, y) => {
      const near = lastPt && Math.abs(x - lastPt.x) < STEP_SLOP && Math.abs(y - lastPt.y) < STEP_SLOP;
      lastPt = { x, y };
      if (near && chain.length && stepUp()) {
        sel = cur = chain[at];
      } else {
        // A TAP ON THE PAGE THAT RESOLVES TO NOTHING LETS THE STAGE GO, which
        // is what "clicking outside should make it go away" means here. Section
        // mode is where this happens: a point outside the declared render has
        // no section, so the tap has nothing to aim at and clearing is the only
        // sensible reading of it.
        //
        // A tap on OUR OWN furniture is not a miss and is ignored. under()
        // answers null for both cases and they mean opposite things, so the two
        // are separated before aim() rather than after: clearing the stage
        // because a thumb landed on the card would be the sticky-stage bug in
        // reverse.
        if (!under(x, y)) return;
        aim(x, y);
        if (!cur) { if (sel) dropStage(); return; }
        chain = buildChain(cur);
        at = 0;
      }
      commit();
    };

    // Everything a stage does once the chain and index are settled.
    const commit = () => {
      sel = cur;
      const r = viewRect(sel);
      placeAt(staged, r);
      hover.style.display = 'none';
      removeBtn();
      // Titled, because three controls now say "+ note" (this, the region
      // offer, the selection bar) and only the title separates them for a
      // reader hovering, for a headless scenario, and for a screen reader.
      btn = offer('+ note', section ? 'Note this section' : 'Note this element', dropStage);
      // Above the element, else below it, else clear of the card. placeOffer
      // switches it to absolute and writes document coordinates, so it travels
      // with the outline it belongs to.
      placeOffer(btn, { left: r.right - 76, tops: [r.top - 30, r.bottom + 6] });
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const el2 = sel;
        const w = win();
        if (section) {
          const target = sectionTarget(el2);
          // The section went away between the tap and the confirm (a deck slide
          // dropped, a re-render): say so rather than filing a note pinned to
          // nothing.
          if (!target) { endMode(); say('That section is no longer on the page'); return; }
          const u = unionRect(sectionEls(el2), w);
          endMode();
          beginDraft(target, target.excerpt,
            u && { x: Math.round(u.x), y: Math.round(u.y), w: Math.round(u.w), h: Math.round(u.h) });
          return;
        }
        const rr = el2.getBoundingClientRect();
        const rectDoc = { x: Math.round(rr.left + w.scrollX), y: Math.round(rr.top + w.scrollY),
                          w: Math.round(rr.width), h: Math.round(rr.height) };
        const excerpt = clip(el2.innerText || el2.textContent, 400);
        const target = { type: 'element', selector: cssPath(el2, d.body), label: headingTrail(el2),
                         excerpt, source: sourceFor(el2), ...fileOf(el2) };
        endMode();
        beginDraft(target, excerpt, rectDoc);
      });
      d.body.appendChild(btn);
    };
    // A tap is a press that neither travelled nor turned into a scroll. The
    // browser says so itself by cancelling the pointer the moment it claims the
    // gesture, which is the signal a distance check alone would miss on a slow
    // drag.
    // Contact is tracked by the events themselves rather than read off
    // `e.buttons`: the spec says a touch pointer reports 1 while it is down,
    // browsers do, and a mode that silently stops staging if one does not is
    // the defect this whole rewrite is about.
    let px = 0, py = 0, held = false, dragged = false;
    const down = (e) => { px = e.clientX; py = e.clientY; held = true; dragged = false; aim(px, py); };
    const move = (e) => {
      // A pointer in contact is a possible scroll; one merely hovering is a
      // mouse looking around, and that still moves the outline.
      if (!held) { aim(e.clientX, e.clientY); return; }
      if (Math.abs(e.clientX - px) > 10 || Math.abs(e.clientY - py) > 10) dragged = true;
    };
    const up = (e) => { held = false; if (!dragged) stage(e.clientX, e.clientY); };
    const cancel = () => { held = false; dragged = true; };
    const key = (e) => {
      if (e.key === 'Escape') endMode();
    };
    cover.addEventListener('pointerdown', down);
    cover.addEventListener('pointermove', move);
    cover.addEventListener('pointerup', up);
    cover.addEventListener('pointercancel', cancel);
    d.addEventListener('keydown', key, true);
    if (section) { paintStructure(); win().addEventListener('resize', repaint); }
    S.cleanupMode = () => {
      d.removeEventListener('keydown', key, true);
      try { win().removeEventListener('resize', repaint); } catch (e) {}
      clearMarks();
      cover.remove();
      hover.remove();
      staged.remove();
      removeBtn();
    };
  };

  // ── Mode: region rectangle ────────────────────────────────────────────────
  const startRegion = () => {
    endMode();
    S.mode = 'region';
    syncChips();
    const d = S.doc;
    const cover = d.createElement('div');
    cover.setAttribute(UI_ATTR, '');
    // touch-action:none is what makes the drag work on a phone: without it a
    // finger drag scrolls the page and the cover never sees a gesture. BELOW
    // the card, which holds the Region chip that ends the mode and moves by
    // its header when it is in the way.
    cover.style.cssText = `position:fixed;inset:0;z-index:${Z - 1};cursor:crosshair;`
      + 'background:rgba(24,24,27,.06);touch-action:none;';
    const box = d.createElement('div');
    box.setAttribute(UI_ATTR, '');
    box.style.cssText = 'position:fixed;border:2px dashed #facc15;background:rgba(250,204,21,.15);'
      + 'display:none;border-radius:4px;pointer-events:auto;touch-action:none;';
    cover.appendChild(box);
    d.body.appendChild(cover);

    // ── ARMED VERSUS STAGED, which is what unfreezes the page ───────────────
    // `touch-action:none` is why the drag works and why the page cannot move,
    // and both are true only while the reader is DRAWING. Once a rectangle is
    // staged the drag is over: the reader is reading the answer, and a page
    // that will not scroll under them is a mode they are stuck in. Measured
    // 2026-08-30 with real touch events: every other state scrolled and Region
    // held the document at 0.
    //
    // Staged, the cover stops taking touch entirely. The box and the "+ note"
    // opt back in, so the offer is still tappable and a drag STARTED ON THE BOX
    // re-arms and draws again: the common retry costs no trip to the chip. A
    // drag anywhere else now scrolls the page, which is the whole point.
    const arm = (on) => {
      cover.style.pointerEvents = on ? 'auto' : 'none';
      cover.style.touchAction = on ? 'none' : 'auto';
      cover.style.background = on ? 'rgba(24,24,27,.06)' : 'transparent';
      cover.style.cursor = on ? 'crosshair' : 'auto';
    };

    let sx = 0, sy = 0, dragging = false, btn = null;
    const removeBtn = () => { if (btn) { btn.remove(); btn = null; } };
    // THE BOX IS FIXED WHILE DRAWING AND DOCUMENT-BOUND ONCE STAGED, for the
    // same reason the pick's outline is document-bound throughout: a drawn
    // rectangle belongs to the passage it was drawn around. While the drag is
    // live the page cannot scroll, so viewport coordinates are exact and
    // cheapest; the moment it stages, the page is given back and a fixed box
    // would sit over whatever scrolled underneath it. Measured 2026-08-30: a
    // 220px scroll produced 220px of drift.
    const drawFixed = () => {
      if (box.parentElement !== cover) cover.appendChild(box);
      box.style.position = 'fixed';
    };
    const pinToDoc = (vx, vy, vw, vh) => {
      const w = win();
      d.body.appendChild(box);            // out of the fixed cover, into the page
      Object.assign(box.style, {
        position: 'absolute', left: (vx + w.scrollX) + 'px', top: (vy + w.scrollY) + 'px',
        width: vw + 'px', height: vh + 'px',
      });
    };

    const down = (e) => {
      if (btn && btn.contains(e.target)) return;
      arm(true);              // a drag from the box re-arms the cover under it
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      try { cover.setPointerCapture(e.pointerId); } catch { }
      removeBtn();
      drawFixed();
      box.style.border = '2px dashed #facc15';
      box.style.display = 'block';
      upd(e);
    };
    // Once drawn it lies in the page, over a cover that takes no pointer.
    box.addEventListener('pointerdown', (e) => { e.stopPropagation(); down(e); });
    const upd = (e) => {
      const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
      const w2 = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w2 + 'px', height: h + 'px' });
    };
    const move = (e) => { if (dragging) upd(e); };
    // Mouseup STAGES the rectangle: it stays drawn, another drag replaces it,
    // and only "+ note" opens the input (phone feedback: an input that pops
    // up mid-gesture is a distraction, not a confirmation).
    const up = (e) => {
      if (!dragging) return;
      dragging = false;
      const vx = Math.min(sx, e.clientX), vy = Math.min(sy, e.clientY);
      const vw = Math.abs(e.clientX - sx), vh = Math.abs(e.clientY - sy);
      if (vw < 8 || vh < 8) { box.style.display = 'none'; arm(true); return; }
      box.style.border = '2px solid #facc15';
      pinToDoc(vx, vy, vw, vh);
      btn = offer('+ note', 'Note this region', () => {
        // The rectangle goes and the mode stays armed, so the next drag starts
        // clean. Escape still ends the mode outright, on the keyboards that
        // have one.
        box.style.display = 'none';
        removeBtn();
        arm(true);
      });

      // BELOW THE BOX, UNLESS THE CARD IS THERE. This mode opens the card on
      // the reading below, and the card's top edge lands almost exactly where
      // a box drawn mid-screen wants to put its button: measured 2026-08-29 at
      // 430px, the button sat at 528 inside a card spanning 488 to 928 and was
      // not reachable at all. So the commit control was the price of the
      // answer, which is not a trade worth making.
      //
      // Below, then above the box, then just clear of the card's top edge. It
      // is placed AFTER the expand for the same reason: the card has to have
      // its height before anything can avoid it.
      // Below the box, else above it, else clear of the card. Placed AFTER the
      // expand below, since the card has to have its height before anything
      // can avoid it.
      const placeBtn = () => placeOffer(btn, { left: vx + vw - 76, tops: [vy + vh + 6, vy - 32] });
      // The rectangle is the subject the moment it is drawn, not when "+ note"
      // is tapped: a drag is a question about what is in there, and the answer
      // should be on screen while the box still is. Asked for 2026-08-29,
      // "for region it should jump into the view of what you are tapping".
      //
      // This one mode opens the card itself, where the element pick only
      // repaints a pane already showing. A drag is deliberate and its answer is
      // a list that has nowhere else to go; growing the card under every tap of
      // a pick would be a takeover nobody asked for.
      const rectDoc0 = () => {
        const w = win();
        return { x: Math.round(vx + w.scrollX), y: Math.round(vy + w.scrollY),
                 w: Math.round(vw), h: Math.round(vh) };
      };
      arm(false);             // the drag is over; give the page back
      placeBtn();

      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const w = win();
        const rect = rectDoc0();

        // WHAT THE RECTANGLE COVERS, through the same call the live reading
        // used, so a filed note and the pane that talked you into filing it
        // cannot disagree. This hand-rolled loop was here first: intersection
        // over a fixed tag list, no roots reduction, no containment case, and
        // an anchor sampled from the top-left corner. Peek.covers is that
        // loop's block list with the two readings and the roots rule added.
        const found = coveredBy(rect);
        const parts = [];
        for (const el2 of found) {
          parts.push((el2.innerText || el2.textContent || '').trim());
          if (parts.join(' ').length > 700) break;
        }
        const excerpt = clip(parts.join(' '), 600);

        // THE ANCHOR IS THE FIRST THING COVERED, not whatever sits under the
        // top-left corner. A corner lands in a margin or a gutter as often as
        // on content, and when it does the label and the source line describe a
        // wrapper spanning the page rather than anything the reader drew around.
        // Falls back to the corner where nothing is covered at all.
        const anchor = found[0]
          || d.elementFromPoint(Math.max(0, vx + 4), Math.max(0, vy + 4));

        // THE WIDTH THE BOX WAS DRAWN AT. A rect in document coordinates
        // survives scrolling and not reflow: the same numbers point somewhere
        // else entirely at another layout width, and without this nothing
        // downstream can even detect the mismatch. It is also what makes the
        // note re-shootable later at the width that made it mean something.
        const target = { type: 'region', rect, excerpt,
                         viewport: { w: Math.round(w.innerWidth || 0), h: Math.round(w.innerHeight || 0) },
                         covers: found.length,
                         label: anchor ? headingTrail(anchor) : '',
                         source: anchor ? sourceFor(anchor) : '', ...fileOf(anchor) };
        endMode();
        beginDraft(target, excerpt, rect);
      });
      d.body.appendChild(btn);
    };
    const key = (e) => { if (e.key === 'Escape') endMode(); };
    // Only while armed: released, the cover is not a drag surface and holding
    // the page still there would undo the release.
    holdTouch(cover, (e) => cover.style.pointerEvents === 'none'
      || !!(e.target && e.target.closest && e.target.closest('button')));
    cover.addEventListener('pointerdown', down);
    cover.addEventListener('pointermove', move);
    cover.addEventListener('pointerup', up);
    d.addEventListener('keydown', key, true);
    // box and btn are moved OUT of the cover when a rectangle stages, so the
    // cover going away no longer takes them with it.
    S.cleanupMode = () => {
      cover.remove(); box.remove(); removeBtn();
      d.removeEventListener('keydown', key, true);
    };
  };

  // ── The iOS zoom guard ────────────────────────────────────────────────────
  // Safari zooms the page when a focused input computes under 16px, and the
  // note input being 16px is not enough inside a toss: the subject renders in
  // an iframe the shell may scale, so 16 CSS px can land under the threshold
  // as displayed. The decisive control is the TOP document's viewport meta:
  // maximum-scale=1 disables focus auto-zoom while leaving pinch zoom alone
  // (iOS ignores maximum-scale for user gestures since iOS 10). Guarded while
  // the annotator is on, restored exactly on disable; a cross-origin top
  // (#gz= sandbox) is left untouched.
  const guardViewport = () => {
    try {
      const top = win().top.document;
      let m = top.querySelector('meta[name=viewport]');
      if (!m) {
        m = top.createElement('meta');
        m.name = 'viewport';
        top.head.appendChild(m);
        S._vpCreated = true;
      }
      S._vpPrev = m.getAttribute('content') || '';
      const parts = S._vpPrev.split(',').map(s => s.trim())
        .filter(s => s && !/^maximum-scale/.test(s));
      if (!parts.length) parts.push('width=device-width', 'initial-scale=1');
      m.setAttribute('content', parts.concat('maximum-scale=1').join(', '));
      S._vpMeta = m;
    } catch { /* cross-origin top: nothing to guard */ }
  };
  const unguardViewport = () => {
    if (!S._vpMeta) return;
    if (S._vpCreated) S._vpMeta.remove();
    else S._vpMeta.setAttribute('content', S._vpPrev);
    S._vpMeta = null;
    S._vpCreated = false;
  };

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  const enable = (opts = {}) => {
    const doc = opts.doc || window.document;
    const host = opts.host || null;
    if (S.doc === doc && S.ui && S.host === host) {
      if ('subject' in opts) window.Annotate.subject = opts.subject || null;
      S.panel.style.display = 'flex';
      return window.Annotate;
    }
    // Re-aimed at another host with the same document: the set is the kit's,
    // so it survives the remount that disable() and mountUI() make of it.
    disable();
    S.doc = doc;
    S.host = host;
    S.uiDoc = host ? host.ownerDocument : doc;
    // Its buttons label themselves with title-tips, so a framed page needs the kit.
    if (doc !== window.document) window.TitleTip?.into?.(doc.defaultView);
    window.Annotate.subject = opts.subject || null;   // {title, url} override for serialization
    guardViewport();
    ensureIcons();
    mountUI();
    S.dict = window.Dictate ? window.Dictate.create({
      win,
      // A CHANGE IN THE TEXT puts the armed stitch down, not any call: the kit
      // reports through onText after a caret move too, and step back IS a
      // caret move, so a blanket disarm here would drop the marker on the very
      // tap meant to re-aim it. Moving the caret re-derives the marker instead.
      onText: (t) => {
        if (S.compMend && t !== S.compLastText) S.compMend = false;
        S.compLastText = t;
        paintDraft();
      },
      onInterim: (t) => { S.compInterim = t || ''; paintDraft(); },
      onState: () => paintDraft(),
      onError: (m) => say(m),
    }) : null;
    // THE CHIP FOLLOWS THE SELECTION, NOT THE POINTER: a collapse can come
    // after pointerup, and selectionchange is the event that says so. The
    // stage survives a collapse; only the floating chip goes.
    on(doc, 'selectionchange', () => {
      if (!selBtn) return;
      const sel = win() && win().getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) hideSelBtn();
    });
    on(doc, 'pointerup', onSelectionEnd);
    on(doc, 'keyup', onSelectionEnd);
    on(doc, 'keydown', onKey);
    // The composer's keys are typed where the card is, which is another
    // document when it is docked in a toss's drawer.
    if (uiDoc() !== doc) on(uiDoc(), 'keydown', onKey);
    on(doc, 'click', onDocClick);
    // kits/md-doc.js announces every render it declares, which is how the
    // Section chip appears on a surface that had no markdown on it when the
    // annotator was switched on. The deck is the case: its slides are rendered
    // after, and again on every swipe.
    on(doc, 'src-doc:declared', () => syncChips());
    const w = win();
    // A rotation or a keyboard changes how much room is above the card's
    // pinned bottom edge, and the expanded ceiling is a pixel figure computed
    // from it, so it has to be recomputed rather than left where it was.
    if (w) on(w, 'resize', () => { sizeExpanded(); paintBoxes(); });
    const uw = uiWin();
    if (uw && uw !== w) on(uw, 'resize', () => sizeExpanded());
    paint();
    // Once at mount, because a chip's visibility is part of its state and
    // syncChips has otherwise only ever run on a mode change. Without it the
    // Section chip ships visible and only corrects itself the first time a mode
    // is entered, which on a page with no markdown is never.
    syncChips();
    S.panel.style.display = 'flex';
    emit();
    return window.Annotate;
  };

  const disable = () => {
    closeDock();
    endMode();
    // A drag can be live when the annotator is switched off from elsewhere:
    // the scrim and the page's selection lock are OUTSIDE the card, so they
    // would survive the thing that put them there.
    S.padUp?.();
    padScrim(false);
    cancelDraft();
    hideSelBtn();
    unguardViewport();
    for (const [t, type, fn, opts] of S.listeners) t.removeEventListener(type, fn, opts);
    S.listeners = [];
    for (const b of S.boxes) b.remove();
    S.boxes = [];
    const w = win();
    if (w && w.CSS && w.CSS.highlights) {
      for (const k of ['', '-active', '-draft']) putHighlight(w, HL_NAME + k, []);
    }
    S.pending = null;
    if (S.ui) S.ui.remove();
    S.ui = S.panel = S.listEl = null;
    S.compose = S.compTa = S.compCap = S.compMic = S.countEl = null;
    S.compView = S.compBody = S.compHint = S.compPunct = null;
    S.compInterim = ''; S.compArmed = null;
    S.compUndo = S.compRedo = S.compJump = S.compStitch = S.compFill = S.compBack = S.compShiftBtn = S.compPad = null;
    S.compMend = false;
    S.padScrim = null;
    S.compSave = S.compStack = S.compFrame = null;
    closeAim();
    if (S.aimMenu) S.aimMenu.remove();
    S.aimMenu = S.aimBtn = S.aimGlyph = null;
    S.pageChip = S.placeBtn = S.outBtn = S.saidEl = null;
    S.readBar = S.readGroup = S.readChips = S.empty = S.emptyAims = null;
    S.serial = S.serialPre = S.serialCopy = S.setActs = null;
    S.selBar = S.selQuote = null;
    S.sel = null;
    S.inPlace = false;
    S.reading = 'notes';
    S.compShift = false;
    S.dict = null;
    S.editing = false;
    S.selId = S.selRow = null;
    S.modeChips = {};
    S.doc = null;
    S.host = S.uiDoc = null;
    emit();
  };

  window.Annotate = {
    enable, disable, add, remove, update, clear, select, copy, copyNote, saveJot, saveNotes, toMarkdown, toJSON,
    startPick, startRegion, notePage, noteSection, editNote, showInPlace, noteSelection,
    // Which reading fills the card. There is no expand() beside it any more:
    // the card has one state and the launcher owns whether it is there at all.
    setReading,
    // The way out of the card, and the string it would carry. Exposed as a
    // pair so a caller can offer the gesture from somewhere else (the fab's
    // launcher menu is the obvious one) and so the assembled text can be
    // asserted without a navigation.
    goDictate, handoffText,
    // The room the expand opens in, and the way out of it. Exposed because the
    // decision is a width and a test has no layout to read one from.
    _dockDictate: dockDictate, _closeDock: closeDock, DOCK_MIN,
    // The kind declared on the document this instance is marking, or null. The
    // fab's launcher menu asks so it can offer that aim without opening the
    // card, and asking the enabled kit is more honest than asking a document
    // the caller guessed at.
    declaredKind,
    get items() { return S.items.slice(); },
    get enabled() { return !!S.ui; },
    // On, with its card in a host nobody can see (the launcher's holder).
    get parked() { return !!(S.ui && S.host && !S.host.getClientRects().length); },
    // The document being annotated, so a caller can tell whether the kit is
    // already on for the page it means before it enables it again.
    get doc() { return S.doc; },
    targetFor, pend,
    get inPlace() { return !!S.inPlace; },
    get reading() { return S.reading; },
    // The passage the card is offering to note, or null.
    get staged() { return S.sel; },
    get selected() { return S.items.find(i => i.id === S.selId) || null; },
    subject: null,
    // pure helpers, exposed for node/test/annotate.test.mjs
    _textIndex: textIndex, _quoteFor: quoteFor, _resolveQuote: resolveQuote,
    _displayFor: displayFor, _quoteLines: quoteLines, _sectionEls: sectionEls,
    _cssPath: cssPath, _headingTrail: headingTrail, _clip: clip,
    _addressFor: addressFor, _addressText: addressText, _describe: describe, _hitTest: hitTest,
    _announce: announce, _paintDraft: () => paintDraft(),
    // The keyboard's two doors, for the node test. Every USER path goes through
    // the double tap and the blur; these exist so the default each door applies
    // with no argument can be asserted without a browser's layout.
    _openEditor: (at) => openEditor(at), _closeEditor: () => closeEditor(),
    _state: S,
  };
})();
