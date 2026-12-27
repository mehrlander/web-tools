// node/test/user-call-script.test.mjs
// The user-calls skill's script (skills/user-calls/user-call.py): the limits
// `add` holds each kind of call to, the edits it derives from two copies, how
// it prints an answer, and its reads and writes against a throwaway store: a
// bare origin and a clone parked on another branch, as in notes.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py as python } from './python.mjs';
import { GIT_ENV, git, gitWith, put, scratch, scratchRepo } from './scratch-git.mjs';

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'user-call.py');
// A documentation change is a doc release now, whose script holds a release to
// the limits this script once held a documentation call to, with its functions.
const RELEASE_SCRIPT = path.join(repoRoot, 'skills', 'documentation', 'doc-release.py');

const pyAt = (script, calls) => python(script, calls.map(([fn, a]) => [fn, ...a]));
const pyMany = (calls) => pyAt(SCRIPT, calls);
const py = (fn, ...args) => pyMany([[fn, args]])[0];
const lines = (answer, call) => py('answer_lines', answer, call ?? null);
// Rows of [what, call, words]: the call passes `check` when words is null, and
// otherwise one of its errors contains the words.
const verdicts = (rows, script = SCRIPT) => {
  const got = pyAt(script, rows.map(([, c]) => ['check', [c]]));
  rows.forEach(([what, , words], i) => (words === null
    ? assert.deepEqual(got[i], [], what)
    : assert.ok(got[i].some((e) => e.includes(words)), `${what}: ${JSON.stringify(got[i])}`)));
};

// A store holding `files` in user-calls/ on main, its clone on another branch,
// and `others` at their paths from the store's root (a notes/notes.jsonl).
function store(files = {}, others = {}) {
  const repo = scratchRepo({ origin: true, at: path.join(scratch('user-calls-'), 'store'), files: {
    '.web-tools.json': { 'user-calls': 'user-calls', programs: [{ name: 'content' }] }, 'user-calls/.keep': '',
    ...Object.fromEntries(Object.entries(files).map(([name, body]) => ['user-calls/' + name, body])), ...others } });
  repo.git('checkout', '-qb', 'claude/elsewhere');
  return repo.dir;
}
const run = (dir, args, input, env = GIT_ENV) => spawnSync('python3', ['-B', SCRIPT, ...args, '--store', path.join(dir, 'user-calls')],
  { env, encoding: 'utf8', input });
const onMain = (dir, name) => git(dir, 'show', `origin/main:user-calls/${name}`);

const DOC = {
  session: 'a710e806', slug: 'text-tools-tighten', kind: 'documentation',
  question: 'Apply 2 edits to docs/x.md?', brief: 'Cuts a repeated sentence.',
  file: 'mehrlander/web-tools:docs/x.md',
  edits: [{ from: 'Old one.', to: 'New one.', why: 'shorter' }, { from: 'Two.', to: '2.' }],
};
const DOC_ID = 'a710e806-text-tools-tighten';
const ANS = {
  answer: '1 confirmed, 1 discarded', note: 'Good cuts.', at: '2026-10-04T03:00:00Z', by: 'owner',
  target: 'call/test', commit: 'https://github.com/o/r/commit/c0ffee',
  decisions: [{ edit: 1, decision: 'confirmed' },
    { edit: 2, decision: 'discarded', note: 'Keep the second as it is.\nIt says why.' }],
  notes: [{ on: 'Tail.', note: 'Is this\n still true?' }],
};
const PATCH = '--- a/docs/x.md\n+++ b/docs/x.md\n@@ -1 +1 @@\n-Old one.\n+New one.\n';
const REC = {
  answer: '1 confirmed', at: 't', by: 'owner', call: `o/r:user-calls/${DOC_ID}.json`,
  decisions: [{ edit: 1, decision: 'confirmed' }], patch: PATCH, apply: 'session',
};
const DEC = {
  session: '2708d02c', slug: 'close-nine-prs', question: 'Close nine PRs?', brief: 'b',
  options: ['Close all', 'Keep some'], recommend: 'Close all', why: 'their work landed',
};
const FULL = {
  ...DEC, program: 'content', name: 'Nine Ghost PRs', addresses: 'Nine PRs stay open after their work landed on main.', size: 'XS', confidence: 'firm', reversible: true,
  depends_on: ['mehrlander/web-tools#870', '2708d02c-merge-886',
    'mehrlander/home:projects/budget-drs/tracker/tasks/grid-membership-cv0o2a.md'],
};
const PK = {
  session: '8be17d0e', slug: 'surfacing-mark-picks', kind: 'pick',
  question: "Which of these could become Surfacing's mark?", brief: 'Picks seed the drawn mark.',
  board: { q: ['gem', 'crystal', 'mine'], sets: ['game-icons'], color: '0891b2', group: 'loose' },
};
const IB = {
  ...PK, slug: 'model-diagram-picks', question: 'Which concepts should the Model diagram build on?',
  board: { ideas: 'mehrlander/web-tools@708efe810b89:docs/prototypes/model-diagram-ideas.json' },
};

