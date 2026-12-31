// The document tree: docs/document-families.csv (a family and its zone) and
// docs/document-classes.csv (a class and its family).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadKit, repoRoot } from './bootstrap.mjs';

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
  const r = spawnSync('python3', ['-c', `
import importlib.util
spec = importlib.util.spec_from_file_location('d', 'python/doc-class.py'); d = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)
assert d.with_class('# A\\n\\nb', 'note') == '---\\nclass: note\\n---\\n\\n# A\\n\\nb'
assert d.with_class('---\\nx: 1\\nclass: old\\n---\\n# A', 'note') == '---\\nclass: note\\nx: 1\\n---\\n# A'
row = dict(held_in='front-matter', properties='date;by?', sections='One;Two?', other_sections='no')
said = d.compare('a.md', '---\\nclass: t\\n---\\n## Three\\n\\n\`\`\`\\n## Not one\\n\`\`\`\\n', {'t': row})
assert said == ['no date in its front matter', 'no section One', 'section Three is not one the class lists'], said
assert d.compare('a.md', '# A', {'t': row}) == []
`], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
