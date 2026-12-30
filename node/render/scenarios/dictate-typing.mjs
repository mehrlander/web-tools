// How long a typed letter takes to reach the screen in pages/dictate.html's
// Rendered view, for comparing two trees or a long file with a short one.
//
//   node node/render/scenarios/dictate-typing.mjs [file ...]
//   ROOT=<other checkout> node node/render/scenarios/dictate-typing.mjs docs/loader.md
//   RATES=4 KEYS=12 AT=middle node node/render/scenarios/dictate-typing.mjs docs/APP.md
//   WHERE=1 ...         what the keys spent their time on, from Chromium's profile
//   EDITED=1 ...        a file already much changed: a word put into every third block first
//   FACE=rendered-after ...   the text with no change marked, which is one drawing
//   ENGINE=webkit ...   Safari's engine, at the machine's own speed only
//   CHECK=300 SEED=7 ...   no times: that many random edits, each compared with a full drawing
//
// Each file (default: docs/loader.md and docs/APP.md) opens at phone size from
// this checkout, and real key presses type letters into a paragraph in the
// middle and at the end of the text, at the machine's own speed and with the
// processor slowed four times. The time runs from the key event to the frame
// that shows the letter; a frame without it fails the run. The first key is
// printed apart: it turns the block into a card, which the others do not.
//
// CHECK types, deletes, pastes, joins, splits, taps, undoes and redoes with real
// keys, and after each edit draws the text again from nothing beside the page's own
// drawing: the same words at the same offsets, each block and the caret at the
// same place, each card on the same reading. Every tenth edit the page itself is
// drawn again whole, which has to leave its marks, badges and outline as they were.
// node/test/md-surface.test.mjs holds the drawing alone, without a browser.
// A browser harness: not part of npm test.
import { readdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { launch } from '../chromium.mjs';
import { serveRepo, guardAndRecord, newContext, numberOf, visit } from '../net-harness.mjs';
import { repoRoot } from '../../repo-root.mjs';

const root = process.env.ROOT || repoRoot;
const files = process.argv.slice(2).length ? process.argv.slice(2) : ['docs/loader.md', 'docs/APP.md'];
const KEYS = numberOf('KEYS', process.env.KEYS || 12, 2);
const safari = process.env.ENGINE === 'webkit', kept = process.env.PLAYWRIGHT_BROWSERS_PATH;
const rates = safari ? [1] : (process.env.RATES || '1,4').split(',').map(Number);
// The image's WebKit is newer than the pinned client looks for, as its Chromium is.
const webkitAt = () => { const d = kept && readdirSync(kept).find((n) => /^webkit-\d/.test(n)); return d ? { executablePath: `${kept}/${d}/pw_run.sh` } : {}; };
const places = (process.env.AT || 'middle,end').split(',');
const srv = await serveRepo(root), browser = safari ? await webkit.launch(webkitAt()) : await launch();
const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const page$ = 'Alpine.$data(document.querySelector(\'[x-data="dictate"]\'))';

// Self time by function, and the browser's own work, over a run of keys.
const profiled = async (cdp, work) => {
  const ms = new Map(), add = (k, v) => ms.set(k, (ms.get(k) || 0) + v), events = [];
  const on = (e) => events.push(...e.value);
  cdp.on('Tracing.dataCollected', on);
  await cdp.send('Profiler.enable');
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline' });
  await cdp.send('Profiler.start');
  await work();
  const { profile } = await cdp.send('Profiler.stop');
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end'); await done;
  cdp.off('Tracing.dataCollected', on);
  const node = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => { const f = node.get(id).callFrame; if (!/^\((idle|program|root)\)$/.test(f.functionName)) add('js ' + (f.functionName || '(unnamed)') + ' :' + f.lineNumber, profile.timeDeltas[i] / 1000); });
  for (const e of events) if (e.ph === 'X' && /^(Layout|UpdateLayoutTree|ParseHTML|Paint|PrePaint|Layerize|HitTest|Commit)$/.test(e.name)) add('browser ' + e.name, e.dur / 1000);
  return [...ms].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([k, v]) => '    ' + v.toFixed(1).padStart(8) + '  ' + k).join('\n');
};

