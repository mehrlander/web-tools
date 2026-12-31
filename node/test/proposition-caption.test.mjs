// A proposition's mention in a reply (the owner, 2026-12-24): its animal as a
// link, its title in italics, its document count and its tags.
// skills/documentation/propositions.py holds the animals, the tags and the
// caption, doc-hold.py gives each open proposition an animal no other has, and
// python/cite.py prints the caption. Throwaway git stores and a stand-in `gh`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { makeWindow, runLib } from './bootstrap.mjs';
import { py as python } from './python.mjs';
import { GIT_ENV, put, scratch, scratchRepo } from './scratch-git.mjs';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateRoot } from '../private-root.mjs';

const at = (...p) => join(repoRoot, ...p);
const HOLD = at('skills/documentation/doc-hold.py');
const ENV = { ...GIT_ENV, DOC_DRAFTS_LOCAL: '1' };
const py = (code, x = null) => python('skills/documentation/propositions.py', code, { args: x });

const T0 = '2026-12-20T00:00:00+00:00';
const words = (n, w = 'word') => Array(n).fill(w).join(' ');
const doc = (file, edits, extra = {}) => ({ session: 'aaaa1111', slug: file.replace(/\W+/g, '-'), summary: 'S', file: 'acme/widget:' + file, base: 'main',
  review: { runs: [{ verdict: 'pass', report: 'VERDICT: PASS', trips: [], clear: [], candidates: [], preexisting: [], at: T0 }] },
  created: T0, updated: T0, status: 'held', draft: 1, edits, ...extra });
const ED = [{ from: 'One two.', to: 'One, two.' }];
const shut = (decision, day = '20') => ({ at: `2026-12-${day}T00:00:00+00:00`, decision, note: '' });
const prop = (n, extra = {}) => ({ schema: 'proposition/1', n, title: 'Title ' + n, why: 'Because.', pairs: [], status: 'open', created: T0, updated: T0,
  sessions: ['aaaa1111'], documents: [doc('docs/a.md', ED)], ...extra });

const { ANIMALS, ANIMAL_NAMES, CUT, BULK } = py('{"ANIMALS": m.ANIMALS, "ANIMAL_NAMES": m.ANIMAL_NAMES, "CUT": m.CUT_WORDS, "BULK": m.BULK_WORDS}');

test('the animals: each once, well over the propositions open at a time, valid in both languages', () => {
  assert.ok(ANIMALS.length >= 105, 'only ' + ANIMALS.length);
  assert.equal(new Set(ANIMALS).size, ANIMALS.length);
  for (const a of ANIMALS) {
    assert.match(ANIMAL_NAMES[a] || '', /^[a-z][a-z0-9 -]{0,30}$/, 'missing animal_name for ' + a);
  }
  const { window } = makeWindow();
  runLib(window, 'lib/kits/matters.js', 'lib/kits/propositions.js');
  const bad = ['', '🎯', '🦉🦉', 'owl', '👀', null], props = [...ANIMALS, ...bad].map((animal) => prop(1, { animal }));
  const want = props.map((p, i) => i < ANIMALS.length ? [] : ['animal is one animal emoji']);
  assert.deepEqual(props.map((p) => Array.from(window.Propositions.check(p))), want);
  assert.deepEqual(py('[m.errors(p, lambda _: [], lambda _: []) for p in args]', props), want);
  assert.deepEqual(Object.assign({}, window.Propositions.matter(prop(7, { animal: '🦉', animal_name: 'owl' })).proposition).animal, '🦉');
  assert.equal(Object.assign({}, window.Propositions.matter(prop(7, { animal: '🦉', animal_name: 'owl' })).proposition).animal_name, 'owl');
});

