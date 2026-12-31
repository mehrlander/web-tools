// The docket's first section and the categories (kits/matter-docket.js,
// kits/matters.js): the default skill's documents are always listed and are
// the ones the skill has a session read, a matter shows once, and a category
// comes from the record first and the classification CSV after.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/kept-files.js', 'lib/kits/matters.js', 'lib/kits/matter-docket.js']);
const { MatterDocket: D, Matters: M } = window;
const plain = (x) => JSON.parse(JSON.stringify(x));
const m = (id, more = {}) => ({ id, title: id, why: 'w', status: 'open', releases: [], ...more });
const row = (id, state, order, documents) => ({ id, state, order, documents, holds: '', edits: '' });

test("the default section names the documents skills/default/SKILL.md has a session read", () => {
  const body = readFileSync(path.join(repoRoot, 'skills/default/SKILL.md'), 'utf8');
  const read = [...body.matchAll(/\$\{CLAUDE_SKILL_DIR\}\/([\w./-]+\.md)/g)].map((x) => x[1]);
  const docs = read.map((f) => (f.startsWith('../') ? 'skills/' + f.slice(3) : 'docs/' + f));
  assert.deepEqual([...new Set(docs)].sort(), plain(D.DEFAULT_DOCS.map((d) => d.path)).filter((p) => p !== 'skills/default/SKILL.md').sort());
});

test('the default section comes first, always, and its matters show nowhere else', () => {
  const none = D.build([m('a')], [row('a', 'ready', '1', 'mehrlander/web-tools:docs/APP.md')]);
  assert.deepEqual(plain(none.map((s) => [s.key, s.groups.length])), [['default', 0], ['ready', 1]]);
  assert.deepEqual(plain(none[0].docs.map((d) => d.items.length)), [0, 0, 0, 0, 0], 'listed with nothing open');
  const some = D.build([m('a'), m('b'), m('c')], [
    row('a', 'ready', '1', 'mehrlander/web-tools:docs/APP.md'),
    row('b', 'blocked', '2', 'mehrlander/web-tools:docs/CONVERSATION.md'),
    row('c', 'ready', '3', 'mehrlander/home:docs/CONVERSATION.md')]);
  assert.deepEqual(plain(some.map((s) => [s.key, s.groups.flatMap((g) => g.items.map((it) => it.id))])), [['default', ['b']], ['ready', ['a', 'c']]],
    "another repository's document of the same path is not the default skill's");
  assert.deepEqual(plain(some[0].docs.find((d) => d.name === 'CONVERSATION').items.map((it) => it.id)), ['b']);
});

test('a matter whose row names a state the docket does not have is not yet placed, not left out', () => {
  const got = D.build([m('a'), m('b')], [row('a', 'parked', '1', 'mehrlander/web-tools:docs/APP.md'), row('b', 'ready', '2', 'mehrlander/web-tools:docs/APP.md')]);
  assert.deepEqual(plain(got.map((s) => [s.key, s.groups.flatMap((g) => g.items.map((it) => it.id))])), [['default', []], ['ready', ['b']], ['unplaced', ['a']]]);
});

test('a category comes from the record, then the classification, and an unknown word is dropped', () => {
  const read = new Map([['a', ['descriptive-new']]]);
  assert.deepEqual(plain(M.pairsOf(m('a', { pairs: ['prescriptive-correction', 'nonsense-new', 'descriptive-clarify'] }), read).map((p) => [p.mark, p.label])),
    [['PC', 'Prescriptive · correct'], ['DL', 'Descriptive · clarify']]);
  assert.deepEqual(plain(M.pairsOf(m('a'), read).map((p) => p.mark)), ['DN']);
  assert.deepEqual(plain(M.pairsOf(m('z'), read)), []);
});

test("a default document shows its last row's version, and none when the file was not read", () => {
  const versions = D.versionsOf(window.Csv.rows('document,version,date,propositions\ndocs/CONVERSATION.md,1,2026-12-24,\ndocs/CONVERSATION.md,2,2026-12-25,44\n'));
  const of = (v) => plain(D.build([], [], null, null, v)[0].docs.map((d) => [d.name, d.version]));
  assert.deepEqual(of(versions), [['default', ''], ['CONVERSATION', '2'], ['QUALIFIED-WRITING', ''], ['documentation', ''], ['WORKING-MANDATE', '']]);
  assert.ok(of(null).every(([, v]) => v === ''));
});

test('a proposition prefers summary over why when condition is absent, and carries animalName', () => {
  const p = m('42', { summary: 'Short standfirst', why: 'Longer backstory', proposition: { n: 42, animal: '🦊', animal_name: 'fox' } });
  assert.equal(D.fields(p).condition, 'Short standfirst');
  const item = D.build([p], [])[1].groups[0].items[0];
  assert.equal(item.summary, 'Short standfirst');
  assert.equal(item.animalName, 'fox');
  assert.equal(D.fields(m('43', { condition: 'Explicit condition', summary: 'Short standfirst', why: 'Longer backstory' })).condition, 'Explicit condition');
  assert.equal(D.fields(m('44', { why: 'Backstory only' })).condition, 'Backstory only');
});
