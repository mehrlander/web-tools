// record-deck.js: a table's records, read one at a time.
//
// A grid is for SCANNING. Thirty columns wide and four hundred rows deep, it
// answers "which row" superbly and "what does this row say" not at all: on a
// phone the answer is off the right edge, and on a desktop it is a horizontal
// scroll with the identifying column long gone. This is the other half, and it
// is the same split kits/file-deck.js makes between the Files pane and the file
// deck. One record per slide, every field on screen, in the house swipe deck
// (kits/swipe-deck.js).
//
//   recordDeck.open({ rows, columns, start, title, … })  -> the deck handle
//   recordDeck.fromGrid(tabulatorTable, { … })           -> the deck handle
//
// GENERIC BY CONSTRUCTION, because the collections it has to serve have nothing
// in common but their shape. The budget-drs data explorer alone holds 100
// tables whose widths run 1, median 6, to 90 columns, so a format tuned for a
// six-column table is wrong for a third of them and a format tuned for ninety
// is absurd for the rest. What survives that range is a field list that gets
// out of the way: no fixed column count, no truncation, and the one dimension
// that actually varies (how many fields are empty) handled explicitly rather
// than by hoping.
//
// open() options:
//   rows       [{}], the records. Plain objects; nothing else is assumed.
//   columns    [{ field, title?, num? }], optional. Derived from the rows when
//              absent (see deriveColumns), which is what makes a bare CSV or a
//              JSON array work with no configuration at all.
//   start      index to open on, so "read from here" lands on the right record
//   titleField which field is the card's headline. Defaults to the first
//              non-numeric column, since that is nearly always the name of the
//              thing: `vendor`, `agency`, `path`, `title`.
//   titleFields the fields that can name a record, best first: each slide is
//              headed by the first one it fills. `titleField` alone is a list of one.
//   describe   (field) => string | null, an optional per-column note rendered
//              under its label. The hook exists because SOME hosts know what
//              their columns mean (budget-drs carries a column dictionary at
//              data/design/lineage/columns.csv) and most do not, and a kit that
//              REQUIRED the knowledge would be unusable everywhere else.
//   title, subtitle, icon, parent, onClose, announceEmpty
//              as swipe-deck's, with `parent` drilling one level down.
//
// WHAT IS NOT HERE, deliberately: any way of getting in. The affordance is
// swipeDeck.entry() and it belongs to the host, because only the host knows
// where its own chrome has room and whether the reader has anything to read
// yet. A surface may also add a gesture of its own (a row tap), and that stays
// the surface's call rather than a convention this kit imposes.
//
// Requires kits/swipe-deck.js. No Alpine, no gh, no Tabulator: fromGrid reads a
// Tabulator table when handed one, and the kit works identically with none.
(() => {
  const need = () => {
    if (!window.swipeDeck) throw new Error('record-deck: load kits/swipe-deck.js first');
    return window.swipeDeck;
  };
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k) el.append(k);
    return el;
  };

  // Empty is four things and they all render as nothing, so they are one thing
  // here. Zero is NOT among them: `0` in an amount column is a fact, and a
  // format that hides it would be lying about the record on exactly the rows
  // where the reader is looking for it.
  const isEmpty = (v) => v == null || (typeof v === 'string' && v.trim() === '');

  // A value as text, and the rule is that the record shows what it holds.
  // No thousands separators, no date parsing, no unit guessing: `2023` in an
  // id column must not come back as `2,023`, and a kit with no idea what a
  // column MEANS cannot tell that column from an amount. Formatting is the
  // host's job, through the columns it passes.
  const asText = (v) => {
    if (v == null) return '';
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch { return String(v); } }
    return String(v);
  };

  // Columns from the rows themselves, when the caller has none to give.
  //
  // The union of keys rather than the first row's, in first-seen order: a JSON
  // array of records is routinely ragged, and reading only row 0 silently drops
  // every field that happens to be absent from it. Sampled rather than
  // exhaustive because a 200k-row payload should not cost a full scan to open a
  // deck, and a field that appears in none of the first 500 rows is not the one
  // the reader opened this for.
  const SAMPLE = 500;
  const deriveColumns = (rows) => {
    const seen = new Map();
    for (const row of rows.slice(0, SAMPLE)) {
      if (!row || typeof row !== 'object') continue;
      for (const k of Object.keys(row)) if (!seen.has(k)) seen.set(k, { field: k, title: k, num: true });
    }
    // `num` starts true and is disproved, so a column with no non-empty value
    // in the sample stays right-aligned rather than being called text on no
    // evidence. One non-numeric value settles it.
    for (const row of rows.slice(0, SAMPLE)) {
      if (!row || typeof row !== 'object') continue;
      for (const [k, col] of seen) {
        if (!col.num) continue;
        const v = row[k];
        if (isEmpty(v)) continue;
        if (typeof v === 'number') continue;
        if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) continue;
        col.num = false;
      }
    }
    return [...seen.values()];
  };

  // The headline: which field names the thing.
  //
  // The obvious rule, "the first non-numeric column", is wrong on real tables
  // and was measured wrong on the first one it met. budget-drs's master budget
  // lines opens `biennium, stage, session_year, section, item_number,
  // item_title, …`, so every one of 100 records was headlined "2015-17" and the
  // deck's header, which follows the reader, said the same thing on every
  // swipe. The identifying column was six along.
  //
  // What separates them is not position, it is CARDINALITY: a column that says
  // the same thing on every record cannot be the record's name, and the one
  // that names the thing is the one that varies. So the pick is the non-numeric
  // column with the most distinct values in the sample, ties going leftmost,
  // which keeps the obvious answer where the obvious answer is right (a vendor
  // ledger leads with `vendor`) and skips the constant prefixes where it is not.
  //
  // Numeric columns stay out of the running whatever their cardinality, since a
  // perfectly distinct id is the one thing a reader cannot recognise a record
  // by. `titleField` overrides all of it for a host that simply knows.
  const pickTitleField = (columns, rows) => {
    const text = columns.filter(c => !c.num);
    if (!text.length) return (columns[0] || {}).field;
    let best = text[0], bestN = -1;
    for (const c of text) {
      const seen = new Set();
      for (const row of rows.slice(0, SAMPLE)) {
        const v = row?.[c.field];
        if (!isEmpty(v)) seen.add(asText(v));
      }
      if (seen.size > bestN) { best = c; bestN = seen.size; }
    }
    return best.field;
  };

  const headField = (row, fields) => fields.find(f => !isEmpty(row?.[f]));
  const headlineOf = (row, fields, i) => {
    const f = headField(row, fields);
    return f ? asText(row[f]) : `Record ${i + 1}`;
  };

  const wireCopy = (el, text) => {
    if (!text) return;
    el.classList.add('cursor-pointer');
    el.setAttribute('data-title-tip', 'Tap to copy this value');
    el.addEventListener('click', async () => {
      const ok = await window.copy.text(text);
      const flag = h('span', { class: 'ml-2 align-middle text-xs ' + (ok ? 'text-success' : 'text-error'), text: ok ? 'copied' : 'not copied' });
      el.append(flag);
      setTimeout(() => flag.remove(), 1200);
    });
  };

  // One field. Label above value on a phone, beside it from sm up.
  //
  // `break-words` and `min-w-0` on both halves are the load-bearing part, and
  // the reason is in swipe-deck's own note: a slide must be exactly one track
  // width or every index past it is wrong. A 400-character note or an unbroken
  // URL in one cell is all it takes, so nothing here may set its own width.
  const fieldRow = (col, value, describe) => {
    const text = asText(value);
    const note = describe ? describe(col.field) : null;
    const dt = h('dt', { class: 'min-w-0 break-words text-[11px] uppercase tracking-wider text-base-content/40' },
      h('span', { text: col.title ?? col.field }),
      note ? h('span', { class: 'mt-0.5 block normal-case tracking-normal text-base-content/70', text: note }) : null);
    // A web address opens, as it does in the grid; every other value copies on a tap.
    const link = /^https?:\/\/\S+$/.test(text)
      ? h('a', { class: 'link link-primary', href: text, target: '_blank', rel: 'noopener', text: text.replace(/^https?:\/\//, '') }) : null;
    const dd = h('dd', {
      // Mono and tabular for a number, but NOT right-aligned. Right alignment
      // earns its keep in a table, where a column of numbers stacks and the
      // decimal points line up; a card shows one value per field, so aligning
      // it to the far edge only pushes it away from the label it belongs to.
      // Measured at 1100px, where the gutter is around 480px wide and `606.88`
      // sat at the opposite end of the card from AMOUNT.
      class: 'min-w-0 break-words text-[15px] leading-snug '
        + (col.num ? 'font-mono tabular-nums' : ''),
      text: link ? null : text || '—',
    }, link);
    if (text && !link) wireCopy(dd, text);
    return h('div', { class: 'grid grid-cols-1 gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]' },
      dt, dd);
  };

  // A whole record.
  //
  // THE EMPTY FIELDS ARE THE WIDE CASE'S WHOLE PROBLEM. A 90-column fact table
  // is mostly blank on any given row, and printing every blank turns the one
  // format that was supposed to make a wide record readable into ninety lines
  // of nothing. Hiding them silently is the other failure: the reader cannot
  // tell a field that is empty from a field the format dropped. So their names
  // close the slide in one run of text.
  // `headline: false` is for a host whose own head row names the record: the
  // naming field is then a row among the others, since that head may cut it short.
  const renderRecord = (slide, row, i, o, { headline = true } = {}) => {
    const columns = o.columns;
    const filled = [], empty = [], named = headline ? headField(row, o.titleFields) : null;
    // The field in the headline is not said again: its name and note stand by it.
    for (const c of columns) {
      if (c.field === named) continue;
      (isEmpty(row?.[c.field]) ? empty : filled).push(c);
    }

    const note = named && o.describe ? o.describe(named) : null;
    const list = h('dl', { class: '' },
      ...filled.map(c => fieldRow(c, row?.[c.field], o.describe)));

    const head = !headline ? null : h('div', { class: 'pb-3' },
      named
        ? h('p', { class: 'text-[11px] uppercase tracking-wider text-base-content/60', text: columns.find(c => c.field === named)?.title }) : null,
      h('h2', { class: 'break-words text-lg font-semibold leading-snug',
                text: headlineOf(row, o.titleFields, i) }),
      note ? h('p', { class: 'mt-0.5 text-[11px] text-base-content/70', text: note }) : null);

    slide.replaceChildren(...[head, list].filter(Boolean));

    if (!empty.length) return;
    slide.append(h('p', { class: 'mt-3 break-words text-sm text-base-content/70',
      text: 'Empty: ' + empty.map(c => c.title || c.field).join(', ') }));
  };

  // What every card of one table shares: its columns, the fields that name a
  // record, and name(row, i), the name itself.
  function plan(rows, given, o = {}) {
    const columns = (given && given.length ? given : deriveColumns(rows))
      .map(c => ({ field: c.field, title: c.title ?? c.field, num: !!c.num }));
    const titleFields = o.titleFields?.length ? o.titleFields : [o.titleField || pickTitleField(columns, rows)];
    return { columns, titleFields, describe: o.describe, name: (row, i) => headlineOf(row, titleFields, i) };
  }

  function open(o = {}) {
    const sd = need();
    const rows = Array.isArray(o.rows) ? o.rows : [];
    if (!rows.length) return null;
    const opts = plan(rows, o.columns, o), columns = opts.columns;
    const start = Math.max(0, Math.min(o.start || 0, rows.length - 1));
    const sub = (i) => headlineOf(rows[i], opts.titleFields, i);

    // Copy the record the reader is ON, which is the one thing the deck's own
    // chrome knows and no caller can. swipe-deck hands an action the core
    // handle for exactly this.
    const actions = [{
      icon: 'ph-copy', title: 'Copy this record for a spreadsheet',
      onClick: async (deck, btn) => {
        const row = rows[deck.active()], icon = btn.firstElementChild;
        if (!row) return;
        const ok = await window.copy.text([columns.map(c => c.title), columns.map(c => asText(row[c.field]))]
          .map(line => line.map(v => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n'));
        icon.className = `ph ${ok ? 'ph-check text-success' : 'ph-warning-circle text-error'} text-base`;
        setTimeout(() => { icon.className = 'ph ph-copy text-base'; }, 1200);
      },
    }];

    const shared = {
      count: rows.length, start,
      title: o.title || 'Records',
      subtitle: o.subtitle != null ? o.subtitle : sub(start),
      icon: o.icon || 'ph-rows',
      // The contents, which for a record deck is the headline column read down
      // the whole set at once, where the header shows it one record at a time.
      // A grid opened at three hundred rows is past the size where the footer's
      // pager says anything, and the labels cost nothing: `sub` is already
      // computed for the header on every slide.
      index: (i) => ({ title: sub(i) }),
      actions,
      render: (i, slide) => renderRecord(slide, rows[i], i, opts),
      onClose: o.onClose,
    };
    const handle = o.parent ? sd.drill(o.parent, shared) : sd.open(shared);
    // The header follows the reader, the way the file deck's does: it names the
    // record you are on, not the one you came in at.
    handle.deck.onSlide(i => handle.setSubtitle(o.subtitle != null ? o.subtitle : sub(i)));
    return handle;
  }

  // The Tabulator adapter, and the one thing it gets right that a caller
  // passing `table.getData()` would not: it reads the ACTIVE rows, which is the
  // set after the reader's header filters and in their sort order. A grid
  // filtered to three search hits should open a deck of three records, not of
  // the four hundred behind them. `getRows('active')` is that set.
  //
  // On close it scrolls the grid to the record the reader left on, so the deck
  // is a place they went and came back from rather than a detour that loses
  // their place.
  function gridRecords(table) {
    const comps = table.getRows('active');
    const rows = comps.map(r => r.getData());
    const columns = table.getColumns()
      .filter(c => c.getField && c.getField() && (!c.isVisible || c.isVisible()))
      .map(c => {
        const def = c.getDefinition() || {};
        // Tabulator renders its title as HTML; the deck renders plain text.
        // Read the title already on screen instead of decoding a definition
        // again. An explicitly blank title stays blank, even though Tabulator
        // draws a non-breaking-space placeholder inside its header.
        const label = c.getElement?.()?.querySelector('.tabulator-col-title');
        const title = def.title === '' ? ''
          : label?.querySelector('.tabulator-title-editor')?.value
            ?? label?.textContent ?? def.title ?? c.getField();
        return { field: c.getField(), title,
                 num: def.sorter === 'number' || def.hozAlign === 'right' };
      });
    return { comps, rows, columns };
  }

  function fromGrid(table, o = {}) {
    if (!table || typeof table.getRows !== 'function') return null;
    const { comps, rows, columns } = gridRecords(table);
    if (!rows.length) return null;
    let start = o.start || 0;
    if (o.startRow != null) {
      const i = rows.indexOf(o.startRow);
      if (i >= 0) start = i;
    }
    const handle = open({
      ...o, rows, columns: columns.length ? columns : undefined, start,
      onClose: () => {
        let i = start;
        try {
          i = handle.deck.active();   // where the reader is as the deck closes
          if (comps[i]) table.scrollToRow(comps[i], 'center', false).catch(() => {});
        } catch { /* a grid destroyed while the deck was open */ }
        o.onClose?.(i);
      },
    });
    return handle;
  }

  // plan, gridRecords and card(el, row, i, plan, { headline }) draw one record
  // outside the deck: kits/grid-detail.js does.
  window.recordDeck = { open, fromGrid, deriveColumns, plan, gridRecords, card: renderRecord };
})();
