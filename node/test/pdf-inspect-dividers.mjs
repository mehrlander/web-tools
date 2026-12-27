#!/usr/bin/env node
// Column dividers on the workbench's page stage.
//
//   node node/test/pdf-inspect-dividers.mjs
//
// `pages/pdf-inspect.html` lets the reader place, drag and delete vertical
// column dividers; every text item is filled with its column's hue and the
// table follows the same assignment, `pdf.stream.split`'s.
//
// Claims, on a phone with real touch input and then with a mouse:
//   1. turning the dividers on proposes some and the table follows them
//   2. a tight header row reads as three cells once dividers sit between them
//      (the header lumping the 2026-05 surface had)
//   3. a tap places a divider
//   4. dragging a handle moves it, and the table changes during the drag
//   5. dragging a handle off the page removes it
//   6. every item the overlay fills is filled with the hue of the column the
//      table puts it in
//   7. a long press still selects, and a mouse drag still selects at once
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const REPO = 'mehrlander/web-tools';
const FIXTURE = 'docs/fixtures/inspect-dividers.pdf';   // never on disk; intercepted below

const failures = [];
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); failures.push(name); }
};

// A small table whose header cells sit tight enough to merge into one run,
// above data rows set wide.
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const pg = doc.addPage([612, 792]);
pg.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: rgb(1, 1, 1) });
const HEAD = [['Agency', 72], ['FTE', 112], ['Amount', 135]];
for (const [s, x] of HEAD) pg.drawText(s, { x, y: 700, size: 12, font, color: rgb(0, 0, 0) });
const DATA = [['Health', '12', '4,500'], ['Revenue', '7', '880'], ['Parks', '31', '12,040']];
DATA.forEach((r, i) => r.forEach((s, k) => pg.drawText(s, { x: [72, 112, 135][k], y: 670 - i * 24, size: 12, font, color: rgb(0, 0, 0) })));
const BYTES = Buffer.from(await doc.save());

const vendored = {
  '/vendor/pdf.min.js': path.join(root, 'node_modules/pdfjs-dist/build/pdf.min.js'),
  '/vendor/pdf.worker.min.js': path.join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.js'),
};
const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  if (vendored[rel]) {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(readFileSync(vendored[rel]));
  }
  try {
    const body = await readFile(path.join(root, rel.replace(/^\/+/, '')));
    res.writeHead(200, { 'content-type': typeFor(rel) });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const kitSource = (await readFile(path.join(root, 'lib/kits/pdf.js'), 'utf8'))
  .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.min\.js/, `${origin}/vendor/pdf.min.js`)
  .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[\d.]+\/build\/pdf\.worker\.min\.js/, `${origin}/vendor/pdf.worker.min.js`);
const contentsJson = (buf) => JSON.stringify({
  content: buf.toString('base64'), encoding: 'base64',
  size: buf.length, sha: 'x'.repeat(40), html_url: 'https://example.invalid',
});

const browser = await launchChromium({ args: ['--no-sandbox', '--ignore-certificate-errors'] });
// A phone: fit-to-width is the case the task was filed from.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  const api = `https://api.github.com/repos/${REPO}/contents/`;
  const want = decodeURIComponent(url.split('?')[0]);
  if (want.startsWith(api + FIXTURE)) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: contentsJson(BYTES) });
  }
  if (url.startsWith(api + 'lib/kits/pdf.js')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: contentsJson(Buffer.from(kitSource)) });
  }
  const r = resolveCdn(url, root, null);
  if (r.kind === 'continue') return route.continue();
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});
page.on('pageerror', e => { console.log(`  [pageerror] ${e.message}`); failures.push('pageerror'); });

const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {
  type, touchPoints: pts.map(([x, y, id], i) => ({ x, y, id: id ?? i })),
});
const frame = () => page.waitForTimeout(40);

const state = () => page.evaluate(() => {
  const d = window.Alpine.$data(document.querySelector('[x-data]'));
  const r = document.getElementById('stage').getBoundingClientRect();
  return { splits: [...d.splits], matrix: JSON.parse(JSON.stringify(d.matrix)), sel: d.sel.length,
           left: r.left, top: r.top, w: r.width, h: r.height };
});
// The screen x of a PDF x, through the page's own projection.
const screenX = (x) => page.evaluate(x => S.v.point(x, 0).x + document.getElementById('stage').getBoundingClientRect().left, x);
const screenY = (y) => page.evaluate(y => S.v.point(0, y).y + document.getElementById('stage').getBoundingClientRect().top, y);
const setSplits = (xs) => page.evaluate(xs => {
  const d = window.Alpine.$data(document.querySelector('[x-data]'));
  d.splits = xs; d.refreshSplit();
}, xs);

