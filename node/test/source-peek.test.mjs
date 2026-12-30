// lib/kits/source-peek.js — the source peek behind an exact-file GitHub jump-over.
//
// The module splits cleanly: a render half that decides what a peek SHOWS for a
// given path and text (pure, and all of it asserted here) and a DOM half that
// positions a card (not asserted here; the headless shot in
// node/render/scenarios/map-showing-peek.mjs is what covers that). Plain-realm:
// the file only assigns onto window, and its self-install is guarded on
// `document`, which does not exist here.
//
// The cases that carry real risk are the ones where a peek could mislead: a
// truncated excerpt that does not say it is truncated, and an address built with
// a ref the caller did not name. Each has a test; the card's own are in
// source-peek-card.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const window = loadKit('source-peek', { window: loadKit('csv') });   // a table excerpt splits its cells with csv
const SP = window.SourcePeek;

test('a seeder can state the rendition the extension would not', () => {
  // The stage converts markup to markdown and opens the result RAW, because a
  // conversion is a payload to copy rather than a document to read. Without
  // this the card would render what the reader is about to see as source.
  const md = '# Head\n\n- [one](https://x/y)\n';
  assert.equal(SP.body('x-markdown.md', md).kind, 'markdown',
    'the extension still decides when nothing overrides it');
  assert.equal(SP.body('x-markdown.md', md, 'source').kind, 'source');
  assert.match(SP.body('x-markdown.md', md, 'source').text, /^# Head/,
    'and source is the text as written, with no frontmatter fencing');
});

test('the rendition is chosen by extension, and code is the default', () => {
  assert.equal(SP.kindOf('docs/CONVENTIONS.md'), 'markdown');
  assert.equal(SP.kindOf('README.markdown'), 'markdown');
  assert.equal(SP.kindOf('docs/routes.json'), 'json');
  assert.equal(SP.kindOf('lib/gh-api.js'), 'source');
  assert.equal(SP.kindOf('pages/toss-render.html'), 'source');
  // Case and a dotted path must not change the answer, and a file with no
  // extension is code rather than an error.
  assert.equal(SP.kindOf('docs/NOTES.MD'), 'markdown');
  assert.equal(SP.kindOf('.claude/settings.json'), 'json');
  assert.equal(SP.kindOf('scripts/Makefile'), 'source');
});

test('an excerpt reports what it left behind', () => {
  const text = Array.from({ length: 50 }, (_, i) => 'line ' + (i + 1)).join('\n');
  const ex = SP.excerpt(text, 5);
  assert.equal(ex.text, 'line 1\nline 2\nline 3\nline 4\nline 5');
  assert.equal(ex.shown, 5);
  assert.equal(ex.total, 50);
  assert.equal(ex.truncated, true);
});

test('a file shorter than the window is not reported as truncated', () => {
  const ex = SP.excerpt('one\ntwo', 20);
  assert.equal(ex.truncated, false);
  assert.equal(ex.total, 2);
});

test('trailing blank lines do not inflate the count', () => {
  // A file ending in a newline would otherwise read as one line longer than it
  // is, which is the sort of quiet wrongness a footer should never carry.
  assert.equal(SP.excerpt('a\nb\n').total, 2);
  assert.equal(SP.excerpt('a\nb\n\n\n').total, 2);
  assert.deepEqual([SP.excerpt('a\r\nb\r\n').total, SP.excerpt('a\r\nb\r\n').text], [2, 'a\nb']);
  assert.equal(SP.excerpt('').total, 0);
});