test('a doc release is held to the limits a documentation call was', () => {
  const edit = DOC.edits[0];
  verdicts([
    ['a well-formed release', DOC, null],
    ['a ref on the file', { ...DOC, file: 'mehrlander/web-tools@dev:docs/x.md' }, null],
    ['a CSV file', { ...DOC, file: 'mehrlander/web-tools:docs/registries.csv' }, null],
    ['prose inside code', { ...DOC, file: 'mehrlander/web-tools@dev:skills/user-calls/user-call.py' }, 'markdown or CSV'],
    ['a file without a path', { ...DOC, file: 'mehrlander/web-tools' }, 'file'],
    ['no edits', { ...DOC, edits: [] }, 'edits'],
    ['an edit that changes nothing', { ...DOC, edits: [{ from: 'a', to: 'a' }] }, 'changes nothing'],
    ['an edit without a from', { ...DOC, edits: [{ to: 'a' }] }, 'from'],
    ['a long summary', { ...DOC, brief: 'b'.repeat(201) }, 'summary'],
    ['a new document with no edits', { ...DOC, new: true, edits: [], content: '# New\n' }, null],
    ['a new document with no content', { ...DOC, new: true, edits: [] }, 'content'],
    ['a new document with edits', { ...DOC, new: true }, 'new document'],
    ['an old document with no edits', { ...DOC, edits: [] }, '1 to 40'],
    ['a base ref', { ...DOC, file: 'mehrlander/web-tools@topic:docs/x.md', base: 'main' }, null],
    ['a base that is not a ref', { ...DOC, base: 'o/r@main:x' }, 'base'],
    ["an edit's notes, corrections, clarifications or neither", { ...DOC, edits: [{ ...edit, notes: [
      { kind: 'correct', text: 'the count was wrong' }, { kind: 'clarify', text: 'and it read as two claims' },
      { text: 'a note with no kind' }] }] }, null],
    ['a note of another kind', { ...DOC, edits: [{ ...edit, notes: [{ kind: 'tighten', text: 't' }] }] }, 'kind'],
    ['a note without text', { ...DOC, edits: [{ ...edit, notes: [{ kind: 'correct' }] }] }, 'text'],
    ['notes that are not a list', { ...DOC, edits: [{ ...edit, notes: 'fix it' }] }, 'notes'],
  ], RELEASE_SCRIPT);
});

test('check refuses a documentation call, which add refuses before it', () => {
  verdicts([['a documentation call', DOC, 'kind must be one of']]);
});

test('edits pairs the blocks of two copies so every from is text the old copy holds', () => {
  const old = '# T\n\nKeep.\n\nOld one.\n\nGone.\n\nTail.\n';
  const got = py('edits', old, '# T\n\nKeep.\n\nNew one.\n\nTail.\n\nAdded.\n');
  assert.equal(got.length, 2, 'a run that changed its block count is one edit, and an insertion another');
  assert.deepEqual(got[0], { from: 'Old one.\n\nGone.', to: 'New one.' });
  assert.ok(got.every((e) => old.includes(e.from)));
  assert.deepEqual(got.at(-1), { from: 'Tail.', to: 'Tail.\n\nAdded.' }, 'an insertion at the end takes its neighbour');
});

// Frontmatter pairs by property: an edit to one field is that field alone, and
// the title under the closing fence is a block of its own though no blank
// line parts them. lib/kits/md-diff.js splits the same way, so the page draws
// the edit as the block it is.
const FRONT = '---\ntitle: "The pool"\nstatus: current\nsummary: "Account 447 took in $94.1M, and DRS spent it."\n---\n# The pool\n\nBody text.\n';

test('frontmatter is a block per property, and a summary-only change one edit, the summary alone', () => {
  const next = FRONT.replace('$94.1M, and DRS spent it.', '$94.1M. DRS spent it all.');
  const [db, got, spans] = pyMany([['doc_blocks', [FRONT]], ['edits', [FRONT, next]], ['spans_of', [{ edits: py('edits', FRONT, next) }, next, FRONT]]]);
  assert.deepEqual(db, [['---', 1, 1], ['title: "The pool"', 2, 2], ['status: current', 3, 3],
    ['summary: "Account 447 took in $94.1M, and DRS spent it."', 4, 4], ['---', 5, 5], ['# The pool', 6, 6], ['Body text.', 8, 8]]);
  assert.deepEqual(got, [{ from: 'summary: "Account 447 took in $94.1M, and DRS spent it."', to: 'summary: "Account 447 took in $94.1M. DRS spent it all."' }]);
  assert.deepEqual(spans.map((s) => s.lines), [[4, 4]], 'its span is the summary line');
  const wrapped = 'A paragraph wrapped at a narrow\nwidth, as the rest of the file is.\n\nAnother one wrapped at the same\nnarrow width as the first.\n';
  const long = (t) => t.replace('DRS spent it', 'DRS spent it from the pool in 2019-21, which matches the spending under the expenditure authority') + '\n' + wrapped;
  const e = py('edits', long(FRONT), long(next));
  assert.deepEqual(py('wrap_warnings', { edits: e }, long(next), py('spans_of', { edits: e }, long(next))), [],
    'a long field is not a paragraph left unwrapped');
});

