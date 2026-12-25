// diagram-series.js: a series of drawn diagrams as an overview and decks. The
// overview has one row per diagram; a row opens that diagram in the Swipe Deck
// takeover (kits/swipe-deck.js), one of its parts to a card.
//
//   usable(series)               whether every drawing holds only the marks below
//   overviewHtml(series)         the rows, each a button with data-series-deck
//   find(series, id)             { deck, i } for a deck's key or a card's id, or null
//   cardHtml(series, deck, i)    one card; its last card names the next diagram
//   open(series, id, opts)       the takeover; opts { onSlide(id), onClose() }
//
// The series is a JSON file whose shape its writer states
// (web-tools-private:programs/background/session-diagrams.mjs): { read,
// overview: { title, rows }, decks: [{ key, title, chips, cards }] }. Each
// `svg` is the inside of a drawing 358 wide. Every word and count drawn comes
// from that file, with the date it was read beside the overview's title.
//
// On a phone the drawings are unchanged: 358 is the width between a phone
// card's edges, so a drawing's text shows at its own size. A wide pane stands
// the overview's rows two across.
(() => {
  const esc = s => window.esc(s ?? '');
  const day = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return d ? `${m}/${d}` + (y === new Date().getFullYear() ? '' : '/' + y) : ''; };
  // Marks only: no element that loads, links or runs, and no handler.
  const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'text']);
  const plain = svg => typeof svg === 'string' && [...svg.matchAll(/<\/?\s*([^\s/>]*)/g)].every(m => TAGS.has(m[1])) && !/\son\w+\s*=|href|url\(/i.test(svg);
  const usable = s => !!(s?.overview?.rows?.length && s.decks?.length
    && s.overview.rows.every(r => plain(r.svg) && s.decks.some(d => d.key === r.deck))
    && s.decks.every(d => d.cards?.length && d.cards.every(c => plain(c.svg))));
  const draw = (x, label) => `<svg viewBox="0 0 358 ${+x.h || 100}" class="block w-full h-auto overflow-visible" role="img" aria-label="${esc(label)}">${x.svg}</svg>`;

  // reading-column-ok: the wide cap holds a grid of drawings, not copy.
  const overviewHtml = s => `<div class="grid grid-cols-1 @3xl:grid-cols-2 items-start gap-2 @3xl:gap-3 w-full max-w-md @3xl:max-w-4xl" data-diagram="session-series">
    <div class="@3xl:col-span-2 flex items-baseline justify-between gap-2"><h3 class="min-w-0 font-semibold text-base leading-tight">${esc(s.overview.title)}</h3><span class="text-xs text-base-content/60 whitespace-nowrap">as of ${esc(day(s.read))}</span></div>
    ${s.overview.rows.map(r => `<button type="button" data-series-deck="${esc(r.deck)}" class="block w-full text-left rounded-xl border border-base-300 bg-white hover:border-primary active:bg-base-200 cursor-pointer">${draw(r, r.title)}</button>`).join('')}
  </div>`;

  const find = (s, id) => {
    for (const deck of s?.decks || []) {
      const i = deck.key === id ? 0 : deck.cards.findIndex(c => c.id === id);
      if (i >= 0) return { deck, i };
    }
    return null;
  };
  const nextOf = (s, deck) => s.decks[s.decks.indexOf(deck) + 1] || null;

  const cardHtml = (s, deck, i) => {
    const c = deck.cards[i], next = i === deck.cards.length - 1 && nextOf(s, deck);
    // `below` puts the link under the drawing, beside a line that ends it.
    const fault = c.fault ? `<a href="${esc(c.fault.href)}" target="_blank" rel="noopener" data-series-fault class="self-start inline-flex items-center gap-1.5 min-h-8 rounded-full border border-amber-600 bg-amber-100 text-amber-800 px-3 text-sm"><i class="ph ph-seal-question text-base" aria-hidden="true"></i>${esc(c.fault.label)}<i class="ph ph-arrow-square-out" aria-hidden="true"></i></a>` : '';
    return `<div class="mx-auto w-full max-w-md flex flex-col gap-3 text-slate-700" data-diagram="session-series-part" data-series-card="${esc(c.id)}">
      <div class="flex items-start gap-2 min-h-8">
        ${c.n ? `<span class="shrink-0 size-7 rounded-full bg-slate-900 text-white font-semibold grid place-items-center">${esc(c.n)}</span>` : ''}
        <h3 class="min-w-0 grow font-semibold text-xl leading-7">${esc(c.title)}</h3>
        ${c.when ? `<span class="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-sm"><i class="ph ph-clock" aria-hidden="true"></i>${esc(c.when)}</span>` : ''}
      </div>
      ${c.fault?.below ? '' : fault}
      ${draw(c, c.title)}
      ${c.fault?.below ? fault : ''}
      ${next ? `<button type="button" data-series-next="${esc(next.key)}" class="btn btn-outline h-auto min-h-11 py-2 justify-between text-left font-normal mt-2"><span>Next: ${esc(next.title)}</span><i class="ph ph-arrow-right text-lg shrink-0" aria-hidden="true"></i></button>` : ''}
    </div>`;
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
        count: d.cards.length, start: i, title: `Diagram ${s.decks.indexOf(d) + 1} of ${s.decks.length}`, part: 'part', icon: 'ph-list-numbers', subheader: chips(), replace,
        index: k => ({ title: (d.cards[k].n ? d.cards[k].n + '. ' : '') + d.cards[k].title }),
        render: (k, el) => {
          el.innerHTML = cardHtml(s, d, k);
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

  window.DiagramSeries = { usable, overviewHtml, find, cardHtml, open };
})();
