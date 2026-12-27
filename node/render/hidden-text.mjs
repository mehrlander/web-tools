#!/usr/bin/env node
// Text a reader cannot see on a rendered view, measured in the live page at
// 2000 x 1100 and 390 x 844.
//
//   npm run hidden-text -- [--units slug,slug | --units @file] [--widths desk,phone]
//        [--out <dir>] [--all] [--fresh]
//
// A unit is a coded row of data/ui-units/units.csv, by its slug
// (web-tools-map-agents, budget-drs-view-data-cem); with no --units, every one
// checked out here. The render, the stand-in rows and the sibling checkouts are
// node/build/ui-recipes.mjs's, so this file adds only the reading. One browser
// at a time. Each view writes <slug>.<width>.png and .json; the run writes
// flags.csv, one row per flag, all under node/.preview/hidden-text/ unless
// --out says otherwise. The text column can quote private data, so flags.csv
// stays out of this public repository. A view already read is not read again
// without --fresh.
//
// Four kinds, all read off the window as the view opens, with nothing clicked
// or scrolled:
//
//   cut      text wider or taller than the box that clips it, a string that
//            arrives already shortened with an ellipsis, or a field's hint
//            wider than the field
//   covered  glyphs under another opaque element, sampled with
//            elementsFromPoint. The floating round button is not counted (the
//            owner ruled that pages do not adjust for it), nor is a covered
//            line the reader can scroll clear
//   off      a table, a row of controls or a block of code that runs past its
//            pane or the window, with no scrollbar, fade or arrow to say so.
//            On a phone a last item cut by the edge says so too, unless most of
//            the row, or the chosen item, is out of sight
//   over     text drawn across other text
//
// Elements alike in tag and class, in one view at one width, make one flag with
// a count: a list of forty cut names is one fault. `rest` says where the
// missing part can be had: `tip` (a title, title-tip or hover panel), `expand`,
// `here` (printed whole elsewhere in the window), `press` (the text sits in
// something that can be pressed, and what that opens is not checked) or `none`.
// A flag whose rest is tip, expand or here is written only with --all, and so
// is a summary clamped to a few lines inside something that can be pressed.
//
// What it cannot read: text drawn on a canvas, a frame from another origin
// (counted in the .json as `unread`), anything below the first window, and any
// state that takes a press. It exits 0 whatever it finds.
//
// The held-out trial of 2026-12-27 is in data/hidden-text/: each distinct flag
// on 40 views with whether a reader would call it a fault, and each finding
// readers had made on those views with whether the script reported it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const WIDTHS = { desk: { width: 2000, height: 1100 }, phone: { width: 390, height: 844 } };

