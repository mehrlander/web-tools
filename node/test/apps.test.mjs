// docs/apps.csv: the owner's apps, as the app switcher lists them
// (lib/alpineComponents/app-switch.js). Each row's mark must be a file the
// deployed site serves, and its address the app's absolute home, since the
// switcher draws the one and leaves for the other from inside other apps.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit, makeWindow, startAlpine, until, withReads } from './bootstrap.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs/apps.csv'), 'utf8'));
const page = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');

test('every app has a unique key, a name, a mark in this repository and an absolute address', () => {
  assert.ok(rows.length >= 2, 'the switcher has nothing to switch between');
  const keys = rows.map(r => r.app);
  assert.equal(new Set(keys).size, keys.length, 'two rows share an app key');
  for (const r of rows) {
    assert.ok(r.name, r.app + ' has no name');
    assert.match(r.mark, /\.svg$/, r.app + ': the mark is not an SVG path');
    assert.ok(existsSync(path.join(repoRoot, r.mark)), r.app + ': no file at ' + r.mark);
    assert.match(r.address, /^https:\/\/[\w.-]+\//, r.app + ': the address is not absolute');
  }
});

// Mount a switcher whose files come from this checkout, `down` saying when
// they do not come; `reads` counts the list's.
async function switcher(opts) {
  const { window } = makeWindow({ html: `<!doctype html><html><body><div x-data="appSwitch(${opts})"></div></body></html>` });
  const net = { down: false, reads: 0 };
  window.fetch = async (url) => {
    const file = path.join(repoRoot, new URL(url).pathname.replace('/mehrlander/web-tools/main/', ''));
    if (file.endsWith('apps.csv')) net.reads++;
    return net.down ? { ok: false, status: 503 } : { ok: existsSync(file), text: async () => readFileSync(file, 'utf8') };
  };
  loadKit('csv', { window });
  window.GH = {};
  withReads(window);
  const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/app-switch.js']);
  const el = window.document.querySelector('[x-data]');
  const tap = async () => { (await until(() => el.querySelector('[data-app-switch]'))).click(); };
  const names = () => [...el.querySelectorAll('[data-app]')].map(b => b.dataset.app);
  return { net, tap, names, el, at: Alpine.$data(el) };
}

test('a switcher given no mark reads this registry at once, and the Web Tools header hosts it as its own row', async () => {
  const { at } = await switcher(`{ self: 'web-tools' }`);
  await until(() => at.rows.length);
  assert.deepEqual([...at.rows].map(r => r.app), rows.map(r => r.app));
  const mounts = [...page.matchAll(/x-data="appSwitch\(\{ self: '([\w-]+)'/g)];
  assert.ok(mounts.length, 'the app header has no switcher');
  for (const [, self] of mounts) assert.ok(rows.some(r => r.app === self), 'the header names an app the registry lacks: ' + self);
});

test('a switcher that has its mark reads the list when the menu opens, and one that failed is read again', async () => {
  const { net, tap, names } = await switcher(`{ self: 'web-tools', mark: 'x.svg', name: 'Web Tools' }`);
  await until(() => names().length === 1, 'the host alone');
  assert.equal(net.reads, 0, 'nothing is read before a reader asks');
  await tap();
  await until(() => names().length === rows.length, 'the list');

  const again = await switcher(`{ self: 'web-tools', mark: 'x.svg', name: 'Web Tools' }`);
  again.net.down = true;
  await again.tap();
  await until(() => /did not load/.test(again.el.textContent), 'the failure said');
  assert.deepEqual(again.names(), ['web-tools'], 'the host stands alone');
  again.net.down = false;
  await again.tap();
  await again.tap();
  await until(() => again.names().length === rows.length, 'the list, at the second opening');
  assert.equal(again.at.error, '');
});
