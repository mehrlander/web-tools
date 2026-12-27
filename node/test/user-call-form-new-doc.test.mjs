// alpineComponents/user-call-form.js — a documentation call for a NEW document
// (user-call.py's `new`, owner 2026-11-07): shown whole, with no other view to
// switch to, and approved by Record.
//
// Driven over a fake GH holding the document and the call. md-diff's inline
// reading and MdSurface's patch are stubbed, as in user-call-form-doc.test.mjs,
// which holds a call with edits to decide.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private';
const DOC = 'One.\n\nTwo.\n\nThree.\n\nFour.\n';
const CALL = { id: 'c0ffee01-doc', session: 'c0ffee01', kind: 'documentation', question: 'Add docs/x.md?',
  brief: 'A new doc.', file: 'me/widget@main:docs/x.md', new: true, edits: [] };
const gh = fakeGH({
  files: { 'me/widget:docs/x.md': DOC, [STORE + ':user-calls/c0ffee01-doc.json']: CALL },
  answers: { '/user': { login: 'owner' } },
});

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="form" x-data="userCallForm(window.__form)"></div></body></html>` });
window.GH = gh.GH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
// md-diff's own suite holds its drawing; here it draws one container per
// changed block, with the host's actions as buttons, as the real one does.
const drawn = [];
window.mdDiff = { render: async (host, a, b, opts) => {
  drawn.push({ a, b });
  const A = a.split('\n\n'), B = b.split('\n\n');
  A.forEach((old, k) => {
    if (old === B[k]) return;
    const box = window.document.createElement('section');
    box.dataset.mdDiffChange = String(k);
    box.dataset.pair = old + '>' + B[k];
    for (const act of opts.actions({ kind: 'changed', old, new: B[k] }, k) || []) {
      const btn = window.document.createElement('button');
      btn.textContent = act.label; btn.dataset.act = act.label;
      btn.addEventListener('click', () => act.run());
      box.append(btn);
    }
    host.append(box);
  });
} };
window.Diff = {};
window.MdSurface = { patch: (p, a, b) => 'PATCH ' + p + ' ' + JSON.stringify(b) };
window.__form = { src: STORE + ':user-calls/c0ffee01-doc.json', hosted: true };

const Alpine = await startAlpine(window, ['lib/kits/call-answer.js', 'lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/user-call-form.js']);
const root = () => window.document.getElementById('form');
const data = () => Alpine.$data(root());
await until(() => data().doc.ready, 'the document to be read');
const box = (n) => root().querySelector(`[data-doc-mark][data-doc-edit="${n}"]`)?.closest('[data-md-diff-change]');
const act = (n, a) => box(n).querySelector(`[data-act="${a}"]`).click();
const mark = (n) => root().querySelector(`[data-doc-mark][data-doc-edit="${n}"]`);
const send = () => root().querySelector('[data-doc-send]');

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('a new document is drawn whole, with no changes and no view to switch to', async () => {
  assert.deepEqual(drawn[0], { a: DOC, b: DOC }, 'the file against itself');
  assert.equal(root().querySelectorAll('[data-md-diff-change]').length, 0);
  const pill = root().querySelector('[data-doc-head] .badge-success');
  assert.equal(pill?.textContent.trim(), 'New', 'a green New pill heads the document');
  const views = root().querySelector('[data-doc-view]').closest('.join');
  assert.equal(views.style.display, 'none', 'Old, Changes, Diff and New are hidden');
  data().c.edits = [{ from: 'One.', to: 'First.' }];
  await tick(4);
  assert.equal(root().querySelector('[data-doc-list]').style.display, 'none', 'and there is no list of edits, whatever the call holds');
  data().c.edits = [];
});

test('a new document carries a copy icon at the end of its head row, which copies the file whole', async () => {
  const btn = root().querySelector('[data-doc-head] [data-doc-copy]');
  assert.ok(btn, 'the button sits in the row with the New pill');
  await until(() => btn.style.display !== 'none');
  assert.notEqual(btn.style.display, 'none', 'and shows once the document is read');
  assert.ok(btn.classList.contains('ml-auto'), 'at the right end of the row');
  assert.equal(btn.textContent.trim(), '', 'an icon, with no word on it');
  assert.equal(btn.getAttribute('aria-label'), 'Copy the document', 'named for a screen reader');
  const icon = btn.querySelector('i');
  assert.ok(icon.classList.contains('ph-copy'));
  const copied = [];
  const { text } = window.copy;
  window.copy.text = async (t) => { copied.push(t); return true; };
  btn.click();
  await until(() => copied.length);
  assert.deepEqual(copied, [DOC], 'the text as the branch holds it');
  await until(() => icon.classList.contains('ph-check'));
  assert.ok(icon.classList.contains('ph-check'), 'the icon turns to a check once the copy worked');
  window.copy.text = text;
});

test('a documentation slide fills the deck: no ground padding and no card border', () => {
  const ground = root().querySelector('[data-call-ground]'), card = root().querySelector('[data-call-card]');
  assert.ok(!ground.classList.contains('p-3'));
  assert.ok(!card.classList.contains('border') && !card.classList.contains('rounded-xl'));
  assert.ok(card.classList.contains('flex-1'));
});

test('Record approves the new document', async () => {
  assert.equal(send().disabled, false, 'nothing to decide first');
  send().click();
  await until(() => gh.writes.length, 'the answer to be written');
  const line = JSON.parse(gh.writes[0].text);
  assert.equal(line.answer, 'approved');
  assert.deepEqual(line.decisions, []);
  assert.equal(line.patch, undefined, 'nothing to apply');
});
