// The Map view's Writers tab: docs/writers.csv drawn as rows, and
// docs/intents.csv's questions, each lighting its path through them. Both files
// are read as committed, so a writer or a question the page cannot draw fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, startAlpine, mount, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow();
window.history.replaceState({}, '', '?view=map&tab=set');
window.innerWidth = 1600;
window.GH = fakeGH({ files: Object.fromEntries(readdirSync(path.join(repoRoot, 'docs')).filter(f => f.endsWith('.csv'))
  .map(f => ['docs/' + f, readFileSync(path.join(repoRoot, 'docs', f), 'utf8')])) }).GH;
const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/work-declarations.js', ...MAP_FILES]);
window.__app = Alpine.reactive({ mapTab: 'set', _authState: 'anon', hasToken(){ return false; } });
const { el } = await mount(window, 'map()');
const data = await mapScope(el, Alpine, tick);
await data.loadWriters();
await tick(2);

test('a writer row carries what starts it and where its changes go, and a question lights only its path', async () => {
  assert.deepEqual(problems, []);
  assert.ok(data.writersPicked, 'the tab opens on one writer');
  const writer = data.writersReg.find(r => r.writer === 'session-web');
  assert.equal(data.writersHas(writer, 'dest:branch'), true);
  assert.equal(data.writersHas(writer, 'dest:local'), false);
  assert.deepEqual(Array.from(writer.branch), ['working', 'background']);
  data.writersWant('change-unattached-repo');
  try {
    assert.equal(data.writersPicked, null);
    assert.deepEqual([data.writersOn(writer, 'dest:branch'), data.writersOn(writer, 'dest:main')], [true, false]);
    assert.deepEqual([data.writersDim('session-web'), data.writersDim('git-local')], [false, true]);
    assert.ok(data.writersCaveat('session-web'));
  } finally { data.writersWant('change-unattached-repo'); }
  data.writersPick = 'start:time';
  assert.deepEqual([data.writersDim('scheduled-tasks'), data.writersDim('git-local')], [false, true], 'a start picks out its writers');
  data.writersPick = '';
});

test('every step of every question is a start, a writer or a landing place the tab draws', () => {
  const known = new Set([...data.WRITERS_ENDS, ...data.writersReg.map(r => r.writer)]);
  for (const i of data.writersIntents) assert.deepEqual(Array.from(i.steps).filter(s => !known.has(s)), [], i.intent);
});

test('a machine with work on another tab links there', () => {
  assert.deepEqual(Array.from(data.writersMachineTabs('lenovo')), []);
  const saved = data.writersMachines;
  data.writersMachines = [{ machine: 'sample', runners: 'example' }];
  assert.ok(Array.from(data.writersMachineTabs('sample'), t => t.tab).includes('scheduled'));
  data.writersMachines = saved;
  assert.deepEqual(Array.from(data.writersMachineTabs('')), []);
});
