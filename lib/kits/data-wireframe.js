// kits/data-wireframe.js: the page on screen drawn with the name of each property in
// place of its value (window.DataWireframe). The FAB sidebar's Data tab
// (kits/fab-data.js) shows it above the files a view reads.
//
// A view says where each value stands and where it comes from:
//   data-props="row|detail"   on the element that holds one item's values: the list's
//                             row, and the card or page of the item picked
//   data-props="part"         on a part of the detail that stands beside the rest, such as
//                             the open question of an inquiry, with data-props-name; it is
//                             drawn on its own
//   data-prop="<key>"         on each element that shows one value
//   data-prop-each            on each item of a repeated set, drawn once with its count
// and its model (kits/view-declarations.js) gives `slots`, one per key: { key, name?, from },
// a slot with no name taking its field's, and `from` holding, for each kind of item, the list of [{ in, field, note?, or?, needs? }]:
// `in` a declared source's path, `field` the property inside it, `or` a second choice
// used where the first is empty, `needs` a value of the item without which the entry
// is passed over. The view's `item()` returns { kind, fill, has } for the item on screen.
//
// The drawing is read off the page: elements that stand on one line there share a line
// here, a wide one is wider, and a gap stays a gap. A box is never narrower than its
// name, so on a wide page the short values are drawn wider than they are. A tap on a
// box opens a panel-tip naming its file and field, and rings the value on the page.
//
//   mount(host, { win, model, item, color, show, back }) -> { draw, destroy, mark }
//   measure(win), lines(set), slotsFor(model, item)      the parts, no drawing
(() => {
  if (window.DataWireframe) return;
  const esc = (s) => window.esc(s);
  const shown = (r) => r.width > 1 && r.height > 1;
  // Where a value stands: its element's box, held to the text in it where that is
  // narrower, since a heading or a paragraph often runs the width of its row.
  const placeOf = (el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 90 || !el.textContent.trim()) return r;
    const g = el.ownerDocument.createRange();
    if (!g.getBoundingClientRect) return r;
    g.selectNodeContents(el);
    const t = g.getBoundingClientRect(), left = Math.max(r.left, t.left), right = Math.min(r.right, t.right);
    return t.width > 1 && right > left ? { left, right, top: r.top, bottom: r.bottom, width: right - left, height: r.height } : r;
  };
  const pathOf = (s) => s.replace(/^[^:/\s]+\/[^:/\s]+:/, '');
  // One color for each source of the model, in the model's order.
  const COLORS = ['text-sky-600', 'text-amber-600', 'text-emerald-600', 'text-fuchsia-600', 'text-indigo-600', 'text-rose-600', 'text-stone-500'];

  // ── WHAT IS ON THE PAGE ──
  // Each region on screen with the values in it: { key, n, el, each, x, y, w, h, bold, italic },
  // measured from the region's corner. A value of a repeated set is placed as in the
  // set's first item, whichever item it was found in.
  const measure = (win) => {
    const doc = win.document, out = [];
    const roots = [];
    for (const region of ['row', 'detail']) {
      const all = [...doc.querySelectorAll(`[data-props="${region}"]`)].filter(e => shown(e.getBoundingClientRect()));
      const root = all.find(e => e.getAttribute('aria-selected') === 'true') || (region === 'detail' ? all[0] : null);
      if (!root) continue;
      roots.push({ region, root });
      // A strip keeps the cards beside the one on screen, so a part counts where the root shows it.
      const at = root.getBoundingClientRect(), inside = (r) => { const mid = r.left + r.width / 2; return shown(r) && mid >= at.left && mid <= at.right; };
      const part = region === 'detail' && [...root.querySelectorAll('[data-props="part"]')].find(e => inside(e.getBoundingClientRect()));
      if (part) roots.push({ region: 'part', root: part, name: part.dataset.propsName });
    }
    for (const { region, root, name } of roots) {
      const R = root.getBoundingClientRect(), found = new Map();
      const first = new Map();
      for (const el of root.querySelectorAll('[data-prop]')) {
        const r = placeOf(el), mid = r.left + r.width / 2;
        if (!shown(r) || mid < R.left || mid > R.right || el.querySelector('[data-prop]') || el.closest('[data-props]') !== root) continue;
        const key = el.dataset.prop, item = el.closest('[data-prop-each]'), set = item?.dataset.propEach || '';
        let up = 0;
        if (item) {
          const t = item.getBoundingClientRect().top;
          if (!first.has(set)) first.set(set, { top: t, items: new Set() });
          first.get(set).items.add(item);
          up = t - first.get(set).top;
        }
        const held = found.get(key);
        if (held) { held.n++; held.els.push(el); continue; }
        const css = win.getComputedStyle(el);
        found.set(key, { key, n: 1, els: [el], each: set, x: r.left - R.left, y: r.top - R.top - up, w: Math.min(r.width, R.right - r.left), h: r.height,
          bold: +css.fontWeight >= 500, italic: css.fontStyle === 'italic' });
      }
      // The margin the region keeps on its left is no gap between values.
      const slots = [...found.values()], edge = Math.min(...slots.map(s => s.x));
      for (const s of slots) s.x -= edge;
      if (slots.length) out.push({ region, name, w: Math.max(1, R.width - 2 * edge), slots, sets: Object.fromEntries([...first].map(([k, v]) => [k, v.items.size])) });
    }
    return out;
  };
  // A region's values as lines: two stand on one line where the middle of one falls
  // within the height of the other. A tall block takes a line of its own.
  const lines = (set) => {
    const out = [];
    for (const s of [...set.slots].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const mid = s.y + s.h / 2, at = out.find(l => l.each === s.each && mid > l.top && mid < l.bottom && s.h < 120 && l.bottom - l.top < 120);
      if (at) at.slots.push(s); else out.push({ top: s.y, bottom: s.y + s.h, each: s.each, slots: [s] });
    }
    return out.map(l => ({ ...l, slots: l.slots.sort((a, b) => a.x - b.x) }));
  };

  // ── WHERE EACH VALUE COMES FROM ──
  // The model's slots for one item: { key: { name, from: [{ source, path, file, repo, field, note, or, color }] } }.
  const slotsFor = (model, item, filled) => {
    const fill = item?.fill || {}, has = item?.has || {}, src = model?.sources || [], out = {};
    const words = (s) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (fill[k] == null ? m : fill[k]));
    for (const s of model?.slots || []) {
      const from = (s.from[item?.kind] || s.from.all || []).filter(f => !f.needs || has[f.needs]).map(f => {
        const at = src.findIndex(x => pathOf(x.source) === f.in), whole = at < 0 ? '' : src[at].source;
        const real = whole ? (filled?.(whole, fill) || [whole])[0] : '', cut = real.indexOf(':');
        return { source: whole, repo: cut > 0 ? real.slice(0, cut) : '', file: cut > 0 ? real.slice(cut + 1) : real, field: words(f.field), note: words(f.note), or: !!f.or, color: at < 0 ? '' : COLORS[at % COLORS.length] };
      });
      const last = /(?:^|[.\]])([A-Za-z_]\w*)(?:\[\])?$/.exec(from[0]?.field || '');
      out[s.key] = { key: s.key, name: s.name || (last && !/\s/.test(from[0].field) ? last[1] : s.key), says: s.name || s.key, from };
    }
    return out;
  };

  // ── THE RING ON THE PAGE ──
  // Drawn over the page by this window, so a frame's page is ringed too, and moved with
  // the value as the page scrolls. `chip` names the property beside it and leads back.
  let ring = null;
  const unring = () => { if (!ring) return; cancelAnimationFrame(ring.raf); ring.box.remove(); ring.chip?.remove(); ring.off?.(); ring = null; };
  const frameAt = (win) => { if (win === window) return { left: 0, top: 0 }; try { return win.frameElement.getBoundingClientRect(); } catch { return { left: 0, top: 0 }; } };
  const drawRing = (win, els, { chip, color = '' } = {}) => {
    unring();
    const box = document.createElement('div');
    box.dataset.wireRing = ''; box.className = 'pointer-events-none fixed inset-0 z-[74] overflow-hidden';
    const on = els.filter(e => e.isConnected && shown(e.getBoundingClientRect())).slice(0, 40);
    box.innerHTML = on.map(() => '<div class="absolute rounded-md bg-primary/10 ring-3 ring-primary"></div>').join('');
    document.body.append(box);
    ring = { box, els: on };
    if (chip && on.length) {
      const b = ring.chip = document.createElement('button');
      b.type = 'button'; b.dataset.wireChip = '';
      b.className = 'fixed z-[76] flex max-w-[calc(100vw-7rem)] cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-left text-sm text-primary-content shadow-lg';
      b.innerHTML = chip.html; b.addEventListener('click', (ev) => { ev.stopPropagation(); unring(); chip.back(); });
      document.body.append(b);
      const away = (ev) => { if (!b.contains(ev.target)) unring(); };
      setTimeout(() => { if (ring?.chip === b) { document.addEventListener('click', away, true); ring.off = () => document.removeEventListener('click', away, true); } }, 50);
    }
    const follow = () => {
      if (!ring || ring.box !== box) return;
      if (!on.some(e => e.isConnected)) return unring();
      const o = frameAt(win);
      on.forEach((e, i) => {
        const r = placeOf(e), d = box.children[i], p = 2;
        const l = Math.max(p, r.left - p), t = Math.max(p, r.top - p), w = Math.min(win.innerWidth - p, r.right + p) - l, h = Math.min(win.innerHeight - p, r.bottom + p) - t;
        d.style.cssText = `left:${o.left + l}px;top:${o.top + t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`;
        d.hidden = !shown(r) || w <= 0 || h <= 0;
      });
      const c = ring.chip;
      if (c) {
        // Low on the left, clear of the launcher, or at the top where the value is there.
        const h = c.offsetHeight, low = window.innerHeight - h - 48, last = placeOf(chip.of || on[0]);
        c.style.left = '12px';
        c.style.top = (last.height < 90 && o.top + last.bottom > low - 8 && o.top + last.top < low + h ? 12 : low) + 'px';
      }
      ring.raf = requestAnimationFrame(follow);
    };
    follow();
  };

  // ── THE DRAWING ──
  let again = '';   // the box to reopen when the reader comes back from the page
  const mount = (host, { win = window, model, item, filled, source, aside, show, back }) => {
    let sig = '', slots = {}, regions = [], open = '', lit = '', tip = null, held = null, seen = null, timer = 0, dead = false;
    const boxes = (key) => [...host.querySelectorAll(`[data-wire="${key}"]`)];
    // A key and its counterparts: the same field of the same file in the other region,
    // such as a row's line and the detail's motto.
    const fieldOf = (k) => { const f = slots[k]?.from[0]; return f?.field ? f.source + ' ' + f.field : ''; };
    const kin = (key) => {
      const home = regions.filter(r => r.slots.some(s => s.key === key)), f = fieldOf(key);
      return [key, ...regions.filter(r => !home.includes(r)).flatMap(r => r.slots.map(s => s.key)).filter(k => f && fieldOf(k) === f)];
    };
    const elsOf = (key) => { const ks = kin(key); return regions.flatMap(r => r.slots.filter(s => ks.includes(s.key)).flatMap(s => s.els)); };
    // Marks: the open box's, else the one under the pointer.
    const mark = (key, file) => {
      const ks = key ? kin(key) : [];
      host.querySelectorAll('[data-wire]').forEach(b => {
        const on = key ? ks.includes(b.dataset.wire) : !!file && slots[b.dataset.wire]?.from.some(f => f.source === file);
        b.toggleAttribute('data-on', on);
      });
      source?.(key ? (slots[key]?.from || []).map(f => f.source) : []);
    };
    const hover = (key) => { if (open || lit === key) return; lit = key; mark(key); key ? drawRing(win, elsOf(key)) : unring(); };
    const closeTip = () => { held?.detach?.(); tip?.remove(); tip = held = null; if (open) { open = ''; mark(''); unring(); } };

    const box = (s, w) => {
      const d = slots[s.key] || { name: s.key, from: [] }, tall = s.h > 90;
      const files = [...new Map(d.from.filter(f => !f.or && f.color).map(f => [f.source, f])).values()];
      return `<button type="button" data-wire="${esc(s.key)}" aria-label="${esc(d.name + ', ' + d.says)}" style="flex:${Math.max(1, Math.round(100 * s.w / w))} 1 auto${tall ? ';min-height:' + Math.round(Math.min(150, 64 + s.h / 8)) + 'px' : ''}"
        class="inline-flex min-w-0 max-w-full cursor-pointer ${tall ? 'items-start pt-1.5' : 'items-center'} gap-1 rounded border border-base-300 bg-base-100 px-1.5 py-0.5 text-left text-[13px] leading-5 pointer-coarse:min-h-9 hover:border-primary data-on:border-primary data-on:bg-primary/10 data-on:ring-1 data-on:ring-primary">
        ${files.map(f => `<i class="ph-fill ph-circle text-[8px] ${tall ? 'mt-1.5' : ''} ${f.color}" aria-hidden="true"></i>`).join('')}<span class="truncate ${s.bold ? 'font-semibold' : ''} ${s.italic ? 'italic' : ''}">${esc(d.name)}</span>${s.n > 1 && !s.each ? `<span class="text-xs tabular-nums text-base-content/60">×${s.n}</span>` : ''}</button>`;
    };
    // A gap is drawn where the page leaves more than a word's width of space.
    const line = (l, w) => {
      let x = 0, h = '';
      for (const s of l.slots) {
        const gap = Math.round(100 * (s.x - x) / w);
        if (gap > 3 && s.x - x > 20) h += `<span aria-hidden="true" style="flex:${gap} 1 0"></span>`;
        h += box(s, w); x = s.x + s.w;
      }
      const rest = Math.round(100 * (w - x) / w);
      return `<div class="flex flex-wrap items-center gap-1">${h}${rest > 3 ? `<span aria-hidden="true" style="flex:${rest} 1 0"></span>` : ''}</div>`;
    };
    const REGION = { row: ['ph-rows', 'List row'], detail: ['ph-article', 'Detail'], part: ['ph-square-split-horizontal', 'Beside it'] };
    const draw = () => {
      if (dead) return;
      regions = measure(win);
      const it = item?.() || null;
      slots = slotsFor(model(), it, filled);
      const next = JSON.stringify([it?.kind, it?.fill, slots, regions.map(r => [r.region, r.name, Math.round(r.w), r.sets, r.slots.map(s => [s.key, s.n, Math.round(s.x / 8), Math.round(s.y / 8), Math.round(s.w / 8), Math.round(s.h / 8)])])]);
      if (next === sig) return;
      sig = next;
      const was = open; closeTip();
      host.hidden = !regions.length;
      host.innerHTML = regions.map(r => {
        const [icon, says] = REGION[r.region], name = esc(r.name || says);
        let html = '', set = '';
        for (const l of lines(r)) {
          if (l.each !== set) { if (set) html += '</div></div>'; set = l.each;
            if (set) html += `<div class="flex items-start gap-1.5">${r.sets[set] > 1 ? `<span class="order-last w-7 pt-1 text-xs tabular-nums text-base-content/60">×${r.sets[set]}</span>` : ''}<div class="min-w-0 grow space-y-1 border-l-2 border-base-300 pl-1.5">`; }
          html += line(l, r.w);
        }
        if (set) html += '</div></div>';
        return `<div data-wire-region="${r.region}"><div class="flex items-center gap-1.5 pb-1 text-[13px] font-medium"><i class="ph ${icon} text-base text-base-content/60" aria-hidden="true"></i>${name}</div>
          <div class="space-y-1 rounded-lg border border-base-300 bg-base-200/50 p-1.5">${html}</div></div>`;
      }).join('');
      if (was && boxes(was)[0]) pick(was, boxes(was)[0], false);
      // Back from the page: the tip opens once the sidebar has slid in.
      const to = again; again = '';
      if (to) setTimeout(() => { const b = !dead && !open && boxes(to)[0]; if (b) pick(to, b, false); }, 400);
    };

    // One property: what it shows now, then each file and field it is read from.
    const tipHtml = (d, now, hidden) => `
      <div class="flex items-center gap-2 border-b border-base-200 px-3 py-2"><span class="min-w-0 grow truncate text-sm font-semibold">${esc(d.name)}</span>
        ${hidden ? `<button type="button" data-wire-show class="btn btn-primary btn-sm shrink-0 font-normal pointer-coarse:h-11"><i class="ph ph-crosshair text-base" aria-hidden="true"></i>Show on the page</button>` : ''}</div>
      <div class="space-y-2.5 px-3 py-2.5 text-[13px]">
        ${now ? `<p class="line-clamp-3 break-words text-base-content/70">${esc(now)}</p>` : ''}
        ${d.from.map(f => `<div data-wire-from>
          ${f.or ? '<div class="text-base-content/60">where that is empty</div>' : ''}
          ${f.file ? `<a class="flex items-start gap-1.5 hover:text-primary" target="_blank" rel="noopener" ${f.repo && !/[{]/.test(f.repo + f.file) ? `href="${esc(window.RepoAddress?.github?.blob?.(f.repo, 'main', f.file) || '')}"` : ''}>
            <i class="ph-fill ph-circle mt-1.5 shrink-0 text-[10px] ${f.color}" aria-hidden="true"></i><span class="min-w-0"><span class="block break-all font-mono">${esc(f.file)}</span><span class="block text-base-content/60">${esc(f.repo)}</span></span></a>` : ''}
          ${f.field ? `<div class="flex items-start gap-1.5 pt-0.5"><i class="ph ph-brackets-curly mt-0.5 shrink-0 text-base text-base-content/60" aria-label="Property"></i><span class="min-w-0 break-words font-medium ${/\s/.test(f.field) ? '' : 'font-mono'}">${esc(f.field)}</span></div>` : ''}
          ${f.note ? `<div class="pt-0.5 text-base-content/70 ${f.file ? 'pl-[22px]' : ''}">${esc(f.note)}</div>` : ''}</div>`).join('') || '<p>No source is declared for this value.</p>'}
      </div>`;
    const pick = (key, from, scroll = true) => {
      const same = open === key;
      closeTip();
      if (same) return;
      open = key; lit = '';
      const d = slots[key] || { name: key, says: key, from: [] }, els = elsOf(key), el = regions.findLast(r => r.slots.some(s => s.key === key))?.slots.find(s => s.key === key).els[0];
      if (scroll) el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      mark(key); drawRing(win, els);
      const cover = aside?.()?.getBoundingClientRect?.(), o = frameAt(win);
      const hid = !!cover && els.every(e => { const r = e.getBoundingClientRect(); return o.left + r.left + Math.min(r.width / 2, 60) > cover.left; });
      tip = document.createElement('div');
      tip.dataset.wireTip = key;
      tip.className = 'fixed z-[90] overflow-y-auto rounded-xl border border-base-300 bg-base-100 text-base-content shadow-xl';
      tip.innerHTML = tipHtml(d, (el?.innerText ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim(), hid);
      document.body.append(tip);
      window.PanelTip?.place(from, tip, { width: 328, gutter: 10, apply: true });
      held = window.PanelTip?.wire(tip, { onClose: closeTip, except: ['[data-wire]'], label: 'data property' });
      tip.querySelector('[data-wire-show]')?.addEventListener('click', () => {
        const file = d.from[0]?.file || '';
        closeTip(); show?.();
        el?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        drawRing(win, els, { chip: { of: el, html: `<i class="ph ph-arrow-u-up-left text-lg" aria-hidden="true"></i><span class="min-w-0"><span class="block font-semibold">${esc(d.name)}</span>${file ? `<span class="block truncate opacity-90">${esc(file)}</span>` : ''}</span>`, back: () => { again = key; back?.(); } } });
      });
    };

    const onClick = (ev) => { const b = ev.target.closest('[data-wire]'); if (b) pick(b.dataset.wire, b); };
    const over = (ev) => { if (ev.pointerType !== 'touch') hover(ev.target.closest('[data-wire]')?.dataset.wire || ''); };
    const leave = () => hover('');
    // The pointer on the page marks the box of the value under it.
    const onPage = (ev) => {
      if (open || ev.pointerType === 'touch' || host.contains(ev.target)) return;
      const el = ev.target.closest?.('[data-props] [data-prop]'), key = el && elsOf(el.dataset.prop).includes(el) ? el.dataset.prop : '';
      if (key !== lit) { lit = key; mark(key); unring(); }
    };
    host.addEventListener('click', onClick); host.addEventListener('pointerover', over); host.addEventListener('pointerleave', leave);
    win.document.addEventListener('pointerover', onPage);
    // The page changes under an open tab: a card swiped to, a tab picked, a file drawn.
    // Drawn once as the change lands and once when a card has slid into place.
    const later = () => { clearTimeout(timer); timer = setTimeout(() => { draw(); timer = setTimeout(draw, 500); }, 120); };
    const MO = win.MutationObserver;
    if (MO) {
      seen = new MO(ms => { if (ms.some(m => { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; return t && !t.closest('[data-fab-viewport],[data-wire-ring],[data-wire-tip],[data-wire-chip]') && t !== document.body; })) later(); });
      seen.observe(win.document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'data-props'] });
    }
    win.addEventListener('resize', later);
    draw();
    return { draw, mark, get open() { return open; },
      destroy() { dead = true; clearTimeout(timer); seen?.disconnect(); win.removeEventListener('resize', later); win.document.removeEventListener('pointerover', onPage); if (tip || lit) { closeTip(); unring(); } host.replaceChildren(); } };
  };

  window.DataWireframe = { mount, measure, lines, slotsFor, COLORS, unring };
})();
