// kits/viewer-grid.js: the viewer's Grid mode, a workbook's sheet as data
// (window.ViewerGrid): one row per row, one column per column, to sort and filter.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/viewer-workbook.js opens the file.
window.ViewerGrid = (ViewRegistry) => ({
  modes: {
    xlsx: {
      // THE SAME WORKBOOK AS DATA: one row per row, one column per column,
      // sortable and filterable. It was the only workbook view until
      // 2026-09-04, and it stays because a sheet that IS a table is better read
      // this way than as a picture of one.
      //
      // Not `exclusive`, because the sheet module above is: two exclusive
      // modules testing the same extension would make resolveDefaultMode's
      // "take the first" arbitrary. `claims` is how it takes the default back
      // for the one case that is genuinely its own, a narrowed reference.
      //
      // Keeps the id `xlsx`, which is a host contract rather than a name: a
      // page contributes options per module id (home's submittal page passes
      // `xlsx: { filter }` for `?col=&find=` references), and renaming it would
      // silently drop the narrowing on the floor.
      render: () => `<div data-xlsx="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-xlsx="tabs" role="tablist" class="tabs tabs-lift tabs-sm sm:tabs-md sm:[--tab-height:2.25rem] [&>.tab]:shrink-0 [&>.tab]:whitespace-nowrap hidden shrink-0 items-end px-2 pt-1.5 bg-base-200"></div>
        <div data-xlsx="stage" class="flex-1 min-h-0 relative">
          <div data-xlsx="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the workbook…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-xlsx="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-xlsx="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;

        // Same guard the pdf module carries, for the same reason: switching
        // rows in a list is faster than fetching and unzipping a workbook, so a
        // superseded render must stop rather than paint the previous file's
        // sheets over the current one. Per viewer, not per page: see _afterSeq.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          // kits/row-menu.js gives each sheet's grid its column and row menus.
          const [{ xl, sheets }] = await Promise.all([
            ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg)),
            window.rowMenu ? null : ViewRegistry.loadLib('kits/row-menu.js').catch(() => {}),
          ]);
          if (stale()) return;
          if (!sheets.length) return fail('That workbook has no worksheets.');

          msg.remove();
          const target = document.createElement('div');
          target.className = 'absolute inset-0';
          stage.replaceChildren(target);

          let table = null;
          let current = -1;
          // WHEN THE ROWS EXIST, which is not when the table is constructed.
          // Tabulator builds asynchronously, so a host calling locate() the
          // moment show() resolves asked a table with no rows in it and was
          // told the cite missed. Raced against a timeout so a build that never
          // completes cannot hang the caller instead.
          let built = Promise.resolve();
          const show = (i) => {
            const { key, s } = sheets[i];
            current = i;
            [...tabs.children].forEach((b, n) => b.classList.toggle('tab-active', n === i));
            // Formatted values: xl carries the number formats, so a date column
            // reads as dates rather than as five-digit serials and a currency
            // column reads as money.
            const rows = window.xlsxKit.sheetRows(s, xl);
            table?.destroy();
            table = null;
            if (!rows.length) {
              target.innerHTML = `<div class="p-4 text-sm text-base-content/50">${ViewRegistry.esc(s.name || key)} is empty.</div>`;
              return;
            }
            target.replaceChildren();
            try {
              const config = {
                data: rows,
                // NOT autoColumns, which builds fields from data[0] ALONE. A
                // sheet whose first row is a title in column A got a
                // one-column grid and silently dropped every other column:
                // the WaTech IT workbook drew its year header as FY2027,
                // FY2030, FY2031 because E and F were missing from row 1, and
                // the prioritization worksheet's instructions, all of which
                // live in column B, did not appear at all.
                columns: ViewRegistry.sheetFields(rows).map(field => ({
                  title: field, field,
                  headerFilter: 'input',
                  // Without a cap, layout:'fitData' sizes a column to its
                  // longest cell: one 300-character sentence in column A made
                  // the DP Addendum 5,647px wide and pushed B through M off
                  // the right edge behind a scrollbar nobody finds.
                  maxWidth: 420,
                  tooltip: ViewRegistry.plainTip,
                })),
                layout: 'fitData',
                height: '100%',
                // Applied to every sheet, not only the one the reference
                // opened on: a column the sheet does not have is a no-op in
                // Tabulator, so this narrows wherever it means something and
                // is silent everywhere else.
                ...ViewRegistry.headerFilter(host.opts),
              };
              table = window.rowMenu?.grid
                ? window.rowMenu.grid(target, config, { noun: 'row' })
                : new Tabulator(target, config);
              built = Promise.race([
                new Promise(r => table.on('tableBuilt', r)),
                new Promise(r => setTimeout(r, 2000)),
              ]);
              ViewRegistry.showHeaderFilter(table, host.opts);
            } catch (e) {
              target.innerHTML = `<div class="p-4 text-error font-mono text-sm">Could not draw that sheet: ${ViewRegistry.esc(e.message)}</div>`;
            }
          };

          // THE GRID'S ANSWER TO THE SAME CONTRACT, at the granularity it has.
          // A cell is a Tabulator div this cannot address, so a cite lands on
          // the ROW and says so by returning the row rather than the cell. A
          // host that switched modes keeps a working cite instead of a silent
          // one, which is the whole reason both modes publish the same thing.
          const locate = async (address) => {
            if (stale() || !table) return null;
            const want = ViewRegistry.readPlace(address, sheets);
            let idx = current < 0 ? 0 : current;
            if (want.sheet) {
              const n = ViewRegistry.sheetIndex(sheets, want.sheet);
              if (n < 0) return null;
              idx = n;
            }
            if (idx !== current) show(idx);
            await built;
            if (stale()) return null;
            const here = sheets[idx].s.name || sheets[idx].key;

            let n = want.cell ? Number(/(\d+)$/.exec(want.cell)?.[1]) : 0;
            if (!n && want.text) {
              const needle = ViewRegistry.normText(want.text);
              const hit = table.getRows().find(r => Object.values(r.getData())
                .some(v => ViewRegistry.normText(v).includes(needle)));
              n = hit ? hit.getData().Row : 0;
            }
            if (!n) return { sheet: here, cell: null };
            const row = table.getRows().find(r => r.getData().Row === n);
            if (!row) return { sheet: here, cell: null };
            try { row.scrollTo(); } catch (e) { /* a table still building */ }
            const el = row.getElement();
            target.querySelectorAll('.landed').forEach(x => x.classList.remove('landed'));
            el.classList.add('landed');
            setTimeout(() => el.classList.remove('landed'), 4000);
            return { sheet: here, cell: 'A' + n, row: n };
          };

          host.onLeave?.(() => table?.destroy());
          ViewRegistry.mountSheetTabs(tabs, sheets, show);
          ViewRegistry.publishSheets(host, sheets, show, stale, locate);

          // THE FIRST SHEET IS DRAWN INSIDE THIS MOUNT, not on a frame left
          // running after it. The frame itself stays, because Tabulator sizes
          // off its container and the container has not been laid out until it
          // runs; what changed is that this function does not return until the
          // draw is done. Left unawaited, a host selecting a sheet the moment
          // show() resolved was overwritten by a frame that had not fired yet:
          // it asked for sheet 2, got sheet 0 under sheet 2's heading, and the
          // only thing keeping that from happening was the 100ms interval of
          // the poll the host used instead of awaiting.
          await new Promise(r => requestAnimationFrame(r));
          if (!stale()) show(0);
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },
});
