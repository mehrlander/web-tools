// node/render/live-budget.mjs guards the agent proxy's credential, which the
// headless harnesses' live reads spend: a run refuses to start below the
// floor, and stops live reads once an answer's core figure falls below it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetGuard, describe } from '../render/live-budget.mjs';

const quiet = () => {};
const read = (remaining) => async () => ({ remaining, limit: 5000, reset: 0, who: { id: 1 }, probe: 'o/r' });

test('a run refuses to start below the floor, and says whose figure it read', async () => {
  const lines = [];
  await assert.rejects(budgetGuard({ floor: 1000, read: read(999), log: (s) => lines.push(s) }).start(), /below the floor of 1000/);
  assert.match(lines[0], /999 of 5,000 core calls left on user ID 1 the agent proxy attaches to repository reads \(read off o\/r\)/);
  await budgetGuard({ floor: 1000, read: read(1000), log: quiet }).start();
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
