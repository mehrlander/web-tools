// kits/md-track.js: typing over a rendered markdown document makes a tracked
// change. What is held here is the edit one input makes to the markdown
// string, since that is the whole model: the redline is only ever drawn from
// it. A wrong rule here edits the file in a way the reader did not see coming,
// such as a bold's markers left orphaned, a heading's hashes kept on a line
// the reader turned into prose, or a word deleted out of the wrong block.
// The address a copied path carries and the errand record are held too.
//
// Where the caret lands and what the redline shows is layout, and
// node/render/scenarios/md-track.mjs drives it in a browser.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, runLib, until } from './bootstrap.mjs';
import * as Diff from 'diff';

const { window } = makeWindow();
window.Diff = Diff;
for (const kit of ['md-surface.js', 'md-track.js', 'repo-address.js', 'errands.js']) {
  new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits', kit), 'utf8'))(window, window.document);
}
const T = window.mdTrack, E = window.Errands;
const at = (a, b = a) => ({ a, b });

test('typing over a selection replaces exactly the selected source', () => {
  const md = 'The quick brown fox.';
  assert.deepEqual(T.edit(md, at(4, 9), { type: 'insert', data: 's' }), { text: 'The s brown fox.', caret: 5 });
  assert.deepEqual(T.edit(md, at(4), { type: 'insert', data: 'very ' }), { text: 'The very quick brown fox.', caret: 9 });
  assert.equal(T.edit(md, at(4), { type: 'insert', data: '' }), null, 'an empty insertion at a caret is no edit');
});

test('deleting a selection takes the selection, and a wrapper goes with its last character', () => {
  assert.deepEqual(T.edit('a **bold** word', at(4, 8), { type: 'backward' }), { text: 'a  word', caret: 2 },
                   'the markers of a bold emptied by the deletion leave with it');
  assert.deepEqual(T.edit('a **bold** word', at(4, 6), { type: 'forward' }), { text: 'a **ld** word', caret: 4 },
                   'while a character of the bold stands, its markers stay');
});

test('a collapsed backspace: a line marker goes first, then a block joins the one above', () => {
  assert.deepEqual(T.edit('## Title\n\nBody', at(3), { type: 'backward' }), { text: 'Title\n\nBody', caret: 0 },
                   "backspace at a heading's first word drops its hashes");
  assert.deepEqual(T.edit('One.\n\nTwo.', at(6), { type: 'backward' }), { text: 'One. Two.', caret: 5 },
                   'at a paragraph start it joins the paragraph above with a space');
  // The block rule wins over a platform range, which would span the gap and the markers.
  assert.deepEqual(T.edit('One.\n\n## Two', at(9), { type: 'backward', target: at(4, 9) }), { text: 'One.\n\nTwo', caret: 6 });
});

test('a collapsed deletion takes the platform range when there is one, else one character', () => {
  // The caret after a bold's last word: the DOM's previous character is the
  // word's last letter, not the closing marker.
  assert.deepEqual(T.edit('a **bold** b', at(10), { type: 'backward', target: at(7, 8) }), { text: 'a **bol** b', caret: 7 });
  assert.deepEqual(T.edit('abc', at(2), { type: 'backward' }), { text: 'ac', caret: 1 });
  assert.deepEqual(T.edit('abc', at(1), { type: 'forward' }), { text: 'ac', caret: 1 });
  assert.equal(T.edit('abc', at(0), { type: 'backward' }), null, 'nothing before the start');
  assert.equal(T.edit('abc', at(3), { type: 'forward' }), null, 'nothing after the end');
  assert.deepEqual(T.edit('a😀b', at(3), { type: 'backward' }), { text: 'ab', caret: 1 }, 'an emoji goes whole');
  assert.deepEqual(T.edit('😀b', at(2), { type: 'backward' }), { text: 'b', caret: 0 }, 'at the start too');
});

test('Enter makes a paragraph, or the next list item', () => {
  assert.deepEqual(T.edit('One two', at(3), { type: 'paragraph' }), { text: 'One\n\n two', caret: 5 });
  assert.deepEqual(T.edit('- one', at(5), { type: 'paragraph' }), { text: '- one\n- ', caret: 8 });
  assert.equal(T.edit('x', at(0), { type: 'formatBold' }), null, 'formatting input is ignored: markdown is typed');
});

