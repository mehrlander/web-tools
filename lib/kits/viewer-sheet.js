// kits/viewer-sheet.js: the viewer's Sheet mode, a workbook as Excel shows it
// (window.ViewerSheet), with the panel of the workbook's own notes and the notes
// readers leave on a range (kits/range-notes.js).
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/viewer-workbook.js opens the file,
// viewer-sheet-draw.js draws a sheet, viewer-sheet-select.js selects in it, and
// viewer-sheet-pivot.js shows the setup of the pivot table a selection is in.
window.ViewerSheet = (ViewRegistry) => ({
  modes: {
    sheet: {
      // A WORKBOOK AS A PAGE. Grid (kits/viewer-grid.js) reads a sheet as data; this
      // reads it as a document: merges as spans, the author's column widths and
      // row heights, and every cell painted with the font, fill, border and
      // alignment its style names. It is the default for a workbook because
      // most of what this estate opens are OFM's budget FORMS, where the
      // banding and the ruled boxes are not decoration but the thing that says
      // which cells an agency is meant to fill in.
      //
      // Both readings stay, because they answer different questions and the
      // right one depends on the sheet, not on a preference. A fee-code
      // reference with 94,000 cells wants sorting and a header filter; a
      // two-column form wants to look like the form. The mode strip carries
      // both and this one opens first.
      render: () => `<div data-sheet="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-sheet="stage" class="flex-1 min-h-0 relative isolate">
          <div data-sheet="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the workbook…</span>
          </div>
        </div>
        <div data-sheet="tabs" role="tablist" class="tabs tabs-lift tabs-bottom tabs-sm sm:tabs-md sm:[--tab-height:2.25rem] [&>.tab]:shrink-0 [&>.tab]:whitespace-nowrap hidden shrink-0 flex-nowrap items-start overflow-x-auto px-2 pb-1.5 bg-base-200"></div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-sheet="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-sheet="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          const { xl, sheets } = await ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg));
          if (stale()) return;
          if (!sheets.length) return fail('That workbook has no worksheets.');

          msg.remove();
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto';
          stage.replaceChildren(pane);
          // A tap here selects (mountSheetSelect), so in an immersive reader it
          // is not a request for the screen. Scrolling down still hides the
          // reader's bands, which is why this is not `data-sd-surface`.
          // The same tap would open a cell's note as a title-tip on a touch
          // screen, repeating what the band below now says; a mouse keeps it
          // on hover.
          root.setAttribute('data-sd-taps', '');
          root.setAttribute('data-title-tip-tap', 'none');
          // A link into this workbook lands the way a cite does: through
          // locate, which switches sheets, resolves a covered cell to its
          // merge, scrolls and marks. An external link is a plain anchor.
          pane.addEventListener('click', (e) => {
            const a = e.target?.closest?.('a[data-goto]');
            if (!a) return;
            e.preventDefault();
            locate(a.getAttribute('data-goto'));
          });

          let current = -1;
          let currentTheme = ViewRegistry.SHEET_THEMES.blue;
          const show = (i, opts) => {
            const { key, s } = sheets[i];
            [...tabs.children].forEach((b, n) => {
              if (b.tagName === 'BUTTON') b.classList.toggle('tab-active', n === i);
            });
            // Assigned rather than scrollTo(), which jsdom does not implement and
            // which would throw inside the mount the tests drive.
            pane.scrollTop = 0; pane.scrollLeft = 0;
            drawnNow = { s, xl, layout: null, name: s.name || key };
            const drawn = ViewRegistry.drawSheet(s, xl, key, { ...opts, theme: currentTheme });
            drawnNow.layout = drawn.__layout || null;
            pane.replaceChildren(drawn);
            current = i;
            select?.reset();
            rangeNotes?.mark();
          };
          let drawnNow = null, rangeNotes = null;
          const pivot = ViewRegistry.mountPivotPanel(stage, pane, () => drawnNow || {},
            { signal: host.signal, go: (place) => locate(place), shown: () => select.keepInView() });
          // The selection is published beside the sheets (publishSheets), as
          // `__sheets.selection`, and announced as `sheet-select` on the
          // viewer's root, so a host can read it or listen for it.
          const select = ViewRegistry.mountSheetSelect(root, pane, () => drawnNow || {}, (range) => {
            pivot.on(range);
            if (stale() || !host?.root) return;
            if (host.root.__sheets) host.root.__sheets.selection = range;
            host.root.dispatchEvent(new CustomEvent('sheet-select', { detail: range }));
          }, { signal: host.signal, follow: (ref) => followRef(ref), more: (range) => [...(rangeNotes?.items(range) || []), ...pivot.items()] });

          // WHERE A CITE LANDS. Three ways in, and they compose: a sheet name,
          // a cell address, and a phrase. A phrase with no sheet searches every
          // sheet, which is the thing a host cannot do for itself without
          // drawing each one; a cell address is resolved through the merges,
          // since a covered cell is never emitted and `H11` inside a merged
          // block has to land on the block.
          //
          // A DEFINED NAME is a fourth: a hyperlink's location may be one
          // (`Rates`), and it lands on the range the name stands for. A range
          // is selected whole, its first cell active, which is how a link to
          // `Sheet2!A1:C9` and Follow reference (followRef) both arrive.
          const locate = async (address) => {
            if (stale()) return null;
            if (typeof address === 'string' && !address.includes('!')) {
              const ref = ViewRegistry.nameRef(xl, address.trim(), current < 0 ? null : sheets[current]?.s?.index);
              if (ref) address = ref;
            }
            const want = ViewRegistry.readPlace(address, sheets);
            const named = (i) => sheets[i].s.name || sheets[i].key;

            let idx = current < 0 ? 0 : current;
            if (want.sheet) {
              const n = ViewRegistry.sheetIndex(sheets, want.sheet);
              if (n < 0) return null;
              idx = n;
            }
            if (want.text) {
              // Only where the sheet was not named: a cite that says which
              // sheet means that sheet, even if the phrase also appears on
              // another one.
              const needle = ViewRegistry.normText(want.text);
              const holds = ({ s }) => (s.rows || []).some(r =>
                Object.values(r.cells).some(v => ViewRegistry.normText(v).includes(needle)));
              if (!want.sheet) {
                const n = holds(sheets[idx]) ? idx : sheets.findIndex(holds);
                if (n >= 0) idx = n;
              }
            }

            // A REDRAW ONLY WHERE THE ADDRESS IS OUT OF REACH, and reach is how
            // far this draw GOT rather than how many rows the sheet has. The
            // two differ exactly when the cap bit, which is the only case that
            // needs the redraw: the fee-code sheet has 11,829 rows and draws
            // 2,000, so a cite on row 5,000 compared itself against 11,829,
            // decided it was already covered, and missed.
            const row = want.cell ? Number(/(\d+)$/.exec(want.cell)?.[1]) : 0;
            const last = pane.querySelector('tbody tr:last-child th');
            const drawnTo = Number(last?.dataset.r ?? last?.textContent) || 0;
            if (idx !== current || (row && row > drawnTo)) {
              show(idx, row ? { reach: row } : undefined);
            }
            const here = named(idx);
            if (!want.cell && !want.text) return { sheet: here, cell: null };

            let el = null;
            if (want.cell) {
              el = pane.querySelector(`[data-c="${want.cell}"]`);
              if (!el) {
                // Covered by a merge: the block's anchor is what is drawn.
                const col = window.xlsxKit.colIndex(want.cell);
                const m = (sheets[idx].s.merges || []).find(x =>
                  row >= x.r1 && row <= x.r2 && col >= x.c1 && col <= x.c2);
                if (m) el = pane.querySelector(`[data-c="${window.xlsxKit.colLetter(m.c1)}${m.r1}"]`);
              }
            } else {
              const needle = ViewRegistry.normText(want.text);
              for (const td of pane.querySelectorAll('td')) {
                if (!ViewRegistry.normText(td.textContent).includes(needle)) continue;
                // Shortest wins: a heading is a substring of the paragraph
                // quoting it, and the heading is what was cited.
                if (!el || td.textContent.length < el.textContent.length) el = td;
              }
            }
            if (!el) return { sheet: here, cell: null };
            // A cell inside a folded row group is unfolded before landing.
            el.closest('table')?.__olReveal?.(el);
            ViewRegistry.landOnCell(pane, el);
            select.select(el, want.to);
            return { sheet: here, cell: el.getAttribute('data-c'), to: want.to || null };
          };
          // A reference a formula reads (xlsxKit.cellRefs), as a place: on its
          // own sheet when it names one, else the sheet the formula is on.
          const followRef = (ref) => locate({
            sheet: ref.sheet || sheets[current]?.s.name || sheets[current]?.key, ...ViewRegistry.refCorners(ref),
          });

          ViewRegistry.mountSheetTabs(tabs, sheets, show, (theme) => {
            currentTheme = theme;
            const table = pane.querySelector('table');
            if (table) {
              table.style.setProperty('--xl-th-bg', theme.thBg);
              table.style.setProperty('--xl-th-text', theme.thText);
              table.style.setProperty('--xl-th-border', theme.thBorder);
              table.style.setProperty('--xl-subtotal-bg', theme.subtotalBg);
              table.style.setProperty('--xl-total-border', theme.totalBorder);
            }
          });
          ViewRegistry.publishSheets(host, sheets, show, stale, locate);
          show(0);

          // EVERY NOTE IN THE WORKBOOK, TOGETHER. Excel shows a comment on the
          // cell it sits on, one at a time, on hover, so a sheet carrying
          // guidance is read by wandering over it hoping to find them all. The
          // list is the other reading, and it is only useful because the cite
          // it hands back lands: tapping a row is a `locate` on that cell.
          //
          // In the mode's control slot rather than as a mode of its own: a
          // reader wants the sheet underneath, so that landing on a cell means
          // seeing it in place.
          ViewRegistry.mountNotesPanel(host, xl, root, locate);
          // NOTES THE READERS LEFT, as against the ones the workbook carries:
          // range notes in the notes store (kits/range-notes.js), marked on
          // their cells and listed in a panel of their own.
          rangeNotes = await ViewRegistry.mountRangeNotes(f, host, root, pane, () => drawnNow || {}, locate, stale, { xl, sheets, tabs });
          rangeNotes?.mark();
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },

  // A defined name as the place it stands for, `{ sheet, cell, to }`, or null
  // when the workbook has no such name or it names no range (`#REF!`, a
  // constant). `local` is the index of the sheet asking, whose own name of
  // that spelling wins. A name over several areas lands on the first.
  nameRef(xl, name, local) {
    const kit = window.xlsxKit;
    if (!kit?.cellRefs || !name || !/^[A-Za-z_\\][\w.]*$/.test(name)) return null;
    const [ref] = kit.cellRefs(name, { names: xl?.definedNames || [], local });
    return ref && ref.sheet && ref.external == null ? { sheet: ref.sheet, ...this.refCorners(ref) } : null;
  },

  // A cellRefs range as the two corners locate takes: a whole column or row
  // reaches Excel's edge, and the selection clamps it to what is drawn.
  refCorners(ref) {
    const kit = window.xlsxKit;
    const cell = kit.colLetter(ref.c1) + ref.r1, to = kit.colLetter(ref.c2) + ref.r2;
    return to === cell ? { cell } : { cell, to };
  },

  // ---- the notes panel ----------------------------------------------------
  //
  // A drawer over the sheet listing every comment, instruction and choice list
  // in the workbook. It is the answer to the thing Excel makes hard: the notes
  // exist one hover at a time and there is no view that holds them together.
  //
  // The control lives in the viewer's own header (`host.controls`), the slot
  // the table mode uses for its filter toggle, so the pane keeps the whole of
  // its height for the sheet.
  NOTE_KIND: {
    comment: { label: 'Comment', dot: '#dc2626' },
    list: { label: 'Choices', dot: '#64748b' },
    instruction: { label: 'Instruction', dot: '#94a3b8' },
  },

  mountNotesPanel(host, xl, root, locate) {
    const slot = host?.controls;
    if (!slot || !root) return null;
    const notes = window.xlsxKit.workbookNotes(xl);
    if (!notes.length) return null;

    // THE PANEL COVERS THE SHEET TABS, not just the grid under them. Its list
    // is the WHOLE workbook's notes (xlsxKit.workbookNotes reads every sheet),
    // so leaving the per-sheet tab strip showing beside it says the opposite:
    // it reads as a filter on the open tab, and tapping a tab switches a sheet
    // the reader cannot see, which is a dead control. Mounted on the mode root
    // rather than the stage so the strip goes under it.
    //
    // z-10, not z-20. The header's own menus are z-30 and must open over this;
    // at z-20 against their old z-[1] the mode drawer swallowed them, so the
    // control was reachable and the list it opened was not.
    const panel = document.createElement('div');
    panel.className = 'absolute inset-0 z-10 overflow-auto bg-base-100 hidden';
    panel.setAttribute('data-sheet', 'notes');
    const esc = this.esc;
    // One row per note: where it is, what kind it is, who wrote it, what it
    // says. No counts and no summary line; the list is its own measure.
    // The sheet name is written once per run of rows on it, so the column reads
    // as a grouping rather than as the same string thirteen times: the fee
    // form's whole instruction set is one sheet, and repeating its name down
    // the list is the loudest thing on the panel.
    panel.innerHTML = `<table class="w-full text-sm">${notes.map((n, i) => {
      const kind = this.NOTE_KIND[n.kind] || this.NOTE_KIND.instruction;
      const head = [n.author, n.title].filter(Boolean).join(' · ');
      const opens = i === 0 || notes[i - 1].sheet !== n.sheet;
      return `<tr class="border-b border-base-200 align-top hover:bg-base-200 cursor-pointer" data-note-row="${i}">
        <td class="py-1.5 pl-3 pr-2 whitespace-nowrap font-mono text-xs text-base-content/60">
          <span class="inline-block w-2 h-2 rounded-full align-middle mr-1.5" style="background:${kind.dot}"></span>${opens ? esc(n.sheet) : ''}
        </td>
        <td class="py-1.5 pr-3 whitespace-nowrap font-mono text-xs">${esc(n.span || n.cell)}</td>
        <td class="py-1.5 pr-3">${head ? `<span class="text-base-content/60">${esc(head)}</span> ` : ''}${
          esc(n.text || (n.options ? 'One of: ' + n.options.slice(0, 12).join(', ') : kind.label))}</td>
      </tr>`;
    }).join('')}</table>`;
    // The root is `flex flex-col`, so an absolutely positioned child needs it
    // to be a containing block; the stage was already `relative` and the root
    // was not.
    root.classList.add('relative');
    root.append(panel);

    const btn = this.headerBtn('ph-note', `Notes in this workbook (${notes.length})`, () => {
      panel.classList.toggle('hidden');
      btn.classList.toggle('text-primary', !panel.classList.contains('hidden'));
    });
    slot.append(btn);

    // A row is a cite. Closing the panel is part of landing: the point of the
    // list is to get to the cell, and a drawer left open covers the answer.
    panel.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-note-row]');
      if (!row) return;
      const n = notes[Number(row.getAttribute('data-note-row'))];
      if (!n) return;
      panel.classList.add('hidden');
      btn.classList.remove('text-primary');
      await locate({ sheet: n.sheet, cell: n.cell || null });
    });
    return panel;
  },

  // ---- range notes ----------------------------------------------------------
  //
  // Notes a reader leaves on a range of cells, kept in the notes store
  // (kits/notes.js) under the subject kits/range-notes.js builds, so they are
  // app notes like any other: the Activity and Lists views read them too.
  // Four parts: Add note and Copy notes in the selection's menu, a corner
  // mark on each annotated cell with the notes on hover (a tap on one cell
  // shows them in a strip under the sheet), and a panel listing every range
  // note on the file with Copy all.
  //
  // Reading needs a token, since the store is a private repo; without one the
  // menu still offers Add note and says why it cannot. A file with no repo
  // behind it (a local file) has no subject, so it gets none of this.
  //
  // Notes that could not be read are said in the strip under the sheet, which
  // is there to see without a tap: a sheet with no marks and nothing said
  // reads as one nobody has annotated.
  //
  // `book` ({ xl, sheets, tabs }, optional) reaches past the sheet drawn now:
  // each sheet tab holding notes shows their count, and a note on a sheet
  // not drawn is checked for changed cells against that sheet's layout.
  async mountRangeNotes(f, host, root, pane, ctx, locate, stale, book) {
    if (!f?.repo || !f?.name || f.local || !root || !pane) return null;
    const esc = this.esc;
    // The strip under the sheet: the notes on the one cell a tap selected.
    const strip = document.createElement('div');
    strip.setAttribute('data-sheet', 'range-notes-strip');
    strip.className = 'shrink-0 border-t border-base-300 bg-base-100 px-3 py-1.5 text-sm max-h-32 overflow-auto';
    strip.hidden = true;
    root.querySelector('[data-sheet="stage"]')?.after(strip);
    let unread = '';   // what the strip and the panel say when the notes did not read, or ''
    const failed = (what, e) => {
      window.__note?.(e, { where: 'kits/viewer-sheet.js', why: 'The range notes on ' + f.name + ' are not shown' });
      if (stale()) return;
      unread = what + ': ' + (e?.message || e);
      strip.hidden = false;
      strip.innerHTML = `<p class="py-0.5 text-error break-words">${esc(unread)}</p>`;
    };
    try {
      if (!window.RangeNotes) await this.loadLib('kits/range-notes.js');
      if (!window.Notes) await this.loadLib('kits/notes.js');
    } catch (e) { failed('Could not load the range notes', e); return null; }
    if (stale()) return null;
    const R = window.RangeNotes, N = window.Notes;
    const token = () => !!window.GH.token();
    const REG = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
    const reg = () => new window.GH({ token: window.TOKEN, repo: REG(), ref: 'main' });
    const file = { repo: f.repo, path: f.name };
    let notes = [];

    // The mark: a violet corner, top left, apart from Excel's own marks on
    // the right. A background image, so it neither needs the cell positioned
    // nor takes the pseudo-elements the sheet's own marks use.
    if (!document.getElementById('range-notes-css')) {
      const st = document.createElement('style');
      st.id = 'range-notes-css';
      st.textContent = 'td[data-rn]{background-image:linear-gradient(135deg,#7c3aed 0 6px,transparent 6px)!important}';
      document.head.append(st);
    }

    // A sheet's layout: the drawn one's when it is drawn, else laid out once
    // from the workbook (without text measuring, which only moves overflow).
    const laid = new Map();
    const layoutOf = (sheet) => {
      const { layout, name } = ctx();
      if (layout && sheet === name) return layout;
      if (laid.has(sheet)) return laid.get(sheet);
      const hit = book?.sheets?.find(x => (x.s.name || x.key) === sheet);
      let out = null;
      try { out = hit && window.xlsxKit?.sheetLayout ? window.xlsxKit.sheetLayout(hit.s, book.xl) : null; } catch { out = null; }
      laid.set(sheet, out);
      return out;
    };
    // The shown text of a range, as rows of cells; null when its sheet
    // cannot be laid out (gone from the file, or no workbook given).
    const rowsOf = (q) => {
      const layout = layoutOf(q.sheet);
      if (!layout) return null;
      const out = [];
      for (const row of layout.rows || []) {
        if (row.row < q.r1 || row.row > q.r2) continue;
        const by = new Map(row.cells.map(c => [c.col, c.text ?? '']));
        const line = [];
        for (let c = q.c1; c <= q.c2; c++) line.push(by.get(c) ?? '');
        out.push(line);
      }
      return out;
    };
    const textOf = (list) => R.block(list, { ...file, now: rowsOf });

    // ---- the marks ----
    const mark = () => {
      if (stale()) return;
      const { name } = ctx();
      for (const td of pane.querySelectorAll('td[data-rn]')) {
        td.removeAttribute('data-rn');
        if (td.hasAttribute('data-rn-tip')) {
          const was = td.getAttribute('data-rn-tip');
          if (was) td.setAttribute('data-title-tip', was); else td.removeAttribute('data-title-tip');
          td.removeAttribute('data-rn-tip');
        }
      }
      const here = notes.filter(n => n.range.sheet === name);
      if (!here.length) return;
      for (const td of pane.querySelectorAll('td[data-c]')) {
        const m = /^([A-Z]+)(\d+)$/.exec(td.getAttribute('data-c'));
        if (!m) continue;
        const r = +m[2], c = R.colOf(m[1]);
        const r2 = r + (td.rowSpan || 1) - 1, c2 = c + (td.colSpan || 1) - 1;
        const on = here.filter(n => R.meets(n.range, name, { r1: r, r2, c1: c, c2 }));
        if (!on.length) continue;
        td.setAttribute('data-rn', String(on.length));
        const own = td.getAttribute('data-title-tip') || '';
        td.setAttribute('data-rn-tip', own);
        const said = on.map(n => `${n.author}, ${String(n.at).slice(0, 10)} (${n.range.address}): ${n.text}`).join('\n\n');
        td.setAttribute('data-title-tip', own ? own + '\n\n' + said : said);
      }
    };

    // ---- the counts on the sheet tabs ----
    const count = () => {
      for (const b of book?.tabs?.querySelectorAll('[role="tab"][data-sheet-name]') || []) {
        const n = notes.filter(x => x.range.sheet === b.dataset.sheetName).length;
        let tag = b.querySelector('[data-rn-count]');
        if (!n) { tag?.remove(); continue; }
        if (!tag) {
          tag = document.createElement('span');
          tag.setAttribute('data-rn-count', '');
          tag.className = 'badge badge-xs ml-1.5 border-0 bg-[#7c3aed] text-white font-normal no-underline';
          b.append(tag);
        }
        tag.textContent = String(n);
        tag.setAttribute('aria-label', window.plural(n, 'range note'));
      }
    };

    // ---- the strip a tap opens ----
    let picked = null;
    const tapped = (q) => {
      picked = q;
      if (unread) return;
      const on = q ? notes.filter(n => R.meets(n.range, q.sheet, q)) : [];
      strip.hidden = !on.length;
      strip.innerHTML = on.map(n => `<div class="py-0.5"><i class="ph ph-note text-[#7c3aed]"></i> ` +
        `<span class="font-mono text-xs text-base-content/60">${esc(n.range.address)}</span> ` +
        `<span class="text-base-content/60">${esc(n.author)}:</span> ${esc(n.text)}</div>`).join('');
    };
    host.root?.addEventListener('sheet-select', (e) => tapped(e.detail), { signal: host.signal });

    // ---- the composer ----
    const composer = document.createElement('div');
    composer.setAttribute('data-sheet', 'range-note-composer');
    composer.className = 'absolute left-1/2 top-12 z-20 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 rounded-box border border-base-300 bg-base-100 p-3 shadow-lg';
    composer.hidden = true;
    composer.innerHTML = `<div class="mb-1.5 text-sm"><i class="ph ph-note-pencil"></i> Note on <span data-rn="at" class="font-mono"></span></div>` +
      `<textarea data-rn="text" rows="3" class="textarea textarea-bordered w-full text-sm" placeholder="What should a reader of these cells know?"></textarea>` +
      `<p data-rn="msg" class="mt-1 text-xs text-base-content/60"></p>` +
      `<div class="mt-2 flex justify-end gap-2"><button type="button" data-rn="cancel" class="btn btn-ghost btn-sm">Cancel</button>` +
      `<button type="button" data-rn="save" class="btn btn-primary btn-sm">Save note</button></div>`;
    root.classList.add('relative');
    root.append(composer);
    const part = (k) => composer.querySelector(`[data-rn="${k}"]`);
    let target = null;
    const compose = (q) => {
      target = q;
      part('at').textContent = `${q.sheet}!${q.address}`;
      const ok = token();
      part('text').disabled = !ok;
      part('save').disabled = !ok;
      part('text').value = '';
      part('msg').className = 'mt-1 text-xs text-base-content/60';
      part('msg').textContent = ok ? 'Saved to the notes store with the cells’ values, so a reader can see when they change.'
        : 'Adding a note needs a GitHub token: set one under Repos, top right.';
      composer.hidden = false;
      if (ok) part('text').focus();
    };
    part('cancel').addEventListener('click', () => { composer.hidden = true; });
    part('save').addEventListener('click', async () => {
      const text = part('text').value.trim();
      if (!text || !target) return;
      const btn = part('save');
      btn.disabled = true;
      try {
        const gh = reg();
        const author = await N.author(gh);
        const rows = rowsOf(target) || [];
        const note = N.make({ about: R.subject({ ...file, sheet: target.sheet, address: target.address }), text, author, anchor: R.quote(rows) });
        take(await N.append(gh, note));
        composer.hidden = true;
      } catch (e) {
        part('msg').className = 'mt-1 text-xs text-error';
        part('msg').textContent = 'Not saved: ' + (e?.message || String(e));
      } finally { btn.disabled = false; }
    });

    // ---- the panel: every range note on the file ----
    const panel = document.createElement('div');
    panel.className = 'absolute inset-0 z-10 overflow-auto bg-base-100 hidden';
    panel.setAttribute('data-sheet', 'range-notes');
    root.append(panel);
    const btn = this.headerBtn('ph-notepad', 'Range notes on this file', () => {
      panel.classList.toggle('hidden');
      btn.classList.toggle('text-primary', !panel.classList.contains('hidden'));
    });
    host?.controls?.append(btn);
    const drawPanel = () => {
      const label = unread || `Range notes on this file (${notes.length})`;
      btn.dataset.titleTip = label;
      btn.setAttribute('aria-label', label);
      panel.innerHTML = `<div class="flex items-center gap-2 border-b border-base-200 px-3 py-2 text-sm">` +
        `<span class="font-medium">Range notes</span><span class="text-base-content/50">${unread ? '' : notes.length}</span><span class="grow"></span>` +
        (notes.length ? `<button type="button" data-rn="all" class="btn btn-ghost btn-xs"><i class="ph ph-copy"></i> Copy all</button>` : '') + `</div>` +
        (!token() ? `<p class="px-3 py-4 text-sm text-base-content/60">Reading range notes needs a GitHub token: set one under Repos, top right.</p>`
        : unread ? `<p class="px-3 py-4 text-sm text-error break-words">${esc(unread)}</p>`
        : !notes.length ? `<p class="px-3 py-4 text-sm text-base-content/60">No range notes yet. Select cells, then right-click (or use the copy button over the sheet) and choose Add note.</p>`
        : `<table class="w-full text-sm">${notes.map((n, i) => {
          const rows = rowsOf(n.range);
          const moved = rows && R.changed(n, rows);
          return `<tr class="border-b border-base-200 align-top hover:bg-base-200 cursor-pointer" data-rn-row="${i}">
            <td class="py-1.5 pl-3 pr-2 whitespace-nowrap font-mono text-xs text-base-content/60">${esc(n.range.sheet)}!${esc(n.range.address)}</td>
            <td class="py-1.5 pr-3"><span class="text-base-content/60">${esc(n.author)} · ${esc(String(n.at).slice(0, 10))}</span> ${esc(n.text)}${
              moved ? ' <span class="badge badge-warning badge-xs">cells changed</span>' : ''}</td></tr>`;
        }).join('')}</table>`);
    };
    panel.addEventListener('click', async (e) => {
      if (e.target.closest('[data-rn="all"]')) {
        const b = e.target.closest('[data-rn="all"]');
        const ok = await window.copy.text(textOf(notes));
        b.innerHTML = ok ? '<i class="ph ph-check"></i> Copied' : '<i class="ph ph-warning"></i> Copy failed';
        return;
      }
      const row = e.target.closest('[data-rn-row]');
      const n = row && notes[Number(row.getAttribute('data-rn-row'))];
      if (!n) return;
      panel.classList.add('hidden');
      btn.classList.remove('text-primary');
      await locate({ sheet: n.range.sheet, cell: n.range.address.split(':')[0], to: n.range.address.split(':')[1] });
    });

    // ---- the store ----
    const take = (all) => {
      if (stale()) return;
      unread = '';
      notes = R.onFile(all, file.repo, file.path);
      mark();
      count();
      drawPanel();
      tapped(picked);
    };
    window.addEventListener('notes:changed', (e) => { if (e.detail?.repo === REG()) take(e.detail.notes); }, { signal: host.signal });
    drawPanel();
    if (token()) N.load(reg()).catch((e) => { failed('Could not read the range notes', e); if (!stale()) drawPanel(); });

    return {
      mark,
      // The selection menu's items: Add note always, Copy notes when some
      // note meets the selection.
      items: (q) => {
        if (!q) return [];
        const on = notes.filter(n => R.meets(n.range, q.sheet, q));
        return [
          { heading: 'Notes' },
          { label: 'Add note', icon: 'ph-note-pencil', run: () => compose(q) },
          ...(on.length ? [{ label: `Copy notes (${on.length})`, icon: 'ph-copy',
            run: () => window.copy.text(textOf(on)).then(ok => ok ? 'Copied' : 'Copy failed') }] : []),
        ];
      },
      notes: () => notes,
    };
  },
});
