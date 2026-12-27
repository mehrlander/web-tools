#!/usr/bin/env node
// Real app navigation, with the shipping search/index/reader and synthetic
// GitHub responses. No private data or network access. Browser-only by design.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { repoRoot } from '../repo-root.mjs';
import { resolveCdn, typeFor, blobSha } from '../render/cdn.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const store = 'mehrlander/web-tools-private';
const day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
const at = minute => day + 'T12:' + String(minute).padStart(2, '0') + ':00Z';
const record = (id, label) => ({ schema: 4, short: id, session_id: id + '-fixture', day,
  started: at(0), ended: at(20), opening_ask: label, exchanges: 3,
  files: {}, files_total: 0, repos: [], calls: [], calls_total: 0, tools: {}, tokens: {},
  prompts: [{ at: at(0), text: label }, { at: at(5), text: 'Investigate the cache needle.' },
    { at: at(10), text: 'Check the retry boundary.' }],
  replies: [{ at: at(2), text: 'The initial setup is ready.' },
    { at: at(7), text: 'The cache needle is in the second exchange.' },
    { at: at(12), text: 'The retry boundary is in the third exchange.' }],
});
const records = [record('aaa11111', 'First browser fixture'), record('bbb22222', 'Second browser fixture')];
const kit = {};
for (const file of ['closing-state.js', 'repo-sessions-cache.js', 'session-index.js']) {
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', file), 'utf8'))(kit);
}
const rows = records.map(r => kit.RepoSessionsCache.summarize(r, r.short));
const files = {
  'state/sessions.json': JSON.stringify({ generatedAt: at(20), rows }),
  ['state/sessions-index/' + month + '.json']: JSON.stringify(kit.SessionIndex.buildShard(
    Object.fromEntries(records.map(r => [r.short, kit.SessionIndex.tokens(Object.values(kit.SessionIndex.turnsByMonth(r, month)).map(e => e.text).join('\n'))])))),
  'state/configs.json': JSON.stringify({ generatedAt: at(20), repos: {} }),
  'state/activity.json': JSON.stringify({ generatedAt: at(20), repos: {} }),
  '.web-tools.json': JSON.stringify({ estate: false }),
  'notes/notes.jsonl': '',
  ...Object.fromEntries(records.map(r => [kit.RepoSessionsCache.pathOf({ id: r.short, day }), JSON.stringify(r)])),
};
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://fixture').pathname;
  const target = path.resolve(repoRoot, '.' + decodeURIComponent(pathname));
  if (!target.startsWith(repoRoot + path.sep) || !existsSync(target)) {
    res.writeHead(404); return res.end('Not found');
  }
  res.writeHead(200, { 'content-type': typeFor(target) }); res.end(readFileSync(target));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser, debugPage;
