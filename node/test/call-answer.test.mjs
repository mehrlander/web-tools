// kits/call-answer.js: answering a held documentation release, for the Docs
// view's Held tab and the viewer's Preview alike.
//
// What can go wrong is an answer line that says something other than what the
// owner decided: an edit staged in the wrong place or twice, a patch carrying
// an edit that was discarded, a summary that miscounts, or the line written
// somewhere doc-release.py's `decisions` does not look.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot, withReads } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const src = readFileSync(path.join(repoRoot, 'lib/kits/call-answer.js'), 'utf8');
const addr = readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8');
const load = (window = {}) => {
  new Function('window', addr)(window);
  new Function('window', src)(window);
  return { A: window.CallAnswer, window };
};

const BASE = 'A first paragraph.\n\nThe second   paragraph,\nwrapped.\n\nA third.\n';

test('an edit is found exactly, or across any run of whitespace, and once', () => {
  const { A } = load();
  assert.deepEqual(A.spans(BASE, 'A third.'), [[BASE.indexOf('A third.'), BASE.indexOf('A third.') + 8]]);
  assert.equal(A.spans(BASE, 'The second paragraph, wrapped.').length, 1, 'a re-wrap is still the same text');
  assert.equal(A.spans(BASE, 'A ').length, 2);
  assert.deepEqual(A.spans(BASE, '   '), [], 'blank text is found nowhere');
  const long = Array.from({ length: 60000 }, (_, i) => 'word' + i), at = 'Before. '.length;
  assert.deepEqual(A.spans('Before. ' + long.join('\n') + ' After.', long.join(' ')), [[at, at + long.join(' ').length]], 'a passage of any length');
  assert.deepEqual(A.spans('Before. ' + long.join('\n'), long.join(' ') + ' gone'), [], 'and one that is not there is not found');
});

test('each edit gets its standing in the text, and only the staged go in', () => {
  const { A } = load();
  const edits = [
    { from: 'A first paragraph.', to: 'The first paragraph.' },   // staged
    { from: 'gone text', to: 'A third.' },                         // applied: the file already says it
    { from: 'gone text', to: 'never written' },                    // stale
    { from: 'A ', to: 'An ' },                                     // ambiguous: twice
  ];
  const { text, status } = A.stage(BASE, edits);
  assert.deepEqual(status, ['staged', 'applied', 'stale', 'ambiguous']);
  assert.match(text, /^The first paragraph\./);
  assert.match(text, /A third\./);
});

test('two edits that touch end to end both stage, neither is an overlap', () => {
  const { A } = load();
  assert.deepEqual(
    A.stage('A first paragraph.\n\nB', [{ from: 'A first paragraph.', to: 'X' }, { from: '\n\nB', to: 'Y' }]),
    { text: 'XY', status: ['staged', 'staged'] });
});

test('two edits over the same words: the later one in the file is staged, the other overlaps', () => {
  const { A } = load();
  const { text, status } = A.stage(BASE, [{ from: 'first paragraph.', to: 'x' }, { from: 'A first', to: 'y' }]);
  assert.deepEqual(status, ['staged', 'overlap']);
  assert.equal(text, BASE.replace('first paragraph.', 'x'), 'and does not go in');
});

test('the text a patch is cut from carries the confirmed edits and nothing else', () => {
  const { A } = load();
  const edits = [{ from: 'A first paragraph.', to: 'One.' }, { from: 'A third.', to: 'Three.' }];
  const next = A.withConfirmed(BASE, edits, ['discarded', 'confirmed']);
  assert.match(next, /A first paragraph\./, 'the discarded edit is not in it');
  assert.match(next, /Three\.\n$/);
  assert.equal(A.withConfirmed(BASE, edits, ['open', 'open']), BASE, 'nothing confirmed, nothing changed');
});

test('the summary counts each decision in one fixed order', () => {
  const { A } = load();
  assert.equal(A.summary(['discarded', 'confirmed', 'stale', 'confirmed']), '2 confirmed, 1 discarded, 1 stale');
  assert.equal(A.summary([]), '');
});

test('the answer line holds the summary, the decisions and what was passed with them, notes only when there are some', () => {
  const { A } = load();
  const e = A.entry({ decisions: [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'discarded', note: 'too strong' }],
                      note: '  thanks  ', call: 'o/r:user-calls/x.json', file: 'o/r:docs/a.md', patch: 'diff', apply: 'session' });
  assert.equal(e.answer, '1 confirmed, 1 discarded');
  assert.equal(e.note, 'thanks');
  assert.equal(e.decisions[1].note, 'too strong', "an edit's own note goes with its decision");
  assert.ok(!Number.isNaN(Date.parse(e.at)));
  assert.deepEqual(Object.keys(e), ['answer', 'note', 'at', 'call', 'file', 'decisions', 'patch', 'apply']);
  assert.deepEqual(A.entry({ decisions: [], call: 'c', file: 'f', notes: [{ on: 'x', note: 'y' }] }).notes, [{ on: 'x', note: 'y' }]);
});

