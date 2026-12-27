#!/usr/bin/env node
// Real Activity -> Enter -> the floor panel's Sessions results -> the session's
// own reader, using shipping bundles and a wholly synthetic private-registry
// fixture. No external reads or writes. The Search view that once held the
// results, with a reader beside them, is gone (4512e2706).
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { repoRoot } from '../repo-root.mjs';
import { resolveCdn, typeFor, blobSha } from '../render/cdn.mjs';
import { launch as launchChromium } from '../render/chromium.mjs';

const STORE = 'mehrlander/web-tools-private';
const NOW = Date.now(), DAY = 864e5;
const kit = {};
for (const name of ['closing-state.js', 'repo-sessions-cache.js', 'session-index.js'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', name), 'utf8'))(kit);

function record(id, title, body, age = 0, minute = 0) {
  const start = NOW - age * DAY - 6 * 36e5 - minute * 6e4;
  const at = offset => new Date(start + offset * 6e4).toISOString();
  return { schema: 4, short: id, session_id: id + '-fixture', day: at(0).slice(0, 10),
    started: at(0), ended: at(8), opening_ask: title, exchanges: 2,
    files: {}, files_total: 0, repos: [], calls: [], calls_total: 0, tools: {}, tokens: {},
    prompts: [{ at: at(0), text: title }, { at: at(4), text: body }],
    replies: [{ at: at(2), text: 'The initial setup is ready.' },
      { at: at(6), text: 'Source answer for ' + id + ': ' + body }],
  };
}

const scoped = [
  record('a0000001', 'Today conversation', 'The cobalt discussion is in the second exchange.'),
  record('a0000002', 'Metadata fixture', 'This prose has no matching colour.', 0, 1),
  record('a0000003', 'Earlier this week', 'The cobalt discussion belongs to the week.', 3),
  record('a0000004', 'Earlier this month', 'The cobalt discussion belongs to the month.', 9),
  record('a0000005', 'Unicode fixture', 'Coordinate 東京 and C++ with regex[a] literally. <img src=x onerror=window.fixtureInjected=1>', 0, 2),
  record('a0000006', 'Unreadable fixture', 'Unavailable record body.', 0, 3),
];
// A session that worked in a repo the registry hides (the fixture's manifest
// hides fixture-owner/veiled), found only by its own term.
const veiled = record('a0000008', 'Veiled fixture', 'The ochre discussion happened in a hidden repo.', 0, 5);
veiled.repos = [{ name: 'veiled' }];
scoped.push(veiled);
const notification = record('a0000007', 'Captured notification fixture', 'Ghostterm came from a peer notification.', 0, 4);
notification.prompts[1].origin = 'peer';
notification.replies[1].text = 'The reader excludes the peer notification from captured user discussion.';
scoped.push(notification);

function fixture(records, { metadata = false, fail = [], hold = [] } = {}) {
  const rows = records.map(r => kit.RepoSessionsCache.summarize(r, r.short));
  // The deployed monthly index is ASCII-only. Metadata supplies this global
  // candidate; the original reader then proves Unicode and punctuation match
  // as literal source text, without claiming the index stores those terms.
  const unicode = rows.find(r => r.id === 'a0000005');
  if (unicode) unicode.title = 'Unicode 東京 regex[a]';
  if (metadata) {
    rows.find(r => r.id === 'a0000002').title = 'Cobalt metadata only';
    rows.find(r => r.id === 'a0000006').title = 'Cobalt unreadable record';
  }
  const months = [...new Set(records.map(r => r.day.slice(0, 7)))];
  const files = {
    'state/sessions.json': JSON.stringify({ generatedAt: new Date(NOW).toISOString(), rows }),
    // The registry's own entry, where the app reads the hidden list from.
    'state/configs.json': JSON.stringify({ generatedAt: new Date(NOW).toISOString(),
      repos: { [STORE]: { config: { estate: false, hidden: ['fixture-owner/veiled'] } } } }),
    'state/activity.json': JSON.stringify({ generatedAt: new Date(NOW).toISOString(), repos: {} }),
    '.web-tools.json': JSON.stringify({ estate: false, hidden: ['fixture-owner/veiled'] }),
    'notes/notes.jsonl': '',
    // The follow-up's rollup: a summary on a cached row, and one session the
    // cache does not hold, which search reaches through its light row.
    'state/session-topics.json': JSON.stringify({ sessions: {
      a0000003: { day: records.find(r => r.short === 'a0000003')?.day, title: 'Week title', summary: 'A summary naming viridian.' },
      e0000001: { day: new Date(NOW - 70 * DAY).toISOString().slice(0, 10), title: 'Outside the cache', summary: 'An older viridian session.' },
    } }),
    ...Object.fromEntries(records.map(r => [kit.RepoSessionsCache.pathOf({ id: r.short, day: r.day }), JSON.stringify(r)])),
    ...Object.fromEntries(months.map(month => [
      kit.SessionIndex.shardPath(month), JSON.stringify(kit.SessionIndex.buildShard(Object.fromEntries(
        records.filter(r => r.day.startsWith(month)).map(r => [r.short, kit.SessionIndex.tokens(Object.values(kit.SessionIndex.turnsByMonth(r, month)).map(e => e.text).join('\n'))])))),
    ])),
  };
  const failed = new Set(fail), gates = new Map();
  for (const id of hold) {
    let release, complete, begin;
    const promise = new Promise(resolve => { release = resolve; });
    const done = new Promise(resolve => { complete = resolve; });
    const started = new Promise(resolve => { begin = resolve; });
    gates.set(id, { promise, release, done, complete, started, begin });
  }
  return { records, rows, files, failed, gates, reads: [], writes: [] };
}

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
let browser, debugPage, checks = 0;
const errors = [], fixtures = [];
const check = (name, value) => { assert.ok(value, name); checks++; console.log('ok   ' + name); };
const routeUrl = params => origin + '/app/index.html?' + new URLSearchParams(params);
const HIT = '[data-fab-search-hit]';
const resultIds = page => page.locator(HIT).evaluateAll(els => els.map(el => el.dataset.key.replace(/^s:/, '')));
const hit = (page, id) => page.locator('[data-fab-search-hit][data-key="s:' + id + '"]');
const params = page => new URL(page.url()).searchParams;
async function within(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out: ' + label)), 45000);
    })]);
  } finally { clearTimeout(timer); }
}

