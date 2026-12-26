#!/usr/bin/env node
// A full app frames edge to edge at its short app address (prototype).
//
//   node node/test/app-full-app.mjs [--shot <png>]
//
// The rule under test is the prototype for question 1 (B) and question 2 of
// inquiries/full-app-address-q2zvuy.md: an app view that is a full app
// stays at ?app= instead of leaving for its toss-render address, with the Web
// Tools header and sidebar hidden and its fab kept, and its own route rides the app
// address's fragment both ways. budget-drs is private and this browser has no
// token, so node/test/fixtures/full-app.html stands in for it, and the
// full-app flag (fullAppKeys, filled by a token-gated estate crawl) and the
// declared slug (appViews) are stubbed. What is exercised is everything after
// the flag: the framing, the arrival and the route write coming back out.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).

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

const HUB = 'mehrlander/web-tools', FIX = 'node/test/fixtures/full-app.html';
// Open an address the way a tap does: push it and route, after the stubs.
const open = (href, stub) => page.evaluate(([href, stub, HUB, FIX]) => {
  const s = window.__appData;
  s.fullAppKeys = stub ? [HUB + ':' + FIX] : [];
  s.appViews = stub ? [{ repo: HUB, ref: '', path: FIX, slug: 'fixture', query: '', label: 'Fixture',
    icon: 'ph-app-window', key: HUB + ':' + FIX, fullApp: true }] : [];
  history.pushState(null, '', href);
  s.restoreFromUrl();
}, [href, stub, HUB, FIX]);
const inner = () => page.frames().find(f => f.url().startsWith('blob:'));
const waitInner = async (view) => {
  for (let i = 0; i < 60; i++) {
    const f = inner();
    const v = f && await f.evaluate(() => document.getElementById('view')?.textContent + '/' + document.getElementById('tab')?.textContent).catch(() => '');
    if (v && (!view || v === view)) return v;
    await page.waitForTimeout(250);
  }
  return '';
};
const chrome = () => page.evaluate(() => {
  const vis = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).display !== 'none';
  const fr = document.querySelector('main iframe');
  const r = fr ? fr.getBoundingClientRect() : null;
  const foot = document.querySelector('[data-fab-standing-footer]')?.getBoundingClientRect();
  return { footer: foot ? Math.round(innerHeight - foot.top) : 0, header: vis(document.querySelector('header')), aside: vis(document.querySelector('aside')),
    fab: [...document.querySelectorAll('[x-data="fab()"]')].some(vis),
    frame: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    path: location.pathname + location.search + location.hash, framed: window.__appData.fullAppFramed };
});
// The same once it is as wanted, or as it stands after 10 s for the check to fail on.
const chromeWhen = async (want) => {
  for (let i = 0; i < 100; i++) { const c = await chrome(); if (want(c)) return c; await page.waitForTimeout(100); }
  return chrome();
};
const pathEnds = async (end) => (await chromeWhen(c => c.path.endsWith(end))).path.endsWith(end);
const entries = () => page.evaluate(() => history.length);

try {
  await page.goto(`${origin}/web-tools/app/?view=map`, { waitUntil: 'domcontentloaded' });
  // The shell is the body's Alpine component; nothing in the app names it on
  // window, so the check does.
  await page.waitForFunction(() => {
    const d = window.Alpine && document.body._x_dataStack && window.Alpine.$data(document.body);
    if (d) window.__appData = d;
    return !!(d && d._booted);
  }, { timeout: 30000 });
  await page.waitForTimeout(800);

  console.log('an app view that is not a full app:');
  await open(`/web-tools/app/?app=${HUB}:${FIX}#view=a&tab=t1`, false);
  await waitInner('a/t1');
  let c = await chromeWhen(c => c.header && !c.framed);
  ok('keeps the Web Tools header', c.header && !c.framed, JSON.stringify(c));
  await inner().evaluate(() => go('b', 't2', true));
  ok('its push reaches the app address too', await pathEnds('#view=b&tab=t2'));
  await page.goBack();
  ok('and Back reloads it at the route before', await waitInner('a/t1') === 'a/t1');

  console.log('a full app by its slug:');
  await open('/web-tools/app/?app=fixture#view=a&tab=t1', true);
  ok('the page arrives at the route in the fragment', await waitInner('a/t1') === 'a/t1');
  c = await chromeWhen(c => c.framed && !c.header && !c.aside && c.fab && c.footer > 0 && c.frame?.[3] === 800 - c.footer);
  ok('the address stays at ?app=<slug>', c.path === '/web-tools/app/?app=fixture#view=a&tab=t1', c.path);
  ok('the header and sidebar are hidden and the fab is kept', c.framed && !c.header && !c.aside && c.fab, JSON.stringify(c));
  // The floor panel's header stands along the foot of the window (7ddb6e3f7),
  // so the frame's bottom edge is that header's top.
  ok('the frame fills the window down to the standing footer', c.footer > 0 && c.footer < 40
    && JSON.stringify(c.frame) === JSON.stringify([0, 0, 1280, 800 - c.footer]), JSON.stringify([c.frame, c.footer]));
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }

  console.log('the full app changes its own route:');
  await inner().evaluate(() => go('b', 't2'));
  c = await chromeWhen(c => c.path.endsWith('#view=b&tab=t2'));
  ok('the write reaches the app address\'s fragment', c.path === '/web-tools/app/?app=fixture#view=b&tab=t2', c.path);

  console.log('Back walks the full app\'s moves (question 6):');
  const len0 = await entries();
  await inner().evaluate(() => go('b', 't9'));
  ok('a replace adds no entry', await pathEnds('#view=b&tab=t9') && await entries() === len0);
  await inner().evaluate(() => go('c', 't3', true));
  await pathEnds('#view=c&tab=t3');
  await inner().evaluate(() => go('d', 't4', true));
  c = await chromeWhen(c => c.path.endsWith('#view=d&tab=t4'));
  ok('a push adds an entry at the page\'s route', c.path.endsWith('#view=d&tab=t4')
    && await entries() === len0 + 2, c.path);
  await page.goBack();
  ok('Back reloads the frame at the route before', await waitInner('c/t3') === 'c/t3');
  ok('and the address names it', await pathEnds('#view=c&tab=t3'));
  await page.goBack();
  ok('Back again lands where the first push left from', await waitInner('b/t9') === 'b/t9');
  await page.goForward();
  ok('Forward returns', await waitInner('c/t3') === 'c/t3');
  await inner().evaluate(() => go('b', 't2'));
  c = await chromeWhen(c => c.path.endsWith('#view=b&tab=t2'));

  console.log('the address it left, opened again:');
  const saved = c.path;
  await open('/web-tools/app/?view=map', false);
  await page.waitForTimeout(300);
  await open(saved, true);
  ok('the page opens where the reader left it', await waitInner('b/t2') === 'b/t2');

  console.log('a full app by its address, at a stage link:');
  await open(`/web-tools/app/?app=${HUB}:${FIX}#stage=owner/repo:a.md&view=a`, true);
  await waitInner('a/');
  await inner().evaluate(() => go('c', 't3'));
  c = await chromeWhen(c => c.path.endsWith('&view=c&tab=t3'));
  ok('the shell\'s own fragment keys survive the write', c.path.endsWith('#stage=owner/repo:a.md&view=c&tab=t3'), c.path);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall ok');
