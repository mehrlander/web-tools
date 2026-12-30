// alpineComponents/test-wait-model.js — expected-value math, break-even
// thresholds, SVG chart generation, and interactive controls for the Map view's
// Tests tab decision model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="m" x-data="testWaitModel()"></div></body></html>`,
  url: 'https://localhost/web-tools/app/',
});
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/test-wait-model.js']);
const M = window.TestWaitModel;
const el = window.document.getElementById('m');
const data = Alpine.$data(el);
await until(() => el.querySelector('[data-wait-chart] svg'), 'decision model mounts with SVG');

test('catchRateAt interpolates linearly between empirical anchors and clamps outside range', () => {
  assert.equal(M.catchRateAt(-10), 0);
  assert.equal(M.catchRateAt(0), 0);
  assert.equal(M.catchRateAt(10), 0.34);
  assert.equal(M.catchRateAt(30), 0.54);
  assert.ok(Math.abs(M.catchRateAt(45) - 0.58) < 1e-12);
  assert.equal(M.catchRateAt(148), 1);
  assert.equal(M.catchRateAt(400), 1);
});

test('effectiveVisitProb scales monotonically with async window and matches reference window', () => {
  assert.equal(M.effectiveVisitProb(0, 5), 0);
  assert.equal(M.effectiveVisitProb(0.3, 0), 0);
  assert.ok(Math.abs(M.effectiveVisitProb(0.3, 5) - 0.3) < 1e-12);
  assert.ok(M.effectiveVisitProb(0.3, 2) < M.effectiveVisitProb(0.3, 5));
  assert.ok(M.effectiveVisitProb(0.3, 10) > M.effectiveVisitProb(0.3, 5));
});

test('evaluate reproduces the owner 1-in-6 break-even threshold (20 s wait vs 2 min live hit)', () => {
  const r = M.evaluate({
    syncSec: 20,
    breakRate: 0.1,
    visitProb: 1,
    hitCostMin: 2,
    asyncMin: 5,
    mergesPerWeek: 100,
    humanWaitWeight: 1,
  });
  assert.ok(Math.abs(r.breakEvenCatchRate - (1 / 6)) < 1e-12, `expected 1/6, got ${r.breakEvenCatchRate}`);
  assert.equal(M.fmtBreakEven(r.breakEvenCatchRate), '1 in 6.0');
  assert.equal(r.waitCostSec, 20);
});

test('findOptimum picks a much shorter wait than the 148 s gate under Dec 17-28 defaults', () => {
  const res = M.findOptimum(M.DEFAULT_PARAMS);
  assert.ok(res.optimum.syncSec <= 30, `expected optimum <= 30 s, got ${res.optimum.syncSec} s`);
  assert.ok(res.savedHoursPerWeekVsCurrent > 5, `expected substantial weekly savings vs 148 s, got ${res.savedHoursPerWeekVsCurrent}`);
  assert.ok(res.optimum.totalCostSec <= res.atCurrent.totalCostSec);
});

test('component renders KPIs, inline SVG, presets, and reacts to slider changes', async () => {
  assert.ok(el.querySelector('[data-test-wait-model]'));
  assert.ok(el.querySelector('[data-wait-chart] svg'));
  const beforeSvg = data.chartSvg;
  const beforeVerdict = data.verdict;

  el.querySelector('[data-wait-preset="ci148"]').click();
  await until(() => data.syncSec === 148 && data.chartSvg !== beforeSvg, 'ci148 preset updates model and SVG');
  assert.equal(data.syncSec, 148);
  assert.equal(data.humanWaitWeight, 1);
  assert.notEqual(data.chartSvg, beforeSvg);
  assert.notEqual(data.verdict, beforeVerdict);
  assert.match(data.verdict, /Over-waiting/);

  el.querySelector('[data-wait-preset="agent"]').click();
  await until(() => data.humanWaitWeight === 0.1, 'agent preset lowers humanWaitWeight');
  assert.equal(data.syncSec, 148);
  assert.equal(data.humanWaitWeight, 0.1);
});