test('a property added, removed or split pairs without a blank line, so each edit applies back to the new copy', () => {
  const nexts = [
    FRONT.replace('status: current\n', 'status: current\nowner: DRS\n'),
    FRONT.replace('status: current\n', ''),
    FRONT.replace('status: current\n', 'status: living\nowner: DRS\n'),
    FRONT.replace('title: "The pool"', 'title: "A pool"').replace('# The pool', '# A pool'),
  ];
  const all = pyMany(nexts.map((n) => ['edits', [FRONT, n]]));
  const spans = pyMany(nexts.map((n, k) => ['spans_of', [{ edits: all[k] }, n, FRONT]]));
  nexts.forEach((n, k) => {
    let t = FRONT;
    for (const e of all[k]) { assert.equal(t.split(e.from).length, 2, JSON.stringify(e)); t = t.replace(e.from, e.to); }
    assert.equal(t, n, JSON.stringify(all[k]));
    assert.ok(spans[k].every(Boolean), 'every edit has a span');
  });
  assert.deepEqual(all[0], [{ from: 'status: current', to: 'status: current\nowner: DRS' }]);
  assert.deepEqual(spans[0].map((s) => s.lines), [[4, 4]], 'an added property is its own line');
  assert.equal(all[3].length, 2, 'the title field and the heading are two edits');
});

test('a document without frontmatter splits into its blank-line blocks, as before', () => {
  const docs = ['---\n\nA rule opens this one.\n\n---\n# H\n', '---\nNo key here.\n---\n# H\n', '---\ntitle: never closed\n# H\n', '# H\n\nOne.\nStill one.\n\nTwo.\n'];
  const got = pyMany(docs.map((d) => ['blocks', [d]]));
  docs.forEach((d, k) => assert.deepEqual(got[k], d.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean), JSON.stringify(d)));
});

test('the script and md-diff split a document into the same blocks', () => {
  const win = {};
  new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits/md-diff.js'), 'utf8'))(win, undefined);
  const docs = [FRONT, FRONT.replace('---\n# The', '---\n\n# The'), '---\ntags:\n  - a\n  - b\n\n# comment\nname: x\n---\n# H\nPara.\n\nMore.\n',
    '---\n\nA rule opens this one.\n\n---\n# H\n', '---\ntitle: never closed\n# H\n', '# H\n\nOne.\n\nTwo.\n'];
  const got = pyMany(docs.map((d) => ['doc_blocks', [d]]));
  docs.forEach((d, k) => assert.deepEqual(win.mdDiff.blocks(d).map((b) => b.text), got[k].map((b) => b[0]), JSON.stringify(d)));
});

test("an answer prints its decisions, each edit's note line by line, and notes on other text", () => {
  const got = lines(ANS, DOC);
  assert.equal(got[0], '1 confirmed, 1 discarded  (owner 2026-10-04T03:00:00Z)  "Good cuts."');
  assert.equal(got[1], '  committed to call/test: https://github.com/o/r/commit/c0ffee');
  assert.equal(got[2], '  1. confirmed  (shorter)');
  assert.deepEqual(got.slice(3, 6), ['  2. discarded  (Two.)', '       Keep the second as it is.', '       It says why.']);
  assert.equal(got[6], '  on "Tail.": Is this still true?');
  assert.deepEqual(lines({ answer: 'Yes', at: 't', by: 'owner' }), ['Yes  (owner t)']);
  assert.equal(lines(REC, DOC)[1],
    '  not committed: a patch of 2 changed lines waits for a session (user-call.py patch a710e806-text-tools-tighten)');
  assert.deepEqual(lines({ answer: 'Adjust', then: 'return', note: 'split at 47', at: 't', by: 'owner' }),
    ['Adjust, then return (draft the change and file a new call before acting)  (owner t)  "split at 47"']);
});

test('the six fields that say what sort of call it is', () => {
  const task = { kind: 'task', ref: 'mehrlander/web-tools:tracker/tasks/pr-body-open-threads-z5o66p.md', label: 'Open threads' };
  verdicts([
    ['a call carrying all six', FULL, null],
    ['a call carrying none', DEC, null],
    ['a long name', { ...DEC, name: 'n'.repeat(25) }, 'name'],
    ['a long addresses', { ...DEC, addresses: 'a'.repeat(121) }, 'addresses'],
    ['an addresses of two lines', { ...DEC, addresses: 'one\ntwo' }, 'addresses'],
    ['an empty addresses', { ...DEC, addresses: ' ' }, 'addresses'],
    ["a size off the tracker's scale", { ...DEC, size: 'huge' }, 'size'],
    ['confidence with no recommendation', { ...DEC, recommend: null, confidence: 'firm' }, 'needs one'],
    ['a lean recommendation without a why', { ...DEC, why: '', confidence: 'lean' }, 'lean'],
    ['reversible that is not a boolean', { ...DEC, reversible: 'yes' }, 'reversible'],
    ['a dependency that is none of the three', { ...DEC, depends_on: ['after lunch'] }, 'depends_on'],
    ['more than six dependencies', { ...DEC, depends_on: Array(7).fill('o/r#1') }, 'depends_on'],
    ['a task link to a tracker task', { ...DEC, materials: [task] }, null],
    ['a task link to anything else', { ...DEC, materials: [{ ...task, ref: 'mehrlander/web-tools:docs/x.md' }] }, 'tracker/tasks'],
    ['a merge call rated without a recommend', { session: '2708d02c', slug: 'merge-7', kind: 'merge', pr: 'o/r#7',
      shipped: ['x'], confidence: 'lean', size: 'XS', reversible: true }, null],
  ]);
});

