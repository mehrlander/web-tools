// lib/kits/content-index.js — the estate's text files as a word index in the
// registry: the kinds and the rules that leave files out, HTML read as text,
// the pass over a trees listing, the tip and rules gate, the incremental read
// by blob, the fetch cap and the pending fill, the split into shards by group
// and path, the skipped repos, the manifest and its coverage statement, and
// search across shards. Driven over a fake GH; no network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { repoRoot as root } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const win = {};
globalThis.window = win;
for (const f of ['lib/kits/file-index.js', 'lib/kits/session-index.js', 'lib/kits/content-index.js'])
  new Function('window', readFileSync(path.join(root, f), 'utf8'))(win);
const { ContentIndex: CI } = win;

const blob = (t) => createHash('sha1').update(t).digest('hex');
// A repo holding `files` (path -> text): one recursive trees read, with each
// blob's size, and contents reads that record the path and ref asked for.
function fakeRepo(files) {
  const reads = [], trees = [];
  const gh = {
    async req(p) {
      trees.push(p);
      return { truncated: false, tree: Object.entries(files).map(([path, t]) => ({ type: 'blob', path, sha: blob(t), size: Buffer.byteLength(t) })) };
    },
    async get(p, o) { reads.push([p, o?.ref]); if (!(p in files)) throw new Error('404'); return { text: files[p] }; },
  };
  return { reads, trees, makeGH: () => gh };
}
// A registry holding the shards a pass returned, for the next pass to read.
const store = (e) => { const m = new Map((e?.shards || []).map(s => [s.path, s.doc])); return async (p) => m.get(p) || null; };
const hits = (e, q) => CI.search(e.shards.map(s => s.doc), q);
const pass = (files, sha = 'c1', o = {}) => CI.crawlRepo(o.repo || 'o/r', sha, { makeGH: fakeRepo(files).makeGH, read: store(o.from), ...o });

test('a path\'s kind is its extension\'s, and an unlisted extension is not indexed', () => {
  assert.equal(CI.kindOf('docs/a.md'), 'md');
  assert.equal(CI.kindOf('pages/x.HTML'), 'html');
  assert.equal(CI.kindOf('node/y.mjs'), 'js');
  assert.equal(CI.kindOf('tools/z.psm1'), 'ps1');
  assert.equal(CI.kindOf('data/t.tsv'), 'csv');
  assert.equal(CI.kindOf('.github/workflows/w.yml'), 'yaml');
  assert.equal(CI.kindOf('img/logo.png'), '');
  assert.equal(CI.kindOf('Makefile'), '');
  assert.equal(CI.kindOf('.gitignore'), '', 'a dotfile has no extension');
  for (const k of ['md', 'html', 'js', 'py', 'ps1', 'csv', 'json', 'txt', 'yaml', 'css', 'sh'])
    assert.ok(CI.KINDS[k] && CI.GROUPS.includes(CI.KINDS[k].group), k + ' is a kind with a group');
});