async function openPage(f, viewport, address) {
  fixtures.push(f);
  const context = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(() => {
    window.__fixtureHistory = [];
    for (const name of ['pushState', 'replaceState']) {
      const original = history[name].bind(history);
      history[name] = function (...args) {
        const result = original(...args);
        window.__fixtureHistory.push({ action: name, url: location.search, length: history.length });
        return result;
      };
    }
    addEventListener('popstate', () => window.__fixtureHistory.push({ action: 'pop', url: location.search, length: history.length }));
    localStorage.setItem('ghToken', 'synthetic-browser-fixture');
    // Keep the read-only fixture independent of the five-minute traffic writer.
    localStorage.setItem('trafficLog:off', '1');
    // These timestamps suppress the periodic writer, but seed no cached data:
    // both the session rows and the discussion index start completely cold.
    for (const key of ['wt:configCacheCheckedAt', 'wt:activityCacheCheckedAt', 'wt:sessionsCacheCheckedAt'])
      localStorage.setItem(key, String(Date.now() + 3600000));
  });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() !== 'GET') {
      // A GraphQL read is a POST too. Refused here, the page reads file by file.
      const asks = url.pathname === '/graphql' && /^\s*(query\b|\{)/.test(request.postDataJSON()?.query || '');
      if (!asks) f.writes.push(request.method() + ' ' + url.pathname);
      return route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"fixture is read-only"}' });
    }
    if (url.origin === origin) return route.continue();
    const json = (value, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
    if (url.hostname === 'api.github.com') {
      if (url.pathname === '/user') return json({ login: 'fixture-reader' });
      if (url.pathname === '/user/repos') return json([]);
      const prefix = '/repos/' + STORE;
      if (url.pathname === prefix) return json({ full_name: STORE, default_branch: 'main', private: true });
      if (url.pathname.startsWith(prefix + '/contents/')) {
        const name = decodeURIComponent(url.pathname.slice((prefix + '/contents/').length));
        f.reads.push(name);
        const id = name.match(/-([a-f0-9]{8})\.json$/)?.[1];
        const gate = f.gates.get(id) || f.gates.get(name);
        if (gate) { gate.begin(); await gate.promise; }
        if (id && f.failed.has(id)) return json({ message: 'Synthetic record unavailable' }, 503);
        if (Object.hasOwn(f.files, name)) {
          const bytes = Buffer.from(f.files[name]);
          if (/vnd\.github\.raw/.test(request.headers().accept || '')) await route.fulfill({ status: 200, body: bytes });
          else await json({ encoding: 'base64', content: bytes.toString('base64'), sha: blobSha(bytes), size: bytes.length });
          gate?.complete();
          return;
        }
        return json({ message: 'Not found' }, 404);
      }
      if (url.pathname.startsWith(prefix + '/git/trees/')) return json({ truncated: false,
        tree: Object.keys(f.files).map(p => ({ type: 'blob', path: p, sha: blobSha(Buffer.from(f.files[p])) })) });
      return json({ message: 'Not found' }, 404);
    }
    const resolved = resolveCdn(url.href, repoRoot);
    if (resolved.kind === 'fulfill') return route.fulfill({ status: resolved.status || 200, contentType: resolved.contentType, body: resolved.body });
    return route.abort();
  });
  const page = await context.newPage();
  debugPage = page;
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(address);
  return { page, context };
}

