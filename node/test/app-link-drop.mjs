#!/usr/bin/env node
// A link dragged onto the app opens a Web Tools address in place.
//
//   node node/test/app-link-drop.mjs
//
// The rule under test is wireAppDrop's link branch in app/index.html
// (tracker/inquiries/app-link-drop-jur75f.md). shell-intake.test.mjs holds the
// address mapping in jsdom with a stubbed router; this check runs the real
// router in a browser, served under /web-tools/ as deployed, and dispatches a
// synthetic drop carrying a real DataTransfer. It asserts what jsdom cannot:
// that restoreFromUrl lands on the view the address names, that history grows
// by one entry, that Back returns, and that a repo page opens as its app view.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).
// --shot <png> also saves the cue raised by a synthetic link dragenter.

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
  return route.fulfill({ status: 200, contentType: r.contentType, body: r.body });
});
page.on('pageerror', e => console.log(`  [pageerror] ${e.message}`));

const shotAt = process.argv.indexOf('--shot');
const shotPath = shotAt > 0 ? process.argv[shotAt + 1] : '';

// Fire a drag event on the body with a DataTransfer holding one link.
const drag = (type, url) => page.evaluate(([type, url]) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', url);
  dt.setData('text/plain', url);
  document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
}, [type, url]);
const depth = (f) => { let n = 0; for (let p = f.parentFrame(); p; p = p.parentFrame()) n++; return n; };
const now = () => page.evaluate(() => ({ view: window.__shell.view, len: history.length,
  path: location.pathname + location.search + location.hash,
  appPath: window.__shell.appView?.path || '', staged: (Alpine.store('stage')?.items || []).length }));

try {
  await page.goto(`${origin}/web-tools/app/?view=map`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__shell && window.__shell._booted, { timeout: 30000 });
  await page.waitForTimeout(800);

  console.log('the cue, mid-drag:');
  await drag('dragenter', '');
  await page.waitForTimeout(200);
  const cue = await page.evaluate(() => ({ head: window.__shell.dragHeadline, note: window.__shell._dragNote }));
  ok('the headline offers both outcomes', cue.head === 'Drop to open or stage', JSON.stringify(cue));
  ok('the note says which link does which', /opens here; any other link stages/.test(cue.note), JSON.stringify(cue));
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }
  await drag('dragleave', '');

  console.log('an app address:');
  const before = await now();
  await drag('drop', `${origin}/web-tools/app/?view=sessions`);
  await page.waitForFunction(() => window.__shell.view === 'sessions', { timeout: 10000 }).catch(() => {});
  let s = await now();
  ok('the view changes to the one the link names', s.view === 'sessions', JSON.stringify(s));
  ok('history grows by one entry', s.len === before.len + 1, `${before.len} -> ${s.len}`);
  await page.goBack();
  await page.waitForFunction(() => window.__shell.view === 'map', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('Back returns to where the drop happened', s.view === 'map', JSON.stringify(s));

  console.log('a repo page:');
  await drag('drop', `${origin}/web-tools/pages/turn.html#id=01abcdef&at=2026-12-02T17:55:00Z`);
  await page.waitForFunction(() => window.__shell.view === 'app', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('the page opens as its app view', s.view === 'app' && s.appPath === 'pages/turn.html', JSON.stringify(s));
  ok('its fragment rides as the view\'s fragment', /#id=01abcdef&at=/.test(s.path), s.path);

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
    ok('the frame accepts the link drag', kept === true);
    await page.waitForFunction(() => window.__shell.view === 'sessions', { timeout: 10000 }).catch(() => {});
    s = await now();
    ok('the app opens the address the link names', s.view === 'sessions', JSON.stringify(s));
  }

  console.log('a render link:');
  // A toss-render link opens the page its #gh= names, not the renderer.
  await drag('drop', `${origin}/web-tools/pages/toss-render.html#gh=mehrlander/web-tools:pages/turn.html?id=01abcdef`);
  await page.waitForFunction(() => window.__shell.appView?.path === 'pages/turn.html', { timeout: 10000 }).catch(() => {});
  s = await now();
  ok('the named page opens as its app view', s.view === 'app' && s.appPath === 'pages/turn.html', JSON.stringify(s));
  // The router then re-stamps an undeclared view in its five-key form, so
  // the check is on what the drop decides: the page, not the renderer, and
  // the page's query as the fragment.
  ok('the address names the page, its query in the fragment',
    !/toss-render/.test(s.path) && /appPath=pages%2Fturn\.html/.test(s.path) && s.path.endsWith('#id=01abcdef'), s.path);

  console.log('a foreign link:');
  await drag('drop', 'https://example.com/notes.md');
  await page.waitForTimeout(1500);
  s = await now();
  ok('the address is the Stage\'s, not the link\'s', /view=stage/.test(s.path) && !/example\.com/.test(s.path), s.path);
  ok('it lands on the Stage', s.view === 'stage', JSON.stringify(s));

  console.log('a render link to a full app:');
  // fullAppKeys comes from a token-gated estate crawl, which this headless
  // browser cannot run, so the flag is stubbed. What is exercised is the
  // route after it: the drop lands where ?app= lands, leaveForFullApp.
  await page.evaluate(() => { window.__shell.fullAppKeys = ['mehrlander/web-tools:pages/turn.html']; });
  await drag('drop', `${origin}/web-tools/pages/toss-render.html#gh=mehrlander/web-tools@main:pages/turn.html?id=01abcdef`);
  await page.waitForURL(/\/pages\/toss-render\.html#gh=/, { timeout: 10000 }).catch(() => {});
  const left = page.url();
  ok('a full app leaves for its own render address, as ?app= does',
    left.endsWith('/web-tools/pages/toss-render.html#gh=mehrlander/web-tools@main:pages/turn.html?id=01abcdef'), left);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall ok');
