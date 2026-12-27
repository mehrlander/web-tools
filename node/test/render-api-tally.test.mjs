// The GitHub API tally a headless render prints (node/render/api-tally.mjs):
// the line's format, how the shared routing path counts each disposition, and
// the exit behavior. Also the rule that decides whether a request may go live
// (SHOT_LIVE_API, node/render/cdn.mjs), as each caller applies it.
// Browser-free and offline: no request leaves the process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { formatLine, parseLine, peekTally, noteRate, noteApi, watchPage, forwardTally, PREFIX } from '../render/api-tally.mjs';
import { relayLiveReads, resolveCdn, REPO } from '../render/cdn.mjs';
import { liveFetch } from '../render/live-proxy.mjs';
import { guardAndRecord } from '../render/net-harness.mjs';

const TALLY = pathToFileURL(path.join(repoRoot, 'node/render/api-tally.mjs')).href;
const delta = (before, after) => Object.fromEntries(Object.keys(after.counts).map(k => [k, after.counts[k] - before.counts[k]]));

const USER = 'https://api.github.com/user';                 // no local rule answers it
const OWN = `https://api.github.com/repos/${REPO}`;          // answered from the checkout
// Run fn with SHOT_LIVE_API set to `value` (undefined: unset) and the git answers off.
async function withLive(value, fn) {
  const kept = ['SHOT_LIVE_API', 'SHOT_GIT_API'].map(k => [k, process.env[k]]);
  delete process.env.SHOT_GIT_API;
  if (value === undefined) delete process.env.SHOT_LIVE_API; else process.env.SHOT_LIVE_API = value;
  try { return await fn(); }
  finally { for (const [k, v] of kept) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

test('the line has a fixed prefix, every field in a fixed order, and parses back', () => {
  assert.equal(formatLine({}), 'render-api: renders=0 local=0 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-');
  const t = { renders: 1, counts: { local: 412, 'live-proxy': 0, 'live-anon': 3, blocked: 2 },
              rate: { resource: 'core', remaining: 14463, limit: 15000 }, anonRate: { resource: 'core', remaining: 57, limit: 60 } };
  const line = formatLine(t);
  assert.equal(line, 'render-api: renders=1 local=412 live-proxy=0 live-anon=3 blocked=2 rate=core:14463/15000 anon-rate=core:57/60');
  assert.ok(line.startsWith(PREFIX));
  assert.deepEqual(parseLine(line), t);
  assert.equal(parseLine('render-api: nonsense'), null);
  assert.equal(parseLine('requests: fulfill=1 empty=0 continue=0'), null);
});

test('an unanswered API request is refused with a 404 unless SHOT_LIVE_API is 1, or proxy where a guarded relay is in place', async () => {
  for (const value of [undefined, '', '0', 'yes', 'proxy']) await withLive(value, () => {
    const b = peekTally(), r = resolveCdn(USER, repoRoot, null);
    assert.deepEqual([r.kind, r.status, r.refused], ['fulfill', 404, true], `SHOT_LIVE_API=${value}`);
    assert.match(r.tag, /^api off \/user$/);
    assert.deepEqual(delta(b, peekTally()), { local: 0, 'live-proxy': 0, 'live-anon': 0, blocked: 1 });
    assert.equal(peekTally().refused, b.refused + 1);
  });
  relayLiveReads();   // as screenshot.mjs and route-audit.mjs do
  for (const value of ['1', 'proxy']) await withLive(value, () => {
    const b = peekTally();
    assert.deepEqual(resolveCdn(USER, repoRoot, null), { kind: 'continue' }, `SHOT_LIVE_API=${value}`);
    assert.deepEqual(delta(b, peekTally()), { local: 0, 'live-proxy': 0, 'live-anon': 1, blocked: 0 });
    assert.equal(peekTally().refused, b.refused);
  });
});

test('SHOT_LIVE_API changes no answer a local rule gives, and no other host', async () => {
  const urls = [`${OWN}/contents/package.json`, `${OWN}/contents/no-such-file`, 'https://fonts.googleapis.com/css2?family=X'];
  const ask = (value) => withLive(value, () => {
    const b = peekTally(), answers = urls.map(u => resolveCdn(u, repoRoot, null));
    assert.equal(resolveCdn(OWN, repoRoot, null).status ?? 200, 200);   // its body carries the time
    assert.deepEqual(delta(b, peekTally()), { local: 3, 'live-proxy': 0, 'live-anon': 0, blocked: 0 });
    assert.equal(peekTally().refused, b.refused);
    return answers;
  });
  const off = await ask(undefined);
  assert.deepEqual(off.map(r => r.kind), ['fulfill', 'fulfill', 'continue']);
  assert.deepEqual(await ask('1'), off);
  assert.deepEqual(await ask('proxy'), off);
});

test('net-harness refuses by default, and hands an allowed read to the caller\'s live hook or the network', async () => {
  const run = async (live) => {
    let handler; const reqs = [], did = [];
    await guardAndRecord({ route: async (_, h) => { handler = (x) => h({ ...x, request: () => ({ headers: () => ({}), ...x.request() }) }); }, on() {} },
      { origin: 'http://127.0.0.1:9', root: repoRoot, reqs, live });
    await handler({ request: () => ({ url: () => USER, method: () => 'GET', resourceType: () => 'fetch', postData: () => null, frame: () => null }),
      fulfill: (f) => did.push('fulfill ' + f.status), continue: () => did.push('continue') });
    return [...did, reqs[0].kind];
  };
  const hook = (route) => route.fulfill({ status: 'by the hook' });
  assert.deepEqual(await withLive(undefined, () => run(null)), ['fulfill 404', 'blocked']);
  assert.deepEqual(await withLive(undefined, () => run(hook)), ['fulfill 404', 'blocked']);
  assert.deepEqual(await withLive('1', () => run(null)), ['continue', 'continue']);
  assert.deepEqual(await withLive('1', () => run(hook)), ['fulfill by the hook', 'continue']);
});

// A caller that answers every resolved request with 200 turns a refused read
// into a successful one whose body is an error.
test('every script that fulfills resolveCdn\'s answer passes its status on', () => {
  const files = readdirSync(path.join(repoRoot, 'node'), { recursive: true }).map(String)
    .filter(f => f.endsWith('.mjs') && !f.includes('node_modules'));
  const callers = files.map(f => [f, readFileSync(path.join(repoRoot, 'node', f), 'utf8')]).filter(([, s]) => /= resolveCdn\(/.test(s));
  assert.ok(callers.length > 50, 'the scan finds the callers');
  // Each object that carries an answer's type and body, under the name its resolveCdn call gave it.
  const drops = (s) => [...s.matchAll(/(\w+) = resolveCdn\(/g)].some(([, r]) =>
    [...s.matchAll(new RegExp(`\\{[^{}]*\\b${r}\\.contentType\\b[^{}]*\\}`, 'g'))].some(([o]) => o.includes(r + '.body') && !o.includes(r + '.status')));
  assert.ok(drops('const q = resolve' + 'Cdn(u); route.fulfill({ body: q.body, contentType: q.contentType })'));
  assert.deepEqual(callers.filter(([, s]) => drops(s)).map(([f]) => f), []);
});

test('a run that refused requests says so on its line, and how to allow them; the fields still parse', () => {
  const t = { renders: 1, counts: { local: 4, 'live-proxy': 0, 'live-anon': 0, blocked: 3 }, rate: null, anonRate: null };
  const plain = formatLine(t), noted = formatLine({ ...t, refused: 2 });
  assert.ok(noted.startsWith(plain + ' ('));
  assert.match(noted, /\(2 requests .*404.*SHOT_LIVE_API=proxy.*\)$/);
  assert.doesNotMatch(noted, /SHOT_LIVE_API=1/, 'the line does not offer the unguarded way');
  assert.match(formatLine({ ...t, refused: 1 }), /\(1 request with/);
  assert.deepEqual(parseLine(noted), t);
  const out = child(`t.noteRefused('https://api.github.com/a'); t.noteRefused('https://fonts.googleapis.com/x'); t.endRender();
    t.noteApi('https://api.github.com/b', 'blocked');`);
  assert.equal(out.length, 2);
  assert.match(out[0], /blocked=1 .*\(1 request /);
  assert.doesNotMatch(out[1], /\(/, 'a blocked write is not a refused read, and the note does not carry over');
  assert.deepEqual(child(`t.forwardTally(${JSON.stringify(noted)});`), [noted]);
});

test('a lowered live floor is on the line with its reason, and no reason can pass for a field', () => {
  const t = { renders: 1, counts: { local: 4, 'live-proxy': 9, 'live-anon': 0, blocked: 3 }, rate: null, anonRate: null };
  const floor = { floor: 8000, usual: 11500, reason: 'measure\nthe views, renders=7 rate=core:1/2' };
  const line = formatLine({ ...t, refused: 2, floor });
  assert.match(line, /\(live floor lowered to 8000 from 11500, reason: measure the views, renders 7 rate core:1\/2\)$/);
  assert.deepEqual(parseLine(line), t);
  const out = child(`t.noteFloor(${JSON.stringify(floor)}); t.endRender(); t.endRender();`);
  assert.equal(out.length, 2);
  for (const l of out) assert.match(l, /live floor lowered to 8000/, 'every line of the run says it');
});

test('liveFetch moves a refused write and a read past the budget floor from live-anon to blocked, offline', () => withLive('proxy', async () => {
  const url = `https://api.github.com/repos/${REPO}/issues`;
  relayLiveReads();
  let b = peekTally();
  assert.equal(resolveCdn(url, repoRoot, null).kind, 'continue');
  const w = await liveFetch('POST', url, {}, '{}');
  assert.equal(w.status, 409);
  assert.deepEqual(delta(b, peekTally()), { local: 0, 'live-proxy': 0, 'live-anon': 0, blocked: 1 });

  b = peekTally();
  resolveCdn('https://api.github.com/user/repos', repoRoot, null);
  const g = await liveFetch('GET', 'https://api.github.com/user/repos', {}, null, { tripped: true });
  assert.equal(g.status, 404);
  assert.deepEqual(delta(b, peekTally()), { local: 0, 'live-proxy': 0, 'live-anon': 0, blocked: 1 });
}));

test('rate readings: noteRate keeps a proxy answer, watchPage keeps only a passed-through answer', () => {
  noteRate(new Headers({ 'x-ratelimit-resource': 'core', 'x-ratelimit-limit': '15000', 'x-ratelimit-remaining': '14463' }));
  assert.deepEqual(peekTally().rate, { resource: 'core', remaining: 14463, limit: 15000 });

  const page = new EventEmitter();
  watchPage(page);
  const resp = (url, rem) => ({ url: () => url, headers: () => ({ 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': String(rem) }) });
  noteApi('https://api.github.com/meta', 'live-anon');
  page.emit('response', resp('https://api.github.com/meta', 57));
  assert.deepEqual(peekTally().anonRate, { resource: 'core', remaining: 57, limit: 60 });
  page.emit('response', resp('https://api.github.com/never-passed', 1));    // fulfilled here: skipped
  page.emit('response', resp('https://api.github.com/meta', 2));            // already answered: skipped
  assert.deepEqual(peekTally().anonRate, { resource: 'core', remaining: 57, limit: 60 });
});

// A child process without NODE_TEST_CONTEXT, which silences the line in tests.
const child = (code) => {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import * as t from ${JSON.stringify(TALLY)};\n${code}`], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split('\n').filter(Boolean);
};

test('a render that saw no API request still prints exactly one line at exit', () => {
  assert.deepEqual(child('t.armTally();'), ['render-api: renders=1 local=0 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-']);
});

test('a multi-render run prints one line per render and no extra line at exit; the lines sum to the total', () => {
  const out = child(`t.armTally();
    t.noteApi('https://api.github.com/a', 'local'); t.noteApi('https://api.github.com/b', 'live-anon'); t.endRender();
    t.noteApi('https://api.github.com/c', 'blocked'); t.endRender();`);
  assert.deepEqual(out, [
    'render-api: renders=1 local=1 live-proxy=0 live-anon=1 blocked=0 rate=- anon-rate=-',
    'render-api: renders=1 local=0 live-proxy=0 live-anon=0 blocked=1 rate=- anon-rate=-',
  ]);
});

test('counts after the last endRender reach a final line at exit', () => {
  const out = child(`t.endRender(); t.noteApi('https://api.github.com/a', 'local');`);
  assert.equal(out.length, 2);
  assert.equal(out[1], 'render-api: renders=0 local=1 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-');
});

test('forwardTally reprints a child render\'s line and strips it from the captured output', () => {
  const line = 'render-api: renders=1 local=5 live-proxy=0 live-anon=0 blocked=0 rate=- anon-rate=-';
  assert.equal(forwardTally(`png: x.png\n${line}\nwrote: x.log`), 'png: x.png\nwrote: x.log');
  const out = child(`process.stdout.write(t.forwardTally(${JSON.stringify(`a\n${line}\nb`)}) + '\\n');`);
  assert.deepEqual(out, [line, 'a', 'b']);
});

test('a parent that only forwards prints no line of its own', () => {
  assert.deepEqual(child(`t.forwardTally('nothing here');`), []);
});
