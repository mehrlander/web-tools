// kits/session-usage.js: fromExtract against read. A usage extract is
// web-tools-private's sessions/usage/YYYY/MM/<record name>.json, written by
// that repo's sessions/tools/usage.py from a session record by the kit's own
// rules, so the Compactions tab can draw a session without its record. The two
// readings must agree. The fixtures are a made-up record (no real session's
// text belongs in this public repo) and the extract usage.py wrote from it, and
// the same record with every prompt from another session, which leaves every
// step without an owner prompt. The record exercises each rule the two share:
// a step before the first prompt, a peer note, an idle re-load at each cache
// lifetime, the first step after a compaction, an unpriced model, a skipped
// step, a step out of time order and a prompt with no steps.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';

const U = loadKit('session-usage').SessionUsage;
const fixture = (name) => JSON.parse(readFileSync(path.join(repoRoot, 'node/test/fixtures/session-usage', name), 'utf8'));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)), `${what}: ${a} != ${b}`);

function agree(record, extract) {
  const a = U.read(record), b = U.fromExtract(extract);
  assert.equal(b.prompts.length, a.prompts.length, 'prompt count');
  a.prompts.forEach((p, i) => {
    const q = b.prompts[i];
    for (const k of ['n', 'prompt', 'at', 'steps', 'context', 'reloads', 'compaction', 'unpriced']) {
      assert.equal(q[k], p[k], `prompt ${p.n}: ${k}`);
    }
    for (const k of ['cost', 'rest', 'reload', 'agents']) close(p[k], q[k], `prompt ${p.n}: ${k}`);
  });
  assert.deepEqual(b.compactions, a.compactions);
  for (const k of ['measured', 'harness', 'reloads', 'steps', 'prompts', 'compactions']) {
    assert.equal(b.totals[k], a.totals[k], `totals.${k}`);
  }
  close(a.totals.modelled, b.totals.modelled, 'totals.modelled');
  close(a.totals.reload, b.totals.reload, 'totals.reload');
  close(a.totals.agents, b.totals.agents, 'totals.agents');
  assert.deepEqual(b.totals.unpriced, a.totals.unpriced);
  return { a, b };
}

test('read of the record and fromExtract of its extract agree on every prompt and the totals', () => {
  const { a } = agree(fixture('record.json'), fixture('extract.json'));
  // The fixture reaches what it is for: both re-load kinds, a priced and an
  // unpriced model, a compaction inside a prompt, a prompt with no steps.
  assert.deepEqual(a.prompts.map((p) => p.reloads), [0, 1, 1, 0]);
  assert.deepEqual(a.totals.unpriced, ['claude-haiku-4-5']);
  assert.deepEqual(a.prompts.map((p) => p.compaction), [false, true, true, false]);
  assert.equal(a.prompts[3].context, null);
  assert.ok(a.totals.reload > 0);
});

test('with no owner prompt the totals still agree, kept as the extract\'s unowned steps', () => {
  const { a, b } = agree(fixture('peer-record.json'), fixture('peer-extract.json'));
  assert.equal(a.prompts.length, 0);
  assert.ok(b.totals.modelled > 0 && b.totals.steps === a.totals.steps);
});

test('a step exactly at a prompt\'s time belongs to that prompt, and so does a compaction', () => {
  const rec = fixture('record.json');
  const step = rec.responses.find((r) => r.at === '2026-11-04T11:00:04.000Z');
  step.at = '2026-11-04T11:00:00.000Z';
  const { a } = agree(rec, fixture('extract.json'));
  assert.deepEqual(a.prompts.map((p) => p.steps), [3, 3, 3, 0]);
  const x = fixture('extract.json');
  x.compactions[0].at = '2026-11-04T12:30:00.000Z';
  assert.equal(U.fromExtract(x).compactions[0].prompt, 3);
});

test('helpers and a summary written ahead: the record and its extract agree', () => {
  const rec = fixture('record.json'), x = fixture('extract.json');
  const usage = { input_tokens: 10, output_tokens: 1000, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 };
  const at = x.prompts[1].at;
  rec.agents = [{ id: 'a', responses: [{ at, model: 'claude-haiku-5-5', usage }] }, { id: 'b' }];
  x.prompts[1].agents = { steps: 1, models: { 'claude-haiku-5-5': { input: 10, output: 1000, cache_read: 5000 } } };
  const { a } = agree(rec, x);
  assert.ok(a.prompts[1].agents > 0 && a.totals.agents === a.prompts[1].agents);
  // The context drops at the boundary, not when the summary was written.
  const steps = rec.responses.filter((s) => s.usage).map((s) => Date.parse(s.at)).sort((p, q) => p - q);
  const last = steps.at(-1), late = new Date(last + 120000).toISOString();
  rec.events = [{ at: late, type: 'system', data: { subtype: 'compact_boundary', compactMetadata: { precomputed: true } } }];
  const c = U.read(rec).compactions.at(-1);
  assert.equal(c.after, null, 'every step came before the boundary');
  assert.equal(c.at, x.compactions.at(-1).at, 'and it keeps the time it is named by');
  rec.events[0].data.compactMetadata = {};
  assert.deepEqual(U.read(rec).compactions, a.compactions, 'a late boundary that says nothing of being ahead is not its');
});

test('an extract carries tokens only: its dollars come from the kit\'s one price table', () => {
  const x = fixture('extract.json');
  assert.equal(x.schema, 'usage/1');
  const { harness_cost, ...rest } = x;
  assert.doesNotMatch(JSON.stringify(rest), /cost|usd|price/i);
  const priced = fixture('extract.json');
  for (const p of priced.prompts) for (const m of Object.values(p.models)) m.cost_usd = 99;
  assert.equal(U.fromExtract(priced).totals.modelled, U.fromExtract(x).totals.modelled, 'a dollar field in an extract is ignored');
  const cheaper = loadKit('session-usage').SessionUsage;
  cheaper.PRICES['claude-opus-5-5'].output /= 2;
  assert.ok(cheaper.fromExtract(x).totals.modelled < U.fromExtract(x).totals.modelled);
});

test('the compaction names match the store\'s summary files', () => {
  const b = U.fromExtract(fixture('extract.json'));
  assert.deepEqual(b.compactions.map((c) => c.name),
    ['2026-11-04-0ddba11a-20261104T120000Z', '2026-11-04-0ddba11a-20261104T140000Z']);
});
