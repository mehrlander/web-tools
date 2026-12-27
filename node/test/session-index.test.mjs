// kits/session-index.js — the token index behind the sessions search lane.
//
// The index replaces a grep that opened all 372 records and 156 MB of store, so
// what has to be held here is the property that makes the replacement honest:
// A SEARCH OVER THE INDEX RETURNS WHAT A TEXT SCAN WOULD RETURN. Everything
// below is either that property directly, or one of the three rules it was
// found to depend on, each of which was wrong in a first draft and each of
// which fails silently by UNDER-returning:
//
//   1. A query scans the dictionary for its term as a substring, always. An
//      exact term that happens to exist is not the answer: `search.js` is a
//      term, and stopping there found 1 session where a scan finds 12.
//   2. The tokenizer keeps compounds AND their parts, or a substring spanning a
//      token break is unreachable.
//   3. A run past the length ceiling is cut into overlapping windows rather
//      than dropped, or every substring inside it goes with it.
//
// Pure, so no window beyond the stub the IIFE attaches to.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';

// The reply prints go through gh-api.js's base64 codec, as every caller has it.
const { default: GH } = await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href);
const window = { GH };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/session-index.js'), 'utf8'))(window);
const X = window.SessionIndex;
const set = (s) => [...s].sort();

test('technical child inputs do not duplicate parent conversation search results', () => {
  const record = { format: 'local-conversation/2', kind: 'guardian_review', opening_ask: 'copiedhistory',
    prompts: [{ text: 'copiedhistory privatepreference' }], replies: [{ text: 'Review verdict' }],
    source_items: [{ data: { text: 'nativepayload' } }] };
  assert.equal(X.docText(record), 'Review verdict');
  assert.equal(X.docText({ ...record, kind: 'subagent' }), 'Review verdict');
  assert.match(X.docText({ ...record, kind: 'unknown' }), /copiedhistory/);
  const user = { ...record, kind: 'user', opening_ask: '', prompts: [{ origin: 'harness', text: 'machinetext' }, { text: 'Owner question' }] };
  assert.equal(X.docText(user), 'Owner question\nReview verdict');
});

test('a compound is a term, and so is every part of it', () => {
  const t = X.tokens('Read lib/kits/estate-search.js and ROW_V today');
  // Whole, so a substring spanning the joiners can reach it.
  assert.ok(t.has('lib/kits/estate-search.js'));
  assert.ok(t.has('row_v'));
  // And split, so the ordinary words answer too.
  for (const w of ['lib', 'kits', 'estate', 'search', 'js', 'row', 'read', 'today']) assert.ok(t.has(w), w);
  // Case folds; a trailing sentence mark is not part of the term.
  assert.ok(X.tokens('GZIP it.').has('gzip'));
  assert.equal(X.tokens('GZIP it.').has('it.'), false);
});

test('one-character tokens are dropped, since they match most of a dictionary', () => {
  const t = X.tokens('a b to be');
  assert.deepEqual(set(t), ['be', 'to']);
});

test('an over-long run is cut into overlapping windows, not dropped', () => {
  // The real case: a GitHub blob URL. At the old 80-character ceiling three
  // sessions mentioning `lib/kits` only inside such a URL were unreachable.
  const url = 'github.com/mehrlander/web-tools/blob/claude/session-tooltip-design-qi8zzt/lib/kits/claude-mark.js';
  assert.ok(url.length > 80 && url.length <= X.TERM_MAX, 'the URL should fit the measured ceiling');
  assert.ok(X.tokens(url).has(url));
  // Past the ceiling the run itself is gone and the windows carry it. Any
  // substring up to half a window still lands wholly inside one of them.
  const long = 'a/' + 'bcdefghij/'.repeat(30);
  const t = X.tokens(long);
  assert.equal(t.has(long), false, 'the whole run is over the ceiling');
  const windows = [...t].filter(w => w.length > 50);
  assert.ok(windows.length > 1, 'it was windowed');
  const needle = long.slice(150, 200);
  assert.ok(windows.some(w => w.includes(needle)), 'a 50-character substring is inside some window');
});