// Runs in the page; page.evaluate gets it as text, so it closes over nothing.
export function probeHidden() {
  const EPS = 1.5, raw = [], unread = [];
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const isect = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const W = r => r.right - r.left, H = r => r.bottom - r.top;
  const sig = el => el.tagName.toLowerCase() + '.' + norm(el.getAttribute('class')).split(' ').filter(c => c && !/^(is-|active|selected|bg-|text-(?!xs|sm|base|lg|\[)|border-|ring|opacity)/.test(c)).sort().join('.');
  const SKIP = 'script,style,template,noscript,option,title,desc,[data-fab-wrap],[data-fab-bottom-viewport],#wt-title-tip';

  // The alpha a colour paints with, whatever notation the page wrote it in.
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const alphas = new Map();
  const alpha = c => {
    if (!c || c === 'none' || c === 'transparent') return 0;
    if (!alphas.has(c)) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = 'rgba(0,0,0,0)'; pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); alphas.set(c, pen.getImageData(0, 0, 1, 1).data[3] / 255); }
    return alphas.get(c);
  };

  function readDoc(doc, ox, oy, frame) {
    const win = doc.defaultView, cs = el => win.getComputedStyle(el);
    const VIEW = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    const SEEN = isect(VIEW, { left: frame.left - ox, top: frame.top - oy, right: frame.right - ox, bottom: frame.bottom - oy });
    // Text under a pointer-events:none layer is hidden all the same, and
    // elementsFromPoint leaves such a layer out.
    const sheet = doc.createElement('style');
    sheet.textContent = '*{pointer-events:auto!important}';
    (doc.head || doc.documentElement).append(sheet);
    const shown = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const inkMemo = new Map();
    const ink = el => { if (!el || el.nodeType !== 1) return 1; if (!inkMemo.has(el)) inkMemo.set(el, +cs(el).opacity * ink(el.parentElement)); return inkMemo.get(el); };

    // The ancestors that clip an element, inner first. A fixed or absolute
    // element escapes the ones between it and what positions it.
    const clipMemo = new Map();
    const clips = el => {
      if (clipMemo.has(el)) return clipMemo.get(el);
      const out = []; let pos = '', self = true;
      for (let a = el; a && a !== doc.body && a !== doc.documentElement; a = a.parentElement) {
        const c = cs(a), holds = c.transform !== 'none' || /paint|layout|strict|content/.test(c.contain) || c.filter !== 'none';
        const skip = !self && ((pos === 'fixed' && !holds) || (pos === 'absolute' && c.position === 'static' && !holds));
        if (!skip) {
          const svgRoot = a.namespaceURI === 'http://www.w3.org/2000/svg';
          const x = c.overflowX, y = c.overflowY;
          if ((x !== 'visible' || y !== 'visible') && (!svgRoot || a.localName === 'svg') && c.display !== 'inline' && c.display !== 'contents') {
            const r = a.getBoundingClientRect();
            const k = v => v === 'visible' ? '' : /auto|scroll/.test(v) ? 'scroll' : 'hide';
            out.push({ el: a, c, x: k(x), y: k(y), r: { left: r.left + (parseFloat(c.borderLeftWidth) || 0), top: r.top + (parseFloat(c.borderTopWidth) || 0), right: r.right - (parseFloat(c.borderRightWidth) || 0), bottom: r.bottom - (parseFloat(c.borderBottomWidth) || 0) } });
          }
          pos = c.position; self = false;
        }
      }
      clipMemo.set(el, out); return out;
    };

    // Every line of text with some part in the window.
    const lines = [], walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT), range = doc.createRange();
    while (walk.nextNode()) {
      const n = walk.currentNode, p = n.parentElement, t = norm(n.data);
      if (!t || !p || p.closest(SKIP) || p.closest('textarea') || !shown(p) || ink(p) < .08) continue;
      const pc = cs(p); if (alpha(pc.color) < .08 || parseFloat(pc.fontSize) < 2) continue;
      range.selectNodeContents(n);
      const all = range.getBoundingClientRect();
      if (all.right < 0 || all.bottom < 0 || all.left > VIEW.right + 4000 || all.top > VIEW.bottom + 2000) continue;
      const cl = clips(p), icon = /^[\uE000-\uF8FF]+$/.test(t);
      if (icon) continue;
      for (const q of range.getClientRects()) {
        if (q.width < 1 || q.height < 4) continue;
        const r = { left: q.left, top: q.top, right: q.right, bottom: q.bottom };
        let vis = isect(r, SEEN);
        for (const c of cl) { if (c.x) vis = isect(vis, { ...vis, left: c.r.left, right: c.r.right }); if (c.y) vis = isect(vis, { ...vis, top: c.r.top, bottom: c.r.bottom }); }
        lines.push({ n, p, t, r, vis, cl, on: W(vis) > 1 && H(vis) > 1 });
      }
    }
    const on = lines.filter(l => l.on);

    // Where the missing part can be had.
    // A node counts only when every line of it shows and no box above it is cut.
    const part = new Set(lines.filter(l => W(l.vis) < W(l.r) - EPS || H(l.vis) < H(l.r) * .8 || l.cl.some(c => c.c.textOverflow === 'ellipsis' && c.el.scrollWidth > c.el.clientWidth + 1)).map(l => l.n));
    const whole = norm([...new Set(on.filter(l => !part.has(l.n)).map(l => l.n))].map(n => n.data).join(' \u0001 ')).toLowerCase();
    const TIPS = ['title', 'data-title-tip', 'data-tip', 'data-panel-tip', 'data-full'];
    const restOf = (el, full) => {
      const tail = norm(full).toLowerCase().replace(/(…|\.\.\.)$/, '').slice(-14);
      let press = '';
      for (let a = el, i = 0; a && a !== doc.body && i < 7; a = a.parentElement, i++) {
        for (const k of TIPS) { const v = norm(a.getAttribute(k)).toLowerCase(); if (v && (i < 2 || v.includes(tail))) return 'tip'; }
        if (a.namespaceURI !== 'http://www.w3.org/1999/xhtml' && [...a.children].some(c => c.localName === 'title' && norm(c.textContent))) return 'tip';
        if (i < 3 && [...a.attributes].some(x => /^(@|x-on:|on)(mouse(enter|over)|pointer(enter|over))/.test(x.name))) return 'tip';
        if (!(i === 0 && a.localName === 'input') && a.matches('summary,[aria-expanded]')) return 'expand';
        if (a.matches('a,button,label,[role=button],[role=option],[role=tab],[role=row],[onclick]') || (i < 5 && cs(a).cursor === 'pointer')) press ||= 'press';
      }
      const key = norm(full).toLowerCase();
      if (key.length > 3 && !/(…|\.\.\.)$/.test(key) && whole.includes(key)) return 'here';
      return press || 'none';
    };
    const put = (kind, why, el, text, box, more = {}) => raw.push({ kind, why, sig: sig(el), text: norm(text).slice(0, 160),
      box: [Math.round(box.left + ox), Math.round(box.top + oy), Math.round(W(box)), Math.round(H(box))], ...more });

    // How far the panes around a line can still scroll it, up and down.
    // A pane that moves by no more than a bar's height does not look as if it
    // moves at all: Budget Lens's window scrolls by the 26 px of its bottom bar,
    // and readers called the chart labels under that bar hidden.
    const room = el => {
      let up = 0, down = 0;
      for (let a = el; a; a = a.parentElement) {
        const root = a === doc.scrollingElement || a === doc.documentElement;
        if (!root && !/auto|scroll/.test(cs(a).overflowY)) { if (cs(a).position === 'fixed') break; continue; }
        if (a.scrollHeight - a.clientHeight < 60) { if (cs(a).position === 'fixed') break; continue; }
        up = Math.max(up, a.scrollTop); down = Math.max(down, a.scrollHeight - a.clientHeight - a.scrollTop);
        if (cs(a).position === 'fixed') break;
      }
      return { up, down };
    };
    // Whether some pane can scroll a line clear of a box's edge.
    const clear = (l, b) => { const rm = room(l.p); return l.r.bottom > b.bottom ? rm.down >= l.r.bottom - b.bottom : rm.up >= b.top - l.r.top; };

    const paints = el => {
      if (/^(img|video|picture)$/.test(el.localName)) return ink(el) > .6;
      const c = cs(el);
      if (el.namespaceURI === 'http://www.w3.org/2000/svg' && el.localName !== 'svg')
        return /^(rect|circle|path|ellipse|polygon)$/.test(el.localName) && alpha(c.fill) * +c.fillOpacity * ink(el) > .6;
      return alpha(c.backgroundColor) * ink(el) > .6;
    };

    // ---- cut ----
    const done = new Set();
    for (const l of on) {
      let cur = { ...l.r };
      for (const c of l.cl) {
        const next = isect(cur, { left: c.x ? c.r.left : -1e6, right: c.x ? c.r.right : 1e6, top: c.y ? c.r.top : -1e6, bottom: c.y ? c.r.bottom : 1e6 });
        const lostX = c.x === 'hide' ? W(cur) - W(next) : 0, lostY = c.y === 'hide' ? H(cur) - H(next) : 0;
        cur = next;
        if (W(next) < 1 || H(next) < 1) break;
        const h = H(l.r), key = c.el;
        if (done.has(key)) continue;
        // A grid's head is clipped by its own box and moved with the pane below it.
        if (c.x === 'hide' && [...(c.el.parentElement?.children || []), ...(c.el.parentElement?.parentElement?.children || [])].some(e => e !== c.el && !e.contains(c.el) && e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(cs(e).overflowX) && Math.abs(e.clientWidth - c.el.clientWidth) < 24)) continue;
        const full = c.el.childElementCount > 6 ? l.t : norm(c.el.textContent);
        if (lostX > Math.max(EPS, 2)) {
          done.add(key);
          put('cut', c.c.textOverflow === 'ellipsis' ? 'ellipsis' : 'edge', c.el, full, isect(l.vis, SEEN), { rest: restOf(l.p, full), seen: +(W(next) / W(l.r)).toFixed(2), px: Math.round(lostX) });
        } else if (lostY > h * .3 && !clear(l, c.r)) {
          done.add(key);
          put('cut', 'height', c.el, full, isect(l.vis, SEEN), { rest: restOf(l.p, full), seen: +(H(next) / h).toFixed(2), px: Math.round(lostY) });
        }
      }
    }
    // A clamp hides whole lines, so no line above is itself cut.
    for (const c of new Set(on.flatMap(l => l.cl.filter(c => c.y === 'hide').map(c => c.el)))) {
      if (done.has(c) || c.scrollHeight <= c.clientHeight + 6 || c.clientHeight < 8) continue;
      const mine = lines.filter(l => l.cl.some(q => q.el === c)), box = c.getBoundingClientRect();
      if (!mine.some(l => l.on) || !mine.some(l => !l.on && l.r.top >= box.bottom - 2 && !clear(l, box) && l.r.left < box.right && l.r.right > box.left)) continue;
      const clamp = cs(c).webkitLineClamp !== 'none';
      // A whole pane short by the height of the bottom bar is not a cut text.
      if (!clamp && c.clientHeight > c.scrollHeight * .9) continue;
      done.add(c);
      put('cut', clamp ? 'clamp' : 'below', c, c.textContent, isect(box, SEEN), { rest: restOf(c, c.textContent), seen: +(c.clientHeight / c.scrollHeight).toFixed(2), px: c.scrollHeight - c.clientHeight });
    }
    const turned = el => { if (el.getScreenCTM) { const m = el.getScreenCTM(); return !!m && Math.abs(m.b) > .05 * Math.hypot(m.a, m.b); } return false; };
    // Shortened before it reached the page.
    for (const l of on) if (l.t.length > 7 && H(l.r) >= 7 && !turned(l.p) && /[^\s.](…|\.\.\.)$/.test(l.t) && !l.p.closest('button') && !/^(loading|search|reading|fetching|opening|checking|waiting|filter|find|working)\b/i.test(l.t) && !l.cl.some(c => done.has(c.el)))
      put('cut', 'string', l.p, l.t, l.vis, { rest: restOf(l.p, l.t), seen: 1, px: 0 });
    // A field's hint wider than the field.
    for (const f of doc.querySelectorAll('input[placeholder],textarea[placeholder]')) {
      if (f.value || !shown(f) || f.closest(SKIP)) continue;
      const r = isect(f.getBoundingClientRect(), SEEN), c = cs(f); if (W(r) < 12 || H(r) < 8) continue;
      const over = doc.elementsFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (!over.includes(f) || over.slice(0, over.indexOf(f)).some(e => !e.contains(f) && paints(e))) continue;
      pen.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      const room = f.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), need = pen.measureText(f.placeholder).width;
      if (f.localName === 'input' && need > room + 3) put('cut', 'hint', f, f.placeholder, r, { rest: restOf(f, f.placeholder), seen: +(room / need).toFixed(2), px: Math.round(need - room) });
    }

    // ---- covered ----
    const under = new Map();
    const hits = new Map();
    const at = (x, y) => { const k = Math.round(x) + ',' + Math.round(y); if (!hits.has(k)) hits.set(k, doc.elementsFromPoint(x, y)); return hits.get(k); };
    for (const l of on) {
      const v = l.vis, nx = Math.max(2, Math.min(14, Math.ceil(W(v) / 10)));
      let seen = 0; const by = new Map();
      for (const fy of [.3, .5, .7]) for (let i = 0; i < nx; i++) {
        const y = l.r.top + H(l.r) * fy, x = v.left + W(v) * (i + .5) / nx;
        if (y <= v.top || y >= v.bottom) continue;
        const stack = at(x, y), mine = stack.indexOf(l.p); if (mine < 0) continue;
        seen++;
        const top = stack.slice(0, mine).find(e => !e.contains(l.p) && !e.closest('[data-fab-wrap]:not(:has([data-fab-bottom]))') && !(e.closest('[data-fab-wrap]') && !e.closest('[data-fab-bottom]')) && paints(e));
        if (top) by.set(top, (by.get(top) || 0) + 1);
      }
      const n = [...by.values()].reduce((a, b) => a + b, 0);
      if (seen < 2 || n / seen < .2) continue;
      l.under = n / seen;
      const top = [...by].sort((a, b) => b[1] - a[1])[0][0];
      // The layer it belongs to: the outermost positioned element that paints
      // and does not hold the line.
      let layer = top; for (let a = top; a && !a.contains(l.p); a = a.parentElement) if (cs(a).position !== 'static' && paints(a)) layer = a;
      const b = isect(layer.getBoundingClientRect(), VIEW);
      if (layer.closest('dialog,[aria-modal=true],[popover]') || W(b) * H(b) > .4 * win.innerWidth * win.innerHeight) { l.modal = true; continue; }
      const stuck = [layer, ...(function* () { for (let a = layer.parentElement; a && !a.contains(l.p); a = a.parentElement) yield a; })()].some(a => /fixed|sticky/.test(cs(a).position));
      if (stuck) {
        const rm = room(l.p), upBy = l.r.bottom - b.top, downBy = b.bottom - l.r.top;
        if (b.top > win.innerHeight / 2 ? rm.down >= upBy : rm.up >= downBy) continue;
      }
      if (!under.has(layer)) under.set(layer, []);
      under.get(layer).push(l);
    }
    for (const [layer, ls] of under) {
      const worst = ls.sort((a, b) => b.under - a.under)[0];
      put('covered', cs(layer).position, layer, worst.t, worst.vis, { rest: 'none', seen: +(1 - worst.under).toFixed(2), px: 0, n: ls.length, by: norm(layer.innerText || layer.getAttribute('aria-label')).slice(0, 60) });
    }

    // ---- off ----
    const CTRL = 'a,button,select,input,[role=tab],[role=button],[role=option],[role=radio]';
    const offSeen = new Set();
    const boxes = new Set(on.flatMap(l => l.cl.filter(c => c.x === 'scroll' || (c.x === 'hide' && c.el.querySelector('table') && !c.el.querySelector('[class*="overflow-x-auto"],[class*="overflow-auto"]'))).map(c => c.el)));
    for (const s of boxes) {
      const over = s.scrollWidth - s.clientWidth; if (over < 24 || s.clientWidth < 60 || !shown(s)) continue;
      const c = cs(s), r = isect(s.getBoundingClientRect(), SEEN); if (H(r) < 10 || W(r) < 60) continue;
      const kids = [...s.children].flatMap(k => k.children.length > 1 && s.children.length === 1 ? [...k.children] : [k]);
      if (/x|both/.test(c.scrollSnapType) && kids.some(k => k.getBoundingClientRect().width > s.clientWidth * .7)) continue;
      const cells = [...s.querySelectorAll('th')], ctrls = [...s.querySelectorAll(CTRL)].filter(shown);
      const grid = s.matches('.tabulator-tableholder') || !!s.querySelector('table,[role=grid],[role=row]');
      const parts = grid && cells.length ? cells : ctrls;
      const code = s.matches('pre') || !!s.querySelector('pre');
      if (!grid && !code && ctrls.length < 3 && !s.querySelector('svg')) continue;
      if (offSeen.has(sig(s))) continue;
      const mid = Math.min(Math.max(r.top + Math.min(H(r) / 2, 20), 1), VIEW.bottom - 2);
      const gradient = [r.right - 5, r.left + 5].some(x => at(x, mid).some(e => !e.contains(s) && /gradient/.test(cs(e).backgroundImage))) || [...(s.parentElement?.children || [])].some(e => e !== s && /gradient/.test(cs(e).backgroundImage) && getComputedStyle(e).position === 'absolute');
      const mask = [s, s.parentElement].some(e => e && /gradient/.test(cs(e).maskImage || cs(e).webkitMaskImage || ''));
      const arrow = [...(s.parentElement?.querySelectorAll('button') || [])].some(b => !s.contains(b) && shown(b) && b.querySelector('[class*="caret-right"],[class*="arrow-right"],[class*="caret-double-right"]'));
      const barHidden = c.scrollbarWidth === 'none' || cs(s).getPropertyValue('scrollbar-width') === 'none' || win.getComputedStyle(s, '::-webkit-scrollbar').display === 'none';
      // Only a wide window has a mouse and so a lasting scrollbar, and only
      // where the pane's foot is on the screen.
      const bar = win.innerWidth > 900 && !barHidden && s.getBoundingClientRect().bottom <= SEEN.bottom + 2;
      if (gradient || mask || arrow || bar) continue;
      const out = parts.filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.left >= r.right - 6 || q.right <= r.left + 6); });
      const half = parts.filter(e => { const q = e.getBoundingClientRect(); return q.width && q.left < r.right - 6 && q.right > r.right + 4; });
      const sel = s.querySelector('[aria-selected=true],[aria-current]:not([aria-current=false])');
      const selOut = !!sel && (out.includes(sel) || half.includes(sel));
      if (parts.length && !out.length && !half.length) continue;
      // A finger expects a row to slide when its last item is cut by the edge,
      // so on a phone a row is a flag only when it ends clean, cuts or hides
      // the chosen item, or hides most of what it holds.
      if (!grid && !code && win.innerWidth < 900 && half.length && !selOut && !(out.length >= 3 && s.clientWidth / s.scrollWidth < .5)) continue;
      offSeen.add(sig(s));
      put('off', grid ? 'table' : code ? 'code' : ctrls.length >= 3 ? 'controls' : 'figure', s, (out.length ? out : [s]).map(e => norm(e.textContent).slice(0, 24)).filter(Boolean).slice(0, 6).join(' | '), r,
        { rest: 'none', seen: +(s.clientWidth / s.scrollWidth).toFixed(2), px: over, n: out.length, by: (selOut ? 'chosen one cut or hidden; ' : '') + (half.length ? 'last one cut' : 'ends clean') });
    }
    // Past the window with nothing that scrolls or clips it.
    const past = on.filter(l => l.r.right > VIEW.right + 3 && !l.cl.some(c => c.x));
    if (past.length) {
      const l = past.sort((a, b) => b.r.right - a.r.right)[0];
      put('off', 'window', l.p, l.t, l.vis, { rest: 'none', seen: +(W(l.vis) / W(l.r)).toFixed(2), px: Math.round(l.r.right - VIEW.right), n: past.length, by: doc.documentElement.scrollWidth > win.innerWidth + 3 ? 'page pans' : 'page does not pan' });
    }

    // ---- over ----
    // Type drawn under 6 px is a picture of text, not text.
    const core = on.filter(l => !l.under && !l.modal && H(l.r) >= 7 && !turned(l.p)).map(l => ({ l, r: isect(l.vis, { left: l.r.left + 1, right: l.r.right - 1, top: l.r.top + H(l.r) * .25, bottom: l.r.bottom - H(l.r) * .25 }) })).filter(o => W(o.r) > 2 && H(o.r) > 2).sort((a, b) => a.r.left - b.r.left);
    for (let i = 0; i < core.length; i++) for (let j = i + 1; j < core.length && core[j].r.left < core[i].r.right; j++) {
      const a = core[i], b = core[j]; if (a.l.n === b.l.n) continue;
      const x = isect(a.r, b.r); if (W(x) < 3 || H(x) < 2.5) continue;
      if (a.l.t === b.l.t && Math.abs(a.r.left - b.r.left) < 2) continue;
      const share = W(x) * H(x) / Math.min(W(a.r) * H(a.r), W(b.r) * H(b.r)); if (share < .12) continue;
      // An opaque layer between the two hides one, and that is `covered`.
      const stack = at((x.left + x.right) / 2, (x.top + x.bottom) / 2), ia = stack.indexOf(a.l.p), ib = stack.indexOf(b.l.p);
      if (ia >= 0 && ib >= 0 && a.l.p !== b.l.p) { const [t, u] = ia < ib ? [ia, ib] : [ib, ia]; if (stack.slice(t, u).some(e => !e.contains(stack[u]) && paints(e))) continue; }
      put('over', 'text', a.l.p, a.l.t.slice(0, 70) + ' × ' + b.l.t.slice(0, 70), x, { rest: 'none', seen: +(1 - share).toFixed(2), px: 0, by: sig(b.l.p) });
    }

    sheet.remove();
    for (const f of doc.querySelectorAll('iframe')) {
      if (!shown(f)) continue;
      const b = f.getBoundingClientRect(), v = isect(b, SEEN); if (W(v) < 40 || H(v) < 40) continue;
      let inner = null; try { inner = f.contentDocument; } catch {}
      if (!inner || !inner.body) { unread.push(f.src ? 'frame' : 'srcdoc'); continue; }
      try { readDoc(inner, ox + b.left + f.clientLeft, oy + b.top + f.clientTop, { left: v.left + ox, top: v.top + oy, right: v.right + ox, bottom: v.bottom + oy }); } catch (e) { unread.push(String(e).slice(0, 80)); }
    }
    return on.length;
  }
  const lines = readDoc(document, 0, 0, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
  return { lines, unread, raw };
}

