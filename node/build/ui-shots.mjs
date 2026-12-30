#!/usr/bin/env node
// The UI units' screenshots: one desktop and one phone shot of every coded
// unit, as the JPEG thumbnails the Map's Browser > Units shows.
//
//   node node/build/ui-shots.mjs [--only <text>] [--jobs N] [--reuse]
//
//   --only   shoot only units whose key contains <text>; their manifest rows are
//            replaced and every other row is kept
//   --jobs   shots taken at once (default 3; each is a headless Chromium)
//   --reuse  re-encode the last full-size shots under node/.preview/ui-shots/
//            instead of taking new ones, for a change of thumbnail size alone;
//            each shot's focus is kept beside it, so the crop is reused too
//
// The phone thumbnail is the full 390px width, not a reduction: on a phone the
// gallery shows phone shots one to a row, at about the width they were taken.
//
// THE FOCUS. A shot starts where the unit's own content starts, not at the top
// of the window. Above a Map tab sit the app's nav, the Map's thirteen-tab
// strip, its sub-strip and its lede: about 500 of a phone's 844 pixels, the
// same on every Map card, so a card cropped square from the top showed the
// strip and nothing of the tab. The unit's focus names the element its content
// starts at, and the shot is cropped to that element's left edge, width and
// top or bottom, after scrolling it to the top of its pane. A pattern the
// markup declares is the focus wherever there is one; otherwise each host has
// a default (focusOf in ui-recipes.mjs). shots.csv's focus column replaces it
// for one unit, and `none` keeps the whole window. The desktop shot is then
// cut to 16:10 from its top, the shape of the gallery's card; the phone shot
// keeps its whole height, since the card shows its top square and the deck
// shows the rest.
//
// THE SLOTS are recorded, not drawn (marksJs below). thumbs.csv's pattern
// column names the declared pattern.
//
// THE RECIPE. A unit's address in units.csv says where it is, and for most
// units that is the whole recipe. The rest need a query a bare address cannot
// carry (a project path, a repo), a scenario script with stand-in rows (the
// Activity panes render a token prompt without one), or a click (a stepper with
// no address). Those are
// rows of shots.csv beside each store's coded.csv: unit, query, script, click,
// focus, shot, region, note. `shot` is `no-script` where the script reads a private
// repository: node/build/ui-instances.mjs runs it, and the shot does not. A row there replaces the derived query; an empty cell keeps it. A
// query that opens with # is a fragment, for the pages that route on
// location.hash.
//
// THE MARKS. A shot is the plain page. Beside each store's manifest,
// ui-unit-marks.json records what a tab can draw over it: per unit and width,
// `slots` (the unit's slots: a frame control or the body, with its code's
// name) and `comps` (every Alpine component, by the name x-data mounts it
// by), each with its box as fractions of the image.
//
// THE OUTPUT goes to web-tools-private's thumbs/, beside this checkout, since a
// unit can show private data: web-tools' units to thumbs/mehrlander/web-tools/
// ui-units/, home's to thumbs/mehrlander/home/ui-units/. Each folder gets
// thumbs.csv, one row per unit, which is what the Map view reads under a token.
// Shots are not byte-deterministic, so no commit hook owns them: refresh once
// per session, and commit them in that repository.

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { launch } from '../render/chromium.mjs';
import { writeCsv } from './registries-load.mjs';
import { HUB, ESTATE, STORES, rowsOf, slug, codedUnits, focusJs, evalFrom, shoot, needToolModules, stageOf, toJpeg, shotArgs, needHits, dayOf, whyNot } from './ui-recipes.mjs';
import { requireStore } from './shot-store.mjs';

const { only: FRAGMENTS, jobs: JOBS } = shotArgs('ui-shots');
const ONLY = FRAGMENTS.join(',');
const REUSE = process.argv.includes('--reuse');
requireStore('ui-shots');

