// docs/hop-addresses.csv, the addresses node/render/hops.mjs loads headless to
// count the page loads each costs. This gate is browser-free: it holds the
// registry's shape, that every page a row names exists, and that every page
// under pages/ that leaves its own address with location.replace has a row.
// The pure helpers the hop script compares with are checked here too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { readRows, lands, ungate, relative } from '../render/hops.mjs';

const COLS = ['id', 'address', 'provenance', 'redirect', 'expect_loads', 'expect_final', 'note'];
const header = readFileSync(path.join(repoRoot, 'docs/hop-addresses.csv'), 'utf8').split(/\r?\n/)[0];
const rows = readRows();
const fileOf = (address) => {
  const p = address.replace(/[?#].*$/, '');
  return path.join(repoRoot, p.endsWith('/') ? p + 'index.html' : p);
};

test('the registry has its columns and unique ids', () => {
  assert.deepEqual(header.split(','), COLS);
  assert.ok(rows.length >= 10);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  for (const r of rows) for (const c of ['id', 'address', 'provenance', 'redirect', 'expect_loads', 'expect_final']) assert.ok(r[c], `${r.id}: ${c} is blank`);
});

test('every address and every landing names a file in the tree', () => {
  for (const r of rows) {
    assert.ok(!/^[a-z]+:|^\//.test(r.address), `${r.id}: address is relative to the site root`);
    assert.ok(existsSync(fileOf(r.address)), `${r.id}: ${r.address}`);
    assert.ok(existsSync(fileOf(r.expect_final)), `${r.id}: ${r.expect_final}`);
  }
});

test('the redirect kind agrees with the expected loads and the condition', () => {
  for (const r of rows) {
    assert.ok(['none', 'load', 'data', 'close'].includes(r.redirect), `${r.id}: redirect ${r.redirect}`);
    assert.match(r.expect_loads, /^[1-9]$/, r.id);
    // A page that leaves only on close costs one load to open; one that
    // leaves at load or after its data costs at least the hop.
    if (r.redirect === 'none' || r.redirect === 'close') assert.equal(r.expect_loads, '1', r.id);
    else assert.ok(+r.expect_loads >= 2, r.id);
    if (r.redirect !== 'none') assert.ok(r.note, `${r.id}: a page that leaves says when`);
  }
});

test('every page that leaves its address with location.replace has a row', () => {
  const named = new Set(rows.map((r) => r.address.replace(/[?#].*$/, '')));
  // show-repo.html is an old address: it draws nothing and forwards to the app.
  const leaving = readdirSync(path.join(repoRoot, 'pages'), { recursive: true }).filter((f) => f.endsWith('.html') && f !== 'show-repo/show-repo.html')
    .filter((f) => /location\.replace\(/.test(readFileSync(path.join(repoRoot, 'pages', f), 'utf8')))
    .map((f) => 'pages/' + f);
  assert.ok(leaving.length >= 5);
  assert.deepEqual(leaving.filter((p) => !named.has(p)), []);
});

test('the hop script compares landings as documented', () => {
  assert.equal(relative('http://127.0.0.1:9/app/?view=docs', 'http://127.0.0.1:9'), 'app/?view=docs');
  assert.equal(relative('https://mehrlander.github.io/web-tools/pages/x.html#a=1', 'http://127.0.0.1:9'), 'pages/x.html#a=1');
  assert.ok(lands('pages/turn.html#id=1&turn=3', 'pages/turn.html'));
  assert.ok(!lands('pages/turn.html#id=1', 'pages/turn.html#id=2'));
  assert.ok(!lands('app/?view=docs&x=1', 'app/?view=docs'));
  assert.deepEqual(ungate('app/?view=here&next=%3Fview%3Ddocs%26session%3Dab'), { address: 'app/?view=docs&session=ab', gate: true });
  assert.deepEqual(ungate('app/?view=docs'), { address: 'app/?view=docs', gate: false });
});
