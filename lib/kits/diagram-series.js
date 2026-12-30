// diagram-series.js: a series of drawn diagrams, the steps of one process in
// order, as a list with a detail. The list has one numbered row per step and
// stays in view; the panel under it holds the selected step's diagram, one
// part at a time.
//
//   usable(series)               whether every drawing holds only the marks below
//   find(series, id)             { deck, i } for a deck's key or a card's id, or null
//   listHtml(series, whole)      the rows, each a button with data-series-deck
//   columns(cards, W, H, o)      the wide form's columns: { cols, ws, hs, high }
//   cardHtml(series, deck, i, o) one part; o.next names the next step on the last
//   attach(root, series, opts)   the list and its panel, drawn into root
//                                -> { show(id), fit(), destroy() }
//   open(series, id, opts)       one step's parts full screen, in the Swipe Deck
//                                takeover; opts { onSlide(id), onClose() }
//
// attach() opts: sel, the id to start on; onPick(cardId), told of each move
// the reader makes; action { icon, title, onClick }, a control beside the title;
// among { labels, on, onPick(i, zone) }, a picker of the series this one is one
// of, told the heading of the part shown.
//
// Under WHOLE pixels the list stands over a strip of parts
// (kits/linked-swiper.js), one sequence through every step: the list marks the
// step on show, and a tap on a step goes to its first part. Dots over the part
// count its step's. Where the pane is short the list scrolls. From WHOLE up the steps stand across the top and every part of
// the selected one shows at once, under the headings the file names (`zones`),
// at the largest size at which all of them fit.
// The takeover opens from the panel's head, or at WHOLE from beside the title
// and from a click on a part. In a wide pane it draws the part as large as the
// height allows, with the parts before and after it at its sides.
//
// The series is a JSON file whose shape its writer states
// (web-tools-private:programs/background/session-diagrams.mjs): { read, zones,
// overview: { title, rows }, decks: [{ key, title, chips, cards }] }. A card's
// `zone` names the heading it stands under, and `zones` keeps their order. A
// row's `from` names the step whose output it reads. Each `svg` is the inside
// of a drawing 358 wide. A card's `notes` [{ head, text }] are the sentences
// behind its labels, which the takeover shows beside the drawing. Where every
// step has one part to a heading, the headings keep the same places. Every word and count drawn comes from that file, with
// the date it was read beside the title; a deck read on another date states its
// own `read`.
//
// `pieces`, { state, says, short }, stands in a file whose drawing reads each
// turn as its pieces: the file's own words for whether that runs yet, marked
// beside the title and in the takeover while `state` is `proposed`. A card with
// `made_up` is marked as an example no model wrote. A file with neither is drawn
// with no mark.
//
// `told` holds the stages of the process where a model works (kits/told.js),
// each naming the `step` it belongs to. A step with one or more gets a part of
// text after its drawn ones, "What Gemini is told". Under WHOLE it is one more
// part of the strip; from WHOLE up it is a column of its own at the right,
// which scrolls by itself. attach() and open() take opts.data, the owner/repo@ref
// its cases are read from. Without kits/told.js the part is left out.
(() => {
  const WHOLE = 900;
  const esc = s => window.esc(s ?? '');
  const day = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return d ? `${m}/${d}` + (y === new Date().getFullYear() ? '' : '/' + y) : ''; };
  // Marks only: no element that loads, links or runs, and no handler.
  const TAGS = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'text']);
  const plain = svg => typeof svg === 'string' && [...svg.matchAll(/<\/?\s*([^\s/>]*)/g)].every(m => TAGS.has(m[1])) && !/\son\w+\s*=|href|url\(/i.test(svg);
  // The part of text each step's stages make, added to the series once.
  const adopt = s => {
    if (s.adopted || !window.Told) return s;
    s.adopted = true;
    for (const d of s.decks) {
      const told = (s.told || []).filter(x => x.step === d.key);
      if (window.Told.usable(told)) d.cards.push({ id: d.key + '-told', icon: 'ph-chat-centered-text', title: 'What Gemini is told', told });
    }
    return s;
  };
  const usable = s => !!(s?.overview?.rows?.length && s.decks?.length
    && s.overview.rows.every(r => plain(r.svg) && (!r.flow || plain(r.flow.svg)) && s.decks.some(d => d.key === r.deck))
    && s.decks.every(d => d.cards?.length && d.cards.every(c => c.told || plain(c.svg))));
  const draw = (x, label, cls = '') => `<svg viewBox="0 0 358 ${+x.h || 100}" class="${cls || 'block'} w-full h-auto overflow-visible" role="img" aria-label="${esc(label)}">${x.svg}</svg>`;

  const tag = (icon, text, attr, cls = '') => `<span ${attr} class="shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-600 bg-amber-100 text-amber-800 px-2 text-sm leading-6 ${cls}"><i class="ph ${icon}" aria-hidden="true"></i>${text}</span>`;
  const proposed = s => s.pieces?.state === 'proposed' ? s.pieces : null;
  // On a phone the shorter words, and the date gives them its room.
  const proposedHtml = s => proposed(s) ? tag('ph-flask', `<span class="@3xl:hidden">${esc(s.pieces.short || s.pieces.says)}</span><span class="hidden @3xl:inline">${esc(s.pieces.says)}</span>`, 'data-series-proposed') : '';
  const madeUpHtml = c => c.made_up ? tag('ph-pencil-simple-line', 'made up', 'data-series-made-up', 'font-normal') : '';

  const badge = (n, cls) => `<span class="shrink-0 rounded-full bg-slate-900 text-white font-semibold grid place-items-center ${cls}">${esc(n)}</span>`;

  // The step a row reads from: a line joins their numbers where the rows
  // stack, an arrow where they stand across. A row that reads from a step
  // other than the one before it says so in words.
  const feeder = (s, i) => s.decks.findIndex(d => d.key === s.overview.rows[i]?.from);
  const follows = (s, i) => i > 0 && feeder(s, i) === i - 1;
  const strays = (s, i) => feeder(s, i) >= 0 && !follows(s, i);
  // The date of a step whose counts were read on another day than the rest.
  const readOwn = (s, r, cls) => { const own = s.decks.find(d => d.key === r.deck)?.read; return own && own !== s.read ? `<span data-series-own-read class="whitespace-nowrap text-xs text-slate-600 ${cls}">as of ${day(own)}</span>` : ''; };
  const stepLabel = (n, tone = 'text-primary') => `<span class="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-sm ${tone}">from step ${n}</span>`;
  const listHtml = (s, whole) => whole ? acrossHtml(s) : s.overview.rows.map((r, i) => `<button type="button" role="option" aria-selected="false" data-series-deck="${esc(r.deck)}"
      class="group relative block w-full text-left bg-white rounded-lg border border-transparent hover:bg-base-200 aria-selected:border-primary aria-selected:bg-primary/10 cursor-pointer">
      ${follows(s, i) ? '<span class="@3xl:hidden absolute left-[5%] -translate-x-1/2 -top-1 h-2.5 w-0.5 bg-slate-400" aria-hidden="true"></span>' : ''}${follows(s, i + 1) ? '<span class="@3xl:hidden absolute left-[5%] -translate-x-1/2 top-[54%] bottom-0 w-0.5 bg-slate-400" aria-hidden="true"></span>' : ''}
      ${feeder(s, i) >= 0 ? `<span data-series-from ${strays(s, i) ? 'data-series-stray ' : ''}class="${strays(s, i) ? 'flex' : 'hidden @3xl:flex'} items-center gap-1 pl-[7.5%] pt-2 -mb-2"><i class="ph-bold ph-arrow-elbow-down-right text-slate-600 text-sm" aria-hidden="true"></i>${stepLabel(feeder(s, i) + 1, 'text-slate-600')}${readOwn(s, r, 'ml-auto pr-2')}</span>` : ''}
      ${draw(r, r.title, 'block relative')}
    </button>`).join('');

  // The steps across the top. A line over the cards runs from a step to one
  // further on that reads its output, and names it.
  const waitHtml = (w, small) => `<span ${w.back ? 'data-series-back ' : ''}class="whitespace-nowrap inline-flex items-center gap-1 rounded-full ${small ? 'px-1.5 @[90rem]:px-2 text-xs @[90rem]:text-sm leading-5 @[90rem]:leading-6' : 'px-2 text-sm leading-6'} ${w.slow ? 'bg-amber-100 text-amber-800 border border-amber-600' : w.back ? 'bg-teal-50 text-teal-700 border border-teal-600' : 'bg-slate-100'}"><i class="${small && !w.back ? 'hidden @[90rem]:inline-block ' : ''}ph ${/^ph-[a-z0-9-]+$/.test(w.icon || '') ? w.icon : w.slow ? 'ph-hourglass-medium' : 'ph-clock'}" aria-hidden="true"></i>${esc(w.label)}</span>`;
  // Where two of these lines run over one another, the longer stands higher; the
  // lines from one step share a height, the shortest drawn last so its words show.
  const crossed = (s, i) => new Set(s.overview.rows.map((r, k) => k < i && strays(s, k) && k > feeder(s, i) ? feeder(s, k) : -1).filter(f => f >= 0 && f !== feeder(s, i))).size;
  // Where a row's flow names its output in words, a narrow card shows the words
  // in the flow's place.
  const acrossHtml = s => { const n = s.overview.rows.length, worded = s.overview.rows.some(r => r.flow?.out), at = i => (i + .5) / n * 100; return s.overview.rows.map((r, i) => `<button type="button" role="option" aria-selected="false" data-series-deck="${esc(r.deck)}"
      class="relative text-left bg-white rounded-xl border-2 border-base-300 hover:border-primary/50 hover:bg-base-200 aria-selected:border-primary aria-selected:bg-primary/10 cursor-pointer px-2 ${worded ? '@[90rem]:px-3' : '@[75rem]:px-3'} py-2 min-w-0 flex flex-col justify-between gap-1.5 text-slate-700">
      <span class="flex gap-1.5 @[75rem]:gap-2.5 items-start">${badge(i + 1, 'size-5 text-xs @[75rem]:size-6 @[75rem]:text-sm')}<span class="font-semibold tracking-tight text-sm @[75rem]:text-base @[120rem]:text-lg leading-5 @[75rem]:leading-6">${esc(r.title)}</span></span>
      ${r.flow?.out ? `<span class="@[90rem]:hidden text-sm font-semibold text-primary leading-tight">${esc(r.flow.out)}</span>` : ''}
      <span class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">${r.flow ? `<svg viewBox="0 0 ${+r.flow.w} ${+r.flow.h}" class="block ${worded ? (r.flow.out ? 'hidden @[90rem]:block ' : '') + 'shrink-0 h-6 w-auto max-w-full' : 'min-w-0 w-full max-w-56 h-auto'} overflow-visible" role="img" aria-label="${esc(r.title)}">${r.flow.svg}</svg>` : ''}${r.waits?.length ? `<span class="basis-full flex flex-wrap items-center gap-1">${r.waits.map(w => waitHtml(w, worded)).join('')}${readOwn(s, r, 'ml-auto')}</span>` : ''}</span>
      ${follows(s, i + 1) ? '<i class="ph-bold ph-arrow-right absolute top-1/2 -right-[1.5rem] -translate-y-1/2 text-lg text-slate-500" aria-hidden="true"></i>' : ''}
    </button>`).join('') + s.overview.rows.map((r, i) => [r, i]).reverse().map(([r, i]) => strays(s, i) ? `<span data-series-from data-series-stray class="pointer-events-none absolute border-2 border-b-0 border-primary rounded-t-lg" style="top:${22 - 12 * (crossed(s, i) + 1)}px;height:${12 * (crossed(s, i) + 1)}px;left:${at(feeder(s, i))}%;right:${100 - at(i)}%"><i class="ph-fill ph-caret-down absolute -right-2 -bottom-0.5 text-sm text-primary" aria-hidden="true"></i><span class="absolute right-8 -top-3 bg-base-100 px-2">${stepLabel(feeder(s, i) + 1)}</span></span>` : '').join(''); };

  const find = (s, id) => {
    for (const deck of adopt(s).decks) {
      if (deck.key === id) return { deck, i: 0 };
      const i = deck.cards.findIndex(c => c.id === id);
      if (i >= 0) return { deck, i };
    }
    return null;
  };
  const nextOf = (s, deck) => s.decks[s.decks.indexOf(deck) + 1] || null;

  const titleHtml = c => `<div class="flex items-start gap-2 min-h-7">
        ${partMark({ ...c, n: 0 }, 'size-7')}
        <h3 class="min-w-0 grow font-semibold text-lg @min-[900px]:text-2xl leading-7">${esc(c.title)}</h3>${madeUpHtml(c)}
        ${c.when ? `<span class="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-sm"><i class="ph ph-clock" aria-hidden="true"></i>${esc(c.when)}</span>` : ''}
      </div>`;
  const faultHtml = c => c.fault ? `<a href="${esc(c.fault.href)}" target="_blank" rel="noopener" data-series-fault class="self-start inline-flex items-center gap-1.5 min-h-8 rounded-full border border-amber-600 bg-amber-100 text-amber-800 hover:bg-amber-200 px-3 text-sm"><i class="ph ph-seal-question text-base" aria-hidden="true"></i>${esc(c.fault.label)}<i class="ph ph-arrow-square-out" aria-hidden="true"></i></a>` : '';
  // o.bare leaves the title to the panel's head, which shows it under the tabs.
  const cardHtml = (s, deck, i, o = {}) => {
    const c = deck.cards[i], next = o.next && i === deck.cards.length - 1 && nextOf(s, deck);
    // `below` puts the link under the drawing, beside a line that ends it.
    const fault = faultHtml(c);
    return `<div class="mx-auto w-full max-w-md ${o.stage ? '@min-[900px]:max-w-none @min-[900px]:w-(--part)' : ''} flex flex-col gap-3 text-slate-700" data-diagram="session-series-part" data-series-card="${esc(c.id)}">
      ${o.bare ? '' : titleHtml(c)}
      ${c.fault?.below ? '' : fault}
      ${c.told ? window.Told.html(c.told, { data: o.data }) : draw(c, c.title)}
      ${c.fault?.below ? fault : ''}
      ${next ? `<button type="button" data-series-next="${esc(next.key)}" class="btn btn-outline h-auto min-h-11 py-2 justify-between text-left font-normal mt-2 ${o.stage ? '@min-[900px]:hidden' : ''}"><span>Next: ${esc(next.title)}</span><i class="ph ph-arrow-right text-lg shrink-0" aria-hidden="true"></i></button>` : ''}
    </div>`;
  };
  // One part in the takeover. In a wide pane it is drawn as large as the pane's
  // height allows, and the parts before and after it stand at its sides, each
  // a button that goes there. The slide is the size container these measure.
  const notesHtml = c => c.notes?.length ? `<dl data-series-notes class="mx-auto w-full max-w-md @min-[900px]:mx-0 @min-[900px]:w-[min(30rem,30cqw)] @min-[900px]:max-w-none pt-4 @min-[900px]:pt-1 flex flex-col gap-3 text-slate-700 text-base @min-[900px]:text-lg">${c.notes.map(n => `<div><dt class="font-semibold">${esc(n.head)}</dt><dd class="leading-snug text-slate-600 wrap-anywhere">${esc(n.text)}</dd></div>`).join('')}</dl>` : '';
  const stageHtml = (s, deck, i, o = {}) => {
    const c = deck.cards[i], next = i === deck.cards.length - 1 && nextOf(s, deck);
    // A part of text takes the slide, with nothing at its sides; a long text
    // runs on in a second column.
    if (c.told) return `<div class="mx-auto w-full @min-[900px]:w-[90cqw] @min-[1200px]:[&_[data-told-words]]:columns-2 [&_[data-told-words]]:gap-10">${titleHtml(c)}<div class="pt-3">${window.Told.html(c.told, { data: o.data })}</div></div>`;
    const side = (k, cls) => { const x = deck.cards[k]; return x && !x.told ? `<button type="button" data-series-go="${k}" aria-label="${esc(x.title)}" style="--side:min(100%,calc(var(--part) * .8),calc((60cqh - 3rem) * ${358 / x.h}))"
        class="hidden @min-[900px]:flex w-(--side) ${cls} flex-col gap-2.5 text-left text-slate-700 opacity-50 hover:opacity-100 focus-visible:opacity-100 cursor-pointer transition-opacity">
        <span class="flex items-start gap-2">${partMark(x, 'size-7')}<span class="font-semibold text-lg leading-7">${esc(x.title)}</span></span>${draw(x, x.title)}</button>` : ''; };
    const after = next ? `<button type="button" data-series-next="${esc(next.key)}" class="btn btn-outline hidden @min-[900px]:flex h-auto min-h-14 py-3 justify-self-start gap-3 text-left text-lg font-normal"><span>Next: ${esc(next.title)}</span><i class="ph ph-arrow-right shrink-0" aria-hidden="true"></i></button>` : side(i + 1, 'justify-self-start');
    return `<div style="--part:max(24rem,min(1250px,${c.notes?.length ? 34 : 54}cqw,calc((100cqh - ${c.fault ? 6.5 : 3.5}rem) * ${358 / c.h})))" class="@min-[900px]:grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-[3cqw] items-start">
      ${side(i - 1, 'justify-self-end') || '<span class="hidden @min-[900px]:block"></span>'}${c.notes?.length ? `<div class="@min-[900px]:flex gap-[3cqw]">${cardHtml(s, deck, i, { next: true, stage: true })}${notesHtml(c)}</div>` : cardHtml(s, deck, i, { next: true, stage: true })}${after || ''}</div>`;
  };
  // A part's number, or its icon where it has none: square, since the steps'
  // numbers are round.
  const partMark = (c, size) => `<span class="shrink-0 rounded-md bg-slate-200 text-slate-800 font-semibold grid place-items-center ${size}">${c.n ? esc(c.n) : `<i class="ph ${/^ph-[a-z0-9-]+$/.test(c.icon || '') ? c.icon : 'ph-dot'} text-lg" aria-hidden="true"></i>`}</span>`;

  // The head over the strip: the part's icon and name, and a dot for each part
  // of its step, as the takeover's pager draws them. The strip runs on through
  // every step, and the list marks the step on show.
  const headHtml = (s, deck, i) => {
    const c = deck.cards[i], n = deck.cards.length;
    return `<div class="w-full min-w-0 flex flex-col gap-1.5 pt-1 pb-0.5">
      <div class="flex items-start gap-2 min-w-0 pr-1 text-slate-700">${partMark({ ...c, n: 0 }, 'size-7')}
        <h3 class="min-w-0 grow font-semibold text-lg leading-7">${esc(c.title)}</h3>${madeUpHtml(c)}
        ${c.when ? `<span class="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-sm"><i class="ph ph-clock" aria-hidden="true"></i>${esc(c.when)}</span>` : ''}
        <button type="button" data-swipe-cards class="btn btn-ghost btn-sm btn-square -my-0.5 shrink-0" aria-label="Open full screen" data-title-tip="Open full screen"><i class="ph ${window.swipeDeck?.entry?.icon || 'ph-arrows-out'} text-lg" aria-hidden="true"></i></button></div>
      <div data-series-dots role="img" aria-label="Part ${i + 1} of ${n}" class="flex items-center justify-center gap-2 pr-1.5">${deck.cards.map((_, k) => `<span class="h-1.5 rounded-full ${k === i ? 'w-7 bg-primary' : 'w-1.5 bg-base-content/20'}"></span>`).join('')}</div>
    </div>`;
  };

  // ── The wide form ────────────────────────────────────────────────────────
  // Tries every way of breaking the parts, in order, into columns. A column is
  // as wide as fills the height H, within lo to hi of a drawing's own size, and
  // the widest give way first when they pass W together. It keeps the break
  // that covers the most of the pane or, when none fits, the one that scrolls
  // least. o.head(i, first) is the height that stands above part i, o.over(i, w)
  // the height of its title and link at width w, and o.zone(i) its heading.
  // o.equal gives each part a column of one width, where W has room for it.
  const PARTS = 22;
  const columns = (cards, W, H, { lo = .86, hi = 1.6, gap = 28, head = () => 0, over = () => 0, zone = () => '', equal = false } = {}) => {
    const n = cards.length, even = Math.floor(Math.min((W - gap * (n - 1)) / n, 358 * hi));
    const tall = (col, w) => col.reduce((y, i, k) => y + (k ? PARTS : 0) + head(i, !k) + over(i, w) + cards[i].h * w / 358, 0);
    if (equal && n > 1 && even >= 358 * lo) {
      const cols = cards.map((c, i) => [i]), hs = cols.map(c => tall(c, even));
      return { cols, ws: cols.map(() => even), hs, high: Math.max(...hs) };
    }
    let best = null, least = null;
    for (let m = 0; m < 1 << (n - 1); m++) {
      const cols = [[0]];
      for (let i = 1; i < n; i++) (m >> (i - 1)) & 1 ? cols.push([i]) : cols.at(-1).push(i);
      const room = W - gap * (cols.length - 1);
      if (cols.length > 1 && room < cols.length * 358 * lo) continue;
      const want = cols.map(c => { let w = 358 * hi; while (w > 358 * lo && tall(c, w) > H) w -= 3; return w; });
      let cap = Math.max(...want); const sum = () => want.reduce((a, w) => a + Math.min(w, cap), 0);
      while (sum() > room) cap -= 2;
      const ws = want.map(w => Math.floor(Math.min(w, cap))), hs = cols.map((c, i) => tall(c, ws[i])), high = Math.max(...hs);
      // A heading that starts at a column's foot and runs on to the next.
      const cut = cols.filter((c, k) => { const p = cols[k - 1]; return k && zone(c[0]) === zone(p.at(-1)) && zone(p.at(-1)) !== zone(p[0]); }).length;
      if (high <= H + 1) {
        const score = hs.reduce((a, h, i) => a + h * ws[i], 0) / (W * H) - .12 * cut - .5 * (Math.max(...ws) - Math.min(...ws)) / 358
          - .25 * hs.reduce((a, h) => a + ((high - h) / H) ** 2, 0) - .6 * (room - ws.reduce((a, w) => a + w, 0)) / W;
        if (!best || score > best.score) best = { cols, ws, hs, high, score };
      } else {
        const w = Math.floor(Math.min(room / cols.length, 358 * hi)), h2 = cols.map(c => tall(c, w)), top = Math.max(...h2), score = -top - 40 * cut - .2 * (top - Math.min(...h2));
        if (!least || score > least.score) least = { cols, ws: cols.map(() => w), hs: h2, high: top, score };
      }
    }
    return best || least;
  };

  // One step's parts under their headings, drawn into el. A part whose title is
  // its heading's own shows the heading alone.
  const wholeInto = (root, s, deck, data) => {
    // The part of text stands in a column at the right, the pane's height.
    const words = deck.cards.find(c => c.told);
    root.innerHTML = `<div class="flex items-start gap-9 h-full"><div data-series-drawn class="grow min-w-0 h-full"></div>${words ? `<section data-series-card="${esc(words.id)}" data-diagram="session-series-part" aria-label="${esc(words.title)}" class="shrink-0 w-[clamp(20rem,24%,38rem)] h-full flex flex-col outline-[var(--color-primary)] outline-offset-4 rounded-md">
      <h3 class="shrink-0 h-9 mb-3 border-b-2 border-slate-800 flex items-center gap-2 whitespace-nowrap text-lg @[100rem]:text-xl @[120rem]:text-2xl font-semibold text-slate-900"><i class="ph ${esc(words.icon)} text-xl" aria-hidden="true"></i>${esc(words.title)}</h3>
      <div data-series-words class="grow min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] pr-2">${window.Told.html(words.told, { data })}</div></section>` : ''}</div>`;
    const el = root.querySelector('[data-series-drawn]');
    const zones = s.zones?.length ? s.zones : [{ key: '', icon: 'ph-list-numbers', title: deck.title }];
    const rank = c => Math.max(0, zones.findIndex(z => z.key === c.zone));
    const cards = deck.cards.filter(c => !c.told).sort((a, b) => rank(a) - rank(b));
    const zone = i => rank(cards[i]), starts = i => !i || zone(i) !== zone(i - 1), named = c => c.title !== zones[rank(c)].title;
    const equal = s.decks.every(d => { const z = d.cards.filter(c => !c.told).map(rank); return new Set(z).size === z.length; });
    // A title grows with its drawing, so it stays the larger of the two.
    const big = w => w >= 358 * 1.25;
    const lines = (c, w) => Math.ceil(c.title.length * (big(w) ? 10.4 : 8.4) / (w - 30 - (c.when ? c.when.length * 7 + 40 : 0) - (c.made_up ? 90 : 0)));
    const over = (i, w) => { const c = cards[i]; return (named(c) ? (big(w) ? 28 : 24) * lines(c, w) + 10 : 0) + (c.fault ? 40 : 0); };
    const W = el.clientWidth;
    const paint = H => {
      const a = columns(cards, W, H, { zone, over, equal, head: (i, first) => first ? 48 : starts(i) ? 54 : 0 });
      const slack = a.cols.length > 1 ? Math.floor((W - a.ws.reduce((x, w) => x + w, 0)) / (a.cols.length - 1)) : 0;
      const line = 'relative h-9 mb-3 border-b-2 border-slate-800';
      const part = (c, w) => `<section data-series-card="${esc(c.id)}" data-diagram="session-series-part" tabindex="0" aria-label="${esc(c.title)}: open full screen" class="group relative flex flex-col rounded-md cursor-zoom-in hover:bg-base-200 focus-visible:bg-base-200 outline-[var(--color-primary)] outline-offset-4 text-slate-700">
        ${named(c) ? `<div class="flex items-start gap-2 mb-2.5 ${big(w) ? 'text-xl leading-7' : 'text-base leading-6'}"><i class="ph ${/^ph-[a-z0-9-]+$/.test(c.icon || '') ? c.icon : 'ph-dot'} text-xl leading-[inherit] text-slate-500" aria-hidden="true"></i><h4 class="min-w-0 grow font-semibold">${esc(c.title)}</h4>${madeUpHtml(c)}${c.when ? `<span class="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 text-sm leading-6"><i class="ph ph-clock" aria-hidden="true"></i>${esc(c.when)}</span>` : ''}</div>` : ''}
        ${c.fault && !c.fault.below ? `<div class="flex mb-2">${faultHtml(c)}</div>` : ''}${draw(c, c.title)}${c.fault?.below ? `<div class="flex mt-2">${faultHtml(c)}</div>` : ''}<i class="ph ph-arrows-out absolute right-1 bottom-1 rounded-md bg-white p-1 text-lg text-primary shadow opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true"></i></section>`;
      el.innerHTML = `<div class="flex ${a.cols.length > 1 ? 'justify-between' : 'justify-center'}">${a.cols.map((col, k) => {
        // Height left over in a column goes between its parts, up to 48 px each.
        const extra = Math.min(48, Math.max(0, Math.max(a.high, H) - a.hs[k]) / Math.max(1, col.length - 1));
        return `<div style="width:${a.ws[k]}px" class="shrink-0">${col.map((i, j) => {
          // A heading over the whole of the column before runs its line on;
          // one that starts partway down it is named again.
          const on = !j && k && zone(a.cols[k - 1][0]) === zone(i), z = zones[zone(i)];
          const top = on ? `<div class="${line}"><span style="width:${slack + 1}px" class="absolute right-full -bottom-0.5 border-b-2 border-slate-800"></span></div>`
            : !j || starts(i) ? `<h3 class="${line} flex items-center gap-2 whitespace-nowrap text-lg @[100rem]:text-xl @[120rem]:text-2xl font-semibold text-slate-900 ${j ? 'mt-7' : ''}"><i class="ph ${esc(z.icon)} text-xl" aria-hidden="true"></i>${esc(z.title)}</h3>` : '';
          return `<div style="${j ? `margin-top:${Math.floor(extra)}px` : ''}">${top}<div class="${j && !starts(i) ? 'pt-5.5' : ''}">${part(cards[i], a.ws[k])}</div></div>`;
        }).join('')}</div>`;
      }).join('')}</div>`;
      return a.high <= H + 1;
    };
    // A title's lines are estimated, so a fit is checked once drawn.
    let H = root.clientHeight - 12;
    for (let k = 0; k < 4 && paint(H); k++) { const past = root.scrollHeight - root.clientHeight; if (past <= 0) break; H -= past + 2; }
  };

  const attach = (root, s, o = {}) => {
    adopt(s);
    let cur = find(s, o.sel) || { deck: s.decks[0], i: 0 }, shown = null, whole = null;
    root.innerHTML = `<div data-diagram="session-series" class="h-full min-w-0 min-h-0 flex flex-col gap-2"><div class="flex items-center gap-1.5 min-w-0 ${o.among ? 'max-sm:flex-wrap' : ''}">
        ${o.among ? `<div role="radiogroup" aria-label="Process" class="shrink-0 max-sm:w-full flex rounded-lg bg-base-200 p-0.5 mr-2 max-sm:mr-0">${o.among.labels.map((l, i) => `<button type="button" role="radio" data-series-among="${i}" aria-checked="${i === o.among.on}" class="max-sm:grow rounded-md px-3 h-8 text-sm font-medium cursor-pointer text-base-content/70 hover:text-base-content aria-checked:bg-white aria-checked:text-primary aria-checked:shadow-sm">${esc(l)}</button>`).join('')}</div>` : ''}
        <h3 class="min-w-0 ${o.among ? 'max-sm:text-sm max-sm:basis-1/2 max-sm:grow' : ''} truncate font-semibold text-base tracking-tight leading-tight">${esc(s.overview.title)}</h3>
        ${proposedHtml(s)}<span data-series-read class="${proposed(s) ? 'hidden @3xl:inline ' : ''}shrink-0 text-xs text-base-content/60 whitespace-nowrap"></span>
        <span class="grow ${o.among ? 'max-sm:hidden' : ''}"></span><button type="button" data-swipe-cards data-series-full hidden class="btn btn-ghost btn-sm px-1.5 font-normal text-base-content/70" aria-label="Open full screen"><i class="ph ph-arrows-out text-lg" aria-hidden="true"></i>Full screen</button>
        ${o.action ? `<button type="button" data-series-action class="btn btn-ghost btn-sm px-0.5 @3xl:px-1.5 font-normal text-base-content/70" aria-label="${esc(o.action.title)}" data-title-tip="${esc(o.action.title)}"><i class="ph ${esc(o.action.icon)} text-lg" aria-hidden="true"></i><span class="hidden @3xl:inline">${esc(o.action.title)}</span></button>` : ''}
      </div>
      <div role="listbox" aria-label="${esc(s.overview.title)}" data-series-list></div>
      <div class="relative grow shrink-0 basis-56 min-h-0"><div data-series-panel class="h-full"></div><div data-series-whole hidden tabindex="-1" class="h-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] px-2 pb-2 outline-none"></div>
        <div data-series-more hidden class="absolute inset-x-px bottom-px h-14 rounded-b-lg bg-linear-to-t from-white via-white/80 to-transparent flex items-end justify-center pointer-events-none">
          <button type="button" class="btn btn-xs rounded-full bg-white mb-1.5 shadow pointer-events-auto" aria-label="Scroll down"><i class="ph-bold ph-arrow-down" aria-hidden="true"></i></button></div></div></div>`;
    const list = root.querySelector('[data-series-list]'), panel = root.querySelector('[data-series-panel]'), flow = root.querySelector('[data-series-whole]');
    const id = () => cur.deck.cards[cur.i].id;
    const mark = () => { root.querySelector('[data-series-read]').textContent = 'as of ' + day(cur.deck.read || s.read); for (const b of list.querySelectorAll('[data-series-deck]')) b.setAttribute('aria-selected', String(b.dataset.seriesDeck === cur.deck.key)); if (!whole) keep(); };
    // The marked step stays in the list's view, clear of the fade at its foot.
    const keep = () => {
      window.linkedSwiper.mark?.(list, 'series-deck', cur.deck.key);
      const row = list.querySelector('[aria-selected="true"]'), past = row ? row.getBoundingClientRect().bottom + 24 - list.getBoundingClientRect().bottom : 0;
      if (past > 0) list.scrollTop += past;
    };
    const wide = () => root.clientWidth >= WHOLE;
    const strip = window.linkedSwiper.attach({
      detail: panel, noun: 'part', width: () => root.clientWidth,
      ids: () => s.decks.flatMap(d => d.cards.map(c => c.id)), sel: id,
      head: () => headHtml(s, cur.deck, cur.i),
      body: x => { const at = find(s, x); return cardHtml(s, at.deck, at.i, { bare: true, data: o.data }); },
      onPick: (x, via) => { cur = find(s, x); mark(); setTimeout(cue, 120); if (via !== 'show') o.onPick?.(id()); },
      deck: () => full(),
    });
    // The wide form of the selected step. A part an address or the takeover
    // names is outlined; a step's first part stands for the step.
    let drawn = '';
    const drawWhole = () => {
      const key = [cur.deck.key, flow.clientWidth, flow.clientHeight].join();
      if (key !== drawn) { drawn = key; wholeInto(flow, s, cur.deck, o.data); flow.scrollTop = 0; }
      for (const el of flow.querySelectorAll('[data-series-card]')) {
        const on = cur.i > 0 && el.dataset.seriesCard === id();
        el.classList.toggle('outline-2', on);
        if (on) el.scrollIntoView({ block: 'nearest' });
      }
      cue();
    };
    // The panel's foot fades, with a button down, while the shown part runs on
    // below it.
    const more = root.querySelector('[data-series-more]');
    const scroller = () => {
      if (whole) return flow.scrollHeight > flow.clientHeight + 4 ? flow : null;
      for (let el = [...panel.querySelectorAll('[data-series-card]')].find(x => x.dataset.seriesCard === id()); el && el !== panel; el = el.parentElement)
        if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
      return null;
    };
    // The list's foot fades the same way while a step stands below it.
    const cue = () => requestAnimationFrame(() => { list.classList.toggle('mask-b-from-[calc(100%-1.5rem)]', !whole && list.scrollTop + list.clientHeight < list.scrollHeight - 12); const el = scroller(); more.hidden = !el || el.scrollTop + el.clientHeight > el.scrollHeight - 12; });
    more.querySelector('button').addEventListener('click', () => { const el = scroller(); el?.scrollBy({ top: el.clientHeight * .7, behavior: 'smooth' }); });
    panel.addEventListener('scroll', cue, true);
    list.addEventListener('scroll', cue);
    flow.addEventListener('scroll', cue);
    const go = (to, via) => {
      const hit = find(s, to);
      if (!hit) return;
      cur = hit;
      if (whole) { mark(); drawWhole(); if (via !== 'show') o.onPick?.(id()); } else strip.pick(id(), via);
    };
    // Closing the takeover leaves its last part selected. The Back that closes
    // it also restores the address it opened from, so the part is set again
    // once that has run.
    const full = () => {
      let last = id();
      shown ||= open(s, last, { data: o.data, onSlide: x => { last = x; if (x !== id()) go(x, 'deck'); }, onClose: () => { shown = null; setTimeout(() => { if (root.isConnected) go(last, 'deck'); }, 60); } });
    };
    // A click on a part of the wide form, or Enter on it, opens that part.
    const zoom = x => { if (x !== id()) go(x, 'list'); full(); };
    const click = e => {
      const hit = q => e.target.closest?.(q);
      if (hit('[data-series-action]')) return void o.action.onClick();
      if (hit('[data-series-full]')) return void full();
      const other = hit('[data-series-among]')?.dataset.seriesAmong;
      if (other) return void (+other !== o.among.on && o.among.onPick(+other, cur.i > 0 ? cur.deck.cards[cur.i].zone : ''));
      const row = hit('[data-series-deck]')?.dataset.seriesDeck;
      const card = flow.contains(e.target) && !hit('a, [data-told]') && hit('[data-series-card]')?.dataset.seriesCard;
      if (card) return void zoom(card);
      if (row) go(row, 'list');
    };
    const key = e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], row = e.target.closest?.('[data-series-deck]');
      const card = e.target.matches?.('[data-series-whole] [data-series-card]') && e.target.dataset.seriesCard;
      if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return void zoom(card); }
      if (!d || !row) return;
      const all = s.decks.map(x => x.key), to = all[all.indexOf(cur.deck.key) + d];
      e.preventDefault(); e.stopPropagation();
      if (!to) return;
      go(to, 'list');
      list.querySelector('[aria-selected="true"]')?.focus();
    };
    root.addEventListener('click', click);
    root.addEventListener('keydown', key);
    const fullBtn = root.querySelector('[data-series-full]');
    const form = w => {
      whole = w;
      list.className = 'relative grid ' + (w ? 'shrink-0 grid-flow-col auto-cols-fr pt-6 ' + (s.overview.rows.length > 6 ? 'gap-2 @[90rem]:gap-5' : 'gap-7') : 'min-h-44 overflow-y-auto overscroll-contain grid-cols-1 @3xl:grid-cols-2 @3xl:gap-1.5');
      list.innerHTML = listHtml(s, w);
      panel.hidden = w; flow.hidden = !w; fullBtn.hidden = !w; drawn = '';
      mark();
      if (!w) strip.mount();
    };
    const fit = () => { setTimeout(cue, 120); const w = wide(); if (root.clientWidth && w !== whole) form(w); if (whole) drawWhole(); else keep(); };
    const seen = window.ResizeObserver && new ResizeObserver(fit);
    seen?.observe(root);
    fit(); if (whole === null) form(false);
    return { show: to => { if (to !== id()) go(to, 'show'); }, fit, destroy() { seen?.disconnect(); shown?.close(); strip.destroy(); root.removeEventListener('click', click); root.removeEventListener('keydown', key); root.replaceChildren(); } };
  };

  const open = (s, id, o = {}) => {
    adopt(s);
    const hit = find(s, id);
    if (!hit || !window.swipeDeck) return null;
    // `live` names the deck on screen: a deck it replaced reports nothing.
    let deck = hit.deck, handle = null, live = null;
    const chips = () => {
      const el = document.createElement('div');
      el.className = 'flex flex-wrap gap-1.5 text-sm text-slate-600';
      el.innerHTML = `<h2 class="w-full lg:w-auto lg:mr-2 font-semibold text-base text-slate-700">${esc(deck.title)}</h2>` + (proposed(s) ? tag('ph-flask', esc(s.pieces.says), 'data-series-proposed') : '') + [`step ${s.decks.indexOf(deck) + 1} of ${s.decks.length}`, ...(deck.chips || []), 'as of ' + day(deck.read || s.read)].map(t => `<span class="rounded-full bg-slate-100 px-2.5 py-0.5">${esc(t)}</span>`).join('');
      return el;
    };
    const show = (d, i, replace) => {
      deck = d;
      const mine = live = {};
      const own = handle = window.swipeDeck.open({
        count: d.cards.length, start: i, title: s.overview.title, part: 'part', icon: 'ph-list-numbers', subheader: chips(), replace,
        innerClass: 'mx-auto', slideClass: '[container-type:size]',
        index: k => ({ title: (d.cards[k].n ? d.cards[k].n + '. ' : '') + d.cards[k].title }),
        render: (k, el) => {
          el.innerHTML = stageHtml(s, d, k, o);
          for (const b of el.querySelectorAll('[data-series-go]')) b.addEventListener('click', () => own.deck.go(+b.dataset.seriesGo));
          for (const b of el.querySelectorAll('[data-series-next]')) b.addEventListener('click', e => {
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

  window.DiagramSeries = { usable, listHtml, columns, find, cardHtml, attach, open };
})();