test('generated, vendored and listed paths are left out, and so is a file over its cap', () => {
  const r = 'o/r';
  for (const p of ['dist/app.js', 'lib/dist/x.js', 'node_modules/a/index.js', 'vendor/b.py', 'lib/a.min.js', 'site/a.min.css',
                   'package-lock.json', 'web/pnpm-lock.yaml'])
    assert.equal(CI.indexable(r, p, 10), '', p);
  assert.equal(CI.indexable(r, 'lib/kits/content-index.js', 10), 'js');
  assert.equal(CI.indexable(r, 'package.json', 10), 'json', 'a manifest is not a lockfile');
  const wtp = 'mehrlander/web-tools-private';
  for (const p of ['sessions/2026/12/x.json', 'state/content-index.json', 'logs/traffic/a.json', 'shortcuts/log/b.json'])
    assert.equal(CI.indexable(wtp, p, 10), '', p);
  assert.equal(CI.indexable(wtp, 'shortcuts/sketches/a.txt', 10), 'txt');
  assert.equal(CI.indexable('mehrlander/wa-bills', 'bills/texts/2025-26/Htm/House/1001.htm', 10), '');
  assert.equal(CI.indexable('mehrlander/wa-bills', 'bills/index/README.md', 10), 'md');
  assert.equal(CI.indexable('mehrlander/chat-histories', 'README.md', 10), '', 'a skipped repo indexes nothing');
  // The caps: data kinds at DATA_CAP, the rest at SIZE_CAP, Markdown none.
  assert.equal(CI.indexable(r, 'a.csv', CI.DATA_CAP), 'csv');
  assert.equal(CI.indexable(r, 'a.csv', CI.DATA_CAP + 1), '');
  assert.equal(CI.indexable(r, 'a.json', CI.DATA_CAP + 1), '');
  assert.equal(CI.indexable(wtp, 'inquiries/a-abc123.json', CI.DATA_CAP + 1), 'json', 'an inquiry record is prose');
  assert.equal(CI.indexable(wtp, 'inquiries/materials/a.json', CI.DATA_CAP + 1), '');
  assert.equal(CI.indexable(r, 'a.js', CI.DATA_CAP + 1), 'js');
  assert.equal(CI.indexable(r, 'a.js', CI.SIZE_CAP + 1), '');
  assert.equal(CI.indexable(r, 'a.md', 50 * CI.SIZE_CAP), 'md');
  assert.equal(CI.indexable(r, 'a.js', null), 'js', 'an unknown size passes, for the path-only first look');
  assert.equal(CI.indexable('mehrlander/budget-wa', 'sources/enacted-operating-bills/corpora/htm/2025_ESSB5167.htm', 10), '');
  assert.equal(CI.indexable('mehrlander/budget-wa', 'sources/enacted-operating-bills/corpora/fetch.py', 10), 'py', 'the corpus scripts stay');
  assert.equal(CI.indexable(r, 'lib/alpineComponents/fab.js', 911 * 1024), 'js', 'the app\'s own large sources are in');
});

test('a script named as a data bundle is JavaScript capped as data', () => {
  const r = 'o/r', over = CI.DATA_CAP + 1;
  for (const p of ['app/data.js', 'run/bench-data.js', 'x/data-lite.js', 'x/data_national.mjs', 'MajorSystemData.js', 'a/docs.data.js'])
    assert.equal(CI.indexable(r, p, over), '', p);
  for (const p of ['lib/metadata.js', 'lib/kits/update-data-cache.js', 'x/dataset.js', 'lib/kits/estate-search.js', 'data/build.py'])
    assert.equal(CI.indexable(r, p, over), CI.kindOf(p), p);
  assert.equal(CI.indexable(r, 'app/data.js', CI.DATA_CAP), 'js', 'and indexed as JavaScript under the cap');
  assert.equal(CI.isDataScript('MajorSystemData.js'), true);
  assert.equal(CI.isDataScript('data.json'), false, 'a JSON file is data by its kind, not its name');
});

test('HTML is read as its text, scripts, and the attribute values a person types', () => {
  const page = '<!doctype html><html><head><title>Fund ledger</title><style>.grid { gap: 4px }</style></head>'
    + '<body class="bg-base-200 flex"><div x-data="ledgerView()" title="Allotment packets">'
    + '<img alt="chart of reserves" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB">'
    + '<svg viewBox="0 0 24 24"><path d="M12 4.5v15"/></svg><p>Cash balance</p></div>'
    + '<script>if (a<total && remainder>d) loadFund600();</script></body></html>';
  const terms = CI.termsOf('html', page);
  for (const t of ['fund', 'ledger', 'allotment', 'packets', 'reserves', 'chart', 'cash', 'balance', 'ledgerview', 'loadfund600', 'grid', 'gap'])
    assert.ok(terms.has(t), t + ' is kept');
  for (const t of ['bg-base-200', 'flex', 'div', 'body', 'ivborw0kggoaaaansuheugaaaaeaaaab', 'viewbox', 'svg'])
    assert.ok(!terms.has(t), t + ' is dropped');
  assert.ok(terms.has('total') && terms.has('remainder'), 'a comparison in a script is not read as a tag');
  assert.deepEqual([...CI.termsOf('md', '<b>bold</b> class')].sort(), ['bold', 'class'], 'only HTML is stripped');
});

