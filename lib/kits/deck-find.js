// kits/deck-find.js — Ctrl+F inside a deck: find in the slide on screen.
//
// A deck (kits/swipe-deck.js) is a screen of its own, so the shell's Ctrl+F
// rule (wireAppTypeahead in app/index.html) leaves the views' filters alone
// while one is open. Before this kit the key then went to the browser, whose
// find reads the whole page: the view under the deck, the deck's neighbouring
// slides, and the header. Inquiry view-search-9l12tr settled (question 3,
// 2026-12-03) that the file viewer owes find in page, and that the branch
// takeover's file deck finds within the file on screen, as the file viewer
// does. This kit is that find, for any deck, over the slide in front.
//
//   DeckFind.key(e)    -> true when it took the key
//   DeckFind.openTop() -> true when it opened the bar over the deck in front,
//                         for the header's magnifier tapped over a deck
//
// The shell calls key() from its keydown listener while a deck is open. It
// takes Ctrl or Cmd+F unless
//   - the key was already taken (the PDF viewer's stage answers it first, on
//     the bubble path, with its own find bar);
//   - the deck in front shows the session reader's find field
//     ([data-conversation-find]), whose own window listener opens a find that
//     reaches a turn's full text;
//   - this kit's field already has focus: the second press is the browser's,
//     as on a view's filter.
//
// Matching is case-insensitive substring over the slide's visible text nodes,
// marked through the CSS Custom Highlight API (the `deck-find` and
// `deck-find-at` names, styled on the app's <body>), so no slide's markup is
// touched. Enter and Shift+Enter step; Escape closes and clears. A swipe to
// another slide runs the query again there.
(function () {
  const HL = 'deck-find', AT = 'deck-find-at';
  const CAP = 2000;                     // matches marked; past this the count says so
  let ui = null;                        // { bar, input, count, deck, track, onScroll }
  let hits = [], at = 0, timer = 0, more = false;   // `more` when the limit cut them

  const h = (tag, cls, attrs = {}) => {
    const el = window.document.createElement(tag);
    if (cls) el.className = cls;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const top = () => window.swipeDeck?.top?.() || null;
  // The slide under the track's centre line. Read off the layout rather than
  // the core's active(), which counts places, not slides, on a deck of cards.
  const slideOf = (d) => {
    const track = d?.deck?.track;
    if (!track) return d?.el || null;
    const r = track.getBoundingClientRect(), cx = r.left + r.width / 2;
    return [...track.children].find(c => {
      const b = c.getBoundingClientRect();
      return b.width && b.left <= cx && b.right >= cx;
    }) || d.el;
  };
  const clearMarks = () => {
    hits = []; at = 0;
    try { window.CSS.highlights.delete(HL); window.CSS.highlights.delete(AT); } catch { /* no API */ }
  };
  const paint = () => {
    if (!window.CSS?.highlights || !window.Highlight) return;
    const reg = window.CSS.highlights;
    reg.set(HL, new window.Highlight(...hits));
    if (hits[at]) reg.set(AT, new window.Highlight(hits[at])); else reg.delete(AT);
  };
  const showCount = () => {
    if (!ui) return;
    const q = ui.input.value.trim();
    ui.count.textContent = !q ? '' : !hits.length ? 'None' : (at + 1) + '/' + hits.length + (more ? '+' : '');
    ui.prev.disabled = ui.next.disabled = !hits.length;
  };
  // At once to a match screens away. A long text leaves what is off screen
  // unmeasured (content-visibility), and a smooth scroll through it stops short
  // of the match as the text it passes takes its real height.
  const reveal = () => {
    const el = hits[at]?.startContainer.parentElement;
    if (!el) return;
    const far = Math.abs(el.getBoundingClientRect().top) > 2 * window.innerHeight;
    el.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: far ? 'instant' : 'smooth' });
  };
  const run = () => {
    clearMarks();
    if (!ui) return;
    const q = ui.input.value.trim().toLowerCase();
    const slide = slideOf(ui.deck);
    more = false;
    if (q && slide) {
      const walk = window.document.createTreeWalker(slide, window.NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          const p = n.parentElement;
          if (!p || ui.bar.contains(p) || /^(SCRIPT|STYLE|TEMPLATE)$/.test(p.tagName)) return window.NodeFilter.FILTER_REJECT;
          return p.getClientRects().length ? window.NodeFilter.FILTER_ACCEPT : window.NodeFilter.FILTER_REJECT;
        },
      });
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.data.toLowerCase();
        for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
          if (hits.length >= CAP) { more = true; break; }
          const r = window.document.createRange();
          r.setStart(n, i); r.setEnd(n, i + q.length);
          hits.push(r);
        }
        if (more) break;
      }
    }
    paint();
    showCount();
    reveal();
  };
  const step = (d) => {
    if (!hits.length) return;
    at = (at + d + hits.length) % hits.length;
    paint(); showCount(); reveal();
  };
  const close = () => {
    clearTimeout(timer);
    clearMarks();
    if (!ui) return;
    ui.track?.removeEventListener('scrollend', ui.onScroll);
    ui.bar.remove();
    ui = null;
  };

  const build = (d) => {
    const bar = h('div', 'absolute right-3 top-[4.5rem] z-30 flex items-center gap-1 rounded-full border border-base-300 bg-base-100/95 px-1.5 py-1 shadow-lg backdrop-blur',
      { role: 'search', 'aria-label': 'Find in this slide', 'data-deck-find': '' });
    const icon = h('i', 'ph ph-magnifying-glass pl-1 text-base-content/50', { 'aria-hidden': 'true' });
    const input = h('input', 'input input-sm w-36 border-0 bg-transparent px-1 text-base focus:outline-none sm:w-44',
      { type: 'text', placeholder: 'Find in this file', 'aria-label': 'Find in this file', spellcheck: 'false', autocomplete: 'off' });
    const count = h('span', 'min-w-[3.5rem] px-1 text-center font-mono text-sm tabular-nums text-base-content/60', { 'aria-live': 'polite' });
    const btn = (glyph, tip) => {
      const b = h('button', 'btn btn-sm btn-circle btn-ghost', { type: 'button', 'aria-label': tip, 'data-title-tip': tip });
      b.append(h('i', 'ph ' + glyph, { 'aria-hidden': 'true' }));
      return b;
    };
    const prev = btn('ph-caret-up', 'Previous match'), next = btn('ph-caret-down', 'Next match'), shut = btn('ph-x', 'Close (Esc)');
    bar.append(icon, input, count, prev, next, shut);
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 160); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      // The deck answers the arrows and Escape itself; typing here is not for it.
      e.stopPropagation();
    });
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    shut.addEventListener('click', close);
    const track = d.deck?.track || null;
    const onScroll = () => { if (ui && ui.input.value.trim()) run(); };
    track?.addEventListener('scrollend', onScroll);
    d.el.append(bar);
    return { bar, input, count, prev, next, deck: d, track, onScroll };
  };

  const open = (d) => {
    if (ui && (ui.deck !== d || !ui.bar.isConnected)) close();
    if (!ui) ui = build(d);
    ui.input.focus();
    ui.input.select();
    if (ui.input.value.trim()) run();
  };

  // The deck in front, when its slide has no find of its own.
  const front = () => {
    const d = top();
    return d?.el && !d.el.querySelector('[data-conversation-find]') ? d : null;
  };
  const key = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== 'f') return false;
    if (e.defaultPrevented) return false;
    const d = front();
    if (!d) return false;
    if (ui && window.document.activeElement === ui.input) return false;
    e.preventDefault();
    open(d);
    return true;
  };
  // The header's magnifier, tapped while a deck is in front: the find bar
  // opens over the slide rather than a filter for the view behind the deck.
  // False when no deck is in front, or its slide finds for itself.
  const openTop = () => {
    const d = front();
    if (!d) return false;
    open(d);
    return true;
  };

  // `state` is for tests: the matches counted and the one in front.
  window.DeckFind = { key, openTop, close, state: () => ({ open: !!ui, hits: hits.length, at }) };
})();
