// The Map's four config-cache loaders share one fresh read. Work
// declarations, the data census, estate columns and test execution each read
// the registry's state/configs.json FRESH; loaders that open within a minute
// of each other share one read (readConfigsCache in kits/work-declarations.js), a forced load
// starts a new one, a failed read is not kept, and a configs-refreshed ends
// the share. Driven through the real component, so the count is what a Map
// load would send.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tick, until } from './bootstrap.mjs';
import { HUB, mapPage, REGISTRY } from './map-page.mjs';
import { mapScope } from './map-source.mjs';

const { window, problems, gh, open, Alpine } = await mapPage();
// map.js runs in the jsdom realm, so its Date is this one.
let skew = 0;
const realNow = window.Date.now.bind(window.Date);
window.Date.now = () => realNow() + skew;

const member = 'example/member', columns = 'data/columns.csv';
const configs = { repos: {
  [HUB]: { config: { estate: true } },
  [member]: { config: { estate: true, data: { columns: [{ path: columns, table: 'table', column: 'column' }] } } },
} };
let answer = configs;
const page = await open('data', { host: '', token: true, files: {
  [REGISTRY + ':state/configs.json']: async () => { await tick(1); return answer; },
  [HUB + ':.web-tools.json']: { estate: true },
  [member + ':.web-tools.json']: { estate: true },
  [member + ':' + columns]: 'table,column,column_primitive\nlist.csv,name,key\n',
} });
const data = await mapScope(page.el.firstElementChild, Alpine, tick);
const reads = () => gh.requests.filter(r => r.path === 'contents/state/configs.json');
async function settled(){
  await tick(3);
  await until(() => !data.dataLoading && !data.estateColumnsLoading && !data.workLoading && !data.testExecutionLoading, 'the loads to settle');
  await tick();
}
// How many reads of the config cache `act` sends.
async function sent(act){ const before = reads().length; await act(); await settled(); return reads().length - before; }
await settled();

test('loaders opening within the window read the config cache once', async () => {
  assert.deepEqual(problems, []);
  assert.equal(reads().length, 1, 'Data opens two loaders, which share one read');
  assert.ok(data.dataCensus.some(s => s.repo === member), 'the census used the shared cache');
  assert.equal(data.estateColumns[0]?.rows.length, 1, 'estate columns used the shared cache');
  assert.equal(await sent(() => Promise.all([data.loadWorkDeclarations(), data.loadTestExecution()])), 0, 'two more loaders a moment later share it too');
  assert.ok(data.workSources.some(s => s.repo === member));
  assert.ok(reads().every(r => r.repo === REGISTRY && r.ref === 'main' && r.cache === 'no-store'),
    'the shared read is still a fresh read of the registry on main');
});

test('a forced load starts a new read, which later loaders share', async () => {
  assert.equal(await sent(() => data.loadEstateColumns(true)), 1);
  assert.equal(await sent(() => data.refreshDataCensus()), 0);
});

test('a load after the window reads again', async () => {
  skew += 61_000;
  assert.equal(await sent(() => data.refreshEstateColumns()), 1);
  assert.equal(data.estateColumns[0]?.rows.length, 1);
});

test('a failed read is not shared', async () => {
  answer = 500;
  assert.equal(await sent(() => data.loadEstateColumns(true)), 1);
  assert.match(data.estateColumnsErr.join(' '), /Estate declarations unavailable/);
  answer = configs;
  assert.equal(await sent(() => data.refreshEstateColumns()), 1, 'the next loader reads again rather than reusing the failure');
  assert.equal(data.estateColumnsErr.length, 0);
  assert.equal(data.estateColumns[0]?.rows.length, 1);
});

test('a configs-refreshed ends the share, and its reloads share one read', async () => {
  assert.equal(await sent(() => window.document.dispatchEvent(new window.CustomEvent('web-tools:configs-refreshed'))), 1);
});

test('another token does not share the read', async () => {
  window.TOKEN = 'token-b';
  assert.equal(await sent(() => data.refreshEstateColumns()), 1);
  assert.deepEqual(problems, []);
});
