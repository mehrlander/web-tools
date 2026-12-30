// The Map view's Watch tab groups the private registry's trigger paths by the
// machine each reaches. A trigger's machine is a docs/machines.csv key, so the
// groups follow that registry's order and carry its labels; a value it lacks
// keeps a group of its own under its text, and a blank one reads as any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readerSees, until } from './bootstrap.mjs';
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
    [['anthropic-cloud', labels['anthropic-cloud'], ['cloud']], ['lenovo', labels['lenovo'], ['tools', 'ping']], ['actions-hosted', labels['actions-hosted'], ['fork']]]);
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

test('an address\'s file is a link to its first line, and each line is one where there are several', () => {
  const box = window.document.createElement('div'), real = data.namesFiles;
  data.namesFiles = () => [{ repo: 'home', files: [{ repo: 'home', path: 'a.md', lines: [4] }, { repo: 'home', path: 'b.md', lines: [7, 9] }] }];
  box.innerHTML = data.namesCard({ domain: 'x.org', addrs: [{ text: 'a@x.org', places: 3 }] }, true);
  data.namesFiles = real;
  assert.deepEqual([...box.querySelectorAll('a')].map(a => a.textContent + ' ' + a.hash), ['a.md L4 #L4', 'b.md #L7', 'L7 #L7', 'L9 #L9']);
  assert.equal(box.querySelector('h2').textContent, 'x.org', 'full screen, the card names its domain');
});
test('a set of Public counts the files it lists, and a search cuts the list alone', async () => {
  const hit = { n: 1, hits: [[1, 'me@example.com']] }, today = new Date().toISOString();
  const pub = await open('public', { host: '', token: true, files: { ...committed('docs/machines.csv'), [REGISTRY + ':data/design/triggers.csv']: triggers,
    [REGISTRY + ':state/watch.json']: { marks: [{ key: 'email', label: 'Emails' }, { key: 'repo', label: 'Repositories' }], sources: {}, public: { repo: HUB, files: [
      { path: 'a/new.md', folder: 'a', date: today, marks: { email: hit } }, { path: 'a/old.md', folder: 'a', date: '2020-01-01' }, { path: 'b/pic.png', folder: 'b', kind: 'image', date: '2020-01-02' }] } } } });
  await until(() => pub.part.watchModes.length > 1, 'the sets');
  const sets = plain(pub.part.watchModes.map(m => [m.key, m.n]));
  assert.deepEqual(sets, [['marked', 1], ['email', 1], ['repo', 0], ['recent', 1], ['images', 1], ['all', 3]]);
  for (const [key, n] of sets) { pub.part.watchMode = key; assert.equal(pub.part.watchFiles.length, n, key); }
  pub.part.watchMode = 'all'; pub.part.watchQ = 'example';
  assert.deepEqual(plain(pub.part.watchFiles.map(f => f.path)), ['a/new.md']);
  assert.equal(pub.part.watchModes.at(-1).n, 3);
  pub.done();
});

test('each tab\'s list is drawn at its first opening, and a file\'s lines when it is unfolded', async () => {
  const hit = (text) => ({ n: 1, hits: [[7, text]] });
  const m = await open('watch', { host: '', token: true, files: { ...committed('docs/machines.csv'), [REGISTRY + ':data/design/triggers.csv']: triggers,
    [REGISTRY + ':state/watch.json']: { marks: [{ key: 'email', label: 'Emails' }], sources: {}, names: { home: [{ domain: 'example.com', text: 'me@example.com', path: 'a.md', line: 7 }] },
      public: { repo: HUB, files: [{ path: 'a/new.md', folder: 'a', date: '2026-01-01', marks: { email: hit('me@example.com') } }] } } } });
  const of = (tab) => [...m.el.querySelectorAll('section')].find(x => x.getAttribute('x-show') === `mapTab==='${tab}'`), items = (tab) => of(tab).querySelectorAll('[data-part="item"]');
  await until(() => items('watch').length === 7, 'the ways in');
  assert.deepEqual([items('public').length, items('names').length], [0, 0]);
  await m.frame.setTab('public');
  const file = await until(() => items('public')[0], 'the file');
  assert.equal(items('names').length, 0);
  assert.equal(file.querySelector('[data-part="body"]'), null);
  file.querySelector('button').click();
  assert.match(readerSees(await until(() => file.querySelector('[data-part="body"]'), 'its lines')), /Emails[\s\S]*L7[\s\S]*me@example\.com/);
  await m.frame.setTab('names');
  assert.match(readerSees(await until(() => items('names')[0], 'the domain')), /example\.com[\s\S]*1[\s\S]*home/);
  await until(() => /me@example\.com[\s\S]*1 line[\s\S]*home[\s\S]*a\.md/.test(readerSees(of('names').querySelector('[data-part="detail"]'))), 'its card');
  m.done();
});