// The Activity filter is the header's find pill: the pane's own box is hidden
// (data-find-hoist), so the term is typed where a reader types it. Blurring
// closes the bar without pressing Enter, which opens the results in the floor.
async function filterActivity(page, text) {
  const box = page.locator('#find-pill-box');
  await page.waitForFunction(() => { const el = window.Alpine && document.querySelector('[x-data^="findPill"]'); return el && Alpine.$data(el).has; });
  await box.focus();
  await box.fill(text);
  return box;
}

// The floor panel's Sessions answer to a query, settled, with that many rows.
async function readyResults(page, query, count) {
  await page.waitForFunction(({ query, count, HIT }) => {
    const p = new URLSearchParams(location.search);
    return p.get('floor') === 'search' && p.get('floor.group') === 'sessions' && p.get('floor.q') === query
      && document.querySelector('[data-fab-search-list]')?.checkVisibility()
      && document.querySelectorAll(HIT).length === count;
  }, { query, count, HIT }, { timeout: 45000 });
}
async function ask(page, query, count) {
  const box = page.locator('[data-fab-search-head] input').filter({ visible: true }).first();
  await box.fill(query);
  await box.press('Enter');
  await readyResults(page, query, count);
}
// The session's reader over the floor, with its record read or refused.
async function readyRecord(page, id, error = false) {
  await page.waitForFunction(({ id, error }) => new URLSearchParams(location.search).get('item') === id
    && [...document.querySelectorAll('[x-data^="sessionBrief("]')].some(el => {
      const d = Alpine.$data(el); return d.shortId === id && (error ? !!d.err : !!d.record) && el.checkVisibility(); }),
  { id, error }, { timeout: 45000 });
}
const reader = (page, id) => page.evaluate(id => {
  const el = [...document.querySelectorAll('[x-data^="sessionBrief("]')].find(e => Alpine.$data(e).shortId === id && e.checkVisibility());
  const d = Alpine.$data(el);
  return { query: d.findQuery, hits: d.findResult.hits.map(h => h.card), pane: d.pane, text: el.innerText,
    images: el.querySelectorAll('img[src="x"]').length };
}, id);

