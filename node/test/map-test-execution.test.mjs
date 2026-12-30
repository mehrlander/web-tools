// Workflow-backed explanations preserve source revisions and private visibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { makeWindow, mount, startAlpine, tick, repoRoot, until, STATE_FILES } from './bootstrap.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow();
const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/work-declarations.js', ...MAP_FILES]);
window.jsyaml = yaml;
window.__app = Alpine.reactive({ mapTab: 'tests', _authState: 'public', hasToken(){ return this._authState === 'auth'; } });
window.history.replaceState({}, '', '?view=map&tab=tests&use=codex/tests-preview');
window.TOKEN = '';
const hub = 'mehrlander/web-tools', member = 'example/member';
const declaration = { workflow: '.github/workflows/check.yml', job: 'verify', step: 'Check', purpose: '<b>Protect the records</b>', limits: 'Only the named checks.', checks: [{ path: 'tools/check.py', purpose: 'Retain cited records.' }] };
const config = { [hub]: { checking: { execution: [declaration] } }, [member]: { estate: true, checking: { execution: [declaration] } } };
let memberRef = 'main', heldWorkflow, failMember = false;
const asked = [];
const workflow = `name: Records
on:
  pull_request:
    paths: ['data/**']
  workflow_dispatch:
jobs:
  verify:
    runs-on: windows-latest
    if: github.event_name != 'push'
    steps:
      - name: Check
        run: |
          python tools/check.py
        if: success()
`;
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static refFor(repo){ return repo === member ? memberRef : 'codex/tests-preview'; }
  constructor(opts){ this.opts = opts; }
  async get(file){
    asked.push({ ...this.opts, file });
    if (file === '.web-tools.json') return { text: JSON.stringify(config[this.opts.repo]) };
    if (file === 'state/configs.json') return { text: JSON.stringify({ repos: Object.fromEntries(Object.entries(config).map(([repo, c]) => [repo, { config: c }])) }) };
    if (file === declaration.workflow) {
      if (this.opts.repo === hub && heldWorkflow) { const pending = heldWorkflow; heldWorkflow = null; return pending; }
      if (this.opts.repo === member && failMember) throw new Error('Workflow temporarily unavailable');
      return { text: workflow };
    }
    if (file === 'data/design/scheduled-tasks.csv') return { text: '' };
    return { text: readFileSync(path.join(repoRoot, file), 'utf8') };
  }
};
const { el } = await mount(window, 'map()');
const data = await mapScope(el, Alpine, tick);
async function settled(){
  await tick(2);
  await until(() => !data.testExecutionLoading, 'the workflow reads to settle');
  await tick();
}
await settled();

test('workflow facts come from YAML at the selected public revision', () => {
  assert.deepEqual(problems, []);
  const group = data.testExecutionGroups[0], row = group.runs[0];
  assert.equal(group.ref, 'codex/tests-preview');
  assert.equal(row.command, 'python tools/check.py');
  assert.equal(row.machine, 'GitHub-hosted machine: windows-latest');
  assert.equal(row.triggers, 'pull_request, workflow_dispatch');
  assert.match(row.conditions, /data\/\*\*/);
  assert.match(row.conditions, /^pull_request: paths data\/\*\*/, 'an event filter reads as words');
  assert.equal(data.eventFilters({ branches: ['main'], 'paths-ignore': ['a/**'], inputs: { why: { description: 'Reason' } } }),
    'branches main; paths-ignore a/**', "a dispatch's inputs are parameters, not conditions");
  assert.equal(data.eventFilters([{ cron: '0 3 * * *' }]), 'cron 0 3 * * *');
  assert.match(row.conditions, /job: github.event_name/);
  assert.match(row.conditions, /step: success/);
  assert.equal(el.querySelector('[data-test-execution] b'), null);
  assert.ok(!asked.some(a => a.file === 'state/configs.json'));
  assert.ok(asked.filter(a => a.file === declaration.workflow).every(a => a.ref === group.ref));
});

