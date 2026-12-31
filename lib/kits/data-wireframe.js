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
  const V = window.__wv || {};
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

  // The icons that belong to a value: those inside its element, else one just before it.
  // Each with what it says when pointed at, and whether it does something when tapped.
  const ICON = 'i[class*="ph-"], img, svg';
  const iconOf = (i) => {
    const t = i.closest('[data-title-tip]'), a = i.closest('button, a, [role=button], [data-row-card]'), box = i.closest('[data-prop]');
    const cls = i.tagName === 'I' ? [...i.classList].filter(c => /^ph(-|$)/.test(c)).join(' ') : '';
    return { cls, color: i.ownerDocument.defaultView.getComputedStyle(i).color, src: i.tagName === 'IMG' ? i.src : '', svg: i.tagName === 'svg' ? i.outerHTML : '',
      tip: t?.dataset.titleTip || '', says: i.getAttribute('aria-label') || i.alt || a?.getAttribute('aria-label') || '', acts: a ? (a.tagName === 'A' ? 'link' : a.dataset.rowCard ? 'card' : 'button') : '', el: i, own: !!box };
  };
  const iconsOf = (el) => {
    let l = el.matches(ICON) ? [el] : [...el.querySelectorAll(ICON)];
    if (!l.length) { const p = el.previousElementSibling; if (p?.matches(ICON) && !p.closest('[data-prop]')) l = [p]; }
    return l.filter(i => shown(i.getBoundingClientRect())).map(iconOf);
  };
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
        let r = placeOf(el); const mid = r.left + r.width / 2;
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
        const css = win.getComputedStyle(el), icons = iconsOf(el), lead = icons[0]?.el.getBoundingClientRect();
        if (lead && lead.left < r.left && lead.left >= R.left) { r = { left: lead.left, top: r.top, width: r.left + r.width - lead.left, height: r.height }; }
        found.set(key, { key, n: 1, els: [el], each: set, x: r.left - R.left, y: r.top - R.top - up, w: Math.min(r.width, R.right - r.left), h: r.height,
          bold: +css.fontWeight >= 500, italic: css.fontStyle === 'italic', icons, bare: !(el.innerText || '').trim() });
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
      if (V?.compact) { b.className = 'fixed z-[76] flex cursor-pointer items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[13px] leading-5 text-primary-content after:absolute after:-inset-2.5'; chip.html = chip.small; }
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
        if (V?.compact) { const f = placeOf(chip.of || on[0]); c.style.left = o.left + Math.max(2, Math.min(win.innerWidth - 2, f.right + 2) - c.offsetWidth) + 'px'; c.style.top = o.top + (f.top > 34 ? f.top - h - 4 : f.bottom + 4) + 'px'; ring.raf = requestAnimationFrame(follow); return; }
        c.style.left = '12px';
        c.style.top = (last.height < 90 && o.top + last.bottom > low - 8 && o.top + last.top < low + h ? 12 : low) + 'px';
      }
      ring.raf = requestAnimationFrame(follow);
    };
    follow();
  };

  // ── ONE VALUE, SAID ──
  const TINT = ['bg-base-300/60', 'bg-amber-100', 'bg-emerald-100', 'bg-fuchsia-100', 'bg-indigo-100', 'bg-rose-100', 'bg-stone-200'];
  // An icon as the page draws it. One that does something when tapped has a line under it.
  const icon = (m, big) => { const size = big ? 'text-xl size-6' : 'text-base size-4', line = m.acts && !big ? ' border-b-[1.5px] border-current pb-0.5 box-content' : '';
    const art = m.src ? `<img src="${esc(m.src)}" alt="" class="size-full">` : m.svg ? `<span class="block size-full [&>svg]:size-full">${m.svg}</span>` : `<i class="${esc(m.cls)}"></i>`;
    return `<span class="relative grid ${size} shrink-0 place-items-center leading-none${line}" style="color:${m.color}" aria-hidden="true">${art}</span>`; };
  const pathIn = (d) => { const f = d.from.find(x => !x.or)?.field || ''; const p = (/^\S+$/.test(f) ? f : f.split(/, /)[0].trim().replace(/\s.*$/, '') || d.name).replace(/\[(?!-)[^\]]*\]/g, '[]'); return p; };
  const setPath = (r, set, slots) => { const ps = r.slots.filter(s => s.each === set).map(s => pathIn(slots[s.key] || { name: '', from: [] })).map(p => (/^(.*\[\])\./.exec(p) || [])[1]).filter(Boolean); return ps[0] || ''; };
  const ACTS = { link: 'Tap: opens a link', card: 'Tap: opens a card' };
  // What a value's icons and its own tooltip say, each once.
  const flareOf = (s) => {
    const marks = [...new Map((s?.icons || []).map(m => [(m.cls || m.src || m.svg) + m.tip + m.says, m])).values()].slice(0, 4), held = new Set(marks.map(m => m.tip));
    return { marks, tips: [...new Set((s?.els || []).slice(0, 1).map(e => e.closest('[data-title-tip]')?.dataset.titleTip).filter(t => t && !held.has(t)))] };
  };
  // One property: what it shows now, then each file and field it is read from.
  const tipHtml = (d, now, hidden, marks = [], tips = []) => `
    <div class="flex items-center gap-2 border-b border-base-200 px-3 py-2"><span class="min-w-0 grow truncate text-sm font-semibold">${esc(d.name)}</span>
      ${hidden ? `<button type="button" data-wire-show ${V.compact ? 'aria-label="Show on the page" class="-my-2 -mr-3 grid size-11 shrink-0 cursor-pointer place-items-center text-primary hover:opacity-75"><i class="ph ph-crosshair text-xl" aria-hidden="true"></i></button>' : 'class="btn btn-primary btn-sm shrink-0 font-normal pointer-coarse:h-11"><i class="ph ph-crosshair text-base" aria-hidden="true"></i>Show on the page</button>'}` : ''}</div>
    <div class="space-y-2.5 px-3 py-2.5 text-[13px]">
      ${now && marks.every(m => m.tip || m.says) ? `<p class="line-clamp-3 break-words text-base-content/70">${esc(now)}</p>` : ''}
      ${marks.map(m => `<div data-wire-mark class="flex items-center gap-2">${icon(m, true)}<span class="min-w-0"><span class="block break-words">${esc(m.tip || m.says || now)}</span>${ACTS[m.acts] ? `<span class="block text-base-content/60">${ACTS[m.acts]}</span>` : ''}</span></div>`).join('')}
      ${tips.map(t => `<div data-wire-title-tip class="flex items-start gap-2"><i class="ph ph-chat-centered-text grid size-6 shrink-0 place-items-center text-xl text-base-content/60" aria-label="Tooltip"></i><span class="min-w-0 break-words pt-0.5">${esc(t)}</span></div>`).join('')}
      ${d.from.map(f => `<div data-wire-from>
        ${f.or ? '<div class="text-base-content/60">where that is empty</div>' : ''}
        ${f.file ? `<a class="flex items-start gap-1.5 hover:text-primary" target="_blank" rel="noopener" ${f.repo && !/[{]/.test(f.repo + f.file) ? `href="${esc(window.RepoAddress?.github?.blob?.(f.repo, 'main', f.file) || '')}"` : ''}>
          <i class="ph-fill ph-circle mt-1.5 shrink-0 text-[10px] ${f.color}" aria-hidden="true"></i><span class="min-w-0"><span class="block break-all font-mono">${esc(f.file)}</span><span class="block text-base-content/60">${esc(f.repo)}</span></span></a>` : ''}
        ${f.field ? `<div class="flex items-start gap-1.5 pt-0.5"><i class="ph ph-brackets-curly mt-0.5 shrink-0 text-base text-base-content/60" aria-label="Property"></i><span class="min-w-0 break-words font-medium ${/\s/.test(f.field) ? '' : 'font-mono'}">${esc(f.field)}</span></div>` : ''}
        ${f.note ? `<div class="pt-0.5 text-base-content/70 ${f.file ? 'pl-[22px]' : ''}">${esc(f.note)}</div>` : ''}</div>`).join('') || '<p>No source is declared for this value.</p>'}
    </div>`;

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
    // One grid for a region: a column line at each left edge the page has, so a value that
    // is indented there, or that lines up under another, does so here.
    const grid = (r) => {
      const ls = lines(r), at = [0];
      const add = (x, tol) => { if (at.every(a => Math.abs(a - x) > tol)) at.push(x); };
      // The edges the most lines start from come first; one a few pixels off joins its neighbor.
      const near = Math.min(18, r.w * .05), starts = r.slots.map(s => s.x), votes = (x) => starts.filter(y => Math.abs(y - x) < 4).length;
      [...starts].sort((a, b) => votes(b) - votes(a) || a - b).forEach(x => add(x, near));
      at.sort((a, b) => a - b);
      at.push(r.w);
      const col = (x) => at.reduce((b, a, i) => Math.abs(a - x) < Math.abs(at[b] - x) ? i : b, 0) + 1;
      let h = '', set = '', from = 0, under = '', row = 0;
      ls.forEach((l) => {
        if (l.each !== set) { set = l.each; from = 0; under = V.path && set ? setPath(r, set, slots) : '';
          if (under) h += `<span class="self-end px-1 font-mono text-[12px] leading-5 text-base-content/70" style="grid-area:${++row}/1/${row + 1}/${at.length}">${esc(under)} ${r.sets[set] > 1 ? '×' + r.sets[set] : ''}</span>`; }
        const i = row++; if (!from) from = i + 1;
        let last = 0;
        l.slots.forEach((s, k) => { const times = set && i + 1 === from && k === l.slots.length - 1 && r.sets[set] > 1 && !under ? r.sets[set] : 0;
          const a = Math.max(last || 1, Math.min(at.length - 1, col(s.x))), nx = l.slots[k + 1] ? Math.max(a + 1, col(l.slots[k + 1].x)) : at.length, b = s.x + s.w > r.w * .85 || !l.slots[k + 1] && s.x + s.w > (at[a] ?? 0) ? Math.min(nx, Math.max(a + 1, s.x + s.w > r.w * .85 ? at.length : col(s.x + s.w))) : l.slots[k + 1] && l.slots[k + 1].x - s.x - s.w < r.w * .12 ? nx : Math.min(nx, a + 1);
          last = b; h += cell(s, `grid-area:${i + 1}/${a}/${i + 2}/${times ? at.length : b}`, times, under);
        });
      });
      return `<div data-wire-grid class="grid gap-y-1 -mr-1" style="grid-template-columns:${at.slice(1).map((x, i) => `minmax(min-content,${Math.round(x - at[i])}fr)`).join(' ')}">${h}</div>`;
    };
    const cell = (s, place, times, under = '') => {
      const d = slots[s.key] || { name: s.key, from: [] }, tall = s.h > 90, src = model()?.sources || [];
      const more = [...new Map(d.from.filter(f => !f.or && f.color && src.findIndex(x => x.source === f.source) > 0).map(f => [f.source, f])).values()];
      const kinds = [...new Map((s.icons || []).map(m => [m.cls || m.src || m.svg, m])).values()].slice(0, 3);
      const alone = V.alone && s.bare && kinds.length, name = V.path ? (under && pathIn(d).startsWith(under + '.') ? pathIn(d).slice(under.length) : pathIn(d)) : d.name;
      return `<button type="button" data-wire="${esc(s.key)}" aria-label="${esc(d.name + ', ' + d.says)}" style="${place}${tall ? ';min-height:' + Math.round(Math.min(110, 48 + s.h / 10)) + 'px' : ''}"
        class="relative mr-1 flex min-h-7 cursor-pointer whitespace-nowrap ${tall ? 'items-start pt-1' : 'items-center'} gap-1 overflow-hidden rounded-sm bg-base-300/60 px-1 py-0.5 text-left ${V.path ? 'font-mono text-[12px]' : 'text-[13px]'} leading-5 hover:bg-primary/15 data-on:ring-2 data-on:ring-primary">
        ${kinds.map(m => icon(m)).join('')}${alone ? '' : `<span class="min-w-0 truncate ${s.bold ? 'font-semibold' : ''}">${esc(name)}</span>`}${more.map(f => `<i class="ph-fill ph-circle text-[8px] ${f.color}" aria-hidden="true"></i>`).join('')}${s.n > 1 && !s.each ? `<span class="text-xs tabular-nums text-base-content/60">×${s.n}</span>` : ''}${times ? `<span class="ml-auto text-xs tabular-nums text-base-content/60">×${times}</span>` : ''}</button>`;
    };
    // Every file the view reads, each once under its repository: those the drawing shows first, in the drawing's colors.
    const legend = () => {
      const src = window.ViewDeclarations?.fetched?.(model())?.sources || model()?.sources || [], fill = item?.()?.fill || {};
      const used = new Set(regions.flatMap(r => r.slots.flatMap(s => (slots[s.key]?.from || []).map(f => f.source))));
      const list = src.map((s, i) => ({ s, i, on: used.has(s.source), at: (filled?.(s.source, fill) || [s.source])[0] })).filter(x => x.s.state !== 'absent').sort((a, b) => b.on - a.on || a.i - b.i);
      const groups = [['Values come from', list.filter(x => x.on && !x.i)], ['Values with a dot also use', list.filter(x => x.on && x.i)], ['Also read', list.filter(x => !x.on)]].filter(g => g[1].length);
      return groups.map(([says, xs]) => `<div><div class="pb-0.5 text-[13px] font-medium text-base-content/70">${says}</div>${xs.map(({ s, i, on, at }) => `<div class="flex items-center gap-1.5 py-0.5 text-[13px] ${on ? '' : 'text-base-content/60'}">${on && i ? `<i class="ph-fill ph-circle text-[8px] ${COLORS[i % COLORS.length]}" aria-hidden="true"></i>` : ''}<span class="min-w-0 grow truncate font-mono">${esc(pathOf(at).replace(/^GET \/repos\//, ''))}</span>${s.state === 'fetched' ? '<i class="ph ph-check-circle text-base text-success" aria-label="Fetched by this page"></i>' : ''}</div>`).join('')}</div>`).join('');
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
      if (V.grid) host.innerHTML = regions.map(r => { const [icon, says] = REGION[r.region];
        return `<div data-wire-region="${r.region}"><div class="flex items-center gap-1.5 pb-1 text-[13px] font-medium text-base-content/70"><i class="ph ${icon} text-base" aria-hidden="true"></i>${esc(r.name || says)}${r.region === 'row' ? `<span class="min-w-0 truncate font-normal text-base-content/60">${esc(model()?.row || '')}</span>` : ''}</div>${grid(r)}</div>`; }).join('') + legend();
      // Too many names for the width: the columns shrink and the longest names are cut.
      const fit = () => host.querySelectorAll('[data-wire-grid]').forEach(g => { if (g.clientWidth && g.scrollWidth > g.clientWidth + 5) g.style.gridTemplateColumns = g.style.gridTemplateColumns.replace(/minmax\(min-content,/g, 'minmax(1.4rem,'); });
      if (V.grid) { fit(); setTimeout(fit, 500); }
      else host.innerHTML = regions.map(r => {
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
      const at = regions.flatMap(r => r.slots).find(s => s.key === key), fl = flareOf(at);
      tip.innerHTML = tipHtml(d, (el?.innerText ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim(), hid, fl.marks, fl.tips);
      document.body.append(tip);
      window.PanelTip?.place(from, tip, { width: 328, gutter: 10, apply: true });
      held = window.PanelTip?.wire(tip, { onClose: closeTip, except: ['[data-wire]'], label: 'data property' });
      tip.querySelector('[data-wire-show]')?.addEventListener('click', () => {
        const file = d.from[0]?.file || '';
        closeTip(); show?.();
        el?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        drawRing(win, els, { chip: { of: el, small: `<i class="ph ph-arrow-u-up-left text-sm" aria-hidden="true"></i>${esc(d.name)}`, html: `<i class="ph ph-arrow-u-up-left text-lg" aria-hidden="true"></i><span class="min-w-0"><span class="block font-semibold">${esc(d.name)}</span>${file ? `<span class="block truncate opacity-90">${esc(file)}</span>` : ''}</span>`, back: () => { again = key; back?.(); } } });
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

  // The names laid over the page itself, each in the place of its value. An icon that
  // stands alone stays in view with a line round it. A tap says what the value is.
  const overlay = (win, model, item, { path } = {}) => {
    const slots = slotsFor(model, item), src = model.sources, box = document.createElement('div'), all = [];
    box.dataset.wireRing = ''; box.className = 'fixed inset-0 z-[74] overflow-hidden bg-base-100/50';
    for (const r of measure(win)) for (const s of r.slots) {
      const d = slots[s.key]; if (!d) continue;
      const i = Math.max(0, ...d.from.filter(f => !f.or).map(f => src.findIndex(x => x.source === f.source))), under = path && s.each ? setPath(r, s.each, slots) : '';
      const p = pathIn(d), name = !path ? d.name : under && p.startsWith(under + '.') ? p.slice(under.length) : p;
      const els = r.region === 'row' ? [...win.document.querySelectorAll(`[data-props="row"] [data-prop="${s.key}"]`)] : s.els;
      let first = true;
      for (const e of els) {
        const b = placeOf(e), icons = iconsOf(e), bare = !(e.innerText || '').trim() && icons.length, L = Math.max(0, b.left - 3), w = Math.min(win.innerWidth, b.left + b.width + 3) - L;
        if (!shown(b) || b.top > win.innerHeight || b.left > win.innerWidth - 8 || b.top + b.height < 0) continue;
        let T = 0, B = win.innerHeight;
        for (let a = e.parentElement; a; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(win.getComputedStyle(a).overflowY)) { const c = a.getBoundingClientRect(); T = Math.max(T, c.top); B = Math.min(B, c.bottom); }
        if (b.top < T - 2 || b.top + Math.min(b.height, 20) > B + 2) continue;
        const hit = win.document.elementFromPoint(b.left + Math.min(6, b.width / 2), b.top + Math.min(b.height / 2, 14)); if (!hit || !(e.contains(hit) || hit.contains(e) && hit.closest('[data-props]'))) continue;
        all.push({ s, d, e, icons });
        box.insertAdjacentHTML('beforeend', `<button type="button" data-over="${all.length - 1}" aria-label="${esc(d.name)}" class="absolute flex cursor-pointer overflow-hidden rounded-sm ${bare ? 'bg-base-100 ring-2 ring-primary/60' : (i ? TINT[i % TINT.length] : 'bg-base-300') + ' ring-1 ring-base-100'} ${b.height > 40 ? 'items-start pt-0.5' : 'items-center'} px-1 text-left ${path ? 'font-mono text-[12px]' : 'text-[13px]'} leading-4 text-base-content hover:ring-2 hover:ring-primary" style="left:${L}px;top:${b.top - 1}px;width:${w}px;height:${Math.min(B, b.top + b.height + 1) - b.top + 1}px">${bare ? `<span class="-mx-1 grid w-[calc(100%+.5rem)] shrink-0 place-items-center">${icon(icons[0], true)}</span>` : b.width < 26 ? '' : `<span class="truncate">${under && first && /title/.test(s.key) ? `<span class="text-base-content/60">${esc(under)}</span>` : ''}${esc(name)}</span>`}</button>`);
        first = false;
      }
    }
    document.body.append(box);
    let tip = null;
    const shut = () => { tip?.remove(); tip = null; };
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-over]'), was = tip?.dataset.of; shut();
      if (!b) return box.remove();
      if (was === b.dataset.over) return;
      const { s, d, e, icons } = all[b.dataset.over], fl = flareOf({ ...s, icons, els: [e] });
      tip = document.createElement('div'); tip.dataset.of = b.dataset.over; tip.dataset.wireTip = s.key;
      tip.className = 'fixed z-[90] overflow-y-auto rounded-xl border border-base-300 bg-base-100 text-base-content shadow-xl';
      tip.innerHTML = tipHtml(d, (e.innerText || '').replace(/\s+/g, ' ').trim(), false, fl.marks, fl.tips);
      document.body.append(tip);
      window.PanelTip?.place(b, tip, { width: 328, gutter: 10, apply: true });
    });
  };
  window.DataWireframe = { overlay, mount, measure, lines, slotsFor, COLORS, unring };
})();
