// Captured dependencies and process costs retain their own revision and venue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, mount, startAlpine, tick, until, repoRoot, STATE_FILES } from './bootstrap.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow();
const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/work-declarations.js', ...MAP_FILES]);
window.__app = Alpine.reactive({ mapTab: 'tests', ref: 'codex/observations', _authState: 'public',
  hasToken(){ return this._authState === 'auth'; } });
window.history.replaceState({}, '', '?view=map&tab=tests&use=codex/observations');
window.TOKEN = '';
const hub = 'mehrlander/web-tools', registry = 'mehrlander/web-tools-private';
const a = 'node/test/a.test.mjs', b = 'node/test/b.test.mjs', gate = 'node/test/gate.test.mjs';
const opaque = 'node/test/opaque.test.mjs', fresh = 'node/test/fresh.test.mjs';
const testPaths = [a, b, gate, opaque, fresh];
const observed = (file, extra = {}) => ({ path: file, elapsed_ms: null, complete: true, exit_code: 0,
  files: [file], directories: [], missing: [], opaque: [], ...extra });
const reach = { schema: 'web-tools-test-run/1', source: { repo: hub, checkout_sha: 'a'.repeat(40), dirty: false },
  runtime: { platform: 'linux', arch: 'x64', node: '22.24.0', concurrency: 3 },
  mode: 'full', complete: true, exit_code: 0, finished_at: '2026-11-23T12:00:00Z',
  tests: [observed(a, { files: [a, 'lib/a.js'], directories: ['plugins'], missing: ['optional/feature.json'] }),
    observed(b, { files: [b, 'lib/b.js'] }), observed(gate), observed(opaque, { opaque: ['spawn: python3 <b>untracked</b>'] })] };
const capturePath = 'data/tests/runs/2026-11/123-2.json';
const cost = { ...reach, source: { repo: hub, checkout_sha: 'b'.repeat(40), dirty: true },
  runtime: { platform: 'win32', arch: 'arm64', node: '24.22.3', concurrency: 1 },
  mode: 'selected', complete: false, exit_code: 1, wall_ms: 5000, sum_process_wall_ms: 10000,
  tests: [observed(a, { elapsed_ms: 1200, complete: false, exit_code: 1 })] };
let publicPayload = reach, latestPath = capturePath, failPrivate = false, heldPublic = null, heldPrivate = null;
const asked = [];
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static refFor(repo){ return repo === hub ? window.__app.ref : 'main'; }
  constructor(options){ this.options = options; }
  async get(file){
    asked.push({ ...this.options, file });
    if (file === 'data/tests/reach.json') {
      if (heldPublic) { const pending = heldPublic; heldPublic = null; return pending; }
      return { text: JSON.stringify(publicPayload) };
    }
    if (file === 'data/tests/latest.json') {
      if (failPrivate) throw new Error('Private run not captured yet');
      return { text: JSON.stringify({ schema: 'web-tools-test-measures/1', record: latestPath }) };
    }
    if (file === capturePath) {
      if (heldPrivate) { const pending = heldPrivate; heldPrivate = null; return pending; }
      return { text: JSON.stringify(cost) };
    }
    if (file === 'state/configs.json') return { text: '{"repos":{}}' };
    if (file === '.web-tools.json') return { text: '{"checking":{"execution":[]}}' };
    if (file === 'docs/tests.csv') return { text: 'path,test_count,method,runner,boot_smoke,test_names\n' +
      testPaths.map(p => `${p},1,pure,suite,,case`).join('\n') };
    if (file === 'docs/tests-authored.csv') return { text: 'path,kind,protects\n' +
      testPaths.map(p => `${p},${p === gate ? 'gate' : 'behavior'},<b>Protection</b>`).join('\n') };
    if (file === 'data/checks-reading/explanations.csv') throw new Error('No comparison fixture');
    return { text: readFileSync(path.join(repoRoot, file), 'utf8') };
  }
};
const { el } = await mount(window, 'map()');
const data = await mapScope(el, Alpine, tick);
const panel = () => el.querySelector('[data-test-observations]');
async function settled(){
  await tick(2);
  await until(() => !data.testObservationLoading && !!data.testsReg, 'test observations load', 5000);
  await tick(2);
}
await settled();

