// alpineComponents/map.js under ?use=<ref>: the Map view's two manifests must
// be read at the ref the shell was asked for, not at main.
//
// This is a regression test for a real failure, not a hypothetical. The
// Transport tab shipped reading docs/routes.json at a hardcoded 'main'. That
// file existed only on the branch, so a ?use=<branch> preview link 404'd with
// "Routes manifest load failed: GitHub Error 404" while the deployed page was
// fine. The render scenario missed it because it stubs GH.prototype.get and
// serves the local file, which proves the rendering and says nothing about the
// ref the fetch would have used. Hence this test asserts the OPTS, not the
// response.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, repoRoot, STATE_FILES } from './bootstrap.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const BRANCH = 'claude/some-branch';

const { window } = makeWindow({
  html: '<!doctype html><html><body><div id="map" x-data="map()"></div></body></html>',
  url: `https://localhost/app/index.html?use=${encodeURIComponent(BRANCH)}&view=map`,
});

// Record every (repo, ref, path) the view asks for, and answer from disk so the
// component gets real manifests regardless of the ref it names.
const asked = [];
const fileFor = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
window.TOKEN = 'ignored-in-test';
window.GH = class {
  static refFor(){ return BRANCH; }
  constructor(opts) { this.opts = opts; }
  async get(p) {
    asked.push({ repo: this.opts.repo, ref: this.opts.ref, path: p });
    return { text: fileFor(p) };
  }
};

// The registries are CSV now, so the parse kit has to be in the window the same
// way the pre-build puts it there.
const Alpine = await startAlpine(window, ['lib/kits/csv.js', ...STATE_FILES, 'lib/kits/work-declarations.js', ...MAP_FILES]);

const data = await mapScope(window.document.getElementById('map'), Alpine, tick);
await data.loadRoutes();

test('the set manifest is fetched at the ?use= ref, not main', () => {
  const hit = asked.find(a => a.path === 'docs/portable.csv');
  assert.ok(hit, 'the set manifest was requested');
  assert.equal(hit.ref, BRANCH);
});

test('the routes manifest is fetched at the ?use= ref, not main', () => {
  const hit = asked.find(a => a.path === 'docs/routes.json');
  assert.ok(hit, 'the routes manifest was requested');
  assert.equal(hit.ref, BRANCH, 'a manifest added on a branch 404s when read at main');
});

test('both manifests still load and parse at that ref', () => {
  assert.ok(data.manifest && data.manifest.items.length > 0);
  assert.equal(data.routesErr, '');
  assert.ok(data.routes && data.routes.routes.length > 0);
});

test('every request goes to the hub repo, at that ref', () => {
  assert.ok(asked.some(a => a.path === 'docs/map-tabs.csv'), 'the tabs\' descriptions among them');
  for (const a of asked) assert.deepEqual([a.repo, a.ref], ['mehrlander/web-tools', BRANCH], a.path);
});
