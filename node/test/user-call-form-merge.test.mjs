// alpineComponents/user-call-form.js: a merge confirmed on the call's own page,
// and a held document released from the form. What can go wrong is a pull
// request said to be clear when it is not, an answer said to be sent when it
// was not, and one matter's decisions put over another's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const CALL = { id: 'm1', kind: 'merge', question: 'Merge it?', pr: 'me/widget#7', session: 'aaaa1111' };
const PR = { number: 7, state: 'open', title: 'T', mergeable_state: 'clean', head: { sha: 'abc', ref: 'x', repo: { full_name: 'me/widget' } }, base: { ref: 'main' } };
const PASS = [{ status: 'completed', conclusion: 'success' }];
let pr = PR, checks = PASS, put;
const said = [];
const gh = fakeGH({ files: { 'me/store:user-calls/m1.json': CALL, 'me/widget:a.csv': 'A\nB\n' }, answers: {
  '/user': { login: 'owner' }, 'pulls/7': () => pr, 'commits/*/check-runs': () => (typeof checks === 'number' ? checks : { check_runs: checks }),
  'PUT contents/**': () => put,
  'POST issues/7/comments': (r) => { said.push(r.body.body); return {}; },
} });
const { window } = makeWindow();
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, Diff: {}, MdSurface: { patch: () => 'diff' }, mdDiff: { render: async () => ({ onMove() {} }) } });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/kits/doc-releases.js',
  'lib/alpineComponents/user-call-form.js']);
const open = async (props) => {
  const m = await mount(window, 'userCallForm', { props });
  await until(() => m.el.querySelector('[data-call-card]'), 'the call');
  return m;
};
const page = () => open({ src: 'me/store:user-calls/m1.json' });

test('the status line says a merge is clear only where it is', async () => {
  for (const [what, p, c, says] of [
    ['clean and passing', {}, PASS, 'nothing blocks it'],
    ['no checks at all', {}, [], 'nothing blocks it'],
    ['checks running', {}, [{ status: 'in_progress' }], 'checks running'],
    ['checks not read', {}, 500, 'checks not read'],
    ['a check that needs an answer', {}, [{ status: 'completed', conclusion: 'action_required' }], ''],
    ['mergeability not worked out', { mergeable_state: 'unknown' }, PASS, 'whether it merges cleanly is not known yet'],
    ['blocked', { mergeable_state: 'blocked' }, PASS, 'waiting on a required review or check'],
    ['behind', { mergeable_state: 'behind' }, PASS, 'behind main'],
    ['a draft', { draft: true, mergeable_state: 'draft' }, PASS, 'a draft'],
    ['closed', { state: 'closed' }, PASS, 'closed without merging'],
    ['conflicts', { mergeable_state: 'dirty' }, PASS, ''],
  ]) {
    pr = { ...PR, ...p }; checks = c;
    const { el, data, done } = await page();
    await until(() => data.facts, what);
    await until(() => el.querySelector('[data-merge-status] span').textContent === 'No loose ends' + (says && ' · ' + says), `${what}: ${says}`);
    done();
  }
  pr = 500;
  const { el, done } = await page();
  await until(() => /the pull request could not be read/.test(readerSees(el)), 'a pull request that did not read');
  done();
  pr = PR; checks = PASS;
});

test('a refused answer says so and tells the pull request nothing; sent again it is one line and one comment', async () => {
  const { el, data, done } = await page();
  put = 403;
  await data.sendNow('Merge');
  await until(() => /Not sent: .*403/.test(readerSees(el)), 'the refusal');
  assert.deepEqual([data.done, said.length], ['', 0]);
  put = undefined;
  await data.sendNow('Merge');
  await until(() => /Confirmed: the session merges it/.test(readerSees(el)), 'the answer');
  const log = gh.files['me/store@main:user-calls/m1.answers.jsonl'].trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual([log.map((l) => [l.answer, l.by]), said.length], [[['Merge', 'owner']], 1]);
  done();
});

const HOLD = { schema: 'doc-hold/1', id: 'h1', kind: 'documentation', open: true, question: 'Apply 2 edits?', file: 'me/widget:a.csv', edits: [{ from: 'A', to: 'One' }, { from: 'B', to: 'Two' }] };
const LOG = 'me/store@main:doc-holds/h1.decisions.jsonl';
test('Release keeps what an earlier line of the hold decided, shown and unshown', async () => {
  gh.files['me/store:doc-holds/h1.json'] = HOLD;
  gh.files[LOG] = JSON.stringify({ answer: '1 discarded, 1 open', decisions: [{ edit: 1, decision: 'discarded', note: 'no' }, { edit: 2, decision: 'open' }] }) + '\n';
  const lines = () => gh.files[LOG].trim().split('\n').map((l) => JSON.parse(l).decisions.map((d) => d.decision));
  const props = { call: HOLD, repo: 'me/store', ref: 'main', path: 'doc-holds/h1.json', hosted: true, strip: {} };
  let m = await open(props);
  await until(() => m.data.doc.ready, 'the document');
  assert.deepEqual([...m.data.doc.dec], ['discarded', 'open'], 'the form opens on what was decided');
  await m.data.releaseDoc();
  assert.deepEqual(lines().at(-1), ['discarded', 'confirmed']);
  m.done();
  // Decided in another tab after this form read the log.
  gh.files[LOG] = '';
  m = await open(props);
  await until(() => m.data.doc.ready, 'the document');
  gh.files[LOG] = JSON.stringify({ decisions: [{ edit: 1, decision: 'discarded' }, { edit: 2, decision: 'open' }] }) + '\n';
  await m.data.releaseDoc();
  assert.deepEqual(lines().at(-1), ['discarded', 'confirmed']);
  m.done();
});

test('a material asked for twice at once is one read both wait for; one that fails says so and is read again', async () => {
  const F = window.UserCallForm, peek = F.linkOf({ kind: 'file', ref: 'me/widget@main:notes.txt' }).peek;
  gh.files['me/widget:notes.txt'] = 500;
  await Promise.all([F.fillPeek(peek), F.fillPeek(peek)]);
  assert.match(peek.html, /notes\.txt could not be read/);
  gh.files['me/widget:notes.txt'] = 'words';
  const before = gh.reads.length, a = F.fillPeek(peek);
  await F.fillPeek(peek);
  assert.equal(peek.html, '<pre>words</pre>');
  await a;
  assert.equal(gh.reads.length - before, 1);
});