test('no animal is a mark of the cast, a standing session, a program, an agent or a reply convention', () => {
  const files = ['docs/CONVERSATION.md', 'docs/QUALIFIED-WRITING.md', 'docs/house-policies.md', 'lib/kits/lists.js'].map((f) => at(f));
  const walk = (dir, ok) => { for (const n of readdirSync(dir)) { const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== '__pycache__') walk(p, ok); } else if (ok(p)) files.push(p); } };
  walk(at('skills/agents'), (p) => p.endsWith('.md'));
  walk(at('skills/default'), () => true);
  walk(at('skills/hooks'), (p) => /\.(py|sh|json)$/.test(p));
  walk(at('skills'), (p) => p.endsWith('SKILL.md'));
  // The cast, the standing sessions and the programs are declared in the
  // private repository, read where a checkout is beside this one.
  if (privateRoot && existsSync(join(privateRoot, '.web-tools.json'))) files.push(join(privateRoot, '.web-tools.json'));
  if (privateDir('cast')) walk(privateDir('cast'), (p) => p.endsWith('.md'));
  for (const f of files) { const text = readFileSync(f, 'utf8'); for (const a of ANIMALS) assert.ok(!text.includes(a), a + ' is used in ' + f); }
  // And by name, so the check holds without that checkout: Bashō.
  for (const used of ['🐸']) assert.ok(!ANIMALS.includes(used), used);
});

test('the tags: policy, new and fix from the categories, bulk from the net words of every document, and the tool from their size', () => {
  const tags = (pairs, ...docs) => py('m.tags(args)', prop(1, { pairs, documents: docs }));
  assert.deepEqual(tags([], doc('a.md', ED)), []);
  assert.deepEqual(tags(['descriptive-clarify'], doc('a.md', ED)), []);
  assert.deepEqual(tags(['prescriptive-clarify'], doc('a.md', ED)), ['rule']);
  assert.deepEqual(tags(['descriptive-correct', 'prescriptive-new'], doc('a.md', ED)), ['rule', 'new', 'fix'], 'in one order whatever the record\'s');
  const net = (n, f = 'a.md') => doc(f, [n < 0 ? { from: words(-n + 1), to: 'word' } : { from: 'word', to: words(n + 1) }]);
  assert.deepEqual([tags([], net(1 - CUT)), tags([], net(-CUT)), tags([], net(BULK - 1)), tags([], net(BULK))], [[], [], [], ['bulk']]);
  const tool = (...docs) => py('m.tool(args)', prop(1, { pairs: [], documents: docs }));
  assert.equal(tool(net(-CUT + 5), net(-5, 'b.md')), '🪓', 'summed over the documents');
  assert.equal(tool(net(1 - CUT)), '🪛');
  assert.deepEqual(tags([], net(BULK), net(-BULK, 'b.md')), []);
  assert.deepEqual(tags([], { ...doc('n.md'), edits: undefined, new: true, content: words(BULK) }), ['bulk'], 'a new document is all added');
  assert.deepEqual([tags(['prescriptive-new'], net(BULK)), tags(['prescriptive-new'], net(-CUT))], [['rule', 'new'], ['rule', 'new']], 'new goes without bulk');
  assert.equal(tool(doc('lists/x.json', [{ item: 'i', from: { text: 'T', note: words(CUT + 1) }, to: { text: 'T', note: 'word' } }])), '🪓', 'a list entry');
  assert.deepEqual(tags([], net(1), { ...net(-CUT, 'b.md'), status: 'closed', closed: shut('Moved') }), [], 'a document moved away does not count');
});

