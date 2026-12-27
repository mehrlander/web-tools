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
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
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
// The launcher, up; and, but for a case about the first drag of a page, listening:
// a first link drag brings the file that hears it (kits/fab-drop.js).
const fabReady = async (page, first = false) => {
  await page.waitForFunction(() => !!window.Alpine && !!document.querySelector('[data-web-tools-fab] [data-fab-wrap]'), null, { timeout: 30000 });
  if (first) return;
  await drag(page, ['dragenter'], 'https://example.com/');
  await page.waitForFunction(() => !!window.__fabReception, null, { timeout: 30000 });
};
// Drag events with a real DataTransfer, dispatched on `sel` (or the body) in
// whichever document `frame` is. A drag that ends on dragover is held there,
// as a browser holds one: dragover repeats until the next call, since the
// launcher takes 700 ms without one to mean the drag has gone.
const drag = async (frame, types, url, sel = '') => {
  for (const f of (frame.page?.() || frame).frames())
    await f.evaluate(() => clearInterval(window.__heldDrag)).catch(() => {});
  return frame.evaluate(({ types, url, sel }) => {
    const el = sel ? document.querySelector(sel) : document.body;
    if (!el) return { found: false };
    const dt = new DataTransfer();
    dt.setData('text/uri-list', url);
    dt.setData('text/plain', url);
    const fire = (t) => {
      const e = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const out = { found: true };
    for (const t of types) out[t] = fire(t);
    if (types.at(-1) === 'dragover') window.__heldDrag = setInterval(() => fire('dragover'), 200);
    return out;
  }, { types, url, sel });
};
const lit = (page) => page.evaluate(() => document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || '');
// The reception card as a reader meets it: the referent's noun, title and
// sub line, and its actions (the primary first, then the corner icons) by
// label, read from the FAB's own state so a markup change cannot hide a
// change of behavior. `source` is the muted foot line (host and path).
const cardOf = (page) => page.evaluate(() => {
  const fab = Alpine.$data(document.querySelector('[data-fab-wrap]'));
  const q = (s) => document.querySelector(s)?.textContent.trim() || '';
  const acts = fab.dropCardActions || [];
  return { shown: !!document.querySelector('[data-fab-floor-drop]'), noun: q('[data-fab-drop-noun]'), title: q('[data-fab-drop-title]'),
    sub: q('[data-fab-drop-sub]'), source: q('[data-fab-drop-uri]'), primary: acts[0]?.label || '', more: acts.slice(1).map(a => a.label),
    lookup: !!document.querySelector('[data-fab-drop-lookup]')?.checkVisibility?.(), href: location.href, view: window.__app?.view };
});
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
    ok('the open floor panel is lit as the Stage target while the link is dragged', panelLit === 'stage', panelLit);
    const onPanel = await drag(page, ['dragover', 'drop'], link, '[data-fab-floor-page="new"]');
    ok('a drop on the panel is taken', onPanel.drop === true, JSON.stringify(onPanel));
    // The panel is Stage, the disc is the reception card (6654b7ca6).
    await page.waitForFunction(() => (Alpine.store('browser')?.stage || []).length > 0
      && Alpine.$data(document.querySelector('[data-fab-wrap]')).bottom === 'stage', null, { timeout: 10000 }).catch(() => {});
    const staged = await page.evaluate(() => ({ n: (Alpine.store('browser')?.stage || []).length, view: window.__app.view,
      bottom: Alpine.$data(document.querySelector('[data-fab-wrap]')).bottom, card: !!document.querySelector('[data-fab-floor-drop]') }));
    ok('and stages even an app link, on the panel\'s Stage page, with no card and the view kept',
      staged.n === 1 && staged.bottom === 'stage' && !staged.card && staged.view === 'sessions', JSON.stringify(staged));
    await drag(page, ['dragenter', 'dragover'], link);
    await drag(page, ['dragenter', 'dragover', 'drop'], link, '[data-link-drop]');
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-title]'), null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    const card = await cardOf(page);
    ok('the disc opens the reception card, staging nothing more', card.noun === 'View' && card.view === 'sessions', JSON.stringify(card));
    ok('an app link\'s primary is Open here, Stage beside it, with no lookup line', card.primary === 'Open here' && card.more.join() === 'Stage' && !card.lookup, JSON.stringify(card));
    ok('the card names the view it opens, not the link', card.title === 'Program view' && card.sub === 'Content', JSON.stringify(card));
    // #info=<link> opens the card for a link, as a drop on the disc does, and
    // leaves the fragment's other keys (a walkthrough's) where they were.
    await page.goto(`${APP}?view=lists#info=${encodeURIComponent('https://example.com/a')}&keep=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-title]'), { timeout: 30000 }).catch(() => {});
    const handed = { ...(await cardOf(page)), hash: await page.evaluate(() => location.hash) };
    ok('#info= opens the reception card for the link it carries', handed.noun === 'Web page' && handed.title === 'example.com' && handed.source === 'example.com/a' && handed.view === 'lists', JSON.stringify(handed));
    ok('and the fragment keeps its other keys', /&keep=1$/.test(handed.hash), handed.hash);
    await page.close();
  }

  console.log('2. toss-render, address mode (a same-origin frame):');
  {
    const page = await fresh();
    await page.goto(`${TOSS}#gh=mehrlander/web-tools:pages/launcher.html`, { waitUntil: 'domcontentloaded' });
    await fabReady(page, true);
    await page.waitForFunction(() => !!document.getElementById('frame')?.contentDocument?.body?.childElementCount, { timeout: 30000 });
    const f = subjectFrame(page);
    ok('the rendered page is a same-origin blob: frame', !!f, page.frames().map(x => x.url()).join(' | '));
    const link = 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/link-route.js';
    const over = await drag(f, ['dragenter', 'dragover'], link);
    ok('the page keeps its own drag: the FAB does not take it there', over.found && over.dragover === false, JSON.stringify(over));
    await page.waitForFunction(() => document.querySelector('[data-link-drop]'), null, { timeout: 5000 }).catch(() => {});
    ok('the FAB lights while the link is over the framed page', await lit(page) === 'lit', await lit(page));
    const atCentre = () => { const r = document.querySelector('[data-link-drop]')?.getBoundingClientRect(); return !!r && Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 40; };
    await page.waitForFunction(atCentre, null, { timeout: 5000 }).catch(() => {});
    ok('the launcher comes to the centre, as in the app', await page.evaluate(atCentre));
    const onDisc = await drag(page, ['dragenter', 'dragover'], link, '[data-link-drop]');
    await page.waitForTimeout(150);
    ok('the disc accepts the drag', onDisc.dragover === true, JSON.stringify(onDisc));
    // Go and Open: Stage is the floor panel's, not an ear (6654b7ca6).
    ok('its two ears open around it', await page.evaluate(() => [...document.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop]')].filter(e => e.offsetParent && e.getAttribute('data-fab-drop')).length) === 2);
    if (shotPath) { await page.screenshot({ path: shotPath }); console.log(`  shot  ${shotPath}`); }
    await drag(page, ['drop'], link, '[data-link-drop]');
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-title]'), { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    const card = { ...(await cardOf(page)), cue: await page.evaluate(() => document.querySelector('[role="button"][data-link-drop]') ? 'still lit' : 'cleared') };
    ok('a drop on the disc opens the reception card for the file it names', card.noun === 'File' && card.title === 'link-route.js' && card.source === link.replace(/^https:\/\//, ''), JSON.stringify(card));
    ok('its primary is named for what Go does, the rest as corner icons', card.primary === 'Open in Repos' && card.more.join() === 'Stage,Open on GitHub', JSON.stringify(card));
    ok('a kind with no lookup shows no lookup line', !card.lookup, JSON.stringify(card));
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

  console.log('5. toss-render, a session link on the disc, then on the open floor panel:');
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
    ok('the open panel lights as the Stage target', await page.evaluate(() => document.querySelector('[data-fab-bottom]')?.getAttribute('data-fab-drop')) === 'stage');
    if (shotPath) { const p = shotPath.replace(/\.png$/, '') + '-floor.png'; await page.screenshot({ path: p }); console.log(`  shot  ${p}`); }
    await drag(page, ['dragenter', 'dragover', 'drop'], link, '[data-link-drop]');
    await page.waitForFunction(() => !!document.querySelector('[data-fab-floor-drop] [data-fab-drop-title]'), null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    const card = await cardOf(page);
    ok('the reception card opens, and the tab stays', card.noun === 'Claude Code session' && card.href.startsWith(TOSS), JSON.stringify(card));
    ok('a session link\'s primary is Open deck, with Stage and claude.ai beside it',
      card.primary === 'Open deck' && card.more.join() === 'Stage,Open on claude.ai', JSON.stringify(card));
    // The panel stages, and off the app the bench is the app's (6654b7ca6).
    await drag(page, ['dragenter', 'dragover'], link);
    const nav = page.waitForURL(u => u.href.startsWith(APP), { timeout: 15000 }).catch(() => null);
    const onPanel = await drag(page, ['dragover', 'drop'], link, '[data-fab-bottom] [data-fab-floor-page]');
    ok('the launcher takes a drop on the panel', onPanel.drop === true, JSON.stringify(onPanel));
    await nav;
    await page.waitForFunction(() => window.Alpine?.store('browser')?.stage?.length > 0, null, { timeout: 30000 }).catch(() => {});
    const staged = await page.evaluate(() => ({ view: window.__app?.view, stage: JSON.stringify(window.Alpine?.store('browser')?.stage || []) }));
    ok('and the app opens on its Stage with the link staged', staged.view === 'stage' && staged.stage.includes(link), JSON.stringify(staged).slice(0, 400));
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