test('a non-repeating over-long run is searchable across a window boundary and at its tail', () => {
  // A periodic run hides a wrong step: every window looks alike. Here each
  // segment differs, so a substring spanning the 120 boundary or sitting in
  // the final stretch is found only if the windows overlap and reach the end.
  const long = Array.from({ length: 30 }, (_, i) => 'seg' + String(i).padStart(2, '0') + 'xyz').join('/');
  const shard = X.buildShard({ aaa: X.tokens('see ' + long + ' end') });
  assert.deepEqual(set(X.search([shard], long.slice(100, 140))), ['aaa'], 'spans the window boundary');
  assert.deepEqual(set(X.search([shard], long.slice(-30))), ['aaa'], 'the tail is reachable');
});

test('a query is normalized the way a run is, or it cannot match at all', () => {
  // No stored term starts with a dot, so `.claude/uploads` typed as-is found 4
  // sessions where a scan found 39. Trimming the joiners off both ends is the
  // same rule applied to the query.
  assert.equal(X.normalize('.claude/uploads'), 'claude/uploads');
  assert.equal(X.normalize('/lib/kits/'), 'lib/kits');
  assert.equal(X.normalize('ROW_V'), 'row_v');
  assert.equal(X.normalize('...'), '');
  const shard = X.buildShard({ one: X.tokens('Fixed web-tools#1234 with (gzip), see https://claude.ai/code/x and .claude/uploads') });
  for (const q of ['#1234', 'gzip,', '(gzip)', 'https://claude.ai/code/x', '.claude/uploads', '"gzip"', 'gzip #'])
    assert.deepEqual([...X.search([shard], q)], ['one'], q);
  assert.equal(X.search([shard], ' # ( ').size, 0, 'no word at all finds nothing');
});

test('a shard is byte-deterministic, whatever order it was built in', () => {
  const a = X.buildShard({ bbb: X.tokens('one two'), aaa: X.tokens('two three') });
  const b = X.buildShard({ aaa: X.tokens('three two'), bbb: X.tokens('two one') });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual([...a.docs], ['aaa', 'bbb']);
  // The commit hook stages what a generator writes, so an order that fell out
  // of insertion would diff on nothing, every crawl.
  assert.deepEqual(Object.keys(a.post), Object.keys(a.post).slice().sort());
});

test('a shard round-trips every term, which the crawl depends on', () => {
  // The crawl reads only the records whose sha moved, so every other entry in
  // a month exists nowhere but the shard it is about to rewrite.
  const src = { aaa: X.tokens('lib/kits/estate-search.js and gzip'), bbb: X.tokens('nothing shared here') };
  const back = X.readShard(X.buildShard(src));
  for (const id of Object.keys(src)) assert.deepEqual(set(back[id]), set(src[id]));
});

test('a merge replaces what changed, keeps what did not, and drops what left', () => {
  const prev = X.buildShard({ aaa: X.tokens('alpha'), bbb: X.tokens('beta'), ccc: X.tokens('gamma') });
  // bbb was re-read; aaa and ccc were not fetched at all and must survive.
  const next = X.mergeShard(prev, { bbb: X.tokens('delta') }, new Set(['aaa', 'bbb', 'ccc']));
  const back = X.readShard(next);
  assert.deepEqual(set(back.aaa), ['alpha']);
  assert.deepEqual(set(back.bbb), ['delta']);
  assert.deepEqual(set(back.ccc), ['gamma']);
  // A record gone from the store leaves the index with it.
  const pruned = X.readShard(X.mergeShard(prev, {}, new Set(['aaa'])));
  assert.deepEqual(Object.keys(pruned), ['aaa']);
  // NULL keeps everything, which is what an incomplete pass needs: the crawl
  // caps how many records it reads, and dropping the ones it did not reach
  // would empty the index a month at a time while reporting success.
  const capped = X.readShard(X.mergeShard(prev, { bbb: X.tokens('delta') }, null));
  assert.deepEqual(Object.keys(capped).sort(), ['aaa', 'bbb', 'ccc']);
});

