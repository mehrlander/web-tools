#!/usr/bin/env node
// A link dragged onto a page OUTSIDE the app gets the FAB's reception
// (inquiries/drop-reception-ty6mwn.md in web-tools-private, question 5 (A)).
//
//   node node/test/fab-drop-reception.mjs [--shot <png>]
//
// The repository is served under /web-tools/ as deployed, and every
// mehrlander.github.io, CDN and GitHub API request resolves to the working
// tree (node/render/cdn.mjs), so toss-render, its address-mode fetch and the
// FAB it mounts all run this branch. Five checks:
//   1. In the app the FAB stands aside: the shell stays the one announcer,
//      and a link let go on the open floor panel opens the reception card
//      through the app's fabDropChoice, as a drop on the disc does; an
//      #info=<link> address opens the card for that link.
//   2. toss-render in address mode (#gh=, a same-origin frame): a link drag
//      over the framed page lights the FAB, a drop on the disc opens the
//      reception card, its primary named for what Go does (Open in Repos)
//      and no lookup line, and a drop on Go opens the link in the app
//      through the app's #go= address, which the app takes and clears.
//   3. A Web Tools page link dropped on Go opens its app address directly.
//   4. toss-render in payload mode (#gz=, sandboxed without same-origin): a
//      drag over the frame is hidden, and the FAB lights once the drag
//      reaches it, staying where it stands.
//   5. toss-render, off the app: a link let go on the open floor panel
//      opens the reception card; a session link's primary is Open deck.
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).
// --shot <png> saves the lit FAB over the toss-render page, mid-drag.

import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  const r = resolveCdn(url, root, null);
  if (r.kind === 'continue') return route.continue();
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: 200, contentType: r.contentType, body: r.body });
});
const shotAt = process.argv.indexOf('--shot');
const shotPath = shotAt > 0 ? process.argv[shotAt + 1] : '';
const APP = 'https://mehrlander.github.io/web-tools/app/';
const TOSS = 'https://mehrlander.github.io/web-tools/pages/toss-render.html';

const fresh = async () => {
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log(`  [pageerror] ${e.message}`));
  return page;
};
const fabReady = (page) => page.waitForFunction(() => {
  const w = document.querySelector('[data-fab-wrap]');
  return !!w && !!window.Alpine && !!window.__fabReception;
}, { timeout: 30000 });
// A drag event with a real DataTransfer, dispatched on `sel` (or the body)
// in whichever document `frame` is.
const drag = (frame, types, url, sel = '') => frame.evaluate(({ types, url, sel }) => {
  const el = sel ? document.querySelector(sel) : document.body;
  if (!el) return { found: false };
  const dt = new DataTransfer();
  dt.setData('text/uri-list', url);
  dt.setData('text/plain', url);
  const out = { found: true };
  for (const t of types) {
    const e = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt });
    el.dispatchEvent(e);
    out[t] = e.defaultPrevented;
  }
  return out;
}, { types, url, sel });
const lit = (page) => page.evaluate(() => document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || '');
const subjectFrame = (page) => page.frames().find(f => f !== page.mainFrame() && /^blob:/.test(f.url()));