test('a tool is one answer in the caption and in the app: a cut first, none for new or mostly added text, then by size', () => {
  const { window } = makeWindow();
  runLib(window, 'lib/kits/word-counts.js');
  const W = window.WordCounts;
  const w = (n, x) => Array.from({ length: n }, (_, i) => x + i).join(' ');
  const cases = [
    [[doc('a.md', [{ from: w(40, 'a'), to: w(20, 'b') }])], '🪓'],
    [[doc('a.md', [{ from: w(50, 'a'), to: w(50, 'b') }])], '🪛'],
    [[doc('a.md', [{ from: w(50, 'a'), to: w(51, 'b') }])], '⚒️'],
    [[doc('a.md', [{ from: 'x', to: 'x ' + w(101, 'b') }])], ''],
    [[doc('a.md', [{ from: 'x', to: 'x ' + w(100, 'b') }])], '🪛'],
    [[{ ...doc('n.md'), edits: undefined, new: true, content: w(5, 'n') }], ''],
    [[doc('a.md', [{ from: w(60, 'a'), to: w(120, 'b') }])], '⚒️'],
    [[doc('a.md', [{ from: 'x', to: 'x' }])], ''],
  ];
  for (const [documents, want] of cases) {
    const sum = documents.flatMap((d) => W.edits(d)).reduce((t, e) => ({ removed: t.removed + e.removed, added: t.added + e.added }), { removed: 0, added: 0 });
    assert.equal(W.tool({ ...sum, isNew: documents.some((d) => d.new) })?.glyph || '', want);
    assert.equal(py('m.tool(args)', prop(1, { documents })), want);
  }
});

test('the caption: the animal and the italic title link, its marks escaped, documents are counted once', () => {
  const cap = (p) => py('m.caption(args, "U", "D", "M")', p);
  assert.equal(cap(prop(3, { animal: '🦉', title: 'Name `a_b` and a*b [x]', pairs: ['prescriptive-new'] })), '[🦉 *Name `a_b` and a\\*b \\[x\\]*](U) [📄1](D) 🪛 `rule` `new`');
  assert.equal(cap(prop(3, { documents: [] })), '[M *Title 3*](U) [📄0](D)');
  const gone = (f, how) => ({ ...doc(f, ED), status: 'closed', closed: shut(how) });
  assert.match(cap(prop(3, { documents: [doc('a.md', ED), doc('b.md', ED), doc('a.md', ED), gone('c.md', 'Replaced')] })), /📄2/);
  assert.match(cap(prop(3, { status: 'dropped', closed: shut('dropped'), documents: [gone('a.md', 'discarded'), gone('b.md', 'Moved')] })), /📄1/, 'a dropped one counts what it proposed');
});

// A store of propositions with a remote, and doc-hold.py on it.
function sandbox(props, ids = {}) {
  const box = scratch('cap-'), { dir: work, origin, git } = scratchRepo({ origin: true, at: join(box, 'web-tools-private'), files: {
    '.web-tools.json': { 'doc-holds': 'doc-holds' }, 'doc-holds/.keep': '', 'propositions/ids.json': ids, ...Object.fromEntries(props.map((p) => [`propositions/${p.n}.json`, p])) } });
  const S = (w = work) => ['--store', join(w, 'doc-holds')];
  const run = (...a) => spawnSync('python3', ['-B', HOLD, ...a, ...S()], { cwd: work, env: ENV, encoding: 'utf8' });
  const ok = (...a) => { const r = run(...a); assert.equal(r.status, 0, a.join(' ') + '\n' + r.stderr); return r.stdout; };
  const no = (rx, ...a) => { const r = run(...a); assert.equal(r.status, 1, a.join(' ') + '\n' + r.stdout); assert.match(r.stderr, rx); };
  const get = (n) => { git('fetch', '-q', 'origin'); return JSON.parse(git('show', `origin/main:propositions/${n}.json`)); };
  const commits = () => { git('fetch', '-q', 'origin'); return +git('rev-list', '--count', 'origin/main'); };
  return { box, dir: work, origin, git, S, run, ok, no, get, commits };
}
const FR = ['--condition', 'c', '--spot', 's', '--taken', 'p: w'];
const FILE = (t) => ['matter', 'file', '--title', t, '--why', 'w', ...FR];

