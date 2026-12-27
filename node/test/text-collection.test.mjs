// The collection, read in the browser from its files. The fixture is a
// miniature passages.jsonl, variants.jsonl and proposals.jsonl; what is under
// test is identity, validation, the variant-proposal join, lookup, search, the
// read cache, and a proposals file that fails without taking the variants down.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import { loadKit } from './bootstrap.mjs';

const window = { crypto: webcrypto, TextEncoder, GH: { FRESH: { cache: 'no-store' } } };
loadKit('csv.js', { window });
loadKit('text-collection.js', { window });
const T = window.TextCollection;
const P = T.PATHS;
const sha = value => createHash('sha256').update(value, 'utf8').digest('hex');
const pyJson = obj => '{' + Object.keys(obj).sort().map(k => `${JSON.stringify(k)}: ${JSON.stringify(obj[k])}`).join(', ') + '}';

const STRINGS = ['families', 'bill-section families', 'chrome', 'decoration', 'old wording', 'new wording',
  'The lanes answer to different authorities.', 'The lanes answer to different authorities; adding them misleads.',
  'The oldest wording.'];
const ID = Object.fromEntries(STRINGS.map(s => [s, sha(s)]));
const PASSAGES = STRINGS.map(s => JSON.stringify({ id: ID[s], text: s })).join('\n') + '\n';
const EDGES = [
  ['families', 'bill-section families', 'guarded editorial pass', 'qualify'],
  ['chrome', 'decoration', 'guarded editorial pass', 'rephrase'],
  ['old wording', 'new wording', 'doc-audit', 'repair'],
  ['The lanes answer to different authorities.', 'The lanes answer to different authorities; adding them misleads.', 'Chief of Staff (Grok)', 'half-length'],
];
const VARIANTS = EDGES.map(([from, to, author, purpose]) =>
  JSON.stringify({ from: ID[from], to: ID[to], author, purpose })).join('\n') + '\n';
const BASIS = 'https://github.com/mehrlander/web-tools/pull/1';
const PROPOSALS = JSON.stringify({ from: ID.families, to: ID['bill-section families'],
  repo: 'mehrlander/web-tools', path: 'docs/text-tools.md', basis: BASIS }) + '\n';
const vid = ([from, to, author, purpose]) => sha(pyJson({ from: ID[from], to: ID[to], author, purpose }));
const args = ({ passages = PASSAGES, variants = VARIANTS, proposals = PROPOSALS } = {}) => ({
  files: { passages, variants, proposals },
});
const index = await T.build(args());

test('build reads the three files and derives the Python identities', () => {
  assert.equal(index.summary.passages, 9);
  assert.equal(index.summary.variants, 4);
  assert.equal(index.summary.proposals, 1);
  assert.equal('revisions' in index, false, 'a passage\'s history is git\'s, read by md-history, not a file here');
  assert.deepEqual(index.summary.by_purpose, { qualify: 1, rephrase: 1, repair: 1, 'half-length': 1 });
  assert.deepEqual(index.summary.by_author, { 'guarded editorial pass': 2, 'doc-audit': 1, 'Chief of Staff (Grok)': 1 });
  assert.equal(index.variants[0].id, vid(EDGES[0]), 'the variant id is the hash proposal ids were, so old addresses resolve');
  assert.deepEqual(index.proposals, [{ from: ID.families, to: ID['bill-section families'],
    repo: 'mehrlander/web-tools', path: 'docs/text-tools.md', basis: BASIS }]);
});

test('a variant id is what Python hashes, control characters and non-ASCII included', async () => {
  // sha256(json.dumps({...}, sort_keys=True, ensure_ascii=False)), from Python.
  assert.equal(await T.variantId({ from: ID.families, to: ID.chrome, author: 'Zo\u00eb \u201cquoted\u201d \\ \u{1f3bc}', purpose: 'tab\there\u0001 "\u2028/' }),
    '5a6d4bdb3b5f3e64c9791cc488b21b8ec1f7c802d8e84282d02d9c75139673ec');
});

