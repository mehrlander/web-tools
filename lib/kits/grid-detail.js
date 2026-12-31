// grid-detail.js: a Tabulator table with a detail pane, which shows the
// selected row's record. The list is the table, and the cards are
// kits/linked-swiper.js's strip, one per row the filters leave, in the order
// the sort gives. A tap or an arrow key in the table moves the strip, and a
// swipe or a step in the strip moves the selection in the table.
//
// Loaded via gh.load after kits/swipe-deck.js, kits/record-deck.js (the card)
// and kits/linked-swiper.js (the strip).
//
//   gridDetail.attach(table, pane, { title, noun, at, titleField, describe })
//     -> { go(i), at(), count(), refresh(), destroy() }
//     table   the Tabulator table; it may still be building
//     pane    the element the head row and the cards fill; the host gives it
//             a height
//     title   the heading of the full-screen deck the head row's button opens
//     noun    one row, singular ('row')
//     at      { col, row }: open on the first row whose `col` equals `row`
//
// The strip holds SPAN rows either side of the selection, not the whole table:
// kits/swipe-deck.js adds an element per card when it builds a strip, whatever
// the row count. A move that comes near the end of the span builds the next.
(() => {
  const SPAN = 60, EDGE = 5;

  function attach(table, pane, o = {}) {
    const noun = o.noun || 'row';
    let comps = [], rows = [], plan = null, i = 0, from = 0, to = 0, strip = null, timer = 0, gone = false;

    const span = () => { from = Math.max(0, i - SPAN); to = Math.min(rows.length, i + SPAN + 1); };
    // `quiet` leaves the table's scroll where it is.
    const mark = (quiet) => {
      const row = comps[i];
      try {
        table.deselectRow();
        if (!row) return;
        row.select();
        if (!quiet) Promise.resolve(table.scrollToRow(row, 'nearest', false)).catch(() => {});
      } catch { /* a table destroyed under the pane */ }
    };
    // Once the strip is at rest: building it under a swipe would stop the swipe.
    const reach = () => {
      clearTimeout(timer);
      if ((i - from < EDGE && from > 0) || (to - i <= EDGE && to < rows.length))
        timer = setTimeout(() => { if (!gone) { span(); strip.mount(); } }, 400);
    };

    function go(j, { quiet } = {}) {
      if (gone || !strip || !rows.length) return;
      i = Math.max(0, Math.min(rows.length - 1, j));
      if (i >= from && i < to) { strip.show(i); reach(); } else { span(); strip.mount(); }
      mark(quiet);
    }

    // The rows as the table now shows them. The row that was open stays open
    // while the filters leave it; otherwise the first one opens.
    function refresh() {
      if (gone) return;
      const was = rows[i];
      const read = window.recordDeck.gridRecords(table);
      ({ comps, rows } = read);
      plan = window.recordDeck.plan(rows, read.columns, { layout: window.__rl ?? 'C', ...o });
      i = Math.max(0, rows.indexOf(was));
      span();
      if (strip) strip.mount(); else strip = window.linkedSwiper.attach({
        detail: pane, frame: false, slim: true, noun, keepDrawn: false,
        width: () => pane.clientWidth,
        ids: () => Array.from({ length: to - from }, (_, k) => from + k),
        sel: () => i,
        body: (id, el) => { window.recordDeck.card(el, rows[id], id, plan, { headline: false }); },
        name: (id) => ({ title: plan.name(rows[id], id), count: { i: id, n: rows.length } }),
        empty: `<p class="text-sm text-base-content/70">No ${window.esc(noun)}s match.</p>`,
        onPick: (id) => { i = id; mark(); reach(); },
        deck: () => window.recordDeck.fromGrid(table, { title: o.title, describe: o.describe, startRow: rows[i], onClose: (j) => go(j) }),
      });
    }
    let due = 0;
    const later = () => { clearTimeout(due); due = setTimeout(() => { if (!gone && strip) { refresh(); mark(); } }, 0); };

    function start() {
      if (gone || strip) return;
      refresh();
      const want = o.at && o.at.col && o.at.row != null ? rows.findIndex(r => String(r?.[o.at.col] ?? '') === String(o.at.row)) : -1;
      if (want > 0) go(want, { quiet: true }); else mark(true);
    }

    const onRow = (e, row) => {
      if (e.target?.closest?.('a, button, input, select, textarea')) return;
      const j = rows.indexOf(row.getData());
      if (j >= 0) go(j);
    };
    const onKey = (e) => {
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!d || e.defaultPrevented || e.target.closest('input, select, textarea, .tabulator-header')) return;
      e.preventDefault();
      go(i + d);
    };
    const events = { tableBuilt: start, rowClick: onRow, dataFiltered: later, dataSorted: later, columnVisibilityChanged: later };
    for (const [k, fn] of Object.entries(events)) table.on(k, fn);
    table.element?.addEventListener('keydown', onKey);
    if (table.initialized) start();

    return {
      go, refresh, at: () => i, count: () => rows.length,
      destroy() {
        gone = true;
        clearTimeout(timer); clearTimeout(due);
        for (const [k, fn] of Object.entries(events)) { try { table.off(k, fn); } catch { /* already destroyed */ } }
        table.element?.removeEventListener('keydown', onKey);
        try { table.deselectRow(); } catch { /* already destroyed */ }
        strip?.destroy();
        pane.replaceChildren();
      },
    };
  }

  window.gridDetail = { attach };
})();
