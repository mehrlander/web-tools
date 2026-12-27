// pages/inspection.html: a note is saved, kept in the browser, or said not to be.
// Each function is the page's own, lifted out and run on a small payload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, RealGH, repoRoot } from './bootstrap.mjs';
import { lift } from './lift.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/inspection.html'), 'utf8');
const NAMES = ['keyOf', 'WHERE', 'whyNot', 'stateOf', 'same', 'dirtyKeys', 'readAnswers', 'stored', 'draft', 'keepDraft', 'entriesOf', 'save', 'cur', 'saved'];
const payload = { runs: [{ id: 'r', outputs: [{ id: 'a' }, { id: 'b' }] }] };

function open({ answers = '', get = async () => ({ text: answers }), post = async () => {}, kept = {}, refuse = false, DRAFT = 'new', OLD = '' } = {}) {
  const S = { p: payload, target: { repo: 'me/x', path: 'a.jsonl' }, saveErr: '', readErr: '', keepErr: '' }, notes = [], sent = [];
  const { CallAnswer } = loadKit('call-answer');
  const window = { GH: { why: RealGH.why, token: () => 'saved' }, plural: (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), __note: (e, about) => notes.push(about.why),
    CallAnswer: { jsonl: CallAnswer.jsonl, postAnswer: async (o) => { sent.push(...o.entries); await post(); } } };
  const localStorage = { getItem: (k) => kept[k] ?? null, removeItem: (k) => { delete kept[k]; },
    setItem: (k, v) => { if (refuse) throw new Error('full'); kept[k] = String(v); } };
  const page = new Function('window', 'S', 'localStorage', 'client', 'paintHead', 'DRAFT', 'OLD',
    lift(PAGE, ...NAMES) + 'return { readAnswers, draft, keepDraft, save, cur, saved, stateOf, dirtyKeys };')(
    window, S, localStorage, () => ({ get }), () => {}, DRAFT, OLD);
  const type = (k, patch) => { page.cur.set(k, { ...page.stateOf(k), ...patch }); page.keepDraft(); };
  return { ...page, S, notes, sent, kept, type };
}

test('what is typed or tapped during a save is not counted as saved', async () => {
  let answer;
  const p = open({ post: () => new Promise((r) => { answer = r; }) });
  p.type('r|a', { note: 'short', verdict: 'right' });
  const saving = p.save();
  p.type('r|a', { note: 'short and longer', verdict: 'wrong' });
  answer();
  await saving;
  assert.deepEqual(p.sent.map((e) => [e.note, e.verdict]), [['short', 'right']]);
  assert.deepEqual(p.dirtyKeys(), ['r|a'], 'there is something to save');
  assert.equal(p.draft()['r|a'].note, 'short and longer', 'and it is kept in this browser');
  p.type('r|a', { note: 'short', verdict: 'right' });
  assert.deepEqual([p.dirtyKeys(), p.kept], [[], {}], 'what was sent is saved');
});

test('one saved line that cannot be read leaves the others, and is said', async () => {
  const p = open({ answers: '{"run":"r","output":"a","note":"one"}\n{"run":"r","outp\n{"run":"r","output":"b","note":"two"}\n' });
  await p.readAnswers();
  assert.deepEqual([p.saved.get('r|a').note, p.saved.get('r|b').note], ['one', 'two']);
  assert.match(p.S.readErr, /^1 saved line could not be read/);
  assert.equal(p.notes.length, 1);
});

test('answers that did not read are said and noted; a file that is not there yet is neither', async () => {
  for (const [status, says] of [[502, /fault of its own \(502\)/], [404, /^$/]]) {
    const p = open({ get: async () => { throw Object.assign(new Error('x'), { status }); } });
    await p.readAnswers();
    assert.match(p.S.readErr, says);
    assert.equal(p.notes.length, status === 404 ? 0 : 1);
  }
});

test('notes this browser would not store are said not to be kept', () => {
  const p = open({ refuse: true });
  p.type('r|a', { note: 'words' });
  assert.match(p.S.keepErr, /^Not kept/);
  assert.equal(p.notes.length, 1);
});

test('a draft under the old short name is read where it fits, and stays for the payload it may belong to', () => {
  const old = JSON.stringify({ 'r|a': { verdict: '', note: 'mine' } });
  const p = open({ OLD: 'old', kept: { old } });
  assert.equal(p.draft()['r|a'].note, 'mine');
  p.type('r|a', { note: '' });
  assert.deepEqual([p.draft(), p.kept.old], [{}, old], 'a cleared note does not come back');
  assert.deepEqual(open({ OLD: 'old', kept: { old: '{"other|a":{"note":"theirs"}}' } }).draft(), {});
});