async function open(file) {
  const ctx = await newContext(browser, { token: 'test-token', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('  [pageerror] ' + e.message));
  await guardAndRecord(page, { origin: srv.origin, root, reqs: [] });
  await visit(page, `${srv.origin}/pages/dictate.html?file=mehrlander/web-tools:${file}`, { waitUntil: 'load' });
  await page.waitForFunction(`window.Alpine && ${page$}.rendered && document.querySelector('[data-md-block]')`, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  if (process.env.EDITED) await page.evaluate((x) => {
    const p = eval(x), us = p.unitsNow();
    let t = p.text;
    for (let k = us.length - 1; k > 0; k -= 3) { const at = t.indexOf(' ', us[k].n[0] + 4); if (at > 0 && at < us[k].n[1]) t = t.slice(0, at) + ' extra' + t.slice(at); }
    p.d.text = t; p.d.caretAt(0); p.paint();
  }, page$);
  if (process.env.FACE) await page.evaluate(([x, f]) => eval(x).setFace(f), [page$, process.env.FACE]);
  await page.waitForTimeout(500);
  return { ctx, page };
}

async function one(file, rate, at) {
  const { ctx, page } = await open(file);
  const cdp = safari ? null : await ctx.newCDPSession(page);
  await cdp?.send('Emulation.setCPUThrottlingRate', { rate });
  const shape = await page.evaluate(([x, at]) => {
    const p = eval(x), md = p.$refs.md, t = p.text;
    // The end of the first word at or past the place, in a plain paragraph.
    const ps = [...md.querySelectorAll('p')].filter((n) => !n.closest('li, blockquote') && n.querySelector('[data-src]'));
    const from = at === 'end' ? Infinity : t.length / 2;
    const el = ps.find((n) => +n.querySelector('[data-src]').dataset.src >= from) || ps.at(-1);
    const runs = [...el.querySelectorAll('[data-src]')], r = at === 'end' ? runs.at(-1) : runs[0];
    const i = +r.dataset.src + (at === 'end' ? r.textContent.trimEnd().length : /^\S*/.exec(r.textContent)[0].length);
    p.startTyping(i); p.revealCaret();
    window.__keys = [];
    let t0 = 0, want = 0;
    addEventListener('keydown', (e) => { t0 = e.timeStamp; }, true);
    p.$refs.sink.addEventListener('input', () => requestAnimationFrame(() => {
      const c = new MessageChannel(), start = t0, r = p.d.range.start, q = window.MdSurface._pointAt(md, r - 1);
      const seen = p.text[r - 1] === q.node.data[q.offset];
      c.port1.onmessage = () => window.__keys.push({ ms: performance.now() - start, seen });
      c.port2.postMessage(0);
    }));
    return { chars: t.length, blocks: md.querySelectorAll('[data-md-unit]').length, cards: p.changesCount };
  }, [page$, at]);
  await page.waitForTimeout(400 * rate);
  const press = async (n) => {
    for (let k = 0; k < n; k++) {
      const had = await page.evaluate(() => window.__keys.length);
      await page.keyboard.press('abcdefghijklmnop'[k % 16]);
      await page.waitForFunction((h) => window.__keys.length > h, had, { timeout: 60000 });
      await page.waitForTimeout(250);
    }
  };
  let where = '';
  await press(1);
  if (process.env.WHERE && cdp) where = await profiled(cdp, () => press(KEYS - 1)); else await press(KEYS - 1);
  const keys = await page.evaluate(() => window.__keys);
  if (keys.some((k) => !k.seen)) throw new Error('a frame was painted without its letter');
  const ms = keys.map((k) => Math.round(k.ms)), rest = ms.slice(1);
  console.log(`${file.padEnd(18)} ${String(shape.chars).padStart(6)} chars ${String(shape.blocks).padStart(4)} blocks ${String(shape.cards).padStart(3)} changed  ${rate}x  ${at.padEnd(6)}`
    + `  first ${String(ms[0]).padStart(4)}  middle ${String(mid(rest)).padStart(4)}  most ${String(Math.max(...rest)).padStart(4)} ms`);
  if (where) console.log(where);
  await ctx.close();
}

// In the page: what is on screen against a second host drawn from nothing at the
// same width. Returns the first difference in words, or ''.
const compare = ([x, whole]) => {
  const p = eval(x), md = p.$refs.md, S = window.MdSurface, text = p.text, r = p.d.range || { start: text.length, end: text.length };
  const holder = md.parentNode.appendChild(document.createElement('div')), clean = holder.appendChild(document.createElement('div'));
  const box = md.getBoundingClientRect(), view = p.$refs.view, top = view.scrollTop;
  holder.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${box.width}px`;
  clean.className = md.className;
  Object.assign(clean, { __readings: { ...md.__readings }, __mdText: text });
  const seen = (host) => {
    const at = host.getBoundingClientRect(), near = (q) => [q.left - at.left, q.top - at.top, q.height ?? 0].map((v) => Math.round(v));
    return [...host.querySelectorAll('[data-md-unit]')].map((el) => ({ unit: el.dataset.mdUnit, card: el.dataset.mdCard, box: near(el.getBoundingClientRect()),
      words: [...el.querySelectorAll('[data-src]')].map((n) => n.dataset.src + ' ' + n.textContent), reading: [...el.querySelectorAll('[data-md-reading]:not([data-md-off])')].map((n) => n.dataset.mdReading),
      track: [...el.querySelectorAll('[data-md-track]')].map((n) => Math.round(n.scrollLeft / n.clientWidth)) }))
      .concat({ caret: [r.start, r.end, 0, text.length].map((i) => { const c = S.rectAt(host, i); return c && c.height ? near(c) : 'no box'; }) });
  };
  const word = (a, b) => { const n = a.findIndex((v, i) => JSON.stringify(v) !== JSON.stringify(b[i])); return n < 0 && a.length === b.length ? '' : JSON.stringify([a[n], b[n]]).slice(0, 700); };
  try {
    S.paint(clean, { text, base: p.fileBase, track: p.showMarks, blocks: true, raw: p.rawCards && p.showMarks, cardActions: p.CARD_ACTIONS, overlay: holder, range: p.d.range });
    const off = word(seen(md), seen(clean));
    if (off) return 'drawn ' + off;
  } finally { holder.remove(); view.scrollTop = top; }
  const drawn = document.querySelector('[data-md-surface="caret"]'), c = S.rectAt(md, r.start);
  if (drawn && r.start === r.end && (Math.abs(drawn.getBoundingClientRect().top - c.top) > 1 || Math.abs(drawn.getBoundingClientRect().left + 1.5 - c.left) > 2)) return 'the caret drawn beside its place';
  if (!whole) return '';
  // A block once outlined keeps two classes that show nothing (markBlock).
  const idle = ['transition-none', 'relative', 'rounded-[3px]'];
  const marks = () => [...md.querySelectorAll('*')].map((n) => [n.tagName, ...[...n.attributes].map((a) => a.name + (a.name === 'class' ? [...n.classList].filter((c) => !idle.includes(c)).sort().join(' ') : '=' + a.value)).filter((v) => v !== 'class').sort(), n.firstElementChild ? '' : n.textContent]);
  const had = marks();
  md.__drawn = null; md.__mdKey = null; p.paint();
  const off = word(had, marks());
  return off && 'the page drawn again ' + off;
};

async function check(file, edits) {
  const { ctx, page } = await open(file);
  let seed = +(process.env.SEED || 7);
  const rand = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor(seed / 2 ** 32 * n); }, pick = (a) => a[rand(a.length)];
  const key = (k) => page.keyboard.press(k), text = (t) => page.keyboard.insertText(t);
  const place = () => page.evaluate(([x, n]) => { const p = eval(x); p.startTyping(Math.floor(n * (p.text.length + 1))); p.revealCaret(); }, [page$, rand(1e6) / 1e6]);
  const does = { letter: () => key(pick([...'abcdefgh', 'Space', 'Space'])), word: () => text(pick(['new ', 'words here', ' and'])), back: () => key('Backspace'), forward: () => key('Delete'), enter: () => key('Enter'),
    paste: () => text(pick(['One.\n\nTwo.\n\n- a\n- b\n', '\n```\ncode\n', '\n| a | b |\n|---|---|\n| 1 | 2 |\n', '# ', '**', '`', '\n\n', '- '])), place,
    over: async () => { await page.keyboard.down('Shift'); for (let n = rand(12); n >= 0; n--) await key(pick(['ArrowRight', 'ArrowRight', 'ArrowDown'])); await page.keyboard.up('Shift'); await key(pick(['Backspace', 'x'])); },
    walk: () => key(pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])), undo: () => key('Control+z'), redo: () => key('Control+y'),
    note: () => page.evaluate(([x, n]) => { const p = eval(x), us = p.unitsNow(), u = us[Math.floor(n * us.length)]; p.notes = [...p.notes.slice(-5), window.DictateRecord.make(u, p.fileBase, p.text, 'a note')]; p.paint(); }, [page$, rand(1e6) / 1e6]),
    reading: () => page.evaluate(([x, n]) => { const p = eval(x), md = p.$refs.md, c = window.MdSurface.cards(md).length; if (!c) return; const i = Math.floor(n * c), m = window.MdSurface.cardModes(md, i); p.setCardReading(i, m[Math.floor(n * 997) % m.length]); }, [page$, rand(1e6) / 1e6]),
    confirm: () => page.evaluate((x) => { const p = eval(x); if (window.MdSurface.cards(p.$refs.md).length) p.toggleConfirm(0); }, page$) };
  const odds = Object.entries({ letter: 14, word: 3, back: 6, forward: 3, enter: 3, paste: 3, place: 5, over: 2, walk: 6, undo: 4, redo: 2, note: 1, reading: 3, confirm: 1 }).flatMap(([k, n]) => Array(n).fill(k));
  await place();
  for (let n = 1; n <= edits; n++) {
    const what = pick(odds);
    if (!await page.evaluate((x) => eval(x).typing, page$)) await place();
    await does[what]();
    await page.waitForTimeout(60);
    const off = await page.evaluate(compare, [page$, n % 10 === 0]);
    if (off) throw new Error(`${file}, edit ${n}, ${what}: ${off}`);
  }
  console.log(`${file}: ${edits} edits, each as a drawing from nothing gives it`);
  await ctx.close();
}
if (process.env.CHECK) for (const file of files) await check(file, numberOf('CHECK', process.env.CHECK, 1));
else for (const file of files) for (const rate of rates) for (const at of places) await one(file, rate, at);
await browser.close(); srv.close();