test('a first pass lists the tip, reads every file it keeps, and finds them by word with their kinds', async () => {
  const files = {
    'README.md': 'The estate search lives in lib/kits/estate-search.js',
    'pages/fund.html': '<p class="hidden">Allotment packets</p>',
    'tools/ledger.py': 'def reconcile_fund(x): return x',
    'data/rates.csv': 'fund,rate\n600,0.0325',
    'dist/app.js': 'allotment',
    'img/logo.png': 'binary',
  };
  const r = fakeRepo(files);
  const e = await CI.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, read: store(null) });
  assert.equal(r.trees.length, 1, 'one trees read lists the tip');
  assert.match(r.trees[0], /^git\/trees\/c1/);
  assert.deepEqual(r.reads.map(([p, ref]) => p + '@' + ref).sort(),
    ['README.md@c1', 'data/rates.csv@c1', 'pages/fund.html@c1', 'tools/ledger.py@c1'], 'read at the tip, dist/ and the image never');
  assert.equal(e.docs, 4); assert.equal(e.pending, 0); assert.equal(e.rules, CI.RULES);
  assert.deepEqual(e.kinds, { md: 1, html: 1, py: 1, csv: 1 });
  assert.deepEqual(e.shards.map(s => s.path), ['state/content-index/o.r.prose.0.json', 'state/content-index/o.r.code.0.json', 'state/content-index/o.r.data.0.json']);
  assert.deepEqual(hits(e, 'allotment'), ['pages/fund.html'], 'a phrase inside a page, and not in dist/');
  assert.deepEqual(hits(e, 'reconcile_fund'), ['tools/ledger.py']);
  assert.deepEqual(hits(e, '0.0325'), ['data/rates.csv']);
  assert.deepEqual(hits(e, 'estate-search.js'), ['README.md'], 'a compound is found whole');
  assert.deepEqual(hits(e, 'hidden'), [], 'a class name is not a word on the page');
  assert.deepEqual(hits(e, 'search fund'), [], 'every word has to be in one file');
});

test('a file over its cap is left out without being read', async () => {
  const files = { 'big.json': '{"a":"' + 'x'.repeat(CI.DATA_CAP) + '"}', 'small.json': '{"fund":600}' };
  const r = fakeRepo(files);
  const e = await CI.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, read: store(null) });
  assert.deepEqual(r.reads.map(([p]) => p), ['small.json']);
  assert.deepEqual(e.kinds, { json: 1 });
});

test('the next pass reads only what changed, and a quiet tip under the same rules reads nothing', async () => {
  const files = { 'a.md': 'alpha', 'b.js': 'beta' };
  const first = await pass(files);
  const man = CI.buildManifest(null, { 'o/r': first }, ['o/r'], 't');
  const quiet = fakeRepo(files);
  const carried = await CI.crawlRepo('o/r', 'c1', { makeGH: quiet.makeGH, prev: man.repos['o/r'], read: store(first) });
  assert.equal(carried.carried, true); assert.equal(quiet.reads.length + quiet.trees.length, 0);

  const moved = { 'a.md': 'alpha', 'b.js': 'gamma' };
  const r = fakeRepo(moved);
  const e = await CI.crawlRepo('o/r', 'c2', { makeGH: r.makeGH, prev: man.repos['o/r'], read: store(first) });
  assert.deepEqual(r.reads.map(([p]) => p), ['b.js'], 'the unchanged blob keeps its terms');
  assert.deepEqual(hits(e, 'gamma'), ['b.js']);
  assert.deepEqual(hits(e, 'beta'), [], 'the old words leave with the old blob');
});