async function activityScenario(viewport) {
  const f = fixture(scoped, { metadata: true, fail: ['a0000006'] });
  const { page, context } = await openPage(f, viewport, routeUrl({ view: 'sessions' }));
  const estate = page.locator('[x-data="estate()"]');
  await (await filterActivity(page, 'cobalt')).blur();
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data="estate()"]');
    return el && Alpine.$data(el).sessionNodes.length === 3;
  }, null, { timeout: 45000 });
  check('cold Activity discussion stays in Day', params(page).get('view') === 'sessions' && !params(page).has('ascope'));
  check('the pane has no discussion switch', await page.locator('[data-session-discussion]').count() === 0);
  check('cold discussion fetched its index', f.reads.some(p => p.startsWith('state/sessions-index/')));
  check('Activity matches without reading full records', !f.reads.some(p => p.startsWith('sessions/')));
  const ids = () => estate.evaluate(el => Alpine.$data(el).sessionNodes.map(n => n.id));
  assert.deepEqual(new Set(await ids()), new Set(['a0000001', 'a0000002', 'a0000006'])); checks++;
  await estate.getByRole('button', { name: /^Time scope/ }).click();
  await estate.getByRole('menuitemradio', { name: /^7 days/ }).click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get('ascope') === 'week');
  assert.deepEqual(new Set(await ids()), new Set(['a0000001', 'a0000002', 'a0000003', 'a0000006'])); checks++;
  check('Week remains strict while discussion includes older matches', !(await ids()).includes('a0000004'));
  check('Activity ' + viewport.width + ' has no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(process.env.SHOTS, 'activity-discussion-' + viewport.width + '.png') });
  }
  await page.locator('#find-pill-box').press('Enter');
  await readyResults(page, 'cobalt', 4);
  check('Enter keeps Activity in place and hands its query to the floor', params(page).get('view') === 'sessions'
    && params(page).get('aq') === 'cobalt' && params(page).get('floor.sscope') === 'Week' && params(page).has('floor.sset'));
  const marker = page.locator('[data-fab-search-session-scope]');
  check('the held scope is marked over the list', await marker.isVisible() && /Activity · Week/.test(await marker.textContent()));
  assert.deepEqual(new Set(await resultIds(page)), new Set(['a0000001', 'a0000002', 'a0000003', 'a0000006'])); checks++;
  check('each row says where it matched', /said in the conversation/.test(await hit(page, 'a0000001').innerText())
    && /title: Cobalt metadata only/.test(await hit(page, 'a0000002').innerText()));
  check('the results still read no full record', !f.reads.some(p => p.startsWith('sessions/')));
  await page.reload();
  await readyResults(page, 'cobalt', 4);
  check('reloading keeps the query, its scope and its rows', await marker.isVisible() && params(page).get('floor.sscope') === 'Week');
  await hit(page, 'a0000006').locator('button').first().click();
  await readyRecord(page, 'a0000006', true);
  check('a record that cannot be read says so and keeps its identity', params(page).get('item') === 'a0000006'
    && /unavailable|could not|failed|503/i.test((await reader(page, 'a0000006')).text));
  await page.goBack();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('item'));
  await readyResults(page, 'cobalt', 4);
  check('Back returns to Activity over the same results', params(page).get('aq') === 'cobalt' && params(page).get('ascope') === 'week');
  await hit(page, 'a0000001').locator('button').first().click();
  await readyRecord(page, 'a0000001');
  await page.waitForFunction(() => new URLSearchParams(location.search).get('find') === 'cobalt');
  const passage = page.locator('[data-session-match="1"]').filter({ visible: true });
  await passage.waitFor({ timeout: 15000 });
  // On a phone the panel covers the passages, so it is put away to read them.
  if (viewport.width < 640) await page.getByRole('button', { name: 'Put the floor panel away', exact: true }).click();
  const matched = await reader(page, 'a0000001');
  check('a result opens its session on the passages the query matched', matched.query === 'cobalt'
    && JSON.stringify(matched.hits) === '[1]' && /The cobalt discussion is in the second/.test(await passage.innerText()));
  await passage.getByRole('button', { name: 'Copy link to exchange 2', exact: true }).click();
  await passage.getByRole('button', { name: 'Exchange link copied', exact: true }).waitFor();
  const copied = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
  check('the copied link names the record, the exchange and the query', copied.get('card') === '1'
    && copied.get('find') === 'cobalt' && copied.get('gh')?.endsWith('-a0000001.json'));
  await passage.getByRole('button', { name: 'Read exchange 2', exact: true }).click();
  await page.waitForFunction(() => window.swipeDeck.stack.length === 1);
  check('a passage opens its actual exchange', await page.evaluate(() => window.swipeDeck.top().deck.active()) === 1);
  await page.goBack();
  await page.waitForFunction(() => window.swipeDeck.stack.length === 0);
  check('Back from the exchange returns to the same session', params(page).get('item') === 'a0000001');
  await context.close();
}