test('a chain, a tree, a glossary, views and materials name files at a ref', () => {
  const dec = { session: 'bb88ffa7', slug: 'topic-size', kind: 'decision', question: 'How big is a topic?',
    brief: "The key's size.", options: ["The key's reading", 'Finer'] };
  const ch = { design: 'mehrlander/web-tools-private@main:crazy8/templates/threaded', at: 'def',
    theme: 'mehrlander/web-tools-private@main:crazy8/takes/themes.json#compact' };
  const w = 'mehrlander/web-tools-private@main:calls/chain.json';
  const f = { kind: 'file', ref: 'mehrlander/web-tools-private@main:calls/cases/topic-size.md' };
  verdicts([
    ['a chain with a design, a block and a theme', { ...dec, chain: ch }, null],
    ['a chain without a theme', { ...dec, chain: { design: ch.design, at: ch.at } }, null],
    ["a chain's design without its ref", { ...dec, chain: { ...ch, design: 'mehrlander/x:templates/a' } }, 'chain.design'],
    ['a chain naming no block', { ...dec, chain: { ...ch, at: '' } }, 'chain.at'],
    ["a chain's theme with no name", { ...dec, chain: { ...ch, theme: 'mehrlander/x@main:themes.json' } }, 'chain.theme'],
    ['a chain with its own words', { ...dec, chain: { ...ch, words: w } }, null],
    ["a chain's words not at a ref", { ...dec, chain: { ...ch, words: 'calls/chain.json' } }, 'chain.words'],
    ['a glossary', { ...dec, glossary: w.replace('chain', 'glossary') }, null],
    ['a views file', { ...dec, views: w.replace('chain', 'views/topic-size') }, null],
    ['a decision tree', { ...dec, tree: w.replace('chain', 'tree') }, null],
    ['a tree not at a ref', { ...dec, tree: 'calls/tree.json' }, 'tree'],
    ['a views file that is not JSON', { ...dec, views: 'views/topic-size.md' }, 'views'],
    ['a glossary that is not JSON', { ...dec, glossary: 'mehrlander/x@main:glossary.md' }, 'glossary'],
    ['a material naming one of the answers', { ...dec, materials: [{ ...f, answer: dec.options[0] }] }, null],
    ['a material naming an answer the call lacks', { ...dec, materials: [{ ...f, answer: 'Close half' }] }, 'answer'],
    ['a material filed against a block', { ...dec, materials: [{ ...f, field: 'decide.paths[1]' }] }, null],
    ["a material's field that is not a path", { ...dec, materials: [{ ...f, field: 'The key' }] }, 'field'],
  ]);
});

test('a decision is a recommendation the owner takes or adjusts', () => {
  const ta = { session: 'bb88ffa7', slug: 'topic-size', kind: 'decision', question: 'Is reworking one part a new topic?',
    brief: 'The key says no.', recommend: 'No, same topic', why: 'it is the key as built' };
  const f = { kind: 'file', ref: 'mehrlander/web-tools-private@main:calls/cases/topic-size.md' };
  verdicts([
    ['a recommendation and no options', ta, null],
    ['neither', { ...ta, recommend: '' }, 'takes it or adjusts it'],
    ['a recommendation too long for its button', { ...ta, recommend: 'r'.repeat(21) }, '20'],
    ['a material showing what Take approves', { ...ta, materials: [{ ...f, answer: 'Take' }] }, null],
    ['a material naming any other answer', { ...ta, materials: [{ ...f, answer: 'Adjust' }] }, 'is Take'],
    ["an older call's options", { ...ta, options: ['Yes', 'No'], recommend: 'No' }, null],
  ]);
});

test('a pick call carries a board of searches or an idea board pinned to a commit', () => {
  verdicts([
    ['a well-formed pick call', PK, null],
    ['a board with no searches', { ...PK, board: { q: [] } }, 'board.q'],
    ['a search with a comma, since the board splits on commas', { ...PK, board: { q: ['gem, crystal'] } }, 'board.q'],
    ['an unknown source', { ...PK, board: { ...PK.board, src: 'unsplash' } }, 'board.src'],
    ['a tint with its #', { ...PK, board: { ...PK.board, color: '#0891b2' } }, 'board.color'],
    ['an unknown grouping', { ...PK, board: { ...PK.board, group: 'huge' } }, 'board.group'],
    ['a recommendation', { ...PK, recommend: 'gem' }, 'the answer is the picks'],
    ['a pick call on an idea board', IB, null],
    ['an idea board pinned to a branch', { ...IB, board: { ideas: 'mehrlander/web-tools@main:docs/x.json' } }, 'board.ideas'],
    ['an idea board with searches beside it', { ...IB, board: { ...IB.board, q: ['gem'] } }, 'board.ideas'],
  ]);
  assert.deepEqual(lines({ answer: 'Picked', at: 't', by: 'owner',
    picks: [{ id: 'iconify game-icons:crystal-shine', href: 'https://x/crystal-shine/' }] }),
  ['Picked  (owner t)', '  iconify game-icons:crystal-shine  https://x/crystal-shine/']);
  assert.deepEqual(lines({ answer: 'Picked', at: 't', by: 'owner', picks: [{ id: 'idea 2 Build it up', href: '' }],
    notes: [{ on: 'idea 2 Build it up', note: 'frames too small' }] }),
  ['Picked  (owner t)', '  on "idea 2 Build it up": frames too small', '  idea 2 Build it up']);
});