// The desktop window is taller than the 16:10 it is cut to, so a unit whose
// content starts low still fills the card once the chrome above it is gone.
const DESK = { width: 1280, height: 900, thumb: 800, ratio: 10 / 16 };
const PHONE = { width: 390, height: 844, thumb: 390, ratio: 0 };
const MANIFEST_COLS = ['unit', 'desk', 'phone', 'shot_at', 'recipe', 'focus', 'pattern'];
const TMP = path.join(HUB, 'node/.preview/ui-shots');
mkdirSync(TMP, { recursive: true });

// The unit's slots: each control that carries one of its frame codes, and the
// element that is its body. A figure drawn in a same-origin frame (Atlas,
// Growth) has its controls in the framed page, so the frame is read too; a
// host's frame holds another unit and is not.
const NAME = Object.fromEntries(rowsOf(path.join(HUB, 'data/ui-units/codes.csv')).map(c => [c.axis + ':' + c.code, c.name]));
const slotJs = (stage, coded) => `
  const SHOWN = (e) => e.getClientRects().length > 0;
  const STAGE = ${JSON.stringify(stage)};
  const IN = (e) => e.ownerDocument !== document || (STAGE.region ? !!e.closest(STAGE.region)
    : STAGE.outside ? !e.parentElement?.closest(STAGE.sel) : !!e.parentElement?.closest(STAGE.sel));
  // Frames within frames too: under a ref, Growth frames its page through the
  // toss renderer, which frames it again.
  const DOCS = [document];
  for (let i = 0; i < DOCS.length; i++) for (const f of DOCS[i].querySelectorAll('iframe')) {
    if ((i === 0 && !IN(f)) || !SHOWN(f) || f.dataset.pattern === 'host') continue;
    try { if (f.contentDocument) DOCS.push(f.contentDocument); } catch { /* another origin */ }
  }
  const PATS = [...document.querySelectorAll('[data-pattern]')].filter((e) => IN(e) && SHOWN(e));
  const BODY = PATS.find((e) => e.dataset.pattern === ${JSON.stringify(coded)}) || PATS[0];
  const SLOTS = DOCS.flatMap((d) => [...d.querySelectorAll('[data-slot]')]).filter((e) => IN(e) && SHOWN(e));`;
