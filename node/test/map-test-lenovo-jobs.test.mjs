// The Lenovo's checking jobs under "How checks run": what each result says, and
// that one nobody could read never looks like a pass. Every record is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { makeWindow, tick, repoRoot, captureAlpineErrors, STATE_FILES } from './bootstrap.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow({ html: '<div id="map" x-data="map()"></div>' });
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
window.jsyaml = yaml;
window.__app = Alpine.reactive({ mapTab: 'tests', _authState: 'public', hasToken(){ return this._authState === 'auth'; } });
window.history.replaceState({}, '', '?view=map&tab=tests');
window.TOKEN = '';

const registry = 'mehrlander/web-tools-private', TASKS = 'data/design/scheduled-tasks.csv';
const row = (id, watches, schedule, args, { runner = 'daemon', authority = 'observe', status = 'on' } = {}) =>
  [id, `"${id}, told in full"`, watches, runner, `${registry}@main:tools/${id}.py`, `"${schedule}"`, args, authority, '', 'none', status].join(',');
const csv = ['id,keeps,watches,runner,entry,schedule,with,authority,budget,findings_to,status',
  row('good', "example/one's main", '*/5 * * * *', 'repo=example/one;context=lenovo/a;run=tools/a.py;main='),
  row('bad', "example/one's main", '*/10 * * * *', 'repo=example/one;context=lenovo/b;run=tools/b.py'),
  row('absent', "example/two's main", '*/10 * * * *', 'repo=example/two;context=lenovo/a;run=tools/a.py'),
  row('records', 'example records', '7,22,37,52 * * * *', 'check=records;post='),
  row('copies', 'example copies', '40 10 * * *', 'out=state/copies.json', { status: 'off' }),
  row('refresher', 'x', '0 1 * * *', '', { authority: 'refresh' }),
  row('elsewhere', 'x', '0 1 * * *', '', { runner: 'hosted' })].join('\n');
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
const record = (context, state, description, more) => ({ name: context, text: JSON.stringify(
  { repo: 'example/one', context, sha: 'abcdef0123456', state, description, checked: ago(2), url: 'https://github.com/example/log', ...more }) });
const missing = Object.assign(new Error('Not Found'), { status: 404 });
let mains, copies, tasks;
const reset = () => {
  mains = [record('lenovo/a', 'success', 'passed in 2s: all'), record('lenovo/b', 'failure', 'exit 1: broken'), { name: 'junk', text: '{' }];
  copies = JSON.stringify({ checked_at: ago(5), summary: { files: 3, copies_edited: 2, copies_missing: 0 } });
  tasks = csv;
};
reset();
const asked = [];
const give = v => { if (v instanceof Error) throw v; return v; };
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static ago(iso){ return Math.round((Date.now() - Date.parse(iso)) / 3600e3) + 'h ago'; }
  constructor(opts){ this.opts = opts; }
  async folderFiles(folder){ asked.push(this.opts.ref + ':' + folder); return give(mains); }
  async get(file){
    if (this.opts.repo === registry) asked.push(this.opts.ref + ':' + file);
    if (file === TASKS) return { text: give(tasks) };
    if (file === 'state/copies.json') return { text: give(copies) };
    if (file === '.web-tools.json') return { text: '{}' };
    if (file === 'state/configs.json') return { text: '{"repos":{}}' };
    return { text: readFileSync(path.join(repoRoot, file), 'utf8') };
  }
};
for (const file of ['lib/kits/repo-address.js', 'lib/kits/csv.js', 'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/work-declarations.js', ...MAP_FILES])
  new window.Function(readFileSync(path.join(repoRoot, file), 'utf8'))();
