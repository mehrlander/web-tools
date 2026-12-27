// The docket's first section and the categories (kits/matter-docket.js,
// kits/matters.js): the default skill's documents are always listed and are
// the ones the skill has a session read, a matter shows once, and a category
// comes from the record first and the classification CSV after. And how the
// store is read by a browser that has kept none of it: its folder at once
// (gh-fetch.js, folderTexts), a file a read only where that is refused.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
// gh-fetch.js adds to the class gh-api.js makes, of which only the methods it adds are used here.
window.GH = class {};
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/gh-fetch.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/kept-files.js', 'lib/kits/matters.js', 'lib/kits/matter-docket.js']);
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

test('a store of many files is read as one folder, and a file at a time where that is refused or leaves one out', async () => {
  const at = '2026-12-20T00:00:00Z', record = (i) => ({ schema: 'matter/1', id: 'm-' + i, title: 'Matter ' + i, why: 'A reason.', status: 'open', created: at, updated: at, sessions: [], releases: [{ id: 'aaaaaaaa-hold' }] });
  const files = Array.from({ length: 40 }, (_, i) => ({ path: 'm-' + i + '.json', type: 'blob', sha: 'sha' + i, text: JSON.stringify(record(i)) }));
  const was = window.GH, asked = [];
  let refuse = false;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async req(p) { asked.push(p); if (p === 'git/trees/main:matters') return { tree: files }; throw Object.assign(new Error('404'), { status: 404 }); }
    async _blobBytes(sha) { asked.push('blob ' + sha); return new TextEncoder().encode(files.find((f) => f.sha === sha).text); }
    async graphql(q, v) {
      asked.push('folder ' + v.at);
      if (refuse) throw Object.assign(new Error('409'), { status: 409 });
      return { repository: { object: { entries: files.map((f, i) => ({ name: f.path, oid: f.sha, object: { text: f.text, isTruncated: i === 3 } })) } } };
    }
  };
  window.GH.prototype.folderTexts = was.prototype.folderTexts;
  try {
    assert.equal((await M.list({ token: 't', fresh: true })).length, 40);
    assert.deepEqual(asked.filter((x) => /^(blob|folder)/.test(x)), ['folder main:matters', 'blob sha3'], 'the one cut short is read whole');
    refuse = true;
    for (let i = 0; i < 2; i++) { asked.length = 0; assert.equal((await M.list({ token: 't', fresh: true })).length, 40); }
    assert.equal(asked.filter((x) => x.startsWith('folder')).length, 0, 'a refusal is remembered');
    assert.equal(asked.filter((x) => x.startsWith('blob')).length, 40);
  } finally { window.GH = was; M.clear(); }
});
