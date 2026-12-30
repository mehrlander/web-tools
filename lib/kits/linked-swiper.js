// linked-swiper.js — a list with a detail: the list beside, or over, a strip of
// one card per row, the two moving together. html-style rule 11, held once.
//
// Lifted from budget-drs's corpusSwiper (mehrlander/budget-drs, app/view/views/corpora.js), the
// fullest version of the pattern in the estate, so every list-detail view can
// share one implementation instead of copying the pick, the mark and the strip.
//
// Framework-free, loaded via gh.load after kits/swipe-deck.js (the strip and the
// door) and kits/drag-splitter.js (the drag-splitter), on a page whose chain
// has run lib/vanilla-bundle.js (window.esc). Without swipe-deck the card is
// drawn once and a pick redraws it; without the drag-splitter kit there is no
// drag-splitter. Styling is
// Tailwind and daisyUI classes, written out in full so a build that scans the
// source finds every one.
//
//   linkedSwiper.attach(o) -> { pick(id, via, sub), show(id, sub), mount(), paint(),
//                               step(d), tabs(id), slides(), destroy() }
//     pick tells the host through onPick, with `via` ('api' when omitted) the
//     host's own word for how the move was made: 'follow' for a link followed
//     inside a card, say, so the host can add a history entry for it and
//     replace the entry for a browse; show moves without telling it, for a
//     host that keeps the selection itself; mount rebuilds after the rows change.
//     With sub-items (subs, below): sub names one, else the item's first;
//     tabs draws the rows' tabs again, one item's or all, after the host
//     redrew its rows or changed a sub-item's state; slides lists the cards in
//     order as { id, sub, j, n }, for a deck that follows them.
//   linkedSwiper.head(name, i, n, noun, { deck, tight, slim, count, after, beside }) -> the head row's HTML
//     count is a color class for the counter, in place of its quiet one;
//     after is HTML that stands right after the title, which then takes only
//     the width it needs, and beside is HTML before the arrows
//   linkedSwiper.mark(list, key, id, sub) -> select a row, and its sub-item's
//     tab, and keep both in view
//
// attach() options:
//   root        the element holding list and detail; the kit sets its layout
//   list        the list; the kit styles it and caps it when stacked
//   detail      the element beside or under the list where the cards show; the
//               kit fills it with a head row over a body that holds one card
//               or the strip of them. `card` is its former name, still read
//   key         the row attribute that holds an id: 'note' reads data-note.
//               With it the kit picks on a row tap or key and marks the row
//               (aria-selected); without it the host does both, using show().
//               Up and Down in the list then step the selection the way a
//               swipe steps the strip: the card follows, and focus moves with
//               the row. Rows that carry a tabindex share one tab stop, on the
//               selected row; where none does, the list itself takes focus.
//               The head row, body and drag-splitter carry
//               data-ls="head|body|drag-splitter".
//   ids()       the ids in list order        sel()   the selected id
//   body(id, el, sub, { setChrome })   HTML for a card, or fill el and return
//               nothing. setChrome is swipe-deck's header handle (render's
//               third argument in kits/swipe-deck.js), so a component written
//               for a takeover deck mounts here unchanged: setChrome({ note,
//               sub, head, actions }) puts the card's own facts and controls in
//               the head row while it is the shown card; null withdraws them.
//               note (or sub, which takes its place) sits after the title,
//               or under tightBelow on a line of its own under the row; head
//               takes the title's place, and actions sit before the arrows.
//               An action is an Element or { icon, title, onClick(d, btn) },
//               where d.menu(btn, rows, o) opens swipe-deck's header menu under
//               the head row. Build them as plain DOM, not Alpine markup.
//   name(id)    { when, code, title } for the default head row; pill is a
//               short mark, a number say, drawn as a pill in the accent
//               straight after the title, for a card that is one of a
//               numbered few. The title truncates and the pill stays whole.
//               count { i, n } sets the counter for a card counted among
//               fewer than the strip holds, such as its item's sub-items,
//               and then no pill repeats the number
//   head({ i, n, tight })   HTML for a head row of the host's own
//   noun        one row, singular ('note'); names the arrows and the door
//   empty       HTML for a card when no row is shown
//   onPick(id, via)   the selection moved; via is list, swipe, step, api, or
//               whatever the host passed to pick().
//               The host records it here (its state, its address).
//   deck()      opens the cards full screen; omit for a strip with no door
//   drawn(el), release(i, el)   after a card is drawn, before one is emptied
//   keepDrawn   true: mount() hands each card already drawn to the strip it
//               builds, in place of drawing it again, so a host that only
//               reordered or regrouped its rows does not redraw the card on
//               screen. The card's contents move; the slide itself is new, so
//               a host using this keeps its listeners inside the slide
//   dragSplitter   a storage key: puts a drag-splitter between list and
//               detail, and opens the form: no borders, rounding or gap, the
//               drag-splitter's line the one divider. Side by side it sets the
//               list's width, kept under the key; stacked it sets the list's
//               height, kept under the key + ':h', from listMax up to the
//               list's own height. A double-click forgets either. `seam` is
//               its former name, still read
//   width()     the width the layout reads, default the root's own
//   stackBelow  under this width the list stacks over the card (980)
//   tightBelow  under this the arrows give way to the swipe (680)
//   listMax     the stacked list's height cap, a literal class ('max-h-[38vh]').
//               With a drag-splitter a phone opens lower, on two or three rows,
//               unless the class sets a length of its own (a min())
//   wide        the side-by-side columns without a drag-splitter, a literal class
//               (default a 340px list: 'grid-cols-[minmax(0,340px)_minmax(0,1fr)]')
//   innerClass, slidePad, slideScroll   passed to swipeDeck.core for each card
//   subs(id)    the item's sub-items, in order, ids unique within the item.
//               There is then a card per sub-item, item by item, and one for
//               an item with none. A swipe, a step, or Up and Down move card by
//               card, into the next item after an item's last. A row whose
//               item has more than one gets a strip of numbered tabs at its
//               right end, in place of a [data-ls-tabs] the row holds: a tap
//               on a tab opens that sub-item, a tap elsewhere on the row the
//               item's first. The open one's tab is aria-selected, and its
//               label is the head's pill unless name() gives one. body, name,
//               onPick and pick take the sub-item last: body(id, el, sub),
//               name(id, sub), onPick(id, via, sub), pick(id, via, sub).
//   places      with subs: a sub-item is a place in its item's card, not a
//               card of its own. A move between an item's sub-items, however
//               made, has no transition: body(id, el, sub) runs again on the
//               element already showing the item, for the host to update in
//               place. Into another item the strip slides as before. On an
//               item with more than one sub-item a swipe is a step, read when
//               the finger lifts. Counter, tabs and slides() are unchanged; a
//               deck that follows slides() gets the same by passing
//               card: i => slides()[i].id to swipeDeck.open().
//   rowSub(id)  with subs: the sub-item a tap on the row, off its tabs, opens;
//               the item's first without it
//   selSub()    the selected sub-item, read beside sel()
//   tab(id, sub, j, n)   { label, aria, cls } for a sub-item's tab: its text
//               (j + 1 by default), its name for a screen reader, and classes
//               for a state such as judged
//   subNoun     one sub-item, singular ('flag'); names the tabs
//   frame       false: no border or rounding on the list and the detail, for a
//               host that draws its own divider
//   slim        the head row is as tall as its title: the door reaches past
//               the row, over the card's top padding, and keeps its size. A
//               host that draws its own head row passes `slim` to head() too
(() => {
  // The estate's one escape helper, from lib/vanilla-bundle.js, which the boot
  // chain loads ahead of every kit.
  const esc = s => window.esc(s);
  const cls = (el, list, on) => { if (el && list) for (const c of list.split(/\s+/)) if (c) el.classList.toggle(c, on); };

  const C = {
    root: 'grid min-h-0 flex-auto',
    gap: 'gap-2.5',
    wide: 'grid-cols-[minmax(0,340px)_minmax(0,1fr)]',
    // The list's track is the drag-splitter's to set, and is held to leave the
    // detail 380px so a width kept from a wider screen cannot squeeze it here.
    wideSplit: 'grid-cols-[minmax(0,min(var(--ls-list,340px),calc(100%_-_394px)))_14px_minmax(0,1fr)] gap-x-0',
    stacked: 'grid-cols-1 grid-rows-[auto_minmax(0,1fr)]',
    stackedSplit: 'grid-cols-1 grid-rows-[auto_14px_minmax(0,1fr)] gap-y-0',
    // Framed, the list and the detail are two boxes with a gap between; open,
    // with a drag-splitter, they meet at its line.
    box: 'rounded-lg border border-base-300',
    list: 'min-h-0 overflow-y-auto bg-base-100',
    card: 'flex min-h-0 flex-col overflow-hidden bg-base-100',
    head: 'flex flex-none items-center gap-1 border-b border-base-200 bg-base-100 py-1 pr-1.5 pl-3.5',
    body: 'min-h-0 flex-auto overflow-y-auto px-3.5 py-3',
    bodySwiping: 'min-h-0 flex-auto overflow-hidden',
    pad: 'px-3.5 py-3',
    // A long strip is held to about five tabs and scrolls inside itself, so
    // the row's title keeps its room.
    tabs: 'tabs tabs-box tabs-xs max-w-[7.5rem] pointer-coarse:max-w-[10.5rem] flex-none flex-nowrap overflow-x-auto p-0.5 [scrollbar-width:none]',
    tab: 'tab min-w-5 pointer-coarse:h-8 pointer-coarse:min-w-8 flex-none px-1 font-mono text-[0.8125rem] font-medium tabular-nums text-base-content/80 aria-selected:bg-primary aria-selected:text-primary-content',
  };
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

  function head(name, i, n, noun = 'item', o = {}) {
    name = name || {};
    const full = [name.when, name.code, name.title, name.pill].filter(x => x != null && x !== '').join(' ');
    const arrow = (d, icon, t) => `<button type="button" class="btn btn-xs btn-ghost btn-square${o.tight ? ' hidden' : ''}"`
      + ` data-swipe-step="${d}" data-title-tip="${esc(t)}" aria-label="${esc(t)}"`
      + `${(d < 0 ? i <= 0 : i >= n - 1) ? ' disabled' : ''}><i class="ph ${icon}"></i></button>`;
    const E = window.swipeDeck && window.swipeDeck.entry;
    const door = n && o.deck && E
      ? `<button type="button" class="${E.cls('ghost')} ${o.slim ? '-my-3' : '-my-1.5'}" data-swipe-cards data-title-tip="${esc(E.title(n, noun))}"`
        + ` aria-label="${esc(E.title(n, noun))}"><i class="ph ${E.icon} text-lg max-sm:text-xl"></i></button>`
      : '';
    const lead = [name.when, name.code].filter(Boolean)
      .map(t => `<span class="mr-1.5 flex-none font-mono text-xs font-normal text-base-content/60">${esc(t)}</span>`).join('');
    // With a pill the heading is a row: the title gives way and the pill,
    // right after it, does not.
    const pill = name.pill != null && name.pill !== '';
    const h2 = `<h2 class="m-0 min-w-0 ${o.after ? '' : 'flex-1 '}text-base font-bold leading-snug ${pill ? 'flex items-center gap-1.5' : !o.wrap ? 'truncate' : o.tight ? 'line-clamp-2' : ''}" data-title-tip="${esc(full)}"${o.prop ? ` data-prop="${esc(o.prop)}"` : ''}>`
      + lead
      + (pill
        ? `<span class="min-w-0 truncate">${esc(name.title)}</span>`
          + `<span data-ls-pill class="badge badge-primary badge-sm flex-none px-1.5 font-mono font-medium tabular-nums">${esc(name.pill)}</span>`
        : esc(name.title))
      + `</h2>`;
    return (o.after ? `<div class="flex min-w-0 flex-1 items-center gap-2">${h2}${o.after}</div>` : h2)
      + (o.beside || '')
      + (n > 1 ? `<div class="flex flex-none items-center">${arrow(-1, 'ph-caret-left', `Previous ${noun}`)}`
        + `<span class="px-1 text-right font-mono text-xs tabular-nums ${o.count || 'text-base-content/60'}" style="min-width:calc(${2 * String(name.count ? name.count.n : n).length + 1}ch + 0.5rem)">${(name.count ? name.count.i : i) + 1}/${name.count ? name.count.n : n}</span>`
        + `${arrow(1, 'ph-caret-right', `Next ${noun}`)}</div>` : '')
      + door;
  }

  // Inside the list, never the page: a swipe walks the selection down rows the
  // reader may have scrolled away from. The lead clears a sticky group label,
  // and shows part of the row after it.
  // The tab stop is the row's, or its open tab's where it shows tabs.
  function mark(list, key, id, sub) {
    let on = null, tab = null;
    const hits = [];
    for (const r of list.querySelectorAll(`[data-${key}]`)) {
      const hit = r.getAttribute('data-' + key) === String(id);
      r.setAttribute('aria-selected', String(hit));
      let t = null;
      for (const x of r.querySelectorAll('[data-ls-sub]')) {
        const open = hit && x.getAttribute('data-ls-sub') === String(sub);
        x.setAttribute('aria-selected', String(open));
        x.tabIndex = -1;
        if (open) t = x;
      }
      if (r.hasAttribute('tabindex')) { r.tabIndex = hit && !t ? 0 : -1; if (t) t.tabIndex = 0; }
      // A focus ring drawn outside the row is cut off by the list's scroll
      // box, so it is drawn just inside. Inline, because the title-tip kit's
      // focus ring is unlayered and outranks a utility (snag
      // an-unlayered-rule-beats-every-layer).
      r.style.outlineOffset = '-2px';
      if (hit) hits.push({ r, t });
    }
    if (!hits.length || !list.getBoundingClientRect) return;
    // An id can be on two rows (a diagram's compact tile and its full box):
    // the one already in view stays put, else the list goes to the first.
    const box = list.getBoundingClientRect(), lead = 24;
    const seen = h => { const b = h.r.getBoundingClientRect(); return b.top >= box.top && b.bottom <= box.bottom; };
    ({ r: on, t: tab } = hits.find(seen) || hits[0]);
    const row = on.getBoundingClientRect();
    if (row.top < box.top + lead) list.scrollTop -= box.top + lead - row.top;
    else if (row.bottom + lead > box.bottom) list.scrollTop += row.bottom + lead - box.bottom;
    const strip = tab && tab.parentElement;
    if (strip && strip.scrollWidth > strip.clientWidth)
      strip.scrollLeft += tab.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - tab.offsetWidth) / 2;
  }

  function attach(o = {}) {
    const { root, list, key } = o;
    const detail = o.detail || o.card;
    if (!detail) throw new Error('linked-swiper: no detail');
    const store = (list && root && window.dragSplitter && (o.dragSplitter || o.seam)) || null;
    const kit = window.swipeDeck && window.swipeDeck.core ? window.swipeDeck : null;
    const noun = o.noun || 'item';
    const stackBelow = o.stackBelow ?? 980, tightBelow = o.tightBelow ?? 680;
    // On a phone a list that a drag can raise opens on two or three rows,
    // over the card, which was read through a slot. A host whose cap is a min()
    // has set its own phone height.
    const listMax = (o.listMax ?? 'max-h-[38vh]') + (store && !/min\(/.test(o.listMax || '') ? ' max-sm:max-h-[min(20dvh,10.5rem)]' : '');

    const headEl = document.createElement('div'), bodyEl = document.createElement('div');
    // A slim head row sits over the body, so a button reaching past the row
    // is still the button where a finger lands on it.
    headEl.className = C.head + (o.slim ? ' relative z-10' : ''); headEl.dataset.ls = 'head';
    bodyEl.dataset.ls = 'body';
    detail.replaceChildren(headEl, bodyEl);
    cls(detail, C.card, true);
    if (list) cls(list, C.list, true);
    if (!store && o.frame !== false) { cls(detail, C.box, true); if (list) cls(list, C.box, true); }

    // The cards, one per sub-item or per item without any: { id, sub, j, n }.
    let core = null, cards = [], at = 0, w = 0, stacked = null, tight = false, splitEl = null, split = null;
    const preload = Number.isFinite(o.preload) ? Math.max(0, Math.floor(o.preload)) : 1;
    const offs = [];
    const subNoun = o.subNoun || 'part';
    const cardsOf = () => o.ids().flatMap(id => {
      const subs = (o.subs && o.subs(id)) || [];
      return subs.length ? subs.map((sub, j) => ({ id, sub, j, n: subs.length })) : [{ id, sub: undefined, j: 0, n: 0 }];
    });
    const tabOf = c => ({ label: c.j + 1, aria: `${cap(subNoun)} ${c.j + 1} of ${c.n}`, ...(o.tab && o.tab(c.id, c.sub, c.j, c.n)) });

    // THE HEADER HANDLE. Each card's chrome, by card, painted into the head row
    // for the shown card. The card's release clears it, so a card let go
    // leaves nothing in the row.
    const chrome = new Map();
    const draw = (c, el) => {
      const k = keyOf(c);
      const setChrome = x => { if (x) chrome.set(k, x); else chrome.delete(k); if (cards[at] && keyOf(cards[at]) === k) paint(); };
      const html = o.body(c.id, el, c.sub, { setChrome });
      if (typeof html === 'string') el.innerHTML = html;
      if (o.drawn) o.drawn(el);
    };
    const paint = () => {
      const n = cards.length, c = cards[at];
      let name = n && o.name ? o.name(c.id, c.sub) : null;
      if (name && !name.count && c.n > 1 && (name.pill == null || name.pill === '')) name = { ...name, pill: tabOf(c).label };
      headEl.innerHTML = o.head ? o.head({ i: at, n, tight, id: c && c.id, sub: c && c.sub })
        : head(name, at, n, noun, { deck: !!o.deck, tight, slim: !!o.slim });
      // Under tightBelow a card's note takes a line of its own (dress), so
      // the row wraps.
      cls(headEl, 'flex-wrap', tight);
      dress(c && chrome.get(keyOf(c)));
    };
    // The handle an action's onClick is handed, as swipe-deck hands its core:
    // enough to open a menu under this row and to ask which card is shown.
    const menu = (btn, rows, mo) => window.swipeDeck && window.swipeDeck.headerMenu
      ? window.swipeDeck.headerMenu(headEl, btn, rows, mo) : undefined;
    const handle = { menu, active: () => at };
    const actBtn = a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-ghost btn-sm btn-circle flex-none';
      b.dataset.titleTip = a.title || '';
      b.setAttribute('aria-label', a.title || 'Action');
      b.innerHTML = `<i class="ph ${esc(a.icon || 'ph-dots-three')} text-base"></i>`;
      b.addEventListener('click', () => a.onClick(handle, b));
      return b;
    };
    // The card's chrome into the row just drawn: head in the title's place,
    // the note after the title, the actions before the arrows.
    function dress(ch) {
      if (!ch) return;
      const el = k => (ch[k] instanceof Element ? ch[k] : null);
      const title = headEl.querySelector('h2');
      const top = el('head'), note = el('sub') || el('note');
      if (top && title) title.replaceWith(top);
      const at0 = top || title;
      // Side by side the note follows the title, held to 45% of the row.
      // Under tightBelow that left the title a few letters, so the note
      // takes the row's second line instead and the title keeps the first.
      if (note && !top) {
        const box = document.createElement('span');
        box.dataset.lsNote = '';
        box.className = tight ? 'order-last min-w-0 basis-full truncate pb-0.5 text-xs'
          : 'min-w-0 max-w-[45%] flex-none truncate text-xs';
        box.append(note);
        if (at0) at0.after(box); else headEl.prepend(box);
      }
      const acts = (ch.actions || []).filter(a => a instanceof Element || (a && typeof a.onClick === 'function'))
        .map(a => (a instanceof Element ? a : actBtn(a)));
      if (acts.length) {
        const box = document.createElement('span');
        box.dataset.lsActs = '';
        box.className = 'flex flex-none items-center gap-0.5';
        box.append(...acts);
        const after = headEl.querySelector('[data-ls-note]') || at0;
        if (after) after.after(box); else headEl.prepend(box);
      }
    }
    const still = () => {
      bodyEl.className = C.body;
      chrome.clear();
      if (cards.length) draw(cards[at], bodyEl); else bodyEl.innerHTML = o.empty || '';
    };
    const markAt = () => { if (list && key && cards[at]) mark(list, key, cards[at].id, cards[at].sub); };

    // Each row's strip, drawn where its [data-ls-tabs] was, else at its end;
    // an item with one sub-item or none keeps an empty, hidden one.
    function drawTabs(only) {
      if (!list || !key || !o.subs) return;
      for (const r of list.querySelectorAll(`[data-${key}]`)) {
        const id = r.getAttribute('data-' + key);
        if (only != null && id !== String(only)) continue;
        const mine = cards.filter(c => String(c.id) === id && c.n > 1);
        const box = document.createElement('span');
        box.dataset.lsTabs = '';
        if (mine.length) {
          box.className = C.tabs;
          box.setAttribute('role', 'tablist');
          box.setAttribute('aria-label', cap(subNoun) + 's');
          box.innerHTML = mine.map(c => {
            const t = tabOf(c);
            return `<button type="button" role="tab" tabindex="-1" data-ls-sub="${esc(String(c.sub))}" aria-selected="false"`
              + ` class="${C.tab}${t.cls ? ' ' + esc(t.cls) : ''}" aria-label="${esc(t.aria)}">${esc(String(t.label))}</button>`;
          }).join('');
        } else box.hidden = true;
        const old = r.querySelector('[data-ls-tabs]');
        if (old) old.replaceWith(box); else r.append(box);
      }
    }
    // Every move the strip did not make itself (the start, a pick in the list, a
    // track that changed width) means "be on this card", so it is instant.
    // Until it runs, the strip is still on the card before: a scroll it reports
    // meanwhile is that card's, and taking it for a swipe undid the pick.
    let jumps = 0;
    const jump = () => {
      jumps++;
      requestAnimationFrame(() => {
        jumps--;
        if (!core) return;
        core.go(at, 'instant');
        core.build(at);
        for (let d = 1; d <= preload; d++) { core.build(at - d); core.build(at + d); }
      });
    };

    // A row's attribute is a string and a host's id may not be, so ids are
    // matched as strings and the host is handed its own value back. A sub-item
    // the item lacks, or none, is its first card.
    const indexOf = (id, sub) => {
      let first = -1;
      for (let i = 0; i < cards.length; i++) {
        if (String(cards[i].id) !== String(id)) continue;
        if (sub == null || String(cards[i].sub) === String(sub)) return i;
        if (first < 0) first = i;
      }
      return first;
    };

    function pick(id, via = 'api', sub) {
      const i = indexOf(id, sub);
      if (i < 0) return;
      at = i;
      const c = cards[i];
      if (o.onPick) o.onPick(c.id, via, c.sub);
      markAt();
      paint();
      if (via === 'swipe') return;
      if (core) jump(); else still();
    }

    // The cards the strip has drawn, by card, for keepDrawn. A track's slide
    // is a section around swipe-deck's inner box, so the section always has a
    // child; the inner box holds content only once built and is emptied when
    // released, so it is the box read and the one handed on. Reading the
    // section counted every card never drawn as drawn, and handed the new
    // strip an empty box it then marked built: a blank card, until the next
    // mount.
    const keyOf = c => String(c.id) + '\u0000' + String(c.sub);
    let moved = false;
    function harvest() {
      const m = new Map();
      if (!core) return m;
      [...core.track.children].forEach((section, i) => {
        const slide = section.firstElementChild;
        if (cards[i] && slide && slide.childNodes.length) m.set(keyOf(cards[i]), { slide, i });
      });
      return m;
    }

    function mount() {
      const prev = o.keepDrawn ? harvest() : null, old = core;
      if (!prev) old?.destroy();   // lets every drawn card go, while `cards` still names them
      core = null;
      cards = cardsOf();
      at = Math.max(0, indexOf(o.sel(), o.selSub && o.selSub()));
      drawTabs();
      paint();
      markAt();
      if (!kit || !cards.length) { still(); return; }
      core = kit.core(cards.length, (i, slide) => {
        const was = prev && prev.get(keyOf(cards[i]));
        if (!was) return draw(cards[i], slide);
        prev.delete(keyOf(cards[i]));
        slide.append(...was.slide.childNodes);
      }, {
        innerClass: o.innerClass || 'w-full', slidePad: o.slidePad || C.pad, keys: detail,
        release: (i, el) => {
          if (moved) return;
          if (cards[i] && chrome.delete(keyOf(cards[i])) && i === at) paint();
          if (o.release) o.release(i, el);
        },
        slideScroll: o.slideScroll,
        // The core starts on the shown card. Without `start` its first frame
        // built card 0 and its neighbour before the jump below, so a strip
        // opened down its list drew two cards no one asked for; a session's
        // card reads its whole record (2026-12-17).
        start: at,
        preload,
        ...(o.places && o.subs ? { card: i => String(cards[i].id) } : {}),
      });
      // A change reported while the strip is not the width it settled at is the
      // track re-snapping under a resize, not a swipe: back to the card it was on.
      core.onSlide(i => {
        if (i === at || jumps) return;
        if (w && bodyEl.clientWidth !== w) { jump(); return; }
        pick(cards[i].id, 'swipe', cards[i].sub);
      });
      // A kept card moves in the same task its old strip leaves the page, so
      // Alpine reads the move as a move and does not tear its tree down.
      if (prev) {
        for (let d = -preload; d <= preload; d++) {
          const i = at + d;
          if (cards[i] && prev.has(keyOf(cards[i]))) core.build(i);
        }
      }
      bodyEl.className = C.bodySwiping;
      bodyEl.replaceChildren(core.track);
      // The cards not handed on are let go, and the map with them: a card
      // the new strip builds later, as the reader moves, is drawn afresh.
      if (prev) {
        for (const [k, { slide, i }] of prev) { chrome.delete(k); try { if (o.release) o.release(i, slide); } catch {} slide.replaceChildren(); }
        prev.clear();
        moved = true;              // its cards were handed on or let go just above
        old?.destroy();
        moved = false;
      }
      jump();
    }

    // For a host that keeps the selection itself: be on this row, mark it, and
    // say nothing back.
    function show(id, sub) {
      const i = indexOf(id, sub);
      if (i < 0) return;
      at = i;
      markAt();
      paint();
      if (core) jump(); else still();
    }

    function step(d) {
      const to = Math.max(0, Math.min(cards.length - 1, at + d));
      if (core) { core.go(to, 'smooth'); return; }
      if (to !== at) pick(cards[to].id, 'step', cards[to].sub);
    }

    const layout = () => {
      const width = o.width ? o.width() : root && root.clientWidth;
      if (!width) return;
      const s = width < stackBelow, t = width < tightBelow;
      if (s === stacked && t === tight) return;
      const turned = s !== stacked;
      stacked = s; tight = t;
      if (root) {
        cls(root, splitEl ? C.wideSplit : (o.wide || C.wide), !s);
        cls(root, splitEl ? C.stackedSplit : C.stacked, s);
        root.toggleAttribute('data-ls-stacked', s);
      }
      if (list) cls(list, listMax, s);
      // Each layout keeps its own size: a stacked list's height would cap the
      // list side by side, and a side-by-side width means nothing stacked.
      if (splitEl && turned) {
        if (s) { setW(0); setH(kept(store + ':h')); } else { setH(0); setW(kept(store)); }
        splitAt(s ? 'row' : 'col');
      }
      paint();
    };

    // THE DRAG-SPLITTER. One element between list and detail, a column one
    // side by side and a row one stacked: the layout re-attaches it on a turn.
    // Side by side it sets the list's track through --ls-list; stacked it sets
    // the list's max-height inline, over listMax's class, and listMax stays the
    // height until a drag.
    const setW = px => px ? root.style.setProperty('--ls-list', px + 'px') : root.style.removeProperty('--ls-list');
    const setH = px => { list.style.maxHeight = px ? px + 'px' : ''; };
    const kept = k => { try { const v = +localStorage.getItem(k); return v > 0 ? v : 0; } catch (e) { return 0; } };
    const keep = (k, v) => { try { if (v) localStorage.setItem(k, String(v)); else localStorage.removeItem(k); } catch (e) {} };
    const rect = () => root.getBoundingClientRect();
    const splitAt = axis => {
      if (split) split.destroy();
      const col = axis === 'col';
      // A row drag runs from the list's top, and stops one row short of empty
      // and at the list's own height, leaving the detail 120px.
      const span = () => {
        const r = rect(), l = list.getBoundingClientRect();
        return col ? r : { top: l.top, bottom: r.bottom, height: Math.max(1, r.bottom - l.top), left: r.left, right: r.right, width: r.width };
      };
      const ext = () => { const r = span(); return col ? r.width : r.height; };
      const pct = px => { const e = ext(); return e ? px / e * 100 : 0; };
      const colPx = p => { const r = ext(); return Math.round(Math.max(240, Math.min(r - 380, r * p / 100))); };
      split = window.dragSplitter.attach(splitEl, col
        ? {
          axis: 'col', from: 'start', min: 5, max: 95, label: 'Resize the list',
          bounds: span,
          value: () => pct(list.getBoundingClientRect().width),
          onChange: p => { setW(colPx(p)); split.refresh(); },
          onCommit: p => { const px = colPx(p); setW(px); keep(store, px); },
        }
        : {
          axis: 'row', from: 'start', label: 'Resize the list',
          bounds: span,
          value: () => pct(list.getBoundingClientRect().height),
          min: () => pct(44),
          max: () => Math.max(pct(44), pct(Math.min(list.scrollHeight, ext() - 120))),
          onChange: p => { setH(Math.round(p * ext() / 100)); split.refresh(); },
          onCommit: p => { const px = Math.round(p * ext() / 100); setH(px); keep(store + ':h', px); },
        });
    };

    if (root) {
      cls(root, C.root, true);
      cls(root, C.gap, !store);
      if (store) {
        splitEl = document.createElement('div');
        splitEl.dataset.ls = 'drag-splitter';
        detail.before(splitEl);
        const forget = () => {
          if (stacked) { setH(0); keep(store + ':h', 0); } else { setW(0); keep(store, 0); }
          split && split.refresh();
        };
        splitEl.addEventListener('dblclick', forget);
      }
    }

    const onCard = e => {
      // A card can hold a swiper of its own, which has already answered its arrows and door.
      if (e.defaultPrevented) return;
      const st = e.target.closest('[data-swipe-step]');
      if (st) { e.preventDefault(); step(Number(st.dataset.swipeStep)); return; }
      if (o.deck && e.target.closest('[data-swipe-cards]')) { e.preventDefault(); o.deck(); }
    };
    detail.addEventListener('click', onCard);
    offs.push(() => detail.removeEventListener('click', onCard));

    if (list && key) {
      const rowOf = e => { const r = e.target.closest && e.target.closest(`[data-${key}]`); return r && list.contains(r) ? r : null; };
      // A host that answers a control inside a row claims the click first, in the
      // capture phase, with preventDefault, and the row is then not picked.
      const focusable = el => !!el && (el.tabIndex >= 0 || /^(A|BUTTON)$/.test(el.tagName));
      const first = list.querySelector(`[data-${key}]`);
      if (!list.hasAttribute('tabindex') && !(first && (first.hasAttribute('tabindex') || /^(A|BUTTON)$/.test(first.tagName)))) list.tabIndex = 0;
      list.style.outlineOffset = '-2px';
      const rowFor = id => [...list.querySelectorAll(`[data-${key}]`)].find(r => r.getAttribute('data-' + key) === String(id));
      // What was tapped takes focus (Safari does not give it to a tapped
      // button), so the arrow keys work after a tap as after a Tab.
      // A row showing tabs gives focus to its open one.
      const take = r => {
        const el = (r && r.querySelector('[data-ls-sub][aria-selected="true"]')) || r;
        const t = focusable(el) ? el : list;
        if (focusable(t) && t.focus) t.focus({ preventScroll: true });
      };
      const subAt = (e, r) => { const t = e.target.closest && e.target.closest('[data-ls-sub]'); return t && r.contains(t) ? t.getAttribute('data-ls-sub') : o.rowSub ? o.rowSub(r.getAttribute('data-' + key)) : undefined; };
      const onClick = e => {
        if (e.defaultPrevented) return;
        const r = rowOf(e);
        if (r) { pick(r.getAttribute('data-' + key), 'list', subAt(e, r)); take(r); }
      };
      const onKey = e => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.target && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable)) return;
        const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (d) {
          e.preventDefault();
          const to = Math.max(0, Math.min(cards.length - 1, at + d));
          if (!cards.length || to === at) return;
          const onRow = !!rowOf(e), c = cards[to];
          pick(c.id, 'list', c.sub);
          if (onRow) take(rowFor(c.id));
          return;
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const r = rowOf(e); if (!r) return;
        e.preventDefault(); pick(r.getAttribute('data-' + key), 'list', subAt(e, r));
      };
      list.addEventListener('click', onClick);
      list.addEventListener('keydown', onKey);
      offs.push(() => { list.removeEventListener('click', onClick); list.removeEventListener('keydown', onKey); });
    }

    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        layout();
        const nw = bodyEl.clientWidth;
        if (core && nw && nw !== w) { w = nw; jump(); }
      });
      if (root) ro.observe(root);
      ro.observe(bodyEl);
      offs.push(() => ro.disconnect());
    }

    mount();
    layout();
    // The first mark runs before the icon font has set the rows' heights, and
    // the rows above a selection then grow under it, pushing a row a link
    // picked out of a capped list's view. Mark again once the fonts are in.
    if (list && key && document.fonts) document.fonts.ready.then(markAt);

    return {
      pick: (id, via = 'api', sub) => pick(id, via, sub),
      show,
      mount,
      paint,
      step,
      tabs(id) { drawTabs(id); markAt(); },
      slides: () => cards.map(c => ({ ...c })),
      destroy() {
        offs.forEach(f => f());
        core?.destroy();
        core = null;
        if (split) split.destroy();
        if (splitEl) splitEl.remove();
      },
    };
  }

  window.linkedSwiper = { attach, head, mark };
})();