// Nothing is drawn on the page: the boxes go to ui-unit-marks.json beside the
// shot, `slots` as { k: frame|body, n: the code's name } and `comps`, every
// Alpine component's box, and a tab draws those it is about.
//
// Only a slot whose code codes.csv names is a mark. The Map marks its
// toolbar, its filter strip and its list with data-slot values that are no
// frame code.
const marksJs = (stage, coded) => `(() => {
  ${slotJs(stage, coded)}
  const N = ${JSON.stringify(NAME)};
  const at = (e) => { const r = e.getBoundingClientRect(); let left = r.left, top = r.top;
    for (let w = e.ownerDocument.defaultView; w !== window && w.frameElement; w = w.frameElement.ownerDocument.defaultView) {
      const o = w.frameElement.getBoundingClientRect(); left += o.left; top += o.top; }
    return { x: left, y: top, w: r.width, h: r.height }; };
  const out = [];
  for (const e of SLOTS) if (N[e.dataset.slot]) out.push({ k: 'frame', n: N[e.dataset.slot], ...at(e) });
  if (BODY) out.push({ k: 'body', n: N['body:' + BODY.dataset.pattern] || BODY.dataset.pattern, ...at(BODY) });
  return out;
})()`;
// The app's live GitHub reads are unauthenticated here, and past the hourly
// limit the app swaps the unit for a token prompt. The answer says so, and a
// shot of the prompt does not replace the unit's last good one.
const shotJs = (w) => {
  const stage = { ...stageOf(w.u), region: w.r.region || '' };
  const coded = w.c.body || '';
  return `(async () => {
  const f = await ${w.r.focus ? focusJs(w.r.focus, stage, coded) : "'null'"};
  const marks = ${marksJs(stage, coded)};
  await new Promise((ok) => setTimeout(ok, 100));
  const limited = /API rate limit exceeded/.test(document.body.innerText);
  // WHERE EACH ALPINE COMPONENT SITS, in the window's own pixels: every
  // element whose x-data opens with a name, with its box as the shot is
  // taken, so the Map's Components tab can outline the one component its
  // card is about, over a shot every component shares.
  const comps = [...document.querySelectorAll('[x-data]')].map((e) => {
    // No backslash classes: this text passes through a template literal and a
    // command line on its way to the page, and \\w arrived as a bare w.
    const m = /^ *([A-Za-z_$][A-Za-z0-9_$]*)/.exec(e.getAttribute('x-data') || '');
    if (!m) return null;
    const r = e.getBoundingClientRect();
    // A root whose content runs past its own box without being clipped (the
    // Map's root is as tall as its pane and its tab runs on below) is
    // measured by what it draws, not by the box it was given.
    const cs = getComputedStyle(e);
    const w = cs.overflowX === 'visible' ? Math.max(r.width, e.scrollWidth) : r.width;
    const h = cs.overflowY === 'visible' ? Math.max(r.height, e.scrollHeight) : r.height;
    if (w > 1 && h > 1) return { n: m[1], x: r.left, y: r.top, w, h };
    // A ROOT WITH NO BOX OF ITS OWN still draws: the FAB's root is a strip
    // 0 px tall under the window and its launcher is a fixed child; a repo
    // picker's is 0 by 0 around a dropdown. Such a component is measured by
    // the union of what it draws, less what a component nested in it draws.
    // A layer that takes no pointer is not a drawing: the FAB lays one over
    // the whole window to position its parts in, and with it counted the
    // FAB measured as the whole shot.
    // One that draws nothing (a closed menu, a reader with no file) is
    // recorded as mounted and hidden, which is not the same as absent.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const d of e.querySelectorAll('*')) {
      if (d.closest('[x-data]') !== e) continue;
      const q = d.getBoundingClientRect();
      if (q.width < 2 || q.height < 2) continue;
      const ds = getComputedStyle(d);
      if (ds.visibility === 'hidden' || +ds.opacity === 0 || ds.pointerEvents === 'none') continue;
      x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom);
    }
    return x1 > x0 && y1 > y0 ? { n: m[1], x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { n: m[1], hidden: true };
  }).filter(Boolean);
  return JSON.stringify({ ...(f === 'null' ? {} : JSON.parse(f)), limited, comps, marks, vw: innerWidth, vh: innerHeight }); })()`;
};

// A shot's boxes as fractions of the kept image: left, top, width and
// height, each 0 to 1, a box cut to the part of it the shot keeps and
// dropped where the shot keeps none of it. The kept region is toJpeg's: the
// focus box's left, top and width, and the window's height or the ratio's.
function marksOf(read, focus, size) {
  const vw = read?.vw, vh = read?.vh;
  if (!vw || !vh) return { slots: [], comps: [], unseen: [] };
  const fx = focus ? focus.x : 0, fy = focus ? focus.y : 0;
  const fw = focus ? Math.min(focus.w, vw - fx) : vw;
  const fh = Math.min(vh - fy, size.ratio ? fw * size.ratio : Infinity);
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  // Why a mounted component has no box in the shot: `outside`, it draws
  // outside the region the shot keeps (the app's header and sidebar, around
  // a shot cropped to its view's pane), or `hidden`, it draws nothing. A
  // component that is in neither list was not on the page when the shot was
  // taken: it opens on a tap, or the page needs an address to mount it.
  const lost = new Map();
  const fit = (list, note) => (Array.isArray(list) ? list : []).flatMap((c) => {
    if (c.hidden) { if (note && !lost.has(c.n)) lost.set(c.n, 'hidden'); return []; }
    const x0 = Math.max(c.x, fx), y0 = Math.max(c.y, fy), x1 = Math.min(c.x + c.w, fx + fw), y1 = Math.min(c.y + c.h, fy + fh);
    if (x1 - x0 < 2 || y1 - y0 < 2) { if (note) lost.set(c.n, 'outside'); return []; }
    const { x, y, w, h, ...rest } = c;
    return [{ ...rest, box: [r4((x0 - fx) / fw), r4((y0 - fy) / fh), r4((x1 - x0) / fw), r4((y1 - y0) / fh)] }];
  });
  const comps = fit(read.comps, true);
  const unseen = [...lost].filter(([n]) => !comps.some(c => c.n === n)).map(([n, why]) => ({ n, why }));
  return { slots: fit(read.marks), comps, unseen };
}

