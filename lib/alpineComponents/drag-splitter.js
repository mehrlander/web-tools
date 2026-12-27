// alpineComponents/drag-splitter.js — the drag-splitter as an Alpine component:
// the line a reader drags to resize two adjoining areas, after WPF's
// GridSplitter. The gesture, the keys and the ARIA are kits/drag-splitter.js;
// this is the thin shell that holds the size and applies it, so a host writes
// one element instead of an attach call, a store and a reset.
//
// Load the kit first, then this, before alpine-bundle.js:
//   await gh.load('kits/drag-splitter.js');
//   await gh.load('alpineComponents/drag-splitter.js');
//
// Usage, on the element that becomes the drag-splitter, placed between the two
// areas in the host's own layout (a grid track or a flex item):
//   <div x-data="dragSplitter({ axis: 'row', sets: '--list-h', store: 'my-list-h' })"></div>
//
// Options; a size is in `unit`, and min and max also take a function:
//   axis      'col' (a vertical line, sizing a width) | 'row' (a horizontal
//             line, sizing a height); default 'col'
//   from      'start': the area sized is before the line (left, above);
//             'end': after it. Default 'start'
//   unit      'px' | '%' of the span; default 'px'
//   sets      a CSS custom property written on the parent, as `<size><unit>`;
//             the host's layout reads it, with its default as the fallback
//   store     a localStorage key: the size on release, restored on init
//   min, max  the stops, in `unit`, or a function (el, span) => stop, span
//             being the parent's extent in px; default 5% and 95% of it
//   label     the drag-splitter's name for a screen reader
//
// The component holds `size` (null until dragged or restored) and `reset()`,
// which a double-click also runs: it removes the property and the stored size,
// so the host's own default applies again. The kit's handle is `split`.
document.addEventListener('alpine:init', function () {
  Alpine.data('dragSplitter', function (o) {
    o = o || {};
    const axis = o.axis === 'row' ? 'row' : 'col';
    const from = o.from === 'end' ? 'end' : 'start';
    const pct = o.unit === '%';
    const stop = (v, el, px) => (typeof v === 'function' ? v(el, px) : v);
    let frame = null, off = () => {};

    return {
      size: null,
      split: null,

      init() {
        const el = this.$el;
        // Without the kit, and no loader to fetch it, there is no drag-splitter
        // and the host's default layout stands, as it would without this.
        const ready = window.dragSplitter ? Promise.resolve()
          : (window.gh?.load ? window.gh.load('kits/drag-splitter.js') : Promise.resolve());
        ready.then(() => this._mount(el)).catch(e => window.__note?.(e, {
          where: 'alpineComponents/drag-splitter.js', why: 'there is no line to drag, and the layout keeps its own size' }));
      },

      _mount(el) {
        if (this.split || !window.dragSplitter || !el.isConnected) return;
        frame = el.parentElement;
        const extent = t => { const r = t?.getBoundingClientRect(); return (r && (axis === 'row' ? r.height : r.width)) || 0; };
        const span = () => extent(frame);
        const toPct = v => (pct ? v : (span() ? v / span() * 100 : 0));
        const fromPct = p => (pct ? p : p * span() / 100);
        // The size before any drag: the area on the `from` side, as it stands.
        const measured = () => {
          const v = extent(from === 'start' ? el.previousElementSibling : el.nextElementSibling);
          return pct ? (span() ? v / span() * 100 : 0) : v;
        };
        const minPct = () => (o.min == null ? 5 : toPct(Number(stop(o.min, el, span()))));
        const maxPct = () => (o.max == null ? 95 : toPct(Number(stop(o.max, el, span()))));
        // A frame that is hidden has no width to hold a size against, so the
        // size waits for it to show.
        const apply = (v) => {
          if (!span()) return;
          this.size = Math.round(Math.max(fromPct(minPct()), Math.min(fromPct(maxPct()), v)));
          if (o.sets) frame.style.setProperty(o.sets, this.size + (pct ? '%' : 'px'));
        };

        let kept = NaN;
        if (o.store) try { kept = Number(localStorage.getItem(o.store)); } catch {}
        if (kept > 0) { this.size = kept; apply(kept); }

        this.split = window.dragSplitter.attach(el, {
          axis, from, label: o.label, min: minPct, max: maxPct,
          bounds: () => frame.getBoundingClientRect(),
          value: () => toPct(this.size != null ? this.size : measured()),
          onChange: p => { apply(fromPct(p)); this.split?.refresh(); },
          onCommit: p => {
            apply(fromPct(p));
            if (o.store) try { localStorage.setItem(o.store, String(this.size)); } catch {}
          },
        });
        const reset = () => this.reset();
        el.addEventListener('dblclick', reset);
        // A container can change size without a window resize (a docked deck,
        // a sidebar). Re-clamp a kept size and keep the ARIA stops current.
        const watch = window.ResizeObserver && new ResizeObserver(() => {
          if (this.size != null) apply(this.size);
          this.split?.refresh();
        });
        watch?.observe(frame);
        off = () => { watch?.disconnect(); el.removeEventListener('dblclick', reset); };
      },

      reset() {
        this.size = null;
        if (o.sets) frame?.style.removeProperty(o.sets);
        if (o.store) try { localStorage.removeItem(o.store); } catch {}
        this.split?.refresh();
      },

      destroy() {
        off();
        this.split?.destroy();
        this.split = null;
      },
    };
  });
});