try {
  await page.goto(`${origin}/pages/pdf-inspect.html#gh=${REPO}@main:${FIXTURE}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.Alpine && document.getElementById('page')?.width > 0 && typeof S !== 'undefined' && S.projected.length,
                             null, { timeout: 30000 });
  await page.waitForTimeout(500);

  console.log('turning the dividers on:');
  await page.evaluate(() => window.Alpine.$data(document.querySelector('[x-data]')).toggleSplit());
  await frame();
  let s = await state();
  ok('proposes dividers', s.splits.length >= 2, JSON.stringify(s.splits));
  ok('the table has a column per divider', s.matrix.every(r => r.length === s.splits.length), JSON.stringify(s.matrix));

  console.log('a tight header row:');
  await setSplits([70, 110, 133]); await frame();
  s = await state();
  ok('reads as three cells', JSON.stringify(s.matrix[0]) === JSON.stringify(['Agency', 'FTE', 'Amount']), JSON.stringify(s.matrix[0]));

  // SHOT=<path> saves the phone view at this point, for a reviewer.
  if (process.env.SHOT) {
    await page.evaluate(() => { window.Alpine.$data(document.querySelector('[x-data]')).scaleMode = '2'; });
    await page.evaluate(() => window.Alpine.$data(document.querySelector('[x-data]')).redraw());
    await page.waitForTimeout(600);
    await page.screenshot({ path: process.env.SHOT });
    await page.evaluate(() => { const d = window.Alpine.$data(document.querySelector('[x-data]')); d.scaleMode = 'fit'; return d.redraw(); });
    await page.waitForTimeout(600);
  }
  console.log('the overlay and the table:');
  const agree = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data]'));
    const rows = window.pdf.stream.split(S.items, d.splits);
    const fills = [...document.querySelectorAll('#ov rect')].filter(r => /55$/.test(r.getAttribute('fill') || ''));
    const bad = [];
    for (const row of rows) row.parts.forEach((col, k) => col.forEach(c => c.items.forEach(it => {
      const p = S.projected.find(q => q.source === it);
      const hit = fills.find(f => Math.abs(+f.getAttribute('x') - p.left) < 0.5 && Math.abs(+f.getAttribute('y') - p.top) < 0.5);
      if (!hit || hit.getAttribute('stroke') !== COLUMN_HUES[k % COLUMN_HUES.length]) bad.push(it.str);
    })));
    return { bad, n: fills.length };
  });
  ok('every filled item wears its table column\'s hue', agree.n > 0 && !agree.bad.length, JSON.stringify(agree));

  console.log('a tap:');
  const tx = await screenX(400), ty = await screenY(500);
  await touch('touchStart', [[tx, ty]]); await frame();
  await touch('touchEnd', []); await page.waitForTimeout(100);
  s = await state();
  ok('places a divider where it landed', s.splits.length === 4 && Math.abs(s.splits[3] - 400) < 2, JSON.stringify(s.splits));

  console.log('dragging a handle:');
  const hx = await screenX(133);
  await touch('touchStart', [[hx, ty]]); await frame();
  const before = (await state()).matrix[0];
  const to = await screenX(150);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [[hx + (to - hx) * i / 6, ty]]); await frame(); }
  const mid = await state();
  ok('moves the divider during the drag', mid.splits.some(x => Math.abs(x - 150) < 2), JSON.stringify(mid.splits));
  ok('the table follows during the drag', JSON.stringify(mid.matrix[0]) !== JSON.stringify(before), JSON.stringify(mid.matrix[0]));
  await touch('touchEnd', []); await frame();
  ok('a drag selects nothing', (await state()).sel === 0);

  console.log('dragging a handle off the page:');
  const ox = await screenX(400);
  s = await state();
  await touch('touchStart', [[ox, ty]]); await frame();
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [[ox + (s.left + s.w + 30 - ox) * i / 6, ty]]); await frame(); }
  await touch('touchEnd', []); await frame();
  s = await state();
  ok('removes it', s.splits.length === 3 && !s.splits.some(x => Math.abs(x - 400) < 2), JSON.stringify(s.splits));

  console.log('selection with the dividers on:');
  await touch('touchStart', [[s.left + 4, s.top + 4]]);
  await page.waitForTimeout(550);
  await touch('touchMove', [[s.left + s.w * 0.6, s.top + s.h * 0.4]]); await frame();
  await touch('touchEnd', []); await frame();
  ok('a long press then a drag selects', (await state()).sel > 0);
  // The long press opened the controls over the page on a phone; close them.
  await page.evaluate(() => { const d = window.Alpine.$data(document.querySelector('[x-data]')); d.clearSel(); d.panel = false; });
  await page.waitForTimeout(300);
  await page.mouse.move(s.left + 4, s.top + 4); await page.mouse.down();
  await page.mouse.move(s.left + s.w * 0.6, s.top + s.h * 0.4, { steps: 5 }); await page.mouse.up(); await frame();
  const ms = await page.evaluate(() => { const d = window.Alpine.$data(document.querySelector('[x-data]')); return { sel: d.sel.length, info: d.selInfo, drag: d.drag, pts: G.pts.size, spent: G.spent, press: !!G.press, divider: G.divider }; });
  ok('a mouse drag selects at once', ms.sel > 0, JSON.stringify(ms));
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
