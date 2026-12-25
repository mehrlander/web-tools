#!/usr/bin/env node
// A link dragged onto the app opens a Web Tools address in place.
//
//   node node/test/app-link-drop.mjs
//
// The rule under test is wireAppDrop's link branch in app/index.html
// (inquiries/app-link-drop-jur75f.md). shell-intake.test.mjs holds the
// address mapping in jsdom with a stubbed router; this check runs the real
// router in a browser, served under /web-tools/ as deployed, and dispatches a
// synthetic drop carrying a real DataTransfer. It asserts what jsdom cannot:
// that restoreFromUrl lands on the view the address names, that history grows
// by one entry, that Back returns, and that a repo page opens as its app view.
//
// A link is taken as its target says: the FAB's ears (Go and Open), its disc,
// which opens the reception card, and the floor panel, which stages. The page
// itself stages too, its default since 495ff2359; a framed page is a miss.
// Each drop here lands on Go unless named, after a dragenter over the page
// announces the drag and one on the launcher raises the ears.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).
// --shot <png> also saves the bands and the FAB's hint mid-drag.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// The app's CDN dependencies come off disk; without this the sandbox blocks
// jsDelivr and every assertion below fails as a boot failure.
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

// Fire a drag event on the body with a DataTransfer holding one link.
// `on`: 'page' (the body), 'fab' (the launcher's disc), 'floor' (the floor
// panel) or an ear's key.
// A drop on the FAB is preceded by a dragover on the page and a dragenter on
// the launcher, with a pause for the FAB to light and raise its ears, as a
// pointer's travel gives it.
const drag = async (type, url, on = 'go') => {
  if (type === 'drop' && on !== 'page') { await lead(url); await page.waitForTimeout(150); }
  return fireAt(type, url, on);
};
const lead = (url) => page.evaluate((url) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', url);
  const fire = (el, t) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
  fire(document.body, 'dragover');
  setTimeout(() => fire(document.querySelector('[data-fab-wrap] > [role=button]'), 'dragenter'), 60);
}, url);
const fireAt = (type, url, on) => page.evaluate(([type, url, on]) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', url);
  dt.setData('text/plain', url);
  const fire = (el, t) => { const e = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(e); return e; };
  const launcher = document.querySelector('[data-fab-wrap] > [role=button]');
  const el = on === 'page' ? document.body : on === 'fab' ? launcher
    : on === 'floor' ? document.querySelector('[data-fab-bottom]')
    : document.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${on}"]`);
  return fire(el, type).defaultPrevented;
}, [type, url, on]);
const depth = (f) => { let n = 0; for (let p = f.parentFrame(); p; p = p.parentFrame()) n++; return n; };
const now = () => page.evaluate(() => ({ view: window.__app.view, len: history.length,
  path: location.pathname + location.search + location.hash,
  appPath: window.__app.appView?.path || '', staged: (Alpine.store('browser')?.stage || []).length }));