test('add refuses a merge call before looking for a store', () => {
  const r = spawnSync('python3', ['-B', SCRIPT, 'add', '--store', path.join(scratch(), 'no-such-store')],
    { encoding: 'utf8', input: JSON.stringify({ session: '2708d02c', slug: 'merge-7', kind: 'merge', pr: 'o/r#7' }) });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /a merge is not a call/);
});

test('add refuses a documentation call before looking for a store', () => {
  const r = spawnSync('python3', ['-B', SCRIPT, 'add', '--store', path.join(scratch(), 'no-such-store')],
    { encoding: 'utf8', input: JSON.stringify(DOC) });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /a documentation change is not a user call/);
});

test('add writes the call to main, whatever branch the checkout is on, and leaves the working tree alone', () => {
  const dir = store();
  // FULL's task wait is a call from before tasks were retired; a new call
  // may not name one, but one already on main keeps it when refiled.
  const NEW = { ...FULL, depends_on: FULL.depends_on.filter((x) => !x.includes('/tracker/tasks/')) };
  const retired = run(dir, ['add'], JSON.stringify(FULL));
  assert.notEqual(retired.status, 0, 'a new call may not name a tracker task');
  assert.match(retired.stderr, /tracker tasks are retired/);
  const r = run(dir, ['add'], JSON.stringify(NEW));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'user-calls/2708d02c-close-nine-prs.json');
  const c = JSON.parse(onMain(dir, '2708d02c-close-nine-prs.json'));
  assert.equal(c.schema, 'user-call/1');
  assert.equal(c.status, 'open');
  assert.equal(git(dir, 'branch', '--show-current').trim(), 'claude/elsewhere');
  assert.equal(existsSync(path.join(dir, 'user-calls', '2708d02c-close-nine-prs.json')), false);

  const taken = run(dir, ['add'], JSON.stringify({ ...NEW, slug: 'close-four-tasks' }));
  assert.notEqual(taken.status, 0, 'a second open call may not take a name already in use');
  assert.match(taken.stderr, /2708d02c-close-nine-prs/);
  const again = run(dir, ['add'], JSON.stringify(FULL));
  assert.equal(again.status, 0, 're-adding the same call keeps its own name');
  assert.equal(JSON.parse(onMain(dir, '2708d02c-close-nine-prs.json')).created, c.created, 'and its created stamp');

  const listed = run(dir, ['list', '2708d02c']);
  assert.equal(listed.stdout, '2708d02c-close-nine-prs: Close nine PRs?\n');
});

test('answers prints the notes on the call after its answers, at any repo or ref, and list is unchanged', () => {
  const at = (about, extra) => JSON.stringify({ id: 'n' + about.length, at: '2026-11-28T0' + extra.h + ':00:00Z',
    author: extra.by || 'owner', about, text: extra.text, ...(extra.vote !== undefined ? { vote: extra.vote } : {}) });
  const notes = [
    at(`mehrlander/web-tools-private@claude/x:user-calls/${DOC_ID}.json`, { h: 3, text: 'Second.', vote: 'down' }),
    at(`mehrlander/web-tools-private:user-calls/${DOC_ID}.json`, { h: 1, text: 'Take it.\nBut name the file.', vote: 'up' }),
    at('mehrlander/web-tools-private:user-calls/a710e806-other.json', { h: 2, text: 'Not this call.' }),
    at(`mehrlander/web-tools-private:user-calls/${DOC_ID}.json`, { h: 4, by: 'gemini', text: 'No vote.' }),
  ].join('\n') + '\n';
  const dir = store({ [`${DOC_ID}.json`]: JSON.stringify({ ...DOC, id: DOC_ID, status: 'open' }) }, { 'notes/notes.jsonl': notes });
  const out = run(dir, ['answers', DOC_ID]);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, [`user-call: no answers for ${DOC_ID}`,
    'Note  (owner 2026-11-28T01:00:00Z)  votes up', '  Take it.', '  But name the file.',
    'Note  (owner 2026-11-28T03:00:00Z)  votes down', '  Second.',
    'Note  (gemini 2026-11-28T04:00:00Z)', '  No vote.', ''].join('\n'));
  assert.equal(run(dir, ['list']).stdout, `${DOC_ID}: Apply 2 edits to docs/x.md?\n`);
});

