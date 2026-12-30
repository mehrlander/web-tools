// kits/viewer-sheet-pivot.js: the panel that shows how a PivotTable is set up
// while a cell of it is selected (window.ViewerSheetPivot), for the viewer's
// Sheet mode (kits/viewer-sheet.js).
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/xlsx.js reads the setup (pivotSetup) and finds
// the pivot a cell stands in (pivotAt).
window.ViewerSheetPivot = (ViewRegistry) => ({
  // Excel's four areas, in its two-by-two order, each with the icon that marks
  // its fields in the list above.
  PIVOT_AREAS: [
    ['filters', 'Filters', 'ph-funnel'],
    ['columns', 'Columns', 'ph-columns'],
    ['rows', 'Rows', 'ph-rows'],
    ['values', 'Values', 'ph-sigma'],
  ],

  // EXCEL'S FIELD LIST, TO READ: every field of the source, ticked where it is
  // in use, then the four areas with their fields in order. A field pressed
  // opens its settings beside the panel: what Excel keeps in its field settings
  // dialogs, and the items its filter shows. The panel sits beside the sheet,
  // or under it where the viewer is narrow, and is there while the active cell
  // is in a pivot. Closing it holds until the selection leaves that pivot; the
  // selection's menu opens it again before then.
  //
  // `ctx()` is mountSheetSelect's: { s, xl }. `go(place)` takes the reader to
  // the source, `shown()` hears that the pane changed size. The return is
  // { on(range), items() }: `on` takes each selection, `items` the menu's.
  mountPivotPanel(stage, pane, ctx, { go, shown, signal } = {}) {
    const kit = window.xlsxKit, esc = this.esc;
    stage.classList.add('@container');
    const panel = document.createElement('aside');
    panel.setAttribute('data-sheet', 'pivot');
    panel.setAttribute('data-sd-taps', '');
    panel.className = 'absolute inset-x-0 bottom-0 flex h-[45%] flex-col border-t border-base-300 bg-base-100 text-sm ' +
      '@2xl:left-auto @2xl:h-full @2xl:w-80 @2xl:border-t-0 @2xl:border-l';
    panel.hidden = true;
    stage.append(panel);
    const ROOM = ['bottom-[45%]', '@2xl:bottom-0', '@2xl:right-80'];

    const MUTED = 'text-base-content/60';
    const HIT = 'data-hit:bg-primary/10 aria-expanded:bg-primary/10';
    const icon = Object.fromEntries(this.PIVOT_AREAS.map(([k, , i]) => [k, i]));
    const label = Object.fromEntries(this.PIVOT_AREAS.map(([k, l]) => [k, l]));
    const glyph = (i, name, cls = MUTED) => `<i class="${i} shrink-0 text-sm ${cls}" role="img" aria-label="${esc(name)}"></i>`;
    // A field that leaves something out, as Excel marks it: a funnel, filled
    // so that it is not the outline one that stands for the Filters area.
    const FUNNEL = glyph('ph-fill ph-funnel', 'Filtered', 'text-primary');
    const arrow = (s) => /^[↑↓]/.test(s || '') ? glyph(s[0] === '↓' ? 'ph ph-sort-descending' : 'ph ph-sort-ascending', 'Sorted: ' + s.slice(1).trim()) : '';

    // A field in an area. `data-pivot-open` is what it opens: its area and place.
    const chip = (f, k, n, all) => {
      if (f.values) return `<li class="flex items-center gap-1.5 rounded-md border border-dashed border-base-300 px-2 py-1 ${MUTED}"><i class="ph ph-sigma text-sm" aria-hidden="true"></i>Values</li>`;
      const under = [f.by, f.show, f.filter].filter(Boolean).join(' · ');
      return `<li><button type="button" data-pivot-field="${f.field}" data-pivot-open="${k}:${n}" aria-expanded="false"
        class="w-full cursor-pointer rounded-md border border-base-300 bg-base-100 px-2 py-1 text-left shadow-xs hover:border-primary/50 aria-expanded:border-primary ${HIT}">
        <span class="flex items-center gap-1.5"><span class="min-w-0 grow wrap-anywhere">${esc(f.name.trim())}</span>${
          arrow(f.sort)}${k === 'filters' ? all[f.field]?.filtered ? FUNNEL : '' : f.filter ? FUNNEL : ''}<i class="ph ph-caret-down shrink-0 text-xs text-base-content/40" aria-hidden="true"></i></span>${
          under ? `<span class="block text-xs wrap-anywhere ${MUTED}">${esc(under)}</span>` : ''}</button></li>`;
    };
    const line = (f) => {
      const used = f.areas.length;
      return `<li><button type="button" data-pivot-field="${f.field}" data-pivot-open="fields:${f.field}" aria-expanded="false"
        class="flex w-full cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-left hover:bg-base-200/70 ${HIT}">
        <i class="${used ? 'ph-fill ph-check-square text-primary' : 'ph ph-square text-base-content/30'} shrink-0 text-base" aria-hidden="true"></i>
        <span class="min-w-0 grow wrap-anywhere ${used ? 'font-semibold' : MUTED}">${esc(f.name.trim())}</span>${
        f.calculated ? glyph('ph ph-function', 'Calculated field') : ''}${f.filtered ? FUNNEL : ''}${
        f.areas.map(a => glyph('ph ' + icon[a], label[a])).join('')}</button></li>`;
    };
    const html = (p) => {
      const src = p.source, all = p.fields;
      const from = !src ? '' : src.place
        ? `<button type="button" data-pivot-go class="min-w-0 cursor-pointer text-left text-primary hover:underline wrap-anywhere">${esc(src.text)}</button>`
        : `<span class="min-w-0 wrap-anywhere">${esc(src.text)}</span>`;
      const totals = p.layout?.totals;
      const foot = p.layout ? [p.layout.form && `<span class="flex items-center gap-1.5"><i class="ph ph-layout text-sm" aria-hidden="true"></i>${esc(p.layout.form[0].toUpperCase() + p.layout.form.slice(1))} layout</span>`,
        `<span class="flex items-center gap-1.5"><i class="ph ph-equals text-sm" aria-hidden="true"></i>${totals === 'none' ? 'No grand totals' : `Grand totals for ${totals}`}</span>`].filter(Boolean).join('') : '';
      return `<div class="flex shrink-0 items-start gap-2 border-b border-base-200 py-1 pl-3 pr-1.5">
          <div class="flex min-w-0 grow flex-wrap items-baseline gap-x-2">
            <span class="font-semibold leading-6 wrap-anywhere">${esc(p.name || 'PivotTable')}</span>${from}${src?.records
              ? `<span class="shrink-0 text-xs ${MUTED}">${window.plural(src.records, 'record')}</span>` : ''}</div>
          ${src?.records || src?.place ? `<button type="button" data-pivot-explore aria-label="Explore the source rows" data-title-tip="Explore the source rows" class="btn btn-ghost btn-xs btn-square shrink-0"><i class="ph ph-arrows-out text-base"></i></button>` : ''}
          <button type="button" data-pivot-close aria-label="Close" class="btn btn-ghost btn-xs btn-square shrink-0"><i class="ph ph-x text-base"></i></button>
        </div>
        <div data-pivot-scroll class="flex min-h-0 grow flex-col overflow-auto @2xl:overflow-hidden">
          <div class="order-1 shrink-0 border-b border-base-300 bg-base-200/60 p-2 @2xl:order-2 @2xl:max-h-[65%] @2xl:overflow-auto @2xl:border-b-0 @2xl:border-t">
            <div class="grid grid-cols-2 gap-x-2 gap-y-2.5">
            ${this.PIVOT_AREAS.map(([k, name, i]) => `<section data-pivot-area="${k}" aria-label="${name}" class="min-w-0 @2xl:min-h-16">
              <h3 class="flex items-center gap-1.5 px-1 text-xs font-semibold ${MUTED}"><i class="ph ${i} text-sm" aria-hidden="true"></i>${name}</h3>
              ${p[k].length ? `<ul class="mt-1 flex flex-col gap-1">${p[k].map((f, n) => chip(f, k, n, all)).join('')}</ul>`
                : '<div data-pivot-none class="mt-1 h-7 rounded-md border border-dashed border-base-300"></div>'}</section>`).join('')}
            </div>
            ${foot ? `<div data-pivot-layout class="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs ${MUTED}">${foot}</div>` : ''}
          </div>
          <ul data-pivot-fields aria-label="Fields" class="order-2 shrink-0 px-1.5 py-1.5 @2xl:order-1 @2xl:min-h-0 @2xl:shrink @2xl:grow @2xl:overflow-auto">${all.map(line).join('')}</ul>
        </div>`;
    };

    // A FIELD'S SETTINGS, in a panel-tip: beside the panel, level with the field
    // pressed, or over the field where the panel fills the width.
    const MOST = 300;
    const settings = (key) => {
      const [k, n] = key.split(':'), f = setup[k][n], field = setup.fields[f.field];
      const about = (k === 'values' ? f.about : field.about) || [], items = k === 'values' ? [] : field.items || [];
      const on = items.filter(x => x.on).length, where = k === 'fields' ? f.areas : [k];
      return `<div class="flex items-start gap-2 border-b border-base-200 px-3 py-2">
          <div class="min-w-0 grow font-semibold wrap-anywhere">${esc(f.name.trim())}</div>
          <div class="flex shrink-0 items-center gap-2 pt-0.5 text-xs ${MUTED}">${where.map(a => `<span class="flex items-center gap-1"><i class="ph ${icon[a]} text-sm" aria-hidden="true"></i>${label[a]}</span>`).join('') || 'Not in use'}</div></div>
        ${about.length ? `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2">${about.map(([l, v]) =>
          `<dt class="text-xs leading-5 ${MUTED}">${esc(l)}</dt><dd class="wrap-anywhere">${esc(v[0].toUpperCase() + v.slice(1))}</dd>`).join('')}</dl>` : ''}
        ${items.length ? `<div class="${about.length ? 'border-t border-base-200 ' : ''}px-3 py-2"><div class="flex justify-between text-xs ${MUTED}"><span>Items</span><span class="tabular-nums">${
          on < items.length ? `${on} of ${items.length}` : items.length}</span></div>
          <ul class="mt-1">${items.slice(0, MOST).map(x => `<li class="flex items-start gap-2 py-px"${x.on ? '' : ' data-off'}>${where.length
            ? `<i class="ph ${x.on ? 'ph-check text-primary' : 'ph-minus text-base-content/30'} mt-1 shrink-0 text-xs" role="img" aria-label="${x.on ? 'Shown' : 'Filtered out'}"></i>` : ''}<span class="min-w-0 wrap-anywhere ${x.on ? '' : 'text-base-content/50'}">${esc(x.name)}</span></li>`).join('')}${
            items.length > MOST ? `<li class="text-xs ${MUTED}">${items.length - MOST} more</li>` : ''}</ul></div>` : ''}
        ${about.length || items.length ? '' : `<div class="px-3 py-2 ${MUTED}">No settings of its own</div>`}`;
    };
    let tip = null, opened = '';
    const shut = () => {
      if (!opened) return;
      opened = '';
      tip.hidden = true;
      for (const el of panel.querySelectorAll('[aria-expanded="true"]')) el.setAttribute('aria-expanded', 'false');
    };
    const openField = async (el) => {
      const key = el.dataset.pivotOpen, again = opened === key;
      shut();
      if (again) return;
      if (!window.PanelTip) await ViewRegistry.loadLib?.('kits/panel-tip.js');
      if (!window.PanelTip || !el.isConnected || panel.hidden) return;
      if (!tip) {
        tip = document.createElement('div');
        tip.setAttribute('data-pivot-tip', '');
        tip.setAttribute('role', 'dialog');
        tip.className = 'fixed z-[90] overflow-auto rounded-box border border-base-300 bg-base-100 text-sm shadow-lg';
        document.body.append(tip);
        const wired = window.PanelTip.wire(tip, { onClose: shut, except: ['[data-pivot-open]'], stale: 'geometry', label: 'pivot field' });
        signal?.addEventListener('abort', () => { wired.detach(); tip.remove(); });
      }
      opened = key;
      tip.innerHTML = settings(key);
      tip.setAttribute('aria-label', el.textContent.trim());
      tip.hidden = false;
      tip.scrollTop = 0;
      el.setAttribute('aria-expanded', 'true');
      const W = 300, at = el.getBoundingClientRect(), side = panel.getBoundingClientRect().left - 8 - W;
      const beside = side >= 16;
      window.PanelTip.place(beside ? { left: side, right: side, top: at.bottom, bottom: at.top } : el, tip,
        { width: W, gap: beside ? 0 : 4, maxHeight: 460, apply: true });
    };

    let at = null, setup = null, drawn = null, closed = false;
    const open = (on) => {
      if (panel.hidden === !on) return;
      panel.hidden = !on;
      if (!on) shut();
      for (const c of ROOM) pane.classList.toggle(c, on);
      if (on) shown?.();
    };
    const draw = () => {
      if (at && !closed && drawn !== at) {
        shut();
        setup = kit.pivotSetup(ctx().xl, at);
        panel.innerHTML = html(setup);
        drawn = at;
      }
      open(!!at && !closed);
    };

    // NOT UNDER A PRESS. A mouse selects on its way down, and a panel opened
    // then would land under the pointer, which reads as a drag past the sheet's
    // edge and scrolls it. So the panel waits for the button to come up.
    let pressed = false;
    pane.addEventListener('pointerdown', (e) => { pressed = e.pointerType === 'mouse'; }, true);
    for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => {
      if (!pressed) return;
      pressed = false;
      draw();
    }, { signal });

    panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-pivot-close]')) { closed = true; draw(); return; }
      if (e.target.closest('[data-pivot-explore]')) { this.openPivotRows(stage.parentElement, ctx().xl, at, { signal }); return; }
      const field = e.target.closest('[data-pivot-open]');
      if (field) { openField(field); return; }
      if (!e.target.closest('[data-pivot-go]')) return;
      const { sheet, ref } = setup.source.place;
      const [cell, to] = ref.replace(/\$/g, '').split(':');
      go?.({ sheet, cell, to });
    });
    // A field pointed at, or tapped, is marked in the list and in its areas.
    const hit = (e) => {
      const i = e.type === 'pointerleave' ? null : e.target.closest('[data-pivot-field]')?.dataset.pivotField;
      for (const el of panel.querySelectorAll('[data-pivot-field]')) el.toggleAttribute('data-hit', el.dataset.pivotField === i);
    };
    for (const t of ['pointerover', 'click', 'pointerleave']) panel.addEventListener(t, hit);

    return {
      on(range) {
        const m = range?.kind === 'cell' && /^([A-Z]+)(\d+)$/.exec(range.active);
        const { s, xl } = ctx();
        // A page can hold an older reader for a while after a release, without
        // pivotAt; selecting has to work all the same.
        const next = m && xl && kit.pivotAt?.(xl, s, Number(m[2]), kit.colIndex(range.active)) || null;
        if (next !== at) closed = false;
        at = next;
        if (!pressed) draw();
      },
      items: () => at && closed ? [{ heading: 'PivotTable' },
        { label: 'Show fields', icon: 'ph-sidebar-simple', run: () => { closed = false; draw(); } }] : [],
    };
  },

  // THE PIVOT'S SOURCE ROWS, TO MOVE ABOUT: over the sheet, the table explorer
  // the viewer opens a CSV in (kits/tabular-explorer.js), its pivot starting on
  // the workbook's fields (xlsxKit.pivotStart). Nothing here writes to the
  // workbook. What the explorer has no place for is listed above it.
  async openPivotRows(root, xl, part, { signal } = {}) {
    const esc = this.esc, start = window.xlsxKit.pivotStart?.(xl, part);
    const over = document.createElement('section');
    over.setAttribute('data-sheet', 'explore');
    over.setAttribute('data-sd-taps', '');
    over.setAttribute('aria-label', 'Source rows');
    over.className = 'absolute inset-0 z-10 flex flex-col bg-base-100';
    root.classList.add('relative');
    root.querySelector(':scope > [data-sheet="explore"]')?.remove();
    const rows = start && start.rows.length;
    over.innerHTML = `<div class="flex shrink-0 items-start gap-2 border-b border-base-300 py-1 pl-3 pr-1.5 text-sm">
        <div class="flex min-w-0 grow flex-wrap items-baseline gap-x-2"><span class="font-semibold leading-6 wrap-anywhere">${esc(start?.name || 'PivotTable')}</span>${start ? `<span class="min-w-0 wrap-anywhere text-base-content/70">${esc(start.source)}</span>
          <span class="text-xs text-base-content/60">${start.from === 'cache' ? 'rows as last refreshed' : 'rows as the sheet has them'}${start.more ? `, first ${rows.toLocaleString()} of ${(rows + start.more).toLocaleString()}` : ''}</span>` : ''}</div>
        ${start ? '<button type="button" data-explore-reset aria-label="Start again from the workbook\'s fields" data-title-tip="Start again from the workbook\'s fields" class="btn btn-ghost btn-xs btn-square shrink-0"><i class="ph ph-arrow-counter-clockwise text-base"></i></button>' : ''}
        <button type="button" data-explore-close aria-label="Back to the sheet" class="btn btn-ghost btn-xs btn-square shrink-0"><i class="ph ph-x text-base"></i></button>
      </div>
      ${start?.left.length ? `<div data-explore-left class="flex max-h-[30%] shrink-0 flex-wrap gap-x-4 gap-y-0.5 overflow-auto border-b border-base-300 bg-base-200/60 px-3 py-1.5 text-sm">
        <span class="font-semibold text-base-content/60">Not carried over</span>${start.left.map(x => `<span class="wrap-anywhere"><span class="font-medium">${esc(x.name)}</span> <span class="text-base-content/70">${esc(x.why)}</span></span>`).join('')}</div>` : ''}
      <div data-explore-body class="min-h-0 grow">${start ? '' : '<p class="p-4 text-sm text-base-content/70">The workbook holds no source rows for this pivot.</p>'}</div>`;
    root.append(over);
    let exp = null;
    const keys = new AbortController();
    const close = () => { keys.abort(); exp?.destroy(); exp = null; over.remove(); };
    signal?.addEventListener('abort', close, { signal: keys.signal });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); close(); } }, { signal: keys.signal });
    const mount = () => {
      exp?.destroy();
      exp = window.TabularExplorer.mount(over.querySelector('[data-explore-body]'),
        { rows: start.rows, columns: start.columns, name: (start.name || 'pivot') + '.csv', opts: { pivot: start.state } });
    };
    over.addEventListener('click', (e) => {
      if (e.target.closest('[data-explore-close]')) close();
      else if (exp && e.target.closest('[data-explore-reset]')) mount();
    });
    over.querySelector('[data-explore-close]').focus?.({ preventScroll: true });
    if (!start) return;
    try {
      const lib = (name, path) => window[name] ? null : this.loadLib(path);
      await Promise.all([...this.TABULATOR.map(a => this.loadAsset(a)), lib('TabularExplorer', 'kits/tabular-explorer.js'), lib('TableStats', 'kits/table-stats.js'), lib('rowMenu', 'kits/row-menu.js')]);
      if (!keys.signal.aborted) mount();
    } catch (e) {
      over.querySelector('[data-explore-body]').innerHTML = `<p class="p-4 text-sm text-error">Could not open the rows: ${esc(e.message)}</p>`;
    }
  },
});
