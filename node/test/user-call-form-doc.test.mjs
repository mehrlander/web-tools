// alpineComponents/user-call-form.js — a documentation call answered on its own
// form (owner, 2026-10-29: "It should just be the call, and that's the form",
// not Dictate's machinery). The form reads the call's file, stages each edit
// through kits/call-answer.js, and records one answer line for the whole call
// once every staged edit is kept or discarded.
//
// Driven over a fake GH holding the document and the call. md-diff's inline
// reading and MdSurface's patch are stubbed: their own suites hold them, and
// what is held here is the decisions and the line they write.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private';
const DOC = 'One.\n\nTwo.\n\nThree.\n\nFour.\n';
const CALL = { id: 'c0ffee01-doc', session: 'c0ffee01', kind: 'documentation', question: 'Apply 4 edits to docs/x.md?',
  brief: 'Tidy the doc.', file: 'me/widget@main:docs/x.md', recommend: 'Apply all three',
  edits: [{ from: 'One.', to: 'First.', why: 'clearer', notes: [{ kind: 'clarify', text: 'reads poorly' }] }, { from: 'Two.', to: 'Second.', background: 'Two reads as a count on 2026-10-29.', proposal: 'Names the **order** with `Second`.' }, { from: 'Gone.', to: 'Nothing.' },
          { from: 'Three.\n\nFour.', to: 'Third.\n\nFourth.', notes: [{ kind: 'clarify', text: 'reads poorly' }, { kind: 'correct', text: 'says the wrong count' }] }] };