test('an entry built under older rules is listed again: its Markdown carries, nothing else does', async () => {
  const files = { 'a.md': 'alpha', 'b.js': 'beta' };
  const md = CI.buildShard({ 'a.md': { blob: blob('alpha').slice(0, 12), terms: win.SessionIndex.tokens('alpha') } });
  const old = { sha: 'c1', docs: 1, pending: 0, shards: ['state/content-index/o.r.0.json'] };
  const r = fakeRepo(files);
  const e = await CI.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, prev: old, read: async (p) => (p === old.shards[0] ? md : null) });
  assert.equal(e.carried, undefined, 'the same tip does not carry an entry from before RULES');
  assert.deepEqual(r.reads.map(([p]) => p), ['b.js'], 'the Markdown terms are reused, the new kind is read');
  assert.deepEqual(hits(e, 'alpha'), ['a.md']);
  const man = CI.buildManifest({ repos: { 'o/r': old } }, { 'o/r': e }, ['o/r'], 't');
  assert.deepEqual(CI.changedRepos({ repos: { 'o/r': old } }, man), ['o/r']);
  assert.deepEqual(CI.orphanShards(man, ['state/content-index/o.r.0.json', ...man.repos['o/r'].shards]), ['state/content-index/o.r.0.json'],
    'the old-named shard is an orphan once the manifest moves on');
  const ruled = fakeRepo(files);
  const relisted = await CI.crawlRepo('o/r', 'c1', { makeGH: ruled.makeGH, prev: { ...man.repos['o/r'], rules: CI.RULES - 1 }, read: store(e) });
  assert.equal(ruled.trees.length, 1, 'new rules list the tip again');
  assert.deepEqual(ruled.reads, [], 'but files read the same way keep their terms');
  assert.equal(relisted.rules, CI.RULES);
  const reread = fakeRepo(files);
  await CI.crawlRepo('o/r', 'c1', { makeGH: reread.makeGH, prev: { ...man.repos['o/r'], read: CI.READ + 1 }, read: store(e) });
  assert.deepEqual(reread.reads.map(([p]) => p).sort(), ['a.md', 'b.js'], 'a new way of reading discards every stored term');
  const rules2 = fakeRepo(files);
  const { read: _r, ...noRead } = man.repos['o/r'];
  await CI.crawlRepo('o/r', 'c1', { makeGH: rules2.makeGH, prev: { ...noRead, rules: 2 }, read: store(e) });
  assert.deepEqual(rules2.reads, [], 'a rules 2 entry, which predates READ, was read as READ 1');
});

test('past the fetch cap a file is pending, keeps any old words, and the next pass fills it', async () => {
  const files = { 'a.md': 'one', 'b.md': 'two', 'c.md': 'three' };
  const e = await pass(files, 'c1', { fetchCap: 2 });
  assert.equal(e.pending, 1); assert.equal(e.docs, 2);
  const man = CI.buildManifest(null, { 'o/r': e }, ['o/r'], 't');
  const r = fakeRepo(files);
  const next = await CI.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, prev: man.repos['o/r'], read: store(e), fetchCap: 2 });
  assert.deepEqual(r.reads.map(([p]) => p), ['c.md'], 'the same tip still reads, because something was pending');
  assert.equal(next.pending, 0); assert.equal(next.docs, 3);
  assert.deepEqual(CI.changedRepos(man, CI.buildManifest(man, { 'o/r': next }, ['o/r'], 't2')), ['o/r']);
});

test('a large group is split by path into shards of at most BUCKET_DOCS, deterministically', async () => {
  const files = {};
  for (let i = 0; i < CI.BUCKET_DOCS + 5; i++) files[`d/${i}.md`] = `word${i} common`;
  files['lib/a.js'] = 'common';
  const e = await pass(files, 'c1', { repo: 'o/big', fetchCap: Infinity });
  assert.deepEqual(e.shards.map(s => s.path), ['state/content-index/o.big.prose.0.json', 'state/content-index/o.big.prose.1.json', 'state/content-index/o.big.code.0.json']);
  assert.equal(hits(e, 'word7').length, 1 + 10 + 100, 'a substring of a term: word7, word70 to 79, word700 to 799');
  assert.deepEqual(hits(e, 'word1004'), ['d/1004.md']);
  assert.equal(hits(e, 'common').length, CI.BUCKET_DOCS + 6, 'every shard answers');
  const again = await pass(files, 'c1', { repo: 'o/big', fetchCap: Infinity });
  assert.equal(JSON.stringify(again.shards), JSON.stringify(e.shards), 'the same input writes the same bytes');
});

test('postings split a group too, and a count one above what is needed holds', () => {
  assert.equal(CI.bucketsFor(10, 0), 1);
  assert.equal(CI.bucketsFor(10, CI.BUCKET_POSTINGS + 1), 2);
  assert.equal(CI.bucketsFor(CI.BUCKET_DOCS * 2 + 1, 0), 3);
  const entries = { 'a.md': { blob: 'x', terms: new Set(['a']) }, 'b.md': { blob: 'y', terms: new Set(['b']) } };
  assert.equal(CI.split('o/r', entries).length, 1);
  const had2 = ['state/content-index/o.r.prose.0.json', 'state/content-index/o.r.prose.1.json'];
  assert.equal(CI.split('o/r', entries, had2).length, 2, 'one above the need: kept, so a boundary does not reshuffle');
  const had3 = [...had2, 'state/content-index/o.r.prose.2.json'];
  assert.equal(CI.split('o/r', entries, had3).length, 1, 'two above: shrinks');
});

