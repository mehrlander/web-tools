// The Map's Lenovo tab (lib/alpineComponents/lenovo-map.js) draws its figure
// and the figure's compact form from three kits its getters read off window:
// kits/diagram.js, alpineComponents/program.js (window.Programs) and
// kits/figure-lanes.js. window is not reactive, so the component's `kit` flag
// turning true in loadKit is what makes those getters run again.
//
// A reader who reaches the tab from another Map tab arrives with
// kits/diagram.js already loaded. If `kit` started true on that kit alone,
// loadKit would set it to the value it already has, and a getter that ran
// before kits/figure-lanes.js arrived would keep its empty result: the
// compact form was missing by navigation and present by address.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, ['lib/alpineComponents/lenovo-map.js']);

// Mounts the tab with no token, so load() returns before it reads anything.
const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="lenovoMap()"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return Alpine.$data(host.firstElementChild);
};

test('the Lenovo tab starts with kit false while a kit its getters read is absent', async () => {
  window.Diagram = {};
  delete window.Programs;
  delete window.FigureLanes;
  assert.equal((await mount()).kit, false, 'kits/diagram.js alone, as another Map tab leaves it');
  window.Programs = {};
  assert.equal((await mount()).kit, false, 'kits/figure-lanes.js still absent');
});

test('the Lenovo tab starts with kit true once all three kits are loaded', async () => {
  window.Diagram = {};
  window.Programs = {};
  window.FigureLanes = { usable: () => false };
  assert.equal((await mount()).kit, true);
});
