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
//     swallowed however late it comes (a drop that redraws a long list can
//     hold it back past any deadline, budget-drs#179), and Escape or
//     pointercancel drops nothing.
//
// Markup. A pill: data-pill-drag="<key>" data-pill-from="<where it sits>"
// data-pill-scope="<scope>", plus select-none. A zone: data-pill-zone="<name>"
// data-pill-scope="<scope>". The scope keeps two lists on one page apart and
// lets a pill teleported out of its component reach the component's handler.
//
//   PillDrag.on(scope, { drop(d), tag(d), still(d, el) }) -> off()
//       d is { key, from, zone, at }, zone the zone's name or '' outside
//       every zone, at the slot index in a data-pill-slots zone (else
//       absent). drop(d) runs on release; tag(d), optional, returns the
//       float's tag for the pointer's place now, as { text, away } (away
//       strikes the pill through), or null for none; still(d, el), optional,
//       takes a long press released in place. A bare function is drop alone.
//   PillDrag.slotAt(zone, x, y) -> the slot index at a point, or undefined
(() => {
  if (window.PillDrag) return;
  const MOUSE_LIFT = 4, TOUCH_SLIP = 8, HOLD = 200;
  const handlers = new Map();
  let g = null, float = null, bar = null, quiet = false;

  const zones = (scope) => [...document.querySelectorAll('[data-pill-zone]')].filter((z) => z.dataset.pillScope === scope);
  const zoneAt = (x, y, scope) => {
    const z = document.elementFromPoint(x, y)?.closest?.('[data-pill-zone]');
    return z && z.dataset.pillScope === scope ? z : null;
  };

  // The pointer's place among a zone's slots: each slot it is past (below
  // its line, or on its line right of its middle) counts.
  const slotsOf = (zone) => (zone?.hasAttribute('data-pill-slots') ? [...zone.querySelectorAll('[data-pill-slot]')] : null);
  function slotAt(zone, x, y) {
    const slots = slotsOf(zone);
    if (!slots) return undefined;
    let at = 0;
    for (const s of slots) {
      const r = s.getBoundingClientRect();
      if (y > r.bottom + 4 || (y >= r.top - 4 && x > r.left + r.width / 2)) at++;
    }
    return at;
  }
  const dOf = (z, x, y) => {
    const d = { key: g.key, from: g.from, zone: z?.dataset.pillZone || '' };
    const at = slotAt(z, x, y);
    if (at !== undefined) d.at = at;
    return d;
  };
  // The upright bar in the gap a drop at `at` fills.
  function showBar(z, at) {
    const slots = slotsOf(z);
    if (!slots?.length || at === undefined) { if (bar) bar.hidden = true; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.setAttribute('aria-hidden', 'true');
      bar.setAttribute('data-pill-bar', '');
      bar.className = 'fixed z-[2147482999] w-0.5 rounded-full bg-primary pointer-events-none';
      document.body.appendChild(bar);
    }
    const r = (slots[Math.min(at, slots.length - 1)]).getBoundingClientRect();
    bar.style.left = (at < slots.length ? r.left - 3 : r.right + 3) + 'px';
    bar.style.top = (r.top - 2) + 'px';
    bar.style.height = (r.height + 4) + 'px';
    bar.hidden = false;
  }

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
    g.lx = g.x; g.ly = g.y;
    zones(g.scope).forEach((z) => z.setAttribute('data-pill-armed', ''));
    track();
  }
  function track() {
    const z = zoneAt(g.x, g.y, g.scope);
    if (z !== g.hot) { g.hot?.removeAttribute('data-pill-over'); g.hot = z; z?.setAttribute('data-pill-over', ''); }
    const h = handlers.get(g.scope);
    const d = dOf(z, g.x, g.y);
    let t = null;
    try { t = h?.tag?.(d) || null; } catch {}
    showBar(t ? z : null, d.at);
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
    if (bar) bar.hidden = true;
    was.el.style.opacity = '';
    if (was.tip != null) was.el.setAttribute('data-title-tip', was.tip);
    zones(was.scope).forEach((z) => { z.removeAttribute('data-pill-armed'); z.removeAttribute('data-pill-over'); });
    return was;
  }

  // quiet holds for the one click a drag's release fires. The next press or
  // key clears it, so a release that fires no click (an iPhone long press)
  // cannot swallow a later real tap.
  document.addEventListener('pointerdown', (e) => {
    quiet = false;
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
    const d = g.up ? dOf(z, e.clientX, e.clientY) : null;
    const still = g.up && !g.mouse && Math.hypot(e.clientX - g.lx, e.clientY - g.ly) <= TOUCH_SLIP;
    const was = end();
    if (!was.up) return;
    quiet = true;
    const h = handlers.get(was.scope), drop = typeof h === 'function' ? h : h?.drop;
    if (still && h?.still) { try { h.still(d, was.el); } catch (err) { console.error(err); } return; }
    try { drop?.(d); } catch (err) { console.error(err); }
  });
  window.addEventListener('pointercancel', (e) => { if (g && e.pointerId === g.id) end(); });
  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    quiet = false;
    // Letting go after Escape fires a click too, and it is no more a tap than
    // a drop's is.
    if (e.key === 'Escape' && g?.up) { end(); quiet = true; }
  });
  document.addEventListener('touchmove', (e) => { if (g?.up) e.preventDefault(); }, { passive: false });
  // A long press on a pill is the drag's, not the browser's menu.
  document.addEventListener('contextmenu', (e) => { if (e.target?.closest?.('[data-pill-drag]')) e.preventDefault(); });
  // The click a drop's release fires is the drag's, not a tap.
  document.addEventListener('click', (e) => {
    if (quiet) { e.preventDefault(); e.stopPropagation(); quiet = false; }
  }, true);

  function on(scope, handler) {
    handlers.set(scope, handler);
    return () => { if (handlers.get(scope) === handler) handlers.delete(scope); };
  }

  window.PillDrag = { HOLD, on, slotAt };
})();