test('a shard round-trips its blobs and terms', () => {
  const s = CI.buildShard({ 'a.md': { blob: 'abc', terms: new Set(['x', 'y']) }, 'b.md': { blob: 'def', terms: new Set(['y']) } });
  const back = CI.readShard(s);
  assert.equal(back['a.md'].blob, 'abc');
  assert.deepEqual([...back['b.md'].terms], ['y']);
});

test('skipped repos are not indexed and leave the manifest', async () => {
  for (const repo of Object.keys(CI.SKIP)) {
    assert.equal(await CI.crawlRepo(repo, 'c1', { makeGH: fakeRepo({ 'a.md': 'x' }).makeGH, read: store(null) }), null);
  }
  const man = CI.buildManifest({ repos: { 'mehrlander/fn-data': { sha: 's', docs: 1, pending: 0, shards: [] } } }, {}, ['mehrlander/fn-data'], 't');
  assert.deepEqual(man.repos, {});
});

test('a documents-index entry still names the tip, and no tip is no pass', async () => {
  const e = await CI.crawlRepo('o/r', { sha: 'c9' }, { makeGH: fakeRepo({ 'a.md': 'x' }).makeGH, read: store(null) });
  assert.equal(e.sha, 'c9');
  assert.equal(await CI.crawlRepo('o/r', '', { makeGH: fakeRepo({}).makeGH, read: store(null) }), null);
});

test('the manifest names shards by path, counts kinds, and carries no terms', async () => {
  const e = await pass({ 'a.md': 'alpha', 'b.json': '{"k":1}' });
  const man = CI.buildManifest(null, { 'o/r': e }, ['o/r'], 't');
  assert.deepEqual(man.repos['o/r'], { sha: 'c1', rules: CI.RULES, read: CI.READ, docs: 2, pending: 0, kinds: { md: 1, json: 1 },
    shards: ['state/content-index/o.r.prose.0.json', 'state/content-index/o.r.data.0.json'] });
});

test('the coverage statement says the kinds, the branch, the caps, every exclusion and when it was built', async () => {
  const e = await pass({ 'a.md': 'alpha', 'b.json': '{"k":1}', 'c.py': 'x = 1' });
  const man = CI.buildManifest(null, { 'o/r': e }, ['o/r'], '2026-12-15T22:05:33.120Z');
  const c = man.coverage, s = c.statement;
  for (const d of Object.values(CI.KINDS)) assert.ok(s.includes(d.label), d.label);
  assert.match(s, /default branch only/);
  assert.match(s, /CSV, JSON and data-bundle scripts \(data\.js, \*-data\.js\) over 32 KB and other files over 1 MB \(Markdown and inquiry records have no size cap\)/);
  assert.equal(CI.SIZE_CAP, 1024 * 1024); assert.equal(CI.DATA_CAP, 32 * 1024);
  for (const [, what] of CI.EXCLUDE_ALL) assert.ok(s.includes(what), what);
  for (const rows of Object.values(CI.EXCLUDE)) for (const [pre, what] of rows) assert.ok(s.includes(pre) && s.includes(what), pre);
  for (const r of Object.keys(CI.SKIP)) assert.ok(s.includes(r.split('/')[1]), r);
  assert.match(s, /3 files in 1 repo\. Built 2026-12-15 22:05 UTC\.$/);
  assert.ok(!/—/.test(s), 'no em dash');
  assert.equal(c.branches, 'default'); assert.equal(c.rules, CI.RULES);
  assert.deepEqual(c.caps, { data: CI.DATA_CAP, other: CI.SIZE_CAP, md: null });
  assert.deepEqual(c.byKind, { md: 1, py: 1, json: 1 });
  assert.equal(c.files, 3); assert.equal(c.builtAt, '2026-12-15T22:05:33.120Z');
  assert.equal(c.kinds.csv, 'CSV');
  assert.deepEqual(c.excludeRepo['mehrlander/wa-bills'], [{ prefix: 'bills/texts/', what: 'bill texts' }]);
});

