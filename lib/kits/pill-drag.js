// kits/pill-drag.js: drag a pill onto a drop zone by mouse or by finger,
// with pointer events (inquiry list-grouping-crz1pn). It replaces the
// browser's HTML drag and drop, which a phone does not start. The gesture is
// the budget-drs Stream view's pivot field drag (budget-drs#62,
// app/view/views/stream.js), lifted into a kit:
//
//   - a mouse lifts a pill once it moves 4px; a finger lifts it after a
//     200 ms hold, and a finger that moves 8px before then is a scroll, so a
//     pill row still scrolls sideways from a pill;
//   - once lifted, a non-passive touchmove is cancelled, which holds the
//     page and an iPhone sheet still (docs/ios-sheet-drags.md);
//   - a copy of the pill floats above the pointer, so a finger does not hide
//     it, with a tag the scope's handler writes for the zone under it ("group
//     by repo", "ungroup"), struck through when the drop takes something away;
//   - while a pill is up, each zone of its scope carries data-pill-armed and
//     the zone under the pointer data-pill-over, so a zone shows both states
//     with Tailwind's data-[pill-armed]: and data-[pill-over]: variants;
//   - a press that never lifts stays a tap, the click that follows a drop is
//     swallowed, and Escape or pointercancel drops nothing.
//
// Markup. A pill: data-pill-drag="<key>" data-pill-from="<where it sits>"
// data-pill-scope="<scope>", plus select-none. A zone: data-pill-zone="<name>"
// data-pill-scope="<scope>". The scope keeps two lists on one page apart and
// lets a pill teleported out of its component reach the component's handler.
//
//   PillDrag.on(scope, { drop(d), tag(d) }) -> off()
//       d is { key, from, zone }, zone the zone's name or '' outside every
//       zone. drop(d) runs on release; tag(d), optional, returns the float's
//       tag for the pointer's place now, as { text, away } (away strikes the
//       pill through), or null for none. A bare function is drop alone.
(() => {
  if (window.PillDrag) return;
  const MOUSE_LIFT = 4, TOUCH_SLIP = 8, HOLD = 200;
  const handlers = new Map();
  let g = null, float = null, quiet = 0;

  const zones = (scope) => [...document.querySelectorAll('[data-pill-zone]')].filter((z) => z.dataset.pillScope === scope);
  const zoneAt = (x, y, scope) => {
    const z = document.elementFromPoint(x, y)?.closest?.('[data-pill-zone]');
    return z && z.dataset.pillScope === scope ? z : null;
  };

  function lift() {
    if (!g || g.up) return;
    g.up = true;
    clearTimeout(g.timer);
    try { g.el.setPointerCapture(g.id); } catch {}
    try { navigator.vibrate?.(10); } catch {}
    try { window.getSelection()?.removeAllRanges(); } catch {}
    window.TitleTip?.close?.();
    g.tip = g.el.getAttribute('data-title-tip');
    g.el.removeAttribute('data-title-tip');
    float = document.createElement('div');
    float.setAttribute('aria-hidden', 'true');
    float.className = 'fixed left-0 top-0 z-[2147483000] pointer-events-none whitespace-nowrap rounded-md bg-base-100/95 px-2 py-0.5 text-base font-semibold text-primary shadow-lg';
    float.style.transform = 'translate(-50%, -150%)';
    const nm = document.createElement('span'), tg = document.createElement('span');
    nm.setAttribute('data-nm', ''); nm.textContent = g.el.textContent.trim();
    tg.setAttribute('data-tag', ''); tg.className = 'ml-1.5 text-sm font-normal text-base-content/60';
    float.append(nm, tg);
    document.body.appendChild(float);
    g.el.style.opacity = '0.3';
    zones(g.scope).forEach((z) => z.setAttribute('data-pill-armed', ''));
    track();
  }
  function track() {
    const z = zoneAt(g.x, g.y, g.scope);
    if (z !== g.hot) { g.hot?.removeAttribute('data-pill-over'); g.hot = z; z?.setAttribute('data-pill-over', ''); }
    const h = handlers.get(g.scope);
    let t = null;
    try { t = h?.tag?.({ key: g.key, from: g.from, zone: z?.dataset.pillZone || '' }) || null; } catch {}
    float.querySelector('[data-tag]').textContent = t?.text || '';
    float.querySelector('[data-nm]').classList.toggle('line-through', !!t?.away);
    float.classList.toggle('text-error', !!t?.away);
    float.classList.toggle('text-primary', !t?.away);
    float.classList.toggle('opacity-50', !t);
    const half = float.offsetWidth / 2 + 4;
    float.style.left = Math.min(window.innerWidth - half, Math.max(half, g.x)) + 'px';
    float.style.top = g.y + 'px';
  }
  function end() {
    const was = g;
    g = null;
    if (!was) return null;
    clearTimeout(was.timer);
    float?.remove(); float = null;
    was.el.style.opacity = '';
    if (was.tip != null) was.el.setAttribute('data-title-tip', was.tip);
    zones(was.scope).forEach((z) => { z.removeAttribute('data-pill-armed'); z.removeAttribute('data-pill-over'); });
    return was;
  }

  document.addEventListener('pointerdown', (e) => {
    const el = e.target?.closest?.('[data-pill-drag]');
    if (!el || e.button > 0 || g) return;
    g = { el, key: el.dataset.pillDrag, from: el.dataset.pillFrom || '', scope: el.dataset.pillScope || '',
          id: e.pointerId, mouse: e.pointerType === 'mouse', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, up: false, hot: null };
    if (!g.mouse) g.timer = setTimeout(lift, HOLD);
  });
  window.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.up) {
      const d = Math.hypot(g.x - g.x0, g.y - g.y0);
      if (g.mouse) { if (d > MOUSE_LIFT) lift(); }
      else if (d > TOUCH_SLIP) end();
      return;
    }
    e.preventDefault();
    track();
  });
  window.addEventListener('pointerup', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const z = g.up ? zoneAt(e.clientX, e.clientY, g.scope) : null;
    const was = end();
    if (!was.up) return;
    quiet = Date.now() + 400;
    const h = handlers.get(was.scope), drop = typeof h === 'function' ? h : h?.drop;
    try { drop?.({ key: was.key, from: was.from, zone: z?.dataset.pillZone || '' }); } catch (err) { console.error(err); }
  });
  window.addEventListener('pointercancel', (e) => { if (g && e.pointerId === g.id) end(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && g?.up) end(); });
  document.addEventListener('touchmove', (e) => { if (g?.up) e.preventDefault(); }, { passive: false });
  // A long press on a pill is the drag's, not the browser's menu.
  document.addEventListener('contextmenu', (e) => { if (e.target?.closest?.('[data-pill-drag]')) e.preventDefault(); });
  // The click a drop's release fires is the drag's, not a tap.
  document.addEventListener('click', (e) => {
    if (Date.now() < quiet) { e.preventDefault(); e.stopPropagation(); quiet = 0; }
  }, true);

  function on(scope, handler) {
    handlers.set(scope, handler);
    return () => { if (handlers.get(scope) === handler) handlers.delete(scope); };
  }

  window.PillDrag = { HOLD, on };
})();
