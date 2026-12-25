// drag-splitter.js — the drag-splitter: the line a reader drags to resize two
// adjoining areas, after WPF's GridSplitter. This file is the engine; the
// Alpine wrapper is alpineComponents/drag-splitter.js.
//
// Framework-free and DOM-only, the same shape as swipe-deck.js and
// chat-render.js, loaded via gh.load. It owns the GESTURE and nothing else:
// the caller places the handle, decides what the number means, and applies it.
// That split is not tidiness. A drag-splitter in a CSS grid moves a track; the
// one between the app's docked deck and the list behind it moves a custom
// property that a `fixed` overlay and a `padding-right` both read. A kit that
// owned the layout could serve one of those and would have to be forked for the
// other, which is how the estate ends up with two drag-splitters again.
//
//   dragSplitter.attach(handle, {
//     axis: 'col',                       // 'col' a vertical line | 'row' a horizontal one
//     bounds: () => el.getBoundingClientRect(),   // what the percentage is OF
//     from: 'end',                       // measure the pane at the right/bottom
//     value: () => pct,                  // the current split, 0..100
//     onChange: pct => { … },            // during the drag, rAF-throttled
//     onCommit: pct => { … },            // once, on release
//     min: 20, max: 80, step: 2,   // min/max also take () => pct
//   }) -> { destroy(), refresh() }
//
(() => {
  // The sheet's reasons, in its order, kept out of the text a page carries.
  // - The line carries a grip, a pill at its middle: a hairline is not something
  //   a finger believes it can take hold of. Its border is base-content at 22%,
  //   since base-300 on the base-300 line would lose the grip at rest.
  // - ::after is the hit area, 15px past the line on both sides and invisible.
  // - The readout sits about 96px off the grip, clear of a thumb, and floats over
  //   the panes, which is why the handle raises its z-index while dragging.
  // - The drag classes go on the document: the pointer leaves the track, and
  //   without them it turns into a text caret and selects the page.
  const CSS = `
/* exempt-all(kit): the drag-splitter draws inside whatever host lays out the split, with or without Tailwind, and the host owns only the grid track */
.drag-splitter{position:relative;touch-action:none;
  display:flex;align-items:center;justify-content:center;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;
  --drag-splitter-line:var(--color-base-300)}
.drag-splitter.is-col{cursor:col-resize;background:linear-gradient(to right,transparent calc(50% - .5px),
  var(--drag-splitter-line) calc(50% - .5px),var(--drag-splitter-line) calc(50% + .5px),transparent calc(50% + .5px))}
.drag-splitter.is-row{cursor:row-resize;background:linear-gradient(to bottom,transparent calc(50% - .5px),
  var(--drag-splitter-line) calc(50% - .5px),var(--drag-splitter-line) calc(50% + .5px),transparent calc(50% + .5px))}
.drag-splitter:hover,.drag-splitter:focus-visible{--drag-splitter-line:var(--color-primary)}
.drag-splitter:hover::before,.drag-splitter:focus-visible::before{border-color:var(--color-primary)}
.drag-splitter:focus-visible{outline:none}
.drag-splitter::before{content:"";flex:none;border-radius:999px;
  background:var(--color-base-100);
  border:1px solid color-mix(in srgb,var(--color-base-content) 22%,transparent);
  box-shadow:0 1px 3px rgb(15 23 42 / .14);
  transition:border-color .12s,background-color .12s,width .12s,height .12s}
.drag-splitter.is-col::before{width:8px;height:40px}
.drag-splitter.is-row::before{height:8px;width:40px}
.drag-splitter::after{content:"";position:absolute;top:0;left:0;right:0;bottom:0}
.drag-splitter.is-col::after{left:-15px;right:-15px}
.drag-splitter.is-row::after{top:-15px;bottom:-15px}
.drag-splitter.is-dragging{--drag-splitter-line:var(--color-primary);z-index:30}
.drag-splitter.is-dragging::before{background:var(--color-primary);border-color:var(--color-primary)}
.drag-splitter.is-col.is-dragging::before{width:8px;height:60px}
.drag-splitter.is-row.is-dragging::before{height:8px;width:60px}
.drag-splitter-readout{position:absolute;pointer-events:none;white-space:nowrap;
  font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;
  padding:2px 7px;border-radius:999px;
  background:var(--color-primary);color:var(--color-primary-content);
  box-shadow:0 6px 18px -4px rgb(15 23 42 / .45);
  opacity:0;transition:opacity .1s}
.drag-splitter.is-dragging .drag-splitter-readout{opacity:1}
.drag-splitter.is-col .drag-splitter-readout{left:50%;transform:translateX(-50%);top:calc(50% - 96px)}
.drag-splitter.is-row .drag-splitter-readout{top:50%;transform:translateY(-50%);left:calc(50% - 108px)}
html.drag-splitter-dragging *{user-select:none !important;-webkit-user-select:none !important}
html.drag-splitter-dragging-col *{cursor:col-resize !important}
html.drag-splitter-dragging-row *{cursor:row-resize !important}
`;

  let styled = false;
  function ensureCss() {
    if (styled || document.getElementById('drag-splitter-css')) { styled = true; return; }
    const el = document.createElement('style');
    el.id = 'drag-splitter-css';
    el.textContent = CSS;
    document.head.appendChild(el);
    styled = true;
  }

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function attach(handle, o = {}) {
    if (!handle) throw new Error('drag-splitter: no handle');
    ensureCss();
    const axis = o.axis === 'row' ? 'row' : 'col';
    const vert = axis === 'col';
    // min and max take a number, or a function returning one, and a function
    // is what a caller needs whenever the stop is a PIXEL fact. 300px is 31% of
    // a 980px pane and 16% of a 1920px one, so no fixed percentage expresses it,
    // and the two callers with measured pixel floors (budget-drs' Funding view
    // and its submittal reader) had to open these wide and clamp again inside
    // onChange. That worked and cost two things: aria-valuemin and aria-valuemax
    // then reported stops the handle never honoured, and each caller needed a
    // refresh() to correct a readout this kit had already painted from a value
    // the layout refused. Read on every clamp, so a stop that moves with the
    // container is followed rather than frozen at attach.
    const bound = (v, dflt) => {
      const f = typeof v === 'function' ? v : () => v;
      return () => { const n = Number(f()); return Number.isFinite(n) ? n : dflt; };
    };
    const minOf = bound(o.min, 20), maxOf = bound(o.max, 80);
    const step = Number.isFinite(o.step) ? o.step : 2;
    const from = o.from === 'start' ? 'start' : 'end';
    const read = () => clamp(Number(o.value ? o.value() : 50) || 0, minOf(), maxOf());

    handle.classList.add('drag-splitter', vert ? 'is-col' : 'is-row');
    // What the handle carried before, put back by destroy(): without the
    // listeners it is no control, and must not be announced as one.
    const was = ['role', 'tabindex', 'aria-orientation', 'aria-label', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax']
      .map((name) => [name, handle.getAttribute(name)]);
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', vert ? 'vertical' : 'horizontal');
    if (!handle.hasAttribute('tabindex')) handle.setAttribute('tabindex', '0');
    if (o.label && !handle.getAttribute('aria-label')) handle.setAttribute('aria-label', o.label);

    const readout = document.createElement('span');
    readout.className = 'drag-splitter-readout';
    handle.appendChild(readout);

    // aria-valuemin and aria-valuemax are stamped here rather than once at
    // attach, because a function bound moves with the container. show() runs at
    // attach and on every apply, so the three values are always one reading.
    const show = (pct) => {
      readout.textContent = Math.round(pct) + '%';
      handle.setAttribute('aria-valuenow', String(Math.round(pct)));
      handle.setAttribute('aria-valuemin', String(Math.round(minOf())));
      handle.setAttribute('aria-valuemax', String(Math.round(maxOf())));
    };
    show(read());

    // One rAF per frame at most, shared by the pointer and the keys. The
    // synthetic resize is what makes a child that measured itself once (a
    // table, a chart, a virtualised list) re-measure: nothing else tells it the
    // pane moved, because no window dimension changed.
    let raf = 0;
    const apply = (pct) => {
      show(pct);
      o.onChange?.(pct);
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        window.dispatchEvent(new Event('resize'));
      });
    };

    function onPointerDown(ev) {
      if (ev.button != null && ev.button !== 0) return;
      // Capture is an optimisation, not the mechanism: it keeps a fast drag
      // that outruns the cursor on the handle. It throws on a pointer id the
      // browser does not consider active, and an unguarded throw here aborts
      // before a single listener is attached, so the splitter silently does not
      // drag. The listeners go on window regardless, since captured events
      // still bubble there and one path then serves both.
      try { handle.setPointerCapture(ev.pointerId); } catch {}
      ev.preventDefault();
      handle.classList.add('is-dragging');
      document.documentElement.classList.add('drag-splitter-dragging', vert ? 'drag-splitter-dragging-col' : 'drag-splitter-dragging-row');
      let last = read();
      const move = (e) => {
        const r = o.bounds ? o.bounds() : document.documentElement.getBoundingClientRect();
        const span = vert ? r.width : r.height;
        if (!span) return;
        const away = vert
          ? (from === 'end' ? r.right - e.clientX : e.clientX - r.left)
          : (from === 'end' ? r.bottom - e.clientY : e.clientY - r.top);
        last = clamp(Math.round(away / span * 100), minOf(), maxOf());
        apply(last);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        handle.classList.remove('is-dragging');
        document.documentElement.classList.remove('drag-splitter-dragging', 'drag-splitter-dragging-col', 'drag-splitter-dragging-row');
        o.onCommit?.(last);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }

    // `role="separator"` with no key handler announces a control to a screen
    // reader and then ignores it, and a pointer is the wrong instrument for the
    // last two percent.
    function onKeyDown(ev) {
      const grow = from === 'end' ? -1 : 1;   // which arrow makes this pane bigger
      let next = null;
      const k = ev.key;
      if (k === (vert ? 'ArrowLeft' : 'ArrowUp')) next = read() - step * grow;
      else if (k === (vert ? 'ArrowRight' : 'ArrowDown')) next = read() + step * grow;
      else if (k === 'PageUp') next = read() - step * 5 * grow;
      else if (k === 'PageDown') next = read() + step * 5 * grow;
      else if (k === 'Home') next = from === 'end' ? maxOf() : minOf();
      else if (k === 'End') next = from === 'end' ? minOf() : maxOf();
      if (next == null) return;
      ev.preventDefault();
      const pct = clamp(Math.round(next), minOf(), maxOf());
      apply(pct);
      o.onCommit?.(pct);
    }

    handle.addEventListener('pointerdown', onPointerDown);
    handle.addEventListener('keydown', onKeyDown);
    // A touch that begins on the handle must not also scroll the page under it.
    // `touch-action:none` covers the pointer path; this covers the compatibility
    // events, which preventDefault on a touch event suppresses separately.
    const swallow = (e) => e.preventDefault();
    handle.addEventListener('touchstart', swallow, { passive: false });
    handle.addEventListener('touchmove', swallow, { passive: false });

    return {
      refresh(){ show(read()); },
      destroy(){
        handle.removeEventListener('pointerdown', onPointerDown);
        handle.removeEventListener('keydown', onKeyDown);
        handle.removeEventListener('touchstart', swallow);
        handle.removeEventListener('touchmove', swallow);
        readout.remove();
        for (const [name, v] of was) v == null ? handle.removeAttribute(name) : handle.setAttribute(name, v);
        handle.classList.remove('drag-splitter', 'is-col', 'is-row', 'is-dragging');
      },
    };
  }

  window.dragSplitter = { attach, CSS };
})();