test('public observations name their captured source without presenting process costs as known', () => {
  assert.deepEqual(problems, []);
  assert.equal(data.testReach.source.checkout_sha, 'a'.repeat(40));
  assert.match(panel().querySelector('[data-test-reach-stamp]').textContent, /^\s*Full run\s+aaaaaaa\s/);
  assert.match(panel().querySelector('[data-test-reach-stamp] a').href, new RegExp('/tree/' + 'a'.repeat(40)));
  assert.match(panel().textContent, /Last observed cost: Unknown/);
  assert.equal(panel().querySelector('b'), null);
  assert.ok(!asked.some(row => row.file === 'data/tests/latest.json'));
  assert.ok(asked.filter(row => row.file === 'data/tests/reach.json').every(row => row.ref === 'codex/observations'));
  assert.ok(data.testObservedFileUrl(data.testObservationRows[0]).includes('/' + 'a'.repeat(40) + '/'));
});

test('reverse lookup includes readers, gates, opaque tests and tests without observations', async () => {
  for (const query of ['lib/a.js', 'plugins/new.js', 'optional/feature.json']) {
    data.testObservationPath = query; await tick(2);
    assert.deepEqual([...data.testObservationRows.map(row => row.path)], [a, gate, opaque, fresh]);
    assert.equal(data.testObservationUnknownPath, false);
    assert.equal(panel().querySelectorAll('[data-test-observed-row]').length, 4);
  }
  data.testObservationPath = 'lib/unobserved.js'; await tick(2);
  assert.equal(data.testObservationUnknownPath, true);
  assert.deepEqual([...data.testObservationRows.map(row => row.path)], [gate, opaque, fresh]);
  data.testObservationPath = '';
});

test('the diagram separates path-linked files from independently retained files without counting an overlapping gate twice', async () => {
  publicPayload = { ...reach, tests: reach.tests.map(row => row.path === gate
    ? { ...row, files: [gate, 'lib/a.js'] } : row) };
  await data.loadTestObservations(true);
  try {
    data.testObservationPath = 'lib/a.js'; await tick(2);
    assert.deepEqual([...data.testObservationDiagram.linked.map(row => row.path)], [a, gate]);
    assert.deepEqual([...data.testObservationDiagram.retained.map(row => row.path)], [opaque, fresh]);
    assert.equal(data.testObservationDiagram.total, 5);
    const diagram = panel().querySelector('[data-test-observation-diagram]');
    assert.match(diagram.textContent, /Whole test files · one-path lookup/);
    assert.match(diagram.textContent, /5 Node suite files/);
    assert.match(panel().textContent, /2 linked test files, 2 more always run/);
    assert.match(panel().querySelector('[data-test-lookup-count]').className, /tabular-nums/);
    assert.match(diagram.querySelector('[data-test-link-readers]').textContent, /Linked test files · 2/);
    assert.match(diagram.querySelector('[data-test-link-retained]').textContent, /Retained without a path link · 2/);
    assert.doesNotMatch(diagram.textContent, /each file is counted once|test:diff/, 'the limits are in the pop-up, not under the figure');
    const limits = diagram.querySelector('figcaption [data-test-tip-trigger]');
    assert.equal(limits.getAttribute('aria-label'), 'What observed links do not show');
    limits.click(); await tick(3);
    const told = el.querySelector('[data-test-link-limits]').textContent;
    assert.match(told, /each file is counted once/);
    assert.match(told, /test:diff checks all changed paths and runtime compatibility/);
    data.closeTestTip(); await tick();
    const paths = [...diagram.querySelectorAll('a')].map(link => link.textContent);
    assert.equal(paths.length, new Set(paths).size);
    data.testObservationPath = 'lib/unobserved.js'; await tick(2);
    assert.equal(data.testObservationDiagram.linked.length, 0);
    assert.equal(data.testObservationDiagram.retained.length, 3);
    const unknown = panel().querySelector('[data-test-observation-diagram]');
    assert.match(unknown.textContent, /No recorded path link/);
    assert.match(unknown.getAttribute('aria-label'), /from lib\/unobserved\.js to/);
    assert.doesNotMatch(unknown.textContent, /lib\/unobserved\.js/, 'the field above already shows the path');
    data.testObservationPath = ''; await tick(2);
    assert.equal(data.testObservationDiagram, null);
    assert.equal(panel().querySelector('[data-test-observation-diagram]'), null);
  } finally {
    publicPayload = reach;
    await data.loadTestObservations(true);
  }
});

