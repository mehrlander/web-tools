// tabular-explorer.js: Exploratory Data Analysis (EDA) and immersive
// inspection for tabular data (CSV, TSV, JSON rows).
//
// Bridges the gap between a raw grid and a full transformation pipeline:
//   - Data: full virtualized grid (Tabulator) with column search, filter toggling,
//           empty-column suppression, and record-deck cards integration.
//   - Profile: visual EDA column profiling inspired by modern data science tools:
//              * Dataset completeness banner & type summary
//              * Rich column cards with inferred types (Numeric, Categorical, ID, Temporal, Empty)
//              * Fill rate bars (% populated vs % null)
//              * Categorical top-value frequency bars with counts & share
//              * Numeric 5-number summary (Min, 25%, Median, Mean, 75%, Max, Sum) + SVG distribution histograms
//              * Financial & accounting coercion: understands `$`, `,`, and `(23.00)`
//              * Interactive click-to-filter: clicking a category value jumps to Data filtered to that value
//   - Pivot: interactive slice-and-dice matrix:
//            * 1-3 row grouping dimensions, optional column dimension
//            * Aggregates (Sum, Mean, Count, Min, Max) on numeric measures
//            * Proportional horizontal data bars in cells
//            * Grand total, Copy
//   - Row detail: the selected row's record, open under the table by default
//            (kits/grid-detail.js). A swipe there moves the selection.
//   - Docked panes (from 640px of the explorer's width): Columns docks at the
//            table's left edge as a list with a short card; columns dragged
//            from it build a pivot in a pane under the table. See
//            "Docked panes" below.
//
// Usage:
//   window.TabularExplorer.mount(container, {
//     rows,          // [{}], raw record array
//     columns,       // optional [{ field, title, ... }]
//     name,          // file name for titles & downloads
//     opts,          // optional { filter, onWorkbench, filtersFrom, pivot, ... }; `pivot`
//                    // is a PivotFields state to open on. Below NARROW_PX,
//                    // where the pane hides, the Pivot tab opens on it.
//   }) -> { destroy, setView, dock(on), fit(width), place(field, zone),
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
  // At or above NARROW_PX of the explorer's own width, the Columns tab can
  // dock at the table's left edge: by dragging the tab onto the zone that
  // lights there, or by the dock button on the tab. A column dragged from the
  // docked list onto the table's bottom edge opens a pivot pane under the
  // table, whose four zones (rows, across, value, filter) take the fields;
  // the placement is pages/pivot-concepts.html's "One line" builder, the
  // roles as labelled groups on one wrapping line, which costs a bottom pane
  // the least height. Below NARROW_PX the panes hide and the tabs work alone.
  // The drags are kits/pill-drag.js, the splits kits/drag-splitter.js.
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
      if (!n.rows.includes(field) && !n.cols.includes(field) && n.value !== field && !n.filters.includes(field)) {
        delete n.excluded[field];
        delete n.ranges[field];
      }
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
      let activeView = 'data'; // 'data' | 'columns' | 'pivot'
      let hideEmptyCols = false;
      let colSearch = '';
      let colSort = 'index'; // 'index' | 'name' | 'missing' | 'cardinality'
      let colTypeFilter = 'all';
      let selectedColName = profile.columns[0]?.name || null;

      // Root shell
      const root = h('div', { class: 'tabular-explorer flex flex-col h-full w-full min-w-0 overflow-hidden bg-base-100 text-base-content' });
      container.replaceChildren(root);

      // Header Bar: Segmented Tabs on the left, Actions on the right
      const header = h('div', { class: 'shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-base-300 bg-base-200/60 select-none' });
      const navGroup = h('div', { role: 'tablist', class: 'tabs tabs-box tabs-xs' });
      const actionGroup = h('div', { class: 'flex items-center gap-1' });
      header.append(navGroup, actionGroup);
      root.append(header);

      // Main content view stages
      const stage = h('div', { class: 'flex-1 min-h-0 relative overflow-hidden' });
      root.append(stage);

      const dataStage = h('div', { class: 'absolute inset-0 flex flex-col' });
      const columnsStage = h('div', { class: 'absolute inset-0 flex flex-col overflow-hidden hidden' });
      const pivotStage = h('div', { class: 'absolute inset-0 flex flex-col overflow-hidden hidden' });
      stage.append(dataStage, columnsStage, pivotStage);

      // Segmented Tabs
      const tabData = h('button', {
        role: 'tab',
        type: 'button',
        class: 'tab tab-active gap-1.5 font-medium',
        onClick: () => setView('data'),
      }, h('i', { class: 'ph ph-table text-xs' }),
         h('span', { text: 'Data' }),
         h('span', { class: 'opacity-60 font-mono text-[10px]', text: `(${profile.rowCount.toLocaleString()})` }));

      // The Columns tab is also the pill that docks it (kits/pill-drag.js),
      // and carries the dock button, so it is a div: a button cannot hold one.
      const seq = ++mountSeq;
      const tabScope = `tabx-${seq}-tab`, colScope = `tabx-${seq}-col`;
      const dockBtn = h('button', {
        type: 'button',
        class: 'btn btn-ghost btn-xs btn-square -mr-1.5 size-5 min-h-5 text-base-content/60 hover:text-primary cursor-pointer',
        'aria-label': 'Dock Columns beside the table',
        'data-title-tip': 'Dock beside the table',
        onClick: (e) => { e.stopPropagation(); dockColumns(true); },
      }, h('i', { class: 'ph ph-sidebar-simple text-xs' }));
      const tabCols = h('div', {
        role: 'tab',
        tabindex: '0',
        class: 'tab gap-1.5 font-medium select-none',
        'data-pill-drag': 'columns', 'data-pill-from': 'tabs', 'data-pill-scope': tabScope,
        onClick: () => setView('columns'),
        onKeydown: (e) => { if (e.target === tabCols && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setView('columns'); } },
      }, h('i', { class: 'ph ph-columns text-xs' }),
         h('span', { text: 'Columns' }),
         h('span', { class: 'opacity-60 font-mono text-[10px]', text: `(${profile.colCount})` }),
         dockBtn);

      const tabPivot = h('button', {
        role: 'tab',
        type: 'button',
        class: 'tab gap-1.5 font-medium',
        onClick: () => setView('pivot'),
      }, h('i', { class: 'ph ph-square-split-horizontal text-xs' }),
         h('span', { text: 'Pivot' }));

      navGroup.append(tabData, tabCols, tabPivot);
      // The columns over the table, one pill each, where the list has no room.
      navGroup.classList.add('hidden');
      const colStrip = h('div', { class: 'flex-1 min-w-0 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] -my-1 py-1', 'data-pane': 'strip' });
      header.prepend(colStrip);
      // The tab strip is where the docked pane's handle drops to undock.
      navGroup.setAttribute('data-pill-zone', 'tabs');
      navGroup.setAttribute('data-pill-scope', tabScope);
      navGroup.classList.add('data-[pill-armed]:outline-2', 'data-[pill-armed]:outline-dashed', 'data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)]', 'data-[pill-over]:outline-solid', 'data-[pill-over]:outline-[var(--color-primary)]');

      function setView(view) {
        activeView = view;

        tabData.classList.toggle('tab-active', view === 'data');
        tabCols.classList.toggle('tab-active', view === 'columns');
        tabPivot.classList.toggle('tab-active', view === 'pivot');

        dataStage.classList.toggle('hidden', view !== 'data');
        columnsStage.classList.toggle('hidden', view !== 'columns');
        pivotStage.classList.toggle('hidden', view !== 'pivot');

        dockBtn.classList.toggle('hidden', narrow || view !== 'columns');
        renderHeaderActions();
        if (view === 'columns') renderColumnsView();
        else if (view === 'pivot') renderPivotView();
        else if (view === 'data' && tabulatorInstance) {
          requestAnimationFrame(() => tabulatorInstance?.redraw(true));
        }
      }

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
      const dockZone = h('div', { class: `${EDGE} inset-y-0 left-0 w-28 flex-col`, 'data-pill-zone': 'dock', 'data-pill-scope': tabScope },
        h('i', { class: 'ph ph-sidebar-simple text-xl' }), h('span', { text: 'Dock' }));
      const openZone = h('div', { class: `${EDGE} inset-x-0 bottom-0 h-16`, 'data-pill-zone': 'open', 'data-pill-scope': colScope },
        h('i', { class: 'ph ph-rows text-xl' }), h('span', { text: 'Pivot by this' }));
      mainRow.append(tableWrap, dockZone, openZone);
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
        setView('data');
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
        else if (activeView !== 'data' || !rowOpen()) actionGroup.append(btnRecords);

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

      // ---- COLUMNS VIEW (Master-Detail Schema Matrix) ------------------------
      function renderColumnsView() {
        columnsStage.replaceChildren();

        // 1. Header: the file's figures on one line, then one row of pills per
        // control. A row never wraps; it scrolls sideways when its pills overflow.
        const topBar = h('div', { class: 'shrink-0 flex flex-col gap-1.5 px-3 py-2 border-b border-base-300 bg-base-100 text-xs' });

        const infoLine = h('div', { class: 'flex items-center gap-3' },
          h('div', { class: 'flex-1 min-w-0 font-mono text-base-content/70 truncate' },
            h('span', { class: 'font-semibold text-base-content', text: `${profile.rowCount.toLocaleString()} rows` }),
            h('span', { class: 'opacity-40 mx-1.5', text: '·' }),
            h('span', { text: `${profile.colCount} columns` }),
            profile.typeCounts.empty ? h('span', { class: 'text-warning/80 ml-1', text: `(${profile.typeCounts.empty} empty)` }) : null,
            h('span', { class: 'opacity-40 mx-1.5', text: '·' }),
            h('span', { text: `${fmtPct(profile.fillRate)} filled` })
          )
        );
        // A name search earns its place only on a wide file
        if (profile.colCount > 20) {
          infoLine.append(h('input', {
            type: 'search',
            placeholder: 'Column name',
            value: colSearch,
            class: 'input input-xs input-bordered w-28 sm:w-40 shrink-0 font-mono text-xs',
            onInput: (e) => { colSearch = e.target.value.toLowerCase(); updateSplitView(); },
          }));
        }
        topBar.append(infoLine);

        function pillRow(label, options, current, pick) {
          const pills = options.map(o => h('button', {
            type: 'button',
            class: 'btn btn-xs rounded-full shrink-0 gap-1 font-mono font-normal text-xs',
            onClick: () => { pick(o.value); paint(o.value); updateSplitView(); },
          },
            h('span', { text: o.text }),
            o.count == null ? null : h('span', { class: 'opacity-60', text: String(o.count) })
          ));
          const paint = (value) => pills.forEach((b, i) => {
            const on = options[i].value === value;
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('btn-ghost', !on);
            b.classList.toggle('bg-base-200', !on);
          });
          paint(current);
          return h('div', { class: 'flex items-center gap-1.5 overflow-x-auto' },
            h('span', { class: 'shrink-0 w-12 text-base-content/50', text: label }),
            ...pills
          );
        }

        // Type: the types this file has, and only when it has more than one
        const TYPES = [['categorical', 'Categorical'], ['text', 'Text'], ['numeric', 'Numeric'], ['temporal', 'Date/Year'], ['empty', 'Empty']]
          .filter(([k]) => profile.typeCounts[k]);
        if (TYPES.length > 1) {
          topBar.append(pillRow('Type',
            [{ value: 'all', text: 'All', count: profile.colCount },
             ...TYPES.map(([k, text]) => ({ value: k, text, count: profile.typeCounts[k] }))],
            colTypeFilter, v => { colTypeFilter = v; }));
        }

        // Order: each pill sorts by the column it names; Filled puts the emptiest first
        topBar.append(pillRow('Order',
          [{ value: 'index', text: 'Original' }, { value: 'name', text: 'Name' },
           { value: 'missing', text: 'Filled' }, { value: 'cardinality', text: 'Distinct' }],
          colSort, v => { colSort = v; }));

        columnsStage.append(topBar);

        // 2. Master-Detail Split Pane Container
        const split = h('div', { class: 'flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden' });
        columnsStage.append(split);

        // Left Pane: Column Schema Table
        //
        // STACKED BELOW md, the list keeps up to 45% of the height and scrolls,
        // and the inspector scrolls in the rest, so a tall inspector never
        // leaves the view with no list to go back to.
        const listPane = h('div', { class: 'max-md:shrink-0 max-md:max-h-[45%] md:flex-1 min-h-0 overflow-y-auto bg-base-100 border-b md:border-b-0 md:border-r border-base-300' });
        // Right Pane: Active Column Inspector
        const detailPane = h('div', { class: 'max-md:flex-1 w-full md:w-80 lg:w-96 md:shrink-0 min-h-0 overflow-y-auto bg-base-200/40 p-3.5' });
        split.append(listPane, detailPane);

        function updateSplitView() {
          listPane.replaceChildren();

          let cols = profile.columns.slice();
          if (colTypeFilter !== 'all') cols = cols.filter(c => c.type === colTypeFilter);
          if (colSearch) cols = cols.filter(c => c.title.toLowerCase().includes(colSearch));

          if (colSort === 'name') cols.sort((a, b) => a.title.localeCompare(b.title));
          else if (colSort === 'missing') cols.sort((a, b) => a.fillRate - b.fillRate || a.index - b.index);
          else if (colSort === 'cardinality') cols.sort((a, b) => b.distinctCount - a.distinctCount || a.index - b.index);
          else cols.sort((a, b) => a.index - b.index);

          if (!cols.some(c => c.name === selectedColName)) {
            selectedColName = cols[0]?.name || null;
          }

          if (!cols.length) {
            listPane.append(h('div', { class: 'p-8 text-center text-xs text-base-content/40 italic' }, 'No columns match this filter.'));
            detailPane.replaceChildren(h('div', { class: 'p-6 text-center text-xs text-base-content/40 italic' }, 'No column selected.'));
            return;
          }

          // Dense Schema Table
          // Fixed layout: Summary takes what the other columns leave, so a long
          // value cannot widen the table past the pane.
          const tbl = h('table', { class: 'table table-xs table-pin-rows table-fixed w-full font-sans' });
          const thead = h('thead', {},
            h('tr', { class: 'bg-base-200 text-xs' },
              h('th', { class: 'hidden sm:table-cell w-8 text-base-content/40 font-mono text-[10px]' }, '#'),
              h('th', { class: 'w-28 sm:w-40' }, 'Column'),
              h('th', { class: 'hidden sm:table-cell w-32' }, 'Type'),
              h('th', { class: 'w-[4.5rem] sm:w-32' }, 'Filled'),
              h('th', { class: 'w-[4.5rem] sm:w-20 text-right' }, 'Distinct'),
              h('th', {}, 'Summary')
            )
          );
          tbl.append(thead);

          const tbody = h('tbody', {});
          for (const col of cols) {
            const isSelected = col.name === selectedColName;

            // Summary cell preview
            let summaryNode;
            if (col.type === 'empty') {
              summaryNode = h('span', { class: 'opacity-40 italic text-xs' }, '100% blank');
            } else if (col.type === 'numeric' && col.numStats) {
              summaryNode = h('span', { class: 'block truncate font-mono text-xs text-base-content/70' },
                `${fmtNum(col.numStats.min)} · Med ${fmtNum(col.numStats.median)} · ${fmtNum(col.numStats.max)} (Sum: ${fmtNum(col.numStats.sum)})`
              );
            } else if (col.topValues.length) {
              // One line of chips: a chip that does not fit wraps to a second line,
              // which the row's height hides, and the inspector lists every value
              // whole. A column of unique values counts 1 for each, so its counts
              // are left off.
              const unique = col.distinctCount === col.filled;
              const chips = col.topValues.slice(0, 3).map(tv =>
                h('span', { class: 'inline-flex min-w-0 max-w-full sm:max-w-[16rem] rounded border border-base-300 bg-base-200 px-1.5 font-mono' },
                  h('span', { class: 'truncate', text: tv.value }),
                  unique ? null : h('span', { class: 'shrink-0 text-base-content/50', text: `: ${tv.count}` })
                )
              );
              summaryNode = h('div', { class: 'flex flex-wrap gap-1 max-h-[1.125rem] overflow-hidden text-xs' }, ...chips);
            } else {
              summaryNode = h('span', { class: 'font-mono text-xs text-base-content/50' }, `${col.filled} values`);
            }

            const tr = h('tr', {
              class: `cursor-pointer transition-colors ${isSelected ? 'bg-primary/15 font-semibold text-primary' : 'hover:bg-base-200/50'}`,
              onClick: () => {
                selectedColName = col.name;
                updateSplitView();
              },
            },
              h('td', { class: 'hidden sm:table-cell font-mono text-[10px] opacity-50', text: String(col.index + 1) }),
              h('td', { class: 'font-mono text-xs font-semibold' },
                // Below sm the Type column is hidden and its icon rides here instead
                h('div', { class: 'flex items-center gap-1 min-w-0' },
                  h('i', { class: `ph ${col.icon} sm:hidden shrink-0 ${col.color}` }),
                  h('span', { class: 'truncate', 'data-title-tip': col.title, text: col.title })
                )
              ),
              h('td', { class: 'hidden sm:table-cell' },
                h('span', { class: `badge badge-xs font-mono text-[10px] uppercase gap-1 ${col.color}` },
                  h('i', { class: `ph ${col.icon} text-[10px]` }),
                  h('span', { text: col.type })
                )
              ),
              h('td', {},
                h('div', { class: 'flex items-center gap-1.5 font-mono text-xs' },
                  h('div', { class: 'hidden sm:flex w-12 h-1.5 bg-base-300 rounded-full overflow-hidden shrink-0' },
                    h('div', { class: `h-full ${col.fillRate === 1 ? 'bg-success' : 'bg-primary'}`, style: `width: ${col.fillRate * 100}%` })
                  ),
                  h('span', { text: fmtPct(col.fillRate) }),
                  col.nulls > 0 ? h('span', { class: 'text-warning/80', text: `(${col.nulls})` }) : null
                )
              ),
              h('td', { class: 'text-right font-mono text-xs text-base-content/70', text: fmtDistinct(col) }),
              h('td', { class: 'align-middle' }, summaryNode)
            );
            tbody.append(tr);
          }

          tbl.append(tbody);
          listPane.append(tbl);

          renderInspector(cols.find(c => c.name === selectedColName) || cols[0]);
        }

        // Right Inspector Panel
        function renderInspector(col) {
          detailPane.replaceChildren();
          if (!col) return;

          const panel = h('div', { class: 'flex flex-col gap-3 font-sans' });

          // Header
          const hd = h('div', { class: 'flex items-start justify-between gap-2 pb-2 border-b border-base-300' },
            h('div', { class: 'min-w-0 flex-1' },
              h('div', { class: 'text-[10px] font-mono text-base-content/40', text: `Column #${col.index + 1}` }),
              h('h3', { class: 'font-mono text-sm font-bold truncate text-base-content', 'data-title-tip': col.title, text: col.title })
            ),
            h('span', { class: `badge badge-sm font-mono text-[10px] uppercase gap-1 shrink-0 ${col.color}` },
              h('i', { class: `ph ${col.icon}` }),
              h('span', { text: col.type })
            )
          );
          panel.append(hd);

          // Completeness / Quality summary
          const qBox = h('div', { class: 'p-2 rounded bg-base-100 border border-base-300 text-xs font-mono flex flex-col gap-1' },
            h('div', { class: 'flex justify-between text-[11px] text-base-content/70' },
              h('span', { text: `${col.filled.toLocaleString()} filled (${fmtPct(col.fillRate)})` }),
              h('span', { class: col.nulls > 0 ? 'text-warning' : 'text-success', text: col.nulls > 0 ? `${col.nulls.toLocaleString()} null` : '0 null' })
            ),
            h('div', { class: 'w-full h-1.5 bg-base-300 rounded-full overflow-hidden flex' },
              h('div', { class: `h-full ${col.fillRate === 1 ? 'bg-success' : 'bg-primary'}`, style: `width: ${col.fillRate * 100}%` })
            )
          );
          panel.append(qBox);

          // Numeric Deep Dive
          if (col.type === 'numeric' && col.numStats) {
            const st = col.numStats;

            // 5-number summary matrix
            const numGrid = h('div', { class: 'grid grid-cols-2 gap-1.5 text-xs font-mono p-2 rounded bg-base-100 border border-base-300' },
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Minimum'), h('span', { class: 'font-semibold', text: fmtNum(st.min) })),
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Maximum'), h('span', { class: 'font-semibold', text: fmtNum(st.max) })),
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Median'), h('span', { class: 'font-semibold', text: fmtNum(st.median) })),
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Mean'), h('span', { class: 'font-semibold', text: fmtNum(st.mean) })),
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Total Sum'), h('span', { class: 'font-semibold text-primary', text: fmtNum(st.sum) })),
              h('div', {}, h('span', { class: 'text-base-content/50 block text-[10px]' }, 'Zeros / Negatives'), h('span', { text: `${st.zeros} / ${st.negatives}` }))
            );
            panel.append(numGrid);

            // Distribution Histogram
            const histHeader = h('div', { class: 'text-[11px] font-mono text-base-content/70 mt-1' }, 'Distribution (10 bins):');
            panel.append(histHeader);

            const histWrap = h('div', { class: 'p-2 rounded bg-base-100 border border-base-300', 'data-diagram': 'viewer-tabular-histogram' });
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 200 48');
            svg.setAttribute('class', 'w-full h-12 block');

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
              rect.setAttribute('class', b.count > 0 ? 'text-primary opacity-70 hover:opacity-100 transition-opacity cursor-pointer' : 'text-base-300 opacity-40');

              const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
              title.textContent = `${fmtNum(b.from)} to ${fmtNum(b.to)}: ${b.count} rows`;
              rect.append(title);
              svg.append(rect);
            });
            histWrap.append(svg);

            const histFoot = h('div', { class: 'flex justify-between text-[10px] font-mono text-base-content/50 mt-1' },
              h('span', { text: fmtNum(st.min) }),
              h('span', { text: fmtNum(st.max) })
            );
            histWrap.append(histFoot);
            panel.append(histWrap);
          }

          // Categorical & Temporal Frequency Table
          if (col.topValues && col.topValues.length && col.type !== 'empty') {
            const freqTitle = h('div', { class: 'flex items-center justify-between text-[11px] font-mono text-base-content/70 mt-1' },
              h('span', { text: `Values (${fmtDistinct(col)} distinct):` }),
              h('span', { class: 'text-[10px] opacity-60', text: 'Tap to filter' })
            );
            panel.append(freqTitle);

            const valList = h('div', { class: 'rounded border border-base-300 bg-base-100 max-h-60 overflow-y-auto' });
            for (const tv of col.topValues) {
              const row = h('div', {
                class: 'px-2.5 py-1.5 flex items-start justify-between gap-2 text-xs hover:bg-base-200/60 cursor-pointer transition-colors border-b border-base-200 last:border-b-0',
                'data-title-tip': `Filter Data view by ${col.title} = "${tv.value}"`,
                onClick: () => filterByColumnValue(col.name, tv.value),
              },
                h('span', { class: 'font-mono text-xs min-w-0 break-words line-clamp-2 text-base-content', text: tv.value }),
                h('div', { class: 'flex items-center gap-1.5 shrink-0 font-mono text-[11px] text-base-content/60' },
                  h('span', { text: tv.count.toLocaleString() }),
                  h('span', { class: 'opacity-50 text-[10px]', text: `(${fmtPct(tv.pct)})` }),
                  h('i', { class: 'ph ph-funnel-simple text-xs opacity-50 hover:opacity-100 hover:text-primary' })
                )
              );
              valList.append(row);
            }
            panel.append(valList);
          }

          if (col.type === 'empty') {
            const empMsg = h('div', { class: 'p-4 rounded border border-base-300 bg-base-100 text-xs text-base-content/60 italic text-center' },
              `All ${profile.rowCount.toLocaleString()} rows are empty or blank in this column.`
            );
            panel.append(empMsg);
          }

          detailPane.append(panel);
        }

        updateSplitView();
      }

      // ---- PIVOT VIEW ---------------------------------------------------------
      //
      // TableStats.pivot computes it, the same engine as the workbench's Pivot,
      // so the two agree on what a number is, what a first look groups by and
      // what an unparseable measure does (it is skipped and counted, never a
      // zero). This draws the leaves under their groups, with a column axis
      // when one is chosen, and the grand total last.
      const P = () => window.TableStats.pivot;
      let pScan = null, pDim1 = '', pDim2 = '', pAcross = '', pMeasure = '', pAgg = 'sum', pChosen = false;

      function renderPivotView() {
        pivotStage.replaceChildren();
        if (!pChosen) {
          // The docked pane may have scanned the rows already.
          pChosen = true;
          scan();
          const d = P().defaults(pScan, rows);
          pDim1 = d.dims[0] || pScan.cols[0] || '';
          pMeasure = d.measure;
          pAgg = d.agg;
          if (opts.pivot) {
            const c = PivotFields.cfg(pv);
            [pDim1 = pDim1, pDim2 = '', pAcross = ''] = [c.rows[0], c.rows[1], c.cols[0]];
            pMeasure = c.measure || '';
            pAgg = c.agg;
          }
        }

        const cfgBar = h('div', { class: 'shrink-0 p-3 border-b border-base-300 bg-base-200/40 flex flex-wrap items-center gap-3 text-xs' });
        const selectOf = (label, currVal, options, onChange) => h('div', { class: 'flex items-center gap-1.5' },
          h('span', { class: 'font-semibold text-base-content/70', text: label }),
          h('select', {
            class: 'select select-xs select-bordered font-mono max-w-[14rem]',
            onChange: (e) => { onChange(e.target.value); renderPivotTable(); },
          }, ...options.map(opt => h('option', { value: opt.k, selected: opt.k === currVal, text: opt.l })))
        );
        const colOpts = profile.columns.filter(c => c.type !== 'empty').map(c => ({ k: c.name, l: c.title }));
        const none = (l) => [{ k: '', l }];
        const numOpts = pScan.cols.filter(c => pScan.isNum[c]).map(c => ({ k: c, l: columnTitle(c) }));
        cfgBar.append(...[
          selectOf('Rows:', pDim1, colOpts, (v) => { pDim1 = v; }),
          selectOf('then:', pDim2, [...none('(none)'), ...colOpts], (v) => { pDim2 = v; }),
          selectOf('Across:', pAcross, [...none('(none)'), ...colOpts], (v) => { pAcross = v; }),
          selectOf('Measure:', pMeasure, [...none('(count rows)'), ...numOpts], (v) => { pMeasure = v; if (!v) pAgg = 'count'; else if (pAgg === 'count') pAgg = 'sum'; renderPivotView(); }),
          pMeasure ? selectOf('Aggregate:', pAgg, [
            { k: 'sum', l: 'Sum' }, { k: 'avg', l: 'Average' }, { k: 'min', l: 'Minimum' }, { k: 'max', l: 'Maximum' },
          ], (v) => { pAgg = v; }) : null,
        ].filter(Boolean));
        const copyLabel = h('span', { text: 'Copy' });
        cfgBar.append(h('button', {
          type: 'button', class: 'btn btn-xs btn-ghost gap-1 ml-auto',
          onClick: async () => {
            const ok = await copyPivot();
            copyLabel.textContent = ok ? 'Copied' : 'Copy failed';
            setTimeout(() => { copyLabel.textContent = 'Copy'; }, 1200);
          },
        }, h('i', { class: 'ph ph-copy' }), copyLabel));
        pivotStage.append(cfgBar);
        if (seeded()) {
          const fields = [...new Set([...pv.filters, ...Object.keys(pv.excluded), ...Object.keys(pv.ranges)])];
          const over = [...pv.rows.slice(2), ...pv.cols.slice(1)].map(columnTitle);
          if (fields.length || over.length) pivotStage.append(h('div', { class: 'shrink-0 flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b border-base-300 text-xs' },
            ...fields.map(f => {
              const on = PivotFields.isFiltered(pv, f);
              const b = h('button', {
                type: 'button', 'data-pivot-filter': f, class: `btn btn-xs gap-1 font-mono ${on ? 'btn-soft btn-primary' : 'btn-ghost'}`,
                'aria-label': `Filter ${columnTitle(f)}`, onClick: () => openPivotFilter(b, f),
              }, h('i', { class: `${on ? 'ph-fill' : 'ph'} ph-funnel` }), columnTitle(f), on ? PivotFields.filterBadge(pv, f, allValsOf(f)) : null);
              return b;
            }),
            over.length ? h('span', { class: 'text-base-content/60', text: `Not grouped here by ${over.join(', ')}` }) : null));
        }

        const tblWrap = h('div', { class: 'flex-1 min-h-0 overflow-auto p-4' });
        pivotStage.append(tblWrap);

        let last = null;
        const cfgNow = () => {
          const dims = [pDim1, pDim2].filter((d, i, a) => d && a.indexOf(d) === i);
          const agg = pMeasure ? pAgg : 'count';
          return { rows: dims, cols: pAcross && !dims.includes(pAcross) ? [pAcross] : [], measure: pMeasure || null, agg, dec: P().decFor(pScan, pMeasure, agg) };
        };
        const copyPivot = () => copyPivotOf(last);

        function renderPivotTable() {
          tblWrap.replaceChildren();
          const cfg = cfgNow();
          if (!cfg.rows.length) {
            tblWrap.append(h('div', { class: 'p-6 text-center text-xs text-base-content/40 italic' }, 'Choose a column for the rows.'));
            return;
          }
          last = pivotTable(seeded() ? PivotFields.keep(pv, rows) : rows, cfg);
          tblWrap.append(last.node);
          if (cfg.rows.length === 1 && last.skipped) tblWrap.append(h('div', { class: 'pt-2 text-xs text-base-content/60', text: last.note }));
        }

        renderPivotTable();
      }

      // The tab and the pane copy the same way: the flat rows, tab-separated.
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

      // The pivot's table, for the tab and the pane alike: the leaves under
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
      let dockPref = false;
      dockPref = true;
      try { dockPref = window.localStorage?.getItem(DOCK_KEY) !== 'strip'; } catch {}
      let narrow = false, tight = false, dockPct = 26, pivotPct = opts.pivot ? 60 : 40, rowPct = 45;
      let rowPref = true, tall = true, rowDetail = null, rowKits = false;
      try { rowPref = window.localStorage?.getItem(ROW_KEY) !== 'off'; } catch {}
      let pv = PivotFields.copy({ ...PivotFields.blank(), ...opts.pivot,
        ...(opts.filter?.col && opts.filter?.find ? { text: { [opts.filter.col]: String(opts.filter.find) } } : {}) }), paneLast = null, landed = !opts.pivot;
      const scan = () => (pScan ||= P().scan(rows));
      const isNum = (f) => !!scan().isNum[f];
      // The Pivot tab stands in for the pane it opened on, filters included.
      const seeded = () => !!opts.pivot && narrow;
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
        if (seeded() && activeView === 'pivot') renderPivotView();
      }
      const placeField = (field, zone, from = '') => setPivot(PivotFields.move(pv, field, from, zone, isNum(field)));
      const removeField = (field, zone) => setPivot(PivotFields.remove(pv, field, zone));

      // Show what the state says. The tab and the pane never show at once.
      function applyLayout() {
        const d = docked(), open = pivotOpen();
        sidePane.classList.toggle('hidden', !d);
        sidePane.classList.toggle('flex', d);
        sidePane.style.width = `${dockPct}%`;
        sideSplit.classList.toggle('hidden', !d);
        tabCols.classList.toggle('hidden', d);
        // On the open tab only: a tab at rest has no edge, so its button read
        // as a tab of its own. Dragging the tab docks it from anywhere.
        dockBtn.classList.toggle('hidden', narrow || activeView !== 'columns');
        if (narrow) tabCols.removeAttribute('data-pill-drag');
        else tabCols.setAttribute('data-pill-drag', 'columns');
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
        if (d && activeView === 'columns') setView('data');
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
      window.document.addEventListener('pointerdown', (e) => {
        if (colCardField && !colCard.contains(e.target) && !e.target.closest?.('[data-col-pill]')) closeColCard();
      }, true);
      window.document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && colCardField) closeColCard(); });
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
          h('span', {
            class: 'flex items-center gap-1.5 font-medium select-none cursor-grab',
            'data-pill-drag': 'columns', 'data-pill-from': 'dock', 'data-pill-scope': tabScope,
          }, h('i', { class: 'ph ph-columns' }), h('span', { text: 'Columns' }),
             tight ? null : h('span', { class: 'opacity-60 font-mono text-[10px]', text: `(${profile.colCount})` })),
          h('button', {
            type: 'button', class: 'btn btn-ghost btn-xs btn-square ml-auto cursor-pointer hover:text-primary',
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

      // The Columns tab's profile card cut to one column's width: the fill,
      // then the four figures of a number or the five commonest values.
      function shortCard(col) {
        if (!col) return null;
        const card = h('div', { class: 'flex flex-col gap-1.5 text-xs font-mono' },
          h('div', { class: 'flex items-center gap-1.5 min-w-0' },
            h('i', { class: `ph ${col.icon} shrink-0 ${col.color}` }),
            h('span', { class: 'flex-1 min-w-0 truncate font-bold', 'data-title-tip': col.title, text: col.title }),
            h('span', { class: `badge badge-xs shrink-0 uppercase text-[10px] ${col.color}`, text: col.type })),
          h('div', { class: 'flex justify-between gap-2 text-base-content/70' },
            h('span', { text: `${fmtPct(col.fillRate)} · ${fmtDistinct(col)} distinct` }),
            col.nulls ? h('span', { class: 'text-warning', text: `${col.nulls.toLocaleString()} null` }) : null));
        if (col.type === 'numeric' && col.numStats) {
          const st = col.numStats;
          card.append(h('div', { class: 'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3' },
            ...[['min', st.min], ['median', st.median], ['max', st.max], ['sum', st.sum]].flatMap(([k, v]) => [
              h('span', { class: 'text-base-content/50', text: k }),
              h('span', { class: 'text-right tabular-nums truncate', text: fmtNum(v) }),
            ])));
        } else if (col.topValues?.length && col.type !== 'empty') {
          const top = col.topValues.slice(0, 5);
          card.append(h('ul', { class: 'flex flex-col' }, ...top.map(tv => h('li', {
            class: 'flex items-center gap-2 px-1 py-0.5 rounded cursor-pointer hover:bg-base-200 hover:text-primary',
            'data-title-tip': `Filter the table to ${tv.value}`,
            onClick: () => filterByColumnValue(col.name, tv.value),
          }, h('span', { class: 'flex-1 min-w-0 truncate', text: tv.value }),
             h('span', { class: 'shrink-0 tabular-nums text-base-content/60', text: tv.count.toLocaleString() })))));
          if (col.distinctCount > top.length) card.append(h('span', { class: 'text-base-content/50', text: `+${fmtDistinct(col, top.length)} more` }));
        }
        return card;
      }

      // The pivot pane: the four zones on one wrapping line, then the table.
      // Any placed field pill carries an integrated filter badge and caret
      // button (and desktop right-click) opening an interactive exclusion /
      // numeric range card matching pages/pivot-concepts.html and list-facets.js.
      const ARMED = 'data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10';
      let filterCard = null, filterCardField = null;
      const closeFilterCard = () => {
        if (filterCard) filterCard.classList.add('hidden');
        filterCardField = null;
      };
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
      const VALUES_DRAWN = 500;
      const allValsOf = (f) => valueCountsOf(f).map(([v]) => v);
      const isValKept = (f, v) => !pv.excluded?.[f]?.includes(v);
      const onDocDown = (e) => {
        if (!filterCard || filterCard.classList.contains('hidden')) return;
        if (!filterCard.contains(e.target) && !e.target?.closest?.('[data-pivot-filter]')) closeFilterCard();
      };
      const onDocKey = (e) => { if (e.key === 'Escape') closeFilterCard(); };
      window.document.addEventListener('pointerdown', onDocDown, true);
      window.document.addEventListener('keydown', onDocKey);

      function renderFilterCardBody(field) {
        if (!filterCard) return;
        const numeric = isNum(field);
        const vals = valueCountsOf(field);
        const allVals = vals.map(([v]) => v);
        const most = Math.max(1, ...vals.map(([, n]) => n));
        const g = pv.ranges?.[field] || {};
        const head = h('div', { class: 'flex items-center justify-between gap-2 px-3 pb-1.5 font-medium text-xs border-b border-base-200' },
          h('span', { class: 'font-mono font-semibold truncate', text: columnTitle(field) }),
          h('span', { class: 'text-base-content/50 whitespace-nowrap', text: numeric ? 'number' : `${vals.length.toLocaleString()} values` }));
        const parts = [head];
        if (numeric) {
          const mkBound = (k, ph) => h('input', {
            type: 'number', inputmode: 'decimal', placeholder: ph, value: g[k] ?? '',
            'data-pivot-range': k, class: 'input input-xs w-full font-mono',
            onInput: (e) => { setPivot(PivotFields.setRange(pv, field, k, e.target.value)); },
          });
          parts.push(h('div', { class: 'flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs' },
            h('span', { class: 'text-base-content/60', text: 'from' }), mkBound('lo', 'any'),
            h('span', { class: 'text-base-content/60', text: 'to' }), mkBound('hi', 'any')));
          if (g.lo != null || g.hi != null) {
            parts.push(h('div', { class: 'px-3 pb-1.5 text-xs' },
              h('button', {
                type: 'button', class: 'link link-hover cursor-pointer text-primary',
                onClick: () => { setPivot(PivotFields.setRange(PivotFields.setRange(pv, field, 'lo', ''), field, 'hi', '')); renderFilterCardBody(field); },
              }, 'Clear bounds')));
          }
        }
        if (vals.length && (!numeric || vals.length <= 30)) {
          parts.push(h('div', { class: 'flex items-center gap-3 px-3 pt-1.5 pb-1 text-xs' },
            h('button', {
              type: 'button', class: 'link link-hover cursor-pointer text-base-content/70',
              onClick: () => { setPivot(PivotFields.setExcluded(pv, field, [])); renderFilterCardBody(field); },
            }, 'All'),
            h('button', {
              type: 'button', class: 'link link-hover cursor-pointer text-base-content/70',
              onClick: () => { setPivot(PivotFields.setExcluded(pv, field, allVals)); renderFilterCardBody(field); },
            }, 'None')));
          const ul = h('ul', { class: 'min-h-0 flex-1 overflow-y-auto border-t border-base-200 py-0.5 max-h-56' });
          for (const [v, n] of vals.slice(0, VALUES_DRAWN)) {
            const kept = isValKept(field, v);
            const cb = h('input', {
              type: 'checkbox', class: 'checkbox checkbox-xs flex-none', 'data-pivot-check': v,
              ...(kept ? { checked: 'checked' } : {}),
              onChange: () => {
                setPivot(PivotFields.toggleExclude(pv, field, v));
                renderFilterCardBody(field);
              },
            });
            const onlyBtn = h('button', {
              type: 'button', 'data-pivot-only': v,
              class: 'flex-none cursor-pointer rounded px-1 text-[11px] font-medium text-primary opacity-0 hover:bg-primary/10 focus:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-60',
              onClick: (e) => {
                e.preventDefault();
                setPivot(PivotFields.setExcluded(pv, field, allVals.filter((x) => x !== v)));
                renderFilterCardBody(field);
              },
            }, 'Only');
            ul.append(h('li', { class: 'group flex min-w-0 items-center gap-1.5 px-2.5 py-0.5 text-xs hover:bg-base-200/60' },
              h('label', { class: 'flex min-w-0 flex-1 cursor-pointer items-center gap-2' },
                cb,
                h('span', { class: `relative min-w-0 flex-1 truncate rounded-sm px-1${kept ? '' : ' opacity-45 line-through'}` },
                  h('span', { class: 'absolute inset-y-0 left-0 rounded-sm bg-primary/10', style: `width:${Math.round(n / most * 100)}%` }),
                  h('span', { class: 'relative', text: v === '' ? '(blank)' : v }))),
              onlyBtn,
              h('span', { class: 'flex-none font-mono text-[11px] tabular-nums text-base-content/60', text: String(n) })));
          }
          if (vals.length > VALUES_DRAWN) ul.append(h('li', { class: 'px-2.5 py-1 text-xs text-base-content/60', text: `${(vals.length - VALUES_DRAWN).toLocaleString()} rarer values not listed` }));
          parts.push(ul);
        }
        filterCard.replaceChildren(...parts);
      }

      function openPivotFilter(anchor, field) {
        if (!filterCard) {
          filterCard = h('div', {
            role: 'dialog', 'data-pivot-filter-card': '',
            class: 'fixed z-[2147482000] flex max-h-80 w-72 max-w-[calc(100vw-2rem)] flex-col rounded-box border border-base-300 bg-base-100 py-1.5 text-sm text-base-content shadow-lg',
          });
          window.document.body.append(filterCard);
        }
        if (filterCardField === field && !filterCard.classList.contains('hidden')) { closeFilterCard(); return; }
        filterCardField = field;
        filterCard.dataset.field = field;
        renderFilterCardBody(field);
        filterCard.classList.remove('hidden');
        if (window.PanelTip?.place) window.PanelTip.place(anchor, filterCard, { maxHeight: 320, gutter: 8, gap: 6, apply: true });
        else {
          const r = anchor.getBoundingClientRect();
          filterCard.style.left = Math.max(8, Math.min(window.innerWidth - 288 - 8, r.left)) + 'px';
          filterCard.style.top = (r.bottom + 6) + 'px';
        }
      }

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
            'aria-label': 'Close the pivot', 'data-title-tip': 'Clear every field', onClick: () => setPivot(PivotFields.blank()),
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
        offs.push(window.PillDrag.on(tabScope, {
          drop: (d) => { if (d.zone === 'dock') dockColumns(true); else if (d.zone === 'tabs') dockColumns(false); },
          tag: (d) => d.zone === 'dock' && !docked() ? { text: 'dock' } : d.zone === 'tabs' && docked() ? { text: 'to a tab' } : null,
        }));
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
        if (narrow && !landed) setView('pivot');
        else if (!narrow && was && activeView === 'pivot' && opts.pivot) setView('data');
        landed ||= width > 0;
      }
      let ro = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver((es) => fit(es[0]?.contentRect?.width || 0, es[0]?.contentRect?.height || 0));
        ro.observe(root);
      }

      // Initial render
      renderHeaderActions();
      applyLayout();

      return {
        table: tabulatorInstance,
        profile,
        setView,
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
          window.document.removeEventListener('pointerdown', onDocDown, true);
          window.document.removeEventListener('keydown', onDocKey);
          filterCard?.remove(); filterCard = null; colCard?.remove(); colCard = null; colCardField = null;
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
