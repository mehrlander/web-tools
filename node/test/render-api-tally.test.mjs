// The GitHub API tally a headless render prints (node/render/api-tally.mjs):
// the line's format, how the shared routing path counts each disposition, and
// the exit behavior. Browser-free and offline: no request leaves the process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { formatLine, parseLine, peekTally, noteRate, noteApi, watchPage, forwardTally, PREFIX } from '../render/api-tally.mjs';
import { resolveCdn, REPO } from '../render/cdn.mjs';
import { liveFetch } from '../render/live-proxy.mjs';

const TALLY = pathToFileURL(path.join(repoRoot, 'node/render/api-tally.mjs')).href;
const delta = (before, after) => Object.fromEntries(Object.keys(after.counts).map(k => [k, after.counts[k] - before.counts[k]]));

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

test('resolveCdn counts api.github.com answers as local, blocked or live-anon, and ignores other hosts', () => {
  const env = { ...process.env };
  delete process.env.SHOT_GIT_API; delete process.env.SHOT_NO_LIVE_API;
  try {
    let b = peekTally();
    resolveCdn(`https://api.github.com/repos/${REPO}`, repoRoot, null);       // own metadata, answered here
    resolveCdn('https://api.github.com/user', repoRoot, null);                  // no rule: passes through
    resolveCdn('https://fonts.googleapis.com/css2?family=X', repoRoot, null);   // not the API
    assert.deepEqual(delta(b, peekTally()), { local: 1, 'live-proxy': 0, 'live-anon': 1, blocked: 0 });

    process.env.SHOT_NO_LIVE_API = '1';
    b = peekTally();
    const r = resolveCdn('https://api.github.com/user', repoRoot, null);
    assert.equal(r.status, 404);
    assert.deepEqual(delta(b, peekTally()), { local: 0, 'live-proxy': 0, 'live-anon': 0, blocked: 1 });
  } finally { process.env = env; }
});

test('liveFetch moves a refused write and a read past the budget floor from live-anon to blocked, offline', async () => {
  const env = { ...process.env };
  delete process.env.SHOT_NO_LIVE_API;
  try {
    const url = `https://api.github.com/repos/${REPO}/issues`;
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
  } finally { process.env = env; }
});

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