test('--store given as the checkout root is refused before anything is read', () => {
  const dir = store();
  const r = spawnSync('python3', ['-B', SCRIPT, 'list', '--store', dir], { env: GIT_ENV, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /checkout's root; pass its user-calls folder/);
});

test('without --store, the store is the folder a checkout declares as "user-calls"', () => {
  const dir = store({ [`${DOC_ID}.json`]: JSON.stringify({ ...DOC, id: DOC_ID, status: 'open' }) });
  const r = spawnSync('python3', ['-B', SCRIPT, 'list'],
    { env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: path.dirname(dir) }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${DOC_ID}: Apply 2 edits to docs/x.md?\n`);
  // A project two levels down, so the search for siblings stays inside the temporary folder.
  const bare = path.join(put(scratch('no-store-'), { 'project/.keep': '' }), 'project');
  const none = spawnSync('python3', ['-B', SCRIPT, 'list'],
    { env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: bare }, encoding: 'utf8' });
  assert.notEqual(none.status, 0);
  assert.match(none.stderr, /no checkout declares a user-call store/);
});

test('without --store, a worktree away from its main checkout finds the store beside that checkout', () => {
  const dir = store({ [`${DOC_ID}.json`]: JSON.stringify({ ...DOC, id: DOC_ID, status: 'open' }) });
  // The main checkout sits beside the store; its worktrees sit in a scratch
  // folder elsewhere, so a worktree's siblings are only other worktrees.
  const main = scratchRepo({ at: path.join(path.dirname(dir), 'project') }).dir;
  const away = path.join(scratch('scratch-'), 'worktrees');
  const wt = path.join(away, 'one');
  git(main, 'worktree', 'add', '-q', '-b', 'one', wt);
  git(main, 'worktree', 'add', '-q', '-b', 'two', path.join(away, 'two'));
  const r = spawnSync('python3', ['-B', SCRIPT, 'list'],
    { env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: wt }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${DOC_ID}: Apply 2 edits to docs/x.md?\n`);
});

test('link, answers and patch read the call and its answers from main', () => {
  const dir = store({
    [`${DOC_ID}.json`]: JSON.stringify({ ...DOC, id: DOC_ID }),
    [`${DOC_ID}.answers.jsonl`]: `${JSON.stringify(ANS)}\n${JSON.stringify(REC)}\n`,
    '8be17d0e-surfacing-mark-picks.json': JSON.stringify(PK),
    '8be17d0e-model-diagram-picks.json': JSON.stringify(IB),
  });
  assert.equal(run(dir, ['link', DOC_ID, '--at', 'mehrlander/web-tools@dev']).stdout.trim(),
    `https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools@dev:user-calls/${DOC_ID}.json`);
  assert.ok(run(dir, ['link', '8be17d0e-surfacing-mark-picks']).stdout
    .startsWith('https://mehrlander.github.io/web-tools/pages/image-board.html#user-call='));
  assert.ok(run(dir, ['link', '8be17d0e-model-diagram-picks']).stdout
    .startsWith('https://mehrlander.github.io/web-tools/app/?view=program&program=content&pick='));
  const missing = run(dir, ['link', 'a710e806-no-such-call']);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /no call a710e806-no-such-call on main/);

  const out = run(dir, ['answers', DOC_ID]).stdout;
  assert.ok(out.includes('2. discarded  (Two.)') && out.includes('Keep the second'), out);
  const patch = run(dir, ['patch', DOC_ID]);
  assert.equal(patch.status, 0, patch.stderr);
  assert.equal(patch.stdout, PATCH, 'the latest answer\'s patch, as git apply takes it');

  const committed = store({ [`${DOC_ID}.answers.jsonl`]: `${JSON.stringify(REC)}\n${JSON.stringify(ANS)}\n` });
  const refusal = run(committed, ['patch', DOC_ID]);
  assert.notEqual(refusal.status, 0, 'refused when the latest answer was committed');
  assert.match(refusal.stderr, /committed/);
});

test('close moves the call and its answers into closed/, and the store still reads it there', () => {
  const id = '2708d02c-close-nine-prs';
  const NEW = { ...FULL, depends_on: FULL.depends_on.filter((x) => !x.includes('/tracker/tasks/')) };
  const dir = store({ [`${id}.answers.jsonl`]: `${JSON.stringify(ANS)}\n` });
  assert.equal(run(dir, ['add'], JSON.stringify(NEW)).status, 0);
  const r = run(dir, ['close', id, 'Close all']);
  assert.equal(r.status, 0, r.stderr);
  const closed = JSON.parse(onMain(dir, `closed/${id}.json`));
  assert.deepEqual([closed.status, closed.closed.answer], ['closed', 'Close all']);
  assert.ok(onMain(dir, `closed/${id}.answers.jsonl`).includes('Good cuts.'), 'the answers move beside it');
  const live = git(dir, 'ls-tree', '--name-only', 'origin/main', 'user-calls/');
  assert.ok(!live.includes(`user-calls/${id}.json`) && !live.includes(`user-calls/${id}.answers.jsonl`), live);
  assert.equal(run(dir, ['list']).stdout, '', 'a closed call is no longer listed');
  assert.match(run(dir, ['answers', id]).stdout, /"Good cuts\."/, 'answers still reads a closed call');
});

// A git under which another writer lands `files` on the store's main at the
// script's first push, so that push loses.
function answeredMeanwhile(dir, files) {
  const other = path.join(scratch('other-'), 'store');
  git(path.dirname(other), 'clone', '-q', dir + '.git', other);
  put(other, files);
  return gitWith(`case " $* " in *" push "*) if [ ! -e "${other}/.git/landed" ]; then : > "${other}/.git/landed"
    ( cd "${other}" && "$GIT" add -A && "$GIT" commit -qm answer && "$GIT" push -q origin main ); fi;; esac`);
}
const OPEN = { ...DEC, id: '2708d02c-close-nine-prs', kind: 'decision', status: 'open', created: '2026-12-01T00:00:00+00:00' };
const LATE = JSON.stringify({ answer: 'B, go ahead', at: '2026-12-02T00:00:00Z', by: 'owner' }) + '\n';

test('an answer given while a session closes the call is kept, printed, and the call stays open', () => {
  const first = JSON.stringify({ answer: 'A question first', at: '2026-12-01T00:00:00Z', by: 'owner' }) + '\n';
  for (const had of ['', first]) {
    const dir = store({ [`${OPEN.id}.json`]: OPEN, ...(had ? { [`${OPEN.id}.answers.jsonl`]: had } : {}) });
    const env = answeredMeanwhile(dir, { [`user-calls/${OPEN.id}.answers.jsonl`]: had + LATE });
    const r = run(dir, ['close', OPEN.id, 'Withdrawn'], undefined, env);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /answered while it was being closed[^]*B, go ahead/);
    assert.ok(!r.stderr.includes('A question first'), 'an answer it had read is not news');
    assert.equal(onMain(dir, `${OPEN.id}.answers.jsonl`), (had + LATE).trim(), 'the answer is on main as it was given');
    assert.equal(JSON.parse(onMain(dir, `${OPEN.id}.json`)).status, 'open');
    // Closed again, with the answer read, it moves with the call.
    assert.equal(run(dir, ['close', OPEN.id, 'B']).status, 0);
    assert.match(run(dir, ['answers', OPEN.id]).stdout, /B, go ahead/);
  }
  // The same for a call that `add --replaces` closes.
  const dir = store({ [`${OPEN.id}.json`]: OPEN });
  const r = run(dir, ['add', '--replaces', OPEN.id], JSON.stringify({ ...DEC, slug: 'close-ten', program: 'content' }),
    answeredMeanwhile(dir, { [`user-calls/${OPEN.id}.answers.jsonl`]: LATE }));
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /B, go ahead/);
  assert.equal(JSON.parse(onMain(dir, `${OPEN.id}.json`)).status, 'open');
});