const errors = [], writes = [];
const check = (name, condition) => { assert.ok(condition, name); console.log('ok   ' + name); };
try {
  const launchErrors = [];
  for (const option of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { browser = await launchChromium({ headless: true, ...option }); break; }
    catch (e) { launchErrors.push(e.message); }
  }
  assert.ok(browser, 'Could not launch a browser: ' + launchErrors.join('\n'));
  for (const [label, width, height] of [['desktop', 1400, 900], ['phone', 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(() => {
      localStorage.setItem('ghToken', 'synthetic-browser-fixture');
      for (const key of ['wt:configCacheCheckedAt', 'wt:activityCacheCheckedAt', 'wt:sessionsCacheCheckedAt'])
        localStorage.setItem(key, String(Date.now() + 3600000));
    });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== 'GET') {
        writes.push(request.method() + ' ' + url.pathname);
        return route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"fixture is read-only"}' });
      }
      if (url.origin === origin) return route.continue();
      const json = (value, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
      if (url.hostname === 'api.github.com') {
        if (url.pathname === '/user') return json({ login: 'fixture-reader' });
        if (url.pathname === '/user/repos') return json([]);
        const prefix = '/repos/' + store;
        if (url.pathname === prefix) return json({ full_name: store, default_branch: 'main', private: true });
        if (url.pathname.startsWith(prefix + '/contents/')) {
          const name = decodeURIComponent(url.pathname.slice((prefix + '/contents/').length));
          if (Object.hasOwn(files, name)) {
            const bytes = Buffer.from(files[name]);
            if (/vnd\.github\.raw/.test(request.headers().accept || ''))
              return route.fulfill({ status: 200, body: bytes });
            return json({ encoding: 'base64', content: bytes.toString('base64'), sha: blobSha(bytes), size: bytes.length });
          }
          return json({ message: 'Not found' }, 404);
        }
        if (url.pathname.startsWith(prefix + '/git/trees/'))
          return json({ truncated: false, tree: Object.keys(files).map(p => ({ type: 'blob', path: p, sha: blobSha(Buffer.from(files[p])) })) });
        if (url.pathname.startsWith(prefix + '/')) return json({ message: 'Not found' }, 404);
      }
      const resolved = resolveCdn(url.href, repoRoot);
      if (resolved.kind === 'fulfill') return route.fulfill({ status: resolved.status || 200, contentType: resolved.contentType, body: resolved.body });
      if (url.hostname === 'api.github.com') return json({ message: 'Not found' }, 404);
      return route.abort();
    });
    const page = await context.newPage();
    debugPage = page;
    page.on('pageerror', error => errors.push(label + ': ' + error.message));
    // Search now has its own coordinated inline reader (covered by
    // activity-session-search-browser). This harness exercises the session
    // reader beside the Sessions list, and its per-session find.
    await page.goto(origin + '/app/index.html?view=sessions&session=aaa11111&find=needle');
    // The find field is in the reader's header, in place of the title
    // (8b159dd96); its matches are the Turns tab's list, filtered (ccd11bba3).
    const field = page.getByRole('textbox', { name: 'Find in conversation' }).filter({ visible: true });
    const inAddress = (item, find) => page.waitForFunction(([item, find]) => {
      const q = new URLSearchParams(location.search);
      return q.get('item') === item && q.get('find') === find;
    }, [item, find]);
    // Whether the session's list of turns holds just `turn`, and its query is this.
    const listed = (short, query, turn) => page.waitForFunction(([short, query, turn]) => {
      const el = [...document.querySelectorAll('[x-data^="sessionBrief(window."]')].find(e => Alpine.$data(e).shortId === short);
      return el && Alpine.$data(el).findQuery === query
        && [...el.querySelectorAll('[data-turn-list] [data-turn]')].map(e => e.dataset.turn).join() === turn;
    }, [short, query, turn], { timeout: 10000 }).then(() => true, () => false);
    const pick = short => page.locator('[data-srow="' + short + '"]').click();
    check(label + ' the requested query lists its one matching turn', await listed('aaa11111', 'needle', '1'));
    check(label + ' Activity carries the requested query into the reader', new URL(page.url()).searchParams.get('find') === 'needle');
    check(label + ' the header shows the find field holding it', await field.count() === 1 && await field.inputValue() === 'needle');
    await field.fill('retry');
    await inAddress('aaa11111', 'retry');
    check(label + ' a new query lists its own match', await listed('aaa11111', 'retry', '2'));
    const length = await page.evaluate(() => history.length);
    await field.fill('cache');
    await inAddress('aaa11111', 'cache');
    check(label + ' changing query replaces history', await page.evaluate(() => history.length) === length);
    await listed('aaa11111', 'cache', '1');
    // The conversation as cards: a wide card's head has a door that opens it at
    // that card; a narrow one leaves the door to the tab row.
    if (width > 640) await page.locator('[data-turn-strip] [data-swipe-cards]').filter({ visible: true }).first().click();
    else await page.locator('[data-at="cards"]').filter({ visible: true }).first().click();
    await page.waitForFunction(() => window.swipeDeck.stack.length > 0);
    await page.waitForTimeout(500);
    check(label + ' opens the conversation, and only that', await page.evaluate(() => window.swipeDeck.stack.length) === 1);
    if (width > 640) check(label + ' at the matching exchange', await page.evaluate(() => window.swipeDeck.stack[0].deck.active()) === 1);
    await page.goBack();
    await page.waitForFunction(() => window.swipeDeck.stack.length === 0);
    check(label + ' Back returns to query results', await field.inputValue() === 'cache' && await listed('aaa11111', 'cache', '1'));
    await pick('bbb22222');
    await inAddress('bbb22222', null);
    check(label + ' a neighbouring session has no inherited query', !new URL(page.url()).searchParams.has('find'));
    check(label + ' and its find field is closed', await field.count() === 0);
    await page.locator('[data-at="find"]').filter({ visible: true }).click();
    await field.fill('retry');
    await inAddress('bbb22222', 'retry');
    check(label + ' the icon opens it, and it searches that session', await listed('bbb22222', 'retry', '2'));
    await pick('aaa11111');
    await inAddress('aaa11111', 'cache');
    check(label + ' returning restores that session query', await field.inputValue() === 'cache');
    await pick('bbb22222');
    await inAddress('bbb22222', 'retry');
    check(label + ' the second session retains its independent query', await field.inputValue() === 'retry');
    await pick('aaa11111');
    await inAddress('aaa11111', 'cache');
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SHOTS, 'session-search-' + label + '.png') });
    }
    await page.goto(origin + '/app/index.html?view=sessions&session=aaa11111&find=retry');
    check(label + ' cold deep link opens the requested query', await listed('aaa11111', 'retry', '2') && await field.inputValue() === 'retry');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(label + ' has no horizontal overflow', overflow <= 1);
    await context.close();
  }
  assert.deepEqual(writes, [], 'the browser test made no writes');
  assert.deepEqual(errors, [], 'the browser emitted no runtime errors');
  console.log('CHECK OK session-search-browser');
} catch (error) {
  if (debugPage && !debugPage.isClosed()) console.error(await debugPage.evaluate(() => ({
    url: location.href, text: document.body.innerText.slice(-3000),
    sessions: [...document.querySelectorAll('[x-data^="sessionBrief"]')].map(el => {
      const d = Alpine.$data(el); return { id: d.shortId, query: d.findQuery, error: d.err, loaded: !!d.record };
    }),
  })));
  console.error(errors);
  throw error;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