test('view is the one shape every surface reads', () => {
  const v = T.view(index, index.variants[0]);
  assert.deepEqual(Object.keys(v), ['id', 'from', 'to', 'author', 'purpose', 'proposals', 'at']);
  assert.equal(v.from.text, 'families');
  assert.equal(v.to.text, 'bill-section families');
  assert.equal(T.view(index, v.id).id, v.id, 'an id resolves to the same view');
  assert.equal(T.view(index, 'nope'), null);
});

test('lookup matches the exact text only and honors Python edge trimming', () => {
  const exact = T.lookup(index, ' \u0085\u001cfamilies\u001f ');
  assert.equal(exact.selection.text, 'families');
  assert.equal(exact.exact.length, 1);
  assert.deepEqual(Object.keys(exact), ['selection', 'exact', 'warnings'], 'no contained band');
  assert.deepEqual(exact.warnings, [T.SCOPE_WARNING]);
  assert.equal(T.lookup(index, '\ufefffamilies\ufeff').exact.length, 0,
    'U+FEFF is not stripped by Python str.strip and must not alias an id');
  assert.equal(T.lookup(index, 'The families appear beside chrome.').exact.length, 0, 'a larger selection is not a match');
  assert.equal(T.lookup(index, 'FAMILIES').exact.length, 0, 'case-sensitive');
});

test('search filters by author and purpose and reads both texts', () => {
  assert.deepEqual(T.search(index, { q: 'misleads' }).map(row => row.purpose), ['half-length']);
  assert.deepEqual(T.search(index, { purpose: 'repair' }).map(row => row.from.text), ['old wording']);
  assert.equal(T.search(index, { author: 'guarded editorial pass' }).length, 2);
  assert.equal(T.search(index, { author: 'guarded editorial pass', purpose: 'repair' }).length, 0);
  assert.equal(T.search(index, { q: 'not in the fixture' }).length, 0);
});

test('build refuses a passage that does not hash to its id, and a row outside the collection', async () => {
  await assert.rejects(T.build(args({ passages: PASSAGES.replace('"text":"chrome"', '"text":"chromium"') })), /does not hash to its id/);
  await assert.rejects(T.build(args({ passages: PASSAGES.replace('"text":"chrome"', '"text":" chrome"') })), /not edge-trimmed/);
  await assert.rejects(T.build(args({ variants: VARIANTS + JSON.stringify({ from: 'x', to: ID.chrome, author: 'a', purpose: 'p' }) + '\n' })), /does not hold/);
  await assert.rejects(T.build(args({ variants: VARIANTS + JSON.stringify({ from: ID.chrome, to: ID.decoration, author: '', purpose: 'p' }) + '\n' })), /without an author/);
  await assert.rejects(T.build(args({ variants: VARIANTS + VARIANTS.split('\n')[0] + '\n' })), /repeats variant/);
  await assert.rejects(T.build({ ...args(), files: { passages: PASSAGES } }), /missing variants/);
});

test('build skips a bad proposal with a warning, and treats a missing proposals text as none', async () => {
  const row = { from: ID.chrome, to: ID.decoration, repo: 'mehrlander/home', path: 'README.md', basis: BASIS };
  const good = JSON.stringify(row) + '\n';
  const skipped = async (bad, pattern) => {
    const index = await T.build(args({ proposals: bad + good }));
    assert.equal(index.proposals.length, 1, 'the good row survives the bad one');
    assert.equal(index.summary.variants, 4, 'the variants are untouched');
    assert.match(index.warnings.join('\n'), pattern);
  };
  await skipped(JSON.stringify({ ...row, from: 'x' }) + '\n', /does not hold; the row was skipped/);
  await skipped(JSON.stringify({ ...row, basis: '' }) + '\n', /without a from, to, repo, path and basis/);
  await skipped(JSON.stringify({ ...row, path: 7 }) + '\n', /without a from, to, repo, path and basis/);
  const repeated = await T.build(args({ proposals: good + good }));
  assert.equal(repeated.proposals.length, 1);
  assert.match(repeated.warnings.join('\n'), /repeated proposal for mehrlander\/home:README\.md/);
  const garbled = await T.build(args({ proposals: '{not json\n' }));
  assert.deepEqual(garbled.proposals, []);
  assert.match(garbled.warnings.join('\n'), /no proposals were read/);
  const none = await T.build({ ...args(), files: { passages: PASSAGES, variants: VARIANTS } });
  assert.deepEqual(none.proposals, []);
  assert.deepEqual(none.warnings, []);
  assert.equal(none.summary.proposals, 0);
});

