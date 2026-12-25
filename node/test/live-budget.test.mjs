// node/render/live-budget.mjs guards the agent proxy's credential, which the
// headless harnesses' live reads spend: a run refuses to start below the
// floor, and stops live reads once an answer's core figure falls below it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { budgetGuard, describe, floorFor } from '../render/live-budget.mjs';

const quiet = () => {};
const read = (remaining) => async () => ({ remaining, limit: 5000, reset: 0, who: { id: 1 }, probe: 'o/r' });

test('a run refuses to start below the floor, and says whose figure it read', async () => {
  const lines = [];
  await assert.rejects(budgetGuard({ floor: 1000, read: read(999), log: (s) => lines.push(s) }).start(), /below the floor of 1000/);
  assert.match(lines[0], /999 of 5,000 core calls left on user ID 1 the agent proxy attaches to repository reads \(read off o\/r\)/);
  await budgetGuard({ floor: 1000, read: read(1000), log: quiet }).start();
  // screenshot.mjs waits for that answer: with a proxy no one answers at, it stops before its browser starts.
  const dead = 'http://127.0.0.1:9', shot = new URL('../render/screenshot.mjs', import.meta.url);
  const r = spawnSync(process.execPath, [fileURLToPath(shot), 'pages/branch.html'], { encoding: 'utf8', timeout: 30000,
    env: { ...process.env, NODE_TEST_CONTEXT: '', SHOT_LIVE_API: 'proxy', HTTPS_PROXY: dead, https_proxy: dead, NO_PROXY: '', no_proxy: '' } });
  assert.equal(r.status, 2, r.stderr);
});

test('a live answer below the floor trips the guard; other resources and missing headers do not', () => {
  const g = budgetGuard({ floor: 1000, log: quiet });
  assert.equal(g.note({ 'x-ratelimit-remaining': '1500' }), false);
  assert.equal(g.note({ 'x-ratelimit-remaining': '10', 'x-ratelimit-resource': 'graphql' }), false, 'the graphql counter is another budget');
  assert.equal(g.note({}), false);
  assert.equal(g.note(new Headers({ 'x-ratelimit-remaining': '999', 'x-ratelimit-resource': 'core' })), true);
  assert.equal(g.note({ 'x-ratelimit-remaining': '4000' }), true, 'once tripped, it stays tripped for the run');
});

test('the figure is described with its credential, or says it could not tell', () => {
  assert.match(describe({ remaining: 1, limit: 2, reset: 0, who: null }), /left on the credential the agent proxy/);
});

test('the figure is read off a repository read, and an exhausted answer names its user', async () => {
  const { readBudget } = await import('../render/live-budget.mjs');
  const fetchImpl = async () => new Response('{"message":"API rate limit exceeded for user ID 42."}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '15000', 'x-ratelimit-reset': '100' } });
  assert.deepEqual(await readBudget({ fetchImpl, dispatcher: null, repo: 'o/r' }), { remaining: 0, limit: 15000, reset: 100000, who: { id: 42 }, probe: 'o/r' });
});

// The owner's other tokens share this credential's count and have a lower
// limit, so the default floor is set from the limit, not at a fixed 1,000.
test('with no floor given, a run stops once 3,500 of the limit is used, and never below 1,000 left', { skip: !!process.env.LIVE_FLOOR }, async () => {
  assert.equal(floorFor(15000), 11500);
  assert.equal(floorFor(5000), 1500);
  assert.equal(floorFor(2000), 1000);
  assert.equal(floorFor(undefined), 1000);
  const of15k = (remaining) => async () => ({ remaining, limit: 15000, reset: 0, who: null, probe: 'o/r' });
  await assert.rejects(budgetGuard({ read: of15k(11499), log: quiet }).start(), /below the floor of 11500/);
  const g = budgetGuard({ read: of15k(11500), log: quiet });
  await g.start();
  assert.equal(g.note({ 'x-ratelimit-remaining': '11500', 'x-ratelimit-resource': 'core' }), false);
  assert.equal(g.note({ 'x-ratelimit-remaining': '11499', 'x-ratelimit-resource': 'core' }), true);
  const unstarted = budgetGuard({ log: quiet });
  assert.equal(unstarted.note({ 'x-ratelimit-remaining': '12000', 'x-ratelimit-limit': '15000' }), false);
  assert.equal(unstarted.note({ 'x-ratelimit-remaining': '11000', 'x-ratelimit-limit': '15000' }), true, 'a guard never started takes the limit from the answer');
});

test('LIVE_FLOOR may raise the floor freely; a lower one needs a reason, and no value turns the guard off', () => {
  assert.equal(floorFor(15000, { LIVE_FLOOR: '12000' }), 12000);
  assert.equal(floorFor(15000, { LIVE_FLOOR: '11500' }), 11500);
  assert.equal(floorFor(15000, { LIVE_FLOOR: '' }), 11500);
  for (const LIVE_FLOOR of ['8000', '0', '-1'])
    for (const LIVE_FLOOR_REASON of [undefined, '', '  '])
      assert.throws(() => floorFor(15000, { LIVE_FLOOR, LIVE_FLOOR_REASON }), /below the usual floor of 11500.*LIVE_FLOOR_REASON/);
  assert.throws(() => floorFor(15000, { LIVE_FLOOR: 'low', LIVE_FLOOR_REASON: 'x' }), /not a number/);
  assert.equal(floorFor(15000, { LIVE_FLOOR: '8000', LIVE_FLOOR_REASON: 'the owner asked for it' }), 8000);
});

test('a run started with a lowered floor and no reason stops; with one, it prints the figure and the reason', () => {
  const url = new URL('../render/live-budget.mjs', import.meta.url).href;
  const run = (env) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { budgetGuard } from ${JSON.stringify(url)};
    const read = async () => ({ remaining: 9000, limit: 15000, reset: 0, who: null, probe: 'o/r' });
    try { await budgetGuard({ read }).start(); } catch (e) { console.error(e.message); process.exit(2); }`],
    { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: '', LIVE_FLOOR: '8000', LIVE_FLOOR_REASON: '', ...env } });
  const bare = run({}), said = run({ LIVE_FLOOR_REASON: 'a reset is a minute away' });
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, /LIVE_FLOOR=8000 is below the usual floor/);
  assert.equal(said.status, 0, said.stderr);
  assert.match(said.stderr, /LIVE_FLOOR sets the floor to 8000, reason: a reset is a minute away/);
});
