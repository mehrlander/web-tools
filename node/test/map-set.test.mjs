// The Map view's Writers tab: docs/writers.csv drawn as rows and as boxes, and
// docs/intents.csv's questions, each lighting its path through them. Both files
// are read as committed, so a writer or a question the page cannot draw fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow({ html: '<div id="map" x-data="map()"></div>' });
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
window.__app = Alpine.reactive({ mapTab: 'set', _authState: 'anon', hasToken(){ return false; } });
window.history.replaceState({}, '', '?view=map&tab=set');
window.innerWidth = 1600;
window.GH = class {
  async get(file){ return { text: readFileSync(path.join(repoRoot, file), 'utf8') }; }
};
for (const file of ['lib/kits/repo-address.js', 'lib/kits/csv.js', 'lib/vanilla-bundle.js', 'lib/kits/work-declarations.js', ...MAP_FILES])
  new window.Function(readFileSync(path.join(repoRoot, file), 'utf8'))();
Alpine.start();
const data = await mapScope(window.document.getElementById('map'), Alpine, tick);
await data.loadWriters();
await tick(2);

test('a writer row carries what starts it and where its changes go, and a question lights only its path', async () => {
  assert.deepEqual(problems, []);
  assert.ok(data.writersPicked, 'the tab opens on one writer');
  const daemon = data.writersReg.find(r => r.writer === 'daemon');
  assert.equal(data.writersHas(daemon, 'dest:branch'), true);
  assert.equal(data.writersHas(daemon, 'dest:local'), false);
  data.writersWant('gemini-errand');
  try {
    assert.equal(data.writersPicked, null, 'a question takes the place of a pick');
    assert.deepEqual([data.writersOn(daemon, 'dest:branch'), data.writersOn(daemon, 'dest:main')], [true, false]);
    assert.deepEqual([data.writersDim('daemon'), data.writersDim('git-local')], [false, true]);
    assert.ok(data.writersCaveat('dest:branch'));
  } finally { data.writersWant('gemini-errand'); }
  data.writersPick = 'start:time';
  assert.deepEqual([data.writersDim('scheduled-tasks'), data.writersDim('git-local')], [false, true], 'a start picks out its writers');
  data.writersPick = '';
});

test('every step of every question is a start, a writer or a landing place the tab draws', () => {
  const known = new Set([...data.WRITERS_ENDS, ...data.writersReg.map(r => r.writer)]);
  for (const i of data.writersIntents) assert.deepEqual(Array.from(i.steps).filter(s => !known.has(s)), [], i.intent);
});

test('a machine with work on another tab links there', () => {
  assert.ok(Array.from(data.writersMachineTabs('lenovo'), t => t.tab).includes('scheduled'));
  assert.deepEqual(Array.from(data.writersMachineTabs('')), []);
});