test('search ANDs across terms and scans inside them', () => {
  const shard = X.buildShard({
    aaa: X.tokens('touched lib/kits/estate-search.js today'),
    bbb: X.tokens('wrote about gzip and nothing else'),
  });
  // Rule 1: `search.js` is not a whole term here, it is inside the path.
  assert.deepEqual(set(X.search([shard], 'search.js')), ['aaa']);
  assert.deepEqual(set(X.search([shard], 'estate-search')), ['aaa']);
  assert.deepEqual(set(X.search([shard], 'ESTATE')), ['aaa']);
  // AND, not OR.
  assert.deepEqual(set(X.search([shard], 'touched today')), ['aaa']);
  assert.deepEqual(set(X.search([shard], 'touched gzip')), []);
  assert.deepEqual(set(X.search([shard], 'nothing else')), ['bbb']);
  // An empty query is not a search, and a miss is a miss.
  assert.deepEqual(set(X.search([shard], '')), []);
  assert.deepEqual(set(X.search([shard], '   ')), []);
  assert.deepEqual(set(X.search([shard], 'xyzzy')), []);
});

test('shards are independent, so one month can be replaced alone', () => {
  const jul = X.buildShard({ aaa: X.tokens('wayback urls') });
  const aug = X.buildShard({ bbb: X.tokens('wayback again') });
  assert.deepEqual(set(X.search([aug, jul], 'wayback')), ['aaa', 'bbb']);
  // Doc positions are per shard and ids are the session's own, so nothing
  // renumbers when a shard is swapped.
  const aug2 = X.buildShard({ bbb: X.tokens('nothing'), ccc: X.tokens('wayback again') });
  assert.deepEqual(set(X.search([aug2, jul], 'wayback')), ['aaa', 'ccc']);
});

test('the index returns what a text scan returns', () => {
  // The whole property, over a corpus written to carry every shape that broke
  // a draft: a path, an identifier with underscores, a long URL, a word inside
  // a longer word, and mixed case.
  const corpus = {
    aaa: 'Touched lib/kits/estate-search.js and bumped ROW_V for the crawl.',
    bbb: 'The GZIP envelope rides in the fragment; see gzipped output.',
    ccc: 'See github.com/mehrlander/web-tools/blob/claude/session-tooltip-design-qi8zzt/lib/kits/claude-mark.js',
    ddd: 'Allotment schedule by fund, and the submittals are due.',
    eee: 'Nothing in common with any of the others at all.',
  };
  const shard = X.buildShard(Object.fromEntries(
    Object.entries(corpus).map(([id, t]) => [id, X.tokens(t)])));
  const scan = (q) => Object.keys(corpus).filter(id => {
    const t = corpus[id].toLowerCase();
    return q.split(/\s+/).map(w => X.normalize(w)).filter(Boolean).every(w => t.includes(w));
  }).sort();

  const queries = [
    'gzip', 'gzipped', 'zip', 'search.js', 'estate-search', 'lib/kits', 'row_v', 'ROW_V',
    'claude-mark', 'blob/claude', 'lob/c', 'submittal', 'submittals', 'allotment fund',
    'allotment gzip', 'nothing', 'xyzzy', 'web-tools/blob',
  ];
  for (const q of queries) {
    assert.deepEqual(set(X.search([shard], q)), scan(q), `index and scan disagree on ${JSON.stringify(q)}`);
  }
});

test('the shard path is the month the record filed under', () => {
  assert.equal(X.monthOf({ day: '2026-09-11' }), '2026-09');
  assert.equal(X.monthOf({ started: '2026-07-29T13:00:00Z' }), '2026-07');
  assert.equal(X.monthOf({}), '');
  assert.equal(X.shardPath('2026-09'), 'state/sessions-index/2026-09.json');
});

test('docText is the prose and nothing else', () => {
  const rec = {
    opening_ask: 'the ask', prompts: [{ text: 'a prompt' }], replies: [{ text: 'a reply' }],
    calls: [{ body: 'a tool result nobody said' }], last_message: 'ignored too',
  };
  const t = X.docText(rec);
  assert.match(t, /the ask/); assert.match(t, /a prompt/); assert.match(t, /a reply/);
  assert.doesNotMatch(t, /tool result/, 'a result is what the world returned, not what was said');
  assert.equal(X.docText(null), '');
});

