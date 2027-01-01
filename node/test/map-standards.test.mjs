// The Standards tab (lib/alpineComponents/map-standards.js) over the committed
// lists: what each standard says, and where a card leads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { until } from './bootstrap.mjs';
import { committed, mapPage } from './map-page.mjs';

const page = await mapPage();
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8'), rows = t => page.window.Csv.rows(t);
const FORMATS = rows(read('docs/formats.csv')), CLASSES = rows(read('docs/document-classes.csv')), TABLES = rows(read('docs/registries.csv'));
const TEXTS = JSON.parse(read('docs/authored-text.schema.json')).$defs;
const FILES = committed('docs/document-classes.csv', 'docs/formats.csv', 'docs/authored-text.schema.json', 'docs/front-matter.schema.json', ...new Set(FORMATS.map(f => f.schema).filter(Boolean)));
const open = async () => {
  const m = await page.open('standards', { host: '', files: FILES });
  await until(() => m.part.standards && m.el.querySelector('[data-std-card]'), 'the first card');
  return m;
};

test('every entry of the four lists is a standard, once', async () => {
  const m = await open(), s = m.part;
  const want = { document: CLASSES.length, record: FORMATS.length, table: TABLES.length, text: Object.keys(TEXTS).length };
  for (const [k, n] of Object.entries(want)) assert.equal(s.stdCount(k), n, k);
  const keys = s.standards.map(x => x.key);
  assert.equal(new Set(keys).size, keys.length);
  m.done();
});

test('a part says whether it is required, and a field whose value follows a short text leads to it', async () => {
  const m = await open(), s = m.part;
  const skill = s.stdFind('document:skill');
  assert.equal(skill.parts.find(p => p.name === 'description').need, true);
  assert.equal(skill.parts.find(p => p.name === 'Process').need, false);
  assert.ok(!skill.parts.some(p => p.name === 'class'), 'a skill is known by its place');
  assert.ok(s.stdFind('document:convention').parts.some(p => p.name === 'class'));
  const from = s.standards.find(x => x.parts.some(p => p.text)), to = from.parts.find(p => p.text).text;
  s.stdGo(from.key);
  const link = await until(() => m.el.querySelector(`[data-std-card="${from.key}"] [data-std-go="text:${to}"]`), 'the link to the text');
  link.click();
  const card = await until(() => m.el.querySelector(`[data-std-card="text:${to}"]`), 'the text');
  assert.ok(card.textContent.includes(TEXTS[to].examples[0]));
  assert.equal(page.window.__app.mapCtx.standard, 'text:' + to, 'the address names it');
  m.done();
});

test('a thing stated as a document and as a record links both ways', async () => {
  const m = await open(), s = m.part;
  const pairs = s.standards.filter(x => x.twin);
  assert.ok(pairs.length);
  for (const x of pairs) assert.ok(s.stdFind(x.twin), x.key + ' leads to ' + x.twin);
  assert.equal(s.stdFind('document:proposition').twin, 'record:proposition/1');
  const part = (name, need) => ({ name, need });
  assert.deepEqual(JSON.parse(JSON.stringify(s.stdDiffers({ parts: [part('a', true), part('b', true)] }, { parts: [part('a', true), part('b', false), part('c', true)] }))),
    [['b', 'required here only'], ['c', 'required there only']]);
  assert.equal(s.stdDiffers({ parts: [part('a', true)] }, { parts: [] }).length, 0, 'a statement with no parts disagrees with nothing');
  m.done();
});

test('a link clears a search and a kind that would hide the standard it names', async () => {
  const m = await open(), s = m.part;
  s.stdKind = 'table'; s.stdQ = 'zzz';
  await until(() => !s.stdRows.length, 'no match');
  s.addressed({ standard: 'document:skill' });
  await until(() => m.el.querySelector('[data-std-card="document:skill"]'), 'the skill card');
  assert.equal(s.stdKind, '');
  m.done();
});