test('a picked method says its meaning once, in its group heading', async () => {
  const notes = el.querySelector('[data-test-pick-notes]');
  data.toggleDim('method', 'pure'); await tick(2);
  assert.equal(notes.textContent.trim(), '');
  assert.deepEqual([...data.testGroups.map(g => g.method)], ['pure']);
  assert.ok(data.testGroups[0].hint.length > 10);
  assert.ok(el.querySelector('[data-test-row]').closest('[data-pattern="list"]').querySelector('[data-part="group"]').textContent.includes(data.testGroups[0].hint));
  data.toggleDim('kind', 'gate'); await tick(2);
  assert.match(notes.textContent, /kind gate:/);
  data.clearDims(); await tick(2);
});

test('large dependency groups keep a bounded sample and render file names and source paths as text', async () => {
  const previousRegistry = data.testsReg;
  const query = 'lib/<img>.js';
  const extras = Array.from({ length: 7 }, (_, i) => `node/test/<img>${i}.test.mjs`);
  data.testsReg = { ...previousRegistry, tests: [...previousRegistry.tests,
    ...extras.map(file => ({ path: file, kind: 'behavior', runner: 'suite', protects: '<img>' }))] };
  publicPayload = { ...reach, tests: [...reach.tests,
    ...extras.map(file => observed(file, { files: [file, query] }))] };
  await data.loadTestObservations(true);
  try {
    data.testObservationPath = query; await tick(2);
    const diagram = panel().querySelector('[data-test-observation-diagram]');
    assert.equal(data.testObservationDiagram.linked.length, 7);
    assert.equal(diagram.querySelectorAll('[data-test-link-readers] li').length, 4);
    assert.match(diagram.textContent, /\+3 more linked files/);
    diagram.querySelector('[data-test-more-linked]').click(); await tick(2);
    assert.equal(panel().querySelectorAll('[data-test-observed-row]').length, data.testObservationRows.length, 'which draws the rest of the list');
    assert.deepEqual([...data.testObservationRows.slice(0, 7).map(r => r.path)], extras, 'the linked files first');
    assert.equal(diagram.getAttribute('aria-label').includes(query), true);
    assert.equal(diagram.querySelector('[data-test-link-readers] a').textContent, data.testTitle({ path: extras[0] }));
    assert.equal(diagram.querySelector('[data-test-link-readers] a [data-title-tip]').getAttribute('data-title-tip'), extras[0]);
    assert.match(diagram.querySelector('[data-test-link-readers] a').getAttribute('href'), /%3Cimg%3E/);
    assert.equal(diagram.querySelector('img'), null);
    assert.deepEqual(problems, []);
  } finally {
    data.testObservationPath = '';
    data.testsReg = previousRegistry;
    publicPayload = reach;
    await data.loadTestObservations(true);
  }
});

test('per-file costs keep their venue, and the suite cost points to the testing program\'s measure', async () => {
  window.TOKEN = 'fixture'; window.__app._authState = 'auth'; await settled();
  assert.equal(data.testObservedRun.source.checkout_sha, 'b'.repeat(40));
  assert.equal(panel().textContent.match(/suite cost/gi).length, 1, 'the one line that points to the measure');
  const opened = [];
  window.__app.goProgram = (...a) => opened.push(a);
  panel().querySelector('[data-test-cost-measure]').click();
  assert.equal(JSON.stringify(opened), '[["testing","measures"]]');
  const stamp = panel().querySelector('[data-test-cost-stamp]');
  assert.match(stamp.textContent, /Selected run · observations incomplete · exit 1 · dirty source\s+bbbbbbb\s+win32\/arm64/,
    'whatever was not a whole clean pass stays on the line');
  stamp.querySelector('[data-test-tip-trigger]').click(); await tick(3);
  const facts = el.querySelector('[data-test-run-facts]').textContent;
  for (const fact of ['win32/arm64 · Node 24.22.3 · concurrency 1', 'bbbbbbb', '2026-11-23 12:00 UTC', 'exit 1'])
    assert.ok(facts.includes(fact), fact);
  assert.equal(data.testTipTitle, 'Observed cost');
  panel().querySelector('[data-test-reach-stamp] [data-test-tip-trigger]').click(); await tick(3);
  assert.match(el.querySelector('[data-test-run-facts]').textContent, /Full run · observations complete · exit 0/,
    'and what the short line leaves unsaid is said in full');
  assert.equal(data.testTipTitle, 'Observed reach');
  data.closeTestTip(); await tick();
  assert.equal(data.testObservationRows.find(row => row.path === a).cost_ms, 1200);
  assert.equal(data.testObservationRows.find(row => row.path === b).cost_ms, null);
  assert.ok(asked.filter(row => row.file === 'data/tests/latest.json' || row.file === capturePath)
    .every(row => row.repo === registry && row.ref === 'background'));
});

