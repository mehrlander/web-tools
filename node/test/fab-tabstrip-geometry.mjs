#!/usr/bin/env node
// The tab strip does not move, proved by measuring it in a real browser.
//
//   node node/test/fab-tabstrip-geometry.mjs
//
// This is the whole reason the strip is shaped the way it is, and it is not a
// claim jsdom can settle: it is about laid-out pixels at a phone width, and
// jsdom lays nothing out (every getBoundingClientRect there is zero). So it
// lives here rather than in node/test/fab-text.test.mjs, which owns the same
// component's behavior and keeps `npm test` browser-free.
//
// WHAT IS BEING PROVED. A tab strip is a spatial memory: the third icon is
// Traffic, always, and a reader who has used it twice reaches for a position
// rather than reading a row. That only holds if the positions are constant, so
// the icons must occupy identical coordinates in every tab state.
//
// It has been wrong once, which is why this exists. The first fix for fitting a
// fifth tab put the active tab's label INSIDE its button. That fits, and it
// reflows: the label grows in whichever button is selected and every icon to
// its right shifts. Measured at 390px before the fix, five tab states produced
// five distinct layouts and an icon travelled up to 49px between two of them,
// which is about 1.6 icon widths, far enough to put a different tab under the
// finger that just tapped. After the fix, one layout.
//
// The label now sits in a fixed-width slot at the left of the strip. The slot
// is sized to the longest label rather than to its content, so this check also
// fails if that width is made to fit the text: a slot that resizes is the same
// bug moved one element to the left.
//
// Served from the working tree over loopback, with every off-origin request
// resolved by the shared resolver, so it runs offline with no token. Exits
// nonzero on any failure. Not part of `npm test` (needs a browser).

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const PAGE = 'pages/shorter.html';
const WIDTH = 390;           // an iPhone's CSS width, where the strip is tightest
// The drawer's own strip: the floor panel has tabs of its own (2cf955d6b).
const STRIP = 'header [role="tab"][\\@click="setTab(t.key)"]';

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };

const server = http.createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const fp = path.join(repoRoot, p);
    if (!fp.startsWith(repoRoot)) { res.writeHead(403).end(); return; }
    const body = await readFile(fp);
    res.writeHead(200, { 'Content-Type': typeFor(fp) }).end(body);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end(String(e.message || e));
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await launchChromium({ args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 700 } });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    const r = resolveCdn(url, repoRoot, null);
    if (r.kind === 'continue') return route.continue();
    if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
    return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
  });
  await page.goto(`${origin}/${PAGE}`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => window.Alpine && [...document.querySelectorAll('[x-data]')]
      .some(e => (e.getAttribute('x-data') || '').startsWith('fab')),
    null, { timeout: 20000 });
  await page.click('[aria-label="Web-tools panel"]');
  await page.waitForTimeout(800);

  // The tabs come from the drawer itself, so a new one is measured from the day
  // it is added.
  const TABS = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[x-data]')]
      .find(e => (e.getAttribute('x-data') || '').startsWith('fab'));
    return window.Alpine.$data(el).TABS.map(t => t.key);
  });
  check(TABS.length >= 4 && ['render', 'inspect', 'traffic', 'text'].every(t => TABS.includes(t)),
    `the drawer names its tabs (${TABS.join(', ')})`);

  // Beside the coordinates, the room each state leaves: the strip has to still
  // FIT, since a stable layout that overflows has only traded one failure for a
  // quieter one. A tab's own controls stand at the right of the header only
  // while it is selected, so every state is measured rather than the last.
  const layouts = [], rooms = [];
  for (const tab of TABS) {
    await page.evaluate((t) => {
      const el = [...document.querySelectorAll('[x-data]')]
        .find(e => (e.getAttribute('x-data') || '').startsWith('fab'));
      window.Alpine.$data(el).setTab(t);
    }, tab);
    await page.waitForTimeout(250);
    const now = await page.evaluate((sel) => {
      const tabs = [...document.querySelectorAll(sel)], header = tabs[0].closest('header');
      const ctrl = [...header.querySelectorAll('.btn-square')]
        .filter(b => b.checkVisibility()).map(b => b.getBoundingClientRect().x);
      return { xs: tabs.map(b => Math.round(b.getBoundingClientRect().x)),
               lastRight: Math.round(tabs.at(-1).getBoundingClientRect().right),
               header: Math.round(header.getBoundingClientRect().right),
               firstControl: ctrl.length ? Math.round(Math.min(...ctrl)) : null };
    }, STRIP);
    layouts.push(now.xs);
    rooms.push({ tab, ...now });
  }

  check(layouts.every(l => l.length === TABS.length),
    `every tab state renders all ${TABS.length} tabs`);

  const distinct = new Set(layouts.map(l => l.join(','))).size;
  check(distinct === 1,
    `the icons hold one set of coordinates across all tab states (saw ${distinct})`);
  if (distinct !== 1) {
    TABS.forEach((t, i) => console.log(`        ${t.padEnd(9)} ${layouts[i].join(', ')}`));
    const base = layouts[0];
    const worst = Math.max(...layouts.map(l => Math.max(...l.map((x, i) => Math.abs(x - base[i])))));
    console.log(`        furthest travel: ${worst}px`);
  }

  const controlled = rooms.filter(r => r.firstControl != null);
  check(controlled.length > 0, 'some tab puts a control at the right, so the next claim has teeth');
  check(controlled.every(r => r.lastRight < r.firstControl),
    `the last tab clears the header controls (${controlled.map(r => `${r.tab}: tab ends ${r.lastRight}, controls start ${r.firstControl}`).join('; ')})`);
  check(rooms.every(r => r.lastRight <= r.header),
    `no tab is pushed past the drawer's right edge (${Math.max(...rooms.map(r => r.lastRight))} of ${rooms[0].header})`);
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
}

if (fails.length) { console.error(`\n${fails.length} failure(s)`); process.exit(1); }
console.log('\nall checks passed');
