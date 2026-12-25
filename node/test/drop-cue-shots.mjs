#!/usr/bin/env node
// Mid-drag screenshots of every surface with its own drop handling, for a
// link drag and a file drag, standalone and inside the app.
//
//   node node/test/drop-cue-shots.mjs --out <dir> [--only <name>]
//
// Each shot fires a synthetic dragenter and dragover, carrying a real
// DataTransfer, at the centre of the surface's drop zone, on the element a
// pointer there would hit. It then records which cues are up: the app's
// overlay, the dock zones, the FAB's ring, and whether the zone took the
// drag (preventDefault). The cue grammar under test is in
// inquiries/app-link-drop-jur75f.md, question 8.
//
// Prints one JSON line per shot. Not part of `npm test` (needs a browser).
//
// test:browser: skip, takes screenshots for a reader, into a folder it is given

import http from 'node:http';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const out = arg('--out') || path.join(root, 'tmp', 'drop-cue-shots');
const only = arg('--only');
mkdirSync(out, { recursive: true });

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
const browser = await launchChromium({ args: ['--no-sandbox'] });

// The surfaces. `page` is the repo path; `zone` finds the drop zone in the
// page's own document; `prep` puts an app-hosted view into the state that
// shows its zone.
const pages = [
  { name: 'json-lens', page: 'pages/drop/json-lens.html', zone: 'body > div' },
  { name: 'pdf-inspect', page: 'pages/pdf-inspect.html', zone: '#scroll' },
  { name: 'repo-atlas', page: 'pages/repo-atlas.html', zone: '#mapWrap' },
  { name: 'xlsx-picker', page: 'pages/xlsx-picker.html', zone: 'main label' },
  { name: 'transform', page: 'pages/transform.html', zone: 'div[tabindex="0"].border-dashed' },
  { name: 'drop-zone', page: 'lib/alpineComponents/demos/index.html?c=drop-zone', zone: '[x-ref="zone"]' },
  { name: 'dictate', page: 'pages/dictate.html', zone: '[x-ref="md"]' },
];
const appViews = [
  { name: 'app-search-compare', view: 'search', zone: 'textarea[placeholder^="Paste the copy"]', parent: true,
    prep: async (p) => p.evaluate(async () => {
      const el = [...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'searchView()');
      const d = Alpine.$data(el);
      d.open = { repo: 'mehrlander/web-tools', path: 'tools/Example.ps1', text: 'Write-Output 1', name: 'Example.ps1' };
      d.tab = 'search'; d.mode = 'names';
      d.compareOpen = true;
    }) },
];

const page0 = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await ctx.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith('blob:')) return route.continue();
    const r = resolveCdn(url, root, null);
    if (r.kind === 'continue') return route.continue();
    if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
    if (r.kind === 'fulfill') return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
    return route.abort();
  });
  const p = await ctx.newPage();
  p.on('pageerror', () => {});
  return p;
};

// Fire the drag in `frame` at the zone's centre (or a point just inside its
// top edge, for a zone mostly covered by a field), on the element there.
const fire = (frame, zone, kind, parent) => frame.evaluate(([zone, kind, parent]) => {
  let z = document.querySelector(zone);
  if (!z) return { missing: zone };
  if (parent) z = z.parentElement;
  const r = z.getBoundingClientRect();
  // A zone that is mostly a field is aimed at its padding, beside the field.
  const x = parent ? r.left + 5 : r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 300);
  const t = document.elementFromPoint(x, y) || z;
  const dt = new DataTransfer();
  if (kind === 'link') { dt.setData('text/uri-list', 'https://example.com/notes.md'); dt.setData('text/plain', 'https://example.com/notes.md'); }
  else dt.items.add(new File(['{"a":1}'], 'sample.json', { type: 'application/json' }));
  const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt };
  t.dispatchEvent(new DragEvent('dragenter', o));
  const over = new DragEvent('dragover', o);
  t.dispatchEvent(over);
  return { target: t.tagName.toLowerCase() + (t.id ? '#' + t.id : ''), zonePrevented: over.defaultPrevented };
}, [zone, kind, !!parent]);

// What the app shows, read from its own state, when the app is the top page.
const appCues = (p) => p.evaluate(() => {
  const a = window.__app; if (!a) return null;
  const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
  return { overlay: vis('[data-app-drop-cue]') || ((a._appDrag > 0 || a._frameDrag) && a.view !== 'stage' && !a._viewDrag && !a._zoneDrag),
    headline: a.dragHeadline, docks: !!a.dockZonesOn,
    fab: document.querySelector('[data-link-drop]')?.getAttribute('data-link-drop') || null };
});

const depth = (f) => { let n = 0; for (let x = f.parentFrame(); x; x = x.parentFrame()) n++; return n; };

const shoot = async (s, where, kind) => {
  const tag = `${s.name}-${where}-${kind}`;
  if (only && !tag.includes(only)) return;
  const p = await page0();
  let frame = p.mainFrame();
  try {
    if (where === 'alone') {
      await p.goto(`${origin}/web-tools/${s.page}`, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(2500);
    } else {
      await p.goto(`${origin}/web-tools/app/?view=${s.view || 'map'}`, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.__app && window.__app._booted, { timeout: 30000 });
      await p.waitForTimeout(800);
      if (s.page) {
        // Open the page as its app view, the way a dropped page link does.
        await p.evaluate((u) => window.__app.takeAppDrop((() => { const d = new DataTransfer(); d.setData('text/uri-list', u); return d; })()),
          `${origin}/web-tools/${s.page}`);
        await p.waitForTimeout(4000);
        // The app view hosts the page two frames down (app, toss-render, a
        // blob: page), so the deepest frame is the page.
        frame = p.frames().sort((a, b) => depth(b) - depth(a))[0] || frame;
      }
      if (s.prep) { await s.prep(p); await p.waitForTimeout(500); }
    }
    const fired = await fire(frame, s.zone, kind, s.parent);
    await p.waitForTimeout(300);
    const cues = where === 'alone' ? null : await appCues(p);
    const file = path.join(out, `${tag}.png`);
    await p.screenshot({ path: file });
    console.log(JSON.stringify({ shot: tag, ...fired, app: cues }));
  } catch (e) {
    console.log(JSON.stringify({ shot: tag, error: String(e.message || e).slice(0, 200) }));
  } finally { await p.context().close(); }
};

try {
  for (const s of pages) for (const kind of ['link', 'file']) {
    await shoot(s, 'alone', kind);
    await shoot(s, 'inapp', kind);
  }
  for (const s of appViews) for (const kind of ['link', 'file']) await shoot(s, 'inapp', kind);
} finally {
  await browser.close();
  server.close();
}
