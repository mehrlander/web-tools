#!/usr/bin/env node
// A link dropped on the FAB's Go ear opens in the app, even over a page
// that keeps its own drops (the inquiry app-link-drop-jur75f in web-tools-private, question
// 6 (A)).
//
//   node node/test/fab-link-drop.mjs [--shot <png>]
//
// The app is served under /web-tools/ as deployed. It opens a page as an app
// view, and that page's body is marked `data-own-drop`, so the page keeps
// every link drop on itself. A real DataTransfer carrying an app address is
// then dispatched as dragover over the page, and as dragenter, dragover and
// drop on the FAB's launcher, which the browser reports as the element at
// that point, above the frame. fab-link-drop.test.mjs and shell-intake.test.mjs
// hold the parts in jsdom; this check holds them together in a browser.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).
// --shot <png> saves the lit FAB over the page, mid-drag.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const failures = [];
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); failures.push(name); }
};

const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/(web-tools\/)?/, '').replace(/\/$/, '/index.html');
  try {
    const body = await readFile(path.join(root, rel));
    res.writeHead(200, { 'content-type': typeFor(rel) });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await launchChromium({ args: ['--no-sandbox', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  const r = resolveCdn(url, root, null);
  if (r.kind === 'continue') return route.continue();
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});
page.on('pageerror', e => console.log(`  [pageerror] ${e.message}`));

const shotAt = process.argv.indexOf('--shot');
const shotPath = shotAt > 0 ? process.argv[shotAt + 1] : '';
const depth = (f) => { let n = 0; for (let p = f.parentFrame(); p; p = p.parentFrame()) n++; return n; };
const target = `${origin}/web-tools/app/?view=sessions`;

try {
  await page.goto(`${origin}/web-tools/app/?app=mehrlander/web-tools:pages/turn.html#id=01abcdef`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app && window.__app._booted, { timeout: 30000 });
  await page.waitForTimeout(3500);

  console.log('a framed page that keeps its drops:');
  const frames = page.frames().filter(f => f !== page.mainFrame() && (f.url().startsWith(origin) || f.url().startsWith('blob:' + origin)));
  const deepest = frames.sort((a, b) => depth(b) - depth(a))[0];
  ok('the app view hosts a same-origin frame', !!deepest, page.frames().map(f => f.url()).join(' | '));
  if (!deepest) throw new Error('no frame to drag over');
  const kept = await deepest.evaluate((url) => {
    document.body.setAttribute('data-own-drop', '');
    const dt = new DataTransfer();
    dt.setData('text/uri-list', url);
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
    document.body.dispatchEvent(over);
    return over.defaultPrevented;
  }, target);
  ok('the page keeps the drag: the app does not take it', kept === false);
  await page.waitForTimeout(150);
  const lit = await page.evaluate(() => document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || '');
  ok('the FAB lights while the link is over the page', lit === 'lit', lit);
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }

  console.log('the drop on the FAB:');
  const hit = await page.evaluate(() => {
    const l = document.querySelector('[data-link-drop]');
    if (!l) return { found: false };
    const r = l.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { found: true, on: !!at && (at === l || l.contains(at)) };
  });
  ok('the launcher is the element at its own centre, above the frame', hit.found && hit.on, JSON.stringify(hit));
  const res = await page.evaluate((url) => {
    const l = document.querySelector('[data-link-drop]');
    const dt = new DataTransfer();
    dt.setData('text/uri-list', url);
    dt.setData('text/plain', url);
    const fire = (type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }); l.dispatchEvent(e); return e.defaultPrevented; };
    fire('dragenter');
    const accepted = fire('dragover');
    return { accepted, before: history.length };
  }, target);
  await page.waitForTimeout(100);
  const over = await page.evaluate(() => document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || '');
  ok('the launcher marks the pointer over it', over === 'over', over);
  ok('the app accepts the drag over the FAB', res.accepted === true);
  // The ears are up now; the drop lands on Go, the element at its
  // own centre above the frame, as a pointer there would hit it. (The disc
  // itself opens the reception card: app-link-drop.mjs.)
  const ear = await page.evaluate((url) => {
    const g = document.querySelector('[data-fab-drop-wheel] [data-fab-drop="go"]');
    if (!g) return { found: false };
    const r = g.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const dt = new DataTransfer();
    dt.setData('text/uri-list', url);
    g.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    g.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return { found: true, on: !!at && (at === g || g.contains(at)) };
  }, target);
  ok('the Go ear is the element at its own centre, above the frame', ear.found && ear.on, JSON.stringify(ear));
  await page.waitForFunction(() => window.__app.view === 'sessions', { timeout: 10000 }).catch(() => {});
  const s = await page.evaluate(() => ({ view: window.__app.view, len: history.length,
    cue: document.querySelector('[role="button"][data-link-drop]') ? 'still lit' : 'cleared' }));
  ok('the app opens the address the link names', s.view === 'sessions', JSON.stringify(s));
  ok('history grows by one entry', s.len === res.before + 1, `${res.before} -> ${s.len}`);
  ok('the FAB goes back to rest', s.cue === 'cleared', s.cue);

  // The open floor panel is a target too, and it is Stage (6654b7ca6): lit
  // during the drag, and a drop on the element at a point inside it stages the
  // link there, even a Web Tools one.
  console.log('the drop on the open floor panel:');
  await page.evaluate(() => Alpine.$data(document.querySelector('[data-fab-wrap]')).openFloor('new'));
  await page.waitForTimeout(400);
  const floor = await page.evaluate((url) => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', url);
    dt.setData('text/plain', url);
    const fire = (el, type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(e); return e.defaultPrevented; };
    fire(document.body, 'dragenter');
    fire(document.body, 'dragover');
    return new Promise(res => setTimeout(() => {
      const panel = document.querySelector('[data-fab-bottom]');
      const r = panel.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + 40, r.top + r.height / 2);
      const inside = !!at && panel.contains(at);
      const lit = panel.getAttribute('data-fab-drop');
      fire(at, 'dragover');
      const taken = fire(at, 'drop');
      res({ inside, lit, taken });
    }, 150));
  }, `${origin}/web-tools/app/?view=lists`);
  ok('the panel is the element at a point inside it, lit as a target', floor.inside && floor.lit === 'stage', JSON.stringify(floor));
  ok('the app takes the drop there', floor.taken === true, JSON.stringify(floor));
  const bench = () => page.evaluate(() => ({ staged: (Alpine.store('browser')?.stage || []).length, view: window.__app.view,
    bottom: Alpine.$data(document.querySelector('[data-fab-wrap]')).bottom }));
  await page.waitForFunction(() => (Alpine.store('browser')?.stage || []).length > 0
    && Alpine.$data(document.querySelector('[data-fab-wrap]')).bottom === 'stage', null, { timeout: 10000 }).catch(() => {});
  const b = await bench();
  ok('the link is staged on the panel\'s Stage page, and the view stays',
    b.staged === 1 && b.bottom === 'stage' && b.view === 'sessions', JSON.stringify(b));
} catch (e) {
  failures.push(String(e?.message || e));
  console.log(`  FAIL  ${e?.message || e}`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall ok');