const work = codedUnits(ONLY);
needHits('ui-shots', FRAGMENTS, o => work.some(w => w.unit.includes(o)), 'coded unit that is checked out here');
needToolModules(work);
for (const s of STORES) if (!existsSync(s.tables)) console.log(`${s.name}: skipped, no tables at ${s.tables}`);
console.log(`${work.length} units to shoot, ${JOBS} at a time`);

const browser = await launch({ args: ['--no-sandbox'] });
const resize = await (await browser.newContext()).newPage();
const done = new Map(STORES.map(s => [s.name, []]));
const boxes = new Map(STORES.map(s => [s.name, {}]));
const before = new Map(STORES.flatMap(s => rowsOf(path.join(s.thumbs, 'thumbs.csv')).map(r => [r.unit, r])));
const failed = [];
let n = 0;
// The shot a failed render leaves in place, named as such by a mark over it:
// the Map outlines the picture and, on a slide, says so.
const stale = (unit, kind, old) => (had) => ({ ...had, [unit]: { ...had[unit], [kind]: { comps: [], unseen: [], ...had[unit]?.[kind],
  slots: [...(had[unit]?.[kind]?.slots || []).filter(m => m.k !== 'stale'), { k: 'stale', n: `Not rendered on ${dayOf()}; this is from ${old.shot_at}`, box: [0, 0, 1, 1] }] } } });