// Widened, every session at every scope, on its row and its conversation.
async function resultsScenario(viewport) {
  const f = fixture(scoped, { metadata: true });
  const { page, context } = await openPage(f, viewport, routeUrl({ view: 'sessions' }));
  const label = 'results ' + viewport.width;
  await (await filterActivity(page, 'cobalt')).press('Enter');
  await readyResults(page, 'cobalt', 3);
  check(label + ' the results are held to the Activity scope', params(page).get('floor.sscope') === 'Day');
  await page.locator('[data-fab-search-session-widen]').click();
  await readyResults(page, 'cobalt', 5);
  check(label + ' widening searches every session', !params(page).has('floor.sset') && !params(page).has('floor.sscope')
    && !(await page.locator('[data-fab-search-session-scope]').isVisible()));
  assert.deepEqual(new Set(await resultIds(page)), new Set(['a0000001', 'a0000002', 'a0000003', 'a0000004', 'a0000006'])); checks++;
  check(label + ' has no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(process.env.SHOTS, 'results-' + viewport.width + '.png') });
  }
  // The rollup: a summary on a cached row, and a session the cache dropped.
  await ask(page, 'viridian', 2);
  assert.deepEqual(new Set(await resultIds(page)), new Set(['a0000003', 'e0000001'])); checks++;
  check(label + ' a summary answers, and is quoted', /summary: A summary naming viridian/.test(await hit(page, 'a0000003').innerText()));
  check(label + ' a session outside the cache is listed by its rollup title', /Outside the cache/.test(await hit(page, 'e0000001').innerText()));
  // Literal text: another script, and characters a pattern would read.
  await ask(page, '東京', 1);
  check(label + ' a Unicode query finds its session', (await resultIds(page))[0] === 'a0000005');
  await ask(page, 'regex[a]', 1);
  check(label + ' query metacharacters stay literal', (await resultIds(page))[0] === 'a0000005');
  await hit(page, 'a0000005').locator('button').first().click();
  await readyRecord(page, 'a0000005');
  const literal = await reader(page, 'a0000005');
  check(label + ' the reader finds the same literal text', literal.query === 'regex[a]' && JSON.stringify(literal.hits) === '[1]');
  check(label + ' captured HTML cannot inject an element', !literal.images && await page.evaluate(() => !window.fixtureInjected));
  await page.goBack();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('item'));
  await readyResults(page, 'regex[a]', 1);
  check(label + ' Back returns to Activity with its filter', params(page).get('aq') === 'cobalt');
  await context.close();
}

// A record that arrives late must not take the place of the session picked since.
async function staleRecordScenario() {
  const f = fixture(scoped, { metadata: true, hold: ['a0000001'] });
  const { page, context } = await openPage(f, { width: 1280, height: 900 },
    routeUrl({ view: 'sessions', aq: 'cobalt', floor: 'search', 'floor.q': 'cobalt', 'floor.group': 'sessions' }));
  await readyResults(page, 'cobalt', 5);
  await hit(page, 'a0000001').locator('button').first().click();
  await within(f.gates.get('a0000001').started, 'the held first record request');
  await hit(page, 'a0000003').locator('button').first().click();
  await readyRecord(page, 'a0000003');
  f.gates.get('a0000001').release();
  await within(f.gates.get('a0000001').done, 'the old record completion');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await readyRecord(page, 'a0000003');
  check('late record completion cannot replace the picked session', params(page).get('item') === 'a0000003');
  await context.close();
}

