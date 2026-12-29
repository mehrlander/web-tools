// swipe-deck.js — the house swipe format: a snap-scrolling track of slides,
// and the fullscreen takeover that frames it. Generalized out of
// chat-render.js, which delegates to it, so a second consumer copying the
// chrome cannot fork the format.
//
// Framework-free and self-contained: no gh, no Alpine, no marked. A page loads
// it with gh.load('kits/swipe-deck.js'), in web-tools or in another repo
// (docs/loader.md#consumers-in-other-repos). It expects Tailwind + daisyUI +
// Phosphor on the host page for styling, which every consumer already loads.
//
//   swipeDeck.core(count, render, o?)  -> { track, go, active, count, onSlide,
//                                           build, drop, builtCount, destroy }
//   swipeDeck.open({ count, render, … }) -> handle
//   swipeDeck.drill(handle, { count, render, … }) -> handle   (a level down)
//   swipeDeck.entry({ count, noun, onOpen }) -> <button>      (see THE DOOR)
//   swipeDeck.keys(host, step, count) -> off()   (see THE KEYS OF A STRIP)
//   swipeDeck.strip({ el, onSlide, … }) -> driver   (see A STRIP A COMPONENT DRAWS)
//   swipeDeck.headerMenu(under, btn, rows, o?)   (see A MENU UNDER A HEADER ACTION)
//   swipeDeck.h, swipeDeck.stack, swipeDeck.top()
//
// `render(i, slide)` fills slide i. It is called lazily, for the active slide
// and its neighbours only, so a hundred-slide deck costs three slides of work
// on open. Call it as often as you like; the deck tracks what is built.
//
// core() options. open() takes these too and passes them down:
//   start           initial slide to build around; inline hosts still go() to it
//   behavior        how a programmatic go() moves: 'smooth' (default) or
//                   'instant'. See the note by go(); a deck driven by clicks
//                   or keys on a wide screen wants the second.
//   slideScroll     false hands the vertical axis to the slide's CONTENT, and
//                   drops the slide's padding with it. See the note by `scrolls`.
//   innerClass      replaces the inner wrapper's default `mx-auto max-w-2xl`.
//                   The classes holding a slide to one track width stay.
//   slideClass      extra classes on each slide section
//   keep            slides either side of the reader to retain (default 2).
//                   Past that a slide is emptied and rendered again on return.
//                   See the note by drop().
//   preload         neighbouring slides to build on either side when a slide
//                   becomes active (default 1; pass 0 for heavy slides such as
//                   PDFs that should build only when visited).
//   release(i, slide)  called before a slide is emptied, for a caller with
//                   references of its own to let go of
//   keys            Element | true. Left and Right step the track while the
//                   pointer is over that element or focus is inside it; true
//                   means the track itself. Pass the card the reader sees as
//                   the strip, head row included. See THE KEYS OF A STRIP.
//                   open() does not pass it down: a deck answers the arrows
//                   itself.
//   card(i)         the card slide i is a place in. Slides in a row naming one
//                   card share one slide of the track, and a move between them
//                   has no transition: render(i, slide) runs again on the
//                   slide already showing that card, for the caller to update
//                   in place. Between cards the track moves as ever, onto a
//                   card's first place going forward and its last going back.
//                   On a card of several places a swipe is a step, read when
//                   the finger lifts. The handle counts places. See places().
//
// open() options:
//   count, render   the deck itself (required)
//   title, subtitle header text
//   icon            Phosphor class for the header mark (default entry.icon, the door's glyph)
//   link  { href, title, icon?, svg? }   an open-elsewhere button in the
//                   header. `svg` is markup for a mark the Phosphor set has no
//                   glyph for, and takes precedence over `icon`.
//   download  { name, bytes?, href?, type?, title? } | (deck) => that | Promise
//                   the file the deck is showing, offered as a save button
//                   beside `link` (`ph-download-simple`, "Download <name>").
//                   `bytes` is a Uint8Array, ArrayBuffer, Blob or string, or a
//                   function of the core handle returning one or a promise of
//                   one, so a caller fetching the file anyway hands over the
//                   same promise and nothing is fetched twice. Bytes save
//                   through a Blob URL; `href` alone is followed with
//                   `download` set, which a CROSS-ORIGIN href ignores (it
//                   opens instead), so pass bytes whenever you hold them.
//                   `type` is the media type for bytes that are not a typed
//                   Blob. The whole source may be a function too, read on the
//                   tap; its button then says only "Download", having no name
//                   to give until then. See the note by the button.
//   index (i) => {title?, subtitle?, icon?, group?, section?, marks?} | string
//               marks: [{ icon, n, tone, tip }], what the item holds, drawn at
//               the row's end
//                   an optional labeler for the deck's CONTENTS. Supply it and
//                   the header MARK becomes a button opening the whole set as a
//                   list, current slide marked, tap to go. Returning nothing
//                   nameable is allowed and useful: the row then prints its
//                   number and the list is a jump rather than a table of
//                   contents. `group` is any value identifying what a slide
//                   belongs to; consecutive slides sharing one are clustered in
//                   the footer's dots. See the notes above the sheet and by the
//                   dots.
//   slidePad   the padding classes a SCROLLING slide carries, replacing the
//              default `px-4 py-5 sm:px-8 sm:py-8`. The default is a reading
//              measure and right for a slide that is prose; it is wrong for one
//              whose content sets its own edges, which is what kits/file-deck.js
//              passes a tighter value for. Ignored under `slideScroll: false`,
//              where the slide has no padding to give.
//   part       string: what the count counts, so it reads "part 1 of 6"
//   subheader  Element | (deck) => Element | null
//                   a row under the header the caller fills and the kit only
//                   places. Swap it per slide with `handle.setSubheader`. NOT
//                   for a control that changes `count`; see the note by the slot.
//   actions [{icon,title,onClick}] | [Element]   extra header buttons, left of
//                   `link`. Each onClick is handed the core handle AND its own
//                   button: the first answers which slide the reader is on, the
//                   second is what a popover anchors to. An Element passes
//                   through untouched.
//   render(i, slide, { setChrome })   open() hands render a third argument:
//                   setChrome({ note?, sub?, head?: Element, actions?: [as above] })
//                   lets the SLIDE put chrome in the header, shown while it is
//                   the active slide. The note leads the subtitle; `sub` takes
//                   the subtitle's place, the caller's text included; `head`
//                   takes the place of the title and the subtitle both, for a
//                   header that turns into a field, such as a search; the
//                   actions sit left of the caller's. Pass null to withdraw it.
//                   It is for facts and controls only the slide's component
//                   knows, such as a branch view's state and file deck or a
//                   session view's facts and search. Elements move in and out
//                   as the reader swipes, so build them as plain DOM, not as
//                   Alpine markup.
//   onSlide(i)      notified on every slide change
//   onClose()       fires when this deck is dismissed, at the end of cleanup.
//                   Where a parent re-reads what a drilled child changed.
//   start           slide index to open on, applied after first layout
//   back            dismiss button as a back chevron rather than an ✕. Set by
//                   drill(); rarely passed by hand.
//   replace         reuse the dismissed deck's history entry rather than
//                   pushing one. For swapping a deck at the same level.
//   immersive       hide the header and the footer while the reader scrolls
//                   DOWN inside a slide; restore both on the first upward
//                   scroll and on every slide change; TOGGLE both on a tap on
//                   the document (not on a control, not on the chrome), which
//                   is the only way in for a slide too short to scroll. Opt-in:
//                   a transcript wants its header as a constant anchor, a
//                   document wants the surface. A slide's element marked
//                   `data-sd-surface` (an editor) is exempt from both; one
//                   marked `data-sd-taps` (a sheet that selects on a tap) is
//                   exempt from the tap only. See the notes by the listener.
//
// open() returns a handle:
//   el, deck        the overlay element, and the core handle above
//   close()         dismiss, unwinding history and any deck stacked on this one
//   drop()          tear down without touching history; a caller uses close()
//   title           getter, reading the title span
//   setTitle, setSubtitle, setIcon, setTitleMark, setLink, setDownload,
//   setActions, setSubheader    retarget the header per slide; null withdraws
//                   a link or a download
//   menu(btn, rows, o2?)  the header dropdown, also hung on the core handle
//                   rows [{icon, label, onClick?, href?, active?, options?}].
//                   `options` [{label, title?, onClick}] makes the row a verb
//                   with its variants as small buttons on its right, the FAB's
//                   Note row: "Download  pp. 4–5  All" rather than two rows
//                   that repeat the verb. The row itself is then not a button.
//                   since that is what an action is handed
//   onTop           getter: whether this deck is the one the reader sees
//   extraEntries    getter: history entries this deck holds beyond its own,
//                   which is what lets dismiss() unwind a stack it did not build
//
// ── The host's dock hook ────────────────────────────────────────────────────
//
//   window.__deckPane = (intent) => { …express 'dock' or 'pane'… }
//   window.__deckPane.when = '(min-width: 1024px)'   // or a () => boolean
//
// Installing the hook is the CLAIM that this host can dock, and the pane toggle
// renders on that claim. `when` qualifies it: a media query string or a
// predicate, read on every sync rather than once, so a host whose answer
// depends on the width can say so instead of accepting an intent it will
// refuse. Omit it and the hook is unconditional. The kit re-asks whenever the
// answer can have changed (a media-query `when` is watched, a predicate gets
// `resize`) and releases both with the deck. `window.__deckWidth` is a separate
// claim, that the host can also be told how wide; see THE DRAG-SPLITTER.
//
//   window.__deckWidth = (pct?, commit?) => pct    // read with no argument
//   window.__deckWidth.when = …                    // as __deckPane.when
//   window.__deckWidth.min = 30, .max = 70         // or () => pct; default 20/80
//
// A page with no host of its own loads kits/deck-host.js, which installs both
// hooks and the frame variables, and docks a deck on the right from 1024px up.
//
// Opening locks background scroll and pushes a history entry, so the phone back
// button, Escape and ✕ all dismiss it, and the arrow keys step it. That entry is what makes
// this a takeover rather than a modal: on a phone, "back" is what a reader
// reaches for, and a modal that ignores it leaves the page instead.
//
// ── Drilling ────────────────────────────────────────────────────────────────
//
// `drill(parent, opts)` opens a deck one level down: the child covers the
// parent, the header becomes the child's, and leaving the child returns you to
// the parent at the slide you left it on. One deck is visible and one gesture
// means one thing, deliberately: two decks on screen would advertise a
// two-dimensional space that is not two-dimensional, since files are not
// aligned across branches and "next branch" has no meaning while you sit on
// file 7.
//
// drill() is thin because open() already stacks. It supplies three conventions:
// the dismiss button becomes a back chevron; the parent's title is prefixed
// onto the child's subtitle, a read-only breadcrumb; and `onClose` fires when
// the reader comes back up.
(() => {
  // A row's marks: what the item holds, as icons with a count, at its end
  // (index `marks`, [{ icon, n, tone, tip }]). Null for none.
  const marksEl = (list) => {
    if (!Array.isArray(list) || !list.length) return null;
    const box = document.createElement('span');
    box.className = 'mt-0.5 flex shrink-0 items-center gap-1.5';
    for (const m of list) {
      const s = document.createElement('span');
      s.className = 'flex items-center gap-0.5 ' + (m.tone || 'text-base-content/60');
      if (m.tip) { s.setAttribute('aria-label', m.tip); s.setAttribute('data-title-tip', m.tip); }
      const i = document.createElement('i');
      i.className = 'ph ' + m.icon + ' text-sm';
      s.append(i);
      if (m.n > 1) { const n = document.createElement('span'); n.className = 'font-mono text-xs tabular-nums'; n.textContent = String(m.n); s.append(n); }
      box.append(s);
    }
    return box;
  };
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === '' && k !== 'class') continue;
      if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k) el.append(k);
    return el;
  };

  let styled = false;
  const ensureStyle = () => {
    if (styled) return; styled = true;
    const s = document.createElement('style');
    // A SLIDE'S SCROLLBAR TAKES ITS WIDTH OUT OF ONE SIDE, which is invisible
    // until something in the slide runs to its edges. kits/md-diff.js does: a
    // changed block bleeds past the text so its tinted ring is visible, and
    // with a classic scrollbar the left ring sat 4px from the viewport and the
    // right ring 4px plus the bar. Reported 2026-09-18 from a desktop browser.
    //
    // `stable both-edges` reserves the space on both sides so the slide's
    // content stays centred, and the 640px floor is there because `stable`
    // reserves it whether or not the scrollbar would have taken it: measured
    // unconditional, it cost 20px of width at every size, so a phone whose
    // scrollbar overlays and takes nothing would have paid 10 a side for a bar
    // that does not exist. There is no media query for "this browser draws
    // classic scrollbars", so the width stands in for it.
    //
    // AND ONLY ON A SLIDE THAT SCROLLS (2026-09-18). `stable` reserves the
    // gutter on any slide whose overflow is not visible, and a filled slide is
    // `overflow-hidden`: it never draws a scrollbar, yet it paid the same 10px
    // a side, so a sheet opened in home's submittal reader sat inset from the
    // pane on both edges with nothing to explain the gap. The scrolling slide
    // is the one with `overflow-y-auto`, which is the class the rule keys on.
    //
    // A stylesheet rather than a class, for the reason `scroll-snap-stop` is an
    // inline style below: a class arriving in the DOM from a JS string exists
    // only if the browser build happened to generate a rule for it, and a media
    // query cannot be an inline style at all.
    s.textContent = '.sd-track::-webkit-scrollbar{display:none}'
      + '.sd-slide{scrollbar-width:thin}'
      + '@media (min-width:640px){.sd-slide.overflow-y-auto{scrollbar-gutter:stable both-edges}}'
      // On every element, since a pan's touch-action stops at the nearest scroller.
      + '.sd-track[data-sd-steps],.sd-track[data-sd-steps] *{touch-action:pan-y}'
      // A 1ms animation that changes nothing, so a track gets an
      // `animationstart` each time it is given a new box: put back into the
      // document after a move, or shown after display:none. core() listens
      // for it to put the track back on its slide (see `want` there).
      + '@keyframes sd-placed{from{--sd-placed:0}to{--sd-placed:1}}.sd-track{animation:sd-placed 1ms}';
    document.head.append(s);
  };

  // ── THE KEYS OF A STRIP ─────────────────────────────────────────────────
  //
  // A deck opened with open() answers Left and Right itself (onKey, inside
  // open()). A strip embedded in a page answered nothing unless its caller
  // wired a handler, and five had, each to the same rule: the branch page's
  // file strip, the file browser, the waiting view, the user-call form, and
  // budget-drs's corpusSwiper. This is that rule, once:
  //
  //   Left and Right only, with no modifier, and never while focus is in a
  //   field (an input, a textarea, a select, anything contentEditable).
  //
  //   The strip takes them while the pointer is over its HOST or focus is
  //   inside it. The host is what the reader sees as the strip, usually the
  //   card around the track with its head row, so the arrows answer over the
  //   card's name as well as over its body.
  //
  //   A CLICK IN THE HOST HANDS IT THE KEYS. keys() gives a host with no
  //   tabindex one of -1, so a click anywhere on the card, head row included,
  //   puts focus inside it and the arrows keep answering after the pointer
  //   leaves. A frame inside the card keeps every key while it has focus, as
  //   any document does; a click on the card's head row takes them back.
  //
  //   The innermost host wins. A strip inside another strip's card (budget-drs
  //   shows an item page as a card in a list's strip, and the page has strips
  //   of its own) takes the key while the pointer is over it, and the strip
  //   around it takes the key everywhere else on the card.
  //
  //   A strip under a deck is out of reach; one inside the deck on top takes
  //   the key while the pointer is over it, and anywhere else in the deck the
  //   arrows are the deck's. That is why the listener is on window in the
  //   CAPTURE phase and stops the event when it acts: the deck's onKey is a
  //   bubble-phase listener on window, so this one runs first whatever order
  //   the two were registered in, and the deck does not step too.
  //
  // core({ keys: host }) registers its own track. keys(host, step, count) is
  // the same rule for a track built some other way: `step(d)` moves by d and
  // `count()` says how many there are, under two meaning the key is not taken.
  // One registration per host, so registering again replaces it, which is what
  // a caller rebuilding its track into the same card wants. A host that has
  // left the document is forgotten on the next key; off() forgets it now.
  const KEYED = new Map();
  let keyedListening = false;
  const typingIn = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
  const onScreen = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.right > 0 && r.left < (window.innerWidth || Infinity);
  };
  // The step a key asks for, 0 for none: with a modifier it is the browser's
  // (Alt and Left is Back), and in a field it is the field's.
  const stepOf = e => e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || typingIn(e.target) ? 0
    : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  function onKeyedKey(e) {
    const d = stepOf(e);
    if (!d) return;
    const top = STACK[STACK.length - 1];
    let hit = null;
    for (const [host, k] of KEYED) {
      if (!host.isConnected) { KEYED.delete(host); continue; }
      if (k.count() < 2 || !onScreen(host)) continue;
      if (top && !top.el.contains(host)) continue;
      if (!host.matches(':hover') && !host.contains(document.activeElement)) continue;
      if (!hit || hit.host.contains(host)) hit = { host, step: k.step };
    }
    if (!hit) return;
    // AN ARROW CLAIMED INSIDE THE HOST IS LEFT TO ITS CLAIMANT: an element
    // marked `data-owns-arrows` (a workbook sheet with a cell selected, which
    // moves the selection) under the pointer or holding focus. Its own
    // listener hears the key after this one.
    for (const el of hit.host.querySelectorAll('[data-owns-arrows]')) {
      if (onScreen(el) && (el.matches(':hover') || el.contains(document.activeElement))) return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    hit.step(d);
  }
  function keys(host, step, count) {
    if (!host || typeof step !== 'function') return () => {};
    if (!host.hasAttribute('tabindex')) host.setAttribute('tabindex', '-1');
    const entry = { step, count: typeof count === 'function' ? count : () => Number(count) || 0 };
    KEYED.set(host, entry);
    if (!keyedListening) { keyedListening = true; window.addEventListener('keydown', onKeyedKey, true); }
    return () => { if (KEYED.get(host) === entry) KEYED.delete(host); };
  }

  // ── A STRIP A COMPONENT DRAWS ───────────────────────────────────────────
  //
  // core() builds its own track and fills each slide through a render
  // callback. Some components draw theirs in Alpine instead, because a card
  // there is Alpine markup with a viewer or md-diff mounted into it, which a
  // callback outside Alpine's tree cannot hold (waiting.js says so). strip()
  // is what MOVES such a strip, for all of them; the drawing stays the
  // component's. strip-one-owner.test.mjs fails on a copy of it.
  //
  //   swipeDeck.strip({ el, onSlide, onArrive?, slides?, at? })
  //     -> { read, scrolled, go, jump, nearest, inView, at, destroy }
  //
  //   el()          the strip element; a getter, since Alpine may replace it
  //   at()          the component's own slide index, when it keeps one; a
  //                 component that resets its index (a new branch, a shorter
  //                 list) would otherwise leave the driver reading a stale one
  //                 and a swipe back to that slide would go unreported
  //   slides(el)    its slides, by default the children marked data-slide
  //                 (x-for leaves its <template> in the strip as an anchor)
  //   onSlide(i)    the reader moved the strip to slide i; not called for go()
  //   onArrive(i)   a go() reached slide i, was already there, or gave up waiting
  //
  // Bind the strip's scroll to scrolled(), which reads once a frame; read() is
  // the same reading at once. go(i, instant) sets `at`, then scrolls, holding
  // every reading until the strip lands on i or 900ms pass, since a smooth
  // scroll passes the cards between and reading those back would walk the
  // selection through each; it returns false when the strip or slide i is not
  // drawn yet, so a caller waiting on arrival can stop waiting. jump(i) puts the strip on i without travelling,
  // waiting a few frames for a strip that has no width yet. A strip whose width
  // changes (a phone turned, a list hidden beside it) is put back on its card,
  // from its first reading or drive on.
  //
  // The slide in view is the one NEAREST THE STRIP'S LEFT EDGE, measured, never
  // divided out of scrollLeft: cards with a gap between them, or a strip with a
  // padding, put card i somewhere other than i × width. inView() gives every
  // slide any part of which shows, two during a swipe, for a component that
  // draws a slide as it comes.
  function strip(o = {}) {
    const el = typeof o.el === 'function' ? o.el : () => o.el;
    const slides = o.slides || (s => [...s.querySelectorAll(':scope > [data-slide]')]);
    let mine = 0, aim = -1, aimT = 0, raf = 0, ro = null, watched = null, width = 0, gone = false;
    const cur = () => (o.at ? o.at() : mine);
    const sized = s => !!s && !!s.getBoundingClientRect().width;
    const watch = s => {
      if (!s || s === watched || typeof ResizeObserver === 'undefined') return;
      if (ro) ro.disconnect();
      watched = s; width = s.clientWidth;
      ro = new ResizeObserver(() => {
        const w = s.clientWidth;
        if (w && w !== width) { width = w; api.jump(); }
      });
      ro.observe(s);
    };
    const nearest = () => {
      const s = el();
      if (!sized(s)) return -1;
      const x0 = s.getBoundingClientRect().left;
      let best = -1, near = Infinity;
      slides(s).forEach((k, i) => {
        const d = Math.abs(k.getBoundingClientRect().left - x0);
        if (d < near) { near = d; best = i; }
      });
      return best;
    };
    const inView = () => {
      const s = el();
      if (!sized(s)) return [];
      const a = s.getBoundingClientRect();
      return slides(s).flatMap((k, i) => { const b = k.getBoundingClientRect(); return b.right > a.left + 1 && b.left < a.right - 1 ? [i] : []; });
    };
    const land = () => { aim = -1; clearTimeout(aimT); };
    const read = () => {
      if (gone) return;
      // A strip only ever swiped by hand is watched from its first reading.
      watch(el());
      const best = nearest();
      if (best < 0) return;
      if (aim >= 0) {
        if (best !== aim) return;
        land();
        if (o.onArrive) o.onArrive(best);
      }
      if (best !== cur()) { mine = best; if (o.onSlide) o.onSlide(best); }
    };
    const api = {
      read,
      scrolled() {
        if (raf || gone) return;
        raf = requestAnimationFrame(() => { raf = 0; read(); });
      },
      nearest,
      inView,
      get at() { return cur(); },
      set at(i) { mine = i; },
      go(i, instant = false) {
        mine = i;
        // Watched before the slide is looked for: rows that arrive later are
        // drawn into a strip whose width is already being kept.
        const s = el();
        if (!s) return false;
        watch(s);
        const k = slides(s)[i];
        if (!k) return false;
        const x = k.getBoundingClientRect().left - s.getBoundingClientRect().left + s.scrollLeft;
        const there = () => Math.abs(s.scrollLeft - x) < 2;
        if (there()) { land(); if (o.onArrive) o.onArrive(i); return true; }
        aim = i; clearTimeout(aimT);
        aimT = setTimeout(() => { aim = -1; read(); if (o.onArrive) o.onArrive(cur()); }, 900);
        if (s.scrollTo) s.scrollTo({ left: x, behavior: instant ? 'instant' : 'smooth' });
        else s.scrollLeft = x;
        if (there()) { land(); if (o.onArrive) o.onArrive(i); }
        return true;
      },
      jump(i = cur(), tries = 6) {
        mine = i;
        requestAnimationFrame(() => {
          if (gone) return;
          if (!sized(el()) && tries > 0) return setTimeout(() => api.jump(cur(), tries - 1), 50);
          api.go(cur(), true);
        });
      },
      destroy() { gone = true; land(); if (ro) ro.disconnect(); if (raf) cancelAnimationFrame(raf); },
    };
    return api;
  }

  // The core: a horizontal snap track, one slide per item, each slide scrolling
  // inside itself when its content is long. Returns the track plus an
  // imperative handle, so different chrome (an inline nav, the takeover's
  // footer pager) can drive one track.
  function core(count, render, o = {}) {
    if (o.card) return places(count, render, o);
    ensureStyle();
    // `min-w-0` is what holds the deck to the viewport. The track is a GRID
    // item inside open()'s panel (and often a flex item inline), and both
    // default to `min-width: auto`, which is a floor at the content's
    // max-content size, not at zero. So a wide <pre> in any slide pushes the
    // track past its cell, and every slide inherits that width through
    // `w-full`. Constraining the track is what makes `w-full` on a slide
    // resolve to the visible width rather than to the content's.
    const track = h('div', {
      class: 'sd-track flex h-full w-full min-w-0 min-h-0 snap-x snap-mandatory overflow-x-auto scroll-smooth overscroll-x-contain',
      style: 'scrollbar-width:none',
    });
    const slides = [];
    const built = new Array(count).fill(false);
    let gone = false;
    // A slide is exactly one track width, always. `w-full shrink-0` rather
    // than `min-w-full`, and `min-w-0` on the inner, because both halves of
    // that are load-bearing in a flex track:
    //
    // A flex item defaults to `min-width: auto`, so `min-w-full` sets a floor
    // and no ceiling: one wide child (a <pre> of command output, a long table)
    // makes that slide wider than the track. It looks like a styling slip and
    // is not one. `go()` and `active()` compute in units of
    // `track.clientWidth`, so the moment any slide is wider than that, every
    // index past it is wrong: the pager scrolls to an offset that lands
    // mid-card, and the counter reports a slide the reader is not looking at.
    //
    // `min-w-0` on the inner is what lets a wide child scroll inside its own
    // `overflow-auto` box instead of pushing the slide open. The width classes
    // are applied unconditionally and `innerClass` replaces only the default
    // `mx-auto max-w-2xl`, since being one track wide is a property of being a
    // slide and not something a caller should have to remember.
    //
    // `slideScroll: false` hands the vertical axis to the slide's CONTENT
    // instead. A slide normally scrolls as one piece, which is right for a
    // transcript or a file; a slide that is itself an app with a pinned head
    // and a scrolling pane has to own that axis, and a scroller inside a
    // scroller would give the reader two places to drag. The slide then also
    // drops its padding, since a full-bleed child supplies its own.
    const scrolls = o.slideScroll !== false;
    for (let i = 0; i < count; i++) {
      const inner = h('div', {
        class: (scrolls ? 'w-full min-w-0 ' : 'h-full w-full min-w-0 ')
          + (o.innerClass || 'mx-auto max-w-2xl'),
      });
      slides.push(inner);
      const section = h('section', {
        class: 'sd-slide h-full w-full shrink-0 snap-center '
          + (scrolls ? 'overflow-y-auto ' + (o.slidePad || 'px-4 py-5 sm:px-8 sm:py-8') + ' '
                     : 'overflow-hidden ')
          + (o.slideClass || ''),
      }, inner);
      // ONE STOP PER GESTURE, for a deck whose middle slide is the point.
      // `snap-mandatory` says where a scroll may COME TO REST, not how far one
      // flick may carry: momentum crosses as many snap points as it has speed
      // for. On a three-stop track that means a normal flick skips the middle
      // reading, which is the one a reader is usually going to, and lands on the
      // far side. `scroll-snap-stop: always` makes each point a wall.
      //
      // An option rather than the default, because the cost is real the other
      // way: a deck of forty file cards is flicked THROUGH, and stopping at
      // every one would make that crawl. A deck of three readings is stepped.
      //
      // Honoured only where every slide has one height (pages/probe-snap.html):
      // iOS overshoots a track whose slides differ, and the caller sets that.
      //
      // An inline style rather than Tailwind's `snap-always`, for the reason
      // md-doc's containment is inline: a class arriving in the DOM from a JS
      // string exists only if the browser build happened to generate a rule for
      // it, and when it has not there is no error anywhere.
      if (o.snapStop) section.style.scrollSnapStop = 'always';
      track.append(section);
    }
    const build = i => {
      if (gone || i < 0 || i >= count || built[i]) return;
      built[i] = true;
      try { render(i, slides[i]); }
      catch (e) {
        // Said in the slide, and drawn again when the reader comes back to it.
        built[i] = false;
        slides[i].replaceChildren(h('p', { class: 'p-4 text-sm text-error break-words' }, 'This slide did not draw: ' + (e?.message || e)));
        window.__note?.(e, { where: 'kits/swipe-deck.js', why: `Slide ${i + 1} did not draw` });
      }
    };
    // …and let go of the ones the reader has left.
    //
    // Building lazily is only half the job. `built[i]` never cleared means a
    // deck retains every slide ever visited, which is free when a slide is
    // inert DOM and is not free at all when it is a live app: a deck of mounted
    // views then grows monotonically and gets slower the longer you read, which
    // is the worst shape a reader can meet.
    //
    // Emptying the slide is enough for a component framework to tear its tree
    // down, since Alpine destroys on removal; `release(i, slide)` is the hook
    // for a caller holding anything of its own, such as the keyed global a
    // mount travelled through.
    const KEEP = Number.isFinite(o.keep) ? o.keep : 2;
    const PRELOAD = Number.isFinite(o.preload) ? Math.max(0, Math.floor(o.preload)) : 1;
    const buildAround = c => {
      build(c);
      for (let d = 1; d <= PRELOAD; d++) { build(c - d); build(c + d); }
    };
    const drop = i => {
      if (i < 0 || i >= count || !built[i]) return;
      try { if (o.release) o.release(i, slides[i]); } catch {}
      slides[i].replaceChildren();
      built[i] = false;
    };
    const prune = a => { for (let i = 0; i < count; i++) if (Math.abs(i - a) > KEEP) drop(i); };
    const width = () => track.clientWidth || 1;
    // Before the observer below has put the track on `want`, its scrollLeft is 0
    // whatever slide the deck opened on, so the answer is `want`.
    const active = () => ro && (blind() || track.clientWidth !== seenW) ? want : Math.round(track.scrollLeft / width());
    // `behavior` lets a caller say how a programmatic move should feel.
    // Smooth is right for a deck a thumb drags, where the animation matches
    // the motion the reader started. It is wrong for one driven by a click or
    // a key on a wide screen: Chrome scales a smooth scroll's duration with
    // the DISTANCE, so the same change of slide takes proportionally longer
    // the wider the track, and a caller with no gesture behind it is left
    // waiting on an animation nobody asked for. `open()` already reached for
    // 'instant' on its start jump for the same reason.
    // `aim` is where a go() is headed while its scroll is still in flight, so a
    // key pressed again before the track arrives (or held, and repeating)
    // counts from there rather than from wherever the animation has got to.
    // It is forgotten once the track goes quiet, so a swipe by hand afterwards
    // is counted from where the hand left it.
    let aim = null, quiet = 0;
    // `want` is the slide the deck should be on: the last go()'s target, or
    // the slide the track last settled on. A TRACK WITH NO WIDTH cannot hold a
    // position. Built inside `display:none`, or before it is attached, its
    // clientWidth is 0, so go() computes `to * 1` and the track stays at 0; and
    // hiding a track that has width resets its scrollLeft to 0. Measured
    // 2026-12-11 (node/render/scenarios/md-diff-start.mjs): an md-diff block
    // built hidden lit its `inline` stop and showed `old`. So the track is
    // watched, and when its width changes (from 0 on first layout, or on a
    // resize) it is put back on `want` at once, as strip() does for its cards.
    // While it has no width it reports nothing, since what it would report is
    // the reset, not a reader's move. jsdom has neither layout nor
    // ResizeObserver, so there nothing changes.
    let want = Math.max(0, Math.min(count - 1, o.start || 0)), seenW = -1, ro = null;
    const go = (i, b) => {
      if (gone) return;
      const to = Math.max(0, Math.min(count - 1, i));
      want = to;
      aim = to === active() ? null : to;
      track.scrollTo({ left: to * width(), behavior: b || o.behavior || 'smooth' });
    };
    const blind = () => !!ro && !track.clientWidth;
    const place = () => {
      const w = track.clientWidth;
      if (w && Math.abs(track.scrollLeft - want * w) >= 1) {
        aim = null;
        track.scrollTo({ left: want * w, behavior: 'instant' });
      }
    };
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        if (gone) return;
        const w = track.clientWidth;
        if (w === seenW) return;
        seenW = w;
        place();
      });
      ro.observe(track);
    }
    // A TRACK MOVED IN THE DOCUMENT LOSES ITS POSITION and keeps its width.
    // Removing an element and putting it back (what Alpine's keyed x-for does
    // to a row's element when the rows reorder) gives the track a new box,
    // whose scrollLeft is 0. No scroll event fires, and the width before and
    // after is the same, so the observer above sees nothing. Measured
    // 2026-12-16 (node/render/scenarios/md-diff-start.mjs, `moved`): the Docs
    // view's Held tab regroups its list when the matters arrive, its strip's
    // keyed x-for moves each card, and every change block in the card showed
    // `old` with `inline` lit. The stylesheet gives every track a 1ms
    // animation, which restarts whenever the track gets a new box, so
    // `animationstart` is the one signal a re-insertion sends. It bubbles, so
    // a nested deck's is not this one's.
    const onMoved = (e) => { if (!gone && e.target === track) place(); };
    track.addEventListener('animationstart', onMoved);

    // `told` is the slide last reported: a scroll reports a change, not a frame.
    const listeners = [];
    let raf = 0, told = want;
    const onScroll = () => {
      if (gone) return;
      clearTimeout(quiet);
      quiet = setTimeout(() => { aim = null; }, 160);
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (gone || blind()) return;
        const a = active();
        if (aim == null) want = a;
        if (a === told) return;
        told = a;
        buildAround(a);
        prune(a);
        listeners.forEach(cb => cb(a));
      });
    };
    track.addEventListener('scroll', onScroll);
    let initial = requestAnimationFrame(() => {
      initial = 0;
      if (gone) return;
      const start = Math.max(0, Math.min(count - 1, o.start || 0));
      buildAround(start);
    });
    const step = d => go((aim ?? active()) + d);
    const offKeys = o.keys ? keys(o.keys === true ? track : o.keys, step, () => count) : null;
    const destroy = () => {
      if (gone) return;
      gone = true;
      if (initial) cancelAnimationFrame(initial);
      if (raf) cancelAnimationFrame(raf);
      initial = raf = 0;
      clearTimeout(quiet);
      quiet = 0; aim = null;
      ro?.disconnect(); ro = null;
      offKeys?.();
      track.removeEventListener('scroll', onScroll);
      track.removeEventListener('animationstart', onMoved);
      listeners.length = 0;
      for (let i = 0; i < count; i++) drop(i);
      track.replaceChildren();
      slides.length = 0;
      track.remove();
    };
    return { track, go, step, active, count, onSlide: cb => gone ? 0 : listeners.push(cb), build, drop, destroy,
             get builtCount(){ return built.filter(Boolean).length; } };
  }

  // core() with card(i): a core of one slide per card, under a handle that
  // counts places. `at` is the reader's place and `aim` where a move between
  // cards is headed; a card off the reader's shows its last place behind them
  // and its first ahead.
  function places(count, render, o) {
    const of = [], first = [], last = [];
    for (let i = 0; i < count; i++) {
      if (!i || o.card(i) !== o.card(i - 1)) first.push(i);
      of.push(first.length - 1);
      last[first.length - 1] = i;
    }
    const clamp = i => Math.max(0, Math.min(count - 1, i));
    let at = clamp(o.start || 0), aim = null, gone = false;
    const shown = new Map(), listeners = [];
    const want = k => aim != null && of[aim] === k ? aim : k === of[at] ? at : k < of[at] ? last[k] : first[k];
    const inner = core(first.length, (k, el) => { shown.set(k, want(k)); render(shown.get(k), el); }, {
      ...o, card: null, keys: null, start: of[at],
      release: (k, el) => { const i = shown.get(k); shown.delete(k); if (o.release) o.release(i, el); },
    });
    const track = inner.track;
    const host = o.keys && o.keys !== true ? o.keys : track;
    // Focus in a card redrawn in place goes to the host, which keeps the keys.
    const redraw = k => {
      if (gone) return;
      const i = want(k), el = track.children[k] && track.children[k].firstElementChild;
      if (!el || !shown.has(k) || shown.get(k) === i) return;
      const had = el.contains(document.activeElement);
      if (o.release) o.release(shown.get(k), el);
      shown.set(k, i);
      render(i, el);
      if (had && !el.contains(document.activeElement) && host.focus) host.focus({ preventScroll: true });
    };
    const hold = () => track.toggleAttribute('data-sd-steps', first[of[at]] < last[of[at]]);
    const land = (t, report) => {
      if (gone) return;
      const moved = t !== at;
      at = t;
      for (const k of [...shown.keys()]) redraw(k);
      hold();
      if (moved || report) listeners.forEach(cb => cb(at));
    };
    inner.onSlide(k => {
      const t = aim != null && of[aim] === k ? aim : k === of[at] ? at : k > of[at] ? first[k] : last[k];
      if (t === aim) aim = null;
      land(t, true);
    });
    // As in core(), aim is forgotten once the track goes quiet.
    let quiet = 0;
    const onScroll = () => {
      if (gone) return;
      clearTimeout(quiet);
      quiet = setTimeout(() => { if (aim != null) { aim = null; land(at); } }, 160);
    };
    track.addEventListener('scroll', onScroll);
    const go = (i, b) => {
      if (gone) return;
      const to = clamp(i), k = of[to];
      if (aim == null && k === of[at]) { inner.go(k, 'instant'); land(to); return; }
      aim = to;
      redraw(k);
      inner.go(k, b);
      if (Math.abs(track.scrollLeft - k * (track.clientWidth || 1)) < 1) { aim = null; land(to); }
    };
    const step = d => go((aim ?? at) + d);
    // data-sd-steps holds the track still under a horizontal pan.
    let x0 = null, y0 = 0;
    const onTouchStart = e => {
      if (gone) return;
      const t = e.touches[0];
      x0 = e.touches.length === 1 && track.hasAttribute('data-sd-steps') && !typingIn(e.target) ? t.clientX : null;
      y0 = t.clientY;
      side = null;
    };
    track.addEventListener('touchstart', onTouchStart, { passive: true });
    // AND A CANCELLED touchmove, because the stylesheet's pan-y is not enough
    // on a phone. Reported 2026-11-25 on pages/stepwise.html, whose slides
    // scroll: a finger swipe on a card of several places slid the track to
    // the next card. Headless Chromium honoured pan-y and held; with pan-y
    // overridden to auto, the same CDP touch drag slid the track, as on the
    // phone. docs/ios-sheet-drags.md has the device rule: touch-action is
    // necessary and not sufficient, and a scrolling surface can only cancel
    // touchmove, gated on something the gesture has already said (its
    // variant E). Here that is the first move's direction: sideways is a
    // step, so its moves are cancelled; anything else scrolls as ever.
    let side = null;
    const onTouchMove = e => {
      if (gone || x0 == null) return;
      const t = e.touches[0], dx = Math.abs(t.clientX - x0), dy = Math.abs(t.clientY - y0);
      if (side == null && dx + dy > 3) side = dx > dy;
      if (side && e.cancelable) e.preventDefault();
    };
    track.addEventListener('touchmove', onTouchMove, { passive: false });
    const onTouchEnd = e => {
      if (gone) return;
      side = null;
      if (x0 == null) return;
      const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    };
    track.addEventListener('touchend', onTouchEnd, { passive: true });
    hold();
    const offKeys = o.keys ? keys(host, step, () => count) : null;
    const destroy = () => {
      if (gone) return;
      gone = true;
      clearTimeout(quiet);
      quiet = 0; aim = x0 = side = null;
      offKeys?.();
      track.removeEventListener('scroll', onScroll);
      track.removeEventListener('touchstart', onTouchStart);
      track.removeEventListener('touchmove', onTouchMove);
      track.removeEventListener('touchend', onTouchEnd);
      listeners.length = 0;
      inner.destroy();
      shown.clear();
    };
    const inRange = f => i => { if (!gone && i >= 0 && i < count) f(of[i]); };
    return { track, go, step, active: () => at, count, onSlide: cb => gone ? 0 : listeners.push(cb), destroy,
             build: inRange(inner.build), drop: inRange(inner.drop),
             get builtCount(){ return inner.builtCount; } };
  }

  // Every open deck, oldest first. The last entry is the one the reader is
  // looking at, and the only one that answers a key or a Back. See the
  // stacking note inside open().
  const STACK = [];
  // WHETHER A DECK IS OPEN IS THE KIT'S FACT, and it is a different fact from
  // `data-deck-pane`, which the host owns and which records a standing reader
  // PREFERENCE. The preference is right to persist (the next file should open
  // docked too); the reflow has to end with the deck. Keying a dock's reflow on
  // the preference alone leaves a padding-right the width of a deck that is no
  // longer there, on every view and across reloads.
  const syncDeckOpen = () => {
    const root = document.documentElement;
    if (STACK.length) root.dataset.deckOpen = '';
    else delete root.dataset.deckOpen;
  };

  // ── A MENU UNDER A HEADER ACTION ─────────────────────────────────────
  //
  // The kit's, not the caller's, because placing it is the one part only the
  // kit can answer: the popover hangs from the action cluster, inside the
  // header's own stacking context and above the track. A caller that built
  // its own would be guessing at both.
  //
  // Rows are { label, icon, href | onClick, active }. An href opens in a new
  // tab and closes the menu; an onClick closes it first, so a row that
  // rebuilds the header is not removing the element it is running inside.
  // The outside click is captured rather than bubbled and armed a tick late,
  // or the same tap that opened the menu closes it again.
  // `under` is the header the menu hangs below: the takeover's own, or a
  // linked-swiper head row (kits/linked-swiper.js) that shows a slide's chrome.
  //
  // One is open at a time: its own button closes it, and so does Escape, before
  // the deck under it takes the key.
  let openMenu = null;
  const closeMenu = () => {
    const was = openMenu?.box.isConnected ? openMenu : null;
    openMenu?.close();
    return was;
  };
  function headerMenu(under, btn, rows, o2 = {}) {
    if (closeMenu()?.btn === btn || !rows || !rows.length) return;
    // The width is the caller's: a menu of view modes wants less than one of
    // file destinations, and neither is the kit's business beyond placing it.
    // Which SIDE it opens from is the kit's, and is measured below.
    const box = h('ul', { class: 'sd-hdr-menu menu absolute z-[80] '
                               + (o2.width || 'w-52')
                               + ' rounded-box border border-base-300 bg-base-200 p-2 shadow-xl' });
    const away = (e) => { if (!box.contains(e.target) && !btn.contains(e.target)) close(); };
    const close = () => {
      box.remove();
      document.removeEventListener('click', away, true);
      if (openMenu?.box === box) openMenu = null;
    };
    openMenu = { box, btn, close };
    for (const r of rows) {
      if (r.options && r.options.length) {
        const opts = r.options.map(o => {
          const b = h('button', { class: 'btn btn-ghost btn-xs', 'data-title-tip': o.title || '' }, o.label || '');
          b.addEventListener('click', (e) => { e.stopPropagation(); close(); if (o.onClick) o.onClick(); });
          return b;
        });
        box.append(h('li', {}, h('div', { class: 'flex items-center gap-2' },
          h('i', { class: 'ph ' + (r.icon || 'ph-dot') }), h('span', {}, r.label || ''),
          h('span', { class: 'ml-auto flex gap-0.5' }, ...opts))));
        continue;
      }
      const a = h(r.href ? 'a' : 'button', { class: r.active ? 'menu-active active' : '' },
        h('i', { class: 'ph ' + (r.icon || 'ph-dot') }), h('span', {}, r.label || ''));
      if (r.href) { a.href = r.href; a.target = '_blank'; a.rel = 'noopener'; }
      a.addEventListener('click', () => { close(); if (r.onClick) r.onClick(); });
      box.append(h('li', {}, a));
    }
    // A header ACTION sits in a `display: contents` wrapper (actionWrap), which
    // has no box: measured, it reads as the viewport's left edge, and the
    // menu opened there rather than under its button (seen 2026-09-24 on the
    // PowerShell file deck at desktop width). Hang it from the row that
    // wrapper's children lay out in, offset to the button's own left edge.
    let host = btn.parentElement, dx = 0;
    if (host && getComputedStyle(host).display === 'contents' && host.parentElement) {
      host = host.parentElement;
      dx = btn.getBoundingClientRect().left - host.getBoundingClientRect().left;
    }
    if (host && getComputedStyle(host).position === 'static') host.style.position = 'relative';
    (host || btn).append(box);
    // ── WHERE IT OPENS, MEASURED ─────────────────────────────────────────
    //
    // A hardcoded right-0 is correct for an anchor in the header's right-hand
    // cluster and wrong for one anywhere else: a mark beside the title opens
    // its menu leftward across the whole header, away from the thing it
    // belongs to. The caller cannot declare the side either, since the anchor
    // moves with the title's length and the room depends on the viewport and
    // on whether the deck is docked.
    //
    // SO IT SLIDES RATHER THAN FLIPS. Opening from the anchor's own left edge
    // is the intent; where that runs off the right, shift back by exactly the
    // overflow, which keeps the menu under its mark instead of throwing it to
    // the far side. Flipping is no better than a hardcoded side: at phone
    // widths a menu is usually WIDER than the room beside its mark (measured:
    // a 224px menu on a mark at x=180 has 202px), so it flips every time and
    // still opens well to the LEFT of its mark.
    //
    // Appended before measuring because the width is a class, not a number
    // this can compute.
    //
    // AND MEASURED AGAIN ON THE NEXT FRAME. A page on the Tailwind browser
    // build writes a class's CSS only after the class first appears in the
    // DOM, so the first menu a session opens can be measured before `absolute`
    // and its width exist. Measured 2026-09-24 on the budget-drs request
    // viewer at 1320px: the first open read an overflow of about 8px against
    // a real 82px and hung 74px off the right edge; the second open, with the
    // CSS in place, was correct. The second read settles on the real box.
    const place = () => {
      if (!box.isConnected) return;
      const anchor = (host || btn).getBoundingClientRect();
      // BELOW THE HEADER, not below the anchor. top-full hangs the box off
      // whatever it is nested in, which for a mark inside the h1 is the title
      // TEXT: the menu then started mid-header and covered the crumb under it.
      // The header is the thing a header menu belongs under, and only the kit
      // knows where that ends.
      box.style.top = (under.getBoundingClientRect().bottom + 4 - anchor.top) + 'px';
      box.style.left = dx + 'px';
      const r = box.getBoundingClientRect();
      const over = r.right - (window.innerWidth - 8);
      if (over > 0) {
        // Never past the viewport's left edge: a menu wider than the room
        // beside its anchor is pinned rather than hung off the side, since
        // half a menu on screen is worse than one that is not aligned.
        box.style.left = Math.max(8 - anchor.left, dx - over) + 'px';
      }
    };
    place();
    requestAnimationFrame(place);
    setTimeout(() => { if (openMenu?.box === box) document.addEventListener('click', away, true); }, 0);
  }

  // The fullscreen takeover: a framed panel over the page, header / track /
  // footer pager. Dots while they stay countable, a progress bar past that.
  function open(o = {}) {
    const total = o.count || 0;
    // Each slide's header chrome (see render's third argument above), kept by
    // index and painted for the active slide. `paintChrome` is a no-op until
    // the header exists, since core() renders the first slides before it does.
    const chrome = [];
    let paintChrome = () => {};
    const render = (i, slide) => o.render(i, slide, {
      setChrome: (c) => { chrome[i] = c || null; paintChrome(); },
    });
    const release = (i, slide) => {
      chrome[i] = null; paintChrome();
      if (o.release) o.release(i, slide);
    };
    // Without `keys`: the deck's own onKey answers the arrows.
    const deck = core(total, render, { ...o, release, keys: null });
    let handle;                       // this deck's own entry in STACK

    // ── THE PANE, AND WHY THE LOCK IS CONDITIONAL ON IT ───────────────────
    // `data-deck-pane` on :root takes three values, and the HOST owns it:
    //
    //   full   the deck takes the window                (a phone, always)
    //   inset  it takes the app's content pane          (lg+, beside a sidebar)
    //   dock   it takes PART of that pane, and the list it was opened from
    //          keeps the rest
    //
    // The first two cover everything the reader could otherwise use, so the
    // deck locks page scroll under them. `dock` is the one that must not: the
    // host is deliberately keeping a column of itself on screen, and a locked
    // page there leaves a list you can see, point at, and not move. That is why
    // a docked state could not just be a third width.
    //
    // THE HOOK IS THE CLAIM, the rule `__deckNavigate` already runs on: a host
    // that can dock says so by installing `window.__deckPane`, and only then
    // does the toggle render. A page with no hook gets the deck it had before
    // this existed.
    //
    // What travels on it is an INTENT, 'dock' or 'pane', never an attribute
    // value: which value expresses "beside the list", with this host's sidebar
    // at this width, is the host's to decide. The kit reads the attribute back
    // to see where it landed, so a host free to refuse (too narrow, no list on
    // this view) reports that by simply not changing it.
    const prevOverflow = document.documentElement.style.overflow;
    const paneOf = () => document.documentElement.dataset.deckPane || 'full';
    // CAN it dock, right now. Dockability is rarely a property of the HOST: it
    // is a property of the width, or of whether this view has a list to sit
    // beside. Answered once at boot, a narrow viewport gets a pane toggle whose
    // intent the host then refuses, and an inert control reads as broken rather
    // than absent. So `when` is read on every sync; a hook without one is
    // unconditional, which is what the contract meant before `when` existed.
    //
    // Deliberately NOT a probe call like `__deckPane('query')`: a capability
    // question that runs the intent sink is a question with side effects, and
    // the one host implementing this contract would have answered it by
    // actually changing the pane.
    // One reading of `when` for both hooks: the width hook's qualifier means
    // the same thing as the pane hook's, so it is read the same way.
    const claimHolds = (fn) => {
      if (typeof fn !== 'function') return false;
      const w = fn.when;
      if (typeof w === 'function') { try { return !!w(); } catch { return false; } }
      if (typeof w === 'string') { try { return matchMedia(w).matches; } catch { return true; } }
      return true;
    };
    const dockAllowed = () => claimHolds(window.__deckPane);
    const applyLock = () => {
      document.documentElement.style.overflow = paneOf() === 'dock' ? prevOverflow : 'hidden';
    };

    // THE OVERLAY IS DELIBERATELY TRANSPARENT. It carries no background at all:
    // the panel is the takeover, and the ground around it is left showing the
    // page the reader came from. A scrim was considered and refused, since
    // black at 40% is a colour that appears nowhere else in the palette and is
    // what makes a dialog read as pasted over an app rather than part of it.
    //
    // It got here by accident and is kept on purpose. A comma-joined
    // "gradient, colour" inside one `bg-[…]` compiles to nothing, silently,
    // since Tailwind resolves such a value to `background-color` OR
    // `background-image` and it is neither (the same drop as
    // `divide-base-200`, the mechanics reference, Key Conventions 7). Painting
    // the intended base-200 was then tried and rejected, and this is written
    // out rather than left as a dead class so nothing "fixes" it back.
    // THE FRAME IS THE HOST'S TO NARROW. `--deck-left` defaults to 0, so a page
    // with nothing to say gets the whole viewport. An app with persistent
    // chrome beside its content sets it to that chrome's width and the takeover
    // occupies the CONTENT PANE rather than the window; `--deck-top` is the
    // same on the other axis, for a header row above the content.
    //
    // WHO SETS THEM, since a named implementation is easier to follow than an
    // abstraction. The app (app/index.html) MEASURES both, off the real
    // <header> and <aside>, because the header is conditional on headerOn and
    // the sidebar's width is an lg:/xl: pair (a hidden element measures 0, the
    // right answer for free). The budget-drs app (mehrlander/budget-drs,
    // app/view/app.html) STATES its sidebar as 18rem, matching a w-72 that is
    // not responsive, and MEASURES its navbar into `--drs-navh`. The split
    // between stating and measuring follows which of
    // the two can actually change. Both map them in at lg and up only, so a
    // phone keeps the full-window takeover.
    //
    // `--deck-bottom` is the fourth of these and the last to arrive (2026-09-08,
    // for kits/annotate.js docking a reader on a page that has no host at all).
    // Chrome BELOW the content is rarer than a header or a sidebar, but it is
    // the same fact: something is floating there that the reader is meant to
    // keep using, and a takeover reaching the bottom edge puts itself on top of
    // it. The fab launcher is the case (alpineComponents/fab.js, fixed at the
    // bottom-right and painting above everything on purpose), and it landed on
    // the far end's own destination row.
    //
    // These resolve against the nearest VIEWPORT, so a page embedded in an
    // iframe describes its own chrome and needs no awareness of whatever frames
    // it: the app hosts the budget-drs app that way and neither side needs a
    // branch for it.
    //
    // Variables rather than options because they are responsive and
    // conditional, and the host already knows both; a number passed at open()
    // would freeze whatever the window happened to be that moment.
    // `sd-overlay` is a HOOK, not a style: the frame is expressed in Tailwind
    // classes that changed the day the takeover moved into the view pane, and
    // anything selecting on those was selecting on a layout decision.
    const overlay = h('div', { class: 'sd-overlay fixed right-0 bottom-[var(--deck-bottom,0px)] top-[var(--deck-top,0px)] left-[var(--deck-left,0px)] z-[70] overflow-hidden' });
    // `grid-cols-[minmax(0,1fr)]` is the one that finally holds the width, and
    // it is the third link in a chain where fixing only the first two changes
    // nothing measurable. A grid's implicit column is `auto`, which sizes to
    // its content's max-content width, and `min-w-0` on the ITEM cannot shrink
    // a column that is already that wide. `minmax(0,1fr)` is the canonical
    // spelling of "one column, never wider than the grid".
    //
    // The three together are the whole fix: the column may not exceed the
    // panel, the track may not exceed the column, and a slide is exactly one
    // track wide. Any one alone leaves the deck cut off on a phone.
    //
    // IT FILLS THE FRAME, at every width. A centred rounded card with a margin
    // reads as a dialog pasted over the app, and over the app it floated
    // across the sidebar, putting chrome you were still meant to be able to use
    // under a card you had to dismiss.
    //
    // A filled frame leaves nothing beside it to tap, so ✕, Escape and Back
    // carry dismissal everywhere. A left border, only when the frame is actually inset, keeps the
    // panel from bleeding into the chrome beside it.
    // FOUR ROWS, and the second is usually empty. Each child NAMES ITS ROW
    // (`row-start-*`) rather than being auto-placed, and that is not tidiness.
    // The subheader carries `empty:hidden`, which is `display: none`, and a
    // `display: none` child is not a grid item at all: auto-placement then
    // slides every later child up a row, putting the track in row 2 (`auto`,
    // sized to its content) and the footer in row 3 (`1fr`, the rest).
    //
    // That looks correct almost always, because an auto row clamps to the space
    // available and a slide's content is normally taller than the panel. The
    // tell appears only when a slide's content contributes NO intrinsic height,
    // which an absolutely positioned child does: the track collapses and the
    // footer takes the panel. The track needs the definite row.
    const panel = h('div', { class: 'relative grid h-full w-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr_auto] overflow-hidden bg-base-100 border-base-300 [border-left-width:var(--deck-border,0px)]' });

    // ✕ at the root, ‹ one level down. The glyph is the only promise the
    // header makes about where dismissing lands you, so it has to be true.
    const closeBtn = h('button', {
      class: 'btn btn-ghost btn-sm btn-circle shrink-0',
      'aria-label': o.back ? 'Back' : 'Close',
      'data-title-tip': o.back ? 'Back' : 'Close',
    }, h('i', { class: o.back ? 'ph ph-caret-left text-xl' : 'ph ph-x text-lg' }));
    const curEl = h('span', {}, '1');
    // THE COUNT SHOWS AT EVERY WIDTH (owner, 2026-11-07): which slide and how
    // many are what a reader swiping a set needs from the header, beside a
    // title that names the slide in view. It used to hide below `sm`, on the
    // ground that the footer's dots already say position, which left a phone
    // reader no count where they look.
    // ON A DECK OF ONE IT GOES ENTIRELY, with the pager: "1 / 1" is a
    // position within a set of one, which is not a position. See the note by
    // the footer.
    const pill = h('div', { 'data-sd-count': '1', class: (total > 1 ? 'block' : 'hidden')
      + ' shrink-0 rounded-full border border-base-300 bg-base-200 px-3 py-1 font-mono text-xs tabular-nums text-base-content/60' },
      ...(o.part ? [o.part + ' ', curEl, ' of ' + total]
        : [curEl, h('span', { class: 'mx-0.5 opacity-40' }, '/'), h('span', {}, String(total))]));
    // Always built, hidden when there is nothing to point at: a deck whose
    // slides are different subjects (branches across repos) gets a different
    // exit per slide, and creating the button lazily would mean rebuilding the
    // header rather than retargeting it.
    const linkIcon = h('i', { class: 'ph ph-arrow-square-out text-base' });
    const linkBtn = h('a', {
      class: 'btn btn-ghost btn-sm btn-circle shrink-0', target: '_blank', rel: 'noopener',
    }, linkIcon);
    const setLink = (l) => {
      if (l && l.href) {
        linkBtn.href = l.href;
        linkBtn.dataset.titleTip = l.title || 'Open';
        linkBtn.setAttribute('aria-label', l.title || 'Open');
        // Markup wins over a glyph, and the deck keeps neither: a retarget
        // swaps the whole button face, so a slide offering a Phosphor icon
        // after one offering a logomark leaves nothing of the logomark behind.
        if (l.svg) linkBtn.innerHTML = l.svg;
        else {
          linkIcon.className = `ph ${l.icon || 'ph-arrow-square-out'} text-base`;
          linkBtn.replaceChildren(linkIcon);
        }
        linkBtn.style.display = '';
      } else linkBtn.style.display = 'none';
    };
    setLink(o.link);
    // ── THE FILE, TO KEEP ────────────────────────────────────────────────
    //
    // A deck showing a FILE (a workbook through the viewer, a PDF, a module's
    // text) owes the reader a way to keep it, and until 2026-11-23 each caller
    // that noticed hand-rolled one in a header menu while the rest offered
    // nothing. The owner called that an oversight, and it is the kit's: the
    // takeover covers the page the file came from, so the only download a
    // reader can reach is one the header carries.
    //
    // Built always and hidden when there is nothing to keep, for the reason
    // the link button is: a deck of mixed slides retargets it per slide. It
    // sits left of the link because both answer "this file, elsewhere", and
    // the link keeps the end of the cluster, next to the count, where it has
    // always been.
    //
    // A BUTTON, not an `<a download>`, because the bytes are often not in hand
    // when the header is drawn: the viewer is still fetching them. The source
    // is resolved on the tap, so a function or a pending promise costs nothing
    // until a reader asks, and the button spins while it waits.
    let dlSrc = null, dlBusy = false;
    const dlIcon = h('i', { class: 'ph ph-download-simple text-base' });
    const dlBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm btn-circle shrink-0' }, dlIcon);
    const dlTitle = (s) => typeof s === 'function' ? 'Download'
      : s.title || (s.name ? `Download ${s.name}` : 'Download');
    const setDownload = (s) => {
      dlSrc = s && (typeof s === 'function' || s.bytes != null || s.href) ? s : null;
      if (!dlSrc) { dlBtn.style.display = 'none'; return; }
      dlBtn.dataset.titleTip = dlTitle(dlSrc);
      dlBtn.setAttribute('aria-label', dlBtn.dataset.titleTip);
      dlBtn.style.display = '';
    };
    // The anchor joins the document for its click: a detached one is ignored
    // by some engines. The object URL outlives the click by a minute, since
    // revoking it while the save is still starting can cancel the save.
    const save = (href, name, bytes) => {
      const a = h('a', { href });
      a.setAttribute('download', name || '');
      if (!bytes) { a.target = '_blank'; a.rel = 'noopener'; }
      document.body.append(a);
      a.click();
      a.remove();
    };
    const saveBytes = (bytes, name, type) => {
      const blob = bytes instanceof Blob ? bytes
        : new Blob([bytes], { type: type || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      save(url, name || 'download', true);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
    dlBtn.addEventListener('click', async () => {
      if (dlBusy || !dlSrc) return;
      const src = dlSrc;
      dlBusy = true;
      dlIcon.className = 'loading loading-spinner loading-xs';
      try {
        const s = typeof src === 'function' ? await src(deck) : src;
        if (s) {
          let bytes = typeof s.bytes === 'function' ? s.bytes(deck) : s.bytes;
          bytes = await bytes;
          if (bytes != null) saveBytes(bytes, s.name, s.type);
          else if (s.href) save(s.href, s.name, null);
        }
        dlIcon.className = 'ph ph-download-simple text-base';
      } catch (e) {
          // Said on the header's own line: a phone opens no tip on a live button.
          const why = `Download failed: ${(e && e.message) || e}`;
          window.__note?.(e, { where: 'kits/swipe-deck.js', why });
          dlIcon.className = 'ph ph-warning-circle text-base text-error';
          const line = failed = h('span', { class: 'text-error', 'data-sd-failed': '1' }, why);
          paintChrome();
          setTimeout(() => {
            dlIcon.className = 'ph ph-download-simple text-base';
            if (failed === line) { failed = null; paintChrome(); }
          }, 4000);
      } finally { dlBusy = false; }
    });
    setDownload(o.download);
    const actionBtn = (a) => {
      const b = h('button', {
        class: 'btn btn-ghost btn-sm btn-circle shrink-0',
        'data-title-tip': a.title || '', 'aria-label': a.title || 'Action',
      }, h('i', { class: `ph ${a.icon || 'ph-dots-three'} text-base` }));
      b.addEventListener('click', () => a.onClick(deck, b));
      return b;
    };
    // An entry is either a spec this kit draws, or an ELEMENT the caller has
    // already built. The element form exists because a slide's component can
    // own chrome the deck cannot describe as {icon, title, onClick}: the file
    // viewer's mode and open-elsewhere menus are its own, and a host framing it
    // wants them in this header rather than in a second one below. Elements
    // pass through untouched, so what a caller hands over is what appears.
    const buildActions = (list) =>
      (list || []).filter(a => a instanceof Element || (a && typeof a.onClick === 'function'))
                  .map(a => a instanceof Element ? a : actionBtn(a));
    // A CONTAINER SO THE SET CAN BE RETARGETED, not just built. Actions spread
    // into the header once at open are right for a deck whose slides are the
    // same kind of thing and wrong for one whose slides are not: a staged set
    // holds a CSV beside a note, and only one of them has anything to offer.
    // `display: contents` keeps the buttons flex children of the header, so
    // retargeting changes what is offered without moving the row.
    const actionWrap = h('span', { class: 'contents' }, ...buildActions(o.actions));
    const slideActs = h('span', { class: 'contents' });
    // The dock toggle. Left of the caller's own actions because it operates the
    // DECK rather than the file in it, which is the same reason ✕ sits at the
    // far end: chrome that is always about the frame stays put, and chrome that
    // changes with the slide clusters by the pill. Its icon names what tapping
    // does, not the state it is in, so the row never has to be read twice.
    const paneIcon = h('i', { class: 'ph ph-square-split-horizontal text-base' });
    const paneBtn = h('button', { class: 'btn btn-ghost btn-sm btn-circle shrink-0' }, paneIcon);
    const syncPane = () => {
      if (!dockAllowed()) { paneBtn.style.display = 'none'; return; }
      const docked = paneOf() === 'dock';
      paneBtn.style.display = '';
      paneBtn.dataset.titleTip = docked ? 'Fill the pane' : 'Dock beside the list';
      paneBtn.setAttribute('aria-label', paneBtn.dataset.titleTip);
      paneBtn.setAttribute('aria-pressed', String(docked));
      paneIcon.className = 'ph ' + (docked ? 'ph-arrows-out' : 'ph-square-split-horizontal') + ' text-base';
    };
    paneBtn.addEventListener('click', () => {
      window.__deckPane?.(paneOf() === 'dock' ? 'pane' : 'dock');
      syncPane();
      applyLock();
      syncSplitter();
    });
    syncPane();
    // …and re-ask when the answer can have changed. Read at open and on the
    // deck's own toggle and nowhere else, a deck opened on a phone and then
    // rotated into a dockable width keeps the answer it was born with for the
    // rest of its life. `when` as a media query gets the precise signal; a
    // predicate gets resize, which is the only general one available. Both are
    // torn down with the deck by cleanup().
    //
    // dockWatch, not paneWatch: the two answer different questions and the deck
    // needs both. paneWatch (below) is a MutationObserver on `data-deck-pane`
    // and fires when the pane's VALUE changes. This fires when the WIDTH
    // changes, which is when the host's answer to whether it can dock at all
    // can change, and no attribute write announces that.
    //
    // Both hooks' `when`, since the drag-splitter's claim can lapse with the width too,
    // and each distinct one once: a host that gives both hooks one predicate
    // gets one listener. syncSplitter is defined below; no event can arrive before
    // open() returns.
    const dockWatch = [];
    const onWidth = () => { syncPane(); applyLock(); syncSplitter(); };
    for (const w of new Set([window.__deckPane, window.__deckWidth].map(fn => fn && fn.when))) {
      if (typeof w === 'string') {
        try {
          const mq = matchMedia(w);
          mq.addEventListener('change', onWidth);
          dockWatch.push(() => mq.removeEventListener('change', onWidth));
        } catch { /* an unparseable query: the deck still works, it just cannot re-ask */ }
      } else if (typeof w === 'function') {
        addEventListener('resize', onWidth);
        dockWatch.push(() => removeEventListener('resize', onWidth));
      }
    }
    // The subtitle is the caller's text led by the active slide's note, and the
    // two are separate spans so setSubtitle cannot erase the note.
    const subText = h('span', {}, o.subtitle || '');
    const slideNote = h('span', { class: 'contents' });
    const subEl = h('p', { class: 'truncate text-xs text-base-content/50' }, slideNote, subText);
    // ── THE TITLE, AND A SLOT BESIDE IT ──────────────────────────────────
    //
    // The name is split from its h1 so a mark can sit next to the NAME rather
    // than next to the header. A control in the right-hand cluster reads as
    // belonging to the cluster, whatever its order there; the estate's rule
    // for a github mark is that it rides the identity it opens, which on this
    // header is the title.
    //
    // INSIDE the h1, not around it. Half the estate reads this header as
    // `h1 + p`, so the subtitle has to stay the title's adjacent sibling; a
    // wrapper breaks every test and scenario that reads it, and silently, in
    // the sense that they find no crumb rather than a wrong one. setTitle
    // writes the SPAN, so a mark in the slot survives a swipe, and `title`
    // reads the span for the same reason.
    const titleText = h('span', { class: 'truncate min-w-0' }, o.title || '');
    const titleSlot = h('span', { class: 'shrink-0 empty:hidden leading-none' });
    const titleEl = h('h1', { class: 'flex items-center gap-1.5 min-w-0 text-sm font-semibold sm:text-base' },
      titleText, titleSlot);
    const iconEl = h('i', {});
    // THE MARK IS A BUTTON WHEN THERE IS A LIST BEHIND IT, and a plain plaque
    // otherwise. The kit cannot build that list on its own: it holds a count
    // and a render callback and has never seen the caller's array, which is the
    // whole reason one deck can page documents, diffs, mounted apps and PDF
    // pages through one door. So the contents arrive as a callback too, and
    // `index` is `render`'s cheap twin: render is lazy because a slide costs a
    // fetch or a mount, while a label is metadata the caller already holds, so
    // the list can be complete while the deck stays three slides deep.
    //
    // Scraping the built slides cannot work: only the active slide and its
    // neighbours exist, and a slide holding a canvas or a mounted component has
    // no heading to scrape in the first place.
    const indexOf = typeof o.index === 'function' ? o.index : null;
    const MARK = 'grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary';
    const mark = indexOf
      ? h('button', { class: MARK + ' transition-colors hover:bg-primary/20',
                      'aria-haspopup': 'true' }, iconEl)
      : h('div', { class: MARK }, iconEl);
    // `sd-header` is a HOOK, not a style, the same bargain `sd-overlay` makes:
    // a caller hanging its own chrome under the header needs to measure it, and
    // walking firstElementChild twice would be selecting on a layout decision
    // this file is free to change.
    // THE RIGHT-HAND CHROME IS ONE CLUSTER: tight inside the group, the
    // header's own gap outside it. Spread at the header's gap the buttons read
    // as loose objects rather than as a set, and the row lists six things
    // instead of saying title | controls | count.
    // `relative z-10` so the header, and a menu hung from it, paint over the
    // track: backdrop-blur makes the header a stacking layer with no z-index,
    // and any positioned element inside a slide (a daisyUI active tab, a
    // sticky row) then painted over the open menu. The index sheet is z-20.
    // A slide's `head` (see render's third argument) stands in this slot, after
    // the h1 and the p, so the two stay adjacent siblings whatever it holds.
    const headSlot = h('div', { class: 'min-w-0', style: 'display:none' });
    const header = h('div', { class: 'sd-header row-start-1 relative z-10 flex items-center gap-3 border-b border-base-300 bg-base-100/90 px-4 py-3 backdrop-blur sm:px-6' },
      closeBtn, mark,
      h('div', { class: 'min-w-0 flex-1' }, titleEl, subEl, headSlot),
      h('div', { class: 'flex shrink-0 items-center gap-1' }, paneBtn, slideActs, actionWrap, dlBtn, linkBtn, pill));
    let failed = null;    // what a download said, for as long as it is shown
    // The active slide's chrome, repainted on every change of slide and every
    // setChrome. A separator joins the note to the caller's subtitle only when
    // both have something to say. A `sub` replaces both, and a `head` hides
    // the title and the subtitle for as long as the slide supplies it.
    paintChrome = () => {
      const c = chrome[deck.active()] || null;
      const el = (k) => (c && c[k] instanceof Element ? c[k] : null);
      const note = el('note'), sub = failed || el('sub'), head = failed ? null : el('head');
      const sep = note && subText.textContent ? [h('span', { class: 'opacity-60' }, ' · ')] : [];
      slideNote.replaceChildren(...(note ? [note, ...sep] : []));
      // Moved only when they change: re-inserting a focused field drops the
      // caret, and a repaint follows every setChrome and every swipe.
      if (sub) { if (subEl.firstChild !== sub || subEl.childNodes.length !== 1) subEl.replaceChildren(sub); }
      else if (subEl.firstChild !== slideNote || subEl.lastChild !== subText) subEl.replaceChildren(slideNote, subText);
      if (head ? headSlot.firstChild !== head : headSlot.firstChild) headSlot.replaceChildren(...(head ? [head] : []));
      headSlot.style.display = head ? '' : 'none';
      titleEl.style.display = subEl.style.display = head ? 'none' : '';
      slideActs.replaceChildren(...buildActions(c && c.actions));
    };
    deck.onSlide(() => paintChrome());
    paintChrome();

    const menu = (btn, rows, o2) => headerMenu(header, btn, rows, o2);
    // Actions are handed the CORE deck, so that is where this has to live for
    // an onClick to reach it.
    deck.menu = menu;

    const circle = (icon, label, onClick) => {
      const b = h('button', { class: 'btn btn-circle btn-sm border-base-300 bg-base-100 shadow-none', 'aria-label': label },
        h('i', { class: `ph ${icon} text-base` }));
      b.addEventListener('click', onClick);
      return b;
    };
    const prevB = circle('ph-arrow-left', 'Previous', () => deck.step(-1));
    const nextB = circle('ph-arrow-right', 'Next', () => deck.step(1));
    // DOTS WHERE THEY FIT, A BAR WHERE THEY DO NOT. A deck of 25 or fewer draws
    // both and shows one: the count alone cannot choose, since the same 20
    // slides fit a desktop's footer and push Next off a phone's. The column has
    // `min-w-0`, so its width is the footer's and never its content's, which is
    // what lets the observer below read it. The footer's own grid class stays
    // the one a page's prebuilt stylesheet (Budget Lens's app.css) already
    // holds. A column with no width yet keeps the dots.
    const center = h('div', { class: 'flex min-w-0 items-center justify-center gap-2' });
    const useDots = total <= 25;
    const dots = [];
    const barFill = h('div', { class: 'h-1.5 rounded-full bg-primary transition-all duration-200', style: 'width:0%' });
    const bar = h('div', { class: 'h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-base-content/10' }, barFill);
    center.append(bar);
    if (useDots) {
      // THE PAGER AS A PICTURE OF THE SHAPE, not only of the length. Where the
      // labeler puts slides in groups, the dots cluster by group: a run of five
      // says one section owns five pages. It costs one labeler call per slide,
      // which the contract already allows (a label is metadata the caller
      // holds, unlike a slide), and `useDots` bounds it at 25.
      //
      // A GAP RATHER THAN A COLOUR: the current dot is already the primary
      // colour, and a tint per group would need a palette the kit has no
      // business choosing. Space says a boundary in any theme.
      const groups = [], row = h('div', { class: 'flex items-center gap-2', 'data-deck-dots': 'yes' });
      let gaps = 0;
      for (let i = 0; i < total && indexOf; i++) {
        let g;
        try { const l = indexOf(i); g = l && typeof l === 'object' ? l.group : undefined; } catch { g = undefined; }
        groups.push(g);
      }
      for (let i = 0; i < total; i++) {
        const d = h('button', { class: 'h-1.5 rounded-full transition-all duration-200', 'aria-label': `Go to ${i + 1}` });
        if (i && groups[i] !== undefined && groups[i] !== groups[i - 1]) { d.style.marginLeft = '0.75rem'; gaps++; }
        d.addEventListener('click', () => deck.go(i));
        dots.push(d); row.append(d);
      }
      center.append(row);
      // In rem, as the classes are: a dot, the current one's extra width, the
      // gap between two, and the margin where a group starts.
      const need = total * 0.375 + 1.375 + (total - 1) * 0.5 + gaps * 0.75;
      const fit = () => {
        const w = center.clientWidth, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        const dotsFit = !w || need * rem <= w;
        row.classList.toggle('hidden', !dotsFit);
        bar.classList.toggle('hidden', dotsFit);
      };
      fit();
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(fit);
        ro.observe(center);
        dockWatch.push(() => ro.disconnect());
      }
    }
    const footer = h('div', { class: 'row-start-4 grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-4 border-t border-base-300 bg-base-100 px-4 py-3 sm:px-6' },
      prevB, center, nextB);
    // A DECK OF ONE HAS NOTHING TO PAGE. Both arrows are invisible at every
    // index, and the position is a single dot reporting 1 of 1, so the row is
    // 45px saying that there is a set here when there is not. It matters
    // because this container is used for one thing as well as for many: a
    // reader framing a single document or a single embedded app is a deck of
    // one, and it should not advertise siblings it does not have.
    //
    // Hidden rather than omitted, and the grid is why it is safe: every child
    // NAMES its row, so a `display:none` footer collapses row 4 and moves
    // nothing above it. Omitting the element instead would leave `immersive`
    // and the sync below reaching for a node that is not there.
    if (total <= 1) footer.classList.add('hidden');

    // ── THE SUBHEADER ───────────────────────────────────────────────────────
    //
    // A row under the header that the CALLER fills, and about which this kit
    // holds no opinion beyond where it sits. It exists because chrome built
    // outside the deck is left behind on the page the deck was opened from, the
    // moment the deck becomes a takeover.
    //
    // IT IS A SLOT, NOT A COMPONENT, and that is the whole design. A tab strip,
    // a filter row and a legend have nothing in common except their position,
    // so the kit supplies the position: one grid row, a bottom border to sit it
    // against the track, and `sd-subheader` as the name to measure. Anything
    // more would be the kit choosing what belongs there, which is the caller's
    // half and the half that differs every time.
    //
    // WHAT IT IS NOT FOR IS FILTERING THE DECK. `count` is fixed when a deck
    // opens, so a control here that changed the set would leave the pager, the
    // dots and the contents list describing a deck that no longer exists. A
    // filter belongs upstream, where record-deck's fromGrid already puts it: it
    // reads the grid's ACTIVE rows, so the deck receives a set someone else
    // narrowed. Put a control here that changes what a slide SHOWS, not how
    // many there are.
    const subWrap = h('div', { class: 'sd-subheader row-start-2 empty:hidden flex shrink-0 flex-wrap items-center gap-1 border-b border-base-300 bg-base-100 px-4 py-1.5 sm:px-6' });
    // A function gets the core handle, the way an action does, since chrome
    // that acts on "this card" needs to know which card that is.
    const fillSub = (v) => {
      const el = typeof v === 'function' ? v(deck) : v;
      if (el) subWrap.replaceChildren(el); else subWrap.replaceChildren();
    };
    fillSub(o.subheader);

    // The track's row is set HERE rather than in `core`, because a track is
    // also mounted inline by callers with no grid around it, where a
    // `row-start` would be a class about a context it is not in.
    deck.track.classList.add('row-start-3');
    panel.append(header, subWrap, deck.track, footer);
    overlay.append(panel);

    // ── IMMERSIVE: the chrome gets out of the way while you read ────────────
    //
    // Opt-in (`immersive: true`): a transcript is read in bursts with the
    // header as a constant anchor, while a document wants the surface.
    //
    // NOT dropping the chrome, which is the distinction that matters. Both
    // bands come back on the first upward scroll, on a tap, and on every move
    // to another document. What goes away is their claim on the screen while
    // the reader is going downward, which is the one time nothing in them is
    // being asked for, and on a phone that claim is a large fraction of it.
    //
    // A CAPTURE LISTENER, because `scroll` does not bubble. The panel cannot
    // hear a descendant scroller any other way, and it must not have to know
    // which descendant: a slide's scroller is whatever that slide mounted, and
    // the pdf column, a long file and a workbook pane are three different
    // elements. Capture reaches all of them without the deck learning any of
    // their names.
    //
    // The track itself is excluded by hand. It is the one scroller here that
    // moves sideways, and paging between documents is not reading.
    if (o.immersive) {
      const hidden0 = new WeakMap();
      let hidden = false;
      // The deck's own two bands, plus anything a SLIDE has marked as chrome.
      //
      // `data-sd-chrome` is the hook, and it exists because the deck's bands
      // are not the only ones: a slide mounts a component with a header of its
      // own (the file viewer names the file and offers its buttons), and a
      // deck that stepped aside while that stayed put would leave one band
      // behind and call it full screen. Queried at toggle time rather than
      // cached, since slides mount and are released as the reader moves.
      // Inert outside an immersive deck, so a component can mark its chrome
      // unconditionally and let the host decide.
      //
      // THE FOOTER ONLY WHEN IT PAGES. A deck of one hid its footer above for
      // good, and until 2026-10-23 the first restore of the chrome un-hid it,
      // so a single document grew a pager of one after a tap or a scroll back
      // up: the band the rule above exists to keep away.
      const pager = total > 1 ? [footer] : [];
      const chromeNow = () => [header, ...pager, ...panel.querySelectorAll('[data-sd-chrome]')];
      const setHidden = (v) => {
        if (v === hidden) return;
        hidden = v;
        // `hidden` rather than a transform, and it is safe only because every
        // panel child names its grid row: a `display: none` child stops being
        // a grid item, which used to slide the survivors up a row and put the
        // track in an `auto` row sized to its content. With `row-start-*` on
        // each, a hidden row simply empties and the 1fr track grows into it.
        for (const el of chromeNow()) el.classList.toggle('hidden', v);
      };
      // A WORKING SURFACE IS NOT A DOCUMENT. A slide that is an editor (the
      // Stage's image editor) is tapped to place and select and scrolls its
      // own lists; neither is the reader asking for the screen, and the bands
      // hold what acts on the work. Such a slide marks itself `data-sd-surface`.
      //
      // A SLIDE CAN OWN ITS TAPS AND STILL BE READ. A formatted sheet selects
      // a cell on a tap, so the tap is not a request for the screen, but it is
      // also scrolled down like a document, where giving the bands' height
      // back is the point of this block. `data-sd-taps` exempts the tap and
      // leaves the scroll alone, which `data-sd-surface` would not.
      const SURFACE = '[data-sd-surface]';
      const OWN_TAPS = '[data-sd-surface],[data-sd-taps]';
      const onScroll = (e) => {
        const el = e.target;
        if (!(el instanceof Element) || el === deck.track || !panel.contains(el)) return;
        if (el.closest(SURFACE)) return;
        // Vertical scrollers only. A horizontal one is a deck, a carousel or a
        // wide table, and none of those is someone reading down a page.
        if (el.scrollHeight <= el.clientHeight + 4) return;
        const y = el.scrollTop;
        // A scroller with no baseline yet is at the top, because that is where
        // every one of them starts. Seeding `y` instead spends the first
        // scroll event of a freshly arrived document establishing a baseline
        // and deciding nothing, so the first flick down does nothing at all
        // and only the second works. Seeding 0 makes that first event a real
        // measurement.
        const was = hidden0.get(el) ?? 0;
        hidden0.set(el, y);
        // The top of a document always shows the chrome: that is where you
        // arrive, and where the title is the thing you want.
        if (y < 4) return setHidden(false);
        const d = y - was;
        if (Math.abs(d) < 8) return;
        setHidden(d > 0);
      };
      panel.addEventListener('scroll', onScroll, true);
      // A TAP TOGGLES THE CHROME, and for a slide too short to scroll it is the
      // only way in: a one-page PDF fitted to a phone pane has nothing to
      // scroll, so there is nothing to trigger on.
      //
      // `click`, NOT `pointerdown`, and this is the difference between working
      // on a phone and not. Every swipe begins with a pointerdown, so on a
      // touch screen the chrome would flicker on every gesture. A gesture that
      // scrolls produces no click, so a click is a tap and nothing else. (A
      // mouse wheel fires no pointerdown either, which is why the wrong one
      // reads as fine on a desktop.)
      //
      // A CONTROL IS NOT THE DOCUMENT. Toggling on any tap would fire on the
      // pdf pager's own arrows and its page-jump list, which sit over the page
      // rather than in either band, so reaching for "next page" would take the
      // chrome away. The two bands are excluded for the same reason.
      const CONTROL = 'a,button,summary,details,input,select,textarea,label,[role="button"]';
      panel.addEventListener('click', (e) => {
        const t = e.target;
        if (!(t instanceof Element)) return;
        if (header.contains(t) || footer.contains(t)) return;
        if (t.closest(CONTROL) || t.closest(OWN_TAPS)) return;
        setHidden(!hidden);
      }, true);
      // A new document is a new arrival, so it gets its title back. The
      // baselines are NOT cleared with it: they are keyed per scroller, a new
      // slide brings its own, and a slide the reader returns to should be
      // measured from where they left it rather than from the top.
      deck.onSlide(() => setHidden(false));
      // A slide built WHILE the chrome is away arrives with its own chrome
      // showing, because it was not in the DOM when the toggle ran. The deck
      // builds neighbours ahead of the reader, so this is the ordinary case
      // and not an edge: swiping to the next document mid-read would otherwise
      // flash a band that nothing asked for.
      const dressSlides = new MutationObserver(() => {
        if (!hidden) return;
        for (const el of panel.querySelectorAll('[data-sd-chrome]:not(.hidden)')) el.classList.add('hidden');
      });
      dressSlides.observe(deck.track, { childList: true, subtree: true });
      // `dockWatch` is the deck's release list rather than the dock's alone,
      // despite its name: cleanup() drains it on close.
      dockWatch.push(() => dressSlides.disconnect());
    }

    // ── THE CONTENTS ────────────────────────────────────────────────────────
    //
    // A list of every slide, over the track, opened from the mark. It earns its
    // place where the footer stops helping: the pager draws dots only while
    // they stay countable and fit, and a bare progress bar past that, which says where
    // the reader is and nothing about what the rest of the deck holds.
    //
    // IT TAKES A HISTORY ENTRY, for the same reason the deck itself does: on a
    // phone, Back is what a reader reaches for, and a panel that ignores it
    // throws them out of the deck instead of out of the list. That is the whole
    // cost of this feature, and it is paid in three places, all of them here:
    // `onPop` closes the list before it closes the deck, `indexPop` swallows
    // the pop that closing programmatically causes (otherwise the deck reads
    // its own tidy-up as a Back press and shuts), and `dismiss` counts the open
    // lists across the stack so one ✕ still unwinds to the right depth.
    let indexOpen = false, indexPop = 0;
    let restIcon = o.icon || ENTRY_ICON;
    // The glyph names what tapping DOES, never the state it is in, which is the
    // rule the pane toggle above already follows: on a row of chrome nothing
    // should have to be read twice.
    // ph-caret-up, and NOT ✕, though "close the list" is what it does: the
    // header already carries a ✕ at its left end, and two of them on one row
    // would ask the reader which one closes what. A caret puts a panel away.
    const paintMark = () => {
      iconEl.className = 'ph ' + (indexOpen ? 'ph-caret-up' : restIcon) + ' text-xl';
      if (!indexOf) return;
      mark.dataset.titleTip = indexOpen ? 'Back to the slide' : 'Contents';
      mark.setAttribute('aria-label', mark.dataset.titleTip);
      mark.setAttribute('aria-expanded', String(indexOpen));
    };
    paintMark();
    // A DROPDOWN, not a second takeover. Filling everything under the header is
    // what a list of 47 wants if you think of it as a screen; it is not one.
    // The reader is mid-document and glancing at where else they could go, so
    // covering the document to say so takes the thing they are keeping their
    // place in. A panel hung under the mark says the same list, scrolls inside
    // itself, and leaves the page it belongs to visible behind it, which is
    // also what makes tapping away an obvious way out. Height is capped rather
    // than fitted: 47 rows and 3 both want a panel that ends before the footer.
    const sheet = h('div', { class: 'sd-index absolute z-20 w-80 max-w-[calc(100%-1rem)] '
      + 'max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain scrollbar-thin '
      + 'rounded-xl border border-base-300 bg-base-100 shadow-xl' });
    // `section` is a heading for a run of rows: printed once, above the first
    // row of each run, as a non-button line. A caller naming none gets the
    // flat list it always had, so `.sd-index` children stay rows for it.
    let rowEls = [];
    const buildIndex = () => {
      const cur = deck.active();
      const rows = [];
      rowEls = [];
      let lastSection;
      for (let i = 0; i < total; i++) {
        let label;
        // One row failing is not the list failing, the same posture the track
        // takes on a slide that will not render.
        try { label = indexOf(i); } catch { label = null; }
        if (typeof label === 'string') label = { title: label };
        label = label || {};
        const here = i === cur;
        // THE ROW PRINTS ITS INDEX ONCE. With a label the number sits in the
        // gutter and the label is the row; with nothing to say the number IS
        // the row. The middle reading, a gutter number beside a title falling
        // back to the same number, gives a row reading "4  4", which looks like
        // a bug rather than like a page nobody has named.
        //
        // Naming nothing is a legitimate ask: a list of bare numbers is still
        // the difference between reaching page 11 in ten swipes and reaching it
        // in one tap, so a caller with no labels can offer the jump without
        // inventing captions.
        const bare = !label.title && !label.subtitle && !label.icon;
        const row = h('button', {
          class: 'flex w-full items-start gap-2.5 border-b border-base-200 px-3 py-2.5 text-left transition-colors last:border-b-0 '
            + (here ? 'bg-primary/10' : 'hover:bg-base-200/60'),
          'aria-current': here ? 'true' : '',
        },
          bare ? null : h('span', { class: 'mt-0.5 w-6 shrink-0 text-right font-mono text-xs tabular-nums '
              + (here ? 'text-primary' : 'text-base-content/40') }, String(i + 1)),
          label.icon ? h('i', { class: `ph ${label.icon} mt-0.5 shrink-0 text-base text-base-content/40` }) : null,
          h('div', { class: 'min-w-0 flex-1' },
            h('div', { class: 'truncate text-sm ' + (here ? 'font-semibold text-primary' : '')
                + (bare ? ' font-mono tabular-nums' : '') },
              label.title || String(i + 1)),
            label.subtitle
              ? h('div', { class: 'mt-0.5 line-clamp-2 text-xs leading-snug text-base-content/50' }, label.subtitle)
              : null),
          marksEl(label.marks));
        row.addEventListener('click', () => { closeIndex(); deck.go(i); });
        if (label.section && label.section !== lastSection) {
          rows.push(h('div', { class: 'sd-index-section sticky top-0 z-10 bg-base-200/90 px-3 py-1 text-xs font-medium '
            + 'text-base-content/60 border-b border-base-200' }, label.section));
        }
        lastSection = label.section;
        rows.push(row);
        rowEls.push(row);
      }
      sheet.replaceChildren(...rows);
      return cur;
    };
    // Tapping the page behind a dropdown closes it, which is the affordance a
    // takeover did not have and did not need.
    const awayFromIndex = (e) => {
      if (!indexOpen || sheet.contains(e.target) || mark.contains(e.target)) return;
      closeIndex();
    };
    const openIndex = () => {
      if (indexOpen || !indexOf) return;
      indexOpen = true;
      const cur = buildIndex();
      panel.append(sheet);
      // Hung off the mark, measured on every open: the header is one line at
      // every width today, but a number written down here would be a second
      // copy of a padding class nobody would think to look at, and the mark
      // moves with the ✕ beside it.
      const box = overlay.getBoundingClientRect();
      const r = mark.getBoundingClientRect();
      sheet.style.top = (r.bottom - box.top + 6) + 'px';
      sheet.style.left = Math.max(8, r.left - box.left) + 'px';
      // Open ON the reader, not at the top. In a long set the row they are
      // standing on is the one row they are certain to want.
      try { rowEls[cur]?.scrollIntoView({ block: 'center' }); } catch {}
      paintMark();
      history.pushState({ __sdIndex: 1 }, '', location.href);
      // Next frame, so the tap that opened this does not close it again.
      requestAnimationFrame(() => document.addEventListener('pointerdown', awayFromIndex, true));
    };
    const closeIndex = (pop = true) => {
      if (!indexOpen) return;
      indexOpen = false;
      document.removeEventListener('pointerdown', awayFromIndex, true);
      sheet.remove();
      paintMark();
      if (!pop) return;
      indexPop++;
      const mine = indexPop;
      history.back();
      // And stop waiting if no popstate comes. The alternative is a flag that
      // stays armed forever and swallows the reader's NEXT Back, which would
      // read as a dead button on the one control a phone always has.
      setTimeout(() => { if (indexPop === mine) indexPop = 0; }, 500);
    };
    if (indexOf) mark.addEventListener('click', () => indexOpen ? closeIndex() : openIndex());

    // ── THE DRAG-SPLITTER ───────────────────────────────────────────────────
    // Docked, the deck's left edge is a boundary between two things the reader
    // is using at once. The drag-splitter sits ON that edge, inside the overlay,
    // straddling it; without it the width is one CSS clamp, a decent guess and
    // never the reader's.
    //
    // TWO HOOKS, TWO CLAIMS, and the second is deliberately separate from the
    // first. `window.__deckPane` says the host can dock at all; `__deckWidth`
    // says it can also be TOLD how wide, a different capability a host may
    // honestly have without the other (a fixed sidebar can dock a deck beside
    // itself and have nowhere to put a variable width). A host with only the
    // first, or a page that never loaded kits/drag-splitter.js, gets exactly the
    // dock it had before this existed.
    //
    // THE WIDTH CLAIM IS QUALIFIED TOO, the way the pane's is (2026-10-30).
    // A host can dock a deck it does not size: the budget-drs app sizes the
    // decks it places itself, while its Submittal, Benefits and Law views lay a
    // deck over a column of their own, each with a drag-splitter of its own already
    // on that edge. Unqualified, the claim put a second handle on top of the
    // view's drag-splitter that moved nothing. `when` is read on every sync, like
    // __deckPane.when. `min` and `max` pass through to drag-splitter, so a host
    // whose stops are pixel facts (a sidebar, a floor for the list) states them
    // and the handle's readout and aria values honour them.
    const canSize = () => !!window.dragSplitter && claimHolds(window.__deckWidth);
    let splitter = null;
    // INLINE, not utility classes, and this is the one place in the kit where
    // that is not a style preference. The drag-splitter is created after the page's
    // Tailwind build has scanned the DOM, so its utilities may not have been
    // compiled when it mounts, and an uncompiled handle has no height: it is
    // hit-testable nowhere, and that reads as a drag that does nothing rather
    // than as a missing stylesheet. Everything the kit's own injected CSS draws
    // is fine; only the placement, which is the caller's half, has to be immune.
    //
    // A SIBLING OF THE OVERLAY, not its child. The overlay has to clip the
    // horizontal slide track, while a handle on its left edge has to straddle
    // that edge. Putting the drag-splitter inside overflow-hidden cut off the left half
    // of the grip and forced the percentage badge off to the right as a
    // workaround. Fixed against the same root variables, the drag-splitter follows
    // the deck exactly without inheriting its clip, so both affordances can sit on
    // the line they describe.
    const splitEl = h('div');
    Object.assign(splitEl.style, {
      position: 'fixed', left: 'var(--deck-left,0px)',
      top: 'var(--deck-top,0px)', bottom: 'var(--deck-bottom,0px)',
      width: '6px', transform: 'translateX(-50%)', zIndex: '75',
    });
    const syncSplitter = () => {
      const want = paneOf() === 'dock' && canSize();
      if (want && !splitter) {
        document.body.appendChild(splitEl);
        splitter = window.dragSplitter.attach(splitEl, {
          axis: 'col', from: 'end',
          label: 'Resize the docked pane',
          // The percentage is of the WINDOW, not of the overlay: the overlay is
          // the pane being sized, so measuring against it would make every drag
          // a fraction of a number the drag is changing.
          bounds: () => ({ right: window.innerWidth, left: 0, width: window.innerWidth,
                           top: 0, bottom: window.innerHeight, height: window.innerHeight }),
          value: () => window.__deckWidth(),
          onChange: pct => window.__deckWidth(pct),
          onCommit: pct => window.__deckWidth(pct, true),
          min: window.__deckWidth.min, max: window.__deckWidth.max,
        });
        // The attach reads the width before the pane's own styles have settled
        // (the host sets --deck-side on a tick of its own), so the first value
        // can be a measurement of the undocked frame. One frame later it is the
        // real one, and the handle stops opening on a number it never held.
        requestAnimationFrame(() => splitter && splitter.refresh());
      } else if (!want && splitter) {
        splitter.destroy(); splitter = null; splitEl.remove();
      } else if (splitter) splitter.refresh();
    };
    // THE PANE CAN CHANGE WITHOUT THE BUTTON, and the deck has to notice. The
    // host re-derives the pane whenever its sidebar opens or closes, on a
    // restore from storage, and on any width change, and every one of those is
    // a `data-deck-pane` write the toggle never sees. Watching the attribute is
    // also the honest reading of the hook's contract, which lets a host refuse
    // a dock by simply not changing the value: a kit that trusts its own click
    // cannot see that refusal. The lock rides along, since a pane that changed
    // underneath leaves it describing the old one.
    const paneWatch = new MutationObserver(() => { applyLock(); syncPane(); syncSplitter(); });
    paneWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-deck-pane'] });

    const sync = cur => {
      curEl.textContent = cur + 1;
      prevB.classList.toggle('invisible', cur <= 0);
      nextB.classList.toggle('invisible', cur >= total - 1);
      dots.forEach((d, i) => d.className = 'h-1.5 rounded-full transition-all duration-200 '
        + (i === cur ? 'w-7 bg-primary' : 'w-1.5 bg-base-content/20 hover:bg-base-content/30'));
      barFill.style.width = ((cur + 1) / total * 100) + '%';
      if (o.onSlide) o.onSlide(cur);
    };
    deck.onSlide(sync);
    sync(Math.max(0, Math.min(total - 1, o.start || 0)));

    // ── Stacking ───────────────────────────────────────────────────────────
    //
    // A deck opened from inside a deck is how drilling works: it is a
    // navigation stack rather than visible nesting, and the nesting lives in
    // the return path.
    //
    // ONE module-level STACK, and only its top answers `popstate` and
    // `keydown`. A deck that assumes it is the only one alive breaks that
    // return path twice: every deck registering its own `popstate` means one
    // history.back() fires all of them, so a single Back closes the whole
    // stack; every deck registering its own `keydown` means one ArrowRight
    // steps the child AND the parent underneath it, so popping back lands on a
    // slide the reader never chose. Each deck keeps its own listeners (removing
    // them on cleanup stays local) and both handlers return early unless this
    // deck is on top.
    //
    // The overflow lock needs nothing: each deck saves the value it found and
    // restores it, so a child saves `hidden` and restores `hidden` while the
    // parent restores the original. (`prevOverflow` is taken at the top of
    // open(), beside the pane contract that decides whether it is set at all.)
    let closed = false;
    const onTop = () => STACK[STACK.length - 1] === handle;
    const cleanup = () => {
      if (closed) return; closed = true;
      const focused = overlay.contains(document.activeElement);
      closeMenu();
      closeIndex(false);      // the entry is spent by whoever is unwinding us
      const at = STACK.indexOf(handle);
      if (at >= 0) STACK.splice(at, 1);
      syncDeckOpen();
      removeEventListener('keydown', onKey);
      removeEventListener('popstate', onPop);
      document.documentElement.style.overflow = prevOverflow;
      paneWatch.disconnect();
      if (splitter) { splitter.destroy(); splitter = null; splitEl.remove(); }
      // Leaving retraces the way in, so the parent is revealed rather than
      // suddenly present: the slides go with the panel, on the far side of the
      // animation, or at once when there was none to retrace.
      const end = () => { deck.destroy(); overlay.remove(); };
      if (o.back && overlay.isConnected) {
        overlay.style.transition = 'transform .2s cubic-bezier(.32,.72,0,1)';
        overlay.style.transform = 'translateX(100%)';
        setTimeout(end, 240);
      } else end();
      // Back to the control that opened it, but not to a field, whose keyboard
      // would come up with it.
      if (focused && opener?.isConnected && !typingIn(opener)) opener.focus?.({ preventScroll: true });
      dockWatch.splice(0).forEach(off => { try { off(); } catch {} });
      if (o.onClose) o.onClose();
    };
    // Leaving a deck means leaving everything stacked ON it, which is what a
    // navigation stack does: popping to a level discards the levels above.
    // Ordinarily there is nothing above (the reader dismisses what they are
    // looking at), and this is one history.back(). A caller that closes a
    // parent while a child is open gets the child closed with it, and the
    // history unwinds in one go() so no dead entries are left behind for a
    // later Back to spend itself on.
    const dismiss = () => {
      if (closed) return;
      const at = STACK.indexOf(handle);
      if (at < 0) return;
      const above = STACK.length - 1 - at;
      // Every open contents list on the way down owns an entry too, and one
      // history.go has to clear the lot: counted BEFORE the drops below, since
      // dropping a deck closes its list and would zero the number first.
      let extra = 0;
      for (let i = STACK.length - 1; i >= at; i--) extra += STACK[i].extraEntries || 0;
      for (let i = STACK.length - 1; i > at; i--) STACK[i].drop();
      if (indexOpen) closeIndex(false);
      history.go(-(above + extra + 1));               // → popstate → cleanup
    };
    // One Back pops one deck. Without the guard a parent would tear itself down
    // on the same event that closed its child.
    const onPop = () => {
      if (!onTop()) return;
      if (indexPop) { indexPop = 0; return; }       // our own close, already handled
      if (indexOpen) { closeIndex(false); return; } // Back leaves the list, not the deck
      cleanup();
    };
    const onKey = e => {
      if (e.defaultPrevented || !onTop()) return;
      // The list is in front, so it takes the key. The arrows are deliberately
      // swallowed rather than passed through: stepping a track the reader
      // cannot see would move them somewhere the list is not showing.
      if (indexOpen) { if (e.key === 'Escape') closeIndex(); return; }
      if (e.key === 'Escape') { if (!closeMenu()) dismiss(); return; }
      const d = stepOf(e);
      // A step takes the key whole. Left to its default, the key also scrolls
      // the scroller holding focus, which after a drill is the deck below (the
      // row the reader tapped sits in its slide), so both decks moved. A key
      // typed in a field stays the field's.
      if (!d) return;
      e.preventDefault();
      deck.step(d);
    };
    closeBtn.addEventListener('click', dismiss);
    // For a host that gives the overlay a margin; the panel fills it otherwise.
    overlay.addEventListener('click', (e) => { if (e.target === overlay && onTop()) dismiss(); });
    addEventListener('popstate', onPop);
    addEventListener('keydown', onKey);
    // `replace: true` reuses the entry the deck it is replacing left behind,
    // instead of adding one. A caller that swaps a deck for another at the SAME
    // level (the app opening a second branch while one is open) drops the
    // first with `drop()`, which touches no history, and this keeps Back
    // costing one press rather than one per swap.
    history[o.replace ? 'replaceState' : 'pushState']({ __sdDeck: 1 }, '', location.href);
    applyLock();
    document.body.append(overlay);
    // Over the whole page it is a dialog, and takes the keyboard with it; docked,
    // the page beside it is still in use.
    const opener = document.activeElement;
    if (paneOf() !== 'dock') {
      Object.entries({ role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || 'Deck', tabindex: '-1' })
        .forEach(([k, v]) => panel.setAttribute(k, v));
      panel.style.outline = 'none';
      if (!overlay.contains(opener)) panel.focus({ preventScroll: true });
    }
    // A drilled deck SLIDES IN from the right; a root deck just appears.
    //
    // This is polish that stops being polish once two levels look alike. When
    // the parent and the child wear the same chrome, a child that pops with no
    // motion reads as "the content changed" rather than "I moved down a
    // level", and the reader loses the one cue that tells them Back will now
    // do something. The direction is the platform's convention and it is the
    // same direction the back chevron points.
    if (o.back) {
      overlay.style.transform = 'translateX(100%)';
      requestAnimationFrame(() => {
        overlay.style.transition = 'transform .22s cubic-bezier(.32,.72,0,1)';
        overlay.style.transform = 'translateX(0)';
        setTimeout(() => { overlay.style.transition = ''; overlay.style.transform = ''; }, 280);
      });
    }
    // start: jump AFTER first layout, and instantly. At append time the track
    // has no width yet, so an immediate go() computes slide 0; and the track's
    // scroll-smooth would otherwise animate across every slide in between.
    if (o.start) requestAnimationFrame(() => deck.go(o.start, 'instant'));
    handle = {
      el: overlay, close: dismiss, deck,
      get title(){ return titleText.textContent; },
      setSubtitle: t => { subText.textContent = t; paintChrome(); },
      setTitle: t => { titleText.textContent = t; },
      // A mark that belongs to the NAME rather than to the header's controls.
      // One element or nothing; `empty:hidden` collapses the slot when a deck
      // has none, so a header that never sets one is unchanged.
      setTitleMark: el => { if (el) titleSlot.replaceChildren(el); else titleSlot.replaceChildren(); },
      setIcon: c => { restIcon = c || ENTRY_ICON; paintMark(); },
      // Whether this deck is holding a history entry beyond its own, which is
      // what lets dismiss() unwind a stack it did not build.
      get extraEntries(){ return indexOpen ? 1 : 0; },
      // The header's other setters name one element each; this one names the
      // whole set, since what is on offer can change in kind and not only in
      // wording as the reader moves between slides.
      setActions: list => { actionWrap.replaceChildren(...buildActions(list)); },
      menu,
      // Same argument as setActions, one row down, and here it is not an
      // optimisation but the point: a deck paging mixed content has chrome that
      // belongs to the SLIDE rather than to the deck, so a workbook's sheet
      // tabs have to arrive on slide 4 and leave again on slide 5. Pass null
      // to empty the row, which `empty:hidden` then collapses.
      setSubheader: fillSub,
      setLink,
      setDownload,
      get onTop(){ return onTop(); },
      // Tear down without touching history. Used by dismiss() to take the
      // decks above this one; a caller should use close().
      drop: cleanup,
    };
    STACK.push(handle);
    syncDeckOpen();
    // After the mount, so the drag-splitter is measured against a laid-out overlay and a
    // deck that opens already docked gets its handle without a toggle first.
    syncSplitter();
    return handle;
  }

  // ── THE DOOR ────────────────────────────────────────────────────────────
  //
  // One glyph, estate-wide, for "open this collection in the deck". What it
  // means has nothing to do with files: it means THIS LIST HAS A READER, so a
  // reader who learns the glyph once does not re-learn it per surface. It lives
  // here rather than in a kit of its own because the kit that owns the room
  // owns the door: every consumer already loads this file, so there is exactly
  // one place the classes and the wording can drift from.
  //
  // A surface is free to add a gesture of its own on top (a row tap, a "read
  // from here" on a card). What the entry guarantees is a VISIBLE way in, since
  // a gesture nobody is told about is a feature only its author can find.
  //
  //   swipeDeck.entry({ count, noun, onOpen })  -> <button>
  //
  //   count    how many things are in the collection; omitted or 0 renders the
  //            wording without a number, for a caller that has not fetched yet
  //   noun     singular, 'file' / 'record' / 'chat'. Pluralized here.
  //   onOpen   the click handler
  //   tone     'primary' (default) or 'ghost', for a surface where the deck is
  //            not the main thing on offer
  //   size     'sm' (default, carrying the phone floor below), 'tight' (the
  //            same button without that floor) or 'md', to sit in a row of
  //            full-size icon buttons rather than in a strip of its own
  //   icon     override, for the rare collection with a glyph of its own
  //
  // TONE IS THE HOST'S JUDGMENT, not the kit's: primary where the deck is what
  // most readers came to do, ghost where it is one lens among several. Same
  // glyph, same wording, same promise, only the emphasis moving, which is what
  // keeps this a parameter rather than two buttons that drift. Primary colours
  // the GLYPH and not a ground behind it, and ghost earns its colour on hover
  // rather than at rest.
  //
  // The three pieces hang off the function too, since a template-driven host
  // has to build its own element and should still not restate the class list or
  // the wording: `entry.icon`, `entry.cls(tone, size)`, `entry.title(count, noun)`.
  const ENTRY_ICON = 'ph-cards-three';
  // `size` names the button's own size AND, at 'sm', the 44px phone floor the
  // estate keeps on an icon control. The floor is the DEFAULT and 'tight' is
  // the opt-out, because taking the bump out of the shared class to tighten one
  // surface silently dropped every other door on every other surface to 32px on
  // a phone, one of them 12px short of the three siblings on its own row. The
  // surface that wants the smaller target is the one that declares it.
  const entryCls = (tone = 'primary', size = 'sm') =>
    'btn btn-square '
    + (size === 'md' ? '' : size === 'tight' ? 'btn-sm ' : 'btn-sm max-sm:h-11 max-sm:w-11 ')
    + (tone === 'ghost' ? 'btn-ghost hover:text-primary' : 'btn-ghost text-primary');
  const entryTitle = (count, noun = 'item') => {
    // English plurals for the nouns hosts pass: 'inquiry' to 'inquiries',
    // 'box' to 'boxes'; a noun already ending in s is taken as given.
    const plural = /s$/.test(noun) ? noun : /[^aeiou]y$/.test(noun) ? noun.slice(0, -1) + 'ies'
      : /(x|z|ch|sh)$/.test(noun) ? noun + 'es' : noun + 's';
    return count ? `Read ${count.toLocaleString()} ${count === 1 ? noun : plural} one at a time`
                 : `Read ${plural} one at a time`;
  };
  const entry = (o = {}) => {
    const b = h('button', {
      type: 'button', class: entryCls(o.tone, o.size),
      'data-title-tip': entryTitle(o.count, o.noun),
      'aria-label': entryTitle(o.count, o.noun),
    }, h('i', { class: `ph ${o.icon || ENTRY_ICON} text-lg`
                 + (o.size === 'md' ? '' : ' max-sm:text-xl') }));
    if (o.onOpen) b.addEventListener('click', o.onOpen);
    return b;
  };
  entry.icon = ENTRY_ICON;
  entry.cls = entryCls;
  entry.title = entryTitle;

  // One level down from `parent`. See the drilling note at the top.
  function drill(parent, o = {}) {
    const crumb = [parent && parent.title, o.subtitle].filter(Boolean).join(' · ');
    return open({ ...o, back: true, subtitle: crumb });
  }

  window.swipeDeck = { core, strip, open, drill, entry, keys, h, marks: marksEl, stack: STACK, headerMenu,
                       top: () => STACK[STACK.length - 1] || null };
})();