const marks = new Map(STORES.map(s => [s.name, []]));   // what each store's failed shots do to its marks
const worker = async () => {
  for (let w = work.shift(); w; w = work.shift()) {
    const base = slug(w.unit);
    mkdirSync(w.store.thumbs, { recursive: true });
    // A unit whose script reads a private repository is checked with it and
    // shot without it (shots.csv's shot column, `no-script`).
    if (w.r.shot === 'no-script') w.r = { ...w.r, script: '' };
    const row = { unit: w.unit, desk: '', phone: '', shot_at: dayOf(),
      recipe: [w.r.page + (w.r.query ? '?' + w.r.query : ''), w.r.script, w.r.click].filter(Boolean).join(' · '),
      focus: '', pattern: '' };
    for (const [kind, size, touch] of [['desk', DESK, false], ['phone', PHONE, true]]) {
      const png = path.join(TMP, `${base}.${kind}.png`);
      const box = png.replace(/\.png$/, '.focus.json');
      let res = { code: 0, err: '', out: '' };
      if (!(REUSE && existsSync(png))) {
        rmSync(png, { force: true });
        res = await shoot(w.r, size, touch, png, shotJs(w));
        // One retry: three headless browsers at once, against a rate-limited
        // API, now and then lose a shot that the next attempt takes cleanly.
        if (!existsSync(png)) res = await shoot(w.r, size, touch, png, shotJs(w));
        writeFileSync(box, JSON.stringify(evalFrom(res.out)));
      }
      const taken = existsSync(png);
      const read = taken && existsSync(box) ? JSON.parse(readFileSync(box, 'utf8')) : null;
      if (!taken || read?.limited) {
        const old = before.get(w.unit);
        failed.push(`${w.unit} ${kind}`);
        console.log(`  ${w.unit} ${kind}: ${taken ? "GitHub's rate limit showed a token prompt" : `no shot, ${whyNot(res)}`}; ${old?.[kind] ? 'kept the previous shot' : 'no previous shot to keep'}`);
        if (!taken && old?.[kind]) marks.get(w.store.name).push(stale(w.unit, kind, old));
        row[kind] = old?.[kind] || '';
        if (kind === 'desk' && old) { row.focus = old.focus || ''; row.pattern = old.pattern || ''; row.shot_at = old.shot_at; }
        continue;
      }
      const focus = read?.at ? read : null;
      // A page's only focus is a declared pattern, so its missing one is the norm.
      if (w.r.focus && !focus && !/^top:\[data-pattern="[^"]*"\]$/.test(w.r.focus)) console.log(`  ${w.unit} ${kind}: no focus matched (${w.r.focus}); kept the whole window`);
      const file = `${base}.${kind}.jpg`;
      await toJpeg(resize, png, size, focus, path.join(w.store.thumbs, file));
      row[kind] = file;
      boxes.get(w.store.name)[w.unit] = { ...(boxes.get(w.store.name)[w.unit] || {}), [kind]: marksOf(read, focus, size) };
      if (kind === 'desk' && focus) { row.focus = `${focus.at} @${focus.y}`; row.pattern = focus.pattern || ''; }
      // The day the shot was TAKEN, which a --reuse run must not move.
      if (kind === 'desk') row.shot_at = dayOf(statSync(png).mtime);
    }
    done.get(w.store.name).push(row);
    console.log(`[${++n}] ${w.unit} ${row.desk ? 'desk' : '-'} ${row.phone ? 'phone' : '-'}${row.pattern ? ' declares ' + row.pattern : ''}`);
  }
};
await Promise.all(Array.from({ length: JOBS }, worker));
await browser.close();

for (const store of STORES) {
  const fresh = done.get(store.name);
  if (!fresh.length) continue;
  const file = path.join(store.thumbs, 'thumbs.csv');
  // A whole run also drops what is kept of a unit units.csv no longer lists. A
  // store whose units.csv read as empty (home not checked out) drops nothing.
  const units = new Set(rowsOf(path.join(store.tables, 'units.csv')).map(u => u.unit));
  const gone = ONLY || !units.size ? [] : rowsOf(file).filter(r => !units.has(r.unit));
  for (const r of gone) for (const f of [r.desk, r.phone]) if (f) rmSync(path.join(store.thumbs, path.basename(f)), { force: true });
  const keep = rowsOf(file).filter(r => !fresh.some(f => f.unit === r.unit) && !gone.some(g => g.unit === r.unit));
  const rows = [...keep, ...fresh].sort((a, b) => a.unit.localeCompare(b.unit));
  writeFileSync(file, writeCsv(rows, MANIFEST_COLS));
  // The marks, beside the manifest: this run's units replace their own
  // entries and every other unit's are kept, as the manifest's rows are.
  const cfile = path.join(store.thumbs, 'ui-unit-marks.json');
  const had = existsSync(cfile) ? JSON.parse(readFileSync(cfile, 'utf8')) : {};
  let all = { ...had };
  for (const [unit, taken] of Object.entries(boxes.get(store.name))) all[unit] = { ...had[unit], ...taken };
  for (const mark of marks.get(store.name)) all = mark(all);
  for (const r of gone) delete all[r.unit];
  writeFileSync(cfile, JSON.stringify(Object.fromEntries(Object.keys(all).sort().map(k => [k, all[k]]))) + '\n');
  const whole = fresh.filter(f => !failed.some(x => x === f.unit + ' desk' || x === f.unit + ' phone')).length;
  console.log(`${store.name}: ${whole} shot, ${rows.length} in ${path.relative(ESTATE, file)}${gone.length ? `; dropped ${gone.map(g => g.unit).join(', ')}` : ''}`);
}
if (failed.length) {
  console.log(`${failed.length} not taken: ${failed.join(', ')}`);
  process.exitCode = 1;
}