// The registry's hidden list holds here as it does on the Sessions pane. Last,
// so a failure in it leaves every other claim read.
async function hiddenScenario() {
  const f = fixture(scoped, { metadata: true });
  const { page, context } = await openPage(f, { width: 1280, height: 900 }, routeUrl({ view: 'sessions', aq: 'ochre', ascope: 'all' }));
  await page.waitForFunction(() => { const el = document.querySelector('[x-data="estate()"]');
    const d = el && Alpine.$data(el); return d && d.activityQuery === 'ochre' && !d.sessionSearchPending && d.allSessionRows.length; }, null, { timeout: 45000 });
  check('the Sessions pane leaves out a session that worked in a hidden repo',
    await page.locator('[x-data="estate()"]').evaluate(el => !Alpine.$data(el).sessionNodes.some(n => n.id === 'a0000008')));
  await page.evaluate(q => { const u = new URL(location.href); u.searchParams.set('floor', 'search'); u.searchParams.set('floor.q', q);
    u.searchParams.set('floor.group', 'sessions'); location.href = u.href; }, 'discussion');
  await page.waitForFunction(HIT => document.querySelectorAll(HIT).length >= 4, HIT, { timeout: 45000 });
  await hit(page, 'a0000004').waitFor();
  check('and so do the floor\'s results', !(await resultIds(page)).includes('a0000008'));
  await context.close();
}

async function staleQueryScenario() {
  const shards = [...new Set(scoped.map(r => kit.SessionIndex.shardPath(r.day.slice(0, 7))))];
  const f = fixture(scoped, { metadata: true, hold: shards });
  const { page, context } = await openPage(f, { width: 1280, height: 900 },
    routeUrl({ view: 'sessions', aq: 'cobalt', discussion: '1' }));
  await within(Promise.race([...f.gates.values()].map(gate => gate.started)), 'the held discussion index request');
  await page.waitForFunction(() => !!document.querySelector('[x-data="estate()"] [data-find-input][data-find-busy]'));
  check('a held discussion search marks the find box busy', true);
  await (await filterActivity(page, '東京')).blur();
  await page.waitForFunction(() => new URLSearchParams(location.search).get('aq') === '東京');
  for (const gate of f.gates.values()) gate.release();
  await within(Promise.all([...f.gates.values()].map(gate => gate.done)), 'the superseded index reads to finish');
  await page.waitForFunction(() => {
    const d = Alpine.$data(document.querySelector('[x-data="estate()"]'));
    return !d.sessionSearchPending && d.discussionQuery === '東京'
      && d.sessionNodes.length === 1 && d.sessionNodes[0].id === 'a0000005';
  }, null, { timeout: 45000 });
  check('a stale cold-index request cannot republish the old Activity query', params(page).get('aq') === '東京');
  check('a settled search clears the busy mark', !(await page.locator('[x-data="estate()"] [data-find-input][data-find-busy]').count()));
  check('a retired discussion=1 link opens and is not written back', !params(page).has('discussion'));
  check('cold query replacement does not read every record', !f.reads.some(p => p.startsWith('sessions/')));
  await context.close();
}

