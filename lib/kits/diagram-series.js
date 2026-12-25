// diagram-series.js: a series of drawn diagrams, the steps of one process in
// order, as a list with a detail. The list has one numbered row per step and
// stays in view; the panel under it holds the selected step's diagram, whose
// numbered parts a strip of tabs counts and names.
//
//   usable(series)               whether every drawing holds only the marks below
//   find(series, id)             { deck, i } for a deck's key or a card's id, or null
//   listHtml(series)             the rows, each a button with data-series-deck
//   cardHtml(series, deck, i, o) one part; o.next names the next step on the last
//   attach(root, series, opts)   the list and its panel, drawn into root
//                                -> { show(id), fit(), destroy() }
//   open(series, id, opts)       one step's parts full screen, in the Swipe Deck
//                                takeover; opts { onSlide(id), onClose() }
//
// attach() opts: sel, the id to start on; onPick(cardId), told of each move
// the reader makes; action { icon, title, onClick }, a control beside the title.
//
// Under WHOLE pixels the panel is a strip of parts (kits/linked-swiper.js),
// and a swipe past a step's last part goes on to the next step. From WHOLE up
// it shows every part of the step side by side, and a tab brings its part into
// view. The takeover opens from the panel's head at either width.
//
// The series is a JSON file whose shape its writer states
// (web-tools-private:programs/background/session-diagrams.mjs): { read,
// overview: { title, rows }, decks: [{ key, title, chips, cards }] }. Each
// `svg` is the inside of a drawing 358 wide; a row's `brief` is the short
// drawing the list shows until its rows fit four across. Every word and count
// drawn comes from that file, with the date it was read beside the title.
(() => {
  const WHOLE = 760;
  const esc = s => window.esc(s ?? '');
  const day = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return d ? `${m}/${d}` + (y === new Date().getFullYear() ? '' : '/' + y) : ''; };
  // Marks only: no element that loads, links or runs, and no handler.
  const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'text']);
  const plain = svg => typeof svg === 'string' && [...svg.matchAll(/<\/?\s*([^\s/>]*)/g)].every(m => TAGS.has(m[1])) && !/\son\w+\s*=|href|url\(/i.test(svg);
  const usable = s => !!(s?.overview?.rows?.length && s.decks?.length
    && s.overview.rows.every(r => plain(r.svg) && (!r.brief || plain(r.brief.svg)) && s.decks.some(d => d.key === r.deck))
    && s.decks.every(d => d.cards?.length && d.cards.every(c => plain(c.svg))));
  const draw = (x, label, cls = '') => `<svg viewBox="0 0 358 ${+x.h || 100}" class="${cls || 'block'} w-full h-auto overflow-visible" role="img" aria-label="${esc(label)}">${x.svg}</svg>`;

  // A row that `follows` takes in what the row above it writes: a line joins
  // their numbers where the rows stack, an arrow where they stand four across.
  const listHtml = s => s.overview.rows.map((r, i, all) => `<button type="button" role="option" aria-selected="false" data-series-deck="${esc(r.deck)}"
      class="group relative block w-full text-left bg-white rounded-lg border border-transparent hover:bg-base-200 aria-selected:border-primary aria-selected:bg-primary/10 cursor-pointer @[76rem]:border-base-300 @[76rem]:rounded-xl">
      ${r.follows ? '<span class="@3xl:hidden absolute left-[5%] -translate-x-1/2 -top-1 h-2.5 w-0.5 bg-slate-400" aria-hidden="true"></span>' : ''}${all[i + 1]?.follows ? '<span class="@3xl:hidden absolute left-[5%] -translate-x-1/2 top-[54%] bottom-0 w-0.5 bg-slate-400" aria-hidden="true"></span>' : ''}
      ${r.brief ? draw(r.brief, r.title, 'block @[76rem]:hidden relative') + draw(r, r.title, 'hidden @[76rem]:block') : draw(r, r.title)}
      ${all[i + 1]?.follows ? '<i class="ph-bold ph-arrow-right hidden @[76rem]:block absolute top-1/2 -right-[1.375rem] -translate-y-1/2 text-lg text-slate-500" aria-hidden="true"></i>' : ''}
    </button>`).join('');

  const find = (s, id) => {
    for (const deck of s.decks) {
      if (deck.key === id) return { deck, i: 0 };
      const i = deck.cards.findIndex(c => c.id === id);
      if (i >= 0) return { deck, i };
    }
    return null;
  };
  const nextOf = (s, deck) => s.decks[s.decks.indexOf(deck) + 1] || null;
  const badge = (n, cls) => `<span class="shrink-0 rounded-full bg-slate-900 text-white font-semibold grid place-items-center ${cls}">${esc(n)}</span>`;

  const titleHtml = c => `<div class="flex items-start gap-2 min-h-7">
        ${partMark(c, 'size-7')}
        <h3 class="min-w-0 grow font-semibold text-lg leading-7">${esc(c.title)}</h3>
        ${c.when ? `<span class="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-sm"><i class="ph ph-clock" aria-hidden="true"></i>${esc(c.when)}</span>` : ''}
      </div>`;
  // o.bare leaves the title to the panel's head, which shows it under the tabs.
  const cardHtml = (s, deck, i, o = {}) => {
    const c = deck.cards[i], next = o.next && i === deck.cards.length - 1 && nextOf(s, deck);
    // `below` puts the link under the drawing, beside a line that ends it.
    const fault = c.fault ? `<a href="${esc(c.fault.href)}" target="_blank" rel="noopener" data-series-fault class="self-start inline-flex items-center gap-1.5 min-h-8 rounded-full border border-amber-600 bg-amber-100 text-amber-800 px-3 text-sm"><i class="ph ph-seal-question text-base" aria-hidden="true"></i>${esc(c.fault.label)}<i class="ph ph-arrow-square-out" aria-hidden="true"></i></a>` : '';
    return `<div class="mx-auto w-full max-w-md flex flex-col gap-3 text-slate-700" data-diagram="session-series-part" data-series-card="${esc(c.id)}">
      ${o.bare ? '' : titleHtml(c)}
      ${c.fault?.below ? '' : fault}
      ${draw(c, c.title)}
      ${c.fault?.below ? fault : ''}
      ${next ? `<button type="button" data-series-next="${esc(next.key)}" class="btn btn-outline h-auto min-h-11 py-2 justify-between text-left font-normal mt-2"><span>Next: ${esc(next.title)}</span><i class="ph ph-arrow-right text-lg shrink-0" aria-hidden="true"></i></button>` : ''}
    </div>`;
  };
  // A part's number, or its icon where it has none: square, since the steps'
  // numbers are round.
  const partMark = (c, size) => `<span class="shrink-0 rounded-md bg-slate-200 text-slate-800 font-semibold grid place-items-center ${size}">${c.n ? esc(c.n) : `<i class="ph ${/^ph-[a-z0-9-]+$/.test(c.icon || '') ? c.icon : 'ph-dot'} text-lg" aria-hidden="true"></i>`}</span>`;

  const headHtml = (s, deck, i, whole) => {
    const step = s.decks.indexOf(deck) + 1, n = deck.cards.length;
    return `<div class="w-full min-w-0 flex flex-col gap-1.5 py-1">
      <div class="flex items-center gap-2 min-w-0">${badge(step, 'size-6 text-sm')}
        <h3 class="shrink-0 font-semibold text-base tabular-nums">${whole ? `${esc(deck.title)}: ${n} parts` : `Part ${i + 1} of ${n}`}</h3>
        <span class="min-w-0 grow truncate text-xs text-base-content/60">${esc((deck.chips || []).slice(0, whole ? 9 : 1).join(' \u00b7 '))}</span>
        <button type="button" data-swipe-cards class="btn btn-ghost btn-sm btn-square shrink-0" aria-label="Open full screen" data-title-tip="Open full screen"><i class="ph ph-corners-out text-lg" aria-hidden="true"></i></button></div>
      <div role="tablist" aria-label="Parts of step ${step}" class="flex gap-1 pr-1.5 ">${deck.cards.map((c, k) => `<button type="button" role="tab" data-series-part="${esc(c.id)}" aria-selected="${k === i}" aria-label="Part ${k + 1}: ${esc(c.title)}"${whole ? '' : ` data-title-tip="${esc(c.title)}"`}
        class="flex-1 max-w-14 h-8 justify-center min-w-0 rounded-md bg-slate-200 text-slate-800 text-sm flex items-center gap-1.5 cursor-pointer hover:bg-slate-300 aria-selected:bg-primary aria-selected:text-primary-content"><span class="font-semibold">${c.n ? esc(c.n) : `<i class="ph ${esc(c.icon || 'ph-dot')} text-base align-middle" aria-hidden="true"></i>`}</span></button>`).join('')}</div>
      ${whole ? '' : `<div class="pt-1 pr-1.5 text-slate-700">${titleHtml(deck.cards[i])}</div>`}
    </div>`;
  };

  const attach = (root, s, o = {}) => {
    let cur = find(s, o.sel) || { deck: s.decks[0], i: 0 }, shown = null, whole = null;
    root.innerHTML = `<div data-diagram="session-series" class="h-full min-w-0 min-h-0 flex flex-col gap-2"><div class="flex items-center gap-1.5 min-w-0">
        <h3 class="min-w-0 truncate font-semibold text-base tracking-tight leading-tight">${esc(s.overview.title)}</h3>
        <span class="shrink-0 text-xs text-base-content/60 whitespace-nowrap"><span class="hidden @3xl:inline">${s.decks.length} steps \u00b7 </span>as of ${esc(day(s.read))}</span>
        ${o.action ? `<button type="button" data-series-action class="ml-auto btn btn-ghost btn-sm px-0.5 @3xl:px-1.5 font-normal text-base-content/70" aria-label="${esc(o.action.title)}" data-title-tip="${esc(o.action.title)}"><i class="ph ${esc(o.action.icon)} text-lg" aria-hidden="true"></i><span class="hidden @3xl:inline">${esc(o.action.title)}</span></button>` : ''}
      </div>
      <div role="listbox" aria-label="${esc(s.overview.title)}" data-series-list class="shrink-0 grid grid-cols-1 @3xl:grid-cols-2 @3xl:gap-1.5 @[76rem]:grid-cols-4 @[76rem]:gap-7">${listHtml(s)}</div>
      <div class="relative grow min-h-0"><div data-series-panel class="h-full"></div>
        <div data-series-more hidden class="absolute inset-x-px bottom-px h-14 rounded-b-lg bg-linear-to-t from-white via-white/80 to-transparent flex items-end justify-center pointer-events-none">
          <button type="button" class="btn btn-xs rounded-full bg-white mb-1.5 shadow pointer-events-auto" aria-label="Scroll down"><i class="ph-bold ph-arrow-down" aria-hidden="true"></i></button></div></div></div>`;
    const list = root.querySelector('[data-series-list]'), panel = root.querySelector('[data-series-panel]');
    const id = () => cur.deck.cards[cur.i].id;
    const mark = () => { for (const b of list.querySelectorAll('[data-series-deck]')) b.setAttribute('aria-selected', String(b.dataset.seriesDeck === cur.deck.key)); };
    const wide = () => root.clientWidth >= WHOLE;
    const strip = window.linkedSwiper.attach({
      detail: panel, noun: 'part', width: () => root.clientWidth,
      ids: () => whole ? s.decks.map(d => d.key) : s.decks.flatMap(d => d.cards.map(c => c.id)),
      sel: () => whole ? cur.deck.key : id(),
      head: () => headHtml(s, cur.deck, cur.i, whole),
      body: x => {
        const at = find(s, x);
        return whole ? `<div class="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] items-start gap-x-8 gap-y-7 pb-14">${at.deck.cards.map((c, i) => cardHtml(s, at.deck, i)).join('')}</div>`
          : cardHtml(s, at.deck, at.i, { bare: true });
      },
      onPick: (x, via) => { const at = find(s, x); if (!whole || at.deck !== cur.deck) cur = at; mark(); setTimeout(cue, 120); if (via !== 'show') o.onPick?.(id()); },
      deck: () => full(),
    });
    // The panel's foot fades, with a button down, while the shown part runs on
    // below it.
    const more = root.querySelector('[data-series-more]');
    const scroller = () => {
      for (let el = panel.querySelector(`[data-series-card="${CSS.escape(id())}"]`); el && el !== panel; el = el.parentElement)
        if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
      return null;
    };
    const cue = () => requestAnimationFrame(() => { const el = scroller(); more.hidden = !el || el.scrollTop + el.clientHeight > el.scrollHeight - 12; });
    more.querySelector('button').addEventListener('click', () => { const el = scroller(); el?.scrollBy({ top: el.clientHeight * .7, behavior: 'smooth' }); });
    panel.addEventListener('scroll', cue, true);
    // Beside its fellows, a part is brought to the top of the panel.
    const reveal = () => panel.querySelector(`[data-series-card="${CSS.escape(id())}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const go = (to, via) => {
      const hit = find(s, to);
      if (!hit) return;
      const same = hit.deck === cur.deck, held = panel.contains(document.activeElement) && document.activeElement.matches('[data-series-part]');
      cur = hit;
      if (whole && same) { mark(); strip.paint(); reveal(); cue(); if (via !== 'show') o.onPick?.(id()); }
      else { strip.pick(whole ? hit.deck.key : id(), via); if (whole && hit.i) requestAnimationFrame(() => requestAnimationFrame(reveal)); }
      if (held) panel.querySelector('[data-series-part][aria-selected="true"]')?.focus({ preventScroll: true });
    };
    // Closing the takeover leaves its last part selected. The Back that closes
    // it also restores the address it opened from, so the part is set again
    // once that has run.
    const full = () => {
      let last = id();
      shown ||= open(s, last, { onSlide: x => { last = x; if (x !== id()) go(x, 'deck'); }, onClose: () => { shown = null; setTimeout(() => { if (root.isConnected) go(last, 'deck'); }, 60); } });
    };
    const click = e => {
      const hit = q => e.target.closest?.(q);
      if (hit('[data-series-action]')) return void o.action.onClick();
      const row = hit('[data-series-deck]')?.dataset.seriesDeck, part = hit('[data-series-part]')?.dataset.seriesPart;
      if (part || (row && row !== cur.deck.key)) go(part || row, 'list');
    };
    const key = e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], tab = e.target.closest?.('[data-series-part]'), row = e.target.closest?.('[data-series-deck]');
      if (!d || !(tab || row)) return;
      const all = tab ? cur.deck.cards.map(c => c.id) : s.decks.map(x => x.key), to = all[all.indexOf(tab ? id() : cur.deck.key) + d];
      e.preventDefault(); e.stopPropagation();
      if (!to) return;
      go(to, 'list');
      if (row) list.querySelector('[aria-selected="true"]')?.focus();
    };
    root.addEventListener('click', click);
    root.addEventListener('keydown', key);
    const fit = () => { setTimeout(cue, 120); const w = wide(); if (root.clientWidth && w !== whole) { whole = w; strip.mount(); } };
    const seen = window.ResizeObserver && new ResizeObserver(fit);
    seen?.observe(root);
    fit(); mark();
    return { show: to => { if (to !== id()) go(to, 'show'); }, fit, destroy() { seen?.disconnect(); shown?.close(); strip.destroy(); root.removeEventListener('click', click); root.removeEventListener('keydown', key); root.replaceChildren(); } };
  };

  const open = (s, id, o = {}) => {
    const hit = find(s, id);
    if (!hit || !window.swipeDeck) return null;
    // `live` names the deck on screen: a deck it replaced reports nothing.
    let deck = hit.deck, handle = null, live = null;
    const chips = () => {
      const el = document.createElement('div');
      el.className = 'flex flex-wrap gap-1.5 text-sm text-slate-600';
      el.innerHTML = `<h2 class="w-full font-semibold text-base text-slate-700">${esc(deck.title)}</h2>` + [...(deck.chips || []), 'as of ' + day(s.read)].map(t => `<span class="rounded-full bg-slate-100 px-2.5 py-0.5">${esc(t)}</span>`).join('');
      return el;
    };
    const show = (d, i, replace) => {
      deck = d;
      const mine = live = {};
      const own = handle = window.swipeDeck.open({
        count: d.cards.length, start: i, title: `Step ${s.decks.indexOf(d) + 1} of ${s.decks.length}`, part: 'part', icon: 'ph-list-numbers', subheader: chips(), replace,
        index: k => ({ title: (d.cards[k].n ? d.cards[k].n + '. ' : '') + d.cards[k].title }),
        render: (k, el) => {
          el.innerHTML = cardHtml(s, d, k, { next: true });
          el.querySelector('[data-series-next]')?.addEventListener('click', e => {
            const to = find(s, e.currentTarget.dataset.seriesNext);
            // The next deck takes this one's place, and its history entry.
            live = null; own.drop();
            show(to.deck, 0, true);
          });
        },
        onSlide: k => { if (live === mine) o.onSlide?.(d.cards[k].id); },
        onClose: () => { if (live === mine) { live = handle = null; o.onClose?.(); } },
      });
    };
    show(hit.deck, hit.i);
    return { close: () => handle?.close() };
  };

  window.DiagramSeries = { usable, listHtml, find, cardHtml, attach, open };
})();