test('an answer that lands just after the call closed is read with the others, and moves back with it', () => {
  const dir = store({ [`closed/${OPEN.id}.json`]: { ...OPEN, status: 'closed' },
    [`closed/${OPEN.id}.answers.jsonl`]: JSON.stringify({ answer: 'Early', at: 't', by: 'owner' }) + '\n', [`${OPEN.id}.answers.jsonl`]: LATE });
  assert.match(run(dir, ['answers', OPEN.id]).stdout, /Early[^]*B, go ahead/);
  assert.equal(run(dir, ['add', '--keep-answers'], JSON.stringify({ ...DEC, program: 'content' })).status, 0);
  assert.equal(onMain(dir, `${OPEN.id}.answers.jsonl`).split('\n').length, 2);
});

test('another writer\'s commit at the same moment is kept, and the call still closes', () => {
  const dir = store({ [`${OPEN.id}.json`]: OPEN });
  const r = run(dir, ['close', OPEN.id, 'Close all'], undefined, answeredMeanwhile(dir, { 'user-calls/other.answers.jsonl': LATE }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `user-calls/closed/${OPEN.id}.json\n`);
  assert.equal(onMain(dir, 'other.answers.jsonl'), LATE.trim());
});

test('a store that git could not read is said to be unread, and never listed as empty', () => {
  const dir = store({ [`${OPEN.id}.json`]: OPEN });
  const said = 'fatal: unable to access the remote';
  const down = (word) => gitWith(`case " $* " in *" ${word} "*) echo "${said}" >&2; exit 128;; esac`);
  for (const args of [['list'], ['brief'], ['answered', '--since', '2026-01-01T00:00:00Z']]) {
    const r = run(dir, args, undefined, down('archive'));
    assert.notEqual(r.status, 0, args[0] + ': ' + r.stdout);
    assert.ok(r.stderr.includes(said) && !r.stdout, args[0]);
  }
  const one = run(dir, ['answers', OPEN.id], undefined, down('show'));
  assert.notEqual(one.status, 0);
  assert.ok(one.stderr.includes(said), one.stderr);
  // A folder that is not there yet is empty, and the first call makes it.
  const fresh = store();
  git(fresh, 'checkout', '-q', 'main'); git(fresh, 'rm', '-q', 'user-calls/.keep'); git(fresh, 'commit', '-qm', 'none'); git(fresh, 'push', '-q', 'origin', 'main');
  assert.equal(run(fresh, ['list']).status, 0);
  assert.equal(run(fresh, ['add'], JSON.stringify({ ...DEC, program: 'content' })).status, 0);
});

test('a push that is refused ends with git\'s reason, and no talk of a race', () => {
  const dir = store({ [`${OPEN.id}.json`]: OPEN });
  const r = run(dir, ['close', OPEN.id, 'B'], undefined,
    gitWith('case " $* " in *" push "*) echo "remote: Permission denied. 403" >&2; exit 1;; esac'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the push to main failed: remote: Permission denied\. 403/);
});

test('one file that is not JSON is named and hides no other call', () => {
  const dir = store({ [`${OPEN.id}.json`]: OPEN, '11111111-bad.json': '<<<<<<< HEAD\n{}' });
  const r = run(dir, ['list']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${OPEN.id}: Close nine PRs?\n`);
  assert.match(r.stderr, /11111111-bad\.json/);
  assert.match(run(dir, ['close', '11111111-bad', 'B']).stderr, /11111111-bad\.json on main is not valid JSON/);
});

test('a call that is answered or closed is not written over', () => {
  const ask = (question) => JSON.stringify({ ...DEC, program: 'content', question });
  const dir = store({ [`${OPEN.id}.json`]: OPEN, [`${OPEN.id}.answers.jsonl`]: LATE });
  const other = run(dir, ['add'], ask('Delete the old folder?'));
  assert.equal(other.status, 1);
  assert.match(other.stderr, /already has 1 answer\(s\), the latest 'B, go ahead'[^]*--keep-answers/);
  assert.equal(run(dir, ['add', '--keep-answers'], ask('Close ten PRs?')).status, 0);

  assert.equal(run(dir, ['close', OPEN.id, 'B', 'done']).status, 0);
  const twice = run(dir, ['close', OPEN.id, 'Withdrawn']);
  assert.equal(twice.status, 1);
  assert.match(twice.stderr, /already closed: B \(/);
  const kept = JSON.parse(onMain(dir, `closed/${OPEN.id}.json`));
  assert.deepEqual([kept.closed.answer, kept.closed.note], ['B', 'done']);

  // Filed again from its own closed JSON, it is an open call under its own id.
  assert.equal(run(dir, ['add', '--keep-answers'], JSON.stringify({ ...kept, program: 'content' })).status, 0);
  const again = JSON.parse(onMain(dir, `${OPEN.id}.json`));
  assert.deepEqual([again.status, again.id, 'closed' in again], ['open', OPEN.id, false]);
  assert.equal(run(dir, ['add'], JSON.stringify({ ...again, slug: 'another', program: 'content' })).status, 0);
  assert.equal(JSON.parse(onMain(dir, '2708d02c-another.json')).id, '2708d02c-another');
});

test('a corrected call takes over the name of the one it replaces', () => {
  const dir = store();
  const NEW = { ...DEC, program: 'content', name: 'Unused features' };
  assert.equal(run(dir, ['add'], JSON.stringify(NEW)).status, 0);
  const fixed = JSON.stringify({ ...NEW, slug: 'unused-2' });
  assert.match(run(dir, ['add'], fixed).stderr, /is already 2708d02c-close-nine-prs's/);
  const r = run(dir, ['add', '--replaces', '2708d02c-close-nine-prs'], fixed);
  assert.equal(r.status, 0, r.stderr);
});

test('a flag the command lacks, a missing word and an unknown id are refused with nothing written', () => {
  const dir = store({ [`${OPEN.id}.json`]: OPEN });
  const refused = (args, words) => { const r = run(dir, args); assert.equal(r.status, 1, args.join(' ') + r.stdout); assert.match(r.stderr, words); assert.ok(!r.stderr.includes('Traceback'), r.stderr); };
  refused(['close', OPEN.id, 'B', '--note', 'Landed'], /close has no --note; its flags are --by/);
  refused(['list', '--sesion', 'x'], /list has no --sesion/);
  refused(['answers'], /answers takes <id>/);
  refused(['close', OPEN.id], /close takes <id> <answer>/);
  refused(['answers', '2708d02c-close-nine-prz'], /no call 2708d02c-close-nine-prz on main/);
  const bare = spawnSync('python3', ['-B', SCRIPT, 'close', OPEN.id, 'B', '--by'], { env: GIT_ENV, encoding: 'utf8' });
  assert.match(bare.stderr, /user-call: --by takes a value/);
  assert.equal(JSON.parse(onMain(dir, `${OPEN.id}.json`)).status, 'open');
});

test('consultation alone and a request alongside an owner decision', () => {
  const call = { session: '0123abcd', slug: 'review', kind: 'decision', question: 'Where should the work go?',
    brief: 'Two inquiries overlap.', purpose: 'consultation', related_inquiries: ['one-abc123', 'two-def456'],
    consultation: { request: 'Review the split', invitees: [{ to: 'Code', question: 'Which boundaries?' }] } };
  verdicts([
    ['consultation only', call, null],
    ['decision with consultation', { ...call, purpose: 'decision', recommend: 'Separate' }, null],
    ['missing request', { ...call, consultation: {} }, 'consultation needs a request'],
    ['empty invitation', { ...call, consultation: { request: 'Check', invitees: [{}] } }, 'invitees'],
    ['bad inquiry', { ...call, related_inquiries: ['bad'] }, 'related_inquiries'],
    ['accidental answer', { ...call, options: ['Yes', 'No'] }, 'no answer options'],
  ]);
});
