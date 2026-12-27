#!/usr/bin/env node
// A PDF read through `pdf.flow` inside a swipe-deck takeover, zoomed.
//
//   node node/test/pdf-deck-zoom.mjs            # the checks
//   SHOTS=<dir> node node/test/pdf-deck-zoom.mjs   # also save four PNGs there
//
// The flow is as wide as the element it is mounted in, and in a deck that
// element sits inside the slide's INNER wrapper, whose default classes are the
// reading measure `mx-auto max-w-2xl` (672px). A host that passes
// `slideScroll: false` but no `innerClass` therefore gets a 672px column
// centred in whatever the takeover is, and zoom cannot widen it: the zoomed
// page scrolls sideways inside that column while a fifth of the takeover sits
// empty on either side. That is what the budget-drs source deck showed on
// 2026-12-02 at a wide desktop window, and the cause was the host's options,
// not the flow.
//
// So the claims are about the contract between the two kits rather than
// about either alone:
//
//   1. with the default measure the column is 672px wide whatever the slide
//      is, before and after zoom (the reported symptom, held as a fact so a
//      change to the default is noticed here)
//   2. with `innerClass: 'max-w-none'` the column is the slide's full width,
//      at fit width and zoomed
//   3. zoom never narrows the column: the scroller's width is the same before
//      and after, and the page inside it grows by the zoom factor
//   4. the zoomed page's left edge is still reachable, so the margin
//      arithmetic in `layout()` has not regressed to an auto margin
//
// The window matches the report: 1600 by 1000, with the host geometry the
// budget-drs app sets (--deck-left 18rem, --deck-top 3rem, --deck-border 1px).
// The PDF is built here with pdf-lib at US Letter, the size of the Treasurer's
// monthly report. Exits nonzero on any failure. Not part of `npm test`.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { launch } from '../render/chromium.mjs';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';

