#!/usr/bin/env node
// The viewer's image module, which is the one that fetches its own bytes.
//
//   node node/test/viewer-image.mjs
//
// Every other render module works from the text the viewer was handed. An
// image cannot: a PNG decoded as UTF-8 is lossy, so `content` for one is
// garbage that no amount of care turns back into a picture. The module goes
// and gets the bytes as base64 through the page's own `gh`, which is also why
// it works in a private repo, where a raw.githubusercontent or jsDelivr src
// would 404 and a naive implementation would pass on the public hub only.
//
// Two claims, and the second is the one that would rot silently:
//   1. a repo image renders, from bytes fetched at the addressed ref
//   2. it OPENS in the image mode, over the host's blanket defaultMode
//      ('raw' in the app's file view), which is what `exclusive` buys
//
// The subject is docs/favicons/web-tools-icon-3d.png, a real tracked PNG, read
// through the working-tree stand-in for the contents API.
//
// Exits nonzero on any failure. Not part of `npm test` (needs a browser).

import http from 'node:http';
import { statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { resolveCdn, typeFor } from '../render/cdn.mjs';
import { repoRoot as root } from '../repo-root.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const IMG = 'docs/favicons/web-tools-icon-3d.png';

const failures = [];
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); failures.push(name); }
};

const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
  try {
    const body = await readFile(path.join(root, rel));
    res.writeHead(200, { 'content-type': typeFor(rel) });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await launchChromium({ args: ['--no-sandbox', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
await page.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  const r = resolveCdn(url, root, null);
  if (r.kind === 'continue') return route.continue();
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});
page.on('pageerror', e => console.log(`  [pageerror] ${e.message}`));

// Read what the viewer settled on, and what the <img> actually got.
// The size a header line ends in, held to the file's own byte count: a tenth
// of a KB under ten, whole KB above it (Traffic.fmtBytes in kits/traffic.js).
const sizeOf = (bytes) => { const kb = bytes / 1024; return `${kb < 9.95 ? kb.toFixed(1) : Math.round(kb)} KB`; };

const state = () => page.evaluate(() => {
  const host = document.getElementById('dv-viewer');
  const v = host && Alpine.$data(host);
  const img = document.querySelector('[data-img="el"]');
  const msg = document.querySelector('[data-img="msg"]');
  return {
    mode: v?.mode || null,
    modes: (v?.availableModes || []).map(m => m.id),
    src: (img?.src || '').slice(0, 40),
    // naturalWidth is the only proof the bytes decoded: a broken data: URI
    // still sets src and still fires nothing useful anywhere else.
    w: img?.naturalWidth || 0,
    h: img?.naturalHeight || 0,
    shown: img ? !img.classList.contains('hidden') : false,
    msg: msg ? msg.textContent.trim() : '(gone)',
    // The header line. For a text file it is derived from the content; for an
    // image the module reports it back after the fetch, which is the only way
    // either number can be true.
    stats: v?.stats || '',
  };
});

try {
  console.log('a repo PNG addressed through data-view:');
  await page.goto(`${origin}/pages/data-view.html?src=${encodeURIComponent('mehrlander/web-tools@main:' + IMG)}`,
                  { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  let s = await state();
  ok('the image mode is available', (s.modes || []).includes('image'), JSON.stringify(s.modes));
  ok('and it is what opened', s.mode === 'image', JSON.stringify(s));
  ok('the src is a data URI of PNG bytes', s.src.startsWith('data:image/png;base64,'), s.src);
  ok('the bytes decoded to a real raster', s.w > 0 && s.h > 0, `${s.w}x${s.h}`);
  ok('the loading line got out of the way', s.shown === true && s.msg === '(gone)', JSON.stringify(s));
  // The header used to read "58 lines · 53.8 KB" for this file: newline bytes
  // inside the binary, and the size of the mangled text decode. Both false.
  ok('the header states the real pixel size', /^\d+ × \d+/.test(s.stats), s.stats);
  ok('and the real byte size', s.stats.endsWith(`· ${sizeOf(statSync(path.join(root, IMG)).size)}`), s.stats);
  ok('with no line count, which an image has none of', !/lines/.test(s.stats), s.stats);

  console.log('an inline SVG, which needs no fetch:');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">' +
              '<rect width="80" height="40" fill="#22c55e"/></svg>';
  const env = { kind: 'data-view/1', items: [{ name: 'shape.svg', content: svg }] };
  // The payload rides in the address the page is opened at. data-view.html is
  // a redirect into toss-render.html since 2198cc4e5, so a hash set after
  // opening it bare lands on the renderer, which does not read it.
  const gz = gzipSync(JSON.stringify(env)).toString('base64url');
  await page.goto(`${origin}/pages/data-view.html#gz=${gz}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (document.querySelector('[data-img="el"]')?.src || '').startsWith('data:image/svg') && document.querySelector('[data-img="el"]').naturalWidth, null, { timeout: 30000 }).catch(() => {});
  s = await state();
  ok('it opens in the image mode', s.mode === 'image', JSON.stringify(s));
  ok('carried as text, with no fetch', s.src.startsWith('data:image/svg+xml;base64,'), s.src);
  ok('and it drew at its declared size', s.w === 80 && s.h === 40, `${s.w}x${s.h}`);
  // No fetch happened, so there is no honest byte count to report: the pixel
  // size alone, rather than the base64 length dressed up as a file size.
  ok('the header states pixels only', s.stats === '80 × 40', s.stats);

  console.log('a text file is untouched by any of this:');
  await page.goto(`${origin}/pages/data-view.html?src=${encodeURIComponent('mehrlander/web-tools@main:docs/tools.csv')}`,
                  { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  s = await state();
  ok('no image mode is offered', !(s.modes || []).includes('image'), JSON.stringify(s.modes));
  ok('and the default still decides', s.mode === 'table', JSON.stringify(s));
  // 'table', not 'tree': docs/tools.json became docs/tools.csv in PR #441,
  // which updated this address and left the expectation behind. A CSV
  // opening as a table IS the default deciding, so the claim is unchanged
  // and only the shape of the fixture moved. It went unnoticed for five
  // days because these three checks need a browser and so are outside
  // `npm test`, which is the suite CI runs.
} finally {
  await browser.close();
  server.close();
}

console.log(failures.length ? `\n${failures.length} failure(s): ${failures.join(', ')}` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