test('JSON is pretty-printed', () => {
  const raw = '{"routes":[1,2,3],"hub":"me/web-tools"}';
  assert.match(SP.jsonText(raw), /^\{\n {2}"routes"/);
});

test('unparseable JSON is left alone', () => {
  const broken = '{ "a": 1,,, }';
  assert.equal(SP.jsonText(broken), broken);   // shown as written, not mangled
});

test('a long file peeks; only the reformat is skipped when it is huge', () => {
  // The first draft refused to peek above 64 KB, which was backwards: a short
  // excerpt is most useful for a file too long to open casually. A peek at an
  // 86 KB doc must render, and a JSON too large to reformat must still show its
  // head rather than an error.
  const big = '# Title\n' + 'prose line\n'.repeat(20000);
  const out = SP.body('docs/APP.md', big);
  assert.equal(out.kind, 'markdown');
  assert.equal(out.text.split('\n')[0], '# Title');
  assert.equal(out.text.split('\n').length, SP.LINES);

  const hugeJson = '{"a":[' + '1,'.repeat(400000) + '1]}';
  assert.ok(hugeJson.length > 512 * 1024);
  assert.equal(SP.jsonText(hugeJson), hugeJson);          // shown as written
  assert.equal(SP.body('big.json', hugeJson).kind, 'json'); // and still peeks
});

test('the body pulls the three decisions together', () => {
  const md = SP.body('docs/x.md', '# Title\n\nSome prose.');
  assert.equal(md.kind, 'markdown');
  assert.equal(md.truncated, false);

  const json = SP.body('docs/routes.json', '{"a":1,"b":2}');
  assert.equal(json.kind, 'json');
  assert.equal(json.text.split('\n')[0], '{');       // pretty-printed, not raw

  const long = SP.body('lib/big.js', Array.from({ length: 80 }, (_, i) => 'x' + i).join('\n'));
  assert.equal(long.kind, 'source');
  assert.equal(long.truncated, true);
  assert.equal(long.text.split('\n').length, SP.LINES);
});

test('markdown frontmatter comes back as fields, not as prose or fenced YAML', () => {
  // Every skill and every tracker task in this estate opens with frontmatter,
  // and marked renders a bare `---` block as a paragraph, so the peek used to
  // open on "id: … status: …" run together as though it were the document.
  // Fencing fixed that and clipped a skill's description one line per row, so
  // the peek now shows the fields as a header that wraps.
  const md = '---\nid: x-123\nstatus: backlog\n---\n# Title\n\nProse.';
  const out = SP.body('tracker/tasks/x.md', md);
  assert.deepEqual(out.fields, [{ key: 'id', value: 'x-123' }, { key: 'status', value: 'backlog' }]);
  assert.match(out.text, /^# Title/, 'the excerpt starts at the document');
  assert.doesNotMatch(out.text, /```/);
  assert.deepEqual(SP.body('docs/x.md', '# Title').fields, [], 'no frontmatter, no fields');
  assert.deepEqual(SP.body('lib/x.js', 'const a = 1;').fields, [], 'and only markdown has any');
});

test('frontmatter with nothing to read shallowly stays fenced', () => {
  // A list at the top level yields no fields, so the fence is the fallback.
  const out = SP.body('docs/x.md', '---\n- a\n- b\n---\n# Title');
  assert.deepEqual(out.fields, []);
  assert.equal(out.text.split('\n').slice(0, 4).join('\n'), '```\n- a\n- b\n```');
});

test('metaHtml escapes its fields and clamps only when asked', () => {
  const long = 'x'.repeat(300);
  const fields = [{ key: 'name', value: '<b>tag</b>' }, { key: 'description', value: long }];
  const plain = SP.metaHtml(fields);
  assert.match(plain, /&lt;b&gt;tag&lt;\/b&gt;/, 'a value is text, never markup');
  assert.doesNotMatch(plain, /line-clamp/, 'the peek shows a description whole');
  assert.match(SP.metaHtml(fields, { clamp: 220 }), /line-clamp-4/, 'the file review clamps a long one');
  assert.equal(SP.metaHtml([]), SP.metaHtml(), 'no fields is an empty list, not a throw');
});

test('only leading frontmatter is fenced', () => {
  // A `---` rule in the middle of a document is a horizontal rule, not metadata.
  const md = '# Title\n\n---\n\nmore';
  assert.equal(SP.fenceFrontmatter(md), md);
  // …and a file that is nothing but frontmatter still fences cleanly.
  assert.equal(SP.fenceFrontmatter('---\na: 1\n---\n'), '```\na: 1\n```\n');
});

test('splitFrontmatter reads the fields a reader can show as metadata', () => {
  // A block scalar folds into one string: this is a skill file's shape, and the
  // description is the field a header exists to show.
  const doc = [
    '---', 'name: markers', 'description: >-', '  Operate the status system:',
    '  mark a claim Frozen.', 'status: living', '---', '', '# markers', '', 'Body.',
  ].join('\n');
  const r = SP.splitFrontmatter(doc);
  assert.deepEqual(r.fields, [
    { key: 'name', value: 'markers' },
    { key: 'description', value: 'Operate the status system: mark a claim Frozen.' },
    { key: 'status', value: 'living' },
  ]);
  assert.equal(r.body, '\n# markers\n\nBody.');
  assert.match(r.raw, /^name: markers/);
});

test('splitFrontmatter hands a document without frontmatter straight back', () => {
  // The caller branches on one thing, so no frontmatter is empty fields and the
  // whole text as body. A mid-document rule is a horizontal rule, not metadata.
  const md = '# Title\n\n---\n\nmore';
  const r = SP.splitFrontmatter(md);
  assert.deepEqual(r.fields, []);
  assert.equal(r.raw, '');
  assert.equal(r.body, md);
});

test('splitFrontmatter names a nested mapping rather than parsing it', () => {
  // The shallow read is deliberate: report the keys, do not pretend to be YAML.
  const r = SP.splitFrontmatter('---\nallowed-tools:\n  Read: yes\n  Write: no\n---\nx');
  assert.deepEqual(r.fields, [{ key: 'allowed-tools', value: 'Read, Write' }]);
});

test('an address omits a ref it was not given', () => {
  // '' means "the repo's default branch", which the contents API resolves. A
  // peek must not guess 'main' there: RepoAddress.parse would then report a ref
  // the caller never named.
  assert.equal(SP.addr('me/web-tools', '', 'docs/x.md'), 'me/web-tools:docs/x.md');
  assert.equal(SP.addr('me/web-tools', 'main', 'docs/x.md'), 'me/web-tools@main:docs/x.md');
  assert.equal(SP.addr('me/web-tools', 'claude/a-b', 'lib/x.js'), 'me/web-tools@claude/a-b:lib/x.js');
  assert.equal(SP.addr('', 'main', 'docs/x.md'), '');
  assert.equal(SP.addr('me/web-tools', 'main', ''), '');
});

test('every address a peek builds parses back to its parts', () => {
  // The round trip is the contract between the call sites and the reader: they
  // build with addr(), the card splits with RepoAddress.parse().
  for (const [repo, ref, p] of [['me/web-tools', 'main', 'docs/routes.json'],
                                ['me/web-tools', '', 'a/b/c.md'],
                                ['me/repo-x', 'claude/feat/x', 'pages/p.html']]) {
    const parsed = window.RepoAddress.parse(SP.addr(repo, ref, p));
    assert.deepEqual(parsed, { repo, ref, path: p });
  }
});

test('a seeded address is served from the cache, not refetched', async () => {
  // The Map view holds its two manifests already; seeding is what keeps a peek
  // at the file a view projects from being a second round trip.
  const addr = SP.addr('me/web-tools', 'main', 'docs/routes.json');
  assert.equal(SP.cached(addr), null);
  SP.seed(addr, '{"routes":[]}');
  assert.equal(SP.cached(addr), '{"routes":[]}');
  // own way: a client that must never be made
  window.GH = class { constructor() { throw new Error('a read of GitHub'); } };
  assert.equal((await SP.read(addr)).text, '{"routes":[]}');
});

test('seeding ignores a non-string, so a failed load cannot poison the cache', () => {
  const addr = SP.addr('me/web-tools', 'main', 'docs/none.json');
  SP.seed(addr, undefined);
  SP.seed(addr, null);
  assert.equal(SP.cached(addr), null);
});

test('the head links the file it is displaying, at the ref it names', () => {
  // Derived from the ADDRESS, never read off the trigger's href: the head says
  // repo@ref and the mark has to open that commit, or a card names one thing
  // and opens another.
  assert.equal(SP.blobUrl({ repo: 'me/web-tools', ref: 'main', path: 'docs/APP.md' }),
               'https://github.com/me/web-tools/blob/main/docs/APP.md');
  // A slashed branch keeps its slashes: GitHub reads /blob/claude/feat-x/…,
  // not the %2F a whole-string encode would give.
  assert.equal(SP.blobUrl({ repo: 'me/web-tools', ref: 'claude/feat-x', path: 'a b/c.md' }),
               'https://github.com/me/web-tools/blob/claude/feat-x/a%20b/c.md');
  // An address with no ref reads HEAD, the same fall-through to the default
  // branch the contents API gives the fetch behind the card.
  assert.equal(SP.blobUrl({ repo: 'me/web-tools', ref: '', path: 'README.md' }),
               'https://github.com/me/web-tools/blob/HEAD/README.md');
});

test('a key that is not an address gets no mark rather than a guessed one', () => {
  // The stage seeds peeks keyed by a pasted file's own name, which names no
  // repo. A link built from that would point at a repository nobody named.
  assert.equal(SP.blobUrl({ repo: '', ref: '', path: 'pasted.md' }), '');
  assert.equal(SP.blobUrl(null), '');
  const head = SP.frame('pasted.md', '<pre></pre>');
  assert.ok(!head.includes('<a '), 'no anchor in a head with no repo behind it');
  assert.match(head, /pasted\.md/, 'the key still reads as the path');
});

test('the head carries exactly one mark, pointing at the address it shows', () => {
  const head = SP.frame('me/web-tools@main:docs/CONVERSATION.md', '<pre></pre>');
  const anchors = head.match(/<a /g) || [];
  assert.equal(anchors.length, 1, 'one door out of the card, not two');
  assert.match(head, /href="https:\/\/github\.com\/me\/web-tools\/blob\/main\/docs\/CONVERSATION\.md"/);
  assert.match(head, /target="_blank"/);
  assert.match(head, /rel="noopener"/);
  assert.match(head, /ph-github-logo/);
});

// A CSV or TSV peeks as a table, the way GitHub draws one: its header and first
// rows, split by kits/csv.js, so a quoted comma stays inside its cell.
test('a CSV or TSV peeks as a table of its first rows', () => {
  assert.equal(SP.kindOf('docs/writers.csv'), 'table');
  assert.equal(SP.kindOf('data/rows.TSV'), 'table');
  const b = SP.body('docs/x.csv', 'id,gloss\na,"one, two"\nb,three\n');
  assert.equal(b.kind, 'table');
  assert.deepEqual(b.rows, [['id', 'gloss'], ['a', 'one, two'], ['b', 'three']]);
  assert.deepEqual(SP.body('x.tsv', 'a\tb\n1\t2').rows, [['a', 'b'], ['1', '2']]);
  const html = SP.tableHtml(b.rows);
  assert.match(html, /<th[^>]*>gloss<\/th>/);
  assert.match(html, /<td[^>]*>one, two<\/td>/);
  assert.ok(SP.body('x.csv', Array.from({ length: 60 }, (_, i) => 'r' + i).join('\n')).truncated, 'a long table is an excerpt');
});

// The grid's columns follow the viewer's rule: the title as written and
// escaped, a field unique per column, colN for a blank or repeated header.
test('a table peek builds the grid the viewer builds: unique fields, escaped titles', () => {
  const { columns, data } = SP.gridOf([['id', '', 'id', '<b>'], ['a', 'b', 'c', 'd']]);
  assert.deepEqual(columns.map(c => c.field), ['id', 'col2', 'col3', '<b>']);
  assert.equal(columns[3].title, '&lt;b&gt;');
  assert.deepEqual(data, [{ id: 'a', col2: 'b', col3: 'c', '<b>': 'd' }]);
  assert.deepEqual(SP.cellsOf('x.csv', 'a,"b,c"\r\n1,2\n'), [['a', 'b,c'], ['1', '2']]);
});

// A table peek's size goes in the header line as rows and columns; under the
// header, a pill per column scrolls the grid to it.
test('a table peek names its size in the header and gives each column a pill', () => {
  assert.equal(SP.sizeText(17, 6), '17r · 6c');
  assert.equal(SP.sizeText(1200, 3), '1,200r · 3c');
  assert.match(SP.frame('o/r@main:a.csv', '', '17r · 6c'), /data-peek-size[^>]*>17r · 6c</);
  assert.doesNotMatch(SP.frame('o/r@main:a.md', ''), /data-peek-size/);
  const { columns } = SP.gridOf([['id', 'a "b"'], ['1', '2']]);
  const html = SP.colsHtml(columns);
  assert.match(html, /data-peek-col="id"/);
  assert.match(html, /data-peek-col="a &quot;b&quot;"/);
});

test('a line break inside quotes stays in its cell, and a byte order mark is no part of the first header', () => {
  assert.deepEqual(SP.cellsOf('x.csv', '\uFEFFid,note\na,"one\ntwo"\nb,"say ""hi"""\n'), [['id', 'note'], ['a', 'one\ntwo'], ['b', 'say "hi"']]);
});

// An image is seeded as a URL with kind 'image' and drawn whole inside the
// card, fitted rather than cropped to the card's height.
test('an image seeded by URL peeks as the picture, fitted and escaped', async () => {
  SP.seed('shot.png', 'blob:x/1', 'image');
  assert.equal(SP.cached('shot.png'), 'blob:x/1', 'a seeded picture paints without a Loading pass');
  assert.equal((await SP.read('shot.png')).kind, 'image');
  const html = SP.imageHtml('blob:x/"1');
  assert.match(html, /<img src="blob:x\/&quot;1"/);
  assert.match(html, /max-w-full max-h-\[24rem\]/);
});

test('an inquiry kept as data peeks as its goal and next step, under its old Markdown address too', async () => {
  const held = window.GH;
  loadKit('inquiry-records', { window });
  window.GH = fakeGH({ files: { 'inquiries/tiles-ab12cd.json': { id: 'tiles-ab12cd', title: 'Which tiles', status: 'open', goal: 'one tile.',
    log: [{ date: '2026-12-01', text: 'Opened.', next: 'the owner picks.' }] } } }).GH;
  try {
    const got = await SP.read(SP.addr('me/registry', 'main', 'inquiries/tiles-ab12cd.md'));
    assert.equal(got.kind, 'markdown');
    assert.equal(got.text, '# Which tiles\n\nStatus: open\n\nGoal: one tile.\n\nNext: the owner picks.');
  } finally { window.GH = held; }
});