test("a run's limits open from its card, in the tab's panel-tip, and Escape gives focus back", async () => {
  const card = el.querySelector('[data-test-run]'), info = card.querySelector('[data-test-tip-trigger]');
  assert.doesNotMatch(card.textContent, /Only the named checks/);
  assert.match(info.getAttribute('aria-label'), /^What .* does not show$/);
  info.click(); await tick(3);
  const panel = el.querySelector('[data-test-tip-panel]');
  assert.equal(panel.querySelector('[data-test-run-limits]').textContent, 'Only the named checks.');
  assert.equal(info.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.getAttribute('aria-label'), info.getAttribute('aria-label'));
  panel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(3);
  assert.equal(data.testTip, null);
  assert.ok(window.document.activeElement === info, 'focus is back on the control');
});

test('two runs of one workflow keep their pop-ups apart', async () => {
  const [run] = data.testExecutionGroups[0].runs, other = { ...run };
  await data.showTestTip('run', run, el.querySelector('[data-test-run] [data-test-tip-trigger]'), true);
  assert.equal(data.testTipIs('run', run), true);
  assert.equal(data.testTipIs('run', other), false);
  data.closeTestTip(); await tick();
});

test('the chart, the filters and the list come before what runs the checks, and the toolbar leads there', async () => {
  const at = sel => el.querySelector(sel), order = ['[data-diagram="map-tests-kinds"]', '[data-test-filters]', '[data-test-row]',
    '[data-test-execution]', '[data-test-observations]'];
  for (let i = 1; i < order.length; i++)
    assert.ok(at(order[i - 1]).compareDocumentPosition(at(order[i])) & window.Node.DOCUMENT_POSITION_FOLLOWING, order[i] + ' follows ' + order[i - 1]);
  for (const [ref, sel] of [['testRuns', order[3]], ['testReachHead', order[4]]]) {
    at(`[data-test-jump="${ref}"]`).click(); await tick();
    assert.ok(window.document.activeElement === at(sel + ' h3'), sel + ' has the focus');
    at(sel + ' [data-test-top]').click(); await tick();
    assert.ok(window.document.activeElement === at(`[data-test-jump="${ref}"]`), 'Top goes back to the link that led there');
  }
});

test('the chart reads the same before and after the workflow files land', () => {
  const groups = data.testExecutionGroups, drawn = data.testsKindsHtml;
  assert.ok(groups.length);
  try { data.testExecutionGroups = []; assert.equal(data.testsKindsHtml, drawn); } finally { data.testExecutionGroups = groups; }
});

test('a picked chip dims the bars outside it', async () => {
  const bars = () => { const box = window.document.createElement('div'); box.innerHTML = data.testsKindsHtml;
    return [...box.querySelectorAll('[data-node]')].flatMap(cell => [...cell.firstElementChild.children]
      .map(bar => ({ cell: cell.dataset.node, gate: bar.classList.contains(data.kindDot('gate')), dim: bar.classList.contains('opacity-25') }))); };
  try {
    assert.ok(bars().length && bars().every(b => !b.dim));
    data.toggleDim('kind', 'gate'); assert.ok(bars().every(b => b.dim === !b.gate));
    data.clearDims(); const method = bars()[0].cell.split('|')[0];
    data.toggleDim('method', method); assert.ok(bars().every(b => b.dim === !b.cell.startsWith(method + '|')));
  } finally { data.clearDims(); await tick(); }
});

test('a kind wears no verdict colour', () => {
  for (const kind of ['gate', 'behavior']) assert.doesNotMatch(data.kindDot(kind), /success|error|warning/, kind);
  assert.notEqual(data.kindDot('gate'), data.kindDot('behavior'));
});