const AT = STORE + ':user-calls/c0ffee01-doc.json', ANSWERS = 'user-calls/c0ffee01-doc.answers.jsonl';
const gh = fakeGH({ files: { 'me/widget:docs/x.md': DOC, [AT]: CALL }, answers: { '/user': { login: 'owner' } } });
// The answer line the last write put at the end of its file.
const written = () => JSON.parse(gh.writes.at(-1).text.trim().split('\n').pop());

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="form" x-data="userCallForm(window.__form)"></div></body></html>` });
window.GH = gh.GH;
// jsdom has no layout: a scroll is recorded, by the element it would bring into view.
// A row's tap scrolls the document pane alone (owner, 2026-11-14): the test
// below records the pane's scrollTo, and scrollIntoView, which would also move
// the deck's sideways track, is recorded apart so it can be held to none.
const walked = [];
window.Element.prototype.scrollIntoView = function () { walked.push(this); };
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
// md-diff's own suite holds its drawing; here it draws one container per
// changed block, with the host's actions as buttons, as the real one does.
const drawn = [];
window.mdDiff = { render: async (host, a, b, opts) => {
  drawn.push({ a, b });
  host.replaceChildren();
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
  // md-diff's selection, as the kit keeps it: md-diff:here sets it, the
  // container carries data-md-diff-here, and each mover hears the move.
  const movers = [];
  const mark = (at) => {
    for (const b of host.querySelectorAll('[data-md-diff-change]')) b.toggleAttribute('data-md-diff-here', +b.dataset.mdDiffChange === at);
    movers.forEach((cb) => cb({ at }));
  };
  host.addEventListener('md-diff:here', (e) => mark(e.detail.at));
  return { onMove: (cb) => { movers.push(cb); cb({ at: -1 }); } };
} };
window.Diff = {};
window.MdSurface = { patch: (p, a, b) => 'PATCH ' + p + ' ' + JSON.stringify(b) };
window.__form = { src: STORE + ':user-calls/c0ffee01-doc.json', hosted: true };

const Alpine = await startAlpine(window, ['lib/kits/call-marks.js', 'lib/kits/call-answer.js', 'lib/kits/panel-tip.js', 'lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/user-call-form.js']);
const root = () => window.document.getElementById('form');
const data = () => Alpine.$data(root());
await until(() => data().doc.ready && root().querySelectorAll('[data-md-diff-change]').length === 4, 'the four changes to be drawn');
// Every edit back to undecided, no note, nothing written: where a deciding case starts.
const undecided = async () => {
  const doc = data().doc;
  doc.sent = doc.sentKey = '';
  doc.dec = doc.status.map((x) => (x === 'staged' ? 'open' : x));
  doc.notes = doc.status.map(() => '');
  doc.note = '';
  data().docPaint();
  gh.writes.length = 0;
  await tick(2);
};
const box = (n) => root().querySelector(`[data-doc-mark][data-doc-edit="${n}"]`)?.closest('[data-md-diff-change]');
const act = (n, a) => box(n).querySelector(`[data-act="${a}"]`).click();
const mark = (n) => root().querySelector(`[data-doc-mark][data-doc-edit="${n}"]`);
const send = () => root().querySelector('[data-doc-send]');

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('the document is drawn whole, its edits staged, under a head naming the file', () => {
  assert.deepEqual(drawn[0], { a: DOC, b: 'First.\n\nSecond.\n\nThird.\n\nFourth.\n' }, 'the file as it stands against the file with every edit in it');
  assert.equal(box(1).dataset.pair, 'One.>First.');
  const shown = (el) => el && el.style.display !== 'none';
  assert.ok(![...root().querySelectorAll('[data-doc-head] > span')].some((el) => shown(el) && /docs\/x\.md|edits/.test(el.textContent)),
    'in the deck the header names the file and the list counts the edits, so the head repeats neither');
  assert.equal(data().docCount, '4 edits · 0 of 3 decided', 'the count is still worked out');
  assert.equal(root().querySelector('[data-dictate-link]'), null, 'no way out to Dictate');
});

test('in the deck a documentation call shows neither its question nor a recommendation', () => {
  assert.equal(root().querySelector('[data-call-question]').style.display, 'none', 'the deck header names the document');
  assert.equal(root().querySelector('[data-call-recommend]').style.display, 'none');
});

// On a card in the session page's list of calls the owner judges a
// documentation call by its edits (2026-11-21), so the brief the session filed
// waits behind an icon at the end of the document's head, with nothing of it
// drawn above the edits. It opens as the house
// panel-tip (html-style rule 10): a tap pins it, a second tap, Escape or a
// press outside closes it, and its ↗ is the call's file.
test("a documentation call's brief is a panel-tip behind an icon in the document's head", async () => {
  const shown = (el) => { for (let e = el; e && e !== root(); e = e.parentElement) if (e.style.display === 'none') return false; return true; };
  const text = [...root().querySelectorAll('[data-call-card] p')].filter(shown).map((p) => p.textContent).join(' ');
  assert.doesNotMatch(text, /Tidy the doc\./, 'no paragraph carries it');
  const icon = root().querySelector('[data-doc-head] [data-doc-brief]');
  assert.ok(icon && shown(icon), 'the icon is in the head');
  const panel = root().querySelector('[data-doc-brief-panel]');
  assert.equal(panel.style.display, 'none');
  icon.click();
  await until(() => panel.style.display !== 'none');
  assert.match(panel.textContent, /brief\s*↗\s*Tidy the doc\./);
  assert.equal(panel.querySelector('[data-doc-brief-source]').getAttribute('href'),
    'https://github.com/me/private/blob/main/user-calls/c0ffee01-doc.json', "the ↗ is the call's file");
  assert.equal(panel.querySelector('[data-wt-panel-tip-close]'), null, 'pinned, it draws no ✕');
  assert.equal(icon.getAttribute('aria-expanded'), 'true');
  icon.click();
  await until(() => panel.style.display === 'none');
  assert.equal(panel.style.display, 'none', 'a second tap closes it');
  icon.click();
  await until(() => panel.style.display !== 'none');
  panel.ownerDocument.dispatchEvent(new panel.ownerDocument.defaultView.KeyboardEvent('keydown', { key: 'Escape' }));
  await until(() => panel.style.display === 'none');
  assert.equal(data().briefAt, null, 'Escape closes it');
});

// In the deck and on the call's own page the brief is a line above the
// document again, and the head has no icon (owner, 2026-11-21).
test("outside the list of calls a documentation call's brief is a line, not an icon", async () => {
  const shown = (el) => { for (let e = el; e && e !== root(); e = e.parentElement) if (e.style.display === 'none') return false; return true; };
  data().hosted = false;
  await until(() => root().querySelector('[data-doc-head] [data-doc-brief]').style.display === 'none');
  const text = [...root().querySelectorAll('[data-call-card] p')].filter(shown).map((p) => p.textContent).join(' ');
  assert.match(text, /Tidy the doc\./, 'a paragraph carries it');
  data().hosted = true;
  await until(() => root().querySelector('[data-doc-head] [data-doc-brief]').style.display !== 'none');
});

test('a documentation call shows no PR readiness, even when the PR has conflicts', async () => {
  data().facts = { state: 'open', mergeable: 'dirty' };
  await tick(2);
  assert.equal(data().blocker, 'This PR has merge conflicts.');
  assert.equal(root().querySelector('[data-call-blocker]').style.display, 'none');
  data().facts = null;
});

test('the edits are listed at the top, each with its summary, and a tap scrolls the document to it', async () => {
  const rows = [...root().querySelectorAll('[data-doc-row]')];
  assert.equal(rows.length, 4, 'one row per edit');
  const line = (r) => r.querySelector('[data-doc-row-n]').parentElement.textContent.replace(/\s+/g, ' ').trim();
  assert.match(line(rows[0]), /^1 clearer$/, 'its number, then its why when it has no proposal');
  assert.match(rows[0].querySelector('[data-doc-row-n]').className, /bg-primary\/15 text-primary/, 'the number a tinted chip, so the list reads as a count');
  const lead = rows[0].querySelector('[data-doc-kind]'), num = rows[0].querySelector('[data-doc-row-n]');
  assert.equal(lead.dataset.docKind, 'clarify');
  assert.ok(lead.compareDocumentPosition(num) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'the kind icon leads the line, before the number');
  assert.equal(lead.dataset.titleTip, 'Clarification', 'and names itself in a tip');
  assert.equal(rows[0].dataset.titleTipTap, 'none', 'which a tap on a phone does not open: the tap jumps');
  const kinds = (n) => [...rows[n - 1].querySelectorAll('[data-doc-kind]')].map((k) => k.dataset.docKind);
  assert.deepEqual(kinds(1), ['clarify']);
  assert.deepEqual(kinds(4), ['correct', 'clarify'], 'each kind once, corrections first');
  assert.deepEqual(kinds(2), [], 'an edit with no notes has no pill');
  assert.match(rows[1].textContent, /Names the order with Second\./, 'its proposal, marks stripped');
  assert.match(rows[3].textContent, /Third\./, 'else the text it puts in');
  // The pane at 100, the edit at 300: scrolled from 0, the edit's top lands
  // 8px below the pane's, where its overhanging label stays in sight.
  const pane = root().querySelector('[data-doc-scroll]'), scrolled = [];
  pane.scrollTo = (o) => scrolled.push(Math.round(o.top));
  pane.getBoundingClientRect = () => ({ top: 100, bottom: 600, height: 500 });
  box(2).getBoundingClientRect = () => ({ top: 300, bottom: 340, height: 40 });
  walked.length = 0;
  rows[1].click();
  await tick(2);
  assert.equal(scrolled.at(-1), 192, 'the document pane scrolls to the edit');
  assert.equal(walked.length, 0, 'and only the pane: nothing walks the ancestors, so a deck around the call stays on it (owner, 2026-11-14)');
  assert.equal(data().docActive, 1);
  assert.match(rows[1].className, /bg-primary\/10/, 'and its row is marked by its background (owner, 2026-11-14)');
  // own way: the owner's decision is about the bar itself, which jsdom shows only as a class
  assert.doesNotMatch(rows[1].className, /(^|[\s:])(border-(l|s)|inset-shadow|inset-ring|shadow|ring)\b/, 'with no bar at its edge');
  assert.ok(box(2).hasAttribute('data-md-diff-here'), 'its container is selected in md-diff, so the tap shows even with the edit in view');
  assert.equal(root().querySelectorAll('[data-md-diff-here]').length, 1, 'and only it');
  assert.match(rows[1].querySelector('[data-doc-row-n]').className, /bg-primary\/15 text-primary/, 'its number keeps its tint');
  assert.doesNotMatch(rows[1].querySelector('[data-doc-row-n]').className, /border/, 'and takes no outline');
  assert.match(mark(2).className, /border-\[var\(--color-primary\)\] bg-base-100/, 'and so does its label on the container');
  rows[1].click();
  await tick(2);
  assert.equal(root().querySelector('[data-md-diff-here]'), null, 'a second tap on the selected row lets it go');
  assert.doesNotMatch(rows[1].className, /bg-primary\/10/, 'its wash goes');
  assert.match(rows[1].className, /bg-base-200(?!\/)/, 'and its row stays grey, as the edit in view');
  rows[1].click();
  await tick(2);
  root().querySelector('[data-doc-unplaced="3"]').getBoundingClientRect = () => ({ top: 500, bottom: 520, height: 20 });
  rows[2].click();
  await tick(2);
  assert.equal(scrolled.at(-1), 392, 'an edit the file cannot place scrolls to its line');
  assert.equal(walked.length, 0, 'through the pane as well');
  assert.equal(root().querySelector('[data-md-diff-here]'), null, 'and selects nothing, having no container');
});

test('each row ends with the words its edit adds and removes, green and red (owner, 2026-11-14)', () => {
  const rows = [...root().querySelectorAll('[data-doc-row]')];
  const shown = (el) => el && el.style.display !== 'none';
  const words = (r) => [r.querySelector('[data-doc-words-add]'), r.querySelector('[data-doc-words-del]')].map((el) => (shown(el) ? el.textContent : ''));
  assert.deepEqual(words(rows[0]), ['+1', '−1'], 'One. to First.: a word out, a word in');
  assert.deepEqual(words(rows[3]), ['+2', '−2'], 'two paragraphs, a word each');
  assert.match(rows[0].querySelector('[data-doc-words-add]').className, /bg-success\/15/, 'added words in green');
  assert.match(rows[0].querySelector('[data-doc-words-del]').className, /bg-error\/15/, 'removed words in red');
  assert.equal(rows[0].querySelector('[data-doc-words]').dataset.titleTip, '1 word added, 1 word removed', 'and the counts say so in a tip');
  const cap = rows[0].querySelector('[data-doc-words]');
  assert.match(cap.className, /flex-col/, 'one capsule, green over red, in one column');
  assert.match(cap.className, /(^|\s)w-6(\s|$)/, 'of one width on every row, so the column is straight: the total\'s, two characters here (owner, 2026-11-14)');
  assert.ok(rows.every((r) => r.querySelector('[data-doc-words]').className === cap.className), 'the same on every row');
  assert.equal(data().docSigned(0, 'add'), '0', 'a half that is none reads 0');
  assert.equal(data().docSigned(999, 'del'), '−999', 'three digits as they are');
  assert.equal(data().docSigned(1234, 'add'), '+1k', 'a thousand and up in k, so no figure passes four characters');
  assert.equal(data().docSigned(12600, 'add'), '+13k');
  assert.match(data().docHalf(0, 'del'), /bg-base-200/, 'in grey');
  const n = (from, to) => { const { add, del } = data().docWords({ from, to }); return [add, del]; };
  assert.deepEqual(n('one two three', 'one three four'), [1, 1], 'matched by the longest run of shared words');
  assert.deepEqual(n('a  b\nc', 'a b c'), [0, 0], 'spacing and line breaks are not words');
  assert.deepEqual(n('see [the file](a.md)', 'see [the file](b.md)'), [0, 0], 'nor is a link\'s target');
  assert.equal(data().docWordsTip({ from: 'a\nb', to: 'a b' }), 'No words change');
  const total = root().querySelector('[data-doc-words-total]');
  assert.equal(total.textContent.replace(/\s+/g, ' ').trim(), 'words +5 −5', 'the call\'s total names the unit once, its label to the left');
  assert.match(total.lastElementChild.className, /flex flex-col/, 'in a capsule like the rows\'');
  assert.equal(total.lastElementChild.className, cap.className.replace(/^shrink-0 /, ''), 'of the rows\' width');
  const line = total.parentElement;
  assert.equal(line.dataset.docControlsRow, '', 'on the line of the document\'s controls, at every width');
  assert.equal(line.lastElementChild, total, 'which it ends, over the rows\' counts');
  assert.equal(line.firstElementChild.dataset.docControls, '', 'the controls keeping an element of their own');
  assert.equal(total.dataset.titleTip, '5 words added, 5 removed, across 4 edits');
});

test('scrolling the document keeps the edit in view on screen in the list (owner, 2026-11-14)', () => {
  const list = root().querySelector('[data-doc-list]'), row = list.querySelector('[data-doc-row="4"]');
  const rect = (top, height) => () => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0 });
  const was = [list.getBoundingClientRect, row.getBoundingClientRect, list.scrollTo];
  const to = [];
  list.getBoundingClientRect = rect(100, 80);
  list.scrollTo = (o) => to.push({ ...o });
  row.getBoundingClientRect = rect(200, 20);
  data().docKeepRow(3);
  assert.deepEqual(to.at(-1), { top: 55, behavior: 'smooth' }, 'a row 40px below the list scrolls it 40px, and three quarters of a row past');
  list.scrollTop = 55;
  row.getBoundingClientRect = rect(130, 20);
  to.length = 0;
  data().docKeepRow(3);
  assert.equal(to.length, 0, 'a row already in sight moves nothing');
  list.scrollTop = 135;
  row.getBoundingClientRect = rect(60, 20);
  data().docKeepRow(3);
  assert.deepEqual(to.at(-1), { top: 80, behavior: 'smooth' }, 'a row above it scrolls the list down to it');
  [list.getBoundingClientRect, row.getBoundingClientRect, list.scrollTo] = was;
  list.scrollTop = 0;
});

test('a drag-splitter under the list sets its height (owner, 2026-11-14)', async () => {
  const list = root().querySelector('[data-doc-list]'), splitter = root().querySelector('[data-doc-drag-splitter]');
  assert.ok(splitter, 'a drag-splitter sits under the list');
  assert.equal(splitter.previousElementSibling, list, 'right under it');
  assert.notEqual(splitter.style.display, 'none', 'shown for a call with more than one edit');
  assert.equal(list.style.maxHeight, '160px', 'the list 160px tall until the drag-splitter is dragged');
  assert.doesNotMatch(list.className, /border-b(?!ase)/, 'and the drag-splitter, not the list, draws the rule between them');
  let opts = null;
  window.dragSplitter = { attach: (el, o) => { opts = o; return { destroy() {}, refresh() {} }; } };
  await data().docSplitterAt(splitter);
  assert.equal(opts.axis, 'row', 'a row drag-splitter');
  assert.equal(opts.from, 'start', 'measured from the list\'s top');
  const was = [list.getBoundingClientRect, splitter.closest('[data-doc-edits]').getBoundingClientRect];
  list.getBoundingClientRect = () => ({ top: 100, bottom: 260, height: 160, left: 0, right: 400, width: 400 });
  splitter.closest('[data-doc-edits]').getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600, left: 0, right: 400, width: 400 });
  opts.onChange(50);
  await tick(1);
  assert.equal(data().docListH, 250, 'a drag halfway down the 500px below the list\'s top makes the list 250px');
  assert.equal(list.style.maxHeight, '250px');
  [list.getBoundingClientRect, splitter.closest('[data-doc-edits]').getBoundingClientRect] = was;
  splitter.dispatchEvent(new window.Event('dblclick'));
  await tick(1);
  assert.equal(data().docListH, 160, 'a double-click on the drag-splitter goes back to 160px');
  delete window.dragSplitter;
  data()._splitter = null;
});

test('the list shows in Changes only, the one view that draws the edits', async () => {
  // x-show applies on the next frame, so each check waits for it.
  const list = () => root().querySelector('[data-doc-list]');
  root().querySelector('[data-doc-view="old"]').click();
  assert.ok(await until(() => list().style.display === 'none'), 'hidden in Old');
  root().querySelector('[data-doc-view="changes"]').click();
  assert.ok(await until(() => box(1) && list().style.display !== 'none'), 'back in Changes');
});

test('an edit md-diff draws as several changes names it on each, under the one decision', async () => {
  await undecided();
  const marks = () => [...root().querySelectorAll('[data-doc-mark][data-doc-edit="4"]')];
  assert.equal(marks().length, 2, 'a two-block edit is two containers');
  assert.deepEqual(marks().map((m) => m.textContent), ['Edit 4 · 1 of 2', 'Edit 4 · 2 of 2'], 'each container names its edit and its place');
  assert.ok(marks().every((m) => !m.classList.contains('hidden')), 'no container is left unlabelled');
  act(4, 'Discard');
  await tick(2);
  assert.deepEqual(marks().map((m) => m.dataset.decision), ['discarded', 'discarded'], 'both containers show the decision');
  assert.deepEqual(marks().map((m) => m.textContent), ['Edit 4 · 1 of 2 · discarded', 'Edit 4 · 2 of 2 · discarded']);
});

test('an edit the file cannot place says why, under the document, with no container', () => {
  assert.deepEqual(Array.from(data().doc.status), ['staged', 'staged', 'stale', 'staged']);
  assert.equal(mark(3), null);
  assert.match(root().querySelector('[data-doc-unplaced="3"]').textContent, /no longer holds/);
});

test('nothing records until every staged edit is decided, and a decision stays marked', async () => {
  await undecided();
  assert.equal(send().disabled, true);
  assert.match(send().textContent, /3 to decide/);
  act(1, 'Keep');
  await tick(2);
  assert.match(send().textContent, /2 to decide/);
  assert.equal(mark(1).dataset.decision, 'confirmed');
  assert.match(mark(1).textContent, /kept/);
  assert.equal(mark(1).dataset.titleTip, 'clearer', 'the reason is a title-tip on the mark, not a line under the edit');
  act(1, 'Keep');
  await tick(2);
  assert.equal(mark(1).dataset.decision, 'open', 'a second tap lets it go');
});

test('one edit still open with no notes keeps Record disabled and sends nothing', async () => {
  await undecided();
  act(1, 'Keep');
  act(2, 'Discard');
  await tick(2);
  assert.equal(send().disabled, true, 'one undecided edit blocks the record');
  assert.match(send().textContent, /1 to decide/);
  await data().sendDoc();
  assert.equal(gh.writes.length, 0, 'sendDoc writes nothing while an edit is open');
});

test('Old and New draw the whole file as it stands and as proposed; Changes keeps its decisions', async () => {
  await undecided();
  act(1, 'Keep');
  await tick(2);
  const view = (v) => {
    const before = drawn.length;
    root().querySelector(`[data-doc-view="${v}"]`).click();
    return until(() => drawn.length > before, `${v} to be drawn`);
  };
  await view('old');
  assert.deepEqual(drawn.at(-1), { a: DOC, b: DOC }, 'the file as it stands');
  await view('new');
  assert.deepEqual(drawn.at(-1), { a: 'First.\n\nSecond.\n\nThird.\n\nFourth.\n', b: 'First.\n\nSecond.\n\nThird.\n\nFourth.\n' }, 'the file with every edit');
  await view('changes');
  await until(() => mark(1), 'the marks to be drawn');
  assert.equal(mark(1).dataset.decision, 'confirmed', 'a decision survives the switch');
  assert.equal(root().querySelector('[data-doc-file]'), null, 'no link out to the file');
});

test("an edit's label carries a book for its background, and no bulb anywhere", async () => {
  const m = mark(2);
  assert.equal(m.dataset.titleTip, undefined, 'its mark speaks for it');
  assert.deepEqual([...m.querySelectorAll('[data-doc-tip]')].map((b) => b.dataset.docTip), ['background'], 'a book, no bulb');
  assert.ok([...m.querySelectorAll('[data-doc-tip]')].every((b) => b.querySelector('svg')), 'the mark is drawn');
  assert.ok([...m.querySelectorAll('[data-doc-tip]')].every((b) => !b.dataset.titleTip), 'no label tip over the blurb');
  const panel = () => box(2).querySelector('[data-doc-tip-panel]');
  m.querySelector('[data-doc-tip="background"]').click();
  await tick(2);
  assert.equal(panel()?.dataset.docTipPanel, 'background');
  assert.equal(panel().querySelector('.whitespace-nowrap')?.textContent, '2026-10-29', 'a date stays on one line');
  m.querySelector('[data-doc-tip="background"]').click();
  await tick(2);
  assert.equal(panel(), null, 'a second tap on its mark closes it');
  m.querySelector('[data-doc-tip="background"]').click();
  await tick(2);
  panel().click();
  await tick(2);
  assert.equal(panel(), null, 'and so does a tap on the tip');
  assert.equal(mark(1).querySelector('[data-doc-tip]'), null, 'an edit without a background keeps its why');
  assert.equal(root().querySelector('[data-doc-row-bulb]'), null, 'the list carries no bulb (owner, 2026-11-07)');
});

test('a note sends back while edits are still open, with no patch, and the call stays answerable', async () => {
  await undecided();
  assert.equal(send().disabled, true, 'nothing typed, nothing to send');
  data().doc.note = 'remove this passage rather than reverse it';
  await tick(2);
  assert.equal(send().disabled, false);
  assert.match(send().textContent, /Send notes/);
  send().click();
  await until(() => gh.writes.length);
  const line = written();
  assert.equal(line.answer, '3 open, 1 stale');
  assert.equal(line.note, 'remove this passage rather than reverse it');
  assert.equal(line.patch, undefined, 'an open edit is not taken out of the branch as though discarded');
  await until(() => !data().busy);
  assert.equal(data().done, '', 'notes sent back are not the answer');
  assert.match(root().querySelector('[data-doc-sent]').textContent, /Notes sent; 3 still to decide/);
  await tick(2);
  assert.equal(send().disabled, true, 'the same notes cannot be sent twice');
  assert.match(send().textContent, /Notes sent/);
  data().doc.note = 'remove this passage rather than reverse it, please';
  await tick(2);
  assert.equal(send().disabled, false, 'a changed note can be sent');
  await undecided();
  assert.equal(send().disabled, true);
});

test('Reword puts the reader\'s own words in: Cancel leaves the edit, saving draws them, and the answer carries them', async () => {
  await undecided();
  const open = () => { act(1, 'Reword'); return box(1).querySelector('[data-doc-reword]'); };
  const type = (line, t) => { const f = line.querySelector('textarea'); f.value = t; f.dispatchEvent(new window.Event('input')); return f; };
  let line = open();
  assert.equal(line.querySelector('textarea').value, 'First.', 'it opens on what the edit puts in');
  type(line, 'Not this.');
  line.querySelector('[data-doc-reword-cancel]').click();
  assert.deepEqual([box(1).querySelector('[data-doc-reword]'), mark(1).dataset.decision], [null, 'open']);
  line = open();
  assert.equal(line.querySelector('textarea').value, 'First.', 'and what was cancelled is gone');
  type(line, 'Firstly.').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true }));
  await until(() => box(1)?.dataset.pair === 'One.>Firstly.', 'the document drawn with the new words');
  assert.match(mark(1).textContent, /reworded/);
  // Saved as the edit had it, it is a plain keep.
  line = open();
  assert.equal(line.querySelector('textarea').value, 'Firstly.');
  type(line, 'First.');
  line.querySelector('[data-doc-reword-save]').click();
  await until(() => box(1)?.dataset.pair === 'One.>First.' && mark(1).dataset.decision === 'confirmed', 'the edit as proposed, kept');
  line = open();
  type(line, 'Firstly.');
  line.querySelector('[data-doc-reword-save]').click();
  await until(() => box(1)?.dataset.pair === 'One.>Firstly.', 'the new words again');
  data().doc.note = 'more to say on the rest';
  await until(() => !send().disabled, 'Send notes');
  send().click();
  await until(() => gh.writes.length, 'the answer');
  assert.deepEqual(written().decisions[0], { edit: 1, decision: 'amended', to: 'Firstly.' });
  await until(() => !data().busy, 'the send to end');
  // Discarded after all, the words go with it.
  act(1, 'Discard');
  await until(() => box(1)?.dataset.pair === 'One.>First.' && mark(1).dataset.decision === 'discarded', 'the edit as filed, discarded');
});

test('the answer line is the one Dictate and the Docs tab write, with the kept edits as a patch', async () => {
  await undecided();
  act(1, 'Keep');
  act(2, 'Discard');
  act(4, 'Keep');
  act(2, 'Note');
  await tick(2);
  const note = root().querySelector('[data-doc-note="2"]');
  note.value = 'keep the number';
  note.dispatchEvent(new window.Event('input'));
  assert.equal(send().disabled, false);
  send().click();
  await until(() => gh.writes.length);
  const put = gh.writes[0], line = written();
  assert.equal(put.repo, STORE);
  assert.equal(put.path, ANSWERS);
  assert.equal(line.answer, '2 confirmed, 1 discarded, 1 stale');
  assert.deepEqual(line.decisions, [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'discarded', note: 'keep the number' },
                                    { edit: 3, decision: 'stale' }, { edit: 4, decision: 'confirmed' }]);
  assert.equal(line.call, STORE + ':user-calls/c0ffee01-doc.json');
  assert.equal(line.file, 'me/widget:docs/x.md');
  assert.equal(line.apply, 'session');
  assert.equal(line.patch, 'PATCH docs/x.md ' + JSON.stringify('First.\n\nTwo.\n\nThird.\n\nFourth.\n'), 'only the kept edits are in the patch');
  await until(() => data().done);
  assert.equal(data().done, line.answer, 'the form reads as answered');
});

// The session page's Calls tab mounts a form inside its own scope, where
// Alpine writes a field no scope declares to the outermost one. Two forms
// there, each holding its own document, are held to their own fields, and
// the scope around them keeps its own.
test('forms mounted inside another scope keep their fields to themselves', async () => {
  delete gh.files[`${STORE}@main:${ANSWERS}`];   // unanswered, so each form draws its edits
  const outer = window.document.createElement('div');
  outer.setAttribute('x-data', "{ _notes: 'the host\\'s' }");
  outer.innerHTML = '<div data-n="1" x-data="userCallForm(window.__form)"></div><div data-n="2" x-data="userCallForm(window.__form)"></div>';
  window.document.body.append(outer);
  Alpine.initTree(outer);
  const form = (n) => outer.querySelector(`[data-n="${n}"]`);
  await until(() => [1, 2].every((n) => Alpine.$data(form(n)).doc.ready && form(n).querySelectorAll('[data-md-diff-change]').length === 4));
  const host = Alpine.$data(outer);
  assert.equal(host._notes, "the host's", "a form's notes are not the host's");
  for (const k of ['_root', '_splitter', '_viewsRead', '_jumpTill'])
    assert.equal(Object.prototype.hasOwnProperty.call(Alpine.closestDataStack(outer)[0], k), false, k + ' is not written on the host');
  assert.equal(Alpine.$data(form(1))._root, form(1));
  assert.equal(Alpine.$data(form(2))._root, form(2), 'each form finds its own document');
  Alpine.destroyTree(outer);
  outer.remove();
});

// The Docs list's "Release all" on a branch releases each call without a
// form (CallAnswer.releaseCall). It writes the line the form's Release
// writes: every staged edit kept, any other standing kept as it stands, and
// the kept edits as the patch, beside the call file.
test('releaseCall records what the form\'s Release records, with no form mounted', async () => {
  gh.writes.length = 0;
  const c = { ...CALL, open: true, _repo: STORE, _ref: 'main', _path: 'user-calls/c0ffee01-doc.json' };
  const entry = await window.CallAnswer.releaseCall(c, { token: 't' });
  assert.equal(gh.writes.length, 1, 'one write');
  const put = gh.writes[0], line = written();
  assert.equal(put.repo, STORE);
  assert.equal(put.path, ANSWERS);
  assert.equal(line.answer, '3 confirmed, 1 stale');
  assert.deepEqual(line.decisions, [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'confirmed' },
                                    { edit: 3, decision: 'stale' }, { edit: 4, decision: 'confirmed' }]);
  assert.equal(line.call, STORE + ':user-calls/c0ffee01-doc.json');
  assert.equal(line.file, 'me/widget:docs/x.md');
  assert.equal(line.patch, 'PATCH docs/x.md ' + JSON.stringify('First.\n\nSecond.\n\nThird.\n\nFourth.\n'));
  assert.equal(entry.answer, line.answer, 'it resolves to the line it wrote');
  await assert.rejects(window.CallAnswer.releaseCall({ ...c, open: false }), /already answered/, 'an answered call is left alone');
  assert.equal(gh.writes.length, 1);
});

// The Docs view's Approve and a document reading's Record hand releaseCall the
// chips' decisions (phase 1b of inquiry doc-release-u24wev), so they write the
// line the form would: each staged edit as decided, one left out still open,
// so no patch while one is, and an edit standing any other way as it stands.
test('releaseCall takes the chips\' decisions in place of confirming every staged edit', async () => {
  gh.writes.length = 0;
  const c = { ...CALL, open: true, _repo: STORE, _ref: 'main', _path: 'user-calls/c0ffee01-doc.json' };
  await window.CallAnswer.releaseCall(c, { token: 't', decisions: ['confirmed', 'discarded', 'confirmed', 'confirmed'],
                                             notes: ['', 'not this one', '', ''], note: 'As marked.', comment: false });
  let line = written();
  assert.deepEqual(line.decisions, [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'discarded', note: 'not this one' },
                                    { edit: 3, decision: 'stale' }, { edit: 4, decision: 'confirmed' }],
    'a staged edit as decided, a stale one as it stands');
  assert.equal(line.note, 'As marked.');
  assert.equal(line.patch, 'PATCH docs/x.md ' + JSON.stringify('First.\n\nTwo.\n\nThird.\n\nFourth.\n'), 'the discarded edit keeps main\'s text in the patch');
  gh.writes.length = 0;
  await window.CallAnswer.releaseCall(c, { token: 't', decisions: ['confirmed'] });
  line = written();
  assert.deepEqual(line.decisions.map((d) => d.decision), ['confirmed', 'open', 'stale', 'open'], 'an edit left out stays open');
  assert.equal(line.patch, undefined, 'and no patch is written while one is');
});
