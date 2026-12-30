// Public definitions and private rows have the same keys. Exercise both
// readers in one mounted Map so a late reply cannot restore private state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, gh, open, problems } = await mapPage();
const key = (name) => REGISTRY + ':data/design/' + name + '.csv';
const files = {
  [HUB + ':docs/writers.csv']: 'writer,name,machine\nalpha,Public role,worker\n',
  [HUB + ':docs/machines.csv']: 'machine,label\nworker,Local\n',
  [HUB + ':docs/direct-to-main.csv']: 'process,writer\n',
  [HUB + ':docs/credentials.csv']: 'credential,label\n',
  [HUB + ':docs/intents.csv']: 'intent,label,path\n',
  [key('writers')]: 'writer,name,machine,credential\nalpha,Private assignment,worker,sample\nbeta,Other role,worker,\n',
  [key('machines')]: 'machine,label\nworker,Sample desk\n',
  [key('credentials')]: 'credential,label\nsample,Sample role\n',
  [key('direct-to-main')]: 'process,writer\nwork,beta\n',
  [key('intents')]: 'intent,label,path\npick,Example,start:you;alpha;dest:main\n',
};
function signIn(active) {
  window.TOKEN = active ? 'gh_test' : '';
  window.__app.hasToken = () => active;
  window.__app._authState = active ? 'auth' : 'public';
}
test('public definitions load without a private request, authorized rows join by key and clear on sign-out', async () => {
  const m = await open('set', { host: '', files });
  const data = m.part;
  await until(() => data.writersReg?.[0]?.name === 'Public role', 'public roles');
  assert.equal(gh.reads.some(s => s.includes(':data/design/')), false);
  signIn(true);
  await until(() => data.writersReg?.length === 2, 'authorized writers');
  assert.equal(data.writersPublic, false);
  assert.equal(data.writersReg[0].name, 'Private assignment');
  assert.equal(data.writersMachines[0].label, 'Sample desk');
  assert.equal(data.writersMain[0].writers[0], 'beta');
  assert.equal(data.writersCredentials[0].label, 'Sample role');
  assert.equal(data.writersIntents[0].steps[1], 'alpha');
  signIn(false);
  await until(() => data.writersReg?.[0]?.name === 'Public role', 'return to public definitions');
  assert.equal(data.writersReg.length, 1);
  assert.equal(data.writersMachines[0].label, 'Local');
  assert.equal(data.writersMain.length + data.writersCredentials.length + data.writersIntents.length, 0);
  assert.doesNotMatch(m.sees(), /Private assignment|Sample desk/);
  assert.deepEqual(problems, []);
  m.done();
});
test('one unavailable private file leaves the whole public join intact', async () => {
  const m = await open('set', { host: '', token: true, files: { ...files, [key('machines')]: 404 } });
  await until(() => m.part.writersReg, 'public fallback');
  assert.equal(m.part.writersPublic, true);
  assert.equal(m.part.writersReg[0].name, 'Public role');
  assert.equal(m.part.writersCredentials.length, 0);
  m.done();
});
test('signing out during a read drops the old response including secondary tables', async () => {
  let finish;
  const m = await open('set', { host: '', token: true, files: { ...files,
    [key('machines')]: () => new Promise(resolve => { finish = resolve; }) } });
  await until(() => finish, 'waiting for private data');
  const originalRead = m.part.loadWriters();
  signIn(false);
  await until(() => m.part.writersReg?.[0]?.name === 'Public role', 'public answer');
  finish(files[key('machines')]);
  await originalRead;
  assert.equal(m.part.writersMachines[0].label, 'Local');
  assert.equal(m.part.writersCredentials.length, 0);
  m.done();
});
test('the public registry describes each layer and keeps personal destinations and credentials out of public rows', () => {
  const rows = name => window.Csv.rows(committed('docs/' + name + '.csv')[HUB + ':docs/' + name + '.csv']);
  const defs = rows('registries');
  for (const r of defs) assert.ok(['software', 'deployment', 'operational'].includes(r.layer), r.id);
  for (const id of ['machines', 'writers', 'credentials', 'direct-to-main', 'outposts', 'intents'])
    assert.equal(defs.find(r => r.id === id)?.layer, 'deployment');
  for (const r of rows('direct-to-main')) assert.equal(r.target_repo, 'web-tools');
  for (const r of rows('writers')) assert.ok(!r.credential && !r.defined_in.includes('@'), r.writer);
  for (const r of rows('credentials')) assert.ok(!r.held_at && !r.commits_as, r.credential);
  for (const r of rows('outposts')) assert.ok(r.declared.startsWith(HUB + ':'), r.id);
  for (const r of rows('machines')) assert.equal(r.runners, '');
});
