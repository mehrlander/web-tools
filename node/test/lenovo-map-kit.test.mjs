// The Map's two diagram tabs, Lenovo (lib/alpineComponents/lenovo-map.js) and
// Session processing, drawn by one component, diagramMap
// (lib/alpineComponents/diagram-map.js), from two files its getters read off
// window: alpineComponents/program.js (window.Programs) and
// kits/figure-lanes.js. window is not reactive, so the component's `kit` flag
// turning true in loadKit is what makes those getters run again.
//
// A reader who reaches a tab from another Map tab arrives with some kits
// already loaded. If `kit` started true with one of the two absent, loadKit
// would set it to the value it already has, and a getter that ran before the
// second arrived would keep its empty result: the diagram was missing by
// navigation and present by address.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const run = file => new window.Function(readFileSync(path.join(repoRoot, file), 'utf8'))();
run('lib/vanilla-bundle.js');
run('lib/kits/csv.js');
const Alpine = await startAlpine(window, ['lib/alpineComponents/diagram-map.js', 'lib/alpineComponents/lenovo-map.js']);

const mount = async (markup) => {
  const host = window.document.createElement('div');
  host.innerHTML = markup;
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  for (let i = 0; i < 6; i++) await tick(3);
  const el = host.querySelector('[data-diagram-map]').closest('[x-data]');
  return { host, el, data: Alpine.$data(el), done() { Alpine.destroyTree(host); host.remove(); } };
};
const TABS = { Lenovo: '<div x-data="lenovoMap()"></div>', 'Session processing': '<div x-data="diagramMap(\'session-flow\')"></div>' };

// No token below, so load() returns before it reads anything.
for (const [name, markup] of Object.entries(TABS)) {
  test(`the ${name} tab starts with kit false while a file its getters read is absent`, async () => {
    window.Diagram = {};
    delete window.Programs;
    delete window.FigureLanes;
    assert.equal((await mount(markup)).data.kit, false, 'kits/diagram.js alone, as another Map tab leaves it');
    window.Programs = {};
    assert.equal((await mount(markup)).data.kit, false, 'kits/figure-lanes.js still absent');
    delete window.Programs;
    window.FigureLanes = {};
    assert.equal((await mount(markup)).data.kit, false, 'program.js still absent');
  });
  test(`the ${name} tab starts with kit true once both are loaded`, async () => {
    window.Programs = {};
    window.FigureLanes = { usable: () => false };
    assert.equal((await mount(markup)).data.kit, true);
  });
}

// ── With a token: the declaration read, drawn and linked ───────────────────
const JOBS = 'id,label,starts,tick_order,call,trigger\npoller,Poller,tick,0,script,each minute\nstep1,Step 1,tick,1,text,\n';
const FLOW = 'id,stage,kind,lane,label,order,jobs,call,short\ncloud,sources,lane,,Cloud,1,,,Cloud\nrecord,record,lane,,The record,1,,,Record\nrecord-1,record,field,record,prompts,1,,,\ntopics,processing,lane,,Topics,1,step1,,Topics\ntopics-step,processing,step,topics,Two calls,1,,text,\n';
const DIAGRAMS = [
  { key: 'gemini', label: 'Lenovo jobs', nodes: 'jobs.csv', edges: 'jobs-e.csv', layout: 'lanes', lanes: { by: 'starts', rows: [{ key: 'tick', label: 'Each tick' }] } },
  { key: 'session-flow', label: 'Session processing', nodes: 'flow.csv', edges: 'flow-e.csv', layout: 'stages', stages: { by: 'stage', rows: [{ key: 'sources', label: 'Sources' }, { key: 'record', label: 'Record' }, { key: 'processing', label: 'Processing' }] } },
];
const FILES = { 'jobs.csv': JOBS, 'jobs-e.csv': 'from,to\npoller,step1\n', 'flow.csv': FLOW, 'flow-e.csv': 'from,to\ncloud,record\nrecord,topics\n' };
let manifest;
const went = [], stamped = [];
const signIn = () => {
  window.__app = Alpine.reactive({ hasToken: () => true, mapCtx: { job: '', lane: '' },
    setMapCtx(s) { stamped.push(JSON.stringify(s)); this.mapCtx = { ...this.mapCtx, ...s }; }, goMapItem: (tab, id) => went.push(tab + ':' + id) });
  window.GH = class { async get(f) { const text = f === '.web-tools.json' ? JSON.stringify(manifest) : FILES[f]; if (text === undefined) throw new Error('Not found: ' + f); return { text }; } };
  delete window.Programs; delete window.FigureLanes;
  window.gh = { load: async f => { if (/program\.js|figure-lanes\.js/.test(f)) run('lib/' + f); } };
};

test('an absent `diagrams` field is named in the error, with the file it belongs in', async () => {
  signIn();
  manifest = { programs: [] };
  const m = await mount(TABS['Session processing']);
  assert.match(m.data.error, /mehrlander\/web-tools-private:\.web-tools\.json has no `diagrams` field/);
  assert.match(m.host.querySelector('[role="alert"]').textContent, /diagrams/);
  m.done();
});

test('each tab draws its own diagram once the kits arrive, its compact form first, and a chip opens the other tab', async () => {
  signIn();
  manifest = { programs: [], diagrams: DIAGRAMS };
  const flow = await mount(TABS['Session processing']);
  assert.equal(flow.data.error, '');
  const drawn = [...flow.host.querySelectorAll('[data-diagram]')].map(n => n.dataset.diagram);
  assert.deepEqual(drawn, ['session-path', 'program-figure-stages']);
  assert.equal(flow.data.pick, 'cloud', 'the first card is open');
  assert.deepEqual(stamped, [], 'and the address does not name it until a reader picks');
  flow.host.querySelector('[data-part="compact"] [data-node="topics"]').click();
  await tick(3);
  assert.equal(flow.data.pick, 'topics');
  assert.deepEqual(stamped, ['{"lane":"topics"}']);
  assert.ok([...flow.host.querySelectorAll('[data-node="topics"]')].every(n => n.getAttribute('aria-selected') === 'true'), 'marked in both drawings');
  flow.host.querySelector('[data-fig-link="gemini"]').click();
  assert.deepEqual(went, ['lenovo:step1']);
  flow.done();
  const jobs = await mount(TABS.Lenovo);
  assert.deepEqual([...jobs.host.querySelectorAll('[data-diagram]')].map(n => n.dataset.diagram), ['program-figure-compact', 'program-figure-lanes']);
  assert.equal(jobs.host.querySelector('[role="tab"]'), null, 'one diagram, no strip of them');
  assert.ok(jobs.host.querySelector('[data-lenovo-place="Background program"]'));
  jobs.host.querySelector('[data-fig-link="session-flow"]').click();
  assert.deepEqual(went, ['lenovo:step1', 'session-processing:topics']);
  window.__app.mapCtx = { job: 'step1', lane: '' };
  await tick(3);
  assert.equal(jobs.data.pick, 'step1', 'a restored address moves the pick');
  jobs.done();
});