test('a proposal rides on the view of the variant with the same passage pair, and only that one', () => {
  const families = T.view(index, vid(EDGES[0]));
  assert.deepEqual(families.proposals, [{ repo: 'mehrlander/web-tools', path: 'docs/text-tools.md', basis: BASIS }]);
  assert.deepEqual(T.view(index, vid(EDGES[1])).proposals, [], 'a variant nobody has proposed carries an empty list');
  assert.deepEqual(T.lookup(index, 'families').exact[0].proposals, families.proposals, 'lookup reads the same view');
});

function fixtureGh({ token = '', failOnce = false, blobs = { [P.passages]: PASSAGES, [P.variants]: VARIANTS, [P.proposals]: PROPOSALS } } = {}) {
  const calls = [];
  let shouldFail = failOnce;
  return {
    repo: 'example/notes', ref: 'main', calls,
    get headers() { return token ? { Authorization: `Bearer ${token}` } : {}; },
    async get(path, options = {}) {
      calls.push({ path, options });
      if (path === P.passages && shouldFail) { shouldFail = false; const e = new Error('Not Found'); e.status = 404; throw e; }
      if (!(path in blobs)) { const e = new Error('Not Found'); e.status = 404; throw e; }
      return { text: blobs[path], sha: sha(blobs[path]), size: blobs[path].length, url: `https://github.com/example/notes/blob/main/${path}` };
    },
  };
}

test('load reads its two required files and four optional ones at their fixed paths, and caches per credential', async () => {
  const anon = fixtureGh();
  const a = await T.load(anon);
  const b = await T.load(anon);
  assert.equal(a, b, 'one read per client');
  assert.deepEqual(anon.calls.map(c => c.path).sort(), [P.proposals, P.passages, P.variants, P.purposes, P.reviews, P.occurrences].sort());
  assert.equal(a.summary.variants, 4);
  assert.equal(a.summary.proposals, 1);
  const other = fixtureGh({ token: 'other' });
  assert.notEqual(await T.load(other), a, 'a different credential never receives another account\'s index');
  const quiet = fixtureGh();
  await T.load(quiet, { quiet: true });
  assert.equal(quiet.calls.length, 6, 'a quiet read never answers from a loud one\'s cache');
  assert.ok(quiet.calls.every(c => c.options.quiet === true), 'a quiet read stays quiet on every fetch');
  await T.load(anon, { fresh: true });
  assert.equal(anon.calls.filter(c => c.path === P.passages).length, 2, 'fresh re-reads');
});

test('an unreachable collection reports the status, is held briefly, and recovers', async (t) => {
  T.clear();
  const gh = fixtureGh({ failOnce: true });
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await assert.rejects(T.load(gh), /unavailable \(the read returned 404\)/);
  now += T.FAIL_MS - 1;
  await assert.rejects(T.load(gh), /unavailable/, 'the rejection is held rather than retried per call');
  now += 2;
  assert.equal((await T.load(gh)).summary.variants, 4, 'and recovers once the hold expires');
});

test('a refresh that fails leaves the copy in hand, and one that answers takes its place', async () => {
  T.clear();
  const gh = fixtureGh(), held = await T.load(gh);
  const { get } = gh;
  gh.get = async () => { throw Object.assign(new Error('Load failed'), { status: 0 }); };
  await assert.rejects(T.load(gh, { fresh: true }), /unavailable/);
  assert.equal(await T.load(gh), held, 'the next ordinary read is not told it failed');
  gh.get = get;
  const again = await T.load(gh, { fresh: true });
  assert.notEqual(again, held);
  assert.equal(await T.load(gh), again);
  T.clear();
});

