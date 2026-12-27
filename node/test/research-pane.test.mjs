// The Research pane (alpineComponents/research.js) and the record it opens
// (alpineComponents/probe-record.js, also the body of pages/probe.html).

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, mount, readerSees, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HUB = 'mehrlander/web-tools', AT = 'o/r:research/2026-12-01-one/';
const WRITE_UP = ['# Does it hold?', '', 'The lead.', '', '## Method', '', '```md', '~~~', '# Not a heading', '~~~', '## Nor this', '```', '',
  '## Findings', '', '### Step 1: Look (2026-12-01, owner)', '', 'Seen.', '', '### Step 2: Look again', '', 'Seen twice.', '', '### An aside', '', 'Kept with step 2.', ''].join('\n');
const FILES = {
  [AT + 'README.md']: WRITE_UP, [AT + 'data.csv']: 'a\n1\n',
  'o/r:.web-tools.json': { research: [{ path: 'research/2026-12-01-one/README.md', kind: 'exploration', label: 'One' }] },
  [HUB + ':.web-tools.json']: { research: [{ path: 'research/2026-12-01-a/README.md', kind: 'probe', label: 'A probe' }, { path: 'research/2026-12-02-b/README.md', kind: 'probe', label: 'Another probe' }] },
  [HUB + ':research/2026-12-01-a/README.md']: '# A probe\n', [HUB + ':research/2026-12-02-b/README.md']: '# Another probe\n',
};
const gh = fakeGH({ files: { ...FILES } });
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { marked, DOMPurify: createDOMPurify(window), TOKEN: 't', GH: gh.GH });
window.gh = { load: async (p) => { runLib(window, 'lib/' + p); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/repo-address.js',
  'lib/alpineComponents/probe-record.js', 'lib/alpineComponents/research.js']);
const noted = [];
window.__note = (e, { why }) => noted.push(why);
afterEach(() => { noted.length = 0; Object.assign(gh.files, FILES); });
const plain = (x) => JSON.parse(JSON.stringify(x));

test('a write-up is read as sections and steps, and a fenced sample as text', () => {
  const d = plain(window.ProbeRecord.parse(WRITE_UP));
  assert.equal(d.title, 'Does it hold?');
  assert.deepEqual(d.sections.map((s) => s.name), ['Method']);
  assert.match(d.sections[0].body, /## Nor this/);
  assert.deepEqual(d.steps.map((s) => [s.n, s.name, s.date, s.actor]), [[1, 'Look', '2026-12-01', 'owner'], [2, 'Look again', '', '']]);
  assert.match(d.steps[1].body, /Kept with step 2/);
});

test('a record says which of its extras could not be read, and one that has none says nothing', async () => {
  Object.assign(gh.files, { 'o/r:.web-tools.json': 502 });
  const m = await mount(window, 'probeRecord', { props: { src: AT + 'README.md' } });
  await until(() => m.data.doc, 'the record');
  await until(() => /Could not be read: \.web-tools\.json/.test(readerSees(m.el)), 'the unread declaration');
  assert.deepEqual([...m.data.files], ['research/2026-12-01-one/README.md', 'research/2026-12-01-one/data.csv']);
  assert.deepEqual(noted, ['The part .web-tools.json is left out']);
  delete gh.files['o/r:.web-tools.json'];
  await m.data.load(AT + 'README.md');
  assert.equal(m.data.left, null, 'a repository with no declarations');
  m.done();
});

test('an address emptied while its record is read ends the Loading line', async () => {
  let land;
  gh.files[AT + 'README.md'] = () => new Promise((done) => { land = () => done(WRITE_UP); });
  const m = await mount(window, 'probeRecord', { props: { src: AT + 'README.md' } });
  await until(() => land, 'the read');
  await m.data.load('');
  assert.equal(m.data.loading, false);
  land();
  await until(() => !/Loading/.test(readerSees(m.el)), 'the line to go');
  m.done();
});

test('the pane draws its own list and card beside another view that has a swiper of its own', async () => {
  const shell = Alpine.reactive({ _swiper: { mount(){}, show(){} }, _host: window.document.body, hasToken: () => false, estateHidden: [], researchItem: '', _authState: 'public' });
  window.__app = shell;
  window.__outer = shell;
  const m = await mount(window, '<div x-data="window.__outer"><div data-pane x-data="research()"></div></div>');
  await until(() => m.el.querySelectorAll('[data-research]').length === 2, 'the list');
  await until(() => m.el.querySelector('[data-part="detail"]').children.length, 'the card');
  assert.equal(shell._host, window.document.body, 'the other view\'s element is left alone');
  m.done();
  delete window.__app;
});

test('signed in, the pane lists what the page holds of the estate while GitHub is asked, and says when that did not refresh', async () => {
  const entry = (label) => ({ path: `research/2026-12-03-${label}/README.md`, kind: 'probe', label });
  gh.files['me/registry:state/configs.json'] = { repos: { 'o/r': { config: { estate: true, research: [entry('held')] } } } };
  window.__app = Alpine.reactive({ REGISTRY_REPO: 'me/registry', hasToken: () => true, estateHidden: [], researchItem: '', _authState: 'auth' });
  const open = () => mount(window, 'research()'), labels = (m) => m.data.rows.map((r) => r.label).join();
  const first = await open();
  await until(() => labels(first) === 'held,Another probe,A probe', 'the whole list');
  first.done();

  let land;
  gh.files[HUB + ':.web-tools.json'] = () => new Promise((done) => { land = () => done(FILES[HUB + ':.web-tools.json']); });
  gh.answers['/repos/me/registry/git/trees/*'] = 500;
  await window.StateFiles.read(new gh.GH({ token: 't', repo: 'me/registry', ref: 'main' }), 'state/configs.json', { fresh: true }).catch(() => {});
  const again = await open();
  await until(() => labels(again) === 'held', 'the held rows, with the hub still out');
  land();
  await until(() => labels(again) === 'held,Another probe,A probe', 'the hub\'s own');
  await until(() => /Other repositories not refreshed, shown as of just now: GitHub had a fault of its own \(500\)/.test(readerSees(again.el)), 'the reason');
  again.done();
  delete gh.answers['/repos/me/registry/git/trees/*']; delete window.__app;
});