// ── The phone's reply prints ─────────────────────────────────────────────────
//
// The file has one reader, lib/ops/session-menu.js, which node/test/ops.test.mjs
// runs against a file built here. What is held here is the file itself: it
// reads back as what was put in, it is the same bytes for the same input, and
// a crawl can trust it to say which sessions it already holds.

const reply = (text) => ({ text });
const prose = (seed, n) => Array.from({ length: n }, (_, i) => 'w' + ((seed * 7919 + i * 104729) % 100003)).join(' ');

test('reply prints read back as the prints that were built, by session', () => {
  const byId = {
    aaaaaaaa: X.printsOf({ replies: [reply(prose(1, 60)), reply(prose(2, 40))] }),
    bbbbbbbb: X.printsOf({ replies: [reply(prose(3, 80))] }),
  };
  const doc = X.buildPrints(['bbbbbbbb', 'aaaaaaaa'], byId);
  assert.deepEqual(doc.docs, ['bbbbbbbb', 'aaaaaaaa'], 'newest first, in the order given');
  assert.deepEqual([doc.v, doc.k, doc.w, doc.bits], [X.PRINTS.V, X.PRINTS.K, X.PRINTS.W, X.PRINTS.BITS]);
  const back = X.readPrints(doc);
  for (const id of Object.keys(byId)) assert.deepEqual(set(back[id]), set(byId[id]), id);
  assert.equal(JSON.stringify(X.buildPrints(['bbbbbbbb', 'aaaaaaaa'], byId)), JSON.stringify(doc),
    'byte-deterministic, or every crawl would commit an unchanged file');
  assert.equal(X.printsChanged(doc, X.buildPrints(['bbbbbbbb', 'aaaaaaaa'], byId)), false);
});

test('a session with no prints keeps its place, so a crawl does not re-read it', () => {
  const doc = X.buildPrints(['aaaaaaaa', 'bbbbbbbb'], { aaaaaaaa: new Set(), bbbbbbbb: X.printsOf({ replies: [reply(prose(4, 30))] }) });
  assert.deepEqual(doc.docs, ['aaaaaaaa', 'bbbbbbbb']);
  assert.deepEqual(Object.keys(X.readPrints(doc)).sort(), ['aaaaaaaa', 'bbbbbbbb']);
  assert.deepEqual(X.buildPrints(['cccccccc'], {}).docs, [], 'an id with no entry at all is left out');
});

test('a file built with other parameters reads as empty, so it is rebuilt rather than mixed', () => {
  const doc = X.buildPrints(['aaaaaaaa'], { aaaaaaaa: X.printsOf({ replies: [reply(prose(5, 30))] }) });
  assert.deepEqual(X.readPrints({ ...doc, k: X.PRINTS.K + 1 }), {});
  assert.deepEqual(X.readPrints(null), {});
});

test('a short reply keeps every run, and a long one keeps its first and last', () => {
  const runs = (t) => X.printRuns(X.printWords(t)).map(X.cutPrint);
  const short = prose(6, X.PRINTS.SHORT + X.PRINTS.K - 1);   // exactly SHORT runs
  assert.deepEqual(set(X.printsOf({ replies: [reply(short)] })), set(new Set(runs(short))));
  const long = prose(7, 200), all = runs(long), kept = X.printsOf({ replies: [reply(long)] });
  assert.ok(kept.has(all[0]) && kept.has(all[all.length - 1]));
  assert.ok(kept.size < all.length, 'a long reply is winnowed, not kept whole');
  // Any K + W - 1 words of it share a print with what was kept.
  for (let i = 0; i + X.PRINTS.W <= all.length; i++)
    assert.ok(all.slice(i, i + X.PRINTS.W).some(h => kept.has(h)), `window at ${i}`);
});

test('reply words ignore Markdown, punctuation, case and a link\'s address', () => {
  assert.deepEqual(X.printWords('**Bold**, `code` and a [link](https://x.y/z?q=1).'),
    ['bold', 'code', 'and', 'a', 'link']);
});

// ── Filing by turn month ───────────────────────────────────────────────────

