// Faults a reader met in the annotator (kits/annotate.js): notes filed under
// the wrong page or stored twice, words lost between two notes, and a failure
// shown for two seconds with no reason. How each part of the card works is
// annotate.test.mjs's.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, until, fakeClock } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const PAGE = 'https://github.com/me/app/blob/main/a.md';
const { window } = makeWindow({ html: `<!doctype html><html><body>
  <main><h1 id="t">Doc title</h1><h2 id="1-setup">Setup</h2><p>The first words here.</p><div><p>Nested.</p></div>
  <h2 id="two">Section two</h2><p>Later words. The first words again.</p><button id="b">Page key</button></main></body></html>`, url: 'https://me.github.io/app/' });
const doc = window.document;
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/lists.js', 'lib/kits/notes.js', 'lib/kits/dictate.js', 'lib/kits/annotate.js');
const A = window.Annotate, S = A._state;
let notes, gh;
beforeEach(() => {
  notes = []; window.__note = (e, o) => notes.push(o.why);
  gh = fakeGH({ answers: { '/user': { login: 'me' } } });
  window.GH = gh.GH; window.TOKEN = 'tok';
  A.enable({ doc, subject: { title: 'a.md', url: PAGE } });
  A.clear();
});
afterEach(() => { A.disable(); A.clear(); });
const key = (name, on = doc.body, more = {}) => {
  const e = new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  on.dispatchEvent(e);
  return e;
};
const act = (label) => [...S.setActs.querySelectorAll('button')].find((b) => b.textContent === label);

test('a second document gets its own title, and the first one\'s notes keep theirs', async () => {
  A.add({ type: 'page' }, 'about a');
  A.enable({ doc, subject: { title: 'b.md', url: PAGE.replace('a.md', 'b.md') } });
  A.add({ type: 'page' }, 'about b');
  const md = A.toMarkdown();
  assert.match(md, /^# Notes — b\.md/);
  assert.match(md, /## 1\. the page\nOn: a\.md · .*a\.md/);
  assert.equal(md.match(/^On: /gm).length, 1);
  await A.saveNotes();
  assert.deepEqual(gh.writes[0].text.trim().split('\n').map((l) => JSON.parse(l).about), ['me/app:a.md', 'me/app:b.md']);
});

test('a note on a part of the page is stored with the part it is about', async () => {
  A.add({ type: 'section', selector: '#two', title: 'Section two', source: 'docs/x.md § Section two (lines 3-4)', file: 'me/app:docs/x.md' }, 'too long');
  await A.saveNotes();
  const n = JSON.parse(gh.writes[0].text);
  assert.equal(n.about, 'me/app:docs/x.md');
  assert.equal(n.text, '§ Section two · docs/x.md § Section two (lines 3-4)\n\ntoo long');
});

test('Save notes says why it failed, takes no second tap while it runs, and stores the set when tapped again', async () => {
  A.add({ type: 'page' }, 'words');
  gh.answers['PUT contents/notes/notes.jsonl'] = 500;
  const b = act('Save notes');
  b.click(); b.click();
  assert.equal(b.disabled, true);
  await until(() => !b.disabled, 'the answer');
  assert.match(S.saidEl.textContent, /Save notes failed: /);
  assert.equal(notes.length, 1);
  assert.equal(gh.requests.filter((r) => r.method === 'PUT').length, 1);
  delete gh.answers['PUT contents/notes/notes.jsonl'];
  b.click();
  await until(() => gh.writes.length, 'the write');
  await until(() => !b.disabled, 'its end');
  assert.ok(A.items[0].noteId);
});

test('Enter on a key of the page or the card presses it; Ctrl+Enter saves, and Escape puts down an empty draft', () => {
  A.notePage({ listen: false });
  assert.equal(key('Enter', doc.getElementById('b')).defaultPrevented, false);
  assert.equal(S.dict.text, '');
  key('a'); key('Escape');
  assert.ok(S.draft, 'a draft with words stands');
  key('Enter', doc.body, { ctrlKey: true });
  assert.deepEqual([...A.items].map((i) => i.note), ['a']);
  A.notePage({ listen: false });
  key('Escape');
  assert.equal(S.draft, null);
  assert.equal(A.items.length, 1);
});

test('the words of a new note are filed when another note is opened, and an edit of a deleted one is kept', () => {
  const old = A.add({ type: 'page' }, 'old');
  A.notePage({ listen: false });
  S.dict.text = 'new words';
  A.editNote(old.id);
  assert.deepEqual([...A.items].map((i) => i.note), ['old', 'new words']);
  S.dict.text = 'old, revised';
  A.clear();
  S.compSave.click();
  assert.deepEqual([...A.items].map((i) => i.note), ['old, revised']);
});

test('a handoff carries the draft\'s own address, not the note selected before it', async () => {
  const first = A.add({ type: 'element', selector: '#two' }, 'one');
  A.select(first.id, { scroll: false });
  A.notePage({ listen: false });
  S.draft.target = { type: 'element', selector: 'main > p' };
  S.dict.text = 'two';
  const puts = [];
  window.dictateHandoff = { put: (text) => { puts.push(text); return false; } };
  await A.goDictate(doc.createElement('button'));
  delete window.dictateHandoff;
  assert.match(puts[0], new RegExp(`^On ${PAGE.replace(/[.]/g, '\\.')}\\n  main > p`));
});

test('a press on a card that is put away opens nothing on the next one', async (t) => {
  const clock = fakeClock(t, window);
  A.notePage({ listen: false });
  S.compView.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  A.disable();
  A.enable({ doc });
  A.notePage({ listen: false });
  await clock.advance(1000);
  assert.equal(S.editing, false);
});

test('without the dictation kit the composer is a plain field', () => {
  A.disable();
  const D = window.Dictate;
  delete window.Dictate;
  try {
    A.enable({ doc });
    A.notePage();
    assert.equal(S.compTa.style.display, 'block');
    S.compTa.value = 'typed';
    S.compTa.dispatchEvent(new window.Event('blur'));
    S.compSave.click();
    assert.equal(A.items[0].note, 'typed');
  } finally { window.Dictate = D; }
});

test('a path names the element it was read off, and a heading its own section', () => {
  for (const el of doc.querySelectorAll('main *')) assert.equal(doc.querySelector(A._cssPath(el, doc.body)), el, A._cssPath(el, doc.body));
  assert.equal(A._cssPath(doc.body, doc.body), 'body');
  assert.equal(A._headingTrail(doc.getElementById('two')), 'Doc title › Section two');
});

test('a short quote deep in a long page is found where it is', () => {
  const p = doc.createElement('p');
  p.textContent = 'it '.repeat(400) + 'here it is';
  doc.body.append(p);
  const text = A._textIndex(doc.body).text, at = text.indexOf('here it is') + 5;
  const r = A._resolveQuote(doc.body, { exact: 'it', prefix: text.slice(at - 32, at), suffix: text.slice(at + 2, at + 34) });
  assert.equal(r.startOffset, p.textContent.indexOf('here it is') + 5);
  p.remove();
});

test('a region note keeps its time, and says when its count stopped at the cap', () => {
  A.add({ type: 'region', rect: { x: 1, y: 2, w: 3, h: 4 }, viewport: { w: 390, h: 800 }, covers: 40, excerpt: '' }, 'here');
  assert.match(A.toMarkdown(), /drawn at 390px wide · covering 40 or more elements/);
  assert.equal(typeof A.toJSON().notes[0].at, 'string');
});