try {
  await page.goto(`${origin}/web-tools/app/?view=map`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app && window.__app._booted, { timeout: 30000 });
  await page.waitForTimeout(800);

  console.log('mid-drag, the bands and the FAB, nothing page-wide:');
  await drag('dragenter', '', 'page');
  await drag('dragover', '', 'page');
  await page.waitForTimeout(200);
  const cue = await page.evaluate(() => ({ bands: [...document.querySelectorAll('[data-dock-zone]')].map(z => z.getAttribute('data-dock-zone')),
    fab: document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || '',
    hint: !!document.querySelector('[data-fab-drop-hint]')?.checkVisibility?.(),
    pageCue: !!document.querySelector('[data-app-drop-cue]') }));
  ok('both dock bands show', cue.bands.sort().join() === 'below,side', JSON.stringify(cue));
  ok('the FAB lights, with no text hint', cue.fab === 'lit' && !cue.hint, JSON.stringify(cue));
  ok('no whole-page cue', !cue.pageCue);
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }

  console.log('a link dropped on the page, off every target, which stages:');
  const missedBefore = await now();
  const missPrevented = await drag('drop', `${origin}/web-tools/app/?view=sessions`, 'page');
  await page.waitForFunction((n) => (Alpine.store('browser')?.stage || []).length > n, missedBefore.staged, { timeout: 10000 }).catch(() => {});
  let miss = await now();
  let s;
  ok('the drop is prevented, so the tab stays', missPrevented === true);
  ok('it stages, and nothing opens', miss.view === 'map' && miss.len === missedBefore.len && miss.staged === missedBefore.staged + 1, JSON.stringify(miss));

  console.log('an app address, on the Go ear:');
  const before = await now();
  await drag('drop', `${origin}/web-tools/app/?view=sessions`);
  await page.waitForFunction(() => window.__app.view === 'sessions', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('the view changes to the one the link names', s.view === 'sessions', JSON.stringify(s));
  ok('history grows by one entry', s.len === before.len + 1, `${before.len} -> ${s.len}`);
  await page.goBack();
  await page.waitForFunction(() => window.__app.view === 'map', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('Back returns to where the drop happened', s.view === 'map', JSON.stringify(s));

  console.log('a link dropped on the disc:');
  const discBefore = await now();
  await drag('drop', `${origin}/web-tools/app/?view=sessions`, 'fab');
  await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-title]'), null, { timeout: 10000 }).catch(() => {});
  const disc = await page.evaluate(() => ({ kind: document.querySelector('[data-fab-floor-drop] [data-fab-drop-noun]')?.textContent.trim() || '',
    bottom: Alpine.$data(document.querySelector('[x-data="fab()"]')).bottom }));
  s = await now();
  ok('the reception card opens on the floor panel\'s Stage page, naming the kind', disc.bottom === 'stage' && disc.kind === 'View', JSON.stringify(disc));
  ok('nothing opens or stages until the card says so', s.view === 'map' && s.len === discBefore.len && s.staged === discBefore.staged, JSON.stringify(s));
  await page.evaluate(() => document.querySelector('[data-fab-drop-do="go"]').click());
  await page.waitForFunction(() => window.__app.view === 'sessions', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('its Go opens the address', s.view === 'sessions', JSON.stringify(s));
  await page.goBack();
  await page.waitForFunction(() => window.__app.view === 'map', { timeout: 10000 }).catch(() => {});

  console.log('a repo page:');
  await drag('drop', `${origin}/web-tools/pages/turn.html#id=01abcdef&turn=3`);
  await page.waitForFunction(() => window.__app.view === 'app', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('the page opens as its app view', s.view === 'app' && s.appPath === 'pages/turn.html', JSON.stringify(s));
  ok('its fragment rides as the view\'s fragment', /#id=01abcdef&turn=3$/.test(s.path), s.path);

  console.log('a link dropped on the framed page:');
  // The app view hosts the page two frames down (app → toss-render → page).
  // The drop goes to the deepest same-origin frame that has loaded.
  await page.waitForTimeout(3000);
  const frames = page.frames().filter(f => f !== page.mainFrame() && (f.url().startsWith(origin) || f.url().startsWith('blob:' + origin)));
  const deepest = frames.sort((a, b) => depth(b) - depth(a))[0];
  console.log('  frame', deepest?.url().slice(0,90), depth(deepest||page.mainFrame()));
  ok('the app view hosts a same-origin frame', !!deepest, page.frames().map(f => f.url()).join(' | '));
  if (deepest) {
    const kept = await deepest.evaluate((url) => {
      const dt = new DataTransfer();
      dt.setData('text/uri-list', url);
      const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
      document.body.dispatchEvent(over);
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return over.defaultPrevented;
    }, `${origin}/web-tools/app/?view=sessions`);
    ok('the frame accepts the link drag, so the frame does not navigate', kept === true);
    await page.waitForTimeout(800);
    s = await now();
    ok('a drop on the framed page is a miss: the app stays on the page', s.view === 'app', JSON.stringify(s));
  }

  // The Stage ear was removed and the panel took its place (6654b7ca6).
  console.log('the floor panel, on a Web Tools link:');
  const stagedBefore = (await now()).staged;
  await drag('drop', `${origin}/web-tools/app/?view=lists`, 'floor');
  await page.waitForFunction((n) => (Alpine.store('browser')?.stage || []).length > n, stagedBefore, { timeout: 10000 }).catch(() => {});
  s = await now();
  const ear = await page.evaluate(() => Alpine.$data(document.querySelector('[x-data="fab()"]')).bottom);
  ok('it stages onto the panel\'s Stage page rather than opening', s.view === 'app' && s.staged === stagedBefore + 1 && ear === 'stage', JSON.stringify({ ...s, ear }));

  console.log('a render link:');
  // A toss-render link opens the page its #gh= names, not the renderer.
  await drag('drop', `${origin}/web-tools/pages/toss-render.html#gh=mehrlander/web-tools:pages/turn.html?id=01abcdef`);
  await page.waitForFunction(() => window.__app.appView?.path === 'pages/turn.html', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('the named page opens as its app view', s.view === 'app' && s.appPath === 'pages/turn.html', JSON.stringify(s));
  // The router then re-stamps an undeclared view in its five-key form, so
  // the check is on what the drop decides: the page, not the renderer, and
  // the page's query as the fragment.
  ok('the address names the page, its query in the fragment',
    !/toss-render/.test(s.path) && /appPath=pages\/turn\.html/.test(s.path) && s.path.endsWith('#id=01abcdef'), s.path);

  console.log('a foreign link:');
  await drag('drop', 'https://example.com/notes.md');
  await page.waitForTimeout(1500);
  s = await now();
  const foreign = await page.evaluate(() => Alpine.$data(document.querySelector('[x-data="fab()"]')).bottom);
  ok('the address is not the link\'s', !/example\.com/.test(s.path), s.path);
  ok('it stages onto the floor panel\'s Stage page', foreign === 'stage' && s.staged > 0, JSON.stringify({ ...s, foreign }));

  console.log('a render link to a full app:');
  // fullAppKeys comes from a token-gated estate crawl, which this headless
  // browser cannot run, so the flag is stubbed. What is exercised is the
  // route after it: the drop lands where ?app= lands, which since question 1
  // (B) of inquiries/full-app-address-q2zvuy.md is the app's own address, the
  // page framed with the app's header and sidebar hidden.
  await page.evaluate(() => { window.__app.fullAppKeys = ['mehrlander/web-tools:pages/turn.html']; });
  await drag('drop', `${origin}/web-tools/pages/toss-render.html#gh=mehrlander/web-tools@main:pages/turn.html?id=01abcdef`);
  await page.waitForFunction(() => window.__app.appView?.ref === 'main', null, { timeout: 10000 }).catch(() => {});
  s = await now();
  const full = await page.evaluate(() => ({ framed: window.__app.fullAppFramed, header: document.querySelector('header').offsetParent !== null }));
  ok('a full app opens at the app address with the app\'s chrome hidden, as ?app= does',
    s.appPath === 'pages/turn.html' && s.path.startsWith('/web-tools/app/') && full.framed === true && !full.header, JSON.stringify({ ...s, ...full }));
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall ok');