test("the patch and the address are the file's, frontmatter included", () => {
  const fm = '---\ntitle: t\n---\n', base = '# Doc\n\nOne.\n\nTwo.\n';
  const file = { repo: 'me/r', ref: 'main', path: 'docs/a.md', full: fm + base };
  const [o, n] = T.full(file, base, base.replace('Two.', 'Three.'));
  assert.equal(o, fm + base);
  assert.equal(n, fm + '# Doc\n\nOne.\n\nThree.\n');
  assert.equal(T.where(file, o, n), 'me/r@main:docs/a.md (line 8)', 'the base line, counted in the whole file');
  const [o2, n2] = T.full(file, base, base.replace('One.', 'Uno.').replace('Two.', 'Dos.'));
  assert.equal(T.where(file, o2, n2), 'me/r@main:docs/a.md (lines 6, 8)');
  assert.equal(T.where(file, o, o), 'me/r@main:docs/a.md', 'no change, no lines');
  assert.match(T.prompt(file, 'PATCH'), /^Apply this edit to `docs\/a\.md` in me\/r \(branch main\)\.[^\n]*\n\n```diff\nPATCH\n```$/);
  assert.match(T.prompt(file, 'PATCH', '  Keep the heading.  '), /\n\nThe owner adds: Keep the heading\.\n\n```diff/, "the owner's note rides with the patch");
});

test("ticketRequest writes the record agent_errand.py files for --agent ticket", () => {
  const r = E.ticketRequest({ title: 'Apply an edit to  docs/a.md', prompt: 'do it', openTo: ['codex', 'gemini'],
                              subject: 'me/r@main:docs/a.md', registry: 'me/reg', now: '2026-11-25T01:00:00.500Z' });
  assert.match(r.id, /^ticket-2026-11-25-[a-z0-9]+$/);
  assert.match(r.id, /^[a-z0-9][a-z0-9.-]{0,95}$/, "the daemon's id rule");
  assert.equal(r.title, 'Apply an edit to docs/a.md');
  assert.deepEqual(r.run, { method: 'agent-ticket', script: 'mehrlander/web-tools-private@main:sessions/tools/agent_errand.py',
                            args: { prompt: 'do it', open_to: ['gemini', 'codex'], subject: 'me/r@main:docs/a.md' } },
                   'takers in the one fixed order, and no venue: a ticket names no machine');
  assert.equal(r.dest, 'me/reg@background:errands/results');
  assert.equal(r.createdAt, '2026-11-25T01:00:00Z');
  assert.equal(E.validate(E.normalize(r)).ok, true);
  assert.equal(E.ticketRequest({ title: 't', prompt: 'p' }).run.args.open_to, undefined, 'none picked is anyone');
  assert.throws(() => E.ticketRequest({ title: 't', prompt: ' ' }), /needs a prompt/);
  assert.throws(() => E.ticketRequest({ title: 't', prompt: 'p', openTo: ['grok'] }), /not grok/);
});

test('the menu says a copy was refused rather than made', async () => {
  const said = [];
  Object.assign(window, { Alpine: { store: () => (icon, msg, tone) => said.push([msg, tone]) }, gh: { load: async () => {} },
    mdDiff: { redline: async () => ({ count: 1, next() {}, prev() {} }) }, Standoff: { mapText() {}, offsetOf: () => null, domPoint: () => null } });
  const box = window.document.body.appendChild(window.document.createElement('div')), file = { repo: 'me/x', ref: 'main', path: 'a.md' };
  T._drafts.set('me/x@main:a.md', { base: 'One.\n', text: 'Two.\n', undo: [], redo: [] });
  const track = T.attach(box, { base: 'One.\n', html: (s) => s, file });
  const item = (label) => [...window.document.querySelectorAll('.menu button')].find((b) => b.textContent.includes(label));
  assert.ok(await until(() => item('Copy the patch')), 'the bar is up');
  for (const [made, patch, address] of [[true, 'Copied the patch', 'Copied the address'], [false, 'The browser refused the clipboard', 'The browser refused the clipboard']]) {
    window.copy = { text: async () => made };
    for (const [label, says] of [['Copy the patch', patch], ['Copy the address', address]]) {
      said.length = 0;
      item(label).click();
      await until(() => said.length);
      assert.deepEqual(said, [[says, made ? 'alert-success' : 'alert-error']]);
    }
  }
  track.detach(); T._drafts.clear();
});

// A document with the kits standing in for the drawing, and the map kept whole:
// one text node, whose offsets are the source's.
const typed = (t, { kit = T, base = 'The quick brown fox jumps.', file = { repo: 'me/x', ref: 'main', path: 'a.md' }, load = async () => {} } = {}) => {
  const said = [], doc = window.document;
  Object.assign(window, { Alpine: { store: () => (icon, msg) => said.push(msg) }, gh: { load },
    mdDiff: { redline: async (box, was, now) => { box.textContent = now; return { count: 1, next() {}, prev() {} }; } },
    Standoff: { mapText(box) { const n = box.firstChild, s = doc.createElement('span'); s.dataset.src = '0'; n.replaceWith(s); s.append(n); } } });
  const box = doc.body.appendChild(doc.createElement('div'));
  box.textContent = base;
  const track = kit.attach(box, { base, html: (s) => s, file });
  const select = (a, b) => { const r = doc.createRange(), n = box.firstChild.firstChild || box.firstChild; r.setStart(n, a); r.setEnd(n, b); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); };
  const key = (k) => box.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const done = () => { track.detach(); box.remove(); doc.querySelectorAll('[data-md-track-ui]').forEach((n) => n.remove()); };
  t.after(() => { done(); T._drafts.clear(); });
  return { box, track, said, select, key, done };
};

test('keys pressed while the edit kits load are all typed, in order', async (t) => {
  let ready;
  const wait = new Promise((r) => { ready = r; }), M = window.MdSurface;
  delete window.MdSurface; delete window.mdTrack;
  runLib(window, 'lib/kits/md-track.js');   // one that has loaded nothing yet
  const p = typed(t, { kit: window.mdTrack, load: async () => { await wait; window.MdSurface = M; } });
  p.select(10, 15);
  for (const k of ['r', 'e', 'd', ' ', 'h', 'o', 't']) p.key(k);
  ready();
  await until(() => p.track.tracked, 'the edit begins');
  assert.equal(p.track.text, 'The quick red hot fox jumps.');
});

test('a draft follows its file to a newer version, and one that no longer fits is kept as a patch', async (t) => {
  const old = '# T\n\nOne.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n';
  T._drafts.set('me/x@main:a.md', { base: old, text: old.replace('Two.', 'Zwei.'), undo: [], redo: [] });
  const a = typed(t, { base: old.replace('Five.', 'Five, and a new end.') });
  await until(() => a.track.dirty, 'the draft is placed');
  assert.match(a.track.text, /Zwei\.[\s\S]*new end/);
  a.track.undo();
  assert.equal(a.track.dirty, false, 'and undone in one step');
  a.done();
  T._drafts.set('me/x@main:a.md', { base: old, text: old.replace('Two.', 'Zwei.'), undo: [], redo: [] });
  const b = typed(t, { base: 'All of it is new.\n' });
  await until(() => b.said.length, 'the reader is told');
  assert.match(b.said[0], /no longer fit/);
  const copied = [];
  window.copy = { text: async (text) => { copied.push(text); return true; } };
  await until(() => [...window.document.querySelectorAll('.menu button')].find((x) => /earlier edits/.test(x.textContent)), 'the menu offers them').then((x) => x.click());
  await until(() => copied.length);
  assert.match(copied[0], /-Two\.\n\+Zwei\./);
  delete window.copy;
});

test('a dropped file keeps its edits while the page is open', async (t) => {
  const file = { repo: '', path: 'notes.md' };
  const p = typed(t, { file });
  p.select(0, 3);
  p.key('A');
  await until(() => p.track.dirty);
  p.done();
  assert.equal(typed(t, { file }).track.text, 'A quick brown fox jumps.');
  assert.equal(typed(t, { file, base: 'Another file of that name.' }).track.dirty, false);
});
