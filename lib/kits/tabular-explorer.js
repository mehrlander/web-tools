// tabular-explorer.js: Exploratory Data Analysis (EDA) and immersive
// inspection for tabular data (CSV, TSV, JSON rows).
//
// Bridges the gap between a raw grid and a full transformation pipeline:
//   - Columns: one pill per column over the table, or a list docked at its left
//            edge from NARROW_PX of the explorer's width. A column's card gives
//            its fill, spread and values, and filters by them.
//   - Pivot: a column placed in Rows, Across or Value, from its card or by
//            dragging it, opens a pivot under the table. The column filters
//            narrow the table and the pivot together, and a tap on a figure
//            shows the rows behind it.
//   - Row detail: the selected row's record, under the table by default
//            (kits/grid-detail.js). A swipe there moves the selection.
//
// Usage:
//   window.TabularExplorer.mount(container, {
//     rows,          // [{}], raw record array
//     columns,       // optional [{ field, title, ... }]
//     name,          // file name for titles & downloads
//     opts,          // optional { filter, onWorkbench, filtersFrom, pivot, ... }; `pivot`
//                    // is a PivotFields state to open on.
//   }) -> { destroy, dock(on), fit(width), place(field, zone),
//           remove(field, zone), state(), ... }
//   window.TabularExplorer.PivotFields  -> the pivot pane's pure field state
(() => {
  const h = (...a) => window.h(...a), esc = (s) => window.esc(s);

  // The profile and the pivot are computed by kits/table-stats.js
  // (window.TableStats), which the workbench's Profile and Pivot read too.
  // Fetched at load; the viewer, which mounts this, awaits it first.
  const ghRef = typeof gh !== 'undefined' ? gh : (window.gh || null);
  if (!window.TableStats && ghRef?.load) ghRef.load('kits/table-stats.js').catch(() => {});

  const fmtNum = (n, dec = 2) => {
    if (n == null || isNaN(n)) return '';
    const abs = Math.abs(n);
    const str = abs.toLocaleString(undefined, {
      minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
      maximumFractionDigits: dec,
    });
    return n < 0 ? `(${str})` : str;
  };

  const fmtPct = (p) => `${Math.round(p * 100)}%`;
  // A count of different values the profile stopped counting says so.
  const fmtDistinct = (col, less = 0) => (col.distinctCount - less).toLocaleString() + (col.distinctCapped ? '+' : '');

  // ---- Docked panes (inquiry table-panes-8u6kh9) ---------------------------
  //
  // From NARROW_PX of the explorer's own width the columns are a list docked at
  // the table's left edge, which collapses to a strip of pills over it; below
  // that width they are the strip. The pivot pane's zones (rows, across, value)
  // take the fields. The drags are kits/pill-drag.js, the splits
  // kits/drag-splitter.js.
  const NARROW_PX = 560; // measured on the explorer: below it the list is a strip of pills
  const ROLE = { rows: 'Rows', cols: 'Across', value: 'Value', filters: 'Filter' };
  const ROLE_ICON = { rows: 'ph-rows', cols: 'ph-columns', value: 'ph-sigma', filters: 'ph-funnel' };
  const PIVOT_ZONES = ['rows', 'cols', 'value', 'filters'];
  const DOCK_KEY = 'tabular-explorer.dock';
  // The row detail opens under the table unless the reader turned it off, or
  // the explorer is shorter than this.
  const ROW_KEY = 'tabular-explorer.row-detail', TALL_PX = 360;
  let mountSeq = 0;

  // The pivot pane's fields, as pure state: what each drop does. A field
  // holds one of rows, across and value at a time; a filter rides beside any
  // of them, as in pivot-concepts.html. A value that is not a number counts
  // rows.
  const PivotFields = {
    blank: () => ({ rows: [], cols: [], value: null, agg: 'sum', filters: [], excluded: {}, ranges: {}, only: {}, text: {} }),
    roleOf: (s, f) => s.rows.includes(f) ? 'rows' : s.cols.includes(f) ? 'cols' : s.value === f ? 'value' : null,
    list: (s, zone) => zone === 'value' ? (s.value ? [s.value] : []) : s[zone],
    isEmpty: (s) => !s.rows.length && !s.cols.length && !s.value && !s.filters.length,
    copy: (s) => ({
      ...s,
      rows: [...s.rows],
      cols: [...s.cols],
      filters: [...s.filters],
      excluded: Object.fromEntries(Object.entries(s.excluded || {}).map(([k, v]) => [k, [...v]])),
      ranges: Object.fromEntries(Object.entries(s.ranges || {}).map(([k, v]) => [k, { ...v }])),
      only: Object.fromEntries(Object.entries(s.only || {}).map(([k, v]) => [k, [...v]])),
      text: { ...s.text },
    }),
    place(s, field, zone, isNum = false) {
      const n = PivotFields.copy(s);
      if (!PIVOT_ZONES.includes(zone)) return n;
      if (zone === 'filters') { if (!n.filters.includes(field)) n.filters.push(field); return n; }
      n.rows = n.rows.filter(x => x !== field);
      n.cols = n.cols.filter(x => x !== field);
      if (n.value === field) n.value = null;
      if (zone === 'value') {
        n.value = field;
        n.agg = isNum ? (n.agg === 'count' ? 'sum' : n.agg) : 'count';
      } else n[zone].push(field);
      return n;
    },
    remove(s, field, zone) {
      const n = PivotFields.copy(s);
      if (zone === 'filters') {
        n.filters = n.filters.filter(x => x !== field);
        delete n.excluded[field];
        delete n.ranges[field];
        return n;
      }
      n.rows = n.rows.filter(x => x !== field);
      n.cols = n.cols.filter(x => x !== field);
      if (n.value === field) n.value = null;
      return n;
    },
    // A drop from one of the pane's zones onto another moves the field.
    move(s, field, from, zone, isNum = false) {
      const left = PIVOT_ZONES.includes(from) && from !== zone ? PivotFields.remove(s, field, from) : s;
      return PivotFields.place(left, field, zone, isNum);
    },
    toggleExclude(s, field, value) {
      const n = PivotFields.copy(s);
      const set = new Set(n.excluded[field] || []);
      const v = String(value ?? '');
      if (set.has(v)) set.delete(v); else set.add(v);
      if (set.size) n.excluded[field] = [...set].sort();
      else delete n.excluded[field];
      return n;
    },
    setExcluded(s, field, values) {
      const n = PivotFields.copy(s);
      const arr = [...new Set((values || []).map((v) => String(v ?? '')))].sort();
      if (arr.length) n.excluded[field] = arr;
      else delete n.excluded[field];
      return n;
    },
    setRange(s, field, bound, val) {
      const n = PivotFields.copy(s);
      const cur = { ...(n.ranges[field] || {}) };
      const num = val === '' || val == null ? null : Number(val);
      cur[bound] = num != null && Number.isFinite(num) ? num : null;
      if (cur.lo == null && cur.hi == null) delete n.ranges[field];
      else n.ranges[field] = cur;
      return n;
    },
    // The values a column is narrowed to, and the text its values must hold.
    setOnly(s, field, values) {
      const n = PivotFields.copy(s);
      delete n.excluded[field];
      if (values?.length) n.only[field] = [...new Set(values.map((v) => String(v ?? '')))];
      else delete n.only[field];
      return n;
    },
    setText(s, field, want) {
      const n = PivotFields.copy(s);
      if (want) n.text[field] = String(want); else delete n.text[field];
      return n;
    },
    unfilter(s, field = null) {
      const n = PivotFields.copy(s);
      for (const k of ['excluded', 'ranges', 'only', 'text']) { if (field == null) n[k] = {}; else delete n[k][field]; }
      return n;
    },
    isFiltered(s, field) {
      if (s.only?.[field]?.length || s.text?.[field]) return true;
      if (s.excluded?.[field]?.length) return true;
      const g = s.ranges?.[field];
      return !!(g && (g.lo != null || g.hi != null));
    },
    filterBadge(s, field, allValues = []) {
      const only = s.only?.[field];
      if (only?.length) return only.length > 1 ? String(only.length) : only[0] || '(blank)';
      if (s.text?.[field]) return '“' + s.text[field] + '”';
      const g = s.ranges?.[field];
      if (g && (g.lo != null || g.hi != null)) {
        return (g.lo != null ? '≥' + g.lo : '') + (g.lo != null && g.hi != null ? ' ' : '') + (g.hi != null ? '≤' + g.hi : '');
      }
      const total = allValues.length;
      const ex = s.excluded?.[field]?.length || 0;
      if (!ex) return '';
      return total > 0 ? Math.max(0, total - ex) + '/' + total : '−' + ex;
    },
    // Filters by any field carrying excluded or range state (regardless of zone).
    keep(s, rows) {
      const exKeys = Object.keys(s.excluded || {}).filter((f) => s.excluded[f]?.length);
      const rangeKeys = Object.keys(s.ranges || {}).filter((f) => s.ranges[f] && (s.ranges[f].lo != null || s.ranges[f].hi != null));
      const only = Object.entries(s.only || {}).filter(([, v]) => v?.length).map(([f, v]) => [f, new Set(v.map((x) => x.trim()))]);
      const text = Object.entries(s.text || {}).filter(([, v]) => v).map(([f, v]) => [f, v.toLowerCase()]);
      if (!exKeys.length && !rangeKeys.length && !only.length && !text.length) return rows;
      const exSets = Object.fromEntries(exKeys.map((f) => [f, new Set(s.excluded[f])]));
      const parseNum = window.TableStats?.parseNum || ((v) => { const n = Number(v); return Number.isFinite(n) ? n : null; });
      return rows.filter((r) => {
        if (!only.every(([f, set]) => set.has(String(r[f] ?? '').trim()))) return false;
        if (!text.every(([f, want]) => String(r[f] ?? '').toLowerCase().includes(want))) return false;
        if (!exKeys.every((f) => !exSets[f].has(String(r[f] ?? '')))) return false;
        if (!rangeKeys.every((f) => {
          const g = s.ranges[f], v = parseNum(r[f]);
          if (v === null) return false;
          return (g.lo == null || v >= g.lo) && (g.hi == null || v <= g.hi);
        })) return false;
        return true;
      });
    },
    cfg(s) {
      const agg = s.value ? s.agg : 'count';
      return { rows: [...s.rows], cols: [...s.cols], measure: agg === 'count' ? null : s.value, agg };
    },
  };

  // ---- TabularExplorer Component -------------------------------------------
  const TabularExplorer = {
    mount(container, { rows = [], columns = null, name = 'data.csv', opts = {} } = {}) {
      const profile = window.TableStats.profile(rows, { ...opts, columns });
      const columnTitle = field => profile.columns.find(c => c.name === field)?.title ?? field;
      let hideEmptyCols = false;
      let selectedColName = profile.columns[0]?.name || null;

      // Root shell
      const root = h('div', { class: 'tabular-explorer flex flex-col h-full w-full min-w-0 overflow-hidden bg-base-100 text-base-content' });
      container.replaceChildren(root);

      // Header bar: the columns as pills on the left, the actions on the right.
      const header = h('div', { class: 'shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-base-300 bg-base-200/60 select-none' });
      const colStrip = h('div', { class: 'flex-1 min-w-0 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] -my-1 py-1', 'data-pane': 'strip' });
      const actionGroup = h('div', { class: 'shrink-0 flex items-center gap-1' });
      header.append(colStrip, actionGroup);
      root.append(header);

      // Main content view stages
      const stage = h('div', { class: 'flex-1 min-h-0 relative overflow-hidden' });
      root.append(stage);

      const dataStage = h('div', { class: 'absolute inset-0 flex flex-col' });
      stage.append(dataStage);

      const colScope = `tabx-${++mountSeq}-col`;

      // ---- DATA VIEW (Tabulator) --------------------------------------------
      // The Data stage: the docked Columns pane, its splitter and the table on
      // one row; the pivot pane and its splitter under them. The edge zones
      // lie over the table and show only while a pill of their scope is up.
      const EDGE = 'absolute z-20 hidden data-[pill-armed]:flex items-center justify-center gap-1.5 border-2 border-dashed border-primary/50 bg-primary/10 text-primary text-xs font-medium data-[pill-over]:border-solid data-[pill-over]:bg-primary/25';
      const mainRow = h('div', { class: 'flex-1 min-h-0 flex relative' });
      const sidePane = h('div', { class: 'hidden shrink-0 min-w-44 min-h-0 flex-col bg-base-100 border-r border-base-300', 'data-pane': 'columns' });
      // drag-splitter.js styles its handle unlayered, so a wrapper hides it.
      const sideSplit = h('div', { class: 'hidden shrink-0' });
      const sideHandle = h('div', { class: 'h-full w-2' });
      sideSplit.append(sideHandle);
      const tableWrap = h('div', { class: 'flex-1 min-w-0 min-h-0' });
      const tableTarget = h('div', { class: 'h-full w-full' });
      tableWrap.append(tableTarget);
      const openZone = h('div', { class: `${EDGE} inset-x-0 bottom-0 h-16`, 'data-pill-zone': 'open', 'data-pill-scope': colScope },
        h('i', { class: 'ph ph-rows text-xl' }), h('span', { text: 'Pivot by this' }));
      mainRow.append(tableWrap, openZone);
      const pivotSplit = h('div', { class: 'hidden shrink-0' });
      const pivotHandle = h('div', { class: 'w-full h-2' });
      pivotSplit.append(pivotHandle);
      const pivotPane = h('div', { class: 'hidden shrink-0 min-h-28 flex-col border-t border-base-300 bg-base-100', 'data-pane': 'pivot' });
      // The selected row's record under the table (kits/grid-detail.js).
      const rowSplit = h('div', { class: 'hidden shrink-0' });
      const rowHandle = h('div', { class: 'w-full h-2' });
      rowSplit.append(rowHandle);
      const rowPane = h('div', { class: 'hidden shrink-0 min-h-28 border-t border-base-300 bg-base-100', 'data-pane': 'row' });
      const lowBar = h('div', { class: 'hidden shrink-0 items-center gap-2 px-2 min-h-9 py-0.5 border-t border-base-300 bg-base-200/60 text-xs select-none' });
      const work = h('div', { class: 'flex-1 min-w-0 min-h-0 flex flex-col' });
      work.append(mainRow, rowSplit, pivotSplit, lowBar, rowPane, pivotPane);
      dataStage.append(sidePane, sideSplit, work);
      dataStage.classList.remove('flex-col');

      let tabulatorInstance = null;
      const emptyColNames = profile.columns.filter(c => c.type === 'empty').map(c => c.name);
      if (typeof Tabulator !== 'undefined') {
        try {
          const config = {
            data: rows,
            // Declared, never Tabulator's own autoColumns: that reads the first
            // record alone and writes a key into the page as markup. A column
            // with nested values names its sorter: Tabulator's guess fails on one.
            columns: (columns || profile.columns.map(c => ({ field: c.name, title: c.title }))).map(c => ({
              ...c, title: esc(c.title ?? c.field), ...(rows.some(r => r?.[c.field] && typeof r[c.field] === 'object') && { sorter: 'string' }),
            })),
            nestedFieldSeparator: false,
            layout: 'fitData',
            height: '100%',
          };
          // The column and row menus (kits/row-menu.js) when a host loaded
          // them: the viewer's table mode does.
          tabulatorInstance = window.rowMenu?.grid
            ? window.rowMenu.grid(tableTarget, config, {
                noun: 'row', deck: { title: name },
              })
            : new Tabulator(tableTarget, config);
          tableTarget.__tabulator = tabulatorInstance;
          tableTarget.tabulator = tabulatorInstance;
          tabulatorInstance.on?.('tableBuilt', applyFilters);
        } catch (e) {
          tableTarget.innerHTML = `<div class="p-4 text-error font-mono text-xs">Error building table: ${esc(e.message)}</div>`;
        }
      }

      function toggleEmptyCols() {
        hideEmptyCols = !hideEmptyCols;
        if (tabulatorInstance) {
          for (const colName of emptyColNames) {
            const col = tabulatorInstance.getColumn(colName);
            if (col) {
              if (hideEmptyCols) col.hide();
              else col.show();
            }
          }
          tabulatorInstance.redraw(true);
        }
        renderHeaderActions();
      }

      // One filter per column, set on its card, and it narrows the table and the
      // pivot together. A figure of the pivot narrows the table further.
      let keptRows = rows;
      function applyFilters() {
        keptRows = PivotFields.keep(pv, rows);
        const kept = keptRows === rows ? null : new Set(keptRows);
        try {
          if (kept || drill) tabulatorInstance.setFilter((d) => (!kept || kept.has(d)) && (!drill || drill.test(d)));
          else tabulatorInstance.clearFilter();
        } catch {}
      }
      function setFilters(next) {
        pv = next; drill = null;
        applyFilters();
        renderStrip(); renderColumnList(); renderHeaderActions();
        const pill = colCardField && [...colStrip.children].find((e) => e.dataset.colPill === colCardField);
        if (pill) colStrip.scrollLeft = Math.min(pill.offsetLeft - colStrip.offsetLeft, Math.max(colStrip.scrollLeft, pill.offsetLeft - colStrip.offsetLeft + pill.offsetWidth - colStrip.clientWidth));
        renderLowBar(pivotOpen());
        if (pivotOpen()) renderPivotPane();
      }
      function filterByColumnValue(colName, value) {
        setFilters(PivotFields.setOnly(PivotFields.unfilter(pv, colName), colName, [value]));
      }

      // ---- HEADER ACTIONS ---------------------------------------------------
      function renderHeaderActions() {
        actionGroup.replaceChildren();

        // 1. Card button for browsing records as cards, with its row count. The
        // row detail's head row has the same button, so one shows at a time.
        const btnRecords = h('button', {
          type: 'button',
          class: 'shrink-0 btn btn-xs btn-ghost gap-1 px-1.5 font-normal text-base-content/80 hover:text-base-content',
          'data-title-tip': `Browse ${profile.rowCount.toLocaleString()} rows as cards`,
          'aria-label': `Browse ${profile.rowCount.toLocaleString()} rows as cards`,
          onClick: async () => {
            if (window.recordDeck && tabulatorInstance) {
              window.recordDeck.fromGrid(tabulatorInstance, { title: name });
            } else if (window.swipeDeck?.entry) {
              try {
                if (!window.recordDeck) await ViewRegistry?.loadLib?.('kits/record-deck.js');
                window.recordDeck?.fromGrid(tabulatorInstance, { title: name });
              } catch (e) { console.warn(e); }
            }
          },
        }, h('i', { class: 'ph ph-cards-three text-sm' }),
           h('span', { class: 'tabular-nums max-sm:hidden', text: window.plural(profile.rowCount, 'row') }));
        if (keptRows.length < rows.length) actionGroup.append(h('button', {
          type: 'button', 'data-clear-filters': '', 'aria-label': 'Clear every filter', 'data-title-tip': 'Clear every filter',
          class: 'shrink-0 flex items-center gap-1 rounded-full bg-primary/15 text-primary px-2 py-0.5 pointer-coarse:py-1 text-xs tabular-nums cursor-pointer hover:bg-primary/25',
          onClick: () => { setFilters(PivotFields.unfilter(pv)); closeColCard(); if (docked()) renderSide(); },
        }, `${keptRows.length.toLocaleString()}/${rows.length.toLocaleString()}`, h('i', { class: 'ph ph-x' })));
        else if (!rowOpen()) actionGroup.append(btnRecords);

        if (!narrow && !docked()) actionGroup.append(h('button', {
          type: 'button', class: 'btn btn-xs btn-ghost btn-square cursor-pointer hover:text-primary',
          'aria-label': 'Columns as a list beside the table', 'data-title-tip': 'List beside the table', onClick: () => dockColumns(true),
        }, h('i', { class: 'ph ph-sidebar-simple text-sm' })));

        // 2. Three-dot dropdown menu for secondary options
        const menuDetails = h('details', { class: 'dropdown dropdown-end', 'data-auto-close': '' });
        const menuSummary = h('summary', {
          class: 'btn btn-xs btn-ghost btn-square text-base-content/80 hover:text-base-content list-none cursor-pointer',
          'data-title-tip': 'Options',
          'aria-label': 'Options',
        }, h('i', { class: 'ph ph-dots-three-vertical text-sm' }));

        const menuList = h('ul', { class: 'dropdown-content z-30 menu p-1.5 shadow-lg bg-base-200 rounded-box w-52 text-xs border border-base-300 mt-1' });

        if (rowKits && tall && rows.length > 0) menuList.append(h('li', {},
          h('a', {
            class: 'flex items-center gap-2',
            onClick: () => { menuDetails.removeAttribute('open'); setRowDetail(!rowPref); },
          },
            h('i', { class: 'ph ph-square-split-vertical' }),
            h('span', { text: rowPref ? 'Hide row detail' : 'Show row detail' }))));

        // Toggle empty columns (if empty columns exist)
        if (emptyColNames.length > 0) {
          const itemEmpty = h('li', {},
            h('a', {
              class: 'flex items-center justify-between',
              onClick: (e) => {
                menuDetails.removeAttribute('open');
                toggleEmptyCols();
              },
            },
              h('span', { class: 'flex items-center gap-2' },
                h('i', { class: `ph ${hideEmptyCols ? 'ph-eye' : 'ph-eye-slash'}` }),
                h('span', { text: hideEmptyCols ? 'Show empty columns' : 'Hide empty columns' })
              ),
              h('span', { class: 'badge badge-xs font-mono opacity-70', text: String(emptyColNames.length) })
            )
          );
          menuList.append(itemEmpty);
        }

        // Copy what the grid shows, the same item and words as the column
        // menu's Table section (kits/row-menu.js). Its count is read when
        // the menu opens, since the filters move it while the menu is shut.
        if (tabulatorInstance && window.rowMenu?.copyTableItem) {
          const copyLabel = h('span', { text: 'Copy rows' });
          const copyItem = h('li', {},
            h('a', {
              class: 'flex items-center gap-2',
              onClick: async () => {
                const it = window.rowMenu.copyTableItem(tabulatorInstance);
                if (!it) return;
                const said = await it.run();
                copyLabel.textContent = said;
                setTimeout(() => menuDetails.removeAttribute('open'), 700);
              },
            }, h('i', { class: 'ph ph-table' }), copyLabel)
          );
          menuDetails.addEventListener('toggle', () => {
            if (!menuDetails.open) return;
            const it = window.rowMenu.copyTableItem(tabulatorInstance);
            copyItem.classList.toggle('hidden', !it);
            if (it) copyLabel.textContent = it.label;
          });
          menuList.append(copyItem);
        }

        // Download CSV
        const itemDownload = h('li', {},
          h('a', {
            class: 'flex items-center gap-2',
            onClick: async () => {
              menuDetails.removeAttribute('open');
              if (!window.Csv) await ghRef?.load('kits/csv.js');
              if (!window.io) await ghRef?.load('kits/io.js');
              const lines = [profile.columns.map(c => c.title), ...rows.map(r => profile.columns.map(c => r[c.name]))];
              window.io.save(lines.map(window.Csv.line).join('\n'), name.replace(/\.[^./]*$/, '') + '.csv', 'text/csv;charset=utf-8');
            },
          },
            h('i', { class: 'ph ph-download-simple' }),
            h('span', { text: 'Download CSV' })
          )
        );
        menuList.append(itemDownload);

        // Workbench handoff
        if (opts.onWorkbench) {
          const itemWb = h('li', {},
            h('a', {
              class: 'flex items-center gap-2',
              onClick: (e) => {
                menuDetails.removeAttribute('open');
                opts.onWorkbench(rows, name);
              },
            },
              h('i', { class: 'ph ph-wrench' }),
              h('span', { text: 'Open in Workbench' })
            )
          );
          menuList.append(itemWb);
        }

        menuDetails.append(menuSummary, menuList);
        actionGroup.append(menuDetails);
      }

      // How a number's values spread: ten bins, each naming its range.
      function histogram(st) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 198 48');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('class', 'w-full h-10 block');

        const binW = 18;
        const gap = 2;
        st.bins.forEach((b, i) => {
          const hVal = Math.max(2, Math.round(b.pct * 40));
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', String(i * (binW + gap)));
          rect.setAttribute('y', String(44 - hVal));
          rect.setAttribute('width', String(binW));
          rect.setAttribute('height', String(hVal));
          rect.setAttribute('rx', '1');
          rect.setAttribute('fill', 'currentColor');
          rect.setAttribute('class', b.count > 0 ? 'text-primary opacity-70 hover:opacity-100' : 'text-base-300 opacity-40');

          const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
          title.textContent = `${fmtNum(b.from)} to ${fmtNum(b.to)}: ${b.count} rows`;
          rect.append(title);
          svg.append(rect);
        });
        return h('div', { 'data-diagram': 'viewer-tabular-histogram' }, svg);
      }

      // ---- PIVOT VIEW ---------------------------------------------------------
      //
      // TableStats.pivot computes it, the same engine as the workbench's Pivot,
      // so the two agree on what a number is, what a first look groups by and
      // what an unparseable measure does (it is skipped and counted, never a
      // zero). This draws the leaves under their groups, with a column axis
      // when one is chosen, and the grand total last.
      const P = () => window.TableStats.pivot;
      let pScan = null;

      // The pivot's flat rows, tab-separated.
      async function copyPivotOf(out) {
        if (!out) return false;
        const { cfg, flat, names } = out;
        const cols = [...cfg.rows.map(d => ({ field: d, title: columnTitle(d) })),
          ...[names.rows, ...names.cells, names.value].map(k => ({ field: k, title: k }))];
        const clean = (v) => v == null ? '' : String(v).replace(/[\t\r\n]+/g, ' ');
        const text = [cols.map(c => clean(c.title)), ...flat.map(r => cols.map(c => clean(r[c.field])))]
          .map(r => r.join('\t')).join('\n');
        return window.copy.text(text);
      }

      // The pivot's table: the leaves under
      // their groups, a column axis when one is chosen, the grand total last.
      const drillable = (v) => v === '' || v == null ? '' : ' cursor-pointer hover:text-primary hover:underline';
      const blankKey = (x) => x == null || x === '' ? '(blank)' : String(x);
      function drillTo(cfg, r, key) {
        setDrill({
          label: [...cfg.rows.map(d => r[d]), key].filter(x => x != null && x !== '').join(' · '),
          test: (d) => cfg.rows.every(f => blankKey(d[f]) === String(r[f])) && (key == null || cfg.cols.map(f => blankKey(d[f])).join(' · ') === key),
        });
      }
      function pivotTable(rowsIn, cfg) {
        const res = P().tree(rowsIn, cfg);
        const flat = P().flat(res, cfg);
        const keys = res.colKeys, names = P().names(res, cfg);
        const valueCol = names.value;
        const counting = cfg.agg === 'count';
        const head = counting ? 'Rows' : `${cfg.agg.toUpperCase()} of ${columnTitle(cfg.measure)}`;
        const leaves = flat.filter(r => r[names.level] === cfg.rows.length);
        const total = flat[0];
        const maxAbs = Math.max(...leaves.map(r => Math.abs(r[valueCol] || 0))) || 1;
        const fig = (n) => n === '' ? '' : fmtNum(n, Math.max(2, cfg.dec || 0));

        const table = h('table', { class: 'table table-xs table-pin-rows w-full' });
        table.append(h('thead', {},
          h('tr', { class: 'bg-base-200 text-xs font-semibold' },
            ...cfg.rows.map(d => h('th', { text: columnTitle(d) })),
            // A count's value IS the row count, so the Rows column would say
            // it twice.
            counting ? null : h('th', { class: 'text-right', text: 'Rows' }),
            ...keys.map(k => h('th', { class: 'text-right font-mono', text: k })),
            h('th', { class: 'text-right min-w-[12rem]', text: keys.length ? `${head} (total)` : head })
          )
        ));
        const tbody = h('tbody', {});
        for (const r of leaves) {
          const v = r[valueCol];
          const pct = Math.min(100, Math.round((Math.abs(v) / maxAbs) * 100));
          tbody.append(h('tr', { class: 'hover:bg-base-200/50 transition-colors' },
            ...cfg.rows.map((d, i) => h('td', { class: i ? 'text-base-content/70' : 'font-medium', text: r[d] })),
            counting ? null : h('td', { class: 'text-right font-mono text-base-content/60', text: r[names.rows].toLocaleString() }),
            ...names.cells.map((k, i) => h('td', { class: 'text-right font-mono tabular-nums' + drillable(r[k]), onClick: r[k] === '' ? null : () => drillTo(cfg, r, keys[i]), text: fig(r[k]) })),
            h('td', { class: 'text-right font-mono tabular-nums relative p-0 overflow-hidden' + drillable(v), onClick: () => drillTo(cfg, r, null) },
              h('div', { class: 'absolute inset-y-0 right-0 bg-primary/15 rounded-l', style: `width: ${pct}%` }),
              h('span', { class: `relative px-3 py-1.5 block font-semibold ${v < 0 ? 'text-warning' : 'text-base-content'}`, text: fig(v) })
            )
          ));
        }
        const note = res.skipped ? `${window.plural(res.skipped, 'row')} skipped: no number in ${columnTitle(cfg.measure)}` : `${leaves.length} groups`;
        table.append(tbody, h('tfoot', {},
          h('tr', { class: 'bg-base-200 font-bold border-t-2 border-base-300 text-xs' },
            h('td', { text: 'Grand Total' }),
            ...cfg.rows.slice(1).map((_, i) => h('td', { class: 'font-normal text-base-content/60', text: i === 0 ? note : '' })),
            counting ? null : h('td', { class: 'text-right font-mono', text: total[names.rows].toLocaleString() }),
            ...names.cells.map(k => h('td', { class: 'text-right font-mono', text: fig(total[k]) })),
            h('td', { class: 'text-right font-mono text-primary px-3 py-1.5', text: fig(total[valueCol]) })
          )
        ));
        return { node: table, flat, names, cfg, skipped: res.skipped, note };
      }

      // ---- DOCKED PANES -------------------------------------------------------
      let dockPref = true;
      try { dockPref = window.localStorage?.getItem(DOCK_KEY) !== 'strip'; } catch {}
      let narrow = false, tight = false, dockPct = 26, pivotPct = opts.pivot ? 60 : 40, rowPct = 45;
      let rowPref = true, tall = true, rowDetail = null, rowKits = false;
      try { rowPref = window.localStorage?.getItem(ROW_KEY) !== 'off'; } catch {}
      let pv = PivotFields.copy({ ...PivotFields.blank(), ...opts.pivot,
        ...(opts.filter?.col && opts.filter?.find ? { text: { [opts.filter.col]: String(opts.filter.find) } } : {}) }), paneLast = null;
      const scan = () => (pScan ||= P().scan(rows));
      const isNum = (f) => !!scan().isNum[f];
      const docked = () => dockPref && !narrow;
      const hasPivot = () => pv.rows.length + pv.cols.length > 0 || !!pv.value;
      // One pane under the table: the selected row, or the pivot once one is
      // made. `low` is which of the two shows.
      let low = 'pivot', drill = null;
      const pivotOpen = () => hasPivot() && low === 'pivot';
      function setLow(v) { low = v; applyLayout(); }
      // The rows behind one figure of the pivot: the table keeps those alone.
      function setDrill(d) {
        drill = d; if (d) low = 'row';
        applyFilters();
        applyLayout();
      }
      // The pivot pane takes the same place, so it is open instead of this one.
      const rowOpen = () => rowPref && tall && rowKits && rows.length > 0 && !pivotOpen() && typeof tabulatorInstance?.getRows === 'function';
      function setRowDetail(on) {
        rowPref = !!on;
        try { window.localStorage?.setItem(ROW_KEY, on ? '' : 'off'); } catch {}
        applyLayout();
      }

      function dockColumns(on) {
        if (on && narrow) return;
        dockPref = !!on;
        try { window.localStorage?.setItem(DOCK_KEY, dockPref ? 'columns' : 'strip'); } catch {}
        applyLayout();
      }

      function setPivot(next) {
        pv = next; low = 'pivot';
        drill = null;
        applyFilters();
        applyLayout();
      }
      const placeField = (field, zone, from = '') => setPivot(PivotFields.move(pv, field, from, zone, isNum(field)));
      const removeField = (field, zone) => setPivot(PivotFields.remove(pv, field, zone));

      // Show what the state says.
      function applyLayout() {
        const d = docked(), open = pivotOpen();
        sidePane.classList.toggle('hidden', !d);
        sidePane.classList.toggle('flex', d);
        sidePane.style.width = `${dockPct}%`;
        sideSplit.classList.toggle('hidden', !d);
        if (open) openZone.removeAttribute('data-pill-zone');
        else openZone.setAttribute('data-pill-zone', 'open');
        pivotSplit.classList.toggle('hidden', !open);
        pivotPane.classList.toggle('hidden', !open);
        pivotPane.classList.toggle('flex', open);
        pivotPane.style.height = `${pivotPct}%`;
        const detail = rowOpen();
        rowSplit.classList.toggle('hidden', !detail);
        rowPane.classList.toggle('hidden', !detail);
        rowPane.style.height = `${rowPct}%`;
        if (detail && !rowDetail) rowDetail = window.gridDetail.attach(tabulatorInstance, rowPane, { title: name, at: opts.at });
        else if (!detail && rowDetail) { rowDetail.destroy(); rowDetail = null; }
        header.classList.toggle('hidden', d);
        if (!d) header.append(actionGroup);
        renderStrip(); renderLowBar(open);
        renderHeaderActions();
        if (d) renderSide(); else sidePane.replaceChildren();
        if (open) renderPivotPane(); else { pivotPane.replaceChildren(); paneLast = null; }
        splitters.forEach(s => s.refresh());
        // A table still building has no renderer to redraw, and draws at this
        // layout when it is done.
        requestAnimationFrame(() => { if (tabulatorInstance?.initialized) tabulatorInstance.redraw(true); });
      }

      // The docked list: a row per column, its type glyph, name and fill bar,
      // each row a pill for the pivot pane; the selected column's short card
      // under it.
      // Where a column stands in the pivot, set by a tap; the drag does the same.
      function roleRow(col, after) {
        if (!col) return null;
        const f = col.name, role = PivotFields.roleOf(pv, f);
        return h('div', { class: 'shrink-0 grid grid-cols-3 gap-px rounded-field overflow-hidden border border-base-300 bg-base-300' },
          ...['rows', 'cols', 'value'].map(z => h('button', {
            type: 'button', 'aria-pressed': String(role === z),
            class: `flex items-center justify-center gap-1 py-1 pointer-coarse:py-2 text-xs cursor-pointer ${role === z ? 'bg-primary text-primary-content' : 'bg-base-100 hover:text-primary'}`,
            onClick: () => { if (role === z) removeField(f, z); else placeField(f, z); after(); },
          }, h('i', { class: `ph ${ROLE_ICON[z]} @max-[13rem]:hidden` }), ROLE[z])));
      }
      let colCard = null, colCardField = null;
      const closeColCard = () => { colCard?.classList.add('hidden'); colCardField = null; renderStrip(); };
      const gone = new AbortController(), until = { signal: gone.signal };
      window.document.addEventListener('pointerdown', (e) => {
        if (colCardField && !colCard.contains(e.target) && !e.target.closest?.('[data-col-pill]')) closeColCard();
      }, { capture: true, ...until });
      window.document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && colCardField) closeColCard(); }, until);
      function openColCard(f, anchor = null) {
        if (colCardField === f) return closeColCard();
        if (!colCard) { colCard = h('div', { role: 'dialog', class: 'fixed z-[2147482000] w-72 max-w-[calc(100vw-1rem)] rounded-box border border-base-300 bg-base-100 p-2.5 shadow-lg flex flex-col gap-2 text-sm text-base-content' }); window.document.body.append(colCard); }
        colCardField = f;
        const col = profile.columns.find(c => c.name === f);
        colCard.replaceChildren(roleRow(col, closeColCard), columnCard(col));
        colCard.classList.remove('hidden');
        renderStrip();
        const pill = [...colStrip.querySelectorAll('[data-col-pill]')].find(e => e.dataset.colPill === f);
        window.PanelTip?.place(anchor || pill, colCard, { width: 288, gutter: 8, gap: 6, apply: true });
      }
      // What a column is narrowed to, after its name wherever the name stands.
      const filterMark = (f) => !PivotFields.isFiltered(pv, f) ? null : h('span', { class: 'flex items-center gap-0.5 min-w-0 font-medium' },
        h('i', { class: 'ph-fill ph-funnel text-[10px] shrink-0' }),
        h('span', { class: 'truncate max-w-24', text: PivotFields.filterBadge(pv, f, allValsOf(f)) }));

      // A column's card: how full it is, then the filter its values call for.
      // Numbers take a least and a most; many values, a search over the list;
      // few, the list alone. A tap on a value keeps the rows that hold it.
      const FEW = 8, LISTED = 100;
      function columnCard(col) {
        if (!col) return null;
        const f = col.name, vals = valueCountsOf(f), numeric = col.type === 'numeric';
        const box = (attrs) => h('input', { class: 'input input-xs pointer-coarse:input-sm pointer-coarse:text-base w-full', autocomplete: 'off', ...attrs });
        const list = h('ul', { class: 'flex flex-col max-h-56 overflow-y-auto -mx-1' });
        const picked = () => new Set(pv.only?.[f] || (pv.excluded?.[f]?.length ? vals.map(([v]) => v).filter((v) => isValKept(f, v)) : []));
        function draw() {
          const want = (pv.text?.[f] || '').toLowerCase(), on = picked();
          const hits = vals.filter(([v]) => v.toLowerCase().includes(want));
          const counted = vals.length < rows.length;
          list.replaceChildren(...hits.slice(0, LISTED).map(([v, n]) => h('li', {}, h('button', {
            type: 'button', 'aria-pressed': String(on.has(v)),
            class: `w-full flex items-center gap-2 px-1 py-0.5 pointer-coarse:py-1.5 rounded text-left cursor-pointer ${on.has(v) ? 'bg-primary/15 text-primary font-medium' : 'hover:text-primary'}`,
            onClick: () => {
              const next = picked(); if (next.has(v)) next.delete(v); else next.add(v);
              setFilters(PivotFields.setOnly(pv, f, [...next])); draw();
            },
          }, h('span', { class: `flex-1 min-w-0 truncate ${v ? '' : 'italic opacity-60'}`, text: v || '(blank)' }),
             on.has(v) ? h('i', { class: 'ph ph-check shrink-0' }) : null,
             counted ? h('span', { class: 'shrink-0 font-mono tabular-nums opacity-60', text: n.toLocaleString() }) : null))),
          ...(hits.length > LISTED ? [h('li', { class: 'px-1 py-0.5 opacity-50', text: `+${(hits.length - LISTED).toLocaleString()} more` })] : []));
        }
        const card = h('div', { class: 'flex flex-col gap-2 text-xs' },
          h('div', { class: 'flex items-center gap-1.5 min-w-0' },
            h('i', { class: `ph ${col.icon} shrink-0 ${col.color}`, 'aria-label': col.type }),
            h('span', { class: 'min-w-0 truncate font-semibold', text: col.title }),
            h('span', { class: 'ml-auto shrink-0 opacity-60 tabular-nums', text: `${fmtDistinct(col)} ${col.distinctCount === 1 ? 'value' : 'values'}` }),
            col.nulls ? h('span', { class: 'shrink-0 opacity-60 tabular-nums', text: `${col.nulls.toLocaleString()} blank` }) : null));
        if (numeric && col.numStats) {
          const g = pv.ranges?.[f] || {}, st = col.numStats;
          const bound = (k, edge, label) => box({
            type: 'text', inputmode: 'decimal', 'aria-label': `${label} ${col.title}`, 'data-col-range': k, placeholder: fmtNum(edge), value: g[k] ?? '',
            onInput: (e) => setFilters(PivotFields.setRange(pv, f, k, e.target.value.replace(/[$,\s]/g, ''))),
          });
          card.append(h('div', { class: 'flex items-center gap-1.5' }, bound('lo', st.min, 'Least'), h('span', { class: 'opacity-50', text: 'to' }), bound('hi', st.max, 'Most')),
            histogram(st),
            h('div', { class: 'flex justify-between gap-2 opacity-60 tabular-nums' }, h('span', { text: `median ${fmtNum(st.median)}` }), h('span', { text: `sum ${fmtNum(st.sum)}` })));
        } else if (vals.length > FEW || pv.text?.[f]) card.append(box({
          type: 'search', placeholder: 'Contains', 'aria-label': `${col.title} contains`, 'data-col-text': f, value: pv.text?.[f] || '',
          onInput: (e) => { setFilters(PivotFields.setText(pv, f, e.target.value)); draw(); },
        }));
        if (col.type !== 'text' && col.type !== 'empty' && (!numeric || vals.length <= FEW)) { draw(); card.append(list); }
        return card;
      }
      function renderStrip() {
        const x = colStrip.scrollLeft;
        colStrip.replaceChildren(...profile.columns.map(c => {
          const role = PivotFields.roleOf(pv, c.name), on = colCardField === c.name;
          const look = role ? 'border-primary bg-primary text-primary-content'
            : PivotFields.isFiltered(pv, c.name) ? 'border-primary bg-primary/15 text-primary'
            : on ? 'border-primary text-primary bg-base-100' : 'border-base-300 bg-base-100';
          return h('button', {
            type: 'button', 'data-col-pill': c.name, 'data-pill-drag': c.name, 'data-pill-from': 'list', 'data-pill-scope': colScope,
            class: `shrink-0 flex items-center gap-1 rounded-full border px-2 py-0.5 pointer-coarse:py-1 text-xs cursor-pointer ${look}`,
            onClick: () => openColCard(c.name),
          }, h('i', { class: `ph ${role ? ROLE_ICON[role] : c.icon + ' ' + c.color}` }), c.title, filterMark(c.name));
        }));
        colStrip.scrollLeft = x;
      }
      // Row or Pivot, once there is a pivot; then the rows a figure stands for.
      function renderLowBar(open) {
        const show = hasPivot();
        lowBar.classList.toggle('hidden', !show); lowBar.classList.toggle('flex', show);
        if (!show) return;
        const tab = (v, icon, text) => h('button', { type: 'button', role: 'tab', class: `tab gap-1 ${(open ? 'pivot' : 'row') === v ? 'tab-active' : ''}`, onClick: () => setLow(v) }, h('i', { class: `ph ${icon}` }), text);
        const parts = [h('div', { role: 'tablist', class: 'tabs tabs-box tabs-xs shrink-0' }, tab('row', 'ph-article', 'Row'), tab('pivot', 'ph-table', 'Pivot'))];
        if (drill) parts.push(h('button', { type: 'button', 'aria-label': 'Show every row again', class: 'min-w-0 flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 cursor-pointer', onClick: () => setDrill(null) },
          h('i', { class: 'ph ph-funnel' }), h('span', { class: 'truncate', text: drill.label }), h('i', { class: 'ph ph-x' })));
        lowBar.replaceChildren(...parts);
      }

      function renderSide() {
        const sel = profile.columns.find(c => c.name === selectedColName) || profile.columns[0];
        const head = h('div', { class: 'shrink-0 flex items-center gap-1.5 px-2 py-1 border-b border-base-300 bg-base-200/60 text-xs' },
          h('span', { class: 'min-w-0 flex items-center gap-1.5 font-medium select-none' },
            h('i', { class: 'ph ph-columns', 'aria-label': 'Columns' }), h('span', { class: tight ? 'hidden' : 'truncate', text: 'Columns' }),
             tight ? null : h('span', { class: 'opacity-60 font-mono text-[10px]', text: `(${profile.colCount})` })),
          h('button', {
            type: 'button', class: 'btn btn-ghost btn-xs btn-square shrink-0 ml-auto cursor-pointer hover:text-primary',
            'aria-label': 'Columns as a strip above the table', 'data-title-tip': 'Strip above the table',
            onClick: () => dockColumns(false),
          }, h('i', { class: 'ph ph-sidebar-simple' })), actionGroup);
        sideList = h('ul', { class: 'flex-1 min-h-0 overflow-y-auto py-0.5' });
        const card = h('div', { class: '@container shrink-0 max-h-[60%] overflow-y-auto border-t border-base-300 bg-base-200/40 p-2 flex flex-col gap-2' }, roleRow(sel, () => {}), columnCard(sel));
        sidePane.replaceChildren(head, sideList, card);
        renderColumnList();
      }
      let sideList = null;
      function renderColumnList() {
        if (!sideList || !docked()) return;
        const sel = profile.columns.find(c => c.name === selectedColName) || profile.columns[0];
        const list = sideList, at = list.scrollTop;
        list.replaceChildren();
        for (const c of profile.columns) {
          const on = sel && c.name === sel.name, role = PivotFields.roleOf(pv, c.name);
          list.append(h('li', {
            class: `flex items-center gap-1.5 px-2 py-1 text-xs font-mono cursor-pointer select-none ${on ? 'bg-primary/15 text-primary font-semibold' : 'hover:bg-base-200/60'}`,
            'data-pill-drag': c.name, 'data-pill-from': 'list', 'data-pill-scope': colScope,
            onClick: () => { selectedColName = c.name; renderSide(); },
          },
            h('i', { class: `ph ${c.icon} shrink-0 ${c.color}` }),
            h('span', { class: 'flex-1 min-w-0 truncate', text: c.title }),
            filterMark(c.name) && h('span', { class: 'text-primary font-sans' }, filterMark(c.name)),
            role ? h('i', { class: `ph ${ROLE_ICON[role]} shrink-0 text-primary`, 'aria-label': ROLE[role] }) : null,
            h('span', { class: 'w-10 h-1.5 shrink-0 bg-base-300 rounded-full overflow-hidden', 'aria-label': `${fmtPct(c.fillRate)} filled` },
              h('span', { class: `block h-full ${c.fillRate === 1 ? 'bg-success' : 'bg-primary'}`, style: `width: ${c.fillRate * 100}%` }))
          ));
        }
        list.scrollTop = at;
      }

      // The pivot pane: its zones on the bar over it, then the table.
      const ARMED = 'data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10';
      // Every value of a field with its count, commonest first, counted once.
      const counts = new Map();
      const valueCountsOf = (f) => {
        if (!counts.has(f)) {
          const m = new Map();
          for (const r of rows) { const v = String(r[f] ?? ''); m.set(v, (m.get(v) || 0) + 1); }
          counts.set(f, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true })));
        }
        return counts.get(f);
      };
      const allValsOf = (f) => valueCountsOf(f).map(([v]) => v);
      const isValKept = (f, v) => !pv.excluded?.[f]?.includes(v);

      function renderPivotPane() {
        const sel = (value, options, onChange, label) => h('select', {
          class: 'select select-xs w-auto max-w-40 font-mono', 'aria-label': label,
          onChange: (e) => onChange(e.target.value),
        }, ...options.map(([k, l]) => h('option', { value: k, selected: k === value, text: l })));
        const pill = (f, zone) => {
          return h('span', {
            class: 'inline-flex items-stretch overflow-hidden rounded-full border border-primary/40 bg-primary/10 text-xs select-none',
            'data-pill-drag': f, 'data-pill-from': zone, 'data-pill-scope': colScope,
          },
            h('button', {
              type: 'button', 'data-col-pill': f, class: 'inline-flex cursor-pointer items-center gap-1 pl-2 pr-1.5 py-0.5 hover:text-primary',
              onClick: (e) => { if (docked()) { selectedColName = f; renderSide(); } else openColCard(f, e.currentTarget); },
            }, h('span', { class: 'truncate max-w-40', text: columnTitle(f) }), tight ? null : filterMark(f)),
            h('button', {
              type: 'button', class: 'inline-flex cursor-pointer items-center border-l border-base-content/10 px-1.5 hover:bg-base-300/60 hover:text-error',
              'aria-label': `Remove ${columnTitle(f)}`, onClick: () => removeField(f, zone),
            }, h('i', { class: 'ph ph-x text-[10px]' })));
        };
        const zone = (z) => h('div', {
          class: `flex items-center gap-1 min-h-7 rounded-full bg-base-100/70 px-1 py-0.5 ${tight ? 'shrink-0' : 'flex-wrap'} ${ARMED}`,
          'data-pill-zone': z, 'data-pill-scope': colScope,
        }, h('span', { class: 'flex items-center gap-1 px-1.5 text-base-content/50' }, h('i', { class: `ph ${ROLE_ICON[z]}` }), tight ? null : ROLE[z]),
           ...PivotFields.list(pv, z).flatMap(f => [
             pill(f, z),
             z === 'value' && isNum(f) ? sel(pv.agg, [['sum', 'Sum'], ['avg', 'Average'], ['min', 'Minimum'], ['max', 'Maximum'], ['count', 'Count']],
               (v) => setPivot({ ...PivotFields.copy(pv), agg: v }), 'Aggregate') : null,
           ]));
        const copyLabel = h('span', { text: 'Copy' });
        const bar = h('div', { class: 'shrink-0 flex items-start gap-2 px-2 py-1.5 border-b border-base-300 bg-base-200/40 text-xs' },
          h('div', { class: `flex-1 min-w-0 flex items-center gap-1.5 ${tight ? 'overflow-x-auto [scrollbar-width:none]' : 'flex-wrap'}` }, ...PIVOT_ZONES.filter(z => z !== 'filters' && (!tight || PivotFields.list(pv, z).length)).map(zone)),
          h('button', {
            type: 'button', class: 'btn btn-xs btn-ghost gap-1 cursor-pointer',
            onClick: async () => {
              const ok = await copyPivotOf(paneLast);
              copyLabel.textContent = ok ? 'Copied' : 'Copy failed';
              setTimeout(() => { copyLabel.textContent = 'Copy'; }, 1200);
            },
          }, h('i', { class: 'ph ph-copy' }), tight ? null : copyLabel),
          h('button', {
            type: 'button', class: 'btn btn-xs btn-ghost btn-square cursor-pointer hover:text-error',
            'aria-label': 'Close the pivot', 'data-title-tip': 'Clear every field', onClick: () => setPivot({ ...PivotFields.copy(pv), rows: [], cols: [], value: null }),
          }, h('i', { class: 'ph ph-x' })));
        const body = h('div', { class: 'flex-1 min-h-0 overflow-auto' });
        const cfg = { ...PivotFields.cfg(pv) };
        cfg.dec = P().decFor(scan(), cfg.measure, cfg.agg);
        paneLast = null;
        if (cfg.rows.length) {
          paneLast = pivotTable(keptRows, cfg);
          body.append(paneLast.node);
          if (cfg.rows.length === 1 && paneLast.skipped) body.append(h('div', { class: 'pt-2 text-xs text-base-content/60', text: paneLast.note }));
        } else {
          body.append(h('div', { class: 'p-4 text-xs text-base-content/40 italic flex items-center gap-1.5' }, h('i', { class: 'ph ph-rows' }), 'Rows: drop a column'));
        }
        pivotPane.replaceChildren(body); lowBar.append(...bar.childNodes);
      }

      // The drags and splits, once their kits are here. The viewer does not
      // load them, so the explorer asks; a host without gh.load gets the
      // buttons alone.
      const offs = [], splitters = [];
      let alive = true;
      function wireDrags() {
        if (!window.PillDrag || offs.length) return;
        offs.push(window.PillDrag.on(colScope, {
          drop: (d) => {
            if (d.zone === 'open') placeField(d.key, 'rows');
            else if (PIVOT_ZONES.includes(d.zone)) placeField(d.key, d.zone, d.from);
            else if (!d.zone && PIVOT_ZONES.includes(d.from)) removeField(d.key, d.from);
          },
          tag: (d) => d.zone === 'open' ? { text: 'rows' }
            : PIVOT_ZONES.includes(d.zone) ? { text: ROLE[d.zone].toLowerCase() }
            : !d.zone && PIVOT_ZONES.includes(d.from) ? { text: 'remove', away: true } : null,
        }));
      }
      function wireSplitters() {
        const S = window.dragSplitter;
        if (!S || splitters.length) return;
        const redraw = () => tabulatorInstance?.redraw(true);
        splitters.push(S.attach(sideHandle, {
          axis: 'col', from: 'start', bounds: () => dataStage.getBoundingClientRect(),
          value: () => dockPct, min: 15, max: 50, label: 'Resize the Columns pane',
          onChange: (p) => { dockPct = p; sidePane.style.width = `${p}%`; }, onCommit: redraw,
        }));
        splitters.push(S.attach(pivotHandle, {
          axis: 'row', from: 'end', bounds: () => dataStage.getBoundingClientRect(),
          value: () => pivotPct, min: 20, max: 75, label: 'Resize the pivot pane',
          onChange: (p) => { pivotPct = p; pivotPane.style.height = `${p}%`; }, onCommit: redraw,
        }));
        splitters.push(S.attach(rowHandle, {
          axis: 'row', from: 'end', bounds: () => dataStage.getBoundingClientRect(),
          value: () => rowPct, min: 20, max: 75, label: 'Resize the row detail',
          onChange: (p) => { rowPct = p; rowPane.style.height = `${p}%`; }, onCommit: redraw,
        }));
      }
      const kits = [!window.PanelTip && 'kits/panel-tip.js', !window.PillDrag && 'kits/pill-drag.js', !window.dragSplitter && 'kits/drag-splitter.js'].filter(Boolean);
      Promise.all(kits.map(p => Promise.resolve(ghRef?.load?.(p)).catch(() => {})))
        .then(() => { if (alive) { wireDrags(); wireSplitters(); } });
      // In this order: grid-detail draws with the three before it.
      (async () => {
        for (const [ns, p] of [['swipeDeck', 'swipe-deck'], ['recordDeck', 'record-deck'], ['linkedSwiper', 'linked-swiper'], ['gridDetail', 'grid-detail']])
          if (!window[ns]) await ghRef?.load?.(`kits/${p}.js`);
        rowKits = !!window.gridDetail;
        if (alive && rowKits) applyLayout();
      })().catch(e => window.__note?.(e, { where: 'kits/tabular-explorer.js', why: 'The row detail did not load' }));

      // The explorer's own width decides, not the window's: the viewer sits
      // in a pane of the app as often as it fills a page.
      function fit(width, height) {
        const was = narrow, wasTall = tall;
        const wasTight = tight;
        narrow = width > 0 && width < NARROW_PX;
        tight = width > 0 && width < 900;
        if (height > 0) tall = height >= TALL_PX;
        if (narrow !== was || tall !== wasTall || tight !== wasTight) applyLayout();
      }
      let ro = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver((es) => fit(es[0]?.contentRect?.width || 0, es[0]?.contentRect?.height || 0));
        ro.observe(root);
      }

      // Initial render
      keptRows = PivotFields.keep(pv, rows);   // the grid takes the same filter once it is built
      renderHeaderActions();
      applyLayout();

      return {
        table: tabulatorInstance,
        profile,
        filterByColumnValue,
        toggleEmptyCols,
        dock: dockColumns,
        fit,
        place: placeField,
        remove: removeField,
        rowDetail: setRowDetail,
        state: () => ({ rowOpen: !!rowDetail, docked: docked(), narrow, pivotOpen: pivotOpen(), pivot: PivotFields.copy(pv) }),
        destroy: () => {
          alive = false;
          gone.abort(); colCard?.remove(); colCard = null; colCardField = null;
          offs.forEach(off => off());
          rowDetail?.destroy(); rowDetail = null;
          splitters.forEach(s => s.destroy());
          ro?.disconnect();
          if (tabulatorInstance) {
            try { tabulatorInstance.destroy(); } catch (e) {}
            tabulatorInstance = null;
          }
          root.remove();
        },
      };
    },
  };

  TabularExplorer.PivotFields = PivotFields;
  TabularExplorer.NARROW_PX = NARROW_PX;
  window.TabularExplorer = TabularExplorer;
})();
