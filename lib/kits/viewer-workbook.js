// kits/viewer-workbook.js: what the viewer's three workbook modes share
// (window.ViewerWorkbook): opening the file, the sheet tabs with the PivotTable
// themes beside them, the sheet list a host drives, and reading a place in the
// workbook such as `Fees!H11`.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/xlsx.js reads the file. The modes are in
// kits/viewer-sheet.js, viewer-grid.js and viewer-structure.js.
window.ViewerWorkbook = (ViewRegistry) => ({
  // The loading line of a workbook reading, counting up as the read goes:
  // "Opening the workbook… 45%". The read stops to let the page paint
  // (kits/xlsx.js, analyzeSliced), so the line moves rather than freezing.
  progressInto(msg) {
    const text = msg?.querySelector('.loading')?.nextSibling;
    if (!text || text.nodeType !== 3) return null;
    return (p) => { if (text.isConnected) text.textContent = ` Opening the workbook… ${Math.round(p * 100)}%`; };
  },

  // Bytes, kit, and the sheets in WORKBOOK order rather than part-file order.
  // The two differ the moment a tab has been dragged, and the reader means the
  // order they see in Excel.
  async openWorkbook(f, host, onProgress) {
    const { bytes, size } = await this.fileBytes(f);
    if (host && !host.alive()) return { xl: null, sheets: [], size };
    if (!window.xlsxKit) await this.loadLib('kits/xlsx.js');
    // The chart kit draws previews over the sheet; without it a chart keeps its
    // anchored box and the sheet still draws.
    if (!window.xlsxChartKit) await this.loadLib('kits/xlsx-chart.js').catch(() => {});
    // The title-tip kit is an ENHANCEMENT and its failure is not the workbook's.
    // Without it a `data-title-tip` is an inert attribute and the sheet still draws;
    // awaiting it unguarded would mean one unreachable CDN turns a readable
    // workbook into an error pane.
    if (!window.TitleTip) await this.loadLib('kits/title-tip.js').catch(() => {});
    let result;
    try {
      result = await window.xlsxKit.readZip(bytes, onProgress ? { onProgress } : undefined);
    } catch (e) {
      throw Object.assign(
        new Error('That file did not open as a workbook. A .xlsx is a ZIP, so a truncated or renamed file fails here.'),
        { reader: true });
    }
    const xl = result.xl;
    const sheets = window.xlsxKit.sheetsInOrder(xl);
    // What the tabs cannot show: queries, the size, and what is in the file and
    // was not read (a damaged part, a chart sheet).
    const queries = xl.powerQuery?.sections?.length || 0;
    host?.report([
      queries ? window.plural(queries, 'query', 'queries') : null,
      `${window.Traffic.fmtBytes(size)}`,
      xl.unread?.length ? `not shown: ${xl.unread.join(', ')}` : null,
    ].filter(Boolean).join('\u00a0\u00b7 '));
    // `result` whole, not only its xl: the structure views read the part walk
    // (el, connectedPaths, conns) that xl does not carry.
    return { xl, sheets, size, result };
  },

  // The colours a PivotTable is drawn in, which the picker beside the tabs offers.
  SHEET_THEMES: {
    blue:   { thBg: '#c8e1ee', thText: '#000000', thBorder: '#a8cee0', subtotalBg: '#daf0fa', totalBorder: '#000000' },
    navy:   { thBg: '#104e70', thText: '#ffffff', thBorder: '#0a354d', subtotalBg: '#bce3f5', totalBorder: '#104e70' },
    teal:   { thBg: '#0d5c58', thText: '#ffffff', thBorder: '#073d3a', subtotalBg: '#bbf0eb', totalBorder: '#0d5c58' },
    green:  { thBg: '#1e5e3a', thText: '#ffffff', thBorder: '#133d26', subtotalBg: '#c2e8d1', totalBorder: '#1e5e3a' },
    dark:   { thBg: '#273238', thText: '#ffffff', thBorder: '#181f23', subtotalBg: '#cfd8dc', totalBorder: '#273238' },
    bronze: { thBg: '#8c4d15', thText: '#ffffff', thBorder: '#5c330e', subtotalBg: '#fde3cc', totalBorder: '#8c4d15' },
    gray:   { thBg: '#4b5563', thText: '#ffffff', thBorder: '#374151', subtotalBg: '#e5e7eb', totalBorder: '#374151' },
  },

  themeFromColor(hex) {
    const clean = String(hex || '').trim().replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return this.SHEET_THEMES.blue;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    const thText = brightness > 150 ? '#000000' : '#ffffff';
    return {
      thBg: '#' + clean,
      thText,
      thBorder: '#' + clean,
      subtotalBg: '#' + clean + '38',
      totalBorder: thText === '#000000' ? '#000000' : '#' + clean,
    };
  },

  // One button per sheet. A sheet the workbook never claimed keeps its part
  // name, which is the honest answer rather than a guessed label.
  mountSheetTabs(tabs, sheets, show, onThemeChange) {
    if (!tabs) return;
    const buttons = sheets.map(({ key, s }, i) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      // Excel's own marker for the sheet in view: bold, with its green rule.
      b.className = 'tab [&.tab-active]:font-semibold [&.tab-active]:underline [&.tab-active]:decoration-2 ' +
        '[&.tab-active]:decoration-[#107c41] [&.tab-active]:underline-offset-4';
      b.textContent = s.name || key;
      b.dataset.sheetName = s.name || key;
      b.dataset.titleTip = window.plural(s.cellCount, 'cell');
      b.addEventListener('click', () => show(i));
      return b;
    });

    // The palette for PivotTable headers, subtotals and grand-total rules.
    // Excel Tables keep their plain header rule whichever theme is chosen.
    if (onThemeChange) {
      const themeBox = document.createElement('div');
      // `order-2`: under `tabs-bottom` daisyUI gives every tab `order: 1`,
      // which put this box, at the default 0, in front of the sheet tabs.
      themeBox.className = 'order-2 ml-auto self-center flex shrink-0 items-center gap-1.5 py-1 pl-3 text-xs text-base-content/70';
      themeBox.innerHTML = `
        <span class="font-medium opacity-60 whitespace-nowrap">Pivot theme</span>
        <select data-xl-theme class="select select-xs select-bordered py-0 h-6 min-h-0 text-xs">
          <option value="blue" selected>Light Blue (Default)</option>
          <option value="navy">Navy Blue</option>
          <option value="teal">Teal</option>
          <option value="green">Forest Green</option>
          <option value="dark">Dark Slate</option>
          <option value="bronze">Bronze</option>
          <option value="gray">Classic Gray</option>
          <option value="custom">Custom…</option>
        </select>
        <input type="color" data-xl-color value="#c8e1ee" data-title-tip="Custom color" class="hidden w-5 h-5 p-0 border-0 rounded cursor-pointer">
      `;
      const sel = themeBox.querySelector('[data-xl-theme]');
      const colorInput = themeBox.querySelector('[data-xl-color]');
      const update = () => {
        const val = sel.value;
        colorInput.classList.toggle('hidden', val !== 'custom');
        const theme = val === 'custom'
          ? this.themeFromColor(colorInput.value)
          : (this.SHEET_THEMES[val] || this.SHEET_THEMES.blue);
        onThemeChange(theme);
      };
      sel.addEventListener('change', update);
      colorInput.addEventListener('input', update);
      tabs.replaceChildren(...buttons, themeBox);
    } else {
      tabs.replaceChildren(...buttons);
    }
    tabs.classList.remove('hidden');
    tabs.classList.add('flex');
  },

  // WHAT THE HOST CAN DO WITH THE SHEETS, published the way the pdf module
  // publishes its flow. The tabs are this module's answer to "which sheet",
  // and they are the right answer inside a pane: one row, always visible, fine
  // at three sheets. They are the wrong one on a phone at ten, which is why
  // home's submittal page reads a workbook one sheet per screen through a
  // swipe deck instead.
  //
  // A deck cannot be built from the tabs, because a deck needs to know how many
  // sheets there are and what each is called BEFORE it opens, and it drives
  // which one is shown from outside. So the list and the switch are what get
  // published, and nothing about the deck itself.
  //
  // Named per mount rather than globally, since a page can hold three viewers
  // and each has its own workbook open. Published identically by both sheet
  // modes, so a host's deck keeps working whichever one the reader is in.
  publishSheets(host, sheets, show, stale, locate) {
    if (!host?.root) return;
    host.root.__sheets = {
      list: sheets.map(({ key, s }) => ({ name: s.name || key, cellCount: s.cellCount ?? 0 })),
      show: (i) => { if (!stale() && i >= 0 && i < sheets.length) show(i); },
      // WHERE A CITE LANDS, and it is the sheet mode's own answer. A host can
      // switch sheets on its own; what it cannot do is find WHICH sheet holds a
      // phrase without drawing each one, or turn `H11` into an element, since a
      // cell's coordinates are nowhere in its text. Returns what it found, or
      // null, so a caller can say it missed rather than claim it landed.
      locate: locate || null,
      // What the reader has selected, as mountSheetSelect's range(), or null.
      // Only the sheet render selects, so the grid publishes null.
      selection: null,
    };
  },

  // `Sheet name!H11`, `H11`, `A1:C3`, or a bare sheet name. Returns the parts
  // it could read; a caller supplies the rest. The sheet half is split on the
  // LAST `!`, since a sheet may be called "Reductions - Adds" but never "A1".
  // A range lands on its first corner and names its far one as `to`.
  parsePlace(address) {
    const raw = String(address || '').trim();
    if (!raw) return {};
    const cut = raw.lastIndexOf('!');
    const sheet = cut > 0 ? raw.slice(0, cut).replace(/^'|'$/g, '').replace(/''/g, "'") : null;
    const rest = (cut > 0 ? raw.slice(cut + 1) : raw).replace(/\$/g, '').trim();
    if (/^[A-Za-z]{1,3}[0-9]{1,7}(:[A-Za-z]{1,3}[0-9]{1,7})?$/.test(rest)) {
      const [cell, to] = rest.toUpperCase().split(':');
      return to && to !== cell ? { sheet, cell, to } : { sheet, cell };
    }
    // Not a cell address, so the whole thing is a sheet name unless one was
    // already split off, in which case it is text to find inside that sheet.
    return cut > 0 ? { sheet, text: rest } : { sheet: rest };
  },

  // A place, read against the sheets that exist. parsePlace cannot tell a sheet
  // name from a phrase, because with no `!` in it neither can anything else:
  // "Externally Mobile" is a plausible name for either. The workbook settles
  // it, so the resolution lives here rather than in the grammar, and a string
  // naming no sheet is read as text rather than refused.
  readPlace(address, sheets) {
    const want = typeof address === 'string' ? this.parsePlace(address) : { ...(address || {}) };
    if (want.sheet && !want.cell && !want.text && this.sheetIndex(sheets, want.sheet) < 0) {
      return { sheet: null, text: want.sheet };
    }
    return want;
  },

  sheetIndex(sheets, name) {
    const want = this.normText(name);
    return (sheets || []).findIndex(({ key, s }) => this.normText(s.name || key) === want);
  },

  // The column keys across EVERY row, in sheet order, with Row first. The
  // union is the point: sheetRows emits a key per cell present, so a row that
  // starts at column D contributes D even when row 1 stopped at A.
  sheetFields(rows) {
    const seen = new Set();
    for (const r of rows) for (const k of Object.keys(r)) seen.add(k);
    seen.delete('Row');
    return ['Row', ...[...seen].sort((a, b) => window.xlsxKit.colIndex(a) - window.xlsxKit.colIndex(b))];
  },

  // A cell's own value as its tip: `tooltip: true` has Tabulator write it as markup.
  plainTip: (e, cell) => {
    const v = cell.getValue(), el = document.createElement('div');
    if (v == null || v === '') return false;
    el.textContent = String(v);
    return el;
  },
});
