// pages/entities.html, the names a recognizer found: an address or a corpus the
// index does not hold still says something, and the precision shown is the
// index's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/entities.html' });
const AT = 'mehrlander/web-tools-private:state/entities.json';
const label = (...names) => ({ names: names.length, mentions: 9, flagRate: 0, top: names.map((name) => ({ name, mentions: 3, files: 1, flags: [] })) });
const INDEX = { generatedAt: '2026-08-05', precision: { ORG_head: 0.23, ORG_stratified: 0.19, GPE_stratified: 0.21, GPE_judged: 63 },
  repos: { home: { filesScanned: 1, filesTotal: 2, labels: { ORG: label('An office'), GPE: label('A place'), LAW: label('An act') }, corpora: { notes: { ORG: { names: 1, mentions: 2, top: [{ name: 'A note office', mentions: 2 }] } } } } } };
const open = (gh, hash = '') => openPage(window, 'entities.html', { gh, hash });
const store = (v = INDEX) => fakeGH({ files: { [AT]: v } });

test('an address the index does not hold opens on what it does hold', async () => {
  for (const hash of ['#repo=ofm', '#view=confirmed', '#label=NOPE']) await (await open(store(), hash)).says('An office');
  await (await open(store(), '#label=PERSON')).says('No PERSON names in home.');
  assert.deepEqual(problems, []);
});

test('a corpus, whose rows carry no flags, is drawn without an error', async () => {
  const p = await open(store());
  await p.tap('notes');
  await p.says('A note office');
  await p.says('precision not judged');
  assert.deepEqual(problems, []);
});

test('the precision beside a label is the one in the index', async () => {
  for (const [l, words] of [['ORG', '23% precision, of the top 10 judged'], ['GPE', '21% precision, of a judged sample'], ['LAW', 'precision not judged']])
    await (await open(store(), '#label=' + l)).says(words);
});

test('the Scan view lists each judged sample and each repository\'s files', async () => {
  const p = await open(store(), '#view=scan');
  const rows = [...p.root.querySelectorAll('section:last-of-type tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()).join('|'));
  assert.deepEqual(rows, ['ORG|top 10 per repo|23%|70', 'ORG|whole list|19%|68', 'GPE|whole list|21%|63', 'home|1|2|0|0']);
});

test('an index that could not be read says why and is read again at a tap', async () => {
  const gh = store(500), p = await open(gh);
  await p.says('The index could not be read: GitHub had a fault of its own (500).');
  assert.equal(p.notes.length, 1);
  gh.files[AT] = INDEX;
  await p.tap('Try again');
  await p.says('An office');
  window.location.hash = '#label=GPE';
  await p.says('A place');
  await tick();
});