test('a load is one named job, and what it leaves out is noted', async () => {
  T.clear();
  const jobs = [], notes = [];
  window.__job = (name, opts, fn) => { jobs.push(name); return fn(); };
  window.__note = (e, { why }) => notes.push([why, e.message]);
  const gh = fixtureGh({ blobs: { [P.passages]: PASSAGES, [P.variants]: VARIANTS, [P.proposals]: '{nope' } });
  await T.load(gh);
  delete window.__job; delete window.__note;
  assert.deepEqual(jobs, ['Text collection']);
  assert.equal(notes.length, 1);
  assert.match(notes[0].join(' '), /Part of the Text collection is not shown .*no proposals were read/);
  T.clear();
});

test('a malformed file names the line rather than the network', async () => {
  const gh = fixtureGh();
  gh.get = async (path, options) => path === P.variants ? { text: '{"from":\n' } : fixtureGh().get(path, options);
  await assert.rejects(T.load(gh, { fresh: true }), /variants\.jsonl line 1 is not JSON/);
  T.clear();
});

test('a proposals.jsonl that 404s is an empty list, not an unavailable collection', async () => {
  T.clear();
  const gh = fixtureGh({ blobs: { [P.passages]: PASSAGES, [P.variants]: VARIANTS } });
  const loaded = await T.load(gh);
  assert.deepEqual(loaded.proposals, []);
  assert.equal(loaded.summary.variants, 4);
  assert.deepEqual(T.view(loaded, loaded.variants[0]).proposals, []);
  T.clear();
});

test('a proposals.jsonl that fails for any other reason leaves the variants readable, with a warning', async () => {
  T.clear();
  const gh = fixtureGh();
  const base = gh.get.bind(gh);
  gh.get = async (path, options) => {
    if (path === P.proposals) { const e = new Error('Forbidden'); e.status = 403; throw e; }
    return base(path, options);
  };
  const loaded = await T.load(gh);
  assert.deepEqual(loaded.proposals, []);
  assert.equal(loaded.summary.variants, 4);
  assert.match(loaded.warnings.join('\n'), /could not be read .*403.*no proposals are shown/);
  T.clear();
});

test('without variants.jsonl the collection is unavailable, not empty', async () => {
  T.clear();
  const gh = fixtureGh({ blobs: { [P.passages]: PASSAGES, [P.proposals]: PROPOSALS } });
  await assert.rejects(T.load(gh), /unavailable \(the read returned 404\)/);
  T.clear();
});

// purposes.csv defines each purpose word. It is advisory: a missing file is no
// definitions, a malformed one costs its definitions and a warning, never the
// collection.
const PURPOSES = 'purpose,kind,prompt,gloss\n'
  + 'qualify,instruction,,Qualify a claim.\n'
  + 'accountant,voice,"Rewrite this as an accountant would: plain, exact, ""no"" metaphor.",Plain and exact.\n';

test('purposes.csv is read into index.purposes, quoted fields and all', async () => {
  const built = await T.build({ ...args(), files: { ...args().files, purposes: PURPOSES } });
  assert.deepEqual(built.purposes.qualify, { kind: 'instruction', prompt: '', gloss: 'Qualify a claim.' });
  assert.equal(built.purposes.accountant.prompt, 'Rewrite this as an accountant would: plain, exact, "no" metaphor.');
  assert.deepEqual(built.warnings, []);
  assert.deepEqual(index.purposes, {}, 'no file, no definitions, no warning');
});

test('a purposes.csv with the wrong header or a bad row warns and keeps the collection', async () => {
  const bad = await T.build({ ...args(), files: { ...args().files, purposes: 'word,meaning\nqualify,x\n' } });
  assert.deepEqual(bad.purposes, {});
  assert.match(bad.warnings.join('\n'), /purposes\.csv: the header is not/);
  assert.equal(bad.summary.variants, 4);
  const dup = await T.build({ ...args(), files: { ...args().files, purposes: PURPOSES + 'qualify,instruction,,again\n' } });
  assert.equal(dup.purposes.qualify.gloss, 'Qualify a claim.', 'the first row for a word stands');
  assert.match(dup.warnings.join('\n'), /repeated one; the row was skipped/);
});

