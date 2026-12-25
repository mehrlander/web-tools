#!/usr/bin/env node
// The real shared session reader: find a passage, read its exchange, and
// reopen its address. Synthetic records only; no token or network.
// The compact reader's passages, with their copy link, are read in
// activity-session-search-browser.mjs, the view that shows them.
// Run: node node/test/session-find-browser.mjs
// Browser checks stay outside npm test. Screenshots: node/.preview/.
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
let checks = 0;
const ok = (name, condition, detail = '') => {
  checks++;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} ${name}${!condition && detail ? ': ' + detail : ''}`);
  if (!condition) failures.push(name);
};
const at = i => new Date(Date.UTC(2026, 9, 4, 10, i)).toISOString();
const record = {
  schema: 14, short: 'fa12ce34', day: '2026-10-04', started: at(0), ended: at(120),
  opening_ask: 'Recover the discussion behind a change.', exchanges: 12,
  prompts_stored: 12, replies_stored: 12, calls_total: 2,
  repos: [{ name: 'web-tools', branch: 'codex/session-find-example' }],
  files: { 'web-tools/example/session-find.md': { read: 2 } },
  prompts: Array.from({ length: 12 }, (_, i) => ({ at: at(i * 10), text: [
    'Recover the discussion behind a change.',
    'Keep the existing session reader and its card addresses.',
    'Where did we discuss cobalt highlighting? The preview should show the words I actually used.',
    'Make results comfortable to read on a narrow phone.',
    'Preserve the link to the captured record.',
    'What did the assistant recommend for the second example?',
    'Use the same result when opening the page from the app.',
    'The clipboard should preserve the query and exact exchange.',
    'Bring cobalt and orchard together in one useful example.',
    'Keep Unicode source text: İstanbul, café, and 👩🏽‍💻.',
    'Tool output should not be mistaken for our discussion.',
    'Treat literal markup as text: <img src=x onerror=window.__sessionFindInjected=1> harmless-markup '
      + 'unbrokenidentifier'.repeat(20),
  ][i] })),
  replies: Array.from({ length: 12 }, (_, i) => ({ at: at(i * 10 + 5), text:
    i === 5 ? 'The orchard example belongs in the captured assistant reply. A click should open this sixth exchange.'
      : `Reply ${i + 1}. The source stays available in its original conversation and the reader keeps its place.` })),
  calls: [
    { at: at(56), name: 'Bash', ok: true, arg: 'echo checked', body: 'checked' },
    { at: at(106), name: 'Bash', ok: true, arg: 'echo toolonlysignal', body: 'toolonlysignal' },
  ],
};
const gz = zlib.gzipSync(Buffer.from(JSON.stringify(record))).toString('base64url');

const server = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(target);
    res.writeHead(200, { 'content-type': typeFor(rel) }); res.end(body);
  }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
const runtimeErrors = [];
try {
  browser = await launchChromium({ args: ['--no-sandbox', '--ignore-certificate-errors'],
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  for (const width of [1280, 390, 320]) {
    console.log(`\n${width}px`);
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', error => runtimeErrors.push(`${width}: ${error.message}`));
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin)) return route.continue();
      // The gz fixture never needs another repository, including a sibling
      // private checkout the normal render resolver would otherwise serve.
      if (url.startsWith('https://api.github.com/')
          && !url.startsWith('https://api.github.com/repos/mehrlander/web-tools/')) {
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      }
      const resolved = resolveCdn(url, root, null);
      if (resolved.kind === 'continue') return route.abort();
      return route.fulfill({ status: resolved.status || 200, contentType: resolved.contentType,
        body: resolved.kind === 'empty' ? '' : resolved.body });
    });
    const url = `${origin}/pages/session.html#gz=${gz}&find=cobalt%20orchard`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // The matches are the Turns tab's list, filtered (ccd11bba3).
    const rows = () => page.locator('[data-turn-list] [data-turn]').evaluateAll(els => els.map(el => +el.dataset.turn));
    const listed = (n, query) => page.waitForFunction(({ n, query }) =>
      document.querySelectorAll('[data-turn-list] [data-turn]').length === n
        && window.Alpine.$data(document.querySelector('#mount [x-data^="sessionBrief"], .sd-track [x-data^="sessionBrief"]')).findQuery === query, { n, query }, { timeout: 30000 });
    // Whether the list has that row picked and the card in view says the text;
    // `marked` asks for the text inside a passage marked as the match.
    const showing = (row, text, marked = false) => page.waitForFunction(({ row, text, marked }) => {
      const strip = document.querySelector('[data-turn-strip]').getBoundingClientRect();
      if (document.querySelector('[data-turn-list] [aria-selected="true"]')?.dataset.turn !== String(row)) return false;
      return [...document.querySelectorAll('[data-turn-strip] ' + (marked ? '[data-session-prose-match="true"]' : 'p, pre, .prose, [class*="whitespace-pre"]'))]
        .some(el => { const r = el.getBoundingClientRect();
          return el.textContent.includes(text) && r.height > 0 && r.left >= strip.left - 1 && r.right <= strip.right + 1
            && r.bottom > strip.top && r.top < strip.bottom; });
    }, { row, text, marked }, { timeout: 5000 }).then(() => true, () => false);
    const picked = () => page.locator('[data-turn-list] [aria-selected="true"]').getAttribute('data-turn');
    await listed(3, 'cobalt orchard');
    const input = page.locator('.sd-header [data-conversation-find]');
    const query = () => page.evaluate(() => window.Alpine.$data(document.querySelector('#mount [x-data^="sessionBrief"], .sd-track [x-data^="sessionBrief"]')).findQuery);
    const overflow = () => page.evaluate(() => ({ width: innerWidth,
      document: document.documentElement.scrollWidth,
      turns: document.querySelector('[data-session-turns]').scrollWidth,
      box: Math.round(document.querySelector('[data-session-turns]').getBoundingClientRect().width) }));
    ok('address query finds the three source exchanges', JSON.stringify(await rows()) === '[2,5,8]', JSON.stringify(await rows()));
    ok('and the header holds the query and counts them', await input.inputValue() === 'cobalt orchard'
      && (await page.locator('[data-find-count]').textContent()) === '3 turns');
    ok('the card opens on the first match', await showing(2, 'cobalt'), `row ${await picked()}`);
    ok('with the matching passage marked in it', await showing(2, 'cobalt', true));
    await page.screenshot({ path: path.join(shots, `session-find-${width}.png`), fullPage: true });
    const before = await overflow();
    ok('search fits the viewport', before.document <= width + 1 && before.turns <= before.box + 1,
      JSON.stringify(before));

    // Enter and Shift+Enter are the field's own keys for the next match and the
    // one before (session-brief's buildHead).
    await input.press('Enter');
    ok('Enter moves to the next matching exchange', await showing(5, 'orchard'), `row ${await picked()}`);
    await input.press('Shift+Enter');
    ok('Shift+Enter moves back to the first', await showing(2, 'cobalt'), `row ${await picked()}`);

    await page.locator('[data-turn-list] [data-turn="5"]').click();
    ok('a row brings its own exchange', await showing(5, 'The orchard example belongs'), `row ${await picked()}`);
    ok('with the matching reply marked in it', await showing(5, 'orchard', true));
    ok('and the tool details folded', await page.locator('[data-turn-strip] details[open]').count() === 0);

    // The full deck. A wide card's head has a door that opens it at that card; a
    // narrow one leaves the door to the tab row, which opens it at the start.
    const deckAt = () => page.waitForFunction(() => {
      const deck = window.swipeDeck?.top?.()?.deck;
      return deck?.track.children.length >= 12 && Math.round(deck.track.scrollLeft / deck.track.clientWidth) === 5;
    }, null, { timeout: 10000 }).then(() => true, () => false);
    const door = page.locator('[data-turn-strip] [data-swipe-cards]');
    if (width > 640) {
      await door.nth(await door.evaluateAll(els => els.findIndex(e => {
        const r = e.getBoundingClientRect(), strip = e.closest('[data-turn-strip]').getBoundingClientRect();
        return r.width > 0 && r.left >= strip.left && r.right <= strip.right;
      }))).click();
      ok('the card opens the full deck at its own exchange', await deckAt());
    } else {
      await page.locator('[data-at="cards"]').click();
      await page.waitForFunction(() => window.swipeDeck?.top?.()?.deck.track.children.length >= 12);
      await page.evaluate(() => window.swipeDeck.top().deck.go(5));
      ok('the full deck opens from the tab row and reaches the exchange', await deckAt());
    }
    ok('where the matching prose is marked too', await page.waitForFunction(() => {
      const track = window.swipeDeck.top().deck.track, prose = track.children[5].querySelector('[data-session-prose-match="true"]');
      const r = prose?.getBoundingClientRect();
      return !!r && r.height > 0 && r.bottom > 0 && r.top < innerHeight && prose.textContent.includes('orchard');
    }, null, { timeout: 8000 }).then(() => true, () => false));
    await page.goBack();
    await page.waitForFunction(() => (window.swipeDeck?.top?.()?.deck.track.children.length || 0) < 12);
    ok('browser Back returns to the same query and selected turn',
      await query() === 'cobalt orchard' && await picked() === '5', `row ${await picked()}`);

    // The address the page keeps, with the card named: what a shared link says.
    const kept = new URL(page.url()), params = new URLSearchParams(kept.hash.slice(1));
    ok('the address keeps the record and the query', params.get('gz') === gz && params.get('find') === 'cobalt orchard');
    params.set('card', '5');
    kept.hash = params.toString();
    // Through a blank page: a change of fragment alone is not a fresh open.
    await page.goto('about:blank');
    await page.goto(kept.href, { waitUntil: 'domcontentloaded' });
    ok('an address naming a card opens that exchange', await page.waitForFunction(() => {
      const d = window.swipeDeck?.top?.()?.deck;
      return d && Math.round(d.track.scrollLeft / d.track.clientWidth) === 5;
    }, null, { timeout: 30000 }).then(() => true, () => false));
    await page.goto('about:blank');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await listed(3, 'cobalt orchard');

    for (const pane of ['files', 'record', 'turns']) {
      await page.locator(`[data-at="tabs"] [data-at="${pane}"]`).click();
      await page.waitForFunction(p => window.Alpine.$data(document.querySelector('#mount [x-data^="sessionBrief"], .sd-track [x-data^="sessionBrief"]')).pane === p, pane);
    }
    ok('Files and Record return to the preserved conversation search',
      await query() === 'cobalt orchard' && await input.isVisible() && JSON.stringify(await rows()) === '[2,5,8]');
    await input.fill('toolonlysignal');
    await page.waitForFunction(() => window.Alpine.$data(document.querySelector('#mount [x-data^="sessionBrief"], .sd-track [x-data^="sessionBrief"]')).findQuery === 'toolonlysignal');
    ok('tool-only text does not become a conversation hit',
      await page.locator('[data-find-count]').textContent() === '0 turns'
        && await page.getByText('No matching turns', { exact: true }).isVisible());
    await input.fill('harmless-markup');
    await listed(1, 'harmless-markup');
    await showing(11, 'harmless-markup');
    const markup = () => page.locator('[data-session-turns]').evaluate(el => ({
      text: el.textContent, images: el.querySelectorAll('img').length,
      executed: window.__sessionFindInjected || 0 }));
    const safe = await markup();
    ok('source HTML remains literal text', safe.text.includes('<img src=x') && !safe.images && !safe.executed,
      JSON.stringify({ ...safe, text: safe.text.length }));
    const narrow = await overflow();
    ok('long source text wraps without horizontal overflow',
      narrow.document <= width + 1 && narrow.turns <= narrow.box + 1, JSON.stringify(narrow));
    await input.fill('<img');
    await listed(1, '<img');
    await showing(11, '<img');
    const literal = await markup();
    ok('HTML-like query highlights text without creating elements',
      literal.text.includes('<img') && !literal.images && !literal.executed);
    await input.press('Escape');
    await page.waitForFunction(() => !window.Alpine.$data(document.querySelector('#mount [x-data^="sessionBrief"], .sd-track [x-data^="sessionBrief"]')).findQuery);
    await page.waitForFunction(() => document.querySelectorAll('[data-turn-list] [data-turn]').length >= 12);
    ok('Escape clears search, closes the field and restores every turn',
      !(await input.isVisible()) && await page.locator('.sd-header [data-at="find"]').isVisible());
    await context.close();
  }
  ok('no uncaught browser errors', runtimeErrors.length === 0, runtimeErrors.join(' | '));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
console.log(`\n${checks} checks, ${failures.length} failures`);
if (failures.length) process.exitCode = 1;
