#!/usr/bin/env node
// pages/session.html keeps its head and chrome on screen while its panes scroll.
//
//   node node/test/session-chrome-flow.mjs
//
// session-brief is boxed: its shell is the viewport's height below the page's
// header, and the pane under the tabs scrolls inside it, so the header and the
// tab row stay put. The page has had its scroll shape wrong before: on
// 2026-09-02 a record taller than the viewport was clipped with nothing to
// scroll, and at 390x844 under document scroll Raw laid 243 KB out as a single
// 40,528px block. What is asserted here is where a box LANDS after a pane is
// scrolled to its end, which jsdom and a class-level read cannot see.
//
// Phone width on purpose: the head is tallest there, and a pane squeezed to
// nothing is the failure a phone shows first.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).

import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const shots = path.join(root, 'node/.preview');
await mkdir(shots, { recursive: true });
const failures = [];
const errors = [];
let checks = 0;
const ok = (name, cond, detail = '') => {
  checks++;
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); failures.push(name); }
};

// A record carried IN the address, so this needs no token and no store: #gz= is
// the page's own fallback for a reader who has neither. Twelve exchanges is
// what makes the list of turns taller than its share of a phone, and the first
// reply what makes a card taller than its own; shorter ones would scroll
// nowhere and assert nothing.
const at = (m) => new Date(Date.UTC(2026, 8, 4, 13, m)).toISOString().replace(/\.\d+Z$/, 'Z');
const record = {
  schema: 4, short: 'ab12cd34', day: '2026-09-04',
  started: at(0), ended: at(134),
  agent_session: 'https://claude.ai/code/session_01SX',
  repos: [{ name: 'web-tools', branch: 'claude/scroll-1' }],
  opening_ask: 'the first ask', exchanges: 12, calls_total: 169, failures: 4,
  files_total: 0, files: {}, tokens: { output: 342268 },
  prompts: Array.from({ length: 12 }, (_, i) => ({ at: at(i * 10), text:
    `Ask ${i + 1}: a prompt long enough that its row wraps to more than one line on a phone.` })),
  replies: Array.from({ length: 12 }, (_, i) => ({ at: at(i * 10 + 5), text:
    `Reply ${i + 1}. Several sentences, so the card has a body to read. `.repeat(i ? 4 : 40) })),
  calls: [],
};
const gz = zlib.gzipSync(Buffer.from(JSON.stringify(record)))
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(target);
    res.writeHead(200, { 'content-type': typeFor(rel) });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

let browser, page;

// Where a box sits against the viewport, plus every element that scrolls. The
// second is what says which region a drag moves.
const geometry = () => page.evaluate(() => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
      w: Math.round(r.width), left: Math.round(r.left) };
  };
  const shown = (sel) => [...document.querySelectorAll(sel)].find(el => el.checkVisibility());
  const scrolling = [...document.querySelectorAll('*')]
    .filter(el => el.getBoundingClientRect().height > 0 && el.scrollHeight - el.clientHeight > 4 &&
      /auto|scroll/.test(getComputedStyle(el).overflowY));
  return {
    view: { h: innerHeight, w: innerWidth },
    doc: { h: document.documentElement.scrollHeight, y: Math.round(scrollY),
      w: document.documentElement.scrollWidth },
    title: box(document.querySelector('.sd-header')),
    tabs: box(shown('[role="tablist"][data-at="tabs"]')),
    find: box(shown('.sd-header input[type="search"], .sd-header input[aria-label="Find in conversation"]')),
    scrollers: scrolling.map(el => ({ cls: (el.className || '').toString().slice(0, 40), ...box(el),
      y: Math.round(el.scrollTop), max: el.scrollHeight - el.clientHeight })),
  };
});
// Scroll every scrolling region below the tab row to its end, as a reader would.
const toEnd = () => page.evaluate(() => {
  const tabs = document.querySelector('[role="tablist"][data-at="tabs"]').getBoundingClientRect();
  for (const el of document.querySelectorAll('*')) {
    if (el.scrollHeight - el.clientHeight > 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)
        && el.getBoundingClientRect().top >= tabs.bottom - 1) el.scrollTop = el.scrollHeight;
  }
});
// The regions on the reader's own screen: the next card waits off to the side.
const below = (g) => g.scrollers.filter(s => s.top >= g.tabs.bottom - 1 && s.left >= 0 && s.left < g.view.w);
const same = (a, b) => !!a && !!b && a.h > 0 && b.top >= 0 && Math.abs(a.top - b.top) <= 1 && Math.abs(a.h - b.h) <= 1;