// Alike in kind, reason and class is one flag: the first, with a count and up
// to three of its texts. Where some of a group have a way to the rest and some
// have none, the group is as bad as its worst.
const WORST = ['none', 'press', 'expand', 'here', 'tip'];
export function group(raw) {
  const by = new Map();
  for (const r of raw) {
    const k = [r.kind, r.why, r.sig].join('\u0001'), g = by.get(k);
    if (!g) { by.set(k, { ...r, n: r.n || 1, texts: [r.text] }); continue; }
    g.n += r.n || 1;
    if (WORST.indexOf(r.rest) < WORST.indexOf(g.rest)) Object.assign(g, { rest: r.rest, box: r.box, seen: r.seen, px: r.px, text: r.text });
    if (g.texts.length < 3 && !g.texts.includes(r.text)) g.texts.push(r.text);
  }
  return [...by.values()];
}

// Which groups are reported. A summary clamped to a few lines inside something
// that opens is a preview, cut on purpose with the rest one press away; a name
// cut to one line there is still reported, since it is what the row is found by.
export const flagged = f => !['tip', 'expand', 'here'].includes(f.rest) && !(f.why === 'clamp' && f.rest === 'press');

const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const COLS = ['view', 'width', 'kind', 'why', 'count', 'rest', 'seen', 'px', 'x', 'y', 'w', 'h', 'by', 'text', 'element'];
export const rowOf = (view, width, f) => ({ view, width, kind: f.kind, why: f.why, count: f.n, rest: f.rest, seen: f.seen, px: f.px,
  x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3], by: f.by || '', text: f.texts.join(' / '), element: f.sig.slice(0, 160) });
