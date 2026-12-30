// alpineComponents/user-call-form.js: a merge confirmed on the call's own page,
// and a held document released from the form. What can go wrong is a pull
// request said to be clear when it is not, an answer said to be sent when it
// was not, and one matter's decisions put over another's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, readerSees, startAlpine, until } from './bootstrap.mjs';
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
fakeLayout(window);
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, Diff: {}, MdSurface: { patch: () => 'diff' }, mdDiff: { render: async () => ({ onMove() {} }) } });
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/kits/doc-releases.js', 'lib/kits/swipe-deck.js',
  'lib/alpineComponents/user-call-form.js']);
const open = async (props) => {
  const m = await mount(window, 'userCallForm', { props });
  await until(() => m.el.querySelector('[data-call-card]'), 'the call');
  return m;
};
const page = (id = 'm1') => open({ src: 'me/store:user-calls/' + id + '.json' });
// A call of its own, so what one case answers another does not meet.
const file = (id, more = {}) => { gh.files['me/store:user-calls/' + id + '.json'] = { ...CALL, id, ...more }; };
const answers = (id) => (gh.files['me/store@main:user-calls/' + id + '.answers.jsonl'] || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const rows = (el) => [...el.querySelectorAll('[role=menu] [role=menuitem]')];
const menuShown = (el) => el.querySelector('[role=menu]').style.display !== 'none';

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

test('an inquiry among the materials opens its page, whichever form its path names', () => {
  for (const x of ['md', 'json']) assert.match(window.UserCallForm.linkOf({ kind: 'file', ref: 'mehrlander/web-tools-private@main:inquiries/tiles-ab12cd.' + x }).href, /pages\/inquiry\.html#id=tiles-ab12cd$/, x);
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

test('the circle opens the answers and sends nothing; approving sends Merge, after which it opens nothing', async () => {
  file('m2');
  const { el, data, done } = await page('m2');
  const circle = await until(() => el.querySelector('[data-verdict]'), 'the circle');
  circle.click();
  await until(() => menuShown(el), 'the answers');
  assert.deepEqual([rows(el).length, answers('m2')], [2, []]);
  rows(el).find((r) => /Approve the merge/.test(r.textContent)).click();
  await until(() => circle.dataset.titleTip === 'Answered: Merge', 'the answer on the circle');
  assert.deepEqual(answers('m2').map((a) => a.answer), ['Merge']);
  circle.click();
  assert.equal(data.vOpen, false, 'an answered call has nothing to choose');
  done();
});

test('a message instead of a merge: refused, it keeps its words; sent, it is recorded and posted, and says nothing merges', async () => {
  file('m3');
  const { el, done } = await page('m3');
  (await until(() => el.querySelector('[data-verdict]'), 'the circle')).click();
  await until(() => menuShown(el), 'the answers');
  rows(el).find((r) => /Message instead/.test(r.textContent)).click();
  const field = el.querySelector('input[placeholder^="Or message"]');
  assert.equal(window.document.activeElement, field, 'the choice leads to the field');
  assert.deepEqual(answers('m3'), [], 'and sends nothing yet');
  const enter = () => field.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  field.value = 'split it first';
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  const posted = said.length;
  put = 500;
  enter();
  await until(() => /Not sent: /.test(readerSees(el)), 'the refusal');
  assert.deepEqual([field.value, said.length - posted], ['split it first', 0]);
  put = undefined;
  await until(() => !field.parentElement.querySelector('button').disabled, 'the button');
  enter();
  await until(() => /Message sent; not merging/.test(readerSees(el)), 'the message sent');
  assert.deepEqual(answers('m3').map((a) => [a.answer, a.note]), [['Message', 'split it first']]);
  assert.match(said.at(-1), /Answer: \*\*Message\*\*\n\n> split it first/);
  assert.doesNotMatch(readerSees(el), /Confirmed: the session merges it/);
  done();
});

test('what shipped is listed by kind, and the proof of a line comes up in the pane below', async () => {
  gh.files['me/widget:proof.txt'] = 'the proof itself';
  file('m4', { materials: [{ kind: 'url', ref: 'https://example.com/x', label: 'Elsewhere' }], effect: 'The list loads at once.', shipped: ['A plain line',
    { kind: 'fixed', head: 'Loading', old: 'waited', new: 'loads', proof: { kind: 'file', ref: 'me/widget@main:proof.txt' } }] });
  const { el, done } = await page('m4');
  const button = await until(() => [...el.querySelectorAll('button')].find((b) => /Show proof\.txt below/.test(b.dataset.titleTip)), 'the proof of the line');
  assert.ok(el.querySelector('[data-title-tip="Fixed"]') && el.querySelector('[data-title-tip="Shipped"]'), 'each line says its kind');
  assert.match(readerSees(el), /Loading[^]*old\nwaited\nnew\nloads[^]*On main\nThe list loads at once\./);
  const pane = el.querySelector('[data-swipe-section]');
  assert.match(readerSees(pane), /Elsewhere\n[^]*1\/2/);
  button.click();
  await until(() => /proof\.txt\n[^]*2\/2/.test(readerSees(pane)) && /the proof itself/.test(readerSees(pane)), 'the proof in the pane');
  done();
});

test('the pull request chip opens a panel of its facts, a second tap shuts it, and the branch opens from it', async () => {
  pr = { ...PR, title: 'Load the list at once', commits: 3, changed_files: 5, mergeable_state: 'dirty' };
  file('m5');
  const { el, done } = await page('m5');
  const chip = await until(() => el.querySelector('[data-pr-chip]'), 'the chip'), panel = el.querySelector('[aria-label="Pull request"]');
  const shut = () => panel.style.display === 'none';
  await until(() => /This PR has merge conflicts/.test(readerSees(el)), 'the facts');
  chip.click();
  await until(() => !shut(), 'the panel');
  assert.match(readerSees(panel), /#7 open[^]*Load the list at once[^]*3 commits · 5 files[^]*merge conflicts/);
  assert.match(panel.querySelector('a').href, /branch\.html#gh=me\/widget@x&pr=7/);
  chip.click();
  await until(shut, 'the panel to shut');
  chip.click();
  await until(() => !shut(), 'the panel again');
  let opened;
  Alpine.data('branchBrief', (props) => { opened = props; return {}; });
  panel.querySelector('[data-title-tip="Open the branch here"]').click();
  await until(() => opened, 'the branch in a deck');
  assert.deepEqual([opened.repo, opened.branch, opened.base, opened.pr], ['me/widget', 'x', 'main', '7']);
  await until(shut, 'the panel to give way');
  window.swipeDeck.top().close();
  pr = PR;
  done();
});

test('a pick call leads to its board, and says what was picked there', async () => {
  file('p1', { kind: 'pick', pr: '', board: { q: ['cats', 'dogs'] } });
  gh.files['me/store:user-calls/p2.json'] = { ...CALL, id: 'p2', kind: 'pick', pr: '' };
  gh.files['me/store@main:user-calls/p2.answers.jsonl'] = JSON.stringify({ answer: 'Picked', at: '2026-01-01T00:00:00Z', picks: ['a', 'b'] }) + '\n';
  let m = await page('p1');
  await until(() => /cats · dogs/.test(readerSees(m.el)), 'what the board searches for');
  assert.match(m.el.querySelector('[data-pick] a').href, /image-board\.html#user-call=.*p1/);
  m.done();
  m = await page('p2');
  await until(() => /2 picked/.test(readerSees(m.el.querySelector('[data-pick]'))), 'the picks');
  m.done();
});