test('filing gives an animal no open proposition has; a closed one frees its animal, after those never used', async () => {
  const s = sandbox([prop(1, { animal: ANIMALS[0], documents: [] }), prop(2, { animal: ANIMALS[1], documents: [], status: 'dropped', closed: shut('dropped') })]);
  assert.match(s.ok(...FILE('Three')), new RegExp(`Proposition 3 \\(open\\): Three\\nAnimal: ${ANIMALS[2]} for proposition 3`));
  s.ok('matter', 'close', '3', 'dropped', 'No.');
  assert.equal(s.get(3).animal, ANIMALS[2], 'a closed proposition keeps its own');
  s.ok(...FILE('Four'));
  assert.equal(s.get(4).animal, ANIMALS[3]);
  // Several sessions at once: the push that loses counts again.
  const go = (k) => new Promise((res) => { const w = join(s.box, 'c' + k); s.git('clone', '-q', s.origin, w);
    const c = spawn('python3', ['-B', HOLD, ...FILE('At once ' + k), ...s.S(w)], { cwd: w, env: ENV }); let e = ''; c.stderr.on('data', (x) => { e += x; }); c.on('close', (code) => res([code, e])); });
  for (const [code, e] of await Promise.all([1, 2, 3, 4].map(go))) assert.equal(code, 0, e);
  const open = [1, 4, 5, 6, 7, 8].map((n) => s.get(n).animal);
  assert.equal(new Set(open).size, 6, open.join(' '));
  const free = (ps) => py('m.free_animal(args)', ps), all = ANIMALS.map((animal, i) => prop(i + 1, { animal }));
  assert.equal(free(all), null, 'none is free');
  const some = J(all); some[4] = { ...some[4], status: 'dropped', closed: shut('dropped', '22') }; some[9] = { ...some[9], status: 'released', closed: shut('released', '21') };
  assert.equal(free(some), ANIMALS[9], 'the one closed longest ago');
});
const J = (x) => JSON.parse(JSON.stringify(x));

test('matter animals: one commit gives each open proposition one; with none left, filing still works and says so', () => {
  const s = sandbox([prop(1), prop(2, { animal: ANIMALS[0], documents: [] }), prop(3, { documents: [], status: 'dropped', closed: shut('dropped') }), prop(4, { documents: [] })]);
  const was = s.commits(), out = s.ok('matter', 'animals');
  assert.equal(s.commits(), was + 1);
  assert.equal(out, `Animal: ${ANIMALS[1]} for proposition 1\nAnimal: ${ANIMALS[2]} for proposition 4\n`);
  assert.deepEqual(s.get(1), { ...prop(1), animal: ANIMALS[1], animal_name: ANIMAL_NAMES[ANIMALS[1]] }, 'and changes nothing else');
  assert.deepEqual([s.get(2).animal, s.get(3).animal], [ANIMALS[0], undefined]);
  s.no(/every open proposition has an animal/, 'matter', 'animals');
  assert.equal(s.commits(), was + 1);
  const full = sandbox(ANIMALS.map((animal, i) => prop(i + 1, { animal, documents: [] })));
  const n = ANIMALS.length + 1;
  assert.match(full.ok(...FILE('One too many')), new RegExp(`Animal: none for proposition ${n}, since every one is an open`));
  assert.ok(!('animal' in full.get(n)));
  full.no(/every animal is taken, and 1 open proposition\(s\) wait/, 'matter', 'animals');
  full.ok('matter', 'close', '5', 'dropped', 'No.');
  assert.equal(full.ok('matter', 'animals'), `Animal: ${ANIMALS[4]} for proposition ${n}\n`);
  const twice = sandbox([prop(1, { animal: '🦉', documents: [] }), prop(2, { animal: '🦉', documents: [] })]);
  twice.no(/🦉 is the animal of open propositions 1, 2/, 'matter', 'title', '1', 'New');
});