const assessmentKey = REGISTRY + ':data/design/concerns.json';
const sample = (id, concern) => ({
  id, name: 'Sample ' + id, scenario: '<b>Example</b>', concerns: [concern], paths: ['ping'],
  loss: 'Loss', depends: 'Input', starts: 'Event', authority: 'Read', cause: 'Mistake', impact: 'Delay',
  evidence: 'Example evidence', detect: 'Check', limit: 'Limit', response: 'Proposal', recover: 'Restore', question: 'What next?',
});
const assessment = {
  schemaVersion: 1, date: '2025-01-01',
  concerns: [{ id: 'a', name: 'First', question: 'First question?' }, { id: 'b', name: 'Second', question: 'Second question?' }],
  capabilities: [sample('one', 'a'), sample('two', 'b')],
};

test('Concerns works without a scan, filters branches, escapes text and opens only related paths', async () => {
  const m = await open('concerns', { host: '', token: true,
    files: { [assessmentKey]: assessment, [REGISTRY + ':data/design/triggers.csv']: triggers } });
  const branches = () => [...m.el.querySelectorAll('[data-capability]')];
  await until(() => branches().length === 2, 'both capabilities');
  const select = m.el.querySelector('[data-at="concerns"] select');
  select.value = 'b';
  select.dispatchEvent(new window.Event('change'));
  await until(() => branches().length === 1, 'one match');
  assert.match(m.sees(), /Second question\?/);
  const branch = branches()[0];
  assert.equal(branch.dataset.capability, 'two');
  assert.equal(branch.querySelector('b'), null);
  assert.match(branch.textContent, /<b>Example<\/b>/);
  branch.querySelector('summary').click();
  assert.ok(branch.open);
  assert.match(branch.textContent, /Proposed response[\s\S]*Proposal/);
  let deck;
  window.swipeDeck = { open: opts => { deck = opts; } };
  branch.querySelector('button').click();
  await until(() => deck, 'related paths');
  assert.equal(deck.count, 1);
  assert.equal(deck.index(0).title, 'A ping errand');
  delete window.swipeDeck;
  window.TOKEN = '';
  window.__app.hasToken = () => false;
  window.__app._authState = 'public';
  await until(() => !branches().length && /Sign in/.test(m.sees()), 'private rows removed on sign-out');
  assert.deepEqual(problems, []);
  m.done();
});

test('Concerns requests authentication, handles an unknown reference and can retry', async () => {
  const m = await open('concerns', { host: '', files: {
    [assessmentKey]: { ...assessment, capabilities: [sample('one', 'missing')] },
  } });
  await until(() => /Sign in/.test(m.sees()), 'sign-in message');
  window.TOKEN = 'gh_test';
  window.__app.hasToken = () => true;
  window.__app._authState = 'auth';
  await until(() => /Assessment load failed/.test(m.sees()), 'load error');
  assert.equal(m.el.querySelector('[data-capability]'), null);
  gh.files[assessmentKey] = assessment;
  m.el.querySelector('[data-at="concerns"] button').click();
  await until(() => m.el.querySelector('[data-capability]'), 'retry');
  assert.deepEqual(problems, []);
  m.done();
});