test('load reads purposes.csv softly', async () => {
  T.clear();
  const gh = fixtureGh({ blobs: { [P.passages]: PASSAGES, [P.variants]: VARIANTS, [P.purposes]: PURPOSES } });
  const loaded = await T.load(gh);
  assert.equal(loaded.purposes.accountant.kind, 'voice');
  T.clear();
});

// reviews.jsonl: a reader's latest vote on a pair counts, every note is kept,
// and a row that cannot be shown is skipped by name.
const REVIEW = (o) => JSON.stringify({ from: ID.families, to: ID['bill-section families'], at: '2026-09-28T00:00:00Z', ...o });

test('reviews.jsonl tallies each reader\'s latest vote and keeps every note', async () => {
  const reviews = [
    REVIEW({ by: 'a', vote: 'up' }),
    REVIEW({ by: 'b', vote: 'down' }),
    REVIEW({ by: 'a', vote: 'down' }),
    REVIEW({ by: 'a', note: 'the second clause is the point' }),
    REVIEW({ by: 'b', vote: '' }),
  ].join('\n') + '\n';
  const built = await T.build({ ...args(), files: { ...args().files, reviews } });
  assert.deepEqual(built.warnings, []);
  const r = T.reviewsFor(built, ID.families, ID['bill-section families']);
  assert.deepEqual(r.up, []);
  assert.deepEqual(r.down, ['a'], 'a later vote replaces an earlier one, and an empty vote withdraws');
  assert.equal(r.voteOf('a'), 'down');
  assert.equal(r.voteOf('b'), '');
  assert.deepEqual(r.notes.map(n => n.note), ['the second clause is the point']);
  const none = T.reviewsFor(index, ID.chrome, ID.decoration);
  assert.deepEqual([none.up, none.down, none.notes], [[], [], []], 'no file reads as no reviews');
});

