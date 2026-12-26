// The floor panel's body (everything under the footer strip) is built when
// the reader reaches for it: on the first open, or when the pointer or focus
// enters the footer strip (floorPrebuild in lib/alpineComponents/fab.js).
// Until then a closed panel holds no body and runs none of its bindings.
// Built at idle on every app page instead (to 2026-12-22), the closed body
// held 2,343 elements and 3,907 Alpine directives (web-tools-private inquiry
// app-loading-gs1bxg). Once built it stays, so its tabs keep their state.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, mount } from './bootstrap.mjs';

async function mountFab() {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const { el, data } = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  return { window, host: el, d: data };
}
const body = (host) => host.querySelectorAll('[data-fab-floor-page]').length;

test('a closed panel holds no body until the reader reaches for it, and keeps it once built', async () => {
  const { window, host, d } = await mountFab();
  const head = host.querySelector('[data-fab-bottom-head]');
  assert.ok(head, 'the footer strip is in the page');
  assert.equal(body(host), 0, 'no tab page is built while the panel has not been reached for');
  head.dispatchEvent(new window.Event('pointerenter'));
  await tick(3);
  assert.equal(d.bottom, '', 'reaching for the strip opens nothing');
  assert.ok(body(host) > 0, 'the pointer entering the strip builds the body ahead of a tap');
  d.openFloor('new'); await tick(3);
  d.bottom = ''; await tick(3);
  assert.ok(body(host) > 0, 'a closed panel keeps the body it built, and its tabs their state');
});

test('focus entering the strip builds the body too', async () => {
  const { window, host } = await mountFab();
  host.querySelector('[data-fab-bottom-head]').dispatchEvent(new window.Event('focusin'));
  await tick(3);
  assert.ok(body(host) > 0);
});

test('the first open builds the body when nothing reached for the strip first', async () => {
  const { host, d } = await mountFab();
  assert.equal(body(host), 0);
  d.openFloor('new'); await tick(3);
  assert.ok(body(host) > 0);
});

test('a launcher removed between its idle work and that work\'s last step does nothing more', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  const idle = [];
  window.requestIdleCallback = (fn) => idle.push(fn);
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const put = () => mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  const run = () => { for (const fn of idle.splice(0)) fn(); };
  const stays = await put();
  run(); await tick(3);
  assert.equal(stays.data._classesPrimed, true, 'one that stays primes its classes');
  const goes = await put();
  run();
  Alpine.destroyTree(goes.el);
  await tick(3);
  assert.equal(goes.data._classesPrimed, false);
});
