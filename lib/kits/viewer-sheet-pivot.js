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

  // EXCEL'S FIELD LIST, TO READ: every field of the source, then the four areas
  // with their fields in order. It sits beside the sheet, or under it where the
  // viewer is narrow, and is there while the active cell is in a pivot. Closing
  // it holds until the selection leaves that pivot; the selection's menu opens
  // it again before then.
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

    const note = (t) => t ? `<div class="text-xs text-base-content/60 wrap-anywhere">${esc(t)}</div>` : '';
    const mark = (i) => i == null ? '' : ` data-pivot-field="${i}"`;
    const HIT = 'data-hit:bg-primary/10';
    const entry = (f) => `<li${mark(f.field)} class="rounded px-1.5 py-0.5 ${HIT}">` +
      `<div class="wrap-anywhere${f.values ? ' text-base-content/60' : ''}">${f.values ? 'Σ ' : ''}${esc(f.name.trim())}</div>` +
      note([f.by && f.by + (f.formula ? ` (${f.formula})` : ''), f.show, f.filter, f.sort].filter(Boolean).join(' · ')) + '</li>';
    const html = (p) => {
      const icon = Object.fromEntries(this.PIVOT_AREAS.map(([k, , i]) => [k, i]));
      const src = p.source;
      const from = !src ? '' : src.place
        ? `<button type="button" data-pivot-go class="min-w-0 cursor-pointer text-left text-primary hover:underline wrap-anywhere">${esc(src.text)}</button>`
        : `<span class="min-w-0 wrap-anywhere">${esc(src.text)}</span>`;
      return `<div class="flex shrink-0 items-start gap-2 border-b border-base-200 py-1.5 pl-3 pr-1.5">
          <div class="min-w-0 grow"><div class="font-semibold wrap-anywhere">${esc(p.name || 'PivotTable')}</div>
            ${src ? `<div class="flex items-baseline gap-2">${from}${src.records
              ? `<span class="shrink-0 text-xs text-base-content/60">${window.plural(src.records, 'record')}</span>` : ''}</div>` : ''}</div>
          <button type="button" data-pivot-close aria-label="Close" class="btn btn-ghost btn-xs btn-square shrink-0"><i class="ph ph-x text-base"></i></button>
        </div>
        <div class="flex min-h-0 grow flex-col overflow-auto @2xl:overflow-hidden">
          <div class="order-1 grid shrink-0 grid-cols-2 border-b border-base-300 @2xl:order-2 @2xl:max-h-[65%] @2xl:overflow-auto @2xl:border-b-0 @2xl:border-t">
            ${this.PIVOT_AREAS.map(([k, label, i]) => `<section data-pivot-area="${k}" aria-label="${label}" class="min-w-0 px-1.5 @2xl:min-h-20 py-1.5 even:border-l nth-[n+3]:border-t border-base-200">
              <h3 class="flex items-center gap-1.5 px-1.5 text-xs font-semibold text-base-content/60"><i class="ph ${i} text-sm" aria-hidden="true"></i>${label}</h3>
              <ul class="mt-0.5">${p[k].map(entry).join('')}</ul></section>`).join('')}
          </div>
          <ul data-pivot-fields aria-label="Fields" class="order-2 shrink-0 px-1.5 py-1.5 @2xl:order-1 @2xl:min-h-0 @2xl:shrink @2xl:grow @2xl:overflow-auto">
            ${p.fields.map(f => `<li${mark(f.field)} class="flex items-baseline gap-2 rounded px-1.5 py-0.5 ${HIT}">
              <span class="min-w-0 grow wrap-anywhere ${f.areas.length ? 'font-semibold' : 'text-base-content/60'}">${esc(f.name.trim())}</span>${
              f.areas.map(a => `<i class="ph ${icon[a]} shrink-0 text-base-content/60" aria-label="${this.PIVOT_AREAS.find(x => x[0] === a)[1]}"></i>`).join('')}</li>`).join('')}
          </ul>
        </div>`;
    };

    let at = null, setup = null, drawn = null, closed = false;
    const open = (on) => {
      if (panel.hidden === !on) return;
      panel.hidden = !on;
      for (const c of ROOM) pane.classList.toggle(c, on);
      if (on) shown?.();
    };
    const draw = () => {
      if (at && !closed && drawn !== at) {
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
});
