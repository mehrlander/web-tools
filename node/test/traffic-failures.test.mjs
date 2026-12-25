// The failures a page went on without (window.__notes, lib/gh-boot.js), as the
// Traffic pane's Live page lists them (lib/alpineComponents/traffic-view.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><div x-data="trafficView({ embedded: true })"></div></body></html>' });
window.__trafficWantPage = 'live';
window.__jobs = []; window.__traffic = []; window.__trafficTotals = { calls: 0 };
const Alpine = await startAlpine(window, ['lib/kits/traffic.js', 'lib/alpineComponents/traffic-view.js']);

test('the Live page lists the failures beside the jobs, newest first, and its pill marks them', async (t) => {
  const root = window.document.querySelector('[data-traffic-root]');
  t.after(() => Alpine.destroyTree(window.document.body));
  const rows = () => [...root.querySelectorAll('[data-failure]')].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
  const group = () => [...root.querySelectorAll('[data-part="group"]')].find((g) => /^Failures/.test(g.textContent));
  const dot = () => root.querySelector('[data-traffic-pill="live"] .rounded-full');
  await until(() => group(), 'the Live page');
  assert.deepEqual(rows(), []);
  assert.equal(group().style.display, 'none', 'no heading over nothing');
  assert.equal(dot().style.display, 'none');
  const at = Date.now();
  window.__notes = [
    { id: 1, where: 'kits/lists.js', why: 'lists/a.json is left out', message: 'the file is not valid JSON', job: 'Load the lists', t: at, last: at, count: 1 },
    { id: 2, where: 'kits/user-calls.js', why: '', message: 'GitHub Error 403', job: '', t: at, last: at, count: 4 },
  ];
  window.dispatchEvent(new window.Event('traffic'));
  await until(() => rows().length === 2, 'the two failures');
  assert.equal(group().textContent, 'Failures 2');
  assert.match(rows()[0], /^kits\/user-calls\.js GitHub Error 403 .*4 times$/);
  assert.match(rows()[1], /^lists\/a\.json is left out the file is not valid JSON .*Load the lists · kits\/lists\.js$/);
  await until(() => dot().style.display !== 'none', 'the mark on the pill');
});
