// panel-tip.js — the PANEL-TIP of the house popup rule: its ways out and its placement.
// The rule itself, and where a title-tip ends and a panel-tip begins, is stated once, in
// html-style/references/mechanics.md ("Title-tips and panel-tips"). This file
// implements the panel-tip's dismissal contract and does not restate the rule.
//
// ── What it owns, and what it deliberately does not ────────────────────────
//
// It owns THE WAY OUT and THE PLACEMENT, `place`. It does not own content or
// the open state. Placement serves each kind of panel-tip through one
// function rather than one geometry: a tip anchored to a mark passes the
// mark's element, and a tip that follows the cursor over a chart passes the
// pointer as a point. The caller keeps its width, cap and alignment as options.
//
//   PanelTip.wire(el, { onClose, except, stale, label })  -> { detach() }
//   PanelTip.place(anchor, tip, opts)   // -> { left, top, width, maxHeight, above, style }
//   PanelTip.put(anchor, menu, opts)  // a drop-down menu, placed once by `place`
//   PanelTip.hold(menu, anchor, opts) // and kept placed while it shows
//   PanelTip.coarse()                   // no hover available on this screen
//   PanelTip.closeHTML(pinned)          // '' always; kept so existing callers still run
//
// ── The ways out ───────────────────────────────────────────────────────────
//
// A panel-tip has no close control and reserves no space for one: its content
// takes the full width. It is dismissed by
//
//   a press outside it, which `wire` hears and lets through, so what was
//     pressed still acts;
//   Escape, which `wire` hears;
//   a second tap on the anchor that opened it, which is the CALLER'S toggle:
//     the caller lists the anchor in `except`, so the press is not read as
//     "outside", and closes the tip when the anchor is tapped while it is open.
//
// A hover-opened panel-tip also closes when the pointer is demonstrably
// elsewhere, and any panel-tip closes when the geometry it was placed against
// stops holding (the guards in `wire`).
//
// `wire` also serves a TITLE-TIP, the other half of the rule: pass
// `stale: 'geometry'` and it brings Escape, the press outside and the scroll,
// resize and blur guards, without the pointer guard a panel that cannot take
// the pointer would trip on immediately. See `stale` below.
//
// It reports every guard decision, including the refusals, to
// `window.__panelTipProbe` when something has set one; with nothing listening
// the cost is a property read. See "THE ONE-WAY WINDOW" beside GRACE_MS below,
// and lib/kits/probe.js for the listener it was cut for.
//
//   PanelTip.wire(popEl, { onClose: unpin, except: ['[data-info-btn]'] });
(() => {
  // The house grace: long enough to cross the gap between a trigger and the
  // panel-tip it raised, short enough that a panel-tip left behind is not read as stuck.
  const GRACE_MS = 220;

  // ── THE ONE-WAY WINDOW, for a probe that is watching and usually is not ────
  //
  // Every guard below decides NOT to close at least as often as it decides to,
  // and the refusals are the half nothing can see from outside. A panel-tip left on
  // screen looks identical whether its guard declined to fire, never ran, or
  // ran against an element it reads as already hidden. Those are three
  // different defects and one symptom, which is how "the panel-tips refuse to go
  // away" survived three passes.
  //
  // So each branch says what it did, through one optional hook. This is a
  // HOOK AND NOT A LOG: nothing is written, nothing is retained, and with no
  // listener attached the whole cost is one property read per event. It cannot
  // throw into the page either, since a diagnostic that breaks its subject is
  // a second defect this estate has already shipped once.
  //
  // The tag is `<door>:<verdict>` and is stable, because a probe reads it:
  // wire:on, press:in, press:except, press:close, key:esc,
  // over:off, over:near, over:arm, over:close,
  // scroll:off, scroll:inside, scroll:elsewhere, scroll:close, gone:off, gone:close.
  // A panel that is not on screen reports nothing.
  // lib/kits/probe.js is the listener this was cut for; anything may be.
  const tell = (tag, el, detail) => {
    const f = window.__panelTipProbe;
    if (typeof f !== 'function') return;
    try { f(tag, el, detail || null); } catch (e) {}
  };

  // No hover on this screen. `hover: none` rather than a width test: what
  // decides this is whether the reader can hover at all, and a narrow desktop
  // window can hover while a wide tablet cannot.
  const coarse = () => !!(window.matchMedia && window.matchMedia('(hover: none)').matches);

  // There is no close control: a panel-tip closes on a press outside, on
  // Escape, or on the caller's toggle at its anchor. Kept, returning '', so a
  // caller that still renders it reserves nothing.
  function closeHTML() { return ''; }

  // WHETHER THE PANEL-TIP IS ON SCREEN, asked of the DOM rather than of the caller.
  // `wire` is attached once and never told when the panel-tip opens, and the guards
  // below must not fire against a panel-tip that is already away. The rule's own
  // line about a toggle applies here too: read the actual visibility, not a
  // flag that can fall out of step with it. These are the three ways a panel in
  // this estate is hidden, which is what this can honestly claim to cover: an
  // Alpine `x-show` writes inline `display:none`, a view toggles the `hidden`
  // class, and the `hidden` attribute is the plain HTML case. A panel-tip hidden by
  // opacity or clip alone reads as shown, and would need its own answer.
  function shown(el) {
    if (el.hidden || el.classList.contains('hidden')) return false;
    if (el.style && el.style.display === 'none') return false;
    const w = el.ownerDocument && el.ownerDocument.defaultView;
    if (w && w.getComputedStyle && w.getComputedStyle(el).display === 'none') return false;
    return true;
  }

  // Every way out, wired once on the panel-tip element. Returns { detach } so a
  // view that rebuilds its panel-tip can drop the old listeners.
  //
  //   onClose   called by Escape, by a press outside, and by the staleness
  //             guards below
  //   except    selectors that are NOT "outside" this panel-tip: the control that
  //             toggles it owns its own toggle, and without this the press
  //             closes the panel-tip and the toggle immediately reopens it, or the
  //             reverse. The guards read the same set as "not elsewhere", since
  //             a pointer on the trigger is not a pointer that has left.
  //   stale     the guards, on by default. Pass false only for a panel-tip that
  //             genuinely must survive a scroll, which is a panel-tip anchored to
  //             nothing that moves. Pass 'geometry' for the two geometry
  //             guards WITHOUT the pointer one, which is what a panel that
  //             cannot take the pointer needs: `pointer-events: none` makes
  //             `el.contains(target)` false for every point on the panel
  //             itself, so the pointer guard would start its grace the moment
  //             the panel opened and close it 220ms later. Such a panel is a
  //             title-tip by the house rule, and its ordinary departure is the
  //             trigger's own leave; what it cannot see without these is a
  //             scroll, a resize or a blur. A function is asked at each event,
  //             for a panel that is hovered at one time and pinned at another.
  //
  // ── THE GUARDS, and why a leave event was never enough ─────────────────────
  //
  // A leave is not a promise. The pointer can stop being over the trigger
  // without one ever firing, and each of those ways leaves a panel-tip on screen
  // anchored to something that is no longer under it:
  //
  //   a scroll slides the content out from under a panel-tip positioned `fixed`,
  //     which stays exactly where it was and is now beside the wrong row;
  //   a re-render replaces the element the leave listener was attached to;
  //   the window loses focus mid-hover and the leave never comes.
  //
  // None of those is a gesture anyone can report, which is why the symptom
  // arrives as "the panel-tips refuse to go away" rather than as a reproduction.
  // Measured on budget-drs's submittal page, where a hover panel-tip outlived its
  // row on every scroll. So closing does not rest on the leave: it rests on two
  // facts checked against the world, the pointer being demonstrably elsewhere
  // and the geometry the panel-tip was placed against no longer holding.
  // The element each panel-tip was last placed against, which `place` records.
  const placedAt = new WeakMap();
  function wire(el, { onClose, except = [], stale = true, label = '' } = {}) {
    if (!el || typeof onClose !== 'function') return { detach() {} };
    // `label` is for the probe alone and never renders. A page wiring three
    // panels gets three traces, and `#tip-panel-tip` is not a name a reader of the
    // trace can place; "tip panel" is.
    const name = label || el.id || (el.className && String(el.className).split(/\s+/)[0]) || el.tagName;
    tell('wire:on', el, { name, stale, except: except.join(',') });

    // Capture phase, because a press often lands on a control whose own
    // handler stops propagation, and a bubble-phase listener never sees the
    // press that is meant to dismiss. The press is NOT swallowed: what was
    // pressed still acts.
    const onDown = (ev) => {
      if (!ev.target.closest) return;
      if (el.contains(ev.target)) return tell('press:in', el, { name });
      for (const sel of except) if (ev.target.closest(sel)) return tell('press:except', el, { name, sel });
      tell('press:close', el, { name });
      onClose();
    };
    document.addEventListener('pointerdown', onDown, true);

    // The key closes the tip and is spent on it, so what lies under the tip and
    // hears Escape too can leave a key with `defaultPrevented` alone. Heard in
    // the capture phase, before anything under the tip.
    const onKey = (ev) => {
      if (ev.key !== 'Escape') return;
      if (shown(el)) ev.preventDefault();
      tell('key:esc', el, { name }); onClose();
    };
    document.addEventListener('keydown', onKey, true);

    // THE POINTER IS DEMONSTRABLY SOMEWHERE ELSE. A pointer that has left the
    // trigger is over something, so the question can be asked positively rather
    // than waiting for a leave that may not come. The grace is the house 220ms
    // and is cancelled by the pointer arriving back on the panel-tip or on a trigger,
    // which is what lets a reader cross the gap between the two and what keeps a
    // second trigger's own hover from flickering through empty.
    let fade = null;
    // The mode is a FACT ABOUT THE PANEL and not an event, so it is reported
    // once. Saying it on every pointer move buried the two lines that matter
    // (the arm and the close) under one line per mouse twitch, which is a
    // trace that technically holds the answer and cannot be read. Measured
    // 2026-09-09 against the title-tip panel-tip on the submittal page's Overview.
    let saidOff = false;
    const clear = () => { clearTimeout(fade); fade = null; };
    const near = (t) => el.contains(t)
      || (t.closest && except.some((sel) => t.closest(sel)));
    const mode = () => (typeof stale === 'function' ? stale() : stale);
    const onOver = (ev) => {
      if (mode() !== true) {
        if (!saidOff) { saidOff = true; tell('over:off', el, { name, stale: String(mode()) }); }
        return;
      }
      if (!shown(el)) return;
      if (near(ev.target)) { clear(); return tell('over:near', el, { name }); }
      if (fade === null) {
        tell('over:arm', el, { name, ms: GRACE_MS });
        fade = setTimeout(() => { fade = null; tell('over:close', el, { name }); onClose(); }, GRACE_MS);
      }
    };
    document.addEventListener('pointerover', onOver, true);

    // THE GEOMETRY NO LONGER HOLDS. A scroll is the one that bites: the panel-tip is
    // `fixed` and the content is not, so afterwards the panel-tip sits beside
    // whatever scrolled into its place, which is worse than stale. Scrolling
    // INSIDE the panel-tip is excluded, since that is a reader reaching the rest of
    // a long one, and so is a box that does not hold the anchor, which it cannot
    // move: the header's find bar folding up says it scrolled. Resize and blur are the same fact arriving by other doors.
    const onScroll = (ev) => {
      if (!mode()) return tell('scroll:off', el, { name });
      if (!shown(el)) return;
      if (el.contains(ev.target)) return tell('scroll:inside', el, { name });
      const at = placedAt.get(el);
      if (at?.isConnected && !ev.target.contains(at)) return tell('scroll:elsewhere', el, { name });
      tell('scroll:close', el, { name });
      clear(); onClose();
    };
    document.addEventListener('scroll', onScroll, true);
    const onGone = (ev) => {
      if (!mode()) return tell('gone:off', el, { name, via: ev && ev.type });
      if (!shown(el)) return;
      tell('gone:close', el, { name, via: ev && ev.type });
      clear(); onClose();
    };
    window.addEventListener('resize', onGone);
    window.addEventListener('blur', onGone);

    return {
      detach() {
        clear();
        document.removeEventListener('pointerdown', onDown, true);
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('pointerover', onOver, true);
        document.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onGone);
        window.removeEventListener('blur', onGone);
      },
    };
  }

  // ── THE PLACEMENT, for every panel-tip ──────────────────────────────────
  //
  // `anchor` is what the tip belongs to: the element the reader hovered or
  // tapped; a rect ({ left, top, bottom, right? }) where the caller composes
  // one, such as a cue's left edge over its whole row's height; or a point
  // ({ x, y }), such as the pointer over a chart, read as a zero-size rect.
  // Anchor on the hovered element, not its row: a tip placed from the row's
  // left edge opens far from a mark at the row's right end, which is the
  // defect this function was cut for (the floor panel's Questions tip,
  // 2026-12-09).
  //
  // `tip` is the panel-tip element, or null on the first pass before it has
  // rendered. Its height decides the side; with no tip (or no height yet) the
  // answer is "under", and the caller places again once it has rendered.
  //
  // The screen ends at the floor panel's bar ([data-fab-bottom]) for an
  // anchor above it; an anchor inside the floor panel has the whole screen.
  //
  // The rule, which the estate's anchored panel-tips had each written out:
  //   - under the anchor where the tip fits whole;
  //   - else on the side with more room, its height capped to that room so it
  //     scrolls inside rather than covering the anchor;
  //   - from the anchor's left edge (`align: 'center' | 'end'` for the others,
  //     `shift` to nudge), clamped inside a horizontal gutter;
  //   - width capped by `width` and by the viewport less both gutters.
  //
  //   opts.width      cap in px; omitted, the tip's own rendered width is
  //                   used for clamping and no width is set
  //   opts.height     the tip's height where the caller knows it before render
  //   opts.maxHeight  a cap of the caller's own, beside the room on screen
  //   opts.gutter     horizontal margin to the viewport edge, default 16
  //   opts.edge       vertical margin to the viewport edge, default 8
  //   opts.gap        space between anchor and tip, default 4
  //   opts.align      'start' (default), 'center', 'end'
  //   opts.shift      px added to the aligned left edge, default 0
  //   opts.prefer     'above' for an anchor whose own surface lies under it: over
  //                   the anchor wherever that side has more room
  //   opts.apply      true writes the result onto `tip.style`; otherwise the
  //                   caller binds it (an Alpine `:style` would overwrite a
  //                   direct write on its next render)
  //
  // Returns { left, top, width, maxHeight, above, style }, `style` being the
  // same four as an inline style string.
  const rectOf = (x) => {
    if (!x) return null;
    if (typeof x.getBoundingClientRect === 'function') return x.getBoundingClientRect();
    if (x.left == null && x.x != null) return { left: x.x, right: x.x, top: x.y, bottom: x.y };
    return x;
  };
  function screenBottom(anchor) {
    const de = document.documentElement;
    const vh = (de && de.clientHeight) || window.innerHeight;
    const floor = document.querySelector('[data-fab-bottom]');
    if (!floor) return vh;
    const top = floor.getBoundingClientRect().top;
    return top > 0 && top < vh && rectOf(anchor).top < top ? top : vh;
  }
  function place(anchor, tip, opts = {}) {
    const { gutter = 16, edge = 8, gap = 4, align = 'start', shift = 0, prefer = '', apply = false } = opts;
    const de = document.documentElement;
    const vw = (de && de.clientWidth) || window.innerWidth, vh = screenBottom(anchor);
    const a = rectOf(anchor);
    if (tip) placedAt.set(tip, anchor?.nodeType ? anchor : null);
    const aRight = a.right != null ? a.right : a.left + (a.width || 0);
    const span = vw - 2 * gutter;
    const width = Math.max(0, Math.min(opts.width != null ? opts.width : ((tip && tip.offsetWidth) || span), span));
    const h = opts.height != null ? opts.height : tip ? Math.max(tip.offsetHeight || 0, tip.scrollHeight || 0) : 0;
    const cap = opts.maxHeight != null ? opts.maxHeight : Infinity;
    const out = (left, top, maxHeight, above) => {
      left = Math.round(left); top = Math.round(top); maxHeight = Math.round(Math.max(0, maxHeight));
      const style = 'left:' + left + 'px;top:' + top + 'px;'
        + (opts.width != null ? 'width:' + width + 'px;' : '') + 'max-height:' + maxHeight + 'px';
      if (apply && tip && tip.style) {
        tip.style.left = left + 'px'; tip.style.top = top + 'px'; tip.style.maxHeight = maxHeight + 'px';
        if (opts.width != null) tip.style.width = width + 'px';
      }
      return { left, top, width, maxHeight, above, style };
    };
    const x0 = align === 'center' ? (a.left + aRight) / 2 - width / 2 : align === 'end' ? aRight - width : a.left;
    const left = Math.max(gutter, Math.min(x0 + shift, vw - width - gutter));
    const below = Math.max(0, vh - edge - (a.bottom + gap)), aboveRoom = Math.max(0, a.top - gap - edge);
    const over = (prefer === 'above' || h > below) && aboveRoom > below;
    const maxHeight = Math.min(over ? aboveRoom : below, cap);
    return out(left, over ? a.top - gap - Math.min(h, maxHeight) : a.bottom + gap, maxHeight, over);
  }

  // ── A MENU, PLACED AT THE CONTROL THAT OPENS IT ─────────────────────────
  //
  // `put` places a drop-down menu once, by `place`, and settles what a menu
  // brings with it: it is `fixed`, so no row or pane clips it; offsets, margins
  // and scaling its own classes set are cleared; a menu taller than the room
  // scrolls inside; and under an ancestor that `fixed` is measured from (a
  // transform, a filter, a size container) the difference is taken off.
  //
  // `hold` keeps a menu so placed while it shows, for a menu that shows and
  // hides itself: Alpine's x-show or x-if, a `hidden` class. It places the menu
  // when it appears, when its content changes size, when the window does, and
  // when its control scrolls. `anchor` is the control, or a function that finds
  // it. A daisyUI `.dropdown` needs no call: the listeners below place each one
  // that opens at its own control. In Alpine markup, write x-menu
  // (alpine-bundle.js).
  //
  //   PanelTip.put(anchor, el, opts)    opts as for `place`, gutter 8 by default;
  //   PanelTip.hold(el, anchor, opts)   `match: true` gives the anchor's width.
  //                                     hold returns { place, detach }
  const STILL = { position: 'fixed', right: 'auto', bottom: 'auto', margin: '0', translate: 'none', scale: 'none', transitionProperty: 'opacity' };
  function put(anchor, el, { match = false, ...opts } = {}) {
    if (!anchor || !el) return null;
    const s = el.style;
    Object.assign(s, STILL, { left: '0px', top: '0px', maxHeight: '' });
    if (match) s.width = Math.round(rectOf(anchor).width) + 'px';
    // Its own classes may cap the height; the cap is read, then lifted to
    // measure the whole menu.
    const own = window.getComputedStyle(el), cap = own.maxHeight;
    if (own.flexWrap === 'wrap') s.flexWrap = 'nowrap';
    s.maxHeight = 'none';
    const at = place(anchor, el, { gutter: 8, ...(/px$/.test(cap) ? { maxHeight: parseFloat(cap) } : {}), ...opts, apply: true });
    if (own.overflowY === 'visible' && el.scrollHeight > at.maxHeight + 1) s.overflowY = 'auto';
    const r = el.getBoundingClientRect();
    if (r.width) {
      if (Math.abs(r.left - at.left) > 0.5) s.left = 2 * at.left - r.left + 'px';
      if (Math.abs(r.top - at.top) > 0.5) s.top = 2 * at.top - r.top + 'px';
    }
    return at;
  }
  const holds = new WeakMap();
  function hold(el, anchor, opts = {}) {
    if (!el) return { place() {}, detach() {} };
    holds.get(el)?.detach();
    const find = () => { const a = typeof anchor === 'function' ? anchor() : anchor; return a?.nodeType && !a.isConnected ? null : a; };
    const showing = () => el.isConnected && el.getClientRects().length > 0;
    let size = '', above = false;
    const placeNow = () => {
      if (!showing()) { size = ''; above = false; return; }
      const a = find();
      if (!a) return;
      // Measuring lifts the height, which would scroll the menu and any list in
      // it back to the top. A menu that opened above stays there as it shortens.
      const scrolled = [el, ...el.querySelectorAll('*')].filter((n) => n.scrollTop).map((n) => [n, n.scrollTop]);
      const o = typeof opts === 'function' ? opts() : opts;
      above = !!put(a, el, above ? { ...o, prefer: 'above' } : o)?.above;
      for (const [n, top] of scrolled) if (n.scrollTop !== top) n.scrollTop = top;
      size = el.offsetWidth + ' ' + el.offsetHeight;
    };
    // Placing can change the menu's height, and an observer told of its own
    // change reports an error, so it stops watching for the frame.
    const sizes = window.ResizeObserver ? new window.ResizeObserver(() => {
      if (!showing()) { size = ''; above = false; return; }
      if (size === el.offsetWidth + ' ' + el.offsetHeight) return;
      sizes.disconnect();
      placeNow();
      requestAnimationFrame(() => { if (holds.get(el) === held) sizes.observe(el); });
    }) : null;
    sizes?.observe(el);
    const onScroll = (e) => {
      if (!showing()) return;
      const a = find();
      if (!a?.nodeType || (e.target.contains?.(a) && !el.contains(e.target))) placeNow();
    };
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', placeNow);
    const held = {
      place: placeNow,
      detach() {
        sizes?.disconnect();
        document.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', placeNow);
        if (holds.get(el) === held) holds.delete(el);
      },
    };
    holds.set(el, held);
    placeNow();
    return held;
  }

  // daisyUI's dropdown: <details> opens by its summary, the other form by
  // focus. dropdown-end, -center and -top keep their meaning.
  let openDrop = null;
  const drop = (box) => {
    const menu = box?.querySelector('.dropdown-content');
    if (!menu || menu.closest('.dropdown') !== box) return;
    if (openDrop && openDrop.menu !== menu) { openDrop.held.detach(); openDrop = null; }
    const has = (c) => box.classList.contains('dropdown-' + c);
    openDrop ||= { menu, held: hold(menu, () => box.querySelector(':scope > summary') || box.firstElementChild,
      () => ({ align: has('end') ? 'end' : has('center') ? 'center' : 'start', prefer: has('top') ? 'above' : '' })) };
    openDrop.held.place();
  };
  document.addEventListener('toggle', (e) => { if (e.target.open && e.target.matches?.('details.dropdown')) drop(e.target); }, true);
  document.addEventListener('focusin', (e) => {
    const box = e.target.closest?.('.dropdown');
    if (box && !box.matches('details')) drop(box);
  });

  window.PanelTip = { closeHTML, wire, coarse, place, screenBottom, put, hold };
})();
