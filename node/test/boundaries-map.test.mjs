// boundaries-map.test.mjs — the Alignment program's text-boundaries map
// (programs/alignment/current/boundaries.csv) agrees with what it measures:
// each row's project from its path, its program from .web-tools.json, and
// every entity id from the map's list. Paths in a repository not checked out
// beside this one are skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeCheckout } from '../../programs/alignment/current/boundaries-map.mjs';

const script = fileURLToPath(new URL('../../programs/alignment/current/boundaries-map.mjs', import.meta.url));

test('boundaries.csv matches its measured columns and names only known claimants', () => {
  const r = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

function estate(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'boundaries-home-'));
  assert.equal(path.dirname(root), path.resolve(tmpdir()));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const hub = path.join(root, 'web-tools');
  mkdirSync(hub);
  return { root, hub, home: path.join(root, 'home'), main: path.join(root, 'home-main') };
}

test('the boundary map prefers the default home directory over a feature checkout', t => {
  const fixture = estate(t);
  mkdirSync(fixture.home);
  mkdirSync(fixture.main);
  assert.equal(homeCheckout(fixture.hub), fixture.main);
});

test('the boundary map keeps the normal home directory when no main folder exists', t => {
  const fixture = estate(t);
  mkdirSync(fixture.home);
  assert.equal(homeCheckout(fixture.hub), fixture.home);
});

test('a file named home-main cannot replace the home checkout directory', t => {
  const fixture = estate(t);
  mkdirSync(fixture.home);
  writeFileSync(fixture.main, 'not a checkout directory');
  assert.equal(homeCheckout(fixture.hub), fixture.home);
});

test('an estate without home checkouts retains the absent home path', t => {
  const fixture = estate(t);
  assert.equal(homeCheckout(fixture.hub), fixture.home);
});