test('a row names its cost and opens what it read in the panel-tip, and no accordion holds it', async () => {
  const row = panel().querySelector('[data-test-observed-row]');
  const shown = data.testObservationRows[0];
  assert.match(row.textContent, /Last observed cost: /);
  assert.equal(row.querySelector('a').textContent, data.testTitle(shown));
  assert.equal(data.testReasonText(['Always: gate', 'Always: untracked dependency', 'Reads path']), 'Reads path · Always: gate, untracked dependency');
  assert.equal(panel().querySelector('details'), null);
  row.querySelector('[data-dep-open]').click(); await settled();
  const tip = document.querySelector('[data-test-dependencies]');
  for (const d of shown.dependencies) assert.ok(tip.textContent.includes(d.path), d.path);
  assert.deepEqual([...tip.querySelectorAll('h4')].map(h => h.textContent.trim().split(/\s+/)[0]).filter(k => k !== 'Dependency'),
    [...data.dependencyGroups(shown)].map(g => g.kind), 'one heading a way of reading');
  assert.deepEqual(JSON.parse(JSON.stringify(data.dependencyGroups(shown))), [{ kind: 'Read', paths: [a, 'lib/a.js'] },
    { kind: 'Directory', paths: ['plugins'] }, { kind: 'Absent', paths: ['optional/feature.json'] }]);
  data.closeTestTip(); await settled();
});

test('private absence and invalid pointers leave public reach available without requesting an unsafe path', async () => {
  failPrivate = true; await data.loadTestObservations(true); await tick(2);
  assert.match(data.testObservationPrivateError, /not captured yet/);
  assert.equal(data.testReach.source.checkout_sha, 'a'.repeat(40));
  assert.equal(data.testObservedRun, null);
  failPrivate = false; latestPath = '../secret'; await data.loadTestObservations(true);
  assert.match(data.testObservationPrivateError, /Invalid captured-run pointer/);
  assert.ok(!asked.some(row => row.file === '../secret'));
  latestPath = capturePath;
});

test('sign-out clears private costs on another tab and a late response cannot restore them', async () => {
  let release;
  heldPrivate = new Promise(resolve => { release = resolve; });
  const old = data.loadTestObservations(true); await tick(3);
  await until(() => asked.at(-1)?.file === capturePath, 'private capture starts', 5000);
  data.setTab('aims'); window.TOKEN = ''; window.__app._authState = 'public'; await tick(3);
  assert.equal(data.testObservedRun, null);
  assert.equal(data.testObservedRecord, '');
  release({ text: JSON.stringify(cost) }); await old;
  assert.equal(data.testObservedRun, null);
  data.setTab('tests'); await settled();
});

test('a late public response cannot replace observations for the newly selected revision', async () => {
  let release;
  heldPublic = new Promise(resolve => { release = resolve; });
  const old = data.loadTestObservations(true); await tick(2);
  publicPayload = { ...reach, source: { ...reach.source, checkout_sha: 'c'.repeat(40) } };
  window.__app.ref = 'codex/new-observations'; await settled();
  assert.equal(data.testReach.source.checkout_sha, 'c'.repeat(40));
  release({ text: JSON.stringify(reach) }); await old;
  assert.equal(data.testReach.source.checkout_sha, 'c'.repeat(40));
  assert.deepEqual(problems, []);
});

test('an incomplete initial baseline stays visible as pending and malformed dependency paths are nonfatal', async () => {
  publicPayload = { schema: 'web-tools-test-run/1', source: { checkout_sha: null }, runtime: {},
    mode: 'full', complete: false, exit_code: null, tests: [] };
  await data.loadTestObservations(true); await tick(2);
  assert.match(panel().textContent, /Awaiting first observed full run/);
  data.testObservationPath = 'lib/a.js'; await tick(2);
  assert.equal(data.testObservationDiagram, null);
  assert.equal(panel().querySelector('[data-test-observation-diagram]'), null);
  publicPayload = { ...reach, tests: [observed(a, { files: ['../outside'] })] };
  await data.loadTestObservations(true);
  assert.match(data.testObservationError, /Invalid test dependency/);
  assert.equal(data.testReach, null);
  assert.ok(data.testsReg.tests.length);
  assert.deepEqual(problems, []);
});