try {
  console.log('1. in the app, the shell is the one announcer:');
  {
    const page = await fresh();
    await page.goto(`${APP}?view=sessions`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__app && window.__app._booted, { timeout: 30000 });
    await page.waitForTimeout(500);
    const s = await page.evaluate(() => ({ app: !!window.__app, recv: !!window.__fabReception }));
    ok('the FAB wires no reception of its own inside the app', s.app && !s.recv, JSON.stringify(s));
    await page.evaluate(() => Alpine.$data(document.querySelector('[data-fab-wrap]')).openFloor('new'));
    await page.waitForTimeout(400);
    const link = `${APP}?view=program&program=content`;
    await drag(page, ['dragenter', 'dragover'], link);
    await page.waitForTimeout(200);
    const panelLit = await page.evaluate(() => document.querySelector('[data-fab-bottom]')?.getAttribute('data-fab-drop') || '');
    ok('the open floor panel is lit as a target while the link is dragged', panelLit === 'info', panelLit);
    const onPanel = await drag(page, ['dragover', 'drop'], link, '[data-fab-floor-page="new"]');
    ok('a drop on the panel is taken', onPanel.drop === true, JSON.stringify(onPanel));
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-primary]'), { timeout: 10000 }).catch(() => {});
    const card = await page.evaluate(() => ({
      kind: document.querySelector('[data-fab-drop-kind]')?.textContent || '',
      primary: document.querySelector('[data-fab-drop-primary]')?.textContent.trim() || '',
      lookup: !!document.querySelector('[data-fab-drop-lookup]')?.checkVisibility?.(),
      opens: [...document.querySelectorAll('[data-fab-drop-rows] dd')].map(d => d.textContent).join(' | '),
      view: window.__app.view }));
    ok('the panel opens the reception card, as the disc does', card.kind === 'Web Tools app link' && card.view === 'sessions', JSON.stringify(card));
    ok('an app link\'s primary is Open here, with no lookup line', card.primary === 'Open here' && !card.lookup, JSON.stringify(card));
    ok('the card names the destination in words', card.opens === 'Program view, Content', card.opens);
    // #info=<link> opens the card for a link, as a drop on the disc does, and
    // leaves the fragment's other keys (a walkthrough's) where they were.
    await page.goto(`${APP}?view=lists#info=${encodeURIComponent('https://example.com/a')}&keep=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-primary]'), { timeout: 30000 }).catch(() => {});
    const handed = await page.evaluate(() => ({ kind: document.querySelector('[data-fab-drop-kind]')?.textContent || '',
      uri: document.querySelector('[data-fab-drop-uri]')?.textContent || '', hash: location.hash, view: window.__app?.view }));
    ok('#info= opens the reception card for the link it carries', handed.kind === 'Link the app does not place' && handed.uri === 'https://example.com/a' && handed.view === 'lists', JSON.stringify(handed));
    ok('and the fragment keeps its other keys', /&keep=1$/.test(handed.hash), handed.hash);
    await page.close();
  }

  console.log('2. toss-render, address mode (a same-origin frame):');
  {
    const page = await fresh();
    await page.goto(`${TOSS}#gh=mehrlander/web-tools:pages/launcher.html`, { waitUntil: 'domcontentloaded' });
    await fabReady(page);
    await page.waitForFunction(() => !!document.getElementById('frame')?.contentDocument?.body?.childElementCount, { timeout: 30000 });
    const f = subjectFrame(page);
    ok('the rendered page is a same-origin blob: frame', !!f, page.frames().map(x => x.url()).join(' | '));
    const link = 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/link-route.js';
    const over = await drag(f, ['dragenter', 'dragover'], link);
    ok('the page keeps its own drag: the FAB does not take it there', over.found && over.dragover === false, JSON.stringify(over));
    await page.waitForTimeout(150);
    ok('the FAB lights while the link is over the framed page', await lit(page) === 'lit', await lit(page));
    const centred = await page.evaluate(() => { const r = document.querySelector('[data-link-drop]').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40; });
    await page.waitForTimeout(400);
    ok('the launcher comes to the centre, as in the app', await page.evaluate(() => { const r = document.querySelector('[data-link-drop]').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 40; }), String(centred));
    const onDisc = await drag(page, ['dragenter', 'dragover'], link, '[data-link-drop]');
    await page.waitForTimeout(150);
    ok('the disc accepts the drag', onDisc.dragover === true, JSON.stringify(onDisc));
    ok('the ears open around it', await page.evaluate(() => [...document.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop]')].filter(e => e.offsetParent && e.getAttribute('data-fab-drop')).length) === 3);
    if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }
    await drag(page, ['drop'], link, '[data-link-drop]');
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop]'), { timeout: 10000 }).catch(() => {});
    const card = await page.evaluate(() => ({
      kind: document.querySelector('[data-fab-drop-kind]')?.textContent || '',
      uri: document.querySelector('[data-fab-drop-uri]')?.textContent || '',
      cue: document.querySelector('[role="button"][data-link-drop]') ? 'still lit' : 'cleared' }));
    ok('a drop on the disc opens the reception card, read by LinkRoute', card.kind === 'Repository file link' && card.uri === link, JSON.stringify(card));
    const acts = await page.evaluate(() => ({
      primary: document.querySelector('[data-fab-drop-primary]')?.textContent.trim() || '',
      menu: [...document.querySelectorAll('[data-fab-drop-menu] li a')].map(a => a.textContent.trim()),
      lookup: !!document.querySelector('[data-fab-drop-lookup]')?.checkVisibility?.() }));
    ok('its primary is named for what Go does, the rest in the menu', acts.primary === 'Open in Repos' && acts.menu.join() === 'Stage,Open on GitHub', JSON.stringify(acts));
    ok('a kind with no lookup shows no lookup line', !acts.lookup, JSON.stringify(acts));
    ok('the FAB goes back to rest', card.cue === 'cleared', card.cue);
    await page.evaluate(() => document.querySelector('[data-fab-drop-close]')?.click());

    // Go: a repository file is not an app address, so it rides #go=.
    await drag(f, ['dragenter', 'dragover'], link);
    await drag(page, ['dragenter', 'dragover'], link, '[data-link-drop]');
    await page.waitForTimeout(200);
    const went = [];
    page.on('framenavigated', fr => { if (fr === page.mainFrame()) went.push(fr.url()); });
    const nav = page.waitForURL(u => u.href.startsWith(APP), { timeout: 15000 }).catch(() => null);
    const goEar = await drag(page, ['dragover', 'drop'], link, '[data-fab-drop-wheel] [data-fab-drop="go"]');
    ok('the Go ear takes the drop', goEar.drop === true, JSON.stringify(goEar));
    await nav;
    ok('Go leaves for the app with the link in #go=', went[0] === APP + '#go=' + encodeURIComponent(link), went.join(' | '));
    await page.waitForFunction(() => window.__app && window.__app._booted, { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => !location.hash.startsWith('#go='), { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const app = await page.evaluate(() => ({ href: location.href, view: window.__app?.view, file: window.Alpine?.store('browser')?.file || window.__app?.file || '' }));
    ok('the app takes #go= and clears it from the address', !/#go=/.test(app.href), app.href);
    ok('the app opens what the link names (the file)', /link-route\.js/.test(app.href + ' ' + JSON.stringify(app.file)), JSON.stringify(app));
    await page.close();
  }

  console.log('3. a Web Tools page link on Go opens its app address directly:');
  {
    const page = await fresh();
    await page.goto(`${TOSS}#gh=mehrlander/web-tools:pages/launcher.html`, { waitUntil: 'domcontentloaded' });
    await fabReady(page);
    await page.waitForFunction(() => !!document.getElementById('frame')?.contentDocument?.body?.childElementCount, { timeout: 30000 });
    const link = 'https://mehrlander.github.io/web-tools/app/?view=sessions';
    await drag(subjectFrame(page), ['dragenter', 'dragover'], link);
    await drag(page, ['dragenter', 'dragover'], link, '[data-link-drop]');
    await page.waitForTimeout(200);
    const nav = page.waitForURL(u => u.href.startsWith(APP), { timeout: 15000 }).catch(() => null);
    await drag(page, ['dragover', 'drop'], link, '[data-fab-drop-wheel] [data-fab-drop="go"]');
    await nav;
    ok('the tab goes to the app address itself, with no #go= hop', page.url() === link, page.url());
    await page.close();
  }

  console.log('4. toss-render, payload mode (sandboxed without same-origin):');
  {
    const page = await fresh();
    const html = '<!doctype html><html><body style="height:100vh"><h1>payload</h1></body></html>';
    const gz = zlib.gzipSync(Buffer.from(html)).toString('base64url');
    await page.goto(`${TOSS}#gz=${gz}`, { waitUntil: 'domcontentloaded' });
    await fabReady(page);
    await page.waitForTimeout(800);
    const opaque = await page.evaluate(() => { try { return !document.getElementById('frame').contentDocument; } catch (e) { return true; } });
    ok('the payload frame is opaque to the host', opaque);
    const f = page.frames().find(x => x !== page.mainFrame());
    if (f) await drag(f, ['dragenter', 'dragover'], 'https://example.com/');
    await page.waitForTimeout(150);
    ok('a drag over the opaque frame does not reach the FAB', await lit(page) === '', await lit(page));
    const before = await page.evaluate(() => document.querySelector('[data-fab-wrap]').getBoundingClientRect().toJSON());
    await drag(page, ['dragenter', 'dragover'], 'https://example.com/', '[data-fab-wrap] [role="button"]');
    await page.waitForTimeout(450);
    const after = await page.evaluate(() => document.querySelector('[data-fab-wrap]').getBoundingClientRect().toJSON());
    ok('the drag reaching the launcher lights it', ['lit', 'over'].includes(await lit(page)), await lit(page));
    ok('and it stays where it stands, under the pointer', Math.abs(after.left - before.left) < 2 && Math.abs(after.top - before.top) < 2, JSON.stringify([before.left, after.left]));
    await page.close();
  }

  console.log('5. toss-render, the open floor panel as a target off the app:');
  {
    const page = await fresh();
    await page.goto(`${TOSS}#gh=mehrlander/web-tools:pages/launcher.html`, { waitUntil: 'domcontentloaded' });
    await fabReady(page);
    await page.waitForFunction(() => !!document.getElementById('frame')?.contentDocument?.body?.childElementCount, { timeout: 30000 });
    await page.evaluate(() => Alpine.$data(document.querySelector('[data-fab-wrap]')).openFloor('new'));
    await page.waitForTimeout(400);
    const link = 'https://claude.ai/code/session_01AbcDefGhi';
    await drag(page, ['dragenter', 'dragover'], link);
    await page.waitForTimeout(200);
    ok('the open panel lights', await page.evaluate(() => document.querySelector('[data-fab-bottom]')?.getAttribute('data-fab-drop')) === 'info');
    if (shotPath) { const p = shotPath.replace(/\.png$/, '') + '-floor.png'; await page.screenshot({ path: p }); console.log(`  shot  ${p}`); }
    const onPanel = await drag(page, ['dragover', 'drop'], link, '[data-fab-floor-page="new"]');
    ok('the launcher takes a drop on the panel', onPanel.drop === true, JSON.stringify(onPanel));
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-primary]'), { timeout: 10000 }).catch(() => {});
    const card = await page.evaluate(() => ({
      kind: document.querySelector('[data-fab-drop-kind]')?.textContent || '',
      primary: document.querySelector('[data-fab-drop-primary]')?.textContent.trim() || '',
      menu: [...document.querySelectorAll('[data-fab-drop-menu] li a')].map(a => a.getAttribute('href') || a.textContent.trim()),
      href: location.href }));
    ok('the reception card opens, and the tab stays', card.kind === 'Claude Code session link' && card.href.startsWith(TOSS), JSON.stringify(card));
    ok('a session link\'s primary is Open deck, with Stage and claude.ai in the menu',
      card.primary === 'Open deck' && card.menu.join() === 'Stage,' + link, JSON.stringify(card));
    await page.close();
  }
} catch (e) {
  failures.push(String(e?.message || e));
  console.log(`  FAIL  ${e?.message || e}`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall ok');