async function overflowScenario(viewport) {
  const base = Array.from({ length: kit.RepoSessionsCache.ROW_CAP }, (_, i) =>
    record('d' + i.toString(16).padStart(7, '0'), 'Cached session ' + i, 'Ordinary recorded prose.', 0, i % 40));
  const overflow = [record('aaaaaaaaaaaaaaaa', 'Uncached recent', 'Overflowneedle conversation.', 1),
    record('bbbbbbbbbbbbbbbb', 'Uncached older', 'Overflowneedle conversation.', 70)];
  const f = fixture([...base, ...overflow]);
  f.files['state/sessions.json'] = JSON.stringify({ generatedAt: new Date(NOW).toISOString(), rows: f.rows.slice(0, base.length), cappedV: kit.RepoSessionsCache.ROW_V,
    capped: Object.fromEntries(overflow.map(r => {
      const file = kit.RepoSessionsCache.pathOf({ id: r.short, day: r.day });
      return [file, blobSha(Buffer.from(f.files[file]))];
    })) });
  const { page, context } = await openPage(f, viewport,
    routeUrl({ view: 'sessions', aq: 'overflowneedle', discussion: '1', ascope: 'all' }));
  const estate = page.locator('[x-data="estate()"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data="estate()"]');
    const d = el && Alpine.$data(el);
    return d && !d.sessionSearchPending && d.sessionNodes.length === 2;
  }, null, { timeout: 45000 });
  check('overflow ' + viewport.width + ' shows both indexed identities without topic rows',
    await estate.locator('[data-session-light-row]').count() === 2);
  check('overflow metadata stays explicitly unavailable',
    /Session details unavailable until opened/.test(await estate.locator('[data-session-light-row]').first().textContent()));
  check('overflow source summaries remain capped', await estate.evaluate(el => Alpine.$data(el).allSessionRows.length) === base.length);
  check('overflow discovery reads no session records or chunks', !f.reads.some(file => file.startsWith('sessions/')));
  check('overflow ' + viewport.width + ' has no horizontal overflow',
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(process.env.SHOTS, 'session-overflow-' + viewport.width + '.png') });
  }
  await (await filterActivity(page, '')).blur();
  await page.waitForFunction(() => {
    const d = Alpine.$data(document.querySelector('[x-data="estate()"]'));
    return !d.activityQuery.trim() && !d.discussionRows_.length;
  });
  check('clearing overflow query removes projected rows', await estate.locator('[data-session-light-row]').count() === 0);
  await context.close();
}

try {
  const launchErrors = [];
  for (const option of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { browser = await launchChromium({ headless: true, ...option }); break; }
    catch (error) { launchErrors.push(error.message); }
  }
  assert.ok(browser, 'Chromium, Chrome or Edge must launch:\n' + launchErrors.join('\n'));
  const part = process.env.ACTIVITY_SEARCH_PART;
  if (part === 'overflow') {
    await overflowScenario({ width: 1280, height: 900 });
    await overflowScenario({ width: 390, height: 844 });
  }
  if (part !== 'search' && part !== 'overflow') {
    await activityScenario({ width: 1280, height: 900 });
    await activityScenario({ width: 390, height: 844 });
    await staleQueryScenario();
  }
  if (part !== 'activity' && part !== 'overflow') {
    await resultsScenario({ width: 1280, height: 900 });
    await resultsScenario({ width: 390, height: 844 });
    await staleRecordScenario();
    await hiddenScenario();
  }
  assert.deepEqual(fixtures.flatMap(f => f.writes), [], 'the browser made no writes');
  assert.deepEqual(errors, [], 'the browser emitted no runtime errors');
  console.log('CHECK OK activity-session-search-browser (' + checks + ' checks)');
} catch (error) {
  if (debugPage && !debugPage.isClosed()) console.error(await debugPage.evaluate(() => ({
    url: location.href, text: document.body.innerText.slice(-4500),
    results: [...document.querySelectorAll('[data-fab-search-hit]')].map(el => el.innerText),
    readers: [...document.querySelectorAll('[x-data^="sessionBrief("]')].map(el => {
      const d = Alpine.$data(el); return { id: d.shortId, query: d.findQuery, loaded: !!d.record, err: d.err, hits: d.findResult?.hits.length };
    }),
    history: window.__fixtureHistory,
  })));
  console.error(errors);
  throw error;
} finally {
  for (const f of fixtures) for (const gate of f.gates.values()) gate.release();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
