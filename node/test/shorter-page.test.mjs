// pages/shorter.html, where a shorter text is gone through piece by piece: the
// texts and every choice are still there after a reload, and a link, a library
// or a copy that failed is said.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Diff from 'diff';
import { loadKit, makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/shorter.html' });
const AT = 'me/r:a.json', LINK = '#src=me/r:a.json';
const PAIR = { original: 'We met on a cold Monday. It was very late. Nobody spoke.', proposal: 'We met Monday. It was late. Nobody spoke.' };
const gh = fakeGH({ files: { [AT]: PAIR } });
const open = async (hash = '') => {
  const p = await openPage(window, 'shorter.html', { gh, hash, loads: { 'kits/persistence.js': () => { loadKit('persistence', { window }); } } });
  await until(() => p.data().reading !== 'kept', 'the work kept to be read');
  return p;
};
const kept = async () => (await window.persistence.entries('web-tools-shorter.work.x')).map(([, v]) => v);
const saved = async (d) => { await tick(); await until(async () => (await kept()).some((v) => JSON.stringify(v.segments) === JSON.stringify(d.segments) && v.original === d.original), 'the work to be kept'); };
const choices = (d) => d.segments.filter((s) => s.kind === 'edit').map((s) => s.selected).join();
window.Diff = Diff;

test('a reload finds the two pasted texts and every choice', async () => {
  let d = (await open()).data();
  Object.assign(d, PAIR);
  await d.compare();
  d.rejectAll();
  d.draft = 'No one spoke.';
  d.saveCustom(d.segments.at(-1));
  await saved(d);
  const was = [choices(d), d.assembled];
  d = (await open()).data();
  assert.deepEqual([d.original, d.proposal, d.mode], [PAIR.original, PAIR.proposal, 'review']);
  assert.deepEqual([choices(d), d.assembled], was);
  assert.match(d.assembled, /No one spoke\./);
  d.clearAll();
  await until(async () => !(await kept()).length, 'Clear to drop it');
  assert.equal((await open()).data().original, '');
});

test('the words a choice takes out stand struck beside it until they are turned off, and are never copied', async () => {
  const p = await open(), d = p.data();
  Object.assign(d, PAIR);
  await d.compare();
  const struck = () => [...window.document.querySelectorAll('article del')].map((e) => e.textContent).join('|');
  await until(() => struck().includes('very'), 'the struck words');
  assert.equal(d.assembled, PAIR.proposal);
  const gone = { kind: 'edit', original: 'very ', selected: 's', options: [{ id: 's', tone: 'accept', text: '' }] };
  assert.match(d.segClass(gone), /seg-accept/, 'a removal is tinted as accepted, not as the original kept');
  d.cuts = false;
  assert.match(d.segClass(gone), /seg-empty/);
  await until(() => !struck(), 'them to go');
  d.cuts = true; d.rejectAll();
  await until(() => !struck() && d.assembled === PAIR.original, 'nothing struck where the original stands');
  d.clearAll();
  await until(async () => !(await kept()).length, 'Clear to drop it');
});

test('a link\'s review is taken up where it was left, and over a file that has changed keeps its choices', async () => {
  let d = (await open(LINK)).data();
  await until(() => d.mode === 'review', 'the review');
  d.rejectAll();
  await saved(d);
  d = (await open(LINK)).data();
  await until(() => d.mode === 'review', 'the review');
  assert.match(choices(d), /^original(,original)*$/);
  gh.files[AT] = { original: PAIR.original + ' Then we went home.', proposal: PAIR.proposal + ' We left.' };
  d = (await open(LINK)).data();
  await until(() => d.mode === 'review' && d.original.endsWith('home.'), 'the new text');
  assert.match(choices(d), /^original.*change$/, 'the new cut is as it came');
  gh.files[AT] = PAIR;
});

test('a link still being read says so, and one that cannot be read says why', async () => {
  let go;
  gh.files['me/r:b.md'] = () => new Promise((r) => { go = () => r('The linked text.'); });
  const p = await open('#src=me/r:b.md'), d = p.data();
  await p.says('Reading the linked text');
  assert.equal(p.visible('textarea').length, 0, 'and nothing can be typed that the answer would replace');
  await p.tap('Start without it');
  d.original = 'My own words.';
  go();
  await tick();
  assert.equal(d.original, 'My own words.');
  gh.files['me/r:c.md'] = 500;
  const q = await open('#src=me/r:c.md');
  await q.says('The link could not be read: GitHub had a fault of its own (500)');
  assert.ok(q.notes.some((n) => n.why === 'The linked text is not shown'));
});

test('a comparison library that does not load is said, and the next tap asks again', async () => {
  const p = await open(), d = p.data(), load = window.loadAsset;
  d.clearAll();
  Object.assign(d, PAIR);
  delete window.Diff;
  window.loadAsset = async () => { throw new Error('diff.min.js did not load'); };
  await d.compare();
  await p.says('The two texts could not be compared: diff.min.js did not load');
  assert.equal(d.mode, 'edit');
  window.loadAsset = async () => { window.Diff = Diff; };
  await d.compare();
  assert.deepEqual([d.mode, d.diffError], ['review', '']);
  window.loadAsset = load;
});

test('a copy the browser refused does not say Copied', async () => {
  const p = await open(), d = p.data();
  Object.assign(d, PAIR);
  await d.compare();
  window.copy.text = async () => false;
  await p.tap('Copy result');
  await p.says('Not copied');
});