export const toCsv = rows => [COLS.join(','), ...rows.map(r => COLS.map(c => cell(r[c])).join(','))].join('\n') + '\n';

async function main() {
  const { codedUnits, shoot, evalFrom, slug, needToolModules, HUB } = await import('../build/ui-recipes.mjs');
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
  const has = k => process.argv.includes(k);
  const out = path.resolve(arg('--out', path.join(HUB, 'node/.preview/hidden-text')));
  let want = arg('--units', '');
  if (want.startsWith('@')) want = readFileSync(want.slice(1), 'utf8');
  want = want.split(/[\s,]+/).filter(Boolean);
  const all = codedUnits('').map(w => ({ ...w, slug: slug(w.unit) }));
  const lost = want.filter(s => !all.some(w => w.slug === s));
  if (lost.length) { console.error('no such unit here: ' + lost.join(', ')); process.exit(2); }
  const work = want.length ? want.map(s => all.find(w => w.slug === s)) : all;
  needToolModules(work);
  mkdirSync(out, { recursive: true });
  const js = `JSON.stringify((${probeHidden})())`, rows = [];
  for (const w of work) for (const k of arg('--widths', 'desk,phone').split(',')) {
    const base = path.join(out, `${w.slug}.${k}`);
    let got = !has('--fresh') && existsSync(base + '.json') ? JSON.parse(readFileSync(base + '.json', 'utf8')) : null;
    if (!got) {
      // As a signed-in reader, with GitHub's reads answered from the checkouts.
      const r = await shoot(w.r, WIDTHS[k], k === 'phone', base + '.png', js, { SHOT_GIT_API: '1', SHOT_TOKEN: '1' });
      got = evalFrom(r.out);
      if (!got) { console.log(`${w.slug} ${k}: not read ${r.err.trim().slice(-200)}`); continue; }
      writeFileSync(base + '.json', JSON.stringify(got));
    }
    const flags = group(got.raw).filter(f => has('--all') || flagged(f));
    rows.push(...flags.map(f => rowOf(w.slug, k, f)));
    console.log(`${w.slug} ${k}: ${flags.length} (${['cut', 'covered', 'off', 'over'].map(x => `${x} ${flags.filter(f => f.kind === x).length}`).join(', ')})${got.unread.length ? `, ${got.unread.length} frame(s) unread` : ''}`);
  }
  writeFileSync(path.join(out, 'flags.csv'), toCsv(rows));
  console.log(`${rows.length} flags in ${work.length} views: ${path.join(out, 'flags.csv')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
