// docs/apps.csv: the owner's apps, as the app switcher lists them
// (lib/alpineComponents/app-switch.js). Each row's mark must be a file the
// deployed site serves, and its address the app's absolute home, since the
// switcher draws the one and leaves for the other from inside other apps.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs/apps.csv'), 'utf8'));
const component = readFileSync(path.join(repoRoot, 'lib/alpineComponents/app-switch.js'), 'utf8');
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
    // The switcher splits a row on commas without quoting.
    for (const v of Object.values(r)) assert.ok(!v.includes(','), r.app + ': a cell holds a comma');
  }
});

test('the switcher reads this registry, and the Web Tools header hosts it as its own row', () => {
  assert.match(component, /const PATH = 'docs\/apps\.csv'/);
  const self = page.match(/x-data="appSwitch\(\{ self: '([\w-]+)'/);
  assert.ok(self, 'the app header has no switcher');
  assert.ok(rows.some(r => r.app === self[1]), 'the header names an app the registry lacks: ' + self[1]);
});