test("a call's document is read where its address says, at main when it names no ref", () => {
  const { A } = load();
  assert.deepEqual({ ...A.fileOf({ file: 'mehrlander/web-tools@main:docs/CONVERSATION.md' }) },
    { repo: 'mehrlander/web-tools', ref: 'main', path: 'docs/CONVERSATION.md' });
  assert.equal(A.fileOf({ file: 'o/r:a/b.md' }).ref, 'main');
  assert.equal(A.fileOf({ file: 'nonsense' }), null);
});

// ── Writing the answer ──────────────────────────────────────────────────
// The owner's answer is lost, doubled or put over someone else's where a write
// is refused, races another, or its reply never comes.
const LOG = 'me/store:user-calls/x-call.answers.jsonl', PR_AT = { repo: 'o/r', n: 7 };
const page = (files = {}, answers = {}) => {
  const said = [], toasts = [];
  const gh = fakeGH({ files, answers: { '/user': { login: 'owner' },
    'POST issues/7/comments': (r) => { said.push(r.body.body); return { html_url: 'c' }; }, ...answers } });
  const { A, window } = load(withReads({ GH: gh.GH, TOKEN: 't', Alpine: { store: () => (...t) => toasts.push(t[1]) } }));
  loadKit('last-write', { window });
  const send = (o = {}) => A.postAnswer({ repo: 'me/store', ref: 'main', path: 'user-calls/x-call.answers.jsonl', entry: { answer: 'Take', at: 't' },
    pr: A.prOf(PR_AT.repo + '#' + PR_AT.n), comment: 'Answer: Take', ...o });
  const log = () => String(gh.files[LOG] ?? gh.files['me/store@main:user-calls/x-call.answers.jsonl'] ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l).answer);
  return { gh, A, send, log, said, toasts, window };
};

test('an answer is one line beside the call, then one comment on its pull request', async () => {
  const { send, log, said } = page();
  assert.equal((await send()).by, 'owner');
  assert.deepEqual([log(), said], [['Take'], ['Answer: Take']]);
});

test('a refused write says so and tells the pull request nothing; sent again, it is one line and one comment', async () => {
  let refuse = 403;
  const { send, log, said } = page({}, { 'PUT contents/**': () => (refuse || undefined) });
  await assert.rejects(send(), /403/);
  assert.deepEqual([log(), said], [[], []]);
  refuse = null;
  await send();
  assert.deepEqual([log(), said], [['Take'], ['Answer: Take']]);
});

test('a line that landed in between is kept under the answer', async () => {
  let raced = false;
  const { gh, send, log } = page({ [LOG]: JSON.stringify({ answer: 'Message' }) + '\n' }, { 'PUT contents/**': () => {
    if (!raced) { raced = true; gh.files[LOG] += JSON.stringify({ answer: 'Elsewhere' }) + '\n'; }
  } });
  await send();
  assert.deepEqual(log(), ['Message', 'Elsewhere', 'Take']);
});

test('an answer given elsewhere since the page read the call is not answered over', async () => {
  const { send, log, said } = page({ [LOG]: JSON.stringify({ answer: 'Adjust' }) + '\n' });
  await assert.rejects(send({ seen: 0 }), (e) => e.answered && /answered since this page read it: Adjust/.test(e.message));
  assert.deepEqual([log(), said], [['Adjust'], []]);
});

test('a connection dropped after the write landed is an answer sent; one dropped before it is not', async () => {
  let landed = true;
  const { gh, send, log, said } = page({}, { 'PUT contents/**': (r) => {
    if (landed) gh.files[LOG] = Buffer.from(r.body.content, 'base64').toString();
    return 0;
  } });
  await send();
  assert.deepEqual([log(), said.length], [['Take'], 1]);
  landed = false;
  await assert.rejects(send({ entry: { answer: 'Second' } }), /Network error/);
  assert.deepEqual([log(), said.length], [['Take'], 1]);
});