test('shardsFor reads only the groups a kind filter needs, and always a pre-group shard', () => {
  const e = { shards: ['state/content-index/o.r.prose.0.json', 'state/content-index/o.r.code.0.json', 'state/content-index/o.r.data.0.json', 'state/content-index/o.r.0.json'] };
  assert.deepEqual(CI.shardsFor(e), e.shards);
  assert.deepEqual(CI.shardsFor(e, ['md']), ['state/content-index/o.r.prose.0.json', 'state/content-index/o.r.0.json']);
  assert.deepEqual(CI.shardsFor(e, ['js', 'csv']), ['state/content-index/o.r.code.0.json', 'state/content-index/o.r.data.0.json', 'state/content-index/o.r.0.json']);
  assert.equal(CI.groupOfShard('state/content-index/me.web-tools.code.3.json'), 'code');
});

test('a shard the manifest stops naming is an orphan, and only shard files are', async () => {
  const big = {};
  for (let i = 0; i < 2 * CI.BUCKET_DOCS + 5; i++) big[`d/${i}.md`] = `w${i}`;
  const two = await pass(big, 'c1', { repo: 'o/big', fetchCap: Infinity });
  const other = await pass({ 'a.md': 'x' });
  const man = CI.buildManifest(null, { 'o/big': two, 'o/r': other }, ['o/big', 'o/r'], 't');
  const one = await pass({ 'd/1.md': 'w1' }, 'c2', { repo: 'o/big', prev: man.repos['o/big'], from: two });
  const next = CI.buildManifest(man, { 'o/big': one }, ['o/big', 'o/r'], 't2');
  const listed = [...two.shards, ...other.shards].map(s => s.path).concat(['state/content-index/README.md', 'state/other.json']);
  assert.deepEqual(CI.orphanShards(man, listed), [], 'every file is named before the repo shrinks');
  assert.deepEqual(CI.orphanShards(next, listed), ['state/content-index/o.big.prose.1.json', 'state/content-index/o.big.prose.2.json'],
    'the shards a smaller repo stopped writing');
  const left = CI.buildManifest(next, {}, ['o/big'], 't3');
  assert.deepEqual(CI.orphanShards(left, listed), ['state/content-index/o.big.prose.1.json', 'state/content-index/o.big.prose.2.json', 'state/content-index/o.r.prose.0.json'],
    'and the shards of a repo that left the index');
});

test('a manifest that names no repo prunes nothing', () => {
  const listed = ['state/content-index/o.r.prose.0.json'];
  assert.deepEqual(CI.orphanShards(null, listed), []);
  assert.deepEqual(CI.orphanShards({ repos: {} }, listed), []);
});

test('the crawl gates on the activity tip and deletes orphans after it writes the manifest', async () => {
  const src = readFileSync(path.join(root, 'node/activity-crawl.mjs'), 'utf8'), did = [];
  const env = {
    CI: { ...CI, crawlRepo: async (repo, tip) => { did.push('crawl ' + tip); return { sha: tip, docs: 0, pending: 0, shards: [] }; } },
    reg: {
      get: async () => { throw Object.assign(new Error('Not Found'), { status: 404 }); },
      ls: async () => [{ type: 'file', path: CI.SHARD_DIR + '/o.r.old.0.json' }],
      save: async (p) => { did.push('save ' + p); }, del: async (p) => { did.push('delete ' + p); },
    },
    GH: {}, CrawlRuns: { push: () => [] }, console: { log() {}, warn() {} }, makeRepoGH: null, wantAll: false, dryRun: false, VIA: '',
  };
  const crawlContent = new Function(...Object.keys(env), lift(src, 'crawlContent') + 'return crawlContent;')(...Object.values(env));
  await crawlContent(['o/r'], { repos: { 'o/r': { recentCommits: [{ sha: 'tip1' }] } } });
  assert.deepEqual(did, ['crawl tip1', 'save ' + CI.MANIFEST, 'delete ' + CI.SHARD_DIR + '/o.r.old.0.json']);
  assert.match(src, /crawlContent\(targets, next\)/, 'handed the activity document, whose tips gate the pass');
});