try {
  browser = await launchChromium({ args: ['--no-sandbox', '--ignore-certificate-errors'],
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    // Synthetic payload only: a neighbouring private checkout must never be
    // used to satisfy an unrelated request made by this geometry harness.
    if (url.startsWith('https://api.github.com/')
        && !url.startsWith('https://api.github.com/repos/mehrlander/web-tools/')) {
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    }
    const r = resolveCdn(url, root, null);
    if (r.kind === 'continue') return route.abort();
    return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.kind === 'empty' ? '' : r.body });
  });
  await page.goto(`${origin}/pages/session.html#gz=${gz}`, { waitUntil: 'domcontentloaded' });
  // The page opens on the Overview; the turns are a tab away, a list over the
  // card of the turn picked in it (ccd11bba3).
  await page.locator('[data-at="turns"]').click({ timeout: 30000 });
  await page.locator('[data-turn-list] [data-turn="11"]').waitFor({ timeout: 30000 });
  await page.locator('[data-turn-strip]').getByText('Reply 1.').first().waitFor({ timeout: 30000 });
  // The header finishes after the first card, from reads and kits that arrive
  // later. Read nothing until the network is idle and the tab row has held its
  // place.
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => {
    const t = Math.round(document.querySelector('[role="tablist"][data-at="tabs"]').getBoundingClientRect().top);
    const still = window.__tabsTop === t;
    window.__tabsTop = t;
    return still;
  }, null, { polling: 500, timeout: 10000 });

  const top = await geometry();
  ok('the document does not scroll: the shell fits the viewport',
     top.doc.h <= top.view.h + 1, `doc ${top.doc.h} vs view ${top.view.h}`);
  ok('the phone page has no horizontal overflow', top.doc.w <= top.view.w + 1,
     `${top.doc.w} vs ${top.view.w}`);
  const panes = below(top);
  ok('the list and the card scroll, each in its own box, with a scroll to test',
     panes.length === 2 && panes.every(p => p.max > 200), JSON.stringify(top.scrollers));
  ok('each keeps a share of the screen', panes.length === 2 && panes.every(p => p.h >= top.view.h * 0.25),
     `${panes.map(p => p.h)} of ${top.view.h}`);
  ok('neither runs past the foot of the screen', panes.every(p => p.bottom <= top.view.h),
     `${panes.map(p => p.bottom)} of ${top.view.h}`);

  await toEnd();
  await page.waitForTimeout(400);
  const bottom = await geometry();
  ok('scrolled to the end, both moved and the tab row did not',
     below(bottom).length === 2 && below(bottom).every(p => p.y > 200) && same(top.tabs, bottom.tabs),
     `panes at ${below(bottom).map(p => p.y)}, tabs ${top.tabs?.top} then ${bottom.tabs?.top}`);
  ok('the header is still on screen, where it was', same(top.title, bottom.title), JSON.stringify(bottom.title));
  await page.screenshot({ path: path.join(shots, 'session-chrome-turns.png') });

  // Search, keeping enough hits that the results still have a real scroll. The
  // field is closed behind the search icon until it is asked for, and opens in
  // the header in place of the title.
  ok('the find field waits behind its icon', !bottom.find);
  await page.locator('.sd-header').getByRole('button', { name: 'Find in conversation', exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.matches('.sd-header input'));
  await page.keyboard.type('Reply');
  await page.waitForFunction(() => document.querySelector('[data-find-count]')?.textContent === '12 turns');
  await toEnd();
  await page.waitForTimeout(300);
  const searched = await geometry();
  ok('search results scroll in their own pane and the header and tabs stay put',
     searched.doc.h <= searched.view.h + 1 && same(top.tabs, searched.tabs) && same(top.title, searched.title)
       && searched.find?.h > 0 && searched.find.bottom <= searched.title.bottom && below(searched)[0]?.y > 0,
     JSON.stringify({ title: searched.title, tabs: searched.tabs, find: searched.find, scrollers: searched.scrollers }));
  await page.screenshot({ path: path.join(shots, 'session-chrome-search.png') });
  await page.locator('.sd-header').getByRole('button', { name: 'Close the search', exact: true }).click();
  await page.waitForFunction(() => !window.Alpine.$data(document.querySelector('[x-data^="sessionBrief"] > div')).findQuery);
  await page.waitForTimeout(300);
  const cleared = await geometry();
  ok('closing the search restores the title and the list',
     !cleared.find && same(top.title, cleared.title) && await page.locator('[data-turn-list]').isVisible()
       && await page.locator('[data-turn-list] [data-turn]').count() >= 12, JSON.stringify(cleared.title));

  // The Record tab is the record's tree and its schema, one explorer under two
  // views (8b159dd96).
  await page.locator('[data-at="tabs"] [data-at="record"]').click();
  for (const view of ['tree', 'schema']) {
    await page.locator(`[data-record-view="${view}"]`).click({ timeout: 5000 });
    if (view === 'tree') await page.locator('[x-ref="raw"] .json-explorer').waitFor();
    else await page.locator('[x-ref="raw"] table').first().waitFor();
    await page.waitForTimeout(400);
    const raw = await geometry();
    ok(`the record's ${view} is clamped instead of laid out as one long page`,
       raw.doc.h <= raw.view.h + 1, `doc ${raw.doc.h} (the regression: 40,528)`);
    ok(`and it leaves the header and the tab row where they were`,
       same(top.title, raw.title) && same(top.tabs, raw.tabs), JSON.stringify({ title: raw.title, tabs: raw.tabs }));
    if (view === 'schema') ok('the schema scrolls inside its own box, under the tabs',
       below(raw).length === 1, JSON.stringify(raw.scrollers));
    await page.screenshot({ path: path.join(shots, `session-chrome-${view}.png`) });
  }
  ok('no uncaught browser errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

console.log(`\n${checks} checks, ${failures.length} failures`);
if (failures.length) process.exitCode = 1;