test('a comment that does not post leaves the answer standing, and is said', async () => {
  const { send, log, toasts } = page({}, { 'POST issues/7/comments': 403 });
  await send();
  assert.deepEqual(log(), ['Take']);
  assert.match(toasts[0], /The answer is recorded, but its comment on r #7 was not posted/);
});

test('the log beside a call is its answers, beside a hold its decisions', () => {
  const { A } = load();
  assert.equal(A.logPath({}, 'user-calls/x-call.json'), 'user-calls/x-call.answers.jsonl');
  assert.equal(A.logPath({}, 'doc-releases/x.json'), 'doc-releases/x.decisions.jsonl', "where doc-release.py reads a release's decisions");
  assert.equal(A.logPath({ schema: 'doc-hold/1' }, 'x.json'), 'x.decisions.jsonl');
});

test('the comment on a pull request says what was asked, the answer and what a session does with it', async () => {
  const doc = 'A first paragraph.\n\nA third.\n';
  const { A, said, gh, window } = page({ 'o/w:docs/a.md': doc, 'me/store:doc-holds/x.json': { edits: [{ from: 'A third.', to: 'Three.' }] } });
  window.MdSurface = { patch: () => 'diff' }; window.mdDiff = {}; window.Diff = {};
  const call = { id: 'x', kind: 'documentation', open: true, question: 'Apply 1 edit?', pr: 'o/r#7', file: 'o/w:docs/a.md',
    edits: [{ from: 'A third.', to: 'Three.' }], _repo: 'me/store', _path: 'doc-holds/x.json' };
  await A.releaseCall(call, { comment: false, from: 'the Docs tab' });
  assert.deepEqual(said, [], 'not on the PR unless asked');
  delete gh.files['me/store@main:doc-holds/x.decisions.jsonl'];
  await A.releaseCall(call, { from: 'the Docs tab' });
  assert.match(said[0], /^\*\*User call: Apply 1 edit\?\*\*\n\nAnswer: \*\*1 confirmed\*\*/);
  assert.match(said[0], /for a session to apply/);
  assert.match(said[0], /x, answered in the Docs tab\._$/);
});

// A session commits its edits before it files the call (doc-craft), so the
// call's ref already holds them. What can go wrong is a call that shows every
// edit as already applied, with nothing to decide, or an answer whose patch
// cannot apply to the branch: one built against the base, putting in edits the
// branch already has.
const COMMITTED = [{ from: 'A first paragraph.', to: 'One.' }, { from: 'A third.', to: 'Three.' }];
const reader = (byRef) => async (ref) => { if (!(ref in byRef)) throw new Error('no ' + ref); return byRef[ref]; };
const stub = { MdSurface: { patch: (p, a, b) => JSON.stringify([p, a, b]) } };

test('a call filed after its edits are committed is decided on the text they replace, at its base', async () => {
  const { A } = load(stub);
  const head = A.stage(BASE, COMMITTED).text;
  const call = { file: 'o/r@topic:doc.md', base: 'main', edits: COMMITTED };
  const s = await A.source(call, reader({ topic: head, main: BASE }));
  assert.equal(s.base, BASE);
  assert.equal(s.committed, 'main');
  assert.deepEqual(s.status, ['staged', 'staged'], 'each edit is the owner\'s to keep or discard');
  const viaPr = await A.source({ ...call, base: undefined }, reader({ topic: head, main: BASE }), async () => 'main');
  assert.equal(viaPr.committed, 'main', 'a call naming a PR finds the base through it');
});

test("a committed call's patch takes the discarded edits back out of the branch, and keeping all needs none", async () => {
  const { A } = load(stub);
  const head = A.stage(BASE, COMMITTED).text;
  const kept = A.answerPatch({ path: 'doc.md', base: BASE, edits: COMMITTED, decisions: ['confirmed', 'confirmed'], committed: 'main' });
  assert.equal(kept, '', 'the branch already says what was decided');
  const [p, from, to] = JSON.parse(A.answerPatch({ path: 'doc.md', base: BASE, edits: COMMITTED, decisions: ['discarded', 'confirmed'], committed: 'main' }));
  assert.equal(p, 'doc.md');
  assert.equal(from, head, 'cut from the branch as it stands');
  assert.match(to, /^A first paragraph\./, 'the discarded edit is taken back out');
  assert.match(to, /Three\./, 'the kept one stays');
});

test('an uncommitted call is staged on the file as it names it, and its patch puts the confirmed edits in', async () => {
  const { A } = load(stub);
  const call = { file: 'o/r@main:doc.md', edits: COMMITTED };
  const s = await A.source(call, reader({ main: BASE }));
  assert.equal(s.committed, '');
  assert.equal(A.answerPatch({ path: 'doc.md', base: BASE, edits: COMMITTED, decisions: ['discarded', 'discarded'], committed: '' }), '');
  const [, from, to] = JSON.parse(A.answerPatch({ path: 'doc.md', base: BASE, edits: COMMITTED, decisions: ['confirmed', 'discarded'], committed: '' }));
  assert.equal(from, BASE);
  assert.match(to, /^One\./);
});

test("the PR comment says which way a committed call's patch runs", () => {
  const { A } = load();
  const call = { id: 'x', question: 'Keep 2 edits?' };
  assert.match(A.comment(call, { answer: '1 discarded', patch: 'd', base: 'main' }, 'the call form'), /discarded edits as a patch that takes them back out/);
  assert.match(A.comment(call, { answer: '1 confirmed', patch: 'd' }, 'the call form'), /confirmed edits as a patch/);
});
