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
// and its model (kits/view-declarations.js) gives `slots`, one per key:
// { key, name?, from, flair?, panel? }, a slot with no name taking its field's, and `from`
// holding, for each kind of item, the list of [{ in, field, note?, or?, needs? }]:
// `in` a declared source's path, `field` the property inside it, `or` a second choice
// used where the first is empty, `needs` a value of the item without which the entry
// is passed over. The view's `item()` returns { kind, fill, has } for the item on screen.
//
// `flair` says what the value's icon and tooltip are: { icon?, tip?, tap? }, `icon` what
// the icon stands for, `tip` where the tooltip's words come from, a list of
// [{ in?, field?, note? }] as in `from`, and `tap` what a tap on it does. The icon itself
// and the tooltip's words are read off the page.
//
// `panel` says the value opens a panel-tip, and what that panel holds: { each?, slots },
// `each` the list it repeats over and `slots` a list of { name, in, field, icon? }. A value
// with a panel is filled darker and carries a caret, one with a title-tip alone is filled
// lighter, and one with neither is gray.
//
// The drawing is read off the page: elements that stand on one line there share a line
// here, and a value starts at the column its left edge has there. A tap on a cell opens
// a panel-tip naming its icon, tooltip, file and field, and rings the value on the page.
// `overlay` lays each value's path in its file over the page itself.
//
//   mount(host, { win, model, item, filled, drew, aside, show, back }) -> { draw, destroy, mark }
//   overlay(win, { model, item, filled, back }) -> close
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
  const COLORS = ['text-sky-600', 'text-amber-600', 'text-emerald-600', 'text-fuchsia-600', 'text-indigo-600', 'text-rose-600', 'text-stone-500', 'text-lime-600', 'text-orange-700'];

  // The icons that belong to a value: those inside its element, else one just before it.
  // Each with what it says when pointed at, and whether it does something when tapped.
  // A value that is an emoji alone is its own icon.
  const ICON = 'i[class*="ph-"], img, svg', EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})[\u200d\ufe0f\p{Extended_Pictographic}]*$/u;
  const wordsIn = (el) => (el.innerText ?? el.textContent ?? '').trim();
  // Nothing but icons and a count: the icon alone says what the value is.
  const bareOf = (el) => { const t = wordsIn(el).replace(/[\d\s]/g, ''); return !t || EMOJI.test(t); };
  // Whether pointing at a value where it stands shows a title-tip. A tall block's own controls do not count.
  const tippedOf = (el) => !!(el.closest('[data-title-tip]') || (el.getBoundingClientRect().height <= 90 && el.querySelector('[data-title-tip]')));
  const iconOf = (i, char = '') => {
    const acts = i.closest('button, a, [role=button], [data-row-card]');
    return { cls: i.tagName === 'I' ? [...i.classList].filter(c => /^ph(-|$)/.test(c)).join(' ') : '', char, src: i.tagName === 'IMG' ? i.src : '', svg: /^svg$/i.test(i.tagName) ? i.outerHTML : '',
      color: i.ownerDocument.defaultView.getComputedStyle(i).color, tip: i.closest('[data-title-tip]')?.dataset.titleTip || '',
      says: i.getAttribute('aria-label') || i.alt || acts?.getAttribute('aria-label') || '', acts: acts ? (acts.tagName === 'A' ? 'link' : acts.dataset.rowCard ? 'card' : 'button') : '', el: i };
  };
  const iconsOf = (el) => {
    // A tall block, such as a rendered document, holds controls of its own.
    if (el.getBoundingClientRect().height > 90) return [];
    let l = el.matches(ICON) ? [el] : [...el.querySelectorAll(ICON)];
    if (!l.length) { const p = el.previousElementSibling; if (p?.matches(ICON) && !p.closest('[data-prop]')) l = [p]; }
    const on = l.filter(i => shown(i.getBoundingClientRect())).map(i => iconOf(i));
    return on.length ? on : [el, ...el.querySelectorAll('*')].filter(e => !e.children.length && EMOJI.test(e.textContent.trim())).map(e => iconOf(e, e.textContent.trim()));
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
          bold: +css.fontWeight >= 500, italic: css.fontStyle === 'italic', icons, bare: bareOf(el), tipped: tippedOf(el) });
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
      const read = (f) => {
        const at = src.findIndex(x => pathOf(x.source) === f.in), whole = at < 0 ? '' : src[at].source;
        const real = whole ? (filled?.(whole, fill) || [whole])[0] : '', cut = real.indexOf(':');
        return { source: whole, repo: cut > 0 ? real.slice(0, cut) : '', file: cut > 0 ? real.slice(cut + 1) : real, field: words(f.field), note: words(f.note), or: !!f.or, color: at < 0 ? '' : COLORS[at % COLORS.length] };
      };
      const from = (s.from[item?.kind] || s.from.all || []).filter(f => !f.needs || has[f.needs]).map(read), fl = s.flair || {};
      const last = /(?:^|[.\]])([A-Za-z_]\w*)(?:\[\])?$/.exec(from[0]?.field || '');
      out[s.key] = { key: s.key, name: s.name || (last && !/\s/.test(from[0].field) ? last[1] : s.key), says: s.name || s.key, from, flair: { icon: fl.icon || '', tap: fl.tap || '', tip: (fl.tip || []).map(read) },
        panel: s.panel ? { each: s.panel.each || '', slots: s.panel.slots.map(p => ({ ...read(p), name: p.name, icon: p.icon || '' })) } : null };
    }
    return out;
  };

  // ── THE RING ON THE PAGE ──
  // Drawn over the page by this window, so a frame's page is ringed too, and moved with
  // the value as the page scrolls. `chip` names the property beside it and leads back.
  const CHIP = 'fixed z-[76] flex cursor-pointer items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[13px] leading-5 text-primary-content shadow after:absolute after:-inset-2.5';
  const chipHtml = (says) => `<i class="ph ph-arrow-u-up-left text-sm" aria-hidden="true"></i>${esc(says)}`;
  let ring = null;
  const unring = () => { if (!ring) return; cancelAnimationFrame(ring.raf); ring.box.remove(); ring.chip?.remove(); ring.off?.(); ring = null; };
  const frameAt = (win) => { if (win === window) return { left: 0, top: 0 }; try { return win.frameElement.getBoundingClientRect(); } catch { return { left: 0, top: 0 }; } };
  const drawRing = (win, els, { chip } = {}) => {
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
      b.className = CHIP;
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
        // Above the value's right end, or below it where the value stands at the top.
        const f = placeOf(chip.of || on[0]);
        c.style.left = o.left + Math.max(2, Math.min(win.innerWidth - 2, f.right + 2) - c.offsetWidth) + 'px';
        c.style.top = o.top + (f.top > 34 ? f.top - c.offsetHeight - 4 : f.bottom + 4) + 'px';
      }
      ring.raf = requestAnimationFrame(follow);
    };
    follow();
  };

  // ── ONE VALUE, SAID ──
  // Which popup a value opens, and the fill that says so: a panel-tip, which has values of
  // its own, by the model; a title-tip, which is one line, by the page; or none.
  const kindOf = (d, tipped) => (d?.panel ? 'panel' : tipped ? 'title' : 'none');
  const FILL = { panel: 'bg-violet-200', title: 'bg-violet-50 inset-ring-1 inset-ring-violet-300', none: 'bg-base-300/60' };
  const SAYS = { title: 'title-tip', panel: 'panel-tip' };
  const caret = '<i class="ph-bold ph-caret-down shrink-0 text-[10px] text-violet-900" aria-hidden="true"></i>';
  // The files a value reads beyond the one the view reads first, a dot each.
  const dots = (d, m) => [...new Map(d.from.filter(f => !f.or && f.color && placeIn(m, f) > 0).map(f => [f.source, f])).values()].map(f => `<i class="ph-fill ph-circle shrink-0 text-[8px] ${f.color}" aria-hidden="true"></i>`).join('');
  // An icon as the page draws it. One that does something when tapped has a line under it.
  const icon = (m, big) => {
    const art = m.char ? esc(m.char) : m.src ? `<img src="${esc(m.src)}" alt="" class="size-full">` : m.svg ? `<span class="block size-full [&>svg]:size-full">${m.svg}</span>` : `<i class="${esc(m.cls)}"></i>`;
    return `<span class="grid shrink-0 place-items-center leading-none ${big ? 'size-6 text-xl' : 'size-4 ' + (m.char ? 'text-[13px]' : 'text-base') + (m.acts ? ' box-content border-b-[1.5px] border-current pb-0.5' : '')}" style="color:${esc(m.color)}" aria-hidden="true">${art}</span>`;
  };
  const once = (icons) => [...new Map((icons || []).map(m => [m.cls || m.char || m.src || m.svg, m])).values()];
  // A value's place in its file, in dots: `goal`, `questions[].title`, `log[-1].next`.
  // `setPath` is the list a repeated set comes from, so each of its values needs only its end.
  const pathIn = (d) => { const f = d.from.find(x => !x.or)?.field || ''; return (/^\S+$/.test(f) ? f : f.split(', ')[0].trim().replace(/\s.*$/, '') || d.name).replace(/\[(?!-)[^\]]*\]/g, '[]'); };
  const setPath = (r, set, slots) => r.slots.filter(s => s.each === set && slots[s.key]).map(s => /^(.*\[\])\./.exec(pathIn(slots[s.key]))?.[1]).find(Boolean) || '';
  // A path in the width there is, in 12 px monospace: whole, else its last part.
  const pathFor = (p, width) => { const room = Math.floor((width - 8) / 7.3), end = p.replace(/^.*(?=\.)/, ''); return p.length <= room || end === p ? p : end.length < room ? '…' + end.slice(1) : end.slice(1); };
  // The file's place in the model's list: 0 is the one the view reads first.
  const placeIn = (model, f) => model.sources.findIndex(x => x.source === f.source);
  const ACTS = { link: 'opens a link', card: 'opens a card' };
  const fieldHtml = (f) => (f.field ? `<div class="flex items-start gap-1.5 pt-0.5"><i class="ph ph-brackets-curly mt-0.5 shrink-0 text-base text-base-content/60" aria-label="Property"></i><span class="min-w-0 break-words font-medium ${/\s/.test(f.field) ? '' : 'font-mono'}">${esc(f.field)}</span></div>` : '');
  // One property: what it shows now; its icon, its tooltip and what a tap does; then each file and field it is read from.
  const tipHtml = (d, el, hidden) => {
    const now = wordsIn(el).replace(/\s+/g, ' '), marks = once(iconsOf(el)).slice(0, 4), own = el.closest('[data-title-tip]')?.dataset.titleTip || '', fl = d.flair;
    const tips = [...new Set([...marks.map(m => m.tip), own].filter(Boolean))], acts = marks.find(m => m.acts)?.acts || '', tap = acts && (fl.tap || (d.panel ? '' : ACTS[acts]));
    return `
    <div class="flex items-center gap-2 border-b border-base-200 px-3 py-2"><span class="min-w-0 grow truncate text-sm font-semibold">${esc(d.name)}</span>
      ${hidden ? '<button type="button" data-wire-show aria-label="Show on the page" class="-my-2 -mr-3 grid size-11 shrink-0 cursor-pointer place-items-center text-primary hover:opacity-75"><i class="ph ph-crosshair text-xl" aria-hidden="true"></i></button>' : ''}</div>
    <div class="space-y-2.5 px-3 py-2.5 text-[13px]">
      ${now && !EMOJI.test(now) && !/^\d+$/.test(now) ? `<p class="line-clamp-3 break-words text-base-content/70">${esc(now)}</p>` : ''}
      ${marks.length ? `<div data-wire-icon class="flex items-start gap-2"><span class="flex gap-1">${marks.map(m => icon(m, true)).join('')}</span><span class="min-w-0 break-words pt-0.5">${esc(fl.icon || marks[0].says || 'Icon')}</span></div>` : ''}
      ${tips.length ? `<div data-wire-tooltip><div class="flex items-start gap-1.5"><i class="ph ph-chat-centered-text mt-0.5 shrink-0 text-base text-base-content/60" aria-label="Tooltip"></i><span class="min-w-0 break-words">${tips.map(t => `“${esc(t)}”`).join(' ')}</span></div>
        <div class="pl-[22px] text-base-content/60">${fl.tip.map(f => [f.field && `<span class="${/\s/.test(f.field) ? '' : 'break-all font-mono'}">${esc(f.field)}</span>`, f.field && f.source !== d.from[0]?.source ? `in ${esc(f.file)}` : '', f.note && esc(f.note)].filter(Boolean).join(' · ')).join('<br>') || 'Not in the model.'}</div></div>` : ''}
      ${tap ? `<div data-wire-tap class="flex items-start gap-1.5"><i class="ph ph-hand-tap mt-0.5 shrink-0 text-base text-base-content/60" aria-label="A tap"></i><span class="min-w-0 break-words">${esc(tap[0].toUpperCase() + tap.slice(1))}</span></div>` : ''}
      ${d.panel ? `<div data-wire-panel class="rounded-md bg-violet-50 px-2 py-1.5"><div class="flex items-center gap-1.5 pb-1 font-medium">${caret}Panel-tip${d.panel.each ? `<span class="ml-auto font-mono font-normal text-base-content/60">${esc(d.panel.each)}</span>` : ''}</div>
        <div class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1">${d.panel.slots.map(p => `<span class="flex items-center gap-1">${p.icon ? `<i class="ph ${esc(p.icon)} text-base text-base-content/60" aria-hidden="true"></i>` : ''}${esc(p.name)}</span><span class="min-w-0"><span class="break-words ${/\s/.test(p.field) ? '' : 'font-mono'}">${esc(d.panel.each && p.field.startsWith(d.panel.each) ? p.field.slice(d.panel.each.length) : p.field)}</span>${p.source && p.source !== d.from[0]?.source ? `<span class="block break-words text-base-content/60"><i class="ph-fill ph-circle mr-1 text-[8px] ${p.color}" aria-hidden="true"></i>${esc(p.file)}</span>` : ''}${p.note ? `<span class="block text-base-content/60">${esc(p.note)}</span>` : ''}</span>`).join('')}</div></div>` : ''}
      ${d.from.map(f => `<div data-wire-from>
        ${f.or ? '<div class="text-base-content/60">where that is empty</div>' : ''}
        ${f.file ? `<a class="flex items-start gap-1.5 hover:text-primary" target="_blank" rel="noopener" ${f.repo && !/[{]/.test(f.repo + f.file) ? `href="${esc(window.RepoAddress?.github?.blob?.(f.repo, 'main', f.file) || '')}"` : ''}>
          <i class="ph-fill ph-circle mt-1.5 shrink-0 text-[10px] ${f.color}" aria-hidden="true"></i><span class="min-w-0"><span class="block break-all font-mono">${esc(f.file)}</span><span class="block text-base-content/60">${esc(f.repo)}</span></span></a>` : ''}
        ${fieldHtml(f)}
        ${f.note ? `<div class="pt-0.5 text-base-content/70 ${f.file ? 'pl-[22px]' : ''}">${esc(f.note)}</div>` : ''}</div>`).join('') || '<p>No source is declared for this value.</p>'}
    </div>`; };
  const tipAt = (key, html, from) => {
    const tip = document.createElement('div');
    tip.dataset.wireTip = key;
    tip.className = 'fixed z-[90] overflow-y-auto rounded-xl border border-base-300 bg-base-100 text-base-content shadow-xl';
    tip.innerHTML = html;
    document.body.append(tip);
    window.PanelTip?.place(from, tip, { width: 328, gutter: 10, apply: true });
    return tip;
  };

  const REST = 120, GONE = 220;   // how long the pointer rests on a value before its card opens, and is off it before the card closes

  // A press on an open card closes it, unless it lands on a link or a button, or ends a
  // selection of the card's words. A click that lands just as the pointer opened the card was
  // meant to open it, so it leaves the card.
  const EARLY = 300;
  const pressShuts = (tip, shut) => tip.addEventListener('click', (ev) => { if (!ev.target.closest('a[href],button') && !String(window.getSelection?.() || '').trim()) shut(ev); });

  // ── THE DRAWING ──
  let again = '';   // the box to reopen when the reader comes back from the page
  const mount = (host, { win = window, model, item, filled, drew, aside, show, back }) => {
    let sig = '', slots = {}, regions = [], open = '', lit = '', tip = null, held = null, seen = null, timer = 0, dead = false, kept = false, under = null, rest = 0, since = 0;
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
      const read = key ? (slots[key]?.from || []).map(f => f.source) : [file];
      host.querySelectorAll('[data-wire-file]').forEach(b => b.toggleAttribute('data-on', read.includes(b.dataset.wireFile)));
    };
    const hover = (key) => { if (open || lit === key) return; lit = key; mark(key); key ? drawRing(win, elsOf(key)) : unring(); };
    const closeTip = () => { clearTimeout(rest); kept = false; held?.detach?.(); tip?.remove(); tip = held = null; if (open) { open = ''; mark(''); unring(); } };

    // One grid for a region: a column line at each left edge the page has, so a value that
    // is indented there, or that lines up under another, does so here.
    const grid = (r) => {
      const all = lines(r), at = [0], starts = r.slots.map(s => s.x), near = Math.min(18, r.w * .05);
      // The edges the most values start from come first; one a few pixels off joins its neighbor.
      const votes = (x) => starts.filter(y => Math.abs(y - x) < 4).length;
      [...starts].sort((a, b) => votes(b) - votes(a) || a - b).forEach(x => { if (at.every(a => Math.abs(a - x) > near)) at.push(x); });
      at.sort((a, b) => a - b).push(r.w);
      const end = at.length, col = (x) => at.reduce((b, a, i) => Math.abs(a - x) < Math.abs(at[b] - x) ? i : b, 0) + 1;
      let html = '', set = '';
      all.forEach((l, i) => {
        const first = l.each && l.each !== set; set = l.each;
        let next = 1;
        l.slots.forEach((s, k) => {
          const after = l.slots[k + 1], right = s.x + s.w, times = first && !after && r.sets[set] > 1 ? r.sets[set] : 0;
          const from = Math.max(next, Math.min(end - 1, col(s.x))), limit = after ? Math.max(from + 1, col(after.x)) : end;
          // A value reaches the edge it reaches on the page; one with little space after it reaches the next value.
          const to = times || right > r.w * .85 ? end : after ? (after.x - right < r.w * .12 ? limit : from + 1) : right > at[from] ? col(right) : from + 1;
          next = Math.min(limit, Math.max(from + 1, to));
          html += cell(s, `grid-area:${i + 1}/${from}/${i + 2}/${next}`, times);
        });
      });
      return `<div data-wire-grid class="-mr-1 grid gap-y-1" style="grid-template-columns:${at.slice(1).map((x, i) => `minmax(min-content,${Math.round(x - at[i])}fr)`).join(' ')}">${html}</div>`;
    };
    // A value's cell: its icons as the page draws them, its name unless the page shows an icon alone,
    // and a dot for each file it reads beyond the one the view reads first. A cell of icons is as wide as they are.
    const cell = (s, place, times) => {
      const d = slots[s.key] || { name: s.key, says: s.key, from: [] }, tall = s.h > 90, icons = once(s.icons).slice(0, 3);
      const kind = kindOf(d, s.tipped);
      const count = (n, cls = '') => (n > 1 ? `<span class="text-xs tabular-nums text-base-content/60 ${cls}">×${n}</span>` : '');
      return `<button type="button" data-wire="${esc(s.key)}" data-wire-kind="${kind}" aria-label="${esc([d.name, d.says, SAYS[kind]].filter(Boolean).join(', '))}" style="${place}${tall ? ';min-height:' + Math.round(Math.min(110, 48 + s.h / 10)) + 'px' : ''}"
        class="mr-1 flex min-h-7 cursor-pointer ${s.bare && icons.length ? 'justify-self-start' : ''} ${tall ? 'items-start pt-1' : 'items-center'} gap-1 overflow-hidden whitespace-nowrap rounded-sm ${FILL[kind]} px-1 py-0.5 text-left text-[13px] leading-5 hover:bg-primary/15 data-on:ring-2 data-on:ring-primary">
        ${icons.map(m => icon(m)).join('')}${s.bare && icons.length ? '' : `<span class="min-w-0 truncate ${s.bold ? 'font-semibold' : ''}">${esc(d.name)}</span>`}${dots(d, model())}${s.each ? '' : count(s.n)}${count(times, 'ml-auto')}${kind === 'panel' ? `<span class="leading-none ${times > 1 ? '' : 'ml-auto'}">${caret}</span>` : ''}</button>`;
    };
    // Every file the view reads, each once: the one the values come from, those a dot stands for, then the rest.
    const files = () => {
      const m = model(), src = window.ViewDeclarations?.fetched?.(m)?.sources || m?.sources || [], fill = item?.()?.fill || {};
      const used = new Set(regions.flatMap(r => r.slots.flatMap(s => (slots[s.key]?.from || []).map(f => f.source))));
      const list = src.map((s, i) => ({ s, i, on: used.has(s.source), at: (filled?.(s.source, fill) || [s.source])[0] })).filter(x => x.s.state !== 'absent');
      return [['Values come from', x => x.on && !x.i], ['Values with a dot also use', x => x.on && x.i], ['Also read', x => !x.on]].map(([says, is]) => [says, list.filter(is)]).filter(g => g[1].length)
        .map(([says, xs]) => `<div data-wire-files><div class="pb-0.5 text-[13px] font-medium text-base-content/70">${says}</div>${xs.map(({ s, i, on, at }) => `<div data-wire-file="${esc(s.source)}" class="flex items-center gap-1.5 rounded-sm py-0.5 text-[13px] data-on:bg-primary/10 ${on ? '' : 'text-base-content/60'}">${on && i ? `<i class="ph-fill ph-circle text-[8px] ${COLORS[i % COLORS.length]}" aria-hidden="true"></i>` : ''}<span class="min-w-0 grow break-all font-mono">${esc(pathOf(at).replace(/^GET \/repos\//, ''))}</span>${s.state === 'fetched' ? '<i class="ph ph-check-circle shrink-0 text-base text-success" data-title-tip="Fetched by this page" aria-label="Fetched by this page"></i>' : ''}</div>`).join('')}</div>`).join('');
    };
    // The fills the drawing uses, named.
    const key = () => {
      const on = new Set(regions.flatMap(r => r.slots.map(s => kindOf(slots[s.key], s.tipped))));
      return ['title', 'panel'].filter(k => on.has(k)).map(k => `<span class="flex items-center gap-1 rounded-sm px-1.5 ${FILL[k]}">${SAYS[k]}${k === 'panel' ? caret : ''}</span>`).join('');
    };
    const REGION = { row: ['ph-rows', 'List row'], detail: ['ph-article', 'Detail'], part: ['ph-square-split-horizontal', 'Beside it'] };
    // Too many names for the width: each column takes what its names need, and the longest are cut.
    const fit = () => host.querySelectorAll('[data-wire-grid]').forEach(g => { if (g.clientWidth && g.scrollWidth > g.clientWidth + 5) g.style.gridTemplateColumns = g.style.gridTemplateColumns.replace(/minmax\(min-content,[^)]*\)/g, 'minmax(1.4rem,auto)'); });
    const draw = () => {
      if (dead) return;
      regions = measure(win);
      const it = item?.() || null;
      slots = slotsFor(model(), it, filled);
      const next = JSON.stringify([it?.kind, it?.fill, slots, regions.map(r => [r.region, r.name, Math.round(r.w), r.sets, r.slots.map(s => [s.key, s.n, Math.round(s.x / 8), Math.round(s.y / 8), Math.round(s.w / 8), Math.round(s.h / 8)])])]);
      if (next === sig) return;
      sig = next;
      const was = open, keep = kept; closeTip(); under = null;
      host.hidden = !regions.length;
      host.innerHTML = regions.map((r, i) => {
        const [icon, says] = REGION[r.region];
        return `<div data-wire-region="${r.region}"><div class="flex items-center gap-1.5 pb-1 text-[13px] font-medium text-base-content/70"><i class="ph ${icon} text-base" aria-hidden="true"></i><span class="shrink-0">${esc(r.name || says)}</span><span class="min-w-0 grow truncate font-normal text-base-content/60">${r.region === 'row' ? esc(model()?.row || '') : ''}</span>${i ? '' : '<button type="button" data-wire-over class="-my-2 flex shrink-0 cursor-pointer items-center gap-1 py-2 font-normal text-primary hover:opacity-75"><i class="ph ph-selection-all text-base" aria-hidden="true"></i>On the page</button>'}</div>${grid(r)}</div>`;
      }).join('') + (regions.length ? `<div data-wire-key class="flex flex-wrap gap-1.5 text-[13px] leading-5">${key()}</div>` + files() : '');
      drew?.(regions.length > 0);
      fit(); setTimeout(fit, 500);
      if (was && boxes(was)[0]) pick(was, boxes(was)[0], false, keep);
      // Back from the page: the tip opens once the sidebar has slid in.
      const to = again; again = '';
      if (to) setTimeout(() => { const b = !dead && !open && boxes(to)[0]; if (b) pick(to, b, false); }, 400);
    };

    // `keep` is a tap's: with no pointer to leave, the card stays until the next press.
    const pick = (key, from, scroll = true, keep = true) => {
      const same = open === key;
      if (same && !kept && Date.now() - since < EARLY) return;
      closeTip();
      if (same) return;
      open = key; lit = ''; kept = keep; since = Date.now();
      const d = slots[key] || { name: key, says: key, from: [], flair: { icon: '', tap: '', tip: [] } }, els = elsOf(key), el = regions.findLast(r => r.slots.some(s => s.key === key))?.slots.find(s => s.key === key).els[0];
      if (scroll) el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      mark(key); drawRing(win, els);
      const cover = aside?.()?.getBoundingClientRect?.(), o = frameAt(win);
      const hid = !!cover && els.every(e => { const r = e.getBoundingClientRect(); return o.left + r.left + Math.min(r.width / 2, 60) > cover.left; });
      tip = tipAt(key, el ? tipHtml(d, el, hid) : '', from);
      held = window.PanelTip?.wire(tip, { onClose: closeTip, except: ['[data-wire]'], stale: () => (kept ? 'geometry' : true), label: 'data property' });
      tip.addEventListener('pointerenter', () => clearTimeout(rest)); tip.addEventListener('pointerleave', leave);
      // The value the card stood over is not entered by the card's going: it opens on the next entry.
      pressShuts(tip, (ev) => { closeTip(); under = document.elementFromPoint?.(ev.clientX, ev.clientY)?.closest('[data-wire]') || null; });
      tip.querySelector('[data-wire-show]')?.addEventListener('click', () => {
        closeTip(); show?.();
        el?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        drawRing(win, els, { chip: { of: el, html: chipHtml(d.name), back: () => { again = key; back?.(); } } });
      });
    };

    const onClick = (ev) => { 
      if (ev.target.closest('[data-wire-over]')) { closeTip(); show?.(); setTimeout(() => overlay(win, { model, item, filled, back }), 350); return; }
      const b = ev.target.closest('[data-wire]'); if (b) pick(b.dataset.wire, b, true, b !== under); };
    const over = (ev) => {
      if (ev.pointerType === 'touch') return;
      const b = ev.target.closest('[data-wire]'), key = b?.dataset.wire || '';
      hover(key);
      if (b === under) return;
      under = b; clearTimeout(rest);
      if (b && !kept && key !== open) rest = setTimeout(() => { if (!dead && !kept && b.isConnected) pick(key, b, false, false); }, REST);
    };
    const leave = () => { under = null; clearTimeout(rest); hover(''); if (open && !kept) rest = setTimeout(() => { if (!kept) closeTip(); }, GONE); };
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
      seen = new MO(ms => { if (ms.some(m => { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; return t && !t.closest('[data-fab-viewport],[data-wire-ring],[data-wire-tip],[data-wire-chip],[data-wire-page]') && t !== document.body; })) later(); });
      seen.observe(win.document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'data-props'] });
    }
    win.addEventListener('resize', later);
    draw();
    return { draw, mark, get open() { return open; },
      destroy() { dead = true; clearTimeout(timer); clearTimeout(rest); seen?.disconnect(); win.removeEventListener('resize', later); win.document.removeEventListener('pointerover', onPage); if (tip || lit) { closeTip(); unring(); } host.replaceChildren(); } };
  };

  // ── THE NAMES ON THE PAGE ──
  // Each value's place in its file, laid over the value. An icon that stands alone stays in
  // view with a line round it. Hovering or a tap says what the value is, a drag or a wheel scrolls the
  // page beneath, and a tap anywhere else, Escape or the chip takes the names away.
  let over = null;
  const overlay = (win, { model, item, filled, back }) => {
    over?.();
    const m = model(), slots = slotsFor(m, item?.() || null, filled), doc = win.document, box = document.createElement('div'), chip = document.createElement('button');
    let all = [], tip = null, frame = 0, drag = null, kept = false, rest = 0, since = 0, under = null;
    box.dataset.wirePage = ''; box.className = 'fixed inset-0 z-[74] touch-none overflow-hidden bg-base-100/50';
    chip.type = 'button'; chip.dataset.wireChip = ''; chip.className = CHIP + ' bottom-16 left-4'; chip.innerHTML = chipHtml('Data');
    const seenAt = (e, b) => {
      let top = 0, bottom = win.innerHeight;
      for (let a = e.parentElement; a; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(win.getComputedStyle(a).overflowY)) { const c = a.getBoundingClientRect(); top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom); }
      if (b.top < top - 2 || b.top + Math.min(b.height, 20) > bottom + 2 || b.left > win.innerWidth - 8) return 0;
      const hit = doc.elementFromPoint ? doc.elementFromPoint(b.left + Math.min(6, b.width / 2), b.top + Math.min(b.height / 2, 14)) : e;
      return hit && (e.contains(hit) || hit.contains(e) && hit.closest('[data-props]')) ? bottom : 0;
    };
    // The picked row's values, and those only other rows have.
    const rowKeys = (r) => { const held = new Set(r.slots.map(s => s.key)); return [...r.slots, ...[...new Set([...doc.querySelectorAll('[data-props="row"] [data-prop]')].map(e => e.dataset.prop))].filter(k => !held.has(k)).map(key => ({ key, each: '', els: [] }))]; };
    // The value of a set that carries the list's own name: the first with room for it, else the widest.
    const lead = (r, each, set) => { const l = r.slots.filter(x => x.each === each && slots[x.key] && pathIn(slots[x.key]).startsWith(set + '.')); return l.sort((a, b) => a.y - b.y || a.x - b.x).find(x => x.w > 140) || l.sort((a, b) => b.w - a.w)[0]; };
    const draw = () => {
      frame = 0; all = []; box.hidden = true;
      let html = '';
      for (const r of measure(win)) for (const s of r.region === 'row' ? rowKeys(r) : r.slots) {
        const d = slots[s.key]; if (!d) continue;
        const set = s.each ? setPath(r, s.each, slots) : '', p = pathIn(d), short = set && p.startsWith(set + '.');
        const els = r.region === 'row' ? [...doc.querySelectorAll(`[data-props="row"] [data-prop="${s.key}"]`)] : s.els;
        let first = short && s === lead(r, s.each, set);
        for (const e of els) {
          const b = placeOf(e), bottom = shown(b) && seenAt(e, b); if (!bottom) continue;
          const icons = iconsOf(e), bare = icons.length && bareOf(e), marks = (dots(d, m).match(/<i /g) || []).length + (kindOf(d) === 'panel'), kind = kindOf(d, tippedOf(e)), fill = kind === 'none' ? 'bg-base-300' : FILL[kind], left = Math.max(0, b.left - 3), width = Math.min(win.innerWidth, b.left + b.width + 3) - left, extra = marks && width > 100 ? 4 + 13 * marks : 0;
          html += `<button type="button" data-over="${all.push({ s, d, e }) - 1}" data-wire-kind="${kind}" aria-label="${esc(d.name)}" style="left:${left}px;top:${b.top - 1}px;width:${width}px;height:${Math.min(bottom, b.top + b.height + 1) - b.top + 1}px"
            class="absolute flex cursor-pointer overflow-hidden rounded-sm px-1 text-left font-mono text-[12px] leading-4 text-base-content hover:ring-2 hover:ring-primary ${b.height > 40 ? 'items-start pt-0.5' : 'items-center'} ${bare ? 'justify-center ring-1 ring-base-100 ' + (kind === 'none' ? 'bg-base-100' : fill) : fill + ' ring-1 ring-base-100'}">${bare ? once(icons).slice(0, Math.max(1, Math.floor(b.width / 26))).map(x => icon(x, b.width >= 26)).join('') + (kind === 'panel' && b.width >= 26 ? `<span class="absolute bottom-0 right-0.5 leading-none">${caret}</span>` : '') : b.width < 26 ? '' : `<span class="truncate">${first ? `<span class="text-base-content/60">${esc(set)}</span>` : ''}${esc(pathFor(short ? p.slice(set.length) : p, width - extra))}</span>${extra ? `<span class="ml-1 flex h-4 shrink-0 items-center gap-1">${dots(d, m)}${kind === 'panel' ? caret : ''}</span>` : ''}`}</button>`;
          first = false;
        }
      }
      box.innerHTML = html; box.hidden = false;
    };
    const shut = () => { clearTimeout(rest); tip?.remove(); tip = null; };
    const open = (b, keep) => {
      shut(); kept = keep; since = Date.now();
      const { s, d, e } = all[b.dataset.over];
      tip = tipAt(s.key, tipHtml(d, e, false), b); tip.dataset.of = b.dataset.over;
      tip.addEventListener('pointerenter', () => clearTimeout(rest)); tip.addEventListener('pointerleave', gone);
      pressShuts(tip, (ev) => { shut(); under = doc.elementsFromPoint?.(ev.clientX, ev.clientY).find(e => box.contains(e))?.closest('[data-over]') || null; });
    };
    const gone = () => { under = null; clearTimeout(rest); if (tip && !kept) rest = setTimeout(shut, GONE); };
    const later = () => { shut(); frame ||= requestAnimationFrame(draw); };
    const close = () => { if (over !== close) return; over = null; shut(); cancelAnimationFrame(frame); box.remove(); chip.remove();
      win.removeEventListener('resize', later); doc.removeEventListener('scroll', later, true); document.removeEventListener('keydown', onKey, true); document.removeEventListener('click', away, true); };
    const onKey = (ev) => { if (ev.key !== 'Escape') return; ev.stopPropagation(); tip ? shut() : close(); };
    const away = (ev) => { if (!ev.target.closest?.('[data-wire-page],[data-wire-chip],[data-wire-tip],[data-look]')) close(); };
    const scroll = (x, y, dy) => {
      const el = doc.elementsFromPoint?.(x, y).find(e => !box.contains(e));
      for (let a = el; a; a = a.parentElement) if (a.scrollHeight > a.clientHeight + 1 && /auto|scroll/.test(win.getComputedStyle(a).overflowY)) { const was = a.scrollTop; a.scrollTop += dy; if (a.scrollTop !== was) return; }
      win.scrollBy(0, dy);
    };
    box.addEventListener('wheel', (ev) => scroll(ev.clientX, ev.clientY, ev.deltaY), { passive: true });
    box.addEventListener('pointerdown', (ev) => { drag = { y: ev.clientY, moved: false }; });
    box.addEventListener('pointermove', (ev) => { if (!drag || ev.pointerType === 'mouse') return; const dy = drag.y - ev.clientY; if (!drag.moved && Math.abs(dy) < 6) return; drag = { y: ev.clientY, moved: true }; scroll(ev.clientX, ev.clientY, dy); });
    box.addEventListener('click', (ev) => {
      if (drag?.moved) { drag = null; return; }
      const b = ev.target.closest('[data-over]'), was = tip?.dataset.of;
      if (!b) return tip && kept ? shut() : close();
      if (was === b.dataset.over) { if (kept || Date.now() - since >= EARLY) shut(); return; }
      open(b, b !== under);
    });
    box.addEventListener('pointerover', (ev) => {
      if (ev.pointerType === 'touch' || tip && kept) return;
      const b = ev.target.closest('[data-over]');
      if (b && b === under) return;
      under = b; clearTimeout(rest);
      if (b ? tip?.dataset.of !== b.dataset.over : tip) rest = setTimeout(() => (b?.isConnected ? open(b, false) : shut()), b ? REST : GONE);
    });
    box.addEventListener('pointerleave', gone);
    chip.addEventListener('click', () => { close(); back?.(); });
    draw();
    document.body.append(box, chip);
    win.addEventListener('resize', later); doc.addEventListener('scroll', later, true); document.addEventListener('keydown', onKey, true); document.addEventListener('click', away, true);
    over = close;
    return close;
  };
  window.DataWireframe = { mount, overlay, measure, lines, slotsFor, COLORS, unring };
})();