test('addReview moves the tally without a reload, and reviewLine writes Python\'s key order', async () => {
  const built = await T.build(args());
  const row = { to: ID['bill-section families'], from: ID.families, by: 'a', at: '2026-09-28T00:00:00Z', vote: 'up' };
  assert.equal(T.reviewsFor(built, ID.families, ID['bill-section families']).up.length, 0);
  T.addReview(built, row);
  assert.deepEqual(T.reviewsFor(built, ID.families, ID['bill-section families']).up, ['a']);
  const line = T.reviewLine(row);
  assert.deepEqual(Object.keys(JSON.parse(line)), ['at', 'by', 'from', 'to', 'vote']);
  assert.match(line, /^\{"at": "/, 'a space after each colon, as json.dumps writes it');
});

test('a review that cannot be shown is skipped and named', async () => {
  const reviews = [
    REVIEW({ by: 'a' }),
    REVIEW({ by: 'a', vote: 'maybe' }),
    JSON.stringify({ from: ID.chrome, to: ID.families, by: 'a', at: 'x', vote: 'up' }),
    REVIEW({ vote: 'up' }),
  ].join('\n') + '\n';
  const built = await T.build({ ...args(), files: { ...args().files, reviews } });
  assert.equal(built.reviews.length, 0);
  assert.equal(built.warnings.length, 4);
  assert.match(built.warnings.join('\n'), /neither a vote nor a note/);
  assert.match(built.warnings.join('\n'), /not up, down or empty/);
  assert.match(built.warnings.join('\n'), /a pair no variant holds/);
  assert.match(built.warnings.join('\n'), /without a from, to, by and at/);
  assert.equal(built.summary.variants, 4, 'the collection stands');
});

test('occurrences.json puts each original\'s files on its view, and absent is unknown rather than none', async () => {
  const snap = JSON.stringify({ commits: { 'mehrlander/web-tools': 'a'.repeat(40) },
    at: { [ID.families]: ['mehrlander/web-tools:docs/text-tools.md'] } });
  const built = await T.build({ ...args(), files: { ...args().files, occurrences: snap } });
  assert.deepEqual(T.view(built, built.variants[0]).at, ['mehrlander/web-tools:docs/text-tools.md']);
  assert.deepEqual(T.view(built, built.variants[1]).at, [], 'scanned and not found');
  assert.equal(T.view(index, index.variants[0]).at, null, 'no snapshot, no claim');
  const bad = await T.build({ ...args(), files: { ...args().files, occurrences: '{nope' } });
  assert.match(bad.warnings.join('\n'), /occurrences\.json is not JSON/);
  assert.equal(T.view(bad, bad.variants[0]).at, null);
});

test('bases counts each basis from the rows: a run by its folder, rejections by the staging rule', async () => {
  const RUN = 'https://github.com/example/notes/blob/main/projects/text/runs/2026-09-27-doc-simplification/README.md';
  const row = (from, to, path, basis) => JSON.stringify({ from: ID[from], to: ID[to], repo: 'mehrlander/web-tools', path, basis });
  const proposals = [
    row('families', 'bill-section families', 'docs/a.md', RUN),
    row('chrome', 'decoration', 'docs/a.md', RUN),
    row('old wording', 'new wording', 'docs/b.md', RUN),
    row('families', 'bill-section families', 'docs/c.md', BASIS),
  ].join('\n') + '\n';
  const reviews = [
    JSON.stringify({ from: ID.chrome, to: ID.decoration, by: 'a', at: 't', vote: 'down', note: 'keep the word' }),
    JSON.stringify({ from: ID['old wording'], to: ID['new wording'], by: 'a', at: 't', vote: 'down' }),
    JSON.stringify({ from: ID['old wording'], to: ID['new wording'], by: 'b', at: 't', vote: 'up' }),
  ].join('\n') + '\n';
  const built = await T.build({ ...args({ proposals }), files: { ...args({ proposals }).files, reviews } });
  const all = T.bases(built);
  assert.deepEqual([...all.keys()], [RUN, BASIS]);
  const run = all.get(RUN);
  assert.equal(run.run, '2026-09-27-doc-simplification');
  assert.equal(run.date, '2026-09-27');
  assert.equal(run.proposals, 3);
  assert.deepEqual(run.files.map(f => [f.path, f.proposals]), [['docs/a.md', 2], ['docs/b.md', 1]]);
  assert.deepEqual(run.repos, ['mehrlander/web-tools']);
  assert.deepEqual(run.by_purpose, { qualify: 1, rephrase: 1, repair: 1 });
  assert.deepEqual(run.by_author, { 'guarded editorial pass': 2, 'doc-audit': 1 });
  assert.equal(run.rejected, 1, 'a down vote another reader answered with an up is not a rejection');
  assert.equal(run.notes, 1);
  const pr = all.get(BASIS);
  assert.deepEqual([pr.run, pr.date, pr.proposals], ['', '', 1], 'a pull request basis is no run');
  assert.equal(T.basisRun('https://github.com/example/notes/blob/main/projects/text/runs/2026-09-27-doc-simplification-reconciliation/README.md').run,
    '2026-09-27-doc-simplification-reconciliation');
  assert.equal(T.basisRun(BASIS), null);
});

test('a proposal\'s optional why rides onto its view, and does not make a second proposal', async () => {
  const row = { from: ID.families, to: ID['bill-section families'], repo: 'mehrlander/web-tools', path: 'docs/text-tools.md', basis: BASIS };
  const proposals = [JSON.stringify({ ...row, why: 'The old word was ambiguous.' }), JSON.stringify(row)].join('\n') + '\n';
  const built = await T.build(args({ proposals }));
  assert.equal(built.proposals.length, 1, 'a row differing only in why repeats the proposal');
  assert.match(built.warnings.join('\n'), /a repeated proposal/);
  const v = T.view(built, built.variants.find(x => x.from === ID.families));
  assert.equal(v.proposals[0].why, 'The old word was ambiguous.');
  assert.equal('why' in T.view(index, index.variants.find(x => x.from === ID.families)).proposals[0], false, 'absent stays absent');
});