test('runner expressions and self-hosted labels are not presented as GitHub machines', () => {
  const doc = yaml.load(workflow);
  doc.jobs.verify['runs-on'] = ['self-hosted', 'windows'];
  assert.equal(data.executionRow(declaration, doc).machine, 'Self-hosted runner: self-hosted, windows');
  doc.jobs.verify['runs-on'] = '${{ matrix.os }}';
  assert.equal(data.executionRow(declaration, doc).machine, 'Workflow runner: ${{ matrix.os }}');
});

test('missing or duplicate steps and invalid source paths fail visibly', () => {
  const doc = yaml.load(workflow);
  assert.throws(() => data.executionRow({ ...declaration, job: 'gone' }, doc), /job not found/);
  assert.throws(() => data.executionRow({ ...declaration, step: 'gone' }, doc), /step not found/);
  doc.jobs.verify.steps.push(doc.jobs.verify.steps[0]);
  assert.throws(() => data.executionRow(declaration, doc), /ambiguous/);
  for (const workflow of ['../check.yml', 'https://example.com/check.yml', '.github/workflows/../check.yml'])
    assert.throws(() => data.executionRow({ ...declaration, workflow }, doc), /Invalid/);
});

test('authentication and selection read a member declaration and workflow at the same revision', async () => {
  memberRef = 'codex/member-preview';
  window.TOKEN = 'fixture'; window.__app._authState = 'auth';
  await settled();
  assert.equal(data.testExecutionGroups.length, 2);
  assert.ok(asked.some(a => a.repo === member && a.file === '.web-tools.json' && a.ref === memberRef));
  assert.ok(asked.some(a => a.repo === member && a.file === declaration.workflow && a.ref === memberRef));
  assert.ok(asked.filter(a => a.file === 'state/configs.json').every(a => a.repo === 'mehrlander/web-tools-private' && a.ref === 'main'));
  // Per segment, the way RepoAddress.github encodes every ref: the slash stays.
  assert.equal(data.executionFileUrl(data.testExecutionGroups[1], 'tools/check.py'),
    'https://github.com/example/member/blob/codex/member-preview/tools/check.py');
});

test('a failed workflow keeps the source link and refresh recovers without stale success', async () => {
  failMember = true; await data.loadTestExecution(true);
  assert.match(data.testExecutionError, /temporarily unavailable/);
  await tick(2);
  const above = () => !!data.leftOut.tests?.some((x) => /workflow run/.test(x.why));
  assert.equal(above(), false, 'the tab says it itself');
  data.goesWithout('tests', 'A workflow run shows no detail', 'a fault', 'testExecutionError');
  const row = data.testExecutionGroups[1].runs[0];
  assert.ok(row.error);
  assert.equal(row.command, undefined);
  assert.equal(row.workflow, declaration.workflow);
  failMember = false; await data.loadTestExecution();
  assert.equal(data.testExecutionError, '');
  assert.equal(above(), false, 'the line above the tab goes with the failure');
  assert.equal(data.testExecutionGroups[1].runs[0].command, 'python tools/check.py');
});

test('sign-out clears private rows on another tab and invalidates an older response', async () => {
  let release;
  heldWorkflow = new Promise(resolve => { release = resolve; });
  const old = data.loadTestExecution(true);
  await tick(2);
  data.setTab('aims');
  window.TOKEN = ''; window.__app._authState = 'public';
  await tick(3);
  assert.equal(data.testExecutionGroups.length, 0);
  release({ text: workflow }); await old;
  assert.equal(data.testExecutionGroups.length, 0);
  data.setTab('tests'); await settled();
  assert.deepEqual([...data.testExecutionGroups.map(g => g.repo)], [hub]);
  assert.deepEqual(problems, []);
});

test('committed Web Tools execution declarations resolve to real workflow commands', () => {
  const manifest = JSON.parse(readFileSync(path.join(repoRoot, '.web-tools.json'), 'utf8'));
  assert.ok(manifest.checking.execution.length);
  for (const d of manifest.checking.execution) {
    const row = data.executionRow(d, yaml.load(readFileSync(path.join(repoRoot, d.workflow), 'utf8')));
    assert.ok(row.command.length);
  }
});