Alpine.start();
const el = window.document.getElementById('map'), data = await mapScope(el, Alpine, tick);
async function settled(){
  await tick(2);
  for (let i = 0; data.testExecutionLoading && i < 30; i++) await tick();
  await tick();
}
const reload = async () => { await data.loadTestExecution(true); await tick(2); };
const card = id => el.querySelector(`[data-lenovo-job="${id}"]`);
const result = id => card(id).querySelector('[data-lenovo-result]');
const icon = id => result(id).querySelector('i').className;
const text = node => node.textContent.replace(/\s+/g, ' ').trim();
await settled();

test('a reader with no token sees no job and asks for none', () => {
  assert.equal(el.querySelector('[data-lenovo-job]'), null);
  assert.ok(!asked.some(a => a.includes(TASKS)));
  assert.equal(data.testExecutionError, '');
});

test('signed in, the jobs the daemon runs that only report are shown, for three calls', async () => {
  asked.length = 0;
  window.TOKEN = 'fixture'; window.__app._authState = 'auth';
  await settled();
  assert.deepEqual([...el.querySelectorAll('[data-lenovo-job]')].map(n => n.dataset.lenovoJob), ['good', 'bad', 'absent', 'records', 'copies']);
  assert.deepEqual(asked.filter(a => /scheduled-tasks|main-checks|copies|lenovo|daemon/.test(a)).sort(),
    ['background:state/copies.json', 'background:state/main-checks', 'main:' + TASKS]);
  assert.match(text(card('good')), /Checks example\/one's main with tools\/a\.py Lenovo · Every 5 minutes/);
  assert.match(text(card('records')), /Lenovo · Every 15 minutes/);
  assert.match(text(card('copies')), / · off /);
  assert.equal(data.testExecutionError, '');
});

test('a result says what the record says, with its commit and age', () => {
  assert.equal(text(result('good')), 'passed in 2s: all · abcdef0 · 2h ago');
  assert.match(icon('good'), /text-success/);
  assert.equal(text(result('bad')), 'failure: exit 1: broken · abcdef0 · 2h ago');
  assert.match(icon('bad'), /text-error/);
  assert.equal(text(result('copies')), '3 files: copies edited 2 · 5h ago');
  assert.match(icon('copies'), /text-warning/);
});

test('a result that was not read says so and is never drawn as a pass', async () => {
  assert.match(text(result('absent')), /^Result not read: no record of lenovo\/a on example\/two/);
  assert.match(text(result('records')), /^Result not read here/);
  assert.ok([...card('records').querySelectorAll('a')].some(a => a.href.endsWith('/tree/background/state/lenovo-checks/records')));
  for (const id of ['absent', 'records']) assert.doesNotMatch(icon(id), /text-success/);
  const unread = async (id, why) => {
    await reload();
    assert.match(text(result(id)), why);
    assert.match(icon(id), /text-warning/);
    reset();
  };
  mains = new Error('offline'); await unread('good', /^Result not read: offline/);
  mains = [record('lenovo/a', 'success', 'passed', { checked: '' })]; await unread('good', /^Result not read: its record is incomplete/);
  mains = [record('lenovo/a', 'pending', 'running')]; await unread('good', /^pending: running/);
  copies = '{}'; await unread('copies', /^Result not read: its record is incomplete/);
  copies = missing; await unread('copies', /^Result not read: GitHub has no such file/);
});

test("a job's info button opens its full account in the tab's panel-tip", async () => {
  await reload();
  await data.showTestTip('job', data.testExecutionGroups[0].jobs[0], card('good').querySelector('[data-test-tip-trigger]'), true);
  await tick();
  assert.equal(text(el.querySelector('[data-lenovo-about]')), 'good, told in full');
  assert.equal(data.testTipTitle, 'good');
  data.closeTestTip();
});

test('a token that cannot read the registry sees the section without jobs or an error', async () => {
  tasks = missing; await reload();
  assert.equal(el.querySelector('[data-lenovo-job]'), null);
  assert.equal(data.testExecutionError, '');
  tasks = new Error('offline'); await reload();
  assert.match(data.testExecutionError, /Lenovo jobs unavailable: offline/);
  assert.deepEqual(problems, []);
});
