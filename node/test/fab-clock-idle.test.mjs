// The floor panel's clock ticks once a second (clockTick in
// lib/alpineComponents/fab.js). A tick should touch only what reads the time:
// the clock's own text, the ages and the ring. Until 2026-12-22 the New
// list's bands (pageBands) read clockNow to find today's date, and the list's
// rows (pagesOut) were built afresh on each read, so every tick re-ran every
// row's bindings: 1,408 DOM mutation records a second with 64 rows, measured
// in web-tools-private inquiries/materials/app-loading-gs1bxg/
// 2026-12-22-hover-idle.md. This test counts the list's rebuilds and its DOM
// mutations across simulated ticks.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, tick, until, STATE_FILES } from './bootstrap.mjs';

const win = {};
for (const k of ['repo-address', 'doc-kinds', 'recent-renders'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/' + k + '.js'), 'utf8'))(win);
const R = win.RecentRenders;

const now = Date.now();
const iso = (ago) => new Date(now - ago).toISOString();
const cache = { 'mehrlander/web-tools': { openPRs: Array.from({ length: 12 }, (_, i) => ({
  number: 100 + i, head: 'claude/x' + i, updatedAt: iso(i * 7 * 3600000), sessions: [], pages: ['pages/p' + i + '.html'],
})) } };

test('a clock tick rebuilds no New list row and changes nothing in the list', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  window.localStorage.setItem('ghToken', 'test-token');
  let builds = 0;
  const counted = Object.create(R);
  counted.changes = (...a) => { builds++; return R.changes(...a); };
  window.RecentRenders = counted;
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get(p) {
      if (p === 'state/activity.json') return { text: JSON.stringify({ repos: cache }) };
      throw new Error('404');
    }
    async req() { return []; }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, [...STATE_FILES, 'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
    'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  window.GH = FakeGH;
  window.RecentRenders = counted;
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  d.openFloor('new');
  await until(() => d.recentAt, 'the New page read the cache');
  await until(() => host.querySelectorAll('[data-fab-page-row]').length >= 12, 'the rows rendered');
  await tick(4);
  assert.ok(d.pageBands.length >= 2, 'the rows fall in more than one band');

  const list = host.querySelector('[data-fab-pages]');
  const records = [];
  const obs = new window.MutationObserver((m) => records.push(...m));
  obs.observe(list, { subtree: true, childList: true, attributes: true, characterData: true });
  const before = builds;
  let clock = now;
  window.Date.now = () => clock;
  for (let i = 1; i <= 5; i++) { clock = now + i * 1000; d.clockTick(); await tick(2); }
  assert.equal(d.clockNow, clock, 'the ticks move the clock');
  obs.disconnect();
  assert.equal(builds - before, 0, 'five ticks rebuilt the list ' + (builds - before) + ' times');
  assert.equal(records.length, 0, 'five ticks made ' + records.length + ' mutation records in the list');

  // The list still follows its sources: a new pull request is a new row.
  cache['mehrlander/web-tools'].openPRs.push({ number: 200, head: 'claude/new', updatedAt: iso(0), sessions: [], pages: ['pages/new.html'] });
  d._recentRepos = structuredClone(cache);
  await until(() => host.querySelectorAll('[data-fab-page-row]').length >= 13, 'the new row rendered');

  // Past midnight the bands move: the day value, not the clock, says which
  // rows are today's.
  const today = d.pageBands.find(b => b.key === 'today').rows.length;
  assert.ok(today > 0, 'some rows are today\'s');
  clock += 86400000; d.clockTick();
  await until(() => d.pageBands.find(b => b.key === 'yesterday')?.rows.length === today, 'today\'s rows to be yesterday\'s, a day later');
});
