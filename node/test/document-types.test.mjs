// The document tree: docs/document-kinds.csv (a kind and its zone) and
// docs/document-types.csv (a type and its kind).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';

const { Csv } = loadKit('csv');
const rows = f => Csv.rows(readFileSync(path.join(repoRoot, 'docs', f), 'utf8'));
const KINDS = rows('document-kinds.csv');
const TYPES = rows('document-types.csv');

test('every type sits in one place: under a kind, in a zone with no kinds, or beside the tree', () => {
  const kinds = new Set(KINDS.map(k => k.kind));
  const zones = new Set(KINDS.map(k => k.zone));
  for (const t of TYPES) {
    if (t.kind) assert.ok(kinds.has(t.kind), `${t.type}: no kind ${t.kind}`);
    assert.ok(!(t.kind && t.zone), `${t.type}: its kind already gives its zone`);
    assert.ok(!zones.has(t.zone), `${t.type}: ${t.zone} has kinds, so the type names one of them`);
  }
  assert.deepEqual(TYPES.filter(t => !t.kind && !t.zone).map(t => t.type), ['source-bundle'], 'only captured material is beside the tree');
});

test('every kind has a type', () => {
  for (const k of KINDS) assert.ok(TYPES.some(t => t.kind === k.kind), `${k.kind} has no type`);
});

test('a type that asks for properties says where they are held, and its contract and check exist', () => {
  for (const t of TYPES) {
    assert.equal(!!t.properties, !!t.held_in, `${t.type}: properties and held_in go together`);
    for (const f of [t.contract, t.check].filter(Boolean)) assert.ok(existsSync(path.join(repoRoot, f)), `${t.type}: ${f} is missing`);
  }
});
