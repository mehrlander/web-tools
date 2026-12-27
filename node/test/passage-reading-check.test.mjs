// skills/passage-reading/scripts/check.py: the worked example passes, and a
// link end that cuts an atom short is refused. A link end is a whole atom or
// a mention (docs/envelopes/passage-reading.md, "A sentence").

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const SKILL = path.join(repoRoot, 'skills', 'passage-reading');
const CHECK = path.join(SKILL, 'scripts', 'check.py');
const EXAMPLE = path.join(SKILL, 'references', 'skill-prefs-description.json');
const check = (file) => spawnSync('python3', ['-I', CHECK, file, '--no-context'], { encoding: 'utf8' });

test('the worked example passes the check', () => {
  const r = check(EXAMPLE);
  assert.equal(r.status, 0, r.stderr);
});

test('a link end that is part of an atom is refused', () => {
  const reading = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const link = reading.sentences.find((s) => s.n === 8).links.find((l) => l.here === 'Aim for 150 characters');
  link.here = 'Aim for 150';
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'passage-reading-')), 'reading.json');
  writeFileSync(file, JSON.stringify(reading));
  const r = check(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /s8 link here: 'Aim for 150' is not an atom's or a mention's quote in s8/);
});

test('a link end on the far sentence that is part of an atom is refused', () => {
  const reading = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const link = reading.sentences.find((s) => s.n === 4).links[0];
  assert.equal(link.there, 'Write for that one decision');
  link.there = 'Write for that one decis';
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'passage-reading-')), 'reading.json');
  writeFileSync(file, JSON.stringify(reading));
  const r = check(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /s4 link there: 'Write for that one decis' is not an atom's or a mention's quote in s3/);
});

test('a reading under the older key `format` still passes, and one under neither is refused', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'passage-reading-'));
  const { schema, ...rest } = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  assert.equal(schema, 'passage-reading/1');
  const legacy = path.join(dir, 'legacy.json'), bare = path.join(dir, 'bare.json');
  writeFileSync(legacy, JSON.stringify({ format: schema, ...rest }));
  writeFileSync(bare, JSON.stringify(rest));
  assert.equal(check(legacy).status, 0, check(legacy).stderr);
  const r = check(bare);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /schema is not passage-reading\/1/);
});

test('a mention, a link or an entity with a field missing is named, and the cards and the other errors still print', () => {
  const reading = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  reading.sentences[0].atoms[0].type = 'guess';
  delete reading.sentences[1].mentions[0].quote;
  const s4 = reading.sentences.find((s) => s.n === 4);
  delete s4.links[0].here;
  delete reading.entities.budget.label;
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'passage-reading-')), 'reading.json');
  writeFileSync(file, JSON.stringify(reading));
  const r = check(file);
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stderr, /Traceback/);
  for (const said of [/type 'guess'/, /s2: a mention has no quote: \{/, /s4: a link has no here: \{/, /entity budget has no label/]) assert.match(r.stderr, said);
  assert.match(r.stdout, /### 8 · /, 'the cards are there');
});

test('a link says on stderr that it holds the whole passage', () => {
  const r = spawnSync('python3', ['-I', CHECK, EXAMPLE, '--no-context', '--link'], { encoding: 'utf8' });
  assert.match(r.stdout.trim().split('\n').at(-1), /^https:\/\/\S+#gz=/);
  assert.match(r.stderr, /This link holds the whole passage from mehrlander\/web-tools:skills\/skill-prefs\/SKILL\.md\. Anyone who has it can read it/);
});

// check.py prints the cards before the page draws them, so what each sentence
// carries in is worked out twice, here and in index() of the page.
test('check.py and the page agree on what each sentence carries in and holds within it', () => {
  const page = readFileSync(path.join(repoRoot, 'pages/passage-reader.html'), 'utf8');
  const index = new Function(lift(page, 'locate', 'index') + 'return index;')();
  const atom = (quote) => [{ id: 'a', type: 'assertion', claim: 'c', quote }];
  const made = { schema: 'passage-reading/1', title: 't', made: '2026-12-27', source: {}, gist: 'g', topic: 'cache',
    entities: { cache: { label: 'the cache', basis: 'passage' }, page: { label: 'a page', basis: 'passage' }, clock: { label: 'the clock', basis: 'passage' } },
    sentences: [
      { n: 1, text: 'The cache keeps a page.', links: [], atoms: atom('The cache keeps a page'), mentions: [{ e: 'cache', quote: 'The cache' }, { e: 'page', quote: 'a page' }] },
      { n: 2, text: 'It drops it after a day, says so, and by then.', atoms: atom('It drops it after a day'),
        mentions: [{ e: 'cache', quote: 'It', form: 'anaphor' }, { e: 'page', quote: 'it', form: 'anaphor' },
          { e: 'cache', quote: 'says so', form: 'ellipsis', slot: 'subject', fill: 'the cache' }, { e: 'clock', quote: 'by then', form: 'anaphor' }],
        links: [{ kind: 'narrows', to: 1, here: 'It drops it after a day', there: 'The cache keeps a page', gloss: 'g' }] },
      { n: 3, text: 'A second page replaces that one, and its text is new.', links: [], atoms: atom('A second page replaces that one'),
        mentions: [{ e: 'page', quote: 'A second page' }, { e: 'page', quote: 'that one', form: 'anaphor', ante: 1 }, { e: 'page', quote: 'its', form: 'anaphor', ante: 3 }] }] };
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'passage-reading-')), 'reading.json');
  for (const reading of [JSON.parse(readFileSync(EXAMPLE, 'utf8')), made]) {
    writeFileSync(file, JSON.stringify(reading));
    const cards = check(file).stdout.split(/^### /m).slice(1);
    assert.equal(cards.length, reading.sentences.length);
    const X = index(structuredClone(reading));
    for (const [i, card] of cards.entries()) {
      const n = i + 1, pairs = (list) => list.map((c) => `“${c.here}” ← “${c.there}”`).sort();
      const printed = (rx) => [...card.matchAll(rx)].map((m) => m[1]);
      assert.deepEqual(printed(/^  - from \d+ \([^)]*\): (.+)$/gm).sort(), pairs(X.inn[n]), `sentence ${n} of ${reading.title}`);
      assert.deepEqual((printed(/^- \*\*Within:\*\* (.+)$/gm)[0]?.split('; ') || []).sort(), pairs(X.own[n]), `within sentence ${n} of ${reading.title}`);
    }
  }
});
