// kits/viewer-sheet-select.js: selecting in a drawn worksheet, and the band under it
// that reads the selection, copies it and follows its references
// (window.ViewerSheetSelect), for the viewer's Sheet mode (kits/viewer-sheet.js).
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins).
window.ViewerSheetSelect = (ViewRegistry) => ({
  // WHERE CTRL+ARROW LANDS along one line of a sheet, as Excel's does: from a
  // filled cell whose neighbour is filled, the last filled cell of that run;
  // otherwise the next filled cell; with none, the line's end. `n` is how many
  // positions the line has, `i` where it starts, `d` the direction (1 or -1),
  // and `filled(k)` whether position k holds something. Returns an index.
  sheetEdge(n, i, d, filled) {
    const j = i + d;
    if (i < 0 || j < 0 || j >= n) return Math.max(0, Math.min(i, n - 1));
    if (filled(i) && filled(j)) {
      let k = j;
      while (k + d >= 0 && k + d < n && filled(k + d)) k += d;
      return k;
    }
    for (let k = j; k >= 0 && k < n; k += d) if (filled(k)) return k;
    return d > 0 ? n - 1 : 0;
  },

  // ---- selection and the inspector ---------------------------------------
  //
  // THE SHEET AS A READ-ONLY WORKING SURFACE: a tap on a cell selects it, on a
  // row number the row, on a column letter the column, on the corner every
  // drawn cell; a shift-click extends from the cell that was tapped first.
  // What is selected is read in a band under the sheet, Excel's formula bar
  // turned into a reader: the address, the stored formula, the stored and the
  // shown value, the number format, the merge, and any comment, instruction
  // or choice list. Copy writes the selection as tab-separated text, which is
  // what Excel reads a paste as.
  //
  // ONE LISTENER AND ATTRIBUTE TOGGLES, NO REDRAW. A sheet can be 30,000
  // cells, and drawing it is the expensive part, so selecting must never cause
  // it. The cells are indexed once per draw, on the first tap, from their own
  // `data-c` and spans; a selection then touches only the cells whose state
  // changed.
  //
  // `data-sel` AND `data-cur`, NOT CLASSES. The page's Tailwind runtime
  // watches every `class` change in the document and rescans the elements it
  // saw, and on the 5,614-cell Ledger sheet that cost about 8ms for a single
  // toggle and most of a column selection's 70ms. A data attribute is outside
  // its filter.
  //
  // `ctx()` answers which sheet is drawn: { s, xl, layout, name }, where
  // `layout` is what drawSheet drew from. `onChange(range)` hears every change
  // of selection, null when it clears. The return is { reset, select, range,
  // tsv, keepInView }: `keepInView()` scrolls the active cell back into a pane
  // that has shrunk, `reset` after a redraw, `select(td, to)` to put the selection where
  // a cite landed (`to` the far corner of a range, as `C9`), `range()` the
  // selection as data (below). `opts.follow(ref)` takes a reference the
  // active cell's formula reads (xlsxKit.cellRefs) to its place; without it
  // the menu offers no Follow reference.
  mountSheetSelect(root, pane, ctx, onChange, opts = {}) {
    const kit = window.xlsxKit;
    // What the second line can say: about one cell, about a range (the
    // figures Excel's status bar keeps), and what somebody wrote on the cell.
    const FACTS_CELL = ['Shown', 'Stored', 'Format', 'Merged'];
    const FACTS_RANGE = ['Size', 'Count', 'Average', 'Sum'];
    const NOTES = ['Comment', 'Instruction', 'Choices'];
    const FACTS = [...FACTS_CELL, ...FACTS_RANGE, ...NOTES];
    // THE FORMULA BAR, over the sheet where Excel keeps it, and always there,
    // so a first tap does not push the sheet down under the finger. Two
    // fixed lines: the address box and what the cell holds, then what it
    // says about itself (shown and stored value, format, merge, notes). The
    // second line is cut to one line unless the reader expands the bar, which
    // is Excel's own answer to a long formula.
    //
    // BUILT ONCE, every slot it can show already in place, and a selection
    // only writes text into slots and flips their `hidden`. That is a
    // measured rule rather than tidiness: the page's Tailwind runtime
    // recompiles whenever a class it has not seen appears in the document,
    // and a bar rebuilt per tap cost 300ms on its first tap and a rescan on
    // every later one. Built here, its classes arrive with the sheet. The
    // expand and the formulas toggle are attributes for the same reason.
    const band = document.createElement('div');
    band.setAttribute('data-sheet', 'inspect');
    // A GRID, so the detail line the caret opens starts under the field
    // rather than under the name box, the way a caption sits under what it
    // describes.
    band.className = 'group grid shrink-0 grid-cols-[4.5rem_auto_minmax(0,1fr)_auto] items-center gap-x-1.5 ' +
      'border-b border-base-300 bg-base-200 px-2 py-1 text-sm sm:grid-cols-[7rem_auto_minmax(0,1fr)_auto]';
    const fact = (k) => `<span data-f="${k}" class="mr-3"><span class="text-base-content/40">${k}</span> <span class="font-mono"></span></span>`;
    const note = (k) => `<span data-f="${k}" class="mr-3"><span class="text-base-content/40">${k}</span> <span class="text-base-content/80"></span></span>`;
    const btn = (k, icon, tip) => `<button type="button" data-b="${k}" class="btn btn-ghost btn-xs btn-square shrink-0 aria-pressed:bg-base-300" ` +
      `aria-label="${tip}" data-title-tip="${tip}">${icon}</button>`;
    // EXCEL'S FORMULA BAR, in its parts: the name box, the fx mark, and the
    // field that holds what the active cell holds, a formula or a value. Both
    // boxes are drawn empty before anything is selected, so the bar reads as
    // a formula bar from the moment the sheet opens. No ✕ and ✓: nothing is
    // edited here.
    band.innerHTML =
      `<div class="flex h-6 items-center rounded-sm border border-base-300 bg-base-100 px-1.5 font-mono text-xs">` +
        `<span data-f="at" class="truncate"></span></div>` +
      `<span class="px-1 font-serif text-base italic text-base-content/50" aria-hidden="true">fx</span>` +
      `<div class="flex min-h-6 min-w-0 items-center rounded-sm border border-base-300 bg-base-100 px-2 group-data-[open]:py-0.5">` +
        `<span data-f="formula" class="min-w-0 truncate font-mono text-[13px] group-data-[open]:whitespace-normal group-data-[open]:break-all"></span>` +
        `<span data-f="value" class="min-w-0 truncate group-data-[open]:whitespace-normal group-data-[open]:break-words"></span>` +
        // THE ONE FIGURE THAT EARNS THE ROW, kept on it, small: a formula's
        // result, a stored value the format rounds, or a range's size, count
        // and sum (Excel's status-bar figures). Everything else waits behind
        // the caret, so the bar stays one row.
        `<span data-f="sum" class="ml-auto max-w-[40%] shrink-0 truncate pl-2 font-mono text-xs text-base-content/50 sm:max-w-[60%]"></span>` +
        `<i data-f="mark" class="ph ph-chat-text shrink-0 pl-1 text-sm text-base-content/50" hidden></i></div>` +
      `<span class="flex items-center gap-0.5">` +
        btn('more', '<i class="ph ph-caret-down text-base group-data-[open]:rotate-180"></i>', 'Show all of what the cell says') +
        btn('copy', '<i class="ph ph-copy text-base"></i><i class="ph ph-check text-base text-success" hidden></i>' +
          '<i class="ph ph-warning text-base text-error" hidden></i>', 'Copy values or formulas') +
        btn('fx', '<i class="ph ph-highlighter text-base"></i>', 'Tint the cells that hold a formula') +
      `</span>` +
      `<div data-f="facts" class="col-start-3 col-span-2 hidden pt-0.5 text-xs text-base-content/60 group-data-[open]:block">` +
        FACTS_CELL.map(fact).join('') + FACTS_RANGE.map(fact).join('') + NOTES.map(note).join('') +
      `</div>`;
    root.prepend(band);
    const copyBtn = band.querySelector('[data-b="copy"]');
    const [iconCopy, iconOk, iconFail] = copyBtn.querySelectorAll('i');
    // The formulas toggle marks the pane rather than the table, so it holds
    // across a switch of sheet, which draws a new table into the same pane.
    const fxBtn = band.querySelector('[data-b="fx"]');
    fxBtn.addEventListener('click', () => {
      const on = !pane.hasAttribute('data-show-fx');
      pane.toggleAttribute('data-show-fx', on);
      fxBtn.setAttribute('aria-pressed', String(on));
    });
    const moreBtn = band.querySelector('[data-b="more"]');
    moreBtn.addEventListener('click', () => {
      const on = !band.hasAttribute('data-open');
      band.toggleAttribute('data-open', on);
      moreBtn.setAttribute('aria-pressed', String(on));
    });
    const slot = Object.fromEntries([...band.querySelectorAll('[data-f]')].map(el => [el.getAttribute('data-f'), el]));
    // A slot shows when it has something to say. A fact or a note writes its
    // value into its last child, after the label.
    const put = (k, v) => {
      const el = slot[k], has = v != null && v !== '';
      el.hidden = !has;
      if (!has) return;
      (el.matches('[data-f="at"],[data-f="formula"],[data-f="value"],[data-f="sum"]') ? el : el.lastElementChild).textContent = String(v);
    };

    let index = null, rowsBy = null, cellsBy = null, byPos = null;
    let anchor = null, focus = null, mode = 'cell';
    let painted = new Set(), lit = new Set(), cur = null;
    // WHAT THE ACTIVE CELL'S FORMULA READS: its ranges (xlsxKit.cellRefs),
    // for the Follow reference items, and the drawn cells of those on this
    // sheet, which carry `data-ref` (the tint) while the cell is selected.
    let reads = [], tinted = new Set();

    const parse = (a) => { const m = /^[A-Z]+(\d+)$/.exec(a || ''); return m ? { r: +m[1], c: kit.colIndex(a) } : null; };
    // Alpine's MutationObserver also watches the whole document, for
    // directives arriving as attributes, and none of these cells carries one.
    // `_x_ignoreMutationObserver` is the per-element flag its handler checks
    // first. It is Alpine's internal, so if it is ever dropped the selection
    // gets slower, not wrong.
    const build = () => {
      if (index) return;
      index = [];
      for (const td of pane.querySelectorAll('td[data-c]')) {
        td._x_ignoreMutationObserver = true;
        const p = parse(td.getAttribute('data-c'));
        if (p) index.push({ td, r: p.r, c: p.c, r2: p.r + (td.rowSpan || 1) - 1, c2: p.c + (td.colSpan || 1) - 1 });
      }
      for (const th of pane.querySelectorAll('th')) th._x_ignoreMutationObserver = true;
      const { s, layout } = ctx();
      rowsBy = new Map((s?.rows || []).map(r => [r.row, r]));
      cellsBy = new Map();
      for (const row of layout?.rows || []) for (const c of row.cells) cellsBy.set(`${row.row}:${c.col}`, c);
      byPos = new Map(index.map(x => [`${x.r}:${x.c}`, x]));
    };
    // The rows and columns on screen, in order: a row folded under a + and a
    // hidden column are stepped over, as Excel steps over them.
    const rowsShown = () => [...pane.querySelectorAll('tbody tr:not(.xl-ol-hid) > th')].map(th => Number(th.dataset.r ?? th.textContent));
    const colsShown = () => (ctx().layout?.cols || []).filter(c => c.width).map(c => c.index);
    // The drawn cell at a position, which inside a merge is the merge's anchor.
    const cellAt = (r, c) => {
      const hit = byPos.get(`${r}:${c}`);
      if (hit) return hit;
      const m = (ctx().s?.merges || []).find(x => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2);
      return m ? byPos.get(`${m.r1}:${m.c1}`) || null : null;
    };
    const drawn = () => {
      const rows = ctx().layout?.rows || [];
      return { r1: rows[0]?.row || 1, r2: rows[rows.length - 1]?.row || 1, c2: Math.max(0, ctx().layout?.maxCol ?? 0) };
    };
    // The rectangle selected, grown to cover any merge it cuts through, the
    // way Excel grows a selection that starts inside a merged block.
    const rect = () => {
      if (!anchor) return null;
      const d = drawn();
      let r1 = Math.min(anchor.r, focus.r), r2 = Math.max(anchor.r2 ?? anchor.r, focus.r2 ?? focus.r);
      let c1 = Math.min(anchor.c, focus.c), c2 = Math.max(anchor.c2 ?? anchor.c, focus.c2 ?? focus.c);
      if (mode === 'row' || mode === 'all') { c1 = 0; c2 = d.c2; }
      if (mode === 'col' || mode === 'all') { r1 = d.r1; r2 = d.r2; }
      for (let grew = true; grew;) {
        grew = false;
        for (const m of ctx().s?.merges || []) {
          if (m.r2 < r1 || m.r1 > r2 || m.c2 < c1 || m.c1 > c2) continue;
          if (m.r1 < r1) { r1 = m.r1; grew = true; }
          if (m.r2 > r2) { r2 = m.r2; grew = true; }
          if (m.c1 < c1) { c1 = m.c1; grew = true; }
          if (m.c2 > c2) { c2 = m.c2; grew = true; }
        }
      }
      return { r1, r2, c1, c2 };
    };
    const addr = (r, c) => kit.colLetter(c) + r;
    const span = (q) => q.r1 === q.r2 && q.c1 === q.c2 ? addr(q.r1, q.c1) : `${addr(q.r1, q.c1)}:${addr(q.r2, q.c2)}`;
    // THE SELECTION AS DATA, for whatever reads it next (a "use this row as
    // headings" in the workbench was the one named): a plain rectangle in
    // sheet coordinates, rows from 1 and columns from 0 as the kit counts
    // them, the cell that is active, and how it was made, since a whole row
    // or column is a different statement from a range that happens to span
    // one. A fresh object each time, so a reader can keep it.
    const range = () => {
      const q = rect();
      if (!q) return null;
      return {
        sheet: ctx().name || ctx().s?.name || '',
        r1: q.r1, c1: q.c1, r2: q.r2, c2: q.c2,
        address: span(q),
        active: addr(anchor.r, anchor.c),
        kind: mode,
      };
    };

    const paint = () => {
      const q = rect();
      const next = new Set(), nextLit = new Set();
      if (q) {
        for (const x of index) if (x.r <= q.r2 && x.r2 >= q.r1 && x.c <= q.c2 && x.c2 >= q.c1) next.add(x.td);
        // The headers the selection covers are lit, except along a whole row
        // or column, where every header on the other axis would be: the tint
        // already says it, and on the Ledger that doubled a column's cost.
        const heads = pane.querySelectorAll('thead th');
        if (mode !== 'row') for (let c = q.c1; c <= q.c2; c++) if (heads[c + 1]) nextLit.add(heads[c + 1]);
        if (mode !== 'col') for (const th of pane.querySelectorAll('tbody th')) {
          const n = Number(th.dataset.r ?? th.textContent);
          if (n >= q.r1 && n <= q.r2) nextLit.add(th);
        }
      }
      for (const el of painted) if (!next.has(el)) el.removeAttribute('data-sel');
      for (const el of next) if (!painted.has(el)) el.setAttribute('data-sel', '');
      for (const el of lit) if (!nextLit.has(el)) el.removeAttribute('data-sel');
      for (const el of nextLit) if (!lit.has(el)) el.setAttribute('data-sel', '');
      painted = next; lit = nextLit;
      cur?.removeAttribute('data-cur');
      cur = anchor?.td || null;
      cur?.setAttribute('data-cur', '');
      root.toggleAttribute('data-owns-arrows', !!anchor);
      inspect(q);
      precedents(q);
      onChange?.(range());
    };

    // THE CELLS A FORMULA READS, tinted while it is the one cell selected,
    // the way Excel colours a formula's references when it is edited. Only
    // this sheet's: a range on another sheet is in the Follow reference list.
    // A filled-down cell's own references (formulaFor), not its master's.
    const precedents = (q) => {
      reads = [];
      const next = new Set();
      const one = q && anchor && (mode === 'cell') && (
        (q.r1 === q.r2 && q.c1 === q.c2) ||
        (ctx().s?.merges || []).some(m => m.r1 === q.r1 && m.c1 === q.c1 && m.r2 === q.r2 && m.c2 === q.c2));
      if (one && kit.cellRefs) {
        const { s, xl, name } = ctx();
        const text = kit.formulaFor(s, rowsBy.get(anchor.r), anchor.c);
        if (text) reads = kit.cellRefs(text, { names: xl?.definedNames || [], local: s?.index });
        const here = ViewRegistry.normText(name || s?.name || '');
        for (const ref of reads) {
          if (ref.external != null || (ref.sheet && ViewRegistry.normText(ref.sheet) !== here)) continue;
          for (const x of index) if (x.r <= ref.r2 && x.r2 >= ref.r1 && x.c <= ref.c2 && x.c2 >= ref.c1) next.add(x.td);
        }
      }
      for (const el of tinted) if (!next.has(el)) el.removeAttribute('data-ref');
      for (const el of next) if (!tinted.has(el)) el.setAttribute('data-ref', '');
      tinted = next;
    };

    // What the bar says. The name box names the selection; the field holds
    // the ACTIVE cell's formula or value, as Excel's does, so a range still
    // shows the cell it was started from. Below: for one cell (a merge counts
    // as one) its shown and stored value, format and merge, and any note on
    // it; for a range its size, count, average and sum.
    const inspect = (q) => {
      copyBtn.disabled = !q;
      if (!q) {
        for (const k of ['at', 'formula', 'value', 'sum', ...FACTS]) put(k, '');
        slot.mark.hidden = true;
        return;
      }
      const { s, xl } = ctx();
      const merge = (s?.merges || []).find(m => m.r1 === q.r1 && m.c1 === q.c1 && m.r2 === q.r2 && m.c2 === q.c2);
      const one = merge || (q.r1 === q.r2 && q.c1 === q.c2);
      const ar = one ? q.r1 : anchor.r, ac = one ? q.c1 : anchor.c;
      const row = rowsBy.get(ar), cell = cellsBy.get(`${ar}:${ac}`);
      const formula = kit.formulaText(s, row, ac);
      const shown = cell?.text ?? '';
      put('at', span(q));
      put('formula', formula);
      put('value', formula ? '' : shown);
      for (const k of FACTS) put(k, '');
      if (one) {
        const raw = row?.cells?.[ac];
        const fmt = kit.cellFormat(xl, row?.styles?.[ac]);
        const n = cell?.note;
        put('Shown', formula ? shown : '');
        put('Stored', raw != null && String(raw) !== shown ? String(raw) : '');
        put('Format', fmt?.code && fmt.code !== 'General' ? fmt.code : '');
        put('Merged', merge ? span(q) : '');
        put('Comment', n?.comment ? [n.comment.author, n.comment.text].filter(Boolean).join(': ') : '');
        put('Instruction', [n?.title, n?.prompt].filter(Boolean).join(': '));
        put('Choices', n?.options ? n.options.join(', ') : '');
        put('sum', formula ? (shown && '= ' + shown) : (raw != null && String(raw) !== shown ? 'stored ' + raw : ''));
        slot.mark.hidden = !n;
        return;
      }
      slot.mark.hidden = true;
      let count = 0, nums = 0, sum = 0;
      for (const r of ctx().layout?.rows || []) {
        if (r.row < q.r1 || r.row > q.r2) continue;
        const src = rowsBy.get(r.row);
        for (let c = q.c1; c <= q.c2; c++) {
          const v = src?.cells?.[c];
          if (v == null || v === '') continue;
          count++;
          if (cellsBy.get(`${r.row}:${c}`)?.numeric) { nums++; sum += Number(v); }
        }
      }
      // Six places for a sum of small figures (shares, rates), two once it is
      // money-sized, where the trailing digits are float noise.
      const fig = (n) => n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 2 : 6 });
      const size = `${q.r2 - q.r1 + 1}R × ${q.c2 - q.c1 + 1}C`;
      put('Size', size);
      put('Count', count);
      put('Average', nums ? (sum / nums).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '');
      put('Sum', nums ? fig(sum) : '');
      put('sum', [size, 'Count ' + count, nums ? 'Sum ' + fig(sum) : ''].filter(Boolean).join(' · '));
    };

    // THE SELECTION AS TEXT EXCEL PASTES: tabs between cells, a line per row,
    // each cell as it is SHOWN, which is what Excel itself puts on the
    // clipboard for another program. A merge's value sits in its first cell
    // and the cells it covers are empty, as in Excel. Rows folded under a + and
    // hidden columns inside the selection are copied and summed, as Excel's are;
    // a sheet past the draw cap copies as far as it was drawn.
    //
    // `formulas`: a cell that computes is written as its own formula instead,
    // '=' and all, which Excel enters as a formula when it reads the paste. A
    // filled-down cell gets its own references, not its master's
    // (xlsxKit.formulaFor). The references are the source's: pasted somewhere
    // else, a formula points at the same addresses, since a text paste
    // carries no origin for Excel to shift from.
    const tsv = (formulas) => {
      const q = rect();
      if (!q) return '';
      const s = ctx().s;
      const quote = (t) => /[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      const lines = [];
      for (const row of ctx().layout?.rows || []) {
        if (row.row < q.r1 || row.row > q.r2) continue;
        const src = rowsBy.get(row.row);
        const out = [];
        for (let c = q.c1; c <= q.c2; c++) {
          const shown = cellsBy.get(`${row.row}:${c}`)?.text ?? '';
          out.push(quote((formulas && src && kit.formulaFor(s, src, c)) || shown));
        }
        lines.push(out.join('\t'));
      }
      return lines.join('\n');
    };
    const copy = async (formulas) => {
      const text = tsv(formulas), ok = !!text && await window.copy.text(text);
      iconCopy.hidden = true; iconOk.hidden = !ok; iconFail.hidden = ok;
      setTimeout(() => { iconCopy.hidden = false; iconOk.hidden = iconFail.hidden = true; }, 1200);
      return ok;
    };
    // THE COPY MENU, from the bar's copy button and from a right-click on the
    // sheet: the values as shown, or the formulas where cells compute. Both
    // paste into Excel cell for cell. The button opens it too because a touch
    // screen has no right-click. kits/row-menu.js draws it; a page without
    // that kit copies values from the button, as before.
    if (!window.rowMenu) ViewRegistry.loadLib?.('kits/row-menu.js')?.catch?.(() => {});
    const hasFormulas = () => {
      const q = rect();
      if (!q) return false;
      for (let r = q.r1; r <= q.r2; r++) {
        const f = rowsBy.get(r)?.formulas;
        if (f) for (let c = q.c1; c <= q.c2; c++) if (f[c]) return true;
      }
      return false;
    };
    const menu = (x, y) => {
      if (!anchor) return false;
      if (!window.rowMenu?.open) return false;
      const done = (ok) => (ok ? 'Copied' : 'Copy failed');
      // FOLLOW REFERENCE: each range the active cell's formula reads, as the
      // formula writes it, a name with the range it stands for. Picking one
      // selects that range, on its own sheet. Another workbook's are left out,
      // since there is nowhere here to go.
      const here = reads.filter(r => r.external == null);
      const follow = opts.follow && here.length ? [
        { heading: 'Follow reference' },
        ...here.map(r => ({
          label: r.name ? `${r.text} (${r.sheet ? r.sheet + '!' : ''}${r.address})` : r.text,
          icon: 'ph-arrow-bend-down-right',
          run: () => { opts.follow(r); },
        })),
      ] : [];
      window.rowMenu.open({ x, y, square: true, items: [
        ...(follow.length ? [{ heading: 'Copy' }] : []),
        { label: 'Copy values', icon: 'ph-copy', run: () => copy(false).then(done) },
        ...(hasFormulas() ? [{ label: 'Copy with formulas', icon: 'ph-function', run: () => copy(true).then(done) }] : []),
        // A host's own items about the selection (the workbook's range
        // notes: Add note, Copy notes), after the copies.
        ...(opts.more ? opts.more(range()) || [] : []),
        ...follow,
      ] });
      return true;
    };
    copyBtn.addEventListener('click', () => {
      const r = copyBtn.getBoundingClientRect();
      if (!menu(r.left, r.bottom + 4)) copy(false);
    });
    // A right-click outside the selection moves it to the cell first, as
    // Excel's does, so the menu is always about what is highlighted.
    pane.addEventListener('contextmenu', (e) => {
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      if (cell.tagName === 'TD') {
        const p = parse(cell.getAttribute('data-c')), q = rect();
        if (!q || p.r < q.r1 || p.r > q.r2 || p.c < q.c1 || p.c > q.c2) pick(cell, false);
      }
      if (menu(e.clientX, e.clientY)) e.preventDefault();
    });

    // What a press on `cell` selects, or with `ext` how it grows the
    // selection already there. One reading for a tap, a click, a shift-click
    // and each cell a drag passes over, so they cannot disagree. A drag that
    // began on a row number or a column letter keeps selecting whole rows or
    // columns when it moves out over the cells, as Excel's does.
    const pick = (cell, ext) => {
      ext = ext && anchor;
      const header = cell.tagName === 'TH';
      if (!header && ext && (mode === 'row' || mode === 'col')) {
        const p = parse(cell.getAttribute('data-c'));
        focus = mode === 'row' ? { r: p.r, c: 0 } : { r: 1, c: p.c };
      } else if (!header) {
        const p = parse(cell.getAttribute('data-c'));
        const at = { td: cell, r: p.r, c: p.c, r2: p.r + (cell.rowSpan || 1) - 1, c2: p.c + (cell.colSpan || 1) - 1 };
        if (ext && mode === 'cell') focus = at;
        else { anchor = focus = at; mode = 'cell'; }
      } else if (cell.closest('thead')) {
        const i = [...cell.parentElement.children].indexOf(cell) - 1;
        const at = i < 0 ? { r: 1, c: 0 } : { r: 1, c: i };
        if (i < 0) { anchor = focus = at; mode = 'all'; }
        else if (ext && mode === 'col') focus = at;
        else if (ext && mode === 'cell') return;
        else { anchor = focus = at; mode = 'col'; }
      } else {
        const at = { r: Number(cell.dataset.r ?? cell.textContent), c: 0 };
        if (ext && mode === 'row') focus = at;
        else if (ext && mode === 'cell') return;
        else { anchor = focus = at; mode = 'row'; }
      }
      paint();
      if (!pane.contains(document.activeElement)) pane.focus({ preventScroll: true });
    };
    const cellOf = (t) => {
      const cell = t instanceof Element && !t.closest('a, [data-ol]') ? t.closest('td[data-c], th') : null;
      return cell && pane.contains(cell) ? cell : null;
    };

    // A PICTURE OR CHART CAN BE PICKED UP. A press on one brings it in front
    // of the other drawings and rings it, and a mouse or pen drag moves it.
    // The move lives only in this view: a redraw puts every drawing back at
    // its anchor. A press on a cell puts the picked one down where it lies.
    // These listeners capture, so a press on a drawing never selects the cell
    // it is anchored in.
    const picOf = (t) => t instanceof Element ? t.closest('td.img > img, td.img > .xl-chart-container') : null;
    let picked = null;
    const putDown = () => { picked?.removeAttribute('data-picked'); picked = null; };
    pane.addEventListener('pointerdown', (e) => {
      const pic = picOf(e.target);
      if (!pic) { putDown(); return; }
      e.stopPropagation(); e.preventDefault();
      if (picked !== pic) { putDown(); picked = pic; pic.setAttribute('data-picked', ''); }
      if (e.pointerType === 'touch') return;
      const x0 = e.clientX, y0 = e.clientY;
      const [tx, ty] = (pic.dataset.at || '0,0').split(',').map(Number);
      pic.setPointerCapture?.(e.pointerId);
      const move = (m) => {
        const x = tx + m.clientX - x0, y = ty + m.clientY - y0;
        pic.dataset.at = `${x},${y}`;
        pic.style.translate = `${x}px ${y}px`;
      };
      const up = () => ['pointermove', 'pointerup', 'pointercancel']
        .forEach((t, i) => pic.removeEventListener(t, i ? up : move));
      pic.addEventListener('pointermove', move);
      pic.addEventListener('pointerup', up);
      pic.addEventListener('pointercancel', up);
    }, true);
    for (const t of ['mousedown', 'click', 'dragstart']) pane.addEventListener(t, (e) => {
      if (!picOf(e.target)) return;
      e.stopPropagation();
      if (t === 'dragstart') e.preventDefault();
    }, true);

    // A DRAG SELECTS CELLS, NOT TEXT, with a mouse. The press is taken
    // (`preventDefault` on mousedown is what stops the browser starting a text
    // selection), the cell under the pointer extends the range as it moves,
    // and a pointer held past the sheet's edge scrolls it, so a range can be
    // longer than the screen. A finger is left alone: on a touch screen a
    // drag is how the sheet scrolls, and a tap still selects through `click`.
    let drag = null;
    const under = (x, y) => {
      // Held inside the pane, below the column letters and right of the row
      // numbers, so a pointer dragged past an edge still names a cell.
      const box = pane.getBoundingClientRect();
      const top = pane.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top;
      const left = pane.querySelector('tbody th')?.getBoundingClientRect().right ?? box.left;
      const cx = Math.min(Math.max(x, left + 2), box.left + pane.clientWidth - 2);
      const cy = Math.min(Math.max(y, top + 2), box.top + pane.clientHeight - 2);
      return cellOf(document.elementFromPoint(cx, cy));
    };
    const follow = () => {
      if (!drag) return;
      const box = pane.getBoundingClientRect();
      const edge = (v, lo, hi) => (v < lo ? v - lo : v > hi ? v - hi : 0);
      const dx = edge(drag.x, box.left, box.left + pane.clientWidth);
      const dy = edge(drag.y, box.top, box.top + pane.clientHeight);
      if (dx || dy) {
        pane.scrollLeft += Math.max(-40, Math.min(40, dx));
        pane.scrollTop += Math.max(-40, Math.min(40, dy));
        const cell = under(drag.x, drag.y);
        if (cell && cell !== drag.last) { drag.last = cell; pick(cell, true); }
      }
      drag.raf = requestAnimationFrame(follow);
    };
    const onMove = (e) => {
      if (!drag) return;
      drag.x = e.clientX; drag.y = e.clientY;
      const cell = under(e.clientX, e.clientY);
      if (cell && cell !== drag.last) { drag.last = cell; drag.moved = true; pick(cell, true); }
    };
    const onUp = () => {
      if (!drag) return;
      cancelAnimationFrame(drag.raf);
      drag = null;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
    // The click that follows a press the drag already handled is skipped:
    // repeating it would collapse a range dragged back to its first cell.
    let pressed = false;
    pane.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !cellOf(e.target)) return;
      e.preventDefault();
    });
    pane.addEventListener('pointerdown', (e) => {
      pressed = false;
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      pick(cell, e.shiftKey);
      pressed = true;
      drag = { x: e.clientX, y: e.clientY, last: cell, moved: false };
      drag.raf = requestAnimationFrame(follow);
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
    pane.addEventListener('click', (e) => {
      if (pressed) { pressed = false; return; }
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      pick(cell, e.shiftKey);
    });

    // THE ARROWS MOVE THE SELECTION, as in Excel: a plain arrow moves the
    // active cell, Shift+arrow grows the range from it. A merged block is one
    // stop, left from its far edge; a hidden row is skipped. Ctrl or Cmd with
    // an arrow jumps to the edge of the data (sheetEdge), and with Shift grows
    // the range there. Alt+arrow is left alone, for the browser.
    //
    // Claimed only while something is selected. Without a selection the
    // arrows pass on, and in the Stage reader that is the deck paging between
    // files; with one, `preventDefault` is how the deck learns the key was
    // taken, since its handler skips a key already handled.
    //
    // TWO HOSTS LISTEN EARLIER, so the selection also says it holds the keys.
    // A strip's arrows (swipeDeck.keys, the Files view's file strip) are
    // heard on window in the capture phase, before this listener, and defer
    // to an element marked `data-owns-arrows` under the pointer or holding
    // focus; the root carries that mark while a cell is selected. A press on
    // a cell also moves focus to the pane, since the cell's mousedown is
    // cancelled (no text selection) and focus would otherwise stay where it
    // was, in the Files view's tree, whose Up and Down walk its files.
    const filled = (r, c) => {
      const x = cellAt(r, c);
      const v = x && rowsBy.get(x.r)?.cells?.[x.c];
      return v != null && v !== '';
    };
    const jump = (from, key) => {
      const across = key === 'ArrowLeft' || key === 'ArrowRight';
      const d = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
      const line = across ? colsShown() : rowsShown();
      const edge = across ? (d > 0 ? from.c2 ?? from.c : from.c) : (d > 0 ? from.r2 ?? from.r : from.r);
      const start = line.indexOf(edge);
      if (start < 0) return from;
      const at = (v) => (across ? cellAt(from.r, v) : cellAt(v, from.c));
      let k = ViewRegistry.sheetEdge(line.length, start, d, (k) => (across ? filled(from.r, line[k]) : filled(line[k], from.c)));
      // A position with no cell of its own (text spilled over it) is walked
      // back toward where the jump began.
      while (k !== start && !at(line[k])) k -= d;
      return at(line[k]) || from;
    };
    const step = (from, key) => {
      const across = key === 'ArrowLeft' || key === 'ArrowRight', on = key === 'ArrowRight' || key === 'ArrowDown';
      const line = across ? colsShown() : rowsShown();
      const at = across ? (on ? from.c2 ?? from.c : from.c) : (on ? from.r2 ?? from.r : from.r);
      const next = on ? line.find(i => i > at) : line.findLast(i => i < at);
      const r = across ? from.r : next ?? from.r, c = across ? next ?? from.c : from.c;
      return cellAt(r, c) || from;
    };
    // The moved cell kept in view, clear of whatever is stuck over the pane:
    // the column letters and any frozen rows above, the row numbers and any
    // frozen columns to the left. A cell that is itself frozen is always in
    // view along the axis it is frozen on, and arriving on it takes the pane
    // back to that axis's start, as Excel does after a Ctrl+Up from the foot
    // of a long sheet: the frozen rows sit over the rows that follow them.
    const keep = (td) => {
      const box = pane.getBoundingClientRect(), at = td.getBoundingClientRect();
      const stuck = td.style.position === 'sticky';
      if (stuck && td.style.top) pane.scrollTop = 0;
      if (stuck && td.style.left) pane.scrollLeft = 0;
      if (!(stuck && td.style.top)) {
        let top = pane.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top;
        for (const th of pane.querySelectorAll('tbody th[style]')) top = Math.max(top, th.getBoundingClientRect().bottom);
        const bottom = box.top + pane.clientHeight;
        if (at.top < top) pane.scrollTop -= top - at.top;
        else if (at.bottom > bottom) pane.scrollTop += at.bottom - bottom;
      }
      if (!(stuck && td.style.left)) {
        let left = td.parentElement.querySelector('th')?.getBoundingClientRect().right ?? box.left;
        for (const x of td.parentElement.querySelectorAll('td[style*="left:"]')) if (x !== td) left = Math.max(left, x.getBoundingClientRect().right);
        const right = box.left + pane.clientWidth;
        if (at.left < left) pane.scrollLeft -= left - at.left;
        else if (at.right > right) pane.scrollLeft += at.right - right;
      }
    };
    const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

    // Ctrl or Cmd+C copies the selection, unless the reader has text selected
    // or is typing, where the key is theirs. Only for the sheet on screen and
    // in the deck on top: a deck builds its neighbours ahead, so another
    // workbook's sheet can be mounted and selected off to the side, and a
    // deck drilled over this one owns the keys while it is there.
    const onKey = (e) => {
      if (!anchor || !root.isConnected || e.defaultPrevented) return;
      const arrow = ARROWS.has(e.key) && !e.altKey;
      const copyKey = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c';
      if (!arrow && !copyKey) return;
      const a = document.activeElement;
      if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
      const box = root.getBoundingClientRect();
      if (!box.width || box.right <= 0 || box.left >= window.innerWidth) return;
      const top = window.swipeDeck?.top?.();
      if (top?.el && !top.el.contains(root)) return;
      if (copyKey) {
        if (String(window.getSelection?.() || '')) return;
        e.preventDefault();
        return copy();
      }
      e.preventDefault();
      build();
      // A whole row or column steps from its first drawn cell, the one Excel
      // makes active when a header is clicked.
      if (mode !== 'cell') {
        const first = cellAt(mode === 'row' ? anchor.r : drawn().r1, mode === 'col' ? anchor.c : 0);
        if (!first) return;
        anchor = focus = first; mode = 'cell';
      }
      const move = e.ctrlKey || e.metaKey ? jump : step;
      if (e.shiftKey) focus = move(focus, e.key);
      else anchor = focus = move(anchor, e.key);
      paint();
      if (focus.td) keep(focus.td);
    };
    document.addEventListener('keydown', onKey, { signal: opts.signal });
    // Focusable without joining the tab order, and without a focus ring: the
    // selection is what shows where the keys go.
    if (!pane.hasAttribute('tabindex')) pane.tabIndex = -1;
    pane.style.outline = 'none';
    inspect(null);

    return {
      reset: () => { root.removeAttribute('data-owns-arrows'); index = null; anchor = focus = null; painted = new Set(); lit = new Set(); cur = null; reads = []; tinted = new Set(); inspect(null); onChange?.(null); },
      select: (td, to) => {
        build();
        const p = parse(td?.getAttribute?.('data-c'));
        if (!p) return;
        anchor = focus = { td, r: p.r, c: p.c, r2: p.r + (td.rowSpan || 1) - 1, c2: p.c + (td.colSpan || 1) - 1 };
        // The far corner, held to what is drawn: a whole column reaches row
        // 1,048,576 and a sheet draws to its last used row.
        const q = parse(to);
        if (q) {
          const d = drawn();
          const r = Math.max(d.r1, Math.min(q.r, d.r2)), c = Math.min(q.c, d.c2);
          focus = cellAt(r, c) || { r, c };
        }
        mode = 'cell';
        paint();
      },
      range,
      tsv,
      keepInView: () => { if (focus?.td) keep(focus.td); },
    };
  },
});