test('matter needs and matter title change one open proposition', () => {
  const s = sandbox([prop(1, { documents: [] }), prop(2, { documents: [] }), prop(3, { documents: [], status: 'dropped', closed: shut('dropped') })], { 'old-one': 2 });
  s.ok('matter', 'needs', '1', 'acme/widget#7,old-one,2');
  assert.deepEqual(s.get(1).needs, [{ pull: 'acme/widget#7' }, { proposition: 2 }]);
  s.ok('matter', 'needs', '1', '3');
  assert.deepEqual(s.get(1).needs, [{ proposition: 3 }], 'the new list replaces the old');
  s.ok('matter', 'needs', '1', 'none');
  assert.ok(!('needs' in s.get(1)));
  s.no(/9 is neither a pull request, owner\/repo#n, nor a proposition/, 'matter', 'needs', '1', '9');
  s.no(/needs is a list/, 'matter', 'needs', '1', '1');
  s.no(/needs is a list/, 'matter', 'needs', '1', 'widget#7');
  assert.match(s.ok('matter', 'title', 'old-one', 'A better name'), /Proposition 2 \(open\): A better name/);
  assert.equal(s.get(2).title, 'A better name');
  assert.match(s.git('log', '-1', '--format=%B', 'origin/main'), /titled A better name\n\nIt was: Title 2/);
  s.no(/title is one line of 80/, 'matter', 'title', '2', 'x'.repeat(81));
  s.no(/proposition 3 is already dropped/, 'matter', 'title', '3', 'x');
  s.no(/proposition title N TITLE/, 'matter', 'title', '2', 'Two', 'words');
});

test('a proposition records the role of the session that files it, or the one --role names, and matter role changes it', () => {
  const s = sandbox([prop(1, { role: 'words', documents: [] }), prop(2, { documents: [] })]);
  s.git('pull', '-q', 'origin', 'main');
  put(s.dir, { '.web-tools.json': { 'doc-holds': 'doc-holds', programs: [{ name: 'words', session: 'session_01W', past: ['session_00W'] }], standing: [{ name: 'bach', session: 'session_01B' }] } });
  s.git('commit', '-qam', 'roles'); s.git('push', '-q', 'origin', 'HEAD:main');
  const as = (id, ...a) => { ENV.CLAUDE_CODE_REMOTE_SESSION_ID = id && 'cse_' + id; try { return s.ok(...a); } finally { delete ENV.CLAUDE_CODE_REMOTE_SESSION_ID; } };
  as('01B', ...FILE('By the cast'));
  as('01W', ...FILE('By a program'));
  as('00W', ...FILE('By one who passed it on'));
  as('', ...FILE('By nobody'));
  as('01B', ...FILE('For another'), '--role', 'words');
  assert.deepEqual([3, 4, 5, 6, 7].map((n) => s.get(n).role), ['bach', 'words', undefined, undefined, 'words']);
  s.no(/no standing role is named 'word'; the roles are bach, words/, ...FILE('Typo'), '--role', 'word');
  as('01B', 'matter', 'title', '4', 'Renamed');
  assert.equal(s.get(4).role, 'words', 'a later change by another role leaves it');
  s.ok('matter', 'role', '1,2', 'bach');
  assert.deepEqual([s.get(1).role, s.get(2).role], ['bach', 'bach']);
  s.ok('matter', 'role', '1', 'none');
  assert.ok(!('role' in s.get(1)));
  s.no(/no standing role is named 'x'/, 'matter', 'role', '1', 'x');
  s.no(/proposition role N\[,N\] NAME\|none/, 'matter', 'role', '1');
});

test('role is checked by the same words in both languages, and a held document carries it', () => {
  const { window } = makeWindow();
  runLib(window, 'lib/kits/matters.js', 'lib/kits/propositions.js');
  const ps = ['words', 'drs-budget', '', 'Words', 'a b', null].map((role) => prop(1, { role }));
  const want = ps.map((p, i) => i < 2 ? [] : ['role is the name of one standing role']);
  assert.deepEqual(ps.map((p) => Array.from(window.Propositions.check(p))), want);
  assert.deepEqual(py('[m.errors(p, lambda _: [], lambda _: []) for p in args]', ps), want);
  assert.deepEqual(py('[[h["proposition"].get("role") for h in m.holds(p)] for p in args]', [ps[0], prop(1)]), [['words'], [null]]);
});

// cite.py from a copy of the files it reads, with a stand-in for `gh`.
test('cite.py proposition reads GitHub first, then a checkout with its date, and says what is missing where neither answers', () => {
  const s = sandbox([prop(1, { animal: '🦉', pairs: ['prescriptive-new'] }), prop(2, { animal: '🐢', status: 'released', closed: shut('released'), documents: [{ ...doc('a.md', ED), status: 'released', closed: shut('released') }] }), prop(3)],
    { 'aaaa1111-guide': 1, 'aaaa1111-split': [1, 3] });
  const place = (name) => { const w = join(s.box, name, 'web-tools');
    for (const f of ['python/cite.py', 'skills/default/cite_kinds.py', 'skills/default/cite-kinds.csv', 'skills/hooks/standing-sessions.py', 'skills/documentation/propositions.py', 'skills/inquiries/inquiry_text.py']) cpSync(at(f), join(w, f));
    return join(w, 'python/cite.py'); };
  const live = join(s.box, 'live'), bin = (name, body) => { const d = join(s.box, name); put(d, { gh: '#!/bin/sh\n' + body }); chmodSync(join(d, 'gh'), 0o755); return d; };
  put(live, { '1.json': prop(1, { animal: '🦉', title: 'Renamed today' }) });
  const up = bin('up', `f="\${2##*/propositions/}"; f="${live}/\${f%%\\?*}"; [ -f "$f" ] && cat "$f" || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }\n`);
  const down = bin('down', 'echo "gh: no token" >&2; exit 1\n');
  const cite = (script, b, ...a) => spawnSync('python3', ['-B', script, 'proposition', ...a], { encoding: 'utf8', env: { ...ENV, PATH: b + delimiter + process.env.PATH } });
  const alone = place('far/from/any'), beside = join(s.box, 'web-tools', 'python/cite.py');
  cpSync(join(s.box, 'far/from/any/web-tools'), join(s.box, 'web-tools'), { recursive: true });
  const docs = (n) => `https://mehrlander.github.io/web-tools/app/?view=props&group=matter&matter=${n}`, page = (n) => `https://mehrlander.github.io/web-tools/pages/matter.html#id=${n}`;

  let r = cite(beside, up, '1');
  assert.deepEqual([r.stdout, r.stderr], [`[🦉 *Renamed today*](${page(1)}) [📄1](${docs(1)}) 🪛\n`, ''], 'GitHub over the stale checkout');
  r = cite(beside, down, '1');
  assert.equal(r.stdout, `[🦉 *Title 1*](${page(1)}) [📄1](${docs(1)}) 🪛 \`rule\` \`new\`\n`);
  assert.match(r.stderr, /cite: read from .*web-tools-private as of \d{4}-\d\d-\d\dT.*, since GitHub: gh: no token/);
  assert.equal(cite(beside, down, 'aaaa1111-guide').stdout, cite(beside, down, '1').stdout, 'an old id');
  assert.equal(cite(beside, down, '2').stdout, `[🐢 *Title 2*](${page(2)}) [📄1](${page(2)}) 🪛\n`, 'a closed one, which the Props view does not list');
  r = cite(beside, down, '3', '--json');
  assert.equal(JSON.parse(r.stdout).link, `[🎯 *Title 3*](${page(3)}) [📄1](${docs(3)}) 🪛`);
  assert.match(r.stderr, /proposition 3 has no animal, so 🎯 stands in/);

  const fails = (rx, script, b, ...a) => { const x = cite(script, b, ...a); assert.deepEqual([x.status, x.stdout], [2, '']); assert.match(x.stderr, rx); };
  fails(/could not read 1\. GitHub: gh: no token; no mehrlander\/web-tools-private checkout beside this one/, alone, down, '1');
  fails(/could not read 9\. GitHub: gh: Not Found \(HTTP 404\); .*does not exist/, beside, up, '9');
  fails(/aaaa1111-split was split among 1, 3; give one/, beside, down, 'aaaa1111-split');
  fails(/ids\.json has no gone-one/, beside, down, 'gone-one');
  fails(/is not a number, or an old/, beside, down, 'No Such!');
  fails(/--text does not apply/, beside, down, '1', '--text', 'x');
});