test('turns are filed under the month they were said, and the months joined are docText', () => {
  const r = {
    opening_ask: 'open the work',
    prompts: [{ at: '2026-11-30T23:00:00Z', text: 'november prompt' },
              { at: '2026-12-02T10:00:00Z', text: 'december prompt' },
              { at: '2026-12-02T10:05:00Z', text: 'scaffold', origin: { kind: 'system' } },
              { text: 'unstamped prompt' }],
    replies: [{ at: '2026-12-02T10:01:00Z', text: 'a december reply with five words' }],
  };
  const by = X.turnsByMonth(r, '2026-10');
  assert.deepEqual(Object.keys(by).sort(), ['2026-11', '2026-12']);
  // The opening ask and an unstamped turn go to the first stamped prompt's month.
  assert.equal(by['2026-11'].text, 'open the work\nnovember prompt\nunstamped prompt');
  assert.deepEqual([by['2026-11'].prompts, by['2026-11'].replies, by['2026-11'].words], [2, 0, 7]);
  assert.deepEqual([by['2026-12'].prompts, by['2026-12'].replies, by['2026-12'].words], [1, 1, 8]);
  assert.ok(!by['2026-12'].text.includes('scaffold'), 'a technical prompt is not prose');
  const joined = new Set(Object.values(by).flatMap(e => [...X.tokens(e.text)]));
  assert.deepEqual([...joined].sort(), [...X.tokens(X.docText(r))].sort());
});

test('an opening ask a prompt repeats is counted once', () => {
  const r = { opening_ask: 'one two three', prompts: [{ at: '2026-11-01T00:00:00Z', text: 'one two three' }] };
  const m = X.turnsByMonth(r)['2026-11'];
  assert.deepEqual([m.prompts, m.words, m.text], [1, 3, 'one two three']);
  assert.equal(X.docText(r), 'one two three');
  assert.equal(X.turnsByMonth({ ...r, prompts: [] }, '2026-11')['2026-11'].words, 3, 'a record that kept no prompt still has its ask');
});

test('a record with no stamps files under the start month the caller passes', () => {
  assert.deepEqual(Object.keys(X.turnsByMonth({ opening_ask: 'hello there' }, '2026-07')), ['2026-07']);
  assert.deepEqual(X.turnsByMonth({}, '2026-07'), {}, 'no prose, no entry');
});

test('a session shard carries counts beside its docs, and a merge keeps them', () => {
  const a = X.buildShard({ b: new Set(['x']), a: new Set(['y']) }, { a: [1, 2, 3], b: [4, 5, 6] });
  assert.equal(a.v, X.TURN_V);
  assert.deepEqual(a.docs, ['a', 'b']);
  assert.deepEqual(a.n, [[1, 2, 3], [4, 5, 6]]);
  const m = X.mergeShard(a, { c: new Set(['z']) }, ['a', 'c'], { c: [7, 8, 9] });
  assert.deepEqual(m.docs, ['a', 'c']);
  assert.deepEqual(m.n, [[1, 2, 3], [7, 8, 9]]);
  // Without counts the encoding is the plain one the content index shares.
  assert.deepEqual(X.buildShard({ a: new Set(['y']) }), { v: X.SHARD_V, docs: ['a'], post: { y: [0] } });
  assert.ok(!X.shardText(a).includes('\n'), 'a shard is committed compact');
});

test('the reach summary sums a month from its shard and keeps a lane the pass did not read', () => {
  const shard = X.buildShard({ a: new Set(['x']), b: new Set(['x']) }, { a: [1, 2, 30], b: [3, 4, 50] });
  assert.deepEqual(X.reachMonth(shard, 999), { sessions: 2, prompts: 4, replies: 6, words: 80, bytes: 999 });
  const prev = X.buildReach(null, { chats: { months: { '2026-01': { chats: 5, bytes: 10, sha: 's' } } } }, 't0');
  const next = X.buildReach(prev, { sessions: { months: { '2026-12': X.reachMonth(shard, 1), '2026-11': X.reachMonth(shard, 2) } }, chats: null }, 't1');
  assert.deepEqual(Object.keys(next.lanes.sessions.months), ['2026-11', '2026-12'], 'months sorted');
  assert.deepEqual(next.lanes.chats, prev.lanes.chats, 'a lane read as null carries over');
  assert.equal(X.reachChanged(next, { ...next, generatedAt: 't2' }), false, 'the clock alone is not a change');
});
