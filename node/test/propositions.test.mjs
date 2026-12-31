// The proposition store (inquiry matters-gz4meg): one numbered record per
// proposed documentation change, in place of a matter and its doc holds.
// skills/documentation/propositions.py states the format, kits/propositions.js
// reads it, convert-propositions.py makes it from the old records, and
// doc-hold.py works on it by the same commands. Fixtures and throwaway git
// stores only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { makeWindow } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';
import { py } from './python.mjs';
import { gitWith, scratch, scratchRepo } from './scratch-git.mjs';

const at = (...p) => join(repoRoot, ...p);
const HOLD = at('skills/documentation/doc-hold.py'), CONVERT = at('skills/documentation/convert-propositions.py');
const ENV = { ...process.env, DOC_DRAFTS_LOCAL: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...a], { env: ENV, encoding: 'utf8' });
const put = (root, files) => { for (const [p, body] of Object.entries(files)) {
  mkdirSync(join(root, dirname(p)), { recursive: true }); writeFileSync(join(root, p), typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\n'); } };
const read = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const J = (x) => JSON.parse(JSON.stringify(x));

const T0 = '2026-12-20T00:00:00+00:00';
const RUN = { verdict: 'pass', report: 'VERDICT: PASS', trips: [], clear: [], candidates: [], preexisting: [], at: T0 };
const hold = (session, slug, file, extra = {}) => ({ schema: 'doc-release/1', id: `${session}-${slug}`, status: 'held', created: T0, updated: T0,
  session, slug, summary: 'S', file: 'acme/widget:' + file, base: 'main', review: { runs: [RUN] }, ...extra });
const matter = (id, created, releases, extra = {}) => ({ schema: 'matter/1', id, title: id, why: 'Because of ' + id + '.', status: 'open', created,
  updated: created, releases, sessions: ['aaaa1111'], ...extra });
const GUIDE = '# Guide\n\nAlpha line here.\n\nBeta line here.\n\nGamma line here.\n\nDelta line here.\n';
const ed = (w, extra = {}) => ({ from: w + ' line here.', to: w + ' line, plainly.', why: 'Plainer.', ...extra });

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.gh = { load: async () => {} };
for (const k of ['lib/kits/repo-address.js', 'lib/kits/kept-files.js', 'lib/kits/matters.js', 'lib/kits/doc-releases.js', 'lib/kits/propositions.js', 'lib/kits/call-answer.js'])
  new window.Function('window', readFileSync(at(k), 'utf8'))(window);
const P = window.Propositions;

const { status: S1, ...DOC } = (({ schema, id, ...d }) => d)(hold('aaaa1111', 'g', 'docs/guide.md', { edits: [ed('Alpha')] }));
const GOOD = { schema: 'proposition/1', n: 41, title: 'Plain guide', why: 'The guide is vague.', pairs: ['prescriptive-correct', 'descriptive-new'],
  status: 'open', created: T0, updated: T0, sessions: ['aaaa1111'], documents: [{ ...DOC, status: 'held', draft: 2, was: ['aaaa1111-old'] }],
  needs: [{ proposition: 3 }, { pull: 'acme/widget#7' }], was: { matters: ['m-one'], holds: ['aaaa1111-g'] } };
const shut = { at: T0, decision: 'released', note: '' };

const pyErrors = (objs) => JSON.parse(execFileSync('python3', ['-B', '-c', `
import importlib.util, json, sys
s = importlib.util.spec_from_file_location("dh", sys.argv[1]); d = importlib.util.module_from_spec(s); s.loader.exec_module(d)
print(json.dumps([d.PR.errors(o, d.MT.errors, d.check) for o in json.load(sys.stdin)]))`, HOLD], { input: JSON.stringify(objs), encoding: 'utf8' }));

test('propositions.py and the kit accept a valid record and refuse each fault with the same words', () => {
  const bad = [
    ['n', { ...GOOD, n: '41' }, /n is a whole number/],
    ['animal_name', { ...GOOD, animal_name: 'Leopard!' }, /animal_name is a lowercase/],
    ['a two-line summary', { ...GOOD, summary: 'one\ntwo' }, /summary is one line/],
    ['a pair not of the six', { ...GOOD, pairs: ['descriptive-correction'] }, /pairs is a list from/],
    ['no pairs list', { ...GOOD, pairs: undefined }, /pairs is a list from/],
    ['no documents list', { ...GOOD, documents: null }, /documents is a list/],
    ['a two-line why', { ...GOOD, why: 'one\ntwo' }, /why is one sentence/],
    ['a need on itself', { ...GOOD, needs: [{ proposition: 41 }] }, /needs is a list/],
    ['was', { ...GOOD, was: { calls: [] } }, /was is/],
    ['no draft', { ...GOOD, documents: [{ ...GOOD.documents[0], draft: undefined }] }, /draft is a whole number/],
    ['a document closed without why', { ...GOOD, documents: [{ ...GOOD.documents[0], status: 'closed' }] }, /documents\[1\]\.closed/],
    ['a document with an id', { ...GOOD, documents: [{ ...GOOD.documents[0], id: 'x' }] }, /carries no id/],
    ['released while held', { ...GOOD, status: 'released', closed: shut }, /status is open while a document is held/],
    ['open with nothing held', { ...GOOD, documents: [{ ...GOOD.documents[0], status: 'released', closed: shut }] }, /status is open while/],
    ['dropped without when', { ...GOOD, documents: [], status: 'dropped' }, /closed is there once the proposition/],
  ];
  const fine = [GOOD, { ...GOOD, documents: [] }, { ...GOOD, documents: [{ ...GOOD.documents[0], status: 'released', closed: shut }], status: 'released', closed: shut }];
  const objs = J([...fine, ...bad.map(([, o]) => o)]), py = pyErrors(objs);
  objs.forEach((o, i) => assert.deepEqual(J(P.check(o)), py[i], 'the two checks agree on ' + (bad[i - fine.length]?.[0] || 'a valid record')));
  fine.forEach((_, i) => assert.deepEqual(py[i], []));
  bad.forEach(([name, , rx], i) => assert.match(py[i + fine.length].join('; '), rx, name));
  assert.match(pyErrors([{ ...GOOD, documents: [{ ...GOOD.documents[0], edits: [{ from: 'x', to: 'x' }] }] }])[0].join(), /changes nothing/, 'and Python checks the wording');
  assert.match(pyErrors([{ ...GOOD, documents: [{ ...GOOD.documents[0], edits: 5 }] }])[0].join(), /documents\[1\]\.edits is a list of edits/);
  for (const [i, errs] of pyErrors([[5], 5, { proposition: 2 }].map((needs) => ({ ...GOOD, needs }))).entries()) assert.match(errs.join(), /needs is a list/, 'needs ' + i);
});

// The old store the converter and the commands start from. guide is split
// between two matters and its edit 3 is under both; its edit 1 needs edit 2.
const oldStore = () => ({
  '.web-tools.json': { 'doc-holds': 'doc-holds' },
  'doc-holds/aaaa1111-guide.json': hold('aaaa1111', 'guide', 'docs/guide.md', { edits: [ed('Alpha', { needs: [{ edit: 2 }] }), ed('Beta'), ed('Gamma')],
    review: { runs: [{ ...RUN, edits: [{ lines: [3, 3], edit: 1 }, { lines: [5, 5], edit: 2 }, { lines: [7, 7], edit: 3 }] }] } }),
  'doc-holds/aaaa1111-guide.decisions.jsonl': JSON.stringify({ answer: '1 confirmed, 1 open', at: T0, by: 'owner', file: 'acme/widget:docs/guide.md', patch: 'P',
    decisions: [{ edit: 1, decision: 'open' }, { edit: 2, decision: 'confirmed' }, { edit: 3, decision: 'open' }] }) + '\n',
  'doc-holds/bbbb2222-new.json': hold('bbbb2222', 'new', 'docs/new.md', { new: true, content: '# New\n' }),
  'doc-holds/cccc3333-done.json': hold('cccc3333', 'done', 'docs/guide.md', { edits: [ed('Alpha')], status: 'released', closed: shut }),
  'matters/m-two-bbbbbb.json': matter('m-two-bbbbbb', '2026-12-19T00:00:00+00:00', [{ id: 'aaaa1111-guide', edits: [2, 3] }], { needs: ['m-one-aaaaaa', 'm-old-cccccc'] }),
  'matters/m-one-aaaaaa.json': matter('m-one-aaaaaa', '2026-12-18T00:00:00+00:00',
    [{ id: 'cccc3333-done', edits: [1] }, { id: 'aaaa1111-guide', edits: [1, 3] }, { id: 'bbbb2222-new' }], { drafted: true, links: { inquiry: 'x-1' } }),
  'matters/m-filed-dddddd.json': matter('m-filed-dddddd', '2026-12-20T00:00:00+00:00', [], { condition: 'c', spot: ['s'], placements: [{ place: 'p', taken: true, why: 'w' }] }),
  'matters/m-old-cccccc.json': matter('m-old-cccccc', '2026-12-01T00:00:00+00:00', [{ id: 'cccc3333-done' }], { status: 'released' }),
  'pairs.csv': 'id,title,pairs,primary\nm-one-aaaaaa,x,descriptive-new;prescriptive-correction,prescriptive-correction\n',
  'shared.json': { 'aaaa1111-guide 3': ['m-two-bbbbbb', 'It is about that.'] },
});
const convert = (root, ...a) => spawnSync('python3', ['-B', CONVERT, root, '--pairs', join(root, 'pairs.csv'), ...a], { encoding: 'utf8' });

test('the converter: a dry run writes nothing, a shared edit needs the table, and every record and edit is accounted for once', () => {
  const root = mkdtempSync(join(tmpdir(), 'props-'));
  try {
    put(root, oldStore());
    let r = convert(root, '--write');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /aaaa1111-guide edit 3 is under m-one-aaaaaa, m-two-bbbbbb, and the table names none/);
    const table = ['--shared', join(root, 'shared.json')];
    r = convert(root, ...table);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /aaaa1111-guide edit 3 goes to proposition 2 \(m-two-bbbbbb\), not m-one-aaaaaa\. It is about that\./);
    assert.match(r.stdout, /matters 3; holds 2; edits before 4; edits after 4; propositions 3; documents 3; without wording 1; holds split 1/);
    assert.ok(!existsSync(join(root, 'propositions')), 'a dry run writes nothing');

    assert.equal(convert(root, ...table, '--write').status, 0);
    const [p1, p2, p3] = [1, 2, 3].map((n) => read(root, `propositions/${n}.json`));
    assert.deepEqual(pyErrors([p1, p2, p3]), [[], [], []]);
    assert.deepEqual([p1.title, p2.title, p3.title], ['m-one-aaaaaa', 'm-two-bbbbbb', 'm-filed-dddddd'], 'numbered in the order they were opened');
    assert.deepEqual(p1.pairs, ['prescriptive-correct', 'descriptive-new'], 'the main one first, correction as correct');
    assert.deepEqual([p1.drafted, p1.links, p1.was], [true, { inquiry: 'x-1' }, { matters: ['m-one-aaaaaa'], holds: ['cccc3333-done', 'aaaa1111-guide', 'bbbb2222-new'] }]);
    assert.deepEqual(p1.documents.map((d) => [d.file, d.edits?.map((e) => e.from[0]), d.content]), [['acme/widget:docs/guide.md', ['A'], undefined], ['acme/widget:docs/new.md', undefined, '# New\n']]);
    assert.deepEqual(p2.documents[0].edits.map((e) => e.from[0]), ['B', 'G']);
    assert.deepEqual(p1.needs, [{ proposition: 2 }], 'an edit that needed one now in 2');
    assert.equal(p1.documents[0].edits[0].needs, undefined);
    assert.deepEqual(p2.needs, [{ proposition: 1 }], 'an open need kept, a released one dropped');
    assert.deepEqual(p2.documents[0].review.runs[0].edits, [{ lines: [3, 3] }, { lines: [5, 5], edit: 1 }, { lines: [7, 7], edit: 2 }], 'the run is whole, its edits renumbered');
    assert.deepEqual([p3.documents, p3.condition], [[], 'c']);
    const line = JSON.parse(readFileSync(join(root, 'propositions/2.decisions.jsonl'), 'utf8'));
    assert.deepEqual([line.document, line.draft, line.patch, line.decisions], [1, 1, undefined, [{ edit: 1, decision: 'confirmed', document: 1 }, { edit: 2, decision: 'open', document: 1 }]]);
    assert.deepEqual(read(root, 'propositions/ids.json'), { 'm-one-aaaaaa': 1, 'm-two-bbbbbb': 2, 'm-filed-dddddd': 3, 'aaaa1111-guide': [1, 2], 'bbbb2222-new': 1 });
    assert.deepEqual([readdirSync(join(root, 'doc-holds')), readdirSync(join(root, 'matters'))], [['cccc3333-done.json'], ['m-old-cccccc.json']], 'closed records stay');

    r = convert(root, ...table);
    assert.match(r.stdout, /would write 0 file\(s\) and remove 0/, 'run again, there is nothing to do');
    // A hold an older script writes under a converted matter joins it.
    put(root, { 'doc-holds/eeee5555-late.json': hold('eeee5555', 'late', 'docs/b.md', { edits: [ed('Alpha')], matters: [{ id: 'm-two-bbbbbb', title: 't', covers: [{ edit: 1 }] }] }) });
    assert.equal(convert(root, ...table, '--write').status, 0);
    assert.deepEqual(read(root, 'propositions/2.json').documents.map((d) => d.file), ['acme/widget:docs/guide.md', 'acme/widget:docs/b.md']);
    assert.equal(read(root, 'propositions/ids.json')['eeee5555-late'], 2);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

const LIVE = privateDir('propositions');
test('every proposition in the sibling web-tools-private checkout is valid, and ids.json names ones that exist', { skip: !LIVE && privateSkip('propositions') }, () => {
  const ps = readdirSync(LIVE).filter((f) => /^\d+\.json$/.test(f)).map((f) => [f, read(LIVE, f)]);
  const errs = pyErrors(ps.map(([, p]) => p));
  ps.forEach(([f, p], i) => { assert.deepEqual(errs[i], [], f); assert.equal(p.n + '.json', f); });
  const ns = new Set(ps.map(([, p]) => p.n));
  for (const [old, v] of Object.entries(read(LIVE, 'ids.json'))) for (const n of [].concat(v)) assert.ok(ns.has(n), old + ' names ' + n);
});

// The store's files, by path, as they were and once converted.
const storeFiles = (root) => Object.fromEntries(['.web-tools.json', ...['doc-holds', 'matters', 'propositions'].flatMap((d) => existsSync(join(root, d)) ? readdirSync(join(root, d)).map((f) => d + '/' + f) : [])]
  .map((p) => [p, readFileSync(join(root, p), 'utf8')]));
const OLD = scratch('props-');
put(OLD, oldStore());
const BEFORE = storeFiles(OLD);
assert.equal(convert(OLD, '--shared', join(OLD, 'shared.json'), '--write').status, 0);
const CONVERTED = storeFiles(OLD);

// A converted store with a remote, and the repository its documents are in.
function sandbox(seed = CONVERTED) {
  const box = scratch('props-'), init = (name, files) => scratchRepo({ files, origin: true, at: join(box, 'acme', name) }).dir;
  const push = (w, m) => { git(w, 'add', '-A'); git(w, 'commit', '-qm', m); git(w, 'push', '-q', 'origin', 'main'); git(w, 'fetch', '-q', 'origin'); };
  const store = init('store', seed), repo = init('widget', { 'docs/guide.md': GUIDE, 'docs/b.md': '# B\n\nOne sentence of B.\n' });
  const S = ['--store', join(store, 'doc-holds')];
  let env = ENV;
  const run = (...a) => spawnSync('python3', ['-B', HOLD, ...a, ...S], { cwd: repo, env, encoding: 'utf8', input });
  let input = '';
  // Runs `f` with a git that first runs the shell lines `before` (gitWith), and
  // with this environment and standard input.
  const under = (before, f, more = {}, stdin = '') => { env = { ...ENV, PATH: before ? gitWith(before).PATH : process.env.PATH, ...more }; input = stdin;
    try { return f(); } finally { env = ENV; input = ''; } };
  const ok = (...a) => { const r = run(...a); assert.equal(r.status, 0, a.join(' ') + '\n' + r.stderr); return r.stdout; };
  const no = (rx, ...a) => { const r = run(...a); assert.equal(r.status, 1, a.join(' ') + '\n' + r.stdout); assert.match(r.stderr, rx); };
  const draft = (session, slug, file, text) => {
    const f = join(repo, file), out = join(box, slug + '.json'), rep = join(box, slug + '.txt');
    put(repo, { [file]: text });
    ok('draft', f, '--session', session, '--slug', slug, '--summary', 'S', '-o', out);
    const spans = ok('review', out, f, '--spans');
    writeFileSync(rep, 'VERDICT: PASS\n' + [...spans.matchAll(/^(\d+):/gm)].map((m) => `- ${m[1]}. pass: clear`).join('\n') + '\n');
    ok('review', out, f, rep);
    read(box, slug + '.json').edits?.forEach((_, i) => ok('why', out, String(i + 1), 'Said plainly.'));
    git(repo, 'checkout', '-q', '--', file);
    return out;
  };
  const show = (p) => { git(store, 'fetch', '-q', 'origin'); return git(store, 'show', 'origin/main:' + p); };
  const decide = (n, row) => { git(store, 'pull', '-q', '--rebase', 'origin', 'main');
    const f = join(store, `propositions/${n}.decisions.jsonl`); writeFileSync(f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + JSON.stringify(row) + '\n'); push(store, 'decision'); };
  return { box, store, repo, S, run, under, ok, no, draft, decide, show, prop: (n) => JSON.parse(show(`propositions/${n}.json`)), ids: () => JSON.parse(show('propositions/ids.json')),
    guide: () => readFileSync(join(repo, 'docs/guide.md'), 'utf8'), done: () => rmSync(box, { recursive: true, force: true }) };
}
const HERE = (s) => ['--repo-dir', s.repo];

test('old ids and numbers name the same records, and one that names several documents asks which', () => {
  const s = sandbox();
  try {
    assert.equal(s.ok('propositions'), s.ok('matters'), 'the list answers to both names');
    assert.match(s.ok('matters'), /^1 \[open drafted, 2 doc\(s\), 2 edit\(s\)\] m-one-aaaaaa/m);
    assert.match(s.ok('list', '--session', 'bbbb2222'), /^1-2: \[held\] acme\/widget:docs\/new\.md/);
    assert.match(s.ok('list', '--all'), /^cccc3333-done: \[released\]/m, 'a closed hold is read where it lies');
    s.no(/names 2 documents; name one:\n  1-1 \[held\].*guide\.md\n  1-2/, 'decisions', 'm-one-aaaaaa');
    s.no(/names 2 documents/, 'decisions', 'aaaa1111-guide');
    assert.match(s.ok('decisions', '2'), /1 confirmed, 1 open/);
    assert.match(s.ok('closure', '2-1', 'm-two-bbbbbb'), /matter 2: m-two-bbbbbb/);
    s.no(/proposition 3 holds no wording yet/, 'apply', '3', ...HERE(s));
    s.no(/no hold 9-1 on main/, 'apply', '9-1', ...HERE(s));
    s.no(/no hold 9-1 on main/, 'decisions', '9-1');
    assert.match(s.ok('decisions', '3'), /no decisions for 3/, 'a proposition with no wording has none');
    s.ok('apply', '2', ...HERE(s));
    assert.match(s.guide(), /Alpha line here[^]*Beta line, plainly[^]*Gamma line here/, 'the converted decision applies the edit it confirmed alone');
  } finally { s.done(); }
});

test('hold numbers a new proposition, an edit goes to one, and two share a document on different text', () => {
  const s = sandbox();
  try {
    const b = s.draft('dddd4444', 'b-plain', 'docs/b.md', '# B\n\nB says one thing.\n');
    s.no(/every held edit belongs to a proposition/, 'hold', b);
    s.no(/pairs: 'nice' is not a pair/, 'hold', b, '--new-matter', 'B', '--matter-why', 'w', '--pairs', 'nice');
    s.no(/would go under several propositions \(1, 2\)/, 'hold', b, '--matter', '1,m-two-bbbbbb');
    const out = s.ok('hold', b, '--new-matter', 'B is plain', '--matter-why', 'B wanders.', '--pairs', 'prescriptive-clarify');
    assert.match(out, /propositions\/4\.json\nProposition 4 \(open\): B is plain\nProps view: .*item=4-1\n/);
    const p = s.prop(4);
    assert.deepEqual([p.pairs, p.sessions, p.documents[0].draft, s.ids()['dddd4444-b-plain']], [['prescriptive-clarify'], ['dddd4444'], 1, 4]);
    assert.deepEqual(pyErrors([p]), [[]]);

    s.no(/2-1 \(edit 1 here, 1 there\) already holds acme\/widget:docs\/guide\.md text/, 'hold',
      s.draft('dddd4444', 'g-clash', 'docs/guide.md', GUIDE.replace('Beta line here.', 'Beta again.')), '--matter', '4');
    const own = GUIDE.replace('Delta line here.', 'Delta, plainly.');
    const g = s.draft('dddd4444', 'g-more', 'docs/guide.md', GUIDE.replace('# Guide', '# The guide'));
    assert.match(s.ok('hold', g, '--proposition', '4'), /4-2/, 'the flag by its present name');
    assert.deepEqual(s.prop(4).documents.map((d) => d.file), ['acme/widget:docs/b.md', 'acme/widget:docs/guide.md']);
    s.no(/proposition 4 already holds acme\/widget:docs\/guide\.md as 4-2; pass --replaces 4-2/, 'hold', s.draft('eeee5555', 'g-end', 'docs/guide.md', own), '--matter', '4');
  } finally { s.done(); }
});

test('a redraft keeps the number, and no approval or grant on the earlier draft reaches it', () => {
  const s = sandbox();
  try {
    const first = GUIDE.replace('Alpha line here.', 'Alpha, put plainly.'), second = GUIDE.replace('Alpha line here.', 'Alpha, put otherwise.');
    s.no(/has no decision to apply/, 'apply', '1-1', ...HERE(s));
    s.decide(1, { answer: '1 confirmed', at: T0, by: 'owner', file: 'f', document: 1, draft: 1, decisions: [{ document: 1, edit: 1, decision: 'confirmed' }] });
    s.decide(1, { answer: 'approved', at: T0, by: 'owner', decisions: [] });
    s.no(/has no decision to apply/, 'apply', '1-2', ...HERE(s));   // the line that names no document decides none
    const gid = s.ok('grant', '--to', 'claude:ffff0000', '--ids', '1', '--words', 'Release them.', '--said', 'chat').match(/Grant (g-\S+):/)[1];
    const g = JSON.parse(s.show(`propositions/grants/${gid}.json`));
    assert.deepEqual([g.holds, g.drafts], [['1-1', '1-2'], { '1-1': 1, '1-2': 1 }], 'a number lists each document it holds, by draft');
    s.ok('decide', '1-1', 'released', '--grant', gid, '--by', 'claude:ffff0000');
    s.ok('apply', '1-1', ...HERE(s)); git(s.repo, 'checkout', '-q', '--', '.');

    assert.match(s.ok('hold', s.draft('eeee5555', 'guide-2', 'docs/guide.md', first), '--replaces', '1-1'), /item=1-1/);
    let d = s.prop(1).documents[0];
    assert.deepEqual([s.prop(1).documents.length, d.draft, d.was, d.created, d.edits[0].to], [2, 2, ['aaaa1111-guide'], T0, 'Alpha, put plainly.']);
    s.no(/has no decision to apply/, 'apply', '1-1', ...HERE(s));
    s.no(/lists an earlier draft of 1-1, which now holds draft 2/, 'decide', '1-1', 'released', '--grant', gid, '--by', 'claude:ffff0000');
    s.no(/does not list 2-1/, 'decide', '2-1', 'released', '--grant', gid, '--by', 'claude:ffff0000');
    s.no(/is to claude:ffff0000, not claude:other/, 'decide', '1-2', 'released', '--grant', gid, '--by', 'claude:other');
    // A line forged onto the new draft under the old grant does not stand either.
    s.decide(1, { answer: 'x', decision: 'released', by: 'claude:ffff0000', grant: gid, at: T0, document: 1, draft: 2 });
    s.no(/does not stand: grant .* lists an earlier draft/, 'apply', '1-1', ...HERE(s));
    s.ok('grant', 'revoke', gid, '--by', 'owner');
    s.no(/was revoked/, 'decide', '1-2', 'released', '--grant', gid, '--by', 'claude:ffff0000');

    // The same session holding its draft again replaces its own.
    s.ok('hold', s.draft('eeee5555', 'guide-2', 'docs/guide.md', second));
    d = s.prop(1).documents[0];
    assert.deepEqual([d.draft, d.edits[0].to], [3, 'Alpha, put otherwise.']);
    assert.match(s.ok('apply', '1-1', ...HERE(s), '--owner-words', 'Yes, that.', '--said', 'chat'), /Doc-change-approved: "Yes, that\. \(chat\)"/);
    assert.match(s.guide(), /Alpha, put otherwise/);
  } finally { s.done(); }
});

test('close settles a proposition once no document is held; matter file, frame, assign and close work on numbers', () => {
  const s = sandbox();
  try {
    assert.doesNotMatch(s.ok('close', '1-1', 'released', '--by', 'x'), /is now/);
    assert.equal(s.prop(1).status, 'open');
    assert.match(s.ok('close', 'bbbb2222-new', 'discarded', 'Not wanted.'), /Proposition 1 is now released/);
    const p = s.prop(1);
    assert.deepEqual([p.status, p.documents.map((d) => d.status), p.closed.decision], ['released', ['released', 'closed'], 'released']);
    assert.deepEqual(pyErrors([p]), [[]]);
    s.no(/proposition 1 is released/, 'hold', s.draft('dddd4444', 'b-plain', 'docs/b.md', '# B\n\nB says.\n'), '--matter', 'm-one-aaaaaa');

    const FR = ['--condition', 'Seen.', '--spot', 'docs/b.md: B', '--taken', 'docs/b.md: It owns it.'];
    assert.match(s.ok('matter', 'file', '--title', 'B drifts', '--why', 'It names a gone flag.', '--needs', 'm-two-bbbbbb', '--pairs', 'descriptive-correct', ...FR), /Proposition 4 \(open\)/);
    assert.deepEqual([s.prop(4).needs, s.prop(4).pairs, s.prop(4).documents], [[{ proposition: 2 }], ['descriptive-correct'], []]);
    s.ok('matter', 'frame', '3', '--condition', 'Seen twice.');
    assert.equal(s.prop(3).condition, 'Seen twice.');
    s.no(/still holds 2-1/, 'matter', 'close', '2', 'dropped', 'No.');
    s.ok('matter', 'close', 'm-filed-dddddd', 'dropped', 'Overtaken.');
    assert.deepEqual([s.prop(3).status, s.prop(3).closed.note], ['dropped', 'Overtaken.']);

    s.ok('matter', 'assign', '2-1', '--matter', '4');
    assert.deepEqual([s.prop(2).status, s.prop(2).documents[0].closed.note, s.prop(4).documents[0].edits.length], ['dropped', 'moved to 4-1', 2]);
    assert.match(s.ok('decisions', '4-1'), /no decisions for/, 'a moved document is undecided');
    assert.deepEqual(s.ids()['aaaa1111-guide'], [1, 4]);
    assert.match(s.ok('orphans', '--json', '--repos', s.box), /"id": "4"/);
    assert.match(s.ok('check', '--repos', s.box), /held release\(s\) flagged/);
  } finally { s.done(); }
});

const DOWN = 'fatal: could not fetch from the promisor remote';
const fails = (word) => `case " $* " in *" ${word}"*) echo "${DOWN}" >&2; exit 128;; esac`;

test('a store or a document that git could not read is said to be unread: not listed as empty, not written over', () => {
  const s = sandbox();
  try {
    const b = s.draft('dddd4444', 'b-plain', 'docs/b.md', '# B\n\nB says one thing.\n');
    const tip = () => { git(s.store, 'fetch', '-q', 'origin'); return git(s.store, 'rev-parse', 'origin/main').trim(); }, was = tip();
    s.under(fails('archive '), () => {
      for (const a of [['list'], ['propositions'], ['check'], ['orphans'], ['decisions', '2-1'], ['hold', b, '--new-proposition', 'B', '--proposition-why', 'w']])
        s.no(new RegExp(DOWN), ...a);
    });
    // The log is read by itself where a decision is added to it.
    s.decide(1, { answer: 'x', at: T0, by: 'owner', document: 1, draft: 1, note: 'Keep this line.' });
    const log = s.show('propositions/1.decisions.jsonl');
    s.under(`case "$*" in *":propositions/1.decisions.jsonl") echo "${DOWN}" >&2; exit 128;; esac`, () => s.no(new RegExp(DOWN), 'close', '1-1', 'discarded'));
    assert.equal(s.show('propositions/1.decisions.jsonl'), log);
    // A document main has, unread, is no new document.
    s.under(fails('show '), () => s.no(new RegExp(DOWN), 'draft', join(s.repo, 'docs/b.md')));
    assert.notEqual(tip(), was);
    assert.equal(s.run('list', '--session', 'dddd4444').stdout, '', 'and nothing was held');
  } finally { s.done(); }
});

test('a push that is refused ends with the reason git gave', () => {
  const s = sandbox();
  try {
    s.under('case " $* " in *" push "*) echo "remote: Permission denied. 403" >&2; exit 1;; esac',
      () => s.no(/the push to main failed: remote: Permission denied\. 403/, 'close', '1-1', 'released'));
  } finally { s.done(); }
});

test('a record that is not JSON is named, hides no other from a list, and stops every write', () => {
  const s = sandbox({ ...CONVERTED, 'propositions/7.json': '{"n": 7,', 'propositions/2.decisions.jsonl': '<<<<<<< HEAD\n' });
  try {
    const r = s.run('list');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^1-1: /m);
    assert.match(r.stderr, /propositions\/7\.json on main is not valid JSON/);
    s.no(/the decisions on 2-1 could not be read/, 'apply', '2-1', ...HERE(s));
    s.no(/nothing written: put propositions\/7\.json, propositions\/2\.decisions\.jsonl on main right first|nothing written: put propositions\/2\.decisions\.jsonl, propositions\/7\.json/,
      'matter', 'title', '1', 'Another title');
  } finally { s.done(); }
});

// A store of propositions as given: { number: [its documents] }.
const { edits: _, ...PLAIN } = DOC;
const entry = (file, extra) => ({ ...PLAIN, status: 'held', draft: 1, slug: file.replace(/\W+/g, '-').toLowerCase(), file: 'acme/widget:' + file, ...extra });
const stored = (docs) => sandbox({ '.web-tools.json': { 'doc-holds': 'doc-holds' }, 'propositions/ids.json': {},
  ...Object.fromEntries(Object.entries(docs).map(([n, documents]) => [`propositions/${n}.json`, { schema: 'proposition/1', n: +n, title: 'T' + n,
    why: 'w', pairs: [], status: 'open', created: T0, updated: T0, sessions: ['aaaa1111'], documents }])) });
const SAYS = ['--owner-words', 'Yes.', '--said', 'chat'];
const verdicts = (...ds) => ({ answer: 'x', at: T0, by: 'owner', document: 1, draft: 1, decisions: ds.map((decision, i) => ({ edit: i + 1, ...(typeof decision === 'string' ? { decision } : decision) })) });

test('apply writes in the document\'s own repository and nowhere else', () => {
  const s = stored({ 1: [entry('docs/new.md', { new: true, content: 'Private words.\n' })], 2: [entry('docs/guide.md', { edits: [ed('Alpha')] })] });
  try {
    const plain = join(s.box, 'plain'), other = scratchRepo({ origin: true, at: join(s.box, 'acme/gadget') }).dir;
    mkdirSync(plain);
    s.no(/1-1 is on acme\/widget, and .*plain is no checkout; .*--repo-dir/, 'apply', '1-1', ...SAYS, '--repo-dir', plain);
    s.no(/1-1 is on acme\/widget, and .*gadget is a checkout of acme\/gadget/, 'apply', '1-1', ...SAYS, '--repo-dir', other);
    assert.ok(!existsSync(join(plain, 'docs')) && !existsSync(join(other, 'docs')));
    s.ok('apply', '1-1', ...SAYS, '--repo-dir', join(s.repo, 'docs'));
    assert.equal(readFileSync(join(s.repo, 'docs/new.md'), 'utf8'), 'Private words.\n', 'from a folder of the checkout, at its place in it');
  } finally { s.done(); }
});

test('apply of a new document leaves another text at its path alone', () => {
  const s = stored({ 1: [entry('docs/new.md', { new: true, content: 'As proposed.\n' })] });
  const there = () => readFileSync(join(s.repo, 'docs/new.md'), 'utf8');
  try {
    put(s.repo, { 'docs/new.md': 'Notes nobody saved.\n' });
    s.no(/already there with other text, which no commit holds, and 1-1 would replace it whole/, 'apply', '1-1', ...SAYS, ...HERE(s));
    git(s.repo, 'add', '-A'); git(s.repo, 'commit', '-qm', 'landed first'); git(s.repo, 'push', '-q', 'origin', 'main');
    s.no(/already there with other text, which is on main/, 'apply', '1-1', ...SAYS, ...HERE(s));
    assert.equal(there(), 'Notes nobody saved.\n');
    put(s.repo, { 'docs/new.md': 'As proposed.\n' });
    assert.match(s.ok('apply', '1-1', ...SAYS, ...HERE(s)), /already reads as 1-1 proposes\.[^]*Doc-change-approved/);

    // A second draft goes over the first, applied and not committed yet.
    git(s.repo, 'rm', '-q', '-f', 'docs/new.md'); git(s.repo, 'commit', '-qm', 'gone'); git(s.repo, 'push', '-q', 'origin', 'main');
    s.ok('apply', '1-1', ...SAYS, ...HERE(s));
    git(s.store, 'pull', '-q', 'origin', 'main');
    const p = read(s.store, 'propositions/1.json');
    Object.assign(p.documents[0], { draft: 2, content: 'As proposed again.\n' });
    put(s.store, { 'propositions/1.json': p }); git(s.store, 'commit', '-qam', 'draft 2'); git(s.store, 'push', '-q', 'origin', 'main');
    s.ok('apply', '1-1', ...SAYS, ...HERE(s));
    assert.equal(there(), 'As proposed again.\n');
  } finally { s.done(); }
});

test('apply on list entries keeps one that changed since, takes the owner\'s rewording, and counts what is there', () => {
  const list = (...items) => ({ title: 'L', items }), e1 = { item: 'e1', from: { text: 'Old', note: 'n' }, to: { text: 'Proposed' }, why: 'w' };
  const s = stored({ 1: [entry('lists/x.json', { edits: [e1, { item: 'e2', from: { text: 'Two' }, to: { text: 'Second' }, why: 'w' }] })] });
  const items = () => read(s.repo, 'lists/x.json').items;
  try {
    const mine = [{ id: 'e1', text: 'Owner wrote this yesterday', note: 'and this' }, { id: 'e2', text: 'Two' }];
    put(s.repo, { 'lists/x.json': list(...mine) });
    s.no(/entry e1 of lists\/x\.json has changed since the edit was drafted, and nothing was written[^]*Owner wrote this yesterday/, 'apply', '1-1', ...SAYS, ...HERE(s));
    assert.deepEqual(items(), mine);
    put(s.repo, { 'lists/x.json': list({ id: 'e1', text: 'Old', note: 'n', owner: 'me' }, { id: 'e2', text: 'Second' }) });
    assert.match(s.ok('apply', '1-1', ...SAYS, ...HERE(s)), /Applied 1 list entry edit\(s\) \(1 already present\) to/);
    assert.deepEqual(items()[0], { id: 'e1', text: 'Proposed', owner: 'me' });

    put(s.repo, { 'lists/x.json': list({ id: 'e1', text: 'Old', note: 'n' }, { id: 'e2', text: 'Two' }) });
    s.decide(1, verdicts({ decision: 'amended', to: '**My own term**\n\nMy own note.' }, 'discarded'));
    s.ok('apply', '1-1', ...HERE(s));
    assert.deepEqual(items(), [{ id: 'e1', text: 'My own term', note: 'My own note.' }, { id: 'e2', text: 'Two' }]);
  } finally { s.done(); }
});

test('apply claims no approval that was not given: a closed hold, and one whose every edit was discarded', () => {
  const s = stored({ 1: [entry('docs/guide.md', { edits: [ed('Alpha'), ed('Beta')] })], 2: [entry('docs/b.md', { edits: [{ from: 'One sentence of B.', to: 'B.' }] })] });
  try {
    s.decide(1, verdicts('discarded', 'discarded'));
    const r = s.run('apply', '1-1', ...HERE(s));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /the owner discarded 1-1; close it with: doc-hold\.py close 1-1 discarded/);
    assert.doesNotMatch(r.stdout, /Doc-change-approved/);

    s.decide(2, { ...verdicts('confirmed'), note: 'A private remark' });
    const said = s.ok('apply', '2-1', ...HERE(s));
    assert.match(said, /The owner's note, .*: A private remark/);
    assert.match(said, /Doc-change-approved: "approved 2-1 in the Props view \S+"/, 'and not in the line that goes into a commit');
    git(s.repo, 'checkout', '-q', '--', '.');
    s.ok('close', '2-1', 'discarded');
    s.no(/2-1 is closed, not held: discarded/, 'apply', '2-1', ...HERE(s));
    assert.match(readFileSync(join(s.repo, 'docs/b.md'), 'utf8'), /One sentence of B\./);
  } finally { s.done(); }
});

test('close takes a decision it knows, once, and keeps an edit the owner left open', () => {
  const s = stored({ 1: [entry('docs/guide.md', { edits: [ed('Alpha'), ed('Beta')] })] });
  try {
    s.no(/'landed' is no decision a hold closes with; use released/, 'close', '1-1', 'landed');
    s.decide(1, verdicts('confirmed', 'open'));
    s.no(/the owner left edit\(s\) 2 of 1-1 undecided[^]*--replaces 1-1[^]*--all/, 'close', '1-1', 'released');
    assert.equal(s.prop(1).documents[0].status, 'held');
    assert.match(s.ok('close', '1-1', 'Released', '--all'), /Proposition 1 is now released/);
    s.no(/1-1 is released, not held: Released \d/, 'close', '1-1', 'discarded');
    assert.equal(s.prop(1).status, 'released');
    assert.equal(s.ok('apply', '1-1', ...HERE(s)).includes('Applied 1 edit(s)'), true, 'its landing can still reach main');
  } finally { s.done(); }
});

const COMMITTED = { DOC_DRAFTS_LOCAL: '0' };
const REFUSED = 'case " $* " in *" push "*) echo "remote: no" >&2; exit 1;; esac';

test('two documents under one name are both kept: held, and drafted', () => {
  const s = sandbox();
  try {
    const NEW = ['--new-proposition', 'P', '--proposition-why', 'w'], B = '# B\n\nB says one thing.\n', G = GUIDE.replace('Alpha line here.', 'Alpha said again.');
    s.ok('hold', s.draft('dddd4444', 'readme', 'docs/b.md', B), ...NEW);
    const guide = s.draft('dddd4444', 'readme', 'docs/guide.md', GUIDE.replace('Delta line here.', 'Delta, said again.'));
    s.no(/the name dddd4444-readme is taken by 4-1, on acme\/widget:docs\/b\.md\. .*--slug.*--replaces 4-1/, 'hold', guide, ...NEW);
    assert.equal(s.prop(4).documents[0].status, 'held');
    // The same document held again under it is its next draft, as before.
    s.ok('hold', s.draft('dddd4444', 'readme', 'docs/b.md', B.replace('one', 'a')), '--proposition', '4');
    assert.equal(s.prop(4).documents[0].draft, 2);

    // The same of drafts under review: the second is refused, and its report kept.
    const pair = ['docs/b.md', 'docs/guide.md'].map((file, i) => { const out = join(s.box, 'two' + i + '.json'); put(s.repo, { [file]: [B, G][i] });
      s.ok('draft', join(s.repo, file), '--session', 'eeee5555', '--slug', 'two', '-o', out); return [out, join(s.repo, file)]; });
    s.under('', () => s.ok('review', ...pair[0]), COMMITTED, 'PASS\n');
    s.under('', () => s.no(/the name eeee5555-two is taken by a draft of acme\/widget:docs\/b\.md[^]*report is kept in .*two1\.json\.report\.txt/, 'review', ...pair[1]), COMMITTED, 'PASS\n\nThe second.\n');
    assert.equal(readFileSync(pair[1][0] + '.report.txt', 'utf8'), 'PASS\n\nThe second.\n');
    s.ok('review', ...pair[1], pair[1][0] + '.report.txt');
    s.no(/2-1 .*already holds|1-1 .*already holds/, 'hold', pair[1][0], ...NEW);
    assert.equal(JSON.parse(s.show('doc-drafts/eeee5555-two.json')).file, 'acme/widget:docs/b.md', 'the other document\'s draft is still there');
  } finally { s.done(); }
});

test('a critic run and what a session answers on it outlast a push that fails, a pull and another session', () => {
  const s = sandbox();
  try {
    const file = join(s.repo, 'docs/b.md'), mine = join(s.box, 'mine.json'), theirs = join(s.box, 'theirs.json');
    const FAIL = '**Trips**\n- P05 · E1 · line 3 · "B says one thing." · vague\n\nVerdict: FAIL\n';
    put(s.repo, { 'docs/b.md': '# B\n\nB says one thing.\n' });
    s.ok('draft', file, '--session', 'eeee5555', '--slug', 'b', '-o', mine);
    s.under(REFUSED, () => s.no(/the push to main failed: remote: no[^]*report is kept in (\S+mine\.json\.report\.txt); record it with/, 'review', mine, file), COMMITTED, FAIL);
    s.under('', () => {
      s.ok('review', mine, file, mine + '.report.txt');
      s.ok('pull', 'eeee5555-b', '-o', theirs);
      assert.match(s.ok('review', mine, '--kept', '1', 'The owner chose the word.'), /committed: doc-drafts\/eeee5555-b\.json \(run 1, its answers\)/);
      assert.equal(JSON.parse(s.show('doc-drafts/eeee5555-b.json')).review.runs[0].trips[0].why, 'The owner chose the word.');
      s.no(/holds what this draft lacks \(the answer to 1\.1\)/, 'review', theirs, '--kept', '1', 'Another reason.');
    }, COMMITTED);
    // A pull does not write over what only the file here holds.
    s.under(REFUSED, () => s.no(/the push to main failed/, 'review', mine, '--note', 'Read by hand.'), COMMITTED);
    assert.equal(read(s.box, 'mine.json').review.runs[0].note, 'Read by hand.', 'kept here though the push failed');
    s.no(/mine\.json holds what the committed draft lacks \(the note on run 1\), so it was not written over/, 'pull', 'eeee5555-b', '-o', mine);
    // A draft that was never committed stays here.
    const local = join(s.box, 'local.json');
    s.ok('draft', file, '--session', 'eeee5555', '--slug', 'local', '-o', local);
    s.under('', () => s.ok('review', local, file), {}, FAIL);
    s.under('', () => assert.doesNotMatch(s.ok('review', local, '--note', 'Seen.'), /committed/), COMMITTED);
  } finally { s.done(); }
});

test('a draft is worked out against main as it is now, and never puts back what main changed', () => {
  const s = sandbox();
  try {
    const other = join(s.box, 'other'), guide = join(s.repo, 'docs/guide.md');
    git(s.box, 'clone', '-q', join(s.box, 'acme/widget.git'), other);
    const theirs = GUIDE.replace('Alpha line here.', 'Alpha, as the owner rewrote it.');
    put(other, { 'docs/guide.md': theirs }); git(other, 'commit', '-qam', 'owner'); git(other, 'push', '-q', 'origin', 'main');
    put(s.repo, { 'docs/guide.md': GUIDE.replace('Delta line here.', 'Delta, plainly.') });
    const draft = ['draft', guide, '--session', 'eeee5555', '--slug', 'g', '-o', join(s.box, 'g.json')];
    s.no(/docs\/guide\.md changed on main since this branch was cut[^]*Merge main into the branch first/, ...draft);
    // With main's text taken in, whether merged or copied, it is the one edit.
    put(s.repo, { 'docs/guide.md': theirs.replace('Delta line here.', 'Delta, plainly.') });
    s.ok(...draft);
    assert.deepEqual(read(s.box, 'g.json').edits.map((e) => e.to), ['Delta, plainly.']);
    const cut = s.under('case " $* " in *"widget fetch "*) echo "fatal: no answer" >&2; exit 128;; esac', () => s.run(...draft));
    assert.equal(cut.status, 0, cut.stderr);
    assert.match(cut.stderr, /could not fetch main in .*widget, so its documents are read as last fetched: fatal: no answer/);
  } finally { s.done(); }
});

test('the edits of a draft put back on the old text give the new one, whatever block an addition hangs on', () => {
  const got = py('skills/documentation/doc-hold.py', `
import random
R, words, out = random.Random(4), ['Example:', 'Alpha one.', 'Alpha one. And more.', '- a\\n- b', '# Title', 'Beta two.'], [0, 0]
for _ in range(1500):
    A = [R.choice(words) for _ in range(R.randint(1, 7))]
    B = list(A)
    for _ in range(R.randint(1, 3)):
        k = R.randint(0, len(B) - 1)
        B[k:k + R.randint(0, 1)] = [R.choice(words + ['New.', 'Newer.'])] * (R.random() < .8 or len(B) == 1)
    old, new = '\\n\\n'.join(A) + '\\n', '\\n\\n'.join(B) + '\\n'
    found = m.UC.edits(old, new) if old != new else []
    if not found: continue
    es = m.placeable(old, new, found)
    text, _, _, err = m.apply_edits_to_text(old, es)
    assert not err and m.UC.blocks(text) == m.UC.blocks(new) and all(e['from'].strip() and e['to'].strip() for e in es), (old, new, es, err)
    out[es is not found] += 1
[*out, m.placeable('# T\\n\\nOne.\\n', 'Above.\\n\\n# T\\n\\nBelow.\\n\\nOne.\\n', m.UC.edits('# T\\n\\nOne.\\n', 'Above.\\n\\n# T\\n\\nBelow.\\n\\nOne.\\n'))]`);
  assert.ok(got[0] > 100 && got[1] > 100, 'both kinds were met: ' + got.slice(0, 2));
  assert.deepEqual(got[2], [{ from: '# T', to: 'Above.\n\n# T\n\nBelow.' }], 'a line above and one below the title are one edit');
});

test('a draft and a hold say what they cannot take: a session name, a report nobody can read, a field of a list entry', () => {
  const s = sandbox();
  try {
    const b = join(s.repo, 'docs/b.md'), out = join(s.box, 'd.json');
    put(s.repo, { 'docs/b.md': '# B\n\nB says one thing.\n' });
    s.no(/session must be the eight-hex short id\. Name it with --session/, 'draft', b, '--session', 'session_01Ug8CX9');
    s.under('', () => s.no(/Name it with --session/, 'draft', b), { CLAUDE_CODE_SESSION_ID: '' });
    s.ok('draft', b, '--session', 'eeee5555', '-o', out);
    s.under('', () => s.ok('review', out, b), {}, 'Error: rate limited, no answer.\n');
    const NEW = ['--new-proposition', 'P', '--proposition-why', 'w'];
    s.no(/report could not be read as a pass or a fail.*--note/, 'hold', out, ...NEW);
    s.ok('review', out, '--note', 'It says PASS on its last line.');
    s.ok('hold', out, ...NEW);

    const items = (x) => ({ title: 'L', items: x }), at = join(s.repo, 'lists/x.json');
    put(s.repo, { 'lists/x.json': items([{ id: 'e1', text: 'One', owner: 'a' }]) });
    git(s.repo, 'add', 'lists/x.json'); git(s.repo, 'commit', '-qm', 'list'); git(s.repo, 'push', '-q', 'origin', 'main');
    const list = ['draft', at, '--session', 'eeee5555', '-o', join(s.box, 'l.json')];
    put(s.repo, { 'lists/x.json': items([{ id: 'e1', text: 'One', owner: 'b' }, { id: 'e2', text: 'Two' }]) });
    s.no(/no change between lists\/x\.json and main in an entry's text or note; .*leaves out: e2 is added; owner of e1/, ...list);
    put(s.repo, { 'lists/x.json': items([{ id: 'e1', text: 'Uno', owner: 'b' }]) });
    const r = s.run(...list);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /note: a hold carries .* leaves out: owner of e1/);
    s.no(/hold has no --note/, 'hold', out, '--note', 'x');
    s.no(/list has no --sesion/, 'list', '--sesion', 'x');
  } finally { s.done(); }
});

test('check goes by the rule apply goes by, for a document and for a list, and orphans names a draft nobody held', () => {
  const s = stored({
    1: [entry('docs/guide.md', { edits: [{ from: 'Alpha  line\nhere.', to: 'A.' }, { from: 'line here.', to: 'L.' }, { from: 'Gone.', to: 'G.' }] })],
    2: [entry('lists/x.json', { edits: [{ item: 'e1', from: { text: 'Old' }, to: { text: 'New' } }, { item: 'e2', from: { text: 'Two' }, to: { text: 'Second' } }] })],
    3: [entry('docs/b.md', { edits: [{ from: 'One line of B.', to: 'One sentence of B.' }] })],
  });
  try {
    put(s.repo, { 'lists/x.json': { title: 'L', items: [{ id: 'e1', text: 'Changed since' }, { id: 'e2', text: 'Second' }] } });
    git(s.repo, 'add', '-A'); git(s.repo, 'commit', '-qm', 'list'); git(s.repo, 'push', '-q', 'origin', 'main');
    const found = Object.fromEntries(JSON.parse(s.ok('check', '--json', '--repos', s.box)).map((x) => [x.id, x.findings.filter((f) => f.startsWith('main:'))]));
    assert.deepEqual(found, { '1-1': ['main: edits 3 no longer match the text', 'main: edit 2 matches 4 places in file'],
      '2-1': ['main: edits[0].from is not entry e1 as the list holds it'], '3-1': ['main: the wording is already there'] });

    const run = { ...RUN, at: '2026-01-01T00:00:00+00:00' }, draft = (slug, file, edits) => ({ [`doc-drafts/aaaa1111-${slug}.json`]: { schema: 'doc-release/1', session: 'aaaa1111', slug, summary: 'S', file, edits, review: { runs: [run] } } });
    git(s.store, 'pull', '-q', 'origin', 'main');
    put(s.store, { ...draft('left', 'acme/widget:docs/guide.md', [ed('Beta')]), ...draft('landed', 'acme/widget:docs/b.md', [{ from: 'One line of B.', to: 'One sentence of B.' }]) });
    git(s.store, 'add', '-A'); git(s.store, 'commit', '-qm', 'drafts'); git(s.store, 'push', '-q', 'origin', 'main');
    const said = s.ok('orphans', '--repos', s.box);
    assert.match(said, /^aaaa1111-left  \(acme\/widget:docs\/guide\.md\)\n    not held: last run pass, \d+ day\(s\) ago\n/m);
    assert.match(said, /^aaaa1111-landed .*\n.*\n    its wording is on main\n/m);
    assert.match(said, /; 2 draft\(s\) in doc-drafts\/ not held/);
  } finally { s.done(); }
});

test('sessions writing at once get different numbers, and neither loses a change to a shared proposition', async () => {
  const s = sandbox();
  try {
    const clone = (name) => { const w = join(s.box, name); git(s.box, 'clone', '-q', join(s.box, 'acme/store.git'), w); return ['--store', join(w, 'doc-holds')]; };
    const go = (store, ...a) => new Promise((res) => { const c = spawn('python3', ['-B', HOLD, ...a, ...store], { cwd: s.repo, env: ENV }); let e = '';
      c.stderr.on('data', (x) => { e += x; }); c.on('close', (code) => res([code, e])); });
    const FR = ['--condition', 'c', '--spot', 's', '--taken', 'p: w'];
    const all = await Promise.all([
      ...['a', 'b', 'c'].map((t) => go(clone('s' + t), 'matter', 'file', '--title', 'File ' + t, '--why', 'w', ...FR)),
      go(clone('sd'), 'close', '1-1', 'released'), go(clone('se'), 'close', '1-2', 'discarded'),
    ]);
    all.forEach(([code, e]) => assert.equal(code, 0, e));
    assert.deepEqual([4, 5, 6].map((n) => s.prop(n).title).sort(), ['File a', 'File b', 'File c']);
    const p = s.prop(1);
    assert.deepEqual([p.status, p.documents.map((d) => d.status)], ['released', ['released', 'closed']], 'both closes stand');
    assert.equal(s.show('propositions/1.decisions.jsonl').trim().split('\n').length, 2, 'and both lines');
  } finally { s.done(); }
});

// Two held edits in one block, on different lines of it. The two cases are
// the ones that were refused on 2026-12-24: step 3 of the numbered list in
// skills/documentation/SKILL.md against step 4, and the head of a bullet in
// docs/CONVERSATION.md against its first nested bullet.
const STEPS = '# Steps\n\n1. **Check routing:** Run the route script.\n2. **Pass the critic:** Run it until it passes.\n'
  + '3. **Draft and hold:** Record each run. Submit the draft.\n4. **Share one link:** Restore the copy. The slug follows the short id.\n\nAfter the list.\n';
const STATES = '# States\n\n* **Closing state.** Use exactly one, last. Write the glyph first:\n  - **Ready:** Name the next step. When it is a merge, lead with that.\n'
  + '  - **Pending:** Waiting on a check.\n* **Branch anchor.** Name the branch.\n';
const CASES = {
  'steps 3 and 4 of a numbered list': ['docs/steps.md', STEPS, ['Record each run.', 'Record each run. A run commits the draft.'], ['The slug follows the short id.', 'The slug is what follows the short id.']],
  'a bullet and the first one nested in it': ['docs/states.md', STATES, ['Use exactly one, last.', 'Use exactly one, last. Say what it is about.'], ['When it is a merge, lead with that.', 'When it is a merge the owner keeps, lead with that.']],
};
function pair(file, text, ...changes) {
  const s = sandbox({ '.web-tools.json': { 'doc-holds': 'doc-holds' }, 'propositions/ids.json': {} });
  const land = (msg) => { git(s.repo, 'add', '-A'); git(s.repo, 'commit', '-qm', msg); git(s.repo, 'push', '-q', 'origin', 'main'); };
  put(s.repo, { [file]: text }); land('the document');
  changes.forEach(([a, b], i) => s.ok('hold', s.draft('aaaa000' + i, 'edit-' + i, file, text.replace(a, b)), '--new-matter', 'P' + (i + 1), '--matter-why', 'w'));
  const approve = (n, decisions = [{ edit: 1, decision: 'confirmed' }]) => s.decide(n, { answer: 'x', at: T0, by: 'owner', document: 1, draft: s.prop(n).documents[0].draft, decisions });
  const doc = () => readFileSync(join(s.repo, file), 'utf8'), edit = (n) => s.prop(n).documents[0].edits[0];
  const stands = (n) => J(window.CallAnswer.stage(doc(), [edit(n)]).status)[0];
  return { ...s, land, approve, doc, edit, stands };
}

for (const [name, [file, text, ...changes]] of Object.entries(CASES)) for (const [first, second] of [[1, 2], [2, 1]])
  test(`${name}: both are held and approved, and proposition ${second} lands after ${first}`, () => {
    const s = pair(file, text, ...changes);
    try {
      s.approve(1); s.approve(2);
      const was = s.edit(second), both = changes.reduce((t, [a, b]) => t.replace(a, b), text);
      s.ok('apply', `${first}-1`, ...HERE(s)); s.land('land the first');
      // Before the first is closed the app finds the second nowhere, and apply already places it.
      assert.equal(s.stands(second), 'stale');
      s.ok('apply', `${second}-1`, ...HERE(s)); assert.equal(s.doc(), both);
      git(s.repo, 'checkout', '-q', '--', '.');

      assert.match(s.ok('close', `${first}-1`, 'released'), new RegExp(`${second}-1: edit 1 moved onto the text now on main`));
      assert.deepEqual(git(s.store, 'show', '--name-only', '--format=', 'origin/main').trim().split('\n').sort(),
        [`propositions/${first}.decisions.jsonl`, 'propositions/1.json', 'propositions/2.json'].sort(), 'in the commit that closes it');
      assert.equal(s.stands(second), 'staged');
      assert.equal(s.prop(second).documents[0].draft, 1, 'the approval stands');
      assert.equal(s.edit(second).why, was.why);
      assert.deepEqual(pyErrors([s.prop(second)]), [[]]);
      s.ok('apply', `${second}-1`, ...HERE(s));
      assert.equal(s.doc(), both);
    } finally { s.done(); }
  });

test('an approval never reaches changed wording: a landing on the edit\'s own line leaves it as held, and a redraft is undecided', () => {
  const [file, text, ...changes] = CASES['steps 3 and 4 of a numbered list'];
  const s = pair(file, text, ...changes);
  try {
    s.no(/2-1 \(edit 1 here, 1 there\) already holds/, 'hold', s.draft('cccc0003', 'clash', file, text.replace('Restore the copy.', 'Put the copy back.')), '--new-matter', 'P3', '--matter-why', 'w');
    s.approve(2);
    const was = s.edit(2);
    s.ok('apply', '1-1', ...HERE(s), '--owner-words', 'Yes.', '--said', 'chat');
    put(s.repo, { [file]: s.doc().replace('Restore the copy.', 'Put the copy back.') }); s.land('step 3, and step 4 by hand');
    assert.match(s.ok('close', '1-1', 'released'), /2-1: edit 1 left as held: main no longer has the text.*--replaces 2-1/);
    assert.deepEqual(s.edit(2), was);
    s.no(/edit 1 could not be placed/, 'apply', '2-1', ...HERE(s));
    s.ok('hold', s.draft('aaaa0001', 'edit-1', file, s.doc().replace(...changes[1])));
    assert.equal(s.prop(2).documents[0].draft, 2);
    s.no(/has no decision to apply/, 'apply', '2-1', ...HERE(s));
  } finally { s.done(); }
});

test('an edit the owner reworded stays on the text it was reworded on, and apply lands it beside the other', () => {
  const [file, text, ...changes] = CASES['steps 3 and 4 of a numbered list'];
  const s = pair(file, text, ...changes);
  try {
    const was = s.edit(2), own = was.from.replace('The slug follows the short id.', 'The slug is the rest.');
    s.approve(2, [{ edit: 1, decision: 'amended', to: own }]);
    s.ok('apply', '1-1', ...HERE(s), '--owner-words', 'Yes.', '--said', 'chat'); s.land('step 3');
    assert.doesNotMatch(s.ok('close', '1-1', 'released'), /2-1/);
    assert.deepEqual(s.edit(2), was);
    s.ok('apply', '2-1', ...HERE(s));
    assert.equal(s.doc(), text.replace(...changes[0]).replace('The slug follows the short id.', 'The slug is the rest.'));
  } finally { s.done(); }
});

test('a hold closed before its landing reaches main says so, and refit then moves the others', () => {
  const [file, text, ...changes] = CASES['steps 3 and 4 of a numbered list'];
  // The second removes step 4: its new text stands in the old document, which is not the edit having landed.
  const s = pair(file, text, changes[0], [/\n4\. .*/, '']);
  try {
    s.ok('apply', '1-1', ...HERE(s), '--owner-words', 'Yes.', '--said', 'chat');
    assert.match(s.ok('close', '1-1', 'released'), /main does not read as 1-1 proposed.*refit 2-1/);
    s.land('step 3');
    assert.match(s.ok('refit', '1-1'), /2-1: edit 1 moved/);
    assert.match(s.ok('refit', '1-1'), /every held edit on acme\/widget:docs\/steps\.md stands on main/);
    s.ok('apply', '2-1', ...HERE(s), '--owner-words', 'Yes.', '--said', 'chat');
    assert.equal(s.doc(), text.replace(...changes[0]).replace(/\n4\. .*/, ''));
  } finally { s.done(); }
});

test('refit over made-up lists: what does not touch lands in either order, and the lines an edit removes and adds never change', () => {
  const out = JSON.parse(execFileSync('python3', ['-B', '-c', `
import collections, importlib.util, json, random, sys
s = importlib.util.spec_from_file_location("dh", sys.argv[1]); d = importlib.util.module_from_spec(s); s.loader.exec_module(d)
random.seed(7); C = collections.Counter; n = C()
def change(lines, tag):
    out = []
    for x in lines:
        op = random.choice(["keep"] * 5 + ["say", "add", "cut"])
        out += [x] if op == "keep" else [x + " " + tag] if op == "say" else [x, x.replace("Item", "New " + tag)] if op == "add" else []
    return out
net = lambda e: (C(e["to"].split("\\n")) - C(e["from"].split("\\n")), C(e["from"].split("\\n")) - C(e["to"].split("\\n")))
for _ in range(1500):
    lines = [("  " if random.random() < .4 and i else "") + f"- Item {i} of the list." for i in range(6)]
    old = "\\n".join(["# T", "", *lines, "", "End."])
    texts = [old.replace("\\n".join(lines), "\\n".join(change(lines, t))) for t in ("aa", "bb")]
    if old in texts or any("- Item" not in t for t in texts): continue
    a, b = ({"edits": d.UC.edits(old, t)} for t in texts)
    touch, got = bool(d.touching(a, b)), []
    for text, r in ((texts[0], b), (texts[1], a)):
        for e in r["edits"]:
            f = d.refit(e, old, text)
            got.append(f and text.replace(f["from"], f["to"]))
            n["changed"] += bool(f) and net(f) != net(e)
    n["touch" if touch else "apart"] += 1
    n["apart, not the same both ways"] += not touch and (None in got or got[0] != got[1])
    n["touch, moved"] += touch and None not in got and got[0] == got[1]
print(json.dumps(n))`, HOLD], { encoding: 'utf8' }));
  assert.ok(out.apart > 100 && out.touch > 100, JSON.stringify(out));
  assert.deepEqual([out.changed, out['apart, not the same both ways']], [0, 0], JSON.stringify(out));
});

// The kits over the converted store, held in memory as GitHub serves it.
const STORE_AT = 'mehrlander/web-tools-private@main:';
let conflict = null;
const gh = fakeGH({ files: { 'acme/widget:docs/guide.md': GUIDE }, answers: { '/user': { login: 'owner' },
  'PUT contents/**': async () => { const f = conflict; conflict = null; f?.(); },
  'git/trees/main:*': (r) => {
    const dir = r.path.slice('git/trees/main:'.length) + '/', tree = files.keys().filter((k) => k.startsWith(dir) && !k.slice(dir.length).includes('/'));
    return tree.length ? { tree: tree.map((k) => ({ type: 'blob', path: k.slice(dir.length), sha: blobSha(files.get(k)) })) } : 404;
  } } });
const files = {
  keys: () => Object.keys(gh.files).filter((k) => k.startsWith(STORE_AT)).map((k) => k.slice(STORE_AT.length)),
  get: (p) => gh.files[STORE_AT + p], set: (p, text) => { gh.files[STORE_AT + p] = text; },
  clear: () => { for (const k of files.keys()) delete gh.files[STORE_AT + k]; },
};
window.GH = gh.GH; window.TOKEN = 't'; window.Diff = {}; window.MdSurface = { patch: () => 'PATCH' }; window.TextDecoder = TextDecoder;
for (const k of ['lib/vanilla-bundle.js']) new window.Function(readFileSync(at(k), 'utf8'))();
const load = (converted = true) => {
  files.clear();
  for (const [p, text] of Object.entries(converted ? CONVERTED : BEFORE)) files.set(p, text);
  for (const k of ['Matters', 'DocReleases', 'Propositions']) window[k].clear();
};

test('the kits give each proposition as a matter and holds, beside the closed old records, and old ids find them', async () => {
  load();
  const ms = J(await window.Matters.list({})), rs = J(await window.DocReleases.list({}));
  assert.deepEqual(ms.map((m) => m.id).sort(), ['1', '2', '3', 'm-old-cccccc']);
  assert.deepEqual(rs.map((r) => r.id).sort(), ['1-1', '1-2', '2-1', 'cccc3333-done']);
  const r = rs.find((x) => x.id === '2-1');
  assert.deepEqual([r.proposition, r._path, r.open, r.undecided], [{ n: 2, title: 'm-two-bbbbbb', document: 1, draft: 1 }, 'propositions/2.json', false, [2]]);
  assert.equal(window.DocReleases.href(r), 'https://mehrlander.github.io/web-tools/app/?view=props&item=2-1');
  assert.deepEqual([window.DocReleases.canon('bbbb2222-new'), window.DocReleases.canon('aaaa1111-guide'), window.DocReleases.canon('2'), window.DocReleases.canon('cccc3333-done')],
    ['1-2', '1-1', '2-1', 'cccc3333-done']);
  assert.equal(window.Matters.canon('m-two-bbbbbb'), '2');
  assert.deepEqual(J(window.Matters.edits(ms.find((m) => m.id === '2'), '2-1')), [1, 2]);

  // One record, before the store is read.
  for (const k of ['Matters', 'DocReleases', 'Propositions']) window[k].clear();
  assert.equal((await window.Matters.one('m-two-bbbbbb')).id, '2');
  assert.equal((await window.Matters.one('2')).title, 'm-two-bbbbbb');
  assert.equal((await window.Matters.one('m-old-cccccc')).id, 'm-old-cccccc');
  assert.deepEqual(Array.from(await window.DocReleases.some(['2-1', 'bbbb2222-new', 'cccc3333-done']), (x) => x.id), ['2-1', '1-2', 'cccc3333-done']);

  // A category is the proposition's own; the classification is for old records.
  const csv = new Map([['3', ['descriptive-new']], ['old', ['descriptive-new']]]), keys = (m) => Array.from(window.Matters.pairsOf(m, csv), (p) => p.key);
  assert.deepEqual([keys(ms.find((m) => m.id === '1')), keys(ms.find((m) => m.id === '3')), keys({ id: 'old' })], [['prescriptive-correct', 'descriptive-new'], [], ['descriptive-new']]);
});

test('one() reads what the store\'s last read does not hold: a record filed since, or left out of it', async () => {
  load();
  await P.read({});
  const nine = JSON.stringify({ ...GOOD, n: 9, title: 'Filed since', needs: [], was: {} });
  assert.equal((await P.one('9')).props.size, 0, 'not there yet');
  files.set('propositions/9.json', nine);
  assert.equal((await P.one('9')).props.get(9)?.title, 'Filed since');

  files.set('propositions/9.json', '{ cut');
  P.clear();
  assert.deepEqual(J((await P.read({})).unread.map((u) => u.id)), ['9']);
  await assert.rejects(async () => P.one('9'), /9 could not be read/, 'left out is not the same as absent');
  files.set('propositions/9.json', nine);
  P.clear();
});

test('a proposition that moves changes the mark the lists are known by, and a read that finds nothing new keeps it', async () => {
  load();
  const marks = async () => { for (const k of ['Matters', 'DocReleases', 'Propositions']) window[k].clear(); return [(await P.read({})).rev, (await window.Matters.list({})).rev, (await window.DocReleases.list({})).rev]; };
  const was = await marks();
  assert.deepEqual(await marks(), was);
  files.set('propositions/1.json', JSON.stringify({ ...JSON.parse(files.get('propositions/1.json')), why: 'Another reason.' }));
  const now = await marks();
  for (const i of [0, 1, 2]) assert.notEqual(now[i], was[i]);
});

test('before the conversion the kits read the old stores as they did', async () => {
  load(false);
  assert.deepEqual(Array.from(await window.Matters.list({}), (m) => m.id).sort(), ['m-filed-dddddd', 'm-old-cccccc', 'm-one-aaaaaa', 'm-two-bbbbbb']);
  assert.deepEqual(Array.from(await window.DocReleases.list({}), (r) => r.id).sort(), ['aaaa1111-guide', 'bbbb2222-new', 'cccc3333-done']);
  assert.equal(window.DocReleases.canon('aaaa1111-guide'), 'aaaa1111-guide');
});

test('the owner\'s approval names its document and draft, carries only that draft\'s verdicts, and doc-hold.py reads it', async () => {
  load();
  const F = window.CallAnswer, log = () => files.get('propositions/1.decisions.jsonl')?.trim().split('\n').map((l) => JSON.parse(l)) || [];
  const get = async (id) => { for (const k of ['Matters', 'DocReleases', 'Propositions']) window[k].clear(); return (await window.DocReleases.list({})).find((r) => r.id === id); };
  // Another tab approves the other document first: its line does not count here.
  conflict = () => files.set('propositions/1.decisions.jsonl', JSON.stringify({ answer: 'approved', at: T0, document: 2, draft: 1, decisions: [] }) + '\n');
  const said = await F.releaseCall(await get('1-1'), { token: 't' });
  assert.deepEqual([said.document, said.draft, J(said.decisions)], [1, 1, [{ document: 1, edit: 1, decision: 'confirmed' }]]);
  assert.deepEqual(log().map((l) => l.document), [2, 1]);
  assert.equal((await get('1-1')).undecided.length, 0);
  await assert.rejects(async () => F.releaseCall(await get('1-2'), { token: 't' }), /already answered/);

  // The wording is redrafted: the line stays and decides nothing.
  const p = JSON.parse(files.get('propositions/1.json'));
  p.documents[0].draft = 2; p.documents[0].edits[0].to = 'Alpha, otherwise.';
  files.set('propositions/1.json', JSON.stringify(p));
  let r = await get('1-1');
  assert.deepEqual([r.open, r.decisions.length], [true, 0]);
  await F.releaseCall(r, { token: 't' });
  assert.deepEqual(log().map((l) => [l.document, l.draft]), [[2, 1], [1, 1], [1, 2]]);

  const s = sandbox({ '.web-tools.json': { 'doc-holds': 'doc-holds' }, ...Object.fromEntries(files.keys().map((k) => [k, files.get(k)])) });
  try {
    assert.match(s.ok('apply', '1-1', ...HERE(s)), /approved 1-1 in the Props view/);
    assert.match(s.guide(), /Alpha, otherwise\./);
  } finally { s.done(); }
});

test('the hooks name a held document by its proposition, and the caption counts the session\'s', () => {
  const s = sandbox();
  try {
    const py = (code, ...a) => JSON.parse(execFileSync('python3', ['-B', '-c', `
import importlib.util, json, sys
def load(p):
    s = importlib.util.spec_from_file_location("m", p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
${code}`, ...a], { cwd: s.repo, env: ENV, encoding: 'utf8' }));
    const rels = py('print(json.dumps(load(sys.argv[1]).store_releases(sys.argv[2])))', at('skills/hooks/doc-route.py'), s.repo);
    assert.deepEqual(rels.map((r) => [r.id, r._dir, !!r._decision]).sort(), [['1-1', 'propositions', false], ['1-2', 'propositions', false], ['2-1', 'propositions', true], ['cccc3333-done', 'doc-holds', false]]);
    const text = spawnSync('python3', ['-B', at('skills/hooks/doc-route.py'), join(s.repo, 'docs/guide.md')], { cwd: s.repo, env: ENV, encoding: 'utf8' }).stdout;
    assert.match(text, /held in Proposition 1, m-one-aaaaaa, as 1-1:.*--replaces 1-1\)/);
    const cap = (short) => py('print(json.dumps(load(sys.argv[1]).open_items(sys.argv[2], sys.argv[3])[0]))', at('skills/hooks/session-detail-caption.py'), s.store, short);
    assert.deepEqual([cap('bbbb2222'), cap('aaaa1111'), cap('cccc3333')], [[1], [1, 2], []], '2-1 has an edit its one decision left open');
  } finally { s.done(); }
});
