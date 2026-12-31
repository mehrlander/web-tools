// The document tree: docs/document-families.csv (a family and its zone) and
// docs/document-classes.csv (a class and its family).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { py } from './python.mjs';
import { schemaErrors } from './format-schema.mjs';

const { Csv } = loadKit('csv');
const rows = f => Csv.rows(readFileSync(path.join(repoRoot, 'docs', f), 'utf8'));
const FAMILIES = rows('document-families.csv');
const CLASSES = rows('document-classes.csv');

test('every class sits in one place: under a family, in a zone with no families, or beside the tree', () => {
  const families = new Set(FAMILIES.map(k => k.family));
  const zones = new Set(FAMILIES.map(k => k.zone));
  for (const t of CLASSES) {
    if (t.family) assert.ok(families.has(t.family), `${t.class}: no family ${t.family}`);
    assert.ok(!(t.family && t.zone), `${t.class}: its family already gives its zone`);
    assert.ok(!zones.has(t.zone), `${t.class}: ${t.zone} has families, so the class names one of them`);
  }
  assert.deepEqual(CLASSES.filter(t => !t.family && !t.zone).map(t => t.class), ['source-bundle'], 'only captured material is beside the tree');
});

test('every family says what it leaves out', () => {
  for (const k of FAMILIES) assert.ok(k.scope, `${k.family} does not say`);
});

test('every family has a class', () => {
  for (const k of FAMILIES) assert.ok(CLASSES.some(t => t.family === k.family), `${k.family} has no class`);
});

test('a class that asks for properties says where they are held, and its contract and check exist', () => {
  for (const t of CLASSES) {
    assert.equal(!!t.properties, !!t.held_in, `${t.class}: properties and held_in go together`);
    for (const f of [t.contract, t.check].filter(Boolean)) assert.ok(existsSync(path.join(repoRoot, f)), `${t.class}: ${f} is missing`);
  }
});

test('a class says whether its documents may have other sections, wherever it lists some', () => {
  for (const t of CLASSES) assert.ok(!t.sections || t.other_sections, `${t.class}: says nothing of other sections`);
});

test('every document that states a class has what the class asks for', () => {
  const r = spawnSync('python3', ['python/doc-class.py', 'check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('stating a class leaves the text and the other fields as they were, and a closed class takes no other section', () => {
  const row = { held_in: 'front-matter', properties: 'date;by?', sections: 'One;Two?', other_sections: 'no' };
  assert.deepEqual(py('python/doc-class.py', [
    ['with_class', '# A\n\nb', 'note'],
    ['with_class', '---\nx: 1\nclass: old\n---\n# A', 'note'],
    ['compare', 'a.md', '---\nclass: t\n---\n## Three\n\n```\n## Not one\n```\n', { t: row }],
    ['compare', 'a.md', '# A', { t: row }],
  ]), [
    '---\nclass: note\n---\n\n# A\n\nb',
    '---\nclass: note\nx: 1\n---\n# A',
    ['no date in its front matter', 'no section One', 'section Three is not one the class lists'],
    [],
  ]);
});

test('a front matter field is held to the schema, which takes its wording from the shared definitions', () => {
  const row = { held_in: 'front-matter', properties: 'summary', sections: '', other_sections: 'yes' };
  const said = py('python/doc-class.py',
    "[m.compare('a.md', args['long'], args['table'], m.written()), m.written()['summary']['description']]",
    { args: { long: `---\nclass: t\nsummary: ${'a'.repeat(241)}\nchecked: today\n---\n`, table: { t: row } } });
  assert.deepEqual(said[0], ['summary is 241 characters, over 240',
    "checked is not written as docs/front-matter.schema.json asks: 'today'"]);
  const text = JSON.parse(readFileSync(path.join(repoRoot, 'docs/authored-text.schema.json'), 'utf8')).$defs;
  assert.equal(said[1], text['document-summary'].description);
  for (const [name, d] of Object.entries(text)) {
    assert.ok(d.description && d.examples?.length, `${name}: give the writer an instruction and an example`);
    for (const e of d.examples) assert.ok(e.length <= d.maxLength && new RegExp(d.pattern).test(e), `${name}: its example breaks it`);
  }
});

test('a proposition is held to the shared definitions by its own schema', () => {
  const ok = { schema: 'proposition/1', n: 1, title: 'Peeves cleanup', status: 'open', documents: [] };
  assert.deepEqual(schemaErrors('proposition-v1.schema.json', ok), []);
  assert.match(schemaErrors('proposition-v1.schema.json', { ...ok, title: 'a'.repeat(81) }).join(), /title.*80 characters/);
});