const SHOTS = process.env.SHOTS || '';
const failures = [];
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ': ' + detail : ''}`); failures.push(name); }
};
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;

// Red down the left edge and blue down the right, so a screenshot shows at a
// glance which edge of the page is in view.
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
for (let i = 1; i <= 3; i++) {
  const pg = doc.addPage([612, 792]);
  pg.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: rgb(0.93, 0.95, 1) });
  pg.drawRectangle({ x: 0, y: 0, width: 12, height: 792, color: rgb(0.85, 0.2, 0.2) });
  pg.drawRectangle({ x: 600, y: 0, width: 12, height: 792, color: rgb(0.2, 0.5, 0.85) });
  for (let y = 760; y > 20; y -= 22) {
    pg.drawText(`p${i}  left margin text  ${'·'.repeat(20)}  middle of the line  ${'·'.repeat(20)}  right`, { x: 20, y, size: 11, font });
  }
}
const B64 = Buffer.from(await doc.save()).toString('base64');

const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
  try {
    const body = await readFile(path.join(root, rel));
    res.writeHead(200, { 'content-type': typeFor(rel) });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await launch({ args: ['--no-sandbox', '--ignore-certificate-errors'] });

// One fresh page per case, so the second deck does not stack on the first.
const run = async (innerClass) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log(`  [pageerror] ${e.message}`));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    const r = resolveCdn(url, root, null);
    if (r.kind === 'continue') return route.continue();
    if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
    return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
  });
  await page.goto(`${origin}/app/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.gh?.load, { timeout: 30000 });
  await page.evaluate(() => Promise.all([window.gh.load('kits/swipe-deck.js'), window.gh.load('kits/pdf.js')]));
  await page.waitForFunction(() => window.swipeDeck && window.pdf?.flow, { timeout: 30000 });

  // The host half, as budget-drs's app.html writes it at lg, and its source
  // deck's options with only `innerClass` varied.
  await page.evaluate(async ({ b64, innerClass }) => {
    const s = document.documentElement.style;
    s.setProperty('--deck-left', '18rem');
    s.setProperty('--deck-top', '3rem');
    s.setProperty('--deck-border', '1px');
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const look = await window.pdf.firstLook(bytes.buffer);
    window.__probe = {};
    window.swipeDeck.open({
      count: 2, start: 1, icon: 'ph-file-text', slideScroll: false,
      ...(innerClass ? { innerClass } : {}),
      title: 'June 30, 2026 · probe · PDF page 1',
      render: async (i, slide) => {
        slide.innerHTML = '<div class="relative h-full min-h-0"></div>';
        const mt = await window.pdf.flow(look, slide.firstElementChild, {});
        if (i === 1) window.__probe.flow = mt;
      },
    });
  }, { b64: B64, innerClass });
  await page.waitForFunction(() => window.__probe.flow && document.querySelector('.viewer-pdf-page'), { timeout: 30000 });
  await page.waitForTimeout(600);

  const measure = () => page.evaluate(() => {
    const f = window.__probe.flow, box = f.scroller;
    const w = (e) => Math.round(e.getBoundingClientRect().width);
    return {
      z: Math.round(f.zoom() * 1000) / 1000,
      slide: w(box.closest('.sd-slide')),
      pane: w(box),
      page: w(box.querySelector('.viewer-pdf-slot')),
      scrollLeft: Math.round(box.scrollLeft),
    };
  });
  const tag = innerClass ? 'max-w-none' : 'default';
  const before = await measure();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `pdf-deck-zoom-${tag}-before.png`) });

  // ctrl plus the wheel over the column's middle, the gesture the report used.
  const c = await page.evaluate(() => {
    const r = window.__probe.flow.scroller.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down('Control');
  for (let k = 0; k < 2; k++) { await page.mouse.wheel(0, -40); await page.waitForTimeout(120); }
  await page.keyboard.up('Control');
  await page.waitForTimeout(1000);
  const after = await measure();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `pdf-deck-zoom-${tag}-after.png`) });

  // Scroll fully left and ask where the page's left edge is against the pane's.
  const leftGap = await page.evaluate(() => {
    const box = window.__probe.flow.scroller;
    box.scrollLeft = 0;
    return Math.round(box.querySelector('.viewer-pdf-slot').getBoundingClientRect().left - box.getBoundingClientRect().left);
  });
  await page.close();
  console.log(`  ${tag.padEnd(10)} before ${JSON.stringify(before)}`);
  console.log(`  ${''.padEnd(10)} after  ${JSON.stringify(after)}  left gap at scrollLeft 0: ${leftGap}px`);
  return { before, after, leftGap };
};

try {
  const d = await run('');
  ok('default measure: the column is 672px before zoom', d.before.pane === 672, `pane ${d.before.pane}`);
  ok('default measure: and still 672px after', d.after.pane === 672 && d.after.slide > 1000,
     `pane ${d.after.pane} of a ${d.after.slide}px slide`);

  const w = await run('max-w-none');
  ok('max-w-none: the column is the slide before zoom', near(w.before.pane, w.before.slide),
     `pane ${w.before.pane}, slide ${w.before.slide}`);
  ok('max-w-none: and the slide after zoom', near(w.after.pane, w.after.slide),
     `pane ${w.after.pane}, slide ${w.after.slide}`);

  for (const [tag, r] of [['default', d], ['max-w-none', w]]) {
    ok(`${tag}: the wheel zoomed in`, r.after.z > 1.2, `z ${r.after.z}`);
    ok(`${tag}: zoom does not narrow the column`, r.after.pane === r.before.pane,
       `${r.before.pane} -> ${r.after.pane}`);
    ok(`${tag}: the page grows by the zoom`, near(r.after.page, r.before.page * r.after.z, 3),
       `${r.before.page} x ${r.after.z} vs ${r.after.page}`);
    ok(`${tag}: its left edge is reachable`, r.leftGap === 0, `left gap ${r.leftGap}px at scrollLeft 0`);
  }
} finally {
  await browser.close();
  server.close();
}

console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall passed');
process.exit(failures.length ? 1 : 0);
