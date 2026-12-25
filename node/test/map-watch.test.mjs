// The Map view's Watch tab groups the private registry's trigger paths by the
// machine each reaches. A trigger's machine is a docs/machines.csv key, so the
// groups follow that registry's order and carry its labels; a value it lacks
// keeps a group of its own under its text, and a blank one reads as any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, problems, gh, open } = await mapPage();
// No order of these rows, and no order of their names, is the registry's.
const triggers = `id,machine,path,starts,response,worst
ping,lenovo,A ping errand,A request,accepted,<b>Any command</b>
fork,actions-hosted,Pull requests from forks,A pull request,,
cloud,anthropic-cloud,A cloud session,A prompt,narrowed,
tools,lenovo,The daemon's tools,A tick,to narrow,
plugin,,The plugin's hooks,A session start,,
odd,Home laptop,An old spelling,Anything,,
odd2,Home laptop,Another old spelling,Anything,deferred,
`;
const { el, part: data } = await open('watch', { host: '', token: true, files: { ...committed('docs/machines.csv'),
  [REGISTRY + ':data/design/triggers.csv']: triggers, [REGISTRY + ':state/watch.json']: { public: { files: [] }, marks: [] } } });
// The component's arrays are the window's, so they compare as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
const labels = Object.fromEntries(window.Csv.rows(gh.files[HUB + ':docs/machines.csv']).map(v => [v.machine, v.label]));
const heads = () => [...el.querySelectorAll('section')].find(x => x.getAttribute('x-show') === "mapTab==='watch'").querySelectorAll('[data-part="list"] h3');
await until(() => heads().length === 5, 'the groups on the page');

test('the groups follow docs/machines.csv, under its labels, read from the hub', () => {
  assert.deepEqual(problems, []);
  assert.deepEqual(plain(data.watchGroups.slice(0, 3).map(g => [g.machine, g.label, g.rows.map(r => r.id)])),
    [['anthropic-cloud', labels['anthropic-cloud'], ['cloud']], ['lenovo', labels['lenovo'], ['ping', 'tools']], ['actions-hosted', labels['actions-hosted'], ['fork']]]);
  assert.deepEqual([...heads()].map(h => h.textContent.trim()), [labels['anthropic-cloud'], labels['lenovo'], labels['actions-hosted'], 'Home laptop', 'Any machine']);
});

test('a value machines.csv lacks keeps its own group, and a blank one reads as any machine, last', () => {
  const [stray, any] = data.watchGroups.slice(-2);
  assert.deepEqual(plain([stray.machine, stray.label, stray.rows.map(r => r.id)]), ['Home laptop', 'Home laptop', ['odd', 'odd2']]);
  assert.deepEqual(plain([any.machine, any.label, any.rows.map(r => r.id)]), ['', 'Any machine', ['plugin']]);
  assert.equal(data.watchGroups.length, 5, 'a machine with no trigger draws no group');
});

test('a row with no response counts as undecided, first, and a response of its own keeps its text', () => {
  assert.deepEqual(plain(data.watchDecisions.map(d => [d.label, d.n])),
    [['All', 7], ['undecided', 3], ['to narrow', 1], ['narrowed', 1], ['accepted', 1], ['deferred', 1]]);
  data.watchDecision = '';
  assert.deepEqual(plain(data.watchGroups.flatMap(g => g.rows.map(r => r.id))), ['fork', 'odd', 'plugin']);
  data.watchDecision = 'all';
});

test('a card escapes what the registry holds and labels only the fields a row has', () => {
  const box = window.document.createElement('div');
  box.innerHTML = data.watchCard(data.watchTriggers[0]);
  assert.match(box.textContent, /<b>Any command<\/b>/);
  assert.equal(box.querySelector('b'), null);
  assert.doesNotMatch(box.textContent, /Text that reaches it|Sources/);
});
